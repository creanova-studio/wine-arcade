import * as THREE from 'three';
import { gsap } from 'gsap';
import bank from '../../data/questions.json';
import {
  tex,
  createWineObject,
  createBottle,
  createGlowSprite,
} from '../../objects/models.js';
import { ParticleSystem } from '../../effects/ParticleSystem.js';
import { clamp, rand, mulberry32 } from '../../core/utils.js';
import {
  RUN_SECONDS,
  FEEDBACK_CORRECT,
  FEEDBACK_WRONG,
  createRound,
  buildRunPlan,
  selectAnswer,
  tickRound,
  currentQuestion,
  roundStats,
  streakMultiplier,
  questionTime,
} from './logic.js';
import { QUIZ_CSS, QUIZ_STYLE_ID } from './styles.js';

// Module-level scratch objects: update never allocates.
const _origin = new THREE.Vector3();
const _dustOrigin = new THREE.Vector3();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();

const KEY_MAP = Object.freeze({
  '1': 0,
  '2': 1,
  '3': 2,
  '4': 3,
  a: 0,
  b: 1,
  c: 2,
  d: 3,
});

const ANSWER_LETTERS = ['A', 'B', 'C', 'D'];
const EMBLEM_Y = 4.35;
const SHOWCASE_Y = 3.0;
const SHOWCASE_FIT = 2.4;

const HUD_SPEC = { timer: 'countdown', lives: 0, combo: true, extra: 'Racha 0', accent: '#E0A458' };

function mk(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

export default {
  hud: HUD_SPEC,

  tutorial: {
    title: 'Demostrá cuánto sabés',
    lines: [
      'Elegí una de las cuatro respuestas antes que se acabe el tiempo.',
      'Respuesta correcta: 100 puntos y bonificación por rapidez.',
      'La racha de aciertos multiplica tu puntuación.',
    ],
    demo: 'quiz',
    accent: '#E0A458',
  },

  async create(ctx) {
    const sceneManager = ctx.sceneManager;
    const initialSettings = ctx.perf?.settings || { particles: 1, shadows: true, shadowSize: 1024 };
    const resources = ctx.resources || null;

    // -----------------------------------------------------------------------
    // DOM overlay (cream paper trivia panel over the 3D scene)
    // -----------------------------------------------------------------------
    const root = document.getElementById('ui-root') || ctx.ui?.root || document.body;

    const styleEl = document.createElement('style');
    styleEl.id = QUIZ_STYLE_ID;
    styleEl.textContent = QUIZ_CSS;
    root.append(styleEl);

    const layer = mk('div', 'wq-layer pe is-hidden');
    const topEl = mk('div', 'wq-top');
    const progressEl = mk('div', 'wq-progress', 'PREGUNTA 1');
    const timerEl = mk('div', 'wq-timer');
    const timerFill = mk('i');
    timerEl.append(timerFill);
    topEl.append(progressEl, timerEl);

    const showcaseSlot = mk('div', 'wq-showcase-slot');

    const cardEl = mk('div', 'wq-card');
    const questionEl = mk('p', 'wq-question', '');
    cardEl.append(questionEl);

    const answersEl = mk('div', 'wq-answers');
    const answerBtns = [];
    const answerTexts = [];
    for (let i = 0; i < 4; i++) {
      const btn = mk('button', 'wq-answer pe');
      btn.type = 'button';
      btn.dataset.index = String(i);
      const badge = mk('span', 'wq-badge', ANSWER_LETTERS[i]);
      const text = mk('span', 'wq-answer-text', '');
      btn.append(badge, text);
      answerBtns.push(btn);
      answerTexts.push(text);
      answersEl.append(btn);
    }

    const feedbackEl = mk('div', 'wq-feedback');
    const verdictRow = mk('div', 'wq-verdict-row');
    const verdictEl = mk('div', 'wq-verdict', '');
    const pointsEl = mk('div', 'wq-points', '');
    verdictRow.append(verdictEl, pointsEl);
    const answerLineEl = mk('div', 'wq-answer-line', '');
    const explanationEl = mk('div', 'wq-explanation', '');
    feedbackEl.append(verdictRow, answerLineEl, explanationEl);

    layer.append(topEl, showcaseSlot, cardEl, answersEl, feedbackEl);
    root.append(layer);

    // -----------------------------------------------------------------------
    // Scene, camera, lights: warm bodega / festival backdrop
    // -----------------------------------------------------------------------
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x1c0710, 18, 42);

    const camera = new THREE.PerspectiveCamera(
      45,
      (sceneManager?.width || 1080) / Math.max(1, sceneManager?.height || 1920),
      0.1,
      100,
    );
    camera.position.set(0, 0, 15);
    camera.lookAt(0, 0, 0);

    const owned = [];
    const own = (res) => {
      if (!res) return res;
      owned.push(res);
      resources?.add?.(res);
      return res;
    };

    // Darkened festival backdrop plane (shared procedural texture).
    const bgGeo = own(new THREE.PlaneGeometry(26, 42));
    const bgMat = own(
      new THREE.MeshBasicMaterial({
        map: tex('feria'),
        color: 0x7a4152,
        depthWrite: false,
        fog: false,
      }),
    );
    const backdrop = new THREE.Mesh(bgGeo, bgMat);
    backdrop.position.set(0, 0, -6);
    backdrop.renderOrder = -10;
    scene.add(backdrop);

    // Wooden bodega floor.
    const floorGeo = own(new THREE.PlaneGeometry(26, 28));
    const floorMat = own(
      new THREE.MeshStandardMaterial({
        map: tex('wood'),
        color: 0x8a6148,
        roughness: 0.78,
        metalness: 0.04,
      }),
    );
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -6.35, -1);
    floor.receiveShadow = true;
    scene.add(floor);

    const hemi = new THREE.HemisphereLight(0xffd9b0, 0x1c0710, 0.62);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffd2a0, 1.35);
    keyLight.position.set(4.5, 9, 10);
    keyLight.target.position.set(0, 1, 0);
    const initialShadowSize = initialSettings.shadowSize || 1024;
    keyLight.shadow.mapSize.set(initialShadowSize, initialShadowSize);
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 40;
    keyLight.shadow.bias = -0.0006;
    keyLight.shadow.normalBias = 0.02;
    keyLight.castShadow = !!initialSettings.shadows;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const goldRim = new THREE.DirectionalLight(0xd6ad62, 0.85);
    goldRim.position.set(-5, 5, -4);
    scene.add(goldRim);

    const magentaRim = new THREE.PointLight(0xb3123f, 12, 32, 2);
    magentaRim.position.set(0, -1.5, -3);
    scene.add(magentaRim);

    const warmFill = new THREE.PointLight(0xffc98a, 5.5, 26, 2);
    warmFill.position.set(2.8, 4.5, 3.5);
    scene.add(warmFill);

    // -----------------------------------------------------------------------
    // Hero emblem behind the panel: golden bottle + corkscrew + glow sprites
    // -----------------------------------------------------------------------
    const emblem = new THREE.Group();
    const emblemBottle = createBottle('gold');
    emblemBottle.scale.setScalar(1.0);
    emblemBottle.rotation.z = -0.16;
    emblem.add(emblemBottle);
    const emblemCorkscrew = createWineObject('corkscrew');
    emblemCorkscrew.scale.setScalar(0.85);
    emblemCorkscrew.position.set(1.3, -0.55, 0.25);
    emblemCorkscrew.rotation.z = -0.38;
    emblem.add(emblemCorkscrew);
    const emblemGlow = createGlowSprite(0xffd88a, 4.4);
    emblemGlow.position.set(0, -0.1, -0.6);
    emblem.add(emblemGlow);
    const emblemGlowWarm = createGlowSprite(0xffb46a, 2.4);
    emblemGlowWarm.position.set(0.2, -0.4, -0.4);
    emblem.add(emblemGlowWarm);
    emblem.position.set(-2.35, EMBLEM_Y, -3.1);
    scene.add(emblem);

    // -----------------------------------------------------------------------
    // Showcase anchor for visual questions (pooled per model kind)
    // -----------------------------------------------------------------------
    const showcaseAnchor = new THREE.Group();
    showcaseAnchor.position.set(0, SHOWCASE_Y, -0.9);
    scene.add(showcaseAnchor);

    const showcaseGlow = createGlowSprite(0xffd88a, 3.4);
    showcaseGlow.position.set(0, 0.05, -0.5);
    showcaseGlow.visible = false;
    showcaseAnchor.add(showcaseGlow);

    const plinthFootGeo = own(new THREE.CylinderGeometry(1.22, 1.28, 0.12, 48));
    const plinthFootMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x4a1027,
        roughness: 0.48,
        metalness: 0.38,
      }),
    );
    const plinthFoot = new THREE.Mesh(plinthFootGeo, plinthFootMat);
    plinthFoot.position.set(0, -1.57, 0);
    plinthFoot.visible = false;
    showcaseAnchor.add(plinthFoot);

    const plinthBodyGeo = own(new THREE.CylinderGeometry(1.16, 1.22, 0.28, 48));
    const plinthBodyMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x6a2b35,
        roughness: 0.58,
        metalness: 0.12,
      }),
    );
    const plinthBody = new THREE.Mesh(plinthBodyGeo, plinthBodyMat);
    plinthBody.position.set(0, -1.37, 0);
    plinthBody.visible = false;
    showcaseAnchor.add(plinthBody);

    const plinthTopGeo = own(new THREE.CylinderGeometry(1.2, 1.16, 0.08, 48));
    const plinthTopMat = own(
      new THREE.MeshStandardMaterial({
        color: 0x4a2035,
        roughness: 0.38,
        metalness: 0.24,
      }),
    );
    const plinthTop = new THREE.Mesh(plinthTopGeo, plinthTopMat);
    plinthTop.position.set(0, -1.19, 0);
    plinthTop.visible = false;
    showcaseAnchor.add(plinthTop);

    const pedestalGeo = own(new THREE.RingGeometry(0.88, 1.2, 48));
    const pedestalMat = own(
      new THREE.MeshBasicMaterial({
        color: 0xe7c887,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.rotation.x = -Math.PI / 2;
    pedestal.position.set(0, -1.145, 0);
    pedestal.visible = false;
    showcaseAnchor.add(pedestal);

    const showcasePool = new Map();
    let activeShowcase = null;

    function showVisual(kind) {
      if (!kind) {
        hideVisual();
        return;
      }
      let entry = showcasePool.get(kind);
      if (!entry) {
        const group = createWineObject(kind);
        _box.setFromObject(group);
        _box.getSize(_size);
        const maxDim = Math.max(_size.x, _size.y, _size.z) || 1;
        const baseScale = SHOWCASE_FIT / maxDim;
        group.scale.setScalar(baseScale);
        // Seat every pooled prop on the display surface regardless of its pivot.
        group.position.y = -1.12 - _box.min.y * baseScale;
        group.visible = false;
        showcaseAnchor.add(group);
        entry = { group, baseScale };
        showcasePool.set(kind, entry);
      }
      if (activeShowcase && activeShowcase !== entry) activeShowcase.group.visible = false;
      activeShowcase = entry;
      entry.group.visible = true;
      showcaseGlow.visible = true;
      plinthFoot.visible = true;
      plinthBody.visible = true;
      plinthTop.visible = true;
      pedestal.visible = true;
      layer.classList.add('wq-has-visual');
    }

    function hideVisual() {
      if (activeShowcase) activeShowcase.group.visible = false;
      activeShowcase = null;
      showcaseGlow.visible = false;
      plinthFoot.visible = false;
      plinthBody.visible = false;
      plinthTop.visible = false;
      pedestal.visible = false;
      layer.classList.remove('wq-has-visual');
    }

    // -----------------------------------------------------------------------
    // Effects: one ParticleSystem for feedback bursts + ambient golden dust
    // -----------------------------------------------------------------------
    const particles = new ParticleSystem({
      max: 420,
      size: 0.42,
      resources,
      qualityScale: initialSettings.particles ?? 1,
      texture: null,
    });
    scene.add(particles.points);

    function emitDust() {
      _dustOrigin.set(rand(-4.2, 4.2), rand(-4.6, 3.8), rand(-4.8, -1.2));
      particles.burst(_dustOrigin, {
        count: 2,
        colors: [0xffd88a, 0xf6ebd5, 0xd6b77a],
        speedMin: 0.04,
        speedMax: 0.28,
        lifeMin: 1.6,
        lifeMax: 3.4,
        gravity: 0.04,
        drag: 0.06,
        spread: 0.35,
        intensity: 0.5,
        upward: 0.7,
      });
    }

    function effectOrigin() {
      if (activeShowcase && activeShowcase.group.visible) {
        _origin.set(showcaseAnchor.position.x, showcaseAnchor.position.y, showcaseAnchor.position.z + 0.4);
      } else {
        _origin.set(emblem.position.x + 1.6, emblem.position.y, emblem.position.z + 1);
      }
      return _origin;
    }

    // -----------------------------------------------------------------------
    // Game state
    // -----------------------------------------------------------------------
    let round = null;
    let running = false;
    let finished = false;
    let inputLocked = false;
    let appliedFeedbackIndex = -1;
    let time = 0;
    let ambientTimer = 0;
    let lastBarPct = -1;
    let lastUrgent = false;

    function disableAnswers() {
      for (let i = 0; i < 4; i++) {
        answerBtns[i].disabled = true;
        answerBtns[i].classList.remove('pe');
      }
    }

    function enableAnswers() {
      for (let i = 0; i < 4; i++) {
        answerBtns[i].disabled = false;
        answerBtns[i].classList.add('pe');
      }
    }

    function updateBar(force = false) {
      if (!round) return;
      const q = currentQuestion(round, bank);
      let pct = 0;
      let urgent = false;
      if (round.phase === 'feedback') {
        const maxF = round.feedback?.correct ? FEEDBACK_CORRECT : FEEDBACK_WRONG;
        pct = clamp(round.feedbackLeft / maxF, 0, 1);
      } else if (round.phase === 'question') {
        const total = q ? questionTime(q.difficulty) : 1;
        pct = clamp(round.questionLeft / total, 0, 1);
        urgent = round.questionLeft <= 3;
      }
      if (!force && Math.abs(pct - lastBarPct) <= 0.005 && urgent === lastUrgent) return;
      lastBarPct = pct;
      lastUrgent = urgent;
      timerFill.style.transform = `scaleX(${pct.toFixed(4)})`;
      timerFill.classList.toggle('urgent', urgent);
    }

    function syncHud() {
      if (!round) return;
      const mult = streakMultiplier(round.streak);
      const combo = mult >= 2 ? mult : 0;
      ctx.ui.setHud({
        score: round.score,
        time: round.runLeft,
        timeMax: RUN_SECONDS,
        combo,
        extra: `Racha ${round.streak}`,
      });
    }

    function renderQuestion(q) {
      if (!q) return;
      const n = round.index + 1;
      const nivel = q.difficulty === 1 ? 'fácil' : q.difficulty === 3 ? 'difícil' : 'medio';
      progressEl.textContent = `PREGUNTA ${n} · ${q.category || 'Vino'} · Nivel ${nivel}`;
      questionEl.textContent = q.question || '';
      const options = Array.isArray(q.options) ? q.options : [];
      for (let i = 0; i < 4; i++) {
        answerTexts[i].textContent = options[i] !== undefined ? String(options[i]) : '';
        answerBtns[i].classList.remove('is-correct', 'is-wrong', 'is-dim');
      }
      enableAnswers();
      feedbackEl.classList.remove('is-visible', 'is-correct', 'is-wrong');
      verdictEl.textContent = '';
      pointsEl.textContent = '';
      answerLineEl.textContent = '';
      explanationEl.textContent = '';
      cardEl.classList.remove('wq-shake');
      inputLocked = false;
      if (q.visual) showVisual(q.visual);
      else hideVisual();
      updateBar(true);
    }

    function applyFeedback(res, q) {
      if (!res || !q) return;
      appliedFeedbackIndex = round.index;
      inputLocked = true;
      disableAnswers();
      for (let i = 0; i < 4; i++) {
        const btn = answerBtns[i];
        btn.classList.remove('is-correct', 'is-wrong', 'is-dim');
        if (i === res.answer) btn.classList.add('is-correct');
        else if (i === res.chosen) btn.classList.add('is-wrong');
        else btn.classList.add('is-dim');
      }
      const isTimeout = !res.correct && res.chosen === null;
      verdictEl.textContent = res.correct
        ? '¡Correcto!'
        : isTimeout
          ? '¡Se acabó el tiempo!'
          : '¡Incorrecto!';
      pointsEl.textContent = `+${res.points || 0}`;
      const options = Array.isArray(q.options) ? q.options : [];
      answerLineEl.textContent = `Respuesta correcta: ${options[res.answer] ?? ''}`;
      explanationEl.textContent = res.explanation || q.explanation || '';
      feedbackEl.classList.toggle('is-correct', res.correct);
      feedbackEl.classList.toggle('is-wrong', !res.correct);
      feedbackEl.classList.add('is-visible');

      if (res.correct) {
        ctx.score.add(res.points);
        ctx.audio?.sfx('correct');
        particles.burst(effectOrigin(), {
          count: 34,
          colors: [0xffe4a0, 0xd6ad62, 0xf6ebd5, 0x90143b],
          speedMin: 2.4,
          speedMax: 6.4,
          lifeMin: 0.35,
          lifeMax: 0.85,
          gravity: -4.5,
          drag: 0.9,
          spread: 0.25,
          intensity: 1.8,
          upward: 0.45,
          swirl: 0.8,
        });
        gsap.killTweensOf(emblem.scale);
        gsap.fromTo(
          emblem.scale,
          { x: 1.2, y: 1.2, z: 1.2 },
          { x: 1, y: 1, z: 1, duration: 0.45, ease: 'back.out(2.2)' },
        );
        ctx.ui.banner(`¡CORRECTO! +${res.points}`, { kind: 'gold' });
        const streak = round.streak;
        if (streak >= 2 && streak % 2 === 0) {
          ctx.ui.banner(`¡RACHA x${streak}!`, { kind: 'combo' });
          ctx.audio?.sfx('combo', { volume: 0.85 });
        }
      } else {
        ctx.ui.flash('#90143B', 0.22);
        particles.burst(effectOrigin(), {
          count: 26,
          colors: [0x90143b, 0x4a1027, 0x260d1a, 0x6a0f2c],
          speedMin: 2.0,
          speedMax: 5.4,
          lifeMin: 0.35,
          lifeMax: 0.8,
          gravity: -7,
          drag: 1.0,
          spread: 0.25,
          intensity: 1.2,
          upward: 0.2,
        });
        ctx.audio?.sfx('incorrect');
        cardEl.classList.remove('wq-shake');
        void cardEl.offsetWidth;
        cardEl.classList.add('wq-shake');
        ctx.after(0.42, () => {
          cardEl.classList.remove('wq-shake');
        });
      }
      updateBar(true);
      syncHud();
    }

    function answerWith(index) {
      if (!running || finished || !round || round.phase !== 'question' || inputLocked) return;
      ctx.audio?.sfx('button');
      inputLocked = true;
      disableAnswers();
      const q = currentQuestion(round, bank);
      const res = selectAnswer(round, bank, index, false);
      if (res) applyFeedback(res, q);
    }

    for (let i = 0; i < 4; i++) {
      answerBtns[i].addEventListener('click', () => answerWith(i));
    }

    function onKey(e) {
      if (!running || finished || !round || round.phase !== 'question') return;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = String(e.key || '').toLowerCase();
      const index = KEY_MAP[key];
      if (index === undefined) return;
      if (typeof e.preventDefault === 'function') e.preventDefault();
      answerWith(index);
    }
    if (typeof window !== 'undefined') window.addEventListener('keydown', onKey);

    function endRun() {
      if (finished) return;
      finished = true;
      running = false;
      inputLocked = true;
      disableAnswers();
      layer.classList.add('is-hidden');
      const stats = roundStats(round);
      ctx.finishRun({
        score: ctx.score.current,
        duration: RUN_SECONDS,
        rows: [
          ['Aciertos', stats.correct],
          ['Respuestas', stats.answered],
          ['Mejor racha', stats.bestStreak],
          ['Precisión', `${stats.accuracy}%`],
        ],
        stats,
      });
    }

    // -----------------------------------------------------------------------
    // World update
    // -----------------------------------------------------------------------
    function update(dt) {
      const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
      time += step;

      // Ambient motion runs during intro, play and results.
      emblem.rotation.y += step * 0.45;
      emblem.position.y = EMBLEM_Y + Math.sin(time * 0.7) * 0.12;
      if (activeShowcase) {
        activeShowcase.group.rotation.y += step * 0.6;
      }
      if (showcaseGlow.visible) {
        const pulse = 0.9 + 0.1 * Math.sin(time * 2.4);
        showcaseGlow.scale.setScalar(3.4 * pulse);
        pedestalMat.opacity = 0.38 + 0.16 * Math.sin(time * 2.0);
      }
      ambientTimer -= step;
      if (ambientTimer <= 0) {
        ambientTimer = 0.16;
        emitDust();
      }
      particles.update(step);

      if (!running || finished || !round) return;

      const beforePhase = round.phase;
      const beforeIndex = round.index;
      const qBefore = currentQuestion(round, bank);
      const ended = tickRound(round, bank, step);

      if (!ended && round.phase === 'feedback' && beforePhase === 'question') {
        if (appliedFeedbackIndex !== round.index && round.feedback) {
          applyFeedback(round.feedback, qBefore);
        }
      }
      if (ended) {
        syncHud();
        updateBar(true);
        endRun();
        return;
      }
      if (round.phase === 'question' && (round.index !== beforeIndex || beforePhase !== 'question')) {
        renderQuestion(currentQuestion(round, bank));
      }
      syncHud();
      updateBar();
    }

    function onResize() {}

    function onQuality(level, settings) {
      const s = settings || ctx.perf?.settings || initialSettings;
      keyLight.castShadow = !!s.shadows;
      const size = s.shadowSize || 512;
      if (keyLight.shadow.mapSize.x !== size) {
        keyLight.shadow.mapSize.set(size, size);
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose();
          keyLight.shadow.map = null;
        }
      }
      particles.qualityScale = s.particles ?? 1;
    }

    const world = {
      scene,
      camera,
      bloom: true,
      bloomStrength: 0.74,
      environmentIntensity: 0.4,
      update,
      onResize,
      onQuality,
    };

    ctx.setWorld(world);
    onQuality(ctx.perf?.level ?? 0, initialSettings);

    function start() {
      finished = false;
      running = true;
      inputLocked = false;
      appliedFeedbackIndex = -1;
      lastBarPct = -1;
      lastUrgent = false;
      particles.clear();
      const rng = mulberry32((Math.random() * 0xffffffff) >>> 0);
      const plan = buildRunPlan(bank, rng, 40);
      round = createRound(plan, bank);
      layer.classList.remove('is-hidden');
      if (round.finished) {
        endRun();
        return;
      }
      renderQuestion(currentQuestion(round, bank));
      syncHud();
      updateBar(true);
    }

    function onRunEnd() {
      running = false;
      finished = true;
      inputLocked = true;
      disableAnswers();
      layer.classList.add('is-hidden');
    }

    function dispose() {
      running = false;
      finished = true;
      if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey);
      gsap.killTweensOf(emblem.scale);
      gsap.killTweensOf(cardEl);
      layer.remove();
      if (styleEl.parentNode) styleEl.remove();
      scene.clear();
      particles.dispose();
      showcasePool.clear();
      activeShowcase = null;
      for (let i = 0; i < owned.length; i++) {
        try {
          owned[i].dispose?.();
        } catch {
          /* already released */
        }
      }
      owned.length = 0;
    }

    return {
      world,
      start,
      onRunEnd,
      onKey,
      onDown() {},
      onMove() {},
      onUp() {},
      onCancel() {},
      onHover() {},
      onBack() {},
      resume() {},
      dispose,
    };
  },
};
