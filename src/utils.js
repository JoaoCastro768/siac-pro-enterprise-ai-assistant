const fs = require('fs');
const path = require('path');

function parseBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk.toString();
      if (raw.length > 1_000_000) req.destroy();
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer'
  });
  res.end(body);
}

function sendError(res, status, message, code = 'error') {
  sendJson(res, status, { error: { code, message } });
}

function notFound(res) {
  sendError(res, 404, 'Recurso não encontrado.', 'not_found');
}

function serveStatic(req, res, root) {
  const url = new URL(req.url, 'http://localhost');
  const requested = url.pathname === '/' ? '/index.html' : url.pathname;
  const filePath = path.join(root, path.normalize(requested).replace(/^\/+/, ''));
  if (!filePath.startsWith(root)) return sendError(res, 403, 'Acesso negado.', 'forbidden');
  fs.readFile(filePath, (err, data) => {
    if (err) return notFound(res);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = {
      '.html': 'text/html; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml'
    }[ext] || 'text/plain; charset=utf-8';
    res.writeHead(200, {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer'
    });
    res.end(data);
  });
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, salt, ...safe } = user;
  return safe;
}

function uniqueTextList(value) {
  if (Array.isArray(value)) return [...new Set(value.map(v => String(v).trim()).filter(Boolean))];
  if (!value) return [];
  return [...new Set(String(value).split(',').map(v => v.trim()).filter(Boolean))];
}

function requireFields(body, fields) {
  const missing = fields.filter(field => body[field] === undefined || body[field] === null || String(body[field]).trim() === '');
  return missing;
}

module.exports = { parseBody, sendJson, sendError, notFound, serveStatic, sanitizeUser, uniqueTextList, requireFields };
