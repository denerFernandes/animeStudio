# Lighting and camera

From `LightingSchema`, the `camera` action and the scene `camera` in
`packages/core/src/format/schema.ts`; defaults from `packages/core/src/lighting.ts` and
[FORMAT.md §3.0 and §3.5](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#30-lighting).

## Lighting

All of it is plain SVG (masks, gradients, blend modes): deterministic, works in browsers,
Remotion and `rsvg-convert`.

| Block | Fields (default) | Effect |
|---|---|---|
| `ambient` | `color` (`#241A4D`), `opacity` (0) | Multiply layer over the whole frame. Point lights cut through it with a radial falloff |
| `lights[]` | `id`, `type` (`point` \| `directional`) | Up to you how many; ids are referenced by channels and `shading.light` |
| — point | `x`, `y` (0), `radius` (600 px), `glow` (0.6), `color` (`#FFE6B0`), `intensity` (1), `parallax` (1), `flicker?` | Additive radial glow (screen blend) of `glow × intensity`; opens the ambient |
| — directional | `angle` (90 = travelling down, from above), `glow` (0), `color`, `intensity` | No glow; the key light for character shading |
| — `flicker` | `amount` (0–1, intensity lost at most), `speed` (6 changes/s) | A TV, a candle, a fire; deterministic by time |
| `shading` | `light` (key id, default the first light), `color` (`#2A2152`), `opacity` (0.28), `rim` (key colour), `rimOpacity` (0.45), `offset` (9 px), `inset` (3.5 px), `crowd?`, `minHeight` (90 px) | Cel shading on actors: shadow crescent away from the key, rim light on the lit side. **Only when the block exists.** `crowd: n`: with more than n lit actors on screen, no rim (cheaper). Actors shorter than `minHeight` on screen get none |
| `grade` | `color`, `opacity` (0), `blend` (`soft-light`; also `normal`, `multiply`, `screen`, `overlay`, `color`, `color-dodge`) | Full-frame colour grade |
| `vignette` | `color` (`#000`), `opacity` (0) | Darkened frame edges |

`angle` is the direction the light **travels**: 0 → to the right (light from the left), 90 → down
(from above), 180 → to the left (from the right). A key light from a window on the left of the
frame: `angle` ≈ 20–60. Match it to the light sources you drew.

### Recipes

| Mood | Lighting |
|---|---|
| Day, interior | directional key (`glow: 0`), `shading` opacity ~0.2, warm `grade` soft-light 0.1 |
| Golden hour | point `sun` low near the horizon (parallax ≈ the sun layer's), orange glow 0.4–0.5, key from the sun's side, `grade` `#ffb86b` 0.12, light vignette |
| Night exterior | `ambient` deep blue 0.45–0.55, a point light per lamp/window (`glow` 0.4–0.6, radius ≈ its reach), directional key `glow: 0`, `rim` = lamp colour, vignette 0.35 |
| TV room at night | ambient 0.5, point light at the screen with `flicker` 0.15–0.3, cool colour |
| Lightning / camera flash | `light` action on `lighting.ambient.opacity` to 0 for 0.05 s and back, or the `flash` transition |

### Animating light

The `light` action: `{ "at": 2, "action": "light", "channel": "lights.bulb.intensity", "value": 1.3, "duration": 0.6 }`
(`ease` default `sineInOut`; `duration` 0 = a switch). Channels:
`lights.<id>.x|y|angle|color|intensity|radius|glow`,
`lighting.ambient.color|opacity`, `lighting.shading.color|opacity|rim|rimOpacity|offset|inset`,
`lighting.grade.color|opacity`, `lighting.vignette.color|opacity`. Hex colours interpolate.
Sunrise = sun intensity up + ambient opacity down + grade colour shift, over seconds.

Cost: shading is the most expensive part of a frame without a GPU (~30 ms per lit actor). Leave it
off scenes that do not need it; set `crowd` on crowd sets.

Director scenes change time of day with a `light` beat `mood` (`morning` … `night`), which also
swaps the set's night art and lamps: see
[DIRECTOR.md "Light moods"](https://github.com/denerFernandes/animeStudio/blob/master/docs/DIRECTOR.md#light-moods).

## Camera

### Scene `camera` (the base)

`x`, `y` (the scene point at the frame centre; default the frame centre), `zoom` (1),
`rotation` (degrees), `handheld` (px), `dolly`, `focus`, `blur`, `focusRange`, `motionBlur`,
`bounds: [minX, minY, maxX, maxY]` (the view never shows outside it — set it to the drawn world).
Tracks `camera.<channel>` are the base before the first camera action.

### The `camera` action

Each action starts from where the camera actually is (director model): nothing ever jumps unless
you cut with `duration: 0`.

| Kind | Fields | Notes |
|---|---|---|
| Move / zoom / roll | `x`, `y`, `zoom`, `rotation`, `duration` (1), `ease` (`sineInOut`) | `duration: 0` is a cut |
| Curved move | `path: [[x, y], …]`, `duration`, `ease` | Smooth curve through the points at constant speed |
| Follow | `follow: actorId` (`null` stops and holds), `offset` `[dx, dy]`, `lag` (0.3 s), `axes` (`x` \| `xy`, default `x`), `deadZone` `[halfW, halfH]`, `lookAhead` (s), `blend` (0.6 s), `zoom?`, `duration?` | Critically damped spring, baked; lead the walk with `offset` / `lookAhead` |
| Frame | `frame: [ids]` (actors/props; `null` stops), `padding` (80), `minZoom`, `maxZoom`, `lag` (0.4), `blend`, `band: [top, bottom]` (frame sideways only), `on` (`body` \| `face`), `duration?` | Two-shots and groups without computing coordinates; `on: "face"` for close-ups |
| Punch-in | `punch` (> −1, e.g. 0.1–0.2), `duration` (0.4) | A zoom pulse with a springy settle |
| Handheld | `handheld` px | Organic drift + slight roll; 3–6 px for life |
| Dolly zoom | `dolly` | > 0 pushes the background away while the subject keeps its size; combine with a zoom in |
| Depth of field | `blur` (max px), `focus` (a parallax depth or an actor/prop/layer id), `focusRange` (0.5) | Animate `focus` for a rack focus |
| Motion blur | `motionBlur` 0–1 | For fast pans; for a hand-drawn look use `animation.smear` instead |

`shake` is a separate action: `{ "at": 1.1, "action": "shake", "duration": 0.5, "amount": 10, "frequency": 12 }`
(defaults shown), seeded noise that fades out.

Order applied each frame: base tracks → camera segments → punch → handheld → shake → bounds.

### Shot grammar for sets

- Open on a **wide** establishing frame of the set (zoom 1, everything readable), then go closer.
- Wide ≈ zoom 1 (whole figures, floor visible); medium ≈ zoom 1.6–1.8 (knees/waist up);
  close-up ≈ zoom 2.2–3 or `frame` with `on: "face"`.
- Keep screen direction (who is left of whom) across cuts.
- Hide a reveal off frame, then pan to it when the character notices it.
- Follow walks with `follow` + `deadZone` + `lookAhead` + `bounds`; frame dialogues with `frame`.
- Parallax sells a camera move: a pan over a set with sky 0, hills 0.4, floor 1 and a
  foreground bush 1.25 reads as depth. A move over a single flat layer reads as a slide.
