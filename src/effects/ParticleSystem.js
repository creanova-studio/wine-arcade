import * as THREE from 'three';
import { rand } from '../core/utils.js';
import { tex } from '../objects/models.js';

const _color = new THREE.Color();

/**
 * Pooled additive point-sprite particle system (one draw call). Particles are
 * recycled through a ring buffer, so bursts never allocate during play.
 */
export class ParticleSystem {
  constructor({ max = 420, size = 0.42, resources = null, qualityScale = 1, texture = null } = {}) {
    this.max = max;
    this.size = size;
    this.qualityScale = qualityScale;
    this.cursor = 0;
    this.activeCount = 0;

    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.velocities = new Float32Array(max * 3);
    this.baseColors = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.gravity = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.swirl = new Float32Array(max);

    const geometry = new THREE.BufferGeometry();
    this.positionAttr = new THREE.BufferAttribute(this.positions, 3);
    this.colorAttr = new THREE.BufferAttribute(this.colors, 3);
    this.positionAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.positionAttr);
    geometry.setAttribute('color', this.colorAttr);

    const material = new THREE.PointsMaterial({
      size,
      map: texture || tex('glow'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      sizeAttenuation: true,
      toneMapped: false,
    });
    this.geometry = geometry;
    this.material = material;
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    resources?.add(geometry, material);
  }

  /**
   * Emit a burst.
   * options: count, colors[], speedMin/Max, lifeMin/Max, gravity, drag, spread,
   *          intensity, bias {x,y,z}, upward (0..1, keeps most particles going up)
   */
  burst(origin, options = {}) {
    const {
      count = 12,
      colors = [0xffffff],
      speedMin = 1.8,
      speedMax = 5.5,
      lifeMin = 0.3,
      lifeMax = 0.75,
      gravity = -9,
      drag = 0.8,
      spread = 0.22,
      intensity = 1.5,
      bias = null,
      upward = 0,
      swirl = 0,
    } = options;
    const n = Math.max(1, Math.round(count * this.qualityScale));
    const ox = origin.x || 0;
    const oy = origin.y || 0;
    const oz = origin.z || 0;
    for (let k = 0; k < n; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const p = i * 3;
      let dx = rand(-1, 1);
      let dy = rand(-1, 1);
      let dz = rand(-1, 1);
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len;
      dy /= len;
      dz /= len;
      if (upward > 0 && dy < 0) dy = -dy * (1 - upward);
      const speed = rand(speedMin, speedMax);
      this.positions[p] = ox + rand(-spread, spread);
      this.positions[p + 1] = oy + rand(-spread, spread);
      this.positions[p + 2] = oz + rand(-spread, spread);
      this.velocities[p] = dx * speed + (bias?.x || 0);
      this.velocities[p + 1] = dy * speed + (bias?.y || 0);
      this.velocities[p + 2] = dz * speed + (bias?.z || 0);
      _color.set(colors[Math.floor(Math.random() * colors.length) % colors.length]);
      this.baseColors[p] = _color.r * intensity;
      this.baseColors[p + 1] = _color.g * intensity;
      this.baseColors[p + 2] = _color.b * intensity;
      this.colors[p] = this.baseColors[p];
      this.colors[p + 1] = this.baseColors[p + 1];
      this.colors[p + 2] = this.baseColors[p + 2];
      const life = rand(lifeMin, lifeMax);
      this.life[i] = life;
      this.maxLife[i] = life;
      this.gravity[i] = gravity;
      this.drag[i] = drag;
      this.swirl[i] = swirl;
    }
  }

  update(dt) {
    let any = this.activeCount > 0;
    let count = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      const p = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.colors[p] = 0;
        this.colors[p + 1] = 0;
        this.colors[p + 2] = 0;
        continue;
      }
      count += 1;
      const damp = Math.max(0, 1 - this.drag[i] * dt);
      this.velocities[p] = this.velocities[p] * damp + this.swirl[i] * Math.sin(this.life[i] * 9) * dt;
      this.velocities[p + 1] = this.velocities[p + 1] * damp + this.gravity[i] * dt;
      this.velocities[p + 2] *= damp;
      this.positions[p] += this.velocities[p] * dt;
      this.positions[p + 1] += this.velocities[p + 1] * dt;
      this.positions[p + 2] += this.velocities[p + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      const fade = t * t;
      this.colors[p] = this.baseColors[p] * fade;
      this.colors[p + 1] = this.baseColors[p + 1] * fade;
      this.colors[p + 2] = this.baseColors[p + 2] * fade;
    }
    this.activeCount = count;
    if (any || count > 0) {
      this.positionAttr.needsUpdate = true;
      this.colorAttr.needsUpdate = true;
    }
  }

  clear() {
    this.life.fill(0);
    this.colors.fill(0);
    this.activeCount = 0;
    this.colorAttr.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
