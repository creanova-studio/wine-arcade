/**
 * The five WINE ARCADE games. Each module is lazily loaded through Vite's
 * import.meta.glob so the menu stays light and Rapier/quiz data only load when
 * their game is opened.
 *
 * `card` names the 3D illustration used by the menu scene.
 */
export const GAMES = [
  {
    id: 'grape-ninja',
    title: 'Grape Ninja',
    tagline: 'Cortá al vuelo',
    description: 'Deslizá el dedo y cortá racimos, frutas y racimos dorados. Evitá los racimos podridos.',
    accent: '#C4405A',
    card: 'ninja',
    tutorial: {
      title: 'Cortá con el dedo',
      lines: ['Deslizá el dedo sobre las uvas y frutas para cortarlas.', 'Racimo dorado: 50 puntos. Fruta: 10. Racimo: 20.', 'No toques los racimos podridos: perdés una vida.'],
      demo: 'swipe',
      accent: '#C4405A',
    },
    hud: { timer: 'countdown', lives: 3, combo: true, extra: null, accent: '#C4405A' },
  },
  {
    id: 'grape-harvest',
    title: 'La Cosecha Perfecta',
    tagline: 'Atrapá lo mejor',
    description: 'Movés la canasta con el dedo y atrapás uvas y frutas. Esquivá piedras, hojas secas y frutas podridas.',
    accent: '#7FA35A',
    card: 'harvest',
    tutorial: {
      title: 'Llená la canasta',
      lines: ['Arrastrá el dedo por la pantalla para mover la canasta.', 'Uvas y frutas suman. Racimo dorado: 50 puntos.', 'Piedras, hojas secas y frutas podridas restan 15.'],
      demo: 'drag',
      accent: '#7FA35A',
    },
    hud: { timer: 'countdown', lives: 0, combo: false, extra: 'Aciertos: 0', accent: '#7FA35A' },
  },
  {
    id: 'wine-target',
    title: 'Wine Target',
    tagline: 'Puntería de bodega',
    description: 'Tocá la pantalla para apuntar y lanzar corchos contra dianas, botellas, barricas y racimos.',
    accent: '#D6AD62',
    card: 'target',
    tutorial: {
      title: 'Apuntá y lanzá',
      lines: ['Tocá un objetivo de la bodega para lanzar un corcho.', 'Cada objetivo vale distinto: el dorado paga 50.', 'Los blancos se mueven: anticipá el disparo.'],
      demo: 'aim',
      accent: '#D6AD62',
    },
    hud: { timer: 'countdown', lives: 0, combo: true, extra: 'Precisión 100%', accent: '#D6AD62' },
  },
  {
    id: 'sommelier-challenge',
    title: 'Sommelier Challenge',
    tagline: 'Memoria y elegancia',
    description: 'Volteá las tarjetas 3D y encontrá las parejas de objetos del mundo del vino.',
    accent: '#B07AB8',
    card: 'memory',
    tutorial: {
      title: 'Encontrá las parejas',
      lines: ['Tocá dos tarjetas para darlas vuelta.', 'Si son iguales quedan descubiertas y suman.', 'Menos errores y más velocidad: más puntos.'],
      demo: 'memory',
      accent: '#B07AB8',
    },
    hud: { timer: 'countup', lives: 0, combo: false, extra: 'Parejas 0/6', accent: '#B07AB8' },
  },
  {
    id: 'wine-quiz',
    title: 'El Gran Enólogo',
    tagline: 'Desafío de sabores',
    description: 'Respondé preguntas del mundo del vino: variedades, regiones argentinas, crianza y maridajes.',
    accent: '#E0A458',
    card: 'quiz',
    tutorial: {
      title: 'Demostrá cuánto sabés',
      lines: ['Elegí una de las cuatro respuestas antes que se acabe el tiempo.', 'Respuesta correcta: 100 puntos y bonificación por rapidez.', 'La racha de aciertos multiplica tu puntuación.'],
      demo: 'quiz',
      accent: '#E0A458',
    },
    hud: { timer: 'countdown', lives: 0, combo: true, extra: 'Racha 0', accent: '#E0A458' },
  },
];

const loaders = import.meta.glob('./*/index.js');

export function getGameMeta(id) {
  return GAMES.find((g) => g.id === id) || null;
}

/** Load a game module merged with its registry metadata (title, accent, hud, tutorial, create, ...). */
export async function loadGame(id) {
  const meta = getGameMeta(id);
  if (!meta) throw new Error(`Juego desconocido: ${id}`);
  const loader = loaders[`./${id}/index.js`];
  if (!loader) throw new Error(`Módulo no encontrado para ${id}`);
  const mod = await loader();
  const exported = mod.default || mod;
  return { ...meta, ...exported, id: meta.id, title: meta.title, accent: exported.accent || meta.accent, description: meta.description };
}
