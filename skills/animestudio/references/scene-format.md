# Scene documents: the essentials

Read this when writing or editing a `*.scene.json` (or the same object in TypeScript). It is a
map, not the spec: the full field tables are in
https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md (§3 scenes, §4
sequences). Characters, sets, scripts and motion have their own sibling skills.

## Conventions (FORMAT §1)

- Lengths in px (SVG user units), **y down**, angles in **degrees clockwise**, time in seconds.
- Colours: any CSS colour; hex colours interpolate smoothly in tracks.
- A character's origin is on the ground between its feet; actor `x, y` puts that point in the
  scene. Characters face right; `flip: true` faces left.
- Character channels are **offsets from the rest pose**; scene placement channels (actor `x`,
  camera…) are absolute.

## Skeleton of a scene

```jsonc
{
  "$schema": "./schemas/scene.schema.json",   // optional: `toon schema --out schemas` for editor completion
  "format": "toon-scene", "version": 1,        // required
  "width": 1920, "height": 1080, "fps": 30, "duration": 8,   // required
  "characters": { "hero": "hero.toon.json" },  // required: id → path (relative to this file)
  "background": "#cfeaf5",
  "audio":   { "l1": "audio/l1.wav" },          // id → file, used by `say` / `sound`
  "lipsync": { "l1": "audio/l1.cues.json" },    // id → Rhubarb-style mouth cues
  "camera":  { "x": 960, "y": 540, "zoom": 1 },  // the scene point at the centre of the frame
  "world":   { "gravity": [0, 1800], "ground": 900 },        // rigid bodies, surfaces
  "lighting": { … }, "animation": { … },        // optional looks (sets skill / animation skill)
  "layers":  [ { "id": "sky", "art": "<rect …/>", "parallax": 0, "z": -100 } ],
  "actors":  [ { "id": "hero", "character": "hero", "x": 700, "y": 900, "scale": 1 } ],
  "props":   [ { "id": "ball", "art": "<circle r='30'/>", "x": 1200, "y": 860,
                 "body": { "type": "dynamic", "shape": { "circle": 30 } } } ],
  "tracks":  { "camera.zoom": [[0, 1], [8, 1.2, "sineInOut"]] },
  "script":  [ { "at": 0, "actor": "hero", "action": "play", "clip": "idle", "loop": true, "layer": -1 } ]
}
```

- Layers, actors and props share placement fields: `x`, `y`, `rotation`, `scale` (number or
  `[sx, sy]`), `z` (draw order), `parallax` (1 normal, 0 fixed to the screen, < 1 far away),
  `opacity`. Art is an SVG fragment string.
- Actors also take `flip`, `palette` (recolour), `seed` (vary blinks), `shading`, `ground`.
- Unknown fields are errors. Several actors may share one character (recoloured by `palette`).

## Script actions (FORMAT §3.3)

Every action has `at` (seconds); actor actions have `actor`. Valid `action` values:
`play`, `set`, `pose`, `walkTo`, `face`, `fall`, `getUp`, `mount`, `reach`, `lookAt`, `say`,
`grab`, `release`, `drink`, `put`, `impulse`, `camera`, `transition`, `fx`, `shake`, `sound`, `light`.

| Intent | Action (main fields) |
|---|---|
| Base motion, never frozen | `play` `clip: "idle"`, `loop: true`, `layer: -1` at 0 |
| A gesture | `play` `clip`, `duration`, `fadeIn` / `fadeOut` (0.2) |
| Move somewhere | `walkTo` `x`, `y?`, `duration` or `speed`, `clip?` (`walk`, `run`, `sneak`…) |
| Emotion / view / any pose control | `pose` `control`, `value`, `duration` (0.3) |
| Talk | `say` `audio` + `lipsync`, or inline `cues`, or `text` + `duration` |
| Look at | `lookAt` `target` (actor id, prop id, `[x, y]`, or `null`) |
| Turn round | `face` `direction` (`left` / `right`) |
| Knock down / get up | `fall` (`from?` the hitter), later `getUp` |
| Any channel | `set` `channel`, `value`, `duration`, `ease` |
| Hold / drop a prop | `grab` `prop`, `anchor` (`hand`…), `fit?`, `hang?` / `release` |
| Physics kick | `impulse` `prop`, `vector` |
| Camera | `camera` `x`/`y`/`zoom`/`duration`, or `follow`, `frame: [ids]`, `punch`, `path`… |
| Cartoon effect | `fx` `type` (`surprise`, `question`, `sweat`, `sparkle`, `dust`, `hearts`, `impact`…) |
| Impact | `shake` `amount`, `duration` |
| Sound / light | `sound` `audio` (+ `volume`, `from`, `duration`, `loop`, `fadeIn`, `fadeOut`, `duck`); `light` `channel`, `value`, `duration` |
| In-scene transition | `transition` `type` (`fade`, `iris`, `wipe`, `flash`), `mode`, `duration` |

Clip layers mix in order: the `layer: -1` base loops underneath, gestures on layer 0 override it
while they play and fade back. The kit's clip and emotion lists: run `toon describe`.

## Tracks (FORMAT §3.2)

`tracks` maps a channel to keys `[time, value, ease?]`: `camera.x|y|zoom|rotation`,
`actors.<id>.x|y|rotation|scale|opacity|flip|z`, `actors.<id>.<character channel>` (e.g.
`actors.hero.controls.emotion`), `props.<id>.…`, `layers.<id>.…`, `lights.<id>.…`,
`lighting.<section>.<prop>`. Keys without `ease` are smooth splines; a track holds its first
value before its first key. Use tracks for props, layers, titles and the camera base; use script
actions for characters.

## Sequences (FORMAT §4)

```json
{ "format": "toon-sequence", "version": 1, "width": 1280, "height": 720, "fps": 30,
  "scenes": { "hello": "hello.scene.json" },
  "shots": [ { "scene": "hello", "duration": 1.8 },
             { "scene": "hello", "from": 1.8, "transition": { "type": "crossfade", "duration": 0.4 } } ] }
```

Shots take `scene`, `from`, `duration`, `transition` (`cut`, `crossfade`, `fade`, `iris`,
`wipe`, `flash`; `target` for an iris), `muteSpeech`, `speed`. Prefer one continuous scene per
location with camera cuts inside it over one scene per shot: characters then keep their places.

## Writing scenes in TypeScript

Scene documents are plain objects, so generate them with code when it helps (loops over a cast,
helper functions for repeated beats) — the repo's promo does this (`examples/promo/shots.ts`).
Type them as `SceneDoc` / `ActionDef` from `@anime-studio/core`, pass parsed characters as assets,
and still validate with `validateScene(doc, assets)` before rendering.
