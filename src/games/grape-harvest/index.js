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
  createGlowSprite,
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
const BAD_JUICE = [0xff5a3a, 0x8a3a1a, 0x4b3a1e];

// Module-level scratch (never allocate inside update()).
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _burstOrigin = new THREE.Vector3();
const _rapBasket = { x: 0, y: 0, z: 0 };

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
    const camera = new THREE.PerspectiveCamera(45, 9 / 16, 0.1, 100);
    camera.position.set(0, 0, 15);
    camera.lookAt(0, 0, 0);

    const initialSettings = ctx.perf?.settings || { shadows: true, particles: 1, shadowSize: 1024 };
    // ---------------------------------------------------------------------
    // Lighting: warm golden-hour key, magenta + gold rims.
    // ---------------------------------------------------------------------
    const hemi = new THREE.HemisphereLight(0xf3d9a6, 0x1c0812, 0.62);
    scene.add(hemi);

    const keyLight = new THREE.SpotLight(0xffd2a0, 330, 60, 0.72, 0.6, 2);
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

    const rimMagenta = new THREE.PointLight(0xd81e6c, 42, 46, 2);
    rimMagenta.position.set(-6, 3.5, 4);
    scene.add(rimMagenta);

    const rimGold = new THREE.PointLight(0xffc45c, 36, 46, 2);
    rimGold.position.set(6, 5.5, 3.5);
    scene.add(rimGold);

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
    let table = null;
    let barrelL = null;
    let barrelR = null;
    let postL = null;
    let postR = null;
    let garlandLights = [];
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
    let popPool = [];

    const spawnRng = mulberry32(((Math.random() * 0xffffffff) ^ 0x9e3779b9) >>> 0);
    const pools = new Map();
    const active = [];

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
      color: 0xa79892,
      depthWrite: false,
    });
    backdrop = new THREE.Mesh(backdropGeo, backdropMat);
    backdrop.renderOrder = -10;
    scene.add(backdrop);
    register(backdropGeo, backdropMat);

    const horizonGlowMat = new THREE.SpriteMaterial({
      map: tex('glow'),
      color: 0xe7b566,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    horizonGlow = new THREE.Sprite(horizonGlowMat);
    horizonGlow.renderOrder = -9;
    scene.add(horizonGlow);
    register(horizonGlowMat);

    const tableGeo = new THREE.BoxGeometry(1, 1, 0.5);
    table = new THREE.Mesh(tableGeo, Materials.woodDark());
    scene.add(table);
    register(tableGeo);

    barrelL = createWineObject('barrel');
    barrelL.scale.setScalar(0.7);
    barrelL.rotation.y = 0.35;
    scene.add(barrelL);

    barrelR = createWineObject('barrel');
    barrelR.scale.setScalar(0.62);
    barrelR.rotation.y = -0.4;
    scene.add(barrelR);

    postL = createVinePost();
    postL.scale.setScalar(1.12);
    scene.add(postL);

    postR = createVinePost();
    postR.scale.setScalar(1.02);
    postR.rotation.y = 0.15;
    scene.add(postR);

    for (let i = 0; i < 9; i += 1) {
      const sprite = createGlowSprite(0xffe2a8, 0.6);
      sprite.userData.base = 0.56 + (i % 3) * 0.12;
      scene.add(sprite);
      garlandLights.push(sprite);
    }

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
    register(goodHaloMat, badHaloMat, badShadeMat, goldHaloMat);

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

      horizonGlow.scale.set(bounds.width * 1.35, bounds.height * 0.34, 1);
      horizonGlow.position.set(bounds.cx, bounds.bottom + bounds.height * 0.31, -5.7);

      table.position.set(bounds.cx, bounds.bottom + 0.42, -1.4);
      table.scale.set(bounds.width * 1.35, 0.75, 1);

      barrelL.position.set(bounds.left + 0.72, bounds.bottom + 0.9, -2.3);
      barrelR.position.set(bounds.right - 0.72, bounds.bottom + 0.82, -2.5);
      postL.position.set(bounds.left + 0.45, bounds.bottom + 0.35, -4.2);
      postR.position.set(bounds.right - 0.45, bounds.bottom + 0.35, -4.4);

      for (let i = 0; i < garlandLights.length; i += 1) {
        const t = i / Math.max(1, garlandLights.length - 1);
        const sag = Math.sin(Math.PI * t) * 1.05;
        garlandLights[i].position.set(
          bounds.cx + (t - 0.5) * bounds.width * 1.02,
          bounds.top - 0.72 - sag,
          -2.2,
        );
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
      const scale = kindScale(spawnRng, kind);
      const mesh = createWineObject(kind);
      mesh.scale.setScalar(scale);
      mesh.visible = false;
      scene.add(mesh);

      let haloMat = goodHaloMat;
      let haloScale = 1.9;
      if (isBadKind(kind)) {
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
      if (isBadKind(kind)) {
        // Soft dark veil so wrong objects read instantly as "do not catch".
        const shade = new THREE.Sprite(badShadeMat);
        shade.scale.setScalar(1.25);
        shade.position.z = 0.06;
        shade.renderOrder = 2;
        mesh.add(shade);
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
        const r = cfg.radius * scale;
        colliderDesc = RAPIER.ColliderDesc.cuboid(r * 0.95, r * 0.8, r * 0.86);
      } else {
        colliderDesc = RAPIER.ColliderDesc.ball(cfg.radius * scale);
      }
      colliderDesc
        .setDensity(cfg.density)
        .setRestitution(cfg.restitution)
        .setFriction(0.5);
      physics.createCollider(colliderDesc, body);

      return { kind, scale, mesh, halo, body, active: false, state: 'idle' };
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
        count: bad ? 14 : kind === 'grapes-gold' ? 26 : 18,
        colors: bad ? BAD_JUICE : JUICE[kind] || JUICE['grapes-red'],
        speedMin: 1.6,
        speedMax: 4.6,
        lifeMin: 0.28,
        lifeMax: 0.7,
        gravity: -11,
        drag: 0.9,
        spread: 0.3,
        intensity: 1.45,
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
        ctx.ui.setHud({ time: timeLeft(runTime) });
        if (isRoundOver(runTime)) {
          endRound();
        } else {
          const plan = spawnPlan(runTime);
          spawnTimer = Math.max(0, spawnTimer - step);
          if (spawnTimer <= 0 && active.length < plan.maxAlive) {
            spawnTimer = plan.interval;
            spawnObject(plan);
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
      }

      // Ambient life: garland flicker, drifting dust, particle fade.
      for (let i = 0; i < garlandLights.length; i += 1) {
        const sprite = garlandLights[i];
        const base = sprite.userData.base || 0.6;
        const flicker = 0.85 + 0.15 * Math.sin(tNow * (1.1 + i * 0.23) + i * 1.7);
        sprite.scale.set(base * flicker, base * flicker, 1);
      }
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
