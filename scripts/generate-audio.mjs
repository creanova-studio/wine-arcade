#!/usr/bin/env node
// Procedural audio generator for WINE ARCADE — "Vino a Rodríguez" sound identity.
// Pure Node ESM, zero dependencies, deterministic (seeded PRNG, no Math.random).
// Writes the 27 WAV files referenced by src/core/AudioManager.js into
// public/assets/audio/ as RIFF WAVE PCM 16-bit mono.
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SR_MUSIC = 32000;
const SR_SFX = 44100;
const TWO_PI = Math.PI * 2;
const OUTPUT_DIR = fileURLToPath(new URL('../public/assets/audio/', import.meta.url));

// ---------------------------------------------------------------------------
// Deterministic PRNG
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---------------------------------------------------------------------------
// Buffer helpers
// ---------------------------------------------------------------------------
function mixInto(dst, start, src, gain = 1, wrap = true) {
  const N = dst.length;
  let i = start;
  if (wrap) i = ((i % N) + N) % N;
  for (let k = 0; k < src.length; k++) {
    if (!wrap && (i >= N || i < 0)) break;
    dst[i] += src[k] * gain;
    i++;
    if (i >= N) {
      if (!wrap) break;
      i = 0;
    }
  }
}

function fadeEdges(buf, sr, inSec = 0.002, outSec = 0.006) {
  const n = buf.length;
  const a = Math.max(1, Math.min(n, Math.floor(inSec * sr)));
  const r = Math.max(1, Math.min(n, Math.floor(outSec * sr)));
  for (let i = 0; i < a; i++) buf[i] *= i / a;
  for (let i = 0; i < r; i++) buf[n - 1 - i] *= i / r;
  if (n > 0) buf[n - 1] = 0;
  return buf;
}

function lowpassCircular(buf, sr, cutoff) {
  const N = buf.length;
  const a = Math.exp(-TWO_PI * cutoff / sr);
  const b = 1 - a;
  let y = buf[N - 1];
  for (let i = 0; i < N; i++) y = b * buf[i] + a * y; // warm-up pass
  for (let i = 0; i < N; i++) {
    y = b * buf[i] + a * y;
    buf[i] = y;
  }
  return buf;
}

function applyEcho(buf, sr, taps) {
  const N = buf.length;
  const src = buf.slice();
  for (const { delay, gain } of taps) {
    const d = Math.max(1, Math.round(delay * sr)) % N;
    for (let i = 0; i < N; i++) {
      let j = i - d;
      if (j < 0) j += N;
      buf[i] += src[j] * gain;
    }
  }
  return buf;
}

// ---------------------------------------------------------------------------
// Building blocks / instruments
// ---------------------------------------------------------------------------
function bandNoise(sr, dur, { f0, f1 = f0, q = 1.2, seed = 1, curve = 1 } = {}) {
  const n = Math.max(1, Math.floor(dur * sr));
  const out = new Float64Array(n);
  const rng = mulberry32(seed);
  let s1 = 0;
  let s2 = 0;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let a1 = 0;
  let a2 = 0;
  for (let i = 0; i < n; i++) {
    if (i % 16 === 0) {
      const u = n > 1 ? i / (n - 1) : 0;
      const f = f0 * Math.pow(f1 / f0, Math.pow(u, curve));
      const w0 = TWO_PI * Math.min(f, sr * 0.45) / sr;
      const alpha = Math.sin(w0) / (2 * q);
      const a0 = 1 + alpha;
      b0 = alpha / a0;
      b1 = 0;
      b2 = -alpha / a0;
      a1 = (-2 * Math.cos(w0)) / a0;
      a2 = (1 - alpha) / a0;
    }
    const x = rng() * 2 - 1;
    const y = b0 * x + s1;
    const next1 = b1 * x - a1 * y + s2;
    const next2 = b2 * x - a2 * y;
    s1 = next1;
    s2 = next2;
    out[i] = y;
  }
  return out;
}

/** Karplus-Strong plucked string (guitar-like). */
function pluck(sr, freq, dur, { damping = 0.9965, brightness = 0.45, seed = 1, gain = 1 } = {}) {
  const n = Math.max(1, Math.floor(dur * sr));
  const out = new Float64Array(n);
  const rng = mulberry32((seed * 2654435761) >>> 0);
  const len = Math.max(2, Math.round(sr / freq));
  const line = new Float64Array(len);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const w = rng() * 2 - 1;
    lp += brightness * (w - lp);
    line[i] = lp;
  }
  let idx = 0;
  const attack = Math.max(1, Math.floor(0.003 * sr));
  const release = Math.max(1, Math.floor(0.02 * sr));
  for (let i = 0; i < n; i++) {
    const cur = line[idx];
    const next = line[(idx + 1) % len];
    line[idx] = damping * 0.5 * (cur + next);
    idx++;
    if (idx === len) idx = 0;
    let env = 1;
    if (i < attack) env = i / attack;
    if (i >= n - release) env = Math.max(0, (n - i) / release);
    out[i] = cur * env * gain;
  }
  return out;
}

/** Warm bass: sine fundamental with soft harmonics. */
function bassNote(sr, freq, dur, { attack = 0.01, decay = 4, gain = 1 } = {}) {
  const n = Math.max(1, Math.floor(dur * sr));
  const out = new Float64Array(n);
  const step = TWO_PI * freq / sr;
  const rel = Math.max(1, Math.floor(0.02 * sr));
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    phase += step;
    let env = Math.min(1, t / attack) * Math.exp(-t * decay);
    if (i >= n - rel) env *= (n - i) / rel;
    const s =
      Math.sin(phase) +
      0.32 * Math.sin(2 * phase) * Math.exp(-t * 5) +
      0.1 * Math.sin(3 * phase) * Math.exp(-t * 8);
    out[i] = s * env * gain;
  }
  return out;
}

/** Soft accordion / bandoneón-like pad: detuned saw-ish voices through low-pass with vibrato. */
function padChord(sr, midis, dur, { attack = 0.45, release = 0.7, gain = 0.1, cutoff = 1500, seed = 1 } = {}) {
  const n = Math.max(1, Math.floor(dur * sr));
  const out = new Float64Array(n);
  const voices = Math.max(1, midis.length * 2);
  const voiceScale = gain / voices;
  midis.forEach((m, vi) => {
    const f0 = midiToHz(m);
    for (let d = 0; d < 2; d++) {
      const f = f0 * (1 + (d === 0 ? -0.0026 : 0.0026));
      const ph = ((seed + vi * 7 + d * 13) % 17) * 0.37;
      const maxH = Math.min(8, Math.max(1, Math.floor(Math.min(cutoff * 2.6, sr * 0.45) / f)));
      const amps = new Float64Array(maxH + 1);
      for (let h = 1; h <= maxH; h++) {
        const roll = 1 / (1 + Math.pow((h * f) / cutoff, 2));
        amps[h] = (1 / Math.pow(h, 1.55)) * roll;
      }
      const modIdx = (0.004 * f) / 4.6;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const phase = TWO_PI * f * t + modIdx * Math.sin(TWO_PI * 4.6 * t + ph);
        const s1 = Math.sin(phase);
        const c1 = Math.cos(phase);
        let shPrev2 = 0;
        let shPrev1 = s1;
        let sum = 0;
        for (let h = 1; h <= maxH; h++) {
          let sh;
          if (h === 1) sh = s1;
          else {
            sh = 2 * c1 * shPrev1 - shPrev2;
            shPrev2 = shPrev1;
            shPrev1 = sh;
          }
          sum += sh * amps[h];
        }
        let env = Math.min(1, t / attack);
        const rem = dur - t;
        if (rem < release) env *= Math.max(0, rem / release);
        out[i] += sum * env * voiceScale * 1.6;
      }
    }
  });
  return out;
}

/** Bell / chime with inharmonic partials. */
function chime(sr, freq, dur, { gain = 1, decay = 3.2 } = {}) {
  const n = Math.max(1, Math.floor(dur * sr));
  const out = new Float64Array(n);
  const ratios = [1, 2.76, 5.4];
  const amps = [1, 0.42, 0.22];
  const decs = [1, 1.5, 2.2];
  const rel = Math.max(1, Math.floor(0.02 * sr));
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let s = 0;
    for (let p = 0; p < ratios.length; p++) {
      const f = freq * ratios[p];
      if (f > sr * 0.45) continue;
      s += amps[p] * Math.exp(-t * decay * decs[p]) * Math.sin(TWO_PI * f * t);
    }
    let env = Math.min(1, t / 0.002);
    if (i >= n - rel) env *= (n - i) / rel;
    out[i] = s * env * gain * 0.6;
  }
  return out;
}

/** Marimba-like woody mallet tone. */
function marimba(sr, freq, dur, { gain = 1, decay = 13 } = {}) {
  const n = Math.max(1, Math.floor(dur * sr));
  const out = new Float64Array(n);
  const rel = Math.max(1, Math.floor(0.012 * sr));
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const s =
      Math.sin(TWO_PI * freq * t) * Math.exp(-t * decay) +
      0.25 * Math.sin(TWO_PI * freq * 3.95 * t) * Math.exp(-t * decay * 2.2);
    let env = Math.min(1, t / 0.0015);
    if (i >= n - rel) env *= (n - i) / rel;
    out[i] = s * env * gain * 0.8;
  }
  return out;
}

/** Bombo / low percussion thump. */
function bombo(sr, { f0 = 110, f1 = 45, dur = 0.34, decay = 10, gain = 0.3, click = 0.3, seed = 3 } = {}) {
  const n = Math.max(1, Math.floor(dur * sr));
  const out = new Float64Array(n);
  const rng = mulberry32((seed * 977 + 13) >>> 0);
  const lpA = 1 - Math.exp(-TWO_PI * 220 / sr);
  const rel = Math.max(1, Math.floor(0.012 * sr));
  let phase = 0;
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = f1 + (f0 - f1) * Math.exp(-t * decay * 1.8);
    phase += TWO_PI * f / sr;
    const noise = rng() * 2 - 1;
    lp += lpA * (noise - lp);
    let env = Math.min(1, t / 0.0025) * Math.exp(-t * decay);
    if (i >= n - rel) env *= (n - i) / rel;
    const s = Math.sin(phase) + 0.22 * Math.sin(2 * phase) * Math.exp(-t * decay * 2);
    out[i] = (s + click * lp * Math.exp(-t * 40)) * env * gain;
  }
  return out;
}

/** Palmas / clap: three short band-limited noise bursts and a short tail. */
function clap(sr, { dur = 0.16, seed = 1, gain = 0.18 } = {}) {
  const raw = bandNoise(sr, dur, { f0: 1400, f1: 1000, q: 1.1, seed });
  const n = raw.length;
  const out = new Float64Array(n);
  const bursts = [0, 0.011, 0.023];
  const rel = Math.max(1, Math.floor(0.01 * sr));
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let env = 0;
    for (const b of bursts) {
      if (t >= b) env = Math.max(env, Math.exp(-(t - b) * 90));
    }
    if (t > 0.02) env = Math.max(env, Math.exp(-(t - 0.02) * 26) * 0.55);
    let fade = 1;
    if (i >= n - rel) fade = (n - i) / rel;
    out[i] = raw[i] * env * fade * gain * 4;
  }
  return out;
}

/** Ticking hat. */
function hat(sr, { dur = 0.06, seed = 1, gain = 0.08, f = 6500, decay = 60 } = {}) {
  const raw = bandNoise(sr, dur, { f0: f, f1: f, q: 0.9, seed });
  const n = raw.length;
  const out = new Float64Array(n);
  const rel = Math.max(1, Math.floor(0.006 * sr));
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let env = Math.min(1, t / 0.001) * Math.exp(-t * decay);
    if (i >= n - rel) env *= (n - i) / rel;
    out[i] = raw[i] * env * gain * 4;
  }
  return out;
}

/** Soft melodic lead (flute / accordion-ish). */
function flute(sr, freq, dur, { gain = 1, attack = 0.015, release = 0.06, vibrato = 0.003, brightness = 1 } = {}) {
  const n = Math.max(1, Math.floor(dur * sr));
  const out = new Float64Array(n);
  const rel = Math.max(1, Math.floor(release * sr));
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = freq * (1 + vibrato * Math.sin(TWO_PI * 5.2 * t));
    phase += TWO_PI * f / sr;
    const s =
      Math.sin(phase) +
      0.28 * brightness * Math.sin(2 * phase + 0.4) +
      0.12 * brightness * Math.sin(3 * phase);
    let env = Math.min(1, t / attack) * (0.82 + 0.18 * Math.exp(-t * 3));
    if (i >= n - rel) env *= (n - i) / rel;
    out[i] = s * env * gain * 0.7;
  }
  return out;
}

/** Generic tone / blip / buzz for SFX. */
function tone(sr, freq, dur, opts = {}) {
  const {
    attack = 0.004,
    release = 0.025,
    decay = 0,
    harmonics = [1],
    gain = 1,
    vibrato = 0,
    glideTo = null,
  } = opts;
  const n = Math.max(1, Math.floor(dur * sr));
  const out = new Float64Array(n);
  const rel = Math.max(1, Math.floor(release * sr));
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const u = n > 1 ? i / (n - 1) : 0;
    let f = freq;
    if (glideTo) f = freq * Math.pow(glideTo / freq, u);
    if (vibrato) f *= 1 + vibrato * Math.sin(TWO_PI * 5.5 * t);
    phase += TWO_PI * f / sr;
    let s = 0;
    for (let h = 0; h < harmonics.length; h++) s += harmonics[h] * Math.sin((h + 1) * phase);
    let env = 1;
    if (t < attack) env = t / attack;
    if (decay > 0) env *= Math.exp(-t * decay);
    if (i >= n - rel) env *= (n - i) / rel;
    out[i] = s * env * gain;
  }
  return out;
}

/** Band-limited swoosh used by slices / flips / air. */
function swoosh(sr, dur, { f0, f1, q = 1.3, attack = 0.01, decay = 7, seed = 1, gain = 1, curve = 0.8 }) {
  const raw = bandNoise(sr, dur, { f0, f1, q, seed, curve });
  const n = raw.length;
  const out = new Float64Array(n);
  const rel = Math.max(1, Math.floor(Math.min(0.03, dur * 0.3) * sr));
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let env = Math.min(1, t / attack) * Math.exp(-t * decay);
    if (i >= n - rel) env *= (n - i) / rel;
    out[i] = raw[i] * env * gain * 3;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Track / SFX finalisation
// ---------------------------------------------------------------------------
function normalize(samples, targetPeak) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (!Number.isFinite(samples[i])) throw new Error('non-finite sample');
    if (a > peak) peak = a;
  }
  if (peak < 1e-9) throw new Error('silent buffer');
  const g = targetPeak / peak;
  for (let i = 0; i < samples.length; i++) samples[i] *= g;
  return g;
}

function removeMean(samples) {
  let mean = 0;
  for (let i = 0; i < samples.length; i++) mean += samples[i];
  mean /= samples.length;
  for (let i = 0; i < samples.length; i++) samples[i] -= mean;
}

function analyze(samples) {
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (!Number.isFinite(s)) return { peak: NaN, rms: NaN, bad: true };
    const a = Math.abs(s);
    if (a > peak) peak = a;
    sumSq += s * s;
  }
  return { peak, rms: Math.sqrt(sumSq / Math.max(1, samples.length)), bad: false };
}

function finalizeMusic(name, buf, sr) {
  const N = buf.length;
  removeMean(buf);
  lowpassCircular(buf, sr, 9000);
  removeMean(buf);
  normalize(buf, 0.84);
  const stats = analyze(buf);
  const boundary = Math.abs(buf[N - 1] - buf[0]);
  if (stats.bad) throw new Error(`${name}: NaN samples`);
  if (stats.peak > 0.851) throw new Error(`${name}: peak ${stats.peak.toFixed(3)} > 0.85`);
  if (stats.rms < 0.035) throw new Error(`${name}: RMS ${stats.rms.toFixed(4)} < 0.035`);
  if (boundary >= 0.075) throw new Error(`${name}: loop boundary ${boundary.toFixed(4)} >= 0.08`);
  return buf;
}

function finalizeSfx(name, buf, sr) {
  removeMean(buf);
  fadeEdges(buf, sr, 0.0015, 0.004);
  normalize(buf, 0.82);
  const stats = analyze(buf);
  if (stats.bad) throw new Error(`${name}: NaN samples`);
  if (stats.peak > 0.851) throw new Error(`${name}: peak ${stats.peak.toFixed(3)} > 0.85`);
  if (stats.rms < 0.02) throw new Error(`${name}: RMS ${stats.rms.toFixed(4)} < 0.02`);
  return buf;
}

// ---------------------------------------------------------------------------
// WAV encoding
// ---------------------------------------------------------------------------
function encodeWav(samples, sampleRate) {
  const n = samples.length;
  const out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0, 'ascii');
  out.writeUInt32LE(36 + n * 2, 4);
  out.write('WAVE', 8, 'ascii');
  out.write('fmt ', 12, 'ascii');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20); // PCM
  out.writeUInt16LE(1, 22); // mono
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'ascii');
  out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    let v = Math.round(samples[i] * 32767);
    if (v > 32767) v = 32767;
    if (v < -32768) v = -32768;
    out.writeInt16LE(v, 44 + i * 2);
  }
  return out;
}

// ===========================================================================
// MUSIC — seamless loops, exact bar counts, circular echo
// ===========================================================================
const ECHO_TAPS = [
  { delay: 0.137, gain: 0.16 },
  { delay: 0.223, gain: 0.12 },
  { delay: 0.359, gain: 0.09 },
  { delay: 0.571, gain: 0.065 },
  { delay: 0.883, gain: 0.045 },
  { delay: 1.297, gain: 0.03 },
];

function makeLoop(bpm, beatsPerBar, bars, sr) {
  const beatSec = 60 / bpm;
  const N = Math.round(bars * beatsPerBar * beatSec * sr);
  return {
    sr,
    bpm,
    beatsPerBar,
    bars,
    beatSec,
    buf: new Float64Array(N),
    at(bar, beat) {
      return Math.round((bar * beatsPerBar + beat) * beatSec * sr);
    },
  };
}

// 1) music-menu — "Noche de feria" (~22.9s, 84 BPM, 4/4, Am–F–C–G)
function composeMenu() {
  const sr = SR_MUSIC;
  const L = makeLoop(84, 4, 8, sr);
  const buf = L.buf;
  const chords = [
    { notes: [57, 60, 64], root: 45 }, // Am
    { notes: [53, 57, 60], root: 41 }, // F
    { notes: [55, 60, 64], root: 48 }, // C
    { notes: [55, 59, 62], root: 43 }, // G
  ];
  const arpPattern = [0, 1, 2, 1, 0, 2, 1, 2];
  const arpVel = [1, 0.75, 0.85, 0.7, 0.95, 0.72, 0.8, 0.72];
  for (let bar = 0; bar < 8; bar++) {
    const ch = chords[bar % 4];
    // Pad
    mixInto(buf, L.at(bar, 0), padChord(sr, ch.notes, L.beatSec * 4 + 0.25, {
      attack: 0.4, release: 0.65, gain: 0.1, cutoff: 1150, seed: 11 + bar,
    }));
    // Bass
    mixInto(buf, L.at(bar, 0), bassNote(sr, midiToHz(ch.root), L.beatSec * 1.7, { gain: 0.42, decay: 2.6 }));
    mixInto(buf, L.at(bar, 2), bassNote(sr, midiToHz(ch.root), L.beatSec * 1.7, { gain: 0.36, decay: 2.6 }));
    // Guitar-like arpeggio (eighths)
    for (let e = 0; e < 8; e++) {
      const m = ch.notes[arpPattern[e]] + (e === 4 ? 12 : 0);
      const dur = Math.min(1.4, L.beatSec * 1.5);
      mixInto(buf, L.at(bar, e * 0.5), pluck(sr, midiToHz(m), dur, {
        damping: 0.9968, brightness: 0.42, seed: 100 + bar * 19 + e * 5, gain: 0.24 * arpVel[e],
      }));
    }
    // Bombo / claps enter halfway (bars 4-7)
    if (bar >= 4) {
      mixInto(buf, L.at(bar, 0), bombo(sr, { gain: 0.26, decay: 9.5, seed: 20 + bar }));
      mixInto(buf, L.at(bar, 2), bombo(sr, { gain: 0.22, decay: 10, seed: 30 + bar }));
      mixInto(buf, L.at(bar, 1), clap(sr, { seed: 40 + bar, gain: 0.13, dur: 0.15 }));
      mixInto(buf, L.at(bar, 3), clap(sr, { seed: 50 + bar, gain: 0.15, dur: 0.15 }));
    }
    // Gentle chimes on alternate bars
    if (bar % 2 === 1) {
      const cm = ch.notes[2] + 12;
      mixInto(buf, L.at(bar, 3), chime(sr, midiToHz(cm), 1.5, { decay: 3, gain: 0.13 }));
      mixInto(buf, L.at(bar, 2.5), chime(sr, midiToHz(ch.notes[1] + 12), 1.3, { decay: 3.4, gain: 0.08 }));
    }
  }
  applyEcho(buf, sr, ECHO_TAPS);
  return finalizeMusic('music-menu.wav', buf, sr);
}

// 2) music-grape-ninja — energetic vendimia (~15.2s, 126 BPM, 4/4)
function composeGrapeNinja() {
  const sr = SR_MUSIC;
  const L = makeLoop(126, 4, 8, sr);
  const buf = L.buf;
  const chords = [
    { notes: [57, 60, 64], root: 45 }, // Am
    { notes: [55, 59, 62], root: 43 }, // G
    { notes: [53, 57, 60], root: 41 }, // F
    { notes: [55, 59, 62], root: 43 }, // G
  ];
  const ostinato = [0, 12, 7, 12, 0, 12, 7, 12, 0, 12, 7, 12, 0, 12, 10, 12];
  const vel16 = [1, 0.55, 0.72, 0.58, 0.9, 0.55, 0.72, 0.58, 1, 0.55, 0.72, 0.58, 0.9, 0.55, 0.8, 0.62];
  const melody = [
    [[0, 69, 0.5], [0.5, 72, 0.5], [1, 74, 0.5], [1.5, 76, 0.5], [2, 79, 0.75], [3, 76, 0.5], [3.5, 74, 0.5]],
    [[0, 74, 0.5], [0.5, 72, 0.5], [1, 69, 0.75], [2, 72, 0.5], [2.5, 74, 0.5], [3, 72, 0.5], [3.5, 69, 0.5]],
    [[0, 72, 0.5], [0.5, 74, 0.5], [1, 76, 0.5], [1.5, 74, 0.5], [2, 72, 0.75], [3, 69, 0.5], [3.5, 72, 0.5]],
    [[0, 74, 0.5], [0.5, 69, 0.5], [1, 72, 0.5], [1.5, 74, 0.5], [2, 69, 1]],
  ];
  for (let bar = 0; bar < 8; bar++) {
    const ch = chords[bar % 4];
    // Driving 16th plucked ostinato
    for (let s = 0; s < 16; s++) {
      const m = ch.root + ostinato[s];
      mixInto(buf, L.at(bar, s * 0.25), pluck(sr, midiToHz(m), 0.22, {
        damping: 0.994, brightness: 0.62, seed: 500 + bar * 31 + s * 7, gain: 0.19 * vel16[s],
      }));
    }
    // Bass
    for (const b of [0, 2]) {
      mixInto(buf, L.at(bar, b), bassNote(sr, midiToHz(ch.root), L.beatSec * 0.9, { gain: 0.4, decay: 6 }));
    }
    mixInto(buf, L.at(bar, 3.5), bassNote(sr, midiToHz(ch.root + 7), L.beatSec * 0.45, { gain: 0.3, decay: 8 }));
    // Festive percussion
    for (const b of [0, 1.5, 2, 3.5]) {
      mixInto(buf, L.at(bar, b), bombo(sr, { gain: b === 0 || b === 2 ? 0.3 : 0.2, decay: 12, seed: 600 + bar * 5 + b * 3 }));
    }
    for (const b of [1, 3]) {
      mixInto(buf, L.at(bar, b), clap(sr, { seed: 700 + bar * 3 + b, gain: 0.16, dur: 0.14 }));
    }
    for (let h = 0; h < 8; h++) {
      mixInto(buf, L.at(bar, h * 0.5), hat(sr, { seed: 800 + bar * 11 + h, gain: 0.07, dur: 0.05, decay: 75 }));
    }
    // Pentatonic lead
    for (const [beat, m, len] of melody[bar % 4]) {
      const dur = Math.max(0.12, len * L.beatSec + 0.06);
      mixInto(buf, L.at(bar, beat), flute(sr, midiToHz(m), dur, {
        gain: 0.26, attack: 0.01, release: 0.05, brightness: 1.1, vibrato: 0.0025,
      }));
    }
  }
  applyEcho(buf, sr, ECHO_TAPS.map((t) => ({ ...t, gain: t.gain * 0.7 })));
  return finalizeMusic('music-grape-ninja.wav', buf, sr);
}

// 3) music-harvest — playful cosecha (~17.1s, 112 BPM, 4/4)
function composeHarvest() {
  const sr = SR_MUSIC;
  const L = makeLoop(112, 4, 8, sr);
  const buf = L.buf;
  const chords = [
    { notes: [60, 64, 67], root: 48 }, // C
    { notes: [57, 60, 64], root: 45 }, // Am
    { notes: [57, 60, 65], root: 41 }, // F
    { notes: [55, 59, 62], root: 43 }, // G
  ];
  const melody = [
    [[0, 76, 0.5], [0.5, 79, 0.5], [1, 76, 0.5], [1.5, 72, 0.5], [2, 74, 0.5], [2.5, 76, 0.5], [3, 79, 0.75]],
    [[0, 81, 0.5], [0.5, 79, 0.5], [1, 76, 0.5], [1.5, 72, 0.5], [2, 74, 0.75], [3, 72, 0.75]],
    [[0, 77, 0.5], [0.5, 76, 0.5], [1, 72, 0.5], [1.5, 76, 0.5], [2, 79, 0.5], [2.5, 77, 0.5], [3, 76, 0.75]],
    [[0, 74, 0.5], [0.5, 76, 0.5], [1, 79, 0.5], [1.5, 76, 0.5], [2, 74, 1]],
  ];
  const arp = [0, 1, 2, 1, 0, 1, 2, 1];
  for (let bar = 0; bar < 8; bar++) {
    const ch = chords[bar % 4];
    mixInto(buf, L.at(bar, 0), padChord(sr, ch.notes.map((m) => m - 12), L.beatSec * 4 + 0.2, {
      attack: 0.35, release: 0.5, gain: 0.07, cutoff: 1000, seed: 21 + bar,
    }));
    // Warm bass
    for (const b of [0, 2]) {
      mixInto(buf, L.at(bar, b), bassNote(sr, midiToHz(ch.root), L.beatSec * 1.4, { gain: 0.4, decay: 3.2 }));
    }
    // Bouncy marimba arpeggio
    for (let e = 0; e < 8; e++) {
      const m = ch.notes[arp[e]] + (e % 4 === 2 ? 12 : 0);
      mixInto(buf, L.at(bar, e * 0.5), marimba(sr, midiToHz(m), 0.36, {
        gain: 0.15 * (e % 2 === 0 ? 1 : 0.82), decay: 15,
      }));
    }
    // Bouncy marimba melody
    for (const [beat, m, len] of melody[bar % 4]) {
      const dur = Math.max(0.16, len * L.beatSec + 0.08);
      mixInto(buf, L.at(bar, beat), marimba(sr, midiToHz(m), Math.min(dur, 0.55), { gain: 0.27, decay: 11 }));
    }
    // Claps and soft bombo
    for (const b of [0, 2]) {
      mixInto(buf, L.at(bar, b), bombo(sr, { gain: 0.24, decay: 11, f0: 105, f1: 48, seed: 300 + bar * 3 + b }));
    }
    for (const b of [1, 3]) {
      mixInto(buf, L.at(bar, b), clap(sr, { seed: 400 + bar * 3 + b, gain: 0.15, dur: 0.14 }));
    }
    for (let h = 0; h < 8; h++) {
      if (h % 2 === 1) mixInto(buf, L.at(bar, h * 0.5), hat(sr, { seed: 450 + bar * 5 + h, gain: 0.045, dur: 0.045, decay: 85 }));
    }
  }
  applyEcho(buf, sr, ECHO_TAPS.map((t) => ({ ...t, gain: t.gain * 0.65 })));
  return finalizeMusic('music-harvest.wav', buf, sr);
}

// 4) music-target — suspense / puntería (~16.3s, 118 BPM, 4/4, Dm–Bb–Gm–A)
function composeTarget() {
  const sr = SR_MUSIC;
  const L = makeLoop(118, 4, 8, sr);
  const buf = L.buf;
  const chords = [
    { notes: [50, 53, 57], root: 38 }, // Dm
    { notes: [46, 50, 53], root: 46 }, // Bb
    { notes: [55, 58, 62], root: 43 }, // Gm
    { notes: [57, 61, 64], root: 45 }, // A
  ];
  const melody = [
    [[0, 69, 1], [1.5, 65, 0.5], [2, 62, 1], [3, 65, 0.75]],
    [[0, 70, 1], [1.5, 65, 0.5], [2, 62, 1], [3, 65, 0.5], [3.5, 70, 0.5]],
    [[0, 67, 1], [1.5, 70, 0.5], [2, 74, 1], [3, 70, 0.75]],
    [[0, 73, 1], [1, 69, 0.5], [1.5, 73, 0.5], [2, 76, 1.5]],
  ];
  for (let bar = 0; bar < 8; bar++) {
    const ch = chords[bar % 4];
    // Subtle low pad
    mixInto(buf, L.at(bar, 0), padChord(sr, ch.notes, L.beatSec * 4 + 0.2, {
      attack: 0.5, release: 0.6, gain: 0.055, cutoff: 750, seed: 31 + bar,
    }));
    // Staccato eighth-note bass
    const bassOff = [0, 0, 12, 0, 0, 0, 7, 0];
    for (let e = 0; e < 8; e++) {
      mixInto(buf, L.at(bar, e * 0.5), bassNote(sr, midiToHz(ch.root + bassOff[e]), 0.13, {
        gain: e % 2 === 0 ? 0.4 : 0.3, decay: 14, attack: 0.004,
      }));
    }
    // Ticking hats (8ths + 16th ghosts)
    for (let s = 0; s < 16; s++) {
      const vel = s % 4 === 2 ? 1 : s % 2 === 0 ? 0.55 : 0.3;
      mixInto(buf, L.at(bar, s * 0.25), hat(sr, {
        seed: 900 + bar * 17 + s, gain: 0.085 * vel, dur: 0.035, decay: 110, f: 7200,
      }));
    }
    // Mysterious pluck lead
    for (const [beat, m, len] of melody[bar % 4]) {
      const dur = Math.max(0.2, len * L.beatSec + 0.1);
      mixInto(buf, L.at(bar, beat), pluck(sr, midiToHz(m), dur, {
        damping: 0.9972, brightness: 0.38, seed: 1000 + bar * 23 + beat * 7, gain: 0.3,
      }));
      mixInto(buf, L.at(bar, beat), chime(sr, midiToHz(m + 12), dur * 0.8, { gain: 0.055, decay: 4.5 }));
    }
    // Festive accent hit every bar
    mixInto(buf, L.at(bar, 0), bombo(sr, { gain: 0.27, decay: 11, seed: 1100 + bar }));
    mixInto(buf, L.at(bar, 0), clap(sr, { seed: 1200 + bar, gain: 0.15, dur: 0.15 }));
    mixInto(buf, L.at(bar, 0), chime(sr, midiToHz(ch.notes[2] + 12), 0.7, { gain: 0.1, decay: 2.5 }));
    if (bar % 2 === 1) {
      mixInto(buf, L.at(bar, 2.5), clap(sr, { seed: 1300 + bar, gain: 0.09, dur: 0.12 }));
    }
  }
  applyEcho(buf, sr, ECHO_TAPS.map((t) => ({ ...t, gain: t.gain * 0.9 })));
  return finalizeMusic('music-target.wav', buf, sr);
}

// 5) music-sommelier — refined waltz (~18.75s, 96 BPM, 3/4, 10 bars)
function composeSommelier() {
  const sr = SR_MUSIC;
  const L = makeLoop(96, 3, 10, sr);
  const buf = L.buf;
  const chords = [
    { notes: [60, 64, 67], root: 48 }, // C
    { notes: [57, 60, 64], root: 45 }, // Am
    { notes: [53, 57, 60], root: 41 }, // F
    { notes: [55, 59, 62], root: 43 }, // G
    { notes: [60, 64, 67], root: 48 }, // C
    { notes: [57, 60, 64], root: 45 }, // Am
    { notes: [50, 53, 57], root: 50 }, // Dm
    { notes: [55, 59, 62], root: 43 }, // G
    { notes: [60, 64, 67], root: 48 }, // C
    { notes: [55, 59, 62], root: 43 }, // G
  ];
  const melody = [
    [[0, 76, 2], [2, 79, 1]],
    [[0, 81, 2], [2, 79, 1]],
    [[0, 77, 2], [2, 72, 1]],
    [[0, 74, 2], [2, 79, 1]],
    [[0, 84, 2], [2, 79, 1]],
    [[0, 81, 1.5], [1.5, 76, 1.5]],
    [[0, 77, 2], [2, 74, 1]],
    [[0, 79, 1], [1, 74, 2]],
    [[0, 76, 3]],
    [[0, 74, 3]],
  ];
  for (let bar = 0; bar < 10; bar++) {
    const ch = chords[bar];
    // String-like pad
    mixInto(buf, L.at(bar, 0), padChord(sr, ch.notes, L.beatSec * 3 + 0.22, {
      attack: 0.34, release: 0.55, gain: 0.11, cutoff: 1500, seed: 41 + bar,
    }));
    // Gentle plucked arpeggio: beat 1 bass, beats 2-3 chord tones
    mixInto(buf, L.at(bar, 0), pluck(sr, midiToHz(ch.root), 1.3, {
      damping: 0.997, brightness: 0.35, seed: 2000 + bar, gain: 0.22,
    }));
    const beatNotes = [
      [1, ch.notes[0]],
      [1.5, ch.notes[1]],
      [2, ch.notes[2]],
      [2.5, ch.notes[1]],
    ];
    for (const [beat, m] of beatNotes) {
      mixInto(buf, L.at(bar, beat), pluck(sr, midiToHz(m + 12), 1.0, {
        damping: 0.9972, brightness: 0.4, seed: 2100 + bar * 13 + beat * 5, gain: 0.17,
      }));
    }
    // Soft chimes melody
    for (const [beat, m, len] of melody[bar]) {
      const dur = Math.max(0.5, len * L.beatSec + 0.25);
      mixInto(buf, L.at(bar, beat), chime(sr, midiToHz(m), dur, { gain: 0.15, decay: 2.4 }));
      mixInto(buf, L.at(bar, beat), flute(sr, midiToHz(m), Math.min(dur, 0.9), {
        gain: 0.075, attack: 0.05, release: 0.2, brightness: 0.5, vibrato: 0.004,
      }));
    }
    if (bar >= 5) {
      mixInto(buf, L.at(bar, 0), hat(sr, { seed: 2300 + bar, gain: 0.025, dur: 0.04, decay: 95, f: 6000 }));
    }
  }
  applyEcho(buf, sr, ECHO_TAPS.map((t) => ({ ...t, gain: t.gain * 1.15 })));
  return finalizeMusic('music-sommelier.wav', buf, sr);
}

// 6) music-quiz — upbeat trivia groove (~16s exact, 120 BPM, 4/4)
function composeQuiz() {
  const sr = SR_MUSIC;
  const L = makeLoop(120, 4, 8, sr);
  const buf = L.buf;
  const chords = [
    { notes: [60, 64, 67], root: 48 }, // C
    { notes: [57, 60, 64], root: 45 }, // Am
    { notes: [57, 60, 65], root: 41 }, // F
    { notes: [55, 59, 62], root: 43 }, // G
  ];
  const melody = [
    [[0, 76, 0.5], [0.5, 79, 0.5], [1, 84, 0.5], [1.5, 79, 0.5], [2, 76, 0.5], [2.5, 79, 0.5], [3, 84, 0.75]],
    [[0, 81, 0.5], [0.5, 79, 0.5], [1, 76, 0.5], [1.5, 74, 0.5], [2, 76, 1], [3, 79, 0.5], [3.5, 81, 0.5]],
    [[0, 81, 0.5], [0.5, 79, 0.5], [1, 77, 0.5], [1.5, 81, 0.5], [2, 79, 0.5], [2.5, 77, 0.5], [3, 76, 0.75]],
    [[0, 79, 0.5], [0.5, 76, 0.5], [1, 74, 0.5], [1.5, 76, 0.5], [2, 79, 1]],
  ];
  const stabPattern = [0, 1.5, 2.5, 3.5];
  for (let bar = 0; bar < 8; bar++) {
    const ch = chords[bar % 4];
    // Bright stabs
    for (const b of stabPattern) {
      for (let n = 0; n < ch.notes.length; n++) {
        mixInto(buf, L.at(bar, b), pluck(sr, midiToHz(ch.notes[n] + 12), 0.24, {
          damping: 0.993, brightness: 0.75, seed: 3000 + bar * 29 + b * 11 + n, gain: 0.12,
        }));
      }
      mixInto(buf, L.at(bar, b), chime(sr, midiToHz(ch.notes[2] + 12), 0.35, { gain: 0.055, decay: 5 }));
    }
    // Walking-ish bass quarters
    const bassNotes = [ch.root, ch.root + 7, ch.root + 12, ch.root + 7];
    for (let b = 0; b < 4; b++) {
      mixInto(buf, L.at(bar, b), bassNote(sr, midiToHz(bassNotes[b]), L.beatSec * 0.7, {
        gain: 0.36, decay: 6.5, attack: 0.006,
      }));
    }
    // Bombo, claps, hats
    for (const b of [0, 2]) {
      mixInto(buf, L.at(bar, b), bombo(sr, { gain: 0.28, decay: 12, seed: 3100 + bar * 3 + b }));
    }
    for (const b of [1, 3]) {
      mixInto(buf, L.at(bar, b), clap(sr, { seed: 3200 + bar * 3 + b, gain: 0.17, dur: 0.14 }));
    }
    for (let h = 0; h < 8; h++) {
      mixInto(buf, L.at(bar, h * 0.5), hat(sr, {
        seed: 3300 + bar * 11 + h, gain: h % 2 === 0 ? 0.075 : 0.05, dur: 0.045, decay: 85,
      }));
    }
    // Playful lead
    for (const [beat, m, len] of melody[bar % 4]) {
      const dur = Math.max(0.13, len * L.beatSec + 0.06);
      mixInto(buf, L.at(bar, beat), flute(sr, midiToHz(m), dur, {
        gain: 0.27, attack: 0.008, release: 0.045, brightness: 1.25, vibrato: 0.002,
      }));
    }
  }
  applyEcho(buf, sr, ECHO_TAPS.map((t) => ({ ...t, gain: t.gain * 0.6 })));
  return finalizeMusic('music-quiz.wav', buf, sr);
}

// ===========================================================================
// SFX — short, dry, warm palette
// ===========================================================================
function makeSfx(dur, sr = SR_SFX) {
  return new Float64Array(Math.max(1, Math.floor(dur * sr)));
}

function sfxSlice(variant) {
  const sr = SR_SFX;
  const dur = [0.16, 0.15, 0.17][variant];
  const out = makeSfx(dur, sr);
  const specs = [
    { f0: 4200, f1: 900, seed: 11, decay: 16, q: 1.4 },
    { f0: 3400, f1: 700, seed: 23, decay: 18, q: 1.6 },
    { f0: 5200, f1: 1100, seed: 37, decay: 15, q: 1.3 },
  ];
  const s = specs[variant];
  const swish = swoosh(sr, dur, { ...s, attack: 0.012, gain: 0.9 });
  mixInto(out, 0, swish, 1, false);
  // subtle airy tonal core
  const core = tone(sr, 780 - variant * 90, dur * 0.6, { attack: 0.008, release: 0.04, decay: 22, gain: 0.1, glideTo: 420 - variant * 60 });
  mixInto(out, 0, core, 1, false);
  return finalizeSfx(`sfx-slice-${variant + 1}.wav`, out, sr);
}

function sfxGold() {
  const sr = SR_SFX;
  const out = makeSfx(0.52, sr);
  const notes = [84, 88, 91, 96, 100]; // C6 E6 G6 C7 E7
  notes.forEach((m, i) => {
    mixInto(out, Math.round(i * 0.065 * sr), chime(sr, midiToHz(m), 0.4, { gain: 0.42, decay: 5.5 }), 1, false);
    mixInto(out, Math.round(i * 0.065 * sr), chime(sr, midiToHz(m + 12), 0.3, { gain: 0.14, decay: 8 }), 1, false);
  });
  const sparkle = swoosh(sr, 0.45, { f0: 5200, f1: 7800, q: 1.6, attack: 0.06, decay: 4, seed: 71, gain: 0.16 });
  mixInto(out, Math.round(0.05 * sr), sparkle, 1, false);
  return finalizeSfx('sfx-gold.wav', out, sr);
}

function sfxCombo() {
  const sr = SR_SFX;
  const out = makeSfx(0.28, sr);
  const n1 = tone(sr, 660, 0.1, { attack: 0.005, release: 0.03, decay: 8, gain: 0.55, harmonics: [1, 0.22, 0.08] });
  const n2 = tone(sr, 990, 0.15, { attack: 0.005, release: 0.05, decay: 7, gain: 0.6, harmonics: [1, 0.24, 0.1] });
  mixInto(out, Math.round(0.015 * sr), n1, 1, false);
  mixInto(out, Math.round(0.12 * sr), n2, 1, false);
  return finalizeSfx('sfx-combo.wav', out, sr);
}

function sfxCatch(variant) {
  const sr = SR_SFX;
  const dur = variant === 0 ? 0.14 : 0.16;
  const out = makeSfx(dur, sr);
  const thump = tone(sr, variant === 0 ? 190 : 170, 0.11, {
    attack: 0.003, release: 0.04, decay: 24, gain: 0.7, harmonics: [1, 0.16], glideTo: variant === 0 ? 95 : 85,
  });
  const pop = swoosh(sr, 0.06, { f0: 1500 + variant * 250, f1: 700, q: 1.2, attack: 0.002, decay: 55, seed: 101 + variant * 9, gain: 0.28 });
  mixInto(out, 0, thump, 1, false);
  mixInto(out, 0, pop, 1, false);
  return finalizeSfx(`sfx-catch-${variant + 1}.wav`, out, sr);
}

function sfxCatchGold() {
  const sr = SR_SFX;
  const out = makeSfx(0.52, sr);
  const notes = [91, 96, 100, 103, 108]; // G6 C7 E7 G7 C8
  notes.forEach((m, i) => {
    if (midiToHz(m) > sr * 0.42) return;
    mixInto(out, Math.round(i * 0.05 * sr), chime(sr, midiToHz(m), 0.36, { gain: 0.4, decay: 6 }), 1, false);
  });
  const shimmer = swoosh(sr, 0.48, { f0: 6200, f1: 8600, q: 2, attack: 0.05, decay: 4.5, seed: 91, gain: 0.2 });
  mixInto(out, Math.round(0.04 * sr), shimmer, 1, false);
  const warm = tone(sr, midiToHz(79), 0.3, { attack: 0.02, release: 0.12, decay: 6, gain: 0.22, harmonics: [1, 0.3] });
  mixInto(out, 0, warm, 1, false);
  return finalizeSfx('sfx-catch-gold.wav', out, sr);
}

function sfxWrong() {
  const sr = SR_SFX;
  const out = makeSfx(0.32, sr);
  const buzz = tone(sr, 165, 0.28, {
    attack: 0.008, release: 0.08, decay: 3, gain: 0.5, glideTo: 96,
    harmonics: [1, 0.55, 0.3, 0.18, 0.1], vibrato: 0.01,
  });
  const low = tone(sr, 82, 0.28, { attack: 0.01, release: 0.08, decay: 3, gain: 0.35, glideTo: 48, harmonics: [1, 0.2] });
  mixInto(out, 0, buzz, 1, false);
  mixInto(out, 0, low, 1, false);
  return finalizeSfx('sfx-wrong.wav', out, sr);
}

function sfxImpact() {
  const sr = SR_SFX;
  const out = makeSfx(0.22, sr);
  const thud = tone(sr, 150, 0.18, { attack: 0.002, release: 0.06, decay: 26, gain: 0.7, harmonics: [1, 0.3], glideTo: 78 });
  const wood = tone(sr, 420, 0.09, { attack: 0.001, release: 0.04, decay: 48, gain: 0.32, harmonics: [1, 0.25] });
  const clack = swoosh(sr, 0.05, { f0: 2200, f1: 900, q: 1.5, attack: 0.001, decay: 80, seed: 111, gain: 0.35 });
  mixInto(out, 0, thud, 1, false);
  mixInto(out, 0, wood, 1, false);
  mixInto(out, 0, clack, 1, false);
  return finalizeSfx('sfx-impact.wav', out, sr);
}

function sfxCork() {
  const sr = SR_SFX;
  const out = makeSfx(0.24, sr);
  const pop = tone(sr, 520, 0.07, { attack: 0.001, release: 0.03, decay: 38, gain: 0.8, harmonics: [1, 0.35], glideTo: 130 });
  const puff = swoosh(sr, 0.19, { f0: 1900, f1: 800, q: 1.1, attack: 0.008, decay: 18, seed: 121, gain: 0.42 });
  mixInto(out, 0, pop, 1, false);
  mixInto(out, Math.round(0.035 * sr), puff, 1, false);
  return finalizeSfx('sfx-cork.wav', out, sr);
}

function sfxFlip() {
  const sr = SR_SFX;
  const out = makeSfx(0.13, sr);
  const whoosh = swoosh(sr, 0.11, { f0: 1200, f1: 3000, q: 1.2, attack: 0.015, decay: 24, seed: 131, gain: 0.75, curve: 0.7 });
  const click = tone(sr, 1600, 0.025, { attack: 0.001, release: 0.012, decay: 120, gain: 0.35, harmonics: [1] });
  mixInto(out, 0, whoosh, 1, false);
  mixInto(out, Math.round(0.07 * sr), click, 1, false);
  return finalizeSfx('sfx-flip.wav', out, sr);
}

function sfxMatch() {
  const sr = SR_SFX;
  const out = makeSfx(0.4, sr);
  mixInto(out, 0, chime(sr, midiToHz(84), 0.32, { gain: 0.55, decay: 6 }), 1, false);
  mixInto(out, Math.round(0.09 * sr), chime(sr, midiToHz(91), 0.3, { gain: 0.55, decay: 6 }), 1, false);
  return finalizeSfx('sfx-match.wav', out, sr);
}

function sfxButton() {
  const sr = SR_SFX;
  const out = makeSfx(0.07, sr);
  const tap = tone(sr, 880, 0.055, { attack: 0.002, release: 0.025, decay: 44, gain: 0.6, harmonics: [1, 0.28, 0.08] });
  const tick = tone(sr, 1760, 0.018, { attack: 0.001, release: 0.01, decay: 150, gain: 0.2, harmonics: [1] });
  mixInto(out, 0, tap, 1, false);
  mixInto(out, 0, tick, 1, false);
  return finalizeSfx('sfx-button.wav', out, sr);
}

function sfxCountdown() {
  const sr = SR_SFX;
  const out = makeSfx(0.14, sr);
  const beep = tone(sr, 660, 0.13, {
    attack: 0.005, release: 0.04, decay: 2, gain: 0.55, harmonics: [1, 0.25, 0.09],
  });
  mixInto(out, 0, beep, 1, false);
  return finalizeSfx('sfx-countdown.wav', out, sr);
}

function sfxGo() {
  const sr = SR_SFX;
  const out = makeSfx(0.35, sr);
  const chord = [880, 1108.7, 1318.5]; // A5 C#6 E6
  chord.forEach((f, i) => {
    const s = tone(sr, f, 0.32, { attack: 0.006, release: 0.1, decay: 4.5, gain: 0.34, harmonics: [1, 0.22, 0.08] });
    mixInto(out, Math.round(i * 0.012 * sr), s, 1, false);
  });
  const spark = chime(sr, 2637, 0.25, { gain: 0.16, decay: 8 });
  mixInto(out, Math.round(0.01 * sr), spark, 1, false);
  return finalizeSfx('sfx-go.wav', out, sr);
}

function sfxVictory() {
  const sr = SR_SFX;
  const out = makeSfx(1.2, sr);
  const arp = [72, 76, 79, 84, 88]; // C5 E5 G5 C6 E6
  arp.forEach((m, i) => {
    const start = Math.round(i * 0.105 * sr);
    mixInto(out, start, pluck(sr, midiToHz(m), 0.7, {
      damping: 0.997, brightness: 0.6, seed: 4100 + i, gain: 0.5,
    }), 1, false);
    mixInto(out, start, chime(sr, midiToHz(m + 12), 0.65, { gain: 0.3, decay: 4.2 }), 1, false);
  });
  // Sustained warm chord + shimmer tail
  const pad = tone(sr, midiToHz(84), 0.75, { attack: 0.04, release: 0.35, decay: 1.2, gain: 0.2, harmonics: [1, 0.3, 0.12] });
  mixInto(out, Math.round(0.42 * sr), pad, 1, false);
  const shimmer = swoosh(sr, 0.55, { f0: 5000, f1: 8200, q: 1.8, attack: 0.12, decay: 5, seed: 151, gain: 0.16 });
  mixInto(out, Math.round(0.42 * sr), shimmer, 1, false);
  return finalizeSfx('sfx-victory.wav', out, sr);
}

function sfxLose() {
  const sr = SR_SFX;
  const out = makeSfx(0.7, sr);
  const notes = [
    { m: 67, t: 0.0, d: 0.24, g: 0.5 }, // G4
    { m: 64, t: 0.19, d: 0.24, g: 0.48 }, // E4
    { m: 60, t: 0.38, d: 0.3, g: 0.46 }, // C4
  ];
  for (const n of notes) {
    const s = tone(sr, midiToHz(n.m), n.d, {
      attack: 0.014, release: 0.08, decay: 3.2, gain: n.g, harmonics: [1, 0.28, 0.1], vibrato: 0.004, glideTo: midiToHz(n.m - 1),
    });
    mixInto(out, Math.round(n.t * sr), s, 1, false);
  }
  const low = tone(sr, midiToHz(48), 0.28, { attack: 0.02, release: 0.1, decay: 4, gain: 0.28, harmonics: [1, 0.2] });
  mixInto(out, Math.round(0.38 * sr), low, 1, false);
  return finalizeSfx('sfx-lose.wav', out, sr);
}

function sfxCorrect() {
  const sr = SR_SFX;
  const out = makeSfx(0.38, sr);
  const n1 = chime(sr, midiToHz(88), 0.24, { gain: 0.42, decay: 6 }); // E6
  const n2 = chime(sr, midiToHz(95), 0.3, { gain: 0.5, decay: 5.2 }); // B6
  mixInto(out, 0, n1, 1, false);
  mixInto(out, Math.round(0.085 * sr), n2, 1, false);
  const warm = tone(sr, midiToHz(76), 0.3, { attack: 0.01, release: 0.12, decay: 4.5, gain: 0.16, harmonics: [1, 0.25] });
  mixInto(out, 0, warm, 1, false);
  return finalizeSfx('sfx-correct.wav', out, sr);
}

function sfxIncorrect() {
  const sr = SR_SFX;
  const out = makeSfx(0.38, sr);
  const n1 = tone(sr, midiToHz(62), 0.17, {
    attack: 0.008, release: 0.06, decay: 4, gain: 0.5, harmonics: [1, 0.5, 0.22, 0.08],
  });
  const n2 = tone(sr, midiToHz(57), 0.2, {
    attack: 0.008, release: 0.08, decay: 4, gain: 0.5, harmonics: [1, 0.5, 0.22, 0.08],
  });
  mixInto(out, 0, n1, 1, false);
  mixInto(out, Math.round(0.16 * sr), n2, 1, false);
  return finalizeSfx('sfx-incorrect.wav', out, sr);
}

function sfxTick() {
  const sr = SR_SFX;
  const out = makeSfx(0.05, sr);
  const tick = tone(sr, 1900, 0.045, { attack: 0.001, release: 0.018, decay: 58, gain: 0.7, harmonics: [1, 0.2] });
  const click = tone(sr, 3800, 0.012, { attack: 0.0006, release: 0.008, decay: 160, gain: 0.2, harmonics: [1] });
  mixInto(out, 0, tick, 1, false);
  mixInto(out, 0, click, 1, false);
  return finalizeSfx('sfx-tick.wav', out, sr);
}

// ===========================================================================
// Main
// ===========================================================================
const MUSIC = [
  { name: 'music-menu.wav', compose: composeMenu, sr: SR_MUSIC },
  { name: 'music-grape-ninja.wav', compose: composeGrapeNinja, sr: SR_MUSIC },
  { name: 'music-harvest.wav', compose: composeHarvest, sr: SR_MUSIC },
  { name: 'music-target.wav', compose: composeTarget, sr: SR_MUSIC },
  { name: 'music-sommelier.wav', compose: composeSommelier, sr: SR_MUSIC },
  { name: 'music-quiz.wav', compose: composeQuiz, sr: SR_MUSIC },
];

const SFX = [
  { name: 'sfx-slice-1.wav', make: () => sfxSlice(0) },
  { name: 'sfx-slice-2.wav', make: () => sfxSlice(1) },
  { name: 'sfx-slice-3.wav', make: () => sfxSlice(2) },
  { name: 'sfx-gold.wav', make: sfxGold },
  { name: 'sfx-combo.wav', make: sfxCombo },
  { name: 'sfx-catch-1.wav', make: () => sfxCatch(0) },
  { name: 'sfx-catch-2.wav', make: () => sfxCatch(1) },
  { name: 'sfx-catch-gold.wav', make: sfxCatchGold },
  { name: 'sfx-wrong.wav', make: sfxWrong },
  { name: 'sfx-impact.wav', make: sfxImpact },
  { name: 'sfx-cork.wav', make: sfxCork },
  { name: 'sfx-flip.wav', make: sfxFlip },
  { name: 'sfx-match.wav', make: sfxMatch },
  { name: 'sfx-button.wav', make: sfxButton },
  { name: 'sfx-countdown.wav', make: sfxCountdown },
  { name: 'sfx-go.wav', make: sfxGo },
  { name: 'sfx-victory.wav', make: sfxVictory },
  { name: 'sfx-lose.wav', make: sfxLose },
  { name: 'sfx-correct.wav', make: sfxCorrect },
  { name: 'sfx-incorrect.wav', make: sfxIncorrect },
  { name: 'sfx-tick.wav', make: sfxTick },
];

function main() {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  let totalBytes = 0;
  const rendered = [];

  for (const track of MUSIC) {
    const samples = track.compose();
    const stats = analyze(samples);
    const wav = encodeWav(samples, track.sr);
    writeFileSync(path.join(OUTPUT_DIR, track.name), wav);
    totalBytes += wav.length;
    rendered.push({ name: track.name, seconds: samples.length / track.sr, ...stats, bytes: wav.length });
  }
  for (const entry of SFX) {
    const samples = entry.make();
    const stats = analyze(samples);
    const wav = encodeWav(samples, SR_SFX);
    writeFileSync(path.join(OUTPUT_DIR, entry.name), wav);
    totalBytes += wav.length;
    rendered.push({ name: entry.name, seconds: samples.length / SR_SFX, ...stats, bytes: wav.length });
  }

  const expected = 27;
  if (rendered.length !== expected) throw new Error(`expected ${expected} files, rendered ${rendered.length}`);

  // Print summary: file, seconds, peak, RMS
  for (const r of rendered) {
    console.log(
      `${r.name.padEnd(24)} ${r.seconds.toFixed(3).padStart(7)}s  peak=${r.peak.toFixed(3)}  rms=${r.rms.toFixed(3)}  ${(r.bytes / 1024).toFixed(1)} KB`,
    );
  }
  const files = readdirSync(OUTPUT_DIR).filter((f) => f.endsWith('.wav'));
  const folderBytes = files.reduce((sum, f) => sum + statSync(path.join(OUTPUT_DIR, f)).size, 0);
  console.log(`Generated ${rendered.length} WAV files in ${OUTPUT_DIR}`);
  console.log(`Folder: ${files.length} wav files, ${(folderBytes / (1024 * 1024)).toFixed(2)} MB (generated ${(totalBytes / (1024 * 1024)).toFixed(2)} MB)`);
}

try {
  main();
} catch (err) {
  console.error(`generate-audio failed: ${err && err.stack ? err.stack : err}`);
  process.exitCode = 1;
}
