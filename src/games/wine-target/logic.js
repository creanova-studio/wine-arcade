/**
 * Wine Target — pure rules (no imports: no THREE, no DOM, no Rapier).
 *
 * Everything that decides scoring, pacing, spawn tables, target movement
 * plans and hit classification lives here so it can be unit-tested with
 * `node --test` and reused by the 3D module in ./index.js.
 */

// ---------------------------------------------------------------------------
// Tuning constants (matching the game contract)
// ---------------------------------------------------------------------------
export const ROUND_SECONDS = 60;
export const MAX_TARGETS = 5;
export const MAX_CORKS = 4;
export const FIRE_COOLDOWN = 0.18;
export const FLIGHT_TIME = 0.5;
export const GRAVITY = 14;
export const CORK_LIFE = 3.2;
export const CORK_RADIUS = 0.16;

/** Base world radius every kind scales its hit radius from (0.8 * scale). */
export const HIT_RADIUS_BASE = 0.8;
/** A cork within this |z| distance of a target can register the impact. */
export const HIT_Z_WINDOW = 0.75;
/** Distance ratio (of the hit radius) that turns an impact into a perfect shot. */
export const PERFECT_FACTOR = 0.35;

export const STREAK_STEP = 0.25;
export const STREAK_CAP = 8;
export const PERFECT_MULTIPLIER = 1.5;

export const SPAWN_INTERVAL_START = 1.05;
export const SPAWN_INTERVAL_MIN = 0.72;
export const SPAWN_RAMP_SECONDS = 48;

// Playfield margins for target spots (in world units from the visible bounds).
export const PLAN_MARGIN_X = 1.1;
export const PLAN_MARGIN_TOP = 2.2;
export const PLAN_MARGIN_BOTTOM = 4.0;

// Targets live exactly on the playfield plane (z = 0), the same plane the
// pointer aim ray and the reticle use. The ±0.75 impact window plus the 0.5 s
// ballistic flight lets the cork meet a target at the tapped height, so the
// whole playfield reads as one flat, physical board instead of targets
// hovering at different depths.
export const TARGET_Z_MIN = 0;
export const TARGET_Z_MAX = 0;
export const TARGET_Z_LOWER_BOUND = -1.2;

// ---------------------------------------------------------------------------
// Hit classification results
// ---------------------------------------------------------------------------
export const MISS = 0;
export const HIT = 1;
export const PERFECT = 2;

// ---------------------------------------------------------------------------
// Target table: points, hit radius scale, lifetime (seconds) and move speed
// ---------------------------------------------------------------------------
export const TARGET_KINDS = ['diana', 'botella', 'barrica', 'racimo', 'dorado'];

export const TARGETS = {
  diana: {
    points: 20,
    hitRadiusScale: 0.62,
    lifetime: 5.4,
    lifetimeSpread: 0.4,
    moveSpeed: 1.0,
  },
  botella: {
    points: 15,
    hitRadiusScale: 0.58,
    lifetime: 6.0,
    lifetimeSpread: 0.4,
    moveSpeed: 0.9,
  },
  barrica: {
    points: 25,
    hitRadiusScale: 0.5,
    lifetime: 6.6,
    lifetimeSpread: 0.4,
    moveSpeed: 0.6,
  },
  racimo: {
    points: 10,
    hitRadiusScale: 0.8,
    lifetime: 5.2,
    lifetimeSpread: 0.4,
    moveSpeed: 2.2,
  },
  dorado: {
    points: 50,
    hitRadiusScale: 0.55,
    lifetime: 2.8,
    lifetimeSpread: 0.2,
    moveSpeed: 2.6,
  },
};

// ---------------------------------------------------------------------------
// Stage composition (visual clarity)
// ---------------------------------------------------------------------------
/** World plane where the aim ray, the targets and the reticle all meet. */
export const PLAYFIELD_Z = 0;
/** The reticle sits on the target plane so there is no depth-mismatch illusion. */
export const RETICLE_Z = PLAYFIELD_Z;
/** Closest depth any backdrop decor may occupy (always well behind the plane). */
export const BACKDROP_Z_NEAR = -4.6;
/** Farthest backdrop plane (the wall). */
export const BACKDROP_Z_FAR = -6.4;

/** Silhouette each target kind shows: every kind reads as a distinct shape. */
export const TARGET_SHAPES = {
  diana: 'disc',
  botella: 'bottle',
  barrica: 'barrel',
  racimo: 'cluster',
  dorado: 'disc-gold',
};

/**
 * Backdrop decor silhouettes. The backdrop may only use these, and none of
 * them repeats a target shape (no bottles, barrels or grape clusters behind
 * the playfield).
 */
export const BACKDROP_SHAPES = ['wall', 'panel', 'arch', 'trellis', 'bulb'];

/**
 * Presentation of a target kind on the playfield: flat discs get a readable
 * backing plate, solids stand on a plinth, and the backing / plaque / contact
 * shadow grow with the point value so the hierarchy reads at a glance.
 */
export function targetMount(kind) {
  const def = TARGETS[kind] || TARGETS.diana;
  const flat = !TARGETS[kind] || kind === 'diana' || kind === 'dorado';
  const valueRank = Math.max(0, Math.min(1, def.points / 50)); // 10..50 -> 0.2..1
  return {
    planeZ: PLAYFIELD_Z,
    shape: TARGET_SHAPES[kind] || TARGET_SHAPES.diana,
    backing: flat ? 'backplate' : 'plinth',
    // World-space sizing of the mount, monotonic with the point value.
    backingRadius: 0.62 + 0.28 * valueRank,
    plaqueWidth: 0.9 + 0.7 * valueRank,
    shadowRadius: 0.85 + 0.35 * valueRank,
    gold: kind === 'dorado',
    // The visible body stays matched to the hit radius so aiming is honest.
    bodyScale: def.hitRadiusScale,
  };
}

/** Depth band of the backdrop decor plus the silhouettes allowed back there. */
export function backdropBand() {
  return { near: BACKDROP_Z_NEAR, far: BACKDROP_Z_FAR, shapes: BACKDROP_SHAPES.slice() };
}

/** Base spawn weight per kind (golden is the rarest, ~6-10 of 100). */
export const KIND_WEIGHTS = {
  diana: 20,
  botella: 28,
  barrica: 14,
  racimo: 30,
  dorado: 6,
};

export function targetPoints(kind) {
  return TARGETS[kind]?.points ?? 0;
}

/** World-space hit radius of a target kind. */
export function hitRadius(kind) {
  const def = TARGETS[kind];
  return HIT_RADIUS_BASE * (def ? def.hitRadiusScale : 1);
}

/** Lifetime in seconds for a freshly spawned target of `kind`. */
export function targetLifetime(kind, rng = Math.random) {
  const def = TARGETS[kind];
  if (!def) return 5;
  const spread = def.lifetimeSpread || 0;
  return def.lifetime + (rng() * 2 - 1) * spread;
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------
/** Streak multiplier: 1 + min(streakBefore, 8) * 0.25 (caps at x3). */
export function streakMultiplier(streakBefore) {
  const s = Math.max(0, streakBefore || 0);
  return 1 + Math.min(s, STREAK_CAP) * STREAK_STEP;
}

/** Points for an impact: round(base * multiplier * (perfect ? 1.5 : 1)). */
export function hitScore(kind, streakBefore = 0, perfect = false) {
  const base = targetPoints(kind);
  return Math.round(base * streakMultiplier(streakBefore) * (perfect ? PERFECT_MULTIPLIER : 1));
}

/** Consecutive hits grow the streak; a miss resets it to zero. */
export function nextStreak(streakBefore, hit) {
  const s = Math.max(0, streakBefore || 0);
  return hit ? s + 1 : 0;
}

/** Accuracy percentage: hits / shots, 100 before the first shot. */
export function accuracy(hits, shots) {
  const h = Math.max(0, Number(hits) || 0);
  const s = Number(shots) || 0;
  if (s <= 0) return 100;
  const pct = Math.round((h / s) * 100);
  return Math.max(0, Math.min(100, pct));
}

// ---------------------------------------------------------------------------
// Spawn pacing
// ---------------------------------------------------------------------------
/** Spawn interval decreases from 1.05 s (start) to 0.72 s (late round). */
export function spawnInterval(elapsed) {
  const t = Math.min(Math.max(0, Number(elapsed) || 0) / SPAWN_RAMP_SECONDS, 1);
  return SPAWN_INTERVAL_START + (SPAWN_INTERVAL_MIN - SPAWN_INTERVAL_START) * t;
}

/** Weight of a kind at `elapsed` seconds; golden is dropped when one is alive. */
export function targetWeight(kind, elapsed = 0, goldAlive = false) {
  if (kind === 'dorado') {
    if (goldAlive) return 0;
    const late = Math.min(Math.max(0, Number(elapsed) || 0) / ROUND_SECONDS, 1);
    // 6 -> 10, always below the next rarest kind (barrica: 14).
    return KIND_WEIGHTS.dorado + 4 * late;
  }
  return KIND_WEIGHTS[kind] ?? 0;
}

/** Weighted random kind pick. The golden target is rarer and capped at one. */
export function pickTargetKind(rng = Math.random, elapsed = 0, goldAlive = false) {
  let total = 0;
  for (let i = 0; i < TARGET_KINDS.length; i++) {
    total += targetWeight(TARGET_KINDS[i], elapsed, goldAlive);
  }
  if (!(total > 0)) return 'racimo';
  let r = rng() * total;
  for (let i = 0; i < TARGET_KINDS.length; i++) {
    const kind = TARGET_KINDS[i];
    r -= targetWeight(kind, elapsed, goldAlive);
    if (r < 0) return kind;
  }
  for (let i = TARGET_KINDS.length - 1; i >= 0; i--) {
    if (targetWeight(TARGET_KINDS[i], elapsed, goldAlive) > 0) return TARGET_KINDS[i];
  }
  return 'racimo';
}

// ---------------------------------------------------------------------------
// Target movement plans
// ---------------------------------------------------------------------------
export const MOVES = ['static', 'hSway', 'vSway', 'circle'];

function pickMove(rng, kind) {
  const r = rng();
  switch (kind) {
    case 'diana':
      return r < 0.45 ? 'static' : 'hSway';
    case 'botella':
      return r < 0.55 ? 'vSway' : 'hSway'; // slow vertical sway or slow drift
    case 'barrica':
      return 'hSway';
    case 'racimo':
      return r < 0.7 ? 'hSway' : 'circle'; // fast swing
    case 'dorado':
      return r < 0.5 ? 'circle' : 'hSway'; // fast wander
    default: {
      const idx = Math.floor(r * MOVES.length) % MOVES.length;
      return MOVES[idx];
    }
  }
}

function amplitudeRange(kind, move) {
  if (move === 'static') return [0, 0];
  switch (kind) {
    case 'diana':
      return [0.35, 0.6];
    case 'botella':
      return move === 'vSway' ? [0.3, 0.5] : [0.4, 0.7];
    case 'barrica':
      return [0.55, 0.8];
    case 'racimo':
      return move === 'circle' ? [0.6, 0.9] : [0.7, 1.0];
    case 'dorado':
      return [0.7, 1.0];
    default:
      return [0.4, 0.8];
  }
}

/**
 * Build a movement plan inside `bounds` (the visible playfield rectangle):
 * `{ x, y, z, move, phase, speed, amplitude }`. The whole trajectory
 * (base position ± amplitude) stays inside the playfield margins.
 */
export function createTargetPlan(rng = Math.random, bounds, kind = null) {
  const b = bounds || { left: -3.6, right: 3.6, bottom: -7.6, top: 5.4 };
  const minX = b.left + PLAN_MARGIN_X;
  const maxX = b.right - PLAN_MARGIN_X;
  const minY = b.bottom + PLAN_MARGIN_BOTTOM;
  const maxY = b.top - PLAN_MARGIN_TOP;
  const usableW = Math.max(0, maxX - minX);
  const usableH = Math.max(0, maxY - minY);

  const def = kind && TARGETS[kind] ? kind : null;
  const move = pickMove(rng, def);
  // Circle moves on both axes; all other moves need the same margin on the
  // axis they sway on. Applying it to both axes keeps every plan honest.
  const ampCap = Math.min(usableW, usableH) * 0.45;
  const range = amplitudeRange(def, move);
  let amplitude = Math.min(ampCap, range[0] + rng() * (range[1] - range[0]));
  if (!(amplitude > 1e-6)) amplitude = 0;

  const xSpan = Math.max(0, usableW - 2 * amplitude);
  const ySpan = Math.max(0, usableH - 2 * amplitude);
  const x = minX + amplitude + rng() * xSpan;
  const y = minY + amplitude + rng() * ySpan;
  const z = TARGET_Z_MIN + rng() * (TARGET_Z_MAX - TARGET_Z_MIN);

  const baseSpeed = def ? TARGETS[def].moveSpeed : 1.2;
  const speed = move === 'static' ? 0 : baseSpeed * (0.8 + rng() * 0.4);
  const phase = rng() * Math.PI * 2;

  return { x, y, z, move, phase, speed, amplitude };
}

/**
 * Position of a plan at `age` seconds. Writes into `out` (or a fresh object)
 * so the 3D loop can reuse a module-level scratch without allocating.
 */
export function sampleTargetPlan(plan, age, out = { x: 0, y: 0 }) {
  const a = plan.amplitude || 0;
  if (plan.move === 'static' || a <= 0) {
    out.x = plan.x;
    out.y = plan.y;
    return out;
  }
  const w = plan.speed * age + plan.phase;
  if (plan.move === 'hSway') {
    out.x = plan.x + Math.sin(w) * a;
    out.y = plan.y;
  } else if (plan.move === 'vSway') {
    out.x = plan.x;
    out.y = plan.y + Math.sin(w) * a;
  } else {
    // circle
    out.x = plan.x + Math.cos(w) * a;
    out.y = plan.y + Math.sin(w) * a;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Hit classification (pure, allocation-free)
// ---------------------------------------------------------------------------
/**
 * Classify a cork's offset from a target centre.
 * Returns MISS (0), HIT (1) or PERFECT (2).
 */
export function hitTest(kind, dx, dy, dz) {
  if (Math.abs(dz) > HIT_Z_WINDOW) return MISS;
  const r = hitRadius(kind);
  const d2 = dx * dx + dy * dy;
  const r2 = r * r;
  if (!(d2 <= r2)) return MISS;
  const perfectR = r * PERFECT_FACTOR;
  return d2 <= perfectR * perfectR ? PERFECT : HIT;
}

// ---------------------------------------------------------------------------
// Round clock
// ---------------------------------------------------------------------------
export function createRound(seconds = ROUND_SECONDS) {
  const timeMax = seconds > 0 ? seconds : ROUND_SECONDS;
  return {
    timeMax,
    elapsed: 0,
    remaining: timeMax,
    ended: false,
  };
}

/** Advance the round clock by `dt` seconds. Ends the round at timeMax. */
export function tickRound(state, dt) {
  if (!state || state.ended) return state;
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  state.elapsed += step;
  if (state.elapsed >= state.timeMax) {
    state.elapsed = state.timeMax;
    state.remaining = 0;
    state.ended = true;
  } else {
    state.remaining = state.timeMax - state.elapsed;
  }
  return state;
}
