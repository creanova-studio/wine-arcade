import * as THREE from 'three';

/** Vino a Rodríguez brand constants (researched from the official poster & public presence). */
export const BRAND = {
  name: 'Vino a Rodríguez',
  experience: 'VINO A RODRÍGUEZ — VIVÍ LA EXPERIENCIA',
  slogan: 'Sabemos de vino porque lo vivimos',
  tagline: 'Viví la experiencia',
  city: 'General Rodríguez, Buenos Aires',
  css: {
    magenta: '#90143B',
    bordo: '#5E0E27',
    borgona: '#3A0A1A',
    arena: '#D6B77A',
    oro: '#C9A45C',
    crema: '#F7EFE1',
    beige: '#E8D9BE',
    vinedo: '#547A46',
    verde: '#39B54A',
    noche: '#1E0812',
    negro: '#120810',
  },
};

export const PALETTE = {
  magenta: 0x90143b,
  magentaClaro: 0xa8325a,
  bordo: 0x5e0e27,
  vino: 0x7a1434,
  borgona: 0x3a0a1a,
  arena: 0xd6b77a,
  oro: 0xc9a45c,
  crema: 0xf7efe1,
  beige: 0xe8d9be,
  vinedo: 0x547a46,
  verde: 0x39b54a,
  negro: 0x180a12,
  // derived tones
  goldBright: 0xf0d9a4,
  vinoClaro: 0xa8325a,
  uvaTinta: 0x5a1030,
  uvaMalbec: 0x3a0b2a,
  uvaBlanca: 0xbcc86e,
  uvaTorrontes: 0xdcdc92,
  uvaVerde: 0x8fae5a,
  madera: 0x8a5526,
  maderaOscura: 0x5a3315,
  corcho: 0xc9a36b,
  hoja: 0x4f7a3f,
  hojaSeca: 0x8a5a2b,
  cristal: 0xf7efe1,
  metal: 0x8c8f96,
  queso: 0xf0cf7a,
  jamon: 0xd0776a,
  chocolate: 0x5a3220,
  pan: 0xd9a35f,
};

export function speckle(ctx, w, h, seed, count, alpha = 0.12) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const x = r() * w;
    const y = r() * h;
    const s = 0.5 + r() * 1.6;
    ctx.fillStyle = r() > 0.5 ? `rgba(144,20,59,${alpha * (0.4 + r())})` : `rgba(201,164,92,${alpha * (0.4 + r())})`;
    ctx.beginPath();
    ctx.arc(x, y, s, 0, Math.PI * 2);
    ctx.fill();
  }
}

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

function labelTexture({ title, subtitle, year, accent = '#90143b', bg = '#f7efe1', kind = 'tinto' }) {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, 91, 140, 0.1);
  // borders: magenta outer, gold inner (brand paper style)
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.strokeRect(9, 9, 238, 238);
  ctx.strokeStyle = '#c9a45c';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 220, 220);
  // top brand script
  ctx.fillStyle = '#90143b';
  ctx.textAlign = 'center';
  ctx.font = 'italic bold 21px Georgia, "Times New Roman", serif';
  ctx.fillText('Vino a Rodríguez', 128, 48);
  // small seal
  ctx.strokeStyle = '#c9a45c';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(128, 84, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#90143b';
  ctx.font = 'bold 17px Georgia, serif';
  ctx.fillText('VR', 128, 90);
  // title (wrap on two lines when long)
  ctx.fillStyle = '#3a0a1a';
  const words = String(title).split(' ');
  let lines = [String(title)];
  if (title.length > 11 && words.length > 1) {
    const mid = Math.ceil(words.length / 2);
    lines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }
  const size = lines.length > 1 ? 25 : 31;
  ctx.font = `bold ${size}px Georgia, "Times New Roman", serif`;
  lines.forEach((ln, i) => ctx.fillText(ln, 128, 132 + i * (size + 3)));
  // subtitle + year
  ctx.font = 'italic 17px Georgia, "Times New Roman", serif';
  ctx.fillStyle = '#6b2a3a';
  ctx.fillText(subtitle, 128, 190, 220);
  ctx.font = 'bold 15px Georgia, "Times New Roman", serif';
  ctx.fillStyle = accent;
  ctx.fillText(year, 128, 218);
  // tiny kind glyph: grape / glass
  ctx.fillStyle = accent;
  ctx.beginPath();
  if (kind === 'blanco') {
    ctx.moveTo(118, 226);
    ctx.lineTo(138, 226);
    ctx.lineTo(130, 240);
    ctx.lineTo(130, 246);
    ctx.lineTo(136, 246);
    ctx.lineTo(120, 246);
    ctx.lineTo(126, 246);
    ctx.lineTo(126, 240);
  } else {
    ctx.arc(128, 232, 6, 0, Math.PI * 2);
  }
  ctx.fill();
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

function cardBackTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 112, 16, 128, 128, 185);
  g.addColorStop(0, '#b01c49');
  g.addColorStop(0.55, '#90143b');
  g.addColorStop(1, '#3a0a1a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // gold double border + cream inner line
  ctx.strokeStyle = '#d6b77a';
  ctx.lineWidth = 5;
  roundRect(ctx, 11, 11, 234, 234, 22);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(247,239,225,0.55)';
  ctx.lineWidth = 1.6;
  roundRect(ctx, 21, 21, 214, 214, 16);
  ctx.stroke();
  // dot lattice (festival flyer feel)
  ctx.fillStyle = 'rgba(214,183,122,0.22)';
  for (let y = 36; y < 226; y += 19) {
    for (let x = 36 + ((y / 19) % 2) * 9.5; x < 226; x += 19) {
      ctx.beginPath();
      ctx.arc(x, y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // cream medallion with VR monogram
  ctx.fillStyle = '#f7efe1';
  ctx.beginPath();
  ctx.arc(128, 116, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d6b77a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(128, 116, 58, 0, Math.PI * 2);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = 'bold 62px Georgia, "Times New Roman", serif';
  ctx.fillStyle = '#90143b';
  ctx.fillText('V', 106, 134);
  ctx.fillStyle = '#c9a45c';
  ctx.fillText('R', 152, 138);
  // swoosh over the monogram
  ctx.strokeStyle = '#90143b';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(98, 128);
  ctx.quadraticCurveTo(128, 62, 168, 76);
  ctx.stroke();
  // brand name
  ctx.fillStyle = '#f7efe1';
  ctx.font = 'bold 15px Georgia, "Times New Roman", serif';
  ctx.fillText('VINO A RODRÍGUEZ', 128, 198);
  ctx.fillStyle = '#d6b77a';
  ctx.font = 'italic 12px Georgia, "Times New Roman", serif';
  ctx.fillText('La Feria de la Cultura del Vino', 128, 216);
  return texFromCanvas(c);
}

function cardFaceTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f7efe1';
  ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, 17, 170, 0.12);
  const g = ctx.createRadialGradient(128, 104, 10, 128, 128, 180);
  g.addColorStop(0, 'rgba(255,252,244,0.85)');
  g.addColorStop(0.7, 'rgba(247,239,225,0)');
  g.addColorStop(1, 'rgba(214,183,122,0.35)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#c9a45c';
  ctx.lineWidth = 6;
  roundRect(ctx, 10, 10, 236, 236, 22);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(144,20,59,0.55)';
  ctx.lineWidth = 2;
  roundRect(ctx, 22, 22, 212, 212, 14);
  ctx.stroke();
  // corner diamonds
  ctx.fillStyle = '#90143b';
  for (const [x, y] of [[36, 36], [220, 36], [36, 220], [220, 220]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(144,20,59,0.12)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(128, 252, 30 + i * 20, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
  }
  return texFromCanvas(c);
}

function vineyardTexture() {
  const [c, ctx] = makeCanvas(512, 768);
  // festival night sky: deep borgona -> brand magenta -> warm sand horizon
  const sky = ctx.createLinearGradient(0, 0, 0, 768);
  sky.addColorStop(0, '#160711');
  sky.addColorStop(0.28, '#3a0a1a');
  sky.addColorStop(0.52, '#90143b');
  sky.addColorStop(0.7, '#c4643f');
  sky.addColorStop(0.79, '#d6b77a');
  sky.addColorStop(1, '#200a12');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 768);
  // stars
  const r = rng(5);
  for (let i = 0; i < 110; i++) {
    const x = r() * 512;
    const y = r() * 290;
    ctx.fillStyle = `rgba(247,239,225,${0.15 + r() * 0.6})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.6 + r() * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // warm sunset glow
  const sun = ctx.createRadialGradient(256, 590, 10, 256, 590, 220);
  sun.addColorStop(0, 'rgba(255,232,178,0.95)');
  sun.addColorStop(0.25, 'rgba(230,170,95,0.55)');
  sun.addColorStop(1, 'rgba(214,183,122,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 320, 512, 448);
  ctx.fillStyle = '#f7e3b6';
  ctx.beginPath();
  ctx.arc(256, 592, 44, 0, Math.PI * 2);
  ctx.fill();
  // hills
  ctx.fillStyle = '#2f0d1c';
  ctx.beginPath();
  ctx.moveTo(0, 618);
  ctx.lineTo(70, 540);
  ctx.lineTo(140, 588);
  ctx.lineTo(230, 500);
  ctx.lineTo(310, 583);
  ctx.lineTo(390, 520);
  ctx.lineTo(470, 588);
  ctx.lineTo(512, 560);
  ctx.lineTo(512, 768);
  ctx.lineTo(0, 768);
  ctx.closePath();
  ctx.fill();
  // vineyard rows
  ctx.fillStyle = '#220b14';
  ctx.fillRect(0, 630, 512, 138);
  for (let row = 0; row < 12; row++) {
    const t = row / 11;
    const y = 642 + Math.pow(t, 1.6) * 126;
    const spread = 40 + t * 330;
    const thick = 2 + t * 12;
    ctx.strokeStyle = `rgba(84,122,70,${0.25 + t * 0.5})`;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(256 - spread, y + t * 6);
    ctx.quadraticCurveTo(256, y - 4 - t * 8, 256 + spread, y + t * 6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(18,8,15,0.4)';
    ctx.lineWidth = 1 + t * 2;
    for (let px = 256 - spread + 18; px < 256 + spread; px += 22 + t * 22) {
      ctx.beginPath();
      ctx.moveTo(px, y + t * 4);
      ctx.lineTo(px + (px - 256) * 0.04, y + 8 + t * 16);
      ctx.stroke();
    }
  }
  // festival string lights (guirnaldas) across the sky
  const drawGarland = (y0, sag, xa, xb, seed) => {
    const rr = rng(seed);
    ctx.strokeStyle = 'rgba(30,10,20,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    const N = 26;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = xa + (xb - xa) * t;
      const y = y0 + Math.sin(Math.PI * t) * sag;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    for (let i = 1; i < N; i++) {
      const t = i / N;
      const x = xa + (xb - xa) * t;
      const y = y0 + Math.sin(Math.PI * t) * sag + 5;
      const rad = 12 + rr() * 10;
      const g2 = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g2.addColorStop(0, 'rgba(255,236,180,0.95)');
      g2.addColorStop(0.28, 'rgba(255,205,120,0.55)');
      g2.addColorStop(1, 'rgba(255,190,100,0)');
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff3cf';
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  drawGarland(120, 70, -30, 542, 11);
  drawGarland(210, 60, -60, 580, 23);
  drawGarland(300, 48, 60, 452, 37);
  // warm bokeh
  for (let i = 0; i < 14; i++) {
    const x = r() * 512;
    const y = 360 + r() * 280;
    const rad = 8 + r() * 26;
    const g2 = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g2.addColorStop(0, 'rgba(255,214,140,0.22)');
    g2.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

/** Night fair mural: stands, tents, crowds and string lights. */
function feriaTexture() {
  const [c, ctx] = makeCanvas(512, 512);
  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#170812');
  sky.addColorStop(0.45, '#3a0a1a');
  sky.addColorStop(0.75, '#7a1434');
  sky.addColorStop(1, '#1c0811');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 512);
  const r = rng(404);
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = `rgba(247,239,225,${0.1 + r() * 0.5})`;
    ctx.beginPath();
    ctx.arc(r() * 512, r() * 200, 0.6 + r() * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // string lights
  for (const [y0, sag, xa, xb, seed] of [[70, 46, -20, 532, 4], [130, 40, 20, 492, 9]]) {
    const rr = rng(seed);
    ctx.strokeStyle = 'rgba(20,8,14,0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i <= 30; i++) {
      const t = i / 30;
      const x = xa + (xb - xa) * t;
      const y = y0 + Math.sin(Math.PI * t) * sag;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    for (let i = 1; i < 30; i++) {
      const t = i / 30;
      const x = xa + (xb - xa) * t;
      const y = y0 + Math.sin(Math.PI * t) * sag + 4;
      const rad = 9 + rr() * 8;
      const g2 = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g2.addColorStop(0, 'rgba(255,236,180,0.95)');
      g2.addColorStop(1, 'rgba(255,190,100,0)');
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // stands / tents
  const tent = (x, w, h, color, accent) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, 512 - h, w, h);
    // canopy
    ctx.beginPath();
    ctx.moveTo(x - 14, 512 - h);
    ctx.lineTo(x + w / 2, 512 - h - 46);
    ctx.lineTo(x + w + 14, 512 - h);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();
    // warm window glow
    const g2 = ctx.createLinearGradient(0, 512 - h + 14, 0, 512);
    g2.addColorStop(0, 'rgba(255,225,160,0.92)');
    g2.addColorStop(1, 'rgba(255,180,110,0.35)');
    ctx.fillStyle = g2;
    ctx.fillRect(x + 14, 512 - h + 18, w - 28, h - 40);
    // bottles silhouette on the counter
    ctx.fillStyle = 'rgba(40,12,20,0.85)';
    for (let i = 0; i < Math.floor(w / 26); i++) ctx.fillRect(x + 22 + i * 24, 512 - 46, 7, 24);
  };
  tent(20, 120, 150, '#90143b', '#d6b77a');
  tent(180, 140, 180, '#5e0e27', '#f7efe1');
  tent(360, 130, 160, '#90143b', '#c9a45c');
  // crowd silhouettes
  ctx.fillStyle = 'rgba(18,6,12,0.9)';
  for (let i = 0; i < 22; i++) {
    const x = 10 + r() * 492;
    const y = 470 + r() * 30;
    const rad = 9 + r() * 7;
    ctx.beginPath();
    ctx.arc(x, y - 26, rad * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, y, rad, rad * 1.25, 0, Math.PI, Math.PI * 2);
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
  labelReserva: () => labelTexture({ title: 'ENCUENTRO', subtitle: 'Tinto · Vino a Rodríguez', year: 'RESERVA 2026', accent: '#90143b', kind: 'tinto' }),
  labelBlanco: () => labelTexture({ title: 'LA VENDIMIA', subtitle: 'Blanco · Vino a Rodríguez', year: 'COSECHA TARDÍA', accent: '#b08a3e', kind: 'blanco' }),
  labelGranReserva: () => labelTexture({ title: 'SELLO DE LA FERIA', subtitle: 'Edición dorada · Vino a Rodríguez', year: 'GRAN RESERVA', accent: '#c9a45c', kind: 'oro' }),
  labelMercado: () => labelTexture({ title: 'VINO AL MERCADO', subtitle: 'Joven · Vino a Rodríguez', year: 'EDICIÓN FERIA', accent: '#90143b', kind: 'tinto' }),
  labelMorfi: () => labelTexture({ title: 'VINO LA MORFI', subtitle: 'Para maridar · Vino a Rodríguez', year: 'EDICIÓN ESPECIAL', accent: '#547a46', kind: 'blanco' }),
  cardBack: () => cardBackTexture(),
  cardFace: () => cardFaceTexture(),
  vineyard: () => vineyardTexture(),
  feria: () => feriaTexture(),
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
