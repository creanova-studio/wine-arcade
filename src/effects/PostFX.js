import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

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

    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.4, 0.55, 0.85);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
  }

  setCamera(scene, camera) {
    this.renderPass.scene = scene || new THREE.Scene();
    this.renderPass.camera = camera || this.renderPass.camera;
  }

  setSize(width, height, pixelRatio) {
    this.width = width;
    this.height = height;
    this.pixelRatio = pixelRatio;
    const pr = pixelRatio || 1;
    this.composer.setPixelRatio(pr);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(Math.max(1, Math.floor(width * pr * 0.5)), Math.max(1, Math.floor(height * pr * 0.5)));
  }

  setEnabled(enabled) {
    this.enabled = enabled !== false;
  }

  setBloom(strength) {
    this.bloomPass.strength = strength;
  }

  render(scene, camera, dt) {
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.composer.render(dt || 0.016);
  }

  dispose() {
    this.composer.dispose?.();
    this.bloomPass.dispose?.();
    this.outputPass.dispose?.();
    this.renderPass.dispose?.();
  }
}
