# @anime-studio/lottie

[![npm](https://img.shields.io/npm/v/@anime-studio/lottie)](https://www.npmjs.com/package/@anime-studio/lottie)
[![CI](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml/badge.svg)](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/denerFernandes/animeStudio/blob/master/LICENSE)

Part of [animeStudio](https://github.com/denerFernandes/animeStudio), a deterministic 2D/2.5D cartoon animation engine: characters are
SVG art bound to skeletons, scenes are JSON documents, and every frame is a pure function of the
documents and the time.

Exports animeStudio characters and scenes as Lottie (bodymovin) JSON, for lottie-web, the
Lottie iOS / Android players, After Effects (via the bodymovin importer) and the many tools that
read Lottie.

## Install

```bash
npm install @anime-studio/core @anime-studio/lottie
# or
pnpm add @anime-studio/core @anime-studio/lottie
```

Requires Node.js 22 or later (or a modern browser / bundler).

## Usage

```ts
import { readFileSync, writeFileSync } from "node:fs";
import { validateToon } from "@anime-studio/core";
import { lottieFromCharacter, validateLottie } from "@anime-studio/lottie";

const doc = validateToon(JSON.parse(readFileSync("pip.toon.json", "utf8"))).value!;
const { lottie, warnings } = lottieFromCharacter(doc, { clip: "walk", fps: 30 });
console.log(validateLottie(lottie)); // [] when the structure is sound
writeFileSync("pip-walk.json", JSON.stringify(lottie));
```

`lottieFromScene(compileScene(sceneDoc, assets), { from, to, fps })` exports a scene. From the
command line: `toon lottie pip.toon.json --clip walk -o pip-walk.json` or
`toon lottie hello.scene.json -o hello.json`.

## How it works

The engine's frames are sampled (so IK, springs, walks, physics and every script action come out
as they render) and written as nested layers: actors and groups become null layers, each actor's
parts hang on one null per bone, and transforms and opacity are keyframed per frame (keys a
straight line already gives are dropped; held values use hold keyframes).

- **Rigid** parts: their SVG art converted to Lottie shapes once, moved by their bone.
- **Switch** parts (eyes, mouths, hands): each variant is its own layer, shown in turn with
  stepped opacity.
- **Morph, hose, skinned and 2.5D** parts, whose path changes every frame: an animated path when
  the path's structure stays the same (paths whose vertex count changes are subdivided to match).
- **Embedded PNGs** (characters from `import-psd`): image assets.
- Fills (solid, linear and radial gradients), strokes (caps, joins, dashes), opacity and `<use>`.

## Limits

Not exported, each warned about once: lighting overlays and cel shading, line boil, blur and
other SVG filters, masks and clip paths, text, CSS classes, and audio. A node that switches
between more than `maxVariants` (32) distinct drawings is left out. Every frame is sampled, so
long scenes make large files (a 3 s 2.5D walk is about 2.5 MB; prefer `from` / `to` and a lower
`fps`). Rigid-body props are exported as the engine renders them only when the scene was prepared
with `@anime-studio/rigid` (the CLI does this).

## Documentation

- [Getting started and features](https://github.com/denerFernandes/animeStudio#readme)
- [Format specification](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md)
- [API reference](https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md)
- [Authoring guide for AI agents](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md)
- [Changelog](https://github.com/denerFernandes/animeStudio/blob/master/CHANGELOG.md)

## License

MIT © Dener Fernandes
