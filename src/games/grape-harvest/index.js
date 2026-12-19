/**
 * La Cosecha Perfecta — Vendimia Challenge (Vino a Rodríguez adaptation).
 * Spec S4.1 / S4.2 / S4.3: a 60 second harvest at golden hour. The basket
 * follows the finger, grape clusters, fruit, special and golden clusters fall
 * under real Rapier physics and must land inside the basket; stones, dry
 * leaves and rotten fruit must be dodged.
 *
 * All scoring / difficulty / round rules live in `logic.js` (pure, tested).
 */
import * as THREE from 'three';
import { gsap } from 'gsap';
import {
  tex,
  Materials,
  createBasket,
  createWineObject,
  createVinePost,
} from '../../objects/models.js';
import { textTexture } from '../../objects/textures.js';
import { ParticleSystem } from '../../effects/ParticleSystem.js';
import { TAU, clamp, damp, rand, mulberry32 } from '../../core/utils.js';
import {
  ROUND_SECONDS,
  BASKET_SCALE,
  ALL_KINDS,
  KIND_CONFIG,
  applyCatch,
  createRunState,
  hudExtra,
  inBasketCatch,
  isBadKind,
  isRoundOver,
  kindScale,
  pickKind,
  resultRows,
  spawnPlan,
  timeLeft,
} from './logic.js';

const FIXED_STEP = 1 / 60;
const POOL_CAP = 12;
const DUST_COUNT = 56;
const TARGET_MARGIN = 1.05;
const BASKET_BOTTOM_OFFSET = 1.55;
const POP_TEXTS = [
  { text: '+10', color: '#f6ebd5' },
  { text: '+25', color: '#ffd88a' },
  { text: '+50', color: '#ffe9a8' },
  { text: '-15', color: '#ff7a5a' },
];

const JUICE = {
  'grapes-red': [0x7a1030, 0x4a1027, 0xa82450, 0xd6ad62],
  'grapes-white': [0xe8d79a, 0xf6ebd5, 0xb8a25e],
  apple: [0xbf2a2a, 0xe86a5a, 0xf6ebd5],
  pear: [0xc8c455, 0xe8e39a, 0xf6ebd5],
  peach: [0xe98a5f, 0xf6b27a, 0xf6ebd5],
  'grapes-special': [0xb02d7a, 0xffd88a, 0x9b2d6b, 0xf6ebd5],
  'grapes-gold': [0xffd88a, 0xd6ad62, 0xfff2cc],
};
const BAD_BOMB_BURST = [0xffaa22, 0xff4411, 0x2a1a1a];
const BAD_BOMB_VISUAL_SCALE = 0.9;
const BAD_FUSE_TIP_DEFAULT = { x: 0, y: 0.88, z: 0.06 };
const BAD_FUSE_PHASE = { 'dry-leaf': 0.4, stone: 1.5, rotten: 2.6 };
const FUSE_SPARK_OPTIONS = {
  count: 1,
  colors: [0xffd25a, 0xff8a1f],
  speedMin: 0.35,
  speedMax: 1.25,
  lifeMin: 0.22,
  lifeMax: 0.48,
  gravity: -2.4,
  drag: 1.25,
  spread: 0.025,
  intensity: 2.3,
  upward: 0.85,
};

// Module-level scratch (never allocate inside update()).
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _burstOrigin = new THREE.Vector3();
const _rapBasket = { x: 0, y: 0, z: 0 };
const _layoutPos = new THREE.Vector3();
const _layoutScale = new THREE.Vector3();
const _layoutQ = new THREE.Quaternion();
const _layoutMatrix = new THREE.Matrix4();

const BARREL_L_SCALE = 0.54;
const BARREL_R_SCALE = 0.5;

// Layered harvest-vineyard ridges in front of the painted mural. Profiles are
// deterministic functions of x (low-frequency sums of sines with analytically
// bounded amplitude, so crests stay smooth and rounded with no sharp peaks) and
// layout is stable across sessions. The first layer is a distant haze hill
// whose crest rides just above the mural's painted horizon so the skyline is
// one calm rolling line; the nearer layers step forward with muted plum/bordo
// tones and a warm rim on their crests.
const RIDGE_LAYERS = [
  {
    z: -5.92,
    heightFactor: 0.5,
    top: 0x8a4150,
    bottom: 0x5c2632,
    profile: (t) =>
      0.76 +
      0.028 * Math.sin(t * Math.PI * 2 * 1.35 + 0.5) +
      0.012 * Math.sin(t * Math.PI * 2 * 2.7 + 2),
  },
  {
    z: -5.82,
    heightFactor: 0.52,
    top: 0x632a37,
    bottom: 0x33111d,
    profile: (t) =>
      0.52 +
      0.07 * Math.sin(t * Math.PI * 2 * 1.25 + 0.4) +
      0.03 * Math.sin(t * Math.PI * 2 * 2.6 + 1.6) +
      0.015 * Math.cos(t * Math.PI * 2 * 3.9 + 2.3),
  },
  {
    z: -5.42,
    heightFactor: 0.5,
    top: 0x47222f,
    bottom: 0x240d18,
    profile: (t) =>
      0.4 +
      0.06 * Math.sin(t * Math.PI * 2 * 1.5 + 2.2) +
      0.03 * Math.sin(t * Math.PI * 2 * 2.9 + 0.7) +
      0.015 * Math.cos(t * Math.PI * 2 * 4.6 + 3.4),
  },
  {
    z: -5.05,
    heightFactor: 0.44,
    top: 0x3c2a22,
    bottom: 0x1d0f14,
    profile: (t) =>
      0.36 +
      0.05 * Math.sin(t * Math.PI * 2 * 1.7 + 4.1) +
      0.025 * Math.sin(t * Math.PI * 2 * 3.3 + 2.3),
    rows: 5,
  },
];

const GARLAND_DEFS = [
  { drop: 0.98, sag: 0.72, z: -2.05, span: 1.04, count: 11 },
  { drop: 1.92, sag: 0.58, z: -2.85, span: 1.1, count: 9 },
];
const GARLAND_HALOS = [
  { g: 0, t: 0.16, base: 0.22 },
  { g: 0, t: 0.5, base: 0.25 },
  { g: 0, t: 0.84, base: 0.22 },
  { g: 1, t: 0.2, base: 0.2 },
  { g: 1, t: 0.5, base: 0.22 },
  { g: 1, t: 0.8, base: 0.2 },
];
const GARLAND_BULB_COUNT = GARLAND_DEFS.reduce((sum, def) => sum + def.count, 0);
// Shared winery garland palette: cream / gold / amber cores.
const GARLAND_TINTS = [0xfff2d2, 0xffe4b0, 0xffd88a, 0xffcf86, 0xffbe6a, 0xffe9b8];
const GARLAND_GLINT_INDICES = [1, 5, 9, 13, 16, 18];
const GARLAND_GLINT_COUNT = GARLAND_GLINT_INDICES.length;

/** Build a normalized rolling-ridge silhouette (x -0.5..0.5, y 0..profile). */
function buildRidgeGeometry(profile, topColor, bottomColor, segments = 48) {
  const count = segments + 1;
  const positions = new Float32Array(count * 2 * 3);
  const colors = new Float32Array(count * 2 * 3);
  const indices = [];
  const cTop = new THREE.Color(topColor);
  const cBot = new THREE.Color(bottomColor);
  // Warm rim light on the crest: the top edge carries a soft amber lift so
  // every hill layer reads as back-lit dusk rather than a flat cut-out.
  cTop.lerp(new THREE.Color(0xffb478), 0.36);
  for (let i = 0; i < count; i += 1) {
    const t = i / segments;
    const x = t - 0.5;
    const h = profile(t);
    const at = i * 6;
    positions[at] = x;
    positions[at + 1] = 0;
    positions[at + 2] = 0;
    positions[at + 3] = x;
    positions[at + 4] = h;
    positions[at + 5] = 0;
    colors[at] = cBot.r;
    colors[at + 1] = cBot.g;
    colors[at + 2] = cBot.b;
    colors[at + 3] = cTop.r;
    colors[at + 4] = cTop.g;
    colors[at + 5] = cTop.b;
    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/** Contour-following vineyard row strokes in the near ridge's local space. */
function buildRidgeRowsGeometry(profile, rows, segments = 34) {
  const positions = [];
  const colors = [];
  const cVine = new THREE.Color(0x86a34e);
  const cGold = new THREE.Color(0xd6a45a);
  for (let r = 0; r < rows; r += 1) {
    const depth = 0.95 - r * (0.66 / Math.max(1, rows - 1));
    for (let i = 0; i < segments; i += 1) {
      for (const tt of [i / segments, (i + 1) / segments]) {
        const x = tt - 0.5;
        const crest = profile(tt);
        const y = Math.max(
          0.02,
          crest * depth - 0.012 * Math.sin(tt * Math.PI * 3 + r * 0.9),
        );
        positions.push(x, y, 0.002);
        const base = r % 2 === 0 ? cVine : cGold;
        const shade = 0.42 + 0.22 * Math.sin(tt * Math.PI);
        colors.push(base.r * shade, base.g * shade, base.b * shade);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  return geo;
}

/** Lazily import Rapier and memoize its WASM init across sessions. */
let rapierPromise = null;
let rapierReady = false;
function loadRapier() {
  if (!rapierPromise) {
    rapierPromise = import('@dimforge/rapier3d-compat')
      .then(async (mod) => {
        const RAPIER = mod.default || mod;
        if (!rapierReady) {
          await RAPIER.init();
          rapierReady = true;
        }
        return RAPIER;
      })
      .catch((err) => {
        rapierPromise = null;
        throw err;
      });
  }
  return rapierPromise;
}

export default {
  async create(ctx) {
    const RAPIER = await loadRapier();

    // Per-session resources we own (shared models/materials are never disposed).
    const ownResources = [];
    const register = (...items) => {
      for (const item of items) {
        if (!item) continue;
        ownResources.push(item);
      }
      if (typeof ctx.resources?.add === 'function') ctx.resources.add(...items);
    };

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x5c2220, 17.2, 34);
    const camera = new THREE.PerspectiveCamera(45, 9 / 16, 0.1, 100);
    camera.position.set(0, 0, 15);
    camera.lookAt(0, 0, 0);

    const initialSettings = ctx.perf?.settings || { shadows: true, particles: 1, shadowSize: 1024 };
    // ---------------------------------------------------------------------
    // Lighting: warm golden-hour key, softened magenta rim + amber horizon fill.
    // ---------------------------------------------------------------------
    const hemi = new THREE.HemisphereLight(0xf3d9a6, 0x1c0812, 0.68);
    scene.add(hemi);

    const keyLight = new THREE.SpotLight(0xffd4a6, 352, 60, 0.72, 0.6, 2);
    keyLight.position.set(2.6, 8.5, 11);
    keyLight.target.position.set(0, -1.2, 0);
    keyLight.castShadow = !!initialSettings.shadows;
    const initialShadowSize = initialSettings.shadowSize || 1024;
    keyLight.shadow.mapSize.set(initialShadowSize, initialShadowSize);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 48;
    keyLight.shadow.bias = -0.0008;
    scene.add(keyLight);
    scene.add(keyLight.target);
    register(keyLight.shadow);

    const rimMagenta = new THREE.PointLight(0xc23a60, 24, 46, 2);
    rimMagenta.position.set(-6, 3.5, 4);
    scene.add(rimMagenta);

    const rimGold = new THREE.PointLight(0xffc866, 42, 46, 2);
    rimGold.position.set(6, 5.5, 3.5);
    scene.add(rimGold);

    const horizonLamp = new THREE.PointLight(0xffb066, 18, 26, 2);
    horizonLamp.position.set(0, -1.6, -3.2);
    scene.add(horizonLamp);

    // ---------------------------------------------------------------------
    // World state
    // ---------------------------------------------------------------------
    let bounds = {
      left: -3.5,
      right: 3.5,
      bottom: -6.21,
      top: 6.21,
      width: 7,
      height: 12.42,
      cx: 0,
      cy: 0,
    };
    let basketY = bounds.bottom + BASKET_BOTTOM_OFFSET;
    let basketX = 0;
    let targetX = 0;
    let tilt = 0;
    let squash = 0;
    let running = false;
    let finished = false;
    let disposed = false;
    let layoutReady = false;
    let runTime = 0;
    let spawnTimer = 0;
    let physicsAcc = 0;
    let primaryId = null;
    let state = createRunState();

    let backdrop = null;
    let horizonGlow = null;
    let sunGlow = null;
    let ridgeLayers = [];
    let table = null;
    let tableTrim = null;
    let tableApron = null;
    let barrelL = null;
    let barrelR = null;
    let barrelHalfHeight = 1.175;
    let postL = null;
    let postR = null;
    let garlandLights = [];
    let garlandBulbs = null;
    let garlandSockets = null;
    let garlandGlints = null;
    let garlandGlintMat = null;
    let garlandWires = [];
    let dust = null;
    let basket = null;
    let ring = null;
    let ringMat = null;
    let catchGuide = null;
    let catchGuideMat = null;
    let particles = null;
    let physics = null;
    let basketBody = null;
    let goodHaloMat = null;
    let badHaloMat = null;
    let badShadeMat = null;
    let goldHaloMat = null;
    let badFuseGlowMat = null;
    let popPool = [];

    const spawnRng = mulberry32(((Math.random() * 0xffffffff) ^ 0x9e3779b9) >>> 0);
    const pools = new Map();
    const active = [];
    const hudTime = { time: 0 };

    // ---------------------------------------------------------------------
    // World registration (once). Layout is built right after so ctx.bounds()
    // already works for the registered camera.
    // ---------------------------------------------------------------------
    const world = {
      scene,
      camera,
      bloom: true,
      bloomStrength: 0.76,
      environmentIntensity: 0.4,
      update,
      onResize,
      onQuality,
    };
    ctx.setWorld(world);

    bounds = ctx.bounds(0);
    basketY = bounds.bottom + BASKET_BOTTOM_OFFSET;

    // ---------------------------------------------------------------------
    // Harvest set: stylised vineyard, wooden stand, barrels, vine posts,
    // string lights and floating dust.
    // ---------------------------------------------------------------------
    const backdropGeo = new THREE.PlaneGeometry(1, 1);
    const backdropMat = new THREE.MeshBasicMaterial({
      map: tex('vineyard'),
      color: 0xb09a8d,
      depthWrite: false,
      fog: false,
    });
    backdrop = new THREE.Mesh(backdropGeo, backdropMat);
    backdrop.renderOrder = -10;
    scene.add(backdrop);
    register(backdropGeo, backdropMat);

    const horizonGlowMat = new THREE.SpriteMaterial({
      map: tex('glow'),
      color: 0xe7b566,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    horizonGlow = new THREE.Sprite(horizonGlowMat);
    horizonGlow.renderOrder = -9;
    scene.add(horizonGlow);
    register(horizonGlowMat);

    const sunGlowMat = new THREE.SpriteMaterial({
      map: tex('glow'),
      color: 0xffb266,
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    sunGlow = new THREE.Sprite(sunGlowMat);
    sunGlow.renderOrder = -9;
    scene.add(sunGlow);
    register(sunGlowMat);

    // Layered hills with fog haze soften the mural's horizon and add depth.
    const ridgeMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      fog: true,
    });
    const ridgeRowMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      fog: true,
    });
    register(ridgeMat, ridgeRowMat);
    for (let i = 0; i < RIDGE_LAYERS.length; i += 1) {
      const cfg = RIDGE_LAYERS[i];
      const geo = buildRidgeGeometry(cfg.profile, cfg.top, cfg.bottom);
      register(geo);
      const ridge = new THREE.Mesh(geo, ridgeMat);
      ridge.renderOrder = -8 + i;
      if (cfg.rows) {
        const rowGeo = buildRidgeRowsGeometry(cfg.profile, cfg.rows);
        register(rowGeo);
        const rows = new THREE.LineSegments(rowGeo, ridgeRowMat);
        ridge.add(rows);
      }
      scene.add(ridge);
      ridgeLayers.push(ridge);
    }

    const tableGeo = new THREE.BoxGeometry(1, 1, 0.5);
    table = new THREE.Mesh(tableGeo, Materials.woodDark());
    table.receiveShadow = true;
    scene.add(table);
    register(tableGeo);

    const tableDetailGeo = new THREE.BoxGeometry(1, 1, 1);
    tableTrim = new THREE.Mesh(tableDetailGeo, Materials.copper());
    tableTrim.receiveShadow = true;
    tableApron = new THREE.Mesh(tableDetailGeo, Materials.woodLight());
    tableApron.receiveShadow = true;
    scene.add(tableTrim, tableApron);
    register(tableDetailGeo);

    barrelL = createWineObject('barrel');
    const barrelBox = new THREE.Box3().setFromObject(barrelL);
    barrelHalfHeight = Math.max(-barrelBox.min.y, barrelBox.max.y);
    barrelL.scale.setScalar(BARREL_L_SCALE);
    barrelL.rotation.y = 0.35;
    scene.add(barrelL);

    barrelR = createWineObject('barrel');
    barrelR.scale.setScalar(BARREL_R_SCALE);
    barrelR.rotation.y = -0.4;
    scene.add(barrelR);

    postL = createVinePost();
    postL.scale.setScalar(1.12);
    scene.add(postL);

    postR = createVinePost();
    postR.scale.setScalar(1.02);
    postR.rotation.y = 0.15;
    scene.add(postR);

    const garlandGlowMat = new THREE.SpriteMaterial({
      map: tex('glow'),
      color: 0xffc27c,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: true,
    });
    register(garlandGlowMat);
    for (const halo of GARLAND_HALOS) {
      const sprite = new THREE.Sprite(garlandGlowMat);
      sprite.userData = { base: halo.base, defIndex: halo.g, t: halo.t };
      scene.add(sprite);
      garlandLights.push(sprite);
    }

    const garlandWireMat = new THREE.LineBasicMaterial({
      color: 0x3f1c22,
      transparent: true,
      opacity: 0.75,
      fog: false,
    });
    register(garlandWireMat);
    for (const def of GARLAND_DEFS) {
      const wireGeo = new THREE.BufferGeometry();
      wireGeo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array((def.count + 1) * 3), 3),
      );
      register(wireGeo);
      const wire = new THREE.Line(wireGeo, garlandWireMat);
      wire.frustumCulled = false;
      scene.add(wire);
      garlandWires.push(wire);
    }

    const bulbGeo = new THREE.SphereGeometry(0.055, 10, 8);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    garlandBulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, GARLAND_BULB_COUNT);
    garlandBulbs.frustumCulled = false;
    const bulbTints = GARLAND_TINTS.map((hex) => new THREE.Color(hex));
    for (let i = 0; i < GARLAND_BULB_COUNT; i += 1) {
      garlandBulbs.setColorAt(i, bulbTints[(i * 5 + 2) % bulbTints.length]);
    }
    if (garlandBulbs.instanceColor) garlandBulbs.instanceColor.needsUpdate = true;
    scene.add(garlandBulbs);
    register(bulbGeo, bulbMat);

    // Dark socket caps seated on top of every bulb (same transforms, one draw
    // call) so the garland reads as real festoon hardware, matching the menu.
    const socketGeo = new THREE.CylinderGeometry(0.046, 0.036, 0.062, 8);
    const socketMat = new THREE.MeshBasicMaterial({ color: 0x2a1416, fog: false });
    garlandSockets = new THREE.InstancedMesh(socketGeo, socketMat, GARLAND_BULB_COUNT);
    garlandSockets.frustumCulled = false;
    scene.add(garlandSockets);
    register(socketGeo, socketMat);

    // A few tiny warm glints (single additive instanced draw call).
    const glintGeo = new THREE.PlaneGeometry(0.18, 0.18);
    garlandGlintMat = new THREE.MeshBasicMaterial({
      map: tex('glow'),
      color: 0xfff4d8,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    garlandGlints = new THREE.InstancedMesh(glintGeo, garlandGlintMat, GARLAND_GLINT_COUNT);
    garlandGlints.frustumCulled = false;
    garlandGlints.renderOrder = 2;
    scene.add(garlandGlints);
    register(glintGeo, garlandGlintMat);

    const dustRng = mulberry32(1337);
    const dustPositions = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i += 1) {
      dustPositions[i * 3] = (dustRng() - 0.5) * 2;
      dustPositions[i * 3 + 1] = (dustRng() - 0.5) * 2;
      dustPositions[i * 3 + 2] = (dustRng() - 0.5) * 2;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 0.14,
      map: tex('glow'),
      color: 0xffdfae,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    dust = new THREE.Points(dustGeo, dustMat);
    dust.frustumCulled = false;
    dust.renderOrder = 2;
    scene.add(dust);
    register(dustGeo, dustMat);

    // Basket + floor glow ring.
    basket = createBasket();
    basket.scale.setScalar(BASKET_SCALE);
    scene.add(basket);

    const ringGeo = new THREE.PlaneGeometry(1, 1);
    ringMat = new THREE.MeshBasicMaterial({
      map: tex('ring'),
      color: 0xffd36b,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ring = new THREE.Mesh(ringGeo, ringMat);
    ring.scale.set(2.45, 0.96, 1);
    ring.position.z = -0.52;
    ring.renderOrder = 1;
    scene.add(ring);
    register(ringGeo, ringMat);

    const catchGuideGeo = new THREE.RingGeometry(0.45, 0.49, 56);
    catchGuideMat = new THREE.MeshBasicMaterial({
      color: 0xffe8ad,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    catchGuide = new THREE.Mesh(catchGuideGeo, catchGuideMat);
    catchGuide.scale.set(2.45, 0.96, 1);
    catchGuide.position.set(0, basketY - 0.44, -0.36);
    catchGuide.renderOrder = 2;
    scene.add(catchGuide);
    register(catchGuideGeo, catchGuideMat);

    // One pooled particle system for juice, sparkles and warnings.
    particles = new ParticleSystem({
      max: 360,
      size: 0.42,
      resources: ctx.resources || null,
      qualityScale: initialSettings.particles ?? 1,
      texture: null,
    });
    scene.add(particles.points);

    // Good objects wear a warm glow, bad ones an orange warning ring.
    goodHaloMat = new THREE.SpriteMaterial({
      map: tex('glow'),
      color: 0xffd88a,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    badHaloMat = new THREE.SpriteMaterial({
      map: tex('ring'),
      color: 0xff5a3a,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    badShadeMat = new THREE.SpriteMaterial({
      map: tex('glow'),
      color: 0x0d0609,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });
    goldHaloMat = new THREE.SpriteMaterial({
      map: tex('glow'),
      color: 0xffdf9a,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    badFuseGlowMat = new THREE.SpriteMaterial({
      map: tex('glow'),
      color: 0xff4a12,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    register(goodHaloMat, badHaloMat, badShadeMat, goldHaloMat, badFuseGlowMat);

    // Floating "+10 / +25 / +50 / -15" score pops (prebuilt canvas textures).
    popPool = POP_TEXTS.map(({ text, color }) => {
      const texture = textTexture(text, {
        width: 256,
        height: 160,
        fontSize: 104,
        color,
        stroke: '#260d1a',
      });
      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      });
      register(texture, material);
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      sprite.renderOrder = 9;
      scene.add(sprite);
      return sprite;
    });

    // ---------------------------------------------------------------------
    // Rapier: gravity, kinematic basket with real colliders, pooled bodies.
    // ---------------------------------------------------------------------
    physics = new RAPIER.World({ x: 0, y: -18, z: 0 });
    physics.timestep = FIXED_STEP;

    basketBody = physics.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, basketY, 0),
    );
    const S = BASKET_SCALE;
    const addBasketCollider = (hx, hy, hz, tx, ty, tz) => {
      const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation(tx, ty, tz)
        .setRestitution(0.1)
        .setFriction(0.5);
      physics.createCollider(desc, basketBody);
    };
    addBasketCollider(0.82 * S, 0.06, 0.35, 0, -0.46 * S, 0);
    addBasketCollider(0.06, 0.42 * S, 0.35, 0.92 * S, 0, 0);
    addBasketCollider(0.06, 0.42 * S, 0.35, -0.92 * S, 0, 0);
    addBasketCollider(0.82 * S, 0.42 * S, 0.03, 0, 0, 0.34);
    addBasketCollider(0.82 * S, 0.42 * S, 0.03, 0, 0, -0.34);

    for (const kind of ALL_KINDS) {
      const pool = [];
      pools.set(kind, pool);
      for (let i = 0; i < 2; i += 1) pool.push(createEntry(kind));
    }

    layoutReady = true;
    applyLayout();
    basket.position.set(0, basketY, 0);
    ring.position.set(0, basketY - 0.44, -0.52);
    catchGuide.position.set(0, basketY - 0.44, -0.36);

    // ---------------------------------------------------------------------
    // Functions (hoisted so the world object above can reference them)
    // ---------------------------------------------------------------------
    function applyLayout() {
      if (!backdrop) return;
      const bBack = ctx.bounds(-6);
      backdrop.scale.set(bBack.width * 1.06, bBack.height * 1.06, 1);
      backdrop.position.set(bBack.cx, bBack.cy, -6);

      horizonGlow.scale.set(bounds.width * 1.45, bounds.height * 0.3, 1);
      horizonGlow.position.set(bounds.cx, bounds.bottom + bounds.height * 0.31, -5.88);
      sunGlow.scale.set(bounds.width * 0.9, bounds.height * 0.2, 1);
      sunGlow.position.set(bounds.cx, bounds.bottom + bounds.height * 0.32, -5.89);

      for (let i = 0; i < ridgeLayers.length; i += 1) {
        const cfg = RIDGE_LAYERS[i];
        const b = ctx.bounds(cfg.z);
        const ridge = ridgeLayers[i];
        ridge.scale.set(b.width * 1.08, b.height * cfg.heightFactor, 1);
        ridge.position.set(b.cx, b.bottom, cfg.z);
      }

      const tableTopY = bounds.bottom + 0.42 + 0.375;
      table.position.set(bounds.cx, bounds.bottom + 0.42, -1.4);
      table.scale.set(bounds.width * 1.35, 0.75, 1);
      tableTrim.position.set(bounds.cx, tableTopY - 0.035, -1.105);
      tableTrim.scale.set(bounds.width * 1.365, 0.045, 0.09);
      tableApron.position.set(bounds.cx, tableTopY - 0.165, -1.12);
      tableApron.scale.set(bounds.width * 1.34, 0.16, 0.07);

      const barrelBaseY = (z) => {
        const b = ctx.bounds(z);
        return b.bottom + b.height * 0.085;
      };
      barrelL.position.set(
        bounds.left + 0.72,
        barrelBaseY(-2.3) + barrelHalfHeight * BARREL_L_SCALE,
        -2.3,
      );
      barrelR.position.set(
        bounds.right - 0.72,
        barrelBaseY(-2.5) + barrelHalfHeight * BARREL_R_SCALE,
        -2.5,
      );
      postL.position.set(bounds.left + 0.45, bounds.bottom + 0.35, -4.2);
      postR.position.set(bounds.right - 0.45, bounds.bottom + 0.35, -4.4);
      horizonLamp.position.set(bounds.cx, bounds.bottom + bounds.height * 0.34, -3.2);

      for (let gi = 0; gi < GARLAND_DEFS.length; gi += 1) {
        const def = GARLAND_DEFS[gi];
        const wire = garlandWires[gi];
        const attr = wire.geometry.attributes.position;
        for (let i = 0; i <= def.count; i += 1) {
          const t = i / def.count;
          const x = bounds.cx + (t - 0.5) * bounds.width * def.span;
          const y = bounds.top - def.drop - Math.sin(Math.PI * t) * def.sag;
          attr.setXYZ(i, x, y, def.z);
        }
        attr.needsUpdate = true;
      }

      let bulbIndex = 0;
      let glintIndex = 0;
      for (let gi = 0; gi < GARLAND_DEFS.length; gi += 1) {
        const def = GARLAND_DEFS[gi];
        for (let i = 0; i < def.count; i += 1) {
          const t = (i + 0.5) / def.count;
          const x = bounds.cx + (t - 0.5) * bounds.width * def.span;
          const y = bounds.top - def.drop - Math.sin(Math.PI * t) * def.sag - 0.055;
          const s = 0.85 + 0.3 * (((i * 5 + gi * 3) % 7) / 6);
          _layoutPos.set(x, y, def.z);
          _layoutScale.set(s, s, s);
          _layoutMatrix.compose(_layoutPos, _layoutQ, _layoutScale);
          garlandBulbs.setMatrixAt(bulbIndex, _layoutMatrix);
          // Socket cap rides on the bulb transform, seated just above its top.
          _layoutPos.set(x, y + 0.058 * s, def.z);
          _layoutMatrix.compose(_layoutPos, _layoutQ, _layoutScale);
          garlandSockets.setMatrixAt(bulbIndex, _layoutMatrix);
          if (glintIndex < GARLAND_GLINT_COUNT && GARLAND_GLINT_INDICES[glintIndex] === bulbIndex) {
            const gs = 0.8 + 0.35 * ((glintIndex % 3) / 2);
            _layoutPos.set(x + 0.016 * s, y + 0.018 * s, def.z + 0.06);
            _layoutScale.set(gs, gs, gs);
            _layoutMatrix.compose(_layoutPos, _layoutQ, _layoutScale);
            garlandGlints.setMatrixAt(glintIndex, _layoutMatrix);
            glintIndex += 1;
          }
          bulbIndex += 1;
        }
      }
      garlandBulbs.instanceMatrix.needsUpdate = true;
      garlandSockets.instanceMatrix.needsUpdate = true;
      garlandGlints.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < garlandLights.length; i += 1) {
        const sprite = garlandLights[i];
        const def = GARLAND_DEFS[sprite.userData.defIndex];
        const t = sprite.userData.t;
        const x = bounds.cx + (t - 0.5) * bounds.width * def.span;
        const y = bounds.top - def.drop - Math.sin(Math.PI * t) * def.sag;
        sprite.position.set(x, y, def.z + 0.04);
        const base = sprite.userData.base || 0.3;
        sprite.scale.set(base, base, 1);
      }

      dust.scale.set(bounds.width * 0.62, bounds.height * 0.58, 3.2);
      dust.position.set(bounds.cx, bounds.cy, -0.8);
    }

    function onResize() {
      if (!layoutReady) return;
      bounds = ctx.bounds(0);
      basketY = bounds.bottom + BASKET_BOTTOM_OFFSET;
      const minX = bounds.left + TARGET_MARGIN;
      const maxX = bounds.right - TARGET_MARGIN;
      targetX = clamp(targetX, minX, maxX);
      basketX = clamp(basketX, minX, maxX);
      applyLayout();
    }

    function onQuality(level, settings) {
      if (!layoutReady) return;
      keyLight.castShadow = !!settings.shadows;
      const size = settings?.shadowSize || 512;
      if (keyLight.shadow.mapSize.x !== size) {
        keyLight.shadow.mapSize.set(size, size);
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose?.();
          keyLight.shadow.map = null;
        }
      }
      particles.qualityScale = settings.particles;
      const n = Math.max(6, Math.round(DUST_COUNT * settings.particles));
      dust.geometry.setDrawRange(0, n);
    }

    function createEntry(kind) {
      const cfg = KIND_CONFIG[kind];
      const physicsScale = kindScale(spawnRng, kind);
      const bad = isBadKind(kind);
      const scale = bad ? BAD_BOMB_VISUAL_SCALE : physicsScale;
      const mesh = createWineObject(kind);
      mesh.scale.setScalar(scale);
      mesh.visible = false;
      scene.add(mesh);

      let haloMat = goodHaloMat;
      let haloScale = 1.9;
      if (bad) {
        haloMat = badHaloMat;
        haloScale = 2.1;
      } else if (kind === 'grapes-gold') {
        haloMat = goldHaloMat;
        haloScale = 2.9;
      } else if (kind === 'grapes-special') {
        haloMat = goldHaloMat;
        haloScale = 2.4;
      }
      const halo = new THREE.Sprite(haloMat);
      halo.scale.setScalar(haloScale);
      halo.position.z = -0.14;
      halo.renderOrder = 3;
      mesh.add(halo);
      let fuseHalo = null;
      let fuseHaloBase = 0;
      let fuseTip = null;
      if (bad) {
        // Soft dark veil so wrong objects read instantly as "do not catch".
        const shade = new THREE.Sprite(badShadeMat);
        shade.scale.setScalar(1.25);
        shade.position.z = 0.06;
        shade.renderOrder = 2;
        mesh.add(shade);
        const tip = mesh.userData?.fuseTipPos || BAD_FUSE_TIP_DEFAULT;
        fuseTip = { x: tip.x, y: tip.y, z: tip.z };
        fuseHalo = new THREE.Sprite(badFuseGlowMat);
        fuseHalo.position.set(fuseTip.x, fuseTip.y, fuseTip.z + 0.03);
        fuseHaloBase = 1.18;
        fuseHalo.scale.setScalar(fuseHaloBase);
        fuseHalo.renderOrder = 4;
        mesh.add(fuseHalo);
      }

      const body = physics.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(bounds.cx, bounds.top + 3, 0)
          .setLinearDamping(0.02)
          .setAngularDamping(0.3)
          .setCcdEnabled(true)
          .setEnabled(false),
      );
      let colliderDesc;
      if (cfg.collider === 'cuboid') {
        const r = cfg.radius * physicsScale;
        colliderDesc = RAPIER.ColliderDesc.cuboid(r * 0.95, r * 0.8, r * 0.86);
      } else {
        colliderDesc = RAPIER.ColliderDesc.ball(cfg.radius * physicsScale);
      }
      colliderDesc
        .setDensity(cfg.density)
        .setRestitution(cfg.restitution)
        .setFriction(0.5);
      physics.createCollider(colliderDesc, body);

      return {
        kind,
        scale,
        mesh,
        halo,
        fuseHalo,
        fuseHaloBase,
        fuseTip,
        fusePhase: BAD_FUSE_PHASE[kind] || 0,
        sparkTimer: 0,
        body,
        active: false,
        state: 'idle',
      };
    }

    function acquireEntry(kind) {
      let pool = pools.get(kind);
      if (!pool) {
        pool = [];
        pools.set(kind, pool);
      }
      for (let i = 0; i < pool.length; i += 1) {
        if (pool[i].state === 'idle') return pool[i];
      }
      for (let i = 0; i < pool.length; i += 1) {
        if (pool[i].state === 'collecting') {
          retire(pool[i]);
          return pool[i];
        }
      }
      if (pool.length >= POOL_CAP) return null;
      const entry = createEntry(kind);
      pool.push(entry);
      return entry;
    }

    function retire(entry) {
      gsap.killTweensOf(entry.mesh.position);
      gsap.killTweensOf(entry.mesh.scale);
      entry.active = false;
      entry.state = 'idle';
      entry.mesh.visible = false;
      entry.mesh.scale.setScalar(entry.scale);
      entry.body.setEnabled(false);
    }

    function spawnObject(plan) {
      const kind = pickKind(spawnRng, plan);
      const entry = acquireEntry(kind);
      if (!entry) return;
      const x = rand(bounds.left + 0.9, bounds.right - 0.9);
      const y = bounds.top + 1.2;
      _q.setFromEuler(_e.set(rand(0, TAU), rand(0, TAU), rand(0, TAU)));

      entry.body.setTranslation({ x, y, z: 0 }, true);
      entry.body.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }, true);
      entry.body.setLinvel({ x: rand(-0.8, 0.8), y: -spawnRng() * plan.speed, z: 0 }, true);
      entry.body.setAngvel(
        { x: rand(-2.2, 2.2), y: rand(-1.6, 1.6), z: rand(-2.2, 2.2) },
        true,
      );
      entry.body.setEnabled(true);

      entry.mesh.position.set(x, y, 0);
      entry.mesh.quaternion.copy(_q);
      entry.mesh.scale.setScalar(entry.scale);
      entry.mesh.visible = true;
      entry.active = true;
      entry.state = 'falling';
      if (entry.fuseTip) entry.sparkTimer = 0.02;
      active.push(entry);
    }

    function removeActiveAt(index) {
      const last = active.length - 1;
      if (index !== last) active[index] = active[last];
      active.pop();
    }

    function resolveActive() {
      for (let i = active.length - 1; i >= 0; i -= 1) {
        const entry = active[i];
        const t = entry.body.translation();
        if (inBasketCatch(t.x, t.y, basketX, basketY, BASKET_SCALE)) {
          removeActiveAt(i);
          if (running) onCollect(entry, t);
          else retire(entry);
        } else if (t.y < bounds.bottom - 1.5) {
          // Missed: no penalty, back to the pool.
          removeActiveAt(i);
          retire(entry);
        }
      }
    }

    function onCollect(entry, t) {
      const kind = entry.kind;
      const bad = isBadKind(kind);
      const points = applyCatch(state, kind);
      state.score = ctx.score.add(points);

      entry.active = false;
      entry.state = 'collecting';
      entry.body.setEnabled(false);

      // Catch animation: the object shrinks into the basket.
      gsap.killTweensOf(entry.mesh.position);
      gsap.killTweensOf(entry.mesh.scale);
      gsap.to(entry.mesh.position, {
        x: basketX,
        y: basketY - 0.02,
        z: 0,
        duration: 0.2,
        ease: 'power2.in',
      });
      gsap.to(entry.mesh.scale, {
        x: entry.scale * 0.1,
        y: entry.scale * 0.1,
        z: entry.scale * 0.1,
        duration: 0.2,
        ease: 'power2.in',
        onComplete: () => {
          entry.mesh.visible = false;
          entry.mesh.scale.setScalar(entry.scale);
          entry.state = 'idle';
        },
      });

      squash = Math.min(1, squash + (bad ? 0.55 : 0.9));

      _burstOrigin.set(basketX + (t.x - basketX) * 0.35, basketY + 0.12, 0.15);
      particles.burst(_burstOrigin, {
        count: bad ? 20 : kind === 'grapes-gold' ? 26 : 18,
        colors: bad ? BAD_BOMB_BURST : JUICE[kind] || JUICE['grapes-red'],
        speedMin: 1.6,
        speedMax: 4.6,
        lifeMin: 0.28,
        lifeMax: 0.7,
        gravity: -11,
        drag: 0.9,
        spread: 0.3,
        intensity: bad ? 1.85 : 1.45,
        upward: 0.55,
      });

      if (bad) {
        ctx.audio.sfx('wrong');
        ctx.ui.flash('#ff5a3a', 0.26);
        ctx.ui.banner('-15', { kind: 'bad' });
      } else if (kind === 'grapes-gold') {
        ctx.audio.sfx('catchGold', { rate: 1.06 });
        ctx.ui.banner('¡RACIMO DORADO! +50', { kind: 'gold' });
        sparkle();
      } else if (kind === 'grapes-special') {
        ctx.audio.sfx('catchGold', { rate: 0.94 });
        ctx.ui.banner('¡ESPECIAL! +25', { kind: 'gold' });
        sparkle();
      } else {
        ctx.audio.sfx('catch', { rate: 1 + rand(-0.05, 0.06) });
      }

      ctx.ui.setHud({ score: state.score, extra: hudExtra(state) });
      popScore(points);
    }

    function sparkle() {
      _burstOrigin.set(basketX, basketY + 0.35, 0.2);
      particles.burst(_burstOrigin, {
        count: 14,
        colors: [0xffe7a8, 0xffffff, 0xd6ad62],
        speedMin: 2.4,
        speedMax: 5.4,
        lifeMin: 0.2,
        lifeMax: 0.55,
        gravity: -4,
        drag: 1.2,
        spread: 0.22,
        intensity: 1.6,
        upward: 0.8,
      });
    }

    function popScore(points) {
      const index = points >= 50 ? 2 : points >= 25 ? 1 : points > 0 ? 0 : 3;
      const sprite = popPool[index];
      if (!sprite) return;
      gsap.killTweensOf(sprite.position);
      gsap.killTweensOf(sprite.scale);
      gsap.killTweensOf(sprite.material);
      sprite.visible = true;
      sprite.position.set(basketX, basketY + 0.92, 0.6);
      sprite.scale.set(1.5, 0.94, 1);
      sprite.material.opacity = 1;
      gsap.to(sprite.position, { y: basketY + 2, duration: 0.62, ease: 'power2.out' });
      gsap.to(sprite.scale, { x: 1.78, y: 1.11, duration: 0.62, ease: 'power2.out' });
      gsap.to(sprite.material, {
        opacity: 0,
        duration: 0.62,
        ease: 'power1.in',
        onComplete: () => {
          sprite.visible = false;
        },
      });
    }

    function endRound() {
      if (finished) return;
      finished = true;
      running = false;
      primaryId = null;
      const finalScore = ctx.score.current;
      ctx.ui.setHud({ time: 0, score: finalScore, extra: hudExtra(state) });
      ctx.finishRun({
        score: finalScore,
        duration: ROUND_SECONDS,
        rows: resultRows(state),
        stats: {
          good: state.good,
          bad: state.bad,
          gold: state.gold,
          special: state.special,
        },
      });
    }

    function start() {
      running = true;
      finished = false;
      runTime = 0;
      spawnTimer = 0.35;
      physicsAcc = 0;
      basketX = 0;
      targetX = 0;
      tilt = 0;
      squash = 0;
      primaryId = null;
      state = createRunState();
      ctx.score.set(0);
      ctx.ui.setHud({
        score: 0,
        time: ROUND_SECONDS,
        timeMax: ROUND_SECONDS,
        extra: hudExtra(state),
      });
    }

    function onRunEnd() {
      running = false;
      finished = true;
    }

    function setTargetFromPointer(p) {
      if (!running || !p) return;
      // pointerToPlane returns a shared scratch vector: clone before reading.
      _v3.copy(ctx.pointerToPlane(p, camera, 0));
      targetX = clamp(_v3.x, bounds.left + TARGET_MARGIN, bounds.right - TARGET_MARGIN);
    }

    function onDown(p) {
      if (primaryId === null) primaryId = p.id;
      if (p.id !== primaryId) return;
      setTargetFromPointer(p);
    }

    function onMove(p) {
      if (p.id === primaryId) setTargetFromPointer(p);
    }

    function onUp(p) {
      if (p.id === primaryId) primaryId = null;
    }

    function onCancel(p) {
      if (p.id === primaryId) primaryId = null;
    }

    function onHover(p) {
      if (primaryId === null) setTargetFromPointer(p);
    }

    function update(dt, tNow) {
      if (disposed) return;
      const step = dt > 0 ? dt : 0;

      // Round clock + spawning (only while the run is live).
      if (running) {
        runTime += step;
        hudTime.time = timeLeft(runTime);
        ctx.ui.setHud(hudTime);
        if (isRoundOver(runTime)) {
          endRound();
        } else {
          spawnTimer = Math.max(0, spawnTimer - step);
          if (spawnTimer <= 0) {
            const plan = spawnPlan(runTime);
            if (active.length < plan.maxAlive) {
              spawnTimer = plan.interval;
              spawnObject(plan);
            }
          }
        }
      }

      // Basket follows the finger, tilts with speed, squashes on catch.
      const prevX = basketX;
      if (running) {
        basketX = damp(basketX, targetX, 18, step);
        const vx = step > 0 ? (basketX - prevX) / step : 0;
        tilt = damp(tilt, clamp(-vx * 0.085, -0.3, 0.3), 11, step);
      }
      squash = Math.max(0, squash - step * 5.2);

      const bob = running ? 0 : Math.sin(tNow * 1.25) * 0.07;
      basket.position.set(basketX, basketY + bob, 0);
      basket.rotation.z = tilt + Math.sin(tNow * 1.5) * 0.01;
      basket.scale.set(
        BASKET_SCALE * (1 + 0.07 * squash),
        BASKET_SCALE * (1 - 0.09 * squash),
        BASKET_SCALE,
      );
      ring.position.set(basketX, basketY - 0.44, -0.52);
      ringMat.opacity = 0.46 + 0.12 * Math.sin(tNow * 2.1);
      catchGuide.position.set(basketX, basketY - 0.44, -0.36);
      catchGuideMat.opacity = 0.52 + 0.12 * Math.sin(tNow * 2.1 + 0.6);

      // Fixed-step physics (max 3 substeps per frame, timeScaled dt).
      // Skipped entirely while idling with nothing in the air.
      if (running || active.length > 0) {
        physicsAcc += step;
        let steps = 0;
        while (physicsAcc >= FIXED_STEP && steps < 3) {
          _rapBasket.x = basketX;
          _rapBasket.y = basketY;
          _rapBasket.z = 0;
          basketBody.setNextKinematicTranslation(_rapBasket);
          physics.step();
          physicsAcc -= FIXED_STEP;
          steps += 1;
          resolveActive();
        }
        if (steps === 3) physicsAcc = Math.min(physicsAcc, FIXED_STEP);
      } else {
        physicsAcc = 0;
      }

      for (let i = 0; i < active.length; i += 1) {
        const entry = active[i];
        const t = entry.body.translation();
        const r = entry.body.rotation();
        entry.mesh.position.set(t.x, t.y, t.z);
        entry.mesh.quaternion.set(r.x, r.y, r.z, r.w);
        if (entry.fuseHalo) {
          const pulse = 0.78 + 0.32 * Math.sin(tNow * 18 + entry.fusePhase);
          entry.fuseHalo.scale.setScalar(entry.fuseHaloBase * pulse);
        }
        if (entry.fuseTip) {
          entry.sparkTimer -= step;
          if (entry.sparkTimer <= 0) {
            entry.sparkTimer += 0.075;
            if (entry.sparkTimer < -0.075) entry.sparkTimer = 0.075;
            _v3.set(entry.fuseTip.x, entry.fuseTip.y, entry.fuseTip.z)
              .multiplyScalar(entry.scale)
              .applyQuaternion(entry.mesh.quaternion)
              .add(entry.mesh.position);
            particles.burst(_v3, FUSE_SPARK_OPTIONS);
          }
        }
      }

      // Ambient life: garland flicker, drifting dust, particle fade.
      for (let i = 0; i < garlandLights.length; i += 1) {
        const sprite = garlandLights[i];
        const base = sprite.userData.base || 0.3;
        const flicker = 0.9 + 0.1 * Math.sin(tNow * (1.1 + i * 0.23) + i * 1.7);
        sprite.scale.set(base * flicker, base * flicker, 1);
      }
      garlandGlintMat.opacity = 0.68 + 0.22 * Math.sin(tNow * 2.1 + 0.7);
      dust.rotation.z += step * 0.012;
      dust.position.y = bounds.cy + Math.sin(tNow * 0.3) * 0.22;
      particles.update(step);
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      running = false;
      layoutReady = false;
      primaryId = null;

      for (const pool of pools.values()) {
        for (const entry of pool) {
          gsap.killTweensOf(entry.mesh.position);
          gsap.killTweensOf(entry.mesh.scale);
        }
      }
      pools.clear();
      active.length = 0;

      for (const sprite of popPool) {
        gsap.killTweensOf(sprite.position);
        gsap.killTweensOf(sprite.scale);
        gsap.killTweensOf(sprite.material);
      }
      popPool = [];

      try {
        particles?.dispose();
      } catch {
        /* already disposed */
      }
      try {
        physics?.free();
      } catch {
        /* already freed */
      }
      physics = null;
      basketBody = null;
      particles = null;

      for (const item of ownResources) {
        try {
          item.dispose?.();
        } catch {
          /* already disposed */
        }
      }
      ownResources.length = 0;

      scene.clear();
    }

    return {
      start,
      onRunEnd,
      onDown,
      onMove,
      onUp,
      onCancel,
      onHover,
      resume() {},
      dispose,
    };
  },
};
