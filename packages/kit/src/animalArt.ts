/**
 * The drawing vocabulary of the kit's four-legged animals (`animalCharacter`): outlines authored as
 * anchors with tangents (long, confident curves instead of interpolated wobble), limbs as tapered
 * capsules that join in a round at every joint, eyes per species (a white oval with a big pupil, a
 * coloured almond with a slit, a glossy bead), brows, and a profile mouth whose lower jaw is its
 * own piece under the upper lip. Internal: not exported by the package.
 */
import { CRITTER_LINE, add, ink, len, lerp, mul, pathEl, rr, sub, turn } from "./critter";
import type { P } from "./rig";

const pt = (p: P) => `${rr(p[0])} ${rr(p[1])}`;
const rad = (deg: number) => (deg * Math.PI) / 180;
export const dirOf = (deg: number): P => [Math.cos(rad(deg)), Math.sin(rad(deg))];
export const unit = (v: P): P => mul(v, 1 / (len(v) || 1));

// ------------------------------------------------------------------ outlines

/**
 * An anchor of an authored outline: its position, the direction the line travels through it
 * (degrees on screen: 0 right, 90 down; `ai` / `ao` when it arrives and leaves differently — a
 * corner), how long its handles are as a fraction of the chord to the neighbour (default 0.36), and
 * its bone weights when the outline is skinned. Without a direction the line runs parallel to the
 * chord between the neighbours.
 */
export interface Node { p: P; a?: number; ai?: number; ao?: number; k?: number; ki?: number; ko?: number; w?: Record<string, number> }

export const nd = (x: number, y: number, a?: number, o: Partial<Node> = {}): Node => ({ p: [x, y], ...(a === undefined ? {} : { a }), ...o });

/** The cubic path through authored anchors, and for every path point the anchor whose weights it takes. */
export function bez(nodes: Node[], closed = true): { d: string; rows: number[] } {
  const n = nodes.length;
  const at = (i: number) => nodes[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  const auto = (i: number): P => unit(sub(at(i + 1).p, at(i - 1).p));
  const out = (i: number): P => { const q = at(i), a = q.ao ?? q.a; return a === undefined ? auto(i) : dirOf(a); };
  const inn = (i: number): P => { const q = at(i), a = q.ai ?? q.a; return a === undefined ? auto(i) : dirOf(a); };
  let d = `M${pt(nodes[0].p)}`;
  const rows = [0];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = at(i), b = at(i + 1), chord = len(sub(b.p, a.p));
    const c1 = add(a.p, mul(out(i), chord * (a.ko ?? a.k ?? 0.36)));
    const c2 = sub(b.p, mul(inn(i + 1), chord * (b.ki ?? b.k ?? 0.36)));
    d += ` C${pt(c1)} ${pt(c2)} ${pt(b.p)}`;
    const j = closed ? (i + 1) % n : i + 1;
    rows.push(i, j, j);
  }
  return { d: closed ? d + " Z" : d, rows };
}

/** An authored outline as the fields of a `skinned` part (each control point follows its anchor's bones). */
export function skin(nodes: Node[], closed = true): { path: string; bones: string[]; weights: number[][] } {
  const { d, rows } = bez(nodes, closed);
  const bones = [...new Set(nodes.flatMap((q) => Object.keys(q.w ?? {})))];
  return { path: d, bones, weights: rows.map((i) => bones.map((b) => rr(nodes[i].w?.[b] ?? 0))) };
}

/** Anchors moved by `f` and turned by `deg` (their directions follow). */
export const mapNodes = (nodes: Node[], f: (p: P) => P, deg = 0): Node[] => nodes.map((q) => ({
  ...q, p: f(q.p),
  ...(q.a === undefined ? {} : { a: q.a + deg }), ...(q.ai === undefined ? {} : { ai: q.ai + deg }), ...(q.ao === undefined ? {} : { ao: q.ao + deg }),
}));

/** An elliptical arc as cubics, from angle `a0` to `a1` (degrees, screen), the ellipse turned by `tilt`. Continues a path (no `M`). */
export function arc(c: P, rx: number, ry: number, a0: number, a1: number, tilt = 0): string {
  const steps = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 90));
  const da = rad(a1 - a0) / steps, k = (4 / 3) * Math.tan(da / 4);
  const at = (a: number): P => turn([c[0] + rx * Math.cos(a), c[1] + ry * Math.sin(a)], c, tilt);
  const dv = (a: number): P => { const v: P = [-rx * Math.sin(a), ry * Math.cos(a)]; return sub(turn(add(c, v), c, tilt), c); };
  let d = "";
  for (let i = 0; i < steps; i++) {
    const t0 = rad(a0) + da * i, t1 = t0 + da;
    d += ` C${pt(add(at(t0), mul(dv(t0), k)))} ${pt(sub(at(t1), mul(dv(t1), k)))} ${pt(at(t1))}`;
  }
  return d;
}

/** A whole ellipse as a cubic path. */
export const oval = (c: P, rx: number, ry: number, tilt = 0): string => `M${pt(turn([c[0] + rx, c[1]], c, tilt))}${arc(c, rx, ry, 0, 360, tilt)} Z`;

/**
 * A tapered capsule: two circles (`ra` at `a`, `rb` at `b`) and their outer tangents — a limb
 * segment. Segments that share a joint and its radius join in a clean round at any bend. `bow`
 * pushes the two sides out (px; [left of a→b, right of a→b]) for a muscle's curve.
 */
export function capsule(a: P, ra: number, b: P, rb: number, bow: [number, number] = [0, 0]): string {
  const d = len(sub(b, a));
  if (d < 1e-3 || d <= Math.abs(ra - rb)) return oval(ra >= rb ? a : b, Math.max(ra, rb), Math.max(ra, rb));
  const th = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const phi = (Math.asin((ra - rb) / d) * 180) / Math.PI;
  const up = th + 90 - phi, dn = th - 90 + phi;
  const A1 = add(a, mul(dirOf(up), ra)), B1 = add(b, mul(dirOf(up), rb)), B2 = add(b, mul(dirOf(dn), rb)), A2 = add(a, mul(dirOf(dn), ra));
  const side = (p: P, q: P, nrm: P, k: number) => (k ? ` Q${pt(add(lerp(p, q, 0.5), mul(nrm, k)))} ${pt(q)}` : ` L${pt(q)}`);
  return `M${pt(A1)}${side(A1, B1, dirOf(up), bow[0])}${arc(b, rb, rb, up, dn)}${side(B2, A2, dirOf(dn), bow[1])}${arc(a, ra, ra, dn, up - 360)} Z`;
}

/** Shapes (path data) as one silhouette: the ink pass (every shape stroked twice the line) and the fill pass. */
export function union(shapes: string[], fill: string, w = CRITTER_LINE): { ink: string; fill: string } {
  const all = shapes.map((d) => pathEl(d)).join("");
  return {
    ink: `<g fill="palette(ink)" stroke="palette(ink)" stroke-width="${rr(w * 2)}" stroke-linejoin="round">${all}</g>`,
    fill: `<g fill="${fill}">${all}</g>`,
  };
}

// ------------------------------------------------------------------ eyes and brows

/**
 * How a species' eye is drawn: `white` (a white oval, a big dark pupil), `iris` (an almond filled
 * with the iris colour, an oval or slit pupil), `bead` (a glossy dark oval, no white unless wide).
 */
export interface EyeDesign {
  style: "white" | "iris" | "bead";
  /** Half width and half height. */
  rx: number; ry: number;
  /** Degrees: positive raises the back corner (a sly slant). */
  tilt?: number;
  iris?: string;
  /** The pupil's radii as fractions of the eye's (default 0.52 × 0.58; a slit 0.2 × 0.7). */
  pupil?: [number, number];
  /** A heavier upper lid line (lashes). */
  lash?: boolean;
}

export interface EyeAt { c: P; k?: number; /** Mirror the slant (the eye on the other side of a front face). */ flip?: boolean }

/**
 * The eyes of a face: the variants of an `eyes` switch (`open`, `wide`, `closed`, `happy`, `half`),
 * the `pupils` art (on the `pupils` bone, moved by `look`) and the `lids` (shown with `half`).
 */
export function eyeSet(eyes: EyeAt[], e: EyeDesign, lid: string, look: P = [0.22, 0.04], W = CRITTER_LINE) {
  const tiltOf = (q: EyeAt) => (e.tilt ?? 0) * (q.flip ? -1 : 1);
  const dims = (q: EyeAt, s = 1): [number, number] => [e.rx * (q.k ?? 1) * s, e.ry * (q.k ?? 1) * s];
  const almond = (q: EyeAt, s: number) => {
    const [rx, ry] = dims(q, s), t = tiltOf(q);
    const L = turn([q.c[0] - rx, q.c[1]], q.c, t), R = turn([q.c[0] + rx, q.c[1]], q.c, t);
    const T = (x: number, y: number) => turn([q.c[0] + rx * x, q.c[1] + ry * y], q.c, t);
    return `M${pt(L)} C${pt(T(-0.6, -1.25))} ${pt(T(0.5, -1.3))} ${pt(R)} C${pt(T(0.45, 1.05))} ${pt(T(-0.55, 1.1))} ${pt(L)} Z`;
  };
  const shape = (q: EyeAt, s: number) => (e.style === "iris" ? almond(q, s) : oval(q.c, ...dims(q, s), tiltOf(q)));
  const lashOf = (q: EyeAt, s: number) => {
    if (!e.lash && e.style !== "iris") return "";
    const [rx, ry] = dims(q, s), t = tiltOf(q);
    const T = (x: number, y: number) => turn([q.c[0] + rx * x, q.c[1] + ry * y], q.c, t);
    return e.style === "iris"
      ? pathEl(`M${pt(T(-1.12, -0.12))} C${pt(T(-0.6, -1.28))} ${pt(T(0.5, -1.3))} ${pt(T(1, 0))}`, `fill="none" ${ink(W * 1.25)}`)
      : pathEl(`M${pt(T(-1.05, -0.5))} C${pt(T(-0.7, -1.25))} ${pt(T(0.6, -1.25))} ${pt(T(0.98, -0.42))}`, `fill="none" ${ink(W * 1.5)}`);
  };
  const open = (s: number) => eyes.map((q) => {
    if (e.style === "bead") return s > 1 ? pathEl(oval(q.c, ...dims(q, 1.5), tiltOf(q)), `fill="#ffffff" ${ink(W * 0.9)}`) : "";
    return pathEl(shape(q, s), `fill="${e.style === "iris" ? e.iris ?? "#e9c545" : "#ffffff"}" ${ink(W * 0.9)}`) + lashOf(q, s);
  }).join("") || "<g/>";
  const arcs = (up: boolean) => eyes.map((q) => {
    const [rx, ry] = dims(q), t = tiltOf(q);
    const wdt = Math.max(rx, ry * 0.8) * (e.style === "bead" ? 1.25 : 1);
    const T = (x: number, y: number) => turn([q.c[0] + wdt * x, q.c[1] + wdt * y], q.c, t);
    return pathEl(`M${pt(T(-1, up ? 0.2 : -0.05))} Q${pt(T(0, up ? -0.9 : 0.75))} ${pt(T(1, up ? 0.2 : -0.05))}`, `fill="none" ${ink(W * 1.35)}`);
  }).join("");
  const [px, py] = e.pupil ?? (e.style === "iris" ? [0.3, 0.72] : [0.52, 0.58]);
  const pupils = eyes.map((q) => {
    const [rx, ry] = dims(q), t = tiltOf(q);
    if (e.style === "bead") {
      return pathEl(oval(q.c, rx, ry, t), `fill="palette(ink)"`) + pathEl(oval([q.c[0] + rx * 0.28, q.c[1] - ry * 0.36], rx * 0.3, rx * 0.3), `fill="#ffffff"`) +
        (e.lash ? pathEl(`M${pt([q.c[0] - rx * 1.25, q.c[1] - ry * 0.5])} Q${pt([q.c[0] - rx * 0.2, q.c[1] - ry * 1.75])} ${pt([q.c[0] + rx * 1.15, q.c[1] - ry * 0.55])}`, `fill="none" ${ink(W * 1.1)}`) : "");
    }
    const c: P = [q.c[0] + rx * look[0], q.c[1] + ry * look[1]];
    const prx = rx * px, pry = ry * py;
    return pathEl(oval(c, prx, pry, t), `fill="palette(ink)"`) + pathEl(oval([c[0] + prx * 0.35, c[1] - pry * 0.42], Math.max(0.9, rx * 0.15), Math.max(0.9, rx * 0.15)), `fill="#ffffff"`);
  }).join("");
  const lids = eyes.map((q) => {
    const [rx, ry] = dims(q, e.style === "bead" ? 1.12 : 1.06), t = tiltOf(q);
    const a0 = 180 + 8, a1 = 360 - 8;
    const s = turn([q.c[0] + rx * Math.cos(rad(a0)), q.c[1] + ry * 1.12 * Math.sin(rad(a0))], q.c, t);
    return pathEl(`M${pt(s)}${arc(q.c, rx, ry * 1.12, a0, a1, t)} Z`, `fill="${lid}" ${ink(W * 0.9)}`);
  }).join("");
  return { variants: { open: open(1), wide: open(1.16), closed: arcs(false), happy: arcs(true), half: open(1) }, pupils, lids };
}

/**
 * Brows as one `morph` path (a stroke per eye) with the shapes the emotions use: `up`, `sad`,
 * `cross`, `smug`. `inner` is the side of the eye's inner end (+1: right — the nose side of a
 * profile facing right).
 */
export function browSet(eyes: { c: P; rx: number; ry: number; inner: 1 | -1 }[], gap?: number) {
  const brow = (q: (typeof eyes)[number], dy: number, tilt: number) => {
    const y = q.c[1] - q.ry - (gap ?? q.ry * 0.85) + dy, w = q.rx * 0.82;
    const a: P = [q.c[0] - w, y + tilt * -q.inner + q.ry * 0.12], b: P = [q.c[0] + w, y + tilt * q.inner + q.ry * 0.12];
    return `M${pt(a)} Q${pt([q.c[0], y - q.ry * 0.22])} ${pt(b)}`;
  };
  const k = eyes[0].ry * 0.34;
  const all = (dy: number, tilt: number, dyLast = dy, tiltLast = tilt) => eyes.map((q, i) => (i === eyes.length - 1 && eyes.length > 1 ? brow(q, dyLast, tiltLast) : brow(q, dy, tilt))).join(" ");
  return {
    base: all(0, 0),
    // (Positive tilt lowers the inner end.)
    shapes: { up: all(-k * 1.5, 0), sad: all(-k * 0.5, -k * 1.1), cross: all(k * 0.7, k * 1.1), smug: all(k * 0.5, k * 0.3, -k * 1.2, -k * 0.2) },
  };
}

// ------------------------------------------------------------------ the profile mouth

/** Opening (0..1 of the jaw's full drop), corner lift (−1 frown .. 1 smile), rounding (0..1), per shape. */
const SIDE_MOUTHS: { base: [number, number, number]; shapes: Record<string, [number, number, number]> } = {
  base: [0, 0.15, 0],
  shapes: {
    A: [0, 0, 0.05], B: [0.22, 0.1, 0.05], C: [0.5, 0.05, 0.1], D: [0.95, 0, 0], E: [0.55, 0, 0.5], F: [0.3, -0.05, 0.8], G: [0.14, 0.1, 0.1], H: [0.42, 0.05, 0.15],
    smile: [0.04, 1, 0], frown: [0, -0.9, 0.1], grin: [0.5, 1, 0],
  },
};

export interface SideMouth {
  /** The mouth's back corner and the front of the upper lip (both on the head's lower edge), setup space. */
  corner: P; front: P;
  /** The lower jaw's depth under the lip line and how far its front drops at most (viseme `D`). */
  depth: number; drop: number;
  /** The line weight. */
  w?: number;
  teeth?: boolean | "fangs" | "buck";
}

/**
 * A profile mouth: the lower jaw is its own piece, drawn under the upper lip (the head's lower
 * edge is the mouth line) and hinged behind the corner. Five `morph` sets with the kit's mouth
 * shape names (visemes `A`–`H`, `smile`, `frown`, `grin`): `mouth` (the dark inside, behind the
 * jaw and the head), `teeth` and `tongue` (behind the jaw too), `jaw` (give it twice: an ink pass
 * and a fill pass, both under the head) and `smile` (the crease at the corner, drawn over the head:
 * it curls up into the cheek for a smile, down for a frown).
 */
export function sideMouth(o: SideMouth) {
  const C = o.corner, U = o.front, W = o.w ?? CRITTER_LINE;
  const m = len(sub(U, C));
  const u = unit(sub(U, C)), n: P = [-u[1], u[0]]; // n: down, for a mouth facing right
  const at = (x: number, y: number): P => add(add(C, mul(u, x * m)), mul(n, y));
  const pivot = at(-0.4, 0);
  const shape = (open: number, smile: number, round: number) => {
    const theta = (Math.atan2(open * o.drop, m * 1.4) * 180) / Math.PI;
    const J = (x: number, y: number) => turn(at(x, y), pivot, theta);
    const d = o.depth;
    const jaw = bez([
      { p: J(-0.5, -W * 0.3) },
      { p: J(0.3, -W * 0.6), a: Math.atan2(u[1], u[0]) * 180 / Math.PI + theta },
      { p: J(0.9, -W * 0.5), a: Math.atan2(u[1], u[0]) * 180 / Math.PI + theta, ko: 0.5 },
      { p: J(0.99, d * 0.5), k: 0.42 },
      { p: J(0.72, d), k: 0.4 },
      { p: J(0.1, d * 1.02) },
      { p: J(-0.5, d * 0.7) },
    ]).d;
    const cIn = at(0.04 + round * 0.25, -W * 0.2), uIn = at(0.9, -W), lIn = J(0.9, d * 0.35), mid = J(0.3, d * 0.4);
    const line = (a: P, b: P) => ` C${pt(lerp(a, b, 1 / 3))} ${pt(lerp(a, b, 2 / 3))} ${pt(b)}`;
    const mouth = `M${pt(cIn)}${line(cIn, uIn)}${line(uIn, lIn)}${line(lIn, mid)}${line(mid, cIn)} Z`;
    const t = Math.min(o.depth * 0.5, Math.max(1.5, o.drop * 0.2));
    const band = (a: P, b: P, h: number) => `M${pt(a)}${line(a, b)}${line(b, add(b, mul(n, h)))}${line(add(b, mul(n, h)), add(a, mul(n, h)))}${line(add(a, mul(n, h)), a)} Z`;
    const tri = (x: number) => { const a = at(x - 0.07, -W), b = at(x + 0.07, -W), c = at(x, t * 2.2); return `M${pt(a)}${line(a, b)}${line(b, c)}${line(c, c)}${line(c, a)} Z`; };
    const teeth = o.teeth === "fangs" ? tri(0.72) : o.teeth === "buck" ? band(at(0.62, -W), at(0.9, -W), W + t * 2) : o.teeth === false ? band(at(0.5, -W), at(0.5, -W), 0) : band(at(0.3 + round * 0.2, -W), at(0.9, -W), W + t);
    const ta = J(0.18, 0), tb = J(0.8, 0), hump = J(0.5, -(o.drop * open * 0.42 + d * 0.3));
    const tongue = `M${pt(ta)} C${pt(lerp(ta, hump, 0.8))} ${pt(lerp(tb, hump, 0.8))} ${pt(tb)}${line(tb, J(0.8, d * 0.5))}${line(J(0.8, d * 0.5), J(0.18, d * 0.5))}${line(J(0.18, d * 0.5), ta)} Z`;
    // The crease at the corner: a short tick at rest, a curl up into the cheek for a smile, down for a frown.
    const s0 = at(0.1, W * 0.5), k = Math.abs(smile);
    const s1 = at(-(0.05 + 0.12 * k) - round * -0.04, W * 0.5 - smile * m * 0.2);
    const smileLine = `M${pt(s0)} C${pt(at(0.02, W * 0.5))} ${pt(at(-(0.05 + 0.1 * k), W * 0.5 - smile * m * 0.05))} ${pt(s1)}`;
    return { mouth, jaw, teeth, tongue, smile: smileLine };
  };
  const make = (k: "mouth" | "jaw" | "tongue" | "teeth" | "smile") => ({
    base: shape(...SIDE_MOUTHS.base)[k],
    shapes: Object.fromEntries(Object.entries(SIDE_MOUTHS.shapes).map(([name, v]) => [name, shape(...v)[k]])),
  });
  return { mouth: make("mouth"), jaw: make("jaw"), tongue: make("tongue"), teeth: make("teeth"), smile: make("smile") };
}

/** The outline through anchors as a polyline (for measuring where it crosses a vertical). */
export function flatten(nodes: Node[], closed = true, steps = 14): P[] {
  const nums = bez(nodes, closed).d.replace(/[MCZ]/g, " ").trim().split(/\s+/).map(Number);
  const pts: P[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
  const out: P[] = [pts[0]];
  for (let i = 0; i + 3 < pts.length; i += 3) {
    const [a, b, c, d] = [pts[i], pts[i + 1], pts[i + 2], pts[i + 3]];
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, m = 1 - t;
      out.push([m * m * m * a[0] + 3 * m * m * t * b[0] + 3 * m * t * t * c[0] + t * t * t * d[0], m * m * m * a[1] + 3 * m * m * t * b[1] + 3 * m * t * t * c[1] + t * t * t * d[1]]);
    }
  }
  return out;
}

/** Where a closed polyline crosses the vertical at `x`: its top or bottom crossing. */
export function crossY(poly: P[], x: number, top: boolean): number {
  let best: number | undefined;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) {
      const y = a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
      if (best === undefined || (top ? y < best : y > best)) best = y;
    }
  }
  return best ?? 0;
}

/** A right half of a symmetric outline (from the top centre down to the bottom centre) mirrored into the whole loop. */
export function mirrored(half: Node[]): Node[] {
  const left = half.slice(1, -1).reverse().map((q): Node => {
    const m: Node = { ...q, p: [-q.p[0], q.p[1]] };
    if (q.a !== undefined) m.a = -q.a;
    delete m.ai; delete m.ao; delete m.ki; delete m.ko;
    if (q.ao !== undefined) m.ai = -q.ao;
    if (q.ai !== undefined) m.ao = -q.ai;
    if (q.ko !== undefined) m.ki = q.ko;
    if (q.ki !== undefined) m.ko = q.ki;
    return m;
  });
  return [...half, ...left];
}

// ------------------------------------------------------------------ ears

export type EarKind = "pointy" | "floppy" | "long" | "round" | "horse" | "flop" | "fin" | "tall";

/** An ear from its base to its tip: the outer shape, the inner ear and the tip marking (path data). */
export function earShape(kind: EarKind, b: P, tip: P, side: 1 | -1 = 1): { outer: string; inner?: string; tipMark?: string; ribs?: string } {
  const L = len(sub(tip, b)), u = unit(sub(tip, b)), n: P = mul([-u[1], u[0]], side);
  const at = (t: number, s: number): P => add(add(b, mul(u, L * t)), mul(n, L * s));
  const ang = (v: P) => (Math.atan2(v[1], v[0]) * 180) / Math.PI;
  const U = ang(u);
  if (kind === "round") {
    const c = at(0.5, 0);
    return { outer: oval(c, L * 0.62, L * 0.62), inner: oval(at(0.52, 0), L * 0.36, L * 0.36) };
  }
  if (kind === "floppy") {
    // A hanging leaf, fuller toward the tip.
    return { outer: bez([{ p: at(-0.12, 0.2) }, { p: at(0.5, 0.3), a: U }, { p: at(0.93, 0.16) }, { p: at(1, -0.04), a: ang(mul(n, -1)), k: 0.5 }, { p: at(0.6, -0.26), a: U + 180 }, { p: at(-0.1, -0.2) }]).d };
  }
  if (kind === "long") {
    return {
      outer: bez([{ p: at(-0.1, 0.11) }, { p: at(0.55, 0.15), a: U }, { p: at(1, 0), a: ang(mul(n, -1)), k: 0.55 }, { p: at(0.55, -0.15), a: U + 180 }, { p: at(-0.1, -0.11) }]).d,
      inner: bez([{ p: at(0.14, 0.05) }, { p: at(0.55, 0.075), a: U }, { p: at(0.9, 0), a: ang(mul(n, -1)), k: 0.55 }, { p: at(0.55, -0.075), a: U + 180 }, { p: at(0.14, -0.05) }]).d,
    };
  }
  if (kind === "flop") {
    // A triangle folded forward: it rises from the base, then its tip falls.
    const fall = add(at(0.95, 0), [0, L * 0.42]);
    return { outer: bez([{ p: at(-0.15, 0.32) }, { p: at(0.45, 0.34), a: U + 8 * side }, { p: fall, ai: U + 62 * side, ao: U + 205 * side, k: 0.3 }, { p: at(0.5, -0.22), a: U + 170 * side }, { p: at(-0.12, -0.3) }]).d };
  }
  if (kind === "fin") {
    const s1 = at(1, 0.1), s2 = at(0.85, -0.42), s3 = at(0.5, -0.78);
    const line = (p: P) => ` L${pt(p)}`;
    return {
      outer: `M${pt(at(-0.1, 0.22))}${line(s1)} Q${pt(at(0.6, -0.1))} ${pt(s2)} Q${pt(at(0.45, -0.3))} ${pt(s3)}${line(at(-0.1, -0.3))} Z`,
      ribs: `M${pt(at(0, 0))}${line(s1)} M${pt(at(0, -0.05))}${line(s2)} M${pt(at(0, -0.12))}${line(s3)}`,
    };
  }
  // Upright triangles: a cat's (`pointy`), a fox's (`tall`), a horse's leaf.
  const w = kind === "horse" ? 0.24 : kind === "tall" ? 0.36 : 0.46;
  const bulge = kind === "horse" ? 0.16 : 0.08;
  const tri = (k: number, t0: number, t1: number, sh = 0) =>
    `M${pt(at(t0, w * k + sh))} Q${pt(at((t0 + t1) * 0.52, (w * 0.5 + bulge) * k + sh))} ${pt(at(t1, sh * 0.3))} Q${pt(at((t0 + t1) * 0.52, -(w * 0.5 + bulge) * k + sh))} ${pt(at(t0, -w * k + sh))} Z`;
  return { outer: tri(1, -0.15, 1), inner: tri(0.55, 0.08, 0.8, w * 0.1), tipMark: `M${pt(at(0.56, w * 0.5))} Q${pt(at(0.8, w * 0.3))} ${pt(at(1, 0))} Q${pt(at(0.8, -w * 0.3))} ${pt(at(0.56, -w * 0.5))} Z` };
}
