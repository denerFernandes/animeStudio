/**
 * Four-legged cartoon animals from a short description (`AnimalLook`), the way `cartoonCharacter`
 * builds people: a dog, a cat, a fox, a horse, a hog (an original pig-like farm animal), a rabbit, a
 * bear, a sheep, a mouse or a dragon, drawn in the flat TV style (one even dark ink line, flat colours,
 * a face of its own per species) on a quadruped skeleton with real gaits.
 *
 * Construction (side view): three masses — the ribcage (the biggest, deep rather than long), the
 * pelvis (smaller, set higher) and the head — on a flexible spine (the `hips` and `body` bones meet
 * at the loin). The torso is one skinned outline over the two masses: a back line with withers, a
 * dip behind them, the loin and the croup sloping to the tail, and a belly line from the deep chest
 * tucking up to the flank (little for a hog, a bear or a sheep, whose bellies hang). The chest is a
 * prow in front of the front legs; the neck rises from the top-front of the ribcage at the species'
 * angle and the head hangs forward of and above the chest.
 *
 * Legs grow out of the masses and taper: the front leg from the shoulder blade (its IK root near
 * the withers, the point of the shoulder drawn in front of it) to the elbow at the chest line
 * pointing back, the forearm down to the wrist a quarter of the way up and the foot below it; the
 * hind leg as a lightning bolt — the hip joint inside the pelvis, the thigh forward to the stifle,
 * the gaskin back to the hock, the cannon down to the ankle and the foot: three bones on a zigzag IK
 * chain (the cannon turns with the thigh), so the stifle and the hock open and close together and
 * the bolt keeps its shape from the stretch of a push-off to the fold of a swing. Feet
 * follow the posture class: paws (digitigrade), hooves (unguligrade), flat soles (plantigrade: a
 * bear; a rabbit's folded hind feet — the heel on the ground under a low ankle, the whole sole
 * forward of it). Far legs are a shade darker.
 *
 * Drawing (`animalArt.ts`, `animalHeads.ts`): outlines are smooth curves authored as a few anchors
 * with tangents; a limb is tapered capsules joined at its joints. Every limb piece is drawn twice —
 * an ink pass (`thighFInk`, …: the shape stroked) under a fill pass (`thighF`, …) — so overlapping
 * pieces read as one silhouette with no seam lines inside it. Each species has its own profile head
 * (`PROFILE`: outline, muzzle patch, nose, ear placement, eye style — a white eye with a pupil, a
 * coloured iris with a slit or a round pupil, or a glossy bead) and front face (`FRONT`). In profile
 * the lower jaw is its own piece under the head (`jaw`, `jawInk`), the head's lower edge is the
 * mouth line and `smile` is the crease at its corner. The line is finer on the smallest animals.
 *
 * Profile facing right is the main view (`profile`); `half` (a three-quarter view turned toward the
 * camera: the body foreshortened, the far legs between the near ones, a three-quarter face), `front`
 * (looking at the camera) and `back` (walking away) share the skeleton. Feet are four IK chains —
 * hind legs `footF` / `footB` (bones `legF1 shinF legF2`, `legB1 shinB legB2`: thigh, gaskin,
 * cannon), front legs `handF` / `handB`
 * (bones `armF1 armF2`, `armB1 armB2`; F = the near side) — so the kit's conventions (`rigInfo`, the
 * director's measurements, `walkTo` stride matching) hold.
 *
 * Gaits (`quadrupedGait`) move each foot on its own phase: the walk is a lateral-sequence walk
 * (near hind 0, near fore 0.25, far hind 0.5, far fore 0.75: three feet down most of the time), the
 * trot moves diagonal pairs together with a short suspension, the run is a gallop (rotary, with an
 * extended suspension — the legs stretched out front and back — and a gathered one — the legs
 * crossed under an arched back —, for flexible runners; transverse with one gathered suspension and
 * a stiff back for a horse) or a bound (a rabbit, a mouse). In a run the feet are on the ground about
 * a fifth of the cycle and fly the rest, and the body stays near level. Planted feet stay put
 * on the ground while the body travels over them, the shoulders and the hips bob as two offset
 * balls, the head lags the shoulders and the tail follows the hips.
 */
import type { ToonDoc } from "@anime-studio/core";
import { type JawMouth, CRITTER_INK, CRITTER_LINE, add, clipSpeed, critterEmotions, critterInfo, ellipse, frontMouth, ink, len, lerp, mul, pathEl, rr, sub, turn } from "./critter";
import { type Node, bez, browSet, capsule, crossY, dirOf, earShape, eyeSet, flatten, mapNodes, mirrored, nd, oval, sideMouth, skin, union, unit } from "./animalArt";
import { type HeadSpace, EAR_PLACE, FRONT, FRONT_EARS, PROFILE } from "./animalHeads";
import type { RigInfo } from "./info";
import type { P, Tracks } from "./rig";
import { withViews } from "./views";
import { aimForward, mix, shade } from "./util";
import { type QuadrupedGait, gaitCrouch, quadrupedGait } from "./quadrupedGait";

export { type GaitLeg, type QuadrupedGait, gaitCrouch, quadrupedGait } from "./quadrupedGait";

export type AnimalSpecies = "dog" | "cat" | "fox" | "horse" | "hog" | "rabbit" | "bear" | "sheep" | "mouse" | "dragon";
export type AnimalEars = "pointy" | "floppy" | "long" | "round" | "horse" | "flop" | "fin" | "tall";
export type AnimalTail = "thin" | "bushy" | "stub" | "pompom" | "curl" | "hair" | "spade" | "long";
/** Which species head an animal uses. */
export type AnimalMuzzle = "dog" | "fox" | "cat" | "horse" | "bear" | "snout" | "rabbit" | "dragon" | "sheep" | "mouse";
export type AnimalMarking = "belly" | "muzzle" | "socks" | "spots" | "patch" | "blaze" | "tailTip" | "earTips" | "stripes" | "chest";

export interface AnimalLook {
  name: string;
  species: AnimalSpecies;
  /** The coat (fur, hide, scales). */
  color: string;
  /** The second colour: belly, muzzle, socks, spots and the other markings (default a light tone of `color`). */
  color2?: string;
  /** Markings in `color2` (default the species' own: a fox's white belly, chest and tail tip, its dark socks…). */
  markings?: AnimalMarking[];
  /** The colour of `socks` and `patch` when they should differ from `color2`. */
  color3?: string;
  /** Ears and tail other than the species' (a dog with pointy ears, a cat with a bushy tail). */
  ears?: AnimalEars;
  tail?: AnimalTail;
  /** Nose colour (default near black; a cat's, a rabbit's and a mouse's pink). */
  nose?: string;
  /** Inner ear colour (default a pink tone). */
  earInner?: string;
  /** Mane and tail hair (horse), wool (sheep), crest (dragon). */
  mane?: string;
  /** Hooves, claws and horns. */
  hoof?: string;
  /** A collar (its colour) with a round tag. */
  collar?: string;
  /** Wings on the back (their colour; `true`: the coat's second colour): flap and fly clips come with them. */
  wings?: string | boolean;
  /** Horns (their colour; `true`: `hoof`). The dragon has them by default. */
  horns?: string | boolean;
  /** Overall size multiplier (default 1: a medium dog is about a third of an adult's height). */
  size?: number;
  /** Body: `slim`, `normal` (default) or `chunky`. */
  build?: "slim" | "normal" | "chunky";
  /** Leg length multiplier (default 1). */
  legs?: number;
  /** Muzzle length multiplier (default 1). */
  muzzle?: number;
  /** Eye size multiplier (default 1). */
  eyes?: number;
  /** Whiskers (default on a cat, a fox and a mouse). */
  whiskers?: boolean;
}

// ------------------------------------------------------------------ species

/** The foot of the posture class: paws (digitigrade), hooves and trotters (unguligrade), flat soles (plantigrade). */
type Foot = "paw" | "hoof" | "trotter" | "claw" | "plantigrade";
type RunStyle = "rotary" | "transverse" | "bound";

interface GaitSpec { dur: number; a: number; duty: number }

/**
 * A species' construction. Lengths are in units of the ribcage's height `R` (px at size 1), as in
 * the quadrupeds skill's proportion table.
 */
interface Species {
  R: number;
  /** Front leg height: ground to the chest line (the bottom of the ribcage). */
  leg: number;
  /** Body length: the chest's front to the buttock. */
  len: number;
  /** The ribcage's length (its height is 1) and the pelvis's height. */
  rib: number; pelvis: number;
  /** Belly: how far it tucks up from the chest line to the flank (negative: it hangs), and how far it sags under the chest line in the middle. */
  tuck: number; hang?: number;
  /** Back line: the withers above the ribcage's top, the croup below it (negative: the rump is higher), a shoulder hump. */
  withers: number; croup: number; hump?: number;
  /** How far the spine arches and hollows in the run (degrees; default by the run's style: a horse's back is stiff, a cat's very supple). */
  flex?: number;
  /** The loin raised into an arch (a rabbit's round back), R. */
  arch?: number;
  /** How far forward of the buttock the hock stands (of the pelvis's half length; default 0.05), and how far the cannon slants forward (default 0.2: a hoof 0.06). */
  hockAt?: number; cannon?: number;
  /** How steeply the neck's top line leaves the withers, as a fraction of the neck's angle (default 0.5: a dished line; over 1: an arched crest). */
  crest?: number;
  /** Neck: length, angle above the horizontal (degrees), width at the base and at the head. */
  neck: [number, number, number, number];
  /** Head: the skull's radius (R) and the head design (`PROFILE` / `FRONT` in animalHeads.ts). */
  head: { r: number; muzzle: AnimalMuzzle };
  /** Leg widths: front (upper arm at the elbow, forearm, wrist), hind (thigh, gaskin at the hock, cannon). */
  fw: [number, number, number]; hw: [number, number, number];
  /** How far forward of the hip→hock line the stifle stands, as a fraction of that line (default 0.22; a rabbit's folded leg more). */
  stifle?: number;
  /** The wrist's height over the front leg's, the hock's over the hind leg's. */
  wrist: number; hock: number;
  foot: Foot;
  /** Foot length and height (hoof, paw thickness). */
  footLen: number; footH: number;
  /** Hind feet longer than front ones (a mouse). */
  hindFoot?: number;
  ears: AnimalEars; earSize: number;
  tail: AnimalTail; tailLen: number; tailW: number;
  run: RunStyle;
  /** `a`: half the planted foot's travel as a fraction of the hind leg's length. */
  gaits: { walk: GaitSpec; trot: GaitSpec; run: GaitSpec };
  markings: AnimalMarking[];
  nose: string;
  whiskers?: boolean;
  teeth?: JawMouth["teeth"];
  spikes?: boolean; wool?: boolean; horns?: boolean; wings?: boolean;
}

const SPECIES: Record<AnimalSpecies, Species> = {
  dog: {
    R: 78, leg: 1.0, len: 2.0, rib: 1.2, pelvis: 0.7, tuck: 0.34, withers: 0.06, croup: 0.04,
    neck: [0.5, 44, 0.62, 0.44], head: { r: 0.44, muzzle: "dog" },
    fw: [0.25, 0.17, 0.13], hw: [0.5, 0.17, 0.13], wrist: 0.2, hock: 0.34, foot: "paw", footLen: 0.36, footH: 0.14,
    ears: "floppy", earSize: 1, tail: "thin", tailLen: 0.95, tailW: 0.13, run: "rotary",
    gaits: { walk: { dur: 0.86, a: 0.27, duty: 0.66 }, trot: { dur: 0.52, a: 0.36, duty: 0.42 }, run: { dur: 0.44, a: 0.28, duty: 0.2 } },
    markings: ["muzzle", "chest"], nose: "#2a201e",
  },
  cat: {
    R: 48, leg: 0.8, len: 2.0, rib: 1.15, pelvis: 0.68, tuck: 0.3, withers: 0.04, croup: -0.03, arch: 0.04,
    neck: [0.34, 36, 0.62, 0.5], head: { r: 0.54, muzzle: "cat" },
    fw: [0.24, 0.15, 0.12], hw: [0.52, 0.16, 0.12], wrist: 0.2, hock: 0.33, foot: "paw", footLen: 0.36, footH: 0.15,
    ears: "pointy", earSize: 1, tail: "long", tailLen: 2.0, tailW: 0.13, run: "rotary",
    gaits: { walk: { dur: 0.9, a: 0.3, duty: 0.66 }, trot: { dur: 0.5, a: 0.34, duty: 0.42 }, run: { dur: 0.36, a: 0.27, duty: 0.18 } },
    markings: ["muzzle", "chest"], nose: "#e58a9a", whiskers: true,
  },
  fox: {
    R: 56, leg: 0.9, len: 2.1, rib: 1.15, pelvis: 0.66, tuck: 0.32, withers: 0.05, croup: 0.03,
    neck: [0.5, 40, 0.6, 0.44], head: { r: 0.46, muzzle: "fox" },
    fw: [0.22, 0.14, 0.1], hw: [0.48, 0.14, 0.1], wrist: 0.22, hock: 0.32, foot: "paw", footLen: 0.34, footH: 0.13,
    ears: "tall", earSize: 1.1, tail: "bushy", tailLen: 1.65, tailW: 0.55, run: "rotary",
    gaits: { walk: { dur: 0.8, a: 0.3, duty: 0.66 }, trot: { dur: 0.46, a: 0.38, duty: 0.4 }, run: { dur: 0.38, a: 0.286, duty: 0.182 } },
    markings: ["belly", "chest", "muzzle", "tailTip", "socks", "earTips"], nose: "#2a201e", whiskers: true,
  },
  horse: {
    R: 128, leg: 1.3, len: 2.2, rib: 1.25, pelvis: 0.86, tuck: 0.17, withers: 0.16, croup: 0.06, hockAt: 0.12, crest: 1.25,
    neck: [0.9, 54, 0.8, 0.46], head: { r: 0.34, muzzle: "horse" },
    fw: [0.36, 0.22, 0.16], hw: [0.74, 0.26, 0.17], wrist: 0.36, hock: 0.42, foot: "hoof", footLen: 0.2, footH: 0.12,
    ears: "horse", earSize: 1, tail: "hair", tailLen: 1.2, tailW: 0.26, run: "transverse",
    gaits: { walk: { dur: 1.15, a: 0.28, duty: 0.64 }, trot: { dur: 0.72, a: 0.32, duty: 0.44 }, run: { dur: 0.56, a: 0.26, duty: 0.208 } },
    markings: ["blaze", "socks"], nose: "#2a201e",
  },
  hog: {
    R: 84, leg: 0.55, len: 2.0, rib: 1.15, pelvis: 0.86, tuck: -0.06, hang: 0.1, withers: 0.03, croup: 0.04, hockAt: 0.45,
    neck: [0.1, 20, 0.7, 0.6], head: { r: 0.46, muzzle: "snout" },
    fw: [0.34, 0.21, 0.16], hw: [0.6, 0.24, 0.16], wrist: 0.32, hock: 0.38, foot: "trotter", footLen: 0.18, footH: 0.13,
    ears: "flop", earSize: 1, tail: "curl", tailLen: 0.75, tailW: 0.075, run: "transverse",
    gaits: { walk: { dur: 0.72, a: 0.28, duty: 0.66 }, trot: { dur: 0.44, a: 0.3, duty: 0.44 }, run: { dur: 0.36, a: 0.234, duty: 0.208 } },
    markings: [], nose: "#c86a7e",
  },
  rabbit: {
    R: 50, leg: 0.42, len: 1.4, rib: 1.0, pelvis: 1.0, tuck: 0.06, withers: 0.14, croup: -0.3, arch: 0.1, stifle: 0.42,
    neck: [0.08, 35, 0.6, 0.56], head: { r: 0.5, muzzle: "rabbit" },
    fw: [0.24, 0.14, 0.11], hw: [0.78, 0.22, 0.18], wrist: 0.2, hock: 0.06, foot: "plantigrade", footLen: 0.46, footH: 0.12,
    ears: "long", earSize: 1.3, tail: "pompom", tailLen: 0.3, tailW: 0.24, run: "bound",
    gaits: { walk: { dur: 0.7, a: 0.3, duty: 0.5 }, trot: { dur: 0.5, a: 0.36, duty: 0.4 }, run: { dur: 0.4, a: 0.286, duty: 0.195 } },
    markings: ["muzzle", "chest", "tailTip"], nose: "#e58a9a", teeth: "buck",
  },
  bear: {
    R: 108, leg: 0.8, len: 2.0, rib: 1.25, pelvis: 0.76, tuck: 0.06, hang: 0.03, withers: 0.06, hump: 0.14, croup: 0.1, hockAt: 0.2, stifle: 0.16,
    neck: [0.24, 26, 0.86, 0.74], head: { r: 0.42, muzzle: "bear" },
    fw: [0.38, 0.26, 0.22], hw: [0.48, 0.26, 0.22], wrist: 0.1, hock: 0.08, foot: "plantigrade", footLen: 0.42, footH: 0.13,
    ears: "round", earSize: 1, tail: "stub", tailLen: 0.16, tailW: 0.12, run: "rotary", flex: 8,
    gaits: { walk: { dur: 1.1, a: 0.28, duty: 0.66 }, trot: { dur: 0.66, a: 0.32, duty: 0.44 }, run: { dur: 0.5, a: 0.247, duty: 0.208 } },
    markings: ["muzzle"], nose: "#2a201e",
  },
  sheep: {
    R: 88, leg: 0.66, len: 1.7, rib: 1.2, pelvis: 0.82, tuck: 0.04, withers: 0.02, croup: 0.04, hockAt: 0.35,
    neck: [0.32, 40, 0.5, 0.4], head: { r: 0.3, muzzle: "sheep" },
    fw: [0.14, 0.1, 0.08], hw: [0.16, 0.11, 0.08], wrist: 0.32, hock: 0.38, foot: "hoof", footLen: 0.12, footH: 0.09,
    ears: "flop", earSize: 0.8, tail: "stub", tailLen: 0.16, tailW: 0.2, run: "transverse",
    gaits: { walk: { dur: 0.85, a: 0.28, duty: 0.66 }, trot: { dur: 0.5, a: 0.32, duty: 0.44 }, run: { dur: 0.42, a: 0.247, duty: 0.208 } },
    markings: [], nose: "#2a201e", wool: true,
  },
  mouse: {
    R: 24, leg: 0.38, len: 1.8, rib: 1.1, pelvis: 0.82, tuck: 0.1, withers: 0, croup: -0.12, arch: 0.08,
    neck: [0.1, 40, 0.7, 0.66], head: { r: 0.46, muzzle: "mouse" },
    fw: [0.22, 0.13, 0.1], hw: [0.5, 0.16, 0.1], wrist: 0.2, hock: 0.3, foot: "paw", footLen: 0.34, footH: 0.14, hindFoot: 1.6,
    ears: "round", earSize: 1.5, tail: "long", tailLen: 3.0, tailW: 0.08, run: "bound",
    gaits: { walk: { dur: 0.5, a: 0.3, duty: 0.62 }, trot: { dur: 0.34, a: 0.34, duty: 0.42 }, run: { dur: 0.26, a: 0.28, duty: 0.2 } },
    markings: ["belly"], nose: "#e58a9a", whiskers: true, teeth: "buck",
  },
  dragon: {
    R: 96, leg: 0.8, len: 2.2, rib: 1.2, pelvis: 0.76, tuck: 0.24, withers: 0.05, croup: 0.02,
    neck: [0.8, 50, 0.52, 0.4], head: { r: 0.42, muzzle: "dragon" },
    fw: [0.32, 0.18, 0.14], hw: [0.68, 0.24, 0.16], wrist: 0.22, hock: 0.34, foot: "claw", footLen: 0.38, footH: 0.14,
    ears: "fin", earSize: 1, tail: "spade", tailLen: 1.9, tailW: 0.28, run: "rotary",
    gaits: { walk: { dur: 1, a: 0.3, duty: 0.66 }, trot: { dur: 0.6, a: 0.34, duty: 0.42 }, run: { dur: 0.48, a: 0.26, duty: 0.195 } },
    markings: ["belly"], nose: "#2a201e", spikes: true, horns: true, wings: true, teeth: "fangs",
  },
};

/** The species `animalCharacter` draws. */
export const ANIMAL_SPECIES = Object.keys(SPECIES) as AnimalSpecies[];

// ------------------------------------------------------------------ geometry

/** The middle joint of a two-bone chain from `a` to `c`, on the side `side` (+1: left of a→c, i.e. behind for a leg pointing down facing right). */
function middleJoint(a: P, c: P, l1: number, l2: number, side: 1 | -1): P {
  const d = Math.min(len(sub(c, a)), l1 + l2 - 1e-3);
  const u = mul(sub(c, a), 1 / len(sub(c, a)));
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const n: P = [u[1] * side, -u[0] * side];
  return add(add(a, mul(u, x)), mul(n, h));
}

/** A hind leg at rest: the thigh, the gaskin and the cannon as vectors, and the side its stifle folds to. */
interface HindLeg { t: P; g: P; c: P; bend: 1 | -1 }

/**
 * The stifle and the hock of a hind leg from its hip joint to its ankle, as the zigzag IK chain
 * solves it: the cannon turns with the thigh, so the two joints open and close together. `reach` is
 * how far the ankle can be from the hip.
 */
function hindJoints(J: P, ankle: P, h: HindLeg): { K: P; H: P; reach: number } {
  const v1 = add(h.t, h.c), l1 = len(v1), l2 = len(h.g);
  // (Neither joint passes the straight line: the chain stops 6° short of it, as the solver does.)
  const off = (v: P) => h.bend * (((((Math.atan2(v[1], v[0]) - Math.atan2(v1[1], v1[0])) * 180) / Math.PI + 540) % 360) - 180);
  const dt = off(h.t), dc = off(h.c);
  const at = (turn: number) => Math.sqrt(Math.max(0, l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos((turn * Math.PI) / 180)));
  const far = Math.min(l1 + l2 - 1e-4, at(Math.max(0, dt, dc) + 6)), near = Math.min(far, Math.max(Math.abs(l1 - l2) + 1e-4, at(174 + Math.min(0, dt, dc))));
  const d = Math.max(near, Math.min(far, len(sub(ankle, J))));
  const base = Math.atan2(ankle[1] - J[1], ankle[0] - J[0]);
  const a1 = base - h.bend * Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const a2 = base + h.bend * Math.acos(Math.max(-1, Math.min(1, (l2 * l2 + d * d - l1 * l1) / (2 * l2 * d))));
  const K = add(J, turn(h.t, [0, 0], ((a1 - Math.atan2(v1[1], v1[0])) * 180) / Math.PI));
  return { K, H: add(K, [Math.cos(a2) * l2, Math.sin(a2) * l2]), reach: far };
}

const fmt = (p: P) => `${rr(p[0])} ${rr(p[1])}`;
const W1 = (bone: string) => ({ [bone]: 1 });
const W2 = (a: string, b: string, t: number) => ({ [a]: 1 - t, [b]: t });

// ------------------------------------------------------------------ builder

/**
 * A four-legged animal from a description: skeleton, drawing, face controls (`emotion`, `look`,
 * `mouth` — a hinged jaw that lip syncs —, `view`), gaits and clips. Measure it for the director with
 * `animalInfo(doc)`; its natural speeds with `animalSpeed(doc)`. `meta.kit.anatomy` records the
 * construction at rest (the three masses, the spine, the chest line and the leg joints).
 */
export function animalCharacter(look: AnimalLook): ToonDoc {
  const sp = SPECIES[look.species];
  if (!sp) throw new Error(`animalCharacter: unknown species "${look.species}" (${ANIMAL_SPECIES.join(", ")})`);
  const k = look.size ?? 1;
  const bk = look.build === "chunky" ? 1.12 : look.build === "slim" ? 0.9 : 1;
  const lk = look.legs ?? 1;
  const R0 = sp.R * k, R = R0 * bk;
  const wk = Math.sqrt(bk) * R0;
  // The style's line, a little finer on the smallest animals (a mouse's legs are a few px wide).
  const W = rr(CRITTER_LINE * Math.min(1, 0.4 + (0.6 * R0) / 48));
  const plantHind = sp.foot === "plantigrade";
  const hoofed = sp.foot === "hoof" || sp.foot === "trotter";

  // ---------------------------------------------------------------- the masses
  const Lfront = sp.leg * R0 * lk;
  const yc = -Lfront; // chest line: the bottom of the ribcage
  const yt = yc - R; // the ribcage's top
  const L = sp.len * R0 * (0.5 + 0.5 * bk);
  const xf = L / 2, xb = -L / 2; // chest front, buttock
  const rx = (sp.rib * R) / 2;
  const Cr: P = [xf - rx * 0.92, yc - R / 2];
  const Pm = sp.pelvis * R;
  const prx = Pm * 0.62;
  const pelvisTop = yt + sp.croup * R;
  const Cp: P = [xb + prx * 0.95, pelvisTop + Pm / 2];
  const hang = (sp.hang ?? 0) * R;

  // ---------------------------------------------------------------- legs at rest
  // Front: the forearm column a little behind the chest's front; the elbow at the chest line, back.
  const fwk = sp.fw.map((v) => v * wk) as [number, number, number];
  const hwk = sp.hw.map((v) => v * wk) as [number, number, number];
  const footLen = sp.footLen * R0, footH = sp.footH * R0;
  const xFore = xf - 0.36 * R - fwk[1] * 0.5;
  const plantFore = sp.foot === "plantigrade";
  const wristH = Math.max(sp.wrist * Lfront, footH * 1.1);
  const Wr: P = [xFore + 0.02 * R, -wristH];
  const E: P = [xFore - 0.06 * R, yc + 0.04 * R];
  // The IK root: the shoulder blade near the withers, forward of the elbow so the leg has room to reach.
  const Q: P = [xFore + 0.12 * R, yt + 0.26 * R];
  const S: P = [xf - 0.18 * R, yt + 0.56 * R]; // the point of the shoulder (fixed in the upper bone)
  // Front toe: where the foot rolls.
  const toeF: P = plantFore ? [Wr[0] + footLen, 0] : hoofed ? [Wr[0] + footLen * 0.75, 0] : [Wr[0] + footLen * 0.7, 0];
  // Hind: hip joint in the pelvis, hock back, ankle under it (plumb from the buttock), stifle forward.
  const J: P = [Cp[0] + prx * 0.12, Cp[1] + Pm * 0.1];
  const hindH = -J[1];
  const ankleH = plantHind ? footH * 0.6 : hoofed ? Math.max(footH * 1.6, hindH * 0.1) : footH * 0.75;
  // (A flat foot: the heel on the ground under a low ankle joint, the whole sole forward of it — so
  // the sole stays flat while the leg works above it.)
  const hockH = Math.max((plantHind ? Math.max(sp.hock, 0.2) : sp.hock) * hindH, ankleH + 1);
  const H: P = plantHind ? [xb + prx * 0.25, -hockH] : [xb + prx * (sp.hockAt ?? 0.05), -hockH];
  const hindFoot = footLen * (sp.hindFoot ?? 1) * (plantHind ? 1.5 : 1);
  const A: P = plantHind ? [H[0] + 0.04 * R, -ankleH] : [H[0] + (hockH - ankleH) * (sp.cannon ?? (hoofed ? 0.06 : 0.2)), -ankleH];
  const toeH: P = plantHind ? [A[0] + hindFoot * 0.95, 0] : hoofed ? [A[0] + footLen * 0.55, 0] : [A[0] + hindFoot * 0.92, 0];
  const Lf1 = len(sub(E, Q)), Lf2 = len(sub(Wr, E));
  const Lh1 = len(sub(H, J)), Lh2 = len(sub(A, H));
  // The stifle: forward of the hip→hock line, at about the belly line.
  const uJH = unit(sub(H, J)), fwdJH: P = [-uJH[1], uJH[0]]; // perpendicular, pointing forward
  const nJH: P = mul(fwdJH, fwdJH[0] < 0 ? -1 : 1);
  const K: P = add(lerp(J, H, 0.48), mul(nJH, Lh1 * (sp.stifle ?? 0.22)));

  // ---------------------------------------------------------------- the torso: one outline over the two masses
  const pivot: P = [lerp(Cp, Cr, 0.5)[0], yt + R * 0.42];
  const withersP: P = [Cr[0] + 0.14 * R, yt - (sp.withers + (sp.hump ?? 0)) * R];
  const flankY = yc - sp.tuck * R;
  // Keep the back line running forwards even on a compact body whose pelvis overlaps the ribcage.
  const croupX = Cp[0] + prx * 0.25, loinX = Math.max(lerp(Cp, Cr, 0.5)[0], croupX + 0.2 * R);
  const loinY = lerp([0, pelvisTop], [0, withersP[1]], 0.5)[1] + 0.03 * R - (sp.arch ?? 0) * R;
  const tailRoot: P = [xb + prx * 0.36, pelvisTop + Pm * 0.1];
  const wB = W1("body"), wH = W1("hips"), wM = W2("hips", "body", 0.5);
  const prow: Node = { p: [xf, yc - 0.5 * R], a: 92, w: wB }; // the chest's prow, in front of the front legs
  const chestLow: Node = { p: [xf - 0.2 * R, yc - 0.07 * R], a: 152, w: wB };
  const chestBottom: Node = { p: [Cr[0] + 0.02 * R, yc + hang * 0.4], a: 180, w: wB }; // the deep chest behind the elbow
  const bellyMid: Node[] = hang ? [{ p: [lerp(Cr, Cp, 0.5)[0], yc + hang], a: 180, w: wM }] : [];
  const flank: Node = { p: [Cp[0] + prx * 0.85, flankY], a: sp.tuck > 0.15 ? 197 : 184, w: wH }; // the tuck-up in front of the stifle
  const back: Node[] = [
    { p: tailRoot, a: -52, w: wH },
    { p: [croupX, pelvisTop], a: -6, w: wH },
    // (A compact body — a rabbit — has no room for a loin between the croup and the withers.)
    ...(withersP[0] - croupX > 0.6 * R ? [{ p: [loinX, loinY] as P, w: wM }] : []),
    { p: withersP, ...(sp.arch ? {} : { a: sp.hump ? 6 : -2 }), w: wB },
  ];
  const torsoN: Node[] = [
    prow, chestLow, chestBottom, ...bellyMid, flank,
    { p: [Cp[0] - prx * 0.1, Cp[1] + Pm * 0.44], a: 180, w: wH },
    { p: [xb, Cp[1] + Pm * 0.06], a: -90, w: wH }, // the buttock
    ...back,
    { p: [xf - 0.3 * R, yt + 0.22 * R], a: 58, w: wB },
  ];
  const torsoPoly = flatten(torsoN);
  const backY = (x: number) => crossY(torsoPoly, x, true);

  // ---------------------------------------------------------------- neck and head
  const [nl, na, nwb, nwt] = [sp.neck[0] * R0, sp.neck[1], sp.neck[2] * wk, sp.neck[3] * wk];
  const N0: P = [xf - 0.3 * R, yt + 0.34 * R];
  const nu: P = [Math.cos((na * Math.PI) / 180), -Math.sin((na * Math.PI) / 180)];
  const N1: P = add(N0, mul(nu, nl + 0.3 * R));
  const kind = sp.head.muzzle;
  const hd = PROFILE[kind], fd = FRONT[kind];
  const hr = sp.head.r * R0, hry = hr * 0.95;
  const mz = look.muzzle ?? 1;
  // Head space (the skull's radius 1, x toward the nose) → setup space; the muzzle stretches with `look.muzzle`.
  const stretch = (x: number) => (x > 0.9 ? 0.9 + (x - 0.9) * mz : x);
  const hrot = (p: P): P => turn(p, [0, 0], hd.tilt);
  const hc: P = sub(N1, hrot([hd.atlas[0] * hr, hd.atlas[1] * hr]));
  const T = (x: number, y: number): P => add(hc, hrot([stretch(x) * hr, y * hr]));
  const hs: HeadSpace = { T, N: (nodes) => mapNodes(nodes, (p) => T(p[0], p[1]), hd.tilt), s: hr, tilt: hd.tilt, W };
  const snout = T(hd.snout[0], hd.snout[1]);

  // ---------------------------------------------------------------- colours
  const coat = look.color;
  const c2 = look.color2 ?? mix(coat, "#fff8ec", 0.65);
  const c3 = look.color3 ?? (look.species === "fox" ? "#2e2622" : c2);
  const marks = new Set(look.markings ?? sp.markings);
  const nose = look.nose ?? sp.nose;
  const hoof = look.hoof ?? (hoofed ? "#4a3a30" : "#f4ead8");
  const mane = look.mane ?? (look.species === "sheep" ? "#f6f1e6" : shade(coat, 0.55));
  const wingColor = look.wings === true || (look.wings === undefined && sp.wings) ? c2 : (look.wings || undefined);
  const hornColor = look.horns === true || (look.horns === undefined && sp.horns) ? (look.hoof ?? "#f2e6c8") : (look.horns || undefined);
  const palette: Record<string, string> = {
    ink: CRITTER_INK,
    coat, coatFar: shade(coat, 0.8), coat2: c2, coat2Far: shade(c2, 0.84), coat3: c3, coat3Far: shade(c3, 0.84),
    ear: shade(coat, 0.74), earFar: shade(coat, 0.62),
    nose, earInner: look.earInner ?? mix(coat, "#f2a0ac", 0.6), mouth: "#5a2028", tongue: "#e86a7a", teeth: "#ffffff",
    hoof, hoofFar: shade(hoof, 0.82), mane, maneFar: shade(mane, 0.85), white: "#ffffff",
    ...(look.collar ? { collar: look.collar, tag: "#f2c94c" } : {}),
    ...(wingColor ? { wing: wingColor, wingFar: shade(wingColor, 0.82), wingBone: shade(coat, 0.8) } : {}),
    ...(hornColor ? { horn: hornColor, hornFar: shade(hornColor, 0.84) } : {}),
  };
  const muzzleFill = marks.has("muzzle") ? "palette(coat2)" : "palette(coat)";

  // ---------------------------------------------------------------- skeleton
  const off = (p: P, dx: number, dy = 0): P => [p[0] + dx, p[1] + dy];
  // The far legs stand a little behind and above the near ones in the picture (a hint of depth).
  const farDx = -0.05 * R, farDy = -0.015 * R;
  // Standing, the far feet are staggered (the hind one forward, the front one back) so a pair reads as two.
  const farHind = (plantHind ? 0.14 : 0.26) * R, farFore = -0.22 * R;
  const reframe = (p: P, a: P, b: P, a2: P, b2: P): P => {
    const th = (Math.atan2(b2[1] - a2[1], b2[0] - a2[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])) * 180 / Math.PI;
    return add(turn(p, a, th), sub(a2, a));
  };
  const nearJ = { Q, S, E, Wr, toeF, J, K, H, A, toeH };
  const farJ = (() => {
    const Q2 = off(Q, farDx, farDy), J2 = off(J, farDx, farDy);
    const Wr2 = off(Wr, farDx + farFore, farDy), A2 = off(A, farDx + farHind, farDy);
    const E2 = middleJoint(Q2, Wr2, Lf1, Lf2, -1), H2 = middleJoint(J2, A2, Lh1, Lh2, -1);
    return { Q: Q2, S: reframe(S, Q, E, Q2, E2), E: E2, Wr: Wr2, toeF: off(toeF, farDx + farFore, farDy), J: J2, K: reframe(K, J, H, J2, H2), H: H2, A: A2, toeH: off(toeH, farDx + farHind, farDy) };
  })();
  // The hind leg is a zigzag chain: the side its stifle folds to, as it stands.
  const hindBend = (j: { J: P; K: P; H: P; A: P }): 1 | -1 => {
    const v1 = add(sub(j.K, j.J), sub(j.A, j.H)), to = sub(j.A, j.J);
    return v1[0] * to[1] - v1[1] * to[0] >= 0 ? 1 : -1;
  };
  const hindRest: HindLeg = { t: sub(K, J), g: sub(H, K), c: sub(A, H), bend: hindBend(nearJ) };
  const footBone = (id: string, parent: string, at: P, tip: P) => ({ id, parent, from: at, to: tip, inheritRotation: false });
  const nTail = sp.tail === "stub" || sp.tail === "pompom" ? 1 : sp.tail === "curl" ? 4 : 3;
  const tailKind = look.tail ?? sp.tail;
  const earKind = look.ears ?? sp.ears;
  const tail0: P = tailRoot;
  const tailDir = tailKind === "hair" ? 118 : tailKind === "long" ? -158 : tailKind === "spade" ? 158 : tailKind === "thin" ? -146 : tailKind === "bushy" ? 150 : tailKind === "curl" ? -160 : -165;
  const tl = (sp.tailLen * R0) / nTail;
  const tailPts: P[] = [add(tail0, [prx * 0.14, prx * 0.1])];
  for (let i = 0; i < nTail; i++) {
    const curl = tailKind === "curl" ? i * 85 : tailKind === "long" ? i * 32 : tailKind === "thin" ? i * 30 : tailKind === "spade" ? -i * 16 : tailKind === "hair" ? -i * 6 : tailKind === "bushy" ? -i * 20 : 0;
    const a = ((tailDir + curl) * Math.PI) / 180;
    tailPts.push(add(tailPts[i], [Math.cos(a) * tl, Math.sin(a) * tl]));
  }
  // Ears: the species' own sit where its head is drawn for them; another kind takes its usual place.
  const ownEars = earKind === sp.ears;
  const ep = EAR_PLACE[earKind];
  const earAt: P = ownEars ? hd.ear : ep.near, earGap: P = (ownEars && hd.earGap) || ep.gap;
  const earLen = hr * ep.len * sp.earSize;
  const earNearBase = T(earAt[0], earAt[1]), earFarBase = T(earAt[0] + earGap[0], earAt[1] + earGap[1]);
  const earNearTip = add(earNearBase, mul(dirOf(ep.dir + hd.tilt), earLen)), earFarTip = add(earFarBase, mul(dirOf(ep.farDir + hd.tilt), earLen * 0.96));
  const eyeC = T(hd.eye[0], hd.eye[1]);
  const wingRoot: P = [Cr[0] + 0.05 * R, yt + 0.1 * R];
  const skeleton: Record<string, unknown>[] = [
    { id: "root" },
    { id: "ground", from: [0, 0] },
    { id: "hips", parent: "root", from: pivot, to: J, mass: 3 },
    { id: "body", parent: "hips", from: pivot, to: Q, mass: 3 },
    { id: "neck", parent: "body", from: N0, to: N1, mass: 1.5 },
    { id: "head", parent: "neck", from: N1, to: snout, mass: 1.2, limits: { rotation: [-40, 40] } },
    { id: "pupils", parent: "head", from: eyeC },
    { id: "earF", parent: "head", from: earNearBase, to: earNearTip, mass: 0.3 },
    { id: "earB", parent: "head", from: earFarBase, to: earFarTip, mass: 0.3 },
    ...tailPts.slice(0, -1).map((p, i) => ({ id: `tail${i + 1}`, parent: i ? `tail${i}` : "hips", from: p, to: tailPts[i + 1], mass: 0.3 })),
    // Legs: far first.
    { id: "legB1", parent: "hips", from: farJ.J, to: farJ.K, mass: 0.6 },
    { id: "shinB", parent: "legB1", from: farJ.K, to: farJ.H, mass: 0.4 },
    { id: "legB2", parent: "shinB", from: farJ.H, to: farJ.A, mass: 0.3 },
    footBone("footB", "legB2", farJ.A, farJ.toeH),
    { id: "armB1", parent: "body", from: farJ.Q, to: farJ.E, mass: 0.6 },
    { id: "armB2", parent: "armB1", from: farJ.E, to: farJ.Wr, mass: 0.5 },
    footBone("handB", "armB2", farJ.Wr, farJ.toeF),
    { id: "legF1", parent: "hips", from: J, to: K, mass: 0.6 },
    { id: "shinF", parent: "legF1", from: K, to: H, mass: 0.4 },
    { id: "legF2", parent: "shinF", from: H, to: A, mass: 0.3 },
    footBone("footF", "legF2", A, toeH),
    { id: "armF1", parent: "body", from: Q, to: E, mass: 0.6 },
    { id: "armF2", parent: "armF1", from: E, to: Wr, mass: 0.5 },
    footBone("handF", "armF2", Wr, toeF),
    ...(wingColor ? [
      { id: "wingB", parent: "body", from: off(wingRoot, 0.1 * R), to: add(wingRoot, [-0.2 * L + 0.1 * R, -0.8 * R]), mass: 0.4 },
      { id: "wingF", parent: "body", from: wingRoot, to: add(wingRoot, [-0.25 * L, -0.8 * R]), mass: 0.4 },
    ] : []),
  ];

  // ---------------------------------------------------------------- art
  const art: Record<string, string> = {};
  const parts: Record<string, unknown>[] = [];
  const st = (fill: string, w = W) => ({ fill, stroke: "palette(ink)", strokeWidth: rr(w), attrs: { "stroke-linejoin": "round" } });
  const inkStyle = { fill: "palette(ink)", stroke: "palette(ink)", strokeWidth: rr(W * 2), attrs: { "stroke-linejoin": "round" } };
  const skinned = (id: string, nodes: Node[], style: Record<string, unknown>, closed = true) => ({ id, type: "skinned", ...skin(nodes, closed), ...style });
  const uni = (shapes: string[], fill: string) => union(shapes, fill, W);
  const rigid = (id: string, bone: string, markup: string) => { art[id] = markup; return { id, type: "rigid", bone, art: id }; };
  const fillOf = (d: string, fill: string, extra = "") => pathEl(d, `fill="${fill}" ${extra}`);
  const lineOf = (d: string, w = 1, color = "palette(ink)") => pathEl(d, `fill="none" ${ink(W * w, color)}`);
  art.shadow = ellipse([lerp([xb, 0], [xf, 0], 0.5)[0] + R * 0.1, 0], L * 0.5 + R * 0.35, Math.max(3, R * 0.09), `fill="#000000" opacity="0.14"`);
  parts.push({ id: "shadow", type: "rigid", bone: "ground", art: "shadow" });

  // Legs: tapered capsules that join in a round at each joint — the upper arm from the shoulder
  // blade to the elbow, the forearm, the foot; the thigh as a drumstick (hip, stifle forward, hock),
  // the cannon, the foot. A side's pieces are inked together, then filled: one silhouette.
  const socks = marks.has("socks");
  /** A foot under its joint `j` (radius `rj`) reaching `toe` on the ground: the silhouette's shapes and what is drawn over the fill. */
  const footArt = (j: P, rj: number, toe: P, fl: number, far: boolean, fore: boolean): { shapes: string[]; over: string } => {
    const g = j[1] + (fore ? wristH : ankleH); // the ground under this foot (far feet stand a little higher)
    const h = footH, x1 = toe[0];
    const hoofFill = `palette(hoof${far ? "Far" : ""})`;
    if (hoofed) {
      // The cannon (front: from the knee), the fetlock, a sloping pastern and the hoof.
      const fet: P = [j[0] - rj * 0.2, g - h * 2.1], pas: P = [x1 - fl * 0.5, g - h * 0.95];
      const top: [P, P] = [[pas[0] - rj * 1.05, g - h], [pas[0] + rj * 1.0, g - h]];
      const hoofD = `M${fmt(top[0])} L${fmt(top[1])} L${fmt([x1 + h * 0.1, g - h * 0.12])} Q${fmt([x1 + h * 0.14, g])} ${fmt([x1 - h * 0.05, g])} L${fmt([top[0][0] - h * 0.12, g])} Q${fmt([top[0][0] - h * 0.3, g])} ${fmt([top[0][0] - h * 0.22, g - h * 0.25])} Z`;
      const shapes = fore && j[1] < g - h * 2.6 ? [capsule(j, rj, fet, rj * 0.92), capsule(fet, rj * 1.02, pas, rj * 0.85), hoofD] : [capsule(j, rj, pas, rj * 0.85), hoofD];
      const cleft = sp.foot === "trotter" ? lineOf(`M${fmt([lerp(top[0], top[1], 0.55)[0], g - h * 0.7])} L${fmt([lerp(top[0], top[1], 0.62)[0], g])}`, 0.7) : "";
      return { shapes, over: fillOf(hoofD, hoofFill) + lineOf(`M${fmt(top[0])} L${fmt(top[1])}`, 0.8) + cleft };
    }
    const x0 = j[0] - rj * 1.2;
    const flat = sp.foot === "plantigrade";
    const pawD = `M${fmt([x0 + h * 0.3, g])} L${fmt([x1 - h * 0.3, g])} Q${fmt([x1, g])} ${fmt([x1, g - h * 0.42])} Q${fmt([x1, g - h])} ${fmt([x1 - h * (flat ? 0.9 : 0.72), g - h])} L${fmt([x0 + h * 0.55, g - h])} Q${fmt([x0, g - h])} ${fmt([x0, g - h * 0.45])} Q${fmt([x0, g])} ${fmt([x0 + h * 0.3, g])} Z`;
    const shapes = [capsule(j, rj, [j[0] + fl * 0.1, g - h * 0.55], Math.min(rj, h * 0.5)), pawD];
    const claws = sp.foot === "claw"
      ? [0, 1, 2].map((i) => { const cx = x1 - h * (0.1 + i * 0.42), cy = g - h * 0.34; return pathEl(`M${fmt([cx - h * 0.16, cy - h * 0.1])} Q${fmt([cx + h * 0.2, cy])} ${fmt([cx + h * 0.3, cy + h * 0.3])} Q${fmt([cx, cy + h * 0.22])} ${fmt([cx - h * 0.2, cy + h * 0.16])} Z`, `fill="${hoofFill}" ${ink(W * 0.6)}`); }).join("")
      : [0.46, 0.96].map((f) => lineOf(`M${fmt([x1 - h * f, g - h * 0.5])} q${rr(h * 0.1)} ${rr(h * 0.2)} ${rr(h * 0.04)} ${rr(h * 0.4)}`, 0.6)).join("");
    return { shapes, over: claws };
  };
  /**
   * The hind leg above the hock, in two pieces that meet at the stifle: the thigh (a full round at
   * the hip, the stifle forward, the ham down the back) and the gaskin (lean, down to the hock).
   * Standing they make one drumstick; the stifle opens and closes between them.
   */
  const thighPaths = (J: P, K: P, H: P, rt: number, rg: number) => {
    const back = J[0] - Cp[0] + prx * 0.95; // from the hip joint back to the buttock
    const ub = unit(sub(H, J)), nf0: P = [-ub[1], ub[0]], nf = mul(nf0, nf0[0] < 0 ? -1 : 1);
    const ug = unit(sub(H, K)), ng0: P = [-ug[1], ug[0]], ng = mul(ng0, ng0[0] < 0 ? -1 : 1);
    const at = (t: number, s: number): P => add(lerp(J, H, t), mul(nf, s));
    const ang = (v: P) => (Math.atan2(v[1], v[0]) * 180) / Math.PI;
    const rk = Math.max(rg * 1.2, rt * 0.3); // the stifle's round
    const thigh = bez([
      { p: at(-0.16, rt * 0.7) },
      { p: add(K, mul(nf, rk)), a: ang(lerp(ub, ug, 0.5)), k: 0.4 },
      { p: add(K, mul(ug, rk)), a: ang(nf) + 180, k: 0.4 },
      { p: add(lerp(H, J, 0.5), mul(nf, -rg * 1.25)), a: ang(ub) + 180 },
      { p: at(0.14, -Math.max(rt, back * 0.86)), a: ang(ub) + 180 },
      { p: at(-0.2, -rt * 0.6) },
    ]).d;
    const gaskin = bez([
      { p: add(K, mul(ng, rk)), a: ang(ug), k: 0.4 },
      { p: add(lerp(K, H, 0.62), mul(ng, rg * 1.15)), a: ang(ug) },
      { p: add(H, mul(ng, rg)), a: ang(ug), k: 0.3 },
      { p: add(H, mul(ug, rg)), a: ang(ng) + 180, k: 0.5 },
      { p: add(H, mul(ng, -rg)), a: ang(ug) + 180, k: 0.3 },
      { p: add(lerp(H, K, 0.55), mul(ng, -rg * 1.3)), a: ang(ug) + 180 },
      { p: add(K, mul(ng, -rk)), a: ang(ug) + 180, k: 0.4 },
      { p: add(K, mul(ug, -rk)), a: ang(ng), k: 0.5 },
    ]).d;
    return { thigh, gaskin };
  };
  const legPieces = (side: "F" | "B", jt: typeof nearJ) => {
    const far = side === "B";
    const fill = `palette(coat${far ? "Far" : ""})`, sockFill = `palette(coat3${far ? "Far" : ""})`;
    const { Q, E, Wr, toeF, J, K, H, A, toeH } = jt;
    const re = fwk[0] / 2, rf = fwk[1] / 2, rw = fwk[2] / 2;
    // (A flat sole lies on the ground: its heel and ball are no thicker than they stand high.)
    const rt = hwk[0] / 2, rg = hwk[1] / 2, rc = plantHind ? Math.min(hwk[2] / 2, ankleH * 0.96) : hwk[2] / 2;
    const mid = lerp(E, Wr, 0.5);
    const hindUpper = thighPaths(J, K, H, rt, rg);
    const hand = footArt(Wr, rw, toeF, footLen, far, true), foot = footArt(A, rc, toeH, hindFoot, far, false);
    // Socks: the foot and the lower half of the leg above it (a hoofed leg: the foot's own cannon).
    const sockOn = (shapes: string[]) => (socks ? shapes.map((d) => fillOf(d, sockFill)).join("") : "");
    const pieces: { id: string; bone: string; shapes: string[]; over: string }[] = [
      { id: `thigh${side}`, bone: `leg${side}1`, shapes: [hindUpper.thigh], over: "" },
      { id: `gaskin${side}`, bone: `shin${side}`, shapes: [hindUpper.gaskin], over: "" },
      { id: `cannon${side}`, bone: `leg${side}2`, shapes: [capsule(H, rg, A, rc)], over: hoofed || plantHind ? "" : sockOn([capsule(lerp(H, A, 0.3), lerp([rg, 0], [rc, 0], 0.3)[0], A, rc)]) },
      { id: `paw${side}`, bone: `foot${side}`, shapes: foot.shapes, over: sockOn(hoofed ? foot.shapes.slice(0, -1) : foot.shapes) + foot.over },
      { id: `upperArm${side}`, bone: `arm${side}1`, shapes: [capsule(lerp(Q, E, 0.3), Math.max(re, 0.24 * R), E, re)], over: "" },
      { id: `forearm${side}`, bone: `arm${side}2`, shapes: [capsule(E, re, mid, rf), capsule(mid, rf, Wr, rw)], over: hoofed ? "" : sockOn([capsule(mid, rf, Wr, rw)]) },
      { id: `hand${side}`, bone: `hand${side}`, shapes: hand.shapes, over: sockOn(hoofed ? hand.shapes.slice(hand.shapes.length === 3 ? 1 : 0, -1) : hand.shapes) + hand.over },
    ];
    const inks: Record<string, unknown>[] = [], fills: Record<string, unknown>[] = [];
    for (const p of pieces) {
      const u = uni(p.shapes, fill);
      inks.push(rigid(`${p.id}Ink`, p.bone, u.ink));
      fills.push(rigid(p.id, p.bone, u.fill + p.over));
    }
    return { inks, fills };
  };
  const farLegs = legPieces("B", farJ), nearLegs = legPieces("F", nearJ);
  // Far legs: whole, behind the body, a shade darker.
  parts.push(...farLegs.inks, ...farLegs.fills);

  // The far wing.
  const wingArt = (root: P, fill: string, far: boolean) => {
    const w = 1.7 * R, h = 1.15 * R;
    const tip = add(root, [-w * 0.2, -h]);
    const f1 = add(root, [-w * 0.62, -h * 0.62]), f2 = add(root, [-w * 0.78, -h * 0.12]), f3 = add(root, [-w * 0.42, h * 0.02]);
    const d = `M${fmt(root)} Q${fmt(add(root, [w * 0.1, -h * 0.7]))} ${fmt(tip)} Q${fmt(add(tip, [-w * 0.2, h * 0.34]))} ${fmt(f1)} Q${fmt(add(f1, [w * 0.02, h * 0.3]))} ${fmt(f2)} Q${fmt(add(f2, [w * 0.2, h * 0.02]))} ${fmt(f3)} Q${fmt(add(root, [-w * 0.2, h * 0.08]))} ${fmt(root)} Z`;
    const ribs = [f1, f2].map((q) => lineOf(`M${fmt(root)} Q${fmt(add(lerp(root, q, 0.5), [0, -h * 0.08]))} ${fmt(q)}`, 0.7, "palette(wingBone)")).join("");
    return pathEl(d, `fill="${fill}" ${ink(W)}`) + (far ? "" : ribs);
  };
  if (wingColor) parts.push(rigid("wingB", "wingB", wingArt(off(wingRoot, 0.1 * R), "palette(wingFar)", true)));

  // Tail (behind the body).
  const tailBones = tailPts.slice(0, -1).map((_, i) => `tail${i + 1}`);
  const tw = sp.tailW * R0;
  const hose = (id: string, widths: number[], fill: string, stroke = true, bones = tailBones) => ({ id, type: "hose", bones, width: widths.map((v) => rr(v)), ...(stroke ? st(fill) : { fill }) });
  if (tailKind === "stub" || tailKind === "pompom") {
    const c = lerp(tailPts[0], tailPts[1], 0.4), r0 = tw * (tailKind === "pompom" ? 1 : 0.8);
    parts.push(rigid("tail", "tail1", pathEl(oval(c, r0, r0 * 0.94), `fill="${tailKind === "pompom" ? (marks.has("tailTip") ? "palette(coat2)" : "palette(white)") : sp.wool ? "palette(mane)" : "palette(coat)"}" ${ink(W)}`)));
  } else if (tailKind === "bushy") {
    const prof = [0.3, 0.62, 0.9, 1, 0.96, 0.8, 0.5, 0.1].map((v) => v * tw);
    parts.push(hose("tail", prof, "palette(coat)"));
    if (marks.has("tailTip")) parts.push(hose("tailTip", prof.map((v, i) => (i < 5 ? 0 : Math.max(0, v - W))), "palette(coat2)", false));
  } else if (tailKind === "hair") {
    parts.push(hose("tail", [0.4, 0.75, 0.95, 1, 0.9, 0.6, 0.12].map((v) => v * tw), "palette(mane)"));
  } else {
    const prof = tailKind === "spade" ? [1, 0.8, 0.6, 0.42, 0.3, 0.22] : tailKind === "curl" ? [1, 1, 1, 0.95, 0.8] : tailKind === "long" ? [1, 0.96, 0.9, 0.8, 0.66, 0.5] : [1, 0.9, 0.76, 0.6, 0.42];
    parts.push(hose("tail", prof.map((v) => v * tw), "palette(coat)"));
    if (tailKind === "spade") {
      const tip = tailPts[tailPts.length - 1], prev = tailPts[tailPts.length - 2];
      const u = unit(sub(tip, prev)), nrm: P = [-u[1], u[0]];
      const q = 0.19 * R0;
      const d = `M${fmt(sub(tip, mul(u, q * 0.4)))} Q${fmt(add(tip, mul(nrm, q * 0.5)))} ${fmt(add(sub(tip, mul(u, q * 0.1)), mul(nrm, q)))} Q${fmt(add(add(tip, mul(u, q * 0.7)), mul(nrm, q * 0.5)))} ${fmt(add(tip, mul(u, q * 1.5)))} Q${fmt(add(add(tip, mul(u, q * 0.7)), mul(nrm, -q * 0.5)))} ${fmt(add(sub(tip, mul(u, q * 0.1)), mul(nrm, -q)))} Q${fmt(add(tip, mul(nrm, -q * 0.5)))} ${fmt(sub(tip, mul(u, q * 0.4)))} Z`;
      parts.push(rigid("tailSpade", tailBones[tailBones.length - 1], pathEl(d, `fill="palette(coat2)" ${ink(W)}`)));
    }
    if (marks.has("tailTip") && tailKind !== "spade") parts.push(hose("tailTip", prof.map((v, i) => (i < prof.length - 2 ? 0 : Math.max(0, v * tw - W))), "palette(coat2)", false));
  }

  // Spikes along the back (behind the body: their bases hide under it).
  if (sp.spikes) {
    const spikes = (from: number, to: number, n: number) => {
      let d = "";
      for (let i = 0; i < n; i++) {
        const x = from + ((to - from) * (i + 0.5)) / n;
        const y = backY(x) + 0.06 * R, h = 0.2 * R;
        d += `M${rr(x - 0.11 * R)} ${rr(y)} Q${rr(x - 0.1 * R)} ${rr(y - h * 0.7)} ${rr(x - 0.12 * R)} ${rr(y - h)} Q${rr(x + 0.04 * R)} ${rr(y - h * 0.6)} ${rr(x + 0.1 * R)} ${rr(y)} Z`;
      }
      return pathEl(d, `fill="palette(coat2)" ${ink(W)}`);
    };
    parts.push(rigid("spikesHips", "hips", spikes(xb + prx * 0.5, pivot[0] - 0.1 * R, 3)), rigid("spikesBody", "body", spikes(pivot[0] + 0.1 * R, xf - 0.3 * R, 3)));
  }

  // The neck: a tapered column from the withers and the chest's prow to behind the head.
  const nn: P = [nu[1], -nu[0]]; // the neck's top side (up-back)
  const nnD: P = mul(nn, -1);
  const wNH = W2("neck", "head", 0.4);
  const crest = sp.crest ?? 0.5;
  const nape: Node = { p: add(N1, mul(nn, nwt * 0.5)), a: -na, w: wNH };
  const throat: Node = { p: add(N1, mul(nnD, nwt * 0.5)), a: 180 - na, w: wNH };
  const neckN: Node[] = [
    { p: [withersP[0] - 0.3 * R, yt + 0.32 * R], w: wB },
    { p: [withersP[0] - 0.02 * R, withersP[1] + 0.05 * R], a: -na * crest, w: wB },
    nape,
    { p: add(N1, mul(nu, nwt * 0.4)), a: 90 - na, w: wNH },
    throat, prow,
    { p: [xf - 0.5 * R, yc - 0.35 * R], w: wB },
  ];
  // The body: one silhouette of the torso, the neck and the near legs (ink under the fills).
  parts.push(skinned("neckInk", neckN, inkStyle), skinned("torsoInk", torsoN, inkStyle), ...nearLegs.inks);
  parts.push(skinned("torso", torsoN, { fill: "palette(coat)" }), skinned("neckShape", neckN, { fill: "palette(coat)" }));
  // The underside: a light belly (the `belly` marking), or the one soft shade tone.
  {
    const x0 = chestLow.p[0], x1 = flank.p[0];
    const under = (up: number): Node[] => [
      chestLow, chestBottom, ...bellyMid, { p: flank.p, ai: flank.a, ao: -40, w: wH },
      { p: [lerp([x1, 0], [x0, 0], 0.4)[0], lerp([0, flank.p[1]], [0, chestBottom.p[1]], 0.36)[1] - up * 0.8], a: 5, w: wM },
      { p: [x0 - 0.14 * R, chestLow.p[1] - up * 1.2], a: -24, w: wB },
      { p: [x0 + 0.1 * R, chestLow.p[1] - up * 1.5], a: 70, w: wB },
    ];
    const chestN: Node[] = [
      { p: throat.p, ai: 30 - na, ao: 180 - na, w: wNH }, prow, { p: chestLow.p, ai: chestLow.a, ao: -110, w: wB },
      { p: [xf - 0.3 * R, yc - 0.42 * R], a: -74, w: wB }, { p: add(lerp(N0, N1, 0.74), mul(nnD, nwb * 0.2)), a: -na, w: W1("neck") },
    ];
    if (marks.has("belly")) parts.push(skinned("bellyMark", under(0.24 * R), { fill: "palette(coat2)" }));
    if (marks.has("chest")) parts.push(skinned("chestMark", chestN, { fill: "palette(coat2)" }));
  }
  if (marks.has("spots")) {
    const spots: [string, P, number, number][] = [["hips", [Cp[0] - prx * 0.1, Cp[1] - Pm * 0.14], Pm * 0.3, Pm * 0.22], ["body", [pivot[0] + 0.25 * R, yt + 0.42 * R], 0.22 * R, 0.17 * R], ["body", [Cr[0] + 0.2 * R, yt + 0.3 * R], 0.16 * R, 0.13 * R]];
    spots.forEach(([bone, c, a, b], i) => parts.push(rigid(`spot${i}`, bone, pathEl(oval(c, a, b, -12 + i * 14), `fill="palette(coat3)"`))));
  }
  if (marks.has("stripes")) {
    // Tabby stripes: tapered wedges falling from the back line.
    const stripe = (x: number, h: number) => {
      const top = backY(x) + W * 0.2, w = 0.07 * R;
      return `M${rr(x - w)} ${rr(top)} Q${rr(x + w * 0.2)} ${rr(top + h * 0.5)} ${rr(x - w * 0.6)} ${rr(top + h)} Q${rr(x + w * 1.4)} ${rr(top + h * 0.5)} ${rr(x + w)} ${rr(top)} Z`;
    };
    const xs = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);
    parts.push(rigid("stripesHips", "hips", pathEl(xs(Cp[0] - prx * 0.2, pivot[0] - 0.12 * R, 2).map((x, i) => stripe(x, (0.3 + 0.06 * i) * R)).join(" "), `fill="palette(coat3)"`)));
    parts.push(rigid("stripesBody", "body", pathEl(xs(pivot[0] + 0.14 * R, Cr[0] + 0.2 * R, 3).map((x, i) => stripe(x, (0.36 - 0.05 * i) * R)).join(" "), `fill="palette(coat3)"`)));
  }
  parts.push(...nearLegs.fills);
  if (sp.wool) {
    // Wool: one scalloped cloud over the ribcage and the pelvis (the head and legs stay smooth).
    const base = flatten([
      { p: [xf + 0.04 * R, yc - 0.52 * R], a: 90 }, { p: [Cr[0], yc + 0.1 * R], a: 180 }, { p: [Cp[0], yc + 0.06 * R], a: 180 }, { p: [xb - 0.06 * R, Cp[1]], a: -90 },
      { p: [Cp[0], pelvisTop - 0.1 * R], a: 0 }, { p: [Cr[0], yt - 0.12 * R], a: 0 },
    ], true, 24);
    const total = base.reduce((s, p, i) => s + len(sub(base[(i + 1) % base.length], p)), 0);
    const n = Math.max(8, Math.round(total / (0.36 * R)));
    const at = (dist: number): P => {
      let d = ((dist % total) + total) % total;
      for (let i = 0; i < base.length; i++) {
        const a = base[i], b = base[(i + 1) % base.length], l = len(sub(b, a));
        if (d <= l) return lerp(a, b, d / l);
        d -= l;
      }
      return base[0];
    };
    const cen = lerp(Cp, Cr, 0.5);
    const pts = Array.from({ length: n }, (_, i) => at((total * i) / n));
    const wOf = (p: P) => { const t = Math.max(0, Math.min(1, (p[0] - (pivot[0] - 0.3 * R)) / (0.6 * R))); return [rr(1 - t), rr(t)]; };
    let d = `M${fmt(pts[0])}`;
    const weights: number[][] = [wOf(pts[0])];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], h = len(sub(b, a)) * 0.62;
      const c1 = add(a, mul(unit(sub(a, cen)), h)), c2 = add(b, mul(unit(sub(b, cen)), h));
      d += ` C${fmt(c1)} ${fmt(c2)} ${fmt(b)}`;
      weights.push(wOf(a), wOf(b), wOf(b));
    }
    parts.push({ id: "wool", type: "skinned", path: d + " Z", bones: ["hips", "body"], weights, ...st("palette(mane)") });
  }
  if (look.collar) {
    const c = lerp(N0, N1, 0.72), half = lerp([nwb, 0], [nwt, 0], 0.6)[0] * 0.56, bw = 0.1 * R0;
    const a = add(c, mul(nnD, half)), b = add(c, mul(nn, half));
    const band = `M${fmt(add(a, mul(nu, -bw / 2)))} L${fmt(add(b, mul(nu, -bw / 2)))} L${fmt(add(b, mul(nu, bw / 2)))} L${fmt(add(a, mul(nu, bw / 2)))} Z`;
    parts.push(rigid("collar", "neck", pathEl(band, `fill="palette(collar)" ${ink(W)}`) + pathEl(oval(add(a, mul(nnD, 0.07 * R0)), 0.07 * R0, 0.07 * R0), `fill="palette(tag)" ${ink(W * 0.8)}`)));
  }
  if (look.species === "horse" || look.mane) {
    // A mane along the crest of the neck: one clean band lying over the near side, pointed at the withers.
    const along = (t: number, sd: number): P => add(lerp(add(N0, mul(nu, 0.1 * R)), add(N1, mul(nu, nwt * 0.2)), t), mul(nn, lerp([nwb, 0], [nwt, 0], t)[0] * sd));
    const q = (c: P, p: P) => ` Q${fmt(c)} ${fmt(p)}`;
    const d = `M${fmt(along(-0.02, 0.4))} C${fmt(along(0.3, 0.68))} ${fmt(along(0.75, 0.68))} ${fmt(along(1.05, 0.56))}` +
      q(along(1.03, 0.1), along(0.86, -0.1)) + q(along(0.75, -0.02), along(0.7, 0.18)) + q(along(0.63, -0.02), along(0.5, -0.12)) +
      q(along(0.39, -0.03), along(0.34, 0.16)) + q(along(0.3, -0.02), along(0.15, -0.06)) + q(along(0.03, 0.08), along(-0.02, 0.4)) + " Z";
    parts.push(rigid("mane", "neck", pathEl(d, `fill="palette(mane)" ${ink(W)}`)));
  }

  // Head ---------------------------------------------------------------------------------------
  const earArt = (b: P, tip: P, near: boolean, side: 1 | -1 = 1, fromBehind = false) => {
    const dark = earKind === "floppy";
    const fill = dark ? (near ? "palette(ear)" : "palette(earFar)") : near ? "palette(coat)" : "palette(coatFar)";
    const s = earShape(earKind, b, tip, side);
    return pathEl(s.outer, `fill="${earKind === "fin" ? (near ? "palette(coat2)" : "palette(coat2Far)") : fill}" ${ink(W)}`) +
      (s.inner && !fromBehind ? pathEl(s.inner, `fill="palette(earInner)"`) : "") +
      (s.ribs ? lineOf(s.ribs, 0.7) : "") +
      (s.tipMark && marks.has("earTips") ? pathEl(s.tipMark, `fill="${near ? "palette(coat3)" : "palette(coat3Far)"}" ${ink(W)}`) : "");
  };
  art.earFar = earArt(earFarBase, earFarTip, false);
  art.earNear = earArt(earNearBase, earNearTip, true);
  const hornPath = (b: P, tip: P, w: number) => {
    const u = unit(sub(tip, b)), n: P = [-u[1], u[0]], m = add(lerp(b, tip, 0.55), mul(n, -len(sub(tip, b)) * 0.16));
    return `M${fmt(add(b, mul(n, w)))} Q${fmt(add(m, mul(n, w * 0.8)))} ${fmt(tip)} Q${fmt(add(m, mul(n, -w * 0.7)))} ${fmt(add(b, mul(n, -w)))} Z`;
  };
  if (hornColor) {
    art.hornFar = pathEl(hornPath(T(0.05, -0.7), T(-0.5, -1.62), hr * 0.17), `fill="palette(hornFar)" ${ink(W)}`);
    art.hornNear = pathEl(hornPath(T(-0.4, -0.62), T(-1.12, -1.42), hr * 0.19), `fill="palette(horn)" ${ink(W)}`);
  }
  const headU = uni([bez(hs.N(hd.outline)).d], "palette(coat)");
  art.head = headU.ink + headU.fill +
    (marks.has("muzzle") && hd.muzzle ? fillOf(bez(hs.N(hd.muzzle)).d, "palette(coat2)") : "") +
    (marks.has("blaze") && hd.blaze ? fillOf(bez(hs.N(hd.blaze)).d, "palette(coat2)") : "") +
    (marks.has("patch") ? fillOf(oval(eyeC, hr * 0.44, hr * 0.5, hd.tilt - 10), "palette(coat3)") : "");
  art.nose = hd.nose(hs);
  const whiskers = look.whiskers ?? sp.whiskers ?? false;
  const faceExtra = hd.extra?.(hs, { whiskers }) ?? "";
  if (faceExtra) art.faceExtra = faceExtra;
  const eyeK = look.eyes ?? 1;
  const eyeD = { ...hd.eyeDesign, rx: hd.eyeDesign.rx * hr * eyeK, ry: hd.eyeDesign.ry * hr * eyeK };
  const erx = eyeD.rx, ery = eyeD.ry;
  // (A bead eye's brow is a short stroke floating well above it.)
  const bead = eyeD.style === "bead";
  const browOf = (c: P, inner: 1 | -1) => (bead ? { c: [c[0], c[1] - hr * 0.1] as P, rx: hr * 0.13, ry: hr * 0.15, inner } : { c, rx: Math.max(erx, hr * 0.17), ry: Math.max(ery, hr * 0.17), inner });
  const ep1 = eyeSet([{ c: eyeC }], eyeD, "palette(coat)", [0.24, 0.04], W);
  Object.assign(art, Object.fromEntries(Object.entries(ep1.variants).map(([v, a]) => [`eye_${v}`, a])));
  art.pupils = ep1.pupils;
  art.lids = ep1.lids;
  const brows = browSet([browOf(eyeC, 1)]);
  const corner = T(hd.C[0], hd.C[1]), frontLip = T(hd.U[0], hd.U[1]);
  const jm = sideMouth({ corner, front: frontLip, depth: hd.depth * hr, drop: hd.drop * hr, w: W, teeth: sp.teeth ?? true });
  const morph = (id: string, m: { base: string; shapes: Record<string, string> }, style: Record<string, unknown>) => ({ id, type: "morph", bone: "head", base: m.base, shapes: m.shapes, ...style });
  if (art.hornFar) parts.push({ id: "hornFar", type: "rigid", bone: "head", art: "hornFar" });
  parts.push({ id: "earFar", type: "rigid", bone: "earB", art: "earFar" });
  if (art.hornNear) parts.push({ id: "hornNear", type: "rigid", bone: "head", art: "hornNear" });
  parts.push(
    // The mouth: the dark inside, the teeth and the tongue, then the lower jaw, all under the upper head.
    morph("mouth", jm.mouth, { fill: "palette(mouth)" }),
    morph("teeth", jm.teeth, { fill: "palette(teeth)" }),
    morph("tongue", jm.tongue, { fill: "palette(tongue)" }),
    morph("jawInk", jm.jaw, inkStyle),
    morph("jaw", jm.jaw, { fill: muzzleFill }),
    { id: "head", type: "rigid", bone: "head", art: "head" },
    { id: "nose", type: "rigid", bone: "head", art: "nose" },
    morph("smile", jm.smile, { fill: "none", stroke: "palette(ink)", strokeWidth: rr(W), attrs: { "stroke-linecap": "round" } }),
    ...(faceExtra ? [{ id: "faceExtra", type: "rigid", bone: "head", art: "faceExtra" }] : []),
    { id: "eyes", type: "switch", bone: "head", variants: { open: "eye_open", wide: "eye_wide", closed: "eye_closed", happy: "eye_happy", half: "eye_half" }, default: "open" },
    { id: "pupils", type: "rigid", bone: "pupils", art: "pupils", visibleWhen: { part: "eyes", variant: ["open", "wide", "half"] } },
    { id: "lids", type: "rigid", bone: "head", art: "lids", visibleWhen: { part: "eyes", variant: "half" } },
    morph("brows", brows, { fill: "none", stroke: "palette(ink)", strokeWidth: rr(W * 1.4), attrs: { "stroke-linecap": "round" } }),
    { id: "earNear", type: "rigid", bone: "earF", art: "earNear" },
  );
  if (wingColor) parts.push(rigid("wingF", "wingF", wingArt(wingRoot, "palette(wing)", false)));
  // The profile's face parts (replaced by each view's own face); everything else is the body.
  const faceIds = new Set(["hornFar", "earFar", "head", "hornNear", "mouth", "teeth", "tongue", "jawInk", "jaw", "nose", "smile", "faceExtra", "eyes", "pupils", "lids", "brows", "earNear"]);

  // ---------------------------------------------------------------- front, half and back views
  const fe = FRONT_EARS[earKind];
  const fEars: [number, number, number] = ownEars ? fd.ears : fe;
  // A face seen from the front or turned three quarters (`turnK`: 0 front, 1 three quarters to the right).
  const faceArt = (c: P, turnK: number, prefix: string) => {
    const sx = 1 - turnK * 0.1; // the skull narrows as it turns
    const sh = turnK * 0.24; // the features move toward the nose side
    const F = (x: number, y: number): P => [c[0] + x * hr * sx, c[1] + y * hr];
    const G = (x: number, y: number, far = 1): P => [c[0] + (x * (x > 0 ? 1 - turnK * 0.24 : 1) + sh * far) * hr, c[1] + y * hr];
    const skull = bez(mapNodes(mirrored(fd.half), (p) => F(p[0], p[1]))).d;
    const pad = fd.pad ? oval(G(0, fd.pad[0], 1.5), fd.pad[1] * hr * (1 + turnK * 0.06) * (0.8 + 0.2 * mz), fd.pad[2] * hr) : "";
    const hu = uni([skull, ...(pad ? [pad] : [])], "palette(coat)");
    let head = hu.ink + hu.fill;
    if (marks.has("muzzle")) head += (pad ? fillOf(pad, "palette(coat2)") : "") + (fd.cheeks ? fillOf(bez(mapNodes(mirrored(fd.cheeks), (p) => F(p[0], p[1]))).d, "palette(coat2)") : "");
    if (marks.has("blaze")) head += fillOf(`M${fmt(G(-0.13, -0.86))} L${fmt(G(0.13, -0.86))} Q${fmt(G(0.2, 0.3))} ${fmt(G(0.3, 1.1, 1.5))} L${fmt(G(-0.3, 1.1, 1.5))} Q${fmt(G(-0.2, 0.3))} ${fmt(G(-0.13, -0.86))} Z`, "palette(coat2)");
    if (marks.has("patch")) head += fillOf(oval(G(-fd.eyes[0], fd.eyes[1]), hr * 0.42, hr * 0.46), "palette(coat3)");
    const ny = fd.nose[0], nw = fd.nose[1] * hr, nc = G(0, ny, 1.5);
    const nostril = (sg: number, w: number, h: number) => fillOf(oval([nc[0] + sg * nw, nc[1]], w * hr, h * hr, sg * 20), "palette(ink)");
    const noseF = kind === "snout" ? pathEl(oval(nc, nw * 1.5, nw * 1.05), `fill="palette(nose)" ${ink(W)}`) + nostril(-0.6, 0.06, 0.1) + nostril(0.6, 0.06, 0.1)
      : kind === "horse" ? nostril(-1, 0.07, 0.1) + nostril(1, 0.07, 0.1)
      : kind === "dragon" ? nostril(-1, 0.05, 0.04) + nostril(1, 0.05, 0.04)
      : kind === "sheep" ? lineOf(`M${fmt([nc[0] - nw, nc[1] - nw * 0.6])} L${fmt([nc[0], nc[1] + nw * 0.3])} L${fmt([nc[0] + nw, nc[1] - nw * 0.6])} M${fmt([nc[0], nc[1] + nw * 0.3])} L${fmt([nc[0], nc[1] + nw * 1.1])}`, 0.9, "palette(coatFar)")
      : pathEl(`M${fmt([nc[0] - nw, nc[1] - nw * 0.5])} Q${fmt([nc[0], nc[1] - nw * 0.95])} ${fmt([nc[0] + nw, nc[1] - nw * 0.5])} Q${fmt([nc[0] + nw * 0.9, nc[1] + nw * 0.3])} ${fmt([nc[0], nc[1] + nw * 0.72])} Q${fmt([nc[0] - nw * 0.9, nc[1] + nw * 0.3])} ${fmt([nc[0] - nw, nc[1] - nw * 0.5])} Z`, `fill="palette(nose)" ${ink(W * 0.8)}`) +
        lineOf(`M${fmt([nc[0], nc[1] + nw * 0.72])} L${fmt(G(0, fd.mouth[0], 1.5))}`, 0.8);
    const whisk = whiskers ? [-1, 1].map((sg) => [-0.14, 0.02, 0.18].map((dy) => lineOf(`M${fmt([nc[0] + sg * hr * 0.3, nc[1] + hr * 0.14])} q${rr(sg * hr * 0.3)} ${rr(dy * hr * 0.4)} ${rr(sg * hr * 0.66)} ${rr(dy * hr)}`, 0.5)).join("")).join("") : "";
    const capF = kind === "sheep" ? pathEl(bez(mapNodes(mirrored([nd(0, -1.14, 0), nd(0.5, -1.04, undefined, { ai: 30, ao: -20, k: 0.5 }), nd(0.9, -0.6, undefined, { ai: 70, ao: 100, k: 0.5 }), nd(0.6, -0.36, undefined, { ai: 170, ao: 200, k: 0.5 }), nd(0, -0.44, 180)]), (p) => F(p[0], p[1]))).d, `fill="palette(mane)" ${ink(W)}`) : "";
    const forelock = kind === "horse" || (look.mane && kind !== "sheep") ? pathEl(bez([{ p: F(-0.3, -0.98) }, { p: F(0.1, -1.08), a: 10 }, { p: F(0.42, -0.9), a: 70 }, { p: F(0.3, -0.36), ai: 120, ao: -110, k: 0.3 }, { p: F(0.0, -0.6), ai: -130, ao: 110, k: 0.3 }, { p: F(-0.16, -0.3), ai: 100, ao: -100, k: 0.3 }]).d, `fill="palette(mane)" ${ink(W)}`) : "";
    art[`head${prefix}`] = head;
    art[`nose${prefix}`] = noseF + whisk + capF + forelock;
    const ex = fd.eyes[0], ey = fd.eyes[1];
    const nE = G(-ex, ey), fE = G(ex, ey);
    const eyes = eyeSet([{ c: nE }, { c: fE, flip: true, k: 1 - turnK * 0.08 }], eyeD, "palette(coat)", [turnK * 0.22, 0.04], W);
    Object.assign(art, Object.fromEntries(Object.entries(eyes.variants).map(([v, a]) => [`eye${prefix}_${v}`, a])));
    art[`pupils${prefix}`] = eyes.pupils;
    art[`lids${prefix}`] = eyes.lids;
    const browsF = browSet([browOf(nE, 1), browOf(fE, -1)]);
    const mw = fd.mouth[1] * hr, mc = G(0, fd.mouth[0], 1.5);
    const fm = frontMouth([mc[0] - mw, mc[1]], [mc[0] + mw, mc[1]], Math.max(0.4, hr / 60));
    const earAtF = (sg: 1 | -1) => {
      const b = F(sg * fEars[0], fEars[1]);
      const hang = earKind === "floppy";
      const ang = hang ? 90 - sg * 10 : -90 + sg * fEars[2];
      return earArt(b, add(b, mul(dirOf(ang), earLen)), sg < 0 || turnK === 0, hang ? (sg < 0 ? 1 : -1) : sg < 0 ? -1 : 1);
    };
    const hornsF = hornColor ? [-1, 1].map((sg) => pathEl(hornPath(F(sg * 0.42, -0.74), F(sg * 0.86, -1.6), hr * 0.17), `fill="palette(horn)" ${ink(W)}`)).join("") : "";
    art[`ears${prefix}`] = hornsF + earAtF(1) + earAtF(-1);
    return [
      { part: { id: `ears${prefix}`, type: "rigid", bone: "head", art: `ears${prefix}` } },
      { part: { id: `head${prefix}`, type: "rigid", bone: "head", art: `head${prefix}` } },
      { part: { id: `nose${prefix}`, type: "rigid", bone: "head", art: `nose${prefix}` } },
      { part: { id: `mouth${prefix}`, type: "morph", bone: "head", base: fm.mouth.base, shapes: fm.mouth.shapes, fill: "palette(mouth)", stroke: "palette(ink)", strokeWidth: rr(W * 0.9), attrs: { "stroke-linejoin": "round", "stroke-linecap": "round" } } },
      { part: { id: `tongue${prefix}`, type: "morph", bone: "head", base: fm.tongue.base, shapes: fm.tongue.shapes, fill: "palette(tongue)", clip: `mouth${prefix}` } },
      { part: { id: `eyes${prefix}`, type: "switch", bone: "head", variants: Object.fromEntries(["open", "wide", "closed", "happy", "half"].map((v) => [v, `eye${prefix}_${v}`])), default: "open" } },
      { part: { id: `pupils${prefix}`, type: "rigid", bone: "pupils", art: `pupils${prefix}`, visibleWhen: { part: `eyes${prefix}`, variant: ["open", "wide", "half"] } } },
      { part: { id: `lids${prefix}`, type: "rigid", bone: "head", art: `lids${prefix}`, visibleWhen: { part: `eyes${prefix}`, variant: "half" } } },
      { part: { id: `brows${prefix}`, type: "morph", bone: "head", base: browsF.base, shapes: browsF.shapes, fill: "none", stroke: "palette(ink)", strokeWidth: rr(W * 1.4), attrs: { "stroke-linecap": "round" } } },
    ];
  };
  // A leg seen from the front or the back: a tapered column from under the body ending in a paw, a
  // hoof or a flat sole.
  const column = (x: number, top: number, rTop: number, rLow: number, hoofFill: string, sockFill?: string): { shapes: string[]; over: string } => {
    const h = footH, low: P = [x, -h * (hoofed ? 1.0 : 0.6)];
    const leg = capsule([x, top], rTop, low, rLow);
    const fw = hoofed ? rLow * 1.25 : Math.max(rLow * 1.5, h * 0.9);
    const foot = hoofed
      ? `M${rr(x - rLow * 1.05)} ${rr(-h)} L${rr(x + rLow * 1.05)} ${rr(-h)} L${rr(x + fw)} ${rr(-h * 0.1)} Q${rr(x + fw)} 0 ${rr(x + fw - h * 0.1)} 0 L${rr(x - fw + h * 0.1)} 0 Q${rr(x - fw)} 0 ${rr(x - fw)} ${rr(-h * 0.1)} Z`
      : `M${rr(x - fw + h * 0.3)} 0 L${rr(x + fw - h * 0.3)} 0 Q${rr(x + fw)} 0 ${rr(x + fw)} ${rr(-h * 0.45)} Q${rr(x + fw)} ${rr(-h)} ${rr(x + fw * 0.4)} ${rr(-h)} L${rr(x - fw * 0.4)} ${rr(-h)} Q${rr(x - fw)} ${rr(-h)} ${rr(x - fw)} ${rr(-h * 0.45)} Q${rr(x - fw)} 0 ${rr(x - fw + h * 0.3)} 0 Z`;
    const sk = hoofed ? 0.78 : 0.55;
    const mid: P = [x, lerp([0, top], [0, low[1]], sk)[1]];
    const sock = sockFill ? fillOf(capsule(mid, lerp([rTop, 0], [rLow, 0], sk)[0], low, rLow), sockFill) + (hoofed ? "" : fillOf(foot, sockFill)) : "";
    const over = hoofed
      ? fillOf(foot, hoofFill) + lineOf(`M${rr(x - rLow * 1.05)} ${rr(-h)} L${rr(x + rLow * 1.05)} ${rr(-h)}`, 0.8) + (sp.foot === "trotter" ? lineOf(`M${rr(x)} ${rr(-h * 0.7)} L${rr(x)} 0`, 0.7) : "")
      : [-1, 1].map((sg) => lineOf(`M${rr(x + sg * fw * 0.3)} ${rr(-h * 0.5)} l0 ${rr(h * 0.4)}`, 0.6)).join("");
    return { shapes: [leg, foot], over: sock + over };
  };
  const draw = (cols: { shapes: string[]; over: string }[], extra: string[], fill: string) => {
    const u = uni([...extra, ...cols.flatMap((c) => c.shapes)], fill);
    return u.ink + u.fill + cols.map((c) => c.over).join("");
  };
  const fcx = Wr[0] - 0.1 * R; // the front view's centre line (at the front legs)
  const chestW = R * (look.species === "horse" ? 0.46 : look.species === "hog" || look.species === "bear" ? 0.62 : look.species === "sheep" ? 0.56 : 0.52) * (0.6 + 0.4 * bk);
  const rumpW = Math.max(chestW * 0.94, Pm * 0.62);
  const frontHeadAt: P = [fcx, hc[1] + hr * 0.1];
  const sockC = socks ? "palette(coat3)" : undefined, sockCFar = socks ? "palette(coat3Far)" : undefined;
  const shield = (cx: number, top: number, w: number, bottom: number) => bez(mapNodes(mirrored([nd(0, top, 0), nd(w, lerp([0, top], [0, bottom], 0.42)[1], 88), nd(w * 0.66, bottom - 0.04 * R, 150), nd(0, bottom, 180)]), (p) => [cx + p[0], p[1]])).d;
  const woolFront = (cx: number, cy: number, w: number, h: number) => {
    const n = 11;
    const pts = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2; return [cx + Math.cos(a) * w, cy + Math.sin(a) * h] as P; });
    let d = `M${fmt(pts[0])}`;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], hh = len(sub(b, a)) * 0.6;
      d += ` C${fmt(add(a, mul(unit(sub(a, [cx, cy])), hh)))} ${fmt(add(b, mul(unit(sub(b, [cx, cy])), hh)))} ${fmt(b)}`;
    }
    return pathEl(d + " Z", `fill="palette(mane)" ${ink(W)}`);
  };
  const reF = fwk[0] * 0.55, rwF = fwk[2] * 0.58, rtH = hwk[0] * 0.3, rcH = hwk[2] * 0.6;
  // Front: the hind legs peeking out behind, the chest with the front legs as columns, the neck.
  {
    const hind = [-1, 1].map((sg) => column(fcx + sg * rumpW * 0.8, Cp[1], rtH, rcH, "palette(hoofFar)", sockCFar));
    art.bodyFrontBack = draw(hind, [oval([fcx, Cp[1] - Pm * 0.02], rumpW * 1.02, Pm * 0.5)], "palette(coatFar)");
    const fore = [-1, 1].map((sg) => column(fcx + sg * chestW * 0.56, yc - 0.3 * R, reF, rwF, "palette(hoof)", sockC));
    const neckF = nl > hr * 0.5 ? [capsule([fcx, Cr[1] - 0.25 * R], nwb * 0.42, [fcx, frontHeadAt[1] + hr * 0.3], nwt * 0.42)] : [];
    const chestD = shield(fcx, yt + 0.06 * R, chestW, yc + 0.06 * R + hang);
    const bibD = shield(fcx, yt + 0.4 * R, chestW * 0.55, yc - 0.04 * R + hang);
    art.bodyFront = draw(fore, [chestD, ...neckF], "palette(coat)") +
      (marks.has("chest") || marks.has("belly") ? fillOf(bibD, "palette(coat2)") : "") +
      (sp.wool ? woolFront(fcx, Cr[1] - 0.02 * R, chestW * 1.02, R * 0.5) : "");
  }
  // Back: the body and the front legs behind (darker), the rump with the tail on top, the hind legs, the head above.
  const bcx = Cp[0] + prx * 0.2;
  {
    const fore = [-1, 1].map((sg) => column(bcx + sg * chestW * 0.62, yc - 0.2 * R, reF * 0.9, rwF, "palette(hoofFar)", sockCFar));
    const neckB = nl > hr * 0.5 ? [capsule([bcx, Cr[1] - 0.3 * R], nwb * 0.42, [bcx, hc[1] + hr * 0.3], nwt * 0.42)] : [];
    art.backFar = draw(fore, [oval([bcx, Cr[1] - 0.05 * R], chestW * 1.04, R * 0.5), ...neckB], "palette(coatFar)") +
      (look.species === "horse" || look.mane ? pathEl(capsule([bcx, Cr[1] - 0.45 * R], nwt * 0.2, [bcx, hc[1] + hr * 0.2], nwt * 0.16), `fill="palette(mane)" ${ink(W)}`) : "");
    const skullB = bez(mapNodes(mirrored(fd.half), (p) => [bcx + p[0] * hr, hc[1] + hr * 0.1 + p[1] * hr])).d;
    const earB = (sg: 1 | -1) => {
      const b: P = [bcx + sg * fEars[0] * hr, hc[1] + hr * 0.1 + fEars[1] * hr];
      const hang = earKind === "floppy";
      const ang = hang ? 90 - sg * 10 : -90 + sg * fEars[2];
      return earArt(b, add(b, mul(dirOf(ang), earLen)), false, hang ? (sg < 0 ? 1 : -1) : sg < 0 ? -1 : 1, true);
    };
    const hu = uni([skullB], "palette(coatFar)");
    art.backHead = earB(1) + earB(-1) + hu.ink + hu.fill + (kind === "sheep" ? woolFront(bcx, hc[1] - hr * 0.5, hr * 0.74, hr * 0.5) : "");
    const rumpY = Cp[1] + Pm * 0.02;
    const hind = [-1, 1].map((sg) => column(bcx + sg * rumpW * 0.62, rumpY + Pm * 0.1, rtH * 1.15, rcH, "palette(hoof)", sockC));
    art.backRump = sp.wool
      ? draw(hind, [], "palette(coat)") + woolFront(bcx, rumpY - Pm * 0.04, rumpW * 1.12, Pm * 0.58)
      : draw(hind, [shield(bcx, rumpY - Pm * 0.56, rumpW * 1.04, rumpY + Pm * 0.5)], "palette(coat)");
    const c: P = [bcx, pelvisTop + Pm * 0.16];
    if (tailKind === "stub" || tailKind === "pompom") art.tailBack = pathEl(oval(c, tw * 0.9, tw * 0.86), `fill="${tailKind === "pompom" ? "palette(white)" : sp.wool ? "palette(mane)" : "palette(coat)"}" ${ink(W)}`);
    else {
      const up = tailKind === "hair" || tailKind === "bushy" ? 1 : tailKind === "spade" ? 0.7 : -1;
      const Lt = sp.tailLen * R0 * (tailKind === "long" || tailKind === "spade" ? 0.5 : 0.62);
      const end: P = add(c, [0.06 * R, up * Lt]);
      const w0 = (tailKind === "bushy" || tailKind === "hair" ? tw * 0.3 : tw * 0.5), w1 = tailKind === "bushy" || tailKind === "hair" ? tw * 0.5 : tw * 0.3;
      const mid = add(lerp(c, end, 0.6), [0.05 * R, 0]);
      art.tailBack = pathEl(capsule(c, w0, mid, w1) , `fill="${tailKind === "hair" ? "palette(mane)" : "palette(coat)"}" ${ink(W)}`) +
        pathEl(capsule(mid, w1, end, tailKind === "bushy" ? tw * 0.16 : w1 * 0.5), `fill="${tailKind === "hair" ? "palette(mane)" : marks.has("tailTip") ? "palette(coat2)" : "palette(coat)"}" ${ink(W)}`);
    }
  }
  const frontFace = faceArt(frontHeadAt, 0, "Front");
  const halfFace = faceArt(add(hc, [hr * 0.1, hr * 0.05]), 1, "Half");
  const frontParts = [
    { before: "neckInk", part: { id: "bodyFrontBack", type: "rigid", bone: "hips", art: "bodyFrontBack" } },
    { part: { id: "bodyFront", type: "rigid", bone: "body", art: "bodyFront" } },
    ...frontFace,
  ];
  const halfParts = halfFace;
  const backParts = [
    { part: { id: "backFar", type: "rigid", bone: "body", art: "backFar" } },
    { part: { id: "backHead", type: "rigid", bone: "head", art: "backHead" } },
    { part: { id: "backRump", type: "rigid", bone: "hips", art: "backRump" } },
    { part: { id: "tailBack", type: "rigid", bone: "tail1", art: "tailBack" } },
  ];
  const gated = new Set(["pupils", "lids"]);
  const profileParts = parts.filter((p) => p.id !== "shadow" && !gated.has(p.id as string)).map((p) => p.id as string);
  const bodyParts = profileParts.filter((id) => !faceIds.has(id));

  // ---------------------------------------------------------------- gaits
  const Lh = Lh1 + Lh2, Lf = Lf1 + Lf2; // the hind leg's length sets the strides
  const g = sp.gaits;
  const toe = { fore: sub(toeF, Wr), hind: sub(toeH, A) };
  // The feet stride on both sides of the point under their root (the hind a little behind the hip).
  const center = { fore: rr((Q[0] - Wr[0]) * 0.8), hind: rr((J[0] - A[0]) * 0.55) };
  // How far a gait lowers the body so the legs reach their extreme stance positions (96% straight).
  const crouchFor = (a: number, bob = 0) => {
    const need = (root: P, ankle: P, l: number) => {
      const h = ankle[1] - root[1], dx = Math.abs(ankle[0] - root[0]) + a;
      return Math.max(0, h + bob - Math.sqrt(Math.max(0, (l * 0.975) ** 2 - dx * dx)));
    };
    return rr(Math.max(need(Q, off(Wr, center.fore), Lf), need(J, off(A, center.hind), Lh)));
  };
  // The same from a gait's own stance and body motion (a run's feet land tilted and its body hops).
  const gaitLegs = { fore: { root: Q, end: Wr, length: Lf }, hind: { root: J, end: A, length: Lh }, pivot };
  const spine = { rump: rr(Math.abs(pivot[0] - J[0])), chest: rr(Math.abs(Q[0] - pivot[0])) };
  const bound = sp.run === "bound";
  const smallHopper = bound && Lh < 90 * k;
  const legH = -yc;
  const walkGait: QuadrupedGait = {
    dur: g.walk.dur, a: rr(g.walk.a * Lh), duty: g.walk.duty,
    phases: smallHopper ? { hindF: 0, hindB: 0.04, foreF: 0.5, foreB: 0.6 } : { hindF: 0, foreF: 0.25, hindB: 0.5, foreB: 0.75 },
    lift: { hind: rr(Lh * 0.15), fore: rr(Lf * 0.16) }, bob: rr(legH * 0.022), bobs: 2, bobPhase: 0.06, shoulderPhase: 0.31, spine,
    nod: look.species === "horse" ? 4 : 2.5, nods: 2, nodPhase: 0.36, tail: 5, fold: 60, reach: 0.06, toe, center, crouch: crouchFor(g.walk.a * Lh, legH * 0.022),
  };
  // A hop's seesaw: the two ends a few px apart at most on a short body, so it rocks and never rears.
  const hopBob = rr(Math.min(legH * 0.12, (spine.rump + spine.chest) * 0.05));
  // A hopper's heel lands behind its hip joint: under it the thigh would stand on end and its hock sink into the ground.
  const hopCenter = (a: number) => ({ fore: center.fore, hind: rr(Math.min(center.hind, J[0] - A[0] - a)) });
  if (smallHopper) Object.assign(walkGait, { center: hopCenter(g.walk.a * Lh), bobs: 1, bob: hopBob, bobPhase: 0.1, shoulderPhase: 0.6, pitch: 3, pitchPhase: 0.6, nods: 1, nodPhase: 0.66, lift: { hind: rr(Lh * 0.3), fore: rr(Lf * 0.3) }, crouch: crouchFor(g.walk.a * Lh, hopBob) });
  const trotGait: QuadrupedGait = {
    dur: g.trot.dur, a: rr(g.trot.a * Lh), duty: g.trot.duty,
    phases: bound ? { hindF: 0, hindB: 0.03, foreF: 0.5, foreB: 0.56 } : { hindF: 0, foreB: 0, hindB: 0.5, foreF: 0.5 },
    lift: { hind: rr(Lh * 0.2), fore: rr(Lf * 0.24) }, bob: rr(legH * 0.04), bobs: 2, bobPhase: 0.12, shoulderPhase: 0.12, spine,
    nod: 1.5, nods: 2, nodPhase: 0.2, tail: 7, fold: 80, reach: 0.12, toe, center, crouch: crouchFor(g.trot.a * Lh, legH * 0.04),
  };
  if (bound) Object.assign(trotGait, { center: hopCenter(g.trot.a * Lh), bobs: 1, bob: hopBob, bobPhase: 0.15, shoulderPhase: 0.62, pitch: 3, pitchPhase: 0.6, flex: 6, flexPhase: 0.95, nods: 1, nodPhase: 0.7, crouch: crouchFor(g.trot.a * Lh, hopBob) });
  // The run: a gallop (transverse for a horse, a hog and a sheep: one gathered suspension; rotary for
  // the flexible runners: an extended and a gathered one) or a bound. The feet are on the ground a
  // short time and fly the rest: stretched out behind and ahead, gathered under the body between.
  const transverse = sp.run === "transverse";
  //
  // The transverse gallop follows Muybridge's "The Horse in Motion" (Sallie Gardner, 1878; frames
  // numbered as on the plate), the cycle starting as the first hind foot lands:
  //   0.00 frame 4   the trailing hind lands under the belly, the leading hind beside it; front legs folded
  //   0.09 frame 5   both hind feet on the ground, the body over them; a front leg starts to unfold
  //   0.18 frame 6   the hind legs push off behind; the trailing front leg straight ahead, about to land
  //   0.27 frame 7   the stretch: the leading hind leaving the ground behind, the trailing fore landing ahead
  //   0.36 frame 8   on the trailing fore; the hind legs trail in the air, hooves flicking up
  //   0.45 frame 9   the leading fore reaches the ground ahead as the trailing one passes the vertical
  //   0.55 frame 10  on the leading fore; the trailing fore lifts and folds; the hind legs start forward
  //   0.64 frame 11  the leading fore vertical, the hind legs gathering under the belly
  //   0.73 frame 1   the leading fore pushes off, the last foot on the ground
  //   0.82 frame 2   the gathered suspension: all four feet under the body, front legs folded
  //   0.91 frame 3   still in the air, the hind legs reaching forward for the ground
  // The neck is stretched forward and the head pumps (down as the front legs take the weight, up in
  // the suspension); the back stays level; the tail streams behind.
  const runPhases = bound ? { hindF: 0, hindB: 0.04, foreF: 0.5, foreB: 0.58 } : transverse ? { hindB: 0, hindF: 0.13, foreB: 0.34, foreF: 0.53 } : { hindB: 0, hindF: 0.1, foreF: 0.47, foreB: 0.57 };
  // Each end of the body is lowest as its pair of legs carries the weight (the middle of their stance).
  const midStance = (p: number, q: number) => rr(((p + q) / 2 + g.run.duty / 2 + 0.02) * 1e3) / 1e3;
  const runA = rr(g.run.a * Lh);
  const runFlex = sp.flex ?? (transverse ? 4 : bound ? 10 : 13);
  // A long tail streams out behind a runner: carried toward the horizontal, a little above it.
  const streamTail = nTail > 1 && tailKind !== "curl" ? rr((((((tailKind === "hair" ? 178 : -172) - tailDir) % 360) + 540) % 360 - 180) * (tailKind === "hair" ? 0.85 : 0.7)) : 0;
  // A foot on a steep pastern (a hoof) lands tilted, in line with the straight leg that reaches for the ground.
  const leanOf = (v: P, root: P, end: P, c: number) => {
    const cap = Math.max(0, Math.min(1, ((Math.atan2(v[1], v[0]) * 180) / Math.PI - 35) / 20));
    return rr(cap * 0.8 * (Math.atan2(end[0] + v[0] + c + runA - root[0], -root[1]) * 180) / Math.PI);
  };
  // The suspensions: one after the fore feet leave (gathered); a rotary gallop and a bound have another after the hind feet leave (extended).
  const hindOff = Math.max(runPhases.hindF, runPhases.hindB) + g.run.duty, foreOn = Math.min(runPhases.foreF, runPhases.foreB);
  const foreOff = Math.max(runPhases.foreF, runPhases.foreB) + g.run.duty;
  const runBase: Omit<QuadrupedGait, "crouch"> = {
    dur: g.run.dur, a: runA, duty: g.run.duty, phases: runPhases,
    lift: transverse ? { hind: rr(Lh * 0.3), fore: rr(Lf * 0.34) } : smallHopper ? { hind: rr(Lh * 0.4), fore: rr(Lf * 0.42) } : { hind: rr(Lh * 0.3), fore: rr(Lf * 0.27) },
    // (The two ends a few px apart at most: the body seesaws a few degrees, it never rears.)
    bob: rr(Math.min(legH * (transverse ? 0.025 : 0.035), (spine.rump + spine.chest) * 0.04)), bobs: 1,
    bobPhase: midStance(runPhases.hindF, runPhases.hindB), shoulderPhase: midStance(runPhases.foreF, runPhases.foreB), spine,
    // (Small bounders — a rabbit, a mouse — leap: the whole body rises well above its short legs.)
    hop: rr(legH * (transverse ? 0.1 : smallHopper ? 0.6 : 0.16)), ...(transverse ? { hops: 1, hopPhase: rr(((foreOff + 1) / 2) * 1e3) / 1e3 } : { hops: 2, hopPhase: rr(((hindOff + foreOn) / 2) * 1e3) / 1e3 }),
    flex: runFlex, flexPhase: 0.88, stretch: rr((transverse ? 0.06 : smallHopper ? 0.15 : 0.1) * R),
    // The head pumps: lowest (and forward) as the front legs carry the weight, up in the suspension.
    nod: transverse ? 7 : 4, nods: 1, nodPhase: midStance(runPhases.foreF, runPhases.foreB) + 0.05, tail: 7, fold: 100, toe, center: { fore: center.fore, hind: rr(center.hind - 0.35 * runA) },
    neck: rr(Math.max(6, (sp.neck[1] - 30) * 0.7)), tip: bound ? 0 : rr(Math.min(4, sp.withers * 25)),
    tailLift: streamTail, tailBones: Math.min(nTail, 3),
    lean: { fore: leanOf(toe.fore, Q, Wr, center.fore), hind: leanOf(toe.hind, J, A, center.hind) },
    flight: transverse
      ? { kick: { hind: 0.25, fore: 0.06 }, reach: { hind: 0.4, fore: 0.5 }, carry: { hind: [0.15, 0.8], fore: [0.06, 0.85] } }
      : { kick: { hind: 0.5, fore: 0.1 }, reach: { hind: 0.9, fore: 0.9 }, carry: { hind: [0.22, 0.8], fore: [0.08, 0.85] } },
  };
  const runGait: QuadrupedGait = { ...runBase, crouch: gaitCrouch(runBase, gaitLegs, 0.94) };
  const sneakGait: QuadrupedGait = {
    ...walkGait, phases: { hindF: 0, foreF: 0.25, hindB: 0.5, foreB: 0.75 }, dur: rr(g.walk.dur * 1.7), a: rr(g.walk.a * Lh * 0.85), duty: 0.75,
    lift: { hind: rr(Lh * 0.1), fore: rr(Lf * 0.14) }, bob: rr(legH * 0.01), bobs: 2, bobPhase: 0.06, shoulderPhase: 0.31, pitch: 0, flex: 0,
    crouch: rr(crouchFor(g.walk.a * Lh * 0.85) + legH * 0.14), nod: 1, nodPhase: 0.36, tail: 2, neck: 14, fold: 60,
  };
  const clips: Record<string, unknown> = {
    walk: quadrupedGait(walkGait),
    trot: quadrupedGait(trotGait),
    run: quadrupedGait(runGait),
    sneak: quadrupedGait(sneakGait),
  };
  clips.gallop = clips.run;
  const bellyLow = Math.max(...torsoPoly.map((p) => p[1]));
  Object.assign(clips, animalActions({
    pivot, bl: L, rumpC: Cp, rumpR: Pm / 2, chestC: Cr, chestR: R / 2, bellyY: bellyLow, hipH: -J[1],
    S: Q, J, Af: Wr, Ah: A, Lf: [Lf1, Lf2], Lh: [Lh1, Lh2], hind: hindRest, pawH: ankleH, pawF: wristH, species: look.species, wings: !!wingColor, tailBones,
  }));
  // Moving, the far feet step on the near feet's lines (the standing stagger is taken back).
  // (Gaits all along; poses moved into from rest — sitting, lying — once they have left it.)
  const aligned: [string, boolean][] = [["walk", true], ["trot", true], ["run", true], ["sneak", true], ["sit", false], ["lie", false], ["sleep", false], ["beg", false], ["howl", false]];
  for (const [name, all] of aligned) {
    const c = clips[name] as { tracks: Tracks };
    for (const [ch, dx] of [["ik.footB.x", -farHind], ["ik.handB.x", -farFore]] as const) {
      const tr = c.tracks[ch];
      if (tr) c.tracks[ch] = tr.map((k) => (all || (k[0] as number) > 0 ? [k[0], rr((k[1] as number) + dx), ...k.slice(2)] : k));
    }
  }

  // ---------------------------------------------------------------- the document
  const seatX = Cr[0] - 0.3 * R;
  const doc: ToonDoc = {
    format: "toon",
    version: 1,
    name: look.name,
    meta: {
      description: `${look.name}: a cartoon ${look.species} built by animalCharacter (profile facing right).`,
      kit: {
        builder: "animalCharacter", species: look.species,
        anatomy: {
          ribcage: { c: rr2(Cr), rx: rr(rx), ry: rr(R / 2), tilt: 8 },
          pelvis: { c: rr2(Cp), rx: rr(prx), ry: rr(Pm / 2), tilt: -10 },
          head: { c: rr2(hc), rx: rr(hr), ry: rr(hry), tilt: 0 },
          chestLine: rr(yc), flank: rr2(flank.p), chestBottom: rr2(chestBottom.p),
          spine: back.map((b) => rr2(b.p)),
          joints: { withers: rr2(Q), shoulder: rr2(S), elbow: rr2(E), wrist: rr2(Wr), toeF: rr2(toeF), hip: rr2(J), stifle: rr2(K), hock: rr2(H), ankle: rr2(A), toeH: rr2(toeH), neckBase: rr2(N0), atlas: rr2(N1) },
        },
      },
    },
    palette,
    art,
    skeleton: skeleton as never,
    parts: parts as never,
    anchors: {
      head: { bone: "head", at: rr2(hc) },
      face: { bone: "head", at: rr2(add(hc, [hr * 0.5, 0])) },
      eye: { bone: "head", at: rr2(eyeC) },
      mouth: { bone: "head", at: rr2(lerp(corner, frontLip, 0.7)) },
      nose: { bone: "head", at: rr2(snout) },
      top: { bone: "head", at: rr2(add(hc, [0, -hry])) },
      hand: { bone: "handF", at: rr2(toeF) },
      handB: { bone: "handB", at: rr2(off(toeF, farDx, farDy)) },
      hip: { bone: "hips", at: rr2(J) },
      seat: { bone: "body", at: rr2([seatX, backY(seatX)]) },
      tail: { bone: tailBones[tailBones.length - 1], at: rr2(tailPts[tailPts.length - 1]) },
    },
    ik: [
      { id: "footF", bones: ["legF1", "shinF", "legF2"], bend: hindBend(nearJ), zigzag: true },
      { id: "footB", bones: ["legB1", "shinB", "legB2"], bend: hindBend(farJ), zigzag: true },
      { id: "handF", bones: ["armF1", "armF2"], bend: -1 },
      { id: "handB", bones: ["armB1", "armB2"], bend: -1 },
    ],
    physics: [
      ...(tailBones.length > 1 ? [{ type: "spring", bones: tailBones, stiffness: tailKind === "hair" ? 0.35 : 0.45, damping: 0.3, gravity: tailKind === "hair" ? [0, 300] : [0, 0] }] : []),
      ...(earKind === "floppy" || earKind === "long" || earKind === "flop" ? [{ type: "spring", bones: ["earF"], stiffness: 0.45, damping: 0.3 }, { type: "spring", bones: ["earB"], stiffness: 0.45, damping: 0.3 }] : []),
      { type: "jiggle", bone: "body", stiffness: 0.6, damping: 0.4, translate: 0.2, squash: 0.1 },
    ] as never,
    controls: {
      emotion: critterEmotions({ head: "head", mouths: ["mouth", "teeth", "tongue", "jawInk", "jaw", "smile", "mouthFront", "tongueFront", "mouthHalf", "tongueHalf"], brows: true, ears: { bones: ["earF", "earB"], droop: earKind === "floppy" ? 18 : 30 }, tail: { bone: "tail1", up: tailKind === "hair" ? -12 : -18 },
        extra: { scared: { "bones.hips.y": rr(0.07 * R) }, sleep: { "parts.eyesFront.variant": "closed", "parts.eyesHalf.variant": "closed" } } }),
      look: { type: "aim", targets: [{ bone: "head", weight: 0.6, mode: "rotate", forward: 0, maxAngle: 28 }, { bone: "pupils", mode: "translate", radius: rr(erx * (eyeD.style === "bead" ? 0.22 : 0.36)) }] },
      mouth: { type: "viseme", part: ["mouth", "teeth", "tongue", "jawInk", "jaw", "smile"] },
    } as never,
    behaviors: [
      { type: "blink", id: "blink", part: "eyes", open: "open", closed: "closed", interval: [2, 4.6], duration: 0.14 },
      { type: "breathe", id: "breathe", bone: "body", amount: 0.012, period: 3 },
    ] as never,
    clips: clips as never,
  };
  const aim = (doc.controls as Record<string, { targets?: { bone: string; forward?: number }[] }>).look.targets!;
  aim[0].forward = aimForward(doc.skeleton as never, "head", 0);
  // The emotion poses name eye variants of the profile face; the other faces' switches follow them.
  const emo = (doc.controls as Record<string, { poses: Record<string, Record<string, unknown>> }>).emotion.poses;
  for (const p of Object.values(emo)) if (p["parts.eyes.variant"]) { p["parts.eyesFront.variant"] ??= p["parts.eyes.variant"]; p["parts.eyesHalf.variant"] ??= p["parts.eyes.variant"]; }
  for (const p of Object.values(emo)) for (const [ch, v] of Object.entries(p)) {
    const m = /^parts\.brows\.morph\.(.+)$/.exec(ch);
    if (m) { p[`parts.browsFront.morph.${m[1]}`] = v; p[`parts.browsHalf.morph.${m[1]}`] = v; }
  }
  // Three quarters: the hips come forward (the body foreshortens), the rump a little higher (farther
  // away), the far legs out to the right and up between the near ones.
  // (A flat-footed, compact animal — a bear, a rabbit, a mouse — turns less: its long soles would cross.)
  const k3 = plantHind ? 0.35 : 1;
  const fore3 = rr(0.2 * L * k3), up3 = rr(0.05 * R * k3), farX = rr(0.2 * R * (plantHind ? 0.6 : 1)), farY = rr(0.09 * R * (plantHind ? 0.6 : 1));
  const fullDoc = withViews(doc, {
    eyes: { center: eyeC, parts: [] },
    mouth: { center: corner, parts: [] },
    profileOnly: profileParts,
    hide: {},
    parts: { front: frontParts, half: halfParts, back: backParts },
    move: { front: {}, half: { hips: [fore3, -up3], body: [-fore3, up3], legB1: [farX, -farY], armB1: [farX, -farY] }, back: {} },
    extra: {
      half: { "ik.footF.x": fore3, "ik.footB.x": rr(fore3 + farX), "ik.footB.y": -farY, "ik.handB.x": farX, "ik.handB.y": -farY },
    },
    mouths: ["teeth", "tongue", "jawInk", "jaw", "smile", "mouthFront", "tongueFront", "mouthHalf", "tongueHalf"],
    still: { front: ["head", "neck", "tail1"], back: ["head", "neck"] },
    order: ["front", "half", "profile", "back"],
  });
  for (const p of fullDoc.parts as unknown as { id: string; visibleWhen?: Record<string, unknown> }[]) {
    if (gated.has(p.id) && p.visibleWhen) p.visibleWhen = { ...p.visibleWhen, and: { part: "view", variant: "profile" } };
    // The body is the same drawing in profile and three quarters.
    if (bodyParts.includes(p.id) && p.visibleWhen) p.visibleWhen = { part: "view", variant: ["profile", "half"] };
  }
  (fullDoc.behaviors as unknown as Record<string, unknown>[]).push(
    { type: "blink", id: "blinkFront", part: "eyesFront", open: "open", closed: "closed", interval: [2, 4.6], duration: 0.14 },
    { type: "blink", id: "blinkHalf", part: "eyesHalf", open: "open", closed: "closed", interval: [2, 4.6], duration: 0.14 },
  );
  return fullDoc;
}

const rr2 = (p: P): P => [rr(p[0]), rr(p[1])];

// ------------------------------------------------------------------ actions

interface ActionGeo {
  /** The spine's pivot (the hips bone's joint), body length, the pelvis's and ribcage's centres and radii, the belly's lowest point, the hip joint's height. */
  pivot: P; bl: number; rumpC: P; rumpR: number; chestC: P; chestR: number; bellyY: number; hipH: number;
  /** IK roots and targets at rest: the front leg's root `S` and wrist `Af`, the hind leg's hip `J` and ankle `Ah`. */
  S: P; J: P; Af: P; Ah: P; Lf: [number, number]; Lh: [number, number];
  /** The hind leg's three bones at rest. */
  hind: HindLeg;
  /** Heights of the hind and front IK targets over the ground. */
  pawH: number; pawF: number;
  species: AnimalSpecies; wings: boolean; tailBones: string[];
}

/**
 * Where the body puts the shoulder, the hip joint and the rump for hips moved by `dy` (down) and
 * turned by `th` degrees (− lowers the rump, raises the chest) about the spine's pivot.
 */
function bodyAt(g: ActionGeo, dx: number, dy: number, th: number) {
  const at = (p: P): P => add(turn(p, g.pivot, th), [dx, dy]);
  return { S: at(g.S), J: at(g.J), rumpC: at(g.rumpC), chestC: at(g.chestC), at };
}

/** The hind ankle's x offset that folds the leg with its hock on (not under) the ground, from a hip joint at `Jw`. */
function foldedHind(g: ActionGeo, Jw: P, minDx = 0): number {
  const floor = -g.pawH * 0.9;
  const reach = hindJoints(Jw, Jw, g.hind).reach;
  // From the leg stretched forward along the ground, the paw comes back until the hock touches down.
  let far = minDx;
  while (len(sub([Jw[0] + far + 1, -g.pawH], Jw)) <= reach * 0.98) far++;
  let best = far;
  for (let dx = far; dx >= minDx; dx -= 1) {
    if (hindJoints(Jw, [Jw[0] + dx, -g.pawH], g.hind).H[1] > floor) break;
    best = dx;
  }
  return Jw[0] + best - g.Ah[0];
}

/** A sitting pose's channels: the rump on the ground, the chest raised over straight front legs, hind paws forward, hocks down. */
function sitPose(g: ActionGeo, upright = 0): Record<string, number> {
  const lf = g.Lf[0] + g.Lf[1];
  const want = -(g.pawF + lf * 0.94);
  let best = { th: 0, dy: 0, err: Infinity };
  for (let th = 0; th >= -75; th -= 0.5) {
    const b0 = bodyAt(g, 0, 0, th - upright);
    const dy = -g.rumpR * 0.9 - b0.rumpC[1];
    const sy = b0.S[1] + dy;
    const err = Math.abs(sy - want);
    if (err < best.err) best = { th, dy, err };
  }
  const th = best.th - upright, dx = -g.bl * 0.06;
  const b = bodyAt(g, dx, best.dy, th);
  const fx = b.S[0] - lf * 0.12 - g.Af[0];
  const hx = foldedHind(g, b.J);
  return {
    "bones.hips.x": rr(dx), "bones.hips.y": rr(best.dy), "bones.hips.rotation": rr(th),
    "bones.neck.rotation": rr(-th * 0.55), "bones.head.rotation": rr(-th * 0.35),
    "ik.handF.x": rr(fx), "ik.handB.x": rr(fx), "ik.footF.x": rr(hx), "ik.footB.x": rr(hx),
    "bones.tail1.rotation": 35,
  };
}

/** Lying down: the belly on the ground, front legs stretched forward, hind legs folded under. */
function liePose(g: ActionGeo): Record<string, number> {
  const dy = -g.bellyY - 1;
  const b = bodyAt(g, 0, dy, 0);
  const lf = g.Lf[0] + g.Lf[1];
  const fx = b.S[0] + Math.sqrt(Math.max(0, (lf * 0.95) ** 2 - (b.S[1] + g.pawF) ** 2)) - g.Af[0];
  const hx = foldedHind(g, b.J);
  return {
    "bones.hips.y": rr(dy), "ik.handF.x": rr(fx), "ik.handB.x": rr(fx - 4), "ik.footF.x": rr(hx), "ik.footB.x": rr(hx - 4),
    "bones.handF.rotation": -60, "bones.handB.rotation": -60, "bones.footF.rotation": -4, "bones.footB.rotation": -4,
    "bones.neck.rotation": -8, "bones.tail1.rotation": 30,
  };
}

/** A clip moving into `pose` over `t` seconds and holding it (played once, the scene holds its last pose). */
function into(pose: Record<string, number>, t: number, hold = 0.4, extra: Tracks = {}): { duration: number; tracks: Tracks } {
  const tracks: Tracks = {};
  for (const [ch, v] of Object.entries(pose)) tracks[ch] = [[0, 0], [t, v, "easeInOut"], [t + hold, v]];
  return { duration: rr(t + hold), tracks: { ...tracks, ...extra } };
}

const MOUTHS = ["mouth", "teeth", "tongue", "jawInk", "jaw", "smile", "mouthFront", "tongueFront", "mouthHalf", "tongueHalf"];
const mouthKeys = (shape: string, keys: (number | string)[][]): Tracks => Object.fromEntries(MOUTHS.map((m) => [`parts.${m}.morph.${shape}`, keys]));

/** Every non-locomotion clip of a quadruped. */
function animalActions(g: ActionGeo): Record<string, unknown> {
  const sit = sitPose(g);
  const lie = liePose(g);
  const lf = g.Lf[0] + g.Lf[1], lh = g.Lh[0] + g.Lh[1];
  const tail1 = "bones.tail1.rotation";
  const clips: Record<string, unknown> = {
    idle: {
      duration: 3.2, loop: true,
      tracks: {
        "bones.head.rotation": [[0, 0], [1.1, -2], [2.2, 1.5], [3.2, 0]],
        "bones.neck.rotation": [[0, 0], [1.6, 1.5], [3.2, 0]],
        [tail1]: [[0, 0], [0.8, 5], [1.6, -3], [2.4, 4], [3.2, 0]],
        "bones.earF.rotation": [[0, 0], [2, 0], [2.08, -12], [2.3, 0], [3.2, 0]],
      },
    },
    // A quick squeeze hiding a change of view.
    turn: { duration: 0.24, tracks: { "bones.root.scaleX": [[0, 1], [0.1, 0.62, "easeIn"], [0.14, 0.62], [0.24, 1, "easeOut"]], "bones.root.scaleY": [[0, 1], [0.12, 1.04], [0.24, 1]] } },
    sit: into(sit, 0.6),
    lie: into(lie, 0.8),
    sleep: into({ ...lie, "bones.neck.rotation": 28, "bones.head.rotation": 14, [tail1]: 40 }, 1, 0.6, { "parts.eyes.variant": [[0, "open"], [0.7, "closed"]], "parts.eyesFront.variant": [[0, "open"], [0.7, "closed"]], "parts.eyesHalf.variant": [[0, "open"], [0.7, "closed"]] }),
    // Sitting up on the haunches, front paws raised (begging; a horse rears less: see `rear`).
    beg: into({ ...sitPose(g, 28), "ik.handF.x": rr(lf * 0.25), "ik.handF.y": rr(-lf * 0.55), "ik.handB.x": rr(lf * 0.2), "ik.handB.y": rr(-lf * 0.5), "bones.handF.rotation": 70, "bones.handB.rotation": 70 }, 0.7),
    wag: { duration: 0.36, loop: true, tracks: { [tail1]: [[0, -22], [0.18, 22], [0.36, -22]], "bones.hips.rotation": [[0, -1.2], [0.18, 1.2], [0.36, -1.2]] } },
    sniff: {
      duration: 1.2, loop: true,
      tracks: {
        "bones.neck.rotation": [[0, 34], [1.2, 34]],
        "bones.head.rotation": [[0, 16], [0.1, 13], [0.2, 16], [0.3, 13], [0.4, 16], [0.7, 18], [0.8, 14], [0.9, 17], [1, 14], [1.2, 16]],
        "bones.body.rotation": [[0, 5], [1.2, 5]], "bones.hips.y": [[0, 4], [1.2, 4]],
      },
    },
    bark: {
      duration: 0.5,
      tracks: {
        "bones.head.rotation": [[0, 0], [0.08, -10, "easeOut"], [0.22, 4], [0.5, 0]],
        "bones.hips.y": [[0, 0], [0.08, 4], [0.25, -2], [0.5, 0]],
        ...mouthKeys("D", [[0, 0], [0.07, 1, "easeOut"], [0.22, 0.2], [0.32, 0]]),
      },
    },
    pant: {
      duration: 0.5, loop: true,
      tracks: { ...mouthKeys("C", [[0, 0.8], [0.25, 0.55], [0.5, 0.8]]), ...mouthKeys("smile", [[0, 0.6], [0.5, 0.6]]), "bones.body.rotation": [[0, 0], [0.25, -1.2], [0.5, 0]] },
    },
    shake: {
      duration: 1,
      tracks: {
        "bones.hips.rotation": [[0, 0], [0.1, 5], [0.2, -5], [0.3, 5], [0.4, -5], [0.5, 4], [0.6, -3], [0.7, 2], [0.85, 0]],
        "bones.body.rotation": [[0, 0], [0.1, -8], [0.2, 8], [0.3, -8], [0.4, 8], [0.5, -6], [0.6, 4], [0.7, -2], [0.85, 0]],
        "bones.head.rotation": [[0, 0], [0.1, 10], [0.2, -10], [0.3, 10], [0.4, -10], [0.5, 8], [0.6, -5], [0.75, 0]],
        "bones.earF.rotation": [[0, 0], [0.1, -25], [0.2, 25], [0.3, -25], [0.4, 25], [0.6, 0]],
        "bones.earB.rotation": [[0, 0], [0.1, 25], [0.2, -25], [0.3, 25], [0.4, -25], [0.6, 0]],
        [tail1]: [[0, 0], [0.1, 20], [0.2, -20], [0.3, 20], [0.4, -20], [0.6, 0]],
      },
    },
    // The play bow: front end down, rump up, tail wagging.
    stretch: into({ "ik.handF.x": rr(lf * 0.45), "ik.handB.x": rr(lf * 0.4), "bones.hips.rotation": 16, "bones.hips.y": rr(g.chestR * 0.7), "bones.neck.rotation": -20, "bones.head.rotation": -8, "bones.handF.rotation": -50, "bones.handB.rotation": -50 }, 0.5, 0.8, { [tail1]: [[0, 0], [0.5, -20], [0.7, 0], [0.9, -20], [1.1, 0], [1.3, -20]] }),
    // A front paw raised and waved (shake hands, hello).
    paw: {
      duration: 1.4,
      tracks: {
        "ik.handF.x": [[0, 0], [0.3, rr(lf * 0.35), "easeOut"], [1.1, rr(lf * 0.35)], [1.4, 0, "easeInOut"]],
        "ik.handF.y": [[0, 0], [0.3, rr(-lf * 0.5), "easeOut"], [0.5, rr(-lf * 0.38)], [0.7, rr(-lf * 0.52)], [0.9, rr(-lf * 0.38)], [1.1, rr(-lf * 0.5)], [1.4, 0, "easeIn"]],
        "bones.handF.rotation": [[0, 0], [0.3, 40], [1.1, 40], [1.4, 0]],
        "bones.hips.rotation": [[0, 0], [0.3, -3], [1.1, -3], [1.4, 0]],
        "bones.head.rotation": [[0, 0], [0.4, -6], [1.1, -6], [1.4, 0]],
      },
    },
    talk: { duration: 0.8, loop: true, tracks: { "bones.head.rotation": [[0, 0], [0.2, -3], [0.4, 1], [0.6, -2], [0.8, 0]], "bones.neck.rotation": [[0, 0], [0.4, -1.5], [0.8, 0]] } },
    nod: { duration: 0.7, tracks: { "bones.head.rotation": [[0, 0], [0.15, 12], [0.3, 0], [0.45, 10], [0.7, 0]] } },
    howl: into({ ...sit, "bones.neck.rotation": rr(sit["bones.neck.rotation"] - 14), "bones.head.rotation": rr(sit["bones.head.rotation"] - 24) }, 0.6, 1.4, { ...mouthKeys("E", [[0, 0], [0.6, 0], [0.8, 0.9], [1.8, 0.9], [2, 0.3]]) }),
    // Jumping on the spot: crouch, push off, the legs tucked in the air, land and absorb.
    jump: (() => {
      const up = -g.hipH * 0.75;
      const kk = (pairs: [number, number][]) => pairs.map(([t, v]) => [t, rr(v)]);
      return {
        duration: 1.1,
        tracks: {
          "bones.hips.y": kk([[0, 0], [0.22, g.hipH * 0.12], [0.34, up * 0.5], [0.5, up], [0.66, up * 0.45], [0.78, g.hipH * 0.14], [1.1, 0]]),
          "bones.hips.rotation": kk([[0, 0], [0.22, 4], [0.34, -12], [0.5, 0], [0.66, 8], [0.78, 2], [1.1, 0]]),
          "ik.footF.y": kk([[0, 0], [0.3, 0], [0.42, up * 0.7], [0.5, up * 0.85], [0.66, up * 0.4], [0.76, 0], [1.1, 0]]),
          "ik.footB.y": kk([[0, 0], [0.3, 0], [0.42, up * 0.7], [0.5, up * 0.85], [0.66, up * 0.4], [0.76, 0], [1.1, 0]]),
          "ik.footF.x": kk([[0, 0], [0.3, -lh * 0.15], [0.5, lh * 0.15], [0.76, 0]]),
          "ik.footB.x": kk([[0, 0], [0.3, -lh * 0.15], [0.5, lh * 0.15], [0.76, 0]]),
          "ik.handF.y": kk([[0, 0], [0.26, 0], [0.4, up * 1.05], [0.5, up * 1.1], [0.62, up * 0.55], [0.72, 0], [1.1, 0]]),
          "ik.handB.y": kk([[0, 0], [0.26, 0], [0.4, up * 1.05], [0.5, up * 1.1], [0.62, up * 0.55], [0.72, 0], [1.1, 0]]),
          "ik.handF.x": kk([[0, 0], [0.4, lf * 0.25], [0.6, lf * 0.3], [0.72, 0]]),
          "ik.handB.x": kk([[0, 0], [0.4, lf * 0.22], [0.6, lf * 0.28], [0.72, 0]]),
          "bones.handF.rotation": kk([[0, 0], [0.3, 30], [0.45, 70], [0.62, -10], [0.72, 0]]),
          "bones.handB.rotation": kk([[0, 0], [0.3, 30], [0.45, 70], [0.62, -10], [0.72, 0]]),
          [tail1]: kk([[0, 0], [0.34, 20], [0.5, -10], [0.78, 15], [1.1, 0]]),
          "bones.neck.rotation": kk([[0, 0], [0.22, 6], [0.34, -10], [0.66, 6], [0.8, 4], [1.1, 0]]),
        },
      };
    })(),
    // Rearing up on the hind legs, front legs pawing the air (a horse; any animal standing up).
    rear: (() => {
      const th = -38;
      const b = bodyAt(g, -g.bl * 0.12, 0, th);
      const dy = Math.min(0, -g.hipH - b.J[1] + g.hipH * 0.02);
      return into({ "bones.hips.x": rr(-g.bl * 0.12), "bones.hips.y": rr(dy), "bones.hips.rotation": th, "bones.neck.rotation": 14, "bones.head.rotation": 10, "ik.footF.x": rr(g.bl * 0.04), "ik.footB.x": rr(g.bl * 0.04) }, 0.5, 1.0, {
        "ik.handF.x": [[0, 0], [0.5, rr(-g.bl * 0.35)], [0.75, rr(-g.bl * 0.25)], [1, rr(-g.bl * 0.35)], [1.25, rr(-g.bl * 0.25)], [1.5, rr(-g.bl * 0.3)]],
        "ik.handF.y": [[0, 0], [0.5, rr(-g.bl * 0.9)], [0.75, rr(-g.bl * 0.8)], [1, rr(-g.bl * 0.95)], [1.25, rr(-g.bl * 0.8)], [1.5, rr(-g.bl * 0.9)]],
        "ik.handB.x": [[0, 0], [0.5, rr(-g.bl * 0.28)], [0.8, rr(-g.bl * 0.35)], [1.05, rr(-g.bl * 0.25)], [1.5, rr(-g.bl * 0.3)]],
        "ik.handB.y": [[0, 0], [0.5, rr(-g.bl * 0.85)], [0.8, rr(-g.bl * 0.95)], [1.05, rr(-g.bl * 0.8)], [1.5, rr(-g.bl * 0.9)]],
        "bones.handF.rotation": [[0, 0], [0.5, 80], [1.5, 80]], "bones.handB.rotation": [[0, 0], [0.5, 80], [1.5, 80]],
      });
    })(),
  };
  if (g.wings) {
    clips.flap = { duration: 0.5, loop: true, tracks: { "bones.wingF.rotation": [[0, 0], [0.25, -55, "easeInOut"], [0.5, 0, "easeInOut"]], "bones.wingB.rotation": [[0, 0], [0.25, -45, "easeInOut"], [0.5, 0, "easeInOut"]] } };
    const up = -g.hipH * 1.3;
    clips.fly = {
      duration: 0.6, loop: true, stride: 0,
      tracks: {
        "bones.hips.y": [[0, rr(up)], [0.3, rr(up - 12)], [0.6, rr(up)]],
        "bones.wingF.rotation": [[0, 10], [0.3, -65, "easeInOut"], [0.6, 10, "easeInOut"]],
        "bones.wingB.rotation": [[0, 10], [0.3, -55, "easeInOut"], [0.6, 10, "easeInOut"]],
        "ik.footF.y": [[0, rr(up - lh * 0.3)], [0.3, rr(up - 12 - lh * 0.26)], [0.6, rr(up - lh * 0.3)]], "ik.footB.y": [[0, rr(up - lh * 0.24)], [0.3, rr(up - 12 - lh * 0.2)], [0.6, rr(up - lh * 0.24)]],
        "ik.footF.x": [[0, rr(-lh * 0.6)], [0.6, rr(-lh * 0.6)]], "ik.footB.x": [[0, rr(-lh * 0.55)], [0.6, rr(-lh * 0.55)]],
        "ik.handF.y": [[0, rr(up - lf * 0.5)], [0.3, rr(up - 12 - lf * 0.5)], [0.6, rr(up - lf * 0.5)]], "ik.handB.y": [[0, rr(up - lf * 0.45)], [0.3, rr(up - 12 - lf * 0.45)], [0.6, rr(up - lf * 0.45)]],
        "ik.handF.x": [[0, rr(-lf * 0.15)], [0.6, rr(-lf * 0.15)]], "ik.handB.x": [[0, rr(-lf * 0.2)], [0.6, rr(-lf * 0.2)]],
        "bones.handF.rotation": [[0, 60], [0.6, 60]], "bones.handB.rotation": [[0, 60], [0.6, 60]],
        "bones.footF.rotation": [[0, 50], [0.6, 50]], "bones.footB.rotation": [[0, 50], [0.6, 50]],
        [tail1]: [[0, 6], [0.3, -6], [0.6, 6]],
        "bones.neck.rotation": [[0, -6], [0.6, -6]],
      },
    };
  }
  return clips;
}

// ------------------------------------------------------------------ measurements

/**
 * Measurements of an animal for the director (`RigInfo`): the front legs stand in for the arms
 * (`hand` is the near front paw), `hip` is the hind legs' joint, `extent` the snout's and the
 * tail's reach, `height` the top of the head or the ears.
 */
export function animalInfo(doc: ToonDoc): RigInfo {
  return critterInfo(doc);
}

/** An animal's natural speeds (px/s at scale 1): each gait's stride per cycle. Give them to the director's cast `speed`. */
export function animalSpeed(doc: ToonDoc): { walk: number; trot: number; run: number } {
  return { walk: clipSpeed(doc, "walk"), trot: clipSpeed(doc, "trot"), run: clipSpeed(doc, "run") };
}
