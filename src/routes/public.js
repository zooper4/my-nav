const express = require('express');
const router = express.Router();
const linkModel = require('../models/link');
const categoryModel = require('../models/category');

router.get('/', async (req, res) => {
    const start = Date.now();
    try {
        let clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
        if (clientIp && clientIp.substr(0, 7) === '::ffff:') {
            clientIp = clientIp.substr(7);
        }

        const rows = await linkModel.getAll();
        const categories = {};
        const topLinks = rows.filter(row => row.isRecommend === 1)
            .sort((a, b) => (b.clicks || 0) - (a.clicks || 0))
            .slice(0, 15);

        if (topLinks.length > 0) {
            categories['常用推荐'] = topLinks;
        }

        rows.forEach(row => {
            if (!categories[row.category]) categories[row.category] = [];
            categories[row.category].push(row);
        });

        res.render('index', { categories, clientIp });
        console.log(`[Public] 首页渲染完成 (${Date.now() - start}ms) - ${rows.length} 条链接`);
    } catch (err) {
        console.error('[Public] 首页加载失败:', err.message);
        res.send("<script>alert('首页加载失败，请稍后重试'); window.location.href='/';</script>");
    }
});

router.get('/click/:id', async (req, res) => {
    try {
        const idNum = parseInt(req.params.id, 10);
        if (!Number.isFinite(idNum) || idNum <= 0) {
            console.log(`[Click] 无效ID: ${req.params.id}`);
            return res.redirect('/');
        }

        const targetUrl = await linkModel.clickById(idNum);
        if (!targetUrl) {
            console.log(`[Click] 链接不存在: ID ${idNum}`);
            return res.redirect('/');
        }

        const now = Date.now();
        if (!req.session.clickedLinks) req.session.clickedLinks = {};

        const lastClick = req.session.clickedLinks[idNum];
        if (lastClick && (now - lastClick < 10000)) {
            console.log(`[Click] 频率限制: ID ${idNum} (${Math.round((now - lastClick) / 1000)}s 内重复)`);
            return res.redirect(targetUrl);
        }

        req.session.clickedLinks[idNum] = now;
        linkModel.incrementClicks(idNum)
            .then(() => console.log(`[Click] 计数更新: ID ${idNum}`))
            .catch(e => console.error(`[Click] 更新失败: ID ${idNum}`, e.message));
        
        res.redirect(targetUrl);
    } catch (err) {
        console.error(`[Click] 跳转错误: ${err.message}`);
        res.redirect('/');
    }
});

module.exports = router;
