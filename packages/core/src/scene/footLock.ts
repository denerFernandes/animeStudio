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
 *
 * A foot whose place changes under a body that stays where it is — a walk come to a halt with one
 * foot behind, a gesture's stance let go — takes a step to its new place instead: held until it is
 * `STEP_AT` away, it lifts and comes down there in `STEP` seconds, one leg at a time (two of a
 * quadruped's four). So does a foot the leg can hold no longer, when the clip is about to lift it or
 * the body to stop: it is picked up early, not dragged.
 * Deterministic: the bake depends on the scene only, whichever frame first needed it.
 */

import { apply, type Mat, type Vec2 } from "../math";
import type { EvaluatedPose } from "../pose";
import type { RigIk } from "../rig";
import type { CompiledActor } from "./types";

/** How far a planted foot's place may move under a halted body before it steps there (fraction of the height). */
const STEP_AT = 0.025;
/** … and how far it may slip past what the leg can hold. */
const SLIP_AT = 0.008;
/** Seconds either side in which the lowest a foot stands is its floor (a run presses the ball lower than a sneak). */
const FLOOR_SPAN = 0.5;
/** Seconds a step to a new place takes, and how high the foot goes: at most this fraction of the height, or of the step's length. */
const STEP = 0.2;
const STEP_LIFT: [number, number] = [0.05, 0.45];
/** Slower than this (heights a second), a body is halted. */
const HALTED = 0.35;
/** Steps per second of the bake. */
export const FOOT_LOCK_RATE = 60;
/** Seconds over which a held foot's correction eases out after it lifts. */
const RELEASE = 0.12;
/** The fraction of a leg's length a held foot may pull it to. */
const REACH = 0.97;
/** … or, a leg already standing straight, past its own drop: the foot leaves the floor by less than the eye sees. */
const STRAIGHT = 1.008;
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
  /** The y added to it (a step to a new place: up), for the legs that take one. */
  lift: Record<string, Float64Array>;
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
  type Step = { valid: boolean; side: number; sx: number; at: number; x: number[]; y: number[]; heelX: number[]; heelY: number[]; standing: boolean[]; held: boolean[]; lo: number[]; hi: number[] };
  const steps: Step[] = [];
  for (let n = 0; n < count; n++) {
    const t = n / rate;
    const s = sampleAt(t);
    const m = s.placement;
    const sx = m[0];
    const mounted = isMounted(actor, t);
    const step: Step = { valid: s.opacity >= 0.05 && Math.abs(s.rotation) <= 3 && !mounted && Math.abs(sx) > 1e-6, side: Math.sign(m[0] * m[3] - m[1] * m[2]), sx, at: m[4], x: [], y: [], heelX: [], heelY: [], standing: [], held: [], lo: [], hi: [] };
    // A 2.5D rig draws a leg's reach along the floor at sin yaw (its side plane seen at an angle); from
    // the front or the back the foot goes to the side instead, the whole leg leaning after it.
    const yaw = s.pose.frame3d?.yaw;
    const sin = yaw === undefined ? 1 : Math.abs(Math.sin(yaw));
    const along = sin > 0.2 ? sin : 1;
    legs.forEach((leg, j) => {
      const last = leg.bones[leg.bones.length - 1];
      // The ankle: the foot's own joint (a 2.5D rig may draw the shin a little longer or shorter).
      const tip = balls[j].bone === last ? apply(s.pose.world[last], [actor.rig.bones[last].length, 0]) : apply(s.pose.world[balls[j].bone], [0, 0]);
      const root = s.pose.world[leg.bones[0]];
      const restDrop = Math.max(1, leg.restTarget[1] - actor.rig.bones[leg.bones[0]].setupWorld[5]);
      const ball = apply(s.pose.world[balls[j].bone], balls[j].at);
      step.x.push(apply(m, ball)[0]);
      step.y.push(ball[1] - (s.ground?.[leg.id]?.[1] ?? 0));
      step.heelX.push(apply(m, tip)[0]);
      step.heelY.push(tip[1] - (s.ground?.[leg.id]?.[1] ?? 0));
      step.standing.push(tip[1] - root[5] > 0.75 * restDrop);
      step.held.push(isReached(actor, leg.id, t));
      // The foot may be held only as far as the leg reaches (a held foot that pulled the leg
      // straight would lift off the floor): the room left along the floor, either way.
      const dy = tip[1] - root[5], L = Math.max(REACH * reach[j] * Math.hypot(root[0], root[1]), STRAIGHT * dy);
      const room = Math.sqrt(Math.max(0, L * L - dy * dy)) * along, dx = tip[0] - root[4];
      step.lo.push(Math.min(0, -room - dx));
      step.hi.push(Math.max(0, room - dx));
    });
    steps.push(step);
  }
  // Pass 2: hold each foot from where it is put down until it lifts.
  const hold = MAX_HOLD * h, tol = Math.max(1.5, 0.004 * h), release = Math.max(1, Math.round(RELEASE * rate));
  const stepping = Math.max(1, Math.round(STEP * rate)), together = Math.max(1, legs.length >> 1);
  const setup = (bone: number, at: Vec2) => apply(actor.rig.bones[bone].setupWorld, at)[1];
  const state = legs.map((leg, j) => {
    const last = leg.bones[leg.bones.length - 1];
    // The floor under the ball of the foot, and the ankle's height over a foot flat on it.
    const ball = setup(balls[j].bone, balls[j].at), heel = setup(balls[j].bone, [0, 0]);
    const down = steps.map((st) => (st.valid && st.standing[j] ? st.y[j] : -Infinity));
    return {
      corr: new Float64Array(count),
      lift: new Float64Array(count),
      rest: ball,
      floor: lowest(down, Math.round(FLOOR_SPAN * rate), ball),
      heel: balls[j].bone === last ? undefined : heel,
      /** Which part of the foot stands on the floor: the ball, or the heel with the toes up. */
      on: undefined as "ball" | "heel" | undefined,
      lockX: undefined as number | undefined,
      side: 0,
      last: 0,
      fading: 0,
      fadeFrom: 0,
      /** Steps left of a step to a new place, and how high it goes. */
      step: 0,
      high: 0,
      any: false,
      lifted: false,
    };
  });
  const slow = steps.map((st, n) => Math.abs(st.at - steps[Math.max(0, n - 1)].at) * rate < HALTED * h * Math.abs(st.sx));
  const soon = (n: number, of: (k: number) => boolean) => {
    for (let k = n; k < Math.min(count, n + stepping); k++) if (of(k)) return true;
    return false;
  };
  for (let n = 0; n < count; n++) {
    const st = steps[n];
    state.forEach((f, j) => {
      const standing = st.valid && st.standing[j] && !st.held[j];
      // (Down: as low as it stands thereabouts. It is up again once it is off its place at rest: a
      // foot pressed down as the body pushes off was on the floor before too.)
      const ball = standing && st.y[j] >= (f.on === "ball" ? f.rest - tol : f.floor[n]) - tol;
      const heel = standing && f.heel !== undefined && st.heelY[j] >= f.heel - tol;
      const on = ball ? "ball" : heel ? "heel" : undefined;
      const x = on === "heel" ? st.heelX[j] : st.x[j];
      if (f.lockX !== undefined && st.side !== f.side) {
        f.lockX = undefined; // turned round
        f.step = 0;
      }
      // (Rolling from the heel to the ball: held where that one has got to.)
      if (f.lockX !== undefined && on && on !== f.on) f.lockX = x + f.last * st.sx;
      f.on = on;
      if (on && f.step === 0) {
        if (f.lockX === undefined) {
          // Put down: held from here (a foot still easing out of the last hold keeps that ease).
          f.lockX = x + (f.fading > 0 ? f.last * st.sx : 0);
          f.side = st.side;
          f.fading = 0;
        }
        const raw = (f.lockX - x) / st.sx;
        const v = Math.min(st.hi[j], Math.max(st.lo[j], hold * Math.tanh(raw / hold)));
        f.last = v;
        const slips = Math.abs(raw - v) > SLIP_AT * h;
        const leaves = slow[n] ? slips || Math.abs(raw) > STEP_AT * h : slips && soon(n, (k) => slow[k] || (steps[k].standing[j] && steps[k].y[j] < f.rest - 2 * tol));
        if (leaves && state.filter((o) => o.step > 0).length < together) {
          f.step = stepping;
          f.fadeFrom = v;
          f.high = Math.max(3 * tol, Math.min(STEP_LIFT[0] * h, STEP_LIFT[1] * Math.abs(raw)));
        } else f.corr[n] = v;
      }
      if (f.step > 0) {
        // A step to where the clip has it now (wherever that has got to by the time it is down): up,
        // over and down.
        const u = 1 - (f.step - 1) / stepping, over = Math.min(1, Math.max(0, (u - 0.1) / 0.8));
        f.last = f.fadeFrom * (1 - over * over * (3 - 2 * over));
        f.corr[n] = f.last;
        f.lift[n] = -f.high * (1 - (2 * u - 1) ** 4);
        f.lifted = true;
        if (--f.step === 0 || !standing) {
          f.step = 0;
          f.lockX = undefined;
          // (Cut short — the body went down, or off: what is left eases out.)
          f.fading = standing ? 0 : release;
          f.fadeFrom = f.last;
        }
      } else if (!on) {
        if (f.lockX !== undefined) {
          f.lockX = undefined;
          f.fading = release;
          f.fadeFrom = f.last;
        }
        if (f.fading > 0) {
          const u = 1 - (f.fading - 1) / release; // reaches 1 on the last step of the ease
          f.corr[n] = f.fadeFrom * (1 - u * u * (3 - 2 * u));
          f.last = f.corr[n];
          f.fading--;
        } else f.last = 0;
      }
      if (f.corr[n] !== 0) f.any = true;
    });
  }
  const out: FootLockBake = { rate, legs: {}, lift: {} };
  legs.forEach((leg, j) => {
    if (state[j].any) out.legs[leg.id] = state[j].corr;
    if (state[j].lifted) out.lift[leg.id] = state[j].lift;
  });
  return out;
}

/** At each step, the greatest of the values within `span` steps of it, and `least`. */
function lowest(ys: number[], span: number, least: number): Float64Array {
  const out = new Float64Array(ys.length).fill(least);
  // (A queue of the steps in reach whose value no later one passes: its head is the greatest.)
  const queue: number[] = [];
  let head = 0;
  for (let n = 0, k = 0; n < ys.length; n++) {
    for (; k < Math.min(ys.length, n + span + 1); k++) {
      while (queue.length > head && ys[queue[queue.length - 1]] <= ys[k]) queue.pop();
      queue.push(k);
    }
    while (queue[head] < n - span) head++;
    out[n] = Math.max(least, ys[queue[head]]);
  }
  return out;
}

/** What each leg's IK target is moved by at `t` (character space), from a bake. */
export function footLockAt(bake: FootLockBake | undefined, t: number): Record<string, Vec2> | undefined {
  if (!bake) return undefined;
  let out: Record<string, Vec2> | undefined;
  const f = t * bake.rate, n = Math.floor(f), u = f - n;
  const at = (c: Float64Array | undefined) => (!c || n < 0 || n >= c.length ? 0 : n + 1 < c.length ? c[n] + (c[n + 1] - c[n]) * u : c[n]);
  for (const id of new Set([...Object.keys(bake.legs), ...Object.keys(bake.lift)])) {
    const x = at(bake.legs[id]), y = at(bake.lift[id]);
    if (x !== 0 || y !== 0) (out ??= {})[id] = [x, y];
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
