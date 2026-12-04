# Writing a script for animation

Read this when the user gives an idea (or a prose story) rather than a finished script, or when a
script exists but does not read as cartoon yet. Write the script **before** any JSON: the JSON is
only as good as the beats.

## The documents, in order

1. **Logline** — one sentence: who wants what, what goes wrong. "A guy tries three times to get
   his friend's attention; the third time he gets it — face down."
2. **Beat sheet** — 5–12 numbered beats, one action or reaction each, with an approximate length.
3. **Scene list** — one row per location/continuous stretch: place, time of day, who is there,
   which beats.
4. **Shot list** — one row per camera set-up: scene, start–end time, framing (wide / medium /
   two-shot / close), what happens, the line if any.
5. **Dialogue** — speaker, line, emotion, addressee, the word the gesture hits.

Keep them as comments at the top of the example file or in a plain table the user can edit; the
scene times then come from the shot list.

## Short-form vs episode

| | Short (5–60 s) | Episode (3–22 min) |
|---|---|---|
| Structure | Hook → escalation → payoff → button | Cold open, 2–3 acts, each with its own turn, tag |
| Locations | 1 (2 at most) | Several; a block per location stretch |
| Cast | 1–3 | Whole ensemble |
| Lines | 0–3, short | Dozens: use the director |
| Hook | Something happens in the first second (no establishing preamble) | The cold open's question |
| Tool | Hand-written scenes | `@anime-studio/director` staging |
| Vertical (9:16) | `width: 1080, height: 1920`; stack characters closer, frame faces larger | — |

A short ends on a **button**: a small extra beat after the payoff (stars over a head, an iris on
the loser, a last look to camera).

## Staging for 2D

- **Silhouette first**: the pose must read as a black shape. Profiles and three-quarter views
  (`profile` on kit rigs) read best; keep the front view for addressing the audience and the back
  (`away`, `back`) for "not noticing" or walking away.
- **One action per beat**, one centre of attention at a time. If two things happen, stagger them
  by ≥ 0.3 s so the eye can go from one to the other.
- **Clear screen direction**: entering left → right means going forward; keep it.
- **Leave room**: characters spaced by their head extents (snouts, hair, hats), not their feet;
  never nose to nose unless they hug or fight.
- **Front of the camera stays open**: around a table, seat people behind it facing the camera.

## Timing that reads (seconds, at 24–30 fps)

| Thing | Duration |
|---|---|
| A held reaction the audience must see | 0.8–1.5 |
| Anticipation before a fast move | 0.15–0.4 |
| A take (surprise) | 0.1 snap + 0.35 hold + 0.3 settle |
| Emotion change | 0.2–0.5 cross-fade, 0.05–0.3 before the line |
| Gesture | starts 0.1–0.2 before its word |
| Gap between lines | 0.2–0.4 (more before a punchline) |
| K.O. on the floor before `getUp` | ≥ 1.5 |
| Camera move | ≥ 1 (cuts are 0) |
| Title / caption on screen | ≥ 1.6 |

## Comic timing

- **Anticipation → action → reaction.** Show what is about to happen (the wind-up, the look at
  the banana skin), do it fast, then *hold on the reaction* — the laugh is in the reaction.
- **The rule of three.** Establish a pattern (1), confirm it (2), break it (3). The third beat is
  the joke; make the first two quick and alike.
- **Escalate** each repetition (a wave → both arms → a run) so the break lands harder.
- **The pause.** A beat of nothing (0.5–1 s) before the payoff or after a stupid line.
- **The double take**: glance, look away, snap back bigger (director `take` with `double: true`;
  by hand: `lookAt` away and back + `surprise` fx + a `pose` with `duration` 0.1).
- **Cut to the consequence**: skip the fall itself and cut to the character already on the floor
  — cheaper and often funnier.
- **Accent, don't decorate**: one `fx` per beat (`surprise`, `sweat`, `stars`, `exclaim`); a
  `shake` or `punch` only on impacts and punchlines.

## Checklist before writing JSON

- Can every beat be said as "X does Y" in one line? Does every beat have a reaction?
- Is the longest beat the payoff's reaction, not the set-up?
- Is every action in the vocabulary (actions.md, or the director's beats)? If the story needs a
  missing clip or prop, stage the nearest thing and list it (director `missing`), don't hack it.
- Does each spoken line have a speaker, addressee, emotion and length?
- Will the key frames read with the sound off? (Render a contact sheet and look.)
