const fs = require('fs');
const path = require('path');
const { s3 } = require('./storage');
const pool = require('./db');

const BUCKET_NAME = 'cloud-uploads';
const ARCHIVE_ROOT = 'Z:\\'; // مسار القرص الشبكي
const LOCAL_ROOT = 'G:\\CloudData'; // مسار القرص المحلي

// دالة مساعدة لتحويل Stream إلى Promise
const streamToFile = (stream, filePath) => {
    return new Promise((resolve, reject) => {
        const writeStream = fs.createWriteStream(filePath);
        stream.pipe(writeStream)
            .on('finish', resolve)
            .on('error', (err) => {
                writeStream.close();
                reject(err);
            });
    });
};

async function moveSingleItemToArchive() {
    try {
        // 1. جلب عنصر واحد (ملف أو مجلد)
        const res = await pool.query(
            `SELECT id, minio_key, file_name, type FROM user_files 
             WHERE storage_location = 'local' 
             LIMIT 1`
        );

        if (res.rows.length === 0) return false;

        const item = res.rows[0];
        const sourceKey = item.minio_key;
        const destPath = path.join(ARCHIVE_ROOT, sourceKey);

        console.log(`🚚 Processing [${item.type}]: ${item.file_name}`);

        // ==========================================
        // حالة 1: مجلد (Folder)
        // ==========================================
        if (item.type === 'folder') {
            if (!fs.existsSync(destPath)) {
                fs.mkdirSync(destPath, { recursive: true });
            }
            
            // حذف العلامة من MinIO إذا وجدت
            try {
                await s3.deleteObject({ Bucket: BUCKET_NAME, Key: sourceKey }).promise();
            } catch (e) { /* تجاهل */ }

            await pool.query('UPDATE user_files SET storage_location = $1 WHERE id = $2', ['archive', item.id]);
            console.log(`✅ Folder archived: ${item.file_name}`);
            return true;
        }

        // ==========================================
        // حالة 2: ملف (File)
        // ==========================================
        
        // التأكد من وجود المجلد في Z
        const destDir = path.dirname(destPath);
        if (!fs.existsSync(destDir)) {
            fs.mkdirSync(destDir, { recursive: true });
        }

        // ⭐ المحاولة الأولى: محاولة قراءة الملف من MinIO (G)
        try {
            const readStream = s3.getObject({ 
                Bucket: BUCKET_NAME, 
                Key: sourceKey 
            }).createReadStream();

            // كتابة الملف في Z
            await streamToFile(readStream, destPath);

            // تحديث قاعدة البيانات
            await pool.query('UPDATE user_files SET storage_location = $1 WHERE id = $2', ['archive', item.id]);

            // حذف الملف من G (بعد النجاح)
            await s3.deleteObject({ Bucket: BUCKET_NAME, Key: sourceKey }).promise();

            console.log(`✅ File moved from G to Z: ${item.file_name}`);
            return true;

        } catch (err) {
            // ⭐ التعامل مع الخطأ: إذا الملف غير موجود في G (NoSuchKey)
            if (err.code === 'NoSuchKey' || err.statusCode === 404) {
                console.warn(`⚠️ File not in G: ${item.file_name}. Checking Z...`);

                // التحقق: هل الملف موجود في Z بالفعل؟
                if (fs.existsSync(destPath)) {
                    // الملف موجود في Z، إذن تم أرشفته سابقاً ولكن قاعدة البيانات لم تتحديث
                    console.log(`✅ Found in Z (DB Fix): ${item.file_name}`);
                    await pool.query('UPDATE user_files SET storage_location = $1 WHERE id = $2', ['archive', item.id]);
                    return true;
                } else {
                    // الملف غير موجود لا في G ولا في Z (ملف مفقود)
                    // سنقوم بتحديث حالته في قاعدة البيانات لتجاوزه مستقبلاً أو حذفه
                    console.error(`❌ Missing everywhere: ${item.file_name}. Marking as deleted.`);
                    await pool.query('UPDATE user_files SET deleted = true, deleted_at = NOW() WHERE id = $2', [item.id]);
                    return true; // أرجع true ليمر للحذاة التالية ولا يتوقف البرنامج
                }
            } else {
                // خطأ آخر (شبكة، صلاحيات، الخ)
                throw err;
            }
        }

    } catch (err) {
        console.error('❌ Critical Archive Error:', err.message);
        return false;
    }
}

// حلقة التشغيل المستمرة
async function startArchiver() {
    console.log('⚡ Hybrid Storage Archiver Started (Self-Healing Mode)...');
    
    while (true) {
        const moved = await moveSingleItemToArchive();
        
        // تنظيم السرعة
        if (moved) {
            await new Promise(resolve => setTimeout(resolve, 500));
        } else {
            await new Promise(resolve => setTimeout(resolve, 5000));
        }
    }
}

startArchiver();