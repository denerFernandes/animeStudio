/** Hands closed on what they hold: turned at the wrist to it, and drawn from the side the camera sees. */

import { applyLinear, clamp, invert, type Mat, multiply, type Vec2 } from "../math";
import { currentVariant, type EvaluatedPose } from "../pose";
import type { Rig, RigPart } from "../rig";
import { drinkAt } from "./drink";
import { actorPlacement, placementMatrix, samplePlacement } from "./placement";
import { carryHold, propPlacement } from "./props";
import type { CompiledActor, CompiledProp, CompiledScene, Grab } from "./types";

/** The palm is seen when it faces the camera by more than this (1: squarely; 0: the hand edge-on). */
const PALM_SEEN = 0.12;
/** The most a wrist turns in the picture to lie across what the hand holds, in degrees (a hand bent sideways goes about as far). */
const WRIST_TURN = 50;

const smooth = (u: number): number => u * u * (3 - 2 * u);

/** Whether a bone of a 2.5D rig is drawn before the body in this pose: behind it, seen from here. */
export function drawnBehind(rig: Rig, pose: EvaluatedPose, bone: number | undefined): boolean {
  if (!rig.rig3d) return false;
  const order = pose.drawOrder ?? rig.drawOrder, body = new Set(rig.rig3d.body);
  const start = order.findIndex((p) => "bone" in p && body.has(p.bone));
  const at = order.findIndex((p) => "bone" in p && p.bone === bone);
  return start >= 0 && at >= 0 && at < start;
}

/** The hand holding a prop as the picture shows it, in the actor's own frame. */
interface Held {
  /** Out of the fist on the thumb's side, along the prop: shorter than 1 as it points at the camera. */
  thumb: Vec2;
  /** From the elbow to the wrist, the way the fingers point: shorter than 1 as it points at the camera. */
  fingers: Vec2;
}

/**
 * The thumb is on the side of the prop's top as drawn (a glass, a bottle, a torch); for a prop drawn
 * lying down, on the side of the fit's second point (a knife's blade, a sword's).
 */
function held(scene: CompiledScene, actor: CompiledActor, prop: CompiledProp, grab: Grab, t: number, pose: EvaluatedPose, toChar: Mat): Held | undefined {
  const [a, b] = grab.fit!.map((f) => f.point);
  let d: Vec2 = [b[0] - a[0], b[1] - a[1]];
  if (Math.abs(d[1]) >= Math.abs(d[0]) && d[1] > 0) d = [-d[0], -d[1]];
  const base = samplePlacement(prop.placement, prop.def, t).scale;
  const long = Math.hypot(d[0] * base[0], d[1] * base[1]);
  const bone = actor.rig.anchors[grab.anchor].bone, arm = actor.rig.bones[bone].parent;
  const rest = actor.rig.bones[arm]?.length ?? 0;
  if (long < 1e-6 || rest < 1e-6) return undefined;
  const v = applyLinear(placementMatrix(propPlacement(scene, prop, t, new Map([[actor.id, pose]]))), d);
  const c = applyLinear(toChar, v), n = Math.hypot(...c), seen = Math.min(1, Math.hypot(...v) / long);
  if (n < 1e-6) return undefined;
  const e = pose.world[arm], w = pose.world[bone];
  const l = Math.max(rest, Math.hypot(w[4] - e[4], w[5] - e[5]));
  return { thumb: [(c[0] / n) * seen, (c[1] / n) * seen], fingers: [(w[4] - e[4]) / l, (w[5] - e[5]) / l] };
}

/**
 * How squarely the palm of a right hand faces the camera: 1 squarely, 0 edge-on, negative when its
 * back does (a left hand's is the opposite). In a closed hand the way the fingers point, the prop's
 * axis out of the fist on the thumb's side and the palm are square to each other, so two of them
 * give the third: palm = thumb × fingers. Reference: one's own right hand held out to the side with a
 * stick upright in it — whoever stands in front sees the palm, the fingers coming round the far side
 * of the stick and the thumb across it above them.
 */
const palmFacing = ({ thumb, fingers }: Held): number => thumb[1] * fingers[0] - thumb[0] * fingers[1];

/** The hands' turning parts of a rig, found once: a rig with no hand drawn from its palm is left alone. */
const palmed = new WeakMap<Rig, boolean>();

/**
 * Closes an actor's hands on the props that go through them (a `grab` with a two-point `fit` whose
 * first point is on that hand), on rigs whose hands are drawn from both sides (a switch part's
 * `palm`): the wrist turns, up to `WRIST_TURN`, so that the fingers lie across the prop however the
 * forearm comes to it, and a hand whose palm faces the camera shows the parts drawn for it. Changes
 * `pose` in place.
 *
 * Left alone: a prop with no axis of its own (a one-point `fit`, a hung bag), a flat one with a back
 * (the hand is behind it), a two-handed carry, one behind the body with its hand, and a grab whose
 * anchor names the hand's drawing. A direction that turns with the hand (a `dir` or an `angle` without
 * `fixed`) keeps the wrist as it is: the prop goes with it.
 */
export function closeHands(scene: CompiledScene, actor: CompiledActor, t: number, pose: EvaluatedPose): void {
  const rig = actor.rig;
  let any = palmed.get(rig);
  if (any === undefined) palmed.set(rig, (any = rig.parts.some((p) => p.type === "switch" && p.palm)));
  if (!any) return;
  for (const prop of scene.props) for (const g of prop.grabs) {
    if (g.actor !== actor.id || t < g.start || t >= g.end || g.fit?.length !== 2 || prop.def.back) continue;
    const bone = rig.anchors[g.anchor]?.bone, [f1, f2] = g.fit;
    if (bone === undefined || !("anchor" in f1) || rig.anchors[f1.anchor]?.bone !== bone) continue;
    const parts = rig.parts.filter((p): p is RigPart & { type: "switch" } => p.type === "switch" && !!p.palm && p.bone === bone && !(g.anchor in p.variants));
    if (!parts.length || drawnBehind(rig, pose, bone) || carryHold(scene, prop, g, t)) continue;
    const toChar = invert(actorPlacement(actor, t));
    const h = held(scene, actor, prop, g, t, pose, toChar);
    if (!h) continue;
    const right = palmFacing(h);
    // (Tipped to the lips, a glass turns in the wrist: the hand is still seen from the side it was, as
    // round a glass standing up.)
    const seen = drinkAt(g, t) ? palmFacing({ ...h, thumb: [0, -1] }) : right;
    if ("anchor" in f2 || f2.fixed) turnWrist(rig, pose, bone, h, smooth(clamp((Math.abs(right) - PALM_SEEN) / 0.35, 0, 1)));
    if ((parts[0].palm!.hand === "right" ? seen : -seen) > PALM_SEEN) for (const p of parts) pose.state.variant[p.index] = p.palm!.variant;
  }
}

/** Turns a hand about its wrist towards lying square across what it holds, by `weight` of the way. */
function turnWrist(rig: Rig, pose: EvaluatedPose, bone: number, { thumb, fingers }: Held, weight: number): void {
  if (weight <= 0) return;
  // The square direction on the fingers' side.
  let across: Vec2 = [-thumb[1], thumb[0]];
  if (across[0] * fingers[0] + across[1] * fingers[1] < 0) across = [-across[0], -across[1]];
  const by = Math.atan2(fingers[0] * across[1] - fingers[1] * across[0], fingers[0] * across[0] + fingers[1] * across[1]);
  const max = (WRIST_TURN * Math.PI) / 180, a = clamp(by, -max, max) * weight;
  if (Math.abs(a) < 1e-9) return;
  const w = pose.world[bone], at: Vec2 = [w[4], w[5]], c = Math.cos(a), s = Math.sin(a);
  const turn: Mat = [c, s, -s, c, at[0] - (at[0] * c - at[1] * s), at[1] - (at[0] * s + at[1] * c)];
  for (let i = bone; i < rig.bones.length; i++) {
    let b = i;
    while (b > bone) b = rig.bones[b].parent;
    if (b === bone) pose.world[i] = multiply(turn, pose.world[i]);
  }
}

/** Whether a part of a holding hand is under what it holds in this pose: its palm, seen from the front. */
export function underHeld(rig: Rig, pose: EvaluatedPose, part: RigPart): boolean {
  return part.type === "switch" && !!part.palm && !part.palm.over && currentVariant(rig, pose.state, part.index) === part.palm.variant;
}
