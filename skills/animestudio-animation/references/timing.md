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
