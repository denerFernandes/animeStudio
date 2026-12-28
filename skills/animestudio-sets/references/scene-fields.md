# Scene fields for sets

Every field below is in `SceneSchema` (`packages/core/src/format/schema.ts`). Objects are strict:
an unknown key is an error. Full spec:
[FORMAT.md §3](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#3-scene-document-scenejson).

## Root

| Field | Type | Notes |
|---|---|---|
| `$schema` | string | Optional, e.g. `"../schemas/scene.schema.json"` for editor help |
| `format` | `"toon-scene"` | Required |
| `version` | `1` | Required |
| `width`, `height` | positive integers | 1920×1080 (16:9), 1080×1920 (9:16), 1080×1080 (1:1) |
| `fps` | positive number | 30 typical, 24 filmic |
| `duration` | seconds | Required |
| `background` | CSS colour | Painted under everything (fallback; layers usually cover it) |
| `characters` | `{ id: path }` | Paths relative to the scene file. In TS you may pass any string and give parsed docs in `assets.characters` |
| `audio`, `lipsync` | `{ id: path }` | Sound files and mouth-cue JSON |
| `world` | object | Below |
| `camera` | object | Base camera, see [lighting-camera.md](lighting-camera.md) |
| `lighting` | object | See [lighting-camera.md](lighting-camera.md) |
| `animation` | object | Cartoon timing (`twos`, `holds`, `smear`, `arcs`, `boil`): see the animation skill |
| `layers`, `actors`, `props` | arrays | Below |
| `tracks` | `{ channel: keyframes }` | Keyframes `[t, value]`, `[t, value, ease]` or `{ t, v, ease? }` |
| `script` | actions | `at` seconds each |

## Placement (layers, actors, props)

`x`, `y`, `rotation` (degrees), `scale` (number or `[sx, sy]`), `z` (draw order, default 0),
`parallax` (1 normal, 0 screen-fixed, <1 far, >1 near), `opacity` (0–1).

How parallax works (`viewMatrix`): an item at parallax p is seen by a camera at
`lerp(frameCentre, camera, p)` with zoom `camera.zoom^p`. So at p = 0 it never moves; at p = 0.5
it travels half as far and zooms less; at p = 1.2 it travels farther than the actors. A camera at
the frame centre with zoom 1 shows every depth exactly where it was drawn, so draw all layers in
the same scene coordinates and let parallax spread them when the camera moves.

## Layer

`{ id, art, tile?, scroll?, ...placement }`. `art` is SVG markup (a string). Use for everything that never
interacts: sky, walls, floors, far scenery, foreground framing.

- `tile: { x?, y? }`: the art repeats every x (and/or y) art px over the whole visible plane —
  draw one period from the origin, overlapping by 1 px so no seam shows.
- `scroll`: art px/s (number along x, or `[vx, vy]`): the art slides inside the layer by itself.
  The `scroll` action (`{ at, action: "scroll", layer, speed, duration }`) eases it to a new speed
  (0 stops it). Hold and slide: a character running in place (`play` a run clip, `loop`) over tiled
  layers scrolling at different speeds; match the ground to the run (`stride / duration` px/s).

## Compositing (layers, actors, props)

| Field | Value | Use |
|---|---|---|
| `blend` | CSS `mix-blend-mode` (`multiply`, `screen`, `overlay`, …) | A shadow plate (`multiply`), light through a window (`screen`) |
| `filter` | `{ blur?, glow?, brightness?, saturate? }` (`glow`: radius, or `{ radius, color, strength }`) | A blurred background plate, a glowing lamp or magic object, a dimmed or washed-out layer |
| `clip` | SVG shapes, or `{ art, space }` | Show the item only inside the shapes: someone seen through a window (`clip-rule="evenodd"` cuts holes), an inset |
| `mask` | SVG markup (gradients allowed), or `{ art, space }` | Luminance: white shows, black hides, gradients fade the edge |

`space`: `scene` (default; a window in the set), `screen` (fixed to the frame), `local` (the
item's own art). Shapes are sanitized; all of it renders the same in `toon video` and browsers
(FORMAT §3.10).

## Actor (the set side of it)

`{ id, character, x, y, scale, z, flip?, ground?, palette?, seed?, shading?, twos?, holds?, rotation?, parallax?, opacity?, blend?, filter?, clip?, mask? }`

- `x`, `y`: the point between the feet. `flip: true` faces left.
- `shading: false` opts out of cel shading (a TV screen, a sign rig).
- `holds: 0`, `twos: false` for inanimate rigs used as furniture/fixtures (a clock, a car).

## Prop

`{ id, art, back?, body?, ground?, cord?, blend?, filter?, clip?, mask?, ...placement }`

- `art`: SVG around the prop's origin. `back`: its other side (only used by a `grab` `fit` with
  `face`, e.g. a phone held up).
- Tracks: `props.<id>.x|y|rotation|scale|opacity` (absolute; non-dynamic props), `props.<id>.z`
  (stepped). A prop at opacity 0 is not drawn.
- `ground`: same as an actor's — the prop's y follows a surface.

### body (rigid, needs `prepareScene` from `@anime-studio/rigid`)

| Field | Default | Notes |
|---|---|---|
| `type` | — | `dynamic` (simulated), `static` (fixed collider), `kinematic` (follows its tracks, pushes others) |
| `shape` | — | `{ "circle": r }` or `{ "box": [w, h] }` (full width/height), centred on the origin |
| `restitution` | 0.3 | Bounciness |
| `friction` | 0.5 | |
| `density` | 1 | |
| `velocity` | — | `[vx, vy]` px/s at t = 0 |
| `angularVelocity` | — | deg/s at t = 0 |

`world`: `gravity` (`[0, 1800]` default, px/s²), `ground` (a flat floor y for bodies only),
`walls` (true: invisible walls just outside both frame edges), `rate` (simulation Hz, 120),
`surfaces` (below; bodies collide with them too). Actions: `impulse` (`prop`, `vector` px/s),
`grab`, `release` (`velocity?`, `keep?`), `drink`, `put`. Character bones with `colliders` push bodies.
An invisible static floor or wall is a prop with `art: ""` and a static `body`.

### cord

A string or cord drawn every frame from the prop to something.

| Field | Notes |
|---|---|
| `point` | Where it is tied on the prop (art coordinates, default origin) |
| `to` | `[x, y]` scene point, `{ actor, anchor }`, `{ prop, point? }`, or `"up"` (out of the top of the picture: a hanging prop) |
| `length` | Rest length: shorter than the distance stretches it, longer sags |
| `coils` | Loops of a coiled cord (0 = plain string), `radius` (7) |
| `width` (3), `color`, `z` | Look and depth |
| `cut` | Time it snaps |

## Ground surfaces

```json
"world": { "surfaces": [{ "id": "floor", "path": "M-500 930 C 200 930 700 820 1150 830 S 1900 900 2500 880" }] }
```

- `path`: SVG path of the walkable **top edge**, scene space, drawn **left to right**. Sampled into
  a polyline; past its ends the height is clamped, so extend it beyond the camera's reach.
- On an actor or prop: `"ground": { "surface": "floor", "offset": 4, "feet": ["footL", "footR"] }`.
  `offset` sinks the feet (px); `feet` are IK chain ids adapted to the slope. The `y` you give is
  then ignored in favour of the surface at the current `x`.
- Several surfaces are fine (a branch above the floor); each actor picks one.

## Scene channels (tracks / `set`)

| Channel | Value |
|---|---|
| `camera.x|y|zoom|rotation` | absolute |
| `camera.handheld|dolly|focus|blur|focusRange|motionBlur` | see lighting-camera.md |
| `layers.<id>.x|y|rotation|scale|opacity` | absolute; `layers.<id>.z` stepped |
| `props.<id>.x|y|rotation|scale|opacity` | absolute; `props.<id>.z` stepped |
| `actors.<id>.x|y|rotation|scale|opacity`, `.flip`, `.z` | placement |
| `lights.<id>.x|y|angle|color|intensity|radius|glow` | lighting |
| `lighting.ambient|shading|grade|vignette.<prop>` | lighting |

Tracks hold their first key before it: give a changing channel an explicit key at t = 0.

## Making a set reusable (TypeScript)

Return everything a scene needs from one function and spread it in:

```ts
import type { LayerDef, LightingDef, PropDef, SurfaceDef } from "@anime-studio/core";
interface CartoonSet { width: number; height: number; background: string; floor: number;
  marks: Record<string, number>; layers: LayerDef[]; props?: PropDef[]; surfaces?: SurfaceDef[]; lighting?: LightingDef }
```

See `examples/sets.ts`. Director sets (`SetDef`: layers, ground `{ near, far? }`, `depthScale`,
marks, fixtures, furniture, bounds, lighting, moods) are richer: see
[DIRECTOR.md "Staging"](https://github.com/denerFernandes/animeStudio/blob/master/docs/DIRECTOR.md#staging).
