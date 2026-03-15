// ============================================
// index.js - السيرفر الرئيسي (مُصلح ومُحسّن)
// ============================================

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

// استيراد المسارات
const authRoutes = require('./auth');
const uploadRoutes = require('./upload');

// استيراد WebDAV وإدارة الأجهزة
const { 
    createWebDAVRouter, 
    createDeviceAPI 
} = require('./webdav');

// استيراد Middleware المصادقة
const { authMiddleware, optionalAuth } = require('./auth');

// تهيئة التطبيق
const app = express();

// ============================================
// 1. إعدادات الأمان (Security Middleware)
// ============================================

app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// Rate Limiting
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: { success: false, message: 'طلبات كثيرة جداً، يرجى المحاولة لاحقاً.' }
});

app.use('/api/auth', apiLimiter);

// ============================================
// 2. الإعدادات العامة
// ============================================

const allowedOrigins = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    process.env.FRONTEND_URL
];

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error('غير مسموح بهذا المصدر (CORS)'));
        }
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH', 'PROPFIND', 'MKCOL', 'COPY', 'MOVE', 'HEAD'],
    allowedHeaders: [
        'Content-Type', 
        'Authorization', 
        'X-Requested-With', 
        'Depth', 
        'Destination', 
        'Overwrite',
        'Translate',
        'If',
        'Lock-Token'
    ],
    exposedHeaders: [
        'Content-Length',
        'Content-Range',
        'DAV',
        'ETag'
    ],
    credentials: true,
    maxAge: 86400
}));

app.use(cookieParser());

// ============================================
// 3. WebDAV Router (يجب أن يكون قبل body parsers)
// ============================================

const webdavRouter = createWebDAVRouter();
app.use('/webdav', webdavRouter);

// ============================================
// 4. Body Parsers
// ============================================

app.use(express.json({ limit: '10mb' })); 
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Raw body للملفات الكبيرة
app.use(express.raw({ 
    type: '*/*', 
    limit: '1024mb',
    verify: (req, res, buf, encoding) => {
        req.rawBody = buf;
    }
}));

// ============================================
// 5. مسارات API
// ============================================

// مسارات المصادقة
app.use('/api/auth', authRoutes);

// Middleware ذكي للحماية
const smartAuth = (req, res, next) => {
    const protectedPaths = [
        '/storage/upload',
        '/storage/delete',
        '/storage/trash',
        '/storage/restore',
        '/storage/move',
        '/storage/rename',
        '/storage/create',
        '/storage/copy',
        '/storage/star',
        '/storage/protect',
        '/storage/unprotect',
        '/storage/protected-files',
        '/storage/get-preview-token',
        '/storage/clean-duplicates',
        '/storage/logs',
        '/storage/reset-all',
        '/storage/my-files',
        '/storage/settings'
    ];
    
    const needsAuth = protectedPaths.some(p => req.path.startsWith(p));
    
    if (needsAuth) {
        return authMiddleware(req, res, next);
    }
    
    return optionalAuth(req, res, next);
};

// مسارات التخزين
app.use('/storage', smartAuth, uploadRoutes);

// API إدارة الأجهزة
const deviceRouter = createDeviceAPI();
app.use('/api/devices', smartAuth, deviceRouter);

// ============================================
// 6. استضافة الواجهة الأمامية
// ============================================

const publicPath = path.join(__dirname, '../../public');

app.use(express.static(publicPath, {
    index: false,
    maxAge: '1d',
    etag: true
}));

app.get('/', (req, res) => {
    res.sendFile(path.join(publicPath, 'index.html'), (err) => {
        if (err) res.status(500).send('خطأ في تحميل الصفحة');
    });
});

// SPA fallback
app.get(/.*/, (req, res) => {
    if (req.path.startsWith('/api/') || 
        req.path.startsWith('/storage/') || 
        req.path.startsWith('/webdav')) {
        return res.status(404).json({ 
            success: false, 
            message: 'المسار غير موجود',
            path: req.path
        });
    }
    res.sendFile(path.join(publicPath, 'index.html'));
});

// ============================================
// 7. معالجة الأخطاء
// ============================================

app.use((req, res) => {
    res.status(404).json({ success: false, message: 'المسار غير موجود' });
});

app.use((err, req, res, next) => {
    console.error('🛑 خطأ:', err.message);
    
    let statusCode = 500;
    let message = 'خطأ داخلي في الخادم';
    
    if (err.code === 'LIMIT_FILE_SIZE') {
        statusCode = 413;
        message = 'حجم الملف كبير جداً';
    } else if (err.code === 'LIMIT_FILE_COUNT') {
        statusCode = 413;
        message = 'عدد الملفات كبير جداً';
    } else if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        statusCode = 400;
        message = 'حقل الملف غير متوقع';
    } else if (err.code === 'ECONNRESET' || err.code === 'ETIMEDOUT') {
        statusCode = 504;
        message = 'انقطع الاتصال أو انتهت المهلة';
    } else if (err.message.includes('CORS')) {
        statusCode = 403;
        message = err.message;
    }

    res.status(statusCode).json({ 
        success: false, 
        message: message,
        error: process.env.NODE_ENV === 'development' ? err.stack : undefined
    });
});

// ============================================
// 8. تشغيل السيرفر
// ============================================

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const server = app.listen(PORT, HOST, () => {
    console.log('');
    console.log('╔══════════════════════════════════════════════════════╗');
    console.log('║                                                      ║');
    console.log('║       ☁️  Cloud G - سحابتي الخاصة  ☁️               ║');
    console.log('║                                                      ║');
    console.log('╠══════════════════════════════════════════════════════╣');
    console.log('║  🚀 السيرفر يعمل على:                               ║');
    console.log(`║     http://localhost:${PORT}                          ║`);
    console.log('║                                                      ║');
    console.log('║  📁 API Routes:                                     ║');
    console.log('║     /api/auth/register  - تسجيل حساب                ║');
    console.log('║     /api/auth/login     - تسجيل دخول                ║');
    console.log('║     /storage/*          - التخزين (محمي)            ║');
    console.log('║                                                      ║');
    console.log('║  🔌 WebDAV (Network Drive):                         ║');
    console.log(`║     http://localhost:${PORT}/webdav                   ║`);
    console.log('║     /api/devices/*      - إدارة الأجهزة             ║');
    console.log('║                                                      ║');
    console.log('║  💡 نصائح الاتصال:                                   ║');
    console.log('║     Windows: Map Network Drive                      ║');
    console.log('║     Linux: davfs2 mount                             ║');
    console.log('║     Android: Solid Explorer, Mixplorer              ║');
    console.log('║                                                      ║');
    console.log('╚══════════════════════════════════════════════════════╝');
    console.log('');
});

server.setTimeout(30 * 60 * 1000);

// Graceful Shutdown
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

function gracefulShutdown() {
    console.log('🛑 جاري إغلاق السيرفر...');
    server.close(() => {
        console.log('✅ تم إغلاق السيرفر بأمان');
        process.exit(0);
    });
}

module.exports = app;