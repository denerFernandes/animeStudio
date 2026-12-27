# animeStudio Desktop demo video

[The video](https://github.com/denerFernandes/animeStudio/releases/download/v0.6.2/animestudio-desktop-demo.mp4) (attached to the 0.6.2 release, not in the
repository) walks through animeStudio Desktop with "The Queue", a 36-second wordless
city short (`project/`, made by the generator in `story/`), with an English narration, and ends
with the film the project makes. `poster.jpg` is its poster.

What it shows, in order:

1. A cold open from the film and the title card.
2. The app, chapter by chapter: the **project**, the **cast** (a look changed live), the
   **character** editor, the **sets**, a **scene** staged and played, how one **animates** (on
   another scene, a gesture and an emotion are added to an actor's row of the timeline from its
   `+` list, the gesture's block is shortened by its right edge, and the stretch is played), the
   **episode**, and the **export** to MP4.
3. Two cards about the library: that it is made to work with AI and ships agent skills (a prompt,
   the skills' names, how to install them), and that an agent and the app work on the same project
   files — so the app is used together with an agent, or everything is made by hand.
4. The film, then the end card.

## How it is recorded

- **The app's real UI.** The desktop app's web UI (`apps/desktop`, the same code the Tauri app
  ships) runs in Chrome, driven by Playwright (`record.mjs`): clicks, drags, typing and shortcuts
  on the real interface, with a drawn pointer so you can follow them. Frames come from Chrome's
  DevTools screencast.
- **Its native side from Node.** In the shipped app, files, project archives, dialogs and the
  video export are Rust commands (`apps/desktop/src-tauri`). For the recording, `host-bridge.mjs`
  serves the same commands from Node with the same behaviour: real files in a temporary folder,
  the real ffmpeg run with exactly the arguments the app builds, and dialogs answered with preset
  choices (nothing is drawn for them). The app therefore runs as the desktop app, not as its
  in-memory browser preview.
- **Nothing of the recording machine is shown.** The page only sees a virtual `/Projects` folder
  (mapped to the temporary folder by the bridge) and is told ffmpeg's version, not its location.
  `record.mjs` checks the text of every chapter (visible text, field values, titles) for paths and
  user names and fails the take if it finds one.
- **Post-production** (`build.mjs`): the window frame, the backdrop, the chapter labels and the
  cards (the title, the two about the library with AI, the end) are drawn by Chrome from HTML
  (with the logo from `docs/images/`) and put together with ffmpeg. The app's UI is never drawn
  or changed in post. Waits (the project loading, a look's preview rebuilding, the export
  running) are time-lapsed.
- **The project is left as it is.** What a chapter changes to show how it is done (an actor
  nudged on the stage, the gesture and the emotion of the Animate chapter) is undone before the
  next one, so the episode the Export chapter renders is the film as written.
- **The film** at the end and the cold open come from `story/out/film.mp4`, the generator's CLI
  render of the same project, with its own sound mix (`demo.json`'s `film`). The Export chapter
  still renders the whole episode in the app, through the bridge and the real ffmpeg, and shows
  the queue reaching Done; set `film` to `"app-render"` to use that render instead.
- **No music bed** under the app chapters: only the narration. The film keeps its own music and
  sound. The final mix is loudness-normalised to about -16 LUFS.
- **Narration**: `narration.json` holds the lines; `narration.mjs` speaks them with ElevenLabs
  (model `eleven_v4_turbo`, fixed seed), normalises them to a -3 dBFS peak and checks each one
  (pace, peak, silences, alignment against the text). The files in `audio/` are kept here, so
  rebuilding the video needs no ElevenLabs account.

## The project and the film

`project/` is "The Queue" as the app opens it: a cast of six (three people from kit looks, a
bus, a car and a portable toilet as hand-made rigs), two sets, seven scenes and one sequence,
with its sound effects and music. It is generated, never edited by hand, by `story/`:

```sh
pnpm tsx examples/desktop-demo/story/build.ts --strict   # the project folder (and story/out/the-queue.animestudio)
# The film (about 45 minutes; story/out is not kept in the repository):
npx tsx packages/cli/src/bin.ts video examples/desktop-demo/project/sequences/the-queue.sequence.json -o examples/desktop-demo/story/out/film.mp4 --crf 14
```

`story/sheet.ts` draws check sheets of the scenes or the film, and `story/app-check.mjs` opens
the project's archive in the app and takes a screenshot of every workspace.

**The place.** The bus stop is one screen wide, and every wide shot of it is the same picture:
the portable toilet at its left end with its queue beside it, the stop's pole — where the bus's
door opens — at its right end, the shelter between them. The toilet and the bus's door are three
quarters of the picture apart, so waiting for one means standing far from the other — which is the
film's whole problem (`story/sets.ts`, `STOP`).

**The sound.** The effects (traffic, the buses, the doors, the flush, the latch, footsteps…) and
the music are generated with ElevenLabs by `story/sound.ts`: the effects from text prompts with
the sound-generation API, the music from a composition plan cut to the film's shots with the
music API. Each take is trimmed, faded and levelled with ffmpeg. The MP3s are kept in
`project/audio/`, so building the project needs no account; a new take does:

```sh
pnpm tsx examples/desktop-demo/story/sound.ts --list               # the cues, their lengths and levels
pnpm tsx examples/desktop-demo/story/sound.ts --only flush,latch   # a new take of these (ELEVENLABS_TOKEN in .env)
```

## Re-recording

From the repository root:

```sh
# 1. A dev server for the app without hot reload (edits elsewhere cannot reload the page mid-take).
pnpm --dir apps/desktop exec vite --config ../../examples/desktop-demo/vite.demo.config.mjs --bypass-lock &

# 2. The take: frames, the app's render of the film and the poster go to $DEMO_TMP.
node examples/desktop-demo/record.mjs

# 3. The video and the poster.
node examples/desktop-demo/build.mjs

# Only when narration.json changes (needs ELEVENLABS_TOKEN in .env):
node --env-file=.env examples/desktop-demo/narration.mjs
```

| Variable | Default | |
|---|---|---|
| `DEMO_PORT` | `1431` | the dev server's port (`vite.demo.config.mjs`) |
| `APP_URL` | `http://localhost:1431/` | where `record.mjs` finds the app |
| `DEMO_TMP` | `<os tmp>/animestudio-desktop-demo` | frames (JPEG, a few hundred MB), the app's render, the poster, build intermediates; delete it afterwards |
| `DEMO_OUT` | `examples/desktop-demo/animestudio-desktop.mp4` | the video |
| `POSTER` | `examples/desktop-demo/poster.jpg` | the poster |
| `DEMO_PROJECT_SRC` | `demo.json`'s `project` | the project folder to show (copied, never changed) |
| `HEADED` | unset | `1` shows the browser while recording |
| `DEMO_CHAPTERS` | unset (all) | a partial take, to check a chapter without recording the others: `DEMO_CHAPTERS=animate` (ids: `cast`, `character`, `sets`, `scenes`, `animate`, `sequence`, `export`; the project is always opened). Not for `build.mjs` |

`demo.json` names what each chapter touches (the character and the look fields to change, the
set's layers, the scene and the moment to play, the sequence's cut, the export settings, the
film's cold-open moment). Its `animate` block is the Animate chapter: the `scene` and the `actor`
whose row gets the actions, the moment they are added `at`, the `gesture` (a clip of the
character) and how long it is left to play (`gestureFor`, seconds: the block's right edge is
dragged there), the `emotion` (a pose of its `emotion` control), and the stretch played afterwards
(`from`, for `play` seconds). `prompt` is the request shown on the AI card. `record.mjs` refuses to record with less than 4 GB free. Record when
the machine is otherwise idle: the screencast only gets the frames the browser manages to paint. `ffmpeg`, `ffprobe` and Google Chrome are needed;
`playwright-core` and `fflate` come from `apps/desktop`'s dependencies.
