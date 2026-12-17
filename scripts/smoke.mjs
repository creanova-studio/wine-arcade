#!/usr/bin/env node
/**
 * Wine Arcade / Vino a Rodríguez — headless smoke test over the production build.
 *
 * Serves ./dist with a tiny static server, opens Chrome/Edge headless through
 * the DevTools protocol (CDP), boots the app at 1080x1920, walks the menu,
 * attract mode, records panel, starts every game, dispatches synthetic touch
 * input, finishes each run -> results -> back to menu, and asserts there are no
 * console errors or runtime exceptions. Screenshots are written to
 * artifacts/smoke/.
 *
 * Usage: node scripts/smoke.mjs [--headed] [--keep]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const ARTIFACTS = path.join(ROOT, 'artifacts', 'smoke');
const HEADED = process.argv.includes('--headed');
const KEEP = process.argv.includes('--keep');
const GAMES = ['grape-ninja', 'grape-harvest', 'wine-target', 'sommelier-challenge', 'wine-quiz'];
const VIEWPORT = { width: 1080, height: 1920 };

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('No se encontró Chrome/Edge. Definí CHROME_PATH.');
}

function startStaticServer() {
  const server = http.createServer((req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(DIST, urlPath === '/' ? 'index.html' : urlPath);
      if (!filePath.startsWith(DIST)) {
        res.writeHead(403);
        res.end();
        return;
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      res.writeHead(500);
      res.end(String(err));
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function waitForJson(url, timeoutMs = 20000) {
  const start = Date.now();
  let lastErr;
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch (err) {
      lastErr = err;
    }
    await sleep(200);
  }
  throw new Error(`Timeout esperando ${url}: ${lastErr?.message || ''}`);
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.events = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} ${msg.error.data || ''}`));
        else resolve(msg.result);
      } else if (msg.method) {
        const list = this.events.get(msg.method);
        if (list) for (const fn of list) fn(msg.params);
      }
    });
  }

  on(method, fn) {
    if (!this.events.has(method)) this.events.set(method, []);
    this.events.get(method).push(fn);
  }

  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression, { awaitPromise = true } = {}) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
      userGesture: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Page exception: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  async screenshot(name) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const file = path.join(ARTIFACTS, `${name}.png`);
    fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
    return file;
  }

  async mouse(type, x, y, extra = {}) {
    await this.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1,
      pointerType: 'mouse',
      ...extra,
    });
  }

  async click(x, y) {
    await this.mouse('mousePressed', x, y);
    await sleep(40);
    await this.mouse('mouseReleased', x, y);
  }

  async drag(points, stepMs = 16) {
    const first = points[0];
    await this.mouse('mousePressed', first[0], first[1]);
    for (const [x, y] of points.slice(1)) {
      await this.mouse('mouseMoved', x, y);
      await sleep(stepMs);
    }
    const last = points[points.length - 1];
    await this.mouse('mouseReleased', last[0], last[1]);
  }
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    throw new Error('No existe dist/index.html. Ejecutá primero: npm run build');
  }
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  const checks = [];
  const consoleErrors = [];
  const check = (name, ok, detail = '') => {
    checks.push({ name, ok: !!ok, detail });
    console.log(`${ok ? '  ok ' : ' FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  };

  const { server, port } = await startStaticServer();
  const browserPath = findBrowser();
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-smoke-'));
  const debugPort = 9300 + Math.floor(Math.random() * 500);
  const args = [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDir}`,
    `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--hide-scrollbars',
    'about:blank',
  ];
  if (HEADED) args.splice(0, 1);
  const browser = spawn(browserPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  browser.stderr.on('data', () => {});
  let ws;
  let cdp;
  const pageErrors = [];

  try {
    const list = await waitForJson(`http://127.0.0.1:${debugPort}/json/list`);
    const page = list.find((t) => t.type === 'page');
    if (!page) throw new Error('No se encontró página en CDP');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', reject);
    });
    cdp = new CDP(ws);
    cdp.on('Runtime.exceptionThrown', (p) => {
      const text = p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception';
      pageErrors.push(text);
    });
    cdp.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') {
        const text = p.args.map((a) => a.value ?? a.description ?? '').join(' ');
        consoleErrors.push(text);
      }
    });
    cdp.on('Log.entryAdded', (p) => {
      if (p.entry?.level === 'error') consoleErrors.push(p.entry.text || 'log error');
    });

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: VIEWPORT.width,
      height: VIEWPORT.height,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    const url = `http://127.0.0.1:${port}/?nofullscreen=1&smoke=1`;
    await cdp.send('Page.navigate', { url });

    const waitState = async (predicate, timeoutMs = 30000, label = 'state') => {
      const t0 = Date.now();
      while (Date.now() - t0 < timeoutMs) {
        try {
          const state = await cdp.eval('window.__WINE_ARCADE__ ? __WINE_ARCADE__.getState() : null');
          if (state && predicate(state)) return state;
        } catch {
          /* navigation in progress */
        }
        await sleep(200);
      }
      throw new Error(`Timeout esperando ${label}`);
    };

    // --- Boot + menu ---------------------------------------------------------
    await waitState((s) => s.state === 'menu', 40000, 'menu');
    await sleep(1500);
    const boot = await cdp.eval(`({
      webgl: !!document.getElementById('stage').getContext('webgl2') || !!window.__WINE_ARCADE__,
      menuDom: !!document.querySelector('.menu-layer'),
      hasLogo: !!document.querySelector('.menu-tagline'),
      audio: !!window.__WINE_ARCADE__.manager.audio,
      audioFiles: window.__WINE_ARCADE__.manager.audio.failed.size,
    })`);
    check('boot → menú principal', true);
    check('overlay del menú presente (.menu-layer)', boot.menuDom);
    await cdp.screenshot('01-menu');

    // First gesture: audio unlock + records panel
    await cdp.click(150, 300);
    await sleep(300);
    const unlocked = await cdp.eval('window.__WINE_ARCADE__.manager.audio.unlocked');
    check('audio desbloqueado tras primer toque', unlocked === true);
    await sleep(600);
    await cdp.screenshot('02-menu-after-touch');

    // Records panel
    await cdp.eval(`(() => { const b = document.querySelector('.menu-records'); if (b) b.click(); return !!b; })()`);
    await sleep(500);
    const recordsOpen = await cdp.eval(`!!document.querySelector('.records-card')`);
    check('panel de récords abre', recordsOpen);
    await cdp.screenshot('03-records');
    await cdp.eval(`(() => { const b = document.querySelector('.records-close'); if (b) b.click(); })()`);
    await sleep(400);

    // Sound toggle
    const soundBefore = await cdp.eval('window.__WINE_ARCADE__.manager.audio.enabled');
    await cdp.eval(`(() => { const b = document.querySelector('.menu-sound'); if (b) b.click(); })()`);
    await sleep(150);
    const soundAfter = await cdp.eval('window.__WINE_ARCADE__.manager.audio.enabled');
    check('botón de sonido alterna', soundBefore !== soundAfter, `${soundBefore} → ${soundAfter}`);
    await cdp.eval(`(() => { const b = document.querySelector('.menu-sound'); if (b) b.click(); })()`);

    // Attract mode
    await cdp.eval('__WINE_ARCADE__.manager.menu.setAttract(true)');
    await sleep(1200);
    const attractOn = await cdp.eval(`!!document.querySelector('.menu-attract.is-on') && __WINE_ARCADE__.getState().attract`);
    check('modo attract se activa', attractOn === true);
    await cdp.screenshot('04-attract');
    await cdp.click(540, 960);
    await sleep(500);
    const attractOff = await cdp.eval('!__WINE_ARCADE__.getState().attract');
    check('toque despierta del attract', attractOff === true);

    // --- Games ---------------------------------------------------------------
    for (const id of GAMES) {
      console.log(`\n— ${id}`);
      await cdp.eval(`__WINE_ARCADE__.startGame('${id}', { skipIntro: true })`);
      let state;
      try {
        state = await waitState((s) => s.gameId === id && s.state === 'playing', 30000, `${id} playing`);
      } catch (err) {
        check(`${id}: inicia`, false, err.message);
        await cdp.eval('__WINE_ARCADE__.toMenu()');
        await sleep(600);
        continue;
      }
      check(`${id}: inicia`, true);
      await sleep(700);

      if (id === 'grape-ninja') {
        for (let k = 0; k < 4; k++) {
          const y = 900 + k * 120;
          await cdp.drag([
            [120, y],
            [340, y - 60],
            [560, y - 40],
            [780, y + 30],
            [960, y + 90],
          ]);
          await sleep(120);
        }
      } else if (id === 'grape-harvest') {
        await cdp.drag([
          [200, 1500],
          [420, 1500],
          [700, 1480],
          [880, 1500],
        ]);
      } else if (id === 'wine-target') {
        for (const [x, y] of [[540, 760], [300, 900], [760, 980]]) {
          await cdp.click(x, y);
          await sleep(180);
        }
      } else if (id === 'sommelier-challenge') {
        await sleep(300);
        await cdp.eval(`(() => { const b = document.querySelector('.sc-level-btn'); if (b) b.click(); return !!b; })()`);
        await sleep(500);
        await cdp.click(540, 1050);
        await sleep(350);
        await cdp.click(800, 1050);
        await sleep(750);
      } else if (id === 'wine-quiz') {
        await sleep(500);
        const clicked = await cdp.eval(`(() => { const b = document.querySelector('.wq-answers button'); if (b) { b.click(); return true; } return false; })()`);
        check(`${id}: panel de respuestas presente`, clicked === true);
        await sleep(800);
      }
      await sleep(350);
      await cdp.screenshot(`10-game-${id}`);
      const midState = await cdp.eval('__WINE_ARCADE__.getState()');
      check(`${id}: sigue en playing sin errores`, midState.state === 'playing' && midState.errorCount === 0, `errores=${midState.errorCount}`);

      // End the run → results screen
      await cdp.eval(`__WINE_ARCADE__.manager.finishRun({ score: 120, rows: [['Prueba', 'ok']] })`);
      const t0 = Date.now();
      let resultsShown = false;
      while (Date.now() - t0 < 8000) {
        resultsShown = await cdp.eval(`!!document.querySelector('.results-card')`);
        if (resultsShown) break;
        await sleep(200);
      }
      check(`${id}: pantalla de resultados`, resultsShown === true);
      if (resultsShown) {
        await sleep(500);
        await cdp.screenshot(`20-results-${id}`);
        const stored = await cdp.eval(`(() => { const h = __WINE_ARCADE__.manager.storage.getHistory(50); return h.length; })()`);
        check(`${id}: puntaje persistido`, stored > 0, `partidas=${stored}`);
        await cdp.eval(`(() => { const b = document.querySelector('.results-actions .btn-ghost'); if (b) b.click(); })()`);
        const back = await waitState((s) => s.state === 'menu', 12000, 'menú tras resultados').catch(() => null);
        check(`${id}: vuelve al menú`, !!back);
        await sleep(700);
      } else {
        await cdp.eval('__WINE_ARCADE__.toMenu()');
        await sleep(800);
      }
    }

    // Replay flow: start a game, finish, press "VOLVER A JUGAR"
    await cdp.eval(`__WINE_ARCADE__.startGame('grape-ninja', { skipIntro: true })`);
    await waitState((s) => s.state === 'playing' && s.gameId === 'grape-ninja', 20000, 'replay start');
    await sleep(400);
    await cdp.eval(`__WINE_ARCADE__.manager.finishRun({ score: 77 })`);
    await sleep(900);
    await cdp.eval(`(() => { const b = document.querySelector('.results-actions .btn-gold'); if (b) b.click(); })()`);
    const replay = await waitState((s) => s.state === 'playing' && s.gameId === 'grape-ninja', 20000, 'replay').catch(() => null);
    check('VOLVER A JUGAR reinicia la partida', !!replay);
    await cdp.eval('__WINE_ARCADE__.toMenu()');
    await sleep(600);

    const errors = await cdp.eval('__WINE_ARCADE__.getErrors()');
    const finalState = await cdp.eval('__WINE_ARCADE__.getState()');
    check('sin errores internos del juego', errors.length === 0, errors.map((e) => e.message).join(' | ').slice(0, 300));
    check('sin excepciones de página', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300));
    check('sin errores de consola', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 300));
    check('estado final en menú', finalState.state === 'menu');
    await cdp.screenshot('99-final-menu');
  } finally {
    try {
      ws?.close();
    } catch {
      /* ignore */
    }
    if (!KEEP) {
      try {
        browser.kill();
      } catch {
        /* ignore */
      }
    }
    server.close();
    await sleep(300);
    try {
      fs.rmSync(userDir, { recursive: true, force: true });
    } catch {
      /* locked files on Windows are fine */
    }
  }

  const failed = checks.filter((c) => !c.ok);
  console.log(`\n${checks.length - failed.length}/${checks.length} checks OK`);
  if (failed.length) {
    console.log('Fallos:');
    for (const f of failed) console.log(` - ${f.name}${f.detail ? `: ${f.detail}` : ''}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('smoke error:', err);
  process.exitCode = 1;
});
