# Validation and debugging

Read this when `toon validate` fails, when a render does not show what the script says, or
before handing a document to someone else.

## The loop

1. `toon describe hero.toon.json` — the source of truth for names: control values (emotions,
   views, head angles, jaw), clips with duration / loop / stride, anchors and channels. Paste it
   into your context before writing a script.
2. `toon validate a.toon.json b.scene.json c.sequence.json` — several files at once; exit 1 on
   errors. For a scene it checks the schema, then loads every referenced file (each failure is
   its own issue at `characters.<id>` / `lipsync.<id>`), then compiles the whole script.
3. `toon debug doc.json [--from s] [--to s] [--json]` — evaluates frames and reports library-side
   problems: invalid numbers, broken references, duplicate ids, nodes present for a single frame,
   camera / position jumps. Exit 1 on `error` findings. `info` jumps at sequence cuts are expected.
4. `toon check doc.json [--json]` — the animation measured on its evaluated frames (below). Exit 1
   on an error or a failed expectation. Repair from the report and run it again.
5. `toon sheet doc.json -o sheet.png --rubric rubric.json` — look at the sheet and answer the
   rubric (acting, expressions, staging, appeal); render more stills at doubtful beats (see
   `rendering.md`).
6. After a Remotion render: `toon doctor video.mp4 doc.json` finds A→B→A flickers and, for a
   `debug` render, which nodes the browser failed to paint. Flickers with stable library output
   are capture glitches: re-render those frames.

In code: `validateToon(doc)`, `validateScene(doc, assets)`, `validateSequence(doc)` return
`{ ok, value?, issues: [{ path, message, severity }] }`; `parseToon` / `parseScene` throw one
error listing all issues. `validateScene` **without assets checks only the schema** — pass
`{ characters, lipsync }` to compile the script too.

## Checking the animation (`toon check`)

Validation proves the document is well formed; `toon check` proves the animation does what the
script says. It evaluates every frame (`--every n` to sample) and reports, per finding, the code,
the span in seconds, the JSON path of the action to repair, what it measured against what limit,
and a fix:

```
error   reach-miss         2.85–3.40 s    script[6]
        ana's handF stops 141 px short of its reach target (2.85–3.40 s): the target is out of the limb's reach
        fix: Bring the actor (walkTo) or the target closer before the reach
```

| Code | Usual cause | Repair |
|---|---|---|
| `foot-slide` | A `set` of `x` (or a tween of the actor) under planted feet; a clip's own feet skating; a walk played far off its stride | Move actors with `walkTo` (stride-matched); keep the actor still while the feet are down; a slide meant (ice) → `checks.ignore` |
| `reach-miss` | The target is beyond the arm (the message says so), or the actor is not where you think | `walkTo` closer first; measure with `anchorPosition`; reach a nearer point |
| `walk-backward` | A `face` during a `walkTo`: the actor walks backwards | Turn when the walk ends, or walk the other way |
| `look-behind` | `lookAt` something behind an actor seen from the side | `face` it first, or look elsewhere |
| `speaker-off-frame` / `speaker-hidden` | Camera framed elsewhere, the speaker walked out, opacity 0 | Frame / follow the speaker, give the line to someone in shot |
| `hand-on-face` | A pose or reach putting a hand over the face | Use a face gesture clip if meant (think, facepalm…), else change it |
| hints (`abrupt-start`, `no-anticipation`, `twinning`, `dead-hold`, `unison`) | Linear tweens, gestures with no lead-in, both arms identical, a frozen character, everyone moving on one frame | `ease`, anticipation, offset one arm, an idle or a look, stagger 2–6 frames |

**Write expectations before animating.** From the script, write what must be true in
`checks.expect` — then animate until `toon check` passes. Give the actions you refer to an `id`:

```jsonc
{ "that": "contact", "subject": "ana.hand", "object": "cup", "when": { "during": "line" } },
{ "that": "facing", "subject": "bo", "object": "ana", "when": { "during": "wave" } },
{ "that": "order", "first": "take", "relation": "before", "second": "line" }
```

Predicates: `contact`, `near`, `apart`, `at`, `facing`, `inFrame`, `outOfFrame`, `visible`,
`hidden`, `still`, `moving`, `holding`, `speaking`, `playing`, and `order` with Allen's relations.
Full table: FORMAT §3.11. Repair loop: fix what the report names (its path), run again; stop after
3–5 rounds and rethink the staging if the same check keeps failing — the same fix twice means the
plan is wrong, not the numbers.

**The contact sheet is for what geometry cannot tell.** `toon sheet` writes the sheet and a rubric
(`instructions` + `questions`). Look at the image and answer each question yes / no with a reason:
whether the acting reads, the expression fits the line, the staging is clear. Do not use the sheet
to judge contact, facing, feet or framing — `toon check` measures those exactly, and vision models
are unreliable at them.

## Errors you will meet (real messages)

| Message | Fix |
|---|---|
| `script[11] (play): unknown clip "wavee". Known clips: turn, idle, walk, …` | Use a listed clip (`toon describe`) |
| `script[11] (play): unknown actor "bob". Known actors: maya, kai.` | Declare the actor in `actors` or fix the id |
| `actors[0]: Unrecognized key: "rotaton"` | Typo: the format rejects unknown fields |
| `script[13].action: Invalid discriminator value. Expected 'play' \| 'set' \| …` | Not an action; use one of the listed ones (a gesture is `play` + `clip`) |
| `script[11].type: Invalid option: expected one of "surprise"\|"exclaim"\|…` | fx type not in the list |
| `characters.kai: cannot load "…": ENOENT` | Path is relative to the scene file; the file must exist |
| `walkTo needs a "walk" clip on "…". Known clips: …` | The rig has no such locomotion clip; pass `clip` or use a kit character |
| `script[4] (pose): "glad" is not a pose of the "emotion" control of "…". Valid: neutral, sleep, happy, …` | Use a listed value (`toon describe`); every key of a `{ name: weight }` blend too |
| `script[2] (pose): "~half" is not a pose of the "view" control of "…". Valid: … use "half" and turn the actor round with its "flip"` | Body views are not mirrored by name: `flip` / `face` the actor (`~` angles exist for the kit's `head` control only) |
| warn `script[7] (walkTo): walkTo of "maya" (2–3.5 s) overlaps script[5] (1–3 s): …` | Two walks of one actor at once: the later takes over mid-walk. Start it when the first ends |
| `unknown bone "x". Known bones: …` | (characters) use a listed bone id |
| `parent "x" is not declared before this bone` | (characters) parents first in `skeleton` |

Every bad script action is reported (one error each, at its own `script[i]` path), so fix them all
before validating again. (`compileScene` itself throws one `SceneError` listing them all.)

## What validation does NOT catch

These pass `toon validate` and `toon debug` silently; check them yourself:

- **Staging mistakes**: actors facing away from whom they talk to, a character walking off the
  set, a gesture that ends before the line it accompanies, a camera that frames nobody. Only
  looking at frames catches these (the director's `check` catches many for staged episodes).
- **Tracks before their first key**: a key at 40 s also applies from 0 s.

## Debugging a wrong picture

- Wrong pose at time t → `toon render scene.json --time t -o f.svg`, then check the script
  entries active at t (start `at`, `duration`, `fadeIn/fadeOut`, `layer`). A clip on `layer: -1`
  is the base; higher layers override it while they play.
- Character frozen → no looping base clip (`idle`, `loop: true`, `layer: -1`).
- Feet sliding → a move done with `set`/tracks on `x` instead of `walkTo` (which matches the
  stride), or a non-walk clip used for travel.
- Somebody invisible → off camera (`camera` x/y/zoom), `opacity` 0, `scale` 0 from a pop track,
  or behind a layer with higher `z`.
- Lip sync missing → `say` needs `audio` + `lipsync` cues, inline `cues`, or `text` + `duration`.
