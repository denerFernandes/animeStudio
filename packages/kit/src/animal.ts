/**
 * Four-legged cartoon animals from a short description (`AnimalLook`), the way `cartoonCharacter`
 * builds people: a dog, a cat, a fox, a horse, a hog (an original pig-like farm animal), a rabbit, a
 * bear, a sheep, a mouse or a dragon, drawn in the flat TV style (one dark ink line, flat colours,
 * big oval eyes with dot pupils) on a quadruped skeleton with real gaits.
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
 * hind leg as a lightning bolt — the hip joint inside the pelvis, the stifle forward (drawn fixed in
 * the upper bone's frame), the hock pointing back, the cannon down to the ankle and the foot. Feet
 * follow the posture class: paws (digitigrade), hooves (unguligrade), flat soles (plantigrade: a
 * bear; a rabbit's folded hind feet). Far legs are a shade darker.
 *
 * Profile facing right is the main view (`profile`); `half` (a three-quarter view turned toward the
 * camera: the body foreshortened, the far legs between the near ones, a three-quarter face), `front`
 * (looking at the camera) and `back` (walking away) share the skeleton. Feet are four IK chains —
 * hind legs `footF` / `footB` (bones `legF1 legF2`, `legB1 legB2`), front legs `handF` / `handB`
 * (bones `armF1 armF2`, `armB1 armB2`; F = the near side) — so the kit's conventions (`rigInfo`, the
 * director's measurements, `walkTo` stride matching) hold.
 *
 * Gaits (`quadrupedGait`) move each foot on its own phase: the walk is a lateral-sequence walk
 * (near hind 0, near fore 0.25, far hind 0.5, far fore 0.75: three feet down most of the time), the
 * trot moves diagonal pairs together with a short suspension, the run is a gallop (rotary, with a
 * gathered and an extended suspension and the spine squashing and stretching, for flexible runners;
 * transverse with one suspension for a horse) or a bound (a rabbit, a mouse). Planted feet stay put
 * on the ground while the body travels over them, the shoulders and the hips bob as two offset
 * balls, the head lags the shoulders and the tail follows the hips.
 */
import type { ToonDoc } from "@anime-studio/core";
import {
  type JawMouth, CRITTER_INK, CRITTER_LINE, add, browPair, circle, clipSpeed, critterEmotions, critterInfo, ellipse, eyePair,
  frontMouth, ink, jawMouth, len, lerp, mul, outlined, pathEl, rr, sub, turn,
} from "./critter";
import type { RigInfo } from "./info";
import type { P, Tracks } from "./rig";
import { withViews } from "./views";
import { aimForward, mix, shade } from "./util";
import { type QuadrupedGait, quadrupedGait } from "./quadrupedGait";

export { type QuadrupedGait, quadrupedGait } from "./quadrupedGait";

export type AnimalSpecies = "dog" | "cat" | "fox" | "horse" | "hog" | "rabbit" | "bear" | "sheep" | "mouse" | "dragon";
export type AnimalEars = "pointy" | "floppy" | "long" | "round" | "horse" | "flop" | "fin" | "tall";
export type AnimalTail = "thin" | "bushy" | "stub" | "pompom" | "curl" | "hair" | "spade" | "long";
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
  /** The loin raised into an arch (a rabbit's round back), R. */
  arch?: number;
  /** How far forward of the buttock the hock stands (of the pelvis's half length; default 0.05), and how far the cannon slants forward (default 0.2: a hoof 0.06). */
  hockAt?: number; cannon?: number;
  /** Neck: length, angle above the horizontal (degrees), width at the base and at the head. */
  neck: [number, number, number, number];
  /** Head: cranium radius, aspect (rx / ry), muzzle kind, length, height (R), eye size (of the cranium). */
  head: { r: number; aspect: number; muzzle: AnimalMuzzle; mlen: number; mh: number; eye: number };
  /** Leg widths: front (upper arm at the elbow, forearm, wrist), hind (thigh, gaskin at the hock, cannon). */
  fw: [number, number, number]; hw: [number, number, number];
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
    R: 78, leg: 1.0, len: 2.15, rib: 1.2, pelvis: 0.7, tuck: 0.34, withers: 0.06, croup: 0.04,
    neck: [0.62, 42, 0.6, 0.42], head: { r: 0.37, aspect: 1.05, muzzle: "dog", mlen: 0.36, mh: 0.36, eye: 0.34 },
    fw: [0.3, 0.19, 0.15], hw: [0.56, 0.2, 0.15], wrist: 0.2, hock: 0.32, foot: "paw", footLen: 0.4, footH: 0.15,
    ears: "floppy", earSize: 1, tail: "thin", tailLen: 0.95, tailW: 0.13, run: "rotary",
    gaits: { walk: { dur: 0.86, a: 0.27, duty: 0.66 }, trot: { dur: 0.52, a: 0.36, duty: 0.42 }, run: { dur: 0.44, a: 0.42, duty: 0.3 } },
    markings: ["muzzle", "chest"], nose: "#2a201e",
  },
  cat: {
    R: 48, leg: 0.88, len: 2.0, rib: 1.15, pelvis: 0.68, tuck: 0.3, withers: 0.04, croup: -0.03, arch: 0.04,
    neck: [0.42, 34, 0.62, 0.48], head: { r: 0.46, aspect: 1.12, muzzle: "cat", mlen: 0.12, mh: 0.22, eye: 0.38 },
    fw: [0.28, 0.17, 0.13], hw: [0.6, 0.19, 0.13], wrist: 0.2, hock: 0.33, foot: "paw", footLen: 0.36, footH: 0.15,
    ears: "pointy", earSize: 1, tail: "long", tailLen: 2.0, tailW: 0.13, run: "rotary",
    gaits: { walk: { dur: 0.9, a: 0.3, duty: 0.66 }, trot: { dur: 0.5, a: 0.34, duty: 0.42 }, run: { dur: 0.36, a: 0.42, duty: 0.28 } },
    markings: ["muzzle", "chest"], nose: "#e58a9a", whiskers: true,
  },
  fox: {
    R: 56, leg: 0.9, len: 2.1, rib: 1.15, pelvis: 0.66, tuck: 0.32, withers: 0.05, croup: 0.03,
    neck: [0.6, 38, 0.6, 0.42], head: { r: 0.38, aspect: 1.08, muzzle: "fox", mlen: 0.5, mh: 0.26, eye: 0.36 },
    fw: [0.26, 0.15, 0.11], hw: [0.56, 0.17, 0.11], wrist: 0.22, hock: 0.32, foot: "paw", footLen: 0.34, footH: 0.13,
    ears: "tall", earSize: 1.1, tail: "bushy", tailLen: 1.65, tailW: 0.55, run: "rotary",
    gaits: { walk: { dur: 0.8, a: 0.3, duty: 0.66 }, trot: { dur: 0.46, a: 0.38, duty: 0.4 }, run: { dur: 0.38, a: 0.44, duty: 0.28 } },
    markings: ["belly", "chest", "muzzle", "tailTip", "socks", "earTips"], nose: "#2a201e", whiskers: true,
  },
  horse: {
    R: 128, leg: 1.38, len: 2.2, rib: 1.25, pelvis: 0.74, tuck: 0.22, withers: 0.16, croup: 0.06, hockAt: 0.12,
    neck: [0.9, 54, 0.8, 0.46], head: { r: 0.31, aspect: 1, muzzle: "horse", mlen: 0.52, mh: 0.46, eye: 0.34 },
    fw: [0.3, 0.17, 0.11], hw: [0.62, 0.2, 0.12], wrist: 0.36, hock: 0.42, foot: "hoof", footLen: 0.2, footH: 0.12,
    ears: "horse", earSize: 1, tail: "hair", tailLen: 1.2, tailW: 0.26, run: "transverse",
    gaits: { walk: { dur: 1.15, a: 0.28, duty: 0.64 }, trot: { dur: 0.72, a: 0.32, duty: 0.44 }, run: { dur: 0.56, a: 0.4, duty: 0.32 } },
    markings: ["blaze", "socks"], nose: "#2a201e",
  },
  hog: {
    R: 84, leg: 0.55, len: 2.0, rib: 1.15, pelvis: 0.86, tuck: -0.06, hang: 0.1, withers: 0.03, croup: 0.04, hockAt: 0.45,
    neck: [0.1, 20, 0.7, 0.6], head: { r: 0.44, aspect: 1.06, muzzle: "snout", mlen: 0.3, mh: 0.36, eye: 0.24 },
    fw: [0.34, 0.21, 0.16], hw: [0.6, 0.24, 0.16], wrist: 0.32, hock: 0.38, foot: "trotter", footLen: 0.18, footH: 0.13,
    ears: "flop", earSize: 1, tail: "curl", tailLen: 0.42, tailW: 0.07, run: "transverse",
    gaits: { walk: { dur: 0.72, a: 0.28, duty: 0.66 }, trot: { dur: 0.44, a: 0.3, duty: 0.44 }, run: { dur: 0.36, a: 0.36, duty: 0.32 } },
    markings: [], nose: "#c86a7e",
  },
  rabbit: {
    R: 50, leg: 0.42, len: 1.4, rib: 1.0, pelvis: 1.0, tuck: 0.06, withers: 0, croup: -0.3, arch: 0.1,
    neck: [0.08, 35, 0.6, 0.56], head: { r: 0.5, aspect: 1.08, muzzle: "rabbit", mlen: 0.14, mh: 0.24, eye: 0.36 },
    fw: [0.24, 0.14, 0.11], hw: [0.78, 0.22, 0.18], wrist: 0.2, hock: 0.06, foot: "plantigrade", footLen: 0.46, footH: 0.12,
    ears: "long", earSize: 1.3, tail: "pompom", tailLen: 0.3, tailW: 0.24, run: "bound",
    gaits: { walk: { dur: 0.7, a: 0.3, duty: 0.5 }, trot: { dur: 0.5, a: 0.36, duty: 0.4 }, run: { dur: 0.4, a: 0.44, duty: 0.3 } },
    markings: ["muzzle", "chest", "tailTip"], nose: "#e58a9a", teeth: "buck",
  },
  bear: {
    R: 108, leg: 0.8, len: 2.0, rib: 1.25, pelvis: 0.76, tuck: 0.06, hang: 0.03, withers: 0.06, hump: 0.14, croup: 0.1, hockAt: 0.2,
    neck: [0.3, 28, 0.82, 0.66], head: { r: 0.3, aspect: 1.05, muzzle: "bear", mlen: 0.26, mh: 0.28, eye: 0.24 },
    fw: [0.38, 0.26, 0.22], hw: [0.48, 0.26, 0.22], wrist: 0.1, hock: 0.08, foot: "plantigrade", footLen: 0.42, footH: 0.13,
    ears: "round", earSize: 1, tail: "stub", tailLen: 0.16, tailW: 0.12, run: "rotary",
    gaits: { walk: { dur: 1.1, a: 0.28, duty: 0.66 }, trot: { dur: 0.66, a: 0.32, duty: 0.44 }, run: { dur: 0.5, a: 0.38, duty: 0.32 } },
    markings: ["muzzle"], nose: "#2a201e",
  },
  sheep: {
    R: 88, leg: 0.66, len: 1.7, rib: 1.2, pelvis: 0.82, tuck: 0.04, withers: 0.02, croup: 0.04, hockAt: 0.35,
    neck: [0.32, 40, 0.5, 0.4], head: { r: 0.3, aspect: 0.9, muzzle: "sheep", mlen: 0.36, mh: 0.3, eye: 0.32 },
    fw: [0.14, 0.1, 0.08], hw: [0.16, 0.11, 0.08], wrist: 0.32, hock: 0.38, foot: "hoof", footLen: 0.12, footH: 0.09,
    ears: "flop", earSize: 0.8, tail: "stub", tailLen: 0.16, tailW: 0.2, run: "transverse",
    gaits: { walk: { dur: 0.85, a: 0.28, duty: 0.66 }, trot: { dur: 0.5, a: 0.32, duty: 0.44 }, run: { dur: 0.42, a: 0.38, duty: 0.32 } },
    markings: [], nose: "#2a201e", wool: true,
  },
  mouse: {
    R: 24, leg: 0.38, len: 1.8, rib: 1.1, pelvis: 0.82, tuck: 0.1, withers: 0, croup: -0.12, arch: 0.08,
    neck: [0.1, 40, 0.7, 0.66], head: { r: 0.46, aspect: 1.1, muzzle: "mouse", mlen: 0.42, mh: 0.26, eye: 0.38 },
    fw: [0.26, 0.15, 0.11], hw: [0.56, 0.19, 0.12], wrist: 0.2, hock: 0.3, foot: "paw", footLen: 0.34, footH: 0.14, hindFoot: 1.6,
    ears: "round", earSize: 1.5, tail: "long", tailLen: 3.0, tailW: 0.08, run: "bound",
    gaits: { walk: { dur: 0.5, a: 0.3, duty: 0.62 }, trot: { dur: 0.34, a: 0.34, duty: 0.42 }, run: { dur: 0.26, a: 0.42, duty: 0.3 } },
    markings: ["belly"], nose: "#e58a9a", whiskers: true, teeth: "buck",
  },
  dragon: {
    R: 96, leg: 0.8, len: 2.2, rib: 1.2, pelvis: 0.76, tuck: 0.24, withers: 0.05, croup: 0.02,
    neck: [0.9, 48, 0.5, 0.34], head: { r: 0.35, aspect: 1.1, muzzle: "dragon", mlen: 0.42, mh: 0.32, eye: 0.34 },
    fw: [0.32, 0.18, 0.14], hw: [0.68, 0.24, 0.16], wrist: 0.22, hock: 0.34, foot: "claw", footLen: 0.38, footH: 0.14,
    ears: "fin", earSize: 1, tail: "spade", tailLen: 1.9, tailW: 0.28, run: "rotary",
    gaits: { walk: { dur: 1, a: 0.3, duty: 0.66 }, trot: { dur: 0.6, a: 0.34, duty: 0.42 }, run: { dur: 0.48, a: 0.4, duty: 0.3 } },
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

const unit = (v: P): P => mul(v, 1 / (len(v) || 1));
const fmt = (p: P) => `${rr(p[0])} ${rr(p[1])}`;
/** A point skinned to bones: its rest position and its weights per bone. */
type SP = { p: P; w: Record<string, number> };
const W1 = (bone: string) => ({ [bone]: 1 });
const W2 = (a: string, b: string, t: number) => ({ [a]: 1 - t, [b]: t });

/**
 * A closed (or open) smooth outline through skinned points (Catmull-Rom as cubics), as a `skinned`
 * part: each point keeps its own weights, the control points take the weights of the point they
 * leave from or arrive at.
 */
function skinPath(pts: SP[], closed = true, tension = 1): { path: string; bones: string[]; weights: number[][] } {
  const n = pts.length;
  const bones = [...new Set(pts.flatMap((q) => Object.keys(q.w)))];
  const row = (w: Record<string, number>) => bones.map((b) => rr(w[b] ?? 0));
  const P0 = (i: number) => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))].p;
  let d = `M${fmt(pts[0].p)}`;
  const weights: number[][] = [row(pts[0].w)];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = P0(i - 1), p1 = P0(i), p2 = P0(i + 1), p3 = P0(i + 2);
    const c1 = add(p1, mul(sub(p2, p0), tension / 6)), c2 = sub(p2, mul(sub(p3, p1), tension / 6));
    d += ` C${fmt(c1)} ${fmt(c2)} ${fmt(p2)}`;
    const wa = pts[i].w, wb = pts[closed ? (i + 1) % n : i + 1].w;
    weights.push(row(wa), row(wb), row(wb));
  }
  return { path: closed ? d + " Z" : d, bones, weights };
}

/** Where a closed Catmull-Rom outline through `pts` crosses the vertical at `x` (the top or bottom crossing). */
function lineY(pts: P[], x: number, top: boolean): number {
  let best: number | undefined;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < 24; k++) {
      const t = k / 24, t2 = (k + 1) / 24;
      const cr = (u: number): P => {
        const u2 = u * u, u3 = u2 * u;
        return [0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * u + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * u2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * u3)) as P;
      };
      const a = cr(t), b = cr(t2);
      if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) {
        const y = a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
        if (best === undefined || (top ? y < best : y > best)) best = y;
      }
    }
  }
  return best ?? 0;
}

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
  const W = CRITTER_LINE;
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
  const E: P = [xFore - 0.13 * R, yc + 0.04 * R];
  // The IK root: the shoulder blade near the withers, forward of the elbow so the leg has room to reach.
  const Q: P = [xFore + 0.12 * R, yt + 0.26 * R];
  const S: P = [xf - 0.18 * R, yt + 0.56 * R]; // the point of the shoulder (drawn, fixed in the upper bone)
  // Front toe: where the foot rolls.
  const toeF: P = plantFore ? [Wr[0] + footLen, 0] : hoofed ? [Wr[0] + footLen * 0.75, 0] : [Wr[0] + footLen * 0.7, 0];
  // Hind: hip joint in the pelvis, hock back, ankle under it (plumb from the buttock), stifle forward.
  const J: P = [Cp[0] + prx * 0.12, Cp[1] + Pm * 0.1];
  const hindH = -J[1];
  const ankleH = plantHind ? footH * 0.6 : hoofed ? Math.max(footH * 1.6, hindH * 0.1) : footH * 0.75;
  const hockH = Math.max(sp.hock * hindH, ankleH + 1);
  const H: P = plantHind ? [xb + prx * 0.25, -hockH] : [xb + prx * (sp.hockAt ?? 0.05), -hockH];
  const hindFoot = footLen * (sp.hindFoot ?? 1) * (plantHind ? 1.5 : 1);
  const A: P = plantHind ? [H[0] + hindFoot * 0.62, -ankleH] : [H[0] + (hockH - ankleH) * (sp.cannon ?? (hoofed ? 0.06 : 0.2)), -ankleH];
  const toeH: P = plantHind ? [A[0] + hindFoot * 0.45, 0] : hoofed ? [A[0] + footLen * 0.55, 0] : [A[0] + hindFoot * 0.92, 0];
  const Lf1 = len(sub(E, Q)), Lf2 = len(sub(Wr, E));
  const Lh1 = len(sub(H, J)), Lh2 = len(sub(A, H));
  // The stifle: forward of the hip→hock line, at about the belly line.
  const uJH = unit(sub(H, J)), fwdJH: P = [-uJH[1], uJH[0]]; // perpendicular, pointing forward
  const fwdSign = fwdJH[0] < 0 ? -1 : 1;
  const nJH: P = mul(fwdJH, fwdSign);
  const K: P = add(lerp(J, H, plantHind ? 0.5 : 0.48), mul(nJH, Lh1 * (plantHind ? 0.42 : 0.3)));

  // ---------------------------------------------------------------- spine, back and belly lines
  const pivot: P = [lerp(Cp, Cr, 0.5)[0], yt + R * 0.42];
  const withersP: P = [Cr[0] + 0.14 * R, yt - sp.withers * R];
  const humpP: P | undefined = sp.hump ? [Cr[0] + 0.05 * R, yt - (sp.withers + sp.hump) * R] : undefined;
  const flankY = yc - sp.tuck * R;
  const loinY = Math.min(pelvisTop, yt) + 0.02 * R + (sp.hump ? 0.04 * R : 0) - (sp.arch ?? 0) * R;
  // Keep the back line running forwards even on a compact body whose pelvis overlaps the ribcage.
  const croupX = Cp[0] + prx * 0.25, loinX = Math.max(lerp(Cp, Cr, 0.5)[0], croupX + 0.2 * R);
  const back: SP[] = [
    { p: [xb + prx * 0.42, pelvisTop + Pm * 0.1], w: W1("hips") }, // tail root
    { p: [croupX, pelvisTop - 0.01 * R], w: W1("hips") }, // croup
    { p: [loinX, Math.min(pelvisTop, yt) + 0.02 * R + (sp.hump ? 0.04 * R : 0) - (sp.arch ?? 0) * R], w: W2("hips", "body", 0.5) }, // loin
    // An arched back (rabbit, mouse, cat) runs on from the loin in one curve; the others dip behind the withers.
    ...(sp.arch
      ? [{ p: [Math.max(Cr[0] - 0.2 * R, loinX + 0.2 * R), Math.max(lerp([0, loinY], [0, yt + 0.12 * R], 0.45)[1], loinY + 0.08 * R)] as P, w: W1("body") }]
      : [{ p: [Math.max(Cr[0] - 0.32 * R, loinX + 0.15 * R), yt + 0.04 * R] as P, w: W1("body") }, { p: humpP ?? withersP, w: W1("body") }]),
    { p: [xf - 0.2 * R, yt + (humpP ? 0.04 : 0.16) * R], w: W1("body") }, // neck base
  ];
  const torsoPts: SP[] = [
    { p: [xf, yc - 0.44 * R], w: W1("body") }, // the chest's prow
    { p: [xf - 0.12 * R, yc - 0.1 * R], w: W1("body") },
    { p: [Cr[0] + 0.08 * R, yc + hang * 0.4], w: W1("body") }, // the deep chest behind the elbow
    { p: [lerp(Cr, Cp, 0.45)[0], lerp([0, yc + hang], [0, flankY], 0.45)[1] + hang * 0.5], w: W2("body", "hips", 0.45) }, // belly
    { p: [Cp[0] + prx * 0.85, flankY], w: W1("hips") }, // the flank: the tuck-up in front of the stifle
    { p: [Cp[0] + prx * 0.1, Cp[1] + Pm * 0.46], w: W1("hips") },
    { p: [xb, Cp[1] + Pm * 0.08], w: W1("hips") }, // the buttock
    ...back,
  ];
  const torsoOutline = torsoPts.map((q) => q.p);
  const backY = (x: number) => lineY(torsoOutline, x, true);
  const bellyY = (x: number) => lineY(torsoOutline, x, false);

  // ---------------------------------------------------------------- neck and head
  const [nl, na, nwb, nwt] = [sp.neck[0] * R0, sp.neck[1], sp.neck[2] * wk, sp.neck[3] * wk];
  const N0: P = [xf - 0.3 * R, yt + 0.34 * R];
  const nu: P = [Math.cos((na * Math.PI) / 180), -Math.sin((na * Math.PI) / 180)];
  const N1: P = add(N0, mul(nu, nl + 0.3 * R));
  const hr = sp.head.r * R0, hry = hr / sp.head.aspect;
  const hc: P = add(N1, [hr * 0.42, -hry * 0.18]);
  const mlen = sp.head.mlen * R0 * (look.muzzle ?? 1), mh = sp.head.mh * R0;
  const mx0 = hc[0] + hr * 0.3, mx1 = mx0 + mlen + hr * 0.45;
  const myb = hc[1] + hry * 0.62, myt = myb - mh;
  const snout: P = [mx1, myt + mh * 0.4];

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
    coat, coatFar: shade(coat, 0.84), coat2: c2, coat2Far: shade(c2, 0.86), coat3: c3, coat3Far: shade(c3, 0.86),
    nose, earInner: look.earInner ?? mix(coat, "#f2a0ac", 0.6), mouth: "#5a2028", tongue: "#e86a7a", teeth: "#ffffff",
    hoof, hoofFar: shade(hoof, 0.82), mane, maneFar: shade(mane, 0.85), white: "#ffffff",
    ...(look.collar ? { collar: look.collar, tag: "#f2c94c" } : {}),
    ...(wingColor ? { wing: wingColor, wingFar: shade(wingColor, 0.82), wingBone: shade(coat, 0.8) } : {}),
    ...(hornColor ? { horn: hornColor } : {}),
  };
  const muzzleFill = marks.has("muzzle") ? "palette(coat2)" : "palette(coat)";

  // ---------------------------------------------------------------- skeleton
  const off = (p: P, dx: number, dy = 0): P => [p[0] + dx, p[1] + dy];
  // The far legs stand a little behind and above the near ones in the picture (a hint of depth).
  const farDx = -0.05 * R, farDy = -0.015 * R;
  // Standing, the far feet are staggered (the hind one forward, the front one back) so a pair reads as two.
  const farHind = 0.24 * R, farFore = -0.2 * R;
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
  const footBone = (id: string, parent: string, at: P, tip: P) => ({ id, parent, from: at, to: tip, inheritRotation: false });
  const nTail = sp.tail === "stub" || sp.tail === "pompom" ? 1 : sp.tail === "curl" ? 4 : 3;
  const tailKind = look.tail ?? sp.tail;
  const earKind = look.ears ?? sp.ears;
  const tail0: P = back[0].p;
  const tailDir = tailKind === "hair" ? 118 : tailKind === "long" ? -158 : tailKind === "spade" ? 158 : tailKind === "thin" ? -150 : tailKind === "bushy" ? 145 : tailKind === "curl" ? -160 : -165;
  const tl = (sp.tailLen * R0) / nTail;
  const tailPts: P[] = [add(tail0, [prx * 0.12, prx * 0.06])];
  for (let i = 0; i < nTail; i++) {
    const curl = tailKind === "curl" ? i * 85 : tailKind === "long" ? i * 30 : tailKind === "thin" ? i * 26 : tailKind === "spade" ? -i * 16 : tailKind === "hair" ? -i * 4 : tailKind === "bushy" ? -i * 16 : 0;
    const a = ((tailDir + curl) * Math.PI) / 180;
    tailPts.push(add(tailPts[i], [Math.cos(a) * tl, Math.sin(a) * tl]));
  }
  const earNearBase: P = earKind === "floppy" ? add(hc, [-hr * 0.3, -hry * 0.66]) : earKind === "flop" ? add(hc, [hr * 0.02, -hry * 0.84]) : add(hc, [-hr * 0.22, -hry * 0.8]);
  const earFarBase: P = add(earNearBase, [hr * 0.42, -hry * 0.06]);
  const earLen = hr * sp.earSize * (earKind === "long" ? 1.7 : earKind === "tall" ? 1.05 : earKind === "floppy" ? 1.15 : earKind === "round" ? 0.42 : earKind === "horse" ? 0.8 : earKind === "flop" ? 0.85 : earKind === "fin" ? 0.7 : 0.82);
  const earDir = earKind === "floppy" ? 104 : earKind === "flop" ? -20 : earKind === "long" ? -100 : -95;
  const earTip = (b: P, lean: number): P => add(b, [Math.cos(((earDir + lean) * Math.PI) / 180) * earLen, Math.sin(((earDir + lean) * Math.PI) / 180) * earLen]);
  const wingRoot: P = [Cr[0] + 0.05 * R, yt + 0.1 * R];
  const skeleton: Record<string, unknown>[] = [
    { id: "root" },
    { id: "ground", from: [0, 0] },
    { id: "hips", parent: "root", from: pivot, to: J, mass: 3 },
    { id: "body", parent: "hips", from: pivot, to: Q, mass: 3 },
    { id: "neck", parent: "body", from: N0, to: N1, mass: 1.5 },
    { id: "head", parent: "neck", from: N1, to: snout, mass: 1.2, limits: { rotation: [-40, 40] } },
    { id: "pupils", parent: "head", from: add(hc, [hr * 0.5, -hry * 0.1]) },
    { id: "earF", parent: "head", from: earNearBase, to: earTip(earNearBase, earKind === "floppy" ? 10 : -12), mass: 0.3 },
    { id: "earB", parent: "head", from: earFarBase, to: earTip(earFarBase, earKind === "floppy" ? -25 : 12), mass: 0.3 },
    ...tailPts.slice(0, -1).map((p, i) => ({ id: `tail${i + 1}`, parent: i ? `tail${i}` : "hips", from: p, to: tailPts[i + 1], mass: 0.3 })),
    // Legs: far first.
    { id: "legB1", parent: "hips", from: farJ.J, to: farJ.H, mass: 0.8 },
    { id: "legB2", parent: "legB1", from: farJ.H, to: farJ.A, mass: 0.5 },
    footBone("footB", "legB2", farJ.A, farJ.toeH),
    { id: "armB1", parent: "body", from: farJ.Q, to: farJ.E, mass: 0.6 },
    { id: "armB2", parent: "armB1", from: farJ.E, to: farJ.Wr, mass: 0.5 },
    footBone("handB", "armB2", farJ.Wr, farJ.toeF),
    { id: "legF1", parent: "hips", from: J, to: H, mass: 0.8 },
    { id: "legF2", parent: "legF1", from: H, to: A, mass: 0.5 },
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
  const st = (fill: string, w = W) => ({ fill, stroke: "palette(ink)", strokeWidth: rr(w) });
  const inkStyle = { fill: "palette(ink)", stroke: "palette(ink)", strokeWidth: rr(W * 2), attrs: { "stroke-linejoin": "round" } };
  const skinned = (id: string, pts: SP[], style: Record<string, unknown>, closed = true) => {
    const s = skinPath(pts, closed);
    return { id, type: "skinned", path: s.path, bones: s.bones, weights: s.weights, ...style };
  };
  art.shadow = ellipse([lerp([xb, 0], [xf, 0], 0.5)[0] + R * 0.1, 0], L * 0.5 + R * 0.35, Math.max(3, R * 0.09), `fill="#000000" opacity="0.16"`);
  parts.push({ id: "shadow", type: "rigid", bone: "ground", art: "shadow" });

  // Legs: outlines skinned to their bones (the foot rolls with its own bone).
  const legOutline = (side: "F" | "B", jt: typeof nearJ) => {
    const { Q, S, E, Wr, toeF, J, K, H, A, toeH } = jt;
    const o = (p: P): P => p;
    const a1 = `arm${side}1`, a2 = `arm${side}2`, h = `hand${side}`;
    const l1 = `leg${side}1`, l2 = `leg${side}2`, f = `foot${side}`;
    // Front leg, down the front edge and up the back.
    const upper = fwk[0], fore = fwk[1], wr = fwk[2];
    const footF: SP[] = plantFore
      ? [
        { p: [Wr[0] + wr * 0.5, Wr[1] + wr * 0.1], w: W2(a2, h, 0.7) },
        { p: [toeF[0] - footLen * 0.2, -footH * 0.95], w: W1(h) },
        { p: [toeF[0], -footH * 0.4], w: W1(h) },
        { p: [toeF[0] - footLen * 0.1, 0], w: W1(h) },
        { p: [Wr[0] - wr * 0.6, 0], w: W1(h) },
        { p: [Wr[0] - wr * 0.62, Wr[1] * 0.6], w: W2(a2, h, 0.7) },
      ]
      : hoofed
        ? [
          { p: [Wr[0] + wr * 0.5, Wr[1]], w: W2(a2, h, 0.6) },
          { p: [Wr[0] + wr * 0.5, -footH * 1.9], w: W1(h) }, // fetlock front
          { p: [toeF[0] - footLen * 0.28, -footH * 0.98], w: W1(h) }, // coronet front
          { p: [Wr[0] - wr * 0.25, -footH * 0.98], w: W1(h) }, // coronet back
          { p: [Wr[0] - wr * 0.62, -footH * 1.7], w: W1(h) }, // fetlock (the bump behind)
          { p: [Wr[0] - wr * 0.5, Wr[1]], w: W2(a2, h, 0.6) },
        ]
        : [
          { p: [Wr[0] + wr * 0.5, Wr[1]], w: W2(a2, h, 0.6) },
          { p: [toeF[0] - footLen * 0.45, -footH * 1.05], w: W1(h) },
          { p: [toeF[0] + footLen * 0.02, -footH * 0.42], w: W1(h) },
          { p: [toeF[0] - footLen * 0.12, 0], w: W1(h) },
          { p: [Wr[0] - wr * 0.5, -footH * 0.05], w: W1(h) },
          { p: [Wr[0] - wr * 0.58, Wr[1] * 0.75], w: W2(a2, h, 0.7) },
        ];
    const fore_: SP[] = [
      { p: add(Q, [0.24 * R, -0.06 * R]), w: W1(a1) },
      { p: add(S, [0.03 * R, 0]), w: W1(a1) }, // the point of the shoulder
      { p: add(E, [upper * 0.85, -0.12 * R]), w: W2(a1, a2, 0.3) },
      { p: add(lerp(E, Wr, 0.35), [fore * 0.5, 0]), w: W1(a2) },
      ...footF,
      { p: add(lerp(E, Wr, 0.45), [-fore * 0.5, 0]), w: W1(a2) },
      { p: add(E, [-upper * 0.62, 0.02 * R]), w: W2(a1, a2, 0.25) }, // the elbow, pointing back
      { p: add(E, [-upper * 0.55, -0.3 * R]), w: W1(a1) },
      { p: add(Q, [-0.18 * R, 0.08 * R]), w: W1(a1) },
    ].map((q) => ({ ...q, p: o(q.p) }));
    // Hind leg: the lightning bolt.
    const thigh = hwk[0], gaskin = hwk[1], can = hwk[2];
    const uHA = unit(sub(A, H)), nHA: P = [-uHA[1], uHA[0]]; // perpendicular (pointing back for a cannon going down)
    const backHA: P = nHA[0] < 0 ? nHA : mul(nHA, -1);
    const fwdHA: P = mul(backHA, -1);
    const footH_: SP[] = plantHind
      ? [
        { p: add(A, [0, -can * 0.55]), w: W2(l2, f, 0.5) },
        { p: [toeH[0] - hindFoot * 0.1, -footH * 1.0], w: W1(f) },
        { p: [toeH[0] + hindFoot * 0.05, -footH * 0.4], w: W1(f) },
        { p: [toeH[0] - hindFoot * 0.05, 0], w: W1(f) },
        { p: [A[0], 0], w: W2(l2, f, 0.4) },
        { p: [H[0] - can * 0.15, 0], w: W1(l2) }, // the heel on the ground
      ]
      : hoofed
        ? [
          { p: add(A, mul(fwdHA, can * 0.5)), w: W2(l2, f, 0.5) },
          { p: [toeH[0] - footLen * 0.3, -footH * 0.98], w: W1(f) },
          { p: [A[0] - can * 0.25, -footH * 0.98], w: W1(f) },
          { p: add(A, mul(backHA, can * 0.62)), w: W2(l2, f, 0.5) },
        ]
        : [
          { p: add(A, mul(fwdHA, can * 0.5)), w: W2(l2, f, 0.5) },
          { p: [toeH[0] - hindFoot * 0.4, -footH * 1.05], w: W1(f) },
          { p: [toeH[0] + hindFoot * 0.02, -footH * 0.42], w: W1(f) },
          { p: [toeH[0] - hindFoot * 0.1, 0], w: W1(f) },
          { p: [A[0] - can * 0.4, -footH * 0.08], w: W2(l2, f, 0.6) },
        ];
    const hind_: SP[] = plantHind
      ? [
        { p: add(J, [thigh * 0.5, -thigh * 0.55]), w: W1(l1) },
        { p: add(K, mul(nJH, thigh * 0.18)), w: W1(l1) }, // the stifle, forward
        { p: add(lerp(K, A, 0.55), [0, -can * 0.2]), w: W2(l1, l2, 0.6) },
        ...footH_,
        { p: add(H, [-gaskin * 0.6, -gaskin * 0.4]), w: W2(l1, l2, 0.3) },
        { p: add(lerp(H, J, 0.5), mul(nJH, -thigh * 0.36)), w: W1(l1) },
        { p: add(J, [-thigh * 0.55, -thigh * 0.35]), w: W1(l1) },
      ]
      : [
        { p: add(J, [thigh * 0.62, -thigh * 0.5]), w: W1(l1) },
        { p: add(K, mul(nJH, thigh * 0.16)), w: W1(l1) }, // the stifle, forward
        { p: add(lerp(K, H, 0.55), mul(nJH, gaskin * 0.75)), w: W1(l1) },
        { p: add(H, mul(fwdHA, gaskin * 0.48)), w: W2(l1, l2, 0.55) }, // the hock's front
        { p: add(lerp(H, A, 0.5), mul(fwdHA, can * 0.5)), w: W1(l2) }, // the cannon, straight in front
        ...footH_,
        { p: add(lerp(H, A, 0.45), mul(backHA, can * 0.5)), w: W1(l2) },
        { p: add(H, mul(backHA, gaskin * 0.72)), w: W2(l1, l2, 0.5) }, // the hock's point: a heel
        { p: add(lerp(H, J, 0.28), mul(nJH, -gaskin * 0.62)), w: W1(l1) }, // the gaskin, curving in under the buttock
        { p: add(lerp(H, J, 0.62), mul(nJH, -thigh * 0.3)), w: W1(l1) }, // the back of the thigh
        { p: add(J, [-thigh * 0.5, -thigh * 0.45]), w: W1(l1) },
      ];
    return { fore: fore_, hind: hind_.map((q) => ({ ...q, p: o(q.p) })) };
  };
  const socks = marks.has("socks");
  // The lower leg (wrist or hock down) as a patch for socks.
  const sockOf = (pts: SP[], top: number) => pts.filter((q) => q.p[1] > top);
  const farL = legOutline("B", farJ), nearL = legOutline("F", nearJ);
  const toeLines = (side: "F" | "B", fore: boolean) => {
    const far = side === "B";
    const bone = fore ? `hand${side}` : `foot${side}`;
    const jt = far ? farJ : nearJ;
    const toe = fore ? jt.toeF : jt.toeH;
    const fl = fore ? footLen : hindFoot;
    const t = (p: P): P => p;
    const { Wr, A, toeF, toeH } = jt;
    let a = "";
    if (sp.foot === "hoof" || sp.foot === "trotter") {
      const top = -footH, x0 = fore ? toeF[0] - footLen * 0.28 : toeH[0] - footLen * 0.3;
      const x1 = fore ? Wr[0] - fwk[2] * 0.25 : A[0] - hwk[2] * 0.25;
      const d = `M${fmt(t([x0, top]))} L${fmt(t([x1, top]))} L${fmt(t([x1 - footH * 0.1, 0]))} L${fmt(t([toe[0] + footH * 0.12, 0]))} Z`;
      a += pathEl(d, `fill="palette(${far ? "hoofFar" : "hoof"})" ${ink()}`);
      if (sp.foot === "trotter") a += pathEl(`M${fmt(t([lerp([x0, 0], [toe[0], 0], 0.45)[0], top * 0.6]))} L${fmt(t([lerp([x0, 0], [toe[0], 0], 0.5)[0], 0]))}`, `fill="none" ${ink(W * 0.8)}`);
    } else if (sp.foot === "claw") {
      a += [0, 1, 2].map((i) => pathEl(`M${fmt(t([toe[0] - fl * (0.05 + i * 0.16), -footH * 0.25]))} l${rr(fl * 0.14)} ${rr(footH * 0.3)}`, `fill="none" stroke="palette(hoof)" stroke-width="${rr(W * 1.1)}" stroke-linecap="round"`)).join("");
    } else if (sp.foot === "plantigrade") {
      a += [0, 1, 2].map((i) => pathEl(`M${fmt(t([toe[0] - fl * (0.02 + i * 0.12), -footH * 0.3]))} l${rr(fl * 0.09)} ${rr(footH * 0.28)}`, `fill="none" stroke="palette(hoof)" stroke-width="${rr(W * 1.1)}" stroke-linecap="round"`)).join("");
    } else {
      a += [0.16, 0.36].map((f) => pathEl(`M${fmt(t([toe[0] - fl * f, -footH * 0.62]))} l${rr(fl * 0.03)} ${rr(footH * 0.42)}`, `fill="none" ${ink(W * 0.7)}`)).join("");
    }
    art[`toes${fore ? "F" : "H"}${side}`] = a;
    return { id: `toes${fore ? "F" : "H"}${side}`, type: "rigid", bone, art: `toes${fore ? "F" : "H"}${side}` };
  };
  const coatOf = (far: boolean) => `palette(coat${far ? "Far" : ""})`;
  const legParts = (side: "F" | "B") => {
    const far = side === "B";
    const L_ = far ? farL : nearL;
    const fill = coatOf(far), sockFill = `palette(coat3${far ? "Far" : ""})`;
    const sockF = socks ? [skinned(`sockF${side}`, [...sockOf(L_.fore, Wr[1] - 0.06 * R)], { fill: sockFill })] : [];
    const sockH = socks ? [skinned(`sockH${side}`, [...sockOf(L_.hind, -hockH * 0.75)], { fill: sockFill })] : [];
    return {
      ink: [skinned(`legLow${side}Ink`, L_.hind, inkStyle), skinned(`legFront${side}Ink`, L_.fore, inkStyle)],
      fill: [skinned(`legLow${side}`, L_.hind, { fill }), skinned(`legFront${side}`, L_.fore, { fill }), ...sockH, ...sockF],
      feet: [toeLines(side, false), toeLines(side, true)],
    };
  };
  const farLegs = legParts("B"), nearLegs = legParts("F");
  // Far legs: whole, behind the body.
  parts.push(...farLegs.ink, ...farLegs.fill, ...farLegs.feet);

  // The far wing.
  const wingArt = (root: P, fill: string, far: boolean) => {
    const w = 1.6 * R, h = 1.1 * R;
    const tip = add(root, [-w * 0.28, -h]);
    const pts: P[] = [root, add(root, [w * 0.12, -h * 0.55]), tip, add(root, [-w * 0.55, -h * 0.72]), add(root, [-w * 0.5, -h * 0.32]), add(root, [-w * 0.72, -h * 0.28]), add(root, [-w * 0.42, -h * 0.02])];
    let d = `M${fmt(pts[0])}`;
    d += ` Q${rr(pts[1][0])} ${rr(pts[1][1] - h * 0.2)} ${fmt(tip)}`;
    d += ` Q${rr(tip[0] - w * 0.12)} ${rr(tip[1] + h * 0.2)} ${fmt(pts[3])}`;
    d += ` Q${rr(pts[3][0] + w * 0.02)} ${rr(pts[3][1] + h * 0.22)} ${fmt(pts[4])}`;
    d += ` Q${rr(pts[4][0] - w * 0.12)} ${rr(pts[4][1] + h * 0.02)} ${fmt(pts[5])}`;
    d += ` Q${rr(pts[5][0] + w * 0.12)} ${rr(pts[5][1] + h * 0.24)} ${fmt(pts[6])} Z`;
    const bones = [tip, pts[3], pts[5]].map((q) => pathEl(`M${fmt(root)} L${fmt(q)}`, `fill="none" stroke="palette(wingBone)" stroke-width="${rr(W * 1.2)}" stroke-linecap="round"`)).join("");
    return pathEl(d, `fill="${fill}" ${ink()}`) + (far ? "" : bones);
  };
  if (wingColor) {
    art.wingB = wingArt(off(wingRoot, 0.1 * R), "palette(wingFar)", true);
    parts.push({ id: "wingB", type: "rigid", bone: "wingB", art: "wingB" });
  }

  // Tail (behind the body).
  const tailBones = tailPts.slice(0, -1).map((_, i) => `tail${i + 1}`);
  const tw = sp.tailW * R0;
  if (tailKind === "stub" || tailKind === "pompom") {
    art.tail = outlined([circle(lerp(tailPts[0], tailPts[1], 0.5), tw * (tailKind === "pompom" ? 1 : 0.8))], tailKind === "pompom" ? (marks.has("tailTip") ? "palette(coat2)" : "palette(white)") : "palette(coat)");
    parts.push({ id: "tail", type: "rigid", bone: "tail1", art: "tail" });
  } else if (tailKind === "bushy") {
    parts.push({ id: "tail", type: "hose", bones: tailBones, width: [tw * 0.3, tw * 0.85, tw, tw * 0.55], ...st("palette(coat)") });
    if (marks.has("tailTip")) parts.push({ id: "tailTip", type: "hose", bones: [tailBones[tailBones.length - 1]], width: [tw * 0.72, tw * 0.5], ...st("palette(coat2)") });
  } else if (tailKind === "hair") {
    parts.push({ id: "tail", type: "hose", bones: tailBones, width: [tw * 0.45, tw * 0.9, tw * 0.85, tw * 0.4], ...st("palette(mane)") });
  } else {
    parts.push({ id: "tail", type: "hose", bones: tailBones, width: tailKind === "spade" ? [tw, tw * 0.55, tw * 0.3, tw * 0.18] : tailKind === "curl" ? [tw, tw, tw, tw, tw * 0.8] : [tw, tw * 0.85, tw * 0.68, tw * 0.45], ...st("palette(coat)") });
    if (tailKind === "spade") {
      const tip = tailPts[tailPts.length - 1], prev = tailPts[tailPts.length - 2];
      const u = unit(sub(tip, prev)), nrm: P = [-u[1], u[0]];
      const q = 0.17 * R0;
      art.spade = outlined([pathEl(`M${fmt(sub(tip, mul(u, q * 0.3)))} L${fmt(add(tip, mul(nrm, q)))} L${fmt(add(tip, mul(u, q * 1.4)))} L${fmt(sub(tip, mul(nrm, q)))} Z`)], "palette(coat2)");
      parts.push({ id: "tailSpade", type: "rigid", bone: tailBones[tailBones.length - 1], art: "spade" });
    }
    if (marks.has("tailTip") && tailKind !== "spade") parts.push({ id: "tailTip", type: "hose", bones: [tailBones[tailBones.length - 1]], width: [tw * 0.6, tw * 0.45], ...st("palette(coat2)") });
  }

  // Spikes along the back (behind the body: their bases hide under it).
  if (sp.spikes) {
    const spikes = (from: number, to: number, n: number) => {
      let d = "";
      for (let i = 0; i < n; i++) {
        const x = from + ((to - from) * (i + 0.5)) / n;
        const y = backY(x) + 0.06 * R, h = 0.2 * R * (1 - Math.abs(i - (n - 1) / 2) * 0.1);
        d += `M${rr(x - 0.1 * R)} ${rr(y)} L${rr(x - 0.03 * R)} ${rr(y - h)} L${rr(x + 0.09 * R)} ${rr(y)} Z`;
      }
      return pathEl(d, `fill="palette(coat2)" ${ink()}`);
    };
    art.spikesHips = spikes(xb + prx * 0.5, pivot[0], 3);
    art.spikesBody = spikes(pivot[0], xf - 0.25 * R, 3);
    parts.push({ id: "spikesHips", type: "rigid", bone: "hips", art: "spikesHips" }, { id: "spikesBody", type: "rigid", bone: "body", art: "spikesBody" });
  }

  // The neck: a tapered tube from the top-front of the ribcage to behind the head.
  const nn: P = [nu[1], -nu[0]]; // the neck's top side (up-back)
  const nnD: P = mul(nn, -1);
  // Behind the neck base the neck's top never rises above the back line (short necks: rabbit, hog, mouse).
  const underBack = (q: P): P => (q[0] < xf - 0.25 * R ? [q[0], Math.max(q[1], backY(q[0]) + 0.03 * R)] : q);
  const neckPts: SP[] = [
    { p: [withersP[0] - 0.05 * R, backY(withersP[0] - 0.05 * R) + 0.14 * R], w: W1("body") },
    { p: underBack(add(add(N0, mul(nu, 0.22 * R)), mul(nn, nwb * 0.56))), w: W2("body", "neck", 0.4) },
    { p: underBack(add(lerp(add(N0, mul(nu, 0.3 * R)), N1, 0.55), mul(nn, lerp([nwb, 0], [nwt, 0], 0.55)[0] * 0.5 * (look.species === "horse" ? 1.08 : 1)))), w: W1("neck") },
    { p: add(N1, add(mul(nn, nwt * 0.55), mul(nu, -nwt * 0.1))), w: W2("neck", "head", 0.3) }, // the nape
    { p: add(N1, add(mul(nnD, nwt * 0.5), mul(nu, nwt * 0.15))), w: W2("neck", "head", 0.3) }, // the throat
    { p: add(lerp(add(N0, mul(nu, 0.3 * R)), N1, 0.4), mul(nnD, lerp([nwb, 0], [nwt, 0], 0.4)[0] * 0.5)), w: W1("neck") },
    { p: [xf + 0.02 * R, yc - 0.56 * R], w: W2("body", "neck", 0.2) }, // into the chest's prow
    { p: [xf - 0.4 * R, yc - 0.5 * R], w: W1("body") },
  ];
  // The body: one silhouette of the torso, the neck and the near legs (strokes under the fills).
  parts.push(skinned("neckInk", neckPts, inkStyle), skinned("torsoInk", torsoPts, inkStyle));
  parts.push(...nearLegs.ink, ...nearLegs.fill, ...nearLegs.feet);
  parts.push(skinned("torso", torsoPts, { fill: "palette(coat)" }), skinned("neckShape", neckPts, { fill: "palette(coat)" }));
  // Form lines: the thigh's front (the stifle up into the flank) and the elbow up the upper arm.
  const haunchPts: SP[] = plantHind
    ? [75, 35, 0, -40, -80, -115].map((deg) => ({ p: add(lerp(J, K, 0.35), mul([Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)], hwk[0] * 0.6)), w: W1("legF1") }))
    : [{ p: add(K, mul(nJH, hwk[0] * 0.1)), w: W1("legF1") }, { p: add(lerp(K, J, 0.5), mul(nJH, hwk[0] * 0.42)), w: W1("legF1") }, { p: add(J, [hwk[0] * 0.12, -hwk[0] * 0.48]), w: W1("legF1") }, { p: add(J, [-hwk[0] * 0.18, -hwk[0] * 0.6]), w: W1("legF1") }];
  const elbowPts: SP[] = [{ p: add(E, [-fwk[0] * 0.55, -0.02 * R]), w: W2("armF1", "armF2", 0.2) }, { p: add(E, [-fwk[0] * 0.45, -0.22 * R]), w: W1("armF1") }, { p: add(E, [-fwk[0] * 0.15, -0.36 * R]), w: W1("armF1") }];
  if (!sp.wool) {
    parts.push(skinned("haunch", haunchPts, { fill: "none", stroke: "palette(ink)", strokeWidth: rr(W), attrs: { "stroke-linecap": "round" } }, false));
    parts.push(skinned("elbow", elbowPts, { fill: "none", stroke: "palette(ink)", strokeWidth: rr(W * 0.9), attrs: { "stroke-linecap": "round" } }, false));
  }
  // Markings.
  if (marks.has("belly")) {
    const by = (x: number) => bellyY(x);
    const x0 = E[0] - fwk[0] * 0.8, x1 = Math.max(K[0] + hwk[0] * 0.35, Cp[0] + prx * 0.6);
    const bellyPts: SP[] = [
      { p: [x0, by(x0) - 0.02 * R], w: W1("body") },
      { p: [lerp([x0, 0], [x1, 0], 0.5)[0], by(lerp([x0, 0], [x1, 0], 0.5)[0]) - 0.02 * R], w: W2("body", "hips", 0.5) },
      { p: [x1, by(x1) - 0.02 * R], w: W1("hips") },
      { p: [x1 - 0.1 * R, by(x1) - 0.2 * R], w: W1("hips") },
      { p: [lerp([x0, 0], [x1, 0], 0.5)[0], by(lerp([x0, 0], [x1, 0], 0.5)[0]) - 0.24 * R], w: W2("body", "hips", 0.5) },
      { p: [x0 + 0.05 * R, by(x0) - 0.3 * R], w: W1("body") },
    ];
    parts.push(skinned("bellyMark", bellyPts, { fill: "palette(coat2)" }));
  }
  if (marks.has("chest")) {
    const chestPts: SP[] = [
      { p: [xf + 0.01 * R, yc - 0.48 * R], w: W1("body") },
      { p: [xf - 0.1 * R, yc - 0.12 * R], w: W1("body") },
      { p: [xf - 0.3 * R, yc - 0.08 * R], w: W1("body") },
      { p: [xf - 0.24 * R, yc - 0.45 * R], w: W1("body") },
      { p: add(lerp(add(N0, mul(nu, 0.3 * R)), N1, 0.35), mul(nnD, nwb * 0.15)), w: W1("neck") },
      { p: add(lerp(add(N0, mul(nu, 0.3 * R)), N1, 0.45), mul(nnD, nwb * 0.42)), w: W1("neck") },
    ];
    parts.push(skinned("chestMark", chestPts, { fill: "palette(coat2)" }));
  }
  if (marks.has("spots")) {
    const spots: [string, P, number, number][] = [["hips", [Cp[0] - prx * 0.1, Cp[1] - Pm * 0.12], Pm * 0.3, Pm * 0.22], ["body", [pivot[0] + 0.05 * R, yt + 0.4 * R], 0.24 * R, 0.18 * R], ["body", [Cr[0] + 0.05 * R, yt + 0.28 * R], 0.2 * R, 0.16 * R]];
    spots.forEach(([bone, c, a, b], i) => {
      art[`spot${i}`] = ellipse(c, a, b, `fill="palette(coat3)"`);
      parts.push({ id: `spot${i}`, type: "rigid", bone, art: `spot${i}` });
    });
  }
  if (marks.has("stripes")) {
    const stripe = (x: number) => {
      const top = backY(x) + 0.02 * R;
      return pathEl(`M${rr(x - 0.04 * R)} ${rr(top)} Q${rr(x + 0.06 * R)} ${rr(top + 0.18 * R)} ${rr(x - 0.02 * R)} ${rr(top + 0.36 * R)}`, `fill="none" stroke="palette(coat3)" stroke-width="${rr(0.07 * R)}" stroke-linecap="round"`);
    };
    const xs = (a: number, b: number) => [0.2, 0.5, 0.8].map((f) => a + (b - a) * f);
    art.stripesHips = xs(Cp[0] - prx * 0.3, pivot[0]).map(stripe).join("");
    art.stripesBody = xs(pivot[0] + 0.05 * R, Cr[0] + 0.25 * R).map(stripe).join("");
    parts.push({ id: "stripesHips", type: "rigid", bone: "hips", art: "stripesHips" }, { id: "stripesBody", type: "rigid", bone: "body", art: "stripesBody" });
  }
  if (sp.wool) {
    // Wool: a bumpy cloud over the ribcage and the pelvis (the head and legs stay smooth).
    const cloud = (c: P, rxw: number, ryw: number) => {
      const shapes: string[] = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        shapes.push(circle([c[0] + Math.cos(a) * rxw, c[1] + Math.sin(a) * ryw], Math.min(rxw, ryw) * 0.4));
      }
      shapes.push(ellipse(c, rxw, ryw));
      return outlined(shapes, "palette(mane)");
    };
    art.woolHips = cloud([Cp[0] + prx * 0.1, Cp[1] + Pm * 0.1], prx * 1.08, Pm * 0.56);
    art.woolBody = cloud([Cr[0] - 0.1 * R, Cr[1] + 0.08 * R], rx * 1.0, R * 0.54);
    parts.push({ id: "woolHips", type: "rigid", bone: "hips", art: "woolHips" }, { id: "woolBody", type: "rigid", bone: "body", art: "woolBody" });
  }
  if (look.collar) {
    const c = lerp(add(N0, mul(nu, 0.3 * R)), N1, 0.45), half = lerp([nwb, 0], [nwt, 0], 0.45)[0] * 0.56;
    const a = add(c, mul(nnD, half)), b = add(c, mul(nn, half * 1.02));
    art.collar = pathEl(`M${fmt(a)} L${fmt(b)}`, `fill="none" stroke="palette(ink)" stroke-width="${rr(0.11 * R0 + W * 2)}" stroke-linecap="round"`) +
      pathEl(`M${fmt(a)} L${fmt(b)}`, `fill="none" stroke="palette(collar)" stroke-width="${rr(0.11 * R0)}" stroke-linecap="round"`) +
      circle(add(a, mul(nnD, 0.08 * R0)), 0.075 * R0, `fill="palette(tag)" ${ink()}`);
    parts.push({ id: "collar", type: "rigid", bone: "neck", art: "collar" });
  }
  if (look.species === "horse" || look.mane) {
    // A mane along the crest of the neck, falling on the near side.
    const a0 = add(N0, mul(nu, 0.36 * R)), a1 = add(N1, mul(nu, nwt * 0.25));
    const top = (t: number) => add(lerp(a0, a1, t), mul(nn, lerp([nwb, 0], [nwt, 0], t)[0] * 0.5 + 0.02 * R));
    // The crest on top, then soft locks hanging over the near side (rounded, from the head back).
    const steps = 6;
    const crest = [0, 0.33, 0.66, 1].map((t) => add(top(t), mul(nn, 0.06 * R)));
    let d = `M${fmt(crest[0])} C${fmt(crest[1])} ${fmt(crest[2])} ${fmt(crest[3])}`;
    for (let i = steps; i > 0; i--) {
      const a = top(i / steps), b = top((i - 1) / steps);
      const tip = add(lerp(a, b, 0.65), add(mul(nnD, (0.2 + 0.04 * (i % 2)) * R), mul(nu, -0.04 * R)));
      d += ` Q${fmt(add(a, mul(nnD, 0.12 * R)))} ${fmt(tip)} Q${fmt(add(lerp(a, b, 0.8), mul(nnD, 0.08 * R)))} ${fmt(b)}`;
    }
    art.mane = pathEl(d + " Z", `fill="palette(mane)" ${ink()}`);
    parts.push({ id: "mane", type: "rigid", bone: "neck", art: "mane" });
  }

  // Head ---------------------------------------------------------------------------------------
  const earArt = (b: P, tip: P, near: boolean) => {
    const fill = near ? "palette(coat)" : "palette(coatFar)";
    const tipFill = marks.has("earTips") ? (near ? "palette(coat3)" : "palette(coat3Far)") : fill;
    const u = unit(sub(tip, b)), n: P = [-u[1], u[0]];
    const Le = len(sub(tip, b));
    const w = earKind === "long" ? Le * 0.24 : earKind === "floppy" ? Le * 0.27 : earKind === "round" ? Le : earKind === "horse" ? Le * 0.3 : earKind === "fin" ? Le * 0.35 : Le * 0.42;
    if (earKind === "round") {
      const c = add(b, mul(u, Le * 0.55));
      return outlined([circle(c, Le * 0.62)], fill) + circle(c, Le * 0.34, `fill="palette(earInner)"`);
    }
    const p1 = add(b, mul(n, w)), p2 = add(b, mul(n, -w));
    const bulge = earKind === "floppy" || earKind === "long" ? 0.75 : earKind === "fin" ? 0.2 : 0.35;
    const q1 = add(add(b, mul(u, Le * 0.6)), mul(n, w * (1 + bulge * 0.4))), q2 = add(add(b, mul(u, Le * 0.6)), mul(n, -w * (1 + bulge * 0.4)));
    const d = `M${fmt(p1)} Q${fmt(q1)} ${fmt(tip)} Q${fmt(q2)} ${fmt(p2)} Z`;
    const m6 = lerp(b, tip, 0.6), m86 = lerp(b, tip, 0.86);
    const inner = earKind === "floppy" || earKind === "flop" ? "" : pathEl(`M${fmt(add(add(b, mul(n, w * 0.45)), mul(u, Le * 0.12)))} Q${fmt(add(m6, mul(n, w * 0.5)))} ${fmt(m86)} Q${fmt(add(m6, mul(n, -w * 0.4)))} ${fmt(add(add(b, mul(n, -w * 0.4)), mul(u, Le * 0.12)))} Z`, `fill="palette(earInner)"`);
    const m62 = lerp(b, tip, 0.62), m8 = lerp(b, tip, 0.8);
    const tipMark = tipFill !== fill ? pathEl(`M${fmt(add(m62, mul(n, w * 0.62)))} Q${fmt(add(m8, mul(n, w * 0.5)))} ${fmt(tip)} Q${fmt(add(m8, mul(n, -w * 0.5)))} ${fmt(add(m62, mul(n, -w * 0.62)))} Z`, `fill="${tipFill}" ${ink()}`) : "";
    return pathEl(d, `fill="${fill}" ${ink()}`) + (near || earKind !== "floppy" ? inner : "") + tipMark;
  };
  const eNear = skeleton.find((b) => b.id === "earF") as { from: P; to: P }, eFar = skeleton.find((b) => b.id === "earB") as { from: P; to: P };
  art.earFar = earArt(eFar.from, eFar.to, false);
  art.earNear = earArt(eNear.from, eNear.to, true);
  if (hornColor) {
    const horn = (b: P, lean: number) => {
      const tip = add(b, [Math.cos(((-120 + lean) * Math.PI) / 180) * hr * 0.9, Math.sin(((-120 + lean) * Math.PI) / 180) * hr * 0.9]);
      const w = hr * 0.16;
      return pathEl(`M${rr(b[0] - w)} ${rr(b[1])} Q${rr(b[0] - w * 1.5)} ${rr((b[1] + tip[1]) / 2)} ${fmt(tip)} Q${rr(b[0] + w * 0.8)} ${rr((b[1] + tip[1]) / 2)} ${rr(b[0] + w)} ${rr(b[1])} Z`, `fill="palette(horn)" ${ink()}`);
    };
    art.hornFar = horn(add(hc, [hr * 0.15, -hry * 0.8]), 0);
    art.hornNear = horn(add(hc, [-hr * 0.25, -hry * 0.75]), -8);
  }
  const kind = sp.head.muzzle;
  const muzzlePath = (() => {
    const back_: P = [mx0 - hr * 0.35, myt - mh * 0.15];
    const C0: P = [mx0 + (kind === "cat" || kind === "rabbit" || kind === "mouse" ? mlen * 0.1 : mlen * 0.18), myb];
    const tipH = kind === "fox" || kind === "mouse" ? 0.55 : kind === "horse" ? 1.05 : 1;
    const topF: P = [mx1 - mh * 0.5 * tipH, myt + (kind === "fox" || kind === "mouse" ? mh * 0.38 : kind === "horse" ? -mh * 0.05 : mh * 0.05)];
    const frontY = myt + mh * (kind === "fox" || kind === "mouse" ? 0.68 : 0.5);
    const front: P = [mx1, frontY];
    const lowF: P = [mx1 - mh * 0.35 * tipH, myb];
    return `M${fmt(back_)} C${rr(back_[0] + mlen * 0.3)} ${rr(myt - mh * 0.08)} ${rr(topF[0] - mlen * 0.3)} ${rr(topF[1] - (kind === "fox" ? mh * 0.18 : 0))} ${fmt(topF)}` +
      ` C${rr(front[0] - mh * 0.05)} ${rr(topF[1])} ${rr(front[0])} ${rr(front[1] - mh * 0.25 * tipH)} ${fmt(front)}` +
      ` C${rr(front[0])} ${rr(front[1] + mh * 0.3 * tipH)} ${rr(lowF[0] + mh * 0.1)} ${rr(lowF[1])} ${fmt(lowF)}` +
      ` L${fmt(C0)} Q${rr(back_[0] - hr * 0.05)} ${rr(myb)} ${fmt(back_)} Z`;
  })();
  const cranium = ellipse(hc, hr, hry);
  const cheek = kind === "cat" || kind === "rabbit" || kind === "bear" || kind === "mouse" ? ellipse(add(hc, [hr * 0.45, hry * 0.38]), hr * 0.55, hry * 0.42) : "";
  art.head = outlined([cranium, cheek, pathEl(muzzlePath)].filter(Boolean), "palette(coat)");
  if (marks.has("muzzle")) art.head += pathEl(muzzlePath, `fill="${muzzleFill}"`) + (cheek ? cheek.replace("/>", ` fill="${muzzleFill}"/>`) : "");
  if (marks.has("blaze")) art.head += pathEl(`M${rr(hc[0] + hr * 0.2)} ${rr(hc[1] - hry * 0.5)} Q${rr(mx0 + mlen * 0.5)} ${rr(myt - mh * 0.05)} ${rr(mx1 - mh * 0.55)} ${rr(myt + mh * 0.15)} L${rr(mx1 - mh * 0.7)} ${rr(myt + mh * 0.32)} Q${rr(mx0 + mlen * 0.4)} ${rr(myt + mh * 0.1)} ${rr(hc[0] + hr * 0.1)} ${rr(hc[1] - hry * 0.3)} Z`, `fill="palette(coat2)"`);
  if (marks.has("patch")) art.head += ellipse(add(hc, [hr * 0.38, -hry * 0.12]), hr * 0.42, hry * 0.4, `fill="palette(coat3)"`);
  art.nose = (() => {
    if (kind === "snout") {
      const c: P = [mx1 - mh * 0.08, myt + mh * 0.5];
      return ellipse(c, mh * 0.2, mh * 0.5, `fill="palette(nose)" ${ink()}`) + ellipse(add(c, [mh * 0.02, -mh * 0.12]), mh * 0.06, mh * 0.13, `fill="palette(ink)"`);
    }
    if (kind === "cat" || kind === "rabbit" || kind === "mouse") {
      const c: P = [mx1 - mh * 0.12, myt + mh * 0.22];
      const w = mh * (kind === "mouse" ? 0.32 : 0.28);
      return pathEl(`M${rr(c[0] - w)} ${rr(c[1] - w * 0.4)} Q${rr(c[0])} ${rr(c[1] - w * 0.8)} ${rr(c[0] + w * 0.8)} ${rr(c[1] - w * 0.3)} Q${rr(c[0] + w * 0.5)} ${rr(c[1] + w * 0.6)} ${rr(c[0] - w * 0.1)} ${rr(c[1] + w * 0.7)} Q${rr(c[0] - w * 0.8)} ${rr(c[1] + w * 0.2)} ${rr(c[0] - w)} ${rr(c[1] - w * 0.4)} Z`, `fill="palette(nose)" ${ink(W * 0.8)}`);
    }
    if (kind === "horse") return ellipse([mx1 - mh * 0.32, myt + mh * 0.48], mh * 0.12, mh * 0.18, `fill="palette(ink)"`) + pathEl(`M${rr(mx1 - mh * 0.55)} ${rr(myt + mh * 0.3)} Q${rr(mx1 - mh * 0.15)} ${rr(myt + mh * 0.15)} ${rr(mx1 - mh * 0.12)} ${rr(myt + mh * 0.6)}`, `fill="none" ${ink(W * 0.8)}`);
    if (kind === "dragon" || kind === "sheep") return ellipse([mx1 - mh * 0.22, myt + mh * 0.3], mh * 0.1, mh * 0.13, `fill="palette(ink)"`);
    const c: P = [mx1 - mh * 0.14, myt + mh * (kind === "fox" ? 0.5 : 0.24)];
    const w = mh * (kind === "bear" ? 0.36 : kind === "fox" ? 0.24 : 0.34);
    return ellipse(c, w, w * 0.72, `fill="palette(nose)" ${ink(W * 0.8)}`) + ellipse(add(c, [-w * 0.25, -w * 0.25]), w * 0.3, w * 0.18, `fill="#ffffff" opacity="0.5"`);
  })();
  const whiskers = look.whiskers ?? sp.whiskers;
  if (whiskers) {
    const c: P = [mx1 - mh * 0.5, myt + mh * 0.6];
    art.whiskers = [-0.25, 0, 0.25].map((a) => pathEl(`M${fmt(c)} q${rr(hr * 0.35)} ${rr(-hr * 0.05 + a * hr * 0.4)} ${rr(hr * 0.7)} ${rr(a * hr * 0.9)}`, `fill="none" ${ink(W * 0.55)}`)).join("");
  }
  const eyeK = sp.head.eye * (look.eyes ?? 1);
  const erx = hr * eyeK * 0.82, ery = erx * 1.28;
  const nearEye: P = add(hc, [hr * 0.36, -hry * 0.12]);
  const farEye: P = add(nearEye, [erx * 1.45, -hry * 0.04]);
  const ep = eyePair({ near: nearEye, far: farEye, rx: erx, ry: ery, lid: "palette(coat)" });
  Object.assign(art, Object.fromEntries(Object.entries(ep.variants).map(([v, a]) => [`eye_${v}`, a])));
  art.pupils = ep.pupils;
  art.lids = ep.lids;
  const brows = browPair({ near: nearEye, far: farEye, rx: erx, ry: ery });
  const corner: P = [mx0 + (kind === "cat" || kind === "rabbit" || kind === "mouse" ? mlen * 0.1 : mlen * 0.18), myb];
  const frontLip: P = [mx1 - mh * 0.38, myb];
  const jm = jawMouth({ corner, front: frontLip, chin: mh * (kind === "horse" ? 0.5 : 0.68), open: mh * (kind === "horse" ? 0.75 : 0.95), teeth: sp.teeth ?? true });
  if (art.hornFar) parts.push({ id: "hornFar", type: "rigid", bone: "head", art: "hornFar" });
  parts.push({ id: "earFar", type: "rigid", bone: "earB", art: "earFar" });
  parts.push({ id: "head", type: "rigid", bone: "head", art: "head" });
  if (art.hornNear) parts.push({ id: "hornNear", type: "rigid", bone: "head", art: "hornNear" });
  parts.push(
    { id: "mouth", type: "morph", bone: "head", base: jm.mouth.base, shapes: jm.mouth.shapes, fill: "palette(mouth)", stroke: "palette(ink)", strokeWidth: rr(W * 0.8) },
    { id: "teeth", type: "morph", bone: "head", base: jm.teeth.base, shapes: jm.teeth.shapes, fill: "palette(teeth)", clip: "mouth" },
    { id: "tongue", type: "morph", bone: "head", base: jm.tongue.base, shapes: jm.tongue.shapes, fill: "palette(tongue)", clip: "mouth" },
    { id: "jaw", type: "morph", bone: "head", base: jm.jaw.base, shapes: jm.jaw.shapes, fill: muzzleFill, stroke: "palette(ink)", strokeWidth: rr(W) },
    { id: "nose", type: "rigid", bone: "head", art: "nose" },
    ...(whiskers ? [{ id: "whiskers", type: "rigid", bone: "head", art: "whiskers" }] : []),
    { id: "eyes", type: "switch", bone: "head", variants: { open: "eye_open", wide: "eye_wide", closed: "eye_closed", happy: "eye_happy", half: "eye_half" }, default: "open" },
    { id: "pupils", type: "rigid", bone: "pupils", art: "pupils", visibleWhen: { part: "eyes", variant: ["open", "wide", "half"] } },
    { id: "lids", type: "rigid", bone: "head", art: "lids", visibleWhen: { part: "eyes", variant: "half" } },
    { id: "brows", type: "morph", bone: "head", base: brows.base, shapes: brows.shapes, fill: "none", stroke: "palette(ink)", strokeWidth: rr(W * 1.3) },
    { id: "earNear", type: "rigid", bone: "earF", art: "earNear" },
  );
  if (wingColor) {
    art.wingF = wingArt(wingRoot, "palette(wing)", false);
    parts.push({ id: "wingF", type: "rigid", bone: "wingF", art: "wingF" });
  }
  // The profile's face parts (replaced by each view's own face); everything else is the body.
  const faceIds = new Set(["hornFar", "earFar", "head", "hornNear", "mouth", "teeth", "tongue", "jaw", "nose", "whiskers", "eyes", "pupils", "lids", "brows", "earNear"]);

  // ---------------------------------------------------------------- front, half and back views
  // A face seen from the front or turned three quarters (`turnK`: 0 front, 1 three quarters to the right).
  const faceArt = (c: P, turnK: number, prefix: string) => {
    const sx = 1 - turnK * 0.18; // the face narrows as it turns
    const cx = c[0] + turnK * hr * 0.3; // its centre line moves toward the nose
    const muz: P = [cx + turnK * hr * 0.32, c[1] + hry * 0.42];
    const mw = hr * (kind === "horse" ? 0.55 : kind === "fox" || kind === "mouse" ? 0.38 : kind === "cat" || kind === "rabbit" ? 0.45 : 0.5) * (1 + turnK * 0.12);
    const mhh = hry * (kind === "horse" ? 0.7 : kind === "snout" ? 0.32 : 0.36);
    const muzC: P = kind === "horse" ? add(muz, [0, hry * 0.35]) : muz;
    const muzzle = ellipse(muzC, mw, mhh);
    const head = outlined([ellipse(c, hr * 1.02 * sx, hry), muzzle, ...(cheek && turnK > 0 ? [ellipse(add(muzC, [-mw * 0.4, -mhh * 0.1]), mw * 0.7, mhh * 0.9)] : [])], "palette(coat)");
    const muzzleMark = marks.has("muzzle") ? ellipse(muzC, mw, mhh, `fill="palette(coat2)"`) : "";
    const blaze = marks.has("blaze") ? pathEl(`M${rr(cx - hr * 0.12)} ${rr(c[1] - hry * 0.6)} L${rr(cx + hr * 0.12)} ${rr(c[1] - hry * 0.6)} L${rr(muz[0] + hr * 0.18)} ${rr(muz[1] + hry * 0.3)} L${rr(muz[0] - hr * 0.18)} ${rr(muz[1] + hry * 0.3)} Z`, `fill="palette(coat2)"`) : "";
    const noseY = kind === "horse" ? muz[1] + hry * 0.55 : kind === "snout" ? muz[1] : muz[1] - mhh * 0.35;
    const nx = muz[0] + turnK * mw * 0.35;
    const noseF = kind === "snout"
      ? ellipse([nx, noseY], mw * 0.75, mhh * 0.75, `fill="palette(nose)" ${ink()}`) + ellipse([nx - mw * 0.25, noseY], mw * 0.12, mhh * 0.25, `fill="palette(ink)"`) + ellipse([nx + mw * 0.25, noseY], mw * 0.12, mhh * 0.25, `fill="palette(ink)"`)
      : kind === "horse"
        ? ellipse([nx - mw * 0.45, noseY], mw * 0.14, mhh * 0.18, `fill="palette(ink)"`) + ellipse([nx + mw * 0.45, noseY], mw * 0.14, mhh * 0.18, `fill="palette(ink)"`)
        : ellipse([nx, noseY], mw * (kind === "cat" || kind === "rabbit" || kind === "mouse" ? 0.25 : 0.42), mw * (kind === "cat" || kind === "rabbit" || kind === "mouse" ? 0.18 : 0.3), `fill="palette(nose)" ${ink(W * 0.8)}`);
    art[`head${prefix}`] = head + muzzleMark + blaze;
    art[`nose${prefix}`] = noseF;
    const mouthY = kind === "horse" ? muz[1] + hry * 0.78 : muz[1] + mhh * 0.45;
    const mouthW = Math.min(mw * 0.9, hr * 0.42);
    const eyeY = c[1] - hry * 0.18, dx = erx * 1.15;
    const nE: P = [cx - dx * (1 + turnK * 0.1), eyeY], fE: P = [cx + dx * (1 - turnK * 0.15), eyeY - turnK * hry * 0.02];
    const eyes = eyePair({ near: nE, far: fE, rx: erx, ry: ery, farScale: turnK ? [0.82, 0.97] : [1, 1], look: [turnK * 0.28, 0.08], lid: "palette(coat)" });
    Object.assign(art, Object.fromEntries(Object.entries(eyes.variants).map(([v, a]) => [`eye${prefix}_${v}`, a])));
    art[`pupils${prefix}`] = eyes.pupils;
    art[`lids${prefix}`] = eyes.lids;
    const browsF = browPair({ near: nE, far: fE, rx: erx, ry: ery });
    const fm = frontMouth([muz[0] - mouthW, mouthY], [muz[0] + mouthW + turnK * mouthW * 0.2, mouthY], Math.max(0.5, hr / 50));
    const earAt = (sideSign: number, near: boolean) => {
      const spread = earKind === "floppy" || earKind === "flop" ? 0.82 : 0.55;
      const b: P = [cx + sideSign * hr * spread * (sideSign < 0 ? 1 + turnK * 0.15 : 1 - turnK * 0.3), c[1] - hry * (earKind === "floppy" ? 0.55 : 0.78)];
      const ang = earKind === "floppy" ? 90 + sideSign * -18 : earKind === "flop" ? 90 + sideSign * -80 : -90 + sideSign * (earKind === "long" ? 12 : 28);
      return earArt(b, add(b, [Math.cos((ang * Math.PI) / 180) * earLen, Math.sin((ang * Math.PI) / 180) * earLen]), near);
    };
    art[`ears${prefix}`] = earAt(-1, true) + earAt(1, turnK === 0);
    const viewParts = [
      { part: { id: `ears${prefix}`, type: "rigid", bone: "head", art: `ears${prefix}` } },
      { part: { id: `head${prefix}`, type: "rigid", bone: "head", art: `head${prefix}` } },
      { part: { id: `nose${prefix}`, type: "rigid", bone: "head", art: `nose${prefix}` } },
      { part: { id: `mouth${prefix}`, type: "morph", bone: "head", base: fm.mouth.base, shapes: fm.mouth.shapes, fill: "palette(mouth)", stroke: "palette(ink)", strokeWidth: rr(W * 0.8) } },
      { part: { id: `tongue${prefix}`, type: "morph", bone: "head", base: fm.tongue.base, shapes: fm.tongue.shapes, fill: "palette(tongue)", clip: `mouth${prefix}` } },
      { part: { id: `eyes${prefix}`, type: "switch", bone: "head", variants: Object.fromEntries(["open", "wide", "closed", "happy", "half"].map((v) => [v, `eye${prefix}_${v}`])), default: "open" } },
      { part: { id: `pupils${prefix}`, type: "rigid", bone: "pupils", art: `pupils${prefix}`, visibleWhen: { part: `eyes${prefix}`, variant: ["open", "wide", "half"] } } },
      { part: { id: `lids${prefix}`, type: "rigid", bone: "head", art: `lids${prefix}`, visibleWhen: { part: `eyes${prefix}`, variant: "half" } } },
      { part: { id: `brows${prefix}`, type: "morph", bone: "head", base: browsF.base, shapes: browsF.shapes, fill: "none", stroke: "palette(ink)", strokeWidth: rr(W * 1.3) } },
    ];
    return viewParts;
  };
  // A leg seen from the front or the back: a column from under the body, thick at the top, a bump
  // at the elbow or the hock, thin above the foot, ending in a paw, a hoof or a flat sole.
  const column = (x: number, top: number, wTop: number, yMid: number, wMid: number, wLow: number, fill: string, hoofFill: string, foot: "paw" | "hoof" | "sole") => {
    const fy = foot === "hoof" ? -footH : foot === "sole" ? -footH * 0.9 : -footH * 0.8;
    const d = `M${rr(x - wTop / 2)} ${rr(top)} C${rr(x - wTop / 2)} ${rr(lerp([0, top], [0, yMid], 0.6)[1])} ${rr(x - wMid / 2 - wMid * 0.08)} ${rr(yMid - (yMid - top) * 0.1)} ${rr(x - wMid / 2)} ${rr(yMid)}` +
      ` C${rr(x - wMid / 2)} ${rr(lerp([0, yMid], [0, fy], 0.5)[1])} ${rr(x - wLow / 2)} ${rr(fy - (fy - yMid) * 0.3)} ${rr(x - wLow / 2)} ${rr(fy)}` +
      ` L${rr(x + wLow / 2)} ${rr(fy)} C${rr(x + wLow / 2)} ${rr(fy - (fy - yMid) * 0.3)} ${rr(x + wMid / 2)} ${rr(lerp([0, yMid], [0, fy], 0.5)[1])} ${rr(x + wMid / 2)} ${rr(yMid)}` +
      ` C${rr(x + wMid / 2 + wMid * 0.08)} ${rr(yMid - (yMid - top) * 0.1)} ${rr(x + wTop / 2)} ${rr(lerp([0, top], [0, yMid], 0.6)[1])} ${rr(x + wTop / 2)} ${rr(top)} Z`;
    const leg = pathEl(d, `fill="${fill}" ${ink()}`);
    const ft = foot === "hoof"
      ? pathEl(`M${rr(x - wLow * 0.55)} ${rr(fy)} L${rr(x + wLow * 0.55)} ${rr(fy)} L${rr(x + wLow * 0.66)} 0 L${rr(x - wLow * 0.66)} 0 Z`, `fill="${hoofFill}" ${ink()}`) + (sp.foot === "trotter" ? pathEl(`M${rr(x)} ${rr(fy * 0.6)} L${rr(x)} 0`, `fill="none" ${ink(W * 0.8)}`) : "")
      : ellipse([x, -footH * 0.5], wLow * (foot === "sole" ? 0.85 : 0.72), footH * 0.55, `fill="${fill}" ${ink()}`) + [-1, 1].map((sg) => pathEl(`M${rr(x + sg * wLow * 0.22)} ${rr(-footH * 0.3)} l0 ${rr(footH * 0.3)}`, `fill="none" ${ink(W * 0.6)}`)).join("");
    return leg + ft;
  };
  const footKind: "paw" | "hoof" | "sole" = hoofed ? "hoof" : sp.foot === "plantigrade" ? "sole" : "paw";
  const woolCloud = (c: P, rxw: number, ryw: number, fill = "palette(mane)") => {
    const shapes: string[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      shapes.push(circle([c[0] + Math.cos(a) * rxw, c[1] + Math.sin(a) * ryw], Math.min(rxw, ryw) * 0.4));
    }
    shapes.push(ellipse(c, rxw, ryw));
    return outlined(shapes, fill);
  };
  const fcx = Wr[0] - 0.1 * R; // the front view's centre line (at the front legs)
  const chestW = R * (look.species === "horse" ? 0.42 : look.species === "hog" || look.species === "bear" ? 0.58 : look.species === "sheep" ? 0.55 : 0.48) * (0.6 + 0.4 * bk);
  const rumpW = Math.max(chestW * 0.92, Pm * 0.62);
  const frontHeadAt: P = [fcx, hc[1] + hry * 0.1];
  const sockC = socks ? "palette(coat3)" : "palette(coat)", sockCFar = socks ? "palette(coat3Far)" : "palette(coatFar)";
  const legFill = sp.wool ? "palette(coat)" : "palette(coat)";
  // Front: the hind legs peeking out behind, the chest with the front legs as columns, the neck.
  {
    const hindLegs = [-1, 1].map((sg) => column(fcx + sg * rumpW * 0.72, Cp[1], hwk[0] * 0.55, -hockH, hwk[1] * 1.1, hwk[2] * 1.1, sockCFar, "palette(hoofFar)", footKind)).join("");
    const rumpBack = ellipse([fcx, Cp[1] - Pm * 0.05], rumpW * 1.02, Pm * 0.5, `fill="palette(coatFar)" ${ink()}`);
    const chestE = ellipse([fcx, Cr[1] + 0.05 * R], chestW, R * 0.52, `fill="palette(coat)" ${ink()}`);
    const chestMark = marks.has("chest") || marks.has("belly") ? ellipse([fcx, Cr[1] + 0.2 * R], chestW * 0.52, R * 0.3, `fill="palette(coat2)"`) : "";
    const foreLegs = [-1, 1].map((sg) => column(fcx + sg * chestW * 0.52, Cr[1] + 0.12 * R, fwk[0] * 1.15, E[1] + 0.06 * R, fwk[1] * 1.15, fwk[2] * 1.1, legFill === "palette(coat)" ? "palette(coat)" : legFill, "palette(hoof)", footKind) + (socks ? "" : "")).join("");
    const socksF = socks ? [-1, 1].map((sg) => column(fcx + sg * chestW * 0.52, Wr[1] - 0.04 * R, fwk[2] * 1.15, Wr[1] * 0.5, fwk[2] * 1.12, fwk[2] * 1.1, sockC, "palette(hoof)", footKind)).join("") : "";
    const neckF = nl > hr * 0.5 ? pathEl(`M${rr(fcx - nwb * 0.42)} ${rr(Cr[1] - 0.2 * R)} C${rr(fcx - nwb * 0.4)} ${rr(lerp([0, Cr[1]], [0, frontHeadAt[1]], 0.5)[1])} ${rr(fcx - nwt * 0.42)} ${rr(frontHeadAt[1] + hry * 0.6)} ${rr(fcx - nwt * 0.4)} ${rr(frontHeadAt[1])} L${rr(fcx + nwt * 0.4)} ${rr(frontHeadAt[1])} C${rr(fcx + nwt * 0.42)} ${rr(frontHeadAt[1] + hry * 0.6)} ${rr(fcx + nwb * 0.4)} ${rr(lerp([0, Cr[1]], [0, frontHeadAt[1]], 0.5)[1])} ${rr(fcx + nwb * 0.42)} ${rr(Cr[1] - 0.2 * R)} Z`, `fill="palette(coat)" ${ink()}`) : "";
    const wool = sp.wool ? woolCloud([fcx, Cr[1] - 0.02 * R], chestW * 1.08, R * 0.52) : "";
    art.bodyFrontBack = hindLegs + rumpBack;
    art.bodyFront = neckF + foreLegs + socksF + chestE + chestMark + wool + (look.collar ? "" : "");
  }
  // Back: the body and the front legs behind (darker), the rump with the tail on top, the hind legs, the head above.
  const bcx = Cp[0] + prx * 0.2;
  {
    const foreLegs = [-1, 1].map((sg) => column(bcx + sg * chestW * 0.5, Cr[1], fwk[0], E[1], fwk[1] * 1.1, fwk[2] * 1.1, "palette(coatFar)", "palette(hoofFar)", footKind)).join("");
    const chestB = ellipse([bcx, Cr[1] - 0.05 * R], chestW * 1.05, R * 0.5, `fill="palette(coatFar)" ${ink()}`);
    const neckB = nl > hr * 0.5 ? pathEl(`M${rr(bcx - nwb * 0.4)} ${rr(Cr[1] - 0.3 * R)} L${rr(bcx - nwt * 0.4)} ${rr(hc[1] + hry * 0.1)} L${rr(bcx + nwt * 0.4)} ${rr(hc[1] + hry * 0.1)} L${rr(bcx + nwb * 0.4)} ${rr(Cr[1] - 0.3 * R)} Z`, `fill="palette(coatFar)" ${ink()}`) : "";
    const maneB = look.species === "horse" || look.mane ? pathEl(`M${rr(bcx - nwt * 0.14)} ${rr(Cr[1] - 0.4 * R)} L${rr(bcx - nwt * 0.12)} ${rr(hc[1] + hry * 0.4)} L${rr(bcx + nwt * 0.12)} ${rr(hc[1] + hry * 0.4)} L${rr(bcx + nwt * 0.14)} ${rr(Cr[1] - 0.4 * R)} Z`, `fill="palette(mane)" ${ink()}`) : "";
    const headB = outlined([ellipse([bcx, hc[1] + hry * 0.1], hr, hry)], "palette(coatFar)");
    const earB = (sg: number) => {
      const b: P = [bcx + sg * hr * (earKind === "floppy" || earKind === "flop" ? 0.82 : 0.55), hc[1] + hry * 0.1 - hry * (earKind === "floppy" ? 0.55 : 0.78)];
      const ang = earKind === "floppy" ? 90 + sg * -18 : earKind === "flop" ? 90 + sg * -80 : -90 + sg * (earKind === "long" ? 12 : 28);
      return earArt(b, add(b, [Math.cos((ang * Math.PI) / 180) * earLen, Math.sin((ang * Math.PI) / 180) * earLen]), false).replace(/palette\(earInner\)/g, "palette(coatFar)");
    };
    const rumpY = Cp[1] + Pm * 0.02;
    const rumpE = sp.wool ? woolCloud([bcx, rumpY], rumpW * 1.15, Pm * 0.58) : ellipse([bcx, rumpY], rumpW * 1.05, Pm * 0.55, `fill="palette(coat)" ${ink()}`);
    const hindLegs = [-1, 1].map((sg) => column(bcx + sg * rumpW * 0.55, rumpY, hwk[0] * 0.62, -hockH, hwk[1] * 1.15, hwk[2] * 1.1, sockC, "palette(hoof)", footKind)).join("");
    // The buttocks' cleft and the thighs: a short line down the middle of the rump.
    const cleft = sp.wool ? "" : pathEl(`M${rr(bcx)} ${rr(rumpY + Pm * 0.08)} L${rr(bcx)} ${rr(rumpY + Pm * 0.5)}`, `fill="none" ${ink(W * 0.9)}`);
    art.backFar = foreLegs + chestB + neckB + maneB;
    art.backHead = earB(-1) + earB(1) + headB;
    art.backRump = hindLegs + rumpE + cleft;
    const c: P = [bcx, pelvisTop + Pm * 0.12];
    if (tailKind === "stub" || tailKind === "pompom") art.tailBack = outlined([circle(c, tw * 0.9)], tailKind === "pompom" ? "palette(white)" : "palette(coat)");
    else {
      const up = tailKind === "hair" || tailKind === "spade" || tailKind === "curl" ? 1 : tailKind === "bushy" ? 0.9 : -1;
      const Lt = sp.tailLen * R0 * 0.6;
      const w = tailKind === "bushy" ? tw * 0.85 : tw * 0.9;
      const end: P = add(c, [0.04 * R, up * Lt]);
      art.tailBack = pathEl(`M${rr(c[0] - w / 2)} ${rr(c[1])} Q${rr(c[0] - w)} ${rr((c[1] + end[1]) / 2)} ${fmt(end)} Q${rr(c[0] + w)} ${rr((c[1] + end[1]) / 2)} ${rr(c[0] + w / 2)} ${rr(c[1])} Z`, `fill="${tailKind === "hair" ? "palette(mane)" : "palette(coat)"}" ${ink()}`);
    }
  }
  const frontFace = faceArt(frontHeadAt, 0, "Front");
  const halfFace = faceArt(hc, 1, "Half");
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
  if (smallHopper) Object.assign(walkGait, { bobs: 1, bob: rr(legH * 0.12), bobPhase: 0.1, shoulderPhase: 0.6, pitch: 5, pitchPhase: 0.6, nods: 1, nodPhase: 0.66, lift: { hind: rr(Lh * 0.3), fore: rr(Lf * 0.3) }, crouch: crouchFor(g.walk.a * Lh, legH * 0.12) });
  const trotGait: QuadrupedGait = {
    dur: g.trot.dur, a: rr(g.trot.a * Lh), duty: g.trot.duty,
    phases: bound ? { hindF: 0, hindB: 0.03, foreF: 0.5, foreB: 0.56 } : { hindF: 0, foreB: 0, hindB: 0.5, foreF: 0.5 },
    lift: { hind: rr(Lh * 0.2), fore: rr(Lf * 0.24) }, bob: rr(legH * 0.04), bobs: 2, bobPhase: 0.12, shoulderPhase: 0.12, spine,
    nod: 1.5, nods: 2, nodPhase: 0.2, tail: 7, fold: 80, reach: 0.12, toe, center, crouch: crouchFor(g.trot.a * Lh, legH * 0.04),
  };
  if (bound) Object.assign(trotGait, { bobs: 1, bob: rr(legH * 0.12), bobPhase: 0.15, shoulderPhase: 0.62, pitch: 6, pitchPhase: 0.6, flex: 6, flexPhase: 0.95, nods: 1, nodPhase: 0.7, crouch: crouchFor(g.trot.a * Lh, legH * 0.12) });
  const transverse = sp.run === "transverse";
  const runPhases = bound ? { hindF: 0, hindB: 0.04, foreF: 0.5, foreB: 0.58 } : transverse ? { hindB: 0, hindF: 0.1, foreB: 0.4, foreF: 0.5 } : { hindB: 0, hindF: 0.08, foreF: 0.45, foreB: 0.53 };
  const runGait: QuadrupedGait = {
    dur: g.run.dur, a: rr(g.run.a * Lh), duty: g.run.duty, phases: runPhases,
    lift: { hind: rr(Lh * 0.28), fore: rr(Lf * 0.36) }, bob: rr(legH * 0.07), bobs: 1, bobPhase: 0.14, shoulderPhase: 0.58, spine,
    pitch: transverse ? 4 : 3, pitchPhase: 0.62,
    flex: transverse ? 3 : 9, flexPhase: transverse ? 0.95 : 0.92, stretch: rr((transverse ? 0.05 : 0.12) * R),
    nod: transverse ? 7 : 3, nods: 1, nodPhase: 0.62, tail: 9, fold: 100, reach: 0.18, toe, center, crouch: crouchFor(g.run.a * Lh, -legH * 0.03), neck: 6,
  };
  // Small bounders (a rabbit, a mouse) leap: the whole body rises well above its short legs.
  if (smallHopper) Object.assign(runGait, { bob: rr(legH * 0.3), crouch: rr(crouchFor(g.run.a * Lh) - legH * 0.25), lift: { hind: rr(Lh * 0.45), fore: rr(Lf * 0.55) }, pitch: 10, flex: 12, stretch: rr(0.15 * R) });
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
  const bellyLow = Math.max(...torsoOutline.map((p) => p[1]));
  Object.assign(clips, animalActions({
    pivot, bl: L, rumpC: Cp, rumpR: Pm / 2, chestC: Cr, chestR: R / 2, bellyY: bellyLow, hipH: -J[1],
    S: Q, J, Af: Wr, Ah: A, Lf: [Lf1, Lf2], Lh: [Lh1, Lh2], pawH: ankleH, pawF: wristH, species: look.species, wings: !!wingColor, tailBones,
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
          chestLine: rr(yc), flank: rr2([Cp[0] + prx * 0.85, flankY]), chestBottom: rr2([Cr[0] + 0.08 * R, yc + hang * 0.4]),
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
      eye: { bone: "head", at: rr2(nearEye) },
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
      { id: "footF", bones: ["legF1", "legF2"], bend: -1 },
      { id: "footB", bones: ["legB1", "legB2"], bend: -1 },
      { id: "handF", bones: ["armF1", "armF2"], bend: -1 },
      { id: "handB", bones: ["armB1", "armB2"], bend: -1 },
    ],
    physics: [
      ...(tailBones.length > 1 ? [{ type: "spring", bones: tailBones, stiffness: tailKind === "hair" ? 0.35 : 0.45, damping: 0.3, gravity: tailKind === "hair" ? [0, 300] : [0, 0] }] : []),
      ...(earKind === "floppy" || earKind === "long" || earKind === "flop" ? [{ type: "spring", bones: ["earF"], stiffness: 0.45, damping: 0.3 }, { type: "spring", bones: ["earB"], stiffness: 0.45, damping: 0.3 }] : []),
      { type: "jiggle", bone: "body", stiffness: 0.6, damping: 0.4, translate: 0.2, squash: 0.1 },
    ] as never,
    controls: {
      emotion: critterEmotions({ head: "head", mouths: ["mouth", "teeth", "tongue", "jaw", "mouthFront", "tongueFront", "mouthHalf", "tongueHalf"], brows: true, ears: { bones: ["earF", "earB"], droop: earKind === "floppy" ? 18 : 30 }, tail: { bone: "tail1", up: tailKind === "hair" ? -12 : -18 },
        extra: { scared: { "bones.hips.y": rr(0.07 * R) }, sleep: { "parts.eyesFront.variant": "closed", "parts.eyesHalf.variant": "closed" } } }),
      look: { type: "aim", targets: [{ bone: "head", weight: 0.6, mode: "rotate", forward: 0, maxAngle: 28 }, { bone: "pupils", mode: "translate", radius: rr(erx * 0.35) }] },
      mouth: { type: "viseme", part: ["mouth", "teeth", "tongue", "jaw"] },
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
  const fore3 = rr(0.24 * L), up3 = rr(0.05 * R), farX = rr(0.2 * R), farY = rr(0.09 * R);
  const fullDoc = withViews(doc, {
    eyes: { center: nearEye, parts: [] },
    mouth: { center: corner, parts: [] },
    profileOnly: profileParts,
    hide: {},
    parts: { front: frontParts, half: halfParts, back: backParts },
    move: { front: {}, half: { hips: [fore3, -up3], body: [-fore3, up3], legB1: [farX, -farY], armB1: [farX, -farY] }, back: {} },
    extra: {
      half: { "ik.footF.x": fore3, "ik.footB.x": rr(fore3 + farX), "ik.footB.y": -farY, "ik.handB.x": farX, "ik.handB.y": -farY },
    },
    mouths: ["teeth", "tongue", "jaw", "mouthFront", "tongueFront", "mouthHalf", "tongueHalf"],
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
  let best = { dx: g.Lh[0] * 0.6, score: Infinity };
  for (let dx = minDx; dx <= g.Lh[0] + g.Lh[1]; dx += 1) {
    const ankle: P = [Jw[0] + dx, -g.pawH];
    if (len(sub(ankle, Jw)) > (g.Lh[0] + g.Lh[1]) * 0.98) break;
    const hock = middleJoint(Jw, ankle, g.Lh[0], g.Lh[1], -1);
    const score = hock[1] > floor ? 1000 + hock[1] : Math.abs(hock[1] - floor);
    if (score < best.score) best = { dx, score };
  }
  return Jw[0] + best.dx - g.Ah[0];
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

const MOUTHS = ["mouth", "teeth", "tongue", "jaw"];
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
