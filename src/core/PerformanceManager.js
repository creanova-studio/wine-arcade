import { clamp } from './utils.js';

/**
 * Four quality tiers from full quality down to a guard mode. The manager
 * samples real frame times and walks one level at a time so a 42" totem that
 * stays on for hours degrades gracefully instead of dropping frames.
 */
export const QUALITY_LEVELS = [
  {
    name: 'high',
    maxPixelRatio: 2,
    scale: 1,
    maxHeight: 1920,
    shadows: true,
    shadowSize: 1024,
    bloom: true,
    bloomStrength: 0.42,
    particles: 1,
    anisotropy: 4,
  },
  {
    name: 'medium',
    maxPixelRatio: 1.5,
    scale: 0.82,
    maxHeight: 1536,
    shadows: true,
    shadowSize: 512,
    bloom: true,
    bloomStrength: 0.3,
    particles: 0.7,
    anisotropy: 2,
  },
  {
    name: 'low',
    maxPixelRatio: 1,
    scale: 0.68,
    maxHeight: 1152,
    shadows: false,
    shadowSize: 512,
    bloom: false,
    bloomStrength: 0,
    particles: 0.45,
    anisotropy: 1,
  },
  {
    name: 'minimal',
    maxPixelRatio: 1,
    scale: 0.55,
    maxHeight: 960,
    shadows: false,
    shadowSize: 256,
    bloom: false,
    bloomStrength: 0,
    particles: 0.3,
    anisotropy: 1,
  },
];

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

  /** Feed the delta time of every rendered frame (seconds). */
  sample(dt) {
    if (!(dt > 0) || dt > 0.5) return;
    if (this.warmup > 0) {
      this.warmup -= dt;
      return;
    }
    this.time += dt;
    this.frames += 1;
    if (this.time < 1.25) return;
    const fps = this.frames / this.time;
    this.fps = fps;
    this.time = 0;
    this.frames = 0;
    if (this.locked) return;
    this.cycle += 1;
    if (fps < 46) {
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
    } else if (this.highStreak >= 5 && this.cycle > 8 && this.level > 0) {
      this.setLevel(this.level - 1);
    }
  }

  /** Effective pixel ratio for a CSS viewport size. */
  computePixelRatio(cssWidth, cssHeight) {
    const s = this.settings;
    const device = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const base = Math.min(device, s.maxPixelRatio) * s.scale;
    const heightCap = s.maxHeight / Math.max(1, cssHeight);
    return clamp(Math.min(base, heightCap), 0.4, 3);
  }
}
