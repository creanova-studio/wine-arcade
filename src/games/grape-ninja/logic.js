/**
 * Grape Ninja — Desafío de la Vendimia: pure rules.
 * No Three.js or DOM imports so it can be unit-tested in Node.
 *
 * Round: 60 s, 3 lives, chain window 0.55 s.
 * Base points: grapes 20, fruits 10, golden cork 50, danger 0.
 * Chain multiplier: chain >= 2 ? min(5, 1 + (chain - 1) * 0.5) : 1.
 * Milestone bonuses: chain 3 +30, chain 5 +60, chain 8 +120.
 */

export const ROUND_DURATION = 60;
export const LIVES = 3;
export const GRAVITY = -11.5;
export const CHAIN_WINDOW = 0.55;
export const MAX_MULTIPLIER = 5;

export const GOLD_KIND = 'cork-gold';
export const CLUSTER_KINDS = Object.freeze(['grapes-red', 'grapes-white']);
export const FRUIT_KINDS = Object.freeze(['apple', 'pear', 'peach']);
export const DANGER_KINDS = Object.freeze(['grapes-rotten', 'barrel']);
export const SAFE_KINDS = Object.freeze([...CLUSTER_KINDS, ...FRUIT_KINDS]);
export const SLICEABLE_KINDS = Object.freeze([...CLUSTER_KINDS, ...FRUIT_KINDS]);
export const ALL_KINDS = Object.freeze([...SLICEABLE_KINDS, GOLD_KIND, ...DANGER_KINDS]);

export const BASE_POINTS = Object.freeze({
  'grapes-red': 20,
  'grapes-white': 20,
  apple: 10,
  pear: 10,
  peach: 10,
  'cork-gold': 50,
  'grapes-rotten': 0,
  barrel: 0,
});

export const MILESTONES = Object.freeze({ 3: 30, 5: 60, 8: 120 });

/** Share of the safe pool taken by clusters (grapes 54%, fruits 46%). */
const CLUSTER_SHARE = 0.54;

/** Safe-kind weights (sum = 1). Clusters together take 0.54. */
const SAFE_WEIGHTS = Object.freeze([
  ['grapes-red', 0.27],
  ['grapes-white', 0.27],
  ['apple', 0.15],
  ['pear', 0.15],
  ['peach', 0.16],
]);

export function isDangerous(kind) {
  return kind === 'grapes-rotten' || kind === 'barrel';
}

export function basePoints(kind) {
  return BASE_POINTS[kind] ?? 0;
}

/** Multiplier applied to the base points of the current chain step. */
export function chainMultiplier(chain) {
  if (!Number.isFinite(chain) || chain < 2) return 1;
  return Math.min(MAX_MULTIPLIER, 1 + (chain - 1) * 0.5);
}

export function milestoneBonus(chain) {
  return MILESTONES[chain] || 0;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Difficulty curve for the current elapsed round time.
 * interval 0.95 s -> 0.5 s, danger 0.08 -> 0.18, gold 0.05 -> 0.07,
 * simultaneous waves 1 -> 3. All fields are monotonic in elapsed time.
 */
export function spawnTable(elapsed = 0) {
  const t = Number.isFinite(elapsed) ? elapsed : 0;
  const p = clamp01(t / ROUND_DURATION);
  return {
    p,
    interval: lerp(0.95, 0.5, p),
    danger: lerp(0.08, 0.18, p),
    gold: lerp(0.05, 0.07, p),
    waves: p < 1 / 3 ? 1 : p < 2 / 3 ? 2 : 3,
  };
}

/** Probability of picking any grape cluster for a given table. */
export function clusterProbability(table) {
  const danger = table?.danger || 0;
  const gold = table?.gold || 0;
  const safe = Math.max(0, 1 - danger - gold);
  return safe * CLUSTER_SHARE;
}

/**
 * Pick the kind of the next launched object using `rng` (0..1 generator).
 * Danger first, then golden cork, then weighted clusters and fruits.
 */
export function pickKind(rng, table = spawnTable(0)) {
  const danger = table?.danger || 0;
  const gold = table?.gold || 0;
  const r = rng();
  if (r < danger) return rng() < 0.55 ? 'grapes-rotten' : 'barrel';
  if (r < danger + gold) return GOLD_KIND;
  const safeSpan = Math.max(1e-6, 1 - danger - gold);
  const t = clamp01((r - danger - gold) / safeSpan);
  let acc = 0;
  for (let i = 0; i < SAFE_WEIGHTS.length; i++) {
    const [kind, weight] = SAFE_WEIGHTS[i];
    acc += weight;
    if (t < acc) return kind;
  }
  return SAFE_WEIGHTS[0][0];
}

/** Fresh round state. */
export function createRound() {
  return {
    elapsed: 0,
    remaining: ROUND_DURATION,
    lives: LIVES,
    score: 0,
    chain: 0,
    chainTimer: 0,
    bestChain: 0,
    goldCorks: 0,
    slices: 0,
    hits: 0,
    lastKind: null,
    ended: false,
    endReason: null,
  };
}

/** Lose one life, reset the chain and report remaining lives. */
export function registerDanger(state) {
  if (!state || state.ended) {
    return { lives: state ? state.lives : 0, chain: 0, ended: state ? state.ended : true, endReason: state?.endReason ?? null };
  }
  state.lives = Math.max(0, state.lives - 1);
  state.chain = 0;
  state.chainTimer = 0;
  state.hits += 1;
  if (state.lives <= 0) {
    state.lives = 0;
    state.ended = true;
    state.endReason = 'lives';
  }
  return { lives: state.lives, chain: 0, ended: state.ended, endReason: state.endReason };
}

/**
 * Register a sliced object.
 * - dangerous kinds delegate to registerDanger and pay 0 with event 'danger';
 * - safe slices advance the chain, apply multiplier to base points and add the
 *   milestone bonus separately: total = points + bonus, state.score grows by total.
 * Returns { points, base, chain, multiplier, bonus, total, event }.
 */
export function registerSlice(state, kind) {
  if (!state || state.ended) {
    return {
      points: 0,
      base: 0,
      chain: state ? state.chain : 0,
      multiplier: 1,
      bonus: 0,
      total: 0,
      event: 'none',
    };
  }
  if (isDangerous(kind)) {
    const res = registerDanger(state);
    return {
      points: 0,
      base: 0,
      chain: 0,
      multiplier: 1,
      bonus: 0,
      total: 0,
      event: 'danger',
      lives: res.lives,
      ended: res.ended,
    };
  }

  const base = basePoints(kind);
  if (state.chain > 0 && state.chainTimer > 0) state.chain += 1;
  else state.chain = 1;
  state.chainTimer = CHAIN_WINDOW;

  const multiplier = chainMultiplier(state.chain);
  const bonus = milestoneBonus(state.chain);
  const points = Math.round(base * multiplier);
  const total = points + bonus;

  state.score += total;
  state.slices += 1;
  if (state.chain > state.bestChain) state.bestChain = state.chain;
  if (kind === GOLD_KIND) state.goldCorks += 1;
  state.lastKind = kind;

  return {
    points,
    base,
    chain: state.chain,
    multiplier,
    bonus,
    total,
    event: kind === GOLD_KIND ? 'gold' : 'slice',
  };
}

/**
 * Advance the round clock by dt seconds. Expires the chain when the gap since
 * the last slice exceeds CHAIN_WINDOW, ends the round at 60 s or 0 lives.
 * Returns true while the round is (or became) ended.
 */
export function tickRound(state, dt) {
  if (!state || state.ended) return true;
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  state.elapsed += step;
  state.remaining = Math.max(0, ROUND_DURATION - state.elapsed);
  if (state.chainTimer > 0) {
    state.chainTimer -= step;
    if (state.chainTimer <= 0) {
      state.chainTimer = 0;
      state.chain = 0;
    }
  }
  if (state.elapsed >= ROUND_DURATION) {
    state.elapsed = ROUND_DURATION;
    state.remaining = 0;
    state.ended = true;
    state.endReason = state.endReason || 'time';
  }
  if (state.lives <= 0) {
    state.lives = 0;
    state.ended = true;
    state.endReason = state.endReason || 'lives';
  }
  return state.ended;
}
