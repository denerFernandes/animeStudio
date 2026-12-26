/**
 * Deformers: warps applied to the drawings of whole parts (any SVG art, every shape in it).
 *
 * A deformer's geometry is given in setup space and follows a bone. Each frame it becomes a map of
 * character space onto itself; a part's drawing is deformed by mapping the points of its paths
 * (every shape converted to absolute cubic Béziers, long segments split first) through it and
 * writing the path data back, so the result is plain SVG that draws the same in resvg and browsers.
 * At rest a deformer is the identity and the drawing is left untouched, byte for byte.
 *
 * Types: `lattice` (a free-form deformation grid, Bernstein or bilinear), `bend` (an axis curled
 * into an arc), `bulge` (swell / pinch), `squash` (volume-keeping stretch with taper) and `curve`
 * (the art carried along a spline through moving points).
 */
import type { DeformerDef, ToonDoc } from "./format/schema";
import { type Mat, type Vec2, DEG, apply, clamp, identity, invert, multiply } from "./math";
import { type CubicPath, parsePath, pathPoints, pathToString, sampleCenterline, withPoints } from "./paths";
import type { RenderNode } from "./render";
import type { RigBone } from "./rig";

// ---------------------------------------------------------------------------
// Compiled deformers
// ---------------------------------------------------------------------------

interface RigDeformerBase {
  id: string;
  index: number;
  /** Indices of the parts it deforms. */
  parts: number[];
  /** The bone its frame follows. */
  bone: number;
  /** Channel slot names (`mix`, `angle`, `points.3.x`, …); slot 0 is always `mix`. */
  channels: string[];
  /** Rest value of each slot. */
  defaults: number[];
  /** Longest segment (setup units) left unsplit before deforming. */
  subdivide: number;
}

export type RigDeformer =
  | (RigDeformerBase & {
      type: "lattice";
      box: [number, number, number, number];
      cols: number;
      rows: number;
      interpolation: "bezier" | "linear";
      /** Rest control points (setup space), row-major. */
      rest: Vec2[];
      /** Bone of each control point (-1: the deformer's bone). */
      bind: number[];
    })
  | (RigDeformerBase & { type: "bend"; from: Vec2; to: Vec2 })
  | (RigDeformerBase & { type: "bulge"; center: Vec2; radius: number })
  | (RigDeformerBase & { type: "squash"; from: Vec2; to: Vec2 })
  | (RigDeformerBase & {
      type: "curve";
      /** Rest spine points (setup space). */
      rest: Vec2[];
      /** Bone of each spine point (-1: the deformer's bone). */
      bind: number[];
      /** The rest spine sampled into a polyline. */
      restLine: Vec2[];
    });

/** Spine samples per span between two curve points. */
const CURVE_SAMPLES = 16;

/** Compiles a document's deformers (throws `Error` with a message; the rig wraps it with a path). */
export function compileDeformers(
  doc: Pick<ToonDoc, "deformers">,
  ctx: { boneRef: (id: string, path: string) => number; partRef: (id: string, path: string) => number; fail: (msg: string, path: string) => never },
): RigDeformer[] {
  const seen = new Set<string>();
  return (doc.deformers ?? []).map((def: DeformerDef, index): RigDeformer => {
    const path = `deformers[${index}] (${def.id})`;
    if (seen.has(def.id)) ctx.fail(`duplicate deformer id "${def.id}"`, path);
    seen.add(def.id);
    const base = {
      id: def.id,
      index,
      parts: def.parts.map((p) => ctx.partRef(p, path)),
      bone: ctx.boneRef(def.bone, path),
      channels: ["mix"],
      defaults: [def.mix ?? 1],
    };
    const len = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    switch (def.type) {
      case "lattice": {
        const { cols, rows, box } = def;
        const rest: Vec2[] = [];
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) rest.push([box[0] + (box[2] * i) / (cols - 1), box[1] + (box[3] * j) / (rows - 1)]);
        const bind = rest.map(() => -1);
        for (const [k, bone] of Object.entries(def.bind ?? {})) {
          const n = Number(k);
          if (!Number.isInteger(n) || n < 0 || n >= rest.length) ctx.fail(`bind: point "${k}" is not a control point index (0..${rest.length - 1}, row-major)`, path);
          bind[n] = ctx.boneRef(bone, `${path}.bind.${k}`);
        }
        rest.forEach((_, k) => base.channels.push(`points.${k}.x`, `points.${k}.y`));
        return {
          ...base,
          defaults: [...base.defaults, ...rest.flatMap(() => [0, 0])],
          type: "lattice",
          box: box as [number, number, number, number],
          cols,
          rows,
          interpolation: def.interpolation ?? "bezier",
          rest,
          bind,
          subdivide: def.subdivide ?? Math.min(box[2] / (cols - 1), box[3] / (rows - 1)) / 3,
        };
      }
      case "bend": {
        const l = len(def.from, def.to);
        if (l < 1e-6) ctx.fail("bend: from and to must differ", path);
        return { ...base, channels: [...base.channels, "angle"], defaults: [...base.defaults, def.angle ?? 0], type: "bend", from: def.from, to: def.to, subdivide: def.subdivide ?? l / 10 };
      }
      case "bulge":
        return { ...base, channels: [...base.channels, "amount"], defaults: [...base.defaults, def.amount ?? 0], type: "bulge", center: def.center, radius: def.radius, subdivide: def.subdivide ?? def.radius / 4 };
      case "squash": {
        const l = len(def.from, def.to);
        if (l < 1e-6) ctx.fail("squash: from and to must differ", path);
        return {
          ...base,
          channels: [...base.channels, "amount", "taper"],
          defaults: [...base.defaults, def.amount ?? 0, def.taper ?? 0],
          type: "squash",
          from: def.from,
          to: def.to,
          subdivide: def.subdivide ?? l / 6,
        };
      }
      case "curve": {
        const rest = def.points.map((p) => p.at as Vec2);
        const bind = def.points.map((p, k) => (p.bone === undefined ? -1 : ctx.boneRef(p.bone, `${path}.points[${k}]`)));
        const restLine = sampleCenterline(rest, 1, CURVE_SAMPLES);
        let total = 0;
        for (let k = 1; k < restLine.length; k++) total += len(restLine[k - 1], restLine[k]);
        if (total < 1e-6) ctx.fail("curve: the points must not all coincide", path);
        rest.forEach((_, k) => base.channels.push(`points.${k}.x`, `points.${k}.y`));
        return {
          ...base,
          defaults: [...base.defaults, ...rest.flatMap(() => [0, 0])],
          type: "curve",
          rest,
          bind,
          restLine,
          subdivide: def.subdivide ?? total / (4 * (rest.length - 1)) / 2,
        };
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Per-frame evaluation
// ---------------------------------------------------------------------------

/** A deformer posed for one frame: a map of character space onto itself. */
export interface DeformerFrame {
  deformer: RigDeformer;
  /** True when the map is the identity (nothing to do). */
  identity: boolean;
  /** Maps a character-space point (the mix applied). */
  map: (p: Vec2) => Vec2;
}

const near = (a: Mat, b: Mat) => {
  for (let k = 0; k < 6; k++) if (Math.abs(a[k] - b[k]) > 1e-9) return false;
  return true;
};

/** Bernstein basis of degree n at u (n + 1 values). */
function bernstein(n: number, u: number, out: Float64Array): void {
  out[0] = 1;
  const v = 1 - u;
  for (let j = 1; j <= n; j++) {
    let saved = 0;
    for (let k = 0; k < j; k++) {
      const tmp = out[k];
      out[k] = saved + v * tmp;
      saved = u * tmp;
    }
    out[j] = saved;
  }
}

/** The map from setup space to character space of a bone in the current pose. */
const boneMap = (bones: RigBone[], world: Mat[], b: number): Mat => multiply(world[b], bones[b].setupWorldInv);

/** An orthonormal axis frame at `from` pointing at `to`: [matrix to setup space, length]. */
function axisFrame(from: Vec2, to: Vec2): [Mat, number] {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const l = Math.hypot(dx, dy);
  const ux = dx / l, uy = dy / l;
  return [[ux, uy, -uy, ux, from[0], from[1]], l];
}

/**
 * Poses a deformer for a frame: `values` are its channel slots (`PoseState.deform[index]`), `world`
 * the bones' world matrices.
 */
export function poseDeformer(d: RigDeformer, bones: RigBone[], world: Mat[], values: ArrayLike<number>): DeformerFrame {
  const mix = clamp(values[0] ?? 1, 0, 1);
  const D = boneMap(bones, world, d.bone);
  const off = (k: number): Vec2 => [values[1 + 2 * k] ?? 0, values[2 + 2 * k] ?? 0];
  const idFrame: DeformerFrame = { deformer: d, identity: true, map: (p) => p };
  if (mix <= 0) return idFrame;
  const withMix = (fn: (p: Vec2) => Vec2): DeformerFrame => ({
    deformer: d,
    identity: false,
    map: mix >= 1 ? fn : (p) => {
      const q = fn(p);
      return [p[0] + (q[0] - p[0]) * mix, p[1] + (q[1] - p[1]) * mix];
    },
  });

  switch (d.type) {
    case "lattice": {
      const n = d.rest.length;
      const C = new Float64Array(2 * n);
      let moved = false;
      for (let k = 0; k < n; k++) {
        const o = off(k);
        if (o[0] !== 0 || o[1] !== 0) moved = true;
        const M = d.bind[k] >= 0 ? boneMap(bones, world, d.bind[k]) : D;
        if (M !== D && !near(M, D)) moved = true;
        const q = apply(M, [d.rest[k][0] + o[0], d.rest[k][1] + o[1]]);
        C[2 * k] = q[0];
        C[2 * k + 1] = q[1];
      }
      if (!moved) return idFrame;
      const Dinv = invert(D);
      const { cols, rows, box } = d;
      const bu = new Float64Array(cols), bv = new Float64Array(rows);
      return withMix((p) => {
        const r = apply(Dinv, p);
        const u = (r[0] - box[0]) / box[2], v = (r[1] - box[1]) / box[3];
        const uc = clamp(u, 0, 1), vc = clamp(v, 0, 1);
        let x = 0, y = 0;
        if (d.interpolation === "bezier") {
          bernstein(cols - 1, uc, bu);
          bernstein(rows - 1, vc, bv);
          for (let j = 0; j < rows; j++) {
            const wj = bv[j];
            if (wj === 0) continue;
            for (let i = 0; i < cols; i++) {
              const w = wj * bu[i];
              const k = 2 * (j * cols + i);
              x += w * C[k];
              y += w * C[k + 1];
            }
          }
        } else {
          const gu = uc * (cols - 1), gv = vc * (rows - 1);
          const i0 = Math.min(cols - 2, Math.floor(gu)), j0 = Math.min(rows - 2, Math.floor(gv));
          const fu = gu - i0, fv = gv - j0;
          const k00 = 2 * (j0 * cols + i0), k10 = k00 + 2, k01 = k00 + 2 * cols, k11 = k01 + 2;
          const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
          x = w00 * C[k00] + w10 * C[k10] + w01 * C[k01] + w11 * C[k11];
          y = w00 * C[k00 + 1] + w10 * C[k10 + 1] + w01 * C[k01 + 1] + w11 * C[k11 + 1];
        }
        // Outside the box: carried with the nearest point of its edge.
        const ex = (u - uc) * box[2], ey = (v - vc) * box[3];
        if (ex !== 0 || ey !== 0) {
          x += D[0] * ex + D[2] * ey;
          y += D[1] * ex + D[3] * ey;
        }
        return [x, y];
      });
    }
    case "bend": {
      const theta = (values[1] ?? 0) * DEG;
      if (Math.abs(theta) < 1e-9) return idFrame;
      const [F, L] = axisFrame(d.from, d.to);
      const A = multiply(D, F), Ainv = invert(A);
      const R = L / theta;
      return withMix((p) => {
        const [s, dd] = apply(Ainv, p);
        if (s <= 0) return p;
        const phi = (theta * Math.min(s, L)) / L;
        const sn = Math.sin(phi), cs = Math.cos(phi);
        let x = (R - dd) * sn, y = R - (R - dd) * cs;
        if (s > L) {
          x += (s - L) * cs;
          y += (s - L) * sn;
        }
        return apply(A, [x, y]);
      });
    }
    case "bulge": {
      const a = clamp(values[1] ?? 0, -0.95, 1.2);
      if (a === 0) return idFrame;
      const Dinv = invert(D);
      const [cx, cy] = d.center, R = d.radius;
      return withMix((p) => {
        const r = apply(Dinv, p);
        const dx = r[0] - cx, dy = r[1] - cy;
        const q = (dx * dx + dy * dy) / (R * R);
        if (q >= 1) return p;
        const k = 1 + a * (1 - q) * (1 - q);
        return apply(D, [cx + dx * k, cy + dy * k]);
      });
    }
    case "squash": {
      const a = Math.max(-0.9, values[1] ?? 0), taper = values[2] ?? 0;
      if (a === 0 && taper === 0) return idFrame;
      const [F, L] = axisFrame(d.from, d.to);
      const A = multiply(D, F), Ainv = invert(A);
      const along = 1 + a;
      return withMix((p) => {
        const [s, dd] = apply(Ainv, p);
        const sc = clamp(s, 0, L);
        const across = (1 + (taper * sc) / L) / along;
        const s2 = s < 0 ? s : s <= L ? s * along : L * along + (s - L);
        return apply(A, [s2, dd * across]);
      });
    }
    case "curve": {
      const n = d.rest.length;
      const Dinv = invert(D);
      let moved = false;
      // The posed spine in the deformer's rest frame (so a mirrored or scaled bone keeps its sides).
      const posed: Vec2[] = d.rest.map((q, k) => {
        const o = off(k);
        if (o[0] !== 0 || o[1] !== 0) moved = true;
        const M = d.bind[k] >= 0 ? boneMap(bones, world, d.bind[k]) : D;
        if (M !== D && !near(M, D)) moved = true;
        return M === D ? [q[0] + o[0], q[1] + o[1]] : apply(Dinv, apply(M, [q[0] + o[0], q[1] + o[1]]));
      });
      if (!moved || n < 2) return idFrame;
      const line = sampleCenterline(posed, 1, CURVE_SAMPLES);
      const rest = d.restLine;
      const segs = rest.length - 1;
      return withMix((p) => {
        const r = apply(Dinv, p);
        // The nearest rest segment, then the point's place along and across it.
        let best = 0, bestD = Infinity;
        for (let k = 0; k < segs; k++) {
          const ax = rest[k][0], ay = rest[k][1];
          const ex = rest[k + 1][0] - ax, ey = rest[k + 1][1] - ay;
          const l2 = ex * ex + ey * ey || 1e-12;
          const t = clamp(((r[0] - ax) * ex + (r[1] - ay) * ey) / l2, 0, 1);
          const qx = ax + ex * t - r[0], qy = ay + ey * t - r[1];
          const dd = qx * qx + qy * qy;
          if (dd < bestD) {
            bestD = dd;
            best = k;
          }
        }
        const a0 = rest[best], a1 = rest[best + 1];
        const ex = a1[0] - a0[0], ey = a1[1] - a0[1];
        const el = Math.hypot(ex, ey) || 1e-12;
        const t = ((r[0] - a0[0]) * ex + (r[1] - a0[1]) * ey) / (el * el);
        const across = (ex * (r[1] - a0[1]) - ey * (r[0] - a0[0])) / el;
        const b0 = line[best], b1 = line[best + 1];
        const fx = b1[0] - b0[0], fy = b1[1] - b0[1];
        const fl = Math.hypot(fx, fy) || 1e-12;
        return apply(D, [b0[0] + fx * t - (fy / fl) * across, b0[1] + fy * t + (fx / fl) * across]);
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Geometry: shapes → cubic paths, subdivision
// ---------------------------------------------------------------------------

/** Parses an SVG `transform` attribute into a matrix (identity when empty or unparsable). */
export function parseTransform(s: string | undefined): Mat {
  let m = identity();
  if (!s) return m;
  for (const call of s.matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const a = call[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (a.some((v) => !Number.isFinite(v))) continue;
    let t: Mat;
    switch (call[1]) {
      case "matrix":
        if (a.length < 6) continue;
        t = [a[0], a[1], a[2], a[3], a[4], a[5]];
        break;
      case "translate":
        t = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0];
        break;
      case "scale":
        t = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0];
        break;
      case "rotate": {
        const r = (a[0] ?? 0) * DEG, c = Math.cos(r), sn = Math.sin(r);
        t = [c, sn, -sn, c, 0, 0];
        if (a.length >= 3) t = multiply(multiply([1, 0, 0, 1, a[1], a[2]], t), [1, 0, 0, 1, -a[1], -a[2]]);
        break;
      }
      case "skewX":
        t = [1, 0, Math.tan((a[0] ?? 0) * DEG), 1, 0, 0];
        break;
      default:
        t = [1, Math.tan((a[0] ?? 0) * DEG), 0, 1, 0, 0];
    }
    m = multiply(m, t);
  }
  return m;
}

const K = 0.5522847498307936;

/** Path data for an ellipse (four cubic arcs, clockwise from the right). */
function ellipseD(cx: number, cy: number, rx: number, ry: number): string {
  const kx = rx * K, ky = ry * K;
  return (
    `M${cx + rx} ${cy}` +
    `C${cx + rx} ${cy + ky} ${cx + kx} ${cy + ry} ${cx} ${cy + ry}` +
    `C${cx - kx} ${cy + ry} ${cx - rx} ${cy + ky} ${cx - rx} ${cy}` +
    `C${cx - rx} ${cy - ky} ${cx - kx} ${cy - ry} ${cx} ${cy - ry}` +
    `C${cx + kx} ${cy - ry} ${cx + rx} ${cy - ky} ${cx + rx} ${cy}Z`
  );
}

/** Path data for a rectangle, rounded by rx / ry. */
function rectD(x: number, y: number, w: number, h: number, rx: number, ry: number): string {
  if (rx <= 0 || ry <= 0) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
  rx = Math.min(rx, w / 2);
  ry = Math.min(ry, h / 2);
  const kx = rx * (1 - K), ky = ry * (1 - K);
  return (
    `M${x + rx} ${y}H${x + w - rx}C${x + w - kx} ${y} ${x + w} ${y + ky} ${x + w} ${y + ry}` +
    `V${y + h - ry}C${x + w} ${y + h - ky} ${x + w - kx} ${y + h} ${x + w - rx} ${y + h}` +
    `H${x + rx}C${x + kx} ${y + h} ${x} ${y + h - ky} ${x} ${y + h - ry}` +
    `V${y + ry}C${x} ${y + ky} ${x + kx} ${y} ${x + rx} ${y}Z`
  );
}

/** Geometry attributes each shape element is described by (dropped once it is a path). */
const GEOMETRY: Record<string, string[]> = {
  path: ["d"],
  rect: ["x", "y", "width", "height", "rx", "ry"],
  circle: ["cx", "cy", "r"],
  ellipse: ["cx", "cy", "rx", "ry"],
  line: ["x1", "y1", "x2", "y2"],
  polyline: ["points"],
  polygon: ["points"],
};

/**
 * The path data of a shape element from its attributes, or undefined when it cannot be described
 * by plain numbers (percentages, `auto`) or draws nothing.
 */
export function shapeToPathData(tag: string, attr: (name: string) => string | undefined): string | undefined {
  const num = (k: string, d?: number): number | undefined => {
    const v = attr(k);
    if (v === undefined) return d;
    if (/%|auto/.test(v)) return undefined;
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : undefined;
  };
  switch (tag) {
    case "path":
      return attr("d")?.trim() || undefined;
    case "rect": {
      const x = num("x", 0), y = num("y", 0), w = num("width"), h = num("height");
      if (x === undefined || y === undefined || w === undefined || h === undefined || w <= 0 || h <= 0) return undefined;
      const rxa = attr("rx") !== undefined ? num("rx") : undefined, rya = attr("ry") !== undefined ? num("ry") : undefined;
      if ((attr("rx") !== undefined && rxa === undefined) || (attr("ry") !== undefined && rya === undefined)) return undefined;
      return rectD(x, y, w, h, rxa ?? rya ?? 0, rya ?? rxa ?? 0);
    }
    case "circle": {
      const cx = num("cx", 0), cy = num("cy", 0), r = num("r");
      if (cx === undefined || cy === undefined || r === undefined || r <= 0) return undefined;
      return ellipseD(cx, cy, r, r);
    }
    case "ellipse": {
      const cx = num("cx", 0), cy = num("cy", 0), rx = num("rx"), ry = num("ry");
      if (cx === undefined || cy === undefined) return undefined;
      const a = rx ?? ry, b = ry ?? rx;
      if (a === undefined || b === undefined || a <= 0 || b <= 0) return undefined;
      return ellipseD(cx, cy, a, b);
    }
    case "line": {
      const v = ["x1", "y1", "x2", "y2"].map((k) => num(k, 0));
      if (v.some((n) => n === undefined)) return undefined;
      return `M${v[0]} ${v[1]}L${v[2]} ${v[3]}`;
    }
    case "polyline":
    case "polygon": {
      const v = (attr("points") ?? "").trim().split(/[\s,]+/).filter(Boolean).map(Number);
      if (v.length < 4 || v.some((n) => !Number.isFinite(n))) return undefined;
      let d = `M${v[0]} ${v[1]}`;
      for (let i = 2; i + 1 < v.length; i += 2) d += `L${v[i]} ${v[i + 1]}`;
      return tag === "polygon" ? `${d}Z` : d;
    }
  }
  return undefined;
}

/** Splits every cubic segment whose control polygon is longer than `maxLen` (halving, de Casteljau). */
export function subdividePath(path: CubicPath, maxLen: number): CubicPath {
  if (!(maxLen > 0)) return path;
  return path.map((sp) => {
    const segs: [Vec2, Vec2, Vec2][] = [];
    const split = (p0: Vec2, s: [Vec2, Vec2, Vec2], depth: number) => {
      const [p1, p2, p3] = s;
      const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
      if (l <= maxLen || depth >= 6) {
        segs.push(s);
        return;
      }
      const m = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const p01 = m(p0, p1), p12 = m(p1, p2), p23 = m(p2, p3), p012 = m(p01, p12), p123 = m(p12, p23), mid = m(p012, p123);
      split(p0, [p01, p012, mid], depth + 1);
      split(mid, [p123, p23, p3], depth + 1);
    };
    let p0 = sp.start;
    for (const s of sp.segments) {
      split(p0, s, 0);
      p0 = s[2];
    }
    return { start: sp.start, segments: segs, closed: sp.closed };
  });
}

// ---------------------------------------------------------------------------
// Markup templates
// ---------------------------------------------------------------------------

/** A drawing split into fixed text and deformable shapes. */
export interface DeformTemplate {
  /** Text around the shapes: `chunks[i]`, shape i, `chunks[i + 1]`… (one more chunk than shapes). */
  chunks: string[];
  /**
   * Each shape: its opening tag up to its path data, its path (own coordinates), the matrix to the
   * drawing's root, and whether it is not painted as it is (`held`: in defs, a clip path or a mask,
   * or drawn only inside one).
   */
  shapes: { open: string; close: string; path: CubicPath; T: Mat | null; held: boolean }[];
}

const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([A-Za-z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
const ATTR = /([^\s"'>/=]+)\s*=\s*("[^"]*"|'[^']*')/g;
/** Elements with a coordinate system of their own (or no geometry to deform): left as they are. */
const SKIP = new Set(["pattern", "marker", "symbol", "text", "filter", "linearGradient", "radialGradient", "foreignObject", "style", "title", "desc", "metadata", "image"]);

/**
 * Splits a drawing into text and shapes once (cached by the caller): every `path`, `rect`, `circle`,
 * `ellipse`, `line`, `polyline` and `polygon` (outside patterns, markers, symbols, text and
 * bounding-box clip paths) becomes a `path` whose segments are split down to `maxLen`. Nested
 * `transform`s are followed: each shape is deformed in the drawing's own coordinates.
 */
export function deformTemplate(markup: string, maxLen: number): DeformTemplate {
  const chunks: string[] = [];
  const shapes: DeformTemplate["shapes"] = [];
  const stack: { tag: string; T: Mat | null; skip: boolean; held: boolean; rename?: boolean }[] = [];
  let text = "";
  let last = 0;
  for (const m of markup.matchAll(TOKEN)) {
    text += markup.slice(last, m.index);
    last = m.index! + m[0].length;
    const [whole, closing, tag, attrs = "", selfClose] = m;
    if (tag === undefined) {
      text += whole;
      continue;
    }
    if (closing) {
      // Pop to the matching element (tolerating unbalanced markup).
      let k = stack.length - 1;
      while (k >= 0 && stack[k].tag !== tag) k--;
      const top = k >= 0 ? stack[k] : undefined;
      if (k >= 0) stack.length = k;
      text += top?.rename ? "</path>" : whole;
      continue;
    }
    const parent = stack[stack.length - 1];
    const map = new Map<string, string>();
    for (const a of attrs.matchAll(ATTR)) map.set(a[1], a[2].slice(1, -1));
    const own = map.has("transform") ? parseTransform(map.get("transform")) : null;
    const T = own ? (parent?.T ? multiply(parent.T, own) : own) : (parent?.T ?? null);
    const skip =
      (parent?.skip ?? false) ||
      SKIP.has(tag) ||
      ((tag === "clipPath" && map.get("clipPathUnits") === "objectBoundingBox") || (tag === "mask" && map.get("maskContentUnits") === "objectBoundingBox"));
    const held = (parent?.held ?? false) || tag === "defs" || tag === "clipPath" || tag === "mask" || /(^|[\s"';])(clip-path|mask)\s*[=:]/.test(attrs);
    const geometry = GEOMETRY[tag];
    let d: string | undefined;
    let path: CubicPath | undefined;
    if (geometry && !skip) {
      d = shapeToPathData(tag, (k) => map.get(k));
      if (d !== undefined) {
        try {
          path = subdividePath(parsePath(d), maxLen);
        } catch {
          path = undefined;
        }
      }
    }
    if (path && geometry) {
      // The shape becomes a path: its other attributes kept as written, its geometry replaced.
      const rest = attrs.replace(ATTR, (a, name: string) => (geometry.includes(name) ? "" : a)).replace(/\s+$/, "");
      chunks.push(text);
      text = "";
      shapes.push({ open: `<path${rest} d="`, close: selfClose ? `"/>` : `">`, path, T, held });
      if (!selfClose) stack.push({ tag, T, skip, held, rename: tag !== "path" });
      continue;
    }
    text += whole;
    if (!selfClose) stack.push({ tag, T, skip, held });
  }
  text += markup.slice(last);
  chunks.push(text);
  return { chunks, shapes };
}

/**
 * Writes a template with each shape's points mapped by `map` (in the drawing's root coordinates).
 * Returns the markup.
 */
export function writeTemplate(t: DeformTemplate, map: (p: Vec2) => Vec2): string {
  let out = t.chunks[0];
  for (let i = 0; i < t.shapes.length; i++) {
    const s = t.shapes[i];
    let fn = map;
    if (s.T) {
      const T = s.T, Ti = invert(T);
      fn = (p) => apply(Ti, map(apply(T, p)));
    }
    out += s.open + pathToString(withPoints(s.path, pathPoints(s.path).map(fn))) + s.close + t.chunks[i + 1];
  }
  return out;
}

/**
 * Deforms any SVG drawing: every shape's points are mapped by `map` (a function of the drawing's
 * coordinates). `maxLen` splits long segments first (default: none).
 */
export function deformMarkup(markup: string, map: (p: Vec2) => Vec2, maxLen = 0): string {
  return writeTemplate(deformTemplate(markup, maxLen), map);
}

/** Deforms SVG path data (any commands): the points mapped by `map`, long segments split first. */
export function deformPathData(d: string, map: (p: Vec2) => Vec2, maxLen = 0): string {
  const path = subdividePath(parsePath(d), maxLen);
  return pathToString(withPoints(path, pathPoints(path).map(map)));
}

// ---------------------------------------------------------------------------
// Render nodes
// ---------------------------------------------------------------------------

/** Bounded per-rig caches of templates (markup) and parsed paths (path nodes). */
const TEMPLATE_CACHE_MAX = 512;
const caches = new WeakMap<object, Map<string, DeformTemplate>>();

function cachedTemplate(owner: object, markup: string, maxLen: number): DeformTemplate {
  let c = caches.get(owner);
  if (!c) caches.set(owner, (c = new Map()));
  const key = `${maxLen}|${markup}`;
  let t = c.get(key);
  if (!t) {
    if (c.size >= TEMPLATE_CACHE_MAX) c.clear();
    t = deformTemplate(markup, maxLen);
    c.set(key, t);
  }
  return t;
}

/** A path a node paints, in character space: its geometry and its paint. */
export interface PaintedPath {
  path: CubicPath;
  evenodd: boolean;
  /** Its own `fill` ("none": only stroked; undefined: not written on the shape itself). */
  fill?: string;
  /** The width of its own stroke, scaled as the node is (0: none). */
  line: number;
  /** Seen through (an `opacity` or `fill-opacity` of its own). */
  faint: boolean;
  /** Not painted as it is: in defs, a clip path or a mask, or drawn only inside one (a shirt's stripes). */
  held: boolean;
}

/**
 * The paths a part's node paints, in paint order: its transforms and deformers applied, then `back`
 * (from character space to another one).
 */
export function nodePaths(node: RenderNode, frames: DeformerFrame[], owner: object, back: Mat | null = null): PaintedPath[] {
  const active = frames.filter((fr) => !fr.identity);
  const maxLen = active.length ? Math.min(...active.map((fr) => fr.deformer.subdivide)) : 0;
  const out: PaintedPath[] = [];
  const add = (path: CubicPath, m: Mat | null, attr: (name: string) => string | number | undefined, faint: boolean, held = false) => {
    const place = (p: Vec2): Vec2 => {
      let q = m ? apply(m, p) : p;
      for (const fr of active) q = fr.map(q);
      return back ? apply(back, q) : q;
    };
    const stroke = attr("stroke"), scale = m ? Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) : 1;
    const plain = !m && !back && !active.length;
    out.push({
      path: plain ? path : withPoints(path, pathPoints(path).map(place)),
      evenodd: attr("fill-rule") === "evenodd",
      fill: attr("fill") as string | undefined,
      line: stroke === undefined || stroke === "none" ? 0 : Number(attr("stroke-width") ?? 1) * scale,
      faint: faint || Number(attr("opacity") ?? 1) < 1 || Number(attr("fill-opacity") ?? 1) < 1,
      held,
    });
  };
  const walk = (n: RenderNode, outer: Mat | null, faint: boolean): void => {
    const m = "transform" in n && n.transform ? (outer ? multiply(outer, n.transform) : n.transform) : outer, dim = faint || (n.opacity ?? 1) < 1;
    if (n.kind === "group") for (const c of n.children) walk(c, m, dim);
    else if (n.kind === "path") {
      if (n.d) add(subdividePath(parsePath(n.d), maxLen), m, (k) => n.attrs?.[k], dim);
    } else {
      for (const s of cachedTemplate(owner, n.markup, maxLen).shapes) {
        const attr = (k: string) => new RegExp(`\\s${k}\\s*=\\s*["']([^"']*)["']`).exec(s.open)?.[1] ?? new RegExp(`\\sstyle\\s*=\\s*["'](?:[^"']*;)?\\s*${k}\\s*:\\s*([^;"']*)`).exec(s.open)?.[1];
        add(s.path, s.T ? (m ? multiply(m, s.T) : s.T) : m, attr, dim, s.held);
      }
    }
  };
  walk(node, null, false);
  return out;
}

/**
 * The shapes a part's node fills, as plain paths: its transforms and deformers applied, then
 * `back` (from character space to that of the drawing they clip). What a `<clipPath>` is made of,
 * where groups are not allowed.
 */
export function nodeShapes(node: RenderNode, frames: DeformerFrame[], owner: object, back: Mat | null = null): string {
  // (What is only stroked fills nothing.)
  return nodePaths(node, frames, owner, back)
    .filter((s) => s.fill !== "none")
    .map((s) => `<path d="${pathToString(s.path)}"${s.evenodd ? ' clip-rule="evenodd"' : ""}/>`)
    .join("");
}

/**
 * Deforms a part's render node by posed deformers (character-space maps applied in order). A
 * markup node keeps its transform: its drawing is deformed in its own space (the map conjugated by
 * the transform); path nodes (skinned, hose, hull, morph, solid) are already in character space.
 * `owner` keys the template cache (the rig).
 */
export function deformNode(node: RenderNode, frames: DeformerFrame[], owner: object, outer: Mat | null = null): RenderNode {
  const active = frames.filter((fr) => !fr.identity);
  if (!active.length) return node;
  const maxLen = Math.min(...active.map((fr) => fr.deformer.subdivide));
  const chain = (p: Vec2): Vec2 => {
    let q = p;
    for (const fr of active) q = fr.map(q);
    return q;
  };
  const conj = (m: Mat | null) => {
    if (!m) return chain;
    const mi = invert(m);
    return (p: Vec2) => apply(mi, chain(apply(m, p)));
  };
  switch (node.kind) {
    case "markup": {
      const m = node.transform ? (outer ? multiply(outer, node.transform) : node.transform) : outer;
      return { ...node, markup: writeTemplate(cachedTemplate(owner, node.markup, maxLen), conj(m)) };
    }
    case "path": {
      if (!node.d) return node;
      try {
        return { ...node, d: deformPathData(node.d, conj(outer), maxLen) };
      } catch {
        return node;
      }
    }
    case "group": {
      const m = node.transform ? (outer ? multiply(outer, node.transform) : node.transform) : outer;
      return { ...node, children: node.children.map((c) => deformNode(c, active, owner, m)) };
    }
  }
}
