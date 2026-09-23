module.exports = {
    server: {
        port: 3000,
        sessionSecret: 'ENC(e4222a5023af924eb15b83333b449ed9253322eae770e09aa0a6e9fdd12b80f1827aa5fcbd01b9ec06b3d6deb296649d4aa4412931bf4078adbbccc3cfed6973)',
    },
    mysql: {
        host: 'localhost',
        port: 3306,
        user: 'ENC(0382588af2b8d85d8cc93d8b5b5cc415fb79ce099ece8c64c43777e412aff29d)',
        password: 'ENC(5fbc99e7784efbf937a514175463f7bbcad45c4f8b47883f53382c544524593a)',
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
