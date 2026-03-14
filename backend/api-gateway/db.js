// ============================================
// db.js - إدارة قاعدة البيانات
// ============================================

const { Pool } = require('pg');
require('dotenv').config({ path: '../../.env' });

const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT,
    // إعدادات إضافية للاتصال
    max: 20, // أقصى عدد من الاتصالات
    idleTimeoutMillis: 30000, // وقت انتهاء الاتصال الخامل
    connectionTimeoutMillis: 5000, // وقت انتهاء محاولة الاتصال
});

// اختبار الاتصال
pool.query('SELECT NOW()', (err, res) => {
    if (err) {
        console.error('❌ خطأ في الاتصال بقاعدة البيانات:', err.stack);
    } else {
        console.log('✅ تم الاتصال بقاعدة البيانات بنجاح في:', res.rows[0].now);
    }
});

// ============================================
// تشغيل التهييرات (Migrations)
// ============================================
async function runMigrations() {
    const client = await pool.connect();
    
    try {
        await client.query('BEGIN');
        
        // 1. جدول المستخدمين (إضافة أعمدة جديدة إذا لم تكن موجودة)
        console.log('📦 التحقق من جدول المستخدمين...');
        
        await client.query(`
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                name VARCHAR(100) NOT NULL,
                email VARCHAR(255) UNIQUE NOT NULL,
                username VARCHAR(50) UNIQUE,
                password_hash VARCHAR(255) NOT NULL,
                avatar TEXT,
                bio TEXT,
                birthdate DATE,
                gender VARCHAR(20),
                country VARCHAR(10),
                email_verified BOOLEAN DEFAULT false,
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW(),
                last_login TIMESTAMP
            );
        `);
        
        // إضافة أعمدة جديدة إذا لم تكن موجودة
        const addColumns = [
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS birthdate DATE;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS gender VARCHAR(20);",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS country VARCHAR(10);",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT false;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login TIMESTAMP;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT;",
        ];
        
        for (const sql of addColumns) {
            await client.query(sql).catch(() => {}); // تجاهل الأخطاء (العمود موجود مسبقاً)
        }
        
        // 2. جدول الجلسات
        console.log('📦 التحقق من جدول الجلسات...');
        
        await client.query(`
            CREATE TABLE IF NOT EXISTS user_sessions (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                token TEXT NOT NULL,
                session_id VARCHAR(100),
                user_agent TEXT,
                ip_address VARCHAR(50),
                device_info TEXT,
                location VARCHAR(100),
                remember_me BOOLEAN DEFAULT false,
                created_at TIMESTAMP DEFAULT NOW(),
                expires_at TIMESTAMP NOT NULL,
                last_active TIMESTAMP DEFAULT NOW(),
                is_active BOOLEAN DEFAULT true
            );
        `);
        
        // فهارس للجلسات
        await client.query(`CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_sessions_token ON user_sessions(token);`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_sessions_active ON user_sessions(is_active);`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_sessions_expires ON user_sessions(expires_at);`);
        
        // 3. جدول إعدادات المستخدم
        console.log('📦 التحقق من جدول الإعدادات...');
        
        await client.query(`
            CREATE TABLE IF NOT EXISTS user_settings (
                id SERIAL PRIMARY KEY,
                user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                user_name VARCHAR(100),
                theme VARCHAR(20) DEFAULT 'light',
                lang VARCHAR(10) DEFAULT 'ar',
                lock_enabled BOOLEAN DEFAULT false,
                app_password VARCHAR(255),
                two_factor_enabled BOOLEAN DEFAULT false,
                two_factor_method VARCHAR(20),
                two_factor_secret VARCHAR(100),
                privacy_level VARCHAR(20) DEFAULT 'private',
                show_email BOOLEAN DEFAULT false,
                searchable BOOLEAN DEFAULT true,
                show_status BOOLEAN DEFAULT true,
                notify_files BOOLEAN DEFAULT true,
                notify_security BOOLEAN DEFAULT true,
                notify_updates BOOLEAN DEFAULT false,
                notify_promotions BOOLEAN DEFAULT false,
                browser_notifications BOOLEAN DEFAULT false,
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            );
        `);
        
        // 4. جدول حماية الملفات
        console.log('📦 التحقق من جدول حماية الملفات...');
        
        await client.query(`
            CREATE TABLE IF NOT EXISTS file_protections (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                file_key TEXT NOT NULL,
                password_hash VARCHAR(255) NOT NULL,
                created_at TIMESTAMP DEFAULT NOW(),
                UNIQUE(user_id, file_key)
            );
        `);
        
        // 5. جدول سجل النشاط
        console.log('📦 التحقق من جدول سجل النشاط...');
        
        await client.query(`
            CREATE TABLE IF NOT EXISTS user_activity_log (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                activity_type VARCHAR(50) NOT NULL,
                description TEXT,
                ip_address VARCHAR(50),
                device_info TEXT,
                metadata JSONB,
                created_at TIMESTAMP DEFAULT NOW()
            );
        `);
        
        await client.query(`CREATE INDEX IF NOT EXISTS idx_activity_user ON user_activity_log(user_id);`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_activity_type ON user_activity_log(activity_type);`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_activity_created ON user_activity_log(created_at);`);
        
        // 6. جدول الملفات
        console.log('📦 التحقق من جدول الملفات...');
        
        await client.query(`
            CREATE TABLE IF NOT EXISTS user_files (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                file_name VARCHAR(255) NOT NULL,
                original_name VARCHAR(255),
                minio_key TEXT UNIQUE,
                minio_bucket VARCHAR(100),
                file_size_bytes BIGINT DEFAULT 0,
                mime_type VARCHAR(100),
                file_type VARCHAR(20),
                path VARCHAR(500) DEFAULT '/',
                starred BOOLEAN DEFAULT false,
                deleted BOOLEAN DEFAULT false,
                deleted_at TIMESTAMP,
                share_token VARCHAR(100),
                share_permission VARCHAR(20),
                share_expires_at TIMESTAMP,
                upload_date TIMESTAMP DEFAULT NOW(),
                modified TIMESTAMP DEFAULT NOW()
            );
        `);
        
        await client.query(`CREATE INDEX IF NOT EXISTS idx_files_user ON user_files(user_id);`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_files_deleted ON user_files(deleted);`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_files_starred ON user_files(starred);`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_files_path ON user_files(path);`);
        
        // 7. جدول سجل النقل
        console.log('📦 التحقق من جدول سجل النقل...');
        
        await client.query(`
            CREATE TABLE IF NOT EXISTS transfer_logs (
                id SERIAL PRIMARY KEY,
                user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                file_name VARCHAR(255),
                file_size BIGINT DEFAULT 0,
                operation VARCHAR(20) NOT NULL,
                status VARCHAR(20) NOT NULL,
                error_message TEXT,
                ip_address VARCHAR(50),
                created_at TIMESTAMP DEFAULT NOW()
            );
        `);
        
        await client.query(`CREATE INDEX IF NOT EXISTS idx_transfer_user ON transfer_logs(user_id);`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_transfer_operation ON transfer_logs(operation);`);
        
        await client.query('COMMIT');
        console.log('✅ تم تشغيل جميع التهييرات بنجاح');
        
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('❌ خطأ في تشغيل التهييرات:', err.message);
        throw err;
    } finally {
        client.release();
    }
}

// تشغيل التهييرات عند بدء التشغيل
runMigrations().catch(err => {
    console.error('فشل في تشغيل التهييرات:', err);
});

// ============================================
// دالة لتنظيف الجلسات المنتهية
// ============================================
async function cleanExpiredSessions() {
    try {
        const result = await pool.query(
            `UPDATE user_sessions 
             SET is_active = false 
             WHERE expires_at < NOW() AND is_active = true`
        );
        
        if (result.rowCount > 0) {
            console.log(`🧹 تم تنظيف ${result.rowCount} جلسة منتهية`);
        }
        
        return result.rowCount;
    } catch (err) {
        console.error('خطأ في تنظيف الجلسات:', err.message);
        return 0;
    }
}

// تشغيل التنظيف كل ساعة
setInterval(cleanExpiredSessions, 60 * 60 * 1000);

// تشغيل التنظيف عند البدء
setTimeout(cleanExpiredSessions, 5000);

// ============================================
// دوال مساعدة لسجل النشاط
// ============================================
async function logActivity(userId, type, description, req = null, metadata = null) {
    try {
        const ip = req?.ip || req?.headers?.['x-forwarded-for'] || null;
        const userAgent = req?.headers?.['user-agent'] || null;
        
        let deviceInfo = null;
        if (userAgent) {
            if (userAgent.includes('Windows')) deviceInfo = 'Windows';
            else if (userAgent.includes('Mac')) deviceInfo = 'Mac';
            else if (userAgent.includes('Linux')) deviceInfo = 'Linux';
            else if (userAgent.includes('Android')) deviceInfo = 'Android';
            else if (userAgent.includes('iPhone') || userAgent.includes('iPad')) deviceInfo = 'iOS';
            
            if (userAgent.includes('Chrome')) deviceInfo += ' - Chrome';
            else if (userAgent.includes('Firefox')) deviceInfo += ' - Firefox';
            else if (userAgent.includes('Safari')) deviceInfo += ' - Safari';
            else if (userAgent.includes('Edge')) deviceInfo += ' - Edge';
        }
        
        await pool.query(
            `INSERT INTO user_activity_log (user_id, activity_type, description, ip_address, device_info, metadata)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [userId, type, description, ip, deviceInfo, metadata ? JSON.stringify(metadata) : null]
        );
    } catch (err) {
        console.error('خطأ في تسجيل النشاط:', err.message);
    }
}

module.exports = pool;
module.exports.runMigrations = runMigrations;
module.exports.cleanExpiredSessions = cleanExpiredSessions;
module.exports.logActivity = logActivity;