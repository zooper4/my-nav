const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { requireLogin } = require('../middleware/auth');
const { getClientIp } = require('../utils/crypto');
const categoryModel = require('../models/category');
const linkModel = require('../models/link');
const logModel = require('../models/log');

router.get('/api/categories', async (req, res) => {
    try {
        const categories = await categoryModel.getAll();
        res.json({ success: true, categories });
    } catch (err) {
        console.error('Get Categories Error:', err);
        res.json({ success: false, message: '获取分类失败' });
    }
});

router.post('/api/batch-fetch-icons', requireLogin, async (req, res) => {
    try {
        res.json({ success: true, message: '后台获取图标中，请稍后刷新查看' });

        setImmediate(async () => {
            const rows = await linkModel.getWithoutIcon();
            let successCount = 0;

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
                    /* skip */
                }
            };

            for (const row of rows) {
                await processOne(row);
            }

            logModel.write(
                req.session.user.id,
                req.session.user.username,
                'BATCH_FETCH_ICONS',
                `批量获取图标: ${successCount}/${rows.length} 个成功`,
                getClientIp(req)
            );
            console.log(`Batch fetch icons completed: ${successCount}/${rows.length}`);
        });
    } catch (err) {
        console.error('Batch Fetch Icons Error:', err);
        res.json({ success: false, message: '启动失败' });
    }
});

module.exports = router;
