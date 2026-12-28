/** An actor's pose at a time: before physics, the spring bake, the face clearance, anchors. */

import { apply, clamp, invert, multiply, type Vec2 } from "../math";
import { bakePhysics, type PhysicsBake, samplePhysics } from "../physics";
import { applyPhysicsSample, type CharacterInput, type EvaluatedPose, evaluatePose } from "../pose";
import type { FaceCarry, FaceClear } from "../pose3d";
import { RigError } from "../rig";
import { drinkPose } from "./drink";
import { SceneError } from "./errors";
import { closeHands } from "./hands";
import { FOOT_LOCK_RATE, type FootLockBake, bakeFootLock, footLockAt } from "./footLock";
import { actorPlacement, actorPlacementState, drawnAt, inSmoothTime, resolvingMount } from "./placement";
import { carryHolds } from "./props";
import { aimTargets, groundFeet, reachTargets } from "./targets";
import type { CompiledActor, CompiledScene } from "./types";

/** Actors whose aim targets are being resolved (guards against cycles). */
export const resolvingAim = new Set<CompiledActor>();

/** Pose of an actor before physics. */
/**
 * The hand variants of an actor holding props at `t`: every switch part on a holding anchor's bone
 * (the grab's anchor and its `also` anchors)
 * shows the variant named after the anchor when it has one (a prop held at `fist`), else its `grip`
 * (the fingers close around what they hold) — whatever the clips and controls chose for the hand.
 */
function holdingVariants(scene: CompiledScene, actor: CompiledActor, t: number): Record<string, string> | undefined {
  let out: Record<string, string> | undefined;
  for (const prop of scene.props) {
    for (const g of prop.grabs) {
      if (g.actor !== actor.id || t < g.start || t >= g.end) continue;
      // (Every hand holding it: the grab's and its `also` hands — a two-handed hold.)
      for (const name of [g.anchor, ...(g.also ?? [])]) {
        const anchor = actor.rig.anchors[name];
        if (!anchor) continue;
        for (const part of actor.rig.parts) {
          if (part.type !== "switch" || part.bone !== anchor.bone) continue;
          const variant = name in part.variants ? name : "grip" in part.variants ? "grip" : undefined;
          if (variant) (out ??= {})[part.id] = variant;
        }
      }
    }
  }
  return out;
}

/**
 * `face`: the face clearance carried from the step before (`actorFaceBake` passes it while it steps
 * through the scene; `null`: none); left out, it is taken from the actor's bake. `clearArms` false: the
 * arms stay where the clips put them (the foot locking's bake looks at the legs only).
 */
function prePhysicsPose(scene: CompiledScene, actor: CompiledActor, t: number, carry?: FaceCarry | null, clearArms = true): EvaluatedPose {
  const placement = actorPlacement(actor, t);
  const face = carry === undefined ? faceCarryAt(scene, actor, t) : (carry ?? undefined);
  const toChar = invert(placement);
  // Looking at a prop held in one's own hand (or a chain of actors holding things and looking at
  // each other) depends on this very pose: inside such a cycle the pose is evaluated without aim.
  let aim: ReturnType<typeof aimTargets> | undefined;
  let reach: ReturnType<typeof reachTargets>;
  const ground = actor.mounts ? undefined : groundFeet(actor, placement);
  // Planted feet held where they were put down (`footLock.ts`).
  const lock = locking.has(actor) ? undefined : footLockAt(actorFootLock(scene, actor), t);
  let ikOffset = ground;
  if (lock) {
    ikOffset = { ...ground };
    for (const [id, [x, y]] of Object.entries(lock)) ikOffset[id] = [(ground?.[id]?.[0] ?? 0) + x, (ground?.[id]?.[1] ?? 0) + y];
  }
  const faceFree = armsAtTheFace(scene, actor, t);
  const input = (): CharacterInput => ({
    time: t,
    clips: actor.clips,
    tracks: actor.tracks,
    seed: actor.seed, clock: actor.clock,
    aim,
    ikOffset,
    // A rig with a `side` control keeps its asymmetric details (a breast pocket, a wristwatch) on the
    // same side of the body when it faces left (the drawing is mirrored).
    ...(actor.rig.controls.side ? { controls: { side: placement[0] * placement[3] - placement[1] * placement[2] < 0 ? "left" : "right" } } : {}),
    // A hand holding a prop closes around it (its `grip` variant, or the one named after the anchor).
    variants: holdingVariants(scene, actor, t),
    ...(clearArms ? {} : { clearArms }),
    // An arm moved off the face stays on the side of the head it went to, and moves smoothly.
    ...(face ? { face } : {}),
    // (Unless its hand holds something at the face: a cup at the lips, a phone at the ear.)
    ...(faceFree ? { faceFree } : {}),
  });
  if (!resolvingAim.has(actor)) {
    resolvingAim.add(actor);
    try {
      aim = aimTargets(scene, actor, t, toChar);
      // Arcs measure a reach blend against the pose without reaches (only evaluated when needed).
      reach = reachTargets(scene, actor, t, toChar, { pose: () => evaluatePose(actor.rig, input()), ikOffset });
    } finally {
      resolvingAim.delete(actor);
    }
  }
  // Carrying something in both hands (`carryHold`): the hands on the prop's ends — under a reach of
  // the same chain, which wins.
  const carrying = carryHolds(scene, actor, t);
  if (carrying) for (const [chain, h] of Object.entries(carrying)) if (!reach?.[chain]?.weight) (reach ??= {})[chain] = h;
  return drinkPose(scene, actor, t, evaluatePose(actor.rig, { ...input(), ikTarget: reach }), (chain, hold) => evaluatePose(actor.rig, { ...input(), ikTarget: { ...reach, [chain]: hold } }));
}

/** Actors whose foot locking bake is running (their poses meanwhile are the clips' own). */
const locking = new Set<CompiledActor>();

/**
 * The foot locking bake of an actor (`footLock.ts`), computed once: the scene stepped in smooth time
 * at `FOOT_LOCK_RATE`, the poses without locking and without the face clearance's carry (which
 * moves arms only), with the aim and mount guards as empty as at the start of a render. None for an
 * actor with `footLock: false` or without legs.
 */
function actorFootLock(scene: CompiledScene, actor: CompiledActor): FootLockBake | undefined {
  if (actor.footLock !== undefined) return actor.footLock ?? undefined;
  if (actor.def.footLock === false || !actor.rig.ik.length) {
    actor.footLock = null;
    return undefined;
  }
  if (locking.has(actor)) return undefined;
  const aimOuter = [...resolvingAim];
  const mountOuter = [...resolvingMount];
  resolvingAim.clear();
  resolvingMount.clear();
  locking.add(actor);
  try {
    const count = Math.ceil(scene.duration * FOOT_LOCK_RATE) + 1;
    actor.footLock =
      inSmoothTime(() =>
        bakeFootLock(actor, count, (t) => {
          const placement = actorPlacement(actor, t);
          const st = actorPlacementState(actor, t);
          return { pose: prePhysicsPose(scene, actor, t, null, false), placement, rotation: st.rotation ?? 0, opacity: st.opacity ?? 1, ground: actor.mounts ? undefined : groundFeet(actor, placement) };
        }),
      ) ?? null;
  } finally {
    locking.delete(actor);
    resolvingAim.clear();
    resolvingMount.clear();
    for (const a of aimOuter) resolvingAim.add(a);
    for (const a of mountOuter) resolvingMount.add(a);
  }
  return actor.footLock ?? undefined;
}

/** Seconds over which an arm is handed over between the face clearance and a prop held at the face. */
const FACE_FREE = 0.35;

/**
 * How far the picture-space face clearance leaves each arm of a 2.5D rig where it is posed (per
 * `rig3d.clear` entry; nothing when none is): fully while its hand holds a prop fitted to a point
 * of something the arm is otherwise kept out of — a cup at the lips, a phone at the ear: the hand
 * is in front of the face on purpose, and moved off it, it would leave the prop behind —, easing in
 * over the FACE_FREE seconds before the prop gets there (the arm is on its way up) and out again
 * after it leaves.
 */
function armsAtTheFace(scene: CompiledScene, actor: CompiledActor, t: number): number[] | undefined {
  const r3 = actor.rig.rig3d;
  if (!r3?.clear.length) return undefined;
  const under = (bone: number, top: number) => {
    for (let b = bone; b >= 0; b = actor.rig.bones[b].parent) if (b === top) return true;
    return false;
  };
  let out: number[] | undefined;
  for (const prop of scene.props) {
    for (const g of prop.grabs) {
      if (g.actor !== actor.id) continue;
      // (Fitted to the face for as long as it is held, or on its way there and back for a drink.)
      const spans = [{ start: g.start, end: g.end, to: g.fit?.[0] && "anchor" in g.fit[0] ? g.fit[0].anchor : undefined }, ...(g.drinks ?? []).map((d) => ({ start: d.start + FACE_FREE / 2, end: d.end - FACE_FREE / 2, to: "mouth" }))];
      for (const { start, end, to } of spans) {
        if (to === undefined || t <= start - FACE_FREE || t >= end + FACE_FREE) continue;
        const on = actor.rig.anchors[to]?.bone;
        if (on === undefined) continue;
        for (const name of [g.anchor, ...(g.also ?? [])]) {
          const hand = actor.rig.anchors[name]?.bone;
          if (hand === undefined) continue;
          const i = r3.clear.findIndex((cl) => under(hand, cl.lower) && cl.keepOut.some((k) => under(on, r3.keepOut[k].bone)));
          if (i < 0) continue;
          const u = clamp(t < start ? (t - (start - FACE_FREE)) / FACE_FREE : t > end ? 1 - (t - end) / FACE_FREE : 1, 0, 1);
          (out ??= r3.clear.map(() => 0))[i] = Math.max(out[i], u * u * (3 - 2 * u));
        }
      }
    }
  }
  return out;
}

/** Actors whose physics bake is running (a pose of theirs needed meanwhile is taken before physics). */
export const baking = new Set<CompiledActor>();

/**
 * Lazily computed physics bake of an actor. The bake is the same whichever API first needed it: it
 * runs with the aim and mount guards as empty as at the start of a render, so what a pose was being
 * resolved for when it was asked (a rider's seat, a look at the rider) never leaks into the samples.
 */
export function actorBake(scene: CompiledScene, actor: CompiledActor): PhysicsBake | undefined {
  if (actor.rig.physics.length === 0) return undefined;
  if (actor.bake) return actor.bake;
  if (baking.has(actor)) return undefined;
  const aimOuter = [...resolvingAim];
  const mountOuter = [...resolvingMount];
  resolvingAim.clear();
  resolvingMount.clear();
  baking.add(actor);
  try {
    // In smooth time: the springs follow the motion as animated, at the bake's own fixed rate, and
    // the pose and placement callbacks are not quantized to drawings (stepped placements would kick
    // the springs at every drawing). A drawing then takes its sample at its own time (`actorPose`),
    // so a frame on twos shows exactly the smooth animation's frame of that drawing, physics included.
    // (The springs' steps are the face clearance's too: see `actorFaceBake`.)
    const faces = actor.rig.rig3d?.clear.length ? faceStepper(scene, actor) : undefined;
    actor.bake = inSmoothTime(() =>
      bakePhysics(actor.rig, {
        duration: scene.duration,
        poseAt: (t) => (faces ? faces.step(t) : prePhysicsPose(scene, actor, t)),
        placementAt: (t) => actorPlacement(actor, t),
      }),
    );
    if (faces && actor.bake.samples.length) actor.faceBake = faces.bake(actor.bake.rate);
  } finally {
    baking.delete(actor);
    resolvingAim.clear();
    resolvingMount.clear();
    for (const a of aimOuter) resolvingAim.add(a);
    for (const a of mountOuter) resolvingMount.add(a);
  }
  return actor.bake;
}

/** The face clearance's steps through a scene: each pose carries the clearance of the step before. */
function faceStepper(scene: CompiledScene, actor: CompiledActor) {
  const arms: (FaceClear[] | undefined)[] = [];
  let last: { arms: FaceClear[]; t: number } | undefined;
  return {
    step(t: number): EvaluatedPose {
      const pose = prePhysicsPose(scene, actor, t, last ? { arms: last.arms, dt: t - last.t } : null);
      const a = pose.frame3d?.face;
      const moved = a?.some((x) => x.turn[0] || x.turn[1]) ? a : undefined;
      last = moved && { arms: moved, t };
      arms.push(moved);
      return pose;
    },
    bake: (rate: number) => ({ rate, arms }),
  };
}

/** Steps a second of the face clearance's own bake (an actor without springs). */
const FACE_RATE = 60;
/** Actors whose face clearance bake is running (a pose of theirs needed meanwhile takes the cheaper ways). */
const faceBaking = new Set<CompiledActor>();

/**
 * The time-coherent face clearance of an actor on a 2.5D rig: the way the picture-space face
 * clearance (`applyRig3d`) moved each arm off the head, step by step through the scene in smooth
 * time, each step keeping the ways of the step before — an arm that went round the head one way stays
 * on that side while it still covers it (taking the cheaper way every frame, a raised arm whose two
 * ways cost about the same would flip from side to side as it moves; and an arm entering the head's
 * outline goes back out the way it came). Made by the springs' bake (`actorBake`, the same steps) or,
 * for an actor without springs, by its own at `FACE_RATE`; like it, the same whichever API first
 * needed it.
 */
function actorFaceBake(scene: CompiledScene, actor: CompiledActor): CompiledActor["faceBake"] {
  if (!actor.rig.rig3d?.clear.length) return undefined;
  if (actor.faceBake) return actor.faceBake;
  if (actor.rig.physics.length) {
    actorBake(scene, actor);
    return actor.faceBake;
  }
  if (faceBaking.has(actor)) return undefined;
  const aimOuter = [...resolvingAim];
  const mountOuter = [...resolvingMount];
  resolvingAim.clear();
  resolvingMount.clear();
  faceBaking.add(actor);
  try {
    const faces = faceStepper(scene, actor), count = Math.ceil(scene.duration * FACE_RATE) + 1;
    inSmoothTime(() => {
      for (let n = 0; n < count; n++) faces.step(n / FACE_RATE);
    });
    actor.faceBake = faces.bake(FACE_RATE);
  } finally {
    faceBaking.delete(actor);
    resolvingAim.clear();
    resolvingMount.clear();
    for (const a of aimOuter) resolvingAim.add(a);
    for (const a of mountOuter) resolvingMount.add(a);
  }
  return actor.faceBake;
}

/**
 * The face clearance carried to `t` from an actor's bake: the step before the one at or before `t`
 * (whose pose the bake took from it), so at a step's own time the pose is the bake's.
 */
function faceCarryAt(scene: CompiledScene, actor: CompiledActor, t: number): FaceCarry | undefined {
  const bake = actorFaceBake(scene, actor);
  if (!bake?.arms.length) return undefined;
  const n = clamp(Math.floor(t * bake.rate + 1e-6), 0, bake.arms.length - 1) - 1;
  const arms = n >= 0 ? bake.arms[n] : undefined;
  return arms && { arms, dt: t - n / bake.rate };
}

/**
 * Full pose of an actor at time t (including baked physics), in character space. On twos it is the
 * pose of the drawing shown at t: the pose, the aim and reach targets it resolves and the physics
 * sample are all taken at the drawing's time.
 */
export function actorPose(scene: CompiledScene, actor: CompiledActor, t: number): EvaluatedPose {
  const td = drawnAt(scene, actor, t);
  const pose = prePhysicsPose(scene, actor, td);
  applyPhysicsSample(actor.rig, pose, samplePhysics(actorBake(scene, actor), td));
  closeHands(scene, actor, td, pose);
  return pose;
}

/** Scene-space position of an actor anchor at time t. */
export function anchorPosition(scene: CompiledScene, actorId: string, anchor: string, t: number, pose?: EvaluatedPose): Vec2 {
  const actor = scene.actors.find((a) => a.id === actorId);
  if (!actor) throw new SceneError(`unknown actor "${actorId}"`);
  const a = actor.rig.anchors[anchor];
  if (!a) throw new RigError(`unknown anchor "${anchor}"`);
  const p = pose ?? actorPose(scene, actor, t);
  const local = apply(multiply(p.world[a.bone], actor.rig.bones[a.bone].setupWorldInv), a.at);
  return apply(actorPlacement(actor, t), local);
}

/**
 * How much a prop held at an anchor turns (degrees, scene space): the anchor bone's rotation from
 * its rest pose times the anchor's `turn` (a phone at the ear, a bottle tipped to the mouth).
 */
export function anchorTurn(scene: CompiledScene, actorId: string, anchor: string, t: number, pose?: EvaluatedPose): number {
  const actor = scene.actors.find((a) => a.id === actorId);
  const a = actor?.rig.anchors[anchor];
  if (!actor || !a?.turn) return 0;
  const p = pose ?? actorPose(scene, actor, t);
  const m = multiply(actorPlacement(actor, t), multiply(p.world[a.bone], actor.rig.bones[a.bone].setupWorldInv));
  const mirrored = m[0] * m[3] - m[1] * m[2] < 0;
  // A mirrored actor (facing left) turns the other way.
  const deg = (Math.atan2(m[1], mirrored ? -m[0] : m[0]) * 180) / Math.PI;
  return (mirrored ? -deg : deg) * a.turn;
}
