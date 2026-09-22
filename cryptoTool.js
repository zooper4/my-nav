const crypto = require('crypto');

// 检查 Node.js 版本是否支持 SM4（需要 Node.js >= 21.7.0 / OpenSSL 3.0+）
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 21 || (major === 21 && minor < 7)) {
    // 尝试探测 sm4-cbc 是否可用（某些定制构建可能提前支持）
    try {
        crypto.createCipheriv('sm4-cbc', Buffer.alloc(16), Buffer.alloc(16));
    } catch (e) {
        console.error('[CryptoTool] 当前 Node.js 版本不支持 SM4-CBC 加密。');
        console.error('[CryptoTool] 请升级至 Node.js >= 21.7.0（OpenSSL 3.0+）。');
        console.error('[CryptoTool] 当前版本:', process.versions.node);
        process.exit(1);
    }
}

// SYM_KEY_HEX 必须为固定32个hex字符（16字节）的字符串
const symKeyHex = process.env.SYM_KEY_HEX || '1234567890abcdef1234567890abcdef';

if (symKeyHex.length !== 32 || !/^[0-9a-fA-F]+$/.test(symKeyHex)) {
    throw new Error('SYM_KEY_HEX 必须是32个字符的十六进制字符串');
}

const sm4Key = Buffer.from(symKeyHex, 'hex');

class CryptoTool {
    static generateRandomHex(byteLength = 16) {
        return crypto.randomBytes(byteLength).toString('hex');
    }

    static encryptString(plaintext) {
        if (!plaintext) return plaintext;
        const iv = crypto.randomBytes(16);
        const cipher = crypto.createCipheriv('sm4-cbc', sm4Key, iv);
        const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
        return `ENC(${Buffer.concat([iv, encrypted]).toString('hex')})`;
    }

    static decryptString(encText) {
        if (!encText || !encText.startsWith('ENC(') || !encText.endsWith(')')) return encText;
        try {
            const payload = Buffer.from(encText.slice(4, -1), 'hex');
            const iv = payload.slice(0, 16);
            const decipher = crypto.createDecipheriv('sm4-cbc', sm4Key, iv);
            return Buffer.concat([decipher.update(payload.slice(16)), decipher.final()]).toString('utf8');
        } catch (e) {
            console.error('[CryptoTool] 解密失败:', encText.slice(0, 30) + '...', e.message);
            return null;
        }
    }
}

module.exports = CryptoTool;
