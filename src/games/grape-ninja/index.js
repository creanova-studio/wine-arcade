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
const _up = new THREE.Vector3(0, 1, 0);

const JUICE_COLORS = {
  'grapes-red': [0xd8124a, 0xff2f74, 0x8f0a32],
  'grapes-white': [0xf2dc62, 0xfff6b0, 0xd4b23a],
  apple: [0xf01e28, 0xff6a2e, 0xffd2a8],
  pear: [0xd9e63a, 0xf8f59a, 0xa8bf20],
  peach: [0xff7a36, 0xffab5e, 0xffd29c],
  'cork-gold': [0xffe4a0, 0xfff6cf, 0xd6ad62],
  danger: [0xffaa22, 0xff4411, 0x2a1a1a],
};

const BARREL_FUSE_TIP = { x: 0, y: 1.32, z: 0.08 };
const FUSE_SPARK_OPTS = {
  count: 1,
  colors: [0xffd25a, 0xff8a1f],
  speedMin: 0.45,
  speedMax: 1.5,
  lifeMin: 0.2,
  lifeMax: 0.42,
  gravity: -2.4,
  drag: 1.35,
  spread: 0.03,
  intensity: 2.4,
  upward: 0.85,
};

const KIND_DEFS = {
  'grapes-red': { radius: 0.58, scale: 1.0, model: 'sliceable' },
  'grapes-white': { radius: 0.58, scale: 1.0, model: 'sliceable' },
  apple: { radius: 0.68, scale: 1.0, model: 'sliceable' },
  pear: { radius: 0.55, scale: 1.0, model: 'sliceable' },
  peach: { radius: 0.64, scale: 1.0, model: 'sliceable' },
  'cork-gold': { radius: 0.42, scale: 1.15, model: 'gold' },
  // Lit-fuse iron bomb is the single danger kind; the hit radius covers its body.
  bomb: { radius: 0.62, scale: 0.98, model: 'bomb' },
};

const MAX_ACTIVE = 26;
const POOL_CAP = 10;
const HALVES_CAP = 8;
const DUST_COUNT = 48;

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

    // -----------------------------------------------------------------------
    // Layered vineyard backdrop: shared mural plus a procedural dusk grade,
    // afterglow haze and two receding ridge silhouettes so the environment
    // reads with depth beyond one plane. Every canvas is deterministic (no
    // Math.random) and owned for disposal.
    // -----------------------------------------------------------------------
    function layerTexture(w, h, draw) {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const c2d = canvas.getContext('2d');
      if (c2d) draw(c2d, w, h);
      const map = own(new THREE.CanvasTexture(canvas));
      map.colorSpace = THREE.SRGBColorSpace;
      return map;
    }

    // Stylised vineyard mural (shared procedural texture), warm-graded to sit in
    // the dusk palette instead of competing with the playable fruit.
    const bgGeo = own(new THREE.PlaneGeometry(20, 36));
    const bgMat = own(
      new THREE.MeshBasicMaterial({
        map: tex('vineyard'),
        color: 0xe6ccc2,
        depthWrite: false,
        fog: false,
      }),
    );
    const backdrop = new THREE.Mesh(bgGeo, bgMat);
    backdrop.position.set(0, 0, -9);
    backdrop.renderOrder = -10;
    scene.add(backdrop);

    // Dusk grade: bordeaux veil over the top and bottom (calms the playfield and
    // keeps the HUD legible), a dusty plum veil through the mid-field so the
    // sky settles into a calm vineyard dusk instead of a flat red wall, and a
    // warm set-sun afterglow band pooling just above the ridge line.
    const hazeMap = layerTexture(256, 512, (c2d, w, h) => {
      const g = c2d.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(10,3,10,0.9)');
      g.addColorStop(0.17, 'rgba(24,6,18,0.52)');
      g.addColorStop(0.27, 'rgba(36,13,28,0.34)');
      g.addColorStop(0.36, 'rgba(50,20,36,0.34)');
      g.addColorStop(0.46, 'rgba(66,32,46,0.4)');
      g.addColorStop(0.56, 'rgba(78,42,54,0.36)');
      g.addColorStop(0.6, 'rgba(150,92,78,0.14)');
      g.addColorStop(0.64, 'rgba(255,182,116,0.24)');
      g.addColorStop(0.68, 'rgba(255,198,132,0.32)');
      g.addColorStop(0.75, 'rgba(228,136,90,0.26)');
      g.addColorStop(0.84, 'rgba(58,20,30,0.5)');
      g.addColorStop(0.9, 'rgba(18,6,14,0.82)');
      g.addColorStop(1, 'rgba(8,3,10,0.9)');
      c2d.fillStyle = g;
      c2d.fillRect(0, 0, w, h);
      // Set-sun afterglow pooling behind the ridges.
      const sun = c2d.createRadialGradient(w * 0.5, h * 0.7, 6, w * 0.5, h * 0.7, w * 0.62);
      sun.addColorStop(0, 'rgba(255,204,142,0.26)');
      sun.addColorStop(0.45, 'rgba(255,162,100,0.12)');
      sun.addColorStop(1, 'rgba(255,140,80,0)');
      c2d.fillStyle = sun;
      c2d.fillRect(0, 0, w, h);
      // Soft brand-magenta sky wash overhead.
      const sky = c2d.createRadialGradient(w * 0.5, h * 0.05, 8, w * 0.5, h * 0.05, w * 0.95);
      sky.addColorStop(0, 'rgba(150,26,70,0.12)');
      sky.addColorStop(1, 'rgba(60,10,40,0)');
      c2d.fillStyle = sky;
      c2d.fillRect(0, 0, w, h);
    });
    const hazeGeo = own(new THREE.PlaneGeometry(22, 30));
    const hazeMat = own(
      new THREE.MeshBasicMaterial({
        map: hazeMap,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    );
    const duskHaze = new THREE.Mesh(hazeGeo, hazeMat);
    duskHaze.position.set(0, 0, -8.8);
    duskHaze.renderOrder = -9;
    scene.add(duskHaze);

    // Far ridge line: smooth rolling vineyard hills (low-frequency rounded
    // crests, no peaks) in soft dusky plum with a warm rim light and faint
    // vine-row bands. The crest rides above the mural's horizon band so the
    // skyline reads as one calm planted ridge line with real depth behind the
    // trellis; the fill is opaque so nothing jagged shows through.
    const FAR_RIDGE_TOP = -2.4;
    const FAR_RIDGE_SPAN = 12;
    const farRidgeMap = layerTexture(512, 256, (c2d, w, h) => {
      const crestY = (t) =>
        -5.05 +
        0.3 * Math.sin(t * Math.PI * 2 * 1.35 + 0.7) +
        0.12 * Math.sin(t * Math.PI * 2 * 2.75 + 2.2) +
        0.05 * Math.sin(t * Math.PI * 2 * 4.1 + 4);
      const crest = (x) => ((FAR_RIDGE_TOP - crestY(x / w)) / FAR_RIDGE_SPAN) * h;
      c2d.clearRect(0, 0, w, h);
      c2d.beginPath();
      c2d.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) c2d.lineTo(x, crest(x));
      c2d.lineTo(w, h);
      c2d.closePath();
      const fill = c2d.createLinearGradient(0, h * 0.16, 0, h);
      fill.addColorStop(0, 'rgba(112,62,78,1)');
      fill.addColorStop(0.34, 'rgba(84,44,62,1)');
      fill.addColorStop(0.72, 'rgba(58,30,46,1)');
      fill.addColorStop(1, 'rgba(40,20,34,1)');
      c2d.fillStyle = fill;
      c2d.fill();
      c2d.save();
      c2d.clip();
      c2d.strokeStyle = 'rgba(150,192,124,0.1)';
      c2d.lineWidth = 1.4;
      for (let i = 0; i < 4; i++) {
        const y = h * (0.56 + i * 0.11);
        c2d.beginPath();
        for (let x = 0; x <= w; x += 6) {
          const yy = y + Math.sin((x / w) * Math.PI * 3 + i * 1.7) * h * 0.016;
          if (x === 0) c2d.moveTo(x, yy);
          else c2d.lineTo(x, yy);
        }
        c2d.stroke();
      }
      c2d.restore();
      c2d.strokeStyle = 'rgba(255,184,122,0.4)';
      c2d.lineWidth = 2.2;
      c2d.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const y = crest(x) + 1.6;
        if (x === 0) c2d.moveTo(x, y);
        else c2d.lineTo(x, y);
      }
      c2d.stroke();
    });
    const farRidgeGeo = own(new THREE.PlaneGeometry(26, FAR_RIDGE_SPAN));
    const farRidgeMat = own(
      new THREE.MeshBasicMaterial({ map: farRidgeMap, transparent: true, depthWrite: false }),
    );
    const farRidge = new THREE.Mesh(farRidgeGeo, farRidgeMat);
    farRidge.position.set(0, -8.4, -8.1);
    farRidge.renderOrder = -8;
    scene.add(farRidge);

    // Near ridge and vineyard floor band: smooth rolling foreground hills that
    // ground the trellis posts and close the frame with warm reflected dusk
    // light sheening the soil.
    const NEAR_RIDGE_TOP = -4.84;
    const NEAR_RIDGE_SPAN = 11;
    const nearRidgeMap = layerTexture(512, 256, (c2d, w, h) => {
      const crestY = (t) =>
        -7.55 +
        0.42 * Math.sin(t * Math.PI * 2 * 1.15 + 1.1) +
        0.18 * Math.sin(t * Math.PI * 2 * 2.4 + 3) +
        0.07 * Math.sin(t * Math.PI * 2 * 3.6 + 5.2);
      const crest = (x) => ((NEAR_RIDGE_TOP - crestY(x / w)) / NEAR_RIDGE_SPAN) * h;
      c2d.clearRect(0, 0, w, h);
      c2d.beginPath();
      c2d.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) c2d.lineTo(x, crest(x));
      c2d.lineTo(w, h);
      c2d.closePath();
      const soil = c2d.createLinearGradient(0, h * 0.2, 0, h);
      soil.addColorStop(0, 'rgba(70,38,52,1)');
      soil.addColorStop(0.3, 'rgba(46,24,34,1)');
      soil.addColorStop(1, 'rgba(24,13,24,1)');
      c2d.fillStyle = soil;
      c2d.fill();
      c2d.save();
      c2d.clip();
      const sheen = c2d.createLinearGradient(0, h * 0.24, 0, h * 0.52);
      sheen.addColorStop(0, 'rgba(255,176,108,0.2)');
      sheen.addColorStop(1, 'rgba(255,150,90,0)');
      c2d.fillStyle = sheen;
      c2d.fillRect(0, h * 0.2, w, h * 0.4);
      for (let i = 0; i < 5; i++) {
        const base = h * (0.44 + i * 0.12);
        c2d.strokeStyle = i % 2 ? 'rgba(8,3,7,0.5)' : 'rgba(120,168,84,0.1)';
        c2d.lineWidth = 1.6 + i * 0.5;
        c2d.beginPath();
        for (let x = 0; x <= w; x += 6) {
          const yy =
            base +
            Math.sin((x / w) * Math.PI * 2.2 + i * 2.4) * h * 0.022 +
            Math.cos(x * 0.05 + i) * 1.5;
          if (x === 0) c2d.moveTo(x, yy);
          else c2d.lineTo(x, yy);
        }
        c2d.stroke();
      }
      c2d.restore();
      c2d.strokeStyle = 'rgba(255,184,118,0.4)';
      c2d.lineWidth = 2;
      c2d.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const y = crest(x) + 1.4;
        if (x === 0) c2d.moveTo(x, y);
        else c2d.lineTo(x, y);
      }
      c2d.stroke();
    });
    const nearRidgeGeo = own(new THREE.PlaneGeometry(26, NEAR_RIDGE_SPAN));
    const nearRidgeMat = own(
      new THREE.MeshBasicMaterial({ map: nearRidgeMap, transparent: true, depthWrite: false }),
    );
    const nearRidge = new THREE.Mesh(nearRidgeGeo, nearRidgeMat);
    nearRidge.position.set(0, -10.34, -7.2);
    nearRidge.renderOrder = -7;
    scene.add(nearRidge);

    // Warm string lights (guirnaldas) across the top of the playfield.
    const bulbGeo = own(new THREE.SphereGeometry(0.075, 12, 8));
    const bulbMat = own(new THREE.MeshBasicMaterial({ color: 0xffd89a, toneMapped: false }));
    const bulbTints = [0xffecc9, 0xf0bd69, 0xffdda6].map((color) => new THREE.Color(color));
    // Every pulsing environmental glow (garland, trellis lantern) shares one list.
    const glowSprites = [];
    const garlands = [
      { xa: -5.8, xb: 5.8, y: 5.35, sag: 1.05, z: -1.9, count: 17, glow: 0.58, tint: 0xffd88a },
      { xa: -6.4, xb: 6.4, y: 4.25, sag: 0.9, z: -3.3, count: 15, glow: 0.46, tint: 0xf6b96a },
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
        const bulbScale = 0.95 + (i % 3) * 0.09;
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

      for (let i = 0; i < 3; i++) {
        const t = (i + 0.5) / 3;
        const sprite = createGlowSprite(g.tint, g.glow);
        own(sprite.material);
        sprite.position.set(
          g.xa + (g.xb - g.xa) * t,
          g.y - Math.sin(Math.PI * t) * g.sag,
          g.z + 0.08,
        );
        scene.add(sprite);
        glowSprites.push({ sprite, phase: i * 2.1 + g.z, base: g.glow });
      }
    }

    // Background fruit stays attached to the vine posts (no detached floating
    // decor), outside the target playfield; each post hangs one small warm
    // lantern from the inner end of its crossbar, clear of the leaf canopy and
    // the hanging cluster so it never reads as a bright disc on the foliage.
    const posts = [
      // x, y, z, scale, ry, lantern local x, lantern local y
      [-3.55, -7.5, -2.0, 2.3, 0.35, 0.78, 0.88],
      [3.55, -7.5, -2.0, 2.3, -0.35, -0.78, 0.88],
      [-4.15, -8.4, -4.2, 2.2, 0.6, 0.78, 0.9],
      [4.15, -8.4, -4.2, 2.2, -0.6, -0.78, 0.9],
    ];
    const lanterns = [];
    const lanternMat = own(new THREE.MeshBasicMaterial({ color: 0xffc266, toneMapped: false }));
    const lanternBulbs = new THREE.InstancedMesh(bulbGeo, lanternMat, posts.length);
    const lanternHaloMat = own(
      new THREE.SpriteMaterial({
        map: tex('glow'),
        color: 0xffa955,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.5,
        toneMapped: false,
      }),
    );
    const lanternM = new THREE.Matrix4();
    for (let i = 0; i < posts.length; i++) {
      const [x, y, z, s, ry, llx, lly] = posts[i];
      const post = createVinePost();
      post.position.set(x, y, z);
      post.scale.setScalar(s);
      post.rotation.y = ry;
      scene.add(post);

      // Lantern hangs below the crossbar at its inboard end, just in front of
      // the trellis, with a compact amber halo.
      const lx = x + llx * Math.cos(ry) * s;
      const ly = y + lly * s;
      const lz = z - llx * Math.sin(ry) * s + 0.24;
      lanternM.makeScale(1.25, 1.25, 1.25);
      lanternM.setPosition(lx, ly, lz);
      lanternBulbs.setMatrixAt(i, lanternM);

      const halo = new THREE.Sprite(lanternHaloMat);
      const base = i < 2 ? 0.46 : 0.38;
      halo.scale.set(base, base, 1);
      halo.position.set(lx, ly, lz + 0.04);
      scene.add(halo);
      lanterns.push({ sprite: halo });
      glowSprites.push({ sprite: halo, phase: 1.3 + i * 1.9, base });
    }
    lanternBulbs.instanceMatrix.needsUpdate = true;
    scene.add(lanternBulbs);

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
        opacity: 0.6,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    );
    const dust = new THREE.Points(dustGeo, dustMat);
    dust.frustumCulled = false;
    scene.add(dust);

    // Soft warm bokeh layer (one Points draw call) drifting behind the playfield
    // for atmospheric depth between the trellis and the ridges.
    const BOKEH_COUNT = 16;
    const bokehArr = new Float32Array(BOKEH_COUNT * 3);
    const bokehMeta = new Float32Array(BOKEH_COUNT * 2);
    const bokehRng = mulberry32(0x51a7c3);
    for (let i = 0; i < BOKEH_COUNT; i++) {
      bokehArr[i * 3] = (bokehRng() - 0.5) * 11;
      bokehArr[i * 3 + 1] = -6.5 + bokehRng() * 11.5;
      bokehArr[i * 3 + 2] = -6.6 + bokehRng() * 2.6;
      bokehMeta[i * 2] = 0.05 + bokehRng() * 0.1;
      bokehMeta[i * 2 + 1] = bokehRng() * Math.PI * 2;
    }
    const bokehGeo = own(new THREE.BufferGeometry());
    const bokehAttr = new THREE.BufferAttribute(bokehArr, 3);
    bokehAttr.setUsage(THREE.DynamicDrawUsage);
    bokehGeo.setAttribute('position', bokehAttr);
    const bokehMat = own(
      new THREE.PointsMaterial({
        map: tex('glow'),
        color: 0xffbf7a,
        size: 0.52,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    );
    const bokeh = new THREE.Points(bokehGeo, bokehMat);
    bokeh.frustumCulled = false;
    scene.add(bokeh);

    // Firefly-like warm bulbs hovering in the vineyard and around the trellis.
    const fireflies = [];
    const fireflyDefs = [
      [-3.0, 5.0, -2.2, 0.4, 0.42],
      [3.1, 4.5, -2.4, 1.8, 0.38],
      [-2.7, 1.1, -3.0, 2.9, 0.34],
      [2.8, -1.6, -2.8, 4.1, 0.4],
      [0.4, 5.5, -3.2, 5.3, 0.36],
      [-3.3, -3.1, -2.5, 0.9, 0.44],
      [3.4, -3.4, -2.6, 2.3, 0.42],
      [-4.4, 2.2, -4.4, 3.6, 0.5],
      [4.5, 1.4, -4.6, 5.9, 0.46],
      [-1.4, -4.6, -3.8, 1.2, 0.36],
    ];
    for (const [x, y, z, phase, base] of fireflyDefs) {
      const sprite = createGlowSprite(0xffd88a, base);
      own(sprite.material);
      sprite.position.set(x, y, z);
      scene.add(sprite);
      fireflies.push({ sprite, bx: x, by: y, phase, base });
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

    // Lights: warm key with soft shadow, amber rim, dusk bounce and lantern spill.
    const hemi = new THREE.HemisphereLight(0xffd9b0, 0x1c0710, 0.66);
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

    const rimLight = new THREE.DirectionalLight(0xf0b571, 0.95);
    rimLight.position.set(-5, 5, -5);
    scene.add(rimLight);

    // Warm dusk bounce off the vine floor, tucked behind the playfield.
    const magentaLight = new THREE.PointLight(0xc2354f, 12, 30, 2);
    magentaLight.position.set(0, -3.2, -4.4);
    scene.add(magentaLight);

    // Lantern spill from the trellis so the posts and attached clusters catch
    // warm light instead of reading as flat silhouettes.
    const trellisLight = new THREE.PointLight(0xffb066, 12, 26, 2);
    trellisLight.position.set(0, 4.4, -1.2);
    scene.add(trellisLight);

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

    // Vivid juice splash FX: glossy pooled droplets + expanding splatter ring.
    const fuseEmberGeo = own(new THREE.SphereGeometry(0.09, 8, 6));
    const fuseEmberMat = own(new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false }));
    const fuseHaloMat = own(
      new THREE.SpriteMaterial({
        map: tex('glow'),
        color: 0xff7a1f,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );

    const JUICE_DROP_CAP = 40;
    const juiceDropGeo = own(new THREE.SphereGeometry(0.085, 8, 6));
    juiceDropGeo.scale(0.78, 1.42, 0.78);
    const juiceDropMat = own(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const juiceDropMesh = new THREE.InstancedMesh(juiceDropGeo, juiceDropMat, JUICE_DROP_CAP);
    juiceDropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    juiceDropMesh.frustumCulled = false;
    juiceDropMesh.renderOrder = 5;
    scene.add(juiceDropMesh);
    const _dropColor = new THREE.Color();
    const _dm = new THREE.Matrix4();
    const _dmPos = new THREE.Vector3();
    const _dmQuat = new THREE.Quaternion();
    const _dmScale = new THREE.Vector3();
    const _dmZero = new THREE.Matrix4().makeScale(0, 0, 0);
    const juiceDrops = [];
    for (let i = 0; i < JUICE_DROP_CAP; i++) {
      juiceDropMesh.setColorAt(i, _dropColor.setHex(0xffffff));
      juiceDropMesh.setMatrixAt(i, _dmZero);
      juiceDrops.push({ idx: i, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0, scale: 1, active: false, wasActive: false });
    }
    if (juiceDropMesh.instanceColor) juiceDropMesh.instanceColor.needsUpdate = true;
    juiceDropMesh.instanceMatrix.needsUpdate = true;
    let juiceDropCursor = 0;

    const splashCanvas = document.createElement('canvas');
    splashCanvas.width = 128;
    splashCanvas.height = 128;
    const splashCtx = splashCanvas.getContext('2d');
    if (splashCtx) {
      const g = splashCtx.createRadialGradient(64, 64, 3, 64, 64, 54);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.68)');
      g.addColorStop(0.72, 'rgba(255,255,255,0.2)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      splashCtx.fillStyle = g;
      splashCtx.beginPath();
      splashCtx.arc(64, 64, 54, 0, Math.PI * 2);
      splashCtx.fill();
      splashCtx.strokeStyle = 'rgba(255,255,255,0.9)';
      splashCtx.lineWidth = 4;
      splashCtx.beginPath();
      splashCtx.arc(64, 64, 40, 0, Math.PI * 2);
      splashCtx.stroke();
      for (let i = 0; i < 12; i++) {
        const a = i * 2.399963 + 0.4;
        const r = 46 + ((i * 7) % 12);
        splashCtx.fillStyle = i % 2 ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.65)';
        splashCtx.beginPath();
        splashCtx.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 5 - (i % 3), 2.6, a, 0, Math.PI * 2);
        splashCtx.fill();
      }
    }
    const splashMap = own(new THREE.CanvasTexture(splashCanvas));
    splashMap.colorSpace = THREE.SRGBColorSpace;
    const juiceSplats = [];
    for (let i = 0; i < 8; i++) {
      const splatMat = own(
        new THREE.SpriteMaterial({
          map: splashMap,
          color: 0xffffff,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.NormalBlending,
          toneMapped: false,
        }),
      );
      const sprite = new THREE.Sprite(splatMat);
      sprite.visible = false;
      sprite.renderOrder = 6;
      scene.add(sprite);
      juiceSplats.push({ sprite, age: 0, life: 0, active: false });
    }
    let juiceSplatCursor = 0;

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
      } else if (def.model === 'bomb') {
        group = createWineObject('bomb');
      } else {
        group = createWineObject(kind);
      }
      group.visible = false;
      scene.add(group);
      const entry = makeEntryFromGroup(kind, group);
      if (kind === 'bomb') {
        let tip = group.userData && group.userData.fuseTipPos;
        let halo = null;
        let ember = null;
        if (!tip) {
          tip = BARREL_FUSE_TIP;
          group.userData.fuseTipPos = tip;
          ember = new THREE.Mesh(fuseEmberGeo, fuseEmberMat);
          ember.position.set(tip.x, tip.y, tip.z);
          group.add(ember);
          halo = new THREE.Sprite(fuseHaloMat);
          halo.position.set(tip.x, tip.y + 0.015, tip.z + 0.04);
          halo.scale.setScalar(0.62);
          group.add(halo);
        } else {
          group.traverse((child) => {
            if (!halo && child.isSprite) halo = child;
          });
          if (!halo) {
            halo = new THREE.Sprite(fuseHaloMat);
            halo.position.set(tip.x, tip.y + 0.015, tip.z + 0.04);
            halo.scale.setScalar(0.62);
            group.add(halo);
          } else {
            own(halo.material);
          }
        }
        entry.fuseTip = tip;
        entry.fuseHalo = halo;
        entry.fuseHaloBase = halo.scale.x;
        entry.fuseEmber = ember;
        entry.fuseSparkTimer = 0;
        entry.fusePhase = 0.6;
      }
      return entry;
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

    let hudScore = null;
    let hudTime = null;
    let hudLives = null;
    let hudCombo = null;
    function syncHud() {
      const timeQ = Math.round(round.remaining * 20) / 20;
      const combo = round.chain >= 2 ? round.chain : 0;
      if (round.score === hudScore && timeQ === hudTime && round.lives === hudLives && combo === hudCombo) return;
      hudScore = round.score;
      hudTime = timeQ;
      hudLives = round.lives;
      hudCombo = combo;
      ctx.ui.setHud({
        score: round.score,
        time: timeQ,
        timeMax: ROUND_DURATION,
        lives: round.lives,
        combo,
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
      const flight = rand(1.06, 1.44);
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

    function spawnJuiceSplash(o) {
      const colors = JUICE_COLORS[o.kind] || JUICE_COLORS['grapes-red'];
      const count = 6 + Math.floor(rand(0, 5));
      for (let i = 0; i < count; i++) {
        const d = juiceDrops[juiceDropCursor];
        juiceDropCursor = (juiceDropCursor + 1) % juiceDrops.length;
        const color = colors[i % colors.length];
        d.active = true;
        d.age = 0;
        d.life = 0.56 + rand(0, 0.14);
        d.scale = rand(0.75, 1.35);
        const ang = rand(0, Math.PI * 2);
        const speed = rand(2.2, 5.2);
        d.vx = Math.cos(ang) * speed;
        d.vy = Math.sin(ang) * speed * 0.78 + rand(0.8, 2.9);
        d.vz = rand(0.15, 2.4);
        d.px = o.x + rand(-0.16, 0.16);
        d.py = o.y + rand(-0.16, 0.16);
        d.pz = o.z + rand(0.05, 0.22);
        juiceDropMesh.setColorAt(d.idx, _dropColor.setHex(color));
        if (juiceDropMesh.instanceColor) juiceDropMesh.instanceColor.needsUpdate = true;
      }
      const s = juiceSplats[juiceSplatCursor];
      juiceSplatCursor = (juiceSplatCursor + 1) % juiceSplats.length;
      s.active = true;
      s.age = 0;
      s.life = 0.45;
      s.sprite.position.set(o.x, o.y, o.z + 0.16);
      s.sprite.material.color.setHex(colors[0]);
      s.sprite.material.rotation = rand(0, Math.PI * 2);
      s.sprite.material.opacity = 0.86;
      s.sprite.scale.set(0.35, 0.35, 1);
      s.sprite.visible = true;
    }

    function updateJuiceFx(dt) {
      let dropsDirty = false;
      for (let i = 0; i < juiceDrops.length; i++) {
        const d = juiceDrops[i];
        if (!d.active) {
          if (d.wasActive) {
            d.wasActive = false;
            juiceDropMesh.setMatrixAt(d.idx, _dmZero);
            dropsDirty = true;
          }
          continue;
        }
        d.wasActive = true;
        dropsDirty = true;
        d.age += dt;
        if (d.age >= d.life) {
          d.active = false;
          d.wasActive = false;
          juiceDropMesh.setMatrixAt(d.idx, _dmZero);
          continue;
        }
        d.vy -= 12.5 * dt;
        d.px += d.vx * dt;
        d.py += d.vy * dt;
        d.pz += d.vz * dt;
        _v0.set(d.vx, d.vy, d.vz);
        if (_v0.lengthSq() > 1e-6) {
          _v0.normalize();
          _dmQuat.setFromUnitVectors(_up, _v0);
        }
        const remain = d.life - d.age;
        const fade = Math.min(1, remain / 0.14);
        _dmPos.set(d.px, d.py, d.pz);
        _dmScale.setScalar(d.scale * (0.72 + 0.28 * fade) * Math.max(fade, 0.05));
        _dm.compose(_dmPos, _dmQuat, _dmScale);
        juiceDropMesh.setMatrixAt(d.idx, _dm);
      }
      if (dropsDirty) juiceDropMesh.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < juiceSplats.length; i++) {
        const s = juiceSplats[i];
        if (!s.active) continue;
        s.age += dt;
        if (s.age >= s.life) {
          s.active = false;
          s.sprite.visible = false;
          s.sprite.material.opacity = 0;
          continue;
        }
        const p = s.age / s.life;
        const grow = 0.35 + 2.15 * (1 - (1 - p) * (1 - p));
        s.sprite.scale.set(grow, grow, 1);
        s.sprite.material.opacity = 0.86 * (1 - p) * (1 - p);
        s.sprite.material.rotation += dt * 0.9;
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
      // Turn each glossy cut face toward the camera with a slight tilt so the
      // wet interior reads right after the cut while the halves spin away.
      const rbx = rand(-0.22, 0.22);
      const rby = Math.PI / 2 + rand(-0.24, 0.24);
      const rbz = rand(-0.2, 0.2);
      const lbx = rand(-0.22, 0.22);
      const lby = -Math.PI / 2 + rand(-0.24, 0.24);
      const lbz = rand(-0.2, 0.2);
      r.rotation.set(rbx, rby, rbz);
      l.rotation.set(lbx, lby, lbz);
      r.scale.setScalar(o.scale);
      l.scale.setScalar(o.scale);

      activeHalves.push({
        kind: o.kind,
        r,
        l,
        s: o.scale,
        bx: rbx,
        by: rby,
        bz: rbz,
        lbx,
        lby,
        lbz,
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
        if (o.fuseTip) {
          const phase = time * 18 + o.fusePhase;
          if (o.fuseHalo) {
            const pulse = 0.82 + 0.28 * Math.sin(phase);
            o.fuseHalo.scale.setScalar(o.fuseHaloBase * pulse);
          }
          if (o.fuseEmber) {
            o.fuseEmber.scale.setScalar(0.85 + 0.25 * Math.sin(phase + 0.8));
          }
          o.fuseSparkTimer -= dt;
          if (o.fuseSparkTimer <= 0) {
            o.fuseSparkTimer += 0.15;
            if (o.fuseSparkTimer < -0.15) o.fuseSparkTimer = 0.15;
            _e.set(o.rx, o.ry, o.rz, 'XYZ');
            _v2.set(o.fuseTip.x, o.fuseTip.y, o.fuseTip.z)
              .multiplyScalar(o.scale)
              .applyEuler(_e);
            _origin.set(o.x + _v2.x, o.y + _v2.y, o.z + _v2.z);
            particles.burst(_origin, FUSE_SPARK_OPTS);
          }
        }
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
        h.l.rotation.set(h.lbx + h.lsx * h.age, h.lby + h.lsy * h.age, h.lbz + h.lsz * h.age);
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
          count: 24,
          colors: JUICE_COLORS.danger,
          speedMin: 2.4,
          speedMax: 7.2,
          lifeMin: 0.35,
          lifeMax: 0.85,
          gravity: -8,
          drag: 1.05,
          spread: 0.26,
          intensity: 1.7,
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
          count: 12,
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
          count: 16,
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
        spawnJuiceSplash(o);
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

      // Ambient light motion runs during intro, play and results; props remain grounded.
      for (let i = 0; i < glowSprites.length; i++) {
        const s = glowSprites[i];
        const pulse = 0.82 + 0.18 * Math.sin(time * 1.7 + s.phase);
        s.sprite.scale.setScalar(s.base * pulse);
      }
      for (let i = 0; i < fireflies.length; i++) {
        const f = fireflies[i];
        f.sprite.position.x = f.bx + Math.sin(time * 0.5 + f.phase) * 0.55;
        f.sprite.position.y = f.by + Math.cos(time * 0.4 + f.phase * 1.3) * 0.45;
        const pulse = 0.8 + 0.25 * Math.sin(time * 2.2 + f.phase);
        f.sprite.scale.setScalar(f.base * pulse);
      }
      for (let i = 0; i < BOKEH_COUNT; i++) {
        const p = i * 3;
        bokehArr[p + 1] += bokehMeta[i * 2] * step;
        bokehArr[p] += Math.sin(time * 0.24 + bokehMeta[i * 2 + 1]) * 0.05 * step;
        if (bokehArr[p + 1] > 5.4) {
          bokehArr[p + 1] = -6.6;
          bokehArr[p] = ((i * 2.399963) % 11) - 5.5;
        }
      }
      bokehAttr.needsUpdate = true;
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
      updateJuiceFx(step);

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
      bokeh.visible = level < 2;
      for (let i = 0; i < fireflies.length; i++) {
        fireflies[i].sprite.visible = level < 3 || i < 2;
      }
      // Trellis lantern halos survive every tier; the far pair drops on minimal.
      for (let i = 0; i < lanterns.length; i++) {
        lanterns[i].sprite.visible = level < 3 || i < 2;
      }
    }

    const world = {
      scene,
      camera,
      bloom: true,
      bloomStrength: 0.84,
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
