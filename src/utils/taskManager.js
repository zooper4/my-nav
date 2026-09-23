const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('../../configManager');
const linkModel = require('../models/link');

// In-memory task registry
const tasks = new Map();

// Task status constants
const Status = {
    PENDING: 'pending',
    RUNNING: 'running',
    DONE: 'done',
    FAILED: 'failed',
    CANCELLED: 'cancelled',
};

// Generate unique task ID
function taskId() {
    return crypto.randomBytes(8).toString('hex');
}

// Create a new task
function createTask(name, userId, username) {
    const id = taskId();
    const task = {
        id,
        name,
        userId,
        username,
        status: Status.PENDING,
        total: 0,
        processed: 0,
        success: 0,
        failed: 0,
        skipped: 0,
        logs: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
    };
    tasks.set(id, task);
    console.log(`[Task] 创建任务: ${name} (ID: ${id})`);
    return task;
}

// Get task status
function getTask(id) {
    const task = tasks.get(id);
    if (!task) return null;
    return {
        id: task.id,
        name: task.name,
        status: task.status,
        total: task.total,
        processed: task.processed,
        success: task.success,
        failed: task.failed,
        skipped: task.skipped,
        logs: task.logs,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
    };
}

// Get all recent tasks (for a user)
function getTasks(userId, limit) {
    const max = limit || 10;
    const result = [];
    for (const [, task] of tasks) {
        if (task.userId === userId) {
            result.push(getTask(task.id));
        }
    }
    result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return result.slice(0, max);
}

// Add log to task
function addLog(id, message, level) {
    const task = tasks.get(id);
    if (!task) return;
    task.logs.push({
        time: new Date().toISOString(),
        level: level || 'info',
        message,
    });
    task.updatedAt = new Date().toISOString();
}

// Update task progress
function updateProgress(id, success, failed, skipped) {
    const task = tasks.get(id);
    if (!task) return;
    if (success) task.success += success;
    if (failed) task.failed += failed;
    if (skipped) task.skipped += skipped;
    task.processed = task.success + task.failed + task.skipped;
    task.updatedAt = new Date().toISOString();
}

// Complete task
function completeTask(id, status) {
    const task = tasks.get(id);
    if (!task) return;
    task.status = status || Status.DONE;
    task.updatedAt = new Date().toISOString();
    console.log(`[Task] 任务完成: ${task.name} (ID: ${task.id}) - ${task.success}/${task.total} 成功`);
}

// Cancel task
function cancelTask(id) {
    const task = tasks.get(id);
    if (!task) return false;
    if (task.status !== Status.RUNNING) return false;
    task.status = Status.CANCELLED;
    task.updatedAt = new Date().toISOString();
    console.log(`[Task] 任务取消: ${task.name} (ID: ${task.id})`);
    return true;
}

// Clean up old tasks (older than 1 hour)
function cleanup() {
    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    let cleaned = 0;
    for (const [id, task] of tasks) {
        if (task.status !== Status.RUNNING && new Date(task.updatedAt).getTime() < oneHourAgo) {
            tasks.delete(id);
            cleaned++;
        }
    }
    if (cleaned > 0) console.log(`[Task] 清理过期任务: ${cleaned} 个`);
}

// Run cleanup every 5 minutes
setInterval(cleanup, 5 * 60 * 1000).unref();

// --- Icon fetch task runner ---
async function runIconFetchTask(taskId, options) {
    const task = tasks.get(taskId);
    if (!task) return;

    const { concurrency } = options || {};
    const CONCURRENCY = concurrency || 5;

    task.status = Status.RUNNING;
    addLog(taskId, '开始批量获取图标...', 'info');

    try {
        const rows = await linkModel.getWithoutIcon();
        task.total = rows.length;
        addLog(taskId, `找到 ${rows.length} 个无图标链接`, 'info');
        console.log(`[Task] 图标获取: ${rows.length} 个待处理`);

        if (rows.length === 0) {
            completeTask(taskId, Status.DONE);
            return;
        }

        let cancelFlag = false;

        // Process in batches for concurrency
        async function processBatch(items) {
            const results = await Promise.allSettled(
                items.map(async (row) => {
                    // Check cancellation
                    if (cancelFlag) {
                        task.skipped++;
                        task.processed = task.success + task.failed + task.skipped;
                        task.updatedAt = new Date().toISOString();
                        return null;
                    }

                    const favUrl = row.url.startsWith('http') ? row.url : 'http://' + row.url;
                    const m = favUrl.match(/^https?:\/\/[^\/]+/i);
                    if (!m) return null;

                    const iconUrl = m[0] + '/favicon.ico';
                    const host = m[0];

                    try {
                        const response = await fetch(iconUrl, { timeout: 5000 });
                        if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) {
                            return { status: 'skip', title: row.title, host };
                        }
                        const buffer = await response.arrayBuffer();
                        if (buffer.byteLength > 102400) {
                            return { status: 'skip', title: row.title, host };
                        }

                        const filename = crypto.randomBytes(16).toString('hex') + '.ico';
                        const filepath = path.join('public', 'icons', filename);
                        await fs.promises.writeFile(filepath, Buffer.from(buffer));

                        const iconPath = '/icons/' + filename;
                        await linkModel.setIcon(row.id, iconPath);
                        return { status: 'ok', title: row.title, host };
                    } catch {
                        return { status: 'fail', title: row.title, host };
                    }
                })
            );

            for (const r of results) {
                if (r.status === 'fulfilled' && r.value) {
                    if (r.value.status === 'ok') {
                        task.success++;
                        addLog(taskId, `✓ ${r.value.title} (${r.value.host})`, 'success');
                    } else if (r.value.status === 'fail') {
                        task.failed++;
                        addLog(taskId, `✗ ${r.value.title} (${r.value.host}) - 获取失败`, 'error');
                    } else {
                        task.skipped++;
                        addLog(taskId, `⊘ ${r.value.title} (${r.value.host}) - 跳过`, 'warn');
                    }
                }
                task.processed = task.success + task.failed + task.skipped;
                task.updatedAt = new Date().toISOString();
            }
        }

        // Process in concurrent batches
        for (let i = 0; i < rows.length; i += CONCURRENCY) {
            // Check cancellation before each batch
            const currentTask = tasks.get(taskId);
            if (!currentTask || currentTask.status === Status.CANCELLED) {
                cancelFlag = true;
                break;
            }

            const batch = rows.slice(i, i + CONCURRENCY);
            await processBatch(batch);

            // Keep logs trimmed (max 200 entries)
            if (task.logs.length > 200) {
                task.logs = task.logs.slice(-150);
            }
        }

        if (cancelFlag || task.status === Status.CANCELLED) {
            completeTask(taskId, Status.CANCELLED);
            addLog(taskId, '任务已取消', 'warn');
        } else {
            completeTask(taskId, Status.DONE);
            addLog(taskId, `完成: ${task.success} 成功, ${task.failed} 失败, ${task.skipped} 跳过`, 'info');
        }
    } catch (err) {
        console.error(`[Task] 图标获取异常: ${err.message}`);
        addLog(taskId, `错误: ${err.message}`, 'error');
        completeTask(taskId, Status.FAILED);
    }
}

module.exports = {
    Status,
    createTask,
    getTask,
    getTasks,
    addLog,
    updateProgress,
    completeTask,
    cancelTask,
    runIconFetchTask,
};
