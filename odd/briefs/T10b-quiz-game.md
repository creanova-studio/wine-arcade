# T10b — "El Gran Enólogo — Trivia Vino a Rodríguez" (quiz game module)

Leé primero: `docs/ARCHITECTURE.md` (contrato), `odd/tasks/wine-arcade.md` (Specs S7 + T10), `odd/brand/vino-a-rodriguez-research.md`, `src/games/index.js` (meta 'wine-quiz'), `src/core/GameManager.js`, `src/objects/models.js` (`createWineObject`, kinds, `Materials`, `tex`), `src/effects/ParticleSystem.js`, `src/ui/UIManager.js`, `src/core/utils.js`.

## Files (in `src/games/wine-quiz/`)
- `logic.js` — pure rules, import-free (question selection, scoring, timers, run state).
- `index.js` — default export `{ create(ctx) }`. Loads the bank with a plain static import: `import bank from '../../data/questions.json';` (another worker writes the JSON; your logic tests use a synthetic bank so you do not depend on it).
- `styles.js` — exports `QUIZ_CSS` (string with all `wq-` rules) and `QUIZ_STYLE_ID = 'wq-styles'`.
- `wine-quiz.test.mjs` — node:test + assert/strict, imports `./logic.js` (parent moves it to `tests/`).

Spanish rioplatense (voseo). Brand: Vino a Rodríguez. Mecánica original de trivia intacta.

## Rules (`logic.js`, unit-tested)
- `RUN_SECONDS = 75`. `questionTime(difficulty)`: 1 → 12 s, 2 → 10 s, 3 → 9 s.
- `buildRunPlan(bank, rng, count = 40)`: non-repeating selection for the run, difficulty ramp (e.g., first 4 difficulty 1, next 6 difficulty 2, rest mixed 3/2), length ≥ min(count, bank length), deterministic with rng.
- `streakMultiplier(streakBefore) = 1 + Math.min(3, Math.floor(streakBefore / 2) * 0.5)` → 0–1: ×1; 2–3: ×1.5; 4–5: ×2; 6–7: ×2.5; 8+: ×3.
- `scoreAnswer({ difficulty, timeLeft, streakBefore, correct })` → `{ base, speedBonus, multiplier, total, nextStreak }`: correct → base 100, speedBonus = `Math.round(50 * clamp(timeLeft / questionTime(difficulty), 0, 1))`, multiplier as above, total = `Math.round((100 + speedBonus) * multiplier)`, nextStreak = streakBefore + 1; incorrect/timeout → all 0, nextStreak 0.
- `createRound(plan, bank)` → `{ plan, index, runLeft: 75, questionLeft, streak, bestStreak, score, answered, correct, feedback: null, finished: false }`; `startQuestion(state, bank)` sets questionLeft = questionTime(diff); `selectAnswer(state, bank, optionIndex | null, synthetic timeout)` returns feedback `{ correct, chosen, answer, explanation, points }` and enters 'feedback' with `feedbackLeft = correct ? 1.9 : 2.7`; `tickRound(state, bank, dt)` handles question countdown (timeout → feedback with correct=false), feedback countdown (→ next question or finish), run countdown (0 → finished). `finished` ends the run; expose stats (`correct`, `answered`, `bestStreak`, accuracy).
- Tests must cover: questionTime values; streakMultiplier boundaries; scoreAnswer exact totals incl. rapid bonus clamp (timeLeft 0 → 0, timeLeft ≥ questionTime → 50) and rounding; buildRunPlan no repeats, ramp, length; tickRound run end at 75 s; question timeout; feedback → next question; streak resets on wrong.

## UI (DOM overlay over the 3D scene)
- Append `div.wq-layer.pe` + `<style id="wq-styles">` to `#ui-root` (remove both in dispose).
- Layout (1080×1920, `--u` units): `.wq-layer` positioned `top: calc(210 * var(--u)); left: 0; right: 0; bottom: calc(56 * var(--u)); display:flex; flex-direction:column; padding: 0 calc(44 * var(--u)); gap: calc(22 * var(--u));` pointer-events none; its buttons `.pe`.
- Brand look: cream paper cards (`#F7EFE1` with subtle radial gradient + `box-shadow`), magenta `#90143B` text/borders, sand `#D6B77A` accents, rounded corners ~28*u, big serif question text (~46*u), 4 answer buttons min-height ~124*u (font ~34*u) with letter badges A–D (magenta circle, cream letter), timer bar (`.wq-timer > i`, `transform: scaleX()`, magenta, urgent when ≤ 3 s), progress line `.wq-progress` ("PREGUNTA 4 · Varietales · Nivel medio").
- `.wq-top` (progress + timer bar), `.wq-card` (question), `.wq-answers` (4 buttons), `.wq-feedback` (hidden panel: verdict `¡Correcto!` / `¡Incorrecto!` / `¡Se acabó el tiempo!`, correct answer, explanation, points `+NN`), states `.is-correct` (green #547A46 border/bg), `.is-wrong` (magenta/red), `.is-dim`. When the question has a `visual` model, add class `.wq-has-visual` to the layer (reduces top content height via smaller gaps / max-heights) so the 3D object behind stays visible in the upper-middle window of the screen; otherwise the question sits higher. Buttons use 'click'; call `ctx.audio.sfx('button')` on press and immediately disable further answers.
- Keyboard: `onKey(e)` maps '1'..'4' and 'a'..'d' to answers in 'question' phase.

## 3D scene
- Warm bodega/festival backdrop: plane `tex('feria')` (or `'vineyard'`) at z≈-6 darkened, wood floor, magenta/gold rim lights + warm key light; rotating golden bottle (`createBottle('gold')` scaled 1.0) + corkscrew (`createWineObject('corkscrew')`) + glow sprites as a hero emblem behind the panel (visible through the translucent/dark edges and above the panel); ambient dust `ParticleSystem`; on each question with `visual`, show a pooled "showcase" object at top-center (in front of the backdrop, behind the DOM panel area kept open by `.wq-has-visual`), built from `createWineObject(question.visual)` scaled to fit ~2.4 world units, slowly rotating with a soft golden glow sprite and pedestal glow ring; hide it otherwise.
- Feedback: correct → `particles.burst` gold at showcase/emblem, gsap scale-pop on emblem, `ctx.ui.banner('¡CORRECTO! +NN', {kind:'gold'})`, `ctx.audio.sfx('correct')`, HUD `combo` = multiplier (when ≥ 2), extra `Racha N`, `ctx.score.add(total)`; milestone streak banners `¡RACHA x2!` etc.; wrong/timeout → `ctx.ui.flash('#90143B', 0.22)`, particles dark red, `ctx.audio.sfx('incorrect')`, shake the card (CSS class `.wq-shake` removed after animation), HUD combo 0.
- HUD: `ctx.ui.setHud({ score, time: runLeft, timeMax: 75, combo: multiplier>=2 ? multiplier : 0, extra: 'Racha N' })`.
- End (run finished): `ctx.finishRun({ score: ctx.score.current, duration: 75, rows: [['Aciertos', correct], ['Respuestas', answered], ['Mejor racha', bestStreak], ['Precisión', pct + '%']], stats })` once; freeze input.
- `dispose()`: remove DOM + style tag, kill gsap tweens, particles.dispose(), remove scene children, own resources via ctx.resources. Never dispose shared `Materials`/`tex()`. Use dt only for all timers; no per-frame allocations; update the DOM timer bar only when the value changes by > 0.5%.

## Checks
`node --test src/games/wine-quiz/wine-quiz.test.mjs` and `node --check` every file (index.js uses a static JSON import, so skip Node runtime import checks). Do not run npm install/build; edit only the four files above.
