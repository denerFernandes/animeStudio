# @anime-studio/import-svg

[![npm](https://img.shields.io/npm/v/@anime-studio/import-svg)](https://www.npmjs.com/package/@anime-studio/import-svg)
[![CI](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml/badge.svg)](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/denerFernandes/animeStudio/blob/master/LICENSE)

Part of [animeStudio](https://github.com/denerFernandes/animeStudio), a deterministic 2D/2.5D cartoon animation engine: characters are
SVG art bound to skeletons, scenes are JSON documents, and every frame is a pure function of the
documents and the time.

Turns an SVG drawing (groups named after body parts) into an animeStudio character document you can rig and animate.

## Install

```bash
npm install @anime-studio/core @anime-studio/import-svg
# or
pnpm add @anime-studio/core @anime-studio/import-svg
```

Requires Node.js 22 or later (or a modern browser / bundler). The packages are ES modules with
TypeScript types included.

## Usage

```ts
import { readFileSync } from "node:fs";
import { importSvg } from "@anime-studio/import-svg";

const { doc, warnings } = importSvg(readFileSync("hero.svg", "utf8"), { name: "hero" });
```

## Documentation

- [Getting started and features](https://github.com/denerFernandes/animeStudio#readme)
- [Format specification](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md)
- [API reference](https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md)
- [Authoring guide for AI agents](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md)
- [Changelog](https://github.com/denerFernandes/animeStudio/blob/master/CHANGELOG.md)

## License

MIT © Dener Fernandes
