module.exports = {
    server: {
        port: 3000,
        sessionSecret: 'ENC(d46fd06dc002d259a92ae6aa809b6cc6a77678600fca744bae112dd105986187)',
    },
    mysql: {
        host: 'localhost',
        port: 3306,
        user: 'ENC(b9d40ec765d3666d5d7a51de04eef6146166625fa8d3dc94f03e5292f31cb881)',
        password: 'ENC(f1bb4b352de4da8b6172c9da51e2280dfbae973953470402562fa3f9691e5d22)',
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
