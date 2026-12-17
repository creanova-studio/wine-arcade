# VINO A RODRÍGUEZ — VIVÍ LA EXPERIENCIA

Sala arcade del vino para **tótem táctil vertical de 42" (1080×1920, 9:16)**, inspirada en la identidad, la historia y el universo de marca de **Vino a Rodríguez** (General Rodríguez, Buenos Aires).

> "Sabemos de vino porque lo vivimos."

La experiencia reúne **cinco estaciones de juego 3D** con escenarios, objetos, etiquetas, sonidos y textos propios de la marca, manteniendo intacta la mecánica de cada juego.

---

## Las cinco estaciones

| # | Estación | Mecánica | Duración |
| --- | --- | --- | --- |
| 1 | **Grape Ninja — Desafío de la Vendimia** | Deslizá el dedo y cortá racimos tintos/blancos, frutas y el corcho dorado (50). Evitá racimos podridos y barricas. Combos y rachas. | 60 s · 3 vidas |
| 2 | **La Cosecha Perfecta — Vendimia Challenge** | Movés la canasta con el dedo y atrapás uvas, frutas, racimo especial (25) y dorado (50). Lo malo resta 15. Física real (Rapier). | 60 s |
| 3 | **Wine Target — Puntería de Bodega** | Tocás para lanzar corchos contra dianas, botellas, barricas, racimos y el objetivo dorado (50). Tiro perfecto, racha y precisión. | 60 s |
| 4 | **Sommelier Challenge — Memoria del Vino** | Volteás cartas 3D y encontrás parejas de la cultura vitivinícola (16 piezas: vinos, copas, varietales, barrica, corcho, etiqueta, aromas, picada). 4 niveles: 6/8/10/12 parejas. | hasta completar |
| 5 | **El Gran Enólogo — Trivia Vino a Rodríguez** | Trivia de 110 preguntas (11 categorías × 10, 3 dificultades, 42 con pieza 3D en escena). Respuesta correcta 100 + rapidez + racha. | 75 s |

Al terminar cada partida se guarda el resultado y se muestra la pantalla de resultados (puntaje, récord personal, puesto en el ranking local, tiempo jugado, mensaje y botones **VOLVER A JUGAR** / **VOLVER AL MENÚ**).

## Identidad de marca aplicada

- **Paleta**: magenta `#90143B`, bordó `#5E0E27`, borgoña `#3A0A1A`, arena `#D6B77A`, oro `#C9A45C`, crema `#F7EFE1`, beige `#E8D9BE`, verde viñedo `#547A46`, noche `#1E0812`.
- **Logotipo oficial** (PNG transparente de alta calidad en `public/assets/brand/`): lockup script "Vino A Rodríguez" extraído del póster oficial de la 6.ª edición de la feria, sello circular "La Feria de la Cultura del Vino" y monograma VR. No se inventó ningún logotipo alternativo.
- **Pantalla de entrada**: logo oficial centrado **levitando** sobre un medallón de papel crema con aro dorado, sello de la feria orbitando, monograma VR, **parallax de 5 capas** (estrellas, viñedo con guirnaldas, mural de la feria, props y luces, primer plano), partículas doradas y las cinco estaciones como tarjetas 3D con ilustración propia.
- **Ambientación**: viñedos nocturnos con guirnaldas de luces, bodega con estanterías y barricas, stands de feria, mesa de madera, picada (queso, chocolate, fiambre, tabla), aromas, varietales Malbec y Torrontés.
- **Etiquetas ficticias** (sin marcas comerciales reales): ENCUENTRO (tinto), LA VENDIMIA (blanco), SELLO DE LA FERIA (gran reserva), VINO AL MERCADO, VINO LA MORFI.
- **Textos**: voseo rioplatense, cercano y divertido, con los conceptos de marca ("Sabemos de vino porque lo vivimos", "Vos sos el protagonista", "Viví la experiencia", "El vino como punto de encuentro").
- **Sonido**: identidad sonora original de feria — 6 loops musicales (menú, 5 juegos) y 21 efectos, sintetizados por `scripts/generate-audio.mjs` y guardados como WAV locales en `public/assets/audio/` (sin assets de terceros).
- **Contenido**: banco de 110 preguntas verificables en `src/data/questions.json` (categorías: Cultura del vino, Varietales, Tipos de uva, Bodegas, Regiones vitivinícolas argentinas, Elaboración del vino, Gastronomía, Maridajes, Aromas, Historia vitivinícola, Curiosidades).

## Stack

- **Three.js 0.187** (WebGLRenderer, PBR, PMREM, sombras, PostFX con bloom moderado + OutputPass, raycasting, animaciones).
- **JavaScript ES Modules** + **Vite 8** (dev/build).
- **GSAP 3** (transiciones de cámara, feedback, HUD).
- **Rapier 3D** (`@dimforge/rapier3d-compat`, WASM local, carga diferida): La Cosecha Perfecta y Wine Target.
- **Web Audio API** (música con crossfade, SFX con variantes, volúmenes independientes, unlock al primer toque).
- **IndexedDB** (puntuaciones, ranking, historial) con respaldo en **LocalStorage** + preferencias (sonido, volúmenes, último juego).
- Sin frameworks de UI, sin CDN, sin red: todo funciona offline en el tótem.

## Instalación y comandos

Requisitos: **Node.js 20.19+ (probado con 24.15)** y npm. Para el tótem: Chrome/Chromium/Edge actualizado con WebGL.

```bash
cd C:/projects-00/totemGames/wine-arcade
npm install            # instala dependencias
npm run dev            # desarrollo en http://localhost:5173
npm run build          # build de producción en dist/
npm run preview        # sirve dist/ en http://localhost:4173
npm test               # 94 tests unitarios (node --test)
npm run smoke          # smoke funcional en Chrome headless sobre dist/ (capturas en artifacts/smoke/)
npm run audio          # regenera los 27 WAV (determinista, ~20 s)
npm run validate       # = node scripts/generate-audio.mjs + validaciones (ver package.json)
```

Otros scripts: `node scripts/snap.mjs` (capturas de todas las estaciones en `artifacts/snap/`), `python scripts/build-brand-assets.py` (regenera los PNG de marca desde `odd/references/`).

## Ejecución en el tótem (42", 1080×1920, vertical)

1. `npm run build` y copiar la carpeta `dist/` al tótem (o servirla con cualquier servidor estático local, p. ej. `npx serve dist`).
2. Lanzar Chrome en modo kiosco apuntando a la URL local:

```bash
chrome.exe --kiosk --app=http://localhost:4173/ --autoplay-policy=no-user-gesture-required ^
  --force-device-scale-factor=1 --window-size=1080,1920 --disable-pinch --overscroll-history-navigation=0 ^
  --disable-features=Translate,TranslateUI --no-first-run --no-default-browser-check
```

- La app pide **pantalla completa** en el primer toque y bloquea selección de texto, arrastre de imágenes, menú contextual, zoom por pinza, gestos de navegador y scroll.
- **1080×1920 exacto**: toda la UI escala con `--u` (= 1 px de diseño a 1080 de ancho). En horizontal/escritorio se adapta con la unidad `--u` basada en la altura.
- Parámetros útiles de URL: `?nofullscreen=1` (no pedir pantalla completa), `?quality=0|1|2|3` (fija calidad: alta, media, baja, mínima; por defecto es adaptativa).
- **Modo attract**: a los 30 s sin interacción vuelve al menú y activa la secuencia de demostración (recorre las 5 estaciones con invitación "¡TOCÁ PARA JUGAR!"); un toque despierta el menú.
- **Calidad adaptativa**: `PerformanceManager` mide los FPS reales y baja de nivel (resolución interna, bloom, sombras, partículas) si no llega a 60 FPS; vuelve a subir cuando sobra margen.
- **Recuperación**: si se pierde el contexto WebGL, se muestra un aviso y se restaura el render.

### API de automatización (para operadores y QA)

`window.__WINE_ARCADE__` expone: `startGame(id, opts)`, `toMenu()`, `setTimeScale(n)`, `setQuality(level)`, `getState()`, `getErrors()` (no muestra ningún menú en pantalla).

## Estructura del proyecto

```
wine-arcade/
├── index.html, package.json, vite.config.js
├── public/assets/
│   ├── brand/        logo-vino-a-rodriguez.png, sello-feria.png, logo-vr.png, logo-badge.png
│   ├── audio/        27 WAV (6 music-*.wav + 21 sfx-*.wav)
│   └── models/ textures/ fonts/   (los recursos 3D/texturas son procedurales en runtime)
├── src/
│   ├── core/         GameManager, SceneManager, InputManager, AudioManager, ScoreManager,
│   │                 StorageManager, PerformanceManager, AssetManager, Resources, utils
│   ├── objects/      textures.js (paleta, etiquetas, dorso VR, viñedo, feria), models.js (modelos PBR)
│   ├── effects/      ParticleSystem, SliceTrail, PostFX
│   ├── scenes/       MenuScene.js (logo levitando + parallax + medallón + estaciones + attract), menuLogic.js
│   ├── games/        index.js (registro) + grape-ninja, grape-harvest, wine-target,
│   │                 sommelier-challenge, wine-quiz  (cada uno con logic.js, index.js y tests)
│   ├── ui/           UIManager.js (HUD, tutorial, countdown, resultados, récords, loading)
│   ├── data/         questions.json (110) + questions.test.mjs
│   ├── styles/       main.css, ui.css (sistema visual de marca, 2.387 líneas)
│   └── main.js
├── scripts/          generate-audio.mjs, audio.test.mjs, smoke.mjs, snap.mjs, build-brand-assets.py
├── docs/ARCHITECTURE.md
├── odd/              tasks (ODD), briefs, brand (investigación), references (póster y avatar)
├── README.md, PROJECT_STATE.md, IMPLEMENTATION_LOG.md
└── dist/             build de producción
```

## Funcionalidades verificadas

- `npm test` → **94/94**: reglas de puntuación y combos de los 5 juegos, física/reglas de La Cosecha, tiro perfecto y precisión de Wine Target, niveles y bonus de Sommelier, banco de preguntas (forma, categorías, dificultades, distribución de respuestas, visuales), reglas de la trivia, layout/parallax/attract/medallón del menú, y audio (27 WAV: estructura RIFF, duración, RMS, picos, empalme de loops, tamaño).
- `npm run build` → build de producción en `dist/` sin errores (index 796 kB, CSS 44 kB, juegos 14–62 kB, Rapier 4,3 MB en chunk diferido).
- `npm run smoke` → **38/38 checks** en Chrome headless a 1080×1920 sobre `dist/`: boot → menú, overlay del menú, desbloqueo de audio al primer toque, panel de récords, toggle de sonido, modo attract y wake, las 5 estaciones inician y siguen en juego sin errores internos, input sintético (swipe, arrastre, toques, selección de nivel y cartas, respuesta de trivia), pantalla de resultados, persistencia del puntaje (historial crece por partida), vuelta al menú, **VOLVER A JUGAR**, y 0 errores de consola / 0 excepciones.
- Capturas reales del proceso en `artifacts/smoke/` y `artifacts/snap/`.
- Verificación visual de la pantalla de entrada (logo oficial legible sobre el medallón, parallax y estaciones), tarjetas, HUD, tutoriales, resultados y récords.

## Limitaciones reales

- **FPS en el tótem**: el smoke corre con SwiftShader (render por software, sin GPU); confirma arranque, estados, interacción y ausencia de errores, pero no mide FPS reales. La tasa de cuadros debe confirmarse en el hardware del tótem; el sistema de calidad adaptativa ajusta resolución/bloom/sombras automáticamente.
- **Audio**: la música y los efectos se generan por síntesis propia (original) y se validan por estructura y niveles (RMS, picos, empalme); no hubo escucha crítica humana.
- **Rapier**: su chunk pesa ~4,3 MB (WASM embebido) y se carga de forma diferida solo al abrir La Cosecha Perfecta o Wine Target; en el tótem es local, pero en una red lenta la primera apertura puede demorar ~1 s más.
- **Monograma VR**: el avatar público de Instagram mide 150×150 px; se reescaló 4× con Lanczos y fondo transparente. El lockup principal y el sello sí provienen del póster oficial (1000×1000).
- **Fuentes**: se usan pilas de fuentes del sistema (Georgia, Segoe UI, etc.) para no depender de Google Fonts en un equipo sin red; el resultado tipográfico puede variar levemente según las fuentes instaladas en el tótem.
- **Persistencia**: local al dispositivo (IndexedDB/LocalStorage). No hay ranking online ni backend (por diseño, sin conexión obligatoria).
- **Contenido de trivia**: hechos públicos amplios; no se inventaron datos sobre bodegas reales. Puede ampliarse editando `src/data/questions.json` y corriendo `npm test`.
- **Dependencias de entorno** (fuera del producto): `gentle-ai doctor` reporta `opencode`/`gemini`/`code` fuera del PATH y copias duplicadas de `engram`; no afecta la ejecución del juego.

## Créditos y origen de recursos

- Logotipo, sello y avatar: materiales públicos de Vino a Rodríguez (póster oficial 6.ª edición de la Feria de la Cultura del Vino y perfil de Instagram), usados como referencia de identidad a pedido del cliente.
- Modelos 3D, texturas, etiquetas ficticias, escenarios, efectos, UI, música y efectos de sonido: desarrollados desde cero en este proyecto (procedurales, sin assets de terceros).
- Investigación de marca y registro del pedido: `odd/brand/vino-a-rodriguez-research.md`, `odd/references/`.
