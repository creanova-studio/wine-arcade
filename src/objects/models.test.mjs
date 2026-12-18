import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Materials,
  createWineObjectLOD,
  getModelDetail,
  setModelDetail,
} from './models.js';

test('model detail defaults to high, accepts tiers and rejects invalid input without changing state', () => {
  assert.equal(getModelDetail(), 'high');
  const previous = getModelDetail();
  try {
    for (const level of ['high', 'medium', 'low']) {
      setModelDetail(level);
      assert.equal(getModelDetail(), level);
    }
    setModelDetail('low');
    for (const invalid of ['ultra', 'HIGH', '', null, undefined, 1, {}]) {
      assert.throws(() => setModelDetail(invalid), /Invalid model detail/);
      assert.equal(getModelDetail(), 'low');
    }
  } finally {
    setModelDetail(previous);
  }
});

test('material cache shares non-relief materials across detail tiers and keeps coded glass', () => {
  const previous = getModelDetail();
  try {
    setModelDetail('high');
    const highGold = Materials.gold();
    const highGlass = Materials.glass();
    assert.equal(Materials.gold(), highGold);
    assert.equal(Materials.glass(), highGlass);
    assert.equal(highGlass.transparent, true);
    assert.equal(highGlass.depthWrite, false);

    setModelDetail('low');
    assert.equal(Materials.gold(), highGold);
    setModelDetail('high');
    assert.equal(Materials.gold(), highGold);
  } finally {
    setModelDetail(previous);
  }
});

test('createWineObjectLOD rejects invalid distances before building and preserves active detail', () => {
  const previous = getModelDetail();
  try {
    const invalid = [
      [0, 1],
      [0, 1, 2, 3],
      [-1, 2, 3],
      [2, 1, 3],
      [0, 1, 1],
      [0, '1', 2],
      [0, NaN, 2],
      [0, Infinity, 2],
      null,
      '0,1,2',
    ];
    for (const detail of ['high', 'medium', 'low']) {
      setModelDetail(detail);
      for (const distances of invalid) {
        assert.throws(() => createWineObjectLOD('cork', { distances }), /distances/);
        assert.equal(getModelDetail(), detail);
      }
    }
  } finally {
    setModelDetail(previous);
  }
});
