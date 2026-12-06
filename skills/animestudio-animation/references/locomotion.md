# Locomotion: walks, runs and turns

Reference: [FORMAT.md §3.3 `walkTo`](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#33-script-actions),
[AI_GUIDE.md](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md) (personality walks, runs),
[DIRECTOR.md → walk/run](https://github.com/denerFernandes/animeStudio/blob/master/docs/DIRECTOR.md#beats-do).

## `walkTo`

`x`, `y?`, `duration` **or** `speed` (px/s, default 220), `clip` (default `walk`), `ease?`.

- The body moves on an accelerate–cruise–decelerate profile; the clip plays stride-matched
  (`stride × actor scale` per cycle), so the planted foot stays put. It faces the way it goes.
- It takes over a move under way from where the actor is (both axes). Do not overlap two walks of
  one actor; chain them (`at` of the second ≥ end of the first).
- 2.5D rigs: in a three-quarter view the steps look shorter in the picture, so the clip plays
  faster (up to 1.3× its natural rate, then the stride lengthens up to 1.8×). Past that, a little
  slide shows — it means the speed is wrong for the view, not that you should key the feet.
- A walk that reverses turns through the front (or the back walking away), stepping through the
  drawn angles; set the walk's `view` before the walk starts.

## Choosing the gait

| Gait | Mood / situation | Speed tip |
|---|---|---|
| `walk` | Default | 150–250 px/s at scale 1 (director: 170) |
| `sneak` | Creeping up on someone, tiptoeing past | Slow: about half a walk |
| `strut` | Showing off, confident | Like a walk |
| `tired` | Exhausted, sad, late at night | Slower than a walk |
| `march` | Parade, determined | Like a walk, quick cadence |
| `run` | A hurry, a chase | Natural: `stride × scale / duration` (≈ 720 px/s at scale 1) |
| `scaredRun` | Fleeing in panic — not for a hurry | Natural (≈ 1600 px/s at scale 1) |

Compute a run's speed instead of guessing:

```ts
const c = characters.ana.clips!.scaredRun;
const speed = (c.stride! * SCALE) / c.duration;
{ at: 5.7, actor: "ana", action: "walkTo", x: -350, clip: "scaredRun", speed }
```

Much slower and a run plays in slow motion; much faster and the legs blur. Give a run room: at
natural speed it crosses about two leg lengths per cycle. A character in a `skirt`/`longSkirt`
runs shorter (a long skirt shuffles) — do not expect a sprinter's stride.

## Four legs, wings and hops

`animalCharacter` gaits follow real footfalls (Muybridge; Williams, *The Animator's Survival Kit*):

| Clip | Footfalls | Use |
|---|---|---|
| `walk` | lateral sequence: hind 0, fore on the same side .25, other hind .5, other fore .75; three feet down most of the time (rabbit and mouse hop instead) | strolling, sniffing about |
| `trot` | diagonal pairs together, a short float between | a purposeful dog, a horse on its way |
| `run` / `gallop` | rotary (dog, cat, fox, bear, dragon: an extended suspension with the legs stretched out front and back, then a gathered one with the front legs folded under the shoulder and the hind legs reaching forward under an arched back), transverse (horse, hog, sheep: one gathered suspension, a stiff back) or a bound (rabbit, mouse: a leap). The feet are on the ground about a fifth of the cycle; the body stays near level (it pitches a few degrees, it never rears), the neck stretches forward, the head pumps and a long tail streams out behind; the hind legs keep their lightning bolt (stifle forward, hock back) | chases, fleeing |
| `sneak` | a slow crouched walk, head low | stalking |

The body moves as two bouncing balls, the hips and the shoulders, a quarter cycle apart, so the
spine rocks; the gallop stretches and gathers the spine; the head lags the body and the tail
follows through. Planted feet travel back exactly one stride per cycle, so they never slide
under `walkTo` at the gait's own speed.

Speeds: `animalSpeed(doc)` → `{ walk, trot, run }` (px/s at scale 1; multiply by the actor's scale).
Birds walk slowly (small steps, head bob), `hop` with both feet, and `fly` (stride 0) at any speed.
Blobs and living props move by hopping (`hop`, the blob's `walk`/`run`) — the body is planted on
each landing — or, for props, a bouncy two-bounce `walk`. Build your own cycle with
`quadrupedGait(g)` or `hopCycle(o)` rather than keying `x` by hand.

## Views for travel

| Movement | View |
|---|---|
| Walking across the frame | `profile` (three-quarter, face visible) or `q64` |
| Running across | `q64` (the rig's travel view: side-on, face still showing) or `side` |
| Walking away into depth | `back`, in-place foreshortened walk (director `cross`) |
| Walking towards camera | `front` / `half` — the steps foreshorten, keep it short |

Set the travel view with a short duration as the walk starts and turn back on arrival:

```ts
{ at: 5.7, actor: "ana", action: "pose", control: "view", value: "q64", duration: 0.2 },
{ at: 5.7, actor: "ana", action: "walkTo", x: -350, clip: "scaredRun", speed },
```

## Turning on the spot

- `pose view` with a `duration` (0.25–0.5 s) steps through the in-between drawings. Look-at and
  eyes can lead: `lookAt` first, the body 0.1 s later.
- `face` (`left`/`right`) mirrors at once. In a director staging `face` turns through the angles
  automatically (and `life` blinks on the turn).
- Turning to the audience to speak: `view: "front"` plus `lookAt: null`.

## Following and framing

- Track a walker: `{ action: "camera", follow: "ana", offset: [120, 0], deadZone: [60, 0], lookAhead: 0.3 }`.
- Two-shots: `{ action: "camera", frame: ["ana", "ben"], padding: 120 }` keeps both in during walks.

## Entering and leaving

- Start off screen (`x` beyond the frame) and `walkTo` in; for runs add `fx` `dust` at
  `anchor: "origin"` on the start and the stop.
- In a director staging use `enter` / `exit` (the actor is invisible until entering; the camera
  never frames someone not there yet).

## Checks

- Contact sheet with a floor ruler (`examples/sheet.ts` draws ticks every 80 px): a planted foot
  must stay on the same tick across two frames 0.1 s apart.
- Arrival spacing: `anchorPosition(scene, id, "head", t)` after the walk; keep a step between
  characters' heads.
