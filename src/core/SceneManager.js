import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PostFX, BASE_EXPOSURE } from '../effects/PostFX.js';
import { planeBounds } from './utils.js';

/**
 * Owns the WebGLRenderer, the environment map, the post-processing chain and
 * the active "world" ({ scene, camera, update, ... }). Worlds are plain
 * objects built by the menu scene or by each game module.
 */
export class SceneManager {
  constructor({ canvas, perf }) {
    this.canvas = canvas;
    this.perf = perf;
    this.world = null;
    this.width = 1;
    this.height = 1;
    this.pixelRatio = 1;
    this.devicePixelRatio = 1;
    this.bufferWidth = 1;
    this.bufferHeight = 1;
    this.contextLost = false;
    this.onContextLost = null;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = BASE_EXPOSURE;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Count draw work across every pass of the frame (shadow map + post FX)
    // instead of resetting on each internal renderer.render() call.
    this.renderer.info.autoReset = false;
    // Deep bordo-black backdrop: kills the grey lift behind the dark scenes.
    this.renderer.setClearColor(0x0b0508, 1);

    // Procedural studio environment so glass, bottles and gold read as PBR.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(room, 0.04).texture;
    pmrem.dispose();
    room.traverse?.((o) => {
      o.geometry?.dispose?.();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => m.dispose?.());
      }
    });

    this.postfx = new PostFX(this.renderer);

    this.applyQuality = this.applyQuality.bind(this);
    this._offQuality = perf.onApply(this.applyQuality);
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    document.addEventListener('fullscreenchange', this._onResize);
    // Mobile browsers resize the visible viewport when their toolbars slide.
    this._visualViewport = typeof window !== 'undefined' ? window.visualViewport || null : null;
    this._visualViewport?.addEventListener('resize', this._onResize);
    // Watch the CSS box itself: 100dvh changes and layout shifts that never
    // fire a window resize still need a backing-store sync.
    this._resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined' && canvas) {
      this._resizeObserver = new ResizeObserver(this._onResize);
      this._resizeObserver.observe(canvas);
    }
    // Monitor moves change devicePixelRatio without a guaranteed resize event.
    this._dprQuery = null;
    this._onDprChange = () => {
      this._watchDpr();
      this.resize();
    };
    this._watchDpr();

    this._onLost = (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.onContextLost?.(true);
    };
    this._onRestored = () => {
      this.contextLost = false;
      this.onContextLost?.(false);
      this.resize();
    };
    canvas.addEventListener('webglcontextlost', this._onLost, false);
    canvas.addEventListener('webglcontextrestored', this._onRestored, false);

    this.resize(true);
  }

  get aspect() {
    return this.width / Math.max(1, this.height);
  }

  get isPortrait() {
    return this.height >= this.width;
  }

  /** Re-arm the DPR media query so the next monitor/resolution change fires. */
  _watchDpr() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const prev = this._dprQuery;
    if (prev) {
      if (prev.removeEventListener) prev.removeEventListener('change', this._onDprChange);
      else if (prev.removeListener) prev.removeListener(this._onDprChange);
    }
    const dpr = window.devicePixelRatio || 1;
    const query = window.matchMedia(`(resolution: ${dpr}dppx)`);
    this._dprQuery = query;
    if (query.addEventListener) query.addEventListener('change', this._onDprChange);
    else if (query.addListener) query.addListener(this._onDprChange);
  }

  resize(force = false) {
    // Prefer the canvas CSS box (fills #app, tracks 100dvh / visual viewport)
    // and fall back to the window when the canvas has not been laid out yet.
    const rect = this.canvas?.getBoundingClientRect?.();
    const w = Math.max(1, Math.round(rect?.width || 0) || window.innerWidth);
    const h = Math.max(1, Math.round(rect?.height || 0) || window.innerHeight);
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const pr = this.perf.computePixelRatio(w, h, dpr);
    const same =
      w === this.width &&
      h === this.height &&
      pr === this.pixelRatio &&
      dpr === this.devicePixelRatio;
    // ResizeObserver and the window/DPR listeners often fire several times for
    // the same box; reallocating the backing store is expensive, so skip it.
    if (!force && same) return;
    const sizeChanged = w !== this.width || h !== this.height;
    const prChanged = pr !== this.pixelRatio;
    this.width = w;
    this.height = h;
    this.devicePixelRatio = dpr;
    this.pixelRatio = pr;
    if (prChanged) this.renderer.setPixelRatio(pr);
    if (sizeChanged || prChanged) this.renderer.setSize(w, h, false);
    this.bufferWidth = Math.max(1, Math.round(w * pr));
    this.bufferHeight = Math.max(1, Math.round(h * pr));
    // Composer and bloom pass follow the same CSS size + pixel ratio as the canvas.
    this.postfx.setSize(w, h, pr);
    const info = {
      width: w,
      height: h,
      aspect: w / h,
      pixelRatio: pr,
      devicePixelRatio: dpr,
      bufferWidth: this.bufferWidth,
      bufferHeight: this.bufferHeight,
      isPortrait: h >= w,
    };
    if (this.world?.camera && (sizeChanged || force)) {
      this.world.camera.aspect = w / h;
      this.world.camera.updateProjectionMatrix();
    }
    if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
    if (sizeChanged || force) this.world?.onResize?.(w, h, info);
  }

  applyQuality(settings) {
    this.renderer.shadowMap.enabled = !!settings.shadows;
    if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
    this.postfx.setEnabled(settings.bloom && this.world?.bloom !== false);
    this.postfx.setBloom(settings.bloomStrength);
    this.resize();
    this.world?.onQuality?.(this.perf.level, settings);
    // Quality may toggle shadows / change the shadow map budget for a world
    // that only refreshes its map manually.
    if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
  }

  /** Bounds of the visible plane z at the active world's camera. */
  bounds(planeZ = 0) {
    if (!this.world?.camera) {
      return { left: -4.5, right: 4.5, bottom: -8, top: 8, width: 9, height: 16, cx: 0, cy: 0 };
    }
    return planeBounds(this.world.camera, planeZ);
  }

  setWorld(world) {
    const previous = this.world;
    if (previous && previous !== world) previous.onDeactivate?.();
    this.world = world || null;
    if (!world) {
      this.postfx.setCamera(null, null);
      this.renderer.shadowMap.autoUpdate = true;
      return;
    }
    // Worlds whose shadow casters are static (menu backdrop) refresh their
    // shadow map on layout/quality changes instead of re-rendering every frame.
    this.renderer.shadowMap.autoUpdate = world.shadowAutoUpdate !== false;
    this.renderer.shadowMap.needsUpdate = true;
    if (world.scene) {
      world.scene.environment = this.envTexture;
      world.scene.environmentIntensity = world.environmentIntensity ?? 0.38;
    }
    this.postfx.setExposure(world.exposure ?? BASE_EXPOSURE);
    if (world.camera) {
      world.camera.aspect = this.width / this.height;
      world.camera.updateProjectionMatrix();
    }
    this.postfx.setCamera(world.scene, world.camera);
    this.postfx.setEnabled(this.perf.settings.bloom && world.bloom !== false);
    this.postfx.setBloom(this.perf.settings.bloomStrength * (world.bloomStrength ?? 1));
    this.resize(true);
  }

  render(dt, elapsed) {
    const world = this.world;
    if (!world || !world.scene || !world.camera || this.contextLost) return;
    const info = this.renderer.info;
    if (info.autoReset === false) info.reset();
    if (this.perf.settings.bloom && world.bloom !== false) {
      this.postfx.render(world.scene, world.camera, dt);
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(world.scene, world.camera);
    }
  }

  dispose() {
    this._offQuality?.();
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('orientationchange', this._onResize);
    document.removeEventListener('fullscreenchange', this._onResize);
    this._visualViewport?.removeEventListener('resize', this._onResize);
    this._resizeObserver?.disconnect?.();
    const dprQuery = this._dprQuery;
    if (dprQuery) {
      if (dprQuery.removeEventListener) dprQuery.removeEventListener('change', this._onDprChange);
      else if (dprQuery.removeListener) dprQuery.removeListener(this._onDprChange);
      this._dprQuery = null;
    }
    this.canvas.removeEventListener('webglcontextlost', this._onLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
    this.postfx.dispose();
    this.envTexture.dispose();
    this.renderer.dispose();
  }
}
