# Director — staging whole episodes

`@anime-studio/director` turns a **staging** (what happens, written by a person or an AI) plus the
**timed lines** of the soundtrack and a **kit** (characters, sets, props) into a `toon-sequence`
with one continuous scene per block, the on-screen texts and a list of problems. It is generic:
nothing in it knows a particular series.

```ts
import { check, describeKit, direct } from "@anime-studio/director";

const issues = check(staging, lines, kit);              // validation + continuity + picture/motion checks
const strict = check(staging, lines, kit, { strict: true }); // the motion checks every frame (before a render)
const { sequence, scenes, overlays } = direct(staging, lines, kit);
const catalogue = describeKit(kit);                      // what a staging may use (for prompts; cast[id].wear lists the wardrobe)
```

`direct` and `check` are pure: they run in node and inside a Remotion bundle.

## Lines

The soundtrack, already timed (seconds), one entry per line:

```jsonc
{ "i": 25, "speaker": "Ana", "text": "Higher? Here it goes!", "s": 80.0, "e": 81.9,
  "words": [{ "w": "Higher?", "s": 80.0, "e": 80.5 }, …], "song": false }
```

`speaker` is a cast id, name or alias (case and accents ignored — `direct` and `check` resolve it
the same way), a narrator, `"sfx"`, or `"song"` / `song: true` (everybody present sings). Lip sync comes from the word timings; the last word lasts until `voiceEnd` (when
the voice really stops, measured from the line's audio) or, without it, until the line end minus
its usual trailing silence (0.22 s), because aligners tend to end drawn-out last words early.

A line may carry its own voice: `audio` (the line's audio file, starting at `s`) and `volume?`. The
scene then speaks it — the `say` of its speaker gets the `audio` (a plain `sound` when the speaker is
not in the block) — so `toon video` and everything else that plays the scenes' own audio has the
dialogue, and the scenes' looping sounds (an embedded music bed, below) duck under it.

## Kit

```ts
interface Kit {
  characters: Record<string, ToonDoc>;        // every rig: cast, vehicles, fixtures…
  cast: Record<string, { name; aliases?; scale; rig: RigInfo; speed?: { walk; run; fly? } }>;
  narrators?: string[];
  sets: Record<string, SetDef>;               // layers, ground {near, far?}, depthScale, marks, fixtures, furniture, bounds, lighting
  props: Record<string, { art(o: { color? }): string; radius: number; points?; gripFrom?; cord?; hang? }>;
  vehicles?: Record<string, { character: string; scale: number; speed? }>;   // drive-bys, vehicles that stop, vehicles to ride
  furniture?: Record<string, { character: string; scale: number }>;          // chairs, benches, sofas, beds
  sounds?: Record<string, string | { src; volume? }>;  // sound effects by event (see Sound)
}
```

**Speeds.** A cast member's `speed` (scene px/s at scale 1, times their `scale`) sets how fast they
walk, run and fly. Without one: walk 170, fly 360, and a run at the rig's own `run` clip's natural
speed — its `stride` per `duration`, the legs at the cadence they were drawn at (a kit run with
flights covers about two legs a cycle: a long-striding cartoon run, never played in slow motion) —
else 380 for a rig without a run clip with a stride.

**Hung props.** A prop kind with `hang: { point?: [x, y], length?, damping?, limit? }` (a lantern, a
bucket, a handbag, a bag of charcoal) is carried hanging from the hand and swings like a pendulum
(the scene's `grab … hang`, FORMAT §3.3): `point` is where the hand holds its art (default its
origin), `length` the string, `damping` and `limit` (degrees) how it swings. Whenever such a prop is
taken — `heldBy` as the block starts, `pick`, `give`, `take` — it is grabbed hanging (no `fit`), in
the far hand (`handB`) when the rig has that anchor and the hand is free, else the near one, so the
near hand stays free for gestures. While it is carried that arm is busy: the automatic gestures (front
gestures, the talking hands of a 2.5D rig) use the other arm, and on a 2D rig the carrying arm hangs
still at its rest (its IK chain held there; not while sitting, lying, riding or holding on to
someone), so the `talk` and walk clips swing the other one. A 2.5D rig turning round keeps it in the
same hand. `give` reaches out with the hand that holds it and the receiver takes it hanging (far hand
first); `hold` (a prop) raises it hanging from the near hand; hand in hand (`hold` of people), a hand
that holds someone's passes a hung prop to its other hand when that one is free.

**How a prop sits in the hand (2.5D rigs).** The grip is in the palm (the rig's `palm` / `palmB`
anchors), the fist drawn over the prop. The kind decides the carry: a flat two-sided prop
(`kit.props.<kind>.back`: the art seen from behind — a phone, a card) faces its holder, so the
camera sees its back (at rest edge-on beside the leg, held up tilted to the face); a long prop (a
`top` point further than 0.45 arm from the `grip`, or `carry: "down"`: a bat, an umbrella) hangs
down and forward from the hand and, held up, leans out clear of the face; anything else (a cup, a
bottle: `carry: "up"` forces it) is carried upright in front of the body on a raised forearm,
held against the clips like a tray. "Up" on a prop is its `top` point from its `grip`, else straight
up its art. A prop with `hang` hangs from its `hang.point`, default its `grip` point (a bag from
its handle).

**Trays and wheeled suitcases.** `kit.props.<kind>.tray` (`{ point?, reach?, drop?, hand? }`) is
something carried level on one hand: its `point` (default `grip`, the middle of its underside) sits
on the palm and it stays level whichever way the holder faces and whatever the body does; the arm is
held in front of the body (`reach` 0.5 and `drop` 0.6 arm lengths forward of and below the
shoulder), in the far hand unless `hand: "near"`. `kit.props.<kind>.pull` (`{ handle?, wheel?,
tilt? }`) is something pulled along the floor behind its holder: the hand takes its `handle` point
and the art leans (`tilt`, default 20°) so its `wheel` point rests on the floor behind the feet — more
when the case is too short for the hand to come down to it (a warning when it cannot reach at all).
Both hold the arm against the clips: a 2.5D rig's arm is posed in 3D and its bones' `clipMix` goes
to 0 (the walk no longer swings it), any other rig's arm is held on its `hand<side>` IK chain. A
`pick` takes them that way, `drop` stands the case where it is, and a holder turning round keeps
them in the same hand. `press` at a carried tray reaches the tray where it is held (taking a
candy from it).

`RigInfo` (hands, shoulders, arm lengths, back-view shoulders, extents, height) comes from
`rigInfo` / `cartoonInfo` in `@anime-studio/kit`: the extents and height are **measured from the
character as drawn** (its rest pose in the `profile` view, arms left out) unless the kit passes them,
so a big head, a hat's peak or a belly spaces characters as far apart as they are drawn — `pairGap`,
`holdGap`, the nose-to-nose check (`extent.front`) and the framing use them. Cast rigs are expected to follow the kit's bone names and
to have the clips `idle walk run talk sing dance wave point cheer laugh cry scared jump clap
present shrug turn hold walkDepth`, the controls `emotion`, `view` and a viseme control, and a
`hand` anchor (and `face`, the centre of the face as drawn from the front, for close-ups and front
gestures). Missing automatic clips are skipped; staged ones are reported. The kit's clips include
the fighting set `stance`, `power`, `punch` (the fist lands at 0.28 s) and the knock-down clips:
`knocked` (the limbs of a body thrown back, 0.85 s from the hit to the hips touching down) and
`down` (the K.O. lying pose, from the landing). A `hit` plays `knocked` once over the whole flight
(at the speed that lands it with the body, its last pose held) and `down` from the landing until
`getUp`; a `fall` (tripping, falling off a vehicle or someone's back) does the same over its shorter
fall when it lands on the back. Lying uses the engine's geometry (`lyingPose`, API.md), measured with
the cast's `RigInfo` (`hip`, `depth`, `height`).

**Wardrobe.** A character can carry every outfit and accessory in one rig, each shown or hidden by
a pose control (like `view`: poses that set `parts.<id>.opacity`), e.g. `outfit` {`tee`, `polo`,
`swim`} and `backpack` {`on`, `off`}. List them in the rig's `meta.wardrobe` (`["outfit",
"backpack"]`); without that list every pose control except `view` and `emotion` counts as wardrobe.
`wardrobeOf(doc)` returns `{ control: [poses] }`.

## Staging

```jsonc
{ "animation": { "twos": true, "holds": 0.5, "smear": 0.8, "boil": 0.6, "anticipation": 1, "life": 1, "arcs": 1 }, "blocks": [ … ] }
```

`animation` is the cartoon timing of the characters (the scene's `animation`, FORMAT §3.8): `twos`
draws them on twos (or every `n` frames) under a smooth camera, `holds` keeps held poses alive with
a subtle drift. A block's own `animation` overrides it; a cast entry, a block vehicle or a set
fixture may say `twos` for itself (`false`: a clock's hand on ones). Vehicles, furniture and
fixtures never drift. The motion checks compare drawings, not frames, for who is on twos.

`anticipation` (0..1, default 0: off) stages the classic anticipation and settle for every
character, scaled by its value. **Walks and runs** (`walk`, `run`, `enter`, `exit`, the walks
over of `pick`, `sit`, `give`…, `cross`, a `hit`'s dash; not vehicles, nor fixtures) lean the
whole body from the feet: 3° back 0.18 s before setting off, into the move over the first 0.25 s
(5°, 7.5° running), held while going, 2.5° past upright the other way on arrival (0.15 s) and
upright again (0.3 s). Walks one after the other keep leaning. No lean while sitting, lying,
riding, carried or flying, nor over a fall, a flight or anything else turning the body; something
that holds the body right after the arrival (sitting down, lying, a fall) gets them upright before
it, without the overshoot. **Landings** (a `fly` touching down, coming in from the top, a `fall`,
a `hit`'s target hitting the ground) squash about the feet whenever the option is on (its value
switches them, it does not soften them): 12% wider and shorter at the touch (0.06 s), 3% narrower
and 4% taller at 0.16 s, back at 0.3 s; thrown down lying the body flattens across, the back kept
on the ground. **Limb moves** of 0.25 s or more eased in and out and not taken over within 0.1 s
overshoot and settle (`backOut`) from `anticipation` 0.5 (below it they keep their ease); the 3D
arm arcs of 2.5D rigs (already timed with in-betweens), moves eased into a contact (sitting, hands
on the knees, hiding) and short holds are left as they are. Gesture clips are never changed (the
kit's `fluid()` builds anticipation into them). `anticipation` is staged by the director and never
reaches the scene's `animation`.

`life` (0..1, default 0: off) puts life in the eyes and the head of every character, scaled by its
value. **Blinks on turns**: every head turn — a `face` (a flip, or a turn through the in-between
drawings), a new `view`, a new gaze target (a `look`, or the automatic look at a speaker) — closes
the eyes for 3 frames from a frame before the turn (on twos, two drawings: `max(3 frames, 2 ×
twos)`), then lets them go (`set … null`): the emotion's eyes come back by themselves. Changes
less than 0.35 s apart are one turn (one blink). The eyes are the switch part the rig's `blink`
behaviour closes (else a part `eyes`), when it has a `closed` variant; no blink while asleep or
dead (`sleep` / `dead` emotion), hidden, or during a `take`. The rig's own blinks (its `blink`
behaviour) run on the film's clock too — each scene carries its `clock`, so they do not start
again at every cut — and one that would fall within 0.6 s of a turn's blink is left out: never
two blinks in a row. **Saccades**: listening or idle (not
speaking, not walking), the gaze darts every 1.4–2.6 s (seeded by the character, on the film's clock: the
same in every render, and the same rhythm in a wordless staging as under dialogue): the `pupils` bone moves ±2 px × `life` sideways for 0.12 s and back — on top
of the `look` control, which keeps tracking its target (rigs without a `pupils` bone get none).
**Head accents**: on each spoken line with word timings the head nods on the stressed words — the
longest word of each clause (clauses end at `, . ! ? … ; :`) and the last word — +3° × `life` over
0.08 s and back over 0.16 s, on top of whatever the head is doing (none closer than 0.35 s to the
previous one; only rigs with a `head` bone; not lying, asleep, during a `take` or over another move
of the head). `life` is staged by the director and never reaches the scene's `animation`.

`arcs` (0..1, default 0: off): IK moves travel along arcs instead of straight lines. The scene's
`reach` blends do it (FORMAT §3.8: `arcs` goes on to the scene's `animation`); in the director, a
move of a chain's target set on both axes at once (`ik.<id>.x` and `.y`, same moment and duration,
eased) gets a key halfway, pushed across the chord by `arcs × 0.3 × |chord|`, away from the chain's
root (the shoulder from the cast's `rig.shoulder` for `handF` / `handB`, else the chain's first
joint; unknown or on the chord's line: upwards), the two halves meeting at the midpoint at the
move's speed. The 3D arm arcs of 2.5D rigs are already arcs and are left alone; a move taking over
another under way, or taken over before it arrives, stays straight.

`camera: { style }` (`"dynamic"` default, or `"conversation"`) says what the camera does where no
`camera` beat says otherwise. `dynamic` is the block's `camera` and the beats only. `conversation`
keeps a stable framing of the people in the exchange — whoever spoke in the last 8 s plus the one
addressed (by name, else the nearest listener) — and never cuts per line. For one person it is a
medium shot; for two or more it is the core `frame` rig on their faces (`on: "face"`, padding 150
for two, 200 for more, `maxZoom` 2.4 for two, 1.4 for more), opening (`minZoom` 0.8 of the wide shot)
until every head is inside the picture, in any aspect ratio (`kit.width` × `kit.height`: a vertical
1080×1920 short too). When they stand too far apart for that (the fit zoom, estimated from their
posed `face` anchors, would fall below 0.8), the camera follows whoever speaks at the wide shot's
scale, the speaker's face 30% in from the side away from the listener so the listener's side stays
open, cutting when the speaker changes — not on every line. It re-frames only when those people
change (someone joins or drops out, comes in or leaves the picture), looking again every 12 s at
most; a small move blends (1.2 s), a big one cuts. Explicit `camera` beats win (and a block's own
`camera`, and `cross`): a momentary beat (`crash`, `whip`, a camera `shake`) hands the picture back
to the conversation framing 2.5 s after the beat, or at its `until` / `duration` when given (the
hand-back is a cut); every other beat (`close`, `medium`, `two-shot`, `group`, `wide`, `follow`,
`reveal`, `push-in` / `pull-out`) holds until the people in the exchange change, its `until` /
`duration` ends, or 12 s. A `two-shot` beat never cuts one of the two: it opens down to the wide
shot's scale when they stand apart.

```jsonc
{ "camera": { "style": "conversation" }, "blocks": [ … ] }
```

**Hard cuts** (`camera: { cut: "hard" }`, with or without the conversation style): comedy cutting.
Every framing — a block's `camera`, a `camera` beat, the conversation camera's re-framings — is a
straight cut (no blend) to a **locked-off** shot: the framing is measured once, at the cut, and
does not move while the cast acts, talks and bobs inside it (no drift during a line). The shots
that are moves by nature stay moves (`follow`, `push-in`, `pull-out`, `reveal`, `cross`, `crash`,
`whip`, `shake`). One shot can say it for itself on a `camera` beat: `cut: true` (a hard cut into
it), `lock: true` (locked off; `lock: 0.6` measures the framing that many seconds after the cut —
someone still walking to their mark is framed where they will be), and `cut: false` / `lock: false`
take a shot out of a hard-cut staging.

Times are always **relative to a line**: `{ "line": 25 }` (its start), `{ "line": 25, "word":
"goes" }`, `{ "line": 25, "end": true }`, plus an optional `offset` (s). A line that does not exist
is an error on that beat (the rest of the block is still staged); a `word` the line does not have
(or a line without word timings) is a warning and the moment falls on the line's start (or end). Places are **set marks**
(`"kerb"`, `{ "mark": "kerb", "dx": -300 }`) or **someone** (`{ "near": "ana", "side": "left" }`),
never coordinates.

```jsonc
{
  "blocks": [
    {
      "id": "street", "set": "street", "from": 16, "to": 85,      // lines [from, to)
      "cast": [                                                  // left → right
        { "id": "grandma", "at": "start", "facing": "right", "wear": { "outfit": "coat" } },
        { "id": "ana", "at": "start" },
        { "id": "max", "enter": { "line": 20, "from": "left", "run": true } }
      ],
      "props": [{ "id": "ball", "kind": "ball", "color": "#e8414f", "heldBy": "ana" }],
      "camera": { "type": "follow", "who": "ana" },
      "beats": [
        { "line": 21, "do": "dribble", "who": "ana", "prop": "ball", "until": { "line": 25, "word": "goes" } },
        { "line": 25, "word": "goes", "do": "throw", "who": "ana", "prop": "ball" },
        { "line": 26, "do": "roll", "prop": "ball", "to": "flowers", "until": { "line": 33, "end": true } }
      ]
    }
  ],
  "cuts": [{ "line": 95, "replay": { "block": "street", "line": 36 }, "transition": "flash" }],
  "texts": [{ "line": 63, "text": "Red means wait" }]
}
```

A prop is drawn in front of the cast (`z` 3 against 2), and with its holder in a hand. One lying on the
floor where somebody lies down or falls goes under them — a book would cut across the sleeper — and
stays there until it is picked up; one dropped, thrown or rolled there while they lie is on this side.

A block's prop may be tied by a cord: `{ "id": "fone", "kind": "fone", "heldBy": "neide", "cord": { "from": "box" } }`
— from a set mark (or a scene point `[x, y]`) to the kind's `cord` point (`point` to name another);
how it looks comes from the kind (`kit.props.<kind>.cord`: `length`, `coils`, `radius`, `width`,
`color`): a phone's coiled cord stretching and sagging as she moves.

### Beats (`do`)

| Action | Fields | Effect |
|---|---|---|
| `walk`, `run` | `who`, `to`, `until?` | Walk/run to a place (speed from the cast — a run without one at the rig's run clip's natural speed, see Speeds — or over `until`). A rig drawn at in-between angles (`meta.views.order`) setting off the other way turns through them (towards the camera and round), never flipped at once; a `run` is drawn in the rig's travel view (`meta.views.travel`: side-on, the face still showing), turning back to its own view on arrival. With `animation.anticipation` the body leans back before setting off, into the walk (more for a run) and past upright on arrival (see Staging). Several going to the same place at the same moment (one beat with a list, or separate beats) stand side by side around it, keeping their left → right order; `near` stops beside someone, never on top |
| `enter` | `who`, `from` (`left`, `right`, `top`, or the id of something they are inside), `run?`, `fly?`, `to?`, `door?` | Same as `enter` on the cast entry (the beat's moment, `word`, `end` and `offset` included): comes in from off screen (invisible until then, whatever the camera frames); from the top drops in and lands, `fly: true` comes through the air. **Out of something** (`from`: a fixture, a piece of furniture or a vehicle that stands in the block): its door opens on the beat's moment, they appear in the doorway and walk to `to` (default: their cast mark, or where they stood before going in) — see [Doors](#doors). Someone's first `enter` is their entrance (out of the picture until then) unless they `exit` before it; an `enter` after an `exit` comes in again, to `to` (default: where they stood before leaving) |
| `exit` | `who`, `to` (`left`/`right`) or `through` (the id of something with a door), `run?`, `until?`, `door?` | Leaves the frame, at the cast's walk (or run) speed. With `through` they go **into something** that stands in the block instead (a fixture, a piece of furniture, a vehicle): they walk to its doorway (setting off on the beat's moment; with `until`, there by then), step in and are gone — nothing of them is drawn, shoes, shadow and what they hold included — until an `enter` `from` it. See [Doors](#doors) |
| `face` | `who`, `direction` | Turns around (with `animation.life` the eyes blink on the turn). A rig drawn at in-between angles turns through them towards the camera (or away from it, seen from behind), flips while symmetric and turns back — a hand-drawn turn instead of a flip |
| `look` | `who`, `target` (id, prop, mark, `null`) | Gaze (with `animation.life` a new target makes the eyes blink) |
| `emotion` | `who`, `value` | Emotion pose (every `cartoonCharacter` has `gape`, a shocked face: eyes wide, brows up, the mouth a tall O inside the face on a jaw dropped a little — no teeth, no corner turned up; the jaw that drops to swallow something, a scream or a big yawn is the rig's `jaw` control, `{ gape: 1 }` to `{ gape: 2 }`; do not stack a `say` on it) |
| `wear` | `who`, `wear` (`{ control: pose }`), or `control` + `value` | Changes outfit/accessories instantly (takes the backpack off on arriving home…). The starting wardrobe of a block goes in its cast entry: `"wear": { "outfit": "swim" }`. Every block starts from the rig's defaults plus its own `wear` |
| `gesture` | `who`, `clip`, `until?` | A clip (looped until `until`, else once — one wave, one shrug — whether or not the clip loops by itself). From the front, `facepalm`, `despair`, `think`, `cover`, `excited` and `shout` are hand positions on the posed face (IK), and the hands come back where they were (on a table…) afterwards |
| `hands` | `who`, `on` (a fixture or furniture with a `top` anchor) | Forearms on the table: both hands on its top |
| `sound` | `name` (a kit sound) or `src`, `volume?` | A sound effect at that moment. `volume` scales the kit sound's own volume (`kit.sounds.<name>.volume`) |
| `freeze` | `who`, `until?` / `duration?` (1.5 s) | A hold: they stay on the drawing they have at that moment — no idle, no blink, no breathing, no settling — until `until`. With a locked-off shot it is the comic beat of silence before the punchline |
| `give` | `who` (giver), `to`, `prop` | Walks over if needed, both reach out, the prop changes hands between them |
| `highFive` | `who` (two) | They step close, the near hands meet above between them: a slap and a sparkle (`clap` sound) |
| `hug` | `who` (two), `until?` | Close together, arms around each other's back, joy and hearts (`hug` sound) |
| `carry` | `who` (carrier), `target`, `until?` | Piggyback: the target runs over and climbs on the carrier's back (arms around the neck, legs held by the carrier's hands), carried along until set down beside them |
| `hide` | `who`, `behind` (a fixture, furniture, vehicle or cast member), `until?` | Hides on purpose: walks behind it if needed and is drawn under it; behind something lower than the head (a table, a bush, a car) crouches — hips down with the feet on the floor, back bent forward, arms folded — until the head is below its top, keeping the hips above its lower edge (under a tablecloth only the feet show); stands up at `until` |
| `use` | `who`, `prop` (held), `at` (`{ propPoint: anchor }`, one or two; the second may be an angle), `until?`, `hands?` | With `hands: false` the prop hangs on the body with no hand (a cigarette on the lips: `at: { tip: "mouth", ponta: 22 }`) until `take`n. On a 2.5D rig an angle from a point of the head (degrees down from straight ahead) becomes a 3D direction seen from the head's angle: the prop turns and foreshortens with the head. Otherwise it fits the held prop to the body: its first contact point on the first anchor, turned so the second points at the second anchor (a phone `{ ear: "ear", mouth: "mouth" }`), following the head every frame; the hand holds it by its `grip` point, the forearm coming from `kit.props.<kind>.gripFrom` (degrees in the holder's frame, default 70: below and a little forward, the elbow down). The prop kind declares its points (`kit.props.<kind>.points`). The `phone`, `smoke` and `drink` gestures do it by themselves when the held prop has the points (`ear`/`mouth`, `tip`, `lip`/`bottom`) and the rig the anchors (`ear`, `mouth`, `top`) |
| `peek` | `who` (hiding), `until?` | Peeks out and back (default 1.2 s): from a crouch the back straightens and the head pops up over the top, then ducks back into the same crouch (not when the hide's `until` has passed by then: they stay up); behind something taller it slides out past the edge |
| `hit` | `who` (attacker), `target`, `ko?` | A punch: the attacker dashes in (speed lines) and punches (`punch` clip); impact frames, a burst, a jolt; the target — knocked off a seat, a bed, the ground or whatever they ride first — is thrown back spinning and lands on the back inside the set, dizzy — its limbs flung in the air (`knocked`, held until the landing) and lying in the K.O. pose (`down`) until `getUp` — with `ko`, a "K.O." caption, the `dead` (else `sleep`) emotion and a ghost floating up. With `animation.anticipation` the target squashes flat on landing and the attacker's dash leans like a run |
| `fx` | `type`, `who`, `prop` (following it), or `at` (a mark — at its `y` when it has one, else in the air above the ground — or a scene point `[x, y]`), `scale?` | Cartoon effect |
| `view` | `who`, `value` (`profile`/`front`/`back`, or any view the rig draws) | Front = looking at the camera (gaze cleared). A view the rig does not draw is a warning and the current one stays. With `animation.life` the eyes blink on the turn. A rig drawn at in-between angles (`meta.views.order`) turns through every drawing in between, one every two frames |
| (2.5D rigs) | | The `phone`, `smoke` and `drink` gestures with a held prop bring the near hand up in 3D to the ear or the mouth (no 2D clip: its arm swing would go round the front), the 2D reach only placing the grip. The wrist goes under the prop's `grip` point by the wrist-to-palm length, so the middle of the closed hand is round the grip while the prop is at the head; the arm is not moved off the face meanwhile (FORMAT 2.6b) |
| `cradle` | `who` (the adult), `target` (a baby: a small rig), `until?` | Holds the little one in both arms in front of the belly (arms reached in 3D; the baby sits on them, drawn in front while held: its `z` is a stepped track, back to its own after), until `until`, then puts them down |
| `take` | `who`, `prop` (hung on `who` by `use … hands: false`) | 2.5D rigs: the near hand goes to where it hangs (the mouth: `rig3d.points`), takes it by its `grip` (else a third of the way along it) and brings it in front of the chest (`points.chest`), standing up between the fingers — the arm reached in 3D, so it never crosses the body, sitting (sofa, floor) or standing |
| `take` (no `prop`) | `who`, `target?` (someone, a prop or a mark), `double?` | A take: anticipation — the body squashes 4% and leans 3° away from the target over 0.12 s, the eyes shut — then the reaction on the moment — the eyes `wide` (else `open`), the body stretched 6% up (4% thinner) and leaning 4° towards it over 0.08 s, the gaze snapping to it, the `surprised` emotion (if the rig has it, kept afterwards) — held 0.35 s and settled over 0.3 s, the eyes let go to the emotion's. `double: true`: a glance at the target on the moment, the gaze back away 0.25 s later (to what a beat last had them look at, else ahead), and the full take 0.2 s after that, 1.4× bigger. Sized by `animation.anticipation` (default 1). The body part is skipped while something else turns, holds or scales the body (sitting, riding, lying, a fall, a landing); a walk under way does not lean over it. An unknown target is an error (the take still happens, looking nowhere) |
| `hold` | `who`, `prop`, `until?` | With a prop: held up in front of the chest (taken from the body first if it hangs there) until `until`, then the arm goes back to where it rests. In the near hand — or the far one when the near one carries a tray or pulls a suitcase. A tray (`kit.props.<kind>.tray`) is **offered** instead: the arm that carries it stretches out towards whoever is in front, and comes back at `until` |
| `putBack` | `who`, `prop` | The prop back where it hung (the same fit as its `use … hands: false`), the hand lets go and the arm goes back to rest (the knees, the floor behind, hanging) |
| `hold` / `release` | `who` (left → right), `arms?` (`"linked"`) | On 2.5D rigs (`rig3d`) they stand **side by side**: the taller one farther from the camera (a little up the picture and behind), the hands joined between them — the nearer one's far hand reaches the farther one's near hand; with `arms: "linked"` they go arm in arm (the farther one bends the arm, the nearer one's hand goes through it to the elbow). The row then `walk`s, `run`s and `exit`s as one, at the slowest one's pace; when the direction reverses the farther ones step ahead first. `release` frees the arms and puts everyone back on the ground line (send them apart afterwards: they stand close). On flat rigs, hand in hand along the picture: they step to holding distance (heads side by side, each arm scaled by its own character; as the block opens, with no time to step, they start there) and the hands meet between them; held objects change hands. Holding someone already hand in hand with another extends the chain (everyone steps together). On `release` they step back to their usual spacing — whoever held the hand of someone released lets go of that hand too (keeping any other), and the holding clip ends there |
| `cross` | `who`, `to` (mark), `until` | Cross to the far ground: back view (a rig without a `back` drawing — `humanClassic` — keeps its profile), hand in hand, foreshortened walk, smaller with depth, the camera closing in on `to` as they go |
| `pick`, `drop` | `who`, `prop` | Walks to the prop if needed (at the cast's speed, beforehand when the block has the time; else from its start, taking it on arrival) and takes it / puts it down in front, the way they face. A prop at rest — dropped, rolled, thrown, or where the block put it — stays exactly there, as large and turned as it stopped, until a beat takes or moves it |
| `throw` | `who`, `prop`, `to?` | Throws it up; it lands in front (or at `to`) |
| `roll` | `prop`, `to`, `until` | Rolls with small bounces from where it lies; reaches the far ground if `to` is there (and comes back from it), drawn behind everyone from when it leaves until it is back. Picked up on the way, it stops there |
| `dribble` | `who`, `prop`, `until` | Bounces the prop in sync with the hand of the `dribble` clip |
| `vehicle` | `kind`, `lane` (`near`/`far`), `color`, `dir?`, `id?`, `stop?` (a place), `until?`, `from?` (a place), `duration?` | Drives through and leaves (invisible before and after); ids are `<kind><n>` unless `id` names it. Lanes are the set marks `nearLane` / `farLane` (their `y`), else just above the near ground, and for the far lane the far ground (`ground.far`, smaller by `depthScale`). With `stop` it **pulls in** on the beat's moment, brakes and stands at that place — to the end of the block, or until `until`, when it pulls away and leaves. With `from` it **stands there** from the block's first frame (the block after a cut) and pulls away on the beat's moment. `duration`: how long the pull-in takes (with `from`, the pull-away). See [Vehicles that stop](#vehicles-that-stop) |
| `fixture` | `id`, `value`, `done?` | Changes a fixture. When its rig has a clip named `value` (`open`, `close`, `slide`…) the clip plays once from that moment and holds its last pose to the end of the block. A later clip of that fixture goes on from there: it takes over what it animates over 0.15 s, straight from the held pose (never through the set's looping `clip`), and what it does not animate stays as the earlier clip left it — `open`, then `close`; `raise`, then `flash`. `done: true`: the clip is over already — its last pose at once, with no motion (doors that are open when the block starts, after a cut). Any other value sets its channel (traffic light `red`/`green`). `id` may also be a vehicle named by its `vehicle` beat or a piece of furniture: its clips play the same way |
| `press` | `who`, `at` (a fixture id, `"<fixture>.<anchor>"`, a furniture id or a prop id), `value?`, `hand?` (`"F"` / `"B"`), `until?` | Presses something (a doorbell, a lift button, an intercom, a switch): reaches the anchor named (`"bell.high"`), else its `press`, else `button`, else `top` anchor (else the top of its drawing); a prop's `grip` (else first) point. **The hand** is a free one once they face the point: the near one, else the far one — a hand is not free when it holds a prop (a hung one too), holds someone's hand, or a beat moves that arm within 0.6 s before to 0.5 s after the beat; a 2.5D rig that turns round to face the point keeps its props in the same hand (the other side of the drawing) and the hand is chosen after that swap; both taken: the near one presses (a warning); `hand` overrides. A hung prop in the other hand keeps hanging. **Where they stand** comes from the cast's rig: the shoulder (`rig.shoulder` at their scale, over the ground) ends a horizontal `d` from the point with `hypot(d, Δy) ≤ 0.9 × armLength`, i.e. `d = min(√((0.9·L)² − Δy²), 0.7·L)`, on the side they come from; already within that reach, they do not walk, they only turn to it; a point higher than the arm reaches even straight up: they stand close (`d = 0.25 × L`) and reach up as far as they can (a warning). The approach walk faces the way they go and turns to the point on arrival; 2.5D rigs reach in 3D (the fist stays on the forearm). The hand pushes in (0.12 s), holds (0.1 s, or until `until`), comes back (0.2 s) and lets go, the arm back to rest. The press lands on the beat's moment (the hand on its way before it; after the walk when there is no time). With `value`, the fixture beat fires at the press (a doorbell lighting up). An unknown target or anchor is an error (with the closest match) |
| `camera` | `type` (`wide`, `group`, `medium` (from the top of the heads to just below the knees of the seated, or the thighs of the standing — use it after the `sit`), `two-shot`, `close`, `crash`, `whip`, `follow`, `reveal`, `reaction`), `who?`, `mark?`, `cut?`, `lock?` | Camera rig from that moment. `reaction` is a reaction shot: a hard cut to a locked close-up of `who` for `duration` (default 1.5 s), then a hard cut back to the shot before it. `cut: true` cuts into the shot without a blend and `lock` locks it off (see Hard cuts). `close` and `two-shot` frame the faces (the posed `face` anchor, else `head`: they follow someone sitting or leaning); `crash` snaps in on a face with a jolt and focus lines; `whip` swings fast to a face with speed lines (both then keep the face framed smoothly, not shaking with the head). `follow` of someone travels with them, the lead room in front of them — the way they are going, else the way they face; `follow` of an object (a prop, a vehicle, a fixture) frames it with the cast (`close`, `two-shot`… on a prop frame the prop); `reveal` pans towards a mark without losing the cast. With nobody present, a shot with a `mark` stays on the mark (`medium`, `close`… tighter on it; `push-in` / `pull-out` glide there over `until`). `push-in` moves slowly in from the current framing to `to` (default `medium`, or `close`) on `who`, `pull-out` slowly out from a close-up to `to` (default `wide`), both over `until` (or `duration`, default 4 s); `shake` jolts the camera (`amount`, `duration`) |
| `light` | `mood` (`morning`, `day`, `afternoon`, `evening`, `night`) or `channel` + `value`, `until?` | Lighting change; fixtures that show the time of day follow it |
| `mount` / `dismount` | `who`, `vehicle` (a block vehicle) | Gets on (walks to it, sits on the seat, feet on the pedals, hands on the handlebar) / gets off and stands beside it |
| `ride` | `who`, `to`, `until?`, `vehicle?`, `wobble?` (0..1) | Rides to a place (mounts first if needed; `vehicle` defaults to the last one ridden). Pedals turn in step with the ground (`drive` clip `stride`). `wobble` rocks it like a beginner |
| `fall` | `who`, `side?` (`back` default, `front`) | Riding: the vehicle tips and lies on its side, the rider is thrown clear and lands on the back (or face down). Carried on someone's back: slips off and lands behind the carrier. Standing: trips and falls. On the back, the limbs fly (`knocked`) and lie in the K.O. pose (`down`) when the rig has those clips. Stars over the head; until `getUp`. With `animation.anticipation` the body squashes flat on hitting the ground and settles. Riding or mounting a vehicle while carried is an error (set them down first: `carry … until`) |
| `sit` | `who`, `on?` (furniture id, set mark with `seat`, or `"ground"`), `view?` (`"front"`), `legs?` (on the ground: `"straight"` / `"hug"`), `hands?` (`"knees"` / `"lap"`) | Walks there if needed and sits: hips on the seat, feet on the floor (dangling when the seat is too high), knees up on the ground. A 2.5D rig (`rig3d`, e.g. `cartoonCharacter`) sits in 3D — thighs forward (knees up on a low seat), shins down, the body a little back, facing the way the seat is turned, hands resting on the thighs with the elbows bent (default), out on the knees (`hands: "knees"`) or in the lap (`"lap"`) — the arms reached in 3D (`reach3d`), so the hands land there whatever the build; on a low seat the knees rise a little and the shins slope forward to the floor (feet out, not knees up); on the floor (`on: "ground"`) `legs` is `"straight"` (legs out in front, toes up, leaning back on the hands) or `"hug"` (knees up, arms around the shins, hands clasped in front), each knee a little out, away from the body's middle (found on the rig's own 3D build, whatever its channel signs) — and is drawn from the view nearest to the seat's angle (`meta.seat.yaw`); getting up undoes the pose. For other rigs, a seat drawn for a room camera chooses the view by itself: facing the camera (under 15°) `front`, turned (under 60°) `half` (three-quarter, towards the side it is turned to), else the profile sit. `view: "front"` sits facing the audience (sofa in front of the TV, school desk): thighs foreshortened towards the camera, shins hanging; a rig with a `seat` pose control and drawn knees (`meta.sitFront.knees`) shows its seated drawing (the hips on the cushion, the thighs, the knees, a skirt over them): the shins hang straight from the drawn knees to the floor, the body sinks `meta.sitFront.sink` into the cushion, the hands rest on the knees (`hands: "knees"`, default) or in the lap (`"lap"`). Without a drawing, `meta.sitFront: { thigh, spread }` says how much of the squashed thigh shows (default 0.4) and how far apart the knees and feet are (default 1). The next one on the same furniture takes `seat2`, `seat3`… (seats are given in the order the beats sit: someone still walking over to `seat` keeps it); on a set seat they sit side by side. **Crossed legs are not supported**: `legs: "crossed"` gives a warning and the character sits with the legs apart |
| `lie` | `who`, `on?` (furniture id, set mark with `seat` and `lie`, or `"ground"`), `view?` | Lies face up, head towards the back of the furniture (on its `pillow`); the ground shadow hides. A flat (2D) rig seen in profile turns to the front as it goes down, if it draws that view, and back as it gets up: `view` picks another one to lie in (`"profile"`: stays side-on). A rig with a `lie` clip (four-legged animals) plays it instead, side-on, and holds its last pose until `getUp`. A 2.5D rig lies down in two moves (about 1.1 s on a bed, 1.35 s on the ground): it sits down where its hips will rest — on the ground a squat, the feet planted and the legs then out along the floor; on a bed the legs swing up onto it — then lies back, the torso turning round the hips. Leave room behind: the head lands about a body length behind where they stood. **Whoever sits on that place already lies down from their seat**, without standing up first (on the ground and on a set seat the hips stay where they are, the legs go out along it, and `getUp` stands them where they sat). Without `on`: where they sit or lie already (when it is a place to lie on), else the ground |
| `sleep` | `who`, `on?`, `view?` (as `lie`; the clip is `sleep`, else `lie`) | Lies down (or tucks in) — from their seat when they sit there — with the eyes closed (`sleep` emotion) and Zzz floating up, from when the eyes are shut until `getUp` |
| `quiet` | `who` (asleep), `until?` / `duration?` | The snoring stops: no Zzz until `until` — else until they wake — and they rise again right then. The last ones before it fade out in time. For the silence in which everybody holds their breath: put it where the snore sound stops |
| `fly` (a prop) | `prop`, `path` (places: `[x, y]` scene points, marks, `offLeft` / `offRight`) or `to`, `until?`, `bob?` (px), `sway?` (degrees), `hang?` | The prop flies along the path (from `at` to `until`, else at its own speed), bobbing and swaying; `hang`: on a string going up out of the picture (a cheap flying saucer). `look` can follow it |
| `snap` | `prop` | Its cord or string snaps: the far part springs back and is gone |
| `dropOn` | `prop`, `who` | The prop falls onto `who`'s head and stays there (the `top` anchor, following the head): stars, a jolt of the camera, the `bonk` sound |
| `fly` | `who`, `to` (a place, `"offLeft"`, `"offRight"` or `"up"`), `until?` | Crouches, takes off and flies one smooth arc (speed and height change continuously, the body pitching with the climb and the descent) with the wings beating (`fly` clip, else `flap`), lands softly with a little squash; flying away speeds up out of the frame. The shadow stays on the ground, smaller and fainter the higher they are. Only rigs with `meta.canFly` or a `fly` clip. With `animation.anticipation` the landing squashes and settles |
| `getUp` | `who` | Stands back up (from a seat, a bed, the ground or a fall). From furniture each one stands in front of their own seat (facing the camera: right where they sat); a 2.5D rig rises off a side-on seat over its feet (legs solved along the way) and gets up from lying the way it lay down, in reverse: sits up, then stands where it stood. Tucked in on furniture, it hops off still tucked in and comes out on the floor. Walking while sitting or lying stands up first automatically |

### Light moods

`light` beats with a `mood` (`morning`, `day`, `afternoon`, `evening`, `night`) change the colour
grade and the ambient darkness, and the set follows: a **layer** with `moods: [...]` shows only in
those moods (a night sky with the moon and stars, a sunset), cross-fading with the light; a
**fixture** with `moods` likewise (a moon, twinkling stars with a `loop` clip); a **light** in the
set's `lighting.lights` with `moods` is lit only then (street lamps at night, the sun by day); and
time-of-day fixtures change (below). A block starts in `Block.mood`, else `SetDef.mood`, else `day`
(a light beat right at its start counts as its mood, without a transition).

### Set layers in depth

A set's `layers` are `{ id, art, parallax?, z? }`, drawn in their order behind everything (`z`
default −10). A layer with a `z` takes its place among what the director puts on the stage — the
cast at 2, props at 3 (4 in a hand), furniture and a block's vehicles at 1.9, a drive-by vehicle at
1 (near lane) or 0.3 (far lane), a fixture at its own `z` (default 0): a shelter's glass at 2.5 in
front of who waits under it, a road at 0.2 under the far lane's traffic and over the skyline.

### Set fixtures

Scenery rigs always in the set (`SetDef.fixtures`: traffic lights, a clock on a tower, a weather
vane): `{ id, character, mark, y?, scale?, z?, flip?, channel?, value?, parallax?, clip?, moods? }`. `value`
sets a part (or `channel`) from the start and the `fixture` beat changes it; `parallax` puts it at
the depth of the layer it belongs to (it moves with that layer); `clip` (default the rig's `loop`
clip) loops from the start (a second hand, a windmill). A fixture whose rig has `meta.timeOfDay`
(`true`, or `{ values: { mood: value } }`) **follows the light**: on a `light` beat with a mood its
channel takes the value for that mood (`values`, else the variant named like the mood; `day` also
finds `noon`) — a clock, a sun/moon dial, shop lights. A `fixture` beat whose value is a clip of the
rig (`open`, `close`) plays it once and holds its end (see the beats table); `describeKit` lists those
clips per fixture (`sets[id].fixtureClips`) next to its values (`sets[id].fixtures`).

### Doors

Someone goes **into** something that stands in the block — a fixture (a cabin, a house front, a
lift), a piece of furniture (a wardrobe) or a vehicle (a bus named by its `vehicle` beat) — with
`exit … through`, and comes **out** of it with `enter … from`:

```jsonc
"cast": [{ "id": "gus", "at": "aside", "inside": "wc" }, { "id": "ida", "at": "queue" }],
"beats": [
  { "line": 3, "offset": 1.2, "do": "enter", "who": "gus", "from": "wc" },    // the door opens, he steps out, to his mark
  { "line": 3, "offset": 2.3, "do": "exit", "who": "ida", "through": "wc" }   // she walks to the doorway and goes in
]
```

- **The doorway** is the rig's `door` anchor (its x; without one, the thing's middle), where the
  thing stands. Of something still on the move — a bus pulling in — it is where it comes to a
  halt: whoever sets off for it meanwhile walks up to that place and gets on once it stands, and
  whoever is on it gets off once it stands (its door opens then, not before). One that pulls away
  before they are through its door leaves them outside, where it stood (a warning says by how
  much they miss it); going into or coming out of one that has left is an error.
- **Going in**: they walk to the doorway (`run: true` runs), turn their back to us when the rig
  draws a `back` view, and step in — a step into the depth (a tenth smaller over 0.3 s), fading.
  From then on nothing of them is drawn: the body, the shoes, the ground shadow, what they hold.
  They are still in the block (a `look` at them goes to the door), the camera does not frame them
  and they do not blink.
- **Coming out**: the door opens on the beat's moment; they appear in the doorway facing us (a
  rig that draws `front`), step out, turn the way they go and walk to `to` — default: the `at` of
  their cast entry, or where they stood before going in. One at a time through a doorway: the
  next one waits until it is free.
- **Inside when the block starts**: `inside: "<id>"` on the cast entry — with `at`, the mark they
  come out to; without it they take no place among the others. The director does not carry it
  across a cut: who went in before one is declared `inside` in the block after it.
  `enter: { line, offset, from: "<id>" }` on the cast entry is `inside` and the beat in one.
- **The door itself**: a rig with an `open` clip has it played as they come up to the door (never
  before the beat's moment), so that it is open when they go through, and its `close` clip behind
  them (both held, as a `fixture` beat's clips are). A door someone sets off for while it is open
  — or less than 0.8 s after it would close — stays open for them when they get there within
  3 s: several people share one opening, it is never shut in the face of whoever is walking up to
  it, and it does not hang open for someone still far away (it closes, and opens again for them).
  Someone still on their way to a door when the block ends just walks to the cut. `door: false`
  on the beat leaves the door alone: stage it with `fixture` beats.
- In through a door and back from a side of the set works too (`enter … from: "left"` after
  `exit … through`: the back door).

### Vehicles that stop

```jsonc
// The bus pulls in and opens its doors …
{ "line": 5, "offset": 0.6, "do": "vehicle", "kind": "bus", "lane": "near", "dir": "left", "id": "bus", "stop": "busStop", "duration": 2.6 },
{ "line": 5, "offset": 3.3, "do": "fixture", "id": "bus", "value": "open" },
// … and in the block after the cut it stands there, doors open; they close and it pulls away.
{ "line": 6, "do": "fixture", "id": "bus", "value": "open", "done": true },
{ "line": 6, "offset": 0.2, "do": "fixture", "id": "bus", "value": "close" },
{ "line": 6, "offset": 1.1, "do": "vehicle", "kind": "bus", "lane": "near", "dir": "left", "id": "bus", "from": "busStop" }
```

- **`stop`** (a mark, `{ mark, dx }`, someone, a prop): on the beat's moment it comes in from
  beyond the picture — at least 1500 px before the place and before the cast — at its speed
  (`kit.vehicles.<kind>.speed`) and brakes over the last part of the way. The pull-in takes
  1.4 × the distance / the speed, or `duration` seconds. Its wheels keep to the road all the way
  (the rig's `drive` clip and its `stride`: they slow down with the vehicle and stop with it), and
  a `brake` clip of the rig, when it has one, plays round the halt (the body dipping on its
  springs).
- It stands there to the end of the block, or until **`until`**: then it pulls away, gathering
  speed, and is gone 2100 px further on.
- **`from`**: it stands at that place from the block's first frame and pulls away on the beat's
  moment (`duration`: how long that takes). The director does not carry a vehicle across a cut:
  the block after it says it is there. Such a vehicle is placed before the block's other beats,
  so the beats before it leaves reach it.
- **`id`** names it (it must be free in the block): `fixture` beats play its clips (`open`,
  `close`; `done: true` for doors that are open when the block starts), `look` looks at it, and
  people get on and off through its `door` anchor (`exit … through`, `enter … from`; `inside` on a
  cast entry for who is on it when it pulls in) — see [Doors](#doors).
- Depth and lanes are a drive-by's; lettering on its side reads the right way round whichever
  way it drives.

### Riding, sitting, lying

Vehicles to ride and furniture stand in the block, declared next to the cast:

```jsonc
"vehicles": [{ "id": "bike", "kind": "bike", "at": "gate", "wear": { "trainingWheels": "on" } }],
"furniture": [{ "id": "sofa", "kind": "sofa", "at": "wall", "facing": "right" }]
```

A **rideable** vehicle rig (any kind: bicycle, scooter, horse…) has the anchors `seat` (where the
rider's hip joint goes), `pedalF` / `pedalB` (ankles; on pedal bones that do not inherit the crank's
rotation, so they stay level), `gripF` / `gripB` or `handlebar` (wrists), and a looping `drive`
clip (one crank turn per loop) with a `stride` (ground distance per loop) so the pedals keep pace.
Put the seat behind and above the crank (as on a real bicycle) so the rider reads as sitting, and
make the crank long enough (about a third of the leg) for the two legs to read apart. Its `scale`
is for a cast member of scale 1 and is multiplied by its first rider's scale; `check` reports legs
too short for the pedals. The rider's far leg (parts on `legB1`, `legB2`, `footB`) is drawn behind
the vehicle, so its frame passes between the legs. For falls, give the rig a `view` pose control
with a `lying` pose (the vehicle drawn on its side, with its own ground shadow) and an upright pose;
without it the vehicle is flattened as a fallback. Its wardrobe (e.g. training wheels on/off) works
with `wear` like a character's.

**Furniture** rigs have a `seat` anchor (where the hip joint goes when sitting; more seats as
`seat2`, `seat3`… for sofas and benches), and to lie on them
`bed` (hips) or better `pillow` (the head rests there, any body length). A bed whose rig has
`meta.cover: { character }` gets that rig as its blanket: drawn over whoever lies there (from the
neck to the foot, the head out on the pillow), pulled up from the foot when they settle and gone
when the last one gets up. They face right (seat
front / foot of the bed on the right; a sofa drawn facing the audience is fine). Furniture that is
part of the place goes in the set, always there: `SetDef.furniture: [{ id, kind, at, facing? }]`
(standing on its mark's `y`, e.g. against the back wall); `on` takes its id like block furniture.
For a group at a table, seat them behind it facing the camera (`sit` with `view: "front"` on
front-facing chairs) and make the table a set fixture in front of them (a higher `z`) with a
tablecloth; see AI_GUIDE ("People around a table"). **Set seats** are marks with a height in scene px: `{ "x": 700, "seat": 90 }` (a seat drawn in the
background art), plus `"lie": true` for places to lie on (grass bank).

Lying keeps the spine (hip joint → head) flat whatever the posture: the neck bends back first (a
hunched character's head lines up with its body), the body turns for the rest. A rig with a `tuck`
pose control (poses `out` / `in`: head and limbs into a shell, a hedgehog curling up) **tucks in**
instead of lying down for `lie` and `sleep`: on the floor first, then up onto the furniture in one
hop (its `bed` / `seat` anchor), and the other way round to get up. Limbs that fold, fold over 0.3 s;
poses that change the drawing (`parts.*.opacity` or `parts.*.variant`: a shell for the whole turtle)
swap at one instant, the body squashed to the height of the shell, so neither is ever see-through.
Someone who sits on that place tucks in on their own seat (`seat2`…), and goes over to the `bed` from it when there is
one. **What they have in their hands falls out as they tuck in**, onto the floor beside them, and lies there until
somebody picks it up (what hangs on the body or sits on the head stays); no `drop` is needed before.
Its Zzz rise from a `tuck` anchor (else just above the tucked body). A rig with a `lie` / `sleep` clip
(`animalCharacter`) lies as the clip draws it, never turned over.

Characters need the kit's IK chains (`footF`, `footB`, `handF`, `handB`) and `RigInfo.hip` /
`legLength` (from `rigInfo`). Lying and falls rest the body on `RigInfo.depth` — half the torso's
thickness, `rigInfo(doc, { …, depth: 30 })` or `{ back, front }` (a shell is thicker) — never on the
reach (`extent` includes tails, backpacks, snouts); without it a small default is used; without leg chains they still sit (legs not bent) and ride. A
`ground` bone carrying the `shadow` part keeps the shadow on the floor while sitting.

### Sound

`kit.sounds` maps events to audio files, played automatically when the staging does them:
`hit` (the punch lands), `dash` (an attacker rushes in), `land` (thrown and landing), `fall` (a
fall), `fly` (taking off), `jump` (the jump gesture, climbing on someone's back), `clap` (a high
five), `hug`, `whip` and `crash` (camera moves). The
`sound` beat plays a kit sound by `name`, or any file by `src` (`volume?`). Every sound played is
declared in the scene's `audio` (id = src), so the scene validates; a src can be a file or a
logical id (`"sfx:jump"`) that the pipeline resolves. Music goes in
`staging.music: [{ src, from?, until?, volume? (0.5), duck? (0.15), fade? (1 s) }]`: `direct`
returns `music` with a volume envelope that fades in and out and ducks under the dialogue (not
under songs; lines less than a second apart are one span; a bed whose `until` is before its `from` is an error and is not played) — play it with
`<Audio volume={(f) => volumeAt(m.volume, m.start + f / fps)}>` starting at `m.start`.
With `embed: true` the bed is written into the scenes instead: every block it covers plays it as a
looping `sound` that picks up where the block before left it (`from`), at `volume`, fading in and
out over `fade` and ducking to `duck` under the lines that have `audio` — `toon video` renders the
whole mix. Do not play `Directed.music` as well then.

### Automatic (never written in a staging)

Group and wide shots framed sideways only (from the tallest head to the ground: jumps and flights
never move the set up and down), idle loops, lip sync per word, with `animation.life` blinks on head turns, saccades while listening and head nods on the stressed words, talking/singing gestures, listeners turning towards the speaker
and looking at them (whoever is addressed by name or alias first), the speaker turning to the
one addressed (a 2.5D rig that cannot turn — sitting, facing the camera — turns its head instead:
the `head` control picks the drawn angle nearest to looking their way, at most 75° from the body's,
mirrored to look the other way; a new `view` lets the head follow the body again), spacing by head extents, `profile` as the initial view, the gaze cleared in front
views, vehicles hidden outside their drive, the dribble synchronised with the hand, replays with
muted speech, contiguous shots.

### What the director will not stage

Some things in a staging cannot be drawn as asked; the director stages the nearest coherent thing
and says so (warnings), and `check` lists what still shows wrong in the picture:

- **Walking**: one walks facing where one goes, looking ahead (a head turned to a speaker comes back);
  a `face` the other way while walking waits for the walk to end; a second walk while still walking
  starts when the first arrives (with `until`, it still ends there). Nothing moves before the block
  starts: a walk over that a beat needs beforehand (`pick`, `sit`, `lie`, `mount`, a `hold`) and
  that cannot fit before it starts with the block, at the cast's pace, and the beat happens on
  arrival.
- **Coming in and going out**: `enter` starts beyond the set's `bounds` (past what any camera on it
  shows), at a door of the set (a mark with `door: "left" | "right"`), or in the doorway of
  something that stands in the block (`from: "<id>"`); `exit` goes beyond the bounds, or into
  something (`through: "<id>"`); the camera never frames someone not there yet, nor someone inside.
- **Arms on 2.5D rigs**: every move of an arm is a 3D reach of the hand along an arc in front of the
  body (never an angle blend that swings it round); one move at a time (a later one takes over while
  it lasts); limb angles go the short way round; a held object stays in the same hand when its holder
  turns round (and on the same ear), changing hands only by a beat.
- **Talking**: a speaker on a 2.5D rig gestures with a free hand in 3D (a clip's angles would add to
  the arms' 3D poses), never the hand holding something; a gesture clip holds the arms it moves at rest
  under it (no 3D pose adds to it) and keeps them for itself while it plays; seated, a clip's arm keys
  are played as moves of the arms, coming into its first pose the short way.

### Cuts

A cut (`cuts: [{ line, word?, until?, transition? … }]`) shows a window of an earlier block (from the moment of `replay`) during a line (until
`until`, default the end of the line), with `muteSpeech` so mouths stay still under other audio.
Use them for cold opens, recaps and songs.

A block's shot starts on its first line (its lead before that line is inside the scene, not on
screen early: cuts land on the beat) and its scene runs to the cut — the first line of the next
block: a walk, a fixture's clip, a music bed and every sound go on to the shot's last frame; the first live block starts the episode (an insert never
does, wherever it sorts). A cut starts at its moment (one near a block's first line is
on it: no sliver of the live action before it) and comes back to the live action with a straight cut, or with
`transitionOut`; its `transition` is the way in only (a replay flashes back by default). Between live
blocks the cut is straight unless the block says otherwise (`transition` on the block: `fade`,
`flash`, `crossfade`, `iris`, `wipe`). A crossfade overlaps the shots (the sequence starts the
shot `duration` early, over the end of the one before), so the director begins that shot that much
earlier in its scene and makes it that much longer: at the cut the scene is where the cut asked, and
nothing after it comes early (a scene with no room before the cut gets a shorter crossfade). Shots
under 0.4 s are merged into their neighbours, and
`check` reports any shot that would read as a blink and white flashes less than 2 s apart.

A cut with `rewind: { line, word?, offset? }` rewinds the tape instead: what was shown from that
moment up to the cut plays backwards, fast and silent, under a VHS overlay (scanlines, a rolling
tracking band, colour fringes, ◀◀ REW), until `until`; then the live action goes on.

A cut with `insert: "<block>"` shows an insert block in step with the lines: a block with
`insert: true` is built on the same lines as the others but is not part of the live action — a
montage between verses (icons, a logo, another place), shown only where a cut puts it.

### Photo albums

A block's `album` lies open in its set: `{ id, at: [x, y] (the spine's middle), page: [w, h],
spreads: [{ left?, right? }] (the first left is the inside of the cover), cover (a kit.graphics name
or SVG markup over a right page's area), paper? (the pages' colour, default a black album page),
binding? (colour, default brown leather), flips?: [When…], close?: When, turn? (s, 0.7) }`. A side
has `photos`, `notes` (handwritten text on the page) and its own `paper?`. A photo is a moment of
another block (an `insert: true` block staged for it, any set and cast): `{ id?, block, at: When,
place?: [x, y], size: [w, h], frame: "print" | "polaroid", age: 0…1, look?: "faded" | "sepia" |
"flash" | "plain", caption?, ink?, rotation?, crop? }` — drawn as that block's camera saw it,
cropped, aged, on paper with photo corners or as a Polaroid, the caption handwritten (under a print
in an ink that shows on the page: white pencil on a dark page, blue on a light one).

Everything stays on its page. `place` is the top-left of the photo's whole footprint (paper,
caption, tilt) in that page's own pixels (0…w, 0…h from its top-left corner); a photo running off
the page is moved in, one larger than the page drawn smaller, each with a warning; photos
overlapping on a side are warned about. Photos without `place` share their page, one under the
other, each as large as fits its band. A caption never runs wider than the picture (a smaller hand,
then two lines), a note never past the page's edge, and each side's content is clipped to the page.
Only the sides that can be seen are drawn: the open spread and, under its right side, the next one;
once closed, only the cover. Each `flip` turns a page (the right side narrows to the spine, the next
left side opens out from it: the `page` sound); `close` folds the left side over and shows the cover
(`close` sound). `camera` `{ type: "on", who: <album id | photo id | "<album id>-cover"> }` glides over to it.

### Motion graphics

A block's `graphics` are fixed to the screen, above the set: `{ id, art (a kit.graphics name or SVG
markup around its origin), at: [x, y] (screen px), from?, until? (lines/words; default the block),
enter?, idle?, exit?, scroll?: [vx, vy] (px/s: a background pattern rolling), scale?, rotation?,
color?, z? }`. Entrances: `pop` (overshoot and settle), `drop` (from above, bouncing), `stamp` (big
to its size in a snap), `spin` / `flyIn` (from deep behind, turning), `fade`, `slideLeft` / `Right` /
`Up` / `Down`; idle: `wobble`, `float`, `twinkle`, `pulse`; exits: `pop`, `fade`, `drop`, the slides (with `until` and no exit, a cut at `until`).
A logo assembling is its pieces as graphics with staggered `from`s; stickers popping, an icon per
verse, letters flying in — all the same presets, on any block or insert.

### Missing pieces

A staging may list what the story needed but the kit lacks — `"missing": [{ "kind": "set" |
"character" | "prop" | "gesture" | "fx", "name", "why" }]` — after staging it with the closest
pieces available. The director ignores it; it is the to-do list for the shared library.

### Texts

Shown at the top of the frame (screen space, `overlays` with `from`/`to`/`row`) while their line
plays (at least 1.6 s), or `until` a moment.

## Checks

`check()` also runs the engine's `checkScene` on every block's scene (FORMAT §3.11): feet sliding
along the floor, reaches stopping short of their target, looks behind the back, and the block's
own `checks` — a block may carry `checks: { expect, ignore }` (times in seconds from the block's
start, the cast and props by id), copied into its scene. These findings say `block <id>
script[i]` (the directed scene's action) and end with the check's code.

`check()` returns `{ severity, where, message }`: anyone acting in a block they are not in (with
who is present), characters standing on top of each other for more than half a second (not hand
in hand, not walking past; depth-aware), a character **walking through another** on the same ground
line (bodies never pass through each other: stop before them, or walk past on another depth — a mark
with its own `y`; not during a beat that brings them together on purpose), a hold whose hands cannot meet (an arm would stretch
more than 60%), a speaker out of the frame or at its edge (the camera is
evaluated), unknown ids (with the closest valid one),
unknown actions/marks/props/vehicles/fixtures/furniture, riding or sitting problems (not a
vehicle of the block, no `seat` anchor, legs that do not reach the pedals, a mark without `seat`,
dismount/fall when not riding, feet dangling from a high seat as a warning), unknown wardrobe controls or poses (and `view` /
`emotion` given as wardrobe), an emotion the character does not have (a cast's `emotion` or an
`emotion` beat: a warning naming the closest and the valid ones; the beat is left out for that
character, as are the director's own emotion choices — a happy start, a scared face before a
fall — a character without that pose: a scene never gets a pose its character cannot draw), a speaker (by id, name or alias) missing from the block where they
speak, blocks that do not follow each other, overlapping texts (one at a time; two only during a
replay cut), and every
`validateScene` / `validateSequence` issue.

It also checks **the picture**, sampling every staged scene every quarter second: a cast member
whose posed body goes past the edge of the set (`SetDef.bounds` — give it the extent of the drawn
ground and background, not more), and a face covered by scenery drawn in front of it (fixtures,
furniture, vehicles: each one is measured **as posed at that moment** — the rig rendered in its pose
at that instant, so bones moved by its clips (a gate's leaf slid open by an `open` clip), its `set`
channels and the variant shown all count where they are drawn; each drawn node is measured with the
kit's `svgBounds` through its transforms (its groups', its own, the bones' and the actor's placement)
— and tested against the posed `face`/`head` anchor, so a gate or door that opens no longer covers
anyone once open and covers them again when it closes; plain prop art is measured through its
`<g transform>`s too — a bottle on a table standing in front of someone is reported). Passing behind something is
staging, not a mistake: a covered face is reported only when the character stays covered for
more than half a second without moving, or speaks while covered (a bed's blanket never counts). Hiding on purpose (`hide`) is never reported:
neither the covered face nor the overlap with what they hide behind. Two characters standing nose to
nose — their faces closer than what their heads reach towards each other (`rig.extent`: the front of
the head facing the other, else the back, at their posed scale) for more than half a second while
still — are reported (keep a step between them); beats that bring people close on purpose are not
(a `hug`, `highFive`, `give`, hand in hand, `carry`, `cradle` or `hit`, from the beat until one of the
two walks off), nor two people both sitting.
