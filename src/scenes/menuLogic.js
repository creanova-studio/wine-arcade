/**
 * Pure layout, hit-test, parallax and attract-mode helpers for the main menu.
 * No Three.js or DOM imports so the rules stay unit-testable in Node.
 */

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
  const left = Number(bounds?.left) || 0;
  const right = Number(bounds?.right) || 0;
  const bottom = Number(bounds?.bottom) || 0;
  const top = Number(bounds?.top) || 0;
  const width = bounds?.width ?? Math.abs(right - left);
  const height = bounds?.height ?? Math.abs(top - bottom);
  const cx = Number.isFinite(bounds?.cx) ? bounds.cx : (left + right) / 2;
  const count = Math.max(1, Math.floor(Number(stationCount) || 1));

  const marginY = height * 0.015;
  const heroHeight = height * 0.25;
  const heroWidth = Math.min(width * 0.88, 4.9);
  const footerHeight = height * 0.19;
  const gap = height * 0.01;

  const topStart = top - marginY;
  const heroCenterY = topStart - heroHeight / 2;
  const heroBottom = topStart - heroHeight;
  const footerTop = bottom + footerHeight;

  const columnTop = heroBottom - height * 0.01;
  const columnBottom = footerTop + height * 0.01;
  const available = Math.max(0.1, columnTop - columnBottom);
  const stationHeight = Math.max(0.1, (available - gap * (count - 1)) / count);
  const stationWidth = width * 0.9;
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
