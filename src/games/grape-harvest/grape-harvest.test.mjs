import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROUND_SECONDS,
  POINTS,
  GOOD_POOL,
  BAD_POOL,
  ALL_KINDS,
  KIND_CONFIG,
  BASKET_SCALE,
  kindPoints,
  isBadKind,
  createRunState,
  applyCatch,
  spawnPlan,
  pickKind,
  kindScale,
  timeLeft,
  isRoundOver,
  hudExtra,
  resultRows,
  inBasketCatch,
} from './logic.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sequence(...values) {
  let i = 0;
  return () => values[i++ % values.length];
}

test('points table is exact (S4.3)', () => {
  assert.equal(POINTS['grapes-red'], 10);
  assert.equal(POINTS['grapes-white'], 10);
  assert.equal(POINTS.apple, 10);
  assert.equal(POINTS.pear, 10);
  assert.equal(POINTS.peach, 10);
  assert.equal(POINTS['grapes-special'], 25);
  assert.equal(POINTS['grapes-gold'], 50);
  assert.equal(POINTS['dry-leaf'], -15);
  assert.equal(POINTS.stone, -15);
  assert.equal(POINTS.rotten, -15);

  assert.deepEqual([...GOOD_POOL], [
    'grapes-red',
    'grapes-white',
    'apple',
    'pear',
    'peach',
    'grapes-special',
    'grapes-gold',
  ]);
  assert.deepEqual([...BAD_POOL], ['dry-leaf', 'stone', 'rotten']);
  assert.equal(ALL_KINDS.length, 10);
  for (const kind of ALL_KINDS) assert.ok(kind in POINTS, `missing points for ${kind}`);

  assert.equal(kindPoints('grapes-gold'), 50);
  assert.equal(kindPoints('stone'), -15);
  assert.equal(kindPoints('unknown-kind'), 0);

  assert.equal(isBadKind('dry-leaf'), true);
  assert.equal(isBadKind('stone'), true);
  assert.equal(isBadKind('rotten'), true);
  assert.equal(isBadKind('grapes-gold'), false);
  assert.equal(isBadKind('apple'), false);
  assert.equal(isBadKind('unknown-kind'), false);
});

test('applyCatch counts good/bad/gold/special and returns nominal points', () => {
  const state = createRunState();
  assert.deepEqual(state, { score: 0, good: 0, bad: 0, gold: 0, special: 0 });

  assert.equal(applyCatch(state, 'grapes-red'), 10);
  assert.equal(applyCatch(state, 'grapes-white'), 10);
  assert.equal(applyCatch(state, 'apple'), 10);
  assert.equal(applyCatch(state, 'pear'), 10);
  assert.equal(applyCatch(state, 'peach'), 10);
  assert.deepEqual(state, { score: 50, good: 5, bad: 0, gold: 0, special: 0 });

  assert.equal(applyCatch(state, 'grapes-special'), 25);
  assert.deepEqual(state, { score: 75, good: 6, bad: 0, gold: 0, special: 1 });

  assert.equal(applyCatch(state, 'grapes-gold'), 50);
  assert.deepEqual(state, { score: 125, good: 7, bad: 0, gold: 1, special: 1 });

  assert.equal(applyCatch(state, 'stone'), -15);
  assert.deepEqual(state, { score: 110, good: 7, bad: 1, gold: 1, special: 1 });

  assert.equal(applyCatch(state, 'dry-leaf'), -15);
  assert.equal(applyCatch(state, 'rotten'), -15);
  assert.deepEqual(state, { score: 80, good: 7, bad: 3, gold: 1, special: 1 });

  // Unknown kinds are ignored entirely.
  assert.equal(applyCatch(state, 'bottle-red'), 0);
  assert.deepEqual(state, { score: 80, good: 7, bad: 3, gold: 1, special: 1 });
});

test('score never goes negative after a penalty', () => {
  const state = createRunState();
  assert.equal(applyCatch(state, 'apple'), 10);
  assert.equal(applyCatch(state, 'stone'), -15);
  assert.equal(state.score, 0);
  assert.equal(state.bad, 1);

  assert.equal(applyCatch(state, 'rotten'), -15);
  assert.equal(state.score, 0);
  assert.equal(state.bad, 2);

  const empty = createRunState();
  assert.equal(applyCatch(empty, 'dry-leaf'), -15);
  assert.equal(empty.score, 0);

  // A catch after the floor still adds normally.
  assert.equal(applyCatch(state, 'grapes-gold'), 50);
  assert.equal(state.score, 50);
});

test('difficulty curves ramp monotonically from 0 s to 60 s', () => {
  const start = spawnPlan(0);
  assert.equal(start.interval, 0.9);
  assert.equal(start.badProb, 0.12);
  assert.equal(start.speed, 0);
  assert.equal(start.maxAlive, 6);

  const end = spawnPlan(ROUND_SECONDS);
  assert.ok(Math.abs(end.interval - 0.42) < 1e-9);
  assert.ok(Math.abs(end.badProb - 0.34) < 1e-9);
  assert.ok(Math.abs(end.speed - 3.5) < 1e-9);
  assert.equal(end.maxAlive, 14);

  // Clamped beyond the round length.
  assert.deepEqual(spawnPlan(ROUND_SECONDS * 3), end);
  assert.deepEqual(spawnPlan(-5), start);

  let prev = start;
  for (let s = 0.5; s <= ROUND_SECONDS; s += 0.5) {
    const plan = spawnPlan(s);
    assert.ok(plan.interval <= prev.interval, `interval must not grow at ${s}s`);
    assert.ok(plan.badProb >= prev.badProb, `badProb must not drop at ${s}s`);
    assert.ok(plan.speed >= prev.speed, `speed must not drop at ${s}s`);
    assert.ok(plan.maxAlive >= prev.maxAlive, `maxAlive must not drop at ${s}s`);
    assert.ok(plan.interval >= 0.42 && plan.interval <= 0.9);
    assert.ok(plan.badProb >= 0.12 && plan.badProb <= 0.34);
    assert.ok(plan.speed >= 0 && plan.speed <= 3.5);
    assert.ok(plan.maxAlive >= 6 && plan.maxAlive <= 14);
    prev = plan;
  }
  assert.equal(spawnPlan(30).interval, 0.66);
  assert.equal(spawnPlan(30).speed, 1.75);
});

test('pickKind with mulberry32 reaches every kind and stays inside its branch', () => {
  const rng = mulberry32(20261217);
  const plan = spawnPlan(ROUND_SECONDS);
  const seen = new Map();
  let badCount = 0;
  const N = 6000;
  for (let i = 0; i < N; i++) {
    const kind = pickKind(rng, plan);
    assert.ok(ALL_KINDS.includes(kind), `unexpected kind ${kind}`);
    seen.set(kind, (seen.get(kind) || 0) + 1);
    if (isBadKind(kind)) badCount += 1;
  }
  for (const kind of ALL_KINDS) assert.ok(seen.get(kind) > 0, `kind never picked: ${kind}`);

  // Every kind that was picked follows its pool.
  for (const kind of GOOD_POOL) assert.ok(kind in POINTS && !isBadKind(kind));
  for (const kind of BAD_POOL) assert.ok(isBadKind(kind));

  // Bad share approximates plan.badProb (0.34) with plenty of samples.
  const share = badCount / N;
  assert.ok(share > 0.28 && share < 0.4, `bad share ${share} out of range`);

  // Low badProb plan skews towards good objects.
  const lowRng = mulberry32(99);
  const lowPlan = spawnPlan(0);
  let lowBad = 0;
  for (let i = 0; i < 4000; i++) {
    if (isBadKind(pickKind(lowRng, lowPlan))) lowBad += 1;
  }
  const lowShare = lowBad / 4000;
  assert.ok(lowShare > 0.07 && lowShare < 0.18, `low bad share ${lowShare} out of range`);
});

test('pickKind respects pool ordering for a given rng value', () => {
  const plan = spawnPlan(0); // badProb 0.12

  // Bad branch: first rng draw < badProb selects from BAD_POOL in order.
  assert.equal(pickKind(sequence(0, 0), plan), 'dry-leaf');
  assert.equal(pickKind(sequence(0, 0.34), plan), 'stone');
  assert.equal(pickKind(sequence(0, 0.67), plan), 'rotten');
  assert.equal(pickKind(sequence(0, 0.999), plan), 'rotten');

  // Good branch: second draw selects from GOOD_POOL in order.
  assert.equal(pickKind(sequence(0.9, 0), plan), 'grapes-red');
  assert.equal(pickKind(sequence(0.9, 0.2), plan), 'grapes-white');
  assert.equal(pickKind(sequence(0.9, 0.5), plan), 'pear');
  assert.equal(pickKind(sequence(0.9, 0.7), plan), 'peach');
  assert.equal(pickKind(sequence(0.9, 0.8), plan), 'grapes-special');
  assert.equal(pickKind(sequence(0.9, 0.95), plan), 'grapes-gold');
  assert.equal(pickKind(sequence(0.9, 0.999), plan), 'grapes-gold');

  // A larger second draw never walks backwards in GOOD_POOL.
  let prevIdx = -1;
  for (let r = 0; r < 1; r += 0.01) {
    const idx = GOOD_POOL.indexOf(pickKind(sequence(0.9, r), plan));
    assert.ok(idx >= prevIdx, `good ordering regressed at r=${r.toFixed(2)}`);
    prevIdx = idx;
  }
  // A larger second draw never walks backwards in BAD_POOL.
  let prevBad = -1;
  for (let r = 0; r < 1; r += 0.01) {
    const idx = BAD_POOL.indexOf(pickKind(sequence(0, r), plan));
    assert.ok(idx >= prevBad, `bad ordering regressed at r=${r.toFixed(2)}`);
    prevBad = idx;
  }

  // Boundary at badProb is exclusive: rng === badProb goes to the good branch.
  const atBoundary = pickKind(sequence(plan.badProb, 0), plan);
  assert.ok(!isBadKind(atBoundary), 'rng === badProb must select a good kind');
});

test('kindScale stays inside the configured size ranges', () => {
  const rng = mulberry32(4242);
  for (const kind of ALL_KINDS) {
    const cfg = KIND_CONFIG[kind];
    assert.ok(cfg, `missing config for ${kind}`);
    const lo = cfg.scaleMin * 0.88;
    const hi = cfg.scaleMax * 1.12;
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < 200; i++) {
      const s = kindScale(rng, kind);
      assert.ok(s >= lo - 1e-9 && s <= hi + 1e-9, `${kind} scale ${s} outside [${lo}, ${hi}]`);
      min = Math.min(min, s);
      max = Math.max(max, s);
    }
    assert.ok(max > min, `${kind} scale should vary`);
  }
  assert.equal(KIND_CONFIG['grapes-gold'].scaleMin, 0.8);
  assert.equal(KIND_CONFIG['grapes-special'].scaleMin, 0.8);
  assert.equal(KIND_CONFIG.stone.scaleMin, 0.85);
  assert.equal(KIND_CONFIG['dry-leaf'].scaleMin, 0.7);
  assert.equal(KIND_CONFIG.rotten.scaleMin, 0.7);
  assert.ok(KIND_CONFIG.stone.density > KIND_CONFIG.apple.density, 'stone must be heavier than fruit');
  assert.equal(KIND_CONFIG.apple.restitution, 0.3);
  assert.equal(KIND_CONFIG.stone.restitution, 0.12);
});

test('round ends at 60 seconds', () => {
  assert.equal(ROUND_SECONDS, 60);
  assert.equal(timeLeft(0), 60);
  assert.equal(timeLeft(30), 30);
  assert.ok(Math.abs(timeLeft(59.5) - 0.5) < 1e-9);
  assert.equal(timeLeft(60), 0);
  assert.equal(timeLeft(75), 0);
  assert.equal(timeLeft(-3), 60);

  assert.equal(isRoundOver(0), false);
  assert.equal(isRoundOver(59.99), false);
  assert.equal(isRoundOver(60), true);
  assert.equal(isRoundOver(61), true);
});

test('HUD extra text and result rows follow the brief format', () => {
  const state = createRunState();
  assert.equal(hudExtra(state), 'Aciertos: 0 · Errores: 0');
  applyCatch(state, 'apple');
  applyCatch(state, 'peach');
  applyCatch(state, 'grapes-gold');
  applyCatch(state, 'stone');
  assert.equal(hudExtra(state), 'Aciertos: 3 · Errores: 1');

  const rows = resultRows(state);
  assert.deepEqual(rows, [
    ['Aciertos', 3],
    ['Errores', 1],
    ['Dorados', 1],
    ['Especiales', 0],
  ]);
});

test('inBasketCatch matches the brief collection box around the basket', () => {
  const s = BASKET_SCALE;
  assert.equal(s, 0.85);
  const bx = 1.2;
  const by = -4.6;
  const halfW = 0.76 * s;
  const top = by + 0.42 * s;
  const bottom = by - 0.5 * s;

  assert.equal(inBasketCatch(bx, by, bx, by), true);
  assert.equal(inBasketCatch(bx + halfW - 0.001, by, bx, by), true);
  assert.equal(inBasketCatch(bx - halfW + 0.001, by, bx, by), true);
  assert.equal(inBasketCatch(bx + halfW, by, bx, by), false);
  assert.equal(inBasketCatch(bx - halfW, by, bx, by), false);
  assert.equal(inBasketCatch(bx, top - 0.001, bx, by), true);
  assert.equal(inBasketCatch(bx, top, bx, by), false);
  assert.equal(inBasketCatch(bx, bottom + 0.001, bx, by), true);
  assert.equal(inBasketCatch(bx, bottom, bx, by), false);
  assert.equal(inBasketCatch(bx, by + 2, bx, by), false);
  assert.equal(inBasketCatch(bx, by - 2, bx, by), false);
  assert.equal(inBasketCatch(bx - 0.3, by, bx, by), true);
  assert.equal(inBasketCatch(0, by, bx, by), false);
  assert.equal(inBasketCatch(bx + 5, by, bx, by), false);
});
