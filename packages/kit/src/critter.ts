/**
 * Shared pieces of the kit's non-human characters (`animalCharacter`, `birdCharacter`,
 * `blobCharacter`, `livingPropCharacter`): the flat TV-cartoon line (one dark ink, one even weight,
 * flat colours), outlines of unions of shapes, a profile face (two overlapping oval eyes with dot
 * pupils, brows, a hinged jaw that lip syncs), a front face, the emotion poses and the measurements
 * the director reads (`critterInfo`).
 *
 * Mouths are `morph` parts with the shape names every kit mouth has — the visemes `A`–`H` plus
 * `smile`, `frown` and `grin` — so `say`, the `mouth` viseme control and the emotions work the same
 * as on the human cast.
 */
import type { ToonDoc } from "@anime-studio/core";
import { type RigInfo, drawnBounds } from "./info";
import { type P, mouthInside, mouthShapes } from "./rig";

/** The ink of the flat TV style (the kit's cartoon ink). */
export const CRITTER_INK = "#2a201e";
/** The even line weight of the flat TV style (setup units). */
export const CRITTER_LINE = 2.8;

export const rr = (n: number) => Math.round(n * 100) / 100;
const pt = (p: P) => `${rr(p[0])} ${rr(p[1])}`;
export const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
export const mul = (a: P, k: number): P => [a[0] * k, a[1] * k];
export const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const len = (a: P) => Math.hypot(a[0], a[1]);
/** `p` turned by `deg` degrees (clockwise on screen: y points down) about `c`. */
export function turn(p: P, c: P, deg: number): P {
  const a = (deg * Math.PI) / 180, dx = p[0] - c[0], dy = p[1] - c[1];
  return [c[0] + dx * Math.cos(a) - dy * Math.sin(a), c[1] + dx * Math.sin(a) + dy * Math.cos(a)];
}

/** Stroke attributes of the style's line (`w` defaults to the style's weight). */
export const ink = (w = CRITTER_LINE, color = "palette(ink)") => `stroke="${color}" stroke-width="${rr(w)}" stroke-linejoin="round" stroke-linecap="round"`;

/**
 * Shapes outlined as one silhouette: every shape stroked twice as wide first, then every shape
 * filled on top — the union keeps one clean outline where the shapes overlap (a head and its muzzle).
 */
export function outlined(shapes: string[], fill: string, w = CRITTER_LINE, line = "palette(ink)"): string {
  const all = shapes.join("");
  return `<g fill="${line}" stroke="${line}" stroke-width="${rr(w * 2)}" stroke-linejoin="round">${all}</g><g fill="${fill}">${all}</g>`;
}

export const ellipse = (c: P, rx: number, ry: number, attrs = "") => `<ellipse cx="${rr(c[0])}" cy="${rr(c[1])}" rx="${rr(rx)}" ry="${rr(ry)}" ${attrs}/>`;
export const circle = (c: P, rad: number, attrs = "") => `<circle cx="${rr(c[0])}" cy="${rr(c[1])}" r="${rr(rad)}" ${attrs}/>`;
export const pathEl = (d: string, attrs = "") => `<path d="${d}" ${attrs}/>`;

/** A closed smooth blob through points (a Catmull-Rom loop as cubics). */
export function blobPath(points: P[], tension = 1): string {
  const n = points.length;
  let d = `M${pt(points[0])}`;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
    const c1 = add(p1, mul(sub(p2, p0), tension / 6)), c2 = sub(p2, mul(sub(p3, p1), tension / 6));
    d += ` C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return d + " Z";
}

/** An open smooth curve through points (Catmull-Rom as cubics). */
export function curvePathOpen(points: P[], tension = 1): string {
  let d = `M${pt(points[0])}`;
  for (let i = 0; i + 1 < points.length; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    const c1 = add(p1, mul(sub(p2, p0), tension / 6)), c2 = sub(p2, mul(sub(p3, p1), tension / 6));
    d += ` C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return d;
}

// ------------------------------------------------------------------ mouths

/** Opening (0..1 of the jaw's full drop), corner lift (−1 frown .. 1 smile), rounding (0..1), per shape. */
const MOUTH_TABLE: { base: [number, number, number]; shapes: Record<string, [number, number, number]> } = {
  base: [0, 0.12, 0],
  shapes: {
    A: [0, 0, 0.05],
    B: [0.22, 0.1, 0.05],
    C: [0.5, 0.05, 0.1],
    D: [0.92, 0, 0],
    E: [0.55, 0, 0.5],
    F: [0.3, -0.05, 0.8],
    G: [0.14, 0.1, 0.1],
    H: [0.42, 0.05, 0.15],
    smile: [0.06, 1, 0],
    frown: [0, -0.9, 0.1],
    grin: [0.5, 1, 0],
  },
};

export interface JawMouth {
  /** The mouth's back corner (on the cheek) and the front of the upper lip, setup space. */
  corner: P;
  front: P;
  /** The lower jaw's depth under the mouth line (the chin), px. */
  chin: number;
  /** How far the front of the jaw drops at most (viseme `D`), px. */
  open: number;
  /** How far the corner rises in a smile (default a fifth of the mouth's length). */
  lift?: number;
  /** A tongue in the mouth (default true). */
  tongue?: boolean;
  /** Teeth along the upper lip (a band, or `"fangs"`: two pointed canines). */
  teeth?: boolean | "fangs" | "buck";
}

/**
 * A profile mouth on a hinged jaw (an animal's muzzle, a beak): three `morph` parts with the same
 * shapes — the `mouth` (the dark inside, from the corner along the upper lip to its front, down to
 * the dropped lower lip and back), the `jaw` (the lower jaw under it, an open path: its back edge,
 * inside the cheek, is filled but not outlined) and the `tongue` (on the lower jaw, clipped by the
 * mouth) — each `{ base, shapes }` with the visemes `A`–`H`, `smile`, `frown` and `grin`. The jaw
 * turns down about a hinge behind the corner; smiles lift the corner, rounded shapes (`E`, `F`)
 * shorten the mouth from the back.
 */
export function jawMouth(o: JawMouth) {
  const C0 = o.corner, U0 = o.front;
  const m = len(sub(U0, C0));
  const u: P = mul(sub(U0, C0), 1 / m);
  const n: P = [-u[1], u[0]]; // down, for a mouth facing right
  const pivot = add(add(C0, mul(u, -0.18 * m)), mul(n, -0.12 * m));
  const lift = o.lift ?? m * 0.2;
  const shape = (open: number, smile: number, round: number) => {
    const C = add(add(C0, mul(n, -smile * lift)), mul(u, Math.abs(smile) * 0.06 * m + round * 0.22 * m));
    const U = add(U0, mul(u, round * 0.05 * m));
    const theta = (Math.atan2(open * o.open, m) * 180) / Math.PI;
    const L = turn(U, pivot, theta);
    // Lower lip and chin, turned with the jaw.
    const lu = mul(sub(L, C), 1 / Math.max(1e-6, len(sub(L, C))));
    const ln: P = [-lu[1], lu[0]];
    const sag = open * o.open * 0.12;
    const upMid = add(lerp(C, U, 0.5), mul(n, -smile * lift * 0.25 + 0.5));
    const loMid = add(lerp(C, L, 0.5), mul(ln, sag + smile * lift * 0.2));
    const chinFront = add(add(L, mul(ln, o.chin * 0.85)), mul(lu, -o.chin * 0.25));
    const chinBack = turn(add(add(C0, mul(n, o.chin * 1.25)), mul(u, -0.3 * m)), pivot, theta * 0.6);
    const mouth =
      `M${pt(C)} C${pt(lerp(C, upMid, 0.6))} ${pt(lerp(U, upMid, 0.6))} ${pt(U)}` +
      ` C${pt(add(U, mul(u, open * o.open * 0.25)))} ${pt(add(L, mul(lu, open * o.open * 0.25)))} ${pt(L)}` +
      ` C${pt(lerp(L, loMid, 0.6))} ${pt(lerp(C, loMid, 0.6))} ${pt(C)} Z`;
    const jaw =
      `M${pt(C)} C${pt(lerp(C, loMid, 0.6))} ${pt(lerp(L, loMid, 0.6))} ${pt(L)}` +
      ` C${pt(add(L, mul(lu, o.chin * 0.35)))} ${pt(add(chinFront, mul(lu, o.chin * 0.3)))} ${pt(chinFront)}` +
      ` C${pt(add(chinFront, mul(lu, -o.chin * 0.8)))} ${pt(add(chinBack, mul(lu, o.chin * 0.6)))} ${pt(chinBack)}`;
    // The tongue: a mound lying on the lower jaw, between a quarter and nine tenths of it.
    const a = lerp(C, L, 0.22), b = lerp(C, L, 0.86);
    const hump = add(lerp(a, b, 0.5), mul(ln, -(open * o.open * 0.35 + 0.3)));
    const tongue =
      `M${pt(add(a, mul(ln, 2)))} C${pt(lerp(a, hump, 0.7))} ${pt(lerp(b, hump, 0.7))} ${pt(add(b, mul(ln, 1)))}` +
      ` C${pt(add(b, mul(ln, 5)))} ${pt(add(a, mul(ln, 6)))} ${pt(add(a, mul(ln, 2)))} Z`;
    // Teeth: a band hanging under the upper lip (or two fangs, or two front teeth).
    const t = Math.max(2, o.open * 0.18);
    const ta = lerp(C, U, 0.3), tb = lerp(C, U, 0.96);
    const teeth = o.teeth === "fangs"
      ? `M${pt(lerp(C, U, 0.55))} L${pt(add(lerp(C, U, 0.6), mul(n, t * 1.6)))} L${pt(lerp(C, U, 0.66))} Z M${pt(lerp(C, U, 0.84))} L${pt(add(lerp(C, U, 0.89), mul(n, t * 1.6)))} L${pt(lerp(C, U, 0.94))} Z`
      : o.teeth === "buck"
        ? `M${pt(lerp(C, U, 0.82))} L${pt(add(lerp(C, U, 0.82), mul(n, t * 2.2)))} L${pt(add(lerp(C, U, 1), mul(n, t * 2.2)))} L${pt(lerp(C, U, 1))} Z`
        : `M${pt(ta)} C${pt(lerp(ta, tb, 0.33))} ${pt(lerp(ta, tb, 0.66))} ${pt(tb)} C${pt(add(tb, mul(n, t)))} ${pt(add(ta, mul(n, t)))} ${pt(ta)} Z`;
    return { mouth, jaw, tongue, teeth };
  };
  const make = (k: "mouth" | "jaw" | "tongue" | "teeth") => ({
    base: shape(...MOUTH_TABLE.base)[k],
    shapes: Object.fromEntries(Object.entries(MOUTH_TABLE.shapes).map(([name, v]) => [name, shape(...v)[k]])),
  });
  return { mouth: make("mouth"), jaw: make("jaw"), tongue: make("tongue"), teeth: make("teeth") };
}

/**
 * A front-facing mouth between the corners `L` and `R` (a blob's, a teapot's, an animal's front
 * view): the kit's `mouthShapes` drawn symmetric, with its `teeth` and `tongue` (`mouthInside`).
 */
export function frontMouth(L: P, R: P, scale = 1) {
  const s = { symmetric: true, lift: scale };
  return { mouth: mouthShapes(L, R, scale, s), ...mouthInside(L, R, scale, s) };
}

// ------------------------------------------------------------------ eyes and brows

export interface EyePair {
  /** Centres of the near and far eye (the far one is drawn first, the near one over it). */
  near: P;
  far: P;
  /** Half width and half height of the near eye; the far eye is `farScale` of it (default 0.85 wide, 0.95 tall). */
  rx: number;
  ry: number;
  farScale?: [number, number];
  /** Pupil radius (default 0.36 × rx). */
  pupil?: number;
  /** Where the pupils sit in the eye, as a fraction of rx/ry (default looking ahead: [0.32, 0.05]). */
  look?: P;
  /** The colour of the lids (`half` eyes): the fur or skin around the eyes. */
  lid: string;
  /** Pupil colour (default the ink). */
  pupilColor?: string;
}

/**
 * Two oval eyes with small dot pupils (the modern TV look): the variants of an `eyes` switch
 * (`open`, `wide`, `closed`, `happy`, `half` — `half` draws open whites, the lids come from `lids`),
 * the `pupils` art (put it on a `pupils` bone moved by a `look` aim) and the `lids` art (the top of
 * each eye covered, shown with `half`).
 */
export function eyePair(e: EyePair) {
  const [fx, fy] = e.farScale ?? [0.85, 0.95];
  const eyes = [{ c: e.far, rx: e.rx * fx, ry: e.ry * fy }, { c: e.near, rx: e.rx, ry: e.ry }];
  const white = (k: number) => eyes.map((q) => ellipse(q.c, q.rx * k, q.ry * k, `fill="#ffffff" ${ink()}`)).join("");
  const arc = (up: boolean) => eyes.map((q) => {
    const a: P = [q.c[0] - q.rx * 0.95, q.c[1] + (up ? q.ry * 0.15 : -q.ry * 0.05)], b: P = [q.c[0] + q.rx * 0.95, a[1]];
    const ctl: P = [q.c[0], a[1] + (up ? -q.ry * 1.1 : q.ry * 0.9)];
    return pathEl(`M${pt(a)} Q${pt(ctl)} ${pt(b)}`, `fill="none" ${ink(CRITTER_LINE * 1.25)}`);
  }).join("");
  const look = e.look ?? [0.32, 0.05];
  const pr = e.pupil ?? e.rx * 0.36;
  const pupils = eyes.map((q, i) => {
    const c: P = [q.c[0] + q.rx * look[0], q.c[1] + q.ry * look[1]];
    const s = i === 0 ? fx : 1;
    return circle(c, pr * s, `fill="${e.pupilColor ?? "palette(ink)"}"`) + circle([c[0] + pr * 0.35 * s, c[1] - pr * 0.4], Math.max(0.9, pr * 0.3 * s), `fill="#ffffff"`);
  }).join("");
  const lids = eyes.map((q) => {
    const y = q.c[1] - q.ry * 0.1;
    const dx = q.rx * Math.sqrt(1 - 0.01);
    return pathEl(`M${pt([q.c[0] - dx, y])} A${rr(q.rx)} ${rr(q.ry)} 0 0 1 ${pt([q.c[0] + dx, y])} Z`, `fill="${e.lid}" ${ink()}`);
  }).join("");
  return { variants: { open: white(1), wide: white(1.14), closed: arc(false), happy: arc(true), half: white(1) }, pupils, lids };
}

/**
 * Brows over an eye pair as one `morph` path (two strokes), with the shapes the emotions use:
 * `up`, `sad`, `cross`, `smug`.
 */
export function browPair(e: { near: P; far: P; rx: number; ry: number; gap?: number }) {
  const gap = e.gap ?? e.ry * 0.45;
  const brow = (c: P, w: number, dy: number, tiltIn: number) => {
    const y = c[1] - e.ry - gap + dy;
    return `M${pt([c[0] - w, y + tiltIn])} Q${pt([c[0], y - e.ry * 0.25])} ${pt([c[0] + w, y - tiltIn])}`;
  };
  const w = e.rx * 0.75, wf = w * 0.85;
  const both = (dy: number, tilt: number, dyFar = dy, tiltFar = tilt) => brow(e.near, w, dy, -tilt) + " " + brow(e.far, wf, dyFar, tiltFar);
  const k = e.ry * 0.3;
  return {
    base: both(0, 0),
    shapes: {
      up: both(-k * 1.6, 0),
      // (Positive tilt raises the inner ends: the near brow's inner end is its right one.)
      sad: both(-k * 0.4, k * 0.9),
      cross: both(k * 0.6, -k),
      smug: both(k * 0.5, -k * 0.3, -k * 1.2, k * 0.2),
    },
  };
}

// ------------------------------------------------------------------ emotions

export interface CritterEmotionRig {
  /** The bone that nods (sad droops it, joy lifts it). */
  head?: string;
  /** Mouth morph parts that change together (`mouth`, `jaw`, `tongue`…). */
  mouths: string[];
  /** Whether the rig has `brows` and `lids` parts. */
  brows?: boolean;
  /** Ear bones and how far they turn back (degrees, positive: back/down) when sad or scared. */
  ears?: { bones: string[]; droop: number };
  /** The tail's first bone and how far it lifts when happy (negative: up), drops when sad. */
  tail?: { bone: string; up: number };
  /** Extra channels per emotion (merged over the generated pose). */
  extra?: Record<string, Record<string, unknown>>;
}

/**
 * The emotion poses of a non-human rig (the human cast's names, so scripts and the director work
 * the same): `neutral sleep happy joy surprised sad smug scared angry excited curious determined`.
 * Faces change with eyes, brows and the mouth; ears, the tail and the head carry them at a
 * distance (ears up and the tail high when happy, both down when sad, flat and tucked when scared).
 */
export function critterEmotions(o: CritterEmotionRig) {
  const m = (weights: Record<string, number>) => Object.fromEntries(o.mouths.flatMap((part) => Object.entries(weights).map(([s, w]) => [`parts.${part}.morph.${s}`, w])));
  const b = (weights: Record<string, number>) => (o.brows ? Object.fromEntries(Object.entries(weights).map(([s, w]) => [`parts.brows.morph.${s}`, w])) : {});
  const h = (deg: number) => (o.head ? { [`bones.${o.head}.rotation`]: deg } : {});
  const ears = (k: number) => Object.fromEntries((o.ears?.bones ?? []).map((id) => [`bones.${id}.rotation`, rr((o.ears?.droop ?? 0) * k)]));
  const tail = (k: number) => (o.tail ? { [`bones.${o.tail.bone}.rotation`]: rr(o.tail.up * k) } : {});
  const poses: Record<string, Record<string, unknown>> = {
    neutral: { "parts.eyes.variant": "open" },
    sleep: { "parts.eyes.variant": "closed", ...m({ smile: 0.3 }), ...h(8), ...ears(0.5), ...tail(-0.5) },
    happy: { "parts.eyes.variant": "open", ...m({ smile: 0.9 }), ...b({ up: 0.35 }), ...h(-3), ...ears(-0.25), ...tail(1) },
    joy: { "parts.eyes.variant": "happy", ...m({ grin: 0.85 }), ...b({ up: 0.5 }), ...h(-7), ...ears(-0.35), ...tail(1.3) },
    surprised: { "parts.eyes.variant": "wide", ...m({ E: 0.55 }), ...b({ up: 1 }), ...h(-5), ...ears(-0.5), ...tail(0.6) },
    sad: { "parts.eyes.variant": "open", ...m({ frown: 1 }), ...b({ sad: 1 }), ...h(10), ...ears(1), ...tail(-1.2) },
    smug: { "parts.eyes.variant": "half", ...m({ smile: 0.7 }), ...b({ smug: 1 }), ...h(-4), ...tail(0.4) },
    scared: { "parts.eyes.variant": "wide", ...m({ frown: 0.7, B: 0.3 }), ...b({ sad: 1 }), ...h(6), ...ears(1.3), ...tail(-2) },
    angry: { "parts.eyes.variant": "open", ...m({ frown: 0.9 }), ...b({ cross: 1 }), ...h(5), ...ears(0.9), ...tail(0.3) },
    excited: { "parts.eyes.variant": "wide", ...m({ grin: 1 }), ...b({ up: 0.7 }), ...h(-6), ...ears(-0.5), ...tail(1.5) },
    curious: { "parts.eyes.variant": "open", ...m({ A: 0.5 }), ...b({ smug: 0.6 }), ...h(-9), ...ears(-0.6), ...tail(0.5) },
    determined: { "parts.eyes.variant": "half", ...m({ frown: 0.4 }), ...b({ cross: 0.6 }), ...h(3), ...ears(0.2), ...tail(0.2) },
  };
  for (const [name, extra] of Object.entries(o.extra ?? {})) poses[name] = { ...(poses[name] ?? {}), ...extra };
  return { type: "pose" as const, poses };
}

// ------------------------------------------------------------------ measurements

type Bone = { id: string; from?: P; to?: P };

/**
 * Measurements of a non-human rig for the director (`RigInfo`), read from its skeleton and its
 * drawing: the near and far front limbs stand in for the hands (`armF1`…`handF`, the front legs of
 * a quadruped, a bird's wings, a living prop's arms); without them, `hand` falls back to the
 * `mouth` anchor (a blob picks things up with its mouth) or the front of the body. `extent` and
 * `height` are measured as drawn at rest in the main view.
 */
export function critterInfo(doc: ToonDoc, o: { depth?: number | { back: number; front: number } } = {}): RigInfo {
  const bones = new Map((doc.skeleton as Bone[]).map((b) => [b.id, b]));
  const at = (id: string): P | undefined => bones.get(id)?.from;
  const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const drawn = drawnBounds(doc, "profile") ?? [-50, -100, 50, 0];
  const anchors = (doc.anchors ?? {}) as Record<string, { at: P }>;
  const front: P = anchors.mouth?.at ?? anchors.hand?.at ?? [drawn[2] * 0.8, drawn[1] * 0.5];
  const armLen = (s: "F" | "B") => {
    const a = at(`arm${s}1`), b = at(`arm${s}2`), c = at(`hand${s}`);
    return a && b && c ? dist(a, b) + dist(b, c) : 0;
  };
  const legLen = (s: "F" | "B") => {
    const a = at(`leg${s}1`), b = at(`leg${s}2`), c = at(`foot${s}`);
    return a && b && c ? dist(a, b) + dist(b, c) : 0;
  };
  const hipF = at("legF1"), hipB = at("legB1");
  const depth = o.depth ?? Math.max(10, rr((drawn[3] - drawn[1]) * 0.18));
  return {
    hand: { F: at("handF") ?? front, B: at("handB") ?? front },
    shoulder: { F: at("armF1") ?? front, B: at("armB1") ?? front },
    armLength: { F: rr(armLen("F")), B: rr(armLen("B")) },
    backShoulder: { F: [0, 0], B: [0, 0] },
    extent: { front: rr(Math.max(0, drawn[2])), back: rr(Math.max(0, -drawn[0])) },
    height: rr(Math.max(0, -drawn[1])),
    ...(hipF && hipB ? { hip: [rr((hipF[0] + hipB[0]) / 2), rr((hipF[1] + hipB[1]) / 2)] as P, legLength: { F: rr(legLen("F")), B: rr(legLen("B")) } } : {}),
    depth: typeof depth === "number" ? { back: depth, front: depth } : depth,
  };
}

/** The natural speed of a locomotion clip (px/s at scale 1: its stride per cycle over its duration); 0 without a stride. */
export function clipSpeed(doc: ToonDoc, clip: string): number {
  const c = doc.clips?.[clip] as { stride?: number; duration?: number } | undefined;
  return c?.stride && c.duration ? rr(c.stride / c.duration) : 0;
}
