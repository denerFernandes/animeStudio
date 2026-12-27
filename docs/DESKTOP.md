# animeStudio Desktop

animeStudio Desktop (`apps/desktop`) is an editor for whole productions: a project folder holding
the cast, the sets, the scenes and the episodes (sequences), edited with the same engine that
renders them. It runs as a native app on macOS, Windows and Linux (Tauri 2), and in a plain
browser for development and review (files kept in memory).

## Download

Get the installer for your system from the
**[latest release](https://github.com/denerFernandes/animeStudio/releases/latest)**:

| System | File |
|---|---|
| macOS, Apple silicon (M1 and later) | `animeStudio_<version>_aarch64.dmg` |
| macOS, Intel | `animeStudio_<version>_x64.dmg` |
| Windows 10/11, 64-bit | `animeStudio_<version>_x64-setup.exe` (or the `.msi`) |
| Linux, x86-64 | `animeStudio_<version>_amd64.AppImage`, `.deb` or `.rpm` |

### First run

The builds are not signed with an Apple or Microsoft certificate, so the system warns the first
time:

- **macOS**: drag animeStudio to Applications, then right-click it and choose **Open** (on macOS 15
  and later: **System Settings → Privacy & Security → Open Anyway**). If macOS says the app "is
  damaged", run `xattr -dr com.apple.quarantine /Applications/animeStudio.app`.
- **Windows**: on "Windows protected your PC", click **More info**, then **Run anyway**.
- **Linux**: `chmod +x animeStudio_*_amd64.AppImage` and run it (some distributions need
  `libfuse2`), or install the `.deb` / `.rpm`.

Video export needs [ffmpeg](https://ffmpeg.org/download.html) on the machine.

## Running it from source

| Command (from the repository root) | What it does |
|---|---|
| `pnpm --dir apps/desktop tauri:dev` | The desktop app with hot reload (needs [Rust](https://rustup.rs) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/)) |
| `pnpm --dir apps/desktop tauri:build` | Installers for the current OS in `apps/desktop/src-tauri/target/release/bundle/` |
| `pnpm --dir apps/desktop dev` | The same UI in a browser at <http://localhost:1420>, with an in-memory file system and the sample project |
| `pnpm --dir apps/desktop sample` | Regenerates the sample project (`apps/desktop/sample/puddle-park/`) |

On macOS the build writes `bundle/macos/animeStudio.app` and `bundle/dmg/animeStudio_<version>_<arch>.dmg`.
They are only ad-hoc signed (no Developer ID, not notarized): Gatekeeper asks before the first launch (right click →
*Open*). Video export runs the ffmpeg installed on the machine (`PATH`, the usual install folders,
or the path set in Settings); nothing else is needed at run time.

In the browser, files live in memory until the page reloads: export a project archive to keep your
work. Videos are only encoded by the desktop app; the browser renders PNG frames (downloaded as a
zip).

## Projects

A project is a folder:

```
My Show/
  project.animestudio.json     the manifest: name, size, fps, and the items below
  characters/<id>.toon.json    the cast
  sets/<id>.set.json           reusable locations
  scenes/<id>.scene.json       scenes
  sequences/<id>.sequence.json episodes
  audio/                       voice lines, lip sync cues, music
  assets/                      images and SVG art used by sets
  renders/                     videos (left out of archives)
```

Every document is a plain engine file (`toon.json`, `scene.json`, `sequence.json`, see
[FORMAT.md](FORMAT.md)) that the CLI and Remotion can use directly. A scene stays self-contained:
applying a set copies its layers and props into the scene.

**Start** from the welcome screen: *New project* (name, location, size, frame rate), *Open
project…* (a folder with `project.animestudio.json`), *Import archive…*, the *sample project*
(Puddle Park: three characters, a park, two scenes and an episode) or a recent project.

**Archives.** *Project → Export Project Archive…* writes a `.animestudio` file: the project folder
zipped without `renders/` and caches, to back up, move or share a production. *Import Archive…*
unpacks one into a new folder and opens it. Before anything is written, an archive is refused if it
has paths that escape their folder, absolute paths or symbolic links, if its two lists of files
disagree, or if it unpacks to more than 8 GB.

## The window

- **Rail** (left): the workspaces — Project, Cast, Character, Sets, Scenes, Sequence, Export
  (`Ctrl/Cmd+1…7`) — and Settings.
- **Title bar**: the project menu, the open documents as tabs (a dot marks unsaved changes; middle
  click or `Ctrl/Cmd+W` closes one; right click for more), undo / redo and the search box that opens
  the command palette.
- **Status bar**: validation of the active document, save state, the project's size and frame rate.

### Project

The dashboard: the contents by collection (click an item to open it), validation of every document
and the files they use (re-checked after every save; click a file to open it), the project's name,
size and frame rate, recently opened documents, and archive export / import.

### Cast

**The grid.** Every character of the project as a card: a thumbnail drawn by the engine (cached in
`.animestudio/thumbs/`, redrawn when the file changes), the name, the role, how it was made (a kit
builder or a hand-edited rig), how many scenes use it, and its tags. The search box filters by name,
id, role and tag (`tag:kid`, `role:lead`, `kind:cartoon` narrow it down); the tag chips, the role
list and the sort (manual order, name, role, kind) sit beside it. Click a card for its
detail view; `Ctrl/Cmd`+click and `Shift`+click select several (`Ctrl/Cmd+A` all, `Esc` none,
`Delete` deletes them); drag cards in manual order to reorder. The `…` and right-click menus offer
*Edit Rig*, *Edit Look…*, *Rename…* (`F2`), *Change Id…*, *Duplicate*, *Export .toon.json…* and *Delete…*, which
lists the scenes using each character and can keep the files.

**New Character** (`Ctrl/Cmd+Shift+C`) starts from a kit builder — Cartoon, Anime human, Animal,
Bird, Blob or Living prop — or a blank rig or an imported file. A builder opens a look form made
from the builder's fields, grouped as body, head and hair, face, outfit, accessories and style:
lists and segmented choices for every option (a value the kit does not know cannot be picked),
colour fields, numbers with their range, and checkboxes. The preview on the right rebuilds a moment
after each change (in a background worker; the anime human takes a few seconds) and shows the main
angle or the front, half, side and back views. *Presets* load the builder's sample looks,
*Randomize* rolls a new one, *Reset* goes back to the default. The character is saved as
`characters/<id>.toon.json`, and the project remembers the builder, the look and the options
(`source` in the manifest) so the look stays editable.

**The detail view** shows the character large with its clips (play, loop, scrub; choose the view
and the emotion they play in), a turnaround sheet of its views by its emotions (key ones first,
*All angles* / *All emotions* for the rest), the name, role, tags and notes, the scenes that use it
(click to open one) and its palette (colour overrides written into the rig; *Save Rig*). *Edit Look…*
(`Ctrl/Cmd+L`) reopens the look form and *Rebuild Rig* regenerates the rig — hand edits made in the
Character workspace are replaced (undo there brings them back). *Edit Rig* (`Ctrl/Cmd+E`) opens it
in the Character workspace; *Convert to a Hand-Edited Rig…* (in `…`) forgets the look so the rig is only edited
by hand. `Esc` goes back to the grid.

**Import** (`Ctrl/Cmd+I`, or drop files on the grid) takes `.toon.json` characters (validated; the
problems are listed when it is not a valid rig), SVG drawings (`@anime-studio/import-svg`) and
layered PSD, PSB and ORA files (`@anime-studio/import-psd`); both importers run in the app, with no
Node. Other files are reported and skipped. The palette has a command per builder (*New Cartoon
Character…*, …), *Import Characters…* and *Show Cast Member…*.

### Character

The [editor](EDITOR.md)'s Character workspace on a project document: the outliner, the viewport, the
timeline with curves and the pose library, and the inspector. Pick another character in the
toolbar's list. Edits are saved with `Ctrl/Cmd+S` or automatically (Settings); undo and redo keep a
separate history per document, and a drag is one step.

### Sets

The grid shows every set drawn by the engine, with its layer and prop counts and the scenes that
use it. *New Set…* (palette: *New Set…*) starts from a template: **Empty** (a background and a
ground line), **Outdoor** (sky, drifting clouds, hills in parallax, ground) or **Room** (wall and
wooden floor in one-point perspective with a window, from the kit's room helpers). Right click or
`…` on a card for *Rename…*, *Change Id…*, *Duplicate* and *Delete…* (lists the scenes using it).

Opening a set shows three panes:

- **Layers and props** (left), topmost first. Drag a row to reorder (the `z` values are rewritten
  as little as possible); the eye hides an item *in the editor only* and the lock stops it being
  picked on the stage. Both are kept under the set's `editor` key, which the engine ignores, so a
  hidden item still reaches scenes. `F2` or double click renames (the id is checked and references
  in cords and `camera.focus` follow).
- **Stage** (middle), drawn by the engine: the frame outline, optional 16:9 / 9:16 safe areas, the
  default camera, the ground line (drag it) and the marks (drag the pins). Click picks the drawn
  pixel under the pointer (full-frame backdrops and locked items are skipped by box select);
  `Shift` click adds or removes, a drag on empty space or on a backdrop draws a selection box.
  Drag moves (`Shift` keeps one axis, `Alt` while pressing duplicates), corner and edge handles
  scale (uniform from corners; `Shift` scales each axis freely, `Alt` from the centre), the round
  handle rotates (`Shift` snaps to 15°). Moves snap to the frame, its centre, the ground and the
  other items with guides; hold `Alt` or toggle snapping to move freely. Arrows nudge 1 px
  (`Shift` 10 px).
- **Inspector** (right). *Item*: id, hidden/locked, placement (x, y, scale linked or per axis,
  rotation, z), parallax, opacity; the art as SVG text, checked by the engine's sanitizer before
  it applies, with *Replace…* from a file; tile and scroll; blend and filter; for props the rigid
  body and the ground surface. Several items: opacity, flags and delete. *Set*: name, size,
  background, `world.ground`, default camera, lighting (ambient, grade, vignette), marks and the
  engine's validation.

**Adding**: the *Layer* and *Prop* menus add from a file (SVG is inlined with its ids namespaced;
PNG, JPEG, GIF and WebP are embedded as data URIs; either way the original is copied into
`assets/`), by pasting SVG text, or from built-in shapes: rectangle, ellipse, ground strip, sky
gradient, hill, cloud, tree, window, door.

**Preview** opens a test camera (pan, tilt, zoom) to check the parallax; *Play* sweeps it from side
to side. The drawing during a drag is patched in place, not recompiled.

**Applying to scenes** happens in the Scenes workspace. A set's items enter a scene with ids
prefixed `set.`; applying again replaces only what the set brought (the scene's own layers and
props stay), and the set's ground, walls, gravity, lighting and camera replace the scene's unless
the scene changed them. Marks and editor state are never copied. Because track channels split on
`.`, set items cannot be animated by scene tracks; animate a scene's own layer instead.

Shortcuts while a set is open: `Delete` deletes, `Ctrl/Cmd+D` duplicates, `Ctrl/Cmd+]` / `[` moves
forward / backward (`+Shift` to front / back), `Ctrl/Cmd+Shift+H` hides, `Ctrl/Cmd+Shift+L` locks,
`Ctrl/Cmd+A` selects all, `Esc` clears, `Ctrl/Cmd+Shift+;` toggles snapping, `Ctrl/Cmd+Shift+'`
safe areas, `Ctrl/Cmd+Shift+P` the preview, `Ctrl/Cmd+Shift+Space` plays it.

### Scenes

**The list.** Every scene of the project as a card: a poster frame drawn by the engine (a third of
the way in, with its characters), the scene's number, length, id, the set it is on and who is in
it. Click a card to open it; drag cards (or *Move Earlier / Later* in the `…` and right-click
menus) to reorder; *Rename…* (`F2`), *Change Id…*, *Duplicate* and *Delete…* (`Delete`; it warns
when a sequence uses the scene). **New Scene** (`N` on the list, or the palette) asks for a name,
a length, a set to start from and the cast members to put in it: the scene gets the project's size
and frame rate, the set's layers, props, ground, lighting and camera, and each cast member stands
on the ground — on the set's marks when it has them, else at free spots —, sized to about half the
frame and facing the middle.

**The editor** is the [editor](EDITOR.md)'s Scene workspace on the project's document: the preview
played by the engine (with the audio, lip sync and rigid bodies), the dopesheet, the action
inspector and validation, with undo, saving and autosave like every document. Its files come from
the project folder: characters from `characters/` (an open character's unsaved edits show at
once), lip sync cues and audio from `audio/` (decoded once). A missing file is listed under
*Files* and counted in the toolbar (*N missing*): **Fix…** points the reference at a file of the
project (the one with the same name is preselected).

On top of the editor's own tools (placing actors, props and layers on the stage, the camera tool
and *Key camera*, guides, resizing blocks — see [EDITOR.md](EDITOR.md#scene-workspace)):

- **Add Actor** (`Shift+A`, or **+ Add** on the Actors list): pick cast members from their
  thumbnails; each enters the scene's `characters` (with the path relative to the scene) and stands
  on the ground at a free spot. **×** on an actor removes it and its script actions, after asking.
- **Set**: *Apply* a set (or *Re-apply* the scene's own, after the set changed), or *Detach* it.
  Applying copies the set's layers and props in (ids `set.…`, replacing what a set brought before)
  and records the set on the scene in the project file.
- **Import Audio**: wav, mp3, ogg (with `.cues.json` lip sync files named like them) are copied into
  `audio/` (never overwriting) and registered in the scene, ready for a `say` or `sound` action.
- **Scene settings** (the inspector with nothing selected): size, frame rate, length, background,
  ground line, base camera.
- **Scenes** (the toolbar's first button) goes back to the list; the toolbar's list switches scenes.

Palette commands while a scene is open: *Add Actors from the Cast…* (`Shift+A`), *Import Audio…*,
*Apply Set: …*, *Detach Set*, *Key Camera Here* (`K`), *Place Tool* (`V`), *Camera Tool* (`C`),
*Flip Selected* (`H`), *Toggle 16:9 Guide*, *Toggle 9:16 Guide*, *Toggle Safe Areas*, *Show All
Scenes*; *New Scene…* from anywhere.

### Sequence

The sequences (episodes) are listed first: click one to open it, *New Sequence* (also in the palette)
asks for a name and starts with one shot. The editor opens the active sequence (the list is one
click away, under the toolbar's list button or *Show All Sequences*):

- **Scene bin** (left): the project's scenes with a poster frame and their length. Drag one onto
  the timeline to insert it where it drops, or double-click it (or press `Enter`) to add it after
  the selected shot. The scene is declared in the sequence's `scenes` map with a relative path.
- **Preview** (middle): the sequence evaluated with the engine (`compileSequence` /
  `evaluateSequence`) at the playhead, on the sequence's frame grid. The scenes are loaded with
  their rigid bodies baked, cached, and reloaded when they, their characters or their sets change
  (open documents show their unsaved edits). Playback mixes the shots' audio in Web Audio with the
  engine's gains (fades, ducking under speech), and the picture follows the audio clock.
- **Inspector** (right): the engine's validation messages and loading problems; the selected
  shot's scene, from, duration (or *to the end*), speed (negative plays backwards; anything but 1
  is silent), overlay and *mute speech*; the transition into it (type, duration, colour, wipe
  direction, iris centre — an actor, a prop or a point); and the sequence's size and frame rate.
- **Timeline** (bottom): a ruler, the shots on two alternating rows so crossfades show as
  overlaps, a poster and name on each block, a marker per transition (click to edit it), and an
  audio lane with waveforms. Click or drag the ruler to scrub. Drag a shot to reorder (the
  selection moves together); drag either edge to trim, snapping to frames, to the other shots'
  edges and to the playhead (trimming the start moves the shot's `from`). Click selects,
  `Ctrl/Cmd`-click toggles, `Shift`-click selects a range. The wheel scrolls; `Ctrl/Cmd`+wheel or a
  pinch zooms around the pointer.

| Shortcut | Action |
|---|---|
| `Space` | Play / pause |
| `←` / `→` (`Shift` for 10) | Previous / next frame |
| `↑` / `↓` | Previous / next cut |
| `Home` / `End` | Start / end |
| `L` | Loop playback |
| `S` | Split the shot at the playhead |
| `Ctrl/Cmd+D` | Duplicate the selected shots |
| `Delete` / `Backspace` | Delete the selected shots (a sequence keeps one) |
| `Ctrl/Cmd+A` | Select every shot |
| `=` / `-` / `Shift+Z` | Zoom in / out / fit |

Every edit is one undo step (a trim drag is one step), marks the document unsaved and autosaves.

### Export

Renders a scene or a sequence (the active document by default) with ffmpeg. `Ctrl/Cmd+Shift+E`
(*Export Video…*) opens it; *Export PNG Frames…* starts with PNG selected.

- **Formats:** MP4 (H.264), WebM (VP9, optional alpha), MOV (ProRes 422 HQ, or 4444 with alpha), GIF
  (palette per render, optional transparency) and PNG frames (a folder of `frame_00001.png`… plus
  `audio.wav`; no ffmpeg needed).
- **Settings:** size presets (document, 4K, 1080p, 720p, vertical, square or custom, fitted to the
  document's aspect), frame rate, a range in seconds, quality (Low / Medium / High / Lossless or an
  exact CRF), transparent background, audio on or off, and the output path (default: the project's
  `renders/`). A summary shows the frame count, the length and an estimated size.
- **Rendering:** each frame is evaluated with the engine, drawn as SVG and rasterised in the window
  (image files are inlined so they survive; fonts are the system's). Frames stream to ffmpeg in
  order, one in flight at a time, so a slow encoder holds the renderer back. The audio is mixed
  from the engine's audio events with the same arithmetic as the CLI, written as a WAV and muxed by
  ffmpeg.
- **Queue:** renders run one after another while you keep working. Each card shows the progress
  (frame n of N, fps, time left, the current frame), *Cancel*, ffmpeg's error when one fails, and
  *Reveal in Folder* / *Open* / *Retry* afterwards.
- **Without ffmpeg** the page shows how to install it (Homebrew, winget or apt) and *Set ffmpeg's
  Path…* opens Settings; PNG frames still export. In the browser preview nothing is encoded: PNG
  frames download as a zip.
- **Safety:** the desktop side only ever runs the ffmpeg binary it detected (or the one set in
  Settings). It checks every argument against an allow-list, accepts only absolute paths without
  `..`, requires the output to be the path you chose and reads no other input than the frames and
  the mix.

The *Project Archive* section exports or imports the whole project as one `.animestudio` file.

### Items in every collection

The cast, the sets, the scenes and the sequences share the same item actions, from each list's `…`
and right-click menus and from the palette: *Rename…* (`F2`), *Change Id…* (renames the file and
rewrites every reference to it in scenes, sequences and the manifest), *Duplicate* and *Delete…*
(it lists where the item is used, and can remove it from the project only and keep the file).

## Saving and undo

- `Ctrl/Cmd+S` saves the active document, `Ctrl/Cmd+Shift+S` saves every document.
- Autosave (on by default) saves edited documents a moment after the last edit; the delay is in
  Settings.
- Closing a tab, a project or the window with unsaved documents asks to save them first.
- Files are written atomically (a temporary file renamed over the old one).

## Commands and shortcuts

Every action is a command: the native menu, the palette (`Ctrl/Cmd+K` or `Ctrl/Cmd+Shift+P`), and
the shortcuts all run the same ones. `Ctrl/Cmd+/` lists the shortcuts.

| Keys | Command |
|---|---|
| `Ctrl/Cmd+K` | Command palette: run a command or go to any character, set, scene or sequence |
| `Ctrl/Cmd+Shift+N` | New project |
| `Ctrl/Cmd+O` | Open project |
| `Ctrl/Cmd+S`, `Ctrl/Cmd+Shift+S` | Save, save all |
| `Ctrl/Cmd+W` | Close the tab |
| `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` (or `Ctrl/Cmd+Y`) | Undo, redo (the active document) |
| `Ctrl/Cmd+1…7` | Workspaces |
| `Ctrl/Cmd+,` | Settings |
| `Ctrl/Cmd+/` | Keyboard shortcuts |

The character editor keeps its own keys (1 / 2 rig or animate, Space play, K key, F fit): see
[EDITOR.md](EDITOR.md).

## Settings

Theme (dark, light, or the system's), density (comfortable, compact), autosave and its delay, the
ffmpeg path (found on `PATH` and the usual install folders otherwise) and how many recent projects to
keep. Settings and recent projects are stored in the app's configuration folder (in the browser:
`localStorage`).

## For developers

The app's structure, the `Host` boundary between the UI and the native side, the project store and
the rules for adding a workspace are in
[apps/desktop/ARCHITECTURE.md](../apps/desktop/ARCHITECTURE.md). In short:

- the UI talks to the file system, dialogs and ffmpeg only through `Host` (`src/host/`), which has a
  Tauri implementation and an in-memory one used by the browser build and the tests;
- `src/project/store.ts` holds the open project and documents (per-document undo, dirty flags,
  save, renames that rewrite references);
- a workspace is a folder `src/workspaces/<id>/` exporting `workspace: WorkspaceDef`, registered in
  `src/app/registry.ts`, with its commands;
- `src/ui/` has the shared primitives (buttons, fields, panels, split panes, menus, dialogs, toasts,
  tree, thumbnails, and `Stage`, a pannable, zoomable canvas for anything drawn in scene units).

Tests: `pnpm test` at the root (the desktop's are in `apps/desktop/test/`); the Rust side has its
own (`cargo test` in `apps/desktop/src-tauri`).

**Icon and logo.** The app icon's master is `apps/desktop/icon/animestudio.svg` (1024 × 1024, the
tile with transparent margins); `animestudio-small.svg` is the drawing for small sizes (the
favicon, the rail's mark). To regenerate the platform icons in `src-tauri/icons/` after changing
it, rasterise the master to a 1024 px PNG and run `pnpm --dir apps/desktop tauri icon <png>`
(delete the `android/` and `ios/` folders it adds). The logo with its wordmark is
`docs/images/logo.svg` (and `logo-dark.svg` for dark backgrounds). Installers for every platform
are built by `.github/workflows/desktop-release.yml` when a `v*` tag is pushed and attached to the
tag's release; run by hand with no tag, the workflow is a dry run that builds the chosen branch on
every platform and keeps the installers as workflow artifacts.
