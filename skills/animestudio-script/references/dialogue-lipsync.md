# Dialogue and lip sync

Read this when a scene has spoken lines: choosing a lip sync source, timing lines, and staging the
acting around them (emotion, gaze, gestures, listeners).

## How a line reaches the mouth

A `say` action writes viseme keys on the character's viseme control (`controls.mouth` on kit rigs)
from **mouth cues** in the Rhubarb JSON shape:

```json
{ "mouthCues": [ { "start": 0.0, "end": 0.12, "value": "X" }, { "start": 0.12, "end": 0.3, "value": "D" } ] }
```

Visemes (Preston Blair): `A` closed (M B P), `B` slightly open (most consonants, EE), `C` open (EH
AE), `D` wide (AA), `E` rounded (AO ER), `F` puckered (OO W), `G` teeth on lip (F V), `H` tongue
(L), `X` rest. Cue times are relative to the `say`'s `at`.

`say` takes exactly one cue source:

| Field | Source | When |
|---|---|---|
| `lipsync: "<id>"` + scene `"lipsync": { "<id>": "./l1.cues.json" }` | A cues file | Recorded or TTS audio processed offline (best) |
| `cues: [...]` | Inline cues | Generated in code (TTS timestamps, the director) |
| `text` + `duration` | Text spread over the duration | No audio yet: animatics, tests, silent shorts |

Add `audio: "<id>"` (declared in the scene's `audio`) to play the voice with it, `volume` to mix.

## Cue sources, best first

1. **Rhubarb** on the recorded/TTS WAV — real phonemes. CLI:
   `npx tsx packages/cli/src/bin.ts lipsync line.wav --text "Oh! Hi, Rex!" -o line.cues.json`
   (`toon lipsync` once installed; `--lang pt` for non-English uses the phonetic recognizer).
   Install Rhubarb on PATH, `~/.local/bin`, or set `RHUBARB_PATH`.
2. **TTS character timestamps** (ElevenLabs `with-timestamps` shape) →
   `cuesFromAlignment(alignment, offset?)` from `@anime-studio/lipsync`.
3. **Known text + audio, no tools**: `--engine align` (or `alignTextToAudio(text, samples, rate)`):
   words spread over the voiced segments, mouth at rest in the silences.
4. **Audio only**: `--engine amplitude` (`cuesFromAmplitude`): loudness → mouth size. Good for
   gibberish, singing, creatures.
5. **Text only**: `say` with `text` + `duration` (`cuesFromText`). No audio needed. Rough: it
   spreads letters over the duration and puts long rests at punctuation, so short exclamations
   ("Oh! Hi!") open the mouth only briefly. Give it the real spoken duration and check a frame on
   an open vowel.
6. **Japanese text** (anime): `cuesFromJapanese(text, { start, duration })` from
   `@anime-studio/lipsync` takes romaji or kana (`"konnichiwa"`, `"こんにちは"`) and gives one cue
   per mora on its vowel (`JAPANESE_VISEMES`: a D, i B, u F, e C, o E, n H, closed A for m/b/p),
   rests at punctuation. Put the cues on the `say` action. An anime character
   (`style: "anime"`, or `visemes: "japanese"`) draws every letter as a Japanese vowel, so cues from
   Rhubarb or alignment play on it too (`PRESTON_TO_JAPANESE` says which vowel each letter shows).

`--engine auto` (default) picks rhubarb if installed, else align (with `--text`), else amplitude.
In code: `lipsyncFile(path, { text, language, engine })` from `@anime-studio/lipsync/node`;
`wavDuration(path)` gives the line's length for timing the scene.

## Timing lines in a scene

- Measure each line (audio length, or ~0.3 s per word + 0.2 s per pause when there is no audio)
  and lay the scene out **from the dialogue**: put the line times in named constants and key
  everything to them (`T.line`, `T.line + word offset`). A re-record then moves one number.
- Leave 0.2–0.4 s of air between lines; more before a punchline (the pause sells it).
- A reaction to a line starts on the key word or just after the line, not at the next line.
- Key motion described by narration to the narration's words, so it lasts as long as the words.
- Word times (from TTS timestamps or the director's `words`) let you hit a gesture on a word:
  see `examples/promo/shots.ts` (`word("maya", "made")`) in the repo.

## Acting a line

Per line, decide: **who speaks, to whom, with what emotion, and what the body does**.

- **Emotion first**: `pose` `emotion` 0.05–0.3 s *before* the line (`duration` 0.2–0.4), so the face
  is set when the mouth opens. Change it mid-line on the turn of the thought, not every word.
  Kit emotions: `neutral sleep happy joy surprised sad smug scared angry dead determined calm
  serene excited annoyed gape` (run `describe` for your rig). No `say` on top of a big `gape`.
  `serene`, `sleep`, `joy` and `wince` shut the eyes: for a moment, not for a listener's whole shot.
- **Gaze**: `lookAt` the listener before the line starts and keep it. Listeners `lookAt` the
  speaker (and `face` them when they would otherwise show their back). Looking away mid-line reads
  as evasive — use it on purpose.
- **Gesture while talking**: one `play` per thought, starting ~0.1–0.2 s *before* the stressed word
  (`fadeIn` 0.15–0.25, `fadeOut` 0.2–0.4): `wave`, `point`, `present`, `shrug`, `cheer`, `laugh`,
  `think`, `facepalm`, the looping `talk`. Not one per word: busy hands kill the line.
- **Front view** (`pose view front`) = speaking to the audience; clear the gaze with
  `lookAt: null`. A three-quarter view reads as talking to someone in the scene.
- **Readable mouths**: lip sync needs a face of ~80+ px on screen. Cut or push in (`camera` medium /
  two-shot) for lines that matter; a wide shot hides the mouth.
- **Accents**: `fx` `exclaim`/`surprise` at a shouted word, `sweat` on an awkward line, a small
  camera `punch` (0.1–0.2) on the punchline.

## The director does this for you

With `@anime-studio/director`, each line's word timings drive the lip sync automatically
(`lineCues(line)`), listeners turn to and look at the speaker, the speaker turns to whoever is
named, talking gestures play, and `animation.life` adds blinks on head turns, saccades and head
nods on stressed words. You only write emotions and the deliberate beats (director.md).
