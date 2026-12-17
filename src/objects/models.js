import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, buildTexture } from './textures.js';
import { mulberry32 } from '../core/utils.js';

// ---------------------------------------------------------------------------
// Shared procedural textures, materials and geometries. They are created once
// and reused across sessions so the totem never grows its GPU footprint while
// games are created and destroyed.
// ---------------------------------------------------------------------------
const texCache = new Map();
const matCache = new Map();
const geoCache = new Map();

export function tex(name) {
  if (!texCache.has(name)) texCache.set(name, buildTexture(name, null));
  return texCache.get(name);
}

function cachedMat(key, make) {
  if (!matCache.has(key)) matCache.set(key, make());
  return matCache.get(key);
}

function cachedGeo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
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

function lathe(points, segments = 20, phiStart = 0, phiLength = Math.PI * 2) {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
    phiStart,
    phiLength,
  );
}

function std(key, params) {
  return cachedMat(key, () => new THREE.MeshStandardMaterial(params));
}

function phys(key, params) {
  return cachedMat(key, () => new THREE.MeshPhysicalMaterial(params));
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------
export const Materials = {
  gold: () =>
    std('gold', {
      color: PALETTE.oro,
      metalness: 1,
      roughness: 0.17,
      emissive: 0x5a3a08,
      emissiveIntensity: 0.28,
      envMapIntensity: 1.65,
    }),
  goldGlow: () =>
    std('goldGlow', {
      color: 0xf7c96a,
      metalness: 0.95,
      roughness: 0.15,
      emissive: 0xd6a044,
      emissiveIntensity: 0.6,
      envMapIntensity: 1.8,
    }),
  berry: (color) =>
    phys(`berry:${color}`, {
      color,
      roughness: 0.27,
      clearcoat: 0.82,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.15,
    }),
  fruit: (color) =>
    phys(`fruit:${color}`, {
      color,
      map: tex('fruit'),
      bumpMap: tex('fruit'),
      bumpScale: 0.008,
      roughness: 0.42,
      clearcoat: 0.38,
      clearcoatRoughness: 0.34,
      side: THREE.DoubleSide,
    }),
  flesh: (color) =>
    std(`flesh:${color}`, { color, roughness: 0.62, side: THREE.DoubleSide }),
  rotten: () =>
    std('rotten', { color: 0x403018, roughness: 0.88, flatShading: false }),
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
  // Wood, cork and cloth reuse their color map as a cheap bump source, so the
  // surfaces catch light with real grain depth without extra textures.
  cork: () => std('cork', { map: tex('cork'), roughness: 0.88, bumpMap: tex('cork'), bumpScale: 0.014 }),
  wood: () => std('wood', { map: tex('wood'), roughness: 0.75, bumpMap: tex('wood'), bumpScale: 0.014 }),
  woodLight: () => std('woodLight', { map: tex('woodLight'), roughness: 0.68, bumpMap: tex('woodLight'), bumpScale: 0.014 }),
  woodDark: () => std('woodDark', { map: tex('woodDark'), roughness: 0.78, bumpMap: tex('woodDark'), bumpScale: 0.018 }),
  barrelWood: () => std('barrelWood', { map: tex('barrel'), roughness: 0.74, bumpMap: tex('barrel'), bumpScale: 0.016 }),
  metal: () => std('metal', { color: 0x8c8173, metalness: 0.88, roughness: 0.3, envMapIntensity: 1.3 }),
  iron: () => std('iron', { color: 0x43333a, metalness: 0.82, roughness: 0.42, envMapIntensity: 1.05 }),
  copper: () => std('copper', { color: 0xc5853e, metalness: 0.88, roughness: 0.28, envMapIntensity: 1.35 }),
  stem: () => std('stem', { color: 0x62452a, roughness: 0.82 }),
  leaf: () => std('leaf', { color: PALETTE.hoja, map: tex('leaf'), bumpMap: tex('leaf'), bumpScale: 0.005, roughness: 0.72, side: THREE.DoubleSide }),
  leafDry: () => std('leafDry', { color: PALETTE.hojaSeca, map: tex('leaf'), bumpMap: tex('leaf'), bumpScale: 0.004, roughness: 0.86, side: THREE.DoubleSide }),
  stone: () => std('stone', { color: 0x7b7066, map: tex('stone'), bumpMap: tex('stone'), bumpScale: 0.013, roughness: 0.84, flatShading: true }),
  crate: () => std('crate', { map: tex('crate'), roughness: 0.72, bumpMap: tex('crate'), bumpScale: 0.016 }),
  weave: () => std('weave', { map: tex('weave'), roughness: 0.78, bumpMap: tex('weave'), bumpScale: 0.01, side: THREE.DoubleSide }),
  cream: () => std('cream', { color: PALETTE.crema, roughness: 0.5 }),
  bordo: () => std('bordo', { color: PALETTE.bordo, roughness: 0.45 }),
  vino: () => std('vino', { color: PALETTE.vino, roughness: 0.42 }),
  negro: () => std('negro', { color: PALETTE.negro, roughness: 0.72 }),
  vineyard: () => std('vineyard', { map: tex('vineyard'), roughness: 1 }),
  marble: () => std('marble', { map: tex('marble'), roughness: 0.28, metalness: 0.2, envMapIntensity: 1.2 }),
  label: (name = 'labelReserva') =>
    std(`label:${name}`, { map: tex(name), roughness: 0.55 }),
};

// ---------------------------------------------------------------------------
// Object geometry helpers
// ---------------------------------------------------------------------------
const BOTTLE_PROFILE = [
  [0, 0],
  [0.36, 0],
  [0.4, 0.06],
  [0.4, 1.78],
  [0.36, 2.02],
  [0.2, 2.3],
  [0.155, 2.44],
  [0.155, 2.84],
  [0.185, 2.88],
  [0.185, 2.94],
  [0.13, 2.97],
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
const BARREL_PROFILE = [
  [0, 0],
  [0.52, 0],
  [0.64, 0.1],
  [0.73, 0.45],
  [0.77, 0.8],
  [0.73, 1.15],
  [0.64, 1.5],
  [0.52, 1.6],
  [0, 1.6],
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

const berryColorVariants = Array.from({ length: CLUSTER_BERRY_COUNT }, (_, i) => {
  const random = mulberry32(1171 + i);
  return new THREE.Color().setRGB(
    0.88 + random() * 0.2,
    0.88 + random() * 0.2,
    0.88 + random() * 0.2,
  );
});

const clusterLayout = (() => {
  const r = mulberry32(4242);
  const items = [];
  for (let i = 0; i < CLUSTER_BERRY_COUNT; i++) {
    const t = i / (CLUSTER_BERRY_COUNT - 1); // 0 = tip (bottom), 1 = shoulders (top)
    const y = 0.62 - t * 1.12;
    const ring = 0.03 + 0.42 * Math.pow(t, 0.8);
    const angle = i * 2.39996 + t * 2.2;
    const jitter = 0.9 + r() * 0.2;
    items.push({
      x: Math.cos(angle) * ring * jitter,
      y: y + (r() - 0.5) * 0.08,
      z: Math.sin(angle) * ring * 0.86 * jitter,
      s: (0.155 + 0.055 * t) * (0.94 + r() * 0.12),
      side: Math.cos(angle) >= 0 ? 1 : -1,
    });
  }
  return items;
})();

function berryGeometry() {
  return cachedGeo('berry', () => new THREE.SphereGeometry(1, 14, 12));
}

function clusterStemGeometry() {
  return cachedGeo('clusterStem', () => new THREE.CylinderGeometry(0.035, 0.05, 0.42, 8));
}

function tendrilGeometry() {
  return cachedGeo('clusterTendril', () => {
    const pts = [];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      const a = t * Math.PI * 2.6;
      pts.push(new THREE.Vector3(Math.cos(a) * (0.1 + t * 0.08), t * 0.36, Math.sin(a) * (0.1 + t * 0.08)));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.018, 5, false);
  });
}

function leafGeometry() {
  return cachedGeo('leaf', () => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    // Slightly serrated edges follow the leaf silhouette without adding meshes.
    for (let i = 1; i <= 20; i++) {
      const t = i / 20;
      const edge = 0.4 * Math.pow(Math.sin(Math.PI * t), 0.82);
      const tooth = i < 20 ? (i % 2 ? 0.024 : -0.008) * Math.sin(Math.PI * t) : 0;
      shape.lineTo(edge + tooth, t);
    }
    for (let i = 19; i > 0; i--) {
      const t = i / 20;
      const edge = 0.4 * Math.pow(Math.sin(Math.PI * t), 0.82);
      const tooth = i < 20 ? (i % 2 ? 0.024 : -0.008) * Math.sin(Math.PI * t) : 0;
      shape.lineTo(-edge - tooth, t);
    }
    shape.lineTo(0, 0);
    const geo = new THREE.ShapeGeometry(shape, 10);
    geo.center();
    // Fold along the midrib so the leaf catches rim light as a 3D blade
    // instead of a flat green blob.
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      pos.setZ(i, -Math.abs(x) * 0.3 + Math.sin((y + 0.5) * Math.PI) * 0.05);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  });
}

function fruitGeometry(kind, half = 0) {
  const def = FRUIT_PROFILES[kind];
  return cachedGeo(`fruit:${kind}:${half}`, () =>
    half === 0
      ? lathe(def.points, 20)
      : lathe(def.points, 12, half === 1 ? 0 : Math.PI, Math.PI),
  );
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
  const { leaf = true, count = CLUSTER_BERRY_COUNT } = options;
  const group = new THREE.Group();
  let material;
  let emitter = 0;
  if (kind === 'gold') {
    material = Materials.goldGlow();
    emitter = 0.9;
  } else if (kind === 'special') {
    material = Materials.berry(0x9b2d6b);
    emitter = 0.35;
  } else if (kind === 'rotten') {
    material = Materials.rotten();
  } else if (kind === 'malbec') {
    material = Materials.berry(PALETTE.uvaMalbec);
  } else if (kind === 'torrontes') {
    material = Materials.berry(PALETTE.uvaTorrontes);
  } else if (kind === 'white') {
    material = Materials.berry(PALETTE.uvaBlanca);
  } else {
    material = Materials.berry(PALETTE.uvaTinta);
  }
  const mesh = new THREE.InstancedMesh(berryGeometry(), material, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const b = clusterLayout[i % clusterLayout.length];
    v.set(b.x, b.y, b.z);
    s.set(b.s, b.s * 1.08, b.s);
    m.compose(v, q, s);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, berryColorVariants[i % berryColorVariants.length]);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.userData.emitter = emitter;
  group.add(mesh);

  const stem = new THREE.Mesh(
    mergedGeo('clusterStemTendril', () => [
      placed(clusterStemGeometry(), { pos: [0, 0.8, 0] }),
      placed(tendrilGeometry(), { pos: [0.02, 0.76, -0.04] }),
    ]),
    Materials.stem(),
  );
  stem.castShadow = true;
  group.add(stem);
  if (leaf) {
    const l = new THREE.Mesh(leafGeometry(), kind === 'rotten' ? Materials.leafDry() : Materials.leaf());
    l.scale.setScalar(0.85);
    l.position.set(0.22, 0.86, 0);
    l.rotation.set(0.15, 0, -0.8);
    group.add(l);
  }
  group.userData.kind = `grapes-${kind}`;
  return group;
}

function createClusterHalves(kind) {
  let material;
  if (kind === 'gold') material = Materials.goldGlow();
  else if (kind === 'special') material = Materials.berry(0x9b2d6b);
  else if (kind === 'white') material = Materials.berry(PALETTE.uvaBlanca);
  else material = Materials.berry(PALETTE.uvaTinta);
  const halves = [];
  for (const side of [1, -1]) {
    const g = new THREE.Group();
    const items = clusterLayout.filter((b) => (side > 0 ? b.side > 0 : b.side <= 0));
    const mesh = new THREE.InstancedMesh(berryGeometry(), material, Math.max(1, items.length));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    items.forEach((b, i) => {
      v.set(b.x, b.y, b.z);
      s.set(b.s, b.s * 1.08, b.s);
      m.compose(v, q, s);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, berryColorVariants[clusterLayout.indexOf(b) % berryColorVariants.length]);
    });
    mesh.count = items.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    g.add(mesh);
    if (side > 0) {
      const stem = new THREE.Mesh(clusterStemGeometry(), Materials.stem());
      stem.position.y = 0.8;
      g.add(stem);
    }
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
  const stem = new THREE.Mesh(cachedGeo('fruitStem', () => new THREE.CylinderGeometry(0.035, 0.05, 0.34, 6)), Materials.stem());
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
      cachedGeo(`fruitCap:${kind}`, () => new THREE.CircleGeometry(def.radius * 0.88, 14, 0, Math.PI)),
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
export function createSliceable(kind) {
  if (kind === 'grapes-red' || kind === 'grapes-white' || kind === 'grapes-gold' || kind === 'grapes-special') {
    const sub = kind.split('-')[1];
    return {
      group: createGrapeCluster(sub),
      halves: createClusterHalves(sub),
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
  return { group: createGrapeCluster('red'), halves: createClusterHalves('red'), radius: 0.58 };
}

export function createBottle(kind = 'red', options = {}) {
  const group = new THREE.Group();
  const tone = kind === 'tinto' ? 'red' : kind === 'blanco' ? 'white' : kind === 'rosado' ? 'rose' : kind;
  const isGold = tone === 'gold';
  const glassColor = isGold ? 0x8a5a1e : tone === 'white' ? 0x8f9a45 : tone === 'rose' ? 0x9a5560 : 0x17331f;
  const bottleMat = isGold ? Materials.goldGlow() : Materials.bottle(glassColor);
  // Glass body + shoulder seam + punt ring share one material: bake them into
  // a single mesh. The three gold foil rings merge into a second mesh.
  const bodyGeo = mergedGeo('bottleBody', () => [
    placed(cachedGeo('bottle', () => lathe(BOTTLE_PROFILE, 26)), { pos: [0, -1.485, 0] }),
    placed(cachedGeo('bottleSeam', () => new THREE.TorusGeometry(0.402, 0.012, 6, 26)), { pos: [0, 0.295, 0], rot: [Math.PI / 2, 0, 0] }),
    placed(cachedGeo('bottlePunt', () => new THREE.TorusGeometry(0.345, 0.014, 6, 24)), { pos: [0, -1.455, 0], rot: [Math.PI / 2, 0, 0] }),
  ]);
  const bottle = new THREE.Mesh(bodyGeo, bottleMat);
  bottle.castShadow = true;
  group.add(bottle);

  const labelName = options.label || (isGold ? 'labelGranReserva' : tone === 'white' ? 'labelBlanco' : tone === 'rose' ? 'labelMercado' : 'labelReserva');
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

  const capsule = new THREE.Mesh(
    cachedGeo('bottleCapsule', () => new THREE.CylinderGeometry(0.175, 0.17, 0.42, 18)),
    isGold ? Materials.gold() : tone === 'white' ? Materials.gold() : Materials.bordo(),
  );
  capsule.position.y = 1.2;
  group.add(capsule);

  group.userData.kind = `bottle-${tone}`;
  return group;
}

export function createGlass(kind = 'red') {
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
      cachedGeo('glassLiquid', () => new THREE.CylinderGeometry(0.41, 0.27, 0.4, 22)),
      Materials.wine(tone === 'white' ? 0xe6d28a : 0x7a1830),
    );
    liquid.position.y = 0.24;
    group.add(liquid);
    // Brighter meniscus disc on the wine surface.
    const surface = new THREE.Mesh(
      cachedGeo('glassMeniscus', () => new THREE.CylinderGeometry(0.412, 0.412, 0.016, 22)),
      Materials.wine(tone === 'white' ? 0xf2dfa0 : 0xa8183e),
    );
    surface.position.y = 0.446;
    group.add(surface);
  }
  group.userData.kind = `glass-${tone}`;
  return group;
}

/** Golden flying cork (Grape Ninja special). */
export function createCorkGold() {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(cachedGeo('cork', () => new THREE.CylinderGeometry(0.2, 0.167, 0.55, 20)), Materials.goldGlow());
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
export function createChocolate() {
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
      return parts;
    }),
    mat,
  );
  base.castShadow = true;
  group.add(base);
  // Embossed rim around the slab for a moulded chocolate look.
  const rim = new THREE.Mesh(
    cachedGeo('chocoRim', () => new THREE.BoxGeometry(0.99, 0.05, 0.66)),
    std('chocolateRim', { color: 0x3d2012, roughness: 0.55, metalness: 0.05 }),
  );
  rim.position.y = -0.035;
  group.add(rim);
  const foil = new THREE.Mesh(
    cachedGeo('chocoFoil', () => new THREE.BoxGeometry(0.34, 0.17, 0.65)),
    std('chocoFoil', { color: PALETTE.magenta, roughness: 0.3, metalness: 0.65 }),
  );
  foil.position.x = -0.62;
  group.add(foil);
  // Gold paper band wrapped around the foil wrapper.
  const foilBand = new THREE.Mesh(
    cachedGeo('chocoBand', () => new THREE.BoxGeometry(0.055, 0.185, 0.67)),
    std('chocoBand', { color: PALETTE.oro, roughness: 0.24, metalness: 0.95 }),
  );
  foilBand.position.x = -0.56;
  group.add(foilBand);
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
export function createTabla() {
  const group = new THREE.Group();
  const board = new THREE.Mesh(cachedGeo('tabla', () => new THREE.BoxGeometry(1.25, 0.09, 0.72)), Materials.woodLight());
  board.castShadow = true;
  group.add(board);
  // Darker plank seams and chamfered end caps give the board real joinery.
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
    ]),
    Materials.woodDark(),
  );
  group.add(darkWood);
  // Small gold brand plate inlaid on the top face.
  const plate = new THREE.Mesh(cachedGeo('tablaPlate', () => new THREE.BoxGeometry(0.34, 0.008, 0.1)), Materials.gold());
  plate.position.set(-0.42, 0.052, 0);
  group.add(plate);
  // Bordo leather strap loop on the handle tip.
  const strap = new THREE.Mesh(
    cachedGeo('tablaStrap', () => new THREE.TorusGeometry(0.075, 0.018, 6, 18)),
    Materials.bordo(),
  );
  strap.rotation.y = Math.PI / 2;
  strap.position.x = 1.04;
  group.add(strap);
  group.userData.kind = 'tabla';
  return group;
}

/** Aroma: small ceramic tasting cup with golden vapour swirls. */
export function createAroma() {
  const group = new THREE.Group();
  const cup = new THREE.Mesh(
    cachedGeo('aromaCup', () => lathe([[0, 0], [0.26, 0], [0.3, 0.06], [0.42, 0.34], [0.46, 0.62], [0.4, 0.64], [0.34, 0.36], [0.22, 0.12], [0, 0.1]], 24)),
    std('aromaCup', { color: PALETTE.crema, roughness: 0.32, metalness: 0.05 }),
  );
  cup.position.y = -0.32;
  cup.castShadow = true;
  group.add(cup);
  const goldRings = new THREE.Mesh(
    mergedGeo('aromaGold', () => [
      placed(cachedGeo('aromaBand', () => new THREE.TorusGeometry(0.44, 0.035, 6, 22)), { pos: [0, 0.06, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(cachedGeo('aromaLip', () => new THREE.TorusGeometry(0.405, 0.014, 6, 22)), { pos: [0, 0.318, 0], rot: [Math.PI / 2, 0, 0] }),
    ]),
    Materials.gold(),
  );
  group.add(goldRings);
  const wineSurface = new THREE.Mesh(
    cachedGeo('aromaWine', () => new THREE.CircleGeometry(0.34, 22)),
    std('aromaWine', { color: 0x7a1028, roughness: 0.1, metalness: 0.12 }),
  );
  wineSurface.rotation.x = -Math.PI / 2;
  wineSurface.position.y = 0.272;
  group.add(wineSurface);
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
  const { withTop = false } = options;
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    cachedGeo('barrel', () => lathe(BARREL_PROFILE, 26)),
    Materials.barrelWood(),
  );
  body.position.y = -0.8;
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
  // Wooden chime rings at both ends read as separate staves and head.
  const chimeGeo = cachedGeo('barrelChime', () => new THREE.TorusGeometry(0.52, 0.026, 6, 26));
  const chimesMesh = new THREE.Mesh(
    mergedGeo('barrelChimes', () => [
      placed(chimeGeo, { pos: [0, 0.79, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(chimeGeo, { pos: [0, -0.79, 0], rot: [Math.PI / 2, 0, 0] }),
    ]),
    Materials.woodDark(),
  );
  group.add(chimesMesh);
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
    const bung = new THREE.Mesh(cachedGeo('bung', () => new THREE.CylinderGeometry(0.09, 0.09, 0.08, 12)), Materials.cork());
    bung.position.y = 0.8;
    group.add(bung);
  }
  group.userData.kind = 'barrel';
  return group;
}

export function createCork() {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    cachedGeo('cork', () => new THREE.CylinderGeometry(0.2, 0.167, 0.55, 20)),
    Materials.cork(),
  );
  mesh.castShadow = true;
  group.add(mesh);
  // Branded top face ring + a thin base bevel read as a real stamped cork.
  const stamp = new THREE.Mesh(
    cachedGeo('corkStamp', () => new THREE.TorusGeometry(0.165, 0.012, 6, 20)),
    Materials.bordo(),
  );
  stamp.rotation.x = Math.PI / 2;
  stamp.position.y = 0.272;
  group.add(stamp);
  const baseRing = new THREE.Mesh(
    cachedGeo('corkBaseRing', () => new THREE.TorusGeometry(0.17, 0.01, 6, 20)),
    Materials.woodDark(),
  );
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = -0.272;
  group.add(baseRing);
  group.userData.kind = 'cork';
  return group;
}

export function createCorkscrew() {
  const group = new THREE.Group();
  const handle = new THREE.Mesh(
    cachedGeo('corkscrewHandle', () => new THREE.CylinderGeometry(0.08, 0.1, 0.66, 10)),
    Materials.woodDark(),
  );
  handle.rotation.z = Math.PI / 2;
  handle.position.y = 0.62;
  group.add(handle);
  for (const x of [-0.36, 0.36]) {
    const cap = new THREE.Mesh(cachedGeo('corkscrewCap', () => new THREE.SphereGeometry(0.1, 10, 8)), Materials.gold());
    cap.position.set(x, 0.62, 0);
    group.add(cap);
  }
  const shaft = new THREE.Mesh(cachedGeo('corkscrewShaft', () => new THREE.CylinderGeometry(0.035, 0.035, 0.5, 10)), Materials.metal());
  shaft.position.y = 0.2;
  group.add(shaft);
  // Gold ferrule where the handle meets the steel shaft.
  const ferrule = new THREE.Mesh(
    cachedGeo('corkscrewFerrule', () => new THREE.TorusGeometry(0.058, 0.024, 8, 20)),
    Materials.gold(),
  );
  ferrule.rotation.x = Math.PI / 2;
  ferrule.position.y = 0.44;
  group.add(ferrule);
  const collar = new THREE.Mesh(
    cachedGeo('corkscrewCollar', () => new THREE.CylinderGeometry(0.048, 0.048, 0.08, 12)),
    Materials.gold(),
  );
  collar.position.y = 0.4;
  group.add(collar);
  const helix = new THREE.Mesh(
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
    Materials.metal(),
  );
  helix.position.y = 0.05;
  group.add(helix);
  group.position.y = 0.05;
  group.userData.kind = 'corkscrew';
  return group;
}

export function createLeaf(kind = 'green') {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(leafGeometry(), kind === 'dry' ? Materials.leafDry() : Materials.leaf());
  mesh.scale.setScalar(1.15);
  mesh.castShadow = true;
  group.add(mesh);
  group.userData.kind = kind === 'dry' ? 'dry-leaf' : 'leaf';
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
  mesh.scale.set(0.95, 0.9, 0.95);
  mesh.castShadow = true;
  group.add(mesh);
  const dryParts = new THREE.Mesh(
    mergedGeo('rottenDry', () => [
      placed(cachedGeo('rotSpot', () => new THREE.SphereGeometry(0.16, 8, 6)), { pos: [0.28, 0.08, 0.42] }),
      placed(cachedGeo('rotSpot2', () => new THREE.SphereGeometry(0.11, 8, 6)), { pos: [-0.32, 0.16, -0.26], scale: [1.2, 0.8, 1] }),
      placed(leafGeometry(), { pos: [-0.16, 0.42, 0.06], rot: [0.3, 0.2, 1.5], scale: 0.34 }),
    ]),
    Materials.leafDry(),
  );
  group.add(dryParts);
  const mold = new THREE.Mesh(
    cachedGeo('rotMold', () => new THREE.SphereGeometry(0.13, 8, 6)),
    std('rotMold', { color: 0x6b6a3a, roughness: 0.95 }),
  );
  mold.scale.set(1.1, 0.6, 1.1);
  mold.position.set(0.12, 0.34, -0.3);
  group.add(mold);

  group.userData.kind = 'rotten';
  return group;
}

export function createCrate() {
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
  group.userData.kind = 'crate';
  return group;
}

export function createLabel() {
  const group = new THREE.Group();
  const card = new THREE.Mesh(
    cachedGeo('labelCard', () => new THREE.BoxGeometry(0.95, 1.2, 0.06)),
    Materials.label('labelReserva'),
  );
  card.castShadow = true;
  group.add(card);
  // Gold foil backing border peeking around the paper + a bordo wax seal.
  const backing = new THREE.Mesh(
    cachedGeo('labelBacking', () => new THREE.BoxGeometry(1.01, 1.26, 0.03)),
    Materials.gold(),
  );
  backing.position.z = -0.012;
  group.add(backing);
  const wax = new THREE.Mesh(
    cachedGeo('labelSeal', () => new THREE.CylinderGeometry(0.085, 0.095, 0.03, 18)),
    Materials.bordo(),
  );
  wax.rotation.x = Math.PI / 2;
  wax.position.set(0.32, -0.42, 0.038);
  group.add(wax);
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
    addMesh(discPart(0.8, 0.07, 0), Materials.goldGlow());
    addMesh(
      mergedGeo('targetGoldGold', () => [
        discPart(0.53, 0.09, 0.02),
        placed(rimGeo),
        placed(bandGeo, { pos: [0, 0, 0.04] }),
      ]),
      Materials.gold(),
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

export function createBasket() {
  const group = new THREE.Group();
  const wall = new THREE.Mesh(
    mergedGeo('basketWallMesh', () => [
      placed(cachedGeo('basketWall', () => new THREE.CylinderGeometry(1.0, 0.72, 0.95, 20, 1, true))),
      placed(cachedGeo('basketBinding', () => new THREE.TorusGeometry(1.015, 0.034, 6, 30)), { pos: [0, 0.475, 0], rot: [Math.PI / 2, 0, 0] }),
    ]),
    Materials.weave(),
  );
  wall.castShadow = true;
  wall.receiveShadow = true;
  group.add(wall);
  const floor = new THREE.Mesh(
    cachedGeo('basketFloor', () => new THREE.CircleGeometry(0.74, 20)),
    Materials.wood(),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.47;
  group.add(floor);
  const rim = new THREE.Mesh(
    mergedGeo('basketRims', () => [
      placed(cachedGeo('basketRim', () => new THREE.TorusGeometry(1.0, 0.075, 8, 30)), { pos: [0, 0.475, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(cachedGeo('basketBaseRim', () => new THREE.TorusGeometry(0.73, 0.05, 8, 26)), { pos: [0, -0.47, 0], rot: [Math.PI / 2, 0, 0] }),
    ]),
    Materials.woodLight(),
  );
  rim.castShadow = true;
  group.add(rim);
  const badge = new THREE.Mesh(
    cachedGeo('basketBadge', () => new THREE.PlaneGeometry(0.62, 0.34)),
    Materials.gold(),
  );
  badge.position.set(0, 0.03, 0.86);
  badge.rotation.x = -0.14;
  group.add(badge);
  // Bordo inner plate with a gold rim reads as the brand crest on the basket.
  const badgePlate = new THREE.Mesh(
    cachedGeo('basketBadgePlate', () => new THREE.PlaneGeometry(0.5, 0.24)),
    Materials.bordo(),
  );
  badgePlate.position.set(0, 0.032, 0.872);
  badgePlate.rotation.x = -0.14;
  group.add(badgePlate);
  group.userData.kind = 'basket';
  group.userData.halfWidth = 1.0;
  group.userData.height = 0.95;
  return group;
}

const GLOW_MATS = new Map();
export function glowMaterial(color) {
  if (!GLOW_MATS.has(color)) {
    GLOW_MATS.set(
      color,
      new THREE.SpriteMaterial({
        map: tex('glow'),
        color,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.72,
      }),
    );
  }
  return GLOW_MATS.get(color);
}

export function createGlowSprite(color = 0xffd88a, size = 1.5) {
  const sprite = new THREE.Sprite(glowMaterial(color));
  sprite.scale.set(size, size, 1);
  return sprite;
}

/** A simple vine post (trunk + leaves + small cluster) for decorative rows. */
export function createVinePost() {
  const group = new THREE.Group();
  const postWood = new THREE.Mesh(
    mergedGeo('vinePostWood', () => [
      placed(cachedGeo('vineTrunk', () => new THREE.CylinderGeometry(0.045, 0.07, 1.9, 8)), { pos: [0, 0.95, 0] }),
      placed(cachedGeo('vineBar', () => new THREE.CylinderGeometry(0.03, 0.03, 1.2, 8)), { pos: [0, 1.62, 0], rot: [0, 0, Math.PI / 2] }),
    ]),
    Materials.woodDark(),
  );
  group.add(postWood);
  // Vine twist wrapped around the trunk for a tended-vineyard read.
  const vineTwist = new THREE.Mesh(
    cachedGeo('vineTwist', () => {
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const t = k / 12;
        const a = t * Math.PI * 3.4;
        pts.push(new THREE.Vector3(Math.cos(a) * 0.075, t * 1.5, Math.sin(a) * 0.075));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.02, 5, false);
    }),
    Materials.stem(),
  );
  vineTwist.position.y = 0.12;
  group.add(vineTwist);
  const leaves = new THREE.Mesh(
    mergedGeo('vinePostLeaves', () => {
      const parts = [];
      for (let i = 0; i < 6; i++) {
        parts.push(
          placed(leafGeometry(), {
            pos: [-0.45 + i * 0.18, 1.58 + (i % 2) * 0.13, 0.05 * (i % 2 ? 1 : -1)],
            rot: [0.1, 0, i % 2 ? 0.9 : -0.9],
            scale: 0.56,
          }),
        );
      }
      return parts;
    }),
    Materials.leaf(),
  );
  group.add(leaves);
  const cluster = createGrapeCluster('red', { leaf: false, count: 10 });
  cluster.scale.setScalar(0.5);
  cluster.position.set(0.32, 1.28, 0.08);
  group.add(cluster);
  return group;
}

/** Hanging lantern (gold frame + warm glowing body) for the menu feria. */
export function createLantern() {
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
  const goldFrame = new THREE.Mesh(
    mergedGeo('lanternFrame', () => [
      placed(cachedGeo('lanternRing', () => new THREE.TorusGeometry(0.1, 0.022, 6, 16)), { pos: [0, 0.56, 0] }),
      placed(cachedGeo('lanternCap', () => new THREE.CylinderGeometry(0.08, 0.24, 0.14, 12)), { pos: [0, 0.42, 0] }),
      placed(cachedGeo('lanternBase', () => new THREE.CylinderGeometry(0.2, 0.14, 0.1, 12)), { pos: [0, -0.24, 0] }),
      placed(cachedGeo('lanternFinial', () => new THREE.SphereGeometry(0.055, 8, 6)), { pos: [0, -0.32, 0] }),
    ]),
    frame,
  );
  group.add(goldFrame);
  const body = new THREE.Mesh(cachedGeo('lanternBody', () => new THREE.CylinderGeometry(0.2, 0.17, 0.56, 12)), glassMat);
  body.position.y = 0.06;
  group.add(body);
  group.userData.kind = 'lantern';
  return group;
}

/** Wooden harvest cart (bed, rails, wheels, axle, pull handle) for the fair. */
export function createWineCart() {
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
        for (const rot of [0, Math.PI / 2]) {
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
      parts.push(placed(cachedGeo('cartHandleBar', () => new THREE.CylinderGeometry(0.05, 0.05, 0.95, 8)), { pos: [2.86, 0.99, 0], rot: [Math.PI / 2, 0, 0] }));
      return parts;
    }),
    Materials.woodDark(),
  );
  group.add(woodDarkMesh);
  const ironMesh = new THREE.Mesh(
    mergedGeo('cartIron', () => {
      const parts = [];
      for (const z of [0.68, -0.68]) parts.push(placed(hubGeo, { pos: [-0.35, 0.52, z], rot: [Math.PI / 2, 0, 0] }));
      parts.push(placed(cachedGeo('cartAxle', () => new THREE.CylinderGeometry(0.055, 0.055, 1.6, 10)), { pos: [-0.35, 0.52, 0], rot: [Math.PI / 2, 0, 0] }));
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

export function createWineObject(kind) {
  switch (kind) {
    case 'bottle-red':
    case 'bottle-tinto':
      return createBottle('red');
    case 'bottle-white':
    case 'bottle-blanco':
      return createBottle('white');
    case 'bottle-rose':
    case 'bottle-rosado':
      return createBottle('rose');
    case 'bottle-gold':
      return createBottle('gold');
    case 'glass-red':
    case 'glass-tinto':
      return createGlass('red');
    case 'glass-white':
    case 'glass-blanco':
      return createGlass('white');
    case 'grapes-red':
    case 'grapes-tintas':
      return createGrapeCluster('red');
    case 'grapes-white':
    case 'grapes-blancas':
      return createGrapeCluster('white');
    case 'grapes-malbec':
      return createGrapeCluster('malbec');
    case 'grapes-torrontes':
      return createGrapeCluster('torrontes');
    case 'grapes-gold':
      return createGrapeCluster('gold');
    case 'grapes-special':
      return createGrapeCluster('special');
    case 'grapes-rotten':
      return createGrapeCluster('rotten');
    case 'barrel':
      return createBarrel();
    case 'cork':
      return createCork();
    case 'cork-gold':
      return createCorkGold();
    case 'corkscrew':
      return createCorkscrew();
    case 'leaf':
      return createLeaf('green');
    case 'dry-leaf':
      return createLeaf('dry');
    case 'label':
      return createLabel();
    case 'crate':
      return createCrate();
    case 'apple':
      return createFruitGroup('apple');
    case 'pear':
      return createFruitGroup('pear');
    case 'peach':
      return createFruitGroup('peach');
    case 'stone':
      return createStone();
    case 'rotten':
      return createRottenFruit();
    case 'queso':
      return createCheese();
    case 'chocolate':
      return createChocolate();
    case 'fiambre':
      return createFiambre();
    case 'tabla':
      return createTabla();
    case 'aroma':
      return createAroma();
    case 'target':
      return createTarget('standard');
    case 'target-gold':
      return createTarget('gold');
    default:
      return createGrapeCluster('red');
  }
}
