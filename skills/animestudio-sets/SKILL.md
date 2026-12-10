---
name: animestudio-sets
description: Builds the world an animeStudio scene happens in — the set (cenário) drawn as SVG layers with parallax and depth, the ground actors stand on, props (static, animated, screen-fixed, rigid bodies), lighting, the camera, cartoon fx and in-scene transitions. Use it whenever you create or fix a set, background, backdrop or location, place props, light a scene, move or frame the camera, or compose shots for 16:9 or 9:16 in animeStudio.
---

# animeStudio sets: backgrounds, props, lighting, camera

A scene (`*.scene.json`, or a `SceneDoc` in TypeScript) is a stage: a canvas, painted
`layers`, a `world` with ground, `props`, `lighting`, a `camera`, and a `script` of actions.
This skill covers everything except the characters' acting. For walking, talking, holding
objects and sitting see [`animestudio-animation`](../animestudio-animation/SKILL.md); for whole
episodes staged by the director see [`animestudio-script`](../animestudio-script/SKILL.md).

The truth is the schema (`packages/core/src/format/schema.ts`): scene objects are **strict**, so
an invented field is a validation error. Never invent fields, fx names, light types or camera
options; check the references below.

| Need | Read |
|---|---|
| Every scene, layer, prop, body, cord, ground and channel field; tiled/scrolling layers; blend, filter, clip, mask | [references/scene-fields.md](references/scene-fields.md) |
| Lights, shading, grading, every camera option | [references/lighting-camera.md](references/lighting-camera.md) |
| All 30 `fx` types (cartoon and the effects library), `particles`, `shake`, in-scene transitions | [references/fx.md](references/fx.md) |
| Drawing sets as SVG, scale, composition 16:9 / 9:16 | [references/drawing-sets.md](references/drawing-sets.md) |
| Exhaustive spec | [FORMAT.md §3](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#3-scene-document-scenejson) |

## Coordinates (get these right first)

- Scene space is SVG: `0..width` × `0..height`, **y down**, angles in degrees clockwise, time in seconds.
- An actor's `x`, `y` is the point **between its feet** (the character's setup origin). Put `y` on
  the floor line of the set, or give the actor `ground` on a surface.
- Layer and prop art is drawn in scene coordinates around its own origin; `x`, `y` move it.
- Draw order is `z` (default 0), for layers, actors and props alike. Convention:
  sky −100, far scenery −90…−60, furniture behind people −50…−10, actors 0…5, foreground 50,
  screen overlays 150–200.
- `parallax` is how much the camera moves something: `1` normal, `<1` far away (sky 0–0.1,
  mountains 0.3–0.5), `>1` nearer than the actors (foreground 1.1–1.3), `0` fixed to the screen.

## Workflow

1. **Canvas.** `width`/`height`/`fps`/`duration`/`background`: 1920×1080 for 16:9, 1080×1920
   for 9:16, 30 fps (24 for a filmic look). `background` is a fallback colour under everything.
2. **Decide the floor line** (the y where feet stand) and the actor scale before drawing
   anything. A kit adult (`cartoonCharacter`) is ~530 px tall at scale 1: a wide 16:9 shot at
   1080 high wants scale ≈ 1 (the figure ≈ half the frame) with the floor at y ≈ 900–960.
3. **Draw the set as layers** (sky → far → mid → floor → furniture → foreground), each one
   SVG string. Size everything people use from the character (a door ≈ 1.35 × a person, a counter
   top ≈ 0.5 ×, a seat ≈ 0.25 ×), never from the frame. See
   [drawing-sets.md](references/drawing-sets.md).
4. **Ground.** Flat floor: actors' `y` = floor line. Slopes, hills, steps: `world.surfaces` plus
   `"ground": { "surface": id }` on the actor (its `y` then follows the surface).
5. **Props**: things that move, get used, or must be in front of/behind people.
6. **Lighting**: a mood, light sources that glow, a key light for cel shading.
7. **Camera**: an establishing frame, then moves, follows or framing.
8. **Validate**: `npx tsx packages/cli/src/bin.ts validate my.scene.json` (or `toon validate`).
9. **Render stills and look at them** (below). Fix, re-render, look again.

## Layers: the painted set

```jsonc
"layers": [
  { "id": "sky",    "z": -100, "parallax": 0,    "art": "<rect width='1920' height='1080' fill='url(#g)'/>" },
  { "id": "hills",  "z": -80,  "parallax": 0.45, "art": "<path d='M-900 760 Q…' fill='#9a7fb8'/>" },
  { "id": "ground", "z": -60,  "art": "<path d='M-500 930 C… V1500 H-500 Z' fill='#7fb36a'/>" },
  { "id": "bush",   "z": 50,   "parallax": 1.25, "art": "<path …/>" }
]
```

- Layer fields: `id`, `art`, plus placement `x`, `y`, `rotation`, `scale`, `z`, `parallax`,
  `opacity`. All animatable as `layers.<id>.<field>` tracks (`z` stepped).
- `art` is raw SVG markup. `<defs>` (gradients) may live inside it; give gradient ids unique names.
- **Overscan.** A layer at parallax 1 must cover every place the camera will look: draw it
  past the frame (`-500 … width+500`) when the camera pans, follows or zooms out. Parallax 0
  layers only need the frame. Far layers need less margin, foreground layers (>1) more.
- Layers never boil, smear or step on twos: cartoon timing touches actors and props only.
- Split a set into several layers only for depth (parallax, z between actors) or animation.
  A static background can be one layer.

## Ground

```jsonc
"world": { "gravity": [0, 2000], "surfaces": [{ "id": "hill", "path": "M-500 930 C 200 930 700 820 1150 830 S 1900 900 2500 880" }] },
"actors": [{ "id": "pip", "character": "pip", "x": 260, "y": 930, "scale": 1.2,
             "ground": { "surface": "hill", "offset": 4, "feet": ["footNear", "footFar"] } }]
```

- A surface `path` is the **top edge** of the walkable ground, scene space, drawn left to right,
  extended past both frame edges. Draw the ground layer from the **same path** (then close it
  down: `… V1500 H-500 Z`) so feet and drawing agree.
- `ground.offset` sinks the feet a few px into the line (reads as weight); `feet` lists the
  character's foot IK chain ids (`toon describe` lists them) so each foot meets the slope.
- Rigid bodies collide with every surface. `world.ground` is a flat floor **for rigid bodies
  only**; it does not move actors.
- Furniture against the back wall stands on the wall's base line; actors stand lower, in front
  of it. Keep the two lines distinct (e.g. base 790, feet 950) and draw the floor between them.

## Props

```jsonc
{ "id": "lamp",  "art": "<g>…</g>", "x": 1190, "y": 912, "z": -10 },                    // static scenery that can move later
{ "id": "badge", "art": "<g>…</g>", "x": 40, "y": 40, "z": 200, "parallax": 0 },       // fixed to the screen
{ "id": "crate", "art": "<rect x='-45' y='-45' width='90' height='90'/>", "x": 1350, "y": -500,
  "body": { "type": "dynamic", "shape": { "box": [90, 90] }, "restitution": 0.25 } }    // falls and lands
```

- Draw a prop's art **around its origin** where it is held, stands or pivots: a lamp's foot at
  (0, 0), a ball's centre at (0, 0). A rigid body's `shape` is centred on the origin, `box` is
  the full `[width, height]`.
- Animate with tracks `props.<id>.x|y|rotation|scale|opacity|z`; opacity 0 removes it from the
  frame (a switch: lamp on/off = two props or an opacity step).
- **Screen-fixed** props (`parallax: 0`, high `z`): titles, badges, captions, signatures. They
  ignore camera moves, roll and dolly.
- **Rigid bodies** (`body`): `dynamic` (simulated), `static` (a wall, an invisible floor:
  `art: ""`), `kinematic` (follows its tracks and pushes others). Then `impulse`, `grab`,
  `release`. Bodies need the bake: in TypeScript use `prepareScene` from `@anime-studio/rigid`
  (not bare `compileScene`); the CLI and the renderers do it for you.
- Things an actor holds, sits on or rides: `grab`/`release`/`put`, `mount`, `reach` — see
  [`animestudio-animation`](../animestudio-animation/SKILL.md). A prop on a string or a phone
  cord: `cord` ([scene-fields.md](references/scene-fields.md#cord)).
- Furniture with states (a TV on/off, a door, a clock) is either props with opacity steps, or a
  tiny rig (`*.toon.json` with a `switch` part or clips) placed as an **actor** with
  `"holds": 0, "twos": false` so it never drifts. Director sets have **fixtures** for this — see
  [DIRECTOR.md "Set fixtures"](https://github.com/denerFernandes/animeStudio/blob/master/docs/DIRECTOR.md#set-fixtures).
- Something people go into (a cabin, a house front, a bus): give its rig a `door` anchor at the
  doorway and `open` / `close` clips, and the director's `exit … through` / `enter … from` beats
  walk people in and out of it and work the door — see
  [DIRECTOR.md "Doors"](https://github.com/denerFernandes/animeStudio/blob/master/docs/DIRECTOR.md#doors).
  A vehicle that pulls in and stops needs a `drive` clip with a `stride` (its wheels) and may have
  a `brake` clip (the body dipping as it halts).

## Lighting in one block

```jsonc
"lighting": {
  "ambient":  { "color": "#1c1f55", "opacity": 0.5 },                                   // night: darkness over all
  "lights": [
    { "id": "bulb", "type": "point", "x": 1190, "y": 220, "radius": 560, "glow": 0.5, "color": "#ffd98a", "flicker": { "amount": 0.06 } },
    { "id": "key",  "type": "directional", "angle": 120, "glow": 0 }                    // shades characters
  ],
  "shading":  { "light": "key", "color": "#2b2a6b", "opacity": 0.3, "rim": "#ffd98a", "rimOpacity": 0.6, "offset": 6 },
  "vignette": { "color": "#000", "opacity": 0.35 }
}
```

- Point lights glow (screen blend) and **cut holes in the ambient darkness**; a directional light
  with `glow: 0` is the key light for cel shading. Characters get shading only when a `shading`
  block exists.
- Keep big glows off faces and line art: additive light lifts black lines to grey (radius ≈ the
  lamp's reach, `glow` ≤ 0.6).
- Animate with the `light` action (`channel: "lights.bulb.intensity"`, `"lighting.ambient.opacity"`…)
  or tracks; hex colours interpolate. Full list in
  [lighting-camera.md](references/lighting-camera.md).

## Camera in one block

```jsonc
"camera": { "x": 960, "y": 540, "zoom": 1, "bounds": [-500, 0, 2500, 1080] },
"script": [
  { "at": 0.2, "action": "camera", "follow": "pip", "offset": [160, 0], "deadZone": [80, 0], "lookAhead": 0.3 },
  { "at": 3.0, "action": "camera", "frame": ["pip", "crate"], "padding": 160, "maxZoom": 1.3, "blend": 0.8 },
  { "at": 3.6, "action": "camera", "punch": 0.12 },
  { "at": 4.0, "action": "camera", "x": 1100, "y": 560, "zoom": 1.6, "duration": 1.5 },
  { "at": 6.0, "action": "camera", "x": 960, "y": 540, "zoom": 1, "duration": 0 }          // a cut
]
```

- `camera.x/y` is the scene point at the **centre** of the frame. Every camera action starts
  from where the camera really is, so moves, follows and framings never jump.
- `bounds` = the drawn world: the view never shows past it. Set it whenever you follow or frame.
- Moves ≥ 1 s with the default `sineInOut`; `punch` 0.1–0.2 for reactions; `handheld` 3–6 px
  for life; `blur` + `focus` for depth of field; `shake` for impacts.

## Effects and transitions

`fx` draws cartoon emanata at an actor's anchor, a prop or a scene point; anime fx
(`focusLines`, `speedLines`, `impactFrame`, `caption`) are screen-space; `impactFrame` takes a
`style` (`silhouette`, `invert`, `posterize`) to restyle the drawing for the frames of a hit; the
effects library (`fire`, `smoke`, `splash`, `explosion`, `beam`, `magicCircle`, `shockwave`,
`lightning`) draws big anime FX. `particles` emits dust trails, sparks, debris, weather, confetti. `transition`
(`fade`, `iris`, `wipe`, `flash`) covers/uncovers the screen inside the scene. All names and
fields: [fx.md](references/fx.md).

```jsonc
{ "at": 1.1, "action": "fx", "type": "dust", "prop": "crate", "scale": 1.4 },
{ "at": 1.2, "actor": "pip", "action": "fx", "type": "surprise" },
{ "at": 0.9, "action": "fx", "type": "caption", "text": "The hill", "style": "place" },
{ "at": 5.0, "action": "transition", "type": "iris", "mode": "out", "duration": 1.0, "target": "pip" }
```

## The check loop: render stills and LOOK

Never ship a set you have not seen. Render PNG stills and open them (the Read tool shows images):

```ts
import { evaluateScene, frameToSVG } from "@anime-studio/core";
import { prepareScene } from "@anime-studio/rigid";
const scene = await prepareScene(doc, { characters });          // compile + rigid bake
writeFileSync("out/f.svg", frameToSVG(evaluateScene(scene, 1.0)));
execFileSync("rsvg-convert", ["-w", "960", "-o", "out/f.png", "out/f.svg"]);
```

Render (1) the **empty set**, (2) the set **with the actors** at their marks, (3) a frame at
**every camera change and physics event** (a body lands earlier than you think: time its `dust`
and `shake` from the still). Check, in this order:

- The set reads at a glance: one clear floor line, the place is obvious, nothing busy behind heads.
- Feet sit **on** the floor line (not floating, not sunk); scale matches the furniture (a person
  is taller than a counter, shorter than a door, a fridge, a lamp).
- Faces sit against plain, contrasting areas, never on a busy pattern or a same-value colour
  (a dark-haired head on a dark chalkboard disappears); no set line runs exactly at the neck or eyes.
- Foreground layers never cover a face; screen-fixed text stays inside the safe area.
- Lights show where the source is drawn, glows do not wash out the characters, the night reads as night.
- At every camera position no edge of a layer is visible (overscan, `bounds`).

## Runnable examples (from the repo root)

| File | Shows |
|---|---|
| [examples/sets.ts](examples/sets.ts) | `kitchen()`, `parkAtNight(w, h)` (16:9 and 9:16, slope surface, lamp light), `classroom()` — reusable set functions returning layers, props, surfaces, lighting and marks; stills empty / with a kit character / a camera push-in |
| [examples/hillside.scene.json](examples/hillside.scene.json) | Pure JSON: parallax layers, a sloped surface with foot IK, a falling rigid crate, a screen-fixed badge, dusk lighting with a fading sun, follow → frame → punch, dust/surprise/caption fx, fade-in and iris-out |
| [examples/render-scene.ts](examples/render-scene.ts) | Stills of any scene JSON at chosen times (loads characters relative to the file, bakes rigid bodies) |

```sh
npx tsx skills/animestudio-sets/examples/sets.ts
npx tsx packages/cli/src/bin.ts validate skills/animestudio-sets/examples/hillside.scene.json
npx tsx skills/animestudio-sets/examples/render-scene.ts skills/animestudio-sets/examples/hillside.scene.json 0.1 1.6 3.4 5.5
```

Outputs go to `skills/animestudio-sets/examples/out/`.

## Common mistakes

- Invented fields (`"layer": …` on a prop, `"type": "spot"` light, `"zoomTo"`): the schema
  rejects unknown keys. Look them up.
- Drawing the set at frame size and then panning: the edge of the world shows. Overscan + `bounds`.
- Feet on a y that is not the drawn floor, or a surface path that does not match the ground art.
- Characters scaled to fill the frame in a wide shot, or furniture drawn for a different scale
  than the cast: decide the scale first, size the set from it.
- A ground-level horizon line at the characters' eye or neck height (a tangent): move it.
- `compileScene` on a scene with `body` props: bodies do not move. Use `prepareScene`.
- Big point-light glow on top of the actors: washed-out, grey line art.
- Text and logos in a parallax-1 layer: they slide with the camera. Use `parallax: 0` props.
