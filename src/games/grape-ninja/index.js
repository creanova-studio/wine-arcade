import * as THREE from 'three';
import {
  Materials,
  tex,
  createSliceable,
  createWineObject,
  createGlowSprite,
  createVinePost,
} from '../../objects/models.js';
import { ParticleSystem } from '../../effects/ParticleSystem.js';
import { SliceTrail } from '../../effects/SliceTrail.js';
import { clamp, rand, mulberry32, segmentCircle } from '../../core/utils.js';
import {
  ROUND_DURATION,
  GRAVITY,
  GOLD_KIND,
  createRound,
  registerSlice,
  tickRound,
  spawnTable,
  pickKind,
} from './logic.js';

// Module-level scratch objects: gameplay update never allocates.
const _ndc = { nx: 0, ny: 0 };
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _origin = new THREE.Vector3();
const _hits = [];

const JUICE_COLORS = {
  'grapes-red': [0x90143b, 0x6a0f2c, 0xd6ad62],
  'grapes-white': [0xe8cf7a, 0xf6ebd5, 0xd6ad62],
  apple: [0xbf2a2a, 0xf1e2b8, 0x90143b],
  pear: [0xc8c455, 0xf4ecc4, 0xe8cf7a],
  peach: [0xe98a5f, 0xf6b27a, 0xd6ad62],
  'cork-gold': [0xffe4a0, 0xd6ad62, 0xfff1c9],
  danger: [0x4b3a1e, 0x8a5a2b, 0x5a1030],
};

const KIND_DEFS = {
  'grapes-red': { radius: 0.58, scale: 1.0, model: 'sliceable' },
  'grapes-white': { radius: 0.58, scale: 1.0, model: 'sliceable' },
  apple: { radius: 0.68, scale: 1.0, model: 'sliceable' },
  pear: { radius: 0.55, scale: 1.0, model: 'sliceable' },
  peach: { radius: 0.64, scale: 1.0, model: 'sliceable' },
  'cork-gold': { radius: 0.42, scale: 1.15, model: 'gold' },
  'grapes-rotten': { radius: 0.58, scale: 0.95, model: 'rotten' },
  barrel: { radius: 0.77, scale: 0.45, model: 'barrel' },
};

const MAX_ACTIVE = 26;
const POOL_CAP = 10;
const HALVES_CAP = 8;
const DUST_COUNT = 80;

const HUD_SPEC = { timer: 'countdown', lives: 3, combo: true, extra: null, accent: '#C42B57' };

export default {
  hud: HUD_SPEC,

  tutorial: {
    title: '¡A cortar la vendimia!',
    lines: [
      'Deslizá el dedo sobre racimos y frutas para cortarlos.',
      'Corcho dorado: 50 puntos. Racimo: 20. Fruta: 10.',
      'No toques lo podrido ni las barricas: perdés una vida.',
    ],
    demo: 'swipe',
    accent: '#C42B57',
  },

  async create(ctx) {
    const sceneManager = ctx.sceneManager;
    const initialSettings = ctx.perf.settings;

    // -----------------------------------------------------------------------
    // Scene, camera, lights, warm festival-night atmosphere
    // -----------------------------------------------------------------------
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x1c0710, 18, 42);

    const camera = new THREE.PerspectiveCamera(
      45,
      sceneManager.width / Math.max(1, sceneManager.height),
      0.1,
      100,
    );
    camera.position.set(0, 0, 15);
    camera.lookAt(0, 0, 0);

    const owned = [];
    const own = (res) => {
      if (res) owned.push(res);
      return res;
    };

    // Stylised vineyard mural backdrop (shared procedural texture).
    const bgGeo = own(new THREE.PlaneGeometry(20, 36));
    const bgMat = own(
      new THREE.MeshBasicMaterial({
        map: tex('vineyard'),
        depthWrite: false,
        fog: false,
      }),
    );
    const backdrop = new THREE.Mesh(bgGeo, bgMat);
    backdrop.position.set(0, 0, -9);
    backdrop.renderOrder = -10;
    scene.add(backdrop);

    // Warm string lights (guirnaldas) across the top of the playfield.
    const bulbGeo = own(new THREE.SphereGeometry(0.075, 12, 8));
    const bulbMat = own(new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false }));
    const bulbTints = [0xffffff, 0xf0bd69, 0xfff0d7].map((color) => new THREE.Color(color));
    const garlandSprites = [];
    const garlands = [
      { xa: -5.8, xb: 5.8, y: 5.35, sag: 1.05, z: -1.9, count: 15 },
      { xa: -6.4, xb: 6.4, y: 4.25, sag: 0.9, z: -3.3, count: 13 },
    ];
    for (const g of garlands) {
      const N = 24;
      const arr = new Float32Array((N + 1) * 3);
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        arr[i * 3] = g.xa + (g.xb - g.xa) * t;
        arr[i * 3 + 1] = g.y - Math.sin(Math.PI * t) * g.sag;
        arr[i * 3 + 2] = g.z;
      }
      const wireGeo = own(new THREE.BufferGeometry());
      wireGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const wireMat = own(
        new THREE.LineBasicMaterial({ color: 0x442026, transparent: true, opacity: 0.68 }),
      );
      scene.add(new THREE.Line(wireGeo, wireMat));

      const inst = new THREE.InstancedMesh(bulbGeo, bulbMat, g.count);
      const m = new THREE.Matrix4();
      for (let i = 0; i < g.count; i++) {
        const t = (i + 0.5) / g.count;
        const bulbScale = 0.88 + (i % 3) * 0.08;
        m.makeScale(bulbScale, bulbScale, bulbScale);
        m.setPosition(
          g.xa + (g.xb - g.xa) * t,
          g.y - Math.sin(Math.PI * t) * g.sag - 0.05,
          g.z,
        );
        const tintOffset = g.z > -2.5 ? 0 : 1;
        inst.setMatrixAt(i, m);
        inst.setColorAt(i, bulbTints[(i + tintOffset) % bulbTints.length]);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      scene.add(inst);

      const glowBase = g.z > -2.5 ? 0.95 : 0.72;
      for (let i = 0; i < 3; i++) {
        const t = (i + 0.5) / 3;
        const sprite = createGlowSprite(0xffd88a, glowBase);
        sprite.position.set(
          g.xa + (g.xb - g.xa) * t,
          g.y - Math.sin(Math.PI * t) * g.sag,
          g.z + 0.08,
        );
        scene.add(sprite);
        garlandSprites.push({ sprite, phase: i * 2.1 + g.z, base: glowBase });
      }
    }

    // Decorative fruiting vines framing the bottom corners (shared models).
    const decor = [];
    function addDecor(kind, x, y, z, scale, phase) {
      const g = createWineObject(kind);
      g.position.set(x, y, z);
      g.scale.setScalar(scale);
      g.rotation.y = phase;
      scene.add(g);
      decor.push({ g, baseY: y, phase });
    }
    addDecor('grapes-red', -3.7, -2.3, -2.6, 1.35, 0.4);
    addDecor('grapes-white', 3.65, 2.45, -2.8, 1.3, 1.6);
    addDecor('cork-gold', 3.45, -4.1, -2.4, 1.2, 2.7);
    addDecor('grapes-red', -3.35, 3.65, -3.4, 1.15, 3.9);

    const posts = [
      [-3.55, -7.5, -2.0, 2.3, 0.35],
      [3.55, -7.5, -2.0, 2.3, -0.35],
      [-4.15, -8.4, -4.2, 2.2, 0.6],
      [4.15, -8.4, -4.2, 2.2, -0.6],
    ];
    for (const [x, y, z, s, ry] of posts) {
      const post = createVinePost();
      post.position.set(x, y, z);
      post.scale.setScalar(s);
      post.rotation.y = ry;
      scene.add(post);
    }

    // Floating golden dust (one Points draw call, gentle upward drift).
    const dustArr = new Float32Array(DUST_COUNT * 3);
    const dustMeta = new Float32Array(DUST_COUNT * 2);
    for (let i = 0; i < DUST_COUNT; i++) {
      dustArr[i * 3] = rand(-5.5, 5.5);
      dustArr[i * 3 + 1] = rand(-7.5, 7.5);
      dustArr[i * 3 + 2] = rand(-4.5, 2.5);
      dustMeta[i * 2] = rand(0.12, 0.42);
      dustMeta[i * 2 + 1] = rand(0, Math.PI * 2);
    }
    const dustGeo = own(new THREE.BufferGeometry());
    const dustAttr = new THREE.BufferAttribute(dustArr, 3);
    dustAttr.setUsage(THREE.DynamicDrawUsage);
    dustGeo.setAttribute('position', dustAttr);
    const dustMat = own(
      new THREE.PointsMaterial({
        map: tex('glow'),
        color: 0xffd88a,
        size: 0.14,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    );
    const dust = new THREE.Points(dustGeo, dustMat);
    dust.frustumCulled = false;
    scene.add(dust);

    // Firefly-like warm bulbs hovering in the vineyard.
    const fireflies = [];
    const fireflyDefs = [
      [-3.0, 5.0, -2.2, 0.4],
      [3.1, 4.5, -2.4, 1.8],
      [-2.7, 1.1, -3.0, 2.9],
      [2.8, -1.6, -2.8, 4.1],
      [0.4, 5.5, -3.2, 5.3],
      [-3.3, -3.1, -2.5, 0.9],
    ];
    for (const [x, y, z, phase] of fireflyDefs) {
      const sprite = createGlowSprite(0xffd88a, 0.42);
      sprite.position.set(x, y, z);
      scene.add(sprite);
      fireflies.push({ sprite, bx: x, by: y, phase });
    }

    // Soft vignette overlay so the playfield stays the focus.
    const vCanvas = document.createElement('canvas');
    vCanvas.width = 256;
    vCanvas.height = 256;
    const vctx = vCanvas.getContext('2d');
    if (vctx) {
      const grad = vctx.createRadialGradient(128, 128, 70, 128, 128, 178);
      grad.addColorStop(0, 'rgba(16,10,16,0)');
      grad.addColorStop(0.72, 'rgba(16,10,16,0.18)');
      grad.addColorStop(1, 'rgba(16,10,16,0.72)');
      vctx.fillStyle = grad;
      vctx.fillRect(0, 0, 256, 256);
    }
    const vTex = own(new THREE.CanvasTexture(vCanvas));
    vTex.colorSpace = THREE.SRGBColorSpace;
    const vGeo = own(new THREE.PlaneGeometry(20, 40));
    const vMat = own(
      new THREE.MeshBasicMaterial({
        map: vTex,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      }),
    );
    const vignette = new THREE.Mesh(vGeo, vMat);
    vignette.position.set(0, 0, 6);
    vignette.renderOrder = 20;
    scene.add(vignette);

    // Lights: warm key with soft shadow, golden rim, bordeaux fill.
    const hemi = new THREE.HemisphereLight(0xffd9b0, 0x1c0710, 0.62);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffd6a0, 1.28);
    keyLight.position.set(4.5, 9, 10);
    keyLight.target.position.set(0, 0, 0);
    const initialShadowSize = initialSettings.shadowSize || 1024;
    keyLight.shadow.mapSize.set(initialShadowSize, initialShadowSize);
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 40;
    keyLight.shadow.bias = -0.0006;
    keyLight.shadow.normalBias = 0.02;
    keyLight.castShadow = !!initialSettings.shadows;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0xd6ad62, 0.85);
    rimLight.position.set(-5, 5, -5);
    scene.add(rimLight);

    const magentaLight = new THREE.PointLight(0xb3123f, 10, 30, 2);
    magentaLight.position.set(0, -2, -4);
    scene.add(magentaLight);

    // -----------------------------------------------------------------------
    // Effects
    // -----------------------------------------------------------------------
    const resources = ctx.resources || null;
    const particles = new ParticleSystem({
      max: 420,
      size: 0.42,
      resources,
      qualityScale: initialSettings.particles ?? 1,
      texture: null,
    });
    scene.add(particles.points);

    const trail = new SliceTrail({
      maxPoints: 26,
      width: 0.12,
      lifetime: 0.2,
      color: 0xfff1c9,
      resources,
    });
    scene.add(trail.mesh);

    // -----------------------------------------------------------------------
    // Gameplay state and pools
    // -----------------------------------------------------------------------
    let round = createRound();
    let running = false;
    let finished = false;
    let time = 0;
    let spawnTimer = 0.32;
    let rng = mulberry32(1);

    let bLeft = -3.5;
    let bRight = 3.5;
    let bBottom = -6.2;
    let bTop = 6.2;

    const objectPools = new Map();
    const activeObjects = [];
    const halvesPools = new Map();
    const activeHalves = [];
    const pointerPrev = new Map();

    function refreshBounds() {
      const b = ctx.bounds(0);
      bLeft = b.left;
      bRight = b.right;
      bBottom = b.bottom;
      bTop = b.top;
    }

    function makeGoldCork() {
      const g = createWineObject(GOLD_KIND);
      if (g && g.userData && g.userData.kind === GOLD_KIND) return g;
      // Library fallback: golden cork built from the plain cork model.
      const fb = createWineObject('cork');
      fb.scale.setScalar(1.5);
      fb.traverse((o) => {
        if (o.isMesh) o.material = Materials.goldGlow();
      });
      const halo = createGlowSprite(0xffd88a, 2.2);
      halo.position.z = -0.2;
      fb.add(halo);
      fb.userData.kind = GOLD_KIND;
      return fb;
    }

    function stashHalves(kind, halves) {
      let pool = halvesPools.get(kind);
      if (!pool) {
        pool = [];
        halvesPools.set(kind, pool);
      }
      if (pool.length >= HALVES_CAP) return false;
      for (let i = 0; i < halves.length; i++) {
        const h = halves[i];
        h.visible = false;
        if (!h.parent) scene.add(h);
      }
      pool.push(halves);
      return true;
    }

    function makeEntryFromGroup(kind, group) {
      const def = KIND_DEFS[kind];
      return {
        kind,
        group,
        radius: def.radius,
        scale: def.scale,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        sx: 0,
        sy: 0,
        sz: 0,
        hitT: 0,
        active: false,
      };
    }

    function createEntry(kind) {
      const def = KIND_DEFS[kind];
      let group;
      if (def.model === 'sliceable') {
        const built = createSliceable(kind);
        group = built.group;
        stashHalves(kind, built.halves);
      } else if (def.model === 'gold') {
        group = makeGoldCork();
      } else if (def.model === 'barrel') {
        group = createWineObject('barrel');
      } else if (def.model === 'rotten') {
        group = createWineObject('grapes-rotten');
      } else {
        group = createWineObject(kind);
      }
      group.visible = false;
      scene.add(group);
      return makeEntryFromGroup(kind, group);
    }

    function acquireEntry(kind) {
      let pool = objectPools.get(kind);
      if (!pool) {
        pool = [];
        objectPools.set(kind, pool);
      }
      const entry = pool.pop();
      return entry || createEntry(kind);
    }

    function releaseEntry(o) {
      o.active = false;
      o.group.visible = false;
      let pool = objectPools.get(o.kind);
      if (!pool) {
        pool = [];
        objectPools.set(o.kind, pool);
      }
      if (pool.length < POOL_CAP) pool.push(o);
    }

    function acquireHalves(kind) {
      let pool = halvesPools.get(kind);
      if (!pool) {
        pool = [];
        halvesPools.set(kind, pool);
      }
      if (pool.length) return pool.pop();
      const built = createSliceable(kind);
      const extra = makeEntryFromGroup(kind, built.group);
      extra.group.visible = false;
      let objPool = objectPools.get(kind);
      if (!objPool) {
        objPool = [];
        objectPools.set(kind, objPool);
      }
      if (objPool.length < POOL_CAP) {
        scene.add(extra.group);
        objPool.push(extra);
      }
      for (let i = 0; i < built.halves.length; i++) {
        const h = built.halves[i];
        h.visible = false;
        scene.add(h);
      }
      return built.halves;
    }

    function removeActive(o) {
      const idx = activeObjects.indexOf(o);
      if (idx >= 0) {
        activeObjects[idx] = activeObjects[activeObjects.length - 1];
        activeObjects.pop();
      }
    }

    function clearGameplay() {
      for (let i = activeObjects.length - 1; i >= 0; i--) releaseEntry(activeObjects[i]);
      activeObjects.length = 0;
      for (let i = activeHalves.length - 1; i >= 0; i--) {
        const h = activeHalves[i];
        h.r.visible = false;
        h.l.visible = false;
        let pool = halvesPools.get(h.kind);
        if (!pool) {
          pool = [];
          halvesPools.set(h.kind, pool);
        }
        if (pool.length < HALVES_CAP) pool.push([h.r, h.l]);
      }
      activeHalves.length = 0;
      spawnTimer = 0;
    }

    function syncHud() {
      ctx.ui.setHud({
        score: round.score,
        time: round.remaining,
        timeMax: ROUND_DURATION,
        lives: round.lives,
        combo: round.chain >= 2 ? round.chain : 0,
      });
    }

    function spawnOne(kind, slot, slots) {
      if (activeObjects.length >= MAX_ACTIVE) return;
      const def = KIND_DEFS[kind];
      if (!def) return;
      const o = acquireEntry(kind);
      const margin = 1.15;
      const spanL = bLeft + margin;
      const spanR = bRight - margin;
      const seg = (spanR - spanL) / slots;
      const sx = spanL + seg * slot;
      const x = clamp(rand(sx + seg * 0.18, sx + seg * 0.82), bLeft + 0.6, bRight - 0.6);
      const y = bBottom - 1.4;
      const targetX = clamp(x + rand(-1.7, 1.7), bLeft + 0.7, bRight - 0.7);
      const targetY = rand(bTop * 0.18, bTop * 0.88) - slot * 0.35;
      const flight = rand(1.28, 1.72);
      const vy = (targetY - y) / flight - 0.5 * GRAVITY * flight;
      const vx = (targetX - x) / flight;

      o.x = x;
      o.y = y;
      o.z = rand(-0.15, 0.15);
      o.vx = vx;
      o.vy = vy;
      o.vz = 0;
      o.rx = rand(0, Math.PI * 2);
      o.ry = rand(0, Math.PI * 2);
      o.rz = rand(-0.6, 0.6);
      o.sx = rand(-1.8, 1.8);
      o.sy = rand(-1.6, 1.6);
      o.sz = rand(-1.2, 1.2);
      o.scale = def.model === 'danger' ? def.scale : def.scale * rand(0.94, 1.06);
      o.radius = def.radius;
      o.active = true;
      o.group.visible = true;
      o.group.position.set(o.x, o.y, o.z);
      o.group.rotation.set(o.rx, o.ry, o.rz);
      o.group.scale.setScalar(o.scale);
      activeObjects.push(o);
    }

    function spawnWave(table) {
      const slots = clamp(table.waves | 0, 1, 3);
      const offset = Math.floor(rand(0, slots));
      for (let i = 0; i < slots; i++) {
        const kind = pickKind(rng, table);
        spawnOne(kind, (i + offset) % slots, slots);
      }
    }

    function spawnHalves(o) {
      const def = KIND_DEFS[o.kind];
      if (!def || def.model !== 'sliceable') return;
      if (activeHalves.length > 20) return;
      const halves = acquireHalves(o.kind);
      const r = halves[0];
      const l = halves[1];
      r.visible = true;
      l.visible = true;

      _e.set(o.rx, o.ry, o.rz, 'XYZ');
      _q.setFromEuler(_e);
      const speedR = 3.2 + rand(0, 0.7);
      const speedL = 3.2 + rand(0, 0.7);
      const up = 2.0 + rand(0, 0.9);
      _v2.set(1, 0, 0).applyQuaternion(_q).multiplyScalar(speedR);
      const rvx = _v2.x;
      const rvy = _v2.y + up;
      const rvz = _v2.z + rand(-0.6, 0.6);
      _v2.set(-1, 0, 0).applyQuaternion(_q).multiplyScalar(speedL);
      const lvx = _v2.x;
      const lvy = _v2.y + up;
      const lvz = _v2.z + rand(-0.6, 0.6);

      r.position.set(o.x, o.y, o.z);
      l.position.set(o.x, o.y, o.z);
      r.rotation.set(o.rx, o.ry, o.rz);
      l.rotation.set(o.rx, o.ry, o.rz);
      r.scale.setScalar(o.scale);
      l.scale.setScalar(o.scale);

      activeHalves.push({
        kind: o.kind,
        r,
        l,
        s: o.scale,
        bx: o.rx,
        by: o.ry,
        bz: o.rz,
        rpx: o.x,
        rpy: o.y,
        rpz: o.z,
        lpx: o.x,
        lpy: o.y,
        lpz: o.z,
        rvx,
        rvy,
        rvz,
        lvx,
        lvy,
        lvz,
        rsx: rand(-4, 4),
        rsy: rand(-3, 3),
        rsz: rand(-5, 5),
        lsx: rand(-4, 4),
        lsy: rand(-3, 3),
        lsz: rand(-5, 5),
        age: 0,
        life: 1.3,
        fadeFrom: 0.9,
      });
    }

    function updateObjects(dt) {
      for (let i = activeObjects.length - 1; i >= 0; i--) {
        const o = activeObjects[i];
        o.vy += GRAVITY * dt;
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        o.z += o.vz * dt;
        o.rx += o.sx * dt;
        o.ry += o.sy * dt;
        o.rz += o.sz * dt;
        if (o.y < bBottom - 3 || o.x < bLeft - 4 || o.x > bRight + 4) {
          releaseEntry(o);
          activeObjects[i] = activeObjects[activeObjects.length - 1];
          activeObjects.pop();
          continue;
        }
        o.group.position.set(o.x, o.y, o.z);
        o.group.rotation.set(o.rx, o.ry, o.rz);
      }
    }

    function updateHalves(dt) {
      for (let i = activeHalves.length - 1; i >= 0; i--) {
        const h = activeHalves[i];
        h.age += dt;
        if (h.age >= h.life) {
          h.r.visible = false;
          h.l.visible = false;
          let pool = halvesPools.get(h.kind);
          if (!pool) {
            pool = [];
            halvesPools.set(h.kind, pool);
          }
          if (pool.length < HALVES_CAP) pool.push([h.r, h.l]);
          activeHalves[i] = activeHalves[activeHalves.length - 1];
          activeHalves.pop();
          continue;
        }
        h.rvy += GRAVITY * dt;
        h.lvy += GRAVITY * dt;
        h.rpx += h.rvx * dt;
        h.rpy += h.rvy * dt;
        h.rpz += h.rvz * dt;
        h.lpx += h.lvx * dt;
        h.lpy += h.lvy * dt;
        h.lpz += h.lvz * dt;
        const fade =
          h.age > h.fadeFrom ? 1 - (h.age - h.fadeFrom) / (h.life - h.fadeFrom) : 1;
        const sc = h.s * clamp(fade, 0.02, 1);
        h.r.position.set(h.rpx, h.rpy, h.rpz);
        h.l.position.set(h.lpx, h.lpy, h.lpz);
        h.r.rotation.set(h.bx + h.rsx * h.age, h.by + h.rsy * h.age, h.bz + h.rsz * h.age);
        h.l.rotation.set(h.bx + h.lsx * h.age, h.by + h.lsy * h.age, h.bz + h.lsz * h.age);
        h.r.scale.setScalar(sc);
        h.l.scale.setScalar(sc);
      }
    }

    function sliceObject(o) {
      const res = registerSlice(round, o.kind);
      _origin.set(o.x, o.y, o.z);

      if (res.event === 'danger') {
        releaseEntry(o);
        removeActive(o);
        particles.burst(_origin, {
          count: 28,
          colors: JUICE_COLORS.danger,
          speedMin: 2.2,
          speedMax: 6.2,
          lifeMin: 0.35,
          lifeMax: 0.8,
          gravity: -8,
          drag: 1.1,
          spread: 0.25,
          intensity: 1.1,
          upward: 0.25,
        });
        ctx.ui.flash('#ff2d55', 0.32);
        ctx.ui.banner('-1 vida', { kind: 'bad' });
        ctx.audio.sfx('wrong', { volume: 0.9 });
        if (round.lives <= 0) ctx.audio.sfx('lose');
        syncHud();
        if (round.ended) endRun(round.endReason);
        return;
      }

      if (res.event === 'gold') {
        particles.burst(_origin, {
          count: 36,
          colors: JUICE_COLORS['cork-gold'],
          speedMin: 2.8,
          speedMax: 7.5,
          lifeMin: 0.35,
          lifeMax: 0.9,
          gravity: -7,
          drag: 0.9,
          spread: 0.2,
          intensity: 1.9,
          upward: 0.35,
          swirl: 1.2,
        });
        particles.burst(_origin, {
          count: 16,
          colors: [0xfff1c9, 0xffd88a],
          speedMin: 4.5,
          speedMax: 9.5,
          lifeMin: 0.25,
          lifeMax: 0.55,
          gravity: -3,
          drag: 0.6,
          spread: 0.12,
          intensity: 2.3,
        });
        ctx.ui.banner('¡CORCHO DORADO! +50', { kind: 'gold' });
        ctx.audio.sfx('gold', { volume: 0.95 });
      } else {
        particles.burst(_origin, {
          count: 24,
          colors: JUICE_COLORS[o.kind] || JUICE_COLORS['grapes-red'],
          speedMin: 2.2,
          speedMax: 6.5,
          lifeMin: 0.3,
          lifeMax: 0.75,
          gravity: -9,
          drag: 0.9,
          spread: 0.22,
          intensity: 1.6,
          upward: 0.3,
          swirl: 0.6,
        });
        spawnHalves(o);
        ctx.audio.sfx('slice', {
          volume: 0.9,
          rate: 1 + Math.min(res.chain, 8) * 0.04,
          jitter: 0.04,
        });
      }

      ctx.score.add(res.total);
      if (res.bonus > 0) {
        ctx.ui.banner(`¡COMBO x${res.chain}!`, { kind: 'combo', sub: `+${res.bonus}` });
        ctx.audio.sfx('combo', { volume: 0.85 });
      }
      releaseEntry(o);
      removeActive(o);
      syncHud();
    }

    function cutAt(p0x, p0y, p1x, p1y) {
      _hits.length = 0;
      const dx = p1x - p0x;
      const dy = p1y - p0y;
      for (let i = 0; i < activeObjects.length; i++) {
        const o = activeObjects[i];
        if (!o.active) continue;
        const r = o.radius * o.scale + 0.1;
        if (segmentCircle(p0x, p0y, p1x, p1y, o.x, o.y, r)) {
          o.hitT = (o.x - p0x) * dx + (o.y - p0y) * dy;
          _hits.push(o);
        }
      }
      if (_hits.length > 1) _hits.sort((a, b) => a.hitT - b.hitT);
      for (let i = 0; i < _hits.length; i++) {
        const o = _hits[i];
        if (!o.active || finished) continue;
        sliceObject(o);
      }
      _hits.length = 0;
    }

    function endRun(reason) {
      if (finished) return;
      finished = true;
      running = false;
      clearGameplay();
      trail.clear();
      pointerPrev.clear();
      const payload = {
        score: round.score,
        duration: Math.min(ROUND_DURATION, round.elapsed),
        rows: [
          ['Corchos dorados', round.goldCorks],
          ['Mejor combo', round.bestChain],
          ['Vidas restantes', round.lives],
        ],
        stats: {
          reason: round.endReason || reason || 'time',
          goldCorks: round.goldCorks,
          bestChain: round.bestChain,
          slices: round.slices,
          hits: round.hits,
          lives: round.lives,
        },
      };
      ctx.finishRun(payload);
    }

    // -----------------------------------------------------------------------
    // Input
    // -----------------------------------------------------------------------
    function onDown(p) {
      if (!running || finished) return;
      _ndc.nx = p.nx;
      _ndc.ny = p.ny;
      _v1.copy(ctx.pointerToPlane(_ndc, camera, 0));
      let rec = pointerPrev.get(p.id);
      if (!rec) {
        rec = { x: 0, y: 0 };
        pointerPrev.set(p.id, rec);
      }
      rec.x = _v1.x;
      rec.y = _v1.y;
    }

    function onMove(p, segment) {
      if (!running || finished) return;
      const w = sceneManager.width || 1;
      const h = sceneManager.height || 1;
      _ndc.nx = (segment.x0 / w) * 2 - 1;
      _ndc.ny = -((segment.y0 / h) * 2 - 1);
      _v0.copy(ctx.pointerToPlane(_ndc, camera, 0));
      _ndc.nx = (segment.x1 / w) * 2 - 1;
      _ndc.ny = -((segment.y1 / h) * 2 - 1);
      _v1.copy(ctx.pointerToPlane(_ndc, camera, 0));
      trail.push(_v1.x, _v1.y, 0);
      let rec = pointerPrev.get(p.id);
      if (!rec) {
        rec = { x: _v0.x, y: _v0.y };
        pointerPrev.set(p.id, rec);
      }
      rec.x = _v1.x;
      rec.y = _v1.y;
      cutAt(_v0.x, _v0.y, _v1.x, _v1.y);
    }

    function onUp(p) {
      pointerPrev.delete(p.id);
    }

    function onCancel(p) {
      pointerPrev.delete(p.id);
    }

    // -----------------------------------------------------------------------
    // World
    // -----------------------------------------------------------------------
    function update(dt) {
      const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
      time += step;

      // Ambient festival motion runs during intro, play and results.
      for (let i = 0; i < decor.length; i++) {
        const d = decor[i];
        d.g.position.y = d.baseY + Math.sin(time * 0.65 + d.phase) * 0.28;
        d.g.rotation.y = d.phase + Math.sin(time * 0.32 + d.phase) * 0.35;
        d.g.rotation.z = Math.sin(time * 0.5 + d.phase * 1.7) * 0.1;
      }
      for (let i = 0; i < garlandSprites.length; i++) {
        const s = garlandSprites[i];
        const pulse = 0.82 + 0.18 * Math.sin(time * 1.7 + s.phase);
        s.sprite.scale.setScalar(s.base * pulse);
      }
      for (let i = 0; i < fireflies.length; i++) {
        const f = fireflies[i];
        f.sprite.position.x = f.bx + Math.sin(time * 0.5 + f.phase) * 0.55;
        f.sprite.position.y = f.by + Math.cos(time * 0.4 + f.phase * 1.3) * 0.45;
        const pulse = 0.8 + 0.25 * Math.sin(time * 2.2 + f.phase);
        f.sprite.scale.setScalar(0.42 * pulse);
      }
      for (let i = 0; i < DUST_COUNT; i++) {
        const p = i * 3;
        dustArr[p + 1] += dustMeta[i * 2] * step;
        dustArr[p] += Math.sin(time * 0.6 + dustMeta[i * 2 + 1]) * 0.12 * step;
        if (dustArr[p + 1] > 8) {
          dustArr[p + 1] = -8;
          dustArr[p] = rand(-5.5, 5.5);
          dustArr[p + 2] = rand(-4.5, 2.5);
        }
      }
      dustAttr.needsUpdate = true;

      trail.update(step);
      particles.update(step);

      if (!running || finished) return;

      if (tickRound(round, step)) {
        syncHud();
        endRun(round.endReason);
        return;
      }

      spawnTimer -= step;
      if (spawnTimer <= 0) {
        const table = spawnTable(round.elapsed);
        spawnTimer = table.interval;
        spawnWave(table);
      }
      updateObjects(step);
      updateHalves(step);
      syncHud();
    }

    function onResize() {
      refreshBounds();
    }

    function onQuality(level, settings) {
      keyLight.castShadow = !!settings.shadows;
      const size = settings.shadowSize || 512;
      if (keyLight.shadow.mapSize.x !== size) {
        keyLight.shadow.mapSize.set(size, size);
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose();
          keyLight.shadow.map = null;
        }
      }
      particles.qualityScale = settings.particles ?? 1;
      dust.visible = level < 3;
      for (let i = 0; i < fireflies.length; i++) {
        fireflies[i].sprite.visible = level < 3 || i < 2;
      }
    }

    const world = {
      scene,
      camera,
      bloom: true,
      bloomStrength: 0.78,
      environmentIntensity: 0.42,
      update,
      onResize,
      onQuality,
    };

    ctx.setWorld(world);
    refreshBounds();

    // Apply the current quality tier immediately after the world exists.
    onQuality(ctx.perf.level, initialSettings);

    function start() {
      round = createRound();
      finished = false;
      running = true;
      rng = mulberry32((Math.random() * 0xffffffff) >>> 0);
      clearGameplay();
      spawnTimer = 0.32;
      pointerPrev.clear();
      trail.clear();
      particles.clear();
      refreshBounds();
      syncHud();
    }

    function onRunEnd() {
      running = false;
      finished = true;
      clearGameplay();
      trail.clear();
      pointerPrev.clear();
    }

    function dispose() {
      running = false;
      finished = true;
      activeObjects.length = 0;
      activeHalves.length = 0;
      objectPools.clear();
      halvesPools.clear();
      pointerPrev.clear();
      scene.clear();
      particles.dispose();
      trail.dispose();
      for (let i = 0; i < owned.length; i++) {
        try {
          owned[i].dispose?.();
        } catch {
          /* already released */
        }
      }
      owned.length = 0;
    }

    return {
      world,
      start,
      onRunEnd,
      onDown,
      onMove,
      onUp,
      onCancel,
      onHover() {},
      onBack() {},
      resume() {},
      dispose,
    };
  },
};
