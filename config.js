module.exports = {
    server: {
        port: parseInt(process.env.PORT || '3000', 10),
        sessionSecret: process.env.SESSION_SECRET ||
    },
    mysql: {
        host: process.env.DB_HOST,
        port: parseInt(process.env.DB_PORT || '3306', 10),
        user: process.env.DB_USER || 'mynav',
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        pool: {
            waitForConnections: true,
            connectionLimit: 10,
            maxIdle: 10,
            idleTimeout: 60000,
            queueLimit: 0,
            enableKeepAlive: true,
            keepAliveInitialDelay: 0
        }
    },
    upload: {
        dest: process.env.UPLOAD_DIR || 'uploads/',
        limits: {
            fileSize: parseInt(process.env.UPLOAD_MAX_BYTES || String(2 * 1024 * 1024), 10)
        }
    },
    upload_icon: {
        dest: process.env.UPLOAD_ICON_DIR || 'public/icons/',
        limits: {
            fileSize: parseInt(process.env.UPLOAD_ICON_MAX_BYTES || String(5 * 1024 * 1024), 10)
        }
    }
};
