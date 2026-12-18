#!/usr/bin/env node
/**
 * Visual model gallery: serves the repository through Vite's programmatic
 * middleware dev server, opens headless Chrome/Edge over CDP and renders every
 * procedural model kind in WINE_OBJECT_KINDS into artifacts/models/<kind>.png
 * with the same framing, lighting and background for visual inspection.
 * Usage: node scripts/models-gallery.mjs [--only kind,kind,...]
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'artifacts', 'models');
const WIDTH = 1024;
const HEIGHT = 1024;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  let only = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--only' || arg.startsWith('--only=')) {
      const raw = arg === '--only' ? argv[++i] : arg.slice('--only='.length);
      if (!raw) throw new Error('--only expects a comma-separated list of model kinds');
      only = raw.split(',').map((s) => s.trim()).filter(Boolean);
      if (!only.length) throw new Error('--only expects a comma-separated list of model kinds');
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { only };
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  throw new Error('No Chrome/Edge executable found (set CHROME_PATH to override)');
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.onEvent = null;
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
        return;
      }
      if (msg.method && this.onEvent) this.onEvent(msg);
    });
  }

  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression, awaitPromise = true) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    }
    return result.result?.value;
  }
}

function createHttpServer(vite) {
  return http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${WIDTH}, initial-scale=1">
<title>Wine Arcade model gallery</title>
<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#8a8782}canvas{display:block;width:100vw;height:100vh}</style>
</head>
<body>
<canvas id="gallery" width="${WIDTH}" height="${HEIGHT}"></canvas>
<script type="module" src="/scripts/models-gallery/gallery.js"></script>
</body>
</html>`);
      return;
    }
    vite.middlewares(req, res, () => {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Not found: ${pathname}`);
    });
  });
}

async function stopBrowser(browser, userDataDir) {
  if (browser && browser.exitCode === null) {
    try {
      browser.kill();
    } catch {
      /* already gone */
    }
    await Promise.race([
      new Promise((resolve) => browser.once('exit', resolve)),
      sleep(1500),
    ]);
  }
  if (userDataDir) {
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      /* best effort temp cleanup */
    }
  }
}

async function main() {
  const { only } = parseArgs(process.argv.slice(2));
  fs.mkdirSync(OUT, { recursive: true });

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-models-gallery-'));
  const userDataDir = path.join(tempDir, 'chrome-profile');
  let vite = null;
  let server = null;
  let browser = null;
  let ws = null;

  try {
    const { createServer } = await import('vite');
    vite = await createServer({
      root: ROOT,
      configFile: false,
      cacheDir: path.join(tempDir, 'vite-cache'),
      logLevel: 'error',
      appType: 'custom',
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
      },
    });

    server = createHttpServer(vite);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const port = server.address().port;

    const debugPort = await freePort();
    browser = spawn(findBrowser(), [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--mute-audio',
      '--no-first-run',
      '--disable-extensions',
      '--hide-scrollbars',
      'about:blank',
    ], { stdio: ['ignore', 'ignore', 'ignore'] });

    let targets = null;
    for (let attempt = 0; attempt < 80 && !targets; attempt++) {
      try {
        const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
        const list = await response.json();
        if (list.some((target) => target.type === 'page')) targets = list;
      } catch {
        /* browser still starting */
      }
      if (!targets) await sleep(200);
    }
    if (!targets) throw new Error('Timed out waiting for Chrome/Edge DevTools endpoint');
    const page = targets.find((target) => target.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    const cdp = new CDP(ws);
    const pageErrors = [];
    cdp.onEvent = (msg) => {
      if (msg.method === 'Runtime.exceptionThrown') {
        const details = msg.params?.exceptionDetails;
        pageErrors.push(details?.exception?.description || details?.text || 'Runtime exception');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const text = (msg.params.args || [])
          .map((arg) => arg.value ?? arg.description ?? arg.type)
          .join(' ');
        pageErrors.push(`console.error: ${text}`);
      }
    };

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });

    let ready = false;
    for (let attempt = 0; attempt < 150; attempt++) {
      try {
        ready = (await cdp.eval('window.__MODEL_GALLERY__?.ready === true')) === true;
      } catch {
        /* module still loading */
      }
      if (ready) break;
      if (pageErrors.length) break;
      await sleep(200);
    }
    if (!ready) {
      throw new Error(`Gallery page did not become ready${pageErrors.length ? `: ${pageErrors.join(' | ')}` : ''}`);
    }

    const allKinds = await cdp.eval('window.__MODEL_GALLERY__.kinds');
    let selected = allKinds;
    if (only) {
      const requested = only.includes('all') ? allKinds : [...new Set(only)];
      const unknown = requested.filter((kind) => !allKinds.includes(kind));
      if (unknown.length) {
        throw new Error(`Unknown model kind(s): ${unknown.join(', ')}. Available: ${allKinds.join(', ')}`);
      }
      selected = requested;
    }

    let captured = 0;
    for (const kind of selected) {
      const info = await cdp.eval(`window.__MODEL_GALLERY__.show(${JSON.stringify(kind)})`);
      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        fromSurface: true,
        clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 },
      });
      const file = path.join(OUT, `${kind}.png`);
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      captured++;
      console.log(`captured ${kind} -> artifacts/models/${kind}.png size=${info.size.join('x')} radius=${info.radius}`);
    }

    const inPageErrors = await cdp.eval('window.__MODEL_GALLERY__.getErrors()');
    const allErrors = [...pageErrors, ...(inPageErrors || [])];
    console.log(`captured ${captured}/${selected.length} model kind(s) into artifacts/models/`);
    if (allErrors.length) {
      throw new Error(`Page errors detected (${allErrors.length}): ${allErrors.join(' | ')}`);
    }
    console.log('page errors: 0');
  } finally {
    if (ws) {
      try {
        ws.close();
      } catch {
        /* already closed */
      }
    }
    await stopBrowser(browser, userDataDir);
    if (server) {
      try {
        server.close();
      } catch {
        /* already closed */
      }
    }
    if (vite) {
      try {
        await vite.close();
      } catch {
        /* already closed */
      }
    }
    try {
      fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      /* best effort temp cleanup */
    }
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
