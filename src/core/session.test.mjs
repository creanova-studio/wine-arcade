import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resultsPrimaryAction,
  stationCardState,
  isStationPlayed,
  isTurnComplete,
  nextAfterResults,
  finalLines,
} from './session.js';

const progress = (playedIds, total = 5) => ({
  played: playedIds.length,
  total,
  playedIds: playedIds.slice(),
  remainingIds: [],
});

test('isStationPlayed / stationCardState: open when not played, played with score when played', () => {
  const p = progress(['grape-ninja']);
  assert.equal(isStationPlayed(p, 'grape-ninja'), true);
  assert.equal(isStationPlayed(p, 'wine-quiz'), false);
  assert.equal(isStationPlayed(null, 'wine-quiz'), false);

  const open = stationCardState(p, 'wine-quiz', null);
  assert.equal(open.state, 'open');
  assert.equal(open.played, false);
  assert.equal(open.score, 0);

  const played = stationCardState(p, 'grape-ninja', { gameId: 'grape-ninja', score: 120, date: 1000 });
  assert.equal(played.state, 'played');
  assert.equal(played.played, true);
  assert.equal(played.score, 120);
  assert.equal(played.date, 1000);

  // Result argument alone is enough to derive the played card and its score.
  const byResult = stationCardState(null, 'wine-quiz', { gameId: 'wine-quiz', score: 0, date: 2000 });
  assert.equal(byResult.state, 'played');
  assert.equal(byResult.played, true);
  assert.equal(byResult.score, 0);

  // Progress saying played without a loaded result still locks the card.
  const locked = stationCardState(p, 'grape-ninja', null);
  assert.equal(locked.state, 'played');
  assert.equal(locked.played, true);
  assert.equal(locked.score, 0);

  // Empty progress shape keeps every card open.
  const empty = stationCardState({}, 'grape-ninja', null);
  assert.equal(empty.state, 'open');
  assert.equal(empty.played, false);
  assert.equal(empty.score, 0);
});

test('isTurnComplete: true only when all stations are played', () => {
  assert.equal(isTurnComplete(progress(['a', 'b', 'c', 'd', 'e'], 5)), true);
  assert.equal(isTurnComplete({ played: 5, total: 5 }), true);
  assert.equal(isTurnComplete(progress(['a', 'b', 'c', 'd'], 5)), false);
  assert.equal(isTurnComplete({ played: 4, total: 5 }), false);
  assert.equal(isTurnComplete({}), false);
  assert.equal(isTurnComplete(null), false);
  assert.equal(isTurnComplete({ played: 0, total: 0 }), false);
});

test('resultsPrimaryAction: secondary switch until the turn is complete, then final', () => {
  assert.equal(resultsPrimaryAction(progress(['a'], 5)), 'switch');
  assert.equal(resultsPrimaryAction(progress(['a', 'b', 'c', 'd', 'e'], 5)), 'final');
  assert.equal(resultsPrimaryAction({}), 'switch');
});

test('nextAfterResults: switch -> stations, final -> final only when complete, end -> hero', () => {
  const incomplete = progress(['a'], 5);
  const complete = progress(['a', 'b', 'c', 'd', 'e'], 5);

  assert.equal(nextAfterResults({ progress: incomplete, resultsAction: 'switch' }), 'stations');
  assert.equal(nextAfterResults({ progress: incomplete, resultsAction: 'final' }), 'stations');
  assert.equal(nextAfterResults({ progress: incomplete, resultsAction: 'end' }), 'hero');

  assert.equal(nextAfterResults({ progress: complete, resultsAction: 'switch' }), 'stations');
  assert.equal(nextAfterResults({ progress: complete, resultsAction: 'final' }), 'final');
  assert.equal(nextAfterResults({ progress: complete, resultsAction: 'end' }), 'hero');

  // Unknown/missing actions keep the results screen.
  assert.equal(nextAfterResults({ progress: complete, resultsAction: 'nope' }), 'results');
  assert.equal(nextAfterResults(), 'results');
});

test('finalLines: one line per station plus total and ranking position', () => {
  const summary = {
    player: 'Ana',
    games: [
      { gameId: 'grape-ninja', score: 120, date: 1, played: true },
      { gameId: 'wine-quiz', score: 0, date: null, played: false },
    ],
    total: 120,
    played: 1,
    totalGames: 2,
    complete: false,
    rank: { position: 2, players: 4 },
  };
  const lines = finalLines(summary);
  assert.ok(Array.isArray(lines));
  assert.equal(lines.length, 4);
  assert.ok(lines[0].includes('120'));
  assert.ok(lines[1].includes('Sin jugar'));
  assert.ok(lines[2].includes('120'));
  assert.ok(lines[3].includes('2') && lines[3].includes('4'));
  assert.deepEqual(finalLines(null), []);
  assert.deepEqual(finalLines({}), []);
});
