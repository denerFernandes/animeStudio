/**
 * The head of each of the kit's animals, authored by hand: a profile (the upper head as one outline
 * from the nape over the skull and the muzzle, back along the upper lip — the mouth line — and the
 * cheek; the lower jaw is the mouth's own piece), a front face (also turned three quarters), the
 * nose, the eye's style and place, the muzzle and blaze patches. Coordinates are in head units: the
 * skull's radius is 1, the skull's centre the origin, x toward the nose, y down. Internal: not
 * exported by the package.
 */
import { ink, pathEl } from "./critter";
import { type EarKind, type EyeDesign, type Node, bez, nd, oval } from "./animalArt";
import type { P } from "./rig";

export type MuzzleKind = "dog" | "fox" | "cat" | "horse" | "bear" | "snout" | "rabbit" | "dragon" | "sheep" | "mouse";

/** Head space mapped into the rig's setup space. */
export interface HeadSpace {
  /** A point of head space in setup space. */
  T: (x: number, y: number) => P;
  /** Anchors of head space in setup space. */
  N: (nodes: Node[]) => Node[];
  /** The skull's radius (px), the head's tilt (degrees, nose down) and the line weight. */
  s: number; tilt: number; W: number;
}

export interface ProfileDesign {
  /** The whole head turned nose-down by this much (a horse's and a sheep's long faces hang). */
  tilt: number;
  /** The upper head, clockwise from the nape; it passes through `U` (the front of the upper lip) and `C` (the mouth's corner). */
  outline: Node[];
  C: P; U: P;
  /** The lower jaw's depth and its largest drop. */
  depth: number; drop: number;
  eye: P; eyeDesign: EyeDesign;
  /** The tip of the nose (the head bone's tip, the `nose` anchor). */
  snout: P;
  /** The lighter muzzle (the `muzzle` marking) and the blaze, as closed patches inside the outline. */
  muzzle?: Node[]; blaze?: Node[];
  /** Where the neck ends inside the head. */
  atlas: P;
  /** The near ear's base (the far one sits `earGap` ahead) when the species' own ears are worn. */
  ear: P; earGap?: P;
  nose: (h: HeadSpace) => string;
  /** Drawn over the face: whiskers, a forelock, a wool cap. */
  extra?: (h: HeadSpace, o: { whiskers: boolean }) => string;
}

const dot = (h: HeadSpace, x: number, y: number, rx: number, ry: number, fill: string, tilt = 0, stroke = "") => pathEl(oval(h.T(x, y), rx * h.s, ry * h.s, tilt + h.tilt), `fill="${fill}" ${stroke}`);
const stroke = (h: HeadSpace, nodes: Node[], w = 1, color = "palette(ink)") => pathEl(bez(h.N(nodes), false).d, `fill="none" ${ink(h.W * w, color)}`);
const whiskers = (h: HeadSpace, x: number, y: number, L: number) =>
  [[-16, 1], [6, 0.9], [26, 0.75]].map(([a, k]) => stroke(h, [nd(x, y, a), nd(x + L * k * Math.cos((a * Math.PI) / 180), y + L * k * Math.sin((a * Math.PI) / 180) + 0.04, a + 14)], 0.5)).join("");

/** The ears of each kind on a profile head: bases, direction (degrees, head space) and length in skull radii. */
export const EAR_PLACE: Record<EarKind, { near: P; gap: P; dir: number; farDir: number; len: number }> = {
  floppy: { near: [-0.42, -0.58], gap: [0.5, -0.1], dir: 100, farDir: 82, len: 1.25 },
  pointy: { near: [-0.42, -0.72], gap: [0.62, -0.06], dir: -100, farDir: -80, len: 0.82 },
  tall: { near: [-0.4, -0.66], gap: [0.56, -0.08], dir: -104, farDir: -84, len: 1.25 },
  long: { near: [-0.42, -0.8], gap: [0.4, -0.06], dir: -108, farDir: -86, len: 2.0 },
  round: { near: [-0.5, -0.74], gap: [0.62, -0.1], dir: -100, farDir: -80, len: 0.5 },
  horse: { near: [-0.55, -0.62], gap: [0.36, -0.12], dir: -112, farDir: -92, len: 0.85 },
  flop: { near: [-0.25, -0.86], gap: [0.5, -0.04], dir: -28, farDir: -22, len: 0.95 },
  fin: { near: [-0.5, 0.0], gap: [0.1, -0.2], dir: 196, farDir: 215, len: 0.9 },
};

export const PROFILE: Record<MuzzleKind, ProfileDesign> = {
  // A friendly mutt: a round skull, a clear stop, a blunt muzzle with a big nose on its tip.
  dog: {
    tilt: 0,
    outline: [
      nd(-0.94, 0.3, -84), nd(-0.12, -1, 0), nd(0.7, -0.64, 52), nd(0.96, -0.2, undefined, { ai: 68, ao: 6, k: 0.3 }), nd(1.7, -0.14, 8),
      nd(2.02, 0.2, 92, { k: 0.45 }), nd(1.84, 0.5, 172, { k: 0.4 }), nd(1.3, 0.56, 181), nd(0.74, 0.5, undefined, { ai: 190, ao: 128 }), nd(0.28, 0.9, 172), nd(-0.5, 0.86, 205),
    ],
    C: [0.74, 0.5], U: [1.84, 0.5], depth: 0.3, drop: 0.62,
    eye: [0.42, -0.3], eyeDesign: { style: "white", rx: 0.25, ry: 0.32, lash: true },
    snout: [2.08, -0.02], atlas: [-0.5, 0.42], ear: [-0.42, -0.58],
    muzzle: [nd(0.96, -0.2, undefined, { ai: 68, ao: 6, k: 0.3 }), nd(1.7, -0.14, 8), nd(2.02, 0.2, 92, { k: 0.45 }), nd(1.84, 0.5, 172, { k: 0.4 }), nd(1.3, 0.56, 181), nd(0.74, 0.5, undefined, { ai: 190, ao: -110 }), nd(0.78, 0.1, -70)],
    nose: (h) => pathEl(bez(h.N([nd(1.74, -0.2, -30), nd(2.0, -0.26, 20), nd(2.16, -0.06, 95), nd(1.98, 0.1, 190), nd(1.76, -0.02, -110)])).d, `fill="palette(nose)" ${ink(h.W * 0.8)}`) + dot(h, 1.95, -0.14, 0.07, 0.035, "#ffffff", -20, `opacity="0.55"`),
  },
  // A wide round head, a tiny muzzle, a cheek tuft.
  cat: {
    tilt: 0,
    outline: [
      nd(-0.96, 0.25, -86), nd(-0.1, -0.94, 0), nd(0.72, -0.56, 56), nd(1.0, -0.02, 66, { k: 0.3 }), nd(1.14, 0.2, 96, { k: 0.4 }), nd(1.02, 0.42, 165, { k: 0.4 }),
      nd(0.64, 0.5, undefined, { ai: 186, ao: 140 }), nd(0.2, 0.84, 176), nd(-0.62, 1.0, undefined, { ai: 168, ao: -62, k: 0.3 }),
    ],
    C: [0.64, 0.5], U: [1.02, 0.42], depth: 0.2, drop: 0.36,
    eye: [0.44, -0.2], eyeDesign: { style: "iris", rx: 0.28, ry: 0.31, tilt: 8, iris: "#d9c04a", pupil: [0.4, 0.74] },
    snout: [1.14, 0.14], atlas: [-0.45, 0.4], ear: [-0.42, -0.72],
    muzzle: [nd(1.0, -0.02, 66, { k: 0.3 }), nd(1.14, 0.2, 96, { k: 0.4 }), nd(1.02, 0.42, 165, { k: 0.4 }), nd(0.64, 0.5, undefined, { ai: 186, ao: 140 }), nd(0.2, 0.84, undefined, { ai: 176, ao: -70 }), nd(0.46, 0.34, -20)],
    nose: (h) => pathEl(bez(h.N([nd(1.0, 0.02, -20, { k: 0.3 }), nd(1.17, 0.07, 60, { k: 0.3 }), nd(1.08, 0.22, 170, { k: 0.3 })])).d, `fill="palette(nose)" ${ink(h.W * 0.7)}`),
    extra: (h, o) => (o.whiskers ? whiskers(h, 0.92, 0.3, 0.95) : ""),
  },
  // A wedge: a flat skull, a long pointed muzzle, a cheek ruff.
  fox: {
    tilt: 0,
    outline: [
      nd(-0.92, 0.26, -82), nd(-0.2, -0.9, 0), nd(0.6, -0.6, 42), nd(1.2, -0.08, 24), nd(1.98, 0.2, 18, { k: 0.3 }), nd(2.16, 0.36, 96, { k: 0.42 }), nd(2.0, 0.52, 176, { k: 0.4 }),
      nd(1.4, 0.54, 183), nd(0.8, 0.46, undefined, { ai: 190, ao: 146 }), nd(0.3, 0.8, 174), nd(-0.66, 1.06, undefined, { ai: 172, ao: -66, k: 0.3 }),
    ],
    C: [0.8, 0.46], U: [2.0, 0.52], depth: 0.2, drop: 0.5,
    eye: [0.5, -0.24], eyeDesign: { style: "iris", rx: 0.26, ry: 0.2, tilt: 16, iris: "#e8b23a", pupil: [0.34, 0.8] },
    snout: [2.2, 0.3], atlas: [-0.45, 0.4], ear: [-0.4, -0.66],
    // White from the nose back along the lower muzzle into the ruff.
    muzzle: [nd(2.16, 0.36, 96, { k: 0.42 }), nd(2.0, 0.52, 176, { k: 0.4 }), nd(1.4, 0.54, 183), nd(0.8, 0.46, undefined, { ai: 190, ao: 146 }), nd(0.3, 0.8, 174), nd(-0.66, 1.06, undefined, { ai: 172, ao: -38, k: 0.3 }), nd(0.28, 0.24, -8), nd(1.3, 0.22, 8), nd(2.06, 0.3, 30, { k: 0.3 })],
    nose: (h) => dot(h, 2.12, 0.27, 0.15, 0.125, "palette(nose)", 20, ink(h.W * 0.7)) + dot(h, 2.09, 0.22, 0.05, 0.025, "#ffffff", 0, `opacity="0.5"`),
    extra: (h, o) => (o.whiskers ? whiskers(h, 1.7, 0.42, 0.7) : ""),
  },
  // A long straight face that hangs from a small skull: a round jaw, a soft square muzzle.
  horse: {
    tilt: 40,
    outline: [
      nd(-0.86, -0.1, -72), nd(-0.2, -0.84, 2), nd(1.3, -0.66, 8), nd(2.42, -0.46, 14), nd(2.86, 0.02, 94, { k: 0.5 }), nd(2.62, 0.46, 172, { k: 0.42 }),
      nd(2.0, 0.44, undefined, { ai: 186, ao: 150 }), nd(1.3, 0.62, 186), nd(0.3, 0.96, 182, { k: 0.4 }), nd(-0.62, 0.52, -112),
    ],
    C: [2.0, 0.44], U: [2.62, 0.46], depth: 0.3, drop: 0.42,
    eye: [0.16, -0.26], eyeDesign: { style: "bead", rx: 0.19, ry: 0.24, lash: true },
    snout: [2.86, 0.02], atlas: [-0.4, 0.2], ear: [-0.55, -0.62],
    muzzle: [nd(2.3, -0.48, 12), nd(2.42, -0.46, 14), nd(2.86, 0.02, 94, { k: 0.5 }), nd(2.62, 0.46, 172, { k: 0.42 }), nd(2.0, 0.44, undefined, { ai: 186, ao: -80 }), nd(2.06, 0, -78)],
    blaze: [nd(-0.1, -0.84, 3), nd(1.3, -0.66, 8), nd(2.42, -0.46, 14), nd(2.7, -0.24, undefined, { ai: 60, ao: 190, k: 0.3 }), nd(2.2, -0.3, 188), nd(1.2, -0.44, 186), nd(0.2, -0.6, 200, { k: 0.3 })],
    nose: (h) => dot(h, 2.56, -0.12, 0.085, 0.14, "palette(ink)", -24),
  },
  // A big round head with no neck, a short snout ending in a disc.
  snout: {
    tilt: 0,
    outline: [
      nd(-1.0, 0.1, -86), nd(-0.1, -0.96, 0), nd(0.74, -0.58, 54), nd(1.0, -0.14, undefined, { ai: 66, ao: 4, k: 0.3 }), nd(1.5, -0.12, 0, { k: 0.3 }), nd(1.5, 0.48, 180, { ai: 90, ao: 180, k: 0.3 }),
      nd(1.38, 0.48, 180), nd(0.78, 0.54, undefined, { ai: 184, ao: 136 }), nd(0.3, 0.96, 176), nd(-0.6, 0.86, 212),
    ],
    C: [0.78, 0.54], U: [1.38, 0.48], depth: 0.26, drop: 0.4,
    eye: [0.5, -0.26], eyeDesign: { style: "bead", rx: 0.1, ry: 0.125 },
    snout: [1.6, 0.18], atlas: [-0.2, 0.3], ear: [-0.25, -0.86], earGap: [0.34, 0.02],
    nose: (h) => dot(h, 1.5, 0.18, 0.13, 0.34, "palette(nose)", 0, ink(h.W)) + dot(h, 1.52, 0.1, 0.035, 0.075, "palette(ink)"),
    extra: (h) => dot(h, 0.52, 0.2, 0.2, 0.13, "palette(nose)", 0, `opacity="0.35"`),
  },
  // An egg with full cheeks and a small nose.
  rabbit: {
    tilt: 0,
    outline: [
      nd(-0.92, 0.12, -86), nd(-0.2, -0.95, 0), nd(0.62, -0.64, 50), nd(1.04, -0.04, 82, { k: 0.4 }), nd(0.96, 0.32, 160, { k: 0.4 }),
      nd(0.62, 0.42, undefined, { ai: 184, ao: 126 }), nd(0.26, 0.86, 180), nd(-0.56, 0.8, 214),
    ],
    C: [0.62, 0.42], U: [0.96, 0.32], depth: 0.2, drop: 0.32,
    eye: [0.3, -0.2], eyeDesign: { style: "bead", rx: 0.16, ry: 0.2 },
    snout: [1.06, 0.02], atlas: [-0.05, 0.25], ear: [-0.42, -0.8],
    muzzle: [nd(1.04, -0.04, 82, { k: 0.4 }), nd(0.96, 0.32, 160, { k: 0.4 }), nd(0.62, 0.42, undefined, { ai: 184, ao: 126 }), nd(0.26, 0.86, undefined, { ai: 180, ao: -74 }), nd(0.5, 0.26, -30, { k: 0.4 })],
    nose: (h) => pathEl(bez(h.N([nd(0.94, -0.08, -20, { k: 0.3 }), nd(1.09, -0.02, 70, { k: 0.3 }), nd(1.0, 0.1, 175, { k: 0.3 })])).d, `fill="palette(nose)" ${ink(h.W * 0.7)}`),
    extra: (h, o) => (o.whiskers ? whiskers(h, 0.86, 0.22, 0.8) : ""),
  },
  // A wide round head, a short light muzzle with a big nose.
  bear: {
    tilt: 0,
    outline: [
      nd(-1.0, 0.2, -86), nd(-0.1, -0.96, 0), nd(0.72, -0.6, 52), nd(0.96, -0.16, undefined, { ai: 66, ao: 12, k: 0.3 }), nd(1.42, -0.08, 12), nd(1.7, 0.26, 92, { k: 0.45 }), nd(1.56, 0.58, 172, { k: 0.4 }),
      nd(0.82, 0.6, undefined, { ai: 184, ao: 128 }), nd(0.3, 0.98, 178), nd(-0.6, 0.9, 210),
    ],
    C: [0.82, 0.6], U: [1.56, 0.58], depth: 0.26, drop: 0.5,
    eye: [0.56, -0.26], eyeDesign: { style: "bead", rx: 0.095, ry: 0.115 },
    snout: [1.78, 0.02], atlas: [-0.3, 0.36], ear: [-0.5, -0.74],
    muzzle: [nd(0.96, -0.16, undefined, { ai: 66, ao: 12, k: 0.3 }), nd(1.42, -0.08, 12), nd(1.7, 0.26, 92, { k: 0.45 }), nd(1.56, 0.58, 172, { k: 0.4 }), nd(0.82, 0.6, undefined, { ai: 184, ao: -100 }), nd(0.8, 0.2, -76)],
    nose: (h) => pathEl(bez(h.N([nd(1.46, -0.14, -24), nd(1.7, -0.16, 24), nd(1.84, 0.04, 96), nd(1.66, 0.16, 190), nd(1.46, 0.02, -108)])).d, `fill="palette(nose)" ${ink(h.W * 0.8)}`) + dot(h, 1.66, -0.07, 0.07, 0.03, "#ffffff", -14, `opacity="0.5"`),
  },
  // A long dark face under a cap of wool.
  sheep: {
    tilt: 22,
    outline: [
      nd(-0.84, 0.2, -86), nd(-0.1, -0.86, 0), nd(1.0, -0.52, 16), nd(1.74, -0.14, 44, { k: 0.3 }), nd(1.9, 0.26, 96, { k: 0.45 }), nd(1.7, 0.56, 174, { k: 0.4 }),
      nd(1.2, 0.56, undefined, { ai: 184, ao: 160 }), nd(0.3, 0.76, 182), nd(-0.5, 0.7, 204),
    ],
    C: [1.2, 0.56], U: [1.7, 0.56], depth: 0.22, drop: 0.36,
    eye: [0.5, -0.2], eyeDesign: { style: "white", rx: 0.2, ry: 0.25 },
    snout: [1.92, 0.2], atlas: [-0.35, 0.3], ear: [-0.5, -0.3],
    nose: (h) => stroke(h, [nd(1.66, 0.02, 60), nd(1.8, 0.2, 40)], 0.9, "palette(coatFar)"),
    // The wool cap: three tufts over the skull.
    extra: (h) => {
      const d = bez(h.N([
        nd(-0.98, 0.1, undefined, { ai: 200, ao: -100 }), nd(-0.86, -0.5, undefined, { ai: -40, ao: -110, k: 0.5 }), nd(-0.4, -1.02, undefined, { ai: -10, ao: -80, k: 0.5 }),
        nd(0.2, -1.04, undefined, { ai: 20, ao: -40, k: 0.5 }), nd(0.74, -0.66, undefined, { ai: 70, ao: 150, k: 0.5 }), nd(0.3, -0.5, undefined, { ai: 190, ao: 130, k: 0.4 }), nd(-0.3, -0.2, 160),
      ])).d;
      return pathEl(d, `fill="palette(mane)" ${ink(h.W)}`);
    },
  },
  // A teardrop: a round skull running to a pointed nose.
  mouse: {
    tilt: 0,
    outline: [
      nd(-0.92, 0.2, -86), nd(-0.15, -0.9, 0), nd(0.7, -0.5, 40), nd(1.5, 0.04, 30, { k: 0.3 }), nd(1.74, 0.24, 96, { k: 0.42 }), nd(1.56, 0.42, 176, { k: 0.4 }),
      nd(1.0, 0.46, undefined, { ai: 186, ao: 150 }), nd(0.3, 0.86, 180), nd(-0.5, 0.8, 212),
    ],
    C: [1.0, 0.46], U: [1.56, 0.42], depth: 0.16, drop: 0.3,
    eye: [0.46, -0.16], eyeDesign: { style: "bead", rx: 0.15, ry: 0.18 },
    snout: [1.8, 0.18], atlas: [-0.15, 0.3], ear: [-0.3, -0.7], earGap: [0.6, -0.16],
    nose: (h) => dot(h, 1.72, 0.17, 0.13, 0.12, "palette(nose)", 0, ink(h.W * 0.7)),
    extra: (h, o) => (o.whiskers ? whiskers(h, 1.4, 0.3, 0.8) : ""),
  },
  // A boxy reptile: a brow ridge, a long square snout with a nostril bump, a strong jaw.
  dragon: {
    tilt: 0,
    outline: [
      nd(-0.88, 0.2, -82), nd(-0.3, -0.84, -8), nd(0.5, -0.8, 14, { k: 0.3 }), nd(0.86, -0.42, undefined, { ai: 62, ao: 14, k: 0.3 }), nd(1.5, -0.24, 4), nd(1.92, -0.34, -4, { k: 0.3 }), nd(2.22, 0.02, 94, { k: 0.45 }),
      nd(2.06, 0.44, 174, { k: 0.4 }), nd(1.4, 0.46, 181), nd(0.72, 0.42, undefined, { ai: 188, ao: 126 }), nd(0.26, 0.86, 176), nd(-0.5, 0.76, 216),
    ],
    C: [0.72, 0.42], U: [2.06, 0.44], depth: 0.3, drop: 0.66,
    eye: [0.52, -0.3], eyeDesign: { style: "iris", rx: 0.24, ry: 0.19, tilt: 12, iris: "#f4d24a", pupil: [0.2, 0.8] },
    snout: [2.24, 0.0], atlas: [-0.45, 0.4], ear: [-0.5, 0.0],
    nose: (h) => dot(h, 1.98, -0.12, 0.06, 0.04, "palette(ink)", -20),
  },
};

// ------------------------------------------------------------------ front faces

export interface FrontDesign {
  /** The right half of the head's outline, from the top centre down to the chin centre. */
  half: Node[];
  /** The muzzle pad: centre height, half width, half height (the `muzzle` marking fills it). */
  pad?: [number, number, number];
  /** Eyes: half the distance between them, their height. */
  eyes: [number, number];
  /** The nose's height and half width, the mouth's height and half width. */
  nose: [number, number]; mouth: [number, number];
  /** Ears: half the distance between their bases, their height, their lean outward (degrees from straight up). */
  ears: [number, number, number];
  /** The right half of a patch from the cheeks down (a fox's white cheeks), from the top centre to the chin. */
  cheeks?: Node[];
}

export const FRONT: Record<MuzzleKind, FrontDesign> = {
  dog: { half: [nd(0, -1, 0), nd(0.86, -0.42, 78), nd(0.8, 0.4, 112), nd(0.42, 0.98, 168, { k: 0.4 }), nd(0, 1.06, 180)], pad: [0.52, 0.52, 0.5], eyes: [0.4, -0.22], nose: [0.22, 0.2], mouth: [0.66, 0.26], ears: [0.74, -0.6, 0] },
  cat: { half: [nd(0, -0.92, 0), nd(0.92, -0.3, 76), nd(1.22, 0.5, undefined, { ai: 52, ao: 172, k: 0.3 }), nd(0.5, 0.82, 164), nd(0, 0.9, 180)], pad: [0.5, 0.36, 0.26], eyes: [0.44, -0.12], nose: [0.36, 0.09], mouth: [0.58, 0.18], ears: [0.56, -0.7, 22] },
  fox: { half: [nd(0, -0.9, 0), nd(0.84, -0.4, 66), nd(1.3, 0.36, undefined, { ai: 50, ao: 166, k: 0.3 }), nd(0.44, 0.74, 138), nd(0.16, 1.1, 130, { k: 0.4 }), nd(0, 1.16, 180)], eyes: [0.42, -0.2], nose: [0.92, 0.13], mouth: [1.08, 0.12], ears: [0.52, -0.62, 20],
    cheeks: [nd(0, 0.18, 0), nd(0.3, 0.2, 10), nd(1.3, 0.36, undefined, { ai: -8, ao: 166, k: 0.3 }), nd(0.44, 0.74, 138), nd(0.16, 1.1, 130, { k: 0.4 }), nd(0, 1.16, 180)] },
  horse: { half: [nd(0, -1, 0), nd(0.64, -0.5, 80), nd(0.52, 0.6, 98), nd(0.5, 1.4, 96, { k: 0.4 }), nd(0.3, 1.78, 160, { k: 0.4 }), nd(0, 1.82, 180)], pad: [1.5, 0.5, 0.36], eyes: [0.5, -0.28], nose: [1.46, 0.26], mouth: [1.7, 0.16], ears: [0.36, -0.86, 10] },
  snout: { half: [nd(0, -0.96, 0), nd(0.96, -0.2, 84), nd(0.8, 0.62, 122), nd(0.36, 0.98, 166), nd(0, 1.02, 180)], eyes: [0.46, -0.24], nose: [0.3, 0.42], mouth: [0.72, 0.22], ears: [0.6, -0.72, 50] },
  rabbit: { half: [nd(0, -0.95, 0), nd(0.76, -0.4, 74), nd(0.98, 0.4, 100), nd(0.5, 0.86, 162), nd(0, 0.92, 180)], pad: [0.5, 0.4, 0.26], eyes: [0.42, -0.14], nose: [0.34, 0.08], mouth: [0.56, 0.15], ears: [0.3, -0.84, 8] },
  bear: { half: [nd(0, -0.96, 0), nd(0.98, -0.2, 84), nd(0.86, 0.56, 118), nd(0.4, 0.96, 166), nd(0, 1.0, 180)], pad: [0.46, 0.5, 0.4], eyes: [0.42, -0.2], nose: [0.24, 0.2], mouth: [0.62, 0.22], ears: [0.72, -0.72, 30] },
  sheep: { half: [nd(0, -0.86, 0), nd(0.66, -0.4, 78), nd(0.6, 0.5, 100), nd(0.36, 1.22, 140, { k: 0.4 }), nd(0, 1.34, 180)], eyes: [0.36, -0.14], nose: [0.92, 0.14], mouth: [1.08, 0.14], ears: [0.6, -0.36, 80] },
  mouse: { half: [nd(0, -0.9, 0), nd(0.84, -0.3, 78), nd(0.74, 0.44, 124), nd(0.2, 0.92, 150, { k: 0.4 }), nd(0, 0.96, 180)], eyes: [0.38, -0.12], nose: [0.66, 0.11], mouth: [0.84, 0.12], ears: [0.66, -0.66, 30] },
  dragon: { half: [nd(0, -0.84, 0), nd(0.56, -0.8, 10, { k: 0.3 }), nd(0.9, -0.36, 80), nd(0.76, 0.3, 106), nd(0.56, 0.96, 110, { k: 0.4 }), nd(0.3, 1.2, 164, { k: 0.4 }), nd(0, 1.22, 180)], pad: [0.86, 0.5, 0.36], eyes: [0.44, -0.3], nose: [0.72, 0.2], mouth: [1.0, 0.24], ears: [0.86, 0.1, 120] },
};

/** The ears of each kind on a front face: half the distance between their bases, their height, their lean outward. */
export const FRONT_EARS: Record<EarKind, [number, number, number]> = {
  floppy: [0.8, -0.5, 0], pointy: [0.56, -0.7, 22], tall: [0.52, -0.62, 20], long: [0.3, -0.84, 8], round: [0.7, -0.7, 30], horse: [0.36, -0.86, 10], flop: [0.6, -0.72, 52], fin: [0.86, 0.1, 120],
};
