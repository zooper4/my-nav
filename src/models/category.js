const { pool } = require('../database/pool');

const LIMIT = 10;

async function paginate(page) {
    page = page || 1;
    const offset = (page - 1) * LIMIT;

    const [countRows] = await pool.query('SELECT COUNT(*) as count FROM nav_categories');
    const totalCount = countRows[0].count;
    const totalPages = Math.ceil(totalCount / LIMIT) || 1;

    const [rows] = await pool.query(
        'SELECT * FROM nav_categories ORDER BY create_time DESC LIMIT ? OFFSET ?',
        [LIMIT, offset]
    );

    console.log(`[Model:Category] 分页查询: 第${page}页, ${rows.length}/${totalCount} 个`);
    return { categories: rows, totalCount, currentPage: page, totalPages };
}

async function getAll() {
    const [rows] = await pool.query(
        'SELECT id, category, description FROM nav_categories ORDER BY sort_order ASC, id ASC'
    );
    console.log(`[Model:Category] 获取全部: ${rows.length} 个`);
    return rows;
}

async function getVisible() {
    const [rows] = await pool.query(
        'SELECT id, category FROM nav_categories WHERE visibility = 1 ORDER BY sort_order ASC, id ASC'
    );
    console.log(`[Model:Category] 可见分类: ${rows.length} 个`);
    return rows;
}

async function getById(id) {
    const [rows] = await pool.query('SELECT * FROM nav_categories WHERE id = ?', [id]);
    return rows[0] || null;
}

async function add(category, visibility, description, sortOrder, isRecommend) {
    await pool.execute(
        'INSERT INTO nav_categories (category, visibility, description, sort_order, isRecommend) VALUES (?, ?, ?, ?, ?)',
        [category, visibility, description, sortOrder || 0, isRecommend]
    );
    console.log(`[Model:Category] 新增: ${category}`);
}

async function update(id, category, visibility, description, sortOrder, isRecommend) {
    await pool.execute(
        'UPDATE nav_categories SET category = ?, visibility = ?, description = ?, sort_order = ?, isRecommend = ? WHERE id = ?',
        [category, visibility, description, sortOrder || 0, isRecommend, id]
    );
    console.log(`[Model:Category] 更新: ID${id} -> ${category}`);
}

async function deleteById(id) {
    await pool.execute('DELETE FROM nav_categories WHERE id = ?', [id]);
    console.log(`[Model:Category] 删除: ID${id}`);
}

async function hasLinks(id) {
    const [rows] = await pool.query('SELECT COUNT(*) as count FROM nav_links WHERE category_id = ?', [id]);
    return rows[0].count > 0;
}

async function getOrCreate(categoryName) {
    const [rows] = await pool.query('SELECT id FROM nav_categories WHERE category = ?', [categoryName]);
    if (rows.length > 0) {
        console.log(`[Model:Category] 获取现有: ${categoryName} (ID${rows[0].id})`);
        return rows[0].id;
    }
    await pool.execute(
        'INSERT INTO nav_categories (category, visibility, description, sort_order, isRecommend) VALUES (?, ?, ?, ?, ?)',
        [categoryName, 1, '', 0, 0]
    );
    const [newRows] = await pool.query('SELECT id FROM nav_categories WHERE category = ?', [categoryName]);
    console.log(`[Model:Category] 创建新分类: ${categoryName} (ID${newRows[0].id})`);
    return newRows[0].id;
}

module.exports = {
    paginate,
    getAll,
    getVisible,
    getById,
    getOrCreate,
    add,
    update,
    deleteById,
    hasLinks,
};
