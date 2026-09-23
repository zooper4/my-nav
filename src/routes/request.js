const express = require('express');
const router = express.Router();
const { sanitizeStr, sanitizeUrl, isValidUrl } = require('../utils/security');
const requestModel = require('../models/request');

router.get('/request', (req, res) => {
    console.log('[Request] 访问收录申请页面');
    res.render('request');
});

router.post('/request', async (req, res) => {
    try {
        let { applicant, phone, title, url, category_id, description } = req.body;
        applicant = sanitizeStr(applicant, 50);
        phone = sanitizeStr(phone, 20);
        title = sanitizeStr(title, 50);
        url = sanitizeUrl(url, 500);
        category_id = parseInt(category_id, 10) || null;
        description = sanitizeStr(description, 500);

        if (!isValidUrl(url)) {
            console.log(`[Request] 申请失败: URL 无效 (${url})`);
            return res.send('<script>alert("提交的 URL 包含不安全内容");history.back();</script>');
        }

        await requestModel.add(applicant, phone, title, url, category_id, description);
        console.log(`[Request] 新申请: ${title} (${url}) 申请人: ${applicant}`);
        res.send("<script>alert('您的申请已提交，等待管理员审核。'); window.location.href='/';</script>");
    } catch (err) {
        console.error(`[Request] 提交异常: ${err.message}`);
        res.send('<script>alert("服务器错误，提交失败");history.back();</script>');
    }
});

module.exports = router;
