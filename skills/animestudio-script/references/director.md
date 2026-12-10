# The director: staging whole episodes

Read this before staging anything longer than a minute or more than a few lines, or when the user
mentions "director", "staging", "beats", "blocks" or an episode. Exhaustive reference:
[DIRECTOR.md](https://github.com/denerFernandes/animeStudio/blob/master/docs/DIRECTOR.md).

## Director or hand-written scenes?

| Use the **director** (`@anime-studio/director`) | Write **scenes by hand** (`*.scene.json`) |
|---|---|
| Episodes, conversations, many lines | A short gag, a title card, a promo shot, an insert |
| A kit exists (cast with `RigInfo`, sets with marks) | One-off art, motion graphics, physics showpieces |
| You want continuity for free: listeners turn, speakers face whoever is named, lip sync per word, walks at the cast's speed, no overlapping bodies | You need frame-exact control of every channel |
| sit / lie / ride / hug / give / hide / hit / enter / exit / wardrobe | Only the scene actions in actions.md |

Both end in the same documents (`toon-scene` + `toon-sequence`), so mix them: direct the episode,
then hand-write a cold open or an end card and add it as a shot.

## Inputs

```ts
import { check, describeKit, direct, type Kit, type Line, type Staging } from "@anime-studio/director";

const issues = check(staging, lines, kit);                 // always first
const strict = check(staging, lines, kit, { strict: true }); // every frame: before a final render
const { sequence, scenes, overlays, music, issues: notes } = direct(staging, lines, kit);
const catalogue = describeKit(kit);                         // what a staging may use (put it in prompts)
```

**Lines** — the soundtrack, timed in episode seconds:
`{ i, speaker, text, s, e, words?: [{ w, s, e }], voiceEnd?, song? }`. `speaker` is a cast id, name
or alias (case/accents ignored), a narrator, `"sfx"` or `"song"`. Lip sync comes from `words`.
**No audio is required**: estimate word timings from the text (~0.12 s + 0.045 s per letter, a
pause after punctuation) to stage an animatic, then replace them with real TTS/aligner timings.

**Kit** — `characters` (every rig), `cast` (`{ name, aliases?, scale, rig: RigInfo, speed? }`;
`rig` from `cartoonInfo(doc, look)` / `rigInfo(doc)` in `@anime-studio/kit`), `sets` (`layers`,
`ground: { near, far? }`, `marks`, `bounds`, optional `fixtures`, `furniture`, `lighting`, `mood`),
`props` (by kind: `art`, `radius`, `points?`), optional `vehicles`, `furniture`, `sounds`,
`width`/`height`/`fps`. Building kits: see the `animestudio-characters` and `animestudio-sets`
skills.

## Staging

```jsonc
{
  "animation": { "anticipation": 1, "life": 1 },     // leans, squashes, blinks, saccades, head nods
  "camera": { "style": "conversation" },             // stable framing of whoever talks (or "dynamic")
  "blocks": [{
    "id": "park", "set": "park", "from": 0, "to": 3,  // lines [from, to): one continuous scene
    "mood": "day", "transition": "fade",              // how this block comes in
    "cast": [                                         // left → right
      { "id": "rex", "at": "left", "facing": "right", "emotion": "happy" },
      { "id": "mia", "enter": { "line": 1, "from": "right" } }
    ],
    "props": [{ "id": "ball", "kind": "ball", "heldBy": "rex" }],
    "beats": [
      { "line": 0, "word": "look", "do": "gesture", "who": "mia", "clip": "pointUp" },
      { "line": 2, "end": true, "offset": 0.2, "do": "take", "who": "rex", "target": "sky", "double": true }
    ]
  }],
  "cuts": [{ "line": 9, "replay": { "block": "park", "line": 1 } }],
  "texts": [{ "line": 4, "text": "Later…" }]
}
```

**Times are always relative to a line**: `{ line }` (start), `+ word`, `+ end: true`, `+ offset`.
**Places are marks or people**: `"bench"`, `{ "mark": "bench", "dx": -200 }`,
`{ "near": "mia", "side": "left" }` — never coordinates. That is what keeps a staging valid when
the audio is re-timed or the set redrawn.

## Beats (`do`)

Movement: `walk`, `run`, `enter`, `exit`, `face`, `cross`, `fly`. Acting: `look`, `emotion`,
`gesture` (a clip; front-view face gestures are IK hand positions), `view`, `take` (a cartoon
take; `double: true`), `wear`. Bodies: `sit`, `lie`, `sleep`, `getUp`, `fall`, `hit`, `hide`,
`peek`, `hug`, `highFive`, `carry`, `cradle`, `hold`/`release` (hand in hand), `hands` (on a
table). Props: `pick`, `drop`, `throw`, `roll`, `dribble`, `give`, `use`, `take` (a prop), `hold`
(a prop), `putBack`, `press`, `snap`, `dropOn`, `fly` (a prop). Vehicles: `vehicle` (a drive-by;
with `stop` it pulls in and stands at a place, with `until` it leaves again, with `from` it stands
there after a cut and pulls away; `id` names it), `mount`, `dismount`, `ride`. Doors: `exit` with
`through: "<id>"` goes into a fixture, a piece of furniture or a named vehicle (nothing of them is
drawn while inside), `enter` with `from: "<id>"` comes out of it; `inside: "<id>"` on a cast entry
for who is inside when the block starts — the director does not carry it across a cut. The thing's
`open` / `close` clips play by themselves. World: `fixture` (`done: true`: its clip is over
already — doors open when the block starts), `light` (`mood`: `morning` `day` `afternoon`
`evening` `night`), `sound`, `fx`, `camera` (`wide` `group` `medium` `two-shot` `close` `crash`
`whip` `follow` `reveal` `push-in` `pull-out` `shake`). Fields per beat: DIRECTOR.md "Beats".
`describeKit(kit).actions` lists them for your installed version.

**Automatic — never write these:** idle loops, lip sync, listeners turning to and looking at the
speaker, talking gestures, spacing by head size, the initial `profile` view, group/wide framing,
blinks/saccades/head nods (with `life`), vehicles hidden outside their drive, doors opening
for who goes through them and closing behind them.

## Checks: what they catch, how to react

`check()` returns `{ severity, where, message }`. Fix every **error** (unknown ids with a "did you
mean", someone acting in a block they are not in, a speaker missing from the block, overlapping
texts, blocks out of order, every scene/sequence validation issue). Read every **warning**: it says
what the director staged instead of what you asked (a walk that could not fit before the block
started, a view the rig does not draw, crossed legs). The picture checks report bodies outside
`SetDef.bounds`, faces covered by scenery for > 0.5 s, nose-to-nose standing, speakers out of
frame; `strict` adds the motion checks per frame (limbs spinning, held objects jumping, walking
backwards, hands over faces, a speaker still for > 2 s).

Common fixes: a beat needs the character there earlier → start them at the mark in the block's
`cast` (nothing moves before a block starts); two people at one mark → give each their own mark;
a speaker off frame → a `camera` beat or `camera.style: "conversation"`.

## Output and files

`direct` returns `scenes` keyed by block id whose `characters` map ids to ids (placeholders):
compile them in memory with `{ characters: kit.characters }`, or, for the CLI, write each rig to a
file and rewrite the map to relative paths (see `examples/director.ts`). `sequence.shots` start
each block on its first line (`from` inside its scene) and carry the block `transition`s.
`overlays` are the `texts` with screen rows; `music` the ducked beds (`volumeAt`).

## Voices, music and effects in the scenes

Give each line its voice (`Line.audio`, `Line.volume?`) and the music bed `embed: true`
(`staging.music: [{ src, volume, duck, embed: true }]`): the scenes then carry the whole mix — the
`say` speaks the file, the bed loops across the cuts and ducks under the lines — and `toon video`
renders it. The `sound` beat's `volume` scales the kit sound's own (`kit.sounds.<name>.volume`).
`check` also reports a character walking through another on the same ground line: stop before
them, or give the path its own depth (a mark with a `y`).
