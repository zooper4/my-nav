const pool = require('../database/pool').createPool();

async function write(userId, username, action, details, ip) {
    try {
        await pool.execute(
            'INSERT INTO nav_logs (user_id, username, action, details, ip) VALUES (?, ?, ?, ?, ?)',
            [userId, username, action, details, ip]
        );
    } catch (err) {
        console.error('Logging error:', err);
    }
}

async function paginate(page) {
    page = page || 1;
    const limit = 20;
    const offset = (page - 1) * limit;

    const [countRows] = await pool.query('SELECT COUNT(*) as count FROM nav_logs');
    const totalCount = countRows[0].count;
    const totalPages = Math.ceil(totalCount / limit) || 1;

    const [rows] = await pool.query(
        'SELECT * FROM nav_logs ORDER BY create_time DESC LIMIT ? OFFSET ?',
        [limit, offset]
    );

    return { logs: rows, totalCount, currentPage: page, totalPages };
}

module.exports = { write, paginate };
