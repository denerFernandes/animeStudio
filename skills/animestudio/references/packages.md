# Packages: which one, when

All packages are ES modules with TypeScript types, published under the `@anime-studio` npm scope
(version 0.2.x), Node.js 22+ or any modern bundler. Exhaustive API:
https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md

| Package | Use it when | Key exports |
|---|---|---|
| `@anime-studio/core` | Always. Formats, validation, rigs, poses, scenes, camera, lighting, FX, sequences, SVG output | `validateToon`, `validateScene`, `validateSequence`, `parseToon`, `parseScene`, `compileScene`, `evaluateScene`, `frameToSVG`, `compileSequence`, `evaluateSequence`, `sequenceAudio`, `previewScene`, `frameCount`, `frameTime`, `jsonSchemas`, types `ToonDoc`, `SceneDoc`, `SequenceDoc`, `ActionDef`, `RenderFrame` |
| `@anime-studio/kit` | You need characters without drawing them | `cartoonCharacter(look, opts?)` (TV-cartoon humans, 2.5D, the default choice), `cartoonCharacter(look, { style: "anime" })` / `humanCharacter(look)` (anime, 2.5D; `humanClassic` the old flat one), `cartoonAnatomy`, `checkAnatomy`, types `CartoonLook` |
| `@anime-studio/rigid` | Any render. Props with a `body` (balls, crates) need the Rapier bake | `prepareScene(doc, assets)` = `compileScene` + rigid-body bake (async), `bakeRigidBodies`, `sceneHasBodies` |
| `@anime-studio/director` | Staging a whole episode from a staging + timed lines + a kit, instead of hand-writing scene scripts | `direct`, `check`, `describeKit` (see the `animestudio-script` skill) |
| `@anime-studio/lipsync` | Mouth cues from TTS timestamps, text or audio | pure helpers; `@anime-studio/lipsync/node` adds `lipsyncFile(path, { text?, language?, engine? })` (Rhubarb if installed, else alignment / amplitude) |
| `@anime-studio/import-svg` | Turning a layered SVG drawing into a character document | `importSvg(svg, { name })` (CLI: `toon import-svg` or `toon import`) |
| `@anime-studio/import-psd` | The drawing is raster: Photoshop `.psd` / `.psb` or OpenRaster `.ora` (Krita, GIMP) with named layers | `importLayered(bytes, { name })` (CLI: `toon import drawing.psd`); parts embed PNGs |
| `@anime-studio/lottie` | Delivering an animation as Lottie JSON (web / mobile players, After Effects) | `lottieFromCharacter(doc, { clip })`, `lottieFromScene(compiled, { from, to, fps })`, `validateLottie` (CLI: `toon lottie`) |
| `@anime-studio/react` | Showing a scene in a React app (players, editors) | `<ToonScene scene time>`, `<ToonFrame frame>`, `useCompiledScene` |
| `@anime-studio/remotion` | Rendering with Remotion | `<ToonComposition>`, `toonMetadata`, `<ToonSequenceComposition>`, `toonSequenceMetadata` |
| `@anime-studio/cli` | Validating, describing, previewing and debugging from the shell | bin `toon`; as a library: `loadSceneAssets`, `describeCharacter`, `debugDocument`, `doctor` |

## Install recipes

```bash
# Scripted, browserless rendering (most agents want this)
npm install @anime-studio/core @anime-studio/kit @anime-studio/rigid
npm install -D tsx
brew install librsvg ffmpeg          # rsvg-convert + ffmpeg (Debian/Ubuntu: apt install librsvg2-bin ffmpeg)

# The CLI
npm install -g @anime-studio/cli     # then `toon --help`; or without installing: npx @anime-studio/cli --help

# Remotion
npm install @anime-studio/core @anime-studio/remotion remotion @remotion/cli @remotion/media react react-dom

# Lip sync from recorded audio (optional): put Rhubarb Lip Sync on PATH (or set RHUBARB_PATH).
# Without it, lip sync falls back to aligning the text to the audio.
```

## Inside the animeStudio repository

The pnpm workspace maps `@anime-studio/*` to `packages/*/src`, so scripts anywhere in the repo
import the sources directly: `npx tsx path/to/script.ts`. The CLI is
`npx tsx packages/cli/src/bin.ts <command>`. Reference renders live in `examples/promo` and
`examples/whats-new` (`render.ts preview 0:1.5,2:2` makes a contact sheet; `render.ts video`
renders the MP4); the Remotion project is `apps/video`.

## Assets: how documents find each other

A scene's `characters`, `audio` and `lipsync` maps are `id → path`. Who reads the path:

- `toon validate` / `toon render` / `toon debug`: relative to the scene file.
- In code you pass **parsed** documents: `compileScene(doc, { characters: { maya }, lipsync: { l1 } })`.
  The paths are then not read at all (the promo uses `"x"` as a placeholder).
- Remotion: characters and cues are passed in `assets`; audio paths resolve with `staticFile()`
  (files in `public/`) unless you pass `resolveAudio`.
- `@anime-studio/cli` exports `loadSceneAssets(scenePath, scene)` if you want the CLI's loader.
