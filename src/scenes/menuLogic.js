/**
 * Pure layout, hit-test, parallax and attract-mode helpers for the main menu.
 * No Three.js or DOM imports so the rules stay unit-testable in Node.
 */

/** Design caps (world units at z = 0, 1080x1920 portrait reference). */
export const MENU_MAX_STATION_WIDTH = 6.3;

/** Aspect ratio of the official brand lockup PNG (494 x 178). */
export const HERO_LOGO_ASPECT = 494 / 178;

/**
 * Size of the hero logo plane so the whole lockup fits inside the medallion:
 * bounded by a fraction of the medallion diameter (`maxRatio`) and by keeping
 * every corner of the plane inside the medallion circle with a margin.
 * Default ratio 0.86 enlarges the lockup for legibility while keeping corners
 * at ~0.91 r (< r). Invalid input degrades to a finite, positive plane.
 */
export function heroLogoFit(radius, aspect = HERO_LOGO_ASPECT, maxRatio = 0.86) {
  const r = Number.isFinite(radius) && radius > 0 ? radius : 1;
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : HERO_LOGO_ASPECT;
  const ratio = Number.isFinite(maxRatio) && maxRatio > 0 && maxRatio <= 1 ? maxRatio : 0.86;
  const byDiameter = 2 * r * ratio;
  // Corner distance of a w x (w/a) plane is (w/2) * sqrt(1 + 1/a^2); keep it <= 0.95 r.
  const byCorners = (1.9 * r) / Math.sqrt(1 + 1 / (a * a));
  const width = Math.min(byDiameter, byCorners);
  return { width, height: width / a };
}
export const MENU_MAX_HERO_WIDTH = 6.2;
export const MENU_STATION_HERO_MAX_WIDTH = 2.8;

/**
 * Uniform horizontal scale needed so a designed backdrop panorama (width in
 * world units) still covers the visible bounds at its depth on ultrawide
 * viewports. Never below 1 (panoramas are cropped, never squashed, in narrow
 * and 16:9 viewports) and safe on invalid input.
 */
export function backdropCoverScale(visibleWidth, designWidth) {
  const w = Number(visibleWidth);
  const d = Number(designWidth);
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(d) || d <= 0) return 1;
  return Math.max(1, w / d);
}

function parseBounds(bounds) {
  const left = Number(bounds?.left) || 0;
  const right = Number(bounds?.right) || 0;
  const bottom = Number(bounds?.bottom) || 0;
  const top = Number(bounds?.top) || 0;
  const width = bounds?.width ?? Math.abs(right - left);
  const height = bounds?.height ?? Math.abs(top - bottom);
  const cx = Number.isFinite(bounds?.cx) ? bounds.cx : (left + right) / 2;
  return { left, right, bottom, top, width, height, cx };
}

/**
 * Hero-only layout: the logo medallion is the single 3D element and sits in
 * the upper-middle band, leaving the bottom band free for the JUGAR button.
 *
 * @param {{left:number,right:number,bottom:number,top:number,width:number,height:number,cx?:number}} bounds
 */
export function computeHeroLayout(bounds) {
  const { bottom, top, width, height, cx } = parseBounds(bounds);
  const heroWidth = Math.min(width * 0.92, MENU_MAX_HERO_WIDTH);
  const heroHeight = height * 0.36;
  const heroCenterY = top - height * 0.36;
  const footerHeight = height * 0.18;
  return {
    hero: { centerY: heroCenterY, width: heroWidth, height: heroHeight, cx },
    footerTop: bottom + footerHeight,
  };
}

/**
 * Compute the 9:16 portrait menu layout from the visible world bounds at z = 0.
 * - hero (logo medallion) occupies the top band.
 * - station cards form one non-overlapping vertical column below it.
 * - footerTop leaves room for the DOM footer panel at the bottom.
 *
 * @param {{left:number,right:number,bottom:number,top:number,width:number,height:number,cx?:number}} bounds
 * @param {number} [stationCount=5]
 */
export function computeMenuLayout(bounds, stationCount = 5) {
  const { left, right, bottom, top, width, height, cx } = parseBounds(bounds);
  const count = Math.max(1, Math.floor(Number(stationCount) || 1));

  const marginY = height * 0.015;
  const heroHeight = height * 0.14;
  const heroWidth = Math.min(width * 0.88, MENU_STATION_HERO_MAX_WIDTH);
  const footerHeight = height * 0.19;
  const gap = height * 0.011;

  const topStart = top - marginY;
  // Compact logo hangs from the top band (well clear of the first card once
  // the hero medallion is projected from HERO_Z).
  const heroCenterY = topStart - heroHeight;
  const heroBottom = heroCenterY - heroHeight / 2;
  const footerTop = bottom + footerHeight;

  const columnTop = heroBottom - height * 0.01;
  const columnBottom = footerTop + height * 0.01;
  const available = Math.max(0.1, columnTop - columnBottom);
  const stationHeight = Math.max(0.1, (available - gap * (count - 1)) / count);
  // Cap the card width so wide/landscape bounds keep a centred portrait-like
  // card column instead of stretching the cards across the whole viewport.
  const stationWidth = Math.min(width * 0.9, MENU_MAX_STATION_WIDTH);
  const step = stationHeight + gap;
  const firstCenter = columnTop - stationHeight / 2;

  const stations = [];
  for (let i = 0; i < count; i++) {
    stations.push({
      index: i,
      x: cx,
      y: firstCenter - step * i,
      width: stationWidth,
      height: stationHeight,
    });
  }

  return {
    hero: { centerY: heroCenterY, width: heroWidth, height: heroHeight },
    stations,
    footerTop,
  };
}

// ---------------------------------------------------------------------------
// Menu view state machine (pure)
// ---------------------------------------------------------------------------
/**
 * Turn-flow views: `boot` → `hero` → `player` (name entry modal) → `stations`
 * → `playing` → `results`. `results` can replay, switch station (stations, same
 * player) or end the turn (hero). Idle/attract always return to `hero`.
 *
 * Events: `boot`, `play`, `confirm`, `cancel`, `start`, `finish`, `replay`,
 * `switch`, `end`, `idle`, `attract`, `exit`.
 * Unknown events keep the current view; unknown states behave like `hero`.
 */
const MENU_TRANSITIONS = {
  boot: { boot: 'hero' },
  hero: { play: 'player', start: 'playing', attract: 'hero', idle: 'hero' },
  player: { confirm: 'stations', cancel: 'hero', play: 'player', idle: 'hero' },
  stations: { play: 'player', start: 'playing', idle: 'hero', attract: 'hero', end: 'hero' },
  playing: { finish: 'results', exit: 'stations', idle: 'hero' },
  results: { replay: 'playing', switch: 'stations', end: 'hero', idle: 'hero' },
};

/** Normalize a 3D menu view name: anything that is not `stations` is `hero`. */
export function normalizeMenuView(view) {
  return view === 'stations' ? 'stations' : 'hero';
}

/**
 * Pure turn-flow state machine transition.
 * @param {string} current
 * @param {string} event
 * @returns {string} next view
 */
export function nextMenuView(current, event) {
  const state = Object.prototype.hasOwnProperty.call(MENU_TRANSITIONS, current) ? current : 'hero';
  const next = MENU_TRANSITIONS[state][event];
  return next || state;
}

/**
 * Rect containment against the station cards with a small touch padding.
 * @returns {number} station index or -1
 */
export function hitTestStation(layout, x, y, padding = 0.06) {
  if (!layout?.stations) return -1;
  for (const s of layout.stations) {
    const hw = s.width / 2 + padding;
    const hh = s.height / 2 + padding;
    if (Math.abs(x - s.x) <= hw && Math.abs(y - s.y) <= hh) return s.index;
  }
  return -1;
}

/**
 * Parallax offset vector for a layer at the given depth factor.
 * Pointer right/down moves layers opposite for a 3D parallax feel.
 */
export function parallaxOffset(nx, ny, strength, factor, out = null) {
  const x = (-nx * strength * factor) || 0;
  const y = (ny * strength * 0.6 * factor) || 0;
  if (out) {
    out.x = x;
    out.y = y;
    return out;
  }
  return { x, y };
}

/**
 * Camera pose that focuses a station during attract mode.
 * Negative / out-of-range indexes return the hero overview pose.
 */
export function attractCameraTarget(index, layout) {
  const station = Number.isInteger(index) ? layout?.stations?.[index] : null;
  if (!station) {
    return { x: 0, y: 0, z: 15, lookY: 0, lookZ: 0 };
  }
  return {
    x: station.x * 0.15,
    y: station.y * 0.55,
    z: 11.4,
    lookY: station.y * 0.5,
    lookZ: 0,
  };
}

/**
 * Attract mode walk: hero overview first, then each station in sequence, looping.
 */
export function attractSequence(elapsed, dwell = 2.3, count = 5) {
  const d = Number.isFinite(dwell) && dwell > 0 ? dwell : 2.3;
  const n = Math.max(0, Math.floor(Number.isFinite(count) ? count : 5));
  const t = Number.isFinite(elapsed) && elapsed > 0 ? elapsed : 0;
  const step = Math.floor(t / d) % (n + 1);
  if (step === 0) return { phase: 'hero', index: -1 };
  return { phase: 'station', index: step - 1 };
}

/** Maximum rows the hero ranking panel renders. */
export const MENU_RANKING_LIMIT = 8;

/**
 * Sanitise the stored player leaderboard into display rows for the hero
 * ranking panel. Invalid/non-object entries are skipped without consuming a
 * position; blank names fall back to `Jugador`, totals clamp to a non-negative
 * integer and `limit` defaults to `MENU_RANKING_LIMIT` when non-finite.
 * Returns `[{ pos, name, total }]`.
 */
export function rankingRows(leaderboard, limit = MENU_RANKING_LIMIT) {
  if (!Array.isArray(leaderboard)) return [];
  const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : MENU_RANKING_LIMIT;
  const rows = [];
  for (const entry of leaderboard) {
    if (!entry || typeof entry !== 'object') continue;
    if (rows.length >= max) break;
    const name = String(entry.name ?? entry.player ?? '').trim() || 'Jugador';
    const rawTotal = Number(entry.total ?? entry.score);
    const total = Number.isFinite(rawTotal) ? Math.max(0, Math.round(rawTotal)) : 0;
    rows.push({ pos: rows.length + 1, name, total });
  }
  return rows;
}

/**
 * Resolve the ranking game selection against the available games list:
 * keep `gameId` when it exists, otherwise the first game's id, or `null` when
 * there are no games.
 */
export function resolveRankingGame(games, gameId) {
  const list = Array.isArray(games) ? games : [];
  if (!list.length) return null;
  const match = list.find((g) => g?.id === gameId);
  if (match) return match.id;
  return list[0]?.id ?? null;
}

/**
 * Station-turn progress label: `'played/total'` (e.g. `'2/5'`). Counts clamp
 * to non-negative integers; `played` never exceeds `total`, and a missing or
 * non-positive total degrades to `'0/0'`.
 */
export function progressLabel(progress) {
  const total = Math.max(0, Math.floor(Number(progress?.total) || 0));
  const rawPlayed = Math.max(0, Math.floor(Number(progress?.played) || 0));
  const played = total > 0 ? Math.min(rawPlayed, total) : 0;
  return `${played}/${total}`;
}

/**
 * Score pill text drawn on a played station card. The score sanitises to a
 * non-negative rounded integer so invalid/negative input reads `0`.
 */
export function playedScoreLabel(score) {
  const n = Number(score);
  const safe = Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  return `TU PUNTAJE ${safe}`;
}

/**
 * Number of lines needed to wrap `text` at `maxChars` characters per line.
 * Long words are split across lines. Empty text counts as 0 lines.
 */
export function wrapCountLines(text, maxChars) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return 0;
  const limit = Math.max(1, Math.floor(Number(maxChars) || 1));
  const words = clean.split(' ');
  let lines = 1;
  let current = 0;
  for (const word of words) {
    if (current > 0) {
      if (current + 1 + word.length <= limit) {
        current += 1 + word.length;
        continue;
      }
      lines += 1;
      current = 0;
    }
    let remaining = word;
    while (remaining.length > limit) {
      remaining = remaining.slice(limit);
      lines += 1;
    }
    current = remaining.length;
  }
  return lines;
}
