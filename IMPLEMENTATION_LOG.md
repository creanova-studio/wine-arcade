# IMPLEMENTATION_LOG

_Registro cronológico de la adaptación de WINE ARCADE a Vino a Rodríguez._

## 2026-12-17 — Base y marca
- Scaffold Vite 8 + Three.js 0.187 + GSAP 3.15 + `@dimforge/rapier3d-compat` 0.21; rama `feature/wine-arcade`.
- Core: utils, Resources, PerformanceManager (4 niveles), PostFX (bloom + OutputPass), SceneManager (PMREM, contexto WebGL), InputManager (Pointer Events, multi-touch, swipe, raycast, fullscreen), AssetManager, StorageManager (IndexedDB/localStorage/fallback), ScoreManager, AudioManager (WAV locales, volúmenes, unlock), UIManager, GameManager (estados boot→menu→tutorial→countdown→playing→results, idle 30 s → attract, `ctx.resources` por sesión).
- Investigación de Vino a Rodríguez y registro verbatim del prompt del usuario (`odd/brand/vino-a-rodriguez-research.md`), referencias en `odd/references/`.
- Assets de marca: `scripts/build-brand-assets.py` (PIL) → `public/assets/brand/logo-vino-a-rodriguez.png`, `sello-feria.png`, `logo-vr.png`, `logo-badge.png`.
- Paleta y texturas de marca + modelos 3D nuevos (varietales, queso, chocolate, fiambre, tabla, aroma, corcho dorado) y etiquetas ficticias.
- Registro de estaciones (`src/games/index.js`) con títulos y textos adaptados (voseo).

## 2026-12-17 — Configuración de agentes en paralelo
- Diagnóstico: `gentle-ai-worker` solo admitía superficies `.txt` porque la preparación del repositorio de la sesión fallaba (`C:/projects-00` sin git).
- Correcciones: `git init` en `C:/projects-00` (sin commits, solo binding), política background-subagents=on (proyecto + global). RDD: off en el cwd de sesión.
- 9 workers `gentle-ai-worker` lanzados en background: TA4–TA10b.

## 2026-12-17 — Entregas de los workers
| Tarea | Resultado | Tests |
| --- | --- | --- |
| TA4 Grape Ninja — Desafío de la Vendimia | `logic.js` + `index.js` | 16/16 |
| TA5 La Cosecha Perfecta — Vendimia Challenge | `logic.js` + `index.js` (Rapier) | 10/10 |
| TA6 Wine Target — Puntería de Bodega | `logic.js` + `index.js` (Rapier) | 16/16 |
| TA7 Sommelier Challenge — Memoria del Vino | `logic.js` + `index.js` | 13/13 |
| TA8a Banco de preguntas | `src/data/questions.json` (110) + `questions.test.mjs` | 13/13 |
| TA8b El Gran Enólogo — Trivia Vino a Rodríguez | `logic.js` + `index.js` + `styles.js` | 15/15 |
| TA9 Identidad sonora de feria | `scripts/generate-audio.mjs` + 27 WAV + `audio.test.mjs` | 4/4 |
| TA10a Menú 3D | `src/scenes/MenuScene.js` + `menuLogic.js` + `menu.test.mjs` | 7/7 |
| TA10b CSS de marca | `src/styles/main.css` + `src/styles/ui.css` | n/a (revisión de clases) |

## 2026-12-17 — Integración (parent)
- Añadido `ctx.resources` (instancia `Resources` por sesión, dispuesta al salir) — requerido por el contrato y los workers.
- Corregido `grape-harvest`: usaba `RAPIER.__waReady = true` (falla en objeto no extensible); ahora bandera local `rapierReady`.
- `vite.config.js`: eliminado `manualChunks` en forma objeto (no soportado por Vite 8/rolldown).
- Textos de marca en `index.html`, `index.html` boot, `ScoreManager.congratsMessage`, `UIManager`, `GameManager` (títulos completos de estación, toasts, confirmación).
- `scripts/smoke.mjs`: smoke de producción por CDP con Chrome headless (1080×1920): boot→menú, récords, sonido, attract, 5 juegos con input sintético, resultados, persistencia, volver a jugar, chequeo de errores internos/consola/excepciones + capturas en `artifacts/smoke/`.
- `npm test`: 90/90 OK.
- `npx vite build`: OK (dist/ generado; index 796 kB / gzip 217 kB; rapier 4,3 MB lazy; quiz 62 kB con banco JSON).

## Pendiente al cierre de este log
- Resultado del smoke CDP y correcciones derivadas.
- README final, verificación de capturas, commit final y estado de tareas ODD.

## 2026-12-17 — Smoke, revisión visual y correcciones
- Smoke inicial (`scripts/smoke.mjs`): 38/38 checks OK en Chrome headless 1080×1920 sobre `dist/` (menú, attract, récords, sonido, 5 estaciones, resultados, persistencia, volver a jugar, sin errores).
- Revisión de capturas (`artifacts/smoke/`): detectado menú sobreexpuesto (bloom sobre papeles crema y fondos + luces altas). Correcciones en `src/scenes/MenuScene.js`: intensidades de luces (key 1.05, rims 0.6, heroPoint 5, hemi 0.3), fondos vineyard/feria multiplicados 0x7c7c7c, medallón y disco del sello oscurecidos a tono papel tostado, glow del hero 0.12, props de primer plano movidos detrás de las tarjetas (z 0.55, costados ±3.05/±3.12) para no tapar texto, marco de tarjeta magenta.
- `src/styles/ui.css`: `.menu-tagline-wrap` reubicado (top 398u, tipografías 40u/25u) para no pisar la estación 01; `.menu-attract` con velo degradado y tipografías 56u/28u para leerse sobre las tarjetas.
- `src/games/wine-quiz/styles.js`: `.wq-layer` top 272u para no solaparse con el pill del HUD (Racha).
- `scripts/snap.mjs`: capturas por estado para QA visual (`npm run snap`).
- `package.json`: `test` incluye `scripts/**/*.test.mjs` (audio) → **94/94**; scripts `validate` y `snap`.
- Verificación visual final: menú (logo oficial legible, medallón, sello, tagline, 5 estaciones, footer), attract con velo, Grape Ninja con objetos en vuelo, La Cosecha, Wine Target, Sommelier y El Gran Enólogo (pregunta con objeto 3D + feedback), resultados y récords.
- Documentación final: README.md, PROJECT_STATE.md, IMPLEMENTATION_LOG.md.

## 2026-12-17 — Ronda feria-redesign-responsive + cierre T4 (T1–T9)

### Units
- **T1 — Turn flow + player records**: hero (logo medallion + parallax + single JUGAR) → name entry → stations list; per-turn player (`ScoreManager.setPlayer/getPlayer`), accumulated points across games, results with RÉCORD PERSONAL / PUESTO EN LA ESTACIÓN / PUNTOS ACUMULADOS (prev → total) / PUESTO ACUMULADO / TIEMPO and three actions (VOLVER A JUGAR `.results-replay`, OTRA ESTACIÓN `.results-switch`, TERMINAR `.results-end`); records modal with accumulated player ranking, per-station bests and history with names; HUD shows player. Files: `src/core/{GameManager,ScoreManager,StorageManager}.js`, `src/ui/{UIManager,playerName}.js`, `src/scenes/{MenuScene,menuLogic}.js`, `src/styles/{main,ui}.css`. Tests: `playerRecords.test.mjs` 10, `menu.test.mjs` 14/14.
- **T2 — Global visual polish**: exposure 0.92, bloom defaults 0.3/0.45/0.9, per-game light tuning (grape-ninja, grape-harvest, sommelier, wine-quiz), vivid palette in `textures.js` (magenta #B3123F, oro #E0A93F, etc.), richer materials/geometry in `models.js`. Files: `src/core/SceneManager.js`, `src/effects/PostFX.js`, `src/objects/{textures,models}.js`, `src/games/{grape-ninja,grape-harvest,sommelier-challenge,wine-quiz}/index.js`.
- **T3 — Wine Target clarity**: single z=0 playfield plane, grounded mounts (backplate for diana/dorado, plinth for botella/barrica/racimo), dark stage board + gold frame, receded fogged backdrop with no target silhouettes, reticle at playfield z. Files: `src/games/wine-target/{index,logic}.js`, `wine-target.test.mjs` (19 tests).
- **T4 (turn-records) — folded into T9**: smoke/snap integration, docs and visual review for the turn flow and records (see evidence below).
- **T5 — Game entry + smoke**: fixed "no está entrando al juego" (entrance tween moved name-entry/tutorial card so early touches hit the wrong control → opacity+scale only; idle reset could fire while naming → `_checkIdle` skips `_naming`); smoke starts games by real touch on the 3D station card and taps tutorial; CDP timeouts; `SMOKE_ONLY` filter. Files: `src/scenes/{MenuScene,menuLogic}.js`, `src/core/GameManager.js`, `scripts/{smoke,snap}.mjs`. Wine-quiz `finishRun` now shows results; the reported "finishRun no muestra resultados" issue did not reproduce in the final smoke (wine-quiz results check passed).
- **T6 — Windows-style on-screen keyboard**: `playerName.js` QWERTY rows, digits 1–0, Ñ, accent row, Mayús one-shot + double-tap Caps Lock, wide space, borrar, limpiar, LISTO/guest actions; lowercase default; `src/styles/keyboard.css` new (`var(--u)` only); UIManager markup + aria/is-active state. 11 keyboard tests. Smoke types `A` unshifted → expects `a`, clears, double-taps shift, then `A,N,A` → `ANA`.
- **T7 — Menu background redesign**: layered 3D night-feria panorama (sky → moon/rays/haze → far hills → lit vineyard → feria stalls/gazebo → gold arch/banner/lanterns/garlands → anchored cart/barrels/crates/lantern posts → foreground vine clusters), per-layer parallax, frustum-fitted coverage on every aspect, quality-tiered density, stations-view scrim; `menuLogic.js` rules `MENU_MAX_STATION_WIDTH=6.3`, `MENU_MAX_HERO_WIDTH=6.2`, `MENU_STATION_HERO_MAX_WIDTH=2.8`, `backdropCoverScale`; textures `menuSky/menuMoon/menuRay/menuHillsFar/menuHillsNear/menuFeria/menuBanner`; `createLantern`/`createWineCart`; menu cards 2048×427, medallion 1024²; vivid menu DOM CSS in `ui.css`. Files: `src/scenes/{MenuScene,menuLogic,menu.test.mjs}`, `src/objects/{textures,models}.js`, `src/styles/ui.css`.
- **T8 — Responsive + 4K**: `--u = min(100vw/1080, 100dvh/1920)` (1 px at 1080×1920, 2 px at 2160×3840), 100dvh/safe-area, landscape widening caps, quiz column cap; `PerformanceManager` tiers by `maxPixels` (high 8.3 MP/DPR 3, medium 5.6/2, low 3.9/1.5, minimal 2.6/1) + `computePixelRatio`; `SceneManager` resize/DPR/ResizeObserver sync; headless report verified native 4K buffers at 2160×3840 / 3840×2160 and 1920×1080@2× → 3840×2160. Files: `index.html`, `src/styles/{main,ui}.css`, `src/core/{SceneManager,InputManager,PerformanceManager}.js`, `src/games/*/styles.js`.

### T9 verification (fresh, 2026-12-17)
- `npm test`: **125/125** pass (0 fail, ~0.9 s, 17 test files).
- `npm run build`: **OK** — Vite 8.4.4, 57 modules, `dist/` regenerated (~1.0 s; index 849.69 kB / gzip 232.49 kB, CSS 58.10 kB, rapier 4.33 MB lazy chunk).
- `npm run smoke`: **53/53 checks OK**, 0 internal errors, 0 page exceptions, 0 console errors (~6 min, Chrome headless 1080×1920 SwiftShader). New checks cover: hero + JUGAR, JUGAR opens keyboard, lowercase unshifted typing, táctil name = ANA, confirm → stations, player shown in list, real touch on 3D station card starts game, tutorial closes by touch, return to stations keeps same player, tapping another card starts that station, replay, results show player + accumulated total, 707 accumulated across stations, records ranking shows ANA/707, TERMINAR returns to hero and clears player.
- Visual verdict summary: hero/stations rich night-feria panorama with readable cards and footer; Windows keyboard clear and touch-sized; 4K portrait/landscape crisp with full coverage, no side bands and cards not stretched; records/results/quiz/sommelier/grape games vivid and legible; Wine Target target grounded on a dark stage. Minor observation: the orbiting seal can overlap the final letter of the logo at some phases (`01-menu.png`, `05-stations.png`; full word visible in `99-final-menu.png`).
- Scratch cleanup: smoke temp profile is removed in its `finally`; the only verification scratch outside the repo was `$TMPDIR/wine-smoke.log`, no files left inside the worktree.

## 2026-12-17 — Round feria-redesign-responsive T10–T13 (simple keyboard, performance, single-play session, hero ranking)

### S7 — performance (T11)
- **Tier budgets** (`src/core/PerformanceManager.js`): high 8.3 MP / DPR 2 / scale 1 / shadow 1024; medium 4 MP / DPR 1.5 / scale 0.82 / shadow 768; low 2.6 MP / DPR 1 / scale 0.68 / shadow 512; minimal 1.2 MP / DPR 0.75 / scale 0.73 / shadow 256. High keeps the 8.3 MP budget and DPR 2 so native 4K (2160×3840, 3840×2160, 1920×1080@2×) renders 1:1; `artifacts/perf/performance-manager-check.json` records every tier/viewport combination.
- **Adaptive loop** now uses wall-clock frame windows (ignores pauses >1.5 s): downgrade after 2 consecutive windows `<48 fps`, upgrade after 5 consecutive windows `>57 fps` (only after cycle >6), one tier at a time.
- **What changed**: `SceneManager` static shadow map + resize guards + `renderer.info.autoReset=false`; `PostFX` bloom at 0.4× resolution; `MenuScene` lazy card textures, frozen static matrices and Lambert card faces; `models.js` merged geometry per material; per-tier shadow map sizes in all 5 games; CSS without `backdrop-filter`.
- **Measured before/after** (headless Chrome SwiftShader, 1080×1920; software renderer, comparative only, not GPU FPS; `artifacts/perf/{baseline*,after-final-*}.json`):

| Metric | Before | After |
| --- | --- | --- |
| hero fps / avg ms (q0 locked) | 2.5 / 397.61 | 2.7 / 363.90 |
| stations fps / avg ms (q0 locked) | 1.8 / 544.43 | 2.0 / 491.75 |
| grape-ninja fps / avg ms (q0 locked) | 3.2 / 316.66 | 3.8 / 262.82 |
| grape-harvest fps / avg ms (q0 locked) | 4.0 / 251.84 | 4.2 / 239.40 |
| adaptive default: grape-ninja fps / avg ms | 3.2 / 316.66 | 8.1 / 122.84 (downgraded to q3) |
| adaptive default: grape-harvest fps / avg ms | 4.0 / 251.84 | 11.6 / 85.94 (downgraded to q3) |
| q2 fps: hero / stations / ninja / harvest | 4.4 / 3.0 / 7.2 / 8.9 | 4.5 / 3.2 / 7.2 / 8.9 |
| q2 draw calls: hero / stations / ninja / harvest | 216 / 287 / 87 / 68 | 149 / 205 / 60 / 41 |
| geometries: hero / stations / ninja | 76 / 105 / 75 | 58 / 81 / 52 |
| hero render calls / triangles (q0, real after `autoReset=false`) | 1 / 1 reported (reset hid counts) | 163 / 71,888 |

- Note: q2 FPS is software-bound on SwiftShader; the structural savings show up in draw calls (−31% to −42%) and geometries; real GPU FPS must be confirmed on the totem.

### S8 — simple keyboard (T10)
- `playerName.js`: layout reduced to three letter rows (`QWERTYUIOP`, `ASDFGHJKLÑ`, `ZXCVBNM`) plus `ESPACIO · BORRAR · LIMPIAR`; actions `ENTRAR COMO INVITADO` / `LISTO` live below the grid. Letter keys emit UPPERCASE directly (`A,N,A` → `ANA`); `KEY_SHIFT`, `pressKey` and `keyLabel` removed. Hooks kept: `data-key` A–Z, Ñ, `' '`, `backspace`, `clear`, `confirm`. Max 12 chars; empty/symbol-only → `Invitado`. 8 keyboard tests (`playerName.test.mjs`).

### S9 — single-play session rules and flow (T12)
- **StorageManager**: player identity normalized case-insensitively; each player gets one stored result per station (permanent from storage); accumulated total = sum of the single per-station results; duplicate runs are history-only and neither add nor replace; `getPlayerRank`, `getPlayerLeaderboard(Infinity)` and `getFinalSummary` added; legacy records keep their best stored run and are not deleted.
- **ScoreManager + `session.js`**: pure rules (`isStationPlayed`, `stationCardState`, `isTurnComplete`, `resultsPrimaryAction`, `nextAfterResults`, `finalLines`) with no DOM/storage imports; `canPlay`, `getPlayerProgress`, `getPlayerGameResult`, `commitRun` returning `played/total/progress/complete/rank/finalSummary`.
- **GameManager**: `startGame` blocks a station already played by the active player (including direct API calls), rebuilds the station list and toasts `Ya jugaste <title>. Probá con otra estación.`; results handlers route `switch` → stations (same player), `final` → `.final-card`, `end` → hero (clears player); `toMenu({view:'stations'})` keeps the player, hero/attract clears it.
- **UIManager**: results show `.results-progress` (`ESTACIONES JUGADAS x de 5`), primary `.results-switch` (`OTRA ESTACIÓN`, or `VER TOTAL FINAL` + `.results-final` at 5/5) and `.results-end` (`TERMINAR`); `.results-replay` removed. Final summary `.final-card` renders 5 `.final-row`s, player, total, rank, 7-line accessible `finalLines`, `.final-back` (`VER ESTACIONES`) and `.final-end` (`TERMINAR`). Records keep accumulated ranking as the primary block.
- **MenuScene**: played cards show `JUGADO` badge + `TU PUNTAJE <score>` pill and dimmed face, tap blocked; footer chip shows player name, accumulated total and `x/5` progress (gold `COMPLETO` at 5/5).
- Tests: `playerRecords.test.mjs` 19 + `session.test.mjs` 5 = 24 rules tests.

### S10 — hero ranking (T12)
- Hero view has `.menu-ranking` (title `RANKING`) containing `.hero-ranking`, built from `getPlayerLeaderboard(8)` via `rankingRows`; rows show position/name/total, empty state `.hero-ranking-empty` when no records, active player highlighted (`.is-active`), first row `.is-first`, hidden in stations view and dimmed (`.is-dim`) during attract. Scales with `--u`; verified at 1080×1920 and in 4K captures `artifacts/responsive/{3840x2160,2160x3840}-hero-ranking.jpg`.

### Verification and docs (T13)
- `npm test` → **140/140** (11 files, 0 fail, ~0.38 s): playerRecords 19, session 5, menu 18, playerName 8, wine-target 19, grape-harvest 10, grape-ninja 16, sommelier 13, wine-quiz 15, questions 13, audio 4.
- `npm run build` → **OK**, 59 modules transformed, `✓ built in 380ms`; `dist/assets/index-BW9y4FJj.js 867.31 kB (gzip 237.87 kB)`, CSS 64.85 kB (gzip 10.68 kB), rapier lazy 4.33 MB.
- Full `node scripts/smoke.mjs` → **81/81 checks OK**, 0 internal errors, 0 page exceptions, 0 console errors. Promoted/new required checks: `ranking del hero: panel presente y vacío al inicio`, `ranking del hero muestra a ANA con 600 tras el turno`, `ranking del hero: panel con filas ANA 600 y BETO 60 en orden`.
- `node scripts/snap.mjs --only menu` → 8 shots OK (`menu-hero`, `attract`, `name-entry`, `name-entry-typed`, `menu-stations`, `records-empty`, `menu-stations-played`, `final-summary`), no warnings.
- Visual review (1080×1920 snap + smoke + 4K captures): all pass; hero ranking empty and populated states, simple keyboard, stations 0/5 → 4/5 played cards → 5/5 COMPLETO, results with progress + OTRA ESTACIÓN / VER TOTAL FINAL + TERMINAR, final summary, records, all 5 games with HUD player, 4K ranking scaling with no overlap or side bands. Non-blocking observations: translucent ranking panel ghosts the 3D `LA FERIA DEL VINO` banner faintly behind rows; attract dims the ranking behind `¡TOCÁ PARA JUGAR!`.
- **Snap sommelier script fix**: `scripts/snap.mjs` now picks `.sc-level-btn` before the scripted sommelier `finishRun` (the `.sc-layer` picker, z-index 40, otherwise covers `.modal-layer`, z-index 25) and falls back to `toMenu({view:'stations'})` for non-final stations if `.results-switch` is unreachable. Product z-indexes untouched; `menu-stations-played.png` now shows the station list with 4 played cards and the 5th vivid.
- **Wine-target / games unchanged**: T10–T13 changed no game mechanics, rules, scoring or tests; `src/games/wine-target/**` was untouched in this round (19 tests stay green) and the other games only received presentation-level per-tier shadow map sizing. All game logic suites remain unchanged and passing.
- Docs updated: `PROJECT_STATE.md`, `IMPLEMENTATION_LOG.md`, `README.md`, `odd/tasks/feria-redesign-responsive.md` (T10–T13 done, L4–L6).

## 2026-12-18 — Biblioteca 3D (T1–T7) y QA visual de la ronda visual (T8)

### Biblioteca 3D (`odd/tasks/wine-arcade-3d-library-evolution.md`, S1–S7)
- **T1** (`a603e84`): `src/objects/textures.js` suma `buildNormalMap`/`buildAoMap` procedurales, deterministas y cacheados (lineales, tangent-space) para `wood`, `woodLight`, `woodDark`, `barrel`, `cork`, `crate`, `weave`, `stone`, `marble`, `leaf`, `fruit` y `vineyard`, manteniendo `BRAND`, `PALETTE`, `TEXTURE_DEFS`, `buildTexture` y los textos de error en español.
- **T2–T4** (`a4e5878`, `feat(models): enrich model geometry, materials and LOD`): `src/objects/models.js` agrega `getModelDetail`/`setModelDetail` (`high`/`medium`/`low`, default `high`, entrada inválida lanza error), cachés de geometría y material con claves por detalle, `normalTex`/`aoTex` y `relief` (normal+AO en `high`, solo normal en `medium`, bump de color en `low`), `CLUSTER_PROFILES` por varietal (`red`, `white`, `malbec`, `torrontes`, `gold`, `special`, `rotten`), botella con `userData.parts`/`neck` para `createBottleOpening`, `createWineObject(kind, options)` con fallback para desconocidos, `createWineObjectLOD(kind, { distances })` (valida 3 distancias ascendentes no negativas y restaura el detalle global) y el agregado aditivo `cork-gold` en `WINE_OBJECT_KINDS` (17 kinds). `src/objects/models.test.mjs` cubre 15 reglas. Al momento de escribir quedan sin commitear ajustes visuales de seguimiento sobre `a4e5878` en `models.js`: arco/etiqueta y cápsula de botella, materiales de copas, hoja de racimo, corcho/cork-gold, sello de etiqueta; y aroma, queso, chocolate, fiambre, barrica y tabla.
- **T5** (`b3675db`): nuevo `src/objects/animations.js` (ESM puro, determinista con `mulberry32`, sin DOM/canvas/GSAP): `idleSample`/`createIdleMotion`, `impactSample`/`createBounceTween`, `createScheduler`, `createDetachedGrapes`, `createBottleOpening`, `createLiquidPour`, `burstPreset`, `emitCollectBurst`; `animations.test.mjs` 11 tests.
- **T6** (`3867ddd`): nuevo `src/objects/modelLibrary.js`: `createModelLibrary({ loader, resources, autoUnload })` con `register`/`registerGLB`, `load` deduplicado y normalizado (escala/anchor/rotación/sombras/materiales), `create` con `clone(true)` compartiendo geometría/material, `createHybrid` (fallback procedural inmediato + swap al GLB conservando la identidad del grupo y `userData.kind`), `acquire`/`release`/`unload`/`dispose`/`disposeInstance`/`stats` (refcount y liberación exacta de recursos propios), `DETAIL_BY_QUALITY`/`detailForQuality` (`high→high`, `medium→high`, `low→medium`, `minimal→low`; desconocido→`high`) y `createModelLOD` con histéresis; `modelLibrary.test.mjs` 19 tests.
- **Integración de runtime**: `src/core/GameManager.js` (`_syncModelDetail`) llama a `setModelDetail(detailForQuality(qualityTierForLevel(this.perf.level)))` al arrancar y se registra en `this.perf.onApply` para cada cambio de tier; `qualityTierForLevel` se exporta desde `src/core/PerformanceManager.js` (`src/core/modelDetail.test.mjs`, 3 tests). Limitación: los objetos de escena ya construidos conservan el detalle de su construcción.
- **T7 — QA y documentación**: nuevo `scripts/models-gallery.mjs` (+ `scripts/models-gallery/gallery.js`) que renderiza cada kind de `WINE_OBJECT_KINDS` con luz/fondo comunes a `artifacts/models/<kind>.png` (1024×1024; `artifacts/` está en `.gitignore`) y acepta `--only kind,kind,...`; nuevo `scripts/perf-qa.mjs [--all|--only ...|--compare-only]` que escribe `artifacts/perf/comparison.{md,json}`; `scripts/snap.mjs` con flags `--viewport`, `--out`, `--name`, `--format` y `--only hero` (siembra ranking de 8 filas, imprime `hero-metrics` y falla si hay errores de página); `scripts/smoke.mjs` con keep-alive solo del harness durante las capturas lentas en SwiftShader.

### QA visual y rendimiento (`odd/tasks/wine-arcade-visual-model-round.md`, T8, S1–S8)
- `npm test` → **188/188** (15 archivos; nuevos: `models.test.mjs` 15, `animations.test.mjs` 11, `modelLibrary.test.mjs` 19, `modelDetail.test.mjs` 3).
- `npm run build` → Vite 8.4.4, **63 módulos**, ~385–542 ms; JS principal ~933 kB (gzip ~256 kB), CSS 64,85 kB, Rapier 4.334,91 kB; único aviso: el chunk >3000 kB ya existente.
- `npm run smoke` → **81/81** checks OK, 0 errores; el arreglo necesario fue solo del harness de QA (keep-alive durante las capturas lentas en SwiftShader); el temporizador de inactividad y la regla single-play no se tocaron.
- `node scripts/snap.mjs --only all` → **15 capturas**; los cinco `game-*.png` son estados reales de juego con `errorCount: 0` y `grape-ninja`, `grape-harvest`, `wine-target`, `sommelier-challenge`, `wine-quiz` en `state: playing`; las capturas de menú se conservan.
- Capturas hero 4K T8: `artifacts/responsive/3840x2160-hero-ranking-t8.png` (overflow none, canvas 3840×2160, ranking/JUGAR dentro, 0 errores) y `artifacts/responsive/2160x3840-hero-ranking-t8.png` (overflow none, canvas 2160×3840, ranking/JUGAR dentro, 0 errores).
- Galería: `node scripts/models-gallery.mjs` → **17/17** kinds capturados, 0 errores de página.
- Rendimiento (`artifacts/perf/comparison.md`, 1080×1920 headless Chrome SwiftShader, corridas aisladas): los tiers de detalle reducen geometría — hero q0/q1 113.574 tris / 53 texturas → q2 80.868 / 32 → q3 65.128 / 27; estaciones 139.646 / 71 → 99.732 / 47 → 80.248 / 38; los juegos bajan 57–81 % de triángulos de q1 a q2/q3. Draw calls también bajaron contra el baseline pre-ronda (hero 216 → 134, estaciones 287 → 182, grape-ninja 87 → 37, cosecha 68 → 37). Los FPS forzados low/minimal en SwiftShader quedaron por debajo del baseline previo (p. ej. q2 hero 4,4 → 3,6; estaciones 3,0 → 1,9; grape-ninja 7,2 → 5,5; cosecha 8,9 → 5,9) con muestras chicas (estaciones n=2–3, ruido ±20–30 %), mientras que los juegos en calidad automática mejoraron (grape-ninja 3,2 → 3,7; cosecha 4,0 → 5,0). El boot bajo SwiftShader subió (default 9,4 → 13,9 s). Las celdas de calls/triángulos del baseline default/q1 son `n/a*` porque el baseline no tenía `renderer.info` con autoReset: caveat registrado en `comparison.md`.
- Documentación actualizada: `README.md`, `docs/ARCHITECTURE.md`, `PROJECT_STATE.md`, `IMPLEMENTATION_LOG.md` y ambos documentos ODD (T7/T8 con evidencia; commits registrados en git log). Sin residuos de QA en el árbol de trabajo; `artifacts/` está gitignored.

## 2026-12-19 — Ranking por juego y limpieza de producción

### Ranking por juego (`odd/tasks/wine-arcade-ranking-por-juego.md`, S1)
- **Datos y helpers** (`a984784`): `StorageManager.getGameRank(gameId, playerName, limit)` y `ScoreManager.getGameRank(gameId, limit)` exponen posición/puntaje del jugador en el tablero por juego (`getGameLeaderboard(gameId, limit)` = mejor puntaje por jugador en esa estación, ordenado por score); `menuLogic.resolveRankingGame(games, gameId)` resuelve la estación seleccionada (fallback a la primera o `null`); `rankingRows` acepta `total ?? score`; `GAMES` suma `shortTitle` aditivo (`Grape Ninja`, `La Cosecha`, `Wine Target`, `Sommelier`, `El Gran Enólogo`); `GameManager.onRecords` pasa `boards` con `getGameLeaderboard(g.id, 5)`. El total acumulado por jugador y `getPlayerLeaderboard` se conservan para el resumen final y compatibilidad.
- **UI** (`a984784`): `.menu-ranking` agrega 5 `button.menu-ranking-tab[data-game-id]` con `shortTitle`, por defecto `grape-ninja`, con `is-selected` y `aria-pressed`; `.hero-ranking-row` muestra `getGameLeaderboard(selectedId, 8)`. RÉCORDS renderiza un `.records-game-block` por juego con top-5 en `.record-row.player-row` y `#records-total` muestra el mejor puntaje individual de una partida (`MEJOR PUNTAJE EN UNA PARTIDA`), conservando el historial reciente.
- **QA** (`4984a2b`, `056cf9e`): `scripts/smoke.mjs` y `scripts/snap.mjs` verifican pestañas, selección y ranking por juego; `node scripts/snap.mjs --only hero` siembra 8 puntajes de `grape-ninja` por la API pública de storage y reporta `tabs` + `selectedGame` (captura con pestañas + 8 filas inspeccionada); `--only menu` capturado e inspeccionado. `npm run smoke`: corrida inicial **82/83**; se corrigió el valor de `#records-total` (mejor puntaje individual) y la aserción que lo lee de `#records-total b` → **83/83** checks OK.
- `npm test` → **200/200** (15 archivos; `playerRecords.test.mjs` 22, `menu.test.mjs` 20); `npm run build` → 63 módulos. Documentación ODD registrada en `056cf9e`.

### Limpieza de producción (`2a2b8bc`, `chore(prod)`)
- `src/scenes/MenuScene.js`: imports sin uso removidos y `SPARKLE_BURST` hoisteado para reutilizar las opciones del burst de partículas.
- `src/ui/UIManager.js`: escrituras DOM del timer del HUD (porcentaje `scaleX` y clase `urgent`) cacheadas y aplicadas solo cuando cambian.
- `src/games/grape-harvest/index.js`, `wine-quiz/index.js`, `sommelier-challenge/index.js`: objetos HUD reutilizados y `spawnPlan` evaluado solo cuando corresponde spawnear.
- `src/core/InputManager.js`: scratch `_planeNdc` para `toPlane`; `src/effects/SliceTrail.js`: reutiliza el punto más viejo al llenarse (sin asignación por movimiento); `src/objects/models.js`: comentario corregido a 17 kinds; `src/games/wine-target/index.js`: import sin uso removido.
- `scripts/build-brand-assets.py`: generador legacy que ahora protege `logo-vino-a-rodriguez.png` salvo `--force` y ya no genera `logo-badge.png`. Eliminados `public/assets/brand/logo-badge.png` (sin uso) e `ig-avatar-raw.jpg` (163 bytes con error JSON de proveedor).
- `index.html`: viewport con `maximum-scale=1, user-scalable=no`; `package.json`: script `"check": "npm test && npm run build"`.
- Verificación: `npm test` → **200/200**; `npm run check` → pasado; `npm run build` → 63 módulos, ~0,9 s (JS principal ~956 kB / gzip ~262 kB, CSS 66,28 kB / gzip 10,90 kB, Rapier 4.334,91 kB / gzip 1.669,90 kB; único aviso: chunk >3000 kB preexistente de Rapier); carga de assets de `dist/` con base relativa verificada. `dist/` está en `.gitignore` y se sirve con `npm run preview` en http://127.0.0.1:4173/.
- Pendiente: el re-run final de `npm run smoke` y `snap --only all` lanzado por el parent después de `2a2b8bc` está en curso; resultado a confirmar por el parent.
