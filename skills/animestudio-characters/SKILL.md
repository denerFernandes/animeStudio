---
name: animestudio-characters
description: Design and build characters (personagens) for the animeStudio animation engine — a cast from cartoonCharacter(look) or humanCharacter in @anime-studio/kit, animals, birds, monsters and talking objects (animalCharacter, birdCharacter, blobCharacter, livingPropCharacter), a hand-written *.toon.json rig (skeleton, parts, controls, clips), or an SVG / PSD / ORA drawing imported with import-svg or import-psd — and check them with a turnaround line-up sheet across views and emotions. Use it whenever you create, restyle, review or debug a character, cast, look, rig, emotions or turnaround for animeStudio.
---

# animeStudio characters

A character is a `*.toon.json` document (`format: "toon"`): palette, art, skeleton, parts, anchors,
IK, physics, controls, behaviours and clips. Scenes and the director only talk to it through its
**controls** (`view`, `emotion`, `mouth`, `look`…), **clips** and **anchors**, so a character is done
when those exist, validate, and look right from every angle you will film it.

Pick the path:

| You need | Path | Effort |
|---|---|---|
| A human for a TV-cartoon series (sitcom, family, school, office) | `cartoonCharacter(look)` | minutes |
| An anime character (modern TV-anime eyes, locks of hair, 6–7 heads tall, chibi swaps, Japanese mouths), all twelve angles | `cartoonCharacter(look, { style: "anime" })`, or `humanCharacter(look)` from a short look | minutes |
| The old flat anime hero (profile + front only, glowing eyes, headband, scarf) | `humanClassic(look)` | minutes |
| A four-legged animal (dog, cat, fox, horse, hog, rabbit, bear, sheep, mouse, dragon) | `animalCharacter(look)` | minutes |
| A bird, a jelly monster, or a talking object (teapot, mug, lamp, box, can) | `birdCharacter` / `blobCharacter` / `livingPropCharacter` | minutes |
| Another creature, or a style the kit cannot make | hand-written `*.toon.json` | hours |
| A character someone already drew | SVG → `importSvg` / `toon import-svg`, or a PSD / ORA (Krita, GIMP) → `importLayered` / `toon import`, then add controls | an hour |

Never invent field values, hair names, clip or emotion names: they are closed sets (see
`references/look-options.md`, `references/rig-surface.md`) and `toon describe` lists what a built
character really has.

## 1. The fast path: `cartoonCharacter`

```ts
import { cartoonCharacter, cartoonInfo, type CartoonLook } from "@anime-studio/kit";

const rosa: CartoonLook = {
  name: "Rosa", build: "woman", female: true, tall: 1.05, skin: "#d9a07a",
  hair: "bob", hairColor: "#1c1a2e",
  top: "blazer", topColor: "#f3efe6", top2: "#2f7f8f",   // blazer: top2 = jacket, topColor = shirt
  bottom: "skirt", bottomColor: "#22414a", shoes: "heels", shoeColor: "#c0392b",
  earrings: true, lipstick: "#b8343c",
};
const doc = cartoonCharacter(rosa);                       // style "cartoon" by default
const info = cartoonInfo(doc, rosa);                      // height, extent, depth… for staging
```

Required: `name`, `build`, `skin`, `hair`, `hairColor`, `top`, `topColor`, `bottom`, `bottomColor`,
`shoes`. Everything else is optional. The value sets, in short (full tables with notes in
[references/look-options.md](references/look-options.md) — read it before writing a look):

- `build`: baby child kid teen woman man big elder · `heavy` 0..1 · `tall` × · `female` · `limbs` thin|normal|thick
- `hair`: bowl sidePart afro puffs ponytail long perm mullet buzz bald bun braids rollers tuft receding slick bob curtains spiky
- `jaw`: round square pointy chubby · `nose`: button round long wide
- `top`: tee stripes polo shirt tank jersey blouse dress overalls jacket cardigan blazer · `top2` · `pattern`: stripes pinstripes checks polka (+ `stripe`, `stripeWidth`)
- `bottom`: pants shorts bermuda skirt longSkirt · `shoes`: sneakers studded canvas flipflops dress heels sandals (+ `shoeColor`, `socks`)
- accessories: `hat` (cap capBack flatCap top bowler cowboy, + `hatColor`), `glasses` (true | "sun"), `tie`, `sweater`, `necklace` {kind: pearls|chain}, `suspenders`, `watch`, `apron`, `pocketItem`, `earItem` (pencil|cigarette), `earrings`, `accent`, `cape`, `veil`, `boutonniere`, `backpack` {shape: pack|box|coffin, color, trim?, emblem?}
- face: `moustache` `goatee` `freckles` `wrinkles` `stubble` `flushed` `lipstick` `hairLine`

Traps the types do not show:

- `jacket` / `cardigan` / `blazer`: **`top2` is the jacket and its sleeves**, `topColor` the shirt
  in the opening. `overalls`: the bib is `bottomColor`, `topColor` is the shirt under it.
- `pattern` prints the torso only: a `dress` with a pattern has a plain skirt. An `apron` ends at
  the waist. Prefer `blouse` + `skirt`/`longSkirt` for a printed outfit.
- `look.limbs` (thickness) is not `CartoonStyle.limbs` (tapered | tube).
- Anything that belongs to one series (props, sets, names) stays in the series, never in the kit.

### Styles

`cartoonCharacter(look, { style })`:

- `"cartoon"` (default): a broad TV cartoon a little over three heads tall — big head, big eyes with
  glints, noodle arms, big hands and shoes, one thick even ink line, flat colours. Emotions read at a
  distance (eyes, lids, brows and a mouth of their own).
- `"modern"` (the default before 0.7): a natural figure about five heads tall, big round eyes with dot
  pupils, one thin even ink line, flat colours. Pass it to keep the look of an older cast.
- `"painted"`: the look's own proportions, lines in a dark tone of each colour, cel shadows, fists.
- `"flat"`: one near-black ink, one line weight, no shadows, tube arms ending in one-silhouette hands (open at rest), bigger heads.
- a `CartoonStyle` object `{ ink, shade, line, limbs, hands, eyes, posture, proportions, blush }`
  refining `painted` (e.g. `{ proportions: "cartoon", eyes: "big", blush: true }`).

Use one style for the whole cast. `acting` (1) scales how much the body joins in the gestures: 0.5 for
a restrained character, 1.4 for a broad one, 0 for the arms alone. `pitch` (degrees) matches a room camera looking down.

### What the built rig gives you

Twelve drawn views on one 2.5D skeleton (`front half q24 profile q50 q64 q77 side q112 away q158
back`; `profile` = three-quarter facing right is the main one), a `head` control that turns the
head on its own (`~q50` = mirrored), 15 emotions, a `jaw` gape, a viseme mouth, ~45 clips including
personality walks (`sneak strut tired march scaredRun`), anchors `head face top eye ear earB mouth
hand handB fist`, springs on forearms, head, ponytail and big hair. Exact lists:
[references/rig-surface.md](references/rig-surface.md) (read it when scripting the character).
Facing left is the actor's `flip`, not a view.

### Tune the anatomy (never hack the drawing code)

Body and face proportions live in one editable document. Start from the **styled** anatomy, or the
style's proportions are lost:

```ts
import { cartoonAnatomy, styledAnatomy, checkAnatomy, cartoonCharacter } from "@anime-studio/kit";
const a = structuredClone(styledAnatomy(cartoonAnatomy(look), "cartoon", look));
a.body.head *= 1.15;                         // bigger head
console.log(checkAnatomy(a));                // [] or { severity, rule, message } per broken rule
const doc = cartoonCharacter(look, { style: "cartoon", anatomy: a });  // throws on errors
```

`body` (hip, torso, neck, head, shoulders, waist, hips, depth, arm), `limbs`, `face` (in head
radii: eyeY, eyeX, eye, pupil, brow, noseY, nose, mouthY, mouthW…), `physics`. Per-view mouth
problems that were auto-corrected are listed in `doc.meta.anatomyIssues`.

### Animals, birds, creatures, living props

```ts
import { animalCharacter, birdCharacter, blobCharacter, livingPropCharacter } from "@anime-studio/kit";
const biscuit = animalCharacter({ name: "Biscuit", species: "dog", color: "#c98a4a", collar: "#d94f3d" });
const tweet = birdCharacter({ name: "Tweet", kind: "songbird", color: "#4f8fd8", crest: true });
const gloop = blobCharacter({ name: "Gloop", color: "#7ccf6a", antennae: true });
const tinpeck = birdCharacter({ name: "Tinpeck", kind: "chicken", color: "#e0873e", robot: true }); // LED eyes, antenna, plates, pistons
const earl = livingPropCharacter({ name: "Earl", kind: "teapot", color: "#e07a5f", steam: true });
```

Same controls as people (`emotion`, `look`, `mouth`; animals also `view`), so `say`, emotions and
`walkTo` just work. Fields, clips and anchors: [references/nonhuman.md](references/nonhuman.md).
Keep designs original (own colours and markings) — never a recognisable show character.

## 2. Anime characters (`style: "anime"`, `humanCharacter`)

```ts
import { cartoonCharacter, humanCharacter } from "@anime-studio/kit";
const aoi = cartoonCharacter({ name: "Aoi", build: "teen", female: true, skin: "#fbe2cf", hair: "animeLong",
  hairColor: "#3b3f8f", eyeColor: "#3f7fd0", top: "blouse", topColor: "#ffffff", bottom: "skirt",
  bottomColor: "#2d3e74", shoes: "dress" }, { style: "anime" });
const hiro = humanCharacter({ name: "Hiro", skin: "#f1c7a3", hair: "spiky", hairColor: "#2a2f6b",
  iris: "#3b8fd9", outfit: "hoodie", top: "#e2543a", pants: "#2c2f3a", shoes: "#f2f2f2" });
```

`style: "anime"` is the same 2.5D figure as the modern style (twelve angles, every clip, prop and
control), drawn as anime: 6 heads tall for a teen (6.4 woman, 6.7 man, fewer for the young), slim
tapering limbs, a face with an outline of its own (full cheeks, a small pointed chin), modern TV-anime
eyes (about a seventh of the head's height, a girl's a little more, wider than tall, an eye apart: a tapered lash line with a wing, no outline round the eye, an iris under the
lid in tones of `eyeColor`, two shines; bigger in `chibi`; the lids lowered for `angry` and `sad`), thin dark brows, a nose of one
small hook, a small mouth that speaks Japanese vowels (`visemes: "japanese"`) and opens as a cup (a flat
top lip over a round lower edge, a fine lip line; from the side it sits on the cheek). Use the anime hairs:
`animeSpiky` `animeShort` `animeLong` `animePonytail` `animeTwintails` (`spiky`, `bob`, `long` and
`ponytail` are drawn as them here; the other hairs work but read as western cartoon hair). Every cartoon style (modern included) also gets the anime emotions
(`dizzy` `teary` `crying` `flustered` `embarrassed` `starry` `blank` `wince` `fuming` `nervous`),
the `faceFx` control (`blush` `sweat` `vein` `teary` `tears` `crying` over any emotion) and the
`proportions` control (`chibi` / `normal`: a pose with a `duration` of 0.2–0.3 s pops a character to
2.6 heads tall and back) — see `references/rig-surface.md`.

Pick the anime tradition with `anime` (with `style: "anime"`, or as an option of `humanCharacter`):
`"tv"` (the default, above), `"adventure"` (shōnen adventure: round eyes with a heavy upper lid and a small
black pupil, thick angular brows, a wide crescent grin of white teeth when happy and a big shout
when angry, angular pointed hair, a thick near-black line, saturated clothes, a wiry long-limbed
body) or `"film"` (hand-drawn feature film: a round soft
face, small dark oval eyes, rosy cheeks, a calm mouth that laughs wide with a tongue, soft hair
masses, thin lines in a darker shade of each fill, muted colours). `animeStyle("film")` is the
register as a `CartoonStyle` to refine. Keep one register per cast, and design original characters
for it: borrow the line, never a known character's signature costume or marks.

`humanCharacter(look)` builds a `HumanLook` (`hair`: spiky mane messy ponytail cap short curly hood
long twintails · `outfit`: tee hoodie gi coat armor · `topDark`, `accent`, `glasses`, `cape`, `bulk`,
`build`, `female`, `bottom`) as `cartoonCharacter(humanLook(look), { style: "anime" })`. `hairTip`,
`headband`, `scarf` and `glow` are ignored there; `humanClassic(look)` is the old flat drawing that
keeps them (profile + front only, fewer clips). Run `examples/human.ts`.

On the sheet check the anime cast like any other (section 4), plus: the bangs from `front`, `side`
and `back`, an emotion row with `crying`, `flustered`, `dizzy`, `starry`, and a lip strip of `D B F
C E H` (a i u e o n) in `front` and `profile`.

## 3. Design a cast that reads

Do this before writing looks, then verify on the sheet:

1. **Silhouette first.** Fill every character black in your head: each must be recognisable.
   Vary `build`, `tall`, `heavy` and above all the hair mass (`afro`, `perm`, `puffs`, `bun`,
   `spiky` vs `buzz`, `bob`, `bald`) and hats. No two characters share build + hair outline.
2. **One dominant hue per character**, spread round the colour wheel, with a value contrast
   between top and bottom. Avoid neighbours in the same hue and skin-coloured clothes.
3. **One signature detail** each (glasses, a cap, pearls, heels, a moustache): it carries the
   identity at thumbnail size and survives the back view.
4. **Contrast in pairs.** The characters who share most scenes should differ most (tall/short,
   round/angular, warm/cool).
5. **Readable small.** Faces are tiny in wide shots; identity must come from shape and colour.
6. Give the face what the personality needs (`jaw`, `nose`, `wrinkles`, `freckles`, `stubble`):
   these show in close-ups, not in the line-up.

## 4. Check it: render the sheet and LOOK

```bash
npx tsx skills/animestudio-characters/examples/cast.ts          # writes out/<id>.toon.json, prints sizes
npx tsx skills/animestudio-characters/examples/turnaround.ts    # [style] [views|all]
```

Then open with your image viewer (the Read tool for agents) `out/lineup.png`, `out/lineup-small.png`
(360 px wide), every `out/turn-<id>.png` and `out/emotions.png`. Check:

- each character is identifiable in `lineup-small.png`; heights and widths differ;
- the views agree (hair, hat, glasses, prints hold from `front` to `back`; the back view still says
  who it is);
- emotions differ in the zoomed rows; colours do not clash with the set you will use;
- no anatomy issues printed by `cast.ts`; then `toon validate` and `toon describe` each file.

How the sheet works: one scene with one actor per cell, each playing `idle` on `layer: -1` and set
instantly (`duration: 0`) to a `view` and an `emotion`, evaluated at one time with
`prepareScene` + `evaluateScene`, `frameToSVG`, then `rsvg-convert` and `magick -append`. Zoomed
rows use a camera `zoom` with the actors spaced by `cellW / zoom`. Copy it for clips (`play` a clip
and pick the time) or for a new cast.

## 5. The custom path: a hand-written `*.toon.json`

Read [references/custom-rig.md](references/custom-rig.md) first, then FORMAT
[§2](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#2-character-document-toonjson)
and AI_GUIDE ["Writing characters"](https://github.com/denerFernandes/animeStudio/blob/master/docs/AI_GUIDE.md#writing-characters).
Start from `examples/sprout.toon.json` (a complete small creature) and check it with
`examples/sprout.ts`. The essentials:

- Setup space: ground at y = 0, facing right, y down, degrees clockwise; bones in setup form
  (`from` / `to`), parents first; slight knee bend at rest.
- Parts in draw order: `rigid`, `switch` (eyes, hands, views), `morph` (mouth `A`–`H` + `smile` /
  `frown`, every shape the same command structure), `hose` (limbs), `skinned`, `hull`.
- `palette(name)` for every colour; anchors `head`, `hand`, `handB`.
- Controls named `mouth` (viseme), `look` (aim; a head drawn pointing up takes `forward: 90`),
  `emotion` (pose); behaviours `blink` + `breathe`; springs on ears, tails, leaves.
- Clips: `idle` (loop, same first and last values) at least; `stride` on walks.
- Art that must bend (a head turn, a squash, a tail in one piece, popping eyes): `deformers`
  (lattice, bend, bulge, squash, curve); fixes that follow a bone (a bicep as the elbow bends):
  `drivers`. See the reference and `examples/characters/pom.toon.json`.

## 6. Importing a drawing (SVG, PSD, ORA)

Name the layers (`bone:neck1@root`, `part:head@shade`, `switch:eyes/open@shade`,
`skin:neck@neck1,neck2`, `anchor:head@shade`, `origin`) and run
`toon import-svg drawing.svg --name lumo -o lumo.toon.json` or `importSvg(svg, { name })`. You get a
skeleton, parts and anchors, no controls or clips: add those as in section 5. Details and drawing
rules: [references/import-svg.md](references/import-svg.md); example: `examples/import-svg.ts`.

Raster drawings use the same layer names: `toon import drawing.psd --name lumo -o lumo.toon.json`
(also `.psb`, `.ora`; Krita users save as `.ora` or `.psd`) or `importLayered(bytes, { name })` from
`@anime-studio/import-psd`. Bones are painted strokes from joint to tip, parts embed their layer's
pixels as PNG images, and `skin:` becomes rigid (pixels cannot bend). Details:
[references/import-psd.md](references/import-psd.md).

## 7. Know what a character can do: `toon describe`

```bash
npx tsx packages/cli/src/bin.ts describe skills/animestudio-characters/examples/out/rosa.toon.json
# in a project: npx @anime-studio/cli describe rosa.toon.json
```

It lists the controls with their values, clips (duration, loop, stride), anchors and every channel.
Paste it into the prompt of whoever writes the scene; `validate` before every hand-off.

## Hands and props

Props in the hands (phones, books, boxes) use the kit's `HOLD` presets, `holdFit`, `holdBoth`,
`boxFit` and the scene's `grab` — that is scene work: see the `animestudio-animation` skill and
FORMAT [§2.6](https://github.com/denerFernandes/animeStudio/blob/master/docs/FORMAT.md#26-anchors).
For a custom rig, give each hand a `switch` with `open`, `fist`, `point`, `grip` variants and a
`hand` / `handB` anchor so grabs work.

## Examples in this skill

All run from the repo root with `npx tsx skills/animestudio-characters/examples/<file>.ts` and write
only to `skills/animestudio-characters/examples/out/`. `rsvg-convert` is required for PNGs,
ImageMagick `magick` is optional.

| File | Shows |
|---|---|
| `cast.ts` | four contrasting original characters (`LOOKS`), written as `.toon.json` with measurements |
| `turnaround.ts` | the line-up, small line-up, per-character turnaround and zoomed emotion sheets |
| `human.ts` | `humanCharacter` (anime): views, emotions and clips listed, a strip rendered |
| `sprout.toon.json` + `sprout.ts` | a complete hand-written rig, validated and rendered (emotions, wave, hop, a viseme) |
| `lumo.svg` + `import-svg.ts` | a named SVG drawing imported, completed with controls and clips, rendered |
