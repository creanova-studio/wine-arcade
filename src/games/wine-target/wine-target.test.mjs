import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TARGETS,
  TARGET_KINDS,
  ROUND_SECONDS,
  HIT_RADIUS_BASE,
  HIT_Z_WINDOW,
  PERFECT_FACTOR,
  PLAYFIELD_Z,
  RETICLE_Z,
  TARGET_Z_MIN,
  TARGET_Z_MAX,
  TARGET_SHAPES,
  BACKDROP_SHAPES,
  backdropBand,
  targetMount,
  SPAWN_INTERVAL_START,
  SPAWN_INTERVAL_MIN,
  MISS,
  HIT,
  PERFECT,
  accuracy,
  createRound,
  createTargetPlan,
  hitRadius,
  hitScore,
  hitTest,
  nextStreak,
  pickTargetKind,
  sampleTargetPlan,
  spawnInterval,
  streakMultiplier,
  targetLifetime,
  targetPoints,
  tickRound,
} from './logic.js';

// Deterministic PRNG (mulberry32) so the spawn/plan assertions are stable.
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

const BOUNDS = { left: -3.84, right: 3.84, bottom: -8.03, top: 5.6, width: 7.68, height: 13.63, cx: 0, cy: -1.2 };
const WIDE_BOUNDS = { left: -9, right: 9, bottom: -12, top: 12, width: 18, height: 24, cx: 0, cy: 0 };
const NARROW_BOUNDS = { left: -2.6, right: 2.6, bottom: -6, top: 4, width: 5.2, height: 10, cx: 0, cy: -1 };

// ---------------------------------------------------------------------------
// Target table
// ---------------------------------------------------------------------------
test('TARGETS defines the five Wine Target kinds with their point values', () => {
  assert.deepEqual(TARGET_KINDS.slice().sort(), ['barrica', 'botella', 'diana', 'dorado', 'racimo']);
  assert.equal(TARGET_KINDS.length, 5);
  assert.equal(TARGETS.diana.points, 20);
  assert.equal(TARGETS.botella.points, 15);
  assert.equal(TARGETS.barrica.points, 25);
  assert.equal(TARGETS.racimo.points, 10);
  assert.equal(TARGETS.dorado.points, 50);
  assert.equal(targetPoints('diana'), 20);
  assert.equal(targetPoints('botella'), 15);
  assert.equal(targetPoints('barrica'), 25);
  assert.equal(targetPoints('racimo'), 10);
  assert.equal(targetPoints('dorado'), 50);
});

test('TARGETS carries hit radius scale, lifetime and move speed for every kind', () => {
  assert.equal(TARGETS.diana.hitRadiusScale, 0.62);
  assert.equal(TARGETS.botella.hitRadiusScale, 0.58);
  assert.equal(TARGETS.barrica.hitRadiusScale, 0.5);
  assert.equal(TARGETS.racimo.hitRadiusScale, 0.8);
  assert.equal(TARGETS.dorado.hitRadiusScale, 0.55);
  for (const kind of TARGET_KINDS) {
    const def = TARGETS[kind];
    assert.ok(def.lifetime > 0, `${kind} lifetime`);
    assert.ok(def.moveSpeed > 0, `${kind} moveSpeed`);
    assert.equal(hitRadius(kind), HIT_RADIUS_BASE * def.hitRadiusScale);
  }
});

test('target lifetimes stay in the 5-7 s band (2.8 s for the golden target)', () => {
  const rng = mulberry32(7);
  for (let i = 0; i < 400; i++) {
    assert.ok(targetLifetime('diana', rng) >= 5 && targetLifetime('diana', rng) <= 7);
    assert.ok(targetLifetime('botella', rng) >= 5 && targetLifetime('botella', rng) <= 7);
    assert.ok(targetLifetime('barrica', rng) >= 5 && targetLifetime('barrica', rng) <= 7);
    assert.ok(targetLifetime('racimo', rng) >= 4.8 && targetLifetime('racimo', rng) <= 7);
    const gold = targetLifetime('dorado', rng);
    assert.ok(gold >= 2.4 && gold <= 3.2, `gold lifetime ${gold}`);
  }
});

// ---------------------------------------------------------------------------
// Streaks, multipliers and scoring
// ---------------------------------------------------------------------------
test('streakMultiplier: 0 -> 1, 4 -> 2.0, 8+ -> 3.0', () => {
  assert.equal(streakMultiplier(0), 1);
  assert.equal(streakMultiplier(1), 1.25);
  assert.equal(streakMultiplier(2), 1.5);
  assert.equal(streakMultiplier(3), 1.75);
  assert.equal(streakMultiplier(4), 2);
  assert.equal(streakMultiplier(6), 2.5);
  assert.equal(streakMultiplier(8), 3);
  assert.equal(streakMultiplier(9), 3);
  assert.equal(streakMultiplier(20), 3);
  assert.equal(streakMultiplier(100), 3);
});

test('hitScore matches the exact table for all five kinds (normal and perfect)', () => {
  const cases = [
    // [kind, streakBefore, expectedNormal, expectedPerfect]
    ['diana', 0, 20, 30],
    ['diana', 4, 40, 60],
    ['diana', 8, 60, 90],
    ['botella', 0, 15, 23],
    ['botella', 4, 30, 45],
    ['botella', 8, 45, 68],
    ['barrica', 0, 25, 38],
    ['barrica', 4, 50, 75],
    ['barrica', 8, 75, 113],
    ['racimo', 0, 10, 15],
    ['racimo', 4, 20, 30],
    ['racimo', 8, 30, 45],
    ['dorado', 0, 50, 75],
    ['dorado', 4, 100, 150],
    ['dorado', 8, 150, 225],
  ];
  for (const [kind, streakBefore, normal, perfect] of cases) {
    assert.equal(hitScore(kind, streakBefore, false), normal, `${kind} streak ${streakBefore} normal`);
    assert.equal(hitScore(kind, streakBefore, true), perfect, `${kind} streak ${streakBefore} perfect`);
  }
  // Streaks beyond the cap keep the x3 multiplier.
  assert.equal(hitScore('dorado', 12, false), 150);
  assert.equal(hitScore('diana', 12, true), 90);
});

test('nextStreak increments on hits and a miss resets the streak to 0', () => {
  assert.equal(nextStreak(0, true), 1);
  assert.equal(nextStreak(4, true), 5);
  assert.equal(nextStreak(5, false), 0);
  assert.equal(nextStreak(0, false), 0);
  assert.equal(nextStreak(9, false), 0);
});

// ---------------------------------------------------------------------------
// Accuracy
// ---------------------------------------------------------------------------
test('accuracy: 0/0 is 100%, 1/2 is 50%', () => {
  assert.equal(accuracy(0, 0), 100);
  assert.equal(accuracy(1, 2), 50);
  assert.equal(accuracy(3, 3), 100);
  assert.equal(accuracy(0, 4), 0);
  assert.equal(accuracy(1, 3), 33);
  assert.equal(accuracy(2, 3), 67);
  assert.equal(accuracy(5, 0), 100);
  assert.equal(accuracy(7, 5), 100);
  assert.equal(accuracy(-1, 2), 0);
});

// ---------------------------------------------------------------------------
// Spawn pacing and kind selection
// ---------------------------------------------------------------------------
test('spawnInterval decreases from 1.05 s to 0.72 s over the round', () => {
  assert.equal(SPAWN_INTERVAL_START, 1.05);
  assert.equal(SPAWN_INTERVAL_MIN, 0.72);
  assert.equal(spawnInterval(0), 1.05);
  assert.ok(Math.abs(spawnInterval(ROUND_SECONDS) - 0.72) < 1e-9);
  assert.equal(spawnInterval(90), 0.72);
  assert.equal(spawnInterval(-5), 1.05);
  let prev = spawnInterval(0);
  for (let t = 1; t <= ROUND_SECONDS; t++) {
    const cur = spawnInterval(t);
    assert.ok(cur <= prev, `spawnInterval must not increase at t=${t}`);
    assert.ok(cur >= 0.72 && cur <= 1.05, `spawnInterval out of range at t=${t}`);
    prev = cur;
  }
});

test('golden target is rarer than every other kind', () => {
  const rng = mulberry32(12345);
  const counts = { diana: 0, botella: 0, barrica: 0, racimo: 0, dorado: 0 };
  const draws = 6000;
  for (let i = 0; i < draws; i++) {
    const kind = pickTargetKind(rng, (i / draws) * ROUND_SECONDS, false);
    counts[kind] += 1;
  }
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), draws);
  for (const kind of TARGET_KINDS) assert.ok(counts[kind] > 0, `${kind} must be reachable`);
  for (const kind of ['diana', 'botella', 'barrica', 'racimo']) {
    assert.ok(counts.dorado < counts[kind], `dorado (${counts.dorado}) should be rarer than ${kind} (${counts[kind]})`);
  }
});

test('at most one golden target can be alive at a time', () => {
  const rng = mulberry32(999);
  for (let i = 0; i < 3000; i++) {
    const kind = pickTargetKind(rng, 30, true);
    assert.notEqual(kind, 'dorado');
  }
  // With no golden alive the golden target is still selectable.
  let seenGold = false;
  for (let i = 0; i < 500; i++) {
    if (pickTargetKind(rng, 30, false) === 'dorado') seenGold = true;
  }
  assert.ok(seenGold, 'dorado should be picked when none is alive');
});

// ---------------------------------------------------------------------------
// Round timer
// ---------------------------------------------------------------------------
test('the round ends exactly at 60 seconds', () => {
  const round = createRound();
  assert.equal(ROUND_SECONDS, 60);
  assert.equal(round.remaining, 60);
  assert.equal(round.elapsed, 0);
  assert.equal(round.ended, false);

  tickRound(round, 30);
  assert.equal(round.ended, false);
  assert.equal(round.remaining, 30);

  tickRound(round, 29.5);
  assert.equal(round.ended, false);
  assert.ok(Math.abs(round.remaining - 0.5) < 1e-9);
  assert.ok(Math.abs(round.elapsed - 59.5) < 1e-9);

  tickRound(round, 0.4);
  assert.equal(round.ended, false);

  tickRound(round, 0.2);
  assert.equal(round.ended, true);
  assert.equal(round.remaining, 0);
  assert.equal(round.elapsed, 60);

  // Extra ticks never push it past the cap.
  tickRound(round, 5);
  assert.equal(round.ended, true);
  assert.equal(round.remaining, 0);
  assert.equal(round.elapsed, 60);
});

// ---------------------------------------------------------------------------
// Target plans
// ---------------------------------------------------------------------------
function assertPlanInside(plan, bounds, label) {
  const minX = bounds.left + 1.1;
  const maxX = bounds.right - 1.1;
  const minY = bounds.bottom + 4.0;
  const maxY = bounds.top - 2.2;
  assert.ok(plan.z <= 0 && plan.z >= -1.2, `${label}: z ${plan.z} outside [-1.2, 0]`);
  assert.ok(plan.amplitude >= 0, `${label}: amplitude must be >= 0`);
  assert.ok(plan.speed >= 0, `${label}: speed must be >= 0`);
  assert.ok(['static', 'hSway', 'vSway', 'circle'].includes(plan.move), `${label}: move ${plan.move}`);
  if (plan.move === 'static') assert.equal(plan.amplitude, 0, `${label}: static plan must not move`);
  const point = { x: 0, y: 0 };
  for (let i = 0; i <= 24; i++) {
    const age = (i / 24) * 8;
    sampleTargetPlan(plan, age, point);
    assert.ok(point.x >= minX - 1e-9 && point.x <= maxX + 1e-9, `${label}: x ${point.x} outside [${minX}, ${maxX}]`);
    assert.ok(point.y >= minY - 1e-9 && point.y <= maxY + 1e-9, `${label}: y ${point.y} outside [${minY}, ${maxY}]`);
  }
}

test('target plans stay inside the playfield bounds (base position and movement)', () => {
  const rng = mulberry32(4242);
  const boundSets = [BOUNDS, WIDE_BOUNDS, NARROW_BOUNDS];
  for (const bounds of boundSets) {
    for (let i = 0; i < 600; i++) {
      const kind = i % 2 === 0 ? null : TARGET_KINDS[i % TARGET_KINDS.length];
      const plan = createTargetPlan(rng, bounds, kind);
      assertPlanInside(plan, bounds, `kind=${kind}`);
    }
  }
});

test('every kind gets a movement plan that respects its own speed and amplitude', () => {
  const rng = mulberry32(2026);
  const seenMoves = new Set();
  for (const kind of TARGET_KINDS) {
    for (let i = 0; i < 200; i++) {
      const plan = createTargetPlan(rng, BOUNDS, kind);
      seenMoves.add(plan.move);
      assertPlanInside(plan, BOUNDS, kind);
      assert.ok(plan.speed <= TARGETS[kind].moveSpeed * 1.25, `${kind} speed ${plan.speed} too high`);
      assert.ok(plan.phase >= 0 && plan.phase <= Math.PI * 2 + 1e-9, `${kind} phase out of range`);
    }
  }
  for (const move of ['static', 'hSway', 'vSway', 'circle']) {
    assert.ok(seenMoves.has(move), `expected the ${move} movement to be generated`);
  }
});

test('sampleTargetPlan keeps the base position for static targets', () => {
  const plan = { x: 1.5, y: -2, z: -0.2, move: 'static', phase: 1, speed: 0, amplitude: 0 };
  const out = { x: 0, y: 0 };
  sampleTargetPlan(plan, 3.7, out);
  assert.equal(out.x, 1.5);
  assert.equal(out.y, -2);
});

// ---------------------------------------------------------------------------
// Hit classification
// ---------------------------------------------------------------------------
test('hitTest uses the per-kind hit radius, the perfect core and the 0.75 z window', () => {
  assert.equal(HIT_Z_WINDOW, 0.75);
  assert.equal(PERFECT_FACTOR, 0.35);
  const r = hitRadius('diana'); // 0.8 * 0.62
  assert.ok(Math.abs(r - 0.496) < 1e-9);
  assert.equal(hitTest('diana', 0, 0, 0), PERFECT);
  assert.equal(hitTest('diana', r * 0.3, 0, 0), PERFECT);
  assert.equal(hitTest('diana', r * 0.5, 0, 0), HIT);
  assert.equal(hitTest('diana', r, 0, 0), HIT);
  assert.equal(hitTest('diana', r * 1.01, 0, 0), MISS);
  assert.equal(hitTest('diana', 0, 0, 0.75), PERFECT);
  assert.equal(hitTest('diana', 0, 0, 0.76), MISS);
  assert.equal(hitTest('diana', 0, 0, -0.8), MISS);
  // Bigger model radius -> bigger hit radius.
  assert.equal(hitTest('racimo', hitRadius('diana') * 1.1, 0, 0), HIT);
});

// ---------------------------------------------------------------------------
// Smallest spawn/limits sanity
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Stage composition (S4): one playfield plane, grounded mounts, receded backdrop
// ---------------------------------------------------------------------------
test('targets, aim and reticle share the z = 0 playfield plane (nothing hovers)', () => {
  assert.equal(PLAYFIELD_Z, 0);
  assert.equal(RETICLE_Z, PLAYFIELD_Z);
  assert.equal(TARGET_Z_MIN, 0);
  assert.equal(TARGET_Z_MAX, 0);
  const rng = mulberry32(31337);
  for (const bounds of [BOUNDS, WIDE_BOUNDS, NARROW_BOUNDS]) {
    for (const kind of [null, ...TARGET_KINDS]) {
      for (let i = 0; i < 40; i++) {
        const plan = createTargetPlan(rng, bounds, kind);
        assert.equal(plan.z, PLAYFIELD_Z, `kind=${kind} plan z must sit on the playfield plane`);
        const point = { x: 0, y: 0 };
        for (const age of [0, 0.7, 2.5, 5]) {
          sampleTargetPlan(plan, age, point);
          assert.equal(point.z ?? PLAYFIELD_Z, PLAYFIELD_Z);
        }
      }
    }
  }
});

test('every target kind has a grounded mount: backplate for flat discs, plinth for solids, value-scaled outline', () => {
  assert.equal(TARGET_SHAPES.diana, 'disc');
  assert.equal(TARGET_SHAPES.dorado, 'disc-gold');
  assert.equal(new Set(Object.values(TARGET_SHAPES)).size, TARGET_KINDS.length);
  for (const kind of TARGET_KINDS) {
    const mount = targetMount(kind);
    assert.equal(mount.planeZ, PLAYFIELD_Z);
    assert.equal(mount.shape, TARGET_SHAPES[kind]);
    assert.equal(mount.backing, kind === 'diana' || kind === 'dorado' ? 'backplate' : 'plinth');
    assert.equal(mount.bodyScale, TARGETS[kind].hitRadiusScale);
    assert.equal(mount.gold, kind === 'dorado');
    assert.ok(mount.backingRadius > hitRadius(kind), `${kind} backing must read past the hit disc`);
    assert.ok(mount.plaqueWidth > 0, `${kind} plaque width`);
    assert.ok(mount.shadowRadius > 0, `${kind} contact shadow`);
  }
  // Value hierarchy: higher points read bigger (10 < 15 < 20 < 25 < 50).
  const byValue = ['racimo', 'botella', 'diana', 'barrica', 'dorado'];
  for (let i = 1; i < byValue.length; i++) {
    const lo = targetMount(byValue[i - 1]);
    const hi = targetMount(byValue[i]);
    assert.ok(hi.backingRadius > lo.backingRadius, `${byValue[i]} backing bigger than ${byValue[i - 1]}`);
    assert.ok(hi.plaqueWidth > lo.plaqueWidth, `${byValue[i]} plaque bigger than ${byValue[i - 1]}`);
    assert.ok(hi.shadowRadius > lo.shadowRadius, `${byValue[i]} shadow bigger than ${byValue[i - 1]}`);
  }
});

test('backdrop decor stays in a receded depth band and never echoes a target silhouette', () => {
  const band = backdropBand();
  assert.ok(band.far < band.near, 'backdrop far plane must be behind its near plane');
  assert.ok(band.near <= PLAYFIELD_Z - 4, `backdrop near ${band.near} must sit >= 4 units behind the playfield`);
  assert.deepEqual(band.shapes.slice().sort(), BACKDROP_SHAPES.slice().sort());
  const targetShapes = new Set(Object.values(TARGET_SHAPES));
  for (const shape of BACKDROP_SHAPES) {
    assert.ok(!targetShapes.has(shape), `backdrop shape ${shape} echoes a target`);
  }
  for (const forbidden of ['bottle', 'barrel', 'cluster']) {
    assert.ok(!BACKDROP_SHAPES.includes(forbidden), `backdrop must not reuse the ${forbidden} silhouette`);
  }
});

test('golden spawn weight stays below every other kind even late in the round', () => {
  const rng = mulberry32(555);
  for (const t of [0, 15, 30, 45, 59]) {
    const counts = { dorado: 0 };
    for (const kind of ['diana', 'botella', 'barrica', 'racimo']) counts[kind] = 0;
    for (let i = 0; i < 2000; i++) counts[pickTargetKind(rng, t, false)] += 1;
    assert.ok(counts.dorado > 0, `dorado should appear at t=${t}`);
    for (const kind of ['diana', 'botella', 'barrica', 'racimo']) {
      assert.ok(counts.dorado < counts[kind], `t=${t}: dorado ${counts.dorado} vs ${kind} ${counts[kind]}`);
    }
  }
});
