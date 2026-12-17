import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { AUDIO_FILE_LIST } from '../src/core/AudioManager.js';

const AUDIO_DIR = fileURLToPath(new URL('../public/assets/audio/', import.meta.url));

const EXPECTED_MUSIC = [
  'music-menu.wav',
  'music-grape-ninja.wav',
  'music-harvest.wav',
  'music-target.wav',
  'music-sommelier.wav',
  'music-quiz.wav',
];

const EXPECTED_SFX = [
  'sfx-slice-1.wav',
  'sfx-slice-2.wav',
  'sfx-slice-3.wav',
  'sfx-gold.wav',
  'sfx-combo.wav',
  'sfx-catch-1.wav',
  'sfx-catch-2.wav',
  'sfx-catch-gold.wav',
  'sfx-wrong.wav',
  'sfx-impact.wav',
  'sfx-cork.wav',
  'sfx-flip.wav',
  'sfx-match.wav',
  'sfx-button.wav',
  'sfx-countdown.wav',
  'sfx-go.wav',
  'sfx-victory.wav',
  'sfx-lose.wav',
  'sfx-correct.wav',
  'sfx-incorrect.wav',
  'sfx-tick.wav',
];

const EXPECTED_FILES = [...EXPECTED_MUSIC, ...EXPECTED_SFX];
const MUSIC_SET = new Set(EXPECTED_MUSIC);

function parseWav(file) {
  const buf = readFileSync(file);
  assert.ok(buf.length >= 44, `${path.basename(file)}: too small for WAV (${buf.length} bytes)`);
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF', 'RIFF magic');
  assert.equal(buf.readUInt32LE(4), buf.length - 8, 'RIFF size matches file length - 8');
  assert.equal(buf.toString('ascii', 8, 12), 'WAVE', 'WAVE magic');
  assert.equal(buf.toString('ascii', 12, 16), 'fmt ', 'fmt chunk at offset 12');
  assert.equal(buf.readUInt32LE(16), 16, 'fmt chunk size is 16');
  assert.equal(buf.readUInt16LE(20), 1, 'PCM format 1');
  assert.equal(buf.readUInt16LE(22), 1, 'mono');
  const sampleRate = buf.readUInt32LE(24);
  assert.ok(sampleRate === 32000 || sampleRate === 44100, `sampleRate ${sampleRate} is 32000 or 44100`);
  assert.equal(buf.readUInt32LE(28), sampleRate * 2, 'byteRate matches mono 16-bit');
  assert.equal(buf.readUInt16LE(32), 2, 'blockAlign matches mono 16-bit');
  assert.equal(buf.readUInt16LE(34), 16, '16-bit samples');
  assert.equal(buf.toString('ascii', 36, 40), 'data', 'data chunk at offset 36');
  const dataSize = buf.readUInt32LE(40);
  assert.equal(dataSize, buf.length - 44, 'data chunk size matches byte length');
  assert.equal(dataSize % 2, 0, 'data size is even (16-bit samples)');
  const samples = new Int16Array(dataSize / 2);
  for (let i = 0; i < samples.length; i++) samples[i] = buf.readInt16LE(44 + i * 2);
  return { sampleRate, samples, dataSize };
}

function analyze(samples) {
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] / 32768;
    const a = Math.abs(v);
    if (a > peak) peak = a;
    sumSq += v * v;
  }
  return { peak, rms: Math.sqrt(sumSq / Math.max(1, samples.length)) };
}

test('AUDIO_FILE_LIST matches the 6 music + 21 SFX expected files', () => {
  assert.equal(AUDIO_FILE_LIST.length, 27, 'AUDIO_FILE_LIST has 27 unique files');
  assert.deepEqual(AUDIO_FILE_LIST.slice().sort(), EXPECTED_FILES.slice().sort());
  assert.equal(EXPECTED_MUSIC.length, 6);
  assert.equal(EXPECTED_SFX.length, 21);
  assert.equal(EXPECTED_FILES.length, 27);
  for (const name of AUDIO_FILE_LIST) {
    assert.ok(EXPECTED_FILES.includes(name), `unexpected file in AUDIO_FILE_LIST: ${name}`);
  }
});

test('all 27 audio files exist and are valid PCM 16-bit mono WAV', () => {
  for (const name of EXPECTED_FILES) {
    const file = path.join(AUDIO_DIR, name);
    assert.ok(existsSync(file), `missing audio file: ${name}`);
    const wav = parseWav(file);
    assert.ok(wav.samples.length > 0, `${name}: has samples`);
  }
});

test('audio durations stay within music and SFX bounds', () => {
  for (const name of EXPECTED_FILES) {
    const wav = parseWav(path.join(AUDIO_DIR, name));
    const seconds = wav.samples.length / wav.sampleRate;
    if (MUSIC_SET.has(name)) {
      assert.ok(seconds >= 12 && seconds <= 30, `${name}: music duration ${seconds.toFixed(2)}s within 12-30s`);
    } else {
      assert.ok(seconds >= 0.04 && seconds <= 1.6, `${name}: sfx duration ${seconds.toFixed(3)}s within 0.04-1.6s`);
      if (name === 'sfx-victory.wav') assert.ok(seconds <= 1.6, `${name}: victory <= 1.6s`);
      if (name === 'sfx-lose.wav') assert.ok(seconds <= 1.0, `${name}: lose <= 1.0s`);
    }
  }
  // Brief target durations for key SFX
  const durOf = (name) => {
    const wav = parseWav(path.join(AUDIO_DIR, name));
    return wav.samples.length / wav.sampleRate;
  };
  for (const name of ['sfx-slice-1.wav', 'sfx-slice-2.wav', 'sfx-slice-3.wav']) {
    const d = durOf(name);
    assert.ok(d >= 0.14 && d <= 0.18, `${name}: swoosh duration ${d.toFixed(3)}s within 0.14-0.18s`);
  }
  for (const name of ['sfx-catch-1.wav', 'sfx-catch-2.wav']) {
    const d = durOf(name);
    assert.ok(d >= 0.12 && d <= 0.16, `${name}: catch duration ${d.toFixed(3)}s within 0.12-0.16s`);
  }
});

test('audio levels are non-silent and music loops are seamless', () => {
  let totalBytes = 0;
  for (const name of EXPECTED_FILES) {
    const file = path.join(AUDIO_DIR, name);
    totalBytes += statSync(file).size;
    const wav = parseWav(file);
    const { peak, rms } = analyze(wav.samples);
    assert.ok(Number.isFinite(peak) && Number.isFinite(rms), `${name}: finite levels`);
    assert.ok(Number.isFinite(rms) && rms > 0, `${name}: non-NaN RMS`);
    if (MUSIC_SET.has(name)) {
      assert.ok(rms >= 0.035, `${name}: music RMS ${rms.toFixed(4)} >= 0.035`);
      const first = wav.samples[0] / 32768;
      const last = wav.samples[wav.samples.length - 1] / 32768;
      const boundary = Math.abs(last - first);
      assert.ok(boundary < 0.08, `${name}: loop boundary ${boundary.toFixed(4)} < 0.08`);
      assert.ok(peak <= 0.85 + 1e-4, `${name}: music peak ${peak.toFixed(3)} <= 0.85`);
    } else {
      assert.ok(rms >= 0.02, `${name}: sfx RMS ${rms.toFixed(4)} >= 0.02`);
      assert.ok(peak <= 1.0, `${name}: sfx peak ${peak.toFixed(3)} <= 1.0`);
    }
    assert.ok(peak >= 0.15, `${name}: peak ${peak.toFixed(3)} >= 0.15`);
  }
  assert.ok(totalBytes < 10 * 1024 * 1024, `total folder size ${(totalBytes / (1024 * 1024)).toFixed(2)} MB < 10 MB`);
});
