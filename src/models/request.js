const pool = require('../database/pool').createPool();

const LIMIT = 10;

async function paginate(page) {
    page = page || 1;
    const offset = (page - 1) * LIMIT;

    const [countRows] = await pool.query('SELECT COUNT(*) as count FROM nav_requests');
    const totalCount = countRows[0].count;
    const totalPages = Math.ceil(totalCount / LIMIT) || 1;

    const [rows] = await pool.query(
        'SELECT a.id, a.applicant, a.phone, a.title, a.url, c.category, a.description, a.create_time, a.status FROM nav_requests a LEFT JOIN nav_categories c ON a.category_id = c.id ORDER BY create_time DESC LIMIT ? OFFSET ?',
        [LIMIT, offset]
    );

    return { requests: rows, totalCount, currentPage: page, totalPages };
}

async function add(applicant, phone, title, url, categoryId, description) {
    await pool.execute(
        'INSERT INTO nav_requests (applicant, phone, title, url, category_id, description) VALUES (?, ?, ?, ?, ?, ?)',
        [applicant, phone, title, url, categoryId, description]
    );
}

async function getById(id) {
    const [rows] = await pool.query('SELECT * FROM nav_requests WHERE id = ?', [id]);
    return rows[0] || null;
}

async function approve(id) {
    const req = await getById(id);
    if (!req) return;

    await pool.execute(
        'INSERT INTO nav_links (title, url, category_id) VALUES (?, ?, ?)',
        [req.title, req.url, req.category_id]
    );
    await pool.execute("UPDATE nav_requests SET status = 'approved' WHERE id = ?", [id]);
}

async function reject(id) {
    await pool.execute("UPDATE nav_requests SET status = 'rejected' WHERE id = ?", [id]);
}

module.exports = {
    paginate,
    add,
    getById,
    approve,
    reject,
};
