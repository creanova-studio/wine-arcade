# PROJECT_STATE — VINO A RODRÍGUEZ — VIVÍ LA EXPERIENCIA

_Actualizado: 2026-12-17 (sesión one-shot persistente)._

## Resumen
Adaptación integral de la plataforma táctil WINE ARCADE a la marca **Vino a Rodríguez** (General Rodríguez, Buenos Aires): tótem vertical 1080×1920, cinco estaciones de juego 3D con Three.js, identidad visual y sonora propias de la marca, persistencia local y modo tótem/attract.

- Proyecto: `C:/projects-00/totemGames/wine-arcade` (repo git, rama `feature/wine-arcade`).
- Nombre de la experiencia: **VINO A RODRÍGUEZ — VIVÍ LA EXPERIENCIA**.
- Eslogan: "Sabemos de vino porque lo vivimos".

## Módulos terminados
| Área | Estado | Evidencia |
| --- | --- | --- |
| Assets de marca (`public/assets/brand/`) | listo | `scripts/build-brand-assets.py` → logo oficial, sello, monograma VR, badge (PNG transparentes) |
| Paleta + texturas procedurales (`src/objects/textures.js`) | listo | magenta #90143B, bordó #5E0E27, borgoña #3A0A1A, arena #D6B77A, oro #C9A45C, crema #F7EFE1, beige #E8D9BE, viñedo #547A46; etiquetas ficticias, dorso VR, papel crema, viñedo con guirnaldas, mural de feria |
| Biblioteca 3D (`src/objects/models.js`) | listo | 16 kinds de marca (botellas, copas, racimos tintos/blancos/Malbec/Torrontés, barrica, corcho, etiqueta, aromas, queso, chocolate, fiambre, tabla) + corcho dorado, canasta, dianas, frutas, crate, vine post |
| Core runtime y servicios (`src/core/*`) | listo | SceneManager (WebGLRenderer, PMREM, bloom, pérdida de contexto), InputManager (Pointer Events, multi-touch, swipe, raycast, fullscreen), PerformanceManager (4 niveles adaptativos), AudioManager (música/SFX WAV locales, volúmenes, unlock), StorageManager (IndexedDB + LocalStorage + fallback), ScoreManager, AssetManager, Resources |
| UI (`src/ui/UIManager.js` + `src/styles/main.css`, `ui.css`) | listo | HUD, banners, flash, tutorial con demos CSS, cuenta regresiva, confirmación, resultados con confeti, panel de récords, loading; CSS de marca (2.387 líneas) |
| Menú 3D (`src/scenes/MenuScene.js`, `menuLogic.js`) | listo | Logo PNG oficial levitando sobre medallón crema, sello de la feria orbitando, monograma VR, parallax de 5 capas, 5 estaciones 3D con ilustraciones, transición cinematográfica, modo attract (30 s), overlay DOM con récords/sonido/JUGAR |
| Grape Ninja — Desafío de la Vendimia (`src/games/grape-ninja/`) | listo | 16/16 tests; cortes multi-touch, mitades preconstruidas, corcho dorado, podridos/barricas, combos, 60 s / 3 vidas |
| La Cosecha Perfecta — Vendimia Challenge (`src/games/grape-harvest/`) | listo | 10/10 tests; Rapier (cuerpos, canasta kinemática, rebotes), rampa de dificultad, buenos vs malos diferenciados |
| Wine Target — Puntería de Bodega (`src/games/wine-target/`) | listo | 16/16 tests; bodega 3D, lanzador de corchos con Rapier, 5 objetivos con movimiento, tiro perfecto, racha, precisión |
| Sommelier Challenge — Memoria del Vino (`src/games/sommelier-challenge/`) | listo | 13/13 tests; grilla 3D con flip real, 4 niveles (6/8/10/12 parejas), 16 kinds de marca, bonus de velocidad/perfecto |
| El Gran Enólogo — Trivia Vino a Rodríguez (`src/games/wine-quiz/` + `src/data/questions.json`) | listo | 15/15 + 13/13 tests; 110 preguntas (11 categorías × 10, 3 dificultades, 42 visuales 3D), 75 s, racha, bonus de rapidez |
| Identidad sonora (`scripts/generate-audio.mjs` + `public/assets/audio/`) | listo | 27 WAV originales sintetizados (6 loops musicales + 21 SFX), 7,05 MB; 4/4 tests |
| Tests y build | listo | `npm test` 94/94; `vite build` OK (`dist/`); `npm run smoke` 38/38 en Chrome headless 1080×1920; capturas en `artifacts/smoke/` y `artifacts/snap/` |
| Documentación | README.md + IMPLEMENTATION_LOG.md + docs/ARCHITECTURE.md + odd/ | este archivo |

## Decisiones y datos de marca usados
- Investigación en `odd/brand/vino-a-rodriguez-research.md` (web archivada, prensa, póster oficial 6.ª edición, IG/Facebook).
- Logotipo: lockup script "Vino A Rodríguez" + sello circular "La Feria de la Cultura del Vino" + monograma VR, extraídos del póster oficial y del avatar (PNG transparentes), sin deformación ni logos alternativos.
- Etiquetas ficticias: ENCUENTRO (tinto), LA VENDIMIA (blanco), SELLO DE LA FERIA (gran reserva), VINO AL MERCADO, VINO LA MORFI. Sin marcas comerciales reales.
- Banco de preguntas: hechos verificables; datos de bodegas reales limitados a hechos públicos amplios (Colomé→Salta, Trapiche→Maipú/Mendoza, Bianchi→San Rafael/Mendoza); preguntas de marca (General Rodríguez, feria, origen, eslogan, actividades).

## Estado del entorno (correcciones aplicadas)
- La sesión corría en `C:/projects-00` (sin git): el escritor `gentle-ai-worker` fallaba la preparación del repositorio para archivos de código. Se inicializó git en `C:/projects-00` (sin commits) para habilitar el binding de la sesión; el proyecto real es `totemGames/wine-arcade`.
- Política de subagentes en background activada: `C:/projects-00/.pi/gentle-ai/background-subagents.json` y `~/.gentle-ai/background-subagents.json` (`{"schema":"gentle-pi.background-subagents/v1","policy":"on"}`).
- Pendiente de entorno (no bloquea el producto): `gentle-ai doctor` marca `opencode`/`gemini`/`code` fuera del PATH y 3 copias de `engram`.

## Errores conocidos / límites reales
- `@dimforge/rapier3d-compat` pesa ~4,3 MB en su chunk (carga diferida solo en La Cosecha y Wine Target). En el tótem es local, sin red.
- La música se valida por estructura/niveles (RMS, picos, empalme de loop), no por escucha subjetiva.
- El smoke headless usa SwiftShader (sin GPU): valida arranque, estados, interacción y errores, no FPS reales; los FPS deben confirmarse en el tótem.
- `vite.config.js` sin `manualChunks` (Vite 8/rolldown no soporta la forma objeto).
- El smoke headless tarda ~90 s (SwiftShader); no mide FPS reales.

## Cómo continuar
1. `npm test` → 94/94.
2. `npm run build` → `dist/`.
3. `npm run smoke` → recorre menú, attract, récords, los 5 juegos, resultados y volver a jugar; capturas en `artifacts/smoke/`.
4. `npm run dev` (5173) o `npm run preview` (4173).
5. Tareas ODD: `odd/tasks/vino-a-rodriguez.md` (TA1–TA13) y `odd/tasks/wine-arcade.md`.

## Cierre (2026-12-17)
- Ajustes visuales post-smoke: menú sin sobreexposición (luces, fondos, medallón, glow), tagline reubicado, props de primer plano detrás de las tarjetas, attract con velo legible, `.wq-layer` sin solape con el HUD.
- `npm test` → 94/94 (incluye audio). `npm run smoke` → 38/38 tras los ajustes. `dist/` regenerado.
- Todo commiteado en la rama `feature/wine-arcade`.
