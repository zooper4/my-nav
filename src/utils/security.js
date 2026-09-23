function sanitizeStr(str, maxLength = 50) {
    if (!str) return '';
    let s = String(str).trim();
    s = s.replace(/[<>"'`/\\;()$={}\[\]]/g, '');
    return s.substring(0, maxLength);
}

function sanitizeUrl(str, maxLength = 500) {
    if (!str) return '';
    let s = String(str).trim();
    s = s.replace(/[\s<>"'`]/g, '');
    return s.substring(0, maxLength);
}

function isValidUrl(url) {
    if (!url) return true;
    const lower = url.toLowerCase().replace(/[\s\x00-\x1f]/g, '');
    if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:')) {
        return false;
    }
    return true;
}

module.exports = { sanitizeStr, sanitizeUrl, isValidUrl };
