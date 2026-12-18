import { clamp } from './utils.js';

/** Hard ceiling for the effective pixel ratio (safety, never reached with the tier caps). */
const MAX_DPR = 4;
/** Never render below this ratio, even on absurdly large (>8K) CSS viewports. */
const MIN_PIXEL_RATIO = 0.1;

/**
 * Four quality tiers from full quality down to a guard mode. The manager
 * samples real frame times and walks one level at a time so a 42" totem that
 * stays on for hours degrades gracefully instead of dropping frames.
 *
 * Resolution is described by three 4K-aware knobs (no fixed max height, which
 * used to cap 4K screens down to a 1080x1920 buffer):
 * - `maxPixelRatio`: cap applied to window.devicePixelRatio (DPR cap).
 * - `scale`: extra linear render scale of the tier.
 * - `maxPixels`: hard budget for the canvas backing store (width * height * pr^2).
 *
 * `high` renders native 4K: 2160x3840 portrait / 3840x2160 landscape at DPR 1
 * get pr = 1, and a 1920x1080 CSS surface at DPR 2 gets pr = 2 (both = 8.29 MP).
 * The pixel budget keeps 8K/ultra-wide or high-DPR displays from allocating an
 * unbounded buffer; each lower tier shrinks both its DPR cap and its budget.
 */
export const QUALITY_LEVELS = [
  {
    name: 'high',
    maxPixelRatio: 2,
    scale: 1,
    // ≈ 3840x2160 / 2160x3840 (8.29 MP) native 4K remains the default target;
    // the tier caps are there to keep legacy/hi-DPI screens bounded.
    maxPixels: 8_300_000,
    shadows: true,
    shadowSize: 1024,
    bloom: true,
    bloomStrength: 0.3,
    particles: 1,
    anisotropy: 4,
  },
  {
    name: 'medium',
    maxPixelRatio: 1.5,
    scale: 0.82,
    maxPixels: 4_000_000, // cheaper budget: fast downgrade on hi-DPI screens
    shadows: true,
    shadowSize: 768,
    bloom: true,
    bloomStrength: 0.22,
    particles: 0.7,
    anisotropy: 2,
  },
  {
    name: 'low',
    maxPixelRatio: 1,
    scale: 0.68,
    maxPixels: 2_600_000,
    shadows: false,
    shadowSize: 512,
    bloom: false,
    bloomStrength: 0,
    particles: 0.45,
    anisotropy: 1,
  },
  {
    name: 'minimal',
    maxPixelRatio: 0.75,
    // 0.75 * 0.73 ≈ 0.55 at DPR 1: the 1080x1920 kiosk keeps the old guard
    // resolution while hi-DPI screens stay below the 1.2 MP budget.
    scale: 0.73,
    maxPixels: 1_200_000,
    shadows: false,
    shadowSize: 256,
    bloom: false,
    bloomStrength: 0,
    particles: 0.3,
    anisotropy: 1,
  },
];

/**
 * Resolve the active tier name for a numeric quality level index. Mirrors
 * `setLevel` clamping so callers can map the current tier to model detail
 * without duplicating the tier order.
 */
export function qualityTierForLevel(level, levels = QUALITY_LEVELS) {
  const index = clamp(level | 0, 0, levels.length - 1);
  return levels[index].name;
}

export class PerformanceManager {
  constructor(options = {}) {
    this.levels = QUALITY_LEVELS;
    this.level = 0;
    this.locked = options.locked === true;
    this.fps = 60;
    this.time = 0;
    this.frames = 0;
    this.cycle = 0;
    this.warmup = 2.5;
    this.listeners = new Set();
    this.lowStreak = 0;
    this.highStreak = 0;
    this._lastNow = 0;
    this._hasLast = false;
  }

  /** High-resolution wall clock when available (frame deltas arrive clamped). */
  _now() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }

  get settings() {
    return this.levels[this.level];
  }

  onApply(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _apply() {
    for (const fn of this.listeners) {
      try {
        fn(this.settings, this.level);
      } catch {
        /* a listener must never break the loop */
      }
    }
  }

  /** Manual override (tests, kiosk configuration). */
  setLevel(level, { lock = false } = {}) {
    const next = clamp(level | 0, 0, this.levels.length - 1);
    if (lock) this.locked = true;
    this.warmup = 1.5;
    this.lowStreak = 0;
    this.highStreak = 0;
    if (next === this.level) return;
    this.level = next;
    this._apply();
  }

  /**
   * Feed the delta time of every rendered frame (seconds). Frame deltas are
   * clamped by the host loop, so the FPS window uses the real wall clock and
   * ignores long pauses (hidden tab / suspended kiosk) instead of counting
   * them as slow frames.
   */
  sample(dt) {
    if (!(dt > 0)) return;
    const now = this._now();
    if (!this._hasLast) {
      this._hasLast = true;
      this._lastNow = now;
      return;
    }
    const real = (now - this._lastNow) / 1000;
    this._lastNow = now;
    if (!(real > 0) || real > 1.5) {
      this.time = 0;
      this.frames = 0;
      return;
    }
    if (this.warmup > 0) {
      this.warmup -= real;
      return;
    }
    this.time += real;
    this.frames += 1;
    if (this.time < 1) return;
    const fps = this.frames / this.time;
    this.fps = fps;
    this.time = 0;
    this.frames = 0;
    if (this.locked) return;
    this.cycle += 1;
    if (fps < 48) {
      this.lowStreak += 1;
      this.highStreak = 0;
    } else if (fps > 57) {
      this.highStreak += 1;
      this.lowStreak = 0;
    } else {
      this.lowStreak = 0;
      this.highStreak = 0;
    }
    if (this.lowStreak >= 2 && this.level < this.levels.length - 1) {
      this.setLevel(this.level + 1);
    } else if (this.highStreak >= 5 && this.cycle > 6 && this.level > 0) {
      this.setLevel(this.level - 1);
    }
  }

  /**
   * Effective pixel ratio for a CSS viewport size.
   * @param {number} cssWidth CSS viewport width in px
   * @param {number} cssHeight CSS viewport height in px
   * @param {number} [deviceDpr] devicePixelRatio override (defaults to window.devicePixelRatio)
   */
  computePixelRatio(cssWidth, cssHeight, deviceDpr) {
    const s = this.settings;
    const w = Math.max(1, Number(cssWidth) || 1);
    const h = Math.max(1, Number(cssHeight) || 1);
    const rawDevice =
      deviceDpr !== undefined
        ? deviceDpr
        : (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const device = Math.max(0.1, Number(rawDevice) || 1);
    const scaled = Math.min(device, s.maxPixelRatio) * s.scale;
    // Total-pixel budget: the backing store never exceeds maxPixels.
    const budgetCap = Math.sqrt(s.maxPixels / (w * h));
    return clamp(Math.min(scaled, budgetCap), MIN_PIXEL_RATIO, MAX_DPR);
  }
}
