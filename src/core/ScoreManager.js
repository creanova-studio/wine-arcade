import { cleanPlayerName, GUEST_NAME } from './StorageManager.js';

export function congratsMessage({ isRecord, position, score, previousBest = 0, player = '' }) {
  const who = player ? `${player}, ` : '';
  if (score <= 0) return `¡Buen intento, ${player || 'crack'}! La próxima sale mejor.`;
  if (isRecord && previousBest > 0) return `¡Salud, ${player || 'crack'}! Nuevo récord personal.`;
  if (isRecord) return `¡Inauguraste tu tabla, ${player || 'crack'}!`;
  if (position === 1) return `${who}¡Mejor puntuación de la estación!`;
  if (position <= 3) return `${who}¡Top 3 de la estación!`;
  return `¡Gran partida, ${player || 'crack'}! Seguí sumando.`;
}

/**
 * Shared scoring contract for all five stations.
 * - The active player name is chosen once per turn on the entry screen.
 * - Live score lives in the active run; finished runs are committed to
 *   StorageManager, which returns personal best, station ranking position,
 *   accumulated ranking position and record flag.
 * - Single-play rule: each player plays each station at most once. `canPlay`
 *   reports whether the active player can still play a station; `commitRun`
 *   still records every run in history but only the first run at a station
 *   counts toward the accumulated total. Results include run progress, total,
 *   completeness, accumulated rank and the final summary for the turn.
 */
export class ScoreManager {
  constructor(storage, { gameIds = [] } = {}) {
    this.storage = storage;
    this.gameIds = gameIds.slice();
    this.bests = {};
    this.run = null;
    this.lastOutcome = null;
    this.player = null;
    for (const id of this.gameIds) this.bests[id] = 0;
  }

  async init() {
    await this.storage.init();
    await this.refresh();
    return this;
  }

  async refresh() {
    this.bests = this.storage.getAllBests(this.gameIds);
    return this.bests;
  }

  // --- Player (turn) -------------------------------------------------------
  /** Set the name for this turn. Returns the cleaned name or null. */
  setPlayer(name) {
    const clean = cleanPlayerName(name);
    this.player = clean || null;
    return this.player;
  }

  getPlayer() {
    return this.player;
  }

  /** Name used for a run: the current player, or a guest fallback for automation. */
  ensurePlayer() {
    if (!this.player) this.player = cleanPlayerName(GUEST_NAME) || GUEST_NAME;
    return this.player;
  }

  getPlayerSummary() {
    return this.storage.getPlayerSummary(this.ensurePlayer());
  }

  getPlayerBest(gameId) {
    return this.getPlayerSummary().bests?.[gameId] || 0;
  }

  getPlayerTotal() {
    return this.getPlayerSummary().total || 0;
  }

  getPlayerLeaderboard(limit = 12) {
    return this.storage.getPlayerLeaderboard(limit);
  }

  // --- Single-play session (active player) ---------------------------------
  /** False once the active player already has a stored result at `gameId`. */
  canPlay(gameId) {
    return !this.storage.isGamePlayed(this.ensurePlayer(), gameId);
  }

  getPlayerGameResult(gameId) {
    return this.storage.getPlayerGameResult(this.ensurePlayer(), gameId);
  }

  getPlayerProgress(gameIds = this.gameIds) {
    return this.storage.getPlayerProgress(this.ensurePlayer(), gameIds);
  }

  getPlayerRank() {
    return this.storage.getPlayerRank(this.ensurePlayer());
  }

  getFinalSummary(gameIds = this.gameIds) {
    return this.storage.getFinalSummary(this.ensurePlayer(), gameIds);
  }

  // --- Station bests (any player) -----------------------------------------
  getBest(gameId) {
    if (this.bests[gameId] !== undefined) return this.bests[gameId];
    return this.storage.getBest(gameId);
  }

  getTotalBest() {
    let total = 0;
    for (const id of this.gameIds) total += this.getBest(id);
    return total;
  }

  // --- Run -----------------------------------------------------------------
  startRun(gameId) {
    this.ensurePlayer();
    this.run = { gameId, player: this.player, score: 0, startedAt: Date.now(), stats: {} };
    return this.run;
  }

  get current() {
    return this.run ? this.run.score : 0;
  }

  /** Add (or subtract) points to the live run; never goes below zero. */
  add(points) {
    if (!this.run) return 0;
    this.run.score = Math.max(0, this.run.score + Math.round(points || 0));
    return this.run.score;
  }

  set(points) {
    if (!this.run) return 0;
    this.run.score = Math.max(0, Math.round(points || 0));
    return this.run.score;
  }

  /**
   * Commit the run for the current player: stores it, updates cached bests and
   * builds the result object consumed by the results screen and turn flow.
   *
   * Result fields:
   * - `played`: true when this run is the player's single counting result at the
   *   station (first run there); false for a history-only duplicate run.
   * - `playerTotal`: accumulated total under the single-play rule;
   *   `previousTotal`: accumulated total before this run.
   * - `total`, `progress: { played, total }`, `complete`, `rank: { position, players }`
   *   and `finalSummary` (same shape as `getFinalSummary()`) for the active turn.
   * - Existing compatibility fields (`player`, `position`, `gamePlayers`,
   *   `totalPosition`, `totalPlayers`, `best`, `previousBest`, `isRecord`,
   *   `score`, `totalRuns`, `message`) are preserved.
   */
  async commitRun({ score, duration, stats } = {}) {
    const run = this.run || { gameId: this.gameIds[0], player: this.ensurePlayer(), score: 0, startedAt: Date.now() };
    const gameId = run.gameId;
    const playerName = cleanPlayerName(run.player || this.player) || this.ensurePlayer();
    const finalScore = Math.max(0, Math.round(score ?? run.score));
    const playedSeconds = duration ?? (Date.now() - run.startedAt) / 1000;
    const firstPlay = !this.storage.isGamePlayed(playerName, gameId);
    let outcome;
    try {
      outcome = await this.storage.addScore(gameId, finalScore, playedSeconds, stats || {}, playerName);
    } catch {
      const prev = this.storage.getPlayerSummary(playerName);
      const previousBest = prev.bests?.[gameId] || 0;
      const total = (prev.total || 0) + (firstPlay ? finalScore : 0);
      outcome = {
        id: null,
        player: playerName,
        gameId,
        score: finalScore,
        best: Math.max(previousBest, finalScore),
        previousBest,
        isRecord: finalScore > previousBest,
        position: 1,
        rank: 1,
        gamePlayers: 1,
        totalPosition: 1,
        totalPlayers: 1,
        playerTotal: total,
        previousTotal: prev.total || 0,
        totalRuns: 1,
        playedGames: this.storage.getPlayerProgress(playerName, this.gameIds).played + (firstPlay ? 1 : 0),
        date: Date.now(),
      };
    }
    // `bests` caches the station best across every player (compatibility contract)
    this.bests[gameId] = Math.max(this.bests[gameId] || 0, finalScore);
    this.lastOutcome = outcome;
    this.run = null;
    const summary = this.storage.getPlayerSummary(playerName);
    const total = outcome.id === null ? outcome.playerTotal : summary.total || 0;
    const progress = this.storage.getPlayerProgress(playerName, this.gameIds);
    const complete = progress.total > 0 && progress.played === progress.total;
    const rank = this.storage.getPlayerRank(playerName);
    const finalSummary = this.storage.getFinalSummary(playerName, this.gameIds);
    const result = {
      ...outcome,
      played: firstPlay,
      total,
      progress: { played: progress.played, total: progress.total },
      complete,
      rank: { position: rank.position, players: rank.players },
      finalSummary,
      gameId,
    };
    return { ...result, message: congratsMessage(result) };
  }

  getGameLeaderboard(gameId, limit = 10) {
    return this.storage.getGameLeaderboard(gameId, limit);
  }

  /**
   * Active player's position/score on the per-game ranking. Without a bound
   * player this reports an unranked result over the game's board size.
   */
  getGameRank(gameId, limit = 50) {
    if (!this.player) {
      return { position: 0, players: this.getGameLeaderboard(gameId, limit).length, score: 0 };
    }
    return this.storage.getGameRank(gameId, this.player, limit);
  }

  getGlobalLeaderboard(limit = 10) {
    return this.storage.getGlobalLeaderboard(limit);
  }

  getHistory(limit = 20) {
    return this.storage.getHistory(limit);
  }

  getStats() {
    return this.storage.getStats();
  }
}
