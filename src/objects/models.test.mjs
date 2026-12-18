import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  Materials,
  createAroma,
  createBarrel,
  createBomb,
  createBottle,
  createCheese,
  createChocolate,
  createCork,
  createCorkGold,
  createCorkscrew,
  createFiambre,
  createGlass,
  createGrapeCluster,
  createLabel,
  createLeaf,
  createSliceable,
  createTabla,
  createWineObject,
  createWineObjectLOD,
  getModelDetail,
  setModelDetail,
  tex,
} from './models.js';
import { TEXTURE_DEFS, buildTexture } from './textures.js';

// Minimal canvas stub so procedural texture builders and DOM-guarded helpers
// can run inside Node without a browser. Pixel data stays neutral grey.
function withStubCanvas(fn) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      if (prop === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(128) });
      if (prop === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
      if (prop === 'measureText') return () => ({ width: 10 });
      return () => {};
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
  const canvas = () => ({ width: 1, height: 1, getContext: () => ctx });
  Object.defineProperty(globalThis, 'document', {
    value: { createElement: canvas },
    configurable: true,
    writable: true,
  });
  try {
    return fn();
  } finally {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  }
}

test('model detail defaults to high, accepts tiers and rejects invalid input without changing state', () => {
  assert.equal(getModelDetail(), 'high');
  const previous = getModelDetail();
  try {
    for (const level of ['high', 'medium', 'low']) {
      setModelDetail(level);
      assert.equal(getModelDetail(), level);
    }
    setModelDetail('low');
    for (const invalid of ['ultra', 'HIGH', '', null, undefined, 1, {}]) {
      assert.throws(() => setModelDetail(invalid), /Invalid model detail/);
      assert.equal(getModelDetail(), 'low');
    }
  } finally {
    setModelDetail(previous);
  }
});

test('material cache shares non-relief materials across detail tiers and keeps coded glass', () => {
  const previous = getModelDetail();
  try {
    setModelDetail('high');
    const highGold = Materials.gold();
    const highGlass = Materials.glass();
    assert.equal(Materials.gold(), highGold);
    assert.equal(Materials.glass(), highGlass);
    assert.equal(highGlass.transparent, true);
    assert.equal(highGlass.depthWrite, false);

    setModelDetail('low');
    assert.equal(Materials.gold(), highGold);
    setModelDetail('high');
    assert.equal(Materials.gold(), highGold);
  } finally {
    setModelDetail(previous);
  }
});

test('createWineObjectLOD rejects invalid distances before building and preserves active detail', () => {
  const previous = getModelDetail();
  try {
    const invalid = [
      [0, 1],
      [0, 1, 2, 3],
      [-1, 2, 3],
      [2, 1, 3],
      [0, 1, 1],
      [0, '1', 2],
      [0, NaN, 2],
      [0, Infinity, 2],
      null,
      '0,1,2',
    ];
    for (const detail of ['high', 'medium', 'low']) {
      setModelDetail(detail);
      for (const distances of invalid) {
        assert.throws(() => createWineObjectLOD('cork', { distances }), /distances/);
        assert.equal(getModelDetail(), detail);
      }
    }
  } finally {
    setModelDetail(previous);
  }
});

test('glass material stays translucent with a glassy tint instead of opaque clay', () => {
  const mat = Materials.glass();
  assert.equal(mat.transparent, true);
  assert.equal(mat.depthWrite, false);
  assert.ok(mat.opacity <= 0.45);
  const maxChannel = Math.max(mat.color.r, mat.color.g, mat.color.b);
  assert.ok(maxChannel < 0.5, `glass base tint stays dark/clear (max ${maxChannel.toFixed(2)})`);
  const bottleMat = Materials.bottle(0x6f7d38);
  assert.ok(bottleMat.roughness <= 0.06, 'bottle glass keeps a glossy surface');
});

test('bottle presents a readable front label panel and a capsule enclosing the neck lip', () =>
  withStubCanvas(() => {
    for (const [kind, labelName] of [
      ['tinto', 'labelReserva'],
      ['blanco', 'labelBlanco'],
    ]) {
      const bottle = createBottle(kind);
      const band = bottle.children.find((c) => c.isMesh && c.material.map);
      assert.ok(band, 'bottle exposes a label band mesh');
      assert.equal(band.material, Materials.label(labelName));
      assert.ok(Math.abs(band.position.y + 0.6) < 1e-6, 'label band placement unchanged');
      assert.ok(Math.abs(band.rotation.y - Math.PI) < 1e-6, 'label band rotation unchanged');
      band.geometry.computeBoundingBox();
      const bb = band.geometry.boundingBox;
      assert.ok(Math.abs(bb.max.y - bb.min.y - 1.1) < 0.02, 'label band height stays 1.1');
      const pos = band.geometry.attributes.position;
      const rot = new THREE.Matrix4().makeRotationY(band.rotation.y);
      const v = new THREE.Vector3();
      let maxAbsAngle = 0;
      let minAngle = Infinity;
      let maxAngle = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(rot);
        const angle = Math.atan2(v.x, v.z);
        maxAbsAngle = Math.max(maxAbsAngle, Math.abs(angle));
        minAngle = Math.min(minAngle, angle);
        maxAngle = Math.max(maxAngle, angle);
      }
      assert.ok(maxAbsAngle < 1.75, `${kind} label stays on the camera-facing arc (max ${maxAbsAngle.toFixed(2)} rad)`);
      assert.ok(maxAngle - minAngle > 1.8, `${kind} label spans a readable front panel`);
    }

    const bottle = createBottle('blanco');
    const body = bottle.children[0];
    const capsule = bottle.userData.parts.capsule;
    const bodyPos = body.geometry.attributes.position;
    const capPos = capsule.geometry.attributes.position;
    let bodyTop = -Infinity;
    for (let i = 0; i < bodyPos.count; i++) bodyTop = Math.max(bodyTop, bodyPos.getY(i));
    let capTop = -Infinity;
    let capBottom = Infinity;
    for (let i = 0; i < capPos.count; i++) {
      const y = capPos.getY(i) + capsule.position.y;
      capTop = Math.max(capTop, y);
      capBottom = Math.min(capBottom, y);
    }
    assert.ok(capTop >= bodyTop - 0.002, `capsule top ${capTop.toFixed(3)} covers bottle top ${bodyTop.toFixed(3)}`);
    let checked = 0;
    for (let i = 0; i < bodyPos.count; i++) {
      const y = bodyPos.getY(i);
      if (y < capBottom + 0.01 || y > capTop - 0.01) continue;
      const r = Math.hypot(bodyPos.getX(i), bodyPos.getZ(i));
      if (r < 0.1) continue;
      let capR = 0;
      for (let j = 0; j < capPos.count; j++) {
        if (Math.abs(capPos.getY(j) + capsule.position.y - y) > 0.05) continue;
        capR = Math.max(capR, Math.hypot(capPos.getX(j), capPos.getZ(j)));
      }
      if (capR === 0) continue;
      checked++;
      assert.ok(r <= capR - 0.001, `capsule ${capR.toFixed(3)} covers neck radius ${r.toFixed(3)} at y=${y.toFixed(3)}`);
    }
    assert.ok(checked > 0, 'neck lip vertices fall inside the capsule sleeve');
  }));

test('glass liquid fits the bowl with a brighter raised meniscus and smooth rim', () =>
  withStubCanvas(() => {
    for (const [kind, tone] of [
      ['tinto', 'red'],
      ['blanco', 'white'],
    ]) {
      const glass = createGlass(kind);
      assert.equal(glass.userData.kind, `glass-${tone}`);
      assert.equal(glass.children.length, 3, 'glass stays within 3 draw calls');
      const [shell, body, surface] = glass.children;
      assert.equal(shell.material, Materials.glass());
      const shellPos = shell.geometry.attributes.position;
      const rings = new Map();
      for (let i = 0; i < shellPos.count; i++) {
        const y = shellPos.getY(i);
        const r = Math.hypot(shellPos.getX(i), shellPos.getZ(i));
        if (y <= -1.15 || y >= 1.15 || r <= 0.14) continue;
        const key = y.toFixed(3);
        rings.set(key, Math.max(rings.get(key) ?? 0, r));
      }
      const profile = [...rings.entries()]
        .map(([key, r]) => [Number(key), r])
        .sort((a, b) => a[0] - b[0]);
      const glassRadiusAt = (y) => {
        if (y <= profile[0][0]) return profile[0][1];
        const last = profile[profile.length - 1];
        if (y >= last[0]) return last[1];
        for (let i = 0; i < profile.length - 1; i++) {
          const [y0, r0] = profile[i];
          const [y1, r1] = profile[i + 1];
          if (y >= y0 && y <= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
        }
        return last[1];
      };
      for (const liquid of [body, surface]) {
        liquid.updateMatrix();
        const p = liquid.geometry.attributes.position;
        const point = new THREE.Vector3();
        for (let i = 0; i < p.count; i++) {
          point.fromBufferAttribute(p, i).applyMatrix4(liquid.matrix);
          const y = point.y;
          const r = Math.hypot(point.x, point.z);
          assert.ok(r <= 0.41, `liquid radius ${r.toFixed(3)} stays inside the bowl`);
          assert.ok(y <= 0.46, `liquid height ${y.toFixed(3)} stays below the rim`);
          const bowlR = glassRadiusAt(y);
          assert.ok(r <= bowlR - 0.01, `liquid r=${r.toFixed(3)} fits glass r=${bowlR.toFixed(3)} at y=${y.toFixed(3)}`);
        }
      }
      surface.updateMatrix();
      const sp = surface.geometry.attributes.position;
      const meniscusPoint = new THREE.Vector3();
      let centerY = -Infinity;
      let rimY = -Infinity;
      let maxR = 0;
      for (let i = 0; i < sp.count; i++) {
        meniscusPoint.fromBufferAttribute(sp, i).applyMatrix4(surface.matrix);
        const r = Math.hypot(meniscusPoint.x, meniscusPoint.z);
        const y = meniscusPoint.y;
        if (r < 0.03) centerY = Math.max(centerY, y);
        if (r > maxR) {
          maxR = r;
          rimY = Math.max(rimY, y);
        }
      }
      assert.ok(centerY > -Infinity, 'meniscus has a centre vertex');
      assert.ok(rimY - centerY >= 0.008, `meniscus edge rises above centre (${(rimY - centerY).toFixed(3)})`);
      assert.notEqual(surface.material, body.material);
      assert.ok(surface.material.emissive && surface.material.emissive.getHex() !== 0, 'meniscus reads brighter than the wine body');
      const rimAngleCount = (mesh, minY) => {
        mesh.updateMatrix();
        const p = mesh.geometry.attributes.position;
        const point = new THREE.Vector3();
        const set = new Set();
        for (let i = 0; i < p.count; i++) {
          point.fromBufferAttribute(p, i).applyMatrix4(mesh.matrix);
          if (point.y < minY) continue;
          if (Math.hypot(point.x, point.z) < 0.1) continue;
          set.add(Math.round(Math.atan2(point.z, point.x) * 1000));
        }
        return set.size;
      };
      assert.ok(rimAngleCount(shell, 1.2) >= 30, 'glass rim silhouette is smooth');
      assert.ok(rimAngleCount(surface, rimY - 0.005) >= 30, 'meniscus rim silhouette is smooth');
    }
    const empty = createGlass('empty');
    assert.equal(empty.userData.kind, 'glass-empty');
    assert.equal(empty.children.length, 1, 'empty glass has no liquid');
  }));

test('grape leaves are rounded, cupped and veined inside the 4 draw-call budget', () =>
  withStubCanvas(() => {
    const leafTexture = tex('leaf');
    // Rotten clusters are lit-fuse bombs now (see the bomb contract tests below).
    for (const kind of ['red', 'white', 'malbec', 'torrontes', 'gold', 'special']) {
      const cluster = createGrapeCluster(kind);
      assert.equal(cluster.userData.kind, `grapes-${kind}`);
      assert.ok(cluster.children.length <= 4, `${kind} cluster respects the 4 draw-call budget`);
      const leaf = cluster.children.find((c) => c.isMesh && c.material.map === leafTexture);
      assert.ok(leaf, `${kind} has a leaf mesh`);
      const pos = leaf.geometry.attributes.position;
      assert.ok(pos.count >= 300, `${kind} leaf silhouette is finely tessellated (${pos.count})`);
      const rows = new Map();
      for (let i = 0; i < pos.count; i++) {
        const key = pos.getY(i).toFixed(3);
        rows.set(key, Math.max(rows.get(key) ?? 0, Math.abs(pos.getX(i))));
      }
      const ordered = [...rows.entries()].sort((a, b) => Number(a[0]) - Number(b[0]));
      const widths = ordered.map(([, w]) => w);
      const deltas = [];
      for (let i = 1; i < widths.length; i++) deltas.push(widths[i] - widths[i - 1]);
      let num = 0;
      let den = 0;
      for (let i = 1; i < deltas.length; i++) {
        num += deltas[i] * deltas[i - 1];
        den += deltas[i] * deltas[i];
      }
      const lag1 = den > 0 ? num / den : 0;
      assert.ok(lag1 > -0.2, `${kind} leaf margin has no sawtooth zigzag (lag1 ${lag1.toFixed(2)})`);
      const boundary = ordered.map(([y, w]) => [w, Number(y)]);
      let maxTurn = 0;
      for (let i = 1; i < boundary.length - 1; i++) {
        const [ax, ay] = boundary[i - 1];
        const [bx, by] = boundary[i];
        const [cx, cy] = boundary[i + 1];
        const v1x = bx - ax;
        const v1y = by - ay;
        const v2x = cx - bx;
        const v2y = cy - by;
        const turn = Math.abs(Math.atan2(v1x * v2y - v1y * v2x, v1x * v2x + v1y * v2y));
        if (turn > maxTurn) maxTurn = turn;
      }
      assert.ok(maxTurn < Math.PI / 4, `${kind} leaf edge has no sharp faceted corner (${((maxTurn * 180) / Math.PI).toFixed(1)} deg)`);
      const midY = boundary.reduce((best, cur) => (Math.abs(cur[1]) < Math.abs(best[1]) ? cur : best), boundary[0])[1];
      const rowVerts = [];
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getY(i) - midY) < 0.005) rowVerts.push([pos.getX(i), pos.getZ(i)]);
      }
      const rowMaxX = Math.max(...rowVerts.map(([x]) => Math.abs(x)));
      let centreZ = -Infinity;
      let edgeZ = Infinity;
      for (const [x, z] of rowVerts) {
        if (Math.abs(x) < rowMaxX * 0.12) centreZ = Math.max(centreZ, z);
        if (Math.abs(x) > rowMaxX * 0.9) edgeZ = Math.min(edgeZ, z);
      }
      assert.ok(centreZ - edgeZ > 0.09, `${kind} leaf blade is cupped below a raised midrib`);
      const maxW = Math.max(...widths);
      assert.ok(maxW > 0.38 && maxW < 0.5, `${kind} leaf keeps its overall width`);
    }
  }));

test('cork is one natural cellular mesh with planar caps and cork-gold keeps its contract', () =>
  withStubCanvas(() => {
    const cork = createCork();
    assert.equal(cork.userData.kind, 'cork');
    assert.equal(cork.children.length, 1, 'cork drops the painted ring bands');
    const mesh = cork.children[0];
    assert.equal(mesh.material, Materials.cork());
    const pos = mesh.geometry.attributes.position;
    const uv = mesh.geometry.attributes.uv;
    const repeat = mesh.material.map?.repeat ?? { x: 1, y: 1 };
    let maxY = -Infinity;
    let minY = Infinity;
    for (let i = 0; i < pos.count; i++) {
      maxY = Math.max(maxY, pos.getY(i));
      minY = Math.min(minY, pos.getY(i));
    }
    const centreUvs = new Set();
    for (let i = 0; i < pos.count; i++) {
      if (Math.hypot(pos.getX(i), pos.getZ(i)) > 1e-4) continue;
      if (Math.abs(pos.getY(i) - maxY) > 1e-3 && Math.abs(pos.getY(i) - minY) > 1e-3) continue;
      centreUvs.add(`${uv.getX(i).toFixed(4)},${uv.getY(i).toFixed(4)}`);
    }
    assert.ok(centreUvs.size >= 1, 'cork caps have a centre vertex');
    assert.equal(centreUvs.size, 1, 'cork cap centres share one planar UV');
    const [centreU, centreV] = [...centreUvs][0].split(',').map(Number);
    assert.ok(Math.abs(centreU * repeat.x - 0.5) < 0.06, 'cap centre maps to the middle of the texture (u)');
    assert.ok(Math.abs(centreV * repeat.y - 0.5) < 0.06, 'cap centre maps to the middle of the texture (v)');
    let uMin = Infinity;
    let uMax = -Infinity;
    let vMin = Infinity;
    let vMax = -Infinity;
    let capTopY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (Math.hypot(pos.getX(i), pos.getZ(i)) > 0.13) capTopY = Math.max(capTopY, pos.getY(i));
    }
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (Math.abs(pos.getY(i) - capTopY) > 1e-3 || r < 0.14) continue;
      uMin = Math.min(uMin, uv.getX(i));
      uMax = Math.max(uMax, uv.getX(i));
      vMin = Math.min(vMin, uv.getY(i));
      vMax = Math.max(vMax, uv.getY(i));
    }
    assert.ok(uMax - uMin > 0.2 && vMax - vMin > 0.2, 'cork top cap uses planar radial UVs');

    const gold = createCorkGold();
    assert.equal(gold.userData.kind, 'cork-gold');
    assert.equal(gold.children.length, 3, 'cork-gold keeps body, band and halo');
    assert.equal(gold.children[0].scale.x, 1.35, 'cork-gold keeps its 1.35 scale');
    assert.ok(gold.children.some((c) => c.isSprite), 'cork-gold keeps its halo sprite');
    const band = gold.children.find((c) => c.isMesh && !c.material.map);
    assert.ok(band && Math.abs(band.scale.x - 1.35) < 1e-6, 'cork-gold keeps its 1.35 band');
  }));

test('corkscrew keeps its handle, collar and worm at a proportional height within three draw calls', () =>
  withStubCanvas(() => {
    const corkscrew = createCorkscrew();
    assert.equal(corkscrew.userData.kind, 'corkscrew');
    assert.ok(corkscrew.children.length <= 3, 'corkscrew stays within 3 draw calls');
    corkscrew.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(corkscrew).getSize(new THREE.Vector3());
    assert.ok(Math.abs(size.y - 1.4) < 0.08, `corkscrew keeps about 1.4 height (${size.y.toFixed(3)})`);
    assert.ok(size.x > 0.85 && size.x < 1.0, `corkscrew handle stays proportionate to its height (${size.x.toFixed(3)})`);
  }));

test('label keeps the vintage row clear of the wax seal and embosses the seal', () =>
  withStubCanvas(() => {
    const label = createLabel();
    assert.equal(label.userData.kind, 'label');
    assert.equal(label.children.length, 1, 'label stays within one draw call');
    const mesh = label.children[0];
    const pos = mesh.geometry.attributes.position;
    const color = mesh.geometry.attributes.color;
    assert.ok(color, 'label parts are vertex tinted');
    const sealColors = new Set();
    let sealVerts = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (z <= 0.031) continue;
      assert.ok(x > 0.24, `seal relief stays clear of the vintage row (x=${x.toFixed(3)})`);
      assert.ok(y < -0.36, `seal sits at the bottom corner (y=${y.toFixed(3)})`);
      sealVerts++;
      sealColors.add(`${color.getX(i).toFixed(2)},${color.getY(i).toFixed(2)},${color.getZ(i).toFixed(2)}`);
    }
    assert.ok(sealVerts > 50, 'wax seal has real relief geometry');
    assert.ok(sealColors.size >= 3, 'seal emboss shows distinct raised and recessed tones');
  }));

test('aroma wisps are translucent tapered vapour above the wine within two draw calls', () =>
  withStubCanvas(() => {
    const aroma = createAroma();
    assert.equal(aroma.userData.kind, 'aroma');
    assert.ok(aroma.children.length <= 2, 'aroma stays within 2 draw calls');
    const wisps = aroma.children.find((c) => c.isMesh && c.material.transparent);
    assert.ok(wisps, 'aroma exposes a translucent vapour mesh');
    assert.ok(wisps.material.opacity <= 0.45, `vapour opacity is soft (${wisps.material.opacity})`);
    assert.equal(wisps.material.depthWrite, false, 'vapour does not write depth');
    const pos = wisps.geometry.attributes.position;
    wisps.updateMatrix();
    const point = new THREE.Vector3();
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(wisps.matrix);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
    }
    assert.ok(maxY - minY > 0.35, 'wisps rise well above the cup');
    assert.ok(minY > 0.28, `wisp bases start above the liquid (${minY.toFixed(3)})`);
    // Ends taper to a point instead of ending in a flat tube cut.
    const basePoints = [];
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(wisps.matrix);
      if (point.y <= minY + 0.012) basePoints.push([point.x, point.z]);
    }
    basePoints.sort((p, q) => p[0] - q[0]);
    const clusters = [];
    for (const p of basePoints) {
      const cur = clusters[clusters.length - 1];
      if (!cur || p[0] - cur.maxX > 0.025) clusters.push({ maxX: p[0], pts: [p] });
      else {
        cur.maxX = Math.max(cur.maxX, p[0]);
        cur.pts.push(p);
      }
    }
    assert.ok(clusters.length >= 3, `wisps have three separate bases (${clusters.length})`);
    for (const cluster of clusters) {
      let span = 0;
      for (const [x, z] of cluster.pts) {
        for (const [x2, z2] of cluster.pts) span = Math.max(span, Math.hypot(x - x2, z - z2));
      }
      assert.ok(span < 0.012, `wisp base is tapered, not a flat cut (${span.toFixed(3)})`);
    }
    assert.ok(maxX - minX < 0.7, 'wisps stay within the cup width');
  }));

test('queso is a solid wedge with flat radial faces, rind and embedded holes within three draw calls', () =>
  withStubCanvas(() => {
    const cheese = createCheese();
    assert.equal(cheese.userData.kind, 'queso');
    assert.ok(cheese.children.length <= 3, 'queso stays within 3 draw calls');
    const meshes = cheese.children.filter((c) => c.isMesh);
    const body = meshes[0];
    assert.ok(body, 'cheese body mesh exists');
    body.geometry.computeBoundingBox();
    const bb = body.geometry.boundingBox;
    const height = bb.max.y - bb.min.y;
    assert.ok(height > 0.36 && height < 0.48, `cheese keeps its height (${height.toFixed(3)})`);
    // Flat radial cuts have horizontal normals perpendicular to their radial direction.
    const pos = body.geometry.attributes.position;
    const index = body.geometry.index;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const n = new THREE.Vector3();
    let radialFaces = 0;
    const triCount = index ? index.count / 3 : pos.count / 3;
    for (let t = 0; t < triCount; t++) {
      if (index) {
        a.fromBufferAttribute(pos, index.getX(t * 3));
        b.fromBufferAttribute(pos, index.getX(t * 3 + 1));
        c.fromBufferAttribute(pos, index.getX(t * 3 + 2));
      } else {
        a.fromBufferAttribute(pos, t * 3);
        b.fromBufferAttribute(pos, t * 3 + 1);
        c.fromBufferAttribute(pos, t * 3 + 2);
      }
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      n.crossVectors(ab, ac);
      if (n.lengthSq() < 1e-12) continue;
      n.normalize();
      if (Math.abs(n.y) > 0.08) continue;
      const cx = (a.x + b.x + c.x) / 3;
      const cz = (a.z + b.z + c.z) / 3;
      const cr = Math.hypot(cx, cz);
      if (cr < 0.08) continue;
      const dot = (n.x * cx + n.z * cz) / cr;
      if (Math.abs(dot) < 0.2) radialFaces++;
    }
    assert.ok(radialFaces >= 2, `cheese has flat radial cut faces (${radialFaces} triangles)`);
    // Every detail mesh must sit inside/on the wedge envelope, not float beside it.
    for (const mesh of meshes) {
      mesh.geometry.computeBoundingBox();
      const mb = mesh.geometry.boundingBox;
      const tolerance = 0.05;
      assert.ok(
        mb.min.x >= bb.min.x - tolerance &&
          mb.max.x <= bb.max.x + tolerance &&
          mb.min.z >= bb.min.z - tolerance &&
          mb.max.z <= bb.max.z + tolerance,
        `${mesh.geometry.type} stays inside the wedge footprint`,
      );
    }
  }));

test('chocolate has beveled textured segments and a printed foil wrapper within two draw calls', () =>
  withStubCanvas(() => {
    const chocolate = createChocolate();
    assert.equal(chocolate.userData.kind, 'chocolate');
    assert.equal(chocolate.children.length, 2, 'chocolate stays within 2 draw calls');
    const [bar, wrapper] = chocolate.children;
    assert.equal(bar.material.map != null, true, 'chocolate bar has a colour texture');
    assert.equal(bar.material.normalMap != null, true, 'chocolate bar has normal relief');
    assert.equal(wrapper.material.map != null, true, 'wrapper has printed foil texture');
    assert.notEqual(bar.material.map, wrapper.material.map, 'bar and wrapper use distinct textures');
    const normals = bar.geometry.attributes.normal;
    const dirs = new Set();
    for (let i = 0; i < normals.count; i++) {
      dirs.add(
        `${Math.round(normals.getX(i) * 10)},${Math.round(normals.getY(i) * 10)},${Math.round(normals.getZ(i) * 10)}`,
      );
    }
    assert.ok(dirs.size > 24, `chocolate segments are beveled with curved normals (${dirs.size})`);
    const wPos = wrapper.geometry.attributes.position;
    assert.ok(wPos.count > 200, `wrapper has folded foil detail (${wPos.count} vertices)`);
  }));

test('fiambre is a layered slice stack with a full rind ring and marbling within four draw calls', () =>
  withStubCanvas(() => {
    const fiambre = createFiambre();
    assert.equal(fiambre.userData.kind, 'fiambre');
    assert.ok(fiambre.children.length <= 4, 'fiambre stays within 4 draw calls');
    const meshes = fiambre.children.filter((c) => c.isMesh);
    assert.ok(meshes.length >= 3, 'fiambre shows meat, rind and marbling meshes');
    const luminance = (mesh) => {
      const col = mesh.material.color;
      return col.r * 0.2126 + col.g * 0.7152 + col.b * 0.0722;
    };
    const rind = meshes.reduce((best, mesh) => (luminance(mesh) < luminance(best) ? mesh : best), meshes[0]);
    const rindPos = rind.geometry.attributes.position;
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < rindPos.count; i++) {
      cx += rindPos.getX(i);
      cz += rindPos.getZ(i);
    }
    cx /= rindPos.count;
    cz /= rindPos.count;
    const bins = new Array(72).fill(0);
    for (let i = 0; i < rindPos.count; i++) {
      const ang = Math.atan2(rindPos.getZ(i) - cz, rindPos.getX(i) - cx);
      bins[Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 72) % 72]++;
    }
    let maxGap = 0;
    let gap = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < 72; i++) {
        if (bins[i] === 0) {
          gap++;
          maxGap = Math.max(maxGap, gap);
        } else gap = 0;
      }
    }
    assert.ok(maxGap * 5 <= 40, `rind wraps the slices without a wedge cutout (${maxGap * 5} deg gap)`);
    const byLum = [...meshes].sort((a, b) => luminance(a) - luminance(b));
    const fat = byLum[byLum.length - 1];
    const meat = byLum.find((m) => m !== rind && m !== fat) || byLum[1];
    assert.ok(meat.geometry.attributes.position.count > 600, 'meat slices have rounded layered geometry');
    assert.ok(fat !== meat && fat !== rind, 'marbling uses its own fat mesh');
    const meatBox = new THREE.Box3().setFromBufferAttribute(meat.geometry.attributes.position);
    const fatBox = new THREE.Box3().setFromBufferAttribute(fat.geometry.attributes.position);
    assert.ok(
      fatBox.min.x >= meatBox.min.x - 0.08 && fatBox.max.x <= meatBox.max.x + 0.08,
      'marbling stays on the slices',
    );
  }));

test('barrel keeps reproportioned dimensions, aligns relief repeat, shows an interior and a readable tap within four draw calls', () =>
  withStubCanvas(() => {
    const open = createBarrel();
    const closed = createBarrel({ withTop: true });
    assert.equal(open.userData.kind, 'barrel');
    assert.equal(closed.userData.kind, 'barrel');
    assert.ok(open.children.length <= 4, 'open barrel stays within 4 draw calls');
    assert.ok(closed.children.length <= 4, 'closed barrel stays within 4 draw calls');
    const body = open.children.find((c) => c.isMesh && c.material === Materials.barrelWood());
    assert.ok(body, 'barrel body uses shared barrel material');
    body.geometry.computeBoundingBox();
    const bb = body.geometry.boundingBox;
    assert.ok(Math.abs(bb.max.y - bb.min.y - 2.35) < 0.12, 'barrel stands about 2.35 tall');
    let maxR = 0;
    const bpos = body.geometry.attributes.position;
    for (let i = 0; i < bpos.count; i++) maxR = Math.max(maxR, Math.hypot(bpos.getX(i), bpos.getZ(i)));
    assert.ok(maxR <= 1.11 && maxR >= 1.04, `barrel keeps about 1.08 radius (${maxR.toFixed(3)})`);
    const barrelMat = Materials.barrelWood();
    assert.ok(barrelMat.map && barrelMat.normalMap && barrelMat.aoMap);
    assert.deepEqual(
      barrelMat.normalMap.repeat.toArray(),
      barrelMat.map.repeat.toArray(),
      'barrel normal repeat matches color map',
    );
    assert.deepEqual(
      barrelMat.aoMap.repeat.toArray(),
      barrelMat.map.repeat.toArray(),
      'barrel AO repeat matches color map',
    );
    const interior = open.children.find(
      (c) => c.isMesh && c !== body && c.material.map && c.material !== Materials.barrelWood(),
    );
    assert.ok(interior, 'open barrel exposes a visible oak interior');
    interior.geometry.computeBoundingBox();
    const interiorMinY = interior.geometry.boundingBox.min.y + interior.position.y;
    assert.ok(interiorMinY < -0.95, `open barrel interior reaches down to its floor (${interiorMinY.toFixed(3)})`);
    const lid = closed.children.find(
      (c) =>
        c.isMesh &&
        !open.children.includes(c) &&
        c.material !== Materials.iron() &&
        c.material !== Materials.copper(),
    );
    assert.ok(lid, 'withTop adds an inset lid mesh');
    const tap = open.children.find((c) => c.isMesh && c.material === Materials.copper());
    assert.ok(tap, 'barrel has a copper tap');
    tap.geometry.computeBoundingBox();
    const tb = tap.geometry.boundingBox;
    assert.ok(tb.max.x - tb.min.x > 0.3, `tap has a real handle width (${(tb.max.x - tb.min.x).toFixed(3)})`);
    assert.ok(tb.max.z > 1.34, `tap spout protrudes from the staves (${tb.max.z.toFixed(3)})`);
    const rimAngles = new Set();
    for (let i = 0; i < bpos.count; i++) {
      if (bpos.getY(i) < 0.8) continue;
      rimAngles.add(Math.round(Math.atan2(bpos.getZ(i), bpos.getX(i)) * 100));
    }
    assert.ok(rimAngles.size >= 32, `barrel rim silhouette is smooth (${rimAngles.size} angles)`);
  }));

test('tabla has a real handle slot, lengthwise handle grain and a smooth bright end ring within three draw calls', () =>
  withStubCanvas(() => {
    const tabla = createTabla();
    assert.equal(tabla.userData.kind, 'tabla');
    assert.ok(tabla.children.length <= 3, 'tabla stays within 3 draw calls');
    const wood = tabla.children.find((c) => c.isMesh && c.material === Materials.woodLight());
    assert.ok(wood, 'tabla board uses light wood');
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    let misses = 0;
    for (let x = -0.54; x <= 0.54; x += 0.02) {
      for (let z = -0.28; z <= 0.28; z += 0.02) {
        ray.set(new THREE.Vector3(x, 1, z), down);
        if (ray.intersectObject(wood, false).length === 0) misses++;
      }
    }
    assert.ok(misses > 10, `board has a real through handle slot (${misses} grid points open)`);
    // The handle runs along +x: its wood grain UV must run lengthwise, not swirl.
    let grainMesh = null;
    let grainCount = 0;
    for (const child of tabla.children) {
      if (!child.isMesh) continue;
      const p = child.geometry.attributes.position;
      let count = 0;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        if (x > 0.7 && x <= 0.98) count++;
      }
      if (count > grainCount) {
        grainCount = count;
        grainMesh = child;
      }
    }
    assert.ok(grainMesh && grainCount > 10, 'tabla has a handle mesh beyond the board edge');
    const p = grainMesh.geometry.attributes.position;
    const uv = grainMesh.geometry.attributes.uv;
    const xs = [];
    const us = [];
    for (let i = 0; i < p.count; i++) {
      if (p.getX(i) <= 0.7 || p.getX(i) > 0.98) continue;
      xs.push(p.getX(i));
      us.push(uv.getX(i));
    }
    assert.ok(xs.length > 10, 'handle has vertices to sample');
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const mu = us.reduce((a, b) => a + b, 0) / us.length;
    let cov = 0;
    let vx = 0;
    let vu = 0;
    for (let i = 0; i < xs.length; i++) {
      cov += (xs[i] - mx) * (us[i] - mu);
      vx += (xs[i] - mx) ** 2;
      vu += (us[i] - mu) ** 2;
    }
    const corr = Math.abs(cov / Math.sqrt(vx * vu || 1));
    assert.ok(corr > 0.5, `handle grain runs lengthwise (correlation ${corr.toFixed(2)})`);
    // Smooth, high-segment end ring.
    let ringVerts = 0;
    for (const child of tabla.children) {
      if (!child.isMesh) continue;
      const rp = child.geometry.attributes.position;
      for (let i = 0; i < rp.count; i++) if (rp.getX(i) > 1.0) ringVerts++;
    }
    assert.ok(ringVerts > 250, `handle end ring is smoothly tessellated (${ringVerts} vertices)`);
  }));

test('texture registry keeps its legacy names, its error string and 512px fruit/flesh maps', () => {
  const legacy = [
    'wood', 'woodLight', 'woodDark', 'barrel', 'leaf', 'fruit', 'stone', 'cork',
    'labelReserva', 'labelBlanco', 'labelGranReserva', 'labelMercado', 'labelMorfi',
    'cardBack', 'cardFace', 'vineyard', 'feria', 'menuSky', 'menuMoon', 'menuRay',
    'menuHillsFar', 'menuHillsNear', 'menuFeria', 'menuBanner', 'marble', 'weave',
    'crate', 'glow', 'ring',
  ];
  for (const name of legacy) {
    assert.equal(typeof TEXTURE_DEFS[name], 'function', `${name} texture definition stays registered`);
  }
  assert.equal(typeof TEXTURE_DEFS.fruitFlesh, 'function', 'fruitFlesh texture definition is registered');
  assert.throws(() => buildTexture('desconocida', null), /Textura procedural desconocida: desconocida/);
});

test('fruit skin and fruit flesh textures build at 512px from seeded generators', () =>
  withStubCanvas(() => {
    for (const name of ['fruit', 'fruitFlesh']) {
      const map = tex(name);
      assert.ok(map && map.image, `${name} texture builds`);
      assert.equal(map.image.width, 512, `${name} map is 512px wide`);
      assert.equal(map.image.height, 512, `${name} map is 512px tall`);
      assert.equal(tex(name), map, `${name} map is cached`);
    }
    assert.notEqual(tex('fruit'), tex('fruitFlesh'), 'cut flesh uses its own map');
  }));

test('createBomb builds a cast-iron sphere with collar, fuse cord, glowing tip and glow sprite within 4 draw calls', () =>
  withStubCanvas(() => {
    const bomb = createBomb();
    assert.equal(bomb.userData.kind, 'bomb');
    assert.ok(bomb.children.length <= 4, `bomb stays within 4 draw calls (${bomb.children.length})`);
    const meshes = bomb.children.filter((c) => c.isMesh);
    const tip = meshes.find((c) => c.userData.fuseTip === true);
    assert.ok(tip, 'bomb exposes a flagged fuse-tip mesh');
    assert.ok(tip.material.emissive && tip.material.emissive.getHex() !== 0, 'fuse tip is emissive');
    assert.ok(tip.material.emissiveIntensity >= 1, 'fuse tip glows brightly');
    const sprite = bomb.children.find((c) => c.isSprite);
    assert.ok(sprite, 'bomb carries a glow sprite');
    assert.equal(sprite.material.color.getHex(), 0xff8a1f);
    assert.ok(Math.abs(sprite.scale.x - 0.72) < 1e-6, 'glow sprite keeps its 0.72 size');
    const pos = bomb.userData.fuseTipPos;
    assert.ok(pos && [pos.x, pos.y, pos.z].every((n) => typeof n === 'number' && Number.isFinite(n)));
    assert.ok(pos.y > 0.5, `fuse tip rises above the bomb body (${pos.y})`);
    assert.ok(Math.abs(tip.position.x - pos.x) < 1e-6 && Math.abs(tip.position.y - pos.y) < 1e-6 && Math.abs(tip.position.z - pos.z) < 1e-6);
    assert.ok(Math.abs(sprite.position.y - pos.y) < 1e-6, 'glow sprite sits on the fuse tip');
    const iron = meshes.find((m) => m !== tip && m.material.metalness >= 0.6);
    assert.ok(iron, 'bomb body uses a metallic cast-iron material');
    assert.ok(iron.material.roughness <= 0.45, 'cast iron keeps a metallic sheen');
  }));

test('penalty items render as lit-fuse bombs while preserving kind, emitter and draw-call contracts', () =>
  withStubCanvas(() => {
    for (const [kind, build] of [
      ['stone', () => createWineObject('stone')],
      ['rotten', () => createWineObject('rotten')],
      ['dry-leaf', () => createWineObject('dry-leaf')],
      ['grapes-rotten', () => createWineObject('grapes-rotten')],
    ]) {
      const obj = build();
      assert.equal(obj.userData.kind, kind);
      assert.ok(obj.children.length <= 4, `${kind} respects the 4 draw-call budget (${obj.children.length})`);
      assert.ok(obj.children.some((c) => c.isMesh && c.userData.fuseTip === true), `${kind} shows a lit fuse tip`);
      assert.ok(obj.children.some((c) => c.isSprite), `${kind} carries the fuse glow sprite`);
      assert.ok(obj.userData.fuseTipPos, `${kind} exposes the fuse tip position`);
    }
    const cluster = createGrapeCluster('rotten');
    assert.equal(cluster.userData.kind, 'grapes-rotten');
    assert.equal(cluster.userData.emitter, 0, 'rotten cluster keeps its emitter contract');
    const green = createLeaf('green');
    assert.equal(green.userData.kind, 'leaf', 'green vine leaf keeps its kind');
    assert.ok(!green.children.some((c) => c.isMesh && c.userData.fuseTip === true), 'green leaf stays a leaf');
    assert.ok(green.children.some((c) => c.isMesh && c.material.map === tex('leaf')), 'green leaf keeps its leaf texture');
    assert.equal(createWineObject('bomb').userData.kind, 'bomb', "'bomb' routes to createBomb");
  }));

test('sliced fruit halves show a glossy flesh-textured cut face, skin rim and protruding juice beads within 3 meshes', () =>
  withStubCanvas(() => {
    const fleshMap = tex('fruitFlesh');
    const skinMap = tex('fruit');
    for (const kind of ['apple', 'pear', 'peach']) {
      const built = createSliceable(kind);
      assert.equal(built.halves.length, 2);
      for (const half of built.halves) {
        const meshes = half.children.filter((c) => c.isMesh);
        assert.ok(meshes.length >= 2 && meshes.length <= 3, `${kind} half stays within 3 meshes (${meshes.length})`);
        const flesh = meshes.find((m) => m.material.map === fleshMap);
        assert.ok(flesh, `${kind} half exposes a flesh-textured cut face`);
        assert.ok(flesh.material.roughness <= 0.2, `${kind} cut face is glossy (${flesh.material.roughness})`);
        assert.ok(flesh.material.emissive && flesh.material.emissive.getHex() !== 0, `${kind} cut face carries a juice emissive boost`);
        flesh.geometry.computeBoundingBox();
        assert.ok(flesh.geometry.boundingBox.max.z > 0.01, `${kind} cut face has protruding juice beads`);
        const shell = meshes.find((m) => m.material.map === skinMap);
        assert.ok(shell, `${kind} half keeps its textured fruit shell`);
        const rim = meshes.find((m) => m !== flesh && m !== shell);
        assert.ok(rim, `${kind} half wraps the cut face in a skin rim`);
        assert.notEqual(rim.material, flesh.material, `${kind} rim uses its own skin material`);
      }
    }
  }));

test('sliced grape clusters expose wet pulp cores on the inner split plane within 3 meshes per half', () =>
  withStubCanvas(() => {
    const fleshMap = tex('fruitFlesh');
    for (const kind of ['red', 'white', 'malbec', 'torrontes', 'gold', 'special']) {
      const built = createSliceable(`grapes-${kind}`);
      assert.equal(built.halves.length, 2);
      for (const half of built.halves) {
        const meshes = half.children.filter((c) => c.isMesh);
        assert.ok(meshes.length <= 3, `${kind} cluster half stays within 3 meshes (${meshes.length})`);
        const pulp = meshes.find((m) => m.material.map === fleshMap);
        assert.ok(pulp, `${kind} cluster half shows juicy cut pulp`);
        assert.ok(pulp.material.roughness <= 0.2, `${kind} pulp is glossy (${pulp.material.roughness})`);
        pulp.geometry.computeBoundingBox();
        const bb = pulp.geometry.boundingBox;
        assert.ok(Math.abs(bb.max.x) < 0.2 && Math.abs(bb.min.x) < 0.2, `${kind} pulp hugs the split plane`);
      }
    }
  }));
