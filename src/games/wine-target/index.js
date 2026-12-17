import * as THREE from 'three';
import { gsap } from 'gsap';
import {
  Materials,
  createBarrel,
  createBottle,
  createCrate,
  createGlowSprite,
  createTarget,
  createWineObject,
  tex,
} from '../../objects/models.js';
import { PALETTE } from '../../objects/textures.js';
import { ParticleSystem } from '../../effects/ParticleSystem.js';
import { ballisticVelocity, clamp, damp, mulberry32, rand } from '../../core/utils.js';
import {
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
const SHELF_Y = [-3.9, -0.7, 2.5];
const SHELF_X = [-3.65, -1.25, 1.25, 3.65];
const HIT_SAMPLES = 6;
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
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);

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
    scene.background = new THREE.Color(PALETTE.negro);
    scene.fog = new THREE.Fog(0x1a0a12, 22, 46);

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
    const hemi = new THREE.HemisphereLight(0xffd9b0, 0x240a18, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffd6a0, 1.55);
    keyLight.position.set(5, 10, 12);
    keyLight.target.position.set(0, -1, 0);
    keyLight.shadow.mapSize.set(1024, 1024);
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

    const rimLight = new THREE.DirectionalLight(0xc9a45c, 0.85);
    rimLight.position.set(-6, 6, -4);
    scene.add(rimLight);

    const magentaSpot = new THREE.SpotLight(0xa8325a, 160, 42, 0.78, 0.65, 1.6);
    magentaSpot.position.set(-5.5, 7.5, 6);
    magentaSpot.target.position.set(1.5, -2, 0);
    scene.add(magentaSpot);
    scene.add(magentaSpot.target);

    const goldSpot = new THREE.SpotLight(0xd6ad62, 150, 42, 0.82, 0.6, 1.6);
    goldSpot.position.set(5.5, 8.5, 6);
    goldSpot.target.position.set(-1, 0.5, 0);
    scene.add(goldSpot);
    scene.add(goldSpot.target);

    const warmA = new THREE.PointLight(0xffc98a, 24, 16, 2);
    warmA.position.set(-2.9, 5.4, 0.5);
    const warmB = new THREE.PointLight(0xffc98a, 24, 16, 2);
    warmB.position.set(2.9, 5.4, 0.5);
    scene.add(warmA);
    scene.add(warmB);

    // -----------------------------------------------------------------------
    // World registration comes first so bounds are known before layout
    // -----------------------------------------------------------------------
    let bounds = null;
    let B = null;

    const world = {
      scene,
      camera,
      bloom: true,
      bloomStrength: 1.0,
      environmentIntensity: 0.55,
      update,
      onResize,
      onQuality,
    };

    ctx.setWorld(world);
    if (!bounds) bounds = ctx.bounds(0);
    B = bounds;

    const floorY = B.bottom - 0.5; // physics floor surface (cork bounces)

    // -----------------------------------------------------------------------
    // Decor: winery back wall, marble panel, shelves with bottles, barrels,
    // crates, hanging warm string lights and floating dust
    // -----------------------------------------------------------------------
    const wall = new THREE.Mesh(own(new THREE.BoxGeometry(22, 26, 0.4)), Materials.woodDark());
    wall.position.set(0, 0, -5.7); // front face at z = -5.5
    wall.receiveShadow = true;
    scene.add(wall);

    const marblePanel = new THREE.Mesh(own(new THREE.BoxGeometry(13, 11, 0.18)), Materials.marble());
    marblePanel.position.set(0, 0.5, -5.46);
    marblePanel.receiveShadow = true;
    scene.add(marblePanel);

    const dado = new THREE.Mesh(own(new THREE.BoxGeometry(22, 3.2, 0.22)), Materials.marble());
    dado.position.set(0, B.bottom + 1.5, -5.44);
    scene.add(dado);

    const floor = new THREE.Mesh(own(new THREE.BoxGeometry(22, 0.4, 13)), Materials.wood());
    floor.position.set(0, floorY - 0.2, -1.0); // top surface at floorY
    floor.receiveShadow = true;
    scene.add(floor);

    // Dark foreground sill under the launcher where the floor ends.
    const sill = new THREE.Mesh(own(new THREE.BoxGeometry(22, 9, 0.3)), Materials.bordo());
    sill.position.set(0, B.bottom + 0.18 - 4.5, -0.5);
    scene.add(sill);

    // Shelves with rows of bottles (fictional Vino a Rodríguez labels).
    const shelfBottles = [];
    const shelfBoardGeo = own(new THREE.BoxGeometry(11.6, 0.16, 0.95));
    for (let s = 0; s < SHELF_Y.length; s++) {
      const board = new THREE.Mesh(shelfBoardGeo, Materials.woodLight());
      board.position.set(0, SHELF_Y[s], -4.75);
      board.receiveShadow = true;
      scene.add(board);
      for (let i = 0; i < SHELF_X.length; i++) {
        const bottle = createBottle((i + s) % 2 === 0 ? 'tinto' : 'blanco');
        bottle.scale.setScalar(0.5);
        bottle.position.set(SHELF_X[i], SHELF_Y[s] + 0.83, -4.75);
        bottle.rotation.y = -0.25 + ((i * 37 + s * 53) % 100) * 0.005;
        scene.add(bottle);
        shelfBottles.push(bottle);
      }
    }

    // Barrels and crates as decor in the bottom corners.
    const cornerDecor = [
      { make: () => createBarrel(), scale: 0.95, x: B.left + 1.18, z: -1.55, half: 0.8 },
      { make: () => createCrate(), scale: 0.8, x: B.left + 2.45, z: -2.55, half: 0.55 },
      { make: () => createBarrel(), scale: 0.9, x: B.right - 1.15, z: -1.85, half: 0.8 },
      { make: () => createCrate(), scale: 0.85, x: B.right - 2.4, z: -2.75, half: 0.55 },
    ];
    for (const d of cornerDecor) {
      const g = d.make();
      g.scale.setScalar(d.scale);
      g.position.set(d.x, floorY + d.half * d.scale, d.z);
      g.rotation.y = (d.x < 0 ? 1 : -1) * 0.35;
      scene.add(g);
    }

    // Warm string lights (guirnaldas) along the top.
    const BULB_COUNT = 14;
    const bulbMat = own(new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false }));
    const bulbs = new THREE.InstancedMesh(own(new THREE.SphereGeometry(0.085, 8, 6)), bulbMat, BULB_COUNT);
    bulbs.frustumCulled = false;
    for (let i = 0; i < BULB_COUNT; i++) {
      const t = i / (BULB_COUNT - 1);
      const x = -4.7 + t * 9.4;
      const y = B.top - 0.55 - Math.sin(t * Math.PI) * 0.85;
      _position.set(x, y, -2.4);
      _scale.set(1, 1, 1);
      _matrix.compose(_position, _quat, _scale);
      bulbs.setMatrixAt(i, _matrix);
    }
    bulbs.instanceMatrix.needsUpdate = true;
    scene.add(bulbs);

    // Floating dust motes.
    const dustGeo = own(new THREE.BufferGeometry());
    const dustPos = new Float32Array(DUST_COUNT * 3);
    const dustBase = new Float32Array(DUST_COUNT * 3);
    const dustPhase = new Float32Array(DUST_COUNT);
    for (let i = 0; i < DUST_COUNT; i++) {
      const p = i * 3;
      dustBase[p] = rand(-5.2, 5.2);
      dustBase[p + 1] = rand(B.bottom + 1, B.top - 0.5);
      dustBase[p + 2] = rand(-4.5, 1.5);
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
        opacity: 0.42,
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

    // Fading aim reticle under the pointer target.
    const reticleMat = own(
      new THREE.MeshBasicMaterial({
        color: 0xf2d28e,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    const reticle = new THREE.Mesh(own(new THREE.RingGeometry(0.34, 0.45, 28)), reticleMat);
    reticle.position.set(0, -100, 0.4);
    reticle.renderOrder = 6;
    reticle.visible = false;
    scene.add(reticle);
    let reticleSeq = 0;

    function showReticle(x, y, quick) {
      reticleSeq += 1;
      const seq = reticleSeq;
      reticle.position.set(x, y, 0.4);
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

    function acquireTargetModel(kind) {
      let pool = targetPools.get(kind);
      if (!pool) {
        pool = [];
        targetPools.set(kind, pool);
      }
      let model = pool.pop();
      if (!model) {
        model = buildTargetModel(kind);
        scene.add(model);
      }
      model.visible = true;
      return model;
    }

    function releaseTargetModel(kind, model) {
      model.visible = false;
      model.rotation.set(0, 0, 0);
      let pool = targetPools.get(kind);
      if (!pool) {
        pool = [];
        targetPools.set(kind, pool);
      }
      pool.push(model);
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
      const model = acquireTargetModel(kind);
      const t = {
        kind,
        model,
        plan,
        age: 0,
        life: targetLifetime(kind, rng),
        dying: false,
        dieT: 0,
        baseScale: model.userData.baseScale,
      };
      sampleTargetPlan(plan, 0, _motion);
      model.position.set(_motion.x, _motion.y, plan.z);
      model.rotation.set(0, 0, 0);
      model.scale.setScalar(0.0001);
      targets.push(t);
      return true;
    }

    function updateTargets(dt, active) {
      for (let i = targets.length - 1; i >= 0; i--) {
        const t = targets[i];
        const model = t.model;
        if (t.dying) {
          t.dieT += dt;
          const k = Math.min(1, t.dieT / DEATH_TIME);
          const s = t.baseScale * (1 - k) * (1 + 0.35 * Math.sin(k * Math.PI));
          model.scale.setScalar(Math.max(0.0001, s));
          model.rotation.z += dt * 9.5;
          model.rotation.x += dt * 4.2;
          model.position.y += dt * 1.1 * (1 - k);
          if (k >= 1) {
            releaseTargetModel(t.kind, model);
            targets.splice(i, 1);
          }
          continue;
        }
        if (!active) continue;
        t.age += dt;
        if (t.age >= t.life) {
          releaseTargetModel(t.kind, model);
          targets.splice(i, 1);
          continue;
        }
        sampleTargetPlan(t.plan, t.age, _motion);
        model.position.set(_motion.x, _motion.y, t.plan.z);
        let s = 1;
        if (t.age < APPEAR_TIME) s = easeOutBack(t.age / APPEAR_TIME);
        const outT = (t.life - t.age) / VANISH_TIME;
        if (outT < 1) s = Math.min(s, Math.max(0, outT));
        model.scale.setScalar(Math.max(0.0001, t.baseScale * s));
        const tilt = t.kind === 'dorado' || t.kind === 'diana' ? 0.22 : 0.09;
        model.rotation.z = Math.sin(t.age * 1.2 + t.plan.phase) * tilt;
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
      magentaSpot.intensity = 158 + 22 * Math.sin(time * 0.9);
      goldSpot.intensity = 146 + 18 * Math.sin(time * 1.1 + 1.2);
      warmA.intensity = 23 + 6 * Math.sin(time * 2.3);
      warmB.intensity = 23 + 6 * Math.sin(time * 2.7 + 1.5);
      keyLight.intensity = 1.5 + 0.08 * Math.sin(time * 0.7 + 0.5);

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
      // Trim shelf draw calls on the lower quality tiers.
      for (let i = 0; i < shelfBottles.length; i++) {
        shelfBottles[i].visible = level < 2 || i % 2 === 0;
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
