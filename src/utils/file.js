const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('../../configManager');

async function processIcon(iconFile, linkUrl) {
    if (!iconFile) return '';

    const ext = path.extname(iconFile.originalname) || '.png';
    const filename = crypto.randomBytes(16).toString('hex') + ext;
    const filepath = path.join(config.upload_icon.dest, filename);

    await fs.promises.rename(iconFile.path, filepath);
    return '/icons/' + filename;
}

async function deleteIcon(iconPath) {
    if (!iconPath || !iconPath.startsWith('/icons/')) return;
    const fullPath = path.join('public', iconPath);
    try {
        await fs.promises.unlink(fullPath);
    } catch {
        /* file may not exist */
    }
}

function ensureDir(dirPath) {
    if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
    }
}

ensureDir(config.upload.dest);
ensureDir(config.upload_icon.dest);

module.exports = { processIcon, deleteIcon };
