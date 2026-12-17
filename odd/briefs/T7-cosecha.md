# T7 — La Cosecha Perfecta — "Vendimia Challenge" (Vino a Rodríguez adaptation)

Leé primero: `docs/ARCHITECTURE.md` (contrato, §9 Rapier), `odd/tasks/wine-arcade.md` (Specs S4 + T7), `odd/brand/vino-a-rodriguez-research.md`, `src/games/index.js` (meta 'grape-harvest'), `src/core/GameManager.js`, `src/core/InputManager.js`, `src/objects/models.js`, `src/objects/textures.js`, `src/effects/ParticleSystem.js`, `src/ui/UIManager.js`, `src/core/utils.js`.

## Files (in `src/games/grape-harvest/`)
- `logic.js` — pure rules, import-free (no three/DOM/Rapier; no imports at all — self-contained).
- `index.js` — default export `{ create(ctx) }`, returns the game instance per contract.
- `grape-harvest.test.mjs` — node:test + assert/strict, imports `./logic.js` (parent moves it to `tests/`).

Spanish rioplatense (voseo). Mecánica original intacta.

## Gameplay (S4)
1. 60 s. HUD timer countdown, lives 0, combo false, extra `'Aciertos: 0'`. `ctx.ui.setHud({ score, time, timeMax: 60, extra })`, extra = `Aciertos: N · Errores: M`.
2. Scene: vendimia (grape harvest) in a stylised vineyard at golden hour into night: backdrop plane `tex('vineyard')` (z≈-6, darkened) with string lights, wood floor/table line, warm key spotlight + magenta/gold rim lights, floating dust; camera `PerspectiveCamera(45, aspect, 0.1, 100)` at (0,0,15), playfield from `ctx.bounds(0)`.
3. Basket: `createBasket()` scaled 0.85 at y = bounds.bottom + 1.55; follows the finger (primary pointer; `ctx.pointerToPlane(p, camera, 0)` cloned), targetX clamped to [bounds.left+1.05, bounds.right-1.05]; damp toward targetX (lambda ~18), tilt rotation.z by velocity, squash on catch, small glow ring on the floor. Horizontal drag anywhere moves it.
4. Rapier: lazy `const RAPIER = (await import('@dimforge/rapier3d-compat')).default;` inside create; memoize `RAPIER.init()` on a module-level promise. Gravity {x:0,y:-18,z:0}, fixed 1/60 accumulator (max 3 steps/frame, dt from update; timeScale respected).
   - Basket = kinematicPositionBased body + cuboid colliders: floor (half extents 0.82*s, 0.06, 0.35) at local y=-0.46*s; walls at x=±0.92*s (0.06, 0.42*s, 0.35); front/back walls z=±0.34 (0.82*s, 0.42*s, 0.03). Move with setNextKinematicTranslation each frame. Restitution 0.1, friction 0.5.
   - Falling objects = dynamic bodies (ball colliders sized per kind; stone cuboid), density per kind (stone heavier), restitution 0.3 fruit / 0.12 stone, angular damping 0.3, linear damping 0.02; spawn x random in [left+0.9, right-0.9], y = top + 1.2, z=0, initial velocity x -0.8..0.8 and downward 0..ramp, random rotation. Sync meshes from body translation/rotation each frame.
   - Collect: after each step, if |obj.x - basket.x| < 0.76*s and basketY - 0.5*s < obj.y < basketY + 0.42*s → collected (it really fell in and collided). Missed objects removed below bounds.bottom - 1.5 (no penalty).
   - Pool visuals + bodies per kind (lazy, capped; `body.setEnabled(false)` + `mesh.visible=false`, reuse). dispose: `world.free()`.
5. Kinds & points (logic.js): good: `'grapes-red' | 'grapes-white' | 'apple' | 'pear' | 'peach'` = 10; `'grapes-special'` = 25; `'grapes-gold'` = 50; bad: `'dry-leaf' | 'stone' | 'rotten'` = −15. Visuals via `createWineObject(kind)` (also `'grapes-red'` and `'grapes-white'` exist as aliases). Scales: clusters 0.75–0.9, fruits 0.62–0.72, gold 0.8, special 0.8, stone 0.85, dry-leaf 0.7, rotten 0.7 (±12%).
   - Clear visual distinction: good objects get a soft warm glow sprite / golden rim; bad objects look darker with a red/orange warning halo (e.g., glow sprite 0xff5a3a at low opacity), so players know instantly what to catch. Add a small legend during the first seconds? Not needed; visuals + tutorial line suffice.
6. Difficulty ramp (logic.js): spawn interval 0.9 s → 0.42 s (elapsed/60), bad probability 0.12 → 0.34, initial downward speed 0 → 3.5, max alive 6 → 14; deterministic `spawnPlan(elapsed)` and `pickKind(rng, plan)`.
7. Feedback: collect good → `particles.burst` at basket (juice colours by kind), `ctx.audio.sfx('catch')` (gold/special → 'catchGold'), `ctx.score.add(points)`, HUD update, small score pop; golden → `ctx.ui.banner('¡RACIMO DORADO! +50', {kind:'gold'})`; special → banner `'¡ESPECIAL! +25'`; wrong → `ctx.audio.sfx('wrong')`, `ctx.ui.flash('#ff5a3a', 0.26)`, `ctx.ui.banner('-15', {kind:'bad'})`; catch animation: object shrinks into the basket + basket squash + gold sparkle.
8. End: 60 s → `ctx.finishRun({ score, duration, rows: [['Aciertos', good], ['Errores', bad], ['Dorados', gold], ['Especiales', special]], stats })` once; freeze spawning; ambient motion continues. `dispose()`: world.free(), particles.dispose(), own resources via ctx.resources, remove scene children, kill gsap tweens. Never dispose shared Materials/tex().
9. Respect `ctx.perf.settings.shadows/particles`; `world.onQuality`. Use `dt` only for timers; no per-frame allocations (scratch vectors).

## Checks
`node --test src/games/grape-harvest/grape-harvest.test.mjs` + `node --check` every file. Tests: points table exact (10/10/10/10/10/25/50/−15); score never negative after penalty; `applyCatch(state, kind)` counters good/bad/gold/special and returns points; difficulty curves monotonic; `pickKind` with mulberry32 reaches all kinds and respects ordering; round ends at 60 s. Do not run npm install/build; edit only the three files above.
