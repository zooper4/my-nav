const { pool } = require('../src/database/pool');
const { execFile } = require('child_process');
const { promisify } = require('util');
const execFileP = promisify(execFile);

const PROXY = 'http://127.0.0.1:7899';
const CONCURRENCY = 12;
const CONNECT_TIMEOUT = 10;
const MAX_TIME = 20;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function isInternalHost(hostname) {
    if (!hostname) return true;
    const h = hostname.toLowerCase();
    if (h === 'localhost') return true;
    if (h.endsWith('.local') || h.endsWith('.internal')) return true;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
        const p = h.split('.').map(Number);
        if (p.some(x => x > 255)) return false;
        const [a, b] = p;
        return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a === 127 || a === 169;
    }
    return false;
}

function runCurl(url, useProxy) {
    const args = ['-k', '-s', '-o', '/dev/null', '-w', '%{http_code}|%{time_total}', '--connect-timeout', String(CONNECT_TIMEOUT), '-m', String(MAX_TIME), '-A', UA];
    if (useProxy) args.push('-x', PROXY);
    args.push(url);
    return execFileP('curl', args, { timeout: MAX_TIME * 1000 + 3000 })
        .then(res => {
            const parts = res.stdout.trim().split('|');
            return { code: parts[0] || '000', time: parseFloat(parts[1] || 0) };
        })
        .catch(err => {
            const knownCodes = {
                6: 'DNS解析失败', 7: '连接被拒绝', 28: '超时', 35: 'SSL握手失败',
                52: '服务器空响应', 56: '连接重置', 18: '传输中断', 60: 'SSL证书无效',
            };
            return { code: 'ERR', exit: err.code, reason: knownCodes[err.code] || `curl错误(${err.code})` };
        });
}

function classify(proxy, direct) {
    // 任一成功即可访问：国内站直连可达、国外站代理可达都算 OK
    const okP = proxy && proxy.code !== 'ERR' && proxy.code !== '000' ? parseInt(proxy.code, 10) : 0;
    const okD = direct && direct.code !== 'ERR' && direct.code !== '000' ? parseInt(direct.code, 10) : 0;
    const code = okP >= 200 && okP < 400 ? okP : okD >= 200 && okD < 400 ? okD : 0;
    if (code >= 200 && code < 400) {
        const via = (okP >= 200 && okP < 400) ? '代理' : '直连';
        return { cls: 'ok', reason: `${code} ${via}可达` };
    }
    // 无 2xx/3xx，取非错误的最高优先级：401/403(/auth) > 404 > 429 > 5xx
    const codes = [okP, okD].filter(c => c >= 400);
    if (codes.length === 0) {
        const p = proxy?.reason, d = direct?.reason;
        return { cls: 'unreachable', reason: `代理:${p || proxy?.code || '-'} 直连:${d || direct?.code || '-'}` };
    }
    const best = Math.min(...codes);
    if (best === 401 || best === 403) return { cls: 'auth', reason: `${best} 需登录/被拦截` };
    if (best === 404 || best === 410) return { cls: 'notfound', reason: `${best} 页面已不存在` };
    if (best === 429) return { cls: 'rate', reason: '429 限流' };
    if (best >= 500) return { cls: 'serverError', reason: `${best} 服务器错误` };
    return { cls: 'other', reason: `${best} 其他状态` };
}

(async () => {
    const [rows] = await pool.query('SELECT id, title, url FROM nav_links ORDER BY id');
    console.log('开始检测', rows.length, '个网址...');

    const results = [];
    for (let i = 0; i < rows.length; i += CONCURRENCY) {
        const batch = rows.slice(i, i + CONCURRENCY);
        const batchResults = await Promise.all(batch.map(async (row) => {
            let hostname = '';
            try { hostname = new URL(/^https?:/i.test(row.url) ? row.url : 'http://' + row.url).hostname; } catch { hostname = ''; }
            const internal = isInternalHost(hostname);
            if (internal) {
                return { row, internal: true, hostname, cls: 'internal', reason: '内网/保留地址' };
            }
            const [proxy, direct] = await Promise.all([runCurl(row.url, true), runCurl(row.url, false)]);
            const { cls, reason } = classify(proxy, direct);
            return { row, internal: false, hostname, viaProxy: proxy, viaDirect: direct, cls, reason };
        }));
        results.push(...batchResults);
        process.stdout.write(`已检测 ${Math.min(i + CONCURRENCY, rows.length)}/${rows.length}\r`);
    }
    console.log('\n检测完成。\n');

    const groups = {};
    for (const r of results) (groups[r.cls] = groups[r.cls] || []).push(r);
    const order = ['ok', 'auth', 'notfound', 'serverError', 'rate', 'unreachable', 'other', 'internal'];
    for (const cls of order) {
        const list = groups[cls] || [];
        console.log(`【${cls}】 ${list.length}个`);
        list.forEach(r => console.log(`  [${r.row.id}] ${(r.row.title || '').slice(0, 35)} | ${r.row.url} | ${r.reason}`));
        console.log('');
    }
    process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
