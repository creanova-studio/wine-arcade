import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE, buildTexture, buildNormalMap, buildAoMap } from './textures.js';
import { mulberry32 } from '../core/utils.js';

// ---------------------------------------------------------------------------
// Shared procedural textures, materials and geometries. They are created once
// and reused across sessions so the totem never grows its GPU footprint while
// games are created and destroyed.
// ---------------------------------------------------------------------------
const texCache = new Map();
const normalCache = new Map();
const aoCache = new Map();
const matCache = new Map();
const geoCache = new Map();

const MODEL_DETAIL_LEVELS = ['high', 'medium', 'low'];
let modelDetail = 'high';

export function getModelDetail() {
  return modelDetail;
}

export function setModelDetail(level) {
  if (!MODEL_DETAIL_LEVELS.includes(level)) {
    throw new Error(`Invalid model detail: ${String(level)}`);
  }
  modelDetail = level;
  return modelDetail;
}

export function tex(name) {
  if (!texCache.has(name)) texCache.set(name, buildTexture(name, null));
  return texCache.get(name);
}

export function normalTex(name) {
  if (!normalCache.has(name)) {
    const map = buildNormalMap(name);
    map.channel = 0;
    normalCache.set(name, map);
  }
  return normalCache.get(name);
}

export function aoTex(name) {
  if (!aoCache.has(name)) {
    const map = buildAoMap(name);
    // Three r187 resolves map.channel through WebGLPrograms.getChannel():
    // channel 0 maps to the existing `uv` attribute, so no second UV set is
    // needed on the shared geometries.
    map.channel = 0;
    aoCache.set(name, map);
  }
  return aoCache.get(name);
}

function cachedMat(key, make) {
  if (!matCache.has(key)) matCache.set(key, make());
  return matCache.get(key);
}

function cachedGeo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}

// High-detail geometry keeps the historical cache keys; lower tiers get their
// own entries whenever their tessellation/detail differs.
function detailKey(base) {
  return modelDetail === 'high' ? base : `${base}:${modelDetail}`;
}

function cachedDetailGeo(base, make) {
  const detail = modelDetail;
  return cachedGeo(detailKey(base), () => make(detail));
}

// Materials are scoped by detail tier so high/medium/low never share a
// mismatched material instance. High keeps the historical bare keys.
function matKey(key) {
  return modelDetail === 'high' ? key : `${key}:${modelDetail}`;
}

// Shared relief setup: high gets normal + AO, medium normal only, low omits
// both and falls back to the historical color map as a cheap bump source.
function relief(mapName, { normalScale = 0.72, aoIntensity = 0.85, bumpScale = 0.012 } = {}) {
  if (modelDetail === 'high') {
    return {
      normalMap: normalTex(mapName),
      normalScale: new THREE.Vector2(normalScale, normalScale),
      aoMap: aoTex(mapName),
      aoMapIntensity: aoIntensity,
    };
  }
  if (modelDetail === 'medium') {
    return {
      normalMap: normalTex(mapName),
      normalScale: new THREE.Vector2(normalScale, normalScale),
    };
  }
  return { bumpMap: tex(mapName), bumpScale: bumpScale > 0 ? bumpScale : 0 };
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

// Bake a flat vertex color onto a cloned part so several tinted sub-parts can
// share one cached material and one draw call (labels, aroma ceramic).
function tinted(geo, color) {
  const c = color instanceof THREE.Color ? color : new THREE.Color(color);
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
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

function mergedDetailGeo(base, makeParts) {
  return cachedDetailGeo(base, (detail) => {
    const parts = makeParts(detail);
    const merged = mergeGeometries(parts, false);
    if (merged) {
      for (const g of parts) g.dispose();
      return merged;
    }
    return parts[0];
  });
}

// Tapered limb (main rachis segment or pedicel) joining two points.
function limbGeometry(a, b, radiusA, radiusB, radialSegments = 5) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const length = dir.length();
  if (length < 1e-5) return null;
  const geo = new THREE.CylinderGeometry(
    Math.max(radiusB, 0.001),
    Math.max(radiusA, 0.001),
    length,
    radialSegments,
    1,
    false,
  );
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize(),
  );
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(mat);
  return geo;
}

function lathe(points, segments = 20, phiStart = 0, phiLength = Math.PI * 2) {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
    phiStart,
    phiLength,
  );
}

function roundedRectPath(path, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  path.moveTo(x + rr, y);
  path.lineTo(x + w - rr, y);
  path.quadraticCurveTo(x + w, y, x + w, y + rr);
  path.lineTo(x + w, y + h - rr);
  path.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  path.lineTo(x + rr, y + h);
  path.quadraticCurveTo(x, y + h, x, y + h - rr);
  path.lineTo(x, y + rr);
  path.quadraticCurveTo(x, y, x + rr, y);
  return path;
}

// Tapered tube: radius shrinks to a point at both ends so vapour wisps never
// show a flat cut cap and merge cleanly into a single draw call.
function taperedTube(curve, { tubularSegments = 14, radialSegments = 6, radius = () => 0.02 } = {}) {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, p);
    const r = Math.max(0.0008, radius(t));
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);
      const nx = cos * N.x + sin * B.x;
      const ny = cos * N.y + sin * B.y;
      const nz = cos * N.z + sin * B.z;
      positions.push(p.x + r * nx, p.y + r * ny, p.z + r * nz);
      normals.push(nx, ny, nz);
      uvs.push(t, j / radialSegments);
    }
  }
  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + j + 1;
      const d = i * stride + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// Models.js local procedural maps (chocolate + printed foil) keep the T1
// texture registry untouched while still providing shared cached maps.
const localMapCache = new Map();
function localCanvas(size, height) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = height;
  return [c, c.getContext('2d')];
}

function localNormalCanvas(w, h, heightFn, strength = 2.2) {
  const made = localCanvas(w, h);
  if (!made) return null;
  const [c, ctx] = made;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const field = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) field[y * w + x] = heightFn(x, y);
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const xl = (x - 1 + w) % w;
      const xr = (x + 1) % w;
      const yu = (y - 1 + h) % h;
      const yd = (y + 1) % h;
      const dx = (field[y * w + xr] - field[y * w + xl]) * strength;
      const dy = (field[yd * w + x] - field[yu * w + x]) * strength;
      let nx = -dx;
      let ny = dy;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * w + x) * 4;
      d[i] = Math.round((nx * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function localTex(canvas, { srgb = true, repeat = [1, 1] } = {}) {
  if (!canvas) return null;
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function chocoMaps() {
  if (localMapCache.has('choco')) return localMapCache.get('choco');
  const out = { map: null, normalMap: null };
  const made = localCanvas(128, 128);
  if (made) {
    const [c, ctx] = made;
    const r = mulberry32(4242);
    ctx.fillStyle = '#5b301f';
    ctx.fillRect(0, 0, 128, 128);
    // Tempered chocolate swirls and fine cocoa specks.
    for (let i = 0; i < 34; i++) {
      const x = r() * 128;
      const y = r() * 128;
      const len = 16 + r() * 52;
      ctx.strokeStyle = r() > 0.5 ? `rgba(118,68,42,${0.12 + r() * 0.14})` : `rgba(42,20,11,${0.1 + r() * 0.16})`;
      ctx.lineWidth = 1.2 + r() * 3.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + len * 0.4, y + (r() - 0.5) * 16, x + len * 0.7, y + (r() - 0.5) * 16, x + len, y + (r() - 0.5) * 10);
      ctx.stroke();
    }
    for (let i = 0; i < 360; i++) {
      const x = r() * 128;
      const y = r() * 128;
      ctx.fillStyle = r() > 0.5 ? `rgba(150,92,56,${0.04 + r() * 0.08})` : `rgba(34,15,8,${0.05 + r() * 0.1})`;
      ctx.beginPath();
      ctx.arc(x, y, 0.4 + r() * 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
    out.map = localTex(c, { repeat: [2, 2] });
    const normalCanvas = localNormalCanvas(
      128,
      128,
      (x, y) =>
        Math.sin(x * 0.21 + Math.sin(y * 0.12) * 1.6) * 0.45 +
        Math.sin((x + y) * 0.37) * 0.26 +
        Math.sin(x * 0.71 - y * 0.53 + 1.7) * 0.16,
      2.6,
    );
    out.normalMap = localTex(normalCanvas, { srgb: false, repeat: [2, 2] });
  }
  localMapCache.set('choco', out);
  return out;
}

function chocoWrapperMaps() {
  if (localMapCache.has('chocoWrapper')) return localMapCache.get('chocoWrapper');
  const out = { map: null, normalMap: null };
  const made = localCanvas(256, 128);
  if (made) {
    const [c, ctx] = made;
    const r = mulberry32(8181);
    ctx.fillStyle = '#b3123f';
    ctx.fillRect(0, 0, 256, 128);
    // Foil crinkle strips and metallic sheen.
    for (let i = 0; i < 46; i++) {
      const x = r() * 256;
      const y = r() * 128;
      const len = 10 + r() * 46;
      ctx.strokeStyle = r() > 0.45 ? `rgba(255,205,180,${0.07 + r() * 0.12})` : `rgba(60,6,24,${0.08 + r() * 0.14})`;
      ctx.lineWidth = 0.8 + r() * 2.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len * 0.65, y + len * 0.78);
      ctx.stroke();
    }
    const sheen = ctx.createLinearGradient(0, 0, 256, 128);
    sheen.addColorStop(0, 'rgba(255,255,255,0.24)');
    sheen.addColorStop(0.35, 'rgba(255,255,255,0.03)');
    sheen.addColorStop(0.65, 'rgba(0,0,0,0.12)');
    sheen.addColorStop(1, 'rgba(255,220,190,0.16)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 256, 128);
    // Printed label panel: cream paper, gold border and brand copy.
    ctx.fillStyle = 'rgba(40,4,16,0.35)';
    ctx.fillRect(25, 20, 174, 92);
    ctx.fillStyle = '#f4e9d4';
    ctx.fillRect(24, 16, 174, 92);
    ctx.strokeStyle = '#e0a93f';
    ctx.lineWidth = 5;
    ctx.strokeRect(29, 21, 164, 82);
    ctx.strokeStyle = '#690d24';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(36, 28, 150, 68);
    ctx.fillStyle = '#690d24';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'italic bold 13px Georgia, serif';
    ctx.fillText('VINO A RODRÍGUEZ', 111, 43);
    ctx.font = 'bold 23px Georgia, serif';
    ctx.fillStyle = '#b3123f';
    ctx.fillText('CHOCOLATE', 111, 66);
    ctx.font = 'bold 10px Georgia, serif';
    ctx.fillStyle = '#690d24';
    ctx.fillText('CACAO · EDICIÓN FERIA', 111, 87);
    out.map = localTex(c, { repeat: [1, 1] });
    const normalCanvas = localNormalCanvas(
      256,
      128,
      (x, y) =>
        Math.sin((x * 0.9 + y * 1.25) * 0.12) * 0.4 +
        Math.sin((x - y * 0.4) * 0.28) * 0.2 +
        Math.sin(x * 0.71 + y * 0.93) * 0.08,
      2.2,
    );
    out.normalMap = localTex(normalCanvas, { srgb: false, repeat: [1, 1] });
  }
  localMapCache.set('chocoWrapper', out);
  return out;
}

function chocoBarMaterial() {
  const maps = chocoMaps();
  const params = { color: maps.map ? 0xffffff : PALETTE.chocolate, roughness: 0.42, metalness: 0.04 };
  if (maps.map) params.map = maps.map;
  if (modelDetail !== 'low' && maps.normalMap) {
    params.normalMap = maps.normalMap;
    params.normalScale = new THREE.Vector2(0.32, 0.32);
  } else if (maps.map) {
    params.bumpMap = maps.map;
    params.bumpScale = 0.01;
  }
  return cachedMat(matKey('chocolate'), () => new THREE.MeshStandardMaterial(params));
}

function chocoWrapperMaterial() {
  const maps = chocoWrapperMaps();
  const params = { color: maps.map ? 0xffffff : PALETTE.magenta, roughness: 0.28, metalness: 0.48 };
  if (maps.map) params.map = maps.map;
  if (modelDetail !== 'low' && maps.normalMap) {
    params.normalMap = maps.normalMap;
    params.normalScale = new THREE.Vector2(0.42, 0.42);
  } else if (maps.map) {
    params.bumpMap = maps.map;
    params.bumpScale = 0.01;
  }
  return cachedMat(matKey('chocoFoil'), () => new THREE.MeshStandardMaterial(params));
}

function std(key, params) {
  const scoped = Boolean(params && (params.normalMap || params.aoMap || params.bumpMap));
  const k = scoped ? matKey(key) : key;
  return cachedMat(k, () => new THREE.MeshStandardMaterial(params));
}

function phys(key, params) {
  const scoped = Boolean(params && (params.normalMap || params.aoMap || params.bumpMap));
  const k = scoped ? matKey(key) : key;
  return cachedMat(k, () => new THREE.MeshPhysicalMaterial(params));
}

// Tiny procedural studio environment used by clear glass, wine and metal.
// Without an environment map transparent materials only show attenuated
// diffuse light and metallic parts stay dark; this shared equirectangular map
// (never larger than 256x128) gives Fresnel rim highlights and soft speculars.
let studioEnvCache;
function studioEnvTexture() {
  if (studioEnvCache !== undefined) return studioEnvCache;
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    studioEnvCache = null;
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, '#fff9ee');
  sky.addColorStop(0.2, '#f3e6d2');
  sky.addColorStop(0.36, '#b7a894');
  sky.addColorStop(0.48, '#8e7f6c');
  sky.addColorStop(0.56, '#6a5d50');
  sky.addColorStop(0.75, '#332a23');
  sky.addColorStop(1, '#191512');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 256, 128);
  const softbox = (cx, cy, rx, ry, color, alpha) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  softbox(46, 30, 34, 20, '#ffffff', 0.95);
  softbox(160, 24, 26, 14, '#fff1d0', 0.8);
  softbox(210, 52, 30, 18, '#ffffff', 0.9);
  softbox(80, 54, 26, 14, '#fff1d8', 0.72);
  softbox(132, 46, 15, 9, '#e6eef8', 0.55);
  softbox(96, 96, 30, 8, '#2a211c', 0.5);
  const env = new THREE.CanvasTexture(canvas);
  env.mapping = THREE.EquirectangularReflectionMapping;
  env.colorSpace = THREE.SRGBColorSpace;
  env.needsUpdate = true;
  studioEnvCache = env;
  return env;
}

// Sample one clean paper patch so tinted wax/emboss parts stay solid instead of
// smearing the label typography across their UVs.
function constantUv(geo, u = 0.1875, v = 0.8125) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
  uv.needsUpdate = true;
  return geo;
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------
export const Materials = {
  gold: () =>
    std('gold', {
      color: PALETTE.oro,
      metalness: 1,
      roughness: 0.19,
      emissive: 0x5a3a08,
      emissiveIntensity: 0.26,
      envMap: studioEnvTexture(),
      envMapIntensity: 1.35,
    }),
  goldGlow: () =>
    std('goldGlow', {
      color: 0xf7c96a,
      metalness: 0.95,
      roughness: 0.16,
      emissive: 0xd6a044,
      emissiveIntensity: 0.62,
      envMapIntensity: 1.85,
    }),
  berry: (color) =>
    phys(`berry:${color}`, {
      color,
      roughness: 0.22,
      clearcoat: 0.92,
      clearcoatRoughness: 0.14,
      envMap: studioEnvTexture(),
      envMapIntensity: 1.5,
      ...relief('fruit', { normalScale: 0.4, aoIntensity: 0.7, bumpScale: 0.008 }),
    }),
  bloomBerry: (color) =>
    phys(`bloomBerry:${color}`, {
      color,
      roughness: 0.42,
      clearcoat: 0.46,
      clearcoatRoughness: 0.28,
      envMap: studioEnvTexture(),
      envMapIntensity: 1.25,
      sheen: 0.38,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color(0xdcc9e8),
      ...relief('fruit', { normalScale: 0.34, aoIntensity: 0.62, bumpScale: 0.007 }),
    }),
  fruit: (color) =>
    phys(`fruit:${color}`, {
      color,
      map: tex('fruit'),
      roughness: 0.26,
      clearcoat: 0.62,
      clearcoatRoughness: 0.16,
      envMap: studioEnvTexture(),
      envMapIntensity: 1.5,
      side: THREE.DoubleSide,
      ...relief('fruit', { normalScale: 0.54, aoIntensity: 0.76, bumpScale: 0.008 }),
    }),
  fruitRim: (color) =>
    phys(`fruitRim:${color}`, {
      color,
      roughness: 0.28,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
      envMap: studioEnvTexture(),
      envMapIntensity: 1.45,
      side: THREE.DoubleSide,
    }),
  flesh: (color) =>
    phys(`flesh:${color}`, {
      color,
      map: tex('fruitFlesh'),
      roughness: 0.18,
      metalness: 0,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      envMap: studioEnvTexture(),
      envMapIntensity: 1.6,
      emissive: new THREE.Color(color),
      emissiveIntensity: 0.08,
      side: THREE.DoubleSide,
    }),
  castIron: (color = 0x1b1d22, variant = 'standard') =>
    std(`castIron:${variant}`, {
      color,
      metalness: 0.92,
      roughness: 0.3,
      envMap: studioEnvTexture(),
      envMapIntensity: 1.35,
    }),
  hempFuse: () => std('hempFuse', { color: 0xc9a869, roughness: 0.86, metalness: 0.02 }),
  fuseSpark: () =>
    std('fuseSpark', {
      color: 0xfff4cc,
      emissive: 0xffa72e,
      emissiveIntensity: 2.6,
      roughness: 0.26,
      metalness: 0,
    }),
  rotten: () =>
    std('rotten', {
      color: 0x44301b,
      roughness: 0.9,
      metalness: 0,
      flatShading: false,
      ...relief('fruit', { normalScale: 0.75, aoIntensity: 0.9, bumpScale: 0.012 }),
    }),
  bottle: (color, emissive = 0x000000) =>
    phys(`bottle:${color}:${emissive}`, {
      color,
      roughness: 0.035,
      metalness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      envMap: studioEnvTexture(),
      envMapIntensity: 1.9,
      ior: 1.5,
      specularIntensity: 1.05,
      specularColor: 0xd8e7c9,
      emissive,
      emissiveIntensity: emissive ? 0.32 : 0,
    }),
  glass: () =>
    phys('glass', {
      color: 0x80958c,
      roughness: 0.015,
      metalness: 0,
      transparent: true,
      opacity: 0.16,
      clearcoat: 1,
      clearcoatRoughness: 0.015,
      envMap: studioEnvTexture(),
      envMapIntensity: 2.8,
      ior: 1.5,
      specularIntensity: 1,
      specularColor: 0xffffff,
      reflectivity: 1,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  wine: (color = 0x781f3a) =>
    phys(`wine:${color}`, {
      color,
      roughness: 0.03,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMap: studioEnvTexture(),
      envMapIntensity: 2.9,
      ior: 1.38,
      specularIntensity: 1.05,
      transparent: true,
      opacity: 0.86,
    }),
  wineSurface: (color = 0xa8183e) =>
    phys(`wineSurface:${color}`, {
      color,
      roughness: 0.035,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMap: studioEnvTexture(),
      envMapIntensity: 1.3,
      ior: 1.4,
      specularIntensity: 1.1,
      emissive: new THREE.Color(color).multiplyScalar(0.35),
      emissiveIntensity: 0.5,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
    }),
  cork: () =>
    std('cork', {
      map: tex('cork'),
      roughness: 0.9,
      ...relief('cork', { normalScale: 0.8, aoIntensity: 0.85, bumpScale: 0.014 }),
    }),
  wood: () =>
    std('wood', {
      map: tex('wood'),
      roughness: 0.73,
      ...relief('wood', { normalScale: 0.85, aoIntensity: 0.86, bumpScale: 0.014 }),
    }),
  woodLight: () =>
    std('woodLight', {
      map: tex('woodLight'),
      roughness: 0.67,
      ...relief('woodLight', { normalScale: 0.8, aoIntensity: 0.82, bumpScale: 0.014 }),
    }),
  woodDark: () =>
    std('woodDark', {
      map: tex('woodDark'),
      roughness: 0.76,
      ...relief('woodDark', { normalScale: 0.88, aoIntensity: 0.9, bumpScale: 0.018 }),
    }),
  barrelWood: () =>
    std('barrelWood', {
      map: tex('barrel'),
      roughness: 0.73,
      ...relief('barrel', { normalScale: 0.9, aoIntensity: 0.88, bumpScale: 0.016 }),
    }),
  metal: () => std('metal', { color: 0x8c8173, metalness: 0.88, roughness: 0.3, envMapIntensity: 1.3 }),
  iron: () => std('iron', { color: 0x43333a, metalness: 0.82, roughness: 0.42, envMapIntensity: 1.05 }),
  copper: () => std('copper', { color: 0xc5853e, metalness: 0.88, roughness: 0.28, envMapIntensity: 1.35 }),
  stem: () => std('stem', { color: 0x62452a, roughness: 0.82 }),
  leaf: () =>
    std('leaf', {
      color: PALETTE.hoja,
      map: tex('leaf'),
      roughness: 0.7,
      side: THREE.DoubleSide,
      ...relief('leaf', { normalScale: 0.88, aoIntensity: 0.82, bumpScale: 0.005 }),
    }),
  leafDry: () =>
    std('leafDry', {
      color: PALETTE.hojaSeca,
      map: tex('leaf'),
      roughness: 0.86,
      side: THREE.DoubleSide,
      ...relief('leaf', { normalScale: 0.72, aoIntensity: 0.76, bumpScale: 0.004 }),
    }),
  stone: () =>
    std('stone', {
      color: 0x7b7066,
      map: tex('stone'),
      roughness: 0.84,
      flatShading: true,
      ...relief('stone', { normalScale: 0.9, aoIntensity: 0.9, bumpScale: 0.013 }),
    }),
  crate: () =>
    std('crate', {
      map: tex('crate'),
      roughness: 0.71,
      ...relief('crate', { normalScale: 0.85, aoIntensity: 0.86, bumpScale: 0.016 }),
    }),
  weave: () =>
    std('weave', {
      map: tex('weave'),
      roughness: 0.76,
      side: THREE.DoubleSide,
      ...relief('weave', { normalScale: 0.75, aoIntensity: 0.82, bumpScale: 0.01 }),
    }),
  cream: () => std('cream', { color: PALETTE.crema, roughness: 0.46 }),
  bordo: () => std('bordo', { color: PALETTE.bordo, roughness: 0.4 }),
  vino: () => std('vino', { color: PALETTE.vino, roughness: 0.4 }),
  negro: () => std('negro', { color: PALETTE.negro, roughness: 0.7 }),
  vineyard: () =>
    std('vineyard', {
      map: tex('vineyard'),
      roughness: 0.94,
      ...relief('vineyard', { normalScale: 0.7, aoIntensity: 0.8, bumpScale: 0.01 }),
    }),
  marble: () =>
    std('marble', {
      map: tex('marble'),
      roughness: 0.27,
      metalness: 0.18,
      envMapIntensity: 1.25,
      ...relief('marble', { normalScale: 0.55, aoIntensity: 0.7, bumpScale: 0.008 }),
    }),
  label: (name = 'labelReserva') =>
    std(`label:${name}`, { map: tex(name), roughness: 0.52 }),
};

// ---------------------------------------------------------------------------
// Object geometry helpers
// ---------------------------------------------------------------------------
const BOTTLE_PROFILE = [
  [0, 0.13],
  [0.12, 0.11],
  [0.24, 0.045],
  [0.33, 0],
  [0.382, 0.03],
  [0.4, 0.09],
  [0.4, 1.76],
  [0.392, 1.88],
  [0.36, 2.02],
  [0.285, 2.16],
  [0.2, 2.3],
  [0.168, 2.39],
  [0.155, 2.48],
  [0.155, 2.72],
  [0.178, 2.78],
  [0.186, 2.82],
  [0.178, 2.86],
  [0.155, 2.885],
  [0.155, 2.915],
  [0.178, 2.935],
  [0.184, 2.955],
  [0.16, 2.97],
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
// Wine body fills the bowl interior without touching the glass wall.
const GLASS_WINE_PROFILE = [
  [0, 0],
  [0.15, 0],
  [0.24, 0.09],
  [0.33, 0.25],
  [0.395, 0.4],
  [0.4, 0.43],
];
// Meniscus membrane: the wine surface climbs the glass wall, so its rim sits
// higher than the centre and catches a brighter specular highlight.
const GLASS_MENISCUS_PROFILE = [
  [0, 0.428],
  [0.24, 0.428],
  [0.35, 0.431],
  [0.392, 0.441],
  [0.402, 0.452],
];
// Stylized oak barrel sized to read as a substantial prop next to the
// ~3-unit bottle, ~1.1-unit crate and ~2.3-unit cart bed.
const BARREL_HEIGHT = 2.35;
const BARREL_PROFILE = [
  [0, 0],
  [0.73, 0],
  [0.9, 0.15],
  [1.02, 0.66],
  [1.08, 1.175],
  [1.02, 1.69],
  [0.9, 2.2],
  [0.75, 2.35],
  [0.7, 2.35],
  [0.68, 2.27],
];
const BARREL_INTERIOR_PROFILE = [
  [0, 0.09],
  [0.62, 0.09],
  [0.76, 0.19],
  [0.88, 0.52],
  [0.93, 1.03],
  [0.93, 1.37],
  [0.88, 1.73],
  [0.78, 2.04],
  [0.66, 2.23],
];
const CORK_PROFILE = [
  [0, -0.275],
  [0.145, -0.275],
  [0.165, -0.255],
  [0.171, -0.17],
  [0.177, 0],
  [0.19, 0.14],
  [0.2, 0.232],
  [0.2, 0.255],
  [0.18, 0.275],
  [0, 0.275],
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
    color: 0xd2181f,
    offset: 0.72,
    radius: 0.74,
    flesh: 0xf9edbe,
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
    color: 0xd3d227,
    offset: 0.84,
    radius: 0.6,
    flesh: 0xfaf2c8,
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
    color: 0xf67a38,
    offset: 0.66,
    radius: 0.7,
    flesh: 0xffb066,
  },
};

export const CLUSTER_BERRY_COUNT = 16;

function hashString(value) {
  let h = 2166136261;
  const s = String(value);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Distinct silhouettes, berry scales and materials per cluster kind.
const CLUSTER_PROFILES = {
  red: {
    material: () => Materials.berry(PALETTE.uvaTinta),
    flesh: 0xb01646,
    emitter: 0,
    topY: 0.62,
    height: 1.14,
    shoulder: 0.43,
    taper: 0.82,
    berry: 0.155,
    yScale: 1.1,
    zRatio: 0.86,
    jitter: 0.12,
    tilt: 0.85,
    tint: [0.98, 0.92, 1.04],
    leafScale: 0.85,
    leafRotZ: -0.8,
  },
  white: {
    material: () => Materials.bloomBerry(PALETTE.uvaBlanca),
    flesh: 0xeee08e,
    emitter: 0,
    topY: 0.64,
    height: 1.2,
    shoulder: 0.44,
    taper: 0.88,
    berry: 0.168,
    yScale: 1.08,
    zRatio: 0.88,
    jitter: 0.14,
    tilt: 0.9,
    tint: [1.02, 1.0, 0.9],
    leafScale: 0.86,
    leafRotZ: -0.74,
  },
  malbec: {
    material: () => Materials.bloomBerry(PALETTE.uvaMalbec),
    flesh: 0x7a1348,
    emitter: 0,
    topY: 0.58,
    height: 1.04,
    shoulder: 0.355,
    taper: 0.78,
    berry: 0.142,
    yScale: 1.13,
    zRatio: 0.84,
    jitter: 0.08,
    tilt: 0.7,
    tint: [0.88, 0.86, 1.1],
    leafScale: 0.8,
    leafRotZ: -0.9,
  },
  torrontes: {
    material: () => Materials.bloomBerry(PALETTE.uvaTorrontes),
    flesh: 0xf4e48c,
    emitter: 0,
    topY: 0.66,
    height: 1.32,
    shoulder: 0.455,
    taper: 0.95,
    berry: 0.185,
    yScale: 1.05,
    zRatio: 0.9,
    jitter: 0.26,
    tilt: 1.1,
    tint: [1.04, 0.98, 0.86],
    leafScale: 0.9,
    leafRotZ: -0.68,
  },
  gold: {
    material: () => Materials.goldGlow(),
    flesh: 0xf6d27a,
    emitter: 0.9,
    topY: 0.62,
    height: 1.18,
    shoulder: 0.41,
    taper: 0.84,
    berry: 0.16,
    yScale: 1.1,
    zRatio: 0.86,
    jitter: 0.14,
    tilt: 0.95,
    tint: [1.05, 0.98, 0.86],
    leafScale: 0.88,
    leafRotZ: -0.76,
  },
  special: {
    material: () => Materials.berry(0xb02a74),
    flesh: 0xa63a78,
    emitter: 0.35,
    topY: 0.66,
    height: 1.3,
    shoulder: 0.385,
    taper: 0.72,
    berry: 0.172,
    yScale: 1.18,
    zRatio: 0.82,
    jitter: 0.17,
    tilt: 1.0,
    tint: [1.05, 0.9, 1.02],
    leafScale: 0.9,
    leafRotZ: -0.86,
  },
  rotten: {
    material: () => Materials.rotten(),
    flesh: 0x4a3524,
    emitter: 0,
    topY: 0.52,
    height: 0.86,
    shoulder: 0.44,
    taper: 0.62,
    berry: 0.132,
    yScale: 0.82,
    zRatio: 0.96,
    jitter: 0.32,
    tilt: 1.35,
    tint: [0.9, 0.84, 0.72],
    leafScale: 0.78,
    leafRotZ: -1.16,
  },
};

function clusterProfile(kind) {
  return Object.prototype.hasOwnProperty.call(CLUSTER_PROFILES, kind)
    ? CLUSTER_PROFILES[kind]
    : CLUSTER_PROFILES.red;
}

function normalizeClusterOptions(options = {}) {
  const rawCount = options.count === undefined ? CLUSTER_BERRY_COUNT : options.count;
  const countNum = Number(rawCount);
  const count = Number.isFinite(countNum) ? Math.max(1, Math.floor(countNum)) : CLUSTER_BERRY_COUNT;
  const rawSeed = options.seed === undefined ? 1 : options.seed;
  const seedNum = Number(rawSeed);
  const seed = Number.isFinite(seedNum) ? seedNum : 1;
  let variation = 1;
  if (options.variation === false) variation = 0;
  else if (options.variation !== undefined && options.variation !== null) {
    const variationNum = Number(options.variation);
    variation = Number.isFinite(variationNum) ? Math.max(0, variationNum) : 1;
  }
  return { count, seed, variation };
}

function clusterVariantKey({ count, seed, variation }) {
  return `${count}:${seed}:${Math.round(variation * 1000)}`;
}

function buildClusterLayout(kind, options = {}) {
  const profile = clusterProfile(kind);
  const { count, seed, variation } = normalizeClusterOptions(options);
  const seedBase =
    (hashString(kind) ^
      Math.imul(Math.round(seed * 1000) | 0, 0x9e3779b1) ^
      Math.imul(Math.round(variation * 1000) | 0, 0x85ebca6b)) >>>
    0;
  const rng = mulberry32(seedBase || 1);
  const items = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.62 : i / (count - 1); // 0 = tip, 1 = shoulders
    const ringCurve = 0.05 + profile.shoulder * Math.pow(t, profile.taper);
    const angle = i * 2.39996 + t * 2.2 + (rng() - 0.5) * 0.6 * variation;
    const radialJitter = 1 + (rng() - 0.5) * 0.5 * profile.jitter * variation;
    const ring = ringCurve * radialJitter;
    const y = profile.topY - (1 - t) * profile.height + (rng() - 0.5) * (0.07 + profile.jitter * 0.15) * variation;
    const x = Math.cos(angle) * ring;
    const z = Math.sin(angle) * ring * profile.zRatio;
    const size = profile.berry * (0.88 + 0.24 * t) * (1 + (rng() - 0.5) * 0.2 * variation);
    const sx = size;
    const sy = size * profile.yScale * (1 + (rng() - 0.5) * 0.12 * variation);
    const sz = size * (1 + (rng() - 0.5) * 0.14 * variation);
    const tiltX = Math.sin(angle) * 0.34 * variation + (rng() - 0.5) * 0.95 * profile.tilt * variation;
    const tiltZ = -Math.cos(angle) * 0.34 * variation + (rng() - 0.5) * 0.95 * profile.tilt * variation;
    const tiltY = (rng() - 0.5) * 1.5 * profile.tilt * variation;
    const shade = 1 + (rng() - 0.5) * 0.16 * variation;
    const clampColor = (v) => Math.max(0.45, Math.min(1.3, v));
    const color = new THREE.Color().setRGB(
      clampColor(shade * profile.tint[0] + (rng() - 0.5) * 0.06 * variation),
      clampColor(shade * profile.tint[1] + (rng() - 0.5) * 0.06 * variation),
      clampColor(shade * profile.tint[2] + (rng() - 0.5) * 0.06 * variation),
    );
    items.push({ x, y, z, sx, sy, sz, tiltX, tiltY, tiltZ, color, side: x >= 0 ? 1 : -1 });
  }
  return items;
}

function berryGeometry() {
  return cachedDetailGeo('berry', (detail) => {
    const seg = detail === 'high' ? [14, 12] : detail === 'medium' ? [10, 8] : [6, 5];
    return new THREE.SphereGeometry(1, seg[0], seg[1]);
  });
}

function tendrilGeometry() {
  return cachedDetailGeo('clusterTendril', (detail) => {
    const stepCount = detail === 'high' ? 18 : detail === 'medium' ? 12 : 7;
    const pts = [];
    for (let k = 0; k <= stepCount; k++) {
      const t = k / stepCount;
      const a = t * Math.PI * 2.8;
      pts.push(new THREE.Vector3(
        Math.cos(a) * (0.09 + t * 0.09),
        t * 0.44,
        Math.sin(a) * (0.09 + t * 0.09),
      ));
    }
    const tubular = detail === 'high' ? 22 : detail === 'medium' ? 14 : 7;
    const radial = detail === 'high' ? 6 : 4;
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), tubular, 0.016, radial, false);
  });
}

function rachisPoints(profile) {
  const top = profile.topY + 0.38;
  const bottom = profile.topY - profile.height - 0.02;
  const y1 = top - 0.16;
  const y2 = top - 0.42;
  const y3 = (top + bottom) * 0.56;
  const y4 = (top + bottom) * 0.36;
  const y5 = bottom + 0.12;
  return [
    new THREE.Vector3(0, top, 0),
    new THREE.Vector3(0.028, y1, -0.012),
    new THREE.Vector3(-0.018, y2, 0.02),
    new THREE.Vector3(0.02, y3, -0.014),
    new THREE.Vector3(-0.02, y4, 0.018),
    new THREE.Vector3(0.012, y5, -0.008),
    new THREE.Vector3(0, bottom, 0),
  ];
}

function anchorOnRachis(points, y) {
  if (y >= points[0].y) return points[0].clone();
  const last = points[points.length - 1];
  if (y <= last.y) return last.clone();
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (y <= a.y && y >= b.y) {
      const span = a.y - b.y || 1;
      const t = (a.y - y) / span;
      return new THREE.Vector3().lerpVectors(a, b, t);
    }
  }
  return last.clone();
}

function clusterStemGeometry(kind, options = {}, side = 0) {
  const profile = clusterProfile(kind);
  const normalized = normalizeClusterOptions(options);
  const layout = buildClusterLayout(kind, normalized);
  const base = `clusterStem:${kind}:${clusterVariantKey(normalized)}${side ? `:${side}` : ''}`;
  return mergedDetailGeo(base, (detail) => {
    const parts = [];
    const rachis = rachisPoints(profile);
    const curve = new THREE.CatmullRomCurve3(rachis);
    const segments = detail === 'high' ? 10 : detail === 'medium' ? 7 : 4;
    const sampled = curve.getPoints(segments);
    const radial = detail === 'high' ? 6 : detail === 'medium' ? 5 : 4;
    for (let i = 0; i < sampled.length - 1; i++) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      const r0 = 0.03 - 0.019 * t0;
      const r1 = 0.03 - 0.019 * t1;
      const limb = limbGeometry(sampled[i], sampled[i + 1], r0, r1, radial);
      if (limb) parts.push(limb);
    }
    for (const b of layout) {
      if (side !== 0 && b.side !== side) continue;
      const start = anchorOnRachis(rachis, b.y + b.sy * 0.18);
      const end = new THREE.Vector3(b.x, b.y, b.z);
      if (start.distanceTo(end) < 0.02) continue;
      const stemEnd = start.clone().lerp(end, 0.92);
      const pedicel = limbGeometry(start, stemEnd, 0.015, 0.008, detail === 'high' ? 5 : 4);
      if (pedicel) parts.push(pedicel);
    }
    if (side >= 0) {
      parts.push(
        placed(tendrilGeometry(), {
          pos: [0.015, profile.topY + 0.2, -0.04],
          rot: [0.15, 0.4, -0.55],
          scale: 0.85,
        }),
      );
    }
    return parts;
  });
}

function leafGeometry(variant = 'green') {
  const dry = variant === 'dry';
  return cachedDetailGeo(dry ? 'leaf:dry' : 'leaf', (detail) => {
    const segY = detail === 'high' ? 24 : detail === 'medium' ? 14 : 8;
    const segX = detail === 'high' ? 12 : detail === 'medium' ? 8 : 5;
    const cols = segX + 1;
    const positions = [];
    const uvs = [];
    const indices = [];
    const curl = dry ? 1.45 : 1;
    for (let iy = 0; iy <= segY; iy++) {
      const t = iy / segY;
      const s = Math.max(Math.sin(Math.PI * t), 0);
      // Rounded ovate silhouette: broad shoulders around t≈0.42 and a soft
      // pointed tip; no per-row sawtooth that would read as origami facets.
      const body = Math.pow(s, 0.62) * (0.84 + 0.16 * Math.cos((t - 0.42) * Math.PI * 1.6));
      const scallop = 1 + 0.025 * Math.sin(t * Math.PI * 3) * s;
      const halfWidth = Math.max(0.0015, 0.43 * body * scallop);
      for (let ix = 0; ix <= segX; ix++) {
        const u = (ix / segX) * 2 - 1;
        const absU = Math.abs(u);
        const x = u * halfWidth;
        const y = t - 0.5;
        // Cupped blade: smooth bowl across the leaf with a lengthwise arch.
        let z = -Math.pow(absU, 1.9) * 0.2 * curl * (0.45 + 0.55 * s);
        z += Math.sin((t - 0.5) * Math.PI) * 0.055 * curl;
        z += Math.sin(t * Math.PI * 2) * 0.012 * curl;
        // Raised midrib tapering toward the tip.
        const midrib = Math.exp(-Math.pow(absU / 0.12, 2));
        z += midrib * (0.055 + 0.022 * (1 - t)) * curl * Math.pow(s, 0.35);
        // Branching side veins sweep diagonally from the midrib to the margin.
        const veinPhase = (t * 5.4 - absU * 1.15) * Math.PI * 2;
        const veinRidge = Math.pow(Math.max(0, Math.cos(veinPhase)), 5);
        z += veinRidge * 0.024 * (1 - absU * 0.6) * Math.pow(s, 0.4) * curl;
        positions.push(x, y, z);
        uvs.push(u * 0.5 + 0.5, t);
      }
    }
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iy * cols + ix;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  });
}

function fruitGeometry(kind, half = 0) {
  const def = FRUIT_PROFILES[kind];
  return cachedDetailGeo(`fruit:${kind}:${half}`, (detail) => {
    const fullSeg = detail === 'high' ? 24 : detail === 'medium' ? 16 : 10;
    const halfSeg = detail === 'high' ? 14 : detail === 'medium' ? 10 : 7;
    const geo =
      half === 0
        ? lathe(def.points, fullSeg)
        : lathe(def.points, halfSeg, half === 1 ? 0 : Math.PI, Math.PI);
    const pos = geo.attributes.position;
    const seed = kind === 'apple' ? 0.6 : kind === 'pear' ? 1.7 : 2.8;
    const maxY = def.points[def.points.length - 1][1] || 1;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 1e-5) continue;
      const theta = Math.atan2(z, x);
      const h = Math.max(0, Math.min(1, y / maxY));
      const lobe = 1 + 0.022 * Math.sin(theta * 3 + seed) * Math.sin(Math.PI * h);
      const crease =
        kind === 'peach'
          ? 1 - 0.035 * Math.exp(-Math.pow((theta - 0.4) / 0.18, 2)) * Math.sin(Math.PI * h)
          : 1;
      const factor = lobe * crease;
      pos.setX(i, x * factor);
      pos.setZ(i, z * factor);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  });
}

function fruitStemGeometry() {
  return mergedDetailGeo('fruitStem', (detail) => {
    const radial = detail === 'high' ? 8 : detail === 'medium' ? 6 : 5;
    const a = new THREE.Vector3(0, -0.17, 0);
    const b = new THREE.Vector3(0.018, 0.02, 0.008);
    const c = new THREE.Vector3(0.06, 0.17, 0.015);
    return [
      limbGeometry(a, b, 0.05, 0.036, radial),
      limbGeometry(b, c, 0.036, 0.026, radial),
    ].filter(Boolean);
  });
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
  const opts = options && typeof options === 'object' ? options : {};
  const { leaf = true } = opts;
  const profile = clusterProfile(kind);
  if (kind === 'rotten') {
    // Rotten clusters are penalty items (-points): they render as a lit-fuse
    // bomb while keeping their `grapes-rotten` kind and emitter contract.
    const bomb = createBomb('rotten');
    bomb.userData.kind = 'grapes-rotten';
    bomb.userData.emitter = profile.emitter;
    for (const child of bomb.children) child.userData.emitter = profile.emitter;
    return bomb;
  }
  const layout = buildClusterLayout(kind, opts);
  const group = new THREE.Group();
  const mesh = new THREE.InstancedMesh(berryGeometry(), profile.material(), Math.max(1, layout.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < layout.length; i++) {
    const b = layout[i];
    v.set(b.x, b.y, b.z);
    e.set(b.tiltX, b.tiltY, b.tiltZ);
    q.setFromEuler(e);
    s.set(b.sx, b.sy, b.sz);
    m.compose(v, q, s);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, b.color);
  }
  mesh.count = layout.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.userData.emitter = profile.emitter;
  group.add(mesh);

  const stem = new THREE.Mesh(clusterStemGeometry(kind, opts), Materials.stem());
  stem.castShadow = true;
  group.add(stem);
  if (leaf) {
    const dry = kind === 'rotten';
    const l = new THREE.Mesh(
      leafGeometry(dry ? 'dry' : 'green'),
      dry ? Materials.leafDry() : Materials.leaf(),
    );
    l.scale.setScalar(profile.leafScale);
    l.position.set(0.22, profile.topY + 0.24, 0);
    l.rotation.set(0.15, 0, profile.leafRotZ);
    group.add(l);
  }
  group.userData.kind = `grapes-${kind}`;
  return group;
}

function createClusterHalves(kind, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const profile = clusterProfile(kind);
  const material = profile.material();
  const layout = buildClusterLayout(kind, opts);
  const variantKey = clusterVariantKey(normalizeClusterOptions(opts));
  const halves = [];
  for (const side of [1, -1]) {
    const g = new THREE.Group();
    const items = layout.filter((b) => (side > 0 ? b.side > 0 : b.side <= 0));
    const mesh = new THREE.InstancedMesh(berryGeometry(), material, Math.max(1, items.length));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    items.forEach((b, i) => {
      v.set(b.x, b.y, b.z);
      e.set(b.tiltX, b.tiltY, b.tiltZ);
      q.setFromEuler(e);
      s.set(b.sx, b.sy, b.sz);
      m.compose(v, q, s);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, b.color);
    });
    mesh.count = items.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.userData.emitter = profile.emitter;
    g.add(mesh);
    const stem = new THREE.Mesh(clusterStemGeometry(kind, opts, side), Materials.stem());
    stem.castShadow = true;
    g.add(stem);
    // Glistening sliced-berry pulp on the inner split plane (x ≈ 0) so cut
    // cluster halves clearly show wet juice and pulp instead of a hollow gap.
    const pulp = new THREE.Mesh(
      mergedDetailGeo(`clusterPulp:${kind}:${variantKey}:${side}`, (detail) => {
        const blob = cachedDetailGeo('clusterPulpBlob', (d) =>
          new THREE.SphereGeometry(1, d === 'high' ? 10 : d === 'medium' ? 7 : 5, d === 'high' ? 8 : d === 'medium' ? 6 : 4),
        );
        const parts = [];
        for (const b of items) {
          if (Math.abs(b.x) >= b.sx) continue;
          parts.push(
            placed(blob, {
              pos: [side * 0.012, b.y, b.z],
              scale: [Math.max(0.03, b.sx * 0.16), b.sy * 0.72, b.sz * 0.72],
            }),
          );
        }
        if (!parts.length) {
          parts.push(
            placed(blob, {
              pos: [side * 0.012, profile.topY - profile.height * 0.5, 0],
              scale: [0.03, 0.12, 0.12],
            }),
          );
        }
        const drops = detail === 'low' ? 1 : 2;
        for (let i = 0; i < drops; i++) {
          const yy = profile.topY - profile.height * (0.32 + i * 0.34);
          parts.push(placed(blob, { pos: [side * 0.05, yy, i === 0 ? 0.06 : -0.06], scale: [0.045, 0.045, 0.045] }));
        }
        return parts;
      }),
      Materials.flesh(profile.flesh),
    );
    g.add(pulp);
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
  const stem = new THREE.Mesh(fruitStemGeometry(), Materials.stem());
  stem.position.y = def.points[def.points.length - 1][1] - def.offset + 0.08;
  stem.rotation.z = 0.18;
  group.add(stem);
  attachLeaf(group, 0.5, stem.position.y - 0.05, -0.9);
  group.userData.kind = kind;
  return group;
}

function createFruitHalves(kind) {
  const def = FRUIT_PROFILES[kind];
  const capRadius = def.radius * 0.88;
  const halves = [];
  for (const h of [1, 2]) {
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(fruitGeometry(kind, h), Materials.fruit(def.color));
    mesh.position.y = -def.offset;
    g.add(mesh);
    const capY = -def.offset + def.offset * 0.92;
    // Glossy juicy cut disc + tiny protruding juice-drop beads in one mesh.
    const cap = new THREE.Mesh(
      mergedDetailGeo(`fruitCapJuice:${kind}`, (detail) => {
        const segments = detail === 'high' ? 14 : detail === 'medium' ? 10 : 7;
        const bead = cachedDetailGeo('fruitJuiceBead', (d) =>
          new THREE.SphereGeometry(0.055, d === 'high' ? 10 : 6, d === 'high' ? 8 : 5),
        );
        const parts = [new THREE.CircleGeometry(capRadius, segments, 0, Math.PI)];
        const spots = [
          [capRadius * 0.42, capRadius * 0.32, 0.035, 1.15],
          [-capRadius * 0.3, capRadius * 0.52, 0.03, 0.9],
          [capRadius * 0.08, capRadius * 0.74, 0.028, 0.8],
        ];
        const beads = detail === 'low' ? 2 : 3;
        for (let i = 0; i < beads; i++) {
          const [bx, by, bz, bs] = spots[i];
          parts.push(placed(bead, { pos: [bx, by, bz], scale: [bs, bs * 0.9, bs * 0.62] }));
        }
        return parts;
      }),
      Materials.flesh(def.flesh),
    );
    cap.rotation.y = h === 1 ? Math.PI / 2 : -Math.PI / 2;
    cap.position.y = capY;
    g.add(cap);
    // Thin outer skin-rim ring wrapping the cut edge.
    const rim = new THREE.Mesh(
      cachedDetailGeo(`fruitCapRim:${kind}`, (detail) => {
        const segments = detail === 'high' ? 18 : detail === 'medium' ? 12 : 8;
        return new THREE.TorusGeometry(capRadius, 0.028, 6, segments, Math.PI);
      }),
      Materials.fruitRim(def.color),
    );
    rim.rotation.y = cap.rotation.y;
    rim.position.y = capY;
    g.add(rim);
    halves.push(g);
  }
  return halves;
}

/**
 * Build a sliceable Grape Ninja object: the intact model plus two prebuilt
 * halves that become visible when the object is cut.
 * Returns { group, halves: [right, left], radius }.
 */
export function createSliceable(kind, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  if (typeof kind === 'string' && kind.startsWith('grapes-')) {
    const sub = kind.slice('grapes-'.length);
    const resolved = Object.prototype.hasOwnProperty.call(CLUSTER_PROFILES, sub) ? sub : 'red';
    return {
      group: createGrapeCluster(resolved, opts),
      halves: createClusterHalves(resolved, opts),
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
  return { group: createGrapeCluster('red', opts), halves: createClusterHalves('red', opts), radius: 0.58 };
}

export function createBottle(kind = 'red', options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const group = new THREE.Group();
  const tone = kind === 'tinto' ? 'red' : kind === 'blanco' ? 'white' : kind === 'rosado' ? 'rose' : kind;
  const isGold = tone === 'gold';
  const glassColor = isGold ? 0x8a5a1e : tone === 'white' ? 0x3d4a20 : tone === 'rose' ? 0x9a5560 : 0x17331f;
  const bottleMat = isGold ? Materials.goldGlow() : Materials.bottle(glassColor);
  // Glass body (with punt cavity), shoulder seam and punt ring share one
  // material: bake them into a single mesh. The three gold foil rings merge
  // into a second mesh.
  const bodyGeo = mergedGeo('bottleBody', () => [
    placed(cachedGeo('bottle', () => lathe(BOTTLE_PROFILE, 26)), { pos: [0, -1.485, 0] }),
    placed(cachedGeo('bottleSeam', () => new THREE.TorusGeometry(0.402, 0.012, 6, 26)), { pos: [0, 0.295, 0], rot: [Math.PI / 2, 0, 0] }),
    placed(cachedGeo('bottlePunt', () => new THREE.TorusGeometry(0.345, 0.014, 6, 24)), { pos: [0, -1.478, 0], rot: [Math.PI / 2, 0, 0] }),
  ]);
  const bottle = new THREE.Mesh(bodyGeo, bottleMat);
  bottle.castShadow = true;
  group.add(bottle);

  const labelName = opts.label || (isGold ? 'labelGranReserva' : tone === 'white' ? 'labelBlanco' : tone === 'rose' ? 'labelMercado' : 'labelReserva');
  // The label texture is a full front panel, so only the camera-facing arc
  // wraps the bottle (centered on the existing rotation.y = PI front face).
  const labelArc = 2.7;
  const band = new THREE.Mesh(
    cachedGeo(
      'bottleLabel',
      () => new THREE.CylinderGeometry(0.404, 0.404, 1.1, 16, 1, true, Math.PI - labelArc / 2, labelArc),
    ),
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
      placed(cachedGeo('bottleCapsuleRim', () => new THREE.TorusGeometry(0.199, 0.012, 6, 22)), { pos: [0, 1.405, 0], rot: [Math.PI / 2, 0, 0] }),
    ]),
    Materials.gold(),
  );
  group.add(goldRims);

  const capsuleBaseY = 1.2;
  const capsule = new THREE.Mesh(
    mergedGeo('bottleCapsule', () => [
      // Sleeve, dome and skirt clear the widest neck lip ring (r≈0.186) so the
      // glass never pokes through the foil with a sawtooth intersection.
      placed(cachedGeo('bottleCapsuleSleeve', () => new THREE.CylinderGeometry(0.198, 0.194, 0.42, 20)), {}),
      placed(cachedGeo('bottleCapsuleTop', () => new THREE.LatheGeometry(
        [[0.198, 0.2], [0.198, 0.272], [0.187, 0.286], [0.155, 0.294], [0, 0.297]].map(([r, y]) => new THREE.Vector2(r, y)),
        24,
      )), {}),
      placed(cachedGeo('bottleCapsuleTopRing', () => new THREE.TorusGeometry(0.196, 0.012, 6, 22)), {
        pos: [0, 0.213, 0],
        rot: [Math.PI / 2, 0, 0],
      }),
      placed(cachedGeo('bottleCapsuleSkirt', () => new THREE.CylinderGeometry(0.199, 0.22, 0.075, 20, 1, true)), {
        pos: [0, -0.22, 0],
      }),
    ]),
    isGold ? Materials.gold() : tone === 'white' ? Materials.gold() : Materials.bordo(),
  );
  capsule.position.y = capsuleBaseY;
  group.add(capsule);

  const neckTopY = -1.485 + 2.97;
  group.userData.kind = `bottle-${tone}`;
  group.userData.parts = { capsule, capsuleBaseY, neckTopY };
  group.userData.neck = { x: 0, y: neckTopY, z: 0 };
  return group;
}

export function createGlass(kind = 'red', options = {}) {
  const group = new THREE.Group();
  const tone = kind === 'tinto' ? 'red' : kind === 'blanco' ? 'white' : kind;
  // Bowl, rim, stem collar and foot are all the same glass material: one mesh.
  const glass = new THREE.Mesh(
    mergedGeo('glassShell', () => [
      placed(cachedGeo('glass', () => lathe(GLASS_PROFILE, 32)), { pos: [0, -1.25, 0] }),
      placed(cachedGeo('glassRim', () => new THREE.TorusGeometry(0.548, 0.018, 6, 36)), { pos: [0, 1.25, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(cachedGeo('glassCollar', () => new THREE.TorusGeometry(0.088, 0.022, 6, 22)), { pos: [0, -0.27, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(cachedGeo('glassFoot', () => new THREE.TorusGeometry(0.46, 0.016, 6, 36)), { pos: [0, -1.246, 0], rot: [Math.PI / 2, 0, 0] }),
    ]),
    Materials.glass(),
  );
  glass.renderOrder = 2;
  group.add(glass);
  if (tone !== 'empty') {
    const liquid = new THREE.Mesh(
      cachedGeo('glassLiquid', () => lathe(GLASS_WINE_PROFILE, 32)),
      Materials.wine(tone === 'white' ? 0xe9cf7a : 0x7d1631),
    );
    group.add(liquid);
    // Brighter curved meniscus surface on top of the wine body, safely inside
    // the bowl: its rim rises toward the glass wall and catches the highlight.
    const surface = new THREE.Mesh(
      cachedGeo('glassMeniscus', () => lathe(GLASS_MENISCUS_PROFILE.slice().reverse(), 32)),
      Materials.wineSurface(tone === 'white' ? 0xf6e2a0 : 0xb01a44),
    );
    group.add(surface);
  }
  group.userData.kind = `glass-${tone}`;
  return group;
}

/** Golden flying cork (Grape Ninja special). */
export function createCorkGold(options = {}) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(corkGeometry(), Materials.goldGlow());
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
  const HEIGHT = 0.4;
  const RADIUS = 0.62;
  const HALF_ANGLE = 0.52;
  const YAW = 0.25;
  const BEVEL = 0.012;
  const faceNormal = new THREE.Vector3(-Math.sin(HALF_ANGLE), 0, Math.cos(HALF_ANGLE));
  const faceDir = new THREE.Vector3(Math.cos(HALF_ANGLE), 0, Math.sin(HALF_ANGLE));
  const up = new THREE.Vector3(0, 1, 0);
  const radialHoles = [
    [0.23, 0.07, 0.068],
    [0.43, -0.055, 0.057],
    [0.33, 0.125, 0.04],
    [0.49, 0.095, 0.032],
    [0.17, -0.09, 0.036],
  ];
  const topHoles = [
    [0.27, 0.02, 0.06],
    [0.45, -0.05, 0.048],
    [0.20, -0.045, 0.034],
    [0.36, 0.08, 0.03],
  ];
  const holeSpecs = [];
  for (const [s, y, radius] of radialHoles) {
    const surface = faceDir.clone().multiplyScalar(s);
    surface.y = y;
    // ExtrudeGeometry bevels offset the flat radial face outward by BEVEL.
    surface.addScaledVector(faceNormal, BEVEL);
    holeSpecs.push({ radius, normal: faceNormal, surface });
  }
  for (const [x, z, radius] of topHoles) {
    holeSpecs.push({ radius, normal: up, surface: new THREE.Vector3(x, HEIGHT / 2, z) });
  }
  const bodyGeo = mergedGeo('cheeseWedge', () => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.absarc(0, 0, RADIUS - BEVEL, -HALF_ANGLE, HALF_ANGLE, false);
    shape.lineTo(0, 0);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: HEIGHT - BEVEL * 2,
      bevelEnabled: true,
      bevelThickness: BEVEL,
      bevelSize: BEVEL,
      bevelSegments: 2,
      curveSegments: 28,
      steps: 1,
    });
    geo.translate(0, 0, -(HEIGHT - BEVEL * 2) / 2);
    geo.rotateX(-Math.PI / 2);
    const parts = [geo];
    // Raised cheese rim around each eye makes the dark cavity read recessed.
    const zAxis = new THREE.Vector3(0, 0, 1);
    for (const spec of holeSpecs) {
      const ring = new THREE.TorusGeometry(spec.radius * 1.0, spec.radius * 0.11, 8, 20).toNonIndexed();
      const pos = spec.surface.clone();
      const quat = new THREE.Quaternion().setFromUnitVectors(zAxis, spec.normal);
      ring.applyMatrix4(new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1)));
      parts.push(ring);
    }
    for (const part of parts) part.rotateY(YAW);
    return parts;
  });
  const wedge = new THREE.Mesh(bodyGeo, std('cheese', { color: PALETTE.queso, roughness: 0.48 }));
  wedge.castShadow = true;
  group.add(wedge);
  // Curved rind band wrapping the back of the wedge with a visible lip.
  const rindGeo = cachedGeo('cheeseRind', () => {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, RADIUS + 0.02, -HALF_ANGLE, HALF_ANGLE, false);
    shape.absarc(0, 0, RADIUS - 0.02, HALF_ANGLE, -HALF_ANGLE, true);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: HEIGHT + 0.02,
      bevelEnabled: false,
      curveSegments: 28,
      steps: 1,
    });
    geo.translate(0, 0, -(HEIGHT + 0.02) / 2);
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(YAW);
    return geo;
  });
  const rind = new THREE.Mesh(
    rindGeo,
    std('cheeseRind', { color: 0xc9862e, roughness: 0.62, side: THREE.DoubleSide }),
  );
  rind.castShadow = true;
  group.add(rind);
  // Embedded cheese eyes: shallow dark ellipsoids cut into the flat radial
  // face and top face, all merged into a single detail draw call.
  const holes = new THREE.Mesh(
    mergedGeo('cheeseHoles', () => {
      const parts = [];
      const axis = new THREE.Vector3(0, 1, 0);
      for (const spec of holeSpecs) {
        const g = new THREE.SphereGeometry(spec.radius, 14, 10);
        g.scale(1, 0.28, 1);
        const squash = spec.radius * 0.28 - 0.003;
        const pos = spec.surface.clone().addScaledVector(spec.normal, -squash);
        const quat = new THREE.Quaternion().setFromUnitVectors(axis, spec.normal);
        g.applyMatrix4(new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1)));
        g.rotateY(YAW);
        parts.push(g);
      }
      return parts;
    }),
    std('cheeseHole', { color: 0x9e6d26, roughness: 0.86 }),
  );
  group.add(holes);
  group.userData.kind = 'queso';
  return group;
}

/** Chocolate bar. */
export function createChocolate(options = {}) {
  const group = new THREE.Group();
  const segGeo = cachedGeo('chocoSegment', () => new RoundedBoxGeometry(0.245, 0.085, 0.245, 2, 0.022));
  const motifGeo = cachedGeo('chocoMotif', () => new RoundedBoxGeometry(0.075, 0.018, 0.075, 1, 0.012));
  const base = new THREE.Mesh(
    mergedGeo('chocoPieces', () => {
      const parts = [
        placed(cachedGeo('chocoBase', () => new RoundedBoxGeometry(0.96, 0.115, 0.62, 2, 0.03)), {
          pos: [0, 0, 0],
        }),
        placed(cachedGeo('chocoRim', () => new RoundedBoxGeometry(0.99, 0.032, 0.65, 1, 0.016)), {
          pos: [0, -0.045, 0],
        }),
      ];
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 2; j++) {
          const x = -0.3 + i * 0.3;
          const z = -0.15 + j * 0.3;
          parts.push(placed(segGeo, { pos: [x, 0.095, z] }));
          parts.push(placed(motifGeo, { pos: [x, 0.139, z], rot: [0, Math.PI / 4, 0] }));
        }
      }
      return parts;
    }),
    chocoBarMaterial(),
  );
  base.castShadow = true;
  group.add(base);
  // Printed foil wrapper with crimped flaps and a raised label plaque, all in
  // one mesh/material draw call.
  const wrapperMain = cachedGeo('chocoWrapperMain', () => {
    const g = new RoundedBoxGeometry(0.34, 0.175, 0.65, 2, 0.024);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      if (n.getZ(i) > 0.35) {
        uv.setXY(i, THREE.MathUtils.clamp((p.getX(i) + 0.17) / 0.34, 0, 1), THREE.MathUtils.clamp((p.getY(i) + 0.0875) / 0.175, 0, 1));
      } else {
        uv.setXY(i, 0.80 + THREE.MathUtils.clamp((p.getX(i) + 0.17) / 0.34, 0, 1) * 0.18, 0.04 + THREE.MathUtils.clamp((p.getY(i) + 0.0875) / 0.175, 0, 1) * 0.92);
      }
    }
    uv.needsUpdate = true;
    return g;
  });
  const flapGeo = cachedGeo('chocoFlap', () => {
    const g = new RoundedBoxGeometry(0.032, 0.17, 0.11, 1, 0.008);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.82 + uv.getX(i) * 0.14, 0.06 + uv.getY(i) * 0.88);
    uv.needsUpdate = true;
    return g;
  });
  const plaqueGeo = cachedGeo('chocoPlaque', () => new RoundedBoxGeometry(0.27, 0.125, 0.014, 1, 0.006));
  const wrapper = new THREE.Mesh(
    mergedGeo('chocoWrapper', () => {
      const parts = [placed(wrapperMain, { pos: [-0.615, 0, 0] }), placed(plaqueGeo, { pos: [-0.615, 0, 0.333] })];
      const zs = [-0.24, -0.08, 0.08, 0.24];
      zs.forEach((z, i) => {
        parts.push(
          placed(flapGeo, {
            pos: [-0.445, (i % 2 ? 0.004 : -0.003), z],
            rot: [0, (i % 2 ? -0.16 : 0.18), (i % 2 ? 0.08 : -0.07)],
          }),
        );
      });
      for (const z of [-0.28, 0.28]) {
        parts.push(placed(flapGeo, { pos: [-0.79, 0, z], rot: [0, Math.PI / 2, 0], scale: [0.85, 0.92, 1.25] }));
      }
      return parts;
    }),
    chocoWrapperMaterial(),
  );
  wrapper.castShadow = true;
  group.add(wrapper);
  group.userData.kind = 'chocolate';
  return group;
}

/** Cured meat slices (fiambre) stacked and fanned out. */
export function createFiambre() {
  const group = new THREE.Group();
  const sliceGeo = cachedGeo('fiambreSlice', () => {
    const g = lathe(
      [
        [0, -0.018],
        [0.36, -0.018],
        [0.4, -0.014],
        [0.42, -0.005],
        [0.42, 0.005],
        [0.4, 0.014],
        [0.36, 0.018],
        [0, 0.018],
      ],
      36,
    );
    g.scale(1, 1, 0.82);
    return g;
  });
  const placements = [
    { pos: [-0.1, -0.052, 0.02], rot: [0.02, -0.46, 0.04] },
    { pos: [-0.045, -0.027, -0.015], rot: [-0.015, -0.16, -0.025] },
    { pos: [0.01, -0.002, 0.018], rot: [0.015, 0.14, 0.03] },
    { pos: [0.065, 0.023, -0.012], rot: [-0.02, 0.42, -0.03] },
    { pos: [0.12, 0.048, 0.022], rot: [0.015, 0.68, 0.025] },
  ];
  const slices = new THREE.Mesh(
    mergedGeo('fiambreSlices', () => placements.map((p) => placed(sliceGeo, p))),
    std('fiambre', { color: PALETTE.jamon, roughness: 0.48 }),
  );
  slices.castShadow = true;
  group.add(slices);
  const rindGeo = cachedGeo('fiambreRindRing', () => {
    const g = new THREE.TorusGeometry(0.413, 0.018, 10, 36);
    g.rotateX(Math.PI / 2);
    g.scale(1, 1, 0.82);
    return g;
  });
  const rind = new THREE.Mesh(
    mergedGeo('fiambreRind', () => placements.map((p) => placed(rindGeo, p))),
    std('fiambreRind', { color: 0x7d2a20, roughness: 0.62 }),
  );
  rind.castShadow = true;
  group.add(rind);
  // Marbling: thin curved fat veins and small flecks laid on each slice top.
  const veinGeos = [
    cachedGeo('fiambreVeinA', () => {
      const g = new THREE.TorusGeometry(0.11, 0.0042, 5, 12, Math.PI * 0.9);
      g.rotateX(Math.PI / 2);
      g.scale(1, 1, 0.82);
      return g;
    }),
    cachedGeo('fiambreVeinB', () => {
      const g = new THREE.TorusGeometry(0.14, 0.0038, 5, 12, Math.PI * 0.75);
      g.rotateX(Math.PI / 2);
      g.scale(1, 1, 0.82);
      return g;
    }),
    cachedGeo('fiambreVeinC', () => {
      const g = new THREE.TorusGeometry(0.085, 0.0034, 5, 10, Math.PI * 0.8);
      g.rotateX(Math.PI / 2);
      g.scale(1, 1, 0.82);
      return g;
    }),
  ];
  const fleckGeo = cachedGeo('fiambreFleck', () => {
    const g = new THREE.SphereGeometry(0.02, 8, 6);
    g.scale(1.7, 0.14, 0.8);
    return g;
  });
  const fatMesh = new THREE.Mesh(
    mergedGeo('fiambreFat', () => {
      const parts = [];
      const rnd = mulberry32(909);
      placements.forEach((p, idx) => {
        for (let v = 0; v < 3; v++) {
          const ang = rnd() * Math.PI * 2;
          const dist = 0.12 + rnd() * 0.16;
          const local = placed(veinGeos[(idx + v) % 3], {
            pos: [Math.cos(ang) * dist, 0.0192, Math.sin(ang) * dist * 0.72],
            rot: [0, rnd() * Math.PI * 2, 0],
          });
          parts.push(placed(local, p));
        }
        for (let f = 0; f < 5; f++) {
          const ang = rnd() * Math.PI * 2;
          const dist = 0.05 + rnd() * 0.3;
          const local = placed(fleckGeo, {
            pos: [Math.cos(ang) * dist, 0.0188, Math.sin(ang) * dist * 0.74],
            rot: [0, rnd() * Math.PI, 0],
          });
          parts.push(placed(local, p));
        }
      });
      return parts;
    }),
    std('fiambreFat', { color: 0xe8c4ae, roughness: 0.55 }),
  );
  group.add(fatMesh);
  group.userData.kind = 'fiambre';
  return group;
}

/** Wooden tasting board (tabla). */
export function createTabla(options = {}) {
  const group = new THREE.Group();
  const handleGeo = cachedGeo('tablaHandle', () => {
    const g = new THREE.CylinderGeometry(0.047, 0.056, 0.4, 20, 4, false);
    const uv = g.attributes.uv;
    // WoodLight grain runs along U; map U along the handle length and keep V
    // inside one grain band so the handle never shows swirled/stretched grain.
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      uv.setXY(i, 0.04 + v * 0.9, 0.04 + u * 0.28);
    }
    uv.needsUpdate = true;
    const out = g.toNonIndexed();
    g.dispose();
    return out;
  });
  const wood = new THREE.Mesh(
    mergedGeo('tablaWood', () => {
      const w = 1.25;
      const d = 0.72;
      const bevel = 0.012;
      const depth = 0.066;
      const shape = new THREE.Shape();
      roundedRectPath(shape, -w / 2, -d / 2, w, d, 0.06);
      const slot = new THREE.Path();
      roundedRectPath(slot, 0.4 - 0.15, -0.0525, 0.3, 0.105, 0.03);
      shape.holes.push(slot);
      const board = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 2,
        curveSegments: 16,
        steps: 1,
      });
      board.translate(0, 0, -depth / 2);
      board.rotateX(-Math.PI / 2);
      return [board, placed(handleGeo, { pos: [0.84, 0, 0], rot: [0, 0, Math.PI / 2] })];
    }),
    Materials.woodLight(),
  );
  wood.castShadow = true;
  group.add(wood);
  // Dark plank seams, chamfered end caps and a smooth collar in one draw call.
  const stripGeo = cachedGeo('tablaStrip', () => new THREE.BoxGeometry(1.16, 0.01, 0.022));
  const capGeo = cachedGeo('tablaCap', () => new THREE.BoxGeometry(0.05, 0.088, 0.71));
  const darkWood = new THREE.Mesh(
    mergedGeo('tablaDark', () => [
      placed(stripGeo, { pos: [0, 0.046, -0.2] }),
      placed(stripGeo, { pos: [0, 0.046, 0.2] }),
      placed(capGeo, { pos: [-0.615, 0, 0] }),
      placed(capGeo, { pos: [0.615, 0, 0] }),
      placed(cachedGeo('tablaCollar', () => new THREE.TorusGeometry(0.058, 0.014, 8, 24)), {
        pos: [0.64, 0, 0],
        rot: [0, Math.PI / 2, 0],
      }),
    ]),
    Materials.woodDark(),
  );
  group.add(darkWood);
  // Bright brass brand plate and smooth hanging ring share one gold draw call.
  const gold = new THREE.Mesh(
    mergedGeo('tablaGold', () => [
      placed(cachedGeo('tablaPlate', () => new RoundedBoxGeometry(0.3, 0.012, 0.1, 1, 0.006)), {
        pos: [-0.28, 0.051, 0],
      }),
      placed(
        cachedGeo('tablaRing', () => new THREE.TorusGeometry(0.072, 0.016, 12, 36).rotateY(Math.PI / 2).toNonIndexed()),
        { pos: [1.055, 0, 0] },
      ),
    ]),
    Materials.goldGlow(),
  );
  group.add(gold);
  group.userData.kind = 'tabla';
  return group;
}

/** Aroma: small ceramic tasting cup with translucent rising vapour wisps. */
export function createAroma(options = {}) {
  const group = new THREE.Group();
  const cupGeo = cachedGeo('aromaCup', () => lathe([[0, 0], [0.26, 0], [0.3, 0.06], [0.42, 0.34], [0.46, 0.62], [0.4, 0.64], [0.34, 0.36], [0.22, 0.12], [0, 0.1]], 28));
  const bandGeo = cachedGeo('aromaBand', () => new THREE.TorusGeometry(0.44, 0.035, 8, 30));
  const lipGeo = cachedGeo('aromaLip', () => new THREE.TorusGeometry(0.405, 0.014, 8, 30));
  const wineGeo = cachedGeo('aromaWine', () => new THREE.CircleGeometry(0.34, 28));
  // Cup, gold bands and wine surface are baked into one vertex-colored mesh.
  const ceramic = new THREE.Mesh(
    mergedGeo('aromaOpaque', () => [
      tinted(placed(cupGeo, { pos: [0, -0.32, 0] }), PALETTE.crema),
      tinted(placed(bandGeo, { pos: [0, 0.06, 0], rot: [Math.PI / 2, 0, 0] }), PALETTE.oro),
      tinted(placed(lipGeo, { pos: [0, 0.318, 0], rot: [Math.PI / 2, 0, 0] }), PALETTE.oro),
      tinted(placed(wineGeo, { pos: [0, 0.272, 0], rot: [-Math.PI / 2, 0, 0] }), 0x7a1028),
    ]),
    std('aromaCeramic', { color: 0xffffff, vertexColors: true, roughness: 0.32, metalness: 0.18 }),
  );
  ceramic.castShadow = true;
  group.add(ceramic);
  const wispMat = std('aromaWisp', {
    color: 0xfff1d2,
    emissive: 0xf2d49a,
    emissiveIntensity: 0.32,
    transparent: true,
    opacity: 0.32,
    roughness: 0.95,
    metalness: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const wispMesh = new THREE.Mesh(
    mergedGeo('aromaWisps', () => {
      const parts = [];
      const bases = [
        [-0.15, 0.03],
        [0.01, -0.075],
        [0.16, 0.045],
      ];
      for (let i = 0; i < 3; i++) {
        const [bx, bz] = bases[i];
        const height = 0.58 + (i % 2) * 0.12;
        const sway = 0.022 + i * 0.006;
        const phase = i * 1.7;
        const pts = [];
        for (let k = 0; k <= 9; k++) {
          const t = k / 9;
          const taper = Math.sin(t * Math.PI);
          pts.push(
            new THREE.Vector3(
              bx + Math.sin(t * Math.PI * 1.35 + phase) * sway * taper,
              t * height,
              bz + Math.cos(t * Math.PI * 1.1 + phase) * 0.022 * taper,
            ),
          );
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        parts.push(
          taperedTube(curve, {
            tubularSegments: 14,
            radialSegments: 6,
            radius: (t) => 0.001 + 0.021 * Math.pow(Math.sin(Math.PI * t), 0.85),
          }),
        );
      }
      return parts;
    }),
    wispMat,
  );
  wispMesh.position.y = 0.3;
  wispMesh.name = 'wisps';
  group.add(wispMesh);
  group.userData.kind = 'aroma';
  return group;
}

export function createBarrel(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const { withTop = false } = opts;
  const group = new THREE.Group();
  const half = BARREL_HEIGHT / 2;
  const chimeGeo = cachedGeo('barrelChime', () => new THREE.TorusGeometry(0.72, 0.03, 12, 48));
  const body = new THREE.Mesh(
    mergedGeo('barrelBody', () => [
      placed(cachedGeo('barrel', () => lathe(BARREL_PROFILE, 48)), { pos: [0, -half, 0] }),
      placed(chimeGeo, { pos: [0, -(half - 0.015), 0], rot: [Math.PI / 2, 0, 0] }),
      placed(chimeGeo, { pos: [0, half - 0.015, 0], rot: [Math.PI / 2, 0, 0] }),
    ]),
    Materials.barrelWood(),
  );
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  const hoopGeo = (r) => cachedGeo(`hoop:${r}`, () => new THREE.TorusGeometry(r, 0.048, 10, 48));
  const hoops = [
    [-0.92, 0.932],
    [-0.43, 1.04],
    [0.43, 1.035],
    [0.92, 0.93],
  ];
  const hoopsMesh = new THREE.Mesh(
    mergedGeo('barrelHoops', () =>
      hoops.map(([y, r]) => placed(hoopGeo(r), { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] })),
    ),
    Materials.iron(),
  );
  hoopsMesh.castShadow = true;
  group.add(hoopsMesh);
  // Copper spigot: flange, spout, tip ring and cross-key handle merged into one mesh.
  const tap = new THREE.Mesh(
    mergedGeo('barrelTapMesh', () => [
      placed(cachedGeo('barrelTapFlange', () => new THREE.CylinderGeometry(0.1, 0.109, 0.085, 20)), {
        pos: [0, -0.66, 0.965],
        rot: [Math.PI / 2, 0, 0],
      }),
      placed(cachedGeo('barrelTapSpout', () => new THREE.CylinderGeometry(0.07, 0.078, 0.36, 20)), {
        pos: [0, -0.66, 1.19],
        rot: [Math.PI / 2, 0, 0],
      }),
      placed(cachedGeo('barrelTapTip', () => new THREE.TorusGeometry(0.073, 0.017, 8, 24)), {
        pos: [0, -0.66, 1.372],
      }),
      placed(cachedGeo('barrelTapStem', () => new THREE.CylinderGeometry(0.031, 0.036, 0.17, 14)), {
        pos: [0, -0.5, 1.175],
      }),
      placed(cachedGeo('barrelTapHandle', () => new THREE.CylinderGeometry(0.028, 0.028, 0.266, 14)), {
        pos: [0, -0.42, 1.175],
        rot: [0, 0, Math.PI / 2],
      }),
      placed(cachedGeo('barrelTapKnob', () => new THREE.SphereGeometry(0.039, 12, 9)), {
        pos: [-0.14, -0.42, 1.175],
      }),
      placed(cachedGeo('barrelTapKnob', () => new THREE.SphereGeometry(0.039, 12, 9)), {
        pos: [0.14, -0.42, 1.175],
      }),
    ]),
    Materials.copper(),
  );
  tap.castShadow = true;
  group.add(tap);
  if (withTop) {
    // Real inset lid with chime ring, recessed groove and wooden bung.
    const lid = new THREE.Mesh(
      mergedGeo('barrelLid', () => [
        placed(cachedGeo('barrelLidDisc', () => new THREE.CylinderGeometry(0.65, 0.65, 0.07, 48)), { pos: [0, half - 0.035, 0] }),
        placed(cachedGeo('barrelLidChime', () => new THREE.TorusGeometry(0.69, 0.034, 12, 48)), {
          pos: [0, half - 0.015, 0],
          rot: [Math.PI / 2, 0, 0],
        }),
        placed(cachedGeo('barrelLidInset', () => new THREE.TorusGeometry(0.5, 0.018, 8, 40)), {
          pos: [0, half - 0.007, 0],
          rot: [Math.PI / 2, 0, 0],
        }),
        placed(cachedGeo('bung', () => new THREE.CylinderGeometry(0.098, 0.115, 0.084, 18)), { pos: [0, half + 0.005, 0] }),
        placed(cachedGeo('bungCap', () => new THREE.CylinderGeometry(0.084, 0.098, 0.025, 18)), { pos: [0, half + 0.035, 0] }),
      ]),
      Materials.woodDark(),
    );
    lid.castShadow = true;
    group.add(lid);
  } else {
    // Open head: a lit oak interior wall + floor so the barrel reads hollow.
    const interior = new THREE.Mesh(
      cachedGeo('barrelInterior', () => lathe(BARREL_INTERIOR_PROFILE, 48)),
      std('barrelInterior', {
        color: 0xd2b08c,
        map: tex('barrel'),
        roughness: 0.86,
        side: THREE.DoubleSide,
        ...relief('barrel', { normalScale: 0.55, aoIntensity: 0.9, bumpScale: 0.012 }),
      }),
    );
    interior.position.y = -half;
    group.add(interior);
  }
  group.userData.kind = 'barrel';
  return group;
}

function corkGeometry() {
  return cachedGeo('cork', () => {
    const segments = 24;
    // Side wall keeps cylindrical UVs while both chamfered caps get planar
    // disc UVs, so the cork texture reads as end-grain pores instead of
    // concentric wood rings.
    const sideProfile = CORK_PROFILE.filter(([r]) => r > 0);
    const side = lathe(sideProfile, segments);
    const sidePos = side.attributes.position;
    const sideUv = side.attributes.uv;
    const yMin = -0.275;
    const yMax = 0.275;
    for (let i = 0; i < sidePos.count; i++) {
      sideUv.setXY(i, sideUv.getX(i), (sidePos.getY(i) - yMin) / (yMax - yMin));
    }
    sideUv.needsUpdate = true;
    const topCap = new THREE.CircleGeometry(0.18, segments);
    topCap.rotateX(-Math.PI / 2);
    topCap.translate(0, yMax, 0);
    const bottomCap = new THREE.CircleGeometry(0.145, segments);
    bottomCap.rotateX(Math.PI / 2);
    bottomCap.translate(0, yMin, 0);
    for (const cap of [topCap, bottomCap]) {
      const p = cap.attributes.position;
      const uv = cap.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        // Cork texture repeats twice around the lathe; compensate on the cap
        // so the pore cells stay square and round.
        uv.setXY(i, 0.25 + p.getX(i) * 1.125, 0.5 + p.getZ(i) * 2.25);
      }
      uv.needsUpdate = true;
    }
    // Subtle pressed brand ring on the top face, sharing the cork material.
    const stamp = new THREE.TorusGeometry(0.105, 0.006, 6, 24);
    stamp.rotateX(Math.PI / 2);
    stamp.translate(0, 0.272, 0);
    const merged = mergeGeometries([side, topCap, bottomCap, stamp], false);
    for (const part of [side, topCap, bottomCap, stamp]) part.dispose();
    return merged || side;
  });
}

export function createCork(options = {}) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(corkGeometry(), Materials.cork());
  mesh.castShadow = true;
  group.add(mesh);
  group.userData.kind = 'cork';
  return group;
}

export function createCorkscrew(options = {}) {
  const group = new THREE.Group();
  const handle = new THREE.Mesh(
    cachedGeo('corkscrewHandle', () => new THREE.CylinderGeometry(0.08, 0.1, 0.66, 10)),
    Materials.woodDark(),
  );
  handle.rotation.z = Math.PI / 2;
  handle.position.y = 0.62;
  group.add(handle);
  const goldMesh = new THREE.Mesh(
    mergedGeo('corkscrewGold', () => [
      placed(cachedGeo('corkscrewCap', () => new THREE.SphereGeometry(0.1, 10, 8)), { pos: [-0.36, 0.62, 0] }),
      placed(cachedGeo('corkscrewCap', () => new THREE.SphereGeometry(0.1, 10, 8)), { pos: [0.36, 0.62, 0] }),
      placed(cachedGeo('corkscrewFerrule', () => new THREE.TorusGeometry(0.058, 0.024, 8, 20)), { pos: [0, 0.44, 0], rot: [Math.PI / 2, 0, 0] }),
      placed(cachedGeo('corkscrewCollar', () => new THREE.CylinderGeometry(0.048, 0.048, 0.08, 12)), { pos: [0, 0.4, 0] }),
    ]),
    Materials.gold(),
  );
  group.add(goldMesh);
  const metalMesh = new THREE.Mesh(
    mergedGeo('corkscrewMetal', () => [
      placed(cachedGeo('corkscrewShaft', () => new THREE.CylinderGeometry(0.035, 0.035, 0.5, 10)), { pos: [0, 0.2, 0] }),
      placed(
        cachedGeo('corkscrewHelix', () => {
          const pts = [];
          const turns = 3.2;
          const steps = 52;
          for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const a = t * turns * Math.PI * 2;
            pts.push(new THREE.Vector3(Math.cos(a) * 0.12, -0.05 - t * 0.65, Math.sin(a) * 0.12));
          }
          return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.028, 6, false);
        }),
        { pos: [0, 0.05, 0] },
      ),
    ]),
    Materials.metal(),
  );
  group.add(metalMesh);
  group.position.y = 0.05;
  group.userData.kind = 'corkscrew';
  return group;
}

export function createLeaf(kind = 'green') {
  if (kind === 'dry') {
    // The dry leaf is a La Cosecha penalty (-15): it renders as a small bomb.
    const bomb = createBomb('dry-leaf');
    bomb.userData.kind = 'dry-leaf';
    return bomb;
  }
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(leafGeometry('green'), Materials.leaf());
  mesh.scale.setScalar(1.15);
  mesh.castShadow = true;
  group.add(mesh);
  group.userData.kind = 'leaf';
  return group;
}

// Lit-fuse bomb: the shared visual for every penalty/danger item (stone,
// rotten fruit, dry leaf, rotten grapes). Three meshes + one glow sprite keep
// it inside a 4 draw-call budget.
const BOMB_VARIANTS = {
  standard: { color: 0x1b1d22, scale: 1 },
  stone: { color: 0x292b31, scale: 1.04 },
  rotten: { color: 0x2a231e, scale: 0.95 },
  'dry-leaf': { color: 0x2c2718, scale: 0.86 },
};
const BOMB_FUSE_TIP = { x: 0.34, y: 0.88, z: 0.06 };

function bombBodyGeometry() {
  return mergedDetailGeo('bombBody', () => [
    placed(
      cachedDetailGeo('bombSphere', (d) => {
        const seg = d === 'high' ? [24, 16] : d === 'medium' ? [16, 12] : [10, 8];
        return new THREE.SphereGeometry(0.46, seg[0], seg[1]);
      }),
    ),
    // Raised metallic fuse collar, lip and flange at the top of the sphere.
    placed(cachedDetailGeo('bombCollar', (d) => new THREE.CylinderGeometry(0.105, 0.15, 0.14, d === 'high' ? 14 : 10, 1)), {
      pos: [0, 0.5, 0],
    }),
    placed(cachedDetailGeo('bombCollarLip', (d) => new THREE.TorusGeometry(0.112, 0.03, 5, d === 'high' ? 16 : 10)), {
      pos: [0, 0.575, 0],
      rot: [Math.PI / 2, 0, 0],
    }),
    placed(cachedDetailGeo('bombCollarFlange', (d) => new THREE.TorusGeometry(0.2, 0.026, 5, d === 'high' ? 20 : 12)), {
      pos: [0, 0.44, 0],
      rot: [Math.PI / 2, 0, 0],
    }),
    // Equatorial cast seam.
    placed(cachedDetailGeo('bombSeam', (d) => new THREE.TorusGeometry(0.457, 0.016, 5, d === 'high' ? 32 : 18)), {
      rot: [Math.PI / 2, 0, 0],
    }),
    ...(() => {
      const rivets = [];
      const count = 8;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + 0.35;
        rivets.push(
          placed(cachedDetailGeo('bombRivet', (d) => new THREE.SphereGeometry(0.026, d === 'high' ? 7 : 5, d === 'high' ? 6 : 4)), {
            pos: [Math.cos(a) * 0.452, 0.05, Math.sin(a) * 0.452],
          }),
        );
      }
      return rivets;
    })(),
  ]);
}

function bombFuseGeometry() {
  return cachedDetailGeo('bombFuseCord', (d) => {
    const tubular = d === 'high' ? 22 : d === 'medium' ? 14 : 8;
    const radial = d === 'high' ? 7 : 5;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.56, 0),
      new THREE.Vector3(0.02, 0.68, 0.02),
      new THREE.Vector3(0.1, 0.8, 0.05),
      new THREE.Vector3(0.22, 0.88, 0.06),
      new THREE.Vector3(BOMB_FUSE_TIP.x, BOMB_FUSE_TIP.y, BOMB_FUSE_TIP.z),
    ]);
    return new THREE.TubeGeometry(curve, tubular, 0.026, radial, false);
  });
}

function bombFuseTipGeometry() {
  return mergedDetailGeo('bombFuseTipGeo', () => {
    const spike = cachedDetailGeo('bombEmberSpike', (d) => new THREE.ConeGeometry(0.036, 0.16, d === 'high' ? 6 : 4));
    return [
      placed(cachedDetailGeo('bombEmberCore', (d) => new THREE.SphereGeometry(0.075, d === 'high' ? 10 : 6, d === 'high' ? 8 : 5))),
      placed(spike, { pos: [0, 0.09, 0] }),
      placed(spike, { pos: [0.07, 0.05, 0], rot: [0, 0, -0.75] }),
      placed(spike, { pos: [-0.07, 0.05, 0], rot: [0, 0, 0.75] }),
      placed(spike, { pos: [0, 0.03, 0.07], rot: [0.75, 0, 0] }),
      placed(spike, { pos: [0, 0.03, -0.07], rot: [-0.75, 0, 0] }),
    ];
  });
}

export function createBomb(variant = 'standard') {
  const key = Object.prototype.hasOwnProperty.call(BOMB_VARIANTS, variant) ? variant : 'standard';
  const def = BOMB_VARIANTS[key];
  const group = new THREE.Group();
  const body = new THREE.Mesh(bombBodyGeometry(), Materials.castIron(def.color, key));
  body.castShadow = true;
  group.add(body);
  const fuse = new THREE.Mesh(bombFuseGeometry(), Materials.hempFuse());
  fuse.castShadow = true;
  group.add(fuse);
  const tip = new THREE.Mesh(bombFuseTipGeometry(), Materials.fuseSpark());
  tip.position.set(BOMB_FUSE_TIP.x, BOMB_FUSE_TIP.y, BOMB_FUSE_TIP.z);
  tip.userData.fuseTip = true;
  group.add(tip);
  const glow = createGlowSprite(0xff8a1f, 0.72);
  glow.position.set(BOMB_FUSE_TIP.x, BOMB_FUSE_TIP.y, BOMB_FUSE_TIP.z);
  group.add(glow);
  group.scale.setScalar(def.scale);
  group.userData.kind = 'bomb';
  group.userData.fuseTipPos = { x: BOMB_FUSE_TIP.x, y: BOMB_FUSE_TIP.y, z: BOMB_FUSE_TIP.z };
  return group;
}

export function createStone() {
  // Penalty item in La Cosecha (-15): renders as a lit-fuse bomb.
  const group = createBomb('stone');
  group.userData.kind = 'stone';
  return group;
}

export function createRottenFruit() {
  // Penalty item (-15 / danger in Grape Ninja): renders as a lit-fuse bomb.
  const group = createBomb('rotten');
  group.userData.kind = 'rotten';
  return group;
}

export function createCrate(options = {}) {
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
  // Nail heads along the battens and a stamped brand stencil share one mesh.
  const nailGeo = cachedGeo('crateNail', () => new THREE.SphereGeometry(0.022, 6, 5));
  const details = new THREE.Mesh(
    mergedGeo('crateDetails', () => {
      const parts = [];
      for (const x of [-0.8, -0.4, 0, 0.4, 0.8]) {
        for (const y of [-0.47, 0.47]) parts.push(placed(nailGeo, { pos: [x, y, 0.604] }));
      }
      for (const y of [-0.24, 0, 0.24]) {
        for (const x of [-0.8, 0.8]) parts.push(placed(nailGeo, { pos: [x, y, 0.604] }));
      }
      parts.push(
        placed(cachedGeo('crateStencilRing', () => new THREE.RingGeometry(0.12, 0.16, 4, 1)), {
          pos: [0, 0, 0.556],
        }),
      );
      parts.push(
        placed(cachedGeo('crateStencilBar', () => new THREE.BoxGeometry(0.3, 0.026, 0.012)), {
          pos: [0, 0, 0.556],
        }),
      );
      return parts;
    }),
    std('crateDetails', { color: 0x2c1a12, roughness: 0.58, metalness: 0.28 }),
  );
  group.add(details);
  group.userData.kind = 'crate';
  return group;
}

export function createLabel(options = {}) {
  const group = new THREE.Group();
  // Seal sits in the lower-right corner clear of the vintage row and carries
  // its own embossed relief; its parts sample one clean paper patch so the
  // wax never shows label typography smeared across its UVs.
  const sealX = 0.35;
  const sealY = -0.475;
  const sealPaperU = 48 / 256;
  const sealPaperV = 1 - 48 / 256;
  const paperUv = (geo) => constantUv(geo, sealPaperU, sealPaperV);
  // Paper card, gold foil backing and embossed wax seal tint into one mesh.
  const card = new THREE.Mesh(
    mergedGeo('labelCardMesh', () => [
      tinted(placed(cachedGeo('labelCard', () => new THREE.BoxGeometry(0.95, 1.2, 0.06))), 0xffffff),
      tinted(
        placed(cachedGeo('labelBacking', () => new THREE.BoxGeometry(1.01, 1.26, 0.03)), { pos: [0, 0, -0.012] }),
        0xe0a93f,
      ),
      tinted(
        placed(
          paperUv(cachedGeo('labelSeal', () => new THREE.CylinderGeometry(0.088, 0.094, 0.03, 22))),
          { pos: [sealX, sealY, 0.043], rot: [Math.PI / 2, 0, 0] },
        ),
        0x5c0a1f,
      ),
      tinted(
        placed(
          paperUv(cachedGeo('labelSealRim', () => new THREE.TorusGeometry(0.076, 0.008, 6, 24))),
          { pos: [sealX, sealY, 0.058] },
        ),
        0x8f1530,
      ),
      tinted(
        placed(
          paperUv(cachedGeo('labelSealInner', () => new THREE.TorusGeometry(0.046, 0.0055, 6, 20))),
          { pos: [sealX, sealY, 0.059] },
        ),
        0xa82243,
      ),
      tinted(
        placed(
          paperUv(cachedGeo('labelSealEmblem', () => new THREE.BoxGeometry(0.036, 0.036, 0.014))),
          { pos: [sealX, sealY, 0.061], rot: [0, 0, Math.PI / 4] },
        ),
        0xc44a64,
      ),
    ]),
    std('labelCard:labelReserva', { map: tex('labelReserva'), roughness: 0.52, vertexColors: true }),
  );
  card.castShadow = true;
  group.add(card);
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
    addMesh(
      mergedGeo('targetGoldBase', () => [
        discPart(0.8, 0.07, 0),
        discPart(0.53, 0.09, 0.02),
        placed(rimGeo),
        placed(bandGeo, { pos: [0, 0, 0.04] }),
      ]),
      Materials.goldGlow(),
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

export function createBasket(options = {}) {
  const group = new THREE.Group();
  const wall = new THREE.Mesh(
    mergedGeo('basketWallMesh', () => [
      placed(cachedGeo('basketWall', () => new THREE.CylinderGeometry(1.0, 0.72, 0.95, 20, 1, true))),
      placed(cachedGeo('basketBinding', () => new THREE.TorusGeometry(1.015, 0.034, 6, 30)), {
        pos: [0, 0.475, 0],
        rot: [Math.PI / 2, 0, 0],
      }),
      placed(cachedGeo('basketBandMid', () => new THREE.TorusGeometry(0.925, 0.022, 6, 28)), {
        pos: [0, 0.22, 0],
        rot: [Math.PI / 2, 0, 0],
      }),
      placed(cachedGeo('basketBandLow', () => new THREE.TorusGeometry(0.795, 0.022, 6, 28)), {
        pos: [0, -0.22, 0],
        rot: [Math.PI / 2, 0, 0],
      }),
    ]),
    Materials.weave(),
  );
  wall.castShadow = true;
  wall.receiveShadow = true;
  group.add(wall);
  // Floor and top/base wooden rims merge into a single wood mesh.
  const wood = new THREE.Mesh(
    mergedGeo('basketWood', () => [
      placed(cachedGeo('basketFloor', () => new THREE.CircleGeometry(0.74, 20)), {
        pos: [0, -0.47, 0],
        rot: [-Math.PI / 2, 0, 0],
      }),
      placed(cachedGeo('basketRim', () => new THREE.TorusGeometry(1.0, 0.075, 8, 30)), {
        pos: [0, 0.475, 0],
        rot: [Math.PI / 2, 0, 0],
      }),
      placed(cachedGeo('basketBaseRim', () => new THREE.TorusGeometry(0.73, 0.05, 8, 26)), {
        pos: [0, -0.47, 0],
        rot: [Math.PI / 2, 0, 0],
      }),
    ]),
    Materials.woodLight(),
  );
  wood.castShadow = true;
  group.add(wood);
  // Gold badge and its raised inner plate share one mesh.
  const badge = new THREE.Mesh(
    mergedGeo('basketBadgeMesh', () => [
      placed(cachedGeo('basketBadge', () => new THREE.PlaneGeometry(0.62, 0.34)), {
        pos: [0, 0.03, 0.86],
        rot: [-0.14, 0, 0],
      }),
      placed(cachedGeo('basketBadgePlate', () => new THREE.PlaneGeometry(0.5, 0.24)), {
        pos: [0, 0.032, 0.872],
        rot: [-0.14, 0, 0],
      }),
    ]),
    Materials.gold(),
  );
  group.add(badge);
  group.userData.kind = 'basket';
  group.userData.halfWidth = 1.0;
  group.userData.height = 0.95;
  return group;
}

export function glowMaterial(color) {
  return new THREE.SpriteMaterial({
    map: tex('glow'),
    color,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.72,
  });
}

export function createGlowSprite(color = 0xffd88a, size = 1.5) {
  const sprite = new THREE.Sprite(glowMaterial(color));
  sprite.scale.set(size, size, 1);
  return sprite;
}

/** A simple vine post (trunk + leaves + small cluster) for decorative rows. */
export function createVinePost(options = {}) {
  const group = new THREE.Group();
  const clusterOpts = { leaf: false, count: 10 };
  const postWood = new THREE.Mesh(
    mergedDetailGeo('vinePostWood', () => [
      placed(cachedGeo('vineTrunk', () => new THREE.CylinderGeometry(0.045, 0.07, 1.9, 8)), { pos: [0, 0.95, 0] }),
      placed(cachedGeo('vineBar', () => new THREE.CylinderGeometry(0.03, 0.03, 1.2, 8)), {
        pos: [0, 1.62, 0],
        rot: [0, 0, Math.PI / 2],
      }),
      placed(
        cachedGeo('vineTwist', () => {
          const pts = [];
          for (let k = 0; k <= 12; k++) {
            const t = k / 12;
            const a = t * Math.PI * 3.4;
            pts.push(new THREE.Vector3(Math.cos(a) * 0.075, t * 1.5, Math.sin(a) * 0.075));
          }
          return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.02, 5, false);
        }),
        { pos: [0, 0.12, 0] },
      ),
      // Small cluster stem/pedicels bake into the same wood mesh at the
      // cluster's matching scale and offset.
      placed(clusterStemGeometry('red', clusterOpts), { pos: [0.32, 1.28, 0.08], scale: 0.5 }),
    ]),
    Materials.woodDark(),
  );
  postWood.castShadow = true;
  group.add(postWood);
  // Richer canopy of leaves merged into one mesh.
  const leaves = new THREE.Mesh(
    mergedDetailGeo('vinePostLeaves', () => {
      const parts = [];
      const leaf = leafGeometry();
      const placements = [
        [-0.5, 1.56, 0.06, -0.9],
        [-0.32, 1.72, -0.05, 0.8],
        [-0.12, 1.6, 0.06, -0.7],
        [0.1, 1.75, -0.05, 0.95],
        [0.3, 1.6, 0.06, -0.85],
        [0.48, 1.72, -0.06, 0.75],
        [-0.42, 1.84, 0.04, 0.7],
        [0.38, 1.88, -0.04, -0.8],
      ];
      for (const [x, y, z, rz] of placements) {
        parts.push(placed(leaf, { pos: [x, y, z], rot: [0.12, 0, rz], scale: 0.52 }));
      }
      return parts;
    }),
    Materials.leaf(),
  );
  group.add(leaves);
  // Small hanging cluster berries: one instancedmesh sharing cached geometry/material.
  const layout = buildClusterLayout('red', clusterOpts);
  const profile = clusterProfile('red');
  const berries = new THREE.InstancedMesh(berryGeometry(), profile.material(), Math.max(1, layout.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < layout.length; i++) {
    const b = layout[i];
    v.set(b.x, b.y, b.z);
    e.set(b.tiltX, b.tiltY, b.tiltZ);
    q.setFromEuler(e);
    s.set(b.sx, b.sy, b.sz);
    m.compose(v, q, s);
    berries.setMatrixAt(i, m);
    berries.setColorAt(i, b.color);
  }
  berries.count = layout.length;
  berries.instanceMatrix.needsUpdate = true;
  if (berries.instanceColor) berries.instanceColor.needsUpdate = true;
  berries.castShadow = true;
  berries.userData.emitter = profile.emitter;
  berries.scale.setScalar(0.5);
  berries.position.set(0.32, 1.28, 0.08);
  group.add(berries);
  group.userData.kind = 'vinePost';
  return group;
}

/** Hanging lantern (gold frame + warm glowing body) for the menu feria. */
export function createLantern(options = {}) {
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
  const barGeo = cachedGeo('lanternBar', () => new THREE.BoxGeometry(0.022, 0.62, 0.022));
  const goldFrame = new THREE.Mesh(
    mergedGeo('lanternFrame', () => {
      const parts = [
        placed(cachedGeo('lanternRing', () => new THREE.TorusGeometry(0.1, 0.022, 6, 16)), { pos: [0, 0.56, 0] }),
        placed(cachedGeo('lanternCap', () => new THREE.CylinderGeometry(0.08, 0.24, 0.14, 12)), { pos: [0, 0.42, 0] }),
        placed(cachedGeo('lanternBase', () => new THREE.CylinderGeometry(0.2, 0.14, 0.1, 12)), { pos: [0, -0.24, 0] }),
        placed(cachedGeo('lanternFinial', () => new THREE.SphereGeometry(0.055, 8, 6)), { pos: [0, -0.32, 0] }),
        placed(cachedGeo('lanternMidRing', () => new THREE.TorusGeometry(0.196, 0.018, 6, 18)), {
          pos: [0, 0.06, 0],
          rot: [Math.PI / 2, 0, 0],
        }),
        placed(cachedGeo('lanternTopRing', () => new THREE.TorusGeometry(0.202, 0.022, 6, 18)), {
          pos: [0, 0.33, 0],
          rot: [Math.PI / 2, 0, 0],
        }),
        placed(cachedGeo('lanternBottomRing', () => new THREE.TorusGeometry(0.178, 0.022, 6, 18)), {
          pos: [0, -0.21, 0],
          rot: [Math.PI / 2, 0, 0],
        }),
      ];
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + i * (Math.PI / 2);
        parts.push(placed(barGeo, { pos: [Math.cos(a) * 0.19, 0.06, Math.sin(a) * 0.19] }));
      }
      return parts;
    }),
    frame,
  );
  group.add(goldFrame);
  const body = new THREE.Mesh(
    cachedGeo('lanternBody', () =>
      lathe([[0, -0.22], [0.17, -0.22], [0.2, -0.12], [0.205, 0.06], [0.18, 0.26], [0.12, 0.34], [0, 0.34]], 18),
    ),
    glassMat,
  );
  group.add(body);
  group.userData.kind = 'lantern';
  return group;
}

/** Wooden harvest cart (bed, rails, wheels, axle, pull handle) for the fair. */
export function createWineCart(options = {}) {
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
        for (const rot of [0, Math.PI / 4, Math.PI / 2, (Math.PI * 3) / 4]) {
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
      parts.push(
        placed(cachedGeo('cartHandleBar', () => new THREE.CylinderGeometry(0.05, 0.05, 0.95, 8)), {
          pos: [2.86, 0.99, 0],
          rot: [Math.PI / 2, 0, 0],
        }),
      );
      return parts;
    }),
    Materials.woodDark(),
  );
  group.add(woodDarkMesh);
  const tireGeo = cachedGeo('cartTire', () => new THREE.TorusGeometry(0.575, 0.02, 6, 24));
  const ironMesh = new THREE.Mesh(
    mergedGeo('cartIron', () => {
      const parts = [];
      for (const z of [0.68, -0.68]) {
        parts.push(placed(hubGeo, { pos: [-0.35, 0.52, z], rot: [Math.PI / 2, 0, 0] }));
        parts.push(placed(tireGeo, { pos: [-0.35, 0.52, z] }));
      }
      parts.push(
        placed(cachedGeo('cartAxle', () => new THREE.CylinderGeometry(0.055, 0.055, 1.6, 10)), {
          pos: [-0.35, 0.52, 0],
          rot: [Math.PI / 2, 0, 0],
        }),
      );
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
  'cork-gold',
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
  'cork-gold': 'Corcho dorado',
  'label': 'Etiqueta',
  'aroma': 'Aromas',
  'queso': 'Queso',
  'chocolate': 'Chocolate',
  'fiambre': 'Fiambre',
  'tabla': 'Tabla de picada',
};

export function createWineObject(kind, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  switch (kind) {
    case 'bottle-red':
    case 'bottle-tinto':
      return createBottle('red', opts);
    case 'bottle-white':
    case 'bottle-blanco':
      return createBottle('white', opts);
    case 'bottle-rose':
    case 'bottle-rosado':
      return createBottle('rose', opts);
    case 'bottle-gold':
      return createBottle('gold', opts);
    case 'glass-red':
    case 'glass-tinto':
      return createGlass('red', opts);
    case 'glass-white':
    case 'glass-blanco':
      return createGlass('white', opts);
    case 'grapes-red':
    case 'grapes-tintas':
      return createGrapeCluster('red', opts);
    case 'grapes-white':
    case 'grapes-blancas':
      return createGrapeCluster('white', opts);
    case 'grapes-malbec':
      return createGrapeCluster('malbec', opts);
    case 'grapes-torrontes':
      return createGrapeCluster('torrontes', opts);
    case 'grapes-gold':
      return createGrapeCluster('gold', opts);
    case 'grapes-special':
      return createGrapeCluster('special', opts);
    case 'grapes-rotten':
      return createGrapeCluster('rotten', opts);
    case 'barrel':
      return createBarrel(opts);
    case 'cork':
      return createCork(opts);
    case 'cork-gold':
      return createCorkGold(opts);
    case 'corkscrew':
      return createCorkscrew(opts);
    case 'leaf':
      return createLeaf('green', opts);
    case 'dry-leaf':
      return createLeaf('dry', opts);
    case 'label':
      return createLabel(opts);
    case 'crate':
      return createCrate(opts);
    case 'apple':
      return createFruitGroup('apple', opts);
    case 'pear':
      return createFruitGroup('pear', opts);
    case 'peach':
      return createFruitGroup('peach', opts);
    case 'stone':
      return createStone(opts);
    case 'rotten':
      return createRottenFruit(opts);
    case 'bomb':
      return createBomb(typeof opts.variant === 'string' ? opts.variant : 'standard');
    case 'queso':
      return createCheese(opts);
    case 'chocolate':
      return createChocolate(opts);
    case 'fiambre':
      return createFiambre(opts);
    case 'tabla':
      return createTabla(opts);
    case 'aroma':
      return createAroma(opts);
    case 'target':
      return createTarget('standard', opts);
    case 'target-gold':
      return createTarget('gold', opts);
    default:
      return createGrapeCluster('red', opts);
  }
}

/**
 * Build a THREE.LOD with high, medium and low detail levels of a wine object.
 * Distances must be three ascending non-negative numbers; the active global
 * detail level is preserved.
 */
export function createWineObjectLOD(kind, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const { distances = [0, 16, 36] } = opts;
  if (
    !Array.isArray(distances) ||
    distances.length !== 3 ||
    !distances.every((d) => typeof d === 'number' && Number.isFinite(d) && d >= 0) ||
    !(distances[0] < distances[1] && distances[1] < distances[2])
  ) {
    throw new Error('createWineObjectLOD: distances must be 3 ascending non-negative numbers');
  }
  const previous = getModelDetail();
  const levels = [];
  try {
    for (const detail of ['high', 'medium', 'low']) {
      setModelDetail(detail);
      levels.push(createWineObject(kind));
    }
  } finally {
    setModelDetail(previous);
  }
  const lod = new THREE.LOD();
  levels.forEach((object, i) => lod.addLevel(object, distances[i]));
  return lod;
}
