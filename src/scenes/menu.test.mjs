import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMenuLayout,
  hitTestStation,
  parallaxOffset,
  attractCameraTarget,
  attractSequence,
  wrapCountLines,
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
