# Scene script actions and tracks (exact vocabulary)

Read this when you write or edit a scene's `script` or `tracks` by hand. Everything here is taken
from `packages/core/src/format/schema.ts` (`ActionSchema`). Objects are **strict**: an unknown or
misspelt field is a validation error. Full prose: [FORMAT.md §3](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#3-scene-document-scenejson).

Every action has `at` (seconds from the scene's start, ≥ 0) and `action`. Actor actions also have
`actor` (an id from the scene's `actors`). Order in the array does not matter; times do.

## Actor actions

| `action` | Fields (`?` = optional) | Use it for |
|---|---|---|
| `play` | `clip`, `duration?`, `loop?`, `speed?` (1), `fadeIn?` (0.2), `fadeOut?` (0.2), `layer?` (0), `blend?` (`override` \| `additive`), `weight?` (0–1) | Gestures and loops. Base loop: `{ clip: "idle", loop: true, layer: -1 }` at 0 for every actor |
| `set` | `channel`, `value`, `duration?` (0), `ease?` | Any character channel (`controls.x`, `bones.b.rotation`, `parts.p.variant`, `ik.handF.x`) or placement (`x`, `y`, `flip`…). Takes over a change under way, never jumps |
| `pose` | `control`, `value` (pose name, `null`, or `{ pose: weight }`), `duration?` (0.3), `ease?` | Emotions (`control: "emotion"`), views (`"view"`), wardrobe, `jaw` gape |
| `walkTo` | `x`, `y?`, `duration?` or `speed?` (px/s, 220), `clip?` (`"walk"`), `ease?` | Moving: stride-matched feet, faces the way it goes. `clip: "run"`, `"sneak"`, `"strut"`, `"tired"`, `"march"`, `"scaredRun"` on kit rigs |
| `face` | `direction` (`left` \| `right`) | Turning round in place |
| `lookAt` | `target` (actor id, prop id, `[x, y]`, or `null`), `control?` | Gaze; held until the next `lookAt`; follows moving targets |
| `say` | `audio?`, `lipsync?` (cues id), `cues?` (inline), `text?` + `duration?`, `control?`, `volume?` | Dialogue. Needs one of `cues`, `lipsync`, `text` (see dialogue-lipsync.md) |
| `fall` | `side?` (`back` \| `front`), `from?` (hitter id), `distance?`, `height?`, `duration?`, `spin?`, `clip?`, `pose?`, `squash?` | Knock-downs and trips. Lying until `getUp`; no `face`/`walkTo` while down |
| `getUp` | `duration?` (1.2), `clip?` (`"rise"`) | Back on the feet after `fall` |
| `mount` | `on` (actor id or `null`), `anchor?` (`"seat"`), `point?`, `duration?` (0.3), `behind?` (part ids), `facing?` (`ridden` \| `own`) | Riding or sitting on another actor (bike, horse, chair rig) |
| `reach` | `chain` (IK id), `target` (`{ actor, anchor }`, `{ prop, point, from? }`, `[x, y]`, or `null`), `duration?` (0.3) | A hand or foot held on something (pedals, handlebar, a table top) |
| `grab` | `prop`, `anchor`, `also?` (anchors), `fit?` (1–2 points), `hang?` | Taking a prop in a hand (see the `animestudio-animation` skill for fitting) |
| `release` | `prop`, `velocity?`, `keep?` | Letting go (thrown with `velocity`, left in place with `keep`) |

## Scene actions (no `actor`)

| `action` | Fields | Use it for |
|---|---|---|
| `camera` | `x?`, `y?`, `zoom?`, `rotation?`, `duration?` (1; **0 = a cut**), `ease?` | Moves and cuts |
| `camera` (rigs) | `follow` (id/`null`), `offset`, `lag`, `axes` (`x` \| `xy`), `deadZone`, `lookAhead`, `blend`; `frame` (ids/`null`), `padding`, `on` (`body` \| `face`), `minZoom`, `maxZoom`, `band`; `path` (`[[x,y]…]`); `punch`; `handheld`; `dolly`; `focus`, `blur`, `focusRange`; `motionBlur` | Tracking, two-shots that keep everyone in frame, curved moves, punch-ins, handheld drift, depth of field |
| `transition` | `type` (`fade` \| `iris` \| `wipe` \| `flash`), `duration?`, `mode?` (`outIn` default, `out`, `in`), `color?`, `direction?` (wipe), `target?` (iris centre: id or `[x, y]`) | Inside a scene: an iris out on the last beat, a wipe in at the start |
| `fx` | `type`, `actor?`, `anchor?` (`head` default — `body` (chest) for `burst`, `origin` for `aura`; `origin` = feet), `offset?`, `prop?`, `x?`, `y?`, `duration?`, `scale?`, `color?`, `fill?`, `text?` + `style?` (captions), `angle?` (speedLines), `layer?` (speedLines/focusLines: `behind` default, `replace`, `over`) | Cartoon accents (list below) |
| `shake` | `duration?` (0.5), `amount?` (10 px), `frequency?` (12 Hz) | Impacts |
| `sound` | `audio` (id in the scene's `audio`), `volume?`, `from?` (seconds into the file), `duration?`, `loop?`, `fadeIn?`, `fadeOut?`, `duck?` | Sound effects, ambiences and music beds: `{ "at": 0, "action": "sound", "audio": "music", "loop": true, "fadeIn": 1, "fadeOut": 2, "duck": 0.3 }` plays music under the whole scene, dipping to 30 % under every line |
| `light` | `channel` (lighting channel), `value`, `duration?`, `ease?` | Lamps on, sunrise (`lights.<id>.intensity`, `lighting.ambient.opacity`) |
| `impulse` | `prop`, `vector` (`[vx, vy]` px/s) | Kicking a physics prop |
| `drink` | `actor`, `prop` (held), `lip`, `bottom` (points of its art), `duration?` (2), `tip?` (20°) | A glass or a bottle to the lips, tipped, and back |
| `put` | `prop`, `on` (prop id or `null`) | A prop resting on another (a cup on a tray) |

**`fx` types:** `surprise`, `exclaim`, `question`, `sweat`, `sparkle`, `dust`, `hearts`, `zzz`,
`anger`, `impact`, `gloom`, `notes`, `stars`, `lightbulb`, `birds`, `burst`, `aura` (behind the
actor), `ghost`, and the screen-space `focusLines`, `speedLines`, `impactFrame`, `caption`
(`text`, `style`: `title` \| `impact` \| `ko` \| `place`). Start a reaction's fx ~0.05 s before
the reaction.

## Not scene actions

`sit`, `lie`, `sleep`, `ride`, `wear`, `hide`, `peek`, `hug`, `give`, `hit`, `enter`, `exit`,
`gesture`, `emotion`, `view`… are **director beats** (`do: "…"` in a staging, see director.md),
not scene actions. The director turns them into the actions above (`mount`, `reach`, `pose`,
`set`, `play`…). In a hand-written scene, stage them yourself with those primitives, or use the
director.

## Tracks (keyed channels)

`tracks` maps a channel to keys `[time, value, ease?]`. Use tracks for things that are not
actions: props sliding in, title cards popping, layers drifting, a door opening by hand.

```jsonc
"tracks": {
  "camera.zoom": [[0, 1], [6, 1.2, "sineInOut"]],
  "props.sign.scale": [[0, 0], [0.4, 1.15, "easeOut"], [0.6, 1]],
  "actors.mia.opacity": [[0, 0], [2.0, 0], [2.3, 1]],
  "actors.rex.controls.emotion": [[0, "happy"]]
}
```

Channels: `camera.(x|y|zoom|rotation|handheld|dolly|focus|blur|focusRange|motionBlur)`;
`actors.<id>.(x|y|rotation|scale|opacity|flip|z)` and `actors.<id>.<character channel>`;
`props.<id>.(x|y|rotation|scale|opacity|z)`; `layers.<id>.(x|y|rotation|scale|opacity|z)`;
`lights.<id>.<prop>`, `lighting.<section>.<prop>`. Hex colours interpolate.

**A track holds its first key before it.** A key at t = 40 also applies at t = 0, so give every
channel that changes an explicit value at t = 0. The same holds for `pose`/`set` actions: set the
starting emotion and view at `at: 0`.

## Which channels does my character have?

Run `npx tsx packages/cli/src/bin.ts describe <file.toon.json>` (or `toon describe`): it lists the
controls (emotions, views, viseme, aim), clips with durations and strides, anchors and every
channel. Never guess a clip or emotion name: the validator rejects unknown ids and lists the valid
ones.
