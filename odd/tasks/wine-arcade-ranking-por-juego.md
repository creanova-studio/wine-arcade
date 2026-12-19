# Wine Arcade — ranking por juego

Feature: cambiar el ranking de un acumulado global por jugador a **rankings por juego** (uno por estación) en el menú principal y en la pantalla de RÉCORDS, conservando el acumulado solo como dato interno/histórico. Branch: `feature/wine-arcade`; runner: `npm test` + `npm run build`; QA: `scripts/snap.mjs`, `scripts/smoke.mjs`.

## Specs

S1 — "Que el ranking sea por juego" (2026-12-18). El ranking visible (hero del menú y RÉCORDS) muestra el mejor puntaje por jugador en cada uno de los cinco juegos; el menú permite elegir el juego con pestañas. Conservar reglas, sesión de un solo juego jugado, hooks DOM base (`.menu-ranking`, `.hero-ranking`, `.hero-ranking-row/-pos/-name/-total/-empty`, `.records-card`, `.record-row.player-row`), contratos exportados y compatibilidad con datos guardados (sin migración destructiva).

## Tasks

T1 — Datos y helpers: `StorageManager`/`ScoreManager` exponen leaderboard por juego y rango del jugador por juego; `menuLogic` acepta entradas `score|total` y resuelve juego seleccionado; tests puros actualizados/nuevos. Ruta: writer sobre `src/core/StorageManager.js`, `src/core/ScoreManager.js`, `src/scenes/menuLogic.js`, `src/scenes/menu.test.mjs`, `src/core/playerRecords.test.mjs`. Commit: `feat(ranking): expose per-game leaderboard helpers`.
T2 — UI: pestañas de estación por juego en `.menu-ranking` con selección y filas del ranking por juego; RÉCORDS muestra un ranking por juego; `GameManager` pasa los tableros; estilos; `shortTitle` en GAMES. Ruta: writer sobre `src/scenes/MenuScene.js`, `src/ui/UIManager.js`, `src/core/GameManager.js`, `src/styles/ui.css`, `src/games/index.js`. Commit: `feat(ui): per-game rankings in hero and records`.
T3 — QA scripts alineados: `scripts/smoke.mjs` y `scripts/snap.mjs` verifican pestañas y ranking por juego (ANA 120 en grape-ninja, BETO 60 debajo; elegir otra estación muestra su tabla). Ruta: writer sobre `scripts/smoke.mjs`, `scripts/snap.mjs`. Commit: `test(qa): assert per-game rankings`.
T4 — Build, capturas, verificación y docs. Ruta: parent. Commit: `docs(ranking): record per-game ranking change`.

## Allowed edit surfaces

- T1: `src/core/StorageManager.js`, `src/core/ScoreManager.js`, `src/scenes/menuLogic.js`, `src/scenes/menu.test.mjs`, `src/core/playerRecords.test.mjs`.
- T2: `src/scenes/MenuScene.js`, `src/ui/UIManager.js`, `src/core/GameManager.js`, `src/styles/ui.css`, `src/games/index.js`.
- T3: `scripts/smoke.mjs`, `scripts/snap.mjs`.
- T4: `odd/tasks/wine-arcade-ranking-por-juego.md`, `PROJECT_STATE.md`, `IMPLEMENTATION_LOG.md`.

## Log

L1 (verbatim, 2026-12-18): "Que el ranking sea por juego"

L2 (verified T1–T4, 2026-12-19): T1–T2 implemented: `shortTitle` in GAMES, `rankingRows` reads `total ?? score`, `resolveRankingGame`, `StorageManager.getGameRank`/`ScoreManager.getGameRank`, hero `.menu-ranking-tabs` (5 `button.menu-ranking-tab`, default `grape-ninja`) rendering `getGameLeaderboard(selectedId, 8)`, RÉCORDS one `.records-game-block` per game with top-5 per-game rows and `#records-total` showing the best single-run score (`Math.max` of bests); `onRecords` passes per-game boards. `npm test` 200/200 pass; `npm run build` 63 modules. QA: `node scripts/snap.mjs --only hero` seeded 8 grape-ninja scores and `--only menu` captured; inspected hero (tabs + 8 rows) and records (5 game blocks ANA 120). `npm run smoke` 83/83 after fixing the `#records-total` best-score value and the assertion reading it from `#records-total b` (initial run 82/83). Commits: `feat(ranking): per-game leaderboards in hero and records`, `test(qa): assert per-game rankings and single-run records total`.
