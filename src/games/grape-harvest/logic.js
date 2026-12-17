/**
 * La Cosecha Perfecta — pure rules (no Three.js, no DOM, no Rapier, no imports).
 * Everything that decides scoring, spawning and round timing lives here so it
 * can be unit-tested in Node and reused verbatim by the 3D world.
 */

export const ROUND_SECONDS = 60;

/** Visual / physics scale of the basket group (used by colliders + catch box). */
export const BASKET_SCALE = 0.85;

/**
 * Exact scoring table (Spec S4.3):
 * tintas / blancas / frutas = +10, racimo especial = +25, racimo dorado = +50,
 * objetos incorrectos = -15.
 */
export const POINTS = Object.freeze({
  'grapes-red': 10,
  'grapes-white': 10,
  apple: 10,
  pear: 10,
  peach: 10,
  'grapes-special': 25,
  'grapes-gold': 50,
  'dry-leaf': -15,
  stone: -15,
  rotten: -15,
});

/** Ordered pools: `pickKind` walks them in this order (cumulative bands). */
export const GOOD_POOL = Object.freeze([
  'grapes-red',
  'grapes-white',
  'apple',
  'pear',
  'peach',
  'grapes-special',
  'grapes-gold',
]);
export const BAD_POOL = Object.freeze(['dry-leaf', 'stone', 'rotten']);
export const ALL_KINDS = Object.freeze([...GOOD_POOL, ...BAD_POOL]);

/** Relative weights inside GOOD_POOL (specials and golden are rarer). */
export const GOOD_WEIGHTS = Object.freeze([1, 1, 1, 1, 1, 0.8, 0.55]);

/**
 * Per-kind game config:
 *  - scaleMin/scaleMax: base visual scale before the ±12% size variation.
 *  - density: Rapier density (stone is noticeably heavier).
 *  - restitution: 0.3 for fruit/grapes, 0.12 for stone and bad objects.
 *  - collider: 'ball' | 'cuboid'; radius is in model-local units before scale.
 *    Kept small enough (radius * scale < 0.31) to fall inside the basket's
 *    front/back collider walls (interior depth 0.62 at BASKET_SCALE 0.85).
 */
export const KIND_CONFIG = Object.freeze({
  'grapes-red': {
    scaleMin: 0.75,
    scaleMax: 0.9,
    density: 0.95,
    restitution: 0.3,
    collider: 'ball',
    radius: 0.26,
  },
  'grapes-white': {
    scaleMin: 0.75,
    scaleMax: 0.9,
    density: 0.95,
    restitution: 0.3,
    collider: 'ball',
    radius: 0.26,
  },
  apple: {
    scaleMin: 0.62,
    scaleMax: 0.72,
    density: 1.05,
    restitution: 0.3,
    collider: 'ball',
    radius: 0.27,
  },
  pear: {
    scaleMin: 0.62,
    scaleMax: 0.72,
    density: 0.98,
    restitution: 0.3,
    collider: 'ball',
    radius: 0.27,
  },
  peach: {
    scaleMin: 0.62,
    scaleMax: 0.72,
    density: 1.0,
    restitution: 0.3,
    collider: 'ball',
    radius: 0.27,
  },
  'grapes-special': {
    scaleMin: 0.8,
    scaleMax: 0.8,
    density: 0.85,
    restitution: 0.3,
    collider: 'ball',
    radius: 0.27,
  },
  'grapes-gold': {
    scaleMin: 0.8,
    scaleMax: 0.8,
    density: 0.8,
    restitution: 0.3,
    collider: 'ball',
    radius: 0.27,
  },
  stone: {
    scaleMin: 0.85,
    scaleMax: 0.85,
    density: 3.4,
    restitution: 0.12,
    collider: 'cuboid',
    radius: 0.28,
  },
  'dry-leaf': {
    scaleMin: 0.7,
    scaleMax: 0.7,
    density: 0.4,
    restitution: 0.12,
    collider: 'ball',
    radius: 0.22,
  },
  rotten: {
    scaleMin: 0.7,
    scaleMax: 0.7,
    density: 0.85,
    restitution: 0.12,
    collider: 'ball',
    radius: 0.26,
  },
});

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const mix = (a, b, t) => a + (b - a) * t;

/** Nominal points for a kind (0 for unknown kinds). */
export function kindPoints(kind) {
  const pts = POINTS[kind];
  return typeof pts === 'number' ? pts : 0;
}

/** True when the kind must be avoided (stone, dry leaf, rotten fruit). */
export function isBadKind(kind) {
  return kindPoints(kind) < 0;
}

/** Fresh run counters. `score` mirrors the live arcade score. */
export function createRunState() {
  return { score: 0, good: 0, bad: 0, gold: 0, special: 0 };
}

/**
 * Apply one caught object to the run state.
 * Counts good/bad/gold/special and clamps the score at zero after penalties.
 * Returns the nominal points of the kind (negative for wrong objects).
 */
export function applyCatch(state, kind) {
  if (!(kind in POINTS)) return 0;
  const points = POINTS[kind];
  if (points < 0) {
    state.bad += 1;
  } else {
    state.good += 1;
    if (kind === 'grapes-gold') state.gold += 1;
    else if (kind === 'grapes-special') state.special += 1;
  }
  state.score = Math.max(0, state.score + points);
  return points;
}

/**
 * Difficulty ramp (Spec S4.3) as a function of elapsed round seconds.
 * Monotonic in every field:
 *   interval 0.9 s -> 0.42 s, badProb 0.12 -> 0.34,
 *   initial downward speed 0 -> 3.5, maxAlive 6 -> 14.
 */
export function spawnPlan(elapsed) {
  const t = clamp01((Number.isFinite(elapsed) ? elapsed : 0) / ROUND_SECONDS);
  return {
    t,
    interval: mix(0.9, 0.42, t),
    badProb: mix(0.12, 0.34, t),
    speed: mix(0, 3.5, t),
    maxAlive: Math.round(mix(6, 14, t)),
  };
}

/**
 * Deterministic kind picker. Always consumes two rng draws:
 * the first decides good/bad against `plan.badProb`, the second walks the
 * ordered pool (BAD_POOL or weighted GOOD_POOL) in cumulative bands.
 */
export function pickKind(rng, plan) {
  const p = plan || spawnPlan(0);
  const branch = rng();
  const r = rng();
  if (branch < p.badProb) {
    const idx = Math.min(BAD_POOL.length - 1, Math.floor(r * BAD_POOL.length));
    return BAD_POOL[idx];
  }
  let total = 0;
  for (let i = 0; i < GOOD_WEIGHTS.length; i += 1) total += GOOD_WEIGHTS[i];
  const target = r * total;
  let acc = 0;
  for (let i = 0; i < GOOD_POOL.length; i += 1) {
    acc += GOOD_WEIGHTS[i];
    if (target < acc) return GOOD_POOL[i];
  }
  return GOOD_POOL[GOOD_POOL.length - 1];
}

/** Base scale inside [scaleMin, scaleMax] plus the ±12% size variation. */
export function kindScale(rng, kind) {
  const cfg = KIND_CONFIG[kind];
  const base = cfg.scaleMin + (cfg.scaleMax - cfg.scaleMin) * rng();
  return base * (0.88 + 0.24 * rng());
}

/** Remaining round seconds (clamped 0..ROUND_SECONDS). */
export function timeLeft(elapsed) {
  const e = Number.isFinite(elapsed) ? elapsed : 0;
  return Math.min(ROUND_SECONDS, Math.max(0, ROUND_SECONDS - e));
}

/** True once the 60 second round is over. */
export function isRoundOver(elapsed) {
  return elapsed >= ROUND_SECONDS;
}

/** HUD right-side indicator text. */
export function hudExtra(state) {
  return `Aciertos: ${state.good} · Errores: ${state.bad}`;
}

/** Rows shown on the results screen. */
export function resultRows(state) {
  return [
    ['Aciertos', state.good],
    ['Errores', state.bad],
    ['Dorados', state.gold],
    ['Especiales', state.special],
  ];
}

/**
 * Collection box around the basket (after physics stepped): the object really
 * fell between the basket walls and touched it.
 */
export function inBasketCatch(x, y, basketX, basketY, s = BASKET_SCALE) {
  return Math.abs(x - basketX) < 0.76 * s && y > basketY - 0.5 * s && y < basketY + 0.42 * s;
}
