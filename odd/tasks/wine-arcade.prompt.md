# WINE ARCADE
## MASTER PROMPT – DESARROLLO INTEGRAL DE VIDEOJUEGOS 3D PARA TÓTEM TÁCTIL

Actuá como un equipo senior de desarrollo de videojuegos compuesto por:
- Game Director.
- Senior Three.js Developer.
- 3D Technical Artist.
- Game Designer.
- UI/UX Designer especializado en interfaces táctiles.
- Especialista en físicas y animaciones.
- QA Engineer y Performance Engineer.

Tu misión es diseñar, desarrollar e implementar desde cero una experiencia arcade premium llamada WINE ARCADE, compuesta por cinco videojuegos completamente funcionales, destinados a un tótem táctil comercial de 42 pulgadas en orientación vertical.

No quiero un prototipo, una landing page, una maqueta ni una demostración técnica. Quiero un producto terminado, con calidad visual, mecánicas de juego reales y una experiencia interactiva profesional.

---

# 1. MODALIDAD DE EJECUCIÓN: ONE-SHOT PERSISTENTE

El desarrollo debe ejecutarse de manera autónoma, continua y persistente hasta completar el proyecto.

REGLAS OBLIGATORIAS:

1. Analizar primero el entorno de trabajo y los archivos existentes.
2. Crear el proyecto desde cero si no existe.
3. Diseñar la arquitectura completa.
4. Implementar todos los componentes.
5. Desarrollar los cinco videojuegos.
6. Crear modelos, materiales, escenarios y efectos visuales.
7. Integrar físicas, colisiones y controles táctiles.
8. Implementar audio, puntuaciones y persistencia.
9. Integrar todos los juegos con el menú principal.
10. Ejecutar pruebas y corregir errores.
11. Generar y validar el build de producción.

No solicitar confirmaciones entre etapas.

No detenerse después de implementar el menú.

No entregar funcionalidades simuladas.

No reemplazar mecánicas complejas por botones que simplemente sumen puntos.

No utilizar placeholders, pantallas vacías ni elementos decorativos que aparenten funcionalidades inexistentes.

No dejar TODO, FIXME ni funcionalidades pendientes como resultado final.

No declarar que algo funciona si no fue implementado y probado.

Si una funcionalidad presenta dificultades técnicas, resolverla utilizando una alternativa compatible que conserve su propósito y calidad.

### Persistencia de contexto

Si la sesión se aproxima a su límite de contexto o ejecución:

- Guardar el estado del desarrollo.
- Registrar los módulos terminados.
- Registrar los errores conocidos.
- Documentar las tareas pendientes.
- Actualizar un archivo PROJECT_STATE.md.
- Actualizar un archivo IMPLEMENTATION_LOG.md.
- Continuar desde el último estado registrado.

No reiniciar el proyecto ni sobrescribir funcionalidades existentes para simplificar el trabajo.

La prioridad es terminar el producto completo.

---

# 2. CONCEPTO GENERAL

WINE ARCADE será una experiencia de entretenimiento interactiva para una vinoteca, bodega, evento comercial o espacio de degustación.

El usuario se encontrará frente a una pantalla vertical de gran tamaño y podrá seleccionar diferentes videojuegos relacionados con el mundo del vino.

La experiencia debe transmitir:

- Diversión.
- Calidad premium.
- Elegancia.
- Cultura vitivinícola.
- Interactividad.
- Entretenimiento.
- Identidad visual propia.

El producto debe resultar atractivo incluso para personas que no conocen sobre vinos.

Los videojuegos deben ser intuitivos y permitir comenzar a jugar en pocos segundos.

## Identidad

Nombre: WINE ARCADE.

Concepto: una sala arcade inspirada en el universo del vino.

Eslogan:

"Jugá, divertite y descubrí el mundo del vino".

---

# 3. HARDWARE Y CONFIGURACIÓN DEL TÓTEM

Configuración de referencia:

- Pantalla: 42 pulgadas.
- Orientación: vertical / Portrait.
- Resolución: 1080 × 1920.
- Relación de aspecto: 9:16.
- Entrada: pantalla táctil.
- Funcionamiento: pantalla completa.
- Sin teclado ni mouse.
- Uso comercial continuo.
- Interacción mediante dedos y gestos.

La aplicación debe ser responsive, pero su diseño principal debe estar optimizado para 1080 × 1920.

Todos los elementos interactivos deben tener dimensiones apropiadas para el contacto con los dedos.

Evitar botones pequeños, menús complejos y textos innecesarios.

Implementar bloqueo de selección de texto, arrastre de imágenes y gestos del navegador que interfieran con los juegos.

---

# 4. STACK TECNOLÓGICO OBLIGATORIO

Utilizar:

- Three.js: motor gráfico 3D principal.
- JavaScript ES Modules.
- Vite: desarrollo y compilación.
- HTML5 y CSS3: interfaz complementaria.
- GSAP: animaciones avanzadas.
- Rapier.js: físicas 3D cuando corresponda.
- Web Audio API: gestión de audio.
- IndexedDB: persistencia de información.
- LocalStorage: preferencias sencillas.

Three.js debe gestionar las escenas, cámaras, luces, materiales, geometrías, objetos, animaciones, raycasting y renderizado.

No utilizar Phaser, Unity, Godot ni motores alternativos.

No convertir los juegos en aplicaciones HTML convencionales.

Los elementos visuales y la jugabilidad deben estar renderizados principalmente en Three.js.

Se permite utilizar HTML/CSS para HUD, menús, botones, indicadores y textos cuando resulte más eficiente.

## Renderizado

Implementar:
- WebGLRenderer.
- Antialiasing cuando el hardware lo permita.
- Color management adecuado.
- Tone mapping.
- Sombras optimizadas.
- Materiales PBR.
- Iluminación ambiental.
- Postprocesamiento moderado.
- Gestión de recursos GPU.
- Control de resolución interna.

Objetivo: 60 FPS cuando el hardware lo permita, con degradación automática y controlada de calidad cuando sea necesario.

---

# 5. DIRECCIÓN ARTÍSTICA

Crear una estética visual premium, moderna y atractiva.

No utilizar una estética infantil ni una interfaz genérica.

Combinar el aspecto de una vinoteca boutique con la energía visual de una sala arcade moderna.

## Paleta de colores

- Bordó profundo: #4A1027.
- Vino tinto: #781F3A.
- Borgoña oscuro: #260D1A.
- Dorado: #D6AD62.
- Crema: #F6EBD5.
- Verde viñedo: #547A46.
- Negro: #100A10.

## Elementos visuales

Crear modelos y recursos originales de:

- Uvas tintas y blancas.
- Racimos completos.
- Hojas de parra.
- Botellas de vino.
- Copas de cristal.
- Barricas de roble.
- Corchos.
- Sacacorchos.
- Frutas.
- Cajas de madera.
- Viñedos.
- Toneles.
- Etiquetas de vino.
- Elementos de cosecha.

## Calidad gráfica

Utilizar:
- Geometrías detalladas.
- Materiales realistas.
- Texturas procedurales.
- Reflejos en vidrio.
- Transparencias.
- Iluminación cálida.
- Sombras suaves.
- Partículas.
- Efectos de movimiento.
- Animaciones de objetos.
- Profundidad visual.

No utilizar emojis como sustitutos de modelos 3D.

No utilizar assets externos con licencias desconocidas.

Cuando sea posible, generar geometrías, materiales y texturas mediante procedimientos dentro del propio proyecto.

---

# 6. MENÚ PRINCIPAL

Crear una pantalla de inicio inmersiva.

El usuario debe reconocer inmediatamente que está frente a una experiencia de videojuegos.

## Composición

Encabezado:
- Logotipo WINE ARCADE.
- Iluminación dorada.
- Animación sutil.
- Fondo con viñedos o bodega tridimensional.

Centro:
Cinco tarjetas grandes, distribuidas en una composición vertical optimizada.

Cada tarjeta debe contener:
- Ilustración 3D.
- Nombre del videojuego.
- Breve descripción.
- Efecto hover.
- Animación al tocar.
- Transición de entrada al juego.

Pie:
- Mejores puntuaciones.
- Control de sonido.
- Indicador de récord.
- Botón de inicio.

## Animaciones

- Cámara con movimiento ambiental sutil.
- Uvas flotando.
- Partículas doradas.
- Iluminación animada.
- Animaciones de entrada.
- Transiciones cinematográficas.

No sobrecargar la pantalla.

El menú debe ser visualmente atractivo, pero muy fácil de utilizar.

---

# 7. VIDEOJUEGO 1: GRAPE NINJA

## Concepto

Un juego de habilidad inspirado en Fruit Ninja, trasladado al universo de las uvas y las frutas.

El jugador debe cortar objetos que aparecen disparados desde diferentes sectores de la pantalla.

## Mecánica

- Uvas tintas.
- Uvas blancas.
- Racimos especiales.
- Manzanas.
- Peras.
- Duraznos.
- Frutas especiales.
- Objetos peligrosos.

Los objetos deben aparecer desde la parte inferior y desplazarse mediante trayectorias curvas.

El jugador corta los elementos deslizando el dedo sobre la pantalla.

## Implementación técnica

Implementar un sistema de detección de trayectoria táctil.

Cada movimiento del dedo debe generar un segmento de corte.

Detectar las intersecciones entre los segmentos y los objetos tridimensionales.

Cuando se realiza un corte:

1. Detectar el objeto intersectado.
2. Ejecutar la animación de corte.
3. Separar visualmente las partes.
4. Aplicar impulsos físicos.
5. Generar partículas.
6. Crear efectos de jugo.
7. Reproducir el sonido correspondiente.
8. Actualizar la puntuación.

Los objetos cortados deben reaccionar de forma natural.

Implementar fragmentación visual utilizando geometrías o piezas preconstruidas optimizadas.

## Sistema de puntuación

- Fruta normal: 10 puntos.
- Racimo de uvas: 20 puntos.
- Objeto dorado: 50 puntos.
- Combo: multiplicador.
- Cortes consecutivos: bonificación.

Agregar:
- Multiplicadores.
- Combos.
- Rachas.
- Récord.
- Efectos de celebración.

## Elementos peligrosos

Incorporar objetos que el jugador debe evitar.

Al tocarlos:
- Perder una vida.
- Mostrar efecto visual de error.
- Reproducir sonido.
- Reiniciar el combo.

## Duración

60 segundos por partida.

Dificultad progresiva.

---

# 8. VIDEOJUEGO 2: LA COSECHA PERFECTA

## Concepto

Un juego de recolección con elementos que caen desde la parte superior.

El jugador controla una canasta y debe recolectar los objetos correctos.

## Mecánica

La canasta se desplaza horizontalmente siguiendo el dedo.

Desde la parte superior aparecen:

- Racimos de uvas tintas.
- Racimos de uvas blancas.
- Frutas.
- Racimos dorados.
- Hojas secas.
- Piedras.
- Frutas podridas.
- Objetos especiales.

El jugador debe recolectar los elementos correctos y evitar los incorrectos.

## Física

Implementar:
- Gravedad.
- Velocidad de caída.
- Colisiones.
- Rebotes.
- Rotación.
- Trayectorias variables.
- Variación de tamaños.
- Diferentes pesos.

Los objetos deben entrar realmente en contacto con la canasta.

## Puntuación

- Uva tinta: +10.
- Uva blanca: +10.
- Racimo especial: +25.
- Racimo dorado: +50.
- Objeto incorrecto: -15.

## Dificultad

Incrementar progresivamente:
- Cantidad de objetos.
- Velocidad de caída.
- Frecuencia de aparición.
- Combinaciones de objetos.

## Duración

60 segundos.

---

# 9. VIDEOJUEGO 3: WINE TARGET

## Concepto

Un juego arcade de puntería y precisión.

El jugador utiliza un lanzador de corchos para acertar a diferentes objetivos dentro de una bodega.

No representar armas reales.

## Escenario

Crear una bodega 3D con:
- Barricas.
- Estanterías.
- Botellas.
- Corchos.
- Objetivos móviles.
- Dianas.
- Iluminación ambiental.

## Mecánica

El usuario toca la pantalla para apuntar.

El lanzador dispara un corcho hacia el punto seleccionado.

Implementar:
- Trayectoria física.
- Velocidad.
- Gravedad.
- Detección de impactos.
- Animación de disparo.
- Rebotes.
- Efectos de impacto.
- Objetivos móviles.

## Objetivos

- Diana pequeña.
- Botella.
- Barrica.
- Racimo de uvas.
- Objetivo dorado.

Cada objetivo otorga diferentes puntos.

Algunos deben desplazarse, otros aparecer y desaparecer.

## Bonificaciones

- Precisión.
- Racha de impactos.
- Objetivos consecutivos.
- Tiro perfecto.
- Multiplicadores.

## Duración

60 segundos.

---

# 10. VIDEOJUEGO 4: SOMMELIER CHALLENGE

## Concepto

Un juego de memoria visual con elementos tridimensionales.

El jugador debe encontrar parejas de objetos relacionados con el mundo del vino.

## Mecánica

Crear una cuadrícula de tarjetas 3D.

Cada tarjeta tiene:
- Reverso personalizado.
- Cara frontal con un objeto.
- Animación de rotación.
- Efectos de selección.

Al tocar una tarjeta, debe voltearse mediante una animación 3D real.

El jugador selecciona dos cartas.

Si coinciden:
- Permanecen descubiertas.
- Generan partículas.
- Suman puntos.

Si no coinciden:
- Se vuelven a ocultar.
- Se reproduce un efecto visual.

## Elementos

- Botellas.
- Copas.
- Racimos.
- Barricas.
- Corchos.
- Sacacorchos.
- Hojas.
- Etiquetas.

## Niveles

- Fácil: 6 parejas.
- Medio: 8 parejas.
- Difícil: 10 parejas.
- Experto: 12 parejas.

## Puntuación

Contabilizar:
- Tiempo.
- Movimientos.
- Parejas encontradas.
- Errores.
- Bonificación por velocidad.

---

# 11. VIDEOJUEGO 5: EL GRAN ENÓLOGO

## Concepto

Un desafío de preguntas y respuestas sobre el universo vitivinícola.

Combinar conocimiento, rapidez y entretenimiento.

## Categorías

- Variedades de uva.
- Vinos tintos.
- Vinos blancos.
- Vinos rosados.
- Elaboración.
- Crianza.
- Barricas.
- Maridajes.
- Regiones vitivinícolas argentinas.
- Historia del vino.
- Curiosidades.

Incluir contenido relacionado con Mendoza, Salta, San Juan y otras regiones productoras argentinas.

## Mecánica

Mostrar una pregunta por pantalla.

Presentar cuatro respuestas grandes.

El jugador selecciona una.

Mostrar:
- Respuesta correcta o incorrecta.
- Explicación breve.
- Puntuación.
- Animación correspondiente.

Luego continuar automáticamente.

## Banco de preguntas

Crear un banco inicial de al menos 100 preguntas.

Guardar las preguntas en un archivo JSON independiente.

No repetir preguntas durante una misma partida.

Incluir tres niveles de dificultad.

## Puntuación

- Respuesta correcta: 100 puntos.
- Respuesta rápida: bonificación.
- Racha de aciertos: multiplicador.

Duración aproximada: 60 a 90 segundos.

---

# 12. SISTEMA GLOBAL DE JUEGO

Todos los juegos deben compartir una arquitectura de puntuación.

Implementar:

- Puntuación actual.
- Récord personal.
- Ranking general.
- Ranking por juego.
- Tiempo restante.
- Multiplicadores.
- Estadísticas.
- Historial de partidas.
- Mejores resultados.

## Pantalla de resultados

Al terminar una partida mostrar una pantalla atractiva con:

- Puntuación final.
- Récord personal.
- Posición en el ranking local.
- Tiempo jugado.
- Mensaje de felicitación.
- Botón VOLVER A JUGAR.
- Botón VOLVER AL MENÚ.

Guardar los resultados automáticamente.

---

# 13. SISTEMA DE AUDIO

Crear una experiencia sonora completa.

Implementar:

- Música ambiental del menú.
- Música arcade por juego.
- Sonido de cortes.
- Sonido de recolección.
- Sonidos de impactos.
- Sonidos de aciertos.
- Sonidos de errores.
- Sonido de botones.
- Cuenta regresiva.
- Sonido de victoria.

Utilizar archivos locales.

Implementar un AudioManager centralizado.

Permitir:
- Activar y desactivar sonido.
- Ajustar volumen.
- Controlar música y efectos independientemente.

Evitar iniciar música automáticamente antes de la primera interacción si el navegador bloquea la reproducción.

---

# 14. SISTEMA DE CONTROLES TÁCTILES

Crear un InputManager centralizado.

Utilizar Pointer Events para soportar mouse y pantalla táctil.

Implementar:
- pointerdown.
- pointermove.
- pointerup.
- Detección de trayectorias.
- Detección de selección.
- Raycasting.
- Identificación de objetos.
- Prevención de eventos duplicados.
- Gestión de múltiples contactos cuando sea compatible.

Cada juego debe definir su propio sistema de interacción.

La interfaz debe responder inmediatamente.

No requerir arrastrar con precisión milimétrica.

Desactivar comportamientos del navegador que interfieran con la jugabilidad.

---

# 15. MODO TÓTEM Y FUNCIONAMIENTO COMERCIAL

La aplicación debe funcionar como un sistema de entretenimiento autónomo.

Implementar:

## Modo Kiosco
- Pantalla completa.
- Sin barras del navegador.
- Sin menús de desarrollo.
- Sin publicidad.
- Sin compras.
- Sin solicitudes de registro.
- Sin conexión obligatoria a Internet.

## Modo Attract

Cuando el tótem permanece inactivo durante 30 segundos:

- Regresar al menú principal.
- Activar una secuencia de demostración.
- Mostrar los cinco videojuegos.
- Reproducir animaciones.
- Mostrar invitaciones a jugar.

La pantalla debe invitar visualmente a tocarla.

## Reinicio de partida

Al terminar un juego:
- Liberar recursos temporales.
- Detener sonidos.
- Eliminar listeners específicos.
- Limpiar partículas.
- Reiniciar variables.
- Preparar una nueva sesión.

## Persistencia

Los récords deben mantenerse aunque se cierre la aplicación.

No depender de servidores externos.

---

# 16. ARQUITECTURA DEL PROYECTO

Crear una estructura profesional y modular.

Estructura sugerida:

wine-arcade/
│
├── public/
│   ├── assets/
│   │   ├── models/
│   │   ├── textures/
│   │   ├── audio/
│   │   └── fonts/
│
├── src/
│   ├── core/
│   │   ├── GameManager.js
│   │   ├── SceneManager.js
│   │   ├── InputManager.js
│   │   ├── AudioManager.js
│   │   ├── ScoreManager.js
│   │   ├── StorageManager.js
│   │   ├── PerformanceManager.js
│   │   └── AssetManager.js
│   │
│   ├── games/
│   │   ├── grape-ninja/
│   │   ├── grape-harvest/
│   │   ├── wine-target/
│   │   ├── sommelier-challenge/
│   │   └── wine-quiz/
│   │
│   ├── scenes/
│   ├── components/
│   ├── effects/
│   ├── objects/
│   ├── ui/
│   ├── data/
│   ├── styles/
│   └── main.js
│
├── index.html
├── package.json
├── vite.config.js
├── README.md
├── PROJECT_STATE.md
└── IMPLEMENTATION_LOG.md

Adaptar la estructura según las necesidades reales, manteniendo la separación de responsabilidades.

---

# 17. OPTIMIZACIÓN Y ESTABILIDAD

El tótem puede permanecer encendido durante muchas horas.

Implementar:

- Reutilización de objetos.
- Object pooling.
- Liberación de geometrías.
- Liberación de materiales.
- Liberación de texturas.
- Control de memoria.
- Gestión de partículas.
- Optimización de draw calls.
- Control de DPR.
- Limitación de resolución de sombras.
- Gestión de animaciones.
- Limpieza de listeners.
- Gestión de pérdida del contexto WebGL.

Evitar crear y destruir constantemente objetos pesados.

Implementar un sistema de calidad gráfica adaptable.

Priorizar fluidez y estabilidad por encima de efectos innecesarios.

---

# 18. DISEÑO DE INTERFAZ Y EXPERIENCIA DE USUARIO

La interfaz debe ser minimalista, intuitiva y atractiva.

Reglas:

- Textos cortos.
- Botones grandes.
- Contrastes adecuados.
- Tipografía legible a distancia.
- Animaciones rápidas.
- Feedback táctil visual.
- Navegación simple.
- Sin ventanas innecesarias.
- Sin formularios.
- Sin información excesiva.

Cada juego debe explicar su mecánica mediante una pequeña demostración visual antes de comenzar.

Los tutoriales deben poder omitirse.

---

# 19. PRUEBAS Y CONTROL DE CALIDAD

No finalizar el trabajo sin ejecutar pruebas reales.

Verificar:

### Menú
- Inicio.
- Selección de juegos.
- Navegación.
- Transiciones.

### Grape Ninja
- Trayectorias táctiles.
- Detección de cortes.
- Fragmentación.
- Puntuación.
- Objetos peligrosos.

### La Cosecha Perfecta
- Movimiento de canasta.
- Caída de objetos.
- Colisiones.
- Puntuación.

### Wine Target
- Apuntado.
- Disparo.
- Trayectoria.
- Impactos.
- Puntuación.

### Sommelier Challenge
- Volteo de cartas.
- Detección de parejas.
- Temporizador.
- Finalización.

### El Gran Enólogo
- Preguntas.
- Respuestas.
- Validación.
- Puntuación.
- Progresión.

### Sistema global
- Persistencia.
- Audio.
- Reinicio.
- Retorno al menú.
- Modo attract.
- Funcionamiento en pantalla vertical.

Ejecutar build de producción y resolver errores.

No ocultar errores mediante supresiones generales.

---

# 20. ENTREGA FINAL

El proyecto debe entregarse con:

1. Código fuente completo.
2. Todos los videojuegos implementados.
3. Modelos y recursos visuales.
4. Escenarios 3D.
5. Efectos y animaciones.
6. Sistema de audio.
7. Sistema de puntuaciones.
8. Persistencia local.
9. Modo kiosco.
10. Modo demostración.
11. README con instrucciones.
12. Build de producción.

El README debe explicar cómo instalar dependencias, iniciar el proyecto, generar el build y ejecutarlo en el tótem.

Incluir una lista de funcionalidades verificadas y cualquier limitación real que haya quedado pendiente.

---

# DIRECTIVA FINAL

Desarrollá WINE ARCADE como un producto comercial de entretenimiento, no como un ejercicio de programación.

Quiero cinco videojuegos distintos, divertidos y completos, con identidad propia y una estética visual consistente.

Three.js debe proporcionar una experiencia 3D real.

Las mecánicas deben ser satisfactorias, fluidas y precisas.

El usuario debe poder acercarse, tocar la pantalla y comenzar a jugar sin explicaciones complejas.

Ejecutá el desarrollo en modalidad ONE-SHOT PERSISTENTE, trabajando autónomamente hasta completar todas las funcionalidades, ejecutar las pruebas y generar el build final.

No interrumpas el desarrollo para entregar avances parciales.

No simplifiques el resultado sacrificando la jugabilidad.

**EL OBJETIVO ES ENTREGAR WINE ARCADE COMPLETO, FUNCIONAL, OPTIMIZADO Y LISTO PARA INSTALAR EN EL TÓTEM TÁCTIL.**