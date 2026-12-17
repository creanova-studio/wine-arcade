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
T2 — Shared procedural models and canvas textures; S2,S4-S5; route: parent integration with bounded writer support; commit: `feat(models): add detailed shared wine props and textures`.
T3 — Grape Ninja scene and target readability; S1-S2,S5; route: worker; commit: `feat(grape-ninja): clarify vineyard playfield and targets`.
T4 — La Cosecha scene and catch-zone readability; S1-S2,S5; route: worker; commit: `feat(grape-harvest): enrich warm vineyard scene`.
T5 — Wine Target scene and smooth presentation; S1-S3,S5; route: worker; commit: `feat(wine-target): smooth targets and warm the range`.
T6 — Sommelier scene/card presentation; S1-S2,S5; route: worker; commit: `feat(sommelier): enrich memory table and card faces`.
T7 — El Gran Enólogo scene/display; S1-S2,S5; route: worker; commit: `feat(wine-quiz): ground detailed objects on a display`.
T8 — Visual QA, smoke, performance evidence and project docs; S1-S6; route: parent; commit: `docs(visual): record scene QA and performance evidence`.

## Allowed edit surfaces

- T1: `totemGames/wine-arcade/src/scenes/MenuScene.js`, `totemGames/wine-arcade/src/scenes/menu.test.mjs`, `totemGames/wine-arcade/src/styles/ui.css`, `totemGames/wine-arcade/src/objects/textures.js` (menu-specific builders only).
- T2: `totemGames/wine-arcade/src/objects/models.js`, `totemGames/wine-arcade/src/objects/textures.js`, and focused tests under `totemGames/wine-arcade/src/objects/` only if a pure contract is added.
- T3: `totemGames/wine-arcade/src/games/grape-ninja/index.js`, `totemGames/wine-arcade/src/games/grape-ninja/logic.test.mjs` only if required for a new pure rule.
- T4: `totemGames/wine-arcade/src/games/grape-harvest/index.js`, `totemGames/wine-arcade/src/games/grape-harvest/logic.test.mjs` only if required for a new pure rule.
- T5: `totemGames/wine-arcade/src/games/wine-target/index.js`, `totemGames/wine-arcade/src/games/wine-target/logic.js`, `totemGames/wine-arcade/src/games/wine-target/wine-target.test.mjs`.
- T6: `totemGames/wine-arcade/src/games/sommelier-challenge/index.js`, `totemGames/wine-arcade/src/games/sommelier-challenge/logic.test.mjs` only if required for a new pure rule.
- T7: `totemGames/wine-arcade/src/games/wine-quiz/index.js`, `totemGames/wine-arcade/src/games/wine-quiz/styles.js`, `totemGames/wine-arcade/src/games/wine-quiz/logic.test.mjs` only if required for a new pure rule.
- T8: `totemGames/wine-arcade/README.md`, `totemGames/wine-arcade/PROJECT_STATE.md`, `totemGames/wine-arcade/IMPLEMENTATION_LOG.md`, `totemGames/wine-arcade/odd/tasks/feria-redesign-responsive.md`, `totemGames/wine-arcade/scripts/smoke.mjs`, `totemGames/wine-arcade/scripts/snap.mjs`, `totemGames/wine-arcade/artifacts/perf/` and `totemGames/wine-arcade/artifacts/responsive/`.

## Log

L1 (verbatim request excerpt, 2026-12-17): "Sos un/a desarrollador/a senior de gráficos web (Three.js) y diseño de interfaces para tótems táctiles. Tenés que mejorar la calidad visual de la plataforma **VINO A RODRÍGUEZ — VIVÍ LA EXPERIENCIA** sin romper nada de lo que ya funciona: pulir el **fondo de la pantalla de inicio**, el **fondo de cada uno de los 5 juegos**, la **legibilidad y el movimiento de los objetivos**, y sobre todo **enriquecer los modelos 3D procedurales** para que dejen de verse como primitivas armadas y pasen a verse detallados y realistas, manteniendo colores vivos y detalles bien separados. Trabajá sobre el repo existente y respetá todo el contrato técnico de este documento. No empieces de cero ni reescribas arquitectura."

L2 (verified visual decision): Baseline `artifacts/snap/menu-hero.png` showed the panorama still reading as a flat painted fair and the ranking DOM panel ghosting its 3D banner. After the menu-only scene/CSS patch, the ranking panel reads cleanly, but the wider panorama still needs richer canvas detail. Extend T1 to the existing menu-specific texture builders in `src/objects/textures.js`; preserve their cached texture definitions and keep this change visual-only.

L3 (verified T1, 2026-12-17): Live-worktree `npm test` → 140/140 passed; `npm run build` → 59 modules transformed and successful, with the existing large-chunk warning; `git diff --check` passed. `node scripts/snap.mjs --only menu` → eight menu captures produced. Read baseline `artifacts/smoke/01-menu.png` and after `artifacts/snap/{menu-hero,attract,records-empty}.png`: hero logo and ranking copy are clear, ranking no longer ghosts the banner in hero, JUGAR is unobstructed, no clipping at 1080×1920; attract dims the ranking intentionally and faintly shows underlying content while the CTA remains legible. The panorama has more cloud/hill/stall depth and material detail but remains painterly; model work and remaining scene units continue the requested realism. Risk: none — no gameplay/session/input contracts changed; visual output was inspected. T1 code commit: `71b5921`.
