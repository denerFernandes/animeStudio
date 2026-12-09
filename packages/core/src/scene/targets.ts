/** Where actors look and reach: aim targets, IK reaches (with arcs), feet on sloped ground. */

import { getEasing } from "../easing";
import type { Value } from "../format/schema";
import { apply, applyLinear, clamp, invert, lerp, type Mat, type Vec2 } from "../math";
import { type EvaluatedPose, evaluatePose } from "../pose";
import { surfaceY } from "../surface";
import { anchorPosition, resolvingAim } from "./actorPose";
import { actorPlacement, actorPlacementState, drawnAt, placementMatrix } from "./placement";
import { propPlacement } from "./props";
import type { CompiledActor, CompiledScene, MountKey, ReachKey } from "./types";

const LOOK_BLEND = 0.35;

/**
 * Scene point of a target: an actor (its head anchor, or its origin), a prop or a scene point.
 * `posed`: the anchor where the actor's pose puts it (a seated actor's head); otherwise its rest
 * place, which needs no pose (looks resolved while a pose is evaluated).
 */
export function resolveTargetPoint(scene: CompiledScene, target: Value | undefined, t: number, posed = false, poses?: Map<string, EvaluatedPose>): Vec2 | null {
  if (target === null || target === undefined) return null;
  if (Array.isArray(target)) return target as Vec2;
  if (typeof target !== "string") return null;
  const actor = scene.actors.find((a) => a.id === target);
  if (actor) {
    const head = actor.rig.anchors.head;
    if (head && posed) return anchorPosition(scene, actor.id, "head", t, poses?.get(actor.id));
    return apply(actorPlacement(actor, t), head ? head.at : [0, 0]);
  }
  const prop = scene.props.find((p) => p.id === target);
  if (prop) {
    const p = propPlacement(scene, prop, t, poses);
    return [p.x, p.y];
  }
  return null;
}

/** Resolves look tracks to character-space aim targets with smooth transitions. */
export function aimTargets(scene: CompiledScene, actor: CompiledActor, t: number, toChar: Mat): Record<string, { point: Vec2; weight: number } | null> {
  const out: Record<string, { point: Vec2; weight: number } | null> = {};
  const ease = getEasing("sineInOut");
  for (const [control, track] of Object.entries(actor.look)) {
    let idx = -1;
    for (let k = 0; k < track.length; k++) if (track[k].t <= t) idx = k;
    if (idx < 0) {
      out[control] = null;
      continue;
    }
    const curPt = resolveTargetPoint(scene, track[idx].v, t);
    const prevPt = idx > 0 ? resolveTargetPoint(scene, track[idx - 1].v, t) : null;
    const u = ease(clamp((t - track[idx].t) / LOOK_BLEND, 0, 1));
    if (curPt && prevPt) {
      out[control] = { point: apply(toChar, [lerp(prevPt[0], curPt[0], u), lerp(prevPt[1], curPt[1], u)]), weight: 1 };
    } else if (curPt) {
      out[control] = { point: apply(toChar, curPt), weight: u };
    } else if (prevPt) {
      out[control] = { point: apply(toChar, prevPt), weight: 1 - u };
    } else out[control] = null;
  }
  return out;
}

/**
 * Screen box an actor can cover in its current pose: its posed bones, widened by a margin for the
 * art around them (hair, clothes, props) — a third of its height, at least 120 setup px.
 */
export function screenBox(actor: CompiledActor, pose: EvaluatedPose, m: Mat): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const bone of actor.rig.bones) {
    const w = pose.world[bone.index];
    for (const p of [apply(w, [0, 0]), apply(w, [bone.length, 0])]) {
      x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]);
      x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
    }
  }
  const pad = Math.max(120, (Math.max(y1, 0) - Math.min(y0, 0)) / 3);
  const corners: Vec2[] = [[x0 - pad, y0 - pad], [x1 + pad, y0 - pad], [x0 - pad, y1 + pad], [x1 + pad, y1 + pad]];
  const pts = corners.map((c) => apply(m, c));
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
}

/** Parts of a riding actor drawn just behind the ridden one, and that actor's z. */
export function behindRidden(scene: CompiledScene, actor: CompiledActor, t: number): { parts: Set<string>; z: number } | undefined {
  if (!actor.mounts) return undefined;
  // The mount is part of the drawing (its placement rides at the drawing's time too).
  const td = drawnAt(scene, actor, t);
  let key: MountKey | undefined;
  for (const k of actor.mounts) if (k.t <= td) key = k;
  if (!key?.on || !key.behind) return undefined;
  const ridden = scene.actors.find((a) => a.id === key!.on);
  return ridden ? { parts: new Set(key.behind), z: actorPlacementState(ridden, t).z } : undefined;
}

/**
 * The actor's pose without its reaches (lazily evaluated) and its extra IK offsets: where a free
 * chain aims (`restTarget` + `ik.<id>.x/y` + offset) and where its root joint is (arcs).
 */
interface FreePose {
  pose: () => EvaluatedPose;
  ikOffset?: Record<string, Vec2>;
}

/** How far an arc bulges at its middle (`arcs` 1), as a fraction of its chord. */
const ARC_BULGE = 0.3;

/**
 * A reach blend's state: the point the chain is held on (scene space; null: free) and its weight
 * (0: free, 1: held). The chain aims at own + (point − own) × weight, `own` being its own target.
 */
interface ReachState {
  point: Vec2 | null;
  weight: number;
}

/**
 * How far the point `u` of the way from `a` to `b` (character space) sits off the straight chord on
 * an arc: `amount × 0.3 × |ab| × sin(π·u)` across the chord, away from `root` (a root on the
 * chord's line: upwards, −y; a vertical chord there: forwards, +x).
 */
function arcOffset(a: Vec2, b: Vec2, u: number, root: Vec2, amount: number): Vec2 {
  const cx = b[0] - a[0], cy = b[1] - a[1];
  const len = Math.hypot(cx, cy);
  if (len < 1e-9 || amount <= 0) return [0, 0];
  let nx = -cy / len, ny = cx / len;
  const side = (root[0] - a[0]) * nx + (root[1] - a[1]) * ny;
  if (side > 1e-6 * len || (Math.abs(side) <= 1e-6 * len && (ny > 1e-9 || (Math.abs(ny) <= 1e-9 && nx < 0)))) {
    nx = -nx;
    ny = -ny;
  }
  const h = amount * ARC_BULGE * len * Math.sin(Math.PI * u);
  return [nx * h, ny * h];
}

/** IK chains held on another actor's anchor (pedals, a handlebar) or a scene point, in character space. */
export function reachTargets(scene: CompiledScene, actor: CompiledActor, t: number, toChar: Mat, free?: FreePose): Record<string, { point: Vec2; weight: number }> | undefined {
  if (!actor.reach) return undefined;
  const arcs = scene.animation.arcs ?? 0;
  const out: Record<string, { point: Vec2; weight: number; from?: Vec2 }> = {};
  // The forearm's direction at a prop's grip, in character space.
  const fromOf = (k: ReachKey | undefined): Vec2 | undefined => {
    if (!k?.target || Array.isArray(k.target) || !("prop" in k.target) || k.target.from === undefined) return undefined;
    // In the actor's own frame (character space: facing right, y down).
    const a = (k.target.from * Math.PI) / 180;
    return [Math.cos(a), Math.sin(a)];
  };
  const ease = getEasing("sineInOut");
  const resolve = (k: ReachKey | undefined): Vec2 | null => {
    if (!k?.target) return null;
    if (Array.isArray(k.target)) return k.target as Vec2;
    if ("prop" in k.target) {
      // A point of a prop: when the prop is fitted to this very actor (a phone at the ear), its place
      // comes from this actor's pose without the reach (the head does not depend on the arm).
      const tg = k.target;
      const prop = scene.props.find((p) => p.id === tg.prop);
      if (!prop) return null;
      const own = prop.grabs.some((g) => g.actor === actor.id && t >= g.start && t < g.end);
      const poses = own ? new Map([[actor.id, evaluatePose(actor.rig, { time: t, clips: actor.clips, tracks: actor.tracks, seed: actor.seed, clock: actor.clock })]]) : undefined;
      const pl = propPlacement(scene, prop, t, poses);
      return apply(placementMatrix(pl), tg.point);
    }
    const other = scene.actors.find((a) => a.id === (k.target as { actor: string }).actor);
    if (!other || resolvingAim.has(other)) return null;
    return anchorPosition(scene, other.id, (k.target as { anchor: string }).anchor, t);
  };
  let freePose: EvaluatedPose | undefined;
  let toScene: Mat | undefined;
  for (const [chain, keys] of Object.entries(actor.reach)) {
    let idx = -1;
    for (let k = 0; k < keys.length; k++) if (keys[k].t <= t) idx = k;
    if (idx < 0) continue;
    const key = keys[idx];
    const u = key.blend > 0 ? ease(clamp((t - key.t) / key.blend, 0, 1)) : 1;
    const ci = actor.rig.ik.findIndex((k) => k.id === chain);
    const ik = actor.rig.ik[ci];
    if (!ik) continue;
    // A blend under way goes from where the chain is (the previous target, the point and weight a
    // blend it takes over had reached, or the chain's own target) to the new one — a new reach never
    // jumps — along an arc with `arcs` on. The chain's own target and root joint (character space)
    // come from the pose without reaches: only an arc needs them.
    let own: Vec2 | undefined, root: Vec2 | undefined;
    const ownTarget = (): Vec2 => {
      if (!own) {
        const fp = (freePose ??= free?.pose() ?? evaluatePose(actor.rig, { time: t, clips: actor.clips, tracks: actor.tracks, seed: actor.seed, clock: actor.clock }));
        const extra = free?.ikOffset?.[chain];
        own = [ik.restTarget[0] + fp.state.ikX[ci] + (extra?.[0] ?? 0), ik.restTarget[1] + fp.state.ikY[ci] + (extra?.[1] ?? 0)];
        const m = fp.world[ik.bones[0]];
        root = [m[4], m[5]];
      }
      return own;
    };
    const resolved = new Map<number, ReachState>();
    const target = (i: number): ReachState => {
      let st = resolved.get(i);
      if (!st) {
        const p = resolve(keys[i]);
        st = p ? { point: p, weight: 1 } : { point: null, weight: 0 };
        resolved.set(i, st);
      }
      return st;
    };
    // `u` of the way from state `a` to `b` (points in scene space, as resolved). Without an arc
    // the chain's own target cancels out: the point is the weighted mean of both points.
    const blend = (a: ReachState, b: ReachState, v: number): ReachState => {
      const weight = lerp(a.weight, b.weight, v);
      let point: Vec2 | null;
      if (!a.point || a.weight <= 0) point = b.point;
      else if (!b.point || b.weight <= 0) point = a.point;
      else if (a.weight === b.weight) point = [lerp(a.point[0], b.point[0], v), lerp(a.point[1], b.point[1], v)];
      else {
        const wa = a.weight * (1 - v), wb = b.weight * v;
        point = [(a.point[0] * wa + b.point[0] * wb) / (wa + wb), (a.point[1] * wa + b.point[1] * wb) / (wa + wb)];
      }
      if (arcs > 0 && point && weight > 1e-9) {
        // The arc is drawn by the aimed-at point (own + (point − own) × weight), offset across
        // its chord (chord and root in character space); the point is scaled back so the pose's
        // blend lands on it. sin(πu) over the weight stays bounded.
        const o = ownTarget();
        const aim = (st: ReachState): Vec2 => {
          if (!st.point) return o;
          const c = apply(toChar, st.point);
          return [o[0] + (c[0] - o[0]) * st.weight, o[1] + (c[1] - o[1]) * st.weight];
        };
        const off = applyLinear((toScene ??= invert(toChar)), arcOffset(aim(a), aim(b), v, root!, arcs));
        point = [point[0] + off[0] / weight, point[1] + off[1] / weight];
      }
      return { point, weight };
    };
    // The state of key `i`'s blend at time `at` (its targets taken at t: a moving anchor moves on).
    const stateAt = (i: number, at: number): ReachState => {
      if (i < 0) return { point: null, weight: 0 };
      const k = keys[i];
      const v = k.blend > 0 ? ease(clamp((at - k.t) / k.blend, 0, 1)) : 1;
      const end = target(i);
      return v >= 1 ? end : blend(stateAt(i - 1, k.t), end, v);
    };
    const startState = u < 1 ? stateAt(idx - 1, key.t) : undefined, endState = target(idx);
    const st = startState ? blend(startState, endState, u) : endState;
    if (!st.point) continue;
    // The grip direction blends with the target: between two gripped reaches it turns from one to
    // the other; between a free and a gripped one it switches halfway, like the engine's other
    // stepped channels (a bend side has no in-between).
    const from = blendFrom(startState?.point && startState.weight > 0 ? fromOf(keys[idx - 1]) : undefined, endState.weight > 0 ? fromOf(key) : undefined, u);
    out[chain] = { point: apply(toChar, st.point), weight: st.weight, ...(from ? { from } : {}) };
  }
  return out;
}

/** A grip direction `u` of the way from `a` to `b` (unit vectors; one side without: that side's past halfway). */
function blendFrom(a: Vec2 | undefined, b: Vec2 | undefined, u: number): Vec2 | undefined {
  if (!a || !b) return u < 0.5 ? a : b;
  const v: Vec2 = [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  const len = Math.hypot(v[0], v[1]);
  // Opposite directions meet at zero: turn through the way `b` is reached from `a`.
  if (len < 1e-6) return u < 0.5 ? a : b;
  return [v[0] / len, v[1] / len];
}

/** Extra IK offsets that plant grounded feet on a sloped surface. */
export function groundFeet(actor: CompiledActor, placement: Mat): Record<string, Vec2> | undefined {
  const g = actor.ground;
  if (!g || !g.feet.length) return undefined;
  const sy = Math.hypot(placement[2], placement[3]) || 1;
  const baseY = surfaceY(g.surface, placement[4]);
  const out: Record<string, Vec2> = {};
  for (const id of g.feet) {
    const ik = actor.rig.ik.find((k) => k.id === id);
    if (!ik) continue;
    const footX = apply(placement, ik.restTarget)[0];
    out[id] = [0, (surfaceY(g.surface, footX) - baseY) / sy];
  }
  return out;
}
