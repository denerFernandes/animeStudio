# animeStudio Desktop — architecture and build plan

A professional visual editor for animeStudio productions, shipped as a desktop app for Windows,
macOS and Linux with **Tauri 2**. It manages a whole production as a **project**: the cast, the
characters' rigs and clips, the sets, the scenes, the sequences (episodes) and the export to video.

It edits the engine's own documents (`*.toon.json`, `*.scene.json`, `*.sequence.json`), so a
project made here renders with the `toon` CLI, Remotion and AI pipelines unchanged.

This file is the contract between the people (and agents) building the app. Everything here is
in English, like the rest of the repository.

## Stack

| Piece | Choice |
|---|---|
| Shell | Tauri 2 (stable), Rust backend in `src-tauri/` |
| UI | React 19, TypeScript, Vite 8 (same versions as `apps/editor`) |
| State | `zustand` for app/project state; the existing reducers for documents being edited |
| Styling | Plain CSS with design tokens (`src/ui/tokens.css`), no CSS framework |
| Icons | `lucide-react` |
| Engine | `@anime-studio/core`, `react`, `kit`, `director`, `rigid`, `import-svg`, `import-psd`, `lipsync` (workspace packages) |
| Reuse | `@anime-studio/editor` (the browser editor): its pure modules and its Character / Scene workspaces are embedded, not copied |
| Tests | vitest (`apps/desktop/test/**/*.test.ts`, picked up by the root config) |

No network access is needed at run time. No telemetry.

## The host boundary

The UI never calls Tauri directly. Everything outside the webview goes through one interface,
`Host` (`src/host/types.ts`), with two implementations:

- `src/host/tauri.ts` — `invoke` of the Rust commands plus `@tauri-apps/plugin-dialog`.
- `src/host/memory.ts` — an in-memory file system seeded with the sample project, downloads for
  "save", file inputs for "open". Used by `pnpm dev` in a plain browser and by the tests, so the
  whole UI can be developed, tested and reviewed without the native shell.

`src/host/index.ts` picks one at start (`"__TAURI_INTERNALS__" in window`).

```ts
interface Host {
  kind: "tauri" | "memory";
  // Files: paths are absolute, "/"-separated on every OS (the Rust side converts).
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;     // atomic (temp file + rename), creates parent dirs
  readBytes(path: string): Promise<Uint8Array>;
  writeBytes(path: string, bytes: Uint8Array): Promise<void>;
  list(dir: string): Promise<{ name: string; dir: boolean; size: number; modified: number }[]>;
  exists(path: string): Promise<boolean>;
  mkdir(path: string): Promise<void>;
  remove(path: string): Promise<void>;                        // file or folder (recursive)
  rename(from: string, to: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  // Dialogs
  pickFolder(o?: { title?: string; defaultPath?: string }): Promise<string | null>;
  pickFile(o?: { title?: string; filters?: Filter[]; multiple?: boolean }): Promise<string[] | null>;
  pickSave(o?: { title?: string; defaultName?: string; filters?: Filter[] }): Promise<string | null>;
  confirm(message: string, o?: { title?: string; danger?: boolean; okLabel?: string }): Promise<boolean>;
  // Project archives (.animestudio = zip of the project folder)
  exportArchive(projectDir: string, archivePath: string): Promise<void>;
  importArchive(archivePath: string, intoDir: string): Promise<string>;   // returns the project folder
  // App data
  recent(): Promise<RecentProject[]>;
  setRecent(list: RecentProject[]): Promise<void>;
  settings(): Promise<AppSettings>;
  setSettings(s: AppSettings): Promise<void>;
  reveal(path: string): Promise<void>;                        // show in Finder / Explorer
  setTitle(title: string): Promise<void>;
  // Native menu and window (no-ops in the memory host)
  onMenu(handler: (commandId: string) => void): () => void;    // a native menu item was chosen
  onCloseRequested(handler: () => void): () => void;           // the window's close button, while guarded
  setCloseGuard(on: boolean): Promise<void>;                    // on while documents are unsaved
  quit(): Promise<void>;
  // Video export (see "Export")
  ffmpeg(path?: string): Promise<{ found: boolean; path?: string; version?: string }>;  // path: Settings' ffmpeg
  renderStart(o: RenderJob): Promise<string>;                 // job id
  renderFrame(job: string, png: Uint8Array): Promise<void>;   // frames in order
  renderFinish(job: string): Promise<{ path: string }>;
  renderCancel(job: string): Promise<void>;
}
```

Rust commands mirror these one to one (`fs_read_text`, `fs_write_text`, …, `archive_export`,
`archive_import`, `app_recent`, `render_start`, …). They are plain `#[tauri::command]` functions
returning `Result<T, String>`; binary payloads use `tauri::ipc::Response` / raw request bodies,
not JSON arrays of numbers. Archive import refuses entries that escape the target folder
(zip slip) and symlinks.

## Project format

A project is a folder. `project.animestudio.json` at its root is the manifest; everything else is
the engine's documents plus media, referenced by paths relative to the document that names them.

```
MyShow/
  project.animestudio.json
  characters/<id>.toon.json
  sets/<id>.set.json
  scenes/<id>.scene.json
  sequences/<id>.sequence.json
  audio/        *.wav *.mp3 *.ogg, *.cues.json (lip sync)
  assets/       images and SVG drawings used by sets and props
  renders/      exported videos (not included in archives)
  .animestudio/ thumbnails and caches (not included in archives)
```

```jsonc
// project.animestudio.json
{
  "format": "animestudio-project",
  "version": 1,
  "name": "My Show",
  "width": 1920, "height": 1080, "fps": 30,
  "cast": [
    { "id": "pip", "name": "Pip", "file": "characters/pip.toon.json",
      "role": "lead", "notes": "", "tags": ["kid"],
      // Present while the character still comes from a kit builder: the look is edited as a
      // form and the rig regenerated. Removed by "Convert to a hand-edited rig".
      "source": { "builder": "cartoon", "look": { /* CartoonLook */ }, "options": { /* … */ } } }
  ],
  "sets":      [ { "id": "kitchen", "name": "Kitchen", "file": "sets/kitchen.set.json" } ],
  "scenes":    [ { "id": "s01", "name": "Breakfast", "file": "scenes/s01.scene.json", "set": "kitchen" } ],
  "sequences": [ { "id": "ep01", "name": "Episode 1", "file": "sequences/ep01.sequence.json" } ]
}
```

```jsonc
// sets/<id>.set.json — a reusable location: what a scene needs besides its actors and script
{
  "format": "animestudio-set",
  "version": 1,
  "width": 1920, "height": 1080,
  "background": "#BDE6F5",
  "layers": [ /* Layer, as in a scene */ ],
  "props":  [ /* Prop, as in a scene */ ],
  "world":  { "ground": 900 },          // optional, as in a scene
  "lighting": { },                      // optional, as in a scene
  "camera": { },                        // optional default camera
  "marks": [ { "id": "door", "x": 300, "y": 900 } ]   // named places actors can be put at
}
```

Applying a set to a scene copies its `background`, `layers`, `props`, `world`, `lighting` and
`camera` into the scene (ids prefixed `set.` so re-applying replaces only what came from the set).
The scene document stays self-contained: the engine knows nothing about sets.

Scenes reference characters as `../characters/<id>.toon.json` and audio as `../audio/<file>`.
Ids are `[a-z0-9][a-z0-9-]*`, unique per kind; renaming an id rewrites every reference in the
project (scenes' `characters` maps and actors, sequences' `scenes` maps, the manifest).

The project model lives in `src/project/`: `schema.ts` (zod, with clear messages), `paths.ts`,
`project.ts` (pure operations on the manifest: add / remove / rename / duplicate / reorder, all
unit tested), `io.ts` (load / save / create through the `Host`), `store.ts` (zustand).

**Export / import**: `File → Export project…` writes `<name>.animestudio`, a zip of the folder
without `renders/` and `.animestudio/`. `File → Import project…` unpacks one into a folder the
user picks and opens it. Single documents can also be imported (a `.toon.json`, an SVG or
PSD / ORA drawing through `import-svg` / `import-psd`, a `.scene.json` with its files) and
exported (a character, a scene with the files it refers to).

## Application shell

```
┌──┬───────────────────────────────────────────────────────────────┐
│  │ Title bar: project name · document tabs · undo/redo · search  │
│R │───────────────────────────────────────────────────────────────│
│a │                                                               │
│i │                    Workspace (one per module)                 │
│l │                                                               │
│  │───────────────────────────────────────────────────────────────│
│  │ Status bar: validation count · save state · zoom · fps        │
└──┴───────────────────────────────────────────────────────────────┘
```

- **Activity rail** (left, icons with tooltips): Project, Cast, Character, Sets, Scenes,
  Sequence, Export, and Settings at the bottom.
- **Document tabs**: open characters, sets, scenes and sequences; a dot marks unsaved changes;
  middle click or `Ctrl/Cmd+W` closes (asking when unsaved).
- **Command palette** (`Ctrl/Cmd+K`): every command, plus "go to" any cast member, set, scene.
- **Commands** (`src/app/commands.ts`): one registry `{ id, title, shortcut?, run, enabled? }`
  feeding the palette, the shortcuts and the native menu. Workspaces register their own.
- **Saving**: every document has its own undo history and dirty flag; `Ctrl/Cmd+S` saves the
  active one, `Ctrl/Cmd+Shift+S` saves all, autosave (setting, default on, 2 s after the last
  edit). Closing the window with unsaved documents asks.
- **Theme**: dark by default, light available, follows the system when set to "auto".
- **Welcome screen** (no project open): New project, Open, Import archive, recent projects,
  "Open the sample project".

### Design language

Modern, calm, dense where it matters — the feel of a professional creative tool (Figma, Linear,
Blender 4's dark theme), not a web dashboard. Tokens in `src/ui/tokens.css`: a near-black neutral
ramp for dark, a warm-white ramp for light, **one** accent (`--accent`, the coral red of the
animeStudio logo, `#e4473b`) used only for the primary action and the selection; 4 px spacing
grid; radius 6 / 10; 12–13 px UI text in the system font; tabular numbers in inspectors and
timecodes; 120–160 ms transitions on hover/focus only. Every interactive control has a visible
focus ring and a tooltip with its shortcut. Empty states say what to do next and offer the
action as a button.

Shared primitives in `src/ui/` (owned by the foundation, used by every workspace): `Button`,
`IconButton`, `Field` (label + control), `NumberField` (drag to scrub, arrows, expressions kept
simple), `TextField`, `Select`, `Checkbox`, `ColorField`, `Segmented`, `Tabs`, `Panel`
(titled, collapsible), `SplitPane` (resizable, sizes remembered), `Menu` / `ContextMenu`,
`Dialog`, `Tooltip`, `Toast`, `EmptyState`, `Tree`, `Thumbnail`, `Stage` (pan / zoom canvas with
rulers and fit, hosting a `ToonFrame` and an overlay for handles).

## Workspaces

Each workspace is a folder under `src/workspaces/<name>/` exporting one component and its
commands from `index.tsx`. A workspace owns its folder; it imports from `src/ui`, `src/project`,
`src/host`, `src/app` and the engine packages, never from another workspace.

| Workspace | What it does |
|---|---|
| `project` | Dashboard: name, size, fps; counts and recent documents; validation of the whole project; export / import |
| `cast` | The cast as a grid of cards with live thumbnails: create from a kit builder (`cartoonCharacter`, `humanCharacter`, `animalCharacter`, `birdCharacter`, `blobCharacter`, `livingPropCharacter`) through a form over its look with a live preview; import (`.toon.json`, SVG, PSD / ORA); duplicate, rename, delete (warning where it is used); role, tags, notes; a detail view with the turnaround (views × emotions), the clips playing, palette overrides, "Edit rig" and "Convert to a hand-edited rig" |
| `character` | Rig and animate one character: the editor's Character workspace (outliner, viewport, timeline, curve editor, pose library, inspector) on a project document |
| `sets` | The sets as a grid; the set editor: a stage with the layers and props drawn by the engine, dragged, scaled and rotated in place; a layers / props list in draw order (reorder, hide, lock); an inspector (placement, parallax, opacity, art from an SVG or image file in `assets/`, blend); background, ground line, marks; a parallax preview by panning a test camera; templates to start from (empty, outdoor, room) |
| `scenes` | The scenes as a list; the scene editor: the editor's Scene workspace (preview, dopesheet, action inspector, validation) on a project document, plus: add actors from the cast, apply a set, place actors and props by dragging on the stage, scene settings |
| `sequence` | An episode as shots on a timeline: add scenes as shots, reorder by dragging, trim (`from`, `duration`), speed, transitions between shots, preview with `evaluateSequence` and the audio |
| `export` | Render a scene or a sequence: format (MP4 H.264, WebM VP9, MOV ProRes, GIF, PNG frames), size, fps, range, quality, transparent background, audio on/off; progress with a preview frame, time left, cancel; a render queue; "Reveal in folder". Also the project archive export |

### Reusing `apps/editor`

`@anime-studio/editor` gains an `exports` map for its source modules. Its two workspaces take
their document from props instead of `localStorage`, so they run both in the browser editor
(unchanged behaviour: its own `App.tsx` passes the autosave) and embedded here:

```ts
<CharacterWorkspace doc fileName onChange(doc, gesture) onSave?(doc) history? toolbar? onDropFiles? shortcuts? />
<SceneWorkspace doc fileName files loading? onChange(doc, gesture) onSave?(doc, validation) history? toolbar? onDropFiles? shortcuts? />
```

- `files` (characters, lip sync, audio) are loaded by the parent (the browser editor's
  `SceneEditor.tsx`, or the desktop scenes workspace from the project folder); `loading` shows
  the spinner meanwhile. There is no `loadFiles` prop.
- `history` (`{ canUndo, canRedo, undo(), redo(), endGesture() }`) hands undo to the host: the
  desktop project store keeps one history per document, and edits arrive through
  `onChange(doc, gesture)` where edits sharing a gesture id are one undo step. Without it the
  workspace keeps its own history (the browser editor).
- `shortcuts: "workspace"` leaves save / undo / redo keys to the host (the desktop shell's
  command registry); `"all"` (default) handles them inside.
- The panels' `alert` / `confirm` / `prompt` go through `@anime-studio/editor/dialogs`;
  the desktop sets them to its own dialogs with `setEditorDialogs` (native webviews do not all
  implement `window.prompt`).
- The editor's CSS is scoped under `.editor`, its colour variables live in `theme.css` (browser
  only); the desktop maps them onto its tokens in `.editor-host` (`src/app/app.css`).

The browser editor must keep working exactly as documented in `docs/EDITOR.md`, and its tests
must keep passing.

### Export pipeline

Frames are evaluated in the webview with the engine (`evaluateScene` / `evaluateSequence` →
`frameToSVG`), rasterised there (SVG → `Image` → `OffscreenCanvas` → PNG), and streamed in order
to the Rust side, which pipes them into **ffmpeg** (found on `PATH` or set in Settings) with the
audio mix built from the engine's audio events (the same filter graph as
`packages/cli/src/mix.ts`). Without ffmpeg, PNG frames plus `audio.wav` instructions are still
exported, and the app says how to install ffmpeg. Rendering runs outside React (a worker-like
async loop with back-pressure), reports progress to the store, and can be cancelled.

## Rust backend (`src-tauri/`)

`src/lib.rs` registers the commands; one module per area: `fs.rs`, `archive.rs` (crate `zip`),
`appdata.rs` (recent projects and settings as JSON in the app config dir), `render.rs` (ffmpeg
child processes keyed by job id), `menu.rs` (native menu emitting command ids to the webview).
Capabilities are minimal: the dialog plugin and the app's own commands; no shell plugin, no
blanket `fs` plugin scope. Errors are strings fit to show to the user. `cargo clippy` clean,
unit tests for the archive (round trip, zip slip) and path handling.

## Quality bar

- `pnpm typecheck` (root) and `pnpm test` (root) pass; `pnpm --dir apps/desktop build` builds
  the web bundle; `cargo check` and `cargo test` pass in `src-tauri`.
- Pure logic (project operations, set application, id renames, shot layout, render planning)
  is unit tested.
- Nothing in the lib packages changes behaviour for existing users. A new lib function or field
  must land with its `docs/API.md` / `docs/FORMAT.md` / `docs/FEATURES.md` entry.
- User-facing text in English. No `any` without a reason in a comment.
- Documentation: `docs/DESKTOP.md` (user guide, kept current by whoever adds a feature) and a
  section in the root `README.md`.

## Build phases

1. **Foundation** (one agent, first): the Tauri app, the Rust commands, the host boundary with
   both implementations, the project model and store, the shell (rail, tabs, palette, commands,
   saving, theme, welcome screen), the UI primitives, the `apps/editor` embedding refactor, the
   `project` and `character` workspaces, a sample project, and a placeholder for each remaining
   workspace.
2. **Workspaces** (agents in parallel, one folder each): `cast`, `sets`, `scenes`,
   `sequence` + `export` (with `src-tauri/src/render.rs`).
3. **Integration and validation** (orchestrator): builds, tests, the app driven in the browser
   (memory host) and in the native window, a review pass, documentation, commit.

## Phase 1 notes (as built)

- `src/project/sets.ts` holds `applySet` / `removeSet` (a set's layers and props are copied into
  a scene with ids prefixed `set.`, so re-applying replaces only what a set brought).
- The sample project lives in `apps/desktop/sample/puddle-park/` (generated by
  `pnpm --dir apps/desktop sample` from the examples and the kit); the memory host is seeded with
  it at `/projects/Puddle Park`, the Tauri host copies it into a folder the user picks.
- Every workspace is registered in `src/app/registry.ts` (rail order, `Mod+1…7`); a workspace
  folder exports `workspace: WorkspaceDef` from its `index.tsx`. The cast / sets / scenes /
  sequence placeholders share `src/app/Placeholder.tsx` and `src/app/ItemList.tsx`; full
  workspaces replace their own folder and may drop those.
- The root `pnpm typecheck` also typechecks `apps/editor` and `apps/desktop`.
- Menu accelerators and the webview's keydown handler can both fire for one key press;
  `runCommand` drops a second run of the same command within 250 ms.

