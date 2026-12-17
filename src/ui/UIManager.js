import { gsap } from 'gsap';
import { formatScore, formatTime } from '../core/utils.js';

/** Tiny DOM builder used by every UI surface. */
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  const list = Array.isArray(children) ? children : [children];
  for (const c of list) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
}

function demoMarkup(kind) {
  switch (kind) {
    case 'drag':
      return el('div', { class: 'demo demo-drag' }, [
        el('i', { class: 'demo-drop' }),
        el('i', { class: 'demo-drop d2' }),
        el('i', { class: 'demo-drop d3' }),
        el('div', { class: 'demo-basket' }),
      ]);
    case 'aim':
      return el('div', { class: 'demo demo-aim' }, [
        el('div', { class: 'demo-target' }, [el('i')]),
        el('div', { class: 'demo-cork' }),
        el('div', { class: 'demo-launcher' }),
      ]);
    case 'memory':
      return el('div', { class: 'demo demo-memory' }, [
        el('div', { class: 'demo-card first' }, [el('b', { text: '?' }), el('i')]),
        el('div', { class: 'demo-card second' }, [el('b', { text: '?' }), el('i')]),
      ]);
    case 'quiz':
      return el('div', { class: 'demo demo-quiz' }, [
        el('div', { class: 'demo-q' }),
        el('div', { class: 'demo-answers' }, [
          el('i', {}),
          el('i', {}),
          el('i', { class: 'ok' }),
          el('i', {}),
        ]),
      ]);
    case 'combo':
      return el('div', { class: 'demo demo-swipe' }, [
        el('div', { class: 'demo-berry' }, [el('i', { class: 'half l' }), el('i', { class: 'half r' })]),
        el('div', { class: 'demo-slash' }),
      ]);
    case 'swipe':
    default:
      return el('div', { class: 'demo demo-swipe' }, [
        el('div', { class: 'demo-berry' }, [el('i', { class: 'half l' }), el('i', { class: 'half r' })]),
        el('div', { class: 'demo-slash' }),
      ]);
  }
}

/**
 * DOM overlay layer: in-game HUD, tutorial, countdown, results, confirmations,
 * records panel, banners, toasts and flashes. Every interactive control is a
 * large touch target and calls AudioManager for button feedback.
 */
export class UIManager {
  constructor({ root, audio, input = null }) {
    this.root = root;
    this.audio = audio;
    this.input = input;
    this.onExitRequest = null;
    this._modals = new Set();
    this._hud = null;
    this._pending = null;

    this.hudRoot = el('div', { class: 'hud hidden', id: 'hud' });
    this.bannerLayer = el('div', { class: 'banner-layer' });
    this.flashLayer = el('div', { class: 'flash-layer' });
    this.modalLayer = el('div', { class: 'modal-layer' });
    this.toastLayer = el('div', { class: 'toast-layer' });
    root.append(this.hudRoot, this.bannerLayer, this.flashLayer, this.modalLayer, this.toastLayer);
  }

  // -------------------------------------------------------------------------
  // HUD
  // -------------------------------------------------------------------------
  /**
   * spec: { accent, timer: 'countdown'|'countup'|'none', lives: number,
   *         combo: boolean, extra: label string|null }
   */
  showHud(spec = {}, { best = 0, onExit = null } = {}) {
    this.onExitRequest = onExit;
    const s = {
      accent: '#D6AD62',
      timer: 'countdown',
      lives: 0,
      combo: false,
      extra: null,
      ...spec,
    };
    this.hudRoot.innerHTML = '';
    this.hudRoot.className = 'hud';
    this.hudRoot.style.setProperty('--accent', s.accent);

    const scoreValue = el('b', { class: 'hud-score-value', text: '0' });
    const bestValue = el('b', { class: 'hud-best-value', text: formatScore(best) });
    const exitBtn = el(
      'button',
      {
        class: 'hud-exit pe',
        'aria-label': 'Salir de la partida',
        onclick: () => {
          this.audio?.sfx('button');
          this.onExitRequest?.();
        },
      },
      [el('i', { class: 'hud-exit-x' })],
    );

    const top = el('div', { class: 'hud-top' }, [
      exitBtn,
      el('div', { class: 'hud-score' }, [el('span', { class: 'hud-score-label', text: 'PUNTUACIÓN' }), scoreValue]),
      el('div', { class: 'hud-best' }, [el('span', { text: 'RÉCORD' }), bestValue]),
    ]);
    this.hudRoot.append(top);

    let timerFill = null;
    if (s.timer !== 'none') {
      timerFill = el('i', { class: 'hud-timer-fill' });
      this.hudRoot.append(el('div', { class: 'hud-timer' }, [timerFill]));
    }

    const livesDots = [];
    const indicators = el('div', { class: 'hud-indicators' });
    if (s.lives > 0) {
      const wrap = el('div', { class: 'hud-lives' });
      for (let i = 0; i < s.lives; i++) {
        const dot = el('i', { class: 'life-dot' });
        livesDots.push(dot);
        wrap.append(dot);
      }
      indicators.append(wrap);
    }
    const extraEl = el('div', { class: 'hud-extra' + (s.extra ? '' : ' hidden') });
    if (s.extra) extraEl.textContent = s.extra;
    indicators.append(extraEl);
    this.hudRoot.append(indicators);

    const comboEl = el('div', { class: 'hud-combo hidden' });
    this.hudRoot.append(comboEl);

    this._hud = {
      spec: s,
      values: { score: 0, time: null, timeMax: null, lives: s.lives, combo: 0, extra: s.extra || '' },
      scoreValue,
      bestValue,
      timerFill,
      livesDots,
      extraEl,
      comboEl,
      best,
    };
  }

  setHud(values = {}) {
    const h = this._hud;
    if (!h) return;
    const v = h.values;
    if (values.score !== undefined && values.score !== v.score) {
      v.score = values.score;
      h.scoreValue.textContent = formatScore(values.score);
      gsap.fromTo(h.scoreValue, { scale: 1.22 }, { scale: 1, duration: 0.22, ease: 'power2.out' });
    }
    if (values.time !== undefined) {
      const time = Math.max(0, values.time);
      if (v.time !== null && time > v.time + 0.5) {
        // count-up timers add time instead of subtracting
        v.timeMax = Math.max(v.timeMax || 0, time);
      }
      const before = v.time;
      v.time = time;
      if (h.timerFill) {
        const max = values.timeMax ?? v.timeMax ?? 60;
        if (values.timeMax !== undefined) v.timeMax = values.timeMax;
        const pct = Math.max(0, Math.min(1, time / (max || 1)));
        h.timerFill.style.transform = `scaleX(${pct})`;
        const urgent = h.spec.timer === 'countdown' && time <= 10.5;
        h.timerFill.classList.toggle('urgent', urgent);
        if (urgent && before !== null && Math.ceil(before) !== Math.ceil(time) && time > 0) {
          this.audio?.sfx('tick', { volume: 0.8 });
        }
      }
    }
    if (values.lives !== undefined && values.lives !== v.lives) {
      v.lives = values.lives;
      h.livesDots.forEach((dot, i) => dot.classList.toggle('lost', i >= values.lives));
      if (values.lives < h.livesDots.length) {
        const dot = h.livesDots[values.lives];
        if (dot) gsap.fromTo(dot, { scale: 1.6 }, { scale: 1, duration: 0.3 });
      }
    }
    if (values.combo !== undefined) {
      const combo = values.combo || 0;
      if (combo !== v.combo) {
        v.combo = combo;
        if (combo >= 2) {
          h.comboEl.textContent = `x${combo}`;
          h.comboEl.classList.remove('hidden');
          gsap.fromTo(h.comboEl, { scale: 1.5, rotate: -6 }, { scale: 1, rotate: 0, duration: 0.3, ease: 'back.out(2)' });
        } else {
          h.comboEl.classList.add('hidden');
        }
      }
    }
    if (values.extra !== undefined && values.extra !== v.extra) {
      v.extra = values.extra;
      h.extraEl.textContent = values.extra || '';
      h.extraEl.classList.toggle('hidden', !values.extra);
    }
    if (values.best !== undefined && values.best !== h.best) {
      h.best = values.best;
      h.bestValue.textContent = formatScore(values.best);
      gsap.fromTo(h.bestValue, { scale: 1.3, color: '#F2D28E' }, { scale: 1, color: '', duration: 0.5 });
    }
  }

  hideHud() {
    this.hudRoot.className = 'hud hidden';
    this.hudRoot.innerHTML = '';
    this._hud = null;
  }

  setHudAccent(color) {
    if (this._hud && color) this.hudRoot.style.setProperty('--accent', color);
  }

  // -------------------------------------------------------------------------
  // Feedback
  // -------------------------------------------------------------------------
  banner(text, { kind = 'combo', sub = null } = {}) {
    if (!text) return;
    while (this.bannerLayer.children.length >= 5) this.bannerLayer.firstChild.remove();
    const node = el('div', { class: `banner banner-${kind}` }, [
      el('span', { class: 'banner-main', text }),
      sub ? el('span', { class: 'banner-sub', text: sub }) : null,
    ]);
    this.bannerLayer.append(node);
    const drift = (Math.random() - 0.5) * 90;
    gsap.fromTo(
      node,
      { y: 26, opacity: 0, scale: 0.7 },
      {
        y: 0,
        opacity: 1,
        scale: 1,
        duration: 0.22,
        ease: 'back.out(2.2)',
        onComplete: () => {
          gsap.to(node, {
            y: -70,
            x: drift,
            opacity: 0,
            duration: 0.55,
            delay: 0.35,
            ease: 'power1.in',
            onComplete: () => node.remove(),
          });
        },
      },
    );
  }

  flash(color = '#ff2d55', opacity = 0.36) {
    gsap.killTweensOf(this.flashLayer);
    gsap.fromTo(
      this.flashLayer,
      { backgroundColor: color, opacity },
      { opacity: 0, duration: 0.45, ease: 'power1.out' },
    );
  }

  toast(text, ms = 1600) {
    const node = el('div', { class: 'toast', text });
    this.toastLayer.append(node);
    gsap.fromTo(node, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.2 });
    setTimeout(() => {
      gsap.to(node, { y: -16, opacity: 0, duration: 0.25, onComplete: () => node.remove() });
    }, ms);
  }

  // -------------------------------------------------------------------------
  // Loading overlay
  // -------------------------------------------------------------------------
  showLoading(title = 'Vino a Rodríguez') {
    this.hideLoading();
    this._loading = el('div', { class: 'loading-overlay' }, [
      el('div', { class: 'loading-card' }, [
        el('div', { class: 'loading-title', text: title }),
        el('div', { class: 'loading-bar' }, [el('i')]),
      ]),
    ]);
    this.modalLayer.append(this._loading);
  }

  hideLoading() {
    this._loading?.remove();
    this._loading = null;
  }

  // -------------------------------------------------------------------------
  // Modal infrastructure
  // -------------------------------------------------------------------------
  _openModal(build, { closer, dismissible = false } = {}) {
    const overlay = el('div', { class: 'modal-backdrop' });
    const entry = { overlay, closed: false };
    const close = () => {
      if (entry.closed) return;
      entry.closed = true;
      this._modals.delete(entry);
      overlay.remove();
      closer?.();
    };
    entry.close = close;
    this._modals.add(entry);
    build(overlay, close);
    this.modalLayer.append(overlay);
    if (dismissible) {
      overlay.addEventListener('pointerdown', (e) => {
        if (e.target === overlay) close();
      });
    }
    return entry;
  }

  hideAllModals() {
    for (const entry of [...this._modals]) entry.close();
    this.modalLayer.innerHTML = '';
    this.modalLayer.className = 'modal-layer';
  }

  clearTransient() {
    this.bannerLayer.innerHTML = '';
    this.toastLayer.innerHTML = '';
    gsap.killTweensOf(this.flashLayer);
    this.flashLayer.style.opacity = '0';
    this.hideHud();
  }

  // -------------------------------------------------------------------------
  // Tutorial (skippable, auto-advances)
  // -------------------------------------------------------------------------
  showTutorial(tutorial = {}) {
    const {
      title = 'Cómo se juega',
      lines = [],
      demo = 'swipe',
      accent = '#D6AD62',
      button = 'JUGAR',
      autoSeconds = 6,
    } = tutorial;
    return new Promise((resolve) => {
      let timer = null;
      const entry = this._openModal(
        (overlay, close) => {
          overlay.classList.add('tutorial-backdrop');
          const card = el('div', { class: 'tut-card', style: { '--accent': accent } }, [
            el('div', { class: 'tut-kicker', text: 'CÓMO SE JUEGA' }),
            el('h2', { class: 'tut-title', text: title }),
            demoMarkup(demo),
            el(
              'ul',
              { class: 'tut-lines' },
              lines.map((line) => el('li', { text: line })),
            ),
            el('div', { class: 'tut-actions' }, [
              el('button', {
                class: 'btn btn-gold tut-play pe',
                text: button,
                onclick: (e) => {
                  e.stopPropagation();
                  close();
                },
              }),
              el('button', {
                class: 'btn btn-ghost tut-skip pe',
                text: 'SALTAR',
                onclick: (e) => {
                  e.stopPropagation();
                  close();
                },
              }),
            ]),
            el('div', { class: 'tut-progress' }, [el('i', { style: { animationDuration: `${autoSeconds}s` } })]),
          ]);
          overlay.append(card);
          timer = setTimeout(() => close(), autoSeconds * 1000);
          gsap.fromTo(card, { y: 40, opacity: 0, scale: 0.94 }, { y: 0, opacity: 1, scale: 1, duration: 0.3, ease: 'power2.out' });
        },
        {
          closer: () => {
            clearTimeout(timer);
            resolve();
          },
        },
      );
      this._pendingTutorial = entry;
    });
  }

  // -------------------------------------------------------------------------
  // Countdown 3-2-1-¡YA!
  // -------------------------------------------------------------------------
  showCountdown() {
    return new Promise((resolve) => {
      const num = el('div', { class: 'countdown-num', text: '3' });
      const overlay = el('div', { class: 'countdown' }, [num]);
      this.modalLayer.append(overlay);
      const steps = ['3', '2', '1', '¡YA!'];
      let i = 0;
      const step = () => {
        if (i >= steps.length) {
          gsap.to(overlay, {
            opacity: 0,
            duration: 0.18,
            onComplete: () => {
              overlay.remove();
              resolve();
            },
          });
          return;
        }
        const label = steps[i];
        i += 1;
        num.textContent = label;
        num.classList.toggle('go', label === '¡YA!');
        this.audio?.sfx(label === '¡YA!' ? 'go' : 'countdown');
        gsap.fromTo(num, { scale: 1.7, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.2, ease: 'power2.out' });
        gsap.to(num, { opacity: 0, duration: 0.14, delay: label === '¡YA!' ? 0.3 : 0.34 });
        setTimeout(step, label === '¡YA!' ? 460 : 470);
      };
      step();
    });
  }

  // -------------------------------------------------------------------------
  // Confirm dialog -> Promise<boolean>
  // -------------------------------------------------------------------------
  confirm({ title = '¿Seguro?', text = '', confirmLabel = 'SÍ', cancelLabel = 'CANCELAR' } = {}) {
    return new Promise((resolve) => {
      let result = false;
      const entry = this._openModal(
        (overlay) => {
          overlay.classList.add('confirm-backdrop');
          const card = el('div', { class: 'confirm-card' }, [
            el('h2', { class: 'confirm-title', text: title }),
            text ? el('p', { class: 'confirm-text', text }) : null,
            el('div', { class: 'confirm-actions' }, [
              el('button', {
                class: 'btn btn-gold pe',
                text: confirmLabel,
                onclick: () => {
                  result = true;
                  entry.close();
                },
              }),
              el('button', {
                class: 'btn btn-ghost pe',
                text: cancelLabel,
                onclick: () => entry.close(),
              }),
            ]),
          ]);
          overlay.append(card);
          gsap.fromTo(card, { scale: 0.9, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.22, ease: 'power2.out' });
        },
        { closer: () => resolve(result) },
      );
    });
  }

  // -------------------------------------------------------------------------
  // Results screen
  // -------------------------------------------------------------------------
  showResults(result, { onReplay, onMenu } = {}) {
    this.clearTransient();
    const rows = [];
    const addRow = (label, value, badge = null) => {
      rows.push(
        el('div', { class: 'result-row' }, [
          el('span', { class: 'result-row-label', text: label }),
          el('b', { class: 'result-row-value' + (badge ? ' is-badge' : ''), text: value }),
          badge ? el('em', { class: 'result-row-badge', text: badge }) : null,
        ]),
      );
    };
    addRow('RÉCORD PERSONAL', formatScore(result.best), result.isRecord ? '¡NUEVO!' : null);
    addRow('PUESTO EN EL RANKING', `#${result.position} de ${result.totalRuns}`);
    addRow('TIEMPO JUGADO', formatTime(result.duration));
    if (Array.isArray(result.statsRows)) {
      for (const [label, value] of result.statsRows) addRow(String(label), String(value));
    }
    const entry = this._openModal((overlay, close) => {
      overlay.classList.add('results-backdrop');
      const card = el('div', { class: 'results-card', style: { '--accent': result.accent || '#D6AD62' } }, [
        el('div', { class: 'results-kicker', text: result.gameTitle || 'WINE ARCADE' }),
        el('div', { class: 'results-message' + (result.isRecord ? ' is-record' : ''), text: result.message || '¡Gran partida!' }),
        el('div', { class: 'results-score' }, [
          el('span', { class: 'results-score-label', text: 'PUNTUACIÓN FINAL' }),
          el('b', { class: 'results-score-value', text: formatScore(result.score) }),
        ]),
        el('div', { class: 'results-rows' }, rows),
        el('div', { class: 'results-actions' }, [
          el('button', {
            class: 'btn btn-gold pe',
            text: 'VOLVER A JUGAR',
            onclick: () => {
              this.audio?.sfx('button');
              close();
              onReplay?.();
            },
          }),
          el('button', {
            class: 'btn btn-ghost pe',
            text: 'VOLVER AL MENÚ',
            onclick: () => {
              this.audio?.sfx('button');
              close();
              onMenu?.();
            },
          }),
        ]),
      ]);
      // Golden confetti falling behind the card content
      const confetti = el('div', { class: 'results-confetti' });
      const colors = ['#D6AD62', '#F6EBD5', '#781F3A', '#F2D28E'];
      const pieces = result.isRecord || result.score > 0 ? 28 : 0;
      for (let i = 0; i < pieces; i++) {
        const p = el('i', {
          style: {
            left: `${Math.random() * 100}%`,
            background: colors[i % colors.length],
            animationDelay: `${(Math.random() * 2.4).toFixed(2)}s`,
            animationDuration: `${(2.6 + Math.random() * 2).toFixed(2)}s`,
            transform: `rotate(${Math.random() * 360}deg)`,
          },
        });
        confetti.append(p);
      }
      overlay.append(confetti, card);
      gsap.fromTo(card, { y: 60, opacity: 0, scale: 0.93 }, { y: 0, opacity: 1, scale: 1, duration: 0.42, ease: 'power3.out' });
      gsap.fromTo(
        card.querySelector('.results-score-value'),
        { scale: 1.4 },
        { scale: 1, duration: 0.6, delay: 0.22, ease: 'back.out(2)' },
      );
    });
    return entry;
  }

  // -------------------------------------------------------------------------
  // Records panel (menu)
  // -------------------------------------------------------------------------
  showRecords({ games = [], bests = {}, totalBest = 0, stats = null, history = [] }) {
    const titles = Object.fromEntries(games.map((g) => [g.id, g.title]));
    const accents = Object.fromEntries(games.map((g) => [g.id, g.accent || '#D6AD62']));
    const entry = this._openModal(
      (overlay, close) => {
        overlay.classList.add('records-backdrop');
        const rows = games
          .slice()
          .sort((a, b) => (bests[b.id] || 0) - (bests[a.id] || 0))
          .map(
            (g, i) =>
              el('div', { class: 'record-row', style: { '--accent': g.accent || '#D6AD62' } }, [
                el('span', { class: 'record-pos', text: `${i + 1}` }),
                el('span', { class: 'record-name', text: g.title }),
                el('b', { class: 'record-score', text: formatScore(bests[g.id] || 0) }),
              ]),
          );
        const recent = history.slice(0, 8).map((h) =>
          el('div', { class: 'history-row' }, [
            el('span', { class: 'history-name', text: titles[h.gameId] || h.gameId }),
            el('span', { class: 'history-date', text: new Date(h.date).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) + ' ' + new Date(h.date).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) }),
            el('b', { class: 'history-score', text: formatScore(h.score) }),
          ]),
        );
        const card = el('div', { class: 'records-card' }, [
          el('div', { class: 'records-head' }, [
            el('div', { class: 'records-kicker', text: 'RANKING DE LA FERIA' }),
            el('h2', { class: 'records-title', text: 'RÉCORDS' }),
          ]),
          el('div', { class: 'records-total' }, [
            el('span', { text: 'PUNTUACIÓN GENERAL' }),
            el('b', { text: formatScore(totalBest) }),
            el('small', { text: stats ? `${stats.runsPlayed} partidas jugadas` : '' }),
          ]),
          el('div', { class: 'records-list' }, rows),
          recent.length ? el('div', { class: 'records-sub', text: 'ÚLTIMAS PARTIDAS' }) : null,
          recent.length ? el('div', { class: 'history-list' }, recent) : null,
          el('button', {
            class: 'btn btn-gold pe records-close',
            text: 'VOLVER',
            onclick: () => {
              this.audio?.sfx('button');
              close();
            },
          }),
        ]);
        overlay.append(card);
        gsap.fromTo(card, { y: 50, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'power2.out' });
      },
      {
        dismissible: true,
        closer: () => this._onRecordsClosed?.(),
      },
    );
    return entry;
  }
}
