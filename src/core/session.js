/**
 * Pure single-play turn/session rules for the station list, results screen and
 * final summary. No DOM or storage imports so every rule stays unit-testable in
 * Node and reusable by the UI/flow layer (T12b).
 *
 * Exports:
 * - `isStationPlayed(progress, gameId, result)` → boolean. True when the station
 *   has a result object or appears in `progress.playedIds`.
 * - `stationCardState(progress, gameId, result)` →
 *   `{ state: 'open' | 'played', played: boolean, score: number, date: number|null }`.
 *   A played card exposes the station result's score/date; an open card has
 *   `score: 0` and `date: null`. Null/empty progress keeps cards open.
 * - `isTurnComplete(progress)` → boolean. True only when `total > 0` and
 *   `played >= total` (empty/zero-total progress is not complete).
 * - `resultsPrimaryAction(progress)` → `'final'` when the turn is complete,
 *   otherwise `'switch'` (another station).
 * - `nextAfterResults({ progress, resultsAction })` → next view name:
 *   `'switch'` → `'stations'`; `'final'` → `'final'` only when the turn is
 *   complete (otherwise `'stations'`); `'end'` → `'hero'`; unknown/missing action
 *   keeps `'results'`.
 * - `finalLines(finalSummary)` → array of display lines for the final summary:
 *   one line per station (score or "Sin jugar"), then total and ranking
 *   position. Invalid/empty summaries return `[]`.
 */

/** Normalize a progress object (`{ played, total, playedIds, remainingIds }`). */
function progressCounts(progress) {
  const played = Math.max(0, Math.floor(Number(progress?.played) || 0));
  const total = Math.max(0, Math.floor(Number(progress?.total) || 0));
  return { played, total };
}

export function isStationPlayed(progress, gameId, result) {
  if (result && typeof result === 'object') return true;
  const ids = Array.isArray(progress?.playedIds) ? progress.playedIds : [];
  return ids.includes(gameId);
}

export function stationCardState(progress, gameId, result) {
  const played = isStationPlayed(progress, gameId, result);
  if (!played) return { state: 'open', played: false, score: 0, date: null };
  const rawScore = Number(result?.score);
  const score = Number.isFinite(rawScore) ? Math.max(0, Math.round(rawScore)) : 0;
  const rawDate = result?.date;
  const date = typeof rawDate === 'number' && Number.isFinite(rawDate) ? rawDate : null;
  return { state: 'played', played: true, score, date };
}

export function isTurnComplete(progress) {
  const { played, total } = progressCounts(progress);
  return total > 0 && played >= total;
}

export function resultsPrimaryAction(progress) {
  return isTurnComplete(progress) ? 'final' : 'switch';
}

export function nextAfterResults({ progress, resultsAction } = {}) {
  const action = resultsAction;
  if (action === 'switch') return 'stations';
  if (action === 'final') return isTurnComplete(progress) ? 'final' : 'stations';
  if (action === 'end') return 'hero';
  return 'results';
}

export function finalLines(finalSummary) {
  if (!finalSummary || !Array.isArray(finalSummary.games)) return [];
  const lines = finalSummary.games.map((game, index) => {
    const played = game?.played !== false;
    const rawScore = Number(game?.score);
    const score = played && Number.isFinite(rawScore) ? Math.max(0, Math.round(rawScore)) : 0;
    return played ? `Estación ${index + 1}: ${score} pts` : `Estación ${index + 1}: Sin jugar`;
  });
  const rawTotal = Number(finalSummary.total);
  const total = Number.isFinite(rawTotal) ? Math.max(0, Math.round(rawTotal)) : 0;
  lines.push(`Total: ${total} pts`);
  const position = Math.max(0, Math.floor(Number(finalSummary.rank?.position) || 0));
  const players = Math.max(0, Math.floor(Number(finalSummary.rank?.players) || 0));
  lines.push(position > 0 ? `Puesto: ${position}° de ${players}` : `Sin puesto en el ranking (${players} jugadores)`);
  return lines;
}
