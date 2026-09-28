const express = require('express');
const router = express.Router();
const { pool } = require('../database/pool');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('../../configManager');
const { requireLogin, requireSuperAdmin } = require('../middleware/auth');
const { sanitizeStr, sanitizeUrl, isValidUrl } = require('../utils/security');
const { log, Levels } = require('../utils/logger');
const linkModel = require('../models/link');
const categoryModel = require('../models/category');
const userController = require('../models/user');
const logModel = require('../models/log');
const linkReqModel = require('../models/request');
const dashboardModel = require('../models/dashboard');

const upload = multer({
    dest: config.upload.dest,
    limits: config.upload.limits,
});

const uploadIcon = multer({
    dest: config.upload_icon.dest,
    limits: config.upload_icon.limits,
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('仅允许上传图片文件'));
        }
    },
});

async function processIconFile(iconFile) {
    if (!iconFile) return '';
    const ext = path.extname(iconFile.originalname) || '.png';
    const filename = crypto.randomBytes(16).toString('hex') + ext;
    const filepath = path.join(config.upload_icon.dest, filename);
    await fs.promises.rename(iconFile.path, filepath);
    console.log(`[Admin] 图标上传: ${filename}`);
    return '/icons/' + filename;
}

async function removeIconFile(iconPath) {
    if (iconPath && iconPath.startsWith('/icons/')) {
        const fullPath = path.join('public', iconPath);
        try {
            await fs.promises.unlink(fullPath);
            console.log(`[Admin] 图标删除: ${iconPath}`);
        } catch { /* ignore */ }
    }
}

// SPA partial 渲染：X-Partial: 1 时只返回内容区片段，否则返回完整页面
function renderAdmin(req, res, data) {
    if (req.headers['x-partial'] === '1') {
        return res.render('partials/admin-content', data);
    }
    return res.render('admin', data);
}

// AJAX 请求判定（SPA 表单提交）
function isAjax(req) {
    return req.headers['x-partial'] === '1' || req.headers['x-requested-with'] === 'XMLHttpRequest';
}

// 成功：AJAX 返回 JSON，普通表单 302
function redirectOrJson(req, res, redirectTo, message) {
    if (isAjax(req)) {
        return res.json({ success: true, redirect: redirectTo, message: message || '' });
    }
    return res.redirect(redirectTo);
}

// 业务失败：AJAX 返回 400 JSON，普通表单返回 alert 脚本
function failOrJson(req, res, message, fallback) {
    if (isAjax(req)) {
        return res.status(400).json({ success: false, message });
    }
    const go = fallback ? `window.location.href=${JSON.stringify(fallback)};` : 'history.back();';
    return res.send(`<script>alert(${JSON.stringify(message)});${go}</script>`);
}

// GET 页面错误：partial 返回 500 纯文本，整页返回 alert 脚本
function pageError(req, res, message, fallback) {
    if (req.headers['x-partial'] === '1') {
        return res.status(500).send(message);
    }
    return res.send(`<script>alert(${JSON.stringify(message)});window.location.href=${JSON.stringify(fallback)};</script>`);
}

function paginationParams(currentPath, page, total, extraParams) {
    const qp = extraParams || '';
    return {
        firstDisabled: page === 1,
        prevDisabled: page === 1,
        nextDisabled: page >= total,
        lastDisabled: page >= total,
        first: `${currentPath}?page=1${qp}`,
        prev: `${currentPath}?page=${page - 1}${qp}`,
        next: `${currentPath}?page=${page + 1}${qp}`,
        last: `${currentPath}?page=${total}${qp}`,
    };
}

// --- 数据概览仪表盘 ---
router.get('/admin/dashboard', requireLogin, async (req, res) => {
    try {
        const start = Date.now();
        const stats = await dashboardModel.getStats();
        const duration = Date.now() - start;
        console.log(`[Admin] 仪表盘加载 (${duration}ms) - ${stats.totalLinks} 链接, ${stats.totalClicks} 点击`);
        
        renderAdmin(req, res, {
            dashboard: stats,
            currentPath: '/admin/dashboard',
        });
    } catch (err) {
        console.error(`[Admin] 仪表盘错误: ${err.message}`);
        pageError(req, res, '仪表盘加载失败！请稍后重试', '/admin');
    }
});

// --- 网址管理 ---
router.get('/admin', requireLogin, async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const search = req.query.search || '';
        const sort = ['id_desc', 'clicks_asc', 'clicks_desc'].includes(req.query.sort) ? req.query.sort : 'id_desc';

        const result = await linkModel.paginateLinks(page, search, sort);
        console.log(`[Admin] 网址列表: 第${page}页, ${result.links.length} 条${search ? `, 搜索: ${search}` : ''}`);

        const queryParams = new URLSearchParams();
        if (search) queryParams.set('search', search);
        if (sort !== 'id_desc') queryParams.set('sort', sort);
        const qs = queryParams.toString();
        const keepParams = qs ? `&${qs}` : '';

        renderAdmin(req, res, {
            links: result.links,
            currentPath: '/admin',
            currentPage: result.currentPage,
            totalPages: result.totalPages,
            sort,
            search,
            keepParams,
        });
    } catch (err) {
        console.error(`[Admin] 网址列表错误: ${err.message}`);
        pageError(req, res, '后台管理加载失败！请稍后重试', '/admin');
    }
});

// --- 添加链接 (FIXED: added requireLogin) ---
router.post('/admin/addLink', requireLogin, uploadIcon.single('icon'), async (req, res) => {
    try {
        let { title, url, category_id } = req.body;
        title = sanitizeStr(title, 50);
        url = sanitizeUrl(url, 500);
        category_id = parseInt(category_id, 10);

        if (!isValidUrl(url)) {
            console.log(`[Admin] 添加链接失败: URL 无效 (${url})`);
            return failOrJson(req, res, 'URL 格式不安全');
        }

        let finalIcon = '';
        if (req.file) {
            try {
                finalIcon = await processIconFile(req.file);
            } catch (e) {
                console.error(`[Admin] 图标上传失败: ${e.message}`);
                return failOrJson(req, res, '图标上传失败');
            }
        }

        await linkModel.add(title, url, finalIcon, category_id);
        console.log(`[Admin] 添加链接: ${title} -> ${url}${category_id ? ` [分类${category_id}]` : ''}`);
        log(req, 'ADD_LINK', `添加网址: ${title} (${url})`, Levels.INFO);
        redirectOrJson(req, res, '/admin', '网址添加成功');
    } catch (err) {
        console.error(`[Admin] 添加链接异常: ${err.message}`);
        failOrJson(req, res, '添加失败，服务器错误');
    }
});

// --- 更新链接 (FIXED: added requireLogin) ---
router.post('/admin/updateLink/:id', requireLogin, uploadIcon.single('icon'), async (req, res) => {
    try {
        const idNum = parseInt(req.params.id, 10);
        if (!Number.isFinite(idNum) || idNum <= 0) return redirectOrJson(req, res, '/admin');

        let { title, url, category_id } = req.body;
        title = sanitizeStr(title, 50);
        url = sanitizeUrl(url, 500);
        category_id = parseInt(category_id, 10);

        if (!isValidUrl(url)) {
            console.log(`[Admin] 更新链接失败: URL 无效 (${url})`);
            return failOrJson(req, res, 'URL 格式不安全');
        }

        const link = await linkModel.getById(idNum);
        const oldIcon = link ? link.icon : '';

        let finalIcon = oldIcon;
        if (req.file) {
            try {
                finalIcon = await processIconFile(req.file);
                if (oldIcon && oldIcon.startsWith('/icons/')) {
                    await removeIconFile(oldIcon);
                }
            } catch (e) {
                console.error(`[Admin] 图标上传失败: ${e.message}`);
                return failOrJson(req, res, '图标上传失败');
            }
        }

        await linkModel.update(idNum, title, url, finalIcon, category_id);
        console.log(`[Admin] 更新链接: ID${idNum} ${link?.title || '?'} -> ${title}`);
        log(req, 'UPDATE_LINK', `更新网址 ID:${idNum}: ${title}`, Levels.INFO);
        redirectOrJson(req, res, '/admin', '网址更新成功');
    } catch (err) {
        console.error(`[Admin] 更新链接异常: ${err.message}`);
        failOrJson(req, res, '更新失败，服务器错误');
    }
});

// --- 删除链接 (FIXED: added requireLogin) ---
router.post('/admin/deleteLink', requireLogin, async (req, res) => {
    try {
        const idNum = parseInt(req.body.id, 10);
        if (!Number.isFinite(idNum) || idNum <= 0) return redirectOrJson(req, res, '/admin');

        const link = await linkModel.getById(idNum);
        const title = link ? link.title : `Unknown ID:${idNum}`;

        await linkModel.deleteById(idNum);

        if (link && link.icon && link.icon.startsWith('/icons/')) {
            await removeIconFile(link.icon);
        }

        console.log(`[Admin] 删除链接: ID${idNum} ${title}`);
        log(req, 'DELETE_LINK', `删除网址 ID:${idNum} (${title})`, Levels.WARN);
        redirectOrJson(req, res, '/admin', '网址已删除');
    } catch (err) {
        console.error(`[Admin] 删除链接异常: ${err.message}`);
        failOrJson(req, res, '删除失败，服务器错误', '/admin');
    }
});

// --- 批量删除 (FIXED: added requireLogin) ---
router.post('/admin/batch-delete', requireLogin, async (req, res) => {
    try {
        const ids = req.body.ids;
        if (!Array.isArray(ids) || ids.length === 0) {
            console.log(`[Admin] 批量删除失败: 未选择项`);
            return res.json({ success: false, message: '请选择要删除的项' });
        }
        const validIds = ids.map(id => parseInt(id, 10)).filter(id => Number.isFinite(id) && id > 0);
        if (validIds.length === 0) {
            console.log(`[Admin] 批量删除失败: 无效 ID`);
            return res.json({ success: false, message: '没有有效的ID' });
        }

        const links = await linkModel.getByIds(validIds);
        const titlesMap = {};
        const iconsMap = {};
        links.forEach(r => {
            titlesMap[r.id] = r.title;
            iconsMap[r.id] = r.icon;
        });

        await linkModel.deleteByIds(validIds);

        for (const id of validIds) {
            const icon = iconsMap[id];
            if (icon && icon.startsWith('/icons/')) {
                await removeIconFile(icon);
            }
        }
        console.log(`[Admin] 批量删除: ${validIds.length} 个链接`);
        log(req, 'BATCH_DELETE_LINK', `批量删除 ${validIds.length} 个网址`, Levels.WARN);

        res.json({ success: true, message: '选中的网址已删除' });
    } catch (err) {
        console.error(`[Admin] 批量删除异常: ${err.message}`);
        res.json({ success: false, message: '批量删除失败' });
    }
});

// --- 批量修改分类 ---
router.post('/admin/batch-change-category', requireLogin, async (req, res) => {
    try {
        const { ids, category_id } = req.body;
        if (!Array.isArray(ids) || ids.length === 0) {
            console.log(`[Admin] 批量修改分类失败: 未选择项`);
            return res.json({ success: false, message: '请选择要修改的项' });
        }
        const validIds = ids.map(id => parseInt(id, 10)).filter(id => Number.isFinite(id) && id > 0);
        if (validIds.length === 0) {
            console.log(`[Admin] 批量修改分类失败: 无效 ID`);
            return res.json({ success: false, message: '没有有效的ID' });
        }
        const categoryId = parseInt(category_id, 10) || null;
        const placeholders = validIds.map(() => '?').join(',');
        await pool.execute(`UPDATE nav_links SET category_id = ? WHERE id IN (${placeholders})`, [categoryId, ...validIds]);
        console.log(`[Admin] 批量修改分类: ${validIds.length} 个 -> ${categoryId || '无分类'}`);
        log(req, 'BATCH_CHANGE_CATEGORY', `批量修改 ${validIds.length} 个网址分类为 ${categoryId || '无'}`, Levels.INFO);
        res.json({ success: true, message: `已更新 ${validIds.length} 个网址分类` });
    } catch (err) {
        console.error(`[Admin] 批量修改分类异常: ${err.message}`);
        res.json({ success: false, message: '批量修改分类失败' });
    }
});

// --- 分类管理 ---
router.get('/admin/category', requireLogin, async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const result = await categoryModel.paginate(page);
        console.log(`[Admin] 分类列表: 第${page}页, ${result.categories.length} 个分类`);

        renderAdmin(req, res, {
            categories: result.categories,
            currentPath: '/admin/category',
            currentPage: result.currentPage,
            totalPages: result.totalPages,
        });
    } catch (err) {
        console.error(`[Admin] 分类列表错误: ${err.message}`);
        pageError(req, res, '分类页面加载失败！请稍后重试', '/admin/category');
    }
});

router.post('/admin/category/add', requireLogin, async (req, res) => {
    try {
        let { category, visibility, description, isRecommend } = req.body;
        category = sanitizeStr(category, 50);
        visibility = sanitizeStr(visibility, 20);
        description = sanitizeStr(description, 500);
        const sortOrder = parseInt(req.body.sortOrder, 10) || 0;
        const isRec = parseInt(isRecommend, 10) === 1 ? 1 : 0;

        if (category) {
            await categoryModel.add(category, visibility, description, sortOrder, isRec);
            console.log(`[Admin] 添加分类: ${category} (推荐: ${isRec})`);
            log(req, 'ADD_CATEGORY', `添加分类: ${category}, 推荐: ${isRec}`, Levels.INFO);
        }
        redirectOrJson(req, res, '/admin/category', '分类添加成功');
    } catch (err) {
        console.error(`[Admin] 添加分类异常: ${err.message}`);
        failOrJson(req, res, '添加分类失败，已存在相同分类名！', '/admin/category');
    }
});

router.post('/admin/updateCategory/:id', requireLogin, async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        let { category, visibility, description, sortOrder, isRecommend } = req.body;
        category = sanitizeStr(category, 50);
        visibility = sanitizeStr(visibility, 20);
        description = sanitizeStr(description, 500);
        sortOrder = parseInt(sortOrder, 10) || 0;
        const isRec = parseInt(isRecommend, 10) === 1 ? 1 : 0;

        if (id && category) {
            const cat = await categoryModel.getById(id);
            if (!cat) {
                console.log(`[Admin] 更新分类失败: ID${id} 不存在`);
                return failOrJson(req, res, '分类不存在或已被删除！', '/admin/category');
            }
            await categoryModel.update(id, category, visibility, description, sortOrder, isRec);
            console.log(`[Admin] 更新分类: ID${id} ${cat.category} -> ${category}`);
            log(req, 'UPDATE_CATEGORY', `更新分类: ${cat.category} -> ${category}, 推荐: ${isRec}`, Levels.INFO);
        }
        redirectOrJson(req, res, '/admin/category', '分类更新成功');
    } catch (err) {
        console.error(`[Admin] 更新分类异常: ${err.message}`);
        failOrJson(req, res, '更新分类失败，可能存在相同分类名！', '/admin/category');
    }
});

router.post('/admin/category/delete', requireLogin, requireSuperAdmin, async (req, res) => {
    try {
        const id = parseInt(req.body.id, 10);
        if (!id) return redirectOrJson(req, res, '/admin/category');

        const cat = await categoryModel.getById(id);
        if (!cat) {
            console.log(`[Admin] 删除分类失败: ID${id} 不存在`);
            return failOrJson(req, res, '分类不存在或已被删除！', '/admin/category');
        }

        const hasLinks = await categoryModel.hasLinks(id);
        if (hasLinks) {
            console.log(`[Admin] 删除分类失败: ${cat.category} 下有链接`);
            return failOrJson(req, res, '该分类下存在网址，无法删除！', '/admin/category');
        }

        await categoryModel.deleteById(id);
        console.log(`[Admin] 删除分类: ${cat.category}`);
        log(req, 'DELETE_CATEGORY', `删除分类: ${cat.category}`, Levels.WARN);
        redirectOrJson(req, res, '/admin/category', '分类已删除');
    } catch (err) {
        console.error(`[Admin] 删除分类异常: ${err.message}`);
        failOrJson(req, res, '删除分类失败！请稍后重试', '/admin/category');
    }
});

// --- 收录申请 ---
router.get('/admin/requests', requireLogin, async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const result = await linkReqModel.paginate(page);
        console.log(`[Admin] 收录申请: 第${page}页, ${result.requests.length} 条申请`);

        renderAdmin(req, res, {
            requests: result.requests,
            currentPath: '/admin/requests',
            currentPage: result.currentPage,
            totalPages: result.totalPages,
        });
    } catch (err) {
        console.error(`[Admin] 收录申请错误: ${err.message}`);
        pageError(req, res, '请求页面加载失败！请稍后重试', '/admin/requests');
    }
});

router.post('/admin/requests/handle', requireLogin, async (req, res) => {
    try {
        const { id, action } = req.body;
        const reqId = parseInt(id, 10);
        if (!reqId) return redirectOrJson(req, res, '/admin/requests');

        if (action === 'approve') {
            const row = await linkReqModel.getById(reqId);
            if (!row) {
                console.log(`[Admin] 处理申请失败: ID${reqId} 不存在`);
                return failOrJson(req, res, '申请不存在或已被处理', '/admin/requests');
            }
            await linkReqModel.approve(reqId);
            console.log(`[Admin] 通过申请: ${row.title} (${row.url})`);
            log(req, 'APPROVE_REQUEST', `通过收录申请: ${row.title} (${row.url})`, Levels.INFO);
        } else if (action === 'reject') {
            const row = await linkReqModel.getById(reqId);
            const info = row ? row.title : `ID:${reqId}`;
            await linkReqModel.reject(reqId);
            console.log(`[Admin] 拒绝申请: ${info}`);
            log(req, 'REJECT_REQUEST', `拒绝收录申请: ${info}`, Levels.INFO);
        }
        redirectOrJson(req, res, '/admin/requests', '申请已处理');
    } catch (err) {
        console.error(`[Admin] 处理申请异常: ${err.message}`);
        failOrJson(req, res, '处理申请失败！请稍后重试', '/admin/requests');
    }
});

// --- 用户管理 (super admin only) ---
router.get('/admin/users', requireLogin, requireSuperAdmin, async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const result = await userController.paginate(page);
        console.log(`[Admin] 用户列表: 第${page}页, ${result.users.length} 个用户`);

        renderAdmin(req, res, {
            users: result.users,
            currentPath: '/admin/users',
            currentPage: result.currentPage,
            totalPages: result.totalPages,
        });
    } catch (err) {
        console.error(`[Admin] 用户列表错误: ${err.message}`);
        pageError(req, res, '用户管理加载失败！请稍后重试', '/admin/users');
    }
});

router.post('/admin/users/add', requireLogin, requireSuperAdmin, async (req, res) => {
    try {
        let { username, password } = req.body;
        username = sanitizeStr(username, 50);

        if (username && password) {
            const existing = await userController.getByUsername(username);
            if (existing) {
                console.log(`[Admin] 添加用户失败: ${username} 已存在`);
                return failOrJson(req, res, '用户名已存在，请不要重复添加！', '/admin/users');
            }
            await userController.add(username, password);
            console.log(`[Admin] 添加用户: ${username}`);
            log(req, 'ADD_USER', `添加管理员: ${username}`, Levels.WARN);
        }
        redirectOrJson(req, res, '/admin/users', '用户添加成功');
    } catch (err) {
        console.error(`[Admin] 添加用户异常: ${err.message}`);
        failOrJson(req, res, '添加用户失败！请稍后重试', '/admin/users');
    }
});

router.post('/admin/users/delete', requireLogin, requireSuperAdmin, async (req, res) => {
    try {
        const id = parseInt(req.body.id, 10);
        if (id && id !== req.session.user.id) {
            const user = await userController.getById(id);
            const targetName = user ? user.username : `Unknown ID:${id}`;
            await userController.deleteById(id);
            console.log(`[Admin] 删除用户: ID${id} ${targetName}`);
            log(req, 'DELETE_USER', `删除管理员: ${targetName}`, Levels.WARN);
        }
        redirectOrJson(req, res, '/admin/users', '操作完成');
    } catch (err) {
        console.error(`[Admin] 删除用户异常: ${err.message}`);
        failOrJson(req, res, '删除用户失败！请稍后重试', '/admin/users');
    }
});

router.post('/admin/users/reset-password', requireLogin, requireSuperAdmin, async (req, res) => {
    try {
        const { id, password } = req.body;
        if (!id || !password) {
            console.log(`[Admin] 重置密码失败: 参数不完整`);
            return res.json({ success: false, message: '参数错误' });
        }
        await userController.resetPassword(id, password);
        console.log(`[Admin] 重置密码: 用户ID${id}`);
        log(req, 'RESET_PASSWORD', `超管重置用户ID:${id} 的密码`, Levels.WARN);
        res.json({ success: true, message: '该用户密码已重置成功' });
    } catch (err) {
        console.error(`[Admin] 重置密码异常: ${err.message}`);
        res.json({ success: false, message: '重置失败' });
    }
});

// --- 修改密码 (any logged in user) ---
router.get('/admin/password', requireLogin, (req, res) => {
    console.log(`[Admin] 访问修改密码页面`);
    renderAdmin(req, res, { showChangePassword: true, currentPath: '/admin/password' });
});

router.post('/admin/password', requireLogin, async (req, res) => {
    try {
        const { oldPassword, newPassword } = req.body;
        const userId = req.session.user.id;

        if (!oldPassword || !newPassword) {
            console.log(`[Admin] 修改密码失败: 参数不完整`);
            return res.json({ success: false, message: '请输入旧密码和新密码' });
        }

        const result = await userController.changePassword(userId, oldPassword, newPassword);
        if (result.success) {
            console.log(`[Admin] 修改密码成功: 用户ID${userId}`);
            log(req, 'CHANGE_PASSWORD', '修改自己的密码', Levels.WARN);
        } else {
            console.log(`[Admin] 修改密码失败: ${result.message}`);
        }
        res.json(result);
    } catch (err) {
        console.error(`[Admin] 修改密码异常: ${err.message}`);
        res.json({ success: false, message: '修改失败，服务器错误' });
    }
});

// --- 操作日志 (super admin only) ---
router.get('/admin/logs', requireLogin, requireSuperAdmin, async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const result = await logModel.paginate({
            page,
            username: req.query.username || undefined,
            action: req.query.action || undefined,
            startDate: req.query.startDate || undefined,
            endDate: req.query.endDate || undefined,
        });
        console.log(`[Admin] 操作日志: 第${page}页, ${result.logs.length} 条${result.totalCount} 总记录`);

        const [actions, users] = await Promise.all([
            logModel.getActions(),
            logModel.getUsers(),
        ]);

        renderAdmin(req, res, {
            logs: result.logs,
            actions,
            users,
            currentPath: '/admin/logs',
            currentPage: result.currentPage,
            totalPages: result.totalPages,
            filterUsername: req.query.username || '',
            filterAction: req.query.action || '',
            filterStartDate: req.query.startDate || '',
            filterEndDate: req.query.endDate || '',
        });
    } catch (err) {
        console.error(`[Admin] 操作日志错误: ${err.message}`);
        pageError(req, res, '日志加载失败！请稍后重试', '/admin/logs');
    }
});

// --- TXT 导入 ---
router.post('/admin/import-txt', requireLogin, upload.single('file'), async (req, res) => {
    if (!req.file) {
        console.log(`[Admin] TXT导入失败: 未选择文件`);
        return failOrJson(req, res, '请选择文件');
    }

    const cleanup = () => {
        if (req.file && req.file.path) {
            try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
        }
    };

    try {
        const fileContent = fs.readFileSync(req.file.path, 'utf-8');
        const lines = fileContent.split(/\r?\n/);
        let count = 0;
        let skipped = 0;

        for (const line of lines) {
            if (!line.trim()) continue;
            const parts = line.split(',');
            if (parts.length < 3) {
                skipped++;
                continue;
            }

            const categoryId = parseInt(parts[0], 10) || null;
            const title = sanitizeStr(parts[1], 50);
            const url = sanitizeUrl(parts[2], 500);

            if (title && url && isValidUrl(url)) {
                await linkModel.add(title, url, '', categoryId);
                count++;
            } else {
                skipped++;
            }
        }

        cleanup();
        console.log(`[Admin] TXT导入完成: ${count} 条成功, ${skipped} 条跳过`);
        log(req, 'IMPORT_TXT', `TXT批量导入数据 ${count} 条`, Levels.INFO);
        redirectOrJson(req, res, '/admin', `成功导入 ${count} 条数据`);
    } catch (e) {
        console.error(`[Admin] TXT导入异常: ${e.message}`);
        cleanup();
        failOrJson(req, res, `导入失败: ${e.message}`);
    }
});

// --- Chrome 书签 HTML 导入 ---
router.post('/admin/import-bookmarks', requireLogin, upload.single('file'), async (req, res) => {
    if (!req.file) {
        console.log(`[Admin] 书签导入失败: 未选择文件`);
        return failOrJson(req, res, '请选择文件');
    }

    const cleanup = () => {
        if (req.file && req.file.path) {
            try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
        }
    };

    try {
        const html = fs.readFileSync(req.file.path, 'utf-8');

        // 事件驱动解析器：遍历所有标签，按深度构建书签树
        const events = [];

        let m;
        const reDLOpen = /<DL>/gi;
        while ((m = reDLOpen.exec(html)) !== null) events.push({ type: 'dlOpen', pos: m.index });
        const reDLClose = /<\/DL>/gi;
        while ((m = reDLClose.exec(html)) !== null) events.push({ type: 'dlClose', pos: m.index });

        const reA = /<A([^>]*)>([\s\S]*?)<\/A>/gi;
        while ((m = reA.exec(html)) !== null) {
            const hrefM = m[1].match(/HREF=["']([^"']*)["']/i);
            if (hrefM) {
                const title = m[2].replace(/<[^>]+>/g, '').trim();
                if (title) events.push({ type: 'bookmark', pos: m.index, href: hrefM[1], title });
            }
        }

        const reH3 = /<H3>([^<]+)<\/H3>/gi;
        while ((m = reH3.exec(html)) !== null) {
            events.push({ type: 'folder', pos: m.index, name: m[1].trim() });
        }

        events.sort((a, b) => a.pos - b.pos);

        // 构建书签树：DL 嵌套关系用栈追踪
        const root = { type: 'folder', children: [] };
        const stack = [root];
        let pendingFolder = null;

        for (const ev of events) {
            if (ev.type === 'dlOpen') {
                const child = {
                    type: 'folder',
                    name: pendingFolder,
                    children: [],
                };
                stack[stack.length - 1].children.push(child);
                stack.push(child);
                pendingFolder = null;
            } else if (ev.type === 'dlClose') {
                stack.pop();
            } else if (ev.type === 'folder') {
                pendingFolder = ev.name;
            } else if (ev.type === 'bookmark') {
                stack[stack.length - 1].children.push({
                    type: 'bookmark',
                    title: ev.title,
                    href: ev.href,
                });
            }
        }

        // 扁平化树为链接列表
        const allLinks = [];
        function flatten(node, parentPath) {
            for (const child of node.children) {
                if (child.type === 'folder') {
                    const path = parentPath ? parentPath + ' > ' + child.name : (child.name || '');
                    flatten(child, path);
                } else if (child.type === 'bookmark') {
                    allLinks.push({
                        title: child.title,
                        url: child.href,
                        category: parentPath || '未分类',
                    });
                }
            }
        }
        flatten(root, '');
        console.log(`[Admin] 书签解析: ${allLinks.length} 条书签`);

        // 批量导入
        let imported = 0;
        let newCategories = 0;
        const existingCategories = await categoryModel.getAll();
        const categoryMap = {};
        existingCategories.forEach(c => { categoryMap[c.category] = c.id; });

        for (const link of allLinks) {
            const title = sanitizeStr(link.title, 50);
            const url = sanitizeUrl(link.url, 500);
            if (!title || !url || !isValidUrl(url)) continue;

            let categoryId = categoryMap[link.category];
            if (!categoryId) {
                categoryId = await categoryModel.getOrCreate(link.category);
                categoryMap[link.category] = categoryId;
                newCategories++;
            }

            try {
                await linkModel.add(title, url, '', categoryId);
                imported++;
            } catch {
                // 跳过重复或失败的条目
            }
        }

        cleanup();
        console.log(`[Admin] 书签导入完成: ${imported} 条成功, ${newCategories} 个新分类`);
        log(req, 'IMPORT_BOOKMARKS', `Chrome书签导入: 链接 ${imported} 条, 新建分类 ${newCategories} 个`, Levels.INFO);
        redirectOrJson(req, res, '/admin', `成功导入 ${imported} 条书签（新建 ${newCategories} 个分类）`);
    } catch (e) {
        console.error(`[Admin] 书签导入异常: ${e.message}`);
        cleanup();
        failOrJson(req, res, `导入失败: ${e.message}`);
    }
});

// --- TXT 导出 ---
router.post('/admin/export-txt', requireLogin, async (req, res) => {
    try {
        const rows = await linkModel.exportAll();
        console.log(`[Admin] TXT导出: ${rows.length} 条`);
        
        let content = '';
        rows.forEach(row => {
            content += `${row.category || ''},${row.title || ''},${row.url || ''},${row.icon || ''}\n`;
        });
        const filename = `nav_links_export_${Date.now()}.txt`;
        log(req, 'EXPORT_TXT', `导出网址数据 ${rows.length} 条`, Levels.INFO);
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.send(content);
    } catch (err) {
        console.error(`[Admin] 导出异常: ${err.message}`);
        res.redirect('/admin');
    }
});

// --- 高级导出 (CSV / JSON) ---
router.post('/admin/export', requireLogin, async (req, res) => {
    try {
        const format = req.body.format || 'csv';
        const rows = await linkModel.exportAll();
        console.log(`[Admin] ${format.toUpperCase()}导出: ${rows.length} 条`);
        log(req, 'EXPORT_' + format.toUpperCase(), `导出网址数据 ${rows.length} 条 (format: ${format})`, Levels.INFO);

        if (format === 'json') {
            const filename = `nav_links_export_${Date.now()}.json`;
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.json(rows);
        } else {
            // CSV
            const bom = '\uFEFF';
            let csv = bom + '分类,标题,URL,图标,点击量,创建时间\n';
            rows.forEach(row => {
                csv += `"${(row.category || '').replace(/"/g, '""')}","${(row.title || '').replace(/"/g, '""')}","${(row.url || '').replace(/"/g, '""')}","${(row.icon || '').replace(/"/g, '""')},${row.clicks || 0},${row.create_time || ''}"\n`;
            });
            const filename = `nav_links_export_${Date.now()}.csv`;
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.send(csv);
        }
    } catch (err) {
        console.error(`[Admin] 导出异常: ${err.message}`);
        res.redirect('/admin');
    }
});

module.exports = router;
