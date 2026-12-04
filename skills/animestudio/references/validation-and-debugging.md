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
4. Render stills at the key beats and look at them (see `rendering.md`).
5. After a Remotion render: `toon doctor video.mp4 doc.json` finds A→B→A flickers and, for a
   `debug` render, which nodes the browser failed to paint. Flickers with stable library output
   are capture glitches: re-render those frames.

In code: `validateToon(doc)`, `validateScene(doc, assets)`, `validateSequence(doc)` return
`{ ok, value?, issues: [{ path, message, severity }] }`; `parseToon` / `parseScene` throw one
error listing all issues. `validateScene` **without assets checks only the schema** — pass
`{ characters, lipsync }` to compile the script too.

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
