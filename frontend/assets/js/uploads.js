(() => {
    const MAX_UPLOAD_SIZE = 100 * 1024 * 1024;
    const ALLOWED_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'pdf', 'txt', 'mp4', 'mp3', 'zip', 'docx', 'doc', 'xlsx', 'xls', 'ppt', 'pptx'];
    const BLOCKED_EXTENSIONS = ['exe', 'bat', 'cmd', 'com', 'msi', 'ps1', 'sh', 'jar', 'scr', 'vbs', 'js', 'html', 'php'];

    function validateFile(file, getExtension) {
        if (!file) {
            return { valid: false, message: 'Choose a file before uploading' };
        }

        if (file.size <= 0) {
            return { valid: false, message: 'Empty files cannot be uploaded' };
        }

        if (file.size > MAX_UPLOAD_SIZE) {
            return { valid: false, message: `File is ${formatBytes(file.size)}. Maximum allowed size is ${formatBytes(MAX_UPLOAD_SIZE)}.` };
        }

        const extension = getExtension(file.name).toLowerCase();
        if (!extension) {
            return { valid: false, message: 'Files must include an allowed extension' };
        }

        if (BLOCKED_EXTENSIONS.includes(extension) || !ALLOWED_EXTENSIONS.includes(extension)) {
            return { valid: false, message: `.${extension} files are blocked. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}` };
        }

        return { valid: true };
    }

    function createQueueItem(file, visibility, id) {
        return {
            id,
            file,
            visibility,
            progress: 0,
            speed: '',
            status: 'queued',
            statusText: 'Ready',
            error: '',
            xhr: null
        };
    }

    window.NexShare = window.NexShare || {};
    window.NexShare.uploads = {
        MAX_UPLOAD_SIZE,
        ALLOWED_EXTENSIONS,
        BLOCKED_EXTENSIONS,
        validateFile,
        createQueueItem
    };
})();
