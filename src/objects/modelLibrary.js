import { Box3, Group, LOD } from 'three';

export const DETAIL_BY_QUALITY = Object.freeze({
  high: 'high',
  medium: 'high',
  low: 'medium',
  minimal: 'low',
});

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const ANCHORS = new Set(['center', 'bottom']);

export function detailForQuality(level) {
  if (typeof level === 'string' && hasOwn(DETAIL_BY_QUALITY, level)) {
    return DETAIL_BY_QUALITY[level];
  }
  return 'high';
}

function validateModelName(name) {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new Error('Model name must be a non-empty string.');
  }
  return name;
}

function normalizeRotation(rotation) {
  if (rotation === undefined) return [0, 0, 0];
  if (!Array.isArray(rotation) || rotation.length !== 3) {
    throw new Error('GLB rotation must be an array of three finite numbers.');
  }
  const result = rotation.map((value) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error('GLB rotation must be an array of three finite numbers.');
    }
    return value;
  });
  return result;
}

function normalizeGLBDefinition(definition) {
  if (!definition || typeof definition !== 'object') {
    throw new Error('GLB definition must be an object.');
  }
  if (typeof definition.url !== 'string' || definition.url.trim().length === 0) {
    throw new Error('GLB definition requires a non-empty url.');
  }
  const scale = definition.scale === undefined ? 1 : definition.scale;
  if (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0) {
    throw new Error('GLB scale must be a positive finite number.');
  }
  const anchor = definition.anchor === undefined ? 'center' : definition.anchor;
  if (!ANCHORS.has(anchor)) {
    throw new Error('GLB anchor must be "center" or "bottom".');
  }
  const castShadow = definition.castShadow === undefined ? true : definition.castShadow;
  const receiveShadow = definition.receiveShadow === undefined ? false : definition.receiveShadow;
  if (typeof castShadow !== 'boolean' || typeof receiveShadow !== 'boolean') {
    throw new Error('GLB shadow flags must be booleans.');
  }
  const materials = definition.materials === undefined ? null : definition.materials;
  if (materials !== null && typeof materials !== 'function') {
    throw new Error('GLB materials recipe must be a function or null.');
  }
  return {
    type: 'glb',
    url: definition.url,
    scale,
    anchor,
    rotation: normalizeRotation(definition.rotation),
    castShadow,
    receiveShadow,
    materials,
  };
}

function normalizeDefinition(definition) {
  if (!definition || typeof definition !== 'object') {
    throw new Error('Model definition must be an object.');
  }
  if (definition.type === 'glb') return normalizeGLBDefinition(definition);
  if (definition.type === 'procedural') {
    if (typeof definition.create !== 'function') {
      throw new Error('Procedural definition requires a create(options) function.');
    }
    return { type: 'procedural', create: definition.create };
  }
  throw new Error('Model definition type must be "glb" or "procedural".');
}

function normalizeLoader(loader) {
  if (loader === null || loader === undefined) return null;
  if (typeof loader === 'function') return loader;
  if (
    typeof loader === 'object' &&
    (typeof loader.loadAsync === 'function' || typeof loader.load === 'function')
  ) {
    return loader;
  }
  throw new Error('loader must be a function or an object with loadAsync/load methods.');
}

function toError(error) {
  if (error instanceof Error) return error;
  if (typeof error === 'string' && error.length > 0) return new Error(error);
  return new Error(`Model load failed: ${String(error)}`);
}

function sceneFromGltf(gltf) {
  if (gltf?.scene?.isObject3D) return gltf.scene;
  if (gltf?.isObject3D) return gltf;
  return null;
}

async function loadDefaultGLB(url) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  return loader.loadAsync(url);
}

function createOwnedResources() {
  return {
    geometries: new Set(),
    materials: new Set(),
    textures: new Set(),
    tracked: false,
  };
}

function collectMaterialTextures(material, owned) {
  for (const key of Object.keys(material)) {
    const value = material[key];
    if (!value) continue;
    if (value.isTexture) {
      owned.textures.add(value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (item?.isTexture) owned.textures.add(item);
      }
    } else if (value.uniforms && typeof value.uniforms === 'object') {
      for (const uniform of Object.values(value.uniforms)) {
        const uniformValue = uniform?.value;
        if (uniformValue?.isTexture) {
          owned.textures.add(uniformValue);
        } else if (Array.isArray(uniformValue)) {
          for (const item of uniformValue) {
            if (item?.isTexture) owned.textures.add(item);
          }
        }
      }
    }
  }
}

function collectMaterial(material, owned) {
  if (!material || owned.materials.has(material)) return;
  owned.materials.add(material);
  collectMaterialTextures(material, owned);
}

function collectOwnedResources(root, owned) {
  if (!root || typeof root.traverse !== 'function') return;
  root.traverse((node) => {
    if (node.geometry) owned.geometries.add(node.geometry);
    if (Array.isArray(node.material)) {
      for (const material of node.material) collectMaterial(material, owned);
    } else if (node.material) {
      collectMaterial(node.material, owned);
    }
  });
}

function createModelLibrary({ loader = null, resources = null, autoUnload = false } = {}) {
  const injectedLoader = normalizeLoader(loader);
  const registry = new Map();
  const assets = new Map();
  const instanceSources = new WeakMap();
  const disposedResources = new WeakSet();
  const resourceTracker =
    resources && typeof resources === 'object' && typeof resources.add === 'function'
      ? resources
      : null;

  function trackOwned(owned) {
    if (!resourceTracker || owned.tracked) return;
    owned.tracked = true;
    for (const texture of owned.textures) resourceTracker.add(texture);
    for (const material of owned.materials) resourceTracker.add(material);
    for (const geometry of owned.geometries) resourceTracker.add(geometry);
  }

  function untrackOwned(owned) {
    if (!resourceTracker || !owned.tracked) return;
    const remove =
      typeof resourceTracker.remove === 'function'
        ? (item) => resourceTracker.remove(item)
        : typeof resourceTracker.delete === 'function'
          ? (item) => resourceTracker.delete(item)
          : null;
    if (!remove) return;
    for (const texture of owned.textures) remove(texture);
    for (const material of owned.materials) remove(material);
    for (const geometry of owned.geometries) remove(geometry);
  }

  function disposeResource(resource) {
    if (!resource || typeof resource.dispose !== 'function') return;
    if (disposedResources.has(resource)) return;
    disposedResources.add(resource);
    try {
      resource.dispose();
    } catch {
      /* disposal must not interrupt cleanup */
    }
  }

  function disposeOwned(owned) {
    if (!owned) return;
    untrackOwned(owned);
    for (const texture of owned.textures) disposeResource(texture);
    for (const material of owned.materials) disposeResource(material);
    for (const geometry of owned.geometries) disposeResource(geometry);
    owned.textures.clear();
    owned.materials.clear();
    owned.geometries.clear();
  }

  function ensureRegistered(name) {
    if (typeof name !== 'string' || !registry.has(name)) {
      throw new Error(`Model "${String(name)}" is not registered.`);
    }
    return registry.get(name);
  }

  function invokeLoader(url) {
    if (injectedLoader === null) {
      return loadDefaultGLB(url);
    }
    if (typeof injectedLoader === 'function') {
      try {
        return Promise.resolve(injectedLoader(url));
      } catch (error) {
        return Promise.reject(toError(error));
      }
    }
    if (typeof injectedLoader.loadAsync === 'function') {
      try {
        return Promise.resolve(injectedLoader.loadAsync(url));
      } catch (error) {
        return Promise.reject(toError(error));
      }
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const onLoad = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      const onError = (error) => {
        if (settled) return;
        settled = true;
        reject(toError(error));
      };
      try {
        injectedLoader.load(url, onLoad, onError);
      } catch (error) {
        onError(error);
      }
    });
  }

  function normalizeLoadedGLB(gltf, definition, name, owned) {
    const root = sceneFromGltf(gltf);
    if (!root) {
      throw new Error(`GLB model "${name}" did not provide an Object3D scene.`);
    }
    root.rotation.set(
      definition.rotation[0],
      definition.rotation[1],
      definition.rotation[2],
    );
    root.scale.setScalar(definition.scale);
    root.updateMatrixWorld(true);

    const box = new Box3().setFromObject(root);
    if (!box.isEmpty()) {
      const centerX = (box.min.x + box.max.x) / 2;
      const centerY = (box.min.y + box.max.y) / 2;
      const centerZ = (box.min.z + box.max.z) / 2;
      if (definition.anchor === 'bottom') {
        root.position.x -= centerX;
        root.position.y -= box.min.y;
        root.position.z -= centerZ;
      } else {
        root.position.x -= centerX;
        root.position.y -= centerY;
        root.position.z -= centerZ;
      }
      root.updateMatrixWorld(true);
    }

    root.traverse((node) => {
      node.castShadow = definition.castShadow;
      node.receiveShadow = definition.receiveShadow;
    });

    collectOwnedResources(root, owned);
    if (definition.materials) {
      for (const material of owned.materials) {
        definition.materials(material, { name, url: definition.url });
      }
      // The recipe may attach textures while tuning the shared material.
      for (const material of owned.materials) collectMaterialTextures(material, owned);
    }
    trackOwned(owned);
    return root;
  }

  function startEntry(name, definition) {
    const entry = {
      name,
      definition,
      state: 'loading',
      root: null,
      promise: null,
      refs: 0,
      owned: createOwnedResources(),
      cancelled: false,
    };
    assets.set(name, entry);

    let loadPromise;
    if (definition.type === 'procedural') {
      loadPromise = Promise.resolve().then(() => {
        if (entry.cancelled || assets.get(name) !== entry) {
          throw new Error(`Model "${name}" was unloaded before load completed.`);
        }
        const object = definition.create({});
        if (!object || !object.isObject3D) {
          throw new Error(`Procedural model "${name}" did not return an Object3D.`);
        }
        entry.root = object;
        entry.state = 'loaded';
        return object;
      });
    } else {
      loadPromise = invokeLoader(definition.url).then(
        (gltf) => {
          if (entry.cancelled || assets.get(name) !== entry) {
            const tempOwned = createOwnedResources();
            const root = sceneFromGltf(gltf);
            if (root) collectOwnedResources(root, tempOwned);
            disposeOwned(tempOwned);
            throw new Error(`Model "${name}" was unloaded before load completed.`);
          }
          const root = normalizeLoadedGLB(gltf, definition, name, entry.owned);
          entry.root = root;
          entry.state = 'loaded';
          return root;
        },
        (error) => {
          throw toError(error);
        },
      );
    }

    const guarded = loadPromise.catch((error) => {
      if (assets.get(name) === entry) assets.delete(name);
      if (entry.state === 'loading') entry.state = 'failed';
      if (definition.type === 'glb') disposeOwned(entry.owned);
      throw toError(error);
    });
    entry.promise = guarded;
    guarded.catch(() => {});
    return entry;
  }

  function register(name, definition) {
    validateModelName(name);
    if (registry.has(name) || assets.has(name)) {
      throw new Error(`Model "${name}" is already registered.`);
    }
    const normalized = normalizeDefinition(definition);
    registry.set(name, normalized);
    return normalized;
  }

  function registerGLB(name, definition) {
    validateModelName(name);
    if (registry.has(name) || assets.has(name)) {
      throw new Error(`Model "${name}" is already registered.`);
    }
    if (!definition || typeof definition !== 'object') {
      throw new Error('GLB definition must be an object.');
    }
    if (definition.type !== undefined && definition.type !== 'glb') {
      throw new Error('GLB definition type must be "glb".');
    }
    const normalized = normalizeGLBDefinition({ ...definition, type: 'glb' });
    registry.set(name, normalized);
    return normalized;
  }

  function names() {
    return [...registry.keys()];
  }

  function has(name) {
    return typeof name === 'string' && registry.has(name);
  }

  function load(name) {
    let definition;
    try {
      definition = ensureRegistered(name);
    } catch (error) {
      return Promise.reject(error);
    }
    const existing = assets.get(name);
    if (existing && existing.definition === definition) {
      return existing.promise;
    }
    return startEntry(name, definition).promise;
  }

  async function acquire(name) {
    const root = await load(name);
    const entry = assets.get(name);
    if (!entry || entry.root !== root) {
      throw new Error(`Model "${name}" was unloaded before it could be acquired.`);
    }
    entry.refs += 1;
    return root;
  }

  function release(name) {
    const entry = assets.get(name);
    if (!entry) return false;
    if (entry.refs > 0) entry.refs -= 1;
    if (autoUnload && entry.refs === 0) {
      unload(name);
      return true;
    }
    return false;
  }

  function unload(name) {
    const entry = assets.get(name);
    if (!entry) return false;
    assets.delete(name);
    entry.cancelled = true;
    if (entry.state === 'loading') {
      entry.state = 'unloading';
      return true;
    }
    entry.state = 'unloaded';
    disposeOwned(entry.owned);
    entry.root = null;
    return true;
  }

  function dispose() {
    for (const entry of [...assets.values()]) {
      unload(entry.name);
    }
    assets.clear();
    registry.clear();
  }

  function stats() {
    let loaded = 0;
    let pending = 0;
    let refs = 0;
    for (const entry of assets.values()) {
      if (entry.state === 'loaded') loaded += 1;
      else if (entry.state === 'loading') pending += 1;
      refs += entry.refs;
    }
    return {
      registered: registry.size,
      loaded,
      pending,
      refs,
    };
  }

  function trackSource(object, meta) {
    if (object && typeof object === 'object') instanceSources.set(object, meta);
  }

  function releaseInstanceMeta(meta) {
    if (!meta || meta.released) return false;
    meta.released = true;
    for (const trackedName of meta.glbNames.splice(0)) {
      release(trackedName);
    }
    return true;
  }

  function disposeInstance(object) {
    let current = object;
    while (current) {
      const meta = instanceSources.get(current);
      if (meta) return releaseInstanceMeta(meta);
      current = current.parent;
    }
    return false;
  }

  function createGLBInstance(name, options) {
    const group = new Group();
    group.userData.modelSource = 'glb';
    group.userData.modelName = name;
    const meta = { glbNames: [], released: false };
    trackSource(group, meta);

    let acquisition;
    try {
      acquisition = acquire(name);
    } catch (error) {
      acquisition = Promise.reject(error);
    }
    const ready = acquisition
      .then((root) => {
        meta.glbNames.push(name);
        if (meta.released) {
          meta.glbNames.pop();
          release(name);
          return null;
        }
        let clone;
        try {
          clone = root.clone(true);
        } catch (error) {
          meta.glbNames.pop();
          release(name);
          throw error;
        }
        group.add(clone);
        if (typeof options.onLoaded === 'function') options.onLoaded(group);
        return group;
      })
      .catch((error) => {
        if (typeof options.onError === 'function') options.onError(error);
        return null;
      });
    group.userData.ready = ready;
    return group;
  }

  function createProceduralInstance(name, definition, options) {
    const group = new Group();
    group.userData.modelSource = 'procedural';
    group.userData.modelName = name;
    try {
      const object = definition.create(options);
      if (!object || !object.isObject3D) {
        throw new Error(`Procedural model "${name}" did not return an Object3D.`);
      }
      group.add(object);
      group.userData.ready = Promise.resolve(group);
    } catch (error) {
      if (typeof options.onError === 'function') options.onError(error);
      group.userData.ready = Promise.resolve(null);
    }
    return group;
  }

  function create(name, options = {}) {
    const definition = ensureRegistered(name);
    const opts = options && typeof options === 'object' ? options : {};
    if (definition.type === 'glb') return createGLBInstance(name, opts);
    return createProceduralInstance(name, definition, opts);
  }

  function copyHybridFields(outer, fallback, options) {
    if (fallback.userData && typeof fallback.userData === 'object') {
      Object.assign(outer.userData, fallback.userData);
    }
    if (options.userData && typeof options.userData === 'object') {
      Object.assign(outer.userData, options.userData);
    }
    if (options.kind !== undefined) outer.userData.kind = options.kind;
    if (Array.isArray(options.copyFields)) {
      for (const field of options.copyFields) {
        if (typeof field === 'string' && field in fallback) outer[field] = fallback[field];
      }
    } else if (options.copyFields && typeof options.copyFields === 'object') {
      for (const [field, value] of Object.entries(options.copyFields)) {
        outer[field] = value;
      }
    }
  }

  function createHybrid(input = {}) {
    const { procedural, glb, options = {} } = input && typeof input === 'object' ? input : {};
    const opts = options && typeof options === 'object' ? options : {};
    const fallback = typeof procedural === 'function' ? procedural(opts) : procedural;
    if (!fallback || !fallback.isObject3D) {
      throw new Error('createHybrid requires a procedural factory or Object3D.');
    }

    const outer = new Group();
    outer.add(fallback);
    copyHybridFields(outer, fallback, opts);
    outer.userData.modelSource = 'procedural';
    if (typeof glb === 'string') outer.userData.modelName = glb;
    const meta = { glbNames: [], released: false };
    trackSource(outer, meta);

    if (typeof glb !== 'string' || !registry.has(glb)) {
      const reason = new Error(`GLB model "${String(glb)}" is not registered.`);
      outer.userData.ready = Promise.resolve(outer);
      if (typeof opts.onFallback === 'function') opts.onFallback(outer, reason);
      return outer;
    }

    let acquisition;
    try {
      acquisition = acquire(glb);
    } catch (error) {
      acquisition = Promise.reject(error);
    }
    const ready = acquisition
      .then((root) => {
        meta.glbNames.push(glb);
        if (meta.released) {
          meta.glbNames.pop();
          release(glb);
          return outer;
        }
        let clone;
        try {
          clone = root.clone(true);
        } catch (error) {
          meta.glbNames.pop();
          release(glb);
          throw error;
        }
        outer.remove(fallback);
        outer.add(clone);
        outer.userData.modelSource = 'glb';
        if (typeof opts.onLoaded === 'function') opts.onLoaded(outer);
        return outer;
      })
      .catch((error) => {
        if (typeof opts.onError === 'function') opts.onError(error);
        if (typeof opts.onFallback === 'function') opts.onFallback(outer, error);
        return outer;
      });
    outer.userData.ready = ready;
    return outer;
  }

  return {
    register,
    registerGLB,
    names,
    has,
    load,
    create,
    createHybrid,
    acquire,
    release,
    unload,
    dispose,
    stats,
    disposeInstance,
  };
}

export function createModelLOD(levels, { hysteresis = 0.08 } = {}) {
  if (!Array.isArray(levels) || levels.length === 0) {
    throw new Error('createModelLOD requires a non-empty array of levels.');
  }
  if (typeof hysteresis !== 'number' || !Number.isFinite(hysteresis) || hysteresis < 0) {
    throw new Error('LOD hysteresis must be a non-negative finite number.');
  }
  const normalized = levels.map((level) => {
    if (!level || typeof level !== 'object') {
      throw new Error('Each LOD level must be an object with an object and distance.');
    }
    if (!level.object || !level.object.isObject3D) {
      throw new Error('Each LOD level requires an Object3D as "object".');
    }
    const distance = level.distance === undefined ? 0 : level.distance;
    if (typeof distance !== 'number' || !Number.isFinite(distance) || distance < 0) {
      throw new Error('LOD distances must be finite non-negative numbers.');
    }
    return { object: level.object, distance };
  });
  normalized.sort((a, b) => a.distance - b.distance);

  const lod = new LOD();
  for (const level of normalized) {
    lod.addLevel(level.object, level.distance, hysteresis);
  }
  return lod;
}

export { createModelLibrary };
