/**
 * Foot locking: a planted foot stays where it was put down.
 *
 * A clip's stance and the actor's travel never match exactly — a walk played a little off its
 * stride, a slow sneak, a body lowering into a sit or a lie-down, a clip blending into another
 * while the actor moves — and a foot that should be still on the floor slides along it. Every
 * actor whose legs are IK chains is stepped once through the scene in smooth time (a bake, like the
 * springs'): a leg is planted while it stands (the hip well above the foot) with the foot flat on
 * the floor; where it is put down is held, in the scene's x, until it lifts, and the difference
 * from where the clip puts it is added to the chain's IK target. The difference is limited softly
 * (a slide meant as one — a skate across the floor — still slides, without stretching the leg) and
 * eases out over `RELEASE` seconds once the foot lifts (in the air, where the eye does not see it).
 * Deterministic: the bake depends on the scene only, whichever frame first needed it.
 */

import { apply, type Mat, type Vec2 } from "../math";
import type { EvaluatedPose } from "../pose";
import type { RigIk } from "../rig";
import type { CompiledActor } from "./types";

/** Steps per second of the bake. */
export const FOOT_LOCK_RATE = 60;
/** Seconds over which a held foot's correction eases out after it lifts. */
const RELEASE = 0.12;
/** The fraction of a leg's length a held foot may pull it to. */
const REACH = 0.97;
/** The most a held foot is moved off the clip's place (fraction of the character's height), approached softly. */
const MAX_HOLD = 0.2;

/** Setup-space standing height of an actor: its `top` anchor, else its head anchor, else its bones. */
export function restHeight(actor: Pick<CompiledActor, "rig">): number {
  const an = actor.rig.anchors;
  const a = an.top ?? an.head;
  if (a) return Math.max(20, Math.abs(a.at[1]));
  let lo = 0;
  for (const b of actor.rig.bones) lo = Math.min(lo, b.setupWorld[5], apply(b.setupWorld, [b.length, 0])[1]);
  return Math.max(20, -lo);
}

/** Is this IK chain a limb (by its name or its bones' names)? */
function isLimb(actor: Pick<CompiledActor, "rig">, k: RigIk): boolean {
  return /^(foot|hand|leg|arm|paw)/i.test(k.id) || k.bones.some((b) => /^(leg|arm|shin)/i.test(actor.rig.bones[b].id));
}

/**
 * The legs and arms of an actor, by where their chains rest: a limb whose tip stands on the floor
 * is a leg (a quadruped's front legs too, whatever their names), one whose tip hangs well above it
 * an arm.
 */
export function limbChains(actor: Pick<CompiledActor, "rig">): { legs: RigIk[]; arms: RigIk[]; height: number } {
  const h = restHeight(actor);
  const limbs = actor.rig.ik.filter((k) => isLimb(actor, k));
  return { legs: limbs.filter((k) => k.restTarget[1] >= -0.1 * h), arms: limbs.filter((k) => k.restTarget[1] < -0.15 * h), height: h };
}

/**
 * The point of a leg that stands on the floor: the ball of the foot — a bone on the chain's tip
 * lying along the floor, 70% of the way along it (a foot rolls onto it, the ankle rising and going on
 * over it) — or, with no foot bone, the chain's tip. `bone` and the point in its space.
 */
export function footBall(actor: Pick<CompiledActor, "rig">, leg: RigIk): { bone: number; at: Vec2 } {
  const last = leg.bones[leg.bones.length - 1];
  const foot = actor.rig.bones.find((b) => b.parent === last && b.length > 0 && Math.abs(b.setupWorld[0]) > Math.abs(b.setupWorld[1]));
  return foot ? { bone: foot.index, at: [0.7 * foot.length, 0] } : { bone: last, at: [actor.rig.bones[last].length, 0] };
}

export interface FootLockBake {
  rate: number;
  /** Per leg chain: the x added to its IK target (character space) at each step; absent: never moved. */
  legs: Record<string, Float64Array>;
}

/** One step of the bake: the pose as the clips put it, and where the actor is. */
export interface FootLockSample {
  pose: EvaluatedPose;
  placement: Mat;
  /** Rotation (degrees) and opacity of the placement. */
  rotation: number;
  opacity: number;
  /** The ground's height under each leg at this step (character space, from a slope), if any. */
  ground?: Record<string, Vec2>;
}

/**
 * Bakes the foot locking of an actor. `sampleAt(t)` gives the step's pose without locking;
 * `count` steps are taken at `FOOT_LOCK_RATE`.
 */
export function bakeFootLock(actor: CompiledActor, count: number, sampleAt: (t: number) => FootLockSample): FootLockBake | undefined {
  const { legs, height: h } = limbChains(actor);
  if (!legs.length) return undefined;
  const rate = FOOT_LOCK_RATE;
  // Pass 1: where each foot is, step by step.
  // How far each leg reaches: its bones' lengths (setup: a 2.5D rig's are drawn in profile).
  const reach = legs.map((leg) => leg.bones.reduce((a, b) => a + actor.rig.bones[b].length, 0));
  // What stands on the floor (`footBall`).
  const balls = legs.map((leg) => footBall(actor, leg));
  type Step = { valid: boolean; side: number; sx: number; x: number[]; y: number[]; standing: boolean[]; held: boolean[]; lo: number[]; hi: number[] };
  const steps: Step[] = [];
  for (let n = 0; n < count; n++) {
    const t = n / rate;
    const s = sampleAt(t);
    const m = s.placement;
    const sx = m[0];
    const mounted = isMounted(actor, t);
    const step: Step = { valid: s.opacity >= 0.05 && Math.abs(s.rotation) <= 3 && !mounted && Math.abs(sx) > 1e-6, side: Math.sign(m[0] * m[3] - m[1] * m[2]), sx, x: [], y: [], standing: [], held: [], lo: [], hi: [] };
    // A 2.5D rig draws a leg's reach along the floor at sin yaw (its side plane seen at an angle).
    const yaw = s.pose.frame3d?.yaw;
    const along = yaw === undefined ? 1 : Math.abs(Math.sin(yaw));
    legs.forEach((leg, j) => {
      const last = leg.bones[leg.bones.length - 1];
      const tip = apply(s.pose.world[last], [actor.rig.bones[last].length, 0]);
      const root = s.pose.world[leg.bones[0]];
      const restDrop = Math.max(1, leg.restTarget[1] - actor.rig.bones[leg.bones[0]].setupWorld[5]);
      const ball = apply(s.pose.world[balls[j].bone], balls[j].at);
      step.x.push(apply(m, ball)[0]);
      step.y.push(ball[1] - (s.ground?.[leg.id]?.[1] ?? 0));
      step.standing.push(tip[1] - root[5] > 0.75 * restDrop);
      step.held.push(isReached(actor, leg.id, t));
      // The foot may be held only as far as the leg reaches (a held foot that pulled the leg
      // straight would lift off the floor): the room left along the floor, either way.
      const dy = tip[1] - root[5], L = REACH * reach[j] * Math.hypot(root[0], root[1]);
      const room = Math.sqrt(Math.max(0, L * L - dy * dy)) * along, dx = tip[0] - root[4];
      step.lo.push(Math.min(0, -room - dx));
      step.hi.push(Math.max(0, room - dx));
    });
    steps.push(step);
  }
  // Pass 2: per leg, hold the foot from where it is put down until it lifts.
  const out: Record<string, Float64Array> = {};
  const hold = MAX_HOLD * h, tol = Math.max(0.3, 0.002 * h), release = Math.max(1, Math.round(RELEASE * rate));
  legs.forEach((leg, j) => {
    const corr = new Float64Array(count);
    const b = actor.rig.bones[balls[j].bone];
    let floor = apply(b.setupWorld, balls[j].at)[1];
    let lockX: number | undefined, side = 0;
    let last = 0, fading = 0, fadeFrom = 0;
    let any = false;
    for (let n = 0; n < count; n++) {
      const st = steps[n];
      const standing = st.valid && st.standing[j] && !st.held[j];
      if (standing) floor = Math.max(floor, st.y[j]);
      const contact = standing && st.y[j] >= floor - tol;
      if (contact && lockX !== undefined && st.side !== side) lockX = undefined; // turned round
      if (contact) {
        if (lockX === undefined) {
          // Put down: held from here (a foot still easing out of the last hold keeps that ease).
          lockX = st.x[j] + (fading > 0 ? last * st.sx : 0);
          side = st.side;
          fading = 0;
        }
        const raw = (lockX - st.x[j]) / st.sx;
        const v = Math.min(st.hi[j], Math.max(st.lo[j], hold * Math.tanh(raw / hold)));
        corr[n] = v;
        last = v;
      } else {
        if (lockX !== undefined) {
          lockX = undefined;
          fading = release;
          fadeFrom = last;
        }
        if (fading > 0) {
          const u = 1 - (fading - 1) / release; // reaches 1 on the last step of the ease
          const k = 1 - u * u * (3 - 2 * u);
          corr[n] = fadeFrom * k;
          last = corr[n];
          fading--;
        } else last = 0;
      }
      if (corr[n] !== 0) any = true;
    }
    if (any) out[leg.id] = corr;
  });
  return { rate, legs: out };
}

/** The x each leg's IK target is moved by at `t` (character space), from a bake. */
export function footLockAt(bake: FootLockBake | undefined, t: number): Record<string, number> | undefined {
  if (!bake) return undefined;
  let out: Record<string, number> | undefined;
  for (const [id, c] of Object.entries(bake.legs)) {
    const f = t * bake.rate;
    const n = Math.floor(f);
    if (n < 0 || n >= c.length) continue;
    const u = f - n;
    const v = n + 1 < c.length ? c[n] + (c[n + 1] - c[n]) * u : c[n];
    if (v !== 0) (out ??= {})[id] = v;
  }
  return out;
}

/** Riding something at `t` (the latest mount key has a mount). */
function isMounted(actor: CompiledActor, t: number): boolean {
  let on: string | null = null;
  for (const k of actor.mounts ?? []) if (k.t <= t) on = k.on;
  return on !== null;
}

/** A `reach` holding this chain at `t` (or blending back from one). */
function isReached(actor: CompiledActor, chain: string, t: number): boolean {
  let cur: unknown = null, before: unknown = null;
  for (const k of actor.reach?.[chain] ?? []) {
    if (k.t > t) break;
    cur = k.target === null && t < k.t + k.blend ? before : k.target;
    before = k.target;
  }
  return cur !== null;
}
