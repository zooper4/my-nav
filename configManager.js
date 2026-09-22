const fs = require('fs');
const path = require('path');
const config = require('./config');
const CryptoTool = require('./cryptoTool');

const configPath = path.join(__dirname, 'config.js');
let configContent = fs.readFileSync(configPath, 'utf8');
let configUpdated = false;

// 需要加密的字段
const secureFields = [
    { obj: config.server, key: 'sessionSecret' },
    { obj: config.mysql, key: 'user' },       // 新增对数据库用户名的加密
    { obj: config.mysql, key: 'password' }
];

for (const item of secureFields) {
    const { obj, key } = item;
    const val = obj[key];

    if (val) {
        if (!val.startsWith('ENC(')) {
            // 如果是明文则加密并替换到原始文件内容中
            const encText = CryptoTool.encryptString(val);
            configContent = configContent.replace(`'${val}'`, `'${encText}'`);
            configUpdated = true;
        } else {
            obj[key] = CryptoTool.decryptString(val);
        }
    }
}

// 只有当存在尚未加密的字段时，才触发磁盘写入
if (configUpdated) {
    fs.writeFileSync(configPath, configContent, 'utf8');
}

module.exports = config;
