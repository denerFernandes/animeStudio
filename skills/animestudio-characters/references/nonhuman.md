# Non-human cast: animals, birds, creatures, living props

Four builders in `@anime-studio/kit`, all in the flat TV style (one ink `#2a201e`, one line weight,
flat fills, simple eyes), all with the human cast's control names, so scripts,
`say` (lip sync), emotions, `walkTo` and the director work the same way. Designs are generic and
original: give each one its own colours and markings, never copy a character from a show.

## `animalCharacter(look)`: quadrupeds

```ts
import { animalCharacter, animalSpeed, animalInfo } from "@anime-studio/kit";
const biscuit = animalCharacter({ name: "Biscuit", species: "dog", color: "#c98a4a", color2: "#f4e4c8", markings: ["muzzle", "chest", "socks"], collar: "#d94f3d" });
const speed = animalSpeed(biscuit);   // { walk, trot, run } px/s at scale 1
```

| Field | Values |
|---|---|
| `species` (required) | `dog` `cat` `fox` `horse` `hog` `rabbit` `bear` `sheep` `mouse` `dragon` |
| `color` (required), `color2`, `color3` | coat; belly / markings; a third (stripes, spots) |
| `markings` | `belly` `muzzle` `socks` `spots` `patch` `blaze` `tailTip` `earTips` `stripes` `chest` (each species has defaults) |
| `ears` | `floppy` `pointed` `round` `long` `flop` `small` |
| `tail` | `stub` `pompom` `bushy` `hair` `long` `thin` `curl` `spade` |
| `muzzle` | the species' muzzle shape by default (`dog`, `cat`, `fox`, `horse`, `hog`, `rabbit`, `bear`, `sheep`, `mouse`, `dragon`) |
| others | `nose`, `earInner`, `mane` (colour), `hoof`, `collar` (colour), `wings` (colour or `true`), `horns`, `whiskers`, `eyes` (size ×), `size` (×), `build` (`slim` `normal` `chunky`), `legs` (length ×) |

Construction (the quadrupeds skill): a ribcage, a pelvis and a head on a flexible spine; a back line
with withers and croup (a bear's shoulder hump, an arched back for rabbit, mouse and cat); a belly
that tucks up to the flank for dog, cat, fox and horse; the chest's prow in front of the front
legs; front elbows back, hind stifles forward and hocks back; paws, hooves, trotters, claws or
plantigrade feet (rabbit, bear); the far legs darker and set apart. Species keep relative sizes:
a horse is the tallest, a bear and a hog about dog-to-pony size, a mouse tiny. `meta.kit.anatomy`
records the masses and joints (handy for checking a sheet or placing props).

Drawing: smooth outlines, slender tapered legs (stocky for hog and bear) that merge into the body
as one silhouette with no seam lines inside (each limb piece is an ink part under a fill part:
`thighF` + `thighFInk`, `gaskinF`, `cannonF`, `pawF`, `upperArmF`, `forearmF`, `handF`, and the `B` side), a
line that gets finer on the smallest animals. Each species has its own head: muzzle, nose, ears
and eye style — a white eye with a pupil (dog, sheep), a coloured iris with a slit (cat, fox, dragon) or
a glossy bead (horse, hog, rabbit, bear, mouse); one eye in profile, two from the front
and in three quarters. In profile the lower jaw is its own piece under the head (`jaw`, `jawInk`;
`smile` is the crease at the mouth's corner), so visemes open a real jaw. Restyle a species with
`color` / `color2` / `markings` / `ears` / `tail` rather than by editing parts.

Views: `profile` (facing right, the main one), `half` (three quarters: the body foreshortened, the
far legs between the near ones, a three-quarter face), `front`, `back` (the `view` control). Front
and back are simpler still drawings (no wings, legs that do not step): use them for a beat facing
the camera, not for walking. The gaits play in `profile` and `half`.

Clips: gaits `walk` `trot` `run` (= `gallop`) `sneak`; `idle` `turn` `sit` `lie` `sleep` `beg` `wag`
`sniff` `bark` `pant` `shake` `stretch` `paw` `talk` `nod` `howl` `jump` `rear`; with wings `flap`
`fly`. Anchors: `head` `face` `eye` `mouth` `nose` `top` `hand` (the near front toe; a dog carries things at `mouth`)
`handB` `hip` `seat` (a rider) `tail`.

## `birdCharacter(look)`

`kind`: `songbird` `pigeon` `duck` `chicken` `owl`; `color`, `color2` (belly), `wing`, `beak`,
`legs`, `crest` (colour or `true`), `comb`, `size`, `eyes`, `robot`. Profile only. Clips `idle` `walk`
(head-bobbing) `bob` (standing head-bob) `hop` `run` `flap` `fly` `land` `peck` `sing` `talk` `jump` `wave` `turn`.

## `blobCharacter(look)`

A jelly monster facing the camera: `color`, `color2`, `height` (150), `width` (0.9 of the height),
`arms` (default true), `antennae`, `cyclops`, `spots`, `horns`, `wobble` (0..1), `robot`. Clips `idle` `walk`
`run` `hop` (whole-body hops) `bounce` `jump` `squish` `melt` `talk` `shake` `wave` `cheer` `turn`.

## Robot trim (`robot`)

`birdCharacter` and `blobCharacter` take `robot: true` or a `RobotTrim` — `metal` (plates, default
steel `#9fb0bf`), `led` (eyes and bulbs, default cyan `#3fe0ff`), and the switches `eyes`, `antenna`,
`plates`, `pistons` (all default true). A bird gets LED eyes, an antenna with a glowing bulb on a
spring, bolted head and chest plates, metal wings with rivets and piston legs; a blob gets LED
eyes, a chest plate with a vent and antennae with bulbs. LED eyes keep the eye variants, so blinks
(a shutter) and every emotion work; `idle` pulses the bulbs (`parts.antennaGlow….opacity`).
For a hand-written rig the pieces are exported: `ledEyePair`, `panel`, `piston`, `antennaArt`,
`headPlate`, `rivet`, with `robotPalette(robotTrim(true))` for the palette entries.

```ts
const tinpeck = birdCharacter({ name: "Tinpeck", kind: "chicken", color: "#e0873e", size: 1.6, robot: { metal: "#a3b3c2" } });
const unit = blobCharacter({ name: "Unit", color: "#a77bd8", cyclops: true, robot: { led: "#ff4b5c", metal: "#d9b54a" } });
```

## `livingPropCharacter(look)`

`kind` (required): `teapot` `mug` `lamp` `box` `can`; `color`, `color2` (lid / base / label / tape),
`limbs`, `shoes`, `height`, `cheeks`, `steam`. Three-quarter facing right; the lid or lamp shade is
the `head` bone (it rattles, tips in a `bow`). Clips `idle` `walk` `run` `hop` `jump` `wave` `bow`
`shrug` `point` `cheer` `talk` `rattle` `pour` (teapot) `turn`.

## For the director

Measure any of them with `critterInfo(doc)` (`animalInfo` for animals): the front limbs stand in
for hands, `hand` falls back to the mouth when there are no arms. Give the cast its natural speed
(`animalSpeed(doc).walk`, or `clipSpeed(doc, "walk")` for the others).

## Check

Render a line-up (`row` cells with `t: 0`), each emotion, the visemes, and a gait cycle sheet
(eight cells across one cycle) — then look: planted paws must not slide, the body must leave the
ground in a gallop, a hop or a flight.
