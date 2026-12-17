import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../../core/utils.js';
import {
  ROUND_DURATION,
  LIVES,
  GRAVITY,
  CHAIN_WINDOW,
  BASE_POINTS,
  ALL_KINDS,
  DANGER_KINDS,
  SLICEABLE_KINDS,
  GOLD_KIND,
  MILESTONES,
  MAX_MULTIPLIER,
  createRound,
  registerSlice,
  registerDanger,
  tickRound,
  spawnTable,
  pickKind,
  isDangerous,
  chainMultiplier,
  milestoneBonus,
  clusterProbability,
} from './logic.js';

test('base points per kind (grapes 20, fruit 10, cork-gold 50, danger 0)', () => {
  assert.equal(BASE_POINTS['grapes-red'], 20);
  assert.equal(BASE_POINTS['grapes-white'], 20);
  assert.equal(BASE_POINTS.apple, 10);
  assert.equal(BASE_POINTS.pear, 10);
  assert.equal(BASE_POINTS.peach, 10);
  assert.equal(BASE_POINTS[GOLD_KIND], 50);
  assert.equal(BASE_POINTS['grapes-rotten'], 0);
  assert.equal(BASE_POINTS.barrel, 0);

  for (const kind of SLICEABLE_KINDS) {
    const state = createRound();
    const res = registerSlice(state, kind);
    assert.equal(res.points, BASE_POINTS[kind], `${kind} first slice pays base`);
    assert.equal(res.chain, 1);
    assert.equal(res.multiplier, 1);
    assert.equal(res.bonus, 0);
    assert.equal(res.event, 'slice');
    assert.equal(state.score, BASE_POINTS[kind]);
  }

  const goldState = createRound();
  const gold = registerSlice(goldState, GOLD_KIND);
  assert.equal(gold.points, 50);
  assert.equal(gold.event, 'gold');
  assert.equal(goldState.goldCorks, 1);
  assert.equal(goldState.score, 50);
});

test('danger kinds pay 0 and are classified correctly', () => {
  assert.equal(GRAVITY, -11.5);
  assert.equal(LIVES, 3);
  assert.equal(ROUND_DURATION, 60);
  assert.equal(ALL_KINDS.length, 8);
  for (const kind of DANGER_KINDS) {
    assert.equal(isDangerous(kind), true);
    assert.equal(BASE_POINTS[kind], 0);
    const state = createRound();
    const res = registerSlice(state, kind);
    assert.equal(res.points, 0);
    assert.equal(res.event, 'danger');
    assert.equal(state.score, 0);
  }
  for (const kind of SLICEABLE_KINDS) assert.equal(isDangerous(kind), false);
  assert.equal(isDangerous(GOLD_KIND), false);
});

test('both dangerous kinds lose one life and reset the chain', () => {
  assert.equal(CHAIN_WINDOW, 0.55);
  for (const kind of DANGER_KINDS) {
    const state = createRound();
    registerSlice(state, 'grapes-red');
    registerSlice(state, 'grapes-red');
    assert.equal(state.chain, 2);
    const before = state.score;
    const res = registerDanger(state);
    assert.equal(state.lives, 2);
    assert.equal(state.chain, 0);
    assert.equal(state.chainTimer, 0);
    assert.equal(state.score, before, 'danger never adds points');
    assert.equal(res.lives, 2);
    assert.equal(res.ended, false);
    // a slice after the danger starts a fresh chain at 1
    const next = registerSlice(state, 'grapes-white');
    assert.equal(next.chain, 1);
    assert.equal(next.points, 20);
    assert.equal(next.multiplier, 1);
  }
});

test('danger through registerSlice also loses a life and resets chain', () => {
  const state = createRound();
  registerSlice(state, 'grapes-red');
  const res = registerSlice(state, 'barrel');
  assert.equal(res.points, 0);
  assert.equal(res.event, 'danger');
  assert.equal(state.lives, 2);
  assert.equal(state.chain, 0);
});

test('round ends after 60 seconds', () => {
  const state = createRound();
  assert.equal(state.remaining, 60);
  assert.equal(state.lives, 3);
  for (let i = 0; i < 599; i++) {
    assert.equal(tickRound(state, 0.1), false);
  }
  assert.ok(Math.abs(state.remaining - 0.1) < 1e-6);
  assert.equal(tickRound(state, 0.1), true);
  assert.equal(state.ended, true);
  assert.equal(state.endReason, 'time');
  assert.equal(state.remaining, 0);
  assert.equal(state.elapsed, 60);
});

test('round ends when the third life is lost', () => {
  const state = createRound();
  assert.equal(registerDanger(state).ended, false);
  assert.equal(registerDanger(state).ended, false);
  const third = registerDanger(state);
  assert.equal(third.ended, true);
  assert.equal(third.lives, 0);
  assert.equal(state.lives, 0);
  assert.equal(state.ended, true);
  assert.equal(state.endReason, 'lives');
  // further damage never goes negative
  registerDanger(state);
  assert.equal(state.lives, 0);
});

test('chain multiplier formula and cap', () => {
  assert.equal(MAX_MULTIPLIER, 5);
  assert.equal(chainMultiplier(0), 1);
  assert.equal(chainMultiplier(1), 1);
  assert.equal(chainMultiplier(2), 1.5);
  assert.equal(chainMultiplier(3), 2);
  assert.equal(chainMultiplier(4), 2.5);
  assert.equal(chainMultiplier(5), 3);
  assert.equal(chainMultiplier(6), 3.5);
  assert.equal(chainMultiplier(7), 4);
  assert.equal(chainMultiplier(8), 4.5);
  assert.equal(chainMultiplier(9), 5);
  assert.equal(chainMultiplier(12), 5);
});

test('exact milestone bonuses at chains 3, 5 and 8', () => {
  assert.deepEqual(MILESTONES, { 3: 30, 5: 60, 8: 120 });
  for (let chain = 1; chain <= 12; chain++) {
    const expected = chain === 3 ? 30 : chain === 5 ? 60 : chain === 8 ? 120 : 0;
    assert.equal(milestoneBonus(chain), expected, `chain ${chain}`);
  }
});

test('one swipe through three objects chains 1, 2, 3 with milestone bonus', () => {
  const state = createRound();
  const r1 = registerSlice(state, 'grapes-red');
  const r2 = registerSlice(state, 'grapes-white');
  const r3 = registerSlice(state, 'apple');
  assert.deepEqual([r1.chain, r2.chain, r3.chain], [1, 2, 3]);
  assert.equal(r1.points, 20);
  assert.equal(r2.points, 30); // 20 * 1.5
  assert.equal(r3.points, 20); // 10 * 2
  assert.equal(r3.bonus, 30);
  assert.equal(r3.total, 50); // 20 + 30 bonus
  assert.equal(state.score, 20 + 30 + 20 + 30);
  assert.equal(state.bestChain, 3);
});

test('full chain progression matches formula and milestone totals', () => {
  const state = createRound();
  const expectedChains = [
    { chain: 1, mult: 1, points: 20, bonus: 0 },
    { chain: 2, mult: 1.5, points: 30, bonus: 0 },
    { chain: 3, mult: 2, points: 40, bonus: 30 },
    { chain: 4, mult: 2.5, points: 50, bonus: 0 },
    { chain: 5, mult: 3, points: 60, bonus: 60 },
    { chain: 6, mult: 3.5, points: 70, bonus: 0 },
    { chain: 7, mult: 4, points: 80, bonus: 0 },
    { chain: 8, mult: 4.5, points: 90, bonus: 120 },
    { chain: 9, mult: 5, points: 100, bonus: 0 },
    { chain: 10, mult: 5, points: 100, bonus: 0 },
  ];
  let total = 0;
  for (const exp of expectedChains) {
    const res = registerSlice(state, 'grapes-red');
    assert.equal(res.chain, exp.chain);
    assert.equal(res.multiplier, exp.mult);
    assert.equal(res.points, exp.points);
    assert.equal(res.bonus, exp.bonus);
    assert.equal(res.total, exp.points + exp.bonus);
    total += exp.points + exp.bonus;
    assert.equal(state.score, total);
  }
  assert.equal(state.bestChain, 10);
});

test('chain expires after a gap greater than 0.55 s', () => {
  const state = createRound();
  registerSlice(state, 'grapes-red');
  assert.equal(state.chain, 1);
  tickRound(state, 0.5);
  assert.equal(state.chain, 1, 'still inside the window');
  const res = registerSlice(state, 'grapes-red');
  assert.equal(res.chain, 2, 'slice inside window continues the chain');
  tickRound(state, 0.5);
  assert.equal(state.chain, 2);
  tickRound(state, 0.06);
  assert.equal(state.chain, 0, 'gap greater than 0.55 s expires the chain');
  assert.equal(state.chainTimer, 0);
  const fresh = registerSlice(state, 'grapes-red');
  assert.equal(fresh.chain, 1);
  assert.equal(fresh.points, 20);
});

test('spawn table ramps monotonically from 0 to 60 seconds', () => {
  const samples = [0, 10, 20, 30, 40, 50, 60].map((t) => spawnTable(t));
  assert.ok(Math.abs(samples[0].interval - 0.95) < 1e-6);
  assert.ok(Math.abs(samples[6].interval - 0.5) < 1e-6);
  assert.ok(Math.abs(samples[0].danger - 0.08) < 1e-6);
  assert.ok(Math.abs(samples[6].danger - 0.18) < 1e-6);
  for (let i = 1; i < samples.length; i++) {
    assert.ok(samples[i].interval < samples[i - 1].interval, 'interval strictly decreases');
    assert.ok(samples[i].danger > samples[i - 1].danger, 'danger strictly increases');
  }
  for (const table of samples) {
    assert.ok(table.gold >= 0.05 && table.gold <= 0.07, 'gold in 5..7%');
    assert.ok(table.waves >= 1 && table.waves <= 3);
    assert.equal(Number.isInteger(table.waves), true);
    assert.ok(table.gold < clusterProbability(table), 'gold rarer than clusters');
    assert.ok(table.danger + table.gold < 1);
  }
  assert.equal(samples[0].waves, 1);
  assert.equal(samples[6].waves, 3);
  for (let i = 1; i < samples.length; i++) {
    assert.ok(samples[i].waves >= samples[i - 1].waves, 'waves never drop');
  }
  // clamping outside the round boundaries
  assert.equal(spawnTable(-5).interval, spawnTable(0).interval);
  assert.equal(spawnTable(999).interval, spawnTable(60).interval);
});

test('all kinds are reachable and gold is rarer than clusters', () => {
  const counts = Object.fromEntries(ALL_KINDS.map((k) => [k, 0]));
  for (const elapsed of [0, 20, 40, 60]) {
    const table = spawnTable(elapsed);
    const rng = mulberry32(9876 + elapsed);
    for (let i = 0; i < 6000; i++) {
      const kind = pickKind(rng, table);
      assert.ok(kind in counts, `unexpected kind ${kind}`);
      counts[kind] += 1;
    }
  }
  for (const kind of ALL_KINDS) {
    assert.ok(counts[kind] > 0, `${kind} should be reachable`);
  }
  const clusters = counts['grapes-red'] + counts['grapes-white'];
  assert.ok(counts[GOLD_KIND] < clusters, 'gold rarer than clusters');
  for (const danger of DANGER_KINDS) {
    assert.ok(counts[danger] > 0);
  }
  assert.ok(counts['cork-gold'] > 0);
});

test('pickKind respects forced weights', () => {
  const rng = mulberry32(42);
  for (let i = 0; i < 200; i++) {
    assert.ok(DANGER_KINDS.includes(pickKind(rng, { danger: 1, gold: 0 })));
    assert.equal(pickKind(rng, { danger: 0, gold: 1 }), GOLD_KIND);
    assert.ok(SLICEABLE_KINDS.includes(pickKind(rng, { danger: 0, gold: 0 })));
  }
  const table = spawnTable(30);
  assert.ok(clusterProbability(table) > table.gold);
  assert.ok(clusterProbability(table) > 0 && clusterProbability(table) < 1);
});

test('distribution is deterministic with mulberry32', () => {
  const run = () => {
    const rng = mulberry32(2026);
    const out = [];
    for (let i = 0; i < 60; i++) {
      const table = spawnTable((i / 60) * 60);
      out.push(pickKind(rng, table));
    }
    return out;
  };
  const a = run();
  const b = run();
  assert.deepEqual(a, b);
  assert.equal(a.length, 60);
});

test('ended round ignores further slices and ticks', () => {
  const state = createRound();
  state.ended = true;
  state.endReason = 'time';
  const before = state.score;
  const res = registerSlice(state, 'cork-gold');
  assert.equal(res.points, 0);
  assert.equal(res.bonus, 0);
  assert.equal(state.score, before);
  assert.equal(state.goldCorks, 0);
  assert.equal(tickRound(state, 1), true);
  assert.equal(state.elapsed, 0);
});
