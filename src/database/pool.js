const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('../../configManager');

function createPool() {
    return require('mysql2/promise').createPool({
        host: config.mysql.host,
        port: config.mysql.port,
        user: config.mysql.user,
        password: config.mysql.password,
        database: config.mysql.database,
        ...config.mysql.pool,
    });
}

module.exports = { createPool };
