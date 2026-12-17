import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../../core/utils.js';
import {
  RUN_SECONDS,
  FEEDBACK_CORRECT,
  FEEDBACK_WRONG,
  questionTime,
  streakMultiplier,
  scoreAnswer,
  buildRunPlan,
  createRound,
  startQuestion,
  selectAnswer,
  tickRound,
  currentQuestion,
  roundStats,
} from './logic.js';

/** Synthetic bank: 40 easy, 40 medium, 40 hard questions. */
function makeBank() {
  const bank = [];
  const cat = ['Varietales', 'Maridajes', 'Curiosidades', 'Bodegas'];
  let id = 1;
  for (const difficulty of [1, 2, 3]) {
    for (let i = 0; i < 40; i++) {
      bank.push({
        id: id++,
        category: cat[id % cat.length],
        difficulty,
        question: `Pregunta sintética ${id} de dificultad ${difficulty}`,
        options: ['Opción A', 'Opción B', 'Opción C', 'Opción D'],
        answer: id % 4,
        explanation: `Explicación sintética número ${id} para la respuesta correcta.`,
      });
    }
  }
  return bank;
}

test('questionTime returns 12, 10 and 9 seconds per difficulty', () => {
  assert.equal(questionTime(1), 12);
  assert.equal(questionTime(2), 10);
  assert.equal(questionTime(3), 9);
  assert.equal(RUN_SECONDS, 75);
  assert.equal(FEEDBACK_CORRECT, 1.9);
  assert.equal(FEEDBACK_WRONG, 2.7);
});

test('streakMultiplier boundaries: 0-1 x1, 2-3 x1.5, 4-5 x2, 6-7 x2.5, 8+ x3', () => {
  assert.equal(streakMultiplier(0), 1);
  assert.equal(streakMultiplier(1), 1);
  assert.equal(streakMultiplier(2), 1.5);
  assert.equal(streakMultiplier(3), 1.5);
  assert.equal(streakMultiplier(4), 2);
  assert.equal(streakMultiplier(5), 2);
  assert.equal(streakMultiplier(6), 2.5);
  assert.equal(streakMultiplier(7), 2.5);
  assert.equal(streakMultiplier(8), 3);
  assert.equal(streakMultiplier(9), 3);
  assert.equal(streakMultiplier(12), 3);
  assert.equal(streakMultiplier(40), 3);
});

test('scoreAnswer speed bonus clamps at 0 and 50 and rounds half up', () => {
  const full = scoreAnswer({ difficulty: 1, timeLeft: 12, streakBefore: 0, correct: true });
  assert.deepEqual(full, {
    base: 100,
    speedBonus: 50,
    multiplier: 1,
    total: 150,
    nextStreak: 1,
  });

  const zero = scoreAnswer({ difficulty: 1, timeLeft: 0, streakBefore: 0, correct: true });
  assert.deepEqual(zero, {
    base: 100,
    speedBonus: 0,
    multiplier: 1,
    total: 100,
    nextStreak: 1,
  });

  // Over the question window clamps to the 50 point bonus.
  const over = scoreAnswer({ difficulty: 3, timeLeft: 30, streakBefore: 0, correct: true });
  assert.equal(over.speedBonus, 50);
  assert.equal(over.total, 150);

  // Negative time clamps to 0.
  const neg = scoreAnswer({ difficulty: 2, timeLeft: -4, streakBefore: 0, correct: true });
  assert.equal(neg.speedBonus, 0);
  assert.equal(neg.total, 100);

  // 50 * (3/12) = 12.5 -> rounds to 13.
  const half = scoreAnswer({ difficulty: 1, timeLeft: 3, streakBefore: 0, correct: true });
  assert.equal(half.speedBonus, 13);
  assert.equal(half.total, 113);

  // 50 * (1/9) = 5.555... -> rounds to 6.
  const frac = scoreAnswer({ difficulty: 3, timeLeft: 1, streakBefore: 0, correct: true });
  assert.equal(frac.speedBonus, 6);
  assert.equal(frac.total, 106);
});

test('scoreAnswer applies streak multiplier and exact rounded totals', () => {
  // (100 + 50) * 1.5 = 225
  const r2 = scoreAnswer({ difficulty: 1, timeLeft: 12, streakBefore: 2, correct: true });
  assert.equal(r2.multiplier, 1.5);
  assert.equal(r2.total, 225);
  assert.equal(r2.nextStreak, 3);

  // (100 + 50) * 2 = 300
  const r4 = scoreAnswer({ difficulty: 1, timeLeft: 12, streakBefore: 4, correct: true });
  assert.equal(r4.multiplier, 2);
  assert.equal(r4.total, 300);

  // (100 + 50) * 2.5 = 375
  const r6 = scoreAnswer({ difficulty: 1, timeLeft: 12, streakBefore: 6, correct: true });
  assert.equal(r6.multiplier, 2.5);
  assert.equal(r6.total, 375);

  // (100 + 50) * 3 = 450
  const r8 = scoreAnswer({ difficulty: 1, timeLeft: 12, streakBefore: 8, correct: true });
  assert.equal(r8.multiplier, 3);
  assert.equal(r8.total, 450);

  // Half rounding with multiplier: (100 + 25) * 1.5 = 187.5 -> 188.
  const half = scoreAnswer({ difficulty: 1, timeLeft: 6, streakBefore: 2, correct: true });
  assert.equal(half.speedBonus, 25);
  assert.equal(half.total, 188);
});

test('scoreAnswer wrong and timeout zero everything and reset the streak', () => {
  const wrong = scoreAnswer({ difficulty: 1, timeLeft: 12, streakBefore: 7, correct: false });
  assert.deepEqual(wrong, {
    base: 0,
    speedBonus: 0,
    multiplier: 0,
    total: 0,
    nextStreak: 0,
  });
});

test('buildRunPlan picks non-repeating questions with a 4/6/rest difficulty ramp', () => {
  const bank = makeBank();
  const rng = mulberry32(12345);
  const plan = buildRunPlan(bank, rng, 40);
  assert.equal(plan.length, 40);
  assert.equal(new Set(plan).size, plan.length, 'no repeated questions');
  for (const idx of plan) {
    assert.ok(Number.isInteger(idx) && idx >= 0 && idx < bank.length);
  }
  // First 4 are difficulty 1.
  for (let i = 0; i < 4; i++) assert.equal(bank[plan[i]].difficulty, 1, `slot ${i}`);
  // Next 6 are difficulty 2.
  for (let i = 4; i < 10; i++) assert.equal(bank[plan[i]].difficulty, 2, `slot ${i}`);
  // Rest mixes 3 and 2 and includes both.
  const restDiffs = plan.slice(10).map((idx) => bank[idx].difficulty);
  assert.ok(restDiffs.every((d) => d === 3 || d === 2), 'rest only difficulty 3 or 2');
  assert.ok(restDiffs.includes(3), 'rest includes difficulty 3');
  assert.ok(restDiffs.includes(2), 'rest includes difficulty 2');
});

test('buildRunPlan is deterministic with rng, respects count and small banks', () => {
  const bank = makeBank();
  const a = buildRunPlan(bank, mulberry32(777), 40);
  const b = buildRunPlan(bank, mulberry32(777), 40);
  assert.deepEqual(a, b);
  const c = buildRunPlan(bank, mulberry32(778), 40);
  assert.notDeepEqual(a, c);

  assert.equal(buildRunPlan(bank, mulberry32(1), 12).length, 12);

  const small = bank.slice(0, 5);
  const smallPlan = buildRunPlan(small, mulberry32(2), 40);
  assert.equal(smallPlan.length, 5);
  assert.equal(new Set(smallPlan).size, 5);
  for (const idx of smallPlan) assert.ok(idx >= 0 && idx < 5);

  assert.deepEqual(buildRunPlan([], mulberry32(3), 40), []);
});

test('createRound builds the initial run state and first question timer', () => {
  const bank = makeBank();
  const plan = buildRunPlan(bank, mulberry32(99), 20);
  const state = createRound(plan, bank);
  assert.deepEqual(state.plan, plan);
  assert.equal(state.index, 0);
  assert.equal(state.runLeft, 75);
  assert.equal(state.questionLeft, 12);
  assert.equal(state.phase, 'question');
  assert.equal(state.streak, 0);
  assert.equal(state.bestStreak, 0);
  assert.equal(state.score, 0);
  assert.equal(state.answered, 0);
  assert.equal(state.correct, 0);
  assert.equal(state.feedback, null);
  assert.equal(state.finished, false);
  assert.equal(currentQuestion(state, bank).id, bank[plan[0]].id);
  assert.equal(startQuestion(state, bank).id, bank[plan[0]].id);
  assert.equal(state.questionLeft, 12);
});

test('selectAnswer correct awards points, feedback and 1.9 s feedback window', () => {
  const bank = makeBank();
  const plan = buildRunPlan(bank, mulberry32(5), 10);
  const state = createRound(plan, bank);
  const q = currentQuestion(state, bank);
  const res = selectAnswer(state, bank, q.answer);
  assert.deepEqual(res, {
    correct: true,
    chosen: q.answer,
    answer: q.answer,
    explanation: q.explanation,
    points: 150,
  });
  assert.equal(state.phase, 'feedback');
  assert.equal(state.feedbackLeft, 1.9);
  assert.equal(state.streak, 1);
  assert.equal(state.bestStreak, 1);
  assert.equal(state.answered, 1);
  assert.equal(state.correct, 1);
  assert.equal(state.score, 150);
  // A second answer during feedback is ignored.
  assert.equal(selectAnswer(state, bank, 0), null);
  assert.equal(state.answered, 1);
  assert.equal(state.score, 150);
});

test('selectAnswer wrong resets streak and enters 2.7 s feedback', () => {
  const bank = makeBank();
  const plan = buildRunPlan(bank, mulberry32(6), 10);
  const state = createRound(plan, bank);
  // Answer first question correctly.
  const q0 = currentQuestion(state, bank);
  selectAnswer(state, bank, q0.answer);
  tickRound(state, bank, 1.9);
  assert.equal(state.index, 1);
  assert.equal(state.streak, 1);
  assert.equal(state.bestStreak, 1);
  // Answer second question wrong.
  const q1 = currentQuestion(state, bank);
  const wrongIndex = (q1.answer + 1) % 4;
  const res = selectAnswer(state, bank, wrongIndex);
  assert.deepEqual(res, {
    correct: false,
    chosen: wrongIndex,
    answer: q1.answer,
    explanation: q1.explanation,
    points: 0,
  });
  assert.equal(state.phase, 'feedback');
  assert.equal(state.feedbackLeft, 2.7);
  assert.equal(state.streak, 0);
  assert.equal(state.bestStreak, 1);
  assert.equal(state.answered, 2);
  assert.equal(state.correct, 1);
  assert.equal(state.score, 150);
  // A correct answer after the wrong one starts a fresh x1 streak.
  tickRound(state, bank, 2.7);
  assert.equal(state.index, 2);
  const q2 = currentQuestion(state, bank);
  const res2 = selectAnswer(state, bank, q2.answer);
  const expectedBonus = Math.round(50 * Math.min(1, state.questionLeft / questionTime(q2.difficulty)));
  assert.equal(res2.points, 100 + expectedBonus);
  assert.equal(state.streak, 1);
});

test('question timeout enters wrong feedback with chosen null and zero points', () => {
  const bank = makeBank();
  const plan = buildRunPlan(bank, mulberry32(7), 10);
  const state = createRound(plan, bank);
  const q = currentQuestion(state, bank);
  assert.equal(tickRound(state, bank, questionTime(q.difficulty) - 0.1), false);
  assert.equal(state.phase, 'question');
  assert.equal(tickRound(state, bank, 0.2), false);
  assert.equal(state.phase, 'feedback');
  assert.equal(state.feedbackLeft, 2.7);
  assert.deepEqual(state.feedback, {
    correct: false,
    chosen: null,
    answer: q.answer,
    explanation: q.explanation,
    points: 0,
  });
  assert.equal(state.answered, 1);
  assert.equal(state.correct, 0);
  assert.equal(state.streak, 0);
  assert.equal(state.score, 0);
});

test('feedback countdown advances automatically to the next question', () => {
  const bank = makeBank();
  const plan = buildRunPlan(bank, mulberry32(8), 10);
  const state = createRound(plan, bank);
  const q0 = currentQuestion(state, bank);
  selectAnswer(state, bank, q0.answer);
  assert.equal(state.phase, 'feedback');
  assert.equal(tickRound(state, bank, 1.0), false);
  assert.equal(state.index, 0, 'still showing feedback');
  assert.equal(state.phase, 'feedback');
  assert.equal(tickRound(state, bank, 0.95), false);
  assert.equal(state.index, 1, 'advanced to the next question');
  assert.equal(state.phase, 'question');
  assert.equal(state.feedback, null);
  const q1 = currentQuestion(state, bank);
  assert.equal(state.questionLeft, questionTime(q1.difficulty));
});

test('run ends when the clock reaches 75 seconds', () => {
  const bank = makeBank();
  const plan = buildRunPlan(bank, mulberry32(9), 60);
  const state = createRound(plan, bank);
  for (let i = 0; i < 749; i++) {
    assert.equal(tickRound(state, bank, 0.1), false, `tick ${i}`);
  }
  assert.equal(state.finished, false);
  assert.ok(Math.abs(state.runLeft - 0.1) < 1e-6);
  assert.equal(tickRound(state, bank, 0.1), true);
  assert.equal(state.finished, true);
  assert.equal(state.runLeft, 0);
  assert.equal(state.phase, 'finished');
  // Further ticks do nothing.
  assert.equal(tickRound(state, bank, 5), true);
  assert.equal(state.runLeft, 0);
  assert.equal(selectAnswer(state, bank, 0), null);
});

test('run ends when the plan is exhausted', () => {
  const bank = makeBank();
  const plan = buildRunPlan(bank, mulberry32(10), 2);
  const state = createRound(plan, bank);
  for (let i = 0; i < 2; i++) {
    const q = currentQuestion(state, bank);
    selectAnswer(state, bank, q.answer);
    const ended = tickRound(state, bank, 1.9);
    if (i === 0) assert.equal(ended, false);
    else assert.equal(ended, true);
  }
  assert.equal(state.finished, true);
  assert.equal(state.index, 2);
  assert.equal(state.phase, 'finished');
  assert.equal(state.answered, 2);
  assert.equal(state.correct, 2);
  assert.equal(state.bestStreak, 2);
});

test('roundStats exposes correct, answered, bestStreak and accuracy percentage', () => {
  const bank = makeBank();
  const plan = buildRunPlan(bank, mulberry32(11), 10);
  const state = createRound(plan, bank);
  assert.deepEqual(roundStats(state), {
    correct: 0,
    answered: 0,
    bestStreak: 0,
    accuracy: 0,
  });
  // Q0 correct, Q1 correct, Q2 wrong.
  let q = currentQuestion(state, bank);
  selectAnswer(state, bank, q.answer);
  tickRound(state, bank, 1.9);
  q = currentQuestion(state, bank);
  selectAnswer(state, bank, q.answer);
  tickRound(state, bank, 1.9);
  q = currentQuestion(state, bank);
  selectAnswer(state, bank, (q.answer + 1) % 4);
  const stats = roundStats(state);
  assert.equal(stats.correct, 2);
  assert.equal(stats.answered, 3);
  assert.equal(stats.bestStreak, 2);
  assert.equal(stats.accuracy, 67);
});
