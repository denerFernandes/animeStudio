# animeStudio Editor

A browser-based visual editor for `toon` characters — rigging (bones, parts, IK, physics) and
animation (clips on a keyframe timeline with a curve editor and a pose library) — and for scenes:
a scene's script on a dopesheet, played by the engine. It edits the same `*.toon.json` and
`*.scene.json` documents the engine renders, so anything made here works in scenes, Remotion and
AI pipelines unchanged.

Run it with `pnpm --dir apps/editor dev`. The **Character / Scene** switch at the left of the
toolbar picks the workspace (remembered by the browser).

## Character workspace

### Layout

```
┌────────────┬──────────────────────────────────────────┬─────────────┐
│ Outliner   │ Viewport (pan / zoom, skeleton, handles) │ Inspector   │
│  bones     │                                          │  selection  │
│  parts     │                                          │  properties │
│  poses     ├──────────────────────────────────────────┤             │
│            │ Timeline (Keys | Curves)                 │             │
└────────────┴──────────────────────────────────────────┴─────────────┘
```

### Modes

| Mode | What dragging does | Notes |
|---|---|---|
| **Rig** | Drag a joint to move the bone's `from`, drag a tip to move its `to` (setup space) | Art stays in setup space (bind pose) |
| **Animate** | Drag a bone to rotate it, drag an IK handle to move its target — keys are written at the playhead in the current clip (auto-key) | Onion skin shows the pose before/after |

### Features

- **Documents**: new, open (file picker or drag & drop), save (download), autosave to the browser,
  undo / redo (Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z), live validation with the engine's messages.
- **Outliner**: bone hierarchy (select, add child, delete), parts in draw order (select,
  reorder).
- **Inspector**:
  - bone: id (rename updates every reference), parent, from/to, mass, rotation limits,
    inheritance;
  - part: bone, z, opacity, art markup, hose widths, style;
  - key: time, value, easing;
  - clip: name, duration, loop, stride;
  - JSON sections (palette, art, IK, physics, controls, behaviors, anchors, colliders) with
    validation before applying.
- **Timeline**: clip selector, new / duplicate / delete clip, tracks per channel, add a track for
  any channel, keyframe diamonds (click to select, drag to retime, Delete to remove, double-click
  a row to add a key), playhead scrubbing, play / pause / loop, speed. **Keys | Curves** switches
  the lanes for the curve editor; double-clicking a track's name opens it there.
- **Curve editor**: the selected channel's value over the clip exactly as the engine samples it
  (auto splines, every named ease of `EASING_NAMES`, `step` holds, custom beziers). Drag a key in
  time and value (the scale stays still while dragging), double-click to add a key, pick the ease
  arriving at the selected key; with `(bezier)` its two handles appear on the curve and drag
  freely in value (time is kept inside the segment, as CSS cubic-bezier requires). Vector channels
  (IK targets, offsets) show their x or y.
- **Pose library** (under Parts): **Save** keeps the pose at the playhead under a name — the
  selected bone and its children, or every track of the clip; click a saved pose to key it at the
  playhead (channels the rig lacks are skipped and counted). **Copy** / **Paste** (Ctrl/Cmd+C,
  Ctrl/Cmd+V) carry the pose at the playhead to another time, clip or character. The library lives
  in the browser (`localStorage`) and exports to / imports from a JSON file
  (`[{ name, character?, channels: { <channel>: value } }]`).
- **Viewport**: pan (drag the background), zoom (wheel), skeleton overlay, click art to
  select its part, onion skin, ground line and origin.

### Shortcuts

| Key | Action |
|---|---|
| `1` / `2` | Rig / Animate mode |
| `Space` | Play / pause |
| `←` / `→` | Step one frame (1/60 s) |
| `K` | Key the selected bone's rotation at the playhead |
| `Delete` | Delete the selected keyframe |
| `F` | Fit the character in the viewport |
| `Ctrl/Cmd+Z`, `Shift+Ctrl/Cmd+Z` | Undo / redo |
| `Ctrl/Cmd+S` | Save (download) |
| `Ctrl/Cmd+C`, `Ctrl/Cmd+V` | Copy the pose at the playhead / paste it as keys |

Editing a key on the loop seam (t = 0 or t = duration) of a looping clip also updates the key at
the other end, so cycles stay seamless. Keys snap to 1/60 s.

## Scene workspace

```
┌────────────┬──────────────────────────────────────────┬─────────────┐
│ Actors     │ Preview (the engine's frames)            │ Inspector   │
│ Props      │                                          │  action or  │
│ Layers     ├──────────────────────────────────────────┤  scene      │
│ Files      │ Dopesheet (camera, actors, props, scene, │ Validation  │
│            │ audio rows; blocks; waveforms; playhead) │             │
└────────────┴──────────────────────────────────────────┴─────────────┘
```

- **Open…** takes a `*.scene.json` together with the files it refers to (characters, lip sync
  cues, audio), matched by file name; **Add files…** adds the ones still missing (listed under
  Files). **Example: Hello** loads the bundled example with its files.
- **Preview**: the scene compiled with `compileScene` and drawn with `evaluateScene`, the
  renderer's own pipeline; play / pause with the audio mixed in (Web Audio), scrub the ruler,
  step frames. While the script has an error the preview keeps the last scene that compiled (or,
  right after opening a broken scene, the scene without its failing actions). Rigid bodies are
  not simulated here (`@anime-studio/rigid` is not loaded): dynamic props stay where their own
  tracks put them.
- **Dopesheet**: one row for the camera (`camera`, `shake`, `transition`), each actor, each prop
  with actions of its own, the scene (effects, lighting) and audio (`sound`); actions naming an
  undeclared actor get a row of their own. Each script action is a block from `at` over its
  duration as the engine computes it (a clip's length over its speed — a looping clip stays on
  to the end of the scene, under later plays —, a walk's distance over its speed, a line's audio
  or cues, an effect's default length); overlapping blocks stack into sub-lanes; `say` and
  `sound` blocks draw their audio's waveform. Click to select (Shift adds), drag to retime
  (snapped to frames; the selection moves together, as one undo step), the **+** menu of a row
  adds an action at the playhead filled with valid defaults (the actor's clips, poses, the
  scene's audio and lip sync). Blocks with validation errors are outlined red.
- **Inspector**: the selected action as a form — numbers, text, booleans, choices from the scene
  and its characters (actors, props, clips, controls and their poses, audio, lip sync, anchors),
  JSON for the rest — fields added or removed, the whole action as JSON, duplicate, delete, go
  to. With nothing selected: the scene's size, fps, duration and background.
- **Save** (Ctrl/Cmd+S) downloads the `.scene.json`; it is validated first (schema, script and
  the loaded characters) and asks before saving a scene with errors. The scene autosaves to the
  browser, with undo / redo.

| Key | Action |
|---|---|
| `Space` | Play / pause |
| `←` / `→`, `Home` | Step one frame / back to the start |
| `Delete` / `Backspace` | Delete the selected actions |
| `Ctrl/Cmd+D` | Duplicate the selected action at the playhead |
| `Ctrl/Cmd+Z`, `Shift+Ctrl/Cmd+Z` (or `Ctrl/Cmd+Y`) | Undo / redo |
| `Ctrl/Cmd+S` | Save (download, validated) |

## Architecture

| File | Responsibility |
|---|---|
| `src/doc.ts` | Pure document operations (setup-form conversion, keys, tracks, bones, parts, rename) — unit tested |
| `src/store.ts` | Editor state, reducer, undo / redo history, autosave |
| `src/Viewport.tsx` | Rendering (via `@anime-studio/react` render nodes), hit-testing, drag interactions |
| `src/Timeline.tsx` | Tracks and keys; the Keys / Curves switch |
| `src/curves.ts`, `src/CurveEditor.tsx` | Curve sampling, value ranges and bezier handles (pure, unit tested); the curve view |
| `src/poses.ts`, `src/PoseLibrary.tsx` | Capture / apply poses, the stored library (pure, unit tested); the library panel and copy / paste |
| `src/Outliner.tsx`, `src/Inspector.tsx` | Panels |
| `src/scene-model.ts` | The dopesheet model: rows, block durations, lanes, retiming, adding / editing / deleting actions, action templates, waveform peaks, file matching (pure, unit tested) |
| `src/scene-store.ts` | Scene workspace state, reducer, undo / redo with drag gestures as one step, autosave |
| `src/scene-assets.ts` | Loading a scene's characters, lip sync and audio (decoded with Web Audio) from picked files or URLs |
| `src/SceneWorkspace.tsx`, `src/SceneTimeline.tsx`, `src/ActionInspector.tsx` | The scene workspace, its dopesheet and its inspector |

The editor never keeps a separate model: the `ToonDoc` (or `SceneDoc`) is the single source of
truth, compiled with `compileRig` (or `compileScene`) on every change; previews use the same scene pipeline as rendering (including
baked physics), so what you see is what Remotion renders.

## Next steps

- Mesh weight painting for `skinned` parts.
- Scene workspace: place actors, props and layers by dragging in the preview; edit the camera
  path on the stage; resize blocks to set `duration`; rigid-body simulation in the preview
  (loading `@anime-studio/rigid` in the browser).
- Sequences (`*.sequence.json`): shots on a timeline.
- Curve editor: several channels at once, tangent handles for auto keys, box selection.
- Pose library: mirror a pose left ↔ right.
