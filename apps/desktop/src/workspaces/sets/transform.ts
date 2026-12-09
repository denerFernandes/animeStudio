import { type Bounds, type Mat, apply, fromTRS, invert, multiply, svgBounds } from "@anime-studio/core";

/**
 * Transform maths of the set editor (pure, no React, no DOM), written to be lifted into `src/ui`
 * for any stage that moves, scales and rotates placed items:
 *
 * - {@link Placement}: an item's `x`, `y`, `rotation`, `scale` as the engine reads them
 *   (`fromTRS(x, y, rotation, sx, sy)`: translate · rotate · scale);
 * - {@link viewFor}: the engine's camera view for a depth (`parallax`), as `viewMatrix` computes it;
 * - {@link moveBy}, {@link scaleBy}, {@link rotateTo}: the new placement for a drag, a scale
 *   handle, a rotation handle (keeping the right point still);
 * - {@link snapMove}: snapping a moving box to lines, with the guides to draw.
 *
 * "View space" is the frame's coordinate space (scene units of the output picture).
 */

export interface Placement {
  x: number;
  y: number;
  rotation: number;
  sx: number;
  sy: number;
}

export interface Placed {
  x?: number;
  y?: number;
  rotation?: number;
  scale?: number | [number, number];
  parallax?: number;
}

export function placementOf(item: Placed): Placement {
  const s = item.scale ?? 1;
  const [sx, sy] = Array.isArray(s) ? s : [s, s];
  return { x: item.x ?? 0, y: item.y ?? 0, rotation: item.rotation ?? 0, sx, sy };
}

const round = (v: number, d = 2) => {
  const f = 10 ** d;
  return Math.round(v * f) / f;
};

/** The document fields for a placement (scale a number when uniform; rounded for clean JSON). */
export function placementFields(p: Placement): { x: number; y: number; rotation: number | undefined; scale: number | [number, number] | undefined } {
  const sx = round(p.sx, 4);
  const sy = round(p.sy, 4);
  const rotation = round(((((p.rotation + 180) % 360) + 360) % 360) - 180, 2);
  return {
    x: round(p.x),
    y: round(p.y),
    rotation: rotation === 0 ? undefined : rotation,
    scale: sx === sy ? (sx === 1 ? undefined : sx) : [sx, sy],
  };
}

export const placementMatrix = (p: Placement): Mat => fromTRS(p.x, p.y, p.rotation, p.sx, p.sy);

/** A camera as the engine's `viewMatrix` reads it (without dolly, handheld or shake). */
export interface ViewCamera {
  x: number;
  y: number;
  zoom: number;
  rotation?: number;
}

/** The view matrix of a depth: scene → frame for an item with this `parallax` (the engine's `viewMatrix`). */
export function viewFor(width: number, height: number, cam: ViewCamera, parallax = 1): Mat {
  const cx = width / 2 + (cam.x - width / 2) * parallax;
  const cy = height / 2 + (cam.y - height / 2) * parallax;
  const zoom = Math.pow(cam.zoom, parallax);
  return multiply(fromTRS(width / 2, height / 2, parallax > 0 ? (cam.rotation ?? 0) : 0, zoom, zoom), fromTRS(-cx, -cy, 0));
}

/** The default camera: the frame as drawn (view = identity at every depth). */
export const restCamera = (width: number, height: number): ViewCamera => ({ x: width / 2, y: height / 2, zoom: 1 });

/** An item's matrix: its art → view space. */
export const itemMatrix = (view: Mat, p: Placement): Mat => multiply(view, placementMatrix(p));

/**
 * The box an item's art covers, in the art's own coordinates: shapes measured by the engine's
 * `svgBounds`, plus `<image>` elements (which it does not measure). Undefined when nothing is drawn.
 */
export function artBounds(art: string): Bounds | undefined {
  // Images measured as rects of their size (filled, so svgBounds counts them).
  const asRects = art.replace(/<image\b/gi, '<rect fill="#000"');
  return svgBounds(asRects);
}

export type Quad = [[number, number], [number, number], [number, number], [number, number]];

/** The four corners (nw, ne, se, sw) of a local box through a matrix. */
export function quadOf(m: Mat, b: Bounds): Quad {
  return [apply(m, [b[0], b[1]]), apply(m, [b[2], b[1]]), apply(m, [b[2], b[3]]), apply(m, [b[0], b[3]])];
}

/** The axis-aligned box of points. */
export function boxOf(points: [number, number][]): Bounds {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export function pointInQuad(q: Quad, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const [xi, yi] = q[i];
    const [xj, yj] = q[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const boxesIntersect = (a: Bounds, b: Bounds): boolean => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

/** The linear part of a matrix's inverse applied to a vector (a view-space move → the item's parent space). */
function unview(view: Mat, d: [number, number]): [number, number] {
  const inv = invert(view);
  return [inv[0] * d[0] + inv[2] * d[1], inv[1] * d[0] + inv[3] * d[1]];
}

/** The placement moved by a view-space delta (the cursor's move). */
export function moveBy(p: Placement, view: Mat, delta: [number, number]): Placement {
  const d = unview(view, delta);
  return { ...p, x: p.x + d[0], y: p.y + d[1] };
}

/** The placement translated so that the local point `c` lands where it was under `before`. */
function keepStill(before: Placement, after: Placement, c: [number, number]): Placement {
  const was = apply(placementMatrix(before), c);
  const now = apply(placementMatrix(after), c);
  return { ...after, x: after.x + was[0] - now[0], y: after.y + was[1] - now[1] };
}

/** Scale handles: corners and edge midpoints of the art's box. */
export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/** A handle's point on a local box, and which axes it scales. */
export function handlePoint(b: Bounds, h: Handle): { at: [number, number]; ax: boolean; ay: boolean } {
  const cx = (b[0] + b[2]) / 2;
  const cy = (b[1] + b[3]) / 2;
  const x = h.includes("w") ? b[0] : h.includes("e") ? b[2] : cx;
  const y = h.includes("n") ? b[1] : h.includes("s") ? b[3] : cy;
  return { at: [x, y], ax: h.includes("w") || h.includes("e"), ay: h.includes("n") || h.includes("s") };
}

const opposite: Record<Handle, Handle> = { nw: "se", n: "s", ne: "sw", e: "w", se: "nw", s: "n", sw: "ne", w: "e" };

/**
 * The placement for a scale handle dragged to a view-space point. `b` is the art's local box,
 * `p0` the placement when the drag started. Corners scale uniformly unless `free`; edges scale
 * their axis. The opposite handle stays still, or the box's centre with `fromCenter`.
 */
export function scaleBy(p0: Placement, view: Mat, b: Bounds, h: Handle, cursor: [number, number], o: { free?: boolean; fromCenter?: boolean } = {}): Placement {
  const { at, ax, ay } = handlePoint(b, h);
  const anchor: [number, number] = o.fromCenter ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : handlePoint(b, opposite[h]).at;
  // The cursor in the art's local space as placed at the start.
  const local = apply(invert(itemMatrix(view, p0)), cursor);
  const hx = at[0] - anchor[0];
  const hy = at[1] - anchor[1];
  const lx = local[0] - anchor[0];
  const ly = local[1] - anchor[1];
  const MIN = 0.01;
  const guard = (f: number) => (Math.abs(f) < MIN ? (f < 0 ? -MIN : MIN) : f);
  let fx = 1;
  let fy = 1;
  if (ax && ay && !o.free) {
    // Uniform: the cursor projected on the anchor → handle diagonal.
    const len2 = hx * hx + hy * hy;
    const f = len2 > 1e-9 ? (lx * hx + ly * hy) / len2 : 1;
    fx = fy = guard(f);
  } else {
    if (ax && Math.abs(hx) > 1e-9) fx = guard(lx / hx);
    if (ay && Math.abs(hy) > 1e-9) fy = guard(ly / hy);
  }
  const next = { ...p0, sx: p0.sx * fx, sy: p0.sy * fy };
  return keepStill(p0, next, anchor);
}

/** Degrees of the vector from `c` to `p` (y down: clockwise). */
export const angleOf = (c: [number, number], p: [number, number]): number => (Math.atan2(p[1] - c[1], p[0] - c[0]) * 180) / Math.PI;

/**
 * The placement turned by `delta` degrees about the local point `pivot` (the art box's centre),
 * which stays still. `snap` rounds the resulting rotation to multiples of it.
 */
export function rotateTo(p0: Placement, pivot: [number, number], delta: number, snap?: number): Placement {
  let r = p0.rotation + delta;
  if (snap) r = Math.round(r / snap) * snap;
  return keepStill(p0, { ...p0, rotation: r }, pivot);
}

// ------------------------------------------------------------------------------------- snapping

/** A line to snap to: vertical (`x`) or horizontal (`y`), in view space. */
export interface SnapLine {
  axis: "x" | "y";
  at: number;
  /** What it is (shown with the guide): "frame", "centre", "ground", an item id. */
  label?: string;
}

/** A guide to draw: the line and the span it covers. */
export interface Guide {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
  label?: string;
}

/** The frame's edges and centre lines, and the ground. */
export function frameLines(width: number, height: number, ground?: number): SnapLine[] {
  const out: SnapLine[] = [
    { axis: "x", at: 0, label: "frame" },
    { axis: "x", at: width / 2, label: "centre" },
    { axis: "x", at: width, label: "frame" },
    { axis: "y", at: 0, label: "frame" },
    { axis: "y", at: height / 2, label: "centre" },
    { axis: "y", at: height, label: "frame" },
  ];
  if (ground !== undefined) out.push({ axis: "y", at: ground, label: "ground" });
  return out;
}

/** An item's box edges and centre as lines (other items to snap to). */
export function boxLines(b: Bounds, label?: string): SnapLine[] {
  return [
    { axis: "x", at: b[0], label },
    { axis: "x", at: (b[0] + b[2]) / 2, label },
    { axis: "x", at: b[2], label },
    { axis: "y", at: b[1], label },
    { axis: "y", at: (b[1] + b[3]) / 2, label },
    { axis: "y", at: b[3], label },
  ];
}

/**
 * Snaps a box being moved by `delta` (view space): on each axis, the box's nearest edge or centre
 * within `threshold` of a line moves onto it. Returns the corrected delta and the guides to draw.
 */
export function snapMove(box: Bounds, delta: [number, number], lines: SnapLine[], threshold: number): { delta: [number, number]; guides: Guide[] } {
  const moved: Bounds = [box[0] + delta[0], box[1] + delta[1], box[2] + delta[0], box[3] + delta[1]];
  const out: [number, number] = [delta[0], delta[1]];
  const guides: Guide[] = [];
  for (const axis of ["x", "y"] as const) {
    const i = axis === "x" ? 0 : 1;
    const lo = moved[i];
    const hi = moved[i + 2];
    const sources = [lo, (lo + hi) / 2, hi];
    let best: { d: number; line: SnapLine } | null = null;
    for (const line of lines) {
      if (line.axis !== axis) continue;
      for (const s of sources) {
        const d = line.at - s;
        if (Math.abs(d) <= threshold && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, line };
      }
    }
    if (best) {
      out[i] += best.d;
      const j = 1 - i;
      const final: Bounds = [box[0] + out[0], box[1] + out[1], box[2] + out[0], box[3] + out[1]];
      guides.push({ axis, at: best.line.at, from: final[j], to: final[j + 2], label: best.line.label });
    }
  }
  return { delta: out, guides };
}

/** A value snapped to the nearest of `targets` within `threshold` (or itself). */
export function snapValue(v: number, targets: number[], threshold: number): { value: number; target: number | null } {
  let best: number | null = null;
  for (const t of targets) if (Math.abs(t - v) <= threshold && (best === null || Math.abs(t - v) < Math.abs(best - v))) best = t;
  return { value: best ?? v, target: best };
}
