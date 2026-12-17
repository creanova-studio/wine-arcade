import * as THREE from 'three';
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
      roughness: 0.22,
      emissive: 0x4a3008,
      emissiveIntensity: 0.35,
      envMapIntensity: 1.4,
    }),
  goldGlow: () =>
    std('goldGlow', {
      color: 0xf5cf7a,
      metalness: 0.95,
      roughness: 0.18,
      emissive: 0xd6ad62,
      emissiveIntensity: 0.85,
      envMapIntensity: 1.6,
    }),
  berry: (color) =>
    phys(`berry:${color}`, {
      color,
      roughness: 0.26,
      clearcoat: 0.9,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.1,
    }),
  fruit: (color) =>
    phys(`fruit:${color}`, {
      color,
      roughness: 0.42,
      clearcoat: 0.35,
      clearcoatRoughness: 0.4,
      side: THREE.DoubleSide,
    }),
  flesh: (color) =>
    std(`flesh:${color}`, { color, roughness: 0.7, side: THREE.DoubleSide }),
  rotten: () =>
    std('rotten', { color: 0x4b3a1e, roughness: 0.95, flatShading: false }),
  bottle: (color, emissive = 0x000000) =>
    phys(`bottle:${color}:${emissive}`, {
      color,
      roughness: 0.06,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.5,
      emissive,
      emissiveIntensity: emissive ? 0.4 : 0,
    }),
  glass: () =>
    phys('glass', {
      color: 0xffffff,
      roughness: 0.04,
      metalness: 0,
      transparent: true,
      opacity: 0.26,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  wine: (color = 0x781f3a) =>
    phys(`wine:${color}`, {
      color,
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.92,
    }),
  cork: () => std('cork', { map: tex('cork'), roughness: 0.9 }),
  wood: () => std('wood', { map: tex('wood'), roughness: 0.72 }),
  woodLight: () => std('woodLight', { map: tex('woodLight'), roughness: 0.68 }),
  woodDark: () => std('woodDark', { map: tex('woodDark'), roughness: 0.8 }),
  metal: () => std('metal', { color: 0x55565e, metalness: 0.9, roughness: 0.34 }),
  iron: () => std('iron', { color: 0x2a2a30, metalness: 0.85, roughness: 0.5 }),
  copper: () => std('copper', { color: 0xb87333, metalness: 0.9, roughness: 0.3 }),
  stem: () => std('stem', { color: 0x5a4020, roughness: 0.85 }),
  leaf: () => std('leaf', { color: PALETTE.hoja, roughness: 0.7, side: THREE.DoubleSide }),
  leafDry: () => std('leafDry', { color: PALETTE.hojaSeca, roughness: 0.9, side: THREE.DoubleSide }),
  stone: () => std('stone', { color: 0x6b6560, roughness: 0.95, flatShading: true }),
  crate: () => std('crate', { map: tex('crate'), roughness: 0.8 }),
  weave: () => std('weave', { map: tex('weave'), roughness: 0.85, side: THREE.DoubleSide }),
  cream: () => std('cream', { color: PALETTE.crema, roughness: 0.6 }),
  bordo: () => std('bordo', { color: PALETTE.bordo, roughness: 0.55 }),
  vino: () => std('vino', { color: PALETTE.vino, roughness: 0.5 }),
  negro: () => std('negro', { color: PALETTE.negro, roughness: 0.8 }),
  vineyard: () => std('vineyard', { map: tex('vineyard'), roughness: 1 }),
  marble: () => std('marble', { map: tex('marble'), roughness: 0.35, metalness: 0.15 }),
  label: (name = 'labelReserva') =>
    std(`label:${name}`, { map: tex(name), roughness: 0.6 }),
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
  return cachedGeo('berry', () => new THREE.SphereGeometry(1, 12, 10));
}

function clusterStemGeometry() {
  return cachedGeo('clusterStem', () => new THREE.CylinderGeometry(0.035, 0.05, 0.42, 6));
}

function leafGeometry() {
  return cachedGeo('leaf', () => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.36, 0.16, 0.52, 0.55, 0, 1.0);
    shape.bezierCurveTo(-0.52, 0.55, -0.36, 0.16, 0, 0);
    const geo = new THREE.ShapeGeometry(shape, 10);
    geo.center();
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
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  mesh.userData.emitter = emitter;
  group.add(mesh);

  const stem = new THREE.Mesh(clusterStemGeometry(), Materials.stem());
  stem.position.y = 0.8;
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
    });
    mesh.count = items.length;
    mesh.instanceMatrix.needsUpdate = true;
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

export function createBottle(kind = 'red') {
  const group = new THREE.Group();
  const isGold = kind === 'gold';
  const glassColor = isGold ? 0x8a5a1e : kind === 'white' ? 0x8f9a45 : kind === 'rose' ? 0x9a5560 : 0x17331f;
  const bottle = new THREE.Mesh(
    cachedGeo('bottle', () => lathe(BOTTLE_PROFILE, 20)),
    isGold ? Materials.goldGlow() : Materials.bottle(glassColor),
  );
  bottle.position.y = -1.485;
  bottle.castShadow = true;
  group.add(bottle);

  const labelName = isGold ? 'labelGranReserva' : kind === 'white' ? 'labelBlanco' : 'labelReserva';
  const band = new THREE.Mesh(
    cachedGeo('bottleLabel', () => new THREE.CylinderGeometry(0.404, 0.404, 0.8, 20, 1, true)),
    Materials.label(labelName),
  );
  band.position.y = -0.6;
  group.add(band);

  const capsule = new THREE.Mesh(
    cachedGeo('bottleCapsule', () => new THREE.CylinderGeometry(0.175, 0.17, 0.42, 12)),
    isGold ? Materials.gold() : kind === 'white' ? Materials.gold() : Materials.bordo(),
  );
  capsule.position.y = 1.2;
  group.add(capsule);

  group.userData.kind = `bottle-${kind}`;
  return group;
}

export function createGlass(kind = 'red') {
  const group = new THREE.Group();
  const glass = new THREE.Mesh(cachedGeo('glass', () => lathe(GLASS_PROFILE, 22)), Materials.glass());
  glass.position.y = -1.25;
  glass.renderOrder = 2;
  group.add(glass);
  if (kind !== 'empty') {
    const liquid = new THREE.Mesh(
      cachedGeo('glassLiquid', () => new THREE.CylinderGeometry(0.41, 0.27, 0.4, 18)),
      Materials.wine(kind === 'white' ? 0xe6d28a : 0x7a1830),
    );
    liquid.position.y = 0.24;
    group.add(liquid);
  }
  group.userData.kind = `glass-${kind}`;
  return group;
}

export function createBarrel(options = {}) {
  const { withTop = false } = options;
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    cachedGeo('barrel', () => lathe(BARREL_PROFILE, 22)),
    Materials.wood(),
  );
  body.position.y = -0.8;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  const hoopGeo = (r) => cachedGeo(`hoop:${r}`, () => new THREE.TorusGeometry(r, 0.035, 6, 24));
  const hoops = [
    [0.16, 0.665],
    [0.5, 0.742],
    [1.1, 0.738],
    [1.44, 0.662],
  ];
  for (const [y, r] of hoops) {
    const hoop = new THREE.Mesh(hoopGeo(r), Materials.iron());
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = y - 0.8;
    group.add(hoop);
  }
  if (withTop) {
    const bung = new THREE.Mesh(cachedGeo('bung', () => new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10)), Materials.cork());
    bung.position.y = 0.8;
    group.add(bung);
  }
  group.userData.kind = 'barrel';
  return group;
}

export function createCork() {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    cachedGeo('cork', () => new THREE.CylinderGeometry(0.2, 0.167, 0.55, 16)),
    Materials.cork(),
  );
  mesh.castShadow = true;
  group.add(mesh);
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
  const shaft = new THREE.Mesh(cachedGeo('corkscrewShaft', () => new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8)), Materials.metal());
  shaft.position.y = 0.2;
  group.add(shaft);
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
    cachedGeo('stone', () => new THREE.DodecahedronGeometry(0.42, 0)),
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
  const spot = new THREE.Mesh(cachedGeo('rotSpot', () => new THREE.SphereGeometry(0.16, 8, 6)), Materials.leafDry());
  spot.position.set(0.28, 0.08, 0.42);
  group.add(spot);
  group.userData.kind = 'rotten';
  return group;
}

export function createCrate() {
  const group = new THREE.Group();
  const box = new THREE.Mesh(cachedGeo('crate', () => new THREE.BoxGeometry(1.7, 1.1, 1.1)), Materials.crate());
  box.castShadow = true;
  box.receiveShadow = true;
  group.add(box);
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
  group.userData.kind = 'label';
  return group;
}

export function createTarget(kind = 'standard') {
  const group = new THREE.Group();
  const gold = kind === 'gold';
  const disc = (r, thick, mat, z) => {
    const mesh = new THREE.Mesh(cachedGeo(`targetDisc:${r}:${thick}`, () => new THREE.CylinderGeometry(r, r, thick, 30)), mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = z;
    mesh.castShadow = true;
    return mesh;
  };
  group.add(disc(0.8, 0.07, gold ? Materials.goldGlow() : Materials.cream(), 0));
  group.add(disc(0.53, 0.09, gold ? Materials.gold() : Materials.bordo(), 0.02));
  group.add(disc(0.26, 0.11, gold ? Materials.cream() : Materials.gold(), 0.04));
  const rim = new THREE.Mesh(cachedGeo('targetRim', () => new THREE.TorusGeometry(0.8, 0.045, 8, 30)), Materials.gold());
  group.add(rim);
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
    cachedGeo('basketWall', () => new THREE.CylinderGeometry(1.0, 0.72, 0.95, 20, 1, true)),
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
    cachedGeo('basketRim', () => new THREE.TorusGeometry(1.0, 0.075, 8, 30)),
    Materials.woodLight(),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.475;
  rim.castShadow = true;
  group.add(rim);
  const baseRim = new THREE.Mesh(
    cachedGeo('basketBaseRim', () => new THREE.TorusGeometry(0.73, 0.05, 8, 26)),
    Materials.woodLight(),
  );
  baseRim.rotation.x = Math.PI / 2;
  baseRim.position.y = -0.47;
  group.add(baseRim);
  const badge = new THREE.Mesh(
    cachedGeo('basketBadge', () => new THREE.PlaneGeometry(0.62, 0.34)),
    Materials.gold(),
  );
  badge.position.set(0, 0.03, 0.86);
  badge.rotation.x = -0.14;
  group.add(badge);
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
        opacity: 0.9,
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
  const trunk = new THREE.Mesh(cachedGeo('vineTrunk', () => new THREE.CylinderGeometry(0.045, 0.07, 1.9, 6)), Materials.woodDark());
  trunk.position.y = 0.95;
  group.add(trunk);
  const bar = new THREE.Mesh(cachedGeo('vineBar', () => new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6)), Materials.woodDark());
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 1.62;
  group.add(bar);
  for (let i = 0; i < 4; i++) {
    const leaf = new THREE.Mesh(leafGeometry(), Materials.leaf());
    leaf.scale.setScalar(0.62);
    leaf.position.set(-0.42 + i * 0.28, 1.6 + (i % 2) * 0.12, 0.04 * (i % 2 ? 1 : -1));
    leaf.rotation.set(0.1, 0, i % 2 ? 0.9 : -0.9);
    group.add(leaf);
  }
  const cluster = createGrapeCluster('red', { leaf: false, count: 10 });
  cluster.scale.setScalar(0.5);
  cluster.position.set(0.32, 1.28, 0.08);
  group.add(cluster);
  return group;
}

// Unified wine-world objects (Sommelier pairs, harvest specials, decorations).
export const WINE_OBJECT_KINDS = [
  'bottle-red',
  'bottle-white',
  'glass-red',
  'glass-white',
  'grapes-red',
  'grapes-white',
  'barrel',
  'cork',
  'corkscrew',
  'leaf',
  'label',
  'crate',
];

export const WINE_OBJECT_LABELS = {
  'bottle-red': 'Vino tinto',
  'bottle-white': 'Vino blanco',
  'glass-red': 'Copa de tinto',
  'glass-white': 'Copa de blanco',
  'grapes-red': 'Racimo tinto',
  'grapes-white': 'Racimo blanco',
  'barrel': 'Barrica',
  'cork': 'Corcho',
  'corkscrew': 'Sacacorchos',
  'leaf': 'Hoja de parra',
  'label': 'Etiqueta',
  'crate': 'Caja de cosecha',
};

export function createWineObject(kind) {
  switch (kind) {
    case 'bottle-red':
      return createBottle('red');
    case 'bottle-white':
      return createBottle('white');
    case 'bottle-gold':
      return createBottle('gold');
    case 'glass-red':
      return createGlass('red');
    case 'glass-white':
      return createGlass('white');
    case 'grapes-red':
      return createGrapeCluster('red');
    case 'grapes-white':
      return createGrapeCluster('white');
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
    case 'target':
      return createTarget('standard');
    case 'target-gold':
      return createTarget('gold');
    default:
      return createGrapeCluster('red');
  }
}
