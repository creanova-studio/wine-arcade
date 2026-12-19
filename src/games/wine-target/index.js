import * as THREE from 'three';
import { gsap } from 'gsap';
import {
  Materials,
  createBarrel,
  createBottle,
  createGlowSprite,
  createTarget,
  createWineObject,
  tex,
} from '../../objects/models.js';
import { ParticleSystem } from '../../effects/ParticleSystem.js';
import { ballisticVelocity, clamp, damp, mulberry32, rand } from '../../core/utils.js';
import {
  BACKDROP_SHAPES,
  BACKDROP_Z_FAR,
  BACKDROP_Z_NEAR,
  CORK_LIFE,
  CORK_RADIUS,
  FIRE_COOLDOWN,
  FLIGHT_TIME,
  GRAVITY,
  HIT_Z_WINDOW,
  MAX_CORKS,
  MAX_TARGETS,
  MISS,
  PERFECT,
  PLAYFIELD_Z,
  RETICLE_Z,
  ROUND_SECONDS,
  TARGETS,
  accuracy,
  createRound,
  createTargetPlan,
  hitScore,
  hitRadius,
  hitTest,
  nextStreak,
  pickTargetKind,
  sampleTargetPlan,
  spawnInterval,
  streakMultiplier,
  targetLifetime,
  targetMount,
  tickRound,
} from './logic.js';

// ---------------------------------------------------------------------------
// Tuning constants local to the 3D scene
// ---------------------------------------------------------------------------
const FIXED_STEP = 1 / 60;
const MAX_TILT = (65 * Math.PI) / 180;
const APPEAR_TIME = 0.32;
const VANISH_TIME = 0.34;
const DEATH_TIME = 0.28;
const MUZZLE_TIME = 0.16;
const OVERLAP_DIST = 1.9;
const DUST_COUNT = 64;
const HIT_SAMPLES = 6;
// Stage composition: every target lives on the PLAYFIELD_Z plane, a dark
// framed board sits right behind it, and the winery backdrop recedes into fog
// far behind both so nothing competes with the targets.
const STAGE_BOARD_Z = PLAYFIELD_Z - 1.1;
const STAGE_FRAME_Z = PLAYFIELD_Z - 1.05;
const MOUNT_Z = PLAYFIELD_Z - 0.16;
const SHADOW_Z = PLAYFIELD_Z - 0.24;
const FOG_COLOR = 0x1b0b10;
const FOG_NEAR = 18.5;
const FOG_FAR = 30.5;
const BULB_Z = BACKDROP_Z_NEAR - 0.25;
// Rapier integrates with semi-implicit Euler: over the 0.5 s flight the cork
// lands 0.5 * g * dt * T below the analytic parabola. Lift the ballistic aim
// by that amount so a tap on a target centre lands on it.
const EULER_LIFT = 0.5 * GRAVITY * FIXED_STEP * FLIGHT_TIME;

// Module-level scratch: gameplay never allocates per frame.
const _aim = new THREE.Vector3();
const _lifted = new THREE.Vector3();
const _origin = new THREE.Vector3();
const _motion = { x: 0, y: 0 };
const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);
const _rot = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);

/** Impact particles and sound flavour per target kind. */
const HIT_FX = {
  // cream paper + gold dust
  diana: {
    colors: [0xf7efe1, 0xe8d9be, 0xd6ad62],
    count: 18,
    speedMin: 2.2,
    speedMax: 5.6,
    lifeMin: 0.3,
    lifeMax: 0.7,
    gravity: -6,
    drag: 1.2,
    spread: 0.28,
    intensity: 1.6,
    upward: 0.25,
    swirl: 0.4,
  },
  // glass shards
  botella: {
    colors: [0xdfe6dd, 0xf7efe1, 0x9fb2a4],
    count: 24,
    speedMin: 2.6,
    speedMax: 6.8,
    lifeMin: 0.35,
    lifeMax: 0.85,
    gravity: -12,
    drag: 0.5,
    spread: 0.22,
    intensity: 1.7,
    upward: 0.35,
    swirl: 0.3,
  },
  // wood chips
  barrica: {
    colors: [0x8a5526, 0x5a3315, 0xc9a45c],
    count: 22,
    speedMin: 2.0,
    speedMax: 5.2,
    lifeMin: 0.4,
    lifeMax: 0.9,
    gravity: -14,
    drag: 0.4,
    spread: 0.3,
    intensity: 1.5,
    upward: 0.4,
    swirl: 0.2,
  },
  // grape juice
  racimo: {
    colors: [0x90143b, 0xa8325a, 0x5a1030],
    count: 20,
    speedMin: 2.2,
    speedMax: 5.6,
    lifeMin: 0.3,
    lifeMax: 0.78,
    gravity: -10,
    drag: 0.85,
    spread: 0.24,
    intensity: 1.6,
    upward: 0.3,
    swirl: 0.7,
  },
  // golden sparks
  dorado: {
    colors: [0xffd88a, 0xf0d9a4, 0xd6ad62],
    count: 34,
    speedMin: 3.0,
    speedMax: 7.6,
    lifeMin: 0.45,
    lifeMax: 1.0,
    gravity: -5,
    drag: 0.6,
    spread: 0.28,
    intensity: 2.1,
    upward: 0.5,
    swirl: 1.2,
  },
};

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

// Cabernet stage board: layered gradients plus deterministic fine grain so the
// panel behind the playfield reads as warm lacquered cloth instead of flat paint.
function makeStageBoardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext('2d');
  if (g) {
    const base = g.createLinearGradient(0, 0, 0, 512);
    base.addColorStop(0, '#3b1724');
    base.addColorStop(0.5, '#5b283d');
    base.addColorStop(1, '#2a0d18');
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 512);

    const glow = g.createRadialGradient(256, 236, 26, 256, 256, 340);
    glow.addColorStop(0, 'rgba(150,68,90,0.55)');
    glow.addColorStop(0.55, 'rgba(98,40,60,0.24)');
    glow.addColorStop(1, 'rgba(20,7,14,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 96; i++) {
      const y = (i * 71) % 512;
      g.fillStyle = i % 2 === 0 ? 'rgba(255,214,190,0.028)' : 'rgba(10,3,7,0.045)';
      g.fillRect(0, y, 512, 1);
      if (i % 7 === 0) {
        g.fillStyle = 'rgba(255,226,196,0.02)';
        g.fillRect((i * 137) % 512, 0, 1, 512);
      }
    }

    const vignette = g.createRadialGradient(256, 256, 150, 256, 256, 372);
    vignette.addColorStop(0, 'rgba(12,4,9,0)');
    vignette.addColorStop(0.7, 'rgba(12,4,9,0.16)');
    vignette.addColorStop(1, 'rgba(12,4,9,0.62)');
    g.fillStyle = vignette;
    g.fillRect(0, 0, 512, 512);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Rapier (≈2 MB) is imported lazily and initialized once per page load.
let rapierPromise = null;
function loadRapier() {
  if (!rapierPromise) {
    rapierPromise = import('@dimforge/rapier3d-compat').then(async (mod) => {
      const RAPIER = mod.default;
      await RAPIER.init();
      return RAPIER;
    });
  }
  return rapierPromise;
}

export default {
  async create(ctx) {
    // Rapier is heavy (~2 MB): load lazily with the game and init once.
    const RAPIER = await loadRapier();

    const sceneManager = ctx.sceneManager;
    const settings0 = ctx.perf.settings;
    const resources = ctx.resources || null;

    // -----------------------------------------------------------------------
    // Scene, camera, warm winery festival night
    // -----------------------------------------------------------------------
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(FOG_COLOR);
    // Fog starts just past the playfield (distance ~16.6 from the camera) so
    // targets stay crisp while the backdrop band fades back.
    scene.fog = new THREE.Fog(FOG_COLOR, FOG_NEAR, FOG_FAR);

    const camera = new THREE.PerspectiveCamera(
      45,
      Math.max(0.3, (sceneManager?.width || 1080) / Math.max(1, sceneManager?.height || 1920)),
      0.1,
      100,
    );
    camera.position.set(0, 1.2, 16.5);
    camera.lookAt(0, -0.4, 0);

    // Per-session GPU resources are tracked here and released in dispose().
    const owned = [];
    const own = (res) => {
      if (res) owned.push(res);
      return res;
    };

    // -----------------------------------------------------------------------
    // Lights: warm key with one shadowed directional, magenta + gold spots
    // -----------------------------------------------------------------------
    const hemi = new THREE.HemisphereLight(0xffd2a6, 0x24100f, 0.5);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffd6a0, 1.45);
    keyLight.position.set(5, 10, 12);
    keyLight.target.position.set(0, -1, 0);
    const initialShadowSize = settings0.shadowSize || 1024;
    keyLight.shadow.mapSize.set(initialShadowSize, initialShadowSize);
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 42;
    keyLight.shadow.bias = -0.0008;
    keyLight.shadow.normalBias = 0.02;
    keyLight.castShadow = !!settings0.shadows;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0xc9a45c, 0.35);
    rimLight.position.set(-6, 6, -4);
    scene.add(rimLight);

    // Shorter spot reach: the fronts of the targets get the colour, the
    // backdrop stays dim instead of being lit like a second stage.
    const magentaSpot = new THREE.SpotLight(0xa8325a, 76, 26, 0.62, 0.7, 1.7);
    magentaSpot.position.set(-5.5, 7.5, 6.5);
    magentaSpot.target.position.set(1.5, -2, 0);
    scene.add(magentaSpot);
    scene.add(magentaSpot.target);

    const goldSpot = new THREE.SpotLight(0xd6ad62, 62, 24, 0.66, 0.7, 1.7);
    goldSpot.position.set(5.5, 8.5, 6.5);
    goldSpot.target.position.set(-1, 0.5, 0);
    scene.add(goldSpot);
    scene.add(goldSpot.target);

    const warmA = new THREE.PointLight(0xffc98a, 11.5, 12, 2);
    warmA.position.set(-2.9, 5.4, 3.0);
    const warmB = new THREE.PointLight(0xffc98a, 11.5, 12, 2);
    warmB.position.set(2.9, 5.4, 3.0);
    scene.add(warmA);
    scene.add(warmB);

    // Warm low-level wash gives the receded winery architecture enough shape
    // to read without competing with the brighter target plane.
    const backWash = new THREE.PointLight(0xc25a3a, 11, 18, 2);
    backWash.position.set(0, 1.6, BACKDROP_Z_NEAR + 0.4);
    scene.add(backWash);

    // Warm wall washers just in front of the side arches so the hall picks up
    // amber bounce without washing the target plane forward.
    const archWashA = new THREE.PointLight(0xffa45c, 7.2, 8.5, 2);
    archWashA.position.set(-4.1, 1.9, BACKDROP_Z_NEAR - 1.05);
    const archWashB = new THREE.PointLight(0xffa45c, 7.2, 8.5, 2);
    archWashB.position.set(4.1, 1.9, BACKDROP_Z_NEAR - 1.05);
    scene.add(archWashA);
    scene.add(archWashB);

    // -----------------------------------------------------------------------
    // World registration comes first so bounds are known before layout
    // -----------------------------------------------------------------------
    let bounds = null;
    let B = null;
    // Stage meshes are declared here so a world resize fired during
    // `ctx.setWorld(world)` can never hit them in their temporal dead zone.
    let stageBoard = null;
    let stageBars = [];

    const world = {
      scene,
      camera,
      bloom: true,
      bloomStrength: 0.6,
      exposure: 0.9,
      environmentIntensity: 0.3,
      update,
      onResize,
      onQuality,
    };

    ctx.setWorld(world);
    if (!bounds) bounds = ctx.bounds(0);
    B = bounds;

    const floorY = B.bottom - 0.5; // physics floor surface (cork bounces)

    // -----------------------------------------------------------------------
    // Backdrop: a warm winery hall built only from the silhouettes listed in
    // BACKDROP_SHAPES (wall, panel, arch, trellis, bulb), so no bottle, barrel
    // or grape cluster shape ever competes with the targets on the playfield.
    // -----------------------------------------------------------------------
    const backdropShapes = new Set(BACKDROP_SHAPES);
    const addBackdrop = (shape, obj) => {
      if (backdropShapes.has(shape)) scene.add(obj);
      return obj;
    };
    const setInstance = (mesh, index, x, y, z, sx, sy, sz, rz = 0) => {
      _position.set(x, y, z);
      _scale.set(sx, sy, sz);
      if (rz) _rot.setFromAxisAngle(_zAxis, rz);
      else _rot.identity();
      _matrix.compose(_position, _rot, _scale);
      mesh.setMatrixAt(index, _matrix);
    };

    // Warm winery hall palette: oxblood plaster, toasted oak, antique gold.
    const backdropMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x6d3b35,
        map: tex('stone'),
        roughness: 0.95,
        metalness: 0,
      }),
    );
    const backdropPanelMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x7a3c34,
        map: tex('stone'),
        roughness: 0.86,
        metalness: 0.04,
        emissive: 0x1c0808,
        emissiveIntensity: 0.22,
      }),
    );
    const backdropWoodMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x8a5732,
        map: tex('woodDark'),
        roughness: 0.76,
        metalness: 0.06,
      }),
    );
    const backdropTrimMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x9c6c3a,
        roughness: 0.58,
        metalness: 0.28,
        emissive: 0x2a180a,
        emissiveIntensity: 0.24,
      }),
    );
    const archMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x3b1a1d,
        roughness: 0.9,
        metalness: 0.02,
        emissive: 0x261009,
        emissiveIntensity: 0.26,
      }),
    );
    const unitBoxGeo = own(new THREE.BoxGeometry(1, 1, 1));

    // Far hall wall: textured warm plaster with a raised central panel field.
    const wall = new THREE.Mesh(own(new THREE.BoxGeometry(28, 34, 0.4)), backdropMat);
    wall.position.set(0, 0, BACKDROP_Z_FAR);
    addBackdrop('wall', wall);

    const panel = new THREE.Mesh(own(new THREE.BoxGeometry(17.5, 16.5, 0.16)), backdropPanelMat);
    panel.position.set(0, 0.6, BACKDROP_Z_FAR + 0.2);
    addBackdrop('panel', panel);

    const panelTrim = new THREE.InstancedMesh(unitBoxGeo, backdropTrimMat, 5);
    panelTrim.frustumCulled = false;
    setInstance(panelTrim, 0, -8.75, 0.6, BACKDROP_Z_FAR + 0.28, 0.16, 16.5, 0.18);
    setInstance(panelTrim, 1, 8.75, 0.6, BACKDROP_Z_FAR + 0.28, 0.16, 16.5, 0.18);
    setInstance(panelTrim, 2, 0, 8.85, BACKDROP_Z_FAR + 0.28, 17.5, 0.16, 0.18);
    // Brass borders on the floor runner.
    setInstance(panelTrim, 3, -2.24, floorY + 0.02, -0.9, 0.1, 0.024, 12);
    setInstance(panelTrim, 4, 2.24, floorY + 0.02, -0.9, 0.1, 0.024, 12);
    panelTrim.instanceMatrix.needsUpdate = true;
    addBackdrop('panel', panelTrim);

    // Warm oak floor with a cabernet runner.
    const floorTex = own(tex('woodDark').clone());
    floorTex.needsUpdate = true;
    floorTex.repeat.set(7, 4);
    const floorMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x936040,
        map: floorTex,
        roughness: 0.62,
        metalness: 0.08,
      }),
    );
    const floor = new THREE.Mesh(own(new THREE.BoxGeometry(28, 0.4, 15)), floorMat);
    floor.position.set(0, floorY - 0.2, -1.0); // top surface at floorY
    floor.receiveShadow = true;
    scene.add(floor);

    const runnerMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x5c2032,
        map: tex('weave'),
        roughness: 0.94,
        metalness: 0.02,
      }),
    );
    const runner = new THREE.Mesh(own(new THREE.PlaneGeometry(4.4, 12)), runnerMat);
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(0, floorY + 0.012, -0.9);
    addBackdrop('panel', runner);

    // Layered atmospheric haze inside the backdrop depth band.
    const hazeMat = own(
      new THREE.MeshBasicMaterial({
        map: tex('glow'),
        color: 0xc25436,
        transparent: true,
        opacity: 0.15,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    const haze = new THREE.Mesh(own(new THREE.PlaneGeometry(19, 15)), hazeMat);
    haze.position.set(0, 1.6, BACKDROP_Z_NEAR - 0.55);
    haze.renderOrder = -8;
    addBackdrop('wall', haze);

    const floorHazeMat = own(
      new THREE.MeshBasicMaterial({
        map: tex('glow'),
        color: 0xff9b56,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    const floorHaze = new THREE.Mesh(own(new THREE.PlaneGeometry(18, 7.5)), floorHazeMat);
    floorHaze.position.set(0, floorY + 1.25, BACKDROP_Z_NEAR - 0.35);
    floorHaze.renderOrder = -7;
    addBackdrop('wall', floorHaze);

    // Three tall recessed arches with oak piers, antique-gold crowns and a
    // warm alcove glow, all instanced so the richer hall stays layer-cheap.
    const archGroup = new THREE.Group();
    const archR = 1.5;
    const archH = 9.5;
    const archZ = BACKDROP_Z_NEAR - 1.35;
    const archShape = new THREE.Shape();
    archShape.moveTo(-archR, -archH);
    archShape.lineTo(archR, -archH);
    archShape.lineTo(archR, 0);
    archShape.absarc(0, 0, archR, 0, Math.PI, false);
    archShape.lineTo(-archR, -archH);
    const archFaceGeo = own(new THREE.ShapeGeometry(archShape, 22));
    const archFaces = new THREE.InstancedMesh(archFaceGeo, archMat, 3);
    archFaces.frustumCulled = false;
    const archCrownGeo = own(new THREE.TorusGeometry(archR + 0.12, 0.13, 8, 34, Math.PI));
    const archCrowns = new THREE.InstancedMesh(archCrownGeo, backdropTrimMat, 3);
    archCrowns.frustumCulled = false;
    const archInnerCrownGeo = own(new THREE.TorusGeometry(archR - 0.18, 0.045, 8, 26, Math.PI));
    const archInnerCrowns = new THREE.InstancedMesh(archInnerCrownGeo, backdropTrimMat, 3);
    archInnerCrowns.frustumCulled = false;
    const archBlocks = new THREE.InstancedMesh(unitBoxGeo, backdropTrimMat, 12);
    archBlocks.frustumCulled = false;
    const archPiers = new THREE.InstancedMesh(unitBoxGeo, backdropWoodMat, 6);
    archPiers.frustumCulled = false;
    const archGlowMat = own(
      new THREE.MeshBasicMaterial({
        map: tex('glow'),
        color: 0xffa05a,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    const archGlows = new THREE.InstancedMesh(own(new THREE.PlaneGeometry(1, 1)), archGlowMat, 3);
    archGlows.frustumCulled = false;
    archGlows.renderOrder = -5;
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 4.4;
      const y = floorY + archH;
      setInstance(archFaces, i, x, y, archZ, 1, 1, 1);
      setInstance(archCrowns, i, x, y, archZ + 0.03, 1, 1, 1);
      setInstance(archInnerCrowns, i, x, y, archZ + 0.08, 1, 1, 1);
      setInstance(archGlows, i, x, y - archH / 2 + 1.2, archZ + 0.16, 3.6, 7.6, 1);
      const blockBase = i * 4;
      for (let side = 0; side < 2; side++) {
        const sx = x + (side === 0 ? -1 : 1) * (archR + 0.12);
        const pi = i * 2 + side;
        setInstance(archPiers, pi, sx, y - archH / 2, archZ + 0.04, 0.26, archH, 0.24);
        setInstance(archBlocks, blockBase + side * 2, sx, y - archH + 0.13, archZ + 0.08, 0.48, 0.26, 0.34);
        setInstance(archBlocks, blockBase + side * 2 + 1, sx, y + 0.02, archZ + 0.08, 0.46, 0.22, 0.34);
      }
    }
    archFaces.instanceMatrix.needsUpdate = true;
    archCrowns.instanceMatrix.needsUpdate = true;
    archInnerCrowns.instanceMatrix.needsUpdate = true;
    archBlocks.instanceMatrix.needsUpdate = true;
    archPiers.instanceMatrix.needsUpdate = true;
    archGlows.instanceMatrix.needsUpdate = true;
    archGroup.add(archFaces, archCrowns, archInnerCrowns, archBlocks, archPiers, archGlows);
    addBackdrop('arch', archGroup);

    // Oak trellis lattice in front of the arches: two instanced meshes so the
    // quality tiers still thin its detail by hiding the diagonal braces.
    const trellis = new THREE.Group();
    const trellisMain = new THREE.InstancedMesh(unitBoxGeo, backdropWoodMat, 11);
    trellisMain.frustumCulled = false;
    for (let i = 0; i < 7; i++) {
      const x = (i - 3) * 1.75;
      setInstance(trellisMain, i, x, 0.2, 0, 0.16, 14.2, 0.11);
    }
    const rails = [-5.1, -1.7, 1.7, 5.1];
    for (let i = 0; i < rails.length; i++) {
      setInstance(trellisMain, 7 + i, 0, rails[i], 0.02, 12.6, 0.13, 0.11);
    }
    trellisMain.instanceMatrix.needsUpdate = true;
    const trellisDetail = new THREE.InstancedMesh(unitBoxGeo, backdropWoodMat, 4);
    trellisDetail.frustumCulled = false;
    const braces = [
      [-3.4, 0.4, 0.62],
      [3.4, 0.4, -0.62],
      [-1.7, 0.4, -0.62],
      [1.7, 0.4, 0.62],
    ];
    for (let i = 0; i < braces.length; i++) {
      const [x, y, rz] = braces[i];
      setInstance(trellisDetail, i, x, y, -0.01, 0.1, 6.4, 0.1, rz);
    }
    trellisDetail.instanceMatrix.needsUpdate = true;
    trellis.add(trellisMain, trellisDetail);
    trellis.position.set(0, 0, BACKDROP_Z_NEAR - 0.85);
    addBackdrop('trellis', trellis);

    // Two sagging festoon strands of warm bulbs with additive halos, dark
    // socket caps, a sagging cable and a few glints, pushed back into the
    // backdrop band so they frame the hall without blooming over the targets.
    const BULB_COUNT = 26;
    const BULB_GLINT_INDICES = [2, 5, 8, 12, 17, 22];
    const bulbGeo = own(new THREE.SphereGeometry(0.095, 8, 6));
    const bulbMat = own(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: true }));
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, BULB_COUNT);
    bulbs.frustumCulled = false;
    // Shared winery garland palette: cream / gold / amber cores and halos.
    const bulbTints = [0xfff2d2, 0xffd88a, 0xffbe6a, 0xffcf86, 0xffe4b0].map(
      (hex) => new THREE.Color(hex),
    );
    const bulbGlowTints = [0xffc27c, 0xffb45c, 0xffd27a, 0xffa95a].map((hex) => new THREE.Color(hex));
    const socketGeo = own(new THREE.CylinderGeometry(0.075, 0.06, 0.095, 8));
    const socketMat = own(new THREE.MeshBasicMaterial({ color: 0x2a1416 }));
    const bulbSockets = new THREE.InstancedMesh(socketGeo, socketMat, BULB_COUNT);
    bulbSockets.frustumCulled = false;
    const bulbGlowMat = own(
      new THREE.MeshBasicMaterial({
        map: tex('glow'),
        color: 0xffffff,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    const bulbGlows = new THREE.InstancedMesh(own(new THREE.PlaneGeometry(1, 1)), bulbGlowMat, BULB_COUNT);
    bulbGlows.frustumCulled = false;
    bulbGlows.renderOrder = -3;
    const bulbGlintMat = own(
      new THREE.MeshBasicMaterial({
        map: tex('glow'),
        color: 0xfff4d8,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    const bulbGlints = new THREE.InstancedMesh(
      own(new THREE.PlaneGeometry(1, 1)),
      bulbGlintMat,
      BULB_GLINT_INDICES.length,
    );
    bulbGlints.frustumCulled = false;
    bulbGlints.renderOrder = -2;
    const strands = [
      { xa: -5.6, xb: 5.6, y: B.top - 0.35, sag: 1.05, z: BULB_Z, count: 15 },
      { xa: -4.8, xb: 4.8, y: B.top - 2.15, sag: 0.8, z: BULB_Z + 0.12, count: 11 },
    ];
    // One dark cable per strand, both strands in a single LineSegments draw.
    const cablePositions = [];
    const cableSegments = 18;
    for (const strand of strands) {
      for (let i = 0; i < cableSegments; i++) {
        for (const ct of [i / cableSegments, (i + 1) / cableSegments]) {
          cablePositions.push(
            strand.xa + (strand.xb - strand.xa) * ct,
            strand.y - Math.sin(ct * Math.PI) * strand.sag,
            strand.z - 0.008,
          );
        }
      }
    }
    const cableGeo = own(new THREE.BufferGeometry());
    cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(cablePositions, 3));
    const cableMat = own(
      new THREE.LineBasicMaterial({ color: 0x2a1416, transparent: true, opacity: 0.85 }),
    );
    const cables = new THREE.LineSegments(cableGeo, cableMat);
    cables.frustumCulled = false;
    addBackdrop('bulb', cables);
    let bulbIndex = 0;
    let glintIndex = 0;
    for (const strand of strands) {
      for (let i = 0; i < strand.count; i++) {
        const t = strand.count > 1 ? i / (strand.count - 1) : 0;
        const x = strand.xa + (strand.xb - strand.xa) * t;
        const y = strand.y - Math.sin(t * Math.PI) * strand.sag;
        const s = 0.86 + 0.28 * (((i * 3 + bulbIndex) % 5) / 4);
        setInstance(bulbs, bulbIndex, x, y, strand.z, s, s, s);
        bulbs.setColorAt(bulbIndex, bulbTints[(bulbIndex * 5 + 2) % bulbTints.length]);
        setInstance(bulbSockets, bulbIndex, x, y + 0.098 * s, strand.z, s, s, s);
        setInstance(bulbGlows, bulbIndex, x, y, strand.z + 0.03, 0.95, 0.95, 1);
        bulbGlows.setColorAt(bulbIndex, bulbGlowTints[bulbIndex % bulbGlowTints.length]);
        if (glintIndex < BULB_GLINT_INDICES.length && BULB_GLINT_INDICES[glintIndex] === bulbIndex) {
          const gs = 0.22 + 0.06 * (glintIndex % 3);
          setInstance(bulbGlints, glintIndex, x + 0.03, y + 0.035, strand.z + 0.06, gs, gs, 1);
          glintIndex += 1;
        }
        bulbIndex += 1;
      }
    }
    bulbs.instanceMatrix.needsUpdate = true;
    if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
    bulbSockets.instanceMatrix.needsUpdate = true;
    bulbGlows.instanceMatrix.needsUpdate = true;
    if (bulbGlows.instanceColor) bulbGlows.instanceColor.needsUpdate = true;
    bulbGlints.instanceMatrix.needsUpdate = true;
    addBackdrop('bulb', bulbs);
    addBackdrop('bulb', bulbSockets);
    addBackdrop('bulb', bulbGlows);
    addBackdrop('bulb', bulbGlints);

    // Subtle dust, confined to the backdrop band (never in front of the
    // playfield where it would read as floating objects).
    const dustGeo = own(new THREE.BufferGeometry());
    const dustPos = new Float32Array(DUST_COUNT * 3);
    const dustBase = new Float32Array(DUST_COUNT * 3);
    const dustPhase = new Float32Array(DUST_COUNT);
    for (let i = 0; i < DUST_COUNT; i++) {
      const p = i * 3;
      dustBase[p] = rand(-5.2, 5.2);
      dustBase[p + 1] = rand(B.bottom + 1, B.top - 0.5);
      dustBase[p + 2] = rand(BACKDROP_Z_FAR + 0.8, PLAYFIELD_Z - 1.6);
      dustPos[p] = dustBase[p];
      dustPos[p + 1] = dustBase[p + 1];
      dustPos[p + 2] = dustBase[p + 2];
      dustPhase[i] = rand(0, Math.PI * 2);
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = own(
      new THREE.PointsMaterial({
        size: 0.14,
        map: tex('glow'),
        color: 0xffd9a0,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    );
    const dust = new THREE.Points(dustGeo, dustMat);
    dust.frustumCulled = false;
    dust.renderOrder = 5;
    scene.add(dust);

    // -----------------------------------------------------------------------
    // Playfield stage: a dark framed board right behind the target plane.
    // Targets on z = 0 read as mounted on the plane, the board separates them
    // from the fogged backdrop and the gold frame marks the playfield bounds.
    // -----------------------------------------------------------------------
    stageBoard = new THREE.Mesh(
      own(new THREE.PlaneGeometry(1, 1)),
      own(
        new THREE.MeshBasicMaterial({
          map: own(makeStageBoardTexture()),
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      ),
    );
    stageBoard.position.z = STAGE_BOARD_Z;
    stageBoard.renderOrder = -2;
    scene.add(stageBoard);

    const stageFrameMat = own(
      new THREE.MeshStandardMaterial({
        color: 0xc79250,
        roughness: 0.4,
        metalness: 0.42,
        emissive: 0x2a1808,
        emissiveIntensity: 0.25,
      }),
    );
    const stageBarGeo = own(new THREE.BoxGeometry(1, 1, 1));
    stageBars = [];
    for (let i = 0; i < 4; i++) {
      const bar = new THREE.Mesh(stageBarGeo, stageFrameMat);
      bar.position.z = STAGE_FRAME_Z;
      stageBars.push(bar);
      scene.add(bar);
    }

    function layoutStage() {
      if (!bounds || !stageBoard || stageBars.length < 4) return;
      const l = bounds.left - 0.8;
      const r = bounds.right + 0.8;
      const t = bounds.top + 0.8;
      const b = bounds.bottom + 0.6;
      const w = Math.max(1, r - l);
      const h = Math.max(1, t - b);
      const cx = (l + r) / 2;
      const cy = (b + t) / 2;
      const thick = 0.16;
      stageBoard.position.set(cx, cy, STAGE_BOARD_Z);
      stageBoard.scale.set(w, h, 1);
      // top, bottom, left, right frame bars
      stageBars[0].position.set(cx, t, STAGE_FRAME_Z);
      stageBars[0].scale.set(w + thick, thick, thick);
      stageBars[1].position.set(cx, b, STAGE_FRAME_Z);
      stageBars[1].scale.set(w + thick, thick, thick);
      stageBars[2].position.set(l, cy, STAGE_FRAME_Z);
      stageBars[2].scale.set(thick, h + thick, thick);
      stageBars[3].position.set(r, cy, STAGE_FRAME_Z);
      stageBars[3].scale.set(thick, h + thick, thick);
    }
    layoutStage();

    // -----------------------------------------------------------------------
    // Particle system
    // -----------------------------------------------------------------------
    const particles = new ParticleSystem({
      max: 420,
      size: 0.4,
      resources,
      qualityScale: settings0.particles ?? 1,
      texture: null,
    });
    scene.add(particles.points);

    // -----------------------------------------------------------------------
    // Cork launcher: wooden stand + copper tube at bottom centre (no weapon)
    // -----------------------------------------------------------------------
    const originX = 0;
    const originY = B.bottom + 1.1;
    const originZ = 3.2; // cork spawn point follows the contract (plane z=3.2)

    const stand = new THREE.Group();
    scene.add(stand);

    const base = new THREE.Mesh(own(new THREE.BoxGeometry(2.3, 0.5, 1.25)), Materials.woodDark());
    base.position.set(0, B.bottom + 0.98, 1.1);
    base.castShadow = true;
    base.receiveShadow = true;
    stand.add(base);

    const pedestal = new THREE.Mesh(own(new THREE.CylinderGeometry(0.42, 0.62, 0.75, 18)), Materials.wood());
    pedestal.position.set(0, B.bottom + 1.55, 1.1);
    pedestal.castShadow = true;
    stand.add(pedestal);

    const brassRing = new THREE.Mesh(own(new THREE.TorusGeometry(0.5, 0.06, 8, 24)), Materials.gold());
    brassRing.rotation.x = Math.PI / 2;
    brassRing.position.set(0, B.bottom + 1.93, 1.1);
    stand.add(brassRing);

    const launcherPivot = new THREE.Group();
    launcherPivot.position.set(0, B.bottom + 1.95, 1.1);
    stand.add(launcherPivot);

    const tubeInner = new THREE.Group();
    launcherPivot.add(tubeInner);

    const tube = new THREE.Mesh(own(new THREE.CylinderGeometry(0.23, 0.33, 1.15, 16)), Materials.copper());
    tube.position.y = 0.45;
    tube.castShadow = true;
    tubeInner.add(tube);

    const collar = new THREE.Mesh(own(new THREE.TorusGeometry(0.255, 0.055, 8, 22)), Materials.gold());
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.0;
    tubeInner.add(collar);

    const innerBand = new THREE.Mesh(own(new THREE.TorusGeometry(0.315, 0.045, 8, 22)), Materials.woodDark());
    innerBand.rotation.x = Math.PI / 2;
    innerBand.position.y = -0.08;
    tubeInner.add(innerBand);

    const muzzle = createGlowSprite(0xffd88a, 1.8);
    muzzle.position.y = 1.32;
    muzzle.visible = false;
    tubeInner.add(muzzle);

    // Fading aim reticle: ring + centre dot drawn on the target plane
    // (RETICLE_Z === PLAYFIELD_Z) with depth test off, so it never reads as a
    // layer floating in front of or behind the targets.
    const reticleMat = own(
      new THREE.MeshBasicMaterial({
        color: 0xffd88a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    const reticle = new THREE.Group();
    const reticleRing = new THREE.Mesh(own(new THREE.RingGeometry(0.3, 0.4, 28)), reticleMat);
    reticleRing.renderOrder = 6;
    reticle.add(reticleRing);
    const reticleDot = new THREE.Mesh(own(new THREE.CircleGeometry(0.07, 16)), reticleMat);
    reticleDot.renderOrder = 6;
    reticle.add(reticleDot);
    reticle.position.set(0, -100, RETICLE_Z);
    reticle.visible = false;
    scene.add(reticle);
    let reticleSeq = 0;

    function showReticle(x, y, quick) {
      reticleSeq += 1;
      const seq = reticleSeq;
      reticle.position.set(x, y, RETICLE_Z);
      reticle.visible = true;
      gsap.killTweensOf(reticleMat);
      gsap.killTweensOf(reticle.scale);
      if (quick) {
        // Dim hover preview (desktop only).
        reticle.scale.setScalar(0.7);
        reticleMat.opacity = 0.4;
        gsap.to(reticleMat, {
          opacity: 0,
          duration: 0.4,
          delay: 0.35,
          ease: 'power2.in',
          onComplete: () => {
            if (reticleSeq === seq) reticle.visible = false;
          },
        });
        return;
      }
      reticle.scale.setScalar(1.25);
      reticleMat.opacity = 0.95;
      gsap.to(reticleMat, {
        opacity: 0,
        duration: 0.5,
        ease: 'power2.out',
        onComplete: () => {
          if (reticleSeq === seq) reticle.visible = false;
        },
      });
      gsap.to(reticle.scale, { x: 0.62, y: 0.62, z: 0.62, duration: 0.42, ease: 'power2.out' });
    }

    // -----------------------------------------------------------------------
    // Rapier physics: static winery walls/floor + pooled dynamic corks
    // -----------------------------------------------------------------------
    const rWorld = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
    rWorld.timestep = FIXED_STEP;

    const staticBody = rWorld.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    function addStatic(hx, hy, hz, x, y, z) {
      const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation(x, y, z)
        .setRestitution(0.45)
        .setFriction(0.55);
      rWorld.createCollider(desc, staticBody);
    }
    addStatic(12, 0.5, 10, 0, floorY - 0.5, -1.5); // floor surface at floorY
    addStatic(0.5, 14, 10, B.left - 0.5, 0, -1.5); // left wall
    addStatic(0.5, 14, 10, B.right + 0.5, 0, -1.5); // right wall
    addStatic(12, 14, 0.5, 0, 0, -3.7); // back wall face at z = -3.2

    const corks = [];
    for (let i = 0; i < MAX_CORKS; i++) {
      const group = createWineObject('cork');
      group.scale.setScalar(1.2);
      group.visible = false;
      scene.add(group);
      const body = rWorld.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0, floorY - 6 - i * 2, 0)
          .setLinearDamping(0.06)
          .setAngularDamping(0.35)
          .setCcdEnabled(true)
          .setEnabled(false),
      );
      rWorld.createCollider(
        RAPIER.ColliderDesc.ball(CORK_RADIUS)
          .setDensity(1.6)
          .setRestitution(0.45)
          .setFriction(0.5),
        body,
      );
      corks.push({
        group,
        body,
        flying: false,
        age: 0,
        px: 0,
        py: 0,
        pz: 0,
        candTarget: null,
        candMin2: Infinity,
      });
    }

    // -----------------------------------------------------------------------
    // Gameplay state and pooled targets
    // -----------------------------------------------------------------------
    const state = {
      shots: 0,
      hits: 0,
      perfects: 0,
      bestStreak: 0,
      streak: 0,
    };
    let round = createRound();
    let running = false;
    let finished = false;
    let time = 0;
    let spawnTimer = 0.45;
    let fireCooldown = 0;
    let physicsAcc = 0;
    let recoil = 0;
    let muzzleT = 0;
    let pivotTarget = 0;
    let hoverOn = false;
    let activePointer = null;
    let rng = mulberry32(20261117);

    const targetPools = new Map();
    const targets = [];

    // Soft contact shadow behind every target: separates it from the backdrop
    // and reads as a shadow cast onto the playfield board.
    const shadowMat = own(
      new THREE.MeshBasicMaterial({
        map: tex('glow'),
        color: 0x000000,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      }),
    );
    const shadowGeo = own(new THREE.PlaneGeometry(1, 1));

    // Lowest point of each solid model in body space (before hitRadiusScale).
    function bodyBottom(kind) {
      switch (kind) {
        case 'botella':
          return -1.5;
        case 'barrica':
          // Shared barrel model is 2.35 tall and centred on origin, so its
          // base sits half a height below the target centre before scaling.
          return -1.175;
        case 'racimo':
          return -0.55;
        default:
          return -1;
      }
    }

    // Mount prototypes (built once per kind, cloned per pooled rig): flat
    // discs get a readable backing plate + plaque, solids stand on a plinth.
    const mountProtos = new Map();
    function buildMountProto(kind) {
      const mount = targetMount(kind);
      const group = new THREE.Group();
      if (mount.backing === 'backplate') {
        const r = mount.backingRadius;
        const plate = new THREE.Mesh(
          own(new THREE.CylinderGeometry(r, r, 0.1, 30)),
          mount.gold ? Materials.gold() : Materials.woodDark(),
        );
        plate.rotation.x = Math.PI / 2;
        plate.position.z = MOUNT_Z;
        plate.receiveShadow = true;
        group.add(plate);
        const rim = new THREE.Mesh(
          own(new THREE.TorusGeometry(r, 0.06, 8, 30)),
          mount.gold ? Materials.goldGlow() : Materials.gold(),
        );
        rim.position.z = MOUNT_Z + 0.06;
        group.add(rim);
        const plaque = new THREE.Mesh(
          own(new THREE.BoxGeometry(mount.plaqueWidth, 0.26, 0.16)),
          mount.gold ? Materials.goldGlow() : Materials.gold(),
        );
        plaque.position.set(0, -(r + 0.22), MOUNT_Z + 0.02);
        plaque.castShadow = true;
        group.add(plaque);
        if (mount.gold) {
          const halo = createGlowSprite(0xffd88a, 3.8);
          halo.position.set(0, 0, MOUNT_Z - 0.3);
          group.add(halo);
        }
      } else {
        const footY = bodyBottom(kind) * mount.bodyScale;
        const radius = mount.plaqueWidth * 0.42;
        const plinth = new THREE.Mesh(
          own(new THREE.CylinderGeometry(radius * 0.86, radius, 0.26, 22)),
          Materials.woodDark(),
        );
        plinth.position.set(0, footY - 0.13, 0);
        plinth.castShadow = true;
        plinth.receiveShadow = true;
        group.add(plinth);
        const lip = new THREE.Mesh(own(new THREE.TorusGeometry(radius * 0.88, 0.045, 8, 24)), Materials.gold());
        lip.rotation.x = Math.PI / 2;
        lip.position.set(0, footY, 0);
        group.add(lip);
        const plaque = new THREE.Mesh(
          own(new THREE.BoxGeometry(mount.plaqueWidth * 0.62, 0.18, 0.07)),
          Materials.gold(),
        );
        plaque.position.set(0, footY - 0.14, radius * 0.94);
        group.add(plaque);
      }
      return group;
    }

    function getMountProto(kind) {
      let proto = mountProtos.get(kind);
      if (!proto) {
        proto = buildMountProto(kind);
        mountProtos.set(kind, proto);
      }
      return proto;
    }

    function buildTargetModel(kind) {
      let model;
      let scale;
      switch (kind) {
        case 'diana':
          model = createTarget('standard');
          scale = TARGETS.diana.hitRadiusScale;
          break;
        case 'botella':
          model = createBottle(rng() < 0.5 ? 'red' : 'white');
          scale = TARGETS.botella.hitRadiusScale;
          break;
        case 'barrica':
          model = createBarrel();
          scale = TARGETS.barrica.hitRadiusScale;
          break;
        case 'racimo':
          model = createWineObject(rng() < 0.5 ? 'grapes-white' : 'grapes-red');
          scale = TARGETS.racimo.hitRadiusScale;
          break;
        case 'dorado':
          model = createTarget('gold');
          scale = TARGETS.dorado.hitRadiusScale;
          break;
        default:
          model = createTarget('standard');
          scale = TARGETS.diana.hitRadiusScale;
      }
      model.userData.baseScale = scale;
      return model;
    }

    /**
     * A pooled target rig: contact shadow + mount (backplate or plinth) +
     * the model body. The rig sits on the playfield plane at the target
     * centre; only the body tilts, so the mount stays grounded.
     */
    function buildTargetRig(kind) {
      const rig = new THREE.Group();
      const body = buildTargetModel(kind);
      const mountDef = targetMount(kind);
      const mount = getMountProto(kind).clone(true);
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.position.z = SHADOW_Z;
      shadow.scale.set(mountDef.shadowRadius * 2.3, mountDef.shadowRadius * 2.3, 1);
      shadow.renderOrder = 1;
      rig.add(shadow);
      rig.add(mount);
      rig.add(body);
      rig.userData.body = body;
      rig.userData.mount = mount;
      rig.userData.shadow = shadow;
      rig.userData.mountDef = mountDef;
      rig.userData.baseScale = body.userData.baseScale;
      return rig;
    }

    function acquireTargetModel(kind) {
      let pool = targetPools.get(kind);
      if (!pool) {
        pool = [];
        targetPools.set(kind, pool);
      }
      let rig = pool.pop();
      if (!rig) {
        rig = buildTargetRig(kind);
        scene.add(rig);
      }
      rig.visible = true;
      rig.userData.shadow.visible = true;
      return rig;
    }

    function releaseTargetModel(kind, rig) {
      rig.visible = false;
      const body = rig.userData.body;
      body.rotation.set(0, 0, 0);
      body.scale.setScalar(rig.userData.baseScale);
      rig.userData.mount.scale.setScalar(1);
      const shadowRadius = rig.userData.mountDef.shadowRadius * 2.3;
      rig.userData.shadow.scale.set(shadowRadius, shadowRadius, 1);
      let pool = targetPools.get(kind);
      if (!pool) {
        pool = [];
        targetPools.set(kind, pool);
      }
      pool.push(rig);
    }

    function goldAlive() {
      for (let i = 0; i < targets.length; i++) {
        if (targets[i].kind === 'dorado' && !targets[i].dying) return true;
      }
      return false;
    }

    function overlapsTargets(plan) {
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (t.dying) continue;
        const dx = t.model.position.x - plan.x;
        const dy = t.model.position.y - plan.y;
        if (dx * dx + dy * dy < OVERLAP_DIST * OVERLAP_DIST) return true;
      }
      return false;
    }

    function spawnTarget() {
      if (targets.length >= MAX_TARGETS) return false;
      const kind = pickTargetKind(rng, round.elapsed, goldAlive());
      let plan = null;
      for (let attempt = 0; attempt < 12; attempt++) {
        const candidate = createTargetPlan(rng, bounds, kind);
        if (!overlapsTargets(candidate)) {
          plan = candidate;
          break;
        }
      }
      if (!plan) return false;
      const rig = acquireTargetModel(kind);
      const t = {
        kind,
        model: rig,
        plan,
        age: 0,
        life: targetLifetime(kind, rng),
        dying: false,
        dieT: 0,
        baseScale: rig.userData.baseScale,
      };
      sampleTargetPlan(plan, 0, _motion);
      rig.position.set(_motion.x, _motion.y, plan.z);
      rig.userData.body.rotation.set(0, 0, 0);
      rig.userData.body.scale.setScalar(0.0001);
      rig.userData.mount.scale.setScalar(0.0001);
      rig.userData.shadow.visible = false;
      targets.push(t);
      return true;
    }

    function updateTargets(dt, active) {
      for (let i = targets.length - 1; i >= 0; i--) {
        const t = targets[i];
        const rig = t.model;
        const body = rig.userData.body;
        const mount = rig.userData.mount;
        const shadow = rig.userData.shadow;
        if (t.dying) {
          t.dieT += dt;
          const k = Math.min(1, t.dieT / DEATH_TIME);
          const s = (1 - k) * (1 + 0.35 * Math.sin(k * Math.PI));
          const sVis = Math.max(0.0001, s);
          body.scale.setScalar(Math.max(0.0001, t.baseScale * sVis));
          mount.scale.setScalar(sVis);
          body.rotation.z += dt * 9.5;
          body.rotation.x += dt * 4.2;
          rig.position.y += dt * 1.1 * (1 - k);
          shadow.visible = k < 0.5;
          if (k >= 1) {
            releaseTargetModel(t.kind, rig);
            targets.splice(i, 1);
          }
          continue;
        }
        if (!active) continue;
        t.age += dt;
        if (t.age >= t.life) {
          releaseTargetModel(t.kind, rig);
          targets.splice(i, 1);
          continue;
        }
        sampleTargetPlan(t.plan, t.age, _motion);
        rig.position.set(_motion.x, _motion.y, t.plan.z);
        let s = 1;
        if (t.age < APPEAR_TIME) s = easeOutBack(t.age / APPEAR_TIME);
        const outT = (t.life - t.age) / VANISH_TIME;
        if (outT < 1) s = Math.min(s, Math.max(0, outT));
        const sVis = Math.max(0.0001, s);
        body.scale.setScalar(Math.max(0.0001, t.baseScale * sVis));
        mount.scale.setScalar(sVis);
        shadow.visible = s > 0.25;
        const tilt = t.kind === 'dorado' || t.kind === 'diana' ? 0.22 : 0.09;
        body.rotation.z = Math.sin(t.age * 1.2 + t.plan.phase) * tilt;
      }
    }

    // -----------------------------------------------------------------------
    // Scoring, feedback and HUD
    // -----------------------------------------------------------------------
    function syncHud() {
      const mult = streakMultiplier(state.streak);
      ctx.ui.setHud({
        score: ctx.score.current,
        time: round.remaining,
        timeMax: ROUND_SECONDS,
        combo: mult >= 2 ? Math.round(mult * 100) / 100 : 0,
        extra: `Precisión ${accuracy(state.hits, state.shots)}%`,
      });
    }

    function resolveHit(target, result) {
      const kind = target.kind;
      const perfect = result === PERFECT;
      const streakBefore = state.streak;
      const total = hitScore(kind, streakBefore, perfect);

      state.hits += 1;
      if (perfect) state.perfects += 1;
      state.streak = nextStreak(streakBefore, true);
      if (state.streak > state.bestStreak) state.bestStreak = state.streak;
      ctx.score.add(total);

      const fx = HIT_FX[kind] || HIT_FX.diana;
      particles.burst(target.model.position, {
        count: fx.count,
        colors: fx.colors,
        speedMin: fx.speedMin,
        speedMax: fx.speedMax,
        lifeMin: fx.lifeMin,
        lifeMax: fx.lifeMax,
        gravity: fx.gravity,
        drag: fx.drag,
        spread: fx.spread,
        intensity: fx.intensity,
        upward: fx.upward,
        swirl: fx.swirl,
      });

      if (kind === 'dorado') ctx.audio.sfx('gold', { volume: 0.95 });
      else ctx.audio.sfx('impact', { volume: 0.85, rate: 0.94 + rng() * 0.16, jitter: 0.04 });

      if (kind === 'dorado') ctx.ui.banner(`¡DORADO! +${total}`, { kind: 'gold' });
      if (perfect) ctx.ui.banner(`¡TIRO PERFECTO! +${total}`, { kind: 'gold' });

      if (state.streak >= 3 && (state.streak === 3 || state.streak % 5 === 0)) {
        const mult = streakMultiplier(state.streak);
        ctx.ui.banner(`¡RACHA x${Math.round(mult * 100) / 100}!`, { kind: 'combo' });
        ctx.audio.sfx('combo', { volume: 0.85, rate: 1 + state.streak * 0.02 });
      }

      target.dying = true;
      target.dieT = 0;
      syncHud();
    }

    function registerMiss() {
      state.streak = 0;
      syncHud();
    }

    function endRun() {
      if (finished) return;
      finished = true;
      running = false;
      const acc = accuracy(state.hits, state.shots);
      ctx.finishRun({
        score: ctx.score.current,
        duration: Math.min(ROUND_SECONDS, round.elapsed),
        rows: [
          ['Disparos', state.shots],
          ['Impactos', state.hits],
          ['Precisión', `${acc}%`],
          ['Mejor racha', state.bestStreak],
        ],
        stats: {
          shots: state.shots,
          hits: state.hits,
          accuracy: acc,
          perfects: state.perfects,
          bestStreak: state.bestStreak,
        },
      });
    }

    // -----------------------------------------------------------------------
    // Firing and cork lifecycle
    // -----------------------------------------------------------------------
    function aimFromPointer(p) {
      const pt = ctx.pointerToPlane(p, camera, 0);
      _aim.set(pt.x, pt.y, 0);
      return _aim;
    }

    function fireAt(aimX, aimY) {
      if (!running || finished) return;
      if (fireCooldown > 0) return;
      let cork = null;
      for (let i = 0; i < corks.length; i++) {
        if (!corks[i].flying) {
          cork = corks[i];
          break;
        }
      }
      if (!cork) return;

      // Clamp the aim into the launcher's ±65° cone so the tube visual and
      // the physics shot always agree.
      const dx = aimX - originX;
      const dy = aimY - originY;
      const dist = Math.max(Math.hypot(dx, dy), 0.8);
      const angle = clamp(Math.atan2(-dx, dy), -MAX_TILT, MAX_TILT);
      _aim.set(originX - Math.sin(angle) * dist, originY + Math.cos(angle) * dist, 0);

      _origin.set(originX, originY, originZ);
      // The +EULER_LIFT aim keeps the real cork path on the pointer point.
      _lifted.set(_aim.x, _aim.y + EULER_LIFT, 0);
      const vel = ballisticVelocity(_origin, _lifted, FLIGHT_TIME, GRAVITY);

      cork.flying = true;
      cork.age = 0;
      cork.px = originX;
      cork.py = originY;
      cork.pz = originZ;
      cork.candTarget = null;
      cork.candMin2 = Infinity;
      cork.body.setEnabled(true);
      cork.body.setTranslation({ x: originX, y: originY, z: originZ }, true);
      cork.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      cork.body.setLinvel({ x: vel.x, y: vel.y, z: vel.z }, true);
      cork.body.setAngvel({ x: rand(-4, 4), y: rand(-3, 3), z: rand(-7, 7) }, true);
      cork.group.visible = true;
      cork.group.position.copy(_origin);
      cork.group.quaternion.identity();

      fireCooldown = FIRE_COOLDOWN;
      state.shots += 1;

      launcherPivot.rotation.z = angle;
      pivotTarget = angle;
      recoil = 1;
      muzzleT = MUZZLE_TIME;
      muzzle.visible = true;
      muzzle.scale.setScalar(2.3);
      showReticle(_aim.x, _aim.y, false);
      ctx.audio.sfx('cork', { volume: 0.9, rate: 0.94 + rng() * 0.14, jitter: 0.03 });
      syncHud();
    }

    function retireCork(cork, hitSomething) {
      cork.flying = false;
      cork.group.visible = false;
      cork.body.setEnabled(false);
      cork.candTarget = null;
      cork.candMin2 = Infinity;
      if (!hitSomething && running && !finished) registerMiss();
    }

    /** Classify the closest XY approach recorded inside a target's z window. */
    function classifyHit(kind, min2) {
      const r = hitRadius(kind);
      if (!(min2 <= r * r)) return MISS;
      // hitTest applies the 0.75 z window, the hit radius and the perfect core.
      return hitTest(kind, Math.sqrt(min2), 0, 0);
    }

    /**
     * Advance a flying cork's hit evaluation. The brief's impact rule is
     * `(dx² + dy²) <= hitRadius² && |cork.z - target.z| <= 0.75`; it is
     * evaluated along the cork's sub-sampled path, and the shot resolves at
     * the closest approach inside the z window so a centred tap counts as a
     * perfect shot instead of registering on the window's first frame.
     * Returns true when the cork scored.
     */
    function trackCorkHits(cork, tr) {
      let bestTarget = null;
      let bestMin2 = Infinity;
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (t.dying) continue;
        const pos = t.model.position;
        let frameMin2 = Infinity;
        for (let s = 0; s <= HIT_SAMPLES; s++) {
          const f = s / HIT_SAMPLES;
          const sx = cork.px + (tr.x - cork.px) * f;
          const sy = cork.py + (tr.y - cork.py) * f;
          const sz = cork.pz + (tr.z - cork.pz) * f;
          if (Math.abs(sz - pos.z) > HIT_Z_WINDOW) continue;
          const dx = sx - pos.x;
          const dy = sy - pos.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < frameMin2) frameMin2 = d2;
        }
        if (frameMin2 < bestMin2) {
          bestMin2 = frameMin2;
          bestTarget = t;
        }
      }

      const pending = cork.candTarget;
      if (pending) {
        const sameTarget = pending === bestTarget;
        if (sameTarget && bestMin2 <= cork.candMin2) {
          cork.candMin2 = bestMin2; // still closing in
          return false;
        }
        // Either the cork left the window or it passed its closest approach.
        const min2 = cork.candMin2;
        cork.candTarget = null;
        cork.candMin2 = Infinity;
        if (!pending.dying) {
          const res = classifyHit(pending.kind, min2);
          if (res !== MISS) {
            resolveHit(pending, res);
            return true;
          }
        }
        if (sameTarget) return false; // same target, moving away: no re-arm
      }

      if (bestTarget) {
        cork.candTarget = bestTarget;
        cork.candMin2 = bestMin2;
      }
      return false;
    }

    // -----------------------------------------------------------------------
    // Input (aim & fire on touch; hover previews for desktop)
    // -----------------------------------------------------------------------
    function aimPreviewAt(px, py) {
      const x = clamp(px, B.left + 0.3, B.right - 0.3);
      const y = clamp(py, B.bottom + 0.7, B.top - 0.5);
      const dx = x - originX;
      const dy = y - originY;
      pivotTarget = clamp(Math.atan2(-dx, dy), -MAX_TILT, MAX_TILT);
      hoverOn = true;
      showReticle(x, y, true);
    }

    function onDown(p) {
      if (!running || finished) return;
      if (activePointer !== null && activePointer !== p.id) return;
      activePointer = p.id;
      hoverOn = false;
      const aim = aimFromPointer(p);
      fireAt(aim.x, aim.y);
    }

    function onMove(p) {
      if (!running || finished) return;
      if (activePointer !== null && activePointer !== p.id) return;
      const aim = aimFromPointer(p);
      aimPreviewAt(aim.x, aim.y);
    }

    function onUp(p) {
      if (activePointer === p.id) activePointer = null;
    }

    function onCancel(p) {
      if (activePointer === p.id) activePointer = null;
    }

    function onHover(p) {
      if (!running || finished) return;
      const aim = aimFromPointer(p);
      aimPreviewAt(aim.x, aim.y);
    }

    function onBack() {
      /* Escape/Backspace are handled by the main UI (exit confirmation). */
    }

    // -----------------------------------------------------------------------
    // Frame update
    // -----------------------------------------------------------------------
    function update(dt) {
      const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
      time += step;

      // Ambient winery festival motion: always alive (intro, play, results).
      magentaSpot.intensity = 74 + 8 * Math.sin(time * 0.9);
      goldSpot.intensity = 60 + 6 * Math.sin(time * 1.1 + 1.2);
      warmA.intensity = 11 + 1.5 * Math.sin(time * 2.3);
      warmB.intensity = 11 + 1.5 * Math.sin(time * 2.7 + 1.5);
      keyLight.intensity = 1.42 + 0.06 * Math.sin(time * 0.7 + 0.5);
      backWash.intensity = 11 + 1.6 * Math.sin(time * 0.6 + 0.9);
      archWashA.intensity = 7.2 + 0.8 * Math.sin(time * 1.05 + 0.4);
      archWashB.intensity = 7.2 + 0.8 * Math.sin(time * 1.15 + 2.1);
      bulbGlowMat.opacity = 0.3 + 0.05 * Math.sin(time * 1.35);
      bulbGlintMat.opacity = 0.68 + 0.22 * Math.sin(time * 2.1 + 0.7);
      hazeMat.opacity = 0.15 + 0.022 * Math.sin(time * 0.45 + 0.3);

      for (let i = 0; i < DUST_COUNT; i++) {
        const p = i * 3;
        const ph = dustPhase[i];
        dustPos[p] = dustBase[p] + Math.sin(time * 0.35 + ph) * 0.5;
        dustPos[p + 1] = dustBase[p + 1] + Math.sin(time * 0.22 + ph * 1.7) * 0.7;
      }
      dustGeo.attributes.position.needsUpdate = true;

      particles.update(step);

      // Launcher recoil + muzzle flash.
      recoil = damp(recoil, 0, 13, step);
      tubeInner.position.y = -recoil * 0.3;
      if (muzzleT > 0) {
        muzzleT = Math.max(0, muzzleT - step);
        const k = muzzleT / MUZZLE_TIME;
        muzzle.visible = k > 0;
        muzzle.scale.setScalar(0.7 + 1.8 * k);
      } else if (muzzle.visible) {
        muzzle.visible = false;
      }
      fireCooldown = Math.max(0, fireCooldown - step);
      if (hoverOn && running && !finished) {
        launcherPivot.rotation.z = damp(launcherPivot.rotation.z, pivotTarget, 12, step);
      }

      if (running && !finished) {
        tickRound(round, step);
        spawnTimer -= step;
        if (spawnTimer <= 0) {
          if (targets.length < MAX_TARGETS) {
            const spawned = spawnTarget();
            spawnTimer = spawned ? spawnInterval(round.elapsed) * (0.96 + rng() * 0.08) : 0.2;
          } else {
            spawnTimer = 0.22;
          }
        }
      }
      updateTargets(step, running && !finished);

      // Rapier stepped with a fixed timestep, max 3 substeps per frame.
      physicsAcc += step;
      let substeps = 0;
      while (physicsAcc >= FIXED_STEP && substeps < 3) {
        rWorld.step();
        physicsAcc -= FIXED_STEP;
        substeps += 1;
      }
      if (substeps >= 3) physicsAcc = Math.min(physicsAcc, FIXED_STEP);

      for (let i = 0; i < corks.length; i++) {
        const c = corks[i];
        if (!c.flying) continue;
        const tr = c.body.translation();
        const rot = c.body.rotation();
        c.group.position.set(tr.x, tr.y, tr.z);
        c.group.quaternion.set(rot.x, rot.y, rot.z, rot.w);
        c.age += step;

        if (running && !finished && trackCorkHits(c, tr)) {
          retireCork(c, true);
          continue;
        }

        const lv = c.body.linvel();
        const speed2 = lv.x * lv.x + lv.y * lv.y + lv.z * lv.z;
        const settled = speed2 < 0.49 && tr.y <= floorY + 0.62;
        if (c.age >= CORK_LIFE || tr.y < floorY - 2.5 || settled) {
          // Flush a pending approach before the cork is recycled.
          if (running && !finished && c.candTarget && !c.candTarget.dying) {
            const res = classifyHit(c.candTarget.kind, c.candMin2);
            if (res !== MISS) {
              resolveHit(c.candTarget, res);
              retireCork(c, true);
              continue;
            }
          }
          retireCork(c, false);
          continue;
        }
        c.px = tr.x;
        c.py = tr.y;
        c.pz = tr.z;
      }

      if (running && !finished && round.ended) endRun();
    }

    function onResize() {
      bounds = ctx.bounds(0);
      layoutStage();
    }

    function onQuality(level, settings) {
      keyLight.castShadow = !!settings.shadows;
      const size = settings.shadowSize || 1024;
      if (keyLight.shadow.mapSize.x !== size) {
        keyLight.shadow.mapSize.set(size, size);
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose();
          keyLight.shadow.map = null;
        }
      }
      particles.qualityScale = settings.particles ?? 1;
      dust.visible = level < 3;
      // Lower tiers thin out the backdrop trellis: it stays a dim wall.
      for (let i = 0; i < trellis.children.length; i++) {
        trellis.children[i].visible = level < 2 || i % 2 === 0;
      }
    }

    // -----------------------------------------------------------------------
    // Lifecycle
    // -----------------------------------------------------------------------
    function start() {
      round = createRound();
      state.shots = 0;
      state.hits = 0;
      state.perfects = 0;
      state.bestStreak = 0;
      state.streak = 0;
      finished = false;
      running = true;
      rng = mulberry32((Math.random() * 0xffffffff) >>> 0);
      spawnTimer = 0.45;
      fireCooldown = 0;
      physicsAcc = 0;
      recoil = 0;
      muzzleT = 0;
      muzzle.visible = false;
      hoverOn = false;
      activePointer = null;
      reticleSeq += 1;
      reticle.visible = false;
      reticleMat.opacity = 0;
      gsap.killTweensOf(reticleMat);
      gsap.killTweensOf(reticle.scale);
      for (let i = targets.length - 1; i >= 0; i--) {
        releaseTargetModel(targets[i].kind, targets[i].model);
      }
      targets.length = 0;
      for (let i = 0; i < corks.length; i++) {
        const c = corks[i];
        c.flying = false;
        c.age = 0;
        c.candTarget = null;
        c.candMin2 = Infinity;
        c.group.visible = false;
        c.body.setEnabled(false);
      }
      particles.clear();
      if (!bounds) bounds = ctx.bounds(0);
      syncHud();
    }

    function onRunEnd() {
      running = false;
      finished = true;
      activePointer = null;
      hoverOn = false;
      muzzle.visible = false;
    }

    function resume() {
      /* Confirmation dialog closed without leaving: nothing to undo. */
    }

    function dispose() {
      running = false;
      finished = true;
      gsap.killTweensOf(reticleMat);
      gsap.killTweensOf(reticle.scale);
      muzzle.visible = false;
      targets.length = 0;
      targetPools.clear();
      for (let i = 0; i < corks.length; i++) {
        corks[i].flying = false;
        corks[i].group.visible = false;
      }
      corks.length = 0;
      try {
        rWorld.free();
      } catch {
        /* world already freed */
      }
      particles.dispose();
      scene.clear();
      for (let i = 0; i < owned.length; i++) {
        try {
          owned[i].dispose?.();
        } catch {
          /* resource already released */
        }
      }
      owned.length = 0;
      // Shared model-cache geometries/materials/textures are never disposed.
    }

    // Apply the current quality tier now that every subsystem exists.
    onQuality(ctx.perf.level, settings0);

    return {
      world,
      start,
      onRunEnd,
      onDown,
      onMove,
      onUp,
      onCancel,
      onHover,
      onBack,
      resume,
      dispose,
    };
  },
};
