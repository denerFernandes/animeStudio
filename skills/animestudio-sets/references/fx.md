# Cartoon effects, particles, shake and transitions

From `FX_TYPES` / `CAPTION_STYLES` / `SPEECH_STYLES` (`packages/core/src/fx.ts`) and the `fx`, `shake` and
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
| `type` | One of the 31 below (23 cartoon + 8 effects library) |
| `actor` | Attach to an actor: follows, flips and scales with it |
| `anchor` | Actor anchor (default `head` if the rig has it; `body` for `burst`, `origin` for `aura`); `"origin"` = between the feet, `"body"` = the chest |
| `offset` | `[x, y]` from the anchor, character setup space |
| `prop` | At a prop, following it (unknown id = error) |
| `x`, `y` | Scene point when not attached (screen point for screen-space fx) |
| `duration` | Override the default below |
| `scale` | Size multiplier (1) |
| `color` | Ink colour (default `#1D2833`) |
| `fill` | Secondary colour (drops, hearts, sparkles, flames, speed lines) |
| `text`, `style` | `caption`: `style` is `title` \| `impact` \| `ko` \| `place`; `speech`: `say` (default) \| `think` \| `shout` |
| `angle` | `speedLines` only: direction of travel, degrees (0 = right) |
| `layer` | `speedLines` / `focusLines` only: `behind` (default: over the set, under the actors), `replace` (a plain backdrop instead of the set — `color` for speedLines, `fill` for focusLines — the actors on top), `over` (on top of everything). With `actor`: behind that actor only. Effects library: `behind` or `over` (no `replace`) |
| `to` | `beam` / `lightning` only: the target — an actor id (its chest), a prop id or `[x, y]`; followed every frame |
| `tilt` | `magicCircle` / `shockwave` / `splash`: how round the ground ring looks (1 = a full circle) |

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
| `speech` | Comic balloon with `text` over the head (`style` `say` / `think` / `shout`), tail at the speaker, leaning the way they face; at `x`/`y` a voice off screen. Or `say` with `bubble: true \| "think" \| "shout"` | Dialogue without voices, thoughts, yells | 2 |

Glyph fx (`question`, `exclaim`, `zzz`, `notes`, `speech`) never mirror: on a flipped actor they move side
but stay readable.

### Anime effects

| `type` | Space | Look | Use | Default s |
|---|---|---|---|---|
| `focusLines` | screen, behind the actors (`layer`) | Wedges converging on the centre, new pattern every 2 frames (`color`) | Shock, reveal, shout | 1.2 |
| `speedLines` | screen, behind the actors (`layer`) | Streaks across the frame (`angle`, `fill`) | A dash | 0.8 |
| `impactFrame` | screen | `style`: `flash` (default: whole frame `fill` then `color`), `silhouette` (actors, props and what is in front as solid `color` shapes on a plain `fill` backdrop, tones swap halfway), `invert` (every colour inverted), `posterize` (two tones by brightness, swapping halfway) | The instant a hit lands; keep it 2–3 frames (0.08–0.125 s) | 0.14 |
| `caption` | screen | `text` in a `style`: `title` (big yellow), `impact` (red, shaking), `ko` (huge), `place` (italic name sliding in bottom left) | Title cards, place names | 2 |
| `burst` | scene | Jagged yellow star, red heart, white core, about a head across; default anchor `body` (chest) | A punch landing: on the hitter's `fist` or the target's chest, never the face | 0.35 |
| `aura` | behind actor | Animated tongues of flame from the feet (default anchor `origin`), smooth flicker, soft glow (`fill`) | Powering up | 3 |
| `ghost` | scene | Little ghost floating up (`anchor: "origin"`) | Comic K.O. | 4 |

A `place` caption is the cheapest way to name a location when a set first appears.

### Effects library (big FX)

Flat 2D anime FX, deterministic, sized for a ~520-unit figure (`scale` for others), tinted with
`fill`. `duration` stretches them (a fire burning for a whole shot).

| `type` | Look | Use | Anchor | Layer | Default s |
|---|---|---|---|---|---|
| `fire` | Four-tone flame, tongues, flames breaking off, embers, glow | Campfire, burning wreck, torch | `origin` | over | 3 |
| `smoke` | Inked puffs rising and thinning, a new one every 0.2 s | After a fire, a chimney | `origin` | over | 3 |
| `splash` | Water crown with fingers, foam, drops and rings (`fill`: the water) | Falling into water, a puddle stomp | `origin` | over | 0.9 |
| `explosion` | Flash, spiky fireball, rolling dark cloud, dust ring, sparks, debris | Bombs, crashes, gag blow-ups | `origin` | over | 1.4 |
| `beam` | Charge orb, then a wavering 4-tone band to `to` (default ahead) with an impact star | Ki blast, laser | `body` | over | 1.8 |
| `magicCircle` | Rings, runes and a star drawing on, turning, light rays (`tilt`) | Spell, summoning | `origin` | behind | 3 |
| `shockwave` | White inked ring spreading fast, echo ring, streaks | Landing, release of power, a hit | `body` | over | 0.6 |
| `lightning` | Jagged forked bolt from `to` (default overhead), flickering, glow, impact star | Thunderstrike, electric attack | `origin` | over | 0.5 |

```jsonc
{ "at": 1.0, "action": "fx", "type": "fire", "x": 820, "y": 940, "duration": 6 }
{ "at": 2.0, "actor": "kai", "action": "fx", "type": "beam", "to": "maya" }
{ "at": 3.0, "actor": "maya", "action": "fx", "type": "magicCircle", "scale": 0.8 }
```

Combine them: an `explosion` with a `shake` (15–20 px) and a `debris` particle burst; a `lightning`
strike with a `flash` transition; `smoke` rising over a `fire` that dies down.

## The `particles` action

Deterministic emitters (any frame computes alone): FORMAT
[§3.4b](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#34b-particles-particles).
Start from a `preset`; any field overrides it.

```jsonc
{ "at": 0, "action": "particles", "preset": "rain" }
{ "at": 1.0, "actor": "kai", "action": "particles", "preset": "dustTrail", "duration": 3 }
{ "at": 2.5, "action": "particles", "preset": "sparks", "x": 960, "y": 700, "scale": 0.7 }
{ "at": 3.0, "action": "particles", "preset": "confetti", "x": 960, "y": 1000 }
```

| `preset` | What | Where |
|---|---|---|
| `dustTrail` | Puffs kicked up at the feet while the actor moves | On an actor (`origin`), behind it, left in the world |
| `sparks` | Burst of hot streaks | A hit, a grinder, a short circuit |
| `debris` | Burst of chunks that bounce on the ground where they start | Under an `explosion`, a smashed crate |
| `rain` / `snow` / `leaves` | Weather filling the frame, already falling | Screen space; rain splashes on the lower frame |
| `confetti` | Burst of paper shot up, fluttering down, settling | A party, a win |
| `smoke` | A slow column of puffs | A chimney, a fuse (big clouds: `fx` `smoke`) |
| `bubbles` | Rising wobbling bubbles | Underwater, a fish tank, soap |

Main fields: `actor`/`anchor`/`prop`/`offset` or `x`/`y`; `space` (`world` default: stays where
born; `local`: moves with the emitter; `screen`: fixed to the frame, no attachment); `layer`
(`over` default, `behind`); `duration`; `rate`, `burst`, `max` (≤ 10000); `lifetime`, `speed`,
`direction` (degrees, 90 = down), `spread`; `gravity`, `wind`, `drag`; `size`, `opacity`, `color`
(arrays = over life), `palette`; `ink`; `spin`, `sway`; `ground` (`true` = where born) with
`onGround` `bounce` \| `stop` \| `die`; `whenMoving`; `scale`; `seed`.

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
