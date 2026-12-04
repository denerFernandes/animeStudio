# @animestudio/lipsync

[![npm](https://img.shields.io/npm/v/@animestudio/lipsync)](https://www.npmjs.com/package/@animestudio/lipsync)
[![CI](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml/badge.svg)](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/denerFernandes/animeStudio/blob/master/LICENSE)

Part of [animeStudio](https://github.com/denerFernandes/animeStudio), a deterministic 2D/2.5D cartoon animation engine: characters are
SVG art bound to skeletons, scenes are JSON documents, and every frame is a pure function of the
documents and the time.

Lip sync: Preston Blair mouth shapes from [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync) (any language through its phonetic recognizer), TTS timestamps, text and audio alignment, text only or audio amplitude. `@animestudio/lipsync/node` reads WAV files and runs Rhubarb.

## Install

```bash
npm install @animestudio/core @animestudio/lipsync
# or
pnpm add @animestudio/core @animestudio/lipsync
```

Requires Node.js 22 or later (or a modern browser / bundler). The packages are ES modules with
TypeScript types included.

## Usage

```ts
import { lipsyncFile } from "@animestudio/lipsync/node";

const cues = await lipsyncFile("line.wav", { text: "Hello there!" });
```

Rhubarb must be on your `PATH` for audio recognition (optional).

## Documentation

- [Getting started and features](https://github.com/denerFernandes/animeStudio#readme)
- [Format specification](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md)
- [API reference](https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md)
- [Authoring guide for AI agents](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md)
- [Changelog](https://github.com/denerFernandes/animeStudio/blob/master/CHANGELOG.md)

## License

MIT © Dener Fernandes
