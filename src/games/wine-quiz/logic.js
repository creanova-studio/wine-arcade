/**
 * El Gran Enólogo — Trivia Vino a Rodríguez: pure rules.
 * No Three.js or DOM imports so it can be unit-tested in Node.
 *
 * Run: 75 s. Question time: easy 12 s, medium 10 s, hard 9 s.
 * Correct: 100 base + speed bonus (up to 50) × streak multiplier.
 * Streak multiplier: 0-1 x1, 2-3 x1.5, 4-5 x2, 6-7 x2.5, 8+ x3.
 */

export const RUN_SECONDS = 75;
export const BASE_POINTS = 100;
export const MAX_SPEED_BONUS = 50;
export const FEEDBACK_CORRECT = 1.9;
export const FEEDBACK_WRONG = 2.7;

export const QUESTION_TIMES = Object.freeze({ 1: 12, 2: 10, 3: 9 });

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Seconds available to answer a question of the given difficulty. */
export function questionTime(difficulty) {
  return QUESTION_TIMES[difficulty] || QUESTION_TIMES[2];
}

/**
 * Streak multiplier applied to the current answer, based on the streak before
 * this answer: 0-1 x1, 2-3 x1.5, 4-5 x2, 6-7 x2.5, 8+ x3.
 */
export function streakMultiplier(streakBefore) {
  const s = Number.isFinite(streakBefore) && streakBefore > 0 ? Math.floor(streakBefore) : 0;
  return Math.min(3, 1 + Math.floor(s / 2) * 0.5);
}

/**
 * Score a single answer.
 * Correct: base 100, speed bonus Math.round(50 * clamp(timeLeft / questionTime, 0, 1)),
 * multiplier from streakMultiplier(streakBefore), total = Math.round((100 + bonus) * mult).
 * Incorrect/timeout: everything 0 and the streak resets.
 */
export function scoreAnswer({ difficulty, timeLeft, streakBefore, correct } = {}) {
  if (!correct) {
    return { base: 0, speedBonus: 0, multiplier: 0, total: 0, nextStreak: 0 };
  }
  const streak = Number.isFinite(streakBefore) && streakBefore > 0 ? Math.floor(streakBefore) : 0;
  const multiplier = streakMultiplier(streak);
  const time = Number.isFinite(timeLeft) ? timeLeft : 0;
  const ratio = clamp01(time / questionTime(difficulty));
  const speedBonus = Math.round(MAX_SPEED_BONUS * ratio);
  const total = Math.round((BASE_POINTS + speedBonus) * multiplier);
  return {
    base: BASE_POINTS,
    speedBonus,
    multiplier,
    total,
    nextStreak: streak + 1,
  };
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const r = rng();
    const j = Math.floor((Number.isFinite(r) ? clamp01(r) : 0) * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Build the non-repeating question order for a run.
 * Ramp: first 4 slots difficulty 1, next 6 difficulty 2, the rest mixed 3/2.
 * Returns an array of indices into `bank` (length min(count, bank.length)),
 * deterministic for a given rng.
 */
export function buildRunPlan(bank, rng = Math.random, count = 40) {
  if (!Array.isArray(bank) || bank.length === 0) return [];
  const rand = typeof rng === 'function' ? rng : Math.random;
  const total = Math.min(Math.max(0, Math.floor(Number.isFinite(count) ? count : 40)), bank.length);
  if (total <= 0) return [];

  const buckets = { 1: [], 2: [], 3: [] };
  for (let i = 0; i < bank.length; i++) {
    const d = bank[i]?.difficulty;
    const key = d === 1 ? 1 : d === 3 ? 3 : 2;
    buckets[key].push(i);
  }
  shuffleInPlace(buckets[1], rand);
  shuffleInPlace(buckets[2], rand);
  shuffleInPlace(buckets[3], rand);

  const ptr = { 1: 0, 2: 0, 3: 0 };
  const nextFrom = (d) => {
    const arr = buckets[d];
    if (ptr[d] < arr.length) return arr[ptr[d]++];
    return -1;
  };
  const nextAny = (preferred) => {
    const order =
      preferred === 3 ? [3, 2, 1] : preferred === 2 ? [2, 3, 1] : [1, 2, 3];
    for (let i = 0; i < order.length; i++) {
      const idx = nextFrom(order[i]);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const plan = [];
  for (let slot = 0; slot < total; slot++) {
    let want;
    if (slot < 4) want = 1;
    else if (slot < 10) want = 2;
    else want = (slot - 10) % 2 === 0 ? 3 : 2;
    const idx = nextAny(want);
    if (idx < 0) break;
    plan.push(idx);
  }
  return plan;
}

/** Resolve the current question from the plan (supports bank indices or objects). */
export function currentQuestion(state, bank) {
  if (!state || !Array.isArray(state.plan)) return null;
  const entry = state.plan[state.index];
  if (entry === undefined || entry === null) return null;
  if (typeof entry === 'object') return entry;
  const q = Array.isArray(bank) ? bank[entry] : null;
  return q || null;
}

function finishRound(state) {
  state.finished = true;
  state.phase = 'finished';
  state.feedbackLeft = 0;
}

/** Fresh run state; starts the first question when the plan is non-empty. */
export function createRound(plan = [], bank = []) {
  const state = {
    plan: Array.isArray(plan) ? plan.slice() : [],
    index: 0,
    runLeft: RUN_SECONDS,
    questionLeft: 0,
    streak: 0,
    bestStreak: 0,
    score: 0,
    answered: 0,
    correct: 0,
    feedback: null,
    feedbackLeft: 0,
    phase: 'question',
    finished: false,
    elapsed: 0,
  };
  if (state.plan.length === 0) {
    finishRound(state);
  } else {
    startQuestion(state, bank);
  }
  return state;
}

/** Arm the timer for the question at state.index and enter question phase. */
export function startQuestion(state, bank) {
  if (!state || state.finished) return null;
  const q = currentQuestion(state, bank);
  if (!q) {
    finishRound(state);
    return null;
  }
  state.phase = 'question';
  state.feedback = null;
  state.feedbackLeft = 0;
  state.questionLeft = questionTime(q.difficulty);
  return q;
}

/**
 * Answer the current question (optionIndex 0..3) or force a timeout with
 * optionIndex null / timeout true. Returns the feedback object and enters the
 * feedback phase with 1.9 s (correct) or 2.7 s (wrong/timeout) countdown.
 */
export function selectAnswer(state, bank, optionIndex, timeout = false) {
  if (!state || state.finished || state.phase !== 'question') return null;
  const q = currentQuestion(state, bank);
  if (!q) {
    finishRound(state);
    return null;
  }
  const isTimeout = timeout === true || optionIndex === null || optionIndex === undefined;
  const chosen = isTimeout ? null : optionIndex;
  const correct = !isTimeout && chosen === q.answer;
  const streakBefore = state.streak;
  const res = scoreAnswer({
    difficulty: q.difficulty,
    timeLeft: state.questionLeft,
    streakBefore,
    correct,
  });

  if (correct) {
    state.streak = res.nextStreak;
    if (state.streak > state.bestStreak) state.bestStreak = state.streak;
    state.correct += 1;
    state.score += res.total;
  } else {
    state.streak = 0;
  }
  state.answered += 1;
  state.feedback = {
    correct,
    chosen,
    answer: q.answer,
    explanation: q.explanation || '',
    points: res.total,
  };
  state.phase = 'feedback';
  state.feedbackLeft = correct ? FEEDBACK_CORRECT : FEEDBACK_WRONG;
  if (isTimeout) state.questionLeft = 0;
  return state.feedback;
}

function advanceQuestion(state, bank) {
  state.index += 1;
  if (state.index >= state.plan.length) {
    finishRound(state);
    return false;
  }
  return startQuestion(state, bank) !== null;
}

/**
 * Advance all round timers by dt seconds: question countdown (timeout enters
 * feedback), feedback countdown (auto-advances or finishes) and the 75 s run
 * clock (0 finishes the run). Returns state.finished.
 */
export function tickRound(state, bank, dt) {
  if (!state || state.finished) return true;
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  state.elapsed += step;
  state.runLeft = Math.max(0, state.runLeft - step);
  if (state.runLeft <= 0) {
    state.runLeft = 0;
    finishRound(state);
    return true;
  }
  if (state.phase === 'question') {
    state.questionLeft -= step;
    if (state.questionLeft <= 0) {
      state.questionLeft = 0;
      selectAnswer(state, bank, null, true);
    }
  } else if (state.phase === 'feedback') {
    state.feedbackLeft -= step;
    if (state.feedbackLeft <= 0) {
      state.feedbackLeft = 0;
      advanceQuestion(state, bank);
    }
  }
  return state.finished;
}

/** Summary stats for the results screen. */
export function roundStats(state) {
  const answered = state?.answered || 0;
  const correct = state?.correct || 0;
  const bestStreak = state?.bestStreak || 0;
  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;
  return { correct, answered, bestStreak, accuracy };
}
