
// ==========================================
// Configuration
// ==========================================
const API_URL = '/storage';
const TOTAL_STORAGE_GB = 30;
const RECENT_FILES_COUNT = 8;

// ==========================================
// State
// ==========================================
const S = {
    previewTokens: {},
    files: [],
    filteredFiles: [],
    usedBytes: 0,
    currentSection: 'files',
    currentPath: '/',
    pathHistory: ['/'],
    historyIndex: 0,
    selectedFiles: new Set(),
    clipboard: { files: [], action: null },
    uploadQueue: [],
    uploadIndex: 0,
    isUploading: false,
    currentXHR: null,
    uploadState: {},
    contextTarget: null,
    createType: 'folder',
    renameTarget: null,
    renameExtension: '',
    moveTarget: '/',
    currentLang: 'ar',
    uploadLogs: [],
    downloadLogs: [],
    currentTransferTab: 'uploads',
    stats: { totalUploads: 0, totalDownloads: 0, totalDataTransferred: 0, avgSpeed: 0 },
    isLocked: false,
    hasPassword: false,
    userName: 'مستخدم',
    protectedFiles: {},
    pendingFileAction: null,
    currentProtectedFile: null,
    settings: {},
    isLoadingFiles: false,
    lastLoadTime: 0,
    protectionCache: {},
    sortOrder: 'date',
    uploadPersistKey: 'cloudG_uploadState',
    shares: {},
    currentShareFile: null,
    currentSharePermission: 'view',
    filePasswords: {},
    uploadedFileKeys: new Set(),
    // لتتبع كلمات المرور المؤكدة في الجلسة الحالية
    verifiedPasswords: {},
    // قائمة الملفات المحمية المعلقة للتحقق
    pendingProtectedFiles: [],
    // الفهرس الحالي للملف المحمي قيد التحقق
    currentProtectedIndex: 0,
    // الإجراء المعلق بعد التحقق من جميع كلمات المرور
    pendingMultiAction: null
};

// ==========================================
// Translations
// ==========================================
const T = {
    ar: {
        brand: "Cloud G", upload_new: "رفع جديد", up_files: "رفع ملفات", up_folder: "رفع مجلد",
        nav_files: "ملفاتي", nav_star: "المميزة", nav_trash: "سلة المهملات", storage_label: "التخزين",
        settings: "الإعدادات", search: "ابحث في ملفاتك...", welcome: "مرحباً،", drop: "افلت الملفات هنا للرفع",
        my_files: "ملفاتي الخاصة", no_files: "لا توجد ملفات", drop_hint: "اسحب الملفات هنا أو انقر على زر الرفع",
        uploading: "جاري الرفع...", del_confirm: "هل أنت متأكد من الحذف النهائي لـ", cancel: "إلغاء", delete: "حذف",
        upload_success: "تم الرفع بنجاح!", upload_fail: "فشل الرفع", conn_error: "خطأ في الاتصال",
        preview_unavailable: "لا يمكن معاينة هذا الملف", download: "تنزيل", error: "خطأ",
        insufficient_space: "مساحة غير كافية", folder: "مجلد", created: "تم الإنشاء بنجاح",
        renamed: "تم تغيير الاسم", moved: "تم النقل", copied: "تم النسخ", pasted: "تم اللصق",
        no_clipboard: "لا يوجد عناصر للصق", starred: "تم التمييز", unstarred: "تم إزالة التمييز",
        select_files: "اختر الملفات أولاً", home: "الرئيسية", moved_to_trash: "تم نقل الملف إلى سلة المهملات",
        restored: "تم استعادة الملف", permanently_deleted: "تم الحذف النهائي", processing: "جاري المعالجة...",
        move_to_trash_confirm: "هل أنت متأكد من نقل", to_trash: "إلى سلة المهملات؟",
        deleting_files: "جاري حذف الملفات...", deleting_file: "جاري حذف الملف...",
        password_saved: "تم حفظ كلمة المرور", password_mismatch: "كلمات المرور غير متطابقة",
        password_required: "كلمة المرور مطلوبة", password_too_short: "كلمة المرور قصيرة جداً",
        name_saved: "تم حفظ الاسم", wrong_password: "كلمة المرور غير صحيحة",
        protection_enabled: "تم تفعيل الحماية", protection_removed: "تم إزالة الحماية",
        logs_cleared: "تم مسح السجلات", protection_disabled: "تم إيقاف الحماية",
        password_changed: "تم تغيير كلمة المرور", current_password_wrong: "كلمة المرور الحالية غير صحيحة",
        no_password_set: "لا توجد كلمة مرور محفوظة", settings_saved: "تم حفظ الإعدادات",
        confirm_clear_logs: "هل أنت متأكد من مسح كل السجلات?", paused: "متوقف", resumed: "مستآنف",
        upload_in_progress: "يوجد رفع جاري، يرجى الانتظار", folder_structure_detected: "تم اكتشاف هيكل مجلدات",
        cleanup_done: "تم تنظيف التكرارات تلقائياً", cleanup_stats: "تم حذف {count} عنصر مكرر",
        reset_success: "تم إعادة تعيين النظام بنجاح", reset_confirm: "هل أنت متأكد؟ سيتم حذف كل شيء!",
        extension_protected: "الامتداد محمي ولا يمكن تغييره",
        sorted_by_name: "تم الترتيب حسب الاسم", sorted_by_size: "تم الترتيب حسب الحجم",
        sorted_by_date: "تم الترتيب حسب التاريخ", recent_files: "الملفات الحديثة",
        upload_resumed: "تم استئناف الرفع", upload_paused: "تم إيقاف الرفع مؤقتاً",
        share_created: "تم إنشاء رابط المشاركة", share_copied: "تم نسخ الرابط",
        share_revoked: "تم إلغاء المشاركة", share_regenerated: "تم تجديد الرابط",
        link_expired: "الرابط منتهي الصلاحية", reset_password_required: "كلمة المرور مطلوبة لإعادة التعيين",
        file_is_protected: "هذا الملف محمي بكلمة مرور", enter_password_to_proceed: "أدخل كلمة المرور للمتابعة",
        protected_files_selected: "بعض الملفات المحددة محمية بكلمة مرور",
        duplicate_skipped: "تم تخطي الملفات المكررة", duplicates_found: "تم العثور على ملفات مكررة",
        protected_file_count: "ملفات محمية", file_number: "الملف", of: "من",
        verifying_protection: "جاري التحقق من الحماية", all_passwords_verified: "تم التحقق من جميع كلمات المرور"
    },
    en: {
        brand: "Cloud G", upload_new: "Upload New", up_files: "Upload Files", up_folder: "Upload Folder",
        nav_files: "My Files", nav_star: "Starred", nav_trash: "Trash", storage_label: "Storage",
        settings: "Settings", search: "Search your files...", welcome: "Hello,", drop: "Drop files here to upload",
        my_files: "My Files", no_files: "No files here", drop_hint: "Drag & drop files here or click upload",
        uploading: "Uploading...", del_confirm: "Are you sure you want to permanently delete", cancel: "Cancel", delete: "Delete",
        upload_success: "Uploaded successfully!", upload_fail: "Upload failed", conn_error: "Connection error",
        preview_unavailable: "Preview not available", download: "Download", error: "Error",
        insufficient_space: "Insufficient Space", folder: "Folder", created: "Created successfully",
        renamed: "Renamed successfully", moved: "Moved successfully", copied: "Copied", pasted: "Pasted",
        no_clipboard: "Nothing to paste", starred: "Starred", unstarred: "Unstarred",
        select_files: "Select files first", home: "Home", moved_to_trash: "File moved to trash",
        restored: "File restored", permanently_deleted: "Permanently deleted", processing: "Processing...",
        move_to_trash_confirm: "Are you sure you want to move", to_trash: "to trash?",
        deleting_files: "Deleting files...", deleting_file: "Deleting file...",
        password_saved: "Password saved", password_mismatch: "Passwords do not match",
        password_required: "Password is required", password_too_short: "Password is too short",
        name_saved: "Name saved", wrong_password: "Incorrect password",
        protection_enabled: "Protection enabled", protection_removed: "Protection removed",
        logs_cleared: "Logs cleared", protection_disabled: "Protection disabled",
        password_changed: "Password changed", current_password_wrong: "Current password is incorrect",
        no_password_set: "No password saved", settings_saved: "Settings saved",
        confirm_clear_logs: "Are you sure you want to clear all logs?", paused: "Paused", resumed: "Resumed",
        upload_in_progress: "Upload in progress, please wait", folder_structure_detected: "Folder structure detected",
        cleanup_done: "Duplicates cleaned automatically", cleanup_stats: "Deleted {count} duplicate items",
        reset_success: "System reset successfully", reset_confirm: "Are you sure? Everything will be deleted!",
        extension_protected: "Extension is protected and cannot be changed",
        sorted_by_name: "Sorted by name", sorted_by_size: "Sorted by size",
        sorted_by_date: "Sorted by date", recent_files: "Recent Files",
        upload_resumed: "Upload resumed", upload_paused: "Upload paused",
        share_created: "Share link created", share_copied: "Link copied",
        share_revoked: "Share revoked", share_regenerated: "Link regenerated",
        link_expired: "Link expired", reset_password_required: "Password required for reset",
        file_is_protected: "This file is password protected", enter_password_to_proceed: "Enter password to proceed",
        protected_files_selected: "Some selected files are password protected",
        duplicate_skipped: "Duplicate files skipped", duplicates_found: "Duplicate files found",
        protected_file_count: "Protected files", file_number: "File", of: "of",
        verifying_protection: "Verifying protection", all_passwords_verified: "All passwords verified"
    }
};

// ==========================================
// Initialization
// ==========================================
document.addEventListener('DOMContentLoaded', function() {
    initSettings();
    initDarkMode();
    initLanguage();
    loadFiles();
    loadTransferLogs();
    setupDragAndDrop();
    setupKeyboardShortcuts();
    setupClickOutside();
    setupContextMenu();
    setupLockInputs();
    setupUploadListeners();
    checkAndResumeUpload();
    loadShares();
    loadFilePasswords();
    initUploadedFilesTracking();
    initVerifiedPasswords();
});



// ==========================================
// Initialize Verified Passwords Tracking
// ==========================================
function initVerifiedPasswords() {
    S.verifiedPasswords = {};
}

function addVerifiedPassword(fileId, password) {
    S.verifiedPasswords[fileId] = {
        password: password,
        timestamp: Date.now()
    };
}

function isPasswordVerified(fileId) {
    if (!S.verifiedPasswords[fileId]) return false;
    // كلمة المرور مؤكدة لمدة 5 دقائق فقط
    const verified = S.verifiedPasswords[fileId];
    return (Date.now() - verified.timestamp) < 300000; // 5 دقائق
}

function clearVerifiedPasswords() {
    S.verifiedPasswords = {};
}

// ==========================================
// Initialize Uploaded Files Tracking
// ==========================================
function initUploadedFilesTracking() {
    try {
        const saved = sessionStorage.getItem('cloudG_uploadedFiles');
        if (saved) {
            const parsed = JSON.parse(saved);
            S.uploadedFileKeys = new Set(parsed);
        }
    } catch (e) {
        S.uploadedFileKeys = new Set();
    }
}

function saveUploadedFilesTracking() {
    try {
        sessionStorage.setItem('cloudG_uploadedFiles', JSON.stringify([...S.uploadedFileKeys]));
    } catch (e) {}
}

function clearUploadedFilesTracking() {
    S.uploadedFileKeys.clear();
    sessionStorage.removeItem('cloudG_uploadedFiles');
}

// ==========================================
// Settings Functions
// ==========================================
async function initSettings() {
    try {
        const response = await fetch(API_URL + '/settings');
        const data = await response.json();
        if (data.success && data.settings) {
            S.settings = data.settings;
            S.userName = data.settings.user_name || 'مستخدم';
            S.hasPassword = !!data.settings.app_password;
            S.isLocked = data.settings.lock_enabled && !!data.settings.app_password;
            document.getElementById('enableLockToggle').checked = S.isLocked;
            document.getElementById('lockStatusHint').textContent = S.isLocked ? 'الحماية مفعلة' : 'الحماية غير مفعلة';
            document.getElementById('lockSettingsContainer').style.display = 'none';
            document.getElementById('lockEnabledContainer').style.display = S.isLocked ? 'block' : 'none';
            document.getElementById('darkModeToggle').checked = data.settings.theme === 'dark';
            document.getElementById('langSelect').value = data.settings.lang || 'ar';
            if (data.settings.theme === 'dark') document.body.setAttribute('data-theme', 'dark');
            updateWelcomeText();
            if (S.isLocked) showLockScreen();
        }
    } catch (error) {
        console.error('Error loading settings:', error);
        S.userName = 'مستخدم';
        updateWelcomeText();
    }
}

async function saveSettingsToServer(settings) {
    try {
        const response = await fetch(API_URL + '/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(settings)
        });
        const data = await response.json();
        if (!response.ok || !data.success) {
            showToast(data.message || 'حدث خطأ', 'error');
            return false;
        }
        return true;
    } catch (error) {
        showToast('خطأ في الاتصال', 'error');
        return false;
    }
}

// ==========================================
// Security Functions
// ==========================================
function showLockScreen() {
    document.getElementById('lockScreen').classList.add('active');
    setTimeout(() => document.getElementById('lockPasswordInput').focus(), 500);
}

function hideLockScreen() {
    const lockScreen = document.getElementById('lockScreen');
    lockScreen.classList.add('hiding');
    lockScreen.classList.remove('active');
    document.getElementById('lockError').classList.remove('show');
    document.getElementById('lockPasswordInput').value = '';
    setTimeout(() => lockScreen.classList.remove('hiding'), 700);
}

function setupLockInputs() {
    document.getElementById('lockPasswordInput').addEventListener('keypress', e => {
        if (e.key === 'Enter') unlockApp();
    });
    document.getElementById('fileLockPasswordInput').addEventListener('keypress', e => {
        if (e.key === 'Enter') unlockFile();
    });
    document.getElementById('resetPasswordInput').addEventListener('keypress', e => {
        if (e.key === 'Enter') confirmResetWithPassword();
    });
}

async function unlockApp() {
    const input = document.getElementById('lockPasswordInput');
    const password = input.value;
    if (!S.hasPassword) {
        hideLockScreen();
        return;
    }
    try {
        const response = await fetch(API_URL + '/settings');
        const data = await response.json();
        if (data.settings && data.settings.app_password === password) {
            hideLockScreen();
        } else {
            document.getElementById('lockError').classList.add('show');
            input.value = '';
            setTimeout(() => input.focus(), 100);
        }
    } catch (error) {
        hideLockScreen();
    }
}

async function handleLockToggle() {
    const enabled = document.getElementById('enableLockToggle').checked;
    if (enabled) {
        if (!S.hasPassword) {
            document.getElementById('lockSettingsContainer').style.display = 'block';
            document.getElementById('lockEnabledContainer').style.display = 'none';
            document.getElementById('newPasswordInput').focus();
        } else {
            document.getElementById('lockSettingsContainer').style.display = 'none';
            document.getElementById('lockEnabledContainer').style.display = 'block';
        }
    } else {
        if (!S.hasPassword) {
            document.getElementById('lockSettingsContainer').style.display = 'none';
        } else {
            openDisableProtectionModal();
            document.getElementById('enableLockToggle').checked = true;
        }
    }
}

async function setNewPassword() {
    const newPass = document.getElementById('newPasswordInput').value;
    const confirmPass = document.getElementById('confirmPasswordInput').value;
    const t = T[S.currentLang];
    if (!newPass) {
        showToast(t.password_required, 'error');
        return;
    }
    if (newPass.length < 4) {
        showToast(t.password_too_short, 'error');
        return;
    }
    if (newPass !== confirmPass) {
        showToast(t.password_mismatch, 'error');
        return;
    }
    const success = await saveSettingsToServer({ lock_enabled: true, app_password: newPass });
    if (success) {
        S.hasPassword = true;
        S.isLocked = true;
        document.getElementById('lockStatusHint').textContent = 'الحماية مفعلة';
        document.getElementById('lockSettingsContainer').style.display = 'none';
        document.getElementById('lockEnabledContainer').style.display = 'block';
        document.getElementById('enableLockToggle').checked = true;
        showToast(t.protection_enabled, 'success');
    } else {
        showToast(t.error, 'error');
    }
}

function openDisableProtectionModal() {
    document.getElementById('passwordToDisable').value = '';
    document.getElementById('disableProtectionModal').classList.add('active');
}

async function disableProtection() {
    const password = document.getElementById('passwordToDisable').value;
    const t = T[S.currentLang];
    try {
        const response = await fetch(API_URL + '/settings');
        const data = await response.json();
        if (!data.settings.app_password || password !== data.settings.app_password) {
            showToast(t.current_password_wrong, 'error');
            return;
        }
        await saveSettingsToServer({ lock_enabled: false, app_password: null });
        S.hasPassword = false;
        S.isLocked = false;
        closeModal('disableProtectionModal');
        document.getElementById('lockStatusHint').textContent = 'الحماية غير مفعلة';
        document.getElementById('lockSettingsContainer').style.display = 'none';
        document.getElementById('lockEnabledContainer').style.display = 'none';
        document.getElementById('enableLockToggle').checked = false;
        showToast(t.protection_disabled, 'success');
    } catch (error) {
        showToast(t.error, 'error');
    }
}

function openChangePasswordModal() {
    document.getElementById('currentPasswordForChange').value = '';
    document.getElementById('newPasswordForChange').value = '';
    document.getElementById('confirmPasswordForChange').value = '';
    document.getElementById('changePasswordModal').classList.add('active');
}

async function changePassword() {
    const currentPass = document.getElementById('currentPasswordForChange').value;
    const newPass = document.getElementById('newPasswordForChange').value;
    const confirmPass = document.getElementById('confirmPasswordForChange').value;
    const t = T[S.currentLang];
    try {
        const response = await fetch(API_URL + '/settings');
        const data = await response.json();
        if (currentPass !== data.settings.app_password) {
            showToast(t.current_password_wrong, 'error');
            return;
        }
        if (!newPass) {
            showToast(t.password_required, 'error');
            return;
        }
        if (newPass.length < 4) {
            showToast(t.password_too_short, 'error');
            return;
        }
        if (newPass !== confirmPass) {
            showToast(t.password_mismatch, 'error');
            return;
        }
        await saveSettingsToServer({ app_password: newPass });
        closeModal('changePasswordModal');
        showToast(t.password_changed, 'success');
    } catch (error) {
        showToast(t.error, 'error');
    }
}

// ==========================================
// File Protection Functions
// ==========================================
function loadFilePasswords() {
    try {
        const saved = localStorage.getItem('cloudG_filePasswords');
        if (saved) S.filePasswords = JSON.parse(saved);
    } catch (e) {
        S.filePasswords = {};
    }
}

function saveFilePasswords() {
    localStorage.setItem('cloudG_filePasswords', JSON.stringify(S.filePasswords));
}

async function isFileProtected(fileId) {
    if (S.protectionCache.hasOwnProperty(fileId)) return S.protectionCache[fileId];
    return false;
}

async function openFileProtectionModal(id, name) {
    S.currentProtectedFile = { id, name };
    const protected_ = await isFileProtected(id);
    document.getElementById('fileProtectionTitle').textContent = protected_ ? 'إزالة الحماية' : 'حماية الملف';
    document.getElementById('setFilePasswordSection').style.display = protected_ ? 'none' : 'block';
    document.getElementById('removeFilePasswordSection').style.display = protected_ ? 'block' : 'none';
    document.getElementById('fileProtectionBtn').textContent = protected_ ? 'إزالة' : 'حفظ';
    document.getElementById('fileProtectionPassword').value = '';
    document.getElementById('fileProtectionConfirm').value = '';
    document.getElementById('filePasswordToRemove').value = '';
    document.getElementById('fileProtectionModal').classList.add('active');
}

async function saveFileProtection() {
    const t = T[S.currentLang];
    const fileId = S.currentProtectedFile.id;
    const wasProtected = S.protectionCache[fileId] || false;

    if (wasProtected) {
        // ✅ إضافة .trim() لإزالة المسافات
        const password = document.getElementById('filePasswordToRemove').value.trim();
        try {
            const response = await fetch(API_URL + '/unprotect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ file_key: fileId, password })
            });
            const data = await response.json();
            if (data.success) {
                S.protectionCache[fileId] = false;
                delete S.filePasswords[fileId];
                delete S.verifiedPasswords[fileId];
                saveFilePasswords();
                closeModal('fileProtectionModal');
                showToast(t.protection_removed, 'success');
                filterAndRenderFiles();
                renderRecentFiles();
            } else {
                showToast(data.message || t.wrong_password, 'error');
            }
        } catch (error) {
            showToast(t.error, 'error');
        }
    } else {
        // ✅ إضافة .trim() لإزالة المسافات
        const password = document.getElementById('fileProtectionPassword').value.trim();
        const confirm = document.getElementById('fileProtectionConfirm').value.trim();
        
        if (!password) {
            showToast(t.password_required, 'error');
            return;
        }
        if (password.length < 4) {
            showToast(t.password_too_short, 'error');
            return;
        }
        if (password !== confirm) {
            showToast(t.password_mismatch, 'error');
            return;
        }
        try {
            const response = await fetch(API_URL + '/protect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ file_key: fileId, password })
            });
            const data = await response.json();
            if (data.success) {
                S.protectionCache[fileId] = true;
                S.filePasswords[fileId] = password;
                saveFilePasswords();
                closeModal('fileProtectionModal');
                showToast(t.protection_enabled, 'success');
                filterAndRenderFiles();
                renderRecentFiles();
            } else {
                showToast(t.error, 'error');
            }
        } catch (error) {
            showToast(t.error, 'error');
        }
    }
}

// ==========================================
// Password Verification
// ==========================================
async function verifyFilePassword(fileId, password) {
    try {
        // تغيير المسار من /verify-password إلى /get-preview-token
        const response = await fetch(API_URL + '/get-preview-token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ file_key: fileId, password })
        });
        const data = await response.json();
        
        if (response.ok && data.success) {
            return { 
                valid: true, 
                token: data.token || null 
            };
        } else {
            return { valid: false, token: null, message: data.message };
        }
    } catch (error) {
        console.error('Verify error:', error);
        return { valid: false, token: null };
    }
}

// ==========================================
// Single File Protection Check
// ==========================================
async function checkProtectionAndProceed(fileId, fileName, action, callback) {
    const isProtected = S.protectionCache[fileId] || false;
    
    if (!isProtected) {
        callback();
        return;
    }
    
    // التحقق مما إذا كانت كلمة المرور مؤكدة مؤخراً
    if (isPasswordVerified(fileId)) {
        callback();
        return;
    }
    
    S.currentProtectedFile = { id: fileId, name: fileName };
    S.pendingFileAction = callback;
    
    document.getElementById('protectedFileName').textContent = fileName;
    document.getElementById('fileLockPasswordInput').value = '';
    document.getElementById('fileLockError').classList.remove('show');
    document.getElementById('fileLockScreen').classList.add('active');
    setTimeout(() => document.getElementById('fileLockPasswordInput').focus(), 500);
}

// ==========================================
// Multi-File Protection Check (الإصلاح الرئيسي)
// ==========================================
async function checkMultiProtectionAndProceed(fileIds, action, callback) {
    const t = T[S.currentLang];
    
    // جمع الملفات المحمية التي لم يتم التحقق منها
    const protectedToVerify = [];
    
    for (const fileId of fileIds) {
        const isProtected = S.protectionCache[fileId] || false;
        if (isProtected && !isPasswordVerified(fileId)) {
            const file = S.files.find(f => (f.minio_key || f.id || f.file_name) === fileId);
            protectedToVerify.push({
                id: fileId,
                name: file ? (file.file_name || file.name) : fileId
            });
        }
    }
    
    // إذا لا توجد ملفات محمية غير موكدة، نفذ الإجراء مباشرة
    if (protectedToVerify.length === 0) {
        callback();
        return;
    }
    
    // حفظ البيانات للتحقق التسلسلي
    S.pendingProtectedFiles = protectedToVerify;
    S.currentProtectedIndex = 0;
    S.pendingMultiAction = { action, callback };
    
    // إظهار الملف الأول للتحقق
    showNextProtectedFile();
}

function showNextProtectedFile() {
    const t = T[S.currentLang];
    
    if (S.currentProtectedIndex >= S.pendingProtectedFiles.length) {
        // تم التحقق من جميع كلمات المرور
        const action = S.pendingMultiAction.action;
        const callback = S.pendingMultiAction.callback;
        
        // مسح البيانات المؤقتة
        S.pendingProtectedFiles = [];
        S.currentProtectedIndex = 0;
        S.pendingMultiAction = null;
        
        showToast(t.all_passwords_verified, 'success');
        
        // تنفيذ الإجراء
        callback();
        return;
    }
    
    const currentFile = S.pendingProtectedFiles[S.currentProtectedIndex];
    const t2 = T[S.currentLang];
    
    // تحديث عنوان النافذة
    document.getElementById('protectedFileName').textContent = 
        `${t2.file_number} ${S.currentProtectedIndex + 1} ${t2.of} ${S.pendingProtectedFiles.length}: ${currentFile.name}`;
    
    document.getElementById('fileLockPasswordInput').value = '';
    document.getElementById('fileLockError').classList.remove('show');
    document.getElementById('fileLockScreen').classList.add('active');
    setTimeout(() => document.getElementById('fileLockPasswordInput').focus(), 500);
}

async function unlockFile() {
    // ✅ إضافة .trim()
    const password = document.getElementById('fileLockPasswordInput').value.trim();
    const t = T[S.currentLang];
    
    if (!password) {
        document.getElementById('fileLockError').textContent = t.password_required;
        document.getElementById('fileLockError').classList.add('show');
        return;
    }

    // حالة التحقق من ملفات متعددة
    if (S.pendingProtectedFiles.length > 0) {
        const currentFile = S.pendingProtectedFiles[S.currentProtectedIndex];
        
        try {
            const result = await verifyFilePassword(currentFile.id, password);
            
            if (result.valid) {
                addVerifiedPassword(currentFile.id, password);
                
                if (result.token) {
                    S.previewTokens[currentFile.id] = result.token;
                }

                document.getElementById('fileLockScreen').classList.remove('active');
                document.getElementById('fileLockError').classList.remove('show');
                
                S.currentProtectedIndex++;
                
                setTimeout(() => {
                    showNextProtectedFile();
                }, 300);
            } else {
                document.getElementById('fileLockError').textContent = t.wrong_password;
                document.getElementById('fileLockError').classList.add('show');
                document.getElementById('fileLockPasswordInput').value = '';
                setTimeout(() => document.getElementById('fileLockPasswordInput').focus(), 100);
            }
        } catch (error) {
            console.error(error);
            document.getElementById('fileLockError').textContent = t.error;
            document.getElementById('fileLockError').classList.add('show');
        }
    } else {
        // حالة التحقق من ملف واحد
        const fileId = S.currentProtectedFile.id;
        
        try {
            const result = await verifyFilePassword(fileId, password);
            
            if (result.valid) {
                addVerifiedPassword(fileId, password);
                
                if (result.token) {
                    S.previewTokens[fileId] = result.token;
                }

                document.getElementById('fileLockScreen').classList.remove('active');
                document.getElementById('fileLockError').classList.remove('show');
                
                if (S.pendingFileAction) {
                    S.pendingFileAction();
                    S.pendingFileAction = null;
                }
            } else {
                document.getElementById('fileLockError').textContent = t.wrong_password;
                document.getElementById('fileLockError').classList.add('show');
                document.getElementById('fileLockPasswordInput').value = '';
                setTimeout(() => document.getElementById('fileLockPasswordInput').focus(), 100);
            }
        } catch (error) {
            console.error(error);
            document.getElementById('fileLockError').textContent = t.error;
            document.getElementById('fileLockError').classList.add('show');
        }
    }
}

function cancelFileUnlock() {
    document.getElementById('fileLockScreen').classList.remove('active');
    
    // مسح جميع البيانات المعلقة
    S.currentProtectedFile = null;
    S.pendingFileAction = null;
    S.pendingProtectedFiles = [];
    S.currentProtectedIndex = 0;
    S.pendingMultiAction = null;
}

// ==========================================
// Reset Protection Functions
// ==========================================
function openResetConfirmModal() {
    if (S.hasPassword && S.isLocked) {
        closeModal('settingsModal');
        document.getElementById('resetPasswordInput').value = '';
        document.getElementById('resetLockError').classList.remove('show');
        document.getElementById('resetLockScreen').classList.add('active');
        setTimeout(() => document.getElementById('resetPasswordInput').focus(), 500);
    } else {
        document.getElementById('resetConfirmModal').classList.add('active');
    }
}

function cancelReset() {
    document.getElementById('resetLockScreen').classList.remove('active');
}

async function confirmResetWithPassword() {
    const password = document.getElementById('resetPasswordInput').value;
    const t = T[S.currentLang];
    
    try {
        const response = await fetch(API_URL + '/settings');
        const data = await response.json();
        if (password !== data.settings.app_password) {
            document.getElementById('resetLockError').classList.add('show');
            document.getElementById('resetPasswordInput').value = '';
            return;
        }
        document.getElementById('resetLockScreen').classList.remove('active');
        document.getElementById('resetConfirmModal').classList.add('active');
    } catch (error) {
        showToast(t.error, 'error');
    }
}

// ==========================================
// Share Functions
// ==========================================
function loadShares() {
    try {
        const saved = localStorage.getItem('cloudG_shares');
        if (saved) S.shares = JSON.parse(saved);
    } catch (e) {
        S.shares = {};
    }
}

function saveShares() {
    localStorage.setItem('cloudG_shares', JSON.stringify(S.shares));
}

function openShareModal(fileId, fileName, fileType) {
    S.currentShareFile = { id: fileId, name: fileName, type: fileType };
    S.currentSharePermission = 'view';
    
    const iconClass = getIconClass(fileType);
    document.getElementById('shareFileIcon').innerHTML = `<i class="fas ${iconClass}"></i>`;
    document.getElementById('shareFileIcon').className = `file-icon-wrapper type-${fileType}`;
    document.getElementById('shareFileName').textContent = fileName;
    
    document.querySelectorAll('.share-option').forEach(opt => opt.classList.remove('selected'));
    document.querySelector('.share-option[data-permission="view"]').classList.add('selected');
    
    const existingShare = S.shares[fileId];
    if (existingShare) {
        document.getElementById('shareLinkContainer').style.display = 'block';
        document.getElementById('shareLinkInput').value = existingShare.link;
        document.getElementById('shareLinkExpiry').textContent = 'صالح حتى: ' + formatDate(existingShare.expires);
        S.currentSharePermission = existingShare.permission;
        selectSharePermission(existingShare.permission);
        document.getElementById('createShareBtn').textContent = 'تحديث الرابط';
    } else {
        document.getElementById('shareLinkContainer').style.display = 'none';
        document.getElementById('createShareBtn').innerHTML = '<i class="fas fa-share"></i> إنشاء رابط';
    }
    
    renderActiveShares(fileId);
    
    document.getElementById('shareModal').classList.add('active');
}

function selectSharePermission(permission) {
    S.currentSharePermission = permission;
    document.querySelectorAll('.share-option').forEach(opt => {
        opt.classList.toggle('selected', opt.dataset.permission === permission);
    });
}

function createShareLink() {
    const t = T[S.currentLang];
    const fileId = S.currentShareFile.id;
    
    const shareId = generateShareId();
    const baseUrl = window.location.origin;
    const shareLink = `${baseUrl}/share/${shareId}`;
    
    const expires = new Date();
    expires.setDate(expires.getDate() + 7);
    
    S.shares[fileId] = {
        id: shareId,
        link: shareLink,
        permission: S.currentSharePermission,
        created: new Date().toISOString(),
        expires: expires.toISOString()
    };
    
    saveShares();
    
    document.getElementById('shareLinkContainer').style.display = 'block';
    document.getElementById('shareLinkInput').value = shareLink;
    document.getElementById('shareLinkExpiry').textContent = 'صالح حتى: ' + formatDate(expires);
    document.getElementById('createShareBtn').innerHTML = '<i class="fas fa-refresh"></i> تجديد';
    
    showToast(t.share_created, 'success');
    renderActiveShares(fileId);
}

function copyShareLink() {
    const t = T[S.currentLang];
    const linkInput = document.getElementById('shareLinkInput');
    linkInput.select();
    document.execCommand('copy');
    showToast(t.share_copied, 'success');
}

function regenerateShareLink() {
    const t = T[S.currentLang];
    createShareLink();
    showToast(t.share_regenerated, 'success');
}

function revokeShareLink() {
    const t = T[S.currentLang];
    const fileId = S.currentShareFile.id;
    
    delete S.shares[fileId];
    saveShares();
    
    document.getElementById('shareLinkContainer').style.display = 'none';
    document.getElementById('createShareBtn').innerHTML = '<i class="fas fa-share"></i> إنشاء رابط';
    
    showToast(t.share_revoked, 'success');
    renderActiveShares(fileId);
}

function renderActiveShares(fileId) {
    const container = document.getElementById('activeSharesContainer');
    const list = document.getElementById('activeSharesList');
    
    const shares = Object.entries(S.shares).filter(([id, share]) => id === fileId);
    
    if (shares.length === 0) {
        list.style.display = 'none';
        return;
    }
    
    list.style.display = 'block';
    container.innerHTML = shares.map(([id, share]) => `
        <div class="active-share-item">
            <div class="active-share-info">
                <span class="active-share-permission ${share.permission}">${getPermissionText(share.permission)}</span>
                <span class="active-share-date">ينتهي: ${formatDate(share.expires)}</span>
            </div>
            <button class="active-share-delete" onclick="deleteShare('${id}')">
                <i class="fas fa-times"></i>
            </button>
        </div>
    `).join('');
}

function deleteShare(fileId) {
    delete S.shares[fileId];
    saveShares();
    renderActiveShares(fileId);
    if (S.currentShareFile && S.currentShareFile.id === fileId) {
        document.getElementById('shareLinkContainer').style.display = 'none';
        document.getElementById('createShareBtn').innerHTML = '<i class="fas fa-share"></i> إنشاء رابط';
    }
}

function generateShareId() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < 12; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

function getPermissionText(permission) {
    const texts = {
        view: 'عرض',
        edit: 'تحرير',
        full: 'كامل'
    };
    return texts[permission] || permission;
}

function formatDate(date) {
    const d = new Date(date);
    return d.toLocaleDateString('ar-SA', { year: 'numeric', month: 'short', day: 'numeric' });
}

// ==========================================
// Dark Mode & Language
// ==========================================
function initDarkMode() {}

async function toggleDarkMode() {
    const isDark = document.getElementById('darkModeToggle').checked;
    document.body.setAttribute('data-theme', isDark ? 'dark' : null);
    await saveSettingsToServer({ theme: isDark ? 'dark' : 'light' });
}

function initLanguage() {
    S.currentLang = S.settings.lang || localStorage.getItem('cloudLang') || 'ar';
    applyLanguage();
    document.getElementById('langSelect').value = S.currentLang;
}

function applyLanguage() {
    const t = T[S.currentLang];
    document.documentElement.lang = S.currentLang;
    document.documentElement.dir = S.currentLang === 'ar' ? 'rtl' : 'ltr';
    const m = {
        'brand-text': t.brand,
        'upload-new-text': t.upload_new,
        'up-files-text': t.up_files,
        'up-folder-text': t.up_folder,
        'nav-files-text': t.nav_files,
        'nav-star-text': t.nav_star,
        'nav-trash-text': t.nav_trash,
        'storage-label': t.storage_label,
        'settings-text': t.settings,
        'drop-text': t.drop,
        'my-files-text': t.my_files,
        'no-files-text': t.no_files,
        'drop-hint-text': t.drop_hint,
        'uploading-text': t.uploading,
        'modal-settings-title': t.settings
    };
    for (const id in m) {
        const el = document.getElementById(id);
        if (el) {
            if (el.tagName === 'INPUT') el.placeholder = m[id];
            else el.textContent = m[id];
        }
    }
    document.getElementById('searchInput').placeholder = t.search;
    updateWelcomeText();
}

async function changeLanguage(l) {
    S.currentLang = l;
    localStorage.setItem('cloudLang', l);
    await saveSettingsToServer({ lang: l });
    applyLanguage();
    updateBreadcrumb();
}

// ==========================================
// UI Helpers
// ==========================================
function updateWelcomeText() {
    document.getElementById('welcome-text').textContent = T[S.currentLang].welcome + ' ' + S.userName;
    document.getElementById('userAvatar').textContent = S.userName.charAt(0).toUpperCase();
}

function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('mobileMenuBtn').classList.toggle('active');
}

function toggleUploadMenu() {
    document.getElementById('uploadMenu').classList.toggle('show');
}

function setupClickOutside() {
    document.addEventListener('click', e => {
        if (!e.target.closest('.upload-group')) document.getElementById('uploadMenu').classList.remove('show');
        if (window.innerWidth <= 1024) {
            const s = document.getElementById('sidebar'),
                b = document.getElementById('mobileMenuBtn');
            if (!e.target.closest('.sidebar') && !e.target.closest('.mobile-menu-btn') && s.classList.contains('open')) {
                s.classList.remove('open');
                b.classList.remove('active');
            }
        }
    });
}

function openSettings() {
    closeModal('createModal');
    document.getElementById('settingsModal').classList.add('active');
}

function closeModal(id) {
    document.getElementById(id).classList.remove('active');
}

function setView(viewType) {
    document.querySelectorAll('.view-controls .view-btn').forEach(b => b.classList.remove('active'));
    event.target.closest('.view-btn').classList.add('active');
    document.getElementById('fileContainer').className = viewType === 'list' ? 'file-list' : 'file-grid';
}

function showToast(m, type = 'default') {
    const c = document.getElementById('toast-container');
    const t = document.createElement('div');
    t.className = 'toast ' + type;
    t.textContent = m;
    c.appendChild(t);
    setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => {
        t.classList.remove('show');
        setTimeout(() => t.remove(), 400);
    }, 3500);
}

// ==========================================
// File Loading
// ==========================================
async function loadFiles() {
    if (S.isLoadingFiles) return;
    S.isLoadingFiles = true;
    S.lastLoadTime = Date.now();

    try {
        const response = await fetch(API_URL + '/my-files');
        if (!response.ok) throw new Error('Failed');
        const data = await response.json();

        let protectedKeys = [];
        try {
            const protResponse = await fetch(API_URL + '/protected-files');
            const protData = await protResponse.json();
            if (protData.success && protData.protectedKeys) protectedKeys = protData.protectedKeys;
        } catch (e) {
            console.warn('Could not load protected list');
        }

        S.protectionCache = {};
        protectedKeys.forEach(key => S.protectionCache[key] = true);

        S.files = data.files || [];
        S.usedBytes = (data.usage && data.usage.usedBytes) || calcSize(S.files.filter(f => !f.deleted));

        updateStorage();
        filterAndRenderFiles();
    } catch (error) {
        console.error('Load Error:', error);
        S.files = [];
        filterAndRenderFiles();
    } finally {
        S.isLoadingFiles = false;
    }
}

function calcSize(files) {
    return files.reduce((a, f) => a + (f.file_size_bytes || 0), 0);
}

function updateStorage() {
    const total = TOTAL_STORAGE_GB * 1024 * 1024 * 1024;
    const percent = Math.min(100, Math.max(0, (S.usedBytes / total) * 100));
    document.getElementById('storageFill').style.width = percent + '%';
    document.getElementById('storageText').textContent = formatBytes(S.usedBytes) + ' / ' + TOTAL_STORAGE_GB + ' GB';
}

// ==========================================
// Sorting Functions
// ==========================================
function sortFiles(files, order) {
    const sorted = [...files];
    switch (order) {
        case 'name':
            sorted.sort((a, b) => (a.file_name || a.name).localeCompare(b.file_name || b.name));
            break;
        case 'size':
            sorted.sort((a, b) => (b.file_size_bytes || 0) - (a.file_size_bytes || 0));
            break;
        case 'date':
        default:
            sorted.sort((a, b) => new Date(b.upload_date || b.modified || 0) - new Date(a.upload_date || a.modified || 0));
            break;
    }
    return sorted;
}

function setSortOrder(order) {
    S.sortOrder = order;
    const t = T[S.currentLang];
    const messages = {
        name: t.sorted_by_name,
        size: t.sorted_by_size,
        date: t.sorted_by_date
    };
    showToast(messages[order] || 'تم الترتيب', 'success');
    filterAndRenderFiles();
    updateSortMenuHighlight(order);
}

function updateSortMenuHighlight(order) {
    document.querySelectorAll('#sortSubmenu .ctx-item').forEach(item => {
        item.classList.remove('sort-active');
    });
    const activeItem = document.querySelector(`#sortSubmenu .ctx-item[data-action="sort${order.charAt(0).toUpperCase() + order.slice(1)}"]`);
    if (activeItem) {
        activeItem.classList.add('sort-active');
    }
}

// ==========================================
// Recent Files Functions
// ==========================================
function getRecentFiles(count = RECENT_FILES_COUNT) {
    const allFiles = S.files.filter(f => !f.deleted);
    const sorted = sortFiles(allFiles, 'date');
    return sorted.slice(0, count);
}

function renderRecentFiles() {
    const container = document.getElementById('recentFilesGrid');
    const recentFiles = getRecentFiles(RECENT_FILES_COUNT);
    
    if (recentFiles.length === 0) {
        container.innerHTML = '<div class="logs-empty" style="grid-column:1/-1"><i class="fas fa-clock-rotate-left" style="font-size:40px"></i><h3>لا توجد ملفات حديثة</h3></div>';
        return;
    }

    container.innerHTML = recentFiles.map(file => {
        const fileType = getFileType(file.file_name || file.name);
        const fileId = file.minio_key || file.id || file.file_name || file.name;
        const isProtected = S.protectionCache[fileId] || false;
        const sizeStr = file.type === 'folder' || fileType === 'folder' ? T[S.currentLang].folder : formatBytes(file.file_size_bytes || 0);
        
        return `
            <div class="recent-file-card ${isProtected ? 'locked' : ''}" 
                 onclick="handleRecentFileClick('${fileId}', '${escapeHtml(file.file_name || file.name)}', '${fileType}', ${isProtected})">
                <div class="recent-file-icon"><i class="fas ${getIconClass(fileType)}"></i></div>
                <div class="recent-file-name" title="${escapeHtml(file.file_name || file.name)}">${escapeHtml(file.file_name || file.name)}</div>
                <div class="recent-file-meta">${sizeStr}</div>
            </div>
        `;
    }).join('');
}

function handleRecentFileClick(fileId, fileName, fileType, isProtected) {
    const file = S.files.find(f => (f.minio_key || f.id || f.file_name) === fileId);
    if (!file) return;
    
    if (fileType === 'folder') {
        checkProtectionAndProceed(fileId, fileName, 'open', () => openFolder(file));
    } else {
        checkProtectionAndProceed(fileId, fileName, 'preview', () => openPreview(file));
    }
}

// ==========================================
// File Rendering
// ==========================================
function filterAndRenderFiles() {
    let filtered = [];
    if (S.currentSection === 'starred') filtered = S.files.filter(f => f.starred && !f.deleted);
    else if (S.currentSection === 'trash') {
    // تصفية الملفات المحذوفة مع مراعاة المسار الحالي (لإصلاح مشكلة ظهور المحتويات بجانب المجلد)
    filtered = S.files.filter(f => f.deleted && (f.path || '/') === S.currentPath);
}
    else if (S.currentSection === 'transfer') {
        renderTransferSection();
        return;
    } else filtered = S.files.filter(f => !f.deleted && (f.path || '/') === S.currentPath);
    
    filtered = sortFiles(filtered, S.sortOrder);
    
    S.filteredFiles = filtered;
    renderFiles(filtered);
    updateSelectionUI();
    updateSortMenuHighlight(S.sortOrder);
}

function renderFiles(files) {
    const container = document.getElementById('fileContainer');
    const emptyState = document.getElementById('emptyState');
    const t = T[S.currentLang];
    const isTrash = S.currentSection === 'trash';

    document.getElementById('restoreSelectedBtn').style.display = isTrash ? 'flex' : 'none';
    document.getElementById('deleteSelectedBtn').innerHTML = isTrash ? '<i class="fas fa-trash-alt"></i>' : '<i class="fas fa-trash"></i>';

    if (!files || files.length === 0) {
        container.innerHTML = '';
        emptyState.style.display = 'block';
        return;
    }
    emptyState.style.display = 'none';

    let html = '';
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const fileType = getFileType(file.file_name || file.name);
        const fileId = file.minio_key || file.id || file.file_name || file.name;
        const isSelected = S.selectedFiles.has(fileId);
        const fileSize = file.file_size_bytes || 0;
        const isProtected = S.protectionCache[fileId] || false;

        let actionsHtml = '';
        if (isTrash) {
            actionsHtml = `<div class="file-actions-overlay" onclick="event.stopPropagation()">
                <div class="action-icon action-restore" onclick="restoreFile('${fileId}')" title="استعادة"><i class="fas fa-undo"></i></div>
                <div class="action-icon action-perm-delete" onclick="handleProtectedAction('${fileId}', '${escapeHtml(file.file_name || file.name)}', 'permanentDelete')" title="حذف نهائي"><i class="fas fa-trash-alt"></i></div>
            </div>`;
        } else {
            actionsHtml = `<div class="file-actions-overlay" onclick="event.stopPropagation()">
                <div class="action-icon action-star ${file.starred ? 'starred' : ''}" onclick="toggleStar('${fileId}')" title="تمييز"><i class="fas fa-star"></i></div>
                <div class="action-icon action-download" onclick="handleProtectedAction('${fileId}', '${escapeHtml(file.file_name || file.name)}', 'download')" title="${t.download}"><i class="fas fa-download"></i></div>
                <div class="action-icon action-share" onclick="handleProtectedAction('${fileId}', '${escapeHtml(file.file_name || file.name)}', 'share', '${fileType}')" title="مشاركة"><i class="fas fa-share-nodes"></i></div>
                </div>`;
        }
        //  <div class="action-icon action-lock ${isProtected ? 'starred' : ''}" onclick="event.stopPropagation();openFileProtectionModal('${fileId}','${escapeHtml(file.file_name || file.name)}')" title="${isProtected ? 'إزالة الحماية' : 'حماية'}"><i class="fas ${isProtected ? 'fa-unlock' : 'fa-lock'}"></i></div>
        //         <div class="action-icon action-delete" onclick="handleProtectedAction('${fileId}', '${escapeHtml(file.file_name || file.name)}', 'delete')" title="حذف"><i class="fas fa-trash"></i></div>
           
        const folderLabel = (file.type === 'folder' || fileType === 'folder') ? t.folder : formatBytes(fileSize);
        html += `<div class="file-card type-${fileType}${isSelected ? ' selected' : ''}${isProtected ? ' locked' : ''}" 
            data-id="${fileId}" data-name="${escapeHtml(file.file_name || file.name)}" data-type="${fileType}" 
            onclick="handleFileClick(event, '${fileId}')" 
            ondblclick="handleFileDblClick(event, '${fileId}', '${escapeHtml(file.file_name || file.name)}', '${fileType}', ${isProtected})">
            <div class="file-checkbox ${isSelected ? 'checked' : ''}" onclick="event.stopPropagation();toggleSelect('${fileId}')">${isSelected ? '<i class="fas fa-check"></i>' : ''}</div>
            ${actionsHtml}
            <div class="file-icon-wrapper"><i class="fas ${getIconClass(fileType)}"></i></div>
            <div class="file-info">
                <div class="file-name" title="${escapeHtml(file.file_name || file.name)}">${escapeHtml(file.file_name || file.name)}</div>
                <div class="file-meta">${folderLabel}</div>
            </div>
        </div>`;
    }
    container.innerHTML = html;
}

// ==========================================
// Protected Actions Handler
// ==========================================
function handleProtectedAction(fileId, fileName, action, extraParam) {
    const isProtected = S.protectionCache[fileId] || false;
    
    const performAction = () => {
        let url = API_URL + '/download/' + encodeURIComponent(fileId);
        
        switch(action) {
            case 'delete':
                confirmMoveToTrash(fileId, true);
                break;
            case 'permanentDelete':
                confirmPermanentDelete([fileId], [fileName], true);
                break;
            case 'download':
                // إضافة التوكن للرابط قبل التنزيل
                if (S.previewTokens[fileId]) {
                    url += '?token=' + S.previewTokens[fileId];
                }
                window.location.href = url;
                break;
            case 'share':
                const file = S.files.find(f => (f.minio_key || f.id || f.file_name) === fileId);
                if (file) {
                    openShareModal(fileId, file.file_name || file.name, extraParam);
                }
                break;
            case 'rename':
                openRenameModal({ id: fileId, name: fileName }, true);
                break;
            case 'move':
                openMoveModal([fileId], true);
                break;
            case 'copy':
                S.clipboard = { files: [fileId], action: 'copy' };
                showToast(T[S.currentLang].copied, 'success');
                break;
            case 'cut':
                S.clipboard = { files: [fileId], action: 'move' };
                showToast('تم القص', 'success');
                break;
            case 'preview':
                const fileForPreview = S.files.find(f => (f.minio_key || f.id || f.file_name) === fileId);
                if (fileForPreview) openPreview(fileForPreview);
                break;
        }
    };
    
    if (isProtected) {
        checkProtectionAndProceed(fileId, fileName, action, performAction);
    } else {
        performAction();
    }
}

function handleFileClick(event, fileId) {
    if (!event.target.closest('.file-actions-overlay') && !event.target.closest('.file-checkbox')) toggleSelect(fileId);
}

function handleFileDblClick(event, fileId, fileName, fileType, isProtected) {
    if (event.target.closest('.file-actions-overlay')) return;
    const file = S.files.find(f => (f.minio_key || f.id || f.file_name) === fileId);
    if (!file) return;
    if (fileType === 'folder') {
        checkProtectionAndProceed(fileId, fileName, 'open', () => openFolder(file));
    } else {
        checkProtectionAndProceed(fileId, fileName, 'preview', () => openPreview(file));
    }
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

const searchDebounce = debounce(async function(q) {
    if (!q) {
        filterAndRenderFiles();
        return;
    }
    const baseFiles = S.currentSection === 'trash' ? S.files.filter(f => f.deleted) : S.files.filter(f => !f.deleted);
    renderFiles(baseFiles.filter(f => (f.file_name || f.name).toLowerCase().includes(q.toLowerCase())));
}, 300);

function handleSearch(q) {
    searchDebounce(q);
}

// ==========================================
// Selection
// ==========================================
function toggleSelect(id) {
    if (S.selectedFiles.has(id)) S.selectedFiles.delete(id);
    else S.selectedFiles.add(id);
    updateSelectionUI();
    const card = document.querySelector(`.file-card[data-id="${id}"]`);
    if (card) {
        const checkbox = card.querySelector('.file-checkbox');
        if (S.selectedFiles.has(id)) {
            card.classList.add('selected');
            checkbox.classList.add('checked');
            checkbox.innerHTML = '<i class="fas fa-check"></i>';
        } else {
            card.classList.remove('selected');
            checkbox.classList.remove('checked');
            checkbox.innerHTML = '';
        }
    }
}

function toggleSelectAll() {
    if (S.selectedFiles.size === S.filteredFiles.length) S.selectedFiles.clear();
    else {
        S.selectedFiles.clear();
        S.filteredFiles.forEach(f => S.selectedFiles.add(f.minio_key || f.id || f.file_name));
    }
    updateSelectionUI();
    filterAndRenderFiles();
}

function updateSelectionUI() {
    const a = document.getElementById('selectionActions');
    const c = S.selectedFiles.size;
    if (c > 0) {
        a.classList.add('show');
        a.classList.remove('hide');
        document.getElementById('selectedCount').textContent = c;
    } else a.classList.remove('show');
}

function clearSelection() {
    S.selectedFiles.clear();
    updateSelectionUI();
    filterAndRenderFiles();
}

// ==========================================
// Navigation
// ==========================================
function switchSection(section) {
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.querySelector(`.nav-item[data-section="${section}"]`).classList.add('active');
    S.currentSection = section;
    clearSelection();
    document.getElementById('filesSection').style.display = section === 'transfer' ? 'none' : 'block';
    document.getElementById('transferSection').style.display = section === 'transfer' ? 'block' : 'none';
    if (section === 'transfer') renderTransferSection();
    else filterAndRenderFiles();
    updateBreadcrumb();
    if (window.innerWidth <= 1024) {
        document.getElementById('sidebar').classList.remove('open');
        document.getElementById('mobileMenuBtn').classList.remove('active');
    }
}

function openFolder(file) {
    const name = file.file_name || file.name;
    // بناء المسار الجديد
    S.currentPath = S.currentPath === '/' ? '/' + name : S.currentPath + '/' + name;
    
    // تحديث التاريخ والمسار
    S.pathHistory = S.pathHistory.slice(0, S.historyIndex + 1);
    S.pathHistory.push(S.currentPath);
    S.historyIndex = S.pathHistory.length - 1;
    
    // تحديث العرض
    updateBreadcrumb(); // هذا سيظهر مسار سلة المهملات بشكل صحيح
    updateNavBtns();
    clearSelection();
    filterAndRenderFiles();
}

function goBack() {
    if (S.historyIndex > 0) {
        S.historyIndex--;
        S.currentPath = S.pathHistory[S.historyIndex];
        updateBreadcrumb();
        updateNavBtns();
        clearSelection();
        filterAndRenderFiles();
    }
}

function goForward() {
    if (S.historyIndex < S.pathHistory.length - 1) {
        S.historyIndex++;
        S.currentPath = S.pathHistory[S.historyIndex];
        updateBreadcrumb();
        updateNavBtns();
        clearSelection();
        filterAndRenderFiles();
    }
}

function updateNavBtns() {
    document.getElementById('backBtn').disabled = S.historyIndex <= 0;
    document.getElementById('forwardBtn').disabled = S.historyIndex >= S.pathHistory.length - 1;
}

function updateBreadcrumb() {
    const t = T[S.currentLang];
    if (S.currentSection === 'transfer') {
        document.getElementById('breadcrumb').innerHTML = `<span class="breadcrumb-item"><i class="fas fa-home"></i></span><span class="breadcrumb-sep"><i class="fas fa-chevron-left"></i></span><span class="breadcrumb-item active">الرفع والتنزيل</span>`;
        return;
    }
    const parts = S.currentPath.split('/').filter(x => x);
    let html = `<span class="breadcrumb-item${parts.length === 0 ? ' active' : ''}" onclick="navigateTo('/')"><i class="fas fa-home"></i> ${t.home}</span>`;
    parts.forEach((part, i) => {
        const path = '/' + parts.slice(0, i + 1).join('/');
        html += `<span class="breadcrumb-sep"><i class="fas fa-chevron-left"></i></span><span class="breadcrumb-item${i === parts.length - 1 ? ' active' : ''}" onclick="navigateTo('${path}')">${part}</span>`;
    });
    document.getElementById('breadcrumb').innerHTML = html;
}

function navigateTo(path) {
    S.currentPath = path;
    S.pathHistory = S.pathHistory.slice(0, S.historyIndex + 1);
    S.pathHistory.push(path);
    S.historyIndex = S.pathHistory.length - 1;
    updateBreadcrumb();
    updateNavBtns();
    clearSelection();
    filterAndRenderFiles();
}

// ==========================================
// Transfer Section
// ==========================================
async function loadTransferLogs() {
    try {
        const response = await fetch(API_URL + '/logs');
        const data = await response.json();
        if (data.success) {
            S.uploadLogs = data.logs.filter(l => l.operation === 'upload');
            S.downloadLogs = data.logs.filter(l => l.operation === 'download');
            S.stats.totalUploads = data.stats.totalUploads;
            S.stats.totalDownloads = data.stats.totalDownloads;
            S.stats.totalDataTransferred = data.stats.totalData;
        }
    } catch (error) {}
}

function renderTransferSection() {
    updateStats();
    renderRecentFiles();
    renderUploadLogs();
    renderDownloadLogs();
    updateTransferBadge();
}

function switchTransferTab(tab) {
    S.currentTransferTab = tab;
    document.querySelectorAll('.transfer-tab').forEach(x => x.classList.remove('active'));
    document.querySelector(`.transfer-tab[data-tab="${tab}"]`).classList.add('active');
    document.getElementById('uploadsHistoryTab').style.display = tab === 'uploads' ? 'block' : 'none';
    document.getElementById('downloadsHistoryTab').style.display = tab === 'downloads' ? 'block' : 'none';
}

function updateStats() {
    document.getElementById('totalUploads').textContent = S.stats.totalUploads;
    document.getElementById('totalDownloads').textContent = S.stats.totalDownloads;
    document.getElementById('totalDataTransferred').textContent = formatBytes(S.stats.totalDataTransferred);
    document.getElementById('avgSpeed').textContent = formatBytes(S.stats.avgSpeed) + '/s';
}

function updateTransferBadge() {
    const count = S.uploadQueue.length - S.uploadIndex;
    const badge = document.getElementById('transferBadge');
    if (count > 0) {
        badge.style.display = 'inline';
        badge.textContent = count;
    } else badge.style.display = 'none';
}

function renderUploadLogs(filter = 'all') {
    const container = document.getElementById('uploadLogsBody');
    let logs = S.uploadLogs;
    if (filter !== 'all') logs = logs.filter(x => x.status === filter);
    if (!logs.length) {
        container.innerHTML = '<div class="logs-empty"><i class="fas fa-cloud-arrow-up"></i><h3>لا توجد عمليات رفع</h3></div>';
        return;
    }
    container.innerHTML = logs.map(l => `<div class="log-item">
        <div class="log-icon upload"><i class="fas fa-upload"></i></div>
        <div class="log-info"><div class="log-name">${escapeHtml(l.file_name)}</div>
        <div class="log-meta"><span><i class="fas fa-database"></i> ${formatBytes(l.file_size)}</span></div></div>
        <span class="log-status ${l.status}">${getStatusText(l.status)}</span>
    </div>`).join('');
}

function renderDownloadLogs(filter = 'all') {
    const container = document.getElementById('downloadLogsBody');
    let logs = S.downloadLogs;
    if (filter !== 'all') logs = logs.filter(x => x.status === filter);
    if (!logs.length) {
        container.innerHTML = '<div class="logs-empty"><i class="fas fa-cloud-arrow-down"></i><h3>لا توجد عمليات تنزيل</h3></div>';
        return;
    }
    container.innerHTML = logs.map(l => `<div class="log-item">
        <div class="log-icon download"><i class="fas fa-download"></i></div>
        <div class="log-info"><div class="log-name">${escapeHtml(l.file_name)}</div>
        <div class="log-meta"><span><i class="fas fa-database"></i> ${formatBytes(l.file_size)}</span></div></div>
        <span class="log-status ${l.status}">${getStatusText(l.status)}</span>
    </div>`).join('');
}

async function filterLogs(status, type) {
    const parent = event.target.closest('.logs-filter');
    parent.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    event.target.classList.add('active');
    if (type === 'upload') renderUploadLogs(status);
    else renderDownloadLogs(status);
}

async function clearAllUploadLogs() {
    if (confirm(T[S.currentLang].confirm_clear_logs)) {
        try {
            await fetch(API_URL + '/logs?type=upload', { method: 'DELETE' });
            S.uploadLogs = [];
            renderUploadLogs();
            updateTransferBadge();
        } catch (error) {}
    }
}

async function clearAllDownloadLogs() {
    if (confirm(T[S.currentLang].confirm_clear_logs)) {
        try {
            await fetch(API_URL + '/logs?type=download', { method: 'DELETE' });
            S.downloadLogs = [];
            renderDownloadLogs();
        } catch (error) {}
    }
}

function getStatusText(s) {
    return { completed: 'مكتمل', failed: 'فشل', pending: 'قيد الانتظار', cancelled: 'ملغي' }[s] || s;
}

// ==========================================
// Context Menu
// ==========================================
function setupContextMenu() {
    document.getElementById('fileContainer').addEventListener('contextmenu', async e => {
        e.preventDefault();
        const card = e.target.closest('.file-card');
        if (card) {
            S.contextTarget = {
                id: card.dataset.id,
                name: card.dataset.name,
                type: card.dataset.type
            };
            const isProtected = S.protectionCache[S.contextTarget.id] || false;
            document.querySelector('[data-action="protect"]').style.display = isProtected ? 'none' : 'flex';
            document.querySelector('[data-action="unprotect"]').style.display = isProtected ? 'flex' : 'none';
            if (S.currentSection === 'trash') showContextMenu(e.clientX, e.clientY, 'trashFileContextMenu');
            else showContextMenu(e.clientX, e.clientY, 'fileContextMenu');
        } else showContextMenu(e.clientX, e.clientY, 'blankContextMenu');
    });
    
    document.getElementById('fileContextMenu').addEventListener('click', e => {
        const item = e.target.closest('.ctx-item');
        if (item) handleFileContextAction(item.dataset.action);
    });
    
    document.getElementById('trashFileContextMenu').addEventListener('click', e => {
        const item = e.target.closest('.ctx-item');
        if (item) handleTrashFileContextAction(item.dataset.action);
    });
    
    document.getElementById('blankContextMenu').addEventListener('click', e => {
        const item = e.target.closest('.ctx-item');
        if (item && item.dataset.action) handleBlankContextAction(item.dataset.action);
    });
    
    document.addEventListener('click', hideContextMenus);
}

function showContextMenu(x, y, id) {
    hideContextMenus();
    const menu = document.getElementById(id);
    menu.classList.add('show');
    const pasteItem = document.getElementById('pasteContextItem');
    if (pasteItem) pasteItem.classList.toggle('disabled', S.clipboard.files.length === 0);
    if (x + menu.offsetWidth > window.innerWidth) x = window.innerWidth - menu.offsetWidth - 10;
    if (y + menu.offsetHeight > window.innerHeight) y = window.innerHeight - menu.offsetHeight - 10;
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
}

function hideContextMenus() {
    document.querySelectorAll('.context-menu').forEach(m => m.classList.remove('show'));
}

async function handleFileContextAction(action) {
    const t = T[S.currentLang];
    const target = S.contextTarget;
    if (!target) return;
    const fileId = target.id;
    const fileName = target.name;
    const isProtected = S.protectionCache[fileId] || false;
    
    switch (action) {
        case 'open':
        case 'preview':
            const file = S.files.find(x => (x.minio_key || x.id || x.file_name) === fileId);
            if (file) {
                if (target.type === 'folder') {
                    checkProtectionAndProceed(fileId, fileName, 'open', () => openFolder(file));
                } else {
                    checkProtectionAndProceed(fileId, fileName, 'preview', () => openPreview(file));
                }
            }
            break;
        case 'download':
            handleProtectedAction(fileId, fileName, 'download');
            break;
        case 'share':
            handleProtectedAction(fileId, fileName, 'share', target.type);
            break;
        case 'star':
            toggleStar(fileId);
            break;
        case 'rename':
            handleProtectedAction(fileId, fileName, 'rename');
            break;
        
        // === الإصلاح الأمني: طلب كلمة المرور للنسخ والقص ===
        case 'copy':
            handleProtectedAction(fileId, fileName, 'copy');
            break;
        case 'cut':
            handleProtectedAction(fileId, fileName, 'cut');
            break;
            
        case 'move':
            handleProtectedAction(fileId, fileName, 'move');
            break;
        case 'protect':
        case 'unprotect':
            openFileProtectionModal(fileId, fileName);
            break;
        case 'details':
            showFileDetails(fileId);
            break;
        case 'delete':
            handleProtectedAction(fileId, fileName, 'delete');
            break;
    }
    hideContextMenus();
}

function handleTrashFileContextAction(action) {
    const target = S.contextTarget;
    if (!target) return;
    if (action === 'restore') restoreFile(target.id);
    else if (action === 'permanentDelete') handleProtectedAction(target.id, target.name, 'permanentDelete');
    hideContextMenus();
}

function handleBlankContextAction(action) {
    switch (action) {
        case 'createFolder': createItem('folder'); break;
        case 'createFile': createItem('text'); break;
        case 'paste': pasteFiles(); break;
        case 'refresh': loadFiles(); showToast('تم التحديث', 'success'); break;
        case 'sortName': setSortOrder('name'); break;
        case 'sortSize': setSortOrder('size'); break;
        case 'sortDate': setSortOrder('date'); break;
    }
    hideContextMenus();
}

// ==========================================
// File Actions
// ==========================================
async function toggleStar(id) {
    const t = T[S.currentLang];
    try {
        const r = await fetch(API_URL + '/star/toggle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key: id })
        });
        const d = await r.json();
        if (d.success) {
            const file = S.files.find(x => (x.minio_key || x.id || x.file_name) === id);
            if (file) file.starred = d.starred;
            showToast(d.starred ? t.starred : t.unstarred, 'success');
            filterAndRenderFiles();
            renderRecentFiles();
        }
    } catch (e) {
        showToast(t.error, 'error');
    }
}

function openPreview(file) {
    const t = T[S.currentLang];
    const id = file.minio_key || file.file_name;
    let url = API_URL + '/download/' + encodeURIComponent(id);
    
    // === الإصلاح: إضافة الرمز للرابط إذا كان الملف محمياً وقد تم التحقق منه ===
    if (S.previewTokens[id]) {
        url += '?token=' + S.previewTokens[id];
    }

    const fileType = getFileType(file.file_name || file.name);
    document.getElementById('previewFileName').textContent = file.file_name || file.name;
    const body = document.getElementById('previewBody');
    body.innerHTML = '';
    
    if (fileType === 'image') 
        body.innerHTML = `<img src="${url}" style="max-width:100%;max-height:70vh;display:block;margin:auto">`;
    else if (fileType === 'video') 
        body.innerHTML = `<video controls style="width:100%;max-height:70vh;background:#000;margin:auto"><source src="${url}"></video>`;
    else if (fileType === 'audio') 
        body.innerHTML = `<div style="padding:50px;text-align:center"><i class="fas fa-music" style="font-size:60px;color:var(--primary);margin-bottom:24px"></i><h3>${escapeHtml(file.file_name || file.name)}</h3><audio controls src="${url}" style="width:100%;max-width:400px"></audio></div>`;
    else if (fileType === 'pdf') 
        body.innerHTML = `<iframe src="${url}" style="width:100%;height:70vh;border:none"></iframe>`;
    else 
        body.innerHTML = `<div style="padding:50px;text-align:center"><i class="fas fa-file" style="font-size:60px;opacity:.2;margin-bottom:24px"></i><h3>${t.preview_unavailable}</h3><a href="${url}" download class="btn btn-primary" style="display:inline-block;margin-top:24px;text-decoration:none"><i class="fas fa-download"></i> ${t.download}</a></div>`;
        
    document.getElementById('previewModal').classList.add('active');
}

async function showFileDetails(id) {
    const file = S.files.find(x => (x.minio_key || x.id || x.file_name) === id);
    if (!file) return;
    const fileType = getFileType(file.file_name || file.name);
    const icon = document.getElementById('detailIcon');
    const isProtected = S.protectionCache[id] || false;
    icon.className = 'file-icon-wrapper type-' + fileType;
    icon.innerHTML = `<i class="fas ${getIconClass(fileType)}"></i>`;
    document.getElementById('detailName').textContent = file.file_name || file.name;
    document.getElementById('detailRows').innerHTML = `
        <div class="detail-row"><span class="detail-label">النوع</span><span class="detail-value">${fileType === 'folder' ? 'مجلد' : fileType.toUpperCase()}</span></div>
        <div class="detail-row"><span class="detail-label">الحجم</span><span class="detail-value">${formatBytes(file.file_size_bytes || 0)}</span></div>
        <div class="detail-row"><span class="detail-label">المسار</span><span class="detail-value">${file.path || '/'}</span></div>
        <div class="detail-row"><span class="detail-label">تاريخ الرفع</span><span class="detail-value">${file.upload_date || '--'}</span></div>
        <div class="detail-row"><span class="detail-label">مميز</span><span class="detail-value">${file.starred ? 'نعم' : 'لا'}</span></div>
        <div class="detail-row"><span class="detail-label">محمي</span><span class="detail-value">${isProtected ? 'نعم' : 'لا'}</span></div>`;
    document.getElementById('detailsModal').classList.add('active');
}

// ==========================================
// Trash Operations (مُصلحة)
// ==========================================
function confirmMoveToTrash(id, skipProtection = false) {
    const t = T[S.currentLang];
    const file = S.files.find(x => (x.minio_key || x.id || x.file_name) === id);
    if (!file) return;
    
    const doMoveToTrash = () => {
        document.getElementById('trashConfirmMessage').textContent = t.move_to_trash_confirm + ' "' + (file.file_name || file.name) + '" ' + t.to_trash;
        document.getElementById('confirmTrashModal').classList.add('active');
        document.getElementById('confirmTrashBtn').onclick = () => {
            closeModal('confirmTrashModal');
            moveToTrash([id]);
        };
    };
    
    if (!skipProtection) {
        handleProtectedAction(id, file.file_name || file.name, 'delete');
    } else {
        doMoveToTrash();
    }
}

async function moveToTrash(ids) {
    const t = T[S.currentLang];
    showDeleteLoading(t.deleting_file, ids.length + ' ملف');
    
    // === إضافة هامة: مسح تتبع الملفات المرفوعة سابقاً للسماح بإعادة رفعها ===
    clearUploadedFilesTracking(); 
    
    try {
        await fetch(API_URL + '/trash/move', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keys: ids })
        });
        hideDeleteLoading();
        ids.forEach(id => {
            const file = S.files.find(x => (x.minio_key || x.id || x.file_name) === id);
            if (file) {
                file.deleted = true;
                file.deletedAt = Date.now();
            }
        });
        
        // لا ننقص المساحة هنا (كما اتفقنا سابقاً)
        showToast(t.moved_to_trash, 'success');
        updateStorage();
        clearSelection();
        loadFiles();
    } catch (e) {
        hideDeleteLoading();
        showToast(t.error, 'error');
    }
}

async function restoreFile(id) {
    const t = T[S.currentLang];
    try {
        await fetch(API_URL + '/trash/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keys: [id] })
        });
        const file = S.files.find(x => (x.minio_key || x.id || x.file_name) === id);
        if (file) {
            file.deleted = false;
            delete file.deletedAt;
        }
        
        // تعديل هام: المساحة لا تتغير عند الاستعادة
        // S.usedBytes = calcSize(S.files.filter(f => !f.deleted)); <-- احذف هذا السطر إن وجد
        
        showToast(t.restored, 'success');
        updateStorage();
        loadFiles();
    } catch (e) {
        showToast(t.error, 'error');
    }
}

async function restoreSelected() {
    const t = T[S.currentLang];
    const keys = Array.from(S.selectedFiles);
    try {
        await fetch(API_URL + '/trash/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keys: keys })
        });
        keys.forEach(id => {
            const file = S.files.find(x => (x.minio_key || x.id || x.file_name) === id);
            if (file) {
                file.deleted = false;
                delete file.deletedAt;
            }
        });
        S.usedBytes = calcSize(S.files.filter(f => !f.deleted));
        showToast(t.restored, 'success');
        clearSelection();
        updateStorage();
        loadFiles();
    } catch (e) {
        showToast(t.error, 'error');
    }
}

function confirmPermanentDelete(ids, names, skipProtection = false) {
    const t = T[S.currentLang];
    
    const doDelete = () => {
        document.getElementById('permanentDeleteMessage').textContent = ids.length === 1 ? t.del_confirm + ' "' + names[0] + '"؟' : t.del_confirm + ' ' + ids.length + ' ملفات؟';
        document.getElementById('confirmPermanentDeleteModal').classList.add('active');
        document.getElementById('confirmPermanentDeleteBtn').onclick = () => {
            permanentDelete(ids);
            closeModal('confirmPermanentDeleteModal');
        };
    };
    
    if (!skipProtection) {
        handleProtectedAction(ids[0], names[0], 'permanentDelete');
    } else {
        doDelete();
    }
}

async function permanentDelete(ids) {
    const t = T[S.currentLang];
    showDeleteLoading(t.deleting_files, ids.length + ' ملفات');
    
    // إصلاح: مسح ذاكرة الملفات المرفوعة للسماح بإعادة رفعها مرة أخرى
    clearUploadedFilesTracking(); 
    
    try {
        await fetch(API_URL + '/delete/permanent', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keys: ids })
        });
        hideDeleteLoading();
        ids.forEach(id => {
            const index = S.files.findIndex(x => (x.minio_key || x.id || x.file_name) === id);
            if (index !== -1) S.files.splice(index, 1);
            delete S.protectionCache[id];
            delete S.shares[id];
            delete S.filePasswords[id];
            delete S.verifiedPasswords[id];
            S.uploadedFileKeys.delete(id);
        });
        saveShares();
        saveFilePasswords();
        // لا حاجة لاستدعاء saveUploadedFilesTracking هنا لأننا مسحناها بالكامل
        
        showToast(t.permanently_deleted, 'success');
        clearSelection();
        loadFiles();
    } catch (e) {
        hideDeleteLoading();
        showToast(t.error, 'error');
    }
}

function showDeleteLoading(text, sub) {
    document.getElementById('deleteLoadingText').textContent = text;
    document.getElementById('deleteLoadingSub').textContent = sub;
    document.getElementById('deleteLoadingOverlay').classList.add('active');
}

function hideDeleteLoading() {
    document.getElementById('deleteLoadingOverlay').classList.remove('active');
}

// ==========================================
// Delete Selected (مُصلحة)
// ==========================================
function deleteSelected() {
    const t = T[S.currentLang];
    if (S.selectedFiles.size === 0) return;
    
    // جمع جميع الملفات المحمية من المحدد
    const protectedFiles = [];
    S.selectedFiles.forEach(id => {
        if (S.protectionCache[id]) {
            const file = S.files.find(x => (x.minio_key || x.id || x.file_name) === id);
            protectedFiles.push({ id, name: file ? (file.file_name || file.name) : id });
        }
    });
    
    if (protectedFiles.length > 0) {
        // استخدام النظام الجديد للتحقق من جميع كلمات المرور
        const allSelectedIds = Array.from(S.selectedFiles);
        
        checkMultiProtectionAndProceed(allSelectedIds, 'delete', () => {
            performDeleteSelected();
        });
    } else {
        performDeleteSelected();
    }
}

function performDeleteSelected() {
    const t = T[S.currentLang];
    const ids = Array.from(S.selectedFiles);
    const names = ids.map(id => {
        const f = S.files.find(x => (x.minio_key || x.id || x.file_name) === id);
        return f ? (f.file_name || f.name) : id;
    });
    if (S.currentSection === 'trash') confirmPermanentDelete(ids, names, true);
    else {
        document.getElementById('trashConfirmMessage').textContent = t.move_to_trash_confirm + ' ' + ids.length + ' ملفات ' + t.to_trash;
        document.getElementById('confirmTrashModal').classList.add('active');
        document.getElementById('confirmTrashBtn').onclick = () => {
            closeModal('confirmTrashModal');
            moveToTrash(ids);
        };
    }
}

// ==========================================
// Create Items
// ==========================================
function openCreateModal() {
    document.getElementById('uploadMenu').classList.remove('show');
    document.getElementById('createModal').classList.add('active');
}

function createItem(type) {
    S.createType = type;
    closeModal('createModal');
    const titles = { folder: 'إنشاء مجلد جديد', text: 'إنشاء ملف نصي', doc: 'إنشاء مستند', sheet: 'إنشاء جدول' };
    document.getElementById('newItemTitle').textContent = titles[type] || 'إنشاء جديد';
    document.getElementById('newItemLabel').textContent = type === 'folder' ? 'اسم المجلد' : 'اسم الملف';
    document.getElementById('newItemInput').value = '';
    document.getElementById('newItemInput').placeholder = type === 'folder' ? 'أدخل اسم المجلد...' : 'أدخل اسم الملف...';
    document.getElementById('newItemModal').classList.add('active');
    setTimeout(() => document.getElementById('newItemInput').focus(), 100);
}

async function confirmCreateItem() {
    const name = document.getElementById('newItemInput').value.trim();
    const t = T[S.currentLang];
    if (!name) {
        showToast('الرجاء إدخال اسم', 'warning');
        return;
    }
    let finalName = name;
    if (S.createType === 'text' && !name.endsWith('.txt')) finalName += '.txt';
    if (S.createType === 'doc' && !name.endsWith('.docx')) finalName += '.docx';
    if (S.createType === 'sheet' && !name.endsWith('.xlsx')) finalName += '.xlsx';
    try {
        const endpoint = S.createType === 'folder' ? '/create/folder' : '/create/file';
        const response = await fetch(API_URL + endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: finalName, type: S.createType, path: S.currentPath })
        });
        const data = await response.json();
        if (data.success) {
            showToast(t.created, 'success');
            closeModal('newItemModal');
            loadFiles();
        } else showToast(data.message || t.error, 'error');
    } catch (e) {
        showToast(t.error, 'error');
    }
}

// ==========================================
// Rename
// ==========================================
function openRenameModal(file, skipProtection = false) {
    const fileId = file.id;
    const fileName = file.name;
    
    const doOpenRename = () => {
        S.renameTarget = file;
        const fullName = fileName;
        const lastDotIndex = fullName.lastIndexOf('.');
        const isFolder = file.type === 'folder';
        
        if (!isFolder && lastDotIndex > 0) {
            S.renameExtension = fullName.substring(lastDotIndex);
            const nameWithoutExt = fullName.substring(0, lastDotIndex);
            document.getElementById('renameInput').value = nameWithoutExt;
            document.getElementById('extensionHint').style.display = 'flex';
            document.getElementById('extensionBadge').textContent = S.renameExtension;
        } else {
            S.renameExtension = '';
            document.getElementById('renameInput').value = fullName;
            document.getElementById('extensionHint').style.display = 'none';
        }
        
        document.getElementById('renameModal').classList.add('active');
        setTimeout(() => document.getElementById('renameInput').focus(), 100);
    };
    
    if (!skipProtection) {
        handleProtectedAction(fileId, fileName, 'rename');
    } else {
        doOpenRename();
    }
}

async function confirmRename() {
    if (!S.renameTarget) return;
    const newName = document.getElementById('renameInput').value.trim();
    const t = T[S.currentLang];
    
    if (!newName) {
        showToast('الرجاء إدخال اسم', 'warning');
        return;
    }
    
    const finalName = S.renameExtension ? newName + S.renameExtension : newName;
    
    try {
        const response = await fetch(API_URL + '/rename', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key: S.renameTarget.id, newName: finalName })
        });
        const data = await response.json();
        if (data.success) {
            showToast(t.renamed, 'success');
            closeModal('renameModal');
            loadFiles();
            renderRecentFiles();
        } else showToast(data.message || t.error, 'error');
    } catch (e) {
        showToast(t.error, 'error');
    }
}

// ==========================================
// Move
// ==========================================
function openMoveModal(ids, skipProtection = false) {
    const fileIds = ids || Array.from(S.selectedFiles);
    if (fileIds.length === 0) return;
    
    const firstFileId = fileIds[0];
    const isProtected = S.protectionCache[firstFileId] || false;
    
    const doOpenMove = () => {
        S.moveTarget = S.currentPath;
        S.clipboard.files = fileIds;
        const folders = S.files.filter(f => (getFileType(f.file_name || f.name) === 'folder' || f.type === 'folder') && !f.deleted);
        const t = T[S.currentLang];
        let html = `<div class="folder-item selected" data-move-path="/"><i class="fas fa-home"></i><span>${t.home}</span></div>`;
        folders.forEach(f => {
            const folderPath = f.path || '/';
            html += `<div class="folder-item" data-move-path="${folderPath === '/' ? '/' + f.file_name : folderPath + '/' + f.file_name}"><i class="fas fa-folder"></i><span>${f.file_name || f.name}</span></div>`;
        });
        document.getElementById('moveFolderTree').innerHTML = html;
        document.querySelectorAll('#moveFolderTree .folder-item').forEach(item => {
            item.addEventListener('click', () => {
                document.querySelectorAll('#moveFolderTree .folder-item').forEach(x => x.classList.remove('selected'));
                item.classList.add('selected');
                S.moveTarget = item.dataset.movePath;
            });
        });
        document.getElementById('moveModal').classList.add('active');
    };
    
    if (!skipProtection && isProtected) {
        const file = S.files.find(x => (x.minio_key || x.id || x.file_name) === firstFileId);
        handleProtectedAction(firstFileId, file ? (file.file_name || file.name) : firstFileId, 'move');
    } else {
        doOpenMove();
    }
}

function openMoveModalForSelected() {
    if (S.selectedFiles.size === 0) {
        showToast(T[S.currentLang].select_files, 'warning');
        return;
    }
    openMoveModal(Array.from(S.selectedFiles));
}

async function confirmMove() {
    const t = T[S.currentLang];
    const keys = S.clipboard.files;
    if (keys.length === 0) return;
    try {
        const response = await fetch(API_URL + '/move', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keys: keys, destination: S.moveTarget })
        });
        const data = await response.json();
        if (data.success) {
            showToast(t.moved, 'success');
            closeModal('moveModal');
            S.clipboard = { files: [], action: null };
            clearSelection();
            loadFiles();
        } else showToast(data.message || t.error, 'error');
    } catch (e) {
        showToast(t.error, 'error');
    }
}

// ==========================================
// Paste
// ==========================================
async function pasteFiles() {
    const t = T[S.currentLang];
    if (S.clipboard.files.length === 0) {
        showToast(t.no_clipboard, 'warning');
        return;
    }
    try {
        if (S.clipboard.action === 'copy') {
            for (const key of S.clipboard.files) {
                await fetch(API_URL + '/copy', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ key: key, destination: S.currentPath })
                });
            }
        } else {
            await fetch(API_URL + '/move', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ keys: S.clipboard.files, destination: S.currentPath })
            });
        }
        showToast(t.pasted, 'success');
        if (S.clipboard.action === 'move') S.clipboard = { files: [], action: null };
        loadFiles();
    } catch (e) {
        showToast(t.error, 'error');
    }
}

// ==========================================
// Download Selected (مُصلحة)
// ==========================================
function downloadSelected() {
    if (S.selectedFiles.size === 0) return;
    
    const protectedFiles = [];
    S.selectedFiles.forEach(id => {
        if (S.protectionCache[id]) {
            const file = S.files.find(x => (x.minio_key || x.id || x.file_name) === id);
            protectedFiles.push({ id, name: file ? (file.file_name || file.name) : id });
        }
    });
    
    if (protectedFiles.length > 0) {
        const allSelectedIds = Array.from(S.selectedFiles);
        
        checkMultiProtectionAndProceed(allSelectedIds, 'download', () => {
            performDownloadSelected();
        });
    } else {
        performDownloadSelected();
    }
}

function performDownloadSelected() {
    let completed = 0;
    const delay = 100; // Small delay between downloads
    
    S.selectedFiles.forEach(id => {
        const file = S.files.find(x => (x.minio_key || x.id || x.file_name) === id);
        if (!file) return;

        const fileId = file.minio_key || file.id || file.file_name;
        const fileName = file.file_name || file.name;
        
        // Build URL
        let url = API_URL + '/download/' + encodeURIComponent(fileId);
        
        // === FIX: Append token if it exists ===
        if (S.previewTokens[fileId]) {
            url += '?token=' + S.previewTokens[fileId];
        }
        
        // Download
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        
        // Cleanup after short delay
        setTimeout(() => {
            if (document.body.contains(a)) {
                document.body.removeChild(a);
            }
            completed++;
            if (completed === S.selectedFiles.size) {
                showToast(`تم تنزيل ${completed} ملفات`, 'success');
            }
        }, delay);
    });
}

// ==========================================
// Upload with Duplicate Prevention
// ==========================================
const uploadingFiles = new Set();

function triggerUpload(type) {
    document.getElementById('uploadMenu').classList.remove('show');
    const inputEl = document.getElementById(type === 'file' ? 'fileInput' : 'folderInput');
    inputEl.value = '';
    inputEl.click();
}

function setupUploadListeners() {
    document.getElementById('fileInput').addEventListener('change', e => {
        if (e.target.files.length) startUpload(e.target.files, false);
    });
    document.getElementById('folderInput').addEventListener('change', e => {
        if (e.target.files.length) startUpload(e.target.files, true);
    });
}

function checkAndResumeUpload() {
    const savedState = localStorage.getItem(S.uploadPersistKey);
    if (savedState) {
        try {
            const state = JSON.parse(savedState);
            if (state && state.timestamp && Date.now() - state.timestamp < 86400000) {
                showToast(T[S.currentLang].upload_resumed, 'success');
            }
        } catch (e) {
            console.warn('Could not restore upload state');
        }
    }
}

function saveUploadState() {
    const state = {
        path: S.currentPath,
        timestamp: Date.now()
    };
    localStorage.setItem(S.uploadPersistKey, JSON.stringify(state));
}

function clearUploadState() {
    localStorage.removeItem(S.uploadPersistKey);
}

function generateFileKey(file, isFolder) {
    if (isFolder && file.webkitRelativePath) {
        return `${S.currentPath}/${file.webkitRelativePath}-${file.size}-${file.lastModified}`;
    }
    return `${S.currentPath}/${file.name}-${file.size}-${file.lastModified}`;
}

function isFileAlreadyUploaded(fileKey) {
    if (uploadingFiles.has(fileKey)) return true;
    if (S.uploadedFileKeys.has(fileKey)) return true;
    return false;
}

function startUpload(files, isFolder) {
    const t = T[S.currentLang];

    if (S.isUploading) {
        showToast(t.upload_in_progress, 'warning');
        return;
    }

    const filesArray = Array.from(files);
    const uniqueFiles = [];
    const skippedFiles = [];
    let duplicateCount = 0;

    filesArray.forEach(file => {
        const fileKey = generateFileKey(file, isFolder);
        
        // === تعديل هام: منطق ويندوز ===
        // نتحقق فقط إذا كان الملف موجوداً في قائمة الانتظار الحالية (ضمن نفس عملية الرفع)
        // أزلنا الشرط القديم الذي كان يفحص uploadedFileKeys (الذاكرة)
        // الآن السيرفر هو من يقرر: إذا كان الملف في المهملات يقبل الاسم، وإذا كان موجوداً يغيره تلقائياً
        if (uploadingFiles.has(fileKey)) {
            skippedFiles.push(file.name || (file.webkitRelativePath || 'ملف غير معروف'));
            duplicateCount++;
        } else {
            uploadingFiles.add(fileKey);
            uniqueFiles.push(file);
        }
    });

    // رسالة التنبيه تظهر فقط إذا حاول المستخدم إضافة نفس الملف مرتين في نفس اللحظة
    if (duplicateCount > 0) {
        console.log(`Skipped ${duplicateCount} files already in queue`);
        showToast(`تم تخطي ${duplicateCount} ملف مكرر في قائمة الانتظار الحالية`, 'warning');
    }

    if (uniqueFiles.length === 0) {
        if (duplicateCount > 0) {
            showToast('الملفات موجودة بالفعل في قائمة الانتظار', 'warning');
        } else {
            showToast('لا توجد ملفات للرفع', 'warning');
        }
        return;
    }

    const totalSize = uniqueFiles.reduce((s, f) => s + f.size, 0);
    const freeSpace = (TOTAL_STORAGE_GB * 1024 * 1024 * 1024) - S.usedBytes;

    if (totalSize > freeSpace) {
        showToast(t.insufficient_space, 'error');
        uniqueFiles.forEach(file => {
            const fileKey = generateFileKey(file, isFolder);
            uploadingFiles.delete(fileKey);
        });
        return;
    }

    S.uploadQueue = uniqueFiles;
    S.uploadIndex = 0;
    S.isUploading = true;
    S.uploadState = {};
    
    saveUploadState();
    
    S.uploadQueue.forEach((f, i) => {
        const fileKey = generateFileKey(f, isFolder);
        S.uploadState[i] = {
            paused: false,
            cancelled: false,
            progress: 0,
            processing: false,
            fileKey: fileKey
        };
    });

    document.getElementById('uploadManager').classList.add('active');
    renderUploadQueue(isFolder);
    processUpload(isFolder);
}

function renderUploadQueue(isFolder) {
    const t = T[S.currentLang];
    const list = document.getElementById('umQueueList');
    
    // لا نعيد الرسم إذا كانت القائمة موجودة مسبقاً، فقط نحدث البيانات الأولى
    // هذا يحسن الأداء بشكل هائل عند بدء رفع عدد كبير من الملفات
    if (list.children.length === S.uploadQueue.length) return;

    list.innerHTML = S.uploadQueue.map((f, i) => {
        const st = S.uploadState[i] || {};
        const completed = i < S.uploadIndex;
        const current = i === S.uploadIndex;
        const paused = st.paused;
        const cancelled = st.cancelled;
        const processing = st.processing;
        const progress = completed ? 100 : (current ? st.progress : 0);
        let statusClass = '';
        if (cancelled) statusClass = 'error';
        else if (completed) statusClass = 'completed';
        else if (processing) statusClass = 'processing';
        else if (current) statusClass = 'uploading';

        const displayName = isFolder && f.webkitRelativePath ? f.webkitRelativePath : f.name;

        return `<div class="um-queue-item ${statusClass}" id="um-item-${i}">
            <div class="um-queue-icon">
                <i class="fas ${processing ? 'fa-spinner fa-spin' : (isFolder ? 'fa-folder' : getIconClass(getFileType(f.name)))}"></i>
            </div>
            <div class="um-queue-info">
                <div class="um-queue-name">${escapeHtml(displayName)}</div>
                <div class="um-queue-size">${formatBytes(f.size)}</div>
                ${processing ? `<div class="um-queue-status">${t.processing}</div>` : ''}
                <div class="um-queue-progress"><div class="um-queue-progress-fill" id="um-progress-${i}" style="width: ${progress}%"></div></div>
            </div>
            <div class="um-queue-controls" id="um-ctrls-${i}">
                ${current && !cancelled && !processing ? `
                    <button class="um-ctrl-btn ${paused ? 'resume' : 'pause'}" onclick="togglePauseUpload(${i})">
                        <i class="fas ${paused ? 'fa-play' : 'fa-pause'}"></i>
                    </button>
                    <button class="um-ctrl-btn cancel" onclick="cancelSingleUpload(${i})">
                        <i class="fas fa-times"></i>
                    </button>
                ` : ''}
                ${i > S.uploadIndex && !cancelled ? `
                    <button class="um-ctrl-btn cancel" onclick="cancelSingleUpload(${i})">
                        <i class="fas fa-times"></i>
                    </button>
                ` : ''}
            </div>
        </div>`;
    }).join('');
    
    document.getElementById('umQueueBadge').textContent = S.uploadIndex + ' / ' + S.uploadQueue.length;
    updateTransferBadge();
}

function togglePauseUpload(i) {
    if (S.uploadState[i]) {
        S.uploadState[i].paused = !S.uploadState[i].paused;
        const t = T[S.currentLang];
        if (S.uploadState[i].paused) {
            if (S.currentXHR) S.currentXHR.abort();
            showToast(t.upload_paused, 'warning');
        } else {
            showToast(t.upload_resumed, 'success');
            processUpload(S.uploadQueue.some(f => f.webkitRelativePath));
        }
        renderUploadQueue(S.uploadQueue.some(f => f.webkitRelativePath));
    }
}

function cancelSingleUpload(i) {
    if (S.uploadState[i]) {
        S.uploadState[i].cancelled = true;
        
        if (S.uploadState[i].fileKey) {
            uploadingFiles.delete(S.uploadState[i].fileKey);
        }
        
        if (i === S.uploadIndex && S.currentXHR) S.currentXHR.abort();
        S.uploadIndex++;
        renderUploadQueue(S.uploadQueue.some(f => f.webkitRelativePath));
        if (S.uploadIndex < S.uploadQueue.length) processUpload(S.uploadQueue.some(f => f.webkitRelativePath));
        else finishUpload();
    }
}

function processUpload(isFolder) {
    if (S.uploadIndex >= S.uploadQueue.length) {
        finishUpload();
        return;
    }
    if (S.uploadState[S.uploadIndex] && S.uploadState[S.uploadIndex].cancelled) {
        S.uploadIndex++;
        processUpload(isFolder);
        return;
    }
    if (S.uploadState[S.uploadIndex] && S.uploadState[S.uploadIndex].paused) return;
    
    // تأكد من تحديث حالة العنصر الحالي إلى uploading
    const currentItem = document.getElementById(`um-item-${S.uploadIndex}`);
    if (currentItem) currentItem.classList.add('uploading');

    uploadFile(S.uploadQueue[S.uploadIndex], S.uploadIndex, isFolder);
}

function uploadFile(file, i, isFolder) {
    const formData = new FormData();
    const rp = (isFolder && file.webkitRelativePath) ? file.webkitRelativePath : file.name;

    formData.append('file', file, rp);
    formData.append('relativePath', rp);
    formData.append('path', S.currentPath);

    S.currentXHR = new XMLHttpRequest();
    S.currentXHR.open('POST', API_URL + '/upload', true);
    const startTime = Date.now();
    const currentFileKey = S.uploadState[i].fileKey;

    S.currentXHR.upload.onprogress = function(e) {
        if (e.lengthComputable && S.uploadState[i] && !S.uploadState[i].paused && !S.uploadState[i].cancelled) {
            const p = (e.loaded / e.total) * 100;
            S.uploadState[i].progress = p;
            
            // تحديث مباشر لعنصر شريط التقدم فقط (سريع جداً)
            const progressBar = document.getElementById(`um-progress-${i}`);
            if (progressBar) progressBar.style.width = p + '%';
            
            // تحديث الإحصائيات العامة
            const tu = S.uploadQueue.slice(0, S.uploadIndex).reduce((s, f) => s + f.size, 0) + e.loaded;
            const tsz = S.uploadQueue.reduce((s, f) => s + f.size, 0);
            const tp = (tu / tsz) * 100;
            document.getElementById('umTotalProgress').style.width = tp + '%';
            document.getElementById('umPercent').textContent = Math.round(tp) + '%';
            
            const elapsed = (Date.now() - startTime) / 1000;
            const spd = e.loaded / Math.max(1, elapsed);
            document.getElementById('umSpeed').textContent = formatBytes(spd) + '/s';
            document.getElementById('umTime').textContent = formatTime((tsz - tu) / spd);
        }
    };

    S.currentXHR.onload = function() {
        const t = T[S.currentLang];
        
        if (S.currentXHR.status === 200 && S.uploadState[i] && !S.uploadState[i].cancelled) {
            S.uploadedFileKeys.add(currentFileKey);
            saveUploadedFilesTracking();
            
            try {
                const resp = JSON.parse(S.currentXHR.responseText);
                if (resp.skipped) {
                    console.log(`Server skipped: ${file.name}`);
                    uploadingFiles.delete(currentFileKey);
                    moveToNextFile(i, isFolder, true); // تجاوز
                    return;
                }
            } catch (e) {}
            
            // تحديث الواجهة لوضع "Processing" مباشرة
            const item = document.getElementById(`um-item-${i}`);
            if (item) {
                item.classList.remove('uploading');
                item.classList.add('processing');
                const icon = item.querySelector('.um-queue-icon i');
                if (icon) { icon.className = 'fas fa-spinner fa-spin'; }
                // إخفاء أزرار التحكم
                const ctrls = document.getElementById(`um-ctrls-${i}`);
                if (ctrls) ctrls.innerHTML = '';
            }

            setTimeout(() => {
                S.uploadState[i].processing = false;
                S.usedBytes += file.size;
                updateStorage();
                
                // تحديث الواجهة لوضع "Completed" مباشرة
                if (item) {
                    item.classList.remove('processing');
                    item.classList.add('completed');
                    const icon = item.querySelector('.um-queue-icon i');
                    if (icon) { icon.className = 'fas fa-check-circle'; }
                }

                moveToNextFile(i, isFolder, false);
            }, 50); // تقليل الوقت لأن لا داعي للتأخير الطويل

        } else if (S.uploadState[i] && !S.uploadState[i].paused && !S.uploadState[i].cancelled) {
            uploadingFiles.delete(currentFileKey);
            // تحديث الواجهة لوضع "Error"
            const item = document.getElementById(`um-item-${i}`);
            if (item) {
                item.classList.add('error');
            }
            showToast(t.upload_fail + ': ' + file.name, 'error');
            moveToNextFile(i, isFolder, false);
        }
    };

    S.currentXHR.onerror = () => {
        if (S.uploadState[i] && !S.uploadState[i].paused && !S.uploadState[i].cancelled) {
            uploadingFiles.delete(currentFileKey);
            const item = document.getElementById(`um-item-${i}`);
            if (item) item.classList.add('error');
            showToast(T[S.currentLang].conn_error, 'error');
            moveToNextFile(i, isFolder, false);
        }
    };

    S.currentXHR.onabort = () => {
        if (S.uploadState[i] && S.uploadState[i].cancelled) {
            moveToNextFile(i, isFolder, false);
        }
    };

    S.currentXHR.send(formData);
}

// دالة مساعدة للانتقال للملف التالي دون إعادة رسم كل شيء
function moveToNextFile(i, isFolder, wasSkipped) {
    S.uploadIndex++;
    // تحديث العداد فقط
    document.getElementById('umQueueBadge').textContent = S.uploadIndex + ' / ' + S.uploadQueue.length;
    updateTransferBadge();
    
    processUpload(isFolder);
}

function finishUpload() {
    const t = T[S.currentLang];
    S.isUploading = false;

    clearUploadState();

    let failedCount = 0;
    // لا نحتاج لحلقة forEach هنا للعد، يمكننا الاعتماد على الكلاسات
    document.querySelectorAll('.um-queue-item.error').forEach(() => failedCount++);

    // تنظيف المكررات (يتم في الخلفية)
    runSmartCleanup([S.currentPath]);

    if (failedCount > 0) {
        showToast(`تم الرفع مع ${failedCount} أخطاء`, 'warning');
    } else {
        showToast(t.upload_success, 'success');
    }

    document.getElementById('transferBadge').style.display = 'none';
    
    // إغلاق المدير بعد ثانية
    setTimeout(() => {
        document.getElementById('uploadManager').classList.remove('active');
        // إعادة تعيين القائمة للمرة القادمة
        document.getElementById('umQueueList').innerHTML = '';
    }, 1500);

    loadFiles();
}

async function runSmartCleanup(paths) {
    const t = T[S.currentLang];
    let totalDeleted = 0;

    for (const path of paths) {
        try {
            const response = await fetch(API_URL + '/clean-duplicates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: path })
            });
            const data = await response.json();
            if (data.success && data.stats && data.stats.deletedFiles > 0) {
                totalDeleted += data.stats.deletedFiles;
            }
        } catch (err) {
            console.warn("Cleanup failed for path:", path, err);
        }
    }

    if (totalDeleted > 0) {
        const msg = t.cleanup_stats.replace('{count}', totalDeleted);
        showToast(msg, 'success');
        loadFiles();
    }
}

function closeUploadManager() {
    if (!S.isUploading) {
        document.getElementById('uploadManager').classList.remove('active');
    } else {
        showToast('لا يمكن الإغلاق أثناء الرفع', 'warning');
    }
}

// ==========================================
// Reset Function
// ==========================================
async function performFullReset() {
    const t = T[S.currentLang];
    closeModal('resetConfirmModal');
    showDeleteLoading('جاري إعادة تعيين النظام...', 'سيتم حذف جميع الملفات');

    try {
        const response = await fetch(API_URL + '/reset-all', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        const data = await response.json();

        hideDeleteLoading();

        if (data.success) {
            S.files = [];
            S.usedBytes = 0;
            S.selectedFiles.clear();
            S.clipboard = { files: [], action: null };
            S.currentPath = '/';
            S.pathHistory = ['/'];
            S.historyIndex = 0;
            S.protectionCache = {};
            S.uploadLogs = [];
            S.downloadLogs = [];
            S.shares = {};
            S.filePasswords = {};
            S.verifiedPasswords = {};
            S.uploadedFileKeys.clear();
            uploadingFiles.clear();
            S.pendingProtectedFiles = [];
            S.currentProtectedIndex = 0;
            S.pendingMultiAction = null;
            clearUploadState();
            clearUploadedFilesTracking();
            saveShares();
            saveFilePasswords();

            updateStorage();
            updateBreadcrumb();
            updateNavBtns();
            clearSelection();
            filterAndRenderFiles();

            showToast(t.reset_success, 'success');

            setTimeout(() => {
                location.reload();
            }, 1500);
        } else {
            showToast(data.message || t.error, 'error');
        }
    } catch (error) {
        hideDeleteLoading();
        showToast(t.error, 'error');
    }
}

// ==========================================
// Keyboard Shortcuts
// ==========================================
function setupKeyboardShortcuts() {
    document.addEventListener('keydown', e => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (e.ctrlKey && e.key === 'a') {
            e.preventDefault();
            toggleSelectAll();
        }
        
        // === إصلاح أمني: فحص الحماية عند النسخ بالاختصارات ===
        if (e.ctrlKey && e.key === 'c' && S.selectedFiles.size > 0) {
            e.preventDefault();
            const files = Array.from(S.selectedFiles);
            const protectedFiles = files.filter(id => S.protectionCache[id]);
            
            if (protectedFiles.length > 0) {
                // إذا كان هناك ملفات محمية، نطلب التحقق من كل الملفات المحددة
                checkMultiProtectionAndProceed(files, 'copy', () => {
                    S.clipboard = { files: files, action: 'copy' };
                    showToast(T[S.currentLang].copied, 'success');
                });
            } else {
                S.clipboard = { files: files, action: 'copy' };
                showToast(T[S.currentLang].copied, 'success');
            }
        }
        
        if (e.ctrlKey && e.key === 'x' && S.selectedFiles.size > 0) {
            e.preventDefault();
            const files = Array.from(S.selectedFiles);
            const protectedFiles = files.filter(id => S.protectionCache[id]);
            
            if (protectedFiles.length > 0) {
                // إذا كان هناك ملفات محمية، نطلب التحقق من كل الملفات المحددة
                checkMultiProtectionAndProceed(files, 'cut', () => {
                    S.clipboard = { files: files, action: 'move' };
                    showToast('تم القص', 'success');
                });
            } else {
                S.clipboard = { files: files, action: 'move' };
                showToast('تم القص', 'success');
            }
        }
        
        if (e.ctrlKey && e.key === 'v' && S.clipboard.files.length > 0) pasteFiles();
        if (e.key === 'Delete' && S.selectedFiles.size > 0) deleteSelected();
        if (e.key === 'Escape') {
            clearSelection();
            hideContextMenus();
            document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
            document.getElementById('fileLockScreen').classList.remove('active');
        }
    });
}

// ==========================================
// Drag & Drop
// ==========================================
function setupDragAndDrop() {
    const overlay = document.getElementById('dragOverlay');
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(evt => {
        document.body.addEventListener(evt, e => {
            e.preventDefault();
            e.stopPropagation();
        }, false);
    });
    document.body.addEventListener('dragenter', () => {
        if (S.currentSection !== 'transfer') overlay.classList.add('active');
    });
    overlay.addEventListener('dragleave', e => {
        if (e.target === overlay) overlay.classList.remove('active');
    });
    overlay.addEventListener('drop', e => {
        overlay.classList.remove('active');
        if (e.dataTransfer.files && e.dataTransfer.files.length) {
            startUpload(e.dataTransfer.files, true);
        }
    });
}

// ==========================================
// Utilities
// ==========================================
function formatBytes(bytes, decimals = 1) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(decimals)) + ' ' + sizes[i];
}

function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '--';
    if (seconds < 60) return Math.round(seconds) + 's';
    return Math.floor(seconds / 60) + 'm ' + Math.round(seconds % 60) + 's';
}

function getFileType(filename) {
    if (!filename) return 'file';
    const ext = filename.split('.').pop().toLowerCase();
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico'].includes(ext)) return 'image';
    if (ext === 'pdf') return 'pdf';
    if (['mp4', 'mov', 'avi', 'mkv', 'webm', 'wmv', 'flv', 'm4v', '3gp'].includes(ext)) return 'video';
    if (['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a', 'wma'].includes(ext)) return 'audio';
    if (['doc', 'docx', 'txt', 'rtf', 'odt'].includes(ext)) return 'doc';
    if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return 'sheet';
    if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2'].includes(ext)) return 'zip';
    if (!filename.includes('.')) return 'folder';
    return 'file';
}

function getIconClass(type) {
    const icons = {
        image: 'fa-file-image',
        pdf: 'fa-file-pdf',
        video: 'fa-file-video',
        audio: 'fa-file-audio',
        zip: 'fa-file-zipper',
        folder: 'fa-folder',
        doc: 'fa-file-word',
        sheet: 'fa-file-excel',
        text: 'fa-file-lines',
        file: 'fa-file'
    };
    return icons[type] || 'fa-file';
}

function debounce(fn, wait) {
    let timeout;
    return function(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => fn.apply(this, args), wait);
    };
}

async function saveUserName() {
    const name = document.getElementById('newUserNameInput').value.trim();
    const t = T[S.currentLang];
    if (!name) {
        showToast('الرجاء إدخال اسم', 'warning');
        return;
    }
    S.userName = name;
    await saveSettingsToServer({ user_name: name });
    updateWelcomeText();
    closeModal('changeNameModal');
    showToast(t.name_saved, 'success');
}
// ==========================================
// WebDAV Functions
// ==========================================

function openWebdavModal() {
    // تحديد الرابط
    const baseUrl = window.location.origin;
    const webdavUrl = `${baseUrl}/webdav`;
    
    document.getElementById('webdavUrlWindows').value = webdavUrl;
    document.getElementById('webdavUrlAndroid').value = webdavUrl;
    document.getElementById('webdavFullUrl').value = webdavUrl;
    document.getElementById('webdavUrlLinuxInline').textContent = webdavUrl;
    
    // جلب البريد الإلكتروني للمستخدم الحالي
    fetch('/storage/settings')
        .then(r => r.json())
        .then(data => {
            if (data.success && data.settings) {
                // جلب البريد من جدول المستخدمين
                return fetch('/api/auth/verify').then(r => r.json());
            }
        })
        .then(data => {
            if (data && data.user) {
                document.getElementById('webdavUserEmail').value = data.user.email || '';
            }
        })
        .catch(e => console.log('Could not fetch user email'));
    
    document.getElementById('webdavModal').classList.add('active');
}

function switchWebdavTab(tab) {
    document.querySelectorAll('.webdav-tab').forEach(t => t.classList.remove('active'));
    document.querySelector(`.webdav-tab[onclick="switchWebdavTab('${tab}')"]`).classList.add('active');
    
    document.querySelectorAll('.webdav-content').forEach(c => c.classList.remove('active'));
    document.getElementById(`webdav${tab.charAt(0).toUpperCase() + tab.slice(1)}`).classList.add('active');
}

function copyWebdavUrl() {
    const input = document.getElementById('webdavFullUrl');
    input.select();
    document.execCommand('copy');
    showToast('تم نسخ الرابط', 'success');
}

function openPlayStore(appId) {
    const urls = {
        mixplorer: 'https://play.google.com/store/apps/details?id=com.mixplorer',
        solidexplorer: 'https://play.google.com/store/apps/details?id=pl.solidexplorer2',
        rcx: 'https://github.com/x0b/rcx/releases',
        cxfileexplorer: 'https://play.google.com/store/apps/details?id=com.cxinventor.file.explorer'
    };
    window.open(urls[appId] || '#', '_blank');
}

async function testWebdavConnection() {
    const url = document.getElementById('webdavFullUrl').value;
    const email = document.getElementById('webdavUserEmail').value;
    const password = document.getElementById('webdavUserPassword').value;
    
    if (!password) {
        showToast('الرجاء إدخال كلمة المرور', 'warning');
        return;
    }
    
    showToast('جاري اختبار الاتصال...', 'default');
    
    try {
        const response = await fetch(url, {
            method: 'PROPFIND',
            headers: {
                'Authorization': 'Basic ' + btoa(email + ':' + password),
                'Depth': '0',
                'Content-Type': 'application/xml'
            }
        });
        
        if (response.status === 207) {
            showToast('✅ الاتصال ناجح! يمكنك الآن ربط الجهاز', 'success');
        } else if (response.status === 401) {
            showToast('❌ كلمة المرور غير صحيحة', 'error');
        } else {
            showToast(`⚠️ استجابة غير متوقعة: ${response.status}`, 'warning');
        }
    } catch (err) {
        showToast('❌ فشل الاتصال - تأكد من تشغيل السيرفر', 'error');
        console.error('WebDAV Test Error:', err);
    }
}

// ==========================================
// User Profile Functions
// ==========================================

let currentUserData = {
    id: null,
    name: '',
    email: '',
    gender: '',
    birthdate: '',
    country: '',
    avatar: null
};

// تحميل بيانات المستخدم
async function loadUserProfile() {
    try {
        const response = await fetch('/api/auth/verify');
        const data = await response.json();
        
        if (data.valid && data.user) {
            currentUserData = {
                id: data.user.id,
                name: data.user.name || 'مستخدم',
                email: data.user.email || '',
                gender: data.user.gender || '',
                birthdate: data.user.birthdate || '',
                country: data.user.country || '',
                avatar: data.user.avatar || null
            };
            
            updateUserUI();
            return true;
        }
    } catch (error) {
        console.error('Error loading user profile:', error);
    }
    return false;
}

// تحديث واجهة المستخدم
function updateUserUI() {
    // تحديث الاسم
    S.userName = currentUserData.name;
    
    // تحديث العناصر في الواجهة
    document.getElementById('welcome-text').textContent = T[S.currentLang].welcome + ' ' + currentUserData.name;
    
    // تحديث الأفاتار
    updateAvatarDisplay('userAvatar', currentUserData.avatar, currentUserData.name);
    updateAvatarDisplay('settingsUserAvatar', currentUserData.avatar, currentUserData.name);
    updateAvatarDisplay('dropdownAvatar', currentUserData.avatar, currentUserData.name);
    
    // تحديث معلومات الإعدادات
    document.getElementById('settingsUserName').textContent = currentUserData.name;
    document.getElementById('settingsUserEmail').textContent = currentUserData.email;
    document.getElementById('dropdownUserName').textContent = currentUserData.name;
    document.getElementById('dropdownUserEmail').textContent = currentUserData.email;
    
    // تحديث الإحصائيات
    updateProfileStats();
}

// تحديث عرض الأفاتار
function updateAvatarDisplay(elementId, avatarUrl, name) {
    const element = document.getElementById(elementId);
    if (!element) return;
    
    if (avatarUrl) {
        element.innerHTML = `<img src="${avatarUrl}" alt="${name}">`;
    } else {
        element.innerHTML = `<i class="fas fa-user"></i>`;
    }
}

// تحديث إحصائيات الملف الشخصي
function updateProfileStats() {
    const files = S.files.filter(f => !f.deleted);
    const folders = files.filter(f => f.type === 'folder');
    const regularFiles = files.filter(f => f.type !== 'folder');
    
    document.getElementById('profileFilesCount').textContent = regularFiles.length;
    document.getElementById('profileFoldersCount').textContent = folders.length;
    document.getElementById('profileUsedSpace').textContent = formatBytes(S.usedBytes);
}

// فتح قائمة المستخدم
function openUserMenu(event) {
    event.stopPropagation();
    const menu = document.getElementById('userDropdownMenu');
    menu.classList.toggle('show');
}

// فتح نافذة تعديل الملف الشخصي
async function openEditProfileModal() {
    closeModal('settingsModal');
    document.getElementById('userDropdownMenu').classList.remove('show');
    
    // تحميل أحدث البيانات
    await loadUserProfile();
    
    // ملء الحقول
    document.getElementById('editProfileName').value = currentUserData.name;
    document.getElementById('editProfileEmail').value = currentUserData.email;
    document.getElementById('editProfileGender').value = currentUserData.gender;
    document.getElementById('editProfileBirthdate').value = currentUserData.birthdate;
    document.getElementById('editProfileCountry').value = currentUserData.country;
    
    // تحديث عرض الأفاتار
    updateAvatarDisplay('avatarPreview', currentUserData.avatar, currentUserData.name);
    
    // تعيين حدود التاريخ
    const today = new Date();
    const maxDate = new Date(today.getFullYear() - 13, today.getMonth(), today.getDate());
    const minDate = new Date(today.getFullYear() - 100, today.getMonth(), today.getDate());
    document.getElementById('editProfileBirthdate').max = maxDate.toISOString().split('T')[0];
    document.getElementById('editProfileBirthdate').min = minDate.toISOString().split('T')[0];
    
    document.getElementById('editProfileModal').classList.add('active');
}

// حفظ الملف الشخصي
async function saveProfile() {
    const t = T[S.currentLang];
    
    const name = document.getElementById('editProfileName').value.trim();
    const gender = document.getElementById('editProfileGender').value;
    const birthdate = document.getElementById('editProfileBirthdate').value;
    const country = document.getElementById('editProfileCountry').value;
    
    if (!name) {
        showToast('الاسم مطلوب', 'error');
        return;
    }
    
    try {
        const response = await fetch('/api/auth/update-profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name,
                gender,
                birthdate,
                country
            })
        });
        
        const data = await response.json();
        
        if (data.success) {
            currentUserData.name = name;
            currentUserData.gender = gender;
            currentUserData.birthdate = birthdate;
            currentUserData.country = country;
            
            updateUserUI();
            
            // تحديث التخزين المحلي
            const userStr = localStorage.getItem('cloudG_user');
            if (userStr) {
                const userData = JSON.parse(userStr);
                userData.name = name;
                localStorage.setItem('cloudG_user', JSON.stringify(userData));
            }
            
            closeModal('editProfileModal');
            showToast(t.name_saved, 'success');
        } else {
            showToast(data.message || t.error, 'error');
        }
    } catch (error) {
        showToast(t.error, 'error');
    }
}

// تغيير الصورة الرمزية
function changeAvatar() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        
        // التحقق من حجم الصورة (أقصى 5 ميجابايت)
        if (file.size > 5 * 1024 * 1024) {
            showToast('حجم الصورة كبير جداً (أقصى 5 ميجابايت)', 'error');
            return;
        }
        
        // عرض معاينة
        const reader = new FileReader();
        reader.onload = async (event) => {
            const avatarUrl = event.target.result;
            updateAvatarDisplay('avatarPreview', avatarUrl, currentUserData.name);
            
            // رفع الصورة
            await uploadAvatar(file);
        };
        reader.readAsDataURL(file);
    };
    input.click();
}

// رفع الصورة الرمزية
async function uploadAvatar(file) {
    const t = T[S.currentLang];
    
    try {
        const formData = new FormData();
        formData.append('avatar', file);
        
        const response = await fetch('/api/auth/upload-avatar', {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        
        if (data.success && data.avatarUrl) {
            currentUserData.avatar = data.avatarUrl;
            updateUserUI();
            showToast('تم تحديث الصورة الرمزية', 'success');
        } else {
            showToast(data.message || t.error, 'error');
        }
    } catch (error) {
        showToast(t.error, 'error');
    }
}

// تسجيل الخروج
async function logout() {
    const t = T[S.currentLang];
    
    try {
        await fetch('/api/auth/logout', { method: 'POST' });
        
        // مسح البيانات المحلية
        localStorage.removeItem('cloudG_token');
        localStorage.removeItem('cloudG_user');
        localStorage.removeItem('cloudG_remember');
        localStorage.removeItem('cloudG_session_id');
        sessionStorage.removeItem('cloudG_token');
        sessionStorage.removeItem('cloudG_user');
        
        showToast('تم تسجيل الخروج', 'success');
        
        setTimeout(() => {
            window.location.href = '/auth.html';
        }, 1000);
    } catch (error) {
        showToast(t.error, 'error');
    }
}

// إغلاق القائمة عند النقر خارجها
document.addEventListener('click', (e) => {
    const dropdown = document.getElementById('userDropdownMenu');
    const profile = e.target.closest('.user-profile');
    
    if (!profile && dropdown && dropdown.classList.contains('show')) {
        dropdown.classList.remove('show');
    }
});

// تهيئة عند التحميل
document.addEventListener('DOMContentLoaded', () => {
    loadUserProfile();
});