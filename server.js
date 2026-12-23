// Minimal static server (no dependencies). Start with: node server.js
// PORT=8080 by default. HOST=0.0.0.0 makes it reachable from other devices on your network.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '127.0.0.1';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};
// Only these top-level entries are ever served.
const PUBLIC = new Set(['index.html', 'learn.html', 'play.html', 'scout.html', 'post.html', 'css', 'js', 'vendor', 'assets', 'manifest.webmanifest', 'sw.js', 'LICENSE']);
// Big files that never change for a given version: cache them for a week.
const LONG_CACHE = /^(vendor|assets)\//;

const etags = new Map();

createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const url = new URL(req.url, 'http://localhost');
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = resolve(ROOT, `.${path}`);
    const rel = relative(ROOT, file);
    const parts = rel.split(sep);
    // Inside ROOT, no dotfiles (.git, .env…) and only public folders.
    if (!rel || rel.startsWith('..') || parts.some((p) => p.startsWith('.')) || !PUBLIC.has(parts[0])) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found.');
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');

    const cacheKey = `${file}:${info.mtimeMs}:${info.size}`;
    let entry = etags.get(file);
    if (!entry || entry.key !== cacheKey) {
      const body = await readFile(file);
      entry = { key: cacheKey, body, etag: `"${createHash('sha1').update(body).digest('base64url')}"` };
      etags.set(file, entry);
    }
    const headers = {
      'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': LONG_CACHE.test(rel.split(sep).join('/')) ? 'public, max-age=604800' : 'no-cache',
      ETag: entry.etag,
      'X-Content-Type-Options': 'nosniff',
    };
    if (req.headers['if-none-match'] === entry.etag) {
      res.writeHead(304, headers).end();
      return;
    }
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : entry.body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found.');
  }
}).listen(PORT, HOST, () => {
  console.log(`Tabiya is running at http://localhost:${PORT}`);
});
