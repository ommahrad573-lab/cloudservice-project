@echo off
chcp 65001 >nul
echo ==========================================
echo    تنظيم هيكل مشروع CLOUDSERVICE_PROJECT
echo    TRIDEX AUTO-ORGANIZER
echo ==========================================
echo.

:: 1. إنشاء المجلدات الضرورية
echo [1/4] جاري إنشاء المجلدات (public, uploads)...
if not exist "public" mkdir public
if not exist "uploads" mkdir uploads

:: 2. نقل ملفات الواجهة الأمامية (Frontend) إلى مجلد public
echo [2/4] نقل ملفات الواجهة (HTML, CSS, JS) إلى مجلد public...
if exist "index.html" move "index.html" "public\"
if exist "script_index.js" move "script_index.js" "public\"
if exist "style_index.css" move "style_index.css" "public\"

:: 3. نقل ملفات التحميل من docs إلى المجلد الرئيسي
echo [3/4] نقل ملفات التحميل والبيانات...
if exist "docs\uploads" (
    xcopy "docs\uploads\*" "uploads\" /E /Y /I
    rd "docs\uploads" /S /Q
)

:: نقل ملف .env إلى الجذر (مهم جداً للأمان والعمل)
if exist "docs\.env" (
    echo نقل ملف .env إلى المجلد الرئيسي للأمان...
    move "docs\.env" "."
)

:: 4. إنشاء ملف .gitignore لحماية المشروع
echo [4/4] إنشاء ملف الحماية .gitignore...
(
    echo # Dependency directories
    echo node_modules/
    echo.
    echo # Environment variables
    echo .env
    echo.
    echo # Uploaded files
    echo uploads/
    echo temp_uploads/
    echo.
    echo # OS files
    echo .DS_Store
    echo Thumbs.db
) > .gitignore

echo.
echo ==========================================
echo    تم الانتهاء! الهيكل الآن احترافي وآمن.
echo    ملاحظة: قم بتحديث روابط الملفات في كود
echo    index.js لتشير إلى مجلد 'public'
echo ==========================================
pause