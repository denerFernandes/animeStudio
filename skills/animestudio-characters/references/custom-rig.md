# Writing a `*.toon.json` character by hand

Read this when the kit builders cannot make the character (animals, creatures, objects, a style of
your own). Full spec: [FORMAT.md §2](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#2-character-document-toonjson);
authoring rules: [AI_GUIDE.md, "Writing characters"](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md#writing-characters).
Worked example: `examples/sprout.toon.json` (in this skill) and the repo's `examples/characters/pip.ts`.

## Conventions that cause most mistakes

- Units px, **y down**, angles in degrees **clockwise**, time in seconds.
- **Setup space**: origin `(0, 0)` on the ground between the feet, character **facing right**. Draw all
  art where it sits in the rest pose (`space: "setup"`, the default).
- Every animated character channel is an **offset from the rest pose** (rotation 30 = 30° more).
- The format rejects unknown fields: a typo (`rotaton`) is a validation error, not ignored.

## Document skeleton

```jsonc
{
  "format": "toon", "version": 1, "name": "sprout",
  "meta": { "description": "…" },              // shown by `toon describe`
  "palette": { "body": "#8fcf6a", "ink": "#2b2633" },
  "art": { "head": "<circle cx='4' cy='-160' r='34' fill='palette(body)'/>" },
  "skeleton": [], "parts": [], "anchors": {}, "ik": [], "physics": [],
  "controls": {}, "behaviors": [], "clips": {}
}
```

Optional: `defs` (raw SVG defs, ids namespaced per actor), `colliders` (capsules on bones for scene
rigid bodies), `rig3d` (2.5D rigs — use the kit instead of writing one by hand).

## `palette`

Use `palette(name)` for **every** colour in art and part styles: scenes recolour actors through it.

## `skeleton`

Parents before children. Prefer the **setup form**: `{ "id", "parent", "from": [x, y], "to": [x, y] }`
(joint and tip in setup space). A zero-length bone (no `to`) is a pivot (pupils). Fields: `mass`
(physics inertia), `limits.rotation: [min, max]`, `inheritRotation`, `inheritScale`, `scaleX/Y`.

- Give legs a slight knee bend at rest so IK never reaches full extension.
- A foot that must stay flat: a toe bone with `inheritRotation: false`.
- Conventional names: a top-level `ground` bone carries the shadow; a `neck` bone is what `fall` bends.

## `parts` (draw order = array order; `z` overrides)

| type | Use | Key fields |
|---|---|---|
| `rigid` | cut-out art on one bone | `bone`, `art` |
| `switch` | swappable drawings: eyes, hands, mouths, views | `bone`, `variants: { name: art }`, `default`, `alt?` |
| `morph` | blend shapes: lip sync mouths, brows | `bone`, `base`, `shapes`, `clip?`, style |
| `hose` | rubber-hose limb through a bone chain | `bones`, `width` (`n`, `[start, end]` or per joint), `cap`, `smooth`, style |
| `skinned` | one path bent by several bones | `path`, `bones`, `weights?`, `falloff` |
| `hull` | soft shape over skeleton points (skirt, cape) | `points: [{ bone, at, r }]` |
| `solid` | 3D volumes on a `rig3d` (2.5D only) | `bodies` |

Style fields: `fill`, `stroke`, `strokeWidth`, `attrs`. Common: `opacity`, `visible`,
`visibleWhen: { part, variant, and? }` (pupils only while eyes are `open`; view-specific parts).

- **Morph shapes must be the same figure**: the same number and kind of path commands in the same
  order (write them from one function, or keep `M + n×C + Z` everywhere). Name mouth shapes `A`–`H`
  (`X` falls back to `A`), plus `smile` / `frown` for emotions.
- `switch` `alt: [{ when: { part, variant }, variants }]` draws other art for some variants while
  another switch shows a variant (a mirrored hand in a front view). The variant name does not change.
- Hands: a switch with variants `open`, `fist`, `point`, `grip` (kit `handShapes` / `cartoonHands`
  draw them). A held prop switches the holding bone's switch to `grip` automatically.

## `anchors`

`{ "name": { "bone", "at": [x, y] } }` in setup space. Name them `head` (lookAt targets aim there; a
fall lays the spine to it), `hand` / `handB` (grab), `mouth`, `ear`, `top`. Add `turn: 0..1` for props
that should turn with the hand.

## `ik`

`{ "id", "bones": [upper, lower], "bend": 1 | -1, "mix": 1 }`. Two bones: analytic; 3+: FABRIK. The
target is the rest tip plus `ik.<id>.x/y`. Leg chains also tell `fall` where the hip is.

## `physics`

- `spring` on chains: tails, ears, hair, antennae (`stiffness` 0..1, `damping` 0..1, `gravity`).
- `jiggle` on one bone: bellies, cheeks (`translate`, `squash`).
Baked, deterministic; restarts at rest when the actor flips.

## `controls` — expose meaning, not bones

| type | Shape | Notes |
|---|---|---|
| `viseme` | `{ part: "mouth" \| ["mouth", "mouthFront"], map? }` | `say` drives it; missing visemes fall back (`H→C`, `G→B`, `X→A`) |
| `aim` | `{ targets: [{ bone, weight, mode, forward, maxAngle, radius }] }` | head bone drawn pointing up in a right-facing profile → `forward: 90`; pupils `mode: "translate"`, `radius` |
| `pose` | `{ poses: { name: { channel: value } }, override? }` | numbers add on top of clips; variants override |

Name them `mouth` (viseme), `look` (aim), `emotion` (pose) so scenes and the director find them;
a `view` pose control for multi-view rigs; a `side` pose control (`right`/`left`) is set from facing.

## `behaviors`

`blink` (`part`, `open`, `closed`, `interval`, `duration`), `breathe` (`bone`, `amount`, `period`),
`sway` (`bone`, `angle`, `period`). Always add a blink and a breathe: a still character reads dead.

## `clips`

`{ duration, loop?, stride?, clear?, tracks: { channel: [[t, v, ease?], …] } }`.

- Keys without `ease` are smooth monotone splines; use `"linear"` for feet in contact; `backOut` /
  `easeOut` for snappy accents. **The ease of a key shapes the segment arriving at it.**
- Loops start and end on the same values. Locomotion sets `stride` (px per cycle) so `walkTo` does
  not slide the feet.
- Ship at least `idle` (loop). Add `walk` if the character will move.
- `clear: true` (2.5D rigs): the engine keeps the arms off the head (not for face-contact clips).

## `deformers` — bend whole drawings

When rigid cut-out art has to bend, squash or turn, add a deformer instead of redrawing it or
splitting it into pieces. It works on any part (all of its shapes, nested groups included) and is
the identity at rest. Geometry is in setup space and follows `bone`; list the `parts` it bends.
Several on one part apply in array order: put the small local ones first (an ear's bend, an eye's
bulge, in their own bone's frame), then the head's lattice, then a whole-body squash.

| Goal | Deformer | Animate |
|---|---|---|
| Head turn / face warp without a new drawing | `lattice` over the head and everything on it, `cols: 4, rows: 3`, `bone: head` | a `look` pose control that moves the inner columns' `points.<i>.x` (keep the outer columns still: the outline stays put, the features slide and the far side compresses) |
| Whole-body squash and stretch | `squash`, `from` = feet, `to` = above the head, `bone: root` | `deformers.<id>.amount` (−0.2 lands, +0.15 stretches; more turns the head into a pancake) |
| An ear, a stalk, a sleeve bending | `bend` along it, `bone` = its bone | `deformers.<id>.angle` |
| A tail or tentacle drawn as one piece following bones | `curve` with one point per joint (`bone` each), the last at the tip | the bones (clips, springs) |
| Eyes popping, a cheek puffing | `bulge` | `deformers.<id>.amount` (0.5–0.9 pops) |

## `drivers` — correctives and driven keys

`{ driver, target, map: [[input, output], …] }`, added to the target after IK. Use them so the
animator only moves the bone and the fix comes along: an elbow's `bones.<forearm>.rotation` driving
a bicep `morph` shape, `controls.look.right` (a pose weight) bending the ears, a deformer channel
driving another. `map` is a curve held past its ends. Prefer one driver per target channel per
cause; they add up.

## Channels you can animate

`bones.<id>.rotation | x | y | scaleX | scaleY | squash | rotationMix`, `parts.<id>.variant`,
`parts.<id>.opacity`, `parts.<id>.morph.<shape>`, `ik.<id>.x | y | mix | bend`, `controls.<id>`,
`behaviors.<id>.mix`, `physics.<index>.mix`, `deformers.<id>.mix | angle | amount | taper |
points.<i>.x | points.<i>.y`.

## Multiple views on one skeleton

Add a hidden `switch` part `view` with empty variants, gate view-specific parts with
`visibleWhen: { part: "view", variant: [...] }`, and a `view` pose control that sets
`parts.view.variant` and moves bones; hide the face from behind with `parts.<id>.opacity: -1`. The
kit's `withViews(doc, spec)` does this for you. Draw the front view truly symmetric.

## Validate, describe, look

```bash
npx tsx packages/cli/src/bin.ts validate my.toon.json   # in a project: npx @anime-studio/cli validate …
npx tsx packages/cli/src/bin.ts describe my.toon.json
npx tsx packages/cli/src/bin.ts render my.toon.json --clip wave --time 0.4 -o f.svg && rsvg-convert f.svg -o f.png
```

| Message | Fix |
|---|---|
| `unknown bone "x". Known bones: …` | use a listed id |
| `parent "x" is not declared before this bone` | reorder `skeleton` |
| `use either setup form (from/to) or local form …` | one form per bone |
| `Unrecognized key: "rotaton"` | typo |
