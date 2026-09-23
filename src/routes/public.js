const express = require('express');
const router = express.Router();
const linkModel = require('../models/link');
const categoryModel = require('../models/category');

router.get('/', async (req, res) => {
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
    } catch (err) {
        console.error('Index Page Error:', err);
        res.send("<script>alert('首页加载失败，请稍后重试'); window.location.href='/';</script>");
    }
});

router.get('/click/:id', async (req, res) => {
    try {
        const idNum = parseInt(req.params.id, 10);
        if (!Number.isFinite(idNum) || idNum <= 0) return res.redirect('/');

        const targetUrl = await linkModel.clickById(idNum);
        if (!targetUrl) return res.redirect('/');

        const now = Date.now();
        if (!req.session.clickedLinks) req.session.clickedLinks = {};

        const lastClick = req.session.clickedLinks[idNum];
        if (lastClick && (now - lastClick < 10000)) return res.redirect(targetUrl);

        req.session.clickedLinks[idNum] = now;
        linkModel.incrementClicks(idNum).catch(e => console.error('Update click error:', e));
        res.redirect(targetUrl);
    } catch (err) {
        console.error('Click Redirect Error:', err);
        res.redirect('/');
    }
});

module.exports = router;
