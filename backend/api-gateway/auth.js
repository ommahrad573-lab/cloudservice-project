// ============================================
// backend/auth.js - نظام المصادقة الكامل (مُحدث)
// ============================================

const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('./db');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// استيراد S3 من ملف التخزين
const { s3 } = require('./storage');

// ============================================
// الإعدادات
// ============================================
const JWT_SECRET = process.env.JWT_SECRET || 'cloudg_super_secret_key_2024_secure';
const JWT_EXPIRES_IN = '24h';
const JWT_REMEMBER_EXPIRES_IN = '30d';
const SALT_ROUNDS = 12;
const BUCKET_NAME = 'cloud-uploads';

// ============================================
// Multer لرفع الصور الرمزية
// ============================================
const avatarStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        const tempDir = path.join(__dirname, 'temp_avatars');
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
        }
        cb(null, tempDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, `avatar-${req.user?.id || 'temp'}-${uniqueSuffix}${ext}`);
    }
});

const avatarUpload = multer({
    storage: avatarStorage,
    limits: {
        fileSize: 5 * 1024 * 1024, // 5MB
        files: 1
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|gif|webp/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        
        if (extname && mimetype) {
            return cb(null, true);
        }
        cb(new Error('فقط ملفات الصور مسموح بها (jpeg, jpg, png, gif, webp)'));
    }
});

// ============================================
// دالة لاستخراج معلومات الجهاز
// ============================================
function getDeviceInfo(req) {
    const userAgent = req.headers['user-agent'] || 'Unknown';
    const ip = req.ip || req.headers['x-forwarded-for'] || 'Unknown';
    
    let deviceInfo = 'Unknown Device';
    
    if (userAgent.includes('Windows')) deviceInfo = 'Windows';
    else if (userAgent.includes('Mac')) deviceInfo = 'Mac';
    else if (userAgent.includes('Linux')) deviceInfo = 'Linux';
    else if (userAgent.includes('Android')) deviceInfo = 'Android';
    else if (userAgent.includes('iPhone') || userAgent.includes('iPad')) deviceInfo = 'iOS';
    
    let browser = 'Unknown';
    if (userAgent.includes('Chrome')) browser = 'Chrome';
    else if (userAgent.includes('Firefox')) browser = 'Firefox';
    else if (userAgent.includes('Safari')) browser = 'Safari';
    else if (userAgent.includes('Edge')) browser = 'Edge';
    
    return {
        userAgent,
        ip,
        deviceInfo: `${browser} على ${deviceInfo}`
    };
}

// ============================================
// دالة لإنشاء معرف جلسة فريد
// ============================================
function generateSessionId() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < 32; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result + '_' + Date.now();
}

// ============================================
// التحقق من صحة البريد الإلكتروني
// ============================================
const isValidEmail = (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
};

// ============================================
// Middleware للتحقق من التوكن (إلزامي)
// ============================================
const authMiddleware = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ 
            success: false, 
            message: 'غير مصرح - يرجى تسجيل الدخول',
            requireAuth: true
        });
    }
    
    const token = authHeader.split(' ')[1];
    
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        
        const sessionResult = await pool.query(
            `SELECT s.*, u.id as user_id, u.name, u.email, u.username, u.avatar, u.bio, u.created_at, u.gender, u.birthdate, u.country
             FROM user_sessions s
             JOIN users u ON s.user_id = u.id
             WHERE s.token = $1 AND s.is_active = true AND s.expires_at > NOW()`,
            [token]
        );
        
        let user;
        let session = null;
        
        if (sessionResult.rows.length > 0) {
            session = sessionResult.rows[0];
            user = {
                id: session.user_id,
                name: session.name,
                email: session.email,
                username: session.username,
                avatar: session.avatar,
                bio: session.bio,
                gender: session.gender,
                birthdate: session.birthdate,
                country: session.country,
                created_at: session.created_at
            };
            
            await pool.query(
                'UPDATE user_sessions SET last_active = NOW() WHERE id = $1',
                [session.id]
            ).catch(() => {});
        } else {
            const userResult = await pool.query(
                'SELECT id, name, email, username, avatar, bio, created_at, gender, birthdate, country FROM users WHERE id = $1',
                [decoded.userId]
            );
            
            if (userResult.rows.length === 0) {
                return res.status(401).json({ 
                    success: false, 
                    message: 'المستخدم غير موجود',
                    requireAuth: true
                });
            }
            
            user = userResult.rows[0];
        }
        
        req.user = user;
        req.token = token;
        req.sessionData = session;
        next();
        
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({ 
                success: false, 
                message: 'انتهت صلاحية الجلسة - يرجى تسجيل الدخول مجدداً',
                requireAuth: true,
                expired: true
            });
        }
        return res.status(401).json({ 
            success: false, 
            message: 'جلسة غير صالحة',
            requireAuth: true
        });
    }
};

// ============================================
// Middleware اختياري
// ============================================
const optionalAuth = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        req.user = null;
        req.sessionData = null;
        return next();
    }
    
    const token = authHeader.split(' ')[1];
    
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        const userResult = await pool.query(
            'SELECT id, name, email, username, avatar, bio, created_at, gender, birthdate, country FROM users WHERE id = $1',
            [decoded.userId]
        );
        
        if (userResult.rows.length > 0) {
            req.user = userResult.rows[0];
            req.token = token;
        } else {
            req.user = null;
        }
    } catch (error) {
        req.user = null;
    }
    
    next();
};

// ============================================
// 1. تسجيل حساب جديد
// ============================================
router.post('/register', async (req, res) => {
    const { name, email, password, username, birthdate, gender, country } = req.body;
    
    console.log('📝 محاولة تسجيل جديد:', { name, email, username });
    
    // التحقق من البيانات
    if (!name || !email || !password) {
        return res.status(400).json({ 
            success: false, 
            message: 'جميع الحقول مطلوبة (الاسم، البريد، كلمة المرور)' 
        });
    }
    
    if (name.trim().length < 2) {
        return res.status(400).json({ 
            success: false, 
            message: 'الاسم يجب أن يكون حرفين على الأقل' 
        });
    }
    
    if (!isValidEmail(email)) {
        return res.status(400).json({ 
            success: false, 
            message: 'البريد الإلكتروني غير صالح' 
        });
    }
    
    if (password.length < 8) {
        return res.status(400).json({ 
            success: false, 
            message: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' 
        });
    }
    
    const client = await pool.connect();
    
    try {
        await client.query('BEGIN');
        
        // التحقق من عدم وجود البريد
        const existingEmail = await client.query('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
        if (existingEmail.rows.length > 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ 
                success: false, 
                message: 'البريد الإلكتروني مستخدم بالفعل' 
            });
        }
        
        // التحقق من عدم وجود اسم المستخدم
        if (username) {
            const existingUsername = await client.query('SELECT id FROM users WHERE username = $1', [username.toLowerCase()]);
            if (existingUsername.rows.length > 0) {
                await client.query('ROLLBACK');
                return res.status(400).json({ 
                    success: false, 
                    message: 'اسم المستخدم مستخدم بالفعل' 
                });
            }
        }
        
        // تشفير كلمة المرور
        const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
        
        // إنشاء المستخدم
        const userResult = await client.query(
            `INSERT INTO users (name, email, password_hash, username, birthdate, gender, country) 
             VALUES ($1, $2, $3, $4, $5, $6, $7) 
             RETURNING id, name, email, username, avatar, bio, created_at, gender, birthdate, country`,
            [
                name.trim(), 
                email.toLowerCase(), 
                hashedPassword, 
                username?.toLowerCase() || null,
                birthdate || null,
                gender || null,
                country || null
            ]
        );
        
        const user = userResult.rows[0];
        
        // إنشاء إعدادات افتراضية
        await client.query(
            `INSERT INTO user_settings (user_id, user_name) 
             VALUES ($1, $2) 
             ON CONFLICT (user_id) DO NOTHING`,
            [user.id, user.name]
        );
        
        // إنشاء التوكن
        const token = jwt.sign(
            { userId: user.id, email: user.email, name: user.name },
            JWT_SECRET,
            { expiresIn: JWT_EXPIRES_IN }
        );
        
        // إنشاء الجلسة
        const device = getDeviceInfo(req);
        const sessionId = generateSessionId();
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        
        await client.query(
            `INSERT INTO user_sessions (user_id, token, session_id, user_agent, ip_address, device_info, remember_me, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [user.id, token, sessionId, device.userAgent, device.ip, device.deviceInfo, false, expiresAt]
        );
        
        // تسجيل النشاط
        await client.query(
            `INSERT INTO user_activity_log (user_id, activity_type, description, ip_address, device_info)
             VALUES ($1, $2, $3, $4, $5)`,
            [user.id, 'register', 'إنشاء حساب جديد', device.ip, device.deviceInfo]
        );
        
        await client.query('COMMIT');
        
        console.log('✅ تم إنشاء المستخدم:', user.id);
        
        res.status(201).json({ 
            success: true,
            message: 'تم إنشاء حسابك بنجاح!',
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                username: user.username,
                avatar: user.avatar,
                bio: user.bio,
                gender: user.gender,
                birthdate: user.birthdate,
                country: user.country,
                created_at: user.created_at
            }
        });
        
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('❌ Register error:', err);
        res.status(500).json({ 
            success: false, 
            message: 'حدث خطأ في الخادم - يرجى المحاولة لاحقاً',
            details: process.env.NODE_ENV === 'development' ? err.message : undefined
        });
    } finally {
        client.release();
    }
});

// ============================================
// 2. تسجيل الدخول
// ============================================
router.post('/login', async (req, res) => {
    const { email, password, rememberMe } = req.body;
    
    console.log('🔐 محاولة تسجيل دخول:', email, '| تذكرني:', rememberMe ? 'نعم' : 'لا');
    
    if (!email || !password) {
        return res.status(400).json({ 
            success: false, 
            message: 'البريد الإلكتروني وكلمة المرور مطلوبان' 
        });
    }
    
    try {
        // البحث عن المستخدم
        const result = await pool.query(
            `SELECT id, name, email, password_hash, username, avatar, bio, created_at, gender, birthdate, country 
             FROM users WHERE email = $1`,
            [email.toLowerCase()]
        );
        
        const user = result.rows[0];
        
        if (!user) {
            console.log('❌ المستخدم غير موجود:', email);
            return res.status(401).json({ 
                success: false, 
                message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' 
            });
        }
        
        // التحقق من كلمة المرور
        const isValidPassword = await bcrypt.compare(password, user.password_hash);
        
        if (!isValidPassword) {
            console.log('❌ كلمة مرور خاطئة للمستخدم:', email);
            return res.status(401).json({ 
                success: false, 
                message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' 
            });
        }
        
        // تحديد مدة الصلاحية
        const expiresIn = rememberMe ? JWT_REMEMBER_EXPIRES_IN : JWT_EXPIRES_IN;
        const expiresDays = rememberMe ? 30 : 1;
        
        // إنشاء التوكن
        const token = jwt.sign(
            { userId: user.id, email: user.email, name: user.name },
            JWT_SECRET,
            { expiresIn }
        );
        
        // إنشاء الجلسة
        const device = getDeviceInfo(req);
        const sessionId = generateSessionId();
        const expiresAt = new Date(Date.now() + expiresDays * 24 * 60 * 60 * 1000);
        
        await pool.query(
            `INSERT INTO user_sessions (user_id, token, session_id, user_agent, ip_address, device_info, remember_me, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [user.id, token, sessionId, device.userAgent, device.ip, device.deviceInfo, rememberMe || false, expiresAt]
        );
        
        // تسجيل النشاط
        await pool.query(
            `INSERT INTO user_activity_log (user_id, activity_type, description, ip_address, device_info)
             VALUES ($1, $2, $3, $4, $5)`,
            [user.id, 'login', `تسجيل دخول من ${device.deviceInfo}`, device.ip, device.deviceInfo]
        );
        
        // تحديث آخر تسجيل دخول
        await pool.query('UPDATE users SET last_login = NOW() WHERE id = $1', [user.id]);
        
        console.log('✅ تم تسجيل الدخول بنجاح:', user.email);
        
        res.json({ 
            success: true,
            message: 'تم تسجيل الدخول بنجاح',
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                username: user.username,
                avatar: user.avatar,
                bio: user.bio,
                gender: user.gender,
                birthdate: user.birthdate,
                country: user.country,
                created_at: user.created_at
            }
        });
        
    } catch (err) {
        console.error('❌ Login error:', err);
        res.status(500).json({ 
            success: false, 
            message: 'حدث خطأ في الخادم - يرجى المحاولة لاحقاً',
            details: process.env.NODE_ENV === 'development' ? err.message : undefined
        });
    }
});

// ============================================
// 3. التحقق من التوكن
// ============================================
router.get('/verify', authMiddleware, async (req, res) => {
    let newToken = null;
    
    try {
        if (req.sessionData) {
            const decoded = jwt.decode(req.token);
            const now = Date.now() / 1000;
            const timeLeft = decoded.exp - now;
            
            // تجديد التوكن إذا بقي أقل من ساعة
            if (timeLeft < 3600) {
                const rememberMe = req.sessionData.remember_me;
                const expiresIn = rememberMe ? JWT_REMEMBER_EXPIRES_IN : JWT_EXPIRES_IN;
                const expiresDays = rememberMe ? 30 : 1;
                
                newToken = jwt.sign(
                    { userId: req.user.id, email: req.user.email, name: req.user.name },
                    JWT_SECRET,
                    { expiresIn }
                );
                
                const newExpiresAt = new Date(Date.now() + expiresDays * 24 * 60 * 60 * 1000);
                
                await pool.query(
                    `UPDATE user_sessions 
                     SET token = $1, expires_at = $2, last_active = NOW()
                     WHERE id = $3`,
                    [newToken, newExpiresAt, req.sessionData.id]
                );
                
                console.log('🔄 Token renewed for user:', req.user.email);
            }
        }
    } catch (e) {
        console.warn('⚠️ Token renewal error:', e.message);
    }
    
    res.json({ 
        valid: true,
        user: {
            id: req.user.id,
            name: req.user.name,
            email: req.user.email,
            username: req.user.username,
            avatar: req.user.avatar,
            bio: req.user.bio,
            gender: req.user.gender,
            birthdate: req.user.birthdate,
            country: req.user.country,
            created_at: req.user.created_at
        },
        newToken
    });
});

// ============================================
// 4. تسجيل الخروج
// ============================================
router.post('/logout', authMiddleware, async (req, res) => {
    try {
        if (req.sessionData) {
            await pool.query(
                'UPDATE user_sessions SET is_active = false WHERE id = $1',
                [req.sessionData.id]
            );
            
            await pool.query(
                `INSERT INTO user_activity_log (user_id, activity_type, description)
                 VALUES ($1, $2, $3)`,
                [req.user.id, 'logout', 'تسجيل خروج']
            );
        }
        
        console.log('👋 User logged out:', req.user.email);
        
        res.json({ 
            success: true, 
            message: 'تم تسجيل الخروج بنجاح' 
        });
    } catch (err) {
        console.error('Logout error:', err);
        res.json({ 
            success: true, 
            message: 'تم تسجيل الخروج' 
        });
    }
});

// ============================================
// 5. تسجيل الخروج من جميع الأجهزة
// ============================================
router.post('/logout-all', authMiddleware, async (req, res) => {
    try {
        const result = await pool.query(
            'UPDATE user_sessions SET is_active = false WHERE user_id = $1',
            [req.user.id]
        );
        
        await pool.query(
            `INSERT INTO user_activity_log (user_id, activity_type, description)
             VALUES ($1, $2, $3)`,
            [req.user.id, 'logout_all', 'تسجيل خروج من جميع الأجهزة']
        );
        
        console.log('👋 User logged out from all devices:', req.user.email);
        
        res.json({ 
            success: true, 
            message: 'تم تسجيل الخروج من جميع الأجهزة',
            sessionsCount: result.rowCount
        });
    } catch (err) {
        console.error('Logout all error:', err);
        res.status(500).json({ 
            success: false, 
            message: 'حدث خطأ' 
        });
    }
});

// ============================================
// 6. الحصول على الجلسات النشطة
// ============================================
router.get('/sessions', authMiddleware, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT id, session_id, device_info, ip_address, created_at, last_active, is_active, remember_me
             FROM user_sessions
             WHERE user_id = $1
             ORDER BY last_active DESC
             LIMIT 20`,
            [req.user.id]
        );
        
        const currentSessionId = req.sessionData?.session_id;
        
        const sessions = result.rows
            .filter(s => s.is_active)
            .map(s => ({
                id: s.session_id,
                device: s.device_info || 'جهاز غير معروف',
                ip: s.ip_address,
                lastActive: s.last_active,
                createdAt: s.created_at,
                isCurrent: s.session_id === currentSessionId,
                rememberMe: s.remember_me
            }));
        
        res.json({ 
            success: true, 
            sessions 
        });
    } catch (err) {
        console.error('Get sessions error:', err);
        res.status(500).json({ 
            success: false, 
            message: 'حدث خطأ في جلب الجلسات' 
        });
    }
});

// ============================================
// 7. إنهاء جلسة محددة
// ============================================
router.delete('/sessions/:sessionId', authMiddleware, async (req, res) => {
    const { sessionId } = req.params;
    
    try {
        const result = await pool.query(
            'UPDATE user_sessions SET is_active = false WHERE session_id = $1 AND user_id = $2',
            [sessionId, req.user.id]
        );
        
        if (result.rowCount > 0) {
            await pool.query(
                `INSERT INTO user_activity_log (user_id, activity_type, description)
                 VALUES ($1, $2, $3)`,
                [req.user.id, 'session_revoke', 'إنهاء جلسة من جهاز آخر']
            );
            
            res.json({ 
                success: true, 
                message: 'تم إنهاء الجلسة' 
            });
        } else {
            res.status(404).json({ 
                success: false, 
                message: 'الجلسة غير موجودة' 
            });
        }
    } catch (err) {
        console.error('Revoke session error:', err);
        res.status(500).json({ 
            success: false, 
            message: 'حدث خطأ' 
        });
    }
});

// ============================================
// 8. سجل النشاط
// ============================================
router.get('/activity', authMiddleware, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT activity_type as type, description, created_at as timestamp, ip_address as location, device_info
             FROM user_activity_log
             WHERE user_id = $1
             ORDER BY created_at DESC
             LIMIT 50`,
            [req.user.id]
        );
        
        res.json({ 
            success: true, 
            activities: result.rows 
        });
    } catch (err) {
        console.error('Activity error:', err);
        res.status(500).json({ 
            success: false, 
            message: 'حدث خطأ في جلب سجل النشاط' 
        });
    }
});

// ============================================
// 9. تحديث الملف الشخصي (مُحدث)
// ============================================
router.post('/update-profile', authMiddleware, async (req, res) => {
    const { name, username, bio, gender, birthdate, country } = req.body;
    
    const client = await pool.connect();
    
    try {
        await client.query('BEGIN');
        
        // التحقق من عدم تكرار اسم المستخدم
        if (username) {
            const existing = await client.query(
                'SELECT id FROM users WHERE username = $1 AND id != $2',
                [username.toLowerCase(), req.user.id]
            );
            if (existing.rows.length > 0) {
                await client.query('ROLLBACK');
                return res.status(400).json({ 
                    success: false, 
                    message: 'اسم المستخدم مستخدم بالفعل' 
                });
            }
        }
        
        // تحديث بيانات المستخدم
        const result = await client.query(
            `UPDATE users 
             SET name = COALESCE($1, name), 
                 username = COALESCE($2, username), 
                 bio = COALESCE($3, bio), 
                 gender = COALESCE($4, gender),
                 birthdate = COALESCE($5, birthdate),
                 country = COALESCE($6, country),
                 updated_at = NOW() 
             WHERE id = $7 
             RETURNING id, name, email, username, avatar, bio, gender, birthdate, country, created_at`,
            [
                name?.trim(), 
                username?.toLowerCase(), 
                bio?.trim(),
                gender || null,
                birthdate || null,
                country || null,
                req.user.id
            ]
        );
        
        const user = result.rows[0];
        
        // تحديث الإعدادات
        if (name) {
            await client.query(
                'UPDATE user_settings SET user_name = $1, updated_at = NOW() WHERE user_id = $2',
                [user.name, user.id]
            ).catch(() => {});
        }
        
        // تسجيل النشاط
        await client.query(
            `INSERT INTO user_activity_log (user_id, activity_type, description)
             VALUES ($1, $2, $3)`,
            [req.user.id, 'profile_update', 'تحديث الملف الشخصي']
        );
        
        await client.query('COMMIT');
        
        res.json({ 
            success: true, 
            message: 'تم حفظ التغييرات بنجاح',
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                username: user.username,
                avatar: user.avatar,
                bio: user.bio,
                gender: user.gender,
                birthdate: user.birthdate,
                country: user.country,
                created_at: user.created_at
            }
        });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Profile update error:', err);
        res.status(500).json({ 
            success: false, 
            message: 'حدث خطأ في حفظ التغييرات',
            details: process.env.NODE_ENV === 'development' ? err.message : undefined
        });
    } finally {
        client.release();
    }
});

// ============================================
// 10. رفع الصورة الرمزية (جديد)
// ============================================
router.post('/upload-avatar', authMiddleware, avatarUpload.single('avatar'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ 
            success: false, 
            message: 'لم يتم اختيار صورة' 
        });
    }
    
    const file = req.file;
    
    try {
        // توليد مفتاح فريد للصورة
        const ext = path.extname(file.originalname);
        const avatarKey = `avatars/${req.user.id}/avatar_${Date.now()}${ext}`;
        
        // رفع الصورة إلى MinIO
        const fileStream = fs.createReadStream(file.path);
        
        await s3.upload({
            Bucket: BUCKET_NAME,
            Key: avatarKey,
            Body: fileStream,
            ContentType: file.mimetype,
            Metadata: {
                'original-name': encodeURIComponent(file.originalname),
                'user-id': req.user.id.toString()
            }
        }).promise();
        
        // حذف الصورة القديمة إن وجدت
        if (req.user.avatar && req.user.avatar.includes('avatars/')) {
            try {
                // استخراج مفتاح الصورة القديمة من الرابط
                const oldKey = req.user.avatar.split('/storage/download/')[1]?.split('?')[0];
                if (oldKey) {
                    await s3.deleteObject({ 
                        Bucket: BUCKET_NAME, 
                        Key: decodeURIComponent(oldKey) 
                    }).promise();
                }
            } catch (e) {
                console.warn('Could not delete old avatar:', e.message);
            }
        }
        
        // بناء رابط الصورة
        const avatarUrl = `/storage/download/${encodeURIComponent(avatarKey)}`;
        
        // تحديث قاعدة البيانات
        await pool.query(
            'UPDATE users SET avatar = $1, updated_at = NOW() WHERE id = $2',
            [avatarUrl, req.user.id]
        );
        
        // تسجيل النشاط
        await pool.query(
            `INSERT INTO user_activity_log (user_id, activity_type, description)
             VALUES ($1, $2, $3)`,
            [req.user.id, 'avatar_update', 'تغيير الصورة الرمزية']
        );
        
        console.log(`📸 Avatar updated for user ${req.user.id}`);
        
        res.json({ 
            success: true, 
            message: 'تم تحديث الصورة الرمزية',
            avatarUrl: avatarUrl
        });
        
    } catch (err) {
        console.error('Avatar upload error:', err);
        res.status(500).json({ 
            success: false, 
            message: 'حدث خطأ أثناء رفع الصورة' 
        });
    } finally {
        // حذف الملف المؤقت
        if (fs.existsSync(file.path)) {
            fs.unlink(file.path, () => {});
        }
    }
});

// ============================================
// 11. تغيير كلمة المرور
// ============================================
router.post('/change-password', authMiddleware, async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    
    if (!currentPassword || !newPassword) {
        return res.status(400).json({ 
            success: false, 
            message: 'جميع الحقول مطلوبة' 
        });
    }
    
    if (newPassword.length < 8) {
        return res.status(400).json({ 
            success: false, 
            message: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل' 
        });
    }
    
    try {
        const userResult = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
        const user = userResult.rows[0];
        
        const isValid = await bcrypt.compare(currentPassword, user.password_hash);
        if (!isValid) {
            return res.status(401).json({ 
                success: false, 
                message: 'كلمة المرور الحالية غير صحيحة' 
            });
        }
        
        const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);
        await pool.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [hashedPassword, req.user.id]);
        
        await pool.query(
            `INSERT INTO user_activity_log (user_id, activity_type, description)
             VALUES ($1, $2, $3)`,
            [req.user.id, 'security', 'تغيير كلمة المرور']
        );
        
        res.json({ 
            success: true, 
            message: 'تم تغيير كلمة المرور بنجاح' 
        });
    } catch (err) {
        console.error('Password change error:', err);
        res.status(500).json({ 
            success: false, 
            message: 'حدث خطأ في تغيير كلمة المرور' 
        });
    }
});

// ============================================
// 12. تغيير البريد الإلكتروني
// ============================================
router.post('/change-email', authMiddleware, async (req, res) => {
    const { newEmail, password } = req.body;
    
    if (!newEmail || !password) {
        return res.status(400).json({ 
            success: false, 
            message: 'جميع الحقول مطلوبة' 
        });
    }
    
    if (!isValidEmail(newEmail)) {
        return res.status(400).json({ 
            success: false, 
            message: 'البريد الإلكتروني غير صالح' 
        });
    }
    
    try {
        const userResult = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
        const user = userResult.rows[0];
        
        const isValid = await bcrypt.compare(password, user.password_hash);
        if (!isValid) {
            return res.status(401).json({ 
                success: false, 
                message: 'كلمة المرور غير صحيحة' 
            });
        }
        
        const existing = await pool.query('SELECT id FROM users WHERE email = $1', [newEmail.toLowerCase()]);
        if (existing.rows.length > 0) {
            return res.status(400).json({ 
                success: false, 
                message: 'البريد الإلكتروني مستخدم بالفعل' 
            });
        }
        
        await pool.query('UPDATE users SET email = $1, updated_at = NOW() WHERE id = $2', [newEmail.toLowerCase(), req.user.id]);
        
        await pool.query(
            `INSERT INTO user_activity_log (user_id, activity_type, description)
             VALUES ($1, $2, $3)`,
            [req.user.id, 'security', 'تغيير البريد الإلكتروني']
        );
        
        res.json({ 
            success: true, 
            message: 'تم تحديث البريد الإلكتروني بنجاح' 
        });
    } catch (err) {
        console.error('Email change error:', err);
        res.status(500).json({ 
            success: false, 
            message: 'حدث خطأ في تحديث البريد' 
        });
    }
});

// ============================================
// 13. حذف الحساب
// ============================================
router.delete('/account', authMiddleware, async (req, res) => {
    const { password } = req.body;
    
    if (!password) {
        return res.status(400).json({ 
            success: false, 
            message: 'كلمة المرور مطلوبة للتأكيد' 
        });
    }
    
    const client = await pool.connect();
    
    try {
        await client.query('BEGIN');
        
        const userResult = await client.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
        const user = userResult.rows[0];
        
        const isValid = await bcrypt.compare(password, user.password_hash);
        if (!isValid) {
            await client.query('ROLLBACK');
            return res.status(401).json({ 
                success: false, 
                message: 'كلمة المرور غير صحيحة' 
            });
        }
        
        const userId = req.user.id;
        
        // حذف جميع البيانات
        await client.query('DELETE FROM user_activity_log WHERE user_id = $1', [userId]);
        await client.query('DELETE FROM user_sessions WHERE user_id = $1', [userId]);
        await client.query('DELETE FROM user_settings WHERE user_id = $1', [userId]);
        await client.query('DELETE FROM file_protections WHERE user_id = $1', [userId]);
        await client.query('DELETE FROM user_files WHERE user_id = $1', [userId]);
        await client.query('DELETE FROM transfer_logs WHERE user_id = $1', [userId]);
        await client.query('DELETE FROM users WHERE id = $1', [userId]);
        
        await client.query('COMMIT');
        
        console.log('🗑️ Account deleted:', userId);
        
        res.json({ 
            success: true, 
            message: 'تم حذف حسابك بنجاح' 
        });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Account deletion error:', err);
        res.status(500).json({ 
            success: false, 
            message: 'حدث خطأ في حذف الحساب' 
        });
    } finally {
        client.release();
    }
});

// ============================================
// تصدير
// ============================================
module.exports = router;
module.exports.authMiddleware = authMiddleware;
module.exports.optionalAuth = optionalAuth;