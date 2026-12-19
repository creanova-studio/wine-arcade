import * as THREE from 'three';

/**
 * Glowing swipe ribbon for Grape Ninja. Points are pushed on every
 * pointermove; the ribbon is rebuilt each frame as a camera-facing strip that
 * tapers and fades toward the tail. One mesh, one draw call.
 */
export class SliceTrail {
  constructor({ maxPoints = 26, width = 0.12, lifetime = 0.2, color = 0xfff1c9, resources = null } = {}) {
    this.maxPoints = maxPoints;
    this.width = width;
    this.lifetime = lifetime;
    this.points = [];
    this.baseColor = new THREE.Color(color);

    this.positions = new Float32Array(maxPoints * 2 * 3);
    this.colors = new Float32Array(maxPoints * 2 * 3);
    const indices = [];
    for (let i = 0; i < maxPoints - 1; i++) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, b, c, b, d, c);
    }
    const geometry = new THREE.BufferGeometry();
    this.positionAttr = new THREE.BufferAttribute(this.positions, 3);
    this.colorAttr = new THREE.BufferAttribute(this.colors, 3);
    this.positionAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.positionAttr);
    geometry.setAttribute('color', this.colorAttr);
    geometry.setIndex(indices);
    geometry.setDrawRange(0, 0);

    const material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.geometry = geometry;
    this.material = material;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    resources?.add(geometry, material);
  }

  push(x, y, z = 0) {
    if (this.maxPoints <= 0) return;
    const pts = this.points;
    if (pts.length) {
      const last = pts[0];
      if (Math.hypot(x - last.x, y - last.y) < 0.06) {
        last.x = x;
        last.y = y;
        last.age = 0;
        return;
      }
    }
    // Reuse the oldest point when the trail is full to avoid a per-move allocation.
    const point = pts.length >= this.maxPoints ? pts.pop() : { x: 0, y: 0, z: 0, age: 0 };
    point.x = x;
    point.y = y;
    point.z = z;
    point.age = 0;
    pts.unshift(point);
  }

  update(dt) {
    const pts = this.points;
    for (let i = 0; i < pts.length; i++) pts[i].age += dt;
    while (pts.length && pts[pts.length - 1].age > this.lifetime) pts.pop();
    const n = pts.length;
    if (n < 2) {
      this.geometry.setDrawRange(0, 0);
      return;
    }
    for (let i = 0; i < n; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const nx = -ty;
      const ny = tx;
      const life = Math.max(0, 1 - pts[i].age / this.lifetime);
      const boost = i === 0 ? 1.3 : 1;
      const half = this.width * (0.25 + 0.75 * life) * boost;
      const a = (i * 2) * 3;
      const b = (i * 2 + 1) * 3;
      this.positions[a] = pts[i].x + nx * half;
      this.positions[a + 1] = pts[i].y + ny * half;
      this.positions[a + 2] = pts[i].z;
      this.positions[b] = pts[i].x - nx * half;
      this.positions[b + 1] = pts[i].y - ny * half;
      this.positions[b + 2] = pts[i].z;
      const c = life * life * 1.7;
      const r = this.baseColor.r * c;
      const g = this.baseColor.g * c;
      const bl = this.baseColor.b * c;
      this.colors[a] = r;
      this.colors[a + 1] = g;
      this.colors[a + 2] = bl;
      this.colors[b] = r;
      this.colors[b + 1] = g;
      this.colors[b + 2] = bl;
    }
    this.positionAttr.needsUpdate = true;
    this.colorAttr.needsUpdate = true;
    this.geometry.setDrawRange(0, (n - 1) * 6);
  }

  clear() {
    this.points.length = 0;
    this.geometry.setDrawRange(0, 0);
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
