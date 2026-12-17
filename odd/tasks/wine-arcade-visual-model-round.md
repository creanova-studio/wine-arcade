# Wine Arcade visual and procedural-model polish

This feature continues `feria-redesign-responsive.md` on `feature/wine-arcade`.
The original request and all hard constraints remain authoritative; no game/session contract or dependency changes are in scope.

## Specs

S1 — "pulir el **fondo de la pantalla de inicio**, el **fondo de cada uno de los 5 juegos**, la **legibilidad y el movimiento de los objetivos**, y sobre todo **enriquecer los modelos 3D procedurales** para que dejen de verse como primitivas armadas y pasen a verse detallados y realistas, manteniendo colores vivos y detalles bien separados."

S2 — "Mejorá el realismo y la riqueza manteniendo la identidad y la composición" while preserving the medallion, logo, ranking, JUGAR, game HUD and touch contracts at the specified responsive sizes.

S3 — "Suavizá el movimiento (trayectorias continuas con easing — senoidal/elíptica/barrido — sin cambios bruscos de dirección ni saltos; entradas y salidas con anticipación visible), manteniendo los límites y velocidades que fijan los tests (`sampleTargetPlan`, `TARGETS`, bounds del playfield, `HIT_Z_WINDOW=0.75`, radios de golpe)."

S4 — "Texturas canvas de mayor calidad (vetas de madera reales, corcho poroso, mármol con vetas, mimbre, etiquetas impresas legibles) sin perder la paleta viva." Keep cached/shared assets, merged rigid meshes, tier budgets, no added postprocess pass and no dependency additions.

S5 — "No cambies reglas de juego, puntajes, textos de marca copiados, ni el flujo de sesión" and "No agregues dependencias." Preserve all existing exported signatures, DOM hooks, responsive scaling, performance tiers and test contracts.

S6 — After every completed scene/model unit run `npm test` and `npm run build`; inspect generated PNGs for scene units. Final acceptance includes the complete smoke suite, responsive hero captures at 3840×2160 and 2160×3840, and a before/after SwiftShader performance table.

## Tasks

T1 — Menu background refinement; S1-S2; route: parent scene/CSS changes plus bounded worker for menu texture functions; commit: `feat(menu): enrich feria backdrop depth and detail`; **Status: done (commit `71b5921`).**
T2 — Shared procedural models and canvas textures; S2,S4-S5; route: parent integration with bounded writer support, plus parent-inline visual label follow-up; commit: `feat(models): add detailed shared wine props and textures`; **Status: pending final QA (implementation is present but uncommitted; S4 bottle-label readability remains open and is deferred to T8 per L6).**
T3 — Grape Ninja scene and target readability; S1-S2,S5; route: parent-inline in the grouped T3–T7 batch after runtime denied repository-root writers; commit: `feat(grape-ninja): clarify vineyard playfield and targets`; **Status: done (commit `0b7b738`).**
T4 — La Cosecha scene and catch-zone readability; S1-S2,S5; route: parent-inline in the grouped T3–T7 batch; commit: `feat(grape-harvest): enrich warm vineyard scene`; **Status: done (code commit `5542749`; verification in L11).**
T5 — Wine Target scene and smooth presentation; S1-S3,S5; route: bounded writer on its disjoint scene surface, parallel with T6-T7 per L12; parent owns full verification and commit; commit: `feat(wine-target): smooth targets and warm the range`; **Status: done (code commit `2a11f45`; verification in L13).**
T6 — Sommelier scene/card presentation; S1-S2,S5; route: bounded writer on its disjoint scene surface, parallel with T5/T7 per L12; parent owns full verification and commit; commit: `feat(sommelier): enrich memory table and card faces`; **Status: done (code commit `034aca2`; verification in L14).**
T7 — El Gran Enólogo scene/display; S1-S2,S5; route: bounded writer on its disjoint scene surface, parallel with T5-T6 per L12; parent owns full verification and commit; commit: `feat(wine-quiz): ground detailed objects on a display`; **Status: done (code commit `b9fe6bf`; verification in L15).**
T8 — Visual QA, smoke, performance evidence and project docs; S1-S6; route: parent; commit: `docs(visual): record scene QA and performance evidence`; **Status: pending.**

## Allowed edit surfaces

- T1: `src/scenes/MenuScene.js`, `src/scenes/menu.test.mjs`, `src/styles/ui.css`, `src/objects/textures.js` (menu-specific builders only).
- T2: `src/objects/models.js`, `src/objects/textures.js`, and focused tests under `src/objects/` only if a pure contract is added.
- T3: `src/games/grape-ninja/index.js`, `src/games/grape-ninja/grape-ninja.test.mjs` only if required for a new pure rule.
- T4: `src/games/grape-harvest/index.js`, `src/games/grape-harvest/grape-harvest.test.mjs` only if required for a new pure rule.
- T5: `src/games/wine-target/index.js`, `src/games/wine-target/logic.js`, `src/games/wine-target/wine-target.test.mjs`.
- T6: `src/games/sommelier-challenge/index.js`, `src/games/sommelier-challenge/sommelier-challenge.test.mjs` only if required for a new pure rule.
- T7: `src/games/wine-quiz/index.js`, `src/games/wine-quiz/styles.js`, `src/games/wine-quiz/wine-quiz.test.mjs` only if required for a new pure rule.
- T8: `README.md`, `PROJECT_STATE.md`, `IMPLEMENTATION_LOG.md`, `odd/tasks/feria-redesign-responsive.md`, `scripts/smoke.mjs`, `scripts/snap.mjs`, `artifacts/perf/` and `artifacts/responsive/`.

## Log

L1 (verbatim request excerpt, 2026-12-17): "Sos un/a desarrollador/a senior de gráficos web (Three.js) y diseño de interfaces para tótems táctiles. Tenés que mejorar la calidad visual de la plataforma **VINO A RODRÍGUEZ — VIVÍ LA EXPERIENCIA** sin romper nada de lo que ya funciona: pulir el **fondo de la pantalla de inicio**, el **fondo de cada uno de los 5 juegos**, la **legibilidad y el movimiento de los objetivos**, y sobre todo **enriquecer los modelos 3D procedurales** para que dejen de verse como primitivas armadas y pasen a verse detallados y realistas, manteniendo colores vivos y detalles bien separados. Trabajá sobre el repo existente y respetá todo el contrato técnico de este documento. No empieces de cero ni reescribas arquitectura."

L2 (verified visual decision): Baseline `artifacts/snap/menu-hero.png` showed the panorama still reading as a flat painted fair and the ranking DOM panel ghosting its 3D banner. After the menu-only scene/CSS patch, the ranking panel reads cleanly, but the wider panorama still needs richer canvas detail. Extend T1 to the existing menu-specific texture builders in `src/objects/textures.js`; preserve their cached texture definitions and keep this change visual-only.

L3 (verified T1, 2026-12-17): Live-worktree `npm test` → 140/140 passed; `npm run build` → 59 modules transformed and successful, with the existing large-chunk warning; `git diff --check` passed. `node scripts/snap.mjs --only menu` → eight menu captures produced. Read baseline `artifacts/smoke/01-menu.png` and after `artifacts/snap/{menu-hero,attract,records-empty}.png`: hero logo and ranking copy are clear, ranking no longer ghosts the banner in hero, JUGAR is unobstructed, no clipping at 1080×1920; attract dims the ranking intentionally and faintly shows underlying content while the CTA remains legible. The panorama has more cloud/hill/stall depth and material detail but remains painterly; model work and remaining scene units continue the requested realism. Risk: none — no gameplay/session/input contracts changed; visual output was inspected. T1 code commit: `71b5921`.

L4 (user decision, 2026-12-17): User selected “Reorganizar el ODD”: “Ajusto el documento de tareas existente para agrupar T3–T7 y luego continúo bajo ese tracking, sin repetir los dispatches fallidos.” Five scene-writer dispatches were rejected at admission before any writer started; no source changes came from those attempts. T3–T7 are now tracked as one parent-inline batch, with separate scene commits and repository-relative allowed edit surfaces.

L5 (verified T2 follow-up, 2026-12-17): After increasing the existing bottle-label/card-back text sizes, live `npm test` passed 140/140, `npm run build` succeeded with the existing large-chunk warning, `git diff --check` passed, and `node scripts/snap.mjs --only all` completed. Parent and independent visual reviewer found Sommelier card-back branding readable, but bottle-label printing remains indistinct in Wine Quiz and Wine Target; S4 is still unmet. Keep T2 open for final label verification while preserving all current brand wording.

L6 (verbatim user direction, 2026-12-17): “despues te preocupas por los detalles minimos, continua con lo demas”. Defer the fine-grained bottle-label readability follow-up until final QA; do not mark T2 complete without verification.

L7 (verbatim user direction, 2026-12-17): “y deriva mas subagentes asi no laburas vos solo”. The parent attempted scoped parallel writers on disjoint surfaces.

L8 (runtime evidence, 2026-12-17): Even after interactive repository authorization, `subagent_run` rejected the nested repository with “Foreign repository launch requires an interactive parent session.” No worker started. Following the user's ODD tracking decision and without further dispatch retries, T3–T7 proceed as a parent-inline batch with separate scene verification and commits.

L9 (verified T3, 2026-12-17): Grape Ninja garland bulbs now use slightly smoother shared instanced geometry, varied warm tints/sizes and depth-matched glow; gameplay and object logic were untouched. `npm test` passed 140/140, `npm run build` succeeded with the existing large-chunk warning, and `git diff --check` passed. `node scripts/snap.mjs --only grape-ninja` passed; the second render at `artifacts/snap/game-grape-ninja.png` was inspected and confirmed warm bulb variation without the earlier washed-out tint. T3 code commit: `0b7b738`. Risk: none — scene-only presentation change; no draw call per bulb was added.

L10 (resume reconciliation, 2026-12-17): On `feature/wine-arcade`, HEAD is `8138be9` (`docs(odd): record Grape Ninja unit evidence`); the only tracked working-tree changes are the already-present T2 files `src/objects/models.js` and `src/objects/textures.js` (279 insertions, 47 deletions total), with no untracked files. Prior T2 tests/build/capture evidence remains recorded in L5; its S4 bottle-label issue remains deliberately deferred to T8 under L6. T1 and T3 remain committed; T4 starts now, with T5-T8 pending. Risk: none for this bookkeeping/reconciliation entry.

L11 (verified T4, 2026-12-17): `src/games/grape-harvest/index.js` adds a restrained warm horizon glow and strengthens the moving basket catch-zone glow/outline without changing physics, scoring, input, or pooling. `npm test` passed 140/140; `npm run build` succeeded (59 modules; the existing large-Rapier-chunk warning remains); `node scripts/snap.mjs --only grape-harvest` produced a fresh playing-state capture with `errorCount: 0`; `git diff --check` passed. The generated `artifacts/snap/game-grape-harvest.png` was inspected and confirms the horizon is warmer and the basket zone is clearly outlined. Code commit: `5542749`. Risk: none — isolated scene presentation only.

L12 (verbatim user direction, 2026-12-17): "y lanza todos los agentes que puedas". This updates the route for the independent T5-T7 scene units: launch one bounded writer per disjoint scene surface in parallel; workers do not edit shared models, task documents or commits. The parent owns `npm test`, `npm run build`, per-scene snapshots/visual inspection, separate unit commits and ODD evidence. T2 label follow-up and T8 remain parent-owned and sequenced after the scene batch. Requirements S1-S6 are unchanged.

L13 (verified T5, 2026-12-17): `src/games/wine-target/index.js` warms the winery surfaces/lighting and improves the stage frame and string-light readability; `logic.js`, `sampleTargetPlan`, bounds/speeds, `TARGETS`, hit radii, `PLAYFIELD_Z`, `HIT_Z_WINDOW=0.75`, input and scoring are unchanged. `npm test` passed 140/140; `npm run build` succeeded (59 modules; existing large-Rapier-chunk warning); `node scripts/snap.mjs --only wine-target` produced a fresh playing-state capture with `errorCount: 0`; `git diff --check` passed. The generated `artifacts/snap/game-wine-target.png` was inspected and confirms a warmer, clearer target stage. Code commit: `2a11f45`. Native RDD ASSESS of `17deb44..2a11f45` returned medium risk and `reviewDue: false` (`under_budget`); no native review or independent verifier was due. Risk: none — visual scene only; no high-risk Task Size item applies.

L14 (verified T6, 2026-12-17): `src/games/sommelier-challenge/index.js` adds static instanced dark-timber rails, brass inlays and corner studs around the existing responsive memory table; matching, deck, scoring, timing, audio, DOM hooks and layout logic are unchanged. `npm test` passed 140/140; `npm run build` succeeded (59 modules; the existing large-Rapier-chunk warning remains); `node scripts/snap.mjs --only sommelier-challenge` produced fresh level, flip and playing captures with `errorCount: 0`; `git diff --check` passed. The three generated Sommelier captures were visually inspected; the frame/inlay is clear without crowding the card grid. Code commit: `034aca2`. Native RDD ASSESS of `9a51f7d..034aca2` returned medium risk and `reviewDue: false` (`under_budget`); no native review or independent verifier was due. Risk: none — isolated scene presentation only.

L15 (verified T7, 2026-12-17): `src/games/wine-quiz/index.js` adds a tiered display plinth and seats pooled showcase props on its surface; question bank, answers, scoring, timers, difficulty, flow and UI hooks remain unchanged. The T2 shared bottle-label follow-up remains deferred and no label/brand wording was changed. `npm test` passed 140/140; `npm run build` succeeded (59 modules; the existing large-Rapier-chunk warning remains); `node scripts/snap.mjs --only wine-quiz` produced a fresh playing-state capture (score 149 after the snapshot interaction, `errorCount: 0`); `git diff --check` passed. The generated `artifacts/snap/game-wine-quiz.png` was inspected and confirms showcase objects rest on the display plinth. Code commit: `b9fe6bf`. Native RDD ASSESS of `568e8c7..b9fe6bf` returned medium risk and `reviewDue: false` (`under_budget`); no native review or independent verifier was due. Risk: none — isolated scene presentation only.
