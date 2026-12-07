# Timing and acting

Reference: [FORMAT.md §3.8 Cartoon timing](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#38-cartoon-timing),
[DIRECTOR.md → Staging (`anticipation`, `life`, `arcs`)](https://github.com/denerFernandes/animeStudio/blob/master/docs/DIRECTOR.md#staging),
[API.md → `fluid`](https://github.com/denerFernandes/animeStudio/blob/master/docs/API.md#anime-studiokit).

## The settings

Scene `animation` (FORMAT §3.8):

| Field | Default | Effect |
|---|---|---|
| `twos` | 1 (ones) | Frames per drawing of the characters (2 = on twos); camera, layers, free props stay smooth |
| `holds` | 0 | Moving holds: a slight seeded drift so held poses never freeze (up to ±1.2 px at 1) |
| `smear` | 0 | Fast actors stretch along their path; fast limbs get faded multiples |
| `arcs` | 0 | `reach` blends travel on an arc away from the shoulder/hip |
| `boil` | 0 | Line boil: outlines wobble every two frames (costly in crowded scenes) |

Actors may override: `twos: false` (a clock, a car), `holds: 0` (furniture).

Director staging `animation` adds (staged by the director, never written into the scene):

| Field | Effect |
|---|---|
| `anticipation` (0..1) | Walks and runs lean back before setting off, into the move, past upright on arrival; landings squash; limb moves ≥ 0.25 s overshoot and settle (from 0.5). Gesture clips are untouched (already `fluid`) |
| `life` (0..1) | Blinks on every head turn, saccades while listening, head nods on stressed words |
| `arcs` (0..1) | IK moves keyed by the director get an arc |

## House style: smooth

Render smooth: `twos`, `smear` and `boil` **off** unless the user asks for a hand-drawn look —
episodes made with these rigs read more fluid without them. `holds` (0.3–0.5), `anticipation`, `life` and `arcs` add acting without stepping the
motion; prefer them.

```jsonc
"animation": { "holds": 0.4, "arcs": 1 }                                   // scene
{ "animation": { "holds": 0.4, "arcs": 1, "anticipation": 1, "life": 1 } }  // staging
```

## Anime timing, for one beat

The house style stays smooth; these change the timing only where you put them (FORMAT §3.8, §2.11):

| Tool | How | Use |
|---|---|---|
| `timing` action | `{ at, action: "timing", twos: 1 \| 2 \| 3, actor? }` — from `at` on; drawings counted from that frame | Ones for a burst of action inside a shot on twos; threes for a held, limited beat. Without `actor` it sets every actor that has no `twos` of its own |
| Held keys | `ease: "hold"` on a key (scene `tracks` or clip keys): the key's value holds until the next key snaps in; clip `stepped: true` holds every key | Pose-to-pose blocking, a clock hand ticking, a held drawing gag |
| `afterimage` action | `{ at, actor, action: "afterimage", duration: 0.5, count: 4, color, tint, opacity }` at the same time as the dash | A dash or dodge: tinted, fading copies of the past drawings left along the path |
| `stretch` action | `{ at, actor, action: "stretch", amount: 0.3, angle: 90, duration: 0.4 }` (negative squashes) | A take, a squash before a leap, a stretch on a spring-up; the whole drawing, area kept, springs back once |
| `smear` action | `{ at, actor, action: "smear", duration: 0.3 }` | One fast move smeared in an otherwise smooth scene |
| `impactFrame` `style` | `silhouette`, `invert`, `posterize` (2–3 frames) | The instant a hit lands (sets skill, fx.md) |

```jsonc
{ "at": 3.0, "action": "timing", "twos": 1 },                                    // ones for the fight
{ "at": 3.0, "actor": "kai", "action": "walkTo", "x": 1500, "duration": 0.45, "clip": "run" },
{ "at": 3.0, "actor": "kai", "action": "afterimage", "duration": 0.45 },
{ "at": 3.45, "actor": "kai", "action": "stretch", "amount": -0.25, "duration": 0.3 }, // lands, squashes
{ "at": 3.5, "action": "fx", "type": "impactFrame", "style": "silhouette", "duration": 0.125 },
{ "at": 3.7, "action": "timing", "twos": 2 }
```

## Principles, applied

**Anticipation.** Before a big action, a small one the other way. The kit gestures carry it
(`fluid()`); for the body, the director's `anticipation`, or in a scene: a reaction `take`-style —
emotion and a short `fx` 0.05–0.1 s before the move. A punch: guard (`stance`) → `punch`.

**Timing and spacing.** Fast in, slow settle. Emotion changes 0.2–0.5 s; a shock 0.05–0.12 s.
View turns 0.25–0.5 s. Camera moves ≥ 1 s, `sineInOut`. Gesture `fadeIn` 0.15–0.25 s.

**Holds.** Let a pose read: 0.4–1 s after a gesture, at least 1.5 s on a K.O. before `getUp`.
A hold is not a freeze: keep `idle` underneath (and `holds` on).

**One clear action at a time.** A character does one readable thing per beat. Stagger secondary
changes: gaze (t), face (t + 0.05), body (t + 0.1). Two characters: let one act while the other
reacts — never both gesturing on the same frame.

**Contrast of speed.** Slow sneak → sudden `scaredRun`; long hold → quick take. Contrast is
what makes a beat land.

**Overlap and follow-through.** The kit rigs have springs on forearms, head, ponytail and big hair:
they lag and settle by themselves after a stop. Start the next action slightly before the
previous one ends (fades overlap) so motion flows.

**Arcs.** Hands travel on arcs: `animation.arcs: 1` for `reach` moves.

**Reactions.** The listener is half the scene: `lookAt` the speaker, a small emotion change on the
key word, an `fx` on the surprise. React to the cause *after* it happens (≥ 0.1 s) unless the
character anticipates it.

**Staging.** Profile/three-quarter for action between characters, front for talking to the
audience, keep screen direction (who is left of whom) across cuts, keep a step between faces.

## A reaction beat, timed

```ts
const T = 5.0; // the noise off screen
{ at: T - 0.05, actor: "ana", action: "fx", type: "surprise" },
{ at: T,        actor: "ana", action: "lookAt", target: [1400, 360] },
{ at: T,        actor: "ana", action: "pose", control: "emotion", value: "scared", duration: 0.12 },
{ at: T + 0.05, actor: "ana", action: "pose", control: "view", value: "profile", duration: 0.25 },
{ at: T + 0.1,  actor: "ana", action: "play", clip: "scared", duration: 0.55, fadeIn: 0.08 },
{ at: T + 0.65, actor: "ana", action: "fx", type: "sweat" },
{ at: T + 0.75, actor: "ana", action: "walkTo", x: -350, clip: "scaredRun", speed: runSpeed },
```

## Dialogue gestures

Start the gesture slightly before the line it goes with (0.1–0.2 s). Use `talk` (loop) under
speech for small hands; save big clips (`present`, `pointUp`, `shrug`) for the stressed word. In a
staging the director adds talking hands and head nods (`life`) for you.

## A real freeze

For a comic hold that must not move at all — no idle, no blink — use the scene action
`{ "at": t, "actor": id, "action": "freeze", "duration": s }` (director: `{ do: "freeze", who,
until }`). It holds the drawing the actor has at `t`; everything else in the scene goes on.
