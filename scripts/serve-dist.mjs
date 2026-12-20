#!/usr/bin/env node
/**
 * Zero-dependency static server for the production build (`dist/`).
 * Usage: node scripts/serve-dist.mjs [--port 4173] [--host 127.0.0.1] [--dir dist]
 * Works offline. Serves index.html for `/` and extensionless routes, sets
 * immutable caching for hashed assets, and supports Range requests for audio.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

const port = Math.max(1, Math.min(65535, Number(arg('--port', '4173')) || 4173));
const host = arg('--host', '127.0.0.1');
const dir = path.resolve(ROOT, arg('--dir', path.join(ROOT, 'dist')));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(body);
}

function resolveFile(urlPath) {
  let rel;
  try {
    rel = decodeURIComponent(urlPath.split('?')[0]);
  } catch {
    return null;
  }
  if (rel.includes('\0')) return null;
  const candidate = path.normalize(path.join(dir, rel));
  if (candidate !== dir && !candidate.startsWith(dir + path.sep)) return null;
  let stat = null;
  try {
    stat = fs.statSync(candidate);
  } catch {
    /* not found */
  }
  if (stat && stat.isDirectory()) {
    const index = path.join(candidate, 'index.html');
    try {
      const s = fs.statSync(index);
      if (s.isFile()) return { file: index, stat: s };
    } catch {
      /* no index */
    }
    return null;
  }
  if (stat && stat.isFile()) return { file: candidate, stat };
  return null;
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    return;
  }
  const urlPath = req.url || '/';
  let resolved = resolveFile(urlPath === '/' ? '/index.html' : urlPath);
  if (!resolved && !path.extname(urlPath.split('?')[0])) {
    // SPA fallback for extensionless routes.
    resolved = resolveFile('/index.html');
  }
  if (!resolved) {
    send(res, 404, 'Not Found');
    return;
  }
  const ext = path.extname(resolved.file).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const inAssets = resolved.file.startsWith(path.join(dir, 'assets') + path.sep);
  const cache = ext === '.html' ? 'no-cache' : inAssets ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
  const headers = {
    'Content-Type': type,
    'Cache-Control': cache,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
  };
  const size = resolved.stat.size;
  const range = req.headers.range;
  if (range && typeof range === 'string') {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m && (m[1] !== '' || m[2] !== '')) {
      let start = m[1] === '' ? null : Number(m[1]);
      let end = m[2] === '' ? null : Number(m[2]);
      if (start === null && end !== null) {
        start = Math.max(0, size - end);
        end = size - 1;
      } else if (start !== null && end === null) {
        end = size - 1;
      }
      if (start !== null && end !== null && start <= end && start < size) {
        end = Math.min(end, size - 1);
        res.writeHead(206, {
          ...headers,
          'Content-Range': `bytes ${start}-${end}/${size}`,
          'Content-Length': end - start + 1,
        });
        if (req.method === 'HEAD') res.end();
        else fs.createReadStream(resolved.file, { start, end }).pipe(res);
        return;
      }
      send(res, 416, 'Range Not Satisfiable', { 'Content-Range': `bytes */${size}` });
      return;
    }
  }
  res.writeHead(200, { ...headers, 'Content-Length': size });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(resolved.file).on('error', () => res.destroy()).pipe(res);
});

if (!fs.existsSync(path.join(dir, 'index.html'))) {
  console.error(`No se encontró ${path.join(dir, 'index.html')}. Corré "npm run build" primero.`);
  process.exit(1);
}

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.log(`Wine Arcade ya está corriendo en http://${host}:${port}/`);
    process.exit(0);
  }
  console.error(err);
  process.exit(1);
});

server.listen(port, host, () => {
  console.log(`Wine Arcade listo en http://${host}:${port}/  (sirviendo ${dir})`);
});
