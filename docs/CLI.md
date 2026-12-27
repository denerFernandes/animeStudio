# Command line and rendering

`toon` is the command line of the library: it checks documents, draws frames and renders whole
videos. Install it with `npm install -g @anime-studio/cli`, or run it once with
`npx @anime-studio/cli <command>`.

## Commands

```bash
toon validate examples/scenes/hello.scene.json       # schema first, then assets; every file reported, exit 1 on errors
toon --help                                          # usage (exit 0)
toon describe examples/characters/pip.toon.json      # what can be animated — paste into AI prompts
toon lipsync line.wav --text "Hello there!" -o line.cues.json
toon lipsync fala.wav --lang pt -o fala.cues.json   # Rhubarb phonetic recognizer
toon import-svg drawing.svg --name hero -o hero.toon.json
toon import hero.psd --name hero -o hero.toon.json   # also .psb, .ora (Krita: save as .ora or .psd) and .svg
toon lottie examples/characters/pip.toon.json --clip walk -o pip-walk.json   # one clip as Lottie JSON
toon lottie examples/scenes/hello.scene.json --to 4 --fps 30 -o hello.json   # a scene (rigid bodies simulated)
toon render examples/scenes/hello.scene.json --time 3 -o frame.svg   # rigid bodies simulated, like a video render
toon render examples/scenes/hello.scene.json --time 3 -o frame.png   # the same frame as a PNG (resvg)
toon video examples/scenes/hello.scene.json -o hello.mp4             # the whole video with its audio mix, no browser (needs ffmpeg)
toon video my.sequence.json -o clip.webm --transparent --width 1280  # also .mov (ProRes), .gif, or a folder of PNG frames
toon schema --out schemas
toon check my.scene.json                            # the animation measured: feet sliding, reaches missing, checks.expect…
toon check my.sequence.json --no-hints --json       # every scene of a film, as JSON (exit 1 on errors)
toon sheet my.scene.json -o sheet.png --rubric rubric.json   # contact sheet + yes/no rubric for a vision model
toon debug my.sequence.json                         # library-side diagnostics (refs, ids, pops…)
toon doctor out/video.mp4 my.sequence.json          # flickers / unpainted nodes in a render
```

Inside this repository: `npx tsx packages/cli/src/bin.ts <command>`.

## Rendering a video

The CLI renders frames in parallel worker threads with resvg and encodes them with
[ffmpeg](https://ffmpeg.org) (install it: `brew install ffmpeg`, `apt install ffmpeg`), mixing the
scene's voices, effects and music: fades, loops and music that dips under the dialogue (`duck`).

`toon video` (and `renderVideo` from `@anime-studio/cli`) is the simplest path to a finished file:
every frame is a pure function of time, rasterised by resvg in worker threads and piped to ffmpeg
in order, so there is no browser to tear or skip a frame. A 1080p frame takes about 10–40 ms of
CPU time per worker, plus the encoder. Remotion is the way to go when the cartoon is part of a larger
React video.

On some macOS setups Remotion's bundled headless Chrome crashes at GPU initialization
("Navigation failed because browser has disconnected"). `apps/video/remotion.config.ts` therefore
uses a system Chrome when present, or the browser in `REMOTION_BROWSER`.

Picture quality: `apps/video/remotion.config.ts` captures frames as PNG (JPEG rings round a cartoon's
hard black lines and flat colours) and encodes at CRF 14 with x264's slow preset — near lossless.
For the sharpest upload render at `--scale 2` (3840 × 2160): the compositions' `raster` path draws at
the device pixel ratio, and video sites give a 4K upload a far higher bitrate than a 1080p one.

## Lip sync setup

Install [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync/releases) and put
`rhubarb` on your PATH (or `~/.local/bin`, or set `RHUBARB_PATH`). Without it, lip sync falls back
to aligning the dialog text to the audio.

## Checking and debugging

Render with `debug` (prop of `<ToonComposition>` / `<ToonSequenceComposition>`) to add an
instrumentation strip: every element paints a small colored sentinel inside its own content and
each frame carries a barcode with its index. `toon doctor video.mp4 doc.json` then reports
flickers, whether the library output changed at those frames, and exactly which elements the
browser failed to paint in which frames. Sentinels of transparent (opacity < 0.6) or strongly
blurred (≥ 2px) elements cannot be verified and are counted as skipped instead of reported (a
boiled element's sentinel is drawn outside its boil, so it is still verified).
Flickers with stable library output are browser capture glitches; they are usually
nondeterministic, so re-rendering the reported frames fixes them.

`toon check doc.json` checks the animation itself on the evaluated frames (FORMAT §3.11): feet
sliding on the floor, reaches that stop short, looks behind the back, speakers out of shot, the
scene's `checks.expect`, and appeal hints — each finding with its span, measured value, limit and
the path of the action to repair. `pnpm bench:check` runs it over fixed cases
(`scripts/check-bench`) and fails on a regression; `--prompts` / `--dir` score scenes an agent
wrote from the same prompts (pass@1, pass@k).

`toon debug doc.json` runs library-side checks without rendering: invalid numbers, broken
references, duplicate ids, nodes present for a single frame, camera/position jumps.

While rendering, the Remotion components mount a fresh SVG tree for every frame (in-place updates
occasionally left elements unpainted in Chrome's capture next to blurred layers).
