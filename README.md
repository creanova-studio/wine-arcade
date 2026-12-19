# VINO A RODRÍGUEZ — VIVÍ LA EXPERIENCIA

Sala arcade del vino para **tótem táctil vertical de 42" (1080×1920, 9:16)**, inspirada en la identidad, la historia y el universo de marca de **Vino a Rodríguez** (General Rodríguez, Buenos Aires).

> "Sabemos de vino porque lo vivimos."

La experiencia reúne **cinco estaciones de juego 3D** con escenarios, objetos, etiquetas, sonidos y textos propios de la marca, manteniendo intacta la mecánica de cada juego.

---

## Las cinco estaciones

| # | Estación | Mecánica | Duración |
| --- | --- | --- | --- |
| 1 | **Grape Ninja — Desafío de la Vendimia** | Deslizá el dedo y cortá racimos tintos/blancos, frutas y el corcho dorado (50). Evitá bombas con mecha encendida. Combos y rachas. | 60 s · 3 vidas |
| 2 | **La Cosecha Perfecta — Vendimia Challenge** | Movés la canasta con el dedo y atrapás uvas, frutas, racimo especial (25) y dorado (50). Lo malo resta 15. Física real (Rapier). | 60 s |
| 3 | **Wine Target — Puntería de Bodega** | Tocás para lanzar corchos contra dianas, botellas, barricas, racimos y el objetivo dorado (50). Tiro perfecto, racha y precisión. | 60 s |
| 4 | **Sommelier Challenge — Memoria del Vino** | Volteás cartas 3D y encontrás parejas de la cultura vitivinícola (16 piezas: vinos, copas, varietales, barrica, corcho, etiqueta, aromas, picada). 4 niveles: 6/8/10/12 parejas. | hasta completar |
| 5 | **El Gran Enólogo — Trivia Vino a Rodríguez** | Trivia de 110 preguntas (11 categorías × 10, 3 dificultades, 42 con pieza 3D en escena). Respuesta correcta 100 + rapidez + racha. | 75 s |

Un jugador juega cada una de las cinco estaciones una sola vez por identidad (estado permanente desde storage). Al terminar cada partida se guarda el resultado único de esa estación y se muestra la pantalla de resultados (jugador, puntaje, récord personal, puesto en la estación, puntos acumulados `previo → total`, puesto acumulado, estaciones jugadas `x de 5`, tiempo jugado y mensaje) con dos acciones: **OTRA ESTACIÓN** (o **VER TOTAL FINAL** al completar 5/5) y **TERMINAR**; no hay repetir estación. Al completar las 5 estaciones, el resumen final (`.final-card`) muestra el puntaje de cada estación, el total acumulado, el puesto en el ranking y las acciones **VER ESTACIONES** / **TERMINAR**. Corridas duplicadas de una estación ya jugada quedan solo en el historial y no suman ni reemplazan.

## Flujo de juego

1. **Hero**: logo oficial sobre el medallón con parallax, panel **RANKING** con cinco pestañas de estación (`.menu-ranking-tab[data-game-id]`, etiquetas `shortTitle`: Grape Ninja, La Cosecha, Wine Target, Sommelier, El Gran Enólogo; por defecto `grape-ninja`, con `is-selected` y `aria-pressed`) y las 8 mejores filas `.hero-ranking-row` por juego (`getGameLeaderboard(selectedId, 8)`: mejor puntaje por jugador en esa estación), estado vacío al inicio, fila del jugador activo resaltada y atenuado en attract, y un único botón **JUGAR** (también es la pantalla de attract a los 30 s).
2. **Teclado simple**: al tocar JUGAR se abre un teclado táctil en pantalla (filas `QWERTYUIOP` / `ASDFGHJKLÑ` / `ZXCVBNM` + ESPACIO / BORRAR / LIMPIAR + **ENTRAR COMO INVITADO** / **LISTO**). Las letras se tipean en mayúscula directa (`A,N,A` → `ANA`); máximo 12 caracteres; vacío o símbolos = `Invitado`.
3. **Lista de estaciones**: con el nombre confirmado se muestran las cinco estaciones en tarjetas 3D. Una estación ya jugada aparece atenuada con `JUGADO` y la pastilla `TU PUNTAJE <score>`; tocarla no inicia el juego y muestra `Ya jugaste <title>. Probá con otra estación.`. El pie muestra jugador, total acumulado y progreso `x/5` (+ `COMPLETO` en 5/5), con **RÉCORDS** y **SONIDO**.
4. **Partida → resultados**: cada partida suma el resultado único de esa estación al usuario logueado; los resultados muestran jugador, puntaje, récord personal, puesto en la estación, acumulado (`previo → total`), puesto acumulado, estaciones jugadas `x de 5` y tiempo, con **OTRA ESTACIÓN** (vuelve a la lista con el mismo jugador; al quedar 5/5 pasa a **VER TOTAL FINAL**) y **TERMINAR** (vuelve al hero y limpia el jugador). El HUD muestra el nombre del jugador durante el juego. El resumen final (`.final-card`) lista las 5 estaciones, total, puesto y **VER ESTACIONES** / **TERMINAR**.
5. **Récords**: panel con un bloque por juego (`.records-game-block`, top-5 por juego con filas `.record-row.player-row`), encabezado `#records-total` con el **MEJOR PUNTAJE EN UNA PARTIDA** (el mejor puntaje individual entre estaciones) e historial de últimas partidas con nombre.

## Identidad de marca aplicada

- **Paleta**: magenta `#B3123F`, bordó `#5E0E27`, borgoña `#3A0A1A`, arena `#D6B77A`, oro `#E0A93F`, crema `#F7EFE1`, beige `#E8D9BE`, verde viñedo `#547A46`, noche `#1E0812`. Colores más vivos y detalles separados; exposición 0.92, bloom 0.3/0.45/0.9 y luces ajustadas por juego.
- **Logotipo oficial** (PNG transparente de alta calidad en `public/assets/brand/`): lockup script "Vino A Rodríguez" extraído del póster oficial de la 6.ª edición de la feria, sello circular "La Feria de la Cultura del Vino" y monograma VR. No se inventó ningún logotipo alternativo.
- **Pantalla de entrada**: logo oficial centrado sobre un medallón de papel crema con aro dorado, sello de la feria orbitando y monograma VR; fondo rediseñado como panorama 3D nocturno de feria por capas (cielo estrellado, luna, cerros, viñedo iluminado, stands, arco dorado con banner, guirnaldas, carro, barricas, cajas, faroles y racimos en primer plano) con parallax por capa, cobertura completa en cualquier aspecto y scrim en la vista de estaciones. En el hero solo hay logo + parallax + **JUGAR**; las cinco estaciones aparecen como tarjetas 3D con ilustración propia tras confirmar el nombre.
- **Ambientación**: viñedos nocturnos con guirnaldas de luces, bodega con estanterías y barricas, stands de feria, mesa de madera, picada (queso, chocolate, fiambre, tabla), aromas, varietales Malbec y Torrontés.
- **Etiquetas ficticias** (sin marcas comerciales reales): ENCUENTRO (tinto), LA VENDIMIA (blanco), SELLO DE LA FERIA (gran reserva), VINO AL MERCADO, VINO LA MORFI.
- **Textos**: voseo rioplatense, cercano y divertido, con los conceptos de marca ("Sabemos de vino porque lo vivimos", "Vos sos el protagonista", "Viví la experiencia", "El vino como punto de encuentro").
- **Sonido**: identidad sonora original de feria — 6 loops musicales (menú, 5 juegos) y 21 efectos, sintetizados por `scripts/generate-audio.mjs` y guardados como WAV locales en `public/assets/audio/` (sin assets de terceros).
- **Contenido**: banco de 110 preguntas verificables en `src/data/questions.json` (categorías: Cultura del vino, Varietales, Tipos de uva, Bodegas, Regiones vitivinícolas argentinas, Elaboración del vino, Gastronomía, Maridajes, Aromas, Historia vitivinícola, Curiosidades).

## Biblioteca 3D: detalle, LOD, animaciones y modelos GLB

- **`src/objects/models.js`** — biblioteca procedural con cachés compartidas de geometrías, materiales y texturas (las instancias de los juegos nunca las disponen). API de detalle `getModelDetail()` / `setModelDetail('high' | 'medium' | 'low')`: por defecto `high`, los niveles inválidos lanzan error y las claves de caché de geometría/material incluyen el nivel activo. Los materiales usan mapas de normales y AO procedurales en `high`, solo normales en `medium` y ni normales ni AO en `low`; los racimos tienen perfiles por varietal (`red`, `white`, `malbec`, `torrontes`, `gold`, `special`, `rotten`). `createBottle` etiqueta `group.userData.parts = { capsule, capsuleBaseY, neckTopY }` y `group.userData.neck = { x: 0, y: neckTopY, z: 0 }` para `createBottleOpening`; `WINE_OBJECT_KINDS` incluye el agregado `cork-gold` (17 kinds) y `createWineObject(kind, options)` reenvía opciones sin romper kinds desconocidos. `createWineObjectLOD(kind, { distances = [0, 16, 36] })` devuelve un `THREE.LOD` con niveles armados en `high`/`medium`/`low` sin cambiar el detalle global (valida 3 distancias ascendentes no negativas).
- **`src/objects/animations.js`** — kit de animación reutilizable, ESM puro y determinista (sin DOM/canvas ni GSAP): `idleSample` / `createIdleMotion` (flotación y rotación senoidal sin deriva), `impactSample` / `createBounceTween` (rebote y squash con base restaurada exacta), `createScheduler` (scheduler de handles con `update(dt)`), `createDetachedGrapes` (uvas que se desprenden compartiendo geometría/material), `createBottleOpening` (levanta la cápsula y dispara el corcho con arco balístico y spin usando los tags de la botella), `createLiquidPour` (chorro y gotas con estados `idle | pouring | stopping | done`), `burstPreset(kind)` y `emitCollectBurst(particles, origin, options)` para los presets de partículas (`grape-red`, `grape-white`, `grape-gold`, `grape-special`, `bottle`, `cork`, `collect`).
- **`src/objects/modelLibrary.js`** — registro de modelos GLB y procedurales: `createModelLibrary({ loader, resources, autoUnload })` con `register` / `registerGLB`, `load(name)` (dedupe de cargas concurrentes, normalización de escala/anchor/rotación, sombras y materiales), `create(name)` (instancias que comparten geometría/material vía `clone(true)`; `userData.modelSource` y `userData.ready`), `createHybrid({ procedural, glb, options })` (fallback procedural inmediato y swap al GLB cargado conservando la identidad del grupo y `userData.kind`), `acquire` / `release` / `unload` / `dispose` / `disposeInstance` (conteo de referencias y liberación exacta de recursos propios) y `stats()`. Exporta `DETAIL_BY_QUALITY` / `detailForQuality(level)` (`high → high`, `medium → high`, `low → medium`, `minimal → low`; desconocido → `high`) y `createModelLOD(levels, { hysteresis })` para LOD con histéresis.
- **Integración de runtime** — `src/core/GameManager.js` (`_syncModelDetail`) aplica `setModelDetail(detailForQuality(qualityTierForLevel(this.perf.level)))` al arrancar y en cada `perf.onApply`; `qualityTierForLevel` en `src/core/PerformanceManager.js` resuelve `high`/`medium`/`low`/`minimal`. Limitación: los objetos de escena ya construidos conservan el detalle de su construcción.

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
npm ci                 # instalación reproducible desde package-lock.json
npm run dev            # desarrollo en http://localhost:5173
npm run build          # build de producción en dist/
npm run preview        # sirve dist/ en http://localhost:4173
npm run check          # gate de QA: npm test && npm run build
npm test               # 200 tests unitarios (node --test, 15 archivos)
npm run smoke          # smoke funcional en Chrome headless sobre dist/ (83 checks; capturas en artifacts/smoke/)
npm run snap           # capturas por estado (hero, attract, teclado, estaciones, récords, jugadas, resumen final) en artifacts/snap/
npm run audio          # regenera los 27 WAV (determinista, ~20 s)
npm run validate       # = node scripts/generate-audio.mjs + validaciones (ver package.json)
```

Otros scripts: `python scripts/build-brand-assets.py [--force]` (generador legacy de los PNG de marca; protege `logo-vino-a-rodriguez.png` y solo lo sobrescribe con `--force`; ya no genera `logo-badge.png`).

### QA visual y de rendimiento

- `node scripts/snap.mjs [--only menu,grape-ninja,hero]` — capturas de menú, juegos y resultados en `artifacts/snap/` (por defecto 1080×1920). Flags: `--viewport <AnchoxAlto>` (viewport CSS), `--out <dir>` (directorio de salida), `--name <archivo>` (nombre de la captura hero), `--format png|jpeg`, `--only` (lista separada por comas; `all` incluye todo; `--only hero` siembra 8 puntajes de `grape-ninja` por la API pública de storage, imprime `hero-metrics` (overflow, canvas, ranking, `tabs`, `selectedGame`, JUGAR y errores) y captura el hero).
- `node scripts/perf-qa.mjs [--all] [--only default,q1,q2,q3] [--compare-only]` — mide el build de `dist/` en Chrome headless SwiftShader a 1080×1920 con calidad automática y cada tier forzado, y escribe `artifacts/perf/comparison.json` y `artifacts/perf/comparison.md` contra los baselines `artifacts/perf/baseline*.json`.
- `npm run smoke` (`node scripts/smoke.mjs [--headed] [--keep]`; `SMOKE_ONLY=wine-quiz[,otro]` limita las estaciones) — 83 checks funcionales sobre `dist/` en Chrome headless.
- `node scripts/models-gallery.mjs [--only kind,kind,...]` — sirve el repo con Vite, abre Chrome/Edge headless y renderiza con la misma luz y fondo cada kind de `WINE_OBJECT_KINDS` (17 kinds; `all` o sin `--only` = todos) en `artifacts/models/<kind>.png` (1024×1024, `artifacts/` está en `.gitignore`). Falla si se pide un kind inexistente o si la página registra errores.

## Salida a producción / Deploy

- **Requisitos**: Node.js 20.19+ (probado con 24.15) y npm (Node compatible con Vite 8); para el tótem, Chrome/Chromium/Edge actualizado con WebGL. `dist/` está en `.gitignore`: es salida generada por `npm run build`, no se versiona.
- **Instalación reproducible**: `npm ci` (usa `package-lock.json`).
- **Gate de QA**: `npm run check` (= `npm test && npm run build`; 200/200 tests y build de 63 módulos). Opcional con Chrome/Edge instalado: `npm run smoke` (83 checks sobre `dist/`; capturas en `artifacts/smoke/`).
- **Build**: `npm run build` → `dist/` (Vite 8 con `base: './'`, por lo que los assets se resuelven de forma relativa y el bundle funciona bajo cualquier ruta estática).
- **Servir `dist/`**: con cualquier servidor estático; para una vista previa local, `npm run preview` queda en http://127.0.0.1:4173/.
- **Tótem / kiosco**: ver "Ejecución en el tótem" (Chrome `--kiosk`, pantalla completa al primer toque, `?quality=0..3`, modo attract a los 30 s; `index.html` fija `maximum-scale=1, user-scalable=no` en el viewport).
- **Datos persistidos**: rankings, historial y preferencias quedan solo en el navegador del tótem (IndexedDB `wine-arcade` con respaldo/fallback en LocalStorage). Borrar los datos de sitio del navegador reinicia los récords; no hay backend ni ranking online.

## Ejecución en el tótem (42", 1080×1920, vertical)

1. `npm run build` y copiar la carpeta `dist/` al tótem (o servirla con cualquier servidor estático local, p. ej. `npx serve dist`).
2. Lanzar Chrome en modo kiosco apuntando a la URL local:

```bash
chrome.exe --kiosk --app=http://localhost:4173/ --autoplay-policy=no-user-gesture-required ^
  --force-device-scale-factor=1 --window-size=1080,1920 --disable-pinch --overscroll-history-navigation=0 ^
  --disable-features=Translate,TranslateUI --no-first-run --no-default-browser-check
```

- La app pide **pantalla completa** en el primer toque y bloquea selección de texto, arrastre de imágenes, menú contextual, zoom por pinza, gestos de navegador y scroll.
- **Responsive y 4K**: `--u = min(100vw/1080, 100dvh/1920)` (1 px de diseño a 1080×1920, 2 px a 2160×3840), `100dvh` + safe-area, topes de ancho de columnas en horizontal y columna de quiz con tope. `PerformanceManager` fija tiers por `maxPixels` (high 8,3 MP / DPR 2, medium 4 MP / 1,5 / scale 0,82, low 2,6 MP / 1 / 0,68, minimal 1,2 MP / 0,75 / 0,73) y sincroniza DPR/resize con `SceneManager` y `ResizeObserver`; se verificaron buffers nativos 2160×3840, 3840×2160 y 1920×1080@2× → 3840×2160. El tier high conserva 8,3 MP y DPR 2 para 4K nativo. El panel de ranking del hero escala con `--u` y se verificó en `artifacts/responsive/{3840x2160,2160x3840}-hero-ranking.jpg` y en las capturas T8 `artifacts/responsive/3840x2160-hero-ranking-t8.png` (overflow none, canvas nativo 3840×2160, ranking/JUGAR dentro, 0 errores) y `artifacts/responsive/2160x3840-hero-ranking-t8.png` (overflow none, canvas nativo 2160×3840, ranking/JUGAR dentro, 0 errores); sin bandas laterales, desbordes ni solapes con logo/JUGAR en las capturas de `artifacts/responsive/`.
- **Teclado de nombre (controles)**: teclado táctil simple con tres filas de letras (`QWERTYUIOP`, `ASDFGHJKLÑ`, `ZXCVBNM`) y fila `ESPACIO` / `BORRAR` / `LIMPIAR`, más botones **ENTRAR COMO INVITADO** y **LISTO**. Las teclas emiten mayúsculas directas (sin Mayús/Caps ni fila de dígitos); máximo 12 caracteres; vacío o símbolos = `Invitado`; las teclas se mantienen estables desde el primer cuadro.
- **Rendimiento (S7)**: adaptativo por reloj de pared: baja de tier tras 2 ventanas consecutivas `<48 fps` y sube tras 5 ventanas `>57 fps` (ciclo >6), un nivel por vez. Optimizaciones: shadow map estático y `info.autoReset=false` en `SceneManager`, bloom a 0,4× de resolución, texturas de tarjetas lazy y matrices congeladas con caras Lambert en el menú, geometría fusionada por material en `models.js`, sombras por tier en los 5 juegos y CSS sin `backdrop-filter`. Evidencia comparativa SwiftShader 1080×1920 en `artifacts/perf/comparison.{md,json}` (no son FPS de GPU): los tiers de detalle reducen geometría — hero q0/q1 113.574 tris / 53 texturas → q2 80.868 / 32 → q3 65.128 / 27; estaciones 139.646 / 71 → 99.732 / 47 → 80.248 / 38; en los juegos los triángulos bajan 57–81 % de q1 a q2/q3. Draw calls q2 contra el baseline pre-ronda: 216/287/87/68 → 134/182/37/37 (hero/estaciones/ninja/harvest). Los juegos en calidad automática mejoraron (ninja 3,2 → 3,7 fps; cosecha 4,0 → 5,0) mientras que los tiers forzados low/minimal quedaron por debajo del baseline anterior (p. ej. q2 hero 4,4 → 3,6; estaciones 3,0 → 1,9; ninja 7,2 → 5,5; cosecha 8,9 → 5,9) con muestras chicas (estaciones n=2–3, ruido ±20–30 %); el boot bajo SwiftShader subió (default 9,4 → 13,9 s). Las celdas de calls/triángulos del baseline default/q1 figuran como `n/a*` porque `renderer.info` todavía no tenía `autoReset` en esas capturas.
- **1080×1920 exacto**: toda la UI escala con `--u` y usa `100dvh`/safe-area. En horizontal/escritorio se adapta manteniendo el diseño vertical y acotando columnas. Parámetros útiles de URL: `?nofullscreen=1` (no pedir pantalla completa), `?quality=0|1|2|3` (fija calidad: alta, media, baja, mínima; por defecto es adaptativa).
- **Modo attract**: a los 30 s sin interacción vuelve al menú y activa la secuencia de demostración (recorre las 5 estaciones con invitación "¡TOCÁ PARA JUGAR!"); un toque despierta el menú.
- **Calidad adaptativa**: `PerformanceManager` mide los FPS con reloj de pared y baja de nivel (resolución interna, bloom, sombras, partículas) tras 2 ventanas `<48 fps`; vuelve a subir tras 5 ventanas `>57 fps` (ciclo >6), un nivel por vez.
- **Recuperación**: si se pierde el contexto WebGL, se muestra un aviso y se restaura el render.

### API de automatización (para operadores y QA)

`window.__WINE_ARCADE__` expone: `startGame(id, opts)`, `toMenu()`, `setTimeScale(n)`, `setQuality(level)`, `getState()`, `getErrors()` (no muestra ningún menú en pantalla).

## Estructura del proyecto

```
wine-arcade/
├── index.html, package.json, vite.config.js
├── public/assets/
│   ├── brand/        logo-vino-a-rodriguez.png, sello-feria.png, logo-vr.png
│   ├── audio/        27 WAV (6 music-*.wav + 21 sfx-*.wav)
│   └── models/ textures/ fonts/   (los recursos 3D/texturas son procedurales en runtime)
├── src/
│   ├── core/         GameManager, SceneManager, InputManager, AudioManager, ScoreManager,
│   │                 StorageManager, PerformanceManager, AssetManager, Resources, utils,
│   │                 session.js (nuevo; reglas puras single-play), session.test.mjs, playerRecords.test.mjs
│   ├── objects/      textures.js (paleta, etiquetas, normal/AO), models.js (modelos PBR, detalle y LOD),
│   │                 animations.js (kit de animaciones), modelLibrary.js (GLB/procedural, refcount, LOD) + tests
│   ├── effects/      ParticleSystem, SliceTrail, PostFX
│   ├── scenes/       MenuScene.js (logo levitando + parallax + medallón + estaciones + attract), menuLogic.js
│   ├── games/        index.js (registro) + grape-ninja, grape-harvest, wine-target,
│   │                 sommelier-challenge, wine-quiz  (cada uno con logic.js, index.js y tests)
│   ├── ui/           UIManager.js (HUD, tutorial, countdown, resultados, resumen final, récords, loading, teclado),
│   │                 playerName.js (teclado simple: filas, mayúsculas directas, límite 12, comitear nombre),
│   │                 playerName.test.mjs
│   ├── data/         questions.json (110) + questions.test.mjs
│   ├── styles/       main.css, ui.css, keyboard.css (nuevo; sistema visual de marca y teclado táctil)
│   └── main.js
├── scripts/          generate-audio.mjs, audio.test.mjs, smoke.mjs, snap.mjs, perf-qa.mjs,
│                     models-gallery.mjs (+ models-gallery/gallery.js), build-brand-assets.py
├── docs/ARCHITECTURE.md
├── odd/              tasks (ODD), briefs, brand (investigación), references (póster y avatar)
├── README.md, PROJECT_STATE.md, IMPLEMENTATION_LOG.md
└── dist/             build de producción (gitignored; generado por npm run build)
```

## Funcionalidades verificadas

- `npm test` → **200/200** (15 archivos): reglas de puntuación y combos de los 5 juegos, física/reglas de La Cosecha (10), tiro perfecto/precisión y playfield z=0 de Wine Target (19), niveles y bonus de Sommelier (13), banco de preguntas (13), reglas de la trivia (15), reglas de sesión single-play y ranking (playerRecords 22 + session 5), teclado simple (8), layout/parallax/attract/medallón/ranking del menú (20), audio (4, 27 WAV) y biblioteca 3D: `src/objects/models.test.mjs` (22), `animations.test.mjs` (11), `modelLibrary.test.mjs` (19) y `src/core/modelDetail.test.mjs` (3).
- `npm run check` → pasado (`npm test && npm run build`); `npm run build` → build de producción en `dist/` sin errores (Vite 8.4.4, 63 módulos, ~0,9 s; JS principal ~956 kB / gzip ~262 kB, CSS 66,28 kB / gzip 10,90 kB, Rapier 4.334,91 kB / gzip 1.669,90 kB en chunk diferido; único aviso: el chunk >3000 kB ya existente por Rapier). La carga de assets de `dist/` con base relativa fue verificada.
- `node scripts/smoke.mjs` → **83/83 checks** en Chrome headless a 1080×1920 sobre `dist/` (ronda de ranking por juego): boot → hero con logo y JUGAR + ranking vacío + 5 pestañas con `grape-ninja` seleccionada, desbloqueo de audio, attract y wake, JUGAR abre el teclado simple, tecleo táctil `A,N,A` → `ANA`, confirmar lleva a estaciones con el jugador, récords, sonido, **las dos primeras estaciones inician tocando la tarjeta 3D real y cierran el tutorial con toque**, las 5 estaciones juegan sin errores, tocar una tarjeta jugada y llamar a la API directa quedan bloqueados, resultados con progreso `x de 5`, `OTRA ESTACIÓN` / `VER TOTAL FINAL` y `TERMINAR` (sin repetir), totales 120→240→360→480→600, resumen final con 5 filas + total + `#1 de 1` + `finalLines`, TERMINAR limpia jugador, hero con ranking por juego (`ANA 120` en `grape-ninja`, `BETO 60` debajo), cambio real a la pestaña `wine-target` (`ANA 120`, sin BETO), reingreso de ANA a estaciones sin abrir el resumen, récords con 5 bloques por juego (`ANA 120` en cada uno) y `#records-total` con `MEJOR PUNTAJE EN UNA PARTIDA` = 120, BETO termina desde resultados → hero con `ANA 120 / BETO 60`, y 0 errores internos/consola/excepciones. La primera corrida de esta ronda dio 82/83 y se corrigió el valor de `#records-total` (mejor puntaje individual) y la aserción que lo lee de `#records-total b`. Tras la limpieza de producción (`2a2b8bc`), el re-run final de smoke y `snap --only all` pasó: **83/83 checks OK** y **15 capturas** con `errorCount: 0` en los cinco juegos.
- `node scripts/snap.mjs --only hero` → siembra 8 puntajes de `grape-ninja` por la API pública de storage, imprime `hero-metrics` con `tabs` y `selectedGame` y captura el hero (pestañas + 8 filas inspeccionadas). Tras la limpieza de producción, el `snap --only all` final pasó (83/83 checks OK y 15 capturas con `errorCount: 0`).
- `node scripts/snap.mjs --only menu` → 8 capturas (`menu-hero`, `attract`, `name-entry`, `name-entry-typed`, `menu-stations`, `records-empty`, `menu-stations-played`, `final-summary`); el turno script de sommelier elige nivel antes de `finishRun` para que el picker no tape el modal de resultados. Capturas de menú de la ronda de ranking por juego inspeccionadas.
- `node scripts/snap.mjs --only all` → 15 capturas (ronda previa verificada); los cinco `game-*.png` corresponden a estados reales de juego (`grape-ninja`, `grape-harvest`, `wine-target`, `sommelier-challenge`, `wine-quiz` en `state: playing`) con `errorCount: 0`, y las capturas de menú se conservan. El `snap --only all` posterior a `2a2b8bc` pasó (83/83 checks OK y 15 capturas con `errorCount: 0`).
- `node scripts/models-gallery.mjs` → **17/17** kinds capturados en `artifacts/models/<kind>.png` (1024×1024) con 0 errores de página.
- Capturas reales en `artifacts/smoke/`, `artifacts/snap/`, `artifacts/models/` y `artifacts/responsive/` (incluye `{3840x2160,2160x3840}-hero-ranking.jpg` con ranking de 8 filas y `?quality=0`, y las capturas T8 `artifacts/responsive/{3840x2160,2160x3840}-hero-ranking-t8.png`).
- Verificación visual: hero con ranking (vacío y poblado), logo en el medallón y JUGAR; teclado simple claro y táctil; estaciones 0/5, 4/5 con tarjetas `JUGADO` + puntaje y 5/5 `COMPLETO`; resultados con progreso y acciones; resumen final; récords; los 5 juegos con HUD del jugador; 4K con panel escalado por `--u`, sin solapes ni bandas laterales.

## Limitaciones reales

- **FPS en el tótem**: el smoke corre con SwiftShader (render por software, sin GPU): confirma arranque, estados, interacción y ausencia de errores, pero no mide FPS reales. Las mediciones de `artifacts/perf/` son comparativas en SwiftShader (software-bound); el smoke completo tarda varios minutos y la verificación 4K en SwiftShader es lenta (8,3 MP por render). La tasa de cuadros debe confirmarse en el hardware del tótem; el sistema de calidad adaptativa ajusta resolución/bloom/sombras automáticamente (baja tras 2 ventanas <48 fps, sube tras 5 ventanas >57 fps).
- **4K / tiers**: el tier high conserva 8,3 MP y DPR 2 para render nativo 4K; en pantallas ultra/hi-DPI el presupuesto de píxeles limita el buffer.
- **Single-play**: cada jugador juega cada estación una sola vez; corridas duplicadas quedan solo en el historial y no suman al total ni reemplazan el resultado único de la estación. Los récords legacy sin jugador cuentan como `Invitado` y conservan su mejor resultado.
- **Detalle de modelos y tiers**: `GameManager` aplica `setModelDetail(detailForQuality(qualityTierForLevel(perf.level)))` al arrancar y en cada cambio de tier (`high→high`, `medium→high`, `low→medium`, `minimal→low`), pero los objetos de escena ya construidos conservan el detalle de su construcción. Bajo SwiftShader, los tiers forzados low/minimal medidos en `artifacts/perf/comparison.md` quedaron por debajo del baseline previo en fps (muestras chicas, ruido ±20–30 %) y el boot subió (default 9,4 → 13,9 s); las métricas estructurales (triángulos/draw calls) sí bajaron. Los FPS reales deben confirmarse en el tótem.
- **Geometría de follaje**: las hojas/racimos añadidos en `models.js` son compartidos por los juegos; suman detalle y algo de vértices/draw calls, sin cambiar la mecánica ni los tests.
- **Entrada de nombre**: el modal queda abierto hasta que se toca una tecla o acción (el reset por inactividad no corre mientras se escribe); no se cierra solo por tiempo.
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
