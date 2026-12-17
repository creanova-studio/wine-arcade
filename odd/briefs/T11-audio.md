# T11 — Identidad sonora de feria: procedural audio generator (Vino a Rodríguez)

Leé primero: `odd/tasks/wine-arcade.md` (Specs S9 + T11), `src/core/AudioManager.js` (`MUSIC_FILES`, `SFX_FILES`, `AUDIO_FILE_LIST` — exact filenames).

## Files (in `scripts/`)
- `generate-audio.mjs` — pure Node ESM, zero dependencies, writes 27 WAV files to `public/assets/audio/` (creates dir). Deterministic (seeded PRNG, no Math.random). Prints summary (file, seconds, peak, RMS); non-zero exit on error; idempotent.
- `audio.test.mjs` — node:test validation (the parent moves it to `tests/`; import `../src/core/AudioManager.js` from `scripts/`).

## Sound identity (brand: feria del vino, cálida, argentina, cercana, festiva, elegante)
Warm acoustic-festival palette: guitar-like plucks (Karplus-Strong), bombo/percussion (filtered noise + sine thumps), claps, soft accordion/bandoneón-like pad (detuned saw/triangle through low-pass with vibrato), chimes/bells. Coherent chord progressions + motifs. Never harsh, never casino-like.

Format: RIFF WAVE PCM 16-bit mono; 32000 Hz for music, 44100 Hz for SFX (or 32000 both). Total folder < 10 MB. Music loops MUST be seamless: wrap-around echo/reverb (circular buffers) so the tail wraps to the start and the end joins exactly; duration an exact number of bars; loop boundary |last − first| sample small. Normalize peak ≤ 0.85. Music RMS ≥ 0.035, SFX RMS ≥ 0.02, no NaN.

### Music (6 files)
- `music-menu.wav` (~24 s, BPM ~84): "Noche de feria" — warm acoustic plucks arpeggio (Am–F–C–G or Dm–G–C–Am), deep bass, soft pad, subtle bombo/claps entering halfway, gentle chimes. Elegant, inviting.
- `music-grape-ninja.wav` (~16 s, BPM ~126): energetic vendimia — driving plucked ostinato, festive percussion (bombo + palmas), pentatonic lead.
- `music-harvest.wav` (~16 s, BPM ~112): playful cosecha — marimba-like plucks, claps, warm bass, bouncy melody.
- `music-target.wav` (~16 s, BPM ~118): suspense/puntería — staccato bass, ticking hats, mysterious pluck lead, festive accent hits every bar.
- `music-sommelier.wav` (~20 s, BPM ~96): refined waltz (3/4) — soft chimes, string-like pad, gentle pluck arpeggio.
- `music-quiz.wav` (~16 s, BPM ~120): upbeat trivia-show groove — bright stabs, bass, claps/bombo, playful lead.

### SFX (21 files)
`sfx-slice-1.wav`, `sfx-slice-2.wav`, `sfx-slice-3.wav` (fast swoosh variants ~0.14–0.18 s), `sfx-gold.wav` (sparkle chime arpeggio ~0.5 s), `sfx-combo.wav` (quick rising double blip ~0.28 s), `sfx-catch-1.wav`, `sfx-catch-2.wav` (soft basket thump/pop ~0.12–0.16 s), `sfx-catch-gold.wav` (bright chime shimmer ~0.5 s), `sfx-wrong.wav` (low descending buzz ~0.32 s), `sfx-impact.wav` (wood/glass thud ~0.22 s), `sfx-cork.wav` (cork pop + airy puff ~0.24 s), `sfx-flip.wav` (card flip whoosh/click ~0.13 s), `sfx-match.wav` (two-note chime ~0.4 s), `sfx-button.wav` (UI tap tick ~0.07 s), `sfx-countdown.wav` (mid beep ~0.14 s), `sfx-go.wav` (brighter beep/chord ~0.35 s), `sfx-victory.wav` (fanfare arpeggio + shimmer ~1.2 s), `sfx-lose.wav` (descending sad tones ~0.7 s), `sfx-correct.wav` (positive rising chime ~0.38 s), `sfx-incorrect.wav` (negative two-tone ~0.38 s), `sfx-tick.wav` (tiny high tick ~0.05 s).

## Test (`scripts/audio.test.mjs`)
- Import `AUDIO_FILE_LIST` from `../src/core/AudioManager.js` and assert it equals the expected 27 names (6 music + 21 sfx).
- All files exist in `public/assets/audio/`; valid RIFF/WAVE: 'RIFF' size 'WAVE' 'fmt ' PCM format 1, mono, 16-bit, sampleRate 32000 or 44100, 'data' chunk size matches byte length.
- Durations: music 12–30 s; SFX 0.04–1.6 s (victory ≤ 1.6 s, lose ≤ 1.0 s).
- Non-silent: RMS thresholds (music ≥ 0.035, SFX ≥ 0.02), peak 0.15..1.0; total folder size < 10 MB; music loop boundary |last − first| < 0.08 full scale.
Run from the project root: `node scripts/generate-audio.mjs && node --test scripts/audio.test.mjs`; also `node --check scripts/generate-audio.mjs`. Running the generator writes the output WAVs (intended). Do not run npm install/build; edit only the two files above.
