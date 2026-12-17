# WINE ARCADE — feature tasks
Large ODD feature: five complete Three.js arcade games for a 42" portrait (1080×1920) touch totem, built from scratch in `totemGames/wine-arcade` with Vite, Three.js, GSAP, Rapier, Web Audio and IndexedDB.
Runtime contract for workers: `docs/ARCHITECTURE.md` (module APIs). Original user request: verbatim in `odd/tasks/wine-arcade.prompt.md` (L1).

## Specs

### S1 — Stack, hardware, rendering
- S1.1 "Utilizar: Three.js: motor gráfico 3D principal. JavaScript ES Modules. Vite ... GSAP ... Rapier.js: físicas 3D cuando corresponda. Web Audio API ... IndexedDB ... LocalStorage" / "No utilizar Phaser, Unity, Godot ni motores alternativos." / "No convertir los juegos en aplicaciones HTML convencionales." / "Three.js debe gestionar las escenas, cámaras, luces, materiales, geometrías, objetos, animaciones, raycasting y renderizado."
- S1.2 "Pantalla: 42 pulgadas. Orientación: vertical / Portrait. Resolución: 1080 × 1920. Relación de aspecto: 9:16. Entrada: pantalla táctil. Funcionamiento: pantalla completa. Sin teclado ni mouse." / "Los elementos interactivos deben tener dimensiones apropiadas para el contacto con los dedos." / "Implementar bloqueo de selección de texto, arrastre de imágenes y gestos del navegador que interfieran con la jugabilidad."
- S1.3 "Implementar: WebGLRenderer. Antialiasing cuando el hardware lo permita. Color management adecuado. Tone mapping. Sombras optimizadas. Materiales PBR. Iluminación ambiental. Postprocesamiento moderado. Gestión de recursos GPU. Control de resolución interna." / "Objetivo: 60 FPS cuando el hardware lo permita, con degradación automática y controlada de calidad cuando sea necesario."
- S1.4 "Paleta de colores: Bordó profundo: #4A1027. Vino tinto: #781F3A. Borgoña oscuro: #260D1A. Dorado: #D6AD62. Crema: #F6EBD5. Verde viñedo: #547A46. Negro: #100A10." / "Crear modelos y recursos originales de: Uvas tintas y blancas. Racimos completos. Hojas de parra. Botellas de vino. Copas de cristal. Barricas de roble. Corchos. Sacacorchos. Frutas. Cajas de madera. Viñedos. Toneles. Etiquetas de vino. Elementos de cosecha." / "No utilizar emojis como sustitutos de modelos 3D. No utilizar assets externos con licencias desconocidas." / "Cuando sea posible, generar geometrías, materiales y texturas mediante procedimientos dentro del propio proyecto." / "Materiales realistas. Texturas procedurales. Reflejos en vidrio. Transparencias. Iluminación cálida. Sombras suaves. Partículas."

### S2 — Menú principal
- S2.1 "Encabezado: Logotipo WINE ARCADE. Iluminación dorada. Animación sutil. Fondo con viñedos o bodega tridimensional." / "Centro: Cinco tarjetas grandes, distribuidas en una composición vertical optimizada. Cada tarjeta debe contener: Ilustración 3D. Nombre del videojuego. Breve descripción. Efecto hover. Animación al tocar. Transición de entrada al juego." / "Pie: Mejores puntuaciones. Control de sonido. Indicador de récord. Botón de inicio."
- S2.2 "Animaciones: Cámara con movimiento ambiental sutil. Uvas flotando. Partículas doradas. Iluminación animada. Animaciones de entrada. Transiciones cinematográficas." / "No sobrecargar la pantalla. El menú debe ser visualmente atractivo, pero muy fácil de utilizar."
- S2.3 Eslogan: "Jugá, divertite y descubrí el mundo del vino". Identidad: "WINE ARCADE. Concepto: una sala arcade inspirada en el universo del vino."

### S3 — Grape Ninja
- S3.1 "Un juego de habilidad inspirado en Fruit Ninja, trasladado al universo de las uvas y las frutas." / "Uvas tintas. Uvas blancas. Racimos especiales. Manzanas. Peras. Duraznos. Frutas especiales. Objetos peligrosos." / "Los objetos deben aparecer desde la parte inferior y desplazarse mediante trayectorias curvas. El jugador corta los elementos deslizando el dedo sobre la pantalla."
- S3.2 "Cada movimiento del dedo debe generar un segmento de corte. Detectar las intersecciones entre los segmentos y los objetos tridimensionales." / "Cuando se realiza un corte: 1. Detectar el objeto intersectado. 2. Ejecutar la animación de corte. 3. Separar visualmente las partes. 4. Aplicar impulsos físicos. 5. Generar partículas. 6. Crear efectos de jugo. 7. Reproducir el sonido correspondiente. 8. Actualizar la puntuación." / "Implementar fragmentación visual utilizando geometrías o piezas preconstruidas optimizadas."
- S3.3 "Fruta normal: 10 puntos. Racimo de uvas: 20 puntos. Objeto dorado: 50 puntos. Combo: multiplicador. Cortes consecutivos: bonificación." / "Multiplicadores. Combos. Rachas. Récord. Efectos de celebración."
- S3.4 "Incorporar objetos que el jugador debe evitar. Al tocarlos: Perder una vida. Mostrar efecto visual de error. Reproducir sonido. Reiniciar el combo." / "Duración: 60 segundos por partida. Dificultad progresiva."

### S4 — La Cosecha Perfecta
- S4.1 "Un juego de recolección con elementos que caen desde la parte superior. El jugador controla una canasta y debe recolectar los objetos correctos." / "La canasta se desplaza horizontalmente siguiendo el dedo." / "Racimos de uvas tintas. Racimos de uvas blancas. Frutas. Racimos dorados. Hojas secas. Piedras. Frutas podridas. Objetos especiales."
- S4.2 "Implementar: Gravedad. Velocidad de caída. Colisiones. Rebotes. Rotación. Trayectorias variables. Variación de tamaños. Diferentes pesos." / "Los objetos deben entrar realmente en contacto con la canasta."
- S4.3 "Uva tinta: +10. Uva blanca: +10. Racimo especial: +25. Racimo dorado: +50. Objeto incorrecto: -15." / "Incrementar progresivamente: Cantidad de objetos. Velocidad de caída. Frecuencia de aparición. Combinaciones de objetos." / "Duración: 60 segundos."

### S5 — Wine Target
- S5.1 "Un juego arcade de puntería y precisión. El jugador utiliza un lanzador de corchos para acertar a diferentes objetivos dentro de una bodega. No representar armas reales." / "Crear una bodega 3D con: Barricas. Estanterías. Botellas. Corchos. Objetivos móviles. Dianas. Iluminación ambiental."
- S5.2 "El usuario toca la pantalla para apuntar. El lanzador dispara un corcho hacia el punto seleccionado. Implementar: Trayectoria física. Velocidad. Gravedad. Detección de impactos. Animación de disparo. Rebotes. Efectos de impacto. Objetivos móviles."
- S5.3 "Diana pequeña. Botella. Barrica. Racimo de uvas. Objetivo dorado. Cada objetivo otorga diferentes puntos. Algunos deben desplazarse, otros aparecer y desaparecer." / "Bonificaciones: Precisión. Racha de impactos. Objetivos consecutivos. Tiro perfecto. Multiplicadores." / "Duración: 60 segundos."

### S6 — Sommelier Challenge
- S6.1 "Un juego de memoria visual con elementos tridimensionales. El jugador debe encontrar parejas de objetos relacionados con el mundo del vino." / "Crear una cuadrícula de tarjetas 3D. Cada tarjeta tiene: Reverso personalizado. Cara frontal con un objeto. Animación de rotación. Efectos de selección." / "Al tocar una tarjeta, debe voltearse mediante una animación 3D real."
- S6.2 "Si coinciden: Permanecen descubiertas. Generan partículas. Suman puntos. Si no coinciden: Se vuelven a ocultar. Se reproduce un efecto visual." / "Botellas. Copas. Racimos. Barricas. Corchos. Sacacorchos. Hojas. Etiquetas."
- S6.3 "Niveles: Fácil: 6 parejas. Medio: 8 parejas. Difícil: 10 parejas. Experto: 12 parejas." / "Puntuación: Contabilizar: Tiempo. Movimientos. Parejas encontradas. Errores. Bonificación por velocidad."

### S7 — El Gran Enólogo
- S7.1 "Un desafío de preguntas y respuestas sobre el universo vitivinícola. Combinar conocimiento, rapidez y entretenimiento." / Categorías: "Variedades de uva. Vinos tintos. Vinos blancos. Vinos rosados. Elaboración. Crianza. Barricas. Maridajes. Regiones vitivinícolas argentinas. Historia del vino. Curiosidades." / "Incluir contenido relacionado con Mendoza, Salta, San Juan y otras regiones productoras argentinas."
- S7.2 "Mostrar una pregunta por pantalla. Presentar cuatro respuestas grandes. El jugador selecciona una. Mostrar: Respuesta correcta o incorrecta. Explicación breve. Puntuación. Animación correspondiente. Luego continuar automáticamente."
- S7.3 "Crear un banco inicial de al menos 100 preguntas. Guardar las preguntas en un archivo JSON independiente. No repetir preguntas durante una misma partida. Incluir tres niveles de dificultad."
- S7.4 "Respuesta correcta: 100 puntos. Respuesta rápida: bonificación. Racha de aciertos: multiplicador. Duración aproximada: 60 a 90 segundos."

### S8 — Sistemas globales de juego
- S8.1 "Implementar: Puntuación actual. Récord personal. Ranking general. Ranking por juego. Tiempo restante. Multiplicadores. Estadísticas. Historial de partidas. Mejores resultados."
- S8.2 "Al terminar una partida mostrar una pantalla atractiva con: Puntuación final. Récord personal. Posición en el ranking local. Tiempo jugado. Mensaje de felicitación. Botón VOLVER A JUGAR. Botón VOLVER AL MENÚ. Guardar los resultados automáticamente."

### S9 — Audio y controles
- S9.1 "Implementar: Música ambiental del menú. Música arcade por juego. Sonido de cortes. Sonido de recolección. Sonidos de impactos. Sonidos de aciertos. Sonidos de errores. Sonido de botones. Cuenta regresiva. Sonido de victoria. Utilizar archivos locales."
- S9.2 "Implementar un AudioManager centralizado. Permitir: Activar y desactivar sonido. Ajustar volumen. Controlar música y efectos independientemente. Evitar iniciar música automáticamente antes de la primera interacción si el navegador bloquea la reproducción."
- S9.3 "Crear un InputManager centralizado. Utilizar Pointer Events para soportar mouse y pantalla táctil. Implementar: pointerdown. pointermove. pointerup. Detección de trayectorias. Detección de selección. Raycasting. Identificación de objetos. Prevención de eventos duplicados. Gestión de múltiples contactos cuando sea compatible." / "No requerir arrastrar con precisión milimétrica. Desactivar comportamientos del navegador que interfieran con la jugabilidad."

### S10 — Tótem, estabilidad y UX
- S10.1 "Modo Kiosco: Pantalla completa. Sin barras del navegador. Sin menús de desarrollo. Sin publicidad. Sin compras. Sin solicitudes de registro. Sin conexión obligatoria a Internet."
- S10.2 "Modo Attract: Cuando el tótem permanece inactivo durante 30 segundos: Regresar al menú principal. Activar una secuencia de demostración. Mostrar los cinco videojuegos. Reproducir animaciones. Mostrar invitaciones a jugar. La pantalla debe invitar visualmente a tocarla."
- S10.3 "Al terminar un juego: Liberar recursos temporales. Detener sonidos. Eliminar listeners específicos. Limpiar partículas. Reiniciar variables. Preparar una nueva sesión." / "Los récords deben mantenerse aunque se cierre la aplicación. No depender de servidores externos."
- S10.4 "Implementar: Reutilización de objetos. Object pooling. Liberación de geometrías. Liberación de materiales. Liberación de texturas. Control de memoria. Gestión de partículas. Optimización de draw calls. Control de DPR. Limitación de resolución de sombras. Gestión de animaciones. Limpieza de listeners. Gestión de pérdida del contexto WebGL." / "Priorizar fluidez y estabilidad por encima de efectos innecesarios."
- S10.5 "Textos cortos. Botones grandes. Contrastes adecuados. Tipografía legible a distancia. Animaciones rápidas. Feedback táctil visual. Navegación simple. Sin ventanas innecesarias. Sin formularios. Sin información excesiva." / "Cada juego debe explicar su mecánica mediante una pequeña demostración visual antes de comenzar. Los tutoriales deben poder omitirse."

### S11 — Calidad, entrega y continuidad
- S11.1 Verificar menú, los cinco juegos, persistencia, audio, reinicio, retorno al menú, modo attract y pantalla vertical; "Ejecutar build de producción y resolver errores. No ocultar errores mediante supresiones generales."
- S11.2 "El proyecto debe entregarse con: 1. Código fuente completo. 2. Todos los videojuegos implementados. 3. Modelos y recursos visuales. 4. Escenarios 3D. 5. Efectos y animaciones. 6. Sistema de audio. 7. Sistema de puntuaciones. 8. Persistencia local. 9. Modo kiosco. 10. Modo demostración. 11. README con instrucciones. 12. Build de producción." / "El README debe explicar cómo instalar dependencias, iniciar el proyecto, generar el build y ejecutarlo en el tótem. Incluir una lista de funcionalidades verificadas y cualquier limitación real que haya quedado pendiente."
- S11.3 "No utilizar placeholders, pantallas vacías ni elementos decorativos que aparenten funcionalidades inexistentes. No dejar TODO, FIXME ni funcionalidades pendientes como resultado final. No declarar que algo funciona si no fue implementado y probado." / "Si una funcionalidad presenta dificultades técnicas, resolverla utilizando una alternativa compatible que conserve su propósito y calidad."
- S11.4 "Actualizar un archivo PROJECT_STATE.md. Actualizar un archivo IMPLEMENTATION_LOG.md. Continuar desde el último estado registrado." / Estructura modular: "src/core/{GameManager,SceneManager,InputManager,AudioManager,ScoreManager,StorageManager,PerformanceManager,AssetManager}.js", "src/games/{grape-ninja,grape-harvest,wine-target,sommelier-challenge,wine-quiz}", "src/{scenes,components,effects,objects,ui,data,styles,main.js}", "index.html", "package.json", "vite.config.js", "README.md", "PROJECT_STATE.md", "IMPLEMENTATION_LOG.md", "public/assets/{models,textures,audio,fonts}".

## Tasks
- T1 — Scaffold: package.json, vite.config.js, index.html, .gitignore, directory tree, git feature branch | Specs: S1.1, S11.4 | Route: parent | Commit: pending
- T2 — Core runtime: utils, Resources, PerformanceManager, PostFX, SceneManager, InputManager (Pointer Events, multi-touch, swipe segments, raycast, fullscreen/kiosk guards) | Specs: S1.2, S1.3, S9.3, S10.1, S10.4 | Route: parent | Commit: pending
- T3 — Core services: AudioManager (local files + WebAudio, unlock on first gesture), StorageManager (IndexedDB + LocalStorage prefs + fallback), ScoreManager (best, rank, history, global ranking), AssetManager | Specs: S8.1, S9.1, S9.2, S10.3 | Route: parent | Commit: pending
- T4 — Procedural 3D library: PBR materials, canvas textures, models (grapes, clusters, leaf, bottle, glass, barrel, cork, corkscrew, fruits, crate, stone, dry leaf, target, vineyard backdrop), ParticleSystem, SliceTrail | Specs: S1.4 | Route: parent | Commit: pending
- T5 — UI layer: DOM HUD, tutorial overlay (skippable), countdown, results screen, toasts, buttons, CSS design system 1080×1920 | Specs: S8.2, S10.5, S2.1 | Route: parent | Commit: pending
- T6 — Grape Ninja game module | Specs: S3.1, S3.2, S3.3, S3.4 | Route: worker | Commit: pending
- T7 — La Cosecha Perfecta game module (Rapier) | Specs: S4.1, S4.2, S4.3 | Route: worker | Commit: pending
- T8 — Wine Target game module (Rapier) | Specs: S5.1, S5.2, S5.3 | Route: worker | Commit: pending
- T9 — Sommelier Challenge game module | Specs: S6.1, S6.2, S6.3 | Route: worker | Commit: pending
- T10 — El Gran Enólogo game module + src/data/questions.json (>=100, 3 difficulties, 11 categories) | Specs: S7.1, S7.2, S7.3, S7.4 | Route: worker | Commit: pending
- T11 — Procedural local audio assets: scripts/generate-audio.mjs + public/assets/audio/*.wav (menu + 4 game loops + SFX) | Specs: S9.1, S9.2 | Route: worker | Commit: pending
- T12 — Main menu 3D scene, attract/demo mode, GameManager wiring, game registry, main.js, index.html, styles integration, global ranks panel | Specs: S2.1, S2.2, S2.3, S10.1, S10.2, S11.1 | Route: parent | Commit: pending
- T13 — Verification: unit tests (node --test), questions/content validator, headless Chrome CDP smoke test over the production build, fix defects | Specs: S11.1 | Route: parent | Commit: pending
- T14 — Docs + delivery: README.md, PROJECT_STATE.md, IMPLEMENTATION_LOG.md, docs/ARCHITECTURE.md, production build in dist/ | Specs: S11.2, S11.3, S11.4 | Route: parent | Commit: pending

## Log
- L1 — User original request (Spanish, 2026-12-17): verbatim in `odd/tasks/wine-arcade.prompt.md`. One-shot persistent build of complete WINE ARCADE for 42" portrait touch totem, 5 games, no placeholders, production build + tests.
- L2 — User: "si a todo no me preguntres nada" → full autonomy granted, no confirmation questions.
- L3 — Environment: C:/projects-00/totemGames empty; Node v24.15.0, npm 11.12.1; npm registry reachable (three 0.187.0, gsap 3.15.1, @dimforge/rapier3d-compat 0.21.0, vite 8.4.4); Chrome + Edge installed (headless CDP smoke testing feasible). Target root C:/projects-00/totemGames/wine-arcade, git branch feature/wine-arcade.
