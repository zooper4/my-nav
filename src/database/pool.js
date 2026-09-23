const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('../../configManager');

let poolInstance = null;

function initPool() {
    if (poolInstance) return poolInstance;

    console.log(`[DB Pool] 创建连接池: ${config.mysql.host}:${config.mysql.port}/${config.mysql.database}`);
    
    poolInstance = require('mysql2/promise').createPool({
        host: config.mysql.host,
        port: config.mysql.port,
        user: config.mysql.user,
        password: config.mysql.password,
        database: config.mysql.database,
        ...config.mysql.pool,
    });

    // Listen for pool connection errors
    poolInstance.on('error', (err) => {
        console.error(`[DB Pool] 连接错误: ${err.message}`);
    });

    // Validate connection
    poolInstance.query('SELECT 1')
        .then(() => {
            console.log('[DB Pool] 连接测试成功');
        })
        .catch(err => {
            console.error(`[DB Pool] 连接测试失败: ${err.message}`);
        });

    return poolInstance;
}

// Module-level singleton - all imports get the same pool
const pool = initPool();

module.exports = { pool };
