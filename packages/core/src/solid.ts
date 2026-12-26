/**
 * Solids (`solid` parts): volumes attached to the bones of a 2.5D rig, drawn every frame from the
 * current view the way a cartoon is painted — the fill, a cel shadow on the side turned away from
 * the light and an outline in the body's line colour.
 *
 * A solid has bodies, each a smooth union of shapes (cones between two points of the skeleton,
 * spheres, rounded boxes). The bodies are ray cast on a screen grid and composited per cell by depth
 * (the nearest surface wins, as in 3D), so a knee coming towards the camera is drawn over the shin
 * below it and a thigh over the other one, each outlined where it passes in front. A body without a
 * fill is an occluder: it hides the bodies behind it and draws nothing, so the drawing under the
 * solid shows there (the torso drawn by the rig, with the legs' solid over it only where they are
 * nearer than the torso).
 */
import { roundTo } from "./math";
import { hypot3 } from "./fastmath";
import { type Grid, fieldPath, fieldStroke, refineEdges } from "./field";
import type { CompiledRig3d, Rig3dFrame, V3 } from "./pose3d";

/** A point of the skeleton: along a 3D bone (`t`: 0 = its joint, 1 = its tip) plus an offset (body space, rest pose). */
export interface SolidPoint {
  bone: number;
  t: number;
  at: V3;
}

export type SolidShape = (
  /** (`until`: only this much of the way from `from` to `to`, 0–1, as wide there as the whole cone.) */
  | { kind: "cone"; from: SolidPoint; to: SolidPoint; r: [number, number]; until?: number }
  | { kind: "box"; at: SolidPoint; size: V3; round: number }
  | { kind: "ellipsoid"; at: SolidPoint; radii: V3 }
) & {
  /** Drawn under the occluders with `over` wherever they cover it (a shoulder under its head). */
  under?: boolean;
};

export interface SolidBody {
  /** Resolved colours; no fill: an occluder. */
  fill?: string;
  shade?: string;
  stroke?: string;
  strokeWidth: number;
  /** Smooth union of the shapes over this distance (0: a plain union). */
  blend: number;
  /**
   * No outline where it meets an occluder level with it: cloth that continues the drawing under it (a
   * dress's skirt out of the torso). Where it passes in front of the occluder — a thigh raised over
   * the belly — it is one thing over another, and keeps its line.
   */
  seamless?: boolean;
  /** An occluder: the part (index) whose drawing it stands for. It bends with it, by that part's deformers (`SolidBend`). */
  drawing?: number;
  /**
   * The level (across the point's bone) an occluder's drawing goes over to this body's own cloth: above
   * it the drawing is of something else, lying over the body — a shirt over trousers: the body shows
   * there only where it is clearly in front (a thigh raised over the belly), with its line. Below it
   * a `seamless` body continues the drawing.
   */
  hem?: SolidPoint;
  /**
   * An occluder standing for a drawing cut flat (a torso at the hips): nothing of it past this level
   * (across the point's bone, down it). Its shapes can then be the drawing's own volume, whole.
   */
  end?: SolidPoint;
  /**
   * An occluder drawn over the shapes marked `under`, by this much (rig units) whatever their depth:
   * a drawing convention over strict depth — a cartoon head is drawn over its shoulders, even where a
   * shoulder turned towards the camera comes out in front of the jaw. Other shapes (a forearm, a hand
   * holding a phone to the ear) keep their true depth.
   */
  over?: number;
  /**
   * An occluder also hides what is behind it this far (rig units) past its edge in the picture: the
   * drawing it stands for is a little larger than its volume (an outline, a looser silhouette), and a
   * body behind it would otherwise show in that band as a sliver with its own outline (a far arm
   * hanging at a torso's edge). Only bodies more than `margin` behind its edge there are hidden: one
   * level with it (an arm at the side of a torso seen from the front) or nearer is not affected.
   */
  margin?: number;
  /**
   * Materials the body flows into. Where its surface meets — at the same depth — a body or an
   * occluder sharing one of them, no outline is drawn: the intersection of two volumes of one piece
   * (an arm out of the torso, a thigh out of the hips, a sleeve out of the shirt) is not a line in a
   * cartoon, only an occluding contour is. Where one passes in front of the other (a forearm across
   * the chest, a knee raised over the lap) the depths differ by the limb's thickness and the outline
   * stays. Bodies of different materials (a sleeve's hem on the arm) keep their line.
   */
  join?: string[];
  /**
   * The body flows into other pieces (`join`) only within `r` (rig units, in the picture) of this
   * point; further off it keeps its outline over them, however close the two surfaces are. A bare
   * arm out of a vest: skin into skin at the shoulder, an arm against the cloth of the belly below.
   * There the two are one whatever their depths: the body is over the occluder of its material
   * (which counts up to `r` farther back, less towards the edge), and has no line against it — a
   * shoulder is one skin, not a ball set into the chest or a line in pieces where the two surfaces
   * are now one, now the other the nearer. With `to`, the limb's next joint, that is the joint's round
   * top: past it, towards `to`, the two are one only where they are about level (a sleeve in front of
   * the chest, seen from the side, is outlined from the shoulder down).
   */
  joinAt?: { at: SolidPoint; r: number; to?: SolidPoint };
  /**
   * Where the outline is left open: no line within `r` (rig units, in the picture) of each point —
   * the end of a limb another drawing goes on from (a hand out of a bare forearm). Closed, the end
   * of the forearm is a line across the wrist wherever the hand is drawn under it (a hand behind
   * the body, its arm in front of it). Only the end itself: where the body passes more than three
   * times `r` in front of the point (a forearm pointing away, its elbow over its wrist), the line stays.
   * `on`: a point of a 2D bone's drawing (setup space) the opening is centred on in the picture
   * instead — the heel of that hand: it turns with a hand bent at the wrist, so the end keeps its
   * line on the outside of the bend, where the hand leaves it bare, and opens further on the
   * inside. (`at` still says how deep the end is.)
   */
  open?: { at: SolidPoint; r: number; on?: { bone: number; at: [number, number] } }[];
  /**
   * Two bodies of one piece (`join`, one ink) that run into each other have no line between them: a
   * forearm out of its upper arm. With `crease` on both (degrees), one is drawn along the crossing where
   * their surfaces turn away from each other by at least that much: two trouser legs side by side,
   * the thighs pressed together, parted by a line from where they leave the seat.
   */
  crease?: number;
  shapes: SolidShape[];
}

/** A shape in view space (screen x, screen y, depth towards the camera). */
type ViewShape =
  /** `un`: drawn through a map of the picture about `a` (`Rig3dFrame.drawn`) — its inverse [xx, yx, xy, yy], taking the picture back to where the cone is round. */
  | { kind: "cone"; a: V3; b: V3; ra: number; rb: number; un?: [number, number, number, number]; grow?: number }
  | { kind: "box"; c: V3; m: number[]; h: V3; round: number; grow?: number }
  | { kind: "ellipsoid"; c: V3; m: number[]; h: V3; grow?: number };

/** How much nearer (rig units) a drawn body must be to take a cell from an earlier one of the same piece (`join`). */
const JOIN_TIE = 0.75;
/**
 * How much nearer than what it joins a limb may be, past its joint (`SolidBody.joinAt` with `to`),
 * to still be one with it: of the joint's radius.
 */
const JOIN_LEVEL = 0.6;

/** How much nearer (rig units) than the occluder beside it a `seamless` body's edge still continues it. */
const SEAM_LEVEL = 9;
/** Above its `hem` the drawing lies over a `seamless` body (a shirt over its trousers) by this much (rig units). */
const HEM_LAP = 12;
/** How far (rig units) below its `hem` a body still goes under the drawing: clear of the line drawn along it. (And how far above it its own line is one over the drawing, not that edge.) */
const HEM_LINE = 3, HEM_OVER = 1;
/** How far (rig units) short of its flat `end` a drawing stops hiding the `seamless` bodies that go on from it: they start under it, over the line drawn along that end. */
const END_LAP = 10;

/** Light from the upper left, in front (view space, y down, z towards the camera). */
const LIGHT: V3 = (() => {
  const v: V3 = [-0.5, -0.62, 0.6];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
})();
/** Cel shading: surfaces turned away from the light more than this are in shadow. */
const SHADE_AT = -0.02;

const r2 = (n: number) => roundTo(n, 100);

/** From one end of a cone to the other, where it is round (`un` undone). */
function coneAxis(s: ViewShape & { kind: "cone" }): V3 {
  const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], dz = s.b[2] - s.a[2], u = s.un;
  return u ? [u[0] * dx + u[2] * dy, u[1] * dx + u[3] * dy, dz] : [dx, dy, dz];
}

function shapeSdf(s: ViewShape): (x: number, y: number, z: number) => number {
  if (s.kind === "cone") {
    const { a, ra, rb, un } = s, [bx, by, bz] = coneAxis(s);
    const ll = bx * bx + by * by + bz * bz;
    if (un) {
      const [xx, yx, xy, yy] = un, sphere = ll < 1e-9;
      return (x, y, z) => {
        const dx = x - a[0], dy = y - a[1], px = xx * dx + xy * dy, py = yx * dx + yy * dy, pz = z - a[2];
        if (sphere) return hypot3(px, py, pz) - ra;
        const h = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / ll));
        return hypot3(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
      };
    }
    if (ll < 1e-9) return (x, y, z) => hypot3(x - a[0], y - a[1], z - a[2]) - ra;
    return (x, y, z) => {
      const px = x - a[0], py = y - a[1], pz = z - a[2];
      const h = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / ll));
      return hypot3(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
    };
  }
  if (s.kind === "ellipsoid") {
    const { c, m, h } = s;
    return (x, y, z) => {
      const px = x - c[0], py = y - c[1], pz = z - c[2];
      const lx = (m[0] * px + m[1] * py + m[2] * pz) / h[0], ly = (m[3] * px + m[4] * py + m[5] * pz) / h[1], lz = (m[6] * px + m[7] * py + m[8] * pz) / h[2];
      const k0 = Math.sqrt(lx * lx + ly * ly + lz * lz), k1 = Math.sqrt((lx / h[0]) ** 2 + (ly / h[1]) ** 2 + (lz / h[2]) ** 2);
      return k1 === 0 ? -Math.min(...h) : (k0 * (k0 - 1)) / k1;
    };
  }
  const { c, m, h, round } = s;
  return (x, y, z) => {
    const px = x - c[0], py = y - c[1], pz = z - c[2];
    const qx = Math.abs(m[0] * px + m[1] * py + m[2] * pz) - h[0] + round;
    const qy = Math.abs(m[3] * px + m[4] * py + m[5] * pz) - h[1] + round;
    const qz = Math.abs(m[6] * px + m[7] * py + m[8] * pz) - h[2] + round;
    return hypot3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round;
  };
}

function bodySdf(shapes: ViewShape[], k: number): (x: number, y: number, z: number) => number {
  const fs = shapes.map(shapeSdf);
  if (fs.length === 1) return fs[0];
  return (x, y, z) => {
    let d = fs[0](x, y, z);
    for (let i = 1; i < fs.length; i++) {
      const e = fs[i](x, y, z);
      if (k <= 0) d = Math.min(d, e);
      else {
        // Polynomial smooth minimum.
        const hh = Math.max(k - Math.abs(d - e), 0) / k;
        d = Math.min(d, e) - hh * hh * k * 0.25;
      }
    }
    return d;
  };
}

/**
 * How deep a ray must go to be inside a body. A surface that only touches a line of grid cells — the
 * flat sole of a foot standing at a round height — is at zero there, give or take the last bit of the
 * sums, which differs from one processor to another: it is outside everywhere, and the outline goes
 * through the cells' own line.
 */
const TOUCH = 1e-7;

/**
 * A body's SDF along one screen column (the ray of a grid cell), for the ray caster: the same
 * numbers as `bodySdf` bit for bit, only cheaper. The terms of each shape that depend on the
 * column's x and y alone are worked out once per column, with a lower bound of the shape's distance
 * anywhere on the ray (from the column's distance to the shape's picture). A shape is skipped at a
 * sample where it provably cannot change the result: where its bound already exceeds the running
 * union by the blend, the smooth minimum gives back the running value unchanged (exactly: its
 * correction term is 0). The union starts from +Infinity, which the first shape kept replaces
 * exactly by its own value.
 */
class ColumnSdf {
  private readonly n: number;
  private readonly kind: Int8Array;
  /** Per cone: whether it is drawn through a map (`un`). */
  private readonly mapped: Uint8Array;
  /** Per shape: 16 parameters (see `constructor`). */
  private readonly p: Float64Array;
  /** Per box: the capsule bounding it (radius, unused, half its axis on screen). */
  private readonly box: Float64Array;
  /** Per shape: whether its lower bound holds (an ellipsoid's or a box's needs an unscaled rotation). */
  private readonly bounded: Uint8Array;
  /** Per shape, per column: lower bound of the distance, and the x/y partial terms. */
  private readonly lb: Float64Array;
  private readonly cx: Float64Array;
  constructor(shapes: ViewShape[], private readonly k: number) {
    const n = (this.n = shapes.length);
    this.kind = new Int8Array(n);
    this.p = new Float64Array(n * 16);
    this.box = new Float64Array(n * 4);
    this.bounded = new Uint8Array(n);
    this.mapped = new Uint8Array(n);
    this.lb = new Float64Array(n);
    this.cx = new Float64Array(n * 5);
    shapes.forEach((s, i) => {
      const o = i * 16, p = this.p;
      if (s.kind === "box") {
        // (Its longest axis in view space — half of it, on screen — and the capsule's radius.)
        const h = s.h, L = h[0] >= h[1] && h[0] >= h[2] ? 0 : h[1] >= h[2] ? 1 : 2;
        const r = Math.hypot(...h.filter((_, a) => a !== L));
        this.box.set([r, 0, s.m[L * 3] * h[L], s.m[L * 3 + 1] * h[L]], i * 4);
      }
      if (s.kind === "cone") {
        const { a, ra, rb } = s, [bx, by, bz] = coneAxis(s);
        const ll = bx * bx + by * by + bz * bz;
        this.kind[i] = ll < 1e-9 ? 3 : 0;
        p.set([a[0], a[1], a[2], bx, by, bz, ll, ra, rb, ...(s.un ?? [])], o);
        if (s.un) this.mapped[i] = 1;
        this.bounded[i] = 1;
      } else {
        this.kind[i] = s.kind === "ellipsoid" ? 1 : 2;
        p.set([s.c[0], s.c[1], s.c[2], ...s.m, ...s.h, s.kind === "box" ? s.round : 0], o);
        // (A bound needs the rotation to be one: a scaled bone would make the SDF no distance.)
        const m = s.m;
        const ortho = [0, 1, 2].every((r) => [0, 1, 2].every((c) => Math.abs(m[r * 3] * m[c * 3] + m[r * 3 + 1] * m[c * 3 + 1] + m[r * 3 + 2] * m[c * 3 + 2] - (r === c ? 1 : 0)) < 1e-9));
        this.bounded[i] = ortho ? 1 : 0;
      }
    });
  }
  /**
   * How far the column passes outside the body for sure (the least lower bound of its shapes, less
   * what the smooth union can add): where positive, no sample of the ray is inside it. −Infinity
   * when nothing is known (the column crosses an ellipsoid's bounding sphere, or a shape on a scaled
   * bone); NaN propagates (no skipping).
   */
  miss = -Infinity;
  /** Sets the column (screen x, y). */
  column(X: number, Y: number): void {
    const p = this.p, cx = this.cx;
    let least = Infinity;
    for (let i = 0; i < this.n; i++) {
      const o = i * 16, q = i * 5;
      let px = X - p[o], py = Y - p[o + 1];
      if (this.mapped[i]) [px, py] = [p[o + 9] * px + p[o + 11] * py, p[o + 10] * px + p[o + 12] * py];
      // A lower bound of the shape's distance anywhere along the ray, shrunk by a margin far above any
      // rounding error, so it holds in floating point too.
      if (this.kind[i] === 0 || this.kind[i] === 3) {
        // A cone: its distance is at least the column's distance to the segment's picture, less its
        // larger radius (the nearest point of a cone's axis is on the segment, and a radius at most that).
        // (Drawn through a map: all of it where the cone is round, as its SDF is.)
        const bx = this.kind[i] === 0 ? p[o + 3] : 0, by = this.kind[i] === 0 ? p[o + 4] : 0;
        const l2 = bx * bx + by * by;
        const t = l2 > 0 ? Math.max(0, Math.min(1, (px * bx + py * by) / l2)) : 0;
        const dx = px - bx * t, dy = py - by * t;
        this.lb[i] = Math.sqrt(dx * dx + dy * dy) * (1 - 1e-7) - 1e-4 - Math.max(p[o + 7], p[o + 8]);
      } else if (this.bounded[i] && this.kind[i] === 1) {
        // An ellipsoid (half axes h): outside its bounding sphere, at a distance D from its centre, its
        // SDF k0 (k0 − 1) / k1 is at least (D / hmax − 1) · hmin (k1 ≤ k0 / hmin, k0 ≥ D / hmax), and
        // D is at least the column's distance to the centre's picture.
        const h0 = p[o + 12], h1 = p[o + 13], h2 = p[o + 14];
        const hmax = Math.max(h0, h1, h2), hmin = Math.min(h0, h1, h2);
        const dx = X - p[o], dy = Y - p[o + 1], D = Math.sqrt(dx * dx + dy * dy) * (1 - 1e-7) - 1e-4;
        this.lb[i] = D > hmax && hmin > 0 ? (D / hmax - 1) * hmin * (1 - 1e-7) - 1e-4 : -Infinity;
      } else if (this.bounded[i]) {
        // A box: it lies in the capsule round its longest axis (radius: the half diagonal across it),
        // and its SDF, a true distance, is at least the capsule's — at least the column's distance to
        // the axis's picture, less that radius.
        const b = i * 4, bx = this.box;
        const sx = bx[b + 2], sy = bx[b + 3], r = bx[b];
        const qx = X - (p[o] - sx), qy = Y - (p[o + 1] - sy), ex = 2 * sx, ey = 2 * sy;
        const l2 = ex * ex + ey * ey;
        const t = l2 > 0 ? Math.max(0, Math.min(1, (qx * ex + qy * ey) / l2)) : 0;
        const dx = qx - ex * t, dy = qy - ey * t;
        this.lb[i] = Math.sqrt(dx * dx + dy * dy) * (1 - 1e-7) - 1e-4 - r * (1 + 1e-7);
      } else this.lb[i] = -Infinity;
      // (A NaN bound — a NaN pose — makes the least NaN: nothing is skipped.)
      if (!(this.lb[i] >= least)) least = least === least ? this.lb[i] : least;
      cx[q] = px;
      cx[q + 1] = py;
      if (this.kind[i] === 0) cx[q + 2] = px * p[o + 3] + py * p[o + 4];
      else if (this.kind[i] === 1 || this.kind[i] === 2) {
        cx[q + 2] = p[o + 3] * px + p[o + 4] * py;
        cx[q + 3] = p[o + 6] * px + p[o + 7] * py;
        cx[q + 4] = p[o + 9] * px + p[o + 10] * py;
      }
    }
    // (Each smooth union step goes at most k/4 below the smaller of its two distances.)
    this.miss = least - ((this.n - 1) * Math.max(this.k, 0)) / 4 - 1e-4;
  }
  /** Depth of the first hit of the last `march` (−Infinity where it missed). */
  hitZ = -Infinity;
  /**
   * Ray marches the current column from the front (`zmax`) to the back (`zmin`): the silhouette
   * value — negative inside (how deep the ray goes), else its closest miss — and `hitZ`. With
   * `firstHit`, it stops at the first hit (−0.05: only the sign and the depth are right).
   */
  march(zmin: number, zmax: number, minStep: number, firstHit = false): number {
    let Z = zmax + 1, closest = Infinity, deepest = 0, entered = false;
    this.hitZ = -Infinity;
    while (Z > zmin - 1) {
      const d = this.at(Z);
      if (d < closest) closest = d;
      if (d <= -TOUCH) {
        if (!entered) {
          entered = true;
          this.hitZ = Z;
          // (Inside, and only that and the depth are asked for: where the ray would go on from.)
          if (firstHit) {
            this.resumeZ = Z - Math.max(minStep, -d * 0.8);
            this.resumeDeep = -d > 0 ? -d : 0;
            return -0.05;
          }
        }
        if (-d > deepest) deepest = -d;
        Z -= Math.max(minStep, -d * 0.8);
      } else {
        if (entered) break;
        Z -= Math.max(minStep, d * 0.9);
      }
    }
    return entered ? -Math.max(deepest, 0.05) : Math.max(closest, 0);
  }
  /** Where a `march` with `firstHit` stopped: the next depth and the deepest point so far. */
  resumeZ = 0;
  resumeDeep = 0;
  /**
   * Goes on with a march stopped at its first hit (from `resumeZ`, `resumeDeep`): the same steps the
   * whole march takes after it, so the same value.
   */
  resume(zmin: number, minStep: number, Z: number, deepest: number): number {
    while (Z > zmin - 1) {
      const d = this.at(Z);
      if (d > -TOUCH) break;
      if (-d > deepest) deepest = -d;
      Z -= Math.max(minStep, -d * 0.8);
    }
    return -Math.max(deepest, 0.05);
  }
  /** The body's SDF at depth Z on the current column. */
  at(Z: number): number {
    const p = this.p, cx = this.cx, k = this.k, n = this.n, lb = this.lb, kind = this.kind;
    let d = Infinity;
    for (let i = 0; i < n; i++) {
      if (k <= 0 ? lb[i] > d : lb[i] >= d + k) continue;
      let e: number;
      if (kind[i] === 0) {
        const o = i * 16, q = i * 5, px = cx[q], py = cx[q + 1], pz = Z - p[o + 2];
        const bx = p[o + 3], by = p[o + 4], bz = p[o + 5], ra = p[o + 7], rb = p[o + 8];
        const h = Math.max(0, Math.min(1, (cx[q + 2] + pz * bz) / p[o + 6]));
        e = hypot3(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
      } else e = this.shape(i, Z, p, cx);
      if (n === 1) return e;
      const x = k - Math.abs(d - e);
      // (Past the blend the smooth minimum is the minimum — its correction term is 0 exactly.)
      if (k <= 0 || x <= 0) d = Math.min(d, e);
      else {
        const hh = x / k;
        d = Math.min(d, e) - hh * hh * k * 0.25;
      }
    }
    return d;
  }
  private shape(i: number, Z: number, p: Float64Array, cx: Float64Array): number {
    const o = i * 16, q = i * 5, px = cx[q], py = cx[q + 1], pz = Z - p[o + 2];
    switch (this.kind[i]) {
      case 0: {
        const bx = p[o + 3], by = p[o + 4], bz = p[o + 5], ra = p[o + 7], rb = p[o + 8];
        const h = Math.max(0, Math.min(1, (cx[q + 2] + pz * bz) / p[o + 6]));
        return hypot3(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
      }
      case 3:
        return hypot3(px, py, pz) - p[o + 7];
      case 1: {
        const h0 = p[o + 12], h1 = p[o + 13], h2 = p[o + 14];
        const lx = (cx[q + 2] + p[o + 5] * pz) / h0, ly = (cx[q + 3] + p[o + 8] * pz) / h1, lz = (cx[q + 4] + p[o + 11] * pz) / h2;
        const k0 = Math.sqrt(lx * lx + ly * ly + lz * lz), k1 = Math.sqrt((lx / h0) ** 2 + (ly / h1) ** 2 + (lz / h2) ** 2);
        return k1 === 0 ? -Math.min(h0, h1, h2) : (k0 * (k0 - 1)) / k1;
      }
      default: {
        const round = p[o + 15];
        const qx = Math.abs(cx[q + 2] + p[o + 5] * pz) - p[o + 12] + round;
        const qy = Math.abs(cx[q + 3] + p[o + 8] * pz) - p[o + 13] + round;
        const qz = Math.abs(cx[q + 4] + p[o + 11] * pz) - p[o + 14] + round;
        return hypot3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round;
      }
    }
  }
}

/** Screen box (x0, y0, x1, y1) and depth range of a view shape. */
function shapeBounds(s: ViewShape): [number, number, number, number, number, number] {
  if (s.kind === "cone") {
    const r = Math.max(s.ra, s.rb), e = r * (s.grow ?? 1);
    return [Math.min(s.a[0], s.b[0]) - e, Math.min(s.a[1], s.b[1]) - e, Math.max(s.a[0], s.b[0]) + e, Math.max(s.a[1], s.b[1]) + e, Math.min(s.a[2], s.b[2]) - r, Math.max(s.a[2], s.b[2]) + r];
  }
  // (`grow`: a shape taken through a drawing's map, which may stretch it — see `poseShapes`.)
  const e = (s.kind === "ellipsoid" ? Math.max(...s.h) : Math.hypot(...s.h)) * (s.grow ?? 1);
  return [s.c[0] - e, s.c[1] - e, s.c[0] + e, s.c[1] + e, s.c[2] - e, s.c[2] + e];
}

// ------------------------------------------------------------------ posing the shapes

const mv = (m: number[], v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];

/** The view rotation (body space → view space) of a yaw and a pitch. */
function viewMatrix(yaw: number, pitch: number): number[] {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return [cy, 0, sy, -sy * sp, cp, cy * sp, -sy * cp, -sp, cy * cp];
}

/** Where a point of the skeleton is this frame (view space). */
function placer(r3: CompiledRig3d, f: Rig3dFrame, V = viewMatrix(f.yaw, f.pitch)): (p: SolidPoint) => V3 {
  // (A scaled body — `Rig3dFrame.k` — scales the shapes' offsets and sizes.)
  const k = f.k ?? 1;
  return (p) => {
    const i = r3.byIndex.get(p.bone)!;
    const B = r3.bones[i];
    const rest: V3 = [((B.to[0] - B.from[0]) * p.t + p.at[0]) * k, ((B.to[1] - B.from[1]) * p.t + p.at[1]) * k, ((B.to[2] - B.from[2]) * p.t + p.at[2]) * k];
    const w = mv(f.rot[i], rest);
    const q = mv(V, [f.pos[i][0] + w[0], f.pos[i][1] + w[1], f.pos[i][2] + w[2]]);
    return [q[0] + f.off[0], q[1] + f.off[1], q[2]];
  };
}

/** Where a point of a 2D bone's drawing (setup space) is in the picture this frame. */
export type SolidAt2d = (bone: number, at: [number, number]) => [number, number];

/** How a drawing an occluder stands for is bent this frame (its deformers, character space), and a key: the same for the same bend. */
export interface SolidBend {
  map: (p: [number, number]) => [number, number];
  key: string;
}

/** Where a point of a bent drawing is on it unbent. (The bends are gentle: a few steps settle well under a pixel.) */
const unbend = (map: SolidBend["map"]) => (x: number, y: number): [number, number] => {
  let u = x, v = y;
  for (let i = 0; i < 4; i++) {
    const [a, b] = map([u, v]);
    u += x - a;
    v += y - b;
    if (Math.abs(x - a) + Math.abs(y - b) < 0.01) break;
  }
  return [u, v];
};

/** A body's open ends this frame (`SolidBody.open`): [x, y, depth, radius] in view space. */
function poseOpen(body: SolidBody, r3: CompiledRig3d, f: Rig3dFrame, at2d?: SolidAt2d): number[][] {
  if (!body.open?.length) return [];
  const place = placer(r3, f);
  return body.open.map((o) => {
    const p = place(o.at), q = o.on && at2d ? at2d(o.on.bone, o.on.at) : p;
    return [q[0], q[1], p[2], o.r * (f.k ?? 1)];
  });
}

/**
 * A level across a bone this frame (`SolidBody.hem`, `SolidBody.end`), as a plane in view space: a
 * point of it and the unit way down across it — on a volume drawn foreshortened (`Rig3dFrame.drawn`),
 * the drawing's.
 */
function poseLevel(level: SolidPoint | undefined, r3: CompiledRig3d, f: Rig3dFrame): number[] | undefined {
  if (!level) return undefined;
  const place = drawnPlacer(r3, f, f.drawn), { bone, t, at } = level;
  const p = place(level);
  // (The plane's own two directions as they are placed: across the bone, and front to back.)
  const [u, v] = ([[1, 0, 0], [0, 0, 1]] as V3[]).map((d) => {
    const q = place({ bone, t, at: [at[0] + d[0], at[1] + d[1], at[2] + d[2]] });
    return [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  });
  const down = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]];
  const l = Math.hypot(...down) || 1;
  return [...p, down[0] / l, down[1] / l, down[2] / l];
}

/** How far past a level (`poseLevel`) a point of view space is, down across it. */
const past = (level: number[], x: number, y: number, z: number) => (x - level[0]) * level[3] + (y - level[1]) * level[4] + (z - level[2]) * level[5];

/**
 * Where a body flows into others this frame (`SolidBody.joinAt`): [x, y, radius] in view space, how
 * much nearer that point is on the drawing an occluder stands for (`Rig3dFrame.drawn`, `drawnPlacer`:
 * the volume at rest, while the body leans away) and where it is there, [x, y]. A body leaning
 * towards the viewer lifts its arm's root off the shoulder that is drawn: the arm comes out of that one.
 */
function poseJoin(body: SolidBody, r3: CompiledRig3d, f: Rig3dFrame): number[] | undefined {
  if (!body.joinAt) return undefined;
  const { at, r } = body.joinAt, p = placer(r3, f)(at), q = drawnPlacer(r3, f, f.drawn)(at);
  const out = [p[0], p[1], r * (f.k ?? 1), Math.max(0, q[2] - p[2]), q[0], q[1]];
  if (!body.joinAt.to) return out;
  const e = placer(r3, f)(body.joinAt.to), d = [e[0] - p[0], e[1] - p[1], e[2] - p[2]], l = Math.hypot(...d) || 1;
  return [...out, p[2], d[0] / l, d[1] / l, d[2] / l];
}

/** How far (squared) a point of the picture is from where a body joins its material (`poseJoin`): from the way between its two places. */
function joinDistance2(j: number[], x: number, y: number): number {
  const dx = j[4] - j[0], dy = j[5] - j[1], l = dx * dx + dy * dy;
  const t = l > 1e-9 ? Math.min(1, Math.max(0, ((x - j[0]) * dx + (y - j[1]) * dy) / l)) : 0;
  return (x - j[0] - dx * t) ** 2 + (y - j[1] - dy * t) ** 2;
}

/**
 * Where a shape's point of a volume drawn foreshortened (`drawn`) is on its drawing: the volume at
 * rest in this view, its joint where it is now, taken through the drawing's map in the picture (its
 * depth the rest pose's). The points of other bones as `placer` puts them.
 */
function drawnPlacer(r3: CompiledRig3d, f: Rig3dFrame, drawn: Rig3dFrame["drawn"], V = viewMatrix(f.yaw, f.pitch)): (p: SolidPoint) => V3 {
  const k = f.k ?? 1, place = placer(r3, f, V);
  return (p) => {
    const i = r3.byIndex.get(p.bone)!, B = r3.bones[i], d = drawn?.get(i);
    if (!d) return place(p);
    const w: V3 = [((B.to[0] - B.from[0]) * p.t + p.at[0]) * k, ((B.to[1] - B.from[1]) * p.t + p.at[1]) * k, ((B.to[2] - B.from[2]) * p.t + p.at[2]) * k];
    const q = mv(V, [f.pos[i][0] + w[0], f.pos[i][1] + w[1], f.pos[i][2] + w[2]]);
    const x = q[0] + f.off[0] - d.o[0], y = q[1] + f.off[1] - d.o[1], [a, b, c, e] = d.A;
    return [d.o[0] + a * x + c * y, d.o[1] + b * x + e * y, q[2]];
  };
}

/** A cone between two placed points; cut short at `until` of the way, as wide there as the whole one. */
function placedCone(s: SolidShape & { kind: "cone" }, a: V3, b: V3, k: number): ViewShape & { kind: "cone" } {
  const [ra, rb] = s.r, u = s.until ?? 1;
  if (u === 1) return { kind: "cone", a, b, ra: ra * k, rb: rb * k };
  return { kind: "cone", a, b: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], ra: ra * k, rb: (ra + (rb - ra) * u) * k };
}

function poseShapes(body: SolidBody, r3: CompiledRig3d, f: Rig3dFrame): ViewShape[] {
  const V = viewMatrix(f.yaw, f.pitch);
  const k = f.k ?? 1;
  const place = placer(r3, f, V);
  // An occluder stands for a drawing: on a volume drawn foreshortened (`Rig3dFrame.drawn`: a torso)
  // its shapes are that drawing's (`drawnPlacer`), not the volume turned in 3D, whose outline leaning
  // far over (seen from behind, below the drawn hem) is not the drawing's.
  const drawnOf = (bone: number) => (body.fill || !f.drawn ? undefined : f.drawn.get(r3.byIndex.get(bone)!));
  if (body.shapes.some((s) => drawnOf(s.kind === "cone" ? s.from.bone : s.at.bone) || (s.kind === "cone" && drawnOf(s.to.bone)))) {
    const atRest = drawnPlacer(r3, f, f.drawn, V);
    return body.shapes.map((s): ViewShape => {
      if (s.kind === "cone") {
        // (A bar of the drawing — a torso's shoulders — is squashed with it. Its radius kept, the volume
        // stood out of the drawing of a body leaning towards the viewer or away from him: a sleeve was
        // left without a line there.)
        const c = placedCone(s, atRest(s.from), atRest(s.to), k), d = drawnOf(s.from.bone);
        if (!d || d !== drawnOf(s.to.bone)) return c;
        const [a, b, e, g] = d.A;
        if (Math.abs(a * a + b * b - 1) + Math.abs(e * e + g * g - 1) + Math.abs(a * e + b * g) < 1e-9) return c;
        const det = a * g - b * e || 1e-9;
        return { ...c, un: [g / det, -b / det, -e / det, a / det], grow: Math.max(1, Math.hypot(a, b) + Math.hypot(e, g)) };
      }
      const d = drawnOf(s.at.bone);
      const R = d ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : f.rot[r3.byIndex.get(s.at.bone)!];
      const VR = [0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => V[row * 3] * R[col] + V[row * 3 + 1] * R[3 + col] + V[row * 3 + 2] * R[6 + col]));
      let m = [VR[0], VR[3], VR[6], VR[1], VR[4], VR[7], VR[2], VR[5], VR[8]];
      // (View → box space through the drawing's map undone: m · L⁻¹, L the map in x, y and depth kept.)
      let grow = 1;
      if (d) {
        const [a, b, c, e] = d.A, det = a * e - b * c || 1e-9, ia = e / det, ib = -b / det, ic = -c / det, ie = a / det;
        m = [0, 3, 6].flatMap((o) => [m[o] * ia + m[o + 1] * ib, m[o] * ic + m[o + 1] * ie, m[o + 2]]);
        grow = Math.max(1, Math.hypot(a, b) + Math.hypot(c, e));
      }
      const h = k === 1 ? s.kind === "ellipsoid" ? s.radii : s.size : ((s.kind === "ellipsoid" ? s.radii : s.size).map((v) => v * k) as V3);
      const extra = grow > 1 ? { grow } : {};
      if (s.kind === "ellipsoid") return { kind: "ellipsoid", c: atRest(s.at), m, h, ...extra };
      return { kind: "box", c: atRest(s.at), m, h, round: s.round * k, ...extra };
    });
  }
  return body.shapes.map((s): ViewShape => {
    if (s.kind === "cone") return placedCone(s, place(s.from), place(s.to), k);
    // View space → box space: the transpose of (view · bone rotation).
    const R = f.rot[r3.byIndex.get(s.at.bone)!];
    const VR = [0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => V[row * 3] * R[col] + V[row * 3 + 1] * R[3 + col] + V[row * 3 + 2] * R[6 + col]));
    const m = [VR[0], VR[3], VR[6], VR[1], VR[4], VR[7], VR[2], VR[5], VR[8]];
    if (s.kind === "ellipsoid") return { kind: "ellipsoid", c: place(s.at), m, h: k === 1 ? s.radii : (s.radii.map((v) => v * k) as V3) };
    return { kind: "box", c: place(s.at), m, h: k === 1 ? s.size : (s.size.map((v) => v * k) as V3), round: s.round * k };
  });
}

// ------------------------------------------------------------------ drawing

export interface SolidPath {
  d: string;
  attrs: Record<string, string | number>;
}

const cache = new Map<string, SolidPath[]>();
const CACHE_SIZE = 256;

/**
 * Cache key of a drawing: everything the output depends on, at full precision — the grid step, each
 * body's colours and style and its posed shapes. Two poses that differ by any amount get different
 * keys, so a frame is the same drawing whatever was drawn before it (`pose = f(doc, t)`; parallel
 * renders match byte for byte).
 */
function cacheKey(bodies: SolidBody[], shapes: string[], step: number, opens: number[][][], joinsAt: (number[] | undefined)[], hems: (number[] | undefined)[], ends: (number[] | undefined)[]): string {
  const body = (b: SolidBody) => [b.fill ?? "", b.shade ?? "", b.stroke ?? "", b.strokeWidth, b.blend, b.seamless ? 1 : 0, b.over ?? 0, b.margin ?? 0, b.crease ?? -1, (b.join ?? []).join(",")].join("\u0001");
  const under = (b: SolidBody) => b.shapes.map((x) => (x.under ? 1 : 0)).join("");
  return step + "|" + bodies.map((b, i) => body(b) + under(b) + "\u0002" + shapes[i] + (opens[i].length ? "\u0002" + opens[i].map((o) => o.join(",")).join(";") : "") + (joinsAt[i] ? "\u0003" + joinsAt[i]!.join(",") : "") + (hems[i] ? "\u0004" + hems[i]!.join(",") : "") + (ends[i] ? "\u0005" + ends[i]!.join(",") : "")).join("/");
}

/** A posed shape at full precision, as a key. */
const shapeKey = (s: ViewShape): string => {
  const nums = s.kind === "cone" ? [...s.a, ...s.b, s.ra, s.rb, ...(s.un ?? [])] : [...s.c, ...s.m, ...s.h, s.kind === "box" ? s.round : -1];
  return s.kind + ":" + nums.join(",");
};

/**
 * The paths drawing a solid for this frame (character space). Deterministic, and cached: a pose
 * held still (sitting through a dialogue) is drawn once.
 */
export function drawSolid(bodies: SolidBody[], step: number, r3: CompiledRig3d, frame: Rig3dFrame, at2d?: SolidAt2d, bendOf?: (part: number) => SolidBend | undefined): SolidPath[] {
  const posed = bodies.map((b) => poseShapes(b, r3, frame));
  const shapes = posed.map((ss) => ss.map(shapeKey).join(";"));
  const opens = bodies.map((b) => poseOpen(b, r3, frame, at2d));
  const bends = bodies.map((b) => (b.fill || b.drawing === undefined ? undefined : bendOf?.(b.drawing)));
  const joinsAt = bodies.map((b) => {
    const j = poseJoin(b, r3, frame), o = j ? bodies.findIndex((x, i) => bends[i] && b.join?.some((t) => x.join?.includes(t))) : -1;
    // (Where the joint is on the bent drawing.)
    if (j && o >= 0) [j[4], j[5]] = bends[o]!.map([j[4], j[5]]);
    return j;
  });
  const hems = bodies.map((b) => poseLevel(b.hem, r3, frame)), ends = bodies.map((b) => poseLevel(b.end, r3, frame));
  const key = cacheKey(bodies, shapes, step, opens, joinsAt, hems, ends) + bends.map((b, i) => (b ? `\u0004${i}:${b.key}` : "")).join("");
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const out = castSolid(bodies, posed, step, shapes, opens, joinsAt, hems, ends, bends);
  cache.set(key, out);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
  return out;
}

/**
 * Ray cast columns of a body, kept between solids and frames: a body's cast at a screen column — its
 * silhouette value and its depth before any edge refinement — depends only on its posed shapes, its
 * blend, the grid step and the column, so the casts of a body that did not move (the legs of a
 * character talking, a head occluder held still) are worked out once. Keyed on all of those at full
 * precision, so a frame is the same whatever was drawn before it. Only for whole-number steps, where
 * every grid's columns fall exactly on one lattice (the multiples of the step), and only for a body
 * seen before (in another solid of the frame, or an earlier frame). Bounded: the least recently used
 * bodies are dropped past `COLUMN_CELLS` cells in all.
 */
interface ColumnMemo {
  ox: number;
  oy: number;
  w: number;
  h: number;
  val: Float32Array;
  depth: Float32Array;
  done: Uint8Array;
  /** Where the ray of a column known only by its sign (inside) goes on from (`ColumnSdf.resume`). */
  rz: Float64Array;
  rd: Float64Array;
}
/** A memo cell: worked out in full, or only its sign and depth (an occluder's). */
const FULL = 1, SIGN = 2;
const columnMemos = new Map<string, ColumnMemo>();
let columnCells = 0;
const COLUMN_CELLS = 2_000_000;
/** Bodies seen once (keys only), the last `SEEN_BODIES`: a memo is made on the second sight. */
const seenBodies = new Map<string, true>();
const SEEN_BODIES = 1024;

/** The memo of a body (its posed shapes' key, its blend), on the lattice of a step; `b`: its bounds. */
function columnMemo(shapes: string, blend: number, step: number, b: number[]): ColumnMemo | undefined {
  if (!Number.isInteger(step) || step <= 0) return undefined;
  const key = step + "|" + blend + "|" + shapes;
  const hit = columnMemos.get(key);
  if (hit) {
    columnMemos.delete(key);
    columnMemos.set(key, hit);
    return hit;
  }
  // (A body seen for the first time gets no memo: most move on every frame, never to be seen again.)
  if (!seenBodies.delete(key)) {
    seenBodies.set(key, true);
    if (seenBodies.size > SEEN_BODIES) seenBodies.delete(seenBodies.keys().next().value!);
    return undefined;
  }
  // The lattice columns a cast can visit: within two cells of the body's screen box.
  const ox = Math.floor((b[0] - step * 2) / step) * step, oy = Math.floor((b[1] - step * 2) / step) * step;
  const w = Math.floor((b[2] + step * 2 - ox) / step) + 1, h = Math.floor((b[3] + step * 2 - oy) / step) + 1;
  if (!(w > 0 && h > 0) || !Number.isSafeInteger(ox) || !Number.isSafeInteger(oy) || w * h > COLUMN_CELLS / 4) return undefined;
  const memo: ColumnMemo = { ox, oy, w, h, val: new Float32Array(w * h), depth: new Float32Array(w * h), done: new Uint8Array(w * h), rz: new Float64Array(w * h), rd: new Float64Array(w * h) };
  columnMemos.set(key, memo);
  columnCells += w * h;
  for (const [k, m] of columnMemos) {
    if (columnCells <= COLUMN_CELLS) break;
    columnMemos.delete(k);
    columnCells -= m.w * m.h;
  }
  return memo;
}

/** A 1D dilation (radius r cells) of a mask along rows or columns: set within r cells of a set cell. */
function dilate(src: Uint8Array, w: number, h: number, r: number, horizontal: boolean): Uint8Array {
  const out = new Uint8Array(src.length);
  const lines = horizontal ? h : w, len = horizontal ? w : h, stride = horizontal ? 1 : w, next = horizontal ? w : 1;
  for (let l = 0; l < lines; l++) {
    const base = l * next;
    // The last set cell seen; each cell is set when one is within r behind it or r ahead of it.
    let last = -Infinity;
    for (let i = 0; i < len; i++) {
      if (src[base + i * stride]) last = i;
      if (i - last <= r) out[base + i * stride] = 1;
    }
    last = Infinity;
    for (let i = len - 1; i >= 0; i--) {
      if (src[base + i * stride]) last = i;
      if (last - i <= r) out[base + i * stride] = 1;
    }
  }
  return out;
}

/** A 1D max filter (radius r cells) along rows or columns of a grid of values. */
function maxFilter(src: Float32Array, w: number, h: number, r: number, horizontal: boolean): Float32Array {
  const out = new Float32Array(src.length);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let v = -Infinity;
      for (let d = -r; d <= r; d++) {
        const ii = horizontal ? i + d : i, jj = horizontal ? j : j + d;
        if (ii >= 0 && jj >= 0 && ii < w && jj < h) v = Math.max(v, src[jj * w + ii]);
      }
      out[j * w + i] = v;
    }
  return out;
}

function castSolid(bodies: SolidBody[], posed: ViewShape[][], step: number, shapes: string[], opens: number[][][], joinsAt: (number[] | undefined)[], hems: (number[] | undefined)[], ends: (number[] | undefined)[], bends: (SolidBend | undefined)[]): SolidPath[] {
  const bounds = posed.map((ss) => {
    const b = ss.map(shapeBounds);
    return [Math.min(...b.map((q) => q[0])), Math.min(...b.map((q) => q[1])), Math.max(...b.map((q) => q[2])), Math.max(...b.map((q) => q[3])), Math.min(...b.map((q) => q[4])), Math.max(...b.map((q) => q[5]))];
  });
  const drawn = bodies.map((b, i) => i).filter((i) => bodies[i].fill && posed[i].length);
  if (!drawn.length) return [];
  // The grid covers the drawn bodies (occluders matter only where they hide one), one empty cell around.
  const gx0 = Math.floor(Math.min(...drawn.map((i) => bounds[i][0])) / step - 2) * step;
  const gy0 = Math.floor(Math.min(...drawn.map((i) => bounds[i][1])) / step - 2) * step;
  const g: Grid = { x0: gx0, y0: gy0, step, w: Math.ceil((Math.max(...drawn.map((i) => bounds[i][2])) - gx0) / step) + 3, h: Math.ceil((Math.max(...drawn.map((i) => bounds[i][3])) - gy0) / step) + 3 };
  const n = g.w * g.h;
  const sdfs = bodies.map((b, i) => bodySdf(posed[i], b.blend));
  const minStep = step * 0.25;
  const vals: Float32Array[] = [], depths: Float32Array[] = [];
  // Inside cells of the drawn bodies whose value is not worked out yet (only their sign and depth):
  // how deep a ray goes counts only near the outline (see `finishBody`).
  const rough: Uint8Array[] = [], resumeZ: Float64Array[] = [], resumeDeep: Float64Array[] = [];
  const memos: (ColumnMemo | undefined)[] = [];
  /** The column at a grid cell in a body's memo (−1: none). */
  const memoCell = (memo: ColumnMemo | undefined, X: number, Y: number) => {
    if (!memo) return -1;
    const mi = (X - memo.ox) / step, mj = (Y - memo.oy) / step;
    return mi >= 0 && mj >= 0 && mi < memo.w && mj < memo.h && Number.isInteger(mi) && Number.isInteger(mj) ? mj * memo.w + mi : -1;
  };
  /**
   * How far (cells) from where a drawn body's field changes sign its values are read: the corners of
   * a traced outline's edges (one cell), and for a `seamless` body the neighbours its seam test reads
   * the outline's direction from (two more).
   */
  const reach = (k: number) => (bodies[k].seamless ? 3 : 1);
  /**
   * Casts a body on the grid (an occluder only on the cells of `only`). Exact where it counts: a
   * column the body surely misses, farther from it than its values are read (`reach`), counts only
   * by its sign and is left out, as the columns outside the body's box are; an occluder's columns
   * count only by their sign and depth, so a miss is left out anywhere and a hit ends its ray; a
   * drawn body's hit ends its ray too, its depth inside worked out later where it counts
   * (`finishBody`).
   */
  const castBody = (k: number, only?: Uint8Array) => {
    const [bx0, by0, bx1, by1, zmin, zmax] = bounds[k];
    // (Bent with its drawing: cast where the column is on it unbent, off the memo's grid.)
    const un = bends[k] ? unbend(bends[k]!.map) : undefined, slack = un ? step * 24 : 0;
    const memo = (memos[k] = un ? undefined : columnMemo(shapes[k], bodies[k].blend, step, bounds[k]));
    let f: ColumnSdf | undefined;
    const val = new Float32Array(n).fill(step * 4), depth = new Float32Array(n).fill(-Infinity);
    const rk = only ? undefined : (rough[k] = new Uint8Array(n));
    const rz = only ? undefined : (resumeZ[k] = new Float64Array(n)), rd = only ? undefined : (resumeDeep[k] = new Float64Array(n));
    for (let j = 0; j < g.h; j++) {
      const Y = g.y0 + j * step;
      if (Y < by0 - step * 2 - slack || Y > by1 + step * 2 + slack) continue;
      for (let i = 0; i < g.w; i++) {
        const X = g.x0 + i * step;
        if (X < bx0 - step * 2 - slack || X > bx1 + step * 2 + slack) continue;
        const c = j * g.w + i;
        if (only && !only[c]) continue;
        const m = memoCell(memo, X, Y);
        // (A drawn body takes a column known only by its sign when it is inside: its value there is
        // worked out later if it counts. A miss known only by its sign may lie near its outline.)
        if (m >= 0 && (memo!.done[m] === FULL || (memo!.done[m] === SIGN && (only || memo!.val[m] < 0)))) {
          val[c] = memo!.val[m];
          depth[c] = memo!.depth[m];
          if (rk && memo!.done[m] === SIGN && val[c] < 0) {
            rk[c] = 1;
            rz![c] = memo!.rz[m];
            rd![c] = memo!.rd[m];
          }
          continue;
        }
        f ??= new ColumnSdf(posed[k], bodies[k].blend);
        if (un) f.column(...un(X, Y));
        else f.column(X, Y);
        let done = FULL;
        if (f.miss > (only ? 0 : reach(k) * step * 1.001)) done = only ? SIGN : FULL;
        else {
          val[c] = f.march(zmin, zmax, minStep, true);
          // (Left at −Infinity where the ray missed.)
          if (f.hitZ !== -Infinity) depth[c] = f.hitZ;
          if (val[c] < 0) {
            done = SIGN;
            if (rk) {
              rk[c] = 1;
              rz![c] = f.resumeZ;
              rd![c] = f.resumeDeep;
            }
          }
        }
        if (m >= 0) {
          memo!.val[m] = val[c];
          memo!.depth[m] = depth[c];
          memo!.done[m] = done;
          memo!.rz[m] = f.resumeZ;
          memo!.rd[m] = f.resumeDeep;
        }
      }
    }
    if (rk) {
      // (The crossing put on the silhouette: a clean outline. An inside cell next to an outside one
      // gets its value from that one, whatever its own.)
      refineEdges(val, g.w, g.h, step);
      for (let j = 0; j < g.h; j++)
        for (let i = 0; i < g.w; i++) {
          const c = j * g.w + i;
          if (rk[c] && (i === 0 || j === 0 || i === g.w - 1 || j === g.h - 1 || val[c - 1] >= 0 || val[c + 1] >= 0 || val[c - g.w] >= 0 || val[c + g.w] >= 0)) rk[c] = 0;
        }
    }
    vals[k] = val;
    depths[k] = depth;
  };
  /**
   * The inside values of a drawn body that count: within `reach` of where it is not the nearest body
   * (its outline is traced from `field`, outside there), each worked out in full as the ray caster
   * gives it (−how deep the ray goes).
   */
  const finishBody = (k: number, near: Uint8Array) => {
    const rk = rough[k], val = vals[k], memo = memos[k];
    const zmin = bounds[k][4];
    let f: ColumnSdf | undefined;
    for (let c = 0; c < n; c++) {
      if (!rk[c] || !near[c]) continue;
      const X = g.x0 + (c % g.w) * step, Y = g.y0 + Math.floor(c / g.w) * step;
      const m = memoCell(memo, X, Y);
      if (m >= 0 && memo!.done[m] === FULL) {
        val[c] = memo!.val[m];
        continue;
      }
      f ??= new ColumnSdf(posed[k], bodies[k].blend);
      f.column(X, Y);
      val[c] = f.resume(zmin, minStep, resumeZ[k][c], resumeDeep[k][c]);
      if (m >= 0) {
        memo!.val[m] = val[c];
        memo!.depth[m] = depths[k][c];
        memo!.done[m] = FULL;
      }
    }
  };
  for (const k of drawn) castBody(k);
  // Occluders only where a drawn body is (and a few cells around: where a seam is looked for).
  // (Every cell within R cells — a square — of an inside cell: a dilation, done along rows, then columns.)
  const R = 7;
  const seed = new Uint8Array(n);
  for (const k of drawn) for (let c = 0; c < n; c++) if (vals[k][c] < 0) seed[c] = 1;
  const covered = dilate(dilate(seed, g.w, g.h, R, true), g.w, g.h, R, false);
  // (An occluder counts only where a drawn body is — which one is nearest there — unless its edge is
  // grown by a `margin` or a `seamless` body's line looks for it around its outline: then over all
  // of `covered`, as everything reads it.)
  const goesOn = drawn.some((k) => bodies[k].seamless), nearOutline = goesOn || hems.some(Boolean);
  // (And around the place a body joins its material, `joinAt`: its line is left out against it there.)
  const seams = seed.slice();
  for (const k of drawn) {
    const near = joinsAt[k];
    if (near) for (let c = 0; c < n; c++) if (covered[c] && !seams[c] && joinDistance2(near, g.x0 + (c % g.w) * step, g.y0 + Math.floor(c / g.w) * step) <= (near[2] + step * 3) ** 2) seams[c] = 1;
  }
  bodies.forEach((b, k) => {
    if (b.fill || !posed[k].length) return;
    castBody(k, b.margin || nearOutline ? covered : b.join?.length ? seams : seed);
    const end = ends[k], un = bends[k] ? unbend(bends[k]!.map) : undefined;
    if (end)
      for (let c = 0; c < n; c++) {
        if (vals[k][c] >= 0) continue;
        const X = g.x0 + (c % g.w) * step, Y = g.y0 + Math.floor(c / g.w) * step, [x, y] = un ? un(X, Y) : [X, Y];
        if (past(end, x, y, depths[k][c]) < 0) continue;
        vals[k][c] = step * 4;
        depths[k][c] = -Infinity;
      }
  });
  // An occluder's `margin`: its edge grown in the picture, each new cell as deep as its edge there
  // (the depth of its silhouette cells around it: the middle of the volume, not its near surface)
  // less the margin, so it hides only what is clearly behind its edge.
  bodies.forEach((b, k) => {
    if (b.fill || !b.margin || !vals[k]) return;
    const M = Math.max(1, Math.round(b.margin / step));
    const z0 = new Float32Array(n).fill(-Infinity);
    const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < g.w && j < g.h && vals[k][j * g.w + i] < 0;
    for (let c = 0; c < n; c++) {
      if (vals[k][c] >= 0) continue;
      const i = c % g.w, j = Math.floor(c / g.w);
      if (!inside(i - 1, j) || !inside(i + 1, j) || !inside(i, j - 1) || !inside(i, j + 1)) z0[c] = depths[k][c];
    }
    const grown = maxFilter(maxFilter(z0, g.w, g.h, M, true), g.w, g.h, M, false);
    for (let c = 0; c < n; c++) {
      if (vals[k][c] < 0 || grown[c] === -Infinity || !covered[c]) continue;
      vals[k][c] = -0.05;
      // (Set back by the margin itself: only what is clearly behind its edge, not a body level with
      // it — an arm hanging at the side of a torso seen from the front — is hidden.)
      depths[k][c] = grown[c] - b.margin;
    }
  });
  // Under an occluder drawn over (`over`): where a body's surface belongs to one of its `under`
  // shapes (the shape nearest its surface there), it counts that much farther back.
  const overAt = new Float32Array(n);
  bodies.forEach((b, k) => {
    if (b.fill || !b.over || !vals[k]) return;
    for (let c = 0; c < n; c++) if (vals[k][c] < 0) overAt[c] = Math.max(overAt[c], b.over);
  });
  const back: (Float32Array | undefined)[] = drawn.map(() => undefined);
  drawn.forEach((k, di) => {
    if (!bodies[k].shapes.some((x) => x.under)) return;
    const fs = posed[k].map(shapeSdf);
    const arr = new Float32Array(n);
    for (let c = 0; c < n; c++) {
      if (!overAt[c] || vals[k][c] >= 0) continue;
      const X = g.x0 + (c % g.w) * step, Y = g.y0 + Math.floor(c / g.w) * step, Z = depths[k][c];
      let best = Infinity, which = 0;
      fs.forEach((f, i) => {
        const d = f(X, Y, Z);
        if (d < best) { best = d; which = i; }
      });
      if (bodies[k].shapes[which].under) arr[c] = overAt[c];
    }
    back[di] = arr;
  });
  const pushed = new Map(drawn.map((k, di) => [k, back[di]]));
  const joins = (k: number, o: number) => !!bodies[k].join?.some((t) => bodies[o].join?.includes(t));
  // Where a body joins its material (`joinAt`), the occluders of it count farther back under it.
  for (const k of drawn) {
    const near = joinsAt[k];
    if (!near) continue;
    bodies.forEach((b, o) => {
      if (b.fill || !vals[o] || !joins(k, o)) return;
      const arr = pushed.get(o) ?? new Float32Array(n);
      pushed.set(o, arr);
      for (let c = 0; c < n; c++) {
        if (vals[k][c] >= 0 || vals[o][c] >= 0) continue;
        const d2 = joinDistance2(near, g.x0 + (c % g.w) * step, g.y0 + Math.floor(c / g.w) * step) / (near[2] * near[2]);
        if (d2 < 1) arr[c] = Math.max(arr[c], (near[2] + near[3]) * (1 - d2 * d2));
      }
    });
  }
  /** Whether a point of an occluder's surface is above body k's hem (or less than `under` below it): of something else than the body (`SolidBody.hem`). */
  const aboveHem = (k: number, c: number, z: number, under = 0): boolean => !!hems[k] && past(hems[k]!, g.x0 + (c % g.w) * step, g.y0 + Math.floor(c / g.w) * step, z) < under;
  // Above its hem a body is under the drawing by the cloth's thickness: level with it, bits of the
  // trousers' seat came out through the shirt.
  for (const k of drawn) {
    if (!hems[k]) continue;
    const arr = pushed.get(k) ?? new Float32Array(n);
    pushed.set(k, arr);
    bodies.forEach((b, o) => {
      if (b.fill || !vals[o]) return;
      for (let c = 0; c < n; c++) if (vals[k][c] < 0 && vals[o][c] < 0 && aboveHem(k, c, depths[o][c], HEM_LINE)) arr[c] = Math.max(arr[c], HEM_LAP);
    });
  }
  // Bodies going on from a drawing cut flat start under it, a little short of its end.
  const endLap = (o: number, c: number) => goesOn && !!ends[o] && vals[o][c] < 0 && past(ends[o]!, g.x0 + (c % g.w) * step, g.y0 + Math.floor(c / g.w) * step, depths[o][c]) > -END_LAP;
  bodies.forEach((b, o) => {
    if (!goesOn || b.fill || !vals[o] || !ends[o]) return;
    const arr = pushed.get(o) ?? new Float32Array(n);
    pushed.set(o, arr);
    for (let c = 0; c < n; c++) if (endLap(o, c)) arr[c] = Infinity;
  });
  // Pieces: drawn bodies of one material (`join`) and one line are outlined together (see the
  // joins below).
  const inkOf = (k: number) => (bodies[k].stroke && bodies[k].strokeWidth > 0 ? `${bodies[k].stroke} ${bodies[k].strokeWidth}` : "");
  const piece = new Int16Array(bodies.length).fill(-1);
  for (const k of drawn) {
    piece[k] = k;
    const tags = bodies[k].join;
    if (!tags?.length || !inkOf(k)) continue;
    const m = drawn.find((o) => o < k && inkOf(o) === inkOf(k) && !!bodies[o].join?.some((t) => tags.includes(t)));
    if (m !== undefined) piece[k] = piece[m];
  }
  // The nearest body at each cell. Two bodies of one piece (an upper arm and its forearm, round at
  // the elbow they share) have the same surface where they meet: the first listed keeps a cell
  // unless the other is nearer by `JOIN_TIE` — which of two equal depths is the nearest is noise.
  const nearest = new Int16Array(n).fill(-1);
  for (let c = 0; c < n; c++) {
    let best = -Infinity, at = -1;
    for (let k = 0; k < bodies.length; k++) {
      if (!vals[k] || vals[k][c] >= 0) continue;
      const z = depths[k][c] - (pushed.get(k)?.[c] ?? 0);
      if (z > best + (at >= 0 && piece[k] >= 0 && piece[k] === piece[at] ? JOIN_TIE : 0)) { best = z; at = k; }
    }
    nearest[c] = at;
  }
  // Joins: where a body's outline is left out against what is of its material (`join`).
  //
  // Against an occluder (a drawing the body continues: a sleeve out of the torso's drawing), where
  // the body goes on right behind it — they cross there: what is across the outline, out along its
  // normal, is the occluder, the nearest, with the body within `JOIN_DEPTH` behind it. Not where the
  // body passes clearly behind it, nor where its own silhouette ends over it. Only the cells across
  // the outline are looked at, so the missing line ends at the crossing itself.
  //
  // Bodies of one piece are outlined together: one outline round what is seen of them all (the
  // piece's own field: inside where any of them is the nearest), cut against occluders as each of
  // them is where it is the one at the outline — and, inside it, a line only where the edge of
  // one passes over another: a forearm folded over the upper arm, a leg in front of the other.
  // Each outlined alone, two bodies sharing a joint (the ball of an elbow, the seat two trouser
  // legs come out of) have the same silhouette there, the cells along it now one's, now the
  // other's: two outlines side by side, in fragments.
  const JOIN_DEPTH = Math.max(3, step * 2);
  const JOIN_THIN = Math.max(1, Math.round(4 / step)), JOIN_FOLD = Math.max(3, Math.round(8 / step));
  // How many points of a fold over the drawing a body goes on from make a line on their own (`seamWeight`).
  const SEAM_FOLD = Math.max(4, Math.round(24 / step));
  const cellAt = (i: number, j: number) => (i < 0 || j < 0 || i >= g.w || j >= g.h ? -1 : j * g.w + i);
  const clamped = (field: Float32Array) => (i: number, j: number) => field[Math.max(0, Math.min(g.h - 1, j)) * g.w + Math.max(0, Math.min(g.w - 1, i))];
  /**
   * The cell across a field's outline at a point of it (every such point lies on the edge between
   * a cell inside and one that is not), and the step to it from the cell inside.
   */
  const edgeAt = (field: Float32Array, x: number, y: number): [number, number, number, number] | undefined => {
    const fi = (x - g.x0) / step, fj = (y - g.y0) / step;
    const inside = (i: number, j: number) => {
      const c = cellAt(i, j);
      return c >= 0 && field[c] < 0;
    };
    for (const row of [true, false]) {
      const along = row ? fi : fj, at = row ? fj : fi, o = Math.round(at);
      if (Math.abs(at - o) > 1e-6) continue;
      for (const a of [Math.floor(along), Math.ceil(along) - 1]) {
        const first = row ? inside(a, o) : inside(o, a), second = row ? inside(a + 1, o) : inside(o, a + 1);
        if (first === second) continue;
        const d = first ? 1 : -1, t = first ? a + 1 : a;
        return row ? [t, o, d, 0] : [o, t, 0, d];
      }
    }
    return undefined;
  };
  /** Whether body k's outline (of `field`) meets an occluder of its material at a point (or a joined body of another piece). */
  const meetsTest = (k: number, field: Float32Array): ((x: number, y: number) => boolean) | undefined => {
    const near = joinsAt[k];
    const tags = bodies[k].join;
    if (!tags?.length) return undefined;
    const joined = bodies.map((x, i) => i !== k && piece[i] !== piece[k] && !!vals[i] && !!x.join?.some((t) => tags.includes(t)));
    if (!joined.some(Boolean)) return undefined;
    // (`level`: how much nearer than it the body's edge may be, still one with it.)
    const crosses = (i: number, j: number, level: number): boolean => {
      const c = cellAt(i, j);
      if (c < 0) return false;
      const o = nearest[c];
      // (Above the body's hem the drawing is of something else.)
      if (o >= 0 && !bodies[o].fill && aboveHem(k, c, depths[o][c], -HEM_OVER)) return false;
      // (Near the point it joins them at, the body is one with them.)
      return o >= 0 && joined[o] && (near ? level === Infinity || edgeZ - depths[o][c] < level : (vals[k][c] < 0 && depths[o][c] - depths[k][c] < JOIN_DEPTH));
    };
    const fv = clamped(field);
    let edgeZ = 0;
    return (x, y) => {
      if (near && joinDistance2(near, x, y) > near[2] * near[2]) return false;
      let level = Infinity;
      if (near && near.length > 6) {
        // (On the limb's side of the joint, `joinAt.to`: only where it is about level with them.)
        const e = edgeAt(field, x, y), at = e ? cellAt(e[0] - e[2], e[1] - e[3]) : -1;
        edgeZ = at >= 0 && nearest[at] >= 0 ? depths[nearest[at]][at] : near[6];
        const along = (x - near[0]) * near[7] + (y - near[1]) * near[8] + (edgeZ - near[6]) * near[9];
        if (along > 0) level = near[2] * JOIN_LEVEL;
      }
      const fi = (x - g.x0) / step, fj = (y - g.y0) / step, i0 = Math.round(fi), j0 = Math.round(fj);
      let nx = fv(i0 + 1, j0) - fv(i0 - 1, j0), ny = fv(i0, j0 + 1) - fv(i0, j0 - 1);
      const l = Math.hypot(nx, ny);
      if (!l) return crosses(i0, j0, level);
      nx /= l;
      ny /= l;
      for (const t of [0.6, 1.2, 2]) if (crosses(Math.round(fi + nx * t), Math.round(fj + ny * t), level)) return true;
      return false;
    };
  };
  /**
   * Whether the drawing a `seamless` body k continues is right at a point of an outline (of `field`),
   * its line left out there: an occluder no farther than `SEAM_LEVEL` behind the body's own surface
   * at that edge (a thigh in front of the belly is not cloth going on from it), below its `hem`.
   * (Any body's is left out where it goes under the drawing: along its `hem`, short of its `end`.)
   */
  const occluderTest = (k: number, field: Float32Array): ((x: number, y: number) => boolean) => {
    const occ = bodies.map((x, i) => i).filter((i) => !bodies[i].fill && vals[i]);
    const exact = occ.some((o) => ends[o]);
    const continues = (ii: number, jj: number, z: number) => {
      const c = cellAt(ii, jj);
      return c >= 0 && occ.some((o) => vals[o][c] < 0 && z - depths[o][c] < SEAM_LEVEL && !aboveHem(k, c, depths[o][c], -HEM_OVER));
    };
    const fv = clamped(field);
    return (x, y) => {
      const i = Math.round((x - g.x0) / step), j = Math.round((y - g.y0) / step);
      // (How deep the body is at its edge: at the cell inside.)
      const e = edgeAt(field, x, y), at = e ? cellAt(e[0] - e[2], e[1] - e[3]) : -1;
      const z = at >= 0 && nearest[at] >= 0 ? depths[nearest[at]][at] : -Infinity;
      const inOcc = (ii: number, jj: number) => continues(ii, jj, z);
      // (Right across the edge is the drawing above the hem: a line, however near the hem is. Along
      // the hem itself, where the body only goes under it, the drawing has its own.)
      const c = e ? cellAt(e[0], e[1]) : -1, o = c >= 0 ? nearest[c] : -1;
      if (o >= 0 && !bodies[o].fill && aboveHem(k, c, depths[o][c], HEM_LINE)) return !aboveHem(k, c, depths[o][c], -HEM_OVER);
      // (Nor where it only starts, a little short of the drawing's end.)
      if (o >= 0 && !bodies[o].fill && at >= 0 && endLap(o, at)) return true;
      if (!bodies[k].seamless) return false;
      let nx = fv(i + 1, j) - fv(i - 1, j), ny = fv(i, j + 1) - fv(i, j - 1);
      const l = Math.hypot(nx, ny);
      // (A drawing cut flat, its occluder exact: the line is under it, or it is not. One level with
      // the drawing's own side, or a corner sticking out past it, stays — no gap at the waist.)
      // (Told by the cell across the edge: on the drawing's own side the nearest one may be in it.)
      if (exact) return e ? inOcc(e[0], e[1]) : inOcc(i, j);
      // Right at an occluder (a couple of cells), or facing one: out along the outline's outward
      // normal, the drawing it continues (a little larger than its occluder) is within a few
      // cells. An edge running alongside the occluder's edge (a trouser leg's side under the
      // torso's) faces away from it and keeps its line.
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (inOcc(i + di, j + dj)) return true;
      if (!l) return false;
      nx /= l;
      ny /= l;
      const M = Math.max(2, Math.round(10 / step));
      for (let s = 1; s <= M; s++) if (inOcc(Math.round(i + nx * s), Math.round(j + ny * s))) return true;
      return false;
    };
  };
  /** Where body k's line is left out along an outline (of `field`): nowhere when undefined. */
  const cutTest = (k: number, field: Float32Array): ((x: number, y: number) => boolean) | undefined => {
    const meets = meetsTest(k, field), occ = bodies[k].seamless || hems[k] ? occluderTest(k, field) : undefined;
    return meets && occ ? (x, y) => occ(x, y) || meets(x, y) : meets ?? occ;
  };
  /** The unit normal of body k's surface at a cell it covers. */
  const normalAt = (k: number, c: number): V3 => {
    const f = sdfs[k], e = Math.max(1, step), X = g.x0 + (c % g.w) * step, Y = g.y0 + Math.floor(c / g.w) * step, Z = depths[k][c];
    const nx = f(X + e, Y, Z) - f(X - e, Y, Z), ny = f(X, Y + e, Z) - f(X, Y - e, Z), nz = f(X, Y, Z + e) - f(X, Y, Z - e), l = hypot3(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  };
  /**
   * The lines of body k inside its piece, along its outline (of `field`). `edge`: k's own edge (it
   * is not across it) over another body of the piece. `clear`: that body goes on beyond for more
   * than a line's width — where it ends right there the two edges are one line, the piece's. A
   * line is drawn along an edge with `JOIN_FOLD` clear points at least, as far as the edge goes:
   * to the outline it leaves, not for the crease of a joint alone or a sliver of the other body.
   */
  const foldTest = (k: number, field: Float32Array) => {
    const over = (x: number, y: number, reach: number): boolean => {
      const e = edgeAt(field, x, y);
      if (!e) return false;
      const [i, j, di, dj] = e, c = cellAt(i, j), ck = cellAt(i - di, j - dj);
      if (c < 0 || ck < 0) return false;
      const o = nearest[c];
      if (o < 0 || o === k || piece[o] !== piece[k]) return false;
      let from = 1, dir = 1;
      const a = bodies[k].crease, b = bodies[o].crease;
      if (a === undefined || b === undefined) {
        if (vals[k][c] < 0) return false;
      } else {
        // Creased, one of the two draws all of the line between them, whichever is in front.
        if (k < o) return false;
        const under = vals[k][c] < 0;
        if (under && vals[o][ck] < 0) {
          // (They run into each other: only where they turn away from each other.)
          const m = normalAt(k, ck), q = normalAt(o, c);
          if (m[0] * q[0] + m[1] * q[1] + m[2] * q[2] > Math.cos((Math.max(a, b) * Math.PI) / 180)) return false;
        } else if (under) [from, dir] = [2, -1];
      }
      for (let t = from; t < from + reach; t++) {
        const q = cellAt(i + di * t * dir, j + dj * t * dir);
        if (q < 0 || nearest[q] < 0 || piece[nearest[q]] !== piece[k]) return false;
      }
      return true;
    };
    return { edge: (x: number, y: number) => over(x, y, 0), clear: (x: number, y: number) => over(x, y, JOIN_THIN) };
  };
  /**
   * Whether a point of an outline (of `field`) is at an open end (`SolidBody.open`) of the body
   * inside it there — one of `ks`, `of` the one at a cell. Nowhere when undefined.
   */
  const openTest = (field: Float32Array, ks: number[], of: (c: number) => number): ((x: number, y: number) => boolean) | undefined => {
    const all = ks.flatMap((k) => opens[k]);
    if (!all.length) return undefined;
    return (x, y) => {
      if (!all.some(([px, py, , pr]) => (x - px) ** 2 + (y - py) ** 2 <= pr * pr)) return false;
      const e = edgeAt(field, x, y);
      const c = e ? cellAt(e[0] - e[2], e[1] - e[3]) : -1;
      const k = c >= 0 ? of(c) : -1;
      if (k < 0) return false;
      for (const [px, py, pz, pr] of opens[k]) if ((x - px) ** 2 + (y - py) ** 2 <= pr * pr && depths[k][c] <= pz + pr * 3) return true;
      return false;
    };
  };
  /**
   * Weighs the points of the line of a `seamless` body (one of `ks`, outlined together in `field`) for
   * `fieldStroke`'s core: `off` away from the drawing it goes on from, `on` over it. A fold over that
   * drawing, one cloth with it, is drawn as the end of a line from elsewhere (the thigh's outline
   * running into the lap) or when it is long, not as a short stroke on its own.
   */
  const seamWeight = (field: Float32Array, ks: number[], off: number, on: number): ((x: number, y: number) => number) | undefined => {
    if (!ks.some((k) => bodies[k].seamless)) return undefined;
    return (x, y) => {
      const e = edgeAt(field, x, y), c = e ? cellAt(e[0], e[1]) : -1, at = e ? cellAt(e[0] - e[2], e[1] - e[3]) : -1;
      const k = at >= 0 ? nearest[at] : -1;
      if (c < 0 || k < 0 || !bodies[k].seamless) return off;
      return bodies.some((b, o) => !b.fill && vals[o] && vals[o][c] < 0 && !aboveHem(k, c, depths[o][c], -HEM_OVER)) ? on : off;
    };
  };
  const fills: SolidPath[] = [], lines: SolidPath[] = [];
  const line = (k: number, d: string) => {
    const b = bodies[k];
    if (d) lines.push({ d, attrs: { fill: "none", stroke: b.stroke!, "stroke-width": b.strokeWidth, "stroke-linejoin": "round", "stroke-linecap": "round", "fill-rule": "evenodd" } });
  };
  for (const k of drawn) {
    // (Where body k is not the nearest, its field is outside: its inside values near there count.)
    const notK = new Uint8Array(n);
    for (let c = 0; c < n; c++) if (nearest[c] !== k) notK[c] = 1;
    finishBody(k, dilate(dilate(notK, g.w, g.h, reach(k), true), g.w, g.h, reach(k), false));
  }
  /**
   * The border between two drawn bodies, one line whichever of them traces it: the outline of the one
   * in front, or where the two run into each other the crossing of their surfaces. (Each traced by its
   * own values, the two were a hair apart: a line half as thick again at a sleeve's hem on the arm.)
   */
  const border = (c0: number, c1: number): number | undefined => {
    const a = nearest[c0], b = nearest[c1];
    if (a < 0 || b < 0 || a === b || !bodies[a].fill || !bodies[b].fill) return undefined;
    const a1 = vals[a][c1], b0 = vals[b][c0];
    // (How far along the edge a's own outline is, and b's.)
    const ta = a1 >= 0 ? vals[a][c0] / (vals[a][c0] - a1) : undefined, tb = b0 >= 0 ? b0 / (b0 - vals[b][c1]) : undefined;
    let t = 0.5;
    if (ta !== undefined && tb !== undefined) t = (ta + tb) / 2;
    else if (ta !== undefined || tb !== undefined) t = (ta ?? tb)!;
    else {
      const z = (k: number, c: number) => depths[k][c] - (pushed.get(k)?.[c] ?? 0) + (piece[a] === piece[b] && k === Math.min(a, b) ? JOIN_TIE : 0);
      const d0 = z(a, c0) - z(b, c0), d1 = z(b, c1) - z(a, c1);
      if (d0 > 0 && d1 > 0) t = d0 / (d0 + d1);
    }
    return Math.max(0.02, Math.min(0.98, t));
  };
  for (const k of drawn) {
    const b = bodies[k], val = vals[k];
    const members = drawn.filter((m) => piece[m] === piece[k]);
    if (members.length > 1 && members[0] === k) {
      // The piece's field: a cell of one of its bodies' has that body's value; outside them all,
      // the least of theirs (and outside too where something else is in front of them).
      const whole = new Float32Array(n);
      for (let c = 0; c < n; c++) {
        const o = nearest[c];
        if (o >= 0 && piece[o] === piece[k]) {
          whole[c] = vals[o][c];
          continue;
        }
        let v = Infinity;
        for (const m of members) v = Math.min(v, vals[m][c]);
        whole[c] = v < 0 ? 1 : v;
      }
      // (Of one colour, it is painted whole under its bodies: no gap between two of them where
      // both are thin — the crease of a joint.)
      if (members.every((m) => bodies[m].fill === b.fill)) {
        const d = fieldPath(whole, g, 3, border);
        if (d) fills.push({ d, attrs: { fill: b.fill!, "fill-rule": "evenodd" } });
      }
      const cuts = new Map(members.map((m) => [m, cutTest(m, whole)]));
      const ends = openTest(whole, members, (c) => nearest[c]);
      const cut = (x: number, y: number): boolean => {
        if (ends?.(x, y)) return true;
        const e = edgeAt(whole, x, y);
        const c = e ? cellAt(e[0] - e[2], e[1] - e[3]) : -1;
        const test = c >= 0 ? cuts.get(nearest[c]) : undefined;
        return !!test && test(x, y);
      };
      line(k, ends || [...cuts.values()].some(Boolean) ? fieldStroke(whole, g, (x, y) => !cut(x, y), seamWeight(whole, members, SEAM_FOLD, 1), SEAM_FOLD, 3, border) : fieldPath(whole, g, 3, border));
    }
    const field = new Float32Array(n);
    for (let c = 0; c < n; c++) field[c] = val[c] < 0 ? (nearest[c] === k ? val[c] : 1) : val[c];
    const outline = fieldPath(field, g, 3, border);
    if (!outline) continue;
    fills.push({ d: outline, attrs: { fill: b.fill!, "fill-rule": "evenodd" } });
    if (b.shade) {
      // Cel shading from the surface normal (a smooth terminator: lighting is a continuous field).
      const light = new Float32Array(n).fill(1);
      for (let c = 0; c < n; c++) {
        if (nearest[c] !== k) continue;
        const m = normalAt(k, c);
        light[c] = (m[0] * LIGHT[0] + m[1] * LIGHT[1] + m[2] * LIGHT[2] - SHADE_AT) * 20;
      }
      const d = fieldPath(light, g, 6);
      if (d) fills.push({ d, attrs: { fill: b.shade, "fill-rule": "evenodd" } });
    }
    if (!inkOf(k)) continue;
    const ends = openTest(field, [k], () => k);
    if (members.length > 1) {
      const fold = foldTest(k, field), occ = b.seamless || hems[k] ? occluderTest(k, field) : undefined, weight = seamWeight(field, [k], SEAM_FOLD, JOIN_FOLD);
      // (Where the body's edge comes out on the piece's own outline the fold's line runs on under it: a
      // thin line that stopped at the corner left a hair's gap there.)
      const cut = cutTest(k, field);
      const lap = (x: number, y: number): boolean => {
        const e = edgeAt(field, x, y), c = e ? cellAt(e[0], e[1]) : -1;
        return c >= 0 && !(nearest[c] >= 0 && piece[nearest[c]] === piece[k]) && !cut?.(x, y) && !ends?.(x, y);
      };
      line(k, fieldStroke(field, g, (x, y) => fold.edge(x, y) && !(occ && occ(x, y)) && !ends?.(x, y), (x, y) => (fold.clear(x, y) ? weight?.(x, y) ?? SEAM_FOLD : 0), JOIN_FOLD * SEAM_FOLD, 3, border, lap));
    } else {
      const cut = cutTest(k, field);
      line(k, cut || ends ? fieldStroke(field, g, (x, y) => !cut?.(x, y) && !ends?.(x, y), seamWeight(field, [k], SEAM_FOLD, 1), SEAM_FOLD, 3, border) : outline);
    }
  }
  return [...fills, ...lines];
}

/**
 * Depth (view space) of the nearest surface of a solid's occluders (bodies without a fill) at a
 * point of the character's picture, or −Infinity where none is: whether something there is hidden
 * by the body.
 */
export function occluderDepthAt(bodies: SolidBody[], r3: CompiledRig3d, frame: Rig3dFrame, x: number, y: number): number {
  let best = -Infinity;
  for (const b of bodies) {
    if (b.fill) continue;
    const shapes = poseShapes(b, r3, frame);
    if (!shapes.length) continue;
    const bounds = shapes.map(shapeBounds);
    if (!bounds.some((q) => x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3])) continue;
    const f = bodySdf(shapes, b.blend), end = poseLevel(b.end, r3, frame);
    const z1 = Math.max(...bounds.map((q) => q[5])), z0 = Math.min(...bounds.map((q) => q[4]));
    for (let z = z1; z > z0; ) {
      const d = f(x, y, z);
      if (d <= 0) {
        if (!end || past(end, x, y, z) < 0) best = Math.max(best, z);
        break;
      }
      z -= Math.max(0.5, d * 0.9);
    }
  }
  return best;
}

/** The screen box of a solid this frame (for tests and debugging). */
export function solidBounds(bodies: SolidBody[], r3: CompiledRig3d, frame: Rig3dFrame): [number, number, number, number] {
  const b = bodies.flatMap((x) => poseShapes(x, r3, frame).map(shapeBounds));
  return [r2(Math.min(...b.map((q) => q[0]))), r2(Math.min(...b.map((q) => q[1]))), r2(Math.max(...b.map((q) => q[2]))), r2(Math.max(...b.map((q) => q[3])))];
}
