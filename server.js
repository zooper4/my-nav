const express = require('express');
const bodyParser = require('body-parser');
const session = require('express-session');
const path = require('path');
const config = require('./configManager');
const { pool } = require('./src/database/pool');
const { migrate } = require('./src/database/migrate');
const { initAdmin } = require('./src/models/user');

const publicRoutes = require('./src/routes/public');
const authRoutes = require('./src/routes/auth');
const requestRoutes = require('./src/routes/request');
const adminRoutes = require('./src/routes/admin');
const apiRoutes = require('./src/routes/api');

const app = express();

// Database: ensure tables exist + seed admin user
migrate(pool)
    .then(() => {
        console.log('[DB] 数据库迁移完成');
        return initAdmin();
    })
    .then(() => {
        console.log('[DB] 管理员初始化完成');
    })
    .catch(err => {
        console.error('[DB] 数据库初始化失败:', err.message);
    });

// Middleware
app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(session({
    secret: config.server.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 24 * 60 * 60 * 1000,
    },
}));

// Request timing middleware
app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const duration = Date.now() - start;
        if (duration > 1000) {
            console.log(`[Slow] ${req.method} ${req.path} -> ${res.statusCode} (${duration}ms)`);
        }
    });
    next();
});

// Routes
app.use(publicRoutes);
app.use(authRoutes);
app.use(requestRoutes);
app.use(adminRoutes);
app.use(apiRoutes);

// 404 handler
app.use((req, res) => {
    console.log(`[404] ${req.method} ${req.path}`);
    res.status(404).render('404');
});

const PORT = config.server.port;
const server = app.listen(PORT, () => {
    console.log(`[Server] 启动成功 http://localhost:${PORT}`);
    console.log(`[Server] Node.js ${process.version}`);
});

// Graceful shutdown
async function shutdown(signal) {
    console.log(`[Server] 收到 ${signal} 信号，正在关闭...`);
    server.close(() => {
        pool.end()
            .then(() => console.log('[Server] 数据库连接已关闭'))
            .catch(() => console.log('[Server] 数据库连接关闭异常'));
        process.exit(0);
    });
    setTimeout(() => {
        console.error('[Server] 强制退出 (超时)');
        process.exit(0);
    }, 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
