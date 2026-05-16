(() => {
    function getPreviewType(filename, mimeType = '', getExtension = window.getFileExtension) {
        const ext = getExtension(filename).toLowerCase();
        const mime = String(mimeType || '').toLowerCase();
        const textExts = ['txt', 'json', 'md', 'log', 'py', 'js', 'html', 'css'];

        if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) {
            return { kind: 'image', label: 'Image' };
        }
        if (ext === 'pdf') {
            return { kind: 'pdf', label: 'PDF' };
        }
        if (['mp4', 'webm', 'mov', 'm4v', 'ogg'].includes(ext)) {
            return { kind: 'video', label: 'Video' };
        }
        if (['mp3', 'wav', 'flac', 'aac', 'm4a', 'oga', 'ogg'].includes(ext)) {
            return { kind: 'audio', label: 'Audio' };
        }
        if (
            textExts.includes(ext)
            || mime.startsWith('text/')
            || ['application/json', 'application/javascript', 'application/x-python'].includes(mime)
        ) {
            return { kind: 'text', label: 'Text' };
        }
        return { kind: 'file', label: 'File' };
    }

    window.NexShare = window.NexShare || {};
    window.NexShare.previews = { getPreviewType };
})();
