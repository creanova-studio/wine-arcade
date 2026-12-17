import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../../core/utils.js';
import {
  LEVELS,
  KINDS,
  MISMATCH_DELAY,
  MISMATCH_PENALTY,
  PERFECT_BONUS,
  FLIP_SPEED,
  pairPoints,
  speedBonus,
  perfectBonus,
  finalBonus,
  hudStatus,
  createDeck,
  gridLayout,
  flipTransform,
} from './logic.js';

const BOUNDS_9_16 = {
  left: -3.49,
  right: 3.49,
  bottom: -6.21,
  top: 6.21,
  width: 6.99,
  height: 12.42,
  cx: 0,
  cy: 0,
};

test('LEVELS match the four S6.3 difficulties (6/8/10/12 pairs)', () => {
  assert.equal(LEVELS.length, 4);
  assert.deepEqual(
    LEVELS.map((l) => l.id),
    ['facil', 'medio', 'dificil', 'experto'],
  );
  assert.deepEqual(
    LEVELS.map((l) => l.name),
    ['Fácil', 'Medio', 'Difícil', 'Experto'],
  );
  assert.deepEqual(
    LEVELS.map((l) => l.pairs),
    [6, 8, 10, 12],
  );
  assert.deepEqual(
    LEVELS.map((l) => [l.cols, l.rows]),
    [
      [3, 4],
      [4, 4],
      [4, 5],
      [4, 6],
    ],
  );
  for (const level of LEVELS) {
    assert.equal(level.cols * level.rows, 2 * level.pairs, `${level.id} grid fits 2*pairs cards`);
  }
});

test('KINDS holds the 16 brand kinds exactly once', () => {
  assert.equal(KINDS.length, 16);
  assert.equal(new Set(KINDS).size, 16);
  assert.deepEqual(KINDS, [
    'bottle-tinto',
    'bottle-blanco',
    'glass-tinto',
    'glass-blanco',
    'grapes-tintas',
    'grapes-malbec',
    'grapes-blancas',
    'grapes-torrontes',
    'barrel',
    'cork',
    'label',
    'aroma',
    'queso',
    'chocolate',
    'fiambre',
    'tabla',
  ]);
});

test('createDeck deals 2*pairs cards, every selected kind exactly twice', () => {
  LEVELS.forEach((level, i) => {
    const deck = createDeck(level, mulberry32(1000 + i * 7));
    assert.equal(deck.length, 2 * level.pairs, `${level.id} deck size`);

    const counts = new Map();
    for (const kind of deck) {
      assert.ok(KINDS.includes(kind), `${kind} is a brand kind`);
      counts.set(kind, (counts.get(kind) || 0) + 1);
    }
    assert.equal(counts.size, level.pairs, `${level.id} distinct kinds`);
    for (const [kind, n] of counts) {
      assert.equal(n, 2, `${kind} appears exactly twice`);
    }
  });
});

test('createDeck is deterministic for a given rng seed', () => {
  for (const level of LEVELS) {
    const a = createDeck(level, mulberry32(4242));
    const b = createDeck(level, mulberry32(4242));
    assert.deepEqual(a, b, `${level.id} same seed, same deck`);
  }
  const x = createDeck(LEVELS[3], mulberry32(1));
  const y = createDeck(LEVELS[3], mulberry32(2));
  assert.notDeepEqual(x, y, 'different seeds deal different decks');

  // positions are shuffled: the twin of a card is not packed next to it
  const deck = createDeck(LEVELS[2], mulberry32(99));
  let adjacentPairs = 0;
  for (let i = 0; i + 1 < deck.length; i++) {
    if (deck[i] === deck[i + 1]) adjacentPairs += 1;
  }
  assert.ok(adjacentPairs <= 2, `deck order is shuffled (adjacent duplicates: ${adjacentPairs})`);
});

test('pairPoints is 100 + levelIndex * 25', () => {
  assert.equal(pairPoints(0), 100);
  assert.equal(pairPoints(1), 125);
  assert.equal(pairPoints(2), 150);
  assert.equal(pairPoints(3), 175);
  assert.deepEqual(
    LEVELS.map((_, i) => pairPoints(i)),
    [100, 125, 150, 175],
  );
});

test('speedBonus follows max(0, round((pairs * 9 - elapsed) * 8))', () => {
  // 6 pairs -> pairs * 9 = 54
  assert.equal(speedBonus(54, 6), 0);
  assert.equal(speedBonus(50, 6), 32);
  assert.equal(speedBonus(44, 6), 80);
  assert.equal(speedBonus(43.5, 6), 84);
  assert.equal(speedBonus(30, 6), 192);
  assert.equal(speedBonus(0, 6), 432);
  assert.equal(speedBonus(80, 6), 0, 'never negative');
  // rounding to the nearest integer
  assert.equal(speedBonus(44.06, 6), 80); // 9.94 * 8 = 79.52
  assert.equal(speedBonus(44.07, 6), 79); // 9.93 * 8 = 79.44
  // 8 pairs -> 72
  assert.equal(speedBonus(72, 8), 0);
  assert.equal(speedBonus(62, 8), 80);
  assert.equal(speedBonus(0, 8), 576);
  assert.equal(speedBonus(90, 8), 0);
  // 10 pairs -> 90, 12 pairs -> 108
  assert.equal(speedBonus(90, 10), 0);
  assert.equal(speedBonus(80, 10), 80);
  assert.equal(speedBonus(108, 12), 0);
  assert.equal(speedBonus(98, 12), 80);
  assert.equal(speedBonus(0, 12), 864);
});

test('perfectBonus is 200 only with zero errors', () => {
  assert.equal(PERFECT_BONUS, 200);
  assert.equal(perfectBonus(0), 200);
  assert.equal(perfectBonus(1), 0);
  assert.equal(perfectBonus(5), 0);
});

test('finalBonus sums the speed bonus and the perfect bonus', () => {
  assert.equal(finalBonus({ elapsed: 44, pairs: 6, errors: 0 }), 80 + 200);
  assert.equal(finalBonus({ elapsed: 44, pairs: 6, errors: 2 }), 80);
  assert.equal(finalBonus({ elapsed: 120, pairs: 6, errors: 0 }), 200);
  assert.equal(finalBonus({ elapsed: 120, pairs: 6, errors: 3 }), 0);
  assert.equal(finalBonus({ elapsed: 0, pairs: 12, errors: 0 }), 864 + 200);
  assert.equal(finalBonus({ elapsed: 30, pairs: 6, errors: 1 }), 192);
});

test('flipTransform drives rotation, lift and scale pulse', () => {
  const down = flipTransform(1);
  assert.equal(down.rotY, Math.PI);
  assert.ok(Math.abs(down.lift) < 1e-12);
  assert.ok(Math.abs(down.scale - 1) < 1e-12);

  const up = flipTransform(0);
  assert.equal(up.rotY, 0);
  assert.ok(Math.abs(up.lift) < 1e-12);
  assert.ok(Math.abs(up.scale - 1) < 1e-12);

  const mid = flipTransform(0.5);
  assert.equal(mid.rotY, Math.PI * 0.5);
  assert.ok(Math.abs(mid.lift - 0.35) < 1e-12, 'peak lift mid flip');
  assert.ok(Math.abs(mid.scale - 1.05) < 1e-12, 'peak scale pulse mid flip');

  assert.equal(FLIP_SPEED, 4.5);
});

test('mismatch constants match the brief', () => {
  assert.equal(MISMATCH_DELAY, 0.85);
  assert.equal(MISMATCH_PENALTY, 10);
});

test('hudStatus reports pairs found and errors', () => {
  assert.equal(hudStatus(0, 6, 0), 'Parejas 0/6 · Errores 0');
  assert.equal(hudStatus(3, 8, 2), 'Parejas 3/8 · Errores 2');
  assert.equal(hudStatus(12, 12, 0), 'Parejas 12/12 · Errores 0');
});

test('gridLayout fits every level inside the 9:16 bounds without overlap', () => {
  const opts = { topInset: 2.0, bottomInset: 1.2, sideInset: 0.5, gap: 0.22 };
  assert.equal(BOUNDS_9_16.width, 6.99);
  assert.equal(BOUNDS_9_16.height, 12.42);

  for (const level of LEVELS) {
    const layout = gridLayout(BOUNDS_9_16, level.cols, level.rows, opts);
    assert.equal(layout.positions.length, level.cols * level.rows, `${level.id} card count`);
    assert.ok(layout.cardSize > 0.5, `${level.id} cards stay tappable (${layout.cardSize})`);

    const half = layout.cardSize / 2;
    for (const pos of layout.positions) {
      assert.ok(pos.x - half >= BOUNDS_9_16.left + opts.sideInset - 1e-9, `${level.id} inside side inset`);
      assert.ok(pos.x + half <= BOUNDS_9_16.right - opts.sideInset + 1e-9, `${level.id} inside side inset`);
      assert.ok(pos.y - half >= BOUNDS_9_16.bottom + opts.bottomInset - 1e-9, `${level.id} above bottom inset`);
      assert.ok(pos.y + half <= BOUNDS_9_16.top - opts.topInset + 1e-9, `${level.id} below top inset`);
      assert.ok(pos.x - half >= BOUNDS_9_16.left, `${level.id} inside bounds left`);
      assert.ok(pos.x + half <= BOUNDS_9_16.right, `${level.id} inside bounds right`);
      assert.ok(pos.y - half >= BOUNDS_9_16.bottom, `${level.id} inside bounds bottom`);
      assert.ok(pos.y + half <= BOUNDS_9_16.top, `${level.id} inside bounds top`);
    }

    assert.equal(
      new Set(layout.positions.map((p) => `${p.x.toFixed(4)}:${p.y.toFixed(4)}`)).size,
      layout.positions.length,
      `${level.id} positions are unique`,
    );
    for (let i = 0; i < layout.positions.length; i++) {
      for (let j = i + 1; j < layout.positions.length; j++) {
        const a = layout.positions[i];
        const b = layout.positions[j];
        const separateX = Math.abs(a.x - b.x) >= layout.cardSize + opts.gap - 1e-9;
        const separateY = Math.abs(a.y - b.y) >= layout.cardSize + opts.gap - 1e-9;
        assert.ok(separateX || separateY, `${level.id} cards ${i} and ${j} do not overlap`);
      }
    }

    assert.ok(layout.width <= BOUNDS_9_16.width, `${level.id} width inside bounds`);
    assert.ok(layout.height <= BOUNDS_9_16.height, `${level.id} height inside bounds`);
    assert.ok(layout.width > 0 && layout.height > 0);
    assert.ok(Math.abs(layout.width - (level.cols * layout.cardSize + (level.cols - 1) * opts.gap)) < 1e-9);
    assert.ok(Math.abs(layout.height - (level.rows * layout.cardSize + (level.rows - 1) * opts.gap)) < 1e-9);
  }
});

test('gridLayout uses the documented defaults and stays centred', () => {
  const level = LEVELS[1];
  const withDefaults = gridLayout(BOUNDS_9_16, level.cols, level.rows);
  const explicit = gridLayout(BOUNDS_9_16, level.cols, level.rows, {
    topInset: 2.0,
    bottomInset: 1.2,
    sideInset: 0.5,
    gap: 0.22,
  });
  assert.deepEqual(withDefaults, explicit);

  const xs = explicit.positions.map((p) => p.x);
  const ys = explicit.positions.map((p) => p.y);
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
  assert.ok(Math.abs(midX - BOUNDS_9_16.cx) < 1e-9, 'horizontally centred');
  const areaCenterY = (BOUNDS_9_16.top - 2.0 + BOUNDS_9_16.bottom + 1.2) / 2;
  assert.ok(Math.abs(midY - areaCenterY) < 1e-9, 'vertically centred inside the playfield');
});
