/**
 * A shape kept over what a drawing shows in one colour: up to the drawing's lines, and off what is
 * painted in front. A path, not a mask: every renderer and every export draws it, and nothing is
 * defined anew in each frame's document.
 */
import { type Grid, type P2, fieldPath } from "./field";
import { type CubicPath, parsePath } from "./paths";

/** A painted path: a fill, a line, or both. */
export interface Painted {
  path: CubicPath;
  /** Its fill: what the shape is kept over (`own`), what hides it (`other`), or none. */
  fill?: "own" | "other";
  /** The width of its line (0: none). */
  line: number;
}

type Box = [number, number, number, number];

/** A path's outlines as polygons (each curve in `n` pieces), those that come within a box. */
function polygons(path: CubicPath, box?: Box, n = 4): { points: P2[]; closed: boolean }[] {
  return path.flatMap(({ start, segments, closed }) => {
    if (box) {
      const b: Box = [start[0], start[1], start[0], start[1]];
      for (const s of segments) {
        for (const [x, y] of s) {
          b[0] = Math.min(b[0], x);
          b[1] = Math.min(b[1], y);
          b[2] = Math.max(b[2], x);
          b[3] = Math.max(b[3], y);
        }
      }
      if (b[0] > box[2] || b[1] > box[3] || b[2] < box[0] || b[3] < box[1]) return [];
    }
    const out: P2[] = [[start[0], start[1]]];
    let p = start;
    for (const [a, b, c] of segments) {
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
        out.push([w0 * p[0] + w1 * a[0] + w2 * b[0] + w3 * c[0], w0 * p[1] + w1 * a[1] + w2 * b[1] + w3 * c[1]]);
      }
      p = c;
    }
    return [{ points: out, closed }];
  });
}

/**
 * The distance to outlines at each point of a grid (never past `reach`): to the shape they fill,
 * negative inside (even-odd), or with `line` to the lines themselves. Each edge writes only the
 * points near it.
 */
function distances(polys: { points: P2[]; closed: boolean }[], line: boolean, g: Grid, reach: number): Float32Array {
  const { x0, y0, step, w, h } = g, out = new Float32Array(w * h).fill(reach * reach), rows: number[][] | undefined = line ? undefined : Array.from({ length: h }, () => []);
  for (const { points: q, closed } of polys) {
    const open = line && !closed;
    for (let i = open ? 1 : 0, j = open ? 0 : q.length - 1; i < q.length; j = i++) {
      const [ax, ay] = q[j], [bx, by] = q[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
      // (Where the edge crosses each row of the grid: inside is between an odd crossing and the next.)
      if (rows && ay !== by) {
        const top = Math.max(0, Math.ceil((Math.min(ay, by) - y0) / step)), end = Math.min(h - 1, Math.ceil((Math.max(ay, by) - y0) / step) - 1);
        for (let r = top; r <= end; r++) rows[r].push(ax + (dx * (y0 + r * step - ay)) / dy);
      }
      const r0 = Math.max(0, Math.ceil((Math.min(ay, by) - reach - y0) / step)), r1 = Math.min(h - 1, Math.floor((Math.max(ay, by) + reach - y0) / step));
      const c0 = Math.max(0, Math.ceil((Math.min(ax, bx) - reach - x0) / step)), c1 = Math.min(w - 1, Math.floor((Math.max(ax, bx) + reach - x0) / step));
      for (let r = r0; r <= r1; r++) {
        const y = y0 + r * step - ay;
        for (let c = c0; c <= c1; c++) {
          const x = x0 + c * step - ax, t = Math.max(0, Math.min(1, (x * dx + y * dy) / l)), ex = x - t * dx, ey = y - t * dy, d = ex * ex + ey * ey;
          if (d < out[r * w + c]) out[r * w + c] = d;
        }
      }
    }
  }
  for (let r = 0; r < h; r++) {
    const cross = rows?.[r].sort((a, b) => a - b) ?? [];
    for (let c = 0, k = 0; c < w; c++) {
      while (k < cross.length && cross[k] <= x0 + c * step) k++;
      const d = Math.sqrt(out[r * w + c]);
      out[r * w + c] = k & 1 ? -d : d;
    }
  }
  return out;
}

/** How finely the shape is traced: cells across its longer side. */
const CELLS = 40;

/**
 * The part of the shape `d` over what `painted` (in paint order) shows of its `own` fills: off the
 * other fills painted after them and off the lines, whose width is kept. Empty when nothing of them
 * shows there.
 */
export function shapeOver(d: string, painted: Painted[]): string {
  if (!d) return "";
  const shape = polygons(parsePath(d)), box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { points } of shape) {
    for (const [x, y] of points) {
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
  }
  const step = Math.max(box[2] - box[0], box[3] - box[1]) / CELLS, reach = 3 * step;
  const g: Grid = { x0: box[0] - 1.5 * step, y0: box[1] - 1.5 * step, step, w: Math.ceil((box[2] - box[0]) / step) + 4, h: Math.ceil((box[3] - box[1]) / step) + 4 };
  const all: Box = [g.x0, g.y0, g.x0 + g.w * step, g.y0 + g.h * step];
  const layers = painted.flatMap((p) => {
    const half = p.line / 2, r = reach + half, polys = polygons(p.path, [all[0] - r, all[1] - r, all[2] + r, all[3] + r]);
    if (!polys.length || (!p.fill && !half)) return [];
    return [{ own: p.fill === "own", fill: p.fill && distances(polys, false, g, reach), line: half ? distances(polys, true, g, r) : undefined, half }];
  });
  if (!layers.some((l) => l.own)) return "";
  const edge = distances(shape, false, g, reach), val = new Float32Array(g.w * g.h);
  let some = false;
  for (let i = 0; i < val.length; i++) {
    // How far the point is from showing an own fill, as the layers are painted (negative: it does).
    let shown = reach;
    if (edge[i] < 2 * step) {
      for (const l of layers) {
        if (l.fill) shown = l.own ? Math.min(shown, l.fill[i]) : Math.max(shown, -l.fill[i]);
        if (l.line) shown = Math.max(shown, Math.min(reach, l.half - l.line[i]));
      }
    }
    val[i] = Math.max(edge[i], shown);
    some ||= val[i] < 0;
  }
  return some ? fieldPath(val, g) : "";
}
