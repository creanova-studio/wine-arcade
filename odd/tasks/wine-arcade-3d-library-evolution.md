# Wine Arcade 3D library evolution

Feature: evolve `src/objects/` procedural model library toward a reusable, commercial-quality Stylized Realism kit with shared PBR resources, reusable animations, GLB support, LOD, and controlled resource lifecycle. Branch: `feature/wine-arcade`; test runner: `npm test` and `npm run build`; visual proof: `node scripts/snap.mjs` plus the new gallery script.

## Specs

S1 — "Mejorar geometrías, proporciones y siluetas. Incorporar detalles tridimensionales reales. Agregar variaciones naturales para evitar modelos repetitivos. Mejorar materiales PBR, reflejos, rugosidad y texturas. Incorporar normal maps y ambient occlusion cuando aporten valor."

S2 — "Mejorar especialmente: Racimos de uvas tintas, blancas, Malbec y Torrentés. Botellas de vino y sus etiquetas. Copas con líquido. Barriles de roble. Corchos y sacacorchos. Hojas, viñedos y vegetación. Cajas, maquinaria y elementos vitivinícolas."

S3 — "Incorporar animaciones reutilizables: Objetos flotantes y rotaciones naturales. Rebotes y movimientos al recibir impactos. Uvas que se desprenden. Botellas que se abren. Corchos que salen disparados. Líquidos que se vierten. Partículas y efectos de recolección."

S4 — "Mantener las funciones create existentes y su compatibilidad. Incorporar soporte para modelos GLB externos. Permitir combinar modelos importados con modelos procedurales. Mantener geometrías, materiales y texturas compartidas. Evitar duplicación de recursos GPU. Incorporar LOD para dispositivos móviles. Implementar carga y descarga controlada de recursos."

S5 — "Optimizar especialmente para navegadores y celulares: Reducir Draw Calls. Reutilizar geometrías. Controlar sombras y transparencias. Evitar materiales innecesariamente costosos. No sacrificar rendimiento por detalles imperceptibles."

S6 — "Establecer una dirección artística uniforme: Stylized Realism, con estética premium, colores cálidos, materiales cuidados y detalles inspirados en el universo vitivinícola de Vino a Rodríguez."

S7 — "Primero analizar todo el código y sus dependencias. No eliminar funciones ni cambiar contratos existentes. No generar implementaciones ficticias o incompletas. No romper los minijuegos que utilizan estos modelos. Implementar mejoras progresivamente. Verificar cada modelo visualmente. Corregir errores de geometría, materiales, normales y animaciones. Mantener compatibilidad con Three.js."

## Tasks

T1 — Procedural PBR textures: color polish + tangent-space normal maps + AO maps; S1,S6; route: bounded writer on `src/objects/textures.js`; commit: `feat(models): add procedural normal and AO maps` (`a603e84`); **Status: done.**
T2 — Model geometry and materials part A: shared materials, caches/detail levels, grape clusters (red/white/Malbec/Torrentés/gold/special/rotten), fruit, leaves and vegetation; S1,S2,S4,S5,S6; route: bounded writer on `src/objects/models.js` after T1; commit: `a4e5878` (`feat(models): enrich model geometry, materials and LOD`, shared with T3–T4) plus follow-up visual fixes `40dd7c5`; **Status: done (verification in L5).**
T3 — Model geometry and materials part B: bottles + labels, glass with liquid, barrel, cork/cork-gold/corkscrew, and tagged bottle opening parts; S1,S2,S5,S6; route: bounded writer on `src/objects/models.js` after T2; commit: `a4e5878` (shared with T2/T4) plus follow-up visual fixes `40dd7c5`; **Status: done (verification in L5).**
T4 — Model geometry and materials part C: barrels, crates, basket, cart, lantern, vine post, target, food boards and remaining props plus `createWineObjectLOD`; S1,S2,S4,S5,S6; route: bounded writer on `src/objects/models.js` after T3; commit: `a4e5878` (shared with T2/T3) plus follow-up visual fixes `40dd7c5`; **Status: done (verification in L5).**
T5 — Reusable animation kit; S3,S4,S5; route: bounded writer on new `src/objects/animations.js` + tests; commit: `feat(models): add reusable model animation kit` (`b3675db`); **Status: done.**
T6 — GLB/model library architecture: registry, hybrid procedural+GLB, shared-resource instancing, refcounted load/unload, LOD helpers, quality-to-detail mapping; S4,S5; route: bounded writer on new `src/objects/modelLibrary.js` + tests; commit: `feat(models): add GLB model library and lifecycle` (`3867ddd`); **Status: done.**
T7 — Integration checks, visual gallery verification, docs, and final `npm test` / `npm run build` / snapshots; S1-S7; route: parent; commits: `40dd7c5` (visual fixes), `fb6527f` (quality-tier wiring), `23e52a7` (QA tooling and gallery), `docs(models): document 3D library contracts and visual QA` (docs); **Status: done (verification in L5–L6).**

## Contracts

All contracts below are additive. Every existing export, factory signature, return shape, `userData.kind` value, dimension/radius/height used by scenes, and shared-cache behavior must stay intact. New source files must be plain ESM importing Three.js 0.187 compatible APIs (`three`, `three/addons/...`). Technical artifacts (code, comments, tests, docs, commit messages) are written in English; existing Spanish brand copy and texture error messages stay unchanged.

### T1 — `src/objects/textures.js`

- Keep `BRAND`, `PALETTE` (same keys), `speckle`, `textTexture`, `TEXTURE_DEFS` (same names), `buildTexture` behavior and the exact Spanish error text.
- Add exported `buildNormalMap(name)` and `buildAoMap(name)`. Supported names for both: `wood`, `woodLight`, `woodDark`, `barrel`, `cork`, `crate`, `weave`, `stone`, `marble`, `leaf`, `fruit`, `vineyard`. Unknown names throw `Textura procedural desconocida: ${name}` (same wording as `buildTexture`).
- Each returns a cached `THREE.Texture` (same instance per name; module-level cache). Normal maps are tangent-space RGBA generated deterministically from a seeded height canvas (no random Math.random), linear data (do not assign `SRGBColorSpace`), `wrapS = wrapT = THREE.RepeatWrapping`, `anisotropy = 4`, `needsUpdate = true`. AO maps are linear grayscale derived from crevice/cavity height values (cavities darker, raised areas near white).
- Detail character per name: wood/woodLight/woodDark directional grain fibers + knots; barrel vertical staves + grain bands; cork cellular pores; crate plank seams + grain; weave crosshatch strands; stone pitted granite; marble soft veins; leaf midrib + side vein relief; fruit fine skin cell bumps; vineyard row/soil relief.
- Also raise the visual quality of existing color canvas generators (grain, knots, pores, veining, plank seams, weave strands, stitched label foil/paper detail) without renaming labels, changing brand copy, or making any texture larger than its current canvas size. Menu texture sizes stay as-is.

### T2-T4 — `src/objects/models.js`

- Detail state: export `getModelDetail()` and `setModelDetail(level)`. Valid levels are `'high'`, `'medium'`, `'low'`; default `'high'`; invalid input throws. Geometry cache keys must include the active detail whenever geometry differs; `'high'` keeps existing cache keys where practical.
- Texture helpers: models uses `buildNormalMap`/`buildAoMap` through locally cached `normalTex(name)`/`aoTex(name)` helpers. Materials that get relief: wood, woodLight, woodDark, barrelWood, cork, crate, weave, stone, marble, leaf, leafDry, fruit, and berry/fruit skin where it adds value. Set correct `aoMap` for Three r187 (verify the uv channel behavior in `node_modules/three` source; do not add a second uv set to shared geometry unless unavoidable). `low` detail materials omit normal and AO maps; `medium` keeps normal maps only; material cache keys include detail so tiers never share a mismatched material object.
- Keep all `Materials.*` names and signatures. `createGlowSprite(color, size)` must return a `Sprite` with its own `SpriteMaterial` sharing the cached `tex('glow')` texture (so opacity tweens in scenes cannot leak between sprites); keep exported `glowMaterial(color)` returning a fresh `SpriteMaterial` with the same look.
- Shared-resource rule: every mesh geometry and material comes from the caches except deliberate separate glow materials and any documented per-instance material whose contract requires it. No per-instance geometry creation outside cached/merged builders. Draw-call budget per model (count of `Mesh`/`Sprite` objects added by the factory): grape cluster ≤ 4 (instanced berries 1 + stem 1 + leaf 1, optional extra leaf merged), bottle ≤ 4, glass ≤ 3, barrel ≤ 4, cork ≤ 2, cork-gold ≤ 3, corkscrew ≤ 3, cheese ≤ 3, chocolate ≤ 2, fiambre ≤ 4, tabla ≤ 3, aroma ≤ 2, leaf ≤ 1, stone ≤ 2, rotten ≤ 3, crate ≤ 3, label ≤ 1, target ≤ 3, basket ≤ 3, vinePost ≤ 3, lantern ≤ 4, wineCart ≤ 4. Merged detail must go into existing per-material merged geometries or instanced meshes.
- Natural variation: deterministic seeded variation per kind/index, never `Math.random`. `createGrapeCluster(kind, options)` honors `{ leaf = true, count = CLUSTER_BERRY_COUNT, seed, variation }`; supported kinds `red`, `white`, `malbec`, `torrontes`, `gold`, `special`, `rotten`. Give each kind a distinct silhouette/berry size/density and color treatment: tinta (deep violet), blanca (pale green-gold), Malbec (dense, smaller dark blue-violet berries with bloom), Torrentés (looser, larger amber-green berries), gold (emissive gold), special (magenta), rotten (collapsed, dull). Keep `CLUSTER_BERRY_COUNT = 16`, `mesh.userData.emitter` values (gold 0.9, special 0.35, else 0), `userData.kind = grapes-<kind>`, `createSliceable` radii (grapes 0.58, fruit `FRUIT_PROFILES[kind].radius * 0.86..0.92`), and fruit profile data (colors/flesh/offset/radius used by scenes).
- Cluster geometry: use tilted per-berry orientation, taper from shoulders to tip, actual rachis (curved main stem) + pedicels into the merged stem mesh, tendril, and a leaf with visible midrib/vein relief or fold. Halves must align with the new layout and keep `{ group, halves:[right,left], radius }`.
- Bottle: keep centered height ≈2.97 and max body radius ≈0.40 with existing label band placement/rotation presenting the readable front panel, same kinds/tone mapping and label-name selection. Add real punt cavity, shoulder transition, neck lip rings, capsule top/foil skirt. Tag `group.userData.parts = { capsule, capsuleBaseY, neckTopY }` and `group.userData.neck = { x: 0, y: neckTopY, z: 0 }` for `animations.js` bottle opening. Keep `userData.kind = bottle-<tone>`.
- Glass: keep overall height ≈2.5 centered as today, `userData.kind = glass-<tone>`, `'empty'` has no liquid. Liquid must fit inside the bowl (no clipping through glass), with a distinct wine body and brighter meniscus surface. Keep glass material transparent with `depthWrite: false` and existing renderOrder behavior; keep draw calls ≤ 3.
- Barrel: keep ≈1.6 tall and ≈0.77 max radius, `{ withTop = false }`, `userData.kind = barrel`, wood + iron hoops + tap/bung detail; `withTop` adds a real lid with chime inset, open version shows interior rim/dark interior. Wood gets stave-aware relief via normal/AO.
- Cork/corkGold/corkscrew: chamfered porous natural cork shape, keep `cork-gold` halo/band/scale contract; corkscrew keeps wooden handle + metal helix worm + collar and `userData.kind = corkscrew`.
- Leaves/vegetation: improve `createLeaf(kind)` (green/dry) silhouette and cupping/vein relief, keep `userData.kind` (`leaf`/`dry-leaf`); vine post keeps `userData.kind = vinePost` with richer wood + foliage variation.
- Remaining props: refine crate slats/nails/stencil, basket weave/rim, wine cart wheels/spokes, lantern frame/glass, cheese/chocolate/fiambre/tabla/aroma/wine labels/target discs, keeping their `userData` contracts (`createBasket` keeps `userData.halfWidth = 1.0`, `userData.height = 0.95`; `createTarget` keeps `userData.kind` and `userData.discs`; `createWineObject` switch keeps every kind in `WINE_OBJECT_KINDS`).
- Factories accept optional options objects backwards compatibly; `createWineObject(kind, options)` forwards options and never throws for unknown kinds (falls back to `createGrapeCluster('red')`).
- LOD: export `createWineObjectLOD(kind, { distances = [0, 16, 36] } = {})` returning a `THREE.LOD` whose levels are built at forced `high`, `medium`, `low` detail (without changing global detail), with `addLevel(object, distance)` ascending and shared cached geometries/materials across levels. Validate `distances` (3 ascending non-negative numbers; throw otherwise).
- Do not edit scene/game modules, texture names/contracts beyond T1, or tests unrelated to models.

### T5 — `src/objects/animations.js`

Pure ESM module, no DOM/canvas, no gsap, no import of `models.js`/`textures.js`/`ParticleSystem.js` (accept shared geometry/material/particle system via arguments). Deterministic with `mulberry32` from `../core/utils.js`. Every handle supports manual `update(dt)` and optional `reset()`/`dispose()`; completed handles return `true` from `update`.

Exports:
- `idleSample(elapsed, options = {})` → `{ bobY, rotX, rotY, rotZ, scale }` from sinusoidal motion; options `{ bobAmplitude = 0.06, bobSpeed = 0.9, rotAmplitude = 0.08, rotSpeed = 0.7, breath = 0.012, phase = 0 }`.
- `createIdleMotion(object, options = {})` → handle `{ update(dt), apply(elapsed), reset(), dispose(), elapsed }`; captures base transform, never accumulates drift, `update` returns `false` while active.
- `impactSample(k, { strength = 0.35 } = {})` pure normalized 0..1 damped bounce/squash value, zero at k=0 and k=1.
- `createBounceTween(object, options = {})` → handle `{ update(dt) → done, active, cancel(), reset() }` options `{ strength = 0.35, duration = 0.45, direction = [0, 1, 0], squash = 0.12, onComplete }`; displacement/squash from captured base; restores base exactly on complete/cancel/reset; recomputing with `update` at duration ends.
- `createScheduler()` → `{ add(handle), update(dt), clear(), size }`; removes handles whose `update(dt)` returns truthy; `clear` calls `dispose`/`reset` when present.
- `createDetachedGrapes(options = {})` → `{ group, update(dt) → done, reset(), dispose(), active }`; options `{ geometry, material, origin = [0, 0, 0], count = 5, seed = 1, spread = 0.35, upBias = 1.4, gravity = 9.8, lifetime = 0.9, size = 0.16, targetY = -1.2, onComplete }`. Creates `count` berry meshes sharing `geometry`/`material` (if omitted, builds own sphere+standard material flagged owned and disposed only by `dispose()`), deterministic outward/up velocities, gravity, rotation, removal/restore semantics; `dispose` removes group from parent and disposes only owned resources.
- `createBottleOpening(options = {})` → `{ update(dt) → done, reset(), cancel(), dispose(), cork, active }`; options `{ bottle, cork, origin, velocity = [0, 4.8, 0.6], spin = [3, 4, 2], gravity = 9.8, capsuleLift = 0.9, capsuleDuration = 0.28, lifetime = 1.4, onPop }`. Uses `bottle.userData.parts.capsule`/`capsuleBaseY`/`neckTopY` and `bottle.userData.neck`; hides capsule after lift, launches `cork` from neck with ballistic arc + spin, calls `onPop` once when capsule releases, ends after lifetime, `reset` restores capsule visibility/transform and cork transform.
- `createLiquidPour(options = {})` → `{ group, start(), stop(), update(dt) → done, reset(), dispose(), state, pouring }`; options `{ color = 0x7a1830, radius = 0.035, height = 0.9, duration = 0.9, droplets = 3, flowSpeed = 2.2, material, geometry, seed = 1 }`. Pour stream grows/stretches with subtle wobble over duration, droplets detach and fall; `stop()` lets stream tail finish then `update` returns true; `start()` idempotent; provides state `'idle' | 'pouring' | 'stopping' | 'done'`; owns and disposes its resources only when it created them.
- `burstPreset(kind)` → burst option object for `particles.burst` with presets `grape-red`, `grape-white`, `grape-gold`, `grape-special`, `bottle`, `cork`, `collect` (unknown falls back to `collect`).
- `emitCollectBurst(particles, origin, options = {})` → merges `burstPreset(options.kind || 'collect')` with overrides `{ count, colors, speedMin, speedMax, lifeMin, lifeMax, gravity, drag, spread, intensity }`, calls `particles.burst(origin, merged)` once and returns the merged object (returns `null` without calling when `particles` has no `burst`).
- Tests `src/objects/animations.test.mjs` use `node:test` + `three`, no DOM/canvas, and assert public behavior for every rule above.

### T6 — `src/objects/modelLibrary.js`

Pure ESM module; default GLTFLoader is imported lazily only when a real load runs so Node tests can inject a fake loader. Does not import `models.js`/`textures.js`; procedural factories come from callers.

Exports:
- `DETAIL_BY_QUALITY = { high: 'high', medium: 'high', low: 'medium', minimal: 'low' }` and `detailForQuality(level)` returning the mapped detail or `'high'` for unknown.
- `createModelLibrary({ loader = null, resources = null, autoUnload = false } = {})` returning an object with:
  - `register(name, definition)` and `registerGLB(name, definition)`; definitions `{ type: 'glb', url, scale = 1, anchor = 'center' | 'bottom', rotation = [0, 0, 0], castShadow = true, receiveShadow = false, materials = null }` or `{ type: 'procedural', create(options) → Object3D }`. Reject invalid/duplicate names with `Error`; `names()` and `has(name)`.
  - `load(name)` → Promise resolving the normalized shared root asset; concurrent calls share one loader invocation per name; GLB normalization applies scale/anchor/rotation, sets castShadow/receiveShadow flags, remembers every owned geometry/material/texture for later disposal, and optional `materials` recipe callback receives each material for art-direction tuning without replacing shared instances per clone.
  - `create(name, options = {})` → returns a `THREE.Group` immediately; procedural definitions create immediately; GLB definitions fill the group asynchronously via `load` (cloning with `clone(true)` so geometry/materials are shared, not duplicated) and expose the promise on `group.userData.ready`; `userData.modelSource = 'glb' | 'procedural'`; on failure calls `options.onError` and leaves/falls back without unhandled rejection.
  - `createHybrid({ procedural, glb, options = {} })` → creates the procedural `Group` immediately (a function or prebuilt Object3D) and, when `glb` is registered, swaps in the loaded GLB clone once ready while preserving the outer group identity, `userData.kind`, and any copied fields; calls `options.onLoaded`/`options.onFallback`; keeps procedural fallback on failure/missing registration; releases its GLB reference when `disposeInstance` is called.
  - `acquire(name)`, `release(name)`, `unload(name)`, `dispose()`, `stats()` (`{ registered, loaded, pending, refs }`) for controlled loading/unloading: `acquire` increments the asset reference count after load, `release` decrements and unloads when `autoUnload` is true and refs reach zero, `unload` disposes every owned geometry/material/texture exactly once and removes the cached asset, `dispose` unloads all and clears the registry. `disposeInstance(object)` releases the instance's tracked source reference without disposing shared geometry/materials.
  - Injection: `loader` may be a function `(url) => Promise<gltf>` or an object with `loadAsync(url)` (or `load(url, onLoad, onError)`); detect and support these forms. Default loader factory does `new GLTFLoader().loadAsync(url)` via dynamic import.
- `createModelLOD(levels, { hysteresis = 0.08 } = {})` → `THREE.LOD` from `[{ object, distance = 0 }]`, levels sorted ascending by distance, validated (non-empty, finite non-negative distances, object present), adds levels via `addLevel(object, distance, hysteresis)`.
- Tests `src/objects/modelLibrary.test.mjs` use `node:test` with a fake loader (GLTF-like `{ scene }` built from Three primitives) and assert: registration validation, load deduplication, normalized anchor/scale/shadow flags, instance sharing of geometry/material instances across clones, hybrid fallback + swap + kind preservation, refcount/unload/dispose exact-once disposal, `detailForQuality`, and LOD ordering/validation.

### T7 — Verification and docs

- Run `npm test` and `npm run build`; run `node scripts/snap.mjs --only all`; add and run a visual gallery script that renders every procedural model kind at the same lighting/background and captures one PNG per model into `artifacts/models/` for visual inspection (document its command in `README.md`).
- Update `docs/ARCHITECTURE.md`, `README.md`, `PROJECT_STATE.md`, `IMPLEMENTATION_LOG.md` with the new modules, contracts, commands and observed evidence. Keep final claims limited to observed checks.

## Log

L1 (verbatim user request, 2026-12-17): "**OBJETIVO: EVOLUCIONAR LA BIBLIOTECA 3D DE VINO A RODRÍGUEZ**

Analizá y mejorá integralmente la biblioteca de modelos 3D procedural existente desarrollada con Three.js.

No reemplaces la arquitectura actual ni elimines funcionalidades. Evolucioná los modelos existentes hacia una calidad visual de videojuego comercial.

**1. CALIDAD VISUAL**
- Mejorar geometrías, proporciones y siluetas.
- Incorporar detalles tridimensionales reales.
- Agregar variaciones naturales para evitar modelos repetitivos.
- Mejorar materiales PBR, reflejos, rugosidad y texturas.
- Incorporar normal maps y ambient occlusion cuando aporten valor.

**2. MODELOS**
Mejorar especialmente:
- Racimos de uvas tintas, blancas, Malbec y Torrontés.
- Botellas de vino y sus etiquetas.
- Copas con líquido.
- Barriles de roble.
- Corchos y sacacorchos.
- Hojas, viñedos y vegetación.
- Cajas, maquinaria y elementos vitivinícolas.

**3. ANIMACIONES**
Incorporar animaciones reutilizables:
- Objetos flotantes y rotaciones naturales.
- Rebotes y movimientos al recibir impactos.
- Uvas que se desprenden.
- Botellas que se abren.
- Corchos que salen disparados.
- Líquidos que se vierten.
- Partículas y efectos de recolección.

**4. ARQUITECTURA**
- Mantener las funciones create existentes y su compatibilidad.
- Incorporar soporte para modelos GLB externos.
- Permitir combinar modelos importados con modelos procedurales.
- Mantener geometrías, materiales y texturas compartidas.
- Evitar duplicación de recursos GPU.
- Incorporar LOD para dispositivos móviles.
- Implementar carga y descarga controlada de recursos.

**5. RENDIMIENTO**
Optimizar especialmente para navegadores y celulares:
- Reducir Draw Calls.
- Reutilizar geometrías.
- Controlar sombras y transparencias.
- Evitar materiales innecesariamente costosos.
- No sacrificar rendimiento por detalles imperceptibles.

**6. IDENTIDAD VISUAL**
Establecer una dirección artística uniforme: Stylized Realism, con estética premium, colores cálidos, materiales cuidados y detalles inspirados en el universo vitivinícola de Vino a Rodríguez.

**REGLAS IMPORTANTES**
- Primero analizar todo el código y sus dependencias.
- No eliminar funciones ni cambiar contratos existentes.
- No generar implementaciones ficticias o incompletas.
- No romper los minijuegos que utilizan estos modelos.
- Implementar mejoras progresivamente.
- Verificar cada modelo visualmente.
- Corregir errores de geometría, materiales, normales y animaciones.
- Mantener compatibilidad con Three.js.

El resultado debe ser una biblioteca 3D reutilizable, escalable y visualmente profesional, lista para utilizarse en todos los minijuegos de Vino a Rodríguez."

L2 (exploration map, read-only explorer `mxsdrltk-1-u3nu`): `src/objects/models.js` exports `tex`, `Materials`, `CLUSTER_BERRY_COUNT`, factories `createGrapeCluster`, `createSliceable`, `createBottle`, `createGlass`, `createCorkGold`, `createCheese`, `createChocolate`, `createFiambre`, `createTabla`, `createAroma`, `createBarrel`, `createCork`, `createCorkscrew`, `createLeaf`, `createStone`, `createRottenFruit`, `createCrate`, `createLabel`, `createTarget`, `createBasket`, `createGlowSprite`, `createVinePost`, `createLantern`, `createWineCart`, `createWineObject`, `glowMaterial`, `WINE_OBJECT_KINDS`, `WINE_OBJECT_LABELS`; all geometry/material singletons live in module caches, only merge-source parts are disposed. `src/objects/textures.js` exports `BRAND`, `PALETTE`, `speckle`, `textTexture`, `TEXTURE_DEFS`, `buildTexture`; no test imports models/textures/ParticleSystem/scenes; tests import logic modules only. Scene consumers mutate shared `glowMaterial` opacity (MenuScene, grape-harvest), tag `userData.baseScale` (wine-target), re-center bounding boxes and auto-fit scale (sommelier, wine-quiz), and read `userData.emitter`/`radius`/`halves`/`discs`/`halfWidth`/`height`. No GLB/GLTF loader and no `THREE.LOD` exist yet; PerformanceManager tiers are `high|medium|low|minimal`. `scripts/snap.mjs [--only menu,<game>]` and `scripts/smoke.mjs` drive built `dist` in headless Chrome.

L3 (status reconcile, 2026-12-17): Git history shows T1 (`a603e84`), T5 (`b3675db`, `src/objects/animations.js` + tests) and T6 (`3867ddd`, `src/objects/modelLibrary.js` + tests) committed; task statuses corrected to done. T2–T4 are partially implemented in the working tree (`src/objects/models.js`, ~857 changed lines: detail API, normal/AO relief helpers, cluster profiles, rachis/pedicel stems, leaf/fruit geometry) but still lack the remaining contract pieces (`createWineObjectLOD`, `createWineObject(kind, options)` forwarding, bottle `userData.parts`/`neck`, glass liquid, barrel lid/interior, cork/corkscrew, remaining props); uncommitted and unverified.

L4 (verbatim user instruction, 2026-12-17): "hace todo pero terminalo deriva a agentes". Scope: complete the remaining 3D library work (T2–T4 in `src/objects/models.js`, then T7 gallery/verification/docs) and the pending visual-round T8 QA, delegating execution to subagents; parent keeps handoff, commits and final verification.

L5 (verified T2–T4, 2026-12-18): `src/objects/models.js` is complete on top of T1: `getModelDetail`/`setModelDetail` (`high`/`medium`/`low`, default `high`, invalid input throws), detail-scoped geometry/material cache keys, `normalTex`/`aoTex` + `relief` (normal+AO at `high`, normal only at `medium`, color-map bump at `low`), per-varietal `CLUSTER_PROFILES` (`red`, `white`, `malbec`, `torrontes`, `gold`, `special`, `rotten`), bottle `group.userData.parts = { capsule, capsuleBaseY, neckTopY }` and `group.userData.neck = { x: 0, y: neckTopY, z: 0 }` for `createBottleOpening`, `createWineObject(kind, options)` option forwarding with fallback for unknown kinds, and `createWineObjectLOD(kind, { distances = [0, 16, 36] })` building forced `high`/`medium`/`low` levels while restoring the previous global detail and validating three ascending non-negative distances. `WINE_OBJECT_KINDS` gained the additive `cork-gold` entry (17 kinds; `WINE_OBJECT_LABELS['cork-gold'] = 'Corcho dorado'` and `createWineObject` routes it to `createCorkGold`) and `createGlowSprite` now returns a `Sprite` with its own `SpriteMaterial` sharing the cached `glow` texture. T2–T4 are committed in `a4e5878` (`feat(models): enrich model geometry, materials and LOD`); follow-up visual fixes are uncommitted in the working tree at time of writing: bottle label arc/capsule, glass materials, grape leaf, cork/cork-gold, label seal; aroma, queso, chocolate, fiambre, barrel and tabla. Runtime wiring: `src/core/GameManager.js` (`_syncModelDetail`) applies `setModelDetail(detailForQuality(qualityTierForLevel(this.perf.level)))` at boot and from `this.perf.onApply`; `qualityTierForLevel` is exported by `src/core/PerformanceManager.js`; `src/core/modelDetail.test.mjs` (3 tests) covers the mapping `high→high`, `medium→high`, `low→medium`, `minimal→low`. Limitation: pre-built scene objects keep their construction-time detail. Evidence from this session's commands: `npm test` → 188/188 pass (new `src/objects/models.test.mjs` 15, `animations.test.mjs` 11, `modelLibrary.test.mjs` 19, `src/core/modelDetail.test.mjs` 3); `npm run build` → Vite 8.4.4, 63 modules, ~385–542 ms, main JS ~933 kB (gzip ~256 kB), CSS 64.85 kB, Rapier 4,334.91 kB, only the pre-existing >3000 kB chunk warning; `node scripts/models-gallery.mjs` → 17/17 kinds captured into `artifacts/models/<kind>.png` with 0 page errors; `node scripts/snap.mjs --only all` → 15 captures, all five `game-*.png` are real playing states with `errorCount: 0` and the five games report `state: playing`; `npm run smoke` → 81/81 checks OK, 0 errors (fix was QA-harness only: capture-only keep-alive during slow SwiftShader screenshots, idle timer and single-play rule untouched).

L6 (verified T7 docs, 2026-12-18): Documentation for the 3D library round written with only observed evidence: `README.md` (gallery command `node scripts/models-gallery.mjs` with optional `--only <kind,kind,...>` rendering every kind in `WINE_OBJECT_KINDS` to gitignored `artifacts/models/<kind>.png`, `src/objects/animations.js` kit, `src/objects/modelLibrary.js` GLB/procedural registry, hybrid instances, refcounted load/unload, LOD helpers and `detailForQuality`, `models.js` detail tiers `getModelDetail`/`setModelDetail`/`createWineObjectLOD`, QA tooling `scripts/snap.mjs` flags `--viewport`, `--out`, `--name`, `--format`, `--only hero`, `scripts/perf-qa.mjs` and `scripts/smoke.mjs`), `docs/ARCHITECTURE.md` (3D library architecture section with shared detail-aware caches, normal/AO relief tiers, cluster profiles, bottle part/neck tags, `createModelLibrary` refcount lifecycle, `createWineObjectLOD` and runtime wiring plus the pre-built-object limitation), `PROJECT_STATE.md` (refreshed verified state and module rows; stale pending lines removed) and `IMPLEMENTATION_LOG.md` (dated round entry). T2–T4 and T7 statuses updated; pending commit hashes are recorded in git log. Note: follow-up visual fixes in `src/objects/models.js` and the QA harness/tests remain uncommitted at time of writing (`git status --short` shows modified `src/objects/models.js`, `src/objects/textures.js`, `scripts/snap.mjs`, `scripts/smoke.mjs`, `src/core/GameManager.js`, `src/core/PerformanceManager.js`, `src/objects/models.test.mjs`, plus untracked `scripts/models-gallery.mjs`, `scripts/models-gallery/`, `scripts/perf-qa.mjs`, `src/core/modelDetail.test.mjs`). S1–S7 are covered by the documented round as verified in L5; performance caveats for forced low/minimal tiers under SwiftShader remain recorded in `artifacts/perf/comparison.md`.

L7 (verified T7 final, 2026-12-18): Work-unit commits recorded: `40dd7c5` (model visual fixes, textures and visual contract tests), `fb6527f` (GameManager/PerformanceManager quality-tier to model-detail wiring + `src/core/modelDetail.test.mjs`), `23e52a7` (model gallery, snap/smoke capture flake fixes, perf-qa harness). Final parent verification before docs commit: `npm test` 188/188 pass, 0 fail; `git diff --check` clean. Docs commit `docs(models): document 3D library contracts and visual QA`.
