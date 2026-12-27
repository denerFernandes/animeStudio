/**
 * The 2.5D model of a character: the volumes of the head, face, hair, torso, clothes and accessories built from a look and its anatomy, and the keep-out volumes hands stay out of.
 */
import { type Sdf, type V3, above, blend, box, bumpy, capsule, ellipsoid, grow, intersect, normal, smoothstep, sphere, subtract, surfaceZ, taper, union } from "../volume";
import { type CartoonJaw, type CartoonLook, type CartoonStyle } from "./look";
import { type Build, type CartoonAnatomy, cartoonAnatomy, m_ry, isChibi, natural, styleOf, THIGH_R } from "./anatomy";
import { haircut } from "./haircuts";
import { type Lock } from "./locks";

// ------------------------------------------------------------------ the model

export interface Model {
  b: Build;
  /** Key heights. */
  y: { hip: number; waist: number; shoulder: number; torsoTop: number; neckTop: number; head: number; eye: number; brow: number; nose: number; mouth: number; ear: number; top: number };
  head: Sdf;
  /** The head without its nose (what the eyes of a profile are drawn on). */
  face: Sdf;
  /** The ellipsoids the head (cranium and face) is blended from: [centre, radii] — its occluder. */
  headParts: [V3, V3][];
  /** The nose's ellipsoids (on the face; part of `head`). */
  noseParts: [V3, V3][];
  ears: Sdf;
  hair: Sdf;
  /** The hair as styled, before a hat, a veil or something behind an ear: its bulk round the head. */
  bulk: Sdf;
  hairColor: (p: V3) => string;
  /** A ponytail on its own spring bone: the volume, where it is tied and where it ends. */
  tail?: { sdf: Sdf; color: (p: V3) => string; pivot: V3; end: V3 };
  /** The locks of the hair, drawn one by one over its mass (`locksView`). */
  locks: Lock[];
  /** What is worn over the hair (part of `hair`): a hat, a veil, something behind an ear — drawn over the locks. */
  worn?: Sdf;
  /** Its main colour (a palette key). */
  wornBase?: string;
  tailLocks?: Lock[];
  /** The hair covers the ears: they are not drawn. */
  overEars?: boolean;
  /** An ear: how far out its middle is, and its radii. */
  ear: { x: number; r: V3 };
  /** How far below the head's middle the hair goes (head radii; drawn on a taller grid). */
  hairDown: number;
  /** Big hair that bounces (perm, afro, puffs, long hair). */
  bouncy: boolean;
  /** A veil hangs from the head (drawn on a taller grid). */
  veil?: boolean;
  /** The nose volume (part of `head`), to outline it where it stands out. */
  nose?: Sdf;
  /** An anime nose: a fine ridge, no outline of its own — one small mark on the face (`faceView`), the face's outline from the side. */
  fineNose?: boolean;
  headColor: (p: V3) => string;
  /** Something in the shirt pocket (part of the torso). */
  torsoItem?: Sdf;
  neck: Sdf;
  neckR: number;
  torso: Sdf;
  torsoColor: (p: V3) => string;
  skirt?: Sdf;
  skirtColor?: (p: V3) => string;
  eye: { x: number; rx: number; ry: number };
  mouthW: number;
  /** How squarely a mouth corner must face the camera to be drawn. */
  mouthMargin: number;
  /** Pupil radius (head radii). */
  pupil: number;
  /** Room between the mouth and the bottom of the chin (an open mouth stays inside the face). */
  chinRoom: number;
  /** Cel shadows drawn on the volumes (false: flat colours). */
  shade: boolean;
  /** Radius of the shoulder caps (the torso's capsule across the shoulders). */
  sh: number;
  /** The hips' half width as drawn (the torso's bottom). */
  hipHalf: number;
  /** The chest's half width, a fraction of the shoulders'. */
  chest: number;
  /** The belly ellipsoid's centre and half height, fractions of the torso below the hips' top. */
  belly: [number, number];
  /** The hips ellipsoid's centre forward and half depth, fractions of the body's half depth, and its half height, of the torso's. */
  hipsZ: [number, number, number];
  /** Where the torso's drawing is cut, a little under the hip joints (without a roll or a coat): its hem. */
  cutY: number;
  /**
   * Where the torso's drawing goes from the top's colour to the trousers' (the shirt's drawn hem, the
   * waist of overalls); none where it is one cloth down to its end (a dress).
   */
  hemY?: number;
  /**
   * A heavy look's roll over the waistband (part of `torso`, which is then drawn uncut): two slabs with
   * round edges crossed — one wide, one deep — that blend into an oval with a flat underside (`bottom`);
   * `cloth`: the half width and half depth of the thighs' tops it holds.
   */
  roll?: { slabs: { c: V3; half: V3; round: number }[]; bottom: number; cloth: [number, number] };
  /** The shoulder line's slopes from the base of the neck to the shoulders' ends (part of `torso`, anime proportions): capsules `from` → `to`. */
  slopes: { from: V3; to: V3; r: number }[];
  /**
   * A suit jacket's skirt (a blazer over trousers, shorts or bare legs): the jacket hanging below the
   * torso's drawing over the hips to the crotch, which the legs' solid draws (`legsSolid`) — slabs
   * with round edges crossed as the roll's are (the first the widest, the others narrower and
   * deeper: the hips' own round section from any side, not a box as wide as it is deep), one volume
   * (`blend`) from `top` (the torso's drawing goes on under it down to `end`) to a flat `hem`, its
   * fronts parted `slit` either side of the middle.
   */
  coat?: { slabs: { c: V3; half: V3; round: number }[]; top: number; end: number; hem: number; blend: number; slit: number; taper: number };
  /** The thigh's radius at the hip, as the legs' solid draws it. */
  thigh: number;
  /** How `heavy` fills the figure out (`Girth`): the torso's sizes as drawn and the limbs' factors. */
  girth: Girth;
  /** The style it is drawn in. */
  style: Required<CartoonStyle>;
}

/**
 * A look's `heavy` as the figure is drawn (the lean sizes, and factors of 1, at `heavy` 0): the
 * waist's and the hips' half widths, the chest's and the belly's ellipsoids (the belly sagging over
 * the waistband, wider than the waist: love handles), a fuller seat, and what the limbs' radii are
 * multiplied by — upper arm, elbow, wrist; thigh, calf, ankle.
 */
export interface Girth {
  heavy: number;
  W: number; H: number;
  chest: { z: number; r: V3 };
  belly: { y: number; z: number; r: V3 };
  /** The hips' half depth grows by this (body depths), their centre half as far back. */
  seat: number;
  /** The shoulders' half width grows by this: the arms hang from a wider trunk. */
  shoulder: number;
  arm: [number, number, number];
  leg: [number, number, number];
}

/**
 * The girth of a look on a build: `heavy` is weight all over, not a belly alone — a wider, deeper
 * trunk whose belly sags, fuller hips, thighs, calves and upper arms. On a woman more of it goes to
 * the hips, the thighs and the bust and less to the front of the belly.
 */
export function girthOf(look: CartoonLook, b: Build, chest: number, belly: [number, number]): Girth {
  const heavy = look.heavy ?? 0, f = !!look.female;
  const W = b.W * (f ? 0.86 : 1) + heavy * b.W * 0.35 + heavy * b.W * (f ? 0.3 : 0.15);
  // (The hips' share is measured on the waist: a build's hips may be much wider than it already.)
  const H = b.H * (f ? 1.04 : 1) + heavy * b.H * 0.2 + heavy * b.W * (f ? 0.45 : 0.2);
  return {
    heavy, W, H,
    chest: { z: heavy * b.D * (f ? 0.34 : 0.1), r: [b.S * chest, b.T * 0.36, b.D * (1 + heavy * (f ? 0.42 : 0.22))] },
    belly: {
      y: -b.L - b.T * (belly[0] - heavy * (f ? 0.02 : 0.13)), z: heavy * b.D * (f ? 0.32 : 0.55),
      r: [W + heavy * b.W * (f ? 0.08 : 0.12), b.T * (belly[1] + heavy * 0.07), b.D * (1 + heavy * (f ? 0.42 : 0.6))],
    },
    seat: heavy * (f ? 0.22 : 0.06),
    shoulder: heavy * b.S * 0.06,
    arm: [1 + heavy * 0.55, 1 + heavy * 0.4, 1 + heavy * 0.15],
    leg: [1 + heavy * 0.5, 1 + heavy * 0.4, 1 + heavy * 0.45],
  };
}

/** Half width of the part of a face that looks at the camera at a height (a mouth must fit in it). */
export function frontHalf(head: Sdf, y: number, u: number) {
  let x = 0;
  for (; x < u * 1.2; x += u * 0.02) {
    const z = surfaceZ(head, x, y);
    if (z === undefined || normal(head, [x, y, z])[2] < 0.6) break;
  }
  return x;
}

/** The lowest point of the chin under the middle of the mouth. */
function chinBottom(head: Sdf, from: number, u: number) {
  let y = from;
  while (y < from + u * 1.5 && surfaceZ(head, 0, y + u * 0.02) !== undefined) y += u * 0.02;
  return y;
}

/**
 * `mirror`: the body's own left and right swapped for the asymmetric details (a breast pocket, a
 * side part, something behind an ear) — drawn for a character facing left (the rig is mirrored, so
 * the details land back on the same side of the body).
 */
/**
 * The roll over the waistband of a heavy look, about the hips (their ellipsoid: `hipsR`, `hipsFwd`):
 * its flat underside below the torso's `cut`, further forward than back. It holds the tops of the
 * thighs (at `hx` either side, `thigh` in radius, with the cloth over them) — the trousers come out
 * of its underside, inside its edge all round.
 */
/**
 * A suit jacket (a blazer). Its skirt: how far above the hip joints it goes on from the torso's
 * drawing (at them), how far below them that drawing goes on under it, how far below them its hem
 * hangs — about the crotch —, how far below a heavy torso's roll at least, how much wider than the
 * torso it hangs, the rounding of its edges and the blend of its slabs — small, the hem stays flat —
 * (of the torso's length); how wide each slab is, of the section's half width. Its fronts: how far
 * down the torso the button is, and how fast they part below it (half the gap, a unit down).
 */
const COAT = { seam: 0, lap: 0.06, below: 0.135, roll: 0.1, flare: 0.002, round: 0.018, blend: 0.012, section: [1, 0.86, 0.66, 0.38], button: 0.6, part: 0.09 };

function rollOf(g: Girth, b: Build, hipsR: V3, hipsFwd: number, cut: number, hx: number, thigh: number): NonNullable<Model["roll"]> {
  const soft = b.T * (0.07 + g.heavy * 0.05), bottom = cut + 2 + g.heavy * b.T * 0.025;
  const cloth = thigh + 6;
  const ry = Math.max(soft, (bottom + b.L + cloth) / 2);
  const fwd = g.heavy * b.D * 0.25;
  const rx = Math.max(hipsR[0] * 1.03, hx + cloth) + g.heavy * b.W * 0.06;
  const rz = Math.max(hipsR[2] * 1.03, cloth + Math.abs(hipsFwd)) + fwd;
  const slab = (c: V3, half: V3) => ({ c, half, round: Math.min(soft, half[0], half[1], half[2]) * 0.96 });
  return {
    bottom,
    cloth: [hx + thigh, thigh],
    slabs: [
      slab([0, bottom - ry, fwd * 0.5], [rx, ry, cloth * 0.78 + fwd * 0.5]),
      slab([0, bottom - ry, hipsFwd + fwd], [Math.max(hx + cloth * 0.7, rx * 0.72), ry, rz]),
    ],
  };
}

/**
 * The outline of an anime face from the front, as drawn (head radii below the head's middle): its half
 * width, and how far back it goes. Full to the cheekbones, then the jaw in one clean line to a small
 * chin — an inverted egg on a girl, longer with a marked jaw on a man, rounder and shorter on a child.
 * From the side `back` is the jaw: straight up from the chin to its corner under the ear.
 */
const ANIME_FACE: Record<"female" | "male" | "young" | "chibi" | "chibiWoman" | "chibiMale", [y: number, half: number, back: number][]> = {
  female: [[-0.4, 0.93, -0.8], [0, 0.945, -0.72], [0.16, 0.93, -0.6], [0.36, 0.875, -0.42], [0.56, 0.775, -0.2], [0.67, 0.686, -0.1], [0.745, 0.625, -0.02], [0.79, 0.575, 0.05], [0.835, 0.526, 0.12], [0.9, 0.455, 0.22], [1.0, 0.326, 0.37], [1.08, 0.206, 0.49], [1.12, 0.12, 0.56], [1.14, 0.05, 0.63]],
  male: [[-0.4, 0.93, -0.8], [0, 0.94, -0.72], [0.16, 0.925, -0.6], [0.36, 0.875, -0.42], [0.56, 0.785, -0.2], [0.67, 0.699, -0.12], [0.745, 0.64, -0.06], [0.79, 0.59, 0], [0.835, 0.541, 0.07], [0.9, 0.47, 0.17], [1.0, 0.337, 0.33], [1.08, 0.22, 0.46], [1.12, 0.13, 0.55], [1.14, 0.05, 0.64]],
  young: [[-0.4, 0.94, -0.8], [0, 0.965, -0.72], [0.2, 0.96, -0.56], [0.4, 0.915, -0.36], [0.67, 0.749, -0.1], [0.745, 0.683, -0.01], [0.79, 0.634, 0.06], [0.835, 0.579, 0.13], [0.9, 0.5, 0.23], [0.99, 0.38, 0.36], [1.07, 0.247, 0.47], [1.11, 0.13, 0.54], [1.13, 0.05, 0.6]],
  // (Chibi: full round cheeks down to the mouth, then a short, wide, soft chin.)
  chibi: [[-0.4, 0.95, -0.8], [0, 0.98, -0.72], [0.22, 0.965, -0.56], [0.42, 0.91, -0.36], [0.58, 0.84, -0.2], [0.67, 0.787, -0.12], [0.745, 0.741, -0.03], [0.79, 0.7, 0.04], [0.835, 0.66, 0.11], [0.9, 0.592, 0.21], [0.99, 0.465, 0.34], [1.07, 0.3, 0.45], [1.11, 0.19, 0.52], [1.13, 0.12, 0.59]],
  chibiWoman: [[-0.4, 0.95, -0.8], [0, 0.975, -0.72], [0.22, 0.955, -0.56], [0.42, 0.895, -0.38], [0.58, 0.815, -0.2], [0.67, 0.75, -0.12], [0.745, 0.695, -0.03], [0.79, 0.646, 0.04], [0.835, 0.598, 0.11], [0.9, 0.522, 0.21], [0.99, 0.394, 0.35], [1.07, 0.249, 0.46], [1.11, 0.14, 0.53], [1.13, 0.07, 0.59]],
  chibiMale: [[-0.4, 0.95, -0.8], [0, 0.965, -0.72], [0.22, 0.945, -0.56], [0.42, 0.89, -0.38], [0.58, 0.82, -0.2], [0.67, 0.767, -0.12], [0.745, 0.72, -0.05], [0.79, 0.679, 0.01], [0.835, 0.637, 0.08], [0.9, 0.568, 0.18], [0.99, 0.444, 0.32], [1.07, 0.29, 0.44], [1.11, 0.16, 0.52], [1.13, 0.08, 0.59]],
};

/**
 * The profile of an anime face, as drawn: how far forward the middle of the face comes (head radii), from
 * the forehead round under the chin — a round forehead, the dip of the bridge between the eyes, a short
 * nose rising to a small pointed tip, back under it to the lip, the mouth, the chin a little behind them.
 * Heights go by the features, so the line stays on them wherever a face has them: 0 the eyes, 1 the tip
 * of the nose, 2 the mouth, 3 the bottom of the chin; above the eyes, head radii over them.
 */
const ANIME_PROFILE: Record<"female" | "male" | "young" | "chibi", [at: number, front: number][]> = {
  female: [[-0.58, 0.8], [-0.4, 0.92], [-0.22, 0.934], [-0.06, 0.9], [0.12, 0.872], [0.36, 0.88], [0.62, 0.908], [0.84, 0.956], [0.96, 0.991], [1.02, 0.993], [1.1, 0.963], [1.28, 0.912], [1.48, 0.898], [1.72, 0.91], [1.88, 0.906], [2, 0.882], [2.08, 0.894], [2.18, 0.888], [2.36, 0.857], [2.55, 0.864], [2.7, 0.854], [2.84, 0.815], [2.94, 0.755], [3, 0.665]],
  male: [[-0.58, 0.8], [-0.4, 0.92], [-0.18, 0.94], [-0.04, 0.914], [0.1, 0.886], [0.34, 0.9], [0.62, 0.945], [0.86, 1.005], [0.97, 1.03], [1.02, 1.03], [1.11, 0.982], [1.28, 0.922], [1.5, 0.906], [1.72, 0.912], [1.88, 0.908], [2, 0.888], [2.08, 0.898], [2.18, 0.892], [2.36, 0.868], [2.55, 0.884], [2.72, 0.878], [2.86, 0.84], [2.94, 0.78], [3, 0.68]],
  young: [[-0.58, 0.8], [-0.4, 0.92], [-0.22, 0.934], [-0.06, 0.9], [0.12, 0.87], [0.36, 0.875], [0.64, 0.9], [0.86, 0.945], [0.98, 0.976], [1.04, 0.972], [1.14, 0.94], [1.32, 0.905], [1.55, 0.895], [1.78, 0.902], [2, 0.874], [2.1, 0.884], [2.36, 0.848], [2.55, 0.85], [2.7, 0.838], [2.84, 0.8], [2.94, 0.735], [3, 0.64]],
  chibi: [[-0.62, 0.8], [-0.44, 0.92], [-0.24, 0.938], [-0.06, 0.906], [0.14, 0.876], [0.4, 0.88], [0.68, 0.904], [0.88, 0.944], [0.98, 0.97], [1.04, 0.966], [1.14, 0.942], [1.32, 0.908], [1.55, 0.898], [1.78, 0.902], [2, 0.876], [2.1, 0.884], [2.36, 0.85], [2.55, 0.85], [2.7, 0.836], [2.84, 0.798], [2.94, 0.73], [3, 0.63]],
};
/** Where the nose is on the profile, and how wide it is there (half, head radii): the rest of the line is the face's. */
const PROFILE_NOSE: [at: number, half: number][] = [[0.05, 0.05], [0.6, 0.055], [1, 0.075], [1.3, 0.07]];

/** A smooth curve through points, never past them (monotone cubic: no bulge between two), read from a table: it is looked up often. */
function tableOf(rows: [at: number, v: number][], n = 192): (at: number) => number {
  const slope = (i: number) => {
    const d = (a: number) => (rows[a + 1][1] - rows[a][1]) / (rows[a + 1][0] - rows[a][0]);
    if (i === 0) return d(0);
    if (i === rows.length - 1) return d(i - 1);
    const [p, q] = [d(i - 1), d(i)];
    return p * q <= 0 ? 0 : (2 * p * q) / (p + q);
  };
  const exact = (y: number) => {
    let i = 0;
    while (i < rows.length - 2 && y > rows[i + 1][0]) i++;
    const h = rows[i + 1][0] - rows[i][0], t = (y - rows[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * rows[i][1] + (t3 - 2 * t2 + t) * h * slope(i) + (3 * t2 - 2 * t3) * rows[i + 1][1] + (t3 - t2) * h * slope(i + 1);
  };
  const y0 = rows[0][0], y1 = rows[rows.length - 1][0], table = Float64Array.from({ length: n + 1 }, (_, i) => exact(y0 + ((y1 - y0) * i) / n));
  return (y) => {
    const f = Math.max(0, Math.min(n, ((y - y0) / (y1 - y0)) * n)), i = Math.min(n - 1, Math.floor(f));
    return table[i] + (table[i + 1] - table[i]) * (f - i);
  };
}

/** Whether an anime face is seen as a profile: its outline is the profile's own line (`ANIME_PROFILE`), traced close up. */
export const inProfile = (m: Model, theta: number) => !!m.fineNose && theta > 1.1 && theta < 1.62;

/** The volumes of an anime face (`ANIME_FACE`, `ANIME_PROFILE`) and of its nose: elliptical slices. `at` its features' heights (head radii below the head's middle). */
function animeFace(hy: number, u: number, kind: keyof typeof ANIME_FACE, jaw: CartoonJaw, heavy: number, at: { eye: number; nose: number; mouth: number }): { face: Sdf; nose: Sdf; tip: number } {
  // (The other jaws are this one fuller at the cheeks, wider at the chin or narrower.)
  const near = (y: number, at: number, w: number) => Math.max(0, 1 - ((y - at) / w) ** 2);
  const more = (y: number) => (jaw === "chubby" ? 0.13 * near(y, 0.72, 0.5) : jaw === "square" ? 0.15 * near(y, 0.88, 0.42) : jaw === "pointy" ? -0.05 * near(y, 0.75, 0.4) : 0) + (heavy > 0 ? (0.1 + heavy * 0.08) * near(y, 0.72, 0.52) : 0);
  const rows = ANIME_FACE[kind], y0 = rows[0][0], y1 = rows[rows.length - 1][0];
  const marks = [at.eye, at.nose, at.mouth, y1], down = (t: number) => (t < 0 ? at.eye + t : marks[Math.min(2, Math.floor(t))] + (t - Math.min(2, Math.floor(t))) * (marks[Math.min(2, Math.floor(t)) + 1] - marks[Math.min(2, Math.floor(t))]));
  const line = ANIME_PROFILE[kind === "chibiWoman" || kind === "chibiMale" ? "chibi" : kind].map(([t, z]): [number, number] => [down(t), z]);
  const half = tableOf(rows.map(([y, w]) => [y, w + more(y)])), back = tableOf(rows.map(([y, , b]) => [y, b])), profile = tableOf(line);
  // (The face under its nose: straight from the bridge to the lip.)
  const n0 = down(PROFILE_NOSE[0][0]), n1 = down(PROFILE_NOSE[PROFILE_NOSE.length - 1][0]), z0 = profile(n0), z1 = profile(n1);
  const front = tableOf([...line.filter(([y]) => y < n0 - 1e-6), [n0, z0], [n1, z1], ...line.filter(([y]) => y > n1 + 1e-6)]);
  const wide = tableOf(PROFILE_NOSE.map(([t, w]) => [down(t), w]));
  const slices = (w: (y: number) => number, a: (y: number) => number, b: (y: number) => number, top: number, low: number): Sdf => (x, y, z) => {
    const v = (y - hy) / u, W = w(v), A = a(v), B = b(v), d = (A - B) / 2, k = Math.hypot(x / u / W, (z / u - (A + B) / 2) / d);
    // (The walls lean in towards the chin: the distance across them is shorter than the level one.)
    return Math.max((k - 1) * Math.min(W, d) * u * 0.7, (top - v) * u, (v - low) * u);
  };
  return { face: slices(half, front, back, y0, y1), nose: slices(wide, profile, (y) => front(y) - 0.22, n0, n1), tip: profile(at.nose) };
}

/** A heavy face's cheeks (head radii): centre, radii at `heavy` 0 and what `heavy` 1 adds to them. */
const FAT_FACE = { x: 0.5, y: 0.56, z: 0.14, r: [0.32, 0.3, 0.42] as V3, g: [0.16, 0.08, 0.1] as V3 };

export function model(look: CartoonLook, mirror = false, a: CartoonAnatomy = cartoonAnatomy(look), style: Required<CartoonStyle> = styleOf(undefined)): Model {
  const shade = style.shade;
  const M = mirror ? -1 : 1;
  const A = a.body, F = a.face;
  const b: Build = { L: A.hip, T: A.torso, n: A.neck, u: A.head, S: A.shoulders, W: A.waist, H: A.hips, D: A.depth, arm: a.limbs.arm, leg: a.limbs.leg, hand: a.limbs.hand, shoe: a.limbs.shoe, eye: F.eye[1] / 0.235 };
  const heavy = look.heavy ?? 0;
  const u = b.u;
  const L = b.L, T = b.T;
  const hip = -L, waist = -L - T * 0.1, torsoTop = -L - T, shoulder = torsoTop + T * 0.1;
  const neckTop = torsoTop - b.n;
  const hy = neckTop - u * 0.92;
  const eye = { x: u * F.eyeX, rx: u * F.eye[0], ry: u * F.eye[1] };
  const ey = hy + u * F.eyeY;
  const y = {
    hip, waist, shoulder, torsoTop, neckTop, head: hy, eye: ey, brow: ey - eye.ry - u * F.brow,
    nose: hy + u * F.noseY, mouth: hy + u * F.mouthY, ear: hy + u * F.earY, top: hy - u * 1.14,
  };

  // Head: a cranium and a face (jaw), blended, and a nose (its ellipsoids kept: the head's occluder).
  const headParts: [V3, V3][] = [];
  const hell = (c: V3, rad: V3) => (headParts.push([c, rad]), ellipsoid(c, rad));
  // (Anime: shallower below — from the side the back of the head turns in to the nape and the jaw goes up
  // to the ear, where a whole ball made a flat underside with the chin hung in front of it.)
  const skullTop = hell([0, hy - u * 0.12, -u * 0.08], [u, u * 1.02, u]), skullLow = ellipsoid([0, hy - u * 0.12, -u * 0.08], [u, u * 0.8, u]);
  const cranium: Sdf = style.eyes === "anime" ? (x, yy, z) => (yy > hy - u * 0.12 ? skullLow(x, yy, z) : skullTop(x, yy, z)) : skullTop;
  const jaw = look.jaw ?? "round";
  const chibi = isChibi(style);
  // (An anime face is drawn to its own outline: only its top melts into the cranium.)
  const drawnFace = style.eyes === "anime";
  const young = ["kid", "child", "baby"].includes(look.build);
  const animeHead = drawnFace ? animeFace(hy, u, chibi ? (look.female || young ? (["woman", "elder", "big"].includes(look.build) ? "chibiWoman" : "chibi") : "chibiMale") : young ? "young" : look.female ? "female" : "male", jaw, heavy, { eye: F.eyeY, nose: F.noseY, mouth: F.mouthY }) : undefined;
  const face =
    // Anime: cheeks full at the eyes, the jaw narrowing in straight lines to a small pointed chin.
    animeHead
      ? (hell([0, hy + u * 0.28, u * 0.1], [u * 0.84, u * 0.6, u * 0.78]), hell([0, hy + u * 0.66, u * 0.22], [u * 0.56, u * 0.34, u * 0.52]), hell([0, hy + u * 0.99, u * 0.32], [u * 0.16, u * 0.15, u * 0.24]), animeHead.face)
      : jaw === "square" ? blend(u * 0.18, hell([0, hy + u * 0.42, u * 0.1], [u * 0.86, u * 0.7, u * 0.8]), hell([-u * 0.46, hy + u * 0.74, u * 0.02], [u * 0.36, u * 0.32, u * 0.5]), hell([u * 0.46, hy + u * 0.74, u * 0.02], [u * 0.36, u * 0.32, u * 0.5]), hell([0, hy + u * 0.92, u * 0.32], [u * 0.36, u * 0.24, u * 0.36]))
      : jaw === "pointy" ? blend(u * 0.2, hell([0, hy + u * 0.42, u * 0.1], [u * 0.74, u * 0.7, u * 0.76]), hell([0, hy + u * 0.9, u * 0.3], [u * 0.24, u * 0.24, u * 0.3]))
        : jaw === "chubby" ? hell([0, hy + u * 0.42, u * 0.1], [u * 0.94, u * 0.72, u * 0.86])
          : hell([0, hy + u * 0.42, u * 0.1], [u * 0.8, u * 0.72, u * 0.8]);
  // Heavy: a fuller face on the same cranium — round cheeks low on the face, down to the jaw (jowls).
  const cheek = (s: number) => hell([s * u * FAT_FACE.x, hy + u * FAT_FACE.y, u * FAT_FACE.z], [u * (FAT_FACE.r[0] + heavy * FAT_FACE.g[0]), u * (FAT_FACE.r[1] + heavy * FAT_FACE.g[1]), u * (FAT_FACE.r[2] + heavy * FAT_FACE.g[2])]);
  const lean = blend(u * (drawnFace ? 0.06 : 0.3), cranium, face);
  // (An anime face is fuller in its own outline: two round cheeks set into it made jowls.)
  const cheeks = heavy > 0 ? [cheek(-1), cheek(1)] : [];
  const skullFace = heavy > 0 && !drawnFace ? blend(u * 0.22, lean, ...cheeks) : lean;
  // A nose with volume (it catches the light and casts a shadow), on the face.
  const zn = surfaceZ(skullFace, 0, y.nose) ?? u * 0.8;
  const noseKind = look.nose ?? "button";
  // (A long nose has a bridge up from its tip.)
  const ns: V3 = [u * F.nose[0], u * F.nose[1], u * F.nose[2]];
  // (Its ellipsoids kept too, `noseParts`: the head's occluder and keep-outs reach the tip of the nose —
  // an arm ahead of the face in profile clears the nose, and one behind the head stays behind it.)
  const noseParts: [V3, V3][] = [];
  const nell = (c: V3, rad: V3) => (noseParts.push([c, rad]), ellipsoid(c, rad));
  const tip = animeHead ? nell([0, y.nose, u * (animeHead.tip - 0.06)], [u * 0.05, u * 0.04, u * 0.06]) : nell([0, y.nose, zn + u * F.noseOut], ns);
  // Anime: a fine nose, the profile's own line (`ANIME_PROFILE`) — seen from the side; from the front it is
  // one small mark (`faceView`).
  const nose = animeHead ? animeHead.nose : noseKind === "long" ? blend(u * 0.06, nell([0, y.nose - u * 0.16, zn], [ns[0] * 0.78, u * 0.26, ns[2]]), tip) : tip;
  const head = blend(u * (animeHead ? 0.02 : 0.05), skullFace, nose);
  // (Anime: smaller, flat against the head, from the eyes down to the nose.)
  const [earX, earR]: [number, V3] = chibi ? [0.95, [u * 0.15, u * 0.28, u * 0.18]] : drawnFace ? [0.93, [u * 0.12, u * 0.25, u * 0.17]] : [0.98, [u * 0.17, u * 0.3, u * 0.23]];
  const ears = union(ellipsoid([-u * earX, y.ear, -u * 0.06], earR), ellipsoid([u * earX, y.ear, -u * 0.06], earR));

  // Hair: the mass under the locks, and the locks (`haircut`).
  // (The hair sits on the lean head: fuller cheeks come out under it, they do not push it out.)
  const skull = lean;
  const accent = (inside: Sdf) => (p: V3) => (inside(p[0], p[1], p[2]) < 0 ? "accent" : "hair");
  // A hat's band: hair is gathered and seen from there down. Each hat is made for the head as drawn (all in
  // head radii): its bottom never below the forehead line — just above the brows, wherever the face puts
  // them (big eyes put them higher: the hat sits higher on the head, the crown cut there).
  const brimmed = look.hat === "top" || look.hat === "bowler" || look.hat === "cowboy";
  // (Each hat's lowest edge for the default face — the crown's, the brim's — and how far the forehead
  // line lifts the hat.)
  const hatUp = Math.min(0, y.brow - u * 0.05 - (hy - u * (look.hat === "flatCap" ? 0.26 : brimmed ? 0.55 : 0.32)));
  const bandY = (brimmed ? hy - u * 0.6 : look.hat === "flatCap" ? hy - u * 0.5 : hy - u * 0.32) + hatUp;
  /** How far a volume reaches to the side at a height. */
  const halfWidth = (f: Sdf, yy: number, step: number) => { let x = step * 1.6; while (x > 0 && f(x, yy, 0) > 0) x -= step * 0.01; return x; };
  const cut = haircut(look.hair, {
    u, hy, skull, eyeTop: (y.eye - eye.ry - hy) / u, eyeOut: (eye.x + eye.rx) / u, ear: (y.ear - hy) / u, mouth: (y.mouth - hy) / u,
    fine: style.eyes === "anime" ? 1 : 0.5, female: !!look.female,
    ...(look.hat ? { band: (bandY - hy) / u } : {}), ...(look.hairLine ? { shaved: -M } : {}), ...(look.hair === "sidePart" ? { side: M } : {}),
  });
  const tied = cut.accent ? accent(cut.accent) : () => "hair";
  let hairColor = (p: V3): string => (cut.bare && cut.bare(p[0], p[1], p[2]) < 0 ? "skin" : tied(p) === "hair" && cut.inner?.(p) ? "hairDark" : tied(p));
  const tail: Model["tail"] = cut.tail ? { sdf: cut.tail.sdf, color: accent(cut.tail.tie), pivot: cut.tail.pivot, end: cut.tail.end } : undefined;
  // Below the brows the mass stays beside and behind the face: only locks come down over it.
  let hair: Sdf = (x, yy, z) => Math.max(cut.base(x, yy, z), yy > y.brow ? z - u * 0.3 : -Infinity);
  const bulk = hair, worn: Sdf[] = [];
  if (look.hat) {
    // Hats sit on the hair: the crown over the skull, a peak (cap) or a short brim (flat cap).
    // Hats with a brim all round (top hat, bowler, cowboy): a crown on the skull, the brim a disc. The
    // peak is on the crown's front where it is cut.
    const dy = hatUp;
    const crownTop = hy - u * (look.hat === "top" ? 2.0 : look.hat === "cowboy" ? 1.55 : 1.35) + dy;
    const crown = look.hat === "flatCap"
      ? ellipsoid([0, hy - u * 0.72 + dy, u * 0.05], [u * 1.16, u * 0.46, u * 1.22])
      : look.hat === "top"
        // (As wide as the head where it sits on it.)
        ? box([0, (crownTop + hy - u * 0.62 + dy) / 2, -u * 0.02], [Math.max(u * 0.78, halfWidth(skull, bandY, u) + u * 0.03), (hy - u * 0.62 - crownTop + dy) / 2, Math.max(u * 0.78, halfWidth((x, yy, z) => skull(z, yy, x), bandY, u) + u * 0.05)], u * 0.12)
        : look.hat === "bowler"
          ? intersect(ellipsoid([0, hy - u * 0.75 + dy, -u * 0.02], [u * 1.02, u * 0.62, u * 1.02]), (x, yy) => yy - (hy - u * 0.58 + dy))
          : look.hat === "cowboy"
            ? intersect(ellipsoid([0, hy - u * 0.9 + dy, -u * 0.02], [u * 0.92, u * 0.7, u * 0.86]), (x, yy) => yy - (hy - u * 0.6 + dy))
            : intersect(grow(skull, u * 0.16), (x, yy) => yy - (hy - u * 0.32 + dy));
    const back = look.hat === "capBack" ? -1 : 1;
    const brimR = look.hat === "cowboy" ? u * 1.75 : look.hat === "top" ? u * 1.25 : u * 1.2;
    // How far the crown's front (back, for a cap turned back) stands out at a height, from the
    // default cap's at its peak: the peak moves with it.
    const standOut = (f: Sdf, yy: number) => back * (surfaceZ((x, y2, z) => f(x, y2, back * z), 0, yy) ?? u);
    const peakY = hy - u * 0.4 - (back < 0 ? u * 0.08 : 0) + dy;
    const out = look.hat === "cap" || look.hat === "capBack" ? standOut(crown, peakY) - standOut(intersect(grow(skull, u * 0.16), (x, yy) => yy - (hy - u * 0.32)), peakY - dy) : 0;
    const peak = brimmed
      ? (x: number, yy: number, z: number) => {
          // A cowboy brim curls up at the sides.
          const rr = Math.hypot(x, z + u * 0.02), curl = look.hat === "cowboy" ? Math.max(0, Math.abs(x) - u * 0.9) * 0.45 : 0;
          return Math.max(rr - brimR, Math.abs(yy - (hy - u * 0.6 + dy - curl)) - u * 0.05);
        }
      : look.hat === "flatCap"
        ? intersect(ellipsoid([0, hy - u * 0.5 + dy, u * 0.78], [u * 0.75, u * 0.08, u * 0.42]), (x, yy, z) => u * 0.6 - z)
        // (The peak cut where it would enter the head: in front of it, or behind it turned back.)
        : intersect(ellipsoid([0, peakY, back * u * 0.95 + out], [u * 0.66, u * 0.065, u * 0.62]), (x, yy, z) => u * 0.55 + back * out - back * z);
    const hat = union(crown, peak);
    const under = hair, prevColor = hairColor;
    // A hat sits on the hair: nothing of it shows above the band, outside the crown.
    hair = union(intersect(under, (x, yy, z) => -crown(x, yy, z) + 0.5, (_x, yy) => bandY - yy), hat);
    worn.push(hat);
    hairColor = (p) => (hat(p[0], p[1], p[2]) < 0.6 ? (peak(p[0], p[1], p[2]) < 0.6 ? "hatDark" : "hat") : prevColor(p));
  }
  if (look.veil) {
    // A veil: a thin sheet from the top of the head, round the back, down past the shoulders.
    // Over the head it is a dome round the cranium as drawn (its section at each height, over the
    // hair), below its widest it flares out down the back.
    const [cc, cr] = headParts[0];
    // (Clear of the hair on top, at the sides and at the back.)
    const back: Sdf = (x, yy, z) => bulk(z, yy, -x), over = (x: number, z: number) => { let v = hy - u * 1.9; while (v < hy && bulk(x, v, z) > 0) v += u * 0.01; return v; };
    const out = Math.max(u * 0.12, halfWidth(bulk, cc[1], u) - cr[0] + u * 0.07, halfWidth(back, cc[1], u) - u * 0.1 - cr[0] + u * 0.07);
    const crown = Math.max(cr[1] + u * 0.12, cc[1] - over(0, -u * 0.15) + u * 0.07);
    const veilShell = (x: number, yy: number, z: number) => {
      const top = hy - u * 0.95, bottom = shoulder + T * 0.35;
      if (yy < cc[1] - crown || yy > bottom) return 1;
      const t = Math.max(0, (yy - top) / (bottom - top));
      const dome = (yy < cc[1] ? cr[0] * Math.sqrt(Math.max(0, 1 - ((yy - cc[1]) / crown) ** 2)) : cr[0] + (yy - cc[1]) * 0.6) + out;
      const rad = Math.min(dome, u * (0.96 + t * 0.55) + out), cz = -u * (0.1 + t * 0.35);
      const d = Math.hypot(x, z - cz) - rad;
      return Math.max(Math.abs(d) - u * 0.03, z - (u * 0.35 - t * u * 0.6));
    };
    const under = hair, prev = hairColor;
    hair = union(under, veilShell);
    worn.push(veilShell);
    hairColor = (p) => (veilShell(p[0], p[1], p[2]) < 0.8 ? "veil" : prev(p));
  }
  if (look.earItem) {
    // Resting in the fold above the near ear; its tip (a filter, a sharpened point) towards the face.
    const pencil = look.earItem === "pencil";
    // (Lying on the hair, where that covers the fold.)
    const by = (yy: number, z: number, least: number) => { let x = u * 1.6; while (x > least && bulk(-M * x, yy, z) > u * 0.02) x -= u * 0.01; return -M * x; };
    const a: V3 = [by(y.ear - u * 0.26, -u * 0.48, u * 1.04), y.ear - u * 0.26, -u * 0.48], c: V3 = [by(y.ear - u * 0.38, u * (pencil ? 0.42 : 0.32), u), y.ear - u * 0.38, u * (pencil ? 0.42 : 0.32)];
    // (Straight, clear of the round of the hair between its ends.)
    let bulge = 0;
    for (let t = 0.1; t < 1; t += 0.1) bulge = Math.max(bulge, -M * by(a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t, u) + M * (a[0] + (c[0] - a[0]) * t));
    a[0] -= M * bulge;
    c[0] -= M * bulge;
    const item = capsule(a, c, u * (pencil ? 0.055 : 0.05), u * (pencil ? 0.02 : 0.05));
    const styled2 = hair, prev = hairColor;
    hair = union(styled2, item);
    worn.push(item);
    hairColor = (p) => (item(p[0], p[1], p[2]) < 0.6 ? (p[2] > u * (pencil ? 0.28 : 0.12) ? "earTip" : "earItem") : prev(p));
  }

  // Neck and torso (the pelvis is part of it: the trousers' top).
  // (Heavy: thicker across the shoulders and as deep as a lean one — as thick front to back, it
  // stood from the side as a column nearly as wide as the jaw, not a neck under the head.)
  const neckWide = 1 + heavy * 0.2 + heavy * 0.12;
  const neckR = u * (look.build === "big" ? 0.5 : look.build === "man" ? 0.36 : 0.26) * neckWide * (chibi ? 0.78 : style.proportions === "bigHead" ? 0.85 : 1);
  // (Its base in the middle of the shoulders, inside the torso's top from every side — set back,
  // its end showed as a square stub behind the chest in profile: a neck broken off the body.)
  const neckZ = 0;
  // (… and straight up under the middle of the skull: leaning back to it, the head read as set back.)
  // (Anime, a head deeper than its face: the neck goes up into it a little behind the middle, to the nape.)
  const nape = style.eyes === "anime" ? 1 : 0;
  const neckFrom: V3 = [0, torsoTop + 10, neckZ], neckTo: V3 = [0, hy + u * (nape ? 0.3 : 0.55), -u * 0.04 * nape];
  const neckRound = capsule(neckFrom, neckTo, neckR);
  // (The same capsule, flattened front to back about its axis.)
  const neck: Sdf = neckWide === 1 && !nape ? neckRound : (x, yy, z) => {
    const zc = neckFrom[2] + (neckTo[2] - neckFrom[2]) * Math.max(0, Math.min(1, (yy - neckFrom[1]) / (neckTo[1] - neckFrom[1])));
    const up = nape * Math.max(0, Math.min(1, (yy - neckFrom[1]) / (neckTo[1] + u * 0.55 - neckFrom[1]))), k = neckWide / (1 + 0.12 * up);
    return neckRound(x, yy, zc + (z - zc) * k) / Math.max(1, k);
  };
  // The shoulders: round caps the arms come out of (a blouse's puffed), or, with tube arms, flush
  // with the arm — no ball shoulders.
  const sh = style.limbs === "tube" ? b.arm[0] * 0.5 : look.top === "blouse" ? b.arm[0] * 1.05 : b.arm[0] * 0.75;
  // The chest's half width (of the shoulders'): TV proportions taper from the shoulders down, so an
  // arm hangs beside the chest, not into it (cartoon ones, their arms thicker, a little more).
  const chest = style.proportions === "cartoon" ? 0.78 : natural(style) ? 0.85 : 1;
  // The belly's height and half height (of the torso's): TV proportions keep it above the hips' cut,
  // where the occluder, which has no cut, would hide the top of the legs under the drawing's edge.
  const belly: [number, number] = natural(style) ? [0.37, 0.35] : [0.32, 0.38];
  // The hips' centre forward, half depth (of the body's depth) and half height (of the torso's): TV
  // proportions make a heavy body's hips taller, so its side runs straight from the belly into the
  // trousers (no pinch above the hips), and the hips no deeper than the thighs side by side (no seat
  // sticking out behind the trousers in profile).
  const girth = girthOf(look, b, chest, belly);
  const { W, H } = girth;
  // (Cartoon proportions' thighs are as thick as the body is deep: the hips are as deep as them.)
  const chunky = style.proportions === "cartoon";
  const hipsZ: [number, number, number] = natural(style) ? [0, Math.min(chunky ? 2 : 0.92, ((Math.max(W * 0.98, H * 0.95) * 0.5 + 0.5) * (chunky ? 1.02 : 1.12)) / b.D), (chunky ? CARTOON_HIPS : 0.2) + heavy * 0.2] : [0, 0.92, 0.2];
  const hipsR: V3 = [Math.max(W * 0.98, H * 0.95), T * hipsZ[2], b.D * (hipsZ[1] + girth.seat)], hipsFwd = b.D * (hipsZ[0] - girth.seat * 0.5);
  const upper: Sdf[] = [
    ellipsoid([0, -L - T * 0.68, girth.chest.z], girth.chest.r),
    ellipsoid([0, girth.belly.y, girth.belly.z], girth.belly.r),
  ];
  const yoke = capsule([-b.S + sh * 0.6 - girth.shoulder, shoulder, 0], [b.S - sh * 0.6 + girth.shoulder, shoulder, 0], sh);
  // Anime proportions: the shoulder line slopes from the base of the neck down to the shoulder's
  // end (the trapezius), not a straight bar with square corners.
  const slopes: Model["slopes"] = style.proportions === "anime" || style.proportions === "chibi" ? [-1, 1].map((sd) => ({ from: [0, shoulder - T * SHOULDER_SLOPE, -b.D * 0.1], to: [sd * (b.S - sh * 0.6 + girth.shoulder), shoulder, 0], r: sh * 0.8 })) : [];
  const slope: Sdf[] = slopes.map((s) => capsule(s.from, s.to, s.r));
  const leanTorso = blend(T * 0.12, upper[0], upper[1], ellipsoid([0, -L + T * 0.02, hipsFwd], hipsR), yoke, ...slope);
  // Heavy: the weight rolls over the waistband all round — a soft roll at the hip line, wider and
  // deeper than the hips and lower in front, that the shirt hangs over: the torso is drawn down to
  // its underside (no cut), the trousers or a skirt coming out from under it. (A dress is one piece:
  // it keeps the cut.) The volume is the occluder's own (`torsoOccluder`), so the trousers start
  // exactly at the drawn edge.
  // (The thighs as the legs' solid draws them: `legsSolid`.)
  // (Other proportions: the thighs fill out with `heavy` as far as the hips do, not past them.)
  const [hipX, thighR] = natural(style) ? [hipsR[0] * 0.5 - 1.5, hipsR[0] * 0.5] : [b.H * 0.5, Math.min(b.leg[0] * THIGH_R * girth.leg[0], Math.max(b.leg[0] * THIGH_R, hipsR[0] - b.H * 0.5))];
  const roll = heavy > 0 && look.top !== "dress" ? rollOf(girth, b, hipsR, hipsFwd, -L + 5 + (natural(style) ? 5 : 0), hipX, thighR) : undefined;
  const torso = roll ? blend(T * 0.12, upper[0], upper[1], ellipsoid([0, -L + 5 - hipsR[1], hipsFwd], hipsR), yoke, ...slope, ...roll.slabs.map((s) => box(s.c, s.half, s.round))) : leanTorso;
  // Flat at the hip joints: the legs come out of it (no rounded "diaper" under the trousers).
  const body = torso;
  // (TV proportions: drawn a little lower than the hips' volume — the trousers, drawn over it and a
  // line's half width narrower, leave its side lines showing down to where their own start.)
  const cutY = -L + 5 + (natural(style) ? 5 : 0);
  // A suit jacket hangs below the waist, over the hips and the seat, to the crotch (ending at the
  // waist it read as a waistcoat over the trousers): the torso's own section at the hips let
  // straight down to a flat hem. It is a volume of the legs' solid (`legsSolid`), as a dress's skirt
  // is, not of this drawing: on the 3D skeleton's hips it hangs upright under a leaning torso from
  // every side, hides a hand or a thigh behind it exactly where it is drawn, and the thighs go under
  // it.
  // Slabs crossed as the roll's are — each narrower and deeper than the last, their corners on the
  // torso's section — not one box as wide and as deep as the hips: that one, wider than the torso
  // above it from every side but the front and the back, stood as a sack round the hips.
  // No longer than the crotch: the legs part right under the hem. (Longer, the skirt in the torso's
  // drawing as a box: a sack with the legs loose under it, the hem pierced by a thigh in a walk.)
  let coat: Model["coat"];
  // (Not over a skirt: that one flares from the waist, the jacket ends on it.)
  if (look.top === "blazer" && look.bottom !== "skirt" && look.bottom !== "longSkirt") {
    // It goes on from the drawing at the hip joints (`COAT.seam`: where the hips, or a heavy torso's
    // roll, are at their widest, and a leaning torso turns about), with the section the torso has
    // there — its width, and its depth front and back at each slab's corner (a belly hangs over: the
    // jacket falls from its front) — or that of what it hangs over, whichever is out further: the
    // thighs' tops side by side and the cloth between them, as the legs' solid draws them under a
    // jacket (TV proportions: they are the hips), so no thigh at rest shows beside the jacket from
    // any side.
    const top = -L - T * COAT.seam;
    // (Heavy: below the roll, and past the underside of a belly, which is under the jacket.)
    let under = roll ? roll.bottom + T * COAT.roll - T * COAT.round : -Infinity;
    if (roll) for (let yy = -L; yy < -L + T * 0.5; yy += 0.5) for (let z = 0; z <= b.D * 4; z += b.D / 8) if (body(0, yy, z) < 0) under = Math.max(under, yy);
    const hem = Math.max(-L + T * COAT.below, under + T * COAT.round);
    const cloth = (natural(style) || look.bottom !== "pants" ? thighR : Math.max(thighR, b.leg[0] * 0.6 * girth.leg[1])) + (look.bottom === "pants" ? 0 : 3);
    // (Down to where the torso's drawing ends over it — a heavy torso's roll is widest below the hip
    // joints: measured at them alone, the skirt came out of it with a ledge at the side.)
    const end = roll ? roll.bottom : Math.max(cutY, top + T * COAT.lap);
    const inside = (x: number, z: number) => { for (let yy = top; yy <= end; yy += 1) if (body(x, yy, z) < 0) return true; return false; };
    let X = hipX + cloth;
    for (let x = X; x < b.S * 3; x += 0.5) if (inside(x, 0) || inside(x, hipsFwd)) X = x;
    const section = (x: number): [number, number] => {
      const th = Math.sqrt(Math.max(0, cloth ** 2 - Math.max(0, x - hipX) ** 2));
      let z0 = -th, z1 = th;
      for (let z = -b.D * 4; z <= b.D * 4; z += 0.5) if (inside(x, z)) (z0 = Math.min(z0, z), z1 = Math.max(z1, z));
      return [z0, z1];
    };
    coat = {
      slabs: COAT.section.map((k, i) => {
        // (Its corner between this slab's side and the next one's: the section's own line through it.)
        const [z0, z1] = section((X * (k + (COAT.section[i + 1] ?? 0))) / 2);
        return { c: [0, (top + hem) / 2, (z0 + z1) / 2] as V3, half: [i ? X * k : X + T * COAT.flare, (hem - top) / 2, (z1 - z0) / 2] as V3, round: T * COAT.round };
      }),
      // (The fronts part below the button — `topKey` — as wide down the skirt as there where it goes on.)
      top, hem, end, blend: T * COAT.blend, slit: (top - (torsoTop + T * COAT.button)) * COAT.part,
      // (Heavy: it falls in under the belly to the hem, no wider there than the thighs' tops with
      // the cloth round them — let straight down from the belly's width it stood as a box as wide as
      // the belly over the trousers.)
      taper: roll ? Math.min(1, Math.max(hipX + cloth + T * 0.04, X * (1 - heavy * 0.3)) / X) : 1,
    };
  }
  // (Under a jacket's skirt the drawing ends a little lower: the skirt hangs upright from the hips,
  // and a torso leaning over it — a run — still reaches it behind.)
  const torsoCut: Sdf = roll ? body : (x, yy, z) => Math.max(body(x, yy, z), yy - (coat ? coat.end : cutY));
  // The inside of the collar behind the neck: a darker tone (TV proportions: flat, the neck's
  // outline is the collar's line).
  const collar = natural(style) ? "top" : "topDark";
  // (Heavy: the shirt hangs over the waistband, down to the roll's underside. Overalls: the trousers'
  // waist all round under the bib — the shirt never shows below it at the sides.)
  const hemY = look.top === "dress" ? undefined : look.top === "overalls" ? -L - T * (natural(style) ? 0.3 : 0.14) : waist + heavy * T * 0.16;
  const topKey = (p: V3): string => {
    const [x, yy, z] = p;
    const nearNeck = Math.hypot(x, (z - neckZ) * neckWide) < neckR + 6 && yy < torsoTop + T * 0.14;
    switch (look.top) {
      case "stripes":
        if (nearNeck) return collar;
        return Math.floor((yy - torsoTop) / (T * (look.stripeWidth ?? 0.13))) % 2 ? "top2" : "top";
      case "jersey":
        if (nearNeck || (z > 0 && Math.abs(x) < (torsoTop + T * 0.24 - yy) * 0.5)) return "top2";
        return Math.floor((x + b.S * 2) / (b.S * 0.32)) % 2 ? "top2" : "top";
      case "polo":
        if (z > 0 && Math.abs(x) < neckR * 1.9 && yy < torsoTop + T * 0.16) return "top2";
        return "top";
      case "shirt":
        if (z > 0 && Math.abs(x) < neckR * 1.8 && yy < torsoTop + T * 0.14) return "top2";
        // The breast pocket is on the wearer's left.
        if (z > 0 && M * x > b.S * 0.22 && M * x < b.S * 0.62 && yy > -L - T * 0.76 && yy < -L - T * 0.56) return "pocket";
        return "top";
      case "tank":
        if (Math.abs(x) > b.S * 0.56 && yy < shoulder + T * 0.24) return "skin";
        if (Math.abs(x) < b.S * 0.3 && yy < torsoTop + T * 0.22 && z > 0) return "skin";
        return "top";
      case "overalls":
        if (yy > hemY!) return "bottom";
        if (yy > -L - T * 0.5 && (z > 0 ? Math.abs(x) < b.S * 0.56 : Math.abs(x) < b.S * 0.6)) return "bottom";
        if (Math.abs(Math.abs(x) - b.S * 0.42) < b.S * 0.1) return "bottom";
        return nearNeck ? collar : "top";
      case "blazer": {
        // A closed suit jacket: the collar round the neck, a V opening showing the shirt that closes
        // at the button (widest at the collar, not a bib widening downwards), notched lapels along
        // it, the fronts parting below the button, flap pockets at the hips and a breast pocket.
        const yb = torsoTop + T * COAT.button, ax = Math.abs(x);
        if (z <= 0) return nearNeck ? "lapel" : "top2";
        if (Math.hypot(x, yy - (yb + T * 0.05)) < b.S * 0.05) return "lapel";
        if (yy < yb) {
          const f = (yb - yy) / (yb - torsoTop);
          const open = neckR * 1.15 * f;
          if (ax < open) return "top";
          // The lapel: from the collar it widens to the notch, then narrows to the button.
          const yn = torsoTop + T * 0.22;
          const outer = yy < yn ? neckR * 1.5 + (b.S * 0.3 - neckR * 0.4) * ((yy - torsoTop) / (yn - torsoTop)) : open + (b.S * 0.3 + neckR * 1.1 - open) * ((yb - yy) / (yb - yn)) * 0.85;
          // (The notch: a small step out of the lapel's top corner.)
          const notch = yy > yn - T * 0.07 && yy < yn - T * 0.02 && ax > open + b.S * 0.13;
          if (ax < outer && !notch) return "lapel";
        } else {
          // The fronts part below the button (a cutaway), the shirt then the trousers between them.
          if (ax < (yy - yb) * COAT.part) return yy > waist ? "bottom" : "top";
        }
        // (The flap pockets at the waist: above where the skirt goes on from this drawing — `COAT.seam`.)
        if (yy > waist + T * 0.02 && yy < waist + T * 0.06 && ax > b.S * 0.3 && ax < b.S * 0.72) return "lapel";
        if (M * x > b.S * 0.42 && M * x < b.S * 0.72 && yy > torsoTop + T * 0.36 && yy < torsoTop + T * 0.39) return "lapel";
        return "top2";
      }
      case "jacket":
      case "cardigan":
        return z > 0 && Math.abs(x) < b.S * 0.28 ? (nearNeck ? collar : "top") : "top2";
      default:
        return nearNeck ? collar : "top";
    }
  };
  const period = b.S * 0.17;
  const printed = (p: V3, k: string) => {
    if (k !== "top" || !look.pattern) return k;
    const [x, yy] = p;
    // Vertical stripes follow the cloth around the body (the angle around it), not straight x.
    const around = Math.atan2(x, p[2] + b.D * 0.2) * b.S * 0.9 + b.S * 4;
    if (look.pattern === "pinstripes") return Math.abs((around % period) - period / 2) < period * 0.13 ? "stripe" : k;
    if (look.pattern === "stripes") return Math.floor((yy - torsoTop) / (T * (look.stripeWidth ?? 0.13))) % 2 ? "stripe" : k;
    if (look.pattern === "polka") {
      // Dots on a grid around the body (every other row shifted).
      const row = Math.floor((yy - torsoTop) / (period * 1.6)), ax = around + (row % 2) * period * 0.8;
      const cx = (Math.floor(ax / (period * 1.6)) + 0.5) * period * 1.6, cy = torsoTop + (row + 0.5) * period * 1.6;
      return Math.hypot(ax - cx, yy - cy) < period * 0.42 ? "stripe" : k;
    }
    return (Math.floor(around / period) + Math.floor((yy - torsoTop) / period)) % 2 ? "stripe" : k;
  };
  // Something in the pocket: the part inside is covered by the pocket.
  const pocketTop = -L - T * 0.76, pocketX = M * b.S * 0.42;
  const pz = look.pocketItem ? (surfaceZ(torso, pocketX, pocketTop + T * 0.06) ?? b.D) : 0;
  const item = look.pocketItem ? box([pocketX, pocketTop + T * 0.035, pz + b.S * 0.03], [b.S * 0.15, T * 0.085, b.S * 0.045], 1.5) : undefined;
  // A sweater over the shoulders: around the back, the sleeves knotted on the chest.
  const sweater = look.sweater
    ? union(
        capsule([-b.S * 0.95, shoulder - T * 0.02, -b.D * 0.35], [b.S * 0.95, shoulder - T * 0.02, -b.D * 0.35], T * 0.1),
        capsule([-b.S * 0.85, shoulder, b.D * 0.2], [-b.S * 0.1, torsoTop + T * 0.32, b.D * 1.05], T * 0.065),
        capsule([b.S * 0.85, shoulder, b.D * 0.2], [b.S * 0.1, torsoTop + T * 0.32, b.D * 1.05], T * 0.065),
        sphere([0, torsoTop + T * 0.33, b.D * 1.08], T * 0.075),
      )
    : undefined;
  const extras = (p: V3, k: string): string => {
    const [x, yy, z] = p;
    if (sweater && sweater(x, yy, z) < 0.8) return "sweater";
    // (Under a buttoned jacket the tie ends at the button.)
    if (look.tie && z > 0 && yy > torsoTop + T * 0.06 && yy < (look.top === "blazer" ? torsoTop + T * COAT.button : -L - T * 0.12)) {
      const w = yy < torsoTop + T * 0.13 ? b.S * 0.07 : b.S * (0.06 + 0.06 * Math.min(1, (yy - torsoTop) / T));
      if (Math.abs(x) < w && k !== "top2" && k !== "lapel") return "tie";
    }
    if (look.necklace) {
      const d = Math.hypot(x, (z + b.D * 0.15) * 0.9);
      if (yy < torsoTop + T * 0.2 && d > neckR + 2 && d < neckR + 7 && z > -b.D * 0.3) {
        if (look.necklace.kind === "chain") return "jewel";
        return Math.floor(Math.atan2(x, z + b.D) * 14 + 100) % 2 ? "jewel" : k;
      }
    }
    if (look.suspenders && yy > torsoTop + T * 0.04 && Math.abs(Math.abs(x) - b.S * 0.42 - (yy - torsoTop) * 0.06) < b.S * 0.075) return "strap";
    return k;
  };
  // A flower in the lapel (the wearer's left, over the heart).
  const flower = (p: V3) => look.boutonniere && p[2] > 0 && Math.hypot(M * p[0] - b.S * 0.48, p[1] - (-L - T * 0.8)) < b.S * 0.11;
  const torsoColor = (p: V3): string => (flower(p) ? "flower" : extras(p, torsoBase(p)));
  const torsoBase = (p: V3): string => {
    if (item && item(p[0], p[1], p[2]) < 0.8) return p[1] > pocketTop ? "pocket" : p[1] < pocketTop - T * 0.032 ? "band" : "item";
    if (look.apron && p[2] > 0 && Math.abs(p[0]) < b.S * 0.72 && p[1] > torsoTop + T * 0.28) return "apron";
    if (look.top !== "dress" && !roll && !coat && p[1] > waist + heavy * T * 0.16) return "bottom";
    return printed(p, topKey(p));
  };

  // Skirts and dresses (on the hips).
  let skirt: Sdf | undefined, skirtColor: ((p: V3) => string) | undefined;
  const hem = look.bottom === "longSkirt" ? -L * 0.16 : -L * 0.5;
  if (look.bottom === "skirt" || look.bottom === "longSkirt") {
    skirt = taper(waist - 4, hem, [Math.max(W, H) * 1.08, b.D * 1.06], [H * 1.5 + 10, b.D * 1.5], heavy * b.D * 0.3);
    skirtColor = () => (look.top === "dress" ? "top" : "bottom");
  }
  if (look.apron) {
    const panel = intersect(taper(waist - 2, -L * 0.42, [W * 1.08, b.D * 1.06 + heavy * 6], [H * 1.2, b.D * 1.1], heavy * b.D * 0.4), (x, yy, z) => -z + 2);
    skirt = skirt ? union(skirt, panel) : panel;
    const prev = skirtColor;
    skirtColor = (p) => (p[2] > 4 ? "apron" : prev ? prev(p) : "bottom");
  }
  // Face colours: a rosy nose and cheeks, a shadow of beard.
  const headColor = (p: V3): string => {
    const [x, yy, z] = p;
    if (look.noseColor && nose(x, yy, z) < u * 0.02) return "noseTint";
    if (look.flushed && (nose(x, yy, z) < u * 0.02 || (z > 0 && Math.hypot(Math.abs(x) - u * 0.48, yy - (y.eye + u * 0.42)) < u * 0.17))) return "flush";
    // Stubble: the chin and jaw below the mouth and the upper lip — not the cheeks.
    if (look.stubble && z > -u * 0.1 && nose(x, yy, z) > u * 0.02 && (yy > y.mouth + u * 0.1 || (yy > y.nose + u * 0.16 && yy < y.mouth - u * 0.06 && Math.abs(x) < u * 0.34))) return "stubble";
    return "skin";
  };
  return { shade, sh, chest, belly, hipsZ, cutY, ...(hemY !== undefined ? { hemY } : {}), girth, roll, slopes, coat, thigh: thighR, hipHalf: Math.max(W * 0.98, H * 0.95), style, b, y, head, face: skullFace, headParts, noseParts, headColor, locks: cut.locks, ...(worn.length ? { worn: union(...worn), wornBase: look.hat ? "hat" : look.veil ? "veil" : "earItem" } : {}), overEars: !!cut.overEars, ...(cut.tail ? { tailLocks: cut.tail.locks } : {}), ears, ear: { x: u * earX, r: earR }, nose, ...(drawnFace ? { fineNose: true } : {}), hair, hairDown: look.veil ? 3.6 : Math.max(2.4, (cut.down ?? 0) + 0.3), bulk, hairColor, tail, torsoItem: item, bouncy: ["perm", "afro", "puffs", "long", "braids", "animeLong", "animeTwintails"].includes(look.hair), veil: !!look.veil, neck, neckR, torso: union(torsoCut, ...(item ? [item] : []), ...(sweater ? [sweater] : [])), torsoColor, skirt, skirtColor, eye, mouthW: Math.min(u * F.mouthW, frontHalf(head, y.mouth, u) * 0.82), mouthMargin: F.mouthMargin, pupil: F.pupil, chinRoom: chinBottom(head, y.mouth, u) - y.mouth - u * 0.1 };
}

/** How far above the shoulders' ends the shoulder line starts at the neck (anime proportions), as a fraction of the torso's length. */
export const SHOULDER_SLOPE = 0.06;
/** Half height of the hips (of the torso's) in cartoon proportions: tall on their short torso, so its side runs into the trousers without a pinch. */
const CARTOON_HIPS = 0.36;

/**
 * The torso as a hand keeps out of it (body space, at rest): an ellipsoid over the trunk from the
 * chest to the hips, as wide and deep as the torso is drawn below the shoulders (a belly, wide hips,
 * a sweater, something in the pocket), grown by `margin`.
 */
export function torsoKeepOut(m: Model, margin: number): [V3, V3] {
  const { b } = m;
  const top = m.y.torsoTop + b.T * 0.2, bottom = m.y.hip;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const sx = b.S / 30, sz = b.D / 20;
  for (let yy = top; yy <= bottom; yy += b.T / 16)
    for (let x = -b.S * 2.5; x <= b.S * 2.5; x += sx)
      for (let z = -b.D * 3; z <= b.D * 3; z += sz)
        if (m.torso(x, yy, z) < 0) (x0 = Math.min(x0, x), x1 = Math.max(x1, x), z0 = Math.min(z0, z), z1 = Math.max(z1, z));
  return [[(x0 + x1) / 2, m.y.hip - b.T * 0.48, (z0 + z1) / 2], [(x1 - x0) / 2 + margin, b.T * 0.56, (z1 - z0) / 2 + margin]];
}

/**
 * The head as a hand keeps out of it (body space, at rest): the cranium with the hair's bulk round it
 * — one ellipsoid fitted to both (the hair above the jaw: a fall down the back does not count), a
 * little bigger where the box's corners leave hair out (at most 5 %) — then the face's own
 * ellipsoids (jaw, chin), each grown by `margin` (a hand's half thickness), and the nose's as they are
 * (it stands out of the face in profile). Built from the model, so it is the head as drawn for any
 * anatomy (a big head, a perm, a bun, a long nose).
 */
export function headKeepOut(m: Model, margin: number): [V3, V3][] {
  const u = m.b.u;
  const [[cc, cr], ...face] = m.headParts;
  const limit = cc[1] + cr[1] * 0.5;
  let x0 = cc[0] - cr[0], x1 = cc[0] + cr[0], y0 = cc[1] - cr[1], z0 = cc[2] - cr[2], z1 = cc[2] + cr[2];
  const y1 = cc[1] + cr[1];
  const hair: V3[] = [];
  const step = u / 10;
  for (let yy = cc[1] - u * 2.6; yy <= limit; yy += step)
    for (let x = -u * 2.2; x <= u * 2.2; x += step)
      for (let z = -u * 2.2; z <= u * 2.2; z += step) {
        if (m.bulk(x, yy, z) >= 0) continue;
        hair.push([x, yy, z]);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, yy); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
  const c: V3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], rad: V3 = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
  let k = 1;
  for (const p of hair) k = Math.max(k, Math.hypot((p[0] - c[0]) / rad[0], (p[1] - c[1]) / rad[1], (p[2] - c[2]) / rad[2]));
  k = Math.min(k, 1.05);
  const grown = (r3: V3, s = 1): V3 => [r3[0] * s + margin, r3[1] * s + margin, r3[2] * s + margin];
  // (The nose as drawn: a hand resting on the face — over the eyes, at the mouth — sits in front of it,
  // not a hand's thickness off it.)
  return [[c, grown(rad, k)], ...face.map(([fc, fr]): [V3, V3] => [fc, grown(fr)]), ...m.noseParts];
}
