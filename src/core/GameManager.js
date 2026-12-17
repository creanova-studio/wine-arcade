import { PerformanceManager } from './PerformanceManager.js';
import { SceneManager } from './SceneManager.js';
import { InputManager } from './InputManager.js';
import { AudioManager } from './AudioManager.js';
import { ScoreManager } from './ScoreManager.js';
import { Resources } from './Resources.js';
import { UIManager } from '../ui/UIManager.js';
import { GAMES, getGameMeta, loadGame } from '../games/index.js';
import { createMenuScene } from '../scenes/MenuScene.js';

const IDLE_LIMIT_SECONDS = 30;

/**
 * Application state machine for the totem:
 *   boot → menu ⇄ (tutorial → countdown → playing → results) → menu
 * Owns the rAF loop, the shared context handed to games, the idle/attract
 * timer and the results/score commit flow.
 */
export class GameManager {
  constructor({ canvas, storage, assets, options = {} }) {
    this.canvas = canvas;
    this.storage = storage;
    this.assets = assets;
    this.options = options;
    this.timeScale = 1;
    this.state = 'boot';
    this.current = null;
    this.module = null;
    this.menu = null;
    this.gameId = null;
    this.runResources = new Resources();
    this.paused = false;
    this.errors = [];
    this._busy = false;
    this._abortToken = 0;
    this._timers = new Set();
    this._cleanups = new Set();
    this._last = 0;
    this._elapsed = 0;
    this._idleAccum = 0;
    this._raf = 0;
    this._bootTime = 0;

    this.perf = new PerformanceManager();
    const forced = new URLSearchParams(globalThis.location?.search || '').get('quality');
    if (forced !== null && forced !== '') {
      const n = Number(forced);
      if (Number.isFinite(n)) this.perf.setLevel(n, { lock: true });
    }
    this.sceneManager = new SceneManager({ canvas, perf: this.perf });
    this.audio = new AudioManager({ assets, storage });
    this.audio.init();
    this.score = new ScoreManager(storage, { gameIds: GAMES.map((g) => g.id) });
    this.input = new InputManager({
      canvas,
      autoFullscreen: options.fullscreen !== false,
      onFirstGesture: () => {
        this.audio.unlock();
      },
    });
    this.ui = new UIManager({ root: document.getElementById('ui-root'), audio: this.audio, input: this.input });
    this.ctx = this._createContext();
    this._tick = this._tick.bind(this);
    this._onContextLost = (lost) => {
      if (lost) this.ui.toast('Recuperando gráficos…', 1200);
    };
    this.sceneManager.onContextLost = this._onContextLost;
  }

  _createContext() {
    const manager = this;
    return {
      renderer: this.sceneManager.renderer,
      sceneManager: this.sceneManager,
      perf: this.perf,
      input: this.input,
      audio: this.audio,
      score: this.score,
      storage: this.storage,
      assets: this.assets,
      ui: this.ui,
      games: GAMES,
      get resources() {
        return manager.runResources;
      },
      get quality() {
        return manager.perf.level;
      },
      get qualitySettings() {
        return manager.perf.settings;
      },
      get timeScale() {
        return manager.timeScale;
      },
      setWorld(world) {
        manager.sceneManager.setWorld(world);
      },
      setTarget(target) {
        manager.input.setTarget(target);
      },
      bounds(z = 0) {
        return manager.sceneManager.bounds(z);
      },
      pointerToPlane(pointer, camera, z = 0) {
        return manager.input.toPlane(camera, pointer, z);
      },
      after(seconds, fn) {
        return manager._after(seconds, fn);
      },
      every(seconds, fn) {
        return manager._every(seconds, fn);
      },
      finishRun(payload) {
        return manager.finishRun(payload);
      },
      onCleanup(fn) {
        if (typeof fn === 'function') manager._cleanups.add(fn);
        return fn;
      },
    };
  }

  _after(seconds, fn) {
    const entry = { type: 'timeout', id: 0 };
    entry.id = setTimeout(() => {
      this._timers.delete(entry);
      try {
        fn();
      } catch (err) {
        this._reportError(err);
      }
    }, Math.max(0, seconds) * 1000);
    this._timers.add(entry);
    return entry.id;
  }

  _every(seconds, fn) {
    const entry = { type: 'interval', id: 0 };
    entry.id = setInterval(() => {
      try {
        fn();
      } catch (err) {
        this._reportError(err);
      }
    }, Math.max(0.01, seconds) * 1000);
    this._timers.add(entry);
    return entry.id;
  }

  _clearTimers() {
    for (const entry of this._timers) {
      if (entry.type === 'interval') clearInterval(entry.id);
      else clearTimeout(entry.id);
    }
    this._timers.clear();
  }

  _reportError(err) {
    const message = err?.message || String(err);
    this.errors.push({ message, time: Date.now() });
    if (this.errors.length <= 25) console.error('[WineArcade]', err);
  }

  getState() {
    return {
      state: this.state,
      gameId: this.gameId,
      attract: !!this.menu?.isAttract,
      score: this.score.current,
      quality: this.perf.level,
      errorCount: this.errors.length,
    };
  }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------
  async boot() {
    this._bootTime = performance.now();
    await this.score.init();
    this.ui._onRecordsClosed = () => this.menu?.refresh?.();
    this._buildMenu(false);
    this.state = 'menu';
    this.audio.music('menu', { volume: 0.9 });
    this._last = 0;
    this._raf = requestAnimationFrame(this._tick);
    const boot = document.getElementById('boot');
    if (boot) {
      boot.classList.add('done');
      setTimeout(() => boot.remove(), 700);
    }
    return this;
  }

  // -------------------------------------------------------------------------
  // Menu
  // -------------------------------------------------------------------------
  _buildMenu(attract) {
    this.menu = createMenuScene(this.ctx, {
      onStartGame: (id) => {
        this.startGame(id);
      },
      onRecords: () => {
        this.ui.showRecords({
          games: GAMES,
          bests: this.score.bests,
          totalBest: this.score.getTotalBest(),
          stats: this.score.getStats(),
          history: this.score.getHistory(8),
        });
      },
      onToggleSound: () => this.audio.toggle(),
    });
    this.sceneManager.setWorld(this.menu.world);
    this.input.setTarget(this.menu.target);
    if (attract) this.menu.setAttract(true);
  }

  async toMenu({ attract = false } = {}) {
    this._leaveCurrent();
    this.paused = false;
    this.state = 'menu';
    this._buildMenu(attract);
    this.audio.music('menu', { volume: attract ? 0.7 : 0.9 });
  }

  _leaveCurrent() {
    this._abortToken += 1;
    this.input.setTarget(null);
    this.ui.hideLoading();
    this.ui.hideAllModals();
    this.ui.clearTransient();
    this.ui.onExitRequest = null;
    this._clearTimers();
    const current = this.current;
    this.current = null;
    this.module = null;
    const gameId = this.gameId;
    this.gameId = null;
    if (current) {
      try {
        current.dispose?.();
      } catch (err) {
        this._reportError(err);
      }
    }
    const menu = this.menu;
    this.menu = null;
    if (menu) {
      try {
        menu.dispose?.();
      } catch (err) {
        this._reportError(err);
      }
    }
    for (const fn of [...this._cleanups]) {
      try {
        fn();
      } catch (err) {
        this._reportError(err);
      }
    }
    this._cleanups.clear();
    const previousResources = this.runResources;
    this.runResources = new Resources();
    try {
      previousResources.dispose();
    } catch (err) {
      this._reportError(err);
    }
    this.sceneManager.setWorld(null);
    if (gameId) this.score.run = null;
  }

  // -------------------------------------------------------------------------
  // Game lifecycle
  // -------------------------------------------------------------------------
  async startGame(id, { skipIntro = false } = {}) {
    if (this._busy) return;
    const meta = getGameMeta(id);
    if (!meta) {
      this.ui.toast('Estación no disponible');
      return;
    }
    this._busy = true;
    const token = this._abortToken + 1;
    try {
      this._leaveCurrent();
      this._abortToken = token;
      this.state = 'transitioning';
      this.paused = false;
      this.score.startRun(id);
      this.ui.showLoading(meta.title);
      let game = null;
      try {
        const module = await loadGame(id);
        this.module = module;
        this.gameId = id;
        game = await module.create(this.ctx);
      } catch (err) {
        this._reportError(err);
        this.ui.hideLoading();
        this.ui.toast('No se pudo abrir la estación. Probá de nuevo.');
        this._leaveCurrent();
        this.state = 'menu';
        this._buildMenu(false);
        this.audio.music('menu', { volume: 0.9 });
        return;
      }
      if (token !== this._abortToken) {
        try {
          game?.dispose?.();
        } catch (err) {
          this._reportError(err);
        }
        return;
      }
      this.current = game;
      this.ui.hideLoading();
      this.audio.stopMusic(0.4);
      if (!skipIntro) {
        this.state = 'tutorial';
        await this.ui.showTutorial(this.module.tutorial);
        if (token !== this._abortToken) return;
        this.state = 'countdown';
        await this.ui.showCountdown();
        if (token !== this._abortToken) return;
      }
      this.state = 'playing';
      this.runStart = performance.now();
      this.score.startRun(id);
      this.ui.showHud(this.module.hud || {}, {
        best: this.score.getBest(id),
        onExit: () => {
          this._requestExit();
        },
      });
      this.input.setTarget(game);
      if (game.world) this.sceneManager.setWorld(game.world);
      try {
        game.start?.();
      } catch (err) {
        this._reportError(err);
      }
      this.audio.music(id, { volume: 0.85 });
    } finally {
      this._busy = false;
    }
  }

  async _requestExit() {
    if (this.state !== 'playing') return;
    this.paused = true;
    const ok = await this.ui.confirm({
      title: '¿Salir de la partida?',
      text: 'Se pierde el progreso de esta ronda.',
      confirmLabel: 'SALIR AL MENÚ',
      cancelLabel: 'SEGUIR JUGANDO',
    });
    this.paused = false;
    if (!ok) {
      try {
        this.current?.resume?.();
      } catch (err) {
        this._reportError(err);
      }
      return;
    }
    if (this.state === 'playing') await this.toMenu();
  }

  /**
   * Called by a game when its run ends. Commits the score, updates records and
   * shows the results screen. Idempotent per run.
   */
  async finishRun(payload = {}) {
    if (this.state !== 'playing') return;
    this.state = 'results';
    this.ui.onExitRequest = null;
    this.input.setTarget(null);
    const game = this.current;
    const module = this.module;
    this._clearTimers();
    const started = this.runStart || performance.now();
    const duration = Number.isFinite(payload.duration) ? payload.duration : (performance.now() - started) / 1000;
    try {
      game?.onRunEnd?.(payload);
    } catch (err) {
      this._reportError(err);
    }
    let result;
    try {
      result = await this.score.commitRun({
        score: payload.score ?? this.score.current,
        duration,
        stats: payload.stats || {},
      });
    } catch (err) {
      this._reportError(err);
      result = {
        gameId: this.gameId,
        score: Math.round(payload.score ?? this.score.current),
        best: Math.round(payload.score ?? this.score.current),
        previousBest: 0,
        isRecord: false,
        position: 1,
        totalRuns: 1,
        duration,
        message: '¡Gran partida!',
      };
    }
    if (this.state !== 'results') return;
    result.gameTitle = module?.fullTitle || module?.title || '';
    result.accent = module?.accent || '#D6AD62';
    result.statsRows = Array.isArray(payload.rows) ? payload.rows : [];
    result.duration = duration;
    this.ui.clearTransient();
    this.audio.music('results', { volume: 0.75 });
    if (result.isRecord) this.audio.sfx('victory');
    this.ui.showResults(result, {
      onReplay: () => {
        this.startGame(result.gameId);
      },
      onMenu: () => {
        this.toMenu();
      },
    });
  }

  // -------------------------------------------------------------------------
  // Main loop
  // -------------------------------------------------------------------------
  _tick(now) {
    this._raf = requestAnimationFrame(this._tick);
    let dt = this._last ? (now - this._last) / 1000 : 0.016;
    this._last = now;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.1) dt = 0.1;
    this.perf.sample(dt);
    if (this.paused || this.state === 'boot') {
      this.sceneManager.render(0, this._elapsed);
      return;
    }
    const step = Math.min(dt, 0.05);
    const scaled = step * this.timeScale;
    this._elapsed += scaled;
    const world = this.sceneManager.world;
    if (world?.update) {
      try {
        world.update(scaled, this._elapsed, dt);
      } catch (err) {
        this._reportError(err);
      }
    }
    this.sceneManager.render(scaled, this._elapsed);

    this._idleAccum += dt;
    if (this._idleAccum >= 0.5) {
      this._idleAccum = 0;
      this._checkIdle();
    }
  }

  _checkIdle() {
    const idle = this.input.idleSeconds();
    if (idle < IDLE_LIMIT_SECONDS) return;
    if (this.state === 'menu') {
      if (this.menu && !this.menu.isAttract) this.menu.setAttract(true);
      this.input.ping();
      return;
    }
    if (this.state === 'playing' || this.state === 'results' || this.state === 'tutorial' || this.state === 'countdown') {
      this.toMenu({ attract: true }).catch((err) => this._reportError(err));
    }
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    this._leaveCurrent();
    this.ui.hideAllModals();
    this.input.dispose();
    this.audio.dispose();
    this.sceneManager.dispose();
  }
}
