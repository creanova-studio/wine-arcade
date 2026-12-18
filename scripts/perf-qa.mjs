#!/usr/bin/env node
/**
 * T8 performance QA: measures the production build (dist/) in headless Chrome
 * with SwiftShader at 1080x1920, for the default auto quality and each forced
 * quality tier, then writes before/after JSON + markdown into artifacts/perf/.
 *
 * Usage:
 *   node scripts/perf-qa.mjs [--all] [--only default,q1,q2,q3] [--compare-only]
 *
 * Before baselines read from artifacts/perf/baseline{,-q1,-q2,-q3}.json
 * (captured on the pre-round build). Current results are written to
 * artifacts/perf/current-{default,q1,q2,q3}.json, and the comparison table to
 * artifacts/perf/comparison.json and artifacts/perf/comparison.md.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PERF_DIR = path.join(ROOT, 'artifacts', 'perf');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.wav': 'audio/wav', '.svg': 'image/svg+xml' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const argValue = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);

const CONFIGS = [
  { key: 'default', label: 'current-default', query: '', before: 'baseline.json', quality: 'default' },
  { key: 'q1', label: 'current-q1', query: 'quality=1', before: 'baseline-q1.json', quality: 'medium' },
  { key: 'q2', label: 'current-q2', query: 'quality=2', before: 'baseline-q2.json', quality: 'low' },
  { key: 'q3', label: 'current-q3', query: 'quality=3', before: 'baseline-q3.json', quality: 'minimal' },
];

function findBrowser() {
  for (const c of [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']) {
    if (c && fs.existsSync(c)) return c;
  }
  throw new Error('No Chrome/Edge');
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.seq = 0; this.pending = new Map();
    ws.addEventListener('close', () => {
      for (const { reject } of this.pending.values()) reject(new Error('CDP connection closed'));
      this.pending.clear();
    });
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id); this.pending.delete(msg.id);
        clearTimeout(timer);
        if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
      }
    });
  }
  send(method, params = {}, timeoutMs = 120000) {
    const id = ++this.seq;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rej(new Error(`Timeout CDP ${method} (${Math.round(timeoutMs / 1000)}s)`));
      }, timeoutMs);
      this.pending.set(id, { resolve: res, reject: rej, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression, awaitPromise = true) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  }
}

const FRAME_HELPER = `(() => {
  window.__perfProbe = {
    frames: [], id: 0, last: 0, t0: 0,
    start() {
      this.frames = []; this.last = 0; this.t0 = performance.now();
      const step = (t) => {
        if (this.last) this.frames.push(t - this.last);
        this.last = t;
        this.id = requestAnimationFrame(step);
      };
      this.id = requestAnimationFrame(step);
    },
    stop() {
      cancelAnimationFrame(this.id);
      const elapsed = performance.now() - this.t0;
      const f = this.frames.slice(2);
      const sorted = f.slice().sort((a, b) => a - b);
      const sum = f.reduce((a, b) => a + b, 0);
      const avg = f.length ? sum / f.length : 0;
      return {
        samples: f.length,
        durationMs: Math.round(elapsed),
        rafPerSecond: +(f.length / (elapsed / 1000)).toFixed(1),
        avgFrameMs: +avg.toFixed(2),
        fps: avg ? +(1000 / avg).toFixed(1) : 0,
        p50Ms: +(sorted[Math.floor(sorted.length * 0.5)] || 0).toFixed(2),
        p95Ms: +(sorted[Math.floor(sorted.length * 0.95)] || 0).toFixed(2),
      };
    },
  };
  return true;
})()`;

const SNAP_INFO = `(() => {
  const m = window.__WINE_ARCADE__ && window.__WINE_ARCADE__.manager;
  if (!m) return null;
  const sm = m.sceneManager;
  const r = sm.renderer;
  const info = r.info;
  return {
    state: window.__WINE_ARCADE__.getState(),
    quality: m.perf.level,
    qualityName: m.perf.levels?.[m.perf.level]?.name || null,
    pixelRatio: +r.getPixelRatio().toFixed(3),
    canvas: { width: sm.canvas.width, height: sm.canvas.height, cssW: sm.width, cssH: sm.height },
    render: { calls: info.render.calls, triangles: info.render.triangles, points: info.render.points, lines: info.render.lines, frame: info.render.frame },
    memory: { geometries: info.memory.geometries, textures: info.memory.textures },
    programs: info.programs ? info.programs.length : null,
    jsHeapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
  };
})()`;

async function measure(cdp, ms) {
  await cdp.eval('window.__WINE_ARCADE__?.manager?.input?.ping?.(); window.__perfProbe.start()');
  await sleep(ms);
  return cdp.eval('window.__perfProbe.stop()');
}

async function runConfig(config) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent((req.url || '/').split('?')[0]);
    const f = path.join(DIST, p === '/' ? 'index.html' : p);
    if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const dbg = 10100 + Math.floor(Math.random() * 400);
  const udir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-perf-qa-'));
  const browser = spawn(findBrowser(), ['--headless=new', `--remote-debugging-port=${dbg}`, `--user-data-dir=${udir}`, '--window-size=1080,1920', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore'] });
  let ws;
  const result = { label: config.label, config: config.key, forcedQuality: config.query || 'auto', timestamp: new Date().toISOString(), viewport: '1080x1920', browser: 'Chrome headless SwiftShader' };
  try {
    let list = null;
    for (let i = 0; i < 80 && !list; i++) { try { list = await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json(); } catch { await sleep(200); } }
    const page = list.find((t) => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    const cdp = new CDP(ws);
    await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: true });
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: FRAME_HELPER });
    const t0 = Date.now();
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/?nofullscreen=1&perf=1${config.query ? '&' + config.query : ''}` });
    let bootMs = null;
    for (let i = 0; i < 600; i++) {
      try {
        const ok = await cdp.eval(`!!(window.__WINE_ARCADE__ && __WINE_ARCADE__.getState().state === 'menu')`);
        if (ok) { bootMs = await cdp.eval('performance.now()'); break; }
      } catch { /* loading */ }
      await sleep(50);
    }
    result.bootMs = Math.round(bootMs ?? -1);
    result.bootWallMs = Date.now() - t0;
    await cdp.eval(`(() => {
      const sm = __WINE_ARCADE__.manager.sceneManager;
      const r = sm.renderer;
      if (r.info.autoReset) {
        r.info.autoReset = false;
        const orig = sm.render.bind(sm);
        sm.render = function (...args) { r.info.reset(); return orig(...args); };
      }
      return true;
    })()`);
    await sleep(1200);
    result.hero = await measure(cdp, 4000);
    result.heroInfo = await cdp.eval(SNAP_INFO);
    await cdp.eval(`__WINE_ARCADE__.manager.menu.showView('stations')`);
    await sleep(800);
    result.stations = await measure(cdp, 3500);
    result.stationsInfo = await cdp.eval(SNAP_INFO);
    await cdp.eval(`__WINE_ARCADE__.manager.menu.showView('hero')`);
    await sleep(300);
    await cdp.eval(`__WINE_ARCADE__.manager.input.ping(); __WINE_ARCADE__.startGame('grape-ninja', { skipIntro: true })`);
    for (let i = 0; i < 200; i++) {
      try { if ((await cdp.eval('__WINE_ARCADE__.getState().state')) === 'playing') break; } catch { /* loading */ }
      await sleep(100);
    }
    await sleep(1600);
    result.game = await measure(cdp, 4000);
    result.gameInfo = await cdp.eval(SNAP_INFO);
    await cdp.eval(`__WINE_ARCADE__.manager.input.ping(); __WINE_ARCADE__.startGame('grape-harvest', { skipIntro: true })`);
    for (let i = 0; i < 200; i++) {
      try { if ((await cdp.eval('__WINE_ARCADE__.getState().state')) === 'playing') break; } catch { /* loading */ }
      await sleep(100);
    }
    await sleep(1600);
    result.gameHarvest = await measure(cdp, 3000);
    result.gameHarvestInfo = await cdp.eval(SNAP_INFO);
    result.errors = await cdp.eval('__WINE_ARCADE__.getErrors()');
  } finally {
    try { ws?.close(); } catch { /* */ }
    try { browser.kill(); } catch { /* */ }
    server.close();
    await sleep(400);
    try { fs.rmSync(udir, { recursive: true, force: true }); } catch { /* */ }
  }
  return result;
}

const SCENES = [
  ['hero', 'Hero (menú)', 'heroInfo'],
  ['stations', 'Estaciones', 'stationsInfo'],
  ['game', 'Grape Ninja', 'gameInfo'],
  ['gameHarvest', 'La Cosecha', 'gameHarvestInfo'],
];

function row(before, after, sceneKey, infoKey) {
  const b = before?.[sceneKey] || null;
  const a = after?.[sceneKey] || null;
  const bi = before?.[infoKey] || null;
  const ai = after?.[infoKey] || null;
  const delta = b?.fps && a?.fps ? +(((a.fps - b.fps) / b.fps) * 100).toFixed(1) : null;
  return {
    sceneKey,
    before: b ? { fps: b.fps, avgFrameMs: b.avgFrameMs, p50Ms: b.p50Ms, p95Ms: b.p95Ms, samples: b.samples } : null,
    after: a ? { fps: a.fps, avgFrameMs: a.avgFrameMs, p50Ms: a.p50Ms, p95Ms: a.p95Ms, samples: a.samples } : null,
    fpsDeltaPct: delta,
    beforeInfo: bi ? { quality: bi.quality, pixelRatio: bi.pixelRatio, calls: bi.render?.calls, triangles: bi.render?.triangles, geometries: bi.memory?.geometries, textures: bi.memory?.textures, programs: bi.programs, errorCount: bi.state?.errorCount } : null,
    afterInfo: ai ? { quality: ai.quality, qualityName: ai.qualityName, pixelRatio: ai.pixelRatio, calls: ai.render?.calls, triangles: ai.render?.triangles, geometries: ai.memory?.geometries, textures: ai.memory?.textures, programs: ai.programs, errorCount: ai.state?.errorCount } : null,
  };
}

function fmt(n, d = 1) {
  return n === null || n === undefined ? '—' : Number(n).toFixed(d);
}

function buildComparison(currentByKey) {
  const rows = [];
  const missing = [];
  for (const config of CONFIGS) {
    const after = currentByKey[config.key];
    const beforePath = path.join(PERF_DIR, config.before);
    let before = null;
    try { before = JSON.parse(fs.readFileSync(beforePath, 'utf8')); } catch { missing.push(path.basename(beforePath)); }
    if (!after) { missing.push(`${config.label}.json (not measured)`); continue; }
    for (const [sceneKey, sceneLabel, infoKey] of SCENES) {
      rows.push({
        config: config.key,
        configLabel: config.quality,
        forcedQuality: config.query || 'auto',
        sceneKey,
        scene: sceneLabel,
        beforeFile: config.before,
        afterFile: `${config.label}.json`,
        ...row(before, after, sceneKey, infoKey),
      });
    }
  }
  const comparison = {
    generatedAt: new Date().toISOString(),
    viewport: '1080x1920',
    browser: 'Chrome headless SwiftShader',
    note: 'Before baselines reuse the stored pre-round artifacts/perf/baseline*.json; after values were measured on the current dist/ build with scripts/perf-qa.mjs.',
    missing,
    runs: {
      before: Object.fromEntries(CONFIGS.map((c) => [c.key, c.before])),
      after: Object.fromEntries(CONFIGS.map((c) => [c.key, `${c.label}.json`])),
    },
    rows,
  };
  const baselineMetricMissing = (info) => info?.calls === 1 || info?.triangles === 1;
  const staleBaselines = [];
  const lines = [
    '# Wine Arcade — SwiftShader performance before/after (T8)',
    '',
    `Viewport: 1080x1920 · Browser: Chrome headless SwiftShader · Generated: ${comparison.generatedAt}`,
    '',
    'Before = pre-round baseline (`artifacts/perf/baseline*.json`). After = current working-tree build (`dist/` from `npm run build`, quality tiers wired to model detail) measured with `scripts/perf-qa.mjs`.',
    'FPS is the measured rAF cadence under software rendering; `calls` and `triangles` are per-frame renderer totals across all passes.',
    '',
    '| Config | Scene | FPS before | FPS after | Δ FPS | Avg ms before → after | p95 ms before → after | Calls before → after | Triangles before → after | Geometries before → after | Textures before → after |',
    '|---|---|---:|---:|---:|---|---|---|---:|---:|---:|',
  ];
  const lowSampleScenes = [];
  const fpsCell = (m, side, sceneLabel, configKey) => {
    if (!m) return '—';
    if (m.samples < 3) {
      lowSampleScenes.push(`${side} ${configKey} ${sceneLabel} (n=${m.samples})`);
      return `${fmt(m.fps)}†`;
    }
    return fmt(m.fps);
  };
  for (const r of rows) {
    if (r.beforeInfo && baselineMetricMissing(r.beforeInfo) && !staleBaselines.includes(r.beforeFile)) staleBaselines.push(r.beforeFile);
    const baseCalls = r.beforeInfo ? (r.beforeInfo.calls === 1 ? 'n/a*' : (r.beforeInfo.calls ?? '—')) : '—';
    const baseTris = r.beforeInfo ? (r.beforeInfo.triangles === 1 ? 'n/a*' : (r.beforeInfo.triangles ?? '—')) : '—';
    lines.push(`| ${r.configLabel} (${r.forcedQuality}) | ${r.scene} | ${fpsCell(r.before, 'before', r.scene, r.config)} | ${fpsCell(r.after, 'after', r.scene, r.config)} | ${r.fpsDeltaPct === null ? '—' : `${r.fpsDeltaPct >= 0 ? '+' : ''}${r.fpsDeltaPct}%`} | ${fmt(r.before?.avgFrameMs)} → ${fmt(r.after?.avgFrameMs)} | ${fmt(r.before?.p95Ms)} → ${fmt(r.after?.p95Ms)} | ${baseCalls} → ${r.afterInfo?.calls ?? '—'} | ${baseTris} → ${r.afterInfo?.triangles ?? '—'} | ${r.beforeInfo?.geometries ?? '—'} → ${r.afterInfo?.geometries ?? '—'} | ${r.beforeInfo?.textures ?? '—'} → ${r.afterInfo?.textures ?? '—'} |`);
  }
  if (staleBaselines.length) {
    lines.push('', `* \`${staleBaselines.join('`, `')}\` report calls=1 / triangles=1 because \`renderer.info\` auto-reset was not yet wrapped in those captures; baseline call/triangle values are marked \`n/a*\` and are comparable only for the remaining baseline files.`);
  }
  if (lowSampleScenes.length) {
    lines.push('', `† Fewer than 3 frame samples in the fixed measurement window (software rendering at 2–6 fps): ${lowSampleScenes.join(', ')}. FPS/p95 are computed from per-frame deltas of the collected frames, so these cells are noisy and a single stalled window can report a misleadingly high FPS.`);
  }
  lines.push('', '## Current build — geometry by quality tier', '', 'Sampled `renderer.info` per scene after the measurement window. The `auto` rows show the tier the PerformanceManager had settled on when the sample was taken, which may be lower than tier 0 after an automatic downgrade; the explicit `quality=` rows isolate each tier.', '', '| Scene | Tier (quality) | Forced query | Calls | Triangles | Geometries | Textures | Pixel ratio |', '|---|---|---|---:|---:|---:|---:|---:|');
  for (const [sceneKey, sceneLabel, infoKey] of SCENES) {
    for (const config of CONFIGS) {
      const after = currentByKey[config.key];
      const ai = after?.[infoKey];
      if (!ai) continue;
      lines.push(`| ${sceneLabel} | ${ai.quality} (${ai.qualityName || '—'}) | ${config.query || 'auto'} | ${ai.render?.calls ?? '—'} | ${ai.render?.triangles ?? '—'} | ${ai.memory?.geometries ?? '—'} | ${ai.memory?.textures ?? '—'} | ${ai.pixelRatio ?? '—'} |`);
    }
  }
  lines.push('', '## Quality / buffer / errors', '', '| Config | Tier before → after | Pixel ratio before → after | Canvas after | Boot ms after | Errors after |', '|---|---|---|---|---:|---:|');
  for (const config of CONFIGS) {
    const after = currentByKey[config.key];
    if (!after) continue;
    let before = null;
    try { before = JSON.parse(fs.readFileSync(path.join(PERF_DIR, config.before), 'utf8')); } catch { /* missing */ }
    const bi = before?.heroInfo, ai = after.heroInfo;
    lines.push(`| ${config.quality} (${config.query || 'auto'}) | ${bi?.quality ?? '—'} → ${ai?.quality ?? '—'} (${ai?.qualityName || '—'}) | ${bi?.pixelRatio ?? '—'} → ${ai?.pixelRatio ?? '—'} | ${ai?.canvas?.width}x${ai?.canvas?.height} | ${after.bootWallMs ?? '—'} | ${after.errors?.length ?? '—'} |`);
  }
  if (missing.length) lines.push('', `Missing data: ${missing.join(', ')}`);
  lines.push('');
  return { comparison, markdown: lines.join('\n') };
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('No existe dist/index.html. Ejecutá primero: npm run build');
  fs.mkdirSync(PERF_DIR, { recursive: true });
  const only = argValue('--only')?.split(',').map((s) => s.trim()).filter(Boolean);
  const selected = CONFIGS.filter((c) => !only || only.includes(c.key));
  const currentByKey = {};
  if (process.argv.includes('--compare-only')) {
    for (const config of CONFIGS) {
      const f = path.join(PERF_DIR, `${config.label}.json`);
      if (fs.existsSync(f)) currentByKey[config.key] = JSON.parse(fs.readFileSync(f, 'utf8'));
    }
    const { comparison, markdown } = buildComparison(currentByKey);
    fs.writeFileSync(path.join(PERF_DIR, 'comparison.json'), JSON.stringify(comparison, null, 2));
    fs.writeFileSync(path.join(PERF_DIR, 'comparison.md'), markdown);
    console.log('comparison ->', path.relative(ROOT, path.join(PERF_DIR, 'comparison.json')), '/ comparison.md');
    return;
  }
  for (const config of selected) {
    process.stdout.write(`[perf-qa] ${config.key} ... `);
    const res = await runConfig(config);
    const out = path.join(PERF_DIR, `${config.label}.json`);
    fs.writeFileSync(out, JSON.stringify(res, null, 2));
    currentByKey[config.key] = res;
    console.log(`hero ${res.hero.fps}fps, game ${res.game.fps}fps, harvest ${res.gameHarvest.fps}fps, errors ${res.errors?.length ?? 0} -> ${path.relative(ROOT, out)}`);
  }
  if (selected.length === CONFIGS.length) {
    const { comparison, markdown } = buildComparison(currentByKey);
    fs.writeFileSync(path.join(PERF_DIR, 'comparison.json'), JSON.stringify(comparison, null, 2));
    fs.writeFileSync(path.join(PERF_DIR, 'comparison.md'), markdown);
    console.log('comparison ->', path.relative(ROOT, path.join(PERF_DIR, 'comparison.json')), '/ comparison.md');
  } else {
    console.log('partial run; comparison table skipped (run without --only to write it)');
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
