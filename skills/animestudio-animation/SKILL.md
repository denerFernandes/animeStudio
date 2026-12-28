---
name: animestudio-animation
description: Animate characters in animeStudio scenes and stagings — clips and layers, idle, views and turns, walks and runs (walkTo with walk/run/sneak/strut/tired/march/scaredRun), gestures, emotions and look-ats as acting, falls and getUp, sitting/lying/riding, holding and carrying props, and cartoon timing. Use it whenever you animate, stage or fix motion in animeStudio (animate, animação, walk, run, gesture, wave, emotion, acting, fall, sit, hold object, carry, timing, clip).
---

# Animating characters with animeStudio

Motion in animeStudio is **declared, not keyframed**: a scene's `script` lists actions (`play`,
`walkTo`, `pose`, `lookAt`, `fall`, `grab`…) that the engine compiles into clip instances and
tracks; a director staging lists beats (`walk`, `sit`, `hit`…) that become those actions. Your job
is to pick the right high-level action, time it like an animator, and **look at the frames**.

Two levels — know which one you are writing:

| Level | Where | Use for |
|---|---|---|
| Scene `script` (`toon-scene`) | [FORMAT.md §3.3](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md) | One shot, exact timing in seconds, props in hands, physics |
| Director staging (`blocks[].beats`) | [DIRECTOR.md](https://github.com/denerFernandes/animeStudio/blob/master/docs/DIRECTOR.md) | Whole episodes timed to dialogue; `sit`, `lie`, `ride`, `hit`, `pick`, `hold`, `hide`… are only here |

Characters below are `cartoonCharacter(look)` from `@anime-studio/kit` (2.5D rigs, twelve drawn
angles). Every clip, emotion and view name used here exists on them; check others with
`toon describe <file>` or `Object.keys(doc.clips)`.

## The core loop

1. Give every actor a base: `{ action: "play", clip: "idle", loop: true, layer: -1 }` at `at: 0`.
2. Give every channel you will change a value at `t = 0` (`view`, `emotion`): a track holds its
   first key *before* it, so a `view` set at 40 s would otherwise apply from frame 0.
3. Write what must be true as `checks.expect` (hand on the cup during the line, facing the one
   spoken to, the answer after the question — FORMAT §3.11), giving those actions an `id`; then
   write the actions (below), one clear action at a time per character.
4. `toon check` until `ok`: it measures feet sliding, reaches stopping short, looks behind the
   back, speakers out of shot and your expectations, naming the action to fix. Then `toon sheet`
   and **look at it**: the acting, the expressions, the staging (answer its rubric).
5. Fix by changing actions or timing — never by hand-keying bones or rotations to fake an action.

## Clips: `play`

```ts
{ at: 1.2, actor: "ana", action: "play", clip: "wave", duration: 1.5, fadeIn: 0.2, fadeOut: 0.25 }
```

- Fields: `clip`, `duration?`, `loop?`, `speed` (1), `fadeIn` (0.2), `fadeOut` (0.2), `layer` (0),
  `blend` (`override` | `additive`), `weight` (1).
- Layers stack in order; a higher layer overrides a lower one by its faded weight. Idle on `-1`,
  gestures on `0`, a held-prop pose (`carry`, `texting`) on `1` so a walk on layer 0 can play under it.
- A looping clip with no `duration` plays to the end of the scene. Give gestures a `duration`.
- `additive` adds on top (a small nod over a talk); keep `override` for whole gestures.
- Full list with what each clip does and its length: [references/clips.md](references/clips.md).

## Views and turns

- `view` is a pose control: `{ action: "pose", control: "view", value: "front", duration: 0.35 }`.
  Angles, in turning order: `front half q24 profile q50 q64 q77 side q112 away q158 back`
  (`profile` is the three-quarter main view and the default).
- A `view` change **with a duration steps through every drawn angle in between** — a hand-drawn
  turn. With `duration: 0` it cuts. The kit's `turn` clip (a quick squeeze) hides the change.
- Front = talking to the audience: clear the gaze with `lookAt: null`.
- A `walkTo` that reverses direction turns through the front (through the back when walking away)
  instead of flipping in one frame. `face` flips at once — use it only when nobody is watching
  the turn, or stage a `view` turn around it.
- The `head` control turns the head alone (any angle, `~q50` mirrored to look the other way;
  `null` follows the body). Do not put `~` on the body's `view`: it is not a view pose.

## Walking and running: `walkTo`

```ts
{ at: 0.2, actor: "ana", action: "walkTo", x: 520, duration: 2.4 }                        // walk
{ at: 5.7, actor: "ana", action: "walkTo", x: -350, clip: "scaredRun", speed: runSpeed } // flee
```

- Stride-matched: the clip plays at `stride × scale` per cycle, so **feet do not slide**; it eases
  in and out and faces the direction of travel.
- Gaits: `walk`, `run`, `sneak`, `strut`, `tired`, `march`, `scaredRun`. Pick by mood (sneaking up →
  `sneak`, showing off → `strut`, exhausted/sad → `tired`, determined → `march`, fleeing → `scaredRun`).
- **Runs need their own speed.** The scene default is 220 px/s (a walk); a run at that speed plays in
  slow motion. Use the natural speed `clip.stride × scale / clip.duration` (the director's default).
- Best views: walks read in `profile` (three-quarter) or `q64`; runs read best side-on (`q64`,
  `side` — `q64` is the rig's travel view). Walking away from camera: `back`.
- **Animals and other non-humans**: pass the gait as `clip` and its own speed — `walkTo` with
  `clip: "trot", speed: animalSpeed(doc).trot` (also `walk`, `run`/`gallop`, `sneak`); birds `walk`,
  `hop`, `run`, or `fly` (stride 0: give any speed); blobs and living props `walk`, `hop`, `run`.
  `clipSpeed(doc, clip)` gives any clip's natural speed. Animals travel in `profile` (or the three-quarter `half` view).
- Never overlap two `walkTo` for the same actor. A new one takes over from where the actor is.
- Details, gait table, speeds and foreshortened walks: [references/locomotion.md](references/locomotion.md).

## Acting: emotion, gaze, reactions

- Emotions (`pose` control `emotion`, `duration` 0.2–0.5): `neutral happy joy surprised sad smug
  scared angry dead determined calm serene excited annoyed sleep gape`. Change the face **just
  before** the body (0.1 s): the thought shows first.
- **Eyes shut are a moment, not a state.** `serene`, `sleep`, `joy` (smiling arcs) and `wince`
  draw the eyes shut for as long as they last, and `smug`, `determined` and `annoyed` half-lidded:
  never leave someone in one of them for a whole shot unless they are asleep. Someone who just
  stands, waits or listens is `neutral` or `calm` (at ease, the eyes open).
- Anime emotions (every kit cartoon character): `dizzy teary crying flustered embarrassed starry
  blank wince fuming nervous`; `faceFx` (`blush sweat vein teary tears crying`) adds a face detail
  over any emotion; `proportions: "chibi"` with `duration` 0.2 pops a character to a chibi for a
  comic beat (`"normal"` back).
- `lookAt` an actor id, a prop id or `[x, y]`; `null` clears. Look before speaking, look at the
  speaker while listening, look at what you are about to react to.
- A reaction is a chain, each link a hair before the next: `fx` (surprise/exclaim/question) →
  `lookAt` → emotion → body (a gesture, a `view` turn, a step back).
- `fx` punctuates: `surprise`, `exclaim`, `question`, `sweat`, `anger`, `stars`, `dust`
  (`anchor: "origin"`), `sparkle`, `hearts`, `gloom`, `lightbulb`, `burst`, `impactFrame`…
- Big mouth (yawn, scream, swallow): emotion `gape` (a shocked face: a tall O mouth inside the face, eyes wide, brows up), or for the big ones the `pose` control `jaw` value `{ gape: 1 }` / `{ gape: 2 }`;
  keep `say` off while unhinged.

## Knock-downs: `fall` and `getUp`

```ts
{ at: 1.5, actor: "ben", action: "fall" }                    // trips where he stands (hips down at +0.45 s)
{ at: 6.48, actor: "ben", action: "fall", from: "ana" }      // thrown away from the hitter (hips down at +0.85 s)
{ at: 3.5, actor: "ben", action: "getUp" }                   // 1.2 s: sits up into a crouch, then stands
```

- A punch that lands: the hitter `play`s `punch`; the target `fall`s `from` the hitter **0.28 s
  later** (when the fist lands). Add `burst`, `shake` and an emotion (`dead`) on that frame.
- Hold the K.O. at least **1.5 s** before `getUp`. While lying, `face` and `walkTo` are errors.
- A fall can interrupt a walk: the walk clip fades in 0.12 s and the body carries the speed on.
- Lying, the head lands ~0.6 × height past the hips: leave room inside the set.
- Options: `side: "front"` (face down), `distance`, `height`, `spin: true` (a gag), `squash: false`.

## Holding and carrying props

- `grab` puts a prop on an anchor (`hand`, `handB`, `mouth`, `ear`, `top`…); `release` lets go
  (`keep: true` leaves it where the hand put it); `put` rests a prop on another prop.
- Kit presets (`import { HOLD, holdFit, holdBoth, boxFit } from "@anime-studio/kit"`):
  - phone: `fit: holdFit("phone", grip, top)`, play `HOLD.phone.clip` (`texting`); both thumbs:
    `textingTwo` + `also: holdBoth`.
  - book/tablet: `holdFit("book", …)` + `read` + `also: holdBoth`.
  - box/tray in both hands: `fit: boxFit(left, right)`, `also: holdBoth`, play `carry` (both hands
    go onto the two points; the far hand is drawn behind the prop when the body turns).
  - bag, bucket, lantern: `grab` with `hang` (swings like a pendulum with the walk).
  - knife, sword, mug: `fit` by two points (grip on `palm`, the second along the handle): the handle
    goes between the palm and the fingers when the palm is seen.
- Drinking from a held glass or bottle: the `drink` action (`prop`, `lip`, `bottom`), not a `reach` to
  the mouth, which can put the elbow across the face.
- **Size a held thing on the hand, not on the body.** The kit's hands are small: a closed hand is
  1.27 hand radii long (about 14 px on a `man` at scale 0.55). Draw the prop no wider than that
  where it is held (a takeaway cup: about 0.7 of the hand's radius across at the grip) and put its
  `grip` point where the middle of the hand goes — a wider prop has the hand stuck on its side.
  Check it on a still at 3× before rendering.
- An object held at the start of a scene is grabbed at `at: 0`. Measure where a released prop lands
  (`propPlacement`) and put the table under it — never guess.
- Full recipes and pitfalls: [references/holding.md](references/holding.md).

## Sitting, lying, riding

These are **director beats** (`sit`, `lie`, `sleep`, `ride`, `mount`, `dismount`, `getUp`): the
director seats the hips on the furniture's `seat` anchor, poses a 2.5D rig in 3D, keeps the feet
on the floor or the pedals. In a raw scene the building blocks are `mount` (follow another actor's
anchor) and `reach` (an IK chain — `footF`, `footB`, `handF`, `handB` — to an anchor or point).
Nobody walks while seated: `getUp` first (the director does it for you). See
[references/director-beats.md](references/director-beats.md).

## Springs, anticipation and follow-through

- Any key or action `ease` may be a spring: `{ "spring": { "damping": 0.4, "response": -1.5 } }`
  goes the other way first (anticipation), overshoots and settles (follow-through) — one ease for a
  head snap, a jump's take-off, a camera move with weight. `damping` 1 arrives without overshoot.
- A clip cut short (a looping gesture given a `duration`) is let go when it fades: it carries on and
  stops by itself, so ending a wave mid-swing reads as a follow-through, not a ghost swing.
- Planted feet are held where they came down (foot locking, on by default): a slow sneak, a sit or a
  lie-down no longer slides the feet, and a character that stops with a foot out of place takes a small
  step to stand. Move actors with `walkTo`, not `set x`; `toon check` tells you when a foot still slides.
- Gestures move the whole body by themselves (weight, lean, head, face: `cartoonCharacter`'s `acting`).
  Do not add your own `bones.hips` / `bones.torso` tracks under them. To shift the weight in a pose of
  your own, key `bones.hips.sway` (px, + towards the far leg): the feet stay planted.

## Cartoon timing: smooth by default

- Scene `animation`: `twos`, `holds`, `smear`, `arcs`, `boil`. Director staging adds
  `anticipation` (leans into walks, landings squash, limb moves overshoot) and `life` (blinks on
  turns, saccades, head nods on stressed words).
- **House style: smooth motion.** Leave `twos`, `smear` and `boil` off unless the user asks for a
  hand-drawn look; the result reads more fluid without them. `holds`, `arcs`, `anticipation` and
  `life` add acting without stepping the motion.
- The kit's gesture clips already have anticipation and overshoot built in (`fluid()`).
- Anime timing on demand, for one beat (all off by default): `timing` (ones/twos/threes from a
  time on, scene or actor), held keys (`ease: "hold"`, clip `stepped`), `afterimage` (a dash
  leaves tinted copies), `stretch` (squash/stretch at a chosen moment), `smear` (smears for one
  move), and silhouette/invert/posterize impact frames.
- Principles applied, numbers and examples: [references/timing.md](references/timing.md).

## What goes wrong

- **Faking a fall** with `set` on `rotation`/`y` or `bones.root`/`bones.hips` rotations. Use `fall`.
- **Animating a 2.5D rig's arms with 2D bone rotations** (`set bones.armF1.rotation`): the arm
  swings round the front and through the head. Use clips, `reach`, or director `gesture` beats.
- **Characters nose to nose.** Keep a step between them (profile heads reach far past the feet).
  Measure positions after falls and walks with `anchorPosition` before placing the next actor.
- **Walking while seated or lying**, a second `fall` while down, `walkTo` overlapping another.
- **A run at walk speed** (slow motion) or far faster than its stride (legs blur).
- **Gestures with no base layer**: when the gesture fades out the body freezes in setup pose.
- **A looping held-prop clip (`carry`, `texting`) left running** after `release`: give it a `duration`.
- **Stacking actions**: a wave, a turn and an emotion change all on the same frame read as noise.
  Stagger them 0.1–0.3 s; one clear action at a time.
- **Front-view arm swings**: from the front a clip's arm swing reads as flapping; prefer hand
  positions (the director's front gestures are IK reaches to the face).
- **Unlisted names**: an unknown `view` value (or a mirrored one, `"~half"`: flip the actor
  instead) is a validation error listing the valid views. Use only the names listed above (or
  from `toon describe`).
- **Not looking.** A script that validates can still have floating feet or a hand off the prop:
  `toon check` measures those; `toon sheet` shows the rest.
- **Moving an actor with `set x`** under planted feet: `toon check` reports `foot-slide`. Use `walkTo`.
- **Turning round mid-walk** (`face` during a `walkTo`): it steps backwards (`walk-backward`). Turn
  when the walk ends, unless it is backing away from something.

## Examples (run from the repo root; output in `examples/out/`)

| File | Shows |
|---|---|
| [examples/walk-wave-run.ts](examples/walk-wave-run.ts) | Walk in, turn to front, wave, scared reaction, `scaredRun` off at natural speed |
| [examples/knockdown.ts](examples/knockdown.ts) | Trip mid-walk, K.O. hold, `getUp`, a punch and a thrown `fall` |
| [examples/hold.ts](examples/hold.ts) | Box carried in both hands and put down, a hung bag, a phone with `texting` |
| [examples/gestures.ts](examples/gestures.ts) | A labelled sheet of every gesture clip (pick by eye) |

```bash
npx tsx skills/animestudio-animation/examples/walk-wave-run.ts
npx tsx skills/animestudio-animation/examples/gestures.ts wave shrug facepalm
```

They need `rsvg-convert` and ImageMagick (`magick`) on the PATH.
