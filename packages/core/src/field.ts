/**
 * Outlines of sampled fields: a field sampled on a screen grid (negative inside) traced with
 * marching squares and smoothed into closed curves. Used by solids (`solid` parts) and by the kit's
 * volume drawings.
 */

import { roundTo } from "./math";

export type P2 = [number, number];

/** A screen grid: `w`×`h` cells of `step` units from (`x0`, `y0`). */
export interface Grid {
  w: number;
  h: number;
  x0: number;
  y0: number;
  step: number;
}

const r2 = (n: number) => roundTo(n, 100);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Where an outline crosses from one cell of a grid to the next (their indices), as a fraction of the
 * way; undefined: where the two values say. For fields that share a border, each with its own values:
 * given the same crossings they are traced along the same line.
 */
export type Crossing = (from: number, to: number) => number | undefined;

/** Closed outlines (grid units) where a field crosses zero (marching squares). */
export function contours(val: ArrayLike<number>, w: number, h: number, cross?: Crossing): P2[][] {
  // The field with a border of 1 (outside) all round: one lookup per corner, no bounds tests.
  const W = w + 2;
  const pad = new Float64Array(W * (h + 2)).fill(1);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) pad[(j + 1) * W + i + 1] = val[j * w + i];
  // Crossing points are keyed by their cell edge — a number: (row, column) of the edge's first
  // corner, times two, plus 1 for a vertical edge — and kept in insertion order (the order the
  // outlines are walked in, so the paths come out the same).
  const hKey = (i: number, j: number) => ((j + 1) * W + (i + 1)) * 2;
  const vKey = (i: number, j: number) => ((j + 1) * W + (i + 1)) * 2 + 1;
  const pts = new Map<number, P2>();
  const links = new Map<number, number[]>();
  const point = (key: number, x: number, y: number) => {
    if (!pts.has(key)) pts.set(key, [x, y]);
    return key;
  };
  const link = (a: number, b: number) => {
    const la = links.get(a);
    if (la) la.push(b);
    else links.set(a, [b]);
    const lb = links.get(b);
    if (lb) lb.push(a);
    else links.set(b, [a]);
  };
  const lerp = (a: number, b: number) => (a === b ? 0.5 : clamp(a / (a - b), 0, 1));
  // The current cell (column i, row j; corners a b / d c) and its edges' points: top, right,
  // bottom, left. (Each edge's point is made the first time the edge is named, in the order named.)
  let i = 0, j = 0, a = 0, b = 0, c = 0, d = 0;
  // (`u`, `v`: the values at the edge's two corners, the first at column x and row y.)
  const at = (u: number, v: number, x: number, y: number, down: number) => {
    const inside = cross && x >= 0 && y >= 0 && x + 1 - down < w && y + down < h;
    return (inside ? cross(y * w + x, (y + down) * w + x + 1 - down) : undefined) ?? lerp(u, v);
  };
  const pt = (e: number) =>
    e === 0 ? point(hKey(i, j), i + at(a, b, i, j, 0), j)
    : e === 1 ? point(vKey(i + 1, j), i + 1, j + at(b, c, i + 1, j, 1))
    : e === 2 ? point(hKey(i, j + 1), i + at(d, c, i, j + 1, 0), j + 1)
    : point(vKey(i, j), i, j + at(a, d, i, j, 1));
  const two = (e: number, f: number) => {
    const p = pt(e);
    link(p, pt(f));
  };
  const T = 0, R = 1, B = 2, L = 3;
  for (j = -1; j < h; j++) {
    const row = (j + 1) * W;
    for (i = -1; i < w; i++) {
      const o = row + i + 1;
      a = pad[o];
      b = pad[o + 1];
      c = pad[o + W + 1];
      d = pad[o + W];
      const code = (a < 0 ? 1 : 0) | (b < 0 ? 2 : 0) | (c < 0 ? 4 : 0) | (d < 0 ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const centre = (a + b + c + d) / 4;
      switch (code) {
        case 1: case 14: two(L, T); break;
        case 2: case 13: two(T, R); break;
        case 4: case 11: two(R, B); break;
        case 8: case 7: two(B, L); break;
        case 3: case 12: two(L, R); break;
        case 6: case 9: two(T, B); break;
        case 5:
          if (centre < 0) { two(L, B); two(T, R); } else { two(L, T); two(R, B); }
          break;
        case 10:
          if (centre < 0) { two(L, T); two(R, B); } else { two(L, B); two(T, R); }
          break;
      }
    }
  }
  const seen = new Uint8Array(W * (h + 2) * 2);
  const loops: P2[][] = [];
  for (const start of links.keys()) {
    if (seen[start]) continue;
    const loop: P2[] = [];
    let prev = -1, cur = start;
    while (cur >= 0 && !seen[cur]) {
      seen[cur] = 1;
      loop.push(pts.get(cur)!);
      let next = -1;
      for (const k of links.get(cur) ?? []) if (k !== prev && !seen[k]) { next = k; break; }
      prev = cur;
      cur = next;
    }
    if (loop.length >= 4) loops.push(loop);
  }
  return loops;
}

const area = (pts: P2[]) => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};

/**
 * Open outline pieces of a field (grid units → model units), keeping only the stretches where `keep`
 * holds at the point (a line left out where a shape meets another drawing). With `core`, only the
 * stretches with at least `min` points where `core` holds too: a line that runs on where it is
 * faint, to where it ends, but is not drawn for a faint stretch alone. (A number from `core` is how
 * many points that one counts for.) Outlines round less than `minArea` cells are left out, as in
 * `fieldPath`: a speck is a blot of ink as thick as the line. With `lap`, a stretch drawn is carried on
 * for a few points past each end while `lap` holds there: under the line it leaves, so the two join.
 */
export function fieldStroke(val: ArrayLike<number>, g: Grid, keep: (x: number, y: number) => boolean, core?: (x: number, y: number) => boolean | number, min = 1, minArea = 3, cross?: Crossing, lap?: (x: number, y: number) => boolean): string {
  let d = "";
  for (const loop of contours(val, g.w, g.h, cross)) {
    if (Math.abs(area(loop)) < minArea) continue;
    const pts = loop.map(([i, j]) => [g.x0 + i * g.step, g.y0 + j * g.step] as P2);
    const ok = pts.map(([x, y]) => keep(x, y));
    const strong = core ? pts.map(([x, y], i) => (ok[i] ? Number(core(x, y)) : 0)) : undefined;
    if (ok.every(Boolean)) {
      if (!strong || strong.reduce((a, b) => a + b, 0) >= min) d += " " + curvePath(pts, g.step, true);
      continue;
    }
    const start = ok.indexOf(false);
    let run: P2[] = [], cores = 0;
    /** Up to `LAP` points of the outline on from one (`by` −1: back), while `lap` holds. */
    const on = (i: number, by: number): P2[] => {
      const out: P2[] = [];
      for (let q = i, k = 0; lap && k < LAP; k++, q += by) {
        const p = pts[(q + 2 * pts.length) % pts.length];
        if (!lap(p[0], p[1])) break;
        out.push(p);
      }
      return out;
    };
    const flush = (next: number) => {
      if (run.length > 3 && (!strong || cores >= min)) d += " " + curvePath(lap ? [...on(next - run.length - 1, -1).reverse(), ...run, ...on(next, 1)] : run, g.step, false);
      run = [];
      cores = 0;
    };
    for (let s = 1; s <= pts.length; s++) {
      const i = (start + s) % pts.length;
      if (ok[i]) {
        run.push(pts[i]);
        if (strong) cores += strong[i];
      } else flush(start + s);
    }
    flush(start + pts.length + 1);
  }
  return d.trim();
}

/** How many points of an outline a run is carried on for, onto the line it leaves (`fieldStroke`'s `lap`). */
const LAP = 3;

/**
 * Puts the zero crossing of a cast field where the silhouette is. A cast gives an outside cell its
 * ray's closest miss (≈ its distance to the silhouette) but an inside cell how deep its ray goes —
 * no distance at all: the crossing between the two, placed by the ratio of the values, drifts
 * towards the outside cell by up to a cell, differently from cell to cell, and the traced outline
 * comes out lumpy. Each inside cell at the edge is given the signed distance its outside neighbours
 * imply (`miss − step`), so the crossing lands on the silhouette. In place; only edge cells change.
 */
export function refineEdges(val: Float32Array, w: number, h: number, step: number): void {
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= w || j >= h ? step : val[j * w + i]);
  const inside = new Uint8Array(val.length);
  for (let c = 0; c < val.length; c++) inside[c] = val[c] < 0 ? 1 : 0;
  const edge = (d: number, ii: number, jj: number) =>
    ii >= 0 && jj >= 0 && ii < w && jj < h && inside[jj * w + ii] ? d : Math.max(d, Math.min(at(ii, jj), step) - step);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const c = j * w + i;
      if (!inside[c]) continue;
      // (The outside neighbours, right, left, below, above.)
      const d = edge(edge(edge(edge(-Infinity, i + 1, j), i - 1, j), i, j + 1), i, j - 1);
      if (d > -Infinity) val[c] = Math.min(d, -0.02 * step);
    }
}

/** Uniform resampling of a polyline (closed: the last point joins the first) every `spacing`. */
function resample(pts: P2[], spacing: number, closed: boolean): P2[] {
  const src = closed ? [...pts, pts[0]] : pts;
  const out: P2[] = [src[0]];
  let carry = 0;
  for (let i = 1; i < src.length; i++) {
    const [ax, ay] = src[i - 1], [bx, by] = src[i];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-9) continue;
    let t = spacing - carry;
    while (t <= len) {
      out.push([ax + ((bx - ax) * t) / len, ay + ((by - ay) * t) / len]);
      t += spacing;
    }
    carry = len - (t - spacing);
  }
  if (closed) {
    // (The last sample is the first point again, or within a whisker of it.)
    const l = out[out.length - 1], f = out[0];
    if (out.length > 1 && Math.hypot(l[0] - f[0], l[1] - f[1]) < spacing * 0.5) out.pop();
  } else {
    const l = out[out.length - 1], e = src[src.length - 1];
    if (Math.hypot(l[0] - e[0], l[1] - e[1]) > spacing * 0.25) out.push(e);
    else out[out.length - 1] = e;
  }
  return out;
}

/** Turning angle at each point (radians, over `m` points each side); the ends of an open line get 0. */
function turning(pts: P2[], m: number, closed: boolean): number[] {
  const n = pts.length;
  return pts.map((p, i) => {
    if (!closed && (i < m || i >= n - m)) return 0;
    const a = pts[(i - m + n) % n], b = pts[(i + m) % n];
    const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1];
    const l = (Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1;
    return Math.acos(clamp((ux * vx + uy * vy) / l, -1, 1));
  });
}

/** Where the outline turns sharply (a hair spike, a collar's point): the local peaks of the turning angle. */
const CORNER = (70 * Math.PI) / 180;

/**
 * A clean curve through a traced outline (model units), the way a vectorizer draws a shape: the
 * points resampled evenly along it, the corners found (sharp turns stay sharp), the stretches
 * between them smoothed free of the grid's lumps, the anchors chosen where the curve bends and
 * joined by cubic curves whose tangents follow the smoothed line. `step` is the grid's cell (the
 * size of the lumps to smooth away).
 */
export function curvePath(pts: P2[], step: number, closed: boolean): string {
  if (pts.length < 2) return "";
  const sp = Math.max(0.5, step);
  let p = resample(pts, sp, closed);
  if (p.length < (closed ? 3 : 2)) p = pts;
  const n = p.length;
  const ang = turning(p, 2, closed);
  const corner = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (ang[i] > CORNER && ang[i] >= ang[(i - 1 + n) % n] && ang[i] >= ang[(i + 1) % n]) corner[i] = 1;
  if (!closed) corner[0] = corner[n - 1] = 1;
  // Smoothing (two passes of a small Gaussian), the corners and ends held in place.
  for (let pass = 0; pass < 2; pass++) {
    const q = p.map((v) => [v[0], v[1]] as P2);
    for (let i = 0; i < n; i++) {
      if (corner[i]) continue;
      const w = [1, 4, 6, 4, 1];
      let x = 0, y = 0, tw = 0;
      for (let k = -2; k <= 2; k++) {
        let j = i + k;
        if (closed) j = (j + n) % n;
        else if (j < 0 || j >= n) continue;
        // (Across a corner the line is another stretch: it does not pull.)
        if (k && corner[j] && Math.abs(k) > 1) continue;
        x += p[j][0] * w[k + 2]; y += p[j][1] * w[k + 2]; tw += w[k + 2];
      }
      q[i] = [x / tw, y / tw];
    }
    p = q;
  }
  // Anchors: the corners, and between them where the curve strays from a straight run (RDP).
  const anchors: number[] = [];
  const cornersAt = [...corner].map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
  const tol = sp * 0.3;
  const rdp = (a: number, b: number, out: number[]) => {
    // Indices a → b along the loop (b may wrap).
    const len = ((b - a) % n + n) % n;
    const [ax, ay] = p[a], [bx, by] = p[b % n];
    const chord = Math.hypot(bx - ax, by - ay);
    let far = -1, fd = tol;
    for (let s = 1; s < len; s++) {
      const q = p[(a + s) % n];
      const d = chord < 1e-9 ? Math.hypot(q[0] - ax, q[1] - ay) : Math.abs((bx - ax) * (ay - q[1]) - (ax - q[0]) * (by - ay)) / chord;
      if (d > fd) { fd = d; far = (a + s) % n; }
    }
    if (far < 0) out.push(a);
    else { rdp(a, far, out); rdp(far, b, out); }
  };
  if (cornersAt.length >= (closed ? 1 : 2)) {
    for (let k = 0; k < cornersAt.length; k++) {
      const a = cornersAt[k], b = cornersAt[(k + 1) % cornersAt.length];
      if (!closed && k === cornersAt.length - 1) break;
      rdp(a, b === a ? a + n : b, anchors);
    }
    if (!closed) anchors.push(n - 1);
  } else {
    // A closed loop without corners: split at its two farthest-apart points.
    let m = 0, md = 0;
    for (let i = 1; i < n; i++) {
      const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]);
      if (d > md) { md = d; m = i; }
    }
    rdp(0, m, anchors);
    rdp(m, n, anchors);
  }
  if (anchors.length < (closed ? 3 : 2)) return closed ? smoothPath(p) : "";
  // Tangent at a point (the way the line runs): along the smoothed line; at a corner, one-sided —
  // the line leaving it (side 1) or the line coming in (side -1).
  const tangent = (i: number, side: -1 | 1): P2 => {
    const j = corner[i] && side < 0 ? i : i + 1, k = corner[i] && side > 0 ? i : i - 1;
    const a = p[((closed ? (k + n) % n : clamp(k, 0, n - 1)))], b = p[((closed ? (j + n) % n : clamp(j, 0, n - 1)))];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  };
  let d = `M${r2(p[anchors[0]][0])} ${r2(p[anchors[0]][1])}`;
  const segs = closed ? anchors.length : anchors.length - 1;
  for (let s = 0; s < segs; s++) {
    const i = anchors[s], j = anchors[(s + 1) % anchors.length];
    const a = p[i], b = p[j];
    const chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ta = tangent(i, 1), tb = tangent(j, -1);
    const k = chord / 3;
    let ca: P2 = [a[0] + ta[0] * k, a[1] + ta[1] * k], cb: P2 = [b[0] - tb[0] * k, b[1] - tb[1] * k];
    if (chord > 1e-9) {
      // The curve stays as close to the chord as the line it follows: a long, nearly straight run (a
      // thin arm's side) whose end tangents already turn into the next bend would bow out of it.
      const ux = (b[0] - a[0]) / chord, uy = (b[1] - a[1]) / chord;
      const len = ((j - i) % n + n) % n;
      let dev = 0;
      for (let s = 1; s < len; s++) {
        const q = p[(i + s) % n];
        dev = Math.max(dev, Math.abs((q[0] - a[0]) * uy - (q[1] - a[1]) * ux));
      }
      const lim = dev * 1.4 + sp * 0.1;
      const clampAt = (o: P2, c: P2): P2 => {
        const along = (c[0] - o[0]) * ux + (c[1] - o[1]) * uy, off = (c[0] - o[0]) * uy - (c[1] - o[1]) * ux;
        if (Math.abs(off) <= lim) return c;
        const o2 = Math.sign(off) * lim;
        return [o[0] + ux * along + uy * o2, o[1] + uy * along - ux * o2];
      };
      ca = clampAt(a, ca);
      cb = clampAt(b, cb);
    }
    d += ` C${r2(ca[0])} ${r2(ca[1])} ${r2(cb[0])} ${r2(cb[1])} ${r2(b[0])} ${r2(b[1])}`;
  }
  return closed ? d + " Z" : d;
}

/** A smooth closed path through a polygon (quadratic curves between edge midpoints). */
export function smoothPath(pts: P2[]): string {
  const n = pts.length;
  const mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const m0 = mid(pts[n - 1], pts[0]);
  let d = `M${r2(m0[0])} ${r2(m0[1])}`;
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    d += ` Q${r2(pts[i][0])} ${r2(pts[i][1])} ${r2(m[0])} ${r2(m[1])}`;
  }
  return d + " Z";
}

/** Outline path of a field on a grid (model units), small specks dropped: clean curves (`curvePath`). */
export function fieldPath(val: ArrayLike<number>, g: Grid, minArea = 3, cross?: Crossing): string {
  return contours(val, g.w, g.h, cross)
    .filter((l) => Math.abs(area(l)) >= minArea)
    .map((l) => curvePath(l.map(([i, j]) => [g.x0 + i * g.step, g.y0 + j * g.step] as P2), g.step, true))
    .filter(Boolean)
    .join(" ");
}

