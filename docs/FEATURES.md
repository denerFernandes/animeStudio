# Features

Everything the engine does, by subject. The [README](../README.md) is the short version; the fields and
functions behind each line are in the [format specification](FORMAT.md) and the [API reference](API.md).

## Characters

- **Characters from volumes**: heads, hair and clothes modelled as simple 3D volumes and drawn
  flat at any angle — turnarounds that always match, cel shading from the volume and coloured
  lines. A TV-cartoon human builder (`cartoonCharacter`) turns through in-between drawings, with
  follow-through and hand-drawn timing (anticipation, overshoot); the whole body acts — the weight
  shifts onto a leg, the spine curves, the head counters, hair and skirts trail —, the default look
  is a broad cartoon (big head and hands, elastic faces; `style: "modern"` for a natural figure) and
  its arms are posed in 3D and kept
  out of the head, and off it in the picture from every angle — raised arms go up beside the head
  for any proportions, big hair included.
- **Hair lock by lock**, in every style: 24 haircuts drawn as tapered locks over the volume of the
  hair, each with its own line and shadow, from the front, the sides and the back; hats, veils and
  tails fit them.
- **Anime characters**: `style: "anime"` — six to seven heads tall, tall round eyes (a tapered lash
  line, an iris under the lid with a deep pupil and a glow, two shines, no outline round the eye), a
  face with an outline of its own from every angle, anime emotions (spiral, `><`, sparkle and dot
  eyes, tears, blush, a sweat drop, an anger vein); `style: "chibi"` — the same drawing with a big
  round head on a small body — and a chibi switch at runtime.
- **Animals, creatures and living props**: `animalCharacter` builds a four-legged animal from a
  description (dog, cat, fox, horse, hog, rabbit, bear, sheep, mouse, or an original dragon), drawn
  as clean cartoon shapes with a head of its own per species, built from ribcage, pelvis and head masses with legs that bend the right way, in profile, three-quarter,
  front and back views, with real gaits — a lateral-sequence walk, a diagonal trot, a gallop with a suspension — and its feet
  planted under `walkTo`; `birdCharacter` (walk, hop, flap, fly, peck), `blobCharacter` (a jelly
  monster that hops), both with an optional robot trim (`robot`: LED eyes, antenna, bolted plates, piston legs), and `livingPropCharacter` (a talking teapot, mug, lamp, box or can). All take
  the same emotions, lip sync, `walkTo` and director as the human cast.
- **Both cartoon styles**: rigid cut-out parts (flat paper cut-out style) and bending limbs (skinned paths,
  procedural rubber-hose limbs), mixable in one character.
- **Skeleton**: forward kinematics, two-bone and FABRIK IK, rotation limits, local
  (non-inherited) squash & stretch.
- **Deformers and driven keys**: warp whole drawings — a free-form lattice (a head turned without a
  new drawing), bend, bulge/pinch, squash/taper, a curve carrying a one-piece tail along its bones —
  and correctives driven by bones (an elbow's angle swelling the bicep), as plain SVG paths.
- **Readable lettering**: text in the art of a rig or a prop reads the right way round when the
  drawing is mirrored — a bus driving left keeps its route number, a character facing left the
  words on their sign.

## Movement

- **Fluid by default**: smooth monotone splines between keys, eased cross-fades between clips,
  accelerate/decelerate locomotion, smooth look-at transitions, cross-faded morph mouths.
- **Cartoon timing**: characters on twos (or threes) over a smooth camera, per-actor overrides,
  moving holds so a held pose never freezes, smears (fast moves stretched along their path,
  swinging limbs drawn as multiples), arcs (a reaching hand travels along an arc) and line boil
  (outlines that wobble every two frames, like pencil) — `animation` in the scene; in the director,
  anticipation and settle (`animation.anticipation`: leans into walks, landing squashes, limb
  overshoots), life (`animation.life`: blinks on head turns, saccades, head nods on stressed words —
  blinks and eye darts keep their rhythm across cuts, on the film's clock, with or without dialogue),
  arcs on IK moves (`animation.arcs`) and takes / double takes (`take`).
- **Anime timing and compositing**: timing keyed inside a shot (ones for the action, threes for a
  hold), held keys for pose-to-pose motion, afterimages trailing a dash, squash and stretch or smears
  at chosen moments, silhouette / inverted / posterized impact frames, looping and sliding
  backgrounds for hold-and-slide runs, and blend modes, blur and glow, clips and masks on any layer,
  prop or actor — all of which render the same in `toon video` and the browser.
- **Personality walks**: sneak, strut, tired, march and scared run for every kit character — built
  from one gait with knee lift, crouch, tiptoe, hip sway, overlapping head lag, arm styles, slump,
  dragged feet and a double bounce (the sneak a classic cartoon creep: crouched and leaning in, big
  slow steps set down toe first and rolled flat, the knee held high at the top, hands up in front
  of the chest), each with a stride measured from its planted feet (no sliding).
- **Cartoon runs**: flight between the steps, the hips lowest at mid-stance, the heel kicked up
  behind and the knee driven through, feet landing flat and rolling onto the ball to push off, and
  runner's arms designed in 3D (pumping from hip to chest, the elbow bent, each hand on its own
  side in every view the kit draws); the scared run is its own panic sprint, the arms flung up and
  out with open hands; in a skirt the runs are cut to the cloth. `walkTo` matches the steps to a
  2.5D rig's view (up to 1.3× the clip's rate), so planted feet stay put in three-quarter views too.
- **Knock-downs**: a `fall` action that throws a character back on a ballistic arc (or trips it
  where it stands) — the hips landing first, the shoulders and head slapping down, one bounce, a
  settle — with the back resting exactly on the floor from any view and facing, a big head lifted
  off it by the neck, the kit's flung limbs (`knocked`) and K.O. pose (`down`), and `getUp` back
  on its feet — sitting up about the hips into a crouch, then standing (`rise`).
- **Physics**: baked spring chains and jiggles with per-bone mass (ears, tails, hair), props hung
  from the hand that swing with the walk (a bag, a bucket, a lantern), plus deterministic Rapier
  rigid bodies for props that collide with characters.
- **Ground surfaces**: characters walk on curved, sloped ground with feet adapting to the slope;
  rigid bodies collide with it.
- **Doors and vehicles that stop** (director): someone goes into a cabin, a house or a bus and is
  gone (`exit … through`), and comes out of it again (`enter … from`), the door opening for them
  and closing behind them; a vehicle pulls in, brakes and stands at a place, then pulls away
  (`vehicle` with `stop` / `until` / `from`), its wheels keeping to the road all the way.

## Speech

- **Lip sync**: Preston Blair visemes from Rhubarb (any language via its phonetic recognizer),
  TTS timestamps, text + audio alignment, text only, or audio amplitude; Japanese vowel mouths
  (a i u e o n) with cues straight from romaji or kana.

## Picture

- **Cartoon FX**: surprise strokes, "!", "?", sweat drops, sparkles, dust puffs, hearts, "zzz",
  anger veins, impact bursts, gloom lines and comic speech balloons (say, think, shout) that follow, flip and scale with characters; big anime
  FX (fire, smoke, water splash, explosion, energy beam, magic circle, shockwave, lightning).
- **Particles**: deterministic emitters (any frame computes on its own) for dust trails, sparks,
  debris, rain, snow, falling leaves, confetti, smoke and bubbles, attached to a character or a prop,
  left in the world or fixed to the screen.
- **Cinematic camera**: moves and curved paths, follow with dead zone and look-ahead, automatic
  framing, punch-in zooms, handheld drift, vertigo dolly zoom, depth of field with rack focus,
  motion blur, scene bounds, shakes and parallax layers.
- **Shots & transitions**: sequences of scenes with cuts, crossfades, fades, cartoon irises,
  wipes and flashes (`*.sequence.json`), also available inside a scene.
- **Lighting**: point and directional lights with additive glow, ambient darkness that lights
  cut through, automatic cel shading on characters (shadow + rim light that follow the pose),
  color grading and vignette — all animatable, all plain SVG.

## Documents and tools

- **Open JSON format** (`*.toon.json`, `*.scene.json`) — written by humans, code or AI, validated
  with precise, actionable errors. See the [format specification](FORMAT.md).
- **Checks the animation, not just the JSON**: `toon check` measures every frame — feet skating on
  the floor, hands stopping short of what they reach for, looks behind the back, speakers out of
  shot — and verifies expectations written from the script (`contact`, `facing`, `holding`,
  Allen's relations between actions), each finding with its span, the measured value and the
  action to fix; appeal hints flag dead starts, missing anticipation and twinned arms. `toon sheet`
  makes a labelled contact sheet and a yes/no acting rubric for a vision model.
- **Visual editor**: rig bones over your art, animate by dragging bones and IK handles,
  keyframe timeline with smooth/eased keys, a curve editor (every ease, stepped keys, bezier
  handles), a pose library with copy / paste, onion skin, undo/redo, live validation — and a scene
  dopesheet: a scene's script as blocks to retime, add and edit, with audio waveforms and the
  engine's preview.
- **Import and export**: characters from layered SVG, Photoshop (`.psd` / `.psb`) and OpenRaster
  (`.ora`, Krita / GIMP) drawings by layer names; characters and scenes out as Lottie JSON.
- **Remotion** adapter, React renderer, SVG string renderer, CLI and a live playground.
