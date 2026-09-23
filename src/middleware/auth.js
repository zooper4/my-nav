const SESSION_TIMEOUT = 30 * 60 * 1000;

function checkSessionActivity(req) {
    if (!req.session.user) return false;

    const now = Date.now();
    if (req.session.lastActivity && (now - req.session.lastActivity > SESSION_TIMEOUT)) {
        req.session.destroy();
        return false;
    }
    req.session.lastActivity = now;
    return true;
}

function requireLogin(req, res, next) {
    if (req.session.user && checkSessionActivity(req)) {
        res.locals.currentUser = req.session.user;
        return next();
    }
    res.redirect('/login');
}

function requireSuperAdmin(req, res, next) {
    if (req.session.user && req.session.user.username === 'admin' && checkSessionActivity(req)) {
        res.locals.currentUser = req.session.user;
        return next();
    }
    return res.status(403).send('权限不足：只有超级管理员可以访问此页面');
}

module.exports = { requireLogin, requireSuperAdmin };
