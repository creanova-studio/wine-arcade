import test from 'node:test';
import assert from 'node:assert/strict';
import { StorageManager, cleanPlayerName, PLAYER_NAME_MAX } from './StorageManager.js';
import { ScoreManager, congratsMessage } from './ScoreManager.js';
import { nextMenuView } from '../scenes/menuLogic.js';

function memoryStorage() {
  return new StorageManager({ idb: null, ls: null });
}

test('cleanPlayerName: trim, collapse spaces, strip symbols, limit 12, capitalize first letter', () => {
  assert.equal(PLAYER_NAME_MAX, 12);
  assert.equal(cleanPlayerName(null), '');
  assert.equal(cleanPlayerName(''), '');
  assert.equal(cleanPlayerName('   '), '');
  assert.equal(cleanPlayerName('ana'), 'Ana');
  assert.equal(cleanPlayerName('  ana   maría  '), 'Ana maría');
  assert.equal(cleanPlayerName('ANA'), 'ANA');
  assert.equal(cleanPlayerName('ana!@#123'), 'Ana123');
  assert.equal(cleanPlayerName('ana-lopez'), 'Analopez');
  assert.equal(cleanPlayerName('ana.lopez'), 'Analopez');
  assert.equal(cleanPlayerName('abcdefghijklmnop'), 'Abcdefghijkl');
  assert.equal(cleanPlayerName('Ana.'), 'Ana');
  assert.equal(cleanPlayerName(42), '42');
});

test('addScore stores the player and accumulates totals across games for the same identity', async () => {
  const storage = memoryStorage();
  await storage.init();
  const r1 = await storage.addScore('grape-ninja', 100, 30, {}, 'ana');
  assert.equal(r1.player, 'Ana');
  assert.equal(storage.records.length, 1);
  assert.equal(storage.records[0].player, 'Ana');
  // Same name with different casing is the same identity
  await storage.addScore('wine-quiz', 50, 20, {}, 'ANA');

  const summary = storage.getPlayerSummary('ana');
  assert.equal(summary.name, 'Ana');
  assert.equal(summary.total, 150);
  assert.equal(summary.runs, 2);
  assert.equal(summary.bests['grape-ninja'], 100);
  assert.equal(summary.bests['wine-quiz'], 50);
  assert.equal(storage.getPlayerTotal('Ana'), 150);

  const board = storage.getPlayerLeaderboard(10);
  assert.equal(board.length, 1);
  assert.equal(board[0].name, 'Ana');
  assert.equal(board[0].total, 150);
  assert.equal(board[0].runs, 2);
  assert.equal(storage.getStats().players, 1);
});

test('empty, blank and default players fall back to Invitado; legacy records without player count as Invitado', async () => {
  const storage = memoryStorage();
  await storage.init();
  storage.records = [
    { id: 'legacy-1', gameId: 'grape-ninja', score: 70, duration: 10, date: 1000, stats: {} },
    { id: 'legacy-2', gameId: 'wine-quiz', score: 30, duration: 10, date: 2000, stats: {} },
  ];
  assert.equal(storage.getPlayerSummary('Invitado').total, 100);
  let board = storage.getPlayerLeaderboard(10);
  assert.equal(board.length, 1);
  assert.equal(board[0].name, 'Invitado');
  assert.equal(board[0].total, 100);

  const r = await storage.addScore('grape-ninja', 10, 5, {}, '   ');
  assert.equal(r.player, 'Invitado');
  // Invitado already played grape-ninja in the legacy records: history grows,
  // but the single station result (legacy best 70) and total do not change.
  assert.equal(storage.getPlayerSummary('Invitado').total, 100);
  // default parameter (no player) is also Invitado
  const r2 = await storage.addScore('grape-ninja', 5, 1, {});
  assert.equal(r2.player, 'Invitado');
  assert.equal(storage.getPlayerSummary('').total, 100);
  assert.equal(storage.getPlayerSummary('Invitado').runs, 4);

  const history = storage.getHistory(10);
  assert.equal(history.length, 4);
  assert.ok(history.every((h) => h.player === 'Invitado'));
});

test('getGameLeaderboard: one row per player with their best score at that station', async () => {
  const storage = memoryStorage();
  await storage.init();
  await storage.addScore('grape-ninja', 100, 20, {}, 'Ana');
  await storage.addScore('grape-ninja', 250, 20, {}, 'Beto');
  await storage.addScore('grape-ninja', 180, 20, {}, 'ANA');
  await storage.addScore('grape-ninja', 40, 20, {}, 'Ana');
  const board = storage.getGameLeaderboard('grape-ninja', 10);
  assert.equal(board.length, 2);
  assert.deepEqual(
    board.map((e) => [e.player, e.score]),
    [
      ['Beto', 250],
      ['Ana', 180],
    ],
  );
  assert.equal(storage.getPlayerSummary('Ana').bests['grape-ninja'], 180);
});

test('getGameLeaderboard: per-game isolation and best-score ordering per player', async () => {
  const storage = memoryStorage();
  await storage.init();
  await storage.addScore('grape-ninja', 120, 20, {}, 'Ana');
  await storage.addScore('grape-ninja', 60, 20, {}, 'Beto');
  await storage.addScore('grape-ninja', 90, 20, {}, 'Ciro');
  await storage.addScore('wine-quiz', 500, 20, {}, 'Beto');
  await storage.addScore('wine-quiz', 100, 20, {}, 'Ana');

  const ninja = storage.getGameLeaderboard('grape-ninja', 10);
  assert.deepEqual(
    ninja.map((e) => [e.player, e.gameId, e.score]),
    [
      ['Ana', 'grape-ninja', 120],
      ['Ciro', 'grape-ninja', 90],
      ['Beto', 'grape-ninja', 60],
    ],
  );
  const quiz = storage.getGameLeaderboard('wine-quiz', 10);
  assert.deepEqual(
    quiz.map((e) => [e.player, e.gameId, e.score]),
    [
      ['Beto', 'wine-quiz', 500],
      ['Ana', 'wine-quiz', 100],
    ],
  );
  assert.deepEqual(storage.getGameLeaderboard('wine-target', 10), []);
  assert.equal(storage.getGameLeaderboard('grape-ninja', 2).length, 2);
});

test('getGameRank: 1-based station position, board size and score; unranked is 0/0', async () => {
  const storage = memoryStorage();
  await storage.init();
  await storage.addScore('grape-ninja', 120, 20, {}, 'Ana');
  await storage.addScore('grape-ninja', 60, 20, {}, 'Beto');
  await storage.addScore('grape-ninja', 90, 20, {}, 'Ciro');
  await storage.addScore('wine-quiz', 500, 20, {}, 'Beto');

  assert.deepEqual(storage.getGameRank('grape-ninja', 'Ana'), { position: 1, players: 3, score: 120 });
  assert.deepEqual(storage.getGameRank('grape-ninja', 'ciro'), { position: 2, players: 3, score: 90 });
  assert.deepEqual(storage.getGameRank('grape-ninja', 'Beto'), { position: 3, players: 3, score: 60 });
  // A player with runs only at another station is unranked on this board.
  assert.deepEqual(storage.getGameRank('wine-quiz', 'Ana'), { position: 0, players: 1, score: 0 });
  assert.deepEqual(storage.getGameRank('grape-ninja', 'Nadie'), { position: 0, players: 3, score: 0 });
  assert.deepEqual(storage.getGameRank('wine-target', 'Ana'), { position: 0, players: 0, score: 0 });
  // Limit bounds the board used for position/players.
  assert.deepEqual(storage.getGameRank('grape-ninja', 'Ana', 1), { position: 1, players: 1, score: 120 });
});

test('ScoreManager.getGameRank delegates for the active player and reports 0/board for no player', async () => {
  const storage = memoryStorage();
  await storage.init();
  const score = new ScoreManager(storage, { gameIds: ['grape-ninja', 'wine-quiz'] });
  await score.init();
  await storage.addScore('grape-ninja', 120, 20, {}, 'Ana');
  await storage.addScore('grape-ninja', 60, 20, {}, 'Beto');
  assert.deepEqual(score.getGameRank('grape-ninja'), { position: 0, players: 2, score: 0 });
  score.setPlayer('ana');
  assert.deepEqual(score.getGameRank('grape-ninja'), { position: 1, players: 2, score: 120 });
  score.setPlayer('Ciro');
  assert.deepEqual(score.getGameRank('grape-ninja'), { position: 0, players: 2, score: 0 });
});

test('addScore returns station position, station players, accumulated position and totals', async () => {
  const storage = memoryStorage();
  await storage.init();
  const a1 = await storage.addScore('grape-ninja', 100, 30, {}, 'Ana');
  assert.equal(a1.position, 1);
  assert.equal(a1.gamePlayers, 1);
  assert.equal(a1.totalPosition, 1);
  assert.equal(a1.totalPlayers, 1);
  assert.equal(a1.previousTotal, 0);
  assert.equal(a1.playerTotal, 100);
  assert.equal(a1.previousBest, 0);
  assert.equal(a1.best, 100);
  assert.equal(a1.isRecord, true);

  const b1 = await storage.addScore('grape-ninja', 300, 30, {}, 'Beto');
  assert.equal(b1.position, 1);
  assert.equal(b1.gamePlayers, 2);
  assert.equal(b1.totalPosition, 1);
  assert.equal(b1.totalPlayers, 2);

  const a2 = await storage.addScore('wine-quiz', 400, 30, {}, 'Ana');
  assert.equal(a2.position, 1);
  assert.equal(a2.gamePlayers, 1);
  assert.equal(a2.previousTotal, 100);
  assert.equal(a2.playerTotal, 500);
  assert.equal(a2.totalPosition, 1);
  assert.equal(a2.totalPlayers, 2);

  // Replaying a played station is history-only: it does not add points.
  const a3 = await storage.addScore('grape-ninja', 50, 30, {}, 'Ana');
  assert.equal(a3.best, 100);
  assert.equal(a3.previousBest, 100);
  assert.equal(a3.isRecord, false);
  assert.equal(a3.position, 2);
  assert.equal(a3.gamePlayers, 2);
  assert.equal(a3.previousTotal, 500);
  assert.equal(a3.playerTotal, 500);
  assert.equal(a3.playedGames, 2);
});

test('getPlayerLeaderboard order: total desc, best run desc, runs desc, then name', async () => {
  const storage = memoryStorage();
  await storage.init();
  const mk = (name, game, score) => storage.addScore(game, score, 10, {}, name);
  // Same total 100: Beto reaches it with one 100 run, Ana with two 50 runs
  await mk('Ana', 'grape-ninja', 50);
  await mk('Ana', 'wine-quiz', 50);
  await mk('Beto', 'grape-ninja', 100);
  let board = storage.getPlayerLeaderboard(10);
  assert.deepEqual(board.map((p) => p.name), ['Beto', 'Ana']);
  assert.equal(board[0].total, 100);
  assert.equal(board[1].total, 100);
  // Ciro ties Beto on total and best run, but has more runs
  await mk('Ciro', 'grape-ninja', 100);
  await mk('Ciro', 'wine-quiz', 0);
  board = storage.getPlayerLeaderboard(10);
  assert.deepEqual(board.map((p) => p.name), ['Ciro', 'Beto', 'Ana']);
  // Dora ties Ciro on total, best run and runs; name breaks the tie
  await mk('Dora', 'grape-ninja', 100);
  await mk('Dora', 'wine-quiz', 0);
  board = storage.getPlayerLeaderboard(10);
  assert.deepEqual(board.map((p) => p.name), ['Ciro', 'Dora', 'Beto', 'Ana']);
  assert.equal(storage.getPlayerLeaderboard(2).length, 2);
});

test('ScoreManager.startRun binds the turn player; automation without a player uses Invitado', async () => {
  const storage = memoryStorage();
  await storage.init();
  const score = new ScoreManager(storage, { gameIds: ['grape-ninja', 'wine-quiz'] });
  await score.init();
  assert.equal(score.getPlayer(), null);
  score.setPlayer('  ana  ');
  assert.equal(score.getPlayer(), 'Ana');
  const run = score.startRun('grape-ninja');
  assert.equal(run.player, 'Ana');
  assert.equal(run.gameId, 'grape-ninja');
  assert.equal(score.getPlayerBest('grape-ninja'), 0);

  const score2 = new ScoreManager(storage, { gameIds: ['grape-ninja'] });
  await score2.init();
  const guest = score2.startRun('grape-ninja');
  assert.equal(guest.player, 'Invitado');
  assert.equal(score2.getPlayer(), 'Invitado');
});

test('ScoreManager.commitRun returns turn player, totals and ranking positions', async () => {
  const storage = memoryStorage();
  await storage.init();
  const score = new ScoreManager(storage, { gameIds: ['grape-ninja', 'wine-quiz'] });
  await score.init();
  score.setPlayer('ana');
  score.startRun('grape-ninja');
  score.add(120);
  const first = await score.commitRun({ score: 120, duration: 25, stats: {} });
  assert.equal(first.player, 'Ana');
  assert.equal(first.gameId, 'grape-ninja');
  assert.equal(first.score, 120);
  assert.equal(first.best, 120);
  assert.equal(first.previousBest, 0);
  assert.equal(first.isRecord, true);
  assert.equal(first.position, 1);
  assert.equal(first.gamePlayers, 1);
  assert.equal(first.previousTotal, 0);
  assert.equal(first.playerTotal, 120);
  assert.equal(first.totalPosition, 1);
  assert.equal(first.totalPlayers, 1);
  assert.ok(first.message.includes('Ana'));

  score.startRun('wine-quiz');
  score.add(80);
  const second = await score.commitRun({ score: 80, duration: 15, stats: {} });
  assert.equal(second.player, 'Ana');
  assert.equal(second.previousTotal, 120);
  assert.equal(second.playerTotal, 200);
  assert.equal(second.position, 1);
  assert.equal(second.gamePlayers, 1);
  assert.equal(second.totalPosition, 1);
  assert.equal(second.totalPlayers, 1);
  assert.equal(score.getPlayerTotal(), 200);

  // Another player takes the station best; global best cache must reflect it
  await storage.addScore('grape-ninja', 999, 10, {}, 'Beto');
  await score.refresh();
  score.setPlayer('Ana');
  score.startRun('grape-ninja');
  score.add(90);
  const third = await score.commitRun({ score: 90, duration: 10, stats: {} });
  assert.equal(third.best, 120);
  assert.equal(third.isRecord, false);
  assert.equal(third.position, 2);
  assert.equal(third.gamePlayers, 2);
  assert.equal(third.played, false);
  assert.equal(third.total, 200);
  assert.equal(score.getBest('grape-ninja'), 999);
});

test('congratsMessage mentions the player in every branch', () => {
  const cases = [
    { player: 'Ana', score: 0 },
    { player: 'Ana', score: 100, isRecord: true, previousBest: 50 },
    { player: 'Ana', score: 100, isRecord: true, previousBest: 0 },
    { player: 'Ana', score: 100, isRecord: false, position: 1 },
    { player: 'Ana', score: 100, isRecord: false, position: 2 },
    { player: 'Ana', score: 100, isRecord: false, position: 5 },
  ];
  for (const c of cases) assert.ok(congratsMessage(c).includes('Ana'), JSON.stringify(c));
  assert.ok(congratsMessage({ score: 10, isRecord: false, position: 5 }).length > 0);
});

test('turn flow state machine: hero -> player -> stations -> playing -> results -> replay/switch/end, idle -> hero', () => {
  assert.equal(nextMenuView('boot', 'boot'), 'hero');
  assert.equal(nextMenuView('hero', 'play'), 'player');
  assert.equal(nextMenuView('player', 'confirm'), 'stations');
  assert.equal(nextMenuView('stations', 'start'), 'playing');
  assert.equal(nextMenuView('playing', 'finish'), 'results');
  assert.equal(nextMenuView('results', 'replay'), 'playing');
  assert.equal(nextMenuView('results', 'switch'), 'stations');
  assert.equal(nextMenuView('results', 'end'), 'hero');
  for (const state of ['hero', 'player', 'stations', 'results']) {
    assert.equal(nextMenuView(state, 'idle'), 'hero');
  }
  assert.equal(nextMenuView('stations', 'attract'), 'hero');
  assert.equal(nextMenuView('player', 'cancel'), 'hero');
  assert.equal(nextMenuView('hero', 'unknown'), 'hero');
  assert.equal(nextMenuView('stations', 'unknown'), 'stations');

  let v = nextMenuView('boot', 'boot');
  v = nextMenuView(v, 'play');
  v = nextMenuView(v, 'confirm');
  v = nextMenuView(v, 'start');
  v = nextMenuView(v, 'finish');
  v = nextMenuView(v, 'switch');
  assert.equal(v, 'stations');
  v = nextMenuView(v, 'start');
  v = nextMenuView(v, 'finish');
  v = nextMenuView(v, 'end');
  assert.equal(v, 'hero');
});

test('single-play rule: isGamePlayed, getPlayerGameResult, getPlayerGames and getPlayerProgress over a 5-game list', async () => {
  const storage = memoryStorage();
  await storage.init();
  const gameIds = ['grape-ninja', 'grape-harvest', 'wine-target', 'sommelier-challenge', 'wine-quiz'];

  assert.equal(storage.isGamePlayed('Ana', 'grape-ninja'), false);
  assert.equal(storage.getPlayerGameResult('Ana', 'grape-ninja'), null);
  assert.deepEqual(storage.getPlayerGames('Ana'), []);
  assert.deepEqual(storage.getPlayerProgress('Ana', gameIds), {
    played: 0,
    total: 5,
    playedIds: [],
    remainingIds: gameIds.slice(),
  });

  await storage.addScore('grape-ninja', 100, 20, {}, 'ana');
  await storage.addScore('wine-quiz', 40, 15, {}, 'ANA');

  assert.equal(storage.isGamePlayed('Ana', 'grape-ninja'), true);
  assert.equal(storage.isGamePlayed('ANA', 'wine-quiz'), true);
  assert.equal(storage.isGamePlayed('Ana', 'wine-target'), false);
  const result = storage.getPlayerGameResult('Ana', 'grape-ninja');
  assert.equal(result.gameId, 'grape-ninja');
  assert.equal(result.score, 100);
  assert.ok(result.date > 0);

  const games = storage.getPlayerGames('ANA');
  assert.equal(games.length, 2);
  // Stable documented order: alphabetical by gameId; one entry per game.
  assert.deepEqual(
    games.map((g) => [g.gameId, g.score]),
    [
      ['grape-ninja', 100],
      ['wine-quiz', 40],
    ],
  );
  assert.deepEqual(Object.keys(games[0]).sort(), ['date', 'gameId', 'score']);

  assert.deepEqual(storage.getPlayerProgress('Ana', gameIds), {
    played: 2,
    total: 5,
    playedIds: ['grape-ninja', 'wine-quiz'],
    remainingIds: ['grape-harvest', 'wine-target', 'sommelier-challenge'],
  });
});

test('duplicate run is history-only: first result stays the station result, total unchanged', async () => {
  const storage = memoryStorage();
  await storage.init();
  const first = await storage.addScore('grape-ninja', 100, 20, {}, 'Ana');
  assert.equal(first.playerTotal, 100);
  assert.equal(first.playedGames, 1);
  const firstResult = storage.getPlayerGameResult('Ana', 'grape-ninja');

  // A later, higher run at the same station is stored for history/audit only.
  const second = await storage.addScore('grape-ninja', 500, 25, {}, 'Ana');
  assert.equal(second.player, 'Ana');
  assert.equal(second.score, 500);
  assert.equal(second.previousTotal, 100);
  assert.equal(second.playerTotal, 100);
  assert.equal(second.playedGames, 1);

  const summary = storage.getPlayerSummary('Ana');
  assert.equal(summary.total, 100);
  assert.equal(summary.runs, 2);
  // Existing per-station bests/history semantics stay intact for compatibility.
  assert.equal(summary.bests['grape-ninja'], 500);
  assert.equal(storage.getPlayerGameResult('Ana', 'grape-ninja').score, 100);
  assert.equal(storage.getPlayerGameResult('Ana', 'grape-ninja').date, firstResult.date);
  const games = storage.getPlayerGames('Ana');
  assert.equal(games.length, 1);
  assert.equal(games[0].gameId, 'grape-ninja');
  assert.equal(games[0].score, 100);
  assert.equal(games[0].date, firstResult.date);
  assert.equal(storage.getHistory(10).length, 2);
  assert.equal(storage.getPlayerProgress('Ana', ['grape-ninja', 'wine-quiz']).played, 1);
});

test('points accumulate across different stations for the same logged user', async () => {
  const storage = memoryStorage();
  await storage.init();
  await storage.addScore('grape-ninja', 100, 10, {}, 'Ana');
  await storage.addScore('wine-quiz', 50, 10, {}, 'ANA');
  await storage.addScore('grape-harvest', 25, 10, {}, 'ana');
  await storage.addScore('wine-quiz', 999, 10, {}, 'Ana'); // history-only duplicate

  const summary = storage.getPlayerSummary('ANA');
  assert.equal(summary.name, 'Ana');
  assert.equal(summary.total, 175);
  assert.equal(summary.runs, 4);
  assert.equal(storage.getPlayerTotal('ana'), 175);
  assert.equal(storage.getPlayerGames('ana').length, 3);
  const board = storage.getPlayerLeaderboard(10);
  assert.equal(board[0].name, 'Ana');
  assert.equal(board[0].total, 175);
});

test('legacy records: multiple runs in a game keep the stored best as the single result and are not deleted', async () => {
  const storage = memoryStorage();
  await storage.init();
  storage.records = [
    { id: 'old-1', player: 'Ana', gameId: 'grape-ninja', score: 100, duration: 10, date: 1000, stats: {} },
    { id: 'old-2', player: 'ana', gameId: 'grape-ninja', score: 300, duration: 10, date: 2000, stats: {} },
    { id: 'old-3', player: 'Ana', gameId: 'wine-quiz', score: 20, duration: 10, date: 3000, stats: {} },
  ];
  assert.equal(storage.records.length, 3);
  const games = storage.getPlayerGames('Ana');
  assert.deepEqual(
    games.map((g) => [g.gameId, g.score]),
    [
      ['grape-ninja', 300],
      ['wine-quiz', 20],
    ],
  );
  assert.equal(storage.getPlayerGameResult('Ana', 'grape-ninja').score, 300);
  assert.equal(storage.getPlayerSummary('Ana').total, 320);
  assert.equal(storage.getPlayerSummary('Ana').runs, 3);
  assert.equal(storage.getHistory(10).length, 3);
});

test('getPlayerRank: ranked player position/total/players and unknown player unranked shape', async () => {
  const storage = memoryStorage();
  await storage.init();
  await storage.addScore('grape-ninja', 100, 10, {}, 'Ana');
  await storage.addScore('wine-quiz', 100, 10, {}, 'Ana');
  await storage.addScore('grape-ninja', 300, 10, {}, 'Beto');
  await storage.addScore('wine-quiz', 10, 10, {}, 'Ciro');

  assert.deepEqual(storage.getPlayerRank('Beto'), { position: 1, total: 300, players: 3 });
  assert.deepEqual(storage.getPlayerRank('ana'), { position: 2, total: 200, players: 3 });
  assert.deepEqual(storage.getPlayerRank('Ciro'), { position: 3, total: 10, players: 3 });
  assert.deepEqual(storage.getPlayerRank('Nadie'), { position: 0, total: 0, players: 3 });
  assert.deepEqual(storage.getPlayerRank(''), { position: 0, total: 0, players: 3 });
  assert.deepEqual(storage.getPlayerRank('Nadie').players, 3);
});

test('getPlayerRank supports full leaderboard beyond 10 players (Infinity)', async () => {
  const storage = memoryStorage();
  await storage.init();
  for (let i = 0; i < 12; i++) {
    await storage.addScore('grape-ninja', (i + 1) * 10, 1, {}, `Jugador${i}`);
  }
  assert.equal(storage.getPlayerLeaderboard(Infinity).length, 12);
  assert.deepEqual(storage.getPlayerRank('Jugador0'), { position: 12, total: 10, players: 12 });
});

test('getFinalSummary: incomplete marks unplayed stations with score 0/played false; complete has 5 entries and rank', async () => {
  const storage = memoryStorage();
  await storage.init();
  const gameIds = ['grape-ninja', 'grape-harvest', 'wine-target', 'sommelier-challenge', 'wine-quiz'];
  await storage.addScore('grape-ninja', 120, 20, {}, 'Ana');
  await storage.addScore('wine-quiz', 80, 20, {}, 'Ana');
  await storage.addScore('grape-ninja', 400, 20, {}, 'Beto');

  const partial = storage.getFinalSummary('ana', gameIds);
  assert.equal(partial.player, 'Ana');
  assert.equal(partial.games.length, 5);
  assert.equal(partial.total, 200);
  assert.equal(partial.played, 2);
  assert.equal(partial.totalGames, 5);
  assert.equal(partial.complete, false);
  assert.deepEqual(partial.rank, { position: 2, players: 2 });
  assert.equal(partial.games[0].gameId, 'grape-ninja');
  assert.equal(partial.games[0].score, 120);
  assert.equal(partial.games[0].played, true);
  assert.ok(partial.games[0].date > 0);
  assert.equal(partial.games[1].gameId, 'grape-harvest');
  assert.equal(partial.games[1].score, 0);
  assert.equal(partial.games[1].date, null);
  assert.equal(partial.games[1].played, false);
  assert.equal(partial.games[4].score, 80);
  assert.equal(partial.games[4].played, true);

  await storage.addScore('grape-harvest', 30, 10, {}, 'Ana');
  await storage.addScore('wine-target', 40, 10, {}, 'Ana');
  await storage.addScore('sommelier-challenge', 50, 10, {}, 'Ana');
  const complete = storage.getFinalSummary('ANA', gameIds);
  assert.equal(complete.complete, true);
  assert.equal(complete.played, 5);
  assert.equal(complete.totalGames, 5);
  assert.equal(complete.games.length, 5);
  assert.equal(complete.total, 320);
  assert.ok(complete.games.every((g) => g.played === true && g.score > 0 && g.date > 0));
  assert.deepEqual(complete.rank, { position: 2, players: 2 });

  const unknown = storage.getFinalSummary('Nadie', ['grape-ninja', 'wine-quiz']);
  assert.equal(unknown.player, 'Nadie');
  assert.equal(unknown.total, 0);
  assert.equal(unknown.played, 0);
  assert.equal(unknown.complete, false);
  assert.deepEqual(unknown.rank, { position: 0, players: 2 });
  assert.deepEqual(unknown.games.map((g) => g.played), [false, false]);

  // Empty/blank identity resolves to Invitado and is unranked when absent.
  const guest = storage.getFinalSummary('   ', ['grape-ninja']);
  assert.equal(guest.player, 'Invitado');
  assert.equal(guest.complete, false);
  assert.equal(guest.rank.position, 0);
});

test('ScoreManager.canPlay blocks a station after its first committed run', async () => {
  const storage = memoryStorage();
  await storage.init();
  const gameIds = ['grape-ninja', 'grape-harvest', 'wine-target', 'sommelier-challenge', 'wine-quiz'];
  const score = new ScoreManager(storage, { gameIds });
  await score.init();
  score.setPlayer('ana');

  assert.equal(score.canPlay('grape-ninja'), true);
  assert.equal(score.getPlayerGameResult('grape-ninja'), null);
  assert.deepEqual(score.getPlayerProgress(), { played: 0, total: 5, playedIds: [], remainingIds: gameIds.slice() });
  assert.deepEqual(score.getPlayerRank(), { position: 0, total: 0, players: 0 });

  score.startRun('grape-ninja');
  score.add(120);
  await score.commitRun({ score: 120, duration: 20, stats: {} });

  assert.equal(score.canPlay('grape-ninja'), false);
  assert.equal(score.canPlay('wine-quiz'), true);
  assert.equal(score.getPlayerGameResult('grape-ninja').score, 120);
  assert.deepEqual(score.getPlayerProgress(), {
    played: 1,
    total: 5,
    playedIds: ['grape-ninja'],
    remainingIds: ['grape-harvest', 'wine-target', 'sommelier-challenge', 'wine-quiz'],
  });
  assert.deepEqual(score.getPlayerRank(), { position: 1, total: 120, players: 1 });
  const summary = score.getFinalSummary();
  assert.equal(summary.total, 120);
  assert.equal(summary.games.length, 5);
  assert.equal(summary.complete, false);

  // Another player can still play the same station.
  score.setPlayer('Beto');
  assert.equal(score.canPlay('grape-ninja'), true);
});

test('ScoreManager.commitRun returns played, total, progress, complete, rank and finalSummary', async () => {
  const storage = memoryStorage();
  await storage.init();
  const gameIds = ['grape-ninja', 'grape-harvest', 'wine-target', 'sommelier-challenge', 'wine-quiz'];
  const score = new ScoreManager(storage, { gameIds });
  await score.init();
  score.setPlayer('ana');

  score.startRun('grape-ninja');
  score.add(100);
  const first = await score.commitRun({ score: 100, duration: 20, stats: {} });
  assert.equal(first.played, true);
  assert.equal(first.total, 100);
  assert.equal(first.playerTotal, 100);
  assert.equal(first.previousTotal, 0);
  assert.deepEqual(first.progress, { played: 1, total: 5 });
  assert.equal(first.complete, false);
  assert.deepEqual(first.rank, { position: 1, players: 1 });
  assert.equal(first.finalSummary.player, 'Ana');
  assert.equal(first.finalSummary.total, 100);
  assert.equal(first.finalSummary.games.length, 5);
  assert.equal(first.finalSummary.complete, false);
  assert.ok(first.message.includes('Ana'));

  // Duplicate commit at an already-played station is history-only.
  score.startRun('grape-ninja');
  score.add(500);
  const duplicate = await score.commitRun({ score: 500, duration: 10, stats: {} });
  assert.equal(duplicate.played, false);
  assert.equal(duplicate.score, 500);
  assert.equal(duplicate.total, 100);
  assert.equal(duplicate.playerTotal, 100);
  assert.equal(duplicate.previousTotal, 100);
  assert.deepEqual(duplicate.progress, { played: 1, total: 5 });
  assert.equal(duplicate.complete, false);

  for (const id of ['grape-harvest', 'wine-target', 'sommelier-challenge']) {
    score.startRun(id);
    score.add(10);
    const mid = await score.commitRun({ score: 10, duration: 5, stats: {} });
    assert.equal(mid.played, true);
    assert.equal(mid.complete, false);
  }
  score.startRun('wine-quiz');
  score.add(25);
  const last = await score.commitRun({ score: 25, duration: 5, stats: {} });
  assert.equal(last.played, true);
  assert.equal(last.total, 155);
  assert.equal(last.playerTotal, 155);
  assert.deepEqual(last.progress, { played: 5, total: 5 });
  assert.equal(last.complete, true);
  assert.deepEqual(last.rank, { position: 1, players: 1 });
  assert.equal(last.finalSummary.complete, true);
  assert.equal(last.finalSummary.played, 5);
  assert.equal(last.finalSummary.totalGames, 5);
  assert.equal(last.finalSummary.total, 155);
  assert.deepEqual(last.finalSummary.rank, { position: 1, players: 1 });
  assert.equal(score.canPlay('wine-quiz'), false);
});

