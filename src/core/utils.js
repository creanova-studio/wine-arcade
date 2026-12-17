import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const rand = (min = 0, max = 1) => min + Math.random() * (max - min);
export const randInt = (min, max) => Math.floor(rand(min, max + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Deterministic PRNG for tests and seeded shuffles. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatScore(n) {
  return Math.round(n || 0).toLocaleString('es-AR');
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** True when segment (x1,y1)-(x2,y2) passes within r of (cx,cy). */
export function segmentCircle(x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((cx - x1) * dx + (cy - y1) * dy) / len2 : 0;
  t = clamp(t, 0, 1);
  const px = x1 + t * dx;
  const py = y1 + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return ex * ex + ey * ey <= r * r;
}

const _dir = new THREE.Vector3();
const _origin = new THREE.Vector3();

/** Intersect the pointer ray (NDC) with the world plane z = planeZ. */
export function pointerToPlane(camera, ndc, planeZ = 0, out = new THREE.Vector3()) {
  camera.updateMatrixWorld();
  _origin.setFromMatrixPosition(camera.matrixWorld);
  _dir.set(ndc.x, ndc.y, 0.5).unproject(camera).sub(_origin).normalize();
  if (Math.abs(_dir.z) < 1e-6) return out.copy(_origin);
  const t = (planeZ - _origin.z) / _dir.z;
  return out.copy(_origin).addScaledVector(_dir, t);
}

/** Visible world rectangle at plane z for the given camera. */
export function planeBounds(camera, planeZ = 0) {
  const bl = pointerToPlane(camera, { x: -1, y: -1 }, planeZ, new THREE.Vector3());
  const tr = pointerToPlane(camera, { x: 1, y: 1 }, planeZ, new THREE.Vector3());
  return {
    left: bl.x,
    right: tr.x,
    bottom: bl.y,
    top: tr.y,
    width: tr.x - bl.x,
    height: tr.y - bl.y,
    cx: (bl.x + tr.x) / 2,
    cy: (bl.y + tr.y) / 2,
  };
}

/**
 * Initial velocity so that a projectile launched at `from` reaches `to` in `time`
 * seconds under a downward gravity of magnitude `gravity`.
 */
export function ballisticVelocity(from, to, time, gravity) {
  return {
    x: (to.x - from.x) / time,
    y: (to.y - from.y) / time + 0.5 * gravity * time,
    z: (to.z - from.z) / time,
  };
}

export function disposeObject3D(root) {
  if (!root) return;
  root.traverse?.((obj) => {
    if (obj.geometry && obj.userData?.ownGeometry) obj.geometry.dispose?.();
  });
}
