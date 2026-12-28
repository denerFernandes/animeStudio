# Holding and carrying props

Reference: [FORMAT.md §2.6 anchors and `fit`](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#26-anchors),
[§3.3 `grab` / `release` / `put` / hung props](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#33-script-actions),
[API.md → `HOLD`, `holdFit`, `holdBoth`, `boxFit`](https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md#anime-studiokit).
Worked example: [examples/hold.ts](../examples/hold.ts).

## Actions

| Action | Fields | Effect |
|---|---|---|
| `grab` | `prop`, `anchor`, `also?`, `fit?`, `hang?` | Attaches the prop to the anchor every frame; the hand closes (`grip`) and is drawn over it |
| `release` | `prop`, `velocity?`, `keep?` | Lets go. A body prop flies with the hand's velocity; `keep: true` leaves a body-less prop where the hand put it |
| `drink` | `prop`, `lip`, `bottom`, `duration?` (2), `tip?` (20) | The held prop goes to the lips, tips and comes back, the hand on it all the way |
| `put` | `prop`, `on` | The prop rides on another prop (cup on a tray); `null` leaves it there |
| `reach` | `chain`, `target`, `duration` | An IK chain (`handF`, `handB`, `footF`, `footB`) to an anchor, a prop point or a scene point |

`cartoonCharacter` anchors: `hand` (near wrist), `handB` (far), `palm` / `palmB` (the middle of
the palm: where a grip sits), `elbow` / `elbowB`, `fist`, `head`, `face`, `ear`, `earB`, `mouth`,
`eye`, `top`. The head ones move with each drawn angle.

## Draw props for the hand

- Draw the prop the way it looks in the hand at rest, in its own coordinates; the `fit` points
  are in those coordinates (scaled and mirrored with the prop).
- Two-sided flat props (phone, book, card): give `art` (front) and `back` (seen from behind). With
  `face`, the engine shows the back to the camera when the front faces away and foreshortens it.
- Hung props: draw them hanging straight down from the handle at `[0, 0]`.

## Recipes

**Phone, one hand, texting**

```ts
import { HOLD, holdFit } from "@anime-studio/kit";
props: [{ id: "phone", art: SCREEN, back: CASE, x: 0, y: 0, scale: HOLD.phone.scale * actorScale }],
{ at: 3.2, actor: "ana", action: "grab", prop: "phone", anchor: "hand", fit: holdFit("phone", [0, 0], [0, -100]) },
{ at: 3.2, actor: "ana", action: "play", clip: HOLD.phone.clip, loop: true, layer: 1, fadeIn: 0.35 },
```

The phone is drawn upright, grip at `[0, 0]`, top at `[0, -100]`. Seen from the front or the side
you see the case (correct: the screen faces her eyes). Hide the prop until it is taken
(`props.<id>.opacity` track) — a prop at opacity 0 is not drawn.

**Two thumbs / a book**: `textingTwo` or `read`, `fit: holdFit("phone" | "book", grip, top)`,
`also: holdBoth` (the far hand wraps it too).

**A box in both hands**

```ts
import { HOLD, boxFit, holdBoth } from "@anime-studio/kit";
{ at: 0, actor: "ben", action: "grab", prop: "box", anchor: "hand", fit: boxFit([-55, 0], [55, 0]), also: holdBoth },
{ at: 0, actor: "ben", action: "play", clip: HOLD.box.clip, loop: true, layer: 1, fadeIn: 0, duration: 3.1, fadeOut: 0.3 },
{ at: 0.2, actor: "ben", action: "walkTo", x: 840, duration: 2.4 },     // carry pose on layer 1 over the walk
{ at: 3.0, actor: "ben", action: "release", prop: "box", keep: true },  // put down where the hands are
```

`boxFit(left, right)`: the box's left point on `hand`, its right point on `handB`. The engine carries
it between the hands: centred where `carry` puts them, foreshortened as the body turns (a box seen
end-on from the side), both hands moved onto its two points whatever its width, the far hand drawn
behind it (under the box, behind a tray's load) once the body turns, and a flipped holder's box
mirrored, never upside down. Put the points where the hands grip: the sides of a box, the rim of a
tray. Give the `carry` clip a `duration` that ends just after the release, or the arms keep carrying air.

**A bag swinging from the hand**

```ts
{ at: 0, actor: "ana", action: "grab", prop: "bag", anchor: "handB", hang: { point: [0, 0], damping: 0.25 } },
```

`hang`: `point` (the handle), `length`, `damping` (0.25 loose … 1 no overshoot), `limit` (70°),
`gravity`. It swings back on setting off and forward on the stop; it restarts at rest on a flip.
`hang` and `fit` cannot be combined. Use the far hand for carried bags so the near hand stays free
for gestures.

**A handle in the fist** (a knife, a sword, a wand, a mug): fit it by two points, the second along its
long axis. The kit's hand then shows its back or its palm as the camera sees it; from the palm the
handle passes between the palm and the fingers. Draw the handle about 0.5–0.7 of the hand's radius thick.

```ts
{ at: 0, actor: "ana", action: "grab", prop: "knife", anchor: "hand",
  fit: [{ point: [0, 0], anchor: "palm" }, { point: [0, -40], dir: [0, -1, 0], fixed: true }] },   // upright
```

**Drinking**: grab the glass as above, hold it with a clip or a `reach`, then `drink`. `lip` is the rim
on the drinker's side, `bottom` the same side of its base. Add the closed eyes yourself.

```ts
{ at: 2, actor: "ben", action: "drink", prop: "glass", lip: [4, -42], bottom: [4, 28], duration: 2, tip: 20 },
```

**Held to the face** (phone at the ear, cigarette, bottle): `fit` with two anchors
(`[{ point: EAR_PT, anchor: "ear" }, { point: MOUTH_PT, anchor: "mouth" }]`) or a 3D `dir`, then
play `phone`, `smoke` or `drink`. In a staging, the director's `use` beat and the `phone` / `smoke`
/ `drink` gestures do this when the prop kind declares its points.

## Putting something down on a table

The hand lets go where it is; the prop does not fall unless it has a `body`. So:

1. Stage the walk and the release.
2. Measure: `propPlacement(compileScene(doc, assets), prop, tRelease)` → `x`, `y`.
3. Put the table's top under the prop's bottom edge (`y + half its height`), and its body under
   the prop's `x` — or move where the character stops.

`examples/hold.ts --measure` prints it.

## Physics props

A prop with `body` (`dynamic`) follows the hand while held and leaves with the hand's velocity on
`release` (or `velocity`). Bake with `prepareScene` from `@anime-studio/rigid` (it runs the
Rapier simulation); add a static floor prop so it lands.

## Director beats for props

`pick`, `drop`, `give`, `throw`, `hold` (a prop), `use`, `take`, `putBack`, `dribble`, `carry`
(piggyback), `cradle` (a baby): the director walks the character over, chooses the free hand and
keeps props in the same hand when the holder turns round. Prefer them in stagings.

## Pitfalls

- A prop popping in: an object held in a scene is grabbed from `at: 0`.
- Two props in one hand: use `hand` and `handB`.
- `walkTo`, `fall` and `getUp` play their clips on layer 0. A held-prop clip (`carry`, `texting`,
  `read`) on layer 0 competes with the gait: put it on layer 1. End it (a `duration`) before a
  `fall`, or it overrides the falling limbs.
- `fit` without `face` on a flat prop: one side is drawn from every angle.
- Validate twice: look at the sheet and zoom into the hands (`magick f.png -crop … -resize 400%`).

## How the director carries a prop (2.5D rigs)

The grip is in the palm (`palm` / `palmB`), the fist over the prop. Declare the kind well and the
director picks the carry:

- `back` (the art seen from behind) on a flat prop — a phone, a card: it faces its holder; the
  camera sees the back, never the screen. Without `back` a phone is carried like a cup.
- `points.grip` and `points.top` — "up" on the prop runs from `grip` to `top`. A long prop (top
  further than 0.45 arm from the grip, or `carry: "down"`) hangs down-forward at rest and leans
  clear of the face when held up. Put `grip` where the hand closes (a bat: near the knob).
- anything else (a cup, a bottle; `carry: "up"` forces it) is carried upright in front of the
  body on a raised forearm that ignores the walk's swing.
- `hang: {}` — hangs from its `grip` point: put `grip` on the handle of a bag, not in its middle.

## Trays and wheeled suitcases (director)

Declare how the prop's kind is carried and the director holds the arm for you:

- `kit.props.<kind>.tray: { reach?, drop?, hand?: "near" }` — carried level on one hand (its `grip`
  point, the middle of its underside, on the palm). A `hold` beat offers it (the arm stretches out,
  back at `until`); `press` at it takes something from it. Draw what stands on it above y = 0.
- `kit.props.<kind>.pull: { handle?, wheel?, tilt? }` — pulled behind the holder, the hand on the
  `handle` point, the `wheel` point on the floor. `pick` takes it, an `exit` rolls it out, `drop`
  stands it. A case shorter than the hand can reach gets a warning: draw a longer handle.

The held arm ignores the walk's swing (2.5D rigs: `bones.<arm>.clipMix` 0; others: the hand's IK
chain). While the near hand carries a tray, `hold` of another prop (a phone) uses the far hand.
Check the crop of every such hand at full size before rendering.
