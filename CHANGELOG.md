# Changelog

All notable changes to animeStudio. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/) — before 1.0, a minor version may
change defaults and drawings; documents written for an earlier version keep validating.

## [Unreleased]

## [0.8.3] — 2026-12-28

### Added

- **`drink`** (core, a script action): an actor takes the glass or the bottle in their hand to their lips, tips it and
  brings it back. The hand stays on it all the way and the elbow goes down by its own side, not across the face.
- **A hand seen from its palm** (core `palm` on a `switch` part, the kit's characters): a knife, a sword or a wand held
  with the palm towards the camera passes between the palm and the fingers. It was drawn wholly behind the hand.
- `fromView` (core): view space to body space, the inverse of `viewPoint`.

### Changed

- A hand holding something fitted by two points turns at the wrist, 50° at most, so that its fingers lie across the thing.

## [0.8.2] — 2026-12-28

### Added

- Documentation: a [video tutorial](https://youtu.be/NhwuAEDXeuY) for beginners, from an empty folder to a cartoon with voices made with
  Claude Code; its source is in [examples/getting-started](examples/getting-started).

### Changed

- **Whoever sits on a place lies down there from their seat** (director): `lie` and `sleep` on the sofa, the bed, the set
  seat or the ground somebody sits on no longer make them stand up first. The body goes back from the hips, the legs come
  up or out along the floor, a shell or a curled-up body takes their own seat; they get up where they sat.
- **Things fall out of the hands of whoever tucks in** (director): a book in a turtle's hand stayed stuck on its shell.
  It falls to the floor beside it and lies there.
- `lie` and `sleep` without `on` mean the place somebody sits or lies on already, not the ground next to it (director).

### Fixed

- Someone who sits down takes the first free seat of a sofa (director): when the one on the first seat had left, the next
  one sat on top of the other.
- A prop let go of while in use (`use … until` later) no longer breaks the scene, nor do sounds in a block with front-view
  gestures (director).
- Getting up puts back a rig's `seat` pose control (director).
- **A hand held on a point across the body goes round it** (core, `reach`): the arm lies over the chest or the belly instead
  of going through it, the hand lost inside or coming out on the other side. Turned three quarters, the far arm goes behind
  the body; an arm too short to go round a big belly falls short of the point.

## [0.8.1] — 2026-12-27

### Added

- **`view` on the `lie` and `sleep` beats** (director): the view a flat rig lies in.
- **`quiet` beat** (director): a sleeper stops snoring — no Zzz `until` a moment, for a `duration`, or until
  they wake. The Zzz went on rising through a silence.
- `bonesShown(rig, pose, bones)` (core): whether anything is drawn on some bones in a pose.
- Documentation: a short README with pictures drawn by the engine as it is now (`pnpm readme:images`); what it
  held in detail is in [docs/FEATURES.md](docs/FEATURES.md), [docs/CLI.md](docs/CLI.md) and
  [examples/README.md](examples/README.md). The example videos are no longer in the repository: they are on YouTube
  or attached to the releases.

### Changed

- **Four-legged animals lie down and sleep on their belly** (director): `lie` and `sleep` play the rig's own
  `lie` / `sleep` clip, side-on, and hold it until `getUp`. They were tipped over onto their back.

### Fixed

- Desktop app: the blocks of the scene timeline sit in their own actor's row again and start where the ruler
  says; they were drawn half a row lower, over the next actor's.
- **A prop on the floor goes under whoever lies down on it** (director), or falls on it: it was drawn across
  them. It changes sides while nobody stands over it, and is in front again once picked up and put down.
- **A prop rolled to the far ground is behind everyone from when it leaves** (director), until it is back; it
  was all through the scene, before the roll too.
- **Zzz rise while they sleep** (director): from when the eyes shut, not from when they lay down, and none
  is left over them as they get up. An effect cut short rises at the same pace.
- **`foot-slide` knows a jump from a slide** (core): feet in the air, legs that are not drawn (a turtle
  in its shell) and a squash on the spot were reported as sliding along the floor.
- **A prop at rest stays where it is** (director). One dropped, rolled or thrown, or put on the floor by the
  block, slid slowly towards the place of its next `drop`, `roll`, `throw`, `fly` or `dribble` — or was
  there from the start of the scene. Its height, size and rotation too: a ball rose before it was thrown,
  spun backwards between two rolls, and rolled back from the far ground at the wrong size. One picked up
  halfway through a roll stops there.
- **Lying down from the side** (director): a flat rig in profile turns to the front as it goes down and back
  as it gets up. Its profile head stuck up across the body, snout in the air.
- **Into a shell and out of it** (director): a rig whose `tuck` pose changes the drawing was see-through for
  0.4 s both ways, and got up standing on top of the sofa before it slid to the floor. The drawings now
  swap at one instant, at the same height, and it hops on and off the furniture tucked in.

## [0.8.0] — 2026-12-27

### Changed

- **Hair is drawn lock by lock**, in every style (it was one smooth volume with a few lines on it, a
  helmet from the sides and the back):
  - all 24 haircuts are redrawn: tapered locks that grow from a parting, the whorl or a tie and end in a
    point, each with its own line and shadow, over the volume of the hair. A cartoon face gets a few broad
    locks, an anime face more and finer ones, with a ring of light round the crown;
  - from the side and from behind too: the hair falls from the crown to its ends, combed to the nape on
    short cuts, over the back on long ones; behind the neck the inner side of long hair is darker;
  - one recipe for every style: `long` and `animeLong` are one cut, `ponytail` and `animePonytail` another,
    and `animeShort` is a layered cut on a man, a bob on a woman. In the anime styles `spiky` is still
    drawn as `animeSpiky`;
  - a hat covers every cut down to its band — braids, long and permed hair and afros came through it — and
    is as wide as the head it is on; a veil goes round the hair, a pencil behind the ear lies on it;
  - a character's document grows with its hair: up to 1.9 MB in the cartoon style (was 1.4; a `buzz` cut is
    still 1.2), up to 4 MB in the anime styles (was 2).
- **One anime style, and chibi.** `style: "anime"` is the only anime look; `style: "chibi"` is the same
  drawing with a big round head, bigger eyes and rosy cheeks on a small body. The `tv`, `adventure` and
  `film` registers are gone, with the `anime` option (`CartoonOptions`, `CartoonStyle`), `ANIME_REGISTERS`
  and `AnimeRegister`; `animeStyle()` takes no argument.

  | Before | Now |
  |---|---|
  | `{ style: "anime" }`, `{ style: "anime", anime: "tv" }` | `{ style: "anime" }` |
  | `{ style: "anime", anime: "adventure" }` | `{ style: { ...animeStyle(), line: 2.9, ink: "#16121a" } }` (a thick black line; its eyes and grin are gone) |
  | `{ style: "anime", anime: "film" }` | `{ style: "chibi" }`, or `{ style: { ...animeStyle(), blush: true } }` |
  | `animeStyle("tv")` | `animeStyle()` |

- **Anime faces redrawn**: they were the cartoon head with other eyes.
  - The face has an outline of its own from every angle: cheeks that run in to a small chin (rounder on a
    child, longer on a man, fuller on a heavy character), a drawn profile from the side (forehead, a small
    nose, lips, chin, the turn of the jaw under the ear), small flat ears, a neck to see under it.
  - Taller, rounder eyes (22 % of the head on a child, 20 % on a girl, 18 % on a woman, 16 % on a boy, 14 %
    on a man) with a tall iris, dark under the lid and glowing at the bottom, one big shine and a spark; the
    nose is a touch of shadow.
  - Anger and sorrow are in the eyes, not only in the brows: the lids come down towards the nose (eye variant
    `mad`: `angry`, `fuming`, `determined`) or at the outer corners (`droop`: `sad`). Darker brows, tapering at
    both ends, that tilt further.
  - A finer line (1.7, was 2.2), and red blush marks (they were in the outline's ink, like lashes).
- The `proportions` control's `chibi` keeps the head's size on a figure that is already a few heads tall (the
  `cartoon` and `chibi` styles) and shrinks the body only: it made the head smaller.
- **The first frame of a scene comes in less than half the time** (a minute with two cartoon characters:
  5.9 s → 2.7 s), and so does every process that renders a part of it: the springs' and the foot
  locking's bakes step through the whole scene without working out what only a drawing needs
  (`EvaluatedPose.drawOrder` is made when read), without clearing the arms where only the legs are
  looked at (`CharacterInput.clearArms`), and without making an object per part per step. The frames
  are the same to the last digit. Whoever writes to `PoseState.morph` goes through `morphOf`.
- Building a character: the anime ones take about a third less time; a big head of curls or of locks in the
  cartoon style takes up to a second more (it is drawn lock by lock).
- A `seamless` body keeps its outline where it passes well in front of an occluder (more than 9 rig
  units); it was left out whatever the depth. `fieldStroke`'s `core` may return a number: how many
  points that one counts for.

### Added

- `style: "chibi"`, `chibiStyle()` and `proportions: "chibi"`. In the desktop app: a Chibi preset and style in
  the cast.
- Solid bodies: `hem` (the level a drawing goes over to the body's own cloth: a shirt over trousers),
  `end` (an occluder's drawing is cut flat there) and `joinAt.to` (a limb's next joint: past the joint
  its line is left out only where it is level with what it joins) and `crease` (a line between two
  bodies of one piece that run into each other). See FORMAT.md, "solid".
- `clip` on `rigid` and `switch` parts: drawn only inside other parts' current drawings, posed and
  deformed. Solid bodies: `drawing` (an occluder bends with the part it stands for). API: `nodePaths`,
  `nodeShapes`, `SolidBend` and `drawSolid`'s `bendOf`.
- `until` on a solid's cones: only a part of the way between two bones. `rig3d.shoulders`: round bars of the
  torso the body clearance keeps a hand and the end of its forearm out of. A solid's occluder on a
  foreshortened drawing has its cones squashed with it.
- `clip` and `covers` on `hull` parts: drawn only over what a solid behind it shows in the hull's own
  colour (the skin over a wrist, never over a sleeve). `cartoonHands`: `heel`.

### Fixed

- The line of a fold between two bodies of one piece (a forearm over its upper arm) joins the outline it
  comes from: with a thin line there was a hair's gap at the corner. API: `fieldStroke`'s `lap`.
- Anime hair leaves no dots of ink or pinholes on the face; tears run in with the cheeks instead of past the
  jaw.
- **Outlines that disappeared in some poses** (cartoon characters, every style):
  - a thigh raised over the shirt or the lap of a dress (falling, sneaking, running scared) is outlined;
    bits of the trousers no longer come out through the shirt's hem;
  - the waist is closed on both sides, whatever the pose: the torso is outlined down to its end and the
    trousers' lines start where it ends. With it goes the white gap at the crotch of the `flat` and
    `painted` styles;
  - a short sleeve or an arm in front of the chest is outlined from the shoulder down (only the round
    top of the shoulder is open), from every side;
  - two legs pressed together (heavy characters, a stride) are parted by a whole line, where it was
    missing or in dashes;
  - the wrist's skin follows a forearm pointing at the viewer (it came out past the elbow, unlined);
  - the heel of the hand is outlined where it lies over a sleeve or the body (`phone`, `cue`, `read`,
    `toss`: a round patch of skin with no line, heavy characters most), and the wrist's skin no longer
    cuts the line between two forearms side by side;
  - the chin and the jaw keep their line in front of long, bobbed, braided and permed hair, and hair
    falling over the face has its edge drawn all along; from behind, hair lying over the ears too;
  - the collar keeps its line under long hair, from every angle and however the body leans: the shoulders
    stay in front of the hair that falls behind them, outlined (the shirt ended on the hair with no line
    in a jump, a teeter, a crouch seen from the side);
  - the sleeves, and the trousers at the shirt's hem, follow a shirt curved along the spine (`dodge`,
    `punch`) and a body squeezed as it turns round (`turn`);
  - the line of a fringe or of long hair on the face runs down to the head's outline;
  - no neck between the shirt and long hair hanging in front of it;
  - anime characters' shoulders are clean: ticks of the sleeve's line and specks of a forearm showed on the
    shirt along the shoulders in about a third of the poses, and heavy ones lost the far sleeve's line. A
    heavy character's hand at the ear (`phone`) no longer sinks into the shoulder.
- **Long hair falls over the back**: seen from behind it lies over the torso, the shoulders and the arms,
  outlined all round (it was drawn behind the body, cut at the neck); seen from the front the far arm is
  in front of it (a short sleeve went missing behind the hair). An ear all but covered by the hair no
  longer leaves a blot on it.
- **A round face under long hair**: a long fall comes from behind the ear instead of over the cheek (it
  cut the jaw of a turned head off with a straight line, a bite out of the face). While the head nods or
  leans, the outline of the skull no longer comes out as a thin arc across the hair, and the hair's edge
  ends square on the jaw's line.
- **Lines of one thickness**: a border two bodies share (a sleeve's hem on the arm, the shorts' on the
  thigh, a shoe under the trousers) is one line; it was two, a hair apart. Specks of a body seen through
  a gap no longer leave a dot of ink.

## [0.7.1] — 2026-12-25

The desktop app only: the npm packages stay at 0.7.0.

### Security

- **Desktop, importing a project archive**: the `zip` library is 9.10 (was 2.6, with three published
  advisories; the import did not use the parts they are in: streamed reading, encrypted entries,
  symbolic links, which it refuses). An archive that declared a huge file could make the app run out
  of memory and close: files are now written as they are read, and never more than declared. Also
  refused, before anything is written: an archive whose names at the front and in the list at the end
  disagree, and one that unpacks to more than 8 GB. Archives of earlier versions open as before.
- The video tools' `semver` (through Remotion) is 7.8.6.

## [0.7.0] — 2026-12-25

### Changed

- **The default look of `cartoonCharacter` is a broader cartoon**: `style: "cartoon"` — a big head on a
  short, chunky body, a little over three heads tall, big eyes with glints, noodle arms with big
  hands, big shoes, a thicker ink line. Characters built without a `style` are drawn this way; pass
  **`style: "modern"`** to keep the previous default. Saved `.toon.json` files do not change.
- **The whole body acts** (`act`): in every gesture, the idle, walks and runs the weight goes onto a
  leg, the pelvis tips, the trunk leans, the head counters and the face joins in, one after the other.
  `CartoonOptions.acting` scales it (0: the arms alone).
- **A spine that curves, hair and clothes that follow**: the trunk bends along its line of action, long
  hair hangs and swings from two joints, skirts, coats and capes trail from their hem.
- **Broad cartoon emotions** (every style but `anime`): mouths of their own (a toothy beam, bared
  teeth, a wail, a pout, an ooh), slanted lids, eyes that widen and narrow, stronger brows, and a give
  of the head as the face changes; while the character speaks they give way to the visemes.
- **Feet step instead of sliding** (FORMAT §3.1): under a halted body a foot whose place has changed
  lifts and comes down there; a foot the leg can hold no longer is picked up early; a foot is held by
  its heel while only the heel is down, and sideways from the front. A quadruped's front paws stay put
  while its body bounces on its springs. An actor turned against the way it walks steps backwards.
  Planted-foot slides over eleven example scenes: 40 → 2.
- `pointUp` raises the finger beside a big head instead of in front of the chest; the `bald` fringe of
  the cartoon figure is rounded.
- **Foot locking** (FORMAT §3.1): a planted foot stays where it was put down. Every actor whose legs
  are IK chains (a quadruped's front legs too) is stepped once through the scene: while a leg stands
  with its foot on the floor, the ball of the foot is held at the x where it came down until it
  lifts, the difference from the clip's place added to the leg's IK target (a 2.5D leg: along its
  side plane). The hold goes no further than the leg reaches and eases out in the air.
  Measured with `toon check` on the story-0.5 scenes: planted-foot slides 61 → 37, their total
  length −42%. `"footLock": false` on an actor turns it off.
- **Dead blending** (FORMAT §2.11): a clip cut short — a loop given a `duration`, or a clip ended
  before its last key — is let go as it fades out: its channels carry on the way they were moving
  and slow to a stop, instead of the clip playing on underneath its falling weight. A clip played to
  its end and a locomotion cycle fade as before.

- **`toon render` / `toon video`: frames with faded or clipped shapes rasterise 4 to 22 times
  faster** (the example videos at 480 px wide; a film with 13 faded shapes a frame at 1080×1920:
  1.7 s → 0.06 s). The guard
  against resvg's off-canvas panic gave every such shape a layer of 16 canvases. Now a shape with
  only a fill or only a stroke takes its `opacity` in its paint and needs no layer (its colours may
  round a few levels of 255 apart), and any other gets a layer reaching from its drawing to the
  middle of the canvas (`guardOpacity`).

- **Kit, the suit jacket (`top: "blazer"`)**: it reads as a suit, not a waistcoat. The V opening
  is widest at the collar and closes at a button (it widened downwards into a bib cut straight
  across), with notched lapels along it, a collar round the back of the neck, the fronts parting a
  little below the button down to the hem, flap pockets at the waist and a breast pocket welt; the
  tie ends at the button. Over trousers, shorts or bare legs the jacket hangs below the waist over
  the hips and the seat, to the crotch, with a flat hem (it stopped at the waist; over a `skirt`
  or a `longSkirt` it still does). That skirt of the jacket is a volume of the legs' solid on the
  3D skeleton's hips (`Model.coat`), not of the torso's drawing: it has the torso's own section
  where it goes on from it — its width and its depth, a belly's included, as crossed slabs with
  their corners on that section, so it follows the body from every angle instead of standing round
  the hips as a box —, hangs upright under a torso that leans (a run), hides a hand or a far arm
  exactly where it is drawn, and is drawn over the thighs as far as a thigh's thickness: a leg
  swinging forward in a walk stays under the cloth, a knee raised higher comes out from under it.
  Under it the trousers' seat is the cloth between the thighs' tops, the legs parting right under
  the hem.
  On a heavy build it goes on from the belly as wide as the torso's drawing is down to where it
  ends (no ledge at the side) and falls in under the belly to a hem no wider than the thighs' tops,
  its corners rounded off (let straight down from the belly's width it stood as a box).
- **Kit, trousers in the `painted`, `flat` and `cartoon` proportions**: cloth hanging from the
  hips, narrowing only a little to a hem as wide as the top of the shoe — no knee, no calf swell,
  no slim ankle (the leg's own shape in the trouser colour read as tights). The `tv` and `anime`
  proportions keep their straight tubes.

### Added

- **`bones.<id>.sway` / `.surge`** (2.5D rigs): a joint moved sideways and forwards in body space;
  planted feet stay under hips that shift, tip and turn. `squash` on a torso or a head moves what hangs
  from it. Bones have a `hang` at rest, springs a `limit`, `viseme` controls `yield` and `pose`
  controls `take`. A solid's body has `joinAt`: where alone it flows into others (`join`). `roundTo`.
- `carryRig3d`, `act`, `actingTracks`, `hasActing`, `ActingSize`, `ClipInstance.backward`.
- **Motion-quality video** (`examples/motion-0.7`): foot locking before and after, spring easing
  and `toon check` catching a backwards walk, in 30 s.
- **Spring easing**: `ease: { spring: { damping, response } }` on keys and actions — a second-order
  spring settling by the end of the segment: overshoot and bounce from `damping`, anticipation from
  a negative `response` (`springEasing`).
- **`toon check`: `walk-backward`** — an actor turned round against the way a `walkTo` is taking it
  (a `face` mid-walk: it steps backwards), naming the turn.

- **`checkScene` / `toon check`: the animation checked on its evaluated frames** (FORMAT §3.11).
  Automatic checks derived from the script — `foot-slide` (a planted foot under a standing body
  moving along the floor; quadrupeds' front legs too), `reach-miss` (a reach stopping short of its
  target, saying when it is out of the limb's length), `look-behind`, `speaker-off-frame` /
  `speaker-hidden`, `hand-on-face` — each with its span, the measured value, the limit, the path
  of the action to repair and a fix. **`checks.expect`** in a scene: predicates written from the
  script (`contact`, `near`, `apart`, `at`, `facing`, `inFrame`, `outOfFrame`, `visible`, `hidden`,
  `still`, `moving`, `holding`, `speaking`, `playing`) over a moment, a span or an action's span,
  and Allen's relations between actions (`order`); every script action may have an `id`;
  `checks.ignore` skips a check for an actor and a span. **Appeal lints** (hints): dead starts and
  stops, big gestures without anticipation, twinned arms, dead holds, unison starts.
  `formatCheckReport`, `actionSpans`, `checksDocIssues` (run by `validateScene`).
- **`contactSheet` / `toon sheet`**: a labelled contact sheet (time, frame, the line, what each
  actor does, face close-ups) and a yes/no rubric of acting, expression, staging and appeal
  questions for a vision model, which is told to leave contact, facing, feet and framing to the
  checks.
- **Director**: `check()` also runs the engine's checks on every block's scene, and a block's
  `checks` (expectations, ignored checks) go into its scene.
- **`pnpm bench:check`**: the checks over fixed cases with reference scenes and a baseline (exit 1
  on a regression); `--prompts` and `--dir` score scenes an agent writes from the same prompts.

- **Kit, the `dodge` clip** (every human character, `humanClips`): bending back from something
  coming at the face — the knees give and the body bends back from the hips in a quarter of a
  second (the pelvis tips a third of the lean, the torso the rest: a back bent at one hinge at the
  waist is not how a body bends), the head following tucked towards the chest, the arms flung out
  low and wide for balance; held, then a slower rise. Played with `speed` < 1 it is a slow-motion
  dodge. On the 2.5D characters its arms keep clear of the head from every angle, a big head
  included (seen from the front a body bent back draws its head down between the shoulders).

### Fixed

- **Arms stay out of the body** (FORMAT 2.6b, the body clearance): on 2.5D characters an elbow, a
  forearm or a hand inside the torso comes out to lie on it — hands held before a big belly no longer
  sink into it, their outlines with them. A far arm brought round in front of the body is drawn in
  front of it, down to its hand (`chains` entries take `ahead`).
- **One clean shoulder** (`joinAt`): where an arm or a sleeve comes out of the torso there is no line
  between them whatever their depths, on the near side and on the far one — no ball set into the
  chest, no arc across the shoulder, no line in pieces. Heavy arms start no wider than the shoulder
  they come out of, and a heavy look's forearm is at least 0.9 of its upper arm.
- **`phone` reads as a call**: a closed hand at the ear, the elbow down in front — it hung from the
  wrist upside down by the neck. The hand is turned the other way up now, and a prop grabbed plainly
  with it: give the phone a `fit` (`ear` and `mouth`), as the director's `use` does.
- `reach3d` lands on its target for every way of bending the elbow (some it missed by a hand's width,
  and heavy characters thought, smoked and hid their face with the elbow thrown up) and, given the pose
  before, turns the arm the least from it: gestures come and go without a swing of the forearm.
- `toon render`, `toon video` and contact sheets: what was clipped or faded inside a nested `<svg>`
  could go missing. A nested svg now has a viewport of its own in the rasteriser and is cut to it.
- A frame is the same text on every processor. Values half way between two rounding steps, and a sole
  lying along a row of the outlines' grid, went one way or the other by the last bit of the sums (a
  few hundredths of a pixel apart between, say, an Apple and an Intel machine).
- A bare arm held in against a heavy body in a vest (`top: "tank"`) keeps its outline.
- Director: arm in arm or hand in hand, the arm no longer jumps across the partner who turns round
  into the row; seated, a character with short arms rests the hands nearer the hips, elbows bent.
- `phone` holds the phone a hair off the cheek; `carry` keeps what is carried level.

- **`toon render` / `toon video` aborting (a resvg panic) on a blur, a glow or a blend mode far outside
  the frame**, and on layers inside a group with a filter that reaches far out of it. `guardOpacity` now
  covers blend modes and faded texts, takes off a filter that shows nothing near the frame and writes
  out the area of one that reaches far. Over 400 random drawings with moves, turns, scales and leans:
  238 panics → 1 (a blur in a clipped group that is turned inside a stretched one). The example videos
  render the same, pixel for pixel, in the same time. A masked or clipped `<use>` with an `x` or a `y`
  has its mask in the right place.

- **Faded shapes inside a faded or clipped group missing from `toon render` / `toon video`** (a panel
  of the whats-new-0.3 example while it faded in): the inner layer fell outside resvg's working area.
  A group whose layer holds other layers is now cut to the canvas, which also stops resvg panics when
  something in it reaches far to the left of the frame or above it. Over 220 random drawings: 129
  panics → 0, and pictures unlike librsvg's 27 → 6.

- **`toon render` / `toon video` aborting with a resvg panic** (`geom.rs: called Option::unwrap()
  on a None value`), in two cases. *Cel shading* (`lighting.shading`) on any character: the
  rasteriser's guard against off-canvas fades wrapped each crescent (a faded, masked rect with a
  `mix-blend-mode`) in a padded group, and resvg places a layer nested in a padded group's layer
  off its working area — it panicked on every frame, and the blend, isolated in that group, was
  drawn as a plain fill. Shapes with a blend mode, and groups holding one, are now left as they
  are (grades and light glows composite as they should too). *A glowing (filtered) prop wholly
  outside the frame*: resvg panics on a layer that misses its working area (the canvas and about
  a frame around it). `evaluateScene` now leaves out items drawn on a layer of their own (filter,
  blend, clip, mask or fade) whose drawing lies wholly more than a frame beyond the edge.

- **2.5D rigs, a torso leaning far over seen from behind**: a gap at the waist, between the
  torso's drawn hem and the trousers. The solids' occluders on a foreshortened volume (the torso
  occluder the legs and arms are drawn against) were placed as the volume turned in 3D, whose
  outline leaning far over is not the drawing's: below the drawn hem they hid the trousers where
  nothing was drawn. They are now placed through the drawing's own map in the picture
  (`Rig3dFrame.drawn`), so they hide what the drawing covers and nothing more. The trousers' seat
  sits on the hips' bone (upright on the legs, its joint the torso's), not the torso's.

## [0.6.2] — 2026-12-10

### Added

- **Director, doors**: `exit` with `through: "<id>"` walks someone to the doorway of a fixture, a
  piece of furniture or a named vehicle and into it — nothing of them is drawn while inside (the
  body, the shoes, the ground shadow, what they hold) — and `enter` with `from: "<id>"` brings
  them out of it again, to `to` or to their mark. `inside: "<id>"` on a cast entry (or
  `enter.from` an id) says who is inside when the block starts. The doorway is the rig's `door`
  anchor; its `open` / `close` clips play by themselves (`door: false` leaves them to `fixture`
  beats), one opening for everyone who goes through in a row, and a door is never shut in the
  face of whoever is a few steps from it. Something still on the move (a bus pulling in) is
  walked up to where it will stand and gone into, or come out of, once it stands; one that pulls
  away first leaves them outside, with a warning.
- **Director, vehicles that stop**: the `vehicle` beat takes `stop` (a place: it pulls in, brakes
  and stands there), `until` (when it pulls away again), `from` (it stands there from the block's
  first frame — the block after a cut — and pulls away on the beat's moment), `id` (a name, so
  `fixture` beats play its clips and people get on and off through its `door` anchor) and
  `duration`. Its wheels keep to the road all the way; the rig's `brake` clip plays round the
  halt.
- **Director, `fixture` beats on vehicles and furniture, and `done: true`**: a named vehicle's or
  a piece of furniture's clips play like a set fixture's; `done: true` shows a clip's last pose at
  once (doors that are open when the block starts).
- **Core, `play.from`**: seconds into the clip it starts at (`ClipInstance.offset`).

### Changed

- **Kit, `calm` keeps the eyes open**: the emotion is a face at ease — eyes open, a hint of a
  smile — for someone who waits, listens or sips a drink. It used to shut the eyes, so anyone left
  `calm` for a shot stood there with their eyes closed all the way through it. The eyes-shut face
  is now `serene` (new, on `cartoonCharacter`, `humanCharacter` and `humanClassic`): a face for a
  moment.
- **Kit, the gripping hand is drawn as a hand round a thing**: the `grip` variant of
  `cartoonHands` (what `cartoonCharacter` shows while a hand holds a prop) was a round fist with
  one line across it, which sat on a cup like a ball stuck to its side. It is now the same grip
  seen from behind the hand: the back of the hand, four fingers lying across the thing with the
  lines between them, the thumb hidden on the far side. A closed hand is 1.27 hand radii long:
  a held prop is drawn no wider than that where it is held.
- **Core, an eased `walkTo` keeps its clip to the ground**: with `ease`, a clip that has a
  `stride` runs on the same curve as the move (`ClipInstance.ease`, over `easeSpan`), so steps
  and wheels slow down and stop with the actor. They used to turn at a constant rate while the
  move eased — a braking bus's wheels spinning on at full speed, then sliding.
- **Director, a first `enter` after an `exit` comes in again**: someone who is there from the
  start, leaves and comes back was taken to be out of the picture until their `enter`; an
  entrance is now only the first `enter` with no `exit` before it.
- **The Queue (the desktop demo's film)**: the bus stop is laid out over one screen with the
  toilet and its queue at one end and the bus's door at the other, three quarters of the picture
  apart, so the bus can be missed: the queue stands beside the toilet, the next bus pulls in at
  the far end behind Leo's back as he tries the door, he runs for it, turns back half-way and is
  left behind. His coffee is a cup the size of his hand. Its
  sound effects and music are generated with ElevenLabs (`story/sound.ts`) instead of
  synthesized, and the demo video is recorded again with it.
- **The desktop demo video** also shows how one animates and how the library and the app go
  together: a new Animate chapter (a gesture and an emotion added to an actor's row of the
  timeline, the gesture's block shortened, the stretch played) and two cards before the film —
  the library is made to work with AI and ships agent skills; an agent and the app work on the
  same project files, so the app is used together with an agent or everything is made by hand.
  `record.mjs` takes `DEMO_CHAPTERS` for a partial take.
- **Editor, a new `pose` action starts on the face**: the `pose` entry of an actor row's `+`
  list made a pose of the rig's first pose control on its second pose (on a kit character, a
  sad face). It now takes the `emotion` control when the rig has one, on `happy` when it has
  that.

### Fixed

- **Core and director, the hand stays on a cup at the lips**: on a 2.5D rig the face clearance
  moved the arm of a `drink` off the head while the cup stayed at the mouth — the hand closed
  on nothing, up to three hands below the cup. An arm whose hand holds a prop fitted to the head
  (a cup at the lips, a phone at the ear) is now left where it is posed (`CharacterInput.faceFree`,
  which a scene sets by itself), and the director puts the wrist under the grip so the middle of
  the closed hand, not the wrist, goes round it.
- **Kit, `SHOCK_MOUTH` is exported**: 0.6.1 documented the shocked mouth's measures but did not
  export them from `@anime-studio/kit`.
- **Director, a gesture without `until` plays once**: as the beat is documented. A clip that
  loops by itself (the kit's `wave`, `point`, `clap`, `cheer`, `think`, `laugh`, `cry`…) went on
  for the rest of the scene instead, while the staging took its arm for free after one turn of the
  clip — a cup handed to that hand on a turn jumped into the raised one. Give `until` to keep a
  gesture going.
- **Director, a `follow` camera leads the way they go**: the lead room was always on the right, so
  someone running to the left ran at the picture's edge with the empty half behind them. It is in
  front of them now: the way they are going, else the way they face.
- **Desktop release workflow**: it asks again, for up to a minute, for the draft release it has
  just created before giving up.

## [0.6.1] — 2026-12-09

### Added

- **A demo video of animeStudio Desktop** (`examples/desktop-demo`): two minutes through the app
  with "The Queue", a 36-second wordless city short kept as a desktop project (`project/`,
  generated by `story/`), with an English narration. It is recorded from the app's own UI by a
  script, over a host that shows no file of the machine.
- **Director, set layers in depth**: a set layer takes a `z` (`SetLayer.z`, default −10) and is
  drawn among the cast, the props, the furniture and the vehicles — a shelter's glass in front of
  who waits under it, a road under the far lane's traffic.
- **Core, `clock` on a scene**: what the scene's time 0 is on the clock of the film it is a part
  of. Blinks, breathing and sway run on that clock, so a character keeps its rhythm from one shot
  to the next; the director writes it for every block. `behaviorSeed`, `blinkTimes` and
  `BLINK_DEFAULTS` say when a rig blinks; `CharacterInput.clock`.
- **Core, lettering stays readable**: `<text>` in the art of a drawing shown mirrored (an actor
  facing the other way, a vehicle driving left, a prop turned round with its holder) is turned
  back about its own anchor, in the place and with the lean the mirrored text would have
  (`readableText`, `readableNodes`; `<text data-mirror="keep">` stays mirrored).
- **Kit, the shocked mouth**: the mouth, teeth and tongue of a cartoon face have a `shock` shape
  (`SHOCK_MOUTH`): a tall O inside the face, its top lip arched over the corners, no teeth.

### Changed

- **Kit, the `gape` emotion is a shocked face** on the modern, painted and flat styles: eyes wide,
  brows up, the mouth the shocked O on a jaw dropped a little. It used to draw a wide, flat-topped
  mouth with a row of teeth, which read as a laugh. The big mouths (swallowing something whole, a
  scream, a yawn) are the `jaw` control's, as before; anime faces keep their own shock mouth.
- **Director, fixture clips follow one another**: a fixture's clip holds its last pose to the end
  of the block, and a later clip of that fixture takes over from the held pose (0.15 s), keeping
  what it does not animate. It used to fade the earlier clip out, so the fixture passed through
  the set's looping clip on the way (a bus drifting towards its "away" pose between two clips).

### Fixed

- **Director, scenes run to the cut**: a block's scene ended a lead (0.25 s) before the next
  block's first line while its shot ran to that line, so every shot froze on its last quarter of a
  second and music beds and sounds dropped out before a hard cut. Actions, clips and audio now go
  on to the shot's last frame.
- **Core, a held prop appears with its holder**: a prop in a hand takes its holder's opacity — it
  is no longer drawn before someone who waits out of the picture has come in, and fades with them.
- **Director, blinks and eye darts in a wordless staging**: eye darts were seeded by the dialogue
  line and the rig's blinks restarted with every scene, so a staging without dialogue blinked
  irregularly (and sometimes twice in a row after a turn). Darts are seeded by the character on
  the film's clock, blinks run on it across cuts, and a rig blink within 0.6 s of a turn's blink
  is left out.
- **Editor, scenes**: while a scene's files are still being read, the Files list and the stage
  say they are loading instead of listing every character and sound as missing.

## [0.6.0] — 2026-12-09

### Added

- **animeStudio Desktop** (`apps/desktop`, Tauri 2): a visual editor for whole productions on
  macOS, Windows and Linux. A project is a folder of plain engine documents (cast, sets, scenes,
  sequences, audio, assets); the workspaces are Project (dashboard, project-wide validation), Cast
  (characters from a look — cartoon, anime, animals, birds, blobs, living props — randomize,
  rebuild, import), Character (the rig editor), Sets (templates, layers and props on a stage,
  parallax preview), Scenes (stage and action timeline), Sequence (shots, trims, splits,
  transitions) and Export (MP4, WebM, MOV, GIF through the machine's ffmpeg, or PNG frames, with
  the audio mix; a render queue). Undo per document, autosave, `.animestudio` project archives, a
  command palette, light and dark themes. Installers are built for every release by
  `.github/workflows/desktop-release.yml` and attached to it; they are not signed. Guide:
  [docs/DESKTOP.md](docs/DESKTOP.md); demo: `examples/desktop-demo`.
- A logo: the play button that came alive — a play triangle with a cartoon's eyes, its earlier
  frames ghosted behind it (onion skin), on a sunset tile — with a hand-drawn geometric wordmark
  (`docs/images/logo.svg`, `logo-dark.svg`); it is the desktop app's icon on every platform
  (`apps/desktop/icon/animestudio.svg`, a small-size drawing for 16–32 px).
- Editor, scenes: a stage with direct manipulation — a Place tool (select, drag, scale, flip and
  nudge actors, props and layers; each drag one undo step) and a Camera tool (a world view with the
  camera's frame to drag and zoom, **Key camera** writing a move at the playhead), 16:9 / 9:16 /
  safe-area guides, block durations dragged on the timeline, and rigid bodies simulated while
  scrubbing (`@anime-studio/rigid` loaded on demand).
- Core: `bones.<id>.hang` (0..1) — a bone that hangs from its joint under gravity: turned in the
  picture towards straight down by that share of the angle, at most 95°, on the posed and projected
  skeleton, so a limp hand hangs down from every angle a 2.5D rig is drawn from.
- Core, `solid` parts: bodies of one material and ink (`join`, the same `stroke` and
  `strokeWidth`) are one piece — outlined together with one line round them all and painted whole
  underneath, a line inside the piece only where one body folds over another (a forearm over its
  upper arm): no notch or stray line at a bent elbow. `SolidBody.open` (`{ bone, t, at?, r, on? }`)
  leaves the outline open at the end of a limb another drawing goes on from; `on` centres the
  opening on a point of a 2D bone's drawing (a hand's heel), so it turns with a bent wrist.
  `drawSolid` takes `at2d` (`SolidAt2d`) for it; `fieldStroke` takes `core` and `min`.
- Core: `rig3d.foreshorten` — bones drawn as a volume (a torso) whose drawing still shortens along
  the bone as the projection shortens it, so the shoulders and the neck stay on a torso leaning
  towards the viewer.
- Kit: `Gait.rock` — the creep's torso rocks once a step (back as the foot reaches out, in over the
  front foot); `EMOTION_GAPE` (0.5), the weight of the gape the `gape` emotion draws.
- Director, props in the hand of a 2.5D rig: the grip is in the palm (new kit anchors `palm` /
  `palmB`), not at the wrist, so the fist closes round the prop instead of the prop going through
  the forearm. How a prop is carried now follows its kind: a flat two-sided one
  (`kit.props.<kind>.back`: a phone, a card) faces its holder — the camera sees its back, tilted to
  the face when held up; a long one (a bat, an umbrella: a `top` point far from the `grip`, or
  `carry: "down"`) hangs down and forward from the hand and leans clear of the face when held up;
  anything else (a cup, a bottle) is carried upright in front of the body on a raised forearm held
  against the walk (`carry: "up"` forces it). A hung prop (`hang`) hangs from its `grip` point
  (a bag by its handle) when no `hang.point` is given.
- Director, hand in hand on 2.5D rigs: `hold` of people stands them side by side — the taller one
  farther from the camera, half hidden by the nearer one, the hands joined between them — and the
  row walks, runs and exits as one at the slowest one's pace, the farther ones stepping ahead first
  when the direction reverses. `arms: "linked"` walks them arm in arm: the farther one bends the
  arm, the nearer one's hand goes through it to the elbow (new kit anchors `elbow` / `elbowB`).
  Flat rigs keep the hand chain along the picture.
- Director, lying down on 2.5D rigs: `lie` / `sleep` sit down first where the hips will rest — on
  the ground a squat with the feet planted, the legs then out along the floor; on a bed the legs
  swing up onto it — and then lie back, the torso turning round the hips; `getUp` reverses it and
  ends standing where they stood. (It was one rigid turn about the feet, like a falling plank.)
- Director, comedy cutting: `Staging.camera.cut: "hard"` makes every framing a straight cut to a
  locked-off shot (measured once at the cut: no drift while a line is spoken); a `camera` beat takes
  `cut` and `lock` for one shot, and the new `reaction` type cuts to a locked close-up for
  `duration` and back. Core: `camera … frame` takes `lock` (`true` or seconds after the action).
- `freeze`: a scene action (`{ actor, duration }`) and a director beat (`who`, `until?` /
  `duration?`) that hold an actor on one drawing — the comic hold before a punchline.
- Director: props carried on a held arm. `kit.props.<kind>.tray` is carried level on one hand and
  offered by a `hold` beat; `kit.props.<kind>.pull` is pulled along the floor behind its holder
  (a wheeled suitcase: the hand on its handle, its wheels on the floor). Core: `bones.<id>.clipMix`
  takes the clips' motion off a bone, so a held arm does not swing with the walk.
- Director: `Line.audio` / `Line.volume` (the line's voice, spoken by the scene's `say`) and
  `Music.embed` (the bed as a looping, ducking `sound` of every block), so `toon video` renders the
  whole mix; the `sound` beat's `volume` scales a kit sound's own volume.
- Director `check`: a character walking through another on the same ground line is an error.
- Robot trim for the kit's non-human characters: `birdCharacter` and `blobCharacter` take
  `robot` (`true` or a `RobotTrim`: `metal`, `led`, `eyes`, `antenna`, `plates`, `pistons`). A robot
  bird gets LED eyes, an antenna with a glowing bulb on a spring, a bolted plate on the back of its
  head and on its chest, metal wings with rivets and piston legs; a robot blob gets LED eyes, a
  chest plate with a vent and antennae with LED bulbs. The LED eyes keep the eye variants, so
  blinks (a shutter) and emotions work unchanged, and `idle` pulses the bulbs. The pieces are
  exported for hand-written rigs: `robotTrim`, `robotPalette`, `ledEyePair`, `panel`, `piston`,
  `antennaArt`, `headPlate`, `rivet`.
- `CartoonLook.noseColor`: the whole nose painted one colour (a clown's red ball with
  `nose: "round"`, a drinker's red nose), in every view and style.
- `CartoonLook.backpack` (`CartoonBackpack`: `{ shape?, color, trim?, emblem? }`): something worn
  on the back — `pack` (a school backpack, the default), `box` (a courier's thermal delivery box)
  or `coffin` (an upright hexagonal coffin, wider at the shoulders) — on two straps over the
  shoulders, down the chest and round under the arms. Solids on the torso's bone: it follows every
  pose, sticks out behind in profile, shows its edges and the straps from the front and the whole
  box with its emblem (a cross, a plate, a pocket) from behind, the arms passing in front of it or
  hidden behind it by depth. `cartoonInfo`'s measured `extent` grows with it; `depth` does not.
- `birdCharacter`: a `bob` clip, the standing head-bob (the head thrusts forward and holds, then
  pulls back and holds).
- `examples/robot-chicken`: Tinpeck, a robot chicken built with the trim, and its model sheet.
- `MouthStyle.lifts` (`[L, R]`): each mouth corner's own lift scaled. `CARTOON_MOUTH_TURNED`, `PROFILE_TALK` and
  `ANIME_MOUTH_TURNED` are exported.

### Changed

- Kit, the `sneak` walk redrawn after the classic cartoon sneak: the torso rocks (nearly upright as
  the foot feels for the floor, leaning in over it once it is down), the arms go with it — elbows
  drawn back and hands up before the chest, then let forward and down — and the hands hang limp
  from the wrists (`hang`), trailing the arms. It was a fixed lean with the wrists keyed at −70°,
  which bent the hands the wrong way in most views and showed the cut end of the wrist.
- Kit: the silhouette hands' wrist is a round joint (a disc inside the forearm's end), so a bent
  wrist no longer shows a square stub.
- Kit: the `gape` emotion of a cartoon face opens the mouth at `EMOTION_GAPE` (half the big gape):
  a shocked open mouth inside the face. The jaw dropped to swallow something whole (weight 1) and
  unhinged (2) stay on the `jaw` control and the mouth's `gape` shape. Anime faces are unchanged.
- Director, sitting on 2.5D rigs: the hands rest on the thighs with the elbows bent by default;
  `hands: "knees"` keeps the old pose (arms out to the knees). Getting up from furniture, each one
  stands in front of their own seat (two on a sofa no longer slide to the same spot), and off a seat
  seen from the side the legs are solved along the rise, so the feet stay on the floor.
- Kit: a heavy look has no roll under the jaw (the double chin) any more — it read as a band
  between the head and the collar, a ring round the neck from the side. The weight shows in the
  face as fuller cheeks and a neck thicker across the shoulders only (as deep as a lean one: as
  thick front to back it stood from the side as a column nearly as wide as the jaw).
- Kit: the neck of every style stands in the middle of the shoulders, straight up under the middle
  of the skull, and runs down into the torso's top. In the `flat` and `painted` styles it was set
  back and leaning, and in profile its end showed as a square stub behind the chest — a neck broken
  off the body.
- Kit: hands go on from the forearm on every arm of one line. A bare forearm's outline is left
  open round the hand's heel (`SolidBody.open`), so a hand drawn under its own arm (the far hand,
  a hand behind the body) no longer sits under the arm's round end with a line across the wrist.
  The `flat` style's hands are now the one-silhouette hands of the TV styles (three fingers and a
  thumb, welded into the tube arm and at least as wide as it), with the wrist patch and the
  mirrored drawings by view; they were palm-and-fingers pieces centred on the wrist.
- Kit: a face fully side-on keeps its near eye, brow and mouth in every style (drawn as from
  `PROFILE_EYE`, 68°, now exported). Only round and anime eyes did: a `flat` or `painted` profile
  had no eye.
- Kit, arms of the TV styles: the shoulder is a cap inside the torso's outline under the sleeve,
  the upper arm and the forearm are one piece (see the solids above), and the arm's drawing follows
  the torso as it leans (`rig3d.foreshorten`).
- Director `check`: sitting down on the floor and lying back are not "walking backwards"; snoring
  Zzz stop when the sleeper gets up.
- `cartoonCharacter` (TV-cartoon styles): the mouth reads turned towards a profile. In `profile`
  and the angles from `q24` to `side` it keeps 0.8 of its front width (`CARTOON_MOUTH_TURNED`; the
  near corner moves out over the cheek, the far end at the front of the face; it was a dot about
  12% of the head wide), the far corner under the nose lifts less so a smile and a frown bend the
  near one, and the visemes open to 11% of the head's height for `D` (`PROFILE_TALK`; C, E and H
  at least 6%, about 7% and 4.6% before) — down past the chin's outline if they must, as a drawn
  profile's jaw drops, never into the nose. `front` and `half` are unchanged; anime faces keep
  their own rule.

### Fixed

- Director: a kit sound's `volume` (`kit.sounds.<name>: { src, volume }`) was dropped by the
  `sound` beat; a `hold` of a prop while the near hand carries something uses the far hand; an
  entrance through a door of the set (`mark.door`) is no longer reported as appearing in the frame;
  a held prop's jump is measured from the hand that holds it.

## [0.5.3] — 2026-12-06

### Fixed

- The npm packages of 0.5.2 were published without being built and carried 0.5.1's code. 0.5.3 is
  0.5.2 rebuilt: install it to get every change listed under 0.5.2. The source is unchanged, and
  0.5.2 is deprecated on npm.

## [0.5.2] — 2026-12-06

### Added

- Speech balloons: a `speech` fx draws a comic balloon with `text` over an actor (or at a scene
  point: a voice from off screen) in three looks, `style` `say` (rounded, curved tail), `think` (a
  cloud with trailing puffs) and `shout` (a spiky burst). The text wraps into balanced lines, the
  balloon is sized from its letters (capitals wider; a shout's spikes clear the text), leans the
  way the speaker faces and never mirrors. `say` takes `bubble` (`true`, `think`
  or `shout`) to show its line's `text` in one for the line's length: dialogue without voices.
  New exports `SPEECH_STYLES`, `GLYPH_FX` and `wrapSpeech`.
- `examples/story-0.5`: "Out of Line", a 3-minute short film with a plot (`pnpm story:0.5`). A doodle girl
  chases her dog through Cartoon Town, a painted meadow and a rainy anime alley, and each world
  redraws her in its own style. It is told in pantomime and speech balloons, and its score and
  effects are synthesized in code.
- **Kit**: `quadrupedGait` takes `flight` (a run's swing: follow-through, tucked carry, reach and
  paw back), `hop` / `hops` / `hopPhase` (the body rising in the suspensions) and `lean` (a hoof
  landing tilted about its toe); `gaitCrouch(g, legs)` gives the crouch a gait needs for its legs
  to reach every planted position.

- **Core**: zigzag IK chains — `ik[].zigzag: true` on a three-bone chain (a quadruped's hind leg:
  thigh, gaskin, cannon) turns the last bone with the first, so the two joints open and close
  together; neither joint passes the straight line.
- **Kit**: `quadrupedGait` takes `tip` (the body tipped nose-down), `tailLift` and `tailBones` (the
  tail streaming out behind, its bones following through).
- **Kit**: `quadrupedGait` takes `flight` (a run's swing: follow-through, tucked carry, reach and
  paw back), `hop` / `hops` / `hopPhase` (the body rising in the suspensions) and `lean` (a hoof
  landing tilted about its toe); `gaitCrouch(g, legs)` gives the crouch a gait needs for its legs
  to reach every planted position.

### Changed

- Human characters, anime style (all three registers): the face is flat skin. The cel shadow that
  covered the far cheek, the jaw and the chin of a pointed anime face (it read as a stain or a
  beard) is now a rim down the far cheek and under the jaw, with the hair's cast shadow; the body's
  shading is unchanged. `PieceOpts` has a new optional `shadeAt` (how far a surface turns from the
  light before `piece` shades it).
- Human characters, shaded styles (`painted`, `anime`, any style with `shade`): the far hand is
  painted in the skin's own colour, like its arm. It was a shadow tone, so the hand (and, in the
  anime style, the lower forearm drawn with it) read as a glove with a seam across the forearm.
- Human characters, anime proportions: the shoulder line slopes from the base of the neck to the
  shoulders' ends instead of a straight bar with square corners, and the arms are fuller (upper arm
  × 1.22, wrist × 1.15; the hands keep their size), so they no longer read as sticks beside the
  torso. Look fields, bones, parts, controls, clips and anchors are unchanged; an anatomy passed
  with `anatomy` is drawn as given.
- `heavy` on a `CartoonLook` is weight all over the figure, in every view and style, not a belly
  seen from the side alone. From the front the trunk is wider and rounder, with love handles and
  a belly that widens the waist and hangs over the waistband; the hips, thighs and calves and the
  upper arms fill out (on top of `limbs`), the shoulders carry the arms a little wider and the
  arms hang clear of the belly; the face has fuller cheeks, a soft double chin under the jaw and a
  thicker neck, the head the same size. On a `female` look more of the weight goes to the hips,
  the thighs, the upper arms and the bust and less to the front of the belly, so she reads heavy,
  not pregnant. The shirt now ends in one clean line under the belly — trousers, shorts and
  skirts come out from under a flat roll over the waistband instead of a wavy seam, and a
  skirt's waistband no longer pokes out in the walk. `cartoonInfo().depth.front` and the `chest`
  anchor follow the deeper belly. A look with `heavy` 0 or absent is drawn byte for byte as
  before; look fields, bones, controls, clips, anchors and part ids are unchanged.
- `examples/story-0.5` ("Out of Line"): voices, score and sound effects generated with ElevenLabs
  (`eleven.ts`: every spoken line, one score cue per act timed to its shots, the effects; cached by
  a hash of each request so a rerun spends nothing; `sound.ts` stays the offline fallback). Lines
  play with their balloons and lip sync from the voices' character timings (`cuesFromAlignment`),
  the music ducks under them. Fixes: a cleaner doodle face (oval eyes, a button nose, graphite
  hair) and redrawn rifts and vortex; Miso the cat naps, wakes, paws, shakes off the rain and flees
  the storm (animal clips); the dawn hand-off is a reach to Comma's mouth (no snap) and the
  home toss is aimed so the ball's arc meets his mouth; Nib stops short of the fallen crates and
  Comma is hidden behind them; the florist no longer crosses Nib; readable laptop lines in the
  closing desk shot; no corner link on the end card.

- **Kit**: an animal's hind leg has a stifle joint. The thigh and the gaskin were one rigid piece
  (the leg bent only at the hock, so it stood as a straight stick when stretched and folded as a
  wide block); they are now two bones and two drawings (`legF1` the thigh, the new `shinF` the
  gaskin, `legF2` the cannon; parts `thighF`, the new `gaskinF`, `cannonF`; the same on the `B`
  side) on a zigzag IK chain, so the leg keeps its lightning bolt — stifle forward, hock back —
  in every gait and pose. The standing drawing, the IK chains' names and targets (`ik.footF`,
  `ik.footB`: still the ankle), the anchors and the walk/trot/sneak tracks are unchanged; legs
  bend more at the stifle than before where they used to bend at the hock only (a bear's walk).

### Fixed

- `getUp` no longer crouches the actor from the start of the scene: the sit-up's lowered hips held
  from time 0 (before their first key), so a character who fell later stood in a crouch until then.
- `toon video` / `Rasterizer`: a faded group holding a faded text (a doodle's `{ }` at 0.8 inside a
  group at 0.8) no longer aborts the render with a resvg panic; such a group is not padded. Nor
  does a faded shape outside the frame under a filter (a posterize impact frame over a set with
  lit windows off screen): a plain shape there takes its opacity as `fill-opacity`, the same pixels.
- Two-handed carries (`boxFit` + `also: holdBoth` + `carry`): the far hand gripped nothing — it hung
  open in the middle of a tray, drawn over the loaves, from a three-quarter view. A grab whose `fit`
  puts its two points on two hands is now a carry: the prop sits centred between the hands,
  foreshortened as the body turns, both hands are held on its two points (in 3D, at their own
  depth), the `also` hands close on it (`grip`), a hand on the far side of it is drawn under it, and
  a holder facing left or seen from behind gets the prop mirrored instead of upside down. The kit's
  `carry` holds the hands clear of a heavy look's belly (seen from the side they were inside its
  outline, the tray drawn behind the body). New `carryHold`; `ikTarget` holds take a `depth`.
- **Kit**: running animals no longer rear up and bunch their legs. The `run` / `gallop` clip of
  every `animalCharacter` species is redrawn: the body stays near level (the trunk pitched up to
  12° in a horse's gallop and 45° in a rabbit's bound, now under 5°), the front legs no longer
  fold up into the chest as two stubs, the hind feet land behind each other instead of at one
  point, and the legs stretch out front and back. A rotary gallop (dog, cat, fox, bear, dragon) has
  an extended and a gathered suspension with the back hollowing and arching; a transverse one
  (horse, hog, sheep) one gathered suspension and a stiff back, the hooves landing in line with
  their legs; a rabbit and a mouse leap. In the air a front leg folds under the shoulder and is
  carried forward folded (it never trails back under the belly toward the hind legs, and it does
  not wait stretched out in front); a hind foot comes under the hip before it rises. The horse's
  gallop follows Muybridge's "The Horse in Motion" frame by frame (the footfalls spread so the
  four legs read apart); the neck stretches forward and the head pumps, the body is tipped level,
  the back flexes a little and the tail streams out behind. The feet are on the ground about a
  fifth of the cycle; the speeds (`animalSpeed`) are unchanged. A rabbit's and a mouse's hop (`walk`, `trot`) rocks a few
  degrees instead of rearing, and the heel no longer sinks under the hip.
- Anime mouths (every register, every angle) read as drawn mouths, not pasted shapes. Open mouths
  are cups (`MouthStyle.shape: "cup"`: a flat top lip over a round lower edge, a dark inside, a
  tongue mound, the teeth one even band and none in `o` / `u`) with a fine lip line (0.7 of the
  outline) instead of pointed lenses ringed in ink, and `smile` is a closed line. On a face turned
  away the mouth keeps a readable width — its near corner moves out over the cheek — where it was a
  dot or a heart-shaped blob on the face's edge. The `gape` emotion on an anime face is the shock
  mouth of TV anime (`ANIME_GAPE`): a small soft trapezoid on the mouth's line, wider than tall, a
  dark inside with a small tongue and no teeth, the face keeping its outline (the chin barely
  drops, no cel shadow on the jaw) — the wide eyes carry the shock; on a turned face its far side
  is shorter and clear of the cheek. It was the cartoon gape, a mouth from cheek to cheek on a jaw
  rounded out to the head's width. `scared` opens the mouth a little, its corners down (it was a
  closed line). Long anime hair behind the far cheek of a turned face no longer draws broken
  strokes over the cheek's outline down to the chin. `gapeMouth` takes `tongue` (its size). The TV
  register's hair shine is a ring of light (a smooth upper edge, a pointed lower one, tapering at
  both ends) where an even wavy stripe read as a stray line over the fringe. New exports
  `cupFrame` and `ANIME_GAPE`; `mouthInside` takes the mouth's `style`. Anime drawings change;
  the other styles are untouched.

## [0.5.1] — 2026-12-05

### Changed

- Animals redrawn: every `animalCharacter` species (dog, cat, fox, horse, hog, rabbit, bear,
  sheep, mouse, dragon) is now built like a real quadruped — a ribcage, a pelvis and a head on a
  flexible spine, a back line with withers and croup, a belly tuck-up per species, the chest's prow
  in front of the front legs, a neck at the species angle, tapered legs with the front elbow back
  and the hind stifle forward and hock back, paws, hooves, trotters, claws or plantigrade feet, and
  the far legs a darker tone set apart from the near ones. Relative sizes are sensible (the horse
  the tallest, the bear smaller than before, the mouse tiny). A new `half` (three-quarter) view;
  `meta.kit.anatomy` records the masses and joints; the `hand` anchor sits at the front toe.
- Animal gaits: the walk is a true lateral sequence (hind 0, fore .25, other hind .5, other fore
  .75), the trot moves diagonal pairs, the gallop stretches and gathers the spine, rabbit and
  mouse bound; hips and shoulders bob as two offset balls, the head lags and the tail follows
  through, and planted feet never slide. `QuadrupedGait` takes optional `shoulderPhase`, `spine`,
  `stretch`, `toe` and `center`; existing gaits written for it work as before. Bone, part, control,
  clip and anchor names are unchanged.
- Animal drawing, second pass: clean cartoon shapes instead of lumpy outlines. Outlines are smooth
  curves from a few anchors, legs are slender tapered pieces (stocky for hog and bear) that merge
  into the body as one silhouette with no seam lines inside it (each limb piece is an ink part
  under a fill part: `thighF` / `thighFInk`, `cannonF`, `pawF`, `upperArmF`, `forearmF`, `handF`,
  and the `B` side), one even line, finer on the smallest animals. Every species has its own head
  in profile and from the front — muzzle, nose, ears and eye style (a white eye with a pupil for
  the dog and the sheep, slit irises for cat, fox and dragon, glossy bead eyes for the others) — with one eye in
  profile, brows that act, and a profile mouth whose lower jaw is its own piece under the head
  (`jaw`, `jawInk`, `smile`). Flat-footed animals (bear, rabbit, mouse) stand on a heel with the
  whole sole forward of it, so the sole stays flat through the walk. The `AnimalLook` fields,
  species, bones, controls, clips and anchors are unchanged; part ids of the old drawing
  (`legF`, `armF`, `muzzle`, …) changed with the art.

## [0.5.0] — 2026-12-05

Two new ways to draw anime, inspired by the line of shōnen adventure TV and of hand-drawn feature
films (styles only, no characters), and a new promo. Everything written for 0.4 works as before:
the default anime drawing is unchanged.

### Added

- Anime registers: `cartoonCharacter(look, { style: "anime", anime })` (also `humanCharacter` and
  `humanInfo`) picks how anime is drawn. `tv` (the default) is the modern TV-anime register, the
  same as before. `adventure` is a shōnen adventure register: round eyes with a heavy upper lid
  and a small black pupil, thick angular brows, a very wide crescent grin filled by one white tooth
  band for happy and joy, a big red-brown shout for angry, a one-stroke nose, angular hair (straight
  locks with sharp points) with no shine, a thick near-black line (2.9) and saturated clothes, a
  wiry long-limbed body with big hands. `film` is a hand-drawn feature-film register: a round soft
  face, small dark oval eyes with one glint (a lid line on girls and adults only), thin high brows,
  a tiny nose, dark brows over the bangs, rosy cheeks, a calm mouth that opens into a big laugh with a tongue, hair in large
  masses with one soft highlight, a thin line in a darker shade of each fill, a soft shadow and a
  muted palette. New exports `animeStyle(register)` (the register as a `CartoonStyle`),
  `ANIME_REGISTERS`, type `AnimeRegister`; `CartoonStyle.anime`; `MouthStyle.table` (extra mouth
  shapes added to a rig's mouth table, with an optional `sag` of the top lip); `mouthPath` takes
  that `sag` as an optional last argument.
- A new promo, `examples/promo-0.4` (53 s, cut on the music's beats), now the README's main video.

### Fixed

- `toon video` no longer crashes (resvg abort) on a fading group that holds a blurred shape (an
  `aura` effect fading in): `guardOpacity` does not pad such groups.

## [0.4.0] — 2026-12-05

▶ [What's new in 0.4 — the video](https://github.com/denerFernandes/animeStudio/releases/download/v0.4.0/whats-new.mp4) (40 s, rendered with `toon video`).

This release brings both the 0.4 roadmap ("an anime toolkit") and the 0.5 roadmap ("beyond humans
and code"): the anime style, timing and compositing, particles and an effects library, animals and
creatures, deformers and drivers, PSD/Krita import, Lottie export, the editor's scene tools, format
migrations and the documentation site.

Upgrading: the fields marked *experimental* in the [stability table](docs/FORMAT.md#stability) are
new in this release and may still change in a minor version; everything written for 0.3 keeps
validating. `humanCharacter(look)` now builds an anime character on the 2.5D pipeline (twelve angles)
from the same `HumanLook`. Its drawing and its parts change; the previous flat drawing is kept as
`humanClassic(look)`, so switch to that name to keep a character exactly as it was.

### Added

- Deformers on characters (`deformers` in `*.toon.json`, FORMAT 2.11b): warps of whole parts'
  drawings — any part type, every shape of its art (rects, circles, ellipses, lines and polygons are
  converted to paths; nested transforms followed) — written back as plain SVG path data. Types:
  `lattice` (a 2–8 × 2–8 free-form deformation grid, Bernstein or bilinear, control points animated
  as `deformers.<id>.points.<i>.x|y` or bound to bones), `bend` (an axis curled into an arc), `bulge`
  (swell / pinch), `squash` (volume-keeping stretch with taper) and `curve` (the art carried along a
  spline through points that follow bones: a one-piece tail). At rest a deformer leaves the drawing
  untouched byte for byte. Exports: `poseDeformer`, `deformNode`, `deformMarkup`, `deformPathData`,
  `deformTemplate`, `writeTemplate`, `shapeToPathData`, `subdividePath`, `parseTransform`,
  `compileDeformers`.
- Driven keys (`drivers`, FORMAT 2.11c): a driver channel of the solved pose — or the weight of a
  pose control's pose — mapped through a curve and added to a morph weight, a deformer channel, a
  bone or an IK target (an elbow's angle swelling the bicep, a head turn bending the ears). They run
  after IK and again after baked physics. Exports: `applyDrivers`, `compileDrivers`, `driverValue`.
- The editor edits `deformers` and `drivers` as JSON sections, offers deformer channels in "add
  track", and keeps them valid when bones and parts are renamed or deleted. `toon describe` lists
  deformer channels and driven keys.
- `examples/characters/pom.toon.json` and `examples/scenes/pom-deformers.scene.json`: a critter
  using every deformer type and driver (a lattice head turn, a whole-body squash, bending ears, a
  curve tail, popping eyes, a bicep corrective).
- A deterministic particle system: the `particles` script action (FORMAT §3.4b). Every particle is
  born from a seeded hash and moves in closed form (gravity, wind, linear drag, sway, spin; ground
  hits by bisection), so any frame is computed on its own, in any order. Rate and burst emission
  with `prewarm` and a cap on particles alive (`max`); point, line and area emitters; size, opacity
  and colour over life; shapes `circle`, `streak`, `drop`, `flake`, `leaf`, `confetti`, `spark`,
  `debris`, `puff` (overlapping puffs share one outline) and `bubble`; a ground line with `bounce`,
  `stop` or `die` (and rain splashes); attachment to an actor anchor or a prop, emitting only while
  it moves (`whenMoving`) and inheriting its velocity; `world`, `local` or `screen` space; `behind`
  or `over` the actors. Presets in the flat cartoon style: `dustTrail`, `sparks`, `debris`, `rain`,
  `snow`, `leaves`, `confetti`, `smoke`, `bubbles`. Particles off the frame are culled; a full-frame
  rain costs about 2 ms a frame to evaluate. Core exports `compileParticles`, `particlesMarkup`,
  `particlesEnd`, `resolveParticleSettings`, `particleSeed`, the `PARTICLE_*` constants and
  `ParticlesActionSchema`.
- An effects library for the `fx` action, drawn as 2D anime FX: `fire`, `smoke`, `splash`,
  `explosion`, `beam`, `magicCircle`, `shockwave`, `lightning` (FORMAT §3.4). They take `layer`
  (`behind` / `over`; `magicCircle` lies behind its actor's feet by default), `to` (the target of a
  `beam` or the start of a `lightning` bolt: an actor, a prop or a scene point, followed every frame)
  and `tilt` (how round a ground ring looks). Core exports `EFFECT_TYPES`, `EFFECT_DURATIONS`,
  `EFFECT_ANCHORS`, `EFFECT_LAYERS`, `isEffect` and `effectMarkup`.
- Anime timing on demand (FORMAT 3.8). The `timing` action changes the frames per drawing (ones,
  twos, threes) from a frame on, for the whole scene or one actor; the drawings are counted from the
  frame it takes effect (`twosAt`, `TimingSpan`). The `afterimage` action leaves tinted, fading
  copies of an actor's past drawings behind a dash. The `stretch` action squashes or stretches an
  actor's whole drawing at an authored moment (area kept, one spring back). The `smear` action turns
  smears on for one actor over a span.
- Held keys: `ease: "hold"` holds a key's value until the next key snaps in (scene tracks and clip
  keys); a clip's `stepped: true` holds all its keys (FORMAT 2.11).
- Real impact frames: `impactFrame` takes `style: "silhouette" | "invert" | "posterize"` (the
  default `flash` is unchanged). Silhouette draws actors, props and what is in front as solid ink
  shapes on a plain backdrop, the tones swapping halfway (FORMAT 3.4).
- Looping and sliding backgrounds: layer `tile: { x?, y? }` repeats the art over the visible plane,
  layer `scroll` slides it, and the `scroll` action eases a layer to a new speed. Used together,
  they make hold-and-slide runs (FORMAT 3.9).
- Compositing fields on layers, props and actors: `blend` (CSS blend modes), `filter` (`blur`,
  `glow`, `brightness`, `saturate`), `clip` and `mask` (sanitized shapes in scene, screen or local
  space). `RenderNode` gains `blend`, `clip` and `mask` (`NodeComposite`), which `frameToSVG`,
  `<ToonFrame>` and `prefixFrame` honour (FORMAT 3.10).
- `anime.ts` building blocks are exported from core: `impactFilter`, `afterimageFilter`,
  `stretchMatrix`, `scrollOffset`, `tiledMarkup`, `itemFilterDef`, `clipDef`, `maskDef` and the
  rest (API.md).
- `examples/anime-0.4/build.ts`: demos of the above with the kit cast (stills and clips).
- `@anime-studio/import-psd`: characters from layered raster drawings — Photoshop `.psd` / `.psb`
  (RGB or greyscale, 8 or 16 bits) and OpenRaster `.ora` (Krita, GIMP, MyPaint) — with the
  `import-svg` naming convention. `bone:` layers are painted strokes (joint to tip) or dots, parts
  embed their pixels as cropped `data:image/png` images, `switch:` variants, `anchor:` and `origin`
  dots. `importLayered`, `importPsd`, `importOra`, `readLayered`, `readPsd`, `readOra`,
  `layersToToon`, `layeredFormat`, PNG helpers. A Krita `.kra` is recognised and rejected with how
  to save it as `.ora`. One dependency, `fflate` (MIT).
- `@anime-studio/lottie`: characters and scenes → Lottie (bodymovin) JSON. `lottieFromScene` samples
  the engine's frames into nested layers (null layers for groups and bones, parts hanging on their
  bone), switch variants as stepped-opacity layers, per-frame paths (morph, hose, skinned, 2.5D) as
  animated paths, gradients, dashes and embedded PNGs as image assets; `lottieFromCharacter`
  exports one seamless cycle of a clip; `validateLottie` checks the structure. Lighting, cel shading,
  filters, masks, clip paths and text are not exported (warned).
- `toon import <drawing>` (`.svg`, `.psd`, `.psb`, `.ora`) and `toon lottie <scene|character> -o
  out.json` (`--clip`, `--from`, `--to`, `--fps`, `--width`, `--height`).
- Editor: a scene workspace — open a `.scene.json` with its characters, cues and audio, play it with
  the engine and the audio, and edit its script on a dopesheet (rows for the camera, actors, props,
  scene and audio; blocks as long as the engine plays them, stacked when they overlap; waveforms;
  drag to retime, add from templates, edit in a form or as JSON, delete, duplicate; invalid blocks
  outlined; save validated). A curve editor for clip tracks (every ease, `step` holds, bezier
  handles) and a pose library (save, apply, copy / paste, export / import).
- Format migrations: `migrateDocument` (core) brings a document of an older format `version` up to
  the current one on a copy and refuses a newer one with a message saying to update; the validators
  and every CLI command apply it when they read a document, and `toon migrate <file…> [-o]`
  rewrites files. `FORMAT_VERSIONS`, `MIGRATIONS`, `Migration`, `MigrationResult`, `MigrationError`.
  Every format is still at version 1 (no steps yet).
- Stability tiers in FORMAT §6: the fields new in 0.4 are marked experimental (their names and
  defaults may still change in a minor release); everything else is stable.
- Non-human characters in `@anime-studio/kit`, built from a description like `cartoonCharacter`
  and drawn in the flat TV style:
  - `animalCharacter(look)`: four-legged animals (`dog`, `cat`, `fox`, `horse`, `hog`, `rabbit`,
    `bear`, `sheep`, `mouse`, `dragon`) with markings, ears, tails, manes, collars, wings and horns.
    Gaits from `quadrupedGait`: a lateral-sequence `walk`, a diagonal `trot`, a `run` / `gallop`
    (rotary, transverse or bounding, with a suspension) and a `sneak`, all with planted paws under
    `walkTo`; actions `sit`, `lie`, `sleep`, `beg`, `wag`, `sniff`, `bark`, `pant`, `shake`,
    `stretch`, `paw`, `howl`, `jump`, `rear`, and `flap` / `fly` with wings. Controls `emotion`,
    `look`, `mouth` (a hinged jaw with teeth and tongue) and `view` (`profile`, `front`, `back`).
    `animalInfo` and `animalSpeed` give the director's measurements and the natural speeds.
  - `birdCharacter(look)`: songbird, pigeon, duck, chicken and owl — a head-bobbing `walk`, a
    two-footed `hop`, `run`, `flap`, `fly`, `land`, `peck`, `sing`; the lower beak lip syncs.
  - `blobCharacter(look)`: an original jelly monster template (two eyes or one, antennae, horns,
    spots, optional stubby arms) that hops to move, squashes, stretches, melts and jiggles.
  - `livingPropCharacter(look)`: a teapot, mug, table lamp, cardboard box or tin can with a face and
    rubber-hose limbs; a bouncy two-bounce walk, a hop, a lid that rattles, a teapot that pours.
  - Shared pieces: `hopCycle` (whole-body hops planted on each landing), `fitClips`,
    `critterInfo`, `critterEmotions`, `clipSpeed`, `jawMouth`, `frontMouth`, `eyePair`, `browPair`.
- An anime style for `cartoonCharacter`: `style: "anime"` (and the `CartoonStyle` fields
  `eyes: "anime"`, `proportions: "anime"`, `visemes`). Figures six to seven heads tall (fewer for the
  young) with slim tapering limbs and a pointed jaw; modern TV-anime eyes — wider than tall, about
  an eighth of the head's height (a man's narrower, a child's a little bigger), about one eye width
  apart on the middle of the head — drawn with no outline round them: a tapered upper lash line with
  a small wing (and lash flicks and a lid crease on a woman), a short thin lower line, an iris as tall
  as the eye with its top under the lid, tones from `eyeColor` on the look, and a large and a small
  shine on the same side in both eyes; thin brows, a one-tick nose, a short mouth; the hairs `animeSpiky`,
  `animeShort`, `animeLong`, `animePonytail` and `animeTwintails` (tapering locks and bangs as
  volumes, any style).
- New eye variants for every cartoon style: `dot`, `squeeze` (`><`), `spiral`, `sparkle` and
  `teary`. New face details: `blush` hatching, `tears` (`well`, `stream` or `both`), a `sweat`
  drop and an anger `vein` (`FACE_FX`), drawn per head angle.
- A `faceFx` control (`none`, `blush`, `sweat`, `vein`, `teary`, `tears`, `crying`), and the anime
  emotions `dizzy`, `teary`, `crying`, `flustered`, `embarrassed`, `starry`, `blank`, `wince`,
  `fuming` and `nervous` on every cartoon character. `validateScene` lists them.
- A `proportions` control on every cartoon character. `chibi` halves the body and grows the head
  so the figure is `CHIBI_HEADS` (2.6) heads tall; `normal` goes back. On anime faces it also grows
  each eye about its own middle to about a quarter of the head (each eye of each angle is drawn on its
  own bone, `eyeB…` / `irisB…`) and lifts the brows. A pose action with a
  `duration` swaps between them over a few frames. In core, a scaled root now scales a 2.5D body:
  the 3D pose and the solids scale with it (`Rig3dFrame.k`), and the feet stay planted.
- Japanese vowel mouths: `visemes: "japanese"` (the anime default; an option of any style) draws
  the viseme letters as a, i, u, e, o, n and closed (`JAPANESE_MOUTHS`). In `@anime-studio/lipsync`:
  `cuesFromJapanese(text, { start, duration })` for romaji or kana, `japaneseMorae`, `kanaToRomaji`,
  `JAPANESE_VISEMES` and `PRESTON_TO_JAPANESE`.
- `humanLook(look)` (a `HumanLook` as a `CartoonLook`), `humanInfo`, and the `HumanLook` fields
  `build`, `female` and `bottom`, plus the hairs `long` and `twintails`.
- A documentation site: `pnpm run docs` builds, with TypeDoc, the API reference of every published
  package (each package's README as its page), the guides (`docs/`, contributing, changelog), the
  agent skills with their references and a gallery of the runnable examples, the example videos playing in the page, into `site/`; links
  between the pages work on the site. CI validates it (`pnpm run docs --check`: broken links and types
  used but not exported fail), and `.github/workflows/docs.yml` deploys it on every push to
  <https://denerfernandes.github.io/animeStudio/>.

### Changed

- The example character `pip` (`examples/characters`, the hello scene and many tests) is redrawn as
  an original little frog in a raincoat and rain boots; its skeleton, parts, controls and clips are
  unchanged.
- A style on an effect that does not take one is now a validation error (`style` belongs to
  `caption` and `impactFrame` only), and so is a caption style on an `impactFrame` or the other way
  round.
- `humanCharacter(look, opts?)` is `cartoonCharacter(humanLook(look), { style: "anime", ...opts })`.
  `hairTip`, `headband`, `scarf` and `glow` are not drawn on the new figure; `humanClassic` still
  draws them.
- `mouthShapes` reads its viseme shapes from a table (`MouthStyle.visemes` picks the Japanese one).
  The Preston Blair drawings are unchanged.
- Internal: director `direct.ts` split into modules (`packages/director/src/direct/`); no API change.
- Internal: `scene.ts` split into modules under `packages/core/src/scene/`; no API change.
- internal: kit cartoon.ts split into modules; no API change.

### Fixed

- `toon video` and the CLI rasteriser no longer crash (resvg aborts the whole process) on an element
  or group with `opacity` drawn entirely outside the frame; `guardOpacity` in `@anime-studio/cli`.
- The same crash on an element with `clip-path` or `mask` that is drawn off the canvas or clipped
  away (an actor inside a screen-space clip): `guardOpacity` now guards clips and masks too.

## [0.3.0] — 2026-12-05

▶ [What's new in 0.3 — the video](https://github.com/denerFernandes/animeStudio/releases/download/v0.3.0/whats-new.mp4) (30 s, rendered with `toon video`).

Upgrading: a scene that names a pose its character does not have (an unknown emotion or view) no
longer validates; the error lists the valid poses. Everything else written for 0.2 works as before.

### Added

- `toon video <scene|sequence> -o out.mp4`: video export without a browser. Worker threads
  rasterise frames with resvg and stream them in order into ffmpeg with the audio mix. Formats:
  mp4, webm and mov (both with alpha via `--transparent`), gif, or a folder of PNG frames. Options:
  `--from`, `--to`, `--fps`, `--width`, `--height`, `--workers`, `--crf`, `--mute`, `--fonts`.
  `renderVideo`, `Rasterizer`, `mixAudio` and `writeWav` are exported from `@anime-studio/cli`.
- `toon render … -o frame.png` rasterises a still with resvg.
- An audio mix in the engine. The `sound` action gains `duration`, `loop`, `fadeIn`, `fadeOut` and
  `duck` (music that dips under every `say` line), and `from` (start part way into the file, so one
  music track runs on across the scenes of a sequence). `audioGain` and `speechSpans` in core give the
  levels, which `toon video` and both Remotion compositions now play. Audio events carry `kind`,
  and speech carries its spoken `length`.
- `sanitizeSvg(markup)` (core): strips `<script>`, `<foreignObject>` (and `iframe`, `object`, `embed`,
  `meta`, `link`, `base`), `on*` attributes and `javascript:` or external links (`#id` and
  `data:image/…` stay) from document markup, keeping everything else byte for byte. Applied to
  character parts, variants and `defs` when a rig compiles, to scene layer and prop art when a
  scene compiles, and to `importSvg`'s output (with warnings).
- `compileScene` → `warnings`: two `walkTo` of one actor whose time spans overlap; `validateScene`
  reports them as warnings naming both walks.
- `poseNames(rig, control)`, `SceneError.problems` / `.detail`, `SceneProblem`, `SceneWarning`;
  `svgBounds`, `nodeBounds`, `unionBounds`, `Bounds` in core (the kit re-exports `svgBounds` and
  `Bounds`); `PreviewOptions.fit` and `.margin`.
- README: an "Assets and licences" section.
- `pnpm bench` (`scripts/bench.ts`): the per-frame cost of `evaluateScene` and `frameToSVG` on shots
  of the example videos (median and p95, `--json`); see CONTRIBUTING, Performance.
- fx `layer` for `speedLines` and `focusLines`: `behind` (default: over the set, under the actors),
  `replace` (a plain backdrop under the lines) or `over`. A `body` anchor (the chest) for every fx;
  `FX_LAYERS`, `LAYERED_FX`, `FX_DEFAULT_LAYER`, `FX_DEFAULT_ANCHOR`, `BODY_ANCHOR_AT` in core.
- Golden-image visual regression tests (`pnpm test:visual:update` after an intended change).

### Changed

- A pose value a character does not have (`emotion: "dizzy"`, a view it does not draw, a mirrored
  body view `"~half"`) in a `pose` action, a `set` of a pose control or a track is now an error naming
  the valid poses — it used to render the default in silence. Scenes with such values no longer
  validate or compile; the error says what to use instead.
- Validation reports every bad script action (one error each, at its own `script[i]` path) instead of
  the first one; `compileScene` throws one `SceneError` listing them all. Issue messages no longer
  repeat the path.
- `previewScene` / `toon render <character>` frame the character by its real bounds: a tall one is
  scaled down and centred with a margin instead of being cut off at the top.
- The director leaves out the emotion poses a character does not have (its automatic choices) and
  warns about staged ones (`emotion` beats, a cast's `emotion`).
- `walkTo`'s missing-clip error lists the clips.
- Frames evaluate 2–8× faster (a two-character dialogue ≈ 13 ms instead of ≈ 31 ms, a fight ≈ 54 ms
  instead of ≈ 131 ms, in Node on one core) with byte-identical SVG: the 2.5D solids' ray caster
  works out each column's terms once, skips shapes and rays that provably cannot change the drawing,
  keeps the columns of bodies that did not move, and uses a faster `Math.hypot` equal to it bit for
  bit; outlines are traced with numeric keys. A test pins the frames of the benchmark shots, rendered
  in any order, to hashes captured before the change.
- Speed and focus lines are drawn behind the actors by default (they used to streak over faces).
- `burst` is smaller and defaults to the `body` anchor instead of the head; `aura` is drawn as
  smooth, flickering flame with a soft glow, anchored at the feet.

### Security

- `ws` is overridden to 8.23.1 (Remotion's renderer pinned 8.21.0, open to a memory exhaustion DoS).

## [0.2.1] — 2026-12-04

### Added

- Agent skills in `skills/`: `animestudio` (start here), `animestudio-characters`,
  `animestudio-sets`, `animestudio-script` and `animestudio-animation`, with runnable examples;
  installable as a Claude Code plugin (`.claude-plugin/`), with `npx skills add`, or with
  `toon skills install` (the CLI ships them; `listSkills`, `installSkills` in the library).
- The packages are published on npm (`@anime-studio/*`): built to `dist/` (ES modules, types, source
  maps) by `pnpm build`, each with a README and install instructions.

### Changed

- Dependencies updated: zod 4.6, fast-xml-parser 5.12, React 19.3.1, Remotion 4.0.548, Vite 8.4,
  Vitest 5.1, @types/node 26; CI on actions/checkout v7, actions/setup-node v6, pnpm/action-setup v6.
- The npm scope is `@anime-studio` (the published packages); `@anime-studio/lipsync@0.2.0` never
  became available on npm, so 0.2.1 is the first complete set.

### Fixed

- The what's-new video mirrors a character with `flip` instead of an unknown `~half` view (which
  rendered the default view).
- Docs: `modern` is the default style everywhere in the API reference; twelve drawn angles; the full
  list of cartoon emotions.

## [0.2.0] — 2026-12-04

▶ [What's new in 0.2 — the video](https://github.com/denerFernandes/animeStudio/releases/download/v0.2.0/whats-new.mp4) (26 s, made with animeStudio).

### Added

- **Modern TV-cartoon style** for `cartoonCharacter` (`style: "modern"`): one dark ink and one thin
  2.4 line, flat colours, a natural figure about five heads tall (`proportions: "tv"`), straight
  trousers, slim tapering limbs, simple shoes on a flat sole, four-finger hands welded into the
  forearm, big round eyes (`eyes: "round"`), a long skirt with a flat hem, a straight neck, and a
  classic cartoon profile side-on (the face keeps its eye, brow, mouth, moustache and glasses).
- Switch parts take `alt`: other drawings of some variants while another switch part shows a given
  variant — hands drawn mirrored by view, so the thumbs point the right way from the front and back.
- Solid bodies take `join`: no outline where two volumes of one material meet (a sleeve out of a
  shirt, a trouser leg out of the seat).
- **Cartoon runs**: a flight-phase gait (heel kick, knee drive, toe-off), runner's arms designed in 3D,
  a panic `scaredRun`, runs cut to skirts.
- **Knock-downs**: scene actions `fall` (thrown on an arc or tripping where it stands, the back landing
  on the floor from any view) and `getUp`; kit clips `knocked`, `down`, `rise`.
- `ClipInstance.stride`: a `walkTo` seen at an angle takes longer steps instead of whirling the legs.
- A tweened `scale` may go from a number to `[sx, sy]` and back.
- Open-source project files: CI (typecheck, tests, schemas), issue and pull request templates,
  code of conduct, security policy, CODEOWNERS, Dependabot, MIT license in every package.

### Changed

- **`modern` is the default style** when `style` is left out (was `painted`). Pass
  `style: "painted"` or `"flat"` to keep the earlier look.
- Walks for the modern proportions take real strides (feet 0.46 of the leg apart at the contact,
  0.84 s a cycle, the hips dropping into each step, the head a touch late).
- The `wave` gesture lifts the upper arm out at shoulder height and swings the forearm twice a cycle,
  clear of the head.
- Raised arms go up beside the head for any proportions and never through it, big hair and hats
  included; the face clearance covers the whole arm.
- A walk that reverses turns through the front (or back) view instead of flipping in one frame; a
  `view` change with a duration steps through the drawn angles in between.
- Hats sit on the hair: an ordinary haircut shows only below the band.
- 2.5D legs use soft IK near full reach (no knee pop as a planted leg straightens).
- The sneak is a classic cartoon creep (toe first, high knee, hands up in front of the chest).
- `toon render` and `toon debug` simulate rigid bodies like a video render; a malformed time argument
  is an error.

### Fixed

- Zoom never reaches 0; blink intervals and durations are validated; an actor at scale 0 walks at the
  clip's own rate.
- Smoothed outlines no longer bow out along thin, nearly straight limbs.

## [0.1.0] — 2026-10-19

First public version, shown in the [feature promo](examples/promo): the JSON character, scene and
sequence formats; skeletons with IK, physics and squash & stretch; 2.5D characters drawn from volumes
at twelve angles; `cartoonCharacter` from a description; emotions and lip sync; personality walks;
rigid bodies and cartoon FX; lighting and camera; the director, editor, playground, CLI and the
React and Remotion renderers.

[Unreleased]: https://github.com/denerFernandes/animeStudio/compare/v0.8.3...HEAD
[0.8.3]: https://github.com/denerFernandes/animeStudio/compare/v0.8.2...v0.8.3
[0.8.2]: https://github.com/denerFernandes/animeStudio/compare/v0.8.1...v0.8.2
[0.8.1]: https://github.com/denerFernandes/animeStudio/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/denerFernandes/animeStudio/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/denerFernandes/animeStudio/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/denerFernandes/animeStudio/compare/v0.6.2...v0.7.0
[0.6.2]: https://github.com/denerFernandes/animeStudio/compare/v0.6.1...v0.6.2
[0.6.1]: https://github.com/denerFernandes/animeStudio/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/denerFernandes/animeStudio/compare/v0.5.3...v0.6.0
[0.5.3]: https://github.com/denerFernandes/animeStudio/compare/v0.5.2...v0.5.3
[0.5.2]: https://github.com/denerFernandes/animeStudio/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/denerFernandes/animeStudio/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/denerFernandes/animeStudio/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/denerFernandes/animeStudio/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/denerFernandes/animeStudio/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/denerFernandes/animeStudio/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/denerFernandes/animeStudio/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/denerFernandes/animeStudio/releases/tag/v0.1.0
