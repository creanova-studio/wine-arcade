export function congratsMessage({ isRecord, position, score, previousBest = 0 }) {
  if (score <= 0) return '¡Buen intento! La próxima sale mejor.';
  if (isRecord && previousBest > 0) return '¡Salud! Nuevo récord personal.';
  if (isRecord) return '¡Inauguraste la tabla con tu marca!';
  if (position === 1) return '¡Mejor puntuación de la feria!';
  if (position <= 3) return '¡Top 3 de la feria!';
  return '¡Gran partida! Seguí sumando marcas.';
}

/**
 * Shared scoring contract for all five games.
 * Live score lives in the active run; finished runs are committed to
 * StorageManager, which returns personal best, local ranking and record flag.
 */
export class ScoreManager {
  constructor(storage, { gameIds = [] } = {}) {
    this.storage = storage;
    this.gameIds = gameIds.slice();
    this.bests = {};
    this.run = null;
    this.lastOutcome = null;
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

  getBest(gameId) {
    if (this.bests[gameId] !== undefined) return this.bests[gameId];
    return this.storage.getBest(gameId);
  }

  getTotalBest() {
    let total = 0;
    for (const id of this.gameIds) total += this.getBest(id);
    return total;
  }

  startRun(gameId) {
    this.run = { gameId, score: 0, startedAt: Date.now(), stats: {} };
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
   * Commit the run: stores it, updates the cached best and builds the result
   * object consumed by the results screen.
   */
  async commitRun({ score, duration, stats } = {}) {
    const run = this.run || { gameId: this.gameIds[0], score: 0, startedAt: Date.now() };
    const gameId = run.gameId;
    const finalScore = Math.max(0, Math.round(score ?? run.score));
    const played = duration ?? (Date.now() - run.startedAt) / 1000;
    let outcome;
    try {
      outcome = await this.storage.addScore(gameId, finalScore, played, stats || {});
    } catch {
      // Persistence must never block the results screen.
      outcome = {
        id: null,
        gameId,
        score: finalScore,
        best: Math.max(this.getBest(gameId), finalScore),
        previousBest: this.getBest(gameId),
        isRecord: finalScore > this.getBest(gameId),
        position: 1,
        rank: 1,
        globalPosition: 1,
        totalRuns: 1,
        date: Date.now(),
      };
    }
    this.bests[gameId] = outcome.best;
    this.lastOutcome = outcome;
    this.run = null;
    return { ...outcome, message: congratsMessage(outcome), gameId };
  }

  getGameLeaderboard(gameId, limit = 10) {
    return this.storage.getGameLeaderboard(gameId, limit);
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
