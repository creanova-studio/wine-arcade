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
