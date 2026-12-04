# @anime-studio/director

[![npm](https://img.shields.io/npm/v/@anime-studio/director)](https://www.npmjs.com/package/@anime-studio/director)
[![CI](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml/badge.svg)](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/denerFernandes/animeStudio/blob/master/LICENSE)

Part of [animeStudio](https://github.com/denerFernandes/animeStudio), a deterministic 2D/2.5D cartoon animation engine: characters are
SVG art bound to skeletons, scenes are JSON documents, and every frame is a pure function of the
documents and the time.

Stages whole episodes: give it a staging (sets, marks, who is where), timed lines and a kit of characters, and it writes the scenes — blocking, walks, gestures, looks and camera.

## Install

```bash
npm install @anime-studio/core @anime-studio/kit @anime-studio/director
# or
pnpm add @anime-studio/core @anime-studio/kit @anime-studio/director
```

Requires Node.js 22 or later (or a modern browser / bundler). The packages are ES modules with
TypeScript types included.

## Usage

See the [director guide](https://github.com/denerFernandes/animeStudio/blob/master/docs/DIRECTOR.md).

## Documentation

- [Getting started and features](https://github.com/denerFernandes/animeStudio#readme)
- [Format specification](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md)
- [API reference](https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md)
- [Authoring guide for AI agents](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md)
- [Changelog](https://github.com/denerFernandes/animeStudio/blob/master/CHANGELOG.md)

## License

MIT © Dener Fernandes
