module.exports = {
    server: {
        port: 3000,
        sessionSecret: 'ENC(3c6c8b80d63c9f2726f9422fd5425c25b6cf1caac34f7329c9f02b897e7eec42)',
    },
    mysql: {
        host: 'localhost',
        port: 3306,
        user: 'ENC(29e70f882508429e6abdece7d818d3c866e86ed72d818cfa8e5b045adf6ab7a2)',
        password: 'ENC(e68a98cf46d08d75a2f2d0894e1627f865da2439014a77b03efbf2c97ffdd2f5)',
        database: 'mynav',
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
        dest: 'uploads/',
        limits: {
            fileSize: 2 * 1024 * 1024
        }
    },
    upload_icon: {
        dest: 'public/icons/',
        limits: {
            fileSize: 5 * 1024 * 1024
        }
    }
};
