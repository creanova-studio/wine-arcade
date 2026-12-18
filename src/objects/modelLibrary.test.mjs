import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Box3,
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Texture,
} from 'three';

import {
  DETAIL_BY_QUALITY,
  detailForQuality,
  createModelLibrary,
  createModelLOD,
} from './modelLibrary.js';

function spyDispose(object) {
  const counter = { count: 0 };
  const original = typeof object.dispose === 'function' ? object.dispose.bind(object) : null;
  object.dispose = () => {
    counter.count += 1;
    original?.();
  };
  return counter;
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeAsset({
  width = 2,
  height = 4,
  position = [0, 0, 0],
  sharedMaterial = true,
} = {}) {
  const geometry = new BoxGeometry(width, height, width);
  const texture = new Texture();
  const material = new MeshStandardMaterial({ map: texture });
  const object = new Group();
  object.add(new Mesh(geometry, material));
  if (sharedMaterial) {
    const second = new Mesh(geometry, material);
    second.position.x = width;
    object.add(second);
  }
  return {
    gltf: { scene: object },
    scene: object,
    geometry,
    material,
    texture,
    geometryDispose: spyDispose(geometry),
    materialDispose: spyDispose(material),
    textureDispose: spyDispose(texture),
  };
}

function findMesh(root) {
  let found = null;
  root.traverse((node) => {
    if (!found && node.isMesh) found = node;
  });
  return found;
}

test('detailForQuality maps performance tiers and falls back to high', () => {
  assert.deepEqual(DETAIL_BY_QUALITY, {
    high: 'high',
    medium: 'high',
    low: 'medium',
    minimal: 'low',
  });
  assert.equal(detailForQuality('high'), 'high');
  assert.equal(detailForQuality('medium'), 'high');
  assert.equal(detailForQuality('low'), 'medium');
  assert.equal(detailForQuality('minimal'), 'low');
  assert.equal(detailForQuality('unknown'), 'high');
  assert.equal(detailForQuality(null), 'high');
  assert.equal(detailForQuality(undefined), 'high');
  assert.equal(detailForQuality('toString'), 'high');
});

test('registration validates names and definitions without mutating registry on failure', () => {
  const lib = createModelLibrary({ loader: async () => makeAsset().gltf });
  const create = () => new Group();

  for (const badName of ['', '   ', null, undefined, 42, {}]) {
    assert.throws(() => lib.register(badName, { type: 'procedural', create }), Error);
    assert.throws(() => lib.registerGLB(badName, { url: 'a.glb' }), Error);
  }
  assert.equal(lib.names().length, 0);

  const invalidDefinitions = [
    null,
    {},
    { type: 'missing' },
    { type: 'procedural' },
    { type: 'procedural', create: 'nope' },
    { type: 'glb' },
    { type: 'glb', url: '' },
    { type: 'glb', url: 'x.glb', anchor: 'top' },
    { type: 'glb', url: 'x.glb', scale: 0 },
    { type: 'glb', url: 'x.glb', scale: -1 },
    { type: 'glb', url: 'x.glb', scale: Infinity },
    { type: 'glb', url: 'x.glb', rotation: [0, 0] },
    { type: 'glb', url: 'x.glb', rotation: [0, 0, NaN] },
    { type: 'glb', url: 'x.glb', castShadow: 'yes' },
    { type: 'glb', url: 'x.glb', receiveShadow: 1 },
    { type: 'glb', url: 'x.glb', materials: 'bad' },
  ];
  for (const def of invalidDefinitions) {
    assert.throws(() => lib.register('invalid', def), Error);
  }
  assert.equal(lib.names().length, 0);

  lib.register('proc', { type: 'procedural', create });
  lib.registerGLB('glb', { url: 'model.glb' });
  assert.equal(lib.has('proc'), true);
  assert.equal(lib.has('glb'), true);
  assert.equal(lib.has('missing'), false);
  assert.deepEqual(lib.names(), ['proc', 'glb']);

  assert.throws(() => lib.register('proc', { type: 'procedural', create }), Error);
  assert.throws(() => lib.registerGLB('glb', { url: 'other.glb' }), Error);
  assert.deepEqual(lib.names(), ['proc', 'glb']);
});

test('createModelLibrary rejects an unsupported loader object', () => {
  assert.throws(() => createModelLibrary({ loader: {} }), Error);
  assert.throws(() => createModelLibrary({ loader: 'bad' }), Error);
});

test('procedural create runs immediately and forwards options', async () => {
  const lib = createModelLibrary();
  let receivedOptions = null;
  const inner = new Group();
  inner.userData.kind = 'procedural-kind';
  lib.register('proc', {
    type: 'procedural',
    create(options) {
      receivedOptions = options;
      return inner;
    },
  });

  const options = { seed: 9 };
  const instance = lib.create('proc', options);
  assert.equal(instance.isGroup, true);
  assert.equal(instance.userData.modelSource, 'procedural');
  assert.equal(receivedOptions, options);
  assert.equal(instance.children[0], inner);
  assert.equal(await instance.userData.ready, instance);
  assert.equal(lib.stats().refs, 0);
});

test('load deduplicates concurrent invocations and resolves one shared normalized root', async () => {
  const pending = deferred();
  let calls = 0;
  const asset = makeAsset();
  const lib = createModelLibrary({
    loader: (url) => {
      calls += 1;
      assert.equal(url, 'grape.glb');
      return pending.promise;
    },
  });
  lib.registerGLB('grape', { url: 'grape.glb' });

  const first = lib.load('grape');
  const second = lib.load('grape');
  assert.equal(first, second);
  assert.equal(calls, 1);
  assert.deepEqual(lib.stats(), { registered: 1, loaded: 0, pending: 1, refs: 0 });

  pending.resolve(asset.gltf);
  const [rootA, rootB] = await Promise.all([first, second]);
  assert.equal(rootA, rootB);
  assert.equal(rootA, asset.scene);
  assert.equal(calls, 1);
  assert.deepEqual(lib.stats(), { registered: 1, loaded: 1, pending: 0, refs: 0 });

  assert.equal(await lib.load('grape'), rootA);
  assert.equal(calls, 1);
});

test('GLB normalization applies scale, rotation, anchor and shadow flags', async () => {
  let asset;
  const lib = createModelLibrary({
    loader: async () => {
      asset = makeAsset({ width: 2, height: 4 });
      return asset.gltf;
    },
  });
  lib.registerGLB('bottom', {
    url: 'bottom.glb',
    scale: 2,
    anchor: 'bottom',
    rotation: [0, Math.PI / 2, 0],
    castShadow: false,
    receiveShadow: true,
  });
  const root = await lib.load('bottom');
  assert.equal(root.scale.x, 2);
  assert.equal(root.scale.y, 2);
  assert.equal(root.scale.z, 2);
  assert.ok(Math.abs(root.rotation.y - Math.PI / 2) < 1e-9);
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root);
  assert.ok(Math.abs(box.min.y) < 1e-6);
  assert.ok(Math.abs(box.min.x + box.max.x) < 1e-6);
  assert.ok(Math.abs(box.min.z + box.max.z) < 1e-6);
  root.traverse((node) => {
    assert.equal(node.castShadow, false);
    assert.equal(node.receiveShadow, true);
  });

  const centerLib = createModelLibrary({
    loader: async () => makeAsset({ width: 2, height: 4 }).gltf,
  });
  centerLib.registerGLB('center', { url: 'center.glb', scale: 0.5 });
  const centerRoot = await centerLib.load('center');
  centerRoot.updateMatrixWorld(true);
  const centerBox = new Box3().setFromObject(centerRoot);
  assert.ok(Math.abs(centerBox.min.x + centerBox.max.x) < 1e-6);
  assert.ok(Math.abs(centerBox.min.y + centerBox.max.y) < 1e-6);
  assert.ok(Math.abs(centerBox.min.z + centerBox.max.z) < 1e-6);
  assert.ok(Math.abs(centerBox.max.y - centerBox.min.y - 2) < 1e-6);
});

test('material recipe runs once per unique shared material at load time', async () => {
  const asset = makeAsset();
  const seen = [];
  const lib = createModelLibrary({
    loader: async () => asset.gltf,
  });
  lib.registerGLB('styled', {
    url: 'styled.glb',
    materials: (material) => {
      seen.push(material);
      material.name = 'styled-shared';
    },
  });
  const root = await lib.load('styled');
  assert.equal(seen.length, 1);
  assert.equal(seen[0], asset.material);
  assert.equal(asset.material.name, 'styled-shared');

  const first = lib.create('styled');
  const second = lib.create('styled');
  await Promise.all([first.userData.ready, second.userData.ready]);
  assert.equal(lib.stats().loaded, 1);
  const meshA = findMesh(first);
  const meshB = findMesh(second);
  assert.notEqual(meshA, meshB);
  assert.equal(meshA.material, meshB.material);
  assert.equal(meshA.material, asset.material);
  assert.equal(meshA.material.name, 'styled-shared');
  assert.equal(meshA.geometry, meshB.geometry);
  assert.equal(meshA.geometry, asset.geometry);
  assert.equal(meshA.material.map, asset.texture);
  assert.equal(seen.length, 1);
  lib.dispose();
});

test('create clones GLB instances with shared geometry/material/texture', async () => {
  const asset = makeAsset();
  let calls = 0;
  const lib = createModelLibrary({
    loader: async () => {
      calls += 1;
      return asset.gltf;
    },
  });
  lib.registerGLB('bottle', { url: 'bottle.glb', anchor: 'bottom' });

  const first = lib.create('bottle');
  const second = lib.create('bottle');
  assert.equal(first.isGroup, true);
  assert.equal(first.userData.modelSource, 'glb');
  assert.equal(first.children.length, 0);
  assert.equal(calls, 1);

  const [readyA, readyB] = await Promise.all([
    first.userData.ready,
    second.userData.ready,
  ]);
  assert.equal(readyA, first);
  assert.equal(readyB, second);
  assert.equal(first.children.length, 1);
  assert.equal(second.children.length, 1);
  assert.notEqual(first.children[0], second.children[0]);

  const meshA = findMesh(first);
  const meshB = findMesh(second);
  assert.notEqual(meshA, meshB);
  assert.equal(meshA.geometry, meshB.geometry);
  assert.equal(meshA.material, meshB.material);
  assert.equal(meshA.material.map, meshB.material.map);
  assert.equal(lib.stats().refs, 2);
  lib.dispose();
});

test('GLB create failure calls onError, leaves empty group, and handles rejection', async () => {
  const failure = new Error('missing asset');
  const lib = createModelLibrary({
    loader: async () => {
      throw failure;
    },
  });
  lib.registerGLB('broken', { url: 'broken.glb' });
  let received = null;
  const instance = lib.create('broken', {
    onError: (error) => {
      received = error;
    },
  });
  const ready = await instance.userData.ready;
  assert.equal(ready, null);
  assert.equal(received, failure);
  assert.equal(instance.children.length, 0);
  assert.equal(instance.userData.modelSource, 'glb');
  assert.deepEqual(lib.stats(), { registered: 1, loaded: 0, pending: 0, refs: 0 });
});

test('loader injection supports function, loadAsync, and callback load with normalized errors', async () => {
  const asset = makeAsset();

  const functionLib = createModelLibrary({
    loader: () => Promise.resolve(asset.gltf),
  });
  functionLib.registerGLB('fn', { url: 'fn.glb' });
  assert.equal(await functionLib.load('fn'), asset.scene);

  const asyncCalls = [];
  const asyncLib = createModelLibrary({
    loader: {
      async loadAsync(url) {
        asyncCalls.push(url);
        return asset.gltf;
      },
    },
  });
  asyncLib.registerGLB('async', { url: 'async.glb' });
  assert.equal(await asyncLib.load('async'), asset.scene);
  assert.deepEqual(asyncCalls, ['async.glb']);

  const callbackCalls = [];
  const callbackLib = createModelLibrary({
    loader: {
      load(url, onLoad, onError) {
        callbackCalls.push(url);
        queueMicrotask(() => onLoad(asset.gltf));
      },
    },
  });
  callbackLib.registerGLB('callback', { url: 'callback.glb' });
  assert.equal(await callbackLib.load('callback'), asset.scene);
  assert.deepEqual(callbackCalls, ['callback.glb']);

  const throwingLib = createModelLibrary({
    loader: () => {
      throw new Error('sync throw');
    },
  });
  throwingLib.registerGLB('throwing', { url: 'throwing.glb' });
  await assert.rejects(throwingLib.load('throwing'), /sync throw/);
  assert.deepEqual(throwingLib.stats(), { registered: 1, loaded: 0, pending: 0, refs: 0 });

  const failingCallbackLib = createModelLibrary({
    loader: {
      load(url, onLoad, onError) {
        onError('callback failure');
      },
    },
  });
  failingCallbackLib.registerGLB('failing', { url: 'failing.glb' });
  await assert.rejects(failingCallbackLib.load('failing'), /callback failure/);
  assert.equal(failingCallbackLib.stats().pending, 0);
});

test('acquire/release refcounts control unload only when autoUnload is enabled', async () => {
  const asset = makeAsset();
  const lib = createModelLibrary({
    loader: async () => asset.gltf,
  });
  lib.registerGLB('barrel', { url: 'barrel.glb' });

  const root = await lib.acquire('barrel');
  assert.equal(root, asset.scene);
  assert.deepEqual(lib.stats(), { registered: 1, loaded: 1, pending: 0, refs: 1 });
  await lib.acquire('barrel');
  assert.equal(lib.stats().refs, 2);

  lib.release('barrel');
  assert.equal(lib.stats().refs, 1);
  assert.equal(lib.stats().loaded, 1);
  lib.release('barrel');
  assert.equal(lib.stats().refs, 0);
  assert.equal(lib.stats().loaded, 1);

  assert.equal(asset.geometryDispose.count, 0);
  assert.equal(asset.materialDispose.count, 0);
  assert.equal(asset.textureDispose.count, 0);

  lib.unload('barrel');
  assert.deepEqual(lib.stats(), { registered: 1, loaded: 0, pending: 0, refs: 0 });
  assert.equal(asset.geometryDispose.count, 1);
  assert.equal(asset.materialDispose.count, 1);
  assert.equal(asset.textureDispose.count, 1);

  lib.unload('barrel');
  lib.release('barrel');
  lib.dispose();
  assert.equal(asset.geometryDispose.count, 1);
  assert.equal(asset.materialDispose.count, 1);
  assert.equal(asset.textureDispose.count, 1);
});

test('autoUnload unloads exactly once when refs reach zero', async () => {
  const asset = makeAsset();
  const lib = createModelLibrary({
    loader: async () => asset.gltf,
    autoUnload: true,
  });
  lib.registerGLB('glass', { url: 'glass.glb' });

  await lib.acquire('glass');
  await lib.acquire('glass');
  assert.equal(lib.stats().refs, 2);

  lib.release('glass');
  assert.equal(lib.stats().refs, 1);
  assert.equal(lib.stats().loaded, 1);
  assert.equal(asset.geometryDispose.count, 0);

  lib.release('glass');
  assert.deepEqual(lib.stats(), { registered: 1, loaded: 0, pending: 0, refs: 0 });
  assert.equal(asset.geometryDispose.count, 1);
  assert.equal(asset.materialDispose.count, 1);
  assert.equal(asset.textureDispose.count, 1);

  lib.dispose();
  assert.equal(asset.geometryDispose.count, 1);
});

test('disposeInstance releases one tracked reference without disposing shared resources', async () => {
  const asset = makeAsset();
  const lib = createModelLibrary({
    loader: async () => asset.gltf,
  });
  lib.registerGLB('crate', { url: 'crate.glb' });

  const first = lib.create('crate');
  const second = lib.create('crate');
  await Promise.all([first.userData.ready, second.userData.ready]);
  assert.equal(lib.stats().refs, 2);

  lib.disposeInstance(first);
  assert.equal(lib.stats().refs, 1);
  assert.equal(lib.stats().loaded, 1);
  assert.equal(asset.geometryDispose.count, 0);
  assert.equal(asset.materialDispose.count, 0);
  assert.equal(asset.textureDispose.count, 0);

  lib.disposeInstance(first);
  assert.equal(lib.stats().refs, 1);

  lib.disposeInstance(findMesh(second));
  assert.equal(lib.stats().refs, 0);
  assert.equal(lib.stats().loaded, 1);
  assert.equal(asset.geometryDispose.count, 0);

  lib.unload('crate');
  assert.equal(asset.geometryDispose.count, 1);
  assert.equal(asset.materialDispose.count, 1);
  assert.equal(asset.textureDispose.count, 1);
});

test('unloading a pending load releases resources and removes the pending asset', async () => {
  const pending = deferred();
  const asset = makeAsset();
  const lib = createModelLibrary({
    loader: () => pending.promise,
  });
  lib.registerGLB('late', { url: 'late.glb' });
  const promise = lib.load('late');
  assert.equal(lib.stats().pending, 1);
  lib.unload('late');
  assert.equal(lib.stats().pending, 0);

  pending.resolve(asset.gltf);
  await assert.rejects(promise, /unloaded/);
  assert.equal(asset.geometryDispose.count, 1);
  assert.equal(asset.materialDispose.count, 1);
  assert.equal(asset.textureDispose.count, 1);
  assert.deepEqual(lib.stats(), { registered: 1, loaded: 0, pending: 0, refs: 0 });
});

test('dispose unloads all assets and clears the registry', async () => {
  const first = makeAsset();
  const second = makeAsset();
  let call = 0;
  const lib = createModelLibrary({
    loader: async () => {
      call += 1;
      return call === 1 ? first.gltf : second.gltf;
    },
  });
  lib.registerGLB('first', { url: 'first.glb' });
  lib.registerGLB('second', { url: 'second.glb' });
  await lib.acquire('first');
  await lib.acquire('second');
  assert.deepEqual(lib.stats(), { registered: 2, loaded: 2, pending: 0, refs: 2 });

  lib.dispose();
  assert.deepEqual(lib.stats(), { registered: 0, loaded: 0, pending: 0, refs: 0 });
  assert.deepEqual(lib.names(), []);
  assert.equal(lib.has('first'), false);
  assert.equal(lib.has('second'), false);
  assert.equal(first.geometryDispose.count, 1);
  assert.equal(first.materialDispose.count, 1);
  assert.equal(first.textureDispose.count, 1);
  assert.equal(second.geometryDispose.count, 1);
  assert.equal(second.materialDispose.count, 1);
  assert.equal(second.textureDispose.count, 1);

  lib.dispose();
  assert.equal(first.geometryDispose.count, 1);
  assert.equal(second.geometryDispose.count, 1);
});

test('createHybrid keeps procedural fallback and swaps to GLB clone preserving identity/kind/fields', async () => {
  const asset = makeAsset();
  const fallbackGeometry = new BoxGeometry(1, 1, 1);
  const fallbackMaterial = new MeshStandardMaterial();
  const fallbackGeometryDispose = spyDispose(fallbackGeometry);
  const fallbackMaterialDispose = spyDispose(fallbackMaterial);
  const fallbackMesh = new Mesh(fallbackGeometry, fallbackMaterial);
  const fallbackGroup = new Group();
  fallbackGroup.name = 'fallback';
  fallbackGroup.userData.kind = 'grapes-red';
  fallbackGroup.userData.emitter = 0.9;
  fallbackGroup.userData.radius = 0.58;
  fallbackGroup.add(fallbackMesh);

  const lib = createModelLibrary({
    loader: async () => asset.gltf,
  });
  lib.registerGLB('grape-glb', { url: 'grape.glb' });
  let receivedOptions = null;
  const events = [];
  const hybrid = lib.createHybrid({
    procedural: (options) => {
      receivedOptions = options;
      return fallbackGroup;
    },
    glb: 'grape-glb',
    options: {
      marker: 7,
      onLoaded: (group) => events.push(['loaded', group]),
      onFallback: (group) => events.push(['fallback', group]),
    },
  });

  assert.equal(hybrid.isGroup, true);
  assert.equal(receivedOptions.marker, 7);
  assert.equal(hybrid.userData.kind, 'grapes-red');
  assert.equal(hybrid.userData.emitter, 0.9);
  assert.equal(hybrid.userData.radius, 0.58);
  assert.equal(findMesh(hybrid), fallbackMesh);
  assert.equal(lib.stats().refs, 0);

  const identity = hybrid;
  const ready = await hybrid.userData.ready;
  assert.equal(ready, hybrid);
  assert.equal(hybrid, identity);
  assert.equal(hybrid.userData.kind, 'grapes-red');
  assert.equal(hybrid.userData.emitter, 0.9);
  assert.equal(hybrid.userData.radius, 0.58);
  assert.equal(events.length, 1);
  assert.equal(events[0][0], 'loaded');
  assert.equal(events[0][1], hybrid);
  assert.equal(fallbackGroup.parent, null);

  const glbMesh = findMesh(hybrid);
  assert.notEqual(glbMesh, fallbackMesh);
  assert.equal(glbMesh.geometry, asset.geometry);
  assert.equal(glbMesh.material, asset.material);
  assert.equal(lib.stats().refs, 1);

  lib.disposeInstance(hybrid);
  assert.equal(lib.stats().refs, 0);
  assert.equal(lib.stats().loaded, 1);
  assert.equal(asset.geometryDispose.count, 0);
  assert.equal(asset.materialDispose.count, 0);
  assert.equal(asset.textureDispose.count, 0);
  assert.equal(fallbackGeometryDispose.count, 0);
  assert.equal(fallbackMaterialDispose.count, 0);
  lib.disposeInstance(hybrid);
  assert.equal(lib.stats().refs, 0);

  lib.unload('grape-glb');
  assert.equal(asset.geometryDispose.count, 1);
  assert.equal(asset.materialDispose.count, 1);
  assert.equal(asset.textureDispose.count, 1);
  assert.equal(fallbackGeometryDispose.count, 0);
  assert.equal(fallbackMaterialDispose.count, 0);
});

test('createHybrid accepts a prebuilt Object3D and keeps fallback for missing registration', async () => {
  const fallbackMesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  const fallback = new Group();
  fallback.userData.kind = 'prebuilt-kind';
  fallback.add(fallbackMesh);
  let loaderCalls = 0;
  const lib = createModelLibrary({
    loader: async () => {
      loaderCalls += 1;
      return makeAsset().gltf;
    },
  });
  let fallbackCalls = 0;
  let fallbackGroup = null;
  let fallbackReason = null;
  const hybrid = lib.createHybrid({
    procedural: fallback,
    glb: 'missing-glb',
    options: {
      onFallback: (group, reason) => {
        fallbackCalls += 1;
        fallbackGroup = group;
        fallbackReason = reason;
      },
    },
  });
  assert.equal(hybrid.userData.kind, 'prebuilt-kind');
  assert.equal(findMesh(hybrid), fallbackMesh);
  assert.equal(loaderCalls, 0);
  assert.equal(fallbackCalls, 1);
  assert.equal(fallbackGroup, hybrid);
  assert.ok(fallbackReason);
  assert.equal(await hybrid.userData.ready, hybrid);
  assert.equal(findMesh(hybrid), fallbackMesh);
});

test('createHybrid keeps fallback and reports errors when GLB loading fails', async () => {
  const failure = new Error('hybrid glb failed');
  const lib = createModelLibrary({
    loader: async () => {
      throw failure;
    },
  });
  lib.registerGLB('broken-glb', { url: 'broken.glb' });
  const fallbackMesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  const fallback = new Group();
  fallback.userData.kind = 'fallback-kind';
  fallback.add(fallbackMesh);
  const seen = { errors: [], fallbacks: 0 };
  const hybrid = lib.createHybrid({
    procedural: fallback,
    glb: 'broken-glb',
    options: {
      onError: (error) => seen.errors.push(error),
      onFallback: () => {
        seen.fallbacks += 1;
      },
    },
  });
  assert.equal(await hybrid.userData.ready, hybrid);
  assert.equal(hybrid.userData.kind, 'fallback-kind');
  assert.equal(findMesh(hybrid), fallbackMesh);
  assert.deepEqual(seen.errors, [failure]);
  assert.equal(seen.fallbacks, 1);
  assert.equal(lib.stats().refs, 0);
  assert.equal(lib.stats().loaded, 0);
});

test('createModelLOD sorts levels and validates input', () => {
  const near = new Group();
  const mid = new Group();
  const far = new Group();

  for (const badLevels of [
    undefined,
    null,
    [],
    'nope',
    [{}],
    [{ object: near, distance: -1 }],
    [{ object: near, distance: NaN }],
    [{ object: near, distance: Infinity }],
    [{ object: near, distance: 'far' }],
  ]) {
    assert.throws(() => createModelLOD(badLevels), Error);
  }
  assert.throws(() => createModelLOD([{ object: near }], { hysteresis: -0.1 }), Error);
  assert.throws(() => createModelLOD([{ object: near }], { hysteresis: NaN }), Error);

  const input = [
    { object: far, distance: 30 },
    { object: near, distance: 0 },
    { object: mid, distance: 15 },
  ];
  const lod = createModelLOD(input);
  assert.equal(lod.isLOD, true);
  assert.deepEqual(lod.levels.map((level) => level.object), [near, mid, far]);
  assert.deepEqual(lod.levels.map((level) => level.distance), [0, 15, 30]);
  assert.ok(lod.levels.every((level) => level.hysteresis === 0.08));
  assert.equal(input[0].object, far);
  assert.ok(lod.children.includes(near));
  assert.ok(lod.children.includes(mid));
  assert.ok(lod.children.includes(far));

  const custom = createModelLOD(
    [{ object: near }, { object: mid, distance: 8 }],
    { hysteresis: 0.25 },
  );
  assert.deepEqual(custom.levels.map((level) => level.distance), [0, 8]);
  assert.ok(custom.levels.every((level) => level.hysteresis === 0.25));
});
