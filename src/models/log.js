const pool = require('../database/pool').createPool();

const LIMIT = 20;
const RETENTION_DAYS = 90;

/**
 * Paginate logs with optional filters.
 * @param {object} opts - { page, username?, action?, startDate?, endDate? }
 */
async function paginate(opts = {}) {
    const page = opts.page || 1;
    const limit = LIMIT;
    const offset = (page - 1) * limit;

    const whereClauses = [];
    const params = [];

    if (opts.username) {
        whereClauses.push('username LIKE ?');
        params.push(`%${opts.username}%`);
    }
    if (opts.action) {
        whereClauses.push('action = ?');
        params.push(opts.action);
    }
    if (opts.startDate) {
        whereClauses.push('create_time >= ?');
        params.push(opts.startDate);
    }
    if (opts.endDate) {
        whereClauses.push('create_time <= ?');
        params.push(opts.endDate + ' 23:59:59');
    }

    const whereSql = whereClauses.length > 0 ? 'WHERE ' + whereClauses.join(' AND ') : '';

    const [countRows] = await pool.query(
        `SELECT COUNT(*) as count FROM nav_logs ${whereSql}`,
        params,
    );
    const totalCount = countRows[0].count;
    const totalPages = Math.ceil(totalCount / limit) || 1;

    const [rows] = await pool.query(
        `SELECT * FROM nav_logs ${whereSql} ORDER BY create_time DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset],
    );

    return { logs: rows, totalCount, currentPage: page, totalPages };
}

/**
 * Get distinct action types for filter dropdown.
 */
async function getActions() {
    const [rows] = await pool.query('SELECT DISTINCT action FROM nav_logs ORDER BY action');
    return rows.map(r => r.action);
}

/**
 * Get distinct usernames for filter dropdown.
 */
async function getUsers() {
    const [rows] = await pool.query(
        'SELECT DISTINCT username FROM nav_logs WHERE username IS NOT NULL ORDER BY username',
    );
    return rows.map(r => r.username);
}

/**
 * Delete logs older than RETENTION_DAYS. Returns count of deleted rows.
 */
async function cleanupOld() {
    const [result] = await pool.execute(
        'DELETE FROM nav_logs WHERE create_time < DATE_SUB(NOW(), INTERVAL ? DAY)',
        [RETENTION_DAYS],
    );
    return result.affectedRows;
}

module.exports = { paginate, getActions, getUsers, cleanupOld };
