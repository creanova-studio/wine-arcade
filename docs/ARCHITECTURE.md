# WINE ARCADE — Architecture & Worker Contract

This file is the runtime contract every game module follows. Read it fully before writing code.

## 1. Product frame

- Totem: 42" portrait, **1080×1920 (9:16)**, touch only. Everything must stay readable and tappable at that size: interactive targets ≥ 96 design px, text ≥ 26 px, no tiny controls, no forms, no scrolling required during play.
- Gameplay is rendered by **Three.js** (scenes, cameras, lights, PBR materials, geometries, animations, raycasting, rendering). HTML/CSS is only allowed for HUD/menus/buttons/text (use `ctx.ui` and the DOM overlay helpers already provided).
- Palette: bordo `#4A1027`, vino `#781F3A`, borgoña `#260D1A`, dorado `#D6AD62`, crema `#F6EBD5`, verde viñedo `#547A46`, negro `#100A10`.
- No external assets, no emojis as 3D stand-ins, no placeholders, no `TODO`/`FIXME`, no fake buttons. Every visible control must do something real.
- A game run is self-contained and restartable: **dispose everything** you created when `dispose()` is called (DOM nodes, timers via `ctx.after`/`ctx.onCleanup`, GPU resources via `ctx.resources`). Games are re-created from scratch for every replay, so also keep creation fast (< 300 ms).

## 2. Runtime files (already implemented by the parent)

| File | Responsibility |
| --- | --- |
| `src/core/GameManager.js` | Owns loop, state machine (`menu → tutorial → countdown → playing → results`), idle/attract timer, run commit, UI orchestration |
| `src/core/SceneManager.js` | WebGLRenderer, PMREM environment, post-processing (bloom), active world |
| `src/core/InputManager.js` | Pointer Events → normalised pointers, swipe segments, raycast, `toPlane`, fullscreen/kiosk guards |
| `src/core/PerformanceManager.js` | Adaptive quality levels 0..3 (`high, medium, low, minimal`) |
| `src/core/AudioManager.js` | Music + SFX with Web Audio, unlock on first gesture |
| `src/core/ScoreManager.js` / `StorageManager.js` | Live score, personal best, per-game leaderboards/rank (`getGameLeaderboard`, `getGameRank`) plus accumulated total, history, prefs (IndexedDB + LocalStorage) |
| `src/objects/models.js` + `textures.js` | Procedural PBR models & canvas textures (shared cache), model detail tiers, `createWineObjectLOD`; normal/AO map builders in `textures.js` |
| `src/objects/animations.js` | Reusable, deterministic animation kit (idle, bounce, detached grapes, bottle opening, liquid pour, burst presets) — pure ESM, no DOM/GSAP |
| `src/objects/modelLibrary.js` | GLB + procedural registry, hybrid instances, refcounted load/unload, LOD helpers, `detailForQuality` |
| `src/effects/ParticleSystem.js`, `SliceTrail.js`, `PostFX.js` | Pooled particles, glowing swipe ribbon, bloom composer |
| `src/ui/UIManager.js` | HUD, tutorial, countdown, results, confirms, per-game records panel, banners, flash |
| `src/games/index.js` | Game metadata (including the additive `shortTitle`) + lazy module loader (`import.meta.glob('./*/index.js')`) |

Attack plan for each game module: `src/games/<id>/index.js` (default export below) + optional helper files in the same folder (e.g. `logic.js` with pure, testable functions that do not import Three or touch the DOM).

## 3. Game module contract

```js
// src/games/<id>/index.js
export default {
  hud: { timer: 'countdown', lives: 3, combo: true, extra: null, accent: '#C4405A' },
  // timer: 'countdown' (from timeMax to 0) | 'countup' | 'none'
  // lives: initial number of lives (0 hides the lives row)
  // combo: show the xN combo badge when setHud({combo: n>=2}) is called
  // extra: initial text of the right-side indicator (null hides it)

  tutorial: {
    title: '...',                 // short, Spanish (rioplatense), no abbreviations
    lines: ['...', '...'],        // max 3 short lines
    demo: 'swipe',                // 'swipe' | 'drag' | 'aim' | 'memory' | 'quiz'
    accent: '#C4405A',
    button: 'JUGAR',              // optional
    autoSeconds: 6,               // optional auto-start
  },

  async create(ctx) {
    // Build THREE.Scene, camera, lights, models. May be async (lazy imports, Rapier init, JSON fetch).
    // Register the world once:
    ctx.setWorld({
      scene, camera,
      bloom: true,                 // optional: false disables bloom for this world
      bloomStrength: 1,            // optional multiplier (default 1)
      environmentIntensity: 0.45,  // optional (default 0.45)
      update(dt, elapsed) { /* gameplay simulation; dt is already scaled by timeScale */ },
      onResize(w, h, info) {},     // optional: SceneManager already updated camera.aspect; re-layout your UI/objects here
      onQuality(level, settings) {}, // optional: level 0=high,1=medium,2=low,3=minimal; settings.particles is a 0.3..1 scale
    });
    // Return the game instance:
    return {
      start() {},                  // called after tutorial + countdown: begin the run, set Hud values, start timers
      onRunEnd(payload) {},        // optional: called when the run finishes (stop spawning, keep idle anims for the results backdrop)
      onDown(p, info) {},          // optional input handlers (see §4)
      onMove(p, segment) {},
      onUp(p, info) {},            // info = { wasTap: boolean, duration: ms }
      onCancel(p) {},
      onHover(p) {},               // mouse only (desktop preview)
      onBack(e) {},                // optional: Escape/Backspace
      resume() {},                 // optional: called when a confirm dialog closes without leaving
      dispose() {},                // REQUIRED: free GPU + DOM resources, remove all listeners. Never calls ctx.setWorld.
    };
  },
};
```

### Lifecycle

1. `GameManager.startGame(id)` disposes the menu, calls `await module.create(ctx)`. `create` registers the world via `ctx.setWorld(world)` and returns the game instance. (`ctx.sceneManager.world` is then the registered world.)
2. `ctx.ui.showTutorial(module.tutorial)` and `ctx.ui.showCountdown()` run while the world renders its idle intro (do NOT update game logic before `start()`).
3. `game.start()` is called, then `ctx.input.setTarget(game)`. HUD is already visible (created from `module.hud`).
4. Gameplay runs through `world.update(dt, elapsed)`. **Use `dt` only (never `Date.now()`/`performance.now()` for game timers)** so `timeScale` automation works. `dt` is clamped to ≤ 0.05 s.
5. The game calls `ctx.finishRun({ score, duration, rows, stats })` **once** when the run ends (timer reaches 0, lives reach 0, all pairs found, …). `duration` in seconds. `rows` is an optional array of `[label, value]` pairs shown on the results screen. Do not show your own results screen, do not commit scores yourself, do not call `toMenu`.
   - `ctx.score.add(points)` updates the live score; `ctx.score.current` reads it. `ctx.finishRun` may omit `score` (uses `ctx.score.current`) but passing it explicitly is recommended.
6. After `finishRun`, `world.update` keeps running behind the results overlay: freeze gameplay, keep gentle idle motion and particles. A new instance is created for "VOLVER A JUGAR".
7. `dispose()` is called when leaving (menu, replay, or idle). Free `ctx.resources`, clear your DOM, kill GSAP tweens you created (`gsap.killTweensOf(...)`), remove external listeners. Timers registered with `ctx.after`/`ctx.every` are cleared automatically.

### Time and difficulty

- Games are 60 s unless specified (Sommelier: count-up until solved; Quiz: 75 s).
- Respect `ctx.timeScale` automatically via `dt`. Never schedule gameplay-critical events with `setTimeout` (use `ctx.after`, which is *not* timeScaled — only use it for UI/cosmetic delays; gameplay timers must be driven from `update(dt)`).

## 4. Input

`InputManager` listens to Pointer Events on the canvas and forwards them to the object passed to `ctx.input.setTarget(game)` (GameManager sets it to the game at `start()` and clears it at `finishRun`).

Pointer object `p`:

```js
{ id: number, x: number, y: number,        // CSS pixels relative to canvas
  nx: number, ny: number,                  // NDC [-1..1]
  pointerType: 'touch' | 'mouse' | 'pen',
  t: ms timestamp, startX, startY, startT, moved: boolean, prevX, prevY, active: boolean }
```

- `onDown(p, info)` — `info = { pointerId, count }` (`count` = active touches, multi-touch aware; keep one pointer per role, e.g. first pointer only).
- `onMove(p, segment)` — `segment = { x0, y0, x1, y1 }` in CSS px (previous → current position of THAT pointer). Called for every active pointer; use `p.id` to filter.
- `onUp(p, info)` — `info = { wasTap, duration }` (`wasTap` is true when the finger moved < 10 px and lifted < 900 ms).
- `onHover(p)` — mouse only, no button pressed.
- `onBack(e)` — Escape/Backspace.

World coordinates: `const point = ctx.pointerToPlane(p, camera, 0)` returns a **new** `THREE.Vector3` on the plane `z = 0` under pointer `p` (uses the shared input scratch vector — copy it if you keep it).
Raycast: `const hits = ctx.input.raycast(camera, objects, p, true)` (Three Raycaster; hits sorted by distance).
Visible playfield: `const b = ctx.bounds(0)` → `{ left, right, bottom, top, width, height, cx, cy }` computed from the active world camera at plane z = 0. Recompute on `onResize` (or each use) if you move the camera. Recommended camera for 2D-on-3D play: `new THREE.PerspectiveCamera(45, aspect, 0.1, 100); camera.position.set(0, 0, 15)`.

Multi-touch: Grape Ninja may track several swipe pointers; other games use the primary pointer (`p.id === firstId`) unless the design needs more.

## 5. UI API (`ctx.ui`, class `UIManager`)

```js
ctx.ui.setHud({ score, time, timeMax, lives, combo, extra, best });
// Incremental: only pass the fields that changed. `time` is remaining time for 'countdown' HUDs
// (set `timeMax` once - it is the full duration) and elapsed time for 'countup'.
// `combo` shows/hides the xN badge; `extra` replaces the right-side indicator text; `best` updates the record.
ctx.ui.banner('¡COMBO x3!', { kind: 'combo' | 'gold' | 'bad', sub: '+120' }); // floating feedback, auto-removes
ctx.ui.flash('#ff2d55', 0.36);   // full-screen colour flash (errors/damage)
ctx.ui.toast('texto', 1500);     // small transient message
ctx.ui.hudPulse?  // not needed: banner + setHud cover feedback
```

- The HUD is created by GameManager from `module.hud` and the personal best. HUD accent comes from `hud.accent`.
- Do not create your own score/timer/lives DOM. Use `ctx.ui.setHud`. You may create game-specific DOM (e.g. quiz question & answers) inside `ctx.ui.root` or a container appended to `document.getElementById('ui-root')` — remember to remove it in `dispose()` (or use `ctx.onCleanup`).
- Any DOM button you create must be large (≥ 96 px tall), have class `pe` (`pointer-events:auto`) or live inside a `.modal-backdrop`, call `ctx.audio.sfx('button')` on press, and use `style` classes from the shared stylesheet (`.btn`, `.btn-gold`, `.btn-ghost`) or inline styles.
- `#ui-root` has `pointer-events:none`; only `.pe` elements and modal backdrops receive pointer events.
- Global CSS sets `touch-action:none; user-select:none`; text uses the crema colour on dark glass panels: background `rgba(16,10,16,0.82)`, border `1px solid rgba(214,173,98,0.45)`, `backdrop-filter: blur(10px)`, border-radius ~28 px. Font: `Georgia, "Times New Roman", serif` for display, `"Segoe UI", system-ui, sans-serif` for UI. Base design unit: `--u` (= 1 px at 1080×1920); use inline styles sized in `calc(N * var(--u))` when you need custom DOM.

## 6. Audio (`ctx.audio`, class `AudioManager`)

GameManager starts/stops music. Games only trigger SFX: `ctx.audio.sfx(name, { volume, rate, jitter })`. Valid names:

`slice`, `gold`, `combo`, `catch`, `catchGold`, `wrong`, `impact`, `cork`, `flip`, `match`, `button`, `countdown`, `go`, `victory`, `lose`, `correct`, `incorrect`, `tick`.

All are safe no-ops before unlock or when muted. Use `rate` variation for variety (e.g. `{ rate: 1 + combo * 0.03 }`).

## 7. Scoring

- Live: `ctx.score.add(points)` (can be negative, clamps at 0) or `ctx.score.set(value)`. `ctx.score.current` = live score. Mirror it in `ctx.ui.setHud({ score })`.
- `ctx.score.getBest(gameId)` = personal best (sync, cached). `ctx.score.getBest('grape-ninja')`.
- Finish: `ctx.finishRun({ score, duration, rows, stats })` — GameManager commits to IndexedDB, computes record/ranking, saves history, shows the results screen with "VOLVER A JUGAR" / "VOLVER AL MENÚ".
- **Per-game rankings.** Visible rankings are per game (best score per player at that station), not the accumulated per-player total. Storage exposes `StorageManager.getGameLeaderboard(gameId, limit)` (best run per player for that game, sorted by score) and `StorageManager.getGameRank(gameId, playerName, limit)` → `{ position, players, score }`; `ScoreManager.getGameRank(gameId, limit)` forwards the active player's per-game rank. The hero `.menu-ranking` has five station tabs `button.menu-ranking-tab[data-game-id]` labelled with each game's `shortTitle` (`Grape Ninja`, `La Cosecha`, `Wine Target`, `Sommelier`, `El Gran Enólogo`), default `grape-ninja`, toggling `is-selected` and `aria-pressed`; `.hero-ranking-row` rows render `getGameLeaderboard(selectedId, 8)` via `rankingRows` (`total ?? score`), with `menuLogic.resolveRankingGame(games, gameId)` resolving the selected id. The RÉCORDS panel renders one `.records-game-block` per game with top-5 `.record-row.player-row` rows and `#records-total` showing the best single-run score across stations (`MEJOR PUNTAJE EN UNA PARTIDA`), plus the recent history; `GameManager.onRecords` passes the per-game `boards`. The accumulated per-player total and `getPlayerLeaderboard` remain for the final summary and compatibility.
- Do not implement persistent storage inside a game.

## 8. 3D library (`src/objects/models.js`, `textures.js`, `effects`)

```js
import {
  Materials, tex, createWineObject, createSliceable, createGrapeCluster, createBottle, createGlass,
  createBarrel, createCork, createCorkscrew, createLeaf, createCrate, createLabel, createStone,
  createRottenFruit, createTarget, createBasket, createGlowSprite, createVinePost, WINE_OBJECT_KINDS,
  WINE_OBJECT_LABELS, createWineObjectLOD, getModelDetail, setModelDetail,
} from '../../objects/models.js';
import { PALETTE } from '../../objects/textures.js';
import { ParticleSystem } from '../../effects/ParticleSystem.js';
import { SliceTrail } from '../../effects/SliceTrail.js';
import { clamp, lerp, damp, rand, randInt, pick, shuffle, mulberry32, segmentCircle, ballisticVelocity, formatScore, formatTime } from '../../core/utils.js';
```

- `createWineObject(kind)` returns a fresh `THREE.Group` (meshes share cached geometry/materials — do **not** dispose their geometries/materials). Kinds: `'grapes-red' | 'grapes-white' | 'grapes-gold' | 'grapes-special' | 'grapes-rotten' | 'apple' | 'pear' | 'peach' | 'rotten' | 'stone' | 'dry-leaf' | 'leaf' | 'barrel' | 'cork' | 'corkscrew' | 'label' | 'crate' | 'bottle-red' | 'bottle-white' | 'bottle-gold' | 'glass-red' | 'glass-white'`. `WINE_OBJECT_KINDS` lists the Sommelier set (17 kinds, including the additive `cork-gold`); `WINE_OBJECT_LABELS[kind]` is a Spanish label. `createWineObject(kind, options)` forwards options to the underlying factory and falls back to `createGrapeCluster('red', options)` for unknown kinds.
- Object sizes (approx., world units, +Y up): bottle 3.0 tall; glass 2.5 tall; cluster ~1.6 tall × 0.9 wide (centered); fruit ~1.3; barrel 1.6 tall × 1.5 wide (centered at y=0); cork 0.55 tall; target disc radius 0.8 in XY plane facing +Z; basket ~2.0 wide × 0.95 tall (origin at its centre). Scale with `group.scale.setScalar(...)`.
- `createSliceable(kind)` where kind ∈ `'grapes-red' | 'grapes-white' | 'grapes-gold' | 'grapes-special' | 'apple' | 'pear' | 'peach'` → `{ group, halves: [right, left], radius }`. The halves are prebuilt groups split along local X (right half at +X). On slice: hide `group`, place `halves[0]` and `halves[1]` at the object's world transform, and push them apart along the object's local +X / −X direction (use `new THREE.Vector3(1,0,0).applyQuaternion(obj.quaternion)`).
- `ParticleSystem`: `new ParticleSystem({ max: 420, size: 0.42, resources: ctx.resources, qualityScale: ctx.perf.settings.particles, texture: null })`; add `particles.points` to your scene; call `particles.burst(originVec3, { count, colors: [0x7a1a3a, ...], speedMin, speedMax, lifeMin, lifeMax, gravity, drag, spread, intensity, upward, bias })`; call `particles.update(dt)` every frame; `particles.dispose()` in dispose (also register geometry/material in `ctx.resources`).
- `SliceTrail`: `new SliceTrail({ maxPoints: 26, width: 0.12, lifetime: 0.2, color: 0xfff1c9, resources: ctx.resources })`; add `trail.mesh` to scene; `trail.push(x, y, z)`, `trail.update(dt)`, `trail.dispose()`.
- `createGlowSprite(color, size)` returns a `Sprite` with its own `SpriteMaterial` that shares the cached `tex('glow')` texture, so opacity tweens in scenes cannot leak between sprites (`glowMaterial(color)` returns a fresh equivalent `SpriteMaterial`). Do not dispose shared geometries/materials/textures.
- Shared geometries/materials in `models.js` are permanent caches: never dispose them. Per-session resources (own BufferGeometry, own materials, canvas textures, DOM) go into `ctx.resources.add(...)` or `ctx.onCleanup(...)`.

### 8.1 3D library architecture (detail tiers, relief, GLB hybrid and LOD)

- **Shared caches with detail-aware keys.** `src/objects/models.js` owns module-level caches for textures, normal maps, AO maps, materials and geometries. Every mesh geometry and material still comes from those caches; `detailKey(base)` returns the historical cache key at `high` detail and `${base}:${detail}` for lower tiers, and `matKey(key)` scopes material keys the same way so tiers never share a mismatched material object. `getModelDetail()` / `setModelDetail('high' | 'medium' | 'low')` (default `high`; invalid input throws) control the active tier. Scenes and games never dispose these permanent caches.
- **Normal/AO procedural relief tiers.** `normalTex(name)` / `aoTex(name)` wrap `buildNormalMap` / `buildAoMap` from `textures.js` with local caches and set `map.channel = 0` (Three r187 resolves channel 0 to the existing `uv` attribute, so shared geometries need no second UV set). The shared `relief(mapName, ...)` helper gives `high` normal + AO maps, `medium` normal maps only, and `low` neither (it falls back to the cached color map as a cheap bump source).
- **Per-varietal cluster profiles.** `CLUSTER_PROFILES` defines distinct material, silhouette, berry scale, density/tint and leaf treatment for `red`, `white`, `malbec`, `torrontes`, `gold`, `special` and `rotten`; `createGrapeCluster(kind, options)` resolves the profile (falling back to `red`) and keeps `CLUSTER_BERRY_COUNT = 16`, `userData.kind = grapes-<kind>` and the `userData.emitter` values used by scenes.
- **Bottle parts and neck tags.** `createBottle` exposes `group.userData.parts = { capsule, capsuleBaseY, neckTopY }` and `group.userData.neck = { x: 0, y: neckTopY, z: 0 }` so `createBottleOpening` (from `animations.js`) can lift/hide the capsule and launch the cork from the neck without relying on internal mesh order. `createBottle` keeps its centered height, body radius, label band placement and `userData.kind = bottle-<tone>`.
- **Animation kit contract.** `src/objects/animations.js` is plain ESM importing only `three`/`../core/utils.js` (`mulberry32`); shared geometry/material/particle systems are passed in by callers. Handles expose `update(dt)` and optional `reset()`/`dispose()`, and completed handles return `true` from `update`. `createDetachedGrapes` and `createLiquidPour` dispose only resources they created themselves; `createScheduler` drops handles whose `update` returns truthy and calls `dispose`/`reset` on `clear()`.
- **GLB + procedural hybrid via `createModelLibrary`.** `src/objects/modelLibrary.js` (no import of `models.js`/`textures.js`; the default GLTFLoader is imported lazily only when a real load runs) exports `createModelLibrary({ loader, resources, autoUnload })`. `register` / `registerGLB` validate definitions; `load(name)` deduplicates concurrent loader calls and normalizes scale/anchor/rotation, shadow flags and optional material tuning per shared asset; `create(name)` returns a group immediately and fills GLB sources asynchronously via `clone(true)` so geometry and materials stay shared (`userData.modelSource`, `userData.ready`); `createHybrid({ procedural, glb, options })` renders the procedural group immediately and swaps in the loaded GLB clone while preserving the outer group identity and `userData.kind`, keeping the procedural fallback when the GLB is missing or fails. Lifecycle is refcounted: `acquire`/`release` adjust asset references (auto-unload at zero when `autoUnload` is set), `unload` disposes each owned geometry/material/texture exactly once, `dispose` unloads all and clears the registry, `disposeInstance(object)` releases an instance's tracked source reference without disposing shared resources, and `stats()` reports `{ registered, loaded, pending, refs }`.
- **LOD and quality mapping.** `createWineObjectLOD(kind, { distances = [0, 16, 36] })` in `models.js` builds a `THREE.LOD` whose levels are constructed at forced `high`, `medium`, `low` detail (restoring the previous global detail in a `finally`), adds them ascending and validates three ascending non-negative distances. `modelLibrary.js` exports `DETAIL_BY_QUALITY` / `detailForQuality(level)` (`high → high`, `medium → high`, `low → medium`, `minimal → low`; unknown input → `high`) and `createModelLOD(levels, { hysteresis = 0.08 })`.
- **Runtime wiring.** `src/core/PerformanceManager.js` exports `qualityTierForLevel(level, levels)` (clamped to the tier list: `high`, `medium`, `low`, `minimal`). `src/core/GameManager.js` binds `_syncModelDetail` at construction, calls it once at boot and registers it with `this.perf.onApply(this._syncModelDetail)` so every tier change re-applies `setModelDetail(detailForQuality(qualityTierForLevel(this.perf.level)))`; the mapping is therefore `high → high`, `medium → high`, `low → medium`, `minimal → low`. Known limitation: `setModelDetail` only affects objects created afterwards, so scene objects already built (for example the menu backdrop at boot or a game world created before a tier change) keep their construction-time detail.

## 9. Physics (Rapier)

```js
import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();                      // safe to call multiple times (memoize it in your module)
const world = new RAPIER.World({ x: 0, y: -22, z: 0 });
// ... createRigidBody / createCollider ...
world.timestep = 1 / 60;
// in update(dt): accumulate and world.step() with fixed timestep (max 3 substeps per frame); then copy body translations/rotations into THREE objects.
// in dispose(): world.free();  (never free the shared RAPIER module)
```

Rapier is used by **La Cosecha Perfecta** and **Wine Target**. Because `@dimforge/rapier3d-compat` is heavy (~2 MB), import it lazily inside the game (e.g. `const RAPIER = (await import('@dimforge/rapier3d-compat')).default; if (!RAPIER.__waReady) { await RAPIER.init(); RAPIER.__waReady = true; }`) in `create()`.

## 10. Quality & performance rules

- 60 FPS target on 1080×1920. Budget per game: ≤ ~120 draw calls, ≤ ~60k triangles visible; use `InstancedMesh` or pooled meshes for repeated objects; **never allocate vectors/objects inside `update`** (module-level scratch vectors).
- Object pooling: reuse meshes/groups for projectiles, falling objects, fragments, DOM nodes.
- Shadows: at most one directional/spot light casting shadows with `shadow.mapSize.set(1024, 1024)` or smaller; set `castShadow` only on hero objects. Respect `ctx.perf.settings.shadows` (skip shadow casting when false) and update in `world.onQuality`.
- Particles: create ONE `ParticleSystem` per world; scale bursts by `ctx.perf.settings.particles`.
- Dispose in `dispose()`: your `ParticleSystem`s, `SliceTrail`s, any geometry/material/texture you created yourself, the Rapier world, your DOM nodes, GSAP tweens on your objects, event listeners. Cancel nothing shared.
- Never create a second WebGLRenderer. Never call `renderer.render` yourself. Never change `renderer` global state (tone mapping, size, clear color) — only `ctx.setWorld`.
- Never `requestAnimationFrame` inside a game; the GameManager loop drives `world.update`.
- Do not import CSS files from a game module (Node tests must be able to import your module).
- Guard against NaN and missing assets; never throw from `update` in steady state.

## 11. Testing each module (workers)

1. Put pure rules (scoring, combos, timer/state, spawn tables, quiz selection) in a `logic.js` that imports nothing from Three or the DOM, and unit-test it with `node:test` + `node:assert/strict` in `tests/<game-id>.test.mjs`. Cover every scoring rule the Specs name (normal/golden/penalty values, combos, difficulties, …) and boundary cases.
2. Verify syntax of every file you wrote: `node --check <file>` (package.json is `"type": "module"`).
3. Verify the module imports in Node without DOM access at import time: `node -e "import('./src/games/<id>/index.js').then(m => console.log(Object.keys(m.default)))"` (if a game imports Rapier, the lazy import happens in `create`, not at module top level).
4. Run `node --test tests/<game-id>.test.mjs` — must pass.
5. Do **not** run `npm run build`, `npm install`, or edit files outside your allowed surfaces (other workers are editing in parallel).
6. Final report: files written, Specs covered (S#), test command + result, any limitation.

## 12. Specs & tasks

The authoritative requirements are quoted verbatim in `odd/tasks/wine-arcade.md` (read `## Specs` and your task line; `## Log` is last). Follow the Specs for your task exactly: timings, point values, levels, categories, deliverables.
