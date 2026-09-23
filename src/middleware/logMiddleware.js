const { log, logRaw, Levels } = require('../utils/logger');
const { getClientIp } = require('../utils/crypto');

/**
 * Middleware: log auth events (login success, login failure, logout, password change).
 * Attached as a callback to route handlers via middleware chain.
 */

// Log successful login (called after session is set)
function logLoginSuccess(req, _res, next) {
    log(req, 'LOGIN', '用户登录成功', Levels.INFO);
    next();
}

// Log failed login (called before response, from auth route)
function logLoginFailure(req, username, reason) {
    const ip = getClientIp(req);
    logRaw(null, username || 'unknown', 'LOGIN_FAIL', reason, Levels.WARN, ip);
}

// Log logout
function logLogout(req) {
    if (req.session && req.session.user) {
        log(req, 'LOGOUT', '用户退出登录', Levels.INFO);
    }
    // Also log for unauthenticated visitors who hit /logout
    if (!req.session || !req.session.user) {
        const ip = getClientIp(req);
        logRaw(null, 'anonymous', 'LOGOUT', '游客访问登出', Levels.INFO, ip);
    }
}

// Log password change
function logPasswordChange(req, targetUsername) {
    log(req, 'CHANGE_PASSWORD', `修改密码: ${targetUsername}`, Levels.WARN);
}

// Log password reset (admin resetting another user)
function logPasswordReset(req, targetId) {
    log(req, 'RESET_PASSWORD', `超管重置用户ID:${targetId} 的密码`, Levels.WARN);
}

// Log password self-reset (from login page)
function logSelfReset(req, username) {
    log(req, 'RESET_PASSWORD', `登录页自助重置密码: ${username}`, Levels.WARN);
}

module.exports = {
    logLoginSuccess,
    logLoginFailure,
    logLogout,
    logPasswordChange,
    logPasswordReset,
    logSelfReset,
};
