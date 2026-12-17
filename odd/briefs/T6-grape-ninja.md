# T6 — Grape Ninja — "Desafío de la Vendimia" (Vino a Rodríguez adaptation)

Leé primero: `docs/ARCHITECTURE.md` (contrato), `odd/tasks/wine-arcade.md` (Specs S3 + T6), `odd/brand/vino-a-rodriguez-research.md` (identidad de marca), `src/games/index.js` (meta 'grape-ninja'), `src/core/GameManager.js`, `src/core/InputManager.js`, `src/objects/models.js`, `src/objects/textures.js` (PALETTE), `src/effects/ParticleSystem.js`, `src/effects/SliceTrail.js`, `src/ui/UIManager.js`, `src/core/utils.js`.

## Files (in `src/games/grape-ninja/`)
- `logic.js` — pure rules, no three/DOM imports, unit-tested.
- `index.js` — default export `{ create(ctx) }`, returns the game instance per contract.
- `grape-ninja.test.mjs` — node:test + assert/strict, imports `./logic.js` (the parent moves it to `tests/`).

Spanish rioplatense (voseo) player-facing text. Brand: Vino a Rodríguez ("Sabemos de vino porque lo vivimos", "Vos sos el protagonista", "Viví la experiencia").

## Gameplay (S3, mecánica original intacta)
1. Round: 60 s, 3 lives, HUD `{ timer:'countdown', lives:3, combo:true }`. Difficulty ramps with elapsed time.
2. Spawn: objects launch from the bottom edge on parabolic arcs (gravity −11.5 world units/s²), spinning. Camera `PerspectiveCamera(45, aspect, 0.1, 100)` at (0,0,15); playfield from `ctx.bounds(0)`.
3. Kinds (adapted): 
   - `'grapes-red'` (racimo de uvas tintas) 20 pts
   - `'grapes-white'` (racimo de uvas blancas) 20 pts
   - fruit `'apple' | 'pear' | 'peach'` (frutas del universo gastronómico) 10 pts
   - `'cork-gold'` (corcho volador dorado, elemento especial) 50 pts: visual = `createWineObject('cork')` but scaled to ~1.5 and golden — the model library may or may not export a golden cork yet; if `createWineObject('cork-gold')` does not exist, build it at runtime: `const g = createWineObject('cork'); g.scale.setScalar(1.5); g.traverse(o => { if (o.isMesh) { o.material = goldMaterialFromLibrary } })` using `Materials.goldGlow()` — plus a `createGlowSprite(0xffd88a, 2.2)` child. For slicing the golden cork there are no halves: on cut, play a golden burst + hide/recycle it (same scoring path as other objects, `event: 'gold'`).
   - Dangerous: `'grapes-rotten'` (racimo podrido) and `'barrel'` (barrica de bodega como obstáculo, escala ~0.45, `createWineObject('barrel')`) → lose 1 life, reset combo, red flash, 'wrong' sound.
   `logic.js` exposes `spawnTable(elapsed)` (interval 0.95 s → 0.5 s, danger probability 0.08 → 0.18, gold corks 5–7 %, waves 1–3) and `pickKind(rng, table)`; all kinds reachable and gold rarer than clusters.
4. Slice detection: track ALL active pointers (multi-touch). For every `onMove` segment convert BOTH endpoints from CSS px to world on plane z=0: `nx=(x/ctx.sceneManager.width)*2-1`, `ny=-(y/ctx.sceneManager.height)*2+1`, then `ctx.pointerToPlane({nx,ny}, camera, 0)` and clone the shared vector. Test `segmentCircle(x0,y0,x1,y1, obj.x, obj.y, obj.radius*obj.scale + 0.1)` (from utils). Reset a pointer's previous world point on pointerdown. Push the pointer world point to a `SliceTrail` (colour 0xfff1c9) on each move.
5. Slice effect: hide the intact model; show the two prebuilt halves from `createSliceable(kind)` (for grapes/fruits) at the object's transform; impulses along local +X / −X (`new THREE.Vector3(±1,0,0).applyQuaternion(obj.quaternion) * 3.2`) + upward bias + spin + gravity; shrink/hide after ~0.9 s, recycle after ~1.3 s. Bounded pool for models and halves (lazy, capped); no per-frame allocations. `ParticleSystem` burst with juice colours (tintas 0x90143b / 0x6a0f2c, blancas/doradas 0xe8cf7a) + extra gold sparks for the golden cork.
6. Scoring/combo in `logic.js`: `createRound()` state; chain window 0.55 s; chain increments per slice (one swipe through 3 objects = chain 1,2,3); multiplier = chain>=2 ? `min(5, 1 + (chain-1)*0.5)` : 1; points = `round(base*multiplier)`; milestone bonus at chain 3 (+30), 5 (+60), 8 (+120); `registerSlice(state, kind)` → `{ points, chain, multiplier, bonus, event }`; `registerDanger(state)` (lives−1, chain reset, no points); `tickRound(state, dt)` → ended (60 s or lives 0).
7. HUD: `ctx.ui.setHud({ score, time: remaining, timeMax: 60, lives, combo: chain>=2?chain:0 })`. `ctx.score.add(points)`. Banners on milestones (kind 'combo'), golden (`'¡CORCHO DORADO! +50'`, kind 'gold'), danger (`'-1 vida'`, kind 'bad') plus `ctx.ui.flash('#ff2d55', 0.32)`.
8. Audio: `ctx.audio.sfx('slice')` with `rate: 1+min(chain,8)*0.04`, `jitter: 0.04`; 'gold', 'combo', 'wrong', 'lose' (last life).
9. End: `ctx.finishRun({ score, duration, rows: [['Corchos dorados', n], ['Mejor combo', bestChain], ['Vidas restantes', lives]], stats })` once; freeze gameplay, keep idle motion.
10. `dispose()`: remove only your own resources (ParticleSystem, SliceTrail, own geometry/material/texture registered in `ctx.resources`), clear pools, remove scene children, `gsap.killTweensOf` your objects; never dispose shared `Materials`/`tex()`; never call `ctx.setWorld`.
11. Visual direction (Vino a Rodríguez): warm festival night in a stylised vineyard — deep bordeaux/magenta night sky (#2a0a16 → #90143b horizon), a stylised vineyard mural with rows and warm string lights (guirnaldas) as the backdrop (build layers with `tex('vineyard')` or your own planes/emissive bulbs), depth fog, warm key light + arena/gold rim lights, floating golden dust and firefly-like bulbs, soft vignette; no generic dark-sci-fi look, no casino flashing. `bloom: true`, `bloomStrength: ~1.05`, `environmentIntensity: 0.5`. Respect `ctx.perf.settings.shadows` and `particles`; implement `world.onQuality`.
12. Use `dt` only for gameplay timers (timeScale automation). No per-frame allocations in update (module-level scratch vectors/quaternions).

## Checks
Run `node --test src/games/grape-ninja/grape-ninja.test.mjs` and `node --check` on every file you wrote. Tests must assert: base points per kind (grapes 20, fruit 10, cork-gold 50, danger 0); both dangerous kinds lose a life and reset chain; 60 s end; 3 lives end; chain multiplier formula and exact milestone bonuses; chain expires after a gap > 0.55 s; spawn table monotonic (interval down, danger up, gold rarer than clusters); all kinds reachable; deterministic with mulberry32. Do not run npm install/build; do not edit outside the allowed surfaces.
