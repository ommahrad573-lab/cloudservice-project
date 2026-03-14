// ============================================
// index.js - السيرفر الرئيسي (مؤمن ومحسن)
// ============================================

require('dotenv').config(); // تحميل متغيرات البيئة من البداية
const express = require('express');
const cors = require('cors');
const path = require('path');
const cookieParser = require('cookie-parser');
const helmet = require('helmet'); // 1. حماية الهيدرز
const rateLimit = require('express-rate-limit'); // 2. حماية من هجمات كثرة الطلبات

// استيراد المسارات
const authRoutes = require('./auth');
const uploadRoutes = require('./upload');
const webdavRoutes = require('./webdav');

// استيراد Middleware المصادقة
const { authMiddleware, optionalAuth } = require('./auth');

// تهيئة التطبيق
const app = express();

// ============================================
// 1. إعدادات الأمان (Security Middleware)
// ============================================

// تفعيل Helmet لحماية الهيدرز
app.use(helmet({
    contentSecurityPolicy: false, // يمكن تفعيله لاحقاً إذا كان يسبب مشاكل بالـ JS
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// تحديد معدل الطلبات (Rate Limiting) - ضد هجمات DDoS
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 دقيقة
    max: 100, // حد أقصى 100 طلب لكل IP
    message: { success: false, message: 'طلبات كثيرة جداً، يرجى المحاولة لاحقاً.' }
});

// تطبيق الـ Rate Limit على مسارات المصادقة (مهم جداً)
app.use('/api/auth', apiLimiter);

// ============================================
// 2. الإعدادات العامة
// ============================================

// إعدادات CORS الآمنة
const allowedOrigins = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    process.env.FRONTEND_URL // رابط موقعك على Vercel عند الرفع
];

app.use(cors({
    origin: (origin, callback) => {
        // السماح للطلبات بدون أصل (مثل Postman أو تطبيقات الموبايل) أو الأصول المسموحة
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
        'Overwrite'
    ],
    credentials: true,
    maxAge: 86400
}));

// Parser للكوكيز
app.use(cookieParser());

// تحديد حجم الرفع (منع استهلاك الذاكرة بالكامل)
// ملاحظة: رفع الملفات الكبيرة يجب أن يعالجه middleware خاص (multer) وليس express.json
app.use(express.json({ limit: '10mb' })); 
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ============================================
// 3. مسارات API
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

// مسار WebDAV
app.use('/webdav', webdavRoutes);

// ============================================
// 4. استضافة الواجهة الأمامية (Frontend)
// ============================================

// التعديل: توجيه السيرفر لمجلد 'public' الذي أنشأناه
// الصعود خطوتين للخلف للوصول لمجلد المشروع الرئيسي ثم الدخول لمجلد public
const publicPath = path.join(__dirname, '../../public');

// ملفات ثابتة مع caching
app.use(express.static(publicPath, {
    index: false,
    maxAge: '1d', // زيادة مدة التخزين المؤقت للأداء
    etag: true
}));

// الصفحة الرئيسية
app.get('/', (req, res) => {
    res.sendFile(path.join(publicPath, 'index.html'), (err) => {
        if (err) res.status(500).send('خطأ في تحميل الصفحة');
    });
});

// ============================================
// 5. معالجة المسارات الأخرى (SPA)
// ============================================

app.get(/.*/, (req, res) => {
    // تجاهل مسارات API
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
// 6. معالجة الأخطاء
// ============================================

app.use((req, res) => {
    res.status(404).json({ success: false, message: 'المسار غير موجود' });
});

app.use((err, req, res, next) => {
    console.error('🛑 خطأ:', err.message);
    
    let statusCode = 500;
    let message = 'خطأ داخلي في الخادم';
    
    // معالجة أنواع الأخطاء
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

    // إخفاء تفاصيل الخطأ في بيئة الإنتاج
    res.status(statusCode).json({ 
        success: false, 
        message: message,
        error: process.env.NODE_ENV === 'development' ? err.stack : undefined
    });
});

// ============================================
// 7. تشغيل السيرفر
// ============================================

const PORT = process.env.PORT || 3000;
// تعديل: استخدام 0.0.0.0 ليعمل على Vercel/Docker وlocalhost
const HOST = process.env.HOST || '0.0.0.0';

const server = app.listen(PORT, HOST, () => {
    console.log('');
    console.log('╔════════════════════════════════════════════╗');
    console.log('║                                            ║');
    console.log('║     ☁️  Cloud G - سحابتي الخاصة  ☁️        ║');
    console.log('║                                            ║');
    console.log('╠════════════════════════════════════════════╣');
    console.log('║  🚀 السيرفر يعمل بأمان على:                ║');
    console.log(`║     http://localhost:${PORT}               ║`);
    console.log('║                                            ║');
    console.log('║  📁 API Routes:                            ║');
    console.log('║     /api/auth/register  - تسجيل حساب       ║');
    console.log('║     /api/auth/login     - تسجيل دخول       ║');
    console.log('║     /storage/*          - التخزين (محمي)    ║');
    console.log('║     /webdav             - WebDAV (محمي)     ║');
    console.log('║                                            ║');
    console.log('╚════════════════════════════════════════════╝');
    console.log('');
});

// إعدادات إضافية للسيرفر
server.setTimeout(30 * 60 * 1000);

// معالجة إغلاق السيرفر
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

function gracefulShutdown() {
    console.log('🛑 تم استلام إشارة الإغلاق، جاري إغلاق السيرفر...');
    server.close(() => {
        console.log('✅ تم إغلاق السيرفر بأمان');
        process.exit(0);
    });
}

module.exports = app;