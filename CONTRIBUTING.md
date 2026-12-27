# Contributing to animeStudio

Thanks for helping! animeStudio is a deterministic 2D/2.5D cartoon animation engine: every frame
is a pure function of the documents and the time (`pose = f(document, time)`). Contributions are
welcome as issues, discussions and pull requests. This guide explains how the repository is laid
out, how to work on it and what a change needs before it can be merged.

## Getting started

Requirements: a current Node.js LTS and [pnpm](https://pnpm.io) 9. Rendering videos without a browser (the
promo, CLI renders) also needs `rsvg-convert` (librsvg), `ffmpeg` and ImageMagick (`magick`). Lip
sync from audio needs [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync/releases)
on your `PATH` (optional).

```bash
git clone https://github.com/denerFernandes/animeStudio.git
cd animeStudio
pnpm install
pnpm test          # all unit tests (vitest, from the repo root)
pnpm typecheck     # TypeScript, no emit
```

Useful commands:

| Command | What it does |
|---|---|
| `pnpm test` | Every package's tests. Run them from the root: the root config gives the slow 2.5D tests a 30 s timeout (120 s on CI) |
| `pnpm typecheck` | Type-checks packages and examples |
| `pnpm build` | Builds every package to `packages/*/dist` for npm (`scripts/build.ts`) |
| `pnpm schemas` | Regenerates `schemas/*.schema.json` after a change to the format (`packages/core/src/format/schema.ts`) |
| `pnpm run docs` | Builds the documentation site into `site/` (see [The documentation site](#the-documentation-site)) |
| `pnpm examples` | Rebuilds the example character, scene, audio and lip sync |
| `pnpm promo` | Renders the feature promo (`examples/promo`) |
| `pnpm readme:images` | Draws the pictures of the README with the engine as it is now (`docs/images`) |
| `pnpm bench` | Per-frame cost of `evaluateScene` and `frameToSVG` on shots of the example videos (see [Performance](#performance)) |
| `pnpm --dir apps/playground dev` | Live playground |
| `pnpm --dir apps/editor dev` | Visual editor |
| `npx tsx packages/cli/src/bin.ts --help` | The `toon` CLI from source |

## Repository layout

| Path | Contents |
|---|---|
| `packages/core` | Format schemas and validation, rig, poses (2D and 2.5D), physics, scenes, camera, lighting, FX, rendering |
| `packages/kit` | Ready-made characters (`cartoonCharacter`, `humanCharacter`), their clips (walks, runs, gestures, knock-downs) and building blocks |
| `packages/director` | Stages whole episodes from a staging + timed lines + a kit (`src/direct/`: one module per responsibility; `scene.ts` holds the per-block state, the others add its methods) |
| `packages/react`, `packages/remotion` | Renderers |
| `packages/rigid`, `packages/lipsync`, `packages/import-svg`, `packages/import-psd`, `packages/lottie`, `packages/cli` | Rigid bodies, lip sync, SVG and PSD/ORA import, Lottie export, the `toon` CLI |
| `apps/` | Editor, playground, the Remotion video project |
| `examples/` | Example character and scene, the feature promo |
| `docs/` | Format spec, API reference, director and editor guides, AI authoring guide |

`apps/video/sandbox/` is git-ignored: use it for local experiments and throwaway render scripts. The repository holds
only the library, its apps, its documentation and its examples: cartoons and series made with it live elsewhere. Rendered videos are
not committed (`*.mp4` is git-ignored): attach them to a release or link them on YouTube.

### Where things are: the scene engine

`packages/core/src/scene.ts` only re-exports the scene API; the code lives in
`packages/core/src/scene/`, one file per responsibility. Import from `./scene` (or the package),
not from the files inside, which are internal.

| File | Contents |
|---|---|
| `types.ts`, `errors.ts` | The compiled scene's types; `SceneError` and warnings |
| `compile.ts` | `compileScene`: actors, props, layers, camera, lighting and user tracks, the script loop, the finalize step |
| `context.ts`, `tracks.ts` | The state shared by the action compilers (`CompileContext`); `KeyBuffer` and small compile helpers |
| `actions.ts`, `stageActions.ts`, `fallActions.ts` | Script action compilers: actor and prop actions (`walkTo`, `say`, `grab`, …); stage actions (`camera`, `fx`, `particles`, `sound`, …); `fall` / `getUp` |
| `placement.ts`, `camera.ts` | Actor placement, riding and cartoon timing; the camera at a time |
| `targets.ts`, `actorPose.ts`, `props.ts` | Looks and reaches; an actor's pose (physics and face bakes, anchors); prop placement, hanging, cords |
| `smears.ts`, `drawing.ts`, `evaluate.ts` | Smears; frame drawing helpers (boil, afterimages, looks, impact frames); `evaluateScene` |

## Principles

These are what reviews check first.

1. **The engine owns behaviour.** A motion, a gesture or a rule (a run, a fall, an arm kept out of the
   head) is implemented once in the library and works for every character and every view. Do not
   work around an engine problem in a scene or an example; fix it in `core`, `kit` or `director`.
2. **Determinism.** No `Math.random()`, `Date.now()` or wall-clock state in evaluation. Randomness is
   seeded (by actor id, by line), and physics is baked. The same documents always render the same
   frames, in any order and in parallel.
3. **Generic, never content-specific.** No names of shows, characters or sets in `packages/`. The
   library speaks of builds, looks, props and marks.
4. **Smooth by default.** Characters animate on ones; hand-drawn options (twos, line boil, smears)
   stay opt-in.
5. **Backwards compatibility of documents.** Existing `*.toon.json` / `*.scene.json` keep working:
   new fields are optional, with defaults that reproduce today's output. When a default changes, say
   so in the pull request and in the docs.

## Documentation is part of every change

A change is not done until it is documented, in English:

- New or changed **public functions and types** → [docs/API.md](docs/API.md). A test
  (`packages/core/test/docs.test.ts`) fails when a core export is missing from it.
- New **format fields, channels, script actions, clip options** → [docs/FORMAT.md](docs/FORMAT.md),
  then `pnpm schemas`.
- New **director beats or options** → [docs/DIRECTOR.md](docs/DIRECTOR.md); things an AI author
  should know → [docs/AI_GUIDE.md](docs/AI_GUIDE.md).
- User-visible features → a line in [docs/FEATURES.md](docs/FEATURES.md). The [README](README.md) stays short: change it
  only for something a newcomer has to know. New command line options → [docs/CLI.md](docs/CLI.md).
- A change to how characters look → `pnpm readme:images`, which draws the README's pictures again.
- Changes to how the library is used (a new action, a renamed option, a new clip) → the matching
  agent skill in [skills/](skills) and its examples; `packages/cli/test/skills.test.ts` checks their
  frontmatter and links, and every example must still run.
- JSDoc on every export. Comments explain *why*, not just *what*, in the dense style of the existing
  code.

### The documentation site

`pnpm run docs` (`scripts/docs.ts`) builds the site into `site/` (git-ignored) with
[TypeDoc](https://typedoc.org): the API reference of every published package from its entry points,
each package's README as its page, the guides in `docs/`, this file, the changelog, the agent skills
and their references, and a gallery of the examples. Open `site/index.html`, or serve the folder
(`python3 -m http.server -d site`) to try the search.

- Pages are the markdown files themselves: write relative links between them as usual and they
  work on the site. Links to anything that is not a page (an example's source, a video, a folder)
  become links to the file on GitHub; a link to a missing file stops the build. A new guide or
  skill reference is picked up from the list at the top of `scripts/docs.ts` (skills and their
  `references/` are found automatically); the gallery's examples are listed there too.
- Any TypeDoc warning fails the build: a broken `{@link}`, or a type that an export's signature
  uses but the package does not export (export it, or — for an internal helper — add it to
  `NOT_EXPORTED` in `scripts/docs.ts`). CI runs `pnpm run docs --check` (convert and validate, no HTML).
- TypeDoc needs the TypeScript compiler API, which TypeScript 7 no longer ships, so it runs on
  TypeScript 6 (the `typescript-for-typedoc` dev dependency); the repo itself still compiles with 7.
- `.github/workflows/docs.yml` builds the site and deploys it to GitHub Pages
  (<https://denerfernandes.github.io/animeStudio/>, source **GitHub Actions**) on every push to
  `master`, and by hand. The gallery and the home page play the example videos, copied into
  `site/videos/`.

## Tests and visual checks

- Add tests next to the package you change (`packages/<name>/test/*.test.ts`). Prefer properties
  over snapshots: "the planted foot does not slide", "the arm is never inside the head in any view",
  "the back lands on the floor in both facings".
- Snapshots that pin existing output (e.g. `packages/kit/test/fixtures/walk-snapshot.json`) must only
  change on purpose; explain why in the pull request.
- **Look at what you change.** Anything that moves on screen (clips, gaits, poses, the 2.5D
  projection, lighting) needs renders checked by eye: several views (front, three-quarter, side,
  back), both facings, consecutive frames to catch pops. Render with `frameToSVG` and
  `rsvg-convert` (see `examples/promo/render.ts`), and attach before/after images to the pull
  request.

## Performance

`pnpm bench` (`scripts/bench.ts`) times `evaluateScene` and `frameToSVG` separately — median and
95th percentile in ms per frame, no rasterising — over 60 frames of representative shots of the
example videos (a two-character dialogue, walks, lighting and FX, a fight, a run, a five-character
turnaround). Options: `--frames <n>`, `--only <text>` (shots whose name contains it) and `--json`
(the results as JSON, to compare runs). Run it before and after a change to anything evaluated per
frame, on an otherwise idle machine, and quote both tables in the pull request. To find the hot
spots, profile it: `node --import tsx --cpu-prof scripts/bench.ts` and open the `.cpuprofile` in
Chrome DevTools.

A speed-up must never change a frame. Caches are keyed on everything their result depends on (at
full precision, or on immutable compiled objects), never on the time or on what was rendered
before, and are bounded. `packages/core/test/perf-determinism.test.ts` renders the benchmark shots
in order, in reverse and shuffled and checks every SVG against hashes captured before the caches
(`packages/core/test/fixtures/perf-golden.json`); regenerate them (`UPDATE_GOLDEN=1`) only for a
change meant to alter the pictures.

## Commits and pull requests

- Branch from `master`; keep a pull request to one topic.
- Commit messages: a short summary of what the change does for users of the library, in the present
  tense (look at `git log` for the style), with details in the body when needed.
- Before opening a pull request: `pnpm test` and `pnpm typecheck` pass, the docs are updated,
  schemas are regenerated if the format changed, and renders are attached for visual changes.
- Do not commit generated media other than the documented examples, local sandboxes, secrets
  (`.env*`) or editor settings.

## Review, merging and releases

- `master` is protected: changes land only through pull requests, with the CI green (typecheck,
  tests, schemas up to date) and an approving review from a code owner. Pull requests are squash
  merged, so the pull request's title becomes the commit summary.
- Add a line under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md) for anything a user of the
  library would notice.
- Releases are tagged `vX.Y.Z` from `master` with every package (and `.claude-plugin/plugin.json`) at the same version, the changelog
  section moved under the new version, and a short video of what changed (see `examples/whats-new`).
- Publishing to npm (maintainers): with every package at the new version and the tag pushed,
  `pnpm build` then `pnpm -r publish --access public` (pnpm turns the `workspace:*` dependencies
  into the version and the manifests' `publishConfig` points them at `dist/`). Check a package
  first with `pnpm pack` in its folder.
- By contributing you agree that your work is released under the [MIT license](LICENSE) and to follow
  the [code of conduct](CODE_OF_CONDUCT.md).

## Reporting bugs and proposing features

Open an issue with:

- what you did: the smallest scene or character document that shows it (JSON or code);
- what you expected and what happened — a rendered frame or a short clip helps a lot;
- for render problems, the output of `toon debug <doc>` and, for flickers in a video,
  `toon doctor <video> <doc>`.

Feature proposals are easiest to discuss with a sketch of the format (the JSON an author would
write) and a reference (a drawing, a frame from an animation, an animator's guide).
