/**
 * The haircuts, as locks (`Lock`) over a smooth mass: where each lock grows from, which way it is combed
 * and where it ends. One recipe serves every style: a cartoon draws it in a few big locks, an anime face
 * in more and finer ones.
 */
import { type Sdf, type V3, above, blend, box, capsule, ellipsoid, grow, intersect, smoothstep, taper, union } from "../volume";
import { type CartoonHair } from "./look";
import { type Lock, below, whole } from "./locks";

/** What a haircut is made for (head radii about the head's middle, but the volumes in units). */
export interface HeadSize {
  u: number; hy: number;
  /** The head without its nose or fat cheeks (units). */
  skull: Sdf;
  /** The top of the eyes, their outer edge, the ear's middle, the mouth. */
  eyeTop: number; eyeOut: number; ear: number; mouth: number;
  /** How many locks the hair is cut in: 1 fine (anime), 0.5 a few big ones (cartoon). */
  fine: number;
  female: boolean;
  /** The lower edge of a hat's crown or brim: only what comes out from under it is drawn. */
  band?: number;
  /** −1: the haircut's mirror image (a parting that stays on its side of a character turned round). */
  side?: number;
  /** A line shaved into a buzz cut, on this side (±1). */
  shaved?: number;
}

export interface Haircut {
  base: Sdf;
  locks: Lock[];
  /** A tail on its own bone: its volume, where it is tied and where it ends (units), its tie's colour region and its locks. */
  tail?: { sdf: Sdf; tie: Sdf; pivot: V3; end: V3; locks: Lock[] };
  /** Regions of the base in the accent colour (ties). */
  accent?: Sdf;
  /** Regions of the base where the skin shows (a shaved line). */
  bare?: Sdf;
  /** Where a surface point of the base is the inner side of hair hanging behind the face (units): darker. */
  inner?: (p: V3) => boolean;
  /** The ears are under it. */
  overEars?: boolean;
  /** How far below the head's middle it goes. */
  down?: number;
}

const D = Math.PI / 180;
/** A point on the head: `az` degrees round it from the face (+ to the right of the picture seen from the front), `el` up from the middle of the skull, `lift` out of it. */
const S = (az: number, el: number, lift = 0.1): V3 => {
  const c = Math.cos(el * D), k = 1 + lift;
  return [Math.sin(az * D) * c * k, -0.12 - Math.sin(el * D) * 1.02 * k, -0.08 + Math.cos(az * D) * c * k];
};
/** Which way a point of the head looks from the middle of the skull. */
const look = (az: number, el: number): V3 => [Math.sin(az * D) * Math.cos(el * D), -Math.sin(el * D), Math.cos(az * D) * Math.cos(el * D)];
/** From one direction to another round the head. */
const round = (a: V3, b: V3, t: number): V3 => {
  const w = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))), k = Math.sin(w) || 1, p = Math.sin((1 - t) * w) / k, q = Math.sin(t * w) / k;
  return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];
};
/** The whorl the hair grows from: high at the back of the head. */
const WHORL = look(180, 60);
/** How wide and how long the locks of a head of hair are, one after another: never two alike. */
const WIDE = [1.2, 0.7, 1, 1.35, 0.75, 1.1, 0.65, 1.25], LONG = [0.3, -0.7, 0.9, -0.1, 0.6, -1, 0.1, -0.5];
/** The elevation of a height on the head. */
const elOf = (y: number) => Math.asin(Math.max(-1, Math.min(1, (-0.12 - y) / 1.05))) / D;

/** A haircut for a head: its mass and its locks, laid on it — under a hat, only what shows below the band. */
export function haircut(kind: CartoonHair, H: HeadSize): Haircut {
  const cut = recipe(kind, H), { u, hy } = H;
  if (H.side === -1) cut.locks = cut.locks.map((l) => ({ ...l, at: l.at.map(([x, y, z]): V3 => [-x, y, z]) }));
  // Laid on the hair's mass: a stroke of the pen right on it, a lock never sunk in it.
  const c: V3 = [0, -0.12, -0.08], from = (p: V3, k: number): V3 => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k, c[2] + (p[2] - c[2]) * k];
  const gap = (p: V3) => cut.base(p[0] * u, hy + p[1] * u, p[2] * u) / u;
  const lay = (p: V3, on: boolean): V3 => {
    let k = 1;
    for (let i = 0; i < 12; i++) {
      const g = gap(from(p, k)) - 0.012;
      if (Math.abs(g) < 0.004 || (!on && g > 0)) break;
      k -= Math.max(-0.12, Math.min(0.12, g));
    }
    return from(p, k);
  };
  for (const l of cut.locks) if (!l.ball && !(l.line && l.loose)) l.at = l.at.map((p, i) => (l.line || l.close ? lay(p, true) : i === 0 && !whole(l) && p[1] < H.ear - 0.1 ? from(lay(p, true), 0.97) : i < l.at.length - 1 && p[1] < H.ear - 0.1 && !l.loose ? lay(p, false) : p));
  const { band } = H;
  if (band !== undefined) cut.locks = cut.locks.flatMap((l) => below(l, band - 0.04) ?? []);
  return cut;
}

function recipe(kind: CartoonHair, H: HeadSize): Haircut {
  const { u, hy, skull } = H, U = (p: V3): V3 => [p[0] * u, hy + p[1] * u, p[2] * u];
  const few = H.fine < 0.75;
  const locks: Lock[] = [];
  const shell = (g: number) => grow(skull, g * u);
  /** Where the hair ends on the skin all round (units): `front` at the middle of the forehead, `temple` lower at the sides, `nape` at the back. */
  const hairline = (front: number, temple: number, nape: number, up = 0) => (x: number, z: number) => {
    const f = hy + u * (front + temple * Math.min(1, (x / u) ** 2)), s = smoothstep(u * 0.35, -u * 0.45, z);
    // (The hairline at the back: down to the nape in the middle, up behind the ears.)
    return f * (1 - s) + (hy + (nape - (up + Math.max(0, nape - 0.5) * 1.05) * Math.min(1, (x / u) ** 2 * 1.5)) * u) * s;
  };
  /** The mass over the skull: `lift` thick, a rounder crown, down to a hairline (`front` at the middle of the forehead, `temple` lower at the sides, `nape` at the back). */
  const cap = (lift: number, front: number, temple: number, nape: number, crown = 0.06): Sdf =>
    above(blend(u * 0.18, shell(lift), ellipsoid([0, hy - u * 0.55, -u * 0.1], [u * (1.0 + lift), u * (0.6 + lift + crown), u * (1.02 + lift)])), hairline(front, temple, nape));
  /** A lock of the fringe: from the parting `[az, el]` over the forehead to its tip, at `az` and `dy` below the top of the eyes. */
  const fringe = (from: [number, number], az: number, dy: number, w: number, o: Partial<Lock> & { swing?: number; tuck?: number } = {}): Lock => {
    const { swing = 0.72, tuck = few ? 0.09 : 0.03, ...more } = o, tip = elOf(H.eyeTop - 0.1 + dy), k = locks.length + Math.abs(az), top = from[1] - 5 * Math.abs(Math.sin(k * 1.7));
    // (They leave the parting one beside the other, never all from one point; each line starts where it likes.)
    return { from: 0.1 + 0.16 * Math.abs(Math.sin(k * 2.9)), at: [S(from[0] + (az - from[0]) * 0.34, top, 0.08), S(from[0] + (az - from[0]) * swing, tip + (top - tip) * 0.52, 0.16), S(az, tip, tuck)], w, ...more };
  };
  /** Every lock of a list, or of a cartoon's every other one, wider. */
  const some = <T extends { w: number }>(list: T[], keep: (i: number) => boolean = (i) => i % 2 === 0, k = 1.55): T[] => (few ? list.filter((_, i) => keep(i)).map((l) => ({ ...l, w: l.w * k, belly: 0.58 })) : list);
  /** Long hair's mass behind the face: from the crown down to `to`, `[half width, half depth]` at both ends. */
  const fall = (to: number, top: [number, number], end: [number, number], back = -0.2): Sdf => {
    return intersect(blend(u * 0.28, taper(hy - u * 0.35, hy + to * u, [u * top[0], u * top[1]], [u * end[0], u * end[1]], back * u), ellipsoid([0, hy - u * 0.5, -u * 0.16], [u * top[0] * 0.99, u * 0.68, u * 1.04])),
      (_x, y, z) => (z - behind(y)) * 0.5);
  };
  /** How far forward hair hanging behind the face comes at a height (units): beside the temples, behind the jaw. */
  const behind = (y: number) => u * (0.26 - 0.3 * smoothstep(hy + (H.ear - 0.2) * u, hy + (H.mouth + 0.2) * u, y) - 0.36 * smoothstep(hy + 1.0 * u, hy + 1.5 * u, y));
  const inner = (p: V3) => p[1] > hy + H.ear * u && Math.abs(p[2] - behind(p[1])) < u * 0.05 && Math.abs(p[0]) < u * 1.02;
  /**
   * Hair combed down from the whorl, all round the back of the head from `from` degrees on one side of the
   * face to the other: over the skull to the elevation `el`, then through the points of `tail`.
   */
  const comb = (o: { from: number; n: number; el: (side: number, v: number) => number; tail?: (s: number, c: number, v: number, side: number) => V3[]; lift?: [number, number]; over?: number; seed?: number; hang?: boolean; under?: boolean; strands?: boolean; lock?: Partial<Lock> }) => {
    const m = few ? Math.max(7, Math.round(o.n * 0.8)) : o.n, k = o.seed ?? 0, wide = Array.from({ length: m }, (_, i) => 1 + (WIDE[(i + k) % 8] - 1) * (few ? 0.7 : 1)), sum = wide.reduce((x, y) => x + y, 0), [l0, l1] = o.lift ?? [0.04, 0.13];
    const path = (a: number, v: number): V3[] => {
      const side = a > 180 ? 360 - a : a, e = look(a, o.el(side, v)), s = Math.sin(a * D), c = Math.cos(a * D);
      const T = o.under ? [0.7, 1] : [0.1, 0.42, 0.74, 1];
      return [...T.map((t): V3 => { const d = round(WHORL, e, t), g = 1 + l0 + (l1 - l0) * t * t; return [d[0] * g, -0.12 + d[1] * 1.02 * g, -0.08 + d[2] * g]; }), ...(o.tail?.(s, c, v, side) ?? [])];
    };
    let az = o.from;
    wide.forEach((w, i) => {
      const step = ((360 - 2 * o.from) * w) / sum, a = az + step / 2, v = LONG[(i * 3 + k) % 8];
      az += step;
      locks.push({ at: path(a, v), w: step * D * 0.56 * (o.under ? 1.2 : 1.42), h: Math.min(0.2, 0.05 / (step * D * 0.8)), root: o.under ? 0.9 : 0.16, belly: o.under ? 0.3 : 0.6, from: o.under ? 0 : (few ? 0.42 : 0.2) + (few ? 0.16 : 0.28) * Math.abs(Math.sin(i * 1.9 + k)), over: (o.over ?? 0) + (i % 2 ? 0.04 : 0), ...(o.hang ? { hang: H.ear + 0.15 } : {}), ...(o.under ? { fill: few ? "hairDark" : "hairShade" } : {}),
        // (In a broad lock, a stroke of the comb or two.)
        ...(o.strands === false || o.under || w < 1 ? {} : { strokes: few ? [[i % 2 ? 0.2 : -0.15, 0.16, 0.46]] : [[-0.34, 0.16 + 0.1 * (i % 3), 0.55], [0.3, 0.3, 0.72 - 0.08 * (i % 2)]] }), ...o.lock });
    });
  };
  /**
   * Layers cut into short hair: rows of locks round the back and the sides, each row's tips standing a little
   * out over the next one (`rows`: from which elevation to which, how many, how far out).
   */
  const layers = (from: number, rows: [el0: number, el1: number, n: number, out: number][]) => rows.forEach(([el0, el1, n, out], j) => {
    const m = few ? Math.max(5, Math.round(n * 0.72)) : n, wide = Array.from({ length: m }, (_, i) => WIDE[(i + j * 3) % 8]), sum = wide.reduce((x, y) => x + y, 0);
    let az = from;
    wide.forEach((w, i) => {
      const step = ((360 - 2 * from) * w) / sum, a = az + step / 2, v = LONG[(i * 3 + j) % 8], fwd = (a < 180 ? -1 : 1) * (few ? 5 : 11) * Math.min(1, Math.abs(a - 180) / 50) + 5 * v;
      az += step;
      // (From the whorl they lean to the face.)
      locks.push({ at: [S(a - fwd * 0.9, el0 + 14, 0.04), S(a - fwd * 0.2, el0 + (el1 - el0) * 0.42, 0.11), S(a + fwd * 0.6, el0 + (el1 - el0) * 0.78 + 4 * v, 0.1 + (out - 0.1) * 0.45), S(a + fwd, el1 + 8 * v, out + 0.03 * v)], w: step * D * Math.cos(el0 * 0.6 * D) * (few ? 0.74 : 0.8), h: 0.2, root: 0.25, belly: 0.42, blunt: 1.05, from: 0.26 + 0.14 * Math.abs(Math.sin(i * 2.1 + j)), over: 0.04 * (rows.length - j), ...(w > 1.1 && !few ? { strokes: [[-0.1, 0.35, 0.75]] as [number, number, number][] } : {}) });
    });
  });
  const both = (f: (s: number) => Lock[]) => [...f(-1), ...f(1)];
  /**
   * A cloud of tight curls: a ball (its middle and radii) of round bumps `size` degrees across standing
   * `out` of it, so that its silhouette is a row of scallops.
   */
  const cloud = (at: V3, rad: V3, size: number, out: number): Sdf => {
    const a = size * D, c = U(at), k = Math.min(...rad) * u * 0.72, R2 = (0.64 * a) ** 2;
    return (x, y, z) => {
      const dx = (x - c[0]) / (rad[0] * u), dy = (c[1] - y) / (rad[1] * u), dz = (z - c[2]) / (rad[2] * u), l = Math.hypot(dx, dy, dz);
      if (l < 0.6 || l > 1.4) return (l - 1 - out) * k;
      const el = Math.asin(dy / l), az = Math.atan2(dx, dz), j0 = Math.round(el / a);
      let best = 0;
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        const e = j * a, ce = Math.cos(e);
        if (ce < -0.01) continue;
        const n = Math.max(1, Math.round((2 * Math.PI * ce) / a)), step = (2 * Math.PI) / n, off = (j & 1 ? 0.5 : 0) + 0.31 * j, i = Math.round(az / step - off), da = az - (i + off) * step;
        // (No two curls alike.)
        const q = ((((i % n) + n) % n) * 7 + (j + 20) * 5) % 8, big = 0.86 + 0.14 * WIDE[q];
        best = Math.max(best, Math.sqrt(Math.max(0, 1 - ((el - e - 0.1 * a * LONG[q]) ** 2 + (da * ce) ** 2) / (R2 * big * big))) * (0.8 + 0.25 * big));
      }
      return (l - 1 - out * best) * k;
    };
  };
  /** Strokes of the pen for the curls of a cloud: small open rings here and there on it, but not over the face. */
  const curls = (n: number, size: number, clear: (p: V3) => boolean): Lock[] => Array.from({ length: n }, (_, i): Lock | undefined => {
    const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, c = Math.sqrt(1 - y * y), d: V3 = [Math.sin(a) * c, -y, Math.cos(a) * c];
    if (clear(d)) return undefined;
    // (A frame on the sphere: `p` level, `q` up.)
    const k = Math.hypot(d[0], d[2]) || 1, p: V3 = [d[2] / k, 0, -d[0] / k], q: V3 = [d[1] * p[2], d[2] * p[0] - d[0] * p[2], -d[1] * p[0]], s = size * (0.8 + 0.25 * WIDE[i % 8]), t0 = 0.4 + 0.9 * LONG[i % 8], turn = 3.4 + 0.5 * LONG[(i * 3) % 8];
    return { at: Array.from({ length: 6 }, (_, m): V3 => { const t = t0 + (turn * m) / 5, g = s * (1 - 0.09 * m); return [0, 1, 2].map((v) => d[v] * 1.35 + (p[v] * Math.cos(t) + q[v] * Math.sin(t)) * g + (v === 1 ? -0.12 : v === 2 ? -0.08 : 0)) as V3; }), w: 0.05, line: true };
  }).filter((l) => l !== undefined);
  /** A lock down beside the face: from the temple past the ear to `to`, its tip `x` out. */
  const side = (s: number, az: number, to: number, x: number, z: number, w: number, o: Partial<Lock> = {}): Lock => ({ at: [S(s * (az - 22), 48, 0.1), S(s * az, 8, 0.13), [s * (x + 0.05), -0.26 + (to + 0.26) * 0.55, z + 0.02], [s * x, to, z]], w, root: 0.4, belly: 0.5, h: 0.45, from: 0.22 + 0.1 * Math.abs(Math.sin(az)), ...o });

  /** Bangs combed from a parting off the middle, long at the temples. */
  const swept = (px: number, k = 1): Lock[] => {
    const p: [number, number] = [px, 66];
    return some([
      fringe(p, -66, 0.34, 0.13 * k, { over: -0.1 }), fringe(p, -46, 0.12, 0.13 * k), fringe([px + 1, 66], -27, 0.07, 0.115 * k, { over: 0.02 }),
      fringe([px + 3, 66], -7, 0.17, 0.12 * k, { over: 0.05 }), fringe([px + 5, 65], 14, 0.13, 0.135 * k, { over: 0.09 }), fringe([px + 7, 64], 35, 0.09, 0.14 * k, { over: 0.06 }),
      fringe([px + 9, 63], 54, 0.14, 0.135 * k, { over: 0.02 }), fringe([px + 10, 62], 70, 0.36, 0.13 * k, { over: -0.1 }),
    ], (i) => [0, 1, 3, 4, 5, 7].includes(i), 1.6);
  };
  /** Bangs cut straight across over the eyes. */
  const straight = (): Lock[] => (few ? [-68, -36, -5, 28, 62] : [-70, -50, -30, -10, 10, 30, 50, 70]).map((az, i) => {
    const l = fringe([az * 0.45, 62], az, 0.08 + 0.035 * ((i * 5) % 3) - (Math.abs(az) > 60 ? 0.02 : 0), few ? 0.3 : 0.18, { swing: 0.9, tuck: few ? 0.05 : -0.03, cut: 0.82, root: 0.35, belly: 0.7, over: i % 2 ? 0.05 : 0 });
    return l;
  });
  /** A bob's back and sides: round over the ears, the tips turned in to the neck. */
  const bobbed = () => {
    const turn = (to: number, vary: number) => (s: number, c: number, v: number): V3[] => [[s * 1.09, 0.45, c * 1.02 - 0.1], [s * (0.92 + 0.03 * v), to + vary * v, c * 0.84 - 0.1]];
    comb({ from: 96, n: 8, el: () => -4, tail: (s, c, v) => turn(1.04, 0.05)(s, c, v).map((p): V3 => [p[0] * 0.88, p[1], p[2] * 0.88]), under: true, hang: true, seed: 5, over: -0.3 });
    comb({ from: 82, n: 10, el: () => 0, tail: turn(0.98, 0.09), hang: true });
  };
  /** Short hair's: over the ears at the sides, down to the nape at the back (`nape`, its tips `vary` apart). */
  const short = (nape: number, vary: number, o: { lift?: [number, number]; ear?: number; n?: number; from?: number } = {}) => comb({
    from: o.from ?? 66, n: o.n ?? 12, lift: o.lift, over: -0.06, el: (side, v) => (side < 84 ? elOf(H.ear - (o.ear ?? 0.24) + 0.05 * v) : side < 112 ? elOf(H.ear + 0.12) : -6),
    tail: (s, c, v, side) => (side < 112 ? [] : [[s * 1.0, 0.42 - 0.3 * smoothstep(150, 112, side), c * 0.98 - 0.09], [s * 0.62, nape - 0.34 * smoothstep(158, 112, side) + vary * v, c * 0.56 - 0.1]]),
  });
  /** A tie round gathered hair, drawn over the roots of its locks. */
  const knot = (at: [V3, V3, V3], w: number): Lock => ({ at, w, h: 1, root: 0.82, belly: 0.5, cut: 0.82, over: 0.4, fill: "accent", from: -1 });

  switch (kind) {
    case "long":
    case "animeLong": {
      const base = union(cap(0.1, -0.56, 0.42, 0.5), fall(1.75, [1.1, 1.0], [1.0, 0.74], -0.24));
      const hang = (to: number, vary: number) => (s: number, c: number, v: number): V3[] => { const b = 0.4 * smoothstep(-0.55, 0.1, c); return [[s * 1.06, 0.55, c * 0.98 - 0.16], [s * 1.02, 1.3, c * 0.86 - 0.22 - b], [s * (0.94 + 0.05 * v), to + vary * v, c * 0.8 - 0.22 - b]]; };
      comb({ from: 92, n: 9, el: () => -4, tail: (s, c, v) => hang(2.3, 0.1)(s, c, v).map((p): V3 => [p[0] * 0.94, p[1], p[2] * 0.94]), under: true, hang: true, seed: 5, over: -0.3 });
      comb({ from: 84, n: 11, el: () => 0, tail: hang(2.2, 0.22), hang: true });
      locks.push(...both((s) => some([side(s, 82, 1.62, 0.96, -0.36, 0.13, { over: -0.05 }), side(s, 75, 1.16, 0.9, 0.16, 0.1), side(s, 68, 0.72, 0.85, 0.3, 0.075, { over: 0.05 })], (i) => i < 2, 1.3)));
      locks.push(...swept(-20));
      return { base, locks, inner, overEars: true, down: 2.6 };
    }
    case "bob":
    case "animeShort": {
      if (kind === "animeShort" && !H.female) {
        // A man's: cut in layers, the fringe to one side over the brow, short at the sides and the nape.
        const p: [number, number] = [22, 64];
        short(0.86, 0.09, { lift: [0.04, 0.13] });
        layers(62, [[60, 8, 9, 0.17], [34, -16, 10, 0.16]]);
        locks.push(...both((s) => some([side(s, 80, H.ear - 0.04, 0.95, 0.14, 0.11, { over: -0.05 }), side(s, 70, H.ear + 0.04, 0.87, 0.34, 0.08)], () => true, 1.1)));
        locks.push(...some([fringe(p, -66, 0.18, 0.12, { over: -0.05 }), fringe(p, -48, 0.04, 0.125), fringe(p, -30, -0.01, 0.125, { over: 0.03 }), fringe(p, -11, 0.1, 0.13, { over: 0.07 }), fringe([24, 63], 8, 0.02, 0.12, { over: 0.1 }), fringe([27, 62], 30, -0.03, 0.12, { over: 0.05 }), fringe([30, 61], 50, 0.03, 0.12), fringe([33, 60], 66, 0.18, 0.12, { over: -0.05 })], (i) => [0, 1, 3, 4, 6, 7].includes(i), 1.6));
        return { base: cap(0.12, -0.56, 0.4, 0.62, 0.1), locks };
      }
      const base = union(cap(0.11, -0.56, 0.42, 0.5), fall(0.66, [1.1, 1.0], [1.06, 0.84], -0.14));
      bobbed();
      locks.push(...both((s) => some([side(s, 86, 1.0, 0.98, -0.02, 0.17, { over: -0.05 }), side(s, 78, 0.92, 0.86, 0.17, 0.15), side(s, 70, 0.62, 0.84, 0.3, 0.085, { over: 0.05 })], (i) => i < 2, 1.25)));
      locks.push(...straight());
      return { base, locks, inner, overEars: true, down: 1.4 };
    }
    case "animeTwintails": {
      // Tied behind the ears, high: each tail leaves its tie outwards and back, falls in a bow behind the
      // ear and the shoulder and turns its ends in.
      const up = Math.max(-0.7, (H.band ?? -9) + 0.22), K: V3 = [0.95, up, -0.5], base0 = cap(0.1, -0.56, 0.42, 0.86), tie = union(...[-1, 1].map((s) => ellipsoid(U([s * K[0], K[1], K[2]]), [u * 0.13, u * 0.16, u * 0.13])));
      for (const s of [-1, 1]) {
        const T = (x: number, y: number, z: number, w: number, bow: number, over = 0): Lock => ({ at: [[s * (K[0] + 0.02), K[1], K[2] - 0.02], [s * (1.2 + bow * 0.5), up - 0.04, z * 0.72 - 0.14], [s * (1.36 + bow), 0.02 + (up + 0.7) * 0.6, z * 1.12], [s * (1.3 + bow), 0.8, z * 1.06], [s * x, y, z * 0.78]], w, h: 0.85, root: 0.42, belly: 0.5, blunt: 1.9, over, loose: true, from: 0.05 });
        locks.push(...some([T(1.4, 1.5, -1.08, 0.2, 0.12, -0.12), T(1.0, 1.42, -0.62, 0.17, -0.12, -0.06), T(1.3, 1.86, -0.9, 0.24, 0.06), T(1.12, 1.66, -0.7, 0.18, -0.02, 0.08)], (i) => i !== 3, 1.25));
        locks.push({ ...knot([[s * (K[0] - 0.03), K[1] - 0.19, K[2] + 0.02], [s * (K[0] + 0.05), K[1], K[2]], [s * (K[0] + 0.03), K[1] + 0.19, K[2] - 0.02]], 0.12), root: 0.5, cut: 0.5, over: 0.9 });
        locks.push(side(s, 80, H.mouth + 0.1, 0.84, 0.17, 0.12));
        // (Combed to the ties: from the temple and over the ear, up from the nape, across from the parting.)
        const e: V3 = [s * (K[0] - 0.02), K[1], K[2] + 0.1];
        for (const [az, el] of few ? [[84, 28], [120, -20], [172, 0]] : [[78, 40], [86, 18], [104, -4], [124, -22], [146, -30], [170, -22], [175, 6], [176, 34]]) locks.push({ at: [S(s * az, el, 0.105), [...S(s * (az + 118) * 0.5, el * 0.5 + 17, 0.12)] as V3, e], w: 0.05, line: true });
      }
      locks.push(...straight());
      return { base: union(base0, tie), accent: tie, locks, down: 2.1 };
    }
    case "ponytail":
    case "animePonytail": {
      // (Under a hat it is tied lower, below the band.)
      const dy = Math.max(0, (H.band ?? -9) + 0.3 + 0.78), pv: V3 = [0, -0.78 + dy, -1.06], tie = ellipsoid(U(pv), [u * 0.2, u * 0.17, u * 0.17]);
      const end: V3 = [0, 1.5, -1.35];
      const T = (x: number, y: number, z: number, w: number, bow: number, over = 0): Lock => ({ at: [[x * 0.2, -0.84 + dy, -1.22], [x * 0.7, -0.72 - bow + dy, -1.56 - bow], [x, 0.35 + dy * 0.4, -1.62 - bow * 0.4], [x * 1.1, y, z - 0.08]], w, h: 0.8, root: 0.5, belly: 0.5, over });
      const tail = some([T(-0.3, 1.3, -1.3, 0.24, 0.02), T(0.3, 1.2, -1.34, 0.24, 0.04), T(0.05, 1.7, -1.24, 0.3, 0.1, 0.08), T(-0.08, 1.4, -1.64, 0.26, 0.16, 0.12)], (i) => i !== 3, 1.2);
      tail.push(knot([[0, -0.76 + dy, -1.04], [0, -0.8 + dy, -1.18], [0, -0.83 + dy, -1.32]], 0.19));
      const sdf = union(blend(u * 0.16, capsule(U(pv), U([0, -0.6 + dy, -1.42]), u * 0.2, u * 0.26), capsule(U([0, -0.6 + dy, -1.42]), U([0, 0.7 + dy * 0.3, -1.46]), u * 0.26, u * 0.16)), tie);
      for (const s of [-1, 1]) {
        locks.push(side(s, 76, H.mouth + 0.02, 0.85, 0.23, 0.1), side(s, 86, H.ear - 0.08, 0.97, 0.06, 0.1, { over: -0.05 }));
        for (const [az, el] of (few ? [[90, 8], [120, -18], [156, -30]] : [[80, 24], [90, 8], [103, -8], [118, -20], [136, -28], [154, -33], [172, -36]])) locks.push({ at: [S(s * az, el, 0.105), S(s * (az + 180) * 0.5, (el + 38 - 44 * dy) * 0.5 + 6, 0.12), S(s * 176, 38 - 44 * dy, 0.11)], w: 0.05, line: true });
      }
      locks.push(...swept(-20));
      return { base: cap(0.09, -0.56, 0.42, 0.86), locks, tail: { sdf, tie, pivot: U(pv), end: U(end), locks: tail }, down: 1.2 };
    }
    case "spiky": {
      // Cut short and combed up: rows of points from the hairline to the crown, the longest over the forehead.
      // (Their roots are inside the mass, so that only the points stand out of it — `up`: clear of the
      // hairline's own line, which a root lying on it covered.)
      const row = (el: number, az: number[], len: number, w: number, lean: number, over = 0, up = 0) => az.forEach((a, i) => locks.push({ at: [S(a, el + up, -0.16), S(a * 1.02, el + lean * 0.6, 0.06 + len * 0.42), S(a * 1.05, el + lean, len * (1 - 0.16 * (i % 2)) + 0.1)], w: w * (few ? 1.35 : 1), h: 0.85, root: 0.9, belly: 0.2, from: 0.3, over, loose: true }));
      const az = (n: number, a: number, o = 0) => { const m = few ? Math.max(3, Math.round(n * 0.7)) : n; return Array.from({ length: m }, (_, i) => o - a + (2 * a * i) / (m - 1)); };
      // (Down the back and the sides they lie closer, tips out: points straight at the eye would be blots.)
      short(0.84, 0.1, { lift: [0.04, 0.12] });
      layers(72, [[58, 6, 9, 0.22], [32, -16, 10, 0.19]]);
      row(60, az(7, 104, 180), 0.42, 0.2, 22, 0.05);
      row(78, az(5, 120, 180), 0.5, 0.22, 8, 0.1);
      row(34, az(7, 70), 0.46, 0.17, 26, 0.12, 13);
      for (const s of [-1, 1]) locks.push({ at: [S(s * 80, 26, 0.06), S(s * 82, 4, 0.08), S(s * 78, elOf(H.ear - 0.06), 0.04)], w: 0.09, root: 0.9, belly: 0.2 });
      return { base: cap(0.07, -0.6, 0.34, 0.62, 0.1), locks };
    }
    case "animeSpiky":
    case "tuft": {
      // Tousled: pointed bangs every which way, tips out at the sides and the nape, a swirl on the crown.
      const p: [number, number] = [14, 68];
      const back: Lock[] = [];
      short(0.92, 0.13, { lift: [0.04, 0.15] });
      layers(58, [[60, 6, 9, 0.24], [34, -18, 11, 0.21]]);
      // (A few ends standing up at the crown.)
      const tuft = (x0: number, x1: number, y1: number, z1: number, w: number): Lock => ({ at: [[x0, -1.02, -0.36], [x0 + (x1 - x0) * 0.3, -1.02 + (y1 + 1.02) * 0.72, -0.36 + (z1 + 0.36) * 0.35], [x1, y1, z1]], w: w * (few ? 1.2 : 1), h: 0.7, root: 0.9, belly: 0.2, from: 0.3, loose: true });
      back.push(tuft(0.12, -0.3, -1.4, -0.24, 0.15), tuft(-0.04, 0.34, -1.38, -0.2, 0.14), tuft(0.02, 0.1, -1.42, -0.74, 0.15));
      locks.push(...back);
      locks.push(...both((s) => some([side(s, 80, H.ear + 0.02, 0.96, 0.16, 0.11, { over: -0.05 }), side(s, 70, H.ear + 0.16, 0.85, 0.36, 0.09)], () => true, 1.1)));
      locks.push(...some([fringe(p, -62, 0.24, 0.12, { over: -0.05 }), fringe(p, -44, 0.08, 0.12), fringe(p, -25, 0.05, 0.115, { over: 0.05 }), fringe(p, -6, 0.3, 0.125, { over: 0.09 }), fringe([18, 68], 14, 0.12, 0.11, { over: 0.04 }), fringe([20, 67], 31, 0.07, 0.12, { over: 0.07 }), fringe([22, 66], 49, 0.1, 0.12), fringe([24, 64], 66, 0.26, 0.12, { over: -0.05 })], (i) => [0, 1, 3, 4, 5, 7].includes(i), 1.6));
      return { base: cap(0.12, -0.56, 0.4, 0.66, 0.1), locks };
    }
    case "sidePart": {
      const p: [number, number] = [36, 58];
      locks.push(...some([fringe(p, -70, 0.12, 0.13, { over: -0.05 }), fringe(p, -52, -0.03, 0.16), fringe(p, -32, -0.06, 0.16, { over: 0.03 }), fringe(p, -12, -0.03, 0.15, { over: 0.06 }), fringe([37, 57], 8, -0.09, 0.14, { over: 0.09 }), fringe([39, 56], 52, -0.1, 0.13, { swing: 0.6 }), fringe([42, 54], 68, 0.08, 0.13, { swing: 0.6, over: -0.05 })], (i) => i !== 2 && i !== 4, 1.45));
      for (const s of [-1, 1]) locks.push(...(few ? [] : [side(s, 82, H.ear - 0.02, 0.95, 0.12, 0.1, { over: -0.1 })]), side(s, 74, H.ear - 0.04, 0.92, 0.28, few ? 0.12 : 0.07, { over: -0.05 }));
      short(0.86, 0.05, { lift: [0.04, 0.1] });
      return { base: cap(0.12, -0.6, 0.36, 0.62, 0.08), locks };
    }
    case "curtains": {
      // Parted in the middle: every lock goes down over the forehead and sweeps back to the ear, one flow
      // with the hair behind it.
      const F = (s: number, top: number, mid: number, az: number, dy: number, w: number, o: Partial<Lock> = {}): Lock => {
        const tip = elOf(H.eyeTop - 0.1 + dy);
        return { at: [S(s * top, 66, 0.08), S(s * mid * 0.6, 50, 0.115), S(s * mid, tip + 24, 0.15), S(s * az, tip, 0.05)], w, from: 0.1 + 0.1 * Math.abs(Math.sin(az)), belly: 0.55, blunt: 1.8, ...o };
      };
      locks.push(...both((s) => some([F(s, 2, 16, 30, 0.04, 0.11, { over: 0.1 }), F(s, 3, 32, 50, 0.16, 0.14, { over: 0.06 }), F(s, 5, 48, 68, 0.27, 0.15, { over: 0.02 }), F(s, 8, 62, 84, 0.36, 0.15, { over: -0.04 }), F(s, 14, 80, 98, 0.4, 0.16, { over: -0.08 })], (i) => i !== 0, 1.2)));
      short(0.98, 0.07, { lift: [0.04, 0.14], ear: 0.02, from: 78 });
      return { base: cap(0.12, -0.6, 0.34, 0.6, 0.08), locks };
    }
    case "bowl": {
      locks.push(...straight());
      // (Straight down from the crown, all to one length.)
      for (const az of few ? [80, 108, 138, 166, -166, -138, -108, -80] : [76, 94, 112, 130, 148, 166, -176, -158, -140, -122, -104, -86, -70]) locks.push({ at: [S(az, 62, 0.06), S(az, 36, 0.13), S(az, 6, 0.18), S(az, elOf(H.ear - 0.12), 0.15)], w: few ? 0.33 : 0.23, h: 0.2, cut: 0.86, root: 0.35, belly: 0.75, from: 0.34 + 0.2 * Math.abs(Math.sin(az)) });
      return { base: cap(0.13, -0.5, 0.2, 0.34, 0.08), locks };
    }
    case "slick": {
      // Combed back off the forehead, a little height at the front: locks from the hairline up over the crown,
      // from the temples back over the ears, and down the back to the nape. (Those over the crown in two: the
      // half seen from the front and the half seen from behind.)
      short(0.88, 0.05, { lift: [0.03, 0.06], from: 110, n: 8 });
      const thin = { h: 0.1, belly: 0.42, close: true };
      for (const [i, az] of (few ? [-50, -17, 17, 50] : [-60, -42, -25, -8, 9, 27, 45, 62]).entries()) {
        const q = Math.sin(az * D), v = LONG[(i * 3) % 8], w = few ? 0.27 : 0.165;
        locks.push({ at: [S(az, 33 - 12 * Math.abs(q) + 2 * v), [q * 0.88, -0.98, 0.56], [q * 0.8, -1.16, 0.18], [q * 0.6, -1.2, -0.22]], w, ...thin, root: 0.75, from: 0.02, blunt: 1.9, over: 0.04 + (i % 2) * 0.03, strokes: i % 2 ? [[0.15, 0.25, 0.75]] : [[-0.2, 0.15, 0.55]] });
        locks.push({ at: [[q * 0.5, -1.16, -0.2], [q * 0.8, -1.0, -0.66], [q * 0.9, -0.62, -0.98], [q * 0.9, -0.2 + 0.1 * v, -1.04]], w, ...thin, root: 0.6, from: 0.2, over: 0.06 + (i % 2) * 0.03 });
      }
      for (const s of [-1, 1]) for (const [i, el] of (few ? [22, -2] : [28, 12, -3]).entries()) locks.push({ at: [S(s * (70 + i * 7), el - 1, 0), S(s * (92 + i * 5), el + 8, 0.06), S(s * 122, el + 3, 0.06), S(s * (152 - i * 4), el - 16, 0.05)], w: few ? 0.24 : 0.17, ...thin, root: 0.45, from: 0.08, over: 0.03 - i * 0.03 });
      return { base: blend(u * 0.2, cap(0.06, -0.64, 0.32, 0.62, 0.06), above(ellipsoid(U([0, -0.86, 0.34]), [u * 0.66, u * 0.36, u * 0.52]), () => hy - u * 0.7)), locks };
    }
    case "puffs": {
      // Two buns high on the sides, the rest a bob.
      const base = union(cap(0.11, -0.56, 0.42, 0.5), fall(0.66, [1.1, 1.0], [1.06, 0.84], -0.14));
      bobbed();
      for (const s of [-1, 1]) locks.push({ at: [[s * 0.8, -1.08, -0.12]], w: 0.4, ball: true });
      locks.push(...both((s) => some([side(s, 86, 1.0, 0.98, -0.02, 0.17, { over: -0.05 }), side(s, 78, 0.92, 0.86, 0.17, 0.15), side(s, 70, 0.62, 0.84, 0.3, 0.085, { over: 0.05 })], (i) => i < 2, 1.25)));
      locks.push(...swept(-20));
      return { base, locks, inner, overEars: true, down: 1.4 };
    }
    case "bun": {
      locks.push({ at: [[0, -1.3, -0.34]], w: 0.44, ball: true });
      for (const s of [-1, 1]) {
        locks.push(side(s, 76, H.mouth + 0.02, 0.85, 0.23, 0.09), side(s, 86, H.ear - 0.1, 0.97, 0.06, 0.09, { over: -0.05 }));
        for (const [az, el] of (few ? [[88, 10], [122, -16], [158, -30]] : [[78, 26], [88, 10], [102, -4], [118, -16], [136, -26], [154, -32], [172, -36]])) locks.push({ at: [S(s * az, el, 0.105), S(s * (az + 170) * 0.5, (el + 60) * 0.5, 0.12), S(s * 172, 66, 0.11)], w: 0.05, line: true });
      }
      locks.push(...swept(18));
      return { base: cap(0.09, -0.56, 0.42, 0.86), locks };
    }
    case "braids": {
      for (const s of [-1, 1]) {
        // (Two plaits over the shoulders: a chain of leaves crossing the middle by turns.)
        const n = few ? 5 : 7, y0 = 0.52, step = (1.95 - y0) / n;
        for (let i = 0; i < n; i++) for (const k of i % 2 ? [1, -1] : [-1, 1]) {
          const y = y0 + i * step, x = s * (0.98 + 0.02 * i), w = 0.17 - 0.012 * i;
          locks.push({ at: [[x + k * w * 0.85, y - step * 0.35, 0.18], [x + k * w * 0.62, y + step * 0.45, 0.24], [x - k * w * 0.3, y + step * 1.15, 0.2]], w: w * 0.72, h: 0.9, root: 0.5, belly: 0.45, cut: 0.35, over: 0.5 - i * 0.01, from: -1 });
        }
        locks.push(knot([[s * 1.1, 1.9, 0.2], [s * 1.1, 1.98, 0.2], [s * 1.1, 2.06, 0.2]], 0.085));
        for (const dx of [-0.07, 0.07, 0]) locks.push({ at: [[s * 1.1, 2.03, 0.2], [s * 1.1 + dx * 0.8, 2.16, 0.2], [s * 1.1 + dx * 1.4, 2.36, 0.2]], w: 0.07, h: 1, root: 0.6, over: 0.42 });
        locks.push(side(s, 82, 0.62, 0.98, 0.14, 0.2, { h: 0.7, cut: 0.6 }), side(s, 68, H.ear + 0.12, 0.84, 0.4, 0.08, { over: 0.05 }));
        for (const [az, el] of few ? [[176, 44], [176, 4]] : [[177, 58], [176, 34], [176, 10], [176, -14]]) locks.push({ at: [S(s * az, el, 0.105), S(s * (az + 92) * 0.5, el * 0.6 - 6, 0.12), S(s * 94, -18, 0.11)], w: 0.05, line: true });
      }
      locks.push(...swept(-14));
      return { base: cap(0.1, -0.56, 0.42, 0.86), locks, down: 2.4 };
    }
    case "mullet": {
      const m = recipe("animeSpiky", H);
      comb({ from: 104, n: 8, el: () => -4, over: -0.2, seed: 2, hang: true, strands: false, tail: (s, c, v) => [[s * 1.0, 0.55, c * 0.98 - 0.12], [s * 0.96, 1.05, c * 0.9 - 0.16], [s * 0.94, 1.6 + 0.16 * v, c * 0.86 - 0.18]] });
      m.locks.push(...locks);
      return { ...m, base: union(m.base, intersect(fall(1.3, [0.98, 0.94], [0.84, 0.76], -0.2), (_x, _y, z) => z + u * 0.34)), down: 1.9 };
    }
    case "afro": {
      // One round cloud of tight curls, the hairline clean round the face.
      // (Under a hat it swells out below the band.)
      const { band } = H, [C, R]: [V3, V3] = band === undefined ? [[0, -0.42, -0.14], [1.3, 1.28, 1.26]] : [[0, band + 0.42, -0.2], [1.2, 0.6, 1.2]];
      locks.push(...curls(few ? 34 : 64, few ? 0.15 : 0.105, (d) => d[2] > 0.15 && d[1] > -0.42));
      return { base: union(cap(0.06, -0.54, 0.5, 0.55), above(cloud(C, R, few ? 33 : 26, few ? 0.17 : 0.13), hairline(-0.5, 0.62, 0.62))), locks };
    }
    case "perm": {
      // Waves all round, fuller at the sides than on top: every lock winds down from the crown to the jaw.
      /** A winding lock: down from `el0` at `az` to `[elevation or height, how far out]` at its end. */
      const wave = (az: number, el0: number, to: number, out: number, w: number, o: Partial<Lock> = {}): Lock => {
        const n = few ? 6 : 7, k = locks.length, sway = (few ? 9 : 7.5) * (k % 2 ? 1 : -1), y0 = S(az, el0)[1];
        return { at: Array.from({ length: n + 1 }, (_, i): V3 => {
          const t = i / n, y = y0 + (to - y0) * t, a = (az + sway * Math.sin(i * 1.75 + k) * (0.35 + 0.65 * t)) * D, r = Math.max(Math.sqrt(Math.max(0, 1.04 - (y + 0.12) ** 2)), Math.min(1, t * 1.6) * 0.97) * (1.06 + (out - 0.06) * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5));
          return [Math.sin(a) * r, y, Math.cos(a) * r - 0.08];
        }), w, root: 0.4, belly: 0.55, blunt: 2.2, h: 0.7, from: 0.14 + 0.1 * Math.abs(Math.sin(k * 1.9)), ...o };
      };
      const m = few ? 9 : 15;
      for (let i = 0; i < m; i++) { const az = 80 + (200 * (i + 0.5)) / m, v = LONG[(i * 3) % 8]; locks.push(wave(az, 62, 0.98 + 0.1 * v, 0.32, (few ? 0.25 : 0.165) * (0.75 + 0.25 * WIDE[i % 8]), { over: i % 2 ? 0.05 : 0, hang: H.ear + 0.2 })); }
      locks.push(...both((s) => some([wave(s * 78, 56, 0.86, 0.26, 0.15), wave(s * 66, 58, 0.5, 0.2, 0.12, { over: 0.06 })], () => true, 1.25)));
      for (const [i, az] of (few ? [-46, -14, 20, 50] : [-52, -32, -12, 10, 31, 52]).entries()) locks.push(wave(az, 66, H.eyeTop - 0.12 + 0.05 * LONG[i] + 0.1 * Math.abs(Math.sin(az * D)), 0.24, few ? 0.19 : 0.135, { over: 0.08 + 0.03 * (i % 2), belly: 0.62 }));
      const b0 = blend(u * 0.3, cap(0.16, -0.62, 0.9, 1.0, 0.1), intersect(ellipsoid(U([0, 0.18, -0.3]), [u * 1.24, u * 0.84, u * 1.0]), (_x, y, z) => (z - behind(y)) * 0.6));
      return { base: b0, locks, inner, overEars: true, down: 1.5 };
    }
    case "buzz":
      // Cut to the skin's edge: a thin cap, its hairline clean.
      return { base: above(shell(0.045), hairline(-0.62, 0.34, 0.6, 0.26)), locks, ...(H.shaved ? { bare: (x: number, y: number, z: number) => Math.max(u * 0.5 - H.shaved! * x, Math.abs(y - (hy - u * 0.42 + z * 0.12)) - u * 0.035) } : {}) };
    case "bald": {
      // A fringe round the back, from over one ear to over the other, combed down to the nape.
      const m = few ? 8 : 13, top = (x: number) => hy - u * (0.2 + 0.16 * Math.min(1, (x / u) ** 2));
      for (let i = 0; i < m; i++) {
        const az = 90 + (180 * (i + 0.5)) / m, v = LONG[(i * 3) % 8], side = az > 180 ? 360 - az : az, s = Math.sin(az * D), c = Math.cos(az * D), b = smoothstep(150, 104, side);
        locks.push({ at: [S(az, 8 + 5 * b + 2.5 * v, 0.03), S(az, 0, 0.1), [s * (1.02 - 0.02 * b), 0.36 - 0.36 * b, c * 1.0 - 0.09], [s * (0.68 + 0.26 * b), 0.8 - 0.62 * b + 0.05 * v, c * (0.62 + 0.34 * b) - 0.1]], w: ((180 * D) / m) * 0.62, h: 0.25, root: 0.75, belly: 0.4, from: 0.2 + 0.1 * Math.abs(Math.sin(i * 1.9)), over: i % 2 ? 0.03 : 0 });
      }
      return { base: intersect(above(shell(0.07), hairline(-0.2, 0.2, 0.62, 0.3)), (x, y) => top(x) - y, (_x, _y, z) => z - u * 0.12), locks };
    }
    case "receding": {
      // Gone at the temples (an M-shaped hairline), what is left in front combed back; short at the sides.
      const front = (x: number, z: number) => {
        const f = hy - u * (0.6 + 0.26 * Math.min(1, (x / (u * 0.5)) ** 2) * smoothstep(-u * 0.15, u * 0.4, z)), s = smoothstep(u * 0.22, -u * 0.45, z);
        return f * (1 - s) + (hy + 0.58 * u) * s;
      };
      short(0.84, 0.05, { lift: [0.03, 0.07], from: 100, n: 9 });
      for (const [i, az] of (few ? [-15, 13] : [-22, -7, 9, 24]).entries()) {
        const q = Math.sin(az * D) * 1.5, v = LONG[(i * 3) % 8];
        locks.push({ at: [S(az, 34 + 9 * Math.abs(q) + 2 * v, 0.06), [q * 0.72, -1.0, 0.5], [q * 0.8, -1.14, 0.1], [q * 0.72, -1.12, -0.36]], w: few ? 0.25 : 0.15, h: 0.12, belly: 0.42, close: true, root: 0.7, from: 0.02, blunt: 1.9, over: 0.04 + (i % 2) * 0.03, strokes: [[i % 2 ? 0.2 : -0.2, 0.2, 0.7]] });
      }
      for (const s of [-1, 1]) for (const [i, el] of (few ? [44] : [50, 30]).entries()) locks.push({ at: [S(s * (74 + i * 6), el, 0.05), S(s * (98 + i * 5), el + 4, 0.07), S(s * 126, el - 4, 0.07), S(s * 152, el - 22, 0.05)], w: few ? 0.24 : 0.16, h: 0.12, belly: 0.42, close: true, root: 0.5, from: 0.08, over: -i * 0.03 });
      return { base: above(blend(u * 0.18, shell(0.07), ellipsoid([0, hy - u * 0.55, -u * 0.16], [u * 1.05, u * 0.69, u * 1.02])), front), locks };
    }
    case "rollers": {
      // Wound on rollers: a row over the crown from the forehead back, two at each side.
      const rolls: Sdf[] = [], R = 0.2;
      /** A roller about `c`, lying along `d` (half its length), with the turns of the hair wound on it. */
      const roll = (c: V3, d: V3, up: V3) => {
        rolls.push(capsule(U([c[0] - d[0], c[1] - d[1], c[2] - d[2]]), U([c[0] + d[0], c[1] + d[1], c[2] + d[2]]), u * R));
        const l = Math.hypot(...d), n: V3 = [d[0] / l, d[1] / l, d[2] / l], w: V3 = [n[1] * up[2] - n[2] * up[1], n[2] * up[0] - n[0] * up[2], n[0] * up[1] - n[1] * up[0]];
        for (const k of few ? [-0.45, 0.45] : [-0.75, 0, 0.75]) locks.push({ at: [-1.35, -0.7, 0, 0.7, 1.35].map((t): V3 => [0, 1, 2].map((v) => c[v] + d[v] * k + (up[v] * Math.cos(t) + w[v] * Math.sin(t)) * R * 1.02) as V3), w: 0.05, line: true, loose: true });
      };
      for (const el of few ? [52, 88, 124, 158] : [50, 78, 106, 134, 162]) { const e = look(0, el); roll([0, -0.12 + e[1] * 1.12, -0.08 + e[2] * 1.12], [few ? 0.34 : 0.32, 0, 0], e); }
      for (const s of [-1, 1]) for (const el of [32, few ? -2 : 4]) { const e = look(s * 97, el); roll([e[0] * 1.1, -0.12 + e[1] * 1.1, -0.08 + e[2] * 1.1], [0, 0.02, few ? 0.24 : 0.26], e); }
      const all = union(...rolls);
      short(0.84, 0.05, { lift: [0.03, 0.07], from: 128, n: 6 });
      return { base: union(cap(0.08, -0.6, 0.42, 0.56), all), accent: grow(all, 0.5), locks };
    }
  }
}
