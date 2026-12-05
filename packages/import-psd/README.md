# @anime-studio/import-psd

[![npm](https://img.shields.io/npm/v/@anime-studio/import-psd)](https://www.npmjs.com/package/@anime-studio/import-psd)
[![CI](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml/badge.svg)](https://github.com/denerFernandes/animeStudio/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/denerFernandes/animeStudio/blob/master/LICENSE)

Part of [animeStudio](https://github.com/denerFernandes/animeStudio), a deterministic 2D/2.5D cartoon animation engine: characters are
SVG art bound to skeletons, scenes are JSON documents, and every frame is a pure function of the
documents and the time.

Turns a layered raster drawing — a Photoshop `.psd` / `.psb` (Photoshop, Krita, GIMP, Photopea,
Affinity) or an OpenRaster `.ora` (Krita, GIMP, MyPaint) — into an animeStudio character: layers
named with the same convention as `@anime-studio/import-svg` become bones, parts, switch variants
and anchors, and each part embeds its layer's pixels as a `data:image/png` image.

## Install

```bash
npm install @anime-studio/core @anime-studio/import-psd
# or
pnpm add @anime-studio/core @anime-studio/import-psd
```

Requires Node.js 22 or later (or a modern browser / bundler). Pure TypeScript with one dependency
(`fflate`, MIT) for zip and deflate.

## Usage

```ts
import { readFileSync, writeFileSync } from "node:fs";
import { importLayered } from "@anime-studio/import-psd";

const { doc, warnings } = importLayered(readFileSync("hero.psd"), { name: "hero" });
writeFileSync("hero.toon.json", JSON.stringify(doc, null, 2));
```

Or from the command line: `toon import hero.psd -o hero.toon.json`.

## Layer names

| Name | Meaning |
| --- | --- |
| `bone:<id>@<parent>` | a stroke painted from joint to tip (a dot for a zero-length bone) |
| `part:<id>@<bone>` | a pixel layer or group: rigid art on `<bone>` |
| `switch:<part>/<variant>@<bone>` | variants of a switch part (the topmost is the default) |
| `anchor:<name>@<bone>` | a dot marking a named point |
| `origin` | a dot marking the ground origin (default: the bottom centre) |

Marker layers (bones, anchors, origin) are usually hidden; they are read anyway. Other hidden
layers are skipped with a warning.

## Limits

- RGB and greyscale documents, 8 or 16 bits per channel. CMYK, Lab, indexed and 32-bit documents
  are rejected with a message (convert to RGB 8-bit first).
- Layer masks, adjustment layers, layer effects and non-normal blend modes are not applied (blend
  modes are warned about); text and smart objects import as their rendered pixels.
- Raster art cannot be skinned: a `skin:` layer is imported as a rigid part on its first bone.
- Krita's own `.kra` is detected and rejected: save as `.ora` (File → Save As → OpenRaster) or `.psd`.

## Documentation

- [Getting started and features](https://github.com/denerFernandes/animeStudio#readme)
- [Format specification](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md)
- [API reference](https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md)
- [Authoring guide for AI agents](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md)
- [Changelog](https://github.com/denerFernandes/animeStudio/blob/master/CHANGELOG.md)

## License

MIT © Dener Fernandes
