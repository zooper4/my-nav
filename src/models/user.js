const { pool } = require('../database/pool');
const crypto = require('crypto');
const { generateSalt, computeHash, computeHmac, base64DecodeUTF8 } = require('../utils/crypto');

const LIMIT = 10;

async function paginate(page) {
    page = page || 1;
    const offset = (page - 1) * LIMIT;

    const [countRows] = await pool.query('SELECT COUNT(*) as count FROM nav_users');
    const totalCount = countRows[0].count;
    const totalPages = Math.ceil(totalCount / LIMIT) || 1;

    const [rows] = await pool.query('SELECT id, username FROM nav_users LIMIT ? OFFSET ?', [LIMIT, offset]);
    console.log(`[Model:User] 分页查询: 第${page}页, ${rows.length}/${totalCount} 个`);
    return { users: rows, totalCount, currentPage: page, totalPages };
}

async function getByUsername(username) {
    const [rows] = await pool.query('SELECT * FROM nav_users WHERE username = ?', [username]);
    return rows[0] || null;
}

async function getById(id) {
    const [rows] = await pool.query('SELECT * FROM nav_users WHERE id = ?', [id]);
    return rows[0] || null;
}

async function add(username, passwordHex) {
    const clientHash = computeHash(passwordHex, 'sm3');
    const salt = generateSalt();
    const dbHash = computeHmac(clientHash, salt, 'sm3');

    await pool.execute(
        'INSERT INTO nav_users (username, password, salt) VALUES (?, ?, ?)',
        [username, dbHash, salt]
    );
    console.log(`[Model:User] 新增用户: ${username}`);
}

async function deleteById(id) {
    await pool.execute('DELETE FROM nav_users WHERE id = ?', [id]);
    console.log(`[Model:User] 删除用户: ID${id}`);
}

async function resetPassword(id, passwordHex) {
    const clientHash = computeHash(passwordHex, 'sm3');
    const salt = generateSalt();
    const dbHash = computeHmac(clientHash, salt, 'sm3');

    await pool.execute(
        'UPDATE nav_users SET password = ?, salt = ? WHERE id = ?',
        [dbHash, salt, id]
    );
    console.log(`[Model:User] 重置密码: ID${id}`);
}

async function changePassword(userId, oldPasswordB64, newPasswordB64) {
    const user = await getById(userId);
    if (!user) {
        console.log(`[Model:User] 修改密码失败: 用户ID${userId} 不存在`);
        return { success: false, message: '用户异常' };
    }

    const oldPasswordHex = base64DecodeUTF8(oldPasswordB64);
    const computedOldHash = computeHmac(oldPasswordHex, user.salt, 'sm3');
    if (computedOldHash !== user.password) {
        console.log(`[Model:User] 修改密码失败: ${user.username} 旧密码错误`);
        return { success: false, message: '旧密码错误' };
    }

    const newPasswordHex = base64DecodeUTF8(newPasswordB64);
    const newSalt = generateSalt();
    const newDbHash = computeHmac(newPasswordHex, newSalt, 'sm3');

    await pool.execute(
        'UPDATE nav_users SET password = ?, salt = ? WHERE id = ?',
        [newDbHash, newSalt, userId]
    );
    console.log(`[Model:User] 修改密码成功: ${user.username}`);
    return { success: true, message: '密码修改成功' };
}

async function resetToDefault(username) {
    const clientHash = computeHash('123456', 'sm3');
    const salt = generateSalt();
    const dbHash = computeHmac(clientHash, salt, 'sm3');

    await pool.execute(
        'UPDATE nav_users SET password = ?, salt = ? WHERE username = ?',
        [dbHash, salt, username]
    );
    console.log(`[Model:User] 重置默认密码: ${username}`);
}

async function initAdmin() {
    const existing = await getByUsername('admin');
    if (existing) return;

    const clientHash = computeHash('123456', 'sm3');
    const salt = generateSalt();
    const dbHash = computeHmac(clientHash, salt, 'sm3');

    await pool.execute(
        'INSERT INTO nav_users (username, password, salt) VALUES (?, ?, ?)',
        ['admin', dbHash, salt]
    );
    console.log('[Model:User] 初始化管理员账号 (password: 123456)');
}

async function verifyPassword(user, clientHashB64) {
    if (!user.salt) {
        console.log(`[Model:User] 验证失败: ${user.username} 缺少盐值`);
        return false;
    }
    const clientHashHex = base64DecodeUTF8(clientHashB64);
    const computedHash = computeHmac(clientHashHex, user.salt, 'sm3');
    return computedHash === user.password;
}

module.exports = {
    paginate,
    getByUsername,
    getById,
    add,
    deleteById,
    resetPassword,
    changePassword,
    resetToDefault,
    initAdmin,
    verifyPassword,
};
