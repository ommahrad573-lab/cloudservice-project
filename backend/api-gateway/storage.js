const AWS = require('aws-sdk');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

// إعداد MinIO
const MINIO_HOST = process.env.MINIO_ENDPOINT || '100.85.233.72';
const MINIO_PORT = process.env.MINIO_PORT || '9000';

const s3 = new AWS.S3({
    accessKeyId: process.env.MINIO_ACCESS_KEY || 'admin',
    secretAccessKey: process.env.MINIO_SECRET_KEY || 'password',
    endpoint: `http://${MINIO_HOST}:${MINIO_PORT}`, 
    s3ForcePathStyle: true,
    signatureVersion: 'v4',
    httpOptions: {
        // تحسين هام: زيادة المهلة إلى 30 دقيقة لتتوافق مع إعدادات السيرفر
        timeout: 1800000, // 30 دقيقة
        connectTimeout: 60000 // دقيقة واحدة للاتصال الأولي
    },
    // تفعيل إعادة المحاولة التلقائية
    maxRetries: 3
});

// إعداد مجلد التحميل المؤقت
const tempDir = path.join(__dirname, 'temp_uploads');

function ensureTempDir() {
    try {
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
            console.log(`📁 Created temp directory: ${tempDir}`);
        }
    } catch (err) {
        console.error('Error creating temp directory:', err.message);
        throw err;
    }
}

ensureTempDir();

// إعداد Multer مع تحسينات
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        ensureTempDir();
        cb(null, tempDir);
    },
    filename: (req, file, cb) => {
        // استخدام Buffer لفك تشفير الأسماء العربية بشكل صحيح
        const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
        const uniqueSuffix = Date.now() + '-' + Math.random().toString(36).substr(2, 9);
        // اسم آمن يحتفظ بالامتداد
        const safeName = uniqueSuffix + '-' + originalName.replace(/[^\w\u0600-\u06FF.\-() ]/g, '_');
        cb(null, safeName);
    }
});

const fileFilter = (req, file, cb) => {
    // قبول جميع الملفات بدون استثناء
    cb(null, true);
};

const upload = multer({ 
    storage: storage,
    fileFilter: fileFilter,
    limits: { 
        fileSize: 1024 * 1024 * 1024 * 50, // 50 جيجابايت (حجم ضخم)
        files: 5000 // تحسين هام: زيادة عدد الملفات إلى 5000 لدعم المجلدات الكبيرة
    }
});

// دالة تنظيف الملفات المؤقتة القديمة (تعمل في الخلفية)
function cleanupOldTempFiles() {
    try {
        const files = fs.readdirSync(tempDir);
        const now = Date.now();
        const maxAge = 3600000; // ساعة واحدة
        
        let cleanedCount = 0;
        files.forEach(file => {
            const filePath = path.join(tempDir, file);
            try {
                const stats = fs.statSync(filePath);
                if (now - stats.mtimeMs > maxAge) {
                    fs.unlinkSync(filePath);
                    cleanedCount++;
                }
            } catch (e) {
                // تجاهل أخطاء الملفات المحذوفة أو المستخدمة
            }
        });
        if (cleanedCount > 0) console.log(`🗑️ Cleaned ${cleanedCount} old temp files`);
    } catch (err) {
        console.warn('Temp cleanup warning:', err.message);
    }
}

// تشغيل التنظيف كل 30 دقيقة
setInterval(cleanupOldTempFiles, 1800000);

// تنظيف عند بدء التشغيل
setTimeout(cleanupOldTempFiles, 5000);

module.exports = { s3, upload, tempDir };