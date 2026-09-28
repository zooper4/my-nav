const { pool } = require('../database/pool');

const LIMIT = 10;

const SORT_ORDERS = {
    id_desc: 'a.id DESC',
    clicks_asc: 'a.clicks ASC, a.id DESC',
    clicks_desc: 'a.clicks DESC, a.id DESC',
};

async function paginateLinks(page, search, sort) {
    page = page || 1;
    const offset = (page - 1) * LIMIT;
    const order = SORT_ORDERS[sort] || SORT_ORDERS.id_desc;

    let whereClause = '';
    let params = [];
    if (search) {
        whereClause = ' WHERE a.title LIKE ? OR c.category LIKE ? OR a.url LIKE ?';
        params = ['%' + search + '%', '%' + search + '%', '%' + search + '%'];
    }

    const countSql = 'SELECT COUNT(*) as count FROM nav_links a LEFT JOIN nav_categories c ON a.category_id = c.id' + whereClause;
    const [countRows] = await pool.query(countSql, params);
    const totalCount = countRows[0].count;
    const totalPages = Math.ceil(totalCount / LIMIT) || 1;

    const linksSql = 'SELECT a.id, a.title, a.url, a.icon, a.clicks, a.create_time, c.category, c.id as category_id FROM nav_links a LEFT JOIN nav_categories c ON a.category_id = c.id' + whereClause + ' ORDER BY ' + order + ' LIMIT ? OFFSET ?';
    const [links] = await pool.query(linksSql, [...params, LIMIT, offset]);

    console.log(`[Model:Link] 分页查询: 第${page}页, ${links.length}/${totalCount} 条${search ? `, 搜索: ${search}` : ''}${sort ? `, 排序: ${sort}` : ''}`);
    return { links, totalCount, currentPage: page, totalPages };
}

async function getAll() {
    const [rows] = await pool.query(
        'SELECT a.id, a.title, a.url, a.icon, b.category, a.clicks, a.create_time, a.update_time, b.isRecommend FROM nav_links a LEFT JOIN nav_categories b ON a.category_id = b.id WHERE b.visibility = 1 ORDER BY b.sort_order ASC, a.clicks DESC, a.id ASC'
    );
    console.log(`[Model:Link] 获取全部: ${rows.length} 条`);
    return rows;
}

async function add(title, url, icon, categoryId) {
    await pool.execute(
        'INSERT INTO nav_links (title, url, icon, category_id) VALUES (?, ?, ?, ?)',
        [title, url, icon || '', categoryId || null]
    );
    console.log(`[Model:Link] 新增: ${title} -> ${url}`);
}

async function update(id, title, url, icon, categoryId) {
    await pool.execute(
        'UPDATE nav_links SET title = ?, url = ?, icon = ?, category_id = ? WHERE id = ?',
        [title, url, icon || '', categoryId || null, id]
    );
    console.log(`[Model:Link] 更新: ID${id} ${title}`);
}

async function getById(id) {
    const [rows] = await pool.query('SELECT * FROM nav_links WHERE id = ?', [id]);
    return rows[0] || null;
}

async function getByIds(ids) {
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(',');
    const [rows] = await pool.query(
        'SELECT id, title, icon FROM nav_links WHERE id IN (' + placeholders + ')', ids
    );
    console.log(`[Model:Link] 批量获取: ${rows.length}/${ids.length} 个`);
    return rows;
}

async function deleteById(id) {
    await pool.execute('DELETE FROM nav_links WHERE id = ?', [id]);
    console.log(`[Model:Link] 删除: ID${id}`);
}

async function deleteByIds(ids) {
    if (!ids.length) return;
    const placeholders = ids.map(() => '?').join(',');
    await pool.execute('DELETE FROM nav_links WHERE id IN (' + placeholders + ')', ids);
    console.log(`[Model:Link] 批量删除: ${ids.length} 个`);
}

async function clickById(id) {
    const [rows] = await pool.query('SELECT url FROM nav_links WHERE id = ?', [id]);
    if (!rows.length || !rows[0].url) return null;

    let targetUrl = rows[0].url;
    if (!targetUrl.match(/^https?:\/\//i)) targetUrl = 'http://' + targetUrl;
    return targetUrl;
}

async function incrementClicks(id) {
    await pool.execute('UPDATE nav_links SET clicks = clicks + 1 WHERE id = ?', [id]);
}

async function getWithoutIcon() {
    const [rows] = await pool.query("SELECT id, url FROM nav_links WHERE icon IS NULL OR icon = ''");
    console.log(`[Model:Link] 无图标链接: ${rows.length} 个`);
    return rows;
}

async function setIcon(id, iconPath) {
    await pool.execute('UPDATE nav_links SET icon = ? WHERE id = ?', [iconPath, id]);
    console.log(`[Model:Link] 设置图标: ID${id} -> ${iconPath}`);
}

async function exportAll() {
    const [rows] = await pool.query(
        'SELECT c.category, a.title, a.url, a.icon FROM nav_links a LEFT JOIN nav_categories c ON a.category_id = c.id ORDER BY a.id DESC'
    );
    console.log(`[Model:Link] 导出全部: ${rows.length} 条`);
    return rows;
}

module.exports = {
    paginateLinks,
    getAll,
    add,
    update,
    getById,
    getByIds,
    deleteById,
    deleteByIds,
    clickById,
    incrementClicks,
    getWithoutIcon,
    setIcon,
    exportAll,
};
