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
  uvaTinta: 0x7d173f,
  uvaMalbec: 0x571037,
  uvaBlanca: 0xd3df75,
  uvaTorrontes: 0xf2df85,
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

function woodTexture(base, grain, plank = 0) {
  const [c, ctx] = makeCanvas(256, 256);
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
  for (let i = 0; i < 4; i++) {
    const x = r() * 256;
    const y = r() * 256;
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
  return texFromCanvas(c);
}

function corkTexture() {
  const [c, ctx] = makeCanvas(128, 128);
  const r = rng(77);
  ctx.fillStyle = '#cfa25e';
  ctx.fillRect(0, 0, 128, 128);
  // Warm top light / darker base so stamped corks have volume.
  const shade = ctx.createLinearGradient(0, 0, 0, 128);
  shade.addColorStop(0, 'rgba(255,224,166,0.16)');
  shade.addColorStop(0.55, 'rgba(255,224,166,0)');
  shade.addColorStop(1, 'rgba(66,38,14,0.26)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1200; i++) {
    const x = r() * 128;
    const y = r() * 128;
    const s = 0.6 + r() * 2.2;
    ctx.fillStyle = r() > 0.48 ? `rgba(72,42,16,${0.16 + r() * 0.4})` : `rgba(250,224,172,${0.1 + r() * 0.28})`;
    ctx.beginPath();
    ctx.ellipse(x, y, s, s * 1.6, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Long lenticel cracks for the porous cork surface.
  for (let i = 0; i < 36; i++) {
    const x = r() * 128;
    const y = r() * 128;
    ctx.strokeStyle = `rgba(70,40,15,${0.16 + r() * 0.2})`;
    ctx.lineWidth = 0.6 + r() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (r() - 0.5) * 22, y + (r() - 0.5) * 6);
    ctx.stroke();
  }
  return texFromCanvas(c, { repeat: [2, 1] });
}

function barrelTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  const r = rng(312);
  ctx.fillStyle = '#79502b';
  ctx.fillRect(0, 0, 256, 256);
  // Circumferential UVs become full-height oak staves with dark, narrow joints.
  const staveWidth = 16;
  for (let i = 0; i < 16; i++) {
    const x = i * staveWidth;
    const tone = 108 + Math.floor(r() * 30);
    const stave = ctx.createLinearGradient(x, 0, x + staveWidth, 0);
    stave.addColorStop(0, `rgb(${tone - 34},${tone - 56},${tone - 76})`);
    stave.addColorStop(0.18, `rgb(${tone},${tone - 27},${tone - 48})`);
    stave.addColorStop(0.72, `rgb(${tone - 8},${tone - 34},${tone - 54})`);
    stave.addColorStop(1, `rgb(${tone - 40},${tone - 61},${tone - 80})`);
    ctx.fillStyle = stave;
    ctx.fillRect(x, 0, staveWidth, 256);
    for (let grain = 0; grain < 9; grain++) {
      const gx = x + 2 + r() * 12;
      ctx.strokeStyle = r() > 0.55 ? `rgba(36,18,8,${0.08 + r() * 0.12})` : `rgba(255,211,148,${0.05 + r() * 0.1})`;
      ctx.lineWidth = 0.5 + r() * 1.1;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(gx + (r() - 0.5) * 3, 84, gx + (r() - 0.5) * 4, 170, gx + (r() - 0.5) * 3, 256);
      ctx.stroke();
    }
  }
  // Shared dark joints meet at the texture wrap, so the stave pattern tiles cleanly.
  for (let x = 0; x <= 256; x += staveWidth) {
    ctx.strokeStyle = 'rgba(31,15,7,0.72)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(226,177,112,0.16)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x + 2, 0);
    ctx.lineTo(x + 2, 256);
    ctx.stroke();
  }
  // Subtle end-grain marks and scuffs sit between the metal hoops.
  for (let i = 0; i < 90; i++) {
    const x = r() * 256;
    const y = r() * 256;
    ctx.strokeStyle = r() > 0.5 ? 'rgba(32,16,8,0.15)' : 'rgba(255,218,156,0.1)';
    ctx.lineWidth = 0.6 + r() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (r() - 0.5) * 8, y + 3 + r() * 12);
    ctx.stroke();
  }
  const shade = ctx.createLinearGradient(0, 0, 0, 256);
  shade.addColorStop(0, 'rgba(255,220,160,0.12)');
  shade.addColorStop(0.5, 'rgba(255,220,160,0)');
  shade.addColorStop(1, 'rgba(22,9,3,0.22)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 256, 256);
  return texFromCanvas(c);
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
  ctx.strokeStyle = 'rgba(88,112,49,0.46)';
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  ctx.moveTo(128, 250);
  ctx.quadraticCurveTo(121, 130, 128, 6);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,248,203,0.62)';
  ctx.lineWidth = 1;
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
      ctx.strokeStyle = 'rgba(91,116,48,0.28)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(128, y + 12);
      ctx.quadraticCurveTo(midX, y + 5, endX, endY);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,246,202,0.38)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(129, y + 12);
      ctx.lineTo(endX, endY - 1);
      ctx.stroke();
    }
  }
  // A faint waxy sheen sits between veins instead of bleaching the leaf color.
  const sheen = ctx.createLinearGradient(35, 40, 220, 210);
  sheen.addColorStop(0, 'rgba(255,255,234,0.2)');
  sheen.addColorStop(0.5, 'rgba(255,255,234,0)');
  sheen.addColorStop(1, 'rgba(49,75,27,0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 256, 256);
  return texFromCanvas(c);
}

function fruitTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  const r = rng(681);
  const skin = ctx.createRadialGradient(82, 58, 12, 128, 128, 210);
  skin.addColorStop(0, '#fffdf0');
  skin.addColorStop(0.62, '#f7f0dc');
  skin.addColorStop(1, '#e8dfc7');
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, 256, 256);
  // Tiny lenticels and soft blush flecks reveal fruit skin without muddying its hue.
  for (let i = 0; i < 620; i++) {
    const x = r() * 256;
    const y = r() * 256;
    const size = 0.45 + r() * 1.6;
    ctx.fillStyle = r() > 0.55 ? `rgba(132,87,38,${0.035 + r() * 0.075})` : `rgba(255,203,105,${0.035 + r() * 0.07})`;
    ctx.beginPath();
    ctx.ellipse(x, y, size * 1.4, size * 0.7, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 18; i++) {
    const x = r() * 256;
    const y = r() * 256;
    ctx.strokeStyle = `rgba(173,104,48,${0.025 + r() * 0.035})`;
    ctx.lineWidth = 0.6 + r() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 8, y + (r() - 0.5) * 8, x + 18, y + (r() - 0.5) * 10);
    ctx.stroke();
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
  // borders: vivid magenta outer, rich amber-gold inner double line
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 240, 240);
  ctx.strokeStyle = '#e0a93f';
  ctx.lineWidth = 2.4;
  ctx.strokeRect(17.5, 17.5, 221, 221);
  ctx.strokeStyle = 'rgba(224,169,63,0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(23.5, 23.5, 209, 209);
  // gold corner diamonds
  ctx.fillStyle = '#e0a93f';
  for (const [x, y] of [[17, 17], [239, 17], [17, 239], [239, 239]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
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
  return texFromCanvas(c, { repeat: [1, 1], wrap: THREE.ClampToEdgeWrapping });
}

function cardBackTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 100, 14, 128, 128, 190);
  g.addColorStop(0, '#d01c52');
  g.addColorStop(0.45, '#a8133c');
  g.addColorStop(0.82, '#690d24');
  g.addColorStop(1, '#3d0918');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // gold double border + cream inner line
  ctx.strokeStyle = '#e0a93f';
  ctx.lineWidth = 5.5;
  roundRect(ctx, 11, 11, 234, 234, 22);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(244,233,212,0.6)';
  ctx.lineWidth = 1.6;
  roundRect(ctx, 21, 21, 214, 214, 16);
  ctx.stroke();
  // dot lattice (festival flyer feel)
  ctx.fillStyle = 'rgba(224,169,63,0.26)';
  for (let y = 36; y < 226; y += 19) {
    for (let x = 36 + ((y / 19) % 2) * 9.5; x < 226; x += 19) {
      ctx.beginPath();
      ctx.arc(x, y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // cream medallion with VR monogram
  ctx.fillStyle = '#f4e9d4';
  ctx.beginPath();
  ctx.arc(128, 116, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e0a93f';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(128, 116, 58, 0, Math.PI * 2);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = 'bold 62px Georgia, "Times New Roman", serif';
  ctx.fillStyle = '#a8133c';
  ctx.fillText('V', 106, 134);
  ctx.fillStyle = '#e0a93f';
  ctx.fillText('R', 152, 138);
  // swoosh over the monogram
  ctx.strokeStyle = '#a8133c';
  ctx.lineWidth = 5;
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
  // soft gloss across the upper-left corner
  const gloss = ctx.createLinearGradient(0, 16, 190, 140);
  gloss.addColorStop(0, 'rgba(255,238,214,0.22)');
  gloss.addColorStop(1, 'rgba(255,238,214,0)');
  ctx.save();
  roundRect(ctx, 11, 11, 234, 234, 22);
  ctx.clip();
  ctx.fillStyle = gloss;
  ctx.fillRect(0, 0, 256, 140);
  ctx.restore();
  return texFromCanvas(c);
}

function cardFaceTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  const paper = ctx.createRadialGradient(128, 100, 16, 128, 128, 190);
  paper.addColorStop(0, '#fbf4e5');
  paper.addColorStop(0.62, '#f4e8d2');
  paper.addColorStop(1, '#e3cfa9');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, 17, 190, 0.12);
  const g = ctx.createRadialGradient(128, 104, 10, 128, 128, 180);
  g.addColorStop(0, 'rgba(255,252,242,0.8)');
  g.addColorStop(0.7, 'rgba(244,232,210,0)');
  g.addColorStop(1, 'rgba(224,169,63,0.34)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#e0a93f';
  ctx.lineWidth = 6;
  roundRect(ctx, 10, 10, 236, 236, 22);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(179,18,63,0.6)';
  ctx.lineWidth = 2;
  roundRect(ctx, 22, 22, 212, 212, 14);
  ctx.stroke();
  // corner diamonds
  ctx.fillStyle = '#a8133c';
  for (const [x, y] of [[36, 36], [220, 36], [36, 220], [220, 220]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(179,18,63,0.14)';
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
    g2.addColorStop(0, 'rgba(255,206,120,0.32)');
    g2.addColorStop(1, 'rgba(255,190,100,0)');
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
      g2.addColorStop(0, 'rgba(255,242,196,1)');
      g2.addColorStop(0.35, 'rgba(255,210,120,0.6)');
      g2.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff8e2';
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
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
    for (let i = 0; i < flags; i++) {
      const t = (i + 0.5) / flags;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag;
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.moveTo(x - 13, y);
      ctx.lineTo(x + 13, y);
      ctx.lineTo(x, y + 30);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(22,7,16,0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  };

  // Distant ferris wheel silhouette with warm bulbs (festival identity).
  const drawWheel = (cx, cy, radius) => {
    ctx.strokeStyle = 'rgba(48,14,48,0.95)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx - radius * 0.46, cy + radius * 1.5);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + radius * 0.46, cy + radius * 1.5);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(92,30,86,0.95)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,170,110,0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 7, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const x1 = cx + Math.cos(a) * radius;
      const y1 = cy + Math.sin(a) * radius;
      ctx.strokeStyle = 'rgba(104,36,92,0.8)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      const gc = i % 3 === 0 ? '#ffd27a' : i % 3 === 1 ? '#ff7d9e' : '#ffb347';
      const gy = y1 + radius * 0.11;
      const gg = ctx.createRadialGradient(x1, gy, 0, x1, gy, 20);
      gg.addColorStop(0, 'rgba(255,214,140,0.6)');
      gg.addColorStop(1, 'rgba(255,180,100,0)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(x1, gy, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = gc;
      ctx.beginPath();
      ctx.arc(x1, gy, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e0a93f';
    ctx.beginPath();
    ctx.arc(cx, cy, 11, 0, Math.PI * 2);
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
    g.addColorStop(0, `rgba(${color},0.95)`);
    g.addColorStop(0.4, `rgba(${color},0.45)`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, size * 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff6da';
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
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
    ctx.strokeStyle = trim;
    ctx.lineWidth = 4;
    ctx.strokeRect(wx, wy, ww, wh);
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

    // Sign plaque.
    const sw = Math.min(196, w * 0.56);
    const sx = x + w / 2 - sw / 2;
    const sy = topY + 10;
    ctx.fillStyle = '#f6ead2';
    roundRect(ctx, sx, sy, sw, 42, 10);
    ctx.fill();
    ctx.strokeStyle = '#c9184e';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#7a0d35';
    ctx.font = 'bold 23px Georgia, "Times New Roman", serif';
    ctx.fillText(sign, x + w / 2, sy + 22);

    // Eave bulbs and two warm practical lamps give the stall face a local light source.
    for (let bx = x0 + 18; bx < x1 - 8; bx += 38) bulbDot(bx, aBottom + 6, 3.4);
    bulbDot(x + 12, topY + 36, 4.2, '255,194,112');
    bulbDot(x + w - 12, topY + 36, 4.2, '255,194,112');
  };

  // Central gazebo / bandstand behind the 3D arch.
  const drawGazebo = (cx, w, topY) => {
    const x = cx - w / 2;
    const bottom = groundY + 22;
    const glow = ctx.createRadialGradient(cx, topY + 150, 20, cx, topY + 150, w * 0.78);
    glow.addColorStop(0, 'rgba(255,214,130,0.5)');
    glow.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, topY + 150, w * 0.9, 0, Math.PI * 2);
    ctx.fill();
    const body = ctx.createLinearGradient(0, topY + 110, 0, bottom);
    body.addColorStop(0, '#4b1030');
    body.addColorStop(1, '#1b0614');
    ctx.fillStyle = body;
    ctx.fillRect(x, topY + 110, w, bottom - topY - 110);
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
    ctx.strokeStyle = '#e0a93f';
    ctx.lineWidth = 5;
    ctx.strokeRect(wx, wy, ww, wh);
    // Stage props: big barrel and bottle silhouettes.
    ctx.fillStyle = 'rgba(74,18,34,0.85)';
    roundRect(ctx, cx - 64, wy + wh - 128, 100, 116, 26);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,214,130,0.25)';
    ctx.fillRect(cx - 54, wy + wh - 100, 80, 8);
    ctx.fillRect(cx - 54, wy + wh - 52, 80, 8);
    ctx.fillStyle = 'rgba(52,12,30,0.86)';
    for (const bx of [cx + 48, cx + 80]) {
      ctx.fillRect(bx, wy + wh - 104, 18, 92);
      ctx.fillRect(bx + 5, wy + wh - 120, 8, 18);
    }
    // Gold corner pillars.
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
    }
    // Dome roof: magenta body with gold ribs and a pinnacle.
    ctx.beginPath();
    ctx.moveTo(x - 26, topY + 118);
    ctx.quadraticCurveTo(cx, topY - 56, x + w + 26, topY + 118);
    ctx.closePath();
    const roof = ctx.createLinearGradient(0, topY - 50, 0, topY + 118);
    roof.addColorStop(0, '#e2235a');
    roof.addColorStop(0.55, '#b3123f');
    roof.addColorStop(1, '#640d2c');
    ctx.fillStyle = roof;
    ctx.fill();
    ctx.strokeStyle = '#180611';
    ctx.lineWidth = 7;
    ctx.stroke();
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
    // Pinnacle orb + star.
    ctx.fillStyle = '#f6d68e';
    ctx.beginPath();
    ctx.arc(cx, topY - 48, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8a5a16';
    ctx.lineWidth = 4;
    ctx.stroke();
    bulbDot(cx, topY - 48, 5, '255,240,190');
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
  const barrel = (x, y, w, h, fill = '#2a0c1c', hoop = '#d99a3c') => {
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#160611');
    g.addColorStop(0.35, '#5a2c18');
    g.addColorStop(0.65, '#3a1a12');
    g.addColorStop(1, '#12050e');
    ctx.fillStyle = g;
    roundRect(ctx, x, y, w, h, w * 0.24);
    ctx.fill();
    ctx.strokeStyle = '#10040c';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = hoop;
    ctx.fillRect(x + 2, y + h * 0.22, w - 4, 9);
    ctx.fillRect(x + 2, y + h * 0.68, w - 4, 9);
    ctx.fillStyle = 'rgba(255,230,170,0.22)';
    ctx.fillRect(x + w * 0.22, y + 6, w * 0.16, h - 12);
  };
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
  return texFromCanvas(c, { repeat: [4, 2] });
}

function crateTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.drawImage(woodTexture('#a56b2c', 19, 0).image, 0, 0, 256, 256);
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
  barrel: () => barrelTexture(),
  leaf: () => leafTexture(),
  fruit: () => fruitTexture(),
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
