# @anime-studio/cli

[![npm](https://img.shields.io/npm/v/@anime-studio/cli)](https://www.npmjs.com/package/@anime-studio/cli)
[![CI](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml/badge.svg)](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/denerFernandes/animeStudio/blob/master/LICENSE)

Part of [animeStudio](https://github.com/denerFernandes/animeStudio), a deterministic 2D/2.5D cartoon animation engine: characters are
SVG art bound to skeletons, scenes are JSON documents, and every frame is a pure function of the
documents and the time.

The `toon` command line: validate, describe, render, debug and lip sync character and scene documents, import SVG drawings, write the JSON schemas.

## Install

```bash
npm install -g @anime-studio/cli
```

Requires Node.js 22 or later (or a modern browser / bundler). The packages are ES modules with
TypeScript types included.

## Usage

```bash
toon --help
toon validate my.scene.json            # schema, then assets; exit 1 on errors
toon describe pip.toon.json            # what can be animated — paste into AI prompts
toon render my.scene.json --time 3 -o frame.svg
toon lipsync line.wav --text "Hello there!" -o line.cues.json
toon debug my.sequence.json            # diagnostics: refs, ids, pops…
```

Or without installing: `npx @anime-studio/cli --help`.

## Documentation

- [Getting started and features](https://github.com/denerFernandes/animeStudio#readme)
- [Format specification](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md)
- [API reference](https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md)
- [Authoring guide for AI agents](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md)
- [Changelog](https://github.com/denerFernandes/animeStudio/blob/master/CHANGELOG.md)

## License

MIT © Dener Fernandes
