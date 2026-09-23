const express = require('express');
const router = express.Router();
const { sanitizeStr, sanitizeUrl, isValidUrl } = require('../utils/security');
const { generateCaptcha, getClientIp } = require('../utils/crypto');
const userModel = require('../models/user');
const { logLoginSuccess, logLoginFailure, logLogout, logSelfReset } = require('../middleware/logMiddleware');

router.get('/login', (req, res) => {
    const captcha = generateCaptcha();
    req.session.captcha = captcha.text;
    res.render('login', { captchaSvg: captcha.svg });
});

router.get('/captcha', (req, res) => {
    const captcha = generateCaptcha();
    req.session.captcha = captcha.text;
    res.json({ svg: captcha.svg });
});

router.post('/login', async (req, res) => {
    const username = sanitizeStr(req.body.username || '', 50);
    const clientHash = String(req.body.password || '').trim();
    const captchaInput = String(req.body.captcha || '').trim();
    const isJson = req.headers['accept'] && req.headers['accept'].includes('application/json');

    const respondError = (msg) => {
        const captcha = generateCaptcha();
        req.session.captcha = captcha.text;
        if (isJson) {
            return res.json({ success: false, message: msg, newCaptcha: captcha.svg });
        }
        return res.render('login', { captchaSvg: captcha.svg, error: msg });
    };

    if (!req.session.captcha || captchaInput !== req.session.captcha) {
        return respondError('验证码错误');
    }
    if (!username || !clientHash) {
        return respondError('请输入用户名和密码');
    }

    try {
        const user = await userModel.getByUsername(username);
        if (!user) {
            logLoginFailure(req, username, '用户不存在');
            return respondError('用户名或密码错误');
        }

        const isValid = await userModel.verifyPassword(user, clientHash);
        if (!isValid) {
            logLoginFailure(req, username, '密码错误');
            return respondError('用户名或密码错误');
        }

        req.session.user = { id: user.id, username: user.username };
        req.session.lastActivity = Date.now();
        delete req.session.captcha;

        // Auto-log login success
        logLoginSuccess(req, null, () => {
            if (isJson) {
                return res.json({ success: true, redirectUrl: '/admin' });
            }
            res.redirect('/admin');
        });
    } catch (err) {
        console.error('Login Error:', err);
        return respondError('服务器内部错误');
    }
});

router.post('/login/reset', async (req, res) => {
    try {
        const username = sanitizeStr(req.body.username || '', 50);
        const captchaInput = String(req.body.captcha || '').trim();

        if (!req.session.captcha || captchaInput !== req.session.captcha) {
            return res.json({ success: false, message: '验证码错误' });
        }
        if (!username) {
            return res.json({ success: false, message: '请输入用户名' });
        }

        const user = await userModel.getByUsername(username);
        if (!user) {
            return res.json({ success: false, message: '用户不存在' });
        }

        await userModel.resetToDefault(username);
        logSelfReset(req, username);

        delete req.session.captcha;
        res.json({ success: true, message: '密码已重置，请联系管理员获取新密码！' });
    } catch (err) {
        console.error('Reset Password Error:', err);
        res.json({ success: false, message: '服务器错误' });
    }
});

router.get('/logout', (req, res) => {
    logLogout(req);
    req.session.destroy();
    res.redirect('/');
});

module.exports = router;
