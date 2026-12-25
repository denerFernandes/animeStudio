/**
 * The body's part in a gesture. A gesture is not an arm: the weight goes onto a leg, the pelvis tips,
 * the trunk leans into the action or away from it, the head counters, the face joins in. `act` adds
 * that to a clip — the hips, the trunk, the head and the emotion — for every human of the kit.
 *
 * Everything is measured on the body (fractions of the leg) and on the clip (fractions of its length),
 * so it fits any proportions and any timing. The hips lead, the trunk follows a moment later and the
 * head last (overlapping action): their keys are staggered, never on the same frame. Turns are small in
 * a held pose and large where something is thrown.
 *
 * Signs (body space; the near arm `F` is on the −x side): `sway` −, the hips go to the near arm's
 * side; `tilt` / `lean` / `cock` (`spread` of the hips, the trunk, the head) +, the top goes to the
 * far side; `bend` / `nod` (`rotation`) +, forwards; `twist` (`turn`) +, the near shoulder comes
 * forwards; `y` +, down (a crouch: the foot IK bends the knees).
 */
import { r, type Tracks } from "./rig";

/** The size of a body: its leg (hip to ankle, px). */
export interface ActingSize {
  leg: number;
}

type Key = [at: number, value: number, ease?: string];
type Curve = Key[] | number;

interface Performance {
  /** Hips: down, sideways, forwards (fractions of the leg), tipped sideways, forwards, turned (degrees). */
  y?: Curve;
  sway?: Curve;
  surge?: Curve;
  tilt?: Curve;
  tip?: Curve;
  yaw?: Curve;
  /** Trunk: forwards, sideways, twisted (degrees), stretched (+) or squashed (−). */
  bend?: Curve;
  lean?: Curve;
  twist?: Curve;
  squash?: Curve;
  /** Head: forwards, sideways (degrees), sunk between the shoulders (fraction of the leg), stretched. */
  nod?: Curve;
  cock?: Curve;
  sink?: Curve;
  headSquash?: Curve;
  /** Both shoulders raised (fraction of the leg, + up). */
  shoulders?: Curve;
  /** The face while the clip plays (the scene's own `emotion` wins): a pose of the `emotion` control and how much of it. */
  face?: { is: string; much?: number; in?: number; out?: number };
}

const CHANNEL: Record<Exclude<keyof Performance, "face" | "shoulders">, [channel: string, leg: boolean]> = {
  y: ["bones.hips.y", true],
  sway: ["bones.hips.sway", true],
  surge: ["bones.hips.surge", true],
  tilt: ["bones.hips.spread", false],
  tip: ["bones.hips.rotation", false],
  yaw: ["bones.hips.turn", false],
  bend: ["bones.body.rotation", false],
  lean: ["bones.body.spread", false],
  twist: ["bones.body.turn", false],
  squash: ["bones.body.squash", false],
  nod: ["bones.head.rotation", false],
  cock: ["bones.head.spread", false],
  sink: ["bones.head.y", true],
  headSquash: ["bones.head.squash", false],
};

/** A beat repeated `n` times over the clip: `a` on the ends, `b` in between, `late` (fraction of a beat) after the others. */
const beat = (n: number, a: number, b: number, late = 0): Key[] => {
  const out: Key[] = [];
  const at = (f: number) => a + ((b - a) * (1 - Math.cos(2 * Math.PI * (f * n - late)))) / 2;
  const m = 4 * n;
  for (let i = 0; i <= m; i++) out.push([i / m, at(i / m)]);
  return out;
};

const PERFORMANCES: Record<string, Performance> = {
  // At rest: the weight on the near leg (contrapposto — the hip over it high, the shoulders tipped the
  // other way, the head upright), breathing and drifting.
  idle: { sway: beat(1, -0.03, -0.042), tilt: beat(1, 2.4, 3), y: beat(1, 0.006, 0.012, 0.1), lean: beat(1, -4, -5, 0.12), bend: beat(1, 0, 1.4, 0.1), cock: beat(1, 1.4, 3.4, 0.25), nod: beat(1, -1.6, 1.2, 0.3) },
  // Talking: a small push on each stressed beat, the head after it.
  talk: { sway: beat(1, -0.03, 0.015), tilt: beat(1, 2, -1), y: beat(2, 0.004, 0.022), bend: beat(2, -1.5, 3.5, 0.08), lean: beat(1, -3.5, 1.5, 0.1), nod: beat(2, -4.5, 2.5, 0.2), cock: beat(1, 3.5, -2.5, 0.22), twist: beat(1, 4, -3, 0.1) },
  // The hip out under the raised arm, the trunk leaning away from it, the head back towards it; a
  // bounce on each swing of the hand.
  wave: { sway: beat(1, -0.045, -0.062), tilt: 2, y: beat(2, 0.012, 0.034), bend: beat(1, -3, -5), lean: beat(2, 6, 10, 0.1), cock: beat(2, -12, -6, 0.22), nod: beat(2, -5, -2, 0.25), squash: beat(2, 0.02, -0.012, 0.05), face: { is: "happy" } },
  // Into the point: the weight forwards, the shoulder behind the hand.
  point: { surge: beat(1, 0.07, 0.08), y: beat(1, 0.03, 0.036), sway: -0.01, tilt: 1.5, bend: beat(1, 7, 8.4, 0.1), twist: 14, lean: -3, nod: beat(1, -7, -5.6, 0.2), cock: 4 },
  pointUp: { surge: -0.02, y: beat(1, 0.02, 0.028), sway: 0.03, tilt: -2, bend: beat(1, -7, -8.5, 0.1), lean: beat(1, 6, 7, 0.12), twist: 10, nod: beat(1, -11, -13, 0.2), cock: -5, squash: 0.03 },
  // Offering: the trunk opens towards what is shown, the head on the public.
  present: { sway: beat(1, -0.05, -0.058), tilt: 3, y: beat(1, 0.02, 0.028), bend: beat(1, 3, 4.5, 0.1), lean: beat(1, -9, -10.5, 0.1), twist: 8, cock: beat(1, 8, 6, 0.2), nod: beat(1, -4, -2, 0.25), face: { is: "happy" } },
  clap: { y: beat(1, 0.012, 0.045), bend: beat(1, -3, 5, 0.06), squash: beat(1, 0.02, -0.03), nod: beat(1, -7, 1, 0.15), sway: -0.02, tilt: 2, lean: -3, cock: 4, face: { is: "joy" } },
  // Hopping with both fists up: down before each hop, stretched in the air.
  cheer: {
    y: [[0, 0.11], [0.13, 0.14], [0.3, -0.01, "easeIn"], [0.5, -0.02], [0.82, 0], [0.93, 0.1, "easeOut"], [1, 0.11]],
    squash: [[0, -0.05], [0.13, -0.08], [0.34, 0.1], [0.55, 0.02], [0.8, 0.05], [0.93, -0.06], [1, -0.05]],
    bend: [[0, 7], [0.13, 10], [0.36, -7], [0.6, -5], [0.82, 1], [0.95, 7], [1, 7]],
    nod: [[0, -8], [0.16, -4], [0.42, -16], [0.66, -11], [0.86, -6], [1, -8]],
    headSquash: [[0, -0.02], [0.16, -0.05], [0.38, 0.05], [0.6, 0], [0.96, -0.04], [1, -0.02]],
    lean: 0, sway: 0, tilt: 0, cock: 0,
    face: { is: "joy" },
  },
  dance: { sway: beat(1, -0.085, 0.085), tilt: beat(1, 7, -7), y: beat(2, 0.055, 0.012), lean: beat(1, -14, 14, 0.06), twist: beat(1, 8, -8, 0.05), bend: 2, cock: beat(1, 9, -9, 0.14), nod: beat(2, -5, 1, 0.1), squash: beat(2, -0.025, 0.02), face: { is: "joy" } },
  groove: { sway: beat(1, -0.07, 0.07), tilt: beat(1, 6, -6), y: beat(2, 0.02, 0.05), lean: beat(1, -11, 11, 0.07), twist: beat(1, -8, 8, 0.05), bend: beat(2, 1, 4, 0.1), cock: beat(1, 8, -8, 0.15), nod: beat(2, -4, 4, 0.12), squash: beat(2, 0.018, -0.022), face: { is: "happy" } },
  sing: { sway: beat(1, -0.05, 0.05), tilt: beat(1, 3, -3), y: beat(2, 0.008, 0.024), bend: beat(1, -5, 4, 0.1), lean: beat(1, -7, 7, 0.08), cock: beat(1, 6, -6, 0.18), nod: beat(1, -9, -3, 0.2), squash: beat(1, 0.03, -0.01, 0.1) },
  drink: {
    y: [[0, 0], [0.12, 0.014], [0.3, 0.004], [0.8, 0.01], [1, 0]], sway: [[0, 0], [0.22, 0.03], [0.8, 0.034], [1, 0]], tilt: [[0, 0], [0.22, -2], [0.8, -2], [1, 0]],
    bend: [[0, 0], [0.1, 3], [0.28, -7], [0.76, -9], [0.92, 2], [1, 0]], lean: [[0, 0], [0.26, 5], [0.8, 5], [1, 0]], nod: [[0, 0], [0.12, 4], [0.3, -14], [0.76, -20], [0.93, 4], [1, 0]], squash: [[0, 0], [0.12, -0.015], [0.34, 0.03], [0.78, 0.03], [0.93, -0.02], [1, 0]],
  },
  smoke: { sway: -0.035, tilt: 2.5, lean: [[0, -4], [0.35, -2], [0.85, -6], [1, -4]], bend: [[0, 0], [0.3, 2], [0.62, 1], [0.8, -5], [1, 0]], nod: [[0, 0], [0.24, 3], [0.62, 1], [0.82, -14], [1, 0]], cock: [[0, 2], [0.35, -4], [0.8, 4], [1, 2]], squash: [[0, 0], [0.55, 0.03], [0.85, -0.02], [1, 0]] },
  phone: { sway: beat(1, 0.03, 0.045), tilt: beat(1, -2.4, -3), y: beat(1, 0.01, 0.018), lean: beat(1, 5, 6.5, 0.1), bend: beat(1, 1, 4, 0.12), cock: beat(1, -4, -2.5, 0.2), nod: beat(2, 2, 5, 0.1) },
  think: { sway: beat(1, 0.035, 0.046), tilt: beat(1, -2.6, -3.4), y: beat(1, 0.014, 0.02), lean: beat(1, 6, 7.5, 0.1), bend: beat(1, 2, 4, 0.12), cock: beat(1, -9, -12, 0.2), nod: beat(1, -5, -9, 0.22) },
  read: { sway: beat(1, -0.03, -0.038), tilt: 2.4, y: 0.01, lean: beat(1, -4, -5, 0.1), bend: beat(1, 4, 6, 0.1), cock: beat(1, 4, -2, 0.1), nod: beat(1, 9, 13, 0.2) },
  texting: { sway: beat(1, -0.034, -0.042), tilt: 2.6, y: 0.014, lean: beat(1, -4.5, -5.5, 0.1), bend: beat(1, 6, 7.5, 0.1), cock: beat(1, 3, 5, 0.2) },
  textingTwo: { sway: -0.034, tilt: 2.6, y: 0.014, lean: -4.5, bend: beat(1, 6, 7.4, 0.1), cock: beat(1, 3, 5, 0.2) },
  gamepad: { y: beat(1, 0.03, 0.045), bend: beat(1, 9, 12, 0.1), nod: beat(1, 4, 7, 0.2), lean: beat(1, -4, 5, 0.1), cock: beat(1, 4, -5, 0.2), sway: beat(1, -0.012, 0.012) },
  // Leaning back against the weight in the arms.
  // (What is carried stays level and within the arms' reach: the back leans a little only, no roll.)
  carry: { surge: 0.03, y: beat(1, 0.02, 0.03), bend: beat(1, -3.5, -2.5, 0.1), nod: beat(1, 4, 3, 0.2), sway: beat(1, -0.012, 0.012) },
  // The shoulders up by the ears, the head sunk to one side, the palms out.
  shrug: {
    shoulders: [[0, 0], [0.1, -0.012], [0.28, 0.055, "easeOut"], [0.72, 0.05], [0.88, -0.01], [1, 0]], sink: [[0, 0], [0.3, 0.03, "easeOut"], [0.72, 0.028], [1, 0]],
    y: [[0, 0], [0.12, 0.03], [0.3, 0.008], [0.74, 0.012], [0.9, 0.02], [1, 0]], sway: [[0, 0], [0.24, 0.045], [0.74, 0.045], [1, 0]], tilt: [[0, 0], [0.24, -3], [0.74, -3], [1, 0]],
    bend: [[0, 0], [0.12, 4], [0.32, -5], [0.74, -4], [0.9, 2], [1, 0]], lean: [[0, 0], [0.3, 6], [0.76, 6], [1, 0]], cock: [[0, 0], [0.14, 4], [0.36, -14], [0.76, -13], [1, 0]], nod: [[0, 0], [0.14, 3], [0.36, -5], [0.76, -4], [1, 0]], squash: [[0, 0], [0.12, -0.03], [0.3, 0.03], [0.74, 0.02], [1, 0]],
    face: { is: "surprised", much: 0.45, in: 0.28, out: 0.8 },
  },
  // Shaken by it: folded over the belly, each "ha" a jolt that travels up to the head.
  laugh: { sway: -0.03, tilt: 2, y: beat(2, 0.02, 0.05), bend: beat(2, 9, 2, 0.06), squash: beat(2, -0.035, 0.03, 0.02), nod: beat(2, -14, -5, 0.2), lean: beat(1, -5, -2), cock: beat(1, 6, 1, 0.2), shoulders: beat(2, 0, 0.022, 0.05), face: { is: "joy" } },
  cry: { y: beat(2, 0.03, 0.045), bend: beat(2, 13, 10, 0.06), squash: beat(2, -0.03, 0.012), nod: beat(2, 13, 9, 0.15), shoulders: beat(2, 0.012, 0.034, 0.04), sway: -0.02, lean: -3, cock: 4, face: { is: "sad" } },
  // Shrinking back from it, the knees giving.
  scared: { surge: -0.06, y: beat(1, 0.09, 0.1), bend: beat(1, -10, -12), squash: beat(1, -0.045, -0.03), nod: beat(1, 9, 7), shoulders: 0.03, sink: 0.014, sway: beat(2, 0.01, 0.018), lean: 4, cock: -4, face: { is: "scared" } },
  // A deep crouch that winds the jump up, stretched out of it, tucked in the air, squashed by the landing.
  jump: {
    y: [[0, 0], [0.19, 0.27, "easeOut"], [0.285, -0.02, "easeIn"], [0.5, -0.01], [0.745, 0], [0.83, 0.22, "easeOut"], [1, 0, "sineInOut"]],
    bend: [[0, 0], [0.19, 30, "easeOut"], [0.31, -9, "easeIn"], [0.51, 4], [0.745, 6], [0.845, 23, "easeOut"], [1, 0, "sineInOut"]],
    nod: [[0, 0], [0.2, -22, "easeOut"], [0.34, -10], [0.53, 5], [0.76, -2], [0.86, -13], [1, 0, "sineInOut"]],
    squash: [[0, 0], [0.19, -0.1, "easeOut"], [0.31, 0.14], [0.52, 0], [0.73, 0.05], [0.82, -0.12, "easeOut"], [0.92, 0.02], [1, 0]],
    headSquash: [[0, 0], [0.2, -0.05], [0.33, 0.07], [0.52, 0], [0.74, 0.02], [0.84, -0.08], [0.94, 0.015], [1, 0]],
    face: { is: "excited", in: 0.3, out: 0.8 },
  },
  dribble: { y: beat(1, 0.07, 0.1), bend: beat(1, 13, 17, 0.08), surge: 0.03, twist: 8, nod: beat(1, -4, 1, 0.15), lean: -4, sway: -0.02 },
  toss: {
    y: [[0, 0.02], [0.2, 0.14, "easeOut"], [0.4, -0.02, "easeIn"], [0.62, 0.02], [1, 0]], bend: [[0, 3], [0.21, 15, "easeOut"], [0.44, -10], [0.7, -6], [1, 0]], nod: [[0, 2], [0.22, 6], [0.48, -14], [0.75, -13], [1, -7]],
    squash: [[0, 0], [0.2, -0.06], [0.4, 0.09], [0.62, 0], [1, 0]], face: { is: "excited", much: 0.8, in: 0.3, out: 0.95 },
  },
  teeter: {
    y: [[0, 0], [0.14, 0.06], [0.5, 0.07], [0.8, 0.03], [1, 0]], surge: [[0, 0], [0.14, -0.05], [0.32, 0.02], [0.5, -0.05], [0.68, 0.01], [1, 0]], bend: [[0, 0], [0.14, 18, "easeOut"], [0.32, 5], [0.5, 15], [0.7, 1], [0.86, -3], [1, 0]],
    nod: [[0, 0], [0.16, -12], [0.35, -2], [0.53, -10], [0.8, 0], [1, 0]], lean: [[0, 0], [0.2, -7], [0.38, 7], [0.56, -6], [0.76, 4], [1, 0]], cock: [[0, 0], [0.24, 6], [0.42, -6], [0.6, 5], [0.8, -3], [1, 0]], squash: [[0, 0], [0.14, 0.04], [0.5, 0.02], [1, 0]],
    face: { is: "scared", in: 0.12, out: 0.9 },
  },
  flap: { y: beat(1, 0.03, -0.004), squash: beat(1, -0.04, 0.04), nod: beat(1, -2, -8, 0.15), bend: beat(1, 5, -1, 0.05) },
  stance: { surge: beat(1, 0.02, 0.035), y: beat(2, 0.075, 0.1), bend: beat(2, 9, 12, 0.08), twist: 14, sway: beat(1, -0.02, 0.02), lean: beat(1, -3, 3, 0.08), nod: beat(2, -7, -4, 0.2), cock: beat(1, 2, -2, 0.2), face: { is: "determined" } },
  power: { y: beat(3, 0.07, 0.085), bend: beat(3, 9, 11, 0.1), squash: beat(3, -0.04, -0.02), nod: beat(3, 6, 9, 0.2), shoulders: beat(3, 0.02, 0.03), surge: 0.01, face: { is: "determined" } },
  // Coiled over the back foot, then through the target: the hips first, the shoulder after them.
  punch: {
    y: [[0, 0], [0.2, 0.09, "easeOut"], [0.31, 0.06, "easeIn"], [0.66, 0.06], [1, 0]], surge: [[0, 0], [0.19, -0.09, "easeOut"], [0.3, 0.13, "easeIn"], [0.64, 0.12], [1, 0]], twist: [[0, 0], [0.2, -24, "easeOut"], [0.315, 26, "easeIn"], [0.66, 22], [1, 0]],
    bend: [[0, 0], [0.2, -11, "easeOut"], [0.32, 19, "easeIn"], [0.66, 15], [1, 0]], nod: [[0, 0], [0.2, 9], [0.33, -12, "easeIn"], [0.66, -10], [1, 0]], squash: [[0, 0], [0.19, -0.06], [0.31, 0.09], [0.45, 0], [1, 0]], face: { is: "angry", in: 0.12, out: 0.85 },
  },
  roll: { twist: [[0, 0], [0.3, -16, "easeOut"], [0.5, 18, "easeIn"], [1, 0]], bend: [[0, 0], [0.3, -9, "easeOut"], [0.52, 14, "easeIn"], [1, 0]], nod: [[0, 0], [0.32, 3], [0.56, -6], [1, 0]], squash: [[0, 0], [0.3, -0.03], [0.5, 0.04], [1, 0]] },
  facepalm: {
    y: [[0, 0], [0.16, 0.04, "easeOut"], [0.82, 0.04], [1, 0]], sway: [[0, 0], [0.16, 0.035], [0.82, 0.035], [1, 0]], tilt: [[0, 0], [0.16, -2.4], [0.82, -2.4], [1, 0]], bend: [[0, 0], [0.07, -4], [0.19, 14, "easeOut"], [0.32, 11], [0.55, 13], [0.82, 11], [1, 0]],
    nod: [[0, 0], [0.07, -6], [0.18, 16, "easeOut"], [0.34, 10], [0.45, 12], [0.55, 9], [0.65, 12], [0.82, 11], [1, 0]], cock: [[0, 0], [0.2, -5], [0.42, 5], [0.55, -4], [0.7, 4], [0.82, 0], [1, 0]], squash: [[0, 0], [0.18, -0.035], [0.82, -0.03], [1, 0]],
    face: { is: "annoyed", in: 0.16, out: 0.86 },
  },
  dodge: { squash: [[0, 0], [0.16, 0.08, "easeOut"], [0.45, 0.02], [0.72, 0.02], [1, 0]], face: { is: "surprised", in: 0.12, out: 0.8 } },
  hold: { sway: beat(1, -0.03, -0.042), tilt: 2.4, lean: beat(1, -3.6, -5, 0.1), cock: beat(1, 2, 5, 0.2) },
};

/** The channels a performance (the idle's above all) leaves on: a clip that has none of its own puts them back. */
const REST = ["sway", "surge", "tilt", "lean", "twist", "squash", "cock"] as const;

/**
 * Clips whose weight, lean and twist follow the feet: how far the hips go over the planted foot, tip and
 * turn. `arms`: the arms keep swinging fore and aft as the shoulders turn, each on its own side.
 */
const GAITS: Record<string, { sway: number; tilt: number; yaw: number; twist: number; squash?: number; arms?: boolean }> = {
  walk: { sway: 0.03, tilt: 3, yaw: 6, twist: 12, squash: 0.012 },
  strut: { sway: 0.055, tilt: 7, yaw: 9, twist: 18, squash: 0.02 },
  tired: { sway: 0.045, tilt: 4, yaw: 4, twist: 7, squash: 0.02 },
  march: { sway: 0.02, tilt: 2, yaw: 5, twist: 12, squash: 0.015 },
  sneak: { sway: 0.02, tilt: 0, yaw: 0, twist: 0 },
  run: { sway: 0.012, tilt: 2, yaw: 8, twist: 18, squash: 0.03, arms: true },
  scaredRun: { sway: 0.012, tilt: 2, yaw: 5, twist: 10, squash: 0.03, arms: true },
};

const toKeys = (c: Curve, d: number, k: number): (number | string)[][] =>
  typeof c === "number" ? [[0, r(c * k)], [d, r(c * k)]] : c.map(([f, v, ease]) => [r(f * d), Math.round(v * k * 1000) / 1000, ...(ease ? [ease] : [])]);

/**
 * The body's part in the clip `name` (see above), as tracks for a clip `duration` seconds long;
 * `amount` scales it (1: as made, 0: none). A walk or a run gets its weight shift: the hips over the
 * planted foot, high on that side, the shoulders turning against them.
 */
export function actingTracks(name: string, duration: number, size: ActingSize, amount = 1): Tracks {
  if (!amount || name === "turn") return {};
  const out: Tracks = {};
  const p: Performance = { ...PERFORMANCES[name] };
  const g = GAITS[name];
  if (g) {
    // The near foot is planted for the first half of the cycle, put down ahead (its hip forward) at 0.
    p.sway = [[0, 0], [0.25, -g.sway], [0.5, 0], [0.75, g.sway], [1, 0]];
    if (g.tilt) {
      p.tilt = [[0, 0], [0.25, g.tilt], [0.5, 0], [0.75, -g.tilt], [1, 0]];
      p.lean = [[0, 0], [0.27, -g.tilt * 1.5], [0.52, 0], [0.77, g.tilt * 1.5], [1, 0]];
    }
    if (g.yaw) p.yaw = [[0, g.yaw], [0.5, -g.yaw], [1, g.yaw]];
    if (g.twist) p.twist = [[0, -g.twist], [0.03, -g.twist], [0.53, g.twist], [1, -g.twist]];
    if (g.squash) p.squash = beat(2, -g.squash, g.squash, 0.12);
  }
  for (const k of REST) p[k] ??= 0;
  for (const [key, [channel, leg]] of Object.entries(CHANNEL) as [keyof typeof CHANNEL, [string, boolean]][]) {
    const c = p[key];
    if (c !== undefined) out[channel] = toKeys(c, duration, (leg ? size.leg : 1) * amount);
  }
  if (g?.arms && p.twist !== undefined) for (const arm of ["armF1", "armB1"]) out[`bones.${arm}.turn`] = toKeys(p.twist, duration, -1.2 * amount);
  if (p.shoulders !== undefined) for (const arm of ["armF1", "armB1"]) out[`bones.${arm}.y`] = toKeys(p.shoulders, duration, -size.leg * amount);
  if (p.face) {
    const { is, much = 1, in: a, out: b } = p.face, on = { [is]: r(Math.min(1, much * amount)) } as never, off = { [is]: 0 } as never;
    out["controls.emotion"] = a === undefined ? [[0, on]] : [[0, off], [r(a * 0.5 * duration), off], [r(a * duration), on], ...(b === undefined ? [] : [[r(b * duration), on], [duration, off]])] as never;
  }
  return out;
}

/** Whether `act` has something to add to a clip of this name. */
export const hasActing = (name: string): boolean => name in PERFORMANCES || name in GAITS;

/**
 * Adds the body's part (`actingTracks`) to the clips of a human: over the hips, trunk and head tracks a
 * clip has where the performance sets the same channel, next to them elsewhere. Clips it does not
 * know (and the knock-downs, timed by the fall) only put back what the idle's pose leaves on.
 */
export function act<T extends Record<string, unknown>>(clips: T, size: ActingSize, amount = 1): T {
  if (!amount) return clips;
  return Object.fromEntries(
    Object.entries(clips).map(([name, c]) => {
      const clip = c as { duration: number; tracks: Tracks };
      if (!clip?.tracks || name === "turn") return [name, c];
      const own = hasActing(name) ? {} : clip.tracks;
      return [name, { ...clip, tracks: { ...clip.tracks, ...actingTracks(name, clip.duration, size, amount), ...own } }];
    }),
  ) as T;
}
