# Drawing cartoon sets as SVG

A set is a stage for acting, not an illustration. It must say *where we are* in one glance and
leave clean room for the characters. These rules come from TV-cartoon background practice and
from rendering and looking at the examples in this skill.

## Style: match the characters

- **Flat colours**, at most a soft gradient on the sky or a back wall. No textures, no noise.
- **One ink, one weight.** Use the characters' ink colour and their line weight *as it appears on
  screen*. The kit's default `cartoon` characters use ink `#1f1b2e` and line 3.4 at scale 1 (`modern`: `#2b2238`, 2.4), so a
  set for actors at scale 1 is inked at ~3.4–4 px; for actors at scale 1.4 use ~5 px.
  (Painted-style characters ink in a dark tone of each fill: do the same in the set.)
- **Outline objects, not areas.** Furniture, props, doors and windows get the ink line; big walls,
  sky and floors do not (one ink line where wall meets floor is enough).
- **Values:** the set is a little lighter and less saturated than the characters, so the cast
  pops. Keep the most saturated colours for the cast and for the one object the story uses.
- **Far = low contrast, cool, no lines.** Distant hills and trees are flat silhouettes without
  ink, closer to the sky colour. Near things get the ink and the strongest values.
- Original, generic places: invent the furniture and signage; never copy a show's set, logo or
  layout.

## The floor line

- Decide the y where feet stand first (16:9 at 1080 high: 900–960; 9:16 at 1920 high: ~1450–1550).
- Make it readable: a change of colour or an ink line where the ground starts.
- In rooms seen side-on, the **wall base** (where furniture stands) is higher than the
  **feet line** (where people stand, in front of the furniture): e.g. base 790, feet 950. The
  floor band between them is the room's depth.
- Slopes: the surface path, the ground art's top edge and the actors' `ground` all use the same
  path string.

## Scale: size the set from the cast

A kit adult is ~530 px tall at scale 1 (measure your own with `cartoonInfo(doc, look).height`;
children are smaller). With H = the person's height on screen:

| Thing | Height above its floor |
|---|---|
| Seat of a chair, bench, sofa | 0.25–0.3 H |
| Table, desk | 0.45 H |
| Kitchen counter | 0.5 H |
| Door | 1.35–1.4 H |
| Fridge | 1.1–1.25 H |
| Street lamp | 1.3–1.5 H |
| Window sill | 0.5–0.6 H; top ≈ door top |
| Ceiling (if shown) | ≥ 1.6 H |

How big the characters are in the frame:

| Shot | Person height / frame height |
|---|---|
| 16:9 wide (establishing) | 0.4–0.55 (kit adult scale ~0.8–1.1 at 1080 high) |
| 16:9 crowd / big exterior | 0.25–0.35 |
| 9:16 wide | 0.35–0.45 (scale ~1.3–1.6 at 1920 high) |
| Medium / close | use the camera (`zoom`, `frame`), not a bigger actor scale |

Keep one actor scale per set and change shot size with the camera: props, furniture and the cast
then always agree.

## Composition

**16:9 (1920×1080)**

- Floor at the lower ~12–15% of the frame; actors' heads around the upper third line.
- Marks (actor x positions) on the thirds (≈ 640 and 1280) and the centre; leave the middle
  third clear of tall busy shapes for a two-shot.
- Big shapes (cabinets, a chalkboard, trees) at the edges and the back; open floor in the middle.
- Foreground framing (a plant, a desk edge, a bush) only in the bottom corners, cut by the frame
  edge, at `z` 50 with `parallax` 1.1–1.3. It must never cross a face.
- Top-left/top-right corners hold screen overlays (titles, a signature): keep them calm.

**9:16 (1080×1920)**

- One character (or two close together) is the subject; the set is mostly vertical: sky, tall
  things (a lamp, a doorway, a tree), the ground.
- Floor at ~75–80% of the height: the bottom ~20% is ground, and also the zone where platform UI
  and captions sit; keep it plain.
- Keep faces in the middle band (~25–60% of the height), away from the top ~12% (status bar, titles).
- Build vertical sets from the frame size (`parkAtNight(1080, 1920)` in `examples/sets.ts`)
  instead of cropping a 16:9 set: things lay out for the tall frame, sizes still come from the cast.

**Both**

- Contrast behind heads: a plain, lighter or darker area than the hair and skin. A dark head on a
  dark chalkboard, or a face over a window's mullion, loses its silhouette — move the mark.
- Avoid tangents: no horizon, counter top or shelf line exactly at a character's eye, chin or
  neck, or exactly touching the top of the head; move it up or down by a clear margin.
- Lead the eye: the brightest value / the light source near where the action happens.
- Leave **head room** for profile heads and gestures (a raised arm, a jump) and **walk room** in
  front of a character who will move.

## Depth with layers

| Depth | z | parallax | Content |
|---|---|---|---|
| Sky | −100 | 0 | Gradient, sun/moon (or 0.05 so it drifts a hair) |
| Far | −95…−85 | 0.05–0.3 | Clouds, stars, skyline |
| Middle | −80…−70 | 0.3–0.6 | Hills, tree line, buildings across the street |
| Set | −60…−10 | 1 | Ground, walls, furniture behind people |
| Actors / props | 0…5 | 1 | |
| Foreground | 50 | 1.1–1.3 | Corner framing |
| Overlay | 150–200 | 0 | Titles, badges, captions as props |

Overscan every parallax ≥ 0.3 layer by the camera's travel × parallax (≥ 400–500 px each side for
follows and zoom-outs), and set `camera.bounds` to the drawn area.

A background that never ends (a run, a train window, a sky streaming past): draw one period and
give the layer `tile: { x: period }` (and `scroll` for it to slide by itself) instead of a very
wide drawing — the engine fills the visible plane whatever the camera does. Overlap the period by
1 px so no hairline seam shows between copies. Faster `scroll` for nearer layers gives parallax
with a still camera.

## SVG craft

- Write sets as TypeScript functions returning SVG strings (template literals, small helpers like
  `rect(x, y, w, h, fill)`), so dimensions are computed from the floor line and the cast scale.
- Shared stroke attributes once per group: `<g stroke="#2b2238" stroke-width="3" stroke-linejoin="round">`.
- Unique gradient ids per set (`nightSky`, not `g`): every layer lands in one SVG document.
- Repetition (tiles, stars, trees) with `Array.from`, positions varied deterministically
  (`(i * 263) % W`), never `Math.random()` (renders must be deterministic).
- Text in a set (chalkboard, shop sign): `<text>` with a font list ending in a generic family; the
  renderer substitutes what is installed, so check the still.
- Light sources: draw the source (bulb, window, screen) in the art and put the point light's `x`,
  `y` exactly on it; give a prop's light the prop's parallax.
