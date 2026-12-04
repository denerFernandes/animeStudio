# @anime-studio/remotion

[![npm](https://img.shields.io/npm/v/@anime-studio/remotion)](https://www.npmjs.com/package/@anime-studio/remotion)
[![CI](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml/badge.svg)](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/denerFernandes/animeStudio/blob/master/LICENSE)

Part of [animeStudio](https://github.com/denerFernandes/animeStudio), a deterministic 2D/2.5D cartoon animation engine: characters are
SVG art bound to skeletons, scenes are JSON documents, and every frame is a pure function of the
documents and the time.

Renders animeStudio scenes and sequences as videos with [Remotion](https://www.remotion.dev): `ToonComposition`, `toonMetadata`, `ToonSequenceComposition`.

## Install

```bash
npm install @anime-studio/core @anime-studio/remotion remotion @remotion/media react
# or
pnpm add @anime-studio/core @anime-studio/remotion remotion @remotion/media react
```

Requires Node.js 22 or later (or a modern browser / bundler). The packages are ES modules with
TypeScript types included.

## Usage

```tsx
import { Composition } from "remotion";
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

## Documentation

- [Getting started and features](https://github.com/denerFernandes/animeStudio#readme)
- [Format specification](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md)
- [API reference](https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md)
- [Authoring guide for AI agents](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md)
- [Changelog](https://github.com/denerFernandes/animeStudio/blob/master/CHANGELOG.md)

## License

MIT © Dener Fernandes
