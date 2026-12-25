import type { Value } from "./format/schema";
import { type Ease, getEasing } from "./easing";
import { interpolateValue, sampleTrack } from "./keyframes";
import {
  type Mat,
  type Vec2,
  DEG,
  angleOf,
  apply,
  applyLinear,
  clamp,
  invert,
  lerp,
  matAngle,
  multiply,
  noise1,
  seededRandom,
  sub,
  wrapAngle,
  dist,
  hashString,
} from "./math";
import { type ChannelRef, type Rig, type RigBone, type RigPart, type RigTrack, boneLocalMatrix, composeWorld, visemeVariant } from "./rig";
import { type FaceCarry, type Rig3dFrame, applyRig3d, carryRig3d, rig3dDrawOrder } from "./pose3d";
import { NO_MORPH, applyDrivers, morphOf } from "./drivers";

/** Mutable per-frame state of all character channels. */
export interface PoseState {
  bx: Float64Array;
  by: Float64Array;
  brot: Float64Array;
  bsx: Float64Array;
  bsy: Float64Array;
  bsq: Float64Array;
  /**
   * 3D rigs only, the drawing of a volume (`rig3d.foreshorten`), set by the projection every frame:
   * how much shorter (< 0) it is along the bone (`bfs`), how far along the bone a unit across it
   * goes (`bfk`, a shear) and how much narrower (< 0) it is across it (`bfw`). Together they carry
   * the plane of the bone and its joints (a torso's spine and shoulders) from its rest picture to
   * the pose's.
   */
  bfs: Float64Array;
  bfk: Float64Array;
  bfw: Float64Array;
  /** Multiplier of each bone's rotation offset and aim (1 = normal, 0 = held straight). */
  brotMix: Float64Array;
  /** 3D rigs only: turn around the vertical axis and spread sideways (degrees), see `rig3d`. */
  bturn: Float64Array;
  bspread: Float64Array;
  /**
   * The bone moved sideways and forwards (px, in its parent's space; for the hips the body's): 3D rigs
   * move it in 3D, a planted leg reaching for its foot (a weight shift); a 2D rig, drawn from the
   * side, only forwards.
   */
  bsway: Float64Array;
  bsurge: Float64Array;
  /** How far each bone hangs from its joint under gravity (0: as posed, 1: limp), see `applyHang`. */
  bhang: Float64Array;
  variant: (string | undefined)[];
  opacity: Float64Array;
  /** Morph weights per part (a shared, frozen empty object where none was written: write through `morphOf`). */
  morph: Record<string, number>[];
  ikX: Float64Array;
  ikY: Float64Array;
  ikMix: Float64Array;
  /** Which way each two-bone chain bends (> 0: the rig's `bend`, < 0: the other way). */
  ikBend: Float64Array;
  controls: Record<string, Value | undefined>;
  behaviorMix: Float64Array;
  physicsMix: Float64Array;
  /** Each deformer's channel slots (`RigDeformer.channels`: mix, then its own). */
  deform: Float64Array[];
}

export function createPoseState(rig: Rig): PoseState {
  const nb = rig.bones.length, np = rig.parts.length, ni = rig.ik.length;
  // (One block of numbers cut into the channels: a pose is made for every step of a scene's bakes,
  // and this many small arrays made one by one cost more than the pose.)
  const size = 15 * nb + np + 4 * ni + rig.behaviors.length + rig.physics.length + rig.deformers.reduce((n, d) => n + d.defaults.length, 0);
  const all = new Float64Array(size);
  let at = 0;
  const cut = (n: number, value = 0) => {
    const out = new Float64Array(all.buffer, at * 8, n);
    at += n;
    if (value) for (let i = 0; i < n; i++) out[i] = value;
    return out;
  };
  const copy = (n: number, value: (i: number) => number) => {
    const out = cut(n);
    for (let i = 0; i < n; i++) out[i] = value(i);
    return out;
  };
  return {
    bx: cut(nb),
    by: cut(nb),
    brot: cut(nb),
    bsx: cut(nb, 1),
    bsy: cut(nb, 1),
    bsq: cut(nb),
    bfs: cut(nb),
    bfk: cut(nb),
    bfw: cut(nb),
    brotMix: cut(nb, 1),
    bturn: cut(nb),
    bspread: cut(nb),
    bsway: cut(nb),
    bsurge: cut(nb),
    bhang: cut(nb),
    variant: new Array(np).fill(undefined),
    opacity: cut(np, 1),
    morph: new Array(np).fill(NO_MORPH),
    ikX: cut(ni),
    ikY: cut(ni),
    ikMix: copy(ni, (i) => rig.ik[i].mix),
    ikBend: cut(ni, 1),
    controls: {},
    behaviorMix: cut(rig.behaviors.length, 1),
    physicsMix: copy(rig.physics.length, (i) => rig.physics[i].mix),
    deform: rig.deformers.map((d) => copy(d.defaults.length, (i) => d.defaults[i])),
  };
}

export type BlendMode = "override" | "additive";

function blendNumber(cur: number, v: number, w: number, mode: BlendMode, multiplicative: boolean): number {
  if (mode === "override") return lerp(cur, v, w);
  // Multiplicative (opacity): never below 0, so two controls hiding the same part (-1 × -1) keep it hidden.
  return multiplicative ? Math.max(0, cur * lerp(1, v, w)) : cur + v * w;
}

/**
 * Can `interpolateValue` blend these two control values — numbers, hex colours, points, weight
 * records? Anything else (a name, a name against weights) is stepped.
 */
function blendable(a: Value, b: Value): boolean {
  if (typeof a === "number" || typeof b === "number") return typeof a === "number" && typeof b === "number";
  if (typeof a === "string" || typeof b === "string") return typeof a === "string" && typeof b === "string" && HEX_COLOR.test(a) && HEX_COLOR.test(b);
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b);
  return typeof a === "object" && typeof b === "object" && a !== null && b !== null;
}
const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const isWeights = (v: Value): v is Record<string, number> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Writes a value into a channel, blended with weight `w`. */
export function applyChannel(state: PoseState, ref: ChannelRef, value: Value | undefined, w: number, mode: BlendMode = "override"): void {
  if (value === undefined || w <= 0) return;
  switch (ref.kind) {
    case "bone": {
      if (typeof value !== "number") return;
      const i = ref.index;
      switch (ref.prop) {
        case "x":
          state.bx[i] = blendNumber(state.bx[i], value, w, mode, false);
          break;
        case "y":
          state.by[i] = blendNumber(state.by[i], value, w, mode, false);
          break;
        case "rotation":
          state.brot[i] = blendNumber(state.brot[i], value, w, mode, false);
          break;
        case "scaleX":
          state.bsx[i] = blendNumber(state.bsx[i], value, w, mode, true);
          break;
        case "scaleY":
          state.bsy[i] = blendNumber(state.bsy[i], value, w, mode, true);
          break;
        case "squash":
          state.bsq[i] = blendNumber(state.bsq[i], value, w, mode, false);
          break;
        case "rotationMix":
          state.brotMix[i] = blendNumber(state.brotMix[i], value, w, mode, false);
          break;
        case "turn":
          state.bturn[i] = blendNumber(state.bturn[i], value, w, mode, false);
          break;
        case "spread":
          state.bspread[i] = blendNumber(state.bspread[i], value, w, mode, false);
          break;
        case "sway":
          state.bsway[i] = blendNumber(state.bsway[i], value, w, mode, false);
          break;
        case "surge":
          state.bsurge[i] = blendNumber(state.bsurge[i], value, w, mode, false);
          break;
        case "hang":
          state.bhang[i] = blendNumber(state.bhang[i], value, w, mode, false);
          break;
        // (`clipMix` is not a pose value: `evaluatePose` scales the clips' motion with it.)
      }
      return;
    }
    case "part":
      if (ref.prop === "variant") {
        if (typeof value === "string" && w >= 0.5) state.variant[ref.index] = value;
      } else if (typeof value === "number") {
        state.opacity[ref.index] = blendNumber(state.opacity[ref.index], value, w, mode, true);
      }
      return;
    case "morph": {
      if (typeof value !== "number") return;
      const m = morphOf(state, ref.index);
      m[ref.shape] = blendNumber(m[ref.shape] ?? 0, value, w, mode, false);
      return;
    }
    case "ik": {
      if (typeof value !== "number") return;
      if (ref.prop === "bend") {
        if (w >= 0.5) state.ikBend[ref.index] = value < 0 ? -1 : 1;
        return;
      }
      const arr = ref.prop === "x" ? state.ikX : ref.prop === "y" ? state.ikY : state.ikMix;
      arr[ref.index] = blendNumber(arr[ref.index], value, w, mode, false);
      return;
    }
    case "control": {
      const cur = state.controls[ref.name];
      // Weights per name fade in from nothing or from the name shown (a clip's own face, over the
      // rest face or another clip's).
      if (w < 1 && isWeights(value) && (cur === undefined || cur === null || typeof cur === "string")) {
        state.controls[ref.name] = interpolateValue(typeof cur === "string" ? { [cur]: 1 } : {}, value, w);
        return;
      }
      // Values that cannot be blended (a pose or view name, a name against weights, null) switch at
      // half weight like variants do; blendable ones (numbers, colours, points, weights) interpolate.
      if (w >= 1 || cur === undefined || cur === null || value === null || !blendable(cur, value)) {
        if (w >= 0.5 || cur === undefined) state.controls[ref.name] = value;
        return;
      }
      state.controls[ref.name] = interpolateValue(cur, value, w);
      return;
    }
    case "behavior":
      if (typeof value === "number") state.behaviorMix[ref.index] = blendNumber(state.behaviorMix[ref.index], value, w, mode, false);
      return;
    case "physics":
      if (typeof value === "number") state.physicsMix[ref.index] = blendNumber(state.physicsMix[ref.index], value, w, mode, false);
      return;
    case "deformer": {
      if (typeof value !== "number") return;
      const arr = state.deform[ref.index];
      arr[ref.slot] = blendNumber(arr[ref.slot], value, w, mode, false);
      return;
    }
  }
}

// ---------------------------------------------------------------------------
// Clip instances (the mixer)
// ---------------------------------------------------------------------------

export interface ClipInstance {
  clip: string;
  start: number;
  /** End time (Infinity = forever). */
  end: number;
  speed: number;
  loop: boolean;
  fadeIn: number;
  fadeOut: number;
  layer: number;
  blend: BlendMode;
  weight: number;
  /**
   * Stride scale (default 1): the clip's foot IK targets along the step (`ik.<chain>.x`) are drawn
   * this many times as far from the middle of their travel. A `walkTo` of a 2.5D rig seen at an
   * angle sets it so a planted foot keeps its place in the picture without the legs whirling.
   */
  stride?: number;
  /**
   * The clip's own time follows this curve over the instance instead of running evenly (the same
   * amount of it by the end): an eased `walkTo` sets it, so that the steps — or the wheels — keep
   * to the ground covered, slow where the move is slow. Needs a finite `end`, or `easeSpan`.
   */
  ease?: Ease;
  /**
   * Seconds the `ease` curve runs over (default: the instance's own length). An eased `walkTo` sets
   * it, so that a walk cut short (a fall under way) keeps the steps it had taken up to there.
   */
  easeSpan?: number;
  /** Seconds into the clip the instance starts at (default 0): `play.from`. */
  offset?: number;
  /**
   * Spans `[from, to]` (seconds) in which the clip's time runs backwards: a `walkTo` whose actor is
   * turned (`face`) against the way it goes steps backwards, its planted feet still under it.
   */
  backward?: [number, number][];
}

/** The middle of a track's values (where a stride scale is taken about), cached per track. */
const centres = new WeakMap<object, number>();
function trackCentre(track: { v: unknown }[]): number {
  let c = centres.get(track);
  if (c === undefined) {
    const vs = track.map((k) => k.v).filter((v): v is number => typeof v === "number");
    c = vs.length ? (Math.min(...vs) + Math.max(...vs)) / 2 : 0;
    centres.set(track, c);
  }
  return c;
}

const smooth = getEasing("sineInOut");

/** Half-life (seconds) of the speed a fading clip carries on with (see `evaluatePose`). */
export const RELEASE_HALFLIFE = 0.05;
const RELEASE_DECAY = Math.LN2 / RELEASE_HALFLIFE;
/** The step over which a fading clip's speed is measured. */
const RELEASE_DT = 1 / 60;

export function clipInstanceWeight(inst: ClipInstance, t: number): number {
  if (t < inst.start || t > inst.end) return 0;
  const fi = inst.fadeIn > 0 ? clamp((t - inst.start) / inst.fadeIn, 0, 1) : 1;
  const fo = inst.fadeOut > 0 && Number.isFinite(inst.end) ? clamp((inst.end - t) / inst.fadeOut, 0, 1) : 1;
  return inst.weight * smooth(Math.min(fi, fo));
}

export function clipLocalTime(inst: ClipInstance, duration: number, t: number): number {
  const span = inst.easeSpan ?? inst.end - inst.start;
  const runAt = (at: number) => (inst.ease !== undefined && span > 0 && Number.isFinite(span) ? getEasing(inst.ease)(clamp((at - inst.start) / span, 0, 1)) * span : at - inst.start);
  let run = runAt(t);
  if (inst.backward) {
    for (const [a, b] of inst.backward) if (t > a) run -= 2 * (runAt(Math.min(t, b)) - runAt(a));
    if (inst.loop) {
      const local = (run * inst.speed + (inst.offset ?? 0)) % duration;
      return local < 0 ? local + duration : local;
    }
  }
  const local = Math.max(0, run * inst.speed + (inst.offset ?? 0));
  if (inst.loop) return local % duration;
  return Math.min(local, duration);
}

// ---------------------------------------------------------------------------
// World transforms
// ---------------------------------------------------------------------------

/**
 * Computes world matrices (character space).
 *
 * Squash & stretch is local: it deforms the bone's own art and moves where its children are
 * attached, but children are never scaled or sheared by it (a squashing body must not distort
 * the head). Regular `scaleX` / `scaleY` still inherit normally.
 */
export function computeWorld(rig: Rig, s: PoseState, out: Mat[] = []): Mat[] {
  const basis: Mat[] = [];
  for (const b of rig.bones) {
    const i = b.index;
    const local = boneLocalMatrix(b, s.bx[i], s.by[i], s.brot[i], s.bsx[i], s.bsy[i], 0);
    const parentWorld = b.parent >= 0 ? out[b.parent] : undefined;
    const parentBasis = b.parent >= 0 ? basis[b.parent] : undefined;
    let m = composeWorld(b, parentBasis, local, b.rotation + s.brot[i]);
    if (parentWorld && parentWorld !== parentBasis) {
      const p = apply(parentWorld, [local[4], local[5]]);
      m = [m[0], m[1], m[2], m[3], p[0], p[1]];
    }
    basis[i] = m;
    const sq = 1 + Math.max(-0.9, s.bsq[i]), fs = 1 + Math.max(-0.9, s.bfs[i]), fk = s.bfk[i], fw = 1 + Math.max(-0.9, s.bfw[i]);
    out[i] = sq === 1 && fs === 1 && fk === 0 && fw === 1 ? m : multiply(m, [sq * fs, 0, fk, fw / sq, 0, 0]);
  }
  return out;
}

/** The most a hanging bone bends at its joint (degrees): a limp wrist folds about a right angle, no further. */
const HANG_MAX = 95;
/** Within this many degrees of pointing straight up, a hanging bone's bend fades out (it could fall either way). */
const HANG_UP = 10;

/**
 * `bones.<id>.hang`: bones that hang from their joint under gravity (a limp wrist, a drooping ear) —
 * each is turned in the picture from where the pose points it towards straight down (character
 * space, +y), the shorter way, by `hang` (0..1) of the angle, at most `HANG_MAX`°. It is done on the
 * posed and projected skeleton, so a hand hangs down from every angle a 2.5D rig is drawn from
 * (a wrist keyed with `rotation` bends one way in the picture whatever the view). A bone pointing
 * without a length (a hand) hangs as the continuation of its parent. A bone pointing
 * nearly straight up could fall either way: its bend fades to nothing there, so it never flips.
 * The world matrices are kept up to date. Returns whether a bone moved.
 */
function applyHang(rig: Rig, s: PoseState, world: Mat[]): boolean {
  let moved = false;
  // The signed angle from a bone's drawn direction to straight down (picture: y down), −180..180.
  const toDown = (b: RigBone): number => {
    // The direction as drawn: the bone's own axis; a bone without a length (a hand at the end of a
    // forearm) continues its parent — the parent's rest direction, carried by the bone's matrix.
    let v: Vec2 = [1, 0];
    if (b.length <= 0 && b.parent >= 0) {
      const p = rig.bones[b.parent].setupWorld;
      v = [b.setupWorldInv[0] * p[0] + b.setupWorldInv[2] * p[1], b.setupWorldInv[1] * p[0] + b.setupWorldInv[3] * p[1]];
    }
    const m = world[b.index];
    const d = 90 - (Math.atan2(m[1] * v[0] + m[3] * v[1], m[0] * v[0] + m[2] * v[1]) * 180) / Math.PI;
    return d - 360 * Math.round(d / 360);
  };
  for (const b of rig.bones) {
    const h = clamp(s.bhang[b.index] + (b.hang ?? 0), 0, 1);
    if (h <= 0) continue;
    const d = toDown(b);
    const up = clamp((180 - Math.abs(d)) / HANG_UP, 0, 1);
    const turn = clamp(d, -HANG_MAX, HANG_MAX) * h * up * up * (3 - 2 * up);
    if (Math.abs(turn) < 1e-6) continue;
    // Turned in the picture: which way the bone's own rotation goes there depends on the mirroring
    // above it (a flipped parent, a projected limb), so the turn is checked and taken the other way
    // when it led away from down.
    // (A bone that hangs by itself — `hang` in the skeleton — stays within its own limits.)
    const within = (v: number) => (b.hang && b.limits ? clamp(v, b.limits[0], b.limits[1]) : v);
    const rest = s.brot[b.index];
    s.brot[b.index] = within(rest + turn);
    computeWorld(rig, s, world);
    if (Math.abs(toDown(b)) > Math.abs(d)) {
      s.brot[b.index] = within(rest - turn);
      computeWorld(rig, s, world);
    }
    moved = true;
  }
  return moved;
}

/** Rotates bone `i` so that its world rotation changes by `deltaDeg`. */
function rotateWorld(rig: Rig, s: PoseState, world: Mat[], i: number, deltaDeg: number): void {
  const p = rig.bones[i].parent;
  const flip = p >= 0 && world[p][0] * world[p][3] - world[p][1] * world[p][2] < 0 ? -1 : 1;
  s.brot[i] += deltaDeg * flip;
}

const origin = (m: Mat): Vec2 => [m[4], m[5]];
const tip = (rig: Rig, world: Mat[], i: number): Vec2 => apply(world[i], [rig.bones[i].length, 0]);

// ---------------------------------------------------------------------------
// IK
// ---------------------------------------------------------------------------

function solveTwoBone(rig: Rig, s: PoseState, world: Mat[], a: number, b: number, target: Vec2, bend: 1 | -1, mix: number): void {
  const pa = origin(world[a]);
  const pb = origin(world[b]);
  const pt = tip(rig, world, b);
  const l1 = dist(pa, pb);
  const l2 = dist(pb, pt);
  if (l1 < 1e-6 || l2 < 1e-6) return;
  const d = clamp(dist(pa, target), Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  const base = angleOf(sub(target, pa));
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const a1 = base - bend * (Math.acos(cosA) / DEG);
  const delta1 = wrapAngle(a1 - angleOf(sub(pb, pa))) * mix;
  rotateWorld(rig, s, world, a, delta1);
  computeWorld(rig, s, world);
  const pb2 = origin(world[b]);
  const delta2 = wrapAngle(angleOf(sub(target, pb2)) - angleOf(sub(tip(rig, world, b), pb2))) * mix;
  rotateWorld(rig, s, world, b, delta2);
  computeWorld(rig, s, world);
}

/**
 * A three-bone chain folding as a zigzag (a quadruped's hind leg: thigh, gaskin, cannon): the last
 * bone keeps its angle to the first, so the chain is a two-bone one whose first bone is the first
 * and the last bones laid end to end and whose second is the middle bone — the stifle and the hock
 * open and close together. Neither joint passes the straight line: the chain stops 6° short of
 * the stretch that would bend its second joint backwards and of the fold that would turn its first
 * joint inside out, so the leg stays a lightning bolt.
 */
function solveZigzag(rig: Rig, s: PoseState, world: Mat[], a: number, b: number, c: number, target: Vec2, bend: 1 | -1, mix: number): void {
  const pa = origin(world[a]), pb = origin(world[b]), pc = origin(world[c]), pt = tip(rig, world, c);
  const v1: Vec2 = [pb[0] - pa[0] + pt[0] - pc[0], pb[1] - pa[1] + pt[1] - pc[1]];
  const l1 = Math.hypot(v1[0], v1[1]), l2 = dist(pb, pc);
  if (l1 < 1e-6 || l2 < 1e-6) return;
  // The first and the last bones' angles to the line they make together: how far the chain's own
  // turn (0 stretched, 180 folded flat) is from each joint's.
  const dt = bend * wrapAngle(angleOf(sub(pb, pa)) - angleOf(v1)), dc = bend * wrapAngle(angleOf(sub(pt, pc)) - angleOf(v1));
  const reach = (turn: number) => Math.sqrt(Math.max(0, l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(turn * DEG)));
  const far = Math.min(l1 + l2 - 1e-4, reach(Math.max(0, dt, dc) + 6)), near = Math.max(Math.abs(l1 - l2) + 1e-4, reach(174 + Math.min(0, dt, dc)));
  const d = clamp(dist(pa, target), Math.min(near, far), far);
  const base = angleOf(sub(target, pa));
  const a1 = base - bend * (Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)) / DEG);
  const a2 = base + bend * (Math.acos(clamp((l2 * l2 + d * d - l1 * l1) / (2 * l2 * d), -1, 1)) / DEG);
  const delta1 = wrapAngle(a1 - angleOf(v1)) * mix;
  // (The middle bone turns with the first: what is left is its own turn, and the last bone's back.)
  const delta2 = wrapAngle(a2 - angleOf(sub(pc, pb)) - delta1 / (mix || 1)) * mix;
  rotateWorld(rig, s, world, a, delta1);
  rotateWorld(rig, s, world, b, delta2);
  rotateWorld(rig, s, world, c, -delta2);
  computeWorld(rig, s, world);
}

/** The bend (1 / -1) whose elbow lies most in direction `from` (unit vector) from the target. */
function elbowSide(rig: Rig, world: Mat[], a: number, b: number, target: Vec2, from: Vec2): 1 | -1 {
  const pa = origin(world[a]), pb = origin(world[b]);
  const l1 = dist(pa, pb), l2 = dist(pb, tip(rig, world, b));
  if (l1 < 1e-6 || l2 < 1e-6) return 1;
  const d = clamp(dist(pa, target), Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  const base = angleOf(sub(target, pa));
  const A = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)) / DEG;
  const score = (bend: number) => {
    const ang = (base - bend * A) * DEG;
    const elbow: Vec2 = [pa[0] + Math.cos(ang) * l1, pa[1] + Math.sin(ang) * l1];
    const v = sub(elbow, target), l = Math.hypot(v[0], v[1]) || 1;
    return (v[0] * from[0] + v[1] * from[1]) / l;
  };
  return score(1) >= score(-1) ? 1 : -1;
}

function solveFabrik(rig: Rig, s: PoseState, world: Mat[], chain: number[], target: Vec2, mix: number): void {
  const n = chain.length;
  const pts: Vec2[] = chain.map((i) => origin(world[i]));
  pts.push(tip(rig, world, chain[n - 1]));
  const lens = pts.slice(1).map((p, k) => dist(p, pts[k]));
  const total = lens.reduce((x, y) => x + y, 0);
  const root = pts[0];
  if (dist(root, target) >= total) {
    for (let k = 0; k < n; k++) {
      const dir = sub(target, pts[k]);
      const l = Math.hypot(dir[0], dir[1]) || 1;
      pts[k + 1] = [pts[k][0] + (dir[0] / l) * lens[k], pts[k][1] + (dir[1] / l) * lens[k]];
    }
  } else {
    for (let iter = 0; iter < 12; iter++) {
      pts[n] = target;
      for (let k = n - 1; k >= 0; k--) {
        const dir = sub(pts[k], pts[k + 1]);
        const l = Math.hypot(dir[0], dir[1]) || 1;
        pts[k] = [pts[k + 1][0] + (dir[0] / l) * lens[k], pts[k + 1][1] + (dir[1] / l) * lens[k]];
      }
      pts[0] = root;
      for (let k = 0; k < n; k++) {
        const dir = sub(pts[k + 1], pts[k]);
        const l = Math.hypot(dir[0], dir[1]) || 1;
        pts[k + 1] = [pts[k][0] + (dir[0] / l) * lens[k], pts[k][1] + (dir[1] / l) * lens[k]];
      }
      if (dist(pts[n], target) < 0.01) break;
    }
  }
  for (let k = 0; k < n; k++) {
    const i = chain[k];
    const from = origin(world[i]);
    const next = k < n - 1 ? origin(world[chain[k + 1]]) : tip(rig, world, i);
    const delta = wrapAngle(angleOf(sub(pts[k + 1], from)) - angleOf(sub(next, from))) * mix;
    rotateWorld(rig, s, world, i, delta);
    computeWorld(rig, s, world);
  }
}

// ---------------------------------------------------------------------------
// Behaviors
// ---------------------------------------------------------------------------

/** The seed a behaviour runs on: its character's seed (a scene actor's `seed`, by default its id) and its own id. */
export function behaviorSeed(seed: number | string, id: string): number {
  return ((typeof seed === "string" ? hashString(seed) : seed) ^ hashString(id)) >>> 0;
}

/**
 * When the blinks scheduled from a seed begin, up to `until` (seconds on the behaviour's clock): a
 * seeded random sequence, the same in every render. Each lasts `duration`.
 */
export function blinkTimes(seed: number, interval: [number, number], duration: number, until: number): number[] {
  const rand = seededRandom(seed);
  const out: number[] = [];
  let at = lerp(interval[0], interval[1], rand()) * 0.5;
  // (Each step at least a millisecond: a zero or negative interval never stalls the loop.)
  while (at <= until) {
    out.push(at);
    at += Math.max(1e-3, duration + lerp(interval[0], interval[1], rand()));
  }
  return out;
}

/** Is a blink happening at time t? Blinks are scheduled from a seeded random sequence (`blinkTimes`). */
export function isBlinking(seed: number, interval: [number, number], duration: number, t: number): boolean {
  const rand = seededRandom(seed);
  let at = lerp(interval[0], interval[1], rand()) * 0.5;
  // (Each step at least a millisecond: a zero or negative interval never stalls the loop.)
  while (at <= t) {
    if (t < at + duration) return true;
    at += Math.max(1e-3, duration + lerp(interval[0], interval[1], rand()));
  }
  return false;
}

/** Channels that direct tracks add on top of clips (offsets) instead of overriding. */
export function isLayeredChannel(ref: ChannelRef): boolean {
  return (
    ref.kind === "bone" ||
    ref.kind === "morph" ||
    (ref.kind === "ik" && ref.prop !== "mix") ||
    (ref.kind === "part" && ref.prop === "opacity") ||
    (ref.kind === "deformer" && ref.slot !== 0)
  );
}

// ---------------------------------------------------------------------------
// Full evaluation
// ---------------------------------------------------------------------------

export interface CharacterInput {
  time: number;
  clips?: ClipInstance[];
  /** Direct tracks (absolute time). */
  tracks?: RigTrack[];
  seed?: number | string;
  /**
   * What time 0 is on the clock the behaviours run on (seconds, default 0): blinks, breathing and
   * sway are taken at `time + clock`, so a film cut into several scenes (each from its own time 0)
   * keeps them going across its cuts.
   */
  clock?: number;
  /**
   * Resolved aim targets per aim control (character space), overriding the control channel.
   * `weight` fades the aim in/out for smooth target changes.
   */
  aim?: Record<string, { point: Vec2; weight: number } | null>;
  /** Extra IK target offsets (character space), e.g. feet planted on sloped ground. */
  ikOffset?: Record<string, Vec2>;
  /**
   * Absolute IK targets (character space) per chain, e.g. feet on a bicycle's pedals: the chain
   * aims at `point` with at least `weight` mix, blending from its own target. On a 2.5D rig a
   * two-bone chain of 3D bones (not a leg) is solved in 3D (`applyRig3d`), its channel values
   * blended with the pose's by the weight — the target on the plane through the chain's root
   * parallel to the picture, or at `depth` (view space, `viewPoint`'s third coordinate: a hand kept
   * as far in front of the body as it was).
   */
  ikTarget?: Record<string, { point: Vec2; weight: number; from?: Vec2; depth?: number }>;
  /** Control values set from outside the tracks (the scene sets `side` from the actor's facing). */
  controls?: Record<string, Value>;
  /**
   * Switch part variants set from outside the tracks, over clips and controls (the scene shows a
   * holding hand's `grip` while it holds a prop): part id → variant.
   */
  variants?: Record<string, string>;
  /**
   * A 2.5D rig's arms: how the picture-space face clearance moved each one off the head a moment
   * before (`FaceCarry`: the frame's `face`, per `CompiledRig3d.clear` entry, and the time since) — the
   * way is kept and the turn changes at a bounded speed (a scene passes it from its bake; without it
   * every frame takes the cheaper way on its own).
   */
  face?: FaceCarry;
  /**
   * A 2.5D rig's arms left where they are posed by the picture-space face clearance, per
   * `CompiledRig3d.clear` entry (0: kept clear … 1: left alone), like an arm a clip moves. A scene
   * frees the arm whose hand holds a prop fitted to the head — a cup at the lips, a phone at the
   * ear: that hand is in front of the face on purpose.
   */
  faceFree?: number[];
  /**
   * `false`: the arms of a 2.5D rig are left where the clips put them, out of nothing — no body, face
   * or torso clearance. For a step that only looks at the legs (the foot locking's bake).
   */
  clearArms?: boolean;
}

export interface EvaluatedPose {
  state: PoseState;
  world: Mat[];
  /** This frame's draw order when it differs from the rig's (2.5D rigs: limbs in front of the body). */
  drawOrder?: RigPart[];
  /** The 2.5D projection of this frame (posed 3D bones and the view): solids are drawn from it. */
  frame3d?: Rig3dFrame;
  /** What the rig's drivers added to their targets (taken back when they run again after physics). */
  driven?: { ref: ChannelRef; delta: number }[];
}

/** The bones the legs' IK chains hang from (`hips`): the parents of the chains that stand on the floor. */
const hipsOf = new WeakMap<Rig, Set<number>>();
function hipBones(rig: Rig): Set<number> {
  let out = hipsOf.get(rig);
  if (!out) {
    out = new Set(rig.ik.filter((k) => /^(foot|leg|paw)/i.test(k.id)).map((k) => rig.bones[k.bones[0]].parent).filter((b) => b >= 0));
    hipsOf.set(rig, out);
  }
  return out;
}
const isHips = (rig: Rig, ref: ChannelRef): boolean => ref.kind === "bone" && hipBones(rig).has(ref.index);
/** Does a clip pose the legs or move the whole body (a jump, a dance)? */
const legClips = new WeakMap<object, boolean>();
function movesLegs(rig: Rig, clip: Rig["clips"][string]): boolean {
  let out = legClips.get(clip);
  if (out === undefined) {
    const legs = new Set(rig.ik.filter((k) => /^(foot|leg|paw)/i.test(k.id)).flatMap((k) => k.bones));
    const hips = hipBones(rig);
    out = clip.tracks.some(({ ref }) => (ref.kind === "ik" && /^(foot|leg|paw)/i.test(rig.ik[ref.index].id)) || (ref.kind === "bone" && (legs.has(ref.index) || [...hips].some((h) => rig.bones[h].parent === ref.index))));
    legClips.set(clip, out);
  }
  return out;
}

/**
 * Evaluates steps 1–7 of the pipeline (everything except baked physics).
 * `resolveAim` converts non-point aim values (e.g. actor ids) into character-space points.
 */
export function evaluatePose(
  rig: Rig,
  input: CharacterInput,
  resolveAim?: (value: Value) => Vec2 | null,
): EvaluatedPose {
  const s = createPoseState(rig);
  const t = input.time;
  const seed = typeof input.seed === "string" ? hashString(input.seed) : (input.seed ?? 0);

  // 2. Clip layers.
  const active = (input.clips ?? [])
    .map((inst, order) => ({ inst, order, w: clipInstanceWeight(inst, t) }))
    .filter((e) => e.w > 0 && rig.clips[e.inst.clip])
    .sort((a, b) => a.inst.layer - b.inst.layer || a.inst.start - b.inst.start || a.order - b.order);
  // The hips belong to the walk: a gesture played over a locomotion clip (one with a `stride`) that
  // leaves the legs alone does not take the hips over (the walk's bob, its weight over the planted foot).
  const strides = active.map(({ inst }) => (rig.clips[inst.clip].stride ?? 0) > 0);
  for (const [n, { inst, w }] of active.entries()) {
    const clip = rig.clips[inst.clip];
    let walking = 0;
    if (!strides[n]) for (let m = 0; m < n; m++) if (strides[m]) walking = Math.max(walking, active[m].w);
    const upper = walking > 0 && !movesLegs(rig, clip);
    const k = inst.stride ?? 1;
    const at = (tt: number, tr: (typeof clip.tracks)[number]) => {
      let v = sampleTrack(tr.track, clipLocalTime(inst, clip.duration, tt));
      if (k !== 1 && tr.ref.kind === "ik" && tr.ref.prop === "x" && typeof v === "number") {
        const c = trackCentre(tr.track as never);
        v = c + (v - c) * k;
      }
      return v;
    };
    // Fading out, a clip is let go (dead blending, Holden 2023): from where its fade starts it
    // carries on the way it was moving, slowing to a stop (`RELEASE_HALFLIFE`), while its weight
    // falls — it is not played on underneath: a wave ending mid-swing follows through and settles
    // into the next pose instead of swinging on as it fades, and two moving cycles never mix. (Not a
    // locomotion cycle — a clip with a `stride`: its steps keep to the ground still being covered
    // while it fades, as the actor slows.)
    // Only a clip cut short — a loop, or one ended before its last key — is let go: one played to
    // its end fades out on its own last motion, as drawn.
    let from = Number.isFinite(inst.end) && inst.fadeOut > 0 && !(clip.stride > 0) ? Math.max(inst.start, inst.end - inst.fadeOut) : Infinity;
    if (from < Infinity && (from < inst.start + RELEASE_DT || (!inst.loop && clipLocalTime(inst, clip.duration, inst.end) >= clip.duration - 1e-3))) from = Infinity;
    const released = t > from;
    const glide = released ? (1 - Math.exp(-RELEASE_DECAY * (t - from))) / RELEASE_DECAY : 0;
    for (const tr of clip.tracks) {
      let v = at(released ? from : t, tr);
      if (released && typeof v === "number") {
        const before = at(from - RELEASE_DT, tr);
        if (typeof before === "number") v += ((v - before) / RELEASE_DT) * glide;
      }
      applyChannel(s, tr.ref, v, upper && isHips(rig, tr.ref) ? w * (1 - walking) : w, inst.blend);
    }
  }

  // 3. Direct tracks.
  // Numeric offset channels layer additively on top of clips; everything else overrides. A variant
  // set here (a `set parts.<id>.variant`: a blink closing the eyes over an emotion's eyes) is what
  // the scene asked for explicitly: the pose controls below do not take it back.
  const setVariants = new Set<number>();
  // A bone's `clipMix` (a direct track, 1 by default) first: how much of the clips' motion the bone
  // keeps — at 0 the clips do not move it at all (an arm held on a tray while the body walks), and
  // the direct tracks below pose it alone.
  for (const tr of input.tracks ?? []) {
    if (tr.ref.kind !== "bone" || tr.ref.prop !== "clipMix") continue;
    const v = sampleTrack(tr.track, t);
    if (typeof v !== "number" || v >= 1) continue;
    const k = Math.max(0, v), i = tr.ref.index;
    s.bx[i] *= k; s.by[i] *= k; s.brot[i] *= k; s.bsq[i] *= k; s.bturn[i] *= k; s.bspread[i] *= k; s.bsway[i] *= k; s.bsurge[i] *= k; s.bhang[i] *= k;
    s.bsx[i] = 1 + (s.bsx[i] - 1) * k; s.bsy[i] = 1 + (s.bsy[i] - 1) * k;
  }
  for (const tr of input.tracks ?? []) {
    if (tr.ref.kind === "bone" && tr.ref.prop === "clipMix") continue;
    const v = sampleTrack(tr.track, t);
    applyChannel(s, tr.ref, v, 1, isLayeredChannel(tr.ref) ? "additive" : "override");
    if (tr.ref.kind === "part" && tr.ref.prop === "variant" && typeof v === "string") setVariants.add(tr.ref.index);
  }

  for (const [k, v] of Object.entries(input.controls ?? {})) if (k in rig.controls) s.controls[k] = v;
  // 4. Pose and viseme controls.
  const speaking: { parts: number[]; yields: Record<string, number>; w: number }[] = [];
  for (const control of Object.values(rig.controls)) {
    const value = s.controls[control.name];
    if (value === undefined || value === null) continue;
    if (control.type === "pose") {
      const weights: Record<string, number> =
        typeof value === "string" ? { [value]: 1 } : typeof value === "object" && !Array.isArray(value) ? value : {};
      if (control.take) {
        // Half way between two poses (what is missing from a whole weight is the rest pose's).
        const ws = Object.values(weights).map((w) => clamp(w, 0, 1)), sum = ws.reduce((a, w) => a + w, 0), all = Math.max(1, sum);
        const mixed = 1 - ws.reduce((a, w) => a + (w / all) ** 2, 0) - ((all - sum) / all) ** 2;
        if (mixed > 1e-6) for (const { ref, value: v } of control.take) applyChannel(s, ref, v, Math.min(1, mixed * 2), "additive");
      }
      let best: Record<string, number> = {};
      for (const [name, w] of Object.entries(weights)) {
        const entries = control.poses[name];
        if (!entries || w <= 0) continue;
        for (const { ref, value: v } of entries) {
          if (typeof v === "number") applyChannel(s, ref, v, w, control.override ? "override" : "additive");
          else if (ref.kind === "part" && typeof v === "string") {
            const key = String(ref.index);
            if ((best[key] ?? 0) < w && w >= 0.5 && !setVariants.has(ref.index)) {
              best[key] = w;
              s.variant[ref.index] = v;
            }
          } else applyChannel(s, ref, v, w, "override");
        }
      }
    } else if (control.type === "viseme") {
      // A viseme letter, or a weight blend such as { C: 0.3, D: 0.7 } (smooth transitions).
      const weights: Record<string, number> =
        typeof value === "string" ? { [value]: 1 } : typeof value === "object" && !Array.isArray(value) ? value : {};
      for (const index of control.parts) {
        const part = rig.parts[index];
        if (part.type === "switch") {
          let best = "";
          let bw = 0;
          for (const [v, w] of Object.entries(weights)) if (w > bw) [best, bw] = [v, w];
          const variant = best ? visemeVariant(control, part, best) : undefined;
          if (variant !== undefined) s.variant[index] = variant;
        } else if (part.type === "morph") {
          const m = morphOf(s, index);
          for (const [v, w] of Object.entries(weights)) {
            const shape = visemeVariant(control, part, v);
            if (shape !== undefined && w > 0) m[shape] = (m[shape] ?? 0) + w;
          }
        }
      }
      if (control.yield) {
        const w = clamp(Object.entries(weights).reduce((a, [v, x]) => a + (v === "X" || control.map[v] === "X" ? 0 : Math.max(0, x)), 0), 0, 1);
        if (w > 0) speaking.push({ parts: control.parts, yields: control.yield, w });
      }
    }
  }

  // An expression's own mouth gives way to speech (whatever the order of the controls).
  for (const { parts, yields, w } of speaking)
    for (const index of parts) {
      const m = s.morph[index];
      if (m) for (const [shape, y] of Object.entries(yields)) if (m[shape]) m[shape] *= 1 - y * w;
    }

  // 4b. Variants set by the scene (a holding hand), over whatever the clips and controls chose.
  for (const [id, v] of Object.entries(input.variants ?? {})) {
    const index = rig.partIndex.get(id);
    const part = index !== undefined ? rig.parts[index] : undefined;
    if (part?.type === "switch" && v in part.variants) s.variant[index!] = v;
  }

  // 5. Behaviors, on their own clock (the film's, when the scene is a part of one).
  const bt = t + (input.clock ?? 0);
  rig.behaviors.forEach((b, k) => {
    const mix = s.behaviorMix[k];
    if (mix <= 0) return;
    const bseed = behaviorSeed(seed, b.id);
    if (b.type === "blink") {
      const part = rig.parts[b.part];
      const current = s.variant[b.part] ?? (part.type === "switch" ? part.default : undefined);
      if (current === b.open && mix >= 0.5 && isBlinking(bseed, b.interval, b.duration, bt)) s.variant[b.part] = b.closed;
    } else if (b.type === "breathe") {
      s.bsq[b.bone] += b.amount * Math.sin((2 * Math.PI * bt) / b.period) * mix;
    } else if (b.type === "sway") {
      const phase = (bseed % 1000) / 1000;
      s.brot[b.bone] += b.angle * mix * (0.7 * Math.sin(2 * Math.PI * (bt / b.period + phase)) + 0.3 * noise1(bseed, bt / b.period * 2));
    }
  });

  // 6. Rotation mix (e.g. a head kept straight in a front view), limits + FK.
  for (const b of rig.bones) {
    if (s.brotMix[b.index] !== 1) s.brot[b.index] *= clamp(s.brotMix[b.index], 0, 1);
    if (b.limits) s.brot[b.index] = clamp(s.brot[b.index], b.limits[0], b.limits[1]);
    // (A rig drawn from the side only: forwards is to the right.)
    if (!rig.rig3d) s.bx[b.index] += s.bsurge[b.index];
  }
  const world = computeWorld(rig, s);
  // 6b. A 2.5D rig: its bones posed in 3D and projected for the current view.
  let frame3d: Rig3dFrame | undefined;
  if (rig.rig3d) {
    // An arm moved by a playing clip (authored motion: a wave, a drink) is exempt from the
    // picture-space face clearance by that clip's weight, fading with it — unless the clip asks to be
    // kept clear (`clear`). Direct tracks are always kept clear.
    let faceExempt: number[] | undefined;
    for (const { inst, w } of active) {
      const clip = rig.clips[inst.clip];
      if (clip.clear) continue;
      rig.rig3d.clear.forEach((cl, i) => {
        const moves = clip.tracks.some((tr) => {
          if (tr.ref.kind !== "bone") return false;
          // The arm's bones: the upper one, the lower one and what hangs from it (the hand).
          if (tr.ref.index === cl.upper) return true;
          for (let b = tr.ref.index; b >= 0; b = rig.bones[b].parent) if (b === cl.lower) return true;
          return false;
        });
        if (moves) (faceExempt ??= rig.rig3d!.clear.map(() => 0))[i] = Math.max(faceExempt[i], clamp(w, 0, 1));
      });
    }
    if (input.faceFree?.some((w) => w > 0)) faceExempt = rig.rig3d.clear.map((_, i) => Math.max(faceExempt?.[i] ?? 0, clamp(input.faceFree![i] ?? 0, 0, 1)));
    frame3d = applyRig3d(rig, rig.rig3d, s, world, input.ikTarget, input.ikOffset, faceExempt, input.face, input.clearArms);
    computeWorld(rig, s, world);
  }
  // 6c. Hanging bones (`hang`): turned towards straight down in the picture.
  // (The 3D bones among them take their solids along.)
  const unhung = frame3d ? world.slice() : world;
  if (applyHang(rig, s, world) && frame3d) frame3d = carryRig3d(rig.rig3d!, frame3d, unhung, world);

  // 7. IK.
  rig.ik.forEach((k, i) => {
    // A leg the 2.5D pass placed in the side plane is done (its mix stays on: springs on it give way),
    // and so is a held limb of 3D bones it reached in 3D (the drawn limb is posed on the 3D bones).
    if (frame3d?.sideIk.includes(i) || frame3d?.ik3d.includes(i)) return;
    const held = input.ikTarget?.[k.id];
    const w = held ? clamp(held.weight, 0, 1) : 0;
    const mix = Math.max(clamp(s.ikMix[i], 0, 1), w);
    if (mix <= 0) return;
    const extra = input.ikOffset?.[k.id];
    let target: Vec2 = [k.restTarget[0] + s.ikX[i] + (extra?.[0] ?? 0), k.restTarget[1] + s.ikY[i] + (extra?.[1] ?? 0)];
    if (held) target = [target[0] + (held.point[0] - target[0]) * w, target[1] + (held.point[1] - target[1]) * w];
    let bend = (s.ikBend[i] < 0 ? -k.bend : k.bend) as 1 | -1;
    // Held with a direction (where the forearm comes from at a grip, e.g. from below): the upper arm
    // is foreshortened so the elbow can sit there (it points at the camera), and bends that way.
    if (held?.from && k.bones.length === 2) {
      const [a, b] = k.bones;
      const l2 = dist(origin(world[b]), tip(rig, world, b));
      const elbow: Vec2 = [target[0] + held.from[0] * l2 * 0.92, target[1] + held.from[1] * l2 * 0.92];
      const l1 = rig.bones[a].length || dist(origin(world[a]), origin(world[b]));
      s.bsq[a] = clamp(dist(origin(world[a]), elbow) / l1 - 1, -0.7, 0);
      computeWorld(rig, s, world);
      bend = elbowSide(rig, world, a, b, target, held.from);
    }
    if (k.zigzag) solveZigzag(rig, s, world, k.bones[0], k.bones[1], k.bones[2], target, bend, mix);
    else if (k.bones.length === 2) solveTwoBone(rig, s, world, k.bones[0], k.bones[1], target, bend, mix);
    else solveFabrik(rig, s, world, k.bones, target, mix);
  });

  // 7b. Aim controls.
  for (const control of Object.values(rig.controls)) {
    if (control.type !== "aim") continue;
    let target: Vec2 | null = null;
    let aimWeight = 1;
    const override = input.aim?.[control.name];
    if (override !== undefined) {
      if (override === null) continue;
      target = override.point;
      aimWeight = override.weight;
    } else {
      const raw = s.controls[control.name];
      if (raw === undefined || raw === null) continue;
      target = Array.isArray(raw) ? (raw as Vec2) : resolveAim ? resolveAim(raw) : null;
    }
    if (!target || aimWeight <= 0) continue;
    for (const tg of control.targets) {
      const m = world[tg.bone];
      const pivot = origin(m);
      if (tg.mode === "rotate") {
        const current = matAngle(m) + tg.forward;
        let delta = wrapAngle(angleOf(sub(target, pivot)) - current);
        delta = clamp(delta, -tg.maxAngle, tg.maxAngle) * tg.weight * aimWeight * clamp(s.brotMix[tg.bone], 0, 1);
        rotateWorld(rig, s, world, tg.bone, delta);
      } else {
        const dir = sub(target, pivot);
        const l = Math.hypot(dir[0], dir[1]);
        if (l < 1e-6) continue;
        const r = Math.min(tg.radius, l) * tg.weight * aimWeight;
        const worldOffset: Vec2 = [(dir[0] / l) * r, (dir[1] / l) * r];
        const p = rig.bones[tg.bone].parent;
        const local = p >= 0 ? applyLinear(invert(world[p]), worldOffset) : worldOffset;
        s.bx[tg.bone] += local[0];
        s.by[tg.bone] += local[1];
      }
      computeWorld(rig, s, world);
    }
  }

  // 7c. Driven keys (correctives) on the solved pose.
  const out: EvaluatedPose = frame3d ? inOrder(rig, { state: s, world, frame3d }, frame3d) : { state: s, world };
  if (applyDrivers(rig, out)) computeWorld(rig, s, world);
  return out;
}

/**
 * A 2.5D pose with its draw order, worked out when it is first read (from the frame as posed, whatever
 * the springs do to the pose afterwards): only a drawing needs it, and the bakes that step through a
 * whole scene never draw.
 */
function inOrder(rig: Rig, pose: EvaluatedPose, frame: Rig3dFrame): EvaluatedPose {
  let order: { parts: RigPart[] | undefined } | undefined;
  return Object.defineProperty(pose, "drawOrder", {
    enumerable: true,
    configurable: true,
    get: () => (order ??= { parts: rig3dDrawOrder(rig, rig.rig3d!, frame) }).parts,
  });
}

// ---------------------------------------------------------------------------
// Physics application (step 8)
// ---------------------------------------------------------------------------

/** The IK chains hanging from a bone physics moves (cached per rig). */
const onPhysics = new WeakMap<Rig, number[]>();
function chainsOnPhysics(rig: Rig): number[] {
  let out = onPhysics.get(rig);
  if (!out) {
    const moved = new Set(rig.physics.flatMap((p) => (p.type === "spring" ? p.bones : [p.bone])));
    out = rig.ik.flatMap((k, i) => {
      for (let b = rig.bones[k.bones[0]].parent; b >= 0; b = rig.bones[b].parent) if (moved.has(b)) return [i];
      return [];
    });
    onPhysics.set(rig, out);
  }
  return out;
}

/** Per-sample physics output, applied in order on top of the evaluated pose. */
export interface PhysicsSample {
  /** For each physics entry: spring → rotation deltas per chain bone; jiggle → [dx, dy, squash]. */
  values: number[][];
}

export function applyPhysicsSample(rig: Rig, pose: EvaluatedPose, sample: PhysicsSample | undefined): void {
  if (!sample) return;
  const { state: s, world } = pose;
  const placed = chainsOnPhysics(rig).filter((i) => s.ikMix[i] > 0 && !pose.frame3d?.sideIk.includes(i) && !pose.frame3d?.ik3d.includes(i));
  const still = pose.frame3d || placed.length ? world.slice() : world;
  rig.physics.forEach((p, k) => {
    const v = sample.values[k];
    let mix = clamp(s.physicsMix[k], 0, 1);
    // A limb placed by IK (holding a hand, reaching for something) does not swing.
    if (p.type === "spring" && mix > 0) {
      for (let c = 0; c < rig.ik.length; c++) {
        if (s.ikMix[c] > 0 && rig.ik[c].bones.some((b) => p.bones.includes(b))) mix *= 1 - clamp(s.ikMix[c], 0, 1);
      }
    }
    if (!v || mix <= 0) return;
    if (p.type === "spring") {
      p.bones.forEach((bi, j) => {
        s.brot[bi] += v[j] * mix;
        computeWorld(rig, s, world);
      });
    } else {
      s.bx[p.bone] += v[0] * mix;
      s.by[p.bone] += v[1] * mix;
      s.bsq[p.bone] += v[2] * mix;
      computeWorld(rig, s, world);
    }
  });
  // A limb IK placed stays there while the body it hangs from bounces: the paws of a quadruped on the
  // floor, a hand on what it holds.
  for (const i of placed) {
    const k = rig.ik[i], last = k.bones[k.bones.length - 1], root = k.bones[0];
    if (dist(origin(still[root]), origin(world[root])) < 1e-3 && Math.abs(wrapAngle(matAngle(world[root]) - matAngle(still[root]))) < 1e-3) continue;
    const target = apply(still[last], [rig.bones[last].length, 0]), bend = (s.ikBend[i] < 0 ? -k.bend : k.bend) as 1 | -1, mix = clamp(s.ikMix[i], 0, 1);
    if (k.zigzag) solveZigzag(rig, s, world, k.bones[0], k.bones[1], k.bones[2], target, bend, mix);
    else if (k.bones.length === 2) solveTwoBone(rig, s, world, k.bones[0], k.bones[1], target, bend, mix);
    else solveFabrik(rig, s, world, k.bones, target, mix);
    // (The foot stays flat on it.)
    for (const c of rig.bones) if (c.parent === last) rotateWorld(rig, s, world, c.index, wrapAngle(matAngle(still[last]) - matAngle(world[last])) * mix);
    computeWorld(rig, s, world);
  }
  // The solids go with the bones: a forearm with the hand its spring swings, cloth with its hem.
  if (pose.frame3d && rig.rig3d) pose.frame3d = carryRig3d(rig.rig3d, pose.frame3d, still, world);
  // Drivers read the bones as physics left them.
  if (applyDrivers(rig, pose)) computeWorld(rig, s, world);
}

/** Current variant shown by a switch part. */
export function currentVariant(rig: Rig, s: PoseState, partIndex: number): string | undefined {
  const part = rig.parts[partIndex];
  if (part.type !== "switch") return undefined;
  return s.variant[partIndex] ?? part.default;
}
