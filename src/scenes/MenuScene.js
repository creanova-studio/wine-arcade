import * as THREE from 'three';
import { gsap } from 'gsap';
import { GAMES } from '../games/index.js';
import {
  Materials,
  tex,
  createWineObject,
  createBottle,
  createCork,
  createCorkscrew,
  createBarrel,
  createCrate,
  createLeaf,
  createVinePost,
  createTarget,
  createBasket,
  createLantern,
  createWineCart,
} from '../objects/models.js';
import { PALETTE, BRAND, speckle, textTexture } from '../objects/textures.js';
import { ParticleSystem } from '../effects/ParticleSystem.js';
import { clamp, lerp, damp, mulberry32, planeBounds, formatScore } from '../core/utils.js';
import {
  computeMenuLayout,
  computeHeroLayout,
  hitTestStation,
  parallaxOffset,
  normalizeMenuView,
  wrapCountLines,
  backdropCoverScale,
  heroLogoFit,
  rankingRows,
  resolveRankingGame,
  progressLabel,
  playedScoreLabel,
} from './menuLogic.js';
import { stationCardState } from '../core/session.js';
import { DEFAULT_NAME } from '../ui/playerName.js';

const BG_COLOR = 0x0b0420;
const CARD_Z = 0.9;
const HERO_Z = 1.6;
const DEFAULT_GAME_ID = 'grape-ninja';
const LAUNCH_DELAY = 0.45;
// Backdrop panorama design widths in world units at their own depth. On wide
// viewports they scale horizontally only when the visible plane exceeds them
// (backdropCoverScale), so 16:9 shows the panorama without stretching. The
// rendered plane heights cover the full visible frustum so no dark side bands
// or letterbox bars appear at any aspect.
const HILLS_DESIGN_WIDTH = 44;
// Feria panorama design (2048x768): fixed 24-unit world width at its depth,
// uniform scaling via backdropCoverScale, ground line anchored in world space.
const FERIA_DESIGN_WIDTH = 24;
const FERIA_ASPECT = 2048 / 768;
const FERIA_Z = -8.5;
const FERIA_GROUND_FRAC = 556 / 768;
const FERIA_GROUND_Y = -3.6;
const STAR_MAX_COUNT = 420;
const STAR_MIN_COUNT = 60;
// Menu ambient sparkle burst options reused by update() to avoid allocations.
const SPARKLE_BURST = {
  count: 1,
  colors: [0xffd88a, 0xf0d9a4, 0xffe8c0, 0xff9fbf, 0xd6ee9a],
  speedMin: 0.06,
  speedMax: 0.3,
  lifeMin: 2.4,
  lifeMax: 4.8,
  gravity: 0.16,
  drag: 0.12,
  spread: 0.7,
  intensity: 0.95,
  upward: 1,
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

function createCardTexture(meta, index, state = null) {
  const played = !!state?.played;
  const score = played ? Math.max(0, Math.round(Number(state?.score) || 0)) : 0;
  // 1536×320 design units rendered at 2048×427 (crisp at 4K totems and sharp
  // at the 1080×1920 kiosk); drawing coordinates stay in design units.
  const W = 1536;
  const H = 320;
  const CW = 2048;
  const CH = Math.round((CW * H) / W);
  const [c, ctx] = makeCanvas(CW, CH);
  ctx.scale(CW / W, CH / H);
  // Vivid cream paper (open stations) or muted grey parchment (played
  // stations) with a warm top-left sheen, deeper toward the bottom.
  const paper = ctx.createLinearGradient(0, 0, W * 0.6, H);
  if (played) {
    paper.addColorStop(0, '#DCD4C8');
    paper.addColorStop(0.55, '#C9BFB0');
    paper.addColorStop(1, '#B4A796');
  } else {
    paper.addColorStop(0, '#FBEFD8');
    paper.addColorStop(0.55, '#F1DEBD');
    paper.addColorStop(1, '#DFC69D');
  }
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(520, 60, 30, 620, 150, 900);
  if (played) {
    g.addColorStop(0, 'rgba(255,252,246,0.45)');
    g.addColorStop(0.62, 'rgba(214,202,186,0)');
    g.addColorStop(1, 'rgba(74,48,54,0.26)');
  } else {
    g.addColorStop(0, 'rgba(255,253,244,0.85)');
    g.addColorStop(0.62, 'rgba(246,231,205,0)');
    g.addColorStop(1, 'rgba(176,122,34,0.2)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  speckle(ctx, W, H, 101 + index * 17, 420, played ? 0.05 : 0.085);
  if (played) {
    // Cool desaturating wash so played cards read as completed at a glance.
    ctx.fillStyle = 'rgba(66, 42, 52, 0.12)';
    ctx.fillRect(0, 0, W, H);
  }

  // Double border: bold gold rim + vivid magenta inner rule (muted on played).
  ctx.strokeStyle = played ? '#B79A63' : '#E0A93F';
  ctx.lineWidth = 9;
  roundRectPath(ctx, 10, 10, W - 20, H - 20, 32);
  ctx.stroke();
  ctx.strokeStyle = played ? '#8E5566' : '#B3123F';
  ctx.lineWidth = 3.4;
  roundRectPath(ctx, 27, 27, W - 54, H - 54, 24);
  ctx.stroke();
  ctx.strokeStyle = played ? 'rgba(248,242,232,0.42)' : 'rgba(255,246,228,0.65)';
  ctx.lineWidth = 2;
  roundRectPath(ctx, 38, 38, W - 76, H - 76, 20);
  ctx.stroke();

  // Magenta accent bar on the left with gold core line and diamond ends.
  const bar = ctx.createLinearGradient(0, 48, 0, H - 48);
  if (played) {
    bar.addColorStop(0, '#9A556B');
    bar.addColorStop(0.55, '#7C3B52');
    bar.addColorStop(1, '#54243A');
  } else {
    bar.addColorStop(0, '#D21E53');
    bar.addColorStop(0.55, '#B3123F');
    bar.addColorStop(1, '#6D0D2B');
  }
  ctx.fillStyle = bar;
  roundRectPath(ctx, 54, 52, 24, H - 104, 11);
  ctx.fill();
  ctx.strokeStyle = played ? 'rgba(232,214,178,0.45)' : 'rgba(255,214,138,0.7)';
  ctx.lineWidth = 2.4;
  roundRectPath(ctx, 60, 62, 12, H - 124, 6);
  ctx.stroke();
  ctx.fillStyle = played ? '#B79A63' : '#E0A93F';
  for (const dy of [48, H - 48]) {
    ctx.save();
    ctx.translate(66, dy);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
  }

  // Illustration medallion watermark behind the floating 3D object.
  const mx = W - 228;
  const my = H / 2;
  const halo = ctx.createRadialGradient(mx, my, 20, mx, my, 132);
  halo.addColorStop(0, played ? 'rgba(250,246,238,0.62)' : 'rgba(255,250,236,0.92)');
  halo.addColorStop(0.72, played ? 'rgba(208,190,162,0.35)' : 'rgba(240,210,150,0.45)');
  halo.addColorStop(1, played ? 'rgba(150,126,98,0.12)' : 'rgba(224,169,63,0.12)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(mx, my, 126, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = played ? 'rgba(183,154,99,0.6)' : 'rgba(224,169,63,0.85)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(mx, my, 118, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = played ? 'rgba(142,85,102,0.45)' : 'rgba(179,18,63,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(mx, my, 100, 0, Math.PI * 2);
  ctx.stroke();
  // tiny gold dots around the ring
  ctx.fillStyle = played ? 'rgba(142,85,102,0.4)' : 'rgba(179,18,63,0.55)';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(mx + Math.cos(a) * 109, my + Math.sin(a) * 109, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  // Kicker with gold rule above.
  ctx.fillStyle = played ? '#7E6A5C' : '#B07A22';
  ctx.fillRect(108, 46, 58, 5);
  ctx.font = 'bold 27px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`ESTACIÓN ${String(index + 1).padStart(2, '0')}`, 108, 80, 720);

  // Title: deep bordo serif with a subtle cream lift shadow.
  ctx.fillStyle = played ? 'rgba(250,245,236,0.5)' : 'rgba(255,246,228,0.85)';
  ctx.font = 'bold 66px Georgia, "Times New Roman", serif';
  ctx.fillText(meta.title, 107, 141, played ? 760 : 1030);
  ctx.fillStyle = played ? '#5B4A4C' : '#580C24';
  ctx.fillText(meta.title, 105, 139, played ? 760 : 1030);

  // Subtitle amber italic + thin gold divider rule.
  ctx.fillStyle = played ? '#7C6C5C' : '#A56B18';
  ctx.font = 'italic 32px Georgia, "Times New Roman", serif';
  ctx.fillText(meta.subtitle || '', 108, 180, 1020);
  ctx.strokeStyle = played ? 'rgba(183,154,99,0.65)' : 'rgba(224,169,63,0.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(108, 195);
  ctx.lineTo(108 + 880, 195);
  ctx.stroke();

  if (played) {
    // JUGADO badge (top-right, clear of the 3D illustration medallion).
    const bx = 892;
    const by = 44;
    const bw = 272;
    const bh = 70;
    const badge = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    badge.addColorStop(0, '#D62156');
    badge.addColorStop(0.55, '#B3123F');
    badge.addColorStop(1, '#7A0D32');
    ctx.fillStyle = badge;
    roundRectPath(ctx, bx, by, bw, bh, 20);
    ctx.fill();
    ctx.strokeStyle = '#E8C680';
    ctx.lineWidth = 4;
    roundRectPath(ctx, bx, by, bw, bh, 20);
    ctx.stroke();
    ctx.fillStyle = '#FFF3DC';
    ctx.textAlign = 'center';
    ctx.font = 'bold 38px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('JUGADO', bx + bw / 2, by + bh / 2 + 14, bw - 24);

    // Obtained score pill replacing the description.
    const px = 108;
    const py = 202;
    const pw = 640;
    const ph = 88;
    const pill = ctx.createLinearGradient(px, py, px, py + ph);
    pill.addColorStop(0, '#F9F0DC');
    pill.addColorStop(0.55, '#EBD8AE');
    pill.addColorStop(1, '#D6B978');
    ctx.fillStyle = pill;
    roundRectPath(ctx, px, py, pw, ph, 44);
    ctx.fill();
    ctx.strokeStyle = '#B3123F';
    ctx.lineWidth = 5;
    roundRectPath(ctx, px, py, pw, ph, 44);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#B3123F';
    ctx.font = 'bold 44px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(playedScoreLabel(score), px + 38, py + 58, pw - 76);
  } else {
    // Description in deep ink so it reads from across the fairground.
    const lineCount = wrapCountLines(meta.description, 60);
    const descSize = lineCount <= 2 ? 29 : 25;
    const descStart = lineCount <= 2 ? 231 : 224;
    const descStep = lineCount <= 2 ? 32 : 27;
    ctx.fillStyle = '#421526';
    ctx.font = `${descSize}px "Segoe UI", system-ui, sans-serif`;
    const lines = wrapLines(meta.description, 60).slice(0, 3);
    lines.forEach((ln, i) => ctx.fillText(ln, 108, descStart + i * descStep, 1040));
  }

  return canvasTexture(c);
}

function createFallbackLogoTexture() {
  const W = 1024;
  const H = Math.round((W * 178) / 494);
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const cx = W / 2;
  const mainY = H * 0.44;
  ctx.font = 'bold 112px Georgia, "Times New Roman", serif';
  // Dark bordo drop shadow + thick bordo outline + bright cream/ivory-gold fill
  // so the text fallback matches the regenerated brand lockup contrast.
  ctx.shadowColor = 'rgba(12, 2, 8, 0.9)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 7;
  ctx.strokeStyle = '#2a0714';
  ctx.lineWidth = 22;
  ctx.strokeText('Vino a Rodríguez', cx, mainY);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeText('Vino a Rodríguez', cx, mainY);
  const fill = ctx.createLinearGradient(0, mainY - 72, 0, mainY + 72);
  fill.addColorStop(0, '#fffcee');
  fill.addColorStop(0.55, '#ffefc8');
  fill.addColorStop(1, '#f6db9c');
  ctx.fillStyle = fill;
  ctx.fillText('Vino a Rodríguez', cx, mainY);
  ctx.font = 'italic 46px Georgia, "Times New Roman", serif';
  ctx.strokeStyle = '#2a0714';
  ctx.lineWidth = 10;
  ctx.strokeText('VIVÍ LA EXPERIENCIA', cx, H * 0.78);
  ctx.fillStyle = '#ffd27a';
  ctx.fillText('VIVÍ LA EXPERIENCIA', cx, H * 0.78);
  return canvasTexture(c);
}

function createMedallionTexture() {
  const [c, ctx] = makeCanvas(1024, 1024);
  ctx.scale(2, 2);
  // Quiet, deep bordo face: the bright cream lockup sits on a calm dark plate
  // instead of a lit center so the letters never blend into the disc.
  const g = ctx.createRadialGradient(256, 226, 20, 256, 256, 304);
  g.addColorStop(0, '#360f20');
  g.addColorStop(0.5, '#220714');
  g.addColorStop(0.84, '#14040b');
  g.addColorStop(1, '#0b0206');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  speckle(ctx, 512, 512, 211, 520, 0.1);
  // Calmed sunburst: the same rays stay as a quiet texture but sit far below
  // the wordmark luminance so they never compete with the lettering.
  ctx.save();
  ctx.translate(256, 256);
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    ctx.strokeStyle = i % 2 ? 'rgba(255,205,130,0.018)' : 'rgba(224,169,63,0.03)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 118, Math.sin(a) * 118);
    ctx.lineTo(Math.cos(a) * 246, Math.sin(a) * 246);
    ctx.stroke();
  }
  ctx.restore();
  // Soft dark bordo plate directly behind the lockup (no bright center wash):
  // the wordmark gets a uniform, low-luminance field to pop from.
  ctx.save();
  ctx.translate(256, 256);
  ctx.scale(1, 0.56);
  const core = ctx.createRadialGradient(0, 0, 18, 0, 0, 232);
  core.addColorStop(0, 'rgba(6,1,4,0.34)');
  core.addColorStop(0.7, 'rgba(6,1,4,0.14)');
  core.addColorStop(1, 'rgba(6,1,4,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, 232, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Bright double gold rim + dotted halo ring for separation.
  ctx.strokeStyle = 'rgba(255,214,138,0.9)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(256, 256, 216, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(224,169,63,0.7)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(256, 256, 230, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,190,130,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(256, 256, 186, 0, Math.PI * 2);
  ctx.stroke();
  // Dotted gold halo ring.
  ctx.fillStyle = 'rgba(255,214,138,0.82)';
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(256 + Math.cos(a) * 201, 256 + Math.sin(a) * 201, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Inner rim shade anchors the medallion edge.
  const edgeShade = ctx.createRadialGradient(256, 256, 200, 256, 256, 256);
  edgeShade.addColorStop(0, 'rgba(10,2,8,0)');
  edgeShade.addColorStop(1, 'rgba(10,2,8,0.55)');
  ctx.fillStyle = edgeShade;
  ctx.fillRect(0, 0, 512, 512);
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

function createGarlandGlintTexture() {
  const [c, ctx] = makeCanvas(64, 64);
  ctx.clearRect(0, 0, 64, 64);
  ctx.translate(32, 32);
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 16);
  core.addColorStop(0, 'rgba(255,251,234,1)');
  core.addColorStop(0.32, 'rgba(255,226,154,0.62)');
  core.addColorStop(1, 'rgba(255,196,104,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  const drawSpikes = (len, width, alpha) => {
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      const grad = ctx.createLinearGradient(0, 0, len, 0);
      grad.addColorStop(0, `rgba(255,248,224,${alpha})`);
      grad.addColorStop(1, 'rgba(255,220,150,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -width);
      ctx.lineTo(len, 0);
      ctx.lineTo(0, width);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  };
  drawSpikes(30, 1.6, 0.95);
  drawSpikes(17, 2.5, 0.5);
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
  // No brown fog wash: depth separation comes from the designed layer values
  // (indigo sky → plum hills → vivid feria → gold props → green foreground).
  scene.fog = null;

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
  let attractBlend = 0;
  let elapsedTotal = 0;
  let heroBaseY = 0;
  let stationLayout = computeMenuLayout(planeBounds(camera, 0), GAMES.length);
  let heroLayout = computeHeroLayout(planeBounds(camera, 0));
  let layout = stationLayout;
  let currentView = 'hero';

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

  const playerNameEl = domEl('b', { class: 'menu-player-name', text: DEFAULT_NAME });
  const playerTotalEl = domEl('b', { class: 'menu-player-total', text: '0' });
  const playerProgressLabelEl = domEl('span', { class: 'menu-player-progress-label', text: 'JUGADAS' });
  const playerProgressEl = domEl('b', { class: 'menu-player-progress', text: '0/5' });
  const playerProgressWrap = domEl('span', { class: 'menu-player-progress-wrap' }, [
    playerProgressLabelEl,
    playerProgressEl,
  ]);
  const playerChip = domEl('div', { class: 'menu-player-chip is-guest' }, [
    domEl('span', { class: 'menu-player-label', text: 'JUGADOR' }),
    playerNameEl,
    playerProgressWrap,
    domEl('span', { class: 'menu-player-total-wrap' }, [
      domEl('span', { class: 'menu-player-total-label', text: 'TOTAL' }),
      playerTotalEl,
    ]),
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
  const playBtn = domEl('button', {
    class: 'menu-play btn btn-gold pe',
    type: 'button',
    text: 'JUGAR',
    onclick: () => {
      ctx?.audio?.sfx?.('button');
      if (isAttractState) setAttract(false);
      if (typeof handlers.onPlay === 'function') handlers.onPlay();
      else {
        const meta = GAMES[focusedIndex] || GAMES[0];
        if (meta) activateStation(meta.id);
      }
    },
  });
  const heroActionsEl = domEl('div', { class: 'menu-hero-actions' }, [playBtn]);
  const actionsEl = domEl('div', { class: 'menu-actions' }, [recordsBtn, soundBtn]);
  const footerEl = domEl('div', { class: 'menu-footer' }, [playerChip, actionsEl]);
  // Hero start-screen ranking: per-game leaderboard with station tabs (S1).
  let selectedGameId = resolveRankingGame(GAMES, DEFAULT_GAME_ID);
  const rankingTabButtons = [];
  const rankingTabsEl = domEl('div', {
    class: 'menu-ranking-tabs',
    role: 'tablist',
    'aria-label': 'Elegí una estación para ver su ranking',
  });
  for (const game of GAMES) {
    const tab = domEl('button', {
      class: 'menu-ranking-tab',
      type: 'button',
      'data-game-id': game.id,
      'aria-pressed': 'false',
      text: game.shortTitle || game.title || game.id,
      onclick: () => {
        ctx?.audio?.sfx?.('button');
        selectRankingGame(game.id);
      },
    });
    rankingTabButtons.push({ gameId: game.id, node: tab });
    rankingTabsEl.append(tab);
  }
  const heroRankingEl = domEl('div', {
    class: 'hero-ranking',
    role: 'list',
    'aria-label': 'Ranking de jugadores',
  });
  const rankingEl = domEl('div', { class: 'menu-ranking' }, [
    domEl('div', { class: 'menu-ranking-title', text: 'RANKING' }),
    rankingTabsEl,
    heroRankingEl,
  ]);
  syncRankingTabs();

  layer.classList.add('view-hero');
  layer.dataset.view = 'hero';
  layer.append(header, tagWrap, fadeEl, attractEl, rankingEl, heroActionsEl, footerEl);
  root.append(layer);

  function updateSoundLabel(on) {
    const enabled = !!on;
    soundText.textContent = `SONIDO: ${enabled ? 'SÍ' : 'NO'}`;
    soundIcon.classList.toggle('is-off', !enabled);
    soundBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }

  updateSoundLabel(ctx?.audio?.enabled !== false);

  // -------------------------------------------------------------------------
  // Lights
  // -------------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight(0xffd9b0, 0x24102e, 0.36);
  scene.add(hemi);

  const initialQuality = ctx?.perf?.settings || {};
  const keyLight = new THREE.DirectionalLight(0xffe4bc, 0.95);
  keyLight.position.set(4.5, 8, 11);
  keyLight.target.position.set(0, 0.5, 0);
  keyLight.castShadow = !!initialQuality.shadows;
  const initialShadowSize = initialQuality.shadowSize || 1024;
  keyLight.shadow.mapSize.set(initialShadowSize, initialShadowSize);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 42;
  keyLight.shadow.camera.left = -8;
  keyLight.shadow.camera.right = 8;
  keyLight.shadow.camera.top = 11;
  keyLight.shadow.camera.bottom = -11;
  keyLight.shadow.bias = -0.0006;
  scene.add(keyLight, keyLight.target);

  const rimMagenta = new THREE.DirectionalLight(0xc8205a, 0.48);
  rimMagenta.position.set(-7, 3.5, -4);
  rimMagenta.target.position.set(0, 0, 0);
  scene.add(rimMagenta, rimMagenta.target);

  const rimGold = new THREE.DirectionalLight(0xffb85c, 0.44);
  rimGold.position.set(7, 2.5, -3);
  rimGold.target.position.set(0, 0, 0);
  scene.add(rimGold, rimGold.target);

  const heroPoint = new THREE.PointLight(0xffcf8a, 10, 14, 2);
  heroPoint.position.set(0, 3.2, 4.2);
  scene.add(heroPoint);

  // -------------------------------------------------------------------------
  // Parallax backdrop layers (T7 complete redesign)
  // Depth/value order:
  //   sky gradient + stars (z -18) -> moon/rays/haze (z -15) -> far rolling
  //   hills (z -12) -> near vineyard hills (z -10.2) -> feria stalls/gazebo
  //   panorama + practical glows (z -8.5) -> timber trellis, banner and warm
  //   lights (z -6.5) -> anchored harvest props with contact shadows
  //   (z -5..-3.4) -> leaf framing at the screen edges (z 0.6).
  // Every plane is fitted to the live camera bounds at its own depth on
  // resize, so 16:9 / 21:9 / square never show dark side bands or letterbox.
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

  function backdropGlow(color, size, opacity = 0.6) {
    const mat = reg(
      new THREE.SpriteMaterial({
        map: tex('glow'),
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(size, size, 1);
    return sprite;
  }

  // 1. Twilight sky gradient + multi-colour star field.
  const skyLayer = new THREE.Group();
  const skyMesh = new THREE.Mesh(
    reg(new THREE.PlaneGeometry(1, 1)),
    reg(
      new THREE.MeshBasicMaterial({
        map: tex('menuSky'),
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    ),
  );
  skyMesh.position.z = -18;
  skyMesh.renderOrder = -20;
  skyMesh.frustumCulled = false;
  skyLayer.add(skyMesh);

  const starPositions = new Float32Array(STAR_MAX_COUNT * 3);
  const starColors = new Float32Array(STAR_MAX_COUNT * 3);
  {
    const starRng = mulberry32(7331);
    const swatches = [
      [1.0, 0.94, 0.82],
      [1.0, 0.82, 0.55],
      [1.0, 0.62, 0.72],
      [0.78, 0.86, 1.0],
    ];
    for (let i = 0; i < STAR_MAX_COUNT; i++) {
      starPositions[i * 3] = (starRng() - 0.5) * 68;
      starPositions[i * 3 + 1] = -2.5 + starRng() * 16.5;
      starPositions[i * 3 + 2] = -17.2 + starRng() * 2.4;
      const c = swatches[Math.floor(starRng() * swatches.length)];
      const b = 0.55 + starRng() * 0.45;
      starColors[i * 3] = c[0] * b;
      starColors[i * 3 + 1] = c[1] * b;
      starColors[i * 3 + 2] = c[2] * b;
    }
  }
  const starGeo = reg(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starMat = reg(
    new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.14,
      map: tex('glow'),
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      fog: false,
      toneMapped: false,
    }),
  );
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -19;
  skyLayer.add(stars);
  addLayer(skyLayer, 0.1, 0.28);

  // 2. Harvest moon + god rays + horizon haze.
  const celestialLayer = new THREE.Group();
  const moonMesh = new THREE.Mesh(
    reg(new THREE.CircleGeometry(1.15, 48)),
    reg(
      new THREE.MeshBasicMaterial({
        map: tex('menuMoon'),
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    ),
  );
  moonMesh.position.set(3.0, 6.2, -15);
  moonMesh.renderOrder = -15;
  celestialLayer.add(moonMesh);

  // Soft crater relief gives the moon texture without a new texture or post pass.
  const moonCraterSpecs = [
    [-0.42, 0.49, 0.08],
    [0.22, 0.56, 0.055],
    [0.58, 0.29, 0.073],
    [-0.71, 0.1, 0.06],
    [-0.15, 0.16, 0.1],
    [0.34, -0.06, 0.065],
    [-0.43, -0.3, 0.07],
    [0.63, -0.41, 0.052],
    [0.02, -0.57, 0.065],
  ];
  const moonCraterFill = new THREE.InstancedMesh(
    reg(new THREE.CircleGeometry(0.56, 14)),
    reg(
      new THREE.MeshBasicMaterial({
        color: 0x704b36,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    ),
    moonCraterSpecs.length,
  );
  const moonCraterRims = new THREE.InstancedMesh(
    reg(new THREE.RingGeometry(0.62, 1, 16)),
    reg(
      new THREE.MeshBasicMaterial({
        color: 0xf2ce8f,
        transparent: true,
        opacity: 0.19,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    ),
    moonCraterSpecs.length,
  );
  const craterMatrix = new THREE.Matrix4();
  const craterPosition = new THREE.Vector3();
  const craterQuaternion = new THREE.Quaternion();
  const craterScale = new THREE.Vector3();
  for (const [i, [x, y, radius]] of moonCraterSpecs.entries()) {
    craterPosition.set(3.0 + x, 6.2 + y, -14.97);
    craterScale.set(radius, radius, 1);
    craterMatrix.compose(craterPosition, craterQuaternion, craterScale);
    moonCraterFill.setMatrixAt(i, craterMatrix);
    craterPosition.z = -14.96;
    craterMatrix.compose(craterPosition, craterQuaternion, craterScale);
    moonCraterRims.setMatrixAt(i, craterMatrix);
    craterPosition.z = -14.97;
  }
  moonCraterFill.instanceMatrix.needsUpdate = true;
  moonCraterRims.instanceMatrix.needsUpdate = true;
  moonCraterFill.renderOrder = -14.8;
  moonCraterRims.renderOrder = -14.7;
  celestialLayer.add(moonCraterFill, moonCraterRims);

  const moonHalo = backdropGlow(0xffc46a, 4.0, 0.3);
  moonHalo.position.set(3.0, 6.2, -15.2);
  moonHalo.renderOrder = -16;
  celestialLayer.add(moonHalo);
  const moonHaloWide = backdropGlow(0xd6527e, 8.8, 0.08);
  moonHaloWide.position.set(3.0, 6.2, -15.3);
  moonHaloWide.renderOrder = -17;
  celestialLayer.add(moonHaloWide);

  const rays = [];
  const rayDefs = [
    { color: 0xffd79a, opacity: 0.13, w: 3.8, h: 12, dx: -1.8, dy: -4.0, rot: -0.52 },
    { color: 0xffb06a, opacity: 0.08, w: 2.4, h: 10, dx: -0.4, dy: -3.4, rot: -0.34 },
    { color: 0xe25a8c, opacity: 0.06, w: 2.0, h: 9, dx: -2.6, dy: -2.8, rot: -0.72 },
  ];
  for (const [i, def] of rayDefs.entries()) {
    const mat = reg(
      new THREE.MeshBasicMaterial({
        map: tex('menuRay'),
        color: def.color,
        transparent: true,
        opacity: def.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
    const ray = new THREE.Mesh(reg(new THREE.PlaneGeometry(1, 1)), mat);
    ray.scale.set(def.w, def.h, 1);
    ray.rotation.z = def.rot;
    ray.position.set(3.0 + def.dx, 6.2 + def.dy, -15.35);
    ray.renderOrder = -18;
    celestialLayer.add(ray);
    rays.push({ mesh: ray, mat, def, phase: i * 1.7, baseOpacity: def.opacity });
  }

  const hazeGoldMat = reg(
    new THREE.SpriteMaterial({
      map: tex('glow'),
      color: 0xffa25c,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    }),
  );
  const hazeGold = new THREE.Sprite(hazeGoldMat);
  hazeGold.position.set(0, -2.0, -14.9);
  hazeGold.scale.set(26, 2.8, 1);
  hazeGold.renderOrder = -14;
  celestialLayer.add(hazeGold);
  const hazeMagentaMat = reg(
    new THREE.SpriteMaterial({
      map: tex('glow'),
      color: 0xd23a7a,
      transparent: true,
      opacity: 0.07,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    }),
  );
  const hazeMagenta = new THREE.Sprite(hazeMagentaMat);
  hazeMagenta.position.set(0, 0.4, -15.0);
  hazeMagenta.scale.set(32, 4.2, 1);
  hazeMagenta.renderOrder = -15;
  celestialLayer.add(hazeMagenta);
  addLayer(celestialLayer, 0.14, 0.42);

  // 3. Rolling hills: far hazy plum ridge + near lit vineyard slopes.
  const hillsLayer = new THREE.Group();
  const farHills = new THREE.Mesh(
    reg(new THREE.PlaneGeometry(1, 1)),
    reg(
      new THREE.MeshBasicMaterial({
        map: tex('menuHillsFar'),
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    ),
  );
  farHills.position.set(0, -5.4, -12);
  farHills.renderOrder = -12;
  farHills.frustumCulled = false;
  hillsLayer.add(farHills);

  const nearHills = new THREE.Mesh(
    reg(new THREE.PlaneGeometry(1, 1)),
    reg(
      new THREE.MeshBasicMaterial({
        map: tex('menuHillsNear'),
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    ),
  );
  nearHills.position.set(0, -6.9, -10.2);
  nearHills.renderOrder = -11;
  nearHills.frustumCulled = false;
  hillsLayer.add(nearHills);
  addLayer(hillsLayer, 0.16, 0.55);

  // 4. Feria panorama: wine stalls, gazebo, ferris wheels, bunting and warm
  // windows. Anchored on a fixed ground line, scaled uniformly so stalls keep
  // their proportions at 9:16, 16:9 and 21:9.
  const feriaLayer = new THREE.Group();
  const feriaPlane = new THREE.Mesh(
    reg(new THREE.PlaneGeometry(1, 1)),
    reg(
      new THREE.MeshBasicMaterial({
        map: tex('menuFeria'),
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    ),
  );
  feriaPlane.position.set(0, FERIA_GROUND_Y, FERIA_Z);
  feriaPlane.renderOrder = -9;
  feriaPlane.frustumCulled = false;
  feriaLayer.add(feriaPlane);

  // Dark plaza extension below the painted ground so the fairground never
  // leaves a seam or gap above the viewport bottom at any aspect.
  const feriaGroundExtension = new THREE.Mesh(
    reg(new THREE.PlaneGeometry(1, 1)),
    reg(
      new THREE.MeshBasicMaterial({
        color: 0x0d0410,
        fog: false,
        toneMapped: false,
      }),
    ),
  );
  feriaGroundExtension.position.set(0, FERIA_GROUND_Y - 2, FERIA_Z - 0.02);
  feriaGroundExtension.renderOrder = -10;
  feriaGroundExtension.frustumCulled = false;
  feriaLayer.add(feriaGroundExtension);

  // Warm practical glows anchored to the gazebo, stall windows and wheels.
  const feriaLights = [
    { u: 0.5, v: 0.56, size: 4.4, color: 0xffb964, opacity: 0.2, phase: 0 },
    { u: 0.094, v: 0.64, size: 2.3, color: 0xffc06a, opacity: 0.16, phase: 0.9 },
    { u: 0.244, v: 0.64, size: 2.5, color: 0xffb564, opacity: 0.16, phase: 1.7 },
    { u: 0.377, v: 0.64, size: 2.1, color: 0xffc878, opacity: 0.15, phase: 2.5 },
    { u: 0.635, v: 0.64, size: 2.2, color: 0xffbd6c, opacity: 0.15, phase: 3.3 },
    { u: 0.766, v: 0.64, size: 2.4, color: 0xffb964, opacity: 0.16, phase: 4.1 },
    { u: 0.905, v: 0.64, size: 2.3, color: 0xffc06a, opacity: 0.15, phase: 4.9 },
    { u: 0.81, v: 0.315, size: 2.2, color: 0xff8f84, opacity: 0.12, phase: 5.4 },
    { u: 0.176, v: 0.34, size: 1.8, color: 0xffbe78, opacity: 0.11, phase: 6.1 },
    { u: 0.5, v: 0.82, size: 12, color: 0xff9a5e, opacity: 0.05, phase: 0.4 },
  ].map((light) => {
    const mat = reg(
      new THREE.SpriteMaterial({
        map: tex('glow'),
        color: light.color,
        transparent: true,
        opacity: light.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = -8;
    feriaLayer.add(sprite);
    return { ...light, mat, sprite };
  });
  addLayer(feriaLayer, 0.2, 0.72);

  // 5. Timber vineyard trellis + official banner + hanging lanterns and lights.
  const archLayer = new THREE.Group();
  const archZ = -6.5;
  const postGeo = reg(new THREE.CylinderGeometry(0.17, 0.22, 7.8, 10));
  const bandGeo = reg(new THREE.CylinderGeometry(0.25, 0.27, 0.3, 12));
  const woodArchMat = Materials.woodDark();
  const goldArchMat = Materials.gold();
  const vineWrap = (() => {
    const pts = [];
    for (let k = 0; k <= 26; k++) {
      const t = k / 26;
      const a = t * Math.PI * 3.4;
      pts.push(new THREE.Vector3(Math.cos(a) * 0.235, -7.75 + t * 6.9, Math.sin(a) * 0.235));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, 0.048, 6, false);
  })();
  const vineWrapGeo = reg(vineWrap);
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, woodArchMat);
    post.position.set(sx * 3.3, -4.5, archZ);
    archLayer.add(post);
    const wrap = new THREE.Mesh(vineWrapGeo, Materials.leaf());
    wrap.position.set(sx * 3.3, 0, archZ);
    archLayer.add(wrap);
    for (const [ly, lr] of [[-2.1, 0.5], [-4.1, -0.55], [-6.0, 0.45]]) {
      const postLeaf = createLeaf('green');
      postLeaf.scale.setScalar(0.58);
      postLeaf.position.set(sx * 3.3 + lr * 0.42, ly, archZ + 0.2);
      postLeaf.rotation.z = sx * lr;
      archLayer.add(postLeaf);
    }
    for (const by of [-8.2, -0.75]) {
      const band = new THREE.Mesh(bandGeo, goldArchMat);
      band.position.set(sx * 3.3, by, archZ);
      archLayer.add(band);
    }
    const cluster = createWineObject(sx < 0 ? 'grapes-red' : 'grapes-white');
    cluster.scale.setScalar(0.55);
    cluster.position.set(sx * 2.98, -1.2, archZ + 0.3);
    cluster.rotation.z = sx * 0.22;
    archLayer.add(cluster);
    const leaf = createLeaf('green');
    leaf.scale.setScalar(0.85);
    leaf.position.set(sx * 3.68, -0.9, archZ + 0.12);
    leaf.rotation.z = sx * -0.6;
    archLayer.add(leaf);
  }
  const archBeam = new THREE.Mesh(reg(new THREE.BoxGeometry(6.9, 0.24, 0.34)), woodArchMat);
  archBeam.position.set(0, -0.38, archZ);
  archLayer.add(archBeam);
  const archCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-3.3, -0.38, archZ),
    new THREE.Vector3(0, -0.92, archZ),
    new THREE.Vector3(3.3, -0.38, archZ),
  );

  const banner = new THREE.Mesh(
    reg(new THREE.PlaneGeometry(4.3, 1.075)),
    reg(
      new THREE.MeshBasicMaterial({
        map: tex('menuBanner'),
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    ),
  );
  banner.position.set(0, -1.42, archZ + 0.26);
  banner.renderOrder = 1;
  archLayer.add(banner);

  const archLanterns = [];
  const wireGeo = reg(new THREE.CylinderGeometry(0.014, 0.014, 0.72, 4));
  for (const lx of [-1.95, 1.95]) {
    const t = (lx / 3.3 + 1) / 2;
    const yOnCurve = archCurve.getPoint(t).y;
    const lantern = createLantern();
    lantern.scale.setScalar(0.72);
    lantern.position.set(lx, yOnCurve - 1.18, archZ + 0.24);
    archLayer.add(lantern);
    const wire = new THREE.Mesh(wireGeo, Materials.iron());
    wire.position.set(lx, yOnCurve - 0.52, archZ + 0.24);
    archLayer.add(wire);
    const glow = backdropGlow(0xffc46a, 2.1, 0.56);
    glow.position.set(lx, yOnCurve - 1.18, archZ + 0.18);
    archLayer.add(glow);
    archLanterns.push({ lantern, glow, baseY: yOnCurve - 1.18, phase: lx });
  }

  // Bulb garlands: two catenaries across the sky/feria + bulbs along the arch.
  // Sockets/glints mirror the feria mural: dark iron caps over warm cream/gold/
  // amber bulbs on sagging cables, with a few additive star glints.
  const bulbPositions = [];
  const bulbColorList = [];
  const bulbScales = [];
  const wireMat = reg(new THREE.LineBasicMaterial({ color: 0x2a0e20, transparent: true, opacity: 0.85 }));
  const warmPalette = [
    [1.0, 0.94, 0.78],
    [1.0, 0.88, 0.62],
    [1.0, 0.81, 0.46],
    [1.0, 0.68, 0.34],
    [1.0, 0.6, 0.26],
  ];
  const garlandRng = mulberry32(4040);
  const garlandRows = [
    { x0: -5.4, x1: 5.4, y0: 4.45, sag: 1.0, z: -5.6, bulbs: 21 },
    { x0: -5.0, x1: 5.0, y0: 0.95, sag: 0.62, z: -5.85, bulbs: 18 },
  ];
  const garlandWireVertices = [];
  const addGarlandWire = (pointAt, samples = 30) => {
    let prev = pointAt(0);
    for (let i = 1; i <= samples; i++) {
      const cur = pointAt(i / samples);
      garlandWireVertices.push(prev[0], prev[1], prev[2], cur[0], cur[1], cur[2]);
      prev = cur;
    }
  };
  for (const row of garlandRows) {
    addGarlandWire((t) => [
      row.x0 + (row.x1 - row.x0) * t,
      row.y0 - Math.sin(Math.PI * t) * row.sag,
      row.z,
    ]);
    for (let i = 0; i < row.bulbs; i++) {
      const t = (i + 0.5) / row.bulbs;
      bulbPositions.push(
        row.x0 + (row.x1 - row.x0) * t,
        row.y0 - Math.sin(Math.PI * t) * row.sag - 0.06,
        row.z + 0.04,
      );
      const c = warmPalette[Math.floor(garlandRng() * warmPalette.length)];
      bulbColorList.push(c[0], c[1], c[2]);
      bulbScales.push(0.94 + garlandRng() * 0.16);
    }
  }
  addGarlandWire((t) => {
    const p = archCurve.getPoint(t);
    return [p.x, p.y - 0.095, archZ + 0.12];
  });
  for (let i = 0; i < 12; i++) {
    const t = (i + 0.5) / 12;
    const p = archCurve.getPoint(t);
    bulbPositions.push(p.x, p.y - 0.17, archZ + 0.12);
    const c = warmPalette[Math.floor(garlandRng() * warmPalette.length)];
    bulbColorList.push(c[0], c[1], c[2]);
    bulbScales.push(0.94 + garlandRng() * 0.16);
  }
  const garlandWireGeo = reg(new THREE.BufferGeometry());
  garlandWireGeo.setAttribute('position', new THREE.Float32BufferAttribute(garlandWireVertices, 3));
  archLayer.add(new THREE.LineSegments(garlandWireGeo, wireMat));

  const bulbCount = bulbPositions.length / 3;
  const bulbGeo = reg(new THREE.SphereGeometry(0.075, 8, 6));
  const bulbMat = reg(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }));
  const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbCount);
  const bulbMatrix = new THREE.Matrix4();
  const bulbColor = new THREE.Color();
  for (let i = 0; i < bulbCount; i++) {
    const s = bulbScales[i];
    bulbMatrix.makeScale(s, s, s);
    bulbMatrix.setPosition(bulbPositions[i * 3], bulbPositions[i * 3 + 1], bulbPositions[i * 3 + 2]);
    bulbMesh.setMatrixAt(i, bulbMatrix);
    bulbColor.setRGB(
      bulbColorList[i * 3] * 1.25,
      bulbColorList[i * 3 + 1] * 1.25,
      bulbColorList[i * 3 + 2] * 1.25,
    );
    bulbMesh.setColorAt(i, bulbColor);
  }
  bulbMesh.instanceMatrix.needsUpdate = true;
  if (bulbMesh.instanceColor) bulbMesh.instanceColor.needsUpdate = true;

  // Dark iron cap/socket with a top neck: one extra instanced draw call.
  const socketMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x24141b,
      metalness: 0.62,
      roughness: 0.36,
      emissive: 0x0d0609,
      emissiveIntensity: 0.22,
    }),
  );
  const socketGeo = reg(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.028),
        new THREE.Vector2(0.028, -0.028),
        new THREE.Vector2(0.046, -0.024),
        new THREE.Vector2(0.052, -0.006),
        new THREE.Vector2(0.038, 0.012),
        new THREE.Vector2(0.022, 0.022),
        new THREE.Vector2(0.016, 0.036),
        new THREE.Vector2(0.0, 0.038),
      ],
      8,
    ),
  );
  const bulbSockets = new THREE.InstancedMesh(socketGeo, socketMat, bulbCount);
  const socketMatrix = new THREE.Matrix4();
  const socketPosition = new THREE.Vector3();
  const socketQuaternion = new THREE.Quaternion();
  const socketScale = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < bulbCount; i++) {
    socketPosition.set(bulbPositions[i * 3], bulbPositions[i * 3 + 1] + 0.075, bulbPositions[i * 3 + 2]);
    socketScale.setScalar(bulbScales[i]);
    socketMatrix.compose(socketPosition, socketQuaternion, socketScale);
    bulbSockets.setMatrixAt(i, socketMatrix);
  }
  bulbSockets.instanceMatrix.needsUpdate = true;
  archLayer.add(bulbSockets, bulbMesh);

  // A few tiny additive star glints selected from the bulb row.
  const glintIndices = [];
  const glintStep = Math.max(3, Math.floor(bulbCount / 9));
  for (let i = 2; i < bulbCount; i += glintStep) glintIndices.push(i);
  const glintPositions = [];
  const glintColors = [];
  const glintRng = mulberry32(5151);
  for (const i of glintIndices) {
    glintPositions.push(
      bulbPositions[i * 3] + (glintRng() - 0.5) * 0.05,
      bulbPositions[i * 3 + 1] + 0.015 + (glintRng() - 0.5) * 0.05,
      bulbPositions[i * 3 + 2] + 0.06,
    );
    glintColors.push(
      Math.min(1.4, bulbColorList[i * 3] * 1.25 + 0.1),
      Math.min(1.4, bulbColorList[i * 3 + 1] * 1.25 + 0.08),
      Math.min(1.4, bulbColorList[i * 3 + 2] * 1.25 + 0.06),
    );
  }
  const glintCount = glintIndices.length;
  const glintGeo = reg(new THREE.BufferGeometry());
  glintGeo.setAttribute('position', new THREE.Float32BufferAttribute(glintPositions, 3));
  glintGeo.setAttribute('color', new THREE.Float32BufferAttribute(glintColors, 3));
  const glintMat = reg(
    new THREE.PointsMaterial({
      map: reg(createGarlandGlintTexture()),
      color: 0xffffff,
      vertexColors: true,
      size: 0.34,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      fog: false,
      toneMapped: false,
    }),
  );
  const bulbGlints = new THREE.Points(glintGeo, glintMat);
  bulbGlints.frustumCulled = false;
  bulbGlints.renderOrder = 3;
  archLayer.add(bulbGlints);

  const bulbGlowGeo = reg(new THREE.BufferGeometry());
  bulbGlowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bulbPositions), 3));
  bulbGlowGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(bulbColorList), 3));
  const bulbGlowMat = reg(
    new THREE.PointsMaterial({
      map: tex('glow'),
      color: 0xffffff,
      vertexColors: true,
      size: 1.05,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      fog: false,
      toneMapped: false,
    }),
  );
  const bulbGlow = new THREE.Points(bulbGlowGeo, bulbGlowMat);
  bulbGlow.frustumCulled = false;
  bulbGlow.renderOrder = 2;
  archLayer.add(bulbGlow);
  addLayer(archLayer, 0.26, 1.0);

  // 6. Mid-depth 3D props anchored to the visible side edges on every aspect.
  const propsLayer = new THREE.Group();
  const anchored = [];
  function addAnchored(obj, { z, fx, y }) {
    obj.position.set(0, y, z);
    propsLayer.add(obj);
    anchored.push({ obj, z, fx, y });
    return obj;
  }

  // Soft contact shadows ground every prop onto the plaza/feria ground.
  const propShadowTex = reg(createShadowTexture());
  const propShadowGeo = reg(new THREE.PlaneGeometry(1, 1));
  const propShadowMat = reg(
    new THREE.MeshBasicMaterial({
      map: propShadowTex,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      color: 0xffffff,
      toneMapped: false,
    }),
  );
  function addPropShadow({ z, fx, y, w, h, zOffset = -0.16 }) {
    const mesh = new THREE.Mesh(propShadowGeo, propShadowMat);
    mesh.position.set(0, y, z + zOffset);
    mesh.scale.set(w, h, 1);
    mesh.renderOrder = -1;
    propsLayer.add(mesh);
    anchored.push({ obj: mesh, z, fx, y, zOffset });
    return mesh;
  }

  // Left: harvest cart loaded with barrel, crate, bottle and grapes.
  // Barrel scales compensate for the 2.35-tall shared base so it rests on the
  // cart bed at the same visual height as before, clear of crate and bottle.
  {
    const cart = createWineCart();
    cart.scale.setScalar(0.95);
    const cartBarrel = createBarrel({ withTop: true });
    cartBarrel.scale.setScalar(0.43);
    cartBarrel.position.set(-0.42, 1.14, 0);
    cart.add(cartBarrel);
    const cartCrate = createCrate();
    cartCrate.scale.setScalar(0.5);
    cartCrate.position.set(0.55, 0.92, 0.04);
    cartCrate.rotation.y = 0.15;
    cart.add(cartCrate);
    const cartBottle = createBottle('red');
    cartBottle.scale.setScalar(0.32);
    cartBottle.position.set(-0.93, 1.115, 0.32);
    cart.add(cartBottle);
    const cartGrapes = createWineObject('grapes-red');
    cartGrapes.scale.setScalar(0.42);
    cartGrapes.position.set(0.55, 1.62, 0.14);
    cartGrapes.rotation.z = -0.2;
    cart.add(cartGrapes);
    addAnchored(cart, { z: -4.2, fx: -0.78, y: -5.65 });
    addPropShadow({ z: -4.2, fx: -0.78, y: -5.66, w: 3.9, h: 0.86, zOffset: -0.26 });
  }

  // Right: barrel + crate + white grape cluster + bottle stack. The crate is
  // turned side-on and the bottle placed front-left so no prop intersects the
  // barrel, and the whole group stays inside the portrait frame edge.
  {
    const stack = new THREE.Group();
    const barrel = createBarrel();
    barrel.scale.setScalar(0.57);
    barrel.position.set(0, 0.67, 0);
    stack.add(barrel);
    const crate = createCrate();
    crate.scale.setScalar(0.5);
    crate.position.set(0.93, 0.275, 0.05);
    crate.rotation.y = Math.PI / 2;
    stack.add(crate);
    const grapes = createWineObject('grapes-white');
    grapes.scale.setScalar(0.55);
    grapes.position.set(-0.04, 1.59, 0.12);
    stack.add(grapes);
    const bottle = createBottle('red');
    bottle.scale.setScalar(0.44);
    bottle.position.set(-0.7, 0.653, 0.46);
    bottle.rotation.z = 0.08;
    stack.add(bottle);
    addAnchored(stack, { z: -3.8, fx: 0.72, y: -5.15 });
    addPropShadow({ z: -3.8, fx: 0.72, y: -5.13, w: 3.4, h: 0.78, zOffset: -0.2 });
  }

  // Mid-depth vine posts make the grape clusters read as tended fruit on
  // trained vines, rather than decorative objects suspended in the sky.
  {
    const postL = createVinePost();
    postL.scale.setScalar(1.2);
    addAnchored(postL, { z: -3.4, fx: -0.85, y: -4.9 });
    const postR = createVinePost();
    postR.scale.setScalar(1.2);
    postR.rotation.y = Math.PI;
    addAnchored(postR, { z: -3.4, fx: 0.85, y: -4.9 });
    addPropShadow({ z: -3.4, fx: -0.85, y: -4.87, w: 1.7, h: 0.38, zOffset: -0.12 });
    addPropShadow({ z: -3.4, fx: 0.85, y: -4.87, w: 1.7, h: 0.38, zOffset: -0.12 });
  }

  // Low flanking props by the arch base (below the JUGAR button).
  {
    const bL = createBarrel({ withTop: true });
    bL.scale.setScalar(0.44);
    addAnchored(bL, { z: -5.2, fx: -0.68, y: -6.43 });
    const bR = createCrate();
    bR.scale.setScalar(0.55);
    bR.rotation.y = 0.25;
    const gR = createWineObject('grapes-red');
    gR.scale.setScalar(0.44);
    gR.position.set(0, 0.52, 0.08);
    bR.add(gR);
    addAnchored(bR, { z: -5.2, fx: 0.68, y: -6.85 });
    addPropShadow({ z: -5.2, fx: -0.68, y: -6.91, w: 1.9, h: 0.46, zOffset: -0.12 });
    addPropShadow({ z: -5.2, fx: 0.68, y: -7.11, w: 2.1, h: 0.46, zOffset: -0.12 });
  }
  addLayer(propsLayer, 0.3, 1.25);

  // 7. Foreground vine leaves frame the open landscape without oversized
  // unsupported grape bunches in the upper corners.
  const fgLayer = new THREE.Group();
  const fgItems = [];
  function addFgGroup(group, { z, fx, fy, phase = 0 }) {
    fgLayer.add(group);
    fgItems.push({ group, z, fx, fy, phase, baseY: 0 });
    return group;
  }
  function leafAt(parent, kind, x, y, z, scale, rotZ, rotY = 0) {
    const leaf = createLeaf(kind);
    leaf.scale.setScalar(scale);
    leaf.position.set(x, y, z);
    leaf.rotation.set(0.12, rotY, rotZ);
    const midrib = new THREE.Mesh(midribGeo, Materials.stem());
    midrib.position.set(0, 0.02, 0.07);
    leaf.add(midrib);
    parent.add(leaf);
    return leaf;
  }
  const midribGeo = reg(new THREE.CylinderGeometry(0.012, 0.032, 0.8, 5));
  {
    // Leaf-only corner sprays keep the framing organic; visible fruit stays on
    // the trellis, cart and crates where its support is clear.
    const g = new THREE.Group();
    leafAt(g, 'green', 0.1, 0.62, 0.08, 0.98, 0.5);
    leafAt(g, 'green', 0.42, 0.22, 0.16, 0.78, -0.5, 0.3);
    leafAt(g, 'green', -0.26, -0.36, 0.12, 0.7, 2.3, -0.2);
    addFgGroup(g, { z: 0.62, fx: -0.9, fy: 0.52, phase: 0.4 });

    const g2 = new THREE.Group();
    leafAt(g2, 'green', -0.1, 0.6, 0.08, 0.95, -0.5);
    leafAt(g2, 'green', -0.4, 0.18, 0.16, 0.74, 0.5, -0.3);
    leafAt(g2, 'green', 0.3, -0.34, 0.12, 0.64, 2.2, 0.25);
    addFgGroup(g2, { z: 0.66, fx: 0.9, fy: 0.48, phase: 2.2 });

    const gl = new THREE.Group();
    leafAt(gl, 'green', 0.24, 0.32, 0.06, 0.72, 0.7);
    leafAt(gl, 'green', -0.2, 0.18, 0.1, 0.58, 2.0, 0.2);
    addFgGroup(gl, { z: 0.66, fx: -0.88, fy: -0.62, phase: 3.1 });

    const gr = new THREE.Group();
    leafAt(gr, 'green', -0.22, 0.34, 0.06, 0.7, -0.6);
    leafAt(gr, 'green', 0.18, 0.14, 0.12, 0.54, -2.0, 0.25);
    addFgGroup(gr, { z: 0.6, fx: 0.88, fy: -0.58, phase: 4.4 });
  }
  addLayer(fgLayer, 0.42, 1.75);

  // 8. Station-view backdrop scrim: dims the scene behind the cards so their
  // paper and ink stay vivid and readable; fades out on hero/attract.
  const scrimMat = reg(
    new THREE.MeshBasicMaterial({
      color: 0x0c0518,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    }),
  );
  const scrim = new THREE.Mesh(reg(new THREE.PlaneGeometry(1, 1)), scrimMat);
  scrim.position.z = 0.34;
  scrim.renderOrder = 5;
  scrim.frustumCulled = false;
  scene.add(scrim);
  let scrimTarget = 0;

  // Fit every backdrop plane to the live frustum (no side bands at 16:9,
  // 21:9 or square; panorama widths only stretch beyond their design width).
  function fitBackdrop() {
    const bSky = planeBounds(camera, -18);
    skyMesh.position.set(bSky.cx, bSky.cy, -18);
    skyMesh.scale.set(bSky.width * 1.12, bSky.height * 1.12, 1);

    const bMoon = planeBounds(camera, -15);
    const moonX = bMoon.cx + bMoon.width * 0.33;
    const moonY = bMoon.cy + bMoon.height * 0.34;
    moonMesh.position.set(moonX, moonY, -15);
    moonHalo.position.set(moonX, moonY, -15.2);
    moonHaloWide.position.set(moonX, moonY, -15.3);
    for (const ray of rays) {
      ray.mesh.position.set(moonX + ray.def.dx, moonY + ray.def.dy, -15.35);
    }
    hazeGold.position.set(bMoon.cx, bMoon.cy - 2.0, -14.9);
    hazeMagenta.position.set(bMoon.cx, bMoon.cy + 0.4, -15.0);
    hazeGold.scale.set(Math.max(26, bMoon.width * 0.86), 2.8, 1);
    hazeMagenta.scale.set(Math.max(32, bMoon.width * 1.05), 4.2, 1);

    const bFar = planeBounds(camera, -12);
    const farW = HILLS_DESIGN_WIDTH * backdropCoverScale(bFar.width * 1.06, HILLS_DESIGN_WIDTH);
    farHills.position.set(bFar.cx, -5.4, -12);
    farHills.scale.set(farW, 11, 1);

    const bNear = planeBounds(camera, -10.2);
    const nearW = HILLS_DESIGN_WIDTH * backdropCoverScale(bNear.width * 1.06, HILLS_DESIGN_WIDTH);
    nearHills.position.set(bNear.cx, -5.0, -10.2);
    nearHills.scale.set(nearW, 15, 1);

    const bFeria = planeBounds(camera, FERIA_Z);
    const feriaW =
      FERIA_DESIGN_WIDTH * backdropCoverScale(bFeria.width * 1.06, FERIA_DESIGN_WIDTH);
    const feriaH = feriaW / FERIA_ASPECT;
    const feriaCenterY = FERIA_GROUND_Y + (FERIA_GROUND_FRAC - 0.5) * feriaH;
    const feriaTop = feriaCenterY + feriaH / 2;
    const feriaBottom = feriaCenterY - feriaH / 2;
    feriaPlane.position.set(bFeria.cx, feriaCenterY, FERIA_Z);
    feriaPlane.scale.set(feriaW, feriaH, 1);
    const extBottom = bFeria.cy - bFeria.height * 0.8;
    const extTop = feriaBottom + feriaH * 0.012;
    const extH = Math.max(0.5, extTop - extBottom);
    feriaGroundExtension.position.set(bFeria.cx, (extTop + extBottom) / 2, FERIA_Z - 0.02);
    feriaGroundExtension.scale.set(feriaW, extH, 1);
    for (const light of feriaLights) {
      light.sprite.position.set(
        bFeria.cx + (light.u - 0.5) * feriaW,
        feriaTop - light.v * feriaH,
        FERIA_Z + 0.08,
      );
      const s = light.size * (feriaW / FERIA_DESIGN_WIDTH);
      light.sprite.scale.set(s, s, 1);
    }

    for (const item of anchored) {
      const b = planeBounds(camera, item.z);
      item.obj.position.set(
        b.cx + b.width * 0.5 * item.fx,
        item.y,
        item.z + (item.zOffset || 0),
      );
    }
    for (const item of fgItems) {
      const b = planeBounds(camera, item.z);
      item.group.position.set(
        b.cx + b.width * 0.5 * item.fx,
        b.cy + b.height * 0.5 * item.fy,
        item.z,
      );
      item.baseY = item.group.position.y;
    }
    const bScrim = planeBounds(camera, 0.34);
    scrim.position.set(bScrim.cx, bScrim.cy, 0.34);
    scrim.scale.set(bScrim.width * 1.16, bScrim.height * 1.16, 1);
  }
  fitBackdrop();

  // -------------------------------------------------------------------------
  // Hero: levitating official logo + dark bordo medallion + seal + monogram
  // -------------------------------------------------------------------------
  const heroGroup = new THREE.Group();
  heroGroup.name = 'hero';
  heroGroup.position.set(0, heroLayout.hero.centerY, HERO_Z);
  scene.add(heroGroup);

  const heroGlowMat = reg(
    new THREE.SpriteMaterial({
      map: tex('glow'),
      color: 0xffc87a,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const heroGlow = new THREE.Sprite(heroGlowMat);
  heroGlow.scale.set(4.4, 3.3, 1);
  heroGlow.position.set(0, 0, -0.35);
  heroGroup.add(heroGlow);

  // Deep bordo medallion with bright gold rim so the pale logo lockup reads
  // with strong contrast instead of dark-brown-on-brown.
  const medallionTex = reg(createMedallionTexture());
  const medallionMat = reg(
    new THREE.MeshStandardMaterial({
      map: medallionTex,
      color: 0xffffff,
      roughness: 0.58,
      metalness: 0.1,
      emissive: 0xffffff,
      emissiveMap: medallionTex,
      emissiveIntensity: 0.12,
    }),
  );
  const medallionGeo = reg(new THREE.CircleGeometry(1.28, 64));
  const medallion = new THREE.Mesh(medallionGeo, medallionMat);
  medallion.position.set(0, 0, -0.08);
  heroGroup.add(medallion);

  // Bright outer halo just outside the gold rim for crisp separation.
  const rimGlowMat = reg(
    new THREE.MeshBasicMaterial({
      color: 0xffd892,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const rimGlow = new THREE.Mesh(reg(new THREE.RingGeometry(1.31, 1.44, 64)), rimGlowMat);
  rimGlow.position.set(0, 0, -0.12);
  heroGroup.add(rimGlow);

  const rimGeo = reg(new THREE.TorusGeometry(1.3, 0.07, 10, 64));
  const rim = new THREE.Mesh(rimGeo, Materials.gold());
  rim.position.set(0, 0, -0.05);
  heroGroup.add(rim);

  const innerRingGeo = reg(new THREE.TorusGeometry(1.21, 0.022, 8, 56));
  const innerRing = new THREE.Mesh(innerRingGeo, Materials.gold());
  innerRing.position.set(0, 0, -0.045);
  heroGroup.add(innerRing);

  // Ambient golden halo ring slowly rotating.
  const haloGeo = reg(new THREE.RingGeometry(1.56, 1.72, 64));
  const haloMat = reg(
    new THREE.MeshBasicMaterial({
      color: 0xf6d48a,
      transparent: true,
      opacity: 0.14,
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
  // Fitted inside the medallion circle so no glyph crosses the ring or seal.
  const logoFit = heroLogoFit(1.28);
  const logoGeo = reg(new THREE.PlaneGeometry(logoFit.width, logoFit.height));
  const fallbackLogoMap = reg(createFallbackLogoTexture());
  const logoMat = reg(
    new THREE.MeshBasicMaterial({
      map: fallbackLogoMap,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  // Subtle warm additive halo duplicate behind the lockup; kept low so it
  // never washes out the dark bordo outline of the pasted brand artwork.
  const logoGlowMat = reg(
    new THREE.MeshBasicMaterial({
      map: fallbackLogoMap,
      color: 0xffd79a,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const logo = new THREE.Mesh(logoGeo, logoMat);
  logo.position.set(0, 0, 0.08);
  heroGroup.add(logo);
  const logoGlow = new THREE.Mesh(logoGeo, logoGlowMat);
  logoGlow.position.z = -0.014;
  logoGlow.scale.set(1.04, 1.04, 1);
  logo.add(logoGlow);
  loadBrandTexture('assets/brand/logo-vino-a-rodriguez.png', (texture) => {
    logoMat.map = texture;
    logoMat.needsUpdate = true;
    logoGlowMat.map = texture;
    logoGlowMat.needsUpdate = true;
  });

  // Soft elliptical shadow below the levitating logo.
  const shadowGeo = reg(new THREE.PlaneGeometry(3.6, 1.8));
  const shadowMat = reg(
    new THREE.MeshBasicMaterial({
      map: propShadowTex,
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
      color: 0x4a0f28,
      roughness: 0.68,
      metalness: 0.04,
      emissive: 0x220812,
      emissiveIntensity: 0.12,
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
  const refWidth = stationLayout.stations[0]?.width || 6.3;
  const refHeight = stationLayout.stations[0]?.height || 1.2;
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
    const station = stationLayout.stations[i] || { x: 0, y: 0, width: refWidth, height: refHeight };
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
      new THREE.MeshStandardMaterial({ color: 0x3a0c1e, roughness: 0.58, metalness: 0.08 }),
    );
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.castShadow = true;
    inner.add(board);

    // Card face textures are drawn lazily on the first stations visit: boot
    // only needs the hero medallion, so the five 2048px canvases stay off the
    // startup path.
    // Matte paper cards: Lambert keeps the exact paper albedo/emissive look
    // of the old Standard material without PBR environment sampling per pixel.
    const faceMat = reg(
      new THREE.MeshLambertMaterial({
        color: 0xc9b79d,
        emissive: 0x220912,
        emissiveIntensity: 0.03,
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
      faceMat,
      glowMat,
      illus,
      highlighted: false,
      played: false,
      phase: i * 1.31,
    });
  }

  let cardTexturesReady = false;
  const cardTextureCache = new Map();
  let cardStateKey = '';
  let cardStates = GAMES.map(() => ({ state: 'open', played: false, score: 0, date: null }));

  function readCardStates() {
    const score = ctx?.score;
    const player = score?.getPlayer?.() || '';
    if (
      !player ||
      typeof score?.getPlayerProgress !== 'function' ||
      typeof score?.getPlayerGameResult !== 'function'
    ) {
      return GAMES.map(() => ({ state: 'open', played: false, score: 0, date: null }));
    }
    const progress = score.getPlayerProgress(GAMES.map((g) => g.id));
    return GAMES.map((meta) => stationCardState(progress, meta.id, score.getPlayerGameResult(meta.id)));
  }

  function applyCardStates(force = false) {
    cardStates = readCardStates();
    if (!cardTexturesReady) return;
    const key = cardStates.map((s) => `${s.played ? 'p' : 'o'}${s.score}`).join('|');
    if (!force && key === cardStateKey) return;
    cardStateKey = key;
    for (const card of cards) {
      const state = cardStates[card.index];
      const cacheKey = `${card.index}:${state.played ? 'p' : 'o'}:${state.score}`;
      let faceTex = cardTextureCache.get(cacheKey);
      if (!faceTex) {
        faceTex = reg(createCardTexture(card.meta, card.index, state));
        cardTextureCache.set(cacheKey, faceTex);
      }
      if (card.faceMat.map !== faceTex) {
        card.faceMat.map = faceTex;
        card.faceMat.needsUpdate = true;
      }
      card.faceMat.color.setHex(state.played ? 0xb7aea2 : 0xc9b79d);
      card.played = state.played;
    }
    if (ctx?.renderer?.shadowMap) ctx.renderer.shadowMap.needsUpdate = true;
  }

  // Card faces stay lazy (first stations visit builds the five 2048px
  // canvases); the cache is keyed per card + played state + score so a score
  // or player change only repaints the cards that changed.
  function ensureCardTextures() {
    if (!cardTexturesReady) {
      cardTexturesReady = true;
      applyCardStates(true);
      return;
    }
    applyCardStates();
  }

  // Freeze local matrices of static meshes (backdrop layers, props, station
  // card boards): the per-frame matrix update then only touches the few
  // objects that really animate. Transforms changed on resize are re-baked by
  // refreshFrozen() after fitBackdrop().
  const frozenNodes = [];
  function freezeNode(node, animated) {
    if (!node || node.isLight) return;
    if (animated.has(node)) {
      for (const child of node.children) freezeNode(child, animated);
      return;
    }
    node.updateMatrix();
    node.matrixAutoUpdate = false;
    frozenNodes.push(node);
    for (const child of node.children) freezeNode(child, animated);
  }
  function refreshFrozen() {
    for (const node of frozenNodes) node.updateMatrix();
  }
  {
    const animated = new Set([
      ...layers.map((l) => l.group),
      heroGroup,
      logo,
      haloRing,
      sealGroup,
      sealPlane,
      monoGroup,
      heroGlow,
      shadowMesh,
      stars,
      ...attractRings.map((r) => r.sprite),
      ...rays.map((r) => r.mesh),
      ...archLanterns.map((l) => l.lantern),
      ...fgItems.map((f) => f.group),
      ...cards.flatMap((c) => [c.root, c.inner, c.illus]),
    ]);
    for (const child of scene.children) freezeNode(child, animated);
  }

  function applyLayout(bounds = null) {
    if (bounds) {
      stationLayout = computeMenuLayout(bounds, GAMES.length);
      heroLayout = computeHeroLayout(bounds);
    }
    layout = stationLayout;
    scrimTarget = currentView === 'stations' ? 0.52 : 0;
    const activeHero = currentView === 'hero' ? heroLayout : stationLayout;
    heroBaseY = activeHero.hero.centerY;
    const heroScale = clamp(
      activeHero.hero.width / 4.6,
      currentView === 'hero' ? 0.7 : 0.55,
      currentView === 'hero' ? 1.3 : 1.12,
    );
    heroGroup.scale.setScalar(heroScale);
    heroGroup.position.y = heroBaseY;
    for (const card of cards) {
      const s = stationLayout.stations[card.index];
      if (!s) continue;
      card.root.position.x = s.x;
      card.root.position.y = s.y;
      card.root.position.z = CARD_Z + (card.highlighted ? 0.22 : 0);
      card.inner.scale.set(s.width / refWidth, s.height / refHeight, 1);
    }
  }

  /**
   * Switch the menu between its two views:
   * - `hero`: only the 3D logo medallion + parallax scene and the JUGAR button.
   * - `stations`: station cards column, compact logo on top and the player footer.
   */
  function showView(requested) {
    const view = normalizeMenuView(requested);
    currentView = view;
    layer.classList.toggle('view-hero', view === 'hero');
    layer.classList.toggle('view-stations', view === 'stations');
    layer.dataset.view = view;
    const showCards = view === 'stations';
    if (showCards) ensureCardTextures();
    for (const card of cards) card.root.visible = showCards;
    applyLayout();
    setHighlight(showCards ? focusedIndex : -1);
    // The menu refreshes its shadow map manually; view changes toggle casters.
    if (ctx?.renderer?.shadowMap) ctx.renderer.shadowMap.needsUpdate = true;
    return view;
  }
  showView('hero');

  // -------------------------------------------------------------------------
  // Ambient golden particles
  // -------------------------------------------------------------------------
  const particles = new ParticleSystem({
    max: 220,
    size: 0.36,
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
        opacity: on ? 0.42 : 0,
        duration: 0.24,
        ease: 'power2.out',
        overwrite: true,
      });
    }
    if (ctx?.renderer?.shadowMap) ctx.renderer.shadowMap.needsUpdate = true;
  }

  function setMenuFocus(index) {
    if (index < 0 || index >= GAMES.length) return;
    focusedIndex = index;
    if (!isAttractState && currentView === 'stations') setHighlight(index);
  }

  function setAttract(on) {
    const next = !!on;
    if (disposed || next === isAttractState) return;
    isAttractState = next;
    // attract always shows the hero medallion view
    if (next && currentView !== 'hero') showView('hero');
    layer.classList.toggle('is-attract', next);
    attractEl.classList.toggle('is-on', next);
    footerEl.classList.toggle('is-dim', next);
    heroActionsEl.classList.toggle('is-dim', next);
    // Kept as a DOM state hook; CSS hides the whole panel in attract so its
    // text never collides with the 3D feria banner behind it.
    rankingEl.classList.toggle('is-dim', next);
    gsap.killTweensOf(camState);
    gsap.to(camState, {
      x: 0,
      y: 0,
      z: 15,
      lookX: 0,
      lookY: 0,
      lookZ: 0,
      duration: next ? 0.75 : 0.65,
      ease: next ? 'power2.out' : 'power2.inOut',
      overwrite: true,
    });
    attractCaption.textContent = next ? `${BRAND.experience} · ${BRAND.slogan}` : '';
    setHighlight(currentView === 'stations' && !next ? focusedIndex : -1);
  }

  // -------------------------------------------------------------------------
  // Station launch (cinematic transition)
  // -------------------------------------------------------------------------
  const schedule = ctx?.after
    ? (seconds, fn) => ctx.after(seconds, fn)
    : (seconds, fn) => setTimeout(fn, seconds * 1000);

  function stationPlayed(index) {
    if (cardStates[index]?.played) return true;
    const meta = GAMES[index];
    if (!meta) return false;
    const score = ctx?.score;
    const player = score?.getPlayer?.() || '';
    if (player && typeof score?.getPlayerGameResult === 'function') {
      return !!score.getPlayerGameResult(meta.id);
    }
    return false;
  }

  function rejectPlayedStation(card, meta) {
    if (!meta) return;
    const idx = card ? card.index : GAMES.indexOf(meta);
    applyCardStates();
    setMenuFocus(idx);
    ctx?.audio?.sfx?.('button');
    if (card) {
      const baseScale = card.highlighted ? 1.025 : 1;
      gsap.killTweensOf(card.inner.position);
      gsap.killTweensOf(card.root.scale);
      gsap.to(card.inner.position, {
        keyframes: [
          { x: -0.09, duration: 0.05 },
          { x: 0.09, duration: 0.07 },
          { x: -0.05, duration: 0.06 },
          { x: 0, duration: 0.07 },
        ],
        overwrite: true,
      });
      gsap.to(card.root.scale, {
        keyframes: [
          { x: baseScale * 0.97, y: baseScale * 0.97, z: baseScale * 0.97, duration: 0.06 },
          { x: baseScale * 1.01, y: baseScale * 1.01, z: baseScale * 1.01, duration: 0.09 },
          { x: baseScale, y: baseScale, z: baseScale, duration: 0.1 },
        ],
        overwrite: true,
      });
    }
    ctx?.ui?.toast?.(`Ya jugaste ${meta.title}. Probá con otra estación.`, 1800);
  }

  function activateStation(id) {
    if (launching || disposed) return;
    const meta = GAMES.find((g) => g.id === id) || GAMES[focusedIndex] || GAMES[0];
    if (!meta) return;
    const idx = GAMES.indexOf(meta);
    if (stationPlayed(idx)) {
      rejectPlayedStation(cards[idx], meta);
      return;
    }
    launching = true;
    if (isAttractState) setAttract(false);
    try {
      ctx?.storage?.setPrefs?.({ lastGame: meta.id });
    } catch {
      /* preferences stay in memory */
    }
    ctx?.audio?.sfx?.('go');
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
      // station cards are hit-testable only in the stations view
      if (launching || currentView !== 'stations') return;
      const idx = stationAtPointer(p);
      if (idx < 0) return;
      const meta = GAMES[idx];
      const card = cards[idx];
      if (!meta) return;
      // Played stations stay locked: toast + card shake, never launch/fade.
      if (stationPlayed(idx)) {
        rejectPlayedStation(card, meta);
        return;
      }
      ctx?.audio?.sfx?.('button');
      setMenuFocus(idx);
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
      activateStation(meta.id);
    },
    onMove(p) {
      updatePointer(p);
    },
    onHover(p) {
      updatePointer(p);
      if (isAttractState || launching || currentView !== 'stations') return;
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
    parallaxOffset(smoothNx, smoothNy, 0.24, 1.0, offScratch);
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
      const base = isAttractState ? 0.3 : 0.16;
      const amp = isAttractState ? 0.09 : 0.05;
      heroGlowMat.opacity = base + Math.sin(elapsed * rate) * amp;
    }
    const gs = Math.sin(elapsed * 0.8);
    heroGlow.scale.set(4.4 + gs * 0.1, 3.3 + gs * 0.08, 1);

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

    updateHero(dt, elapsed);

    // Station illustrations only animate while the station cards are visible.
    if (currentView === 'stations') {
      for (const card of cards) {
        const speed = (card.highlighted ? 1.7 : 1) * (isAttractState ? 1.35 : 1);
        const amp = card.highlighted ? 0.06 : 0.042;
        card.illus.position.y = Math.sin(elapsed * 1.25 * speed + card.phase) * amp;
        card.illus.rotation.y = Math.sin(elapsed * 0.65 * speed + card.phase) * 0.26;
        card.illus.rotation.z = Math.sin(elapsed * 0.85 * speed + card.phase * 1.3) * 0.03;
      }
    }

    // Background motion: twinkling stars/trellis lights, swaying god rays and
    // edge leaves, plus the station-view scrim fade.
    stars.rotation.z = elapsed * 0.004;
    starMat.opacity = 0.78 + Math.sin(elapsed * 0.8) * 0.12;
    moonHalo.material.opacity = 0.38 + Math.sin(elapsed * 0.65) * 0.06;
    moonHaloWide.material.opacity = 0.14 + Math.sin(elapsed * 0.5 + 1) * 0.03;
    for (const ray of rays) {
      ray.mesh.rotation.z = ray.def.rot + Math.sin(elapsed * 0.24 + ray.phase) * 0.05;
      ray.mat.opacity = ray.baseOpacity * (0.82 + Math.sin(elapsed * 0.5 + ray.phase) * 0.18);
    }
    bulbGlowMat.opacity = 0.56 + Math.sin(elapsed * 1.4) * 0.12;
    glintMat.opacity = 0.62 + Math.sin(elapsed * 1.9 + 0.6) * 0.2;
    for (const l of archLanterns) {
      l.glow.material.opacity = 0.48 + Math.sin(elapsed * 1.9 + l.phase) * 0.1;
      l.lantern.rotation.z = Math.sin(elapsed * 0.8 + l.phase) * 0.05;
    }
    for (const f of fgItems) {
      f.group.position.y = f.baseY + Math.sin(elapsed * 0.72 + f.phase) * 0.05;
      f.group.rotation.z = Math.sin(elapsed * 0.46 + f.phase) * 0.04;
    }
    for (const light of feriaLights) {
      light.mat.opacity =
        light.opacity * (0.86 + Math.sin(elapsed * 1.25 + light.phase) * 0.14);
    }
    scrimMat.opacity = damp(scrimMat.opacity, scrimTarget, 4.5, dt);

    keyLight.intensity = 0.95 + Math.sin(elapsed * 0.7) * 0.05;
    rimMagenta.intensity = 0.48 + Math.sin(elapsed * 0.9 + 1.2) * 0.045;
    rimGold.intensity = 0.44 + Math.sin(elapsed * 0.75 + 2.4) * 0.04;
    heroPoint.intensity = 10 + Math.sin(elapsed * 1.1) * 1.4;

    const qScale = Math.max(0.2, ctx?.perf?.settings?.particles ?? 1);
    const emitStep = 0.045 / qScale;
    emitAccum += dt;
    while (emitAccum >= emitStep) {
      emitAccum -= emitStep;
      const r1 = sparkleRng();
      const r2 = sparkleRng();
      const r3 = sparkleRng();
      sparkleOrigin.set(-4.2 + r1 * 8.4, -5.2 + r2 * 9.2, -3.4 + r3 * 3.8);
      particles.burst(sparkleOrigin, SPARKLE_BURST);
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
    bloomStrength: 0.78,
    exposure: 0.88,
    environmentIntensity: 0.36,
    // The menu backdrop is static apart from tiny bobbing: the shadow map is
    // refreshed on layout/view/quality changes instead of every frame.
    shadowAutoUpdate: false,
    update,
    onResize() {
      if (disposed) return;
      camera.position.set(0, 0, 15);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const bounds = planeBounds(camera, 0);
      applyLayout(bounds);
      fitBackdrop();
      refreshFrozen();
      applyCamera(elapsedTotal);
    },
    onQuality(level, settings) {
      if (disposed) return;
      keyLight.castShadow = !!settings?.shadows;
      const size = settings?.shadowSize || 512;
      if (keyLight.shadow.mapSize.x !== size) {
        keyLight.shadow.mapSize.set(size, size);
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose?.();
          keyLight.shadow.map = null;
        }
      }
      const q = Math.max(0.15, settings?.particles ?? 1);
      particles.qualityScale = q;
      // Density per quality tier: high 420 stars / 51 garland glows, medium
      // ~294/36, low ~189/23, minimal ~126/15.
      starGeo.setDrawRange(0, Math.max(STAR_MIN_COUNT, Math.round(STAR_MAX_COUNT * q)));
      bulbGlowGeo.setDrawRange(0, Math.max(12, Math.round((bulbPositions.length / 3) * q)));
      glintGeo.setDrawRange(0, Math.max(2, Math.round(glintCount * q)));
      starMat.size = 0.1 + 0.04 * q;
      bulbGlowMat.size = 0.9 + 0.2 * q;
      glintMat.size = 0.24 + 0.1 * q;
      if (ctx?.renderer?.shadowMap) ctx.renderer.shadowMap.needsUpdate = true;
    },
  };

  // -------------------------------------------------------------------------
  // Refresh / dispose
  // -------------------------------------------------------------------------
  function updatePlayerChip() {
    // Stations footer chip: active turn player name + accumulated total + turn progress.
    const player = ctx?.score?.getPlayer?.() || '';
    playerNameEl.textContent = player || DEFAULT_NAME;
    playerChip.classList.toggle('is-guest', !player);
    const total = player ? ctx?.score?.getPlayerTotal?.() ?? 0 : 0;
    playerTotalEl.textContent = formatScore(total);
    const progress =
      player && typeof ctx?.score?.getPlayerProgress === 'function'
        ? ctx.score.getPlayerProgress(GAMES.map((g) => g.id))
        : { played: 0, total: GAMES.length };
    playerProgressEl.textContent = progressLabel(progress);
    const complete = progress.total > 0 && progress.played >= progress.total;
    playerProgressWrap.classList.toggle('is-complete', complete);
    playerProgressLabelEl.textContent = complete ? 'COMPLETO' : 'JUGADAS';
  }

  function syncRankingTabs() {
    for (const tab of rankingTabButtons) {
      const active = tab.gameId === selectedGameId;
      tab.node.classList.toggle('is-selected', active);
      tab.node.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function selectRankingGame(gameId) {
    selectedGameId = resolveRankingGame(GAMES, gameId);
    syncRankingTabs();
    updateRanking();
  }

  function updateRanking() {
    const score = ctx?.score;
    let rows = [];
    try {
      const board =
        selectedGameId && typeof score?.getGameLeaderboard === 'function'
          ? score.getGameLeaderboard(selectedGameId, 8)
          : [];
      rows = rankingRows(board, 8);
    } catch {
      rows = [];
    }
    if (!rows.length) {
      const activeGame = GAMES.find((g) => g.id === selectedGameId) || GAMES[0] || null;
      const shortTitle = activeGame?.shortTitle || activeGame?.title || 'tu estación';
      heroRankingEl.replaceChildren(
        domEl('div', { class: 'hero-ranking-empty' }, [
          domEl('b', { text: 'Todavía no hay marcas' }),
          domEl('span', { text: `¡Jugá ${shortTitle} y entrá al ranking!` }),
        ]),
      );
      return;
    }
    const activeKey = String(score?.getPlayer?.() || '').trim().toLocaleLowerCase('es');
    heroRankingEl.replaceChildren(
      ...rows.map((row) => {
        const active = !!activeKey && row.name.toLocaleLowerCase('es') === activeKey;
        return domEl(
          'div',
          {
            class:
              'hero-ranking-row' + (row.pos === 1 ? ' is-first' : '') + (active ? ' is-active' : ''),
            role: 'listitem',
          },
          [
            domEl('span', { class: 'hero-ranking-pos', text: `${row.pos}` }),
            domEl('span', { class: 'hero-ranking-name', text: row.name }),
            domEl('b', { class: 'hero-ranking-total', text: formatScore(row.total) }),
          ],
        );
      }),
    );
  }

  async function refresh() {
    updateSoundLabel(ctx?.audio?.enabled !== false);
    updatePlayerChip();
    updateRanking();
    applyCardStates();
    try {
      await ctx?.score?.refresh?.();
    } catch {
      /* keep cached bests */
    }
    if (disposed) return;
    updateSoundLabel(ctx?.audio?.enabled !== false);
    updatePlayerChip();
    updateRanking();
    applyCardStates();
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
      gsap.killTweensOf(card.inner.position);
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

  // Initial view highlight and footer state.
  refresh();

  return {
    world,
    target,
    get isAttract() {
      return isAttractState;
    },
    get view() {
      return currentView;
    },
    showView,
    setAttract,
    refresh,
    dispose,
  };
}
