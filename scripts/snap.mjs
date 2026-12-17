#!/usr/bin/env node
/**
 * Visual snapshot helper: serves ./dist, opens headless Chrome via CDP and
 * captures 1080x1920 screenshots of the menu (hero, attract, simple keyboard
 * name entry typed ANA, stations, records, played stations, final summary),
 * each game station (after a few seconds of play) into artifacts/snap/.
 * Usage: node scripts/snap.mjs [--only menu,grape-ninja]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'artifacts', 'snap');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.wav': 'audio/wav', '.svg': 'image/svg+xml' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
const GAMES = ['grape-ninja', 'grape-harvest', 'wine-target', 'sommelier-challenge', 'wine-quiz'];

function findBrowser() {
  for (const c of [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']) {
    if (c && fs.existsSync(c)) return c;
  }
  throw new Error('No Chrome/Edge');
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.seq = 0; this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id); this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((res, rej) => { this.pending.set(id, { resolve: res, reject: rej }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async eval(expression, awaitPromise = true) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  }
  async shot(name) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.data, 'base64'));
    console.log('shot', name);
  }
  async click(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  }
  async drag(pts) {
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts[0][0], y: pts[0][1], button: 'left', buttons: 1, clickCount: 1 });
    for (const [x, y] of pts.slice(1)) { await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 }); await sleep(30); }
    const l = pts[pts.length - 1];
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: l[0], y: l[1], button: 'left', buttons: 0, clickCount: 1 });
  }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent((req.url || '/').split('?')[0]);
    const f = path.join(DIST, p === '/' ? 'index.html' : p);
    if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const dbg = 9800 + Math.floor(Math.random() * 100);
  const udir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-snap-'));
  const browser = spawn(findBrowser(), ['--headless=new', `--remote-debugging-port=${dbg}`, `--user-data-dir=${udir}`, '--window-size=1080,1920', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore'] });
  let ws;
  try {
    let list = null;
    for (let i = 0; i < 60 && !list; i++) { try { list = await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json(); } catch { await sleep(200); } }
    const page = list.find((t) => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    const cdp = new CDP(ws);
    await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: true });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/?nofullscreen=1&snap=1` });
    for (let i = 0; i < 150; i++) {
      try { if ((await cdp.eval('window.__WINE_ARCADE__ && __WINE_ARCADE__.getState().state')) === 'menu') break; } catch { /* loading */ }
      await sleep(200);
    }
    await sleep(2600);
    const want = (k) => !only || only.includes(k) || only.includes('all');
    // Real tap at the control centre (same hooks the totem player touches).
    const tapEl = async (selector) => {
      const point = await cdp.eval(`(() => {
        const node = document.querySelector(${JSON.stringify(selector)});
        if (!node) return null;
        const r = node.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return null;
        const x = Math.round(r.left + r.width / 2);
        const y = Math.round(r.top + r.height / 2);
        const hit = document.elementFromPoint(x, y);
        return { x, y, ok: !!hit && (hit === node || node.contains(hit)) };
      })()`);
      if (!point || !point.ok) return false;
      await cdp.click(point.x, point.y);
      return true;
    };
    const waitFor = async (expression, timeoutMs = 10000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < timeoutMs) {
        try {
          if (await cdp.eval(expression)) return true;
        } catch {
          /* between views */
        }
        await sleep(100);
      }
      return false;
    };
    if (want('menu')) {
      await cdp.shot('menu-hero');
      await cdp.click(150, 300);
      await sleep(700);
      await cdp.eval('__WINE_ARCADE__.manager.menu.setAttract(true)');
      await sleep(1400);
      await cdp.shot('attract');
      await cdp.eval('__WINE_ARCADE__.manager.menu.setAttract(false)');
      await sleep(500);
      // Hero JUGAR → name-entry keyboard → ANA (simple keyboard: letter keys
      // emit uppercase directly) → LISTO → stations view
      await tapEl('.menu-play');
      await waitFor(`!!document.querySelector('.name-entry')`);
      await sleep(350);
      await cdp.shot('name-entry');
      for (const key of ['A', 'N', 'A']) {
        await tapEl(`.name-entry-key[data-key="${key}"]`);
        await sleep(110);
      }
      await sleep(250);
      await cdp.shot('name-entry-typed');
      await tapEl('.name-entry-confirm');
      await waitFor(`!!document.querySelector('.menu-layer[data-view="stations"]')`);
      await sleep(700);
      await cdp.shot('menu-stations');
      await tapEl('.menu-records');
      await waitFor(`!!document.querySelector('.records-card')`);
      await sleep(450);
      await cdp.shot('records-empty');
      await tapEl('.records-close');
      await sleep(450);

      // Single-play turn (S9): four stations played → stations with played
      // cards; fifth → final summary modal → TERMINAR clears the player (hero),
      // so the per-game shots below start as a fresh guest identity.
      for (let i = 0; i < GAMES.length; i++) {
        const id = GAMES[i];
        await cdp.eval(`__WINE_ARCADE__.startGame('${id}', { skipIntro: true })`);
        await waitFor(`__WINE_ARCADE__.getState().state === 'playing' && __WINE_ARCADE__.getState().gameId === '${id}'`, 30000);
        await sleep(400);
        if (id === 'sommelier-challenge') {
          // The sommelier level picker (.sc-layer, z-index 40) sits above the
          // results modal (z-index 25) when finishRun is called by script, so
          // choose a level first to close the picker through the normal flow.
          const levelPicked = await tapEl('.sc-level-btn');
          await sleep(450);
          if (!levelPicked) console.log('warn: selector de nivel de sommelier no alcanzable');
        }
        await cdp.eval(`__WINE_ARCADE__.manager.finishRun({ score: 120 })`);
        await waitFor(`!!document.querySelector('.results-card')`, 10000);
        await sleep(650);
        const switched = await tapEl('.results-actions .results-switch');
        if (!switched) {
          if (i < GAMES.length - 1) {
            console.log('info: results-switch no alcanzable, volviendo a estaciones por API', id);
            await cdp.eval(`__WINE_ARCADE__.toMenu({ view: 'stations' })`);
          } else {
            console.log('warn: botón de resultados no alcanzable', id);
          }
        }
        if (i < GAMES.length - 1) {
          await waitFor(`!!document.querySelector('.menu-layer[data-view="stations"]')`, 12000);
          await sleep(800);
          if (i === GAMES.length - 2) await cdp.shot('menu-stations-played');
        } else {
          await waitFor(`!!document.querySelector('.final-card')`, 10000);
          await sleep(700);
          await cdp.shot('final-summary');
          await tapEl('.final-card .final-end');
          await waitFor(`__WINE_ARCADE__.getState().state === 'menu' && __WINE_ARCADE__.getState().view === 'hero'`, 12000);
          await sleep(800);
        }
      }
    }
    for (const id of GAMES) {
      if (!want(id)) continue;
      await cdp.eval(`__WINE_ARCADE__.startGame('${id}', { skipIntro: true })`);
      for (let i = 0; i < 100; i++) {
        try { if ((await cdp.eval('__WINE_ARCADE__.getState().state')) === 'playing') break; } catch { /* loading */ }
        await sleep(200);
      }
      await sleep(1600);
      if (id === 'grape-ninja') {
        for (let k = 0; k < 3; k++) {
          await cdp.drag([[120, 760 + k * 140], [360, 720 + k * 140], [600, 760 + k * 140], [840, 820 + k * 140], [960, 860 + k * 140]]);
          await sleep(160);
        }
        await sleep(350);
      } else if (id === 'grape-harvest') {
        await sleep(1400);
        await cdp.drag([[220, 1400], [420, 1400], [540, 1380], [660, 1400], [700, 1400]]);
        await sleep(600);
      } else if (id === 'wine-target') {
        await cdp.click(540, 720);
        await sleep(600);
        await cdp.click(410, 880);
        await sleep(500);
      } else if (id === 'sommelier-challenge') {
        await cdp.eval(`(() => { const b = document.querySelector('.sc-level-btn'); if (b) b.click(); })()`);
        await sleep(900);
        await cdp.shot('sommelier-levels');
        await cdp.click(180, 900);
        await sleep(700);
        await cdp.shot('sommelier-flip');
      } else if (id === 'wine-quiz') {
        await sleep(600);
        await cdp.click(540, 980);
        await sleep(500);
      }
      await cdp.shot(`game-${id}`);
      const st = await cdp.eval('JSON.stringify(__WINE_ARCADE__.getState())');
      console.log(id, st);
      await cdp.eval('__WINE_ARCADE__.toMenu()');
      await sleep(1200);
    }
  } finally {
    try { ws?.close(); } catch { /* */ }
    try { browser.kill(); } catch { /* */ }
    server.close();
    await sleep(300);
    try { fs.rmSync(udir, { recursive: true, force: true }); } catch { /* */ }
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
