/** Smears: whole-body stretch and multiple-image limb ghosts of fast moves. */

import { apply, applyLinear, clamp, type Mat, type Vec2 } from "../math";
import type { EvaluatedPose } from "../pose";
import { renderCharacter, type RenderNode } from "../render";
import type { Rig, RigPart } from "../rig";
import { actorPose } from "./actorPose";
import { inSmoothTime } from "./placement";
import type { CompiledActor, CompiledScene } from "./types";

// ---------------------------------------------------------------------------
// Smears
// ---------------------------------------------------------------------------

/** Most a smear stretches a drawing, on top of 1 (at `smear` 1: 1.9×). */
const SMEAR_MAX = 0.9;
/**
 * When something smears, measured against its own size, not in screen pixels (so a close-up of a
 * walk is no faster than the wide shot): the strobing rule — a drawing that jumps more than about
 * half its size along the move from one drawing to the next no longer reads as one thing moving, and
 * is drawn stretched over the gap. [start, full]: the move per drawing, as a fraction of the size,
 * where the stretch begins and where it is whole.
 *   body: of the actor's height (a figure is ~0.3 of its height across: half of it, 0.15) — a walk
 *         or an ordinary run stays under it; a dash, a leap, a throw-back goes over;
 *   limb: of the bone's own length (an arm swinging a third of its length per drawing and more);
 *   prop: of a free prop's size.
 */
export const SMEAR_BODY: [number, number] = [0.15, 0.6];
const SMEAR_LIMB: [number, number] = [0.3, 1];
export const SMEAR_PROP: [number, number] = [0.5, 2];

/**
 * Smear stretch about `p` along the unit direction `dir`: `T(p)·R(θ)·diag(f, 1/√f)·R(−θ)·T(−p)`, so
 * the drawing grows by `f` along its move and thins by `1/√f` across it, and `p` stays put.
 */
function smearMatrix(p: Vec2, dir: Vec2, f: number): Mat {
  const g = 1 / Math.sqrt(f);
  const [c, s] = dir;
  const a = f * c * c + g * s * s;
  const b = (f - g) * c * s;
  const d = f * s * s + g * c * c;
  return [a, b, b, d, p[0] - (a * p[0] + b * p[1]), p[1] - (b * p[0] + d * p[1])];
}

/** 0..1: how far a move of `rel` (per drawing, a fraction of the size) is into the smear range. */
const smearDegree = (rel: number, [start, full]: [number, number]): number => clamp((rel - start) / (full - start), 0, 1);

/**
 * Smear of something of on-screen `size` that moved by `delta` (px per drawing) to `at`: stretched
 * about its leading point, `lead` px ahead of `at` along the move, so the front stays put and the
 * drawing trails back over its path. None when too slow for its size.
 */
export function smearAlong(amount: number, at: Vec2, delta: Vec2, size: number, range: [number, number], lead: number): { m: Mat; f: number } | undefined {
  const len = Math.hypot(delta[0], delta[1]);
  if (!(len > 0) || !(size > 0)) return undefined;
  const f = 1 + amount * SMEAR_MAX * smearDegree(len / size, range);
  if (!(f > 1)) return undefined;
  const dir: Vec2 = [delta[0] / len, delta[1] / len];
  return { m: smearMatrix([at[0] + dir[0] * lead, at[1] + dir[1] * lead], dir, f), f };
}

/** Vertical extent of an actor's posed bones and its origin (character px): what its smear's lead is measured against. */
export function poseHeight(rig: Rig, pose: EvaluatedPose): number {
  let y0 = 0, y1 = 0;
  for (const bone of rig.bones) {
    const w = pose.world[bone.index];
    for (const y of [w[5], w[1] * bone.length + w[5]]) {
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  return y1 - y0;
}

/**
 * How fast each bone moves since the previous drawing, normalised 0..1 (0: under the limb smear
 * threshold). Joints and tips are compared in character space, so the actor's own move (its
 * placement) is not counted again; the faster of the two is measured against the bone's own length
 * (both seen through `linear`), so the shot's zoom does not change it.
 */
export function limbSpeeds(rig: Rig, pose: EvaluatedPose, prev: EvaluatedPose, linear: Mat): number[] {
  return rig.bones.map((bone) => {
    const w = pose.world[bone.index], wp = prev.world[bone.index];
    const tip = apply(w, [bone.length, 0]);
    const tipP = apply(wp, [bone.length, 0]);
    const len = Math.hypot(...applyLinear(linear, [tip[0] - w[4], tip[1] - w[5]]));
    if (!(len > 1e-6)) return 0;
    const sJoint = Math.hypot(...applyLinear(linear, [w[4] - wp[4], w[5] - wp[5]]));
    const sTip = Math.hypot(...applyLinear(linear, [tip[0] - tipP[0], tip[1] - tipP[1]]));
    return smearDegree(Math.max(sJoint, sTip) / len, SMEAR_LIMB);
  });
}

/** Bones that carry a part (a part smears as much as its fastest bone). Solids are not smeared. */
function partBones(part: RigPart): number[] {
  switch (part.type) {
    case "rigid":
    case "switch":
    case "morph":
      return [part.bone];
    case "hose":
      return part.bones;
    case "skinned":
      return part.influences;
    case "hull":
      return part.points.map((q) => q.bone);
    case "solid":
      return [];
  }
}

/**
 * Ghost slots of a multiple-image smear: a part with one ghost (normalised speed under 0.5) uses
 * the middle slot, a part with two the slots at a third and two thirds. `k` numbers a part's ghosts
 * from the previous drawing; the one nearest the current drawing is the strongest.
 */
const GHOST_SLOTS = [
  { u: 1 / 3, ghosts: 2, k: 1, opacity: 0.3 },
  { u: 1 / 2, ghosts: 1, k: 1, opacity: 0.45 },
  { u: 2 / 3, ghosts: 2, k: 2, opacity: 0.45 },
] as const;

/** One ghost of a multiple-image smear: an in-between pose (smooth time) and the parts drawn from it, with their opacities. */
interface SmearGhost {
  k: number;
  /** Ghosts of the parts drawn from it (1 or 2) and their opacity at full speed and `smear` 1. */
  of: number;
  opacity: number;
  /** Smooth time of the in-between. */
  time: number;
  pose: EvaluatedPose;
  parts: Map<string, number>;
}

/** An actor's smears in a frame: its placement, the whole-body stretch (screen space), the limb ghosts (farthest first) and how fast each bone's parts move. */
export interface ActorSmear {
  /** The smear amount in force for this actor (the scene's, or a `smear` action's). */
  amount: number;
  place: Mat;
  body?: Mat;
  ghosts: SmearGhost[];
  /** Normalised speed of each bone's fastest part (0: not smeared). */
  boneQ: number[];
}

/**
 * Limb ghosts of a drawing: each part whose bones moved fast since the previous drawing (`tp`) is
 * also drawn at one or two in-between poses, evaluated in smooth time (on twos they are real
 * in-betweens, not the held drawing), faded by `smear` and its speed.
 */
export function limbGhosts(scene: CompiledScene, actor: CompiledActor, td: number, tp: number, q: number[], amount: number): { ghosts: SmearGhost[]; boneQ: number[] } {
  const rig = actor.rig;
  const boneQ = rig.bones.map(() => 0);
  const ghosts: SmearGhost[] = [];
  const partQ = new Map<string, number>();
  for (const part of rig.parts) {
    let pq = 0;
    for (const b of partBones(part)) pq = Math.max(pq, q[b]);
    if (!(pq > 0)) continue;
    partQ.set(part.id, pq);
    for (const b of partBones(part)) boneQ[b] = Math.max(boneQ[b], pq);
  }
  if (!partQ.size) return { ghosts, boneQ };
  for (const slot of GHOST_SLOTS) {
    const parts = new Map<string, number>();
    for (const [id, pq] of partQ) if ((pq < 0.5 ? 1 : 2) === slot.ghosts) parts.set(id, slot.opacity * amount * pq);
    if (!parts.size) continue;
    const time = tp + slot.u * (td - tp);
    ghosts.push({ k: slot.k, of: slot.ghosts, opacity: slot.opacity, time, pose: inSmoothTime(() => actorPose(scene, actor, time)), parts });
  }
  return { ghosts, boneQ };
}

/** Ghosts of `only`'s parts (keys `<prefix>g<k>-<part>`), faded, drawn before the main drawing. */
export function ghostNodes(rig: Rig, ghosts: SmearGhost[], prefix: string, only?: (partId: string) => boolean): RenderNode[] {
  const out: RenderNode[] = [];
  for (const g of ghosts) {
    const gp = `${prefix}g${g.k}-`;
    for (const node of renderCharacter(rig, g.pose, gp, (id) => g.parts.has(id) && (!only || only(id)))) {
      const fade = g.parts.get(node.key.slice(gp.length)) ?? 1;
      out.push({ ...node, opacity: (node.opacity ?? 1) * fade });
    }
  }
  return out;
}
