/**
 * Hair drawn lock by lock: every lock is a tapered tube along a curve in the head's space — from where
 * it grows (a parting, the crown, a tie) to its tip — drawn as one clean shape with its own line, over
 * the locks behind it. The mass of the hair under them stays a volume (`Model.hair`).
 */
import { type P2, type V3, type View, depthOf, project, toCam } from "../volume";
import { r } from "./draw";

/** One lock of hair. Lengths in head radii, about the head's middle (y down, z to the face). */
export interface Lock {
  /** The points its middle line goes through, from the root to the tip. */
  at: V3[];
  /** Half its width where it is widest. */
  w: number;
  /** Its thickness, a share of its width (default 0.4: a ribbon lying on the head; 1: a round spike). */
  h?: number;
  /** Its width at the root, a share of `w` (default 0.55). */
  root?: number;
  /** Where along it it is widest (0..1, default 0.45). */
  belly?: number;
  /** How full it stays toward its tip (default 1.55; 1: a long straight point). */
  blunt?: number;
  /** Its end cut straight across, this share of `w` wide (default 0: drawn to a point). */
  cut?: number;
  /** Drawn over (+) or under (−) its neighbours, whatever is nearer (head radii). */
  over?: number;
  /** Where along it its line starts (0..1, default 0.12): short of the root it is one with the hair. */
  from?: number;
  /** Strokes of the pen down it, `[where across it (−1..1), from, to (0..1 along it)]`. */
  strokes?: [k: number, t0: number, t1: number][];
  /** Hangs below the head (head radii, y down): from this height on, seen from its inner side, it is drawn darker, over the mass behind the face. */
  hang?: number;
  /** A ball of hair (a bun) about its first point, `w` its radius: its own outline, wound with strokes of the pen. */
  ball?: boolean;
  /** Free of the head (a tail's lock): never laid on the mass of the hair. */
  loose?: boolean;
  /** Combed flat: it lies right on the mass of the hair, never off it. */
  close?: boolean;
  /** Its line only, no shape: a stroke of the pen along the hair. */
  line?: boolean;
  /** Its colour (a palette key, default `hair`). */
  fill?: string;
}

export interface LockInk {
  /** The line's width, and the colour's palette key. */
  w: number; ink: string;
  /** Cel shadow and shine drawn on every lock. */
  shade: boolean; shine: boolean;
  /** Where the shine runs (head radii, y down): its middle and half its height. */
  band: [number, number];
}

/** Points along a Catmull–Rom curve through `q` (`n` + 1 of them, ends included). */
function along(q: V3[], n: number): V3[] {
  const at = (i: number) => q[Math.max(0, Math.min(q.length - 1, i))];
  return Array.from({ length: n + 1 }, (_, k) => {
    const f = (k / n) * (q.length - 1), i = Math.min(q.length - 2, Math.floor(f)), t = f - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return [0, 1, 2].map((m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t ** 3)) as V3;
  });
}

/** To a tenth: a head of hair is thousands of points, and relative ones are short to write. */
const r1 = (v: number) => Math.round(v * 10) / 10;

/** A smooth path through points (cubic segments, relative), open. */
function smooth(p: P2[], first = true): string {
  let x = r1(p[0][0]), y = r1(p[0][1]), d = `${first ? "M" : " L"}${x} ${y}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(p.length - 1, i + 2)];
    const q = [b[0] + (c[0] - a[0]) / 6 - x, b[1] + (c[1] - a[1]) / 6 - y, c[0] - (e[0] - b[0]) / 6 - x, c[1] - (e[1] - b[1]) / 6 - y, c[0] - x, c[1] - y].map(r1);
    d += `${i ? " " : "c"}${q.join(" ")}`;
    x = r1(x + q[4]);
    y = r1(y + q[5]);
  }
  return d;
}

const N = 11;
/** Drawn whole, standing on its own: a tie, a strand of a braid, a tail's lock, a spike. */
export const whole = (l: Lock) => l.loose || (l.from ?? 0) < 0;
/** A lock's width along it, a share of its widest. */
const profile = (l: Lock, t: number) => {
  const root = l.root ?? 0.55, b = l.belly ?? 0.45, end = l.cut ?? 0;
  // (Rounded off where it leaves the hair: never a cut end; a tie keeps its square ends.)
  if (t === 0 && !whole(l)) return root * 0.3;
  if (t < b) { const s = t / b; return root + (1 - root) * s * (2 - s); }
  const s = (t - b) / (1 - b);
  return end + (1 - end) * (1 - s ** (l.cut ? 3 : (l.blunt ?? 1.55)));
};

/** What of a lock is below a height (a hat's band): its end, as wide there as it was; undefined with next to nothing of it left. */
export function below(l: Lock, y: number): Lock | undefined {
  if (l.ball) return l.at[0][1] - l.w * 0.4 > y ? l : undefined;
  const n = 24, all = along(l.at, n);
  let k = n;
  while (k > 0 && all[k - 1][1] > y) k--;
  if (k === 0) return l;
  if (all[n][1] - y < 0.12 || n - k < 4) return undefined;
  const t = k / n, on = (v: number) => Math.max(0, (v - t) / (1 - t));
  // (Pressed to the head at the band: it swells out from under it.)
  const press = [0.88, 0.95, 1, 1, 1];
  return {
    ...l, at: press.map((q, i): V3 => { const p = all[Math.round(k + ((n - k) * i) / 4)]; return l.loose ? p : [p[0] * q, p[1], p[2] * q]; }), root: profile(l, t), belly: Math.max(0.05, on(l.belly ?? 0.45)), from: -1,
    ...(l.strokes ? { strokes: l.strokes.filter((s) => s[2] > t + 0.1).map(([a, t0, t1]): [number, number, number] => [a, on(t0), on(t1)]) } : {}),
  };
}

interface Drawn { art: string; /** Its whole outline grown by the line, for the hair's silhouette. */ edge?: string; /** Points round it, just past its line. */ rim?: P2[]; /** Its outline, along the middle of its line. */ round?: P2[]; z: number; mid: V3; pts: P2[]; depth: number[] }

/** A ball of hair: round from every side, half behind the head when it grows from the far side of it. */
function drawBall(l: Lock, vw: View, u: number, hy: number, ink: LockInk): Drawn {
  const p: V3 = [l.at[0][0] * u, hy + l.at[0][1] * u, l.at[0][2] * u], [x, y] = project(p, vw), R = l.w * u, fill = l.fill ?? "hair";
  const ring = (k: number) => `M${r(x - k)} ${r(y)} A${r(k)} ${r(k * 0.94)} 0 1 1 ${r(x + k)} ${r(y)} A${r(k)} ${r(k * 0.94)} 0 1 1 ${r(x - k)} ${r(y)} Z`;
  let art = `<path d="${ring(R + ink.w)}" fill="palette(${ink.ink})"/><path d="${ring(R)}" fill="palette(${fill})"/>`;
  const arc = (k: number, a0: number, a1: number, dx: number, dy: number): P2[] => Array.from({ length: 7 }, (_, i): P2 => { const a = a0 + ((a1 - a0) * i) / 6; return [x + dx * R + Math.cos(a) * k * R, y + dy * R - Math.sin(a) * k * R * 0.94]; });
  const crescent = (a: P2[], b: P2[], c: string) => `<path d="${smooth(a)}${smooth([...b].reverse(), false)} Z" fill="palette(${c})"/>`;
  if (ink.shade) art += crescent(arc(0.98, -2.2, 0.75, 0, 0), arc(0.98, -2.2, 0.75, -0.24, -0.2).map((q, i): P2 => { const k = Math.sin((Math.PI * i) / 6), o = arc(0.98, -2.2, 0.75, 0, 0)[i]; return [o[0] + (q[0] - o[0]) * k, o[1] + (q[1] - o[1]) * k]; }), `${fill}Shade`);
  for (const [k, a0, a1, dx, dy] of [[0.66, 2.9, 0.2, 0.04, 0.12], [0.36, 3.5, 0.6, 0.0, 0.16]]) {
    const q = arc(k, a0, a1, dx, dy);
    art += crescent(q, q.map(([px, py], i): P2 => { const t = ink.w * 0.95 * Math.sin((Math.PI * i) / 6), cx = x + dx * R, cy = y + dy * R, d = Math.hypot(px - cx, py - cy) || 1; return [px + ((cx - px) / d) * t, py + ((cy - py) / d) * t]; }), ink.ink);
  }
  return { art, z: depthOf(p, vw) + (l.over ?? 0) * u, mid: p, pts: [], depth: [depthOf(p, vw)] };
}

/** A lock as seen in a view. `u`, `hy`: the head radius and its middle's height. */
function drawLock(l: Lock, vw: View, u: number, hy: number, ink: LockInk): Drawn {
  const p3 = along(l.at, l.at.length > 6 ? 2 * N : N).map(([x, y, z]): V3 => [x * u, hy + y * u, z * u]);
  const mid = p3.map((p) => project(p, vw));
  const n = mid.length, half: number[] = [], nu: P2[] = [];
  for (let i = 0; i < n; i++) {
    const a = p3[Math.max(0, i - 1)], b = p3[Math.min(n - 1, i + 1)], t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as V3;
    // (Out of the head: round its middle above it, level below.)
    const o: V3 = [p3[i][0], Math.min(0, p3[i][1] - hy + u * 0.12), p3[i][2] + u * 0.12];
    const s: V3 = [t[1] * o[2] - t[2] * o[1], t[2] * o[0] - t[0] * o[2], t[0] * o[1] - t[1] * o[0]];
    const ls = Math.hypot(...s) || 1, lo = Math.hypot(...o) || 1;
    const S = toCam([s[0] / ls, s[1] / ls, s[2] / ls], { yaw: vw.yaw, pitch: vw.pitch }), O = toCam([o[0] / lo, o[1] / lo, o[2] / lo], { yaw: vw.yaw, pitch: vw.pitch });
    const c = mid[Math.max(0, i - 1)], d = mid[Math.min(n - 1, i + 1)], lt = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1;
    const v: P2 = [-(d[1] - c[1]) / lt, (d[0] - c[0]) / lt], w = l.w * u * profile(l, i / (n - 1));
    nu.push(v);
    half.push(Math.hypot(w * (S[0] * v[0] + S[1] * v[1]), w * (l.h ?? 0.4) * (whole(l) ? 1 : Math.min(1, 0.06 + (i / (n - 1) / 0.75) ** 1.4)) * (O[0] * v[0] + O[1] * v[1])));
  }
  const side = (k: number, more: (t: number) => number): P2[] => mid.map((p, i): P2 => { const w = (half[i] + more(i / (n - 1))) * k; return [p[0] + nu[i][0] * w, p[1] + nu[i][1] * w]; });
  const z = p3.reduce((a, p) => a + depthOf(p, vw), 0) / n + (l.over ?? 0) * u;
  const depth = p3.map((p) => depthOf(p, vw));
  const from = l.from ?? 0.12;
  // (Short of it the ink stays inside the fill: not even a hairline shows at the root.)
  const taper = (t: number) => (t <= from ? -ink.w * 0.45 : ink.w * Math.sin(Math.min(1, (t - from) / 0.4) * (Math.PI / 2)) ** 1.1);
  if (l.line) {
    const th = (t: number) => ink.w * 0.42 * Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)) ** 0.8;
    const L = mid.map((p, i): P2 => [p[0] + nu[i][0] * th(i / (n - 1)), p[1] + nu[i][1] * th(i / (n - 1))]), R = mid.map((p, i): P2 => [p[0] - nu[i][0] * th(i / (n - 1)), p[1] - nu[i][1] * th(i / (n - 1))]);
    return { art: `<path d="${smooth(L)}${smooth(R.reverse(), false)} Z" fill="palette(${ink.ink})"/>`, z, mid: p3[n >> 1], pts: mid, depth };
  }
  // The line: the shape a line's width bigger, under it — nothing at the root, where it grows out of the
  // hair, full from there on, past the tip in a point.
  const shape = (more: (t: number) => number, on: number) => {
    const L = side(1, more), R = side(-1, more), e = mid[n - 1], d = mid[n - 2], k = Math.hypot(e[0] - d[0], e[1] - d[1]) || 1;
    const dir: P2 = [(e[0] - d[0]) / k, (e[1] - d[1]) / k];
    if (on && more(0) < 0) for (const q of [L[0], R[0]]) { q[0] += (mid[1][0] - mid[0][0]) * 0.3; q[1] += (mid[1][1] - mid[0][1]) * 0.3; }
    if (l.cut) for (const q of [L[n - 1], R[n - 1]]) { q[0] += dir[0] * on * 0.6; q[1] += dir[1] * on * 0.6; }
    else { L[n - 1] = [e[0] + dir[0] * on * 1.7, e[1] + dir[1] * on * 1.7]; R.pop(); }
    return `${smooth(L)}${smooth([...(l.cut ? [] : [L[n - 1]]), ...R.reverse()], false)} Z`;
  };
  const fill = l.fill ?? "hair";
  let art = `<path d="${shape((t) => taper(t), ink.w)}" fill="palette(${ink.ink})"/><path d="${shape(() => 0, 0)}" fill="palette(${fill})"/>`;
  // (Growing out of the mass at the root, so that the silhouette runs into it without a step.)
  const edge = shape((t) => ink.w * (whole(l) ? 1 : Math.min(1, t / 0.22)), ink.w);
  /** A point of the lock: `t` along it, `k` across it (−1..1). */
  const place = (t: number, k: number, more = 0): P2 => {
    const f = Math.max(0, Math.min(1, t)) * (n - 1), i = Math.min(n - 2, Math.floor(f)), q = f - i, lr = (x: number, y: number) => x + (y - x) * q;
    const w = lr(half[i], half[i + 1]) * k + more;
    return [lr(mid[i][0], mid[i + 1][0]) + lr(nu[i][0], nu[i + 1][0]) * w, lr(mid[i][1], mid[i + 1][1]) + lr(nu[i][1], nu[i + 1][1]) * w];
  };
  /** A stretch of the lock from `a` to `b` of its width (−1 the light's side … 1), over `t0`..`t1`. */
  const strip = (a: (t: number) => number, b: (t: number) => number, t0: number, t1: number, m = 8): string => {
    const T = Array.from({ length: m + 1 }, (_, i) => t0 + ((t1 - t0) * i) / m);
    return `${smooth(T.map((t) => place(t, a(t))))}${smooth(T.map((t) => place(t, b(t))).reverse(), false)} Z`;
  };
  // (Which side of the middle line is away from the light, which comes from the upper left.)
  const mi = n >> 1, dark = nu[mi][0] * 0.75 + nu[mi][1] * 0.6 > 0 ? 1 : -1;
  const wide = half[mi] > ink.w * 1.4;
  const O3 = toCam([p3[mi][0], Math.min(0, p3[mi][1] - hy + u * 0.12), p3[mi][2] + u * 0.12], { yaw: vw.yaw, pitch: vw.pitch }), lo3 = Math.hypot(...O3) || 1;
  // (Turned away from the light, which comes from the upper left: the whole lock is in the shadow.)
  const away = (-0.62 * O3[0] - 0.5 * O3[1] + 0.6 * O3[2]) / lo3 < -0.12;
  if (ink.shade && wide && away && !l.fill) art = art.replace(/palette\(hair\)/, "palette(hairShade)");
  else if (ink.shade && wide && (!l.fill || l.fill === "accent")) {
    art += `<path d="${strip(() => dark * 0.98, (t) => dark * (0.98 - 0.52 * Math.sin(Math.PI * Math.min(1, (t - 0.38) / 0.64)) ** 0.8), 0.38, 0.98)}" fill="palette(${fill}Shade)"/>`;
  }
  if (ink.shine && wide && !l.fill) {
    // (The ring follows the round of the head as it is seen, and no two locks catch it alike.)
    const rnd = Math.abs(Math.sin(l.at[l.at.length - 1][0] * 37.7 + l.at[l.at.length - 1][2] * 91.3)), at = mid.map(([x], i) => (p3[i][1] - hy) / u - 0.26 * (x / u) ** 2);
    const y0 = ink.band[0] - ink.band[1] * (0.75 + 0.25 * rnd), y1 = ink.band[0] + ink.band[1] * (0.1 + 1.5 * rnd);
    if (at.some((y) => y >= y0 && y <= y1)) {
      const f = (y: number) => { for (let i = 0; i < n - 1; i++) if ((at[i] - y) * (at[i + 1] - y) <= 0 && at[i] !== at[i + 1]) return (i + (y - at[i]) / (at[i + 1] - at[i])) / (n - 1); return undefined; };
      const a = f(y0), b = f(y1);
      if (a !== undefined && b !== undefined && b - a > 0.04) {
        // (A ring of light round the crown, caught lock by lock: level above, in teeth of uneven length below.)
        const teeth = Math.max(1, Math.round(half[Math.round(a * (n - 1))] / (u * 0.075))), k0 = -0.78, k1 = 0.78, w = (k1 - k0) / teeth, c = a + (b - a) * 0.22;
        const P = (t: number, k: number) => { const q = place(t, k); return `${r(q[0])} ${r(q[1])}`; };
        let d = `M${P(c, k0)}`;
        for (let i = 0; i < teeth; i++) d += ` L${P(a + (b - a) * (0.55 + 0.45 * Math.abs(Math.sin(i * 2.3 + rnd * 9))), k0 + (i + 0.45) * w)} L${P(c, k0 + (i + 1) * w - (i < teeth - 1 ? w * 0.12 : 0))}`;
        for (let i = 3; i >= 0; i--) d += ` L${P(a + (b - a) * 0.22 * (1 - Math.sin((Math.PI * i) / 3) * 0.5), k0 + ((k1 - k0) * i) / 3)}`;
        art += `<path d="${d} Z" fill="palette(hairLight)"/>`;
      }
    }
  }
  if (wide) for (const [k, t0, t1] of l.strokes ?? []) {
    const T = Array.from({ length: 7 }, (_, i) => i / 6), th = (t: number) => ink.w * 0.4 * Math.sin(Math.PI * Math.min(1, 0.04 + 0.96 * t)) ** 0.8;
    art += `<path d="${smooth(T.map((t) => place(t0 + (t1 - t0) * t, k, th(t))))}${smooth(T.map((t) => place(t0 + (t1 - t0) * t, k, -th(t))).reverse(), false)} Z" fill="palette(${ink.ink})"/>`;
  }
  const rim = [...side(1, () => ink.w + 2), ...side(-1, () => ink.w + 2)];
  const round = [...side(1, () => ink.w / 2), ...side(-1, () => ink.w / 2).reverse()];
  return { art, edge, rim, round, z, mid: p3[mi], pts: mid, depth };
}

/** How far a lock lying on the head is turned to the camera, all along it (1: facing it, under 0: on the far side). */
const facing = (l: Lock, vw: View) => {
  const q = along(l.at, 8).map(([x, y, z]) => { const o: V3 = [x, Math.min(0, y + 0.12), z + 0.08], k = Math.hypot(...o) || 1; return toCam([o[0] / k, o[1] / k, o[2] / k], { yaw: vw.yaw, pitch: vw.pitch })[2]; });
  return q.reduce((a, b) => a + b, 0) / q.length;
};

/**
 * The locks in a view, in three layers: `behind` the mass of the hair (their tips show past it), `over`
 * it but behind the head, and in `front` of the face. `near(x, y)`: how near the head and the hair's mass
 * are at a point of the picture (−Infinity: neither is there); without it (a tail on its own bone) they
 * all go in `over`, the nearest last. `fronts`: the outlines of the locks in front of the face.
 */
export function locksView(locks: Lock[], vw: View, u: number, hy: number, ink: LockInk, near?: (x: number, y: number) => number): { behind: string; over: string; front: string; fronts: P2[][] } {
  const mid = depthOf([0, hy, 0], vw), out = { behind: "", over: "", front: "" }, fronts: P2[][] = [];
  const drawn = locks.map((l) => {
    if (l.ball) return { ...drawBall(l, vw, u, hy, ink), inner: false };
    // (Combed flat and seen along the head's edge there is nothing of it to see but a bump.)
    if (l.close && facing(l, vw) < 0.36) return undefined;
    // (Seen from the face, hair that hangs behind it shows its inner side, from under the head down.)
    const all = l.hang === undefined || l.line ? [] : along(l.at, 14), k = all.findIndex((p) => p[1] > l.hang!);
    if (k >= 0 && depthOf([all[k][0] * u, hy, all[k][2] * u], vw) < mid - u * 0.12) {
      if (k > 12) return undefined;
      const low = all.slice(k);
      return { ...drawLock({ ...l, at: low.filter((_, i) => i % 2 === 0 || i === low.length - 1), root: 0.95, belly: 0.3, from: 0, strokes: undefined, fill: "hairDark" }, vw, u, hy, ink), inner: true };
    }
    return { ...drawLock(l, vw, u, hy, ink), inner: false };
  }).filter((d) => d !== undefined).sort((a, b) => a.z - b.z);
  // Under everything, the outline of every lock: where one stands out of the hair's mass the silhouette
  // keeps its line, even along the root (which has none over the hair).
  // (Nothing to draw of one that lies all inside that silhouette, nor of one all hidden by it.)
  const within = (d: Drawn) => !!near && !!d.rim && d.rim.every(([x, y]) => near(x, y) > -Infinity);
  const edges = drawn.filter((d) => !d.inner && d.edge && !within(d)).map((d) => d.edge).join(" ");
  if (edges.trim()) out.behind += `<path d="${edges}" fill="palette(${ink.ink})"/>`;
  for (const d of drawn) {
    if (d.inner) { out.over += d.art; continue; }
    if (!d.pts.length) { out[d.depth[0] > mid + u * 0.02 ? "front" : "behind"] += d.art; continue; }
    // (Hidden: most of it, past its root, well under what is there.)
    if (!near) { out.over += d.art; continue; }
    let under = 0, count = 0, z = 0;
    for (let i = 3; i < d.pts.length; i++) { count++; z += d.depth[i]; if (near(d.pts[i][0], d.pts[i][1]) - d.depth[i] > u * 0.22) under++; }
    if (under > count * 0.5 && within(d)) continue;
    const layer = under > count * 0.5 ? "behind" : z / count > mid + u * 0.04 ? "front" : "over";
    out[layer] += d.art;
    if (layer === "front" && d.round) fronts.push(d.round);
  }
  return { ...out, fronts };
}
