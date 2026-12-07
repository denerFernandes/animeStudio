# Shots, cuts and sequences

Read this when you turn a shot list into documents: where cuts go (inside a scene or between
scenes), the camera per shot, transitions, and continuity across cuts. Reference:
[FORMAT.md §3.5 Camera and §4 Sequence](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#4-sequence-document-sequencejson),
[AI_GUIDE.md Continuity](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md#continuity-staging-whole-episodes).

## Scene = location + continuous action; shot = camera set-up

Do **not** make one scene per storyboard shot. Make one scene per location and stretch of
continuous action, and cut inside it with the camera:

```jsonc
{ "at": 4.4, "action": "camera", "x": 640, "y": 500, "zoom": 2.3, "duration": 0 },  // cut to a close-up
{ "at": 5.6, "action": "camera", "x": 960, "y": 540, "zoom": 1,   "duration": 0 }   // cut back wide
```

Why: characters, props and vehicles keep their positions across the cut, so nobody jumps sides,
vanishes or reappears elsewhere. `toon debug` reports these cuts as `info` "jump" findings — that is
expected for a cut and harmless.

New scene when: the place changes, time jumps (later that day), or a shot is a different world
(title card, insert, flashback, end card).

## Camera per shot

| Shot | Scene camera |
|---|---|
| Wide / establishing | `x`, `y` at the set centre, `zoom` 1 |
| Medium / two-shot | `frame: ["a", "b"]`, `padding` 120–200 (keeps both in frame as they move); `on: "face"` for close two-shots |
| Close-up | `x`/`y` on the face, `zoom` 2–2.5; or `frame: ["a"], on: "face"` to follow a moving head |
| Tracking | `follow: "a"`, `lookAhead` 0.3, `deadZone` |
| Reveal | a slow move (`duration` ≥ 1, `sineInOut`) from what the character sees to what it hasn't seen |
| Accent | `punch` 0.1–0.2 on a reaction; `shake` on impacts; `handheld` 3–6 for life |

Prefer `frame` over hand-computed coordinates for two-shots. Keep moves slow (≥ 1 s); a cut is
`duration: 0`. Lines that matter get a shot where the mouth is readable.

## The sequence document

```json
{
  "format": "toon-sequence", "version": 1, "width": 1920, "height": 1080, "fps": 30,
  "scenes": { "title": "./title.scene.json", "street": "./street.scene.json" },
  "shots": [
    { "scene": "title" },
    { "scene": "street", "transition": { "type": "wipe", "duration": 0.4, "color": "#ffd166" } },
    { "scene": "street", "from": 1.0, "duration": 2.0, "muteSpeech": true }
  ]
}
```

Shot fields: `scene`, `from` (start inside the scene, default 0), `duration` (default the rest),
`transition` (into this shot: `cut`, `crossfade` — overlaps the shots by `duration` —, `fade`,
`iris` (`target`: an actor id), `wipe` (`direction`), `flash`; with `duration`, `color`),
`muteSpeech` (replays under other audio: recaps, songs), `speed` (negative = rewind; not 1 =
silent), `overlay: "vhs"`. Scene paths are relative to the sequence file. Each shot's audio plays on
the global timeline and is cut at the shot's end.

In-scene `transition` actions (`fade`, `iris`, `wipe`, `flash`; `mode` `out`/`in`/`outIn`) are for
the first and last beats of a scene: an iris closing on whoever has the last beat is the classic
cartoon ending.

## Editing rules that keep it readable

- **180° rule**: who stands left of whom never changes across a cut unless the audience sees
  them move. Keep travel direction consistent (left → right = going forward).
- **Cut on action or on a reaction**, not in the middle of a held pose; hold a shot ≥ 1 s (the
  director merges shots under 0.4 s; `check` flags blink-length shots and white flashes < 2 s apart).
- **Match the moment**: a cut back into a continuous scene uses the scene time that follows (no
  `from` gymnastics needed when the cut is a camera action inside the scene).
- **Objects keep their history**: a ball that rolled away stays where it stopped; vehicles drive
  through and leave; a held prop is grabbed from the first frame of the scene.
- **Time of day** is one `light` change (director `light` beat with a `mood`; in a hand scene,
  `light` actions / lighting tracks), never a different set.
- **Captions** belong to the screen: `fx caption`, or a `parallax: 0` prop, only while their line
  plays.
- **Recaps and songs** reuse footage: a shot with `from` + `duration` + `muteSpeech` shows any
  window of an earlier scene; pick windows where nobody speaks.

## Comedy cutting with the director

Comic timing is cuts and holds, not camera moves. In a staging:

- `camera: { cut: "hard" }` makes every framing a straight cut to a locked-off shot — measured once
  at the cut, it does not drift while a line is spoken. Moves stay moves (`follow`, `push-in`,
  `pull-out`, `reveal`, `crash`, `whip`).
- One shot at a time: a `camera` beat with `cut: true` and `lock: true` (`lock: 0.6` frames where
  the cast will be 0.6 s later — someone still walking to a mark).
- A reaction shot: `{ do: "camera", type: "reaction", who, duration }` cuts to a locked close-up and
  back to the shot before it.
- The beat of silence: `{ do: "freeze", who, until }` holds a character on one drawing. Put the
  punchline's picture on screen, freeze, wait at least 0.8 s, then cut.
