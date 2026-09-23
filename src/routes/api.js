const express = require('express');
const router = express.Router();
const { requireLogin } = require('../middleware/auth');
const categoryModel = require('../models/category');
const { log, Levels } = require('../utils/logger');
const taskManager = require('../utils/taskManager');

router.get('/api/categories', async (req, res) => {
    try {
        const categories = await categoryModel.getAll();
        console.log(`[API] 获取分类: ${categories.length} 个`);
        res.json({ success: true, categories });
    } catch (err) {
        console.error(`[API] 获取分类错误: ${err.message}`);
        res.json({ success: false, message: '获取分类失败' });
    }
});

// Start icon fetch task
router.post('/api/batch-fetch-icons', requireLogin, async (req, res) => {
    try {
        const user = req.session.user;
        const task = taskManager.createTask('批量获取图标', user.id, user.username);

        // Check if there's already a running task
        const existingTasks = taskManager.getTasks(user.id, 5);
        const running = existingTasks.find(t => t.status === taskManager.Status.RUNNING);
        if (running) {
            taskManager.addLog(task.id, '存在运行中的任务，已取消旧任务', 'warn');
            taskManager.cancelTask(running.id);
        }

        // Start task in background
        setImmediate(() => {
            taskManager.runIconFetchTask(task.id, { concurrency: 5 });
        });

        console.log(`[API] 启动图标获取任务: ${task.id}`);
        log(req, 'BATCH_FETCH_ICONS', `启动图标获取任务 (ID: ${task.id})`, Levels.INFO);

        res.json({ success: true, taskId: task.id, message: '任务已启动' });
    } catch (err) {
        console.error(`[API] 启动任务异常: ${err.message}`);
        res.json({ success: false, message: '启动失败: ' + err.message });
    }
});

// Query task status
router.get('/api/task/:taskId', requireLogin, (req, res) => {
    const task = taskManager.getTask(req.params.taskId);
    if (!task) {
        return res.json({ success: false, message: '任务不存在' });
    }
    res.json({ success: true, task });
});

// Query all tasks for current user
router.get('/api/tasks', requireLogin, (req, res) => {
    const tasks = taskManager.getTasks(req.session.user.id, 10);
    res.json({ success: true, tasks });
});

// Cancel task
router.post('/api/task/:taskId/cancel', requireLogin, (req, res) => {
    const ok = taskManager.cancelTask(req.params.taskId);
    if (ok) {
        console.log(`[API] 取消任务: ${req.params.taskId}`);
        res.json({ success: true, message: '任务已取消' });
    } else {
        res.json({ success: false, message: '任务无法取消（不存在或非运行状态）' });
    }
});

module.exports = router;
