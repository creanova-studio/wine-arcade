import test from 'node:test';
import assert from 'node:assert/strict';
import { QUALITY_LEVELS, PerformanceManager, qualityTierForLevel } from './PerformanceManager.js';
import { detailForQuality } from '../objects/modelLibrary.js';

test('qualityTierForLevel resolves every tier index and clamps out-of-range input', () => {
  assert.deepEqual(
    QUALITY_LEVELS.map((_, index) => qualityTierForLevel(index)),
    ['high', 'medium', 'low', 'minimal'],
  );
  assert.equal(qualityTierForLevel(-4), 'high');
  assert.equal(qualityTierForLevel(99), 'minimal');
  assert.equal(qualityTierForLevel(2.9), 'low');
  assert.equal(qualityTierForLevel(Number.NaN), 'high');
  assert.equal(qualityTierForLevel('3'), 'minimal');
  assert.equal(qualityTierForLevel(1, [{ name: 'a' }, { name: 'b' }]), 'b');
});

test('quality tiers map to model detail: high/medium -> high, low -> medium, minimal -> low', () => {
  const details = QUALITY_LEVELS.map((_, index) => detailForQuality(qualityTierForLevel(index)));
  assert.deepEqual(details, ['high', 'high', 'medium', 'low']);
  assert.equal(detailForQuality(qualityTierForLevel(99)), 'low');
  assert.equal(detailForQuality(qualityTierForLevel(-1)), 'high');
});

test('PerformanceManager tier changes notify listeners so model detail follows the active tier', () => {
  const perf = new PerformanceManager();
  let detail = detailForQuality(qualityTierForLevel(perf.level));
  assert.equal(detail, 'high');
  let applied = 0;
  const off = perf.onApply(() => {
    applied += 1;
    detail = detailForQuality(qualityTierForLevel(perf.level));
  });

  perf.setLevel(2);
  assert.equal(applied, 1);
  assert.equal(detail, 'medium');

  perf.setLevel(3);
  assert.equal(applied, 2);
  assert.equal(detail, 'low');

  perf.setLevel(0);
  assert.equal(applied, 3);
  assert.equal(detail, 'high');

  off();
  perf.setLevel(3);
  assert.equal(applied, 3);
  assert.equal(detail, 'high');
});
