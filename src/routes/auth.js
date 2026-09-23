const express = require('express');
const router = express.Router();
const { sanitizeStr, sanitizeUrl, isValidUrl } = require('../utils/security');
const { generateCaptcha, getClientIp } = require('../utils/crypto');
const userModel = require('../models/user');
const { logLoginSuccess, logLoginFailure, logLogout, logSelfReset } = require('../middleware/logMiddleware');

router.get('/login', (req, res) => {
    const captcha = generateCaptcha();
    req.session.captcha = captcha.text;
    console.log('[Auth] 登录页面请求');
    res.render('login', { captchaSvg: captcha.svg });
});

router.get('/captcha', (req, res) => {
    const captcha = generateCaptcha();
    req.session.captcha = captcha.text;
    console.log('[Auth] 验证码刷新');
    res.json({ svg: captcha.svg });
});

router.post('/login', async (req, res) => {
    const username = sanitizeStr(req.body.username || '', 50);
    const clientHash = String(req.body.password || '').trim();
    const captchaInput = String(req.body.captcha || '').trim();
    const isJson = req.headers['accept'] && req.headers['accept'].includes('application/json');
    const ip = getClientIp(req);

    const respondError = (msg) => {
        const captcha = generateCaptcha();
        req.session.captcha = captcha.text;
        if (isJson) {
            return res.json({ success: false, message: msg, newCaptcha: captcha.svg });
        }
        return res.render('login', { captchaSvg: captcha.svg, error: msg });
    };

    if (!req.session.captcha || captchaInput !== req.session.captcha) {
        console.log(`[Auth] 验证码错误: ${username} (${ip})`);
        return respondError('验证码错误');
    }
    if (!username || !clientHash) {
        console.log(`[Auth] 空凭证提交: ${ip}`);
        return respondError('请输入用户名和密码');
    }

    try {
        const user = await userModel.getByUsername(username);
        if (!user) {
            console.log(`[Auth] 登录失败: ${username} 用户不存在 (${ip})`);
            logLoginFailure(req, username, '用户不存在');
            return respondError('用户名或密码错误');
        }

        const isValid = await userModel.verifyPassword(user, clientHash);
        if (!isValid) {
            console.log(`[Auth] 登录失败: ${username} 密码错误 (${ip})`);
            logLoginFailure(req, username, '密码错误');
            return respondError('用户名或密码错误');
        }

        req.session.user = { id: user.id, username: user.username };
        req.session.lastActivity = Date.now();
        delete req.session.captcha;

        console.log(`[Auth] 登录成功: ${username} (${ip})`);
        logLoginSuccess(req, null, () => {
            if (isJson) {
                return res.json({ success: true, redirectUrl: '/admin' });
            }
            res.redirect('/admin');
        });
    } catch (err) {
        console.error(`[Auth] 登录异常: ${err.message}`);
        return respondError('服务器内部错误');
    }
});

router.post('/login/reset', async (req, res) => {
    try {
        const username = sanitizeStr(req.body.username || '', 50);
        const captchaInput = String(req.body.captcha || '').trim();
        const ip = getClientIp(req);

        if (!req.session.captcha || captchaInput !== req.session.captcha) {
            console.log(`[Auth] 重置验证码错误: ${username} (${ip})`);
            return res.json({ success: false, message: '验证码错误' });
        }
        if (!username) {
            console.log(`[Auth] 重置空用户名: ${ip}`);
            return res.json({ success: false, message: '请输入用户名' });
        }

        const user = await userModel.getByUsername(username);
        if (!user) {
            console.log(`[Auth] 重置失败: ${username} 用户不存在 (${ip})`);
            return res.json({ success: false, message: '用户不存在' });
        }

        await userModel.resetToDefault(username);
        console.log(`[Auth] 密码重置成功: ${username} (${ip})`);
        logSelfReset(req, username);

        delete req.session.captcha;
        res.json({ success: true, message: '密码已重置，请联系管理员获取新密码！' });
    } catch (err) {
        console.error(`[Auth] 密码重置异常: ${err.message}`);
        res.json({ success: false, message: '服务器错误' });
    }
});

router.get('/logout', (req, res) => {
    if (req.session && req.session.user) {
        console.log(`[Auth] 登出: ${req.session.user.username}`);
        logLogout(req);
    }
    req.session.destroy();
    res.redirect('/');
});

module.exports = router;
