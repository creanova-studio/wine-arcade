import * as THREE from 'three';

export const PALETTE = {
  bordo: 0x4a1027,
  vino: 0x781f3a,
  borgona: 0x260d1a,
  oro: 0xd6ad62,
  crema: 0xf6ebd5,
  vinedo: 0x547a46,
  negro: 0x100a10,
  // derived tones
  goldBright: 0xf2d28e,
  vinoClaro: 0xa62b4b,
  uvaTinta: 0x3d0b21,
  uvaBlanca: 0xb7c76a,
  uvaVerde: 0x8fae5a,
  madera: 0x8a5526,
  maderaOscura: 0x5a3315,
  corcho: 0xc9a36b,
  hoja: 0x4f7a3f,
  hojaSeca: 0x8a5a2b,
  cristal: 0xf6ebd5,
  metal: 0x8c8f96,
};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function texFromCanvas(canvas, { repeat = [1, 1], srgb = true, wrap = THREE.RepeatWrapping } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = wrap;
  t.wrapT = wrap;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// Seeded noise so procedural textures are stable between sessions.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function woodTexture(base, grain, plank = 0) {
  const [c, ctx] = makeCanvas(256, 256);
  const r = rng(11 + grain);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const y = r() * 256;
    const amp = 1 + r() * 3;
    const a = 0.05 + r() * 0.14;
    ctx.strokeStyle = r() > 0.5 ? `rgba(30,14,6,${a})` : `rgba(255,205,140,${a * 0.7})`;
    ctx.lineWidth = 0.6 + r() * 1.6;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 8) {
      const yy = y + Math.sin(x * 0.035 + i) * amp;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // knots
  for (let i = 0; i < 3; i++) {
    const x = r() * 256;
    const y = r() * 256;
    for (let k = 3; k > 0; k--) {
      ctx.strokeStyle = `rgba(40,18,8,${0.12 * k})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(x, y, 6 * k, 3.5 * k, 0.3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  if (plank > 0) {
    ctx.strokeStyle = 'rgba(20,10,4,0.55)';
    ctx.lineWidth = 3;
    for (let i = 1; i <= plank; i++) {
      const y = (256 / (plank + 1)) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,220,170,0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y + 2);
      ctx.lineTo(256, y + 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(20,10,4,0.55)';
      ctx.lineWidth = 3;
    }
  }
  return texFromCanvas(c);
}

function corkTexture() {
  const [c, ctx] = makeCanvas(128, 128);
  const r = rng(77);
  ctx.fillStyle = '#c9a36b';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const x = r() * 128;
    const y = r() * 128;
    const s = 0.6 + r() * 2.2;
    ctx.fillStyle = r() > 0.5 ? `rgba(80,48,20,${0.15 + r() * 0.35})` : `rgba(245,220,170,${0.1 + r() * 0.25})`;
    ctx.beginPath();
    ctx.ellipse(x, y, s, s * 1.6, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return texFromCanvas(c, { repeat: [2, 1] });
}

function labelTexture({ title, subtitle, year, accent, bg = '#f6ebd5' }) {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, bg);
  g.addColorStop(1, '#e9d9b8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = accent || '#8a6a34';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 236, 236);
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, 216, 216);
  // crest
  ctx.fillStyle = accent || '#781f3a';
  ctx.beginPath();
  ctx.moveTo(128, 34);
  ctx.lineTo(156, 52);
  ctx.lineTo(150, 86);
  ctx.lineTo(128, 104);
  ctx.lineTo(106, 86);
  ctx.lineTo(100, 52);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f6ebd5';
  ctx.beginPath();
  ctx.arc(128, 66, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2c1018';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px Georgia, "Times New Roman", serif';
  ctx.fillText(title, 128, 148);
  ctx.font = 'italic 19px Georgia, "Times New Roman", serif';
  ctx.fillStyle = '#5b3426';
  ctx.fillText(subtitle, 128, 180);
  ctx.font = 'bold 18px Georgia, "Times New Roman", serif';
  ctx.fillStyle = accent || '#781f3a';
  ctx.fillText(year, 128, 214);
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

function cardBackTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 20, 128, 128, 190);
  g.addColorStop(0, '#7a1c3a');
  g.addColorStop(0.65, '#4a1027');
  g.addColorStop(1, '#260d1a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#d6ad62';
  ctx.lineWidth = 5;
  roundRect(ctx, 12, 12, 232, 232, 22);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(214,173,98,0.55)';
  roundRect(ctx, 24, 24, 208, 208, 16);
  ctx.stroke();
  // diamond lattice
  ctx.strokeStyle = 'rgba(214,173,98,0.16)';
  ctx.lineWidth = 1.2;
  for (let i = -8; i < 16; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 32, 24);
    ctx.lineTo(i * 32 + 208, 232);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i * 32, 232);
    ctx.lineTo(i * 32 + 208, 24);
    ctx.stroke();
  }
  // central medallion
  ctx.fillStyle = '#260d1a';
  ctx.beginPath();
  ctx.arc(128, 128, 66, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d6ad62';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(128, 128, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(128, 128, 52, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#d6ad62';
  ctx.textAlign = 'center';
  ctx.font = 'bold 52px Georgia, "Times New Roman", serif';
  ctx.fillText('WA', 128, 142);
  ctx.font = '13px Georgia, serif';
  ctx.fillText('WINE ARCADE', 128, 164);
  return texFromCanvas(c);
}

function cardFaceTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 110, 12, 128, 128, 190);
  g.addColorStop(0, '#fbf4e6');
  g.addColorStop(0.72, '#f1e2c4');
  g.addColorStop(1, '#d9c39a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#b08a48';
  ctx.lineWidth = 6;
  roundRect(ctx, 10, 10, 236, 236, 20);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120,31,58,0.35)';
  ctx.lineWidth = 2;
  roundRect(ctx, 22, 22, 212, 212, 14);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120,31,58,0.12)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.arc(128, 250, 30 + i * 22, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
  }
  return texFromCanvas(c);
}

function vineyardTexture() {
  const [c, ctx] = makeCanvas(512, 768);
  // dusk sky
  const sky = ctx.createLinearGradient(0, 0, 0, 768);
  sky.addColorStop(0, '#160913');
  sky.addColorStop(0.32, '#3a1027');
  sky.addColorStop(0.55, '#781f3a');
  sky.addColorStop(0.72, '#b4553f');
  sky.addColorStop(0.8, '#d6ad62');
  sky.addColorStop(1, '#22101a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 768);
  // stars
  const r = rng(5);
  for (let i = 0; i < 90; i++) {
    const x = r() * 512;
    const y = r() * 300;
    ctx.fillStyle = `rgba(246,235,213,${0.15 + r() * 0.6})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.6 + r() * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // sun glow at horizon
  const sun = ctx.createRadialGradient(256, 600, 10, 256, 600, 210);
  sun.addColorStop(0, 'rgba(255,230,170,0.95)');
  sun.addColorStop(0.25, 'rgba(240,180,90,0.55)');
  sun.addColorStop(1, 'rgba(214,173,98,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 330, 512, 440);
  ctx.fillStyle = '#ffe9b8';
  ctx.beginPath();
  ctx.arc(256, 600, 46, 0, Math.PI * 2);
  ctx.fill();
  // mountains
  ctx.fillStyle = '#2b0f1c';
  ctx.beginPath();
  ctx.moveTo(0, 620);
  ctx.lineTo(70, 540);
  ctx.lineTo(140, 590);
  ctx.lineTo(230, 500);
  ctx.lineTo(310, 585);
  ctx.lineTo(390, 520);
  ctx.lineTo(470, 590);
  ctx.lineTo(512, 560);
  ctx.lineTo(512, 768);
  ctx.lineTo(0, 768);
  ctx.closePath();
  ctx.fill();
  // vineyard rows converging to the horizon
  ctx.fillStyle = '#241019';
  ctx.fillRect(0, 630, 512, 138);
  for (let row = 0; row < 12; row++) {
    const t = row / 11;
    const y = 640 + Math.pow(t, 1.6) * 128;
    const spread = 40 + t * 330;
    const thick = 2 + t * 12;
    ctx.strokeStyle = `rgba(84,122,70,${0.25 + t * 0.5})`;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(256 - spread, y + t * 6);
    ctx.quadraticCurveTo(256, y - 4 - t * 8, 256 + spread, y + t * 6);
    ctx.stroke();
    ctx.strokeStyle = `rgba(20,10,16,${0.35})`;
    ctx.lineWidth = 1 + t * 2;
    for (let px = 256 - spread + 18; px < 256 + spread; px += 22 + t * 22) {
      ctx.beginPath();
      ctx.moveTo(px, y + t * 4);
      ctx.lineTo(px + (px - 256) * 0.04, y + 8 + t * 16);
      ctx.stroke();
    }
  }
  // warm bokeh
  for (let i = 0; i < 16; i++) {
    const x = r() * 512;
    const y = 380 + r() * 300;
    const rad = 8 + r() * 26;
    const g2 = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g2.addColorStop(0, 'rgba(255,214,130,0.25)');
    g2.addColorStop(1, 'rgba(255,214,130,0)');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

function marbleTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  const r = rng(31);
  ctx.fillStyle = '#150c12';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = r() > 0.6 ? `rgba(214,173,98,${0.05 + r() * 0.09})` : `rgba(246,235,213,${0.03 + r() * 0.06})`;
    ctx.lineWidth = 0.8 + r() * 2;
    ctx.beginPath();
    let x = r() * 256;
    let y = r() * 256;
    ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (r() - 0.5) * 120;
      y += (r() - 0.5) * 120;
      ctx.quadraticCurveTo(x + (r() - 0.5) * 40, y + (r() - 0.5) * 40, x, y);
    }
    ctx.stroke();
  }
  return texFromCanvas(c);
}

function weaveTexture() {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#a97a3e';
  ctx.fillRect(0, 0, 128, 128);
  const s = 16;
  for (let y = 0; y < 128; y += s) {
    for (let x = 0; x < 128; x += s) {
      const odd = ((x / s + y / s) | 0) % 2 === 0;
      ctx.fillStyle = odd ? '#c79a58' : '#8f642f';
      ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
      const g = ctx.createLinearGradient(x, y, x + s, y + s);
      g.addColorStop(0, 'rgba(255,230,180,0.22)');
      g.addColorStop(0.5, 'rgba(255,230,180,0)');
      g.addColorStop(1, 'rgba(40,20,6,0.25)');
      ctx.fillStyle = g;
      ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
    }
  }
  return texFromCanvas(c, { repeat: [4, 2] });
}

function crateTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.drawImage(woodTexture('#a3713a', 19, 0).image, 0, 0, 256, 256);
  const r = rng(3);
  ctx.strokeStyle = 'rgba(35,18,8,0.75)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 246);
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(10, 10);
  ctx.lineTo(246, 246);
  ctx.moveTo(246, 10);
  ctx.lineTo(10, 246);
  ctx.stroke();
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(40,20,8,${0.08 + r() * 0.12})`;
    ctx.fillRect(r() * 256, r() * 256, 2 + r() * 20, 1 + r() * 2);
  }
  return texFromCanvas(c);
}

function glowTexture() {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping, srgb: false });
}

function ringTexture() {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  const g = ctx.createRadialGradient(64, 64, 20, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.62, 'rgba(255,255,255,0)');
  g.addColorStop(0.78, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping, srgb: false });
}

/**
 * Create a canvas-texture with arbitrary text (titles, card labels, signs).
 * Not cached: callers own the texture and should dispose it with their world.
 */
export function textTexture(text, options = {}) {
  const {
    width = 512,
    height = 256,
    fontSize = 96,
    font = 'Georgia, "Times New Roman", serif',
    weight = 'bold',
    color = '#f6ebd5',
    sub = null,
    subColor = '#d6ad62',
    subSize = 34,
    background = null,
    stroke = null,
    letterSpacing = 0,
    align = 'center',
  } = options;
  const [c, ctx] = makeCanvas(width, height);
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  ctx.font = `${weight} ${fontSize}px ${font}`;
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(2, fontSize * 0.06);
    ctx.lineJoin = 'round';
  }
  const cx = align === 'center' ? width / 2 : align === 'left' ? 24 : width - 24;
  const cy = sub ? height * 0.42 : height * 0.5;
  if (letterSpacing && 'letterSpacing' in ctx) ctx.letterSpacing = `${letterSpacing}px`;
  if (stroke) ctx.strokeText(text, cx, cy);
  ctx.fillStyle = color;
  ctx.fillText(text, cx, cy);
  if (sub) {
    ctx.font = `italic ${subSize}px Georgia, "Times New Roman", serif`;
    ctx.fillStyle = subColor;
    ctx.fillText(sub, cx, height * 0.72);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Registry of shared procedural textures (built lazily via AssetManager cache). */
export const TEXTURE_DEFS = {
  wood: () => woodTexture('#7a4a22', 7, 0),
  woodLight: () => woodTexture('#a3713a', 13, 2),
  woodDark: () => woodTexture('#4d2a12', 23, 0),
  cork: () => corkTexture(),
  labelReserva: () => labelTexture({ title: 'RESERVA', subtitle: 'Mendoza · Argentina', year: 'EST. 1998', accent: '#781f3a' }),
  labelBlanco: () => labelTexture({ title: 'BLANCO', subtitle: 'Valle de Uco', year: 'COSECHA 2024', accent: '#547a46' }),
  labelGranReserva: () => labelTexture({ title: 'GRAN RESERVA', subtitle: 'Bodega del Sol', year: 'EDICIÓN ORO', accent: '#b08a3e' }),
  cardBack: () => cardBackTexture(),
  cardFace: () => cardFaceTexture(),
  vineyard: () => vineyardTexture(),
  marble: () => marbleTexture(),
  weave: () => weaveTexture(),
  crate: () => crateTexture(),
  glow: () => glowTexture(),
  ring: () => ringTexture(),
};

export function buildTexture(name, assets) {
  const def = TEXTURE_DEFS[name];
  if (!def) throw new Error(`Textura procedural desconocida: ${name}`);
  if (assets) return assets.texture(`tex:${name}`, def);
  return def();
}
