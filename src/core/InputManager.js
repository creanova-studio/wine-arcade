import * as THREE from 'three';
import { pointerToPlane } from './utils.js';

/**
 * Centralised Pointer Events layer for the touch totem.
 * - Normalises every pointer to CSS pixels and NDC.
 * - Tracks multi-touch pointers independently.
 * - Emits swipe segments (previous -> current) for slicing games.
 * - Raycasts 3D targets.
 * - Blocks browser gestures that interfere with play (context menu, drag,
 *   pinch zoom, pull-to-refresh, text selection) and requests fullscreen on
 *   the first touch.
 */
export class InputManager {
  constructor({ canvas, autoFullscreen = true, onFirstGesture = null } = {}) {
    this.canvas = canvas;
    this.autoFullscreen = autoFullscreen;
    this.onFirstGesture = onFirstGesture;
    this.target = null;
    this.pointers = new Map();
    this.lastActivity = performance.now();
    this.gestureSeen = false;
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._planeNdc = { x: 0, y: 0 };
    this._planePoint = new THREE.Vector3();
    this._listeners = [];

    this._down = this._down.bind(this);
    this._move = this._move.bind(this);
    this._up = this._up.bind(this);
    this._cancel = this._cancel.bind(this);
    this._key = this._key.bind(this);
    this._block = (e) => {
      if (e.cancelable) e.preventDefault();
    };
    this._ping = () => this.ping();

    this._listen(this.canvas, 'pointerdown', this._down);
    this._listen(window, 'pointermove', this._move);
    this._listen(window, 'pointerup', this._up);
    this._listen(window, 'pointercancel', this._cancel);
    this._listen(window, 'pointerdown', this._ping, true);
    this._listen(window, 'keydown', this._key);
    this._listen(window, 'contextmenu', this._block);
    this._listen(window, 'dragstart', this._block);
    this._listen(window, 'selectstart', this._block);
    this._listen(document, 'touchmove', this._block, { passive: false });
    this._listen(document, 'gesturestart', this._block);
    this._listen(document, 'gesturechange', this._block);
    this._listen(document, 'dblclick', this._block);
  }

  _listen(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    this._listeners.push([target, type, handler, options]);
  }

  setTarget(target) {
    this.target = target || null;
    if (!target) this.pointers.clear();
  }

  ping() {
    this.lastActivity = performance.now();
  }

  idleSeconds() {
    return (performance.now() - this.lastActivity) / 1000;
  }

  _makePointer(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const w = rect.width || 1;
    const h = rect.height || 1;
    return {
      id: e.pointerId,
      x,
      y,
      nx: (x / w) * 2 - 1,
      ny: -((y / h) * 2 - 1),
      pointerType: e.pointerType || 'touch',
      t: performance.now(),
      startX: x,
      startY: y,
      startT: performance.now(),
      moved: false,
      prevX: x,
      prevY: y,
    };
  }

  _requestFullscreen() {
    if (!this.autoFullscreen) return;
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && el.requestFullscreen) {
        const p = el.requestFullscreen({ navigationUI: 'hide' });
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        const p = screen.orientation.lock('portrait');
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch {
      /* fullscreen unavailable (desktop preview, headless, ...) */
    }
  }

  _down(e) {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    this.ping();
    if (!this.gestureSeen) {
      this.gestureSeen = true;
      this._requestFullscreen();
      try {
        this.onFirstGesture?.();
      } catch {
        /* ignore */
      }
    }
    const p = this._makePointer(e);
    p.active = true;
    this.pointers.set(e.pointerId, p);
    try {
      this.canvas.setPointerCapture?.(e.pointerId);
    } catch {
      /* pointer capture is optional */
    }
    const info = { pointerId: e.pointerId, count: this.pointers.size };
    this.target?.onDown?.(p, info);
  }

  _move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      // Hover (mouse without button pressed).
      if (e.pointerType === 'mouse' && this.target?.onHover) {
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
        const w = rect.width || 1;
        const h = rect.height || 1;
        this.target.onHover({
          id: e.pointerId,
          x,
          y,
          nx: (x / w) * 2 - 1,
          ny: -((y / h) * 2 - 1),
          pointerType: 'mouse',
        });
      }
      return;
    }
    const now = performance.now();
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const w = rect.width || 1;
    const h = rect.height || 1;
    p.prevX = p.x;
    p.prevY = p.y;
    p.x = x;
    p.y = y;
    p.nx = (x / w) * 2 - 1;
    p.ny = -((y / h) * 2 - 1);
    p.t = now;
    if (Math.hypot(p.x - p.startX, p.y - p.startY) > 10) p.moved = true;
    if (p.moved) this.ping();
    const segment = { x0: p.prevX, y0: p.prevY, x1: p.x, y1: p.y, dt: Math.max(1, now - p.startT) };
    this.target?.onMove?.(p, segment);
  }

  _finish(e, cancelled) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    try {
      this.canvas.releasePointerCapture?.(e.pointerId);
    } catch {
      /* ignore */
    }
    p.active = false;
    const duration = performance.now() - p.startT;
    const wasTap = !cancelled && !p.moved && duration < 900;
    if (cancelled) this.target?.onCancel?.(p);
    else this.target?.onUp?.(p, { wasTap, duration });
  }

  _up(e) {
    this._finish(e, false);
  }

  _cancel(e) {
    this._finish(e, true);
  }

  _key(e) {
    if (e.key === 'Escape' || e.key === 'Backspace') this.target?.onBack?.(e);
    this.target?.onKey?.(e);
  }

  /** Raycast against scene objects using the current pointer. */
  raycast(camera, objects, pointer, recursive = true) {
    if (!camera) return [];
    this._ndc.set(pointer.nx, pointer.ny);
    camera.updateMatrixWorld();
    this._raycaster.setFromCamera(this._ndc, camera);
    const list = Array.isArray(objects) ? objects : [objects];
    return this._raycaster.intersectObjects(list.filter(Boolean), recursive);
  }

  /** World point on the plane z = planeZ under the pointer. */
  toPlane(camera, pointer, planeZ = 0, out = this._planePoint) {
    this._planeNdc.x = pointer.nx;
    this._planeNdc.y = pointer.ny;
    return pointerToPlane(camera, this._planeNdc, planeZ, out);
  }

  /** True while at least one pointer is down. */
  get activeCount() {
    return this.pointers.size;
  }

  dispose() {
    for (const [target, type, handler, options] of this._listeners) {
      target.removeEventListener(type, handler, options);
    }
    this._listeners.length = 0;
    this.pointers.clear();
    this.target = null;
  }
}
