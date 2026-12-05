/** Placement of actors over time: tracks, mounts (riding) and cartoon timing (twos, moving holds). */

import { getEasing } from "../easing";
import { sampleTrack, type Track } from "../keyframes";
import { apply, clamp, fromTRS, hashString, lerp, type Mat, noise1 } from "../math";
import { surfaceY } from "../surface";
import { anchorPosition } from "./actorPose";
import { initialPlacement } from "./tracks";
import type { CompiledActor, CompiledScene, MountKey, PlacementProp, TimingSpan } from "./types";

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

export interface Placement {
  x: number;
  y: number;
  rotation: number;
  scale: [number, number];
  opacity: number;
  flip: boolean;
  /** Draw order (stepped). */
  z: number;
  /** A sided prop held with `fit` `face`: which side the camera sees. */
  side?: "front" | "back";
}

export function samplePlacement(
  tracks: Partial<Record<PlacementProp, Track>>,
  def: { x?: number; y?: number; rotation?: number; scale?: number | [number, number]; opacity?: number; flip?: boolean; z?: number },
  t: number,
): Placement {
  const init = initialPlacement(def);
  const v = (p: PlacementProp) => (tracks[p] ? sampleTrack(tracks[p]!, t) : init[p]);
  const scale = v("scale");
  return {
    x: v("x") as number,
    y: v("y") as number,
    rotation: v("rotation") as number,
    scale: Array.isArray(scale) ? [scale[0], scale[1]] : [scale as number, scale as number],
    opacity: v("opacity") as number,
    flip: Boolean(v("flip")),
    z: v("z") as number,
  };
}

export const placementMatrix = (p: Placement): Mat => fromTRS(p.x, p.y, p.rotation, p.scale[0] * (p.flip ? -1 : 1), p.scale[1]);

/** Scene of each compiled actor (riding resolves the ridden actor's pose; drawings need the frame rate). */
export const sceneOfActor = new WeakMap<CompiledActor, CompiledScene>();
/** Actors whose mount is being resolved (guards against riding cycles). */
export const resolvingMount = new Set<CompiledActor>();

// ---------------------------------------------------------------------------
// Cartoon timing: drawings on twos, moving holds
// ---------------------------------------------------------------------------

/**
 * Depth of smooth-time evaluation. The bakes (an actor's springs, a camera following or framing
 * actors) run over the animation as authored — no drawings on twos, no moving holds — so they come
 * out the same whatever the cartoon timing and whichever API needed them first; only their samples
 * are taken at drawing times.
 */
let smoothDepth = 0;

/** Runs `fn` with every actor on ones and without moving holds: what a bake (springs, camera rigs, rigid bodies) reads. */
export function inSmoothTime<T>(fn: () => T): T {
  smoothDepth++;
  try {
    return fn();
  } finally {
    smoothDepth--;
  }
}

/**
 * Time of the drawing an actor shows at `t`: `t` itself on ones (`twos` ≤ 1), else the start of its
 * group of `twos` frames at the scene's frame rate (on twos, frames 2k and 2k+1 show frame 2k's drawing).
 * The small tolerance keeps a frame time computed as `frame / fps` on its own frame.
 */
export function drawingTime(scene: CompiledScene, actor: CompiledActor, t: number): number {
  if (actor.timing) {
    // Keyed timing: the drawings of each span are counted from the span's first frame.
    const fr = t * scene.fps;
    const span = timingSpan(actor, fr);
    if (!(span.twos > 1)) return t;
    return (span.frame + Math.floor((fr - span.frame) / span.twos + 1e-6) * span.twos) / scene.fps;
  }
  const n = actor.twos;
  if (!(n > 1)) return t;
  return (Math.floor((t * scene.fps) / n + 1e-6) * n) / scene.fps;
}

/** The timing span of an actor in force at scene frame `fr` (fractional frames allowed). */
function timingSpan(actor: CompiledActor, fr: number): TimingSpan {
  const spans = actor.timing;
  if (!spans) return { frame: 0, twos: actor.twos };
  let span = spans[0];
  for (const s of spans) {
    if (s.frame <= fr + 1e-6) span = s;
    else break;
  }
  return span;
}

/** Frames per drawing of an actor at scene frame `fr`: its `twos`, or what its `timing` actions made it then. */
export function twosAt(actor: CompiledActor, fr: number): number {
  return timingSpan(actor, fr).twos;
}

/** The time an actor is drawn at while a frame is evaluated (smooth inside the bakes). */
export const drawnAt = (scene: CompiledScene, actor: CompiledActor, t: number): number => (smoothDepth > 0 ? t : drawingTime(scene, actor, t));

/**
 * Moving hold: a small drift of an actor's placement (scene px and degrees at `holds` 1), a slow and
 * a quicker noise blended, so a held pose never freezes. Seeded by the actor id: the same every render.
 */
function holdDrift(actor: CompiledActor, holds: number, t: number): { x: number; y: number; rotation: number } {
  const seed = hashString(actor.id);
  const drift = (k: number) => 0.7 * noise1((seed + k * 7919) >>> 0, t * 0.35) + 0.3 * noise1((seed + k * 7919 + 1) >>> 0, t * 0.9);
  return { x: drift(0) * 1.2 * holds, y: drift(1) * 0.8 * holds, rotation: drift(2) * 0.35 * holds };
}

/**
 * Placement of an actor, standing on its ground surface when it has one, or riding another actor.
 * On twos everything about it is taken at its drawing's time; moving holds add their drift on top
 * (a view-time offset, never written into the tracks).
 */
export function actorPlacementState(actor: CompiledActor, t: number): Placement {
  const scene = sceneOfActor.get(actor);
  const td = scene ? drawnAt(scene, actor, t) : t;
  const p = samplePlacement(actor.placement, actor.def, td);
  if (actor.ground) p.y = surfaceY(actor.ground.surface, p.x) + actor.ground.offset + (actor.ground.lift ? (sampleTrack(actor.ground.lift, td) as number) : 0);
  const placed = actor.mounts ? mountedPlacement(actor, p, td) : p;
  const holds = scene && smoothDepth === 0 ? actor.holds : 0;
  if (!(holds > 0)) return placed;
  const d = holdDrift(actor, holds, td);
  return { ...placed, x: placed.x + d.x, y: placed.y + d.y, rotation: placed.rotation + d.rotation };
}

/**
 * Riding: the actor's `point` sits on the ridden actor's anchor (posed, so a bouncing saddle carries
 * the rider), with the ridden actor's rotation added and its facing. Mounting and getting off blend
 * from the previous placement over the key's `blend` time.
 */
function mountedPlacement(actor: CompiledActor, own: Placement, t: number): Placement {
  const keys = actor.mounts!;
  let idx = -1;
  for (let k = 0; k < keys.length; k++) if (keys[k].t <= t) idx = k;
  if (idx < 0) return own;
  const scene = sceneOfActor.get(actor);
  if (!scene || resolvingMount.has(actor)) return own;
  const on = (key: MountKey | undefined): Placement => {
    if (!key?.on) return own;
    const ridden = scene.actors.find((a) => a.id === key.on);
    if (!ridden) return own;
    const pv = actorPlacementState(ridden, t);
    const seat = anchorPosition(scene, ridden.id, key.anchor, t);
    const st: Placement = { ...own, rotation: own.rotation + pv.rotation, flip: key.own ? own.flip : pv.flip };
    const q = apply(placementMatrix({ ...st, x: 0, y: 0 }), key.point);
    return { ...st, x: seat[0] - q[0], y: seat[1] - q[1] };
  };
  resolvingMount.add(actor);
  try {
    const key = keys[idx];
    const cur = on(key);
    const u = key.blend > 0 ? getEasing("sineInOut")(clamp((t - key.t) / key.blend, 0, 1)) : 1;
    if (u >= 1) return cur;
    const prev = on(keys[idx - 1]);
    return { ...cur, x: lerp(prev.x, cur.x, u), y: lerp(prev.y, cur.y, u), rotation: lerp(prev.rotation, cur.rotation, u), flip: u < 0.5 ? prev.flip : cur.flip };
  } finally {
    resolvingMount.delete(actor);
  }
}

export function actorPlacement(actor: CompiledActor, t: number): Mat {
  return placementMatrix(actorPlacementState(actor, t));
}
