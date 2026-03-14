// ============================================
// webdav.js - خادم WebDAV للربط مع الأنظمة
// ============================================

const express = require('express');
const router = express.Router();
const xml2js = require('xml2js');
const pool = require('./db');
const { s3 } = require('./storage');
const { promisify } = require('util');

const BUCKET_NAME = 'cloud-uploads';
const parseString = promisify(xml2js.parseString);
const builder = new xml2js.Builder({ 
    xmldec: { version: '1.0', encoding: 'UTF-8' },
    renderOpts: { pretty: false }
});

// ============================================
// Middleware للمصادقة Basic Auth
// ============================================
const basicAuthMiddleware = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Basic ')) {
        res.setHeader('WWW-Authenticate', 'Basic realm="Cloud G WebDAV"');
        return res.status(401).send('Authentication required');
    }
    
    try {
        const base64Credentials = authHeader.split(' ')[1];
        const credentials = Buffer.from(base64Credentials, 'base64').toString('utf8');
        const [email, password] = credentials.split(':');
        
        const userResult = await pool.query(
            'SELECT id, email, name, password_hash FROM users WHERE email = $1',
            [email]
        );
        
        if (userResult.rows.length === 0) {
            res.setHeader('WWW-Authenticate', 'Basic realm="Cloud G WebDAV"');
            return res.status(401).send('Invalid credentials');
        }
        
        const user = userResult.rows[0];
        const bcrypt = require('bcrypt');
        const isValid = await bcrypt.compare(password, user.password_hash);
        
        if (!isValid) {
            res.setHeader('WWW-Authenticate', 'Basic realm="Cloud G WebDAV"');
            return res.status(401).send('Invalid credentials');
        }
        
        req.user = user;
        req.userId = user.id;
        next();
        
    } catch (err) {
        console.error('WebDAV Auth Error:', err);
        res.setHeader('WWW-Authenticate', 'Basic realm="Cloud G WebDAV"');
        return res.status(401).send('Authentication failed');
    }
};

// ============================================
// دوال مساعدة
// ============================================
function parseWebDAVPath(urlPath) {
    let path = urlPath || '/';
    if (!path.startsWith('/')) path = '/' + path;
    
    try {
        path = decodeURIComponent(path);
    } catch (e) {}
    
    const parts = path.split('/').filter(p => p);
    const fileName = parts.length > 0 ? parts[parts.length - 1] : '';
    const parentPath = parts.length > 1 ? '/' + parts.slice(0, -1).join('/') : '/';
    
    return { path, parentPath, fileName, depth: parts.length };
}

function toWebDAVDate(date) {
    if (!date) return new Date().toUTCString();
    return new Date(date).toUTCString();
}

function generateFileResponse(file, fullPath) {
    const isFolder = file.type === 'folder';
    const href = encodeURI(fullPath || `/${file.file_name}`);
    
    return {
        'D:response': {
            'D:href': href,
            'D:propstat': {
                'D:prop': {
                    'D:displayname': file.file_name || 'root',
                    'D:getlastmodified': toWebDAVDate(file.upload_date || file.created_at),
                    'D:creationdate': toWebDAVDate(file.created_at),
                    'D:getcontentlength': isFolder ? 0 : (file.file_size_bytes || 0),
                    'D:getcontenttype': isFolder ? 'httpd/unix-directory' : 'application/octet-stream',
                    'D:resourcetype': isFolder ? { 'D:collection': '' } : {},
                    'D:iscollection': isFolder ? 1 : 0,
                    'D:executable': 0
                },
                'D:status': 'HTTP/1.1 200 OK'
            }
        }
    };
}

function getFileType(filename) {
    if (!filename) return 'file';
    const ext = filename.split('.').pop().toLowerCase();
    
    const types = {
        image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico'],
        video: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'wmv', 'flv', 'm4v'],
        audio: ['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a', 'wma'],
        pdf: ['pdf'],
        doc: ['doc', 'docx', 'txt', 'rtf', 'odt'],
        sheet: ['xls', 'xlsx', 'csv', 'ods'],
        zip: ['zip', 'rar', '7z', 'tar', 'gz']
    };
    
    for (const [type, exts] of Object.entries(types)) {
        if (exts.includes(ext)) return type;
    }
    return 'file';
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// ============================================
// المعالج الرئيسي - يستخدم router.use مع regex
// ============================================

// المصادحة أولاً
router.use(basicAuthMiddleware);

// معالج واحد لجميع المسارات (استخدام regex بدلاً من *)
router.use(/\/.*/, async (req, res, next) => {
    const method = req.method.toUpperCase();
    const { path, parentPath, fileName } = parseWebDAVPath(req.path);
    
    console.log(`📥 ${method} ${path}`);
    
    try {
        switch (method) {
            case 'OPTIONS':
                return handleOptions(res);
            case 'PROPFIND':
                return await handlePropfind(req, res, path);
            case 'GET':
                return await handleGet(req, res, path, parentPath, fileName);
            case 'HEAD':
                return await handleHead(req, res, path, parentPath, fileName);
            case 'PUT':
                return await handlePut(req, res, parentPath, fileName);
            case 'MKCOL':
                return await handleMkcol(req, res, parentPath, fileName);
            case 'DELETE':
                return await handleDelete(req, res, parentPath, fileName);
            case 'MOVE':
                return await handleMove(req, res, path, parentPath, fileName);
            case 'COPY':
                return await handleCopy(req, res, path, parentPath, fileName);
            default:
                return res.status(405).send('Method Not Allowed');
        }
    } catch (err) {
        console.error(`❌ ${method} Error:`, err);
        if (!res.headersSent) {
            res.status(500).send('Internal Server Error');
        }
    }
});

// ============================================
// دوال المعالجة
// ============================================

function handleOptions(res) {
    res.set({
        'DAV': '1, 2, 3',
        'Allow': 'OPTIONS, PROPFIND, GET, PUT, MKCOL, DELETE, MOVE, COPY, HEAD',
        'Content-Length': '0',
        'MS-Author-Via': 'DAV'
    });
    res.status(200).end();
}

async function handlePropfind(req, res, path) {
    const depthHeader = req.headers.depth || '1';
    const responses = [];
    
    // المجلد الحالي
    const currentDir = {
        file_name: path === '/' ? 'root' : path.split('/').filter(p => p).pop(),
        type: 'folder',
        created_at: new Date(),
        upload_date: new Date()
    };
    responses.push(generateFileResponse(currentDir, path));
    
    if (depthHeader !== '0') {
        const filesResult = await pool.query(
            `SELECT file_name, minio_key, file_size_bytes, upload_date, 
                    created_at, type, path 
             FROM user_files 
             WHERE user_id = $1 AND path = $2 AND deleted = false
             ORDER BY type DESC, file_name ASC`,
            [req.userId, path]
        );
        
        for (const file of filesResult.rows) {
            const filePath = path === '/' ? '/' + file.file_name : path + '/' + file.file_name;
            responses.push(generateFileResponse(file, filePath));
        }
    }
    
    const xml = builder.buildObject({
        'D:multistatus': {
            $: { 'xmlns:D': 'DAV:' },
            'D:response': responses
        }
    });
    
    res.set({
        'Content-Type': 'application/xml; charset=utf-8',
        'Content-Length': Buffer.byteLength(xml)
    });
    res.status(207).send(xml);
}

async function handleGet(req, res, path, parentPath, fileName) {
    if (path === '/') {
        res.set('Content-Type', 'text/html');
        return res.status(200).send('<h1>Cloud G WebDAV</h1>');
    }
    
    const fileResult = await pool.query(
        `SELECT * FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND deleted = false`,
        [req.userId, fileName, parentPath]
    );
    
    if (fileResult.rows.length === 0) {
        return res.status(404).send('Not Found');
    }
    
    const file = fileResult.rows[0];
    
    if (file.type === 'folder') {
        res.set('Content-Type', 'text/html');
        return res.status(200).send(`<html><body><h1>${file.file_name}</h1></body></html>`);
    }
    
    const protResult = await pool.query(
        'SELECT password FROM file_protections WHERE file_key = $1 AND user_id = $2',
        [file.minio_key, req.userId]
    );
    
    if (protResult.rows.length > 0) {
        res.setHeader('WWW-Authenticate', 'Basic realm="Protected File"');
        return res.status(401).send('This file is password protected');
    }
    
    const range = req.headers.range;
    const fileSize = file.file_size_bytes || 0;
    
    res.set({
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.file_name)}`,
        'Accept-Ranges': 'bytes'
    });
    
    if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        const chunkSize = (end - start) + 1;
        
        res.status(206);
        res.set({
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Content-Length': chunkSize
        });
        
        s3.getObject({
            Bucket: BUCKET_NAME,
            Key: file.minio_key,
            Range: `bytes=${start}-${end}`
        }).createReadStream().pipe(res);
    } else {
        res.set('Content-Length', fileSize);
        s3.getObject({
            Bucket: BUCKET_NAME,
            Key: file.minio_key
        }).createReadStream().pipe(res);
    }
}

async function handleHead(req, res, path, parentPath, fileName) {
    if (path === '/') {
        res.set({
            'Content-Type': 'httpd/unix-directory',
            'Content-Length': 0
        });
        return res.status(200).end();
    }
    
    const fileResult = await pool.query(
        `SELECT * FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND deleted = false`,
        [req.userId, fileName, parentPath]
    );
    
    if (fileResult.rows.length === 0) {
        return res.status(404).end();
    }
    
    const file = fileResult.rows[0];
    const isFolder = file.type === 'folder';
    
    res.set({
        'Content-Type': isFolder ? 'httpd/unix-directory' : 'application/octet-stream',
        'Content-Length': file.file_size_bytes || 0,
        'Last-Modified': toWebDAVDate(file.upload_date),
        'Accept-Ranges': 'bytes'
    });
    res.status(200).end();
}

async function handlePut(req, res, parentPath, fileName) {
    // التأكد من وجود المجلد الأب
    if (parentPath !== '/') {
        const folderParts = parentPath.split('/').filter(p => p);
        let currentPath = '/';
        
        for (const part of folderParts) {
            const folderResult = await pool.query(
                `SELECT id FROM user_files 
                 WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder'`,
                [req.userId, part, currentPath]
            );
            
            if (folderResult.rows.length === 0) {
                const folderKey = `folders/${req.userId}/${Date.now()}-${Math.random().toString(36).substr(2, 9)}/`;
                
                try {
                    await s3.putObject({
                        Bucket: BUCKET_NAME,
                        Key: folderKey,
                        Body: '',
                        ContentType: 'application/x-directory'
                    }).promise();
                } catch (e) {}
                
                await pool.query(
                    `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type, deleted)
                     VALUES ($1, $2, $3, 0, $4, 'folder', false)`,
                    [req.userId, part, folderKey, currentPath]
                );
            }
            
            currentPath = currentPath === '/' ? '/' + part : currentPath + '/' + part;
        }
    }
    
    const uniqueKey = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${fileName}`;
    
    const chunks = [];
    let totalSize = 0;
    
    req.on('data', (chunk) => {
        chunks.push(chunk);
        totalSize += chunk.length;
    });
    
    req.on('end', async () => {
        try {
            const fileBuffer = Buffer.concat(chunks);
            
            await s3.putObject({
                Bucket: BUCKET_NAME,
                Key: uniqueKey,
                Body: fileBuffer,
                ContentType: 'application/octet-stream',
                Metadata: {
                    'original-name': encodeURIComponent(fileName),
                    'parent-path': encodeURIComponent(parentPath)
                }
            }).promise();
            
            const existingFile = await pool.query(
                `SELECT id FROM user_files 
                 WHERE user_id = $1 AND file_name = $2 AND path = $3 AND deleted = false`,
                [req.userId, fileName, parentPath]
            );
            
            if (existingFile.rows.length > 0) {
                await pool.query(
                    `UPDATE user_files 
                     SET minio_key = $1, file_size_bytes = $2, upload_date = NOW(), updated_at = NOW()
                     WHERE id = $3`,
                    [uniqueKey, totalSize, existingFile.rows[0].id]
                );
            } else {
                const fileType = getFileType(fileName);
                await pool.query(
                    `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type, deleted)
                     VALUES ($1, $2, $3, $4, $5, $6, false)`,
                    [req.userId, fileName, uniqueKey, totalSize, parentPath, fileType]
                );
            }
            
            await pool.query(
                `INSERT INTO transfer_logs (user_id, file_name, file_size, operation, status)
                 VALUES ($1, $2, $3, 'upload', 'completed')`,
                [req.userId, fileName, totalSize]
            );
            
            console.log(`   ✅ Uploaded: ${fileName} (${formatFileSize(totalSize)})`);
            res.status(201).end();
            
        } catch (err) {
            console.error('Upload Error:', err);
            if (!res.headersSent) {
                res.status(500).send('Upload failed');
            }
        }
    });
}

async function handleMkcol(req, res, parentPath, fileName) {
    const existing = await pool.query(
        `SELECT id FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder' AND deleted = false`,
        [req.userId, fileName, parentPath]
    );
    
    if (existing.rows.length > 0) {
        return res.status(405).send('Method Not Allowed - Folder exists');
    }
    
    const folderKey = `folders/${req.userId}/${Date.now()}-${Math.random().toString(36).substr(2, 9)}/`;
    
    try {
        await s3.putObject({
            Bucket: BUCKET_NAME,
            Key: folderKey,
            Body: '',
            ContentType: 'application/x-directory'
        }).promise();
    } catch (e) {
        console.warn('S3 folder creation warning:', e.message);
    }
    
    await pool.query(
        `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type, deleted)
         VALUES ($1, $2, $3, 0, $4, 'folder', false)`,
        [req.userId, fileName, folderKey, parentPath]
    );
    
    console.log(`   ✅ Folder created: ${fileName}`);
    res.status(201).end();
}

async function handleDelete(req, res, parentPath, fileName) {
    const fileResult = await pool.query(
        `SELECT * FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND deleted = false`,
        [req.userId, fileName, parentPath]
    );
    
    if (fileResult.rows.length === 0) {
        return res.status(404).send('Not Found');
    }
    
    const file = fileResult.rows[0];
    
    await pool.query(
        `UPDATE user_files SET deleted = true, deleted_at = NOW() WHERE minio_key = $1`,
        [file.minio_key]
    );
    
    if (file.type === 'folder') {
        const folderPath = parentPath === '/' ? '/' + fileName : parentPath + '/' + fileName;
        
        await pool.query(
            `UPDATE user_files SET deleted = true, deleted_at = NOW() 
             WHERE user_id = $1 AND (path = $2 OR path LIKE $3)`,
            [req.userId, folderPath, folderPath + '/%']
        );
    }
    
    console.log(`   ✅ Moved to trash: ${fileName}`);
    res.status(204).end();
}

async function handleMove(req, res, path, parentPath, fileName) {
    const destinationHeader = req.headers.destination;
    
    if (!destinationHeader) {
        return res.status(400).send('Destination header required');
    }
    
    let destPathname;
    try {
        const destUrl = new URL(destinationHeader, `http://${req.headers.host}`);
        destPathname = destUrl.pathname;
    } catch (e) {
        destPathname = destinationHeader;
    }
    
    const { path: destPath, parentPath: destParent, fileName: destFileName } = parseWebDAVPath(destPathname);
    
    console.log(`🔀 MOVE: ${path} → ${destPath}`);
    
    const fileResult = await pool.query(
        `SELECT * FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND deleted = false`,
        [req.userId, fileName, parentPath]
    );
    
    if (fileResult.rows.length === 0) {
        return res.status(404).send('Not Found');
    }
    
    const file = fileResult.rows[0];
    
    if (parentPath === destParent) {
        await pool.query(
            `UPDATE user_files SET file_name = $1, updated_at = NOW() WHERE minio_key = $2`,
            [destFileName, file.minio_key]
        );
        
        if (file.type === 'folder') {
            const oldPath = parentPath === '/' ? '/' + fileName : parentPath + '/' + fileName;
            const newPath = destParent === '/' ? '/' + destFileName : destParent + '/' + destFileName;
            
            await pool.query(
                `UPDATE user_files 
                 SET path = $1 || SUBSTRING(path FROM LENGTH($2) + 1)
                 WHERE user_id = $3 AND (path = $2 OR path LIKE $2 || '/%')`,
                [newPath, oldPath, req.userId]
            );
        }
    } else {
        await pool.query(
            `UPDATE user_files SET file_name = $1, path = $2, updated_at = NOW() WHERE minio_key = $3`,
            [destFileName, destParent, file.minio_key]
        );
        
        if (file.type === 'folder') {
            const oldPath = parentPath === '/' ? '/' + fileName : parentPath + '/' + fileName;
            const newPath = destParent === '/' ? '/' + destFileName : destParent + '/' + destFileName;
            
            await pool.query(
                `UPDATE user_files 
                 SET path = $1 || SUBSTRING(path FROM LENGTH($2) + 1)
                 WHERE user_id = $3 AND (path = $2 OR path LIKE $2 || '/%')`,
                [newPath, oldPath, req.userId]
            );
        }
    }
    
    console.log(`   ✅ Moved/Renamed successfully`);
    res.status(201).end();
}

async function handleCopy(req, res, path, parentPath, fileName) {
    const destinationHeader = req.headers.destination;
    
    if (!destinationHeader) {
        return res.status(400).send('Destination header required');
    }
    
    let destPathname;
    try {
        const destUrl = new URL(destinationHeader, `http://${req.headers.host}`);
        destPathname = destUrl.pathname;
    } catch (e) {
        destPathname = destinationHeader;
    }
    
    const { path: destPath, parentPath: destParent, fileName: destFileName } = parseWebDAVPath(destPathname);
    
    console.log(`📋 COPY: ${path} → ${destPath}`);
    
    const fileResult = await pool.query(
        `SELECT * FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND deleted = false`,
        [req.userId, fileName, parentPath]
    );
    
    if (fileResult.rows.length === 0) {
        return res.status(404).send('Not Found');
    }
    
    const file = fileResult.rows[0];
    const newKey = `${Date.now()}-copy-${Math.random().toString(36).substr(2, 9)}-${destFileName}`;
    
    await s3.copyObject({
        Bucket: BUCKET_NAME,
        CopySource: `${BUCKET_NAME}/${file.minio_key}`,
        Key: newKey
    }).promise();
    
    await pool.query(
        `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type, deleted)
         VALUES ($1, $2, $3, $4, $5, $6, false)`,
        [req.userId, destFileName, newKey, file.file_size_bytes, destParent, file.type]
    );
    
    console.log(`   ✅ Copied successfully`);
    res.status(201).end();
}

module.exports = router;