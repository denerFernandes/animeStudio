# `CartoonLook` and `CartoonOptions` — every allowed value

Source of truth: `packages/kit/src/cartoon/look.ts` (types `CartoonLook`, `CartoonBuild`, `CartoonHair`,
`CartoonHat`, `CartoonTop`, `CartoonBottom`, `CartoonShoes`, `CartoonPattern`, `CartoonNose`,
`CartoonJaw`, `CartoonStyle`, `CartoonOptions`). If a value here disagrees with the types, the types
win. Colours are any CSS hex (`#333` works).

## Required fields

| Field | Values |
|---|---|
| `name` | display name (string; also used in error messages) |
| `build` | `baby` `child` `kid` `teen` `woman` `man` `big` `elder` |
| `skin` | colour |
| `hair` | `bowl` `sidePart` `afro` `puffs` `ponytail` `long` `perm` `mullet` `buzz` `bald` `bun` `braids` `rollers` `tuft` `receding` `slick` `bob` `curtains` `spiky`; anime: `animeSpiky` `animeShort` `animeLong` `animePonytail` `animeTwintails` (locks and bangs; ponytail/twintails ties in `accent`). With `style: "anime"`, `spiky` `bob` `long` `ponytail` are drawn as `animeSpiky` `animeShort` `animeLong` `animePonytail` |
| `hairColor` | colour |
| `top` | `tee` `stripes` `polo` `shirt` `tank` `jersey` `blouse` `dress` `overalls` `jacket` `cardigan` `blazer` |
| `topColor` | colour (see the table below for what it paints) |
| `bottom` | `pants` `shorts` `bermuda` `skirt` `longSkirt` |
| `bottomColor` | colour |
| `shoes` | `sneakers` `studded` `canvas` `flipflops` `dress` `heels` `sandals` |

## Body and face (optional)

| Field | Values | Notes |
|---|---|---|
| `heavy` | 0..1 | weight all over, not a belly alone: a wider, deeper trunk with a belly that sags over the waistband, love handles, fuller hips, thighs, calves and upper arms, fuller cheeks, a thicker neck; the arms hang wider to clear it. 0.5 reads chubby, 1 fat. With `female` more goes to hips, thighs and bust, less to the belly's front. Combines with `limbs` (`"thick"`) and `jaw: "chubby"`; also deepens `cartoonInfo().depth.front`. 0 or absent draws exactly the lean figure |
| `tall` | multiplier, e.g. 1.05 | scales legs and torso |
| `limbs` | `thin` (default) `normal` `thick` | arm/leg thickness. Not the same as `CartoonStyle.limbs` |
| `female` | boolean | narrower waist, wider hips, lashes, smaller nose |
| `jaw` | `round` `square` `pointy` `chubby` | |
| `nose` | `button` (default) `round` `long` `wide` | |
| `moustache` `goatee` `freckles` `wrinkles` `stubble` `flushed` | boolean | face details; a goatee does not follow the gape jaw |
| `noseColor` | colour | the whole nose painted one colour: a clown's red ball (with `nose: "round"`), a drinker's red nose |
| `lipstick` | colour | thicker coloured lips |
| `eyeColor` | colour | the iris of anime eyes (`eyes: "anime"`; default brown) |
| `hairLine` | boolean | a shaved line on the side of a `buzz` cut (asymmetric: adds the `side` control) |

## Clothes, prints and colours (optional)

| Field | Values | Notes |
|---|---|---|
| `top2` | colour | second colour of the top; default a darker `topColor` |
| `pattern` | `stripes` `pinstripes` `checks` `polka` | printed on the torso only (a `dress`'s skirt stays plain) |
| `stripe` | colour | print colour (default `top2`) |
| `stripeWidth` | fraction of the torso, default 0.13 | band height for `stripes` (≈ 0.25: a football hoop) |
| `shoeColor` | colour | default per shoe kind |
| `socks` | colour | |
| `accent` | colour | hair ties, beads, rollers, earrings |
| `apron` | colour | covers the torso front (ends at the waist) |
| `sweater` | colour | thrown over the shoulders, sleeves knotted on the chest |
| `suspenders` | colour | |
| `tie` | colour | with `shirt` or `blazer` |
| `cape` | colour | shoulders down the back to the knees |
| `backpack` | `{ shape?, color, trim?, emblem? }` | worn on the back on two straps (`trim`, default a dark tone of `color`): `shape` `pack` (default, a school backpack; `emblem` colours its pocket), `box` (a courier's thermal delivery box, a lid band in `trim`; `emblem`: a square plate on its back), `coffin` (a hexagonal coffin standing upright, wider at the shoulders; `emblem`: a cross on its lid). Reads in every view: behind the back in profile, its edges and the straps from the front, the whole box from behind. `cartoonInfo`'s `extent` grows with it, `depth` does not (as a cape) |
| `veil` | colour | bridal veil from the top of the head down the back |
| `boutonniere` | colour | flower in the lapel (asymmetric) |
| `pocketItem` | `{ color, band? }` | a small box sticking out of the shirt pocket (asymmetric) |
| `earItem` | `pencil` `cigarette` | resting behind the ear (asymmetric) |

What `topColor` and `top2` paint, per `top` (read from `topKey` in `cartoon/model.ts`):

| `top` | `topColor` | `top2` |
|---|---|---|
| `tee` `tank` `blouse` `dress` | the whole top (a `dress` also colours its skirt) | unused (pattern colour fallback) |
| `stripes` | base bands | alternate bands |
| `jersey` | base | vertical bands and the V neck |
| `polo` `shirt` | body | collar / placket (`shirt` also gets a breast pocket) |
| `overalls` | the shirt under it | — (the bib and straps are `bottomColor`) |
| `jacket` `cardigan` `blazer` | **the shirt in the opening** | **the jacket and its long sleeves** (`blazer`: a suit jacket — notched lapels, a button, pockets, hanging over the hips to the crotch, or ending at the waist over a `skirt` / `longSkirt`; give `bottomColor` the same colour for a suit) |

## Accessories (optional)

| Field | Values |
|---|---|
| `hat` | `cap` `capBack` `flatCap` `top` `bowler` `cowboy` |
| `hatColor` | colour |
| `glasses` | `true` or `"sun"` (dark lenses) |
| `necklace` | `{ kind: "pearls" \| "chain", color? }` |
| `earrings` | boolean |
| `watch` | colour (one solid per wrist, kept on the same wrist when the actor flips) |

A hat sits on the hair: ordinary cuts show only below the band; big hair (`afro`, `puffs`, `perm`,
`long`, `braids`) keeps its volume round it. Glasses are built from the face's own measures.

## Asymmetric details and the `side` control

`earItem`, `pocketItem`, `hairLine`, `boutonniere`, a `sidePart`, a `shirt`'s breast pocket and the
watch must stay on the same side of the body when the actor faces left. Such a rig gets a pose
control `side` (`right` / `left`; a plain `tee` look has none)
that the scene sets from the actor's facing every frame. Never animate it yourself.

## `CartoonOptions` (second argument)

```ts
cartoonCharacter(look, { style?, pitch?, anatomy?, visemes?, acting? })
```

| Option | Values |
|---|---|
| `style` | `"cartoon"` (the default when omitted), `"modern"`, `"painted"`, `"flat"`, `"anime"`, or a `CartoonStyle` object (refines `painted`) |
| `pitch` | degrees the camera looks down (a room camera's pitch). Heads are drawn at 30% of it so the nose never drops over the mouth |
| `anatomy` | an edited `CartoonAnatomy` (see SKILL.md, "Tune the anatomy") |
| `visemes` | `"preston"` (Preston Blair mouths; default) or `"japanese"` (the letters drawn as a i u e o n; the anime default) |
| `acting` | how much the body joins in the gestures — weight shift, lean, head, face (default 1; 0: the arms alone) |
| `anime` | with `style: "anime"`: `"tv"` (default), `"adventure"` or `"film"` — the anime register (below) |

Preset styles:

- `cartoon` — a little over three heads tall (`proportions: "cartoon"`), a chunky body on short legs,
  big eyes with a big pupil and two glints (`eyes: "big"`), noodle arms ending in big hands, big
  shoes, one even ink line `#1f1b2e` at 3.4, flat colours, no blush.
- `modern` (the default before 0.7) — natural figure about five heads tall (`proportions: "tv"`), big round eyes with dot
  pupils (`eyes: "round"`), one thin even ink line (2.4), flat colours, no blush, four-finger hands
  welded into the forearm.
- `painted` — the look's own proportions, lines in a dark tone of each colour (2.8 outlines,
  thinner seams), cel shadows, tapered arms, fists at rest, oval eyes with a glint.
- `flat` — one near-black ink `#1b1b1b`, one line weight 2.4, no cel shadow, tube arms ending in
  one-silhouette hands welded into them (open at rest, three fingers and a thumb), wide eyes, a
  slouch, a bigger head on a thinner neck.
- `anime` — six to seven heads tall (`proportions: "anime"`), sloping shoulders, slim tapering
  limbs, a pointed jaw, a face of flat skin (a shadow rim on the far cheek and under the jaw only),
  modern TV-anime eyes (`eyes: "anime"`: about a seventh of the head's height, wider than tall, an
  eye apart; a tapered lash line with a wing, no outline round the eye, an iris under the lid in
  tones of `eyeColor`, two shines; a man's narrower, a child's bigger, chibi's a quarter of the head),
  thin brows, a small hook of a nose, a small mouth with Japanese vowels (`visemes: "japanese"`), a plum ink `#2a2233` at
  1.7, cel shadows, open hands. Pair it with the anime hairs.
  Registers (`anime` option; `animeStyle(register)` returns the style):
  - `tv` — the default, as above.
  - `adventure` — shōnen adventure: round eyes about 14 % of the head with a heavy upper lid, a
    thin broken lower line and a small black pupil, thick angular brows, a very wide crescent grin
    filled by one white tooth band (`happy`, `joy`, `excited`, `starry`) and a big red-brown shout
    (`angry`, `fuming`), a one-stroke nose, angular hair of straight pointed locks with no shine,
    ink `#16121a` at 2.9 (lips 0.6 of it), saturated clothes, slim long limbs and big hands.
  - `film` — hand-drawn feature film: a round face (`jaw: "round"`), about 5.6 heads for a teen,
    small dark oval eyes about 10 % of the head with one glint (a lid line on girls and grown-ups
    only), thin high brows darker than the hair, a tiny nose, rosy cheeks, a calm mouth that laughs as a big D with a
    tongue (`joy`), hair in soft masses with one highlight, lines in a darker shade of each fill at
    1.8, a soft shadow, muted clothes.

`CartoonStyle` fields (each optional, unspecified fields come from `painted`):

| Field | Values |
|---|---|
| `ink` | one colour for every line (default: dark tone of each fill) |
| `shade` | boolean, cel shadows (default true) |
| `line` | one line weight for everything |
| `limbs` | `tapered` (default) `tube` |
| `hands` | `fist` (default) `open` — resting hand shape |
| `eyes` | `oval` `wide` `big` `round` `anime` |
| `posture` | `upright` (default) `slouch` |
| `proportions` | `normal` `bigHead` `cartoon` (about three heads tall) `tv` (about five) `anime` (six to seven) |
| `blush` | boolean |
| `visemes` | `preston` `japanese` |
| `anime` | `tv` `adventure` `film` (with `eyes: "anime"`) |

Rosy cheeks on the cartoon figure: `{ proportions: "cartoon", eyes: "big", blush: true }` (over `painted`: coloured
lines and cel shadows).

## Builds at a glance (default anatomy, before the style)

| build | hip height | torso | head radius | read as |
|---|---|---|---|---|
| `baby` | 50 | 54 | 38 | big head on a small round body |
| `child` | 150 | 96 | 58 | |
| `kid` | 192 | 110 | 56 | |
| `teen` | 236 | 134 | 51 | |
| `woman` | 250 | 148 | 46 | |
| `man` | 254 | 168 | 48 | broad shoulders |
| `big` | 250 | 196 | 47 | very wide, thick limbs |
| `elder` | 214 | 150 | 48 | shorter |

Measured heights of the example cast (`cartoonInfo().height`): in the default cartoon style woman
×1.05 ≈ 496, kid ≈ 429, big ≈ 510, elder ≈ 474; in `modern` 550, 439, 571, 500.
