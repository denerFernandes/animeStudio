# @anime-studio/core

[![npm](https://img.shields.io/npm/v/@anime-studio/core)](https://www.npmjs.com/package/@anime-studio/core)
[![CI](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml/badge.svg)](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/denerFernandes/animeStudio/blob/master/LICENSE)

Part of [animeStudio](https://github.com/denerFernandes/animeStudio), a deterministic 2D/2.5D cartoon animation engine: characters are
SVG art bound to skeletons, scenes are JSON documents, and every frame is a pure function of the
documents and the time.

The engine itself: the JSON formats (`*.toon.json`, `*.scene.json`, `*.sequence.json`) and their validation, rigs with IK, physics and squash & stretch, 2D and 2.5D poses, scenes, camera, lighting, FX and rendering to SVG.

## Install

```bash
npm install @anime-studio/core @anime-studio/kit
# or
pnpm add @anime-studio/core @anime-studio/kit
```

Requires Node.js 22 or later (or a modern browser / bundler). The packages are ES modules with
TypeScript types included.

## Usage

```ts
import { writeFileSync } from "node:fs";
import { compileScene, evaluateScene, frameToSVG } from "@anime-studio/core";
import { cartoonCharacter } from "@anime-studio/kit";

// A character from a short description.
const maya = cartoonCharacter({
  name: "Maya", build: "woman", female: true, skin: "#a8704f",
  hair: "puffs", hairColor: "#2a1b14", top: "jacket", topColor: "#ff6b5b",
  bottom: "pants", bottomColor: "#2f3a5c", shoes: "sneakers", shoeColor: "#f4f1ea",
});

// A scene: one actor waving. Every frame is a pure function of the documents and the time.
const scene = compileScene({
  format: "toon-scene", version: 1, width: 1280, height: 720, fps: 30, duration: 3,
  characters: { maya: "maya.toon.json" },
  actors: [{ id: "maya", character: "maya", x: 640, y: 680 }],
  script: [{ at: 0, actor: "maya", action: "play", clip: "wave" }],
}, { characters: { maya } });

writeFileSync("frame.svg", frameToSVG(evaluateScene(scene, 1.2)));
```

## Documentation

- [Getting started and features](https://github.com/denerFernandes/animeStudio#readme)
- [Format specification](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md)
- [API reference](https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md)
- [Authoring guide for AI agents](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md)
- [Changelog](https://github.com/denerFernandes/animeStudio/blob/master/CHANGELOG.md)

## License

MIT © Dener Fernandes
