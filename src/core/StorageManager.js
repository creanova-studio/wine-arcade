const DB_NAME = 'wine-arcade';
const DB_VERSION = 1;
const STORE = 'scores';
const LS_SCORES = 'wine-arcade:scores:v1';
const LS_PREFS = 'wine-arcade:prefs:v1';
export const GUEST_NAME = 'Invitado';
export const PLAYER_NAME_MAX = 12;

export const DEFAULT_PREFS = Object.freeze({
  soundOn: true,
  musicVolume: 0.55,
  sfxVolume: 0.8,
  lastGame: null,
});

/**
 * Normalize a player name typed on the totem keyboard (letters, numbers, spaces,
 * accents). Trims, collapses spaces, strips symbols, limits to 12 characters and
 * capitalizes the first letter. Empty or symbol-only input returns ''.
 */
export function cleanPlayerName(raw) {
  let s = String(raw ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, PLAYER_NAME_MAX)
    .trim();
  if (!s) return '';
  return s.charAt(0).toLocaleUpperCase('es') + s.slice(1);
}

function safeLocalStorage() {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      const probe = '__wa_probe__';
      globalThis.localStorage.setItem(probe, '1');
      globalThis.localStorage.removeItem(probe);
      return globalThis.localStorage;
    }
  } catch {
    /* private mode or unavailable */
  }
  return null;
}

function openDatabase(idb) {
  return new Promise((resolve, reject) => {
    let request;
    try {
      request = idb.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('byGame', 'gameId', { unique: false });
        store.createIndex('byDate', 'date', { unique: false });
        store.createIndex('byScore', 'score', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB no disponible'));
    request.onblocked = () => reject(new Error('IndexedDB bloqueada'));
  });
}

function idbGetAll(db, storeName = STORE) {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

function idbPut(db, record, storeName = STORE) {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transacción abortada'));
    } catch (err) {
      reject(err);
    }
  });
}

function recordPlayer(record) {
  return cleanPlayerName(record?.player) || GUEST_NAME;
}

/** Case-insensitive identity key for player accumulation. */
function playerKey(name) {
  return recordPlayer({ player: name }).toLocaleLowerCase('es');
}

/**
 * Persistence layer.
 * - Scores and match history live in IndexedDB (records mirror in memory for
 *   instant leaderboard maths). Every record carries the player name.
 * - Preferences live in LocalStorage (simple key/value).
 * - Falls back to LocalStorage, then to memory, when IndexedDB is unavailable.
 *
 * Rankings and single-play sessions:
 * - A player's name (cleaned, case-insensitive) is the logged user identity.
 * - Each player can play each station (gameId) at most ONCE. The player's total
 *   is the sum of their single result per played station; replaying a played
 *   station is stored in history only and never adds or replaces points.
 * - Legacy records (written before the single-play rule, without the internal
 *   `singlePlay` marker) keep the stored best run in that game as the single
 *   result. History is never migrated or deleted.
 * - Players are ranked by accumulated total with the documented tie-breakers.
 * - Each station has its own ranking built from each player's best score there.
 */
export class StorageManager {
  constructor({ idb = globalThis.indexedDB, ls = safeLocalStorage() } = {}) {
    this.idb = idb || null;
    this.ls = ls;
    this.mode = 'memory';
    this.db = null;
    this.records = [];
    this.prefs = { ...DEFAULT_PREFS };
    this._seq = 0;
  }

  async init() {
    this.prefs = { ...DEFAULT_PREFS, ...this._readPrefs() };
    if (this.idb) {
      try {
        this.db = await openDatabase(this.idb);
        this.mode = 'indexeddb';
        const rows = await idbGetAll(this.db);
        this.records = rows.filter((r) => r && typeof r.score === 'number');
        return this;
      } catch {
        this.db = null;
      }
    }
    if (this.ls) {
      this.mode = 'localstorage';
      this.records = this._readScores();
      return this;
    }
    this.mode = 'memory';
    this.records = [];
    return this;
  }

  _readScores() {
    try {
      const raw = this.ls?.getItem(LS_SCORES);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((r) => r && typeof r.score === 'number') : [];
    } catch {
      return [];
    }
  }

  _readPrefs() {
    try {
      const raw = this.ls?.getItem(LS_PREFS);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  getPrefs() {
    return { ...this.prefs };
  }

  setPrefs(patch = {}) {
    this.prefs = { ...this.prefs, ...patch };
    try {
      this.ls?.setItem(LS_PREFS, JSON.stringify(this.prefs));
    } catch {
      /* storage full or unavailable: preferences stay in memory */
    }
    return this.getPrefs();
  }

  _persist(record) {
    if (this.mode === 'indexeddb' && this.db) {
      return idbPut(this.db, record).catch(() => {
        this.mode = this.ls ? 'localstorage' : 'memory';
        this._writeMirror();
      });
    }
    this._writeMirror();
    return Promise.resolve(record);
  }

  _writeMirror() {
    if (!this.ls || this.mode === 'memory') return;
    try {
      this.ls.setItem(LS_SCORES, JSON.stringify(this.records));
    } catch {
      /* ignore quota errors */
    }
  }

  _sortedByScore(records) {
    return records.slice().sort((a, b) => b.score - a.score || a.date - b.date);
  }

  gameRecords(gameId) {
    return this.records.filter((r) => r.gameId === gameId);
  }

  /** Best score ever achieved at a station (any player). */
  getBest(gameId) {
    let best = 0;
    for (const r of this.records) {
      if (r.gameId === gameId && r.score > best) best = r.score;
    }
    return best;
  }

  getAllBests(gameIds = []) {
    const out = {};
    for (const id of gameIds) out[id] = 0;
    for (const r of this.records) {
      if (out[r.gameId] === undefined) out[r.gameId] = 0;
      if (r.score > out[r.gameId]) out[r.gameId] = r.score;
    }
    return out;
  }

  /**
   * Per-player, per-game single station result.
   * - Current records (`singlePlay: true`) use the EARLIEST run: once a station
   *   is played, later runs are history-only and do not replace the result.
   * - Legacy records (no marker) keep the stored BEST run in that game as the
   *   single result (earliest on ties); nothing is migrated or deleted.
   * If a legacy result exists for a player+game, it stays the station result and
   * any later marker run is history-only.
   * Returns Map<playerKey, Map<gameId, { gameId, score, date }>>.
   */
  _stationResults() {
    const buckets = new Map();
    this.records.forEach((r, index) => {
      const key = recordPlayer(r).toLocaleLowerCase('es');
      let games = buckets.get(key);
      if (!games) {
        games = new Map();
        buckets.set(key, games);
      }
      let bucket = games.get(r.gameId);
      if (!bucket) {
        bucket = { legacy: [], current: [] };
        games.set(r.gameId, bucket);
      }
      const entry = { score: Number(r.score) || 0, date: Number(r.date) || 0, index };
      if (r.singlePlay === true) bucket.current.push(entry);
      else bucket.legacy.push(entry);
    });
    const out = new Map();
    for (const [key, games] of buckets) {
      const resolved = new Map();
      for (const [gameId, bucket] of games) {
        let pick = null;
        if (bucket.legacy.length) {
          pick = bucket.legacy
            .slice()
            .sort((a, b) => b.score - a.score || a.date - b.date || a.index - b.index)[0];
        } else if (bucket.current.length) {
          pick = bucket.current
            .slice()
            .sort((a, b) => a.date - b.date || a.index - b.index)[0];
        }
        if (pick) resolved.set(gameId, { gameId, score: pick.score, date: pick.date });
      }
      out.set(key, resolved);
    }
    return out;
  }

  _playerMap() {
    const stations = this._stationResults();
    const map = new Map();
    for (const r of this.records) {
      const name = recordPlayer(r);
      const key = name.toLocaleLowerCase('es');
      let p = map.get(key);
      if (!p) {
        // first-seen spelling is the canonical display name for this identity
        p = { name, total: 0, runs: 0, bests: {}, lastPlayed: 0, bestRun: 0 };
        map.set(key, p);
      }
      p.runs += 1;
      if (r.score > p.bestRun) p.bestRun = r.score;
      if (!p.bests[r.gameId] || r.score > p.bests[r.gameId]) p.bests[r.gameId] = r.score;
      if (r.date > p.lastPlayed) p.lastPlayed = r.date;
    }
    // Accumulated total = sum of the single result at each played station.
    for (const [key, p] of map) {
      const games = stations.get(key);
      if (!games) continue;
      for (const g of games.values()) p.total += g.score;
    }
    return map;
  }

  /**
   * Accumulated ranking of players: total points across every station.
   * Tie-breakers: highest total, then best single run, then most runs, then
   * earliest lastPlayed (who reached the score first), then name A-Z.
   */
  getPlayerLeaderboard(limit = 10) {
    const max =
      limit === Infinity ? Infinity : Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 10;
    return [...this._playerMap().values()]
      .sort(
        (a, b) =>
          b.total - a.total ||
          b.bestRun - a.bestRun ||
          b.runs - a.runs ||
          a.lastPlayed - b.lastPlayed ||
          a.name.localeCompare(b.name),
      )
      .slice(0, max);
  }

  /** A single player's accumulated points, per-station bests and runs. */
  getPlayerSummary(name) {
    const clean = cleanPlayerName(name) || GUEST_NAME;
    const p = this._playerMap().get(playerKey(clean));
    if (!p) return { name: clean, total: 0, runs: 0, bests: {}, bestRun: 0, lastPlayed: 0 };
    return { ...p, bests: { ...p.bests } };
  }

  getPlayerTotal(name) {
    return this.getPlayerSummary(name).total;
  }

  /**
   * Player's single result per played station, one entry per game, sorted by
   * gameId A-Z (stable; storage has no game order). Each entry is
   * `{ gameId, score, date }`.
   */
  getPlayerGames(name) {
    const games = this._stationResults().get(playerKey(name));
    if (!games) return [];
    return [...games.values()]
      .sort((a, b) => String(a.gameId).localeCompare(String(b.gameId)))
      .map((g) => ({ ...g }));
  }

  /** Single station result `{ gameId, score, date }` or null when unplayed. */
  getPlayerGameResult(name, gameId) {
    const games = this._stationResults().get(playerKey(name));
    const result = games?.get(gameId);
    return result ? { ...result } : null;
  }

  /** True once the player has a single station result for `gameId`. */
  isGamePlayed(name, gameId) {
    const games = this._stationResults().get(playerKey(name));
    return !!games?.has(gameId);
  }

  /**
   * Progress over the caller's gameIds list (order preserved):
   * `{ played, total, playedIds, remainingIds }`. Games without a result are remaining.
   */
  getPlayerProgress(name, gameIds = []) {
    const list = Array.isArray(gameIds) ? gameIds : [];
    const games = this._stationResults().get(playerKey(name));
    const playedIds = [];
    const remainingIds = [];
    for (const id of list) {
      if (games?.has(id)) playedIds.push(id);
      else remainingIds.push(id);
    }
    return { played: playedIds.length, total: list.length, playedIds, remainingIds };
  }

  /**
   * Position in the accumulated player ranking: `{ position, total, players }`.
   * Unknown/unranked players get `{ position: 0, total: 0, players: N }`.
   */
  getPlayerRank(name) {
    const board = this.getPlayerLeaderboard(Infinity);
    const key = playerKey(name);
    const index = board.findIndex((p) => String(p.name || '').toLocaleLowerCase('es') === key);
    if (index < 0) return { position: 0, total: 0, players: board.length };
    return { position: index + 1, total: board[index].total, players: board.length };
  }

  /**
   * Final turn summary over gameIds (in the caller's order):
   * `{ player, games: [{ gameId, score, date, played }], total, played,
   *    totalGames, complete, rank: { position, players } }`.
   * Unplayed stations get `{ gameId, score: 0, date: null, played: false }`.
   * `complete` is true when every requested station is played (non-empty list).
   */
  getFinalSummary(name, gameIds = []) {
    const list = Array.isArray(gameIds) ? gameIds : [];
    const summary = this.getPlayerSummary(name);
    const results = this._stationResults().get(playerKey(name));
    const games = list.map((gameId) => {
      const r = results?.get(gameId);
      if (!r) return { gameId, score: 0, date: null, played: false };
      return { gameId, score: r.score, date: r.date, played: true };
    });
    const played = games.reduce((n, g) => n + (g.played ? 1 : 0), 0);
    const total = games.reduce((sum, g) => sum + g.score, 0);
    const rank = this.getPlayerRank(name);
    const totalGames = list.length;
    return {
      player: summary.name,
      games,
      total,
      played,
      totalGames,
      complete: totalGames > 0 && played === totalGames,
      rank: { position: rank.position, players: rank.players },
    };
  }

  /** Per-station ranking: each player's best score there, best first. */
  getGameLeaderboard(gameId, limit = 10) {
    const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 10;
    const map = new Map();
    for (const r of this.records) {
      if (r.gameId !== gameId) continue;
      const name = recordPlayer(r);
      const key = name.toLocaleLowerCase('es');
      const cur = map.get(key);
      if (!cur || r.score > cur.score || (r.score === cur.score && r.date < cur.date)) {
        map.set(key, { player: cur?.player || name, gameId, score: r.score, date: r.date });
      }
    }
    return [...map.values()]
      .sort((a, b) => b.score - a.score || a.date - b.date || a.player.localeCompare(b.player))
      .slice(0, max);
  }

  /**
   * Player's position and score on the per-game ranking (same board order as
   * getGameLeaderboard): `{ position, players, score }`. Unknown/unranked
   * players get `{ position: 0, players: board.length, score: 0 }`.
   */
  getGameRank(gameId, playerName, limit = 50) {
    const board = this.getGameLeaderboard(gameId, limit);
    const key = playerKey(playerName);
    const index = board.findIndex(
      (e) => String(e.player || '').toLocaleLowerCase('es') === key,
    );
    if (index < 0) return { position: 0, players: board.length, score: 0 };
    return { position: index + 1, players: board.length, score: board[index].score };
  }

  /** Top individual runs (all games) — kept for compatibility. */
  getGlobalLeaderboard(limit = 10) {
    return this._sortedByScore(this.records).slice(0, limit);
  }

  getHistory(limit = 20) {
    return this.records
      .slice()
      .sort((a, b) => b.date - a.date)
      .slice(0, limit)
      .map((r) => ({ ...r, player: recordPlayer(r) }));
  }

  getStats() {
    const perGame = {};
    let totalScore = 0;
    let totalTime = 0;
    for (const r of this.records) {
      totalScore += r.score;
      totalTime += r.duration || 0;
      if (!perGame[r.gameId]) perGame[r.gameId] = { runs: 0, best: 0, total: 0, average: 0 };
      const g = perGame[r.gameId];
      g.runs += 1;
      g.total += r.score;
      if (r.score > g.best) g.best = r.score;
      g.average = Math.round(g.total / g.runs);
    }
    return { runsPlayed: this.records.length, totalScore, totalTime, perGame, players: this._playerMap().size };
  }

  /**
   * Store a finished run for a player. Every run is stored in history; only the
   * player's FIRST run at a station counts toward their accumulated total (a
   * subsequent run at the same station is history-only and does not change the
   * station result or total). Returns personal best, record flag, position in
   * the station ranking, position in the accumulated ranking, the player's new
   * accumulated total and `playedGames` (distinct stations the player has now).
   */
  async addScore(gameId, score, duration = 0, stats = {}, player = GUEST_NAME) {
    if (!gameId) throw new Error('addScore requiere gameId');
    const playerName = cleanPlayerName(player) || GUEST_NAME;
    const safeScore = Math.max(0, Math.round(Number(score) || 0));
    const before = this.getPlayerSummary(playerName);
    const previousBest = before.bests[gameId] || 0;
    const previousTotal = before.total;
    const record = {
      id: `${Date.now().toString(36)}-${(this._seq++).toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      player: playerName,
      gameId,
      score: safeScore,
      duration: Math.max(0, Math.round(Number(duration) || 0)),
      date: Date.now(),
      stats: stats && typeof stats === 'object' ? stats : {},
      // Marks runs written under the single-play rule (legacy records lack it).
      singlePlay: true,
    };
    this.records.push(record);
    const after = this.getPlayerSummary(playerName);
    const best = Math.max(previousBest, safeScore);
    const isRecord = safeScore > previousBest;
    const key = playerKey(playerName);
    const gameBoard = this.getGameLeaderboard(gameId, 999);
    const position = Math.max(1, gameBoard.findIndex((e) => playerKey(e.player) === key) + 1);
    const totalBoard = this.getPlayerLeaderboard(999);
    const totalPosition = Math.max(1, totalBoard.findIndex((e) => playerKey(e.name) === key) + 1);
    const playedGames = this.getPlayerGames(playerName).length;
    await this._persist(record);
    return {
      id: record.id,
      player: playerName,
      gameId,
      score: safeScore,
      best,
      previousBest,
      isRecord,
      position,
      rank: position,
      gamePlayers: gameBoard.length,
      totalPosition,
      totalPlayers: totalBoard.length,
      playerTotal: after.total,
      previousTotal,
      totalRuns: this.gameRecords(gameId).length,
      playedGames,
      date: record.date,
    };
  }

  /** Test/maintenance helper: wipe every stored score. */
  async clearScores() {
    this.records = [];
    if (this.mode === 'indexeddb' && this.db) {
      await new Promise((resolve) => {
        try {
          const tx = this.db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this._writeMirror();
  }
}
