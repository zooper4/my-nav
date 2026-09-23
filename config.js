module.exports = {
    server: {
        port: 3000,
        sessionSecret: 'ENC(3ab9b5d00354f8d23ba9357b9161e89e8d8f2403beaba98d015aee4a2e03127a2d4667d05a5b9d0dd9b750b15c6969b35d885da002d1890dfa4d341e805d288a)',
    },
    mysql: {
        host: 'localhost',
        port: 3306,
        user: 'ENC(b5498cbb114fe67ef9174cbd729631b7cf06088dd3923fa99972b3833420e22f)',
        password: 'ENC(9934119071c0cc75963be2bf5652e75d891dc273306567c60a7ab2cd7dd6ff61)',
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
