import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PostFX } from '../effects/PostFX.js';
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
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x100a10, 1);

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

    this.resize();
  }

  get aspect() {
    return this.width / Math.max(1, this.height);
  }

  get isPortrait() {
    return this.height >= this.width;
  }

  resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.width = w;
    this.height = h;
    const pr = this.perf.computePixelRatio(w, h);
    this.pixelRatio = pr;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.postfx.setSize(w, h, pr);
    const info = { width: w, height: h, aspect: w / h, pixelRatio: pr };
    if (this.world?.camera) {
      this.world.camera.aspect = w / h;
      this.world.camera.updateProjectionMatrix();
    }
    this.world?.onResize?.(w, h, info);
  }

  applyQuality(settings) {
    this.renderer.shadowMap.enabled = settings.shadows;
    this.postfx.setEnabled(settings.bloom && this.world?.bloom !== false);
    this.postfx.setBloom(settings.bloomStrength);
    this.resize();
    this.world?.onQuality?.(this.perf.level, settings);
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
      return;
    }
    if (world.scene) {
      world.scene.environment = this.envTexture;
      world.scene.environmentIntensity = world.environmentIntensity ?? 0.45;
    }
    if (world.camera) {
      world.camera.aspect = this.width / this.height;
      world.camera.updateProjectionMatrix();
    }
    this.postfx.setCamera(world.scene, world.camera);
    this.postfx.setEnabled(this.perf.settings.bloom && world.bloom !== false);
    this.postfx.setBloom(this.perf.settings.bloomStrength * (world.bloomStrength ?? 1));
    this.resize();
  }

  render(dt, elapsed) {
    const world = this.world;
    if (!world || !world.scene || !world.camera || this.contextLost) return;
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
    this.canvas.removeEventListener('webglcontextlost', this._onLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
    this.postfx.dispose();
    this.envTexture.dispose();
    this.renderer.dispose();
  }
}
