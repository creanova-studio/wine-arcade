import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  idleSample,
  createIdleMotion,
  impactSample,
  createBounceTween,
  createScheduler,
  createDetachedGrapes,
  createBottleOpening,
  createLiquidPour,
  burstPreset,
  emitCollectBurst,
} from './animations.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

function spyDispose(resource) {
  const original = resource.dispose.bind(resource);
  const state = { count: 0 };
  resource.dispose = () => {
    state.count += 1;
    original();
  };
  return state;
}

test('idleSample: sinusoidal values, option defaults, phase and determinism', () => {
  const zero = idleSample(0);
  assert.deepEqual(Object.keys(zero).sort(), ['bobY', 'rotX', 'rotY', 'rotZ', 'scale']);
  assert.equal(zero.bobY, 0);
  assert.equal(zero.rotX, 0);
  assert.equal(zero.rotY, 0);
  assert.equal(zero.rotZ, 0);
  assert.equal(zero.scale, 1);

  const a = idleSample(1.3, { bobAmplitude: 0.2, bobSpeed: 1 });
  near(a.bobY, 0.2 * Math.sin(1.3));

  const opts = {
    bobAmplitude: 0.06,
    bobSpeed: 0.9,
    rotAmplitude: 0.08,
    rotSpeed: 0.7,
    breath: 0.012,
    phase: 0.4,
  };
  const b = idleSample(2.2, opts);
  near(b.bobY, Math.sin(2.2 * 0.9 + 0.4) * 0.06);
  assert.ok(Math.abs(b.rotX) <= 0.08);
  assert.ok(Math.abs(b.rotY) <= 0.08);
  assert.ok(Math.abs(b.rotZ) <= 0.08);
  assert.ok(Math.abs(b.scale - 1) <= 0.012);

  assert.notEqual(idleSample(0.5, { phase: 1 }).bobY, idleSample(0.5).bobY);
  assert.deepEqual(idleSample(2.5), idleSample(2.5));
});

test('createIdleMotion: applies around base, never drifts, resets base exactly', () => {
  const object = new THREE.Object3D();
  object.position.set(1, 2, 3);
  object.rotation.set(0.1, 0.2, 0.3);
  object.scale.set(1.5, 1.2, 1.5);
  const options = { bobAmplitude: 0.1, bobSpeed: 1, rotAmplitude: 0.2, rotSpeed: 1, breath: 0.05, phase: 0 };
  const idle = createIdleMotion(object, options);
  assert.equal(idle.elapsed, 0);

  for (let i = 0; i < 10; i++) assert.equal(idle.update(0.1), false);
  near(idle.elapsed, 1);
  const s1 = idleSample(idle.elapsed, options);
  near(object.position.y, 2 + s1.bobY);
  assert.equal(object.position.x, 1);
  assert.equal(object.position.z, 3);
  near(object.rotation.y, 0.2 + s1.rotY);
  near(object.scale.x, 1.5 * s1.scale);
  near(object.scale.y, 1.2 * s1.scale);

  // Many small updates match a single apply at the same elapsed time (no drift).
  const reference = new THREE.Object3D();
  reference.position.set(1, 2, 3);
  reference.rotation.set(0.1, 0.2, 0.3);
  reference.scale.set(1.5, 1.2, 1.5);
  const other = createIdleMotion(reference, options);
  for (let i = 0; i < 500; i++) idle.update(0.017);
  other.apply(idle.elapsed);
  near(object.position.y, reference.position.y, 1e-6);
  near(object.rotation.y, reference.rotation.y, 1e-6);
  near(object.scale.x, reference.scale.x, 1e-6);

  idle.reset();
  assert.equal(idle.elapsed, 0);
  assert.equal(object.position.y, 2);
  assert.equal(object.rotation.x, 0.1);
  assert.equal(object.rotation.y, 0.2);
  assert.equal(object.rotation.z, 0.3);
  assert.equal(object.scale.x, 1.5);
  assert.equal(object.scale.y, 1.2);
  idle.dispose();
});

test('impactSample: zero at both boundaries, damped positive interior, scales with strength', () => {
  assert.equal(impactSample(0), 0);
  assert.equal(impactSample(1), 0);
  assert.equal(impactSample(0, { strength: 2 }), 0);
  assert.equal(impactSample(1, { strength: 2 }), 0);
  assert.equal(impactSample(-1), 0);
  assert.equal(impactSample(2), 0);

  const mid = impactSample(0.3);
  assert.ok(mid > 0 && mid <= 0.35);
  assert.ok(impactSample(0.5, { strength: 0.5 }) > impactSample(0.5, { strength: 0.35 }));
  near(impactSample(0.4, { strength: 0.5 }), 0.5 * impactSample(0.4, { strength: 1 }));
  // Damped: the peak early in the curve is larger than late in the curve.
  assert.ok(impactSample(0.25) > impactSample(0.85));
});

test('createBounceTween: displaces, squashes, completes, restores base and cancels exactly', () => {
  const object = new THREE.Object3D();
  object.position.set(0, 0, 0);
  object.scale.set(1, 1, 1);
  let completed = 0;
  const bounce = createBounceTween(object, {
    strength: 0.4,
    duration: 0.5,
    direction: [0, 1, 0],
    squash: 0.12,
    onComplete: () => completed++,
  });
  assert.equal(bounce.active, true);
  assert.equal(bounce.update(0.25), false);
  assert.equal(bounce.active, true);
  assert.ok(object.position.y > 0);
  assert.ok(object.scale.y < 1);
  assert.ok(object.scale.x > 1);
  assert.equal(object.position.x, 0);

  assert.equal(bounce.update(0.25), true);
  assert.equal(bounce.active, false);
  assert.equal(completed, 1);
  assert.equal(object.position.y, 0);
  assert.equal(object.scale.y, 1);
  assert.equal(object.scale.x, 1);
  assert.equal(object.scale.z, 1);

  // Further updates stay done and do not re-fire onComplete.
  assert.equal(bounce.update(0.5), true);
  assert.equal(completed, 1);

  // Cancel mid-flight restores the captured base exactly and does not complete.
  const obj2 = new THREE.Object3D();
  obj2.position.set(2, 3, 4);
  obj2.scale.set(1.1, 1.2, 1.3);
  let completed2 = 0;
  const b2 = createBounceTween(obj2, {
    strength: 0.5,
    duration: 1,
    direction: [1, 0, 0],
    onComplete: () => completed2++,
  });
  assert.equal(b2.update(0.1), false);
  assert.ok(obj2.position.x > 2);
  assert.equal(obj2.position.y, 3);
  b2.cancel();
  assert.equal(b2.active, false);
  assert.equal(obj2.position.x, 2);
  assert.equal(obj2.position.y, 3);
  assert.equal(obj2.scale.x, 1.1);
  assert.equal(obj2.scale.y, 1.2);
  assert.equal(obj2.scale.z, 1.3);
  assert.equal(completed2, 0);
  assert.equal(b2.update(0.1), true);

  // reset restores base and allows a full run; update at duration ends exactly.
  b2.reset();
  assert.equal(b2.active, true);
  assert.equal(obj2.position.x, 2);
  assert.equal(b2.update(0.25), false);
  assert.equal(b2.update(0.75), true);
  assert.equal(completed2, 1);
  assert.equal(obj2.position.x, 2);
  assert.equal(obj2.scale.x, 1.1);
});

test('createScheduler: updates handles, removes completed ones, clear disposes/resets', () => {
  const scheduler = createScheduler();
  assert.equal(scheduler.size, 0);

  const active = { updates: 0, update() { this.updates += 1; return false; } };
  let finished = 0;
  const short = {
    calls: 0,
    update() { this.calls += 1; return this.calls >= 2; },
    dispose() { finished += 1; },
  };
  scheduler.add(active);
  scheduler.add(short);
  assert.equal(scheduler.size, 2);

  scheduler.update(0.1);
  assert.equal(scheduler.size, 2);
  assert.equal(active.updates, 1);

  scheduler.update(0.15);
  assert.equal(scheduler.size, 1);
  assert.equal(active.updates, 2);
  assert.equal(finished, 0);

  let disposed = 0;
  let reset = 0;
  scheduler.add({ update: () => false, dispose: () => disposed++ });
  scheduler.add({ update: () => false, reset: () => reset++ });
  assert.equal(scheduler.size, 3);
  scheduler.clear();
  assert.equal(scheduler.size, 0);
  assert.equal(disposed, 1);
  assert.equal(reset, 1);
});

test('createDetachedGrapes: shared geometry/material, deterministic gravity fall, reset/dispose semantics', () => {
  const geometry = new THREE.SphereGeometry(0.1, 6, 4);
  const material = new THREE.MeshStandardMaterial({ color: 0x552244 });
  const geoSpy = spyDispose(geometry);
  const matSpy = spyDispose(material);

  let completions = 0;
  const grapes = createDetachedGrapes({
    geometry,
    material,
    origin: [1, 2, 3],
    count: 4,
    seed: 7,
    lifetime: 0.5,
    targetY: -10,
    onComplete: () => completions++,
  });
  assert.equal(grapes.active, true);
  assert.equal(grapes.group.position.x, 1);
  assert.equal(grapes.group.position.y, 2);
  assert.equal(grapes.group.position.z, 3);
  assert.equal(grapes.group.children.length, 4);
  for (const mesh of grapes.group.children) {
    assert.equal(mesh.isMesh, true);
    assert.equal(mesh.geometry, geometry);
    assert.equal(mesh.material, material);
  }

  const initial = grapes.group.children.map((m) => m.position.clone());

  // Deterministic: identical seed produces identical motion.
  const twin = createDetachedGrapes({
    geometry,
    material,
    origin: [1, 2, 3],
    count: 4,
    seed: 7,
    lifetime: 0.5,
    targetY: -10,
  });
  grapes.update(0.1);
  twin.update(0.1);
  for (let i = 0; i < 4; i++) {
    const a = grapes.group.children[i].position;
    const b = twin.group.children[i].position;
    near(a.x, b.x);
    near(a.y, b.y);
    near(a.z, b.z);
    assert.notEqual(grapes.group.children[i].rotation.x, 0);
  }

  // Gravity: berries eventually fall below their start and the handle finishes.
  let done = false;
  let steps = 0;
  while (!done && steps < 50) {
    done = grapes.update(0.05);
    steps++;
  }
  assert.equal(done, true);
  assert.equal(grapes.active, false);
  assert.equal(completions, 1);
  assert.equal(grapes.group.children.length, 0);
  assert.equal(grapes.update(0.1), true);
  assert.equal(completions, 1);

  // Reset restores berries and motion.
  grapes.reset();
  assert.equal(grapes.active, true);
  assert.equal(grapes.group.children.length, 4);
  for (let i = 0; i < 4; i++) {
    const p = grapes.group.children[i].position;
    near(p.x, initial[i].x);
    near(p.y, initial[i].y);
    near(p.z, initial[i].z);
  }

  // Shared resources are never disposed by the handle.
  const parent = new THREE.Group();
  parent.add(grapes.group);
  grapes.dispose();
  assert.equal(parent.children.length, 0);
  assert.equal(geoSpy.count, 0);
  assert.equal(matSpy.count, 0);

  // Owned resources are created when omitted and disposed only by dispose().
  const own = createDetachedGrapes({ count: 3 });
  assert.equal(own.group.children.length, 3);
  const ownGeo = own.group.children[0].geometry;
  const ownMat = own.group.children[0].material;
  for (const mesh of own.group.children) {
    assert.equal(mesh.geometry, ownGeo);
    assert.equal(mesh.material, ownMat);
  }
  const ownGeoSpy = spyDispose(ownGeo);
  const ownMatSpy = spyDispose(ownMat);
  own.dispose();
  assert.equal(ownGeoSpy.count, 1);
  assert.equal(ownMatSpy.count, 1);
});

test('createDetachedGrapes: falls under gravity and finishes by targetY', () => {
  const geometry = new THREE.SphereGeometry(0.08, 6, 4);
  const material = new THREE.MeshStandardMaterial({ color: 0x552244 });
  const grapes = createDetachedGrapes({
    geometry,
    material,
    count: 2,
    seed: 3,
    lifetime: 10,
    targetY: -0.5,
    gravity: 12,
  });
  const mesh = grapes.group.children[0];
  const startY = mesh.position.y;
  grapes.update(0.1);
  assert.ok(mesh.position.y !== startY);
  let done = false;
  let steps = 0;
  while (!done && steps < 100) {
    done = grapes.update(0.05);
    steps++;
  }
  assert.equal(done, true);
  assert.ok(steps < 100);
});

test('createBottleOpening: capsule lift/release, onPop once, cork launch, completion and reset', () => {
  const bottle = new THREE.Group();
  const capsule = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.17, 0.42, 8),
    new THREE.MeshBasicMaterial(),
  );
  capsule.position.y = 1.2;
  bottle.add(capsule);
  bottle.userData.parts = { capsule, capsuleBaseY: 1.2, neckTopY: 1.5 };
  bottle.userData.neck = { x: 0, y: 1.5, z: 0 };
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 8), new THREE.MeshBasicMaterial());
  cork.position.set(0, 1.2, 0);
  bottle.add(cork);

  let pops = 0;
  const opening = createBottleOpening({
    bottle,
    cork,
    capsuleDuration: 0.2,
    lifetime: 0.4,
    onPop: () => pops++,
  });
  assert.equal(opening.cork, cork);
  assert.equal(opening.active, true);
  assert.equal(capsule.visible, true);

  assert.equal(opening.update(0.1), false);
  assert.equal(capsule.visible, true);
  assert.ok(capsule.position.y > 1.2 && capsule.position.y < 1.2 + 0.9);
  assert.equal(pops, 0);
  assert.equal(cork.position.y, 1.2);

  // Crossing capsuleDuration hides the capsule, fires onPop once and launches the cork from the neck.
  assert.equal(opening.update(0.1), false);
  assert.equal(capsule.visible, false);
  assert.equal(pops, 1);
  near(cork.position.y, 1.5);
  near(cork.position.x, 0);

  opening.update(0.05);
  assert.ok(cork.position.y > 1.5);
  assert.ok(cork.position.z > 0);
  assert.ok(cork.rotation.x !== 0 || cork.rotation.y !== 0 || cork.rotation.z !== 0);

  let done = false;
  let steps = 0;
  while (!done && steps < 50) {
    done = opening.update(0.05);
    steps++;
  }
  assert.equal(done, true);
  assert.equal(opening.active, false);
  assert.equal(pops, 1);
  assert.equal(opening.update(0.1), true);
  assert.equal(pops, 1);

  opening.reset();
  assert.equal(opening.active, true);
  assert.equal(capsule.visible, true);
  assert.equal(capsule.position.y, 1.2);
  assert.equal(cork.position.x, 0);
  assert.equal(cork.position.y, 1.2);
  assert.equal(cork.position.z, 0);
  assert.equal(cork.rotation.x, 0);
  assert.equal(cork.rotation.y, 0);
  assert.equal(cork.rotation.z, 0);

  // Cancel restores the captured transforms as well.
  opening.update(0.1);
  opening.cancel();
  assert.equal(opening.active, false);
  assert.equal(capsule.visible, true);
  assert.equal(capsule.position.y, 1.2);
  assert.equal(cork.position.y, 1.2);
  assert.equal(opening.update(0.1), true);
});

test('createLiquidPour: state machine, stream growth, stop tail completion, resources', () => {
  const pour = createLiquidPour({ duration: 0.4, droplets: 2, flowSpeed: 2, height: 0.9, radius: 0.03, seed: 3 });
  assert.equal(pour.state, 'idle');
  assert.equal(pour.pouring, false);
  assert.equal(pour.update(0.1), false);

  pour.start();
  assert.equal(pour.state, 'pouring');
  assert.equal(pour.pouring, true);
  pour.start();
  assert.equal(pour.state, 'pouring');
  assert.equal(pour.pouring, true);

  const stream = pour.group.children[0];
  assert.equal(stream.isMesh, true);
  const s0 = stream.scale.y;
  pour.update(0.1);
  const s1 = stream.scale.y;
  assert.ok(s1 > s0);
  pour.update(0.15);
  const s2 = stream.scale.y;
  assert.ok(s2 > s1);
  assert.equal(pour.state, 'pouring');

  // First droplet spawned at 0.4 / 3 ≈ 0.133s and is falling.
  const droplet = pour.group.children[1];
  assert.equal(droplet.visible, true);
  const dropY = droplet.position.y;
  pour.update(0.05);
  assert.ok(droplet.position.y < dropY);

  pour.stop();
  assert.equal(pour.state, 'stopping');
  assert.equal(pour.pouring, false);
  pour.stop();
  assert.equal(pour.state, 'stopping');

  let done = false;
  let steps = 0;
  while (!done && steps < 200) {
    done = pour.update(0.05);
    steps++;
  }
  assert.equal(done, true);
  assert.equal(pour.state, 'done');
  assert.equal(pour.pouring, false);
  assert.ok(steps < 200);
  assert.ok(stream.scale.y < 0.05);
  assert.equal(pour.update(0.1), true);

  pour.reset();
  assert.equal(pour.state, 'idle');
  assert.equal(pour.pouring, false);
  assert.equal(pour.group.children[0].visible, false);
  assert.equal(pour.group.children[1].visible, false);

  // Auto-finish without stop().
  const auto = createLiquidPour({ duration: 0.2, droplets: 1 });
  auto.start();
  let autoDone = false;
  let autoSteps = 0;
  while (!autoDone && autoSteps < 200) {
    autoDone = auto.update(0.05);
    autoSteps++;
  }
  assert.equal(autoDone, true);
  assert.equal(auto.state, 'done');

  // Owned resources disposed only by dispose().
  const own = createLiquidPour({ droplets: 1 });
  const ownGeo = own.group.children[0].geometry;
  const ownMat = own.group.children[0].material;
  const ownGeoSpy = spyDispose(ownGeo);
  const ownMatSpy = spyDispose(ownMat);
  const parent = new THREE.Group();
  parent.add(own.group);
  own.dispose();
  assert.equal(parent.children.length, 0);
  assert.equal(ownGeoSpy.count, 1);
  assert.equal(ownMatSpy.count, 1);

  // Injected resources are never disposed.
  const sharedGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 6);
  const sharedMat = new THREE.MeshBasicMaterial({ color: 0x7a1830 });
  const sharedGeoSpy = spyDispose(sharedGeo);
  const sharedMatSpy = spyDispose(sharedMat);
  const injected = createLiquidPour({ geometry: sharedGeo, material: sharedMat, droplets: 1 });
  injected.start();
  injected.update(0.1);
  injected.dispose();
  assert.equal(sharedGeoSpy.count, 0);
  assert.equal(sharedMatSpy.count, 0);
});

test('burstPreset: all presets provide burst options and unknown falls back to collect', () => {
  const kinds = ['grape-red', 'grape-white', 'grape-gold', 'grape-special', 'bottle', 'cork', 'collect'];
  const numericKeys = ['count', 'speedMin', 'speedMax', 'lifeMin', 'lifeMax', 'gravity', 'drag', 'spread', 'intensity'];
  for (const kind of kinds) {
    const preset = burstPreset(kind);
    assert.ok(Array.isArray(preset.colors) && preset.colors.length > 0, `${kind} colors`);
    for (const key of numericKeys) assert.equal(typeof preset[key], 'number', `${kind}.${key}`);
    assert.ok(preset.speedMax > preset.speedMin);
    assert.ok(preset.lifeMax > preset.lifeMin);
    // Fresh object + fresh colors array per call.
    const before = preset.colors.length;
    preset.colors.push(0x000000);
    assert.equal(burstPreset(kind).colors.length, before);
  }
  assert.deepEqual(burstPreset('does-not-exist'), burstPreset('collect'));
  assert.notDeepEqual(burstPreset('grape-red').colors, burstPreset('grape-white').colors);
});

test('emitCollectBurst: no-op without burst, single call with merged overrides', () => {
  const origin = new THREE.Vector3(1, 2, 3);
  assert.equal(emitCollectBurst(null, origin), null);
  assert.equal(emitCollectBurst({}, origin), null);
  assert.equal(emitCollectBurst({ burst: 'nope' }, origin), null);

  let calls = 0;
  let received = null;
  const particles = {
    burst(o, opts) {
      calls += 1;
      received = { origin: o, options: opts };
    },
  };
  const presetBefore = burstPreset('collect').colors.slice();
  const merged = emitCollectBurst(particles, origin, {
    count: 30,
    colors: [0xffffff],
    intensity: 2.5,
    gravity: -12,
  });
  assert.equal(calls, 1);
  assert.equal(received.origin, origin);
  assert.equal(received.options.count, 30);
  assert.deepEqual(received.options.colors, [0xffffff]);
  assert.equal(received.options.intensity, 2.5);
  assert.equal(received.options.gravity, -12);
  assert.equal(received.options.spread, burstPreset('collect').spread);
  assert.deepEqual(merged, received.options);
  assert.deepEqual(burstPreset('collect').colors, presetBefore);

  emitCollectBurst(particles, origin, { kind: 'cork' });
  assert.equal(calls, 2);
  assert.deepEqual(received.options.colors, burstPreset('cork').colors);
  assert.equal(received.options.count, burstPreset('cork').count);
});
