# T8 — Wine Target — "Puntería de Bodega" (Vino a Rodríguez adaptation)

Leé primero: `docs/ARCHITECTURE.md` (contrato, §9 Rapier), `odd/tasks/wine-arcade.md` (Specs S5 + T8), `odd/brand/vino-a-rodriguez-research.md`, `src/games/index.js` (meta 'wine-target'), `src/core/GameManager.js`, `src/core/InputManager.js`, `src/objects/models.js`, `src/effects/ParticleSystem.js`, `src/ui/UIManager.js`, `src/core/utils.js` (`ballisticVelocity`).

## Files (in `src/games/wine-target/`)
- `logic.js` — pure rules, import-free (no three/DOM/Rapier, no imports at all).
- `index.js` — default export `{ create(ctx) }`.
- `wine-target.test.mjs` — node:test + assert/strict, imports `./logic.js` (parent moves it to `tests/`).

Spanish rioplatense (voseo). Mecánica original intacta (tiro al blanco con lanzador de corchos).

## Gameplay (S5)
1. 60 s. HUD timer countdown, lives 0, combo true, extra `'Precisión 100%'`. `ctx.ui.setHud({ score, time, timeMax: 60, combo: multiplier>=2 ? multiplier : 0, extra: 'Precisión NN%' })` (100% before any shot).
2. 3D bodega vitivinícola (winery at festival night): back wall at z=-5.5 (wood/dark marble planes), floor, shelves with rows of bottles (`createBottle('tinto'|'blanco')` scaled ~0.5 — they already carry the fictional Vino a Rodríguez labels), barrels (`createBarrel`) and crates (`createCrate`) as decor at the bottom corners, hanging warm string-light spheres along the top, magenta/gold spotlights + ambient, floating dust particles. Camera `PerspectiveCamera(45, aspect, 0.1, 100)` at ~(0, 1.2, 16.5) looking at (0, -0.4, 0); playfield via `ctx.bounds(0)`; pointer → world with `ctx.pointerToPlane(p, camera, 0)` (clone).
3. Cork launcher: wine-themed wooden stand + copper/wood tube at bottom center (NO weapons), pivot rotates in XY toward aim (clamp ±65°), recoil animation, glowing muzzle flash sprite, fading aim reticle at the pointer target.
4. Firing: `onDown` aims & fires immediately (cooldown 0.18 s; up to 4 corks in flight). Aim point = world point on plane z=0. Origin = tube tip ≈ (0, bounds.bottom + 1.1, 3.2). Flight time T=0.5 s; initial velocity `ballisticVelocity(origin, aimPoint, T, 14)` from utils; cork is a Rapier dynamic body (ball collider r≈0.16, ccd on) under gravity -14; cork mesh pooled (`createWineObject('cork')` scaled 1.2). Static colliders: floor (y = bounds.bottom - 0.5), side walls, back wall z=-3.2; restitution ~0.45 (physical bounces). Recycle a cork after 3.2 s or when nearly stopped near the floor; on recycle, if it hit nothing → miss.
5. Targets (z between -1.2 and 0; y from bounds.bottom+4.0 up to bounds.top-2.2; x within left+1.1..right-1.1), lifetimes ~5–7 s, scale-in/out, some moving:
   - 'diana': `createTarget('standard')` scale ~0.62 → 20 pts; static or hSway ±0.6.
   - 'botella': `createBottle('red'|'white')` scale ~0.58 → 15 pts; vSway or slow drift.
   - 'barrica': `createBarrel()` scale ~0.5 → 25 pts; slow hSway ±0.8.
   - 'racimo': `createWineObject('grapes-red'|'grapes-white')` scale ~0.8 → 10 pts; fast swing ±1.0.
   - 'dorado': `createTarget('gold')` scale ~0.55 (built-in glow) → 50 pts; fast movement; lifetime ~2.8 s; rarer; max 1 alive.
   Up to 5 alive; spawn timer 0.75–1.1 s when below cap; non-overlapping random spots (rejection sampling); movement plan (static/hSway/vSway/circle, phase, speed, amplitude) from `createTargetPlan(rng)`.
6. Hit: after Rapier step, for each flying cork × alive target: `(dx²+dy²) <= hitRadius² && |cork.z - target.z| <= 0.75`. Perfect when distance <= 0.35*hitRadius (×1.5). On hit: `hitScore(kind, streakBefore, perfect)` → `ctx.score.add(total)`, streak++, HUD combo, banners (`¡TIRO PERFECTO! +NN`, `¡DORADO! +NN`), `particles.burst` at target (gold sparks / glass shards 0xdfe6dd / wood chips 0x8a5526 / juice 0x90143b / cream paper 0xf7efe1), sfx 'impact' (gold → 'gold'), death animation (scale/spin), recycle; cork retired; one hit per cork. Miss: streak → 0; accuracy = hits/shots → HUD extra.
7. `logic.js`: `TARGETS` table (points, hitRadiusScale, lifetime, moveSpeed), `streakMultiplier(streakBefore) = 1 + min(streakBefore, 8) * 0.25`, `hitScore(kind, streakBefore, perfect) = round(base * mult * (perfect ? 1.5 : 1))`, `accuracy(hits, shots)`, `spawnInterval(elapsed)` 1.05 s → 0.72 s, `pickTargetKind(rng, elapsed, goldAlive)`, `createTargetPlan(rng, bounds)`, `createRound()`/`tickRound(state, dt)` end at 60 s.
8. End: `ctx.finishRun({ score, duration, rows: [['Disparos', shots], ['Impactos', hits], ['Precisión', accuracy+'%'], ['Mejor racha', bestStreak]], stats })` once; freeze gameplay; keep idle motion.
9. `dispose()`: `world.free()`, particles.dispose(), remove scene children, own resources via ctx.resources, kill gsap tweens. Audio: 'cork' fire, 'impact' hit, 'gold' gold, 'combo' on streak milestones ≥3/5.
10. Brand visuals: warm winery festival night, magenta/gold light, labels are the fictional Vino a Rodríguez ones (do not add real commercial brands), no weapon look. `bloom: true`, `bloomStrength: ~1.0`. Respect `ctx.perf.settings.shadows/particles`, implement `world.onQuality`. Use dt only; no per-frame allocations.

## Checks
`node --test src/games/wine-target/wine-target.test.mjs` + `node --check` every file. Tests: target points table; `streakMultiplier` (0→1, 4→2.0, 8+→3.0); exact `hitScore` with/without perfect for all five kinds; `accuracy(0,0)=100`, `accuracy(1,2)=50`; miss resets streak; spawn interval decreases; golden rarer and capped; round ends at 60 s; target plans stay inside bounds. Do not run npm install/build; edit only the three files above.
