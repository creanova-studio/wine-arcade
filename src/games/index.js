/**
 * The five VINO A RODRÍGUEZ — VIVÍ LA EXPERIENCIA stations.
 * Each module is lazily loaded through Vite's import.meta.glob so the menu
 * stays light and Rapier / the question bank only load with their game.
 *
 * `card` names the 3D illustration used by the menu scene.
 */
export const GAMES = [
  {
    id: 'grape-ninja',
    title: 'Grape Ninja',
    shortTitle: 'Grape Ninja',
    subtitle: 'Desafío de la Vendimia',
    fullTitle: 'Grape Ninja — Desafío de la Vendimia',
    tagline: 'Cortá al vuelo',
    description: 'Deslizá el dedo y cortá racimos tintos y blancos, frutas y corchos dorados. Esquivá lo podrido.',
    accent: '#C42B57',
    card: 'ninja',
    tutorial: {
      title: '¡A cortar la vendimia!',
      lines: ['Deslizá el dedo sobre racimos y frutas para cortarlos.', 'Corcho dorado: 50 puntos. Racimo: 20. Fruta: 10.', 'No toques lo podrido ni las barricas: perdés una vida.'],
      demo: 'swipe',
      accent: '#C42B57',
    },
    hud: { timer: 'countdown', lives: 3, combo: true, extra: null, accent: '#C42B57' },
  },
  {
    id: 'grape-harvest',
    title: 'La Cosecha Perfecta',
    shortTitle: 'La Cosecha',
    subtitle: 'Vendimia Challenge',
    fullTitle: 'La Cosecha Perfecta — Vendimia Challenge',
    tagline: 'Atrapá lo mejor',
    description: 'Movés la canasta con el dedo y atrapás uvas y frutas. Esquivá piedras, hojas secas y fruta podrida.',
    accent: '#7FA35A',
    card: 'harvest',
    tutorial: {
      title: 'Llená la canasta',
      lines: ['Arrastrá el dedo por la pantalla para mover la canasta.', 'Uvas y frutas suman 10. Racimo especial 25, dorado 50.', 'Piedras, hojas secas y fruta podrida restan 15.'],
      demo: 'drag',
      accent: '#7FA35A',
    },
    hud: { timer: 'countdown', lives: 0, combo: false, extra: 'Aciertos: 0', accent: '#7FA35A' },
  },
  {
    id: 'wine-target',
    title: 'Wine Target',
    shortTitle: 'Wine Target',
    subtitle: 'Puntería de Bodega',
    fullTitle: 'Wine Target — Puntería de Bodega',
    tagline: 'Puntería de bodega',
    description: 'Tocá la pantalla para lanzar corchos contra dianas, botellas, barricas y racimos. Precisión de bodega.',
    accent: '#D6B77A',
    card: 'target',
    tutorial: {
      title: 'Apuntá y lanzá',
      lines: ['Tocá un objetivo de la bodega para lanzar un corcho.', 'Cada objetivo vale distinto: el dorado paga 50.', 'Los blancos se mueven: anticipá el disparo.'],
      demo: 'aim',
      accent: '#D6B77A',
    },
    hud: { timer: 'countdown', lives: 0, combo: true, extra: 'Precisión 100%', accent: '#D6B77A' },
  },
  {
    id: 'sommelier-challenge',
    title: 'Sommelier Challenge',
    shortTitle: 'Sommelier',
    subtitle: 'Memoria del Vino',
    fullTitle: 'Sommelier Challenge — Memoria del Vino',
    tagline: 'Memoria y elegancia',
    description: 'Volteá las cartas 3D y encontrá las parejas: vinos, copas, racimos, aromas y picada.',
    accent: '#B06A8E',
    card: 'memory',
    tutorial: {
      title: 'Encontrá las parejas',
      lines: ['Tocá dos cartas para darlas vuelta.', 'Si son iguales quedan descubiertas y suman.', 'Menos errores y más velocidad: más puntos.'],
      demo: 'memory',
      accent: '#B06A8E',
    },
    hud: { timer: 'countup', lives: 0, combo: false, extra: 'Elegí un nivel', accent: '#B06A8E' },
  },
  {
    id: 'wine-quiz',
    title: 'El Gran Enólogo',
    shortTitle: 'El Gran Enólogo',
    subtitle: 'Trivia Vino a Rodríguez',
    fullTitle: 'El Gran Enólogo — Trivia Vino a Rodríguez',
    tagline: 'Desafío de sabores',
    description: 'Trivia del vino: varietales, bodegas, regiones argentinas, maridajes y más. Respondé rápido y sumá racha.',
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
  return {
    ...meta,
    ...exported,
    id: meta.id,
    title: meta.title,
    subtitle: meta.subtitle,
    fullTitle: meta.fullTitle,
    accent: exported.accent || meta.accent,
    description: meta.description,
  };
}
