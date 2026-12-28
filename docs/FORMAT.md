# The `toon` Format — Specification v1

`toon` is an open, JSON-based format describing **2D cartoon characters** (art + skeleton +
physics + controls + animations) and **scenes** (actors, props, camera, script) that render
deterministically to SVG.

It is designed to be:

- **Writable by AI** — plain JSON, semantic names, setup-space coordinates, forgiving defaults
  and precise validation errors.
- **Writable by artists** — art is plain SVG; characters can be imported from drawing tools.
- **Deterministic** — every frame is a pure function of `(document, time)`, so frames can be
  rendered in any order and in parallel (as Remotion does).

Two document kinds exist:

| Kind | Extension | Root `format` |
|---|---|---|
| Character | `*.toon.json` | `"toon"` |
| Scene | `*.scene.json` | `"toon-scene"` |
| Sequence | `*.sequence.json` | `"toon-sequence"` |

JSON Schemas are generated from the reference implementation and live in [`schemas/`](../schemas).

---

## 1. Conventions

| Quantity | Unit / convention |
|---|---|
| Length | SVG user units (px) |
| Axes | x → right, **y → down** (SVG convention) |
| Angle | **Degrees**, positive = clockwise on screen |
| Time | Seconds |
| Color | Any CSS color, or a palette token `palette(name)` |

### Spaces

- **Setup space** — the character's own coordinate system in its rest pose ("bind pose").
  By convention the origin `(0, 0)` is on the ground, between the feet. All character art is
  drawn in setup space unless stated otherwise.
- **Bone space** — local frame of a bone: origin at the bone's joint, +x along the bone.
- **Scene space** — the scene's coordinate system (`0..width`, `0..height`).

### Offsets, not absolutes

All animatable **character channels are offsets from the setup pose**: a rotation track value
of `30` means "30° more than the rest pose". This makes clips reusable and mixable.
Scene-level placement channels (actor `x`, `y`, camera, …) are absolute.

---

## 2. Character document (`*.toon.json`)

```jsonc
{
  "$schema": "../schemas/toon.schema.json",
  "format": "toon",
  "version": 1,
  "name": "pip",
  "meta": { "author": "…", "description": "…" },
  "palette": { "skin": "#F4A6C0", "dress": "#E4473B" },
  "defs": "<linearGradient id='shine'>…</linearGradient>",
  "art": { "head": "<ellipse cx='0' cy='-160' rx='60' ry='50' fill='palette(skin)'/>" },
  "skeleton": [ /* Bone */ ],
  "parts": [ /* Part — drawn in array order */ ],
  "anchors": { /* named points */ },
  "ik": [ /* IkChain */ ],
  "physics": [ /* PhysicsDef */ ],
  "colliders": [ /* Collider */ ],
  "controls": { /* name → Control */ },
  "behaviors": [ /* Behavior */ ],
  "clips": { /* name → Clip */ },
  "deformers": [ /* Deformer — lattice, bend, bulge, squash, curve */ ],
  "drivers": [ /* Driver — driven keys */ ]
}
```

### 2.1 `palette`

Map of color tokens. Any `palette(name)` occurrence inside art, `defs`, or part colors is
replaced with the color. Scenes may override palette entries per actor (recoloring).

### 2.2 `defs`

Raw SVG `<defs>` content (gradients, patterns, filters, clip paths). Ids are automatically
namespaced per actor, and `url(#id)` / `href="#id"` references are rewritten accordingly.

### 2.3 `art`

Map of reusable SVG fragments (markup string, without an outer `<svg>`). Coordinates are in
**setup space** by default. Wherever a part accepts an art reference, the value may be either an
art id (`"head"`) or inline markup (any string starting with `<`).

**Markup is sanitized.** Everything a document draws with ends up in the DOM of a browser (the
React and Remotion renderers inject it), so art, `defs`, switch variants (with the palette
applied), scene layer and prop `art` / `back`, and imported drawings go through the built-in
sanitizer when they are compiled: `<script>`, `<foreignObject>`, `<iframe>`, `<object>`,
`<embed>`, `<meta>`, `<link>` and `<base>` are removed with their content, as are `on*` event
attributes, `href` / `xlink:href` / `src` links other than a local `#id` or an embedded
`data:image/…` (no `javascript:` URLs, no external files or pages) and any `javascript:` value.
Everything else — gradients, patterns, filters, clip paths and masks, `<use href="#…">`, text,
`<style>` — is kept exactly as written. Embed images as `data:image/…` URLs.

**Lettering stays readable.** A drawing shown mirrored — an actor with `flip` or walking the
other way, a prop turned round with the hand that holds it, anything scaled by a negative x — has
every `<text>` of its art turned back about its own anchor (its `x`), inside its own `transform`:
the words read the right way round, in the place and with the lean the mirrored text would have.
A text that started at its anchor ends there (`text-anchor` start ↔ end; `middle` stays): give a
text its `text-anchor` on the element itself. `<text data-mirror="keep">` is left mirrored (a sign
seen from behind); lettering drawn as paths is a drawing like any other, and mirrors.

### 2.4 `skeleton`

An array of bones. Parents must be declared before children. Bones without `parent` are roots.
Each bone can be declared in **one** of two forms:

**Setup form** (recommended for AI and imported art) — joint and tip in setup space. The joint
lands on `from` and the tip on `to` whatever the parent's rest scale, mirroring or rotation and
whether the bone inherits them (the direction and length are taken in the space the bone's matrix
is composed in; a bone's own rest `scaleX` is folded into its length, a negative one points it the
other way):

```json
{ "id": "upperArmR", "parent": "body", "from": [20, -110], "to": [45, -70] }
```

**Local form** — relative to the parent bone:

```json
{ "id": "upperArmR", "parent": "body", "x": 20, "y": 10, "rotation": 58, "length": 47 }
```

| Field | Type | Default | Notes |
|---|---|---|---|
| `id` | string | — | Unique |
| `parent` | string | none | Parent bone id |
| `from`, `to` | `[x, y]` | — | Setup form. `to` omitted → length 0, world rotation 0 |
| `x`, `y`, `rotation`, `length` | number | 0 | Local form |
| `scaleX`, `scaleY` | number | 1 | Rest scale |
| `mass` | number | 1 | Used by physics (heavier = more inertia, slower response) |
| `limits.rotation` | `[min, max]` | none | Clamp of the rotation offset (degrees) after clips, tracks, pose controls and behaviors — before IK, `aim` and physics, which may still turn the bone past it (step 6 of 2.13) |
| `hang` | 0..1 | 0 | How much the bone hangs from its joint at rest, whatever the pose (0: as posed, 1: straight down, within `limits.rotation`): hair, an earring. The `bones.<id>.hang` channel adds to it |
| `inheritRotation` | boolean | true | |
| `inheritScale` | boolean | true | |

**Conventional bones.** A top-level bone named `ground` carries what stays on the floor under the
character — its shadow: the body's moves leave it where it is, but the actor's own placement turns it
with everything else, so a `fall` (3.3) fades out the parts drawn only on it while the body is off its
feet and back in once it is up again. A bone named `neck` is the one a `fall` bends so the head lines
up with the spine lying down (and lifts a big head off the floor); without one it bends the `head`
anchor's bone (2.6).

### 2.5 `parts`

Visual elements bound to bones. **Draw order = array order** (later parts are on top), unless
`z` is given (stable sort by `z`, default 0). Common fields: `id`, `type`, `z`, `opacity`
(default 1), `visible` (default true), `visibleWhen` (`{ part, variant }`: shown only while that switch
part shows one of these variants; `and: { part, variant }` adds a second condition).

| `type` | Purpose | Fields |
|---|---|---|
| `rigid` | Art rigidly attached to a bone (cut-out style) | `bone`, `art`, `space`, `clip?` (below) |
| `switch` | Swappable variants (mouths, eyes, hands, views) | `bone`, `variants: {name → art}`, `default`, `space`, `alt?` (`[{ when: { part, variant }, variants: {name → art} }]`: other drawings of some variants while another switch part shows one of `when.variant` — a hand drawn mirrored in the views it is seen from the other side; the first entry that holds and draws the current variant is used, the variant itself — what tracks, controls and holds set — does not change), `clip?` (below), `palm?` (`{ variant, hand: "right" \| "left", over? }`: the variant of a hand holding something with its palm towards the camera, 2.6) |
| `skinned` | Path whose points are deformed by several bones (bending limbs) | `path`, `bones`, `weights?`, `falloff`, style |
| `hose` | Procedural "rubber hose" limb through a bone chain | `bones`, `width`, `cap`, `smooth`, style |
| `hull` | A soft shape stretched over points of the skeleton: the rounded convex hull of circles (a skirt over the waist and the knees, a cape) | `points: [{ bone, at, r }]` (setup space), style, `clip?`, `covers?` |
| `solid` | Volumes on the bones of a 2.5D rig, drawn from the view every frame: cel shaded, composited per pixel by depth (legs, a lap, a skirt) | `bodies: [{ fill?, shade?, stroke?, strokeWidth?, blend?, shapes }]`, `step?` |
| `morph` | Blend shapes on a path (expressions, squish) | `bone`, `base`, `shapes: {name → path}`, `space`, `clip?` (another morph part whose current shape clips it: teeth and tongue inside the mouth), style |

Style fields (for path-based parts): `fill`, `stroke`, `strokeWidth`, `attrs` (extra SVG
attributes).

`space` is `"setup"` (default: art drawn where it sits in the rest pose) or `"bone"` (art drawn
in the bone's local frame, origin at the joint, +x along the bone).

`clip` (a part id or several, on a `rigid` or `switch` part) draws the part only inside the current
drawings of those `rigid`, `switch` or `morph` parts: the shapes they fill, as posed and deformed this
frame. Only the ones that are shown count, and with none shown the part is not drawn; an `opacity` of 0
is not hidden, so a part can be there only to clip. It puts one thing in front of another over part of
it, wherever the pose takes the two — the cartoon characters' shirt is drawn a second time inside
`hairCover…`, where long hair covers the head, so that the shoulders stay in front of the hair that falls
behind them however the body leans:

```json
{ "id": "hairCover", "type": "rigid", "bone": "hair", "art": "hairCover", "opacity": 0 },
{ "id": "collar", "type": "rigid", "bone": "body", "art": "torso", "clip": "hairCover" }
```

A Lottie export leaves such a part out (clip paths are not exported), with a warning.

On a `hull`, `clip` is a `solid` part drawn before it: the shape is drawn only over what that solid, and
the parts painted over it, show in the shape's own `fill`, up to their lines. Whatever is painted between
the two in another colour hides it — a sleeve, the body in front of the arm — but for the parts named in
`covers`, which it is there to cover, and for what is seen through (an `opacity` under 1). It is a path
like any other (no clip path in the drawing: a Lottie export has it too), worked out on every frame, and
nothing is drawn where the solid does not show. The cartoon characters' skin over the wrist is one: it
covers the line round the heel of the hand where the forearm's skin goes on into it, and leaves it where
the hand lies over the sleeve or the shirt:

```json
{ "id": "wristF", "type": "hull", "fill": "palette(skin)", "clip": "arms", "covers": ["handF", "handB"],
  "points": [{ "bone": "wristF", "at": [38, -196], "r": 7 }, { "bone": "armF2", "at": [36, -206], "r": 7 }] }
```

**`skinned`** — `bones` lists influencing bones. Without `weights`, each path point is weighted
automatically by inverse distance to each bone segment (`weight ∝ 1 / distance^falloff`,
default `falloff: 2`, top 2 influences). `weights` may give explicit per-point weights:
one array per point (in path order, after normalization to absolute cubic Béziers), each with
one entry per bone.

**`hose`** — the limb's centerline passes through each bone's joint and the last bone's tip,
smoothed with Catmull-Rom (`smooth`, 0..1, default 1). `width` is a number, `[start, end]`,
or one value per joint, scaled with the first bone's scale but not its squash (a squashed,
foreshortened thigh does not thin the limb). `cap`: `"round"` (default) or `"butt"`.

**`solid`** — needs a `rig3d`; every bone it names must be a 3D bone. Each body is a smooth union
(`blend`: over this distance) of shapes, each one of: a cone `{ from, to, r, until? }` between two points of
the skeleton (`r` a radius or `[at from, at to]`; `until`, 0–1: only this much of the way to `to`, as wide
there as the whole cone — a piece of a cone between two bones), a sphere `{ from, r }`, a rounded box `{ from, box: [hx, hy, hz],
round? }` or an ellipsoid `{ from, ellipsoid: [rx, ry, rz] }`, boxes and ellipsoids centred on `from` and
turned with its bone. Mixing them in one shape (`to`/`r` with `box` or `ellipsoid`, `round` without `box`) is a
validation error. A point is `{ bone, t?, at? }`: along the 3D bone (`t`: 0 = its
joint, 1 = its tip) plus an offset `[x, y, z]` in body space at rest, turned with the bone. Every
frame the shapes are posed and seen from the view, ray cast on a grid of `step` units (default 2)
and composited per cell by depth: the nearest body wins and is outlined where it passes in front of
another (a knee over its shin, a thigh over the other). A body is drawn as its `fill`, a `shade`
(the side turned away from the light, upper left) and a `stroke` outline. A `seamless` body has no outline where it
meets an occluder about level with it: cloth that carries on from the drawing under it (a dress's skirt
coming out of the torso) — left out right at the occluder and where the edge faces it (the occluder
within 10 rig units along the edge's outward normal: the drawing is a little larger than its occluder),
kept where the edge runs alongside the occluder's edge (a trouser leg's side under the torso's). Where
it passes in front of the drawing (more than 9 rig units nearer) it is one thing over another and keeps
its line — a thigh raised over the belly; a short fold with no line running into it is left out.
An occluder's `drawing` names the part whose drawing it stands for: where deformers bend that drawing
(a shirt curved along the spine) the occluder bends with it. In a body squeezed as a whole (its root's
`scaleX` and `scaleY` apart, a turn) the occluders on a `foreshorten` bone are squeezed as its drawing is.
Two levels say what that drawing is, each a point like a shape's, `{ bone, t?, at? }`, the level across
its bone there:

- `end`, on an occluder: the drawing it stands for is cut flat there (a torso at the hips), nothing of
  it past that level. Its shapes can then be the drawing's own volume, whole, and the outline of a body
  going on from it is exact: under the drawing or not. Such a body starts 10 rig units before the end,
  over whatever line is drawn along it.
- `hem`, on a drawn body: where the drawing goes over to this body's own cloth (the shirt's hem on a
  torso drawn down to the trousers). Above it the drawing lies over the body, which shows there only
  where it is clearly in front (12 rig units or more), with its line; below it a `seamless` body carries
  the drawing on.

`join` (tags, e.g. the material's palette key) leaves out the outline where
the body meets another body sharing a tag at nearly the same depth — a sleeve out of a shirt, a
trouser leg out of the seat, one cloth with no seam; an occluder's `join` names the materials of the
drawing it stands for. `joinAt` (`{ bone, t?, at?, r }`) keeps that to within `r` of a point: a bare arm
out of a vest is one skin with the shoulder, and keeps its line over the cloth of the belly below.
Within it the two are one whatever their depths: the body is drawn over an occluder of its material
(which counts up to `r` farther back, less towards the edge, and as much again as the body leans away
from the drawing the occluder stands for) with no line between them — no ball set into the chest, no line in pieces. A body leaning towards the
viewer lifts its arm's root off the shoulder its drawing shows: the point counts at both places, and
on the way between them.
With `to` in it (a point like a shape's: the limb's next joint), all that holds for the joint's round
top; past the joint, towards `to`, the two are one only where they are about level (up to 0.6 `r`): a
sleeve hanging in front of the chest, seen from the side, is outlined from the shoulder down.
Drawn bodies that share a `join` tag and an ink (the same `stroke` and
`strokeWidth`) are one **piece**: they are outlined together, one line round what is seen of them
all (an upper arm and its forearm: no line and no notch at the elbow, however it bends), and painted
whole underneath when they share a `fill` too, so no hairline shows between them. Inside a piece a
line is drawn only where one of its bodies folds over another that goes on beyond it (a forearm
brought back over its upper arm, a leg in front of the other): the fold's edge. Where two of them run
into each other there is none — unless both have a `crease` (degrees): then one is drawn along the
crossing wherever their surfaces turn away from each other by at least that much (two trouser legs,
the thighs pressed together, parted from where they leave the seat). Two bodies that share a border,
of one piece or not, are traced along the same line there (a sleeve's hem on the arm). `open` (points on
the 3D bones like a shape's — `{ bone, t, at? }` — each with a radius `r`) leaves the outline open
within `r` of each point in the picture: the end of a limb another drawing goes on from (a hand out
of a bare forearm), which closed is a line across the wrist wherever the hand is drawn under its
arm. Only the end itself: where the body passes more than three times `r` in front of the point (a
forearm pointing away, its elbow over its wrist), the line stays. With `on` (`{ bone, at: [x, y] }`:
a point of a 2D bone's drawing, in setup space) the opening is centred on that point as posed
instead — the heel of the hand, so it turns with a hand bent at the wrist (the end keeps its line on
the outside of the bend and opens further on the inside); `at` still says how deep the end is. A body without a `fill`
is an **occluder**: it hides the bodies behind it and draws nothing, so what was drawn before the
solid shows through. Put the solid after a flat drawing of the torso with an occluder roughly inside
it (a little smaller: a larger one would cut holes): the legs are drawn over the torso only where
they are nearer (a lap facing the camera), and hidden behind a body turned away. A held pose is
drawn once (cached). An occluder's `margin` (rig units) covers the band between it and the drawing it
stands for: past its edge in the picture it also hides, that far out, what is more than `margin`
behind its edge there (the depth of its silhouette, the middle of the volume) — a far arm hanging at
a torso's edge goes in behind the drawn torso cleanly instead of showing a sliver with its own
outline along the torso's line, while a body level with the edge (an arm at the side of a torso seen
from the front) or nearer is drawn as without it.

Drawing conventions over strict depth: an occluder with `over` (rig units) is drawn over the shapes
marked `under: true` wherever it covers them, as if that much nearer — a cartoon head is drawn over
its shoulders, so the head's occluder has `over` and the upper arms and sleeves are `under`: a
shoulder turned towards the camera never covers the jaw. Shapes not marked keep their true depth (a
forearm holding a phone at the ear, a glass at the mouth).

```json
{ "id": "legs", "type": "solid", "bodies": [
  { "shapes": [{ "from": { "bone": "body", "at": [0, -70, 0] }, "box": [40, 75, 28], "round": 14 }] },
  { "fill": "palette(skin)", "shade": "palette(skinShade)", "stroke": "palette(skinLine)", "strokeWidth": 2.8, "blend": 5,
    "shapes": [{ "from": { "bone": "legF1" }, "to": { "bone": "legF1", "t": 1 }, "r": [19, 14] },
               { "from": { "bone": "legF2" }, "to": { "bone": "legF2", "t": 0.97 }, "r": [12, 10] }] }
] }
```

**`morph`** — every shape must describe the same figure; paths are normalized to cubic Béziers
and resampled to matching segment counts. Result = `base + Σ weightᵢ · (shapeᵢ − base)`.

### 2.6 `anchors`

Named points attached to bones, used by the script (`lookAt` targets, `grab`, speech bubbles):

```json
"anchors": { "head": { "bone": "head", "at": [10, -170] }, "handR": { "bone": "forearmR", "at": [60, -40] } }
```

`at` is in setup space. If a character has a `head` anchor, other actors looking at it aim there.
A body lying down (`fall`, 3.3) lays its spine — from the `hip` anchor (the hip joint; default the
middle of the first joints of the leg IK chains, the chains standing on the floor) to the `head`
anchor — flat on the floor.
A rig with a pose control named `side` (`right` / `left`) gets it from the actor's facing every frame
(`left` when the actor is mirrored): use it to keep asymmetric details on the same side of the body.
A held prop is drawn just above its holder, and the parts on the holding anchor's bone (the hand)
above the prop: the fingers wrap around it — a `switch` part on that bone (and on the bones of the
grab's `also` anchors: every hand holding it) shows its `grip` variant
while the prop is held (or the variant named after the anchor when it has one: a prop held at `fist`),
over whatever the clips and controls chose for the hand, and goes back to them on release.
**A hand seen from its palm.** A `switch` part on a hand may say `palm: { variant, hand: "right" | "left", over? }`
(2.4): while a prop fitted to that hand's anchor by two points (`fit`) is held with the palm towards the camera, the
part shows that variant, drawn under the prop, and a part whose `palm` has `over: true` shows its own above the
prop — the palm behind the handle, the fingers and the thumb closed in front of it. Which side is seen follows from
the hand, the way the fingers point and the way the prop's thumb end points (the top of its art, or the `fit`'s second
point for a prop drawn lying), mirrored with the actor. The hand also turns at the wrist, 50° at most, so that the
fingers lie across the prop. Left as they were: a hand behind the body, a two-handed carry, a hung prop, one with a `back`,
one held by one point, and one held at an anchor that names a variant. The kit's characters have it on both hands.
A `grab` action may `fit` the prop to the body: `fit: [{ point, anchor }, { point, anchor }?]` puts the
prop's first point (its art's coordinates, scaled and mirrored as the prop is drawn — a flipped prop keeps its
point on the anchor) on the first anchor, turned so its second point points at the second anchor, every frame; with one point it turns with that anchor's bone.
**Two-handed carry.** When both points are on hands that end IK chains (`hand` and `handB`: the kit's
`boxFit`), the prop is carried between them instead: centred between where the playing clip puts the
hands (`carry`), level with the line between them, foreshortened along its axis as that line turns
away from the picture on a 2.5D rig (its length in the picture over its length in 3D, never below
0.35: a box seen end-on), and mirrored rather than turned upside down when the line points the other
way (facing left, seen from behind). Each hand is then held on its point (its chain reaches it in 3D,
keeping the hand's depth), so both hands are on the prop's ends whatever its size; a hand on the far
side of the prop (the line turned more than about 17° from the picture) is drawn under it, behind its
load, and seen end-on it stays behind the near hand. After `release` the hands ease off the points
over 0.25 s. A `reach` of the same chain overrides its hold. `carryHold` (API) reports it. The second entry may be a
direction instead, `{ point, angle }` (degrees in the actor's frame: 0 forward, -90 up), turning with
the first anchor's bone — or, with `fixed: true`, not (a cigarette held upright between the fingers).
On a 2.5D rig it may be a 3D direction, `{ point, dir: [x, y, z], view? }` (body space: z towards the
viewer seen from the front), projected every frame for the view named by the control `view` (default
`"view"`; `"head"` for a head turned on its own): the prop turns and foreshortens (along its x axis)
as the head turns — a cigarette on the lips points at the camera from the front, sideways in profile. With `fixed: true` the 3D
direction stays in the body's frame instead of turning with the first anchor's bone (a phone held upright
in front of the face however the wrist bends). With `face: [x, y, z]` (body space, like `dir`) the prop
is **flat and two-sided** (a phone, a book, a card): `face` is where its front (`art`) faces — towards the
eyes for something being looked at. Seen from the current view it is foreshortened across its axis by
how squarely the front faces the camera (never thinner than its edge, 0.3 of its width: thicker than life, to read), shows the prop's
`back` art (drawn as seen from behind: a phone's case) while the front faces away, and the holding hand
is drawn over the back (the fingers wrap it) but behind the front. A prop held in a hand that a 2.5D rig draws behind its body (seen from behind, a phone in front of the chest) is drawn behind the body too. A `reach` target can be a
prop's point (`{ prop, point, from? }`), even on a prop fitted to the reaching actor's own body (a hand
holding the phone at its ear); `from` (degrees in the actor's frame: 0 forward, 90 from below) is where
the forearm comes from — the elbow goes there, the upper arm foreshortened when the hand is close to
the shoulder (the elbow points at the camera). It blends with the target: between two gripped reaches the
direction turns from one to the other; between a free reach and a gripped one it switches halfway through the
blend.
`turn` (0..1, optional) makes a prop held at the anchor turn with the bone: 1 turns it as much as
the hand turns from its rest pose (a phone at the ear, a bottle tipped to the mouth), 0 keeps it
upright. Draw held props the way they look in the hand at rest (arm hanging).
A prop carried by its handle (a bag of charcoal, a bucket, a lantern, a purse) can **hang** from the
hand instead of sitting rigid in the fist: `grab` with `hang` (§3.3) puts the prop's handle on the
anchor and lets it swing like a pendulum with the holder's walk. It ignores the anchor's `turn` and
cannot be combined with `fit`. Draw a hung prop hanging straight down from its handle, the way it
hangs at rest.

### 2.6b `rig3d` (2.5D rigs)

A rig whose bones are posed in 3D and drawn from any angle:

```json
"rig3d": {
  "bones": { "legF1": { "from": [-20, -250, 0], "to": [-20, -125, 6] }, "...": {} },
  "views": { "front": 0, "profile": 36, "side": 90, "back": 180 },
  "pitch": 18,
  "chains": [{ "bones": ["legF1", "legF2"], "parts": ["legF", "shoeF"] }],
  "front": "armF", "back": "hairBack"
}
```

`bones` gives each 3D bone's rest joint and tip in body space (the front view: x right, y down,
z towards the viewer). Every frame, before IK, the bones are posed in 3D — a bone's `rotation` turns
it about the body's sideways axis (the plane of a side view: what a clip authored in profile means),
`turn` about the vertical axis (+ turns the front towards +x), `spread` about the forward axis
(+ swings a hanging limb towards −x: to the viewer's left in the front view), `sway` and `surge` move
its joint sideways (+x) and forwards (px, body space) — and projected with the yaw of the
current `view` (`views`, degrees: 0 faces the camera) and `pitch`; the 2D bones are set to match
(place, direction, and for the chains' bones — limbs — foreshortening as a squash; a torso or a
head is a drawing of a volume and is never squashed, except the bones listed in `foreshorten` —
volumes whose drawing still shortens along the bone as the projection shortens it, never widening:
a torso leaning towards the viewer, so what hangs from it (the shoulders, the neck) stays on the
drawing — and a solid's occluder on such a bone is placed with that drawing (the volume at rest in
this view, taken through the drawing's map in the picture, its cones squashed with it), so it hides what the
drawing covers and nothing more; the bones' 2D scales — rest, channels, a scaled
parent — are composed as in the 2D pipeline, so a scaled rig projects where its 3D skeleton says). A scaled parent of the 3D skeleton (the root's `scaleX` / `scaleY`: the kit's chibi swap) scales the 3D body uniformly, by the square root of the parent's world scale determinant: the pose is solved at rest size (leg IK measured in the parent's units, so planted feet stay on the ground) and scaled about the first 3D bone's joint before the projection, and `solid` parts scale their shapes — offsets, radii, sizes — with it (`Rig3dFrame.k`). A bone that does not inherit its parent's
rotation (`inheritRotation: false`: a foot staying level) turns with the body, not its parent. Leg IK (feet planted while walking) is solved in the
side plane first — forward and height from the chain's `ik.<id>.x` / `.y`, folding the way `ik.<id>.bend` says, the
ground under the foot by its height — so walks foreshorten from the front. The foot's target stays where it is while
the hips move over it: hips that shift (`sway`, `surge`), tip (`spread`), turn or bob leave a planted foot in its place and
level, the leg leaning sideways to it (a weight shift is hips keyed over one foot, nothing else). On a bone that is not
part of a limb (the torso, the head) `squash` is a move of the skeleton too — what hangs from a stretched torso rises
with it — and so is `y` above the hips (a shrug's shoulders). A leg is a two-bone IK chain of 3D bones
that hangs (mostly vertical at rest, pointing down) and ends at the bottom of the 3D skeleton (its rest tip within a
tenth of the skeleton's height of the lowest 3D point); arms hang too but end at the hips and are solved in the
picture, as is a leg held on an absolute target (a pedal). A placed leg keeps its IK mix: springs on it give way.
A two-bone IK chain of 3D bones held on a target (a scene `reach`, `ikTarget`) that is not a leg is
solved in 3D too, before the projection: the target (character space) is put on the plane through the
chain's root joint parallel to the picture (the root's view depth; a hold's `depth`, when given: a carrying hand kept in front of the body) — brought along the line of sight as far as the arm needs to go round the body (the body clearance, below) — and the limb reaches it bending
towards the grip's `from` (that direction in the picture), else the way its middle joint bends in the
pose (else down and back) — the upper bone's `rotation`/`spread` and the lower one's `rotation`/`turn`
solved (the upper's `turn` and the lower's `spread` kept), of the two solutions the one nearest the
pose. The four values are blended with the pose's by the reach's weight, so the limb fades in and out
without a jump. Out of reach the limb points straight at the target. The drawn limb (a solid on the 3D
bones) and the 2D bones (the hand drawn on them) stay together.
Limbs (`chains`; `limb: false` on an entry makes its bones only rank its parts — no foreshortening, no face clearance: the far arm's drawing ranked by its upper arm) clearly nearer than the body
are drawn just before the `front` part (in the chains' order: legs, then arms resting on them),
clearly farther ones just after the `back` part. `points` names points on the 3D bones
(`{ "mouth": { "bone": "head", "at": [0, -40, 44] } }`: an offset from the bone's rest joint) — where
the director's 3D reaches go (a hand taking something from the mouth, holding it at the chest).
`keepOut: [{ bone, at, radii }]` are ellipsoids (posed with their bone) a reached hand never goes into
(the torso, the head — the kit's cartoon rigs make them from the drawn volumes, the cranium with its
hair, the face and the torso, grown by a hand's half thickness).
A body lying down (`fall`, 3.3) is measured with them as drawn in the actor's view: the `torso`
ellipsoids and the arms hanging at rest (the `clear` arms, `torsoGap` round them, twice that at the
shoulder) — their reach behind the spine (in front of it, face down) is how high the spine lies above
the floor, and where they stick out more towards the head the head end is raised so they rest on it
— and the head's `keepOut` (on the `head` anchor's bone) how far a big head reaches past them,
lifted by the neck, then by raising the head end of the body more, so nothing sinks into the floor.
Lying turns the drawn view onto its back: from the side the floor is behind the body; from three
quarters or the front it is the near side, where the near arm lies along the body.

**Torso clearance.** With `torso` (ellipsoids on bones, like `keepOut`: the torso as drawn) and
`torsoGap` (an arm's half width, rig units), a far arm never lies along the torso's outline in the
picture — half of it peeking out as a crescent, a stump of forearm cut off at the waist. After the
face clearance, an arm clearly behind the torso (its upper arm farther than the torso's middle by more
than 2 × `torsoGap`), hanging down (the wrist well below the elbow) and not held on a target, whose
centre line (the middle of the upper arm, the elbow, the middle of the forearm, near the wrist, the hand) has a
point on the outline — outside the outline shrunk by the gap, inside it grown by the gap — is squeezed
towards the nearer edge of that band, continuously: with tOut and tIn the least `spread` turns that
show it clear beside the torso or tuck it behind (0.5° steps, bisected), x = tIn / (tIn + tOut) is
mapped through an S-curve (power 3) and the arm turned by the difference × (tIn + tOut). A still arm
hardly lies on the outline; a swinging one (a walk) crosses it quickly but never jumps between
frames. A band wider than 36° (neither way near) fades out of the rule.

**Body clearance.** With `torso` and `torsoGap`, an arm never goes into the torso: a clip made on a
lean body, hands held before the chest, a body leaning over its arm — played by a heavy character the
forearm sank into the belly. After the 3D pose and the 3D reaches (and again when the face clearance
moved the arm), each arm is measured at the elbow's half of its upper arm, along its forearm and at the
wrist; where it is closer to the ellipsoids than 0.7 of `torsoGap` (the wrist: 0.35) it comes out to
lie on them. `shoulders` (`[{ bone, from, to, r }]`: round bars on bones, offsets from the joint in body space)
are the torso's shoulders as drawn: the arm comes out of them, so only the wrist and the forearm's half
next to it are kept out of them, as out of the ellipsoids (a hand at the ear over thick shoulders). First the
hand, along the way out of the torso; then the
elbow, turned about the line from the shoulder to the hand towards the arm's own side by the least
that takes the arm out (3° steps, bisected); then, if that is not enough, the hand by what is left. An
arm that is clear is left exactly as posed, and one that touches slides along the body: each step is
only as large as the arm is deep. A hand held on a target stays on its point of the picture and moves
along the line of sight only: as far as takes the straight line from the shoulder to it past the torso
(easing in over a rim round its outline, 0.35 of its radius, so a hand moving across does not jump),
then by the steps above. It passes in front of the body — a hand sent to the other side lies across
the chest, not through it — or, turned from about three quarters to the side, on the arm's own side:
the near arm over the body, the far one behind it. An arm too short to go round falls short of the
point in its direction. A hold with a `depth` of its own keeps it.

**Face clearance.** After the 3D pose and the 3D reaches every arm is kept off the face, in two
stages. An arm is a `chains` entry whose last bone and that bone's 3D parent make a two-bone limb
that is not a leg; the keep-outs it is kept off are those on bones that are neither an ancestor of
the limb's root (the torso's keep-out is on `body`, which the shoulder hangs from: left out) nor in
the limb itself (in practice the head's: the cranium with its hair, the face, the nose). *In 3D
(always), the whole arm:* with q the normalised distance from an ellipsoid (1 on its surface), a point
with q < 0.98 is inside — one on the surface (a hand resting on the face) is left alone. First the
upper arm, sampled from `SHOULDER_UNDER` (0.5: its shoulder's end is drawn under the head whatever the
pose) to the elbow: when a sample is inside, the whole arm turns rigidly about the shoulder (the elbow
keeps its bend) along the great circle the samples' way out leads (their normals across the arm,
weighted by depth and by how far out along the arm — a continuous direction, so an arm swept through a
big head slides round it, up beside it), by the least angle (2° steps, bisected) that brings every
sample out to q = 0.982. Then the forearm (at 0.25, 0.5, 0.75 of it) and the hand (the last bone's
tip): a point inside is moved along the ellipsoid's normal to q = 0.982, the hand target becomes
`hand + Δhand + Δforearm × |hand − shoulder| / |forearm point − shoulder|` (the deepest forearm sample)
put back at the hand's distance from the shoulder (the arm swings out keeping its bend), and the limb
is solved again with the elbow bending the way it bends in the pose, up to six times; both stages run
again once if the hand's push swung the elbow back in. *In the picture:* a cartoon has no depth, so an
arm between the camera and the face hides it, and a hand behind the head is lost. Each keep-out is
projected to the picture (its outline ellipse, grown by `torsoGap`, the arm's half width); the arm must
stay outside every outline by a normalised distance of 1.1 — the upper arm from `SHOULDER_UNDER` to
the elbow and the forearm where they are in front of the head's middle along the line of sight (the
diameter conjugate to it: behind it the head hides them — a far arm raised behind the head shows from
behind it), and the forearm and the hand (0.2 of the forearm past the wrist) wherever they are (never
lost behind the head, never seen sticking out of the face); parts that show in the pose as it came
count wherever they are moved to (an arm drawn over the head is moved off it, never tucked behind it).
If it does not, the upper bone is turned by the least amount that clears it (2° steps up to 135°,
bisected to the outline) along one of four ways, each taken in body space (the way an arm goes never
switches with the view): its `rotation` forward (round the face in front, or down under the chin) or
back (behind the head: it costs 30° more — an arm goes round the face in front sooner than it folds
back behind the head), its `spread` out to its own side or in. Each way's cost is how far the hand's
direction from the shoulder turns; the cheaper way of the channel that turns the arm in the picture
(facing the camera, |sin yaw| < 0.5, the spread; from a side the rotation) is taken, else the other
channel's. In a scene the way and the turn are carried from frame to frame (`CharacterInput.face`,
the actor's bake steps through the scene in smooth time — the physics bake's steps, or 60 a second for
an actor without springs): the kept way holds while it clears and the other way of its channel is not
cheaper by 45°, and the turn changes by at most 1080° a second, so a raised arm never flips from side
to side as it moves and one going round to the other side crosses quickly, never jumps (evaluated on
its own, a pose takes the cheaper way). Then the 3D stage runs again (the correction never puts the
arm into the head). *Who is kept clear in the picture:* direct poses (`set`
tracks, a director's FK rotations) and clips marked `clear` (2.11). Authored clips are not: the
correction of each arm a clip moves is scaled by 1 − the largest weight of the playing clips without
`clear` that move it — a playing wave or drink is left exactly as authored, and as it fades out over
a direct pose the correction fades in (continuous). Nor is the arm whose hand holds a prop fitted to
a point of the head (`grab` with `fit`, its first point on `mouth`, `ear`…: a cup at the lips, a
phone at the ear): that hand is in front of the face on purpose, and moved off it, it would leave the
prop behind — the arm is left where it is posed from 0.35 s before the prop gets there to 0.35 s
after it leaves, eased in and out. The 3D stage applies to everything. A chain may say `tip: true` (ranked by the last bone's tip: a hand by its
wrist), `margin` and `behind: "<solid part>"`: drawn behind the body when that tip is hidden by the
solid's occluders (a hand behind the hips) — by something other than its own limb: occluders on the
chain's own bones (its arm as an occluder in the other arm's solid) always have the wrist inside them
and are left out, so a hand thrust out in front of the chest stays in front, frame after frame.
`ahead: "<bone>"` is the other way round, for a drawing ranked by its upper arm: while that bone's tip
(the wrist, by the forearm) is over the occluders of the chain's solid in the picture and nearer than
them, the parts keep their place instead of going behind the body — a far arm brought round onto the
belly is drawn in front of it, down to its hand.

### 2.7 `ik`

```json
{ "id": "handR", "bones": ["upperArmR", "forearmR"], "bend": 1, "mix": 1 }
```

| Field | Default | Notes |
|---|---|---|
| `bones` | — | Chain root → end. 2 bones: analytic two-bone solver. 3+: FABRIK |
| `bend` | `1` | Bend direction for two-bone chains: `1` or `-1` |
| `zigzag` | `false` | A three-bone chain folding as a zigzag (a quadruped's hind leg: thigh, gaskin, cannon): the last bone turns with the first, so the two joints open and close together and the leg keeps its lightning-bolt shape from stretched to folded. `bend` is the side the first joint folds to |
| `mix` | `1` | 0 = FK only, 1 = full IK |

The target is the chain tip in the rest pose plus the `ik.<id>.x` / `ik.<id>.y` offsets.

### 2.8 `physics`

Secondary motion, simulated at a fixed rate (default 120 Hz) and baked — fully deterministic.

| `type` | Fields | Use |
|---|---|---|
| `spring` | `bones` (chain), `stiffness` (0..1, 0.5), `damping` (0..1, 0.3), `gravity` (`[x,y]` px/s², `[0,0]`), `inertia` (0..1, 1), `mix` (0..1, 1), `limit` (degrees, none: the most each bone swings away from its pose) | Tails, ears, hair, antennae, a coat's or a skirt's hem |
| `jiggle` | `bone`, `stiffness`, `damping`, `translate` (0..1, 0.5), `squash` (0..1, 0.3), `mix` | Bellies, cheeks — follow-through with volume-preserving squash & stretch |

Each bone's `mass` scales the response: heavier bones lag more and settle slower.
`stiffness` maps to a natural frequency of 0.5–5 Hz (quadratically, for finer control of loose
parts); `damping` maps to a damping ratio of 0.04–1. Jiggle squash only reacts to lag **along the
bone's own axis**, so sideways motion (walking, stopping) never deforms the bone. When an actor
flips (`face`, `walkTo` turning around), the simulation restarts at rest: an instant turn is a
cartoon cut, not a physical motion, so tails and ears don't whip across the screen.
A limb placed by IK stays where it was put while the body it hangs from bounces: the front paws of a
quadruped keep their place on the floor under a jiggling body, a hand stays on what it holds. On a
2.5D rig the solids posed on the 3D bones move with the springs (a skirt with its hem's bone).

### 2.8b `colliders`

Capsules along bones (circles for zero-length bones) that scene rigid bodies collide with.
They follow the animation as kinematic bodies.

```json
"colliders": [{ "bone": "body", "radius": 46 }, { "bone": "head", "radius": 50 }]
```

### 2.9 `controls`

High-level, semantic parameters. **Animate controls instead of bones whenever possible** — this
is the main interface for AI-driven animation.

| `type` | Fields | Channel value |
|---|---|---|
| `viseme` | `part` (switch **or morph** part id, or a list of them — e.g. one mouth per view, all driven together), `map?` (viseme → variant/shape), `yield?` (mouth shape → 0..1: shapes that give way while it speaks, and how much — an emotion's wide-open smile under the visemes, back when the line ends) | Viseme letter `A B C D E F G H X`, or a weight blend `{ "C": 0.3, "D": 0.7 }` |
| `aim` | `targets: [{ bone, weight=1, mode="rotate", forward=0, maxAngle=60, radius=0 }]` | `[x, y]` setup-space point, an actor/prop id (in scenes), or `null` (off) |
| `pose` | `poses: { name → { channel → value } }`, `take?` (`{ channel → value }`: added half way from one pose to another, none at either end — the head giving for an instant as a face changes) | Pose name, or `{ name → weight }` blend |

`aim` modes: `rotate` turns the bone so its `forward` direction (degrees, added to the bone's world
angle: for a head bone drawn pointing up (−90°) on a profile facing right, `forward` is +90)
points at the target, limited by `maxAngle` and scaled by `weight`; `translate` moves the bone
towards the target by at most `radius` (pupils).

`pose` entries may contain any character channel, including `parts.<id>.variant`, so poses
can also express **views** (front / profile) and **emotions**. Numeric pose values are **added**
on top of the current animation (an emotion layers over a walk); variants override. A pose control
with `override: true` sets its numbers instead (a head turned on its own placing the head's points
where another control — the body's view — also moved them).

A pose control's value in a scene (a `pose` action, a `set` of `controls.<id>`, a `tracks` key) must
name its poses — every name of a weight blend too; `null` unsets it. Anything else is a validation
error listing the valid names (it would draw the default). A 2.5D rig's `view` accepts its drawn
views (`rig3d.views`) and has no mirrored drawings: a body turned the other way is the same view
with the actor's `flip` (or a `face` action), so `"~half"` is an error that says so. A control that
draws mirrored angles of its own lists them as poses (the kit's `head`: `"~q50"`).

**Fluid lip sync:** with a `morph` mouth, the `say` action cross-fades visemes (~60 ms) so the
mouth flows between shapes. With a `switch` mouth the strongest viseme is shown (classic cut-out).
Missing visemes fall back to the closest available shape, along a chain (a viseme's fallbacks, then theirs,
in the listed order) until one the mouth draws is found: `H → C`, `G → B`, `X → A`; `E` on a mouth with only
`A`, `B` and `X` shows `B`, and a mouth with only `X` shows `X` for everything. The control's `map` applies at
every step.

### 2.10 `behaviors`

Procedural, seeded, deterministic motion layered on top of everything else.

| `type` | Fields |
|---|---|
| `blink` | `id`, `part` (switch), `open`, `closed`, `interval` (`[min, max]` s, `[2, 5]`; both ≥ 0, max ≥ min), `duration` (0.15; > 0) |
| `breathe` | `id`, `bone`, `amount` (squash ratio, 0.02), `period` (s, 3.5) |
| `sway` | `id`, `bone`, `angle` (degrees, 2), `period` (s, 4) |

`blink` only closes the eyes when the part currently shows the `open` variant.
Each behavior has a `behaviors.<id>.mix` channel (default 1). Behaviours are seeded by the
character's `seed` and their own `id`, and run on the scene's `clock` (3: a film's clock, when the
scene is a shot of one); `blinkTimes(behaviorSeed(seed, id), interval, duration, until)` lists
when a blink closes the eyes.

### 2.11 `clips`

```json
"wave": {
  "duration": 1.2,
  "loop": true,
  "stride": 0,
  "tracks": {
    "bones.upperArmR.rotation": [[0, 0], [0.3, -120, "easeOut"], [0.6, -100, "easeInOut"], [0.9, -120], [1.2, 0]]
  }
}
```

- `clear` (boolean, default `false`): on a 2.5D rig, the engine keeps the arms this clip moves clear of
  the head in the picture (the picture-space face clearance, 2.6b): never over the face or the hair,
  never lost behind the head. Mark every clip whose hands never go to the face (a cheer, a jump, a
  wave beside the head, a punch); leave it off where the contact is the intent (a drink, a facepalm, a
  phone at the ear). Off by default: a clip is authored motion and its arms are left where it puts them
  (the 3D keep-out of the head still applies: the whole arm stays out of it).
- `stepped` (boolean, default `false`): pose to pose without in-betweens — every key is held until
  the next one snaps in, as if each had `ease: "hold"` (their own eases are ignored). Limited
  animation, blocking, a held-drawing gag.
- `duration` (s), `loop` (default `false`), `stride` (px: the body's travel per cycle for
  locomotion clips — the planted foot's speed × `duration`; with flights, a run's cycle, more than
  the planted feet's own travel; used by `walkTo` to avoid foot sliding).
- `tracks`: `channel → keyframes`. A keyframe is `[t, value]`, `[t, value, ease]` or
  `{ "t": …, "v": …, "ease": … }`, sorted by `t`.
- **The `ease` of a key shapes the segment arriving at that key.**
- **Without `ease`, numeric and vector keys use a smooth monotone spline ("auto")**: motion flows
  through intermediate keys without stopping, eases in/out at the first and last key and at
  extremes, and never overshoots the key values. Looping clips whose first and last values match
  are smooth across the loop seam. Use `"linear"` explicitly for constant speed (e.g. a foot in
  contact with the ground).
- Values: number, string (always stepped), or `[x, y]` (component-wise).
- Before the first key the first value holds; after the last key the last value holds.
- **Held keys.** Two eases make a value jump instead of travel. `"step"` on a key holds the
  previous value until this key, then jumps to it. `"hold"` on a key works the other way round: the
  key is reached like a key without `ease` (the spline), then its value is **held until the next key,
  which snaps in** — whatever that key's own ease (a held drawing; the segment after a held key has no
  in-betweens). A key that snaps in after a hold leaves at rest (the spline eases out of it), and the
  held segment does not bend the spline around it. A track whose keys are all `"hold"` is fully
  stepped. The same holds for scene `tracks` (3.2). Used as the ease of a single move (a `set`, a
  `camera` move), `"hold"` behaves like `"step"`.

**Easings:** `linear`, `step`, `hold`, `easeIn`, `easeOut`, `easeInOut` (cubic), `sineIn`, `sineOut`,
`sineInOut`, `backIn`, `backOut`, `backInOut` (anticipation / overshoot), `elasticOut`,
`bounceOut`, `[x1, y1, x2, y2]` (CSS cubic-bezier), or a spring:
`{ "spring": { "damping": 0.5, "response": 0 } }` — the motion of a mass on a damped spring pulled to
the new value (a second-order system's step response), settling on it by the end of the segment.
`damping` (ζ, 0.05–4, default 0.5): 1 arrives without overshooting, lower overshoots and bounces
more, higher creeps in. `response` (r, −3–3, default 0): 0 eases out of the start, above 1
overshoots at once, below 0 first goes the other way — anticipation (−1 slight, −2 clear). A spring
with `damping` 0.4 and `response` −1.5 gives a move its anticipation and its follow-through in one
ease.

**Fading out.** A clip cut short — a loop given a `duration`, or a clip ended before its last key —
is let go when it fades: from where its fade starts, its channels carry on the way they were moving,
slowing to a stop (half their speed every 0.05 s), while its weight falls ("dead blending"). It is not
played on underneath: a wave ending mid-swing follows through and settles into the next pose instead
of swinging on as it fades. A clip played to its end, and a locomotion cycle (a clip with a `stride`,
whose steps keep to the ground covered), fade on their own motion.

### 2.11b `deformers`

Deformers bend the drawings of whole parts — any part type, every shape in its art, not one path:
a head turned by warping it, a body squashing, an ear or a tail bending. Each frame a deformer is a
map of character space onto itself; the part's shapes (`path`, `rect`, `circle`, `ellipse`, `line`,
`polyline`, `polygon`) are converted to absolute cubic Béziers, segments longer than `subdivide` are
split, their points are mapped and the path data is written back, so the result is plain SVG
(resvg and browsers alike). Nested `transform`s inside the art are followed; text, images, patterns,
markers, symbols, `<use>` references and bounding-box clip paths are not deformed. Stroke widths stay as drawn. **At
rest a deformer is the identity and the drawing is left untouched, byte for byte.**

Common fields: `id`, `type`, `parts` (part ids), `bone` (the deformer's frame follows this bone:
its geometry is written in setup space and moves with the bone), `mix` (0..1, default 1),
`subdivide` (setup units; default from the deformer's size). Several deformers on one part apply
in array order (a bend in the ear's frame, then the head's lattice, then the whole body's squash).

| `type` | Fields | Channels (`deformers.<id>.…`) |
|---|---|---|
| `lattice` | `box: [x, y, w, h]` (setup space), `cols`, `rows` (2–8 control points each way), `interpolation` (`bezier` default: one smooth Bernstein patch, the classic free-form deformation; `linear`: bilinear per cell), `bind?` (`{ "<index>": bone }`: a control point that moves with another bone) | `points.<i>.x`, `points.<i>.y` (offsets, setup units, in the deformer's frame; `i` row-major: `row × cols + col`) |
| `bend` | `from`, `to` (the axis), `angle?` (rest angle, degrees) | `angle`: the art along `from → to` curls into a circular arc of this total angle (+ clockwise on screen); points before `from` stay, points past `to` follow the end rigidly |
| `bulge` | `center`, `radius`, `amount?` | `amount`: > 0 swells, < 0 pinches, falling off smoothly to the radius; kept in (−0.95, 1.2), where it never folds |
| `squash` | `from` (the fixed base, e.g. the feet), `to` (the top), `amount?`, `taper?` | `amount`: ×(1+amount) along the axis, ×1/(1+amount) across (volume kept; < 0 squashes); `taper`: the width grows by this fraction from base to top (< 0 narrows the top) |
| `curve` | `points: [{ at, bone? }]` (≥ 2, setup space): the spine, a smooth Catmull-Rom curve through them; each point moves with its `bone` (default the deformer's) | `points.<i>.x`, `points.<i>.y` (offsets). The art is carried along the spine (length along it stretches with it, the distance across is kept) — a tail drawn as one piece following its bones |

A lattice point outside the box is carried with the nearest point of the box's edge. All channels
are offsets added to the rest value (`angle`, `amount`, `taper` in the document); direct tracks add
them on top of clips like bone offsets, and `mix` is set. Pose controls can write them (a `look`
pose moving the head lattice's inner columns), and drivers can (2.11c).

```json
"deformers": [
  { "id": "earBend", "type": "bend", "parts": ["ear"], "bone": "ear", "from": [-46, -300], "to": [-86, -402] },
  { "id": "turn", "type": "lattice", "parts": ["head", "eyes", "ear"], "bone": "head", "box": [-112, -420, 224, 266], "cols": 4, "rows": 3 },
  { "id": "squash", "type": "squash", "parts": ["body", "head", "eyes", "ear"], "bone": "root", "from": [0, 0], "to": [0, -330] },
  { "id": "tailCurve", "type": "curve", "parts": ["tail"], "bone": "body",
    "points": [{ "at": [42, -30], "bone": "tail1" }, { "at": [104, -22], "bone": "tail2" }, { "at": [160, -34], "bone": "tail3" }, { "at": [209, -78], "bone": "tail3" }] }
]
```

`examples/characters/pom.toon.json` uses every type, and `examples/scenes/pom-deformers.scene.json`
plays them.

### 2.11c `drivers`

Driven keys (smart-bone style correctives): `{ driver, target, map }`. After the pose is solved
(IK and aim included), each driver's value is read, mapped through `map` and **added** to the
target; drivers run in array order, so one may read what an earlier one drove. They run again after
baked physics (what they added before is taken back first), so a spring-driven bone drives too.

- `driver`: a character channel read from the solved pose — `bones.<id>.<prop>` (the bone's offset
  from its rest pose: an elbow's angle is its forearm's `rotation`), `controls.<id>` (a numeric
  value), `parts.<id>.morph.<shape>`, `parts.<id>.opacity`, `deformers.<id>.<channel>`, `ik.<id>.…` —
  or the weight of one pose of a pose control, `controls.<id>.<pose>` (1 while the control shows that
  pose, its weight in a blend, else 0).
- `target`: `bones.<id>.<prop>`, `parts.<id>.morph.<shape>`, `deformers.<id>.<channel>` or
  `ik.<id>.x|y`. A driven bone is moved after IK.
- `map`: keys `[input, output]` or `[input, output, ease]`, like a track with the input in place of
  time: smooth between keys (monotone, no overshoot), held past the first and last key.

```json
"drivers": [
  { "driver": "bones.forearmR.rotation", "target": "parts.upperArmR.morph.flex", "map": [[0, 0], [-120, 1]] },
  { "driver": "controls.look.right", "target": "deformers.earBend.angle", "map": [[0, 0], [1, -16]] },
  { "driver": "deformers.squash.amount", "target": "deformers.earBend.angle", "map": [[-0.2, -30], [0, 0], [0.2, 10]] }
]
```

The editor edits both as JSON sections of the character (Inspector → Section `deformers` /
`drivers`), lists the deformer channels in "add track", and keeps them valid when bones and parts
are renamed or deleted.

### 2.12 Character channels

| Channel | Value |
|---|---|
| `bones.<id>.rotation` | degrees offset |
| `bones.<id>.x`, `bones.<id>.y` | px offset in parent space |
| `bones.<id>.scaleX`, `bones.<id>.scaleY` | multiplier (1 = rest) |
| `bones.<id>.clipMix` | how much of the clips' motion the bone keeps (1 by default; a direct track only — a scene's `set`): at 0 the clips do not move it at all and the direct tracks pose it alone (an arm held under a tray while the walk clip swings the other) |
| `bones.<id>.rotationMix` | multiplier of the bone's rotation offset and aim (rest 1; e.g. `-0.85` in a pose keeps a head nearly straight) |
| `bones.<id>.turn`, `bones.<id>.spread` | 2.5D rigs (`rig3d`) only: degrees about the vertical axis (+ turns the front towards +x) and about the forward axis (+ swings a hanging limb towards −x: to the viewer's left in the front view); `rotation` is about the body's sideways axis (+ swings a hanging limb backwards) |
| `bones.<id>.sway`, `bones.<id>.surge` | 2.5D rigs (`rig3d`) only: px the bone's joint moves sideways (+x in the front view) and forwards (towards the viewer in it), in body space — so a shift of the weight reads from every angle. Planted feet stay |
| `bones.<id>.hang` | 0..1: the bone hangs from its joint under gravity — turned in the picture from where the pose points it towards straight down (character space), the shorter way, by this share of the angle and at most 95° (a limp wrist folds about a right angle). Done on the posed, projected skeleton, so a hand hangs down from every angle a 2.5D rig is drawn from (a wrist keyed with `rotation` bends one way in the picture whatever the view). A bone without a length (a hand at the end of a forearm) hangs as the continuation of its parent. Within 10° of pointing straight up the bend fades out (it could fall either way), so it never flips |
| `bones.<id>.squash` | volume-preserving, relative to the bone: `> 0` stretches along the bone (`×(1+v)`) and thins it (`÷(1+v)`), `< 0` squashes. **Local:** it deforms the bone's own art and moves where children attach, but never scales or shears children |
| `parts.<id>.variant` | variant name (switch) |
| `parts.<id>.opacity` | 0..1 multiplier; pose values multiply and never go below 0 (`-1` or `0` hides, and two controls hiding the same part keep it hidden) |
| `parts.<id>.morph.<shape>` | blend weight |
| `ik.<id>.x`, `ik.<id>.y` | target offset from rest tip |
| `ik.<id>.mix` | 0..1 |
| `ik.<id>.bend` | `1` (the chain's `bend`) or `-1` (the other way): which side a two-bone chain folds to (elbows out when seen from the front) |
| `controls.<id>` | see controls |
| `behaviors.<id>.mix` | 0..1 |
| `physics.<index>.mix` | 0..1 |
| `deformers.<id>.mix` | 0..1 (rest: the document's `mix`, default 1) |
| `deformers.<id>.<channel>` | a deformer's own channels (2.11b): `angle`, `amount`, `taper`, `points.<i>.x` / `.y` — offsets added to the rest value |

### 2.13 Evaluation order (per frame)

1. Setup pose.
2. Clip layers (mixer), in layer order. `override` layers blend towards the clip value by their
   (smoothly faded) weight; `additive` layers add on top. A control value that cannot be blended
   (a pose or view name, a name against weights) switches at half weight, like a variant; numbers,
   colours, points and weight records interpolate.
3. Direct tracks (scene `tracks` and `set` actions). Numeric offset channels (bones, IK targets,
   morphs, opacity) are **added** on top of clips; other channels override.
4. `pose` controls, `viseme` controls. A switch variant set by a direct track (a `set
   parts.<id>.variant`: a blink closing the eyes over an emotion's eyes) is kept: a pose control
   does not take it back.
5. Behaviors.
6. Rotation limits, forward kinematics. 2.5D rigs: the 3D pose, leg IK in the side plane, reaches of
   3D limbs in 3D, the face clearance, the projection (2.6b).
6c. Hanging bones (`bones.<id>.hang`): turned towards straight down in the picture.
7. IK (the legs and the held limbs a 2.5D rig already placed are skipped), `aim` controls.
7c. Drivers (2.11c), on the solved pose.
8. Baked physics (springs, jiggles); the drivers run again on the moved bones.
9. Parts → render tree; parts bent by deformers (2.11b) are deformed, in the deformers' order.

---

## 3. Scene document (`*.scene.json`)

```jsonc
{
  "$schema": "../schemas/scene.schema.json",
  "format": "toon-scene",
  "version": 1,
  "width": 1920, "height": 1080, "fps": 30, "duration": 8,
  "background": "#BDE6F5",
  "characters": { "pip": "./pip.toon.json" },
  "audio": { "hello": "./audio/hello.wav" },
  "lipsync": { "hello": "./audio/hello.cues.json" },
  "world": { "gravity": [0, 1800], "ground": 900 },
  "camera": { "x": 960, "y": 540, "zoom": 1, "rotation": 0 },
  "animation": { "twos": true, "holds": 0.5 },
  "layers": [ /* Layer — background art */ ],
  "actors": [ { "id": "pip", "character": "pip", "x": 700, "y": 900, "scale": 1.6 } ],
  "props": [ { "id": "ball", "art": "<circle r='30' fill='#3A7'/>", "x": 1200, "y": 600,
               "body": { "type": "dynamic", "shape": { "circle": 30 }, "restitution": 0.6 } } ],
  "tracks": { "camera.zoom": [[0, 1], [8, 1.2, "sineInOut"]] },
  "script": [
    { "at": 0.5, "actor": "pip", "action": "play", "clip": "wave", "duration": 2 },
    { "at": 1.0, "actor": "pip", "action": "say", "audio": "hello", "lipsync": "hello" },
    { "at": 3.0, "actor": "pip", "action": "walkTo", "x": 1100, "duration": 2 }
  ]
}
```

- `characters`, `audio`, `lipsync`: id → path/URL, resolved by the loader. Loaders may also
  receive already-parsed documents.
- `camera`: the scene point at the center of the frame (`x`, `y`), `zoom`, `rotation`, plus the
  advanced settings in 3.5 (`handheld`, `dolly`, `focus`, `blur`, `focusRange`, `motionBlur`,
  `bounds`).
- `world`: physics settings for rigid bodies (`gravity` px/s², `ground` y, optional `walls`) and
  walkable `surfaces` (see 3.6).
- `animation`: cartoon timing — characters drawn on twos, moving holds, smears, arcs and line boil (see 3.8; keyed with `timing` actions).
- `clock`: what the scene's time 0 is on the clock of the film it is a part of (seconds, default
  0). The characters' behaviours (2.10: blinks, breathing, sway) run on that clock, so a
  character keeps its rhythm from one shot of a sequence to the next instead of starting it
  again at every cut. The director writes it for every block.

### 3.0 Lighting

Optional `lighting` gives scenes light and shadow, rendered with plain SVG (masks, filters and
blend modes), so it works in browsers and Remotion and stays deterministic.

```jsonc
"lighting": {
  "ambient": { "color": "#2A1C5E", "opacity": 0.5 },          // darkness over everything (multiply)
  "lights": [
    { "id": "sun", "type": "point", "x": 960, "y": 780, "radius": 1100, "glow": 0.9, "color": "#FFC46B" },
    { "id": "key", "type": "directional", "angle": 145, "glow": 0 }
  ],
  "shading": { "light": "key", "color": "#5B3F86", "opacity": 0.26, "rimOpacity": 0.6, "offset": 6, "inset": 3.5 },
  "grade": { "color": "#FFB86B", "opacity": 0.14, "blend": "soft-light" },
  "vignette": { "color": "#000", "opacity": 0.25 }
}
```

| Element | Effect |
|---|---|
| `ambient` | Multiply layer over the frame; **point lights cut through it** (radial falloff) |
| `lights[]` (`point`) | Additive radial glow (`glow` × `intensity`, `screen` blend) at `x`, `y` with `radius`; `parallax` like layers; `flicker: { amount, speed? }` makes it flicker by itself (a TV on, a candle, a fire: up to `amount` of its intensity lost, `speed` changes per second, default 6; deterministic by time) |
| `lights[]` (`directional`) | `angle` = direction the light travels (degrees, 90 = from above). No glow; used as a key light |
| `shading` | **Automatic cel shading on actors**: a shadow crescent on the side away from the key light (`color`, `opacity`) and a rim light on the lit side (colour `rim`, default the key light's colour; `rimOpacity`). `light` names the key light (default the first light; an unknown id is a validation error listing the lights). `offset` is the crescent size; `inset` keeps it inside the outline so line art stays crisp. Follows poses and motion. Point lights fade the shading with distance |
| `grade` | Full-frame color grading (`blend`: `multiply`, `screen`, `overlay`, `soft-light`, …) |
| `vignette` | Darkened frame edges |

Shading follows the actor's opacity (a hidden actor casts no shading). It costs one extra copy
of each lit actor's art (referenced by its masks) and two blended fills limited to the actor's
screen box; without a GPU (headless render farms) it is still the most expensive part of a frame,
so keep `shading` for scenes that need it. Actors shorter than `shading.minHeight` on screen
(default 90 px) get none (too small to see it), and with more lit actors on screen than
`shading.crowd` only the shadow crescent is drawn, without the rim light (about a third cheaper
in crowd shots: set it on sets where the whole cast gathers). Screen blending lifts blacks, so keep big glows away from line art (or use a separate
directional key light with `glow: 0` for shading, as above). Actors opt out with `"shading": false`.

**Animating lighting:** channels `lights.<id>.(x|y|angle|color|intensity|radius|glow)` and
`lighting.ambient.(color|opacity)`, `lighting.shading.(color|opacity|rim|rimOpacity|offset|inset)`,
`lighting.grade.(color|opacity)`, `lighting.vignette.(color|opacity)` — in scene `tracks` or with the
`light` action. **Hex colors interpolate smoothly** (in any track, not only lighting).

### 3.1 Layers, actors and props

All three share placement fields: `x`, `y`, `rotation`, `scale` (number or `[sx, sy]`), `z`
(draw order, default 0), `parallax` (camera influence, 1 = normal, 0 = fixed to screen,
<1 = far away), `opacity`.

| Kind | Extra fields |
|---|---|
| Layer | `id`, `art`, `tile?` and `scroll?` (a looping, sliding background: 3.9) |
| Actor | `id`, `character`, `flip` (face left), `palette` overrides, `seed`, `shading` (receive cel shading, default true), `ground?` (3.6), `twos?` and `holds?` (its own cartoon timing, overriding the scene's; 3.8), `footLock?` (default true: planted feet are held where they were put down — below) |
| Prop | `id`, `art`, `back?` (its other side, drawn as seen from behind: shown while a `fit` with `face` turns the front away), `body?`, `ground?` (3.6), `cord?` |

All three also take `blend`, `filter`, `clip` and `mask`: how the item is composited (3.10).

**Walking backwards.** An actor turned round (`face`) against the way a `walkTo` is taking it steps
backwards: the clip runs the other way for as long as it faces away, its planted feet still under it.
(`toon check` still names it, `walk-backward`: it is usually a `face` too early.)

**Foot locking.** A foot planted on the floor stays where it was put down. A clip's stance and the
actor's travel never agree exactly — a walk a little off its stride, a slow sneak, a body lowering
into a sit or lying down, a clip blending into another as the actor moves — and the planted foot
would slide. Every actor whose legs are IK chains (chains resting on the floor: a quadruped's front
legs too) is stepped through the scene once: while a leg stands (the hip at least ¾ of its rest
height above the foot) with its foot on the floor, the foot is held at the x where it came down,
until it lifts — by the ball of the foot (70% along a foot bone on the leg's tip: a foot rolling
onto its toes keeps the ball still while the heel rises), by the heel while only that is down, or by
the leg's tip where there is no foot bone; the hold eases out over 0.12 s in the air. It goes no
further than the leg reaches, and at most about 20% of the height: a long skate across the floor
still slides (`toon check` reports it). Seen from the front or the back a foot is held sideways.
**A foot whose place changes takes a step**: when the body has come to a halt (under 0.35 of its
height a second) and the clips put a planted foot elsewhere — a walk stopping with one foot behind, a
wide stance let go —, it is held until its new place is 2.5% of the height away, then lifts and comes
down there in 0.2 s, one leg at a time (two of a quadruped's four). So does a foot the leg can hold no
longer when the clip is about to lift it or the body to stop: it is picked up early, not dragged. A walk
`walkTo` plays stride-matched needs little of all this. `"footLock": false` on an actor turns it off (a
character meant to glide).

A prop in a hand (`grab`) is as visible as its holder: its own `opacity` is multiplied by the
holder's, so it fades in and out with them and is not drawn while they are not (someone waiting
out of the picture to come in, their things in their hands).

`cord`: a cord or string drawn every frame from the prop (`point`, its art's coordinates) to `to` —
a scene point `[x, y]`, `{ actor, anchor }`, `{ prop, point? }` or `"up"` (straight up out of the
picture: a prop hanging on a string). `length` is its rest length: shorter than the distance, it
stretches (the coils open up); longer, it sags. `coils` (0: a plain string) and `radius` make a coiled
cord (a phone's); `width` (3), `color`; `cut` (seconds): it snaps — the far part springs back to its end
and is gone; `z` (default just behind the prop or whoever holds it).

`body`: `type` (`dynamic` / `static` / `kinematic`), `shape` (`{ "circle": r }` or
`{ "box": [w, h] }`), `restitution` (0.3), `friction` (0.5), `density` (1),
`velocity` (`[vx, vy]`), `angularVelocity`.

### 3.2 Scene channels (`tracks`)

| Channel | Value |
|---|---|
| `camera.x`, `camera.y`, `camera.zoom`, `camera.rotation` | absolute |
| `camera.handheld`, `camera.dolly`, `camera.focus`, `camera.blur`, `camera.focusRange`, `camera.motionBlur` | see 3.5 |
| `actors.<id>.x` / `.y` / `.rotation` / `.scale` / `.opacity` | absolute |
| `actors.<id>.flip` | boolean (stepped) |
| `actors.<id>.z`, `props.<id>.z`, `layers.<id>.z` | draw order (stepped: a `set` with a duration still cuts) — a baby cradled in front, someone hiding behind the sofa |
| `actors.<id>.<character channel>` | e.g. `actors.pip.controls.emotion` |
| `props.<id>.x` / `.y` / `.rotation` / `.scale` / `.opacity` | absolute (non-dynamic props); a prop at opacity 0 is not drawn at all (its art is left out of the frame) |
| `layers.<id>.x` / `.y` / `.rotation` / `.scale` / `.opacity` | absolute |
| `lights.<id>.<prop>`, `lighting.<section>.<prop>` | see Lighting |

### 3.3 Script actions

Every action has `at` (seconds) and may have an `id` (unique in the scene: named by `checks`, 3.11). Actor actions have `actor`.
Actions are compiled into clip instances and tracks before rendering. Every action is checked
against the characters: an unknown actor, clip, pose value or view, prop, anchor… is an error at
the action's path (`script[12] (pose)`) naming the valid choices, and validation reports every bad
action, one error each, not only the first. Two `walkTo` of one actor whose time spans overlap (a
walk lasts its `duration`, else its distance / `speed`) are a warning naming both: the later one
takes over from wherever the first has got to.

| `action` | Fields | Effect |
|---|---|---|
| `play` | `clip`, `duration?`, `loop?`, `speed` (1), `from` (0), `fadeIn` (0.2), `fadeOut` (0.2), `layer` (0), `blend` (`override` \| `additive`), `weight` (1) | Plays a character clip. `from`: seconds into the clip it starts at — a clip played once from its end (`from` = its duration, with a `duration` to hold it) is on its last pose from the first frame: a door that is open when the scene starts |
| `set` | `channel` (character channel or `x`, `y`, `flip`, …), `value`, `duration` (0), `ease` | Animates one channel to a value, from where it is then: a change under way is taken over (what it still planned is dropped), so a new move never jumps. With `duration` 0 the value steps in at `at` (at `at: 0`, on frame 0), replacing a step already there; a ramp ending at `at` still ends there first. On a `parts.<id>.variant` channel a `set` wins over the pose controls' variant until a `set` of `null` lets go (a blink closing the eyes over an emotion's eyes, then giving them back) |
| `pose` | `control`, `value`, `duration` (0.3), `ease` | Shortcut for `set controls.<control>`: cross-fades the pose weights from where they are, taking over a change under way |
| `walkTo` | `x`, `y?`, `duration` or `speed` (px/s, 220), `clip` (`"walk"`), `ease?` | Moves the actor with a smooth accelerate–cruise–decelerate profile, plays the locomotion clip stride-matched (`stride × actor scale`, no foot sliding) and faces the direction. On a 2.5D rig the match is in the picture: the steps, taken in the body's side plane, are drawn \|sin yaw\| as long in its view (the three-quarter `profile`: 0.59, `side`: 1), so the clip plays that much faster — the mean of \|sin yaw\| over the walk's cruise, read once the whole script is in (a turn round through the in-between views or a run's travel view keyed after the walk starts count; the heaviest view while views blend), never under 0.35 (walked across the picture facing the camera, the legs would otherwise whirl); an unkeyed `view` counts as the control's default (`profile`). The rate this comes to is capped at 1.3 × the clip's natural rate — or at the rate the speed alone asks for, when that is already faster — so the legs never whirl: what the cap leaves out shows as a little slide. With `ease` the move follows that curve instead of the accelerate–cruise–decelerate profile, and a clip with a `stride` follows it too: its own time runs on the same curve, so the steps — or a vehicle's wheels — keep to the ground covered, slow where the move is slow and still when it stops (`easeOut`: braking to a halt; `easeIn`: pulling away; a bezier for a cruise that ends in a brake). It takes over a move under way (on both axes) from where the actor is, like `set` |
| `face` | `direction` (`left` \| `right`) | Flips the actor |
| `fall` | `side` (`back` \| `front`), `from?` (actor id), `distance?`, `height?`, `duration?`, `spin` (false), `clip?` (`"knocked"`), `pose?` (`"down"`), `squash` (true) | Knocks the actor down onto its back (face up) or front: thrown away from `from` — up on an arc, `distance` px farther than a plain fall — or tripping where it stands, the hips landing first, the shoulders slapping down, one bounce, a settle; lying until `getUp`. See below |
| `getUp` | `duration` (1.2), `clip?` (`"rise"`) | Brings a fallen actor back up on its feet: sitting up about the hips into a crouch, then standing. See below |
| `lookAt` | `target` (actor id, prop id, `[x, y]` scene point, or `null`), `control` (first `aim` control) | Aims eyes/head until the next `lookAt`; target changes blend smoothly (0.35 s) and moving targets are tracked |
| `mount` | `on` (actor id, or `null` to get off), `anchor` (`"seat"`), `point` (this actor's point, character space, placed on the anchor; default the origin — e.g. the hip joint), `duration` (blend, 0.3), `behind?` (part ids), `facing?` (`"ridden"` / `"own"`) | Rides another actor (a bicycle, a horse, a chair): this actor's `point` follows the ridden actor's **posed** anchor every frame, with its rotation added and its facing (`facing: "own"` keeps this actor's own: seated on furniture drawn turned, facing the way the seat is turned, not the way its unflipped drawing faces); its own `x`/`y` are kept for when it gets off (blended back over `duration`). Parts in `behind` are drawn just under the ridden actor (the far leg behind a bicycle's frame) |
| `reach` | `chain` (IK chain id), `target` (`{ actor, anchor }`, `[x, y]` scene point, or `null`), `duration` (blend, 0.3) | Holds an IK chain's tip on another actor's anchor, followed every frame (feet on turning pedals, hands on a handlebar), or on a scene point (feet on the floor while sitting); `null` lets go. The chain's mix is raised to the blend weight. A reach taking over a blend under way continues from where the hand is, no jump (from the point and weight the blend had reached). With `animation.arcs` (3.8) the blend travels along an arc away from the chain's root instead of a straight line. On a 2.5D rig a chain of 3D bones (an arm) is reached in 3D (2.6b): the target on the plane through the shoulder parallel to the picture, the arm's channels blended with the pose's by the blend weight; the arm goes round the body, not through it (the body clearance); a target inside the head is moved out of it (the face clearance) |
| `say` | `audio?`, `lipsync?` (cues id), `cues?` (inline), `text?` + `duration?`, `control` (first `viseme` control), `bubble?` (`true` = `say`, or `think` / `shout`) | Plays audio and lip syncs; with `bubble`, also shows the line's `text` in a speech balloon over the speaker for the line's length (+0.5 s) — dialogue without voices |
| `grab` | `prop`, `anchor`, `also?` (other anchors holding it too: their hands close on it and are drawn over it — a two-handed hold; under it when on its far side in a carry), `fit?`, `hang?` | Attaches a prop to an actor anchor. With `fit`, the prop is fitted to the body (2.6). With `hang`, it hangs from the hand by its handle and swings (below) |
| `release` | `prop`, `velocity?`, `keep?` | Releases a grabbed prop. With `keep`, a prop without a body stays where the hand let go of it (put down on a table) instead of going back to its tracks, until it is grabbed again |
| `drink` | `prop` (one this actor is holding), `lip` and `bottom` (points of its art), `duration` (2), `tip` (20) | Drinks from it: the hand takes the prop to the lips — `lip` on the `mouth` anchor —, tips it as it empties until `bottom` is `tip` degrees above the lips (-15 a sip, 50 a bottle finished) and brings it back to where the clip or the `reach` has the hand. The hand stays on the prop all the way and the elbow goes down by its own side, not across the face. The way there and the way back take 0.5 s each, a third of `duration` at most. Needs a `mouth` anchor, and the prop in a hand at the end of an IK chain. The face is the scene's: close the eyes with a `pose` |
| `put` | `prop`, `on` (another prop id, or `null`) | The prop rests on another from now (eyes on a tray, a cup on a tray carried away, things in a drawer): carried with it, keeping where it sat on it at that moment (turning with it); `null` leaves it where its carrier brought it. A hand grabbing it later takes it off |
| `impulse` | `prop`, `vector` | Changes a dynamic prop's velocity by `vector` (px/s) |
| `camera` | `x?`, `y?`, `zoom?`, `rotation?`, `duration` (1), `ease` (`sineInOut`) | Camera move |
| `camera` (rigs, paths, effects) | `follow`, `frame`, `path`, `punch`, `handheld`, `dolly`, `focus`, `blur`, `motionBlur`, … | See 3.5 |
| `transition` | `type` (`fade` \| `iris` \| `wipe` \| `flash`), `duration`, `mode` (`outIn` default, `out`, `in`), `color`, `direction` (wipe), `target` (iris center: actor id — its posed head —, prop id or scene point) | Screen transition inside a scene (e.g. an iris closing on a character at the end) |
| `fx` | `type`, `actor?`, `anchor?` (`head` default — `body` for `burst`, `origin` for `aura`; `origin` = feet, `body` = the chest), `offset?`, `prop?` (at a prop, following it; an unknown id is an error), `x?`/`y?` (scene point; one given alone, the other defaults — scene centre, or the caption's place), `duration?`, `scale` (1), `color?`, `fill?`, `text?`/`style?` (captions and speech balloons), `angle?` (speedLines), `layer?` (speedLines/focusLines: `behind` default, `replace`, `over`; library effects: `behind` or `over`), `to?` (beam / lightning target: actor id, prop id or scene point), `tilt?` (magicCircle, shockwave, splash: how round the ground ring looks, 0..1) | Cartoon effect, or an effect from the effects library (see 3.4) |
| `particles` | `preset?`, `duration?`, `actor?`/`anchor?`/`prop?`/`offset?` or `x`/`y`, `space`, `layer`, and the emission, motion and look fields of 3.4b | A deterministic particle emitter: dust trails, sparks, debris, rain, snow, leaves, confetti, smoke, bubbles (see 3.4b) |
| `shake` | `duration` (0.5), `amount` (px, 10), `frequency` (Hz, 12) | Seeded camera shake |
| `sound` | `audio`, `volume` (1), `from`, `duration`, `loop`, `fadeIn`, `fadeOut`, `duck` | Plays a sound: an effect, an ambience or a music bed. `from` starts it that many seconds into the file (one music track carried across the scenes of an episode: each scene starts it where the last one left off); `duration` stops it (default: the whole file); `loop` repeats the file until `duration`, or the end of the scene / shot; `fadeIn` / `fadeOut` (s) rise from and fall to silence (a fade out needs a stop: `duration`, or a loop, which stops at the scene's end); `duck` (0–1) is the volume factor while anyone speaks (a `say` with `audio`): `0.3` keeps a music bed at 30 % under the lines, going down 0.15 s before each line and back over 0.4 s after it |
| `light` | `channel` (lighting channel), `value`, `duration` (0), `ease` (`sineInOut`) | Animates lighting (sunrise, lamp switching on, flash) |
| `afterimage` | `actor`, `duration` (0.5), `count` (4, at most 12), `spacing` (s; default two drawings), `color` (`#5ec8ff`), `tint` (0.6), `opacity` (0.5) | Afterimages: tinted, fading copies of the actor's past drawings left behind it (a dash, a dodge). See 3.8 |
| `timing` | `twos` (`true` = 2, `false` = 1, or 1–4), `actor?` | Changes the frames per drawing from `at` on: of the scene (every actor without its own), or of one actor. Ones for a burst of sakuga, threes for a hold. See 3.8 |
| `freeze` | `actor`, `duration` | Holds the actor on the drawing it has at `at` for `duration` seconds: pose, placement and face stay as they are (a comic hold), then it goes on from where the scene is by then |
| `stretch` | `actor`, `amount` (≥ −0.9), `angle` (90: vertical), `duration` (0.4), `anchor` (`origin`) | Squash and stretch on demand: the actor's whole drawing stretched by `1 + amount` along `angle` and `1 / (1 + amount)` across it (area kept; negative squashes), about `anchor` (`origin` = the feet, `body` = the chest, or a rig anchor). See 3.8 |
| `smear` | `actor`, `duration` (0.3), `amount` (1) | Smears on demand: during the span the actor smears its fast moves as with `animation.smear` = `amount` (the larger of the two counts), whatever the scene says. See 3.8 |
| `scroll` | `layer`, `speed` (art px/s: a number along x, or `[vx, vy]`), `duration` (0.3) | Changes a layer's scroll speed from where it is to `speed` over `duration` (smoothstep; 0 = at once): a background sliding under a held character starts, speeds up, stops. See 3.9 |

**Knock-downs (`fall`, `getUp`).** A fall moves the whole actor — its `x`, `y`, `rotation` (and,
landing, `scale`) placement channels, taking over what they had planned (a walk under way: its clip
fades out in 0.12 s and the body carries the walk's speed on, dying away) — never a bone: a 2.5D rig
re-projects its 3D bones every frame and would cancel a turned root. The body turns about its feet
to lying (`lyingPose`, API): the spine from the hip joint to the head anchor flat (2.6), the point of
the back (or the belly) at the hip joint resting exactly on the floor — the floor being where the feet
were (on a ground surface, 3.6, the height above it) — in both facings and at any scale.

| Field | Default | Meaning |
|---|---|---|
| `side` | `back` | `back`: lands face up, travelling backwards; `front`: face down, forwards |
| `from` | none | An actor it is thrown away from (the hitter): sets which way it travels |
| `distance` | 0.5 × the standing height with `from` (the hips land about 0.9 × the height away), else 0 | How much farther than a plain fall the hips land (scene px). With neither `distance` nor `height` the actor trips where it stands; lying, the head is another ~0.6 × the height beyond the hips — leave room |
| `height` | 0.15 × the standing height when thrown, else 0 | How high the body rises over its standing height before dropping (scene px) |
| `duration` | 0.85 thrown, 0.45 tripping | Seconds from `at` until the hips touch the ground |
| `spin` | false | A full turn in the air (a gag), taken off the instant the hips land |
| `clip` | `"knocked"` (on the back, when the rig has it) | The limbs in the air: played once, at the speed that ends it as the hips touch down, its last pose held. `null`: none |
| `pose` | `"down"` (on the back, when the rig has it) | The body lying, from the moment the hips touch down until `getUp`: played once and held (a loop keeps looping). It should start where `clip` ends (they crossfade over 0.1 s). `null`: none |
| `squash` | true | Squash flat on landing, stretch on the bounce |

Timing (thrown, `duration` D): for the first two frames the body barely turns (the impact: the head
whips back first, in the clip), then it snaps back about its feet, sliding — fastest right after the hit — and after a fifth of D
leaves the floor: the back's resting point flies a ballistic arc (up `height`, a hang at the top,
faster and faster down) and touches the floor at D with the body turned to 75° of the lying angle
(the hips first); the shoulders and the head slap down over the next 0.07 s (t², gravity), the hips
skid 0.15 s to a stop, the body bounces once (6% of the standing height, 0.26 s; 3.5% and 0.2 s
tripping) rocking 6° (4°) up at the shoulders, a second tiny bounce, and settles 0.6 s after landing.
Tripping, the point drops straight, faster and faster, while the body tips over slowly then quicker
and quicker, the hips sitting down half their height behind the feet. Without a flight clip the
whole back lands at once. The `neck` (2.4) bends as the back slaps down so the head lines up with the
spine; a head reaching farther out of the back than the torso is lifted by the neck (chin towards the
chest; on a 2.5D rig its `rotation` and `spread` split by the view's yaw so the head turns the same
in the picture from any side) and what is left by raising the head end of the body (2.6b). The parts
drawn only on the `ground` bone (the shadow) fade out as the feet leave the floor. Lying, `face` and
`walkTo` are errors (they would mirror or drag the body), as are a second `fall` and a fall while
riding (`mount` off first).

`getUp` brings the body back up over `duration` in two halves. First it sits up: the body turns
upright about the hip joint — the back leaving the floor, the hips then rising as the weight rolls
forward onto the feet — while the bone the legs hang from (`hipBone`, API: the shared parent of the
leg IK chains, `hips` on the kit's rigs) is lowered (its `y` channel) just enough that the feet
slide in under the body without going into the floor, so it ends upright in a deep crouch (at most
half the hip height) over its feet. Then it stands: the hips rise over the planted feet, a little
past and back. A rig without such a bone turns back up about its feet instead (up through upright
to a few degrees past it and back, its origin lifted so the lying back never goes into the floor).
The neck straightens over the first half and the shadow comes back over the last 30%. Its `clip`
(default the rig's `rise`) is played over the whole move, crossfading out of the lying clip and, at
its end, back into whatever plays under it; `null` lets the lying pose go over the first 55% instead.
Up again, the actor is free to `face`, walk or fall again.

**Hung props.** `hang: { point?, length?, damping?, limit?, gravity? }`:

| Field | Default | Meaning |
|---|---|---|
| `point` | `[0, 0]` | The prop's handle in its art's coordinates. It sits on the anchor |
| `length` | half the art's extent below the handle | Handle → centre of mass, in the prop's art px, scaled with the prop's `scale` y. A longer prop swings more slowly. The default is measured from the art's paths, rects, circles, ellipses, lines and polygons; transforms are ignored |
| `damping` | `0.25` | 0..1, mapped to a damping ratio ζ of 0.04–1 (the springs' mapping). 0.25 is a loose swing that settles in about 2 s. 1 is critically damped: the prop lags and comes back without overshooting |
| `limit` | `70` | Largest swing in degrees either side of the vertical. It is a soft stop: the swing stops there and does not bounce |
| `gravity` | `world.gravity[1]`, else `1800` | px/s², pulling down |

The prop is a rigid pendulum about the anchor, driven by the anchor's motion. With θ the angle from
the vertical in scene space (positive when the prop has swung towards +x), L the length in scene px,
the anchor's acceleration `a` (y down, by finite differences of its scene position at the physics
rate) and ω₀ = √(g/L), the bake integrates `θ'' = −(g − a_y)/L · sin θ − a_x/L · cos θ − 2ζω₀ · θ'`
at 120 Hz (semi-implicit Euler) over the grab's span. The swing starts at rest, hanging straight, at
the grab: walking off, the prop first swings back behind the hand; on the stop it swings forward and
then settles. The bake reads the smooth motion, so cartoon timing (twos, moving holds) never changes
it; on twos the swing steps with the holder's drawings, like everything the holder carries. When the
holder flips (`face`, a `walkTo` turning round), the swing restarts at rest: a turn-around is a cut,
not a physical motion. The prop is drawn rotated by −θ about its handle and mirrored with its holder
(its own `flip` XORed with the holder's facing; θ is in scene space, so the mirror never reverses the
swing); its `rotation` track is ignored while it hangs. As with any held prop, the hand closes
(`grip`) and is drawn over it. On `release`, a prop with a `body` leaves with the velocity and spin
its hung placement had (the rigid simulation reads `propPlacement`); a prop without a body goes back
to its tracks.

### 3.4 Cartoon effects (`fx`)

Procedural "emanata" drawn in front of an actor (following, flipping and scaling with it) or at a
scene point. Glyph-like effects (`question`, `exclaim`, `zzz`, `notes`, `speech`) never mirror: on a flipped
actor they move to the other side but stay readable. Each pops in, animates and fades out on its own; all are deterministic.

| `type` | Look | Typical use | Default duration |
|---|---|---|---|
| `surprise` | Strokes shooting out above the head ("\ \| /") | Surprise, realization | 0.7 s |
| `exclaim` | Wobbling "!" | Alarm, sudden idea | 0.9 s |
| `question` | Bobbing "?" | Confusion, hearing something | 1.2 s |
| `sweat` | Drop sliding down the back of the head | Nervousness, awkwardness | 1.4 s |
| `sparkle` | Twinkling four-point stars | Admiration, magic, cleanliness | 1.2 s |
| `dust` | Puffs expanding from the feet (use `anchor: "origin"`) | Landing, braking, running off | 0.6 s |
| `hearts` | Hearts floating up | Love, delight | 1.6 s |
| `zzz` | Rising "Z"s, at the same pace whatever the duration | Sleep, boredom | 2.4 s |
| `anger` | Pulsing cross vein | Annoyance | 1.0 s |
| `impact` | Burst of rays | Hits, bumps | 0.35 s |
| `gloom` | Wavy lines hanging over the head | Exhaustion, sadness | 1.8 s |
| `notes` | Music notes drifting up | Singing, humming | 2.0 s |
| `stars` | Stars circling above the head | Dizziness, being starstruck | 1.6 s |
| `lightbulb` | Glowing bulb popping up | An idea | 1.2 s |
| `birds` | Little birds flying across (left → right), wings flapping | A sunny day, birdsong | 3.2 s |
| `speech` | A comic balloon with `text` (wrapped into balanced lines, `\n` forces a break; the balloon is sized from the letters, a shout's spikes clear the text) above the head, its tail pointing down at the speaker and its body leaning the way the actor faces; `style`: `say` (default: a rounded balloon, a curved tail), `think` (a cloud trailing puffs), `shout` (a spiky burst, a zigzag tail, bigger bolder text). Pops in, fades out over its last 0.25 s. At a scene point (`x`/`y`) it is a voice from off screen. A `say` with `bubble` draws one for its line | Pantomime dialogue, a thought, a yell | 2 s |

**Anchors.** On an actor, an effect sits at its `anchor`: by default the `head` anchor (or the feet
without one), except `burst` (the `body`) and `aura` (the feet, `origin`). Besides the rig's own
anchors, two are always there: `origin`, between the feet, and `body`, the chest — 60 % of the way
from the feet up to the posed `head` anchor (a rig's own `body` anchor wins). An unknown anchor is an
error.

**Anime effects.** `focusLines`, `speedLines`, `impactFrame` and `caption` are drawn in **screen
space** (fixed to the frame, never moved by the camera; `x`/`y` are screen coordinates, each
defaulting to the centre, captions to their look's place). `aura` is drawn just **behind** its actor.

**Layering speed and focus lines (`layer`).** As in anime, the lines sit behind the characters, who
stay clean on top:

| `layer` | Where | Use |
|---|---|---|
| `behind` (default) | Over the set, just under the actors on screen (and under their auras); foreground layers above the actors stay on top. With `actor`, just under that actor (actors in front of it are drawn over the lines, actors behind it under them) | A dash, a whip pan, a shock, over the background |
| `replace` | A plain backdrop over the whole frame in place of the set, the lines on it, the actors on top: `speedLines` on `color` (ink, `#1D2833`) with `fill` streaks (white); `focusLines` on `fill` (white) with `color` wedges. Placed like `behind`; fades in and out with the effect | The classic anime action backdrop |
| `over` | On top of everything (the behaviour before `layer` existed) | A frame-filling rush of motion over the characters |

`layer` is only for `speedLines`, `focusLines` and the effects library below (an error on other
effects; `replace` is only for the lines). With no actor on screen, `behind` and `replace` draw on top.

**Burst.** A `burst` belongs at the contact point. On an actor it defaults to the `body` anchor (the
chest, leaving the face clear); put it on the fist that lands with `actor` (the attacker) and
`anchor: "fist"` (kit characters; or `hand`), at a scene point with `x`/`y`, or on a prop with
`prop`. At full size it is about a head across (`scale` to change it).

**Aura.** `aura` is animated flame behind its actor, rising from the feet: tongues of flame in three
nested layers (`fill`, a hotter middle and a pale core — red, orange and pale yellow by default; a
custom `fill` lightens towards white) over a soft blurred halo, with a glow inside and little wisps
breaking off the top. The flicker is continuous in time (smooth sines with seeded phases), so
consecutive frames move smoothly, never jumping; it flares up as it starts and dies down as it ends.
It is sized for a figure about 520 units tall (setup space): use `scale` for smaller or bigger
characters.

| `type` | Look | Typical use | Default duration |
|---|---|---|---|
| `focusLines` | Wedges converging on the centre of the frame, a new pattern every two frames (`color`, e.g. `#ffffff` or ink), behind the actors by default (`layer`) | A shock, a reveal, a shout | 1.2 s |
| `speedLines` | Streaks across the frame (`angle`: direction, `fill`: colour), behind the actors by default (`layer`) | A dash, a fast move | 0.8 s |
| `impactFrame` | `style`: `flash` (default) — the whole frame white, then black (`fill`, `color`); `silhouette`, `invert`, `posterize` — the drawing itself restyled (below) | The instant a hit lands | 0.14 s |
| `burst` | Jagged yellow star with a red heart and a white core, growing and flickering, about a head across; at the `body` (chest) by default | A punch landing (on the target's chest or the attacker's `fist`) | 0.35 s |
| `aura` | Animated tongues of flame behind the actor, rising from the feet (default anchor `origin`), smoothly flickering, with a soft glow (`fill`: outer colour) | Powering up, a fighting spirit | 3 s |
| `ghost` | A little ghost with a halo floating up from the actor (use `anchor: "origin"`) | A comic death, a knock-out | 4 s |
| `caption` | Screen text with `text` and `style`: `title` (big, yellow, ink outline), `impact` (red, white outline, shaking), `ko` (huge, yellow, red outline), `place` (italic name sliding in at the bottom left) | Title cards, "CRITICAL FAIL!", "K.O.", place names | 2 s |

**Impact frames (`impactFrame` `style`).** Anime sells a hit with one to three frames where the
drawing itself turns into a graphic: the characters as solid shapes, the colours inverted. The frame
is restyled with SVG filters that resvg (`toon video`) and browsers draw the same:

| `style` | Look |
|---|---|
| `flash` (default) | The whole frame `fill` (white) for the first half, then `color` (ink) |
| `silhouette` | Every actor, prop and afterimage — and everything drawn after the first of them (foreground layers, effects in front) — becomes a solid shape of `color` (ink, `#1D2833`) on a plain `fill` backdrop (white) that covers the set; halfway through, the two tones swap (white shapes on ink). The shapes' alpha is made hard: faint shadows drop out, half-transparent parts fill in, edges stay smooth. Captions, cel shading and the lighting overlay are left out |
| `invert` | Every node's colours inverted (`1 − c` per channel), and the background too |
| `posterize` | The whole drawing in two tones by brightness (Rec. 601 luma under ½ → `color`, else `fill`), the background too; the tones swap halfway. Shading and the lighting overlay are left out |

`style` is also how captions pick their look (`title`, `impact`, `ko`, `place`) and speech balloons
theirs (`say`, `think`, `shout`): a caption or balloon style on an `impactFrame`, an impact style on a
`caption`, a non-balloon style on a `speech`, or a style on any other effect is an error. Keep
impact frames short (`duration` 2–3 frames: 0.08–0.125 s at 24 fps); on a 4-frame impact two
frames show each tone.

```json
{ "at": 7.8, "actor": "azul", "action": "fx", "type": "surprise" }
{ "at": 8.3, "actor": "azul", "action": "fx", "type": "dust", "anchor": "origin" }
{ "at": 9.0, "action": "fx", "type": "speedLines", "angle": 0, "layer": "replace" }
{ "at": 9.6, "actor": "azul", "action": "fx", "type": "burst", "anchor": "fist" }
```

**Effects library.** Bigger 2D anime FX in the flat cartoon style: an ink outline where the effect
has one, two to four flat tones, no gradients except soft glows. Each is a pure function of time
(seeded, smooth between frames), placed like any `fx` (on an actor's anchor, on a prop, or at a
scene point `x`/`y`), scaled with `scale`, tinted with `fill` (the main tone: the others are mixed
from it) and `color` (the ink). They are sized for a figure about 520 units tall, like `aura`. They
take `layer`: `behind` (just under the actor they are on; at a prop or a point, under every actor)
or `over` (over it). `duration` stretches the whole effect (a long fire keeps burning).

| `type` | Look | Typical use | Default anchor | Default layer | Default duration |
|---|---|---|---|---|---|
| `fire` | A flame of four nested tones (dark rim, `fill`, a hot middle, a pale core) with tongues licking up, small flames breaking off the top, embers rising and a soft glow; it flares up as it starts and dies down at the end | A campfire, a burning car, a torch | `origin` | `over` | 3 s |
| `smoke` | Inked puffs rising from the point, a new one every 0.2 s, growing, drifting with a slight lean and thinning out near the top | Smoke from a fire, a chimney, a burnt-out machine | `origin` | `over` | 3 s |
| `splash` | A crown of water thrown up and falling back: a pale sheet with fingers, a foam core and a dark hole, a swell at the front, drops on ballistic arcs and rings spreading on the surface (`fill`: the water) | Something falling into water, a stomp in a puddle | `origin` | `over` | 0.9 s |
| `explosion` | A white flash, a spiky fireball of three tones, a dark smoke cloud rolling up, a dust ring on the ground, a shock ring, sparks and debris thrown out | A bomb, a crash, a gag blow-up | `origin` | `over` | 1.4 s |
| `beam` | A charge orb gathering streaks, then a wavering band of four tones shot towards `to` (default: straight ahead, flipping with the actor) with streaks along it and a flickering star at the end | A ki blast, a laser, a magic ray | `body` | `over` | 1.8 s |
| `magicCircle` | A circle on the ground seen in perspective (`tilt`: how round it looks, 1 = a full circle, default 0.32): rings, rune marks, a seven-point star and ticks, drawing on, turning, with light rays and motes rising | A spell, a summoning, a transformation | `origin` | `behind` | 3 s |
| `shockwave` | A white ring with an ink edge spreading fast, a coloured echo ring, a faint disc and ink streaks | A landing, a power-up release, the moment a hit lands | `body` | `over` | 0.6 s |
| `lightning` | A jagged bolt from `to` (default: straight up out of the frame) down to the point, with forks, flickering on and off, a glow where it strikes and an impact star | A thunderstrike, an electric attack | `origin` | `over` | 0.5 s |

`to` (for `beam` and `lightning`) is an actor id (its chest), a prop id or a scene point `[x, y]`; an
id that is neither an actor nor a prop is an error. It is read every frame, so a beam follows a target
that moves.

```json
{ "at": 1.0, "action": "fx", "type": "fire", "x": 820, "y": 940, "duration": 6 }
{ "at": 2.0, "actor": "kai", "action": "fx", "type": "beam", "to": "maya" }
{ "at": 3.0, "actor": "maya", "action": "fx", "type": "magicCircle", "scale": 0.8 }
{ "at": 4.2, "action": "fx", "type": "lightning", "x": 1400, "y": 950 }
```

### 3.4b Particles (`particles`)

A particle emitter: many small shapes born, moved and faded by simple physics. Like everything in a
scene it is deterministic and a pure function of time: each particle comes from a seeded hash of its
number and moves in closed form (no stepping), so any frame is computed on its own, out of order,
with the same result, and re-rendering never changes it.

```json
{ "at": 0, "action": "particles", "preset": "rain" }
{ "at": 1.0, "actor": "kai", "action": "particles", "preset": "dustTrail", "duration": 3 }
{ "at": 2.5, "action": "particles", "preset": "sparks", "x": 960, "y": 700 }
{ "at": 3.0, "action": "particles", "preset": "confetti", "x": 960, "y": 1000, "palette": ["#ff4f6d", "#ffd23f"] }
```

**Presets.** `preset` starts from a ready look; every other field overrides it. Values are in px of a
1920 × 1080 scene; `scale` multiplies every length (sizes, speeds, gravity, wind, the emitter, sway,
outline).

| `preset` | Look | Notes |
|---|---|---|
| `dustTrail` | Cream puffs with a soft outline kicked up at the feet, drifting up and back as they grow and fade | Put it on an actor (`origin`); emits only while the actor moves faster than 60 px/s; `behind` the actor; left in the world |
| `sparks` | A burst of 28 hot streaks, white to yellow to orange, falling and slowing | At a point, an anchor or a prop |
| `debris` | A burst of 14 inked grey-brown chunks thrown up, spinning, bouncing on the ground where they started and sliding to rest | |
| `rain` | Dense pale streaks falling slightly slanted across the whole frame, with small splashes on the lower part of the frame | Screen space, already falling at `at` |
| `snow` | Six-armed flakes drifting down and swaying | Screen space, already falling |
| `leaves` | Inked autumn leaves falling, swaying and turning, blown sideways | Screen space, already falling |
| `confetti` | A burst of 140 bright paper pieces shot up, fluttering down, spinning, and settling on the ground where they started | |
| `smoke` | Inked grey puffs rising, growing, drifting with the wind and fading | A slow column; for a big smoke cloud use `fx` `smoke` |
| `bubbles` | Pale bubbles with a highlight rising and wobbling | |

**Fields.**

| Field | Default | Meaning |
|---|---|---|
| `duration` | to the end of the scene with a `rate`, else 0 | Seconds it emits; the last particles then live out their lifetime |
| `actor` / `anchor` / `prop` / `offset` | none / `origin` | Attach the emitter: an actor anchor (`origin` between the feet, `body` the chest, or a rig anchor) or a prop, plus an `offset` (px, mirrored on an actor facing left). Unknown ids or anchors, and both an actor and a prop, are errors |
| `x`, `y` | scene centre | The emitter when not attached (screen coordinates in `screen` space). Weather presets with neither fill the frame's width |
| `space` | `world` | `world`: a particle stays in the scene where it was born and moves with the camera like the set (a dust trail is left behind); `local`: particles move with the emitter (needs `actor` or `prop`); `screen`: fixed to the frame, never moved by the camera (weather; cannot be attached) |
| `layer` | `over` | `behind`: on an actor or a prop, just under it; unattached, under every actor (over the set). `over`: just over the actor or prop it is on; unattached, over everything |
| `z` | none | An explicit draw order (as an actor's `z`), instead of `layer` |
| `shape` | `circle` | `circle`, `streak` (a line along the motion, longer when faster), `drop`, `flake`, `leaf`, `confetti` (a twisting paper piece), `spark` (a short hot streak), `debris` (an inked chunk), `puff` (a cloud puff: overlapping puffs share one outline), `bubble` |
| `emitter`, `width`, `height` | `point` | Where particles are born: a point, a horizontal `line` `width` long, or an `area` `width` × `height`, centred on the emitter |
| `rate`, `burst` | 0, 0 (20 per second if both are 0) | Particles per second, and particles born at once at `at` |
| `max` | 2000 (at most 10000) | Particles alive at once: the rate is lowered to keep under it. An emitter emits at most 100000 in all |
| `prewarm` | false | Start as if it had already been emitting for a whole lifetime (rain already falling) |
| `lifetime`, `speed` | `[1, 1.5]` s, `[80, 160]` px/s | A number or `[min, max]`, picked per particle |
| `direction`, `spread` | -90 (up), 40 | Launch direction in degrees (0 right, 90 down; mirrored on an actor facing left) and the cone around it (360: every way) |
| `gravity`, `wind`, `drag` | 0, 0, 0 | Acceleration (px/s²; a number pulls down, negative rises), air velocity (px/s; a number blows sideways) and linear drag (1/s: a particle slows towards the wind's speed and falls at its terminal speed) |
| `inherit` | 0 | Share of the emitter's velocity given to newborn particles (negative: kicked back, as dust) |
| `whenMoving` | false | Emit only while the emitter moves: `true` = faster than 60 px/s, or a speed |
| `size`, `vary` | 6, 0.3 | Size px (a radius for round shapes); an array is stops over the particle's life. `vary`: ± random share per particle |
| `opacity` | `[1, 1, 0]` | A number or stops over life |
| `color`, `palette` | `#ffffff` | A colour or stops over life (blended); `palette`: one colour picked at random per particle instead |
| `ink`, `inkWidth` | none, 2.5 | Outline colour (`"none"`: no outline) and width |
| `rotation`, `spin` | `[0, 360]`, 0 | Initial angle and spin (degrees, degrees/s), each a number or `[min, max]` |
| `sway`, `swayRate` | 0, 0.5 | Side-to-side flutter (px, Hz): snow, leaves, confetti |
| `ground` | none | A ground line: a y (scene y in `world` space, screen y in `screen` space), `[min, max]` (each particle lands at its own depth: rain hitting a street seen in perspective) or `true` (the emitter's height when the particle was born, or `world.ground`) |
| `onGround`, `bounce`, `friction` | `bounce`, 0.4, 0.6 | At the ground a particle bounces (losing speed: `bounce` is the restitution, `friction` the share of sideways speed kept), `stop`s where it lands, or `die`s |
| `splash` | false | A small splash where a particle dies on the ground |
| `scale`, `seed` | 1, from the action's place in the script | Scales every length; the random seed |

Particles are drawn in the flat cartoon style, grouped by colour and opacity so a frame stays light
(a full-frame rain is about 15 KB of particle SVG and well under 2 ms to evaluate). Particles well
outside the frame are left out.

### 3.5 Camera

The camera follows a **director model**: each `camera` action starts a segment that begins from
wherever the camera actually is at that moment — a move or `path` eases from the current pose to
its target, a `follow` / `frame` blends in over `blend` and keeps tracking, and `follow: null` /
`frame: null` holds the current pose. So switching between moves and rigs never jumps. Scene
`tracks` on `camera.x/y/zoom/rotation` are the base before the first action. On top of the
segments come `punch`, handheld drift, `shake` and `bounds`. All of it is deterministic. The zoom never
goes below 0.001 (a `camera.zoom` track key of 0 is held there). A tweened `scale` may go from a
number to `[sx, sy]` and back (the number is `[n, n]`).

| Feature | How | Notes |
|---|---|---|
| Move / zoom / rotate | `camera` action with `x`, `y`, `zoom`, `rotation`, `duration`, `ease` | `duration: 0` is a cut |
| Curved move | `path: [[x, y], …]`, `duration`, `ease` | Smooth curve from the current position through the points, constant speed along the curve |
| Follow an actor | `follow: id`, `offset`, `lag` (0.3 s), `axes` (`x` \| `xy`), `deadZone` (`[w, h]` half size), `lookAhead` (s), `blend` (0.6 s), `zoom?`, `duration?` | Smoothing is baked (deterministic), a critically damped spring of time `lag`: the camera eases into a move and out of it, never jolting. The actor can move inside the dead zone without moving the camera; look-ahead frames the space it moves into. Lasts until the next camera action (or `duration`, then holds); `follow: null` holds |
| Frame targets | `frame: [ids]`, `padding` (80), `minZoom`, `maxZoom`, `lag` (0.4 s), `blend`, `duration?`, `band?` (`[top, bottom]` scene y), `on?` (`body` \| `face`: the posed `face`/`head` anchors, for close-ups), `lock?` (`true` or seconds) | Position and zoom keep all targets in shot (smoothed by a critically damped spring of time `lag`, so a target turning around or a head bobbing on a run never makes the camera pop or shake), until the next camera action; `frame: null` holds. With `band` the vertical extent is fixed: targets are framed sideways only, so a jump or a flight never moves the camera up and down. With `lock` the shot is locked off: the framing is measured once — at the action (`true`, `0`) or that many seconds after it — and held still, whatever the targets do afterwards |
| Punch-in | `punch: 0.15` (> −1), `duration` (0.4) | Quick zoom pulse with a springy settle (impacts, reactions). On a cut (`duration: 0`) or a rig (`follow`/`frame`) the punch settles over the default 0.4 s |
| Handheld | `handheld: px` (scene camera or action) | Continuous organic drift (position + slight roll). A roll turns every depth by the same angle; screen-fixed items (parallax 0) stay upright |
| Vertigo / dolly zoom | `dolly: value` | Scales depths relative to the subject plane (parallax 1): `> 0` pushes the background away while the subject keeps its size; screen-fixed items (parallax 0) are left alone; combine with a zoom-in for the classic effect |
| Depth of field | `blur` (max px), `focus` (parallax depth or an actor/prop/layer id), `focusRange` (0.5) | Items blur by their depth distance from the focus; animate `focus` for a rack focus |
| Motion blur | `motionBlur: 0..1` (shutter) | Blur proportional to each item's on-screen motion between frames (fast pans, hops). For a hand-drawn look use `animation.smear` instead (3.8) |
| Bounds | scene `camera.bounds: [minX, minY, maxX, maxY]` | The view never shows outside this area |
| Shake | `shake` action | Seeded noise that fades out |

```jsonc
{ "at": 0,   "action": "camera", "follow": "pip", "offset": [120, 0], "deadZone": [60, 0], "lookAhead": 0.3 },
{ "at": 5,   "action": "camera", "frame": ["pip", "bia"], "padding": 120, "blend": 1.2 },
{ "at": 7.2, "action": "camera", "punch": 0.15 },
{ "at": 9,   "action": "camera", "path": [[900, 500], [1300, 560]], "duration": 2.5 },
{ "at": 12,  "action": "camera", "focus": "bia", "blur": 5, "duration": 0.8 },
{ "at": 15,  "action": "camera", "zoom": 1.6, "dolly": 0.8, "duration": 1.5 }
```

### 3.6 Ground surfaces

`world.surfaces` declares walkable ground lines as SVG paths of the top edge, in scene space,
drawn left to right:

```json
"world": { "surfaces": [{ "id": "branch", "path": "M-300 900 C200 820 900 826 1500 822" }] }
```

- An actor (or prop) with `"ground": { "surface": "branch", "offset": 9 }` always stands on it:
  its `y` follows the surface at its current `x` (walking up and down slopes); `offset` sinks the
  feet slightly into the surface.
- `"feet": ["footL", "footR"]` lists IK chains whose targets adapt to the slope, so each foot
  touches the ground.
- Rigid bodies collide with every surface (static polylines).

### 3.7 Lip sync cues

Mouth cues use the [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync) JSON
shape and the Preston Blair viseme set:

```json
{ "mouthCues": [ { "start": 0.0, "end": 0.12, "value": "X" }, { "start": 0.12, "end": 0.3, "value": "D" } ] }
```

| Viseme | Mouth | Sounds |
|---|---|---|
| `A` | Closed | M, B, P |
| `B` | Slightly open, teeth | K, S, T, EE, most consonants |
| `C` | Open | EH, AE |
| `D` | Wide open | AA |
| `E` | Rounded | AO, ER |
| `F` | Puckered | UW, OO, W |
| `G` | Teeth on lip | F, V |
| `H` | Tongue up | L |
| `X` | Rest / silence | — |

Cues can come from Rhubarb (recorded audio), TTS character timestamps, text with a duration,
or audio amplitude — see `@anime-studio/lipsync`.

**Japanese mouths.** Anime mouths flap on the five vowels and n. The viseme set stays A–H and X;
a character drawn with Japanese mouths (the kit's `visemes: "japanese"`, the anime style's default)
draws each letter as a vowel, so cues from any source play on it unchanged, and
`cuesFromJapanese(text, { start, duration })` (`@anime-studio/lipsync`) writes cues for romaji or
kana directly:

| Viseme | Japanese mouth | Preston Blair sounds it stands in for |
|---|---|---|
| `A` | closed (m, b, p) | M, B, P |
| `B` | i | K, S, T, EE |
| `C` | e | EH, AE |
| `D` | a | AA |
| `E` | o | AO, ER |
| `F` | u | UW, OO, W |
| `G` | u (Japanese has no f/v: fu) | F, V |
| `H` | n | L |
| `X` | rest | — |

---

### 3.8 Cartoon timing

Hand-drawn cartoons hold each drawing for two frames ("on twos"), a character that holds a pose
is never completely still, a fast move is drawn as a smear rather than blurred, a hand moving from
one place to another travels along an arc, and the lines of a drawing are never quite still (line
boil). The optional scene `animation` gives you all five:

```jsonc
"animation": { "twos": true, "holds": 0.5, "smear": 0.8, "arcs": 1, "boil": 0.6 }
```

| Field | Value | Effect |
|---|---|---|
| `twos` | `true` (= 2), or a number 1–4 (default 1 = on ones) | Frames per drawing of the characters. On twos at 24 fps, frames 2k and 2k+1 show the same drawing and the next drawing appears at 2k+2; `3` steps every three frames |
| `holds` | 0–1 (default 0) | Moving holds: every actor drifts slightly (up to ±1.2 px across, ±0.8 px up and down and ±0.35° at 1), a mix of a slow and a quicker drift seeded by the actor id. It is the same in every render and is never written into the tracks |
| `smear` | 0–1 (default 0: off) | Smears: a fast-moving actor or flying prop is drawn stretched along its path (up to 1.9× at 1) and thinned across it; a fast-swinging limb, and a prop held in that hand, are drawn as faded multiples at in-between poses. See **Smears** below |
| `arcs` | 0–1 (default 0: off) | Arcs: a hand or foot blending into, out of or between `reach` targets travels along an arc instead of a straight line, bulging away from the chain's root (the shoulder, the hip) by up to 0.3 × the distance at 1. See **Arcs** below |
| `boil` | 0–1 (default 0: off) | Line boil: the outlines of every actor and prop wobble slightly, redrawn every two frames (on threes and fours: with each drawing). Up to ~2.4 px on screen at 1. Layers stay still. See **Line boil** below |

An actor's own `twos` overrides the scene's value: `false` (or 1) keeps that actor smooth (a
clock, a car), and a number puts just that actor on twos or threes. Its own `holds` overrides the
drift (`0`: a wall clock, a parked car, furniture — things that are not alive).

**What is a drawing.** For an actor on twos, everything that makes up its drawing is taken at the
drawing's time: the pose (clips, controls, behaviours, IK), what it looks at and reaches for, its
spring physics, and its placement (tracks, ground surface, mount). Anything attached to the actor
moves with the drawing too: a prop held in its hand, a rider on it, effects at its anchors,
transition irises aimed at its head, and the director's checks. The springs are still simulated at
their own fixed rate over the smooth motion, so each drawing is exactly the smooth animation's frame
at that time. Moving holds also follow the drawings: on twos the drift steps with them.

**What stays smooth.** The camera (moves, follows and framing follow the actors' smooth motion:
a smooth pan over characters on twos is the classic look), layers, free props (tracks, rigid
bodies, cords), lighting, effects at scene points and on screen, transitions and audio. The rigid
body simulation reads the hands' smooth motion (a throw leaves the hand at the hand's real speed),
then the thrown prop flies smoothly. A grab or release still happens at its own script time. A
rider on twos follows its mount's drawings, so to keep a rider steady on a smooth vehicle, give
both the same `twos`.

**Smears.** A hand-drawn cartoon shows a fast move with a smear: the drawing stretched over the
whole move, or a fast limb drawn several times along it (multiples). With `smear` on, a drawing is
compared with the actor's previous drawing (`twos` frames earlier: on twos both frames of a drawing
show the same smear, the smear of the two-frame move). Both are seen through the current camera, so
a camera move never smears anything. Every threshold is measured against the moving thing's own
size, never in screen pixels, so a close-up of a move smears exactly as the wide shot does: the
strobing rule — a drawing that jumps more than about half its size along the move from one drawing
to the next stops reading as one thing moving and is drawn over the gap. A walk or an ordinary run
never smears; a dash, a leap, a throw-back, a hard swing does.

- **Whole actor.** The actor's origin moves Δ screen px since its previous drawing; `h` is its
  posed height on screen. Below `|Δ| = 0.15 h` (half a figure's width) nothing happens. Above that,
  the drawing stretches along Δ by `f = 1 + smear × 0.9 × clamp((|Δ|/h − 0.15) / 0.45, 0, 1)` (at
  most 1.9×, from 0.6 h per drawing) and thins across it by `1/√f`.
  The stretch is about the actor's leading point, a quarter of its height ahead of its origin along
  the move: the front stays where it is and the rest trails back over the path. The held hand drawn
  over a prop and the parts drawn behind a mount stretch with it. It is a stretch of the whole
  drawing, so nothing comes apart.
- **Limbs (multiples).** A fast-swinging arm or leg is not stretched: it is drawn several times (the
  classic multiple-image smear), so it stays attached at the joint. Each bone's joint and tip are
  compared with the previous drawing's pose in the actor's own space (the actor's travel is not
  counted twice); the faster of the two gives the move s per drawing, measured against the bone's own
  length L (both on screen), and `q = clamp((s/L − 0.3) / 0.7, 0, 1)`. A part moves as fast as its fastest bone (rigid, switch and morph
  parts: their bone; hoses and skinned parts: their chain; hulls: their points' bones; solids are not
  smeared). When `q > 0` the part is also drawn at in-between poses between the previous drawing and
  the current one — one ghost halfway when `q < 0.5`, else two at ⅓ and ⅔ of the way — evaluated in
  smooth time (on twos they are real in-betweens, not the held drawing), the nearest at opacity
  `0.45 × smear × q`, the farther at `0.3 × smear × q`, in the actor's group just before the drawing
  itself, which is not changed.
- **Props.** A held prop stretches with its holder's whole body and has as many ghosts as the hand
  holding it, at the same opacities, each where that in-between hand holds it, drawn just before the
  prop. A free prop (tracks, rigid body) is smooth, so it is compared with the previous frame and
  stretches like a whole actor, measured against its size d (40 px of art at its scale): from
  `0.5 d` per frame, whole at `2 d` (`f = 1 + smear × 0.9 × clamp((|Δ|/d − 0.5) / 1.5, 0, 1)`), its
  leading point half its size ahead.
- The first drawing of a scene has nothing to compare with and is never smeared.

**Arcs.** A limb moving from one place to another follows an arc, never a straight line (the
principle of arcs). With `arcs` on, every `reach` blend (§3.3) takes its point along an arc: the
straight blend's point is pushed across the chord by `arcs × 0.3 × |chord| × sin(π·u)` (u: the
blend's eased progress), so it leaves and arrives exactly where the straight blend does and bulges
most halfway (at `arcs` 1, 0.3 × the distance). It bulges away from the chain's root (the first
bone's joint: the shoulder for an arm, the hip for a leg); when the root lies on the chord's line,
upwards (a vertical chord there: forwards). The chord and the root are measured in the actor's
character space, the space of the targets. It applies to a blend between two targets; to a blend
into a reach from a free chain and out of one (`target: null`), where the chord runs from (to) the
chain's own target — its rest tip plus `ik.<id>.x/y` and a sloped ground's offset — the IK mix still
rising (falling) with the blend weight, so an IK chain (`mix` 1, a leg) follows the arc exactly and an
FK arm (`mix` 0) mixes its FK pose with the arcing reach; and to a reach taking over mid-blend, whose
arc starts at the point (and weight) the blend in progress had reached, so there is no jump (that
continuity holds with `arcs` off too). A moving target (an anchor, a prop point) is followed: the
chord is taken every frame. A point beyond the chain's reach is clamped by the IK as usual. Moves
keyed by the director on `ik.<id>.x/y` channels get their arcs from the director (DIRECTOR.md).

**Line boil.** Hand-drawn lines are traced again for every drawing, so they are never exactly where
they were: the outline "boils". With `boil` on, each actor and each prop gets an SVG filter in the
frame's defs, `boil-<item key>` (`boil-actor-<id>`, `boil-prop-<id>`): fractal noise
(`feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2"`, centred so nothing shifts)
displacing the item's pixels (`feDisplacementMap`, red → x, green → y) over the item's box plus 10%.
The filter is set on the item's own element, inside its transform, so the noise belongs to the
drawing: a held drawing under a moving camera does not swim. Its strength is `2.4 × boil` screen px
for an item at a screen scale of 1 or more, shrinking with the item for small, far ones
(`boil × clamp(2.4 × s, 1, 2.4)` px at screen scale s). The seed is
`floor(drawingTime × fps / 2) + 1 + hash(item key) mod 100000`: every two frames on ones and on
twos (frames 2k and 2k+1 share a wobble), with each drawing on threes and fours; a held prop follows
its holder's drawings, a free prop changes every two frames of the scene; the same frame always gets
the same wobble, and different items wobble differently. Actors boil as a whole (a smear's limb
ghosts, the hand drawn over a held prop and the parts drawn behind a mount share the actor's filter),
props too; layers, cords, effects, lighting and transitions stay still. With motion blur the boiled
drawing is blurred (the blur is a screen-space wrapper). With cel shading the masks copy the actor's
art with its boil (a namespaced twin of the filter), so light and shadow wobble with the lines.
**Cost:** one `feTurbulence` + `feDisplacementMap` per actor and prop per frame, evaluated by the
browser; on headless Chrome without a GPU it is noticeable in crowded scenes — keep it for scenes
that need it and consider the `raster` capture mode for heavy ones. In debug renders the sentinel
of a boiled node is drawn outside its filtered content, so it stays verifiable; `toon debug` sees
the same nodes every frame.

**Keyed timing (`timing` action).** Limited animation changes its timing inside a shot: ones for a
burst of sakuga, twos for the acting, threes or fours for a hold. A `timing` action sets the frames
per drawing from `at` (rounded to the nearest frame) on — the scene's (`actor` omitted: every actor
without its own `twos`) or one actor's. An actor's frames per drawing at a frame is its latest own
`timing` action, else its own `twos`, else the scene's latest `timing` action, else
`animation.twos`. The drawings of each span are counted from the span's first frame: switching to
threes at frame 48 shows frames 48, 51, 54… (`drawingTime`, API; `CompiledActor.timing` lists the
spans). Everything 'What is a drawing' says follows the drawings of the span in force; smears compare
a drawing with the drawing shown on the frame before it.

```json
{ "at": 1.2, "action": "timing", "twos": 1 }
{ "at": 2.4, "action": "timing", "twos": 3, "actor": "maya" }
```

**Afterimages (`afterimage` action).** A dash or a dodge leaves copies of the character behind it —
not a blur, not a smear: whole past drawings, tinted and fading. From `at`, for `duration` seconds,
copy k (1 = nearest, up to `count`) shows the actor as it was `k × spacing` seconds before the
drawing on screen — its pose and its placement then, seen through the current camera — so the trail
lies where the actor went. A copy exists while its own time lies inside `[at, at + duration]`: the
trail grows in as the dash starts and drains away after it (for `count × spacing`). Each copy is the
drawing mixed with a flat `color` silhouette of itself by `tint` (an SVG filter: 0 = the drawing, 1 =
a flat shape), at opacity `opacity × (1 − (k − 1) / count)` (times the actor's opacity), drawn at the
actor's depth just before it (over the set and what is under the actor, under the actor itself; the
farthest first). `spacing` defaults to two drawings of the actor at `at` (`max(2, twos) / fps`). On
twos the copies are past drawings too. Held props, effects and smears are not copied. Distinct from a
smear (the current drawing stretched, or a limb drawn several times between two drawings) and from
the `ghost` effect (a cartoon ghost floating up).

```json
{ "at": 9.0, "actor": "kai", "action": "walkTo", "x": 1560, "duration": 0.5, "clip": "run" }
{ "at": 9.0, "actor": "kai", "action": "afterimage", "duration": 0.5, "count": 4 }
```

**Squash and stretch on demand (`stretch` action).** A gag needs a stretch at an authored moment —
a take, a squash before a leap — not only when the actor moves fast. A `stretch` scales the actor's
whole drawing on screen by `f = 1 + amount × e(u)` along `angle` (degrees on screen, 90 = vertical,
0 = horizontal) and `1 / f` across it, about its `anchor`'s point on screen, with `u` the progress over
`duration` and the envelope `e`: in over the first 20% (easing out), held to 60%, then back to rest
springing past it once (to about −10%) and settling at 0 at the end. It is sampled at the actor's
drawing time (on twos it steps with the drawings). Several at once multiply. What the actor holds is
stretched with it, and effects at its anchors follow the stretched point (keeping their size). It is a
view-time warp: tracks, physics and the pose are untouched.

**Smears on demand (`smear` action).** From `at` for `duration`, the actor smears as if
`animation.smear` were `amount` (or the scene's value, if larger): its fast moves are drawn stretched
along the path and its fast limbs as multiples, exactly as **Smears** above describes. A slow move
still does not smear. Use it for one dash or one swing in a scene that is otherwise smooth.

**Motion blur** compares each item with the previous frame. For an actor on twos, a held frame
shows the same drawing as the frame before it, so it gets no motion blur. A frame where the
drawing changes is compared with the previous drawing, so it gets the blur of the whole
two-frame move. Smears and motion blur can both be on (usually one uses one or the other): the blur
is measured on the unsmeared move and applied to the smeared drawing.

### 3.9 Looping and sliding backgrounds

Limited animation keeps a character in place — a run cycle, a drawing held — and moves the world
under it (hold and slide). Two layer fields do it:

| Field | Value | Effect |
|---|---|---|
| `tile` | `{ "x"?: px, "y"?: px }` | The art repeats every `x` art px horizontally (and/or `y` vertically), over whatever part of the layer's plane the frame shows, whatever the camera, placement and scroll. Draw one period starting at the art's origin (`0 ≤ x < period`); a copy more is drawn at each end for art that overhangs, so art may reach a little past the period — overlapping by a pixel hides the hairline seam antialiasing leaves between copies. The art is written once (a `<defs>` group in the layer) and placed with `<use>`; at most 48 copies along an axis |
| `scroll` | art px/s: a number (along x) or `[vx, vy]` | The art slides inside the layer at this speed, by itself, from the start of the scene. With `tile` it is an endless background |

The `scroll` action changes the speed later: from the speed at `at` to `speed`, over `duration`
(smoothstep), or at once with `duration: 0`; a change during another takes over from the speed
reached. The offset is the exact integral of the speed (`scrollOffset`, API), so any frame comes out
the same in any order; it counts for motion blur. Give far layers slower speeds than near ones for
parallax, and match the ground to the run: a cycle's `stride` over its `duration` (art px/s at
scale 1).

```jsonc
"layers": [
  { "id": "hills", "art": "…", "tile": { "x": 1920 }, "scroll": -90 },
  { "id": "road",  "art": "…", "tile": { "x": 360 },  "scroll": -600 }
],
"script": [
  { "at": 0, "actor": "kai", "action": "play", "clip": "run", "loop": true, "duration": 2.9 },
  { "at": 2.4, "action": "scroll", "layer": "road", "speed": 0, "duration": 0.6 }
]
```

### 3.10 Compositing: blend, filter, clip and mask

Layers, props and actors take four compositing fields:

| Field | Value | Effect |
|---|---|---|
| `blend` | `normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference`, `exclusion`, `hue`, `saturation`, `color`, `luminosity` | How the item mixes with what is drawn under it (CSS `mix-blend-mode`): `multiply` for a shadow plate, `screen` for light through a window |
| `filter` | `{ blur?, glow?, brightness?, saturate? }` | Filter presets on the item's drawing, in the item's own units (they scale with it and the camera): `blur` (px, Gaussian — a blurred background plate), `glow` (a soft halo under the drawing: a number = its radius px, or `{ radius (12), color (#fff6b0), strength (0.9) }` — a beam, a magic object), `brightness` and `saturate` (factors, 1 = as drawn). Applied in the order saturate, brightness, blur, glow |
| `clip` | shapes (SVG markup), or `{ art, space }` | Only the part of the item inside the shapes is drawn: a character seen through a window, an inset. Shapes only (path, rect, circle, ellipse, polygon, text, use — no groups); `clip-rule="evenodd"` on a path cuts holes (a wall with a window cut out) |
| `mask` | SVG markup, or `{ art, space }` | A luminance mask: white shows the item, black hides it, greys and gradients fade it (soft edges). Any markup, gradients included |

`space` places the clip or mask shapes: `scene` (default: scene coordinates, through the camera with
the item's own `parallax` — a window in the set), `screen` (fixed to the frame — a picture-in-picture
inset), `local` (the item's own art coordinates: it moves with the item).

How it renders: the filter is an SVG filter set inside each of the item's nodes (in its units); the
blend, clip and mask go on a screen-space wrapper around the node (`RenderNode` `blend` / `clip` /
`mask`, API), the clip path and mask defined in the frame's defs every frame (`clip-<key>`,
`mask-<key>`, `look-<key>` for the filter; keys `layer-<id>`, `prop-<id>`, `actor-<id>`). An actor's
compositing applies to all its nodes (the hand drawn over a held prop, the parts behind a mount, its
afterimages); its cel shading follows the clip. The filter's region leaves room for the blur and the
glow (from the art's measured size for layers and props, else half the item's box on each side). Shapes
and colours from the document are sanitized like art. All of it draws the same in resvg (`toon video`)
and browsers; in the React renderer, which splits a frame into stacked SVG layers, a blend mode only
mixes with what is in its own layer.

### 3.11 Checks: verifying the animation (`checks`)

A scene that validates can still be wrong on screen: a foot skating over the floor, a hand stopping
short of the cup, someone looking at a thing behind their back, the speaker out of the frame.
`checkScene` (API) and `toon check` evaluate the scene frame by frame — the posed skeletons,
anchors, props and the camera, not pixels — and report what they find with its span, the measured
value, the limit and the path of the action to repair (`script[12]`). Rendering ignores `checks`.

```jsonc
"script": [
  { "at": 0.2, "id": "walk", "actor": "ana", "action": "walkTo", "x": 1150 },
  { "at": 2.85, "id": "take", "actor": "ana", "action": "grab", "prop": "cup", "anchor": "hand" },
  { "at": 3.1, "id": "line", "actor": "ana", "action": "say", "text": "Coffee!" }
],
"checks": {
  "expect": [
    { "that": "near", "subject": "ana", "object": [1150, 900], "when": { "after": "walk" } },
    { "that": "contact", "subject": "ana.hand", "object": "cup", "when": { "during": "line" } },
    { "that": "order", "first": "take", "relation": "before", "second": "line" }
  ],
  "ignore": [{ "code": "foot-slide", "actor": "ana", "from": 5, "to": 6 }]
}
```

**Action ids.** Every script action may have an `id` (unique in the scene) for expectations to
name; `"#12"` names script[12] without one. An action's **span**: a `walkTo` until it arrives, a
`say` while the line is spoken (its audio, `duration`, cues or text), a `play` while the clip plays,
a `lookAt` until the actor's next `lookAt`, a `grab` until the prop is released, a `reach` until
the chain's next `reach`, a `mount` until the next one, a `fall` until it settles (0.6 s after
landing), a `getUp` its `duration`; any other its `duration` (0: an instant).

**Automatic checks** (no `checks` needed):

| Code | Severity | What |
|---|---|---|
| `foot-slide` | warning; error past 15% of the height or with a jump of 8% in one frame | A foot flat on the floor (within 0.4% of the height of the lowest it stands) under a standing body (the hip at least ¾ of its rest height above the foot) moving along the floor faster than 0.2 heights/s, over more than 4% of the height. Legs are the IK chains resting on the floor — a quadruped's front legs too. Not counted: a turn-round, a `fall` until its `getUp`, riding, a held drawing on twos, a rotated or invisible actor, a jump (`y` up and down again within 1.5 s, off a `walkTo`), a leg that is not drawn (pulled into a shell, left out of a view) |
| `reach-miss` | error | A `reach` whose chain tip stays more than max(6 px, 4% of the height) from its target for 0.1 s after the blend; the message says when the target is beyond the limb's length |
| `walk-backward` | warning | An actor turned round (`face`, a flip) against the way a `walkTo` is taking it, for 0.3 s: it steps backwards. The path names the turn. Meant (backing away from something)? `checks.ignore` it |
| `look-behind` | warning | A `lookAt` target more than 0.3 heights behind an actor facing a side, for 0.4 s (after the 0.35 s blend). A 2.5D rig seen from the front or the back faces no side |
| `speaker-off-frame`, `speaker-hidden` | error | The speaker's posed head out of the frame (or within 4% of its sides), or the actor invisible, for more than half of a `say` |
| `hand-on-face` | warning | A hand within 6% of the height of the face anchor for 0.25 s, holding nothing, reaching for nothing, outside a face gesture clip (think, facepalm, cry, drink, phone, smoke, scared, laugh, texting, eat, shush, yawn, sneeze, blowKiss) |

**Appeal lints** (hints; `toon check --no-hints` drops them): `abrupt-start` / `abrupt-stop`
(an actor going from rest to over 0.6 heights/s in one frame, or back — a landing is not one:
ease the move), `no-anticipation` (most of an actor's big hand moves — 0.3 heights within 0.8 s —
with no counter-move in the 0.35 s before), `twinning` (both hands moving as one or mirrored for
0.75 s), `dead-hold` (a character on screen whose head and hands stay within 0.8% of its height for
4 s), `unison` (three actors starting big moves within two frames).

**Expectations** (`checks.expect[]`), written from the script before animating:

| Field | Meaning |
|---|---|
| `that` | The predicate (below) |
| `subject`, `object` | References: an actor id (its origin, between the feet; its posed head as a `facing` target and for `inFrame`), `"actor.anchor"`, a prop id (its placed origin); `object` may also be a scene point `[x, y]` |
| `within`, `min` | Distances (scene px). Defaults from the subject's height on screen: `contact` 6%, `near` 60%, `at` 12%; `apart` at least 12% |
| `x`, `y` | `at`: where (either or both) |
| `speed` | `still` / `moving`: px/s (default 5% of the height per second) |
| `clip` | `playing`: the clip |
| `margin` | `inFrame` / `outOfFrame`: fraction of the frame kept inside its edges (0.03) |
| `when` | `{ at }` one moment; `{ from?, to? }` a span (seconds); `{ during: action }` its span; `{ after: action, to? }` from its end; `{ before: action, from? }` until its start. Default: the whole scene |
| `mode` | `always` (default: every sampled frame), `sometime` (one), `end` (the last) |
| `first`, `relation`, `second` | `order`: Allen's relation between two actions' spans — `before`, `after`, `meets`, `metBy`, `overlaps`, `overlappedBy`, `during`, `contains`, `starts`, `startedBy`, `finishes`, `finishedBy`, `equals` (ends within one frame count as touching) |
| `severity` | `error` (default) or `warning` |
| `id`, `note` | Named in the report |

| `that` | Holds when |
|---|---|
| `contact` / `near` | `subject` within `within` of `object` |
| `apart` | at least `min` from `object` |
| `at` | the subject within `within` of `x` (and `y`) |
| `facing` | the subject actor faces the object's side (front and back views count as facing it) |
| `inFrame` / `outOfFrame` | the subject's head (an anchor's or prop's point) inside the frame and visible / the whole actor's box outside it (or invisible) |
| `visible` / `hidden` | opacity above / at most 0.05 |
| `still` / `moving` | its speed at most / above `speed` |
| `holding` | the subject actor holds the `object` prop (a `grab` under way) |
| `speaking` | the subject actor is in a `say` |
| `playing` | the subject actor plays `clip` |
| `order` | `first`'s span stands in `relation` to `second`'s |

`validateScene` reports duplicate ids, unknown actions, actors, anchors, props and clips, and
missing fields as errors at `checks.expect[i]`. A failed expectation reports the frames where it
failed, how many held and the worst measured value; a report is `ok` with no errors and no failed
`error` expectation. Verifying predicates over the evaluated frames and handing back which one
failed, where and by how much follows MoVer (Ma et al., SIGGRAPH 2025), whose detailed reports let
an LLM repair far more animations than a pass/fail answer.

**Contact sheet.** `toon sheet` (`contactSheet`, API) lays out labelled frames with close-ups of
the faces and writes a yes/no rubric of acting, expression, staging and appeal questions for a
vision model — what geometry cannot measure; the rubric tells the model to leave contact, facing,
feet and framing to the checks.

---

## 4. Sequence document (`*.sequence.json`)

A sequence strings scenes together as **shots** with transitions — the whole episode in one
document, rendered by `evaluateSequence` / `<ToonSequenceComposition>`.

```json
{
  "format": "toon-sequence",
  "version": 1,
  "width": 1920, "height": 1080, "fps": 60,
  "scenes": { "dawn": "./dawn.scene.json", "branch": "./branch.scene.json" },
  "shots": [
    { "scene": "dawn" },
    { "scene": "branch", "transition": { "type": "crossfade", "duration": 0.8 } },
    { "scene": "branch", "from": 12, "duration": 4, "transition": { "type": "iris", "target": "pip" } }
  ]
}
```

| Shot field | Meaning |
|---|---|
| `scene` | Scene id from `scenes` |
| `from` | Start time inside the scene (default 0) |
| `duration` | Shot length (default: rest of the scene) |
| `muteSpeech` | Show the scene without its speech (no lip sync, no voice audio) — for recaps and songs that replay a window under different audio |
| `speed` | Scene seconds per shot second (default 1); negative plays backwards from `from` (a tape rewinding). A shot not at speed 1 is silent |
| `overlay` | `"vhs"`: a tape rewinding drawn over the shot (scanlines, a rolling tracking band, colour fringes, ◀◀ REW) |
| `transition` | Into this shot: `cut`, `crossfade` (shots overlap by `duration`), `fade` / `iris` / `wipe` / `flash` (through `color`, half before and half after the cut), with `duration`, `color`, `direction` (wipe), `target` (iris center: an actor or prop id of this shot's scene, or a screen point). The id is followed at the scene time the shot shows (its `from` and `speed`); closing on the previous shot, the iris closes where the target will be when this shot opens, so it opens on the same point. An id this scene does not have is looked up in the previous shot's scene |

Each shot's audio plays on the global timeline and is cut at the end of the shot.

## 5. Packaging

| Form | Description |
|---|---|
| `*.toon.json` / `*.scene.json` | Canonical source of truth |
| `*.toon` | Zip bundle: `character.toon.json` plus referenced files (future) |
| `*.toon.svg` | Valid SVG of the rest pose with the document embedded in `<metadata>` (future) |

## 6. Versioning

`version` is an integer. Additive, backwards-compatible changes keep the version; breaking
changes increment it, and the reference implementation ships migrations: `migrateDocument` (core)
brings a document written for an earlier version up to the current one step by step, the
validators and the CLI apply it when they read a document, and `toon migrate <file…>` rewrites the
files. A document written for a newer version than the installed release is refused with a message
saying to update. Every format is at version 1.

### Stability

Every field of the formats is in one of two tiers:

| Tier | Fields | Promise |
|---|---|---|
| **Stable** | Everything not listed below: the character skeleton, parts, controls, clips, IK and physics; scene actors, props, layers, the script actions up to 0.3 (`play`, `walkTo`, `say`, `pose`, `lookAt`, `camera`, `fx` up to `aura`, `sound`, …), lighting, camera, sequences | Kept across minor releases. A change that would break a stable field raises the format `version` and ships a migration |
| **Experimental** (new in 0.4) | `deformers`, `drivers` (characters); the `particles`, `afterimage`, `timing`, `stretch`, `smear` and `scroll` actions; the effects library (`fire`, `smoke`, `splash`, `explosion`, `beam`, `magicCircle`, `shockwave`, `lightning`); `impactFrame.style`; `ease: "hold"` and clip `stepped`; layer `tile` / `scroll`; `blend`, `filter`, `clip`, `mask` | Documented and tested, but their names, defaults and drawings may still change in a minor release while they settle; the changelog says how to update |

Drawings — how a kit character, an effect or a preset looks — may change in any minor release
before 1.0 (see the changelog's preamble); documents keep validating.
