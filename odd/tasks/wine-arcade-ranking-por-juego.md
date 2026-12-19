# Wine Arcade — ranking por juego

Feature: cambiar el ranking de un acumulado global por jugador a **rankings por juego** (uno por estación) en el menú principal y en la pantalla de RÉCORDS, conservando el acumulado solo como dato interno/histórico. Branch: `feature/wine-arcade`; runner: `npm test` + `npm run build`; QA: `scripts/snap.mjs`, `scripts/smoke.mjs`.

## Specs

S1 — "Que el ranking sea por juego" (2026-12-18). El ranking visible (hero del menú y RÉCORDS) muestra el mejor puntaje por jugador en cada uno de los cinco juegos; el menú permite elegir el juego con pestañas. Conservar reglas, sesión de un solo juego jugado, hooks DOM base (`.menu-ranking`, `.hero-ranking`, `.hero-ranking-row/-pos/-name/-total/-empty`, `.records-card`, `.record-row.player-row`), contratos exportados y compatibilidad con datos guardados (sin migración destructiva).

## Tasks

T1 — Datos y helpers: `StorageManager`/`ScoreManager` exponen leaderboard por juego y rango del jugador por juego; `menuLogic` acepta entradas `score|total` y resuelve juego seleccionado; tests puros actualizados/nuevos. Ruta: writer sobre `src/core/StorageManager.js`, `src/core/ScoreManager.js`, `src/scenes/menuLogic.js`, `src/scenes/menu.test.mjs`, `src/core/playerRecords.test.mjs`. Commit: `feat(ranking): expose per-game leaderboard helpers`. **Hecho** (`a984784`; el commit agrupó T1 y T2 como `feat(ranking): per-game leaderboards in hero and records`).
T2 — UI: pestañas de estación por juego en `.menu-ranking` con selección y filas del ranking por juego; RÉCORDS muestra un ranking por juego; `GameManager` pasa los tableros; estilos; `shortTitle` en GAMES. Ruta: writer sobre `src/scenes/MenuScene.js`, `src/ui/UIManager.js`, `src/core/GameManager.js`, `src/styles/ui.css`, `src/games/index.js`. Commit: `feat(ui): per-game rankings in hero and records`. **Hecho** (`a984784`).
T3 — QA scripts alineados: `scripts/smoke.mjs` y `scripts/snap.mjs` verifican pestañas y ranking por juego (ANA 120 en grape-ninja, BETO 60 debajo; elegir otra estación muestra su tabla). Ruta: writer sobre `scripts/smoke.mjs`, `scripts/snap.mjs`. Commit: `test(qa): assert per-game rankings`. **Hecho** (`4984a2b`, `test(qa): assert per-game rankings and single-run records total`).
T4 — Build, capturas, verificación y docs. Ruta: parent. Commits: `2a2b8bc` (limpieza prod), `cc6bff4` (docs). **Status: done**; re-run final de `npm run smoke` (83/83) y `snap --only all` (15 capturas, `errorCount: 0`) posterior a `2a2b8bc` verificado.

## Allowed edit surfaces

- T1: `src/core/StorageManager.js`, `src/core/ScoreManager.js`, `src/scenes/menuLogic.js`, `src/scenes/menu.test.mjs`, `src/core/playerRecords.test.mjs`.
- T2: `src/scenes/MenuScene.js`, `src/ui/UIManager.js`, `src/core/GameManager.js`, `src/styles/ui.css`, `src/games/index.js`.
- T3: `scripts/smoke.mjs`, `scripts/snap.mjs`.
- T4: `odd/tasks/wine-arcade-ranking-por-juego.md`, `PROJECT_STATE.md`, `IMPLEMENTATION_LOG.md`.

## Log

L1 (verbatim, 2026-12-18): "Que el ranking sea por juego"

L2 (verified T1–T4, 2026-12-19): T1–T2 implemented: `shortTitle` in GAMES, `rankingRows` reads `total ?? score`, `resolveRankingGame`, `StorageManager.getGameRank`/`ScoreManager.getGameRank`, hero `.menu-ranking-tabs` (5 `button.menu-ranking-tab`, default `grape-ninja`) rendering `getGameLeaderboard(selectedId, 8)`, RÉCORDS one `.records-game-block` per game with top-5 per-game rows and `#records-total` showing the best single-run score (`Math.max` of bests); `onRecords` passes per-game boards. `npm test` 200/200 pass; `npm run build` 63 modules. QA: `node scripts/snap.mjs --only hero` seeded 8 grape-ninja scores and `--only menu` captured; inspected hero (tabs + 8 rows) and records (5 game blocks ANA 120). `npm run smoke` 83/83 after fixing the `#records-total` best-score value and the assertion reading it from `#records-total b` (initial run 82/83). Commits: `feat(ranking): per-game leaderboards in hero and records`, `test(qa): assert per-game rankings and single-run records total`.

L3 (verified evidence, 2026-12-19):
- Ranking por juego: `npm test` → **200/200** (15 archivos; `playerRecords.test.mjs` 22 y `menu.test.mjs` 20); `npm run build` → 63 módulos (~0,9 s). `node scripts/snap.mjs --only hero` (8 puntajes de `grape-ninja` sembrados por la API pública de storage) y `--only menu` capturados e inspeccionados: pestañas + 8 filas en el hero, 5 bloques por juego en RÉCORDS con ANA 120 y `#records-total` = 120 (`MEJOR PUNTAJE EN UNA PARTIDA`). `npm run smoke` → **83/83** tras corregir el valor de `#records-total` (mejor puntaje individual) y la aserción que lo lee de `#records-total b`; corrida inicial **82/83**. Commits: `a984784` (T1–T2), `4984a2b` (T3), `056cf9e` (docs ODD).
- Limpieza de producción (`2a2b8bc`): `npm test` 200/200; `npm run check` (`npm test && npm run build`) pasado; `npm run build` 63 módulos, ~0,9 s (JS principal ~956 kB / gzip ~262 kB, CSS 66,28 kB / gzip 10,90 kB, Rapier 4.334,91 kB / gzip 1.669,90 kB; único aviso: chunk >3000 kB preexistente de Rapier); carga de assets de `dist/` con base relativa verificada; `dist/` gitignored y servido por `npm run preview` en http://127.0.0.1:4173/.
- Verificado: re-run final de `npm run smoke` → **83/83 checks OK** y `snap --only all` → 15 capturas, los cinco juegos en `state: playing` con `errorCount: 0` (job-6 sobre `2a2b8bc` + docs).
