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
  <img src="docs/images/hero.jpg" alt="Five people, a dog and a walking coffee mug on a city street, all drawn by animeStudio" width="100%">
</p>

**Cartoon animation from code.** animeStudio builds the characters, makes them act and renders the
video. You describe a scene in JSON or TypeScript (or ask an AI agent to), and get an MP4. No
drawing, no browser and no keyframes by hand.

[Documentation](https://denerfernandes.github.io/animeStudio/) ·
[Quick start](#quick-start) ·
[Video tutorial](https://youtu.be/NhwuAEDXeuY) ·
[Desktop app](#desktop-app) ·
[AI agents](#use-it-with-an-ai-agent) ·
[Changelog](CHANGELOG.md)

## Videos made with it

<table>
  <tr>
    <td width="33%"><a href="https://youtu.be/uuXYDwaCGdM"><img src="examples/story-0.5/poster-play.jpg" alt="Out of Line, a short film made with animeStudio, on YouTube"></a></td>
    <td width="33%"><a href="https://youtu.be/u-Oc9embCUc"><img src="examples/promo-0.4/poster-play.jpg" alt="The animeStudio 0.4 promo on YouTube"></a></td>
    <td width="33%"><a href="https://www.youtube.com/watch?v=Drc0mmkj6pA"><img src="examples/promo/poster.jpg" alt="The first animeStudio promo on YouTube"></a></td>
  </tr>
  <tr>
    <td><b><a href="https://youtu.be/uuXYDwaCGdM">Out of Line</a></b> (3 min)<br>A girl chases her dog through worlds that redraw her in their own style. <a href="examples/story-0.5">Source</a></td>
    <td><b><a href="https://youtu.be/u-Oc9embCUc">0.4 promo</a></b> (53 s)<br>Anime fights, effects and creatures, cut to the beat. <a href="examples/promo-0.4">Source</a></td>
    <td><b><a href="https://www.youtube.com/watch?v=Drc0mmkj6pA">First promo</a></b> (29 s)<br>A quick tour of the main features. <a href="examples/promo">Source</a></td>
  </tr>
</table>

Every video is a script in [`examples`](examples): run it and you get the same film.

## What you get

**Characters from a description.** Choose a build, a haircut and clothes. The same person can be drawn in
any style; these are four of them.

![The same two characters in the cartoon, modern, anime and chibi styles](docs/images/styles.jpg)

**Hair and faces that hold from every angle.** There are 24 haircuts, drawn lock by lock, from the
front, the side and the back.

![Sixteen heads with different haircuts, seen from the front, the side and the back](docs/images/hair.jpg)

**Acting, ready to use.** Walks, runs, gestures, falls and emotions, with feet that stay planted and
lips that follow the voice.

![Seven poses, from a walk to a scared run, and nine emotions](docs/images/acting.jpg)

**Animals, creatures and talking objects.** They use the same emotions, lip sync and walks as people.

![Eight animals, two birds, two monsters and four living objects](docs/images/creatures.jpg)

There is also a camera, lighting, particles, physics, effects, transitions and an automatic check that finds
sliding feet and missed grabs. See the [full list of features](docs/FEATURES.md).

## Quick start

You need Node.js 22 or later, and [ffmpeg](https://ffmpeg.org) to make videos.

```bash
npm install @anime-studio/core @anime-studio/kit
```

Save this as `wave.mjs`. It makes a character and a 3-second scene, and draws one frame of it:

```js
import { writeFileSync } from "node:fs";
import { compileScene, evaluateScene, frameToSVG } from "@anime-studio/core";
import { cartoonCharacter } from "@anime-studio/kit";

const maya = cartoonCharacter({
  name: "maya", build: "woman", female: true, skin: "#a8704f",
  hair: "puffs", hairColor: "#2a1b14", top: "jacket", topColor: "#ff6b5b",
  bottom: "pants", bottomColor: "#2f3a5c", shoes: "sneakers", shoeColor: "#f4f1ea",
});
const scene = {
  format: "toon-scene", version: 1, width: 1280, height: 720, fps: 30, duration: 3,
  background: "#d9ecff",
  characters: { maya: "maya.toon.json" },
  actors: [{ id: "maya", character: "maya", x: 640, y: 680 }],
  script: [{ at: 0, actor: "maya", action: "play", clip: "wave" }],
};

const compiled = compileScene(scene, { characters: { maya } });
writeFileSync("frame.svg", frameToSVG(evaluateScene(compiled, 1.2)));

writeFileSync("maya.toon.json", JSON.stringify(maya));
writeFileSync("wave.scene.json", JSON.stringify(scene));
```

Then render the whole video:

```bash
node wave.mjs
npx @anime-studio/cli video wave.scene.json -o wave.mp4
```

The same command makes `.webm`, `.mov`, `.gif` or a folder of PNGs. The other commands (check, debug, import,
lip sync) are in the [command line guide](docs/CLI.md).

### In a Remotion project

```tsx
import { Composition } from "remotion";
import { ToonComposition, toonMetadata } from "@anime-studio/remotion";
import scene from "./wave.scene.json";
import maya from "./maya.toon.json";

export const Root = () => (
  <Composition
    id="Wave"
    component={ToonComposition}
    {...toonMetadata(scene)}
    defaultProps={{ scene, assets: { characters: { maya }, lipsync: {} } }}
  />
);
```

## Use it with an AI agent

animeStudio ships [agent skills](skills) that teach Claude Code, and any agent that reads `SKILL.md`, to make
cartoons with it. Install them, then ask for something like "make a 10-second cartoon of two friends at a bus stop".

This tutorial goes from an empty folder to a cartoon with voices, in under 3 minutes ([source](examples/getting-started)):

<p align="center">
  <a href="https://youtu.be/NhwuAEDXeuY"><img src="examples/getting-started/poster-play.jpg" alt="Your first cartoon with Claude, a video tutorial on YouTube" width="70%"></a>
</p>

```bash
# Claude Code plugin (from this repository)
claude plugin marketplace add denerFernandes/animeStudio
claude plugin install anime-studio@anime-studio

# Or copy them into ~/.claude/skills with the toon CLI (--project for ./.claude/skills)
npx @anime-studio/cli skills install

# Or with the skills CLI, for any agent that reads SKILL.md
npx skills add denerFernandes/animeStudio
```

| Skill | Use it to |
|---|---|
| [`animestudio`](skills/animestudio/SKILL.md) | Start here: install, the pipeline, validate and debug documents, render frames and videos |
| [`animestudio-characters`](skills/animestudio-characters/SKILL.md) | Design a cast: `cartoonCharacter` looks and styles, turnarounds, custom rigs, SVG import |
| [`animestudio-sets`](skills/animestudio-sets/SKILL.md) | Build sets (cenários): layers, props, rigid bodies, lighting, camera, FX |
| [`animestudio-script`](skills/animestudio-script/SKILL.md) | Turn a story into a script (roteiro), shots and scenes, dialogue and lip sync, the director |
| [`animestudio-animation`](skills/animestudio-animation/SKILL.md) | Make characters act: clips, walks and runs, gestures, emotions, holding props, falls, timing |

## Desktop app

animeStudio Desktop is a visual editor for macOS, Windows and Linux: cast, sets, scenes, episodes and video
export in one window. Its projects are the same files the library uses, so an agent and the app can work on the same
cartoon.

![animeStudio Desktop: a bus stop scene on the stage, with the cast on the left and the timeline below](docs/images/desktop.jpg)

[Watch the demo](https://github.com/denerFernandes/animeStudio/releases/download/v0.6.2/animestudio-desktop-demo.mp4) (under 3 minutes) · [Read the guide](docs/DESKTOP.md)

### Download

Get the installer from the **[latest release](https://github.com/denerFernandes/animeStudio/releases/latest)**:

| System | File |
|---|---|
| macOS, Apple silicon (M1 and later) | `animeStudio_<version>_aarch64.dmg` |
| macOS, Intel | `animeStudio_<version>_x64.dmg` |
| Windows 10/11, 64-bit | `animeStudio_<version>_x64-setup.exe` (or the `.msi`) |
| Linux, x86-64 | `animeStudio_<version>_amd64.AppImage`, `.deb` or `.rpm` |

The builds are not signed, so your system warns you the first time:
[how to open the app](docs/DESKTOP.md#first-run).

## Packages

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

## Documentation

- [Features](docs/FEATURES.md): everything the engine does
- [Format specification](docs/FORMAT.md): the JSON of characters, scenes and sequences
- [API reference](docs/API.md)
- [Command line and rendering](docs/CLI.md)
- [Director](docs/DIRECTOR.md): staging whole episodes
- [Guide for AI agents](docs/AI_GUIDE.md)
- [Desktop app](docs/DESKTOP.md) and [rig editor](docs/EDITOR.md)
- [Architecture and roadmap](PLAN.md)

## Contributing

Pull requests are welcome: start with [CONTRIBUTING.md](CONTRIBUTING.md). Ask questions and share ideas in
[Discussions](https://github.com/denerFernandes/animeStudio/discussions), and report security issues as described in
[SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Dener Fernandes. The example voices and sounds have [terms of their own](examples/README.md#voices-sounds-and-licences).
You need the rights to the characters, voices and music you put in your videos.
