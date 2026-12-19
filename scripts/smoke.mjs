#!/usr/bin/env node
/**
 * Wine Arcade / Vino a Rodríguez — headless smoke test over the production build.
 *
 * Serves ./dist with a tiny static server, opens Chrome/Edge headless through
 * the DevTools protocol (CDP), boots the app at 1080x1920, walks the menu
 * (hero → attract → JUGAR → simple totem keyboard → stations → records),
 * plays the single-play turn: stations are tapped in the real 3D scene, each
 * station is played once (score 120), a played card and a direct API call are
 * both blocked, the accumulated total grows to 600 with 5/5 progress, the
 * fifth results screen offers VER TOTAL FINAL → final summary modal →
 * TERMINAR clears the player and returns to the hero (whose per-game ranking
 * panel was empty at boot and now lists ANA 120 on the default grape-ninja
 * tab, plus the same 120 after switching station tabs). Asserts there are no
 * console errors or runtime exceptions. Screenshots go to artifacts/smoke/.
 *
 * Usage: node scripts/smoke.mjs [--headed] [--keep]
 *   SMOKE_ONLY=wine-quiz[,otro] runs the boot plus only the listed stations
 *   (still finishing every run on its results screen and switching back to
 *   stations). The final total/end-turn checks only run when all five
 *   stations are played in the session.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { computeMenuLayout } from '../src/scenes/menuLogic.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const ARTIFACTS = path.join(ROOT, 'artifacts', 'smoke');
const HEADED = process.argv.includes('--headed');
const KEEP = process.argv.includes('--keep');
const GAMES = ['grape-ninja', 'grape-harvest', 'wine-target', 'sommelier-challenge', 'wine-quiz'];
// Optional focused iteration: SMOKE_ONLY=wine-quiz[,otro] runs the menu boot and
// only the listed games (each still finishes on its results screen and returns
// to the station list). The full-turn finale (final summary, records with the
// total, end turn) runs when all five stations were played. Default (unset)
// keeps the complete smoke run unchanged.
const ONLY = (process.env.SMOKE_ONLY || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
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
    ws.addEventListener('close', () => {
      for (const { reject } of this.pending.values()) reject(new Error('Conexión CDP cerrada'));
      this.pending.clear();
    });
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

  // Every call is bounded so a wedged page/browser fails loudly instead of
  // hanging the smoke run forever.
  send(method, params = {}, timeoutMs = 60000) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout CDP ${method} (${Math.round(timeoutMs / 1000)}s)`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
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
    // Page.captureScreenshot under SwiftShader can block the harness for longer
    // than the kiosk's 30s idle window. While the harness is blocked, keep the
    // session alive through the production activity listener (a window-level
    // pointerdown that no canvas/UI target receives); the idle timer itself is
    // untouched and still runs normally between user actions.
    await this.eval(`(() => {
      clearInterval(window.__smokeKeepAlive);
      window.__smokeKeepAlive = setInterval(() => {
        window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      }, 4000);
      window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      return true;
    })()`);
    try {
      const res = await this.send('Page.captureScreenshot', { format: 'png' }, 180000);
      const file = path.join(ARTIFACTS, `${name}.png`);
      fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
      return file;
    } finally {
      await this.eval(`(() => {
        clearInterval(window.__smokeKeepAlive);
        window.__smokeKeepAlive = null;
        return true;
      })()`).catch(() => {});
    }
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

  // Real touch gesture (the totem is a touch screen).
  async touch(x, y) {
    await this.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y, id: 1, radiusX: 12, radiusY: 12, force: 1 }],
    });
    await sleep(50);
    await this.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await sleep(70);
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

    // Tap a DOM control through a real touch gesture at its centre, so the
    // totem receives the same input a player produces: the kiosk idle clock
    // resets and z-order / hit-testing is exercised. Returns false when the
    // control is missing, has no box, or is covered by another element.
    const tap = async (selector) => {
      const point = await cdp.eval(`(() => {
        const node = document.querySelector(${JSON.stringify(selector)});
        if (!node) return null;
        const r = node.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return null;
        const x = Math.round(r.left + r.width / 2);
        const y = Math.round(r.top + r.height / 2);
        const hit = document.elementFromPoint(x, y);
        return { x, y, reachable: !!hit && (hit === node || node.contains(hit)) };
      })()`);
      if (!point || !point.reachable) return false;
      await cdp.touch(point.x, point.y);
      return true;
    };

    // --- Boot + hero menu ----------------------------------------------------
    await waitState((s) => s.state === 'menu', 40000, 'menu');
    await sleep(1500);
    const boot = await cdp.eval(`({
      webgl: !!document.getElementById('stage').getContext('webgl2') || !!window.__WINE_ARCADE__,
      menuDom: !!document.querySelector('.menu-layer'),
      heroView: !!document.querySelector('.menu-layer[data-view="hero"]'),
      playBtn: !!document.querySelector('.menu-play'),
      stationsVisible: getComputedStyle(document.querySelector('.menu-stations') || document.createElement('i')).display !== 'none',
      audio: !!window.__WINE_ARCADE__.manager.audio,
      audioFiles: window.__WINE_ARCADE__.manager.audio.failed.size,
      ranking: !!document.querySelector('.menu-ranking .hero-ranking'),
      rankingEmpty: !!document.querySelector('.hero-ranking .hero-ranking-empty'),
      rankingRows: document.querySelectorAll('.hero-ranking-row').length,
      rankingTabs: document.querySelectorAll('.menu-ranking-tab').length,
      selectedTab: document.querySelector('.menu-ranking-tab.is-selected')?.dataset.gameId || '',
      selectedPressed: document.querySelector('.menu-ranking-tab.is-selected')?.getAttribute('aria-pressed') || '',
    })`);
    check('boot → menú principal', true);
    check('overlay del menú presente (.menu-layer)', boot.menuDom);
    check('vista hero con logo y botón JUGAR', boot.heroView && boot.playBtn);
    check(
      'ranking del hero: panel presente y vacío al inicio',
      boot.ranking && boot.rankingEmpty && boot.rankingRows === 0,
      `panel=${boot.ranking} vacío=${boot.rankingEmpty} filas=${boot.rankingRows}`,
    );
    check(
      'ranking del hero: 5 pestañas por juego con grape-ninja seleccionada',
      boot.rankingTabs === 5 && boot.selectedTab === 'grape-ninja' && boot.selectedPressed === 'true',
      `pestañas=${boot.rankingTabs} seleccionada=${boot.selectedTab} aria-pressed=${boot.selectedPressed}`,
    );
    await cdp.screenshot('01-menu');

    // First gesture: audio unlock
    await cdp.click(150, 300);
    await sleep(300);
    const unlocked = await cdp.eval('window.__WINE_ARCADE__.manager.audio.unlocked');
    check('audio desbloqueado tras primer toque', unlocked === true);
    await sleep(600);
    await cdp.screenshot('02-menu-after-touch');

    // Attract mode (hero view)
    await cdp.eval('__WINE_ARCADE__.manager.menu.setAttract(true)');
    await sleep(1200);
    const attractOn = await cdp.eval(`!!document.querySelector('.menu-attract.is-on') && __WINE_ARCADE__.getState().attract`);
    check('modo attract se activa', attractOn === true);
    await cdp.screenshot('04-attract');
    await cdp.click(540, 960);
    await sleep(500);
    const attractOff = await cdp.eval('!__WINE_ARCADE__.getState().attract');
    check('toque despierta del attract', attractOff === true);

    // JUGAR → player name entry (totem keyboard) → stations list
    const playTapped = await tap('.menu-play');
    let nameEntryShown = false;
    for (const t0 = Date.now(); Date.now() - t0 < 6000; ) {
      nameEntryShown = await cdp.eval(`!!document.querySelector('.name-entry')`);
      if (nameEntryShown) break;
      await sleep(50);
    }
    check('JUGAR abre el teclado de nombre', nameEntryShown === true, playTapped ? '' : 'JUGAR no es alcanzable con un toque real');
    // Simple keyboard (S8): letter keys emit UPPERCASE directly, so typing
    // A → N → A right after the keyboard opens yields ANA (no Shift/Caps step).
    // Typing immediately also keeps the hit-stability check (keys must not
    // slide in under the finger).
    let keysReachable = true;
    for (const key of ['A', 'N', 'A']) {
      const keyTapped = await tap(`.name-entry-key[data-key="${key}"]`);
      if (!keyTapped) keysReachable = false;
      await sleep(70);
    }
    const typedName = await cdp.eval(`document.querySelector('.name-entry-display')?.textContent?.trim() || ''`);
    const keyDiag = await cdp.eval(
      `JSON.stringify({ modal: !!document.querySelector('.name-entry'), display: !!document.querySelector('.name-entry-display'), view: __WINE_ARCADE__.getState().view, attract: __WINE_ARCADE__.getState().attract, idle: Number(__WINE_ARCADE__.manager.input.idleSeconds().toFixed(2)), modals: __WINE_ARCADE__.manager.ui._modals.size })`,
    );
    check(
      'el teclado táctil escribe el nombre — ANA',
      keysReachable && typedName.replace(/\s+/g, '') === 'ANA',
      keysReachable ? typedName || keyDiag : `teclas alcanzables=${keysReachable} ${keyDiag}`,
    );
    await cdp.screenshot('03-name-entry');
    await tap('.name-entry-confirm');
    const stationsState = await waitState((s) => s.state === 'menu' && s.view === 'stations', 8000, 'vista estaciones').catch(() => null);
    check('confirmar nombre lleva a la lista de juegos', !!stationsState, stationsState ? '' : keyDiag);
    await sleep(700);
    const stationsUi = await cdp.eval(`({
      viewClass: !!document.querySelector('.menu-layer[data-view="stations"]'),
      playerName: document.querySelector('.menu-player-name')?.textContent || '',
      player: __WINE_ARCADE__.manager.score.getPlayer(),
    })`);
    check('la lista muestra el jugador de la ronda', stationsUi.viewClass && stationsUi.player === 'ANA' && /ANA/i.test(stationsUi.playerName), JSON.stringify(stationsUi));
    await cdp.screenshot('05-stations');

    // Records panel (accumulated ranking + station bests)
    const recordsTapped = await tap('.menu-records');
    await sleep(500);
    const recordsOpen = await cdp.eval(`!!document.querySelector('.records-card')`);
    check('panel de récords abre', recordsOpen, recordsTapped ? '' : 'el botón de récords no es alcanzable con un toque real');
    await cdp.screenshot('06-records');
    await tap('.records-close');
    await sleep(400);

    // Sound toggle
    const soundBefore = await cdp.eval('window.__WINE_ARCADE__.manager.audio.enabled');
    await tap('.menu-sound');
    await sleep(200);
    const soundAfter = await cdp.eval('window.__WINE_ARCADE__.manager.audio.enabled');
    check('botón de sonido alterna', soundBefore !== soundAfter, `${soundBefore} → ${soundAfter}`);
    await tap('.menu-sound');

    // --- Games ---------------------------------------------------------------
    // A station card is tapped in the real 3D scene (not via the API): the card
    // centre comes from the production layout helper and is projected with the
    // live menu camera, so the tap lands exactly where a player touches.
    const stationPoint = async (index) => {
      const aspect = VIEWPORT.width / VIEWPORT.height;
      const halfH = 15 * Math.tan(((45 / 2) * Math.PI) / 180);
      const bounds = {
        left: -halfH * aspect,
        right: halfH * aspect,
        bottom: -halfH,
        top: halfH,
        width: 2 * halfH * aspect,
        height: 2 * halfH,
        cx: 0,
        cy: 0,
      };
      const station = computeMenuLayout(bounds, GAMES.length).stations[index];
      if (!station) return null;
      return cdp.eval(`(() => {
        const world = window.__WINE_ARCADE__.manager.sceneManager.world;
        const cam = world && world.camera;
        if (!cam) return null;
        cam.updateMatrixWorld();
        const v = cam.matrixWorldInverse.elements;
        const m = cam.projectionMatrix.elements;
        const x = ${station.x}, y = ${station.y}, z = 0.9;
        const vx = v[0] * x + v[4] * y + v[8] * z + v[12];
        const vy = v[1] * x + v[5] * y + v[9] * z + v[13];
        const vz = v[2] * x + v[6] * y + v[10] * z + v[14];
        const vw = v[3] * x + v[7] * y + v[11] * z + v[15];
        const cx = m[0] * vx + m[4] * vy + m[8] * vz + m[12] * vw;
        const cy = m[1] * vx + m[5] * vy + m[9] * vz + m[13] * vw;
        const cw = m[3] * vx + m[7] * vy + m[11] * vz + m[15] * vw;
        if (!cw) return null;
        const sx = Math.round(((cx / cw + 1) / 2) * window.innerWidth);
        const sy = Math.round(((1 - cy / cw) / 2) * window.innerHeight);
        const hit = document.elementFromPoint(sx, sy);
        return { x: sx, y: sy, onCanvas: !!hit && hit.id === 'stage' };
      })()`);
    };
    const tapStationCard = async (index) => {
      const point = await stationPoint(index);
      if (!point || !point.onCanvas) return false;
      await cdp.touch(point.x, point.y);
      return true;
    };
    // Real card-tap start: card touch → tutorial modal (dismissed with a real
    // touch on its JUGAR button) → countdown → playing.
    const startStationByTap = async (index, id) => {
      const tapped = await tapStationCard(index);
      if (!tapped) return { tapped: false, tutorialSeen: false, tutorialDismissed: false, playing: null };
      let tutorialSeen = false;
      for (let t0 = Date.now(); Date.now() - t0 < 15000; ) {
        try {
          tutorialSeen = await cdp.eval(`!!document.querySelector('.tut-card')`);
          if (tutorialSeen) break;
          if ((await cdp.eval('__WINE_ARCADE__.getState()')).state === 'playing') break;
        } catch {
          /* navigation between states */
        }
        await sleep(60);
      }
      let tutorialDismissed = false;
      if (tutorialSeen) {
        await tap('.tut-play');
        for (let t0 = Date.now(); Date.now() - t0 < 3000; ) {
          tutorialDismissed = !(await cdp.eval(`!!document.querySelector('.tut-card')`));
          if (tutorialDismissed) break;
          await sleep(80);
        }
      }
      let playing = null;
      try {
        playing = await waitState((s) => s.gameId === id && s.state === 'playing', 30000, `${id} playing`);
      } catch {
        playing = null;
      }
      return { tapped, tutorialSeen, tutorialDismissed: !tutorialSeen || tutorialDismissed, playing };
    };

    let playedCount = 0;
    for (const [index, id] of GAMES.entries()) {
      if (ONLY.length && !ONLY.includes(id)) continue;
      console.log(`\n— ${id}`);
      // Real-touch card coverage: the first two stations start by touching
      // their card in the 3D scene; the rest start through the automation API
      // (which goes through the same single-play guard).
      if (playedCount < 2) {
        const res = await startStationByTap(index, id);
        check(
          `${id}: inicia tocando la tarjeta de la estación`,
          res.tapped && res.playing?.gameId === id && res.playing?.state === 'playing',
          res.tapped
            ? `estado=${res.playing?.state || 'sin iniciar'} juego=${res.playing?.gameId || 'ninguno'}`
            : 'la tarjeta no es alcanzable con un toque real',
        );
        if (res.tutorialSeen) {
          check(`${id}: el tutorial se cierra tocando JUGAR`, res.tutorialDismissed === true);
        }
        if (!res.playing) {
          await cdp.eval('__WINE_ARCADE__.toMenu()');
          await sleep(600);
          continue;
        }
        check(`${id}: inicia`, true);
        await sleep(700);
      } else {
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
      }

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
        const levelPicked = await tap('.sc-level-btn');
        check(`${id}: selector de nivel presente`, levelPicked === true);
        await sleep(500);
        await cdp.click(540, 1050);
        await sleep(350);
        await cdp.click(800, 1050);
        await sleep(750);
      } else if (id === 'wine-quiz') {
        await sleep(500);
        const clicked = await tap('.wq-answers button');
        check(`${id}: panel de respuestas presente`, clicked === true);
        await sleep(800);
      }
      await sleep(350);
      const midState = await cdp.eval('__WINE_ARCADE__.getState()');
      check(`${id}: sigue en playing sin errores`, midState.state === 'playing' && midState.errorCount === 0, `errores=${midState.errorCount}`);
      await cdp.screenshot(`10-game-${id}`);

      // End the run → results screen
      await cdp.eval(`__WINE_ARCADE__.manager.finishRun({ score: 120, rows: [['Prueba', 'ok']] })`);
      const t0 = Date.now();
      let resultsShown = false;
      while (Date.now() - t0 < 8000) {
        resultsShown = await cdp.eval(`!!document.querySelector('.results-card')`);
        if (resultsShown) break;
        await sleep(200);
      }
      if (!resultsShown) {
        const why = await cdp.eval(
          `JSON.stringify({ state: __WINE_ARCADE__.getState(), idle: Number(__WINE_ARCADE__.manager.input.idleSeconds().toFixed(2)), modals: __WINE_ARCADE__.manager.ui._modals.size, player: __WINE_ARCADE__.manager.score.getPlayer(), busy: __WINE_ARCADE__.manager._busy, finishing: __WINE_ARCADE__.manager._finishing, errors: __WINE_ARCADE__.getErrors().map((e) => e.message) })`,
        );
        check(`${id}: pantalla de resultados`, false, why);
      } else {
        check(`${id}: pantalla de resultados`, true);
      }
      if (resultsShown) {
        playedCount += 1;
        const expectedTotal = 120 * playedCount;
        const completeTurn = playedCount === GAMES.length;
        await sleep(500);
        await cdp.screenshot(`20-results-${id}`);
        const stored = await cdp.eval(`(() => { const h = __WINE_ARCADE__.manager.storage.getHistory(50); return h.length; })()`);
        check(`${id}: puntaje persistido`, stored > 0, `partidas=${stored}`);
        const resultsUi = await cdp.eval(`(() => {
          const card = document.querySelector('.results-card');
          const switchBtn = document.querySelector('.results-actions .results-switch');
          return {
            text: card?.textContent || '',
            primaryLabel: switchBtn?.textContent?.trim() || '',
            primaryGold: !!document.querySelector('.results-actions .btn-gold.results-switch'),
            isFinal: !!document.querySelector('.results-actions .results-switch.results-final'),
            replay: !!document.querySelector('.results-replay'),
            progress: document.querySelector('.results-progress')?.textContent?.trim() || '',
            stored: __WINE_ARCADE__.manager.storage.getPlayerSummary('ANA').total,
          };
        })()`);
        check(
          `${id}: resultados sin repetir estación (sin VOLVER A JUGAR)`,
          !resultsUi.replay && !/VOLVER A JUGAR/i.test(resultsUi.text),
          resultsUi.replay ? 'botón .results-replay presente' : '',
        );
        check(
          `${id}: acción principal ${completeTurn ? 'VER TOTAL FINAL' : 'OTRA ESTACIÓN'}`,
          resultsUi.primaryGold &&
            (completeTurn
              ? /VER TOTAL FINAL/i.test(resultsUi.primaryLabel) && resultsUi.isFinal
              : /OTRA ESTACIÓN/i.test(resultsUi.primaryLabel)),
          `label=${resultsUi.primaryLabel} final=${resultsUi.isFinal}`,
        );
        check(
          `${id}: progreso ${playedCount} de 5`,
          new RegExp(`${playedCount} de 5`).test(resultsUi.progress),
          resultsUi.progress || 'sin fila .results-progress',
        );
        check(
          `${id}: los puntos se acumulan entre estaciones — total ${expectedTotal}`,
          resultsUi.stored === expectedTotal && resultsUi.text.includes(String(expectedTotal)),
          `storage=${resultsUi.stored}`,
        );

        await tap('.results-actions .results-switch');
        if (completeTurn) {
          // Fifth station: the primary action opens the final total summary
          // instead of returning to the stations list.
          let finalCardShown = false;
          for (const ft0 = Date.now(); Date.now() - ft0 < 10000; ) {
            finalCardShown = await cdp.eval(`!!document.querySelector('.final-card')`);
            if (finalCardShown) break;
            await sleep(100);
          }
          check('quinta estación: VER TOTAL FINAL abre el resumen final', finalCardShown === true);
          await sleep(600);
          await cdp.screenshot('22-final-summary');
          const finalUi = await cdp.eval(`(() => {
            const card = document.querySelector('.final-card');
            return {
              present: !!card,
              text: card?.textContent || '',
              titles: __WINE_ARCADE__.manager.ctx.games.map((g) => g.title),
              rows: [...document.querySelectorAll('.final-card .final-row')].map((n) => n.textContent.trim()),
              player: document.querySelector('.final-card .final-player')?.textContent || '',
              total: document.querySelector('.final-card .final-total')?.textContent || '',
              rank: document.querySelector('.final-card .final-rank')?.textContent || '',
              back: document.querySelector('.final-card .final-back')?.textContent?.trim() || '',
              end: document.querySelector('.final-card .final-end')?.textContent?.trim() || '',
              lines: [...document.querySelectorAll('.final-card .final-lines li')].map((n) => n.textContent),
              progress: __WINE_ARCADE__.getState().progress,
            };
          })()`);
          check(
            'resumen final muestra las 5 estaciones con su puntaje',
            finalUi.present &&
              finalUi.rows.length === 5 &&
              finalUi.titles.every((t) => finalUi.text.includes(t)) &&
              finalUi.rows.every((r) => r.includes('120')),
            `rows=${JSON.stringify(finalUi.rows)}`,
          );
          check(
            'resumen final muestra jugador, total 600 y puesto en el ranking',
            /ANA/.test(finalUi.player) && finalUi.total.includes('600') && /#\d+ de \d+/.test(finalUi.rank),
            `player=${finalUi.player} total=${finalUi.total} rank=${finalUi.rank}`,
          );
          check(
            'resumen final lista el detalle accesible (finalLines)',
            finalUi.lines.length === 7 && finalUi.lines.includes('Total: 600 pts'),
            JSON.stringify(finalUi.lines),
          );
          check(
            'acciones del resumen final: VER ESTACIONES y TERMINAR',
            /VER ESTACIONES/i.test(finalUi.back) && /TERMINAR/i.test(finalUi.end),
            `${finalUi.back} / ${finalUi.end}`,
          );
          check(
            'progreso del turno 5/5',
            finalUi.progress?.played === 5 && finalUi.progress?.total === 5,
            `progress=${JSON.stringify(finalUi.progress)}`,
          );

          // TERMINAR: closes the turn, clears the player and returns to hero.
          await tap('.final-card .final-end');
          const heroBack = await waitState((s) => s.state === 'menu' && s.view === 'hero', 12000, 'hero tras terminar').catch(() => null);
          const clearedPlayer = await cdp.eval('__WINE_ARCADE__.manager.score.getPlayer()');
          check('TERMINAR vuelve al hero y limpia el jugador', !!heroBack && !clearedPlayer, `view=${heroBack?.view} player=${clearedPlayer}`);
          await sleep(600);
          const readHeroRanking = () => cdp.eval(`(() => {
            const container = document.querySelector('.menu-ranking');
            const list = document.querySelector('.menu-ranking .hero-ranking');
            const rows = [...document.querySelectorAll('.menu-ranking .hero-ranking-row')].map((n) => n.textContent.replace(/\\s+/g, ' ').trim());
            const empty = !!document.querySelector('.menu-ranking .hero-ranking-empty');
            const view = __WINE_ARCADE__.getState().view;
            return { container: !!container, list: !!list, empty, rows, view };
          })()`);
          let heroRankingAfter = await readHeroRanking();
          for (const rt0 = Date.now(); Date.now() - rt0 < 5000; ) {
            if (heroRankingAfter.container && heroRankingAfter.list && heroRankingAfter.rows.some((r) => /ANA/i.test(r) && r.includes('120'))) break;
            await sleep(120);
            heroRankingAfter = await readHeroRanking();
          }
          check(
            'ranking del hero muestra a ANA con 120 en grape-ninja tras el turno',
            heroRankingAfter.container &&
              heroRankingAfter.list &&
              !heroRankingAfter.empty &&
              heroRankingAfter.view === 'hero' &&
              heroRankingAfter.rows.some((r) => /ANA/i.test(r) && r.includes('120')),
            JSON.stringify(heroRankingAfter),
          );

          // Same player again with the turn already complete: naming lands on
          // the stations (all played), never auto-opens the final summary.
          await tap('.menu-play');
          let entryAgain = false;
          for (const et0 = Date.now(); Date.now() - et0 < 6000; ) {
            entryAgain = await cdp.eval(`!!document.querySelector('.name-entry')`);
            if (entryAgain) break;
            await sleep(60);
          }
          for (const key of ['A', 'N', 'A']) {
            await tap(`.name-entry-key[data-key="${key}"]`);
            await sleep(70);
          }
          await tap('.name-entry-confirm');
          const backStations = await waitState((s) => s.state === 'menu' && s.view === 'stations', 8000, 'estaciones con turno completo').catch(() => null);
          await sleep(700);
          const reentry = await cdp.eval(`({ view: __WINE_ARCADE__.getState().view, player: __WINE_ARCADE__.manager.score.getPlayer(), finalCard: !!document.querySelector('.final-card'), results: !!document.querySelector('.results-card') })`);
          check(
            'nombre con turno completo vuelve a estaciones sin abrir el resumen final',
            entryAgain && !!backStations && reentry.player === 'ANA' && !reentry.finalCard && !reentry.results,
            JSON.stringify(reentry),
          );

          // Records show one per-game ranking block per station — ANA 120 in
          // each game, and the header keeps the best single-run score.
          await tap('.menu-records');
          await sleep(500);
          const recordsUi = await cdp.eval(`(() => {
            const card = document.querySelector('.records-card');
            const blocks = [...document.querySelectorAll('.records-card .records-game-block')].map((b) => ({
              title: b.querySelector('.records-sub')?.textContent?.trim() || '',
              rows: [...b.querySelectorAll('.record-row.player-row')].map((r) => ({
                name: r.querySelector('.record-name')?.textContent?.trim() || '',
                score: r.querySelector('.record-score')?.textContent?.trim() || '',
              })),
              empty: !!b.querySelector('.records-empty'),
            }));
            return {
              present: !!card,
              blocks,
              total: document.querySelector('#records-total')?.textContent?.replace(/\\s+/g, ' ').trim() || '',
              bestScore: document.querySelector('#records-total b')?.textContent?.trim() || '',
            };
          })()`);
          const firstBlock = recordsUi.blocks[0];
          const anaFirst = firstBlock?.rows.find((r) => /^ANA$/i.test(r.name));
          check(
            'récords listan el ranking por juego — 5 bloques y ANA 120 en el primero',
            recordsUi.present &&
              recordsUi.blocks.length === 5 &&
              firstBlock?.title === 'Grape Ninja' &&
              recordsUi.blocks.every((b) => !b.empty && b.rows.some((r) => /^ANA$/i.test(r.name) && r.score === '120')) &&
              anaFirst?.score === '120' &&
              /MEJOR PUNTAJE EN UNA PARTIDA/i.test(recordsUi.total) &&
              recordsUi.bestScore === '120',
            JSON.stringify({ total: recordsUi.total, blocks: recordsUi.blocks }).slice(0, 400),
          );
          await cdp.screenshot('21-records-played');
          await tap('.records-close');
          await sleep(400);

          // TERMINAR on the results screen (secondary action) also ends the
          // turn: a fresh player finishes one station and ends from results.
          await cdp.eval('__WINE_ARCADE__.toMenu()');
          await waitState((s) => s.state === 'menu' && s.view === 'hero', 8000, 'hero para nuevo jugador').catch(() => null);
          await sleep(700);
          await tap('.menu-play');
          let entryBeto = false;
          for (const bt0 = Date.now(); Date.now() - bt0 < 6000; ) {
            entryBeto = await cdp.eval(`!!document.querySelector('.name-entry')`);
            if (entryBeto) break;
            await sleep(60);
          }
          for (const key of ['B', 'E', 'T', 'O']) {
            await tap(`.name-entry-key[data-key="${key}"]`);
            await sleep(70);
          }
          await tap('.name-entry-confirm');
          const betoStations = await waitState((s) => s.state === 'menu' && s.view === 'stations', 8000, 'estaciones BETO').catch(() => null);
          if (entryBeto && betoStations) {
            await cdp.eval(`__WINE_ARCADE__.startGame('grape-ninja', { skipIntro: true })`);
            await waitState((s) => s.state === 'playing' && s.gameId === 'grape-ninja', 30000, 'BETO playing').catch(() => null);
            await sleep(500);
            await cdp.eval(`__WINE_ARCADE__.manager.finishRun({ score: 60 })`);
            let endResults = false;
            for (const rt0 = Date.now(); Date.now() - rt0 < 8000; ) {
              endResults = await cdp.eval(`!!document.querySelector('.results-card')`);
              if (endResults) break;
              await sleep(120);
            }
            if (endResults) {
              await sleep(400);
              await tap('.results-actions .results-end');
            }
            const heroEnd = await waitState((s) => s.state === 'menu' && s.view === 'hero', 12000, 'hero tras TERMINAR en resultados').catch(() => null);
            const clearedEnd = await cdp.eval('__WINE_ARCADE__.manager.score.getPlayer()');
            check('TERMINAR en resultados vuelve al hero y limpia el jugador', endResults && !!heroEnd && !clearedEnd, `results=${endResults} view=${heroEnd?.view} player=${clearedEnd}`);
            await sleep(500);
          } else {
            check('TERMINAR en resultados vuelve al hero y limpia el jugador', false, `boton=${entryBeto} estaciones=${!!betoStations}`);
          }
        } else {
          const back = await waitState((s) => s.state === 'menu' && s.view === 'stations', 12000, 'estaciones tras resultados').catch(() => null);
          const afterSwitch = await cdp.eval(
            `JSON.stringify({ state: __WINE_ARCADE__.getState(), player: __WINE_ARCADE__.manager.score.getPlayer(), idle: Number(__WINE_ARCADE__.manager.input.idleSeconds().toFixed(2)) })`,
          );
          check(`${id}: vuelve a la lista de estaciones con el mismo jugador`, !!back && (await cdp.eval('__WINE_ARCADE__.manager.score.getPlayer()')) === 'ANA', afterSwitch);
          await sleep(700);

          // First station of the turn: its played card (index 0) is now locked.
          // Tapping it must not start a game: the guard toasts and rebuilds the
          // station list for the same player (state stays menu/stations).
          if (playedCount === 1 && id === GAMES[0]) {
            await sleep(400);
            const playedTap = await tapStationCard(0);
            let toastText = '';
            let cardBlocked = false;
            for (const pt0 = Date.now(); Date.now() - pt0 < 3000; ) {
              const info = await cdp.eval(`(() => { const s = __WINE_ARCADE__.getState(); const toast = document.querySelector('.toast-layer .toast'); return { state: s.state, view: s.view, gameId: s.gameId, toast: toast?.textContent || '' }; })()`);
              if (info.toast) toastText = info.toast;
              if (/Ya jugaste/i.test(info.toast)) {
                cardBlocked = info.state === 'menu' && info.view === 'stations' && info.gameId === null;
                break;
              }
              await sleep(80);
            }
            await sleep(600);
            const afterCard = await cdp.eval(`(() => { const s = __WINE_ARCADE__.getState(); return { state: s.state, view: s.view, gameId: s.gameId, tutorial: !!document.querySelector('.tut-card'), results: !!document.querySelector('.results-card'), player: __WINE_ARCADE__.manager.score.getPlayer() }; })()`);
            check(
              'tocar una tarjeta ya jugada no inicia la estación (aviso + sigue en estaciones)',
              playedTap && cardBlocked && afterCard.state === 'menu' && afterCard.view === 'stations' && afterCard.gameId === null && !afterCard.tutorial && !afterCard.results && afterCard.player === 'ANA',
              `tap=${playedTap} toast=${toastText || 'ninguno'} estado=${JSON.stringify(afterCard)}`,
            );
            // Direct API calls are guarded too: a played station can never restart.
            await cdp.eval(`__WINE_ARCADE__.startGame('${GAMES[0]}', { skipIntro: true })`);
            await sleep(800);
            const afterApi = await cdp.eval(`(() => { const s = __WINE_ARCADE__.getState(); return { state: s.state, view: s.view, gameId: s.gameId, tutorial: !!document.querySelector('.tut-card') }; })()`);
            check(
              'API directa bloquea una estación ya jugada',
              afterApi.state === 'menu' && afterApi.view === 'stations' && afterApi.gameId === null && !afterApi.tutorial,
              JSON.stringify(afterApi),
            );
            await cdp.screenshot('07-stations-played');
          }
        }
      } else {
        await cdp.eval(`__WINE_ARCADE__.toMenu({ view: 'stations' })`);
        await sleep(800);
      }
    }

    // Hero ranking on the start screen (S1): per-game leaderboard with station
    // tabs. Default tab is grape-ninja: ANA's best there is 120 (five runs of
    // 120), BETO's is 60, ordered best first.
    await cdp.eval('__WINE_ARCADE__.toMenu()');
    await waitState((s) => s.state === 'menu' && s.view === 'hero', 8000, 'hero ranking final').catch(() => null);
    await sleep(800);
    const heroRanking = await cdp.eval(`(() => {
      const container = document.querySelector('.menu-ranking');
      const list = document.querySelector('.menu-ranking .hero-ranking');
      const rows = [...document.querySelectorAll('.menu-ranking .hero-ranking-row')].map((n) => ({
        text: n.textContent.replace(/\\s+/g, ' ').trim(),
        name: n.querySelector('.hero-ranking-name')?.textContent?.trim() || '',
        total: n.querySelector('.hero-ranking-total')?.textContent?.trim() || '',
        pos: n.querySelector('.hero-ranking-pos')?.textContent?.trim() || '',
      }));
      return {
        container: !!container,
        list: !!list,
        empty: !!document.querySelector('.menu-ranking .hero-ranking-empty'),
        view: __WINE_ARCADE__.getState().view,
        selectedGame: document.querySelector('.menu-ranking-tab.is-selected')?.dataset.gameId || '',
        rows,
      };
    })()`);
    const anaRank = heroRanking.rows.find((r) => /^ANA$/i.test(r.name));
    const betoRank = heroRanking.rows.find((r) => /^BETO$/i.test(r.name));
    check(
      'ranking del hero (grape-ninja): filas ANA 120 y BETO 60 en orden',
      heroRanking.container &&
        heroRanking.list &&
        !heroRanking.empty &&
        heroRanking.view === 'hero' &&
        heroRanking.selectedGame === 'grape-ninja' &&
        heroRanking.rows.length >= 2 &&
        anaRank?.total === '120' &&
        betoRank?.total === '60' &&
        heroRanking.rows.indexOf(anaRank) < heroRanking.rows.indexOf(betoRank),
      JSON.stringify(heroRanking.rows),
    );

    // Switch station tab with a real touch: wine-target only has ANA (120),
    // BETO only played grape-ninja so he must not appear here.
    const wineTargetTabTapped = await tap('.menu-ranking-tab[data-game-id="wine-target"]');
    await sleep(500);
    const wineTargetRanking = await cdp.eval(`(() => {
      const rows = [...document.querySelectorAll('.menu-ranking .hero-ranking-row')].map((n) => ({
        name: n.querySelector('.hero-ranking-name')?.textContent?.trim() || '',
        total: n.querySelector('.hero-ranking-total')?.textContent?.trim() || '',
      }));
      return {
        selectedGame: document.querySelector('.menu-ranking-tab.is-selected')?.dataset.gameId || '',
        selectedPressed: document.querySelector('.menu-ranking-tab.is-selected')?.getAttribute('aria-pressed') || '',
        empty: !!document.querySelector('.menu-ranking .hero-ranking-empty'),
        rows,
      };
    })()`);
    const anaWineTarget = wineTargetRanking.rows.find((r) => /^ANA$/i.test(r.name));
    const betoInWineTarget = wineTargetRanking.rows.some((r) => /^BETO$/i.test(r.name));
    check(
      'ranking del hero: elegir wine-target muestra ANA 120 y sin BETO',
      wineTargetTabTapped &&
        wineTargetRanking.selectedGame === 'wine-target' &&
        wineTargetRanking.selectedPressed === 'true' &&
        !wineTargetRanking.empty &&
        anaWineTarget?.total === '120' &&
        !betoInWineTarget,
      JSON.stringify({ tapped: wineTargetTabTapped, ...wineTargetRanking }),
    );
    // Restore the default station tab for the final screenshot.
    await tap('.menu-ranking-tab[data-game-id="grape-ninja"]');
    await sleep(400);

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
