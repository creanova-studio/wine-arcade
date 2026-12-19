import * as THREE from 'three';

/** Vino a Rodríguez brand constants (researched from the official poster & public presence). */
export const BRAND = {
  name: 'Vino a Rodríguez',
  experience: 'VINO A RODRÍGUEZ — VIVÍ LA EXPERIENCIA',
  slogan: 'Sabemos de vino porque lo vivimos',
  tagline: 'Viví la experiencia',
  city: 'General Rodríguez, Buenos Aires',
  css: {
    magenta: '#B3123F',
    bordo: '#690D24',
    borgona: '#3D0918',
    arena: '#DBB878',
    oro: '#E0A93F',
    crema: '#F4E9D4',
    beige: '#E3D0AC',
    vinedo: '#4C8A38',
    verde: '#2FC24A',
    noche: '#16070F',
    negro: '#14070D',
  },
};

export const PALETTE = {
  // Brand hues kept in the same family but pushed toward a richer, more
  // saturated range so 3D objects read as real products, not flat plastic.
  magenta: 0xb3123f,
  magentaClaro: 0xc8205a,
  bordo: 0x690d24,
  vino: 0x8c1235,
  borgona: 0x3d0918,
  arena: 0xdbb878,
  oro: 0xe0a93f,
  crema: 0xf4e9d4,
  beige: 0xe3d0ac,
  vinedo: 0x4c8a38,
  verde: 0x2fc24a,
  negro: 0x14070d,
  // derived tones
  goldBright: 0xf6d48a,
  vinoClaro: 0xc02058,
  uvaTinta: 0x901241,
  uvaMalbec: 0x600f40,
  uvaBlanca: 0xdee968,
  uvaTorrontes: 0xf9e377,
  uvaVerde: 0x9fc858,
  madera: 0x9f6532,
  maderaOscura: 0x64371d,
  corcho: 0xd8aa62,
  hoja: 0x568f39,
  hojaSeca: 0xb46a32,
  cristal: 0xf6efe2,
  metal: 0x9aa0ab,
  queso: 0xf3cb4d,
  jamon: 0xde5f60,
  chocolate: 0x5b301f,
  pan: 0xe4a14b,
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

// Painted oak cask that matches the shared 3D createBarrel() profile: bulged
// straight staves, chamfered chime rims, warm oak browns and three dark iron
// hoops (top / mid / bottom thirds) so every mural barrel reads as one prop.
function paintMuralBarrel(ctx, x, y, w, h, opts = {}) {
  const { seed = 17, outline = '#120609' } = opts;
  const rr = rng(seed);
  const mid = x + w * 0.5;
  const caskPath = () => {
    ctx.beginPath();
    ctx.moveTo(x + w * 0.16, y);
    ctx.lineTo(x + w * 0.84, y);
    ctx.quadraticCurveTo(x + w * 1.02, y + h * 0.18, x + w, y + h * 0.5);
    ctx.quadraticCurveTo(x + w * 1.02, y + h * 0.82, x + w * 0.84, y + h);
    ctx.lineTo(x + w * 0.16, y + h);
    ctx.quadraticCurveTo(x - w * 0.02, y + h * 0.82, x, y + h * 0.5);
    ctx.quadraticCurveTo(x - w * 0.02, y + h * 0.18, x + w * 0.16, y);
    ctx.closePath();
  };
  const body = ctx.createLinearGradient(x, 0, x + w, 0);
  body.addColorStop(0, '#2a1209');
  body.addColorStop(0.16, '#4e2a12');
  body.addColorStop(0.38, '#7b5028');
  body.addColorStop(0.52, '#8f5f33');
  body.addColorStop(0.72, '#5c3418');
  body.addColorStop(1, '#241007');
  caskPath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.save();
  caskPath();
  ctx.clip();
  // Vertical staves with compressed edge spacing, bevel seams and seeded grain.
  const staves = Math.max(5, Math.round(w / 12));
  for (let i = 0; i < staves; i++) {
    const u0 = (i / staves) * 2 - 1;
    const sx = mid + Math.sin(u0 * Math.PI * 0.5) * (w * 0.5);
    ctx.fillStyle = i % 2 ? 'rgba(255,214,152,0.06)' : 'rgba(22,10,5,0.09)';
    ctx.fillRect(sx, y, w / staves + 1, h);
  }
  for (let i = 1; i < staves; i++) {
    const u = (i / staves) * 2 - 1;
    const sx = mid + Math.sin(u * Math.PI * 0.5) * (w * 0.5);
    ctx.strokeStyle = 'rgba(28,12,6,0.62)';
    ctx.lineWidth = Math.max(0.8, w * 0.013);
    ctx.beginPath();
    ctx.moveTo(sx, y);
    ctx.lineTo(sx, y + h);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,224,170,0.2)';
    ctx.lineWidth = Math.max(0.5, w * 0.008);
    ctx.beginPath();
    ctx.moveTo(sx + Math.max(0.8, w * 0.012), y);
    ctx.lineTo(sx + Math.max(0.8, w * 0.012), y + h);
    ctx.stroke();
    for (let k = 0; k < 2; k++) {
      const gx = sx + w * 0.02 + rr() * (w / staves) * 0.72;
      const g0 = y + rr() * h * 0.6;
      const gl = h * (0.16 + rr() * 0.24);
      ctx.strokeStyle = rr() > 0.45 ? 'rgba(30,14,6,0.22)' : 'rgba(255,218,158,0.14)';
      ctx.lineWidth = Math.max(0.5, w * 0.008);
      ctx.beginPath();
      ctx.moveTo(gx, g0);
      ctx.lineTo(gx + (rr() - 0.5) * w * 0.02, g0 + gl);
      ctx.stroke();
    }
  }
  // Chamfered chime rims: lighter oak caps with a shadowed inner lip.
  const rimH = Math.max(2.5, h * 0.06);
  ctx.fillStyle = 'rgba(206,158,98,0.42)';
  ctx.fillRect(x, y, w, rimH);
  ctx.fillRect(x, y + h - rimH, w, rimH);
  const rimShade = ctx.createLinearGradient(0, y + rimH, 0, y + rimH + rimH * 1.4);
  rimShade.addColorStop(0, 'rgba(16,7,4,0.45)');
  rimShade.addColorStop(1, 'rgba(16,7,4,0)');
  ctx.fillStyle = rimShade;
  ctx.fillRect(x, y + rimH, w, rimH * 1.4);
  ctx.fillStyle = 'rgba(255,230,176,0.26)';
  ctx.fillRect(x, y + 1, w, Math.max(0.8, rimH * 0.28));
  // Warm side sheen on the lit left flank.
  const sheen = ctx.createLinearGradient(x, 0, x + w * 0.44, 0);
  sheen.addColorStop(0, 'rgba(255,224,168,0)');
  sheen.addColorStop(0.55, 'rgba(255,224,168,0.16)');
  sheen.addColorStop(1, 'rgba(255,224,168,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w * 0.44, h);
  // Three dark iron hoops (top / mid / bottom thirds) bowed like the 3D hoop rings.
  const hoopH = Math.max(3, h * 0.058);
  for (const fy of [0.2, 0.5, 0.8]) {
    const hy = y + h * fy - hoopH / 2;
    const bow = hoopH * 0.32;
    ctx.beginPath();
    ctx.moveTo(x - 2, hy);
    ctx.quadraticCurveTo(mid, hy + bow, x + w + 2, hy);
    ctx.lineTo(x + w + 2, hy + hoopH);
    ctx.quadraticCurveTo(mid, hy + hoopH + bow, x - 2, hy + hoopH);
    ctx.closePath();
    const iron = ctx.createLinearGradient(x, 0, x + w, 0);
    iron.addColorStop(0, '#170d11');
    iron.addColorStop(0.3, '#3a282f');
    iron.addColorStop(0.52, '#4a353d');
    iron.addColorStop(0.78, '#2c1c22');
    iron.addColorStop(1, '#120a0d');
    ctx.fillStyle = iron;
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,4,6,0.82)';
    ctx.lineWidth = Math.max(1, hoopH * 0.22);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(214,180,164,0.32)';
    ctx.lineWidth = Math.max(0.6, hoopH * 0.16);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.08, hy + hoopH * 0.32);
    ctx.quadraticCurveTo(mid, hy + hoopH * 0.32 + bow, x + w * 0.92, hy + hoopH * 0.32);
    ctx.stroke();
  }
  ctx.restore();
  caskPath();
  ctx.strokeStyle = outline;
  ctx.lineWidth = Math.max(2, w * 0.045);
  ctx.stroke();
}

// Painted garland shared by the backdrop murals: sagging dark cable with a warm
// rim, short hanger cords, dark socket caps, warm varied bulb cores (pale gold /
// cream / amber), tight glow falloff and occasional tiny star glints.
function paintGarland(ctx, y0, sag, xa, xb, seed, opts = {}) {
  const { spacing = 0, bulbs = 22, scale = 1, cableWidth = 1.6 } = opts;
  const rr = rng(seed);
  const span = xb - xa;
  const count = spacing > 0 ? Math.max(2, Math.round(span / spacing)) : bulbs;
  const pointAt = (t) => [xa + span * t, y0 + Math.sin(Math.PI * t) * sag];
  const drawCable = (oy, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i <= 32; i++) {
      const [x, y] = pointAt(i / 32);
      if (i === 0) ctx.moveTo(x, y + oy);
      else ctx.lineTo(x, y + oy);
    }
    ctx.stroke();
  };
  drawCable(2.2 * scale, 'rgba(10,4,8,0.3)', cableWidth + 1.6 * scale);
  drawCable(0, 'rgba(24,10,16,0.92)', cableWidth);
  drawCable(-0.5 * scale, 'rgba(255,214,158,0.18)', Math.max(0.5, cableWidth * 0.4));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    if (t <= 0.02 || t >= 0.98) continue;
    const [cx, cy] = pointAt(t);
    const size = (2.1 + rr() * 0.9) * scale;
    const by = cy + (2 + rr() * 2.5) * scale + 4.5 * scale;
    // Hanger cord from the cable down to the socket.
    ctx.strokeStyle = 'rgba(22,8,14,0.85)';
    ctx.lineWidth = Math.max(0.7, 1.1 * scale);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, by - size * 1.75);
    ctx.stroke();
    // Dark socket cap with a thin brass highlight.
    ctx.fillStyle = '#22111a';
    roundRect(ctx, cx - size * 0.62, by - size * 1.95, size * 1.24, size * 0.75, size * 0.3);
    ctx.fill();
    ctx.fillStyle = 'rgba(196,150,96,0.35)';
    ctx.fillRect(cx - size * 0.55, by - size * 1.78, size * 1.1, Math.max(0.5, size * 0.18));
    // Warm halo with short falloff.
    const warmRoll = rr();
    const warm = warmRoll > 0.66 ? '255,176,96' : warmRoll > 0.33 ? '255,214,132' : '255,240,196';
    const haloR = size * (4.2 + rr() * 1.4);
    const halo = ctx.createRadialGradient(cx, by, 0, cx, by, haloR);
    halo.addColorStop(0, `rgba(${warm},0.8)`);
    halo.addColorStop(0.28, `rgba(${warm},0.34)`);
    halo.addColorStop(0.62, `rgba(${warm},0.09)`);
    halo.addColorStop(1, `rgba(${warm},0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, by, haloR, 0, Math.PI * 2);
    ctx.fill();
    // Glass bulb core: hot centre, tinted body and a soft edge shade.
    const stops =
      warm === '255,176,96'
        ? ['#fff6dc', '#ffd27d', '#e8893a']
        : warm === '255,214,132'
          ? ['#fffbe8', '#ffe4a4', '#f0a84e']
          : ['#ffffff', '#fff2c8', '#f6bd6a'];
    const core = ctx.createRadialGradient(cx - size * 0.28, by - size * 0.34, size * 0.1, cx, by, size * 1.12);
    core.addColorStop(0, stops[0]);
    core.addColorStop(0.55, stops[1]);
    core.addColorStop(1, stops[2]);
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.ellipse(cx, by, size, size * 1.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(96,40,16,0.45)';
    ctx.lineWidth = Math.max(0.4, 0.55 * scale);
    ctx.stroke();
    // Tiny specular spark.
    ctx.fillStyle = 'rgba(255,255,240,0.9)';
    ctx.beginPath();
    ctx.arc(cx - size * 0.3, by - size * 0.42, size * 0.26, 0, Math.PI * 2);
    ctx.fill();
    // Occasional tiny star glint.
    if (rr() > 0.74) {
      const gr = size * (1.7 + rr() * 1.1);
      ctx.strokeStyle = 'rgba(255,244,206,0.62)';
      ctx.lineWidth = Math.max(0.35, 0.5 * scale);
      ctx.beginPath();
      ctx.moveTo(cx - gr, by);
      ctx.lineTo(cx + gr, by);
      ctx.moveTo(cx, by - gr * 0.95);
      ctx.lineTo(cx, by + gr * 0.95);
      ctx.stroke();
    }
  }
}

function paintWoodTile(ctx, base, grain, plank = 0) {
  const r = rng(11 + grain);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  // Depth wash: warm sheen across the top, deep shadow settling at the bottom.
  const wash = ctx.createLinearGradient(0, 0, 0, 256);
  wash.addColorStop(0, 'rgba(255,216,152,0.12)');
  wash.addColorStop(0.55, 'rgba(255,216,152,0)');
  wash.addColorStop(1, 'rgba(22,9,3,0.3)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, 256, 256);
  // Long grain lines with stronger darks and warm highlights.
  for (let i = 0; i < 140; i++) {
    const y = r() * 256;
    const amp = 1 + r() * 3.4;
    const a = 0.05 + r() * 0.2;
    ctx.strokeStyle = r() > 0.5 ? `rgba(26,11,4,${a})` : `rgba(255,206,142,${a * 0.8})`;
    ctx.lineWidth = 0.6 + r() * 1.9;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 8) {
      const yy = y + Math.sin(x * 0.035 + i) * amp;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // Fine pores and short rays so close-ups do not read as a flat fill.
  for (let i = 0; i < 240; i++) {
    const x = r() * 256;
    const y = r() * 256;
    const len = 4 + r() * 18;
    ctx.strokeStyle = r() > 0.5 ? `rgba(30,13,5,${0.08 + r() * 0.16})` : `rgba(255,214,156,${0.05 + r() * 0.1})`;
    ctx.lineWidth = 0.5 + r();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (r() - 0.5) * 2.6);
    ctx.stroke();
  }
  // Knots: concentric growth rings with a dark heart.
  const knotCenters = [];
  for (let i = 0; i < 4; i++) {
    const x = r() * 256;
    const y = r() * 256;
    knotCenters.push([x, y]);
    const rings = 2 + ((r() * 2) | 0);
    for (let k = rings; k > 0; k--) {
      ctx.strokeStyle = `rgba(38,17,7,${0.1 * k})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(x, y, 6 * k, 3.5 * k, 0.3, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(30,12,5,0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y, 4, 2.4, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  if (plank > 0) {
    for (let i = 1; i <= plank; i++) {
      const y = (256 / (plank + 1)) * i;
      ctx.strokeStyle = 'rgba(18,8,3,0.62)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,222,172,0.18)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, y + 2.4);
      ctx.lineTo(256, y + 2.4);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(18,8,3,0.25)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, y - 2.6);
      ctx.lineTo(256, y - 2.6);
      ctx.stroke();
    }
  }
  // Stylized-realism polish: broad growth bands, pin knots, medullary rays and
  // drying checks layered on top so light catches the surface like oiled oak.
  const p = rng(11 + grain + 97);
  for (let i = 0; i < 12; i++) {
    const y = p() * 256;
    const band = p() > 0.5 ? 'rgba(255,214,156,' : 'rgba(26,11,4,';
    ctx.strokeStyle = `${band}${0.03 + p() * 0.05})`;
    ctx.lineWidth = 8 + p() * 16;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const yy = y + Math.sin(x * 0.024 + i * 1.3) * (5 + p() * 5);
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // Knot rims pick up a warm highlight on the upper edge and a soft shadow below.
  for (const [kx, ky] of knotCenters) {
    ctx.strokeStyle = 'rgba(255,224,168,0.3)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(kx, ky - 1.4, 14, 8.4, 0.3, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(24,10,4,0.22)';
    ctx.beginPath();
    ctx.ellipse(kx, ky + 1.6, 13, 7.8, 0.3, Math.PI * 0.08, Math.PI * 0.92);
    ctx.stroke();
  }
  // Small pin knots for natural variation.
  for (let i = 0; i < 3; i++) {
    const x = p() * 256;
    const y = p() * 256;
    const rot = p();
    ctx.strokeStyle = 'rgba(38,17,7,0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(x, y, 7 + p() * 3, 4 + p() * 2, rot, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(30,12,5,0.4)';
    ctx.beginPath();
    ctx.ellipse(x, y, 2.6, 1.7, rot, 0, Math.PI * 2);
    ctx.fill();
  }
  // Medullary ray flecks: short bright dashes that read as open-pored hardwood.
  for (let i = 0; i < 90; i++) {
    const x = p() * 256;
    const y = p() * 256;
    const len = 3 + p() * 7;
    ctx.strokeStyle = p() > 0.4 ? `rgba(255,226,176,${0.06 + p() * 0.1})` : `rgba(30,13,5,${0.05 + p() * 0.08})`;
    ctx.lineWidth = 0.5 + p();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (p() - 0.5) * 0.8);
    ctx.stroke();
  }
  // Drying checks: fine dark splits along the grain.
  for (let i = 0; i < 8; i++) {
    const x = p() * 256;
    const y = p() * 256;
    const len = 14 + p() * 38;
    ctx.strokeStyle = `rgba(20,8,3,${0.12 + p() * 0.14})`;
    ctx.lineWidth = 0.5 + p() * 0.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len * 0.5, y + (p() - 0.5) * 2.4, x + len, y + (p() - 0.5) * 2.2);
    ctx.stroke();
  }
  // Soft satin sheen across the upper third.
  const sheen = ctx.createLinearGradient(0, 0, 180, 256);
  sheen.addColorStop(0, 'rgba(255,229,178,0.06)');
  sheen.addColorStop(0.45, 'rgba(255,229,178,0)');
  sheen.addColorStop(1, 'rgba(18,8,3,0.06)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 256, 256);
}

function woodTexture(base, grain, plank = 0) {
  const [c, ctx] = makeCanvas(256, 256);
  paintWoodTile(ctx, base, grain, plank);
  return texFromCanvas(c);
}

function wrappedTile(w, h, x, y, draw) {
  for (const ox of [-w, 0, w]) {
    for (const oy of [-h, 0, h]) {
      const px = x + ox;
      const py = y + oy;
      if (px < -28 || px > w + 28 || py < -28 || py > h + 28) continue;
      draw(px, py);
    }
  }
}

function corkTexture() {
  const [c, ctx] = makeCanvas(128, 128);
  const r = rng(77);
  ctx.fillStyle = '#cda05d';
  ctx.fillRect(0, 0, 128, 128);
  // Gentle warm wash keeps the stopper natural instead of flat beige.
  const warm = ctx.createLinearGradient(0, 0, 128, 128);
  warm.addColorStop(0, 'rgba(236,201,142,0.32)');
  warm.addColorStop(0.5, 'rgba(205,160,93,0)');
  warm.addColorStop(1, 'rgba(150,104,52,0.2)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, 128, 128);
  // Dense granulated cork meal: tiny flecks only, no smeared marble blobs.
  for (let i = 0; i < 3200; i++) {
    const x = r() * 128;
    const y = r() * 128;
    const s = 0.45 + r() * 0.9;
    const rot = r() * Math.PI;
    const style =
      r() > 0.5
        ? `rgba(122,80,36,${0.07 + r() * 0.13})`
        : `rgba(248,223,176,${0.06 + r() * 0.12})`;
    wrappedTile(128, 128, x, y, (px, py) => {
      ctx.fillStyle = style;
      ctx.beginPath();
      ctx.ellipse(px, py, s * 1.25, s, rot, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  // Cellular pores: fine oval cavities aligned with the stopper axis, each
  // with a pale cell wall on one flank so the surface reads porous, not blotchy.
  for (let i = 0; i < 1600; i++) {
    const x = r() * 128;
    const y = r() * 128;
    const srx = 0.35 + r() * 0.75;
    const sry = srx * (1.15 + r() * 1.1);
    const rot = (r() - 0.5) * 0.4;
    const cavity = `rgba(96,60,28,${0.16 + r() * 0.24})`;
    const rim = `rgba(250,228,186,${0.1 + r() * 0.14})`;
    wrappedTile(128, 128, x, y, (px, py) => {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.fillStyle = cavity;
      ctx.beginPath();
      ctx.ellipse(0, 0, srx, sry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rim;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, srx + 0.55, sry + 0.55, 0, Math.PI * 1.02, Math.PI * 2.02);
      ctx.stroke();
      ctx.restore();
    });
  }
  // Short vertical lenticel cracks run along the cork grain.
  for (let i = 0; i < 14; i++) {
    const x = r() * 128;
    const y = r() * 128;
    const len = 4 + r() * 8;
    const bow = (r() - 0.5) * 3;
    const dark = `rgba(88,54,24,${0.16 + r() * 0.14})`;
    const light = `rgba(246,220,174,${0.09 + r() * 0.1})`;
    wrappedTile(128, 128, x, y, (px, py) => {
      ctx.strokeStyle = dark;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(px - bow, py - len / 2);
      ctx.quadraticCurveTo(px + bow, py, px + bow, py + len / 2);
      ctx.stroke();
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(px - bow + 1, py - len / 2);
      ctx.quadraticCurveTo(px + bow + 1, py, px + bow + 1, py + len / 2);
      ctx.stroke();
    });
  }
  return texFromCanvas(c, { repeat: [2, 1] });
}

function barrelTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  const r = rng(312);
  ctx.fillStyle = '#79502b';
  ctx.fillRect(0, 0, 256, 256);
  // Circumferential UVs become full-height oak staves. Each stave carries its
  // own tone, bevel light/shadow and long vertical grain fibers.
  const staveWidth = 16;
  for (let i = 0; i < 16; i++) {
    const x = i * staveWidth;
    const tone = 96 + Math.floor(r() * 44);
    const warm = 46 + Math.floor(r() * 16);
    const stave = ctx.createLinearGradient(x, 0, x + staveWidth, 0);
    stave.addColorStop(0, `rgb(${tone - 46},${tone - warm - 8},${tone - warm - 28})`);
    stave.addColorStop(0.12, `rgb(${tone - 16},${tone - warm + 14},${tone - warm - 8})`);
    stave.addColorStop(0.28, `rgb(${tone + 10},${tone - warm + 42},${tone - warm + 18})`);
    stave.addColorStop(0.55, `rgb(${tone},${tone - warm + 32},${tone - warm + 8})`);
    stave.addColorStop(0.84, `rgb(${tone - 16},${tone - warm + 16},${tone - warm - 8})`);
    stave.addColorStop(1, `rgb(${tone - 48},${tone - warm - 8},${tone - warm - 30})`);
    ctx.fillStyle = stave;
    ctx.fillRect(x, 0, staveWidth, 256);
    for (let grain = 0; grain < 15; grain++) {
      const gx = x + 1.5 + r() * (staveWidth - 3);
      const dark = r() > 0.5;
      const amp = 0.4 + r() * 1.2;
      const freq = 0.015 + r() * 0.025;
      const phase = r() * Math.PI * 2;
      ctx.strokeStyle = dark
        ? `rgba(34,16,7,${0.12 + r() * 0.2})`
        : `rgba(255,214,152,${0.06 + r() * 0.14})`;
      ctx.lineWidth = 0.45 + r() * 0.85;
      ctx.beginPath();
      for (let y = 0; y <= 256; y += 16) {
        const xx = gx + Math.sin(y * freq + phase) * amp;
        if (y === 0) ctx.moveTo(xx, y);
        else ctx.lineTo(xx, y);
      }
      ctx.stroke();
    }
    // Fine oak pores and short medullary flecks aligned with the stave.
    for (let k = 0; k < 12; k++) {
      const fx = x + 2 + r() * (staveWidth - 4);
      const fy = r() * 256;
      const fl = 3 + r() * 9;
      ctx.strokeStyle =
        r() > 0.45 ? `rgba(30,14,6,${0.1 + r() * 0.14})` : `rgba(255,222,164,${0.07 + r() * 0.1})`;
      ctx.lineWidth = 0.45 + r() * 0.5;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + (r() - 0.5) * 0.7, fy + fl);
      ctx.stroke();
    }
  }
  // Narrow joints with a chamfer highlight on one flank and a shadow on the
  // other so stave separation comes from bevel shading, not a thick black line.
  for (let x = 0; x <= 256; x += staveWidth) {
    ctx.strokeStyle = 'rgba(30,14,7,0.58)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,224,170,0.24)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x + 2.2, 0);
    ctx.lineTo(x + 2.2, 256);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(20,9,4,0.24)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x - 2.2, 0);
    ctx.lineTo(x - 2.2, 256);
    ctx.stroke();
  }
  // Stylized-realism polish: long vertical fibers, knots and fine speckle.
  const p = rng(312 + 97);
  for (let i = 0; i < 16; i++) {
    const x = i * staveWidth;
    for (let k = 0; k < 8; k++) {
      const fx = x + 2 + p() * (staveWidth - 4);
      const fy = p() * 256;
      const fl = 10 + p() * 34;
      ctx.strokeStyle = p() > 0.45 ? `rgba(255,222,164,${0.05 + p() * 0.1})` : `rgba(28,13,6,${0.06 + p() * 0.13})`;
      ctx.lineWidth = 0.5 + p() * 0.7;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + (p() - 0.5) * 1.1, fy + fl);
      ctx.stroke();
    }
  }
  // A couple of oak knots break up the repetition between staves.
  for (const [kx, ky] of [[92, 70], [198, 176], [44, 214]]) {
    for (let k = 3; k > 0; k--) {
      ctx.strokeStyle = `rgba(32,15,7,${0.1 * k})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.ellipse(kx, ky, 3.2 * k, 4.2 * k, 0.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(28,12,5,0.36)';
    ctx.beginPath();
    ctx.ellipse(kx, ky, 3, 4, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 280; i++) {
    const x = p() * 256;
    const y = p() * 256;
    ctx.fillStyle = p() > 0.5 ? `rgba(255,214,152,${0.04 + p() * 0.07})` : `rgba(26,11,5,${0.05 + p() * 0.09})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.5 + p() * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  const shade = ctx.createLinearGradient(0, 0, 0, 256);
  shade.addColorStop(0, 'rgba(255,220,160,0.08)');
  shade.addColorStop(0.5, 'rgba(255,220,160,0)');
  shade.addColorStop(1, 'rgba(22,9,3,0.14)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 256, 256);
  return texFromCanvas(c, { repeat: [2, 1] });
}

function leafTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  const base = ctx.createLinearGradient(0, 0, 256, 0);
  base.addColorStop(0, '#dce8c3');
  base.addColorStop(0.5, '#f3f5d9');
  base.addColorStop(1, '#d6e3ba');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  // Fine midrib and branching veins are baked into the shared leaf material.
  ctx.strokeStyle = 'rgba(70,98,36,0.68)';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(128, 250);
  ctx.quadraticCurveTo(121, 130, 128, 6);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,250,208,0.7)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(130, 248);
  ctx.quadraticCurveTo(125, 130, 130, 10);
  ctx.stroke();
  for (let i = 1; i <= 8; i++) {
    const y = 232 - i * 25;
    const t = y / 256;
    const reach = 92 * Math.sin(Math.PI * t) ** 0.78;
    for (const side of [-1, 1]) {
      const midX = 128 + side * reach * 0.48;
      const endX = 128 + side * reach;
      const endY = y - 18;
      ctx.strokeStyle = 'rgba(74,102,38,0.48)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(128, y + 12);
      ctx.quadraticCurveTo(midX, y + 5, endX, endY);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,247,206,0.55)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(129, y + 12);
      ctx.lineTo(endX, endY - 1);
      ctx.stroke();
    }
  }
  // Stylized-realism polish: tertiary veinlets, blade cell texture and soft
  // chlorophyll mottling so the leaf surface reads waxy and alive.
  const p = rng(233 + 97);
  for (let i = 1; i <= 8; i++) {
    const y = 232 - i * 25;
    const t = y / 256;
    const reach = 92 * Math.sin(Math.PI * t) ** 0.78;
    for (const side of [-1, 1]) {
      const midX = 128 + side * reach * 0.48;
      const endX = 128 + side * reach;
      const endY = y - 18;
      for (let k = 1; k <= 3; k++) {
        const f = k / 4;
        const bx = 128 + (endX - 128) * f;
        const by = y + 12 + (endY - (y + 12)) * f + (midX - 128) * 0.12 * (1 - f);
        ctx.strokeStyle = `rgba(92,120,50,${0.24 + p() * 0.14})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + side * 5, by - 5, bx + side * (10 + p() * 12), by - 7 - p() * 8);
        ctx.stroke();
      }
    }
  }
  for (let i = 0; i < 26; i++) {
    const x = p() * 256;
    const y = p() * 256;
    const rad = 14 + p() * 34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, p() > 0.5 ? `rgba(212,232,150,${0.04 + p() * 0.06})` : `rgba(62,104,38,${0.04 + p() * 0.05})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 900; i++) {
    const x = p() * 256;
    const y = p() * 256;
    const s = 0.4 + p() * 1.3;
    const rot = p() * Math.PI;
    ctx.fillStyle = p() > 0.5 ? `rgba(255,255,222,${0.04 + p() * 0.08})` : `rgba(70,102,42,${0.04 + p() * 0.08})`;
    ctx.beginPath();
    ctx.ellipse(x, y, s * 1.3, s, rot, 0, Math.PI * 2);
    ctx.fill();
  }
  // Highlighted midrib edge catches the light.
  ctx.strokeStyle = 'rgba(255,250,214,0.34)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(127.2, 250);
  ctx.quadraticCurveTo(120.2, 130, 127.2, 6);
  ctx.stroke();
  // A faint waxy sheen sits between veins instead of bleaching the leaf color.
  const sheen = ctx.createLinearGradient(35, 40, 220, 210);
  sheen.addColorStop(0, 'rgba(255,255,234,0.2)');
  sheen.addColorStop(0.5, 'rgba(255,255,234,0)');
  sheen.addColorStop(1, 'rgba(49,75,27,0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 256, 256);
  return texFromCanvas(c);
}

// High-resolution natural fruit skin. The base stays near-white so the tinted
// material color reads vivid; blush, pores, lenticels and bright specular
// micro-dapple carry the realistic detail on top.
function fruitTexture() {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const r = rng(681);
  const skin = ctx.createRadialGradient(S * 0.32, S * 0.23, S * 0.05, S * 0.5, S * 0.5, S * 0.84);
  skin.addColorStop(0, '#fffdf2');
  skin.addColorStop(0.55, '#fbf3df');
  skin.addColorStop(0.86, '#f3e4c6');
  skin.addColorStop(1, '#e9d9b8');
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, S, S);
  // Sun-ripened blush gradient: broad warm amber and crimson mottling.
  const b = rng(681 + 29);
  for (let i = 0; i < 28; i++) {
    const x = b() * S;
    const y = b() * S;
    const rad = 44 + b() * 120;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const warm = b() > 0.4;
    g.addColorStop(0, warm ? `rgba(255,198,116,${0.07 + b() * 0.09})` : `rgba(206,84,70,${0.05 + b() * 0.08})`);
    g.addColorStop(0.55, warm ? `rgba(255,170,96,${0.02 + b() * 0.04})` : `rgba(188,62,62,${0.02 + b() * 0.04})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // Skin micro-cells: thousands of tiny lenticels and soft pigment flecks.
  for (let i = 0; i < 2400; i++) {
    const x = r() * S;
    const y = r() * S;
    const size = 0.8 + r() * 2.6;
    const rot = r() * Math.PI;
    ctx.fillStyle = r() > 0.52 ? `rgba(255,246,214,${0.05 + r() * 0.11})` : `rgba(146,96,44,${0.04 + r() * 0.09})`;
    ctx.beginPath();
    ctx.ellipse(x, y, size * 1.35, size * 0.7, rot, 0, Math.PI * 2);
    ctx.fill();
  }
  // Pores: a dark pit ringed by a raised bright lip so close-ups read pitted.
  for (let i = 0; i < 460; i++) {
    const x = r() * S;
    const y = r() * S;
    const s = 1.6 + r() * 3.4;
    const rot = r() * Math.PI;
    ctx.strokeStyle = `rgba(255,238,198,${0.16 + r() * 0.22})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(x, y, s * 1.5, s * 0.9, rot, Math.PI * 0.08, Math.PI * 0.92);
    ctx.stroke();
    ctx.fillStyle = `rgba(122,74,30,${0.09 + r() * 0.14})`;
    ctx.beginPath();
    ctx.ellipse(x, y, s, s * 0.58, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Bright specular micro-dapple: tiny wet glints catching the studio lights.
  const p = rng(681 + 97);
  for (let i = 0; i < 1700; i++) {
    const x = p() * S;
    const y = p() * S;
    const rad = 0.9 + p() * 2.4;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(255,255,246,${0.2 + p() * 0.34})`);
    g.addColorStop(0.5, `rgba(255,252,232,${0.06 + p() * 0.1})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // Hairline skin striations and waxy bloom streaks.
  for (let i = 0; i < 46; i++) {
    const x = p() * S;
    const y = p() * S;
    ctx.strokeStyle = `rgba(173,104,48,${0.03 + p() * 0.04})`;
    ctx.lineWidth = 1 + p() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 16, y + (p() - 0.5) * 16, x + 36, y + (p() - 0.5) * 20);
    ctx.stroke();
  }
  return texFromCanvas(c);
}

// Wet sliced fruit interior for cut faces: translucent radial segments/fibres,
// a glossy highlight ring near the skin rim, a darker core seed pocket with
// 2-4 dark teardrop seeds and glistening juice droplets on the cut surface.
function fruitFleshTexture() {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const cx = S / 2;
  const cy = S / 2;
  const R = S / 2;
  const r = rng(1427);
  const base = ctx.createRadialGradient(cx, cy, R * 0.04, cx, cy, R);
  base.addColorStop(0, 'rgba(255,252,236,0.98)');
  base.addColorStop(0.28, 'rgba(255,246,214,0.96)');
  base.addColorStop(0.6, 'rgba(255,236,186,0.94)');
  base.addColorStop(0.86, 'rgba(248,214,158,0.94)');
  base.addColorStop(1, 'rgba(226,178,116,0.96)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);
  // Translucent juicy radial segments with fine fibre lines.
  const segments = 11;
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2 + 0.12;
    const a1 = ((i + 1) / segments) * Math.PI * 2 - 0.08;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, a0, a1);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,238,0.12)' : 'rgba(255,214,140,0.1)';
    ctx.fill();
    for (let k = 0; k < 5; k++) {
      const a = a0 + (a1 - a0) * ((k + 0.5) / 5) + (r() - 0.5) * 0.05;
      const r0 = R * (0.14 + r() * 0.08);
      const r1 = R * (0.78 + r() * 0.18);
      ctx.strokeStyle = k % 2 ? `rgba(255,255,232,${0.1 + r() * 0.16})` : `rgba(206,144,78,${0.08 + r() * 0.12})`;
      ctx.lineWidth = 0.8 + r() * 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      const midA = a + (r() - 0.5) * 0.09;
      ctx.quadraticCurveTo(
        cx + Math.cos(midA) * (R * 0.5),
        cy + Math.sin(midA) * (R * 0.5),
        cx + Math.cos(a) * r1,
        cy + Math.sin(a) * r1,
      );
      ctx.stroke();
    }
  }
  // Pulpy juice cells: soft translucent blobs keep the cut from looking flat.
  for (let i = 0; i < 620; i++) {
    const a = r() * Math.PI * 2;
    const dist = Math.sqrt(r()) * R * 0.94;
    const x = cx + Math.cos(a) * dist;
    const y = cy + Math.sin(a) * dist;
    const s = 1.8 + r() * 5.4;
    const g = ctx.createRadialGradient(x, y, 0, x, y, s);
    g.addColorStop(0, r() > 0.5 ? `rgba(255,255,238,${0.1 + r() * 0.18})` : `rgba(226,166,94,${0.08 + r() * 0.14})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, s, 0, Math.PI * 2);
    ctx.fill();
  }
  // Darker core seed pocket.
  const coreR = R * 0.17;
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
  core.addColorStop(0, 'rgba(142,94,48,0.55)');
  core.addColorStop(0.6, 'rgba(184,132,72,0.34)');
  core.addColorStop(1, 'rgba(210,164,100,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
  ctx.fill();
  // 2-4 small dark teardrop seeds sitting in the seed pocket.
  const seedCount = 2 + Math.floor(r() * 3);
  for (let i = 0; i < seedCount; i++) {
    const a = (i / seedCount) * Math.PI * 2 + 0.5 + (r() - 0.5) * 0.4;
    const dist = coreR * (0.34 + r() * 0.34);
    const sx = cx + Math.cos(a) * dist;
    const sy = cy + Math.sin(a) * dist;
    const len = R * 0.075;
    const wid = len * 0.45;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.72);
    ctx.bezierCurveTo(wid * 0.95, -len * 0.1, wid, len * 0.55, 0, len * 0.72);
    ctx.bezierCurveTo(-wid, len * 0.55, -wid * 0.95, -len * 0.1, 0, -len * 0.72);
    ctx.closePath();
    const sg = ctx.createLinearGradient(0, -len * 0.72, 0, len * 0.72);
    sg.addColorStop(0, '#4a2c15');
    sg.addColorStop(0.55, '#2f1a0c');
    sg.addColorStop(1, '#1b0e06');
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,226,176,0.28)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,244,214,0.5)';
    ctx.beginPath();
    ctx.ellipse(-wid * 0.3, -len * 0.3, wid * 0.28, len * 0.16, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Glossy wet highlight ring where juice pools near the skin rim.
  const ring = ctx.createRadialGradient(cx, cy, R * 0.74, cx, cy, R * 0.97);
  ring.addColorStop(0, 'rgba(255,255,244,0)');
  ring.addColorStop(0.62, 'rgba(255,253,224,0.2)');
  ring.addColorStop(0.84, 'rgba(255,255,238,0.5)');
  ring.addColorStop(0.94, 'rgba(255,236,178,0.32)');
  ring.addColorStop(1, 'rgba(196,140,84,0)');
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  // Broad specular arc sweeping the upper-left of the wet cut.
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,250,0.55)';
  ctx.lineWidth = R * 0.05;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.84, Math.PI * 1.08, Math.PI * 1.42);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,238,0.28)';
  ctx.lineWidth = R * 0.028;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.7, Math.PI * 1.14, Math.PI * 1.34);
  ctx.stroke();
  ctx.restore();
  // Glistening juice droplets scattered over the cut surface.
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2;
    const dist = R * (0.26 + Math.sqrt(r()) * 0.66);
    const x = cx + Math.cos(a) * dist;
    const y = cy + Math.sin(a) * dist;
    const s = R * (0.016 + r() * 0.03);
    const drop = ctx.createRadialGradient(x - s * 0.35, y - s * 0.35, s * 0.05, x, y, s);
    drop.addColorStop(0, 'rgba(255,255,255,0.92)');
    drop.addColorStop(0.35, 'rgba(255,250,214,0.6)');
    drop.addColorStop(0.75, 'rgba(255,226,160,0.28)');
    drop.addColorStop(1, 'rgba(255,210,142,0)');
    ctx.fillStyle = drop;
    ctx.beginPath();
    ctx.ellipse(x, y, s * 1.15, s, a, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(x - s * 0.34, y - s * 0.34, Math.max(0.7, s * 0.2), 0, Math.PI * 2);
    ctx.fill();
  }
  return texFromCanvas(c);
}

function stoneTexture() {
  const [c, ctx] = makeCanvas(128, 128);
  const r = rng(813);
  const base = ctx.createLinearGradient(0, 0, 128, 128);
  base.addColorStop(0, '#c8c0b6');
  base.addColorStop(0.5, '#a59d93');
  base.addColorStop(1, '#d0c7ba');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 90; i++) {
    const x = r() * 128;
    const y = r() * 128;
    const radius = 3 + r() * 18;
    const shade = r() > 0.5 ? 'rgba(50,45,43,0.11)' : 'rgba(250,240,220,0.18)';
    const cloud = ctx.createRadialGradient(x, y, 0, x, y, radius);
    cloud.addColorStop(0, shade);
    cloud.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cloud;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 520; i++) {
    const x = r() * 128;
    const y = r() * 128;
    const radius = 0.35 + r() * 1.3;
    ctx.fillStyle = r() > 0.52 ? 'rgba(37,34,32,0.22)' : 'rgba(255,249,230,0.34)';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  // Stylized-realism polish: crystalline quartz/mica grains, mineral clouds and
  // rim-lit pores so the granite reads pitted rather than airbrushed.
  const p = rng(813 + 97);
  for (let i = 0; i < 16; i++) {
    const x = p() * 128;
    const y = p() * 128;
    const rad = 12 + p() * 32;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, p() > 0.5 ? `rgba(255,246,224,${0.08 + p() * 0.08})` : `rgba(52,46,42,${0.07 + p() * 0.08})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 520; i++) {
    const x = p() * 128;
    const y = p() * 128;
    const s = 0.4 + p() * 1.2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p() * Math.PI);
    ctx.fillStyle = p() > 0.52 ? `rgba(255,250,236,${0.16 + p() * 0.3})` : `rgba(34,30,28,${0.16 + p() * 0.28})`;
    ctx.fillRect(-s, -s * 0.6, s * 2, s * 1.2);
    ctx.restore();
  }
  for (let i = 0; i < 70; i++) {
    const x = p() * 128;
    const y = p() * 128;
    const rad = 0.8 + p() * 2.4;
    ctx.fillStyle = `rgba(36,32,30,${0.16 + p() * 0.22})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255,248,230,${0.18 + p() * 0.22})`;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.arc(x, y, rad + 0.6, Math.PI * 0.1, Math.PI * 0.9);
    ctx.stroke();
  }
  // Faint fracture lines for natural stone character.
  for (let f = 0; f < 2; f++) {
    ctx.strokeStyle = 'rgba(40,36,34,0.22)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    let x = p() * 128;
    let y = p() * 128;
    ctx.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += (p() - 0.5) * 34;
      y += (p() - 0.5) * 34;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return texFromCanvas(c);
}

function labelTexture({ title, subtitle, year, accent = '#b3123f', bg = '#f4e8d2', kind = 'tinto' }) {
  const [c, ctx] = makeCanvas(256, 256);
  // Warm parchment base with a soft center glow and darker deckled edges.
  const paper = ctx.createRadialGradient(128, 108, 20, 128, 128, 190);
  paper.addColorStop(0, '#fbf2e0');
  paper.addColorStop(0.66, bg);
  paper.addColorStop(1, '#d8c19b');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, 91, 170, 0.11);
  // Paper fibres and a soft deckle shadow give the stock a printed, tactile feel.
  const grain = rng(91 + 97);
  for (let i = 0; i < 220; i++) {
    const x = grain() * 256;
    const y = grain() * 256;
    const len = 4 + grain() * 16;
    ctx.strokeStyle = grain() > 0.5 ? `rgba(255,250,236,${0.06 + grain() * 0.1})` : `rgba(150,116,72,${0.04 + grain() * 0.08})`;
    ctx.lineWidth = 0.5 + grain() * 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (grain() - 0.5) * 2.4);
    ctx.stroke();
  }
  const deckle = ctx.createRadialGradient(128, 128, 96, 128, 128, 178);
  deckle.addColorStop(0, 'rgba(112,66,26,0)');
  deckle.addColorStop(0.82, 'rgba(112,66,26,0)');
  deckle.addColorStop(1, 'rgba(88,48,18,0.16)');
  ctx.fillStyle = deckle;
  ctx.fillRect(0, 0, 256, 256);
  // Fine guilloche arcs behind the typography (very low contrast so text stays crisp).
  ctx.save();
  ctx.globalAlpha = 0.09;
  ctx.strokeStyle = '#a9773a';
  ctx.lineWidth = 0.8;
  for (let ring = 0; ring < 4; ring++) {
    ctx.beginPath();
    ctx.arc(128, 214, 34 + ring * 14, Math.PI * 1.06, Math.PI * 1.94);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(128, 124, 62 + ring * 12, Math.PI * 0.06, Math.PI * 0.94);
    ctx.stroke();
  }
  ctx.restore();
  // Dense paper tooth masks the 8-bit gradient dithering that otherwise reads
  // as a faint diagonal moire on large label cards.
  const tooth = rng(91 + 211);
  for (let i = 0; i < 4200; i++) {
    const x = tooth() * 256;
    const y = tooth() * 256;
    const s = 0.6 + tooth() * 1.6;
    const style =
      tooth() > 0.5
        ? `rgba(255,251,240,${0.05 + tooth() * 0.08})`
        : `rgba(126,92,52,${0.04 + tooth() * 0.07})`;
    ctx.fillStyle = style;
    ctx.beginPath();
    ctx.ellipse(x, y, s, s * (0.6 + tooth() * 0.7), tooth() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // borders: vivid magenta outer, rich amber-gold inner double line
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 240, 240);
  // Embossed shadow under the outer border so the frame sits above the paper.
  ctx.strokeStyle = 'rgba(74,32,12,0.22)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(5, 5, 246, 246);
  // Gold foil inner border: metallic gradient for the main line plus a stitched
  // hairline that reads like stamped foil on rag paper.
  const foil = ctx.createLinearGradient(17, 17, 239, 239);
  foil.addColorStop(0, '#f6d68e');
  foil.addColorStop(0.32, '#d9a63f');
  foil.addColorStop(0.62, '#f1cd7c');
  foil.addColorStop(1, '#b9822a');
  ctx.strokeStyle = 'rgba(110,72,18,0.32)';
  ctx.lineWidth = 3.6;
  ctx.strokeRect(18.6, 18.6, 219, 219);
  ctx.strokeStyle = foil;
  ctx.lineWidth = 2.4;
  ctx.strokeRect(17.5, 17.5, 221, 221);
  ctx.strokeStyle = 'rgba(224,169,63,0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(23.5, 23.5, 209, 209);
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = 'rgba(224,169,63,0.72)';
  ctx.lineWidth = 1;
  ctx.strokeRect(28.5, 28.5, 199, 199);
  ctx.restore();
  // Foil glints along the lit top-left corner of the frame.
  ctx.strokeStyle = 'rgba(255,246,214,0.6)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(20, 120);
  ctx.lineTo(20, 21);
  ctx.lineTo(118, 21);
  ctx.stroke();
  // gold corner diamonds with emboss shadow
  for (const [x, y] of [[17, 17], [239, 17], [17, 239], [239, 239]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = 'rgba(96,58,14,0.32)';
    ctx.fillRect(-2.4, -2.2, 6.8, 6.8);
    ctx.fillStyle = '#e0a93f';
    ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
    ctx.fillStyle = 'rgba(255,244,205,0.55)';
    ctx.fillRect(-3.4, -3.4, 6.8, 2.2);
    ctx.restore();
  }
  // Keep the full brand name inside the bottle's front-facing UV span.
  ctx.fillStyle = '#a8133c';
  ctx.textAlign = 'center';
  ctx.font = 'italic bold 22px Georgia, "Times New Roman", serif';
  ctx.fillText('Vino a', 128, 36, 132);
  ctx.fillText('Rodríguez', 128, 59, 132);
  // Seal: deep magenta medallion with gold ring and cream monogram.
  ctx.fillStyle = '#8f1036';
  ctx.beginPath();
  ctx.arc(128, 84, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e0a93f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(128, 84, 12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,226,170,0.55)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(128, 84, 10.4, Math.PI * 1.1, Math.PI * 1.75);
  ctx.stroke();
  ctx.fillStyle = '#f7ecd6';
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText('VR', 128, 89);
  // Title stays in the front-facing panel instead of wrapping out of view.
  ctx.fillStyle = '#2f0713';
  const words = String(title).split(' ');
  let lines = [String(title)];
  if (title.length > 11 && words.length > 1) {
    const mid = Math.ceil(words.length / 2);
    lines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }
  const size = lines.length > 1 ? 24 : 26;
  const titleY = lines.length > 1 ? 124 : 134;
  ctx.font = `bold ${size}px Georgia, "Times New Roman", serif`;
  ctx.shadowColor = 'rgba(47,7,19,0.28)';
  ctx.shadowBlur = 2.5;
  ctx.shadowOffsetY = 1.2;
  lines.forEach((ln, i) => ctx.fillText(ln, 128, titleY + i * (size + 2), 140));
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  // Split the subtitle at its existing divider so bottle text stays legible.
  const [detail, identity = ''] = String(subtitle).split(' · ');
  const subtitleY = lines.length > 1 ? 176 : 174;
  ctx.font = 'italic 13px Georgia, "Times New Roman", serif';
  ctx.fillStyle = '#5c1626';
  ctx.fillText(`${detail} ·`, 128, subtitleY, 136);
  ctx.fillText(identity, 128, subtitleY + 15, 136);
  ctx.strokeStyle = 'rgba(224,169,63,0.75)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(44, 202);
  ctx.lineTo(104, 202);
  ctx.moveTo(152, 202);
  ctx.lineTo(212, 202);
  ctx.stroke();
  ctx.font = 'bold 16px Georgia, "Times New Roman", serif';
  ctx.fillStyle = accent;
  ctx.fillText(year, 128, 220, 136);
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
  // Glossy lamp sheen across the label plus a faint shadow under the border.
  const lamp = ctx.createLinearGradient(18, 18, 200, 168);
  lamp.addColorStop(0, 'rgba(255,252,238,0.14)');
  lamp.addColorStop(0.4, 'rgba(255,252,238,0)');
  lamp.addColorStop(1, 'rgba(58,24,10,0.06)');
  ctx.fillStyle = lamp;
  ctx.fillRect(8, 8, 240, 240);
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

function cardBackTexture() {
  const [c, ctx] = makeCanvas(512, 512);
  const g = ctx.createRadialGradient(256, 200, 28, 256, 256, 380);
  g.addColorStop(0, '#c81a4c');
  g.addColorStop(0.45, '#a8133c');
  g.addColorStop(0.82, '#690d24');
  g.addColorStop(1, '#3d0918');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  // Ornaments are laid out in the original 256-space and scaled 2x for crisp
  // half-pixel hairlines on the 512 canvas; strokes are thinned for sharpness.
  ctx.save();
  ctx.scale(2, 2);
  // gold double border + cream inner line
  ctx.strokeStyle = '#e0a93f';
  ctx.lineWidth = 3;
  roundRect(ctx, 11, 11, 234, 234, 22);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,208,0.32)';
  ctx.lineWidth = 0.7;
  roundRect(ctx, 12.9, 12.9, 230.2, 230.2, 20.8);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(244,233,212,0.7)';
  ctx.lineWidth = 0.9;
  roundRect(ctx, 21, 21, 214, 214, 16);
  ctx.stroke();
  // dot lattice (festival flyer feel)
  ctx.fillStyle = 'rgba(224,169,63,0.24)';
  for (let y = 36; y < 226; y += 19) {
    for (let x = 36 + ((y / 19) % 2) * 9.5; x < 226; x += 19) {
      ctx.beginPath();
      ctx.arc(x, y, 0.95, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // cream medallion with VR monogram
  ctx.fillStyle = '#f4e9d4';
  ctx.beginPath();
  ctx.arc(128, 116, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e0a93f';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(128, 116, 58, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(179,18,63,0.35)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.arc(128, 116, 60.8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = 'bold 62px Georgia, "Times New Roman", serif';
  ctx.fillStyle = '#a8133c';
  ctx.fillText('V', 106, 134);
  ctx.fillStyle = '#e0a93f';
  ctx.fillText('R', 152, 138);
  // swoosh over the monogram
  ctx.strokeStyle = '#a8133c';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(98, 128);
  ctx.quadraticCurveTo(128, 62, 168, 76);
  ctx.stroke();
  // brand name
  ctx.fillStyle = '#f4e9d4';
  ctx.font = 'bold 18px Georgia, "Times New Roman", serif';
  ctx.fillText('VINO A RODRÍGUEZ', 128, 197, 214);
  ctx.fillStyle = '#e0a93f';
  ctx.font = 'italic 14px Georgia, "Times New Roman", serif';
  ctx.fillText('La Feria de la Cultura del Vino', 128, 219, 214);
  ctx.restore();
  // Very subtle sheen across the upper-left corner (no heavy gloss strip).
  const gloss = ctx.createLinearGradient(0, 32, 380, 280);
  gloss.addColorStop(0, 'rgba(255,238,214,0.05)');
  gloss.addColorStop(1, 'rgba(255,238,214,0)');
  ctx.save();
  ctx.scale(2, 2);
  roundRect(ctx, 11, 11, 234, 234, 22);
  ctx.restore();
  ctx.clip();
  ctx.fillStyle = gloss;
  ctx.fillRect(0, 0, 512, 280);
  ctx.restore();
  return texFromCanvas(c);
}

function cardFaceTexture() {
  const [c, ctx] = makeCanvas(512, 512);
  const paper = ctx.createRadialGradient(256, 200, 32, 256, 256, 380);
  paper.addColorStop(0, '#f8f0df');
  paper.addColorStop(0.62, '#f0e3ca');
  paper.addColorStop(1, '#dfc9a1');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 512, 512);
  // Finer paper speckle at 512 resolution.
  const sp = rng(17);
  for (let i = 0; i < 640; i++) {
    const x = sp() * 512;
    const y = sp() * 512;
    const s = 0.35 + sp() * 0.6;
    ctx.fillStyle = sp() > 0.5 ? `rgba(144,20,59,${0.05 + sp() * 0.07})` : `rgba(201,164,92,${0.05 + sp() * 0.07})`;
    ctx.beginPath();
    ctx.arc(x, y, s, 0, Math.PI * 2);
    ctx.fill();
  }
  // Soft gold edge wash only — the bright centre bloom is removed.
  const g = ctx.createRadialGradient(256, 208, 20, 256, 256, 368);
  g.addColorStop(0, 'rgba(255,252,242,0.18)');
  g.addColorStop(0.7, 'rgba(244,232,210,0)');
  g.addColorStop(1, 'rgba(224,169,63,0.26)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  ctx.save();
  ctx.scale(2, 2);
  ctx.strokeStyle = '#e0a93f';
  ctx.lineWidth = 3.2;
  roundRect(ctx, 10, 10, 236, 236, 22);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,208,0.35)';
  ctx.lineWidth = 0.7;
  roundRect(ctx, 11.8, 11.8, 232.4, 232.4, 20.8);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(179,18,63,0.65)';
  ctx.lineWidth = 1.1;
  roundRect(ctx, 22, 22, 212, 212, 14);
  ctx.stroke();
  // corner diamonds
  ctx.fillStyle = '#a8133c';
  for (const [x, y] of [[36, 36], [220, 36], [36, 220], [220, 220]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-4.6, -4.6, 9.2, 9.2);
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(179,18,63,0.18)';
  ctx.lineWidth = 0.9;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(128, 252, 30 + i * 20, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
  }
  ctx.restore();
  return texFromCanvas(c);
}

function vineyardTexture() {
  const [c, ctx] = makeCanvas(512, 768);
  // festival night sky: deep borgona -> brand magenta -> warm sand horizon
  const sky = ctx.createLinearGradient(0, 0, 0, 768);
  sky.addColorStop(0, '#10040c');
  sky.addColorStop(0.26, '#3d0918');
  sky.addColorStop(0.5, '#b3123f');
  sky.addColorStop(0.66, '#e0612f');
  sky.addColorStop(0.76, '#f2b25c');
  sky.addColorStop(0.84, '#f7d68e');
  sky.addColorStop(1, '#1c060e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 768);
  // stars
  const r = rng(5);
  for (let i = 0; i < 150; i++) {
    const x = r() * 512;
    const y = r() * 290;
    ctx.fillStyle = `rgba(250,240,220,${0.15 + r() * 0.65})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.6 + r() * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // warm sunset glow
  const sun = ctx.createRadialGradient(256, 590, 10, 256, 590, 240);
  sun.addColorStop(0, 'rgba(255,246,210,1)');
  sun.addColorStop(0.22, 'rgba(255,196,104,0.75)');
  sun.addColorStop(0.55, 'rgba(232,120,60,0.36)');
  sun.addColorStop(1, 'rgba(214,140,80,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 300, 512, 468);
  ctx.fillStyle = '#fff0c4';
  ctx.beginPath();
  ctx.arc(256, 592, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,236,0.9)';
  ctx.beginPath();
  ctx.arc(256, 592, 22, 0, Math.PI * 2);
  ctx.fill();
  // far ridge + near hills (two depths so the horizon reads as landscape)
  ctx.fillStyle = '#4a0d22';
  ctx.beginPath();
  ctx.moveTo(0, 604);
  ctx.lineTo(60, 566);
  ctx.lineTo(132, 596);
  ctx.lineTo(214, 548);
  ctx.lineTo(300, 594);
  ctx.lineTo(372, 560);
  ctx.lineTo(452, 596);
  ctx.lineTo(512, 574);
  ctx.lineTo(512, 768);
  ctx.lineTo(0, 768);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2a0816';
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
  // vineyard rows: saturated vine green with warm rim light on the crests
  ctx.fillStyle = '#1e0812';
  ctx.fillRect(0, 630, 512, 138);
  for (let row = 0; row < 14; row++) {
    const t = row / 13;
    const y = 640 + Math.pow(t, 1.6) * 128;
    const spread = 40 + t * 340;
    const thick = 2 + t * 12;
    ctx.strokeStyle = `rgba(30,12,10,${0.35 + t * 0.3})`;
    ctx.lineWidth = thick + 2;
    ctx.beginPath();
    ctx.moveTo(256 - spread, y + t * 6 + 2.5);
    ctx.quadraticCurveTo(256, y - 4 - t * 8 + 2.5, 256 + spread, y + t * 6 + 2.5);
    ctx.stroke();
    ctx.strokeStyle = `rgba(74,138,46,${0.32 + t * 0.55})`;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(256 - spread, y + t * 6);
    ctx.quadraticCurveTo(256, y - 4 - t * 8, 256 + spread, y + t * 6);
    ctx.stroke();
    ctx.strokeStyle = `rgba(190,214,110,${0.12 + t * 0.2})`;
    ctx.lineWidth = Math.max(1, thick * 0.34);
    ctx.beginPath();
    ctx.moveTo(256 - spread * 0.9, y + t * 6 - thick * 0.28);
    ctx.quadraticCurveTo(256, y - 4 - t * 8 - thick * 0.28, 256 + spread * 0.9, y + t * 6 - thick * 0.28);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(16,6,12,0.45)';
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
    paintGarland(ctx, y0, sag, xa, xb, seed, { bulbs: 25, scale: 1.15, cableWidth: 1.4 });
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
    g2.addColorStop(0, 'rgba(255,206,120,0.32)');
    g2.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // Stylized-realism polish: wind-drawn sunset clouds, horizon haze, sun glints
  // on the row crests and planted vine crowns along the slopes.
  const p = rng(5 + 97);
  for (let i = 0; i < 14; i++) {
    const x = p() * 512;
    const y = 120 + p() * 360;
    const rx = 60 + p() * 150;
    const warm = p() > 0.5;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
    g.addColorStop(0, warm ? `rgba(255,186,120,${0.07 + p() * 0.08})` : `rgba(179,18,63,${0.06 + p() * 0.07})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.28 + p() * 0.16);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Warm horizon haze band behind the ridges.
  const haze = ctx.createLinearGradient(0, 470, 0, 640);
  haze.addColorStop(0, 'rgba(255,196,128,0)');
  haze.addColorStop(0.52, 'rgba(255,200,140,0.16)');
  haze.addColorStop(1, 'rgba(255,170,110,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 470, 512, 170);
  // Vine crowns, posts and crest glints along the rows.
  for (let row = 0; row < 14; row++) {
    const t = row / 13;
    const y = 640 + Math.pow(t, 1.6) * 128;
    const spread = 40 + t * 340;
    const thick = 2 + t * 12;
    for (let i = 0; i < 14; i++) {
      const px = 256 + (p() * 2 - 1) * spread;
      const crownSize = 1.1 + t * 2.6;
      ctx.fillStyle = p() > 0.5 ? `rgba(126,196,84,${0.2 + p() * 0.2})` : `rgba(34,90,40,${0.24 + p() * 0.22})`;
      ctx.beginPath();
      ctx.ellipse(px, y + t * 6 + (p() - 0.5) * 5, crownSize * 1.7, crownSize, 0, 0, Math.PI * 2);
      ctx.fill();
      if (i % 5 === 0) {
        ctx.fillStyle = `rgba(255,214,140,${0.14 + t * 0.2})`;
        ctx.fillRect(px - 0.8, y - thick * 0.5 - 4, 1.6, 6 + t * 6);
      }
    }
    ctx.strokeStyle = `rgba(255,236,178,${0.06 + t * 0.1})`;
    ctx.lineWidth = Math.max(0.8, thick * 0.2);
    ctx.beginPath();
    ctx.moveTo(256 - spread * 0.94, y + t * 6 - thick * 0.36);
    ctx.quadraticCurveTo(256, y - 4 - t * 8 - thick * 0.36, 256 + spread * 0.94, y + t * 6 - thick * 0.36);
    ctx.stroke();
  }
  // A few birds heading home across the sunset.
  ctx.strokeStyle = 'rgba(30,10,18,0.5)';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 7; i++) {
    const bx = 90 + p() * 330;
    const by = 180 + p() * 180;
    const s = 3 + p() * 3;
    ctx.beginPath();
    ctx.moveTo(bx - s, by);
    ctx.quadraticCurveTo(bx - s * 0.4, by - s * 0.7, bx, by);
    ctx.quadraticCurveTo(bx + s * 0.4, by - s * 0.7, bx + s, by);
    ctx.stroke();
  }
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

/** Night fair mural: stands, tents, crowds and string lights. */
function feriaTexture() {
  const [c, ctx] = makeCanvas(512, 512);
  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#13050d');
  sky.addColorStop(0.4, '#3d0918');
  sky.addColorStop(0.68, '#a8133c');
  sky.addColorStop(0.86, '#e0612f');
  sky.addColorStop(1, '#1e0710');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 512);
  const r = rng(404);
  for (let i = 0; i < 100; i++) {
    ctx.fillStyle = `rgba(250,240,220,${0.12 + r() * 0.55})`;
    ctx.beginPath();
    ctx.arc(r() * 512, r() * 200, 0.6 + r() * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // string lights
  for (const [y0, sag, xa, xb, seed] of [[70, 46, -20, 532, 4], [130, 40, 20, 492, 9], [186, 34, 40, 470, 14]]) {
    paintGarland(ctx, y0, sag, xa, xb, seed, { bulbs: 28, scale: 0.9, cableWidth: 1.2 });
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
    g2.addColorStop(0, 'rgba(255,232,172,1)');
    g2.addColorStop(0.5, 'rgba(255,196,112,0.72)');
    g2.addColorStop(1, 'rgba(255,170,96,0.35)');
    ctx.fillStyle = g2;
    ctx.fillRect(x + 14, 512 - h + 18, w - 28, h - 40);
    // counter shadow
    ctx.fillStyle = 'rgba(30,8,16,0.5)';
    ctx.fillRect(x + 14, 512 - 30, w - 28, 30);
    // bottles silhouette on the counter
    ctx.fillStyle = 'rgba(38,10,18,0.9)';
    for (let i = 0; i < Math.floor(w / 26); i++) {
      ctx.fillRect(x + 22 + i * 24, 512 - 46, 7, 16);
      ctx.fillRect(x + 24 + i * 24, 512 - 52, 3, 7);
    }
  };
  tent(20, 120, 150, '#b3123f', '#e0a93f');
  tent(180, 140, 180, '#690d24', '#f4e9d4');
  tent(360, 130, 160, '#a8133c', '#e0a93f');
  // crowd silhouettes
  ctx.fillStyle = 'rgba(14,4,9,0.92)';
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

// ---------------------------------------------------------------------------
// Menu backdrop suite (T7): twilight festival sky, harvest moon, rays, rolling
// lit vineyard hills, feria panorama and the arch banner. All high-resolution
// canvases so 4K totems stay crisp; drawn with vivid brand hues and clean
// silhouette separation between depth planes.
// ---------------------------------------------------------------------------

function menuSkyTexture() {
  const W = 768;
  const H = 1536;
  const [c, ctx] = makeCanvas(W, H);
  // Indigo zenith → violet → brand magenta → ember orange → warm gold horizon
  // → deep bordeaux ground haze. Stops sit in the upper 2/3 so the horizon
  // band lands just above the hills in the menu composition.
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0.0, '#050216');
  sky.addColorStop(0.14, '#0c052b');
  sky.addColorStop(0.26, '#1c0d47');
  sky.addColorStop(0.36, '#3a1152');
  sky.addColorStop(0.44, '#64104b');
  sky.addColorStop(0.5, '#99143f');
  sky.addColorStop(0.55, '#c91d43');
  sky.addColorStop(0.59, '#ec5632');
  sky.addColorStop(0.625, '#ff9f3d');
  sky.addColorStop(0.655, '#ffd27a');
  sky.addColorStop(0.69, '#e0623a');
  sky.addColorStop(0.74, '#7a1c3c');
  sky.addColorStop(0.82, '#331029');
  sky.addColorStop(1.0, '#15061a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  const r = rng(707);
  // Soft high cloud / aurora bands tinted magenta, violet and gold.
  for (let i = 0; i < 16; i++) {
    const y = H * (0.24 + r() * 0.36);
    const x = W * r();
    const rx = W * (0.34 + r() * 0.56);
    const ry = H * (0.014 + r() * 0.034);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    const tone = r() > 0.58 ? '255,176,96' : r() > 0.3 ? '219,52,112' : '126,82,214';
    g.addColorStop(0, `rgba(${tone},${0.07 + r() * 0.1})`);
    g.addColorStop(0.55, `rgba(${tone},${0.03 + r() * 0.05})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Broken lower cloud banks catch sunset color without flattening the saturated sky.
  for (let i = 0; i < 24; i++) {
    const x = W * (r() * 1.12 - 0.06);
    const y = H * (0.43 + r() * 0.24);
    const rx = W * (0.055 + r() * 0.13);
    const ry = H * (0.009 + r() * 0.021);
    const warm = r() > 0.48;
    const tone = warm ? '255,183,116' : '120,74,148';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((r() - 0.5) * 0.12);
    ctx.scale(1, ry / rx);
    const cloud = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
    cloud.addColorStop(0, `rgba(${tone},${warm ? 0.12 : 0.1})`);
    cloud.addColorStop(0.56, `rgba(${tone},${warm ? 0.055 : 0.045})`);
    cloud.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = cloud;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Diagonal milky-way dust band across the upper sky.
  ctx.save();
  ctx.translate(W * 0.46, H * 0.2);
  ctx.rotate(-0.42);
  const band = ctx.createLinearGradient(0, -H * 0.09, 0, H * 0.09);
  band.addColorStop(0, 'rgba(120,90,220,0)');
  band.addColorStop(0.45, 'rgba(170,130,240,0.11)');
  band.addColorStop(0.55, 'rgba(255,190,170,0.08)');
  band.addColorStop(1, 'rgba(120,90,220,0)');
  ctx.fillStyle = band;
  ctx.fillRect(-W * 0.62, -H * 0.09, W * 1.24, H * 0.18);
  for (let i = 0; i < 240; i++) {
    const bx = (r() - 0.5) * W * 1.15;
    const by = (r() - 0.5) * H * 0.15;
    ctx.fillStyle = `rgba(255,244,225,${0.12 + r() * 0.55})`;
    ctx.beginPath();
    ctx.arc(bx, by, 0.4 + r() * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Warm horizon haze bloom above the hills.
  const haze = ctx.createRadialGradient(W * 0.5, H * 0.655, 10, W * 0.5, H * 0.655, W * 0.78);
  haze.addColorStop(0, 'rgba(255,210,130,0.34)');
  haze.addColorStop(0.45, 'rgba(255,150,80,0.16)');
  haze.addColorStop(1, 'rgba(255,120,80,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, H * 0.4, W, H * 0.4);
  // Side magenta wash for depth.
  const sideL = ctx.createLinearGradient(0, 0, W * 0.42, 0);
  sideL.addColorStop(0, 'rgba(90,18,92,0.28)');
  sideL.addColorStop(1, 'rgba(90,18,92,0)');
  ctx.fillStyle = sideL;
  ctx.fillRect(0, 0, W * 0.42, H);
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

function menuMoonTexture() {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);
  const halo = ctx.createRadialGradient(256, 256, 96, 256, 256, 252);
  halo.addColorStop(0, 'rgba(255,214,140,0.48)');
  halo.addColorStop(0.42, 'rgba(255,170,90,0.16)');
  halo.addColorStop(1, 'rgba(255,150,80,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 512, 512);
  const disc = ctx.createRadialGradient(206, 194, 10, 256, 256, 156);
  disc.addColorStop(0, '#fffdf2');
  disc.addColorStop(0.35, '#ffedb8');
  disc.addColorStop(0.7, '#ffd27e');
  disc.addColorStop(0.94, '#f7a94a');
  disc.addColorStop(1, '#e88835');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(256, 256, 152, 0, Math.PI * 2);
  ctx.fill();
  const r = rng(31);
  ctx.save();
  ctx.beginPath();
  ctx.arc(256, 256, 150, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 30; i++) {
    const a = r() * Math.PI * 2;
    const rad = 18 + r() * 118;
    const x = 256 + Math.cos(a) * rad;
    const y = 256 + Math.sin(a) * rad;
    const rr = 6 + r() * 25;
    const g = ctx.createRadialGradient(x - rr * 0.3, y - rr * 0.3, rr * 0.1, x, y, rr);
    g.addColorStop(0, 'rgba(206,126,52,0.34)');
    g.addColorStop(0.7, 'rgba(224,150,70,0.15)');
    g.addColorStop(1, 'rgba(224,150,70,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fill();
  }
  const rim = ctx.createLinearGradient(140, 140, 380, 380);
  rim.addColorStop(0, 'rgba(255,255,240,0.55)');
  rim.addColorStop(0.4, 'rgba(255,240,200,0)');
  ctx.strokeStyle = rim;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(256, 256, 146, Math.PI * 1.02, Math.PI * 1.72);
  ctx.stroke();
  ctx.restore();
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

function menuRayTexture() {
  const [c, ctx] = makeCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);
  const g = ctx.createRadialGradient(128, 10, 6, 128, 10, 430);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.34)');
  g.addColorStop(0.58, 'rgba(255,255,255,0.08)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 512);
  // Feather all four edges so the additive quad never shows a hard edge.
  ctx.globalCompositeOperation = 'destination-in';
  const edgeX = ctx.createLinearGradient(0, 0, 256, 0);
  edgeX.addColorStop(0, 'rgba(0,0,0,0)');
  edgeX.addColorStop(0.32, 'rgba(0,0,0,0.9)');
  edgeX.addColorStop(0.68, 'rgba(0,0,0,0.9)');
  edgeX.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = edgeX;
  ctx.fillRect(0, 0, 256, 512);
  const fade = ctx.createLinearGradient(0, 0, 0, 512);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(0.18, 'rgba(0,0,0,1)');
  fade.addColorStop(0.62, 'rgba(0,0,0,0.45)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 256, 512);
  ctx.globalCompositeOperation = 'source-over';
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

function menuRidgeY(x, W, base, amp, seed) {
  const t = x / W;
  return (
    base +
    Math.sin(t * Math.PI * 2 * 1.6 + seed) * amp * 0.55 +
    Math.sin(t * Math.PI * 2 * 3.7 + seed * 1.7) * amp * 0.28 +
    Math.sin(t * Math.PI * 2 * 7.1 + seed * 0.6) * amp * 0.12
  );
}

function menuHillsFarTexture() {
  const W = 2048;
  const H = 512;
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  const drawRidge = (base, amp, seed, topColor, midColor, bottomColor, rimGlow) => {
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) {
      const y = menuRidgeY(x, W, base, amp, seed);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, base - amp, 0, H);
    g.addColorStop(0, topColor);
    g.addColorStop(0.5, midColor);
    g.addColorStop(1, bottomColor);
    ctx.fillStyle = g;
    ctx.fill();
    // Rim light along the crest: magenta sunset bloom + thin warm edge.
    ctx.beginPath();
    for (let x = 0; x <= W; x += 16) {
      const y = menuRidgeY(x, W, base, amp, seed);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(226,64,120,${rimGlow})`;
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,196,120,0.72)';
    ctx.lineWidth = 3;
    ctx.stroke();
    return (x) => menuRidgeY(x, W, base, amp, seed);
  };
  // Three receding ridge planes: violet distance, hazy plum mid-ground, then a dark near ridge.
  drawRidge(82, 30, 4.7, '#68416d', '#43254e', '#26132f', 0.14);
  drawRidge(128, 46, 0.8, '#57225e', '#371545', '#1d0b28', 0.22);
  const nearRidge = drawRidge(224, 54, 2.6, '#331039', '#1f0a24', '#120512', 0.38);
  // Tiny warm fair lights dotted along the near ridge (distant village).
  const r = rng(88);
  for (let i = 0; i < 64; i++) {
    const x = r() * W;
    const y = nearRidge(x) + 10 + r() * 52;
    const rad = 6 + r() * 9;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const warm = r() > 0.35 ? '255,210,130' : '255,130,170';
    g.addColorStop(0, `rgba(${warm},${0.55 + r() * 0.3})`);
    g.addColorStop(1, `rgba(${warm},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // Ground mist between ridges.
  const mist = ctx.createLinearGradient(0, 210, 0, 360);
  mist.addColorStop(0, 'rgba(255,150,100,0)');
  mist.addColorStop(0.5, 'rgba(255,150,110,0.1)');
  mist.addColorStop(1, 'rgba(120,40,120,0)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, 210, W, 150);
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

function menuHillsNearTexture() {
  const W = 2048;
  const H = 512;
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  const base = 92;
  const amp = 46;
  const seed = 4.2;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 16) ctx.lineTo(x, menuRidgeY(x, W, base, amp, seed));
  ctx.lineTo(W, H);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, base - amp, 0, H);
  g.addColorStop(0, '#2f1234');
  g.addColorStop(0.22, '#211325');
  g.addColorStop(0.55, '#182018');
  g.addColorStop(1, '#0f0c12');
  ctx.fillStyle = g;
  ctx.fill();
  // Rim light: vivid vine-green crest with a warm gold top edge.
  ctx.beginPath();
  for (let x = 0; x <= W; x += 16) {
    const y = menuRidgeY(x, W, base, amp, seed);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = 'rgba(255,170,96,0.55)';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120,214,96,0.58)';
  ctx.lineWidth = 4;
  ctx.stroke();
  // Lit vineyard rows following the hill contour downhill.
  const rows = 20;
  for (let row = 0; row < rows; row++) {
    const t = row / (rows - 1);
    const yBase = base + 26 + Math.pow(t, 1.35) * (H - base - 60);
    const thick = 3 + t * 13;
    const wave = amp * (0.62 - t * 0.44);
    ctx.beginPath();
    for (let x = -20; x <= W + 20; x += 24) {
      const y =
        yBase +
        Math.sin((x / W) * Math.PI * 2 * 1.6 + seed + row * 0.12) * wave * 0.5 +
        Math.sin((x / W) * Math.PI * 2 * 3.7 + seed * 1.7) * wave * 0.25;
      if (x === -20) ctx.moveTo(x, y + thick * 0.5);
      else ctx.lineTo(x, y + thick * 0.5);
    }
    ctx.strokeStyle = `rgba(10,10,10,${0.34 + t * 0.3})`;
    ctx.lineWidth = thick + 3;
    ctx.stroke();
    ctx.beginPath();
    for (let x = -20; x <= W + 20; x += 24) {
      const y =
        yBase +
        Math.sin((x / W) * Math.PI * 2 * 1.6 + seed + row * 0.12) * wave * 0.5 +
        Math.sin((x / W) * Math.PI * 2 * 3.7 + seed * 1.7) * wave * 0.25;
      if (x === -20) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const green = row % 3 === 0 ? 'rgba(93,176,62,' : row % 3 === 1 ? 'rgba(56,138,54,' : 'rgba(120,196,78,';
    ctx.strokeStyle = `${green}${0.34 + t * 0.5})`;
    ctx.lineWidth = Math.max(1.4, thick * 0.62);
    ctx.stroke();
    // Warm reflection edge on the top of each row.
    ctx.strokeStyle = `rgba(255,206,120,${0.12 + t * 0.22})`;
    ctx.lineWidth = Math.max(1, thick * 0.24);
    ctx.stroke();
  }
  // Small vine crowns break up the row bands and make the planted slope read in depth.
  const r = rng(919);
  for (let i = 0; i < 260; i++) {
    const x = r() * W;
    const row = Math.floor(r() * rows);
    const t = row / (rows - 1);
    const y = base + 26 + Math.pow(t, 1.35) * (H - base - 60) + Math.sin((x / W) * Math.PI * 2 * 1.6 + seed + row * 0.12) * amp * (0.62 - t * 0.44) * 0.5;
    const size = 1.2 + t * 3.2;
    ctx.fillStyle = r() > 0.5 ? `rgba(119,190,75,${0.16 + t * 0.22})` : `rgba(26,79,39,${0.2 + t * 0.22})`;
    ctx.beginPath();
    ctx.ellipse(x, y, size * 1.8, size, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255,210,132,${0.05 + t * 0.09})`;
    ctx.fillRect(x - size, y - size * 0.45, size * 1.8, Math.max(0.8, size * 0.35));
  }
  // Tiny posts and lantern dots threading the rows for detail.
  for (let i = 0; i < 90; i++) {
    const x = r() * W;
    const row = Math.floor(r() * rows);
    const t = row / (rows - 1);
    const y = base + 26 + Math.pow(t, 1.35) * (H - base - 60) + Math.sin((x / W) * Math.PI * 2 * 1.6 + seed) * amp * 0.4;
    ctx.fillStyle = `rgba(30,16,20,${0.55 + r() * 0.25})`;
    ctx.fillRect(x, y - 8 - t * 6, 2.2, 10 + t * 8);
    if (i % 4 === 0) {
      const rad = 8 + r() * 10;
      const lg = ctx.createRadialGradient(x, y - 10, 0, x, y - 10, rad);
      lg.addColorStop(0, 'rgba(255,224,150,0.7)');
      lg.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(x, y - 10, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

function menuFeriaTexture() {
  const W = 2048;
  const H = 768;
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  const groundY = 556;
  const r = rng(2027);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Warm ground plane fill so the panorama never leaves a gap below.
  const ground = ctx.createLinearGradient(0, groundY - 26, 0, H);
  ground.addColorStop(0, '#2c0a22');
  ground.addColorStop(0.55, '#190715');
  ground.addColorStop(1, '#0d0410');
  ctx.fillStyle = ground;
  ctx.fillRect(0, groundY - 26, W, H - groundY + 26);
  const groundGlow = ctx.createLinearGradient(0, groundY - 26, 0, groundY + 74);
  groundGlow.addColorStop(0, 'rgba(255,150,80,0)');
  groundGlow.addColorStop(0.45, 'rgba(255,160,90,0.18)');
  groundGlow.addColorStop(1, 'rgba(255,120,70,0)');
  ctx.fillStyle = groundGlow;
  ctx.fillRect(0, groundY - 26, W, 100);
  // Low, broken brume separates the fairground from the night sky.
  for (let i = 0; i < 18; i++) {
    const x = r() * W;
    const y = 228 + r() * 190;
    const rx = 90 + r() * 230;
    const haze = ctx.createRadialGradient(x, y, 0, x, y, rx);
    haze.addColorStop(0, r() > 0.45 ? 'rgba(255,145,111,0.075)' : 'rgba(147,92,166,0.07)');
    haze.addColorStop(1, 'rgba(145,76,125,0)');
    ctx.fillStyle = haze;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, 15 + r() * 27, (r() - 0.5) * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
  const horizonHaze = ctx.createLinearGradient(0, 360, 0, groundY + 18);
  horizonHaze.addColorStop(0, 'rgba(255,145,100,0)');
  horizonHaze.addColorStop(0.58, 'rgba(255,146,101,0.08)');
  horizonHaze.addColorStop(1, 'rgba(255,146,101,0)');
  ctx.fillStyle = horizonHaze;
  ctx.fillRect(0, 360, W, groundY - 342);

  // Rich dusk twilight bloom behind the fairground: a warm rose-gold dome in
  // the centre flanked by cooler plum/magenta side washes. Additive so the
  // transparent upper sky still reveals menuSky, stars and the moon behind.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const duskDome = ctx.createRadialGradient(W * 0.5, 468, 40, W * 0.5, 468, 980);
  duskDome.addColorStop(0, 'rgba(255,174,104,0.2)');
  duskDome.addColorStop(0.34, 'rgba(255,126,112,0.11)');
  duskDome.addColorStop(0.68, 'rgba(168,64,150,0.06)');
  duskDome.addColorStop(1, 'rgba(90,30,120,0)');
  ctx.fillStyle = duskDome;
  ctx.fillRect(0, 232, W, 336);
  const duskLeft = ctx.createRadialGradient(150, 452, 10, 150, 452, 430);
  duskLeft.addColorStop(0, 'rgba(232,64,124,0.14)');
  duskLeft.addColorStop(1, 'rgba(180,50,120,0)');
  ctx.fillStyle = duskLeft;
  ctx.fillRect(-120, 300, 620, 300);
  const duskRight = ctx.createRadialGradient(W - 170, 446, 10, W - 170, 446, 430);
  duskRight.addColorStop(0, 'rgba(255,176,96,0.13)');
  duskRight.addColorStop(1, 'rgba(255,150,80,0)');
  ctx.fillStyle = duskRight;
  ctx.fillRect(W - 560, 300, 680, 300);
  ctx.restore();

  // Layered distant fair skyline: roofs, tents, a tower dome and warm windows
  // give the bright stalls a deep violet silhouette to pop against.
  const skyline = (baseY, amp, seedVal, fill, rim, towerCount, dotCount) => {
    const rr = rng(seedVal);
    const ridgeY = (x) =>
      baseY +
      Math.sin((x / W) * Math.PI * 2 * 1.7 + seedVal) * amp * 0.55 +
      Math.sin((x / W) * Math.PI * 2 * 4.1 + seedVal * 1.7) * amp * 0.28;
    ctx.beginPath();
    ctx.moveTo(0, groundY + 16);
    for (let x = 0; x <= W; x += 16) ctx.lineTo(x, ridgeY(x));
    ctx.lineTo(W, groundY + 16);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    // Rim light only along the ridge, never across the closed fill base.
    ctx.beginPath();
    for (let x = 0; x <= W; x += 16) {
      const y = ridgeY(x);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rim;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    for (let i = 0; i < towerCount; i++) {
      const x = rr() * W;
      const y = ridgeY(x) - 2;
      const w = 14 + rr() * 34;
      const h = 12 + rr() * 34;
      if (i % 5 === 0) {
        // Small bell tower with a lit dome finial.
        ctx.fillStyle = fill;
        ctx.fillRect(x - w * 0.42, y - h, w * 0.84, h + 4);
        ctx.beginPath();
        ctx.arc(x, y - h, w * 0.42, Math.PI, 0);
        ctx.fill();
        ctx.strokeStyle = rim;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#f2cf88';
        ctx.fillRect(x - 1.3, y - h - w * 0.42 - 12, 2.6, 13);
      } else {
        // Tent / gabled roof silhouette.
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(x - w * 0.55, y + 4);
        ctx.lineTo(x, y - h);
        ctx.lineTo(x + w * 0.55, y + 4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = rim;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
      if (i % 2 === 0) {
        ctx.fillStyle = `rgba(255,214,140,${0.34 + rr() * 0.34})`;
        ctx.fillRect(x - 2, y - h * 0.55, 3.4, 4.6);
      }
    }
    for (let i = 0; i < dotCount; i++) {
      const x = rr() * W;
      const y = ridgeY(x) + 6 + rr() * 28;
      const rad = 3 + rr() * 7;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      const warm = rr() > 0.35 ? '255,208,134' : '255,128,158';
      g.addColorStop(0, `rgba(${warm},${0.4 + rr() * 0.32})`);
      g.addColorStop(1, `rgba(${warm},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  skyline(374, 24, 4.7, '#2b113a', 'rgba(232,132,160,0.26)', 26, 64);
  skyline(414, 28, 2.3, '#1e0b2c', 'rgba(255,164,112,0.22)', 20, 48);

  const bunting = (x0, y0, x1, y1, sag, flags, colors) => {
    ctx.strokeStyle = 'rgba(20,6,16,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const t = i / 28;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,214,150,0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
    for (let i = 0; i < flags; i++) {
      const t = (i + 0.5) / flags;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag;
      ctx.save();
      ctx.shadowColor = 'rgba(12,3,10,0.55)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.moveTo(x - 13, y);
      ctx.lineTo(x + 13, y);
      ctx.lineTo(x, y + 30);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // Warm rim light on the right edge and a stitched fold down the middle.
      ctx.strokeStyle = 'rgba(255,226,176,0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + 11, y + 2);
      ctx.lineTo(x + 1, y + 27);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(22,7,16,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 13, y);
      ctx.lineTo(x + 13, y);
      ctx.lineTo(x, y + 30);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,220,150,0.75)';
      ctx.beginPath();
      ctx.arc(x, y + 3, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // Distant ferris wheel silhouette with warm bulbs (festival identity).
  const drawWheel = (cx, cy, radius) => {
    // Soft halo behind the wheel so it reads as a lit landmark in the dusk.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const wHalo = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius * 1.7);
    wHalo.addColorStop(0, 'rgba(255,150,110,0.12)');
    wHalo.addColorStop(0.55, 'rgba(220,90,140,0.06)');
    wHalo.addColorStop(1, 'rgba(160,50,120,0)');
    ctx.fillStyle = wHalo;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // A-frame legs with cross braces.
    ctx.strokeStyle = 'rgba(40,12,44,0.96)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(cx - radius * 0.48, cy + radius * 1.5);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + radius * 0.48, cy + radius * 1.5);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(92,34,86,0.7)';
    ctx.lineWidth = 3;
    for (const yy of [0.48, 0.92]) {
      const half = radius * 0.48 * yy;
      ctx.beginPath();
      ctx.moveTo(cx - half, cy + radius * 1.5 * yy);
      ctx.lineTo(cx + half, cy + radius * 1.5 * yy);
      ctx.stroke();
    }
    // Double rim: deep magenta structure with a warm lit inner edge.
    ctx.strokeStyle = 'rgba(66,18,62,0.96)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(112,36,98,0.95)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,176,112,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 13, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const x1 = cx + Math.cos(a) * radius;
      const y1 = cy + Math.sin(a) * radius;
      // Spokes: main beam plus a thin highlight.
      ctx.strokeStyle = 'rgba(104,36,92,0.8)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,196,132,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      const gc = i % 3 === 0 ? '#ffd27a' : i % 3 === 1 ? '#ff7d9e' : '#ffb347';
      const gy = y1 + radius * 0.11;
      const gg = ctx.createRadialGradient(x1, gy, 0, x1, gy, 18);
      gg.addColorStop(0, 'rgba(255,214,140,0.66)');
      gg.addColorStop(1, 'rgba(255,180,100,0)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(x1, gy, 18, 0, Math.PI * 2);
      ctx.fill();
      // Little lit gondola hanging below each rim bulb.
      ctx.fillStyle = 'rgba(72,18,48,0.94)';
      roundRect(ctx, x1 - 8, gy + 4, 16, 13, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,196,126,0.5)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,226,160,0.8)';
      ctx.fillRect(x1 - 4, gy + 8, 8, 4);
      ctx.fillStyle = gc;
      ctx.beginPath();
      ctx.arc(x1, gy, 4.6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Small rim bulbs dotted between the spokes.
    for (let i = 0; i < 28; i++) {
      const a = ((i + 0.5) / 28) * Math.PI * 2;
      const bx = cx + Math.cos(a) * (radius - 4);
      const by = cy + Math.sin(a) * (radius - 4);
      ctx.fillStyle = i % 2 ? 'rgba(255,220,150,0.85)' : 'rgba(255,140,170,0.8)';
      ctx.beginPath();
      ctx.arc(bx, by, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Gold hub with a bright core.
    const hub = ctx.createRadialGradient(cx, cy, 1, cx, cy, 15);
    hub.addColorStop(0, '#fff0c4');
    hub.addColorStop(0.55, '#e0a93f');
    hub.addColorStop(1, '#8a5614');
    ctx.fillStyle = hub;
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a1020';
    ctx.lineWidth = 3;
    ctx.stroke();
  };

  // Distant trees / cypresses and horizon haze.
  const tree = (x, h, w, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, groundY + 16);
    ctx.quadraticCurveTo(x - w, groundY - h * 0.4, x, groundY - h);
    ctx.quadraticCurveTo(x + w, groundY - h * 0.4, x, groundY + 16);
    ctx.fill();
  };
  tree(80, 250, 46, 'rgba(44,14,48,0.86)');
  tree(610, 210, 40, 'rgba(52,16,54,0.8)');
  tree(1410, 230, 42, 'rgba(48,14,50,0.82)');
  tree(1990, 270, 48, 'rgba(42,12,46,0.9)');
  drawWheel(1660, 242, 148);
  drawWheel(360, 262, 108);

  // Bunting strings across the fair sky.
  bunting(120, 150, 760, 132, 54, 16, ['#c9184e', '#e0a93f', '#f6ead2', '#7a0d35']);
  bunting(700, 116, 1320, 142, 44, 14, ['#e0a93f', '#c9184e', '#f6ead2']);
  bunting(1250, 140, 1940, 126, 52, 16, ['#c9184e', '#f6ead2', '#e0a93f', '#55a63a']);

  const bulbDot = (x, y, size, color = '255,214,140') => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, size * 3.2);
    g.addColorStop(0, `rgba(${color},0.92)`);
    g.addColorStop(0.32, `rgba(${color},0.42)`);
    g.addColorStop(0.68, `rgba(${color},0.1)`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, size * 3.2, 0, Math.PI * 2);
    ctx.fill();
    if (size >= 2.4) {
      // Dark socket cap with a thin brass edge for the larger hanging bulbs.
      ctx.fillStyle = '#22111a';
      ctx.fillRect(x - size * 0.62, y - size * 1.95, size * 1.24, size * 0.72);
      ctx.fillStyle = 'rgba(200,158,104,0.34)';
      ctx.fillRect(x - size * 0.5, y - size * 1.82, size, Math.max(0.4, size * 0.16));
    }
    const core = ctx.createRadialGradient(x - size * 0.3, y - size * 0.35, size * 0.1, x, y, size * 1.15);
    core.addColorStop(0, '#fffdf0');
    core.addColorStop(0.55, `rgb(${color})`);
    core.addColorStop(1, `rgba(${color},0.78)`);
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,242,0.85)';
    ctx.beginPath();
    ctx.arc(x - size * 0.28, y - size * 0.34, size * 0.26, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawStall = (x, w, topY, opts = {}) => {
    const {
      awningA = '#c9184e',
      awningB = '#f6ead2',
      bodyA = '#3b0d26',
      bodyB = '#1e0714',
      sign = 'VINO',
      trim = '#e0a93f',
    } = opts;
    const bottom = groundY + 18;
    // Warm halo lifts the stall off the dusk silhouette behind it.
    const halo = ctx.createRadialGradient(x + w / 2, topY + 130, 12, x + w / 2, topY + 130, w * 0.86);
    halo.addColorStop(0, 'rgba(255,180,100,0.18)');
    halo.addColorStop(0.55, 'rgba(255,140,92,0.07)');
    halo.addColorStop(1, 'rgba(255,120,80,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = halo;
    ctx.fillRect(x - w * 0.3, topY - 96, w * 1.6, bottom - topY + 190);
    ctx.restore();
    const body = ctx.createLinearGradient(0, topY, 0, bottom);
    body.addColorStop(0, bodyA);
    body.addColorStop(1, bodyB);
    ctx.fillStyle = body;
    ctx.fillRect(x, topY, w, bottom - topY);
    ctx.strokeStyle = 'rgba(10,3,8,0.4)';
    ctx.lineWidth = 2;
    for (let px = x + 24; px < x + w - 6; px += 34) {
      ctx.beginPath();
      ctx.moveTo(px, topY + 8);
      ctx.lineTo(px, bottom);
      ctx.stroke();
    }
    // Fine irregular horizontal grain catches the window and lantern light across the timber.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 3, topY + 3, w - 6, bottom - topY - 6);
    ctx.clip();
    for (let i = 0; i < 54; i++) {
      const gy = topY + 12 + r() * (bottom - topY - 24);
      const gx = x + r() * w;
      const len = 10 + r() * Math.min(92, w * 0.38);
      ctx.strokeStyle = r() > 0.55 ? `rgba(255,190,115,${0.035 + r() * 0.07})` : `rgba(12,3,10,${0.07 + r() * 0.1})`;
      ctx.lineWidth = 0.6 + r() * 1.2;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + len * 0.5, gy + (r() - 0.5) * 2.5, gx + len, gy + (r() - 0.5) * 2.5);
      ctx.stroke();
    }
    ctx.restore();
    const sideShade = ctx.createLinearGradient(x, 0, x + w, 0);
    sideShade.addColorStop(0, 'rgba(8,2,8,0.3)');
    sideShade.addColorStop(0.18, 'rgba(8,2,8,0)');
    sideShade.addColorStop(0.82, 'rgba(8,2,8,0)');
    sideShade.addColorStop(1, 'rgba(8,2,8,0.38)');
    ctx.fillStyle = sideShade;
    ctx.fillRect(x, topY, w, bottom - topY);
    // Framed timber pilasters: warm-lit inner edge and iron bolt heads.
    for (const px of [x + 4, x + w - 18]) {
      const pgrad = ctx.createLinearGradient(px, 0, px + 14, 0);
      pgrad.addColorStop(0, '#1a0712');
      pgrad.addColorStop(0.55, '#3e1422');
      pgrad.addColorStop(1, '#8a4a2a');
      ctx.fillStyle = pgrad;
      ctx.fillRect(px, topY + 4, 14, bottom - topY - 8);
      ctx.fillStyle = 'rgba(255,206,132,0.28)';
      ctx.fillRect(px + 11, topY + 12, 2, bottom - topY - 28);
      ctx.fillStyle = 'rgba(24,8,14,0.75)';
      for (let by = topY + 22; by < bottom - 12; by += 42) {
        ctx.beginPath();
        ctx.arc(px + 7, by, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = '#140610';
    ctx.lineWidth = 6;
    ctx.strokeRect(x, topY, w, bottom - topY);
    ctx.strokeStyle = 'rgba(255,205,120,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 8, topY + 8, w - 16, bottom - topY - 14);

    // Warm lit window with shelves and bottle silhouettes.
    const wx = x + 18;
    const ww = w - 36;
    const wy = topY + 60;
    const wh = Math.min(188, bottom - topY - 96);
    const win = ctx.createLinearGradient(0, wy, 0, wy + wh);
    win.addColorStop(0, '#ffedb4');
    win.addColorStop(0.42, '#ffb85a');
    win.addColorStop(0.84, '#e06e34');
    win.addColorStop(1, '#8a2e28');
    ctx.fillStyle = win;
    ctx.fillRect(wx, wy, ww, wh);
    const shine = ctx.createRadialGradient(wx + ww * 0.5, wy + wh * 0.4, 8, wx + ww * 0.5, wy + wh * 0.4, ww * 0.7);
    shine.addColorStop(0, 'rgba(255,246,208,0.52)');
    shine.addColorStop(1, 'rgba(80,20,30,0.22)');
    ctx.fillStyle = shine;
    ctx.fillRect(wx, wy, ww, wh);
    for (let s = 0; s < 2; s++) {
      const sy = wy + wh * (0.44 + s * 0.36);
      ctx.fillStyle = 'rgba(60,16,28,0.72)';
      ctx.fillRect(wx + 4, sy, ww - 8, 5);
      for (let bx = wx + 14; bx < wx + ww - 16; bx += 24) {
        const bh = 30 + ((bx * 7 + s * 13) % 16);
        ctx.fillStyle = 'rgba(46,10,26,0.88)';
        ctx.fillRect(bx, sy - bh, 11, bh);
        ctx.fillRect(bx + 3, sy - bh - 9, 5, 10);
        ctx.fillStyle = 'rgba(255,222,150,0.55)';
        ctx.fillRect(bx + 2, sy - bh + 8, 7, 5);
        ctx.fillStyle = 'rgba(255,236,190,0.24)';
        ctx.fillRect(bx + 1, sy - bh + 2, 2, bh - 6);
      }
    }
    // Deep frame, mullions, a hanging bulb and the awning's cast shadow over
    // the glowing interior give the window real depth.
    ctx.strokeStyle = '#240a14';
    ctx.lineWidth = 8;
    ctx.strokeRect(wx - 3, wy - 3, ww + 6, wh + 6);
    ctx.strokeStyle = trim;
    ctx.lineWidth = 4;
    ctx.strokeRect(wx, wy, ww, wh);
    ctx.strokeStyle = 'rgba(255,236,190,0.5)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(wx + 4, wy + 4, ww - 8, wh - 8);
    const winShade = ctx.createLinearGradient(0, wy, 0, wy + wh * 0.34);
    winShade.addColorStop(0, 'rgba(34,8,20,0.62)');
    winShade.addColorStop(1, 'rgba(34,8,20,0)');
    ctx.fillStyle = winShade;
    ctx.fillRect(wx, wy, ww, wh * 0.34);
    ctx.fillStyle = 'rgba(54,14,24,0.78)';
    ctx.fillRect(wx + ww * 0.5 - 2, wy + 4, 4, wh - 8);
    ctx.fillStyle = 'rgba(255,228,170,0.25)';
    ctx.fillRect(wx + ww * 0.5 + 2, wy + 6, 1.4, wh - 12);
    ctx.strokeStyle = 'rgba(255,206,136,0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(wx + ww * 0.5, wy + 2);
    ctx.lineTo(wx + ww * 0.5, wy + 16);
    ctx.stroke();
    bulbDot(wx + ww * 0.5, wy + 21, 3.8, '255,226,158');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const winBloom = ctx.createRadialGradient(wx + ww / 2, wy + wh * 0.55, 6, wx + ww / 2, wy + wh * 0.55, ww * 0.78);
    winBloom.addColorStop(0, 'rgba(255,224,156,0.22)');
    winBloom.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.fillStyle = winBloom;
    ctx.fillRect(wx - ww * 0.2, wy - 10, ww * 1.4, wh + 40);
    ctx.restore();
    // Counter with a low amber edge reflection and rubbed timber grain.
    ctx.fillStyle = 'rgba(40,10,22,0.94)';
    ctx.fillRect(x, bottom - 44, w, 44);
    for (let i = 0; i < 12; i++) {
      const gy = bottom - 38 + r() * 30;
      const gx = x + r() * w;
      ctx.strokeStyle = r() > 0.5 ? 'rgba(255,203,125,0.12)' : 'rgba(5,2,8,0.18)';
      ctx.lineWidth = 0.7 + r() * 1.2;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(Math.min(x + w - 2, gx + 12 + r() * 52), gy + (r() - 0.5) * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(224,169,63,0.6)';
    ctx.fillRect(x, bottom - 44, w, 5);
    ctx.fillStyle = 'rgba(255,236,190,0.42)';
    ctx.fillRect(x + 6, bottom - 44, w - 12, 2);
    // Soft spilled light from the counter onto the white-trimmed plinth.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const spill = ctx.createLinearGradient(0, bottom - 44, 0, bottom + 18);
    spill.addColorStop(0, 'rgba(255,190,110,0.2)');
    spill.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = spill;
    ctx.fillRect(x + 14, bottom - 44, w - 28, 60);
    ctx.restore();
    // Awning underside shadow cast onto the stall face.
    const underAwning = ctx.createLinearGradient(0, topY - 2, 0, topY + 34);
    underAwning.addColorStop(0, 'rgba(12,3,10,0.52)');
    underAwning.addColorStop(1, 'rgba(12,3,10,0)');
    ctx.fillStyle = underAwning;
    ctx.fillRect(x + 2, topY - 2, w - 4, 36);

    // Striped awning roof with scalloped valance.
    const aTop = topY - 82;
    const aBottom = topY - 4;
    const x0 = x - 26;
    const x1 = x + w + 26;
    const seg = Math.max(6, Math.round((x1 - x0) / 36));
    for (let i = 0; i < seg; i++) {
      const stripeX = x0 + ((x1 - x0) / seg) * i;
      const stripeW = (x1 - x0) / seg + 1;
      ctx.fillStyle = i % 2 ? awningB : awningA;
      ctx.fillRect(stripeX, aTop + 24, stripeW, aBottom - aTop - 24);
      const stripeShade = ctx.createLinearGradient(stripeX, aTop + 24, stripeX + stripeW, aTop + 24);
      stripeShade.addColorStop(0, 'rgba(18,5,14,0.18)');
      stripeShade.addColorStop(0.18, 'rgba(255,242,210,0.08)');
      stripeShade.addColorStop(0.82, 'rgba(255,242,210,0.02)');
      stripeShade.addColorStop(1, 'rgba(18,5,14,0.2)');
      ctx.fillStyle = stripeShade;
      ctx.fillRect(stripeX, aTop + 24, stripeW, aBottom - aTop - 24);
    }
    // Fine crosswise weave and stitched seams give each stripe a fabric surface.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, aTop + 24, x1 - x0, aBottom - aTop - 24);
    ctx.clip();
    for (let fy = aTop + 30; fy < aBottom; fy += 7) {
      ctx.strokeStyle = fy % 2 ? 'rgba(255,239,210,0.09)' : 'rgba(28,6,16,0.08)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x0, fy);
      ctx.lineTo(x1, fy + 2);
      ctx.stroke();
    }
    for (let i = 0; i <= seg; i++) {
      const seamX = x0 + ((x1 - x0) / seg) * i;
      ctx.strokeStyle = 'rgba(30,6,16,0.28)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(seamX, aTop + 28);
      ctx.lineTo(seamX, aBottom - 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,210,0.2)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(seamX + 2, aTop + 28);
      ctx.lineTo(seamX + 2, aBottom - 2);
      ctx.stroke();
    }
    ctx.restore();
    const awningShade = ctx.createLinearGradient(0, aTop + 24, 0, aBottom);
    awningShade.addColorStop(0, 'rgba(255,246,220,0.12)');
    awningShade.addColorStop(0.45, 'rgba(255,246,220,0)');
    awningShade.addColorStop(1, 'rgba(18,5,14,0.22)');
    ctx.fillStyle = awningShade;
    ctx.fillRect(x0, aTop + 24, x1 - x0, aBottom - aTop - 24);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x0, aTop + 24, x1 - x0, 10);
    ctx.strokeStyle = '#140610';
    ctx.lineWidth = 6;
    ctx.strokeRect(x0, aTop + 24, x1 - x0, aBottom - aTop - 24);
    const scallops = seg * 2;
    for (let i = 0; i < scallops; i++) {
      const cx = x0 + ((x1 - x0) / scallops) * (i + 0.5);
      const rr = (x1 - x0) / scallops / 2;
      ctx.fillStyle = i % 2 ? awningB : awningA;
      ctx.beginPath();
      ctx.arc(cx, aBottom, rr, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = 'rgba(16,5,14,0.72)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, aBottom, rr, 0, Math.PI);
      ctx.stroke();
    }
    ctx.fillStyle = trim;
    ctx.fillRect(x0 + 10, aTop, x1 - x0 - 20, 24);
    ctx.strokeStyle = '#140610';
    ctx.lineWidth = 5;
    ctx.strokeRect(x0 + 10, aTop, x1 - x0 - 20, 24);
    ctx.fillStyle = 'rgba(255,240,190,0.4)';
    ctx.fillRect(x0 + 18, aTop + 4, x1 - x0 - 36, 5);

    // Sign plaque with drop shadow and double gold/bordo frame.
    const sw = Math.min(196, w * 0.56);
    const sx = x + w / 2 - sw / 2;
    const sy = topY + 10;
    ctx.save();
    ctx.shadowColor = 'rgba(10,3,8,0.62)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#f6ead2';
    roundRect(ctx, sx, sy, sw, 42, 10);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#e0a93f';
    ctx.lineWidth = 2.5;
    roundRect(ctx, sx + 3, sy + 3, sw - 6, 36, 8);
    ctx.stroke();
    ctx.strokeStyle = '#c9184e';
    ctx.lineWidth = 4;
    roundRect(ctx, sx, sy, sw, 42, 10);
    ctx.stroke();
    ctx.fillStyle = '#5e0928';
    ctx.font = 'bold 24px Georgia, "Times New Roman", serif';
    ctx.fillText(sign, x + w / 2, sy + 22);
    for (const fx of [sx + 12, sx + sw - 12]) {
      ctx.fillStyle = '#e0a93f';
      ctx.beginPath();
      ctx.arc(fx, sy + 21, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,246,214,0.8)';
      ctx.beginPath();
      ctx.arc(fx - 0.8, sy + 20, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Eave bulb string with a visible cord, socket caps and two warm practical
    // lamps give the stall face its own local light source.
    paintGarland(ctx, aBottom + 2, 7.5, x0 + 8, x1 - 8, Math.round(x) + 13, {
      spacing: 34,
      scale: 0.8,
      cableWidth: 2,
    });
    bulbDot(x + 12, topY + 36, 4.2, '255,194,112');
    bulbDot(x + w - 12, topY + 36, 4.2, '255,194,112');
    // Warm pool on the plaza in front of the counter.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pool = ctx.createRadialGradient(x + w / 2, bottom + 8, 4, x + w / 2, bottom + 8, w * 0.64);
    pool.addColorStop(0, 'rgba(255,180,100,0.16)');
    pool.addColorStop(1, 'rgba(255,140,80,0)');
    ctx.translate(x + w / 2, bottom + 8);
    ctx.scale(1, 0.34);
    ctx.translate(-(x + w / 2), -(bottom + 8));
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(x + w / 2, bottom + 8, w * 0.64, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Central gazebo / bandstand behind the 3D arch.
  const drawGazebo = (cx, w, topY) => {
    const x = cx - w / 2;
    const bottom = groundY + 22;
    // Layered warm/core + magenta/ruby halo separates the gazebo from the sky.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const outerGlow = ctx.createRadialGradient(cx, topY + 132, 30, cx, topY + 132, w * 1.28);
    outerGlow.addColorStop(0, 'rgba(255,120,128,0.16)');
    outerGlow.addColorStop(0.5, 'rgba(196,42,92,0.08)');
    outerGlow.addColorStop(1, 'rgba(140,24,80,0)');
    ctx.fillStyle = outerGlow;
    ctx.beginPath();
    ctx.arc(cx, topY + 132, w * 1.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const glow = ctx.createRadialGradient(cx, topY + 150, 20, cx, topY + 150, w * 0.78);
    glow.addColorStop(0, 'rgba(255,214,130,0.56)');
    glow.addColorStop(0.55, 'rgba(255,174,96,0.2)');
    glow.addColorStop(1, 'rgba(255,150,90,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, topY + 150, w * 0.94, 0, Math.PI * 2);
    ctx.fill();
    // Soft stage light beams fanning down onto the plaza.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const k of [-0.72, 0, 0.72]) {
      const beam = ctx.createLinearGradient(cx, topY + 175, cx + k * w * 0.75, bottom + 70);
      beam.addColorStop(0, 'rgba(255,214,138,0.14)');
      beam.addColorStop(0.55, 'rgba(255,168,96,0.06)');
      beam.addColorStop(1, 'rgba(255,140,80,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(cx - 46, topY + 172);
      ctx.lineTo(cx + 46, topY + 172);
      ctx.lineTo(cx + k * w * 0.78 + 76, bottom + 78);
      ctx.lineTo(cx + k * w * 0.78 - 76, bottom + 78);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    const body = ctx.createLinearGradient(0, topY + 110, 0, bottom);
    body.addColorStop(0, '#5a1438');
    body.addColorStop(0.55, '#380a22');
    body.addColorStop(1, '#16040f');
    ctx.fillStyle = body;
    ctx.fillRect(x, topY + 110, w, bottom - topY - 110);
    // Timber panel seams + shadowed plinth give the bandstand a solid base.
    ctx.strokeStyle = 'rgba(12,3,10,0.35)';
    ctx.lineWidth = 2;
    for (let px = x + 46; px < x + w - 30; px += 34) {
      ctx.beginPath();
      ctx.moveTo(px, topY + 142);
      ctx.lineTo(px, bottom - 6);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(12,3,10,0.55)';
    ctx.fillRect(x - 8, bottom - 12, w + 16, 18);
    ctx.fillStyle = 'rgba(255,196,120,0.28)';
    ctx.fillRect(x - 4, bottom - 12, w + 8, 3);
    // Lit stage opening.
    const wx = x + 38;
    const ww = w - 76;
    const wy = topY + 168;
    const wh = bottom - wy - 48;
    const stage = ctx.createLinearGradient(0, wy, 0, wy + wh);
    stage.addColorStop(0, '#fff2c4');
    stage.addColorStop(0.35, '#ffbe62');
    stage.addColorStop(0.76, '#e67636');
    stage.addColorStop(1, '#8a2c26');
    ctx.fillStyle = stage;
    ctx.fillRect(wx, wy, ww, wh);
    // Velvet side curtains with gold tiebacks frame the lit stage.
    for (const side of [0, 1]) {
      const cw = 42;
      const cxp = side ? wx + ww - cw : wx;
      const curtain = ctx.createLinearGradient(cxp, 0, cxp + cw, 0);
      if (side) {
        curtain.addColorStop(0, 'rgba(122,13,53,0.92)');
        curtain.addColorStop(0.58, 'rgba(179,18,63,0.8)');
        curtain.addColorStop(1, 'rgba(72,8,32,0.96)');
      } else {
        curtain.addColorStop(0, 'rgba(72,8,32,0.96)');
        curtain.addColorStop(0.42, 'rgba(179,18,63,0.8)');
        curtain.addColorStop(1, 'rgba(122,13,53,0.92)');
      }
      ctx.fillStyle = curtain;
      ctx.beginPath();
      ctx.moveTo(cxp, wy);
      ctx.lineTo(cxp + cw, wy);
      ctx.quadraticCurveTo(cxp + cw * (side ? 0.25 : 0.75), wy + wh * 0.52, cxp + cw * (side ? 0.55 : 0.45), wy + wh * 0.76);
      ctx.lineTo(cxp, wy + wh);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(246,214,142,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cxp + cw * (side ? 0.1 : 0.9), wy + wh * 0.76);
      ctx.lineTo(cxp + cw * (side ? 0.9 : 0.1), wy + wh * 0.78);
      ctx.stroke();
    }
    // Warm stage bloom and dust-lit floor strip.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const stageBloom = ctx.createRadialGradient(cx, wy + wh * 0.32, 10, cx, wy + wh * 0.32, ww * 0.72);
    stageBloom.addColorStop(0, 'rgba(255,238,190,0.34)');
    stageBloom.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = stageBloom;
    ctx.fillRect(wx, wy, ww, wh);
    ctx.restore();
    const floor = ctx.createLinearGradient(0, wy + wh - 34, 0, wy + wh);
    floor.addColorStop(0, 'rgba(70,16,26,0)');
    floor.addColorStop(1, 'rgba(48,10,18,0.72)');
    ctx.fillStyle = floor;
    ctx.fillRect(wx, wy + wh - 34, ww, 34);
    ctx.strokeStyle = '#240a14';
    ctx.lineWidth = 7;
    ctx.strokeRect(wx, wy, ww, wh);
    ctx.strokeStyle = '#e0a93f';
    ctx.lineWidth = 4;
    ctx.strokeRect(wx, wy, ww, wh);
    ctx.strokeStyle = 'rgba(255,240,196,0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(wx + 4, wy + 4, ww - 8, wh - 8);
    // Stage props: big oak barrel and bottle silhouettes.
    paintMuralBarrel(ctx, cx - 64, wy + wh - 128, 100, 116, { seed: 211 });
    ctx.fillStyle = 'rgba(52,12,30,0.86)';
    for (const bx of [cx + 48, cx + 80]) {
      ctx.fillRect(bx, wy + wh - 104, 18, 92);
      ctx.fillRect(bx + 5, wy + wh - 120, 8, 18);
    }
    // Gold corner pillars with capitals and hanging lanterns.
    for (const px of [x + 12, x + w - 28]) {
      const pg = ctx.createLinearGradient(px, 0, px + 16, 0);
      pg.addColorStop(0, '#8a5a16');
      pg.addColorStop(0.45, '#f6d68e');
      pg.addColorStop(1, '#b07a22');
      ctx.fillStyle = pg;
      ctx.fillRect(px, topY + 116, 16, bottom - topY - 116);
      ctx.strokeStyle = '#2a0c10';
      ctx.lineWidth = 3;
      ctx.strokeRect(px, topY + 116, 16, bottom - topY - 116);
      ctx.fillStyle = '#f6d68e';
      ctx.fillRect(px - 3, topY + 136, 22, 9);
      ctx.fillRect(px - 2, bottom - 18, 20, 8);
      ctx.strokeStyle = '#2a0c10';
      ctx.lineWidth = 2;
      ctx.strokeRect(px - 3, topY + 136, 22, 9);
      ctx.beginPath();
      ctx.moveTo(px + 8, topY + 145);
      ctx.lineTo(px + 8, topY + 166);
      ctx.strokeStyle = 'rgba(30,10,18,0.8)';
      ctx.stroke();
      const lx = px + 8;
      const ly = topY + 176;
      ctx.fillStyle = '#ffd98e';
      roundRect(ctx, lx - 7, ly - 10, 14, 20, 4);
      ctx.fill();
      ctx.strokeStyle = '#3a1020';
      ctx.lineWidth = 2;
      ctx.stroke();
      bulbDot(lx, ly, 3.4, '255,232,170');
    }
    // Dome roof: magenta body with gold ribs and a pinnacle.
    ctx.beginPath();
    ctx.moveTo(x - 26, topY + 118);
    ctx.quadraticCurveTo(cx, topY - 56, x + w + 26, topY + 118);
    ctx.closePath();
    const roof = ctx.createLinearGradient(0, topY - 50, 0, topY + 118);
    roof.addColorStop(0, '#ff3a76');
    roof.addColorStop(0.34, '#e2235a');
    roof.addColorStop(0.7, '#a80f3a');
    roof.addColorStop(1, '#560a26');
    ctx.fillStyle = roof;
    ctx.fill();
    ctx.strokeStyle = '#180611';
    ctx.lineWidth = 7;
    ctx.stroke();
    // Lit left dome sheen and deep right-hand shadow for 3D volume.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x - 26, topY + 118);
    ctx.quadraticCurveTo(cx, topY - 56, x + w + 26, topY + 118);
    ctx.closePath();
    ctx.clip();
    const sheen = ctx.createRadialGradient(cx - w * 0.22, topY + 36, 10, cx - w * 0.22, topY + 36, w * 0.58);
    sheen.addColorStop(0, 'rgba(255,214,190,0.34)');
    sheen.addColorStop(1, 'rgba(255,170,150,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(x - 30, topY - 60, w + 60, 190);
    const domeShade = ctx.createLinearGradient(cx + w * 0.1, 0, x + w + 26, 0);
    domeShade.addColorStop(0, 'rgba(24,4,18,0)');
    domeShade.addColorStop(1, 'rgba(24,4,18,0.45)');
    ctx.fillStyle = domeShade;
    ctx.fillRect(x - 30, topY - 60, w + 60, 190);
    ctx.restore();
    for (const k of [-0.55, 0, 0.55]) {
      ctx.beginPath();
      ctx.moveTo(cx + k * (w * 0.42), topY + 118);
      ctx.quadraticCurveTo(cx + k * (w * 0.2), topY + 22, cx, topY - 42);
      ctx.strokeStyle = '#f6d68e';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(120,60,10,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,244,206,0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    // Small festival pennants strung across the dome shoulders.
    for (const side of [-1, 1]) {
      const px0 = cx + side * (w * 0.32);
      const py0 = topY + 88;
      const px1 = cx + side * (w * 0.47);
      const py1 = topY + 106;
      ctx.strokeStyle = 'rgba(24,6,16,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px0, py0);
      ctx.quadraticCurveTo((px0 + px1) / 2, topY + 104, px1, py1);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const t = (i + 0.5) / 4;
        const bx = px0 + (px1 - px0) * t;
        const by = py0 + (py1 - py0) * t + Math.sin(Math.PI * t) * 8;
        ctx.fillStyle = i % 2 ? '#f6ead2' : '#e0a93f';
        ctx.beginPath();
        ctx.moveTo(bx - 6, by);
        ctx.lineTo(bx + 6, by);
        ctx.lineTo(bx, by + 14);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Scalloped gold valance under the dome.
    ctx.fillStyle = '#e0a93f';
    ctx.fillRect(x - 18, topY + 112, w + 36, 24);
    ctx.strokeStyle = '#180611';
    ctx.lineWidth = 5;
    ctx.strokeRect(x - 18, topY + 112, w + 36, 24);
    for (let i = 0; i < 12; i++) {
      const sx = x - 18 + ((w + 36) / 12) * (i + 0.5);
      ctx.fillStyle = i % 2 ? '#f6ead2' : '#e0a93f';
      ctx.beginPath();
      ctx.arc(sx, topY + 136, (w + 36) / 24, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = 'rgba(24,6,17,0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // Pinnacle orb + star with a warm beacon glow.
    ctx.fillStyle = '#f6d68e';
    ctx.beginPath();
    ctx.arc(cx, topY - 48, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8a5a16';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,236,176,0.8)';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r0 = i % 2 ? 21 : 24;
      const r1 = i % 2 ? 26 : 32;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, topY - 48 + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, topY - 48 + Math.sin(a) * r1);
      ctx.stroke();
    }
    bulbDot(cx, topY - 48, 5, '255,240,190');
    // Decorative gold bead bulbs along the valance trim.
    for (let i = 0; i < 12; i++) {
      const bx = x - 18 + ((w + 36) / 12) * (i + 0.5);
      bulbDot(bx, topY + 124, 1.8, '255,226,168');
    }
    // Plaque under the roof: gold-bordered with a magenta grape emblem
    // (no text so it never competes with the JUGAR button or the 3D banner).
    ctx.fillStyle = '#f6ead2';
    roundRect(ctx, cx - 128, topY + 142, 256, 42, 12);
    ctx.fill();
    ctx.strokeStyle = '#c9184e';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#7a0d35';
    for (const [dx, dy] of [[-12, -7], [0, -9], [12, -7], [-6, 4], [6, 4], [0, 14]]) {
      ctx.beginPath();
      ctx.arc(cx + dx, topY + 164 + dy, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // Stalls flanking the central gazebo.
  drawStall(58, 270, 402, { awningA: '#c9184e', awningB: '#f6ead2', sign: 'VINOS', trim: '#e0a93f' });
  drawStall(350, 300, 382, { awningA: '#e0a93f', awningB: '#7a0d35', sign: 'TABLAS', bodyA: '#421028', trim: '#f6ead2' });
  drawStall(668, 208, 410, { awningA: '#55a63a', awningB: '#f6ead2', sign: 'UVAS', trim: '#e0a93f' });
  drawGazebo(1024, 320, 252);
  drawStall(1188, 224, 400, { awningA: '#c9184e', awningB: '#f6d68e', sign: 'QUESOS', trim: '#f6ead2' });
  drawStall(1432, 274, 386, { awningA: '#7a0d35', awningB: '#f6ead2', sign: 'MALBEC', bodyA: '#421028', trim: '#e0a93f' });
  drawStall(1722, 264, 404, { awningA: '#e0a93f', awningB: '#c9184e', sign: 'LICORES', trim: '#f6ead2' });

  // Bunting in front of the stalls at eave level.
  bunting(20, 322, 660, 300, 38, 14, ['#e0a93f', '#c9184e', '#f6ead2']);
  bunting(1190, 312, 2010, 322, 40, 16, ['#c9184e', '#e0a93f', '#f6ead2']);

  // Foreground fair details: barrels, crates, potted vines and warm lanterns.
  const barrel = (x, y, w, h) => paintMuralBarrel(ctx, x, y, w, h, { seed: 71 + Math.round(x) });
  const crate = (x, y, w, h) => {
    ctx.fillStyle = '#3a1c12';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#140710';
    ctx.lineWidth = 5;
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255,200,120,0.28)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x + 6, y + 6);
    ctx.lineTo(x + w - 6, y + h - 6);
    ctx.moveTo(x + w - 6, y + 6);
    ctx.lineTo(x + 6, y + h - 6);
    ctx.stroke();
  };
  barrel(40, 592, 96, 126);
  barrel(150, 628, 74, 92);
  crate(300, 618, 110, 82);
  barrel(470, 604, 88, 116);
  crate(860, 632, 92, 70);
  barrel(1216, 612, 84, 108);
  crate(1552, 624, 108, 80);
  barrel(1850, 598, 94, 122);
  crate(1936, 630, 84, 74);
  // Potted vine leaves framing the lower edges.
  const vinePot = (x, y, flip = 1) => {
    ctx.fillStyle = '#4a1a14';
    ctx.beginPath();
    ctx.moveTo(x - 32, y);
    ctx.lineTo(x + 32, y);
    ctx.lineTo(x + 22, y + 54);
    ctx.lineTo(x - 22, y + 54);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#140710';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#2f7a34';
    for (let i = 0; i < 7; i++) {
      const a = (-1.35 + i * 0.42) * flip;
      const lx = x + Math.sin(a) * (34 + (i % 3) * 12);
      const ly = y - 18 - Math.cos(a) * (30 + (i % 2) * 16);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(a * 0.9);
      ctx.fillStyle = i % 2 ? '#4c9c3c' : '#3a8536';
      ctx.beginPath();
      ctx.ellipse(0, 0, 15, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(14,40,20,0.6)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#55a63a';
  };
  vinePot(700, 620, 1);
  vinePot(1340, 624, -1);

  // Sparse crowd silhouettes along the plaza edge + warm bokeh dots.
  ctx.fillStyle = 'rgba(18,5,12,0.9)';
  for (let i = 0; i < 36; i++) {
    const x = 20 + r() * (W - 40);
    const y = 606 + r() * 42;
    const rad = 11 + r() * 8;
    ctx.beginPath();
    ctx.arc(x, y - 30, rad * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, y, rad, rad * 1.18, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 26; i++) {
    const x = 30 + r() * (W - 60);
    const y = 380 + r() * 260;
    const rad = 10 + r() * 22;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(255,210,130,0.24)');
    g.addColorStop(1, 'rgba(255,180,100,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // Warm vertical reflections on the ground under the stalls.
  for (const gx of [140, 480, 1024, 1520, 1840]) {
    const g = ctx.createRadialGradient(gx, groundY + 70, 8, gx, groundY + 70, 190);
    g.addColorStop(0, 'rgba(255,180,100,0.18)');
    g.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.save();
    ctx.translate(gx, groundY + 70);
    ctx.scale(1, 0.36);
    ctx.translate(-gx, -(groundY + 70));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(gx, groundY + 70, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Airborne dust motes catch the stall lamps; low warm mist hugs the plaza.
  const rMote = rng(6120);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) {
    const x = rMote() * W;
    const y = 250 + rMote() * 430;
    const rad = 1.6 + rMote() * 7;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const tone = rMote() > 0.28 ? '255,218,146' : '255,150,176';
    g.addColorStop(0, `rgba(${tone},${0.18 + rMote() * 0.3})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  const lowMist = ctx.createLinearGradient(0, groundY - 50, 0, groundY + 150);
  lowMist.addColorStop(0, 'rgba(255,150,100,0)');
  lowMist.addColorStop(0.45, 'rgba(255,150,104,0.07)');
  lowMist.addColorStop(1, 'rgba(160,60,110,0)');
  ctx.fillStyle = lowMist;
  ctx.fillRect(0, groundY - 50, W, 200);
  ctx.restore();

  // Gentle edge vignette over painted pixels only (keeps the sky transparent)
  // so the stalls and gazebo hold the visual focus.
  const vig = ctx.createRadialGradient(W * 0.5, 430, 260, W * 0.5, 430, 1180);
  vig.addColorStop(0, 'rgba(10,3,14,0)');
  vig.addColorStop(0.72, 'rgba(10,3,14,0.07)');
  vig.addColorStop(1, 'rgba(6,2,10,0.24)');
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

function menuBannerTexture() {
  const W = 1024;
  const H = 256;
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  // Swallow-tail ribbon ends.
  const endDark = '#580c24';
  for (const side of [0, 1]) {
    ctx.save();
    if (side) {
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
    }
    ctx.fillStyle = endDark;
    ctx.beginPath();
    ctx.moveTo(0, 70);
    ctx.lineTo(110, 70);
    ctx.lineTo(110, 190);
    ctx.lineTo(0, 190);
    ctx.lineTo(38, 130);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#e0a93f';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();
  }
  // Main magenta plaque.
  const body = ctx.createLinearGradient(0, 34, 0, 206);
  body.addColorStop(0, '#e02257');
  body.addColorStop(0.45, '#b3123f');
  body.addColorStop(1, '#7a0d35');
  ctx.fillStyle = body;
  roundRect(ctx, 54, 34, W - 108, 172, 30);
  ctx.fill();
  ctx.strokeStyle = '#e0a93f';
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(246,234,210,0.65)';
  ctx.lineWidth = 3;
  roundRect(ctx, 72, 52, W - 144, 136, 20);
  ctx.stroke();
  // Gloss highlight across the top half.
  const gloss = ctx.createLinearGradient(0, 44, 0, 132);
  gloss.addColorStop(0, 'rgba(255,244,220,0.3)');
  gloss.addColorStop(1, 'rgba(255,244,220,0)');
  ctx.fillStyle = gloss;
  roundRect(ctx, 62, 42, W - 124, 90, 24);
  ctx.fill();
  // Gold corner diamonds.
  ctx.fillStyle = '#f6d68e';
  for (const [x, y] of [[96, 120], [W - 96, 120]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-11, -11, 22, 22);
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(38,7,18,0.7)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = '#fff3d8';
  ctx.font = 'bold 80px Georgia, "Times New Roman", serif';
  ctx.fillText('LA FERIA DEL VINO', W / 2, 106);
  ctx.shadowBlur = 3;
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 28px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('GENERAL RODRÍGUEZ · BUENOS AIRES', W / 2, 168);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

function marbleTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  const r = rng(31);
  const base = ctx.createLinearGradient(0, 0, 256, 256);
  base.addColorStop(0, '#12080e');
  base.addColorStop(0.5, '#1e1016');
  base.addColorStop(1, '#0e070c');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  // soft cloudy mineral patches for depth
  for (let i = 0; i < 12; i++) {
    const x = r() * 256;
    const y = r() * 256;
    const rad = 30 + r() * 70;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, r() > 0.5 ? 'rgba(224,169,63,0.11)' : 'rgba(244,233,212,0.09)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // broad amber / cream veins
  for (let i = 0; i < 34; i++) {
    const gold = r() > 0.55;
    const a = gold ? 0.07 + r() * 0.16 : 0.05 + r() * 0.12;
    ctx.strokeStyle = gold ? `rgba(224,169,63,${a})` : `rgba(247,236,216,${a})`;
    ctx.lineWidth = 0.7 + r() * 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    let x = r() * 256;
    let y = r() * 256;
    ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      const nx = x + (r() - 0.5) * 130;
      const ny = y + (r() - 0.5) * 130;
      ctx.quadraticCurveTo(x + (r() - 0.5) * 50, y + (r() - 0.5) * 50, nx, ny);
      x = nx;
      y = ny;
    }
    ctx.stroke();
  }
  // fine hairline cracks
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = `rgba(255,238,206,${0.05 + r() * 0.09})`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    let x = r() * 256;
    let y = r() * 256;
    ctx.moveTo(x, y);
    for (let k = 0; k < 3; k++) {
      x += (r() - 0.5) * 60;
      y += (r() - 0.5) * 60;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Stylized-realism polish: layered veil veins, gold dust and a soft polish
  // sheen so the marble reads like lacquered stone instead of marker strokes.
  const p = rng(31 + 97);
  for (let i = 0; i < 16; i++) {
    let x = p() * 256;
    let y = p() * 256;
    ctx.strokeStyle = p() > 0.5 ? `rgba(255,244,220,${0.03 + p() * 0.05})` : `rgba(224,169,63,${0.03 + p() * 0.05})`;
    ctx.lineWidth = 8 + p() * 18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      const nx = x + (p() - 0.5) * 140;
      const ny = y + (p() - 0.5) * 140;
      ctx.quadraticCurveTo(x + (p() - 0.5) * 60, y + (p() - 0.5) * 60, nx, ny);
      x = nx;
      y = ny;
    }
    ctx.stroke();
  }
  for (let i = 0; i < 60; i++) {
    ctx.strokeStyle = p() > 0.5 ? `rgba(247,236,216,${0.07 + p() * 0.12})` : `rgba(224,169,63,${0.07 + p() * 0.14})`;
    ctx.lineWidth = 0.5 + p() * 1;
    ctx.beginPath();
    const x = p() * 256;
    const y = p() * 256;
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (p() - 0.5) * 30, y + (p() - 0.5) * 30, x + (p() - 0.5) * 70, y + (p() - 0.5) * 70);
    ctx.stroke();
  }
  for (let i = 0; i < 220; i++) {
    const x = p() * 256;
    const y = p() * 256;
    ctx.fillStyle = p() > 0.45 ? `rgba(236,196,116,${0.1 + p() * 0.24})` : `rgba(250,240,222,${0.08 + p() * 0.18})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.4 + p() * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  const polish = ctx.createLinearGradient(0, 0, 256, 256);
  polish.addColorStop(0, 'rgba(255,238,206,0.06)');
  polish.addColorStop(0.42, 'rgba(255,238,206,0)');
  polish.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = polish;
  ctx.fillRect(0, 0, 256, 256);
  return texFromCanvas(c);
}

function weaveTexture() {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#7d5526';
  ctx.fillRect(0, 0, 128, 128);
  const cell = 16;
  // Crossing over-under fibers replace the old checker blocks with a finer wicker read.
  for (let y = 0; y < 128; y += cell) {
    for (let x = 0; x < 128; x += cell) {
      const horizontalOver = ((x / cell + y / cell) | 0) % 2 === 0;
      const g = ctx.createLinearGradient(x, y, x + cell, y + cell);
      g.addColorStop(0, 'rgba(255,228,168,0.32)');
      g.addColorStop(0.48, 'rgba(255,226,164,0.04)');
      g.addColorStop(1, 'rgba(39,20,8,0.32)');
      ctx.fillStyle = horizontalOver ? '#c08b48' : '#a47234';
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      ctx.fillStyle = g;
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      for (let fiber = 0; fiber < 5; fiber++) {
        const offset = 3 + fiber * 2.4;
        ctx.strokeStyle = fiber % 2 ? 'rgba(43,23,9,0.25)' : 'rgba(255,229,170,0.2)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        if (horizontalOver) {
          ctx.moveTo(x + 1, y + offset);
          ctx.lineTo(x + cell - 1, y + offset);
        } else {
          ctx.moveTo(x + offset, y + 1);
          ctx.lineTo(x + offset, y + cell - 1);
        }
        ctx.stroke();
      }
      // A dark edge and a small lifted highlight define each bent reed.
      ctx.strokeStyle = 'rgba(45,24,8,0.38)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 1.5, y + 1.5, cell - 3, cell - 3);
      ctx.strokeStyle = 'rgba(255,236,189,0.2)';
      ctx.beginPath();
      ctx.moveTo(x + 2, y + 2);
      ctx.lineTo(x + cell - 3, y + 2);
      ctx.stroke();
    }
  }
  // Stylized-realism polish: per-strand tonal variation, contact shadows under
  // the tucked edges and a brighter rounded crest on every reed.
  const p = rng(521 + 97);
  for (let y = 0; y < 128; y += cell) {
    for (let x = 0; x < 128; x += cell) {
      const horizontalOver = ((x / cell + y / cell) | 0) % 2 === 0;
      ctx.fillStyle = p() > 0.5 ? `rgba(255,226,170,${0.03 + p() * 0.06})` : `rgba(32,15,6,${0.03 + p() * 0.07})`;
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      const shadow = ctx.createLinearGradient(x, y, horizontalOver ? x : x + cell, horizontalOver ? y + cell : y);
      shadow.addColorStop(0, 'rgba(20,9,3,0.26)');
      shadow.addColorStop(0.24, 'rgba(20,9,3,0)');
      shadow.addColorStop(0.76, 'rgba(20,9,3,0)');
      shadow.addColorStop(1, 'rgba(20,9,3,0.26)');
      ctx.fillStyle = shadow;
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      ctx.strokeStyle = 'rgba(255,238,196,0.24)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (horizontalOver) {
        ctx.moveTo(x + 3, y + cell * 0.5);
        ctx.lineTo(x + cell - 3, y + cell * 0.5);
      } else {
        ctx.moveTo(x + cell * 0.5, y + 3);
        ctx.lineTo(x + cell * 0.5, y + cell - 3);
      }
      ctx.stroke();
      for (let f = 0; f < 3; f++) {
        const off = 4 + p() * 8;
        ctx.strokeStyle = p() > 0.5 ? `rgba(255,234,188,${0.06 + p() * 0.1})` : `rgba(40,20,7,${0.05 + p() * 0.09})`;
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        if (horizontalOver) {
          ctx.moveTo(x + 2, y + off);
          ctx.lineTo(x + cell - 2, y + off);
        } else {
          ctx.moveTo(x + off, y + 2);
          ctx.lineTo(x + off, y + cell - 2);
        }
        ctx.stroke();
      }
    }
  }
  return texFromCanvas(c, { repeat: [4, 2] });
}

function crateTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  paintWoodTile(ctx, '#a56b2c', 19, 0);
  // Per-plank tone variation so boards read as separate timbers.
  const plankX = [0, 64, 128, 192, 256];
  for (let i = 0; i < 4; i++) {
    const tone = rng(300 + i)();
    ctx.fillStyle = i % 2 ? `rgba(255,214,150,${0.03 + tone * 0.05})` : `rgba(32,14,6,${0.03 + tone * 0.06})`;
    ctx.fillRect(plankX[i], 0, 64, 256);
  }
  const r = rng(3);
  // plank seams
  ctx.strokeStyle = 'rgba(28,13,5,0.5)';
  ctx.lineWidth = 2.4;
  for (const x of [64, 128, 192]) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,214,150,0.14)';
  ctx.lineWidth = 1;
  for (const x of [66, 130, 194]) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(36,17,7,${0.08 + r() * 0.16})`;
    ctx.fillRect(r() * 256, r() * 256, 2 + r() * 22, 1 + r() * 2.2);
  }
  // dark frame + cross brace with a gold-lit inner edge
  ctx.strokeStyle = 'rgba(28,13,5,0.82)';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, 244, 244);
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(12, 12);
  ctx.lineTo(244, 244);
  ctx.moveTo(244, 12);
  ctx.lineTo(12, 244);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(224,169,63,0.3)';
  ctx.lineWidth = 2;
  ctx.strokeRect(13.5, 13.5, 229, 229);
  // iron nails on the corners
  for (const [x, y] of [[26, 26], [230, 26], [26, 230], [230, 230]]) {
    ctx.fillStyle = 'rgba(24,21,23,0.92)';
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(224,169,63,0.58)';
    ctx.beginPath();
    ctx.arc(x - 1.4, y - 1.4, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Stylized-realism polish: recessed seams with chamfered lips, rubbed edges,
  // a faded stencil ring and scuffs from harvest handling.
  const p = rng(3 + 97);
  for (const x of [64, 128, 192]) {
    ctx.strokeStyle = 'rgba(18,8,3,0.4)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x - 4.4, 0);
    ctx.lineTo(x - 4.4, 256);
    ctx.moveTo(x + 4.4, 0);
    ctx.lineTo(x + 4.4, 256);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,224,168,0.26)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 3, 0);
    ctx.lineTo(x + 3, 256);
    ctx.stroke();
  }
  // Worn circular stencil (no lettering) pressed into the center panel.
  ctx.save();
  ctx.translate(128, 128);
  ctx.globalAlpha = 0.16;
  ctx.strokeStyle = '#f0d9a8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#f0d9a8';
  for (const [dx, dy] of [[-9, -8], [0, -12], [9, -8], [-5, 3], [5, 3], [0, 13]]) {
    ctx.beginPath();
    ctx.arc(dx, dy, 5.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Nail drop shadows and board scuffs.
  for (const [x, y] of [[26, 26], [230, 26], [26, 230], [230, 230]]) {
    ctx.fillStyle = 'rgba(12,6,2,0.32)';
    ctx.beginPath();
    ctx.arc(x + 1.6, y + 1.8, 4.6, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 46; i++) {
    const x = p() * 256;
    const y = p() * 256;
    const len = 6 + p() * 26;
    ctx.strokeStyle = p() > 0.5 ? `rgba(36,17,7,${0.08 + p() * 0.12})` : `rgba(255,224,168,${0.05 + p() * 0.08})`;
    ctx.lineWidth = 0.6 + p() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (p() - 0.5) * 4);
    ctx.stroke();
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

// ---------------------------------------------------------------------------
// Procedural PBR maps (T1): deterministic seeded height canvases converted into
// tangent-space normal maps (Sobel gradients) and grayscale ambient occlusion
// derived from cavity heights. Every map is cached per name so materials share
// a single GPU texture and never re-synthesise the height field.
// ---------------------------------------------------------------------------

const NORMAL_MAP_CACHE = new Map();
const AO_MAP_CACHE = new Map();
const HEIGHT_FIELD_CACHE = new Map();

function heightSurfaceFromCanvas(ctx, w, h) {
  const data = ctx.getImageData(0, 0, w, h).data;
  const field = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) field[i] = data[i * 4] / 255;
  return field;
}

function blurHeightField(field, w, h, radius, clamp = false) {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const span = radius * 2 + 1;
  const xi = (x) => (clamp ? (x < 0 ? 0 : x >= w ? w - 1 : x) : ((x % w) + w) % w);
  const yi = (y) => (clamp ? (y < 0 ? 0 : y >= h ? h - 1 : y) : ((y % h) + h) % h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += field[row + xi(x + k)];
      tmp[row + x] = sum / span;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += tmp[yi(y + k) * w + x];
      out[y * w + x] = sum / span;
    }
  }
  return out;
}

/**
 * Tangent-space normal map canvas from a height field. Canvas rows grow
 * downward while canvas textures are flipped by Three's default `flipY`, so the
 * green channel is derived from the row derivative (OpenGL-style +Y up).
 * Wraparound sampling keeps tiling surfaces seamless across the UV seam; the
 * clamp option is used for non-tiling panoramas such as the vineyard mural.
 */
function normalCanvasFromHeight(field, w, h, strength, clamp = false) {
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const xi = (x) => (clamp ? (x < 0 ? 0 : x >= w ? w - 1 : x) : ((x % w) + w) % w);
  const yi = (y) => (clamp ? (y < 0 ? 0 : y >= h ? h - 1 : y) : ((y % h) + h) % h);
  const px = (x, y) => field[yi(y) * w + xi(x)];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = px(x - 1, y - 1), t = px(x, y - 1), tr = px(x + 1, y - 1);
      const l = px(x - 1, y), r = px(x + 1, y);
      const bl = px(x - 1, y + 1), b = px(x, y + 1), br = px(x + 1, y + 1);
      const dx = tr + 2 * r + br - (tl + 2 * l + bl);
      const dy = bl + 2 * b + br - (tl + 2 * t + tr);
      let nx = -dx * strength;
      let ny = dy * strength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      nx *= inv;
      ny *= inv;
      const nz = inv;
      const p = (y * w + x) * 4;
      d[p] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      d[p + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      d[p + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Grayscale AO canvas: crevices (below their blurred surroundings) darken, raised areas stay white. */
function aoCanvasFromHeight(field, w, h, radius, strength, clamp = false) {
  const blurred = blurHeightField(field, w, h, radius, clamp);
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let i = 0; i < w * h; i++) {
    const hv = field[i];
    const cavity = Math.max(0, blurred[i] - hv);
    const low = Math.max(0, 0.55 - hv);
    const occ = Math.min(0.82, cavity * strength + low * 0.45);
    const v = Math.round((1 - occ) * 255);
    const p = i * 4;
    d[p] = v;
    d[p + 1] = v;
    d[p + 2] = v;
    d[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function drawWoodHeight(ctx, w, h, seed, planks = 0) {
  const r = rng(seed);
  // Directional grain fibers flow horizontally, matching the color wood tiles.
  for (let i = 0; i < 150; i++) {
    const y = r() * h;
    const amp = 1 + r() * 3.6;
    const raised = r() > 0.5;
    const a = 0.06 + r() * 0.24;
    ctx.strokeStyle = raised ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    ctx.lineWidth = 0.6 + r() * 2.4;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const yy = y + Math.sin((x / w) * Math.PI * 2 + i) * amp;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // Broad growth-ring bands give the grain visible rise and fall.
  for (let i = 0; i < 10; i++) {
    const y = r() * h;
    const bandAmp = 4 + r() * 4;
    ctx.strokeStyle = r() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.09)';
    ctx.lineWidth = 6 + r() * 14;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 12) {
      const yy = y + Math.sin((x / w) * Math.PI * 2 * 1.3 + i * 1.7) * bandAmp;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // Fine pores and short rays.
  for (let i = 0; i < 220; i++) {
    const x = r() * w;
    const y = r() * h;
    const len = 4 + r() * 20;
    ctx.strokeStyle = r() > 0.5 ? `rgba(0,0,0,${0.1 + r() * 0.22})` : `rgba(255,255,255,${0.08 + r() * 0.16})`;
    ctx.lineWidth = 0.5 + r() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (r() - 0.5) * 2.4);
    ctx.stroke();
  }
  // Knots: alternating raised/recessed growth rings with a sunken dark heart.
  for (let i = 0; i < 4; i++) {
    const x = r() * w;
    const y = r() * h;
    const rings = 3 + ((r() * 2) | 0);
    for (let k = rings; k > 0; k--) {
      const rr = k * 5.2;
      ctx.strokeStyle = k % 2 ? `rgba(255,255,255,${0.2 - k * 0.03})` : `rgba(0,0,0,${0.3 - k * 0.04})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(x, y, rr, rr * 0.6, 0.35, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(x, y, 5, 3.2, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(x, y - 1.4, 7.4, 4.6, 0.35, Math.PI * 0.1, Math.PI * 1.05);
    ctx.stroke();
  }
  // Plank seams (woodLight) and micro surface noise.
  if (planks > 0) {
    for (let i = 1; i <= planks; i++) {
      const y = (h / (planks + 1)) * i;
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y + 3.4);
      ctx.lineTo(w, y + 3.4);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, y - 4.2);
      ctx.lineTo(w, y - 4.2);
      ctx.stroke();
    }
  }
  for (let i = 0; i < 420; i++) {
    const x = r() * w;
    const y = r() * h;
    const s = 0.4 + r() * 1.2;
    ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${0.05 + r() * 0.12})` : `rgba(0,0,0,${0.05 + r() * 0.14})`;
    ctx.beginPath();
    ctx.arc(x, y, s, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBarrelHeight(ctx, w, h, seed) {
  const r = rng(seed);
  const staveWidth = w / 16;
  const count = 16;
  // Vertical staves: curved profile across each stave with recessed joints.
  for (let i = 0; i < count; i++) {
    const x = i * staveWidth;
    const base = 132 + Math.floor(r() * 18);
    const g = ctx.createLinearGradient(x, 0, x + staveWidth, 0);
    g.addColorStop(0, 'rgb(62,62,62)');
    g.addColorStop(0.12, `rgb(${base - 22},${base - 22},${base - 22})`);
    g.addColorStop(0.32, `rgb(${base + 16},${base + 16},${base + 16})`);
    g.addColorStop(0.62, `rgb(${base + 4},${base + 4},${base + 4})`);
    g.addColorStop(0.88, `rgb(${base - 26},${base - 26},${base - 26})`);
    g.addColorStop(1, 'rgb(54,54,54)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, staveWidth, h);
    // Long vertical grain fibers along the stave (never horizontal bands).
    for (let grain = 0; grain < 16; grain++) {
      const gx = x + 1.5 + r() * (staveWidth - 3);
      const amp = 0.3 + r() * 0.9;
      const freq = 0.015 + r() * 0.02;
      const phase = r() * Math.PI * 2;
      const raised = r() > 0.52;
      ctx.strokeStyle = raised ? `rgba(255,255,255,${0.1 + r() * 0.18})` : `rgba(0,0,0,${0.12 + r() * 0.22})`;
      ctx.lineWidth = 0.45 + r() * 0.9;
      ctx.beginPath();
      for (let y = 0; y <= h; y += 16) {
        const xx = gx + Math.sin(y * freq + phase) * amp;
        if (y === 0) ctx.moveTo(xx, y);
        else ctx.lineTo(xx, y);
      }
      ctx.stroke();
    }
    // Occasional stave knot with raised/ringed relief.
    if (i % 5 === 2) {
      const kx = x + staveWidth * 0.5;
      const ky = h * (0.2 + r() * 0.6);
      for (let k = 3; k > 0; k--) {
        ctx.strokeStyle = k % 2 ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(kx, ky, k * 3, k * 4.2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.36)';
      ctx.beginPath();
      ctx.ellipse(kx, ky, 2.4, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Narrow recessed joints with soft chamfer shoulders on both flanks.
  for (let i = 0; i <= count; i++) {
    const x = i * staveWidth;
    ctx.strokeStyle = 'rgba(0,0,0,0.78)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 2.4, 0);
    ctx.lineTo(x + 2.4, h);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 2.2, 0);
    ctx.lineTo(x - 2.2, h);
    ctx.stroke();
  }
  // Fine pores aligned with the grain.
  for (let i = 0; i < 90; i++) {
    const x = r() * w;
    const y = r() * h;
    ctx.strokeStyle = r() > 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 0.5 + r() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (r() - 0.5) * 1.2, y + 3 + r() * 8);
    ctx.stroke();
  }
}

function drawCorkHeight(ctx, w, h, seed) {
  const r = rng(seed);
  ctx.fillStyle = 'rgb(140,140,140)';
  ctx.fillRect(0, 0, w, h);
  // Small granulated cork plates give subtle cellular relief instead of smears.
  for (let i = 0; i < 520; i++) {
    const x = r() * w;
    const y = r() * h;
    const rx = 0.8 + r() * 1.6;
    const ry = 1 + r() * 2;
    const rot = (r() - 0.5) * 0.4;
    const style =
      r() > 0.5
        ? `rgba(255,255,255,${0.02 + r() * 0.04})`
        : `rgba(0,0,0,${0.02 + r() * 0.04})`;
    wrappedTile(w, h, x, y, (px, py) => {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.fillStyle = style;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }
  // Cellular pores: fine sunken cavities with a subtle raised rim and core.
  for (let i = 0; i < 1100; i++) {
    const x = r() * w;
    const y = r() * h;
    const srx = 0.35 + r() * 0.7;
    const sry = srx * (1.1 + r() * 0.9);
    const rot = (r() - 0.5) * 0.4;
    const rim = `rgba(255,255,255,${0.14 + r() * 0.18})`;
    const cavity = `rgba(0,0,0,${0.28 + r() * 0.24})`;
    wrappedTile(w, h, x, y, (px, py) => {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.strokeStyle = rim;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.ellipse(0, 0, srx + 0.5, sry + 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = cavity;
      ctx.beginPath();
      ctx.ellipse(0, 0, srx, sry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath();
      ctx.ellipse(0, 0, srx * 0.55, sry * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }
  // Vertical lenticel grooves follow the cork grain along the stopper axis.
  for (let i = 0; i < 12; i++) {
    const x = r() * w;
    const y = r() * h;
    const len = 5 + r() * 8;
    const bow = (r() - 0.5) * 3;
    wrappedTile(w, h, x, y, (px, py) => {
      ctx.strokeStyle = 'rgba(0,0,0,0.42)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(px - bow, py - len / 2);
      ctx.quadraticCurveTo(px + bow, py, px + bow, py + len / 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.24)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(px - bow + 1.2, py - len / 2);
      ctx.quadraticCurveTo(px + bow + 1.2, py, px + bow + 1.2, py + len / 2);
      ctx.stroke();
    });
  }
}

function drawCrateHeight(ctx, w, h, seed) {
  drawWoodHeight(ctx, w, h, seed, 0);
  const r = rng(seed + 71);
  // Vertical plank seams aligned with the crate color seams (x = 64/128/192).
  for (const x of [w * 0.25, w * 0.5, w * 0.75]) {
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x + 3.4, 0);
    ctx.lineTo(x + 3.4, h);
    ctx.moveTo(x - 3.2, 0);
    ctx.lineTo(x - 3.2, h);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(x - 5, 0);
    ctx.lineTo(x - 5, h);
    ctx.stroke();
  }
  // Raised frame rails with recessed inner shadow.
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, w - 12, h - 12);
  ctx.strokeStyle = 'rgba(0,0,0,0.58)';
  ctx.lineWidth = 3;
  ctx.strokeRect(12.5, 12.5, w - 25, h - 25);
  // Raised cross braces with shadow edges.
  for (const [x0, x1] of [[12, w - 12], [w - 12, 12]]) {
    ctx.strokeStyle = 'rgba(255,255,255,0.26)';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(x0, 12);
    ctx.lineTo(x1, h - 12);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x0 + 6, 12);
    ctx.lineTo(x1 + 6, h - 12);
    ctx.stroke();
  }
  // Stencil ring pressed into the center panel.
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.5, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.5, 36, 0, Math.PI * 2);
  ctx.stroke();
  // Nail heads: raised with a sunken collar.
  for (const [x, y] of [[26, 26], [w - 26, 26], [26, h - 26], [w - 26, h - 26]]) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.arc(x, y, 6.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Scuffs and gouges.
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = r() > 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 0.7 + r() * 1.4;
    const x = r() * w;
    const y = r() * h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 4 + r() * 20, y + (r() - 0.5) * 5);
    ctx.stroke();
  }
}

function drawWeaveHeight(ctx, w, h, seed) {
  const r = rng(seed);
  const cell = 16;
  const cols = Math.round(w / cell);
  const rows = Math.round(h / cell);
  // Deep gaps between reeds.
  ctx.fillStyle = 'rgb(58,58,58)';
  ctx.fillRect(0, 0, w, h);
  // Vertical reeds: cylindrical profile across each strand.
  for (let cx = 0; cx < cols; cx++) {
    const x = cx * cell;
    const g = ctx.createLinearGradient(x, 0, x + cell, 0);
    g.addColorStop(0, 'rgb(72,72,72)');
    g.addColorStop(0.2, 'rgb(132,132,132)');
    g.addColorStop(0.5, 'rgb(196,196,196)');
    g.addColorStop(0.8, 'rgb(128,128,128)');
    g.addColorStop(1, 'rgb(64,64,64)');
    ctx.fillStyle = g;
    ctx.fillRect(x + 1, 0, cell - 2, h);
  }
  // Horizontal reeds interleave over the vertical ones in an alternating weave.
  for (let cy = 0; cy < rows; cy++) {
    const y = cy * cell;
    for (let cx = 0; cx < cols; cx++) {
      if (((cx + cy) & 1) !== 0) continue;
      const x = cx * cell;
      const g = ctx.createLinearGradient(0, y, 0, y + cell);
      g.addColorStop(0, 'rgb(66,66,66)');
      g.addColorStop(0.18, 'rgb(150,150,150)');
      g.addColorStop(0.5, 'rgb(214,214,214)');
      g.addColorStop(0.82, 'rgb(146,146,146)');
      g.addColorStop(1, 'rgb(60,60,60)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y + 1, cell, cell - 2);
      // Dark contact shadow where the strand tucks under its neighbor.
      const shade = ctx.createLinearGradient(x, 0, x + cell, 0);
      shade.addColorStop(0, 'rgba(0,0,0,0.55)');
      shade.addColorStop(0.2, 'rgba(0,0,0,0)');
      shade.addColorStop(0.8, 'rgba(0,0,0,0)');
      shade.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = shade;
      ctx.fillRect(x, y + 1, cell, cell - 2);
      // Reed fiber striations along the horizontal strand.
      for (let f = 1; f < 5; f++) {
        const fy = y + 2 + f * 3.2;
        ctx.strokeStyle = f % 2 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.2)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(x + 1, fy);
        ctx.lineTo(x + cell - 1, fy);
        ctx.stroke();
      }
    }
  }
  // Striations and tuck shadows along the exposed vertical reeds.
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      if (((cx + cy) & 1) === 0) continue;
      const x = cx * cell;
      const y = cy * cell;
      for (let f = 1; f < 5; f++) {
        const fx = x + 2 + f * 3.2;
        ctx.strokeStyle = f % 2 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.2)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(fx, y + 1);
        ctx.lineTo(fx, y + cell - 1);
        ctx.stroke();
      }
      const shade = ctx.createLinearGradient(0, y, 0, y + cell);
      shade.addColorStop(0, 'rgba(0,0,0,0.55)');
      shade.addColorStop(0.22, 'rgba(0,0,0,0)');
      shade.addColorStop(0.78, 'rgba(0,0,0,0)');
      shade.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = shade;
      ctx.fillRect(x + 1, y, cell - 2, cell);
    }
  }
  // Subtle per-strand height jitter so repeated reeds are not identical.
  for (let i = 0; i < 60; i++) {
    const cx = ((r() * cols) | 0) * cell;
    const cy = ((r() * rows) | 0) * cell;
    ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${0.04 + r() * 0.06})` : `rgba(0,0,0,${0.04 + r() * 0.06})`;
    ctx.fillRect(cx + 2, cy + 2, cell - 4, cell - 4);
  }
}

function drawStoneHeight(ctx, w, h, seed) {
  const r = rng(seed);
  // Broad mineral clouds create medium-scale undulation.
  for (let i = 0; i < 26; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = 8 + r() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const raised = r() > 0.5;
    g.addColorStop(0, raised ? `rgba(255,255,255,${0.08 + r() * 0.12})` : `rgba(0,0,0,${0.08 + r() * 0.12})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // Crystalline granite grains: mixed bright quartz and dark mica flecks.
  for (let i = 0; i < 1400; i++) {
    const x = r() * w;
    const y = r() * h;
    const s = 0.4 + r() * 1.1;
    ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${0.14 + r() * 0.32})` : `rgba(0,0,0,${0.14 + r() * 0.34})`;
    ctx.beginPath();
    ctx.arc(x, y, s, 0, Math.PI * 2);
    ctx.fill();
  }
  // Pitted pores: recessed cavities with a light rim on the lower lip.
  for (let i = 0; i < 180; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = 1.1 + r() * 3.4;
    const pit = ctx.createRadialGradient(x, y, 0, x, y, rad);
    pit.addColorStop(0, 'rgba(0,0,0,0.66)');
    pit.addColorStop(0.62, 'rgba(0,0,0,0.34)');
    pit.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pit;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${0.16 + r() * 0.22})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(x, y, rad + 0.8, Math.PI * 0.1, Math.PI * 0.9);
    ctx.stroke();
  }
  // A few hairline cracks.
  for (let i = 0; i < 6; i++) {
    ctx.strokeStyle = 'rgba(0,0,0,0.42)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    let x = r() * w;
    let y = r() * h;
    ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (r() - 0.5) * 26;
      y += (r() - 0.5) * 26;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function drawMarbleHeight(ctx, w, h, seed) {
  const r = rng(seed);
  // Satin-polished base with soft mineral clouds.
  for (let i = 0; i < 16; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = 30 + r() * 78;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, r() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // Soft veins: wide shallow trough with a raised crystalline ridge.
  for (let i = 0; i < 30; i++) {
    const pts = [];
    let x = r() * w;
    let y = r() * h;
    pts.push([x, y]);
    for (let k = 0; k < 6; k++) {
      x += (r() - 0.5) * 130;
      y += (r() - 0.5) * 130;
      pts.push([x, y]);
    }
    const segs = [];
    for (let k = 1; k < pts.length; k++) {
      const [px, py] = pts[k - 1];
      const [nx, ny] = pts[k];
      segs.push([(px + nx) / 2 + (r() - 0.5) * 44, (py + ny) / 2 + (r() - 0.5) * 44, nx, ny]);
    }
    const trace = (width, style) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const [cx, cy, nx, ny] of segs) ctx.quadraticCurveTo(cx, cy, nx, ny);
      ctx.stroke();
    };
    trace(6 + r() * 8, 'rgba(0,0,0,0.1)');
    trace(2.4 + r() * 2.2, `rgba(255,255,255,${0.16 + r() * 0.2})`);
    trace(0.8, 'rgba(0,0,0,0.16)');
  }
  // Hairline fissures.
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(0,0,0,${0.1 + r() * 0.12})`;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    let x = r() * w;
    let y = r() * h;
    ctx.moveTo(x, y);
    for (let k = 0; k < 3; k++) {
      x += (r() - 0.5) * 60;
      y += (r() - 0.5) * 60;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function drawLeafHeight(ctx, w, h, seed) {
  const r = rng(seed);
  // Gently quilted blade cells between the veins.
  for (let i = 0; i < 700; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = 2 + r() * 8;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const raised = r() > 0.5;
    g.addColorStop(0, raised ? `rgba(255,255,255,${0.06 + r() * 0.1})` : `rgba(0,0,0,${0.05 + r() * 0.09})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineCap = 'round';
  // Midrib: broad raised spine with a crisp crest and dark flanking groove.
  const midPath = () => {
    ctx.beginPath();
    ctx.moveTo(128, 252);
    ctx.quadraticCurveTo(121, 130, 128, 4);
  };
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 11;
  midPath();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = 7;
  midPath();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.62)';
  ctx.lineWidth = 2.6;
  midPath();
  ctx.stroke();
  // Side veins: shallow valleys with a raised center ridge, matching the color layout.
  for (let i = 1; i <= 8; i++) {
    const y = 232 - i * 25;
    const t = y / 256;
    const reach = 92 * Math.sin(Math.PI * t) ** 0.78;
    for (const side of [-1, 1]) {
      const midX = 128 + side * reach * 0.48;
      const endX = 128 + side * reach;
      const endY = y - 18;
      const vein = () => {
        ctx.beginPath();
        ctx.moveTo(128, y + 12);
        ctx.quadraticCurveTo(midX, y + 5, endX, endY);
      };
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 5.2;
      vein();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.34)';
      ctx.lineWidth = 2.6;
      vein();
      ctx.stroke();
      // Tiny tertiary veinlets branching off each side vein.
      for (let k = 1; k <= 3; k++) {
        const f = k / 4;
        const bx = 128 + (endX - 128) * f;
        const by = y + 12 + (endY - (y + 12)) * f + 3;
        ctx.strokeStyle = `rgba(255,255,255,${0.12 + r() * 0.08})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + side * (10 + r() * 12), by - 6 - r() * 8);
        ctx.stroke();
      }
    }
  }
  // Waxy marginal roll: slightly raised towards the outer edge.
  const edge = ctx.createLinearGradient(0, 0, w, 0);
  edge.addColorStop(0, 'rgba(255,255,255,0.16)');
  edge.addColorStop(0.06, 'rgba(255,255,255,0)');
  edge.addColorStop(0.94, 'rgba(255,255,255,0)');
  edge.addColorStop(1, 'rgba(255,255,255,0.16)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);
}

function drawFruitHeight(ctx, w, h, seed) {
  const r = rng(seed);
  // Broad soft wobble in the skin.
  for (let i = 0; i < 22; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = 16 + r() * 46;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, r() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine skin cell bumps.
  for (let i = 0; i < 3200; i++) {
    const x = r() * w;
    const y = r() * h;
    const s = 0.4 + r() * 1.1;
    const rot = r() * Math.PI;
    ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${0.08 + r() * 0.14})` : `rgba(0,0,0,${0.07 + r() * 0.13})`;
    ctx.beginPath();
    ctx.ellipse(x, y, s * 1.25, s, rot, 0, Math.PI * 2);
    ctx.fill();
  }
  // Lenticel pits with subtle light rims.
  for (let i = 0; i < 220; i++) {
    const x = r() * w;
    const y = r() * h;
    const s = 0.7 + r() * 1.4;
    const rot = r() * Math.PI;
    ctx.fillStyle = `rgba(0,0,0,${0.22 + r() * 0.2})`;
    ctx.beginPath();
    ctx.ellipse(x, y, s * 1.4, s * 0.8, rot, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${0.14 + r() * 0.16})`;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.ellipse(x, y, s * 1.6, s, 0, Math.PI * 0.1, Math.PI * 0.95);
    ctx.stroke();
  }
}

function drawVineyardHeight(ctx, w, h, seed) {
  const r = rng(seed);
  // Soft horizon cloud band above the hills; the sky itself stays flat.
  for (let i = 0; i < 18; i++) {
    const x = r() * w;
    const y = 360 + r() * 130;
    const rad = 40 + r() * 110;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, r() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rad, rad * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Raised hill silhouettes.
  const drawHill = (points) => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fill();
  };
  drawHill([[0, 618], [70, 540], [140, 588], [230, 500], [310, 583], [390, 520], [470, 588], [w, 560]]);
  // Soil bed under the vineyard rows.
  ctx.fillStyle = 'rgba(0,0,0,0.24)';
  ctx.fillRect(0, 630, w, h - 630);
  // Vineyard rows: raised vine bands alternating with hollow soil furrows.
  const rows = 14;
  for (let row = 0; row < rows; row++) {
    const t = row / (rows - 1);
    const y = 640 + Math.pow(t, 1.6) * 128;
    const thick = 2.4 + t * 13;
    const strokeRow = (width, style, offset) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const k = (x - 256) / 256;
        const yy = y + t * 6 + Math.sin(k * 1.9 + row * 0.7) * 3 + offset;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    };
    strokeRow(thick + 8 + t * 8, 'rgba(0,0,0,0.3)', 0);
    strokeRow(thick, 'rgba(255,255,255,0.34)', 0);
    strokeRow(Math.max(1.2, thick * 0.34), 'rgba(255,255,255,0.28)', -thick * 0.2);
    // Vine crowns along the row.
    for (let i = 0; i < 12; i++) {
      const x = r() * w;
      const s = 1.4 + t * 3.6;
      ctx.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.2})`;
      ctx.beginPath();
      ctx.ellipse(x, y + t * 6 + (r() - 0.5) * 6, s * 1.8, s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Soil clods and furrow texture below the rows.
  for (let i = 0; i < 900; i++) {
    const x = r() * w;
    const y = 600 + r() * (h - 600);
    const s = 0.6 + r() * 2.6;
    ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${0.06 + r() * 0.12})` : `rgba(0,0,0,${0.08 + r() * 0.16})`;
    ctx.beginPath();
    ctx.ellipse(x, y, s * 1.6, s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Supported procedural names for buildNormalMap/buildAoMap with per-surface
// synthesis settings (resolution matches each color canvas, never larger).
const HEIGHT_MAPS = {
  wood: { width: 256, height: 256, normalStrength: 2.4, aoRadius: 6, aoStrength: 2.8, draw: (ctx, w, h) => drawWoodHeight(ctx, w, h, 101, 0) },
  woodLight: { width: 256, height: 256, normalStrength: 2.4, aoRadius: 6, aoStrength: 2.8, draw: (ctx, w, h) => drawWoodHeight(ctx, w, h, 113, 2) },
  woodDark: { width: 256, height: 256, normalStrength: 2.5, aoRadius: 6, aoStrength: 2.9, draw: (ctx, w, h) => drawWoodHeight(ctx, w, h, 127, 0) },
  barrel: { width: 256, height: 256, normalStrength: 2.6, aoRadius: 7, aoStrength: 3.0, repeat: [2, 1], draw: (ctx, w, h) => drawBarrelHeight(ctx, w, h, 312) },
  cork: { width: 128, height: 128, normalStrength: 0.85, aoRadius: 2, aoStrength: 1.9, repeat: [2, 1], draw: (ctx, w, h) => drawCorkHeight(ctx, w, h, 77) },
  crate: { width: 256, height: 256, normalStrength: 2.8, aoRadius: 6, aoStrength: 3.0, draw: (ctx, w, h) => drawCrateHeight(ctx, w, h, 419) },
  weave: { width: 128, height: 128, normalStrength: 1.6, aoRadius: 4, aoStrength: 2.8, draw: (ctx, w, h) => drawWeaveHeight(ctx, w, h, 521) },
  stone: { width: 128, height: 128, normalStrength: 1.3, aoRadius: 4, aoStrength: 2.8, draw: (ctx, w, h) => drawStoneHeight(ctx, w, h, 813) },
  marble: { width: 256, height: 256, normalStrength: 1.1, aoRadius: 8, aoStrength: 2.0, draw: (ctx, w, h) => drawMarbleHeight(ctx, w, h, 31) },
  leaf: { width: 256, height: 256, normalStrength: 2.0, aoRadius: 6, aoStrength: 2.4, draw: (ctx, w, h) => drawLeafHeight(ctx, w, h, 233) },
  fruit: { width: 256, height: 256, normalStrength: 1.5, aoRadius: 4, aoStrength: 2.0, draw: (ctx, w, h) => drawFruitHeight(ctx, w, h, 681) },
  vineyard: { width: 512, height: 768, normalStrength: 2.0, aoRadius: 10, aoStrength: 2.4, clamp: true, draw: (ctx, w, h) => drawVineyardHeight(ctx, w, h, 5) },
};

function heightFieldFor(name) {
  if (HEIGHT_FIELD_CACHE.has(name)) return HEIGHT_FIELD_CACHE.get(name);
  const spec = HEIGHT_MAPS[name];
  const [c, ctx] = makeCanvas(spec.width, spec.height);
  ctx.fillStyle = 'rgb(128,128,128)';
  ctx.fillRect(0, 0, spec.width, spec.height);
  spec.draw(ctx, spec.width, spec.height);
  const field = heightSurfaceFromCanvas(ctx, spec.width, spec.height);
  HEIGHT_FIELD_CACHE.set(name, field);
  return field;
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
  barrel: () => barrelTexture(),
  leaf: () => leafTexture(),
  fruit: () => fruitTexture(),
  fruitFlesh: () => fruitFleshTexture(),
  stone: () => stoneTexture(),
  cork: () => corkTexture(),
  labelReserva: () => labelTexture({ title: 'ENCUENTRO', subtitle: 'Tinto · Vino a Rodríguez', year: 'RESERVA 2026', accent: '#b3123f', kind: 'tinto' }),
  labelBlanco: () => labelTexture({ title: 'LA VENDIMIA', subtitle: 'Blanco · Vino a Rodríguez', year: 'COSECHA TARDÍA', accent: '#d19a2c', kind: 'blanco' }),
  labelGranReserva: () => labelTexture({ title: 'SELLO DE LA FERIA', subtitle: 'Edición dorada · Vino a Rodríguez', year: 'GRAN RESERVA', accent: '#e0a93f', kind: 'oro' }),
  labelMercado: () => labelTexture({ title: 'VINO AL MERCADO', subtitle: 'Joven · Vino a Rodríguez', year: 'EDICIÓN FERIA', accent: '#b3123f', kind: 'tinto' }),
  labelMorfi: () => labelTexture({ title: 'VINO LA MORFI', subtitle: 'Para maridar · Vino a Rodríguez', year: 'EDICIÓN ESPECIAL', accent: '#4c8a38', kind: 'blanco' }),
  cardBack: () => cardBackTexture(),
  cardFace: () => cardFaceTexture(),
  vineyard: () => vineyardTexture(),
  feria: () => feriaTexture(),
  menuSky: () => menuSkyTexture(),
  menuMoon: () => menuMoonTexture(),
  menuRay: () => menuRayTexture(),
  menuHillsFar: () => menuHillsFarTexture(),
  menuHillsNear: () => menuHillsNearTexture(),
  menuFeria: () => menuFeriaTexture(),
  menuBanner: () => menuBannerTexture(),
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

/**
 * Cached tangent-space normal map for a supported procedural surface.
 * Generated from a seeded height field (linear data, tiled, anisotropy 4).
 * Supported names: wood, woodLight, woodDark, barrel, cork, crate, weave,
 * stone, marble, leaf, fruit, vineyard.
 */
export function buildNormalMap(name) {
  if (!Object.prototype.hasOwnProperty.call(HEIGHT_MAPS, name)) {
    throw new Error(`Textura procedural desconocida: ${name}`);
  }
  if (!NORMAL_MAP_CACHE.has(name)) {
    const spec = HEIGHT_MAPS[name];
    const field = heightFieldFor(name);
    const canvas = normalCanvasFromHeight(field, spec.width, spec.height, spec.normalStrength, spec.clamp === true);
    // Linear data: normal maps must never receive sRGB encoding.
    const map = texFromCanvas(canvas, { srgb: false });
    if (spec.repeat) map.repeat.set(spec.repeat[0], spec.repeat[1]);
    NORMAL_MAP_CACHE.set(name, map);
  }
  return NORMAL_MAP_CACHE.get(name);
}

/**
 * Cached grayscale ambient occlusion map for a supported procedural surface.
 * Crevice/cavity heights darken while raised areas stay near white (linear data).
 */
export function buildAoMap(name) {
  if (!Object.prototype.hasOwnProperty.call(HEIGHT_MAPS, name)) {
    throw new Error(`Textura procedural desconocida: ${name}`);
  }
  if (!AO_MAP_CACHE.has(name)) {
    const spec = HEIGHT_MAPS[name];
    const field = heightFieldFor(name);
    const canvas = aoCanvasFromHeight(field, spec.width, spec.height, spec.aoRadius, spec.aoStrength, spec.clamp === true);
    const map = texFromCanvas(canvas, { srgb: false });
    if (spec.repeat) map.repeat.set(spec.repeat[0], spec.repeat[1]);
    AO_MAP_CACHE.set(name, map);
  }
  return AO_MAP_CACHE.get(name);
}
