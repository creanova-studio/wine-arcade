import * as THREE from 'three';
import { clamp, mulberry32 } from '../core/utils.js';

/**
 * Reusable, deterministic model animation kit.
 *
 * Pure ESM: no DOM/canvas, no gsap and no imports of the model, texture or
 * particle modules. Shared geometry, materials and particle systems are passed
 * in by callers. Every handle supports manual `update(dt)` and, where it owns
 * state, `reset()`/`dispose()`; completed handles return `true` from `update`.
 */

const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ idle --- */

const IDLE_DEFAULTS = {
  bobAmplitude: 0.06,
  bobSpeed: 0.9,
  rotAmplitude: 0.08,
  rotSpeed: 0.7,
  breath: 0.012,
  phase: 0,
};

/** Pure sinusoidal idle sample for floating objects with natural rotation. */
export function idleSample(elapsed, options = {}) {
  const {
    bobAmplitude,
    bobSpeed,
    rotAmplitude,
    rotSpeed,
    breath,
    phase,
  } = { ...IDLE_DEFAULTS, ...options };
  const t = Number.isFinite(elapsed) ? elapsed : 0;
  return {
    bobY: Math.sin(t * bobSpeed + phase) * bobAmplitude,
    rotX: Math.sin(t * rotSpeed * 0.73 + phase * 0.5) * rotAmplitude * 0.6,
    rotY: Math.sin(t * rotSpeed * 0.5 + phase) * rotAmplitude,
    rotZ: Math.sin(t * rotSpeed * 0.61 + phase * 1.3) * rotAmplitude * 0.45,
    scale: 1 + Math.sin(t * bobSpeed * 0.8 + phase) * breath,
  };
}

/**
 * Idle motion handle. Captures the object's base transform once and always
 * applies offsets from that base, so repeated updates never accumulate drift.
 */
export function createIdleMotion(object, options = {}) {
  const opts = { ...IDLE_DEFAULTS, ...options };
  const basePosition = object.position.clone();
  const baseRotation = object.rotation.clone();
  const baseScale = object.scale.clone();

  const handle = {
    elapsed: 0,
    apply(elapsed) {
      const t = Number.isFinite(elapsed) ? elapsed : 0;
      handle.elapsed = t;
      const s = idleSample(t, opts);
      object.position.set(basePosition.x, basePosition.y + s.bobY, basePosition.z);
      object.rotation.set(
        baseRotation.x + s.rotX,
        baseRotation.y + s.rotY,
        baseRotation.z + s.rotZ,
      );
      object.scale.set(
        baseScale.x * s.scale,
        baseScale.y * s.scale,
        baseScale.z * s.scale,
      );
      return s;
    },
    update(dt) {
      handle.apply(handle.elapsed + (Number.isFinite(dt) ? dt : 0));
      return false;
    },
    reset() {
      handle.elapsed = 0;
      object.position.copy(basePosition);
      object.rotation.copy(baseRotation);
      object.scale.copy(baseScale);
    },
    dispose() {
      handle.reset();
    },
  };
  return handle;
}

/* ---------------------------------------------------------------- impact --- */

/**
 * Damped bounce/squash envelope for normalized time k in 0..1.
 * Exactly zero at k = 0 and k = 1, peaks early, positive in between.
 */
export function impactSample(k, { strength = 0.35 } = {}) {
  const t = clamp(Number.isFinite(k) ? k : 0, 0, 1);
  if (t === 0 || t === 1) return 0;
  return strength * Math.sin(Math.PI * t) * Math.exp(-1.6 * t);
}

/**
 * One-shot bounce/squash tween driven by `impactSample`. Restores the captured
 * base transform exactly on complete, cancel and reset.
 */
export function createBounceTween(object, options = {}) {
  const {
    strength = 0.35,
    duration = 0.45,
    direction = [0, 1, 0],
    squash = 0.12,
    onComplete = null,
  } = options;

  const dir = new THREE.Vector3(
    direction[0] ?? 0,
    direction[1] ?? 1,
    direction[2] ?? 0,
  );
  if (dir.lengthSq() < 1e-12) dir.set(0, 1, 0);
  dir.normalize();

  const basePosition = object.position.clone();
  const baseScale = object.scale.clone();
  const dur = Number.isFinite(duration) && duration > 0 ? duration : 0.45;

  let elapsed = 0;
  let active = true;
  let completed = false;

  const restoreBase = () => {
    object.position.copy(basePosition);
    object.scale.copy(baseScale);
  };

  const finish = () => {
    restoreBase();
    active = false;
    if (!completed) {
      completed = true;
      if (typeof onComplete === 'function') onComplete(object);
    }
  };

  const handle = {
    get active() {
      return active;
    },
    update(dt) {
      if (!active) return true;
      elapsed += Number.isFinite(dt) ? Math.max(0, dt) : 0;
      const k = clamp(elapsed / dur, 0, 1);
      if (k >= 1) {
        finish();
        return true;
      }
      const offset = impactSample(k, { strength });
      const q = impactSample(k, { strength: 1 });
      object.position.set(
        basePosition.x + dir.x * offset,
        basePosition.y + dir.y * offset,
        basePosition.z + dir.z * offset,
      );
      object.scale.set(
        baseScale.x * (1 + squash * 0.5 * q),
        baseScale.y * (1 - squash * q),
        baseScale.z * (1 + squash * 0.5 * q),
      );
      return false;
    },
    cancel() {
      restoreBase();
      active = false;
      completed = true;
    },
    reset() {
      restoreBase();
      elapsed = 0;
      active = true;
      completed = false;
    },
  };
  return handle;
}

/* ------------------------------------------------------------- scheduler --- */

/** Minimal manual animation scheduler that drops handles once they finish. */
export function createScheduler() {
  let handles = [];

  const disposeHandle = (handle) => {
    if (typeof handle?.dispose === 'function') handle.dispose();
    else if (typeof handle?.reset === 'function') handle.reset();
  };

  return {
    add(handle) {
      if (handle) handles.push(handle);
      return handle;
    },
    update(dt) {
      const remaining = [];
      let removed = 0;
      for (const handle of handles) {
        const done = typeof handle.update === 'function' ? handle.update(dt) : false;
        if (done) removed += 1;
        else remaining.push(handle);
      }
      handles = remaining;
      return removed;
    },
    clear() {
      for (const handle of handles) disposeHandle(handle);
      handles = [];
    },
    get size() {
      return handles.length;
    },
  };
}

/* -------------------------------------------------------- detached grapes --- */

/**
 * Berries that detach from a cluster and fall under gravity. Shares caller
 * geometry/material; only self-created resources are disposed by `dispose()`.
 */
export function createDetachedGrapes(options = {}) {
  const {
    geometry = null,
    material = null,
    origin = [0, 0, 0],
    count = 5,
    seed = 1,
    spread = 0.35,
    upBias = 1.4,
    gravity = 9.8,
    lifetime = 0.9,
    size = 0.16,
    targetY = -1.2,
    onComplete = null,
  } = options;

  const ownsGeometry = !geometry;
  const ownsMaterial = !material;
  const berryGeometry = geometry || new THREE.SphereGeometry(size * 0.5, 10, 8);
  const berryMaterial = material || new THREE.MeshStandardMaterial({
    color: 0x552244,
    roughness: 0.45,
    metalness: 0.05,
  });

  const group = new THREE.Group();
  group.name = 'detachedGrapes';
  group.position.set(origin[0] ?? 0, origin[1] ?? 0, origin[2] ?? 0);

  const rng = mulberry32(seed);
  const berries = [];
  const total = Math.max(1, Math.round(count));

  for (let i = 0; i < total; i++) {
    const mesh = new THREE.Mesh(berryGeometry, berryMaterial);
    mesh.castShadow = true;
    const angle = rng() * TAU;
    const radial = spread * (0.5 + rng() * 0.8);
    const position0 = new THREE.Vector3(
      Math.cos(angle) * radial * 0.35,
      (rng() - 0.2) * spread * 0.5,
      Math.sin(angle) * radial * 0.35,
    );
    const velocity0 = new THREE.Vector3(
      Math.cos(angle) * radial * 2.4,
      upBias * (0.65 + rng() * 0.7),
      Math.sin(angle) * radial * 2.4,
    );
    const spin = new THREE.Vector3(
      (rng() - 0.5) * 6,
      (rng() - 0.5) * 6,
      (rng() - 0.5) * 6,
    );
    mesh.position.copy(position0);
    group.add(mesh);
    berries.push({
      mesh,
      position0,
      velocity0,
      spin,
      position: position0.clone(),
      velocity: velocity0.clone(),
      rotation: new THREE.Vector3(0, 0, 0),
    });
  }

  let elapsed = 0;
  let active = true;
  let completed = false;
  let disposed = false;

  const restore = () => {
    for (const b of berries) {
      b.position.copy(b.position0);
      b.velocity.copy(b.velocity0);
      b.rotation.set(0, 0, 0);
      b.mesh.position.copy(b.position0);
      b.mesh.rotation.set(0, 0, 0);
      if (b.mesh.parent !== group) group.add(b.mesh);
    }
    elapsed = 0;
  };

  const finish = () => {
    for (const b of berries) group.remove(b.mesh);
    active = false;
    if (!completed) {
      completed = true;
      if (typeof onComplete === 'function') onComplete(group);
    }
  };

  const handle = {
    group,
    get active() {
      return active;
    },
    update(dt) {
      if (!active) return true;
      const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
      elapsed += step;
      let allBelow = true;
      for (const b of berries) {
        b.velocity.y -= gravity * step;
        b.position.addScaledVector(b.velocity, step);
        b.rotation.x += b.spin.x * step;
        b.rotation.y += b.spin.y * step;
        b.rotation.z += b.spin.z * step;
        b.mesh.position.copy(b.position);
        b.mesh.rotation.set(b.rotation.x, b.rotation.y, b.rotation.z);
        if (b.position.y > targetY) allBelow = false;
      }
      if (elapsed >= lifetime || allBelow) {
        finish();
        return true;
      }
      return false;
    },
    reset() {
      if (disposed) return;
      restore();
      active = true;
      completed = false;
    },
    dispose() {
      if (disposed) return;
      restore();
      active = false;
      disposed = true;
      group.removeFromParent?.();
      for (const b of berries) group.remove(b.mesh);
      if (ownsGeometry) berryGeometry.dispose?.();
      if (ownsMaterial) berryMaterial.dispose?.();
    },
  };
  return handle;
}

/* --------------------------------------------------------- bottle opening --- */

function worldPointToParentSpace(point, object) {
  const parent = object?.parent;
  if (!parent) return point.clone();
  parent.updateWorldMatrix?.(true, false);
  return parent.worldToLocal(point.clone());
}

/** Capsule lift + cork launch sequence driven by bottle userData parts. */
export function createBottleOpening(options = {}) {
  const {
    bottle = null,
    cork = null,
    origin = null,
    velocity = [0, 4.8, 0.6],
    spin = [3, 4, 2],
    gravity = 9.8,
    capsuleLift = 0.9,
    capsuleDuration = 0.28,
    lifetime = 1.4,
    onPop = null,
  } = options;

  const parts = bottle?.userData?.parts || {};
  const capsule = parts.capsule || null;
  const neck = bottle?.userData?.neck || null;

  const capsuleBase = {
    position: capsule ? capsule.position.clone() : new THREE.Vector3(),
    rotation: capsule ? capsule.rotation.clone() : new THREE.Euler(),
    scale: capsule ? capsule.scale.clone() : new THREE.Vector3(1, 1, 1),
    visible: capsule ? capsule.visible : false,
  };
  const capsuleBaseY = Number.isFinite(parts.capsuleBaseY)
    ? parts.capsuleBaseY
    : capsuleBase.position.y;

  const corkBase = cork
    ? {
        position: cork.position.clone(),
        rotation: cork.rotation.clone(),
        scale: cork.scale.clone(),
        visible: cork.visible,
      }
    : null;

  const neckTopY = Number.isFinite(parts.neckTopY)
    ? parts.neckTopY
    : (neck?.y ?? capsuleBaseY + 0.3);
  const launchLocal = origin
    ? new THREE.Vector3(origin[0] ?? 0, origin[1] ?? 0, origin[2] ?? 0)
    : new THREE.Vector3(neck?.x ?? 0, neck?.y ?? neckTopY, neck?.z ?? 0);

  const launchVelocity = new THREE.Vector3(
    velocity[0] ?? 0,
    velocity[1] ?? 0,
    velocity[2] ?? 0,
  );
  const corkVelocity = launchVelocity.clone();
  const spinVec = new THREE.Vector3(spin[0] ?? 0, spin[1] ?? 0, spin[2] ?? 0);

  const capsuleDur = Math.max(0, Number.isFinite(capsuleDuration) ? capsuleDuration : 0);
  const flightLife = Math.max(0, Number.isFinite(lifetime) ? lifetime : 0);

  let capsuleT = 0;
  let flightT = 0;
  let released = false;
  let popped = false;
  let active = true;
  let disposed = false;

  const releaseCapsule = () => {
    released = true;
    if (capsule) {
      capsule.position.y = capsuleBaseY + capsuleLift;
      capsule.visible = false;
    }
    if (!popped) {
      popped = true;
      if (typeof onPop === 'function') onPop(bottle);
    }
    if (cork) {
      let worldPoint = launchLocal.clone();
      if (bottle) {
        bottle.updateWorldMatrix?.(true, false);
        worldPoint.applyMatrix4(bottle.matrixWorld);
      }
      cork.position.copy(worldPointToParentSpace(worldPoint, cork));
      cork.rotation.copy(corkBase.rotation);
      corkVelocity.copy(launchVelocity);
    }
    flightT = 0;
  };

  const integrateCork = (dt) => {
    if (!cork) {
      flightT += dt;
      return;
    }
    corkVelocity.y -= gravity * dt;
    cork.position.addScaledVector(corkVelocity, dt);
    cork.rotation.x += spinVec.x * dt;
    cork.rotation.y += spinVec.y * dt;
    cork.rotation.z += spinVec.z * dt;
    flightT += dt;
  };

  const restore = () => {
    if (capsule) {
      capsule.position.copy(capsuleBase.position);
      capsule.rotation.copy(capsuleBase.rotation);
      capsule.scale.copy(capsuleBase.scale);
      capsule.visible = capsuleBase.visible;
    }
    if (cork && corkBase) {
      cork.position.copy(corkBase.position);
      cork.rotation.copy(corkBase.rotation);
      cork.scale.copy(corkBase.scale);
      cork.visible = corkBase.visible;
    }
    capsuleT = 0;
    flightT = 0;
    released = false;
    popped = false;
    corkVelocity.copy(launchVelocity);
  };

  const handle = {
    cork,
    get active() {
      return active;
    },
    update(dt) {
      if (!active) return true;
      const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
      if (!released) {
        const remaining = Math.max(0, capsuleDur - capsuleT);
        const use = Math.min(step, remaining);
        capsuleT += use;
        const p = capsuleDur > 0 ? clamp(capsuleT / capsuleDur, 0, 1) : 1;
        const ease = 1 - (1 - p) * (1 - p);
        if (capsule) capsule.position.y = capsuleBaseY + capsuleLift * ease;
        const leftover = step - use;
        if (capsuleT >= capsuleDur - 1e-12) releaseCapsule();
        if (leftover > 0) integrateCork(leftover);
      } else {
        integrateCork(step);
      }
      if (flightT >= flightLife - 1e-12) {
        active = false;
        return true;
      }
      return false;
    },
    reset() {
      if (disposed) return;
      restore();
      active = true;
    },
    cancel() {
      restore();
      active = false;
    },
    dispose() {
      if (disposed) return;
      restore();
      active = false;
      disposed = true;
    },
  };
  return handle;
}

/* ------------------------------------------------------------ liquid pour --- */

/**
 * Pouring liquid stream with detachable droplets and an idle/pouring/stopping/
 * done state machine. Only self-created geometry/material are disposed.
 */
export function createLiquidPour(options = {}) {
  const {
    color = 0x7a1830,
    radius = 0.035,
    height = 0.9,
    duration = 0.9,
    droplets = 3,
    flowSpeed = 2.2,
    material = null,
    geometry = null,
    seed = 1,
  } = options;

  const ownsGeometry = !geometry;
  const ownsMaterial = !material;

  let streamGeometry = geometry;
  let dropletGeometry = geometry;
  if (!streamGeometry) {
    streamGeometry = new THREE.CylinderGeometry(radius, radius * 0.75, 1, 10, 1, true);
    streamGeometry.translate(0, -0.5, 0); // top at y = 0, extends downward
    dropletGeometry = new THREE.SphereGeometry(radius * 1.15, 8, 6);
  }
  const pourMaterial = material || new THREE.MeshStandardMaterial({
    color,
    roughness: 0.2,
    metalness: 0,
    transparent: true,
    opacity: 0.92,
  });

  const group = new THREE.Group();
  group.name = 'liquidPour';

  const stream = new THREE.Mesh(streamGeometry, pourMaterial);
  stream.visible = false;
  stream.frustumCulled = false;
  group.add(stream);

  const rng = mulberry32(seed);
  const dropletRecords = [];
  const totalDroplets = Math.max(0, Math.round(droplets));
  const dur = Math.max(0, Number.isFinite(duration) ? duration : 0.9);
  const tailTime = Math.max(0.12, dur * 0.25);

  for (let i = 0; i < totalDroplets; i++) {
    const mesh = new THREE.Mesh(dropletGeometry, pourMaterial);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.scale.setScalar(geometry ? 0.6 : 1);
    group.add(mesh);
    dropletRecords.push({
      mesh,
      spawnAt: ((i + 1) / (totalDroplets + 1)) * dur,
      active: false,
      position: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      spin: new THREE.Vector3(
        (rng() - 0.5) * 4,
        (rng() - 0.5) * 4,
        (rng() - 0.5) * 4,
      ),
      jitterX: (rng() - 0.5) * radius * 2,
      jitterZ: (rng() - 0.5) * radius * 2,
      speed: flowSpeed * (0.45 + rng() * 0.45),
    });
  }

  const phase = rng() * TAU;
  let state = 'idle';
  let elapsed = 0;
  let streamLength = 0;
  let lengthAtStop = 0;
  let stopElapsed = 0;
  let disposed = false;

  const applyStream = () => {
    if (streamLength <= 1e-4) {
      stream.visible = false;
      stream.scale.set(1, 0.0001, 1);
      return;
    }
    stream.visible = true;
    const wobbleX = 1 + 0.15 * Math.sin(elapsed * 17 + phase);
    const wobbleZ = 1 + 0.12 * Math.cos(elapsed * 13.4 + phase);
    stream.position.x = Math.sin(elapsed * 13 + phase) * radius * 0.35;
    stream.position.z = Math.cos(elapsed * 9.1 + phase) * radius * 0.25;
    stream.scale.set(wobbleX, streamLength, wobbleZ);
  };

  const spawnDueDroplets = (t) => {
    for (const d of dropletRecords) {
      if (d.active || d.spawnAt > t) continue;
      d.active = true;
      d.position.set(
        stream.position.x + d.jitterX,
        -streamLength,
        stream.position.z + d.jitterZ,
      );
      d.velocity.set(d.jitterX * 0.6, -d.speed, d.jitterZ * 0.6);
      d.mesh.position.copy(d.position);
      d.mesh.rotation.set(0, 0, 0);
      d.mesh.visible = true;
    }
  };

  const updateDroplets = (dt) => {
    for (const d of dropletRecords) {
      if (!d.active) continue;
      d.velocity.y -= 9.8 * dt;
      d.position.addScaledVector(d.velocity, dt);
      d.mesh.position.copy(d.position);
      d.mesh.rotation.x += d.spin.x * dt;
      d.mesh.rotation.y += d.spin.y * dt;
      d.mesh.rotation.z += d.spin.z * dt;
      if (d.position.y < -(height + 1)) {
        d.active = false;
        d.mesh.visible = false;
      }
    }
  };

  const anyActiveDroplet = () => dropletRecords.some((d) => d.active);

  const clearRun = () => {
    elapsed = 0;
    streamLength = 0;
    lengthAtStop = 0;
    stopElapsed = 0;
    stream.visible = false;
    stream.scale.set(1, 0.0001, 1);
    stream.position.set(0, 0, 0);
    for (const d of dropletRecords) {
      d.active = false;
      d.mesh.visible = false;
      d.mesh.position.set(0, 0, 0);
      d.mesh.rotation.set(0, 0, 0);
    }
  };

  const handle = {
    group,
    get state() {
      return state;
    },
    get pouring() {
      return state === 'pouring';
    },
    start() {
      if (disposed) return;
      if (state === 'pouring' || state === 'stopping') return;
      clearRun();
      state = 'pouring';
    },
    stop() {
      if (state === 'pouring') {
        state = 'stopping';
        lengthAtStop = streamLength;
        stopElapsed = 0;
      } else if (state === 'idle') {
        state = 'done';
      }
    },
    update(dt) {
      if (state === 'idle') return false;
      if (state === 'done') return true;
      const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
      if (state === 'pouring') {
        elapsed += step;
        streamLength = Math.min(height, flowSpeed * elapsed);
        applyStream();
        spawnDueDroplets(elapsed);
        updateDroplets(step);
        if (elapsed >= dur) {
          state = 'stopping';
          lengthAtStop = streamLength;
          stopElapsed = 0;
        }
        return false;
      }
      // stopping: stream tail retracts, then wait for detached droplets to fall out.
      stopElapsed += step;
      const p = clamp(stopElapsed / tailTime, 0, 1);
      streamLength = lengthAtStop * (1 - p);
      applyStream();
      updateDroplets(step);
      if (p >= 1 && !anyActiveDroplet()) {
        state = 'done';
        streamLength = 0;
        applyStream();
        return true;
      }
      return false;
    },
    reset() {
      if (disposed) return;
      clearRun();
      state = 'idle';
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearRun();
      state = 'idle';
      group.removeFromParent?.();
      for (const child of group.children.slice()) group.remove(child);
      if (ownsGeometry) {
        streamGeometry.dispose?.();
        if (dropletGeometry !== streamGeometry) dropletGeometry.dispose?.();
      }
      if (ownsMaterial) pourMaterial.dispose?.();
    },
  };
  return handle;
}

/* ----------------------------------------------------------- burst presets --- */

const BURST_PRESETS = {
  'grape-red': {
    count: 16,
    colors: [0x5b1f4a, 0x7a1830, 0xa8204a],
    speedMin: 2.2,
    speedMax: 5.5,
    lifeMin: 0.35,
    lifeMax: 0.8,
    gravity: -9,
    drag: 0.8,
    spread: 0.24,
    intensity: 1.6,
  },
  'grape-white': {
    count: 16,
    colors: [0xd9e6a8, 0xe8e2b0, 0xf2dfa0],
    speedMin: 2.2,
    speedMax: 5.5,
    lifeMin: 0.35,
    lifeMax: 0.8,
    gravity: -9,
    drag: 0.8,
    spread: 0.24,
    intensity: 1.6,
  },
  'grape-gold': {
    count: 18,
    colors: [0xffd166, 0xffe08a, 0xfff3c4],
    speedMin: 2.4,
    speedMax: 6,
    lifeMin: 0.4,
    lifeMax: 0.9,
    gravity: -8,
    drag: 0.75,
    spread: 0.26,
    intensity: 1.9,
  },
  'grape-special': {
    count: 20,
    colors: [0xe84fa1, 0xff8fc7, 0xffc2e0],
    speedMin: 2.6,
    speedMax: 6.2,
    lifeMin: 0.4,
    lifeMax: 0.95,
    gravity: -8,
    drag: 0.7,
    spread: 0.28,
    intensity: 2,
  },
  bottle: {
    count: 14,
    colors: [0x17331f, 0x8f9a45, 0xf4e9d8],
    speedMin: 1.6,
    speedMax: 4.4,
    lifeMin: 0.3,
    lifeMax: 0.7,
    gravity: -8,
    drag: 0.85,
    spread: 0.2,
    intensity: 1.4,
  },
  cork: {
    count: 10,
    colors: [0xc9a06a, 0xd8b47f, 0xf0d6a8],
    speedMin: 1.4,
    speedMax: 3.6,
    lifeMin: 0.25,
    lifeMax: 0.6,
    gravity: -7,
    drag: 1,
    spread: 0.16,
    intensity: 1.3,
  },
  collect: {
    count: 12,
    colors: [0xffd166, 0xffb347, 0xfff3c4],
    speedMin: 2,
    speedMax: 5,
    lifeMin: 0.3,
    lifeMax: 0.7,
    gravity: -6,
    drag: 0.9,
    spread: 0.2,
    intensity: 1.7,
  },
};

/** Fresh burst option object for `ParticleSystem.burst`; unknown kinds use `collect`. */
export function burstPreset(kind) {
  const preset = BURST_PRESETS[kind] || BURST_PRESETS.collect;
  return { ...preset, colors: preset.colors.slice() };
}

const BURST_OVERRIDE_KEYS = [
  'count',
  'colors',
  'speedMin',
  'speedMax',
  'lifeMin',
  'lifeMax',
  'gravity',
  'drag',
  'spread',
  'intensity',
];

/**
 * Merge a burst preset with caller overrides and emit exactly one burst.
 * Returns the merged options, or `null` when the particle system has no `burst`.
 */
export function emitCollectBurst(particles, origin, options = {}) {
  if (!particles || typeof particles.burst !== 'function') return null;
  const merged = burstPreset(options.kind || 'collect');
  for (const key of BURST_OVERRIDE_KEYS) {
    if (options[key] !== undefined) {
      merged[key] = key === 'colors' && Array.isArray(options.colors)
        ? options.colors.slice()
        : options[key];
    }
  }
  particles.burst(origin, merged);
  return merged;
}
