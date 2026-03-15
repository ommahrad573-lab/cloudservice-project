// ============================================
// webdav.js - خادم WebDAV محسّن (مُصلح لـ Express الجديد)
// ============================================

const express = require('express');
const { s3 } = require('./storage');
const pool = require('./db');
const crypto = require('crypto');
const xml2js = require('xml2js');

const BUCKET_NAME = 'cloud-uploads';
const USER_ID = 1;

// ============================================
// دوال مساعدة
// ============================================

function generateDeviceId() {
    return 'device_' + crypto.randomBytes(16).toString('hex');
}

function generateDevicePassword() {
    return crypto.randomBytes(32).toString('base64').slice(0, 24);
}

function hashPassword(password) {
    return crypto.createHash('sha256').update(password).digest('hex');
}

async function verifyDevice(deviceId, password) {
    try {
        const result = await pool.query(
            `SELECT cd.*, u.name as user_name 
             FROM connected_devices cd
             JOIN users u ON cd.user_id = u.id
             WHERE cd.device_id = $1 AND cd.password_hash = $2 AND cd.is_active = true`,
            [deviceId, hashPassword(password)]
        );
        
        if (result.rows.length > 0) {
            pool.query(
                'UPDATE connected_devices SET last_activity = NOW() WHERE device_id = $1',
                [deviceId]
            ).catch(() => {});
        }
        
        return result.rows.length > 0 ? result.rows[0] : null;
    } catch (err) {
        console.error('Device verify error:', err);
        return null;
    }
}

function getContentType(filename) {
    if (!filename) return 'application/octet-stream';
    const ext = filename.split('.').pop().toLowerCase();
    const types = {
        'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png',
        'gif': 'image/gif', 'webp': 'image/webp', 'svg': 'image/svg+xml',
        'mp4': 'video/mp4', 'webm': 'video/webm', 'mov': 'video/quicktime',
        'mp3': 'audio/mpeg', 'wav': 'audio/wav', 'ogg': 'audio/ogg',
        'pdf': 'application/pdf', 'doc': 'application/msword',
        'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'txt': 'text/plain', 'html': 'text/html', 'css': 'text/css',
        'js': 'application/javascript', 'json': 'application/json',
        'zip': 'application/zip'
    };
    return types[ext] || 'application/octet-stream';
}

async function ensureParentFolders(folderParts, userId) {
    if (!folderParts || folderParts.length === 0) return '/';
    
    let currentPath = '/';
    
    for (const folderName of folderParts) {
        if (!folderName || folderName.trim() === '') continue;
        
        const existing = await pool.query(
            `SELECT id, minio_key FROM user_files 
             WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder' AND deleted = false`,
            [userId, folderName, currentPath]
        );
        
        if (existing.rows.length === 0) {
            const folderKey = `folders/${userId}/${Date.now()}-${Math.random().toString(36).substr(2, 9)}/`;
            
            try {
                await s3.putObject({
                    Bucket: BUCKET_NAME,
                    Key: folderKey,
                    Body: '',
                    ContentType: 'application/x-directory'
                }).promise();
            } catch (e) {}
            
            await pool.query(
                `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type, deleted, starred)
                 VALUES ($1, $2, $3, 0, $4, 'folder', false, false)`,
                [userId, folderName, folderKey, currentPath]
            );
        }
        
        currentPath = currentPath === '/' ? `/${folderName}` : `${currentPath}/${folderName}`;
    }
    
    return currentPath;
}

// ============================================
// WebDAV Router (مُصلح)
// ============================================
function createWebDAVRouter() {
    const router = express.Router({ caseSensitive: false });

    // ==========================================
    // Middleware المصادقة
    // ==========================================
    router.use(async (req, res, next) => {
        // السماح بـ OPTIONS بدون مصادقة
        if (req.method === 'OPTIONS') {
            res.setHeader('Allow', 'OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, MKCOL, COPY, MOVE');
            res.setHeader('DAV', '1, 2');
            res.setHeader('MS-Author-Via', 'DAV');
            return res.status(204).end();
        }
        
        const auth = req.headers.authorization;
        
        if (!auth || !auth.startsWith('Basic ')) {
            res.setHeader('WWW-Authenticate', 'Basic realm="Cloud G WebDAV"');
            return res.status(401).send('Authentication required');
        }
        
        try {
            const credentials = Buffer.from(auth.slice(6), 'base64').toString();
            const colonIndex = credentials.indexOf(':');
            
            if (colonIndex === -1) {
                res.setHeader('WWW-Authenticate', 'Basic realm="Cloud G WebDAV"');
                return res.status(401).send('Invalid credentials format');
            }
            
            const deviceId = credentials.substring(0, colonIndex);
            const password = credentials.substring(colonIndex + 1);
            
            const device = await verifyDevice(deviceId, password);
            
            if (!device) {
                res.setHeader('WWW-Authenticate', 'Basic realm="Cloud G WebDAV"');
                return res.status(401).send('Invalid credentials');
            }
            
            req.device = device;
            req.userId = device.user_id;
            next();
        } catch (err) {
            console.error('Auth error:', err);
            res.setHeader('WWW-Authenticate', 'Basic realm="Cloud G WebDAV"');
            return res.status(401).send('Authentication failed');
        }
    });

    // ==========================================
    // معالج موحد لجميع الطلبات
    // ==========================================
    router.use(async (req, res, next) => {
        const method = req.method.toUpperCase();
        
        try {
            switch (method) {
                case 'OPTIONS':
                    return handleOptions(req, res);
                case 'PROPFIND':
                    return await handlePropfind(req, res);
                case 'GET':
                    return await handleGet(req, res);
                case 'HEAD':
                    return await handleHead(req, res);
                case 'PUT':
                    return await handlePut(req, res);
                case 'MKCOL':
                    return await handleMkcol(req, res);
                case 'DELETE':
                    return await handleDelete(req, res);
                case 'MOVE':
                    return await handleMove(req, res);
                case 'COPY':
                    return await handleCopy(req, res);
                default:
                    res.setHeader('Allow', 'OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, MKCOL, COPY, MOVE');
                    return res.status(405).send('Method Not Allowed');
            }
        } catch (err) {
            console.error(`WebDAV Error [${method}]:`, err);
            if (!res.headersSent) {
                res.status(500).send('Internal Server Error');
            }
        }
    });

    return router;
}

// ==========================================
// دوال المعالجة
// ==========================================

function handleOptions(req, res) {
    res.setHeader('Allow', 'OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, MKCOL, COPY, MOVE');
    res.setHeader('DAV', '1, 2');
    res.setHeader('MS-Author-Via', 'DAV');
    res.status(204).end();
}

async function handlePropfind(req, res) {
    let requestPath = req.path.replace('/webdav', '') || '/';
    requestPath = decodeURIComponent(requestPath);
    if (requestPath !== '/') requestPath = requestPath.replace(/\/$/, '');
    
    console.log(`📁 PROPFIND: ${requestPath}`);
    
    const files = await pool.query(
        `SELECT * FROM user_files 
         WHERE user_id = $1 AND path = $2 AND deleted = false
         ORDER BY type DESC, file_name ASC`,
        [req.userId, requestPath]
    );
    
    const builder = new xml2js.Builder({
        xmldec: { encoding: 'UTF-8' },
        renderOpts: { pretty: true }
    });
    
    const currentDirName = requestPath.split('/').pop() || 'Root';
    const responses = [{
        'd:href': `/webdav${requestPath === '/' ? '/' : requestPath + '/'}`,
        'd:propstat': {
            'd:prop': {
                'd:displayname': currentDirName,
                'd:resourcetype': { 'd:collection': '' },
                'd:getlastmodified': new Date().toISOString(),
                'd:getcontentlength': 0,
                'd:getcontenttype': 'httpd/unix-directory',
                'd:creationdate': new Date().toISOString()
            },
            'd:status': 'HTTP/1.1 200 OK'
        }
    }];
    
    for (const file of files.rows) {
        const isFolder = file.type === 'folder';
        const href = isFolder 
            ? `/webdav${requestPath === '/' ? '/' : requestPath + '/'}${encodeURIComponent(file.file_name)}/`
            : `/webdav${requestPath === '/' ? '/' : requestPath + '/'}${encodeURIComponent(file.file_name)}`;
        
        responses.push({
            'd:href': href,
            'd:propstat': {
                'd:prop': {
                    'd:displayname': file.file_name,
                    'd:resourcetype': isFolder ? { 'd:collection': '' } : {},
                    'd:getlastmodified': (file.upload_date || new Date()).toISOString(),
                    'd:getcontentlength': file.file_size_bytes || 0,
                    'd:getcontenttype': isFolder ? 'httpd/unix-directory' : getContentType(file.file_name),
                    'd:creationdate': (file.created_at || file.upload_date || new Date()).toISOString()
                },
                'd:status': 'HTTP/1.1 200 OK'
            }
        });
    }
    
    const response = {
        'd:multistatus': {
            $: { 'xmlns:d': 'DAV:' },
            'd:response': responses
        }
    };
    
    const xml = builder.buildObject(response);
    
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('DAV', '1, 2');
    res.status(207).send(xml);
}

async function handleGet(req, res) {
    let requestPath = decodeURIComponent(req.path).replace(/^\/webdav/, '').replace(/\/$/, '');
    const parts = requestPath.split('/').filter(p => p);
    
    if (parts.length === 0) {
        return res.status(200).send('Use PROPFIND to list contents');
    }
    
    const fileName = parts.pop();
    const parentPath = '/' + parts.join('/');
    
    console.log(`📥 GET: ${fileName} from ${parentPath}`);
    
    const fileResult = await pool.query(
        `SELECT * FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND deleted = false`,
        [req.userId, fileName, parentPath]
    );
    
    if (fileResult.rows.length === 0) {
        return res.status(404).send('File not found');
    }
    
    const file = fileResult.rows[0];
    
    // التحقق من الحماية
    const protResult = await pool.query(
        'SELECT password FROM file_protections WHERE file_key = $1 AND user_id = $2',
        [file.minio_key, req.userId]
    );
    
    if (protResult.rows.length > 0) {
        return res.status(403).send('File is protected. Use web interface to access.');
    }
    
    const range = req.headers.range;
    const fileSize = file.file_size_bytes || 0;
    
    res.setHeader('Content-Type', getContentType(file.file_name));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('ETag', `"${file.minio_key}"`);
    
    if (range) {
        const rangeParts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(rangeParts[0], 10);
        const end = rangeParts[1] ? parseInt(rangeParts[1], 10) : fileSize - 1;
        const chunkSize = end - start + 1;
        
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', chunkSize);
        res.status(206);
        
        s3.getObject({
            Bucket: BUCKET_NAME,
            Key: file.minio_key,
            Range: `bytes=${start}-${end}`
        }).createReadStream().on('error', (err) => {
            console.error('S3 stream error:', err);
            if (!res.headersSent) res.status(500).send('Error streaming file');
        }).pipe(res);
    } else {
        res.setHeader('Content-Length', fileSize);
        res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.file_name)}`);
        
        s3.getObject({
            Bucket: BUCKET_NAME,
            Key: file.minio_key
        }).createReadStream().on('error', (err) => {
            console.error('S3 stream error:', err);
            if (!res.headersSent) res.status(500).send('Error streaming file');
        }).pipe(res);
    }
}

async function handleHead(req, res) {
    let requestPath = decodeURIComponent(req.path).replace(/^\/webdav/, '').replace(/\/$/, '');
    const parts = requestPath.split('/').filter(p => p);
    
    if (parts.length === 0) {
        res.setHeader('Content-Type', 'httpd/unix-directory');
        return res.status(200).end();
    }
    
    const fileName = parts.pop();
    const parentPath = '/' + parts.join('/');
    
    const fileResult = await pool.query(
        `SELECT * FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND deleted = false`,
        [req.userId, fileName, parentPath]
    );
    
    if (fileResult.rows.length === 0) {
        return res.status(404).end();
    }
    
    const file = fileResult.rows[0];
    
    res.setHeader('Content-Type', getContentType(file.file_name));
    res.setHeader('Content-Length', file.file_size_bytes || 0);
    res.setHeader('Last-Modified', (file.upload_date || new Date()).toUTCString());
    res.setHeader('ETag', `"${file.minio_key}"`);
    res.status(200).end();
}

async function handlePut(req, res) {
    let requestPath = decodeURIComponent(req.path).replace(/^\/webdav/, '').replace(/\/$/, '');
    const parts = requestPath.split('/').filter(p => p);
    
    if (parts.length === 0) {
        return res.status(400).send('Invalid path');
    }
    
    const fileName = parts.pop();
    const parentPath = '/' + parts.join('/');
    
    console.log(`📤 PUT: ${fileName} to ${parentPath}`);
    
    if (parts.length > 0) {
        await ensureParentFolders(parts, req.userId);
    }
    
    const uniqueKey = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${fileName}`;
    
    await s3.upload({
        Bucket: BUCKET_NAME,
        Key: uniqueKey,
        Body: req,
        ContentType: getContentType(fileName)
    }).promise();
    
    const headObj = await s3.headObject({
        Bucket: BUCKET_NAME,
        Key: uniqueKey
    }).promise();
    
    const fileSize = headObj.ContentLength || 0;
    
    const ext = fileName.split('.').pop().toLowerCase();
    let fileType = 'file';
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext)) fileType = 'image';
    else if (['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) fileType = 'video';
    else if (['mp3', 'wav', 'ogg', 'flac', 'aac'].includes(ext)) fileType = 'audio';
    else if (ext === 'pdf') fileType = 'pdf';
    else if (['doc', 'docx', 'txt', 'rtf'].includes(ext)) fileType = 'doc';
    else if (['xls', 'xlsx', 'csv'].includes(ext)) fileType = 'sheet';
    
    const existing = await pool.query(
        `SELECT id FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND deleted = false`,
        [req.userId, fileName, parentPath]
    );
    
    if (existing.rows.length > 0) {
        await pool.query(
            `UPDATE user_files 
             SET minio_key = $1, file_size_bytes = $2, type = $3, updated_at = NOW()
             WHERE id = $4`,
            [uniqueKey, fileSize, fileType, existing.rows[0].id]
        );
    } else {
        await pool.query(
            `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type, deleted, starred)
             VALUES ($1, $2, $3, $4, $5, $6, false, false)`,
            [req.userId, fileName, uniqueKey, fileSize, parentPath, fileType]
        );
    }
    
    pool.query(
        `INSERT INTO transfer_logs (user_id, file_name, file_size, operation, status)
         VALUES ($1, $2, $3, 'upload', 'completed')`,
        [req.userId, fileName, fileSize]
    ).catch(() => {});
    
    res.status(201).send('Created');
}

async function handleMkcol(req, res) {
    let requestPath = decodeURIComponent(req.path).replace(/^\/webdav/, '').replace(/\/$/, '');
    const parts = requestPath.split('/').filter(p => p);
    
    if (parts.length === 0) {
        return res.status(400).send('Invalid path');
    }
    
    const folderName = parts.pop();
    const parentPath = '/' + parts.join('/');
    
    console.log(`📁 MKCOL: ${folderName} in ${parentPath}`);
    
    const existing = await pool.query(
        `SELECT id FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND type = 'folder' AND deleted = false`,
        [req.userId, folderName, parentPath]
    );
    
    if (existing.rows.length > 0) {
        return res.status(405).send('Folder already exists');
    }
    
    if (parts.length > 0) {
        await ensureParentFolders(parts, req.userId);
    }
    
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
        `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type, deleted, starred)
         VALUES ($1, $2, $3, 0, $4, 'folder', false, false)`,
        [req.userId, folderName, folderKey, parentPath]
    );
    
    res.status(201).send('Created');
}

async function handleDelete(req, res) {
    let requestPath = decodeURIComponent(req.path).replace(/^\/webdav/, '').replace(/\/$/, '');
    const parts = requestPath.split('/').filter(p => p);
    
    if (parts.length === 0) {
        return res.status(400).send('Invalid path');
    }
    
    const itemName = parts.pop();
    const parentPath = '/' + parts.join('/');
    
    console.log(`🗑️ DELETE: ${itemName} from ${parentPath}`);
    
    const itemResult = await pool.query(
        `SELECT * FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND deleted = false`,
        [req.userId, itemName, parentPath]
    );
    
    if (itemResult.rows.length === 0) {
        return res.status(404).send('Not found');
    }
    
    const item = itemResult.rows[0];
    
    await pool.query(
        `UPDATE user_files SET deleted = true, deleted_at = NOW() WHERE minio_key = $1`,
        [item.minio_key]
    );
    
    if (item.type === 'folder') {
        const folderPath = parentPath === '/' ? `/${itemName}` : `${parentPath}/${itemName}`;
        await pool.query(
            `UPDATE user_files SET deleted = true, deleted_at = NOW() 
             WHERE user_id = $1 AND (path = $2 OR path LIKE $3)`,
            [req.userId, folderPath, `${folderPath}/%`]
        );
    }
    
    res.status(204).end();
}

async function handleMove(req, res) {
    let requestPath = decodeURIComponent(req.path).replace(/^\/webdav/, '').replace(/\/$/, '');
    const parts = requestPath.split('/').filter(p => p);
    
    if (parts.length === 0) {
        return res.status(400).send('Invalid path');
    }
    
    const itemName = parts.pop();
    const parentPath = '/' + parts.join('/');
    
    const destination = req.headers.destination;
    if (!destination) {
        return res.status(400).send('Destination header required');
    }
    
    let destPath = destination;
    try {
        const destUrl = new URL(destination, `${req.protocol}://${req.get('host')}`);
        destPath = decodeURIComponent(destUrl.pathname).replace(/^\/webdav/, '').replace(/\/$/, '');
    } catch (e) {
        destPath = destination.replace(/^\/webdav/, '').replace(/\/$/, '');
    }
    
    const destParts = destPath.split('/').filter(p => p);
    const newName = destParts.pop();
    const newParentPath = '/' + destParts.join('/');
    
    console.log(`↔️ MOVE: ${itemName} -> ${newName}`);
    
    const itemResult = await pool.query(
        `SELECT * FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND deleted = false`,
        [req.userId, itemName, parentPath]
    );
    
    if (itemResult.rows.length === 0) {
        return res.status(404).send('Not found');
    }
    
    const item = itemResult.rows[0];
    
    await pool.query(
        `UPDATE user_files SET file_name = $1, path = $2, updated_at = NOW() WHERE minio_key = $3`,
        [newName, newParentPath, item.minio_key]
    );
    
    if (item.type === 'folder') {
        const oldFolderPath = parentPath === '/' ? `/${itemName}` : `${parentPath}/${itemName}`;
        const newFolderPath = newParentPath === '/' ? `/${newName}` : `${newParentPath}/${newName}`;
        
        await pool.query(
            `UPDATE user_files 
             SET path = $1 || SUBSTRING(path FROM LENGTH($2) + 1), updated_at = NOW()
             WHERE user_id = $3 AND (path = $2 OR path LIKE $2 || '/%') AND deleted = false`,
            [newFolderPath, oldFolderPath, req.userId]
        );
    }
    
    res.status(201).send('Created');
}

async function handleCopy(req, res) {
    let requestPath = decodeURIComponent(req.path).replace(/^\/webdav/, '').replace(/\/$/, '');
    const parts = requestPath.split('/').filter(p => p);
    
    if (parts.length === 0) {
        return res.status(400).send('Invalid path');
    }
    
    const itemName = parts.pop();
    const parentPath = '/' + parts.join('/');
    
    const destination = req.headers.destination;
    if (!destination) {
        return res.status(400).send('Destination header required');
    }
    
    let destPath = destination;
    try {
        const destUrl = new URL(destination, `${req.protocol}://${req.get('host')}`);
        destPath = decodeURIComponent(destUrl.pathname).replace(/^\/webdav/, '').replace(/\/$/, '');
    } catch (e) {
        destPath = destination.replace(/^\/webdav/, '').replace(/\/$/, '');
    }
    
    const destParts = destPath.split('/').filter(p => p);
    const newName = destParts.pop();
    const newParentPath = '/' + destParts.join('/');
    
    console.log(`📋 COPY: ${itemName} -> ${newName}`);
    
    const fileResult = await pool.query(
        `SELECT * FROM user_files 
         WHERE user_id = $1 AND file_name = $2 AND path = $3 AND deleted = false`,
        [req.userId, itemName, parentPath]
    );
    
    if (fileResult.rows.length === 0) {
        return res.status(404).send('Not found');
    }
    
    const file = fileResult.rows[0];
    
    if (file.type === 'folder') {
        return res.status(400).send('Folder copy not supported via WebDAV');
    }
    
    const newKey = `${Date.now()}-copy-${Math.random().toString(36).substr(2, 9)}-${newName}`;
    
    await s3.copyObject({
        Bucket: BUCKET_NAME,
        CopySource: `${BUCKET_NAME}/${file.minio_key}`,
        Key: newKey
    }).promise();
    
    await pool.query(
        `INSERT INTO user_files (user_id, file_name, minio_key, file_size_bytes, path, type, deleted, starred)
         VALUES ($1, $2, $3, $4, $5, $6, false, false)`,
        [req.userId, newName, newKey, file.file_size_bytes, newParentPath, file.type]
    );
    
    res.status(201).send('Created');
}

// ============================================
// API إدارة الأجهزة
// ============================================
function createDeviceAPI() {
    const router = express.Router();
    
    router.post('/create', async (req, res) => {
        const { device_name, device_type } = req.body;
        const userId = req.user?.id || 1;
        
        try {
            const deviceId = generateDeviceId();
            const password = generateDevicePassword();
            const passwordHash = hashPassword(password);
            
            const result = await pool.query(
                `INSERT INTO connected_devices (user_id, device_id, device_name, device_type, password_hash)
                 VALUES ($1, $2, $3, $4, $5) RETURNING *`,
                [userId, deviceId, device_name || 'جهاز جديد', device_type || 'desktop', passwordHash]
            );
            
            const host = req.get('host') || `localhost:${process.env.PORT || 3000}`;
            const protocol = req.protocol;
            
            res.json({
                success: true,
                device: {
                    id: result.rows[0].id,
                    device_id: deviceId,
                    device_name: result.rows[0].device_name,
                    device_type: result.rows[0].device_type,
                    password: password,
                    created_at: result.rows[0].created_at
                },
                connection_info: {
                    server_url: `${protocol}://${host}/webdav`,
                    username: deviceId,
                    password: password,
                    webdav_url: `webdav://${deviceId}:${password}@${host}/webdav/`
                }
            });
            
        } catch (err) {
            console.error('Create device error:', err);
            res.status(500).json({ success: false, message: err.message });
        }
    });
    
    router.get('/list', async (req, res) => {
        const userId = req.user?.id || 1;
        
        try {
            const result = await pool.query(
                `SELECT id, device_id, device_name, device_type, is_active, last_activity, created_at
                 FROM connected_devices WHERE user_id = $1 ORDER BY last_activity DESC`,
                [userId]
            );
            
            res.json({ success: true, devices: result.rows });
            
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    });
    
    router.post('/deactivate/:deviceId', async (req, res) => {
        const { deviceId } = req.params;
        const userId = req.user?.id || 1;
        
        try {
            await pool.query(
                `UPDATE connected_devices SET is_active = false WHERE device_id = $1 AND user_id = $2`,
                [deviceId, userId]
            );
            
            res.json({ success: true, message: 'تم إلغاء تفعيل الجهاز' });
            
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    });
    
    router.post('/regenerate/:deviceId', async (req, res) => {
        const { deviceId } = req.params;
        const userId = req.user?.id || 1;
        
        try {
            const newPassword = generateDevicePassword();
            const passwordHash = hashPassword(newPassword);
            
            await pool.query(
                `UPDATE connected_devices SET password_hash = $1, is_active = true WHERE device_id = $2 AND user_id = $3`,
                [passwordHash, deviceId, userId]
            );
            
            const host = req.get('host') || `localhost:${process.env.PORT || 3000}`;
            
            res.json({
                success: true,
                password: newPassword,
                webdav_url: `webdav://${deviceId}:${newPassword}@${host}/webdav/`,
                message: 'تم إعادة توليد كلمة المرور'
            });
            
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    });
    
    router.delete('/:deviceId', async (req, res) => {
        const { deviceId } = req.params;
        const userId = req.user?.id || 1;
        
        try {
            await pool.query(
                `DELETE FROM connected_devices WHERE device_id = $1 AND user_id = $2`,
                [deviceId, userId]
            );
            
            res.json({ success: true, message: 'تم حذف الجهاز' });
            
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    });
    
    return router;
}

module.exports = {
    createWebDAVRouter,
    createDeviceAPI,
    generateDeviceId,
    generateDevicePassword,
    hashPassword
};