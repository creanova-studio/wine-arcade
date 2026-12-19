import * as THREE from 'three';
import { gsap } from 'gsap';
import bank from '../../data/questions.json';
import {
  tex,
  createWineObject,
  createGlowSprite,
  createLantern,
} from '../../objects/models.js';
import { ParticleSystem } from '../../effects/ParticleSystem.js';
import { clamp, rand, mulberry32 } from '../../core/utils.js';
import {
  RUN_SECONDS,
  FEEDBACK_CORRECT,
  FEEDBACK_WRONG,
  createRound,
  buildRunPlan,
  selectAnswer,
  tickRound,
  currentQuestion,
  roundStats,
  streakMultiplier,
  questionTime,
} from './logic.js';
import { QUIZ_CSS, QUIZ_STYLE_ID } from './styles.js';

// Module-level scratch objects: update never allocates.
const _origin = new THREE.Vector3();
const _dustOrigin = new THREE.Vector3();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();

const KEY_MAP = Object.freeze({
  '1': 0,
  '2': 1,
  '3': 2,
  '4': 3,
  a: 0,
  b: 1,
  c: 2,
  d: 3,
});

const ANSWER_LETTERS = ['A', 'B', 'C', 'D'];
const SHOWCASE_Y = 3.68;
const SHOWCASE_FIT = 1.64;
const SHOWCASE_RADIUS_FIT = 0.92;
const SHOWCASE_SURFACE_Y = -1.15;
const SHOWCASE_SEAT_Y = SHOWCASE_SURFACE_Y + 0.012;
const DEFAULT_SHOWCASE_KIND = 'bottle-tinto';

const HUD_SPEC = { timer: 'countdown', lives: 0, combo: true, extra: 'Racha 0', accent: '#E0A458' };

function mk(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

export default {
  hud: HUD_SPEC,

  tutorial: {
    title: 'Demostrá cuánto sabés',
    lines: [
      'Elegí una de las cuatro respuestas antes que se acabe el tiempo.',
      'Respuesta correcta: 100 puntos y bonificación por rapidez.',
      'La racha de aciertos multiplica tu puntuación.',
    ],
    demo: 'quiz',
    accent: '#E0A458',
  },

  async create(ctx) {
    const sceneManager = ctx.sceneManager;
    const initialSettings = ctx.perf?.settings || { particles: 1, shadows: true, shadowSize: 1024 };
    const resources = ctx.resources || null;

    // -----------------------------------------------------------------------
    // DOM overlay (cream paper trivia panel over the 3D scene)
    // -----------------------------------------------------------------------
    const root = document.getElementById('ui-root') || ctx.ui?.root || document.body;

    const styleEl = document.createElement('style');
    styleEl.id = QUIZ_STYLE_ID;
    styleEl.textContent = QUIZ_CSS;
    root.append(styleEl);

    const layer = mk('div', 'wq-layer pe is-hidden');
    const topEl = mk('div', 'wq-top');
    const progressEl = mk('div', 'wq-progress', 'PREGUNTA 1');
    const timerEl = mk('div', 'wq-timer');
    const timerFill = mk('i');
    timerEl.append(timerFill);
    topEl.append(progressEl, timerEl);

    const showcaseSlot = mk('div', 'wq-showcase-slot');

    const cardEl = mk('div', 'wq-card');
    const questionEl = mk('p', 'wq-question', '');
    cardEl.append(questionEl);

    const answersEl = mk('div', 'wq-answers');
    const answerBtns = [];
    const answerTexts = [];
    for (let i = 0; i < 4; i++) {
      const btn = mk('button', 'wq-answer pe');
      btn.type = 'button';
      btn.dataset.index = String(i);
      const badge = mk('span', 'wq-badge', ANSWER_LETTERS[i]);
      const text = mk('span', 'wq-answer-text', '');
      btn.append(badge, text);
      answerBtns.push(btn);
      answerTexts.push(text);
      answersEl.append(btn);
    }

    const feedbackEl = mk('div', 'wq-feedback');
    const verdictRow = mk('div', 'wq-verdict-row');
    const verdictEl = mk('div', 'wq-verdict', '');
    const pointsEl = mk('div', 'wq-points', '');
    verdictRow.append(verdictEl, pointsEl);
    const answerLineEl = mk('div', 'wq-answer-line', '');
    const explanationEl = mk('div', 'wq-explanation', '');
    feedbackEl.append(verdictRow, answerLineEl, explanationEl);

    layer.append(topEl, showcaseSlot, cardEl, answersEl, feedbackEl);
    root.append(layer);

    // -----------------------------------------------------------------------
    // Scene, camera, lights: warm bodega / festival backdrop
    // -----------------------------------------------------------------------
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x16060f);
    scene.fog = new THREE.Fog(0x280b17, 15, 44);

    const camera = new THREE.PerspectiveCamera(
      45,
      (sceneManager?.width || 1080) / Math.max(1, sceneManager?.height || 1920),
      0.1,
      100,
    );
    camera.position.set(0, 0, 15);
    camera.lookAt(0, 0, 0);

    const owned = [];
    const own = (res) => {
      if (!res) return res;
      owned.push(res);
      resources?.add?.(res);
      return res;
    };

    // -----------------------------------------------------------------------
    // Layered feria / bodega backdrop: twilight sky, fairground strip, haze
    // -----------------------------------------------------------------------
    const bgGeo = own(new THREE.PlaneGeometry(50, 50));
    const bgMat = own(
      new THREE.MeshBasicMaterial({
        map: tex('feria'),
        color: 0x7a3a52,
        depthWrite: false,
        fog: true,
      }),
    );
    const backdrop = new THREE.Mesh(bgGeo, bgMat);
    backdrop.position.set(0, -5.5, -10.5);
    backdrop.renderOrder = -12;
    scene.add(backdrop);

    // Mid-layer feria panorama: transparent alpha strip over the far twilight.
    const feriaTex = tex('menuFeria');
    const feriaAspect =
      feriaTex?.image?.width && feriaTex?.image?.height
        ? feriaTex.image.width / feriaTex.image.height
        : 2048 / 768;
    const feriaW = 26;
    const feriaGeo = own(new THREE.PlaneGeometry(feriaW, feriaW / feriaAspect));
    const feriaMat = own(
      new THREE.MeshBasicMaterial({
        map: feriaTex,
        color: 0xd8aab8,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        fog: true,
      }),
    );
    const feriaStrip = new THREE.Mesh(feriaGeo, feriaMat);
    feriaStrip.position.set(0, -2.45, -7.8);
    feriaStrip.renderOrder = -11;
    scene.add(feriaStrip);

    // Warm atmospheric glow sprites layered between backdrop and set.
    function addGlow(color, size, x, y, z, opacity) {
      const sprite = createGlowSprite(color, size);
      sprite.position.set(x, y, z);
      sprite.material.opacity = opacity;
      own(sprite.material);
      scene.add(sprite);
      return sprite;
    }
    const canopyGlow = addGlow(0xff8a4c, 15, 0, 4.8, -8.4, 0.15);
    addGlow(0xffb060, 7, -3.1, 3.3, -5.4, 0.16);
    addGlow(0xffc070, 7, 3.1, 3.3, -5.4, 0.14);
    addGlow(0xff7a45, 14, 0, -3.6, -7.2, 0.1);

    // Dark oak bodega frame: side posts and a lintel framing the HUD.
    const unitBoxGeo = own(new THREE.BoxGeometry(1, 1, 1));
    const frameMat = own(
      new THREE.MeshStandardMaterial({
        map: tex('woodDark'),
        color: 0xb88268,
        roughness: 0.58,
        metalness: 0.1,
      }),
    );
    const goldMat = own(
      new THREE.MeshStandardMaterial({
        color: 0xe6b455,
        roughness: 0.26,
        metalness: 0.86,
        emissive: 0x6a3a0e,
        emissiveIntensity: 0.36,
        envMapIntensity: 1.3,
        side: THREE.DoubleSide,
      }),
    );
    function addBox(mat, sx, sy, sz, x, y, z) {
      const mesh = new THREE.Mesh(unitBoxGeo, mat);
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(x, y, z);
      scene.add(mesh);
      return mesh;
    }
    addBox(frameMat, 0.34, 13.4, 0.36, -3.95, 0.1, -2.9);
    addBox(frameMat, 0.34, 13.4, 0.36, 3.95, 0.1, -2.9);
    addBox(frameMat, 8.6, 0.4, 0.44, 0, 5.55, -2.9);
    addBox(goldMat, 8.0, 0.045, 0.05, 0, 5.33, -2.66);

    // Sagging feria bulb string under the lintel.
    const stringPts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      stringPts.push(
        new THREE.Vector3(-3.45 + 6.9 * t, 5.36 - Math.sin(Math.PI * t) * 0.38, -2.62),
      );
    }
    const wireGeo = own(new THREE.BufferGeometry().setFromPoints(stringPts));
    const wireMat = own(
      new THREE.LineBasicMaterial({ color: 0x1b0810, transparent: true, opacity: 0.85 }),
    );
    scene.add(new THREE.Line(wireGeo, wireMat));

    const bulbCount = 7;
    const bulbGeo = own(new THREE.SphereGeometry(0.055, 10, 8));
    const bulbMat = own(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbCount);
    // Shared winery garland palette: cream / gold / amber cores.
    const bulbTints = [0xfff2d2, 0xffe4b0, 0xffd88a, 0xffcf86, 0xffbe6a].map(
      (hex) => new THREE.Color(hex),
    );
    const socketGeo = own(new THREE.CylinderGeometry(0.046, 0.036, 0.062, 8));
    const socketMat = own(new THREE.MeshBasicMaterial({ color: 0x2a1416, toneMapped: false }));
    const bulbSockets = new THREE.InstancedMesh(socketGeo, socketMat, bulbCount);
    bulbSockets.frustumCulled = false;
    const bulbGlintMat = own(
      new THREE.MeshBasicMaterial({
        map: tex('glow'),
        color: 0xfff4d8,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    const glintIndices = [1, 3, 5];
    const bulbGlints = new THREE.InstancedMesh(
      own(new THREE.PlaneGeometry(0.26, 0.26)),
      bulbGlintMat,
      glintIndices.length,
    );
    bulbGlints.frustumCulled = false;
    bulbGlints.renderOrder = 1;
    const bulbGlows = [];
    const dummy = new THREE.Object3D();
    let glintSlot = 0;
    for (let i = 0; i < bulbCount; i++) {
      const t = (i + 1) / (bulbCount + 1);
      const bx = -3.45 + 6.9 * t;
      const by = 5.32 - Math.sin(Math.PI * t) * 0.38;
      dummy.position.set(bx, by, -2.58);
      dummy.updateMatrix();
      bulbs.setMatrixAt(i, dummy.matrix);
      bulbs.setColorAt(i, bulbTints[(i * 5 + 2) % bulbTints.length]);
      dummy.position.set(bx, by + 0.058, -2.58);
      dummy.updateMatrix();
      bulbSockets.setMatrixAt(i, dummy.matrix);
      if (glintSlot < glintIndices.length && glintIndices[glintSlot] === i) {
        const gs = 0.78 + 0.2 * (glintSlot % 2);
        dummy.position.set(bx + 0.012, by + 0.016, -2.54);
        dummy.scale.set(gs, gs, 1);
        dummy.updateMatrix();
        bulbGlints.setMatrixAt(glintSlot, dummy.matrix);
        dummy.scale.set(1, 1, 1);
        glintSlot += 1;
      }
      const glow = createGlowSprite(i % 2 === 0 ? 0xffd27a : 0xffb45e, 0.72 + (i % 3) * 0.08);
      glow.position.set(bx, by - 0.02, -2.6);
      glow.material.opacity = 0.48;
      own(glow.material);
      scene.add(glow);
      bulbGlows.push(glow);
    }
    bulbs.instanceMatrix.needsUpdate = true;
    if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
    bulbSockets.instanceMatrix.needsUpdate = true;
    bulbGlints.instanceMatrix.needsUpdate = true;
    scene.add(bulbs, bulbSockets, bulbGlints);

    // Paired warm lanterns flanking the showcase window (shared model).
    const lanternHalos = [];
    for (const side of [-1, 1]) {
      const lx = side * 2.62;
      const lantern = createLantern();
      lantern.scale.setScalar(1.2);
      lantern.position.set(lx, 4.58, -2.55);
      scene.add(lantern);
      addBox(frameMat, 0.035, 0.18, 0.035, lx, 5.34, -2.55);
      const halo = createGlowSprite(0xffc06a, 2.0);
      halo.position.set(lx, 4.58, -2.65);
      halo.material.opacity = 0.5;
      own(halo.material);
      scene.add(halo);
      lanternHalos.push(halo);
    }

    // Polished bodega floor with a bordeaux-and-gold runner and warm light pool.
    const floorTex = own(tex('wood').clone());
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(4, 4);
    floorTex.needsUpdate = true;
    const floorGeo = own(new THREE.PlaneGeometry(34, 34));
    const floorMat = own(
      new THREE.MeshStandardMaterial({
        map: floorTex,
        color: 0x946349,
        roughness: 0.44,
        metalness: 0.12,
        envMapIntensity: 1.15,
      }),
    );
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -6.35, -2);
    floor.receiveShadow = true;
    scene.add(floor);

    const runnerMat = own(
      new THREE.MeshStandardMaterial({ color: 0x5a1128, roughness: 0.74, metalness: 0.06 }),
    );
    const runner = new THREE.Mesh(own(new THREE.PlaneGeometry(4.2, 26)), runnerMat);
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(0, -6.33, -2);
    runner.receiveShadow = true;
    scene.add(runner);
    const runnerEdgeGeo = own(new THREE.PlaneGeometry(0.085, 26));
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(runnerEdgeGeo, goldMat);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(side * 2.14, -6.325, -2);
      scene.add(edge);
    }
    const floorGlowMat = own(
      new THREE.MeshBasicMaterial({
        map: tex('glow'),
        color: 0xff9650,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const floorGlow = new THREE.Mesh(own(new THREE.PlaneGeometry(13, 13)), floorGlowMat);
    floorGlow.rotation.x = -Math.PI / 2;
    floorGlow.position.set(0, -6.3, -2.2);
    scene.add(floorGlow);

    // Lighting: warm key, gold + magenta rims and a showcase pool.
    const hemi = new THREE.HemisphereLight(0xffd9b0, 0x210a15, 0.58);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffd6a6, 1.45);
    keyLight.position.set(4.5, 9, 10);
    keyLight.target.position.set(0, 1, 0);
    const initialShadowSize = initialSettings.shadowSize || 1024;
    keyLight.shadow.mapSize.set(initialShadowSize, initialShadowSize);
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 40;
    keyLight.shadow.bias = -0.0006;
    keyLight.shadow.normalBias = 0.02;
    keyLight.castShadow = !!initialSettings.shadows;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const goldRim = new THREE.DirectionalLight(0xd9b165, 0.9);
    goldRim.position.set(-5, 5, -4);
    scene.add(goldRim);

    const magentaRim = new THREE.PointLight(0xb3123f, 11, 32, 2);
    magentaRim.position.set(-2.4, 0.5, -3.2);
    scene.add(magentaRim);

    const warmFill = new THREE.PointLight(0xffc98a, 6.5, 26, 2);
    warmFill.position.set(2.4, 4.6, 3.8);
    scene.add(warmFill);

    const showcaseKey = new THREE.PointLight(0xffcf8a, 12, 15, 2);
    showcaseKey.position.set(0, 5.2, 2.6);
    scene.add(showcaseKey);

    // -----------------------------------------------------------------------
    // Showcase anchor for visual questions (pooled per model kind)
    // -----------------------------------------------------------------------
    const showcaseAnchor = new THREE.Group();
    showcaseAnchor.position.set(0, SHOWCASE_Y, -0.9);
    scene.add(showcaseAnchor);

    const showcaseGlow = createGlowSprite(0xffd88a, 3.0);
    showcaseGlow.position.set(0, 0.05, -0.5);
    showcaseGlow.material.opacity = 0.62;
    own(showcaseGlow.material);
    showcaseGlow.visible = false;
    showcaseAnchor.add(showcaseGlow);

    const plinthPoolGlow = createGlowSprite(0xffb45e, 2.5);
    plinthPoolGlow.position.set(0, -1.05, -0.28);
    plinthPoolGlow.material.opacity = 0.32;
    own(plinthPoolGlow.material);
    plinthPoolGlow.visible = false;
    showcaseAnchor.add(plinthPoolGlow);

    const PLINTH_R = 1.02;
    const plinthFootGeo = own(new THREE.CylinderGeometry(1.04, 1.1, 0.11, 56));
    const plinthFootMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x3a0b1c,
        roughness: 0.42,
        metalness: 0.42,
        envMapIntensity: 1.1,
      }),
    );
    const plinthFoot = new THREE.Mesh(plinthFootGeo, plinthFootMat);
    plinthFoot.position.set(0, -1.515, 0);
    plinthFoot.visible = false;
    showcaseAnchor.add(plinthFoot);

    const plinthBodyGeo = own(new THREE.CylinderGeometry(0.98, 1.04, 0.25, 56));
    const plinthBodyMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x4a1027,
        roughness: 0.34,
        metalness: 0.32,
        envMapIntensity: 1.15,
      }),
    );
    const plinthBody = new THREE.Mesh(plinthBodyGeo, plinthBodyMat);
    plinthBody.position.set(0, -1.335, 0);
    plinthBody.visible = false;
    showcaseAnchor.add(plinthBody);

    const plinthTopGeo = own(new THREE.CylinderGeometry(PLINTH_R, 0.98, 0.07, 56));
    const plinthTopMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x3d0918,
        roughness: 0.3,
        metalness: 0.34,
        envMapIntensity: 1.2,
      }),
    );
    const plinthTop = new THREE.Mesh(plinthTopGeo, plinthTopMat);
    plinthTop.position.set(0, -1.185, 0);
    plinthTop.visible = false;
    showcaseAnchor.add(plinthTop);

    const plinthGoldTop = new THREE.Mesh(
      own(new THREE.RingGeometry(0.86, PLINTH_R - 0.01, 64)),
      goldMat,
    );
    plinthGoldTop.rotation.x = -Math.PI / 2;
    plinthGoldTop.position.set(0, -1.146, 0);
    plinthGoldTop.visible = false;
    showcaseAnchor.add(plinthGoldTop);

    const plinthGoldBand = new THREE.Mesh(
      own(new THREE.TorusGeometry(PLINTH_R - 0.02, 0.028, 12, 64)),
      goldMat,
    );
    plinthGoldBand.rotation.x = Math.PI / 2;
    plinthGoldBand.position.set(0, -1.16, 0);
    plinthGoldBand.visible = false;
    showcaseAnchor.add(plinthGoldBand);

    const plinthGoldBase = new THREE.Mesh(own(new THREE.TorusGeometry(1.08, 0.026, 10, 64)), goldMat);
    plinthGoldBase.rotation.x = Math.PI / 2;
    plinthGoldBase.position.set(0, -1.55, 0);
    plinthGoldBase.visible = false;
    showcaseAnchor.add(plinthGoldBase);

    const pedestalGeo = own(new THREE.RingGeometry(0.84, 1.17, 64));
    const pedestalMat = own(
      new THREE.MeshBasicMaterial({
        color: 0xf6d27c,
        transparent: true,
        opacity: 0.64,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.rotation.x = -Math.PI / 2;
    pedestal.position.set(0, -1.148, 0);
    pedestal.visible = false;
    showcaseAnchor.add(pedestal);

    const showcasePool = new Map();
    let activeShowcase = null;

    function showVisual(kind) {
      if (!kind) {
        hideVisual();
        return;
      }
      let entry = showcasePool.get(kind);
      if (!entry) {
        const group = createWineObject(kind);
        group.updateMatrixWorld(true);
        _box.setFromObject(group);
        _box.getSize(_size);
        const maxDim = Math.max(_size.x, _size.y, _size.z) || 1;
        // Keep the spinning prop footprint inside the plinth rim.
        let maxRadial = 0;
        let hasInstanced = false;
        const vert = new THREE.Vector3();
        group.traverse((child) => {
          if (!child.isMesh || !child.geometry) return;
          if (child.isInstancedMesh) {
            hasInstanced = true;
            return;
          }
          const posAttr = child.geometry.attributes?.position;
          if (!posAttr) return;
          child.updateMatrixWorld(true);
          for (let i = 0; i < posAttr.count; i++) {
            vert.set(posAttr.getX(i), 0, posAttr.getZ(i)).applyMatrix4(child.matrixWorld);
            const r = Math.hypot(vert.x, vert.z);
            if (r > maxRadial) maxRadial = r;
          }
        });
        const maxAbsX = Math.max(Math.abs(_box.min.x), Math.abs(_box.max.x));
        const maxAbsZ = Math.max(Math.abs(_box.min.z), Math.abs(_box.max.z));
        if (hasInstanced || !(maxRadial > 0)) {
          maxRadial = Math.max(maxRadial, Math.hypot(maxAbsX, maxAbsZ));
        }
        const baseScale = Math.min(
          SHOWCASE_FIT / maxDim,
          SHOWCASE_RADIUS_FIT / Math.max(maxRadial, 0.001),
        );
        group.scale.setScalar(baseScale);
        // Seat every pooled prop on the display surface regardless of its pivot.
        group.position.set(0, SHOWCASE_SEAT_Y - _box.min.y * baseScale, 0);
        group.visible = false;
        showcaseAnchor.add(group);
        entry = { group, baseScale };
        showcasePool.set(kind, entry);
      }
      if (activeShowcase && activeShowcase !== entry) activeShowcase.group.visible = false;
      activeShowcase = entry;
      entry.group.visible = true;
      showcaseGlow.visible = true;
      plinthPoolGlow.visible = true;
      plinthFoot.visible = true;
      plinthBody.visible = true;
      plinthTop.visible = true;
      plinthGoldTop.visible = true;
      plinthGoldBand.visible = true;
      plinthGoldBase.visible = true;
      pedestal.visible = true;
      layer.classList.add('wq-has-visual');
    }

    function hideVisual() {
      if (activeShowcase) activeShowcase.group.visible = false;
      activeShowcase = null;
      showcaseGlow.visible = false;
      plinthPoolGlow.visible = false;
      plinthFoot.visible = false;
      plinthBody.visible = false;
      plinthTop.visible = false;
      plinthGoldTop.visible = false;
      plinthGoldBand.visible = false;
      plinthGoldBase.visible = false;
      pedestal.visible = false;
      layer.classList.remove('wq-has-visual');
    }

    // -----------------------------------------------------------------------
    // Effects: one ParticleSystem for feedback bursts + ambient golden dust
    // -----------------------------------------------------------------------
    const particles = new ParticleSystem({
      max: 420,
      size: 0.42,
      resources,
      qualityScale: initialSettings.particles ?? 1,
      texture: null,
    });
    scene.add(particles.points);

    function emitDust() {
      _dustOrigin.set(rand(-4.2, 4.2), rand(-4.6, 3.8), rand(-4.8, -1.2));
      particles.burst(_dustOrigin, {
        count: 2,
        colors: [0xffd88a, 0xf6ebd5, 0xd6b77a],
        speedMin: 0.04,
        speedMax: 0.28,
        lifeMin: 1.6,
        lifeMax: 3.4,
        gravity: 0.04,
        drag: 0.06,
        spread: 0.35,
        intensity: 0.5,
        upward: 0.7,
      });
    }

    function effectOrigin() {
      if (activeShowcase && activeShowcase.group.visible) {
        _origin.set(showcaseAnchor.position.x, showcaseAnchor.position.y, showcaseAnchor.position.z + 0.4);
      } else {
        _origin.set(0, SHOWCASE_Y, -0.5);
      }
      return _origin;
    }

    // -----------------------------------------------------------------------
    // Game state
    // -----------------------------------------------------------------------
    let round = null;
    let running = false;
    let finished = false;
    let inputLocked = false;
    let appliedFeedbackIndex = -1;
    let time = 0;
    let ambientTimer = 0;
    let lastBarPct = -1;
    let lastUrgent = false;
    const hudValues = { score: 0, time: 0, timeMax: RUN_SECONDS, combo: 0, extra: 'Racha 0' };
    let hudStreak = -1;

    function disableAnswers() {
      for (let i = 0; i < 4; i++) {
        answerBtns[i].disabled = true;
        answerBtns[i].classList.remove('pe');
      }
    }

    function enableAnswers() {
      for (let i = 0; i < 4; i++) {
        answerBtns[i].disabled = false;
        answerBtns[i].classList.add('pe');
      }
    }

    function updateBar(force = false) {
      if (!round) return;
      const q = currentQuestion(round, bank);
      let pct = 0;
      let urgent = false;
      if (round.phase === 'feedback') {
        const maxF = round.feedback?.correct ? FEEDBACK_CORRECT : FEEDBACK_WRONG;
        pct = clamp(round.feedbackLeft / maxF, 0, 1);
      } else if (round.phase === 'question') {
        const total = q ? questionTime(q.difficulty) : 1;
        pct = clamp(round.questionLeft / total, 0, 1);
        urgent = round.questionLeft <= 3;
      }
      if (!force && Math.abs(pct - lastBarPct) <= 0.005 && urgent === lastUrgent) return;
      lastBarPct = pct;
      lastUrgent = urgent;
      timerFill.style.transform = `scaleX(${pct.toFixed(4)})`;
      timerFill.classList.toggle('urgent', urgent);
    }

    function syncHud() {
      if (!round) return;
      const mult = streakMultiplier(round.streak);
      const combo = mult >= 2 ? mult : 0;
      if (round.streak !== hudStreak) {
        hudStreak = round.streak;
        hudValues.extra = `Racha ${round.streak}`;
      }
      hudValues.score = round.score;
      hudValues.time = round.runLeft;
      hudValues.combo = combo;
      ctx.ui.setHud(hudValues);
    }

    function renderQuestion(q) {
      if (!q) return;
      const n = round.index + 1;
      const nivel = q.difficulty === 1 ? 'fácil' : q.difficulty === 3 ? 'difícil' : 'medio';
      progressEl.textContent = `PREGUNTA ${n} · ${q.category || 'Vino'} · Nivel ${nivel}`;
      questionEl.textContent = q.question || '';
      const options = Array.isArray(q.options) ? q.options : [];
      for (let i = 0; i < 4; i++) {
        answerTexts[i].textContent = options[i] !== undefined ? String(options[i]) : '';
        answerBtns[i].classList.remove('is-correct', 'is-wrong', 'is-dim');
      }
      enableAnswers();
      feedbackEl.classList.remove('is-visible', 'is-correct', 'is-wrong');
      verdictEl.textContent = '';
      pointsEl.textContent = '';
      answerLineEl.textContent = '';
      explanationEl.textContent = '';
      cardEl.classList.remove('wq-shake');
      inputLocked = false;
      showVisual(q.visual || DEFAULT_SHOWCASE_KIND);
      updateBar(true);
    }

    function applyFeedback(res, q) {
      if (!res || !q) return;
      appliedFeedbackIndex = round.index;
      inputLocked = true;
      disableAnswers();
      for (let i = 0; i < 4; i++) {
        const btn = answerBtns[i];
        btn.classList.remove('is-correct', 'is-wrong', 'is-dim');
        if (i === res.answer) btn.classList.add('is-correct');
        else if (i === res.chosen) btn.classList.add('is-wrong');
        else btn.classList.add('is-dim');
      }
      const isTimeout = !res.correct && res.chosen === null;
      verdictEl.textContent = res.correct
        ? '¡Correcto!'
        : isTimeout
          ? '¡Se acabó el tiempo!'
          : '¡Incorrecto!';
      pointsEl.textContent = `+${res.points || 0}`;
      const options = Array.isArray(q.options) ? q.options : [];
      answerLineEl.textContent = `Respuesta correcta: ${options[res.answer] ?? ''}`;
      explanationEl.textContent = res.explanation || q.explanation || '';
      feedbackEl.classList.toggle('is-correct', res.correct);
      feedbackEl.classList.toggle('is-wrong', !res.correct);
      feedbackEl.classList.add('is-visible');

      if (res.correct) {
        ctx.score.add(res.points);
        ctx.audio?.sfx('correct');
        particles.burst(effectOrigin(), {
          count: 34,
          colors: [0xffe4a0, 0xd6ad62, 0xf6ebd5, 0x90143b],
          speedMin: 2.4,
          speedMax: 6.4,
          lifeMin: 0.35,
          lifeMax: 0.85,
          gravity: -4.5,
          drag: 0.9,
          spread: 0.25,
          intensity: 1.8,
          upward: 0.45,
          swirl: 0.8,
        });
        gsap.killTweensOf(showcaseAnchor.scale);
        gsap.fromTo(
          showcaseAnchor.scale,
          { x: 1.04, y: 1.04, z: 1.04 },
          { x: 1, y: 1, z: 1, duration: 0.45, ease: 'back.out(2.2)' },
        );
        ctx.ui.banner(`¡CORRECTO! +${res.points}`, { kind: 'gold' });
        const streak = round.streak;
        if (streak >= 2 && streak % 2 === 0) {
          ctx.ui.banner(`¡RACHA x${streak}!`, { kind: 'combo' });
          ctx.audio?.sfx('combo', { volume: 0.85 });
        }
      } else {
        ctx.ui.flash('#90143B', 0.22);
        particles.burst(effectOrigin(), {
          count: 26,
          colors: [0x90143b, 0x4a1027, 0x260d1a, 0x6a0f2c],
          speedMin: 2.0,
          speedMax: 5.4,
          lifeMin: 0.35,
          lifeMax: 0.8,
          gravity: -7,
          drag: 1.0,
          spread: 0.25,
          intensity: 1.2,
          upward: 0.2,
        });
        ctx.audio?.sfx('incorrect');
        cardEl.classList.remove('wq-shake');
        void cardEl.offsetWidth;
        cardEl.classList.add('wq-shake');
        ctx.after(0.42, () => {
          cardEl.classList.remove('wq-shake');
        });
      }
      updateBar(true);
      syncHud();
    }

    function answerWith(index) {
      if (!running || finished || !round || round.phase !== 'question' || inputLocked) return;
      ctx.audio?.sfx('button');
      inputLocked = true;
      disableAnswers();
      const q = currentQuestion(round, bank);
      const res = selectAnswer(round, bank, index, false);
      if (res) applyFeedback(res, q);
    }

    for (let i = 0; i < 4; i++) {
      answerBtns[i].addEventListener('click', () => answerWith(i));
    }

    function onKey(e) {
      if (!running || finished || !round || round.phase !== 'question') return;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = String(e.key || '').toLowerCase();
      const index = KEY_MAP[key];
      if (index === undefined) return;
      if (typeof e.preventDefault === 'function') e.preventDefault();
      answerWith(index);
    }
    if (typeof window !== 'undefined') window.addEventListener('keydown', onKey);

    function endRun() {
      if (finished) return;
      finished = true;
      running = false;
      inputLocked = true;
      disableAnswers();
      layer.classList.add('is-hidden');
      const stats = roundStats(round);
      ctx.finishRun({
        score: ctx.score.current,
        duration: RUN_SECONDS,
        rows: [
          ['Aciertos', stats.correct],
          ['Respuestas', stats.answered],
          ['Mejor racha', stats.bestStreak],
          ['Precisión', `${stats.accuracy}%`],
        ],
        stats,
      });
    }

    // -----------------------------------------------------------------------
    // World update
    // -----------------------------------------------------------------------
    function update(dt) {
      const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
      time += step;

      // Ambient motion runs during intro, play and results.
      if (activeShowcase) {
        activeShowcase.group.rotation.y += step * 0.6;
      }
      if (showcaseGlow.visible) {
        const pulse = 0.9 + 0.1 * Math.sin(time * 2.4);
        showcaseGlow.scale.setScalar(3.0 * pulse);
        plinthPoolGlow.scale.setScalar(2.5 * (0.94 + 0.06 * Math.sin(time * 1.8)));
        pedestalMat.opacity = 0.5 + 0.14 * Math.sin(time * 2.0);
      }
      canopyGlow.material.opacity = 0.15 + 0.025 * Math.sin(time * 1.1);
      for (let i = 0; i < bulbGlows.length; i++) {
        bulbGlows[i].material.opacity = 0.48 + 0.08 * Math.sin(time * 1.7 + i * 1.3);
      }
      bulbGlintMat.opacity = 0.62 + 0.2 * Math.sin(time * 2.1 + 0.7);
      for (let i = 0; i < lanternHalos.length; i++) {
        lanternHalos[i].material.opacity = 0.5 + 0.08 * Math.sin(time * 2.1 + i * 1.6);
      }
      ambientTimer -= step;
      if (ambientTimer <= 0) {
        ambientTimer = 0.16;
        emitDust();
      }
      particles.update(step);

      if (!running || finished || !round) return;

      const beforePhase = round.phase;
      const beforeIndex = round.index;
      const qBefore = currentQuestion(round, bank);
      const ended = tickRound(round, bank, step);

      if (!ended && round.phase === 'feedback' && beforePhase === 'question') {
        if (appliedFeedbackIndex !== round.index && round.feedback) {
          applyFeedback(round.feedback, qBefore);
        }
      }
      if (ended) {
        syncHud();
        updateBar(true);
        endRun();
        return;
      }
      if (round.phase === 'question' && (round.index !== beforeIndex || beforePhase !== 'question')) {
        renderQuestion(currentQuestion(round, bank));
      }
      syncHud();
      updateBar();
    }

    function onResize() {}

    function onQuality(level, settings) {
      const s = settings || ctx.perf?.settings || initialSettings;
      keyLight.castShadow = !!s.shadows;
      const size = s.shadowSize || 512;
      if (keyLight.shadow.mapSize.x !== size) {
        keyLight.shadow.mapSize.set(size, size);
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose();
          keyLight.shadow.map = null;
        }
      }
      particles.qualityScale = s.particles ?? 1;
    }

    const world = {
      scene,
      camera,
      bloom: true,
      bloomStrength: 0.74,
      environmentIntensity: 0.4,
      update,
      onResize,
      onQuality,
    };

    ctx.setWorld(world);
    onQuality(ctx.perf?.level ?? 0, initialSettings);

    function start() {
      finished = false;
      running = true;
      inputLocked = false;
      appliedFeedbackIndex = -1;
      lastBarPct = -1;
      lastUrgent = false;
      particles.clear();
      const rng = mulberry32((Math.random() * 0xffffffff) >>> 0);
      const plan = buildRunPlan(bank, rng, 40);
      round = createRound(plan, bank);
      layer.classList.remove('is-hidden');
      if (round.finished) {
        endRun();
        return;
      }
      renderQuestion(currentQuestion(round, bank));
      syncHud();
      updateBar(true);
    }

    function onRunEnd() {
      running = false;
      finished = true;
      inputLocked = true;
      disableAnswers();
      layer.classList.add('is-hidden');
    }

    function dispose() {
      running = false;
      finished = true;
      if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey);
      gsap.killTweensOf(showcaseAnchor.scale);
      gsap.killTweensOf(cardEl);
      layer.remove();
      if (styleEl.parentNode) styleEl.remove();
      scene.clear();
      particles.dispose();
      showcasePool.clear();
      activeShowcase = null;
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
      onKey,
      onDown() {},
      onMove() {},
      onUp() {},
      onCancel() {},
      onHover() {},
      onBack() {},
      resume() {},
      dispose,
    };
  },
};
