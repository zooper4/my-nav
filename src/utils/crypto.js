const crypto = require('crypto');

function sha256(text) {
    return crypto.createHash('sha256').update(text).digest('hex');
}

function generateSalt() {
    return crypto.randomBytes(16).toString('hex');
}

function base64EncodeUTF8(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (const b of bytes) {
        binary += String.fromCharCode(b);
    }
    return btoa(binary);
}

function base64DecodeUTF8(b64) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
}

const hexToBytes = (hex) => {
    const s = hex.replace(/\s+/g, '').toLowerCase();
    if (s.length % 2) throw new Error('Invalid hex string');
    const out = new Uint8Array(s.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
    return out;
};

function computeHash(text, algo = 'sm3') {
    if (algo !== 'sm3' && algo !== 'sha256') throw new Error('Unsupported algorithm');
    return algo === 'sm3'
        ? crypto.createHash('sm3').update(text).digest('hex')
        : sha256(text);
}

function computeHmac(inputHash, salt, algo = 'sm3') {
    if (algo !== 'sm3' && algo !== 'sha256') throw new Error('Unsupported algorithm');
    const secret = hexToBytes(salt);
    return crypto.createHmac(algo, secret).update(inputHash).digest('hex');
}

function hashPasswordForDb(passwordHex, salt) {
    const inputHash = passwordHex;
    return computeHmac(inputHash, salt, 'sm3');
}

function generateCaptcha() {
    const operators = ['+', '-', '*', '/'];
    const operator = operators[Math.floor(Math.random() * operators.length)];

    let num1, num2, result;
    switch (operator) {
        case '+':
            num1 = Math.floor(Math.random() * 20) + 1;
            num2 = Math.floor(Math.random() * 20) + 1;
            result = num1 + num2;
            break;
        case '-':
            num1 = Math.floor(Math.random() * 20) + 10;
            num2 = Math.floor(Math.random() * 9) + 1;
            result = num1 - num2;
            break;
        case '*':
            num1 = Math.floor(Math.random() * 9) + 1;
            num2 = Math.floor(Math.random() * 9) + 1;
            result = num1 * num2;
            break;
        case '/':
            num2 = Math.floor(Math.random() * 9) + 1;
            result = Math.floor(Math.random() * 9) + 1;
            num1 = num2 * result;
            break;
    }

    const text = `${num1}${operator}${num2}=?`;
    const answer = String(result);
    const width = 100;
    const height = 40;
    let svgPath = '';
    for (let i = 0; i < 5; i++) {
        svgPath += `<line x1="${Math.random() * width}" y1="${Math.random() * height}" x2="${Math.random() * width}" y2="${Math.random() * height}" stroke="#ccc" stroke-width="1" />`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="background: #f4f4f4;">
        ${svgPath}
        <text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-family="Arial" font-size="20" font-weight="bold" fill="#333" letter-spacing="2">${text}</text>
    </svg>`;

    return { text: answer, svg };
}

function getClientIp(req) {
    let clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
    if (clientIp && clientIp.substr(0, 7) === '::ffff:') {
        clientIp = clientIp.substr(7);
    }
    return clientIp;
}

module.exports = {
    sha256,
    generateSalt,
    base64EncodeUTF8,
    base64DecodeUTF8,
    hexToBytes,
    computeHash,
    computeHmac,
    hashPasswordForDb,
    generateCaptcha,
    getClientIp,
};
