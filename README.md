<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
    <img src="docs/images/logo.svg" alt="animeStudio" width="460">
  </picture>
</h1>

<p align="center">
  <a href="https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml"><img src="https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://www.npmjs.com/package/@anime-studio/core"><img src="https://img.shields.io/npm/v/@anime-studio/core" alt="npm"></a>
  <a href="https://github.com/denerFernandes/animeStudio/releases/latest"><img src="https://img.shields.io/github/v/release/denerFernandes/animeStudio" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" alt="Pull requests welcome"></a>
</p>

<p align="center">
  <a href="https://youtu.be/u-Oc9embCUc">
    <img src="examples/promo-0.4/poster-play.jpg" alt="animeStudio promo on YouTube — click to play (53 s)" width="720">
  </a>
  <br>
  <sub>▶ <a href="https://youtu.be/u-Oc9embCUc">Watch the 53-second promo on YouTube</a> — made entirely with animeStudio, from an anime clash to a creature parade (<a href="examples/promo-0.4">source</a>, <a href="https://github.com/denerFernandes/animeStudio/releases/download/v0.4.0/animestudio-promo-0.4.mp4">mp4</a>). The first promo is <a href="https://www.youtube.com/watch?v=Drc0mmkj6pA">on YouTube</a> too.</sub>
</p>

A deterministic **2D cartoon animation engine** for the web. Characters are SVG art bound to
skeletons with IK, weighted secondary physics, squash & stretch, controls (emotions, look-at,
lip sync) and clips. Scenes add actors, props with rigid-body physics, camera moves and a
script. Everything renders to SVG and plugs straight into **Remotion** to produce full videos.

```
pose = f(document, time)   // every frame is a pure function → parallel, out-of-order rendering is safe
```

## The library and the desktop app

animeStudio is two things, and each works without the other:

| | **The library** | **animeStudio Desktop** |
|---|---|---|
| What it is | The engine itself: the `@anime-studio/*` packages on npm and the `toon` command line | A visual editor for whole productions: a native app for macOS, Windows and Linux |
| How you work | In code, in JSON files, in a Remotion project or through an AI agent | In a window: cast, character rigs, sets, scenes, episodes and video export |
| Needs the other | No. Nothing in the library depends on the app | It is built on the library, and its projects are the library's own files |
| Start here | [Install](#install) · [Documentation](https://denerfernandes.github.io/animeStudio/) | [Download](#download) · [Guide](docs/DESKTOP.md) |

<p align="center">
  <a href="#animestudio-desktop">
    <img src="examples/desktop-demo/poster.jpg" alt="animeStudio Desktop: the scene editor with a bus stop scene open — the stage, the actors and the timeline of actions" width="820">
  </a>
  <br>
  <sub>animeStudio Desktop, the scene editor. <a href="examples/desktop-demo/animestudio-desktop.mp4">▶ Watch the demo (under three minutes)</a> · <a href="#download">Download</a></sub>
</p>

A project made in the app is a folder of plain `toon.json`, `scene.json` and `sequence.json`
documents: `toon video` and Remotion render them as they are, and documents written by code or by
an agent open in the app.

**Documentation:** [denerfernandes.github.io/animeStudio](https://denerfernandes.github.io/animeStudio/) — the guides, the API
reference of every package, the agent skills and a gallery of runnable examples.

**Changelog:** [CHANGELOG.md](CHANGELOG.md) — what changed in every version.

## animeStudio Desktop

▶ **[Watch the demo](examples/desktop-demo/animestudio-desktop.mp4)** — under three minutes through the app with "The Queue", a city short made in it: the cast, the sets, a scene staged, a gesture and an emotion added on the timeline, the episode and its export, then how the library, its agent skills and the app go together (the app with an agent, or everything by hand). It is the app's own UI, recorded with a script ([source](examples/desktop-demo)).

animeStudio Desktop is a visual editor for whole productions (Tauri 2: macOS, Windows, Linux): a
project folder holding the cast, the sets, the scenes and the episodes, edited with the same
engine that renders them.

- **Cast**: build characters from a look (cartoon, anime, animals, birds, blobs, living props),
  randomize, restyle and rebuild the rig, or import a `toon.json`; preview every clip.
- **Character**: the rig editor — bones, parts, clips on a keyframe timeline with curves, onion
  skin, a pose library.
- **Sets**: reusable locations from templates, layers and props placed on the stage, a parallax
  preview.
- **Scenes**: actors, props and the camera placed on the stage; the actions on a timeline (walks,
  lines with lip sync, look-ats, emotions, camera moves), played live.
- **Sequence**: episodes cut from the scenes — trim, split, duplicate, transitions.
- **Export**: MP4, WebM, MOV, GIF or PNG frames with the audio mixed in (video needs
  [ffmpeg](https://ffmpeg.org/download.html) on the machine), and the whole project as one
  `.animestudio` archive to back up, move or share.
- Undo per document, autosave, project-wide validation, a command palette (`Ctrl/Cmd+K`), light
  and dark themes. Every document is a plain engine file the CLI and Remotion use directly.

### Download

Get the installer for your system from the
**[latest release](https://github.com/denerFernandes/animeStudio/releases/latest)**:

| System | File |
|---|---|
| macOS, Apple silicon (M1 and later) | `animeStudio_<version>_aarch64.dmg` |
| macOS, Intel | `animeStudio_<version>_x64.dmg` |
| Windows 10/11, 64-bit | `animeStudio_<version>_x64-setup.exe` (or the `.msi`) |
| Linux, x86-64 | `animeStudio_<version>_amd64.AppImage`, `.deb` or `.rpm` |

The builds are not signed with an Apple or Microsoft certificate, so the system warns the first
time:

- **macOS**: drag animeStudio to Applications, then right-click it and choose **Open** (on macOS 15
  and later: **System Settings → Privacy & Security → Open Anyway**). If macOS says the app "is
  damaged", run `xattr -dr com.apple.quarantine /Applications/animeStudio.app`.
- **Windows**: on "Windows protected your PC", click **More info**, then **Run anyway**.
- **Linux**: `chmod +x animeStudio_*_amd64.AppImage` and run it (some distributions need
  `libfuse2`), or install the `.deb` / `.rpm`.

From source: `pnpm --dir apps/desktop tauri:dev` (needs [Rust](https://rustup.rs)), or
`pnpm --dir apps/desktop dev` for the same UI in a browser (files in memory, the sample project
included). See the [guide](docs/DESKTOP.md).

## The library

The engine is a set of npm packages under `@anime-studio`, with the `toon` command line. It runs
in Node.js and in the browser with no app and no window, and it is what the desktop app itself is
built on:

```bash
npm install @anime-studio/core @anime-studio/kit   # the engine and ready-made characters
npm install -g @anime-studio/cli                   # toon validate, render, video
```

The rest of this page is about the library: what it does ([Highlights](#highlights)), every
package ([Install](#install)), and how to use it from [Remotion](#using-it-in-a-remotion-project),
from [code](#using-the-core-directly) and from the [command line](#cli).

## Short film

<p align="center">
  <a href="https://youtu.be/uuXYDwaCGdM">
    <img src="examples/story-0.5/poster-play.jpg" alt="Out of Line, an animeStudio short film — click to play (3 min)" width="720">
  </a>
  <br>
  <sub>▶ <a href="https://youtu.be/uuXYDwaCGdM">Watch "Out of Line" on YouTube</a> (3 min): a doodle girl chases her dog through the worlds of the engine, and every world redraws her in its own style. Animals, every build, runs, sneaks, falls, held props, physics, rain, fire and magic; dialogue in voices and speech balloons, lip synced from the voices' timings; voices, score and sound effects generated with ElevenLabs (<a href="examples/story-0.5/eleven.ts">eleven.ts</a>, cached; the synthesized score in <code>sound.ts</code> is the offline fallback). Everything else is made with animeStudio (<a href="examples/story-0.5">source</a>, <a href="examples/story-0.5/animestudio-story.mp4">mp4</a>, <code>pnpm story:0.5</code>).</sub>
</p>

## Highlights

<p align="center">
  <img src="docs/images/animals-0.5.1.jpg" alt="The ten animal species of the kit: dog, cat, fox, horse, hog, rabbit, bear, sheep, mouse and dragon" width="410">
  <img src="docs/images/anime-and-chibi.jpg" alt="The same four characters in the anime and chibi styles, from the front, in three-quarter view and from the side" width="410">
</p>

- **Open JSON format** (`*.toon.json`, `*.scene.json`) — written by humans, code or AI, validated
  with precise, actionable errors. See [docs/FORMAT.md](docs/FORMAT.md).
- **Both cartoon styles**: rigid cut-out parts (flat paper cut-out style) and bending limbs (skinned paths,
  procedural rubber-hose limbs), mixable in one character.
- **Deformers and driven keys**: warp whole drawings — a free-form lattice (a head turned without a
  new drawing), bend, bulge/pinch, squash/taper, a curve carrying a one-piece tail along its bones —
  and correctives driven by bones (an elbow's angle swelling the bicep), as plain SVG paths.
- **Checks the animation, not just the JSON**: `toon check` measures every frame — feet skating on
  the floor, hands stopping short of what they reach for, looks behind the back, speakers out of
  shot — and verifies expectations written from the script (`contact`, `facing`, `holding`,
  Allen's relations between actions), each finding with its span, the measured value and the
  action to fix; appeal hints flag dead starts, missing anticipation and twinned arms. `toon sheet`
  makes a labelled contact sheet and a yes/no acting rubric for a vision model.
- **Fluid by default**: smooth monotone splines between keys, eased cross-fades between clips,
  accelerate/decelerate locomotion, smooth look-at transitions, cross-faded morph mouths.
- **Cartoon timing**: characters on twos (or threes) over a smooth camera, per-actor overrides,
  moving holds so a held pose never freezes, smears (fast moves stretched along their path,
  swinging limbs drawn as multiples), arcs (a reaching hand travels along an arc) and line boil
  (outlines that wobble every two frames, like pencil) — `animation` in the scene; in the director,
  anticipation and settle (`animation.anticipation`: leans into walks, landing squashes, limb
  overshoots), life (`animation.life`: blinks on head turns, saccades, head nods on stressed words —
  blinks and eye darts keep their rhythm across cuts, on the film's clock, with or without dialogue),
  arcs on IK moves (`animation.arcs`) and takes / double takes (`take`).
- **Readable lettering**: text in the art of a rig or a prop reads the right way round when the
  drawing is mirrored — a bus driving left keeps its route number, a character facing left the
  words on their sign.
- **Doors and vehicles that stop** (director): someone goes into a cabin, a house or a bus and is
  gone (`exit … through`), and comes out of it again (`enter … from`), the door opening for them
  and closing behind them; a vehicle pulls in, brakes and stands at a place, then pulls away
  (`vehicle` with `stop` / `until` / `from`), its wheels keeping to the road all the way.
- **Anime timing and compositing**: timing keyed inside a shot (ones for the action, threes for a
  hold), held keys for pose-to-pose motion, afterimages trailing a dash, squash and stretch or smears
  at chosen moments, silhouette / inverted / posterized impact frames, looping and sliding
  backgrounds for hold-and-slide runs, and blend modes, blur and glow, clips and masks on any layer,
  prop or actor — all of which render the same in `toon video` and the browser.
- **Personality walks**: sneak, strut, tired, march and scared run for every kit character — built
  from one gait with knee lift, crouch, tiptoe, hip sway, overlapping head lag, arm styles, slump,
  dragged feet and a double bounce (the sneak a classic cartoon creep: crouched and leaning in, big
  slow steps set down toe first and rolled flat, the knee held high at the top, hands up in front
  of the chest), each with a stride measured from its planted feet (no sliding).
- **Knock-downs**: a `fall` action that throws a character back on a ballistic arc (or trips it
  where it stands) — the hips landing first, the shoulders and head slapping down, one bounce, a
  settle — with the back resting exactly on the floor from any view and facing, a big head lifted
  off it by the neck, the kit's flung limbs (`knocked`) and K.O. pose (`down`), and `getUp` back
  on its feet — sitting up about the hips into a crouch, then standing (`rise`).
- **Cartoon runs**: flight between the steps, the hips lowest at mid-stance, the heel kicked up
  behind and the knee driven through, feet landing flat and rolling onto the ball to push off, and
  runner's arms designed in 3D (pumping from hip to chest, the elbow bent, each hand on its own
  side in every view the kit draws); the scared run is its own panic sprint, the arms flung up and
  out with open hands; in a skirt the runs are cut to the cloth. `walkTo` matches the steps to a
  2.5D rig's view (up to 1.3× the clip's rate), so planted feet stay put in three-quarter views too.
- **Skeleton**: forward kinematics, two-bone and FABRIK IK, rotation limits, local
  (non-inherited) squash & stretch.
- **Physics**: baked spring chains and jiggles with per-bone mass (ears, tails, hair), props hung
  from the hand that swing with the walk (a bag, a bucket, a lantern), plus deterministic Rapier
  rigid bodies for props that collide with characters.
- **Cartoon FX**: surprise strokes, "!", "?", sweat drops, sparkles, dust puffs, hearts, "zzz",
  anger veins, impact bursts, gloom lines and comic speech balloons (say, think, shout) that follow, flip and scale with characters; big anime
  FX (fire, smoke, water splash, explosion, energy beam, magic circle, shockwave, lightning).
- **Particles**: deterministic emitters (any frame computes on its own) for dust trails, sparks,
  debris, rain, snow, falling leaves, confetti, smoke and bubbles, attached to a character or a prop,
  left in the world or fixed to the screen.
- **Cinematic camera**: moves and curved paths, follow with dead zone and look-ahead, automatic
  framing, punch-in zooms, handheld drift, vertigo dolly zoom, depth of field with rack focus,
  motion blur, scene bounds, shakes and parallax layers.
- **Shots & transitions**: sequences of scenes with cuts, crossfades, fades, cartoon irises,
  wipes and flashes (`*.sequence.json`), also available inside a scene.
- **Ground surfaces**: characters walk on curved, sloped ground with feet adapting to the slope;
  rigid bodies collide with it.
- **Lighting**: point and directional lights with additive glow, ambient darkness that lights
  cut through, automatic cel shading on characters (shadow + rim light that follow the pose),
  color grading and vignette — all animatable, all plain SVG.
- **Characters from volumes**: heads, hair and clothes modelled as simple 3D volumes and drawn
  flat at any angle — turnarounds that always match, cel shading from the volume and coloured
  lines. A TV-cartoon human builder (`cartoonCharacter`) turns through in-between drawings, with
  follow-through and hand-drawn timing (anticipation, overshoot); the whole body acts — the weight
  shifts onto a leg, the spine curves, the head counters, hair and skirts trail —, the default look
  is a broad cartoon (big head and hands, elastic faces; `style: "modern"` for a natural figure) and
  its arms are posed in 3D and kept
  out of the head, and off it in the picture from every angle — raised arms go up beside the head
  for any proportions, big hair included.
- **Animals, creatures and living props**: `animalCharacter` builds a four-legged animal from a
  description (dog, cat, fox, horse, hog, rabbit, bear, sheep, mouse, or an original dragon), drawn
  as clean cartoon shapes with a head of its own per species, built from ribcage, pelvis and head masses with legs that bend the right way, in profile, three-quarter,
  front and back views, with real gaits — a lateral-sequence walk, a diagonal trot, a gallop with a suspension — and its feet
  planted under `walkTo`; `birdCharacter` (walk, hop, flap, fly, peck), `blobCharacter` (a jelly
  monster that hops), both with an optional robot trim (`robot`: LED eyes, antenna, bolted plates, piston legs), and `livingPropCharacter` (a talking teapot, mug, lamp, box or can). All take
  the same emotions, lip sync, `walkTo` and director as the human cast.
- **Anime characters**: `style: "anime"` — six to seven heads tall, tall round eyes (a tapered lash
  line, an iris under the lid with a deep pupil and a glow, two shines, no outline round the eye), a
  face with an outline of its own from every angle, anime emotions (spiral, `><`, sparkle and dot
  eyes, tears, blush, a sweat drop, an anger vein); `style: "chibi"` — the same drawing with a big
  round head on a small body — and a chibi switch at runtime.
- **Hair lock by lock**, in every style: 24 haircuts drawn as tapered locks over the volume of the
  hair, each with its own line and shadow, from the front, the sides and the back; hats, veils and
  tails fit them.
- **Lip sync**: Preston Blair visemes from Rhubarb (any language via its phonetic recognizer),
  TTS timestamps, text + audio alignment, text only, or audio amplitude; Japanese vowel mouths
  (a i u e o n) with cues straight from romaji or kana.
- **Visual editor**: rig bones over your art, animate by dragging bones and IK handles,
  keyframe timeline with smooth/eased keys, a curve editor (every ease, stepped keys, bezier
  handles), a pose library with copy / paste, onion skin, undo/redo, live validation — and a scene
  dopesheet: a scene's script as blocks to retime, add and edit, with audio waveforms and the
  engine's preview.
- **Import and export**: characters from layered SVG, Photoshop (`.psd` / `.psb`) and OpenRaster
  (`.ora`, Krita / GIMP) drawings by layer names; characters and scenes out as Lottie JSON.
- **Remotion** adapter, React renderer, SVG string renderer, CLI and a live playground.

## Repository

| Path | Description |
|---|---|
| [`packages/core`](packages/core) | Format schemas, validation, rig, animation, IK, physics, scenes, render tree |
| [`packages/react`](packages/react) | `<ToonFrame>`, `<ToonScene>` React SVG renderer |
| [`packages/remotion`](packages/remotion) | `<ToonComposition>` and `toonMetadata()` for Remotion |
| [`packages/rigid`](packages/rigid) | Deterministic Rapier rigid bodies (`prepareScene`, `bakeRigidBodies`) |
| [`packages/lipsync`](packages/lipsync) | Lip sync helpers; `/node` adds WAV decoding and Rhubarb |
| [`packages/import-svg`](packages/import-svg) | Layered SVG drawing → character, by naming convention |
| [`packages/import-psd`](packages/import-psd) | Layered PSD / PSB / ORA drawing → character with embedded PNG art, same convention |
| [`packages/lottie`](packages/lottie) | Characters and scenes → Lottie (bodymovin) JSON |
| [`packages/cli`](packages/cli) | `toon` command line |
| [`apps/editor`](apps/editor) | Visual editor: rig bones, edit parts, animate clips on a keyframe timeline and curves, pose library, scene dopesheet ([guide](docs/EDITOR.md)) |
| [`apps/desktop`](apps/desktop) | animeStudio Desktop: a Tauri app over whole projects — cast, character editor, sets, scenes, sequences, video export, archives ([guide](docs/DESKTOP.md)) |
| [`apps/playground`](apps/playground) | Live preview: clips, emotions, say, look-at, skeleton overlay |
| [`apps/video`](apps/video) | Remotion project rendering the examples |
| [`examples`](examples) | "Pip" character (authored in code), the "hello" scene and the [feature promo](examples/promo) |
| [`schemas`](schemas) | Generated JSON Schemas |
| [`docs`](docs) | Format specification and guides |

## Install

animeStudio is published on npm as a set of packages under `@anime-studio` (ES modules with
TypeScript types, Node.js 22+ or any modern bundler). Install the ones you need:

```bash
npm install @anime-studio/core @anime-studio/kit     # the engine and ready-made characters
npm install @anime-studio/rigid                     # rigid-body physics for props
npm install @anime-studio/remotion remotion @remotion/media react   # render videos with Remotion
npm install -g @anime-studio/cli                    # the `toon` command line
```

| Package | What it is |
|---|---|
| [`@anime-studio/core`](https://www.npmjs.com/package/@anime-studio/core) | Formats and validation, rigs, poses, scenes, camera, lighting, FX, SVG rendering |
| [`@anime-studio/kit`](https://www.npmjs.com/package/@anime-studio/kit) | `cartoonCharacter` from a description, walks, runs, gestures, knock-downs; animals, birds, creatures and living props |
| [`@anime-studio/director`](https://www.npmjs.com/package/@anime-studio/director) | Stages whole episodes from a staging, timed lines and a kit |
| [`@anime-studio/rigid`](https://www.npmjs.com/package/@anime-studio/rigid) | Deterministic rigid bodies (Rapier) |
| [`@anime-studio/lipsync`](https://www.npmjs.com/package/@anime-studio/lipsync) | Lip sync from Rhubarb, TTS timestamps, text and audio |
| [`@anime-studio/import-svg`](https://www.npmjs.com/package/@anime-studio/import-svg) | An SVG drawing → a character document |
| [`@anime-studio/import-psd`](https://www.npmjs.com/package/@anime-studio/import-psd) | A Photoshop or OpenRaster (Krita, GIMP) drawing → a character document |
| [`@anime-studio/lottie`](https://www.npmjs.com/package/@anime-studio/lottie) | Characters and scenes → Lottie JSON |
| [`@anime-studio/react`](https://www.npmjs.com/package/@anime-studio/react) | React components (`ToonScene`, `ToonFrame`) |
| [`@anime-studio/remotion`](https://www.npmjs.com/package/@anime-studio/remotion) | Remotion compositions for scenes and sequences |
| [`@anime-studio/cli`](https://www.npmjs.com/package/@anime-studio/cli) | The `toon` CLI (`npx @anime-studio/cli --help`) |

A first frame, in Node:

```ts
import { writeFileSync } from "node:fs";
import { compileScene, evaluateScene, frameToSVG } from "@anime-studio/core";
import { cartoonCharacter } from "@anime-studio/kit";

const maya = cartoonCharacter({
  name: "Maya", build: "woman", female: true, skin: "#a8704f",
  hair: "puffs", hairColor: "#2a1b14", top: "jacket", topColor: "#ff6b5b",
  bottom: "pants", bottomColor: "#2f3a5c", shoes: "sneakers", shoeColor: "#f4f1ea",
});
const scene = compileScene({
  format: "toon-scene", version: 1, width: 1280, height: 720, fps: 30, duration: 3,
  characters: { maya: "maya.toon.json" },
  actors: [{ id: "maya", character: "maya", x: 640, y: 680 }],
  script: [{ at: 0, actor: "maya", action: "play", clip: "wave" }],
}, { characters: { maya } });
writeFileSync("frame.svg", frameToSVG(evaluateScene(scene, 1.2)));   // Maya mid-wave
```

A whole video, without a browser: save the scene as `my.scene.json` (character paths are relative
to it), then

```bash
npx @anime-studio/cli video my.scene.json -o my.mp4     # also .webm, .mov, .gif or a folder of PNGs
```

The CLI renders frames in parallel worker threads with resvg and encodes them with
[ffmpeg](https://ffmpeg.org) (install it: `brew install ffmpeg`, `apt install ffmpeg`), mixing the
scene's voices, effects and music: fades, loops and music that dips under the dialogue (`duck`).

## Agent skills

animeStudio ships [Agent Skills](skills) that teach an AI agent (Claude Code and other agents that
read `SKILL.md`) to make cartoons with the library — every example in them runs and is checked:

| Skill | Use it to |
|---|---|
| [`animestudio`](skills/animestudio/SKILL.md) | Start here: install, the pipeline, validate and debug documents, render frames and videos |
| [`animestudio-characters`](skills/animestudio-characters/SKILL.md) | Design a cast: `cartoonCharacter` looks and styles, turnarounds, custom rigs, SVG import |
| [`animestudio-sets`](skills/animestudio-sets/SKILL.md) | Build sets (cenários): layers, props, rigid bodies, lighting, camera, FX |
| [`animestudio-script`](skills/animestudio-script/SKILL.md) | Turn a story into a script (roteiro), shots and scenes, dialogue and lip sync, the director |
| [`animestudio-animation`](skills/animestudio-animation/SKILL.md) | Make characters act: clips, walks and runs, gestures, emotions, holding props, falls, timing |

Install them in one of these ways:

```bash
# Claude Code plugin (from this repository)
claude plugin marketplace add denerFernandes/animeStudio
claude plugin install anime-studio@anime-studio

# Or copy them into ~/.claude/skills with the toon CLI (--project for ./.claude/skills)
npx @anime-studio/cli skills install

# Or with the skills CLI, for any agent that reads SKILL.md
npx skills add denerFernandes/animeStudio
```

Inside Claude Code the plugin is also `/plugin marketplace add denerFernandes/animeStudio`, then
`/plugin install anime-studio@anime-studio`. Start a new session afterwards; the skills load when a
request matches them (for example "make a 10-second cartoon of two friends at a bus stop").

## Quick start (from source)

```bash
pnpm install
pnpm test                 # unit tests
pnpm examples             # rebuild example JSON, audio (macOS `say`) and lip sync cues
pnpm --dir apps/editor dev
pnpm --dir apps/playground dev
pnpm --dir apps/video studio
pnpm --dir apps/video exec remotion render Hello ../../out/hello.mp4
```

Picture quality: `apps/video/remotion.config.ts` captures frames as PNG (JPEG rings round a cartoon's
hard black lines and flat colours) and encodes at CRF 14 with x264's slow preset — near lossless.
For the sharpest upload render at `--scale 2` (3840 × 2160): the compositions' `raster` path draws at
the device pixel ratio, and video sites give a 4K upload a far higher bitrate than a 1080p one.

## Feature promo

[`examples/promo-0.4`](examples/promo-0.4) is the 0.4 promo (1920 × 1080, 53 s): sixteen shots cut on
the music's beats (`beats.ts` finds the tempo and the downbeat of the track with ffmpeg), from an
anime clash with afterimages and a silhouette impact frame to the anime faces and chibi, walks and
falls, lip sync, props in hand, rigid bodies, the effects library, the creature parade, deformers,
compositing, `toon video`, the tools and the end card. `pnpm promo:0.4` renders it with `renderVideo`.

[`examples/motion-0.7`](examples/motion-0.7) is a 30-second video of the motion-quality work
([mp4](examples/motion-0.7/motion.mp4)): foot locking shown as the same slow dog walk before and
after, with a print left where each paw comes down; spring easing next to a plain `easeOut`; and
`toon check` catching a dog that turns round mid-walk, its real report on screen.
`npx tsx examples/motion-0.7/build.ts video` renders it.

[`examples/promo`](examples/promo) is the first promo, a 16:9 promo (1920 × 1080, 29 s) of the engine's main features,
one shot each: characters built from a short description (`cartoonCharacter`) turning through their
drawn angles, emotions and lip sync from an ElevenLabs voice's timestamps, personality walks, rigid
bodies and cartoon FX (a punch, a K.O.), lighting with cel shading and a camera push-in, and the end
card. Every shot is a plain scene document written in TypeScript (`shots.ts`); it renders without a
browser (`frameToSVG` → `rsvg-convert` → ffmpeg):

```bash
pnpm promo                                          # examples/promo/animestudio-promo.mp4 (needs rsvg-convert, ffmpeg, ImageMagick)
npx tsx examples/promo/render.ts preview 2:2.6,4:3  # contact sheet of shot:time frames
npx tsx examples/promo/sound.ts                     # voice, effects and music (cached in audio/; ELEVENLABS_API_SECRET in .env.test)
```

[`examples/whats-new-0.3`](examples/whats-new-0.3) is the same kind of video for a release: what
changed in 0.3, with the promo's cast, sets and sounds. It writes a scene per shot and a sequence,
and renders them with `toon video`'s `renderVideo`, one music track carried across the shots with
`sound.from` (`pnpm whats-new` → `examples/whats-new-0.3/whats-new.mp4`;
`npx tsx examples/whats-new-0.3/build.ts preview 1.5,9,16.8` for a contact sheet).
[`examples/whats-new`](examples/whats-new) is 0.2's.

## Using it in a Remotion project

```tsx
import { ToonComposition, toonMetadata } from "@anime-studio/remotion";
import scene from "./my.scene.json";
import pip from "./pip.toon.json";

export const Root = () => (
  <Composition
    id="MyScene"
    component={ToonComposition}
    {...toonMetadata(scene)}
    defaultProps={{ scene, assets: { characters: { pip }, lipsync: {} } }}
  />
);
```

Audio paths in a scene resolve with `staticFile()` by default (`resolveAudio` to customize).

## Using the core directly

```ts
import { compileScene, evaluateScene, frameToSVG } from "@anime-studio/core";

const scene = compileScene(sceneDoc, { characters: { pip } });
const svg = frameToSVG(evaluateScene(scene, 2.5)); // frame at t = 2.5 s
```

## CLI

```bash
toon validate examples/scenes/hello.scene.json       # schema first, then assets; every file reported, exit 1 on errors
toon --help                                          # usage (exit 0)
toon describe examples/characters/pip.toon.json      # what can be animated — paste into AI prompts
toon lipsync line.wav --text "Hello there!" -o line.cues.json
toon lipsync fala.wav --lang pt -o fala.cues.json   # Rhubarb phonetic recognizer
toon import-svg drawing.svg --name hero -o hero.toon.json
toon import hero.psd --name hero -o hero.toon.json   # also .psb, .ora (Krita: save as .ora or .psd) and .svg
toon lottie examples/characters/pip.toon.json --clip walk -o pip-walk.json   # one clip as Lottie JSON
toon lottie examples/scenes/hello.scene.json --to 4 --fps 30 -o hello.json   # a scene (rigid bodies simulated)
toon render examples/scenes/hello.scene.json --time 3 -o frame.svg   # rigid bodies simulated, like a video render
toon render examples/scenes/hello.scene.json --time 3 -o frame.png   # the same frame as a PNG (resvg)
toon video examples/scenes/hello.scene.json -o hello.mp4             # the whole video with its audio mix, no browser (needs ffmpeg)
toon video my.sequence.json -o clip.webm --transparent --width 1280  # also .mov (ProRes), .gif, or a folder of PNG frames
toon schema --out schemas
toon check my.scene.json                            # the animation measured: feet sliding, reaches missing, checks.expect…
toon check my.sequence.json --no-hints --json       # every scene of a film, as JSON (exit 1 on errors)
toon sheet my.scene.json -o sheet.png --rubric rubric.json   # contact sheet + yes/no rubric for a vision model
toon debug my.sequence.json                         # library-side diagnostics (refs, ids, pops…)
toon doctor out/video.mp4 my.sequence.json          # flickers / unpainted nodes in a render
```

(Inside this repo: `npx tsx packages/cli/src/bin.ts <command>`.)

## Lip sync setup

Install [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync/releases) and put
`rhubarb` on your PATH (or `~/.local/bin`, or set `RHUBARB_PATH`). Without it, lip sync falls back
to aligning the dialog text to the audio.

## Debugging renders

Render with `debug` (prop of `<ToonComposition>` / `<ToonSequenceComposition>`) to add an
instrumentation strip: every element paints a small colored sentinel inside its own content and
each frame carries a barcode with its index. `toon doctor video.mp4 doc.json` then reports
flickers, whether the library output changed at those frames, and exactly which elements the
browser failed to paint in which frames. Sentinels of transparent (opacity < 0.6) or strongly
blurred (≥ 2px) elements cannot be verified and are counted as skipped instead of reported (a
boiled element's sentinel is drawn outside its boil, so it is still verified).
Flickers with stable library output are browser capture glitches; they are usually
nondeterministic, so re-rendering the reported frames fixes them.

`toon check doc.json` checks the animation itself on the evaluated frames (FORMAT §3.11): feet
sliding on the floor, reaches that stop short, looks behind the back, speakers out of shot, the
scene's `checks.expect`, and appeal hints — each finding with its span, measured value, limit and
the path of the action to repair. `pnpm bench:check` runs it over fixed cases
(`scripts/check-bench`) and fails on a regression; `--prompts` / `--dir` score scenes an agent
wrote from the same prompts (pass@1, pass@k).

`toon debug doc.json` runs library-side checks without rendering: invalid numbers, broken
references, duplicate ids, nodes present for a single frame, camera/position jumps.

While rendering, the Remotion components mount a fresh SVG tree for every frame (in-place updates
occasionally left elements unpainted in Chrome's capture next to blurred layers).

## Rendering notes

`toon video` (and `renderVideo` from `@anime-studio/cli`) is the simplest path to a finished file:
every frame is a pure function of time, rasterised by resvg in worker threads and piped to ffmpeg
in order, so there is no browser to tear or skip a frame. A 1080p frame takes about 10–40 ms of
CPU time per worker, plus the encoder. Remotion is the way to go when the cartoon is part of a larger
React video.

On some macOS setups Remotion's bundled headless Chrome crashes at GPU initialization
("Navigation failed because browser has disconnected"). `apps/video/remotion.config.ts` therefore
uses a system Chrome when present, or the browser in `REMOTION_BROWSER`.

## Documentation

The [documentation site](https://denerfernandes.github.io/animeStudio/) gathers these pages, the API
reference generated from the sources and a gallery of the examples; `pnpm run docs` builds it locally
into `site/`.

- [Format specification](docs/FORMAT.md)
- [API reference](docs/API.md)
- [Authoring guide for AI agents](docs/AI_GUIDE.md)
- [Director: staging whole episodes](docs/DIRECTOR.md)
- [Editor guide](docs/EDITOR.md)
- [animeStudio Desktop](docs/DESKTOP.md)
- [Architecture & roadmap](PLAN.md)
- [Changelog](CHANGELOG.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, principles, tests and pull requests. In short,
documentation is part of every change: new functions go in [docs/API.md](docs/API.md), new
format fields, channels and actions in [docs/FORMAT.md](docs/FORMAT.md). A test
(`packages/core/test/docs.test.ts`) fails when a public export is missing from the API reference.

Every pull request runs the CI (typecheck, tests, schemas up to date) and is reviewed before it is
merged into `master`. Please read the [code of conduct](CODE_OF_CONDUCT.md); report security issues
privately as described in [SECURITY.md](SECURITY.md). Questions and ideas are welcome in
[Discussions](https://github.com/denerFernandes/animeStudio/discussions).

## Assets and licences

- **Code**: the whole repository's code is MIT licensed (see [License](#license)).
- **Example voices and sounds** were generated for this project, not taken from elsewhere:
  - `examples/scenes/audio/*.wav` — the hello scene's three lines, spoken by macOS's `say`
    text-to-speech and converted with ffmpeg by `pnpm examples` (see
    [`examples/build.ts`](examples/build.ts); the `*.cues.json` next to them are lip sync cues
    computed from those files).
  - `examples/promo/audio/*.mp3` — Maya's line, the effects and the music bed of the promo
    (also used by `examples/whats-new`), generated with the ElevenLabs text-to-speech and
    sound-generation APIs from the voice and prompts listed in
    [`examples/promo/sound.ts`](examples/promo/sound.ts). The terms of those services apply to
    their output; see them (and `sound.ts`) before reusing these files outside the project.
  - `examples/desktop-demo/project/audio/*.mp3` — the sound effects and the music of "The
    Queue", generated with the ElevenLabs sound-generation and music APIs from the prompts in
    [`examples/desktop-demo/story/sound.ts`](examples/desktop-demo/story/sound.ts), and
    `examples/desktop-demo/audio/` — the demo video's narration, from the ElevenLabs
    text-to-speech API. The same terms apply.
- **What you render is your responsibility**: animeStudio draws whatever characters, voices and
  music you give it. Make sure you have the rights to the characters, voices (real people's
  voices included), music and other material in your scenes, and to publish the videos you make.

## License

[MIT](LICENSE) © 2026 Dener Fernandes
