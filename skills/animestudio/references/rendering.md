# Rendering: stills, MP4 without a browser, Remotion

Read this before producing any picture or video. Every path below was run on the examples in
`../examples/`.

## Contents

1. Still frames
2. MP4 without a browser (recommended for scripts and agents)
3. Sequences
4. Remotion
5. Quality and performance
6. Pitfalls
7. Lottie JSON

## 1. Still frames

```ts
const scene = await prepareScene(doc, assets);          // @anime-studio/rigid
writeFileSync("f.svg", frameToSVG(evaluateScene(scene, 2.6)));
```

```bash
rsvg-convert -w 1280 f.svg -o f.png                     # librsvg renders the engine's SVG faithfully
toon render my.scene.json --time 2.6 -o f.svg           # the same from the CLI (rigid bodies simulated)
toon render hero.toon.json --clip wave --time 0.4 -o f.svg   # one character alone, one clip (preview scene)
```

Always open the PNG and check it shows what the script says at that time (who is where, facing
whom, which gesture). For several moments at once, render each and tile them
(`magick a.png b.png c.png -resize 640x +append sheet.png`), as the promo's `render.ts preview` does.

`frameToSVG` returns a standalone SVG document. Without a scene `background` (or a full-frame
layer) the picture is transparent.

## 2. MP4 without a browser

**Use `toon video` (0.3+).** It takes a scene or a sequence, renders frames in parallel worker
threads with resvg, streams them in order into ffmpeg and mixes the audio with the engine's own
levels (fades, loops, `duck` under speech):

```bash
toon video my.scene.json -o out/my.mp4                    # H.264 + AAC
toon video my.sequence.json -o out/ep.mp4 --width 1920    # resized (one side keeps the aspect)
toon video my.scene.json -o out/quick.mp4 --to 2 --fps 12 # a quick check: 2 s at 12 fps
toon video my.scene.json -o out/clip.webm --transparent   # VP9 with alpha (also .mov ProRes 4444)
toon video my.scene.json -o out/loop.gif --width 480      # no audio in a GIF
toon video my.scene.json -o out/frames                    # PNG frames 00000.png… + audio.wav
toon render my.scene.json --time 2.6 -o f.png             # one still, rasterised the same way
```

From code: `renderVideo(path, { out, from?, to?, fps?, width?, workers?, transparent?, mute? })`
from `@anime-studio/cli`. It needs `ffmpeg` on the PATH (not for PNG frames without audio).
Text uses the fonts the frame names, found with fontconfig; pass `--fonts <dir>` for fonts that
are not installed.

**By hand** (what `toon video` does, if you need your own pipeline):

1. Load the scene and its assets, `validateScene(doc, assets)`, `prepareScene(doc, assets)`.
2. Frame count: `frameCount(scene)` (= ⌈duration × fps⌉ without float noise); time of frame i:
   `i / fps` (`frameTime(scene, i)`).
3. For each frame: `frameToSVG(evaluateScene(scene, t))` → write `00042.svg` →
   `rsvg-convert -w W -h H -o 00042.png 00042.svg`. Run ~8 conversions at once (a small async
   pool over `execFile`); frames are independent, so order does not matter.
4. Encode: `ffmpeg -framerate FPS -i %05d.png -c:v libx264 -preset slow -crf 14 -pix_fmt yuv420p`.
5. Audio: `scene.audio` lists events (`say` with `audio`, `sound`) with `src`, `start`, `volume`
   and the mix fields (`trimStart`, `loop`, `maxDuration`, `fadeIn`, `fadeOut`, `duck`, `kind`, `length`).
   `mixAudio(events, duration)` from `@anime-studio/cli` mixes them with `audioGain` (core) and
   `writeWav` saves the result; mux it with `-c:a aac`. Resolve `src` against the scene file's
   folder.

[`../examples/render-video.ts`](../examples/render-video.ts) does all of it for a scene or a
sequence:

```bash
npx tsx render-video.ts hello.scene.json --frames 12      # quick end-to-end check (12 frames)
npx tsx render-video.ts hello.scene.json                  # whole video → out/video.mp4
npx tsx render-video.ts hello.sequence.json -o out/seq.mp4
```

Measured on the 1280×720 example: about 0.2 s per frame with 8 jobs on a laptop. Lit actors
(`lighting.shading`), blur and many characters cost more.

## 3. Sequences

A `toon-sequence` lists `scenes` (id → path) and `shots` (`scene`, `from?`, `duration?`,
`transition?`: `cut`, `crossfade`, `fade`, `iris`, `wipe`, `flash`). In code:

```ts
const seq = compileSequence(seqDoc, { scenes: { hello: compiledHello } }); // compiled scenes, or { doc, assets }
const frame = evaluateSequence(seq, t);   // global time; crossfades composite two shots
const audio = sequenceAudio(seq);         // events with start, trimStart, maxDuration (cut at shot ends)
```

Pass scenes already run through `prepareScene` if they have rigid bodies. A shot that replays a
window of a scene (`from`) makes a cut: `toon debug` reports it as an `info` jump, which is
expected. Total length = sum of shot durations minus crossfade overlaps.

## 4. Remotion

```tsx
import { ToonComposition, toonMetadata } from "@anime-studio/remotion";
<Composition id="Hello" component={ToonComposition} {...toonMetadata(scene)}
  defaultProps={{ scene, assets: { characters: { maya, kai }, lipsync: {} } }} />
```

- `scene` is the **document** (not compiled); the component compiles it and bakes rigid bodies
  with `delayRender`. Characters and lip sync cues go in `assets` as parsed JSON.
- Audio paths in the scene resolve with `staticFile()` (put files in `public/`), or pass
  `resolveAudio`.
- Sequences: `<ToonSequenceComposition sequence scenes>` with
  `scenes: { id: { doc, assets } }` and `toonSequenceMetadata(sequence, scenes)`.
- Options: `raster` (draw each frame to a canvas before capture: no half-painted frames in heavy
  scenes at high concurrency), `paintSettle`, `debug` (an instrumentation strip that
  `toon doctor video.mp4 doc.json` reads), `muted`.
- Remotion's CLI needs a `tsconfig.json` at the project root. Use PNG frames and CRF 14 in
  `remotion.config.ts` (`Config.setVideoImageFormat("png")`, `Config.setCrf(14)`).
- On some macOS setups the bundled headless Chrome crashes at GPU init ("browser has
  disconnected"): pass a system Chrome (`--browser-executable=… --chrome-mode=chrome-for-testing`
  or `Config.setBrowserExecutable`).

Runnable root: [`../examples/remotion/`](../examples/remotion/) —
`npx remotion still remotion/index.ts Hello still.png --frame=78` gives the same picture as
`first-frame.ts` at 2.6 s.

Choose Remotion when you need its timeline UI, React overlays or its cloud rendering; choose the
browserless pipeline for scripted, reproducible renders (no Chrome, no paint glitches).

## 5. Quality and performance

- PNG frames, x264 `-crf 14 -preset slow`, `yuv420p`. JPEG frames ring around flat colours and
  hard lines.
- For video sites, render at 2× (`rsvg-convert -w 3840` for a 1920 scene, or Remotion
  `--scale 2`): a 4K upload gets a far higher bitrate.
- Fonts: text in layers/props is drawn with installed fonts (rsvg and Chrome alike). Use fonts
  present on the render machine, or convert text to paths.
- Character shading is the most expensive part of a frame; with many lit actors set
  `lighting.shading.crowd`.

## 6. Pitfalls

| Symptom | Cause / fix |
|---|---|
| Ball or crate never moves | Scene compiled with `compileScene` only: use `prepareScene` (rigid bake) |
| `cannot load "…toon.json"` from the CLI | Paths in `characters` are relative to the scene file; write the character files first |
| Video shorter/longer than expected | Frame count must be ⌈duration × fps⌉; sequence crossfades overlap shots |
| Silent video | `scene.audio` is empty (text-only `say` has no sound) or audio `src` not resolved against the scene folder |
| A frame differs between runs | Never: frames are pure. Look for your own non-determinism (random, Date) in the build script |
| Remotion: elements missing in a few frames | Browser capture glitch: `raster: true`, more `paintSettle`, or render those frames again; `toon doctor` pinpoints them |

## 7. Lottie JSON

For web and mobile players (lottie-web, Lottie iOS / Android) or After Effects, export Lottie
instead of a video:

```bash
toon lottie my.toon.json --clip walk -o walk.json              # one seamless cycle, 512×512, 30 fps
toon lottie my.scene.json --from 2 --to 6 --fps 24 -o shot.json  # a scene (rigid bodies simulated)
```

```ts
import { lottieFromCharacter, lottieFromScene, validateLottie } from "@anime-studio/lottie";
const { lottie, warnings } = lottieFromCharacter(doc, { clip: "walk", width: 512, height: 512 });
// or: lottieFromScene(await prepareScene(sceneDoc, assets), { from: 2, to: 6, fps: 24 })
validateLottie(lottie); // [] when the structure is sound
```

The frames are sampled from the engine, so motion is exact; bones become null layers the parts
hang on, switch variants (eyes, mouths) are layers shown in turn, per-frame paths (morph, hose,
2.5D) are animated paths, embedded PNGs are image assets. **Not exported** (warned once each):
lighting and cel shading, line boil, blur and other filters, masks and clip paths, text, audio.
Read the warnings; for a lit or shaded shot render a video instead. Files grow with length and
complexity (a 3 s 2.5D walk ≈ 2.5 MB): export short ranges, lower `--fps`, check it in lottie-web.
