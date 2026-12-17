import './styles/main.css';
import './styles/ui.css';
import { StorageManager } from './core/StorageManager.js';
import { AssetManager } from './core/AssetManager.js';
import { GameManager } from './core/GameManager.js';

const params = new URLSearchParams(window.location.search);
const canvas = document.getElementById('stage');
const storage = new StorageManager();
const assets = new AssetManager();
const manager = new GameManager({
  canvas,
  storage,
  assets,
  options: { fullscreen: !params.has('nofullscreen') },
});

// Small automation surface for kiosk operators and the headless smoke test.
// It exposes no menus or developer UI on screen.
window.__WINE_ARCADE__ = {
  version: '1.0.0',
  manager,
  startGame: (id, opts) => manager.startGame(id, opts),
  toMenu: (opts) => manager.toMenu(opts),
  setTimeScale: (n) => {
    manager.timeScale = Math.min(20, Math.max(0.1, Number(n) || 1));
  },
  setQuality: (level) => manager.perf.setLevel(level, { lock: true }),
  getState: () => manager.getState(),
  getErrors: () => manager.errors.slice(),
};

manager.boot().catch((err) => {
  console.error('[WineArcade] Error de arranque', err);
  const hint = document.querySelector('#boot .boot-hint');
  if (hint) hint.textContent = `No se pudo iniciar: ${err?.message || err}`;
});
