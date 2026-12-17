import * as THREE from 'three';
import { gsap } from 'gsap';
import { GAMES } from '../games/index.js';
import {
  Materials,
  tex,
  createWineObject,
  createBottle,
  createGlass,
  createCork,
  createCorkscrew,
  createBarrel,
  createCrate,
  createLeaf,
  createVinePost,
  createGlowSprite,
  createTarget,
  createBasket,
  createCheese,
  createChocolate,
  createTabla,
} from '../objects/models.js';
import { PALETTE, BRAND, speckle, textTexture } from '../objects/textures.js';
import { ParticleSystem } from '../effects/ParticleSystem.js';
import { clamp, lerp, damp, mulberry32, planeBounds, formatScore } from '../core/utils.js';
import {
  computeMenuLayout,
  hitTestStation,
  parallaxOffset,
  attractCameraTarget,
  attractSequence,
  wrapCountLines,
} from './menuLogic.js';

const BG_COLOR = 0x1a0712;
const CARD_Z = 0.9;
const HERO_Z = 1.6;
const ATTRACT_DWELL = 2.3;
const DEFAULT_GAME_ID = 'grape-ninja';
const LAUNCH_DELAY = 0.45;

const SHORT_TITLES = {
  'grape-ninja': 'Ninja',
  'grape-harvest': 'Cosecha',
  'wine-target': 'Target',
  'sommelier-challenge': 'Sommelier',
  'wine-quiz': 'Enólogo',
};

// ---------------------------------------------------------------------------
// Small DOM / canvas helpers (no DOM work at module import time).
// ---------------------------------------------------------------------------
function domEl(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  const list = Array.isArray(children) ? children : [children];
  for (const c of list) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapLines(text, maxChars) {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let cur = '';
  for (const word of words) {
    if (!cur) {
      cur = word;
    } else if ((cur + ' ' + word).length <= maxChars) {
      cur += ' ' + word;
    } else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function canvasTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function createCardTexture(meta, index) {
  const [c, ctx] = makeCanvas(1024, 256);
  // Cream speckled paper (official flyer style).
  ctx.fillStyle = '#F7EFE1';
  ctx.fillRect(0, 0, 1024, 256);
  const g = ctx.createRadialGradient(420, 80, 30, 512, 128, 640);
  g.addColorStop(0, 'rgba(255,252,244,0.9)');
  g.addColorStop(0.65, 'rgba(247,239,225,0)');
  g.addColorStop(1, 'rgba(214,183,122,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 256);
  speckle(ctx, 1024, 256, 101 + index * 17, 280, 0.09);

  // Gold / magenta double border.
  ctx.strokeStyle = '#C9A45C';
  ctx.lineWidth = 5;
  roundRectPath(ctx, 8, 8, 1008, 240, 26);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(144,20,59,0.38)';
  ctx.lineWidth = 2;
  roundRectPath(ctx, 20, 20, 984, 216, 20);
  ctx.stroke();

  // Magenta accent bar on the left.
  const bar = ctx.createLinearGradient(0, 0, 0, 256);
  bar.addColorStop(0, '#B01C49');
  bar.addColorStop(1, '#5E0E27');
  ctx.fillStyle = bar;
  roundRectPath(ctx, 28, 32, 16, 192, 8);
  ctx.fill();

  // Subtle medallion watermark behind the floating 3D illustration.
  ctx.strokeStyle = 'rgba(201,164,92,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(868, 128, 84, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(144,20,59,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(868, 128, 70, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#A67C3A';
  ctx.font = 'bold 20px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`ESTACIÓN ${String(index + 1).padStart(2, '0')}`, 72, 58, 620);

  ctx.fillStyle = '#5E0E27';
  ctx.font = 'bold 50px Georgia, "Times New Roman", serif';
  ctx.fillText(meta.title, 70, 118, 700);

  ctx.fillStyle = '#A67C3A';
  ctx.font = 'italic 25px Georgia, "Times New Roman", serif';
  ctx.fillText(meta.subtitle || '', 72, 152, 690);

  const lineCount = wrapCountLines(meta.description, 62);
  const descSize = lineCount <= 2 ? 23 : 20;
  ctx.fillStyle = '#5A1A2C';
  ctx.font = `${descSize}px "Segoe UI", system-ui, sans-serif`;
  const lines = wrapLines(meta.description, 62).slice(0, 3);
  lines.forEach((ln, i) => ctx.fillText(ln, 72, 186 + i * (descSize + 4), 700));

  return canvasTexture(c);
}

function createMedallionTexture() {
  const [c, ctx] = makeCanvas(512, 512);
  const g = ctx.createRadialGradient(256, 236, 30, 256, 256, 300);
  g.addColorStop(0, '#FFFCF4');
  g.addColorStop(0.65, '#F7EFE1');
  g.addColorStop(1, '#E7D8BA');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  speckle(ctx, 512, 512, 211, 520, 0.1);
  // Subtle brand rings inside the disc.
  ctx.strokeStyle = 'rgba(144,20,59,0.45)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(256, 256, 216, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(201,164,92,0.75)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(256, 256, 232, 0, Math.PI * 2);
  ctx.stroke();
  // Dotted gold halo ring.
  ctx.fillStyle = 'rgba(201,164,92,0.75)';
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(256 + Math.cos(a) * 200, 256 + Math.sin(a) * 200, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvasTexture(c);
}

function createShadowTexture() {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.clearRect(0, 0, 256, 128);
  ctx.save();
  ctx.translate(128, 64);
  ctx.scale(1, 0.42);
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 120);
  g.addColorStop(0, 'rgba(8,3,7,0.6)');
  g.addColorStop(0.55, 'rgba(8,3,7,0.32)');
  g.addColorStop(1, 'rgba(8,3,7,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return canvasTexture(c);
}

function createFallbackSealTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = '#F7EFE1';
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#90143B';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(128, 128, 112, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#C9A45C';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(128, 128, 96, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#90143B';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 68px Georgia, "Times New Roman", serif';
  ctx.fillText('VR', 128, 118);
  ctx.fillStyle = '#A67C3A';
  ctx.font = 'bold 18px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('LA FERIA', 128, 174);
  return canvasTexture(c);
}

// ---------------------------------------------------------------------------
// Scene builder
// ---------------------------------------------------------------------------
export function createMenuScene(ctx, handlers = {}) {
  const root = ctx?.ui?.root || document.getElementById('ui-root') || document.body;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG_COLOR);
  scene.fog = new THREE.Fog(BG_COLOR, 16, 48);

  const initialAspect =
    typeof window !== 'undefined' && window.innerWidth && window.innerHeight
      ? window.innerWidth / Math.max(1, window.innerHeight)
      : 1080 / 1920;
  const camera = new THREE.PerspectiveCamera(45, initialAspect, 0.1, 100);
  camera.position.set(0, 0, 15);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  // -------------------------------------------------------------------------
  // Resource ownership (own GPU resources are tracked and disposed; shared
  // Materials / tex() cache entries are never disposed here).
  // -------------------------------------------------------------------------
  const own = [];
  const reg = (res) => {
    if (res) {
      own.push(res);
      ctx?.resources?.add?.(res);
    }
    return res;
  };
  let disposed = false;

  const textureLoader = new THREE.TextureLoader();
  function loadBrandTexture(path, onLoad, onError) {
    try {
      const url = ctx?.assets?.url ? ctx.assets.url(path) : path;
      return textureLoader.load(
        url,
        (texture) => {
          if (disposed) {
            texture.dispose?.();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = 4;
          reg(texture);
          onLoad?.(texture);
        },
        undefined,
        () => {
          if (!disposed) onError?.();
        },
      );
    } catch {
      onError?.();
      return null;
    }
  }

  // -------------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------------
  const prefs = ctx?.storage?.getPrefs?.() || {};
  let focusedIndex = GAMES.findIndex((g) => g.id === prefs.lastGame);
  if (focusedIndex < 0) focusedIndex = GAMES.findIndex((g) => g.id === DEFAULT_GAME_ID);
  if (focusedIndex < 0) focusedIndex = 0;

  let isAttractState = false;
  let launching = false;
  let attractElapsed = 0;
  let attractStepKey = '';
  let attractBlend = 0;
  let elapsedTotal = 0;
  let heroBaseY = 0;
  let layout = computeMenuLayout(planeBounds(camera, 0), GAMES.length);

  const pointer = { nx: 0, ny: 0, lastTime: -100 };
  let smoothNx = 0;
  let smoothNy = 0;
  const camState = { x: 0, y: 0, z: 15, lookX: 0, lookY: 0, lookZ: 0 };

  // -------------------------------------------------------------------------
  // DOM overlay
  // -------------------------------------------------------------------------
  const layer = domEl('div', { class: 'menu-layer' });
  const header = domEl('div', { class: 'menu-header' }, [
    domEl('div', { class: 'menu-place', text: 'GENERAL RODRÍGUEZ · BUENOS AIRES' }),
  ]);
  const tagWrap = domEl('div', { class: 'menu-tagline-wrap' }, [
    domEl('div', { class: 'menu-tagline', text: 'VIVÍ LA EXPERIENCIA' }),
    domEl('div', { class: 'menu-slogan', text: 'Sabemos de vino porque lo vivimos' }),
  ]);
  const fadeEl = domEl('div', { class: 'menu-fade' });
  fadeEl.style.opacity = '0';

  const attractCaption = domEl('div', { class: 'menu-attract-caption', text: '' });
  const attractEl = domEl('div', { class: 'menu-attract' }, [
    domEl('div', { class: 'menu-attract-ring' }),
    domEl('div', { class: 'menu-attract-title', text: '¡TOCÁ PARA JUGAR!' }),
    attractCaption,
  ]);

  const bestValues = new Map();
  const bestsEl = domEl('div', { class: 'menu-bests' });
  for (const meta of GAMES) {
    const best = domEl('b', { text: '0' });
    bestValues.set(meta.id, best);
    bestsEl.append(
      domEl('div', { class: 'menu-best' }, [domEl('span', { text: SHORT_TITLES[meta.id] || meta.title }), best]),
    );
  }
  const recordValue = domEl('b', { text: '0' });
  const recordEl = domEl('div', { class: 'menu-record' }, [
    domEl('span', { text: 'RÉCORD GENERAL' }),
    recordValue,
  ]);

  const recordsBtn = domEl('button', {
    class: 'menu-records btn btn-ghost pe',
    type: 'button',
    text: 'RÉCORDS',
    onclick: () => {
      ctx?.audio?.sfx?.('button');
      if (isAttractState) setAttract(false);
      handlers.onRecords?.();
    },
  });
  const soundIcon = domEl('i', { class: 'menu-sound-icon' });
  const soundText = domEl('span', { text: 'SONIDO: SÍ' });
  const soundBtn = domEl(
    'button',
    {
      class: 'menu-sound btn btn-ghost pe',
      type: 'button',
      'aria-label': 'Activar o desactivar sonido',
      onclick: () => {
        ctx?.audio?.sfx?.('button');
        const result = handlers.onToggleSound?.();
        const on = typeof result === 'boolean' ? result : ctx?.audio?.enabled !== false;
        updateSoundLabel(on);
      },
    },
    [soundIcon, soundText],
  );
  const playSub = domEl('span', { class: 'menu-play-sub', text: '' });
  const playBtn = domEl(
    'button',
    {
      class: 'menu-play btn btn-gold pe',
      type: 'button',
      onclick: () => {
        ctx?.audio?.sfx?.('button');
        const meta = GAMES[focusedIndex] || GAMES[0];
        if (meta) activateStation(meta.id);
      },
    },
    ['JUGAR', playSub],
  );
  const actionsEl = domEl('div', { class: 'menu-actions' }, [recordsBtn, soundBtn, playBtn]);
  const footerEl = domEl('div', { class: 'menu-footer' }, [bestsEl, recordEl, actionsEl]);

  layer.append(header, tagWrap, fadeEl, attractEl, footerEl);
  root.append(layer);

  function updateSoundLabel(on) {
    const enabled = !!on;
    soundText.textContent = `SONIDO: ${enabled ? 'SÍ' : 'NO'}`;
    soundIcon.classList.toggle('is-off', !enabled);
    soundBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }

  function updatePlayLabel() {
    playSub.textContent = GAMES[focusedIndex]?.title || '';
  }

  updateSoundLabel(ctx?.audio?.enabled !== false);
  updatePlayLabel();

  // -------------------------------------------------------------------------
  // Lights
  // -------------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight(0xffdcb0, 0x2a0a18, 0.3);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffe2b8, 1.05);
  keyLight.position.set(4.5, 8, 11);
  keyLight.target.position.set(0, 0.5, 0);
  keyLight.castShadow = !!ctx?.perf?.settings?.shadows;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 42;
  keyLight.shadow.camera.left = -8;
  keyLight.shadow.camera.right = 8;
  keyLight.shadow.camera.top = 11;
  keyLight.shadow.camera.bottom = -11;
  keyLight.shadow.bias = -0.0006;
  scene.add(keyLight, keyLight.target);

  const rimMagenta = new THREE.DirectionalLight(0xa8325a, 0.6);
  rimMagenta.position.set(-7, 3.5, -4);
  rimMagenta.target.position.set(0, 0, 0);
  scene.add(rimMagenta, rimMagenta.target);

  const rimGold = new THREE.DirectionalLight(0xd6b77a, 0.6);
  rimGold.position.set(7, 2.5, -3);
  rimGold.target.position.set(0, 0, 0);
  scene.add(rimGold, rimGold.target);

  const heroPoint = new THREE.PointLight(0xffcf8a, 5, 12, 2);
  heroPoint.position.set(0, 3.5, 4.2);
  scene.add(heroPoint);

  // -------------------------------------------------------------------------
  // Parallax layers
  // -------------------------------------------------------------------------
  const layers = [];
  function addLayer(group, strength, factor) {
    scene.add(group);
    const entry = {
      group,
      baseX: group.position.x,
      baseY: group.position.y,
      strength,
      factor,
    };
    layers.push(entry);
    return entry;
  }

  // 1. Far night sky / stars.
  const starLayer = new THREE.Group();
  {
    const count = 190;
    const positions = new Float32Array(count * 3);
    const rng = mulberry32(1337);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rng() - 0.5) * 32;
      positions[i * 3 + 1] = (rng() - 0.5) * 24;
      positions[i * 3 + 2] = -16 + rng() * 4;
    }
    const starGeo = reg(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const starMat = reg(
      new THREE.PointsMaterial({
        color: 0xffe8c8,
        size: 0.3,
        map: tex('glow'),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    );
    const stars = new THREE.Points(starGeo, starMat);
    stars.frustumCulled = false;
    starLayer.add(stars);
    starLayer.userData.stars = stars;
  }
  addLayer(starLayer, 0.16, 0.4);

  // 2. Vineyard night backdrop.
  const vineyardLayer = new THREE.Group();
  {
    const geo = reg(new THREE.PlaneGeometry(30, 22));
    const mat = reg(new THREE.MeshBasicMaterial({ map: tex('vineyard'), color: 0x7c7c7c }));
    const plane = new THREE.Mesh(geo, mat);
    plane.position.set(0, 0.6, -10);
    vineyardLayer.add(plane);
  }
  addLayer(vineyardLayer, 0.18, 0.7);

  // 3. Fair stands mural.
  const feriaLayer = new THREE.Group();
  {
    const geo = reg(new THREE.PlaneGeometry(22, 11));
    const mat = reg(new THREE.MeshBasicMaterial({ map: tex('feria'), color: 0x7c7c7c }));
    const plane = new THREE.Mesh(geo, mat);
    plane.position.set(0, -2.6, -7);
    feriaLayer.add(plane);
  }
  addLayer(feriaLayer, 0.2, 1.0);

  // 4. Mid-depth props + string lights (z -3 .. 0).
  const midLayer = new THREE.Group();
  {
    // Festive string lights along two catenary curves across the top.
    const rows = [
      { y0: 6.9, sag: 0.85, z: -4.6, n: 15 },
      { y0: 7.75, sag: 0.75, z: -5.6, n: 15 },
    ];
    const bulbPositions = [];
    for (const row of rows) {
      const pts = [];
      for (let i = 0; i <= 26; i++) {
        const t = i / 26;
        pts.push(new THREE.Vector3(-5.6 + t * 11.2, row.y0 - Math.sin(Math.PI * t) * row.sag, row.z));
      }
      const wireGeo = reg(new THREE.BufferGeometry().setFromPoints(pts));
      const wireMat = reg(
        new THREE.LineBasicMaterial({ color: 0x2a0e18, transparent: true, opacity: 0.85 }),
      );
      midLayer.add(new THREE.Line(wireGeo, wireMat));
      for (let i = 0; i < row.n; i++) {
        const t = (i + 0.5) / row.n;
        bulbPositions.push(
          -5.5 + t * 11.0,
          row.y0 - Math.sin(Math.PI * t) * row.sag - 0.06,
          row.z + 0.05,
        );
      }
    }
    const bulbGeo = reg(new THREE.SphereGeometry(0.075, 8, 6));
    const bulbMat = reg(new THREE.MeshBasicMaterial({ color: 0xffe9bf, toneMapped: false }));
    const bulbCount = bulbPositions.length / 3;
    const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbCount);
    const m = new THREE.Matrix4();
    for (let i = 0; i < bulbCount; i++) {
      m.makeTranslation(bulbPositions[i * 3], bulbPositions[i * 3 + 1], bulbPositions[i * 3 + 2]);
      bulbMesh.setMatrixAt(i, m);
    }
    bulbMesh.instanceMatrix.needsUpdate = true;
    midLayer.add(bulbMesh);

    const bulbGlowGeo = reg(new THREE.BufferGeometry());
    bulbGlowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bulbPositions), 3));
    const bulbGlowMat = reg(
      new THREE.PointsMaterial({
        map: tex('glow'),
        color: 0xffcf8a,
        size: 0.95,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    );
    const bulbGlow = new THREE.Points(bulbGlowGeo, bulbGlowMat);
    bulbGlow.frustumCulled = false;
    midLayer.add(bulbGlow);
    midLayer.userData.bulbGlowMat = bulbGlowMat;

    // Barrels / crates / vines / bottles framing the station column.
    const barrel = createBarrel();
    barrel.scale.setScalar(1.05);
    barrel.position.set(-3.45, -4.3, -2.6);
    barrel.rotation.y = 0.35;
    midLayer.add(barrel);

    const barrel2 = createBarrel();
    barrel2.scale.setScalar(0.95);
    barrel2.position.set(3.5, -4.5, -3.2);
    barrel2.rotation.y = -0.42;
    midLayer.add(barrel2);

    const crate = createCrate();
    crate.scale.setScalar(0.82);
    crate.position.set(-3.55, 1.7, -2.4);
    crate.rotation.y = 0.35;
    midLayer.add(crate);
    const crateCluster = createWineObject('grapes-red');
    crateCluster.scale.setScalar(0.5);
    crateCluster.position.set(-3.5, 2.35, -2.32);
    midLayer.add(crateCluster);

    const crate2 = createCrate();
    crate2.scale.setScalar(0.76);
    crate2.position.set(3.5, 2.55, -2.9);
    crate2.rotation.y = -0.32;
    midLayer.add(crate2);

    const vineL = createVinePost();
    vineL.scale.setScalar(0.85);
    vineL.position.set(-3.8, -1.05, -3.0);
    midLayer.add(vineL);
    const vineR = createVinePost();
    vineR.scale.setScalar(0.85);
    vineR.position.set(3.85, -0.45, -3.4);
    vineR.rotation.y = Math.PI;
    midLayer.add(vineR);

    const bottleL = createBottle('red');
    bottleL.scale.setScalar(0.55);
    bottleL.position.set(-3.25, 2.72, -2.0);
    bottleL.rotation.z = 0.08;
    midLayer.add(bottleL);
    const bottleR = createBottle('white');
    bottleR.scale.setScalar(0.55);
    bottleR.position.set(3.3, 0.75, -2.2);
    bottleR.rotation.z = -0.06;
    midLayer.add(bottleR);

    // Gastronomic touch: tasting board with cheese and chocolate.
    const tablaGroup = new THREE.Group();
    const tabla = createTabla();
    tablaGroup.add(tabla);
    const cheese = createCheese();
    cheese.scale.setScalar(0.45);
    cheese.position.set(-0.22, 0.2, 0.02);
    tablaGroup.add(cheese);
    const choco = createChocolate();
    choco.scale.setScalar(0.42);
    choco.position.set(0.25, 0.13, 0.1);
    tablaGroup.add(choco);
    tablaGroup.position.set(-3.55, 3.35, -2.2);
    tablaGroup.rotation.set(1.05, 0.25, 0);
    tablaGroup.scale.setScalar(0.62);
    midLayer.add(tablaGroup);
  }
  addLayer(midLayer, 0.22, 1.3);

  // 5. Foreground floating props (z ~ 4).
  const fgLayer = new THREE.Group();
  const floaters = [];
  function addFloater(obj, x, y, z, opts = {}) {
    obj.position.set(x, y, z);
    fgLayer.add(obj);
    floaters.push({
      obj,
      baseX: x,
      baseY: y,
      phase: opts.phase ?? floaters.length * 1.63,
      bobAmp: opts.bobAmp ?? 0.13,
      bobSpeed: opts.bobSpeed ?? 0.85,
      spin: opts.spin ?? 0,
      tilt: opts.tilt ?? 0.1,
    });
  }
  {
    const clusterRed = createWineObject('grapes-red');
    clusterRed.scale.setScalar(0.55);
    addFloater(clusterRed, -2.85, 3.55, 0.55, { spin: 0.16, bobAmp: 0.14 });

    const clusterWhite = createWineObject('grapes-white');
    clusterWhite.scale.setScalar(0.5);
    addFloater(clusterWhite, 2.85, 3.3, 0.55, { spin: -0.13, bobAmp: 0.12, phase: 1.4 });

    const glass = createGlass('tinto');
    glass.scale.setScalar(0.5);
    addFloater(glass, 3.05, -3.65, 0.55, { bobAmp: 0.1, phase: 2.6 });

    const cork = createCork();
    cork.scale.setScalar(0.9);
    addFloater(cork, -3.05, -3.5, 0.55, { spin: 0.24, tilt: 0.22, phase: 3.4 });

    const leaf = createLeaf('green');
    leaf.scale.setScalar(0.45);
    addFloater(leaf, -3.1, -1.55, 0.55, { spin: 0.28, tilt: 0.18, phase: 0.8 });

    const dryLeaf = createLeaf('dry');
    dryLeaf.scale.setScalar(0.4);
    addFloater(dryLeaf, 3.1, 0.2, 0.55, { spin: -0.22, tilt: 0.16, phase: 4.1 });

    addFloater(createGlowSprite(0xffcf8a, 0.85), -3.12, 1.15, 0.55, { bobAmp: 0.16, phase: 0.4 });
    addFloater(createGlowSprite(0xffcf8a, 0.7), 3.12, -1.35, 0.55, { bobAmp: 0.14, phase: 2.1 });
    addFloater(createGlowSprite(0xffd88a, 0.75), 1.75, 4.0, 0.55, { bobAmp: 0.12, phase: 3.3 });
  }
  addLayer(fgLayer, 0.3, 1.7);

  // -------------------------------------------------------------------------
  // Hero: levitating official logo + cream medallion + seal + monogram
  // -------------------------------------------------------------------------
  const heroGroup = new THREE.Group();
  heroGroup.name = 'hero';
  heroGroup.position.set(0, layout.hero.centerY, HERO_Z);
  scene.add(heroGroup);

  const heroGlowMat = reg(
    new THREE.SpriteMaterial({
      map: tex('glow'),
      color: 0xffd88a,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const heroGlow = new THREE.Sprite(heroGlowMat);
  heroGlow.scale.set(4.0, 3.0, 1);
  heroGlow.position.set(0, 0, -0.35);
  heroGroup.add(heroGlow);

  // Cream paper medallion with gold rim and dark magenta inner ring.
  const medallionTex = reg(createMedallionTexture());
  const medallionMat = reg(
    new THREE.MeshStandardMaterial({
      map: medallionTex,
      color: 0x6b5c4b,
      roughness: 0.78,
      metalness: 0.04,
      emissive: 0x2a1408,
      emissiveIntensity: 0.05,
    }),
  );
  const medallionGeo = reg(new THREE.CircleGeometry(1.28, 64));
  const medallion = new THREE.Mesh(medallionGeo, medallionMat);
  medallion.position.set(0, 0, -0.08);
  heroGroup.add(medallion);

  const rimGeo = reg(new THREE.TorusGeometry(1.3, 0.055, 10, 64));
  const rim = new THREE.Mesh(rimGeo, Materials.gold());
  rim.position.set(0, 0, -0.05);
  heroGroup.add(rim);

  const innerRingGeo = reg(new THREE.TorusGeometry(1.04, 0.024, 8, 56));
  const innerRing = new THREE.Mesh(innerRingGeo, Materials.bordo());
  innerRing.position.set(0, 0, -0.045);
  heroGroup.add(innerRing);

  // Ambient golden halo ring slowly rotating.
  const haloGeo = reg(new THREE.RingGeometry(1.56, 1.72, 64));
  const haloMat = reg(
    new THREE.MeshBasicMaterial({
      color: 0xf0d9a4,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const haloRing = new THREE.Mesh(haloGeo, haloMat);
  haloRing.position.set(0, 0, -0.3);
  heroGroup.add(haloRing);

  // Official logo PNG on a levitating plane (text fallback if the load fails).
  const logoGeo = reg(new THREE.PlaneGeometry(4.6, (4.6 * 178) / 494));
  const fallbackLogoMap = reg(
    textTexture('Vino a Rodríguez', {
      width: 1024,
      height: Math.round((1024 * 178) / 494),
      fontSize: 106,
      color: '#90143b',
      sub: 'VIVÍ LA EXPERIENCIA',
      subColor: '#c9a45c',
      subSize: 46,
    }),
  );
  const logoMat = reg(
    new THREE.MeshBasicMaterial({
      map: fallbackLogoMap,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const logo = new THREE.Mesh(logoGeo, logoMat);
  logo.position.set(0, 0, 0.08);
  heroGroup.add(logo);
  loadBrandTexture('assets/brand/logo-vino-a-rodriguez.png', (texture) => {
    logoMat.map = texture;
    logoMat.needsUpdate = true;
  });

  // Soft elliptical shadow below the levitating logo.
  const shadowTex = reg(createShadowTexture());
  const shadowGeo = reg(new THREE.PlaneGeometry(3.6, 1.8));
  const shadowMat = reg(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      color: 0xffffff,
      toneMapped: false,
    }),
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.set(0, -1.38, 0.02);
  heroGroup.add(shadowMesh);

  // Circular fair seal on a cream disc that rotates and gently orbits.
  const sealGroup = new THREE.Group();
  sealGroup.position.set(1.62, -0.78, 0.22);
  heroGroup.add(sealGroup);

  const sealDiscGeo = reg(new THREE.CircleGeometry(0.5, 40));
  const sealDiscMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x6b5c4b,
      roughness: 0.72,
      metalness: 0.02,
      emissive: 0x2a1408,
      emissiveIntensity: 0.04,
    }),
  );
  const sealDisc = new THREE.Mesh(sealDiscGeo, sealDiscMat);
  sealDisc.position.z = -0.02;
  sealGroup.add(sealDisc);

  const sealFallback = reg(createFallbackSealTexture());
  const sealGeo = reg(new THREE.CircleGeometry(0.44, 40));
  const sealMat = reg(
    new THREE.MeshBasicMaterial({
      map: sealFallback,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const sealPlane = new THREE.Mesh(sealGeo, sealMat);
  sealPlane.position.z = 0.01;
  sealGroup.add(sealPlane);
  loadBrandTexture('assets/brand/sello-feria.png', (texture) => {
    sealMat.map = texture;
    sealMat.needsUpdate = true;
  });

  const sealRimGeo = reg(new THREE.TorusGeometry(0.51, 0.03, 8, 40));
  const sealRim = new THREE.Mesh(sealRimGeo, Materials.gold());
  sealGroup.add(sealRim);

  // Small VR monogram badge medallion in a corner.
  const monoGroup = new THREE.Group();
  monoGroup.position.set(-1.92, 0.62, 0.18);
  heroGroup.add(monoGroup);

  const monoDiscGeo = reg(new THREE.CircleGeometry(0.36, 32));
  const monoDiscMat = reg(
    new THREE.MeshStandardMaterial({
      color: PALETTE.crema,
      roughness: 0.65,
      metalness: 0.02,
      emissive: 0x2a1408,
      emissiveIntensity: 0.2,
    }),
  );
  const monoDisc = new THREE.Mesh(monoDiscGeo, monoDiscMat);
  monoDisc.position.z = -0.02;
  monoGroup.add(monoDisc);

  const monoFallback = reg(
    textTexture('VR', { width: 256, height: 256, fontSize: 120, color: '#90143b' }),
  );
  const monoGeo = reg(new THREE.CircleGeometry(0.3, 32));
  const monoMat = reg(
    new THREE.MeshBasicMaterial({
      map: monoFallback,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const monoPlane = new THREE.Mesh(monoGeo, monoMat);
  monoPlane.position.z = 0.01;
  monoGroup.add(monoPlane);
  loadBrandTexture('assets/brand/logo-vr.png', (texture) => {
    monoMat.map = texture;
    monoMat.needsUpdate = true;
  });

  const monoRimGeo = reg(new THREE.TorusGeometry(0.37, 0.026, 8, 32));
  const monoRim = new THREE.Mesh(monoRimGeo, Materials.gold());
  monoGroup.add(monoRim);

  // Expanding golden rings shown during attract mode.
  const attractRings = [];
  for (let i = 0; i < 3; i++) {
    const mat = reg(
      new THREE.SpriteMaterial({
        map: tex('ring'),
        color: 0xffd88a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(0, 0, 0.25);
    sprite.visible = false;
    heroGroup.add(sprite);
    attractRings.push({ sprite, mat, phase: i / 3 });
  }

  // -------------------------------------------------------------------------
  // Station cards
  // -------------------------------------------------------------------------
  const refWidth = layout.stations[0]?.width || 6.3;
  const refHeight = layout.stations[0]?.height || 1.2;
  const boardGeo = reg(new THREE.BoxGeometry(refWidth, refHeight, 0.1));
  const faceGeo = reg(new THREE.PlaneGeometry(refWidth, refHeight));
  const cards = [];

  function ownGlowSprite(color, size, opacity = 0.7) {
    const mat = reg(
      new THREE.SpriteMaterial({
        map: tex('glow'),
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(size, size, 1);
    return sprite;
  }

  function buildIllustration(kind) {
    const g = new THREE.Group();
    if (kind === 'ninja') {
      const cluster = createWineObject('grapes-red');
      cluster.scale.setScalar(0.52);
      cluster.position.set(-0.04, -0.02, 0);
      g.add(cluster);
      const slashGeo = reg(new THREE.PlaneGeometry(1.25, 0.1));
      const slashMat = reg(
        new THREE.MeshBasicMaterial({
          color: 0xffe2a0,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      const slash = new THREE.Mesh(slashGeo, slashMat);
      slash.rotation.z = 0.62;
      slash.position.set(0.06, 0.12, 0.42);
      g.add(slash);
      const glow = ownGlowSprite(0xffd88a, 1.55, 0.55);
      glow.position.set(0, 0, -0.15);
      g.add(glow);
    } else if (kind === 'harvest') {
      const basket = createBasket();
      basket.scale.setScalar(0.4);
      basket.position.set(0, -0.2, 0);
      g.add(basket);
      const apple = createWineObject('apple');
      apple.scale.setScalar(0.3);
      apple.position.set(0.16, 0.22, 0.12);
      apple.rotation.z = -0.2;
      g.add(apple);
      const cluster = createWineObject('grapes-white');
      cluster.scale.setScalar(0.3);
      cluster.position.set(-0.2, 0.24, 0.08);
      cluster.rotation.z = 0.2;
      g.add(cluster);
    } else if (kind === 'target') {
      const target = createTarget('standard');
      target.scale.setScalar(0.46);
      target.position.set(-0.08, 0.02, 0);
      g.add(target);
      const cork = createCork();
      cork.scale.setScalar(0.55);
      cork.position.set(0.34, -0.08, 0.42);
      cork.rotation.z = -0.55;
      g.add(cork);
      const glow = ownGlowSprite(0xffd88a, 1.2, 0.35);
      glow.position.set(-0.08, 0.02, -0.2);
      g.add(glow);
    } else if (kind === 'memory') {
      const backMat = reg(
        new THREE.MeshStandardMaterial({
          map: tex('cardBack'),
          roughness: 0.6,
          metalness: 0.04,
          side: THREE.DoubleSide,
        }),
      );
      const faceMat = reg(
        new THREE.MeshStandardMaterial({
          map: tex('cardFace'),
          roughness: 0.6,
          metalness: 0.04,
          side: THREE.DoubleSide,
        }),
      );
      const cardGeo = reg(new THREE.PlaneGeometry(0.34, 0.46));
      const c1 = new THREE.Mesh(cardGeo, backMat);
      c1.position.set(-0.2, 0.02, 0.05);
      c1.rotation.y = 0.32;
      g.add(c1);
      const c2 = new THREE.Mesh(cardGeo, faceMat);
      c2.position.set(0.04, 0.05, 0.1);
      c2.rotation.y = -0.2;
      g.add(c2);
      const bottle = createBottle('red');
      bottle.scale.setScalar(0.26);
      bottle.position.set(0.36, -0.02, -0.16);
      bottle.rotation.z = -0.14;
      g.add(bottle);
    } else if (kind === 'quiz') {
      const bottle = createBottle('gold');
      bottle.scale.setScalar(0.28);
      bottle.position.set(-0.16, -0.02, 0);
      bottle.rotation.z = 0.12;
      g.add(bottle);
      const corkscrew = createCorkscrew();
      corkscrew.scale.setScalar(0.44);
      corkscrew.position.set(0.28, -0.02, 0.12);
      corkscrew.rotation.z = -0.3;
      g.add(corkscrew);
      const glow = ownGlowSprite(0xffd88a, 1.5, 0.55);
      glow.position.set(0, 0.02, -0.2);
      g.add(glow);
    } else {
      const cluster = createWineObject('grapes-red');
      cluster.scale.setScalar(0.45);
      g.add(cluster);
    }
    return g;
  }

  for (let i = 0; i < GAMES.length; i++) {
    const meta = GAMES[i];
    const station = layout.stations[i] || { x: 0, y: 0, width: refWidth, height: refHeight };
    const root = new THREE.Group();
    root.position.set(station.x, station.y, CARD_Z);

    const inner = new THREE.Group();
    root.add(inner);

    const glowMat = reg(
      new THREE.SpriteMaterial({
        map: tex('glow'),
        color: meta.accent || '#d6b77a',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const glow = new THREE.Sprite(glowMat);
    glow.scale.set(refWidth * 1.0, refHeight * 1.95, 1);
    glow.position.set(0, 0, -0.12);
    inner.add(glow);

    const boardMat = reg(
      new THREE.MeshStandardMaterial({ color: 0x4a1024, roughness: 0.62, metalness: 0.08 }),
    );
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.castShadow = true;
    inner.add(board);

    const faceTex = reg(createCardTexture(meta, i));
    const faceMat = reg(
      new THREE.MeshStandardMaterial({
        map: faceTex,
        color: 0xb2a493,
        roughness: 0.74,
        metalness: 0.03,
        emissive: 0x2a0d18,
        emissiveIntensity: 0.04,
        envMapIntensity: 0.5,
      }),
    );
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.z = 0.056;
    inner.add(face);

    const illus = buildIllustration(meta.card);
    illus.position.set(refWidth * 0.355, 0, 0.62);
    inner.add(illus);

    scene.add(root);
    cards.push({
      id: meta.id,
      meta,
      index: i,
      root,
      inner,
      board,
      face,
      glowMat,
      illus,
      highlighted: false,
      phase: i * 1.31,
    });
  }

  function applyLayout(next) {
    layout = next;
    heroBaseY = layout.hero.centerY;
    const heroScale = clamp(layout.hero.width / 4.6, 0.55, 1.12);
    heroGroup.scale.setScalar(heroScale);
    for (const card of cards) {
      const s = layout.stations[card.index];
      if (!s) continue;
      card.root.position.x = s.x;
      card.root.position.y = s.y;
      card.root.position.z = CARD_Z + (card.highlighted ? 0.22 : 0);
      card.inner.scale.set(s.width / refWidth, s.height / refHeight, 1);
    }
  }
  applyLayout(layout);

  // -------------------------------------------------------------------------
  // Ambient golden particles
  // -------------------------------------------------------------------------
  const particles = new ParticleSystem({
    max: 160,
    size: 0.34,
    resources: ctx?.resources || null,
    qualityScale: ctx?.perf?.settings?.particles ?? 1,
    texture: null,
  });
  scene.add(particles.points);
  const sparkleRng = mulberry32(2026);
  const sparkleOrigin = new THREE.Vector3();
  let emitAccum = 0;

  // -------------------------------------------------------------------------
  // Highlight / focus / attract
  // -------------------------------------------------------------------------
  function setHighlight(index) {
    for (const card of cards) {
      const on = card.index === index;
      if (card.highlighted === on) continue;
      card.highlighted = on;
      gsap.killTweensOf(card.root.position);
      gsap.killTweensOf(card.root.scale);
      gsap.killTweensOf(card.glowMat);
      gsap.to(card.root.position, {
        z: CARD_Z + (on ? 0.22 : 0),
        duration: 0.24,
        ease: 'power2.out',
        overwrite: true,
      });
      gsap.to(card.root.scale, {
        x: on ? 1.025 : 1,
        y: on ? 1.025 : 1,
        z: on ? 1.025 : 1,
        duration: 0.24,
        ease: 'power2.out',
        overwrite: true,
      });
      gsap.to(card.glowMat, {
        opacity: on ? 0.5 : 0,
        duration: 0.24,
        ease: 'power2.out',
        overwrite: true,
      });
    }
  }

  function setMenuFocus(index) {
    if (index < 0 || index >= GAMES.length) return;
    focusedIndex = index;
    updatePlayLabel();
    if (!isAttractState) setHighlight(index);
  }

  function attractCaptionFor(step) {
    if (step.phase === 'station') {
      const meta = GAMES[step.index];
      return meta ? `${meta.fullTitle} · ${meta.tagline}` : '';
    }
    return `${BRAND.experience} · ${BRAND.slogan}`;
  }

  function applyAttractStep(step, animate) {
    const key = `${step.phase}:${step.index}`;
    if (key === attractStepKey) return;
    attractStepKey = key;
    attractCaption.textContent = attractCaptionFor(step);
    setHighlight(step.phase === 'station' ? step.index : -1);
    const target = attractCameraTarget(step.phase === 'station' ? step.index : -1, layout);
    gsap.killTweensOf(camState);
    gsap.to(camState, {
      x: target.x,
      y: target.y,
      z: target.z,
      lookX: 0,
      lookY: target.lookY,
      lookZ: target.lookZ,
      duration: animate ? 1.15 : 0.75,
      ease: animate ? 'power2.inOut' : 'power2.out',
      overwrite: true,
    });
  }

  function setAttract(on) {
    const next = !!on;
    if (disposed || next === isAttractState) return;
    isAttractState = next;
    attractEl.classList.toggle('is-on', next);
    footerEl.classList.toggle('is-dim', next);
    attractElapsed = 0;
    attractStepKey = '';
    if (next) {
      applyAttractStep({ phase: 'hero', index: -1 }, false);
    } else {
      attractCaption.textContent = '';
      gsap.killTweensOf(camState);
      gsap.to(camState, {
        x: 0,
        y: 0,
        z: 15,
        lookX: 0,
        lookY: 0,
        lookZ: 0,
        duration: 0.65,
        ease: 'power2.inOut',
        overwrite: true,
      });
      setHighlight(focusedIndex);
    }
  }

  // -------------------------------------------------------------------------
  // Station launch (cinematic transition)
  // -------------------------------------------------------------------------
  const schedule = ctx?.after
    ? (seconds, fn) => ctx.after(seconds, fn)
    : (seconds, fn) => setTimeout(fn, seconds * 1000);

  function activateStation(id) {
    if (launching || disposed) return;
    const meta = GAMES.find((g) => g.id === id) || GAMES[focusedIndex] || GAMES[0];
    if (!meta) return;
    launching = true;
    if (isAttractState) setAttract(false);
    try {
      ctx?.storage?.setPrefs?.({ lastGame: meta.id });
    } catch {
      /* preferences stay in memory */
    }
    ctx?.audio?.sfx?.('go');
    const idx = GAMES.indexOf(meta);
    setMenuFocus(idx);
    const card = cards[idx];
    const focusPos = card ? card.root.position : { x: 0, y: 0 };
    gsap.killTweensOf(camState);
    gsap.to(camState, {
      x: focusPos.x * 0.15,
      y: focusPos.y * 0.55,
      z: 12.1,
      lookX: 0,
      lookY: focusPos.y * 0.5,
      lookZ: 0.9,
      duration: 0.42,
      ease: 'power2.in',
      overwrite: true,
    });
    gsap.killTweensOf(fadeEl);
    gsap.to(fadeEl, { opacity: 1, duration: 0.4, ease: 'power2.in', overwrite: true });
    gsap.killTweensOf(heroGlowMat);
    gsap.to(heroGlowMat, { opacity: 1, duration: 0.14, yoyo: true, repeat: 1, ease: 'power1.out', overwrite: true });
    schedule(LAUNCH_DELAY, () => {
      if (disposed) return;
      handlers.onStartGame?.(meta.id);
    });
  }

  // -------------------------------------------------------------------------
  // Input target
  // -------------------------------------------------------------------------
  function updatePointer(p) {
    if (!p) return;
    pointer.nx = clamp(Number.isFinite(p.nx) ? p.nx : 0, -1, 1);
    pointer.ny = clamp(Number.isFinite(p.ny) ? p.ny : 0, -1, 1);
    pointer.lastTime = elapsedTotal;
  }

  function stationAtPointer(p) {
    const point = ctx.pointerToPlane(p, camera, CARD_Z);
    return hitTestStation(layout, point.x, point.y);
  }

  const target = {
    onDown(p) {
      updatePointer(p);
      if (isAttractState) {
        setAttract(false);
        return;
      }
      if (launching) return;
      const idx = stationAtPointer(p);
      if (idx < 0) return;
      ctx?.audio?.sfx?.('button');
      setMenuFocus(idx);
      const card = cards[idx];
      if (card) {
        gsap.killTweensOf(card.root.scale);
        gsap.to(card.root.scale, {
          keyframes: [
            { x: 0.97, y: 0.97, z: 0.97, duration: 0.06 },
            { x: 1.03, y: 1.03, z: 1.03, duration: 0.09 },
            { x: 1.025, y: 1.025, z: 1.025, duration: 0.1 },
          ],
          overwrite: true,
        });
      }
      activateStation(GAMES[idx].id);
    },
    onMove(p) {
      updatePointer(p);
    },
    onHover(p) {
      updatePointer(p);
      if (isAttractState || launching) return;
      const idx = stationAtPointer(p);
      if (idx >= 0) setMenuFocus(idx);
    },
    onUp() {},
  };

  // -------------------------------------------------------------------------
  // Update loop
  // -------------------------------------------------------------------------
  const offScratch = { x: 0, y: 0 };

  function updateHero(dt, elapsed) {
    const bob = Math.sin(elapsed * 0.9) * 0.07;
    parallaxOffset(smoothNx, smoothNy, 0.16, 1.0, offScratch);
    heroGroup.position.x = offScratch.x;
    heroGroup.position.y = heroBaseY + bob + offScratch.y;
    heroGroup.position.z = HERO_Z;

    logo.rotation.y = Math.sin(elapsed * 0.5) * 0.07;
    logo.rotation.z = Math.sin(elapsed * 0.7) * 0.012;
    const breathe = 1 + Math.sin(elapsed * 0.55) * 0.012;
    logo.scale.set(breathe, breathe, 1);

    haloRing.rotation.z += dt * 0.16;

    sealGroup.position.x = 1.62 + Math.sin(elapsed * 0.5) * 0.12;
    sealGroup.position.y = -0.78 + Math.cos(elapsed * 0.45) * 0.06;
    sealPlane.rotation.z += dt * 0.28;

    shadowMesh.position.y = -1.38 - bob * 0.25;
    shadowMesh.scale.setScalar(1 - bob * 0.18);

    if (!launching) {
      const rate = isAttractState ? 3.2 : 1.05;
      const base = isAttractState ? 0.78 : 0.68;
      const amp = isAttractState ? 0.22 : 0.12;
      heroGlowMat.opacity = base + Math.sin(elapsed * rate) * amp;
    }
    const gs = Math.sin(elapsed * 0.8);
    heroGlow.scale.set(5.8 + gs * 0.12, 4.4 + gs * 0.1, 1);

    monoGroup.rotation.z = Math.sin(elapsed * 0.68 + 0.5) * 0.05;

    attractBlend = damp(attractBlend, isAttractState ? 1 : 0, 3.2, dt);
    for (const ring of attractRings) {
      const active = attractBlend > 0.01;
      ring.sprite.visible = active;
      if (!active) continue;
      const cycle = (((elapsed * 0.55 + ring.phase) % 1) + 1) % 1;
      const s = 3.0 + cycle * 4.2;
      ring.sprite.scale.set(s, s, 1);
      ring.mat.opacity = (1 - cycle) * 0.55 * attractBlend;
    }
  }

  function applyCamera(elapsed) {
    const swayX = Math.sin(elapsed * 0.23) * 0.12;
    const swayY = Math.sin(elapsed * 0.31) * 0.08;
    camera.position.set(
      camState.x + swayX + smoothNx * 0.18,
      camState.y + swayY - smoothNy * 0.1,
      camState.z,
    );
    camera.lookAt(
      camState.lookX + smoothNx * 0.28,
      camState.lookY + smoothNy * 0.12,
      camState.lookZ,
    );
  }

  function update(dt, elapsed) {
    if (disposed) return;
    elapsedTotal += dt;

    // Parallax smoothing with automatic drift when idle.
    const idleTime = elapsedTotal - pointer.lastTime;
    const idleMix = clamp((idleTime - 2.2) / 1.6, 0, 1);
    const driftNx = Math.sin(elapsedTotal * 0.23) * 0.55;
    const driftNy = Math.cos(elapsedTotal * 0.19) * 0.42;
    const wantNx = lerp(pointer.nx, driftNx, idleMix);
    const wantNy = lerp(pointer.ny, driftNy, idleMix);
    smoothNx = damp(smoothNx, wantNx, 2.4, dt);
    smoothNy = damp(smoothNy, wantNy, 2.4, dt);

    for (const layerEntry of layers) {
      parallaxOffset(smoothNx, smoothNy, layerEntry.strength, layerEntry.factor, offScratch);
      layerEntry.group.position.x = layerEntry.baseX + offScratch.x;
      layerEntry.group.position.y = layerEntry.baseY + offScratch.y;
    }

    if (isAttractState) {
      attractElapsed += dt;
      const step = attractSequence(attractElapsed, ATTRACT_DWELL, GAMES.length);
      applyAttractStep(step, true);
    }

    updateHero(dt, elapsed);

    for (const card of cards) {
      const speed = (card.highlighted ? 1.7 : 1) * (isAttractState ? 1.35 : 1);
      const amp = card.highlighted ? 0.06 : 0.042;
      card.illus.position.y = Math.sin(elapsed * 1.25 * speed + card.phase) * amp;
      card.illus.rotation.y = Math.sin(elapsed * 0.65 * speed + card.phase) * 0.26;
      card.illus.rotation.z = Math.sin(elapsed * 0.85 * speed + card.phase * 1.3) * 0.03;
    }

    for (const f of floaters) {
      f.obj.position.y = f.baseY + Math.sin(elapsed * f.bobSpeed + f.phase) * f.bobAmp;
      f.obj.position.x = f.baseX + Math.sin(elapsed * f.bobSpeed * 0.6 + f.phase) * 0.05;
      if (f.spin) f.obj.rotation.y += dt * f.spin;
      if (f.tilt) f.obj.rotation.z = Math.sin(elapsed * 0.6 + f.phase) * f.tilt;
    }

    starLayer.userData.stars.rotation.z = elapsed * 0.008;
    const bulbGlowMat = midLayer.userData.bulbGlowMat;
    if (bulbGlowMat) bulbGlowMat.opacity = 0.65 + Math.sin(elapsed * 1.4) * 0.12;

    keyLight.intensity = 2.1 + Math.sin(elapsed * 0.7) * 0.16;
    rimMagenta.intensity = 1.35 + Math.sin(elapsed * 0.9 + 1.2) * 0.22;
    rimGold.intensity = 1.25 + Math.sin(elapsed * 0.75 + 2.4) * 0.2;
    heroPoint.intensity = 38 + Math.sin(elapsed * 1.1) * 7;

    emitAccum += dt;
    while (emitAccum >= 0.07) {
      emitAccum -= 0.07;
      const r1 = sparkleRng();
      const r2 = sparkleRng();
      const r3 = sparkleRng();
      sparkleOrigin.set(-3.1 + r1 * 6.2, -4.4 + r2 * 5.6, -1.5 + r3 * 4.0);
      particles.burst(sparkleOrigin, {
        count: 1,
        colors: [0xffd88a, 0xf0d9a4, 0xffe8c0],
        speedMin: 0.08,
        speedMax: 0.35,
        lifeMin: 2.2,
        lifeMax: 4.4,
        gravity: 0.22,
        drag: 0.12,
        spread: 0.5,
        intensity: 0.85,
        upward: 1,
      });
    }
    particles.update(dt);

    applyCamera(elapsed);
  }

  // -------------------------------------------------------------------------
  // World
  // -------------------------------------------------------------------------
  const world = {
    scene,
    camera,
    bloom: true,
    bloomStrength: 1.15,
    environmentIntensity: 0.5,
    update,
    onResize() {
      if (disposed) return;
      camera.position.set(0, 0, 15);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const bounds = ctx?.bounds ? ctx.bounds(0) : planeBounds(camera, 0);
      applyLayout(computeMenuLayout(bounds, GAMES.length));
      applyCamera(elapsedTotal);
    },
    onQuality(level, settings) {
      if (disposed) return;
      keyLight.castShadow = !!settings?.shadows;
      const size = level <= 1 ? 1024 : 512;
      if (keyLight.shadow.mapSize.x !== size) {
        keyLight.shadow.mapSize.set(size, size);
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose?.();
          keyLight.shadow.map = null;
        }
      }
      particles.qualityScale = settings?.particles ?? 1;
    },
  };

  // -------------------------------------------------------------------------
  // Refresh / dispose
  // -------------------------------------------------------------------------
  async function refresh() {
    try {
      await ctx?.score?.refresh?.();
    } catch {
      /* keep cached bests */
    }
    if (disposed) return;
    for (const meta of GAMES) {
      const b = bestValues.get(meta.id);
      if (b) b.textContent = formatScore(ctx?.score?.getBest?.(meta.id) ?? 0);
    }
    if (recordValue) recordValue.textContent = formatScore(ctx?.score?.getTotalBest?.() ?? 0);
    updateSoundLabel(ctx?.audio?.enabled !== false);
    updatePlayLabel();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    gsap.killTweensOf(camState);
    gsap.killTweensOf(heroGlowMat);
    gsap.killTweensOf(fadeEl);
    for (const card of cards) {
      gsap.killTweensOf(card.root.position);
      gsap.killTweensOf(card.root.scale);
      gsap.killTweensOf(card.glowMat);
    }
    try {
      layer.remove();
    } catch {
      /* already detached */
    }
    while (scene.children.length) scene.remove(scene.children[0]);
    try {
      particles.dispose();
    } catch {
      /* already disposed */
    }
    for (const res of own) {
      try {
        res.dispose?.();
      } catch {
        /* already disposed */
      }
    }
    own.length = 0;
  }

  // Initial focus highlight, caption and footer scores.
  setHighlight(focusedIndex);
  refresh();

  return {
    world,
    target,
    get isAttract() {
      return isAttractState;
    },
    setAttract,
    refresh,
    dispose,
  };
}
