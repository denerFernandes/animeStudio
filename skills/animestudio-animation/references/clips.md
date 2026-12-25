# Kit clips (`cartoonCharacter`)

Every `cartoonCharacter(look)` carries these clips (durations at the default proportions; read
`doc.clips[name].duration` for yours). "loop" clips repeat until the `play`'s `duration`; one-shot
clips play once and hold their end until faded out. `clear`: on a 2.5D rig the engine keeps the
arms off the face (wave, cheer…); the others are face-contact clips that keep their contact
(drink, facepalm, phone…). See them all on one sheet:
`npx tsx skills/animestudio-animation/examples/gestures.ts`.

Source of truth: `Object.keys(doc.clips)`, [API.md → kit](https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md#anime-studiokit).

## Base and transitions

| Clip | s | Kind | Use |
|---|---|---|---|
| `idle` | 3.2 | loop | Breathing base under everything: `layer: -1`, `loop: true`, at `t = 0` |
| `turn` | 0.24 | once | A quick squeeze hiding a change of view (played automatically by the director) |

## Locomotion (play through `walkTo`, not `play`)

| Clip | s / cycle | Stride px | Mood |
|---|---|---|---|
| `walk` | 0.84 | ≈ 234 | Plain walk (long legs, hips drop into each step) |
| `run` | 0.6 | ≈ 434 | Cartoon run: flights, heel kick, runner's arms |
| `sneak` | 2.0 | ≈ 404 | Big slow creeping steps, "tiptoe fingers" |
| `strut` | 0.6 | ≈ 257 | Chest out, hip sway, double bounce, fists |
| `tired` | 0.95 | ≈ 187 | Slumped, dragging feet, hanging arms |
| `march` | 0.5 | ≈ 234 | Knees up, pumping fists |
| `scaredRun` | 0.41 | ≈ 665 | Panic sprint, arms flung up and out |

Strides are per cycle at scale 1 for one build; skirts shorten runs. See [locomotion.md](locomotion.md).

## Gestures

| Clip | s | Kind | What it does / when |
|---|---|---|---|
| `talk` | 1.6 | loop | Conversational hands while speaking |
| `wave` | 1.2 | loop | Hand up beside the head, waving: greetings, goodbyes |
| `point` | 1.0 | loop | Points forward (finger hand): "that one", "you" |
| `pointUp` | 1.2 | loop | Finger up: "I've got it", "listen" |
| `present` | 1.4 | loop | Open hand out to the side: presenting, "ta-da", "here it is" |
| `clap` | 0.5 | loop | Clapping in front of the chest |
| `cheer` | 0.8 | loop | Both arms up: victory, joy |
| `dance` | 1.2 | loop | Dancing, one arm up |
| `groove` | 0.9 | loop | Hips swaying with a bounce, hands up in turn |
| `sing` | 2.0 | loop | Singing, hand on the chest |
| `think` | 2.4 | loop | Hand to the chin (face contact) |
| `shrug` | 1.2 | once | Shoulders and palms up: "who knows" |
| `laugh` | 0.6 | loop | Laughing, hands to the belly |
| `cry` | 0.8 | loop | Hands to the eyes (face contact) |
| `scared` | 0.24 | loop | Hands up in front, shivering |
| `facepalm` | 1.6 | once | Hand to the face (face contact) |
| `jump` | 0.8 | once | A jump, arms up |
| `teeter` | 1.1 | once | Arms out, losing balance |
| `dodge` | 1.6 | once | Bends back from the hips in a snap, knees giving, arms out low for balance; held, then up again (`speed` < 1: a slow-motion dodge) |
| `flap` | 0.28 | loop | Arms flapping (panic, or flying rigs) |
| `toss` | 0.9 | once | Throws something up, both arms up |
| `dribble` | 0.6 | loop | Bouncing a ball (sync a prop to the hand) |
| `drink` | 2.2 | once | Hand to the mouth, wrist tips, head back |
| `smoke` | 1.8 | once | Hand to the mouth for a puff and back |
| `phone` | 2.4 | loop | On a call: a closed hand at the ear, the elbow down in front. Give the phone a `fit` to the face ([holding.md](holding.md)), or it turns with the hand |
| `read` | 2.4 | loop | Holding a book/tablet (with `HOLD.book`) |
| `texting` | 2.4 | loop | Phone in one hand at the lower chest, head bent 24° (with `HOLD.phone`) |
| `textingTwo` | 1.2 | loop | Both thumbs (`also: holdBoth`) |
| `carry` | 1.6 | loop | A box between both hands in front of the belly (with `boxFit`) |
| `hold` | 2.0 | loop | Holding something up in front |
| `gamepad` | 1.0 | loop | A controller in both hands, thumbs busy |
| `cue` | 1.6 | loop | Leaning over a pool table, stroking |
| `ride` | 1.0 | loop | Leaning into a ride (bicycle), head up |
| `roll` | 0.8 | once | A roll |

## Fighting and knock-downs

| Clip | s | Kind | Use |
|---|---|---|---|
| `stance` | 1.6 | loop | Guard up; a fight's base instead of `idle` (`layer: -1`) |
| `power` | 1.2 | loop | Powering up (pair with `fx` `aura`) |
| `punch` | 0.9 | once | The fist lands at **0.28 s**: the target's `fall from` goes there |
| `knocked` | 0.85 | once | Limbs in the air during `fall` (used by `fall` itself — do not `play`) |
| `down` | 3.6 | once | The K.O. lying pose (used by `fall`) |
| `rise` | 1.2 | once | Limbs while getting up (used by `getUp`) |

## Emotions (`pose` control `emotion`)

`neutral`, `happy`, `joy`, `surprised`, `sad`, `smug`, `scared`, `angry`, `dead`, `determined`,
`calm`, `serene`, `excited`, `annoyed`, `sleep`, `gape`. Weighted values blend:
`{ "happy": 0.5, "surprised": 0.5 }`.

The eyes: `calm` is at ease with the eyes open (waiting, listening, sipping a drink). `serene`
and `sleep` shut them, `joy` draws them as smiling arcs and `wince` squeezes them — faces for a
moment; `smug`, `determined` and `annoyed` are half-lidded.

## Other controls

| Control | Values |
|---|---|
| `view` | `front half q24 profile q50 q64 q77 side q112 away q158 back` |
| `head` | the same angles, `~<angle>` mirrored, `null` follows `view` |
| `jaw` | `shut`, `gape`, weighted `{ "gape": 2 }` (unhinged) |
| `look` | aim control driven by `lookAt` |
| `mouth` | viseme control driven by `say` |

## Reading a clip in code

```ts
const c = doc.clips!.run;                 // { duration, loop, stride?, clear?, tracks }
const natural = (c.stride! * scale) / c.duration;   // px/s: a gait's own speed
```
