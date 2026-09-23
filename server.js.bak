const mysql = require('mysql2/promise');
const express = require('express');
const bodyParser = require('body-parser');
const session = require('express-session');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs'); // 引入文件系统模块
const https = require('https');
const http = require('http');
const { URL } = require('url');
const multer = require('multer'); // 引入 multer
const config = require('./configManager'); // 引入抽象后的核心配置管理器

const app = express();
// 创建mysql数据库连接池
const pool = mysql.createPool({
    host: config.mysql.host,
    port: config.mysql.port,
    user: config.mysql.user,
    password: config.mysql.password,
    database: config.mysql.database,
    ...config.mysql.pool,
});

// 修改：配置上传中间件，增加大小限制 (2MB)
const upload = multer({
    dest: config.upload.dest,
    limits: config.upload.limits
});

// 新增支持图标图片上传
const upload_icon = multer({
    dest: config.upload_icon.dest,
    limits: config.upload_icon.limits,
    fileFilter: (req, file, cb) => {
        // 仅允许图片文件
        if (file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('仅允许上传图片文件'));
        }
    }
});


// Middleware
app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json()); // 新增：解析 JSON 请求体，用于批量删除
app.use(session({
    secret: config.server.sessionSecret,
    resave: false,
    saveUninitialized: false, // 安全优化：禁止为未登录游客创建空会话引发内存泄漏
    cookie: {
        httpOnly: true,       // 安全优化：禁止前端 JS 窃取 Session ID
        sameSite: 'lax',      // 安全优化：防止大部分 CSRF 跨站请求伪造 (允许正常跳转)
        maxAge: 24 * 60 * 60 * 1000 // 限定最大绝对存活期 (24小时)
    }
}));

// 辅助函数：生成 SHA256
function sha256(text) {
    return crypto.createHash('sha256').update(text).digest('hex');
}

// 辅助函数：生成随机盐
function generateSalt() {
    return crypto.randomBytes(16).toString('hex');
}

// utf-8编码后进行Base64编码
function base64EncodeUTF8(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (const b of bytes) {
        binary += String.fromCharCode(b);
    }
    return btoa(binary);
}
// Base64解码后进行utf-8解码
function base64DecodeUTF8(b64) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
}

// 十六进制字符串转字节
const hexToBytes = (hex) => {
    const s = hex.replace(/\s+/g, '').toLowerCase();
    if (s.length % 2) throw new Error('Invalid hex string');
    const out = new Uint8Array(s.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
    return out;
};

/**
 * 
 * @param {string} text 字符串
 * @param {string} algo 算法类型
 * @returns {string} 十六进制字符串
 */
function computeHash(text, algo = 'sm3') {
    if (algo !== 'sm3' && algo !== 'sha256') throw new Error('不支持的算法！请使用 sm3 或 sha256');
    if (algo === 'sm3') {
        return crypto.createHash('sm3').update(text).digest('hex');
    } else if (algo === 'sha256') {
        return sha256(text);
    }
}

/**
 * 
 * @param {string} inputHash 十六进制字符串
 * @param {string} salt 参与运算的盐或密钥
 * @param {string} algo 算法类型
 * @returns {string} 十六进制字符串
 */
function computeHmac(inputHash, salt, algo = 'sm3') {
    if (algo !== 'sm3' && algo !== 'sha256') throw new Error('不支持的算法！请使用 sm3 或 sha256');
    const secret = hexToBytes(salt);
    const hmac = crypto.createHmac(algo, secret)
        .update(inputHash)
        .digest('hex');
    return hmac;
}

// 辅助函数：生成简单的 SVG 验证码
function generateCaptcha() {
    // 算术验证码模式
    const operators = ['+', '-', '*', '/'];
    const operator = operators[Math.floor(Math.random() * operators.length)];

    let num1, num2, result;

    // 生成简单的数字，避免除不尽或负数
    switch (operator) {
        case '+':
            num1 = Math.floor(Math.random() * 20) + 1;
            num2 = Math.floor(Math.random() * 20) + 1;
            result = num1 + num2;
            break;
        case '-':
            num1 = Math.floor(Math.random() * 20) + 10; // 确保num1较大
            num2 = Math.floor(Math.random() * 9) + 1;
            result = num1 - num2;
            break;
        case '*':
            num1 = Math.floor(Math.random() * 9) + 1;
            num2 = Math.floor(Math.random() * 9) + 1;
            result = num1 * num2;
            break;
        case '/':
            num2 = Math.floor(Math.random() * 9) + 1;
            result = Math.floor(Math.random() * 9) + 1; // 先确定结果
            num1 = num2 * result; // 反推num1，确保整除
            break;
    }

    const text = `${num1}${operator}${num2}=?`;
    const answer = String(result);

    const width = 100;
    const height = 40;
    let svgPath = '';
    for (let i = 0; i < 5; i++) {
        svgPath += `<line x1="${Math.random() * width}" y1="${Math.random() * height}" x2="${Math.random() * width}" y2="${Math.random() * height}" stroke="#ccc" stroke-width="1" />`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="background: #f4f4f4;">
        ${svgPath}
        <text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-family="Arial" font-size="20" font-weight="bold" fill="#333" letter-spacing="2">${text}</text>
    </svg>`;

    // 返回包含用于显示的SVG和用于验证的answer
    return { text: answer, svg };
}

// 新增：安全校验工具函数
function isValidUrl(url) {
    if (!url) return true; // 允许为空（后续逻辑会处理必要性）
    // 移除所有空白字符和控制字符，防止绕过 (e.g. j a v a s c r i p t :)
    const lower = url.toLowerCase().replace(/[\s\x00-\x1f]/g, '');
    // 禁止危险协议，防止 XSS
    if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:')) {
        return false;
    }
    return true;
}

// 严格文本清洗：用于标题、分类、描述、用户名等
function sanitizeStr(str, maxLength = 50) {
    if (!str) return '';
    let s = String(str).trim();
    // 严格过滤：移除可能导致安全问题的特殊字符列表 < > " ' ` / \ ; ( ) $ = + { } [ ]
    s = s.replace(/[<>"'`/\\;()$={}\[\]]/g, '');
    return s.substring(0, maxLength);
}

// URL清洗：保留URL常用字符，仅剔除危险字符
function sanitizeUrl(str, maxLength = 500) {
    if (!str) return '';
    let s = String(str).trim();
    // 禁止: < > " ' ` 和空白字符
    s = s.replace(/[\s<>"'`]/g, '');
    return s.substring(0, maxLength);
}

// 修改：图标处理函数 - 支持文件上传，生成本地路径
async function processIcon(iconFile, linkUrl = '') {
    if (!iconFile) return '';

    // 生成唯一文件名，避免冲突
    const ext = path.extname(iconFile.originalname) || '.png';
    const filename = crypto.randomBytes(16).toString('hex') + ext;

    // 移动文件到目标目录
    const filepath = path.join(config.upload_icon.dest, filename);
    await fs.promises.rename(iconFile.path, filepath);

    // 返回本地路径
    return '/icons/' + filename;
}

// 用户初始化
pool.query("SELECT * FROM nav_users WHERE username = 'admin'").then(async ([rows]) => {
    if (rows.length === 0) {
        // 默认密码 123456
        const clientHash = computeHash('123456', 'sm3');
        const salt = generateSalt();
        // console.log("Default admin client hash (sm3 of '123456'):", clientHash);
        // 后端合并计算前端hash+盐
        const dbHash = computeHmac(clientHash, salt, 'sm3');
        await pool.execute("INSERT INTO nav_users (username, password, salt) VALUES ('admin', ?, ?)", [dbHash, salt]);
        console.log("Default admin created (password: 123456)");
    }
}).catch(err => {
    console.error("Create admin user error:", err);
});

// 全局日志记录函数
function logAction(req, action, details) {
    if (!req.session || !req.session.user) return;
    const userId = req.session.user.id;
    const username = req.session.user.username;
    let clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
    if (clientIp && clientIp.substr(0, 7) == "::ffff:") {
        clientIp = clientIp.substr(7);
    }

    // 修复：mysql2/promise 返回 Promise，不支持 callback，需使用 .catch 捕获异常防止奔溃
    pool.execute("INSERT INTO nav_logs (user_id, username, action, details, ip) VALUES (?, ?, ?, ?, ?)",
        [userId, username, action, details, clientIp])
        .catch(err => console.error("Logging error:", err));
}

// 登录认证校验函数
const requireLogin = (req, res, next) => {
    if (req.session.user) {
        const now = Date.now();
        const timeout = 30 * 60 * 1000; // 安全优化：修复为 30 minutes 匹配超管逻辑
        if (req.session.lastActivity && (now - req.session.lastActivity > timeout)) {
            req.session.destroy();
            return res.redirect('/login');
        }
        req.session.lastActivity = now;
        res.locals.currentUser = req.session.user;
        next();
    } else {
        res.redirect('/login');
    }
};

// 超管登录认证校验函数
const requireSuperAdmin = (req, res, next) => {
    if (req.session.user && req.session.user.username === 'admin') {
        const now = Date.now();
        const timeout = 30 * 60 * 1000; // 30 minutes
        if (req.session.lastActivity && (now - req.session.lastActivity > timeout)) {
            req.session.destroy();
            return res.redirect('/login');
        }
        req.session.lastActivity = now;
        next();
    } else {
        res.send('<script>alert("权限不足：只有超级管理员(admin)可以访问此页面"); window.location.href="/admin";</script>');
    }
};

// 首页路由
app.get('/', async (req, res) => {
    try {
        // 获取客户端 IP
        let clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
        // 处理 IPv6 映射的 IPv4 地址 (::ffff:127.0.0.1)
        if (clientIp && clientIp.substr(0, 7) == "::ffff:") {
            clientIp = clientIp.substr(7);
        }

        const [rows] = await pool.query("SELECT a.id,a.title,a.url,a.icon,b.category,a.clicks,a.create_time,a.update_time,b.isRecommend FROM nav_links a left join nav_categories b on a.category_id=b.id where b.visibility=1 ORDER BY b.sort_order ASC,a.clicks desc, a.id ASC");
        const categories = {};
        const topLinks = [...rows].filter(row => (row.isRecommend || 0) === 1).sort((a, b) => (b.clicks || 0) - (a.clicks || 0)).slice(0, 15);
        if (topLinks.length > 0) {
            categories['常用推荐'] = topLinks;
        }
        rows.forEach(row => {
            if (!categories[row.category]) categories[row.category] = [];
            categories[row.category].push(row);
        });
        res.render('index', { categories, clientIp });
    } catch (err) {
        console.error("Index Page Error:", err);
        res.send("<script>alert('首页加载失败，请稍后重试'); window.location.href='/';</script>");
    }
});

// 申请新增网址路由
app.get('/request', (req, res) => {
    res.render('request');
});

app.post('/request', async (req, res) => {
    try {
        // 安全处理：清洗输入
        let { applicant, phone, title, url, category_id, description } = req.body;
        applicant = sanitizeStr(applicant, 50);
        phone = sanitizeStr(phone, 20);
        title = sanitizeStr(title, 50);
        url = sanitizeUrl(url, 500);
        category_id = parseInt(category_id, 10) || null;
        description = sanitizeStr(description, 500);

        // if (!title || !url) return res.send('<script>alert("请填写必要信息");history.back();</script>');

        // 安全处理：URL 校验
        if (!isValidUrl(url)) {
            return res.send('<script>alert("提交的 URL 包含不安全内容");history.back();</script>');
        }

        await pool.execute("INSERT INTO nav_requests (applicant, phone, title, url, category_id, description) VALUES (?, ?, ?, ?, ?, ?)",
            [applicant, phone, title, url, category_id, description]);

        res.send("<script>alert('您的申请已提交，等待管理员审核。'); window.location.href='/';</script>");
    } catch (err) {
        console.error("Request Submit Error:", err);
        res.send('<script>alert("服务器错误，提交失败");history.back();</script>');
    }
});

// 网址计数及跳转路由
app.get('/click/:id', async (req, res) => {
    try {
        const idNum = parseInt(req.params.id, 10);
        if (!Number.isFinite(idNum) || idNum <= 0) return res.redirect('/');
        const now = Date.now();

        if (!req.session.clickedLinks) req.session.clickedLinks = {};
        const lastClickTime = req.session.clickedLinks[idNum];

        const [rows] = await pool.query("SELECT url FROM nav_links WHERE id = ?", [idNum]);
        if (rows.length === 0 || !rows[0].url) return res.redirect('/');

        let targetUrl = rows[0].url;
        if (!targetUrl.match(/^https?:\/\//i)) targetUrl = 'http://' + targetUrl;

        if (lastClickTime && (now - lastClickTime < 10000)) return res.redirect(targetUrl);

        req.session.clickedLinks[idNum] = now;
        // 异步更新点击数，不阻塞跳转
        pool.execute("UPDATE nav_links SET clicks = clicks + 1 WHERE id = ?", [idNum])
            .catch(e => console.error("Update click error:", e));

        res.redirect(targetUrl);
    } catch (err) {
        console.error("Click Redirect Error:", err);
        res.redirect('/');
    }
});

// 后端登录路由
app.get('/login', (req, res) => {
    const captcha = generateCaptcha();
    req.session.captcha = captcha.text;
    res.render('login', { captchaSvg: captcha.svg });
});

// 验证码刷新接口
app.get('/captcha', (req, res) => {
    const captcha = generateCaptcha();
    req.session.captcha = captcha.text;
    res.json({ svg: captcha.svg });
});

// 安全登录逻辑
app.post('/login', async (req, res) => {
    // 对用户名进行严格清洗
    const username = sanitizeStr(req.body.username || '', 50);
    const clientHash = String(req.body.password || '').trim(); // Hash不需要额外清洗字符，格式固定
    const captchaInput = String(req.body.captcha || '').trim();
    const isJson = req.headers['accept'] && req.headers['accept'].includes('application/json');

    const respondError = (msg) => {
        const captcha = generateCaptcha();
        req.session.captcha = captcha.text;
        if (isJson) {
            return res.json({ success: false, message: msg, newCaptcha: captcha.svg });
        }
        return res.render('login', { captchaSvg: captcha.svg, error: msg });
    };

    if (!req.session.captcha || captchaInput !== req.session.captcha) {
        return respondError('验证码错误');
    }

    if (username.length === 0 || clientHash.length === 0) {
        return respondError('请输入用户名和密码');
    }

    try {
        const [rows] = await pool.query("SELECT * FROM nav_users WHERE username = ?", [username]);
        let isValid = false;
        let row;

        if (rows.length > 0) {
            row = rows[0];
            // 正确的哈希+盐匹配才能通过
            if (row.salt) {
                const clientHashHex = base64DecodeUTF8(clientHash);
                const computedHash = computeHmac(clientHashHex, row.salt, 'sm3');
                if (computedHash === row.password) {
                    isValid = true;
                }
            } else {
                console.warn(`User ${username} has legacy password format, login rejected.`);
            }
        }

        if (isValid) {
            req.session.user = { id: row.id, username: row.username };
            req.session.lastActivity = Date.now();
            delete req.session.captcha;
            logAction(req, 'LOGIN', '用户登录成功'); // 记录登录日志
            if (isJson) {
                return res.json({ success: true, redirectUrl: '/admin' });
            }
            res.redirect('/admin');
        } else {
            return respondError('用户名或密码错误');
        }
    } catch (err) {
        console.error("Login Error:", err);
        return respondError('服务器内部错误');
    }
});

// 自助重置密码
app.post('/login/reset', async (req, res) => {
    try {
        const username = sanitizeStr(req.body.username || '', 50);
        const captchaInput = String(req.body.captcha || '').trim();

        if (!req.session.captcha || captchaInput !== req.session.captcha) {
            return res.json({ success: false, message: '验证码错误' });
        }

        if (!username) {
            return res.json({ success: false, message: '请输入用户名' });
        }

        const [rows] = await pool.query("SELECT * FROM nav_users WHERE username = ?", [username]);

        if (rows.length === 0) {
            return res.json({ success: false, message: '用户不存在' });
        }

        const clientHash = computeHash('123456', 'sm3');
        const salt = generateSalt();
        const dbHash = computeHmac(clientHash, salt, 'sm3');

        await pool.execute("UPDATE nav_users SET password = ?, salt = ? WHERE username = ?", [dbHash, salt, username]);

        logAction(req, 'RESET_PASSWORD', '登录页重置密码: ' + username);
        delete req.session.captcha;
        res.json({ success: true, message: '密码已重置，请联系管理员获取新密码！' });
    } catch (err) {
        console.error("Reset Password Error:", err);
        res.json({ success: false, message: "服务器错误" });
    }
});

// 后端管理首页
app.get('/admin', requireLogin, async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = 10;
        const offset = (page - 1) * limit;
        // const sort = ['clicks_desc', 'clicks_asc', 'id_desc'].includes(req.query.sort) ? req.query.sort : 'id_desc';
        const sort = 'id_desc';
        const search = req.query.search ? req.query.search : '';

        // const orderSql = sort === 'clicks_desc' ? 'ORDER BY clicks DESC, id DESC'
        //     : sort === 'clicks_asc' ? 'ORDER BY clicks ASC, id DESC'
        //         : 'ORDER BY id DESC';
        const orderSql = 'ORDER BY id DESC';

        let whereClause = '';
        let params = [];
        if (search) {
            whereClause = " WHERE a.title LIKE ? OR c.category LIKE ? OR a.url LIKE ?";
            params = [`%${search}%`, `%${search}%`, `%${search}%`];
        }

        const [countRows] = await pool.query(`SELECT count(*) as count FROM nav_links a left join nav_categories c on a.category_id=c.id ${whereClause}`, params);
        const totalCount = countRows.length ? countRows[0].count : 0; // countRows might be different structure in some drivers but usually [0].count

        const totalPages = Math.ceil(totalCount / limit) || 1;

        const [links] = await pool.query(`SELECT a.id, a.title, a.url, a.icon, a.clicks, a.create_time, c.category, c.id as category_id FROM nav_links a left join nav_categories c on a.category_id = c.id ${whereClause} ${orderSql} LIMIT ? OFFSET ?`, [...params, limit, offset]); // 修改：添加c.id as category_id

        const queryParams = new URLSearchParams();
        if (search) queryParams.set('search', search);
        if (sort !== 'id_desc') queryParams.set('sort', sort);
        const qs = queryParams.toString();
        const keepParams = qs ? `&${qs}` : '';

        res.render('admin', {
            links: links || [],
            currentPath: '/admin',
            currentPage: page,
            totalPages,
            sort,
            search,
            keepParams
        });
    } catch (err) {
        console.error("Admin Dashboard Error:", err);
        res.send('<script>alert("后台管理加载失败！请稍后重试"); window.location.href="/admin";</script>');
    }
});

// 新增：链接列表 JSON 接口（用于无刷新排序）
// 已弃用
app.get('/admin/links', requireLogin, async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = 10;
        const offset = (page - 1) * limit;
        const sort = ['clicks_desc', 'clicks_asc', 'id_desc'].includes(req.query.sort) ? req.query.sort : 'id_desc';
        const search = req.query.search ? sanitizeStr(req.query.search, 50) : '';

        const orderSql = sort === 'clicks_desc' ? 'ORDER BY clicks DESC, id DESC'
            : sort === 'clicks_asc' ? 'ORDER BY clicks ASC, id DESC'
                : 'ORDER BY id DESC';

        let whereClause = '';
        let params = [];
        if (search) {
            whereClause = " WHERE a.title LIKE ? OR c.category LIKE ? OR a.url LIKE ?";
            params = [`%${search}%`, `%${search}%`, `%${search}%`];
        }

        const [countRows] = await pool.query(`SELECT count(*) as count FROM nav_links a left join nav_categories c on a.category_id = c.id ${whereClause}`, params);
        const totalCount = countRows[0] ? countRows[0].count : 0;
        const totalPages = Math.ceil(totalCount / limit) || 1;

        const [links] = await pool.query(`SELECT a.id, a.title, a.url, a.icon, a.clicks, a.create_time, c.category, c.id as category_id FROM nav_links a left join nav_categories c on a.category_id = c.id ${whereClause} ${orderSql} LIMIT ? OFFSET ?`, [...params, limit, offset]);

        res.json({ success: true, links: links || [], currentPage: page, totalPages, sort, search });
    } catch (err) {
        console.error("Admin Links API Error:", err);
        res.json({ success: false, message: "数据获取失败" });
    }
});

// 网址收录审批
app.get('/admin/requests', requireLogin, async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = 10;
        const offset = (page - 1) * limit;

        const [countRows] = await pool.query("SELECT count(*) as count FROM nav_requests");
        const totalCount = countRows[0] ? countRows[0].count : 0;
        const totalPages = Math.ceil(totalCount / limit) || 1;

        const [rows] = await pool.query("SELECT a.id, a.applicant, a.phone, a.title, a.url, c.category, a.description, a.create_time, a.status FROM nav_requests a left join nav_categories c ON a.category_id = c.id ORDER BY create_time DESC LIMIT ? OFFSET ?", [limit, offset]); // 修改：join条件改为a.category_id = c.id

        res.render('admin', {
            requests: rows || [],
            currentPath: '/admin/requests',
            currentPage: page,
            totalPages: totalPages
        });
    } catch (err) {
        console.error("Admin Requests Error:", err);
        res.send('<script>alert("请求页面加载失败！请稍后重试"); window.location.href="/admin/requests";</script>');
    }
});

// TODO 增加分类和网址的强约束控制。修改分类名称、删除分类、网址新增默认分类等
// 网址分类管理
app.get('/admin/category', requireLogin, async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = 10;
        const offset = (page - 1) * limit;

        const [countRows] = await pool.query("SELECT count(*) as count FROM nav_categories");
        const totalCount = countRows[0] ? countRows[0].count : 0;
        const totalPages = Math.ceil(totalCount / limit) || 1;

        const [rows] = await pool.query("SELECT * FROM nav_categories ORDER BY create_time DESC LIMIT ? OFFSET ?", [limit, offset]);
        res.render('admin', {
            categories: rows || [],
            currentPath: '/admin/category',
            currentPage: page,
            totalPages: totalPages
        });
    } catch (err) {
        console.error("Admin Categories Error:", err);
        res.send('<script>alert("分类页面加载失败！请稍后重试"); window.location.href="/admin/category";</script>');
    }
});

// 新增网址分类
app.post('/admin/category/add', requireLogin, async (req, res) => {
    try {
        let { category, visibility, description, isRecommend } = req.body;
        category = sanitizeStr(category, 50);
        visibility = sanitizeStr(visibility, 20);
        description = sanitizeStr(description, 500);
        let sortOrder = parseInt(req.body.sortOrder, 10) || 0;
        const isRec = parseInt(isRecommend, 10) === 1 ? 1 : 0;
        if (category) {
            await pool.execute("INSERT INTO nav_categories (category, visibility, description, sort_order, isRecommend) VALUES (?, ?, ?, ?, ?)",
                [category, visibility, description, sortOrder, isRec]);
            logAction(req, 'ADD_CATEGORY', `添加分类: ${category}, 推荐: ${isRec}`);
            res.redirect('/admin/category');
        } else {
            res.redirect('/admin/category');
        }
    } catch (err) {
        console.error("Add Category Error:", err);
        //使用弹窗提示错误
        res.send('<script>alert("添加分类失败，已存在相同分类名！"); window.location.href="/admin/category";</script>');
    }
});

// 更新网址分类信息
app.post('/admin/updateCategory/:id', requireLogin, async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        let { category, visibility, description, sortOrder, isRecommend } = req.body;
        category = sanitizeStr(category, 50);
        visibility = sanitizeStr(visibility, 20);
        description = sanitizeStr(description, 500);
        sortOrder = parseInt(sortOrder, 10) || 0;
        const isRec = parseInt(isRecommend, 10) === 1 ? 1 : 0;

        if (id && category) {
            const [rows] = await pool.query("SELECT category FROM nav_categories WHERE id = ?", [id]);
            if (rows.length === 0 || !rows[0]) {
                return res.send('<script>alert("分类不存在或已被删除！"); window.location.href="/admin/category";</script>');
            }
            const oldCategoryName = rows[0].category;

            await pool.execute("UPDATE nav_categories SET category = ?, visibility = ?, description = ?, sort_order = ?, isRecommend = ? WHERE id = ?",
                [category, visibility, description, sortOrder, isRec, id]);
            logAction(req, 'UPDATE_CATEGORY', `更新分类: ${oldCategoryName} -> ${category}, 推荐: ${isRec}`);
            res.redirect('/admin/category');
        }
    } catch (err) {
        console.error("Update Category Error:", err);
        res.send('<script>alert("更新分类失败，可能存在相同分类名！"); window.location.href="/admin/category";</script>');
    }
});

// 删除分类
app.post('/admin/category/delete', requireLogin, requireSuperAdmin, async (req, res) => {
    try {
        const id = parseInt(req.body.id);
        if (id && id !== req.session.user.id) {
            const [rows] = await pool.query("SELECT category FROM nav_categories WHERE id = ?", [id]);
            if (rows.length === 0 || !rows[0]) {
                return res.send('<script>alert("分类不存在或已被删除！"); window.location.href="/admin/category";</script>');
            }
            const categoryName = rows[0].category;
            const [linkRows] = await pool.query("SELECT id FROM nav_links WHERE category_id = ?", [id]);
            if (linkRows.length > 0) {
                return res.send('<script>alert("该分类下存在网址，无法删除！"); window.location.href="/admin/category";</script>');
            }

            await pool.execute("DELETE FROM nav_categories WHERE id = ?", [id]);
            logAction(req, 'DELETE_CATEGORY', `删除分类: ${categoryName}`);
            res.redirect('/admin/category');
        }
    } catch (err) {
        console.error("Delete Category Error:", err);
        res.send('<script>alert("删除分类失败！请稍后重试"); window.location.href="/admin/category";</script>');
    }
});

app.get('/admin/users', requireLogin, requireSuperAdmin, async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = 10;
        const offset = (page - 1) * limit;

        const [countRows] = await pool.query("SELECT count(*) as count FROM nav_users");
        const totalCount = countRows[0] ? countRows[0].count : 0;
        const totalPages = Math.ceil(totalCount / limit) || 1;

        const [rows] = await pool.query("SELECT id, username FROM nav_users LIMIT ? OFFSET ?", [limit, offset]);

        res.render('admin', {
            users: rows,
            currentPath: '/admin/users',
            currentPage: page,
            totalPages: totalPages
        });
    } catch (err) {
        console.error("Admin Users Error:", err);
        res.send('<script>alert("用户管理加载失败！请稍后重试"); window.location.href="/admin/users";</script>');
    }
});

// 用户操作日志
app.get('/admin/logs', requireLogin, requireSuperAdmin, async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = 20;
        const offset = (page - 1) * limit;

        const [countRows] = await pool.query("SELECT count(*) as count FROM nav_logs");
        const totalCount = countRows[0] ? countRows[0].count : 0;
        const totalPages = Math.ceil(totalCount / limit) || 1;

        const [rows] = await pool.query("SELECT * FROM nav_logs ORDER BY create_time DESC LIMIT ? OFFSET ?", [limit, offset]);

        res.render('admin', {
            logs: rows || [],
            currentPath: '/admin/logs',
            currentPage: page,
            totalPages: totalPages
        });
    } catch (err) {
        console.error("Admin Logs Error:", err);
        res.send('<script>alert("日志加载失败！请稍后重试"); window.location.href="/admin/logs";</script>');
    }
});

// 更改用户密码--用户修改密码触发
app.get('/admin/password', requireLogin, (req, res) => {
    // Change: Render 'admin' with flag
    res.render('admin', { showChangePassword: true, currentPath: '/admin/password' });
});

// 处理更改密码请求
app.post('/admin/password', requireLogin, async (req, res) => {
    try {
        const { oldPassword, newPassword } = req.body;
        const userId = req.session.user.id;

        if (!oldPassword || !newPassword) {
            return res.json({ success: false, message: "请输入旧密码和新密码" });
        }

        const [rows] = await pool.query("SELECT * FROM nav_users WHERE id = ?", [userId]);
        if (rows.length === 0 || !rows[0]) {
            return res.json({ success: false, message: "用户异常" });
        }
        const user = rows[0];

        const oldPasswordHex = base64DecodeUTF8(oldPassword);
        const computedOldHash = computeHmac(oldPasswordHex, user.salt, 'sm3');
        if (computedOldHash !== user.password) {
            return res.json({ success: false, message: "旧密码错误" });
        }

        const newSalt = generateSalt();
        const newPasswordHex = base64DecodeUTF8(newPassword);
        const newDbHash = computeHmac(newPasswordHex, newSalt, 'sm3');

        await pool.execute("UPDATE nav_users SET password = ?, salt = ? WHERE id = ?", [newDbHash, newSalt, userId]);

        logAction(req, 'CHANGE_PASSWORD', '修改自己的密码');
        res.json({ success: true, message: "密码修改成功" });
    } catch (err) {
        console.error("Change Password Error:", err);
        res.json({ success: false, message: "修改失败，服务器错误" });
    }
});

// 添加新用户
app.post('/admin/users/add', requireLogin, requireSuperAdmin, async (req, res) => {
    try {
        let { username, password } = req.body;
        username = sanitizeStr(username, 50);

        if (username && password) {
            const clientHash = computeHash(password, 'sm3');
            const clientHashHex = base64DecodeUTF8(clientHash);
            const salt = generateSalt();
            const dbHash = computeHmac(clientHashHex, salt, 'sm3');

            // 检查用户名是否已存在
            const [existingRows] = await pool.query("SELECT id FROM nav_users WHERE username = ?", [username]);
            if (existingRows.length > 0) {
                return res.send('<script>alert("用户名已存在，请不要重复添加！"); window.location.href="/admin/users";</script>');
            }

            await pool.execute("INSERT INTO nav_users (username, password, salt) VALUES (?, ?, ?)", [username, dbHash, salt]);
            logAction(req, 'ADD_USER', `添加管理员: ${username}`);
            res.redirect('/admin/users');
        } else {
            res.redirect('/admin/users');
        }
    } catch (err) {
        console.error("Add User Error:", err);
        res.send('<script>alert("添加用户失败！请稍后重试"); window.location.href="/admin/users";</script>');
    }
});

// 删除用户
app.post('/admin/users/delete', requireLogin, requireSuperAdmin, async (req, res) => {
    try {
        const id = parseInt(req.body.id);
        if (id && id !== req.session.user.id) {
            const [rows] = await pool.query("SELECT username FROM nav_users WHERE id = ?", [id]);
            const targetName = rows[0] ? rows[0].username : "Unknown ID:" + id;

            await pool.execute("DELETE FROM nav_users WHERE id = ?", [id]);
            logAction(req, 'DELETE_USER', `删除管理员: ${targetName}`);
            res.redirect('/admin/users');
        } else {
            res.redirect('/admin/users'); // 不能删除自己
        }
    } catch (err) {
        console.error("Delete User Error:", err);
        res.send('<script>alert("删除用户失败！请稍后重试"); window.location.href="/admin/users";</script>');
    }
});

// 超管重置用户密码--直接设置新密码即可
app.post('/admin/users/reset-password', requireLogin, requireSuperAdmin, async (req, res) => {
    try {
        const { id, password } = req.body;
        if (!id || !password) {
            return res.json({ success: false, message: "参数错误" });
        }

        const salt = generateSalt();
        const passwordHex = base64DecodeUTF8(password);
        const dbHash = computeHmac(passwordHex, salt, 'sm3');

        await pool.execute("UPDATE nav_users SET password = ?, salt = ? WHERE id = ?", [dbHash, salt, id]);
        logAction(req, 'CHANGE_PASSWORD', `admin更改用户ID:${id} 的密码`);

        res.json({ success: true, message: "该用户密码已重置成功" });
    } catch (err) {
        console.error("Reset User Password Error:", err);
        res.json({ success: false, message: "重置失败" });
    }
});

// 网址收录申请处理接口
app.post('/admin/requests/handle', requireLogin, async (req, res) => {
    try {
        const { id, action } = req.body;
        const reqId = parseInt(id, 10);
        if (!reqId) return res.redirect('/admin/requests');

        if (action === 'approve') {
            const [rows] = await pool.query("SELECT * FROM nav_requests WHERE id = ?", [reqId]);
            if (rows.length === 0 || !rows[0]) return res.redirect('/admin/requests');
            const row = rows[0];

            await pool.execute("INSERT INTO nav_links (title, url, category_id) VALUES (?, ?, ?)",
                [row.title, row.url, row.category_id]); // 修改：使用row.category_id

            await pool.execute("UPDATE nav_requests SET status = 'approved' WHERE id = ?", [reqId]);
            logAction(req, 'APPROVE_REQUEST', `通过收录申请: ${row.title} (${row.url})`);
            res.redirect('/admin/requests');

        } else if (action === 'reject') {
            const [rows] = await pool.query("SELECT title, url FROM nav_requests WHERE id = ?", [reqId]);
            const info = rows[0] ? `${rows[0].title}` : `ID:${reqId}`;

            await pool.execute("UPDATE nav_requests SET status = 'rejected' WHERE id = ?", [reqId]);
            logAction(req, 'REJECT_REQUEST', `拒绝收录申请: ${info}`);
            res.redirect('/admin/requests');
        } else {
            res.redirect('/admin/requests');
        }
    } catch (err) {
        console.error("Handle Request Error:", err);
        res.send('<script>alert("处理申请失败！请稍后重试"); window.location.href="/admin/requests";</script>');
    }
});

// 网址新增 - 修改为支持图标上传
app.post('/admin/addLink', upload_icon.single('icon'), async (req, res) => {
    try {
        let { title, url, category_id } = req.body;
        title = sanitizeStr(title, 50);
        url = sanitizeUrl(url, 500);
        category_id = parseInt(category_id, 10); // 修改：解析为整数

        if (!isValidUrl(url)) {
            return res.send('<script>alert("URL 格式不安全");history.back();</script>');
        }

        let finalIcon = '';
        if (req.file) {
            try {
                finalIcon = await processIcon(req.file, url);
            } catch (e) {
                console.error("Icon upload error:", e);
                return res.send('<script>alert("图标上传失败");history.back();</script>');
            }
        }

        await pool.execute("INSERT INTO nav_links (title, url, icon, category_id) VALUES (?, ?, ?, ?)",
            [title, url, finalIcon, category_id || null]);

        logAction(req, 'ADD_LINK', `添加网址: ${title} (${url})`);
        res.redirect('/admin');
    } catch (err) {
        console.error("Add Link Error:", err);
        res.send('<script>alert("添加失败，服务器错误");history.back();</script>');
    }
});

// 支持用户上传网址图标 - 修改为支持图标上传
app.post('/admin/updateLink/:id', upload_icon.single('icon'), async (req, res) => {
    try {
        const idNum = parseInt(req.params.id, 10);
        if (!Number.isFinite(idNum) || idNum <= 0) return res.redirect('/admin');

        let { title, url, category_id } = req.body;
        title = sanitizeStr(title, 50);
        url = sanitizeUrl(url, 500);
        category_id = parseInt(category_id, 10); // 修改：解析为整数

        if (!isValidUrl(url)) {
            return res.send('<script>alert("URL 格式不安全");history.back();</script>');
        }

        // 获取旧图标路径，用于删除
        const [oldRows] = await pool.query("SELECT icon FROM nav_links WHERE id = ?", [idNum]);
        const oldIcon = oldRows[0]?.icon || '';

        let finalIcon = oldIcon; // 默认保持旧图标
        if (req.file) {
            try {
                finalIcon = await processIcon(req.file, url);
                // 删除旧文件
                if (oldIcon && oldIcon.startsWith('/icons/')) {
                    const oldPath = path.join('public', oldIcon);
                    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
                }
            } catch (e) {
                console.error("Icon upload error:", e);
                return res.send('<script>alert("图标上传失败");history.back();</script>');
            }
        }

        await pool.execute("UPDATE nav_links SET title = ?, url = ?, icon = ?, category_id = ? WHERE id = ?",
            [title, url, finalIcon, category_id || null, idNum]);

        logAction(req, 'UPDATE_LINK', `更新网址 ID:${idNum}: ${title}`);
        res.redirect('/admin');
    } catch (err) {
        console.error("Update Link Error:", err);
        res.send('<script>alert("更新失败，服务器错误");history.back();</script>');
    }
});

app.post('/admin/deleteLink', requireLogin, async (req, res) => {
    try {
        const idNum = parseInt(req.body.id);
        if (!Number.isFinite(idNum) || idNum <= 0) return res.redirect('/admin');

        // 获取图标路径，用于删除文件
        const [rows] = await pool.query("SELECT title, icon FROM nav_links WHERE id=?", [idNum]);
        const title = rows[0]?.title || 'Unknown ID:' + idNum;
        const icon = rows[0]?.icon || '';

        await pool.execute("DELETE FROM nav_links WHERE id = ?", [idNum]);

        // 删除关联文件
        if (icon && icon.startsWith('/icons/')) {
            const filepath = path.join('public', icon);
            if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
        }

        logAction(req, 'DELETE_LINK', `删除网址 ID:${idNum} (${title})`);
        res.redirect('/admin');
    } catch (err) {
        console.error("Delete Link Error:", err);
        res.redirect('/admin');
    }
});

// 新增：TXT 批量导入功能
app.post('/admin/import-txt', requireLogin, upload.single('file'), async (req, res) => {
    if (!req.file) return res.send('<script>alert("请选择文件");history.back();</script>');

    // 自动清理文件的辅助函数
    const cleanup = () => {
        if (req.file && req.file.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    };

    try {
        const fileContent = fs.readFileSync(req.file.path, 'utf-8');
        const lines = fileContent.split(/\r?\n/);
        let count = 0;

        for (const line of lines) {
            if (!line.trim()) continue;
            const parts = line.split(',');
            if (parts.length < 3) continue;

            const category_id = parseInt(parts[0], 10) || null;
            const title = sanitizeStr(parts[1], 50);
            const url = sanitizeUrl(parts[2], 500);
            // const iconRaw = sanitizeUrl(parts[3] || '', 500);

            // let finalIcon = '';
            // if (iconRaw && iconRaw.startsWith('/icons/')) {
            //     finalIcon = iconRaw; // 仅支持本地路径
            // }

            if (title && url && isValidUrl(url)) {
                await pool.execute("INSERT INTO nav_links (title, url, category_id) VALUES (?, ?, ?)",
                    [title, url, category_id]);
                count++;
            }
        }

        cleanup();
        logAction(req, 'IMPORT_TXT', `TXT批量导入数据 ${count} 条`);
        res.send(`<script>alert("成功导入 ${count} 条数据"); location.href="/admin";</script>`);

    } catch (e) {
        console.error("Import TXT Error:", e);
        cleanup();
        res.send(`<script>alert("导入失败: ${e.message}"); history.back();</script>`);
    }
});

// 网址数据导出
app.post('/admin/export-txt', requireLogin, async (req, res) => {
    try {
        const [rows] = await pool.query("SELECT c.category, a.title, a.url, a.icon FROM nav_links a left join nav_categories c ON a.category_id = c.id ORDER BY a.id DESC");
        let content = '';
        rows.forEach(row => {
            content += `${row.category || ''},${row.title || ''},${row.url || ''},${row.icon || ''}\n`;
        });
        const filename = `nav_links_export_${Date.now()}.txt`;
        logAction(req, 'EXPORT_TXT', `导出网址数据 ${rows.length} 条`);
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.send(content);
    } catch (err) {
        console.error("Export Error:", err);
        res.send('<script>alert("导出失败！请稍后重试"); window.location.href="/admin";</script>');
    }
});

// 新增：获取分类信息的 API 接口
app.get('/api/categories', async (req, res) => {
    try {
        const [rows] = await pool.query("SELECT id, category, description FROM nav_categories ORDER BY sort_order ASC, id ASC");
        res.json({ success: true, categories: rows });
    } catch (err) {
        console.error("Get Categories Error:", err);
        res.json({ success: false, message: "获取分类失败" });
    }
});

app.post('/admin/batch-delete', requireLogin, async (req, res) => {
    try {
        const ids = req.body.ids;
        if (!Array.isArray(ids) || ids.length === 0) {
            return res.json({ success: false, message: "请选择要删除的项" });
        }
        const validIds = ids.map(id => parseInt(id, 10)).filter(id => Number.isFinite(id) && id > 0);
        if (validIds.length === 0) {
            return res.json({ success: false, message: "没有有效的ID" });
        }

        const placeholders = validIds.map(() => '?').join(',');
        const [rows] = await pool.query(`SELECT id, title, icon FROM nav_links WHERE id IN (${placeholders})`, validIds);
        const titlesMap = {};
        const iconsMap = {};
        rows.forEach(r => {
            titlesMap[r.id] = r.title;
            iconsMap[r.id] = r.icon;
        });

        await pool.execute(`DELETE FROM nav_links WHERE id IN (${placeholders})`, validIds);

        // 删除关联文件
        validIds.forEach(id => {
            const icon = iconsMap[id];
            if (icon && icon.startsWith('/icons/')) {
                const filepath = path.join('public', icon);
                if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
            }
            const title = titlesMap[id] || '未找到网站标题';
            logAction(req, 'BATCH_DELETE_LINK', `批量删除网址 ID:${id} (${title})`);
        });

        res.json({ success: true, message: "选中的网址已删除" });
    } catch (err) {
        console.error("Batch Delete Error:", err);
        res.json({ success: false, message: "批量删除失败" });
    }
});

// 新增：批量获取在线favicon图标的API - 使用单线程同步处理
app.post('/api/batch-fetch-icons', requireLogin, async (req, res) => {
    try {
        // 立即返回响应，不等待处理
        res.json({ success: true, message: '后台获取图标中，请稍后刷新查看' });

        // 异步启动处理
        setImmediate(async () => {
            const [rows] = await pool.query("SELECT id, url FROM nav_links WHERE icon IS NULL OR icon = ''");
            const total = rows.length;
            let successCount = 0;

            // 同步处理函数
            const processIcon = async (row) => {
                const favUrl = row.url.startsWith('http') ? row.url : 'http://' + row.url;
                const m = favUrl.match(/^https?:\/\/[^\/]+/i);
                if (!m) return;

                const iconUrl = m[0] + '/favicon.ico';

                try {
                    const response = await fetch(iconUrl, { timeout: 5000 });
                    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return;
                    const buffer = await response.arrayBuffer();
                    if (buffer.byteLength > 102400) return; // 超出100KB直接跳过，防止缓冲区过大

                    // 保存
                    const ext = 'ico';
                    const filename = crypto.randomBytes(16).toString('hex') + '.' + ext;
                    const filepath = path.join('public', 'icons', filename);
                    await fs.promises.writeFile(filepath, Buffer.from(buffer));

                    // 更新数据库
                    const iconPath = '/icons/' + filename;
                    await pool.query("UPDATE nav_links SET icon = ? WHERE id = ?", [iconPath, row.id]);
                    successCount++;
                } catch (e) {
                    // 不中断循环，继续获取
                    console.error(`Failed to fetch icon for ${row.id}:`, e);
                }
            };

            // 逐个同步执行
            for (const row of rows) {
                await processIcon(row);
            }

            logAction(req, 'BATCH_FETCH_ICONS', `批量获取图标: ${successCount}/${total} 个成功`);
            console.log(`Batch fetch icons completed: ${successCount}/${total}`);
        });
    } catch (err) {
        console.error("Batch Fetch Icons Error:", err);
        res.json({ success: false, message: '启动失败' });
    }
});

app.get('/logout', (req, res) => {
    // if (req.session.user) {
    //     logAction(req, 'LOGOUT', '用户退出登录');
    // }
    req.session.destroy();
    res.redirect('/');
});

// 新增：404 处理中间件 - 放在所有路由之后
app.use((req, res) => {
    res.status(404).render('404');
});

const PORT = config.server.port;
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
