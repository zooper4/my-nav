const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bodyParser = require('body-parser');
const session = require('express-session');
const path = require('path');
const crypto = require('crypto'); // 引入 crypto 模块
const fs = require('fs'); // 引入文件系统模块
const https = require('https');
const http = require('http');
const { URL } = require('url');
const multer = require('multer'); // 引入 multer

const app = express();
const db = new sqlite3.Database('./nav.db');
// 修改：配置上传中间件，增加大小限制 (2MB)
const upload = multer({
    dest: 'uploads/',
    limits: { fileSize: 2 * 1024 * 1024 } // 2MB limit
});

// Middleware
app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json()); // 新增：解析 JSON 请求体，用于批量删除
app.use(session({
    secret: 'secret-key',
    resave: false,
    saveUninitialized: true
}));

// 辅助函数：生成 SHA256
function sha256(text) {
    return crypto.createHash('sha256').update(text).digest('hex');
}

// 辅助函数：生成随机盐
function generateSalt() {
    return crypto.randomBytes(16).toString('hex');
}

// 核心安全逻辑：计算最终的一致性哈希
// 逻辑：StorageHash = SHA256( FrontendHash + Salt )
// inputHash 是前端传来的 SHA256(明文密码)，或者是后端模拟前端算出的 Hash
function computeBackendHash(inputHash, salt) {
    return sha256(inputHash + salt);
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

// 修改：图标处理函数 - 仅保留本地逻辑，移除网络下载
async function processIcon(iconUrl, siteUrl = '') {
    // 如果为空，直接返回
    if (!iconUrl) return '';

    // 如果已经是本地路径（以 /icons/ 开头），直接返回
    if (iconUrl.startsWith('/icons/')) return iconUrl;

    // 如果是 http/https 开头的 URL，直接返回原链接（前端渲染时自行加载，后端不代理下载）
    // 或者根据需求，如果您希望“不再从互联网获取”，也可以在这里返回 '' 让前端显示默认占位符
    // 这里保留原链接让浏览器自行尝试加载是比较合理的“不代理”做法。
    // 如果您的意思是“彻底不显示网络图标”，可以直接 return '';
    return iconUrl;
}

// Database Init
db.serialize(() => {
    db.run("CREATE TABLE IF NOT EXISTS links (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, url TEXT, icon TEXT, category TEXT, tags TEXT, clicks INTEGER DEFAULT 0, create_time DATETIME DEFAULT CURRENT_TIMESTAMP, update_time DATETIME DEFAULT CURRENT_TIMESTAMP)");

    // users 表增加 salt 字段，初始创建时包含
    db.run("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT, password TEXT, salt TEXT, create_time DATETIME DEFAULT CURRENT_TIMESTAMP, update_time DATETIME DEFAULT CURRENT_TIMESTAMP)");

    db.run("CREATE TABLE IF NOT EXISTS daily_clicks (link_id INTEGER, date TEXT, count INTEGER, create_time DATETIME DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (link_id, date))");
    db.run("CREATE TABLE IF NOT EXISTS requests (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, url TEXT, category TEXT, description TEXT, timestamp INTEGER, status TEXT DEFAULT 'pending')");

    // 日志表
    db.run("CREATE TABLE IF NOT EXISTS logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, action TEXT, details TEXT, ip TEXT, timestamp INTEGER)");

    // Migration: 检查 links 表
    db.all("PRAGMA table_info(links)", (err, rows) => {
        const columns = rows.map(r => r.name);
        if (!columns.includes('tags')) {
            db.run("ALTER TABLE links ADD COLUMN tags TEXT");
        }
        if (!columns.includes('clicks')) {
            db.run("ALTER TABLE links ADD COLUMN clicks INTEGER DEFAULT 0");
        }
    });

    // Migration: 检查 users 表是否包含 salt，如果没有则添加
    db.all("PRAGMA table_info(users)", (err, rows) => {
        const columns = rows.map(r => r.name);
        if (!columns.includes('salt')) {
            db.run("ALTER TABLE users ADD COLUMN salt TEXT");
            console.log("Migration: Added 'salt' column to users table.");
            // 注意：存量明文密码在升级后将无法直接登录，建议重置或通知管理员处理
        }
    });

    // Check and Insert default admin
    db.get("SELECT * FROM users WHERE username = 'admin'", (err, row) => {
        if (!row) {
            // 默认密码 123456
            // 前端计算: sha256('123456')
            const clientHash = sha256('123456');
            const salt = generateSalt();
            const dbHash = computeBackendHash(clientHash, salt);

            db.run("INSERT INTO users (username, password, salt) VALUES ('admin', ?, ?)", [dbHash, salt]);
            console.log("Default admin created (password: 123456)");
        }
    });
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
    const timestamp = Date.now();

    db.run("INSERT INTO logs (user_id, username, action, details, ip, timestamp) VALUES (?, ?, ?, ?, ?, ?)",
        [userId, username, action, details, clientIp, timestamp],
        (err) => {
            if (err) console.error("Logging error:", err);
        }
    );
}

// 登录认证校验函数
const requireLogin = (req, res, next) => {
    if (req.session.user) {
        res.locals.currentUser = req.session.user;
        next();
    } else {
        res.redirect('/login');
    }
};

// 超管登录认证校验函数
const requireSuperAdmin = (req, res, next) => {
    if (req.session.user && req.session.user.username === 'admin') {
        next();
    } else {
        res.send('<script>alert("权限不足：只有超级管理员(admin)可以访问此页面"); window.location.href="/admin";</script>');
    }
};

// 首页路由
app.get('/', (req, res) => {
    // 获取客户端 IP
    let clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    // 处理 IPv6 映射的 IPv4 地址 (::ffff:127.0.0.1)
    if (clientIp && clientIp.substr(0, 7) == "::ffff:") {
        clientIp = clientIp.substr(7);
    }
    const dateObj = new Date();
    const today = dateObj.getFullYear() + '-' + (dateObj.getMonth() + 1).toString().padStart(2, '0') + '-' + dateObj.getDate().toString().padStart(2, '0');

    db.all("SELECT * FROM links", (err, rows) => {
        db.all("SELECT link_id, count FROM daily_clicks WHERE date = ?", [today], (err, dailyRows) => {
            const dailyMap = {};
            if (dailyRows) {
                dailyRows.forEach(r => dailyMap[r.link_id] = r.count);
            }
            rows.forEach(link => {
                link.today_clicks = dailyMap[link.id] || 0;
            });
            const categories = {};
            const topLinks = [...rows].sort((a, b) => (b.clicks || 0) - (a.clicks || 0)).slice(0, 10);
            if (topLinks.length > 0) {
                categories['常用推荐'] = topLinks;
            }
            rows.forEach(row => {
                if (!categories[row.category]) categories[row.category] = [];
                categories[row.category].push(row);
            });
            res.render('index', { categories, clientIp });
        });
    });
});

// 申请新增网址路由
app.get('/request', (req, res) => {
    res.render('request');
});

app.post('/request', (req, res) => {
    // 安全处理：清洗输入
    let { title, url, category, description } = req.body;
    title = sanitizeStr(title, 50);
    url = sanitizeUrl(url, 500);
    category = sanitizeStr(category, 50);
    description = sanitizeStr(description, 500);

    const timestamp = Date.now();

    if (!title || !url) return res.send('<script>alert("请填写必要信息");history.back();</script>');

    // 安全处理：URL 校验
    if (!isValidUrl(url)) {
        return res.send('<script>alert("提交的 URL 包含不安全内容");history.back();</script>');
    }

    db.run("INSERT INTO requests (title, url, category, description, timestamp) VALUES (?, ?, ?, ?, ?)",
        [title, url, category, description, timestamp],
        (err) => {
            if (err) return res.status(500).send("服务器错误");
            res.send("<script>alert('您的申请已提交，等待管理员审核。'); window.location.href='/';</script>");
        }
    );
});

// 网址计数及跳转路由
app.get('/click/:id', (req, res) => {
    const idNum = parseInt(req.params.id, 10);
    if (!Number.isFinite(idNum) || idNum <= 0) return res.redirect('/');
    const now = Date.now();
    const dateObj = new Date();
    const today = dateObj.getFullYear() + '-' + (dateObj.getMonth() + 1).toString().padStart(2, '0') + '-' + dateObj.getDate().toString().padStart(2, '0');
    if (!req.session.clickedLinks) req.session.clickedLinks = {};
    const lastClickTime = req.session.clickedLinks[idNum];

    db.get("SELECT url FROM links WHERE id = ?", [idNum], (err, row) => {
        if (err || !row || !row.url) return res.redirect('/');
        let targetUrl = row.url;
        if (!targetUrl.match(/^https?:\/\//i)) targetUrl = 'http://' + targetUrl;
        if (lastClickTime && (now - lastClickTime < 10000)) return res.redirect(targetUrl);
        req.session.clickedLinks[idNum] = now;
        db.serialize(() => {
            db.run("UPDATE links SET clicks = clicks + 1 WHERE id = ?", [idNum]);
            db.get("SELECT count FROM daily_clicks WHERE link_id = ? AND date = ?", [idNum, today], (err, row) => {
                if (row) {
                    db.run("UPDATE daily_clicks SET count = count + 1 WHERE link_id = ? AND date = ?", [idNum, today]);
                } else {
                    db.run("INSERT INTO daily_clicks (link_id, date, count) VALUES (?, ?, 1)", [idNum, today]);
                }
            });
        });
        res.redirect(targetUrl);
    });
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
app.post('/login', (req, res) => {
    // 对用户名进行严格清洗
    const username = sanitizeStr(req.body.username || '', 50);
    // 此时接收到的 password 应该是前端计算好的 SHA256 哈希值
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

    db.get("SELECT * FROM users WHERE username = ?", [username], (err, row) => {
        let isValid = false;

        if (row) {
            // 兼容性判断：如果数据库里没有salt（旧数据），或者密码不是sha256长度（旧明文）
            // 注意：如果密码是旧明文，前端传来的却是hash，这里肯定匹配不上，属于预期内的“强制升级导致失效”
            // 只有正确的哈希+盐匹配才能通过
            if (row.salt) {
                const computedHash = computeBackendHash(clientHash, row.salt);
                if (computedHash === row.password) {
                    isValid = true;
                }
            } else {
                // 如果是极老版本的无盐明文密码，出于安全，这里建议直接拒绝，
                // 或者在这里简单比对 row.password === clientHash (但这要求前端此时传明文，会破坏逻辑统一性)
                // 简单起见，这里只处理新安全逻辑。旧账号需管理员重置。
                console.warn(`User ${username} has legacy password format, login rejected.`);
            }
        }

        if (isValid) {
            req.session.user = { id: row.id, username: row.username };
            delete req.session.captcha;
            logAction(req, 'LOGIN', '用户登录成功'); // 记录登录日志
            if (isJson) {
                return res.json({ success: true, redirectUrl: '/admin' });
            }
            res.redirect('/admin');
        } else {
            return respondError('用户名或密码错误');
        }
    });
});

// 自助重置密码
app.post('/login/reset', (req, res) => {
    const username = sanitizeStr(req.body.username || '', 50);
    const captchaInput = String(req.body.captcha || '').trim();

    if (!req.session.captcha || captchaInput !== req.session.captcha) {
        return res.json({ success: false, message: '验证码错误' });
    }

    if (!username) {
        return res.json({ success: false, message: '请输入用户名' });
    }

    db.get("SELECT * FROM users WHERE username = ?", [username], (err, row) => {
        if (!row) {
            return res.json({ success: false, message: '用户不存在' });
        }

        const clientHash = sha256('123456');
        const salt = generateSalt();
        const dbHash = computeBackendHash(clientHash, salt);

        db.run("UPDATE users SET password = ?, salt = ? WHERE username = ?", [dbHash, salt, username], (err) => {
            if (err) {
                console.error(err);
                return res.json({ success: false, message: '重置失败，服务器错误' });
            }
            logAction(req, 'RESET_PASSWORD', '登录页重置密码: ' + username); // 记录重置密码
            // 重置成功，为了安全消耗掉验证码
            delete req.session.captcha;
            res.json({ success: true, message: '密码已重置，请联系管理员获取新密码！' });
        });
    });
});

// 后端管理首页
app.get('/admin', requireLogin, (req, res) => {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = 10;
    const offset = (page - 1) * limit;
    // 新增：排序参数（默认按ID倒序）
    const sort = ['clicks_desc', 'clicks_asc', 'id_desc'].includes(req.query.sort) ? req.query.sort : 'id_desc';

    // 新增：搜索参数处理
    const search = req.query.search ? sanitizeStr(req.query.search, 50) : '';

    const orderSql = sort === 'clicks_desc' ? 'ORDER BY clicks DESC, id DESC'
        : sort === 'clicks_asc' ? 'ORDER BY clicks ASC, id DESC'
            : 'ORDER BY id DESC';

    // 构建查询条件
    let whereClause = '';
    let params = [];
    if (search) {
        whereClause = " WHERE title LIKE ? OR category LIKE ?";
        params = [`%${search}%`, `%${search}%`];
    }

    const dateObj = new Date();
    const today = dateObj.getFullYear() + '-' + (dateObj.getMonth() + 1).toString().padStart(2, '0') + '-' + dateObj.getDate().toString().padStart(2, '0');

    db.get(`SELECT count(*) as count FROM links ${whereClause}`, params, (err, row) => {
        if (err) {
            console.error(err);
            return res.render('admin', { links: [], currentPath: '/admin', currentPage: 1, totalPages: 1, sort, search, keepParams: '' });
        }

        const totalCount = row.count;
        const totalPages = Math.ceil(totalCount / limit) || 1;

        db.all(`SELECT * FROM links ${whereClause} ${orderSql} LIMIT ? OFFSET ?`, [...params, limit, offset], (err, links) => {
            if (err) {
                console.error(err);
                return res.render('admin', { links: [], currentPath: '/admin', currentPage: 1, totalPages: 1, sort, search, keepParams: '' });
            }

            // 构建保留参数字符串(用于分页链接)
            const queryParams = new URLSearchParams();
            if (search) queryParams.set('search', search);
            if (sort !== 'id_desc') queryParams.set('sort', sort);
            const qs = queryParams.toString();
            const keepParams = qs ? `&${qs}` : '';

            if (!links || links.length === 0) {
                return res.render('admin', {
                    links: [],
                    currentPath: '/admin',
                    currentPage: 1,
                    totalPages: 1,
                    sort,
                    search,
                    keepParams
                });
            }

            const ids = links.map(l => l.id);
            const placeholders = ids.map(() => '?').join(',');

            db.all(`SELECT link_id, count FROM daily_clicks WHERE date = ? AND link_id IN (${placeholders})`, [today, ...ids], (err, dailyRows) => {
                const dailyMap = {};
                if (dailyRows) dailyRows.forEach(r => dailyMap[r.link_id] = r.count);
                links.forEach(link => link.today_clicks = dailyMap[link.id] || 0);

                res.render('admin', {
                    links,
                    currentPath: '/admin',
                    currentPage: page,
                    totalPages,
                    sort,
                    search,
                    keepParams
                });
            });
        });
    });
});

// 新增：链接列表 JSON 接口（用于无刷新排序）
app.get('/admin/links', requireLogin, (req, res) => {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = 10;
    const offset = (page - 1) * limit;
    const sort = ['clicks_desc', 'clicks_asc', 'id_desc'].includes(req.query.sort) ? req.query.sort : 'id_desc';
    const search = req.query.search ? sanitizeStr(req.query.search, 50) : '';

    const orderSql = sort === 'clicks_desc' ? 'ORDER BY clicks DESC, id DESC'
        : sort === 'clicks_asc' ? 'ORDER BY clicks ASC, id DESC'
            : 'ORDER BY id DESC';

    // 构建查询条件
    let whereClause = '';
    let params = [];
    if (search) {
        whereClause = " WHERE title LIKE ? OR category LIKE ?";
        params = [`%${search}%`, `%${search}%`];
    }

    const dateObj = new Date();
    const today = dateObj.getFullYear() + '-' + (dateObj.getMonth() + 1).toString().padStart(2, '0') + '-' + dateObj.getDate().toString().padStart(2, '0');

    db.get(`SELECT count(*) as count FROM links ${whereClause}`, params, (err, row) => {
        if (err) return res.json({ success: false, message: 'DB_ERROR' });

        const totalCount = row.count || 0;
        const totalPages = Math.ceil(totalCount / limit) || 1;

        db.all(`SELECT * FROM links ${whereClause} ${orderSql} LIMIT ? OFFSET ?`, [...params, limit, offset], (err2, links = []) => {
            if (err2) return res.json({ success: false, message: 'DB_ERROR' });

            if (links.length === 0) {
                return res.json({ success: true, links: [], currentPage: page, totalPages, sort, search });
            }

            const ids = links.map(l => l.id);
            const placeholders = ids.map(() => '?').join(',');
            db.all(`SELECT link_id, count FROM daily_clicks WHERE date = ? AND link_id IN (${placeholders})`, [today, ...ids], (err3, dailyRows = []) => {
                const dailyMap = {};
                dailyRows.forEach(r => dailyMap[r.link_id] = r.count);
                links.forEach(link => link.today_clicks = dailyMap[link.id] || 0);

                res.json({ success: true, links, currentPage: page, totalPages, sort, search });
            });
        });
    });
});

// 网址收录审批
app.get('/admin/requests', requireLogin, (req, res) => {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = 10;
    const offset = (page - 1) * limit;

    db.get("SELECT count(*) as count FROM requests", (err, row) => {
        const totalCount = row ? row.count : 0;
        const totalPages = Math.ceil(totalCount / limit) || 1;

        db.all("SELECT * FROM requests ORDER BY timestamp DESC LIMIT ? OFFSET ?", [limit, offset], (err, rows) => {
            res.render('admin', {
                requests: rows || [],
                currentPath: '/admin/requests',
                currentPage: page,
                totalPages: totalPages
            });
        });
    });
});

app.get('/admin/users', requireLogin, requireSuperAdmin, (req, res) => {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = 10;
    const offset = (page - 1) * limit;

    db.get("SELECT count(*) as count FROM users", (err, row) => {
        const totalCount = row ? row.count : 0;
        const totalPages = Math.ceil(totalCount / limit) || 1;

        // 注意：这里我们不需要分页特别复杂，但为了统一体验还是加上
        db.all("SELECT id, username FROM users LIMIT ? OFFSET ?", [limit, offset], (err, rows) => {
            if (err) return res.redirect('/admin');
            res.render('admin', {
                users: rows,
                currentPath: '/admin/users',
                currentPage: page,
                totalPages: totalPages
            });
        });
    });
});

// 用户操作日志
app.get('/admin/logs', requireLogin, requireSuperAdmin, (req, res) => {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = 20; // 日志每页显示多一点
    const offset = (page - 1) * limit;

    db.get("SELECT count(*) as count FROM logs", (err, row) => {
        const totalCount = row ? row.count : 0;
        const totalPages = Math.ceil(totalCount / limit) || 1;

        db.all("SELECT * FROM logs ORDER BY timestamp DESC LIMIT ? OFFSET ?", [limit, offset], (err, rows) => {
            if (err) return res.redirect('/admin');
            res.render('admin', {
                logs: rows || [],
                currentPath: '/admin/logs',
                currentPage: page,
                totalPages: totalPages
            });
        });
    });
});

// 更改用户密码--用户修改密码触发
app.get('/admin/password', requireLogin, (req, res) => {
    // Change: Render 'admin' with flag
    res.render('admin', { showChangePassword: true, currentPath: '/admin/password' });
});

// 处理更改密码请求
app.post('/admin/password', requireLogin, (req, res) => {
    const { oldPassword, newPassword } = req.body;
    const userId = req.session.user.id;

    if (!oldPassword || !newPassword) {
        return res.json({ success: false, message: "请输入旧密码和新密码" });
    }

    db.get("SELECT * FROM users WHERE id = ?", [userId], (err, user) => {
        if (err || !user) {
            return res.json({ success: false, message: "用户异常" });
        }

        // 验证旧密码：此时 oldPassword 已经是前端传来的哈希值
        const computedOldHash = computeBackendHash(oldPassword, user.salt);
        if (computedOldHash !== user.password) {
            return res.json({ success: false, message: "旧密码错误" });
        }

        // 生成新盐和新哈希
        const newSalt = generateSalt();
        // newPassword 也是前端传来的哈希值
        const newDbHash = computeBackendHash(newPassword, newSalt);

        db.run("UPDATE users SET password = ?, salt = ? WHERE id = ?", [newDbHash, newSalt, userId], (err) => {
            if (err) {
                console.error(err);
                return res.json({ success: false, message: "修改失败，服务器错误" });
            }
            logAction(req, 'CHANGE_PASSWORD', '修改自己的密码'); // 记录修改密码
            // 修改成功后不再强制登出，直接返回成功信息
            res.json({ success: true, message: "密码修改成功" });
        });
    });
});

// 添加新用户
app.post('/admin/users/add', requireLogin, requireSuperAdmin, (req, res) => {
    let { username, password } = req.body;
    username = sanitizeStr(username, 50);

    if (username && password) {
        // 第一步：模拟前端哈希 (sha256(plain))
        const clientHash = sha256(password);
        // 第二步：生成盐
        const salt = generateSalt();
        // 第三步：计算后端存储哈希
        const dbHash = computeBackendHash(clientHash, salt);

        db.run("INSERT INTO users (username, password, salt) VALUES (?, ?, ?)", [username, dbHash, salt], (err) => {
            logAction(req, 'ADD_USER', `添加管理员: ${username}`); // 记录添加用户
            res.redirect('/admin/users');
        });
    } else {
        res.redirect('/admin/users');
    }
});

// 删除用户
app.post('/admin/users/delete', requireLogin, requireSuperAdmin, (req, res) => {
    const id = parseInt(req.body.id);
    if (id && id !== req.session.user.id) {
        // 先查后删以记录用户名
        db.get("SELECT username FROM users WHERE id = ?", [id], (err, row) => {
            const targetName = row ? row.username : "Unknown ID:" + id;
            db.run("DELETE FROM users WHERE id = ?", [id], (err) => {
                logAction(req, 'DELETE_USER', `删除管理员: ${targetName}`); // 记录删除用户
                res.redirect('/admin/users');
            });
        });
    } else {
        res.redirect('/admin/users'); // 不能删除自己
    }
});

// 超管重置用户密码--直接设置新密码即可
app.post('/admin/users/reset-password', requireLogin, requireSuperAdmin, (req, res) => {
    const { id, password } = req.body;
    // password 应该是前端传来的哈希值
    if (!id || !password) {
        return res.json({ success: false, message: "参数错误" });
    }

    // 生成新盐
    const salt = generateSalt();
    // 计算数据库存储哈希
    const dbHash = computeBackendHash(password, salt);

    db.run("UPDATE users SET password = ?, salt = ? WHERE id = ?", [dbHash, salt, id], (err) => {
        if (err) {
            console.error(err);
            return res.json({ success: false, message: "重置失败" });
        }

        // 简单记录ID，如果需要用户名需要额外查询
        logAction(req, 'CHANGE_PASSWORD', `admin更改用户ID:${id} 的密码`);

        res.json({ success: true, message: "该用户密码已重置成功" });
    });
});

// 网址收录申请处理接口
app.post('/admin/requests/handle', requireLogin, (req, res) => {
    const { id, action } = req.body;
    const reqId = parseInt(id, 10);
    if (!reqId) return res.redirect('/admin/requests');
    if (action === 'approve') {
        db.get("SELECT * FROM requests WHERE id = ?", [reqId], (err, row) => {
            if (err || !row) return res.redirect('/admin/requests');
            // 审批时暂不处理图标下载，保持原样，或后续编辑时处理
            db.run("INSERT INTO links (title, url, category, tags, clicks) VALUES (?, ?, ?, ?, 0)",
                [row.title, row.url, row.category || '未分类', ''],
                (insertErr) => {
                    if (!insertErr) {
                        // db.run("DELETE FROM requests WHERE id = ?", [reqId]);
                        db.run("UPDATE requests SET status = 'approved' WHERE id = ?", [reqId]);
                        logAction(req, 'APPROVE_REQUEST', `通过收录申请: ${row.title} (${row.url})`);
                    }
                    res.redirect('/admin/requests');
                }
            );
        });
    } else if (action === 'reject') {
        // 先查后删以记录
        db.get("SELECT title, url FROM requests WHERE id = ?", [reqId], (err, row) => {
            const info = row ? `${row.title}` : `ID:${reqId}`;
            db.run("UPDATE requests SET status = 'rejected' WHERE id = ?", [reqId], (err) => {
                logAction(req, 'REJECT_REQUEST', `拒绝收录申请: ${info}`);
                res.redirect('/admin/requests');
            });
        });
    } else {
        res.redirect('/admin/requests');
    }
});

// 网址新增 - 修改为 async 以支持图标下载
app.post('/admin/add', requireLogin, async (req, res) => {
    // 安全处理：清洗输入
    let { title, url, icon, category, tags } = req.body;
    title = sanitizeStr(title, 50);
    url = sanitizeUrl(url, 500);
    icon = sanitizeUrl(icon, 500);
    category = sanitizeStr(category, 50);
    tags = sanitizeStr(tags, 200);

    // 安全处理：URL 校验
    if (!isValidUrl(url) || !isValidUrl(icon)) {
        return res.send('<script>alert("URL 格式不安全（禁止 javascript: 等协议）");history.back();</script>');
    }

    let finalIcon = icon || '';
    try {
        finalIcon = await processIcon(icon, url);
    } catch (e) {
        console.error("Icon process error:", e);
    }

    db.run("INSERT INTO links (title, url, icon, category, tags) VALUES (?, ?, ?, ?, ?)",
        [title, url, finalIcon, category, tags],
        (err) => {
            logAction(req, 'ADD_LINK', `添加网址: ${title} (${url})`);
            res.redirect('/admin');
        });
});

// 网址更新 - 修改为 async 以支持图标下载
app.post('/admin/update/:id', requireLogin, async (req, res) => {
    const idNum = parseInt(req.params.id, 10);
    if (!Number.isFinite(idNum) || idNum <= 0) return res.redirect('/admin');

    // 安全处理：清洗输入
    let { title, url, icon, category, tags } = req.body;
    title = sanitizeStr(title, 50);
    url = sanitizeUrl(url, 500);
    icon = sanitizeUrl(icon, 500);
    category = sanitizeStr(category, 50);
    tags = sanitizeStr(tags, 200);

    if (!isValidUrl(url) || !isValidUrl(icon)) {
        return res.send('<script>alert("URL 格式不安全");history.back();</script>');
    }

    let finalIcon = icon || '';
    try {
        finalIcon = await processIcon(icon, url);
    } catch (e) {
        console.error("Icon process error:", e);
    }

    db.run("UPDATE links SET title = ?, url = ?, icon = ?, category = ?, tags = ? WHERE id = ?",
        [title, url, finalIcon, category, tags, idNum],
        (err) => {
            logAction(req, 'UPDATE_LINK', `更新网址 ID:${idNum}: ${title}`);
            res.redirect('/admin');
        });
});

app.post('/admin/delete/:id', requireLogin, (req, res) => {
    const idNum = parseInt(req.params.id, 10);
    if (!Number.isFinite(idNum) || idNum <= 0) return res.redirect('/admin');

    // 查询标题用于日志
    db.get("SELECT title FROM links WHERE id=?", [idNum], (err, row) => {
        const title = row ? row.title : 'Unknown';
        db.run("DELETE FROM links WHERE id = ?", [idNum], (err) => {
            logAction(req, 'DELETE_LINK', `删除网址 ID:${idNum} (${title})`);
            res.redirect('/admin');
        });
    });
});

// 新增：TXT 批量导入功能
app.post('/admin/import-txt', requireLogin, upload.single('file'), async (req, res) => {
    if (!req.file) return res.send('<script>alert("请选择文件");history.back();</script>');

    // 安全处理：检查文件过大（multer limits其实已经拦截，这里是双重保险或者处理错误，简单处理）
    // 当前multer配置如果超过大小会抛出错误，会被express捕获，这里主要处理正常流程

    try {
        // 安全处理：读取文件指定编码，防止二进制文件乱读
        const fileContent = fs.readFileSync(req.file.path, 'utf-8');
        const lines = fileContent.split(/\r?\n/);
        let count = 0;

        for (const line of lines) {
            if (!line.trim()) continue;
            // 格式: 类别,标题,url,图标地址
            const parts = line.split(',');
            if (parts.length < 3) continue;

            const category = sanitizeStr(parts[0] || '默认分类', 50);
            const title = sanitizeStr(parts[1], 50);
            const url = sanitizeUrl(parts[2], 500);
            const iconRaw = sanitizeUrl(parts[3] || '', 500);
            const tags = '';

            // 安全处理：校验导入的 URL
            if (title && url && isValidUrl(url) && isValidUrl(iconRaw)) {
                let finalIcon = iconRaw;
                // 处理图标逻辑(如果 iconRaw 是 http 地址，则按 processIcon 逻辑处理)
                try {
                    finalIcon = await processIcon(iconRaw, url);
                } catch (e) { }

                await new Promise((resolve) => {
                    db.run("INSERT INTO links (title, url, category, icon, tags) VALUES (?, ?, ?, ?, ?)",
                        [title, url, category, finalIcon, tags], (err) => {
                            if (!err) count++;
                            resolve();
                        });
                });
            }
        }

        // 清理临时文件
        if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);

        logAction(req, 'IMPORT_TXT', `TXT批量导入数据 ${count} 条`);
        res.send(`<script>alert("成功导入 ${count} 条数据"); location.href="/admin";</script>`);

    } catch (e) {
        console.error(e);
        if (req.file && req.file.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        res.send(`<script>alert("导入失败: ${e.message}"); history.back();</script>`);
    }
});

app.post('/admin/batch-delete', requireLogin, (req, res) => {
    const ids = req.body.ids;
    // console.log(ids);
    if (!Array.isArray(ids) || ids.length === 0) {
        return res.json({ success: false, message: "请选择要删除的项" });
    }
    const validIds = ids.map(id => parseInt(id, 10)).filter(id => Number.isFinite(id) && id > 0);
    if (validIds.length === 0) {
        return res.json({ success: false, message: "没有有效的ID" });
    }

    // 查询标题用于日志
    db.all(`SELECT id, title FROM links WHERE id IN (${validIds.map(() => '?').join(',')})`, validIds, (err, rows) => {
        const titlesMap = {};
        rows.forEach(r => { titlesMap[r.id] = r.title; });

        db.run(`DELETE FROM links WHERE id IN (${validIds.map(() => '?').join(',')})`, validIds, (err) => {
            validIds.forEach(id => {
                const title = titlesMap[id] || '未找到网站标题';
                logAction(req, 'BATCH_DELETE_LINK', `批量删除网址 ID:${id} (${title})`);
            });
            res.json({ success: true, message: "选中的网址已删除" });
        });
    });
});

app.get('/logout', (req, res) => {
    // if (req.session.user) {
    //     logAction(req, 'LOGOUT', '用户退出登录');
    // }
    req.session.destroy();
    res.redirect('/');
});

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
