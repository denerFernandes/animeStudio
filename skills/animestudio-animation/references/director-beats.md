# Director beats for motion (stagings)

In a director staging (`@anime-studio/director`, `direct(staging, lines, kit)`) beats are timed to
lines (`{ "line": 12, "word": "now", "offset": 0.1 }`) and places are marks or people, never
coordinates. The director turns them into the scene actions of this skill, plus what a person
would forget (idle loops, listeners turning to the speaker, spacing, talking hands).
Full table: [DIRECTOR.md → Beats](https://github.com/denerFernandes/animeStudio/blob/master/docs/DIRECTOR.md#beats-do).

## Motion beats

| Beat | Fields | Notes |
|---|---|---|
| `walk`, `run` | `who`, `to`, `until?` | Speed from the cast (walk 170 px/s, a run at its clip's natural speed). Turns through the angles; a run is drawn in the travel view |
| `enter` / `exit` | `who`, `from`/`to`, `run?`, `fly?` | Invisible before entering; from the top drops in and lands |
| `face`, `view`, `look` | `who`, `direction` / `value` / `target` | `view` turns through every drawing in between, one every two frames |
| `emotion` | `who`, `value` | Emotion pose |
| `gesture` | `who`, `clip`, `until?` | A clip (looped until `until`, else once — one wave, one shrug — whether or not the clip loops by itself). From the front `facepalm`, `despair`, `think`, `cover`, `excited`, `shout` are IK hand positions on the face |
| `take` | `who`, `target?`, `double?` | A cartoon take: squash and lean away, eyes shut, then stretch towards it, eyes wide, `surprised` |
| `hit` | `who`, `target`, `ko?` | Dash in, `punch`, impact frame, target thrown back spinning, K.O. until `getUp` |
| `fall` | `who`, `side?` | Trips (standing), thrown clear (riding), slips off (carried); stars; until `getUp` |
| `getUp` | `who` | From a seat, a bed, the ground or a fall |
| `sit` | `who`, `on?`, `view?`, `legs?`, `hands?` | Walks there and sits: hips on the seat, feet on the floor; 2.5D rigs posed in 3D, hands on the thighs (default), `hands: "knees"` or `"lap"`; on the ground `legs: "straight" \| "hug"`. Crossed legs are not supported |
| `lie`, `sleep` | `who`, `on?`, `view?` | Face up on the bed's `pillow`/`bed` anchor or the ground; `sleep` adds Zzz and the `sleep` emotion. 2.5D rigs sit down first, then lie back (≈1.35 s on the ground); flat rigs turn to the front to lie (`view`: another way); animals play their own `lie`/`sleep` clip; a `tuck` rig goes into its shell, and what it has in its hands falls to the floor beside it. Whoever sits there already lies down from their seat, without standing up (no `on`: where they sit). `getUp` reverses it. A prop on the floor where they lie goes under them |
| `quiet` | `who`, `until?` / `duration?` | A sleeper stops snoring: no Zzz until then (else until they wake). Put it where the snore sound stops |
| `mount`, `ride`, `dismount` | `who`, `vehicle`, `to`, `wobble?` | Seat on the saddle, feet on the pedals, hands on the bars; `wobble` for a beginner |
| `hide`, `peek` | `who`, `behind`, `until?` | Crouches behind something lower than the head; `peek` pops up and back |
| `hold` / `release` (people) | `who` (list), `arms?: "linked"` | Hand in hand; 2.5D rigs stand side by side (taller one behind) and walk as one row; `arms: "linked"`: arm in arm |
| `highFive`, `hug`, `carry` (piggyback), `cradle` | `who`, `target?` | Contact beats: the closeness is intended, no spacing warning |
| `pick`, `drop`, `give`, `throw`, `hold` (prop), `use`, `take` (prop), `putBack`, `dribble` | `who`, `prop`, … | Prop handling; the director walks over and picks the free hand |
| `press` | `who`, `at` | Presses a button/bell: walks within reach, the hand pushes in and back |
| `fly` | `who`, `to` | Rigs with wings: crouch, one arc, soft landing |

## Rules the director enforces (stage within them)

- One walks facing where one goes; a `face` the other way while walking waits for the walk.
- A second walk while walking starts when the first arrives.
- Walking while sitting or lying stands up first.
- Arms on 2.5D rigs move as 3D reaches along arcs in front of the body, one move at a time; a held
  object stays in the same hand when its holder turns round.
- `check(staging, lines, kit)` reports characters on top of each other or nose to nose for more
  than 0.5 s, bodies past the set's bounds, faces covered by scenery, legs too short for pedals.
  Run it (`{ strict: true }` before a render) and fix every warning.

## Scene-level equivalents

Without the director, build sitting and riding from `mount` (`on`, `anchor: "seat"`, `point`: the
hip joint, `behind`: the far leg's parts, `facing`) and `reach` (`footF`/`footB` to pedals or floor
points, `handF`/`handB` to a handlebar). It is much more work and easy to get wrong on a 2.5D rig
(the director poses the seated legs in 3D); prefer a staging for anything seated.
