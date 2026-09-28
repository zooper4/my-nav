const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// 旧密钥：当前 config.js 实际使用的 key（之前由默认 key 加密）
const OLD_KEY_HEX = '1234567890abcdef1234567890abcdef';
// 新密钥：取自环境变量（.zshrc 中配置），未设置则沿用旧 key
const NEW_KEY_HEX = process.env.SYM_KEY_HEX || OLD_KEY_HEX;

const configPath = path.join(__dirname, '..', 'config.js');
const FIELDS = ['sessionSecret', 'user', 'password'];

function decryptWith(encText, keyHex) {
    if (!encText || !encText.startsWith('ENC(') || !encText.endsWith(')')) {
        throw new Error(`格式错误: ${String(encText).slice(0, 20)}`);
    }
    const key = Buffer.from(keyHex, 'hex');
    const payload = Buffer.from(encText.slice(4, -1), 'hex');
    const iv = payload.slice(0, 16);
    const decipher = crypto.createDecipheriv('sm4-cbc', key, iv);
    return Buffer.concat([decipher.update(payload.slice(16)), decipher.final()]).toString('utf8');
}

function encryptWith(plain, keyHex) {
    const key = Buffer.from(keyHex, 'hex');
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('sm4-cbc', key, iv);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return `ENC(${Buffer.concat([iv, encrypted]).toString('hex')})`;
}

function extractEnc(bodyStr) {
    // 输入形如 'ENC(...)'，含引号
    const m = bodyStr.match(/ENC\([0-9a-fA-F]+\)/);
    return m ? m[0] : null;
}

(async () => {
    if (!process.env.SYM_KEY_HEX) {
        console.log('[RotateKey] 未设置 SYM_KEY_HEX，密钥未改变，仅校验原加密。');
    }
    const content = fs.readFileSync(configPath, 'utf8');
    const lines = content.split('\n');
    let rotated = 0;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const idx = FIELDS.findIndex(f => new RegExp(`\\s*${f}:\\s*`).test(line));
        if (idx === -1) continue;
        const field = FIELDS[idx];
        const encRaw = extractEnc(line);
        if (!encRaw) {
            console.log(`  [跳过] ${field}: 该行无 ENC(...) 内容`);
            continue;
        }
        try {
            const plain = decryptWith(encRaw, OLD_KEY_HEX);
            if (NEW_KEY_HEX !== OLD_KEY_HEX) {
                const newEnc = encryptWith(plain, NEW_KEY_HEX);
                lines[i] = line.replace(extractEnc(line), newEnc);
                console.log(`  [重加密] ${field}: 明文 -> ${String(plain).slice(0, 15)}...`);
                rotated++;
            } else {
                console.log(`  [校验] ${field}: 解密成功 (明文开头=${String(plain).slice(0, 10)}...)`);
            }
        } catch (e) {
            console.error(`  [错误] ${field} 使用旧密钥解密失败: ${e.message}`);
            process.exit(1);
        }
    }

    if (rotated > 0) {
        // 备份当前 config.js
        const bak = configPath + '.bak-' + Date.now();
        fs.copyFileSync(configPath, bak);
        console.log(`  [备份] 原文件已备份到 ${path.basename(bak)}`);

        fs.writeFileSync(configPath, lines.join('\n'), 'utf8');
        console.log(`  [完成] 已用新密钥重加密 ${rotated} 个字段写入 config.js`);
    } else if (!process.env.SYM_KEY_HEX) {
        console.log('[完成] 无新密钥指定，未改动任何内容。');
    } else {
        console.log('[完成] 已将所有字段用新密钥写入 config.js。');
    }
})();
