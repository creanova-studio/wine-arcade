import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Base ACES exposure shared by every world. Kept slightly under 1 so bright
 * cream/gold surfaces keep their color instead of washing out to white.
 */
export const BASE_EXPOSURE = 0.92;

/**
 * Moderate post-processing chain: RenderPass -> UnrealBloomPass (half-res) ->
 * OutputPass (tone mapping + sRGB conversion). Disabled automatically on the
 * lower quality tiers, where the renderer draws directly.
 */
export class PostFX {
  constructor(renderer) {
    this.renderer = renderer;
    this.enabled = true;
    this.width = 1;
    this.height = 1;
    this.pixelRatio = 1;
    this.exposure = BASE_EXPOSURE;
    this._emptyScene = new THREE.Scene();
    // Bloom is a very soft glow: rendering it at 40% of the canvas resolution
    // (mip 0 = 20%) keeps the same visual falloff with ~36% less fill work.
    this.bloomScale = 0.4;

    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(this._emptyScene, new THREE.PerspectiveCamera());
    // Tight bloom (lower radius, higher threshold) so only emissive highlights
    // glow and saturated surfaces keep their hue.
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.45, 0.9);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
  }

  setCamera(scene, camera) {
    this.renderPass.scene = scene || this._emptyScene;
    this.renderPass.camera = camera || this.renderPass.camera;
  }

  setSize(width, height, pixelRatio) {
    const pr = pixelRatio || 1;
    if (width === this.width && height === this.height && pr === this.pixelRatio) return;
    this.width = width;
    this.height = height;
    this.pixelRatio = pr;
    this.composer.setPixelRatio(pr);
    this.composer.setSize(width, height);
    const scale = this.bloomScale;
    this.bloomPass.setSize(
      Math.max(1, Math.floor(width * pr * scale)),
      Math.max(1, Math.floor(height * pr * scale)),
    );
  }

  setEnabled(enabled) {
    this.enabled = enabled !== false;
  }

  setBloom(strength, radius = null, threshold = null) {
    if (Number.isFinite(strength)) this.bloomPass.strength = Math.max(0, strength);
    if (Number.isFinite(radius)) this.bloomPass.radius = radius;
    if (Number.isFinite(threshold)) this.bloomPass.threshold = threshold;
  }

  /**
   * Own the renderer exposure in one place: the OutputPass reads
   * renderer.toneMappingExposure on every frame, so updating it here is enough
   * for both the composer and the direct (no-bloom) render path.
   */
  setExposure(value) {
    if (!Number.isFinite(value)) return;
    this.exposure = THREE.MathUtils.clamp(value, 0.4, 2);
    this.renderer.toneMappingExposure = this.exposure;
  }

  render(scene, camera, dt) {
    // setCamera() is called by SceneManager.setWorld(); only patch when a
    // caller swaps its scene/camera without notifying the manager.
    if (this.renderPass.scene !== scene) this.renderPass.scene = scene;
    if (this.renderPass.camera !== camera) this.renderPass.camera = camera;
    this.composer.render(dt || 0.016);
  }

  dispose() {
    this.composer.dispose?.();
    this.bloomPass.dispose?.();
    this.outputPass.dispose?.();
    this.renderPass.dispose?.();
  }
}
