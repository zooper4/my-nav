const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { requireLogin } = require('../middleware/auth');
const { getClientIp } = require('../utils/crypto');
const categoryModel = require('../models/category');
const linkModel = require('../models/link');
const { log, Levels } = require('../utils/logger');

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

router.post('/api/batch-fetch-icons', requireLogin, async (req, res) => {
    try {
        console.log(`[API] 开始批量获取图标`);
        res.json({ success: true, message: '后台获取图标中，请稍后刷新查看' });

        setImmediate(async () => {
            try {
                const rows = await linkModel.getWithoutIcon();
                console.log(`[API] 待处理图标: ${rows.length} 个链接`);
                let successCount = 0;
                let failCount = 0;

                const processOne = async (row) => {
                    const favUrl = row.url.startsWith('http') ? row.url : 'http://' + row.url;
                    const m = favUrl.match(/^https?:\/\/[^\/]+/i);
                    if (!m) return;

                    const iconUrl = m[0] + '/favicon.ico';

                    try {
                        const response = await fetch(iconUrl, { timeout: 5000 });
                        if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return;
                        const buffer = await response.arrayBuffer();
                        if (buffer.byteLength > 102400) return;

                        const filename = crypto.randomBytes(16).toString('hex') + '.ico';
                        const filepath = path.join('public', 'icons', filename);
                        await fs.promises.writeFile(filepath, Buffer.from(buffer));

                        const iconPath = '/icons/' + filename;
                        await linkModel.setIcon(row.id, iconPath);
                        successCount++;
                    } catch {
                        failCount++;
                    }
                };

                for (const row of rows) {
                    await processOne(row);
                }

                console.log(`[API] 图标获取完成: ${successCount}/${rows.length} 成功, ${failCount} 失败`);
                log(req, 'BATCH_FETCH_ICONS', `批量获取图标: ${successCount}/${rows.length} 成功`, Levels.INFO);
            } catch (err) {
                console.error(`[API] 批量图标异常: ${err.message}`);
            }
        });
    } catch (err) {
        console.error(`[API] 批量图标启动异常: ${err.message}`);
        res.json({ success: false, message: '启动失败' });
    }
});

module.exports = router;
