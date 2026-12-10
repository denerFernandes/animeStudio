# What a kit character can do (controls, views, clips, anchors)

Read this when you script a character built by `cartoonCharacter` or `humanCharacter`, or when you
need exact names. The lists below were printed from the built documents (kit 0.2.x); confirm on your
version with `toon describe <file>.toon.json` — that output is the authority.

## `cartoonCharacter` controls

| Control | Type | Values |
|---|---|---|
| `view` | pose | `front` `half` `q24` `profile` `q50` `q64` `q77` `side` `q112` `away` `q158` `back` |
| `head` | pose | any drawn angle, or a mirrored one: `~half` `~q24` `~profile` `~q50` `~q64` `~q77` `~side` `~q112` `~away` `~q158` (looks the other way); `null` follows the body's `view` |
| `emotion` | pose | `neutral` `sleep` `happy` `joy` `surprised` `sad` `smug` `scared` `angry` `dead` `determined` `calm` (eyes open) `serene` (eyes shut) `excited` `annoyed` `gape`, the anime emotions `dizzy` `teary` `crying` `flustered` `embarrassed` `starry` `blank` `wince` `fuming` `nervous` — or a weight blend `{ "happy": 0.5, "surprised": 0.5 }` |
| `jaw` | pose | `shut`, `gape`; weighted `{ "gape": 1 }` (big) to `{ "gape": 2 }` (unhinged, `GAPE_FULL`) |
| `mouth` | viseme | `A` `B` `C` `D` `E` `F` `G` `H` `X`, plus `gape` / `{ "gape": w }` and `shock` (the shocked O of the `gape` emotion; cartoon faces) (morphs only) — driven by `say` |
| `faceFx` | pose | `none` `blush` `sweat` `vein` `teary` (tears welling) `tears` (streaming) `crying` (both): a face detail over any emotion |
| `proportions` | pose | `normal`, `chibi` (about 2.6 heads tall: half the body, a bigger head, feet on the ground; anime faces also get chibi eyes, about a quarter of the head); swap with a pose `duration` of 0.2–0.3 s |
| `look` | aim | `[x, y]`, an actor or prop id, or `null` — driven by `lookAt` |
| `side` | pose | `right` / `left`, set by the scene from the actor's facing (only on rigs with asymmetric details) |

Views, in turning order. `profile` (36°, a three-quarter view facing right) is the main view; a
`view` change with a duration steps through the in-betweens, and the director plays the kit's
`turn` clip (a quick squeeze) on every view change.

| `front` | `half` | `q24` | `profile` | `q50` | `q64` | `q77` | `side` | `q112` | `away` | `q158` | `back` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 0° | 12° | 24° | 36° | 50° | 64° | 77° | 90° | 112° | 135° | 158° | 180° |

Use `front` for talking to the audience (clear the gaze with `lookAt: null`), `profile` for two
people talking, `side` / `q64` for runs (`q64` is the rig's `travel` view), `back` / `away` for
walking off. Facing left is the actor's `flip`, not a view.

## Clips (`cartoonCharacter`)

- Locomotion (loop, with `stride`): `walk` `run` `sneak` `strut` `tired` `march` `scaredRun`
- Base: `idle` (loop it on `layer: -1`), `turn`
- Talk and gesture: `talk` `wave` `point` `pointUp` `present` `shrug` `think` `facepalm` `laugh`
  `cry` `scared` `clap` `cheer` `dance` `groove` `sing`
- Props in the hands: `drink` `smoke` `phone` `texting` `textingTwo` `read` `carry` `hold`
  `gamepad` `cue` `dribble` `toss`
- Body: `jump` `teeter` `flap` `roll` `ride`
- Fighting and falls: `stance` `power` `punch` `knocked` `down` `rise` (the last three are timed for
  the scene's `fall` / `getUp` — use those actions, not the clips)

`humanCharacter` is a `cartoonCharacter` in the anime style: the same controls, views and clips.
`humanClassic` (the old flat drawing) lacks `texting`, `carry`, `textingTwo`, `gamepad`, `cue`,
`groove`; its `view` has only `profile` and `front`; its emotions lack `annoyed`, `gape` and the anime set.

Anime looks (`style: "anime"`) also draw the `mouth` letters as Japanese vowels (D a, B i, C e, E o,
F/G u, H n, A closed); drive them with `cuesFromJapanese` or any cues.

## Anchors (`cartoonCharacter`)

`head`, `face`, `top` (top of the head: hats, halos), `eye`, `ear`, `earB`, `mouth` (move with each
drawn angle and with the `head` control), `hand`, `handB`, `fist` (the hand anchors have `turn: 1`:
held props turn with the hand). `hip` defaults to the leg chains' joints.

## Measuring for the director: `cartoonInfo(doc, look, opts?)`

Returns `RigInfo`: `height` (as drawn at rest in `profile`, hair and hats included), `extent`
(`front` / `back` reach from the origin: space neighbours by this, not by their feet), `depth`
(`front` / `back`, for lying down; `front` grows with `heavy`), `hand`, `shoulder`, `armLength`,
`backShoulder`, `hip`, `legLength`. Pass the same `style` you built with.

## Gape (swallowing, screaming, yawning big)

`{ "action": "pose", "control": "jaw", "value": { "gape": 2 } }`, then `"shut"` (0.1 s closes
cleanly). Visemes add on top up to gape ≈ 1; keep `say` off while unhinged. The **emotion**
`gape` is a shocked face, not a big mouth: eyes wide, brows up, the mouth a tall O inside the face
(the mouth's `shock` shape: no teeth, no corner turned up) on a jaw dropped a little.
On an anime face (`style: "anime"`, every register) the gape is the shocked mouth, not the cartoon
one: a small soft trapezoid inside the face, wider than tall, no teeth, the chin barely dropping
(the wide eyes carry the shock); `{ "gape": 2 }` opens it twice as far, still inside the face.
