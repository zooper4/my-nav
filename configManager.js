const fs = require('fs');
const path = require('path');
const config = require('./config');
const CryptoTool = require('./cryptoTool');

const configPath = path.join(__dirname, 'config.js');

// 需要加密的字段
const secureFields = [
    { obj: config.server, key: 'sessionSecret' },
    { obj: config.mysql, key: 'user' },
    { obj: config.mysql, key: 'password' }
];

let hasPlaintext = false;

for (const item of secureFields) {
    const { obj, key } = item;
    const val = obj[key];

    if (val && typeof val === 'string') {
        if (!val.startsWith('ENC(')) {
            // 文件里有明文，需要加密后回写
            hasPlaintext = true;
            // 不修改 obj[key]，保持明文供当次启动使用
        } else {
            // 文件里是 ENC(...)，解密后更新内存值
            const decrypted = CryptoTool.decryptString(val);
            if (decrypted !== null) {
                obj[key] = decrypted;
            } else {
                console.error(`[Config] 警告: ${key} 解密失败，请检查 SYM_KEY_HEX 环境变量`);
            }
        }
    }
}

// 仅当文件中有明文时才加密回写
if (hasPlaintext) {
    try {
        const tempPath = configPath + '.tmp';
        const lines = fs.readFileSync(configPath, 'utf8').split('\n');

        for (const item of secureFields) {
            const { obj, key } = item;
            const val = obj[key];
            // 只对明文进行加密，ENC(...) 跳过
            if (val && typeof val === 'string' && !val.startsWith('ENC(')) {
                const encText = CryptoTool.encryptString(val);
                // 精确匹配 key: 'value' 格式，避免全局替换
                const regex = new RegExp(
                    '(\\s*' + key + ':\\s*\\x27)[^\\x27]*(\\x27)'
                );
                for (let i = 0; i < lines.length; i++) {
                    if (regex.test(lines[i])) {
                        lines[i] = lines[i].replace(regex, `$1${encText}$2`);
                        break;
                    }
                }
            }
        }

        fs.writeFileSync(tempPath, lines.join('\n'), 'utf8');
        fs.renameSync(tempPath, configPath);
        console.log('[Config] 敏感字段已加密写入 config.js');
    } catch (err) {
        console.error('[Config] 写入失败:', err.message);
    }
}

module.exports = config;
