// In-page renderer for scripts/models-gallery.mjs.
// Serves through Vite so bare imports ("three") resolve without a build step.
import * as THREE from 'three';
import {
  WINE_OBJECT_KINDS,
  WINE_OBJECT_LABELS,
  createWineObject,
} from '/src/objects/models.js';

const SIZE = 1024;
const BACKGROUND = 0x8a8782;

const errors = [];
window.addEventListener('error', (event) => {
  errors.push(String(event.error?.stack || event.message || event));
});
window.addEventListener('unhandledrejection', (event) => {
  errors.push(String(event.reason?.stack || event.reason));
});

const canvas = document.getElementById('gallery');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(1);
renderer.setSize(SIZE, SIZE, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(BACKGROUND);

// Consistent neutral studio setup with a warm key light.
scene.add(new THREE.HemisphereLight(0xfff4e6, 0x45403b, 1.05));
scene.add(new THREE.AmbientLight(0xffffff, 0.18));

const key = new THREE.DirectionalLight(0xffe0b5, 2.6);
key.position.set(4, 6.5, 5.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -4;
key.shadow.camera.right = 4;
key.shadow.camera.top = 4;
key.shadow.camera.bottom = -4;
key.shadow.camera.near = 0.1;
key.shadow.camera.far = 20;
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.02;
scene.add(key);
scene.add(key.target);

const fill = new THREE.DirectionalLight(0xdbe6f2, 0.85);
fill.position.set(-5, 2.5, 3.5);
scene.add(fill);

const rim = new THREE.DirectionalLight(0xfff2df, 0.9);
rim.position.set(-2.5, 4, -5);
scene.add(rim);

const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
const viewDir = new THREE.Vector3(0.85, 0.45, 1.35).normalize();
let current = null;
let chain = Promise.resolve();

async function settle() {
  if (document.fonts?.ready) await document.fonts.ready;
  renderer.shadowMap.needsUpdate = true;
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

async function renderKind(kind) {
  if (!WINE_OBJECT_KINDS.includes(kind)) {
    throw new Error(`Unknown model kind: ${kind}`);
  }
  if (current) {
    scene.remove(current);
    current = null;
  }

  const object = createWineObject(kind);
  if (!object) throw new Error(`createWineObject returned no object for ${kind}`);
  object.traverse((node) => {
    if (node.isMesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  scene.add(object);
  current = object;
  object.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) throw new Error(`Empty bounds for ${kind}`);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const center = sphere.center;
  const radius = Math.max(sphere.radius, 0.001);
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const distance = (radius / Math.sin(fov / 2)) * 1.12;

  camera.near = Math.max(0.01, distance - radius * 2.5);
  camera.far = Math.max(100, distance + radius * 5);
  camera.position.copy(center).addScaledVector(viewDir, distance);
  camera.lookAt(center);
  camera.updateProjectionMatrix();

  await settle();
  const size = box.getSize(new THREE.Vector3());
  return {
    kind,
    label: WINE_OBJECT_LABELS[kind] || kind,
    size: [size.x, size.y, size.z].map((n) => Number(n.toFixed(3))),
    radius: Number(radius.toFixed(3)),
  };
}

function show(kind) {
  const task = chain.then(() => renderKind(kind));
  chain = task.catch(() => {});
  return task;
}

window.__MODEL_GALLERY__ = {
  ready: true,
  kinds: [...WINE_OBJECT_KINDS],
  labels: { ...WINE_OBJECT_LABELS },
  show,
  getErrors: () => [...errors],
  rendererInfo: () => ({
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    programs: renderer.info.programs?.length ?? null,
  }),
};

await settle();
