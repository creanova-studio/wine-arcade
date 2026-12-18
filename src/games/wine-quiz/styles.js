export const QUIZ_STYLE_ID = 'wq-styles';

export const QUIZ_CSS = `
.wq-layer,
.wq-layer.pe {
  position: absolute;
  top: calc(272 * var(--u));
  left: 0;
  right: 0;
  bottom: calc(56 * var(--u));
  /* Fluid column: full width at the 1080×1920 totem (100% === 1080u), capped
     and centred on landscape/ultrawide viewports so answers never stretch
     edge-to-edge. Every size below is a --u multiple. */
  width: min(100%, calc(1280 * var(--u)));
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  padding: 0 calc(44 * var(--u));
  gap: calc(12 * var(--u));
  pointer-events: none;
  z-index: 4;
  isolation: isolate;
  box-sizing: border-box;
  font-family: Georgia, "Times New Roman", serif;
}
/* Subtle warm scrim behind the quiz panel: keeps the showcase window clear
   while the questions, answers and HUD stay high-contrast over the scene. */
.wq-layer::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background:
    radial-gradient(120% 58% at 50% 30%, rgba(22, 7, 16, 0) 46%, rgba(22, 7, 16, 0.2) 78%, rgba(22, 7, 16, 0.38) 100%),
    linear-gradient(180deg, rgba(22, 7, 16, 0) 40%, rgba(22, 7, 16, 0.18) 68%, rgba(22, 7, 16, 0.32) 100%);
}
.wq-layer.is-hidden { display: none; }
.wq-layer .pe { pointer-events: auto; }

.wq-top {
  display: flex;
  flex-direction: column;
  gap: calc(8 * var(--u));
  flex: 0 0 auto;
}
.wq-progress {
  font-family: "Segoe UI", system-ui, sans-serif;
  font-weight: 700;
  font-size: calc(26 * var(--u));
  line-height: 1.2;
  letter-spacing: calc(2 * var(--u));
  text-transform: uppercase;
  color: #F7EFE1;
  text-shadow: 0 calc(2 * var(--u)) calc(10 * var(--u)) rgba(12, 5, 10, 0.92);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wq-timer {
  width: 100%;
  height: calc(16 * var(--u));
  border-radius: calc(10 * var(--u));
  background: rgba(40, 14, 26, 0.8);
  border: calc(2 * var(--u)) solid rgba(214, 183, 122, 0.78);
  overflow: hidden;
  box-shadow:
    0 calc(2 * var(--u)) calc(10 * var(--u)) rgba(16, 10, 16, 0.55),
    0 0 calc(12 * var(--u)) rgba(224, 169, 63, 0.16);
}
.wq-timer > i {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: calc(8 * var(--u));
  background: linear-gradient(90deg, #90143B, #C4405A 60%, #D6B77A);
  transform-origin: left center;
  transform: scaleX(1);
  transition: transform 0.12s linear;
}
.wq-timer.is-urgent > i,
.wq-timer > i.urgent {
  background: linear-gradient(90deg, #90143B, #E23B58);
}

/* Balanced upper showcase window for the 3D plinth + object, between the
   progress/timer block and the question card. */
.wq-showcase-slot {
  display: block;
  flex: 0 0 auto;
  height: calc(340 * var(--u));
  pointer-events: none;
}

.wq-card {
  flex: 0 0 auto;
  position: relative;
  padding: calc(20 * var(--u)) calc(26 * var(--u));
  border-radius: calc(26 * var(--u));
  border: calc(3 * var(--u)) solid #D6B77A;
  background:
    radial-gradient(circle at 16% 10%, rgba(255, 255, 255, 0.55), rgba(255, 255, 255, 0) 46%),
    radial-gradient(circle at 88% 92%, rgba(224, 169, 63, 0.26), rgba(224, 169, 63, 0) 55%),
    rgba(252, 244, 232, 0.98);
  box-shadow:
    0 calc(10 * var(--u)) calc(24 * var(--u)) rgba(16, 10, 16, 0.55),
    0 0 0 calc(1 * var(--u)) rgba(144, 20, 59, 0.32),
    0 0 calc(20 * var(--u)) rgba(224, 169, 63, 0.2);
  color: #4A1027;
  transform-origin: 50% 50%;
}
.wq-question {
  margin: 0;
  font-family: Georgia, "Times New Roman", serif;
  font-weight: 700;
  font-size: calc(36 * var(--u));
  line-height: 1.17;
  color: #4A1027;
  text-wrap: balance;
}

.wq-answers {
  display: flex;
  flex-direction: column;
  gap: calc(10 * var(--u));
  flex: 0 0 auto;
}
.wq-answer {
  display: flex;
  align-items: center;
  gap: calc(16 * var(--u));
  width: 100%;
  min-height: calc(100 * var(--u));
  padding: calc(12 * var(--u)) calc(18 * var(--u));
  border-radius: calc(22 * var(--u));
  border: calc(3 * var(--u)) solid rgba(144, 20, 59, 0.45);
  background:
    linear-gradient(180deg, rgba(252, 244, 232, 0.98) 0%, rgba(245, 234, 214, 0.97) 100%),
    rgba(252, 244, 232, 0.97);
  box-shadow:
    0 calc(6 * var(--u)) calc(14 * var(--u)) rgba(16, 10, 16, 0.42),
    0 0 calc(10 * var(--u)) rgba(224, 169, 63, 0.12),
    inset 0 calc(1 * var(--u)) 0 rgba(255, 255, 255, 0.85);
  color: #4A1027;
  font-family: "Segoe UI", system-ui, sans-serif;
  font-weight: 700;
  font-size: calc(29 * var(--u));
  line-height: 1.16;
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;
  transition: transform 0.08s ease, border-color 0.12s ease, background 0.12s ease, box-shadow 0.12s ease;
  box-sizing: border-box;
}
.wq-answer:active { transform: scale(0.985); }
.wq-answer[disabled] { cursor: default; }
.wq-answer[disabled]:active { transform: none; }
.wq-badge {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  width: calc(54 * var(--u));
  height: calc(54 * var(--u));
  border-radius: 50%;
  background: #90143B;
  color: #F7EFE1;
  font-family: Georgia, "Times New Roman", serif;
  font-weight: 700;
  font-size: calc(29 * var(--u));
  box-shadow: inset 0 calc(2 * var(--u)) calc(4 * var(--u)) rgba(255, 255, 255, 0.22);
}
.wq-answer-text { flex: 1 1 auto; }

.wq-answer.is-correct {
  border-color: #547A46;
  background:
    linear-gradient(180deg, rgba(234, 242, 226, 0.98) 0%, rgba(215, 230, 201, 0.97) 100%),
    rgba(234, 242, 226, 0.98);
  box-shadow:
    0 0 calc(22 * var(--u)) rgba(84, 122, 70, 0.55),
    0 calc(6 * var(--u)) calc(14 * var(--u)) rgba(16, 10, 16, 0.38);
  color: #2F4A28;
}
.wq-answer.is-correct .wq-badge { background: #547A46; }
.wq-answer.is-wrong {
  border-color: #90143B;
  background:
    linear-gradient(180deg, rgba(246, 221, 228, 0.98) 0%, rgba(233, 185, 199, 0.97) 100%),
    rgba(246, 221, 228, 0.98);
  box-shadow:
    0 0 calc(22 * var(--u)) rgba(144, 20, 59, 0.55),
    0 calc(6 * var(--u)) calc(14 * var(--u)) rgba(16, 10, 16, 0.38);
  color: #6A0F2C;
}
.wq-answer.is-wrong .wq-badge { background: #6A0F2C; }
.wq-answer.is-dim {
  opacity: 1;
  border-color: rgba(214, 183, 122, 0.38);
  background: rgba(40, 14, 26, 0.90);
  box-shadow:
    0 calc(4 * var(--u)) calc(10 * var(--u)) rgba(8, 3, 8, 0.38),
    inset 0 0 0 calc(1 * var(--u)) rgba(214, 183, 122, 0.18);
  color: #CDB5A8;
}
.wq-answer.is-dim .wq-badge {
  background: rgba(214, 183, 122, 0.26);
  color: rgba(247, 239, 225, 0.82);
  box-shadow: none;
}

.wq-feedback {
  display: none;
  flex: 0 0 auto;
  padding: calc(18 * var(--u)) calc(24 * var(--u));
  border-radius: calc(24 * var(--u));
  border: calc(3 * var(--u)) solid #D6B77A;
  background:
    radial-gradient(circle at 86% 8%, rgba(224, 169, 63, 0.28), rgba(224, 169, 63, 0) 50%),
    rgba(252, 244, 232, 0.98);
  box-shadow:
    0 calc(8 * var(--u)) calc(22 * var(--u)) rgba(16, 10, 16, 0.52),
    inset 0 0 0 calc(1 * var(--u)) rgba(144, 20, 59, 0.24);
  color: #4A1027;
  flex-direction: column;
  gap: calc(8 * var(--u));
}
.wq-feedback.is-visible { display: flex; }
.wq-feedback.is-correct {
  box-shadow:
    0 calc(8 * var(--u)) calc(22 * var(--u)) rgba(16, 10, 16, 0.52),
    inset 0 0 0 calc(2 * var(--u)) rgba(84, 122, 70, 0.45);
}
.wq-feedback.is-wrong {
  box-shadow:
    0 calc(8 * var(--u)) calc(22 * var(--u)) rgba(16, 10, 16, 0.52),
    inset 0 0 0 calc(2 * var(--u)) rgba(144, 20, 59, 0.38);
}
.wq-verdict-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: calc(16 * var(--u));
}
.wq-verdict {
  font-family: Georgia, "Times New Roman", serif;
  font-weight: 700;
  font-size: calc(38 * var(--u));
  line-height: 1.1;
  color: #90143B;
  display: flex;
  align-items: center;
  flex: 1 1 auto;
}
.wq-feedback.is-correct .wq-verdict { color: #547A46; }
.wq-points {
  font-family: "Segoe UI", system-ui, sans-serif;
  font-weight: 800;
  font-size: calc(32 * var(--u));
  color: #90143B;
  background: rgba(214, 183, 122, 0.35);
  border-radius: calc(16 * var(--u));
  padding: calc(4 * var(--u)) calc(14 * var(--u));
  white-space: nowrap;
}
.wq-feedback.is-correct .wq-points { color: #2F4A28; background: rgba(84, 122, 70, 0.2); }
.wq-answer-line {
  font-family: "Segoe UI", system-ui, sans-serif;
  font-weight: 700;
  font-size: calc(26 * var(--u));
  line-height: 1.2;
  color: #90143B;
}
.wq-explanation {
  font-family: "Segoe UI", system-ui, sans-serif;
  font-weight: 500;
  font-size: calc(23 * var(--u));
  line-height: 1.28;
  color: #4A1027;
}

/* Visual questions keep the upper-middle showcase window reserved above the
   question card; non-visual questions share the same slot via a default prop. */
.wq-layer.wq-has-visual {
  gap: calc(12 * var(--u));
}
.wq-layer.wq-has-visual .wq-showcase-slot {
  display: block;
  height: calc(340 * var(--u));
}
.wq-layer.wq-has-visual .wq-top { gap: calc(8 * var(--u)); }
.wq-layer.wq-has-visual .wq-card {
  padding: calc(20 * var(--u)) calc(26 * var(--u));
  border-radius: calc(26 * var(--u));
}
.wq-layer.wq-has-visual .wq-question { font-size: calc(36 * var(--u)); }
.wq-layer.wq-has-visual .wq-answers { gap: calc(10 * var(--u)); }
.wq-layer.wq-has-visual .wq-answer {
  min-height: calc(100 * var(--u));
  padding: calc(12 * var(--u)) calc(18 * var(--u));
  font-size: calc(29 * var(--u));
}
.wq-layer.wq-has-visual .wq-badge {
  width: calc(54 * var(--u));
  height: calc(54 * var(--u));
  font-size: calc(29 * var(--u));
}
.wq-layer.wq-has-visual .wq-feedback { padding: calc(18 * var(--u)) calc(24 * var(--u)); gap: calc(8 * var(--u)); }
.wq-layer.wq-has-visual .wq-verdict { font-size: calc(38 * var(--u)); }
.wq-layer.wq-has-visual .wq-points { font-size: calc(32 * var(--u)); }
.wq-layer.wq-has-visual .wq-answer-line { font-size: calc(26 * var(--u)); }
.wq-layer.wq-has-visual .wq-explanation { font-size: calc(23 * var(--u)); }

.wq-shake {
  animation: wq-shake 0.4s cubic-bezier(0.36, 0.07, 0.19, 0.97);
}
@keyframes wq-shake {
  0%, 100% { transform: translateX(0) rotate(0deg); }
  15% { transform: translateX(calc(-12 * var(--u))) rotate(-0.8deg); }
  30% { transform: translateX(calc(11 * var(--u))) rotate(0.7deg); }
  45% { transform: translateX(calc(-9 * var(--u))) rotate(-0.5deg); }
  60% { transform: translateX(calc(7 * var(--u))) rotate(0.4deg); }
  75% { transform: translateX(calc(-4 * var(--u))) rotate(-0.2deg); }
}
`;
