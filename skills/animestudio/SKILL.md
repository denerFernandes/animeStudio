---
name: animestudio
description: Start here to make cartoon animation with animeStudio (@anime-studio/* on npm). Covers installing the packages, the character → scene → frame → video pipeline, validating and debugging toon.json / scene.json / sequence.json documents with the `toon` CLI, and rendering a still, a whole MP4 without a browser, or a Remotion video. Use it whenever someone wants to render an animation video, write or fix a scene.json, or use animeStudio as a library; it points to the sibling skills for characters, sets, scripts and animation.
---

# animeStudio: using the engine

animeStudio is a **deterministic 2D / 2.5D cartoon animation engine** written in TypeScript.
Everything is data and every frame is a pure function:

```
pose = f(document, time)      // same document + same time → the same SVG, byte for byte
```

- A **character** (`*.toon.json`, `format: "toon"`) is a rig: SVG art on a skeleton with IK,
  physics, controls (emotions, look-at, visemes, views) and clips (idle, walk, wave…).
- A **scene** (`*.scene.json`, `format: "toon-scene"`) places actors, props and background layers
  and lists timed **script** actions (`play`, `walkTo`, `say`, `lookAt`, `camera`, `fx`…).
- A **sequence** (`*.sequence.json`, `format: "toon-sequence"`) strings scenes into shots with
  transitions.
- Rendering = `evaluateScene(scene, t)` → `frameToSVG(frame)` → rasterize. Because frames are
  pure, render them in any order and in parallel.

You are a **library user**: build documents and render them. Never patch the engine to get a
motion; if the engine cannot do something, say so (the engine owns behaviour).

## Sibling skills (read the one that matches the task)

| Task | Skill |
|---|---|
| Building or editing characters (`cartoonCharacter`, looks, hand-made rigs, SVG / PSD / ORA import) | `animestudio-characters` |
| Sets / backgrounds, props, lighting, camera work | `animestudio-sets` |
| Turning a story or script into scenes: dialogue, lip sync, shots, the director (`@anime-studio/director`) | `animestudio-script` |
| Motion: clips, walks, runs, gestures, holding objects, falls, timing | `animestudio-animation` |

This skill covers what all of them share: install, pipeline, validation, rendering.

## Install

Node.js 22+, ES modules. Install only what you need:

```bash
npm install @anime-studio/core @anime-studio/kit     # engine + ready-made TV-cartoon characters
npm install @anime-studio/rigid                     # rigid-body props (needed for prepareScene)
npm install -g @anime-studio/cli                    # the `toon` command (or: npx @anime-studio/cli …)
npm install @anime-studio/remotion remotion @remotion/media react   # only for Remotion renders
```

Run TypeScript with `npx tsx file.ts`. Inside the animeStudio repo itself, the workspace already
resolves `@anime-studio/*` to the sources and the CLI is `npx tsx packages/cli/src/bin.ts`.
Which package does what, and when to reach for each: [references/packages.md](references/packages.md).

## The pipeline

1. **Characters.** Prefer the kit: `cartoonCharacter(look)` turns a short look (build, skin, hair,
   clothes) into a full 2.5D rig with 12 drawn angles, ~15 emotions and ~50 clips. Save it as a
   `.toon.json` if a JSON scene or the CLI must load it. Details: `animestudio-characters`.
2. **Describe before you write.** `toon describe hero.toon.json` lists the real control values,
   clip names (with loop / stride) and channels. Never guess a clip or emotion name.
3. **Scene.** Write the `*.scene.json` (or build the same object in TS): size, fps, duration,
   `characters`, `layers`, `actors`, `props`, `script`. Essentials and the action catalogue:
   [references/scene-format.md](references/scene-format.md).
4. **Validate** with `toon validate` until it prints ✓, then **check** with `toon check` until it
   says `ok` (see below): it measures the frames — feet sliding, reaches stopping short, looks
   behind the back, speakers out of shot — and the scene's `checks.expect`.
5. **Look at frames** before rendering a video: `toon sheet` (a labelled contact sheet with face
   close-ups) and answer its rubric about the acting.
6. **Render** the video: browserless (frames → ffmpeg) or Remotion.

Runnable versions of every step are in [examples/](examples/) (run from anywhere with
`npx tsx <path>`; outputs go to `examples/out/`):

| File | What it shows |
|---|---|
| [examples/first-frame.ts](examples/first-frame.ts) | Two kit characters, `hello.scene.json` loaded, validated, one frame → SVG → PNG |
| [examples/hello.scene.json](examples/hello.scene.json) | A small valid scene: idle loops, `walkTo`, `lookAt`, `wave`, `say` with text, emotions, `fx`, a camera move |
| [examples/render-video.ts](examples/render-video.ts) | Whole MP4 from a scene **or** sequence: pooled frames, rsvg-convert, ffmpeg, audio mix; `--frames N` for a quick check |
| [examples/hello.sequence.json](examples/hello.sequence.json) | Three shots of the scene with a crossfade and an iris |
| [examples/remotion/](examples/remotion/) | `Root.tsx` + `index.ts`: the same scene as a Remotion `<Composition>` |

Run `first-frame.ts` first: it writes `out/maya.toon.json` and `out/kai.toon.json`, the files the
JSON examples reference.

## A first frame in code

```ts
import { evaluateScene, frameToSVG, validateScene } from "@anime-studio/core";
import { cartoonCharacter } from "@anime-studio/kit";
import { prepareScene } from "@anime-studio/rigid";

const maya = cartoonCharacter({ name: "Maya", build: "woman", female: true, skin: "#a8704f",
  hair: "puffs", hairColor: "#2a1b14", top: "jacket", topColor: "#ff6b5b",
  bottom: "pants", bottomColor: "#2f3a5c", shoes: "sneakers" });
const doc = { format: "toon-scene", version: 1, width: 1280, height: 720, fps: 30, duration: 3,
  characters: { maya: "maya.toon.json" },          // path only read by loaders; ignored when assets are given
  actors: [{ id: "maya", character: "maya", x: 640, y: 660, scale: 0.8 }],
  script: [
    { at: 0, actor: "maya", action: "play", clip: "idle", loop: true, layer: -1 },
    { at: 0.5, actor: "maya", action: "play", clip: "wave", duration: 2 },
  ] } as const;
const assets = { characters: { maya } };
const v = validateScene(doc, assets);              // with assets: the script is compiled and checked
if (!v.ok) throw new Error(v.issues.map((i) => `${i.path}: ${i.message}`).join("\n"));
const scene = await prepareScene(doc as any, assets);        // compileScene + rigid-body bake
const svg = frameToSVG(evaluateScene(scene, 1.2));            // standalone SVG string
// then: rsvg-convert -w 1280 frame.svg -o frame.png
```

## Validate and debug (do this every time)

```bash
toon validate my.scene.json            # schema → assets → full compile; every error has a JSON path
toon describe hero.toon.json           # the character's real controls, clips, anchors, channels
toon render my.scene.json --time 2.5 -o f.png   # one frame (rigid bodies simulated), SVG or PNG by extension
toon check my.scene.json [--no-hints] [--json]  # the animation measured: feet, reaches, looks, speakers, checks.expect
toon sheet my.scene.json -o sheet.png --rubric rubric.json   # contact sheet + yes/no acting rubric (look at it)
toon debug my.scene.json [--from s --to s]      # frame-by-frame library checks: NaN, broken refs, pops, jumps
toon doctor video.mp4 my.scene.json    # after a render: flickers / unpainted nodes (Remotion debug strip)
```

Fix every reported path; messages name the bad id and list the valid ones. The errors you will
meet, and what validation does **not** catch:
[references/validation-and-debugging.md](references/validation-and-debugging.md).

## Render

- **Still:** `toon render my.scene.json --time 2.5 -o f.png`, or in code
  `frameToSVG(evaluateScene(scene, t))` → `rsvg-convert -w <width> in.svg -o out.png`. Then actually
  look at the PNG.
- **Video without a browser:** `toon video my.scene.json -o out.mp4` (scenes and sequences; also
  `.webm`/`.mov` with `--transparent`, `.gif`, or a folder of PNG frames). Parallel workers, resvg,
  ffmpeg, the audio mixed with fades, loops and music ducked under speech. Needs ffmpeg. Details
  and the by-hand pipeline ([examples/render-video.ts](examples/render-video.ts)):
  [references/rendering.md](references/rendering.md).
- **Remotion:** `<Composition component={ToonComposition} {...toonMetadata(scene)}
  defaultProps={{ scene, assets }} />`; sequences use `ToonSequenceComposition`.
- **Lottie JSON:** `toon lottie my.toon.json --clip walk -o walk.json` (or a scene) for web and
  mobile players; no lighting, shading, filters or text — read the warnings
  ([references/rendering.md](references/rendering.md), section 7).

Pipelines, quality settings, sequences, Remotion setup and their pitfalls:
[references/rendering.md](references/rendering.md).

## Golden rules

1. **Never invent names.** Clips, emotions, views, fx types, actions and fields come from
   `toon describe`, `toon validate` messages or the docs. The format rejects unknown fields
   (`Unrecognized key`), and with the characters loaded an unknown **pose value**
   (`emotion: "glad"`), view or clip is an error listing the valid ones — `toon validate` reports
   every bad action at once.
2. **Validate with assets.** `validateScene(doc)` without assets only checks the schema; pass
   `{ characters, lipsync }` (or use `toon validate`, which loads them) to compile the script.
3. **Render with `prepareScene`** (`@anime-studio/rigid`), not bare `compileScene`, whenever props
   have a `body`; otherwise rigid bodies never move. It is harmless without bodies.
4. **Every actor gets a looping base clip**: `{ "action": "play", "clip": "idle", "loop": true,
   "layer": -1 }` at `at: 0`, or it freezes between actions.
5. **Prefer high-level actions over raw tracks**: `walkTo` (stride-matched, no sliding), `say`,
   `pose`, `lookAt`, `fall`/`getUp`, `camera` with `follow`/`frame`. Never fake a walk with `x`
   tracks or a fall with `rotation`.
6. **Tracks hold their first key before it.** Give every channel you change later an explicit
   value at `t = 0`.
7. **One `walkTo` at a time per actor.** A second one takes over the first from where the actor
   is (no error is raised), which is rarely what you meant.
8. **Coordinates**: px, y down, degrees clockwise, seconds. Actor `x, y` is the point between the
   feet on the ground; a character faces right unless `flip: true`.
9. **Look before you ship.** Render stills at the key beats and open them; then render the video.
   A short `--frames` run proves the whole pipeline before a long encode.
10. **Rasterize with PNG frames and CRF ≈ 14**; JPEG rings round cartoon lines.

## Documentation (exhaustive references)

- Format: https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md
- API: https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md
- AI authoring guide: https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md
- Director: https://github.com/denerFernandes/animeStudio/blob/master/docs/DIRECTOR.md
- JSON Schemas: `toon schema --out schemas` (point `"$schema"` at them for editor completion)
