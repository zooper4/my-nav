const fs = require('fs');
const path = require('path');
const { createPool } = require('./pool');

async function migrate(pool) {
    const initDir = path.join(__dirname, '../../init');
    const files = fs.readdirSync(initDir)
        .filter(f => f.endsWith('.sql'))
        .sort();

    for (const file of files) {
        let sql = fs.readFileSync(path.join(initDir, file), 'utf-8');
        // Remove -- comments but keep newlines
        sql = sql.replace(/--[^\n]*/g, '');
        // Split on semicolons
        const statements = sql.split(';').filter(s => s.trim().length > 0);

        for (const stmt of statements) {
            const trimmed = stmt.trim();
            if (!trimmed) continue;
            try {
                await pool.query(trimmed);
            } catch (err) {
                if (err.code === 'ER_DUP_FIELDNAME' || err.code === 'ER_TABLE_EXISTS_ERROR'
                    || err.code === 'ER_DUP_KEYNAME' || err.code === 'ER_WRONG_SUB_KEY') {
                    continue;
                }
                throw err;
            }
        }
    }
}

module.exports = { migrate };
