-- ============================================
-- Cloud G Database Schema - النسخة النهائية الكاملة
-- تاريخ التحديث: إضافة الجنس، تاريخ الميلاد، الدولة، رقم الهاتف
-- ============================================

-- ============================================
-- 0. تنظيف القيم الفاسدة أولاً (هام جداً)
-- ============================================

-- تنظيف القيم الفاسدة في user_files
UPDATE user_files 
SET file_size_bytes = 0 
WHERE file_size_bytes IS NULL 
   OR file_size_bytes < 0
   OR file_size_bytes > 9223372036854775807;

-- تنظيف القيم الفاسدة في transfer_logs (file_size)
UPDATE transfer_logs 
SET file_size = 0 
WHERE file_size IS NULL 
   OR file_size < 0
   OR file_size > 9223372036854775807;

-- تنظيف القيم الفاسدة في transfer_logs (speed)
UPDATE transfer_logs 
SET speed = 0 
WHERE speed IS NULL 
   OR speed < 0
   OR speed > 9223372036854775807;

-- ============================================
-- 1. جدول المستخدمين (الأساسي)
-- ============================================
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    username VARCHAR(100) UNIQUE,
    phone VARCHAR(20),
    gender VARCHAR(10),
    birthdate DATE,
    country VARCHAR(5),
    avatar TEXT,
    bio TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    last_login TIMESTAMP,
    is_verified BOOLEAN DEFAULT false
);

-- ============================================
-- 2. إضافة الأعمدة الجديدة (للمشاريع القديمة)
-- ============================================
DO $$ 
BEGIN 
    -- الأعمدة الأساسية
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='name') THEN
        ALTER TABLE users ADD COLUMN name VARCHAR(255);
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='username') THEN
        ALTER TABLE users ADD COLUMN username VARCHAR(100) UNIQUE;
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='avatar') THEN
        ALTER TABLE users ADD COLUMN avatar TEXT;
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='bio') THEN
        ALTER TABLE users ADD COLUMN bio TEXT;
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='created_at') THEN
        ALTER TABLE users ADD COLUMN created_at TIMESTAMP DEFAULT NOW();
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='updated_at') THEN
        ALTER TABLE users ADD COLUMN updated_at TIMESTAMP DEFAULT NOW();
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='last_login') THEN
        ALTER TABLE users ADD COLUMN last_login TIMESTAMP;
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='is_verified') THEN
        ALTER TABLE users ADD COLUMN is_verified BOOLEAN DEFAULT false;
    END IF;
    
    -- === الأعمدة الجديدة ===
    
    -- رقم الهاتف
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='phone') THEN
        ALTER TABLE users ADD COLUMN phone VARCHAR(20);
        RAISE NOTICE '✅ تم إضافة عمود phone';
    END IF;
    
    -- الجنس
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='gender') THEN
        ALTER TABLE users ADD COLUMN gender VARCHAR(10);
        RAISE NOTICE '✅ تم إضافة عمود gender';
    END IF;
    
    -- تاريخ الميلاد
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='birthdate') THEN
        ALTER TABLE users ADD COLUMN birthdate DATE;
        RAISE NOTICE '✅ تم إضافة عمود birthdate';
    END IF;
    
    -- الدولة
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='country') THEN
        ALTER TABLE users ADD COLUMN country VARCHAR(5);
        RAISE NOTICE '✅ تم إضافة عمود country';
    END IF;
END $$;

-- ============================================
-- 3. إضافة قيود التحقق (Constraints)
-- ============================================

-- قيد الجنس (male أو female فقط)
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'valid_gender' 
        AND conrelid = 'users'::regclass
    ) THEN
        ALTER TABLE users ADD CONSTRAINT valid_gender 
        CHECK (gender IS NULL OR gender IN ('male', 'female'));
        RAISE NOTICE '✅ تم إضافة قيد valid_gender';
    END IF;
END $$;

-- قيد الدولة (رمز ISO)
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'valid_country' 
        AND conrelid = 'users'::regclass
    ) THEN
        ALTER TABLE users ADD CONSTRAINT valid_country 
        CHECK (country IS NULL OR country IN (
            'SA', 'AE', 'EG', 'JO', 'KW', 'QA', 'BH', 'OM', 
            'IQ', 'SY', 'LB', 'PS', 'MA', 'DZ', 'TN', 'LY', 
            'SD', 'YE', 'OTHER'
        ));
        RAISE NOTICE '✅ تم إضافة قيد valid_country';
    END IF;
END $$;

-- قيد رقم الهاتف (أرقام فقط مع إمكانية وجود +)
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'valid_phone' 
        AND conrelid = 'users'::regclass
    ) THEN
        ALTER TABLE users ADD CONSTRAINT valid_phone 
        CHECK (phone IS NULL OR phone ~ '^\+?[0-9]{8,15}$');
        RAISE NOTICE '✅ تم إضافة قيد valid_phone';
    END IF;
END $$;

-- ============================================
-- 4. فهارس المستخدمين
-- ============================================
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
CREATE INDEX IF NOT EXISTS idx_users_country ON users(country);
CREATE INDEX IF NOT EXISTS idx_users_gender ON users(gender);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);

-- ============================================
-- 5. جدول الإعدادات
-- ============================================
CREATE TABLE IF NOT EXISTS user_settings (
    id SERIAL PRIMARY KEY,
    user_id INT UNIQUE NOT NULL DEFAULT 1,
    user_name VARCHAR(100) DEFAULT 'مستخدم',
    theme VARCHAR(20) DEFAULT 'light',
    lang VARCHAR(10) DEFAULT 'ar',
    lock_enabled BOOLEAN DEFAULT false,
    app_password TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    CONSTRAINT fk_user_settings_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- التأكد من وجود جميع أعمدة الإعدادات
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='user_settings' AND column_name='lock_enabled') THEN
        ALTER TABLE user_settings ADD COLUMN lock_enabled BOOLEAN DEFAULT false;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='user_settings' AND column_name='app_password') THEN
        ALTER TABLE user_settings ADD COLUMN app_password TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='user_settings' AND column_name='created_at') THEN
        ALTER TABLE user_settings ADD COLUMN created_at TIMESTAMP DEFAULT NOW();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='user_settings' AND column_name='updated_at') THEN
        ALTER TABLE user_settings ADD COLUMN updated_at TIMESTAMP DEFAULT NOW();
    END IF;
END $$;

-- ============================================
-- 6. جدول الملفات الرئيسي
-- ============================================
CREATE TABLE IF NOT EXISTS user_files (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL DEFAULT 1,
    file_name TEXT NOT NULL,
    minio_key TEXT UNIQUE NOT NULL,
    file_size_bytes BIGINT DEFAULT 0,
    upload_date TIMESTAMP DEFAULT NOW(),
    path TEXT DEFAULT '/',
    starred BOOLEAN DEFAULT false,
    deleted BOOLEAN DEFAULT false,
    deleted_at TIMESTAMP,
    type VARCHAR(50) DEFAULT 'file',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    CONSTRAINT fk_user_files_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- التأكد من وجود جميع الأعمدة
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='user_files' AND column_name='type') THEN
        ALTER TABLE user_files ADD COLUMN type VARCHAR(50) DEFAULT 'file';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='user_files' AND column_name='created_at') THEN
        ALTER TABLE user_files ADD COLUMN created_at TIMESTAMP DEFAULT NOW();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='user_files' AND column_name='updated_at') THEN
        ALTER TABLE user_files ADD COLUMN updated_at TIMESTAMP DEFAULT NOW();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='user_files' AND column_name='deleted_at') THEN
        ALTER TABLE user_files ADD COLUMN deleted_at TIMESTAMP;
    END IF;
END $$;

-- تحديث أنواع الملفات
UPDATE user_files 
SET type = CASE 
    WHEN file_name LIKE '%/' THEN 'folder'
    WHEN file_name ~* '\.(jpg|jpeg|png|gif|webp|svg|bmp|ico)$' THEN 'image'
    WHEN file_name ~* '\.(mp4|mkv|avi|mov|webm|wmv|flv|m4v|3gp)$' THEN 'video'
    WHEN file_name ~* '\.(mp3|wav|ogg|flac|aac|m4a|wma)$' THEN 'audio'
    WHEN file_name ~* '\.pdf$' THEN 'pdf'
    WHEN file_name ~* '\.(doc|docx|txt|rtf|odt)$' THEN 'doc'
    WHEN file_name ~* '\.(xls|xlsx|csv|ods)$' THEN 'sheet'
    WHEN file_name ~* '\.(zip|rar|7z|tar|gz|bz2)$' THEN 'zip'
    ELSE 'file'
END
WHERE type IS NULL OR type = 'file' OR type = '';

-- إضافة قيد للتحقق من صحة حجم الملف
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'valid_file_size' 
        AND conrelid = 'user_files'::regclass
    ) THEN
        ALTER TABLE user_files ADD CONSTRAINT valid_file_size CHECK (
            file_size_bytes >= 0 
            AND file_size_bytes <= 9223372036854775807
        );
    END IF;
END $$;

-- فهارس محسّنة للملفات
CREATE INDEX IF NOT EXISTS idx_user_files_user_id ON user_files(user_id);
CREATE INDEX IF NOT EXISTS idx_user_files_deleted ON user_files(deleted);
CREATE INDEX IF NOT EXISTS idx_user_files_path ON user_files(path);
CREATE INDEX IF NOT EXISTS idx_user_files_starred ON user_files(starred);
CREATE INDEX IF NOT EXISTS idx_user_files_type ON user_files(type);
CREATE INDEX IF NOT EXISTS idx_user_files_created ON user_files(created_at);
CREATE INDEX IF NOT EXISTS idx_user_files_minio_key ON user_files(minio_key);
CREATE INDEX IF NOT EXISTS idx_user_files_upload_date ON user_files(upload_date DESC);

-- ============================================
-- 7. Trigger لتحديث الوقت تلقائياً
-- ============================================
CREATE OR REPLACE FUNCTION update_timestamp()
RETURNS TRIGGER AS $$ 
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
 $$ LANGUAGE plpgsql;

-- Triggers للجداول
DROP TRIGGER IF EXISTS trg_users_update ON users;
CREATE TRIGGER trg_users_update
BEFORE UPDATE ON users
FOR EACH ROW
EXECUTE FUNCTION update_timestamp();

DROP TRIGGER IF EXISTS trg_user_settings_update ON user_settings;
CREATE TRIGGER trg_user_settings_update
BEFORE UPDATE ON user_settings
FOR EACH ROW
EXECUTE FUNCTION update_timestamp();

DROP TRIGGER IF EXISTS trg_user_files_update ON user_files;
CREATE TRIGGER trg_user_files_update
BEFORE UPDATE ON user_files
FOR EACH ROW
EXECUTE FUNCTION update_timestamp();

-- ============================================
-- 8. قيد فريد ذكي (Partial Unique Index)
-- ============================================

-- تنظيف البيانات المكررة الحالية
DO $$ 
DECLARE
    r RECORD;
    new_name TEXT;
BEGIN 
    FOR r IN 
        SELECT id, file_name, user_id, path
        FROM (
            SELECT id, file_name, user_id, path,
                   ROW_NUMBER() OVER (PARTITION BY user_id, path, file_name ORDER BY id) as rn
            FROM user_files
            WHERE deleted = false
        ) duplicates
        WHERE rn > 1
    LOOP
        new_name := r.file_name || ' (dup-' || r.id || ')';
        
        UPDATE user_files 
        SET file_name = new_name 
        WHERE id = r.id;
        
        RAISE NOTICE 'Fixed duplicate: ID % -> %', r.id, new_name;
    END LOOP;
END $$;

-- القيد الفريد للملفات النشطة فقط
DROP INDEX IF EXISTS unique_active_name_in_path;
CREATE UNIQUE INDEX unique_active_name_in_path 
ON user_files (user_id, path, file_name) 
WHERE deleted = false;

-- ============================================
-- 9. جدول حماية الملفات
-- ============================================
CREATE TABLE IF NOT EXISTS file_protections (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL DEFAULT 1,
    file_key TEXT NOT NULL,
    password TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(user_id, file_key),
    CONSTRAINT fk_file_protections_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_file_protections_user ON file_protections(user_id);
CREATE INDEX IF NOT EXISTS idx_file_protections_file_key ON file_protections(file_key);

-- ============================================
-- 10. جدول سجل النقل
-- ============================================
CREATE TABLE IF NOT EXISTS transfer_logs (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL DEFAULT 1,
    file_name TEXT NOT NULL,
    file_size BIGINT DEFAULT 0,
    operation VARCHAR(20) NOT NULL,
    status VARCHAR(20) DEFAULT 'completed',
    speed BIGINT DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW(),
    CONSTRAINT fk_transfer_logs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- إضافة قيود CHECK
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'valid_transfer_file_size' 
        AND conrelid = 'transfer_logs'::regclass
    ) THEN
        ALTER TABLE transfer_logs ADD CONSTRAINT valid_transfer_file_size CHECK (
            file_size >= 0 
            AND file_size <= 9223372036854775807
        );
    END IF;
    
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'valid_transfer_speed' 
        AND conrelid = 'transfer_logs'::regclass
    ) THEN
        ALTER TABLE transfer_logs ADD CONSTRAINT valid_transfer_speed CHECK (
            speed >= 0 
            AND speed <= 9223372036854775807
        );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_transfer_logs_user_id ON transfer_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_transfer_logs_operation ON transfer_logs(operation);
CREATE INDEX IF NOT EXISTS idx_transfer_logs_created_at ON transfer_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transfer_logs_status ON transfer_logs(status);

-- ============================================
-- 11. وظائف مساعدة
-- ============================================

-- حساب المساحة المستخدمة
CREATE OR REPLACE FUNCTION get_user_storage_usage(p_user_id INT)
RETURNS BIGINT AS $$ 
DECLARE
    total_size BIGINT;
BEGIN 
    SELECT COALESCE(SUM(
        CASE 
            WHEN file_size_bytes < 0 OR file_size_bytes > 9223372036854775807 
            THEN 0 
            ELSE file_size_bytes 
        END
    ), 0)
    INTO total_size
    FROM user_files 
    WHERE user_id = p_user_id AND deleted = false;
    
    RETURN total_size;
END;
 $$ LANGUAGE plpgsql;

-- تنظيف الملفات المحذوفة منذ أكثر من 30 يوم
CREATE OR REPLACE FUNCTION cleanup_old_deleted_files()
RETURNS INT AS $$ 
DECLARE
    deleted_count INT;
BEGIN
    DELETE FROM user_files 
    WHERE deleted = true 
    AND deleted_at < NOW() - INTERVAL '30 days';
    
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
 $$ LANGUAGE plpgsql;

-- دالة لتنظيف القيم الفاسدة
CREATE OR REPLACE FUNCTION clean_corrupted_sizes()
RETURNS VOID AS $$ 
BEGIN
    UPDATE user_files 
    SET file_size_bytes = 0 
    WHERE file_size_bytes < 0
       OR file_size_bytes > 9223372036854775807;
    
    UPDATE transfer_logs 
    SET file_size = 0 
    WHERE file_size < 0
       OR file_size > 9223372036854775807;
    
    UPDATE transfer_logs 
    SET speed = 0 
    WHERE speed < 0
       OR speed > 9223372036854775807;
END;
 $$ LANGUAGE plpgsql;

-- ============================================
-- 15. جدول سجل النشاط
-- ============================================
CREATE TABLE IF NOT EXISTS user_activity_log (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL,
    activity_type VARCHAR(50) NOT NULL,
    description TEXT,
    ip_address VARCHAR(50),
    device_info TEXT,
    metadata JSONB,
    created_at TIMESTAMP DEFAULT NOW(),
    CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_activity_user ON user_activity_log(user_id);
CREATE INDEX IF NOT EXISTS idx_activity_type ON user_activity_log(activity_type);
CREATE INDEX IF NOT EXISTS idx_activity_created ON user_activity_log(created_at DESC);

-- ============================================
-- 12. تحديث القيم الفارغة
-- ============================================
UPDATE user_files SET file_size_bytes = 0 WHERE file_size_bytes IS NULL;
UPDATE transfer_logs SET file_size = 0 WHERE file_size IS NULL;
UPDATE transfer_logs SET speed = 0 WHERE speed IS NULL;

-- ============================================
-- 13. إدراج إعدادات افتراضية للمستخدم 1
-- ============================================
INSERT INTO user_settings (user_id) 
VALUES (1) 
ON CONFLICT (user_id) DO NOTHING;

-- ============================================
-- 14. إحصائيات نهائية
-- ============================================
DO $$ 
DECLARE
    total_users INT;
    total_files INT;
    total_size BIGINT;
BEGIN
    SELECT COUNT(*) INTO total_users FROM users;
    SELECT COUNT(*) INTO total_files FROM user_files WHERE deleted = false;
    SELECT COALESCE(SUM(file_size_bytes), 0) INTO total_size FROM user_files WHERE deleted = false;
    
    RAISE NOTICE '';
    RAISE NOTICE '╔════════════════════════════════════════════════════╗';
    RAISE NOTICE '║         تم تحديث قاعدة البيانات بنجاح!            ║';
    RAISE NOTICE '╠════════════════════════════════════════════════════╣';
    RAISE NOTICE '║  👥 إجمالي المستخدمين: %', total_users;
    RAISE NOTICE '║  📁 إجمالي الملفات: %', total_files;
    RAISE NOTICE '║  💾 الحجم المستخدم: %', pg_size_pretty(total_size);
    RAISE NOTICE '╠════════════════════════════════════════════════════╣';
    RAISE NOTICE '║  ✅ الأعمدة المضافة لجدول users:                  ║';
    RAISE NOTICE '║     • phone    - رقم الهاتف                       ║';
    RAISE NOTICE '║     • gender   - الجنس (male/female)              ║';
    RAISE NOTICE '║     • birthdate - تاريخ الميلاد                   ║';
    RAISE NOTICE '║     • country  - الدولة (رمز ISO)                 ║';
    RAISE NOTICE '╚════════════════════════════════════════════════════╝';
    RAISE NOTICE '';
END $$;