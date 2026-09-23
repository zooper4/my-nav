const pool = require('../database/pool').createPool();
const { getClientIp } = require('../utils/crypto');

// Log levels
const Levels = { INFO: 'info', WARN: 'warn', ERROR: 'error' };

// Async batch queue: collect entries, flush periodically
const queue = [];
const MAX_QUEUE = 50;
const FLUSH_INTERVAL = 2000;
let flushTimer = null;
let flushing = false;

function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setTimeout(flush, FLUSH_INTERVAL);
    flushTimer.unref(); // don't block process exit
}

async function flush() {
    if (flushing || queue.length === 0) {
        flushTimer = null;
        return;
    }
    flushing = true;

    const batch = [...queue];
    queue.length = 0;
    flushTimer = null;

    try {
        const values = batch.map(entry => [
            entry.userId, entry.username, entry.action, entry.level, entry.details, entry.ip,
        ]);
        const placeholder = '(?, ?, ?, ?, ?, ?)';
        const bulk = values.map(() => placeholder).join(', ');
        const flat = values.flat();
        await pool.execute(
            `INSERT INTO nav_logs (user_id, username, action, level, details, ip) VALUES ${bulk}`,
            flat,
        );
    } catch (err) {
        // On DB failure, put entries back and fallback to console
        queue.unshift(...batch);
        console.error('[Logger] 批量写入失败:', err.message);
        batch.forEach(entry => {
            console.log(`[${entry.level}] ${entry.username}: ${entry.action} - ${entry.details}`);
        });
    } finally {
        flushing = false;
    }
}

// Flush on shutdown
process.on('SIGTERM', () => setTimeout(flush, 100));
process.on('SIGINT', () => setTimeout(flush, 100));

/**
 * Queue a log entry.
 * @param {object} options - { userId, username, action, details, level?, ip? }
 */
function queueEntry({ userId, username, action, details, level, ip }) {
    queue.push({
        userId: userId || null,
        username: username || 'system',
        action: action || 'UNKNOWN',
        level: level || Levels.INFO,
        details: String(details || ''),
        ip: ip || '',
    });
    scheduleFlush();
    if (queue.length >= MAX_QUEUE) flush();
}

/**
 * High-level API: log(req, action, details, level?)
 * Auto-extracts user and IP from request.
 */
function log(req, action, details, level) {
    if (!req || !req.session || !req.session.user) return;
    queueEntry({
        userId: req.session.user.id,
        username: req.session.user.username,
        action,
        details,
        level: level || Levels.INFO,
        ip: getClientIp(req),
    });
}

/**
 * Log without request context (e.g. startup, cron).
 */
function logRaw(userId, username, action, details, level, ip) {
    queueEntry({ userId, username, action, details, level, ip });
}

module.exports = {
    Levels,
    log,
    logRaw,
    flush,
};
