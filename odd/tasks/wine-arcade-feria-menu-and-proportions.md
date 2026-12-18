# Wine Arcade — feria menu backdrop, logo, model proportions, scene backdrops

Feature: bring back the wine-stall feria backdrop on the main menu (elevated), make the hero logo lettering stand out, fix 3D model proportions (wine barrels read too small), and restyle each of the five game backdrops. Branch: `feature/wine-arcade`; test runner: `npm test` + `npm run build`; visual proof: `node scripts/snap.mjs` and `node scripts/models-gallery.mjs` into gitignored `artifacts/`.

## Specs

S1 — "Rediseña el fondo del menu principal como estaba antes con los puestos de vinos, etc. pero mas estetico."
S2 — "El logo que se note mas las letras."
S3 — "En los modelos 3d fijate que todo sea proporcional, los barriles de vino se ven muy chicos."
S4 — "fijate el fondo de cada juego que quede todo mas estetico"
S5 — Preserve every existing game rule, score rule, brand copy string, DOM hook/class, exported signature, texture name/cache contract, draw-call budget and quality-tier wiring from the previous rounds (`odd/tasks/wine-arcade-visual-model-round.md` S5, `odd/tasks/wine-arcade-3d-library-evolution.md` contracts). Implement deterministically, no `Math.random` in `src/objects/`, no new dependencies.

## Tasks

T1 — Model proportions: enlarge wine barrels to read properly next to bottles/crates/cart, audit principal model dimensions for proportionality, update intentional dimension assertions in `src/objects/models.test.mjs`; route: bounded writer on `src/objects/models.js`; commit: `feat(models): reproportion barrels and corkscrew`; **Status: done.**
T2 — Main menu: restore the feria wine stalls backdrop (`menuFeriaTexture` still exists in `src/objects/textures.js`), elevate it (layering, lighting, depth, dust/glow), add front props/anchoring so it reads richer than the old mural; raise logo letter visibility in the hero (contrast against the medallion, size/weight, rim/glow); route: bounded writer on `src/scenes/MenuScene.js`, `src/objects/textures.js` (menu texture builders only), `src/styles/ui.css` (menu block), `src/scenes/menuLogic.js` + `src/scenes/menu.test.mjs` only if a pure helper changes; commit: `feat(menu): restore feria stalls backdrop and brighten logo`.
T3 — Grape Ninja backdrop restyle; route: bounded writer on `src/games/grape-ninja/index.js`; commit: `feat(grape-ninja): enrich vineyard backdrop`.
T4 — La Cosecha backdrop restyle; route: bounded writer on `src/games/grape-harvest/index.js`; commit: `feat(grape-harvest): enrich harvest backdrop`.
T5 — Wine Target backdrop restyle; route: bounded writer on `src/games/wine-target/index.js`; commit: `feat(wine-target): enrich target hall backdrop`.
T6 — Sommelier Challenge backdrop restyle; route: bounded writer on `src/games/sommelier-challenge/index.js`; commit: `feat(sommelier): enrich tasting table backdrop`.
T7 — El Gran Enólogo (Wine Quiz) backdrop restyle; route: bounded writer on `src/games/wine-quiz/index.js` (+`styles.js` only for local presentation); commit: `feat(wine-quiz): enrich showcase backdrop`.
T8 — QA evidence (tests, build, smoke, snapshots, 4K hero, gallery) and docs; route: parent + docs agent; commit: `docs(visual): record feria menu and backdrop refresh`.

## Allowed edit surfaces

- T1: `src/objects/models.js`, `src/objects/models.test.mjs`.
- T2: `src/scenes/MenuScene.js`, `src/objects/textures.js` (menu texture builders only: `menuSky`, `menuMoon`, `menuRay`, `menuHillsFar`, `menuHillsNear`, `menuFeria`, `menuBanner`, and menu-only helpers), `src/styles/ui.css`, `src/scenes/menuLogic.js`, `src/scenes/menu.test.mjs`, `public/assets/brand/` (logo asset only).
- T3: `src/games/grape-ninja/index.js`.
- T4: `src/games/grape-harvest/index.js`.
- T5: `src/games/wine-target/index.js`.
- T6: `src/games/sommelier-challenge/index.js`, `src/games/sommelier-challenge/styles.js` if present.
- T7: `src/games/wine-quiz/index.js`, `src/games/wine-quiz/styles.js`.
- T8: `PROJECT_STATE.md`, `IMPLEMENTATION_LOG.md`, `README.md`, `docs/ARCHITECTURE.md`, `odd/tasks/wine-arcade-visual-model-round.md`, `scripts/snap.mjs`, `scripts/models-gallery.mjs`.

## Log

L1 (verbatim user request, 2026-12-18): "Rediseña el fondo del menu principal como estaba antes con los puestos de vinos, etc. pero mas estetico. El logo que se note mas las letras. En los modelos 3d fijate que todo sea proporcional, los barriles de vino se ven muy chicos. fijate el fondo de cada juego que quede todo mas estetico"

L2 (verified T1, 2026-12-18): Barrel resized to 2.35 tall / 1.08 max radius (was 1.6 / 0.77) with reproportioned chimes, four hoops, copper tap, inset `withTop` lid/bung and open interior; corkscrew helix extended to 1.394 tall; other principal models audited and left as-is (already proportional or numerically pinned). `npm test` 189/189 pass; `npm run build` 63 modules; `node scripts/models-gallery.mjs` 17/17 kinds, page errors 0; re-inspected `artifacts/models/barrel.png`. Commit `feat(models): reproportion barrels and corkscrew`.
