# Cartoon effects, shake and transitions

From `FX_TYPES` / `CAPTION_STYLES` (`packages/core/src/fx.ts`) and the `fx`, `shake` and
`transition` actions in `packages/core/src/format/schema.ts`. Spec:
[FORMAT.md §3.4](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#34-cartoon-effects-fx).
These are the **only** valid `type` values.

## The `fx` action

```jsonc
{ "at": 1.2, "action": "fx", "type": "surprise", "actor": "pip" }
{ "at": 1.1, "action": "fx", "type": "dust", "actor": "pip", "anchor": "origin" }
{ "at": 1.1, "action": "fx", "type": "dust", "prop": "crate" }
{ "at": 2.3, "action": "fx", "type": "sparkle", "x": 1060, "y": 400 }
```

| Field | Notes |
|---|---|
| `type` | One of the 22 below |
| `actor` | Attach to an actor: follows, flips and scales with it |
| `anchor` | Actor anchor (default `head` if the rig has it; `body` for `burst`, `origin` for `aura`); `"origin"` = between the feet, `"body"` = the chest |
| `offset` | `[x, y]` from the anchor, character setup space |
| `prop` | At a prop, following it (unknown id = error) |
| `x`, `y` | Scene point when not attached (screen point for screen-space fx) |
| `duration` | Override the default below |
| `scale` | Size multiplier (1) |
| `color` | Ink colour (default `#1D2833`) |
| `fill` | Secondary colour (drops, hearts, sparkles, flames, speed lines) |
| `text`, `style` | `caption` only: `style` is `title` \| `impact` \| `ko` \| `place` |
| `angle` | `speedLines` only: direction of travel, degrees (0 = right) |
| `layer` | `speedLines` / `focusLines` only: `behind` (default: over the set, under the actors), `replace` (a plain backdrop instead of the set — `color` for speedLines, `fill` for focusLines — the actors on top), `over` (on top of everything). With `actor`: behind that actor only |

Start a reaction fx ~0.05 s before the reaction; time physics fx (`dust`, `impact`) from a rendered
still of the moment the body lands.

### Emanata (in the scene, attached or at a point)

| `type` | Look | Use | Default s |
|---|---|---|---|
| `surprise` | Strokes shooting out above the head | Surprise, realization | 0.7 |
| `exclaim` | Wobbling "!" | Alarm, sudden idea | 0.9 |
| `question` | Bobbing "?" | Confusion | 1.2 |
| `sweat` | Drop sliding down the head | Nervousness | 1.4 |
| `sparkle` | Twinkling four-point stars | Admiration, magic, clean, a light coming on | 1.2 |
| `dust` | Puffs from the feet (`anchor: "origin"`) or a prop | Landing, braking, running off, a crate hitting the floor | 0.6 |
| `hearts` | Hearts floating up | Love, delight | 1.6 |
| `zzz` | Rising Z's | Sleep, boredom | 2.4 |
| `anger` | Pulsing cross vein | Annoyance | 1.0 |
| `impact` | Burst of rays | Hits, bumps | 0.35 |
| `gloom` | Wavy lines over the head | Exhaustion, sadness | 1.8 |
| `notes` | Music notes drifting up | Singing, a radio playing (at a prop) | 2.0 |
| `stars` | Stars circling the head | Dizziness | 1.6 |
| `lightbulb` | Glowing bulb popping up | An idea | 1.2 |
| `birds` | Little birds flying across, left → right | A sunny day, birdsong (set dressing!) | 3.2 |

Glyph fx (`question`, `exclaim`, `zzz`, `notes`) never mirror: on a flipped actor they move side
but stay readable.

### Anime effects

| `type` | Space | Look | Use | Default s |
|---|---|---|---|---|
| `focusLines` | screen, behind the actors (`layer`) | Wedges converging on the centre, new pattern every 2 frames (`color`) | Shock, reveal, shout | 1.2 |
| `speedLines` | screen, behind the actors (`layer`) | Streaks across the frame (`angle`, `fill`) | A dash | 0.8 |
| `impactFrame` | screen | Whole frame white then black (`fill`, `color`) | The instant a hit lands | 0.14 |
| `caption` | screen | `text` in a `style`: `title` (big yellow), `impact` (red, shaking), `ko` (huge), `place` (italic name sliding in bottom left) | Title cards, place names | 2 |
| `burst` | scene | Jagged yellow star, red heart, white core, about a head across; default anchor `body` (chest) | A punch landing: on the hitter's `fist` or the target's chest, never the face | 0.35 |
| `aura` | behind actor | Animated tongues of flame from the feet (default anchor `origin`), smooth flicker, soft glow (`fill`) | Powering up | 3 |
| `ghost` | scene | Little ghost floating up (`anchor: "origin"`) | Comic K.O. | 4 |

A `place` caption is the cheapest way to name a location when a set first appears.

## `shake`

`{ "at": t, "action": "shake", "duration": 0.5, "amount": 10, "frequency": 12 }` — seeded camera
noise that fades out. 4–8 px for a thud, 15–20 for a punch.

## In-scene `transition`

| Field | Values |
|---|---|
| `type` | `fade` \| `iris` \| `wipe` \| `flash` |
| `mode` | `outIn` (default: cover then uncover), `out` (cover), `in` (uncover) |
| `duration` | seconds |
| `color` | cover colour |
| `direction` | `wipe` only: `left` \| `right` (default) \| `up` \| `down` |
| `target` | `iris` centre: actor id (its posed head), prop id or `[x, y]` (default screen centre) |

Open a scene with `mode: "in"` at `at: 0`, close it with `mode: "out"` ending at `duration`
(`at = duration − transition duration`). End an episode beat with an `iris` out on the
character who has the last word. Between scenes of a `toon-sequence`, use the shot
`transition` instead (`cut`, `crossfade`, `fade`, `iris`, `wipe`, `flash`): see
[FORMAT.md §4](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#4-sequence-document-sequencejson).
