import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMenuLayout,
  computeHeroLayout,
  hitTestStation,
  parallaxOffset,
  attractCameraTarget,
  attractSequence,
  wrapCountLines,
  nextMenuView,
  backdropCoverScale,
  MENU_MAX_STATION_WIDTH,
  heroLogoFit,
  HERO_LOGO_ASPECT,
  rankingRows,
  resolveRankingGame,
  progressLabel,
  playedScoreLabel,
} from './menuLogic.js';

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

test('computeMenuLayout: 5 stations in a 9:16 column, no overlap, inside bounds', () => {
  const layout = computeMenuLayout(BOUNDS_9_16);
  assert.equal(layout.stations.length, 5);
  assert.ok(layout.hero && typeof layout.hero.centerY === 'number');

  // hero inside bounds and in the top band
  assert.ok(layout.hero.width > 0 && layout.hero.width <= 0.92 * BOUNDS_9_16.width);
  assert.ok(layout.hero.centerY + layout.hero.height / 2 <= BOUNDS_9_16.top + 1e-6);
  assert.ok(layout.hero.centerY - layout.hero.height / 2 >= BOUNDS_9_16.bottom);
  assert.ok(layout.hero.centerY > 0);

  // stations: descending centres, inside bounds, width ≤ 0.92 * bounds.width
  for (let i = 0; i < layout.stations.length; i++) {
    const s = layout.stations[i];
    assert.equal(s.index, i);
    assert.ok(s.width > 0 && s.height > 0);
    assert.ok(s.width <= 0.92 * BOUNDS_9_16.width + 1e-6);
    assert.ok(s.width <= 6.5);
    assert.ok(s.x - s.width / 2 >= BOUNDS_9_16.left - 1e-6);
    assert.ok(s.x + s.width / 2 <= BOUNDS_9_16.right + 1e-6);
    assert.ok(s.y - s.height / 2 >= BOUNDS_9_16.bottom - 1e-6);
    assert.ok(s.y + s.height / 2 <= BOUNDS_9_16.top + 1e-6);
    if (i > 0) assert.ok(s.y < layout.stations[i - 1].y, 'station centres descend');
  }

  // non-overlapping with a gap between consecutive cards
  for (let i = 0; i < layout.stations.length - 1; i++) {
    const above = layout.stations[i];
    const below = layout.stations[i + 1];
    assert.ok(
      above.y - above.height / 2 > below.y + below.height / 2,
      `stations ${i} and ${i + 1} overlap`,
    );
  }

  // hero sits above the first station
  const first = layout.stations[0];
  assert.ok(layout.hero.centerY - layout.hero.height / 2 >= first.y + first.height / 2);

  // footer boundary below the last card and above the bottom edge
  const last = layout.stations[4];
  assert.ok(layout.footerTop <= last.y - last.height / 2);
  assert.ok(layout.footerTop > BOUNDS_9_16.bottom);
});

test('computeMenuLayout: honours a custom station count and off-centre bounds', () => {
  const bounds = { left: 1, right: 7, bottom: -6, top: 6, width: 6, height: 12, cx: 4, cy: 0 };
  const layout = computeMenuLayout(bounds, 3);
  assert.equal(layout.stations.length, 3);
  for (const s of layout.stations) {
    assert.ok(Math.abs(s.x - 4) < 1e-6);
    assert.ok(s.width <= 0.92 * bounds.width + 1e-6);
  }
  assert.ok(layout.hero.centerY - layout.hero.height / 2 >= layout.stations[0].y + layout.stations[0].height / 2);
});

test('hitTestStation: returns the station under the point and -1 outside', () => {
  const layout = computeMenuLayout(BOUNDS_9_16);
  for (const s of layout.stations) {
    assert.equal(hitTestStation(layout, s.x, s.y), s.index);
    assert.equal(hitTestStation(layout, s.x - s.width / 2 + 0.02, s.y), s.index);
    assert.equal(hitTestStation(layout, s.x + s.width / 2 - 0.02, s.y), s.index);
  }
  // 0.06 padding around the rect
  const s0 = layout.stations[0];
  assert.equal(hitTestStation(layout, s0.x + s0.width / 2 + 0.03, s0.y), 0);
  assert.equal(hitTestStation(layout, s0.x + s0.width / 2 + 0.2, s0.y), -1);
  // gaps between cards are not hits
  assert.equal(hitTestStation(layout, 0, layout.hero.centerY), -1);
  assert.equal(hitTestStation(layout, s0.x, BOUNDS_9_16.top), -1);
  assert.equal(hitTestStation(layout, s0.x, BOUNDS_9_16.bottom), -1);
});

test('computeHeroLayout: hero-only view keeps a large medallion in the upper band and a play band at the bottom', () => {
  const layout = computeHeroLayout(BOUNDS_9_16);
  assert.ok(layout.hero.width > 0);
  assert.ok(layout.hero.width <= BOUNDS_9_16.width * 0.92 + 1e-6);
  assert.ok(layout.hero.centerY > 0 && layout.hero.centerY < BOUNDS_9_16.top);
  const heroBottom = layout.hero.centerY - layout.hero.height / 2;
  assert.ok(heroBottom >= BOUNDS_9_16.bottom);
  assert.ok(layout.footerTop <= heroBottom);
  assert.ok(layout.footerTop > BOUNDS_9_16.bottom);
  // the hero-only medallion is at least as wide as the compact station-list one
  assert.ok(layout.hero.width >= computeMenuLayout(BOUNDS_9_16).hero.width);

  const off = computeHeroLayout({ left: 1, right: 7, bottom: -6, top: 6, width: 6, height: 12, cx: 4 });
  assert.ok(off.hero.centerY > 0);
  assert.ok(off.hero.width <= 6 * 0.92 + 1e-6);
  assert.ok(off.footerTop <= off.hero.centerY - off.hero.height / 2);
  // zero / missing bounds stay finite
  const empty = computeHeroLayout(null);
  assert.ok(Number.isFinite(empty.hero.centerY) && Number.isFinite(empty.footerTop));
});

test('nextMenuView: hero -> player -> stations -> playing -> results and back, idle/attract force hero', () => {
  assert.equal(nextMenuView('boot', 'boot'), 'hero');
  assert.equal(nextMenuView('hero', 'play'), 'player');
  assert.equal(nextMenuView('player', 'confirm'), 'stations');
  assert.equal(nextMenuView('player', 'cancel'), 'hero');
  assert.equal(nextMenuView('stations', 'start'), 'playing');
  assert.equal(nextMenuView('playing', 'finish'), 'results');
  assert.equal(nextMenuView('results', 'replay'), 'playing');
  assert.equal(nextMenuView('results', 'switch'), 'stations');
  assert.equal(nextMenuView('results', 'end'), 'hero');
  assert.equal(nextMenuView('stations', 'attract'), 'hero');
  assert.equal(nextMenuView('hero', 'attract'), 'hero');
  for (const state of ['hero', 'player', 'stations', 'results']) {
    assert.equal(nextMenuView(state, 'idle'), 'hero', `idle from ${state}`);
  }
  // unknown state/event stays stable
  assert.equal(nextMenuView('nope', 'nope'), 'hero');
  assert.equal(nextMenuView('stations', 'nope'), 'stations');
});

test('parallaxOffset: sign and scale per layer factor', () => {
  assert.deepEqual(parallaxOffset(1, 0, 2, 1), { x: -2, y: 0 });
  assert.deepEqual(parallaxOffset(0, 1, 2, 1), { x: 0, y: 1.2 });
  assert.deepEqual(parallaxOffset(-0.5, 0.5, 1, 2), { x: 1, y: 0.6 });
  const far = parallaxOffset(0.8, -0.4, 1, 0.5);
  const near = parallaxOffset(0.8, -0.4, 1, 2);
  assert.ok(Math.abs(near.x) > Math.abs(far.x));
  assert.ok(Math.abs(near.y) > Math.abs(far.y));
});

test('attractCameraTarget: finite focus values that follow the station y', () => {
  const layout = computeMenuLayout(BOUNDS_9_16);
  for (const s of layout.stations) {
    const target = attractCameraTarget(s.index, layout);
    for (const key of ['x', 'y', 'z', 'lookY', 'lookZ']) {
      assert.ok(Number.isFinite(target[key]), `${key} is finite`);
    }
    assert.ok(Math.abs(target.x - s.x * 0.15) < 1e-6);
    assert.ok(Math.abs(target.y - s.y * 0.55) < 1e-6);
    assert.ok(Math.abs(target.z - 11.4) < 1e-6);
    assert.ok(Math.abs(target.lookY - s.y * 0.5) < 1e-6);
  }
  // lower stations focus lower in the scene
  const top = attractCameraTarget(0, layout);
  const bottom = attractCameraTarget(4, layout);
  assert.ok(top.y > bottom.y);
  assert.ok(top.lookY > bottom.lookY);

  const overview = attractCameraTarget(-1, layout);
  assert.equal(overview.x, 0);
  assert.equal(overview.y, 0);
  assert.equal(overview.z, 15);
  assert.equal(overview.lookY, 0);
  assert.ok(Number.isFinite(overview.lookZ));
  // out of range falls back to the overview
  assert.deepEqual(attractCameraTarget(99, layout), overview);
});

test('attractSequence: cycles hero then stations 0..4 and loops', () => {
  const dwell = 2.3;
  assert.deepEqual(attractSequence(0, dwell, 5), { phase: 'hero', index: -1 });
  assert.deepEqual(attractSequence(1.1, dwell, 5), { phase: 'hero', index: -1 });
  for (let i = 0; i < 5; i++) {
    const seq = attractSequence(dwell * (i + 1) + 0.1, dwell, 5);
    assert.equal(seq.phase, 'station');
    assert.equal(seq.index, i);
  }
  // after the 5th station it loops back to the hero overview
  assert.deepEqual(attractSequence(dwell * 6 + 0.05, dwell, 5), { phase: 'hero', index: -1 });
  assert.deepEqual(attractSequence(dwell * 7 + 0.05, dwell, 5), { phase: 'station', index: 0 });
  // negative / invalid elapsed stays on the hero overview
  assert.deepEqual(attractSequence(-5, dwell, 5), { phase: 'hero', index: -1 });
  // custom dwell and count
  assert.deepEqual(attractSequence(1.5, 1, 3), { phase: 'station', index: 0 });
  assert.deepEqual(attractSequence(3.2, 1, 3), { phase: 'station', index: 2 });
});

test('wrapCountLines: counts wrapped lines for canvas text', () => {
  assert.equal(wrapCountLines('', 10), 0);
  assert.equal(wrapCountLines('   ', 10), 0);
  assert.equal(wrapCountLines('hola mundo', 20), 1);
  assert.equal(wrapCountLines('uno dos tres', 7), 2);
  assert.equal(wrapCountLines('uno dos tres cuatro cinco', 9), 4);
  // words longer than the line are split
  assert.equal(wrapCountLines('abcdefgh', 3), 3);
  assert.equal(wrapCountLines('a b c d', 1), 4);
  // trailing/multiple spaces are ignored
  assert.equal(wrapCountLines('  dos   palabras  ', 30), 1);
});

test('computeMenuLayout: wide 16:9 bounds cap and centre the station column (4K landscape)', () => {
  const WIDE = {
    left: -11.04,
    right: 11.04,
    bottom: -6.21,
    top: 6.21,
    width: 22.08,
    height: 12.42,
    cx: 0,
    cy: 0,
  };
  const portrait = computeMenuLayout(BOUNDS_9_16);
  const wide = computeMenuLayout(WIDE);
  assert.equal(wide.stations.length, 5);
  const portraitAspect = portrait.stations[0].width / portrait.stations[0].height;
  for (const s of wide.stations) {
    // capped to design width, never stretched across the full 22-unit plane
    assert.ok(s.width <= MENU_MAX_STATION_WIDTH + 1e-6, `station width ${s.width} exceeds cap`);
    assert.ok(s.width > 6, `station width ${s.width} collapsed`);
    assert.ok(Math.abs(s.x) < 1e-6, 'wide station column is centred');
    assert.ok(s.x - s.width / 2 >= WIDE.left && s.x + s.width / 2 <= WIDE.right);
    // card silhouette keeps its portrait aspect (no gross horizontal stretch)
    const aspect = s.width / s.height;
    assert.ok(aspect <= 5.1, `station aspect ${aspect} is stretched`);
    assert.ok(Math.abs(aspect - portraitAspect) <= 0.35, `aspect drift ${aspect} vs ${portraitAspect}`);
    assert.ok(hitTestStation(wide, s.x, s.y) === s.index);
  }
  for (let i = 0; i < wide.stations.length - 1; i++) {
    const above = wide.stations[i];
    const below = wide.stations[i + 1];
    assert.ok(above.y - above.height / 2 > below.y + below.height / 2);
  }
  const first = wide.stations[0];
  assert.ok(wide.hero.centerY - wide.hero.height / 2 >= first.y + first.height / 2);
  const last = wide.stations[4];
  assert.ok(wide.footerTop <= last.y - last.height / 2);
});

test('computeMenuLayout: off-centre wide bounds keep the capped column on cx', () => {
  const bounds = { left: 2, right: 24.08, bottom: -6.21, top: 6.21, width: 22.08, height: 12.42, cx: 13.04 };
  const layout = computeMenuLayout(bounds, 4);
  assert.equal(layout.stations.length, 4);
  for (const s of layout.stations) {
    assert.ok(s.width <= MENU_MAX_STATION_WIDTH + 1e-6);
    assert.ok(Math.abs(s.x - 13.04) < 1e-6);
    assert.ok(s.x - s.width / 2 >= bounds.left && s.x + s.width / 2 <= bounds.right);
  }
});

test('computeMenuLayout: portrait 1080x1920 station width is unchanged (pixel-exact) and compact hero sits above', () => {
  const layout = computeMenuLayout(BOUNDS_9_16);
  assert.ok(Math.abs(layout.stations[0].width - BOUNDS_9_16.width * 0.9) < 1e-9);
  // compact station-view logo is smaller than the hero-only medallion
  const heroOnly = computeHeroLayout(BOUNDS_9_16);
  assert.ok(layout.hero.width <= 2.8 + 1e-6);
  assert.ok(layout.hero.width < heroOnly.hero.width);
  // its top band leaves room below the header and above the first card
  assert.ok(layout.hero.centerY + layout.hero.height / 2 <= BOUNDS_9_16.top);
  assert.ok(layout.hero.centerY > layout.stations[0].y);
});

test('computeHeroLayout: wide and tall bounds cap the medallion and keep finite bands', () => {
  const wide = computeHeroLayout({
    left: -11.04,
    right: 11.04,
    bottom: -6.21,
    top: 6.21,
    width: 22.08,
    height: 12.42,
    cx: 0,
  });
  assert.ok(wide.hero.width <= 6.2 + 1e-6);
  assert.ok(wide.hero.width > 5.5);
  assert.ok(wide.hero.centerY > 0 && wide.hero.centerY < 6.21);
  assert.ok(wide.footerTop < wide.hero.centerY - wide.hero.height / 2);

  const tall = computeHeroLayout({ left: -2.5, right: 2.5, bottom: -7, top: 7, width: 5, height: 14, cx: 0 });
  assert.ok(tall.hero.width <= 5 * 0.92 + 1e-6);
  assert.ok(tall.hero.width <= 6.2 + 1e-6);
  assert.ok(Number.isFinite(tall.hero.centerY) && Number.isFinite(tall.footerTop));
  assert.ok(tall.footerTop < tall.hero.centerY - tall.hero.height / 2);

  const square = computeHeroLayout({ left: -6.21, right: 6.21, bottom: -6.21, top: 6.21, width: 12.42, height: 12.42, cx: 0 });
  assert.ok(square.hero.width <= 6.2 + 1e-6);
  assert.ok(square.hero.centerY - square.hero.height / 2 >= -6.21);
});

test('backdropCoverScale: panorama stays 1:1 when it fits and grows to cover wide layers', () => {
  // Portrait/normal landscape widths fit inside the designed panorama: no stretch.
  assert.equal(backdropCoverScale(12.6, 42), 1);
  assert.equal(backdropCoverScale(39.7, 42), 1);
  assert.equal(backdropCoverScale(19.5, 30), 1);
  // Ultrawide visible width beyond the design width scales up to cover (no side bands).
  const ultrawide = backdropCoverScale(52.2, 42);
  assert.ok(ultrawide >= 52.2 / 42 - 1e-9);
  assert.ok(ultrawide > 1.2);
  assert.ok(backdropCoverScale(25.6, 30) === 1, 'feria fits 21:9 slice');
  assert.ok(backdropCoverScale(40, 30) >= 40 / 30 - 1e-9);
  // Invalid input degrades to identity, never NaN.
  assert.equal(backdropCoverScale(null, 42), 1);
  assert.equal(backdropCoverScale(10, 0), 1);
  assert.equal(backdropCoverScale(undefined, undefined), 1);
});

test('heroLogoFit keeps the logo lockup inside the hero medallion circle', () => {
  const radius = 1.28;
  const fit = heroLogoFit(radius);
  // Aspect ratio of the official lockup is preserved.
  assert.ok(Math.abs(fit.width / fit.height - HERO_LOGO_ASPECT) < 1e-9);
  // Never wider than the 86% of the medallion diameter budget.
  assert.ok(fit.width <= 2 * radius * 0.86 + 1e-9);
  assert.ok(fit.width > 2 * radius * 0.7, 'logo stays large and legible');
  // Every corner of the plane stays inside the medallion circle.
  assert.ok(Math.hypot(fit.width / 2, fit.height / 2) < radius);
  // Scales monotonically with the medallion size (compact stations hero, 4K).
  const double = heroLogoFit(radius * 2);
  assert.ok(Math.abs(double.width - fit.width * 2) < 1e-9);
  // Degenerate input still yields a finite, positive plane.
  const fallback = heroLogoFit(0);
  assert.ok(fallback.width > 0 && Number.isFinite(fallback.height));
});

test('rankingRows: sanitises the player leaderboard into positioned rows with a safe limit', () => {
  const board = [
    { name: 'ANA', total: 707, runs: 4 },
    { name: 'BETO', total: 60 },
    { name: '  ', total: -5 },
  ];
  assert.deepEqual(rankingRows(board), [
    { pos: 1, name: 'ANA', total: 707 },
    { pos: 2, name: 'BETO', total: 60 },
    { pos: 3, name: 'Jugador', total: 0 },
  ]);
  assert.deepEqual(rankingRows(board, 2), [
    { pos: 1, name: 'ANA', total: 707 },
    { pos: 2, name: 'BETO', total: 60 },
  ]);
  assert.deepEqual(rankingRows(board, 0), []);
  // Invalid/blank entries are skipped and do not consume positions.
  assert.deepEqual(
    rankingRows([null, { name: 'Carla', total: '120.4' }, 'x', { player: 'DANI', total: Infinity }], 8),
    [
      { pos: 1, name: 'Carla', total: 120 },
      { pos: 2, name: 'DANI', total: 0 },
    ],
  );
  assert.deepEqual(rankingRows(null), []);
  assert.deepEqual(rankingRows('nope', 5), []);
  // Non-finite limit falls back to the default cap of 8.
  const many = Array.from({ length: 12 }, (_, i) => ({ name: `P${i}`, total: 12 - i }));
  assert.equal(rankingRows(many, NaN).length, 8);
  assert.equal(rankingRows(many).length, 8);
});

test('rankingRows: accepts per-game score entries and mixed total/score boards', () => {
  assert.deepEqual(
    rankingRows([
      { player: 'Ana', score: 120 },
      { player: 'Beto', score: 60 },
      { player: 'Ciro', score: '40.6' },
    ]),
    [
      { pos: 1, name: 'Ana', total: 120 },
      { pos: 2, name: 'Beto', total: 60 },
      { pos: 3, name: 'Ciro', total: 41 },
    ],
  );
  assert.deepEqual(
    rankingRows(
      [
        { name: 'ANA', total: 707 },
        { name: 'BETO', score: 60 },
        { name: 'CERO', total: 0, score: 50 },
        { name: 'NULO', total: null, score: 25 },
        { name: 'NADA' },
      ],
      8,
    ),
    [
      { pos: 1, name: 'ANA', total: 707 },
      { pos: 2, name: 'BETO', total: 60 },
      { pos: 3, name: 'CERO', total: 0 },
      { pos: 4, name: 'NULO', total: 25 },
      { pos: 5, name: 'NADA', total: 0 },
    ],
  );
});

test('resolveRankingGame: keeps a valid selection, falls back to the first game, null on empty', () => {
  const games = [{ id: 'grape-ninja' }, { id: 'wine-quiz' }, { id: 'wine-target' }];
  assert.equal(resolveRankingGame(games, 'wine-quiz'), 'wine-quiz');
  assert.equal(resolveRankingGame(games, 'grape-ninja'), 'grape-ninja');
  assert.equal(resolveRankingGame(games, 'missing'), 'grape-ninja');
  assert.equal(resolveRankingGame(games, undefined), 'grape-ninja');
  assert.equal(resolveRankingGame(games, null), 'grape-ninja');
  assert.equal(resolveRankingGame([], 'wine-quiz'), null);
  assert.equal(resolveRankingGame(null, 'wine-quiz'), null);
  assert.equal(resolveRankingGame(undefined, 'wine-quiz'), null);
});

test('progressLabel: formats played/total progress and clamps invalid counts', () => {
  assert.equal(progressLabel({ played: 2, total: 5 }), '2/5');
  assert.equal(progressLabel({ played: 0, total: 5 }), '0/5');
  assert.equal(progressLabel({ played: 5, total: 5 }), '5/5');
  assert.equal(progressLabel({ played: 9, total: 5 }), '5/5');
  assert.equal(progressLabel({ played: -2, total: 5 }), '0/5');
  assert.equal(progressLabel(null), '0/0');
  assert.equal(progressLabel({ played: 3 }), '0/0');
  assert.equal(progressLabel({ played: '2', total: '5' }), '2/5');
});

test('playedScoreLabel: builds the played-card score pill text from a safe score', () => {
  assert.equal(playedScoreLabel(120), 'TU PUNTAJE 120');
  assert.equal(playedScoreLabel(0), 'TU PUNTAJE 0');
  assert.equal(playedScoreLabel(119.6), 'TU PUNTAJE 120');
  assert.equal(playedScoreLabel(-50), 'TU PUNTAJE 0');
  assert.equal(playedScoreLabel(NaN), 'TU PUNTAJE 0');
  assert.equal(playedScoreLabel(undefined), 'TU PUNTAJE 0');
});
