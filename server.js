import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import negotiate from './api/negotiate.js';
import status from './api/status.js';
const root = resolve('public');
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  res.status = code => { res.statusCode = code; return res; };
  res.json = body => { res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(body)); };
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','same-origin');
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/api/status') return await status(req, res);
    if (pathname === '/api/negotiate') {
      let raw = '';
      for await (const chunk of req) { raw += chunk; if (Buffer.byteLength(raw) > 8192) return res.status(413).json({ error: 'Request too large' }); }
      try { req.body = raw ? JSON.parse(raw) : null; } catch { return res.status(400).json({ error: 'Invalid JSON' }); }
      return await negotiate(req, res);
    }
    if (!['GET','HEAD'].includes(req.method)) return res.status(405).end();
    const file = resolve(root, '.' + decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + '/') && !file.startsWith(root + '\\')) return res.status(403).end();
    const content = await readFile(file);
    res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream');
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch { res.status(404).end('Not found'); }
});
server.listen(Number(process.env.PORT) || 3000, '0.0.0.0', () => console.log(`Occupied! http://localhost:${server.address().port} (${process.env.GEMINI_API_KEY ? 'AI enabled' : 'scripted practice; set GEMINI_API_KEY for AI'})`));
