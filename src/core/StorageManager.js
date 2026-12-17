const DB_NAME = 'wine-arcade';
const DB_VERSION = 1;
const STORE = 'scores';
const LS_SCORES = 'wine-arcade:scores:v1';
const LS_PREFS = 'wine-arcade:prefs:v1';

export const DEFAULT_PREFS = Object.freeze({
  soundOn: true,
  musicVolume: 0.55,
  sfxVolume: 0.8,
  lastGame: null,
});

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

/**
 * Persistence layer.
 * - Scores and match history live in IndexedDB (records mirror in memory for
 *   instant leaderboard maths).
 * - Preferences live in LocalStorage (simple key/value).
 * - Falls back to LocalStorage, then to memory, when IndexedDB is unavailable.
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
    this._writeChain = Promise.resolve();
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
        // Database became unavailable: keep the in-memory record and switch to
        // the LocalStorage mirror so nothing is lost for this session.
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

  getGameLeaderboard(gameId, limit = 10) {
    return this._sortedByScore(this.gameRecords(gameId)).slice(0, limit);
  }

  getGlobalLeaderboard(limit = 10) {
    return this._sortedByScore(this.records).slice(0, limit);
  }

  getHistory(limit = 20) {
    return this.records
      .slice()
      .sort((a, b) => b.date - a.date)
      .slice(0, limit);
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
    return { runsPlayed: this.records.length, totalScore, totalTime, perGame };
  }

  /**
   * Store a finished run. Computes the local ranking position (ties share the
   * best position), the previous best and whether this run is a new record.
   */
  async addScore(gameId, score, duration = 0, stats = {}) {
    if (!gameId) throw new Error('addScore requiere gameId');
    const safeScore = Math.max(0, Math.round(Number(score) || 0));
    const prevGameRecords = this.gameRecords(gameId);
    const previousBest = prevGameRecords.reduce((m, r) => Math.max(m, r.score), 0);
    const record = {
      id: `${Date.now().toString(36)}-${(this._seq++).toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      gameId,
      score: safeScore,
      duration: Math.max(0, Math.round(Number(duration) || 0)),
      date: Date.now(),
      stats: stats && typeof stats === 'object' ? stats : {},
    };
    this.records.push(record);
    const gameScores = this.gameRecords(gameId).map((r) => r.score).sort((a, b) => b - a);
    const position = gameScores.indexOf(safeScore) + 1;
    const globalScores = this.records.map((r) => r.score).sort((a, b) => b - a);
    const globalPosition = globalScores.indexOf(safeScore) + 1;
    const best = Math.max(previousBest, safeScore);
    const isRecord = safeScore > previousBest;
    await this._persist(record);
    return {
      id: record.id,
      gameId,
      score: safeScore,
      best,
      previousBest,
      isRecord,
      position,
      rank: position,
      globalPosition,
      totalRuns: this.gameRecords(gameId).length,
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
