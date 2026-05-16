(() => {
    const API_PORT = String(window.NEXSHARE_API_PORT || '8000');
    const CLOUDFLARE_BACKEND_ORIGIN = 'https://apnic-iowa-guide-antibody.trycloudflare.com';

    function getApiOrigin() {
        const { protocol, hostname } = window.location;
        const apiHost = String(hostname || '').trim().toLowerCase();
        if (apiHost.endsWith('trycloudflare.com')) {
            return CLOUDFLARE_BACKEND_ORIGIN;
        }
        if (apiHost === 'localhost' || apiHost === '127.0.0.1' || apiHost === '') {
            return `${protocol === 'https:' ? 'https:' : 'http:'}//127.0.0.1:${API_PORT}`;
        }
        const safeProtocol = protocol === 'https:' ? 'https:' : 'http:';
        return `${safeProtocol}//${apiHost}:${API_PORT}`;
    }

    function getApiBase() {
        return `${getApiOrigin()}/api`;
    }

    function getWebSocketBase() {
        const origin = getApiOrigin();
        return origin.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    }

    const API_ORIGIN = getApiOrigin();
    const API_BASE = getApiBase();
    const WS_BASE = getWebSocketBase();
    console.log("[NexShare API config] Resolved API base", {
        apiBase: API_BASE,
        protocol: window.location.protocol,
        hostname: window.location.hostname,
        cloudflareTunnel: window.location.hostname.endsWith('trycloudflare.com'),
        apiPort: API_PORT,
        online: navigator.onLine,
        connectivityStatus: navigator.onLine ? "browser-online" : "browser-offline"
    });

    function formatBytes(bytes) {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
    }

    function formatDate(dateString) {
        if (!dateString) return '-';
        const date = new Date(dateString);
        return date.toLocaleDateString() + ' ' + date.toLocaleTimeString();
    }

    function getFileExtension(filename) {
        return String(filename || '').split('.').pop().toLowerCase();
    }

    function getFileIcon(filename) {
        const ext = getFileExtension(filename);
        const icons = {
            pdf: 'PDF', doc: 'DOC', docx: 'DOC', xls: 'XLS', xlsx: 'XLS',
            ppt: 'PPT', pptx: 'PPT', jpg: 'IMG', jpeg: 'IMG', png: 'IMG',
            gif: 'IMG', webp: 'IMG', svg: 'IMG', mp4: 'VID', avi: 'VID',
            mkv: 'VID', mov: 'VID', mp3: 'AUD', wav: 'AUD', flac: 'AUD',
            zip: 'ZIP', rar: 'ZIP', '7z': 'ZIP', txt: 'TXT', md: 'TXT',
            default: 'FILE'
        };
        return icons[ext] || icons.default;
    }

    function isImage(filename) {
        return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'].includes(getFileExtension(filename));
    }

    function isPDF(filename) {
        return getFileExtension(filename) === 'pdf';
    }

    function isVideo(filename) {
        return ['mp4', 'avi', 'mkv', 'mov', 'webm'].includes(getFileExtension(filename));
    }

    function isAudio(filename) {
        return ['mp3', 'wav', 'flac', 'aac', 'ogg'].includes(getFileExtension(filename));
    }

    Object.assign(window, { API_ORIGIN, API_BASE, WS_BASE, getApiOrigin, getApiBase, getWebSocketBase, formatBytes, formatDate, getFileIcon, getFileExtension, isImage, isPDF, isVideo, isAudio });
    window.NexShare = window.NexShare || {};
    window.NexShare.config = { API_ORIGIN, API_BASE, WS_BASE, API_PORT, getApiOrigin, getApiBase, getWebSocketBase };
    window.NexShare.utils = { formatBytes, formatDate, getFileIcon, getFileExtension, isImage, isPDF, isVideo, isAudio };
})();
