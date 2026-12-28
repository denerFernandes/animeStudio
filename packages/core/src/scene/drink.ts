/** Drinking from a held prop (the `drink` action): from the hand to the lips, tipped, and back. */

import { apply, clamp, invert, lerp, multiply, type Vec2 } from "../math";
import type { EvaluatedPose } from "../pose";
import { fromView, type IkHold, type V3, viewPoint } from "../pose3d";
import { closeHands } from "./hands";
import { actorPlacement, type Placement, placementMatrix } from "./placement";
import { anchorChain, ownPlacement } from "./props";
import type { CompiledActor, CompiledProp, CompiledScene, Grab, GrabDrink } from "./types";

/** Seconds the prop takes from the hand's place to the lips, and back (at most a third of the action). */
const RAISE = 0.5;
/** How far below the lips the bottom is when the prop gets there, in degrees: hardly tipped yet. */
const ARRIVES = -55;
/** Fits of the hand on the prop at the lips: each leaves about a tenth of the miss. */
const FITS = 4;

const smooth = (u: number): number => u * u * (3 - 2 * u);

/** Seconds the prop is on its way to the lips (and back) in a drink. */
const raiseOf = (d: GrabDrink): number => Math.min(RAISE, (d.end - d.start) / 3);

/** A drink at a moment: how far the prop is from the hand's place (0) to the lips (1), and its tip (degrees, the bottom above the lips). */
export function drinkAt(grab: Grab | undefined, t: number): { drink: GrabDrink; way: number; tip: number } | undefined {
  const drink = grab?.drinks?.find((d) => t > d.start && t < d.end);
  if (!drink) return undefined;
  const raise = raiseOf(drink), there = drink.start + raise, held = drink.end - raise - there;
  const way = smooth(clamp(Math.min(t - drink.start, drink.end - t) / raise, 0, 1));
  // Tipped little by little as it empties, from just before it is at the lips to two thirds of the
  // time there; nearly upright again as it leaves them.
  const u = clamp((t - there + raise * 0.25) / (held * 0.65 + raise * 0.25), 0, 1);
  const down = clamp((drink.end - raise * 0.75 - t) / (raise * 0.5), 0, 1);
  return { drink, way, tip: lerp(ARRIVES, drink.tip, smooth(u) * smooth(down)) };
}

/** On which side of the body a hand is: -1 for the right hand of a rig seen from the front (x < 0), 1 for the left. */
const sideOf = (actor: CompiledActor, anchor: string): number => ((actor.rig.anchors[anchor]?.at[0] ?? -1) < 0 ? -1 : 1);

/**
 * The fit of a prop at the lips: the lip on the mouth, the bottom ahead, `tip` degrees above the lips
 * — and seen from the front a little to the drinking hand's side, or the glass would be end-on (from
 * any other angle ahead is already across the picture, and to that side it would be end-on there).
 */
export function mouthFit(actor: CompiledActor, grab: Grab, drink: GrabDrink, tip: number, pose: EvaluatedPose): NonNullable<Grab["fit"]> {
  const a = (tip * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const aside = 0.5 * clamp(1 - Math.abs(Math.sin(pose.frame3d?.yaw ?? 0)) / 0.25, 0, 1);
  return [
    { point: drink.lip, anchor: "mouth" },
    actor.rig.rig3d ? { point: drink.bottom, dir: [aside * sideOf(actor, grab.anchor) * c, -s, Math.sqrt(1 - aside * aside) * c], view: "head", fixed: true } : { point: drink.bottom, angle: -tip, fixed: true },
  ];
}

/**
 * A held prop's placement on its way between the hand and the lips: turning from the one to the
 * other on the hand that takes it there, and exactly on the mouth over the last tenth of the way (an
 * arm too short for it still leaves the glass at the lips).
 */
export function drinkPlacement(inHand: Placement, atMouth: Placement, grip: Vec2, lip: Vec2, way: number): Placement {
  const turn = ((((atMouth.rotation - inHand.rotation) % 360) + 540) % 360) - 180;
  const out: Placement = { ...inHand, rotation: inHand.rotation + turn * way, scale: [lerp(inHand.scale[0], atMouth.scale[0], way), lerp(inHand.scale[1], atMouth.scale[1], way)] };
  const m = placementMatrix(out);
  const off = (point: Vec2, on: Placement): Vec2 => {
    const a = apply(placementMatrix(on), point), b = apply(m, point);
    return [a[0] - b[0], a[1] - b[1]];
  };
  const h = off(grip, inHand), l = off(lip, atMouth), on = smooth(clamp((way - 0.9) / 0.1, 0, 1));
  return { ...out, x: out.x + lerp(h[0], l[0], on), y: out.y + lerp(h[1], l[1], on) };
}

/** The point of a held prop's art that is in the hand, and the hand's anchor it is on. */
export const gripOf = (actor: CompiledActor, grab: Grab): { point: Vec2; anchor: string } => {
  const f = grab.fit?.[0], bone = actor.rig.anchors[grab.anchor]?.bone;
  return f && "anchor" in f && actor.rig.anchors[f.anchor]?.bone === bone ? { point: f.point, anchor: f.anchor } : { point: [0, 0], anchor: grab.anchor };
};

const dot = (p: V3, q: V3): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const cross = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const unit3 = (p: V3): V3 => {
  const l = Math.hypot(...p) || 1;
  return [p[0] / l, p[1] / l, p[2] / l];
};
/** `p` turned about a unit axis. */
const about = (p: V3, axis: V3, angle: number): V3 => {
  const c = Math.cos(angle), n = Math.sin(angle), q = cross(axis, p), k = dot(axis, p) * (1 - c);
  return [p[0] * c + q[0] * n + axis[0] * k, p[1] * c + q[1] * n + axis[1] * k, p[2] * c + q[2] * n + axis[2] * k];
};

/**
 * The elbow's side of the line from the shoulder to the wrist as that line turns from `l0` to `l1`:
 * from `a` round to `b`, by one angle settled for the whole way (taken anew for each line, it would
 * turn from one way round to the other in the middle). Nearly half a turn goes by `outer`.
 */
function sideOnTheWay(l0: V3, l1: V3, a: V3, b: V3, outer: V3): (line: V3, u: number) => V3 {
  const from = unit3(l0);
  const square = (p: V3, d: V3): V3 => {
    const k = dot(p, d);
    return unit3([p[0] - d[0] * k, p[1] - d[1] * k, p[2] - d[2] * k]);
  };
  const start = square(a, from);
  // (Carried along with the line, without turning about it.)
  const carried = (d: V3): V3 => {
    const axis = cross(from, d), n = Math.hypot(...axis);
    return n < 1e-9 ? start : about(start, [axis[0] / n, axis[1] / n, axis[2] / n], Math.atan2(n, dot(from, d)));
  };
  const end = unit3(l1), x = carried(end), to = square(b, end);
  let angle = Math.atan2(dot(cross(x, to), end), dot(x, to));
  if (Math.abs(angle) > 2 && dot(about(x, end, angle / 2), outer) < 0) angle -= 2 * Math.PI * Math.sign(angle);
  return (line, u) => {
    const d = unit3(line);
    return about(carried(d), d, angle * u);
  };
}

/**
 * The pose of an actor that is drinking: the arm brings the hand to the prop as the prop goes to the
 * lips, and keeps it there while it is tipped. `pose` is the pose without it (where the hand would be:
 * a clip's, a reach's) and `held` poses the actor again with a chain held. The elbow goes down by
 * the hand's own side — never across the face, which is where a hand simply reaching for the mouth
 * may put it.
 */
export function drinkPose(scene: CompiledScene, actor: CompiledActor, t: number, pose: EvaluatedPose, held: (chain: string, hold: IkHold) => EvaluatedPose): EvaluatedPose {
  let now: { prop: CompiledProp; grab: Grab; way: number } | undefined;
  for (const prop of scene.props) for (const grab of prop.grabs) {
    if (!grab.drinks || grab.actor !== actor.id || t < grab.start || t >= grab.end) continue;
    const d = drinkAt(grab, t);
    if (d && d.way > (now?.way ?? 0)) now = { prop, grab, way: d.way };
  }
  const chain = now && anchorChain(actor, now.grab.anchor);
  if (!now || !chain) return pose;
  const { prop, grab, way } = now, { rig } = actor, grip = gripOf(actor, grab), a = rig.anchors[grip.anchor];
  const last = chain.bones[chain.bones.length - 1];
  const toChar = invert(actorPlacement(actor, t));
  const handAt = (p: EvaluatedPose): Vec2 => apply(multiply(p.world[a.bone], rig.bones[a.bone].setupWorldInv), a.at);
  /** Where the prop's grip is with the prop at the lips of this pose's head. */
  const atLips = (p: EvaluatedPose): Vec2 => apply(toChar, apply(placementMatrix(ownPlacement(scene, prop, t, new Map([[actor.id, p]]), 1)), grip.point));
  const wrist: Vec2 = [pose.world[a.bone][4], pose.world[a.bone][5]], elbow: Vec2 = [pose.world[last][4], pose.world[last][5]];
  // Where the forearm comes from: as it did, turning to from below (in 3D, by the hand's own side).
  const fr = pose.frame3d, r3 = rig.rig3d;
  const unit = (v: readonly number[]): Vec2 => {
    const l = Math.hypot(v[0], v[1]) || 1;
    return [v[0] / l, v[1] / l];
  };
  const was = unit([elbow[0] - wrist[0], elbow[1] - wrist[1]]), will: Vec2 = [0.17, 0.98];
  // In 3D: from the hand's own depth to in front of the face, and from the elbow's own side.
  let near: { from: number; to: number } | undefined, line: ((point: Vec2, u: number) => V3) | undefined, side: V3 | undefined;
  const own: V3 = [0.55 * sideOf(actor, grab.anchor), 1, 0.25];
  const v = fr?.tipView.get(last), ia = r3?.byIndex.get(chain.bones[0]), ib = r3?.byIndex.get(last);
  if (fr && r3 && v && ia !== undefined && ib !== undefined) {
    const k = fr.k ?? 1, z0 = viewPoint(fr.pos[0], fr.yaw, fr.pitch)[2], size = (z: number) => z0 + (z - z0) / k;
    const face = r3.clear.filter((c) => rig.bones[a.bone].parent === c.lower).flatMap((c) => c.keepOut.map((i) => r3.keepOut[i])).map((o) => {
      const at = viewPoint([o.at[0], o.at[1], o.at[2] + o.radii[2]], fr.yaw, fr.pitch), base = viewPoint(fr.pos[r3.byIndex.get(o.bone)!], fr.yaw, fr.pitch);
      return base[2] + at[2] * k;
    });
    const z1 = face.length ? Math.max(...face) : v[2];
    near = { from: size(v[2]), to: size(z1) };
    const at = (p: Vec2, z: number): V3 => fromView([p[0] - fr.off[0], p[1] - fr.off[1]], z, fr.yaw, fr.pitch);
    const s = fr.pos[ia], e = fr.pos[ib];
    line = (point, u) => {
      const q = at(point, lerp(v[2], z1, u));
      return [q[0] - s[0], q[1] - s[1], q[2] - s[2]];
    };
    // (The elbow's side now: from the middle of the line between the shoulder and the wrist.)
    const l = line([v[0], v[1]], 0);
    side = [e[0] - s[0] - l[0] / 2, e[1] - s[1] - l[1] / 2, e[2] - s[2] - l[2] / 2];
  }
  let pole = (_line: V3, _u: number): V3 => own;
  const reach = (point: Vec2, u: number): EvaluatedPose => held(chain.id, {
    point, weight: 1, from: unit([lerp(was[0], will[0], u), lerp(was[1], will[1], u)]),
    ...(line ? { pole: pole(line(point, u), u) } : {}),
    ...(near ? { depth: lerp(near.from, near.to, u) } : {}),
  });
  // Where the wrist goes to have the hand on the prop at the lips.
  let there = wrist;
  for (let n = 0; n < FITS; n++) {
    // (Closed on the prop, the hand turns at the wrist: measured on a copy, the pose itself is closed later.)
    const posed = reach(there, 1), trial: EvaluatedPose = { ...posed, state: { ...posed.state, variant: posed.state.variant.slice() }, world: posed.world.slice() };
    closeHands(scene, actor, t, trial);
    const to = atLips(trial), at = handAt(trial);
    there = [there[0] + to[0] - at[0], there[1] + to[1] - at[1]];
  }
  if (way === 1) return reach(there, 1);
  if (line && side) pole = sideOnTheWay(line(wrist, 0), line(there, 1), side, own, [own[0], 0, 0.5]);
  // On the way the wrist goes straight there, and the hand turns over as the forearm passes the line of sight.
  return reach([lerp(wrist[0], there[0], way), lerp(wrist[1], there[1], way)], way);
}
