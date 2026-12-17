/**
 * Tracks every per-session GPU/DOM resource a world creates so it can be
 * released when the game ends. Shared procedural models live in the model
 * library cache and are intentionally NOT tracked here.
 */
export class Resources {
  constructor() {
    this.items = new Set();
    this.cleanups = new Set();
  }

  /** Track disposable GPU resources (geometry, material, texture, render target). */
  add(...items) {
    for (const it of items) if (it) this.items.add(it);
    return items[0];
  }

  /** Register an arbitrary cleanup callback (DOM nodes, timers, ...). */
  onDispose(fn) {
    if (typeof fn === 'function') this.cleanups.add(fn);
    return fn;
  }

  remove(item) {
    this.items.delete(item);
  }

  get count() {
    return this.items.size + this.cleanups.size;
  }

  dispose() {
    for (const fn of this.cleanups) {
      try {
        fn();
      } catch {
        /* cleanup must never throw */
      }
    }
    this.cleanups.clear();
    for (const it of this.items) {
      try {
        it.dispose?.();
      } catch {
        /* already disposed */
      }
    }
    this.items.clear();
  }
}
