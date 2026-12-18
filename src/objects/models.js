import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, buildTexture, buildNormalMap, buildAoMap } from './textures.js';
import { mulberry32 } from '../core/utils.js';

// ---------------------------------------------------------------------------
// Shared procedural textures, materials and geometries. They are created once
// and reused across sessions so the totem never grows its GPU footprint while
// games are created and destroyed.
// ---------------------------------------------------------------------------
const texCache = new Map();
const normalCache = new Map();
const aoCache = new Map();
const matCache = new Map();
const geoCache = new Map();

const MODEL_DETAIL_LEVELS = ['high', 'medium', 'low'];
let modelDetail = 'high';

export function getModelDetail() {
  return modelDetail;
}

export function setModelDetail(level) {
  if (!MODEL_DETAIL_LEVELS.includes(level)) {
    throw new Error(`Invalid model detail: ${String(level)}`);
  }
  modelDetail = level;
  return modelDetail;
}

export function tex(name) {
  if (!texCache.has(name)) texCache.set(name, buildTexture(name, null));
  return texCache.get(name);
}

export function normalTex(name) {
  if (!normalCache.has(name)) {
    const map = buildNormalMap(name);
    map.channel = 0;
    normalCache.set(name, map);
  }
  return normalCache.get(name);
}

export function aoTex(name) {
  if (!aoCache.has(name)) {
    const map = buildAoMap(name);
    // Three r187 resolves map.channel through WebGLPrograms.getChannel():
    // channel 0 maps to the existing `uv` attribute, so no second UV set is
    // needed on the shared geometries.
    map.channel = 0;
    aoCache.set(name, map);
  }
  return aoCache.get(name);
}

function cachedMat(key, make) {
  if (!matCache.has(key)) matCache.set(key, make());
  return matCache.get(key);
}

function cachedGeo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}

// High-detail geometry keeps the historical cache keys; lower tiers get their
// own entries whenever their tessellation/detail differs.
function detailKey(base) {
  return modelDetail === 'high' ? base : `${base}:${modelDetail}`;
}

function cachedDetailGeo(base, make) {
  const detail = modelDetail;
  return cachedGeo(detailKey(base), () => make(detail));
}

// Materials are scoped by detail tier so high/medium/low never share a
// mismatched material instance. High keeps the historical bare keys.
function matKey(key) {
  return modelDetail === 'high' ? key : `${key}:${modelDetail}`;
}

// Shared relief setup: high gets normal + AO, medium normal only, low omits
// both and falls back to the historical color map as a cheap bump source.
function relief(mapName, { normalScale = 0.72, aoIntensity = 0.85, bumpScale = 0.012 } = {}) {
  if (modelDetail === 'high') {
    return {
      normalMap: normalTex(mapName),
      normalScale: new THREE.Vector2(normalScale, normalScale),
      aoMap: aoTex(mapName),
      aoMapIntensity: aoIntensity,
    };
  }
  if (modelDetail === 'medium') {
    return {
      normalMap: normalTex(mapName),
      normalScale: new THREE.Vector2(normalScale, normalScale),
    };
  }
  return { bumpMap: tex(mapName), bumpScale: bumpScale > 0 ? bumpScale : 0 };
}

// ---------------------------------------------------------------------------
// Static part baking: small rigid sub-parts that share one material are
// merged into a single BufferGeometry so each model costs fewer draw calls
// (e.g. a bottle drops from 8 meshes to 4, a barrel from 9 to 4). Geometry is
// identical triangle-for-triangle — only the draw-call count changes.
// ---------------------------------------------------------------------------
const _partPos = new THREE.Vector3();
const _partEuler = new THREE.Euler();
const _partQuat = new THREE.Quaternion();
const _partScale = new THREE.Vector3();
const _partMatrix = new THREE.Matrix4();

function placed(geo, { pos = [0, 0, 0], rot = [0, 0, 0], scale = 1 } = {}) {
  const g = geo.clone();
  _partPos.set(pos[0], pos[1], pos[2]);
  _partEuler.set(rot[0], rot[1], rot[2]);
  _partQuat.setFromEuler(_partEuler);
  if (typeof scale === 'number') _partScale.setScalar(scale);
  else _partScale.set(scale[0], scale[1], scale[2]);
  _partMatrix.compose(_partPos, _partQuat, _partScale);
  g.applyMatrix4(_partMatrix);
  return g;
}

// Bake a flat vertex color onto a cloned part so several tinted sub-parts can
// share one cached material and one draw call (labels, aroma ceramic).
function tinted(geo, color) {
  const c = color instanceof THREE.Color ? color : new THREE.Color(color);
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function mergedGeo(key, makeParts) {
  return cachedGeo(key, () => {
    const parts = makeParts();
    const merged = mergeGeometries(parts, false);
    if (merged) {
      for (const g of parts) g.dispose();
      return merged;
    }
    return parts[0];
  });
}

function mergedDetailGeo(base, makeParts) {
  return cachedDetailGeo(base, (detail) => {
    const parts = makeParts(detail);
    const merged = mergeGeometries(parts, false);
    if (merged) {
      for (const g of parts) g.dispose();
      return merged;
    }
    return parts[0];
  });
}

// Tapered limb (main rachis segment or pedicel) joining two points.
function limbGeometry(a, b, radiusA, radiusB, radialSegments = 5) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const length = dir.length();
  if (length < 1e-5) return null;
  const geo = new THREE.CylinderGeometry(
    Math.max(radiusB, 0.001),
    Math.max(radiusA, 0.001),
    length,
    radialSegments,
    1,
    false,
  );
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize(),
  );
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(mat);
  return geo;
}

function lathe(points, segments = 20, phiStart = 0, phiLength = Math.PI * 2) {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
    phiStart,
    phiLength,
  );
}

function std(key, params) {
  const scoped = Boolean(params && (params.normalMap || params.aoMap || params.bumpMap));
  const k = scoped ? matKey(key) : key;
  return cachedMat(k, () => new THREE.MeshStandardMaterial(params));
}

function phys(key, params) {
  const scoped = Boolean(params && (params.normalMap || params.aoMap || params.bumpMap));
  const k = scoped ? matKey(key) : key;
  return cachedMat(k, () => new THREE.MeshPhysicalMaterial(params));
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------
export const Materials = {
  gold: () =>
    std('gold', {
      color: PALETTE.oro,
      metalness: 1,
      roughness: 0.19,
      emissive: 0x5a3a08,
      emissiveIntensity: 0.26,
      envMapIntensity: 1.7,
    }),
  goldGlow: () =>
    std('goldGlow', {
      color: 0xf7c96a,
      metalness: 0.95,
      roughness: 0.16,
      emissive: 0xd6a044,
      emissiveIntensity: 0.62,
      envMapIntensity: 1.85,
    }),
  berry: (color) =>
    phys(`berry:${color}`, {
      color,
      roughness: 0.25,
      clearcoat: 0.86,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.2,
      ...relief('fruit', { normalScale: 0.4, aoIntensity: 0.7, bumpScale: 0.008 }),
    }),
  bloomBerry: (color) =>
    phys(`bloomBerry:${color}`, {
      color,
      roughness: 0.56,
      clearcoat: 0.28,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.85,
      sheen: 0.35,
      sheenRoughness: 0.7,
      sheenColor: new THREE.Color(0xc9b9e0),
      ...relief('fruit', { normalScale: 0.34, aoIntensity: 0.62, bumpScale: 0.007 }),
    }),
  fruit: (color) =>
    phys(`fruit:${color}`, {
      color,
      map: tex('fruit'),
      roughness: 0.4,
      clearcoat: 0.36,
      clearcoatRoughness: 0.3,
      envMapIntensity: 1.05,
      side: THREE.DoubleSide,
      ...relief('fruit', { normalScale: 0.5, aoIntensity: 0.75, bumpScale: 0.008 }),
    }),
  flesh: (color) =>
    std(`flesh:${color}`, { color, roughness: 0.62, side: THREE.DoubleSide }),
  rotten: () =>
    std('rotten', {
      color: 0x44301b,
      roughness: 0.9,
      metalness: 0,
      flatShading: false,
      ...relief('fruit', { normalScale: 0.75, aoIntensity: 0.9, bumpScale: 0.012 }),
    }),
  bottle: (color, emissive = 0x000000) =>
    phys(`bottle:${color}:${emissive}`, {
      color,
      roughness: 0.05,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.85,
      ior: 1.48,
      specularIntensity: 1,
      specularColor: 0xd8e7c9,
      emissive,
      emissiveIntensity: emissive ? 0.32 : 0,
    }),
  glass: () =>
    phys('glass', {
      color: 0xffffff,
      roughness: 0.03,
      metalness: 0,
      transparent: true,
      opacity: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2,
      ior: 1.5,
      specularIntensity: 1,
      specularColor: 0xffffff,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  wine: (color = 0x781f3a) =>
    phys(`wine:${color}`, {
      color,
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.4,
      transparent: true,
      opacity: 0.94,
    }),
  cork: () =>
    std('cork', {
      map: tex('cork'),
      roughness: 0.88,
      ...relief('cork', { normalScale: 0.8, aoIntensity: 0.88, bumpScale: 0.014 }),
    }),
  wood: () =>
    std('wood', {
      map: tex('wood'),
      roughness: 0.73,
      ...relief('wood', { normalScale: 0.85, aoIntensity: 0.86, bumpScale: 0.014 }),
    }),
  woodLight: () =>
    std('woodLight', {
      map: tex('woodLight'),
      roughness: 0.67,
      ...relief('woodLight', { normalScale: 0.8, aoIntensity: 0.82, bumpScale: 0.014 }),
    }),
  woodDark: () =>
    std('woodDark', {
      map: tex('woodDark'),
      roughness: 0.76,
      ...relief('woodDark', { normalScale: 0.88, aoIntensity: 0.9, bumpScale: 0.018 }),
    }),
  barrelWood: () =>
    std('barrelWood', {
      map: tex('barrel'),
      roughness: 0.73,
      ...relief('barrel', { normalScale: 0.9, aoIntensity: 0.88, bumpScale: 0.016 }),
    }),
  metal: () => std('metal', { color: 0x8c8173, metalness: 0.88, roughness: 0.3, envMapIntensity: 1.3 }),
  iron: () => std('iron', { color: 0x43333a, metalness: 0.82, roughness: 0.42, envMapIntensity: 1.05 }),
  copper: () => std('copper', { color: 0xc5853e, metalness: 0.88, roughness: 0.28, envMapIntensity: 1.35 }),
  stem: () => std('stem', { color: 0x62452a, roughness: 0.82 }),
  leaf: () =>
    std('leaf', {
      color: PALETTE.hoja,
      map: tex('leaf'),
      roughness: 0.7,
      side: THREE.DoubleSide,
      ...relief('leaf', { normalScale: 0.65, aoIntensity: 0.78, bumpScale: 0.005 }),
    }),
  leafDry: () =>
    std('leafDry', {
      color: PALETTE.hojaSeca,
      map: tex('leaf'),
      roughness: 0.86,
      side: THREE.DoubleSide,
      ...relief('leaf', { normalScale: 0.55, aoIntensity: 0.72, bumpScale: 0.004 }),
    }),
  stone: () =>
    std('stone', {
      color: 0x7b7066,
      map: tex('stone'),
      roughness: 0.84,
      flatShading: true,
      ...relief('stone', { normalScale: 0.9, aoIntensity: 0.9, bumpScale: 0.013 }),
    }),
  crate: () =>
    std('crate', {
      map: tex('crate'),
      roughness: 0.71,
      ...relief('crate', { normalScale: 0.85, aoIntensity: 0.86, bumpScale: 0.016 }),
    }),
  weave: () =>
    std('weave', {
      map: tex('weave'),
      roughness: 0.76,
      side: THREE.DoubleSide,
      ...relief('weave', { normalScale: 0.75, aoIntensity: 0.82, bumpScale: 0.01 }),
    }),
  cream: () => std('cream', { color: PALETTE.crema, roughness: 0.46 }),
  bordo: () => std('bordo', { color: PALETTE.bordo, roughness: 0.4 }),
  vino: () => std('vino', { color: PALETTE.vino, roughness: 0.4 }),
  negro: () => std('negro', { color: PALETTE.negro, roughness: 0.7 }),
  vineyard: () =>
    std('vineyard', {
      map: tex('vineyard'),
      roughness: 0.94,
      ...relief('vineyard', { normalScale: 0.7, aoIntensity: 0.8, bumpScale: 0.01 }),
    }),
  marble: () =>
    std('marble', {
      map: tex('marble'),
      roughness: 0.27,
      metalness: 0.18,
      envMapIntensity: 1.25,
      ...relief('marble', { normalScale: 0.55, aoIntensity: 0.7, bumpScale: 0.008 }),
    }),
  label: (name = 'labelReserva') =>
    std(`label:${name}`, { map: tex(name), roughness: 0.52 }),
};

// ---------------------------------------------------------------------------
// Object geometry helpers
// ---------------------------------------------------------------------------
const BOTTLE_PROFILE = [
  [0, 0.13],
  [0.12, 0.11],
  [0.24, 0.045],
  [0.33, 0],
  [0.382, 0.03],
  [0.4, 0.09],
  [0.4, 1.76],
  [0.392, 1.88],
  [0.36, 2.02],
  [0.285, 2.16],
  [0.2, 2.3],
  [0.168, 2.39],
  [0.155, 2.48],
  [0.155, 2.72],
  [0.178, 2.78],
  [0.186, 2.82],
  [0.178, 2.86],
  [0.155, 2.885],
  [0.155, 2.915],
  [0.178, 2.935],
  [0.184, 2.955],
  [0.16, 2.97],
];
const GLASS_PROFILE = [
  [0, 0],
  [0.5, 0],
  [0.5, 0.035],
  [0.12, 0.1],
  [0.07, 0.22],
  [0.07, 0.95],
  [0.2, 1.22],
  [0.42, 1.55],
  [0.55, 1.9],
  [0.58, 2.28],
  [0.55, 2.5],
];
// Wine body fills the bowl interior without touching the glass wall.
const GLASS_WINE_PROFILE = [
  [0, 0],
  [0.15, 0],
  [0.24, 0.09],
  [0.33, 0.25],
  [0.395, 0.4],
  [0.4, 0.43],
];
const BARREL_PROFILE = [
  [0, 0],
  [0.52, 0],
  [0.64, 0.1],
  [0.73, 0.45],
  [0.77, 0.8],
  [0.73, 1.15],
  [0.64, 1.5],
  [0.54, 1.6],
  [0.5, 1.6],
  [0.49, 1.54],
];
const BARREL_INTERIOR_PROFILE = [
  [0, 0.98],
  [0.62, 0.98],
  [0.705, 1.08],
  [0.65, 1.3],
  [0.575, 1.48],
  [0.49, 1.55],
];
const CORK_PROFILE = [
  [0, -0.275],
  [0.145, -0.275],
  [0.165, -0.255],
  [0.171, -0.17],
  [0.177, 0],
  [0.19, 0.14],
  [0.2, 0.232],
  [0.2, 0.255],
  [0.18, 0.275],
  [0, 0.275],
];
const FRUIT_PROFILES = {
  apple: {
    points: [
      [0, 0],
      [0.26, 0.02],
      [0.55, 0.2],
      [0.7, 0.55],
      [0.7, 0.85],
      [0.55, 1.18],
      [0.3, 1.38],
      [0.08, 1.4],
      [0, 1.32],
    ],
    color: 0xbf2a2a,
    offset: 0.72,
    radius: 0.74,
    flesh: 0xf1e2b8,
  },
  pear: {
    points: [
      [0, 0],
      [0.22, 0.02],
      [0.45, 0.18],
      [0.58, 0.48],
      [0.56, 0.8],
      [0.42, 1.05],
      [0.32, 1.3],
      [0.28, 1.5],
      [0.16, 1.66],
      [0, 1.68],
    ],
    color: 0xc8c455,
    offset: 0.84,
    radius: 0.6,
    flesh: 0xf4ecc4,
  },
  peach: {
    points: [
      [0, 0],
      [0.25, 0.02],
      [0.52, 0.18],
      [0.66, 0.5],
      [0.66, 0.82],
      [0.52, 1.12],
      [0.26, 1.3],
      [0, 1.32],
    ],
    color: 0xe98a5f,
    offset: 0.66,
    radius: 0.7,
    flesh: 0xf6b27a,
  },
};

export const CLUSTER_BERRY_COUNT = 16;

function hashString(value) {
  let h = 2166136261;
  const s = String(value);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Distinct silhouettes, berry scales and materials per cluster kind.
const CLUSTER_PROFILES = {
  red: {
    material: () => Materials.berry(PALETTE.uvaTinta),
    emitter: 0,
    topY: 0.62,
    height: 1.14,
    shoulder: 0.43,
    taper: 0.82,
    berry: 0.155,
    yScale: 1.1,
    zRatio: 0.86,
    jitter: 0.12,
    tilt: 0.85,
    tint: [0.98, 0.92, 1.04],
    leafScale: 0.85,
    leafRotZ: -0.8,
  },
  white: {
    material: () => Materials.bloomBerry(PALETTE.uvaBlanca),
    emitter: 0,
    topY: 0.64,
    height: 1.2,
    shoulder: 0.44,
    taper: 0.88,
    berry: 0.168,
    yScale: 1.08,
    zRatio: 0.88,
    jitter: 0.14,
    tilt: 0.9,
    tint: [1.02, 1.0, 0.9],
    leafScale: 0.86,
    leafRotZ: -0.74,
  },
  malbec: {
    material: () => Materials.bloomBerry(PALETTE.uvaMalbec),
    emitter: 0,
    topY: 0.58,
    height: 1.04,
    shoulder: 0.355,
    taper: 0.78,
    berry: 0.142,
    yScale: 1.13,
    zRatio: 0.84,
    jitter: 0.08,
    tilt: 0.7,
    tint: [0.88, 0.86, 1.1],
    leafScale: 0.8,
    leafRotZ: -0.9,
  },
  torrontes: {
    material: () => Materials.bloomBerry(PALETTE.uvaTorrontes),
    emitter: 0,
    topY: 0.66,
    height: 1.32,
    shoulder: 0.455,
    taper: 0.95,
    berry: 0.185,
    yScale: 1.05,
    zRatio: 0.9,
    jitter: 0.26,
    tilt: 1.1,
    tint: [1.04, 0.98, 0.86],
    leafScale: 0.9,
    leafRotZ: -0.68,
  },
  gold: {
    material: () => Materials.goldGlow(),
    emitter: 0.9,
    topY: 0.62,
    height: 1.18,
    shoulder: 0.41,
    taper: 0.84,
    berry: 0.16,
    yScale: 1.1,
    zRatio: 0.86,
    jitter: 0.14,
    tilt: 0.95,
    tint: [1.05, 0.98, 0.86],
    leafScale: 0.88,
    leafRotZ: -0.76,
  },
  special: {
    material: () => Materials.berry(0x9b2d6b),
    emitter: 0.35,
    topY: 0.66,
    height: 1.3,
    shoulder: 0.385,
    taper: 0.72,
    berry: 0.172,
    yScale: 1.18,
    zRatio: 0.82,
    jitter: 0.17,
    tilt: 1.0,
    tint: [1.05, 0.9, 1.02],
    leafScale: 0.9,
    leafRotZ: -0.86,
  },
  rotten: {
    material: () => Materials.rotten(),
    emitter: 0,
    topY: 0.52,
    height: 0.86,
    shoulder: 0.44,
    taper: 0.62,
    berry: 0.132,
    yScale: 0.82,
    zRatio: 0.96,
    jitter: 0.32,
    tilt: 1.35,
    tint: [0.9, 0.84, 0.72],
    leafScale: 0.78,
    leafRotZ: -1.16,
  },
};

function clusterProfile(kind) {
  return Object.prototype.hasOwnProperty.call(CLUSTER_PROFILES, kind)
    ? CLUSTER_PROFILES[kind]
    : CLUSTER_PROFILES.red;
}

function normalizeClusterOptions(options = {}) {
  const rawCount = options.count === undefined ? CLUSTER_BERRY_COUNT : options.count;
  const countNum = Number(rawCount);
  const count = Number.isFinite(countNum) ? Math.max(1, Math.floor(countNum)) : CLUSTER_BERRY_COUNT;
  const rawSeed = options.seed === undefined ? 1 : options.seed;
  const seedNum = Number(rawSeed);
  const seed = Number.isFinite(seedNum) ? seedNum : 1;
  let variation = 1;
  if (options.variation === false) variation = 0;
  else if (options.variation !== undefined && options.variation !== null) {
    const variationNum = Number(options.variation);
    variation = Number.isFinite(variationNum) ? Math.max(0, variationNum) : 1;
  }
  return { count, seed, variation };
}

function clusterVariantKey({ count, seed, variation }) {
  return `${count}:${seed}:${Math.round(variation * 1000)}`;
}

function buildClusterLayout(kind, options = {}) {
  const profile = clusterProfile(kind);
  const { count, seed, variation } = normalizeClusterOptions(options);
  const seedBase =
    (hashString(kind) ^
      Math.imul(Math.round(seed * 1000) | 0, 0x9e3779b1) ^
      Math.imul(Math.round(variation * 1000) | 0, 0x85ebca6b)) >>>
    0;
  const rng = mulberry32(seedBase || 1);
  const items = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.62 : i / (count - 1); // 0 = tip, 1 = shoulders
    const ringCurve = 0.05 + profile.shoulder * Math.pow(t, profile.taper);
    const angle = i * 2.39996 + t * 2.2 + (rng() - 0.5) * 0.6 * variation;
    const radialJitter = 1 + (rng() - 0.5) * 0.5 * profile.jitter * variation;
    const ring = ringCurve * radialJitter;
    const y = profile.topY - (1 - t) * profile.height + (rng() - 0.5) * (0.07 + profile.jitter * 0.15) * variation;
    const x = Math.cos(angle) * ring;
    const z = Math.sin(angle) * ring * profile.zRatio;
    const size = profile.berry * (0.88 + 0.24 * t) * (1 + (rng() - 0.5) * 0.2 * variation);
    const sx = size;
    const sy = size * profile.yScale * (1 + (rng() - 0.5) * 0.12 * variation);
    const sz = size * (1 + (rng() - 0.5) * 0.14 * variation);
    const tiltX = Math.sin(angle) * 0.34 * variation + (rng() - 0.5) * 0.95 * profile.tilt * variation;
    const tiltZ = -Math.cos(angle) * 0.34 * variation + (rng() - 0.5) * 0.95 * profile.tilt * variation;
    const tiltY = (rng() - 0.5) * 1.5 * profile.tilt * variation;
    const shade = 1 + (rng() - 0.5) * 0.16 * variation;
    const clampColor = (v) => Math.max(0.45, Math.min(1.3, v));
    const color = new THREE.Color().setRGB(
      clampColor(shade * profile.tint[0] + (rng() - 0.5) * 0.06 * variation),
      clampColor(shade * profile.tint[1] + (rng() - 0.5) * 0.06 * variation),
      clampColor(shade * profile.tint[2] + (rng() - 0.5) * 0.06 * variation),
    );
    items.push({ x, y, z, sx, sy, sz, tiltX, tiltY, tiltZ, color, side: x >= 0 ? 1 : -1 });
  }
  return items;
}

function berryGeometry() {
  return cachedDetailGeo('berry', (detail) => {
    const seg = detail === 'high' ? [14, 12] : detail === 'medium' ? [10, 8] : [6, 5];
    return new THREE.SphereGeometry(1, seg[0], seg[1]);
  });
}

function tendrilGeometry() {
  return cachedDetailGeo('clusterTendril', (detail) => {
    const stepCount = detail === 'high' ? 18 : detail === 'medium' ? 12 : 7;
    const pts = [];
    for (let k = 0; k <= stepCount; k++) {
      const t = k / stepCount;
      const a = t * Math.PI * 2.8;
      pts.push(new THREE.Vector3(
        Math.cos(a) * (0.09 + t * 0.09),
        t * 0.44,
        Math.sin(a) * (0.09 + t * 0.09),
      ));
    }
    const tubular = detail === 'high' ? 22 : detail === 'medium' ? 14 : 7;
    const radial = detail === 'high' ? 6 : 4;
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), tubular, 0.016, radial, false);
  });
}

function rachisPoints(profile) {
  const top = profile.topY + 0.38;
  const bottom = profile.topY - profile.height - 0.02;
  const y1 = top - 0.16;
  const y2 = top - 0.42;
  const y3 = (top + bottom) * 0.56;
  const y4 = (top + bottom) * 0.36;
  const y5 = bottom + 0.12;
  return [
    new THREE.Vector3(0, top, 0),
    new THREE.Vector3(0.028, y1, -0.012),
    new THREE.Vector3(-0.018, y2, 0.02),
    new THREE.Vector3(0.02, y3, -0.014),
    new THREE.Vector3(-0.02, y4, 0.018),
    new THREE.Vector3(0.012, y5, -0.008),
    new THREE.Vector3(0, bottom, 0),
  ];
}

function anchorOnRachis(points, y) {
  if (y >= points[0].y) return points[0].clone();
  const last = points[points.length - 1];
  if (y <= last.y) return last.clone();
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (y <= a.y && y >= b.y) {
      const span = a.y - b.y || 1;
      const t = (a.y - y) / span;
      return new THREE.Vector3().lerpVectors(a, b, t);
    }
  }
  return last.clone();
}

function clusterStemGeometry(kind, options = {}, side = 0) {
  const profile = clusterProfile(kind);
  const normalized = normalizeClusterOptions(options);
  const layout = buildClusterLayout(kind, normalized);
  const base = `clusterStem:${kind}:${clusterVariantKey(normalized)}${side ? `:${side}` : ''}`;
  return mergedDetailGeo(base, (detail) => {
    const parts = [];
    const rachis = rachisPoints(profile);
    const curve = new THREE.CatmullRomCurve3(rachis);
    const segments = detail === 'high' ? 10 : detail === 'medium' ? 7 : 4;
    const sampled = curve.getPoints(segments);
    const radial = detail === 'high' ? 6 : detail === 'medium' ? 5 : 4;
    for (let i = 0; i < sampled.length - 1; i++) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      const r0 = 0.03 - 0.019 * t0;
      const r1 = 0.03 - 0.019 * t1;
      const limb = limbGeometry(sampled[i], sampled[i + 1], r0, r1, radial);
      if (limb) parts.push(limb);
    }
    for (const b of layout) {
      if (side !== 0 && b.side !== side) continue;
      const start = anchorOnRachis(rachis, b.y + b.sy * 0.18);
      const end = new THREE.Vector3(b.x, b.y, b.z);
      if (start.distanceTo(end) < 0.02) continue;
      const stemEnd = start.clone().lerp(end, 0.92);
      const pedicel = limbGeometry(start, stemEnd, 0.015, 0.008, detail === 'high' ? 5 : 4);
      if (pedicel) parts.push(pedicel);
    }
    if (side >= 0) {
      parts.push(
        placed(tendrilGeometry(), {
          pos: [0.015, profile.topY + 0.2, -0.04],
          rot: [0.15, 0.4, -0.55],
          scale: 0.85,
        }),
      );
    }
    return parts;
  });
}

function leafGeometry(variant = 'green') {
  const dry = variant === 'dry';
  return cachedDetailGeo(dry ? 'leaf:dry' : 'leaf', (detail) => {
    const segY = detail === 'high' ? 16 : detail === 'medium' ? 10 : 6;
    const segX = detail === 'high' ? 8 : detail === 'medium' ? 6 : 4;
    const cols = segX + 1;
    const positions = [];
    const uvs = [];
    const indices = [];
    const curl = dry ? 1.45 : 1;
    const edgeSerration = dry ? 0.09 : 0.05;
    for (let iy = 0; iy <= segY; iy++) {
      const t = iy / segY;
      const sinT = Math.sin(Math.PI * t);
      const halfWidth = Math.max(
        0.002,
        0.4 * Math.pow(Math.max(sinT, 0), 0.82) * (1 + edgeSerration * (iy % 2 ? 1 : -1) * sinT),
      );
      for (let ix = 0; ix <= segX; ix++) {
        const u = (ix / segX) * 2 - 1;
        const absU = Math.abs(u);
        const x = u * halfWidth;
        const y = t - 0.5;
        let z = -absU * absU * 0.16 * curl * (0.45 + 0.55 * sinT);
        const midrib = Math.max(0, 1 - absU / 0.16);
        z += midrib * midrib * 0.055 * Math.pow(sinT, 0.5) * curl;
        const veinPhase = (t * 4.6 - absU * 1.6) * Math.PI * 2;
        const veinRidge = Math.pow(Math.max(0, Math.cos(veinPhase)), 6);
        z += veinRidge * 0.012 * (1 - absU * 0.75) * sinT * curl;
        z += Math.sin((t - 0.5) * Math.PI) * 0.04 * curl;
        positions.push(x, y, z);
        uvs.push(u * 0.5 + 0.5, t);
      }
    }
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iy * cols + ix;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  });
}

function fruitGeometry(kind, half = 0) {
  const def = FRUIT_PROFILES[kind];
  return cachedDetailGeo(`fruit:${kind}:${half}`, (detail) => {
    const fullSeg = detail === 'high' ? 24 : detail === 'medium' ? 16 : 10;
    const halfSeg = detail === 'high' ? 14 : detail === 'medium' ? 10 : 7;
    const geo =
      half === 0
        ? lathe(def.points, fullSeg)
        : lathe(def.points, halfSeg, half === 1 ? 0 : Math.PI, Math.PI);
    const pos = geo.attributes.position;
    const seed = kind === 'apple' ? 0.6 : kind === 'pear' ? 1.7 : 2.8;
    const maxY = def.points[def.points.length - 1][1] || 1;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 1e-5) continue;
      const theta = Math.atan2(z, x);
      const h = Math.max(0, Math.min(1, y / maxY));
      const lobe = 1 + 0.022 * Math.sin(theta * 3 + seed) * Math.sin(Math.PI * h);
      const crease =
        kind === 'peach'
          ? 1 - 0.035 * Math.exp(-Math.pow((theta - 0.4) / 0.18, 2)) * Math.sin(Math.PI * h)
          : 1;
      const factor = lobe * crease;
      pos.setX(i, x * factor);
      pos.setZ(i, z * factor);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  });
}

function fruitStemGeometry() {
  return mergedDetailGeo('fruitStem', (detail) => {
    const radial = detail === 'high' ? 8 : detail === 'medium' ? 6 : 5;
    const a = new THREE.Vector3(0, -0.17, 0);
    const b = new THREE.Vector3(0.018, 0.02, 0.008);
    const c = new THREE.Vector3(0.06, 0.17, 0.015);
    return [
      limbGeometry(a, b, 0.05, 0.036, radial),
      limbGeometry(b, c, 0.036, 0.026, radial),
    ].filter(Boolean);
  });
}

function attachLeaf(group, scale = 0.55, y = 0.7, rotZ = -0.7) {
  const leaf = new THREE.Mesh(leafGeometry(), Materials.leaf());
  leaf.scale.setScalar(scale);
  leaf.position.set(0.12, y, 0);
  leaf.rotation.set(0.2, 0, rotZ);
  group.add(leaf);
  return leaf;
}

// ---------------------------------------------------------------------------
// Model factories
// ---------------------------------------------------------------------------
export function createGrapeCluster(kind = 'red', options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const { leaf = true } = opts;
  const profile = clusterProfile(kind);
  const layout = buildClusterLayout(kind, opts);
  const group = new THREE.Group();
  const mesh = new THREE.InstancedMesh(berryGeometry(), profile.material(), Math.max(1, layout.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < layout.length; i++) {
    const b = layout[i];
    v.set(b.x, b.y, b.z);
    e.set(b.tiltX, b.tiltY, b.tiltZ);
    q.setFromEuler(e);
    s.set(b.sx, b.sy, b.sz);
    m.compose(v, q, s);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, b.color);
  }
  mesh.count = layout.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.userData.emitter = profile.emitter;
  group.add(mesh);

  const stem = new THREE.Mesh(clusterStemGeometry(kind, opts), Materials.stem());
  stem.castShadow = true;
  group.add(stem);
  if (leaf) {
    const dry = kind === 'rotten';
    const l = new THREE.Mesh(
      leafGeometry(dry ? 'dry' : 'green'),
      dry ? Materials.leafDry() : Materials.leaf(),
    );
    l.scale.setScalar(profile.leafScale);
    l.position.set(0.22, profile.topY + 0.24, 0);
    l.rotation.set(0.15, 0, profile.leafRotZ);
    group.add(l);
  }
  group.userData.kind = `grapes-${kind}`;
  return group;
}

function createClusterHalves(kind, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const profile = clusterProfile(kind);
  const material = profile.material();
  const layout = buildClusterLayout(kind, opts);
  const halves = [];
  for (const side of [1, -1]) {
    const g = new THREE.Group();
    const items = layout.filter((b) => (side > 0 ? b.side > 0 : b.side <= 0));
    const mesh = new THREE.InstancedMesh(berryGeometry(), material, Math.max(1, items.length));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    items.forEach((b, i) => {
      v.set(b.x, b.y, b.z);
      e.set(b.tiltX, b.tiltY, b.tiltZ);
      q.setFromEuler(e);
      s.set(b.sx, b.sy, b.sz);
      m.compose(v, q, s);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, b.color);
    });
    mesh.count = items.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.userData.emitter = profile.emitter;
    g.add(mesh);
    const stem = new THREE.Mesh(clusterStemGeometry(kind, opts, side), Materials.stem());
    stem.castShadow = true;
    g.add(stem);
    halves.push(g);
  }
  return halves;
}

function createFruitGroup(kind) {
  const def = FRUIT_PROFILES[kind];
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(fruitGeometry(kind, 0), Materials.fruit(def.color));
  mesh.position.y = -def.offset;
  mesh.castShadow = true;
  group.add(mesh);
  const stem = new THREE.Mesh(fruitStemGeometry(), Materials.stem());
  stem.position.y = def.points[def.points.length - 1][1] - def.offset + 0.08;
  stem.rotation.z = 0.18;
  group.add(stem);
  attachLeaf(group, 0.5, stem.position.y - 0.05, -0.9);
  group.userData.kind = kind;
  return group;
}

function createFruitHalves(kind) {
  const def = FRUIT_PROFILES[kind];
  const halves = [];
  for (const h of [1, 2]) {
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(fruitGeometry(kind, h), Materials.fruit(def.color));
    mesh.position.y = -def.offset;
    g.add(mesh);
    // cut face
    const cap = new THREE.Mesh(
      cachedDetailGeo(`fruitCap:${kind}`, (detail) => {
        const segments = detail === 'high' ? 14 : detail === 'medium' ? 10 : 7;
        return new THREE.CircleGeometry(def.radius * 0.88, segments, 0, Math.PI);
      }),
      Materials.flesh(def.flesh),
    );
    cap.rotation.y = h === 1 ? Math.PI / 2 : -Math.PI / 2;
    cap.position.y = -def.offset + def.offset * 0.92;
    g.add(cap);
    halves.push(g);
  }
  return halves;
}

/**
 * Build a sliceable Grape Ninja object: the intact model plus two prebuilt
 * halves that become visible when the object is cut.
 * Returns { group, halves: [right, left], radius }.
 */
export function createSliceable(kind, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  if (typeof kind === 'string' && kind.startsWith('grapes-')) {
    const sub = kind.slice('grapes-'.length);
    const resolved = Object.prototype.hasOwnProperty.call(CLUSTER_PROFILES, sub) ? sub : 'red';
    return {
      group: createGrapeCluster(resolved, opts),
      halves: createClusterHalves(resolved, opts),
      radius: 0.58,
    };
  }
  if (FRUIT_PROFILES[kind]) {
    return {
      group: createFruitGroup(kind),
      halves: createFruitHalves(kind),
      radius: FRUIT_PROFILES[kind].radius * 0.92,
    };
  }
  return { group: createGrapeCluster('red', opts), halves: createClusterHalves('red', opts), radius: 0.58 };
}

export function createBottle(kind = 'red', options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const group = new THREE.Group();
  const tone = kind === 'tinto' ? 'red' : kind === 'blanco' ? 'white' : kind === 'rosado' ? 'rose' : kind;
  const isGold = tone === 'gold';
  const glassColor = isGold ? 0x8a5a1e : tone === 'white' ? 0x8f9a45 : tone === 'rose' ? 0x9a5560 : 0x17331f;
  const bottleMat = isGold ? Materials.goldGlow() : Materials.bottle(glassColor);
  // Glass body (with punt cavity), shoulder seam and punt ring share one
  // material: bake them into a single mesh. The three gold foil rings merge
  // into a second mesh.
  const bodyGeo = mergedGeo('bottleBody', () => [
    placed(cachedGeo('bottle', () => lathe(BOTTLE_PROFILE, 26)), { pos: [0, -1.485, 0] }),
    placed(cachedGeo('bottleSeam', () => new THREE.TorusGeometry(0.402, 0.012, 6, 26)), { pos: [0, 0.295, 0], rot: [Math.PI / 2, 0, 0] }),
    placed(cachedGeo('bottlePunt', () => new THREE.TorusGeometry(0.345, 0.014, 6, 24)), { pos: [0, -1.478, 0], rot: [Math.PI / 2, 0, 0] }),
  ]);
  const bottle = new THREE.Mesh(bodyGeo, bottleMat);
  bottle.castShadow = true;
  group.add(bottle);

  const labelName = opts.label || (isGold ? 'labelGranReserva' : tone === 'white' ? 'labelBlanco' : tone === 'rose' ? 'labelMercado' : 'labelReserva');
  const band = new THREE.Mesh(
    cachedGeo('bottleLabel', () => new THREE.CylinderGeometry(0.404, 0.404, 1.1, 26, 1, true)),
    Materials.label(labelName),
  );
  band.position.y = -0.6;
  band.rotation.y = Math.PI;
  group.add(band);
  // Gold foils framing the label and the capsule rim, merged into one mesh.
  const goldRims = new THREE.Mesh(
    mergedGeo('bottleGoldRims', () => [
      placed(cachedGeo('bottleLabelRim', () => new THREE.TorusGeometry(0.409, 0.011, 6, 26)), { pos: [0, -1.145, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(cachedGeo('bottleLabelRim', () => new THREE.TorusGeometry(0.409, 0.011, 6, 26)), { pos: [0, -0.055, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(cachedGeo('bottleCapsuleRim', () => new THREE.TorusGeometry(0.178, 0.014, 6, 20)), { pos: [0, 1.405, 0], rot: [Math.PI / 2, 0, 0] }),
    ]),
    Materials.gold(),
  );
  group.add(goldRims);

  const capsuleBaseY = 1.2;
  const capsule = new THREE.Mesh(
    mergedGeo('bottleCapsule', () => [
      placed(cachedGeo('bottleCapsuleSleeve', () => new THREE.CylinderGeometry(0.175, 0.17, 0.42, 18)), {}),
      placed(cachedGeo('bottleCapsuleTop', () => new THREE.SphereGeometry(0.175, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2)), {
        pos: [0, 0.21, 0],
        scale: [1, 0.32, 1],
      }),
      placed(cachedGeo('bottleCapsuleTopRing', () => new THREE.TorusGeometry(0.172, 0.012, 6, 20)), {
        pos: [0, 0.205, 0],
        rot: [Math.PI / 2, 0, 0],
      }),
      placed(cachedGeo('bottleCapsuleSkirt', () => new THREE.CylinderGeometry(0.176, 0.2, 0.07, 18, 1, true)), {
        pos: [0, -0.21, 0],
      }),
    ]),
    isGold ? Materials.gold() : tone === 'white' ? Materials.gold() : Materials.bordo(),
  );
  capsule.position.y = capsuleBaseY;
  group.add(capsule);

  const neckTopY = -1.485 + 2.97;
  group.userData.kind = `bottle-${tone}`;
  group.userData.parts = { capsule, capsuleBaseY, neckTopY };
  group.userData.neck = { x: 0, y: neckTopY, z: 0 };
  return group;
}

export function createGlass(kind = 'red', options = {}) {
  const group = new THREE.Group();
  const tone = kind === 'tinto' ? 'red' : kind === 'blanco' ? 'white' : kind;
  // Bowl, rim, stem collar and foot are all the same glass material: one mesh.
  const glass = new THREE.Mesh(
    mergedGeo('glassShell', () => [
      placed(cachedGeo('glass', () => lathe(GLASS_PROFILE, 26)), { pos: [0, -1.25, 0] }),
      placed(cachedGeo('glassRim', () => new THREE.TorusGeometry(0.548, 0.018, 6, 26)), { pos: [0, 1.25, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(cachedGeo('glassCollar', () => new THREE.TorusGeometry(0.088, 0.022, 6, 18)), { pos: [0, -0.27, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(cachedGeo('glassFoot', () => new THREE.TorusGeometry(0.46, 0.016, 6, 26)), { pos: [0, -1.246, 0], rot: [Math.PI / 2, 0, 0] }),
    ]),
    Materials.glass(),
  );
  glass.renderOrder = 2;
  group.add(glass);
  if (tone !== 'empty') {
    const liquid = new THREE.Mesh(
      cachedGeo('glassLiquid', () => lathe(GLASS_WINE_PROFILE, 22)),
      Materials.wine(tone === 'white' ? 0xe6d28a : 0x7a1830),
    );
    group.add(liquid);
    // Brighter meniscus surface on top of the wine body, safely inside the bowl.
    const surface = new THREE.Mesh(
      cachedGeo('glassMeniscus', () => new THREE.CylinderGeometry(0.403, 0.403, 0.012, 22)),
      Materials.wine(tone === 'white' ? 0xf2dfa0 : 0xa8183e),
    );
    surface.position.y = 0.433;
    group.add(surface);
  }
  group.userData.kind = `glass-${tone}`;
  return group;
}

/** Golden flying cork (Grape Ninja special). */
export function createCorkGold(options = {}) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(cachedGeo('cork', () => lathe(CORK_PROFILE, 20)), Materials.goldGlow());
  mesh.scale.setScalar(1.35);
  mesh.castShadow = true;
  group.add(mesh);
  const band = new THREE.Mesh(cachedGeo('corkBand', () => new THREE.TorusGeometry(0.205, 0.035, 6, 18)), Materials.bordo());
  band.rotation.x = Math.PI / 2;
  band.scale.setScalar(1.35);
  band.position.y = 0.06;
  group.add(band);
  const halo = createGlowSprite(0xffd88a, 2.1);
  halo.position.z = -0.2;
  group.add(halo);
  group.userData.kind = 'cork-gold';
  return group;
}

/** Cheese wedge for the gastronomic universe. */
export function createCheese() {
  const group = new THREE.Group();
  const wedge = new THREE.Mesh(
    cachedGeo('cheeseWedge', () => new THREE.CylinderGeometry(0.62, 0.62, 0.4, 20, 1, false, 0, Math.PI / 3.2)),
    std('cheese', { color: PALETTE.queso, roughness: 0.48 }),
  );
  wedge.rotation.y = -0.5;
  wedge.castShadow = true;
  group.add(wedge);
  const rind = new THREE.Mesh(
    cachedGeo('cheeseRind', () => new THREE.CylinderGeometry(0.635, 0.635, 0.42, 20, 1, true, 0, Math.PI / 3.2)),
    std('cheeseRind', { color: 0xd99b38, roughness: 0.62, side: THREE.DoubleSide }),
  );
  rind.rotation.y = -0.5;
  group.add(rind);
  // Eyes of the cheese: several sizes so the wedge reads as aged, not a plain solid.
  const holeMat = std('cheeseHole', { color: 0xc99a40, roughness: 0.82 });
  const holes = new THREE.Mesh(
    mergedGeo('cheeseHoles', () =>
      [
        [0.18, 0.16, 0.2, 0.07],
        [-0.08, 0.12, 0.3, 0.05],
        [0.28, 0.13, -0.06, 0.042],
        [0.04, 0.19, 0.08, 0.034],
      ].map(([x, y, z, radius]) =>
        placed(cachedGeo(`cheeseHole:${radius}`, () => new THREE.SphereGeometry(radius, 10, 8)), { pos: [x, y, z] }),
      ),
    ),
    holeMat,
  );
  group.add(holes);
  group.userData.kind = 'queso';
  return group;
}

/** Chocolate bar. */
export function createChocolate(options = {}) {
  const group = new THREE.Group();
  const mat = std('chocolate', { color: PALETTE.chocolate, roughness: 0.42, metalness: 0.06 });
  const square = cachedGeo('chocoSquare', () => new THREE.BoxGeometry(0.25, 0.08, 0.25));
  const base = new THREE.Mesh(
    mergedGeo('chocoPieces', () => {
      const parts = [placed(cachedGeo('chocoBase', () => new THREE.BoxGeometry(0.95, 0.14, 0.62)))];
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 2; j++) {
          parts.push(placed(square, { pos: [-0.3 + i * 0.3, 0.1, -0.15 + j * 0.3] }));
        }
      }
      // Embossed base lip reads as a moulded chocolate bar edge.
      parts.push(
        placed(cachedGeo('chocoRim', () => new THREE.BoxGeometry(0.99, 0.05, 0.66)), {
          pos: [0, -0.035, 0],
        }),
      );
      return parts;
    }),
    mat,
  );
  base.castShadow = true;
  group.add(base);
  // Foil wrapper + its raised brand band share one magenta wrapper mesh.
  const wrapper = new THREE.Mesh(
    mergedGeo('chocoWrapper', () => [
      placed(cachedGeo('chocoFoil', () => new THREE.BoxGeometry(0.34, 0.17, 0.65)), { pos: [-0.62, 0, 0] }),
      placed(cachedGeo('chocoBand', () => new THREE.BoxGeometry(0.06, 0.185, 0.67)), { pos: [-0.56, 0, 0] }),
    ]),
    std('chocoFoil', { color: PALETTE.magenta, roughness: 0.3, metalness: 0.65 }),
  );
  wrapper.castShadow = true;
  group.add(wrapper);
  group.userData.kind = 'chocolate';
  return group;
}

/** Cured meat slices (fiambre) fanned out. */
export function createFiambre() {
  const group = new THREE.Group();
  const mat = std('fiambre', { color: PALETTE.jamon, roughness: 0.48, side: THREE.DoubleSide });
  const sliceGeo = cachedGeo('fiambreSlice', () => new THREE.CylinderGeometry(0.42, 0.42, 0.035, 22, 1, false, 0, Math.PI * 1.55));
  // Dark cured rind at the back of the fan.
  const rind = new THREE.Mesh(sliceGeo, std('fiambreRind', { color: 0x9a3a2c, roughness: 0.62, side: THREE.DoubleSide }));
  rind.scale.setScalar(1.04);
  rind.rotation.set(0.06, 0.1, 0.14);
  rind.position.set(-0.04, -0.02, -0.05);
  group.add(rind);
  const slices = new THREE.Mesh(
    mergedGeo('fiambreSlices', () => {
      const parts = [];
      for (let i = 0; i < 4; i++) {
        parts.push(
          placed(sliceGeo, {
            pos: [i * 0.08, i * 0.05, i * 0.07],
            rot: [0.1 + i * 0.08, i * 0.6, 0.16],
          }),
        );
      }
      return parts;
    }),
    mat,
  );
  slices.castShadow = true;
  group.add(slices);
  // Marbling fat veins between the slices.
  const fatMat = std('fiambreFat', { color: 0xf3d9c4, roughness: 0.55, side: THREE.DoubleSide });
  const fatMesh = new THREE.Mesh(
    mergedGeo('fiambreFat', () => {
      const parts = [];
      for (let i = 0; i < 2; i++) {
        parts.push(
          placed(sliceGeo, {
            pos: [0.01 + i * 0.06, 0.02 + i * 0.03, 0.03 + i * 0.03],
            rot: [0.12 + i * 0.07, 0.6 + i * 0.5, 0.16],
            scale: 0.82 - i * 0.16,
          }),
        );
      }
      return parts;
    }),
    fatMat,
  );
  group.add(fatMesh);
  group.userData.kind = 'fiambre';
  return group;
}

/** Wooden tasting board (tabla). */
export function createTabla(options = {}) {
  const group = new THREE.Group();
  const board = new THREE.Mesh(cachedGeo('tabla', () => new THREE.BoxGeometry(1.25, 0.09, 0.72)), Materials.woodLight());
  board.castShadow = true;
  group.add(board);
  // Darker plank seams, chamfered end caps, handle and leather loop merge into
  // one dark-wood detail mesh.
  const stripGeo = cachedGeo('tablaStrip', () => new THREE.BoxGeometry(1.2, 0.012, 0.026));
  const capGeo = cachedGeo('tablaCap', () => new THREE.BoxGeometry(0.06, 0.1, 0.74));
  const handleGeo = cachedGeo('tablaHandle', () => new THREE.CylinderGeometry(0.05, 0.05, 0.4, 10));
  const darkWood = new THREE.Mesh(
    mergedGeo('tablaDark', () => [
      placed(stripGeo, { pos: [0, 0.051, -0.2] }),
      placed(stripGeo, { pos: [0, 0.051, 0.2] }),
      placed(capGeo, { pos: [-0.62, 0, 0] }),
      placed(capGeo, { pos: [0.62, 0, 0] }),
      placed(handleGeo, { pos: [0.8, 0, 0], rot: [0, 0, Math.PI / 2] }),
      placed(cachedGeo('tablaStrap', () => new THREE.TorusGeometry(0.075, 0.018, 6, 18)), {
        pos: [1.04, 0, 0],
        rot: [0, Math.PI / 2, 0],
      }),
    ]),
    Materials.woodDark(),
  );
  group.add(darkWood);
  // Small gold brand plate inlaid on the top face.
  const plate = new THREE.Mesh(cachedGeo('tablaPlate', () => new THREE.BoxGeometry(0.34, 0.008, 0.1)), Materials.gold());
  plate.position.set(-0.42, 0.052, 0);
  group.add(plate);
  group.userData.kind = 'tabla';
  return group;
}

/** Aroma: small ceramic tasting cup with golden vapour swirls. */
export function createAroma(options = {}) {
  const group = new THREE.Group();
  const cupGeo = cachedGeo('aromaCup', () => lathe([[0, 0], [0.26, 0], [0.3, 0.06], [0.42, 0.34], [0.46, 0.62], [0.4, 0.64], [0.34, 0.36], [0.22, 0.12], [0, 0.1]], 24));
  const bandGeo = cachedGeo('aromaBand', () => new THREE.TorusGeometry(0.44, 0.035, 6, 22));
  const lipGeo = cachedGeo('aromaLip', () => new THREE.TorusGeometry(0.405, 0.014, 6, 22));
  const wineGeo = cachedGeo('aromaWine', () => new THREE.CircleGeometry(0.34, 22));
  // Cup, gold bands and wine surface are baked into one vertex-colored mesh.
  const ceramic = new THREE.Mesh(
    mergedGeo('aromaOpaque', () => [
      tinted(placed(cupGeo, { pos: [0, -0.32, 0] }), PALETTE.crema),
      tinted(placed(bandGeo, { pos: [0, 0.06, 0], rot: [Math.PI / 2, 0, 0] }), PALETTE.oro),
      tinted(placed(lipGeo, { pos: [0, 0.318, 0], rot: [Math.PI / 2, 0, 0] }), PALETTE.oro),
      tinted(placed(wineGeo, { pos: [0, 0.272, 0], rot: [-Math.PI / 2, 0, 0] }), 0x7a1028),
    ]),
    std('aromaCeramic', { color: 0xffffff, vertexColors: true, roughness: 0.32, metalness: 0.18 }),
  );
  ceramic.castShadow = true;
  group.add(ceramic);
  const wisps = new THREE.Group();
  const wispMat = std('aromaWisp', { color: 0xffe2a8, emissive: 0xd6ad62, emissiveIntensity: 0.55, transparent: true, opacity: 0.6, roughness: 0.4 });
  const wispMesh = new THREE.Mesh(
    mergedGeo('aromaWisps', () => {
      const parts = [];
      for (let i = 0; i < 3; i++) {
        const geo = cachedGeo(`aromaWisp${i}`, () => {
          const pts = [];
          for (let k = 0; k <= 10; k++) {
            const t = k / 10;
            pts.push(new THREE.Vector3(Math.sin(t * 5 + i * 2) * 0.14, t * 0.7, Math.cos(t * 4 + i) * 0.08));
          }
          return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.028, 5, false);
        });
        parts.push(placed(geo, { pos: [(i - 1) * 0.15, 0, 0] }));
      }
      return parts;
    }),
    wispMat,
  );
  wisps.add(wispMesh);
  wisps.position.y = 0.36;
  wisps.name = 'wisps';
  group.add(wisps);
  group.userData.kind = 'aroma';
  return group;
}

export function createBarrel(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const { withTop = false } = opts;
  const group = new THREE.Group();
  const chimeGeo = cachedGeo('barrelChime', () => new THREE.TorusGeometry(0.52, 0.026, 6, 26));
  const body = new THREE.Mesh(
    mergedGeo('barrelBody', () => [
      placed(cachedGeo('barrel', () => lathe(BARREL_PROFILE, 26)), { pos: [0, -0.8, 0] }),
      placed(chimeGeo, { pos: [0, -0.79, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(chimeGeo, { pos: [0, 0.79, 0], rot: [Math.PI / 2, 0, 0] }),
    ]),
    Materials.barrelWood(),
  );
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  const hoopGeo = (r) => cachedGeo(`hoop:${r}`, () => new THREE.TorusGeometry(r, 0.035, 6, 26));
  const hoops = [
    [0.16, 0.665],
    [0.5, 0.742],
    [1.1, 0.738],
    [1.44, 0.662],
  ];
  const hoopsMesh = new THREE.Mesh(
    mergedGeo('barrelHoops', () =>
      hoops.map(([y, r]) => placed(hoopGeo(r), { pos: [0, y - 0.8, 0], rot: [Math.PI / 2, 0, 0] })),
    ),
    Materials.iron(),
  );
  group.add(hoopsMesh);
  // Copper tap on the front face (spout + knob merged into one mesh).
  const tap = new THREE.Mesh(
    mergedGeo('barrelTapMesh', () => [
      placed(cachedGeo('barrelTap', () => new THREE.CylinderGeometry(0.048, 0.04, 0.24, 12)), { pos: [0, -0.34, 0.72], rot: [Math.PI / 2, 0, 0] }),
      placed(cachedGeo('barrelTapKnob', () => new THREE.SphereGeometry(0.062, 12, 10)), { pos: [0, -0.34, 0.84] }),
    ]),
    Materials.copper(),
  );
  group.add(tap);
  if (withTop) {
    // Real inset lid with its chime ring and a wooden bung, all in one mesh.
    const lid = new THREE.Mesh(
      mergedGeo('barrelLid', () => [
        placed(cachedGeo('barrelLidDisc', () => new THREE.CylinderGeometry(0.5, 0.5, 0.04, 26)), { pos: [0, 0.777, 0] }),
        placed(cachedGeo('barrelLidInset', () => new THREE.TorusGeometry(0.4, 0.016, 6, 26)), { pos: [0, 0.8, 0], rot: [Math.PI / 2, 0, 0] }),
        placed(cachedGeo('barrelLidRim', () => new THREE.TorusGeometry(0.51, 0.02, 6, 26)), { pos: [0, 0.8, 0], rot: [Math.PI / 2, 0, 0] }),
        placed(cachedGeo('bung', () => new THREE.CylinderGeometry(0.075, 0.085, 0.06, 14)), { pos: [0, 0.81, 0] }),
      ]),
      Materials.woodDark(),
    );
    lid.castShadow = true;
    group.add(lid);
  } else {
    // Open head: a dark interior lining sits just inside the rim.
    const interior = new THREE.Mesh(
      cachedGeo('barrelInterior', () => lathe(BARREL_INTERIOR_PROFILE, 24)),
      std('barrelInterior', {
        color: 0x2c190f,
        roughness: 0.94,
        side: THREE.DoubleSide,
        ...relief('barrel', { normalScale: 0.5, aoIntensity: 0.9, bumpScale: 0.01 }),
      }),
    );
    interior.position.y = -0.8;
    group.add(interior);
  }
  group.userData.kind = 'barrel';
  return group;
}

export function createCork(options = {}) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    cachedGeo('cork', () => lathe(CORK_PROFILE, 20)),
    Materials.cork(),
  );
  mesh.castShadow = true;
  group.add(mesh);
  // Branded top face ring + a thin base bevel share one bordo mesh.
  const rings = new THREE.Mesh(
    mergedGeo('corkRings', () => [
      placed(cachedGeo('corkStamp', () => new THREE.TorusGeometry(0.165, 0.012, 6, 20)), { pos: [0, 0.272, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(cachedGeo('corkBaseRing', () => new THREE.TorusGeometry(0.155, 0.01, 6, 20)), { pos: [0, -0.272, 0], rot: [Math.PI / 2, 0, 0] }),
    ]),
    Materials.bordo(),
  );
  group.add(rings);
  group.userData.kind = 'cork';
  return group;
}

export function createCorkscrew(options = {}) {
  const group = new THREE.Group();
  const handle = new THREE.Mesh(
    cachedGeo('corkscrewHandle', () => new THREE.CylinderGeometry(0.08, 0.1, 0.66, 10)),
    Materials.woodDark(),
  );
  handle.rotation.z = Math.PI / 2;
  handle.position.y = 0.62;
  group.add(handle);
  const goldMesh = new THREE.Mesh(
    mergedGeo('corkscrewGold', () => [
      placed(cachedGeo('corkscrewCap', () => new THREE.SphereGeometry(0.1, 10, 8)), { pos: [-0.36, 0.62, 0] }),
      placed(cachedGeo('corkscrewCap', () => new THREE.SphereGeometry(0.1, 10, 8)), { pos: [0.36, 0.62, 0] }),
      placed(cachedGeo('corkscrewFerrule', () => new THREE.TorusGeometry(0.058, 0.024, 8, 20)), { pos: [0, 0.44, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(cachedGeo('corkscrewCollar', () => new THREE.CylinderGeometry(0.048, 0.048, 0.08, 12)), { pos: [0, 0.4, 0] }),
    ]),
    Materials.gold(),
  );
  group.add(goldMesh);
  const metalMesh = new THREE.Mesh(
    mergedGeo('corkscrewMetal', () => [
      placed(cachedGeo('corkscrewShaft', () => new THREE.CylinderGeometry(0.035, 0.035, 0.5, 10)), { pos: [0, 0.2, 0] }),
      placed(
        cachedGeo('corkscrewHelix', () => {
          const pts = [];
          const turns = 2.6;
          const steps = 44;
          for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const a = t * turns * Math.PI * 2;
            pts.push(new THREE.Vector3(Math.cos(a) * 0.12, -0.05 - t * 0.48, Math.sin(a) * 0.12));
          }
          return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.028, 6, false);
        }),
        { pos: [0, 0.05, 0] },
      ),
    ]),
    Materials.metal(),
  );
  group.add(metalMesh);
  group.position.y = 0.05;
  group.userData.kind = 'corkscrew';
  return group;
}

export function createLeaf(kind = 'green') {
  const dry = kind === 'dry';
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(leafGeometry(dry ? 'dry' : 'green'), dry ? Materials.leafDry() : Materials.leaf());
  mesh.scale.setScalar(dry ? 1.08 : 1.15);
  mesh.castShadow = true;
  group.add(mesh);
  group.userData.kind = dry ? 'dry-leaf' : 'leaf';
  return group;
}

export function createStone() {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    cachedGeo('stone', () => new THREE.DodecahedronGeometry(0.42, 1)),
    Materials.stone(),
  );
  mesh.scale.set(1.1, 0.86, 0.94);
  mesh.castShadow = true;
  group.add(mesh);
  group.userData.kind = 'stone';
  return group;
}

export function createRottenFruit() {
  const group = new THREE.Group();
  const def = FRUIT_PROFILES.apple;
  const mesh = new THREE.Mesh(fruitGeometry('apple', 0), Materials.rotten());
  mesh.position.y = -def.offset;
  mesh.scale.set(0.92, 0.82, 0.95);
  mesh.rotation.z = 0.05;
  mesh.castShadow = true;
  group.add(mesh);
  const dryParts = new THREE.Mesh(
    mergedDetailGeo('rottenDry', (detail) => [
      placed(cachedDetailGeo('rotSpot', (d) => new THREE.SphereGeometry(0.16, d === 'high' ? 10 : 7, d === 'high' ? 8 : 6)), { pos: [0.28, 0.08, 0.42] }),
      placed(cachedDetailGeo('rotSpot2', (d) => new THREE.SphereGeometry(0.11, d === 'high' ? 10 : 7, d === 'high' ? 8 : 6)), { pos: [-0.32, 0.16, -0.26], scale: [1.2, 0.8, 1] }),
      placed(cachedDetailGeo('rotSpot3', (d) => new THREE.SphereGeometry(0.085, d === 'high' ? 9 : 6, d === 'high' ? 7 : 5)), { pos: [0.06, -0.18, 0.5], scale: [1.3, 0.7, 0.9] }),
      placed(leafGeometry('dry'), { pos: [-0.16, 0.42, 0.06], rot: [0.3, 0.2, 1.5], scale: 0.34 }),
    ]),
    Materials.leafDry(),
  );
  group.add(dryParts);
  const mold = new THREE.Mesh(
    mergedDetailGeo('rotMold', (detail) => [
      placed(
        cachedDetailGeo('rotMoldGeo', (d) => new THREE.SphereGeometry(0.13, d === 'high' ? 10 : 7, d === 'high' ? 8 : 5)),
        { pos: [0, 0, 0], scale: [1.1, 0.6, 1.1] },
      ),
      placed(
        cachedDetailGeo('rotMoldGeo', (d) => new THREE.SphereGeometry(0.13, d === 'high' ? 10 : 7, d === 'high' ? 8 : 5)),
        { pos: [0.12, 0.05, 0.08], scale: [0.7, 0.45, 0.8] },
      ),
    ]),
    std('rotMold', { color: 0x6b6a3a, roughness: 0.95 }),
  );
  mold.position.set(0.12, 0.34, -0.3);
  group.add(mold);

  group.userData.kind = 'rotten';
  return group;
}

export function createCrate(options = {}) {
  const group = new THREE.Group();
  const box = new THREE.Mesh(cachedGeo('crate', () => new THREE.BoxGeometry(1.7, 1.1, 1.1)), Materials.crate());
  box.castShadow = true;
  box.receiveShadow = true;
  group.add(box);
  // Raised battens on the camera-facing side: the crate reads as joined planks.
  const battenH = cachedGeo('crateBattenH', () => new THREE.BoxGeometry(1.76, 0.09, 0.05));
  const battenV = cachedGeo('crateBattenV', () => new THREE.BoxGeometry(0.09, 1.02, 0.05));
  const battens = new THREE.Mesh(
    mergedGeo('crateBattens', () => [
      placed(battenH, { pos: [0, -0.47, 0.575] }),
      placed(battenH, { pos: [0, 0.47, 0.575] }),
      placed(battenV, { pos: [-0.8, 0, 0.575] }),
      placed(battenV, { pos: [0.8, 0, 0.575] }),
    ]),
    Materials.woodDark(),
  );
  group.add(battens);
  // Nail heads along the battens and a stamped brand stencil share one mesh.
  const nailGeo = cachedGeo('crateNail', () => new THREE.SphereGeometry(0.022, 6, 5));
  const details = new THREE.Mesh(
    mergedGeo('crateDetails', () => {
      const parts = [];
      for (const x of [-0.8, -0.4, 0, 0.4, 0.8]) {
        for (const y of [-0.47, 0.47]) parts.push(placed(nailGeo, { pos: [x, y, 0.604] }));
      }
      for (const y of [-0.24, 0, 0.24]) {
        for (const x of [-0.8, 0.8]) parts.push(placed(nailGeo, { pos: [x, y, 0.604] }));
      }
      parts.push(
        placed(cachedGeo('crateStencilRing', () => new THREE.RingGeometry(0.12, 0.16, 4, 1)), {
          pos: [0, 0, 0.556],
        }),
      );
      parts.push(
        placed(cachedGeo('crateStencilBar', () => new THREE.BoxGeometry(0.3, 0.026, 0.012)), {
          pos: [0, 0, 0.556],
        }),
      );
      return parts;
    }),
    std('crateDetails', { color: 0x2c1a12, roughness: 0.58, metalness: 0.28 }),
  );
  group.add(details);
  group.userData.kind = 'crate';
  return group;
}

export function createLabel(options = {}) {
  const group = new THREE.Group();
  // Paper card, gold foil backing and bordo wax seal tint into one mesh.
  const card = new THREE.Mesh(
    mergedGeo('labelCardMesh', () => [
      tinted(placed(cachedGeo('labelCard', () => new THREE.BoxGeometry(0.95, 1.2, 0.06))), 0xffffff),
      tinted(
        placed(cachedGeo('labelBacking', () => new THREE.BoxGeometry(1.01, 1.26, 0.03)), { pos: [0, 0, -0.012] }),
        0xe0a93f,
      ),
      tinted(
        placed(cachedGeo('labelSeal', () => new THREE.CylinderGeometry(0.085, 0.095, 0.03, 18)), {
          pos: [0.32, -0.42, 0.038],
          rot: [Math.PI / 2, 0, 0],
        }),
        0x690d24,
      ),
    ]),
    std('labelCard:labelReserva', { map: tex('labelReserva'), roughness: 0.52, vertexColors: true }),
  );
  card.castShadow = true;
  group.add(card);
  group.userData.kind = 'label';
  return group;
}

export function createTarget(kind = 'standard') {
  const group = new THREE.Group();
  const gold = kind === 'gold';
  const discGeo = (r, thick) => cachedGeo(`targetDisc:${r}:${thick}`, () => new THREE.CylinderGeometry(r, r, thick, 30));
  const rimGeo = cachedGeo('targetRim', () => new THREE.TorusGeometry(0.8, 0.045, 8, 30));
  const bandGeo = cachedGeo('targetBandRing', () => new THREE.TorusGeometry(0.655, 0.018, 6, 30));
  const innerGeo = cachedGeo('targetInnerRing', () => new THREE.TorusGeometry(0.395, 0.016, 6, 30));
  const studGeo = cachedGeo('targetStud', () => new THREE.SphereGeometry(0.085, 14, 10));
  const discPart = (r, thick, z) => placed(discGeo(r, thick), { pos: [0, 0, z], rot: [Math.PI / 2, 0, 0] });
  const addMesh = (geo, mat) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };
  if (!gold) {
    addMesh(
      mergedGeo('targetCreamStd', () => [discPart(0.8, 0.07, 0), placed(innerGeo, { pos: [0, 0, 0.07] })]),
      Materials.cream(),
    );
    addMesh(
      mergedGeo('targetBordoStd', () => [discPart(0.53, 0.09, 0.02), placed(studGeo, { pos: [0, 0, 0.11] })]),
      Materials.bordo(),
    );
    addMesh(
      mergedGeo('targetGoldStd', () => [
        discPart(0.26, 0.11, 0.04),
        placed(rimGeo),
        placed(bandGeo, { pos: [0, 0, 0.04] }),
      ]),
      Materials.gold(),
    );
  } else {
    addMesh(
      mergedGeo('targetGoldBase', () => [
        discPart(0.8, 0.07, 0),
        discPart(0.53, 0.09, 0.02),
        placed(rimGeo),
        placed(bandGeo, { pos: [0, 0, 0.04] }),
      ]),
      Materials.goldGlow(),
    );
    addMesh(
      mergedGeo('targetCreamGold', () => [
        discPart(0.26, 0.11, 0.04),
        placed(innerGeo, { pos: [0, 0, 0.07] }),
        placed(studGeo, { pos: [0, 0, 0.11] }),
      ]),
      Materials.cream(),
    );
  }
  if (gold) {
    const halo = createGlowSprite(0xffd88a, 3.2);
    halo.position.z = -0.15;
    group.add(halo);
  }
  group.userData.kind = gold ? 'target-gold' : 'target';
  group.userData.discs = group.children.filter((c) => c.isMesh);
  return group;
}

export function createBasket(options = {}) {
  const group = new THREE.Group();
  const wall = new THREE.Mesh(
    mergedGeo('basketWallMesh', () => [
      placed(cachedGeo('basketWall', () => new THREE.CylinderGeometry(1.0, 0.72, 0.95, 20, 1, true))),
      placed(cachedGeo('basketBinding', () => new THREE.TorusGeometry(1.015, 0.034, 6, 30)), {
        pos: [0, 0.475, 0],
        rot: [Math.PI / 2, 0, 0],
      }),
      placed(cachedGeo('basketBandMid', () => new THREE.TorusGeometry(0.925, 0.022, 6, 28)), {
        pos: [0, 0.22, 0],
        rot: [Math.PI / 2, 0, 0],
      }),
      placed(cachedGeo('basketBandLow', () => new THREE.TorusGeometry(0.795, 0.022, 6, 28)), {
        pos: [0, -0.22, 0],
        rot: [Math.PI / 2, 0, 0],
      }),
    ]),
    Materials.weave(),
  );
  wall.castShadow = true;
  wall.receiveShadow = true;
  group.add(wall);
  // Floor and top/base wooden rims merge into a single wood mesh.
  const wood = new THREE.Mesh(
    mergedGeo('basketWood', () => [
      placed(cachedGeo('basketFloor', () => new THREE.CircleGeometry(0.74, 20)), {
        pos: [0, -0.47, 0],
        rot: [-Math.PI / 2, 0, 0],
      }),
      placed(cachedGeo('basketRim', () => new THREE.TorusGeometry(1.0, 0.075, 8, 30)), {
        pos: [0, 0.475, 0],
        rot: [Math.PI / 2, 0, 0],
      }),
      placed(cachedGeo('basketBaseRim', () => new THREE.TorusGeometry(0.73, 0.05, 8, 26)), {
        pos: [0, -0.47, 0],
        rot: [Math.PI / 2, 0, 0],
      }),
    ]),
    Materials.woodLight(),
  );
  wood.castShadow = true;
  group.add(wood);
  // Gold badge and its raised inner plate share one mesh.
  const badge = new THREE.Mesh(
    mergedGeo('basketBadgeMesh', () => [
      placed(cachedGeo('basketBadge', () => new THREE.PlaneGeometry(0.62, 0.34)), {
        pos: [0, 0.03, 0.86],
        rot: [-0.14, 0, 0],
      }),
      placed(cachedGeo('basketBadgePlate', () => new THREE.PlaneGeometry(0.5, 0.24)), {
        pos: [0, 0.032, 0.872],
        rot: [-0.14, 0, 0],
      }),
    ]),
    Materials.gold(),
  );
  group.add(badge);
  group.userData.kind = 'basket';
  group.userData.halfWidth = 1.0;
  group.userData.height = 0.95;
  return group;
}

export function glowMaterial(color) {
  return new THREE.SpriteMaterial({
    map: tex('glow'),
    color,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.72,
  });
}

export function createGlowSprite(color = 0xffd88a, size = 1.5) {
  const sprite = new THREE.Sprite(glowMaterial(color));
  sprite.scale.set(size, size, 1);
  return sprite;
}

/** A simple vine post (trunk + leaves + small cluster) for decorative rows. */
export function createVinePost(options = {}) {
  const group = new THREE.Group();
  const clusterOpts = { leaf: false, count: 10 };
  const postWood = new THREE.Mesh(
    mergedDetailGeo('vinePostWood', () => [
      placed(cachedGeo('vineTrunk', () => new THREE.CylinderGeometry(0.045, 0.07, 1.9, 8)), { pos: [0, 0.95, 0] }),
      placed(cachedGeo('vineBar', () => new THREE.CylinderGeometry(0.03, 0.03, 1.2, 8)), {
        pos: [0, 1.62, 0],
        rot: [0, 0, Math.PI / 2],
      }),
      placed(
        cachedGeo('vineTwist', () => {
          const pts = [];
          for (let k = 0; k <= 12; k++) {
            const t = k / 12;
            const a = t * Math.PI * 3.4;
            pts.push(new THREE.Vector3(Math.cos(a) * 0.075, t * 1.5, Math.sin(a) * 0.075));
          }
          return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.02, 5, false);
        }),
        { pos: [0, 0.12, 0] },
      ),
      // Small cluster stem/pedicels bake into the same wood mesh at the
      // cluster's matching scale and offset.
      placed(clusterStemGeometry('red', clusterOpts), { pos: [0.32, 1.28, 0.08], scale: 0.5 }),
    ]),
    Materials.woodDark(),
  );
  postWood.castShadow = true;
  group.add(postWood);
  // Richer canopy of leaves merged into one mesh.
  const leaves = new THREE.Mesh(
    mergedDetailGeo('vinePostLeaves', () => {
      const parts = [];
      const leaf = leafGeometry();
      const placements = [
        [-0.5, 1.56, 0.06, -0.9],
        [-0.32, 1.72, -0.05, 0.8],
        [-0.12, 1.6, 0.06, -0.7],
        [0.1, 1.75, -0.05, 0.95],
        [0.3, 1.6, 0.06, -0.85],
        [0.48, 1.72, -0.06, 0.75],
        [-0.42, 1.84, 0.04, 0.7],
        [0.38, 1.88, -0.04, -0.8],
      ];
      for (const [x, y, z, rz] of placements) {
        parts.push(placed(leaf, { pos: [x, y, z], rot: [0.12, 0, rz], scale: 0.52 }));
      }
      return parts;
    }),
    Materials.leaf(),
  );
  group.add(leaves);
  // Small hanging cluster berries: one instancedmesh sharing cached geometry/material.
  const layout = buildClusterLayout('red', clusterOpts);
  const profile = clusterProfile('red');
  const berries = new THREE.InstancedMesh(berryGeometry(), profile.material(), Math.max(1, layout.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < layout.length; i++) {
    const b = layout[i];
    v.set(b.x, b.y, b.z);
    e.set(b.tiltX, b.tiltY, b.tiltZ);
    q.setFromEuler(e);
    s.set(b.sx, b.sy, b.sz);
    m.compose(v, q, s);
    berries.setMatrixAt(i, m);
    berries.setColorAt(i, b.color);
  }
  berries.count = layout.length;
  berries.instanceMatrix.needsUpdate = true;
  if (berries.instanceColor) berries.instanceColor.needsUpdate = true;
  berries.castShadow = true;
  berries.userData.emitter = profile.emitter;
  berries.scale.setScalar(0.5);
  berries.position.set(0.32, 1.28, 0.08);
  group.add(berries);
  group.userData.kind = 'vinePost';
  return group;
}

/** Hanging lantern (gold frame + warm glowing body) for the menu feria. */
export function createLantern(options = {}) {
  const group = new THREE.Group();
  const frame = Materials.gold();
  const glassMat = std('lanternGlow', {
    color: 0xffe2a0,
    emissive: 0xffb347,
    emissiveIntensity: 1.2,
    roughness: 0.3,
    metalness: 0.05,
    transparent: true,
    opacity: 0.96,
  });
  const barGeo = cachedGeo('lanternBar', () => new THREE.BoxGeometry(0.022, 0.62, 0.022));
  const goldFrame = new THREE.Mesh(
    mergedGeo('lanternFrame', () => {
      const parts = [
        placed(cachedGeo('lanternRing', () => new THREE.TorusGeometry(0.1, 0.022, 6, 16)), { pos: [0, 0.56, 0] }),
        placed(cachedGeo('lanternCap', () => new THREE.CylinderGeometry(0.08, 0.24, 0.14, 12)), { pos: [0, 0.42, 0] }),
        placed(cachedGeo('lanternBase', () => new THREE.CylinderGeometry(0.2, 0.14, 0.1, 12)), { pos: [0, -0.24, 0] }),
        placed(cachedGeo('lanternFinial', () => new THREE.SphereGeometry(0.055, 8, 6)), { pos: [0, -0.32, 0] }),
        placed(cachedGeo('lanternMidRing', () => new THREE.TorusGeometry(0.196, 0.018, 6, 18)), {
          pos: [0, 0.06, 0],
          rot: [Math.PI / 2, 0, 0],
        }),
        placed(cachedGeo('lanternTopRing', () => new THREE.TorusGeometry(0.202, 0.022, 6, 18)), {
          pos: [0, 0.33, 0],
          rot: [Math.PI / 2, 0, 0],
        }),
        placed(cachedGeo('lanternBottomRing', () => new THREE.TorusGeometry(0.178, 0.022, 6, 18)), {
          pos: [0, -0.21, 0],
          rot: [Math.PI / 2, 0, 0],
        }),
      ];
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + i * (Math.PI / 2);
        parts.push(placed(barGeo, { pos: [Math.cos(a) * 0.19, 0.06, Math.sin(a) * 0.19] }));
      }
      return parts;
    }),
    frame,
  );
  group.add(goldFrame);
  const body = new THREE.Mesh(
    cachedGeo('lanternBody', () =>
      lathe([[0, -0.22], [0.17, -0.22], [0.2, -0.12], [0.205, 0.06], [0.18, 0.26], [0.12, 0.34], [0, 0.34]], 18),
    ),
    glassMat,
  );
  group.add(body);
  group.userData.kind = 'lantern';
  return group;
}

/** Wooden harvest cart (bed, rails, wheels, axle, pull handle) for the fair. */
export function createWineCart(options = {}) {
  const group = new THREE.Group();
  const railGeo = cachedGeo('cartRail', () => new THREE.BoxGeometry(2.3, 0.48, 0.08));
  const endGeo = cachedGeo('cartEnd', () => new THREE.BoxGeometry(0.08, 0.48, 1.05));
  const rimGeo = cachedGeo('cartWheelRim', () => new THREE.TorusGeometry(0.52, 0.055, 8, 24));
  const hubGeo = cachedGeo('cartWheelHub', () => new THREE.CylinderGeometry(0.12, 0.12, 0.14, 12));
  const spokeGeo = cachedGeo('cartSpoke', () => new THREE.BoxGeometry(0.06, 0.9, 0.05));
  const poleGeo = cachedGeo('cartHandlePole', () => new THREE.CylinderGeometry(0.05, 0.05, 1.9, 8));
  // Every wheel/cart part sharing a material is baked into one mesh per material.
  const woodMesh = new THREE.Mesh(
    mergedGeo('cartWood', () => {
      const parts = [placed(cachedGeo('cartBed', () => new THREE.BoxGeometry(2.3, 0.18, 1.05)), { pos: [0, 0.55, 0] })];
      for (const z of [0.68, -0.68]) {
        for (const rot of [0, Math.PI / 4, Math.PI / 2, (Math.PI * 3) / 4]) {
          parts.push(placed(spokeGeo, { pos: [-0.35, 0.52, z], rot: [0, 0, rot] }));
        }
      }
      return parts;
    }),
    Materials.wood(),
  );
  group.add(woodMesh);
  const woodDarkMesh = new THREE.Mesh(
    mergedGeo('cartWoodDark', () => {
      const parts = [];
      for (const z of [0.5, -0.5]) parts.push(placed(railGeo, { pos: [0, 0.86, z] }));
      for (const x of [-1.12, 1.12]) parts.push(placed(endGeo, { pos: [x, 0.86, 0] }));
      for (const z of [0.68, -0.68]) parts.push(placed(rimGeo, { pos: [-0.35, 0.52, z] }));
      for (const z of [0.42, -0.42]) {
        parts.push(placed(poleGeo, { pos: [1.95, 0.82, z], rot: [0, 0, Math.PI / 2 - 0.18] }));
      }
      parts.push(
        placed(cachedGeo('cartHandleBar', () => new THREE.CylinderGeometry(0.05, 0.05, 0.95, 8)), {
          pos: [2.86, 0.99, 0],
          rot: [Math.PI / 2, 0, 0],
        }),
      );
      return parts;
    }),
    Materials.woodDark(),
  );
  group.add(woodDarkMesh);
  const tireGeo = cachedGeo('cartTire', () => new THREE.TorusGeometry(0.575, 0.02, 6, 24));
  const ironMesh = new THREE.Mesh(
    mergedGeo('cartIron', () => {
      const parts = [];
      for (const z of [0.68, -0.68]) {
        parts.push(placed(hubGeo, { pos: [-0.35, 0.52, z], rot: [Math.PI / 2, 0, 0] }));
        parts.push(placed(tireGeo, { pos: [-0.35, 0.52, z] }));
      }
      parts.push(
        placed(cachedGeo('cartAxle', () => new THREE.CylinderGeometry(0.055, 0.055, 1.6, 10)), {
          pos: [-0.35, 0.52, 0],
          rot: [Math.PI / 2, 0, 0],
        }),
      );
      return parts;
    }),
    Materials.iron(),
  );
  group.add(ironMesh);
  group.userData.kind = 'wine-cart';
  return group;
}

// Unified wine-world objects (Sommelier pairs, harvest specials, decorations).
// 16 kinds adapted to the Vino a Rodriguez universe.
export const WINE_OBJECT_KINDS = [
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
];

export const WINE_OBJECT_LABELS = {
  'bottle-tinto': 'Vino tinto',
  'bottle-blanco': 'Vino blanco',
  'glass-tinto': 'Copa de tinto',
  'glass-blanco': 'Copa de blanco',
  'grapes-tintas': 'Racimo tinto',
  'grapes-malbec': 'Malbec',
  'grapes-blancas': 'Racimo blanco',
  'grapes-torrontes': 'Torrontés',
  'barrel': 'Barrica de roble',
  'cork': 'Corcho',
  'label': 'Etiqueta',
  'aroma': 'Aromas',
  'queso': 'Queso',
  'chocolate': 'Chocolate',
  'fiambre': 'Fiambre',
  'tabla': 'Tabla de picada',
};

export function createWineObject(kind, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  switch (kind) {
    case 'bottle-red':
    case 'bottle-tinto':
      return createBottle('red', opts);
    case 'bottle-white':
    case 'bottle-blanco':
      return createBottle('white', opts);
    case 'bottle-rose':
    case 'bottle-rosado':
      return createBottle('rose', opts);
    case 'bottle-gold':
      return createBottle('gold', opts);
    case 'glass-red':
    case 'glass-tinto':
      return createGlass('red', opts);
    case 'glass-white':
    case 'glass-blanco':
      return createGlass('white', opts);
    case 'grapes-red':
    case 'grapes-tintas':
      return createGrapeCluster('red', opts);
    case 'grapes-white':
    case 'grapes-blancas':
      return createGrapeCluster('white', opts);
    case 'grapes-malbec':
      return createGrapeCluster('malbec', opts);
    case 'grapes-torrontes':
      return createGrapeCluster('torrontes', opts);
    case 'grapes-gold':
      return createGrapeCluster('gold', opts);
    case 'grapes-special':
      return createGrapeCluster('special', opts);
    case 'grapes-rotten':
      return createGrapeCluster('rotten', opts);
    case 'barrel':
      return createBarrel(opts);
    case 'cork':
      return createCork(opts);
    case 'cork-gold':
      return createCorkGold(opts);
    case 'corkscrew':
      return createCorkscrew(opts);
    case 'leaf':
      return createLeaf('green', opts);
    case 'dry-leaf':
      return createLeaf('dry', opts);
    case 'label':
      return createLabel(opts);
    case 'crate':
      return createCrate(opts);
    case 'apple':
      return createFruitGroup('apple', opts);
    case 'pear':
      return createFruitGroup('pear', opts);
    case 'peach':
      return createFruitGroup('peach', opts);
    case 'stone':
      return createStone(opts);
    case 'rotten':
      return createRottenFruit(opts);
    case 'queso':
      return createCheese(opts);
    case 'chocolate':
      return createChocolate(opts);
    case 'fiambre':
      return createFiambre(opts);
    case 'tabla':
      return createTabla(opts);
    case 'aroma':
      return createAroma(opts);
    case 'target':
      return createTarget('standard', opts);
    case 'target-gold':
      return createTarget('gold', opts);
    default:
      return createGrapeCluster('red', opts);
  }
}

/**
 * Build a THREE.LOD with high, medium and low detail levels of a wine object.
 * Distances must be three ascending non-negative numbers; the active global
 * detail level is preserved.
 */
export function createWineObjectLOD(kind, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const { distances = [0, 16, 36] } = opts;
  if (
    !Array.isArray(distances) ||
    distances.length !== 3 ||
    !distances.every((d) => typeof d === 'number' && Number.isFinite(d) && d >= 0) ||
    !(distances[0] < distances[1] && distances[1] < distances[2])
  ) {
    throw new Error('createWineObjectLOD: distances must be 3 ascending non-negative numbers');
  }
  const previous = getModelDetail();
  const levels = [];
  try {
    for (const detail of ['high', 'medium', 'low']) {
      setModelDetail(detail);
      levels.push(createWineObject(kind));
    }
  } finally {
    setModelDetail(previous);
  }
  const lod = new THREE.LOD();
  levels.forEach((object, i) => lod.addLevel(object, distances[i]));
  return lod;
}
