---
name: animestudio-script
description: Turns an idea, story or written script (roteiro) into an animeStudio production — logline, beats, scene list, shot list, dialogue with lip sync and emotions — and maps it onto toon-scene scripts, toon-sequence shots, or a director staging for whole episodes. Use when writing or adapting a script, storyboard, shot list, dialogue, lip sync, a short or an episode, a sequence of shots, or a staging for the animeStudio director.
---

# animeStudio: from a story to scenes, shots and dialogue

animeStudio renders cartoons from JSON documents: a **scene** (`*.scene.json`, `format:
"toon-scene"`) holds actors on a set and a timed `script` of actions; a **sequence**
(`*.sequence.json`) strings scenes into shots with transitions; the **director**
(`@anime-studio/director`) writes whole scenes and sequences from a higher-level staging. This skill
is the writer's room: it decides *what happens when*, then writes it in the vocabulary the engine
really has.

Sibling skills: `animestudio-characters` (building the cast), `animestudio-sets` (backgrounds,
marks, lighting), `animestudio-animation` (clips, poses, props in hands, motion quality),
`animestudio` (validate, debug, render, Remotion).

## Workflow

1. **Write the script first, in words** (logline → beats → scene list → shot list → dialogue).
   Read [references/writing-for-animation.md](references/writing-for-animation.md) when starting
   from an idea or when the gag does not read.
2. **Pick the path**:
   - a short, a gag, a promo shot, a title card → **hand-written scenes** (below);
   - an episode or any long conversation → **the director**: read
     [references/director.md](references/director.md).
3. **Know the cast**: `npx tsx packages/cli/src/bin.ts describe <char>.toon.json` (`toon describe`
   once installed) lists the exact clips, emotions, views and controls. Never invent a name.
4. **Write the expectations, then the documents**, coarse to fine: from the beats, write what
   must be true in each scene's `checks.expect` (who holds what during which line, who faces
   whom, which line comes first — FORMAT §3.11); then block it (marks, facing, entrances and
   exits, timing), check, then act it (gestures, emotions, looks), check again. Key every time to
   named constants taken from the shot list and the dialogue timings, and give the actions the
   expectations name an `id`.
5. **Validate and check** every file:
   `npx tsx packages/cli/src/bin.ts validate <files>`, then `... check <scene|sequence>` until it
   says `ok` (it measures feet, reaches, looks, speakers in shot and your expectations, naming the
   action to repair), then `... debug <scene|sequence>`. Fix every error; `info` "jump" findings at
   your camera cuts are expected.
6. **Look at it**: `toon sheet <scene> -o sheet.png --rubric rubric.json` (one tile per line and
   gesture, face close-ups) and answer its rubric; read it with the sound off. The gag must read from poses, emotions, open mouths on lines. If it does
   not, fix the staging, not the frame.

## Script → documents (hand-written)

| Script element | Document |
|---|---|
| Location + continuous action | one scene (`layers` = set, `actors`, `props`) |
| Shot (camera set-up) | a `camera` action inside the scene (`duration: 0` = cut), or a new sequence shot when the place/time changes |
| Beat | 1–4 script actions at one named time |
| Line of dialogue | `say` + emotion `pose` + `lookAt` (+ a gesture `play`) |
| Reaction | emotion `pose`, `fx`, a held pose ≥ 0.8 s |
| Title, insert, end card | a small scene of its own (`fx caption`, screen-fixed props) |
| Episode order | `*.sequence.json` `shots` with `transition`s |

Exact actions and fields: [references/actions.md](references/actions.md). The scene script has
`play set pose walkTo face lookAt say fall getUp mount reach grab release` (actor) and
`camera transition fx shake sound light impulse put` (scene). `sit`, `lie`, `ride`, `wear`, `hug`,
`hit`, `enter`, `hide`… are **director beats**, not scene actions.

### A beat in JSON

```jsonc
// 6. REACTION — anticipation (a take) → action (turn) → reaction (the line)
{ "at": 6.70, "action": "fx", "type": "surprise", "actor": "mia" },
{ "at": 6.75, "actor": "mia", "action": "pose", "control": "emotion", "value": "surprised", "duration": 0.1 },
{ "at": 6.75, "actor": "mia", "action": "face", "direction": "left" },
{ "at": 6.75, "actor": "mia", "action": "lookAt", "target": "rex" },
{ "at": 7.05, "actor": "mia", "action": "pose", "control": "emotion", "value": "happy", "duration": 0.3 },
{ "at": 7.10, "actor": "mia", "action": "say", "text": "Oh! Hi, Rex!", "duration": 1.1 },
{ "at": 7.40, "actor": "mia", "action": "play", "clip": "wave", "duration": 1.1, "fadeIn": 0.2, "fadeOut": 0.3 },
// No voice track? `bubble` shows the line in a speech balloon (true = say, or "think" / "shout")
{ "at": 8.60, "actor": "mia", "action": "say", "text": "Rex? Come back!", "bubble": "shout" }
```

### Rules that make a hand-written scene work

- **Every actor gets a looping base clip** at 0: `{ "action": "play", "clip": "idle", "loop":
  true, "layer": -1 }`. Without it they freeze.
- **Set every changing channel at t = 0** (starting emotion, view, gaze): a key or action at 40 s
  otherwise also applies before it.
- **One scene per location**, cuts as camera actions inside it: positions stay continuous.
- **Never overlap two `walkTo`s** of the same actor. `fall` may take over a walk (a trip); no
  `face`/`walkTo` while lying, until `getUp`.
- **Overlap acting**: a gesture starts slightly before its word; emotions cross-fade 0.2–0.5 s;
  `lookAt` the listener before the line.
- **Physical gags use the engine**: a hit is the hitter's `punch` clip + the target's `fall` with
  `from` at the moment the fist lands (0.28 s into the kit's `punch`); never fake a fall with
  rotations. Hold a K.O. ≥ 1.5 s before `getUp`.
- **Camera**: moves ≥ 1 s, `sineInOut`; `frame: [ids]` for two-shots; a cut for the close-up that
  sells the line (mouths must be big enough to read).
- **Cartoon accents** sparingly: one `fx` per beat, ~0.05 s before the reaction; `shake`/`punch`
  on impacts only.

## Dialogue and lip sync

Read [references/dialogue-lipsync.md](references/dialogue-lipsync.md) whenever a scene speaks.
In short:

- `say` needs one cue source: `lipsync` (a cues file id, declared in the scene's `lipsync`), inline
  `cues`, or `text` + `duration` (no audio needed; rough). Add `audio` to play the voice.
- Best cues: Rhubarb on the WAV (`toon lipsync line.wav --text "…" -o line.cues.json`), then TTS
  timestamps (`cuesFromAlignment`), then `--engine align` (text + audio), then `amplitude`.
- Time the scene **from the dialogue**: measure each line (`wavDuration`, or ~0.3 s a word), put the
  times in constants, key reactions to words.
- Per line: emotion 0.05–0.3 s before, gaze on the addressee, listeners looking at the speaker, at
  most one gesture per thought.

## Shots and sequences

Read [references/shots-and-editing.md](references/shots-and-editing.md) when turning a shot list
into a sequence. A sequence's `shots` list `scene`, `from`, `duration`, `transition` (`cut`,
`crossfade`, `fade`, `iris`, `wipe`, `flash`), `muteSpeech`, `speed`. Keep screen direction (180°
rule), cut on action or reaction, hold shots ≥ 1 s, end on an iris on whoever has the last beat.

## The director (episodes)

`check(staging, lines, kit)` → fix errors → `direct(staging, lines, kit)` →
`{ sequence, scenes, overlays, music, issues }`. A staging is `blocks` (one continuous scene per
location stretch, lines `[from, to)`, cast left → right, `beats` with `do`), plus `cuts`,
`texts`, `music`, `animation` (`anticipation`, `life`) and `camera.style` (`conversation` keeps a
stable framing of whoever talks). Times are relative to lines (`line`, `word`, `end`, `offset`);
places are marks or people, never coordinates. Lip sync, listeners turning, talking gestures and
spacing are automatic. It runs without audio if the lines carry estimated word timings. Details
and the continuity checklist: [references/director.md](references/director.md).

## Continuity (whole episodes)

From docs/AI_GUIDE.md "Continuity" — apply to hand-written and directed work alike:

- Stage continuous scenes, not one scene per storyboard shot; cut with the camera.
- Keep screen direction (180° rule); objects keep their history; vehicles exist only while they
  drive (hide them before they enter and after they leave).
- Wardrobe follows the place (dress each block; change on screen with a `wear` beat).
- Time of day is one light change (`light` with a `mood` in the director); never a night scene in a
  day set without it.
- Hiding is a `hide` beat + `peek`; sitting, lying, riding are staged (`sit`/`lie`/`ride`), never
  drawn per shot; nobody walks while sitting.
- Listeners face the speaker; front view = talking to the audience (clear the gaze).
- Around a table, seat everyone behind it facing the camera; leave the camera side open.
- Captions live in screen space, only while their line plays.
- Set bounds are the drawn world; time motion to the narration that describes it.

## Examples (run from the repo root)

| File | What it shows |
|---|---|
| [examples/short.ts](examples/short.ts) | A 10 s original two-character gag: the script in comments (logline, beats with the rule of three, shot list) → a title scene + one continuous street scene with camera cuts → a sequence; one line lip-synced from text only; emotions, gaze, gestures, a trip (`fall`), an iris out |
| [examples/director.ts](examples/director.ts) | The same cast staged by the director: a kit (cast via `cartoonInfo`, a park set with marks and a bench seat), five lines with estimated word timings (no audio), two blocks (day / evening with a fade), `check` (add `--strict`), `direct`, files rewritten for the CLI |
| [examples/sheet.ts](examples/sheet.ts) | Helper: writes JSON, renders a labelled contact sheet (frameToSVG → rsvg-convert → magick) |

```bash
npx tsx skills/animestudio-script/examples/short.ts
npx tsx packages/cli/src/bin.ts validate skills/animestudio-script/examples/out/short/*.json
npx tsx packages/cli/src/bin.ts debug skills/animestudio-script/examples/out/short/short.sequence.json
npx tsx skills/animestudio-script/examples/director.ts
npx tsx packages/cli/src/bin.ts validate skills/animestudio-script/examples/out/director/*.json
npx tsx packages/cli/src/bin.ts debug skills/animestudio-script/examples/out/director/episode.sequence.json
```

Outputs go to `examples/out/` (git-ignored); open `out/*/sheet.png` to check the beats. The contact
sheet needs `rsvg-convert` and ImageMagick (`magick`).

## Docs

[AI_GUIDE.md](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md) ·
[FORMAT.md](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md) (§3 scenes,
§3.7 lip sync, §4 sequences) ·
[DIRECTOR.md](https://github.com/denerFernandes/animeStudio/blob/master/docs/DIRECTOR.md) ·
[API.md](https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md) (lipsync,
director).
