import * as THREE from 'three';
import { gsap } from 'gsap';
import { createWineObject, createGlowSprite, tex } from '../../objects/models.js';
import { ParticleSystem } from '../../effects/ParticleSystem.js';
import { clamp, mulberry32 } from '../../core/utils.js';
import {
  LEVELS,
  MISMATCH_DELAY,
  MISMATCH_PENALTY,
  FLIP_SPEED,
  GRID_INSETS,
  createDeck,
  gridLayout,
  pairPoints,
  finalBonus,
  hudStatus,
  flipTransform,
} from './logic.js';

// ---------------------------------------------------------------------------
// Scene constants
// ---------------------------------------------------------------------------
const CARD_Z = 0;
const CARD_THICKNESS = 0.12;
const CARD_OBJECT_DEPTH = 0.16;
const CARD_OBJECT_SCALE = 0.66;
const HIT_TOLERANCE = 0.12;
const BACKDROP_Z = -5;
const FAR_BACKDROP_Z = -7.8;
const DUSK_Z = -3.4;
const TABLE_Z = -1.1;
const BULB_Z = -2.4;
const BULBS = 32;
const WIRE_SEGMENTS = 20;
const DUST_COUNT = 48;
const BOKEH_COUNT = 12;
const TABLE_PLANK_COUNT = 6;
const MATCH_BURST = 22;
const PARTICLE_COLORS = [0xf2d28e, 0xf7efe1, 0x90143b];
const CELEBRATION_COLORS = [0xf2d28e, 0xf7efe1, 0xd6ad62, 0xa8325a, 0x90143b];
// Shared warm garland palette: cream, gold and amber bulbs.
const BULB_TINTS = [0xfff2d2, 0xffe4b0, 0xf2b45e, 0xffe9b8].map((hex) => new THREE.Color(hex));
const PICK_HINT = 'Elegí un nivel';

// Scratch objects (never allocate inside update).
const _point = new THREE.Vector3();
const _burstOrigin = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _pose = { rotY: 0, lift: 0, scale: 1 };

const STYLES = `
.sc-layer {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: calc(48 * var(--u, 1px));
  z-index: 40;
  pointer-events: auto;
  font-family: "Segoe UI", system-ui, sans-serif;
  color: #f6ebd5;
  box-sizing: border-box;
}
.sc-layer.pe { pointer-events: auto; }
.sc-levels {
  width: min(92vw, calc(880 * var(--u, 1px)));
  display: flex;
  flex-direction: column;
  gap: calc(22 * var(--u, 1px));
  padding: calc(46 * var(--u, 1px)) calc(40 * var(--u, 1px)) calc(48 * var(--u, 1px));
  background: rgba(16, 10, 16, 0.82);
  border: calc(1 * var(--u, 1px)) solid rgba(214, 173, 98, 0.45);
  border-radius: calc(40 * var(--u, 1px));
  backdrop-filter: blur(calc(10 * var(--u, 1px)));
  box-shadow: 0 calc(28 * var(--u, 1px)) calc(80 * var(--u, 1px)) rgba(0, 0, 0, 0.55);
  text-align: center;
}
.sc-kicker {
  font-size: calc(28 * var(--u, 1px));
  font-weight: 700;
  letter-spacing: 0.24em;
  color: #d6ad62;
  text-transform: uppercase;
}
.sc-title {
  font-family: Georgia, "Times New Roman", serif;
  font-size: calc(66 * var(--u, 1px));
  line-height: 1.05;
  color: #f7efe1;
  letter-spacing: 0.02em;
}
.sc-sub {
  font-size: calc(34 * var(--u, 1px));
  color: rgba(246, 235, 213, 0.84);
}
.sc-level-btn {
  min-height: calc(150 * var(--u, 1px));
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: calc(6 * var(--u, 1px));
  padding: calc(18 * var(--u, 1px)) calc(26 * var(--u, 1px));
  border-radius: calc(28 * var(--u, 1px));
  border: calc(2 * var(--u, 1px)) solid rgba(214, 173, 98, 0.55);
  background: linear-gradient(180deg, #a8325a, #781f3a 58%, #5e0e27);
  color: #f7efe1;
  font-family: Georgia, "Times New Roman", serif;
  cursor: pointer;
  pointer-events: auto;
  box-shadow: 0 calc(10 * var(--u, 1px)) calc(26 * var(--u, 1px)) rgba(0, 0, 0, 0.42);
  transition: transform 0.12s ease, filter 0.12s ease;
  -webkit-tap-highlight-color: transparent;
}
.sc-level-btn.btn-ghost {
  background: linear-gradient(180deg, rgba(144, 20, 59, 0.72), rgba(38, 13, 26, 0.92));
  border-color: rgba(214, 173, 98, 0.4);
}
.sc-level-btn:active {
  transform: scale(0.97);
  filter: brightness(1.1);
}
.sc-level-name {
  font-size: calc(52 * var(--u, 1px));
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.1;
}
.sc-level-meta {
  font-family: "Segoe UI", system-ui, sans-serif;
  font-size: calc(30 * var(--u, 1px));
  color: #f2d28e;
}
`;

/** Small deterministic gradient canvas texture (tracked and disposed by the scene). */
function gradientTexture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g2d = canvas.getContext('2d');
  if (g2d) paint(g2d, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export default {
  hud: { timer: 'countup', lives: 0, combo: false, extra: PICK_HINT, accent: '#B06A8E' },

  async create(ctx) {
    const perf = ctx.perf || {};
    const perfSettings = perf.settings || { shadows: true, particles: 1, shadowSize: 1024 };

    const aspect = ctx.sceneManager?.aspect || 9 / 16;
    const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 100);
    camera.position.set(0, 0, 15);

    const scene = new THREE.Scene();

    // ---- Per-session resource bookkeeping -------------------------------
    const owned = [];
    const track = (...items) => {
      for (const item of items) {
        if (!item) continue;
        owned.push(item);
        ctx.resources?.add?.(item);
      }
    };
    const resourceSink = { add: (...items) => track(...items) };

    // ---- Lights: warm festival booth, magenta + gold ---------------------
    const hemi = new THREE.HemisphereLight(0xffd8b4, 0x1c050e, 0.45);
    const ambient = new THREE.AmbientLight(0xffd0b8, 0.16);
    const magentaLight = new THREE.PointLight(0xb3123f, 52, 30, 2);
    magentaLight.position.set(-4.4, 3.6, 6.5);
    const goldLight = new THREE.PointLight(0xffc45c, 62, 30, 2);
    goldLight.position.set(4.4, -2.4, 7);
    const keyLight = new THREE.DirectionalLight(0xfff2e0, 0.98);
    keyLight.position.set(2.6, 5.8, 9);
    keyLight.target.position.set(0, 0, 0);
    const shadowsOn = !!perfSettings.shadows;
    keyLight.castShadow = shadowsOn;
    const initialShadowSize = perfSettings.shadowSize || 1024;
    keyLight.shadow.mapSize.set(initialShadowSize, initialShadowSize);
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 8;
    keyLight.shadow.camera.bottom = -8;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 30;
    keyLight.shadow.bias = -0.002;
    scene.add(hemi, ambient, magentaLight, goldLight, keyLight, keyLight.target);

    // ---- Backdrop: layered dusk feria behind the vineyard mural ----------
    const backdropGeo = new THREE.PlaneGeometry(1, 1);
    const backdropMat = new THREE.MeshBasicMaterial({
      map: tex('vineyard'),
      color: 0x9b8277,
      depthWrite: false,
      toneMapped: true,
    });
    const farBackdropMat = new THREE.MeshBasicMaterial({
      map: tex('feria'),
      color: 0x7b5856,
      depthWrite: false,
      toneMapped: true,
    });
    track(backdropGeo, backdropMat, farBackdropMat);
    const backdrop = new THREE.Mesh(backdropGeo, backdropMat);
    backdrop.position.z = BACKDROP_Z;
    backdrop.renderOrder = -10;
    const farBackdrop = new THREE.Mesh(backdropGeo, farBackdropMat);
    farBackdrop.position.z = FAR_BACKDROP_Z;
    farBackdrop.renderOrder = -12;
    scene.add(farBackdrop, backdrop);

    // Warm dusk haze band rising off the table edge, behind the bulbs.
    const duskTex = gradientTexture(64, 256, (g2d, w, h) => {
      const grad = g2d.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(58,18,44,0)');
      grad.addColorStop(0.42, 'rgba(134,44,72,0.26)');
      grad.addColorStop(0.74, 'rgba(198,104,66,0.46)');
      grad.addColorStop(1, 'rgba(244,168,92,0.56)');
      g2d.fillStyle = grad;
      g2d.fillRect(0, 0, w, h);
    });
    const duskGeo = new THREE.PlaneGeometry(1, 1);
    const duskMat = new THREE.MeshBasicMaterial({
      map: duskTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    track(duskGeo, duskMat, duskTex);
    const duskBand = new THREE.Mesh(duskGeo, duskMat);
    duskBand.position.z = DUSK_Z;
    duskBand.renderOrder = -8;
    scene.add(duskBand);

    // Atmospheric haze only touches the far backdrop planes (cards sit closer).
    scene.fog = new THREE.Fog(0x3a1820, 18, 46);

    // ---- Lit wood table plane behind the card grid -----------------------
    const tableGeo = new THREE.PlaneGeometry(1, 1);
    const tableUv = tableGeo.attributes.uv;
    for (let i = 0; i < tableUv.count; i++) {
      tableUv.setXY(i, tableUv.getX(i) * 2.3, tableUv.getY(i) * 3.5);
    }
    tableUv.needsUpdate = true;
    const tableMat = new THREE.MeshStandardMaterial({
      map: tex('woodDark'),
      color: 0xc89b76,
      roughness: 0.68,
      metalness: 0.04,
    });
    track(tableGeo, tableMat);
    const table = new THREE.Mesh(tableGeo, tableMat);
    table.position.z = TABLE_Z;
    table.receiveShadow = shadowsOn;
    scene.add(table);

    // ---- Tasting-table brass inlay and dark timber edging ----------------
    const tableDress = new THREE.Group();
    const dressGeo = new THREE.BoxGeometry(1, 1, 1);
    const dressWoodMat = new THREE.MeshStandardMaterial({
      color: 0x351722,
      roughness: 0.48,
      metalness: 0.12,
    });
    const dressGoldMat = new THREE.MeshStandardMaterial({
      color: 0xbd8f4c,
      emissive: 0x2c1809,
      emissiveIntensity: 0.42,
      roughness: 0.36,
      metalness: 0.64,
    });
    const plankMat = new THREE.MeshStandardMaterial({
      color: 0x1e0b12,
      roughness: 0.84,
      metalness: 0.04,
    });
    const dressStudGeo = new THREE.SphereGeometry(0.5, 10, 8);
    track(dressGeo, dressWoodMat, dressGoldMat, plankMat, dressStudGeo);
    const tableRails = new THREE.InstancedMesh(dressGeo, dressWoodMat, 4);
    const tableInlays = new THREE.InstancedMesh(dressGeo, dressGoldMat, 8);
    const tableStuds = new THREE.InstancedMesh(dressStudGeo, dressGoldMat, 4);
    const tablePlanks = new THREE.InstancedMesh(dressGeo, plankMat, TABLE_PLANK_COUNT);
    tableRails.frustumCulled = false;
    tableInlays.frustumCulled = false;
    tableStuds.frustumCulled = false;
    tablePlanks.frustumCulled = false;
    tableDress.add(tableRails, tableInlays, tableStuds, tablePlanks);
    scene.add(tableDress);

    // Warm lamp wash under the string lights, spilling onto the top rail.
    const lampTex = gradientTexture(128, 128, (g2d, w, h) => {
      const grad = g2d.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
      grad.addColorStop(0, 'rgba(255,214,150,0.85)');
      grad.addColorStop(0.45, 'rgba(236,158,92,0.4)');
      grad.addColorStop(1, 'rgba(180,80,60,0)');
      g2d.fillStyle = grad;
      g2d.fillRect(0, 0, w, h);
    });
    const lampGeo = new THREE.PlaneGeometry(1, 1);
    const lampMat = new THREE.MeshBasicMaterial({
      map: lampTex,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    track(lampGeo, lampMat, lampTex);
    const tableLamp = new THREE.Mesh(lampGeo, lampMat);
    tableLamp.position.z = TABLE_Z + 0.75;
    tableLamp.renderOrder = -1;
    scene.add(tableLamp);

    // Soft dark scrim behind the grid so card faces stay clearly legible.
    const scrimTex = gradientTexture(128, 128, (g2d, w, h) => {
      const grad = g2d.createRadialGradient(w / 2, h / 2, w * 0.05, w / 2, h / 2, w * 0.5);
      grad.addColorStop(0, 'rgba(12,6,14,0.72)');
      grad.addColorStop(0.62, 'rgba(12,6,14,0.58)');
      grad.addColorStop(1, 'rgba(12,6,14,0)');
      g2d.fillStyle = grad;
      g2d.fillRect(0, 0, w, h);
    });
    const scrimGeo = new THREE.PlaneGeometry(1, 1);
    const scrimMat = new THREE.MeshBasicMaterial({
      map: scrimTex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    track(scrimGeo, scrimMat, scrimTex);
    const gridScrim = new THREE.Mesh(scrimGeo, scrimMat);
    gridScrim.position.z = TABLE_Z + 0.56;
    gridScrim.renderOrder = -2;
    scene.add(gridScrim);

    // ---- String lights along two sagging rows near the top --------------
    // Dark socket caps under each bulb and varied cream/gold/amber tints keep
    // the festoon detailed without extra draw calls or per-frame allocations.
    const bulbGeo = new THREE.SphereGeometry(0.075, 8, 6);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffc873,
      emissiveIntensity: 1.0,
      roughness: 0.6,
      metalness: 0,
      toneMapped: true,
    });
    const socketGeo = new THREE.CylinderGeometry(0.052, 0.036, 0.072, 8);
    const socketMat = new THREE.MeshBasicMaterial({ color: 0x2a1518, toneMapped: true });
    const haloPositions = new Float32Array(BULBS * 3);
    const bulbHaloGeo = new THREE.BufferGeometry();
    bulbHaloGeo.setAttribute('position', new THREE.BufferAttribute(haloPositions, 3));
    const bulbHaloMat = new THREE.PointsMaterial({
      size: 0.82,
      map: tex('glow'),
      color: 0xffd58f,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
      fog: false,
    });
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(WIRE_SEGMENTS * 4 * 3), 3),
    );
    const wireMat = new THREE.LineBasicMaterial({ color: 0x35161c, transparent: true, opacity: 0.72 });
    track(bulbGeo, bulbMat, socketGeo, socketMat, bulbHaloGeo, bulbHaloMat, wireGeo, wireMat);
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, BULBS);
    bulbs.frustumCulled = false;
    const sockets = new THREE.InstancedMesh(socketGeo, socketMat, BULBS);
    sockets.frustumCulled = false;
    const bulbHalos = new THREE.Points(bulbHaloGeo, bulbHaloMat);
    bulbHalos.frustumCulled = false;
    const wireLines = new THREE.LineSegments(wireGeo, wireMat);
    wireLines.frustumCulled = false;
    scene.add(bulbs, sockets, bulbHalos, wireLines);

    // ---- Floating dust motes and out-of-focus bokeh ---------------------
    const dustCount = DUST_COUNT;
    const dustPositions = new Float32Array(dustCount * 3);
    const dustBase = new Float32Array(dustCount * 3);
    const dustPhase = new Float32Array(dustCount);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 0.13,
      map: tex('glow'),
      color: 0xffe0b0,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
    });
    track(dustGeo, dustMat);
    const dust = new THREE.Points(dustGeo, dustMat);
    dust.frustumCulled = false;
    scene.add(dust);
    for (let i = 0; i < dustCount; i++) dustPhase[i] = i * 1.37;

    const bokehCount = BOKEH_COUNT;
    const bokehPositions = new Float32Array(bokehCount * 3);
    const bokehBase = new Float32Array(bokehCount * 3);
    const bokehPhase = new Float32Array(bokehCount);
    const bokehGeo = new THREE.BufferGeometry();
    bokehGeo.setAttribute('position', new THREE.BufferAttribute(bokehPositions, 3));
    const bokehMat = new THREE.PointsMaterial({
      size: 1.15,
      map: tex('glow'),
      color: 0xffc17a,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
      fog: false,
    });
    track(bokehGeo, bokehMat);
    const bokeh = new THREE.Points(bokehGeo, bokehMat);
    bokeh.frustumCulled = false;
    scene.add(bokeh);
    for (let i = 0; i < bokehCount; i++) bokehPhase[i] = i * 2.11;

    // ---- Screen vignette focuses the grid and deepens the corners --------
    const vignetteTex = gradientTexture(128, 128, (g2d, w, h) => {
      const grad = g2d.createRadialGradient(w / 2, h / 2, w * 0.26, w / 2, h / 2, w * 0.72);
      grad.addColorStop(0, 'rgba(14,7,16,0)');
      grad.addColorStop(0.66, 'rgba(14,7,16,0.16)');
      grad.addColorStop(1, 'rgba(14,7,16,0.72)');
      g2d.fillStyle = grad;
      g2d.fillRect(0, 0, w, h);
    });
    const vignetteGeo = new THREE.PlaneGeometry(1, 1);
    const vignetteMat = new THREE.MeshBasicMaterial({
      map: vignetteTex,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      fog: false,
    });
    track(vignetteGeo, vignetteMat, vignetteTex);
    const vignette = new THREE.Mesh(vignetteGeo, vignetteMat);
    vignette.position.z = 6;
    vignette.renderOrder = 20;
    scene.add(vignette);

    // ---- Particles -------------------------------------------------------
    const particles = new ParticleSystem({
      max: 320,
      size: 0.4,
      resources: resourceSink,
      qualityScale: perfSettings.particles ?? 1,
    });
    scene.add(particles.points);

    // ---- Shared card assets (created once per game) ---------------------
    // Sharpen mip sampling at oblique card angles while staying within the
    // renderer's supported anisotropy limit; mipmaps remain enabled.
    const cardBackTex = tex('cardBack');
    const cardFaceTex = tex('cardFace');
    const maxAniso = ctx.renderer?.capabilities?.getMaxAnisotropy?.();
    const cardAnisotropy = Number.isFinite(maxAniso) && maxAniso > 0 ? Math.min(maxAniso, 16) : 8;
    for (const map of [cardBackTex, cardFaceTex]) {
      if (!map) continue;
      map.anisotropy = cardAnisotropy;
      map.needsUpdate = true;
    }
    const cardGeo = new THREE.BoxGeometry(1, 1, CARD_THICKNESS);
    // Matte, non-metallic stock with minimal environment response: no white
    // sheen across the artwork, keeping the printed face crisp and even.
    const backMat = new THREE.MeshStandardMaterial({
      map: cardBackTex,
      roughness: 0.98,
      metalness: 0,
      envMapIntensity: 0.05,
      toneMapped: true,
    });
    const frontMat = new THREE.MeshStandardMaterial({
      map: cardFaceTex,
      roughness: 0.96,
      metalness: 0,
      envMapIntensity: 0.04,
      toneMapped: true,
    });
    const cardMaterials = [backMat, backMat, backMat, backMat, frontMat, backMat];
    track(cardGeo, backMat, frontMat);

    // ---- Game state ------------------------------------------------------
    const rng = mulberry32((Math.random() * 0xffffffff) >>> 0);
    let phase = 'pick'; // 'pick' | 'playing' | 'done'
    let levelIndex = -1;
    let level = null;
    let layout = null;
    let cardSize = 1;
    let cards = [];
    let firstCard = null;
    let secondCard = null;
    let hoverCard = null;
    let resolving = false;
    let mismatchTimer = 0;
    let moves = 0;
    let errors = 0;
    let pairsFound = 0;
    let runTime = 0;
    let ended = false;
    let disposed = false;
    let finished = false;
    const frameHud = { score: 0, time: 0 };

    // ---- DOM picker ------------------------------------------------------
    let styleEl = null;
    let picker = null;
    let pickerPanel = null;

    function removePicker() {
      if (pickerPanel) gsap.killTweensOf(pickerPanel);
      if (picker) {
        picker.remove();
        picker = null;
      }
      pickerPanel = null;
    }

    function makeSpan(className, text) {
      const node = document.createElement('span');
      node.className = className;
      node.textContent = text;
      return node;
    }

    function showPicker() {
      if (picker || disposed || typeof document === 'undefined') return;
      const uiRoot = document.getElementById('ui-root');
      if (!uiRoot) return;
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'sc-styles';
        styleEl.textContent = STYLES;
        (document.head || uiRoot).append(styleEl);
      }
      picker = document.createElement('div');
      picker.className = 'sc-layer pe';
      pickerPanel = document.createElement('div');
      pickerPanel.className = 'sc-levels';
      pickerPanel.append(
        makeSpan('sc-kicker', 'SOMMELIER CHALLENGE'),
        makeSpan('sc-title', 'MEMORIA DEL VINO'),
        makeSpan('sc-sub', 'Elegí el nivel'),
      );
      LEVELS.forEach((lv, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn ${i === 0 ? 'btn-gold' : 'btn-ghost'} sc-level-btn pe`;
        btn.dataset.level = String(i);
        btn.append(
          makeSpan('sc-level-name', lv.name),
          makeSpan('sc-level-meta', `${lv.pairs} parejas · ${lv.cols}×${lv.rows}`),
        );
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          chooseLevel(i);
        });
        pickerPanel.append(btn);
      });
      picker.append(pickerPanel);
      uiRoot.append(picker);
      gsap.fromTo(
        pickerPanel,
        { y: 46, opacity: 0, scale: 0.94 },
        { y: 0, opacity: 1, scale: 1, duration: 0.36, ease: 'power2.out' },
      );
    }

    // ---- Scene layout ----------------------------------------------------
    function layoutBulbs(bounds) {
      const rows = 2;
      const perRow = Math.ceil(BULBS / rows);
      const rowDefs = [
        { baseY: bounds.top - 0.4, sag: 0.32, z: BULB_Z },
        { baseY: bounds.top - 0.88, sag: 0.4, z: BULB_Z + 0.2 },
      ];
      const wireArr = wireGeo.attributes.position.array;
      let w = 0;
      let idx = 0;
      for (let r = 0; r < rows; r++) {
        const def = rowDefs[r];
        for (let i = 0; i < perRow && idx < BULBS; i++, idx++) {
          const t = perRow > 1 ? i / (perRow - 1) : 0.5;
          const x = bounds.left + 0.3 + t * (bounds.width - 0.6);
          const y = def.baseY - Math.sin(t * Math.PI) * def.sag;
          _dummy.position.set(x, y, def.z);
          _dummy.rotation.set(0, 0, 0);
          const bulbScale = 0.86 + ((idx * 5) % 7) * 0.035;
          _dummy.scale.setScalar(bulbScale);
          _dummy.updateMatrix();
          bulbs.setMatrixAt(idx, _dummy.matrix);
          bulbs.setColorAt(idx, BULB_TINTS[(idx * 3 + r) % BULB_TINTS.length]);
          // Dark socket cap hugs the top of the bulb and meets the wire.
          _dummy.position.set(x, y + 0.052 * bulbScale, def.z);
          _dummy.updateMatrix();
          sockets.setMatrixAt(idx, _dummy.matrix);
          const h = idx * 3;
          haloPositions[h] = x;
          haloPositions[h + 1] = y;
          haloPositions[h + 2] = def.z + 0.06;
        }
        // Catenary wire sits just above the bulbs of its row.
        for (let s = 0; s < WIRE_SEGMENTS; s++) {
          for (let k = 0; k < 2; k++) {
            const t = (s + k) / WIRE_SEGMENTS;
            const x = bounds.left + 0.08 + t * (bounds.width - 0.16);
            const y = def.baseY - Math.sin(t * Math.PI) * def.sag + 0.075;
            wireArr[w++] = x;
            wireArr[w++] = y;
            wireArr[w++] = def.z + 0.02;
          }
        }
      }
      bulbs.instanceMatrix.needsUpdate = true;
      if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
      sockets.instanceMatrix.needsUpdate = true;
      bulbHaloGeo.attributes.position.needsUpdate = true;
      wireGeo.attributes.position.needsUpdate = true;
    }

    function layoutDust(bounds) {
      const seed = mulberry32(1337);
      for (let i = 0; i < dustCount; i++) {
        const p = i * 3;
        dustBase[p] = bounds.left + seed() * bounds.width;
        dustBase[p + 1] = bounds.bottom + seed() * bounds.height;
        dustBase[p + 2] = -2.2 + seed() * 3.4;
        dustPositions[p] = dustBase[p];
        dustPositions[p + 1] = dustBase[p + 1];
        dustPositions[p + 2] = dustBase[p + 2];
      }
      dustGeo.attributes.position.needsUpdate = true;
    }

    function layoutBokeh(bounds) {
      const seed = mulberry32(9021);
      for (let i = 0; i < bokehCount; i++) {
        const p = i * 3;
        bokehBase[p] = bounds.left + seed() * bounds.width;
        bokehBase[p + 1] = bounds.bottom + seed() * bounds.height;
        bokehBase[p + 2] = TABLE_Z + 0.12 + seed() * 0.72;
        bokehPositions[p] = bokehBase[p];
        bokehPositions[p + 1] = bokehBase[p + 1];
        bokehPositions[p + 2] = bokehBase[p + 2];
      }
      bokehGeo.attributes.position.needsUpdate = true;
    }

    function layoutTableDress() {
      const width = table.scale.x;
      const height = table.scale.y;
      const rail = Math.min(0.17, width * 0.025, height * 0.025);
      const barDepth = 0.14;
      const goldDepth = 0.025;
      const goldOffset = 0.075;
      tableDress.position.set(table.position.x, table.position.y, TABLE_Z + 0.09);

      const setPart = (mesh, index, x, y, w, h, depth, z = 0) => {
        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(w, h, depth);
        _dummy.updateMatrix();
        mesh.setMatrixAt(index, _dummy.matrix);
      };
      setPart(tableRails, 0, -width / 2 + rail / 2, 0, rail, height, barDepth);
      setPart(tableRails, 1, width / 2 - rail / 2, 0, rail, height, barDepth);
      setPart(tableRails, 2, 0, -height / 2 + rail / 2, width, rail, barDepth);
      setPart(tableRails, 3, 0, height / 2 - rail / 2, width, rail, barDepth);

      const inlay = Math.max(0.018, rail * 0.2);
      setPart(tableInlays, 0, -width / 2 + rail * 0.72, 0, inlay, height - rail * 2, goldDepth, goldOffset);
      setPart(tableInlays, 1, width / 2 - rail * 0.72, 0, inlay, height - rail * 2, goldDepth, goldOffset);
      setPart(tableInlays, 2, 0, -height / 2 + rail * 0.72, width - rail * 2, inlay, goldDepth, goldOffset);
      setPart(tableInlays, 3, 0, height / 2 - rail * 0.72, width - rail * 2, inlay, goldDepth, goldOffset);

      // Outer brass trim hugging the timber rail edge.
      const trim = Math.max(0.012, rail * 0.1);
      const trimPos = rail * 0.28;
      setPart(tableInlays, 4, -width / 2 + trimPos, 0, trim, height - trimPos * 2, goldDepth, goldOffset);
      setPart(tableInlays, 5, width / 2 - trimPos, 0, trim, height - trimPos * 2, goldDepth, goldOffset);
      setPart(tableInlays, 6, 0, -height / 2 + trimPos, width - trimPos * 2, trim, goldDepth, goldOffset);
      setPart(tableInlays, 7, 0, height / 2 - trimPos, width - trimPos * 2, trim, goldDepth, goldOffset);

      // Timber plank seams reading across the lit tabletop.
      const seamInset = rail * 1.7;
      const seamSpan = height - seamInset * 2;
      const seamThickness = Math.max(0.024, rail * 0.16);
      for (let i = 0; i < TABLE_PLANK_COUNT; i++) {
        const t = (i + 1) / (TABLE_PLANK_COUNT + 1);
        setPart(
          tablePlanks,
          i,
          0,
          -height / 2 + seamInset + seamSpan * t,
          width - rail * 2.8,
          seamThickness,
          0.02,
          0.02,
        );
      }

      const studOffsetX = width / 2 - rail / 2;
      const studOffsetY = height / 2 - rail / 2;
      const studSize = rail * 0.55;
      const corners = [
        [-studOffsetX, -studOffsetY],
        [-studOffsetX, studOffsetY],
        [studOffsetX, -studOffsetY],
        [studOffsetX, studOffsetY],
      ];
      for (let i = 0; i < corners.length; i++) {
        setPart(tableStuds, i, corners[i][0], corners[i][1], studSize, studSize, goldDepth, goldOffset);
      }
      tableRails.instanceMatrix.needsUpdate = true;
      tableInlays.instanceMatrix.needsUpdate = true;
      tableStuds.instanceMatrix.needsUpdate = true;
      tablePlanks.instanceMatrix.needsUpdate = true;
    }

    function applyLayout() {
      const bounds = ctx.bounds(CARD_Z);

      // Backdrop layers cover the frustum at their own depths.
      const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
      const dist = camera.position.z - BACKDROP_Z;
      const visH = 2 * dist * tanHalf;
      const visW = visH * camera.aspect;
      backdrop.scale.set(visW * 0.95, visH * 0.95, 1);
      const farDist = camera.position.z - FAR_BACKDROP_Z;
      const farH = 2 * farDist * tanHalf;
      const farW = farH * camera.aspect;
      farBackdrop.scale.set(farW * 1.06, farH * 1.06, 1);
      const duskVisW = 2 * (camera.position.z - DUSK_Z) * tanHalf * camera.aspect;

      table.position.set(bounds.cx, bounds.cy - 0.25, TABLE_Z);
      table.scale.set(bounds.width * 0.92, bounds.height * 0.82, 1);
      const tableTop = table.position.y + table.scale.y / 2;

      // Dusk haze band floating above the table edge, behind the bulb rows.
      const duskH = Math.max(1.6, (bounds.top - tableTop) * 2.1);
      duskBand.position.set(bounds.cx, tableTop + duskH * 0.42, DUSK_Z);
      duskBand.scale.set(duskVisW * 1.1, duskH, 1);

      // Warm lamp pool spilling from the string lights onto the top rail.
      tableLamp.position.set(bounds.cx, tableTop - 0.26, TABLE_Z + 0.75);
      tableLamp.scale.set(table.scale.x * 0.9, Math.max(1.35, table.scale.y * 0.16), 1);

      // Dark scrim centred on the playfield keeps the card grid legible.
      gridScrim.position.set(bounds.cx, bounds.cy - 0.25, TABLE_Z + 0.56);
      gridScrim.scale.set(bounds.width * 1.36, bounds.height * 1.06, 1);

      const vigDist = camera.position.z - 6;
      const vigH = 2 * vigDist * tanHalf;
      vignette.scale.set(vigH * camera.aspect * 1.02, vigH * 1.02, 1);

      layoutTableDress();

      magentaLight.position.set(bounds.left + 0.5, bounds.top - 3.4, 6.5);
      goldLight.position.set(bounds.right - 0.5, bounds.bottom + 3.2, 7);

      layoutBulbs(bounds);
      layoutDust(bounds);
      layoutBokeh(bounds);

      if (!level || !cards.length) return;
      layout = gridLayout(bounds, level.cols, level.rows, GRID_INSETS);
      cardSize = layout.cardSize;
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        const pos = layout.positions[i];
        if (!pos) continue;
        card.group.position.set(pos.x, pos.y, CARD_Z);
        card.box.scale.set(cardSize, cardSize, 1);
        card.holder.scale.setScalar(cardSize * CARD_OBJECT_SCALE * card.baseScale);
        const glowSize = cardSize * 2.1;
        card.glow.scale.set(glowSize, glowSize, 1);
      }
    }

    // ---- Cards -----------------------------------------------------------
    function makeCard(kind, index) {
      const group = new THREE.Group();
      const box = new THREE.Mesh(cardGeo, cardMaterials);
      box.castShadow = shadowsOn;
      group.add(box);

      const holder = new THREE.Group();
      holder.position.z = CARD_OBJECT_DEPTH;
      const pivot = new THREE.Group();
      holder.add(pivot);
      group.add(holder);

      const obj = createWineObject(kind);
      const bbox = new THREE.Box3().setFromObject(obj);
      const center = bbox.getCenter(new THREE.Vector3());
      const size = bbox.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      obj.position.set(-center.x, -center.y, -center.z);
      pivot.rotation.z = ((index % 3) - 1) * 0.1;
      pivot.rotation.y = (index % 2 ? 1 : -1) * 0.16;
      pivot.add(obj);

      const glow = createGlowSprite(0xffd88a, 1.5);
      glow.position.z = -0.42;
      glow.visible = false;
      group.add(glow);

      const card = {
        index,
        kind,
        group,
        box,
        holder,
        obj,
        glow,
        flip: 1,
        flipTarget: 1,
        matched: false,
        revealed: false,
        baseScale: 1 / maxDim,
        wisps: null,
        wispsRestY: 0,
        phase: index * 0.73,
      };
      const wisps = obj.getObjectByName('wisps');
      if (wisps) {
        card.wisps = wisps;
        card.wispsRestY = wisps.position.y;
      }
      return card;
    }

    function buildCards(deck) {
      for (const card of cards) scene.remove(card.group);
      cards = [];
      firstCard = null;
      secondCard = null;
      hoverCard = null;
      deck.forEach((kind, i) => {
        const card = makeCard(kind, i);
        cards.push(card);
        scene.add(card.group);
      });
    }

    function updateCards(dt, elapsed) {
      const flipStep = FLIP_SPEED * dt;
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        if (card.flip !== card.flipTarget) {
          if (card.flip < card.flipTarget) card.flip = Math.min(card.flipTarget, card.flip + flipStep);
          else card.flip = Math.max(card.flipTarget, card.flip - flipStep);
        }
        const pose = flipTransform(card.flip, _pose);
        let lift = pose.lift;
        let scale = pose.scale;
        const hovered = card === hoverCard && !card.matched && !card.revealed && card.flip > 0.98;
        if (card.matched) {
          lift += 0.06 + Math.sin(elapsed * 2 + card.phase) * 0.03;
          scale *= 1 + Math.sin(elapsed * 1.6 + card.phase) * 0.012;
        } else if (hovered) {
          scale *= 1 + 0.035 * (0.5 + 0.5 * Math.sin(elapsed * 7));
        }
        card.group.rotation.y = pose.rotY;
        card.group.position.z = CARD_Z + lift;
        card.group.scale.setScalar(scale);

        // The 3D object lives on the face side: hide it while face-down.
        const showObject = card.flip < 0.5;
        if (card.holder.visible !== showObject) card.holder.visible = showObject;

        const showGlow = card.matched || hovered;
        if (card.glow.visible !== showGlow) card.glow.visible = showGlow;
        if (card.matched) {
          const pulse = 1 + 0.07 * Math.sin(elapsed * 2.4 + card.phase);
          card.glow.scale.set(cardSize * 2.1 * pulse, cardSize * 2.1 * pulse, 1);
        } else if (hovered) {
          card.glow.scale.set(cardSize * 1.9, cardSize * 1.9, 1);
        }

        if (card.wisps) {
          card.wisps.rotation.y = elapsed * 0.9 + card.phase;
          card.wisps.position.y = card.wispsRestY + Math.sin(elapsed * 1.8 + card.phase) * 0.05;
        }
      }
    }

    // ---- Input / rules ---------------------------------------------------
    function pickCard(pointer, allowCard) {
      if (!level || !cards.length) return null;
      _point.copy(ctx.pointerToPlane(pointer, camera, CARD_Z));
      const reach = cardSize / 2 + HIT_TOLERANCE;
      let best = null;
      let bestDist = Infinity;
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        if (card.matched) continue;
        if (card.revealed && card !== allowCard) continue;
        if (card.flipTarget === 0 && card !== allowCard) continue;
        const dx = _point.x - card.group.position.x;
        const dy = _point.y - card.group.position.y;
        if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) {
          bestDist = dist;
          best = card;
        }
      }
      return best;
    }

    function burstAt(position) {
      particles.burst(position, {
        count: MATCH_BURST,
        colors: PARTICLE_COLORS,
        speedMin: 1.4,
        speedMax: 4.6,
        lifeMin: 0.35,
        lifeMax: 0.8,
        gravity: -5.5,
        drag: 0.9,
        spread: cardSize * 0.28,
        intensity: 1.7,
        upward: 0.25,
      });
    }

    function resolvePair() {
      const a = firstCard;
      const b = secondCard;
      if (!a || !b) return;
      moves += 1;
      if (a.kind === b.kind) {
        a.matched = true;
        b.matched = true;
        a.revealed = false;
        b.revealed = false;
        a.flipTarget = 0;
        b.flipTarget = 0;
        pairsFound += 1;
        const pts = pairPoints(levelIndex);
        burstAt(a.group.position);
        burstAt(b.group.position);
        ctx.audio.sfx('match', { rate: 1 + pairsFound * 0.02 });
        ctx.score.add(pts);
        ctx.ui.banner(`¡PAREJA! +${pts}`, { kind: 'gold' });
        ctx.ui.setHud({
          score: ctx.score.current,
          extra: hudStatus(pairsFound, level.pairs, errors),
        });
        firstCard = null;
        secondCard = null;
        if (pairsFound >= level.pairs) complete();
      } else {
        errors += 1;
        ctx.score.add(-MISMATCH_PENALTY);
        ctx.audio.sfx('wrong');
        ctx.ui.flash('#90143b', 0.2);
        ctx.ui.banner(`-${MISMATCH_PENALTY}`, { kind: 'bad' });
        ctx.ui.setHud({
          score: ctx.score.current,
          extra: hudStatus(pairsFound, level.pairs, errors),
        });
        resolving = true;
        mismatchTimer = MISMATCH_DELAY;
      }
    }

    function complete() {
      if (ended || disposed) return;
      ended = true;
      phase = 'done';
      const bonus = finalBonus({ elapsed: runTime, pairs: level.pairs, errors });
      ctx.score.add(bonus);
      ctx.ui.setHud({
        score: ctx.score.current,
        time: runTime,
        extra: hudStatus(pairsFound, level.pairs, errors),
      });
      ctx.audio.sfx('victory');
      ctx.ui.banner('¡NIVEL COMPLETADO!', { kind: 'gold', sub: `+${bonus}` });

      const bounds = ctx.bounds(CARD_Z);
      for (let i = 0; i < 4; i++) {
        _burstOrigin.set(
          bounds.cx + (i - 1.5) * bounds.width * 0.2,
          bounds.cy + (i % 2 ? 1.4 : -1.2),
          1.2,
        );
        particles.burst(_burstOrigin, {
          count: 30,
          colors: CELEBRATION_COLORS,
          speedMin: 2.2,
          speedMax: 6.5,
          lifeMin: 0.6,
          lifeMax: 1.3,
          gravity: -6,
          drag: 0.7,
          spread: 0.5,
          intensity: 1.9,
          upward: 0.45,
        });
      }

      const rows = [
        ['Nivel', level.name],
        ['Parejas', `${level.pairs}/${level.pairs}`],
        ['Movimientos', moves],
        ['Errores', errors],
        ['Bonificación', bonus],
      ];
      const stats = {
        level: level.id,
        pairs: level.pairs,
        moves,
        errors,
        bonus,
        elapsed: Math.round(runTime * 10) / 10,
      };
      ctx.after(0.9, () => {
        if (disposed || finished) return;
        finished = true;
        ctx.finishRun({ score: ctx.score.current, duration: runTime, rows, stats });
      });
    }

    function chooseLevel(index) {
      if (phase !== 'pick' || disposed) return;
      const lv = LEVELS[index];
      if (!lv) return;
      ctx.audio.sfx('button');
      levelIndex = index;
      level = lv;
      removePicker();
      buildCards(createDeck(lv, rng));
      phase = 'playing';
      runTime = 0;
      moves = 0;
      errors = 0;
      pairsFound = 0;
      resolving = false;
      mismatchTimer = 0;
      ended = false;
      applyLayout();
      ctx.ui.setHud({
        score: ctx.score.current,
        time: 0,
        extra: hudStatus(0, lv.pairs, 0),
      });
    }

    function onDown(p) {
      if (phase !== 'playing' || ended || resolving || disposed) return;
      hoverCard = null;
      const card = pickCard(p, firstCard);
      if (!card) return;
      if (card === firstCard) {
        // Tapping the same first card again puts it back, no penalty.
        card.revealed = false;
        card.flipTarget = 1;
        firstCard = null;
        ctx.audio.sfx('flip', { rate: 0.95 });
        return;
      }
      card.revealed = true;
      card.flipTarget = 0;
      ctx.audio.sfx('flip', { rate: 0.95 + Math.random() * 0.15 });
      if (!firstCard) {
        firstCard = card;
        return;
      }
      secondCard = card;
      resolvePair();
    }

    function onHover(p) {
      if (phase !== 'playing' || ended || resolving || disposed) {
        hoverCard = null;
        return;
      }
      hoverCard = pickCard(p, null);
    }

    function onMove(p) {
      if (p && p.pointerType === 'mouse') onHover(p);
    }

    // ---- World update ----------------------------------------------------
    function update(dt, elapsed) {
      const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);

      if (phase === 'playing' && !ended) {
        runTime += step;
        if (resolving) {
          mismatchTimer -= step;
          if (mismatchTimer <= 0) {
            mismatchTimer = 0;
            resolving = false;
            if (firstCard) {
              firstCard.revealed = false;
              firstCard.flipTarget = 1;
            }
            if (secondCard) {
              secondCard.revealed = false;
              secondCard.flipTarget = 1;
            }
            firstCard = null;
            secondCard = null;
          }
        }
        frameHud.score = ctx.score.current;
        frameHud.time = runTime;
        ctx.ui.setHud(frameHud);
      }

      updateCards(step, elapsed);

      // Bulbs flicker softly, dust and bokeh drift without wrapping or allocating.
      bulbMat.emissiveIntensity = 1.0 + Math.sin(elapsed * 1.5) * 0.16;
      bulbHaloMat.opacity = 0.26 + Math.sin(elapsed * 1.5) * 0.04;
      lampMat.opacity = 0.24 + Math.sin(elapsed * 0.9) * 0.03;
      duskMat.opacity = 0.55 + Math.sin(elapsed * 0.42) * 0.05;
      for (let i = 0; i < dustCount; i++) {
        const p = i * 3;
        const ph = dustPhase[i];
        dustPositions[p] = dustBase[p] + Math.sin(elapsed * 0.35 + ph) * 0.45;
        dustPositions[p + 1] = dustBase[p + 1] + Math.sin(elapsed * 0.22 + ph * 1.7) * 0.32;
        dustPositions[p + 2] = dustBase[p + 2] + Math.sin(elapsed * 0.18 + ph * 0.6) * 0.25;
      }
      dustGeo.attributes.position.needsUpdate = true;
      for (let i = 0; i < bokehCount; i++) {
        const p = i * 3;
        const ph = bokehPhase[i];
        bokehPositions[p] = bokehBase[p] + Math.sin(elapsed * 0.16 + ph) * 0.3;
        bokehPositions[p + 1] = bokehBase[p + 1] + Math.sin(elapsed * 0.11 + ph * 1.4) * 0.42;
      }
      bokehGeo.attributes.position.needsUpdate = true;

      particles.update(step);
    }

    function onQuality(qualityLevel, settings) {
      const shadows = !!settings?.shadows;
      keyLight.castShadow = shadows;
      table.receiveShadow = shadows;
      for (const card of cards) card.box.castShadow = shadows;
      const size = settings?.shadowSize || 512;
      if (keyLight.shadow.mapSize.x !== size) {
        keyLight.shadow.mapSize.set(size, size);
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose?.();
          keyLight.shadow.map = null;
        }
      }
      if (settings && Number.isFinite(settings.particles)) particles.qualityScale = settings.particles;
      dust.visible = (settings?.particles ?? 1) > 0.4;
      bokeh.visible = dust.visible;
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      removePicker();
      if (styleEl) {
        styleEl.remove();
        styleEl = null;
      }
      for (const card of cards) {
        gsap.killTweensOf(card.group);
        scene.remove(card.group);
      }
      cards = [];
      firstCard = null;
      secondCard = null;
      hoverCard = null;
      scene.clear();
      particles.dispose();
      for (const item of owned) {
        try {
          item.dispose?.();
        } catch {
          /* already disposed */
        }
      }
      owned.length = 0;
    }

    // ---- Register the world ---------------------------------------------
    const world = {
      scene,
      camera,
      bloom: true,
      bloomStrength: 0.6,
      environmentIntensity: 0.42,
      update,
      onResize() {
        applyLayout();
      },
      onQuality,
    };
    ctx.setWorld(world);
    applyLayout();

    return {
      start() {
        if (disposed) return;
        ctx.ui.setHud({ score: ctx.score.current, time: 0, extra: PICK_HINT });
        showPicker();
      },
      onDown,
      onMove,
      onHover,
      onRunEnd() {
        ended = true;
        resolving = false;
        firstCard = null;
        secondCard = null;
      },
      resume() {
        /* nothing to resume: state lives in the world */
      },
      dispose,
    };
  },
};
