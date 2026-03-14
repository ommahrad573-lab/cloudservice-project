const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// === تعريف archiver مرة واحدة فقط ===
const archiver = require('archiver');

// === إضافة دعم التشفير مباشرة بعد تعريف archiver ===
const archiverZipEncrypted = require('archiver-zip-encrypted');
archiver.registerFormat('zip-encrypted', archiverZipEncrypted);
// ==================================

const { s3, upload } = require('./storage');
const pool = require('./db');

const BUCKET_NAME = 'cloud-uploads';
const USER_ID = 1;

// ==================== ذاكرة المجلدات والملفات المؤقتة ====================

const recentFolders = new Map();
const recentFiles = new Map();

// ✅ إضافة: تخزين رموز المعاينة المؤقتة
const previewAccessTokens = new Map();

function registerFolder(parentPath, folderName, finalName, minioKey = null) {
    const key = `${parentPath}/${folderName}`;
    recentFolders.set(key, { 
        finalName, 
        minioKey,
        createdAt: Date.now() 
    });
    cleanOldEntries();
}

function findRecentFolder(parentPath, folderName) {
    const key = `${parentPath}/${folderName}`;
    const entry = recentFolders.get(key);
    if (entry && (Date.now() - entry.createdAt < 300000)) {
        return entry;
    }
    return null;
}

function registerFile(filePath, fileName, finalName) {
    const key = `${filePath}/${fileName}`;
    recentFiles.set(key, { finalName, createdAt: Date.now() });
    cleanOldEntries();
}

function findRecentFile(filePath, fileName) {
    const key = `${filePath}/${fileName}`;
    const entry = recentFiles.get(key);
    if (entry && (Date.now() - entry.createdAt < 300000)) return entry.finalName;
    return null;
}

function cleanOldEntries() {
    const now = Date.now();
    for (const [key, entry] of recentFolders) {
        if (now - entry.createdAt > 300000) recentFolders.delete(key);
    }
    for (const [key, entry] of recentFiles) {
        if (now - entry.createdAt > 300000) recentFiles.delete(key);
    }
    // ✅ تنظيف رموز المعاينة المنتهية
    cleanOldPreviewTokens();
}

// ✅ دالة تنظيف رموز المعاينة
function cleanOldPreviewTokens() {
    const now = Date.now();
    for (const [token, data] of previewAccessTokens) {
        if (now > data.expires) {
            previewAccessTokens.delete(token);
        }
    }
}

setInterval(cleanOldEntries, 60000);

// ==================== نظام القفل ====================

const locks = new Map();

async function withLock(key, fn) {
    let waited = 0;
    while (locks.has(key) && waited < 500) {
        await new Promise(r => setTimeout(r, 50));
        waited++;
    }
    locks.set(key, true);
    try { return await fn(); }
    finally { locks.delete(key); }
}

// ==================== Helper Functions ====================

async function ensureBucketExists() {
    try {
        await s3.headBucket({ Bucket: BUCKET_NAME }).promise();
    } catch (error) {
        if (error.statusCode === 404) {
            console.log(`⚠️ إنشاء Bucket...`);
            await s3.createBucket({ Bucket: BUCKET_NAME }).promise();
        } else throw error;
    }
}

// دالة لتنظيف وحماية قيم الحجم
function safeFileSize(size) {
    let num = Number(size);
    if (!Number.isFinite(num) || num < 0) return 0;
    const MAX_BIGINT = 9223372036854775807;
    return Math.min(Math.floor(num), MAX_BIGINT);
}

// === دالة تحديد ما إذا كان يجب ضغط الملف أم لا ===
function shouldCompress(filename) {
    if (!filename) return false;
    const ext = filename.split('.').pop().toLowerCase();
    
    // ملفات لا يجب ضغطها (لأنها مضغوطة بالفعل أو ضغطها يضر بالجودة)
    const noCompressExts = [
        // ملفات مضغوطة
        'zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'zst',
        // صور
        'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'ico', 'heic', 'heif',
        // فيديو
        'mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'm4v', '3gp',
        // صوت
        'mp3', 'aac', 'ogg', 'flac', 'm4a', 'wav', 'wma',
        // ملفات أخرى
        'pdf', 'exe', 'bin', 'iso'
    ];
    
    return !noCompressExts.includes(ext);
}

// ✅ دالة التحقق من نوع الملف (للمعاينة)
function isPreviewable(filename) {
    if (!filename) return false;
    const ext = filename.split('.').pop().toLowerCase();
    
    const previewableExts = [
        // صور
        'jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico',
        // فيديو
        'mp4', 'webm', 'mov', 'avi', 'mkv', 'm4v', '3gp',
        // صوت
        'mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a',
        // مستندات
        'pdf'
    ];
    
    return previewableExts.includes(ext);
}

// الحصول على اسم آمن للمجلد
async function getSafeFolderName(userId, parentPath, desiredName) {
    const lockKey = `folder-${userId}-${parentPath}-${desiredName}`;
    
    return withLock(lockKey, async () => {
        const recent = findRecentFolder(parentPath, desiredName);
        if (recent) return recent.finalName;
        
        const check = await pool.query(
            `SELECT file_name FROM user_files 
             WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder' AND deleted = false`,
            [userId, desiredName, parentPath]
        );
        
        if (check.rows.length === 0) {
            registerFolder(parentPath, desiredName, desiredName);
            return desiredName;
        }
        
        for (let i = 1; i <= 1000; i++) {
            const newName = `${desiredName} (${i})`;
            const recentEntry = findRecentFolder(parentPath, newName);
            if (recentEntry) return recentEntry.finalName;
            
            const checkNew = await pool.query(
                `SELECT file_name FROM user_files 
                 WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder' AND deleted = false`,
                [userId, newName, parentPath]
            );
            
            if (checkNew.rows.length === 0) {
                registerFolder(parentPath, newName, newName);
                return newName;
            }
        }
        
        throw new Error("تعذر إيجاد اسم فريد للمجلد");
    });
}

// الحصول على اسم آمن للملف
async function getSafeFileName(userId, filePath, desiredName) {
    const lockKey = `file-${userId}-${filePath}-${desiredName}`;
    
    return withLock(lockKey, async () => {
        const recent = findRecentFile(filePath, desiredName);
        if (recent) return recent;
        
        const check = await pool.query(
            `SELECT file_name FROM user_files 
             WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type != 'folder' AND deleted = false`,
            [userId, desiredName, filePath]
        );
        
        if (check.rows.length === 0) {
            registerFile(filePath, desiredName, desiredName);
            return desiredName;
        }
        
        const ext = path.extname(desiredName);
        const base = path.basename(desiredName, ext);
        
        for (let i = 1; i <= 1000; i++) {
            const newName = `${base} (${i})${ext}`;
            const recentName = findRecentFile(filePath, newName);
            if (recentName) return recentName;
            
            const checkNew = await pool.query(
                `SELECT file_name FROM user_files 
                 WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type != 'folder' AND deleted = false`,
                [userId, newName, filePath]
            );
            
            if (checkNew.rows.length === 0) {
                registerFile(filePath, newName, newName);
                return newName;
            }
        }
        
        throw new Error("تعذر إيجاد اسم فريد للملف");
    });
}

// ==================== إنشاء مجلد محسن ====================

async function createFolder(userId, parentPath, folderName, minioPrefix = null) {
    const existing = await pool.query(
        `SELECT id, minio_key FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder' AND deleted = false`,
        [userId, folderName, parentPath]
    );
    
    if (existing.rows.length > 0) {
        return { 
            id: existing.rows[0].id, 
            folderPath: parentPath === '/' ? `/${folderName}` : `${parentPath}/${folderName}`,
            minioKey: existing.rows[0].minio_key,
            isNew: false
        };
    }
    
    const folderKey = minioPrefix || `folders/${userId}/${Date.now()}-${Math.random().toString(36).substr(2, 9)}/`;
    const folderPath = parentPath === '/' ? `/${folderName}` : `${parentPath}/${folderName}`;
    
    try {
        await s3.putObject({
            Bucket: BUCKET_NAME,
            Key: folderKey,
            Body: '',
            ContentType: 'application/x-directory',
            Metadata: {
                'folder-name': encodeURIComponent(folderName),
                'folder-path': encodeURIComponent(parentPath)
            }
        }).promise();
        
        console.log(`📁 Created S3 folder: ${folderKey}`);
    } catch (e) {
        console.warn("S3 folder warning:", e.message);
    }
    
    try {
        const result = await pool.query(
            `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type, deleted, starred)
             VALUES ($1, $2, $3, 0, $4, 'folder', false, false) RETURNING id`,
            [userId, folderName, folderKey, parentPath]
        );
        
        console.log(`📁 Created DB folder: "${folderName}" at "${parentPath}"`);
        
        return {
            id: result.rows[0].id,
            folderPath: folderPath,
            minioKey: folderKey,
            isNew: true
        };
    } catch (err) {
        if (err.code === '23505') {
            console.log(`📁 Folder "${folderName}" already exists (race condition), fetching existing...`);
            const existingFolder = await pool.query(
                `SELECT id, minio_key FROM user_files 
                 WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder' AND deleted = false`,
                [userId, folderName, parentPath]
            );
            
            if (existingFolder.rows.length > 0) {
                return { 
                    id: existingFolder.rows[0].id, 
                    folderPath: folderPath,
                    minioKey: existingFolder.rows[0].minio_key,
                    isNew: false
                };
            }
        }
        throw err;
    }
}

// ==================== إنشاء المجلدات الرئيسية ====================

async function ensureParentFoldersExist(folderParts, userId, basePath = '/') {
    if (!folderParts || folderParts.length === 0) return basePath;
    
    let currentPath = basePath;
    
    for (let i = 0; i < folderParts.length; i++) {
        const part = folderParts[i];
        if (!part || part.trim() === '') continue;
        
        const folderName = part.trim();
        const parentPath = currentPath;
        
        const finalName = await getSafeFolderName(userId, parentPath, folderName);
        const folderResult = await createFolder(userId, parentPath, finalName, null);
        
        currentPath = folderResult.folderPath;
        registerFolder(parentPath, finalName, finalName, folderResult.minioKey);
        
        console.log(`   📁 Ensured folder: "${finalName}" at "${parentPath}"`);
    }
    
    return currentPath;
}

function formatFileSize(bytes) {
    bytes = safeFileSize(bytes);
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function getFileType(filename) {
    if (!filename) return 'file';
    const ext = filename.split('.').pop().toLowerCase();
    
    const types = {
        image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico'],
        video: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'wmv', 'flv', 'm4v', '3gp'],
        audio: ['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a', 'wma'],
        pdf: ['pdf'],
        doc: ['doc', 'docx', 'txt', 'rtf', 'odt'],
        sheet: ['xls', 'xlsx', 'csv', 'ods'],
        zip: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2']
    };
    
    for (const [type, exts] of Object.entries(types)) {
        if (exts.includes(ext)) return type;
    }
    return 'file';
}

// ==================== فحص المجلدات الموجودة ====================

router.post('/check-folder-exists', async (req, res) => {
    const { folderName, parentPath } = req.body;
    
    if (!folderName) {
        return res.json({ exists: false });
    }
    
    try {
        const result = await pool.query(
            `SELECT id, file_name, minio_key FROM user_files 
             WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder' AND deleted = false`,
            [USER_ID, folderName.trim(), parentPath || '/']
        );
        
        res.json({
            exists: result.rows.length > 0,
            folder: result.rows[0] || null
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// حذف محتويات مجلد
router.post('/replace-folder', async (req, res) => {
    const { folderName, parentPath } = req.body;
    
    if (!folderName) {
        return res.status(400).json({ success: false, message: "اسم المجلد مطلوب" });
    }
    
    try {
        const folderPath = parentPath === '/' ? `/${folderName}` : `${parentPath}/${folderName}`;
        
        const files = await pool.query(
            `SELECT minio_key, file_name, type FROM user_files 
             WHERE user_id = $1 AND (path = $2 OR path LIKE $3) AND deleted = false`,
            [USER_ID, folderPath, `${folderPath}/%`]
        );
        
        console.log(`🔄 Replacing folder "${folderName}" - deleting ${files.rows.length} items...`);
        
        for (const file of files.rows) {
            try {
                await s3.deleteObject({ Bucket: BUCKET_NAME, Key: file.minio_key }).promise();
            } catch (e) {
                console.warn(`   Warning: Could not delete ${file.minio_key}`);
            }
        }
        
        await pool.query(
            `DELETE FROM user_files WHERE user_id = $1 AND (path = $2 OR path LIKE $3)`,
            [USER_ID, folderPath, `${folderPath}/%`]
        );
        
        await pool.query(
            `DELETE FROM user_files 
             WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder'`,
            [USER_ID, folderName, parentPath || '/']
        );
        
        const folderKey = `${parentPath || '/'}/${folderName}`;
        recentFolders.delete(folderKey);
        
        console.log(`✅ Folder "${folderName}" cleared for replacement`);
        
        res.json({ 
            success: true, 
            message: "تم حذف محتويات المجلد",
            deletedCount: files.rows.length
        });
    } catch (err) {
        console.error("Replace folder error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== 1. Upload File ====================
router.post('/upload', upload.single('file'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, message: "الرجاء اختيار ملف" });
    }

    const file = req.file;

    try {
        await ensureBucketExists();

        let relativePath = req.body.relativePath || file.originalname;
        relativePath = relativePath.replace(/\\/g, '/');
        
        if (!relativePath || relativePath === 'undefined' || relativePath === 'null' || relativePath.trim() === '') {
            relativePath = file.originalname || `file_${Date.now()}`;
        }
        
        const parsedPath = path.parse(relativePath);
        const isFolderUpload = parsedPath.dir !== '' && parsedPath.dir !== '.';
        
        let finalFilePath = req.body.path || '/';
        let finalFileName = parsedPath.base;
        let folderMinioPrefix = '';
        
        console.log(`📤 Uploading: "${relativePath}" (${formatFileSize(file.size)})`);
        
        if (isFolderUpload) {
            const parts = parsedPath.dir.split('/').filter(p => p && p.trim() !== '');
            console.log(`   Folder parts:`, parts);
            
            finalFilePath = await ensureParentFoldersExist(parts, USER_ID, '/');
            
            if (parts.length > 0) {
                const lastFolder = parts[parts.length - 1];
                const parentPath = parts.length > 1 
                    ? '/' + parts.slice(0, -1).join('/') 
                    : '/';
                    
                const existing = await pool.query(
                    `SELECT minio_key FROM user_files 
                     WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder' AND deleted = false`,
                    [USER_ID, lastFolder, parentPath]
                );
                
                if (existing.rows.length > 0 && existing.rows[0].minio_key) {
                    folderMinioPrefix = existing.rows[0].minio_key;
                }
            }
            
            finalFileName = await getSafeFileName(USER_ID, finalFilePath, parsedPath.base);
        } else {
            finalFileName = await getSafeFileName(USER_ID, finalFilePath, finalFileName);
        }

        const uniqueKey = folderMinioPrefix 
            ? `${folderMinioPrefix}${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${finalFileName}`
            : `${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${finalFileName}`;
        
        const fileType = getFileType(finalFileName);
        
        console.log(`   → Final path: "${finalFilePath}"`);
        console.log(`   → Final name: "${finalFileName}"`);

        const fileStream = fs.createReadStream(file.path);
        await s3.upload({
            Bucket: BUCKET_NAME,
            Key: uniqueKey,
            Body: fileStream,
            ContentType: file.mimetype,
            Metadata: {
                'original-name': encodeURIComponent(finalFileName),
                'parent-path': encodeURIComponent(finalFilePath)
            }
        }).promise();

        const safeSize = safeFileSize(file.size);

        const insertResult = await pool.query(
            `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, upload_date, path, starred, deleted, type)
             VALUES ($1, $2, $3, $4, NOW(), $5, false, false, $6)
             RETURNING *`,
            [USER_ID, finalFileName, uniqueKey, safeSize, finalFilePath, fileType]
        );

        await pool.query(
            `INSERT INTO transfer_logs (user_id, file_name, file_size, operation, status)
             VALUES ($1, $2, $3, 'upload', 'completed')`,
            [USER_ID, finalFileName, safeSize]
        );

        console.log(`   ✅ Upload complete`);
        
        res.json({ 
            success: true, 
            message: "تم الرفع بنجاح!", 
            file: insertResult.rows[0]
        });

    } catch (err) {
        console.error("🛑 Upload error:", err.message);
        
        await pool.query(
            `INSERT INTO transfer_logs (user_id, file_name, file_size, operation, status)
             VALUES ($1, $2, $3, 'upload', 'failed')`,
            [USER_ID, file.originalname, safeFileSize(file.size)]
        );
        
        res.status(500).json({ success: false, message: err.message });
    } finally {
        if (file.path && fs.existsSync(file.path)) {
            fs.unlink(file.path, () => {});
        }
    }
});

// ==================== 2. Get Files ====================
router.get('/my-files', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT id, user_id, file_name, minio_key, file_size_bytes,
                   upload_date, path, starred, deleted, type,
                   ROUND(file_size_bytes / 1048576.0, 2) as file_size_mb
            FROM user_files 
            WHERE user_id = $1 
            AND file_name IS NOT NULL 
            AND file_name != 'undefined' 
            AND file_name != 'null'
            AND file_name != ''
            ORDER BY deleted ASC, type DESC, upload_date DESC
        `, [USER_ID]);
        
        const usageResult = await pool.query(
            'SELECT COALESCE(SUM(file_size_bytes), 0) as usedBytes FROM user_files WHERE user_id = $1',
            [USER_ID]
        );
        
        res.json({
            success: true,
            files: result.rows,
            usage: { usedBytes: safeFileSize(usageResult.rows[0].usedbytes) }
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== ✅ الجديد: الحصول على رمز معاينة مؤقت ====================
// === استبدال المسار القديم بـ ===
// === استبدل المسار القديم بـ ===
router.post('/get-preview-token', async (req, res) => {
    const { file_key, password } = req.body;
    
    if (!file_key) {
        return res.status(400).json({ success: false, message: "مفتاح الملف مفقود" });
    }
    
    try {
        const protRes = await pool.query(
            'SELECT password FROM file_protections WHERE file_key = $1 AND user_id = $2',
            [file_key, USER_ID]
        );
        
        if (protRes.rows.length === 0) {
            return res.json({ success: true, token: null, message: "الملف غير محمي" });
        }
        
        // ✅ تنظيف كلمة المرور من المسافات
        const cleanInputPassword = password ? password.trim() : '';
        const storedPassword = protRes.rows[0].password ? protRes.rows[0].password.trim() : '';
        
        if (storedPassword !== cleanInputPassword) {
            return res.status(401).json({ success: false, message: "كلمة المرور غير صحيحة" });
        }
        
        // إنشاء رمز الجلسة
        const sessionToken = crypto.randomBytes(16).toString('hex');
        
        // تخزين الرمز في الذاكرة مع ربطه بالملف
        previewAccessTokens.set(sessionToken, {
            fileKey: file_key,
            expires: Date.now() + 86400000 // يوم
        });
        
        // ✅ الحل الجذري: استخدام اسم كوكي ثابت وقصير بدلاً من اسم الملف
        // هذا يمنع أخطاء "Long Cookie Name" أو "Invalid Name"
        res.cookie('preview_access', sessionToken, {
            maxAge: 86400000,
            httpOnly: true,
            secure: false, // اجعله true في الإنتاج (HTTPS)
            sameSite: 'lax'
        });
        
        console.log(`🔑 Access granted for: ${file_key}`);
        
        res.json({ 
            success: true, 
            token: sessionToken,
            expiresIn: 86400
        });
        
    } catch (err) {
        console.error("Preview token error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== 3. Download Route (مُصلح بالكامل) ====================
router.get(/^\/download\/(.*)/, async (req, res) => {
    const fileKey = req.params[0];
    if (!fileKey) return res.status(400).json({ success: false, message: "مفتاح مفقود" });

    try {
        // 1. جلب معلومات الملف
        const dbRes = await pool.query(
            'SELECT * FROM user_files WHERE minio_key = $1 AND deleted = false',
            [fileKey]
        );
        
        if (dbRes.rows.length === 0) {
            return res.status(404).json({ success: false, message: "الملف غير موجود" });
        }
        
        const fileInfo = dbRes.rows[0];
        
        // 2. التحقق من الحماية
        const protRes = await pool.query(
            'SELECT password FROM file_protections WHERE file_key = $1 AND user_id = $2',
            [fileKey, USER_ID]
        );
        const isProtected = protRes.rows.length > 0;
        const password = isProtected ? protRes.rows[0].password : null;

        // 3. التحقق من صلاحية المعاينة (URL Token OR Cookie)
        let hasPreviewAccess = false;
        
        // أ. التحقق من Token في الرابط
        const previewToken = req.query.token;
        if (previewToken && previewAccessTokens.has(previewToken)) {
            const tokenData = previewAccessTokens.get(previewToken);
            if (tokenData.fileKey === fileKey && Date.now() < tokenData.expires) {
                hasPreviewAccess = true;
            }
        }
        
        // ب. التحقق من Cookie (الحل الجذري لمشكلة الأسماء الطويلة)
        if (!hasPreviewAccess && isProtected) {
            // ✅ نقرأ الكوكي بالاسم الثابت الجديد
            const cookieToken = req.cookies ? req.cookies['preview_access'] : null;
            
            if (cookieToken && previewAccessTokens.has(cookieToken)) {
                const tokenData = previewAccessTokens.get(cookieToken);
                // نتأكد أن الرمز المخزن داخل الكوكي يخص هذا الملف تحديداً
                if (tokenData.fileKey === fileKey && Date.now() < tokenData.expires) {
                    hasPreviewAccess = true;
                }
            }
        }

        // 4. تحديد الوضع (معاينة أم تحميل)
        const isPreviewMode = req.query.preview === 'true' || req.query.inline === 'true';
        const isDownloadMode = req.query.download === 'true';

        // 5. تسجيل العملية
        await pool.query(
            `INSERT INTO transfer_logs (user_id, file_name, file_size, operation, status)
             VALUES ($1, $2, $3, 'download', 'completed')`,
            [USER_ID, fileInfo.file_name, safeFileSize(fileInfo.file_size_bytes)]
        );

        // === حالة المجلدات ===
        if (fileInfo.type === 'folder') {
            return await downloadFolder(fileInfo, res, isProtected, password, hasPreviewAccess);
        }
        
        // === حالة الملفات المحمية ===
        if (isProtected) {
            // إذا يوجد تصريح دخول (Cookie أو Token) -> شغله مباشرة (Stream)
            if (hasPreviewAccess) {
                console.log(`🎬 Streaming protected file (Access Granted): ${fileInfo.file_name}`);
                return streamFileDirectly(req, res, fileInfo);
            }

            // إذا لا يوجد تصريح -> حمل كـ ZIP مشفر
            return downloadAsEncryptedZip(res, fileInfo, password);
        }
        
        // === حالة الملفات العادية ===
        streamFileDirectly(req, res, fileInfo);
        
    } catch (err) {
        console.error("Download error:", err);
        if (!res.headersSent) {
            res.status(500).json({ success: false, message: "خطأ في التنزيل" });
        }
    }
});

// ✅ دالة جديدة: Stream الملف مباشرة
// دالة مخصصة للـ Streaming (ضرورية للفيديوهات المحمية)
function streamFileDirectly(req, res, fileInfo) {
    const fileSize = fileInfo.file_size_bytes;
    const range = req.headers.range;

    // إعداد الـ Headers
    res.setHeader('Content-Type', getContentType(fileInfo.file_name));
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(fileInfo.file_name)}`);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');

    // التعامل مع طلبات Range (للفيديو)
    if (range) {
        const parts = range.replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        const chunksize = (end - start) + 1;
        
        const params = {
            Bucket: BUCKET_NAME,
            Key: fileInfo.minio_key,
            Range: `bytes=${start}-${end}`
        };

        res.status(206); // Partial Content
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', chunksize);
        
        s3.getObject(params).createReadStream()
            .on('error', (err) => {
                console.error('S3 Stream Error:', err);
                if (!res.headersSent) res.end();
            })
            .pipe(res);
    } else {
        // طلب كامل (للصور أو أول تحميل)
        res.setHeader('Content-Length', fileSize);
        s3.getObject({ Bucket: BUCKET_NAME, Key: fileInfo.minio_key }).createReadStream()
            .on('error', (err) => {
                console.error('S3 Stream Error:', err);
                if (!res.headersSent) res.end();
            })
            .pipe(res);
    }
}

// دالة مساعدة لتحديد نوع الملف (تأكد من وجودها)
function getContentType(filename) {
    if (!filename) return 'application/octet-stream';
    const ext = filename.split('.').pop().toLowerCase();
    const types = {
        'mp4': 'video/mp4', 'webm': 'video/webm', 'mov': 'video/quicktime', 'avi': 'video/x-msvideo', 'mkv': 'video/x-matroska',
        'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png', 'gif': 'image/gif', 'webp': 'image/webp',
        'mp3': 'audio/mpeg', 'wav': 'audio/wav', 'pdf': 'application/pdf'
    };
    return types[ext] || 'application/octet-stream';
}

// ✅ دالة جديدة: تحميل كـ ZIP مشفر
async function downloadAsEncryptedZip(res, fileInfo, password) {
    const zipFileName = fileInfo.file_name + '.zip';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(zipFileName)}`);
    
    const needCompress = shouldCompress(fileInfo.file_name);
    
    const archive = archiver('zip-encrypted', {
        zlib: { level: needCompress ? 9 : 0 },
        encryptionMethod: 'aes256',
        password: password
    });
    
    archive.on('error', (err) => { 
        console.error('Archive error:', err); 
        if (!res.headersSent) {
            res.status(500).json({ success: false, message: "خطأ في إنشاء الملف المضغوط" });
        }
    });
    
    archive.pipe(res);

    const s3Stream = s3.getObject({ Bucket: BUCKET_NAME, Key: fileInfo.minio_key }).createReadStream();
    
    s3Stream.on('error', (err) => {
        console.error('S3 Stream Error:', err);
    });
    
    archive.append(s3Stream, { 
        name: fileInfo.file_name,
        store: !needCompress
    });
    
    archive.finalize();
}

// ✅ دالة مساعدة: الحصول على Content-Type
function getContentType(filename) {
    if (!filename) return 'application/octet-stream';
    const ext = filename.split('.').pop().toLowerCase();
    
    const contentTypes = {
        // صور
        'jpg': 'image/jpeg',
        'jpeg': 'image/jpeg',
        'png': 'image/png',
        'gif': 'image/gif',
        'webp': 'image/webp',
        'svg': 'image/svg+xml',
        'bmp': 'image/bmp',
        'ico': 'image/x-icon',
        // فيديو
        'mp4': 'video/mp4',
        'webm': 'video/webm',
        'mov': 'video/quicktime',
        'avi': 'video/x-msvideo',
        'mkv': 'video/x-matroska',
        'm4v': 'video/x-m4v',
        '3gp': 'video/3gpp',
        // صوت
        'mp3': 'audio/mpeg',
        'wav': 'audio/wav',
        'ogg': 'audio/ogg',
        'flac': 'audio/flac',
        'aac': 'audio/aac',
        'm4a': 'audio/mp4',
        // مستندات
        'pdf': 'application/pdf',
        'doc': 'application/msword',
        'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'txt': 'text/plain',
        // أخرى
        'zip': 'application/zip',
        'rar': 'application/vnd.rar',
        '7z': 'application/x-7z-compressed'
    };
    
    return contentTypes[ext] || 'application/octet-stream';
}

// ==================== دالة تنزيل المجلدات (مُصححة) ====================
async function downloadFolder(folderInfo, res, isProtected, password, hasPreviewAccess = false) {
    const folderPath = folderInfo.path === '/' 
        ? `/${folderInfo.file_name}` 
        : `${folderInfo.path}/${folderInfo.file_name}`;
    
    console.log(`📁 Downloading folder: ${folderPath}`);

    // 1. جلب إعدادات التشفير
    let encryptionMethod = 'aes256';
    try {
        const settingsRes = await pool.query('SELECT encryption_method FROM user_settings WHERE user_id = $1', [USER_ID]);
        if (settingsRes.rows.length > 0 && settingsRes.rows[0].encryption_method) {
            encryptionMethod = settingsRes.rows[0].encryption_method;
        }
    } catch(e) {
        console.warn("Could not fetch encryption settings, defaulting to AES-256");
    }

    // 2. جلب جميع المجلدات المحمية
    const protectedFoldersRes = await pool.query(
        `SELECT uf.path, uf.file_name, fp.password, uf.minio_key
         FROM user_files uf
         JOIN file_protections fp ON uf.minio_key = fp.file_key
         WHERE uf.user_id = $1 AND uf.type = 'folder' AND uf.deleted = false`,
        [USER_ID]
    );

    // ⭐ دالة لتوحيد شكل المسارات (إزالة الشرطة من البداية والنهاية لتجنب مشاكل DB)
    const normalizePath = (p) => {
        if (!p) return '';
        return p.replace(/^\/+/, '').replace(/\/+$/, '');
    };

    const protectedFoldersMap = {};
    protectedFoldersRes.rows.forEach(f => {
        // توحيد المسار عند التخزين في الخريطة
        const pathPart = normalizePath(f.path);
        const fullPath = pathPart ? `${pathPart}/${f.file_name}` : f.file_name;
        
        protectedFoldersMap[fullPath] = {
            password: f.password ? f.password.trim() : null,
            name: f.file_name
        };
    });

    // ⭐ توحيد مسار المجلد الرئيسي
    const normalizedFolderPath = normalizePath(folderPath);

    // فحص ذاتي للمجلد الرئيسي
    const isRootActuallyProtected = protectedFoldersMap[normalizedFolderPath] && protectedFoldersMap[normalizedFolderPath].password;
    const finalPassword = isRootActuallyProtected ? protectedFoldersMap[normalizedFolderPath].password : password;
    const shouldEncryptEntireFolder = isRootActuallyProtected || (isProtected && !hasPreviewAccess && encryptionMethod === 'aes256');

    // 3. جلب جميع الملفات
    const filesResult = await pool.query(
        `SELECT uf.*, fp.password AS file_password 
         FROM user_files uf
         LEFT JOIN file_protections fp ON uf.minio_key = fp.file_key AND uf.user_id = fp.user_id
         WHERE uf.user_id = $1 
         AND (uf.path = $2 OR uf.path LIKE $3) 
         AND uf.deleted = false 
         AND uf.type != 'folder'
         ORDER BY uf.path, uf.file_name`,
        [USER_ID, folderPath, `${folderPath}/%`]
    );
    
    if (filesResult.rows.length === 0) {
        return res.status(404).json({ success: false, message: "المجلد فارغ" });
    }

    let archive;
    
    if (shouldEncryptEntireFolder) {
        archive = archiver('zip-encrypted', {
            zlib: { level: 9 },
            encryptionMethod: 'aes256',
            password: finalPassword
        });
        console.log(`🔒 Creating fully encrypted ZIP for root folder`);
    } else {
        archive = archiver('zip', { zlib: { level: 9 } });
    }
    
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(folderInfo.file_name)}.zip`);
    
    archive.on('error', (err) => {
        console.error('Archive error:', err);
        if (!res.headersSent) {
            res.status(500).json({ success: false, message: "خطأ في إنشاء الملف المضغوط" });
        }
    });
    
    archive.pipe(res);

    // ⭐ دالة محسنة للعثور على المجلد المحمي الأب (مع توحيد المسارات)
    const findRelevantProtectedParent = (filePath) => {
        // نحول المسار للصيغة الموحدة
        let checkPath = normalizePath(filePath);
        
        // نبدأ البحث من الملف للأعلى
        while (checkPath && checkPath.length >= normalizedFolderPath.length) {
            // إذا وجدنا المجلد في الخريطة
            if (protectedFoldersMap[checkPath]) {
                // إذا كان المجلد المحمي هو نفسه المجلد الرئيسي الذي ننزله، والتشفير الكلي مفعل
                // فهنا نعود بـ null لكي تتم معاملة الملفات كملفات عادية داخل الأرشيف المشفر الرئيسي
                if (checkPath === normalizedFolderPath && shouldEncryptEntireFolder) {
                    return null;
                }
                return checkPath; // وجدنا مجلداً محمياً فرعياً
            }
            
            // الصعود لمستوى أعلى (إزالة اسم الملف/المجلد الأخير)
            const lastSlash = checkPath.lastIndexOf('/');
            if (lastSlash > 0) checkPath = checkPath.substring(0, lastSlash);
            else break;
        }
        return null;
    };

    const processedProtectedFolders = new Set();
    
    for (const file of filesResult.rows) {
        try {
            // نمرر المسار للدالة لتجد المجلد المحمي الأب (إن وجد)
            const parentProtectedPath = findRelevantProtectedParent(file.path);
            
            // حساب المسار داخل الـ ZIP
            const relativePath = file.path.replace(folderPath, '').replace(/^\//, '');
            const zipPath = relativePath ? `${relativePath}/${file.file_name}` : file.file_name;

            // 1. المعالجة للمجلدات المحمية الفرعية
            if (parentProtectedPath) {
                // لم يتم معالجة هذا المجلد المحمي من قبل؟
                if (!processedProtectedFolders.has(parentProtectedPath)) {
                    // حساب مسار الـ zip الفرعي
                    const relativeProtectedPath = parentProtectedPath.replace(normalizedFolderPath, '').replace(/^\//, '');
                    const finalZipPath = `${relativeProtectedPath}.zip`;
                    
                    console.log(`   🔒 Packaging protected subfolder: ${finalZipPath}`);
                    
                    const subArchive = archiver('zip-encrypted', {
                        zlib: { level: 9 },
                        encryptionMethod: 'aes256',
                        password: protectedFoldersMap[parentProtectedPath].password
                    });
                    
                    // نمر على كل الملفات لنضعها داخل هذا المجلد المحمي
                    for (const subFile of filesResult.rows) {
                        // ⭐ ملاحظة هامة: نستخدم normalizePath للمقارنة الدقيقة
                        const subFileNormPath = normalizePath(subFile.path);
                         
                         // التحقق: هل الملف يتبع لهذا المجلد المحمي؟
                         if (subFileNormPath === parentProtectedPath || subFileNormPath.startsWith(parentProtectedPath + '/')) {
                             
                             // منطق المجلدات المتداخلة (Nested)
                             let nestedProtectedPath = null;
                             let checkNested = subFileNormPath;
                             while (checkNested.length > parentProtectedPath.length) {
                                 if (protectedFoldersMap[checkNested] && checkNested !== parentProtectedPath) {
                                     nestedProtectedPath = checkNested;
                                     break;
                                 }
                                 const lastSlash = checkNested.lastIndexOf('/');
                                 if (lastSlash > 0) checkNested = checkNested.substring(0, lastSlash);
                                 else break;
                             }
                             
                             if (nestedProtectedPath) {
                                 if (!processedProtectedFolders.has(nestedProtectedPath)) {
                                     const nestedRelative = nestedProtectedPath.replace(parentProtectedPath, '').replace(/^\//, '');
                                     const nestedZipPath = `${nestedRelative}.zip`;
                                     const nestedArchive = archiver('zip-encrypted', {
                                         zlib: { level: 9 },
                                         encryptionMethod: 'aes256',
                                         password: protectedFoldersMap[nestedProtectedPath].password
                                     });
                                     for (const nestedFile of filesResult.rows) {
                                         const nestedFileNormPath = normalizePath(nestedFile.path);
                                         if (nestedFileNormPath === nestedProtectedPath || nestedFileNormPath.startsWith(nestedProtectedPath + '/')) {
                                             const nestedStream = s3.getObject({ Bucket: BUCKET_NAME, Key: nestedFile.minio_key }).createReadStream();
                                             
                                             // حساب المسار داخل الـ Nested Zip
                                             const pathInNested = nestedFile.path.replace(new RegExp(`^/?${nestedProtectedPath.replace(/\//g, '\\/')}/?`), '');
                                             const finalNestedPath = pathInNested ? `${pathInNested}/${nestedFile.file_name}` : nestedFile.file_name;
                                             
                                             nestedArchive.append(nestedStream, { name: finalNestedPath, store: !shouldCompress(nestedFile.file_name) });
                                         }
                                     }
                                     nestedArchive.finalize();
                                     subArchive.append(nestedArchive, { name: nestedZipPath });
                                     processedProtectedFolders.add(nestedProtectedPath);
                                 }
                             } 
                             else {
                                 // إضافة ملف عادي داخل المجلد المحمي الفرعي
                                 const s3Stream = s3.getObject({ Bucket: BUCKET_NAME, Key: subFile.minio_key }).createReadStream();
                                 
                                 // ⭐ حساب المسار النسبي داخل الـ subArchive
                                 // نزيل جزء مسار المجلد المحمي من مسار الملف
                                 const subRelativePath = subFile.path.replace(new RegExp(`^/?${parentProtectedPath.replace(/\//g, '\\/')}/?`), '');
                                 const subZipPath = subRelativePath ? `${subRelativePath}/${subFile.file_name}` : subFile.file_name;
                                
                                 if (subFile.file_password) {
                                     const innerArchive = archiver('zip-encrypted', {
                                         zlib: { level: 9 },
                                         encryptionMethod: 'aes256',
                                         password: subFile.file_password.trim()
                                     });
                                     innerArchive.append(s3Stream, { name: subFile.file_name, store: !shouldCompress(subFile.file_name) });
                                     innerArchive.finalize();
                                     subArchive.append(innerArchive, { name: `${subZipPath}.zip` });
                                 } else {
                                     subArchive.append(s3Stream, { name: subZipPath, store: !shouldCompress(subFile.file_name) });
                                 }
                             }
                         }
                    }
                    
                    subArchive.finalize();
                    archive.append(subArchive, { name: finalZipPath });
                    processedProtectedFolders.add(parentProtectedPath);
                }
                // ⭐ هام جداً: نستخدم continue لمنع الكود من تنفيذ باقي الأوامر
                // لأن هذا الملف تمت معالجته داخل الكتلة أعلاه
                continue; 
            }
            
            // 2. ملف فردي محمي
            else if (file.file_password) {
                console.log(`   🔒 Encrypting single file: ${zipPath}.zip`);
                const s3Stream = s3.getObject({ Bucket: BUCKET_NAME, Key: file.minio_key }).createReadStream();
                
                const encryptedSubArchive = archiver('zip-encrypted', {
                    zlib: { level: 9 },
                    encryptionMethod: 'aes256',
                    password: file.file_password.trim()
                });
                
                encryptedSubArchive.append(s3Stream, { name: file.file_name, store: !shouldCompress(file.file_name) });
                encryptedSubArchive.finalize();
                
                archive.append(encryptedSubArchive, { name: `${zipPath}.zip` });
            }
            
            // 3. ملف عادي
            else {
                const s3Stream = s3.getObject({ Bucket: BUCKET_NAME, Key: file.minio_key }).createReadStream();
                archive.append(s3Stream, { name: zipPath, store: !shouldCompress(file.file_name) });
            }
            
        } catch (err) {
            console.warn(`   Warning: Could not add file ${file.file_name}:`, err.message);
        }
    }
    
    await archive.finalize();
}

// ==================== 4-6. Trash Operations ====================
// ==================== 9. Move (مُصحح) ====================
router.post('/move', async (req, res) => {
    const { keys, destination } = req.body;
    if (!keys?.length) return res.status(400).json({ success: false, message: "لم يتم تحديد ملفات" });
    
    const client = await pool.connect(); // استخدام عميل مستقل للمعاملة
    
    try {
        await client.query('BEGIN'); // بدء المعاملة

        // 1. جلب معلومات العناصر التي سيتم نقلها
        const itemsRes = await client.query(
            'SELECT minio_key, file_name, path, type FROM user_files WHERE minio_key = ANY($1) AND user_id = $2',
            [keys, USER_ID]
        );

        const items = itemsRes.rows;
        let movedCount = 0;

        for (const item of items) {
            // حساب المسار الكامل القديم للعنصر
            const oldFullPath = item.path === '/' ? `/${item.file_name}` : `${item.path}/${item.file_name}`;
            
            // تحديث مسار العنصر نفسه (نقله للمكان الجديد)
            await client.query(
                `UPDATE user_files SET path = $1, updated_at = NOW() 
                 WHERE minio_key = $2 AND user_id = $3`,
                [destination || '/', item.minio_key, USER_ID]
            );
            movedCount++;

            // 2. إذا كان العنصر مجلد، يجب تحديث مسارات جميع محتوياته
            if (item.type === 'folder') {
                // حساب المسار الكامل الجديد للمجلد
                const newFullPath = destination === '/' ? `/${item.file_name}` : `${destination}/${item.file_name}`;
                
                console.log(`📂 Moving folder: ${oldFullPath} -> ${newFullPath}`);

                // تحديث مسارات الملفات والمجلدات الفرعية
                // المنطق: استبدل بداية المسار القديم بالم新路 الجديد
                // مثال: ملف في /old/sub/file.txt ينقل إلى /new/sub/file.txt
                const updateQuery = `
                    UPDATE user_files 
                    SET path = $1 || SUBSTRING(path FROM LENGTH($2) + 1),
                        updated_at = NOW()
                    WHERE user_id = $3 
                    AND (path = $2 OR path LIKE $2 || '/%') 
                    AND deleted = false
                `;
                
                await client.query(updateQuery, [newFullPath, oldFullPath, USER_ID]);
            }
        }

        await client.query('COMMIT'); // تأكيد المعاملة
        
        res.json({ success: true, message: `تم نقل ${movedCount} عنصر ومحتوياته بنجاح`, movedCount: movedCount });
        
    } catch (err) {
        await client.query('ROLLBACK'); // التراجع عند الخطأ
        console.error("Move error:", err);
        res.status(500).json({ success: false, message: err.message });
    } finally {
        client.release(); // إعادة الاتصال للمجمع
    }
});

router.post('/trash/restore', async (req, res) => {
    const { keys } = req.body;
    if (!keys?.length) return res.status(400).json({ success: false, message: "لم يتم تحديد ملفات" });
    
    try {
        const result = await pool.query(
            `UPDATE user_files SET deleted = false, deleted_at = NULL 
             WHERE minio_key = ANY($1) AND deleted = true AND user_id = $2 RETURNING minio_key`,
            [keys, USER_ID]
        );
        res.json({ success: true, message: `تم استعادة ${result.rows.length} عنصر`, restoredCount: result.rows.length });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

router.post('/delete/permanent', async (req, res) => {
    const { keys } = req.body;
    if (!keys?.length) return res.status(400).json({ success: false, message: "لم يتم تحديد ملفات" });
    
    try {
        const items = await pool.query(
            'SELECT minio_key, file_name, path, type FROM user_files WHERE minio_key = ANY($1) AND user_id = $2', 
            [keys, USER_ID]
        );
        
        let allMinioKeys = new Set(keys);
        
        for (const item of items.rows) {
            if (item.type === 'folder') {
                const folderPath = item.path === '/' ? `/${item.file_name}` : `${item.path}/${item.file_name}`;
                
                const children = await pool.query(
                    `SELECT minio_key FROM user_files 
                     WHERE user_id = $1 AND (path = $2 OR path LIKE $3)`,
                    [USER_ID, folderPath, `${folderPath}/%`]
                );
                
                children.rows.forEach(c => allMinioKeys.add(c.minio_key));
            }
        }
        
        const keysArray = Array.from(allMinioKeys);
        
        for (const key of keysArray) {
            try { 
                await s3.deleteObject({ Bucket: BUCKET_NAME, Key: key }).promise(); 
            } catch (e) {
                console.warn(`Warning: Could not delete ${key}`);
            }
        }
        
        await pool.query('DELETE FROM file_protections WHERE file_key = ANY($1)', [keysArray]);
        
        const result = await pool.query(
            'DELETE FROM user_files WHERE minio_key = ANY($1) AND user_id = $2 RETURNING minio_key', 
            [keysArray, USER_ID]
        );
        
        res.json({ success: true, message: `تم حذف ${result.rows.length} عنصر نهائياً`, deletedCount: result.rows.length });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== 7. Star ====================
router.post('/star/toggle', async (req, res) => {
    const { key } = req.body;
    if (!key) return res.status(400).json({ success: false, message: "مفتاح مفقود" });
    
    try {
        const result = await pool.query(
            `UPDATE user_files SET starred = NOT starred WHERE minio_key = $1 AND user_id = $2 RETURNING starred`,
            [key, USER_ID]
        );
        if (!result.rows.length) return res.status(404).json({ success: false, message: "الملف غير موجود" });
        res.json({ success: true, starred: result.rows[0].starred, message: result.rows[0].starred ? "تم التمييز" : "تم إلغاء التمييز" });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== 8. Rename ====================
router.post('/rename', async (req, res) => {
    const { key, newName } = req.body;
    
    if (!key || !newName || newName.trim() === '') {
        return res.status(400).json({ success: false, message: "بيانات ناقصة" });
    }

    try {
        const currentResult = await pool.query(
            'SELECT * FROM user_files WHERE minio_key = $1 AND user_id = $2',
            [key, USER_ID]
        );
        
        if (currentResult.rows.length === 0) {
            return res.status(404).json({ success: false, message: "الملف غير موجود" });
        }
        
        const currentFile = currentResult.rows[0];
        const cleanNewName = newName.trim();
        const newType = getFileType(cleanNewName);
        const parentPath = currentFile.path;
        
        console.log(`✏️ Rename: "${currentFile.file_name}" → "${cleanNewName}"`);
        
        const duplicateCheck = await pool.query(
            `SELECT id FROM user_files 
             WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = $4 AND deleted = false AND minio_key != $5`,
            [USER_ID, cleanNewName, parentPath, currentFile.type, key]
        );
        
        if (duplicateCheck.rows.length > 0) {
            return res.status(400).json({ 
                success: false, 
                message: currentFile.type === 'folder' ? "يوجد مجلد بهذا الاسم" : "يوجد ملف بهذا الاسم"
            });
        }
        
        await pool.query(
            `UPDATE user_files SET file_name = $1, type = $2, updated_at = NOW() WHERE minio_key = $3 AND user_id = $4`,
            [cleanNewName, newType, key, USER_ID]
        );
        
        if (currentFile.type === 'folder') {
            const oldFolderName = currentFile.file_name;
            const oldPath = parentPath === '/' ? `/${oldFolderName}` : `${parentPath}/${oldFolderName}`;
            const newPath = parentPath === '/' ? `/${cleanNewName}` : `${parentPath}/${cleanNewName}`;
            
            console.log(`   📁 Updating children: "${oldPath}" → "${newPath}"`);
            
            await pool.query(
                `UPDATE user_files 
                 SET path = $1 || SUBSTRING(path FROM LENGTH($2) + 1),
                     updated_at = NOW()
                 WHERE user_id = $3 
                 AND (path = $2 OR path LIKE $2 || '/%')
                 AND deleted = false`,
                [newPath, oldPath, USER_ID]
            );
        }
        
        const updatedResult = await pool.query(
            'SELECT * FROM user_files WHERE minio_key = $1 AND user_id = $2',
            [key, USER_ID]
        );
        
        console.log(`   ✅ Rename complete`);
        
        res.json({ 
            success: true, 
            message: "تم تغيير الاسم بنجاح", 
            file: updatedResult.rows[0] 
        });
        
    } catch (err) {
        console.error("🛑 Rename error:", err.message);
        res.status(500).json({ success: false, message: "فشل تغيير الاسم: " + err.message });
    }
});

// ==================== 9. Move ====================
router.post('/move', async (req, res) => {
    const { keys, destination } = req.body;
    if (!keys?.length) return res.status(400).json({ success: false, message: "لم يتم تحديد ملفات" });
    
    try {
        const result = await pool.query(
            `UPDATE user_files SET path = $1, updated_at = NOW() WHERE minio_key = ANY($2) AND user_id = $3 RETURNING minio_key`,
            [destination || '/', keys, USER_ID]
        );
        res.json({ success: true, message: `تم نقل ${result.rows.length} عنصر`, movedCount: result.rows.length });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== 10. Copy ====================
router.post('/copy', async (req, res) => {
    const { key, destination } = req.body;
    if (!key) return res.status(400).json({ success: false, message: "مفتاح مفقود" });
    
    try {
        const original = await pool.query('SELECT * FROM user_files WHERE minio_key = $1 AND user_id = $2', [key, USER_ID]);
        if (!original.rows.length) return res.status(404).json({ success: false, message: "الملف غير موجود" });
        
        const o = original.rows[0];
        
        if (o.type === 'folder') {
            return await copyFolder(o, destination, res);
        }
        
        const newKey = `${Date.now()}-copy-${Math.random().toString(36).substr(2, 9)}-${o.file_name}`;
        
        await s3.copyObject({ Bucket: BUCKET_NAME, CopySource: `${BUCKET_NAME}/${key}`, Key: newKey }).promise();
        
        const result = await pool.query(
            `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, starred, deleted, type)
             VALUES ($1, $2, $3, $4, $5, false, false, $6) RETURNING *`,
            [USER_ID, `نسخة - ${o.file_name}`, newKey, safeFileSize(o.file_size_bytes), destination || '/', o.type]
        );
        
        const protCheck = await pool.query(
            'SELECT password FROM file_protections WHERE file_key = $1 AND user_id = $2',
            [key, USER_ID]
        );
        
        if (protCheck.rows.length > 0) {
            await pool.query(
                `INSERT INTO file_protections (user_id, file_key, password) VALUES ($1, $2, $3)`,
                [USER_ID, newKey, protCheck.rows[0].password]
            );
            console.log(`🔒 Protection copied for: ${o.file_name}`);
        }
        
        console.log(`📄 Copied file: ${o.file_name}`);
        res.json({ success: true, message: "تم نسخ الملف", file: result.rows[0] });
    } catch (err) {
        console.error("Copy error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== دالة نسخ المجلد مع محتوياته ====================
async function copyFolder(folderInfo, destination, res) {
    const originalFolderPath = folderInfo.path === '/' 
        ? `/${folderInfo.file_name}` 
        : `${folderInfo.path}/${folderInfo.file_name}`;
    
    console.log(`📁 Copying folder: ${originalFolderPath} → ${destination || '/'}`);
    
    const contentsResult = await pool.query(
        `SELECT * FROM user_files 
         WHERE user_id = $1 
         AND (path = $2 OR path LIKE $3) 
         AND deleted = false
         ORDER BY path, file_name`,
        [USER_ID, originalFolderPath, `${originalFolderPath}/%`]
    );
    
    const contents = contentsResult.rows;
    console.log(`   Found ${contents.length} items to copy`);
    
    let newFolderName = `نسخة - ${folderInfo.file_name}`;
    
    const existingFolder = await pool.query(
        `SELECT id FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder' AND deleted = false`,
        [USER_ID, newFolderName, destination || '/']
    );
    
    if (existingFolder.rows.length > 0) {
        for (let i = 1; i <= 100; i++) {
            const testName = `نسخة (${i}) - ${folderInfo.file_name}`;
            const checkExist = await pool.query(
                `SELECT id FROM user_files 
                 WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder' AND deleted = false`,
                [USER_ID, testName, destination || '/']
            );
            if (checkExist.rows.length === 0) {
                newFolderName = testName;
                break;
            }
        }
    }
    
    const newFolderKey = `folders/${USER_ID}/${Date.now()}-${Math.random().toString(36).substr(2, 9)}/`;
    const newFolderPath = destination === '/' ? `/${newFolderName}` : `${destination}/${newFolderName}`;
    
    try {
        await s3.putObject({
            Bucket: BUCKET_NAME,
            Key: newFolderKey,
            Body: '',
            ContentType: 'application/x-directory'
        }).promise();
    } catch (e) {
        console.warn("S3 folder warning:", e.message);
    }
    
    const folderResult = await pool.query(
        `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type, deleted, starred)
         VALUES ($1, $2, $3, 0, $4, 'folder', false, false) RETURNING *`,
        [USER_ID, newFolderName, newFolderKey, destination || '/']
    );
    
    const folderProt = await pool.query(
        'SELECT password FROM file_protections WHERE file_key = $1 AND user_id = $2', 
        [folderInfo.minio_key, USER_ID]
    );
    if (folderProt.rows.length > 0) {
        await pool.query(
            `INSERT INTO file_protections (user_id, file_key, password) VALUES ($1, $2, $3)`, 
            [USER_ID, newFolderKey, folderProt.rows[0].password]
        );
    }
    
    console.log(`   📁 Created folder: ${newFolderName}`);
    
    let copiedCount = 1;
    let totalSize = 0;
    
    for (const item of contents) {
        try {
            const relativePath = item.path.replace(originalFolderPath, '');
            const newItemPath = newFolderPath + relativePath;
            
            if (item.type === 'folder') {
                const newSubFolderKey = `${newFolderKey}${Date.now()}-${Math.random().toString(36).substr(2, 9)}/`;
                
                try {
                    await s3.putObject({
                        Bucket: BUCKET_NAME,
                        Key: newSubFolderKey,
                        Body: '',
                        ContentType: 'application/x-directory'
                    }).promise();
                } catch (e) {}
                
                await pool.query(
                    `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type, deleted, starred)
                     VALUES ($1, $2, $3, 0, $4, 'folder', false, false)`,
                    [USER_ID, item.file_name, newSubFolderKey, newItemPath]
                );

                const subProt = await pool.query(
                    'SELECT password FROM file_protections WHERE file_key = $1 AND user_id = $2', 
                    [item.minio_key, USER_ID]
                );
                if (subProt.rows.length > 0) {
                    await pool.query(
                        `INSERT INTO file_protections (user_id, file_key, password) VALUES ($1, $2, $3)`, 
                        [USER_ID, newSubFolderKey, subProt.rows[0].password]
                    );
                }

            } else {
                const newFileKey = `${newFolderKey}${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${item.file_name}`;
                
                await s3.copyObject({
                    Bucket: BUCKET_NAME,
                    CopySource: `${BUCKET_NAME}/${item.minio_key}`,
                    Key: newFileKey
                }).promise();
                
                const safeSize = safeFileSize(item.file_size_bytes);
                
                await pool.query(
                    `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type, deleted, starred)
                     VALUES ($1, $2, $3, $4, $5, $6, false, false)`,
                    [USER_ID, item.file_name, newFileKey, safeSize, newItemPath, item.type]
                );
                
                const fileProt = await pool.query(
                    'SELECT password FROM file_protections WHERE file_key = $1 AND user_id = $2', 
                    [item.minio_key, USER_ID]
                );
                if (fileProt.rows.length > 0) {
                    await pool.query(
                        `INSERT INTO file_protections (user_id, file_key, password) VALUES ($1, $2, $3)`, 
                        [USER_ID, newFileKey, fileProt.rows[0].password]
                    );
                }

                totalSize += safeSize;
            }
            
            copiedCount++;
        } catch (err) {
            console.warn(`   Warning: Could not copy ${item.file_name}:`, err.message);
        }
    }
    
    console.log(`   ✅ Copied ${copiedCount} items total`);
    
    res.json({ 
        success: true, 
        message: `تم نسخ المجلد مع ${copiedCount - 1} عنصر`, 
        file: folderResult.rows[0],
        stats: { copiedItems: copiedCount, totalSize: totalSize }
    });
}

// ==================== 11. Create Folder ====================
router.post('/create/folder', async (req, res) => {
    const { name, path: folderPath } = req.body;
    if (!name?.trim()) return res.status(400).json({ success: false, message: "اسم المجلد مطلوب" });
    
    try {
        const folderName = name.trim();
        
        const existing = await pool.query(
            `SELECT id FROM user_files WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder' AND deleted = false`,
            [USER_ID, folderName, folderPath || '/']
        );
        
        if (existing.rows.length > 0) {
            return res.status(400).json({ success: false, message: "يوجد مجلد بهذا الاسم" });
        }
        
        const folderResult = await createFolder(USER_ID, folderPath || '/', folderName);
        
        res.json({ 
            success: true, 
            message: "تم إنشاء المجلد", 
            file: {
                id: folderResult.id,
                file_name: folderName,
                minio_key: folderResult.minioKey,
                path: folderPath || '/',
                type: 'folder'
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== 12. Create File ====================
router.post('/create/file', async (req, res) => {
    const { name, path: filePath, type } = req.body;
    if (!name?.trim()) return res.status(400).json({ success: false, message: "اسم الملف مطلوب" });
    
    try {
        const uniqueKey = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${name.trim()}`;
        const contentTypes = { 
            text: 'text/plain', 
            doc: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 
            sheet: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' 
        };
        
        await s3.putObject({ 
            Bucket: BUCKET_NAME, 
            Key: uniqueKey, 
            Body: '', 
            ContentType: contentTypes[type] || 'application/octet-stream' 
        }).promise();
        
        const result = await pool.query(
            `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type) VALUES ($1, $2, $3, 0, $4, $5) RETURNING *`,
            [USER_ID, name.trim(), uniqueKey, filePath || '/', getFileType(name)]
        );
        res.json({ success: true, message: "تم إنشاء الملف", file: result.rows[0] });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== 13. Details ====================
router.get(/^\/details\/(.*)/, async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM user_files WHERE minio_key = $1 AND user_id = $2', [req.params[0], USER_ID]);
        if (!result.rows.length) return res.status(404).json({ success: false, message: "الملف غير موجود" });
        res.json({ success: true, file: result.rows[0] });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== 14. Cleanup ====================
router.post('/cleanup', async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM user_files 
             WHERE (file_name IS NULL OR file_name = 'undefined' OR file_name = 'null' OR file_name = '') 
             AND user_id = $1 RETURNING id`, 
            [USER_ID]
        );
        res.json({ success: true, message: `تم حذف ${result.rows.length} عنصر غير صالح`, deletedCount: result.rows.length });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== 15. Clean Duplicates ====================
router.post('/clean-duplicates', async (req, res) => {
    try {
        const duplicates = await pool.query(`
            WITH ranked AS (
                SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id, path, file_name, type ORDER BY id) as rn
                FROM user_files WHERE user_id = $1 AND deleted = false
            ) SELECT id FROM ranked WHERE rn > 1
        `, [USER_ID]);
        
        for (const row of duplicates.rows) {
            const f = await pool.query('SELECT minio_key FROM user_files WHERE id = $1', [row.id]);
            if (f.rows[0]) try { 
                await s3.deleteObject({ Bucket: BUCKET_NAME, Key: f.rows[0].minio_key }).promise(); 
            } catch (e) {}
        }
        
        if (duplicates.rows.length) {
            await pool.query('DELETE FROM user_files WHERE id = ANY($1)', [duplicates.rows.map(r => r.id)]);
        }
        
        res.json({ success: true, message: `تم حذف ${duplicates.rows.length} عنصر مكرر`, stats: { deletedFiles: duplicates.rows.length } });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== 16. Reset All ====================
router.post('/reset-all', async (req, res) => {
    try {
        console.log('🔄 Resetting system...');
        
        const files = await pool.query('SELECT minio_key FROM user_files WHERE user_id = $1', [USER_ID]);
        for (const f of files.rows) {
            try { 
                await s3.deleteObject({ Bucket: BUCKET_NAME, Key: f.minio_key }).promise(); 
            } catch (e) {}
        }
        
        await pool.query('DELETE FROM user_files WHERE user_id = $1', [USER_ID]);
        await pool.query('DELETE FROM file_protections WHERE user_id = $1', [USER_ID]);
        await pool.query('DELETE FROM transfer_logs WHERE user_id = $1', [USER_ID]);
        await pool.query(
            `UPDATE user_settings 
             SET user_name = 'مستخدم', theme = 'light', lang = 'ar', lock_enabled = false, app_password = NULL 
             WHERE user_id = $1`, 
            [USER_ID]
        );
        
        recentFolders.clear();
        recentFiles.clear();
        previewAccessTokens.clear();
        
        console.log('✅ Reset complete');
        res.json({ success: true, message: "تم إعادة تعيين النظام" });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== Settings ====================
router.get('/settings', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM user_settings WHERE user_id = $1', [USER_ID]);
        if (!result.rows.length) {
            await pool.query('INSERT INTO user_settings (user_id) VALUES ($1)', [USER_ID]);
            return res.json({ 
                success: true, 
                settings: { 
                    user_name: 'مستخدم', 
                    theme: 'light', 
                    lang: 'ar', 
                    lock_enabled: false, 
                    app_password: null,
                    encryption_method: 'aes256'
                } 
            });
        }
        const settings = result.rows[0];
        if (!settings.encryption_method) {
            settings.encryption_method = 'aes256';
        }
        res.json({ success: true, settings: settings });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

router.post('/settings', async (req, res) => {
    const { user_name, theme, lang, lock_enabled, app_password, encryption_method } = req.body;
    try {
        const finalPassword = lock_enabled === false ? null : app_password;
        
        const query = `
            INSERT INTO user_settings (user_id, user_name, theme, lang, lock_enabled, app_password, encryption_method)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (user_id) 
            DO UPDATE SET 
                user_name = COALESCE($2, user_settings.user_name),
                theme = COALESCE($3, user_settings.theme),
                lang = COALESCE($4, user_settings.lang),
                lock_enabled = COALESCE($5, user_settings.lock_enabled),
                app_password = COALESCE($6, user_settings.app_password),
                encryption_method = COALESCE($7, user_settings.encryption_method)
            RETURNING *
        `;
        
        const result = await pool.query(query, [
            USER_ID, 
            user_name || 'مستخدم', 
            theme || 'light', 
            lang || 'ar', 
            lock_enabled || false, 
            finalPassword,
            encryption_method || 'aes256'
        ]);
        
        res.json({ success: true, settings: result.rows[0] });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==================== Protection ====================
router.get('/protected-files', async (req, res) => {
    try {
        const result = await pool.query('SELECT file_key FROM file_protections WHERE user_id = $1', [USER_ID]);
        res.json({ success: true, protectedKeys: result.rows.map(r => r.file_key) });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

router.post('/protect', async (req, res) => {
    const { file_key, password } = req.body;
    
    if (!file_key || !password) {
        return res.status(400).json({ success: false, message: "بيانات ناقصة" });
    }
    
    // ✅ إزالة المسافات من كلمة المرور
    const cleanPassword = password.trim();
    
    if (cleanPassword.length < 4) {
        return res.status(400).json({ success: false, message: "كلمة المرور قصيرة جداً" });
    }
    
    try {
        await pool.query(
            `INSERT INTO file_protections (user_id, file_key, password) VALUES ($1, $2, $3) 
             ON CONFLICT (user_id, file_key) DO UPDATE SET password = $3`, 
            [USER_ID, file_key, cleanPassword]
        );
        
        console.log(`🔒 Protection set for: ${file_key}`);
        res.json({ success: true, message: "تم حماية الملف" });
    } catch (err) { 
        res.status(500).json({ success: false, message: err.message }); 
    }
});

router.post('/unprotect', async (req, res) => {
    const { file_key, password } = req.body;
    
    if (!file_key) {
        return res.status(400).json({ success: false, message: "مفتاح مفقود" });
    }
    
    // ✅ إزالة المسافات
    const cleanPassword = password ? password.trim() : '';
    
    try {
        const check = await pool.query(
            'SELECT password FROM file_protections WHERE user_id = $1 AND file_key = $2', 
            [USER_ID, file_key]
        );
        
        if (!check.rows.length) {
            return res.status(404).json({ success: false, message: "الملف غير محمي" });
        }
        
        const storedPassword = check.rows[0].password ? check.rows[0].password.trim() : '';
        
        if (storedPassword !== cleanPassword) {
            return res.status(401).json({ success: false, message: "كلمة المرور غير صحيحة" });
        }
        
        await pool.query('DELETE FROM file_protections WHERE user_id = $1 AND file_key = $2', [USER_ID, file_key]);
        
        console.log(`🔓 Protection removed for: ${file_key}`);
        res.json({ success: true, message: "تم إزالة الحماية" });
    } catch (err) { 
        res.status(500).json({ success: false, message: err.message }); 
    }
});

router.post('/verify-password', async (req, res) => {
    const { file_key, password } = req.body;
    if (!file_key || !password) return res.status(400).json({ success: false, message: "بيانات ناقصة" });
    try {
        const result = await pool.query('SELECT password FROM file_protections WHERE user_id = $1 AND file_key = $2', [USER_ID, file_key]);
        if (!result.rows.length) return res.json({ success: true, valid: true });
        res.json({ success: true, valid: result.rows[0].password === password });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ==================== Logs ====================
router.get('/logs', async (req, res) => {
    const { type, limit = 50 } = req.query;
    try {
        let query = 'SELECT * FROM transfer_logs WHERE user_id = $1';
        const params = [USER_ID];
        if (type && ['upload', 'download'].includes(type)) { query += ' AND operation = $2'; params.push(type); }
        query += ` ORDER BY created_at DESC LIMIT $${params.length + 1}`;
        params.push(parseInt(limit));
        
        const result = await pool.query(query, params);
        const stats = await pool.query(
            `SELECT 
                COUNT(CASE WHEN operation = 'upload' THEN 1 END) as total_uploads, 
                COUNT(CASE WHEN operation = 'download' THEN 1 END) as total_downloads, 
                COALESCE(SUM(file_size), 0) as total_data 
             FROM transfer_logs 
             WHERE user_id = $1 AND status = 'completed'`, 
            [USER_ID]
        );
        
        res.json({ 
            success: true, 
            logs: result.rows, 
            stats: { 
                totalUploads: parseInt(stats.rows[0].total_uploads) || 0, 
                totalDownloads: parseInt(stats.rows[0].total_downloads) || 0, 
                totalData: safeFileSize(stats.rows[0].total_data) 
            } 
        });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

router.delete('/logs', async (req, res) => {
    const { type } = req.query;
    try {
        let query = 'DELETE FROM transfer_logs WHERE user_id = $1';
        const params = [USER_ID];
        if (type) { query += ' AND operation = $2'; params.push(type); }
        const result = await pool.query(query, params);
        res.json({ success: true, message: `تم حذف ${result.rowCount} سجل` });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

module.exports = router;