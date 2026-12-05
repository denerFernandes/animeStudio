/**
 * Four-legged cartoon animals from a short description (`AnimalLook`), the way `cartoonCharacter`
 * builds people: a dog, a cat, a fox, a horse, a hog (an original pig-like farm animal), a rabbit, a
 * bear, a sheep, a mouse or a dragon, drawn in the flat TV style (one dark ink line, flat colours,
 * big oval eyes with dot pupils) on a quadruped skeleton with real gaits.
 *
 * Profile facing right is the main view (`profile`); a `front` view (looking at the camera: talking
 * to the audience) and a `back` view (walking away) share the skeleton. Feet are four IK chains on
 * the ground — hind legs `footF` / `footB` (bones `legF1 legF2`, `legB1 legB2`), front legs
 * `handF` / `handB` (bones `armF1 armF2`, `armB1 armB2`; F = the near side) — so the kit's
 * conventions (`rigInfo`, the director's measurements, `walkTo` stride matching) hold.
 *
 * Gaits (`quadrupedGait`) move each foot on its own phase: the walk is a lateral-sequence walk
 * (hind, fore of the same side, then the other side; three feet down most of the time), the trot
 * moves diagonal pairs together with a short suspension, the run is a gallop (rotary, with a
 * gathered and an extended suspension for flexible runners; transverse with one suspension for a
 * horse) or a bound (a rabbit). Planted feet glide back at the body's speed and every locomotion
 * clip has a `stride`, so `walkTo` moves an animal across a scene with its feet planted.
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

type Paw = "paw" | "hoof" | "trotter" | "claw" | "foot";
type RunStyle = "rotary" | "transverse" | "bound";

interface GaitSpec { dur: number; a: number; duty: number }

interface Species {
  /** Spine height at the hips and at the shoulders, hip-to-shoulder length. */
  hh: number; hs: number; bl: number;
  /** Body hull radii: rump, chest, belly (and how far the belly hangs under the spine line). */
  rump: number; chest: number; belly: number; drop: number;
  hump?: number;
  /** Leg widths (upper, lower) and paw size, front and hind; the thigh's radius. */
  fw: [number, number]; hw: [number, number]; thigh: number; paw: Paw; pawR: number;
  /** Hind paws longer than front ones (a rabbit's feet). */
  hindPaw?: number;
  /** Neck: length, angle above the horizontal (degrees), width. */
  neck: [number, number, number];
  /** Head: cranium radius, aspect (rx / ry), muzzle kind, length, height. */
  head: { r: number; aspect: number; muzzle: AnimalMuzzle; mlen: number; mh: number; eye: number };
  ears: AnimalEars; earSize: number;
  tail: AnimalTail; tailLen: number; tailW: number;
  run: RunStyle;
  gaits: { walk: GaitSpec; trot: GaitSpec; run: GaitSpec };
  markings: AnimalMarking[];
  nose: string;
  whiskers?: boolean;
  teeth?: JawMouth["teeth"];
  /** Spikes along the back (dragon), wool (sheep). */
  spikes?: boolean; wool?: boolean; horns?: boolean; wings?: boolean;
  /** Root-to-ankle distance at rest over the leg's length (default 0.86: bent, room to reach). */
  slack?: number;
}

/** a: half the planted foot's travel as a fraction of the hind leg's length. */
const SPECIES: Record<AnimalSpecies, Species> = {
  dog: {
    hh: 118, hs: 122, bl: 140, rump: 40, chest: 46, belly: 37, drop: 6, fw: [18, 15], hw: [19, 15], thigh: 33, paw: "paw", pawR: 15,
    neck: [38, 62, 34], head: { r: 46, aspect: 1.05, muzzle: "dog", mlen: 28, mh: 30, eye: 0.33 },
    ears: "floppy", earSize: 1, tail: "thin", tailLen: 66, tailW: 10, run: "rotary",
    gaits: { walk: { dur: 0.86, a: 0.36, duty: 0.66 }, trot: { dur: 0.52, a: 0.4, duty: 0.42 }, run: { dur: 0.44, a: 0.46, duty: 0.3 } },
    markings: ["muzzle", "chest"], nose: "#2a201e",
  },
  cat: {
    hh: 80, hs: 78, bl: 104, rump: 27, chest: 28, belly: 24, drop: 2, fw: [11, 9], hw: [12, 9], thigh: 24, paw: "paw", pawR: 9,
    neck: [22, 64, 22], head: { r: 32, aspect: 1.12, muzzle: "cat", mlen: 13, mh: 14, eye: 0.36 },
    ears: "pointy", earSize: 1, tail: "long", tailLen: 92, tailW: 7, run: "rotary",
    gaits: { walk: { dur: 0.9, a: 0.34, duty: 0.66 }, trot: { dur: 0.5, a: 0.38, duty: 0.42 }, run: { dur: 0.36, a: 0.46, duty: 0.28 } },
    markings: ["muzzle", "chest"], nose: "#e58a9a", whiskers: true,
  },
  fox: {
    hh: 104, hs: 106, bl: 118, rump: 29, chest: 32, belly: 26, drop: 3, fw: [11, 9], hw: [13, 9], thigh: 26, paw: "paw", pawR: 9,
    neck: [30, 58, 26], head: { r: 31, aspect: 1.08, muzzle: "fox", mlen: 30, mh: 19, eye: 0.34 },
    ears: "tall", earSize: 1.1, tail: "bushy", tailLen: 96, tailW: 36, run: "rotary",
    gaits: { walk: { dur: 0.8, a: 0.36, duty: 0.66 }, trot: { dur: 0.46, a: 0.42, duty: 0.4 }, run: { dur: 0.38, a: 0.48, duty: 0.28 } },
    markings: ["belly", "chest", "muzzle", "tailTip", "socks", "earTips"], nose: "#2a201e", whiskers: true,
  },
  horse: {
    hh: 300, hs: 312, bl: 250, rump: 74, chest: 78, belly: 72, slack: 0.93, drop: 10, fw: [34, 24], hw: [40, 25], thigh: 74, paw: "hoof", pawR: 21,
    neck: [118, 58, 86], head: { r: 56, aspect: 1, muzzle: "horse", mlen: 84, mh: 62, eye: 0.32 },
    ears: "horse", earSize: 1, tail: "hair", tailLen: 170, tailW: 34, run: "transverse",
    gaits: { walk: { dur: 1.15, a: 0.33, duty: 0.64 }, trot: { dur: 0.72, a: 0.36, duty: 0.44 }, run: { dur: 0.56, a: 0.44, duty: 0.32 } },
    markings: ["blaze", "socks"], nose: "#2a201e",
  },
  hog: {
    hh: 92, hs: 92, bl: 140, rump: 52, chest: 54, belly: 58, drop: 4, fw: [23, 19], hw: [24, 19], thigh: 36, paw: "trotter", pawR: 10,
    neck: [10, 40, 50], head: { r: 46, aspect: 1.08, muzzle: "snout", mlen: 30, mh: 30, eye: 0.24 },
    ears: "flop", earSize: 1, tail: "curl", tailLen: 34, tailW: 5, run: "transverse",
    gaits: { walk: { dur: 0.72, a: 0.32, duty: 0.66 }, trot: { dur: 0.44, a: 0.34, duty: 0.44 }, run: { dur: 0.36, a: 0.4, duty: 0.32 } },
    markings: [], nose: "#c86a7e",
  },
  rabbit: {
    hh: 62, hs: 50, bl: 66, rump: 40, chest: 26, belly: 30, drop: 0, fw: [10, 8], hw: [14, 10], thigh: 34, paw: "foot", pawR: 9, hindPaw: 2.2,
    neck: [12, 70, 24], head: { r: 33, aspect: 1.08, muzzle: "rabbit", mlen: 13, mh: 16, eye: 0.36 },
    ears: "long", earSize: 1.3, tail: "pompom", tailLen: 18, tailW: 14, run: "bound",
    gaits: { walk: { dur: 0.7, a: 0.3, duty: 0.5 }, trot: { dur: 0.5, a: 0.36, duty: 0.4 }, run: { dur: 0.4, a: 0.44, duty: 0.3 } },
    markings: ["muzzle", "chest", "tailTip"], nose: "#e58a9a", teeth: "buck",
  },
  bear: {
    hh: 150, hs: 160, bl: 168, rump: 62, chest: 70, belly: 66, drop: 10, hump: 44, fw: [32, 28], hw: [34, 28], thigh: 52, paw: "claw", pawR: 20,
    neck: [22, 36, 64], head: { r: 46, aspect: 1.05, muzzle: "bear", mlen: 34, mh: 30, eye: 0.22 },
    ears: "round", earSize: 1, tail: "stub", tailLen: 16, tailW: 16, run: "rotary",
    gaits: { walk: { dur: 1.1, a: 0.32, duty: 0.66 }, trot: { dur: 0.66, a: 0.36, duty: 0.44 }, run: { dur: 0.5, a: 0.42, duty: 0.32 } },
    markings: ["muzzle"], nose: "#2a201e",
  },
  sheep: {
    hh: 104, hs: 106, bl: 120, rump: 50, chest: 50, belly: 50, drop: 4, fw: [12, 10], hw: [13, 10], thigh: 22, paw: "hoof", pawR: 8,
    neck: [20, 50, 34], head: { r: 30, aspect: 0.9, muzzle: "sheep", mlen: 34, mh: 26, eye: 0.3 },
    ears: "flop", earSize: 0.8, tail: "stub", tailLen: 14, tailW: 18, run: "transverse",
    gaits: { walk: { dur: 0.85, a: 0.32, duty: 0.66 }, trot: { dur: 0.5, a: 0.36, duty: 0.44 }, run: { dur: 0.42, a: 0.42, duty: 0.32 } },
    markings: [], nose: "#2a201e", wool: true,
  },
  mouse: {
    hh: 38, hs: 34, bl: 52, rump: 20, chest: 17, belly: 18, drop: 2, fw: [6, 5], hw: [7, 5], thigh: 15, paw: "foot", pawR: 5, hindPaw: 1.6,
    neck: [6, 50, 14], head: { r: 20, aspect: 1.1, muzzle: "mouse", mlen: 18, mh: 11, eye: 0.36 },
    ears: "round", earSize: 1.5, tail: "long", tailLen: 72, tailW: 3.5, run: "bound",
    gaits: { walk: { dur: 0.5, a: 0.34, duty: 0.62 }, trot: { dur: 0.34, a: 0.38, duty: 0.42 }, run: { dur: 0.26, a: 0.44, duty: 0.3 } },
    markings: ["belly"], nose: "#e58a9a", whiskers: true, teeth: "buck",
  },
  dragon: {
    hh: 128, hs: 136, bl: 160, rump: 46, chest: 50, belly: 44, drop: 8, fw: [20, 15], hw: [24, 16], thigh: 38, paw: "claw", pawR: 14,
    neck: [62, 52, 42], head: { r: 38, aspect: 1.1, muzzle: "dragon", mlen: 36, mh: 30, eye: 0.32 },
    ears: "fin", earSize: 1, tail: "spade", tailLen: 170, tailW: 24, run: "rotary",
    gaits: { walk: { dur: 1, a: 0.34, duty: 0.66 }, trot: { dur: 0.6, a: 0.38, duty: 0.42 }, run: { dur: 0.48, a: 0.44, duty: 0.3 } },
    markings: ["belly"], nose: "#2a201e", spikes: true, horns: true, wings: true, teeth: "fangs",
  },
};

/** The species `animalCharacter` draws. */
export const ANIMAL_SPECIES = Object.keys(SPECIES) as AnimalSpecies[];

// ------------------------------------------------------------------ gaits

/**
 * A quadruped's gait: each foot planted for `duty` of the cycle (gliding back from +a to −a at the
 * body's speed: no sliding), touching down at its own phase. Hind feet are the `footF` / `footB`
 * IK chains, front feet `handF` / `handB` (F: the near side).
 */
export interface QuadrupedGait {
  /** One cycle (s). */
  dur: number;
  /** Half the planted foot's travel (px). */
  a: number;
  /** The fraction of the cycle each foot is planted (a walk ~0.65, a trot ~0.42, a gallop ~0.3). */
  duty: number;
  /** Touchdown phase of each foot (fraction of the cycle). */
  phases: { hindF: number; hindB: number; foreF: number; foreB: number };
  /** How high the swinging hind and front feet rise (px). */
  lift: { hind: number; fore: number };
  /** Up-and-down of the body (px, half the range), how many bobs a cycle, and the phase of the lowest point. */
  bob: number;
  bobs: number;
  bobPhase: number;
  /** The body rocking nose-down/rump-down once a cycle (degrees, a gallop's seesaw) and its phase (nose lowest). */
  pitch?: number;
  pitchPhase?: number;
  /** The spine flexing (degrees: + arched, gathered) once a cycle and the phase it is most arched. */
  flex?: number;
  flexPhase?: number;
  /** The head nodding (degrees), nods a cycle, and the phase it is lowest. */
  nod: number;
  nods: number;
  nodPhase: number;
  /** The tail swinging (degrees) twice a cycle. */
  tail: number;
  /** Hips and shoulders lowered (px): a stalk, a gallop's reach. */
  crouch?: number;
  /** The front paw curling back in the swing (degrees). */
  fold?: number;
  /** The swinging front foot reaches this fraction of `a` past its landing point (then paws back into it). */
  reach?: number;
  /** Paw length (px): the paw rolls about its toes before lifting. */
  paw?: number;
  /** The neck's own tilt during the gait (degrees: + lowered). */
  neck?: number;
}

const wrap1 = (p: number) => ((p % 1) + 1) % 1;
const rt = (t: number) => Math.round(t * 1e4) / 1e4;
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * One foot's tracks over a cycle (`x`, `y` IK offsets and the paw's rotation), from its touchdown
 * phase: planted from +a back to −a (linear: the ground's speed), rolling onto its toes at the end,
 * then the swing — lifted (the front paw curled back, `fold`), carried forward, reaching past its
 * landing point (`reach`) and set down. Keys are sampled from the curve, wrapped round the loop,
 * with seam keys at 0 and the cycle's end.
 */
function footTracks(g: QuadrupedGait, phase: number, fore: boolean): { x: Tracks[string]; y: Tracks[string]; rot: Tracks[string] } {
  const d = g.dur, a = g.a, duty = g.duty;
  const lift = fore ? g.lift.fore : g.lift.hind;
  const paw = g.paw ?? a * 0.4;
  const rollStart = duty * 0.82;
  const roll = fore ? 14 : 22;
  const at = (lp: number) => {
    if (lp <= duty) {
      const x0 = a - (2 * a * lp) / duty;
      const k = lp <= rollStart ? 0 : (lp - rollStart) / (duty - rollStart);
      const th = (roll * k * k * Math.PI) / 180;
      return { x: x0 + paw * (1 - Math.cos(th)), y: -paw * Math.sin(th) * 0.8, rot: roll * k * k };
    }
    const s = (lp - duty) / (1 - duty);
    if (fore) {
      const fold = g.fold ?? 55;
      const e = smooth(0.12, 0.88, s);
      const reach = (g.reach ?? 0.1) * a * Math.sin(Math.PI * Math.min(1, s / 0.92)) ** 2 * smooth(0.3, 0.8, s);
      const rot = s < 0.7 ? roll * (1 - smooth(0, 0.25, s)) + fold * Math.sin((Math.PI * s) / 0.7) ** 0.8 : -10 * Math.sin((Math.PI * (s - 0.7)) / 0.3);
      return { x: -a + 2 * a * e + reach, y: -lift * Math.sin(Math.PI * s ** 0.8), rot };
    }
    const e = smooth(0.05, 0.95, s);
    const rot = s < 0.25 ? roll + (40 - roll) * Math.sin((Math.PI * s) / 0.5) : 40 * (1 - smooth(0.25, 0.85, s)) - 6 * Math.sin(Math.PI * smooth(0.6, 1, s));
    return { x: -a + 2 * a * e, y: -lift * Math.sin(Math.PI * s) ** 1.1, rot };
  };
  // Local phases of the keys: touchdown, the start of the roll, lift-off, then the swing.
  const local = [0, rollStart, rollStart + (duty - rollStart) / 2, duty, ...[1, 2, 3, 4, 5, 6, 7].map((k) => duty + ((1 - duty) * k) / 8)];
  type K = { t: number; lp: number };
  const keys: K[] = local.map((lp) => {
    const t = rt(wrap1(lp + phase) * d);
    return { lp, t: t >= rt(d) ? 0 : t };
  });
  const seamLp = wrap1(-phase);
  if (!keys.some((k) => k.t === 0 || k.t === rt(d))) keys.push({ lp: seamLp, t: 0 });
  keys.sort((p, q) => p.t - q.t);
  if (keys[0].t !== 0) keys.unshift({ lp: seamLp, t: 0 });
  keys.push({ lp: keys[0].lp, t: rt(d) });
  const planted = (p: K, q: K) => p.lp >= 0 && p.lp < rollStart + 1e-9 && q.lp <= rollStart + 1e-9 && q.lp > p.lp;
  const out = (f: (v: ReturnType<typeof at>) => number, linear: boolean) =>
    keys.map((k, i) => {
      const v = rr(f(at(k.lp)));
      return linear && i > 0 && planted(keys[i - 1], k) ? [k.t, v, "linear"] : [k.t, v];
    });
  return { x: out((v) => v.x, true), y: out((v) => v.y, false), rot: out((v) => v.rot, false) };
}

/** A smooth loop of `f(phase)` sampled `n` times a cycle (with equal seam keys). */
function loopOf(d: number, n: number, f: (p: number) => number): Tracks[string] {
  const keys: (number | string)[][] = [];
  for (let k = 0; k < n; k++) keys.push([rt((k / n) * d), rr(f(k / n))]);
  keys.push([rt(d), keys[0][1]]);
  return keys;
}

/**
 * A quadruped locomotion clip from a gait: the four feet (IK offsets and paw rotations), the body's
 * bob, the gallop's seesaw and spine flex, the head's nod and the tail's swing. `stride` is the body's
 * travel per cycle (2a ÷ duty: the planted feet's speed × the cycle), what `walkTo` and the director
 * match the actor's speed to.
 */
export function quadrupedGait(g: QuadrupedGait): { duration: number; loop: boolean; stride: number; tracks: Tracks } {
  const d = g.dur, TAU = Math.PI * 2;
  const t: Tracks = {};
  const feet: [string, string, number, boolean][] = [["footF", "footF", g.phases.hindF, false], ["footB", "footB", g.phases.hindB, false], ["handF", "handF", g.phases.foreF, true], ["handB", "handB", g.phases.foreB, true]];
  for (const [chain, bone, ph, fore] of feet) {
    const f = footTracks(g, ph, fore);
    t[`ik.${chain}.x`] = f.x;
    t[`ik.${chain}.y`] = f.y;
    t[`bones.${bone}.rotation`] = f.rot;
  }
  const crouch = g.crouch ?? 0;
  const n = Math.max(8, g.bobs * 8);
  t["bones.hips.y"] = loopOf(d, n, (p) => crouch + g.bob * Math.cos(TAU * g.bobs * (p - g.bobPhase)));
  const pitch = (p: number) => (g.pitch ?? 0) * Math.cos(TAU * (p - (g.pitchPhase ?? 0)));
  const flex = (p: number) => (g.flex ?? 0) * Math.cos(TAU * (p - (g.flexPhase ?? 0)));
  if (g.pitch || g.flex) {
    t["bones.hips.rotation"] = loopOf(d, 12, (p) => pitch(p) - flex(p));
    t["bones.body.rotation"] = loopOf(d, 12, (p) => 2 * flex(p));
  }
  // The neck carries the nod and keeps the head steadier than the body (half the body's tilt back).
  const nod = (p: number) => g.nod * Math.cos(TAU * g.nods * (p - g.nodPhase));
  t["bones.neck.rotation"] = loopOf(d, Math.max(8, g.nods * 8), (p) => (g.neck ?? 0) + nod(p) - 0.5 * (pitch(p) + flex(p)));
  t["bones.head.rotation"] = loopOf(d, Math.max(8, g.nods * 8), (p) => -0.4 * nod(p - 0.08));
  t["bones.tail1.rotation"] = loopOf(d, 8, (p) => g.tail * Math.sin(TAU * 2 * p));
  return { duration: d, loop: true, stride: rr((2 * g.a) / g.duty), tracks: t };
}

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

// ------------------------------------------------------------------ builder

/**
 * A four-legged animal from a description: skeleton, drawing, face controls (`emotion`, `look`,
 * `mouth` — a hinged jaw that lip syncs —, `view`), gaits and clips. Measure it for the director with
 * `animalInfo(doc)`; its natural speeds with `animalSpeed(doc)`.
 */
export function animalCharacter(look: AnimalLook): ToonDoc {
  const sp = SPECIES[look.species];
  if (!sp) throw new Error(`animalCharacter: unknown species "${look.species}" (${ANIMAL_SPECIES.join(", ")})`);
  const k = look.size ?? 1;
  const bk = look.build === "chunky" ? 1.18 : look.build === "slim" ? 0.86 : 1;
  const lk = look.legs ?? 1;
  const s = (v: number) => v * k;
  // ---------------------------------------------------------------- measures
  const legGrow = (sp.hh - sp.rump * 0.5) * (lk - 1);
  const hh = s(sp.hh + legGrow), hs = s(sp.hs + legGrow), bl = s(sp.bl);
  const rump = s(sp.rump * bk), chest = s(sp.chest * bk), belly = s(sp.belly * bk), drop = s(sp.drop);
  const pawR = s(sp.pawR), fw = sp.fw.map((v) => s(v * Math.sqrt(bk))) as [number, number], hw = sp.hw.map((v) => s(v * Math.sqrt(bk))) as [number, number];
  const pawF = sp.paw === "hoof" || sp.paw === "trotter" ? pawR * 1.05 : pawR * 0.62;
  const pawH = sp.paw === "foot" ? pawR * 0.5 : pawF;
  const pawLenF = sp.paw === "hoof" || sp.paw === "trotter" ? pawR * 0.3 : pawR * 1.05;
  const pawLenH = pawLenF * (sp.hindPaw ?? 1);
  // Front leg: from the shoulder joint inside the chest, the elbow behind and below it at the bottom
  // of the chest, the forearm upright down to the ankle — bent at rest so the leg has room to reach.
  const S: P = [bl / 2 + chest * 0.12, -hs + chest * 0.05];
  const frontDrop = -S[1] - pawF, Lf = frontDrop / (sp.slack ?? 0.87), Lf1 = Lf * 0.4, Lf2 = Lf * 0.6;
  // The ankle sits where the forearm comes out plumb: the elbow straight above it.
  const elbowY = -pawF - Lf2, elbowDx = Math.sqrt(Math.max(0, Lf1 * Lf1 - (elbowY - S[1]) ** 2));
  const E: P = [S[0] - elbowDx, elbowY];
  const Af: P = [E[0] + Lf2 * 0.06, -pawF];
  // Hind leg: the cannon a little forward of plumb from the hock, the upper leg up and forward to
  // the hip joint (the thigh and stifle are drawn over it).
  const J: P = [-bl / 2 + rump * 0.2, -hh + rump * 0.12];
  const drop2 = -J[1] - pawH;
  const Lh = drop2 / (sp.slack ?? 0.86), Lh1 = Lh * 0.58, Lh2 = Lh * 0.42;
  const cannon = (12 * Math.PI) / 180;
  const hockY = -pawH - Lh2 * Math.cos(cannon);
  const beta = Math.acos(Math.max(-1, Math.min(1, (hockY - J[1]) / Lh1)));
  const H: P = [J[0] - Lh1 * Math.sin(beta), hockY];
  const Ah: P = [H[0] + Lh2 * Math.sin(cannon), -pawH];
  // Neck and head.
  const [nl, na, nw] = [s(sp.neck[0]), sp.neck[1], s(sp.neck[2] * Math.sqrt(bk))];
  const neck0: P = [bl / 2 + chest * 0.25, -hs - chest * 0.35];
  const neck1: P = add(neck0, [nl * Math.cos((na * Math.PI) / 180), -nl * Math.sin((na * Math.PI) / 180)]);
  const hr = s(sp.head.r), hry = hr / sp.head.aspect;
  const hc: P = add(neck1, [hr * 0.18, -hry * 0.32]);
  const mlen = s(sp.head.mlen) * (look.muzzle ?? 1), mh = s(sp.head.mh);
  const mx0 = hc[0] + hr * 0.3, mx1 = mx0 + mlen + hr * 0.45;
  const myb = hc[1] + hry * 0.62, myt = myb - mh;
  const tail0: P = [-bl / 2 - rump * 0.78, -hh - rump * 0.38];

  // ---------------------------------------------------------------- colours
  const coat = look.color;
  const c2 = look.color2 ?? mix(coat, "#fff8ec", 0.65);
  const c3 = look.color3 ?? (look.species === "fox" ? "#2e2622" : c2);
  const marks = new Set(look.markings ?? sp.markings);
  const nose = look.nose ?? sp.nose;
  const hoof = look.hoof ?? (sp.paw === "hoof" || sp.paw === "trotter" ? "#4a3a30" : "#f4ead8");
  const mane = look.mane ?? (look.species === "sheep" ? "#f6f1e6" : shade(coat, 0.55));
  const wingColor = look.wings === true || (look.wings === undefined && sp.wings) ? c2 : (look.wings || undefined);
  const hornColor = look.horns === true || (look.horns === undefined && sp.horns) ? (look.hoof ?? "#f2e6c8") : (look.horns || undefined);
  const palette: Record<string, string> = {
    ink: CRITTER_INK,
    coat, coatFar: shade(coat, 0.84), coat2: c2, coat2Far: shade(c2, 0.86), coat3: c3, coat3Far: shade(c3, 0.86),
    nose, earInner: look.earInner ?? mix(coat, "#f2a0ac", 0.6), mouth: "#5a2028", tongue: "#e86a7a", teeth: "#ffffff",
    hoof, mane, maneFar: shade(mane, 0.85), white: "#ffffff",
    ...(look.collar ? { collar: look.collar, tag: "#f2c94c" } : {}),
    ...(wingColor ? { wing: wingColor, wingFar: shade(wingColor, 0.82), wingBone: shade(coat, 0.8) } : {}),
    ...(hornColor ? { horn: hornColor } : {}),
  };
  const muzzleFill = marks.has("muzzle") ? "palette(coat2)" : "palette(coat)";
  const W = CRITTER_LINE;

  // ---------------------------------------------------------------- skeleton
  const paw = (id: string, parent: string, at: P, l: number) => ({ id, parent, from: at, to: [at[0] + Math.max(1, l), at[1]] as P, inheritRotation: false });
  const Ef = middleJoint(S, Af, Lf1, Lf2, -1), Hk = middleJoint(J, Ah, Lh1, Lh2, -1);
  const off = (p: P, dx: number): P => [p[0] + dx, p[1]];
  // The far legs stand a little behind the near ones in the picture (a hint of depth).
  const farDx = -s(6);
  const nTail = sp.tail === "stub" || sp.tail === "pompom" ? 1 : sp.tail === "curl" ? 4 : 3;
  const tailDir = sp.tail === "hair" ? 105 : sp.tail === "long" ? -150 : sp.tail === "spade" ? 170 : sp.tail === "thin" ? -140 : sp.tail === "bushy" ? 128 : -150;
  const tl = s(sp.tailLen) / nTail;
  const tailPts: P[] = [tail0];
  for (let i = 0; i < nTail; i++) {
    const base = tailPts[i];
    const curl = sp.tail === "curl" ? i * 80 : sp.tail === "long" ? i * 28 : sp.tail === "thin" ? i * 22 : sp.tail === "spade" ? -i * 8 : sp.tail === "hair" ? -i * 6 : sp.tail === "bushy" ? i * 24 : 0;
    const a = ((tailDir + curl) * Math.PI) / 180;
    tailPts.push(add(base, [Math.cos(a) * tl, Math.sin(a) * tl]));
  }
  const earKind = look.ears ?? sp.ears;
  const tailKind = look.tail ?? sp.tail;
  const earNearBase: P = earKind === "floppy" ? add(hc, [-hr * 0.32, -hry * 0.62]) : earKind === "flop" ? add(hc, [hr * 0.05, -hry * 0.82]) : add(hc, [-hr * 0.22, -hry * 0.78]);
  const earFarBase: P = add(earNearBase, [hr * 0.42, -hry * 0.06]);
  const earLen = hr * sp.earSize * (earKind === "long" ? 1.7 : earKind === "tall" ? 1.05 : earKind === "floppy" ? 1.2 : earKind === "round" ? 0.42 : earKind === "horse" ? 0.75 : earKind === "flop" ? 0.85 : earKind === "fin" ? 0.7 : 0.82);
  const earDir = earKind === "floppy" ? 104 : earKind === "flop" ? -20 : earKind === "long" ? -100 : -95;
  const earTip = (b: P, lean: number): P => add(b, [Math.cos(((earDir + lean) * Math.PI) / 180) * earLen, Math.sin(((earDir + lean) * Math.PI) / 180) * earLen]);
  const snout: P = [mx1, myt + mh * 0.4];
  const wingRoot: P = [bl * 0.12, -hs - chest * 0.82];
  const skeleton: Record<string, unknown>[] = [
    { id: "root" },
    { id: "ground", from: [0, 0] },
    { id: "hips", parent: "root", from: [0, -(hh + hs) / 2], to: [-bl / 2, -hh], mass: 3 },
    { id: "body", parent: "hips", from: [0, -(hh + hs) / 2], to: [bl / 2, -hs], mass: 3 },
    { id: "neck", parent: "body", from: neck0, to: neck1, mass: 1.5 },
    { id: "head", parent: "neck", from: neck1, to: snout, mass: 1.2, limits: { rotation: [-40, 40] } },
    { id: "pupils", parent: "head", from: add(hc, [hr * 0.5, -hry * 0.1]) },
    { id: "earF", parent: "head", from: earNearBase, to: earTip(earNearBase, earKind === "floppy" ? 10 : -12), mass: 0.3 },
    { id: "earB", parent: "head", from: earFarBase, to: earTip(earFarBase, earKind === "floppy" ? -25 : 12), mass: 0.3 },
    ...tailPts.slice(0, -1).map((p, i) => ({ id: `tail${i + 1}`, parent: i ? `tail${i}` : "hips", from: p, to: tailPts[i + 1], mass: 0.3 })),
    // Legs: far first.
    { id: "legB1", parent: "hips", from: off(J, farDx), to: off(Hk, farDx), mass: 0.8 },
    { id: "legB2", parent: "legB1", from: off(Hk, farDx), to: off(Ah, farDx), mass: 0.5 },
    paw("footB", "legB2", off(Ah, farDx), pawLenH),
    { id: "armB1", parent: "body", from: off(S, farDx), to: off(Ef, farDx), mass: 0.6 },
    { id: "armB2", parent: "armB1", from: off(Ef, farDx), to: off(Af, farDx), mass: 0.5 },
    paw("handB", "armB2", off(Af, farDx), pawLenF),
    { id: "legF1", parent: "hips", from: J, to: Hk, mass: 0.8 },
    { id: "legF2", parent: "legF1", from: Hk, to: Ah, mass: 0.5 },
    paw("footF", "legF2", Ah, pawLenH),
    { id: "armF1", parent: "body", from: S, to: Ef, mass: 0.6 },
    { id: "armF2", parent: "armF1", from: Ef, to: Af, mass: 0.5 },
    paw("handF", "armF2", Af, pawLenF),
    ...(wingColor ? [
      { id: "wingB", parent: "body", from: off(wingRoot, s(10)), to: add(wingRoot, [-bl * 0.2 + s(10), -s(70)]), mass: 0.4 },
      { id: "wingF", parent: "body", from: wingRoot, to: add(wingRoot, [-bl * 0.25, -s(70)]), mass: 0.4 },
    ] : []),
  ];

  // ---------------------------------------------------------------- art
  const art: Record<string, string> = {};
  const parts: Record<string, unknown>[] = [];
  const st = (fill: string, w = W) => ({ fill, stroke: "palette(ink)", strokeWidth: rr(w) });
  // Shadow.
  art.shadow = ellipse([s(0), 0], bl * 0.55 + rump + chest * 0.5, s(9), `fill="#000000" opacity="0.16"`);
  parts.push({ id: "shadow", type: "rigid", bone: "ground", art: "shadow" });

  // Tail (behind the body).
  const tailBones = tailPts.slice(0, -1).map((_, i) => `tail${i + 1}`);
  const tw = s(sp.tailW);
  const tailFill = "palette(coat)";
  if (tailKind === "stub" || tailKind === "pompom") {
    art.tail = outlined([circle(lerp(tailPts[0], tailPts[1], 0.4), tw * (tailKind === "pompom" ? 1 : 0.8))], tailKind === "pompom" ? (marks.has("tailTip") ? "palette(coat2)" : "palette(white)") : tailFill);
    parts.push({ id: "tail", type: "rigid", bone: "tail1", art: "tail" });
  } else if (tailKind === "bushy") {
    parts.push({ id: "tail", type: "hose", bones: tailBones, width: [tw * 0.45, tw * 0.95, tw, tw * 0.55], ...st(tailFill) });
    if (marks.has("tailTip")) parts.push({ id: "tailTip", type: "hose", bones: [tailBones[tailBones.length - 1]], width: [tw * 0.7, tw * 0.5], ...st("palette(coat2)") });
  } else if (tailKind === "hair") {
    parts.push({ id: "tail", type: "hose", bones: tailBones, width: [tw * 0.5, tw * 0.9, tw * 0.85, tw * 0.4], ...st("palette(mane)") });
  } else {
    const w0 = tailKind === "spade" ? tw : tw;
    parts.push({ id: "tail", type: "hose", bones: tailBones, width: tailKind === "spade" ? [w0, w0 * 0.55, w0 * 0.3, w0 * 0.18] : tailKind === "curl" ? [tw, tw, tw, tw, tw * 0.8] : [w0, w0 * 0.85, w0 * 0.7, w0 * 0.5], ...st(tailFill) });
    if (tailKind === "spade") {
      const tip = tailPts[tailPts.length - 1], prev = tailPts[tailPts.length - 2];
      const u = mul(sub(tip, prev), 1 / len(sub(tip, prev)));
      const nrm: P = [-u[1], u[0]];
      const q = s(16);
      art.spade = outlined([pathEl(`M${rr(tip[0] - u[0] * q * 0.3)} ${rr(tip[1] - u[1] * q * 0.3)} L${rr(tip[0] + nrm[0] * q)} ${rr(tip[1] + nrm[1] * q)} L${rr(tip[0] + u[0] * q * 1.4)} ${rr(tip[1] + u[1] * q * 1.4)} L${rr(tip[0] - nrm[0] * q)} ${rr(tip[1] - nrm[1] * q)} Z`)], "palette(coat2)");
      parts.push({ id: "tailSpade", type: "rigid", bone: tailBones[tailBones.length - 1], art: "spade" });
    }
    if (marks.has("tailTip") && tailKind !== "spade") parts.push({ id: "tailTip", type: "hose", bones: [tailBones[tailBones.length - 1]], width: [w0 * 0.6, w0 * 0.5], ...st("palette(coat2)") });
  }

  // Legs.
  const socks = marks.has("socks");
  const pawArt = (at: P, l: number, fill: string, hind: boolean) => {
    const kind = sp.paw;
    if (kind === "hoof" || kind === "trotter") {
      const w0 = (hind ? hw[1] : fw[1]) * 0.55, w1 = w0 * 1.2, h = pawR * 1.05;
      const d = `M${rr(at[0] - w0)} ${rr(at[1])} L${rr(at[0] + w0)} ${rr(at[1])} L${rr(at[0] + w1 + h * 0.2)} ${rr(at[1] + h)} L${rr(at[0] - w1 + h * 0.05)} ${rr(at[1] + h)} Z`;
      const split = kind === "trotter" ? pathEl(`M${rr(at[0] + h * 0.12)} ${rr(at[1] + h * 0.35)} L${rr(at[0] + h * 0.2)} ${rr(at[1] + h)}`, `fill="none" ${ink(W * 0.8)}`) : "";
      return pathEl(d, `fill="palette(hoof)" ${ink()}`) + split;
    }
    // A rounded paw from the ankle forward (a rabbit's long hind foot), flat on the ground.
    const r0 = kind === "foot" ? pawR * 0.5 : pawR * 0.62;
    const c: P = [at[0] + l * 0.45, at[1] + (kind === "foot" ? 0 : r0 * 0.02)];
    const shape = ellipse(c, l * 0.5 + r0 * 0.75, r0, `fill="${fill}" ${ink()}`);
    const toes = kind === "claw"
      ? [0.55, 0.78, 1].map((f) => pathEl(`M${rr(c[0] + (l * 0.5 + r0 * 0.75) * f - r0 * 0.2)} ${rr(c[1] + r0 * 0.4)} l${rr(r0 * 0.45)} ${rr(r0 * 0.25)}`, `fill="none" stroke="palette(hoof)" stroke-width="${rr(W * 1.1)}" stroke-linecap="round"`)).join("")
      : [0.62, 0.84].map((f) => pathEl(`M${rr(c[0] + (l * 0.5 + r0 * 0.75) * f - r0 * 0.5)} ${rr(c[1] + r0 * 0.15)} l${rr(r0 * 0.1)} ${rr(r0 * 0.75)}`, `fill="none" ${ink(W * 0.7)}`)).join("");
    return shape + toes;
  };
  const thighR = s(sp.thigh * Math.sqrt(bk));
  const leg = (side: "F" | "B", near: boolean) => {
    const far = near ? "" : "Far";
    const coatC = `palette(coat${far})`, sockC = socks ? `palette(coat3${far})` : coatC;
    const hindOff = near ? 0 : farDx, foreOff = hindOff;
    // Hind leg: lower leg, paw, then the thigh over it.
    const hind = [
      { id: `legLow${side}`, type: "hose", bones: [`leg${side}1`, `leg${side}2`], width: [hw[0], hw[1] * 1.05, hw[1] * 0.92], ...st(coatC) },
      ...(socks ? [{ id: `sockH${side}`, type: "hose", bones: [`leg${side}2`], width: [hw[1] * 1.0, hw[1] * 0.92], ...st(sockC) }] : []),
      { id: `pawH${side}`, type: "rigid", bone: `foot${side}`, art: `pawH${side}` },
      { id: `thigh${side}`, type: "hull", points: [{ bone: `leg${side}1`, at: off(add(J, [s(2), -s(2)]), hindOff), r: thighR }, { bone: `leg${side}1`, at: off(lerp(J, Hk, 0.55), hindOff), r: hw[0] * 0.62 }], ...st(coatC) },
    ];
    // The haunch: the front edge of the thigh drawn over the body (near side only).
    if (near) {
      const c = add(J, [s(2), -s(2)]), a0 = (-75 * Math.PI) / 180, a1 = (62 * Math.PI) / 180;
      art.haunch = pathEl(`M${rr(c[0] + Math.cos(a0) * thighR)} ${rr(c[1] + Math.sin(a0) * thighR)} A${rr(thighR)} ${rr(thighR)} 0 0 1 ${rr(c[0] + Math.cos(a1) * thighR)} ${rr(c[1] + Math.sin(a1) * thighR)}`, `fill="none" ${ink()}`);
    }
    art[`pawH${side}`] = pawArt(off(Ah, hindOff), pawLenH, socks ? `palette(coat3${far})` : coatC, true);
    const fore = [
      { id: `legFront${side}`, type: "hose", bones: [`arm${side}1`, `arm${side}2`], width: [fw[0] * 1.2, fw[0], fw[1]], ...st(coatC) },
      ...(socks ? [{ id: `sockF${side}`, type: "hose", bones: [`arm${side}2`], width: [fw[0] * 0.98, fw[1]], ...st(sockC) }] : []),
      { id: `pawF${side}`, type: "rigid", bone: `hand${side}`, art: `pawF${side}` },
    ];
    art[`pawF${side}`] = pawArt(off(Af, foreOff), pawLenF, socks ? `palette(coat3${far})` : coatC, false);
    return { hind, fore };
  };
  const farLegs = leg("B", false), nearLegs = leg("F", true);
  // The far legs hide behind the body; the near front leg comes out from under it; the near thigh
  // is drawn over the body (the haunch reads as a shape).
  parts.push(...farLegs.hind, ...farLegs.fore);
  // The far wing, behind the body.
  const wingArt = (root: P, fill: string, far: boolean) => {
    const w = s(150), h = s(105);
    const tip = add(root, [-w * 0.28, -h]);
    const pts: P[] = [root, add(root, [w * 0.12, -h * 0.55]), tip, add(root, [-w * 0.55, -h * 0.72]), add(root, [-w * 0.5, -h * 0.32]), add(root, [-w * 0.72, -h * 0.28]), add(root, [-w * 0.42, -h * 0.02])];
    let d = `M${rr(pts[0][0])} ${rr(pts[0][1])}`;
    d += ` Q${rr(pts[1][0])} ${rr(pts[1][1] - h * 0.2)} ${rr(tip[0])} ${rr(tip[1])}`;
    d += ` Q${rr(tip[0] - w * 0.12)} ${rr(tip[1] + h * 0.2)} ${rr(pts[3][0])} ${rr(pts[3][1])}`;
    d += ` Q${rr(pts[3][0] + w * 0.02)} ${rr(pts[3][1] + h * 0.22)} ${rr(pts[4][0])} ${rr(pts[4][1])}`;
    d += ` Q${rr(pts[4][0] - w * 0.12)} ${rr(pts[4][1] + h * 0.02)} ${rr(pts[5][0])} ${rr(pts[5][1])}`;
    d += ` Q${rr(pts[5][0] + w * 0.12)} ${rr(pts[5][1] + h * 0.24)} ${rr(pts[6][0])} ${rr(pts[6][1])} Z`;
    const bones = [tip, pts[3], pts[5]].map((q) => pathEl(`M${rr(root[0])} ${rr(root[1])} L${rr(q[0])} ${rr(q[1])}`, `fill="none" stroke="palette(wingBone)" stroke-width="${rr(W * 1.2)}" stroke-linecap="round"`)).join("");
    return pathEl(d, `fill="${fill}" ${ink()}`) + (far ? "" : bones);
  };
  if (wingColor) {
    art.wingB = wingArt(off(wingRoot, s(10)), "palette(wingFar)", true);
    parts.push({ id: "wingB", type: "rigid", bone: "wingB", art: "wingB" });
  }
  // Neck under the body and head.
  const neckPts = [{ bone: "body", at: add(neck0, [-nw * 0.1, nw * 0.45]), r: nw * 0.62 }, { bone: "neck", at: lerp(neck0, neck1, 0.5), r: nw * 0.5 }, { bone: "neck", at: neck1, r: nw * 0.48 }];
  parts.push({ id: "neckShape", type: "hull", points: neckPts, ...st("palette(coat)") });
  parts.push(...nearLegs.fore);
  // Body.
  const bodyPts = [
    { bone: "hips", at: [-bl / 2, -hh] as P, r: rump },
    { bone: "hips", at: [-bl * 0.12, -(hh + hs) / 2 + drop] as P, r: belly },
    { bone: "body", at: [bl * 0.15, -(hh + hs) / 2 + drop * 0.8] as P, r: belly * 0.98 },
    { bone: "body", at: [bl / 2, -hs] as P, r: chest },
    ...(sp.hump ? [{ bone: "body", at: [bl * 0.32, -hs - chest * 0.55] as P, r: s(sp.hump) }] : []),
  ];
  if (sp.spikes) {
    // Spikes along the back, half on the hips, half on the body.
    const spikes = (bone: "hips" | "body", from: number, to: number) => {
      let d = "";
      for (let i = 0; i < 4; i++) {
        const x = from + ((to - from) * (i + 0.5)) / 4;
        const top = bone === "hips" ? -hh - rump * 0.95 : -hs - chest * 0.95;
        const yb = top + s(8), h = s(18 - Math.abs(i - 1.5) * 2);
        d += `M${rr(x - s(9))} ${rr(yb)} L${rr(x - s(2))} ${rr(yb - h)} L${rr(x + s(8))} ${rr(yb)} Z`;
      }
      return pathEl(d, `fill="palette(coat2)" ${ink()}`);
    };
    art.spikesHips = spikes("hips", -bl / 2 - rump * 0.2, -bl * 0.05);
    art.spikesBody = spikes("body", -bl * 0.05, bl / 2 + chest * 0.1);
    parts.push({ id: "spikesHips", type: "rigid", bone: "hips", art: "spikesHips" }, { id: "spikesBody", type: "rigid", bone: "body", art: "spikesBody" });
  }
  parts.push(...nearLegs.hind);
  parts.push({ id: "torso", type: "hull", points: bodyPts, ...st("palette(coat)") });
  if (!sp.wool) parts.push({ id: "haunch", type: "rigid", bone: "legF1", art: "haunch" });
  if (sp.wool) {
    // Wool: a bumpy cloud over the body (the head and legs stay smooth).
    const cloud = (bone: "hips" | "body", cx: number, cy: number, rx: number, ry: number) => {
      const n = 9, pts: string[] = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        pts.push(circle([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry], Math.min(rx, ry) * 0.42));
      }
      pts.push(ellipse([cx, cy], rx, ry));
      return { bone, shapes: pts };
    };
    const a = cloud("hips", -bl * 0.22, -hh + s(2), rump * 1.05, rump * 0.95), b = cloud("body", bl * 0.25, -hs + s(2), chest * 1.05, chest * 0.95);
    art.woolHips = outlined(a.shapes, "palette(mane)");
    art.woolBody = outlined(b.shapes, "palette(mane)");
    parts.push({ id: "woolHips", type: "rigid", bone: "hips", art: "woolHips" }, { id: "woolBody", type: "rigid", bone: "body", art: "woolBody" });
  }
  if (marks.has("belly")) {
    const bb = (hh + hs) / 2 - drop - belly;
    parts.push({ id: "bellyMark", type: "hull", points: [
      { bone: "hips", at: [-bl * 0.18, -bb - belly * 0.4] as P, r: belly * 0.5 },
      { bone: "body", at: [bl * 0.22, -bb - belly * 0.42] as P, r: belly * 0.52 },
    ], fill: "palette(coat2)" });
  }
  if (marks.has("chest")) {
    parts.push({ id: "chestMark", type: "hull", points: [
      { bone: "body", at: [bl / 2 + chest * 0.35, -hs + chest * 0.1] as P, r: chest * 0.55 },
      { bone: "body", at: [bl / 2 + chest * 0.15, -hs + chest * 0.45] as P, r: chest * 0.45 },
    ], fill: "palette(coat2)" });
  }
  if (marks.has("spots")) {
    const spots: [string, P, number, number][] = [["hips", [-bl * 0.42, -hh - rump * 0.25], rump * 0.42, rump * 0.32], ["hips", [-bl * 0.08, -hh + rump * 0.1], belly * 0.34, belly * 0.26], ["body", [bl * 0.3, -hs - chest * 0.15], chest * 0.36, chest * 0.3]];
    spots.forEach(([bone, c, rx, ry], i) => {
      art[`spot${i}`] = ellipse(c, rx, ry, `fill="palette(coat3)"`);
      parts.push({ id: `spot${i}`, type: "rigid", bone, art: `spot${i}` });
    });
  }
  if (marks.has("stripes")) {
    const stripe = (bone: "hips" | "body", x: number, top: number) => pathEl(`M${rr(x - s(4))} ${rr(top)} Q${rr(x + s(4))} ${rr(top + s(14))} ${rr(x - s(2))} ${rr(top + s(26))}`, `fill="none" stroke="palette(coat3)" stroke-width="${rr(s(5))}" stroke-linecap="round"`);
    art.stripesHips = [-0.42, -0.28, -0.14].map((f) => stripe("hips", bl * f, -hh - rump * 0.9)).join("");
    art.stripesBody = [0.05, 0.2, 0.35].map((f) => stripe("body", bl * f, -hs - chest * 0.9)).join("");
    parts.push({ id: "stripesHips", type: "rigid", bone: "hips", art: "stripesHips" }, { id: "stripesBody", type: "rigid", bone: "body", art: "stripesBody" });
  }
  if (look.collar) {
    const c = lerp(neck0, neck1, 0.35), half = nw * 0.55;
    const u = mul(sub(neck1, neck0), 1 / len(sub(neck1, neck0))), n: P = [-u[1], u[0]];
    const a = add(c, mul(n, -half)), b = add(c, mul(n, half * 1.05));
    art.collar = pathEl(`M${rr(a[0])} ${rr(a[1])} L${rr(b[0])} ${rr(b[1])}`, `fill="none" stroke="palette(ink)" stroke-width="${rr(s(9) + W * 2)}" stroke-linecap="round"`) +
      pathEl(`M${rr(a[0])} ${rr(a[1])} L${rr(b[0])} ${rr(b[1])}`, `fill="none" stroke="palette(collar)" stroke-width="${rr(s(9))}" stroke-linecap="round"`) +
      circle(add(b, mul(n, s(7))), s(6), `fill="palette(tag)" ${ink()}`);
    parts.push({ id: "collar", type: "rigid", bone: "neck", art: "collar" });
  }
  if (look.species === "horse" || look.mane) {
    // A mane along the top of the neck.
    const u = mul(sub(neck1, neck0), 1 / len(sub(neck1, neck0))), n: P = [u[1], -u[0]];
    const pts: P[] = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const base = lerp(add(neck0, mul(u, -nw * 0.2)), add(neck1, mul(u, nw * 0.1)), i / steps);
      pts.push(add(base, mul(n, nw * 0.45)));
      if (i < steps) pts.push(add(lerp(add(neck0, mul(u, -nw * 0.2)), add(neck1, mul(u, nw * 0.1)), (i + 0.5) / steps), add(mul(n, nw * 0.78), mul(u, -nw * 0.12))));
    }
    const back = [add(neck1, mul(n, nw * 0.1)), add(neck0, mul(n, nw * 0.05))];
    art.mane = pathEl(`M${pts.map((q) => `${rr(q[0])} ${rr(q[1])}`).join(" L")} L${back.map((q) => `${rr(q[0])} ${rr(q[1])}`).join(" L")} Z`, `fill="palette(mane)" ${ink()}`);
    parts.push({ id: "mane", type: "rigid", bone: "neck", art: "mane" });
  }

  // Head ---------------------------------------------------------------------------------------
  const earArt = (b: P, tip: P, near: boolean) => {
    const fill = near ? "palette(coat)" : "palette(coatFar)";
    const tipFill = marks.has("earTips") ? (near ? "palette(coat3)" : "palette(coat3Far)") : fill;
    const u = mul(sub(tip, b), 1 / len(sub(tip, b))), n: P = [-u[1], u[0]];
    const L = len(sub(tip, b));
    const w = earKind === "long" ? L * 0.24 : earKind === "floppy" ? L * 0.27 : earKind === "round" ? L : earKind === "horse" ? L * 0.3 : earKind === "fin" ? L * 0.35 : L * 0.42;
    if (earKind === "round") {
      const c = add(b, mul(u, L * 0.55));
      return outlined([circle(c, L * 0.62)], fill) + circle(c, L * 0.34, `fill="palette(earInner)"`);
    }
    const p1 = add(b, mul(n, w)), p2 = add(b, mul(n, -w));
    const bulge = earKind === "floppy" || earKind === "long" ? 0.75 : earKind === "fin" ? 0.2 : 0.35;
    const c1 = add(add(b, mul(u, L * 0.6)), mul(n, w * (1 + bulge * 0.4))), c2 = add(add(b, mul(u, L * 0.6)), mul(n, -w * (1 + bulge * 0.4)));
    const d = `M${rr(p1[0])} ${rr(p1[1])} Q${rr(c1[0])} ${rr(c1[1])} ${rr(tip[0])} ${rr(tip[1])} Q${rr(c2[0])} ${rr(c2[1])} ${rr(p2[0])} ${rr(p2[1])} Z`;
    const inner = earKind === "floppy" || earKind === "flop" ? "" : pathEl(`M${rr(b[0] + n[0] * w * 0.45 + u[0] * L * 0.12)} ${rr(b[1] + n[1] * w * 0.45 + u[1] * L * 0.12)} Q${rr(lerp(b, tip, 0.6)[0] + n[0] * w * 0.5)} ${rr(lerp(b, tip, 0.6)[1] + n[1] * w * 0.5)} ${rr(lerp(b, tip, 0.86)[0])} ${rr(lerp(b, tip, 0.86)[1])} Q${rr(lerp(b, tip, 0.6)[0] - n[0] * w * 0.4)} ${rr(lerp(b, tip, 0.6)[1] - n[1] * w * 0.4)} ${rr(b[0] - n[0] * w * 0.4 + u[0] * L * 0.12)} ${rr(b[1] - n[1] * w * 0.4 + u[1] * L * 0.12)} Z`, `fill="palette(earInner)"`);
    const tipMark = tipFill !== fill ? pathEl(`M${rr(lerp(b, tip, 0.62)[0] + n[0] * w * 0.62)} ${rr(lerp(b, tip, 0.62)[1] + n[1] * w * 0.62)} Q${rr(lerp(b, tip, 0.8)[0] + n[0] * w * 0.5)} ${rr(lerp(b, tip, 0.8)[1] + n[1] * w * 0.5)} ${rr(tip[0])} ${rr(tip[1])} Q${rr(lerp(b, tip, 0.8)[0] - n[0] * w * 0.5)} ${rr(lerp(b, tip, 0.8)[1] - n[1] * w * 0.5)} ${rr(lerp(b, tip, 0.62)[0] - n[0] * w * 0.62)} ${rr(lerp(b, tip, 0.62)[1] - n[1] * w * 0.62)} Z`, `fill="${tipFill}" ${ink()}`) : "";
    return pathEl(d, `fill="${fill}" ${ink()}`) + (near || earKind !== "floppy" ? inner : "") + tipMark;
  };
  const eNear = skeleton.find((b) => b.id === "earF") as { from: P; to: P }, eFar = skeleton.find((b) => b.id === "earB") as { from: P; to: P };
  art.earFar = earArt(eFar.from, eFar.to, false);
  art.earNear = earArt(eNear.from, eNear.to, true);
  // Horns (behind the far ear and over the head).
  if (hornColor) {
    const horn = (b: P, lean: number) => {
      const tip = add(b, [Math.cos(((-120 + lean) * Math.PI) / 180) * hr * 0.9, Math.sin(((-120 + lean) * Math.PI) / 180) * hr * 0.9]);
      const w = hr * 0.16;
      return pathEl(`M${rr(b[0] - w)} ${rr(b[1])} Q${rr(b[0] - w * 1.5)} ${rr((b[1] + tip[1]) / 2)} ${rr(tip[0])} ${rr(tip[1])} Q${rr(b[0] + w * 0.8)} ${rr((b[1] + tip[1]) / 2)} ${rr(b[0] + w)} ${rr(b[1])} Z`, `fill="palette(horn)" ${ink()}`);
    };
    art.hornFar = horn(add(hc, [hr * 0.15, -hry * 0.8]), 0);
    art.hornNear = horn(add(hc, [-hr * 0.25, -hry * 0.75]), -8);
  }
  // The head: the cranium and the upper muzzle, one outline.
  const muzzlePath = (() => {
    const kind = sp.head.muzzle;
    const back: P = [mx0 - hr * 0.35, myt - mh * 0.15];
    const C0: P = [mx0 + (kind === "cat" || kind === "rabbit" || kind === "mouse" ? mlen * 0.1 : mlen * 0.18), myb];
    const tipH = kind === "fox" || kind === "mouse" ? 0.55 : kind === "horse" ? 1.05 : 1;
    const topF: P = [mx1 - mh * 0.5 * tipH, myt + (kind === "fox" || kind === "mouse" ? mh * 0.38 : kind === "horse" ? -mh * 0.05 : mh * 0.05)];
    const frontY = myt + mh * (kind === "fox" || kind === "mouse" ? 0.68 : 0.5);
    const front: P = [mx1, frontY];
    const lowF: P = [mx1 - mh * 0.35 * tipH, myb];
    return `M${rr(back[0])} ${rr(back[1])} C${rr(back[0] + mlen * 0.3)} ${rr(myt - mh * 0.08)} ${rr(topF[0] - mlen * 0.3)} ${rr(topF[1] - (kind === "fox" ? mh * 0.18 : 0))} ${rr(topF[0])} ${rr(topF[1])}` +
      ` C${rr(front[0] - mh * 0.05)} ${rr(topF[1])} ${rr(front[0])} ${rr(front[1] - mh * 0.25 * tipH)} ${rr(front[0])} ${rr(front[1])}` +
      ` C${rr(front[0])} ${rr(front[1] + mh * 0.3 * tipH)} ${rr(lowF[0] + mh * 0.1)} ${rr(lowF[1])} ${rr(lowF[0])} ${rr(lowF[1])}` +
      ` L${rr(C0[0])} ${rr(C0[1])} Q${rr(back[0] - hr * 0.05)} ${rr(myb)} ${rr(back[0])} ${rr(back[1])} Z`;
  })();
  const cranium = ellipse(hc, hr, hry);
  const cheek = sp.head.muzzle === "cat" || sp.head.muzzle === "rabbit" || sp.head.muzzle === "bear" || sp.head.muzzle === "mouse" ? ellipse(add(hc, [hr * 0.45, hry * 0.38]), hr * 0.55, hry * 0.42) : "";
  art.head = outlined([cranium, cheek, pathEl(muzzlePath)].filter(Boolean), "palette(coat)");
  if (marks.has("muzzle")) art.head += pathEl(muzzlePath, `fill="${muzzleFill}"`) + (cheek ? cheek.replace("/>", ` fill="${muzzleFill}"/>`) : "");
  if (marks.has("blaze")) art.head += pathEl(`M${rr(hc[0] + hr * 0.2)} ${rr(hc[1] - hry * 0.5)} Q${rr(mx0 + mlen * 0.5)} ${rr(myt - mh * 0.05)} ${rr(mx1 - mh * 0.55)} ${rr(myt + mh * 0.15)} L${rr(mx1 - mh * 0.7)} ${rr(myt + mh * 0.32)} Q${rr(mx0 + mlen * 0.4)} ${rr(myt + mh * 0.1)} ${rr(hc[0] + hr * 0.1)} ${rr(hc[1] - hry * 0.3)} Z`, `fill="palette(coat2)"`);
  if (marks.has("patch")) art.head += ellipse(add(hc, [hr * 0.38, -hry * 0.12]), hr * 0.42, hry * 0.4, `fill="palette(coat3)"`);
  // Nose.
  const kind = sp.head.muzzle;
  const noseArt = (() => {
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
  art.nose = noseArt;
  const whiskers = look.whiskers ?? sp.whiskers;
  if (whiskers) {
    const c: P = [mx1 - mh * 0.5, myt + mh * 0.6];
    art.whiskers = [-0.25, 0, 0.25].map((a) => pathEl(`M${rr(c[0])} ${rr(c[1])} q${rr(hr * 0.35)} ${rr(-hr * 0.05 + a * hr * 0.4)} ${rr(hr * 0.7)} ${rr(a * hr * 0.9)}`, `fill="none" ${ink(W * 0.55)}`)).join("");
  }
  // Eyes, brows, mouth.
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
  const fillJaw = muzzleFill;
  // Head part order.
  if (art.hornFar) parts.push({ id: "hornFar", type: "rigid", bone: "head", art: "hornFar" });
  parts.push({ id: "earFar", type: "rigid", bone: "earB", art: "earFar" });
  parts.push({ id: "head", type: "rigid", bone: "head", art: "head" });
  if (art.hornNear) parts.push({ id: "hornNear", type: "rigid", bone: "head", art: "hornNear" });
  parts.push(
    { id: "mouth", type: "morph", bone: "head", base: jm.mouth.base, shapes: jm.mouth.shapes, fill: "palette(mouth)", stroke: "palette(ink)", strokeWidth: rr(W * 0.8) },
    { id: "teeth", type: "morph", bone: "head", base: jm.teeth.base, shapes: jm.teeth.shapes, fill: "palette(teeth)", clip: "mouth" },
    { id: "tongue", type: "morph", bone: "head", base: jm.tongue.base, shapes: jm.tongue.shapes, fill: "palette(tongue)", clip: "mouth" },
    { id: "jaw", type: "morph", bone: "head", base: jm.jaw.base, shapes: jm.jaw.shapes, fill: fillJaw, stroke: "palette(ink)", strokeWidth: rr(W) },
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

  // ---------------------------------------------------------------- front and back views
  // Front: the head turned to the camera, symmetric; the body foreshortened behind it, the legs
  // under it side by side. Back: the rump, the tail, the back of the head.
  const fcx = bl * 0.22, frontHead: P = [fcx, hc[1] + hry * 0.1];
  const frontArt = () => {
    const c = frontHead;
    const muz: P = add(c, [0, hry * 0.42]);
    const mw = hr * (kind === "horse" ? 0.55 : kind === "fox" || kind === "mouse" ? 0.38 : kind === "cat" || kind === "rabbit" ? 0.45 : 0.5);
    const mhh = hry * (kind === "horse" ? 0.7 : kind === "snout" ? 0.32 : 0.36);
    const muzzle = kind === "horse" ? ellipse(add(muz, [0, hry * 0.35]), mw, mhh) : ellipse(muz, mw, mhh);
    const head = outlined([ellipse(c, hr * 1.02, hry), muzzle], "palette(coat)");
    const muzzleMark = marks.has("muzzle") ? (kind === "horse" ? ellipse(add(muz, [0, hry * 0.35]), mw, mhh, `fill="palette(coat2)"`) : ellipse(muz, mw, mhh, `fill="palette(coat2)"`)) : "";
    const blaze = marks.has("blaze") ? pathEl(`M${rr(c[0] - hr * 0.12)} ${rr(c[1] - hry * 0.6)} L${rr(c[0] + hr * 0.12)} ${rr(c[1] - hry * 0.6)} L${rr(c[0] + hr * 0.18)} ${rr(muz[1] + hry * 0.3)} L${rr(c[0] - hr * 0.18)} ${rr(muz[1] + hry * 0.3)} Z`, `fill="palette(coat2)"`) : "";
    const noseY = kind === "horse" ? muz[1] + hry * 0.55 : kind === "snout" ? muz[1] : muz[1] - mhh * 0.35;
    const noseF = kind === "snout"
      ? ellipse([c[0], noseY], mw * 0.75, mhh * 0.75, `fill="palette(nose)" ${ink()}`) + ellipse([c[0] - mw * 0.25, noseY], mw * 0.12, mhh * 0.25, `fill="palette(ink)"`) + ellipse([c[0] + mw * 0.25, noseY], mw * 0.12, mhh * 0.25, `fill="palette(ink)"`)
      : kind === "horse"
        ? ellipse([c[0] - mw * 0.45, noseY], mw * 0.14, mhh * 0.18, `fill="palette(ink)"`) + ellipse([c[0] + mw * 0.45, noseY], mw * 0.14, mhh * 0.18, `fill="palette(ink)"`)
        : ellipse([c[0], noseY], mw * (kind === "cat" || kind === "rabbit" || kind === "mouse" ? 0.25 : 0.42), mw * (kind === "cat" || kind === "rabbit" || kind === "mouse" ? 0.18 : 0.3), `fill="palette(nose)" ${ink(W * 0.8)}`);
    return { head: head + muzzleMark + blaze, nose: noseF, mouthY: kind === "horse" ? muz[1] + hry * 0.78 : muz[1] + mhh * 0.45, mouthW: Math.min(mw * 0.9, hr * 0.42) };
  };
  const fa = frontArt();
  art.headFront = fa.head;
  art.noseFront = fa.nose;
  const fEyeY = frontHead[1] - hry * 0.18, fEyeDx = erx * 1.15;
  const fEyes = eyePair({ near: [frontHead[0] - fEyeDx, fEyeY], far: [frontHead[0] + fEyeDx, fEyeY], rx: erx, ry: ery, farScale: [1, 1], look: [0, 0.08], lid: "palette(coat)" });
  Object.assign(art, Object.fromEntries(Object.entries(fEyes.variants).map(([v, a]) => [`eyeF_${v}`, a])));
  art.pupilsFront = fEyes.pupils;
  art.lidsFront = fEyes.lids;
  const fBrows = browPair({ near: [frontHead[0] - fEyeDx, fEyeY], far: [frontHead[0] + fEyeDx, fEyeY], rx: erx, ry: ery });
  const fm = frontMouth([frontHead[0] - fa.mouthW, fa.mouthY], [frontHead[0] + fa.mouthW, fa.mouthY], Math.max(0.5, hr / 50));
  const earFront = (sideSign: number, near: boolean, at: P = frontHead) => {
    const b: P = add(at, [sideSign * hr * (earKind === "floppy" || earKind === "flop" ? 0.82 : 0.55), -hry * (earKind === "floppy" ? 0.55 : 0.78)]);
    const ang = earKind === "floppy" ? 90 + sideSign * -18 : earKind === "flop" ? 90 + sideSign * -80 : -90 + sideSign * (earKind === "long" ? 12 : 28);
    const tip = add(b, [Math.cos((ang * Math.PI) / 180) * earLen, Math.sin((ang * Math.PI) / 180) * earLen]);
    return earArt(b, tip, near);
  };
  art.earsFront = earFront(-1, true) + earFront(1, true);
  // A leg seen from the front or the back: tapering to the paw (a hoof, or a round paw), the top
  // hidden in the body.
  const upright = (x: number, top: number, w: number, fill: string, pFill: string) => {
    const w1 = w * 0.78;
    const leg = pathEl(`M${rr(x - w / 2)} ${rr(top)} C${rr(x - w / 2)} ${rr(top * 0.6 - pawF * 0.4)} ${rr(x - w1 / 2)} ${rr(-pawF * 1.6)} ${rr(x - w1 / 2)} ${rr(-pawF)} L${rr(x + w1 / 2)} ${rr(-pawF)} C${rr(x + w1 / 2)} ${rr(-pawF * 1.6)} ${rr(x + w / 2)} ${rr(top * 0.6 - pawF * 0.4)} ${rr(x + w / 2)} ${rr(top)} Z`, `fill="${fill}" ${ink()}`);
    const foot = sp.paw === "hoof" || sp.paw === "trotter"
      ? pathEl(`M${rr(x - w1 * 0.5)} ${rr(-pawF)} L${rr(x + w1 * 0.5)} ${rr(-pawF)} L${rr(x + w1 * 0.62)} 0 L${rr(x - w1 * 0.62)} 0 Z`, `fill="palette(hoof)" ${ink()}`)
      : ellipse([x, -pawF * 0.6], w1 * 0.72, pawF * 0.62, `fill="${pFill}" ${ink()}`);
    return leg + foot;
  };
  const woolCloud = (c: P, rx: number, ry: number) => {
    const shapes: string[] = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      shapes.push(circle([c[0] + Math.cos(a) * rx, c[1] + Math.sin(a) * ry], Math.min(rx, ry) * 0.42));
    }
    shapes.push(ellipse(c, rx, ry));
    return outlined(shapes, "palette(mane)");
  };
  // The body seen from the front: the chest, the front legs side by side, the hind legs farther apart behind.
  const bodyFront = (() => {
    const cy = -hs + chest * 0.1, chestW = chest * 0.95;
    const hips = ellipse([fcx, -hh - rump * 0.2], rump * 1.0, rump * 0.85, `fill="palette(coatFar)" ${ink()}`);
    const chestE = ellipse([fcx, cy], chestW, chest * 1.05, `fill="palette(coat)" ${ink()}`);
    const chestMark = marks.has("chest") || marks.has("belly") ? ellipse([fcx, cy + chest * 0.25], chestW * 0.55, chest * 0.7, `fill="palette(coat2)"`) : "";
    const sockFill = socks ? "palette(coat3)" : "palette(coat)", sockFar = socks ? "palette(coat3Far)" : "palette(coatFar)";
    const hindLegs = [-1, 1].map((sg) => upright(fcx + sg * rump * 0.62, -hh + rump * 0.3, hw[1] * 1.15, sockFar, sockFar)).join("");
    const foreLegs = [-1, 1].map((sg) => upright(fcx + sg * chestW * 0.48, cy + chest * 0.4, fw[0] * 1.05, sockFill, sockFill)).join("");
    // A long neck from the chest up to the head.
    const neckF = nl > hr * 0.6 ? pathEl(`M${rr(fcx - nw * 0.42)} ${rr(cy - chest * 0.5)} L${rr(fcx - nw * 0.36)} ${rr(frontHead[1])} L${rr(fcx + nw * 0.36)} ${rr(frontHead[1])} L${rr(fcx + nw * 0.42)} ${rr(cy - chest * 0.5)} Z`, `fill="palette(coat)" ${ink()}`) : "";
    const wool = sp.wool ? woolCloud([fcx, cy - chest * 0.1], chestW * 1.05, chest * 1.0) : "";
    return { back: hips + hindLegs, front: foreLegs + chestE + chestMark + wool + neckF };
  })();
  art.bodyFrontBack = bodyFront.back;
  art.bodyFront = bodyFront.front;
  // Back view: the rump and the tail toward the camera, the back of the head above.
  const backArt = (() => {
    const cx = -bl * 0.05;
    const foreLegs = [-1, 1].map((sg) => upright(cx + sg * chest * 0.45, -hs + chest * 0.3, fw[0], "palette(coatFar)", "palette(coatFar)")).join("");
    const chestB = ellipse([cx, -hs - chest * 0.1], chest * 0.9, chest, `fill="palette(coatFar)" ${ink()}`);
    const neckB = nl > hr * 0.6 ? pathEl(`M${rr(cx - nw * 0.42)} ${rr(-hs - chest * 0.5)} L${rr(cx - nw * 0.36)} ${rr(hc[1] + hry * 0.1)} L${rr(cx + nw * 0.36)} ${rr(hc[1] + hry * 0.1)} L${rr(cx + nw * 0.42)} ${rr(-hs - chest * 0.5)} Z`, `fill="palette(coatFar)" ${ink()}`) : "";
    const headB = outlined([ellipse([cx, hc[1] + hry * 0.1], hr, hry)], "palette(coatFar)");
    const earsB = earFront(-1, false, [cx, hc[1] + hry * 0.1]) + earFront(1, false, [cx, hc[1] + hry * 0.1]);
    const rumpE = sp.wool ? woolCloud([cx, -hh - rump * 0.05], rump * 1.05, rump) : ellipse([cx, -hh - rump * 0.05], rump * 1.05, rump, `fill="palette(coat)" ${ink()}`);
    const hindLegs = [-1, 1].map((sg) => upright(cx + sg * rump * 0.6, -hh + rump * 0.4, hw[1] * 1.15, socks ? "palette(coat3)" : "palette(coat)", socks ? "palette(coat3)" : "palette(coat)")).join("");
    const mane = look.species === "horse" || look.mane ? pathEl(`M${rr(cx - nw * 0.12)} ${rr(-hs - chest * 0.6)} L${rr(cx - nw * 0.1)} ${rr(hc[1] + hry * 0.4)} L${rr(cx + nw * 0.1)} ${rr(hc[1] + hry * 0.4)} L${rr(cx + nw * 0.12)} ${rr(-hs - chest * 0.6)} Z`, `fill="palette(mane)" ${ink()}`) : "";
    return { far: foreLegs + chestB + neckB + mane, head: earsB.replace(/palette\(coat\)/g, "palette(coatFar)") + headB, rump: hindLegs + rumpE };
  })();
  art.backFar = backArt.far;
  art.backHead = backArt.head;
  art.backRump = backArt.rump;
  // Back: the tail drawn from behind (centred on the rump, up or hanging).
  const tailBack = (() => {
    const c: P = [-bl * 0.05, -hh - rump * 0.35];
    if (tailKind === "stub" || tailKind === "pompom") return outlined([circle(c, tw * 0.9)], tailKind === "pompom" ? "palette(white)" : "palette(coat)");
    const up = tailKind === "hair" || tailKind === "spade" || tailKind === "bushy" ? 1 : -1;
    const L = s(sp.tailLen) * 0.7;
    const w = tailKind === "bushy" ? tw * 0.9 : tailKind === "hair" ? tw * 0.8 : tw * 0.8;
    const end: P = add(c, [s(6), up * L]);
    return pathEl(`M${rr(c[0] - w / 2)} ${rr(c[1])} Q${rr(c[0] - w)} ${rr((c[1] + end[1]) / 2)} ${rr(end[0])} ${rr(end[1])} Q${rr(c[0] + w)} ${rr((c[1] + end[1]) / 2)} ${rr(c[0] + w / 2)} ${rr(c[1])} Z`, `fill="${tailKind === "hair" ? "palette(mane)" : "palette(coat)"}" ${ink()}`);
  })();
  art.tailBack = tailBack;

  const frontParts = [
    { before: "torso", part: { id: "bodyFrontBack", type: "rigid", bone: "hips", art: "bodyFrontBack" } },
    { part: { id: "bodyFront", type: "rigid", bone: "body", art: "bodyFront" } },
    { part: { id: "earsFront", type: "rigid", bone: "head", art: "earsFront" } },
    { part: { id: "headFront", type: "rigid", bone: "head", art: "headFront" } },
    { part: { id: "noseFront", type: "rigid", bone: "head", art: "noseFront" } },
    { part: { id: "mouthFront", type: "morph", bone: "head", base: fm.mouth.base, shapes: fm.mouth.shapes, fill: "palette(mouth)", stroke: "palette(ink)", strokeWidth: rr(W * 0.8) } },
    { part: { id: "tongueFront", type: "morph", bone: "head", base: fm.tongue.base, shapes: fm.tongue.shapes, fill: "palette(tongue)", clip: "mouthFront" } },
    { part: { id: "eyesFront", type: "switch", bone: "head", variants: { open: "eyeF_open", wide: "eyeF_wide", closed: "eyeF_closed", happy: "eyeF_happy", half: "eyeF_half" }, default: "open" } },
    { part: { id: "pupilsFront", type: "rigid", bone: "pupils", art: "pupilsFront", visibleWhen: { part: "eyesFront", variant: ["open", "wide", "half"] } } },
    { part: { id: "lidsFront", type: "rigid", bone: "head", art: "lidsFront", visibleWhen: { part: "eyesFront", variant: "half" } } },
    { part: { id: "browsFront", type: "morph", bone: "head", base: fBrows.base, shapes: fBrows.shapes, fill: "none", stroke: "palette(ink)", strokeWidth: rr(W * 1.3) } },
  ];
  const backParts = [
    { part: { id: "backFar", type: "rigid", bone: "body", art: "backFar" } },
    { part: { id: "backHead", type: "rigid", bone: "head", art: "backHead" } },
    { part: { id: "backRump", type: "rigid", bone: "hips", art: "backRump" } },
    { part: { id: "tailBack", type: "rigid", bone: "tail1", art: "tailBack" } },
  ];
  // Everything the profile draws is profile-only (the views draw their own); the pupils and lids keep
  // their own condition (the eyes' variant) and get the view as a second one below.
  const gated = new Set(["pupils", "lids"]);
  const profileParts = parts.filter((p) => p.id !== "shadow" && !gated.has(p.id as string)).map((p) => p.id as string);

  // ---------------------------------------------------------------- gaits
  const L = Lh; // the hind leg's length sets the strides
  const g = sp.gaits;
  const pawLen = pawLenF;
  // How far a gait lowers the body so the legs reach their extreme stance positions (97% straight).
  const crouchFor = (a: number, bob = 0) => {
    const need = (root: P, ankle: P, l: number) => {
      const h = ankle[1] - root[1], dx = Math.abs(ankle[0] - root[0]) + a;
      return Math.max(0, h + bob - Math.sqrt(Math.max(0, (l * 0.97) ** 2 - dx * dx)));
    };
    return rr(Math.max(need(S, Af, Lf1 + Lf2), need(J, Ah, Lh1 + Lh2)));
  };
  const runPhases = sp.run === "bound"
    ? { hindF: 0, hindB: 0.04, foreF: 0.5, foreB: 0.6 }
    : sp.run === "transverse"
      ? { hindB: 0, hindF: 0.1, foreB: 0.4, foreF: 0.5 }
      : { hindB: 0, hindF: 0.08, foreF: 0.45, foreB: 0.53 };
  const walkGait: QuadrupedGait = {
    dur: g.walk.dur, a: rr(g.walk.a * L), duty: g.walk.duty,
    phases: look.species === "rabbit" || look.species === "mouse" ? { hindF: 0, hindB: 0.05, foreF: 0.5, foreB: 0.62 } : { hindF: 0, foreF: 0.25, hindB: 0.5, foreB: 0.75 },
    lift: { hind: rr(L * 0.16), fore: rr(L * 0.2) }, bob: rr(s(1.6)), bobs: 2, bobPhase: 0.05,
    nod: look.species === "horse" ? 4 : 2.5, nods: 2, nodPhase: 0.3, tail: 4, fold: 50, reach: 0.06, paw: pawLen, crouch: crouchFor(g.walk.a * L),
  };
  if (look.species === "rabbit" || look.species === "mouse") Object.assign(walkGait, { bobs: 1, bob: rr(s(5)), bobPhase: 0.1, pitch: 4, pitchPhase: 0.6, nods: 1, nodPhase: 0.6, lift: { hind: rr(L * 0.24), fore: rr(L * 0.22) } });
  const trotGait: QuadrupedGait = {
    dur: g.trot.dur, a: rr(g.trot.a * L), duty: g.trot.duty,
    phases: sp.run === "bound" ? { hindF: 0, hindB: 0.03, foreF: 0.5, foreB: 0.56 } : { hindF: 0, foreB: 0, hindB: 0.5, foreF: 0.5 },
    lift: { hind: rr(L * 0.22), fore: rr(L * 0.3) }, bob: rr(s(3)), bobs: 2, bobPhase: 0.2,
    nod: 1.5, nods: 2, nodPhase: 0.25, tail: 6, fold: 75, reach: 0.12, paw: pawLen, crouch: crouchFor(g.trot.a * L),
  };
  if (sp.run === "bound") Object.assign(trotGait, { bobs: 1, bob: rr(s(7)), bobPhase: 0.15, pitch: 6, pitchPhase: 0.6, flex: 6, flexPhase: 0.95, nods: 1 });
  const runGait: QuadrupedGait = {
    dur: g.run.dur, a: rr(g.run.a * L), duty: g.run.duty, phases: runPhases,
    lift: { hind: rr(L * 0.3), fore: rr(L * 0.42) }, bob: rr(L * 0.11), bobs: 1, bobPhase: sp.run === "transverse" ? 0.3 : 0.25,
    pitch: sp.run === "transverse" ? 5 : 4, pitchPhase: 0.62,
    flex: sp.run === "transverse" ? 2 : 9, flexPhase: sp.run === "transverse" ? 0.95 : 0.92,
    nod: sp.run === "transverse" ? 6 : 3, nods: 1, nodPhase: 0.55, tail: 8, fold: 95, reach: 0.18, paw: pawLen, crouch: crouchFor(g.run.a * L, -L * 0.07), neck: 6,
  };
  // Small bounders (a rabbit, a mouse) leap: the whole body rises well above its short legs.
  if (sp.run === "bound" && L < 90) Object.assign(runGait, { bob: rr(L * 0.24), crouch: rr(crouchFor(g.run.a * L) - L * 0.2), lift: { hind: rr(L * 0.45), fore: rr(L * 0.55) }, pitch: 10, flex: 14 });
  const sneakGait: QuadrupedGait = {
    ...walkGait, phases: { hindF: 0, foreF: 0.25, hindB: 0.5, foreB: 0.75 }, dur: rr(g.walk.dur * 1.7), a: rr(g.walk.a * L * 0.85), duty: 0.75,
    lift: { hind: rr(L * 0.12), fore: rr(L * 0.18) }, bob: rr(s(0.8)), bobs: 2, bobPhase: 0.05, pitch: 0, flex: 0,
    crouch: rr(crouchFor(g.walk.a * L * 0.85) + L * 0.16), nod: 1, tail: 2, neck: 14, fold: 60,
  };
  const clips: Record<string, unknown> = {
    walk: quadrupedGait(walkGait),
    trot: quadrupedGait(trotGait),
    run: quadrupedGait(runGait),
    sneak: quadrupedGait(sneakGait),
  };
  clips.gallop = clips.run;
  Object.assign(clips, animalActions({ hh, hs, bl, rump, chest, belly, drop, S, J, Af, Ah, Lf: [Lf1, Lf2], Lh: [Lh1, Lh2], pawH, pawF, species: look.species, wings: !!wingColor, tailBones }));

  // ---------------------------------------------------------------- the document
  const doc: ToonDoc = {
    format: "toon",
    version: 1,
    name: look.name,
    meta: {
      description: `${look.name}: a cartoon ${look.species} built by animalCharacter (profile facing right).`,
      kit: { builder: "animalCharacter", species: look.species },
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
      hand: { bone: "handF", at: rr2(Af) },
      handB: { bone: "handB", at: rr2(off(Af, farDx)) },
      hip: { bone: "hips", at: rr2(J) },
      seat: { bone: "body", at: rr2([-bl * 0.02, -(hh + hs) / 2 - Math.max(rump, chest) * 0.92]) },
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
      { type: "jiggle", bone: "body", stiffness: 0.6, damping: 0.4, translate: 0.2, squash: 0.15 },
    ] as never,
    controls: {
      emotion: critterEmotions({ head: "head", mouths: ["mouth", "teeth", "tongue", "jaw", "mouthFront", "tongueFront"], brows: true, ears: { bones: ["earF", "earB"], droop: earKind === "floppy" ? 18 : 30 }, tail: { bone: "tail1", up: tailKind === "hair" ? -12 : -18 },
        extra: { scared: { "bones.hips.y": rr(s(6)) }, sleep: { "parts.eyesFront.variant": "closed" } } }),
      look: { type: "aim", targets: [{ bone: "head", weight: 0.6, mode: "rotate", forward: 0, maxAngle: 28 }, { bone: "pupils", mode: "translate", radius: rr(erx * 0.35) }] },
      mouth: { type: "viseme", part: ["mouth", "teeth", "tongue", "jaw"] },
    } as never,
    behaviors: [
      { type: "blink", id: "blink", part: "eyes", open: "open", closed: "closed", interval: [2, 4.6], duration: 0.14 },
      { type: "breathe", id: "breathe", bone: "body", amount: 0.012, period: 3 },
    ] as never,
    clips: clips as never,
  };
  // The look aim's forward: along the head bone's rest direction (the nose looks at the target).
  const aim = (doc.controls as Record<string, { targets?: { bone: string; forward?: number }[] }>).look.targets!;
  aim[0].forward = aimForward(doc.skeleton as never, "head", 0);
  // The emotion poses name eye variants of the profile face; the front face's switch follows them.
  const emo = (doc.controls as Record<string, { poses: Record<string, Record<string, unknown>> }>).emotion.poses;
  for (const p of Object.values(emo)) if (p["parts.eyes.variant"]) p["parts.eyesFront.variant"] = p["parts.eyes.variant"];
  for (const p of Object.values(emo)) for (const [ch, v] of Object.entries(p)) {
    const m = /^parts\.brows\.morph\.(.+)$/.exec(ch);
    if (m) p[`parts.browsFront.morph.${m[1]}`] = v;
  }
  const fullDoc = withViews(doc, {
    eyes: { center: nearEye, parts: [] },
    mouth: { center: corner, parts: [] },
    profileOnly: profileParts,
    hide: {},
    parts: { front: frontParts, back: backParts },
    move: { front: {}, back: {} },
    mouths: ["teeth", "tongue", "jaw", "mouthFront", "tongueFront"],
    still: { front: ["head", "neck", "tail1"], back: ["head", "neck"] },
    order: ["front", "profile", "back"],
  });
  for (const p of fullDoc.parts as unknown as { id: string; visibleWhen?: Record<string, unknown> }[]) if (gated.has(p.id) && p.visibleWhen) p.visibleWhen = { ...p.visibleWhen, and: { part: "view", variant: "profile" } };
  // The blink behaviour drives both faces: the front eyes copy the profile eyes' variant.
  (fullDoc.behaviors as unknown as Record<string, unknown>[]).push({ type: "blink", id: "blinkFront", part: "eyesFront", open: "open", closed: "closed", interval: [2, 4.6], duration: 0.14 });
  return fullDoc;
}

const rr2 = (p: P): P => [rr(p[0]), rr(p[1])];

// ------------------------------------------------------------------ actions

interface ActionGeo {
  hh: number; hs: number; bl: number; rump: number; chest: number; belly: number; drop: number;
  S: P; J: P; Af: P; Ah: P; Lf: [number, number]; Lh: [number, number]; pawH: number; pawF: number;
  species: AnimalSpecies; wings: boolean; tailBones: string[];
}

/**
 * Where the body puts the shoulder, the hip joint and the rump for hips moved by `dy` (down) and
 * turned by `th` degrees (− lowers the rump, raises the chest) about the spine's middle.
 */
function bodyAt(g: ActionGeo, dx: number, dy: number, th: number) {
  const J0: P = [0, -(g.hh + g.hs) / 2];
  const at = (p: P): P => add(turn(p, J0, th), [dx, dy]);
  return { S: at(g.S), J: at(g.J), rumpC: at([-g.bl / 2, -g.hh]), chestC: at([g.bl / 2, -g.hs]), at };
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
    const dy = -g.rump * 0.88 - b0.rumpC[1];
    const sy = b0.S[1] + dy;
    const err = Math.abs(sy - want);
    if (err < best.err) best = { th, dy, err };
  }
  const th = best.th - upright, dx = -g.bl * 0.06;
  const b = bodyAt(g, dx, best.dy, th);
  // Front paws under the shoulders (a little behind: the legs lean back to the chest).
  const fx = b.S[0] - lf * 0.12 - g.Af[0];
  // Hind paws forward of the hip joint, the hock folded back on the ground.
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
  const bellyBottom = -(g.hh + g.hs) / 2 + g.drop + g.belly;
  const dy = -bellyBottom - 1;
  const b = bodyAt(g, 0, dy, 0);
  const lf = g.Lf[0] + g.Lf[1];
  const fx = b.S[0] + Math.sqrt(Math.max(0, (lf * 0.95) ** 2 - (b.S[1] + g.pawF) ** 2)) - g.Af[0];
  const hx = foldedHind(g, b.J);
  return {
    "bones.hips.y": rr(dy), "ik.handF.x": rr(fx), "ik.handB.x": rr(fx - 4), "ik.footF.x": rr(hx), "ik.footB.x": rr(hx - 4),
    "bones.handF.rotation": -6, "bones.handB.rotation": -6, "bones.footF.rotation": -4, "bones.footB.rotation": -4,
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
    sleep: into({ ...lie, "bones.neck.rotation": 28, "bones.head.rotation": 14, [tail1]: 40 }, 1, 0.6, { "parts.eyes.variant": [[0, "open"], [0.7, "closed"]], "parts.eyesFront.variant": [[0, "open"], [0.7, "closed"]] }),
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
    stretch: into({ "ik.handF.x": rr(lf * 0.45), "ik.handB.x": rr(lf * 0.4), "bones.hips.rotation": 16, "bones.hips.y": rr(g.chest * 0.35), "bones.neck.rotation": -20, "bones.head.rotation": -8, "bones.handF.rotation": -8, "bones.handB.rotation": -8 }, 0.5, 0.8, { [tail1]: [[0, 0], [0.5, -20], [0.7, 0], [0.9, -20], [1.1, 0], [1.3, -20]] }),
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
    // Talking: small head beats under `say`.
    talk: { duration: 0.8, loop: true, tracks: { "bones.head.rotation": [[0, 0], [0.2, -3], [0.4, 1], [0.6, -2], [0.8, 0]], "bones.neck.rotation": [[0, 0], [0.4, -1.5], [0.8, 0]] } },
    nod: { duration: 0.7, tracks: { "bones.head.rotation": [[0, 0], [0.15, 12], [0.3, 0], [0.45, 10], [0.7, 0]] } },
    howl: into({ ...sit, "bones.neck.rotation": rr(sit["bones.neck.rotation"] - 14), "bones.head.rotation": rr(sit["bones.head.rotation"] - 24) }, 0.6, 1.4, { ...mouthKeys("E", [[0, 0], [0.6, 0], [0.8, 0.9], [1.8, 0.9], [2, 0.3]]) }),
    // Jumping on the spot: crouch, push off, the legs tucked in the air, land and absorb.
    jump: (() => {
      const up = -g.hh * 0.75;
      const k = (pairs: [number, number][]) => pairs.map(([t, v]) => [t, rr(v)]);
      return {
        duration: 1.1,
        tracks: {
          "bones.hips.y": k([[0, 0], [0.22, g.hh * 0.12], [0.34, up * 0.5], [0.5, up], [0.66, up * 0.45], [0.78, g.hh * 0.14], [1.1, 0]]),
          "bones.hips.rotation": k([[0, 0], [0.22, 4], [0.34, -12], [0.5, 0], [0.66, 8], [0.78, 2], [1.1, 0]]),
          "ik.footF.y": k([[0, 0], [0.3, 0], [0.42, up * 0.7], [0.5, up * 0.85], [0.66, up * 0.4], [0.76, 0], [1.1, 0]]),
          "ik.footB.y": k([[0, 0], [0.3, 0], [0.42, up * 0.7], [0.5, up * 0.85], [0.66, up * 0.4], [0.76, 0], [1.1, 0]]),
          "ik.footF.x": k([[0, 0], [0.3, -lh * 0.15], [0.5, lh * 0.15], [0.76, 0]]),
          "ik.footB.x": k([[0, 0], [0.3, -lh * 0.15], [0.5, lh * 0.15], [0.76, 0]]),
          "ik.handF.y": k([[0, 0], [0.26, 0], [0.4, up * 1.05], [0.5, up * 1.1], [0.62, up * 0.55], [0.72, 0], [1.1, 0]]),
          "ik.handB.y": k([[0, 0], [0.26, 0], [0.4, up * 1.05], [0.5, up * 1.1], [0.62, up * 0.55], [0.72, 0], [1.1, 0]]),
          "ik.handF.x": k([[0, 0], [0.4, lf * 0.25], [0.6, lf * 0.3], [0.72, 0]]),
          "ik.handB.x": k([[0, 0], [0.4, lf * 0.22], [0.6, lf * 0.28], [0.72, 0]]),
          "bones.handF.rotation": k([[0, 0], [0.3, 30], [0.45, 60], [0.62, -10], [0.72, 0]]),
          "bones.handB.rotation": k([[0, 0], [0.3, 30], [0.45, 60], [0.62, -10], [0.72, 0]]),
          [tail1]: k([[0, 0], [0.34, 20], [0.5, -10], [0.78, 15], [1.1, 0]]),
          "bones.neck.rotation": k([[0, 0], [0.22, 6], [0.34, -10], [0.66, 6], [0.8, 4], [1.1, 0]]),
        },
      };
    })(),
    // Rearing up on the hind legs, front legs pawing the air (a horse; any animal standing up).
    rear: (() => {
      const th = -38;
      const b = bodyAt(g, -g.bl * 0.12, 0, th);
      const dy = Math.min(0, -g.hh - b.J[1] + g.hh * 0.02);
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
    // Flying: lifted off the ground, the legs tucked, the wings beating, the tail undulating.
    const up = -g.hh * 1.3;
    clips.fly = {
      duration: 0.6, loop: true, stride: 0,
      tracks: {
        "bones.hips.y": [[0, rr(up)], [0.3, rr(up - 12)], [0.6, rr(up)]],
        "bones.wingF.rotation": [[0, 10], [0.3, -65, "easeInOut"], [0.6, 10, "easeInOut"]],
        "bones.wingB.rotation": [[0, 10], [0.3, -55, "easeInOut"], [0.6, 10, "easeInOut"]],
        // Hind legs trailing back, front paws folded up under the chest.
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
