/**
 * Sommelier Challenge — Memoria del Vino: pure rules.
 * Self-contained (no Three.js, no DOM, no imports) so it can be unit-tested in Node.
 *
 * S6.3 levels: Fácil 6 parejas, Medio 8, Difícil 10, Experto 12.
 * Scoring: pairPoints(levelIndex) = 100 + levelIndex * 25, mismatch -10,
 * final bonus = speed + (200 if no errors).
 */

export const LEVELS = Object.freeze([
  Object.freeze({ id: 'facil', name: 'Fácil', pairs: 6, cols: 3, rows: 4 }),
  Object.freeze({ id: 'medio', name: 'Medio', pairs: 8, cols: 4, rows: 4 }),
  Object.freeze({ id: 'dificil', name: 'Difícil', pairs: 10, cols: 4, rows: 5 }),
  Object.freeze({ id: 'experto', name: 'Experto', pairs: 12, cols: 4, rows: 6 }),
]);

/** The 16 Vino a Rodríguez kinds (kept local so this file stays import-free). */
export const KINDS = Object.freeze([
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

/** Flip animation tuning: rotation.y 0..PI, lift and scale pulse peak mid-flip. */
export const FLIP_SPEED = 4.5;
export const FLIP_LIFT = 0.35;
export const FLIP_SCALE_PULSE = 0.05;

/** Mismatch feedback: cards flip back after 0.85 s and cost 10 points. */
export const MISMATCH_DELAY = 0.85;
export const MISMATCH_PENALTY = 10;

/** Completion bonus: speed = max(0, round((pairs * 9 - elapsed) * 8)), perfect +200. */
export const SECONDS_PER_PAIR = 9;
export const SPEED_FACTOR = 8;
export const PERFECT_BONUS = 200;

/** Default grid insets (world units) between the HUD safe area and the card grid. */
export const GRID_INSETS = Object.freeze({ topInset: 2.0, bottomInset: 1.2, sideInset: 0.5, gap: 0.22 });

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Fisher–Yates shuffle on a copy, deterministic for a seeded rng. */
export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

/**
 * Deal a level deck: `level.pairs` distinct kinds (shuffled with rng), each
 * exactly twice, then positions shuffled with rng. Returns 2 * pairs kinds.
 */
export function createDeck(level, rng = Math.random) {
  const pairs = Math.max(1, Math.min(KINDS.length, Math.floor(level?.pairs ?? 0)));
  const chosen = shuffle(KINDS, rng).slice(0, pairs);
  const deck = [];
  for (const kind of chosen) {
    deck.push(kind, kind);
  }
  return shuffle(deck, rng);
}

/** Points for a matched pair at the given level index. */
export function pairPoints(levelIndex) {
  const i = Number.isFinite(levelIndex) ? Math.max(0, Math.floor(levelIndex)) : 0;
  return 100 + i * 25;
}

/** Speed component of the completion bonus (never negative). */
export function speedBonus(elapsed, pairs) {
  const t = Number.isFinite(elapsed) ? elapsed : 0;
  const p = Number.isFinite(pairs) ? pairs : 0;
  return Math.max(0, Math.round((p * SECONDS_PER_PAIR - t) * SPEED_FACTOR));
}

/** Perfect-run bonus: 200 only when the level was cleared without errors. */
export function perfectBonus(errors) {
  return errors === 0 ? PERFECT_BONUS : 0;
}

/** Total completion bonus = speed + perfect. */
export function finalBonus({ elapsed = 0, pairs = 0, errors = 0 } = {}) {
  return speedBonus(elapsed, pairs) + perfectBonus(errors);
}

/** Right-side HUD indicator text. */
export function hudStatus(pairsFound, pairs, errors) {
  const found = Number.isFinite(pairsFound) ? pairsFound : 0;
  const total = Number.isFinite(pairs) ? pairs : 0;
  const errs = Number.isFinite(errors) ? errors : 0;
  return `Parejas ${found}/${total} · Errores ${errs}`;
}

/**
 * Card flip transform for progress `flip` (1 = face down, 0 = face up):
 * rotation.y = flip * PI, lift = sin(flip * PI) * 0.35,
 * scale = 1 + 0.05 * sin(flip * PI). Pass `out` to avoid per-frame allocation.
 */
export function flipTransform(flip, out = { rotY: 0, lift: 0, scale: 1 }) {
  const f = clamp01(flip);
  const wave = Math.sin(f * Math.PI);
  out.rotY = f * Math.PI;
  out.lift = wave * FLIP_LIFT;
  out.scale = 1 + wave * FLIP_SCALE_PULSE;
  return out;
}

/**
 * Square card grid inside `bounds` (world units at the card plane):
 * `{ cardSize, positions: [{x, y}], width, height }`. Rows run top to bottom,
 * columns left to right, the block is centred horizontally on cx and vertically
 * inside the area left between topInset and bottomInset.
 */
export function gridLayout(bounds, cols, rows, options = {}) {
  const { topInset, bottomInset, sideInset, gap } = { ...GRID_INSETS, ...options };
  const c = Math.max(1, Math.floor(cols || 1));
  const r = Math.max(1, Math.floor(rows || 1));
  const g = Math.max(0, Number.isFinite(gap) ? gap : 0);
  const left = Number.isFinite(bounds?.left) ? bounds.left : -3.49;
  const right = Number.isFinite(bounds?.right) ? bounds.right : 3.49;
  const bottom = Number.isFinite(bounds?.bottom) ? bounds.bottom : -6.21;
  const top = Number.isFinite(bounds?.top) ? bounds.top : 6.21;
  const cx = Number.isFinite(bounds?.cx) ? bounds.cx : (left + right) / 2;
  const cy = Number.isFinite(bounds?.cy) ? bounds.cy : (top + bottom) / 2;

  const availW = Math.max(0.1, right - left - sideInset * 2);
  const availH = Math.max(0.1, top - bottom - topInset - bottomInset);
  const cellW = (availW - g * (c - 1)) / c;
  const cellH = (availH - g * (r - 1)) / r;
  const cardSize = Math.max(0.05, Math.min(cellW, cellH));

  const width = c * cardSize + g * (c - 1);
  const height = r * cardSize + g * (r - 1);

  // Centre of the playfield area: between the top and bottom insets.
  const areaTop = top - topInset;
  const areaBottom = bottom + bottomInset;
  const areaCy = (areaTop + areaBottom) / 2;
  const startX = cx - width / 2 + cardSize / 2;
  const startY = areaCy + height / 2 - cardSize / 2;

  const positions = [];
  for (let row = 0; row < r; row++) {
    for (let col = 0; col < c; col++) {
      positions.push({
        x: startX + col * (cardSize + g),
        y: startY - row * (cardSize + g),
      });
    }
  }

  return { cardSize, positions, width, height, cols: c, rows: r, cx, cy };
}
