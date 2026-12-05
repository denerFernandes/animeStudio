# Non-human cast: animals, birds, creatures, living props

Four builders in `@anime-studio/kit`, all in the flat TV style (one ink `#2a201e`, one line weight,
flat fills, white oval eyes with dot pupils), all with the human cast's control names, so scripts,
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

Views: `profile` (facing right, the main one), `front`, `back` (the `view` control). Front and back
are simpler drawings (no wings): use them for a beat facing the camera, not for walking.

Clips: gaits `walk` `trot` `run` (= `gallop`) `sneak`; `idle` `turn` `sit` `lie` `sleep` `beg` `wag`
`sniff` `bark` `pant` `shake` `stretch` `paw` `talk` `nod` `howl` `jump` `rear`; with wings `flap`
`fly`. Anchors: `head` `face` `eye` `mouth` `nose` `top` `hand` (the mouth — what a dog carries)
`handB` `hip` `seat` (a rider) `tail`.

## `birdCharacter(look)`

`kind`: `songbird` `pigeon` `duck` `chicken` `owl`; `color`, `color2` (belly), `wing`, `beak`,
`legs`, `crest` (colour or `true`), `comb`, `size`, `eyes`. Profile only. Clips `idle` `walk`
(head-bobbing) `hop` `run` `flap` `fly` `land` `peck` `sing` `talk` `jump` `wave` `turn`.

## `blobCharacter(look)`

A jelly monster facing the camera: `color`, `color2`, `height` (150), `width` (0.9 of the height),
`arms` (default true), `antennae`, `cyclops`, `spots`, `horns`, `wobble` (0..1). Clips `idle` `walk`
`run` `hop` (whole-body hops) `bounce` `jump` `squish` `melt` `talk` `shake` `wave` `cheer` `turn`.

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
