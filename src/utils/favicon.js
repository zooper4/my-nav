const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// ---- 配置 ----
const MAX_ICON_SIZE = 1024 * 1024; // 1MB
const DEFAULT_TIMEOUT = 8000;
const HTML_TIMEOUT = 10000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// ---- 基础工具 ----
function normalizeUrl(url) {
    let u = (url || '').trim();
    if (!u) return null;
    if (!/^https?:\/\//i.test(u)) u = 'http://' + u;
    try {
        return new URL(u);
    } catch {
        return null;
    }
}

function isPrivateHost(hostname) {
    const h = (hostname || '').toLowerCase();
    if (!h) return true;
    if (h === 'localhost') return true;
    if (h.endsWith('.local')) return true;
    if (h.endsWith('.internal')) return true;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
        const parts = h.split('.').map(Number);
        if (parts.some(p => p > 255)) return false;
        const [a, b] = parts;
        if (a === 10) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 192 && b === 168) return true;
        if (a === 127) return true;
        if (a === 169 && b === 254) return true;
    }
    return false;
}

function fetchWithTimeout(url, options = {}) {
    const timeout = options.timeout || DEFAULT_TIMEOUT;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    return fetch(url, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
            'User-Agent': UA,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        },
    }).finally(() => clearTimeout(timer));
}

// 根据魔数识别图片类型
function sniffImageType(buf) {
    if (!buf || buf.length < 8) return null;
    // ICO
    if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) return { ext: '.ico', mime: 'image/x-icon' };
    // PNG
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { ext: '.png', mime: 'image/png' };
    // JPEG
    if (buf[0] === 0xff && buf[1] === 0xd8) return { ext: '.jpg', mime: 'image/jpeg' };
    // GIF
    if (buf.toString('ascii', 0, 3) === 'GIF') return { ext: '.gif', mime: 'image/gif' };
    // WEBP
    if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { ext: '.webp', mime: 'image/webp' };
    // SVG (xml or svg tag)
    const head = buf.slice(0, 512).toString('utf8').trimStart();
    if (/^<\?xml|^<svg/i.test(head)) return { ext: '.svg', mime: 'image/svg+xml' };
    return null;
}

// 从 HTML 提取 icon link 的 href（解析 <link rel="icon">）
function extractIconFromHtml(html, baseUrl) {
    if (!html) return [];
    const links = [];
    const re = /<link[^>]*>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
        const tag = m[0];
        if (!/rel\s*=\s*["'][^"']*icon[^"']*["']/i.test(tag)) continue;
        const hrefMatch = tag.match(/href\s*=\s*["']([^"']+)["']/i);
        if (!hrefMatch) continue;
        let url;
        try {
            url = new URL(hrefMatch[1], baseUrl).href;
        } catch {
            continue;
        }
        // 优先 score：apple-touch-icon 高分，svg/png 比 ico 高清
        let score = 0;
        if (/apple-touch-icon/i.test(tag)) score += 10;
        if (/\.(svg|png|webp|avif)/i.test(url)) score += 5;
        if (/\.ico/i.test(url)) score += 3;
        if (hrefMatch[1].startsWith('data:')) continue;
        links.push({ url, score });
    }
    links.sort((a, b) => b.score - a.score);
    return links.map(l => l.url);
}

// 验证下载的是否真图片并返回 buffer
async function downloadImage(url, timeout) {
    try {
        const res = await fetchWithTimeout(url, { timeout: timeout || 5000 });
        if (!res.ok) return null;
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        // content-type 明确是图片时直接接受；否则依赖魔数
        const buffer = Buffer.from(await res.arrayBuffer());
        if (buffer.length === 0 || buffer.length > MAX_ICON_SIZE) return null;

        const type = sniffImageType(buffer);
        if (!type) {
            // content-type 是图片但魔数识别失败（少见）也放行，默认 png
            if (contentType.startsWith('image/')) return { buffer, ext: '.png', source: url };
            return null;
        }
        return { buffer, ext: type.ext, source: url };
    } catch {
        return null;
    }
}

// 获取某站点首页 HTML
async function getHomeHtml(origin) {
    try {
        const res = await fetchWithTimeout(origin + '/', { timeout: HTML_TIMEOUT });
        if (!res.ok) return null;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('text/html')) return null;
        return await res.text();
    } catch {
        return null;
    }
}

// 核心：多级回退获取站点 favicon 二进制
async function fetchFavicon(url) {
    const parsed = normalizeUrl(url);
    if (!parsed) return null;
    if (isPrivateHost(parsed.hostname)) return null;

    const origin = parsed.origin; // https://example.com
    const host = parsed.hostname;

    // 第一梯队：快速直接尝试（并行抢答，谁先成功用谁）
    const direct = [];
    direct.push(`${origin}/favicon.ico`);
    direct.push(`${origin}/favicon.png`);
    direct.push(`${origin}/apple-touch-icon.png`);
    direct.push(`https://www.google.com/s2/favicons?domain=${host}&sz=64`);
    direct.push(`https://favicon.im/${host}`);
    if (host.endsWith('.github.io')) {
        direct.unshift('https://github.com/favicon.ico');
    }

    try {
        const winner = await Promise.any(direct.map(async (c) => {
            const img = await downloadImage(c, 3500);
            if (!img) throw new Error('fail');
            return img;
        }));
        return winner;
    } catch {
        // 第一梯队全部失败，进入 HTML 解析
    }

    // 第二梯队：解析首页 HTML 中的 <link rel="icon">（可能有高清/特殊路径）
    const html = await getHomeHtml(origin);
    if (html) {
        const fromHtml = extractIconFromHtml(html, origin);
        for (const iconUrl of fromHtml) {
            const img = await downloadImage(iconUrl, 4000);
            if (img) return img;
        }
    }

    // 第三梯队：其他聚合服务并行抢答
    const backup = [
        `https://favicon.im/${host}?larger=true`,
        `https://icons.duckduckgo.com/ip3/${host}.ico`,
        `https://www.google.com/s2/favicons?domain=${host}&sz=128`,
        `https://t0.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(host)}&size=64`,
    ];

    try {
        const winner = await Promise.any(backup.map(async (c) => {
            const img = await downloadImage(c, 5000);
            if (!img) throw new Error('no-icon');
            return img;
        }));
        return winner;
    } catch {
        return null;
    }
}

function saveIcon(buffer, ext) {
    const filename = crypto.randomBytes(16).toString('hex') + (ext || '.png');
    const filepath = path.join('public', 'icons', filename);
    fs.writeFileSync(filepath, buffer);
    return '/icons/' + filename;
}

module.exports = {
    fetchFavicon,
    saveIcon,
    sniffImageType,
    isPrivateHost,
    downloadImage,
};
