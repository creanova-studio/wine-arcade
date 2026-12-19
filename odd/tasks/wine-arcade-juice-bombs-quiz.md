# Wine Arcade — vivid fruit juice, lit-fuse bombs, realistic detail & Wine Quiz layout

Feature: refine models with higher resolution, vivid colors, juicy cut faces/splashes, lit-fuse bomb visuals for penalty/danger items, and clean up the Wine Quiz (El Gran Enólogo) question/answer showcase layout. Branch: `feature/wine-arcade`; test runner: `npm test` + `npm run build`.

## Specs

S1 — "Nuevamente segui refinando que este bien estilizado mas detalles mas resolucion mas realistas, por ejemplo las frutas con colores vivos que se note el jugo en el corte."
S2 — "lo que te restan puntos sean bombas con mecha encendida."
S3 — "fijate que quede bien lo de preguntas y respuestas"
S4 — "apura que salga al toke" — direct execution, minimal overhead, preserve all existing game rules, kind names, score tables, DOM hooks and test contracts.

## Tasks

T1 — Shared models & textures: higher-resolution vivid fruit/berry/flesh textures, glossy cut-flesh cap with seeds/core/juice rim on fruit and grape halves, and lit-fuse bomb model (cast-iron sphere, brass collar, twisted rope fuse, glowing ember/flame tip) rendered for penalty/danger kinds (`stone`, `rotten`, `dry-leaf`) plus exported `createBomb`; route: bounded writer on `src/objects/models.js`, `src/objects/textures.js`, `src/objects/models.test.mjs`; commit: `feat(models): add juicy fruit cut faces and lit-fuse bomb models`.
T2 — Grape Ninja & La Cosecha: juice splash/droplet burst + wet cut sheen on slice, and lit-fuse bomb visuals + fuse sparks for danger/penalty items in both games; route: bounded writer on `src/games/grape-ninja/index.js`, `src/games/grape-harvest/index.js`; commit: `feat(games): add cut juice splash and lit-fuse bomb effects`.
T3 — Wine Quiz (El Gran Enólogo): remove/tuck the overlapping floating bottle+corkscrew emblem behind the header/question, always show a well-framed 3D showcase above the question card, and polish question/answer/feedback layout; route: bounded writer on `src/games/wine-quiz/index.js`, `src/games/wine-quiz/styles.js`; commit: `feat(wine-quiz): clean up showcase and question-answer layout`.
T4 — Build, test, refresh live preview and record evidence; route: parent; commit: `docs(odd): record juicy fruit, bomb and quiz refinement`.

## Log

L1 (verbatim user request, 2026-12-18): "Nuevamente segui refinando que este bien estilizado mas detalles mas resolucion mas realistas, por ejemplo las frutas con colores vivos que se note el jugo en el corte. lo que te restan puntos sean bombas con mecha encendida. fijate que quede bien lo de preguntas y respuestas"
L2 (verbatim user urgency note, 2026-12-18): "apura que salga al toke"

L3 (verified T1–T3, 2026-12-18): T1 upgrades fruit skin texture to 512², adds 512² `fruitFlesh` wet-pulp texture, glossier vivid berry/fruit/flesh materials, merged juicy cut faces with seeds/juice beads for fruit halves and wet pulp core for cluster halves, and `createBomb` (cast-iron bomb, braided fuse, emissive fuse-tip + glow, `userData.fuseTipPos`); `stone`/`rotten`/`dry-leaf`/`grapes-rotten` render as lit-fuse bombs with their original `userData.kind` and draw budgets. T2 adds pooled 3D juice droplets + splatter ring on Grape Ninja slices, camera-facing cut faces, fuse ember pulses + spark emission + fiery danger bursts for Grape Ninja and La Cosecha penalty bombs. T3 removes the floating bottle/corkscrew emblem, shows a default wine-glass showcase prop on non-visual questions, refits the pedestal inside the showcase window, and makes answer cards opaque with gold-bordered question/feedback cards. Menu decorative dry leaves switched to green. `npm test` 195/195 pass; `npm run build` 63 modules; `node scripts/snap.mjs --only grape-ninja,grape-harvest,wine-quiz` → 3 captures, `errorCount: 0`; inspected PNGs show the lit-fuse bomb with glowing fuse in La Cosecha and the clean Wine Quiz showcase + opaque readable A–D answers with feedback card.

L4 (nota posterior, 2026-12-19, `57b9660`): Grape Ninja se ajustó de nuevo: la bomba con mecha encendida es el único tipo de peligro (`DANGER_KINDS = ['bomb']`, `ALL_KINDS` pasa a 7); probabilidad de peligro 20%→34% (`lerp(0.2, 0.34)` en `spawnTable`), intervalo de spawn 0,78 s→0,42 s, caída más rápida (1,06–1,44 s según el commit) y oleadas 2 desde 28% / 3 desde 58%; las gotas de jugo se renderizan con un único `InstancedMesh` en lugar de 48 mallas, con menos partículas/polvo/bokeh y chispas de mecha; el HUD se actualiza solo cuando cambia (tiempo a 20 Hz). Tests actualizados para la nueva tabla de dificultad y el peligro `bomb`.
