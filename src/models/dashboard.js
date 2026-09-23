const pool = require('../database/pool').createPool();

async function getStats() {
    const results = {};

    const [linkCount] = await pool.query('SELECT COUNT(*) as count FROM nav_links');
    results.totalLinks = linkCount[0].count;

    const [todayClicks] = await pool.query(
        'SELECT SUM(clicks) as total FROM nav_links WHERE DATE(update_time) = CURDATE()'
    );
    results.todayClicks = todayClicks[0].total || 0;

    const [allClicks] = await pool.query('SELECT SUM(clicks) as total FROM nav_links');
    results.totalClicks = allClicks[0].total || 0;

    const [pendingRequests] = await pool.query(
        "SELECT COUNT(*) as count FROM nav_requests WHERE status = 'pending'"
    );
    results.pendingRequests = pendingRequests[0].count;

    const [categoryCount] = await pool.query('SELECT COUNT(*) as count FROM nav_categories');
    results.totalCategories = categoryCount[0].count;

    const [recentLinks] = await pool.query(
        'SELECT a.id, a.title, a.url, c.category, a.clicks, a.create_time FROM nav_links a LEFT JOIN nav_categories c ON a.category_id = c.id ORDER BY a.create_time DESC LIMIT 10'
    );
    results.recentLinks = recentLinks;

    const [topClicked] = await pool.query(
        'SELECT a.id, a.title, a.url, c.category, a.clicks FROM nav_links a LEFT JOIN nav_categories c ON a.category_id = c.id WHERE a.clicks > 0 ORDER BY a.clicks DESC LIMIT 10'
    );
    results.topClicked = topClicked;

    const [recentLogs] = await pool.query(
        'SELECT * FROM nav_logs ORDER BY create_time DESC LIMIT 10'
    );
    results.recentLogs = recentLogs;

    return results;
}

module.exports = { getStats };
