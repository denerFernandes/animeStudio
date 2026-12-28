/** Props at a time: held (fitted, hung), kept, riding other props, rigid bodies; cords; screen points. */

import type { PropDef } from "../format/schema";
import { apply, invert, type Mat, multiply, type Vec2 } from "../math";
import { bakeHang, type HangBake, sampleHang } from "../physics";
import { type EvaluatedPose, evaluatePose } from "../pose";
import { viewPoint } from "../pose3d";
import { surfaceY } from "../surface";
import { actorPose, anchorPosition, anchorTurn, baking, resolvingAim } from "./actorPose";
import { cameraAt } from "./camera";
import { transitionCenter } from "./drawing";
import { drinkAt, drinkPlacement, gripOf, mouthFit } from "./drink";
import { actorPlacement, actorPlacementState, drawnAt, inSmoothTime, type Placement, placementMatrix, resolvingMount, samplePlacement } from "./placement";
import type { CompiledActor, CompiledProp, CompiledScene, Grab } from "./types";

/** Hung props whose swing is being baked (the prop's place needed meanwhile hangs straight). */
const hangBaking = new Set<Grab>();

/**
 * Lazily computed swing of a prop hung from a hand (a `grab` with `hang`), over the grab's
 * [start, end) clipped to the scene. It reads the holding anchor's smooth motion (`inSmoothTime`:
 * cartoon timing never changes the physics) at the fixed physics rate, and is the same whichever API
 * first needed it: like `actorBake`, it runs with the aim and mount guards as empty as at the start
 * of a render. Asked while the holder's own springs are being baked (the holder looking at what it
 * carries), the prop hangs straight for that bake and nothing is cached.
 */
export function hangBake(scene: CompiledScene, prop: CompiledProp, grab: Grab): HangBake | undefined {
  const hang = grab.hang;
  if (!hang) return undefined;
  if (grab.hangBake) return grab.hangBake;
  const actor = scene.actors.find((a) => a.id === grab.actor);
  if (!actor || hangBaking.has(grab) || baking.has(actor)) return undefined;
  const aimOuter = [...resolvingAim];
  const mountOuter = [...resolvingMount];
  resolvingAim.clear();
  resolvingMount.clear();
  hangBaking.add(grab);
  try {
    const end = Math.min(grab.end, scene.duration);
    grab.hangBake = inSmoothTime(() =>
      bakeHang({
        start: grab.start,
        duration: Math.max(0, end - grab.start),
        pivotAt: (t) => anchorPosition(scene, actor.id, grab.anchor, t),
        mirroredAt: (t) => {
          const m = actorPlacement(actor, t);
          return m[0] * m[3] - m[1] * m[2] < 0;
        },
        lengthAt: (t) => hang.length * Math.abs(samplePlacement(prop.placement, prop.def, t).scale[1]),
        gravity: hang.gravity,
        damping: hang.damping,
        limit: hang.limit,
      }),
    );
  } finally {
    hangBaking.delete(grab);
    resolvingAim.clear();
    resolvingMount.clear();
    for (const a of aimOuter) resolvingAim.add(a);
    for (const a of mountOuter) resolvingMount.add(a);
  }
  return grab.hangBake;
}

/**
 * How far a hung prop has swung at `t` (degrees from the vertical, scene space, positive = towards
 * +x): 0 when it is not held with `hang`. Taken at its holder's drawing time, like everything
 * attached to the holder (on twos the swing steps with the drawings; the bake itself is smooth).
 */
export function hangAngle(scene: CompiledScene, prop: CompiledProp, t: number): number {
  const grab = prop.grabs.find((g) => t >= g.start && t < g.end);
  if (!grab?.hang) return 0;
  const actor = scene.actors.find((a) => a.id === grab.actor);
  const td = actor ? Math.max(grab.start, drawnAt(scene, actor, t)) : t;
  return sampleHang(hangBake(scene, prop, grab), td);
}

/**
 * A prop hung from the hand: its handle on the anchor, swung by the baked angle about it (rotation
 * −θ: the art's down axis points along (sin θ, cos θ)), and mirrored with its holder. The swing is
 * measured in scene space, so the mirror never reverses it; the prop's own rotation track is
 * ignored while it hangs (gravity decides which way is down) and the anchor's `turn` too.
 */
function hungPlacement(scene: CompiledScene, prop: CompiledProp, grab: Grab, t: number, base: Placement, pose?: EvaluatedPose): Placement {
  const hang = grab.hang!;
  const p = anchorPosition(scene, grab.actor, grab.anchor, t, pose);
  const actor = scene.actors.find((a) => a.id === grab.actor)!;
  const m = actorPlacement(actor, t);
  const flip = base.flip !== m[0] * m[3] - m[1] * m[2] < 0;
  const rot = (-hangAngle(scene, prop, t) * Math.PI) / 180;
  const c = Math.cos(rot), s = Math.sin(rot);
  const px = hang.point[0] * base.scale[0] * (flip ? -1 : 1), py = hang.point[1] * base.scale[1];
  return { ...base, x: p[0] - (px * c - py * s), y: p[1] - (px * s + py * c), rotation: (rot * 180) / Math.PI, flip };
}

/**
 * The shortest a carried prop is drawn along its axis, as a fraction of its length (its line between
 * the hands seen end-on: the box's end, thicker than the line itself to read).
 */
export const CARRY_SHORTEST = 0.35;
/**
 * A carrying hand farther from the camera than the other by more than this fraction of the distance
 * between them (the line between the hands turned more than about 17° from the picture) is behind
 * the prop: drawn under it, not wrapped over its front.
 */
export const CARRY_BEHIND = 0.3;
/** How long (seconds) the hands take to leave a carried prop's points after it is let go. */
export const CARRY_RELEASE = 0.25;

/** A two-handed carry at a moment (see `carryHold`). */
export interface CarryHold {
  /** The prop's placement: x, y, rotation (degrees), scale (foreshortened along its axis), flip. */
  placement: { x: number; y: number; rotation: number; scale: [number, number]; flip: boolean };
  /** The two hands' IK holds (character space): each wrist where its anchor is on its prop point, at the hand's own depth. */
  holds: Record<string, { point: Vec2; weight: number; depth?: number }>;
  /** The anchors whose hands are behind the prop seen from the camera (drawn under it). */
  behind: string[];
}

/** The IK chain a hand anchor is the end of (its bone hangs from the chain's last bone), if any. */
export function anchorChain(actor: CompiledActor, anchor: string) {
  const a = actor.rig.anchors[anchor];
  if (!a) return undefined;
  const parent = actor.rig.bones[a.bone]?.parent;
  return actor.rig.ik.find((k) => k.bones.length > 0 && k.bones[k.bones.length - 1] === parent);
}

const carryCache = new WeakMap<Grab, { t: number; m: Mat; hold: CarryHold }[]>();

/**
 * A two-handed carry (`fit` with two points on two hands, each the end of an IK chain: the kit's
 * `boxFit`): the prop sits between the hands where the playing clip puts them (the pose without
 * reaches: `carry` holds them in front of the belly), level with the line between them, centred on
 * it, and foreshortened along its axis as that line turns away from the picture (on a 2.5D rig: its
 * length in the picture over its length in 3D, `CARRY_SHORTEST` at least). It is never drawn upside
 * down: when the line points the other way (the holder facing left, seen from behind) it is mirrored
 * instead. Then each hand is held where its anchor is on the prop's point (its wrist the anchor's
 * offset from it away, at the hand's own depth), so both hands are on the prop's ends whatever its
 * size; a hand on the far side of it (`CARRY_BEHIND`) is drawn under it. Undefined for any other
 * grab. `t` is a scene time (the pose at the holder's drawing time).
 */
export function carryHold(scene: CompiledScene, prop: CompiledProp, grab: Grab, t: number): CarryHold | undefined {
  const fit = grab.fit;
  if (!fit || fit.length !== 2 || !("anchor" in fit[0]) || !("anchor" in fit[1])) return undefined;
  const f1 = fit[0] as { point: Vec2; anchor: string }, f2 = fit[1] as { point: Vec2; anchor: string };
  const actor = scene.actors.find((a) => a.id === grab.actor);
  if (!actor || f1.anchor === f2.anchor) return undefined;
  const c1 = anchorChain(actor, f1.anchor), c2 = anchorChain(actor, f2.anchor);
  if (!c1 || !c2 || c1 === c2) return undefined;
  const m = actorPlacement(actor, t);
  const cached = carryCache.get(grab);
  const hit = cached?.find((e) => e.t === t && e.m.every((v, i) => v === m[i]));
  if (hit) return hit.hold;
  const rig = actor.rig;
  const free = evaluatePose(rig, { time: drawnAt(scene, actor, t), clips: actor.clips, tracks: actor.tracks, seed: actor.seed, clock: actor.clock });
  const at = (an: string): { anchor: Vec2; wrist: Vec2 } => {
    const a = rig.anchors[an];
    const w = free.world[a.bone];
    return { anchor: apply(multiply(w, rig.bones[a.bone].setupWorldInv), a.at), wrist: [w[4], w[5]] };
  };
  const h1 = at(f1.anchor), h2 = at(f2.anchor);
  // The line between the hands in 3D: how it is foreshortened, which hand is nearer the camera.
  const l1 = c1.bones[c1.bones.length - 1], l2 = c2.bones[c2.bones.length - 1];
  const fr = free.frame3d, v1 = fr?.tipView.get(l1), v2 = fr?.tipView.get(l2);
  let k = 1, seen = 1;
  const behind: string[] = [];
  // The line between the hands' anchors in the picture (character space).
  let ax = h2.anchor[0] - h1.anchor[0];
  const ay = h2.anchor[1] - h1.anchor[1];
  if (fr && v1 && v2) {
    const dx = v2[0] - v1[0], dy = v2[1] - v1[1], d3 = Math.hypot(dx, dy, v2[2] - v1[2]);
    if (d3 > 1e-6) {
      seen = Math.hypot(dx, dy) / d3;
      k = Math.max(CARRY_SHORTEST, seen);
      // Seen nearly end-on the line's direction in the picture is noise (a hair of depth or height
      // between the hands): the prop is drawn as if it were across at least as much as it is long
      // (`CARRY_SHORTEST`), the way the body's left-to-right points then.
      const least = CARRY_SHORTEST * d3;
      if (Math.abs(ax) < least) ax = Math.cos(fr.yaw) < 0 ? -least : least;
      const z1 = fr.tipDepth.get(l1) ?? 0, z2 = fr.tipDepth.get(l2) ?? 0;
      if (z1 - z2 > CARRY_BEHIND * d3) behind.push(f2.anchor);
      else if (z2 - z1 > CARRY_BEHIND * d3) behind.push(f1.anchor);
    }
  }
  // The prop in the scene: its points' middle on the hands' middle, its axis along the hands' line.
  const a1 = apply(m, h1.anchor), a2 = apply(m, h2.anchor);
  const lx = m[0] * ax + m[2] * ay, ly = m[1] * ax + m[3] * ay;
  const base = samplePlacement(prop.placement, prop.def, t);
  const alongX = Math.abs(f2.point[0] - f1.point[0]) >= Math.abs(f2.point[1] - f1.point[1]);
  const scale: [number, number] = alongX ? [base.scale[0] * k, base.scale[1]] : [base.scale[0], base.scale[1] * k];
  const line = Math.atan2(ly, lx);
  const place = (flip: boolean) => {
    const fs = flip ? -1 : 1;
    const p1: Vec2 = [f1.point[0] * scale[0] * fs, f1.point[1] * scale[1]], p2: Vec2 = [f2.point[0] * scale[0] * fs, f2.point[1] * scale[1]];
    return { p1, p2, rot: line - Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) };
  };
  let flip = base.flip;
  let q = place(flip);
  if (Math.cos(q.rot) < 0) q = place((flip = !flip));
  const c = Math.cos(q.rot), s = Math.sin(q.rot);
  const turn = (p: Vec2): Vec2 => [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
  const mid = turn([(q.p1[0] + q.p2[0]) / 2, (q.p1[1] + q.p2[1]) / 2]);
  const x = (a1[0] + a2[0]) / 2 - mid[0], y = (a1[1] + a2[1]) / 2 - mid[1];
  // The hands on the prop's points (character space), each at its own depth (of the body at rest size).
  const toChar = invert(m);
  const K = fr?.k ?? 1, z0 = fr ? viewPoint(fr.pos[0], fr.yaw, fr.pitch)[2] : 0;
  const holds: CarryHold["holds"] = {};
  // (A hand behind the prop goes as far along it as the line between the hands really shows: seen
  // end-on, it is behind the near hand, hidden — not out at the end of a prop drawn longer to read.)
  const along = (p: Vec2, other: Vec2, an: string): Vec2 => {
    if (!behind.includes(an) || seen >= k) return p;
    const u = seen / k;
    return [other[0] + (p[0] - other[0]) * u, other[1] + (p[1] - other[1]) * u];
  };
  for (const [chain, h, p, v] of [[c1, h1, along(q.p1, q.p2, f1.anchor), v1], [c2, h2, along(q.p2, q.p1, f2.anchor), v2]] as const) {
    const tp = turn(p), pc = apply(toChar, [x + tp[0], y + tp[1]]);
    holds[chain.id] = { point: [pc[0] - (h.anchor[0] - h.wrist[0]), pc[1] - (h.anchor[1] - h.wrist[1])], weight: 1, ...(v ? { depth: z0 + (v[2] - z0) / K } : {}) };
  }
  const hold: CarryHold = { placement: { x, y, rotation: (q.rot * 180) / Math.PI, scale, flip }, holds, behind };
  const list = cached ?? [];
  list.push({ t, m, hold });
  if (list.length > 4) list.shift();
  carryCache.set(grab, list);
  return hold;
}

/**
 * The IK holds of an actor's two-handed carries at `t` (`carryHold`), in character space: while it
 * carries, and for `CARRY_RELEASE` after it lets go, the hands easing off the prop's points then.
 */
export function carryHolds(scene: CompiledScene, actor: CompiledActor, t: number): Record<string, { point: Vec2; weight: number; depth?: number }> | undefined {
  let out: Record<string, { point: Vec2; weight: number; depth?: number }> | undefined;
  for (const prop of scene.props) for (const g of prop.grabs) {
    if (g.actor !== actor.id || t < g.start || t >= g.end + CARRY_RELEASE || !g.fit) continue;
    const held = t < g.end;
    const hold = carryHold(scene, prop, g, held ? t : g.end - 1e-4);
    if (!hold) continue;
    const u = held ? 1 : 1 - (t - g.end) / CARRY_RELEASE;
    const w = u * u * (3 - 2 * u);
    for (const [chain, h] of Object.entries(hold.holds)) {
      if (w > (out?.[chain]?.weight ?? 0)) (out ??= {})[chain] = { ...h, weight: w };
    }
  }
  return out;
}

/**
 * A prop fitted to the body: its first point on the first anchor, turned so its second point points
 * at the second anchor (or, with one point, turning with that anchor's bone). The points are taken
 * in the prop's own drawing: scaled, and mirrored when the prop is flipped. Two points on two hands
 * are a two-handed carry (`carryHold`).
 */
function fittedPlacement(scene: CompiledScene, prop: CompiledProp, grab: Grab, t: number, scale: [number, number], flip: boolean, pose?: EvaluatedPose): { x: number; y: number; rotation: number; scale?: [number, number]; side?: "front" | "back"; flip?: boolean } {
  const carry = carryHold(scene, prop, grab, t);
  if (carry) return carry.placement;
  const [f1, f2] = grab.fit! as [{ point: Vec2; anchor: string }, ({ point: Vec2; anchor: string } | { point: Vec2; angle: number; fixed?: boolean } | { point: Vec2; dir: [number, number, number]; view?: string; face?: [number, number, number]; fixed?: boolean })?];
  const fs = flip ? -1 : 1;
  /** A prop point as drawn (scaled, mirrored when flipped). */
  const drawn = (p: Vec2, sc: [number, number]): Vec2 => [p[0] * sc[0] * fs, p[1] * sc[1]];
  /** Direction from the first point to the second, as drawn. */
  const axis = (sc: [number, number]): number => {
    const [ax, ay] = drawn(f1.point, sc), [bx, by] = drawn(f2!.point, sc);
    return Math.atan2(by - ay, bx - ax);
  };
  const a1 = anchorPosition(scene, grab.actor, f1.anchor, t, pose);
  // The first anchor's bone: how it turns from rest (scene space) and whether the actor is mirrored.
  const actor = scene.actors.find((a) => a.id === grab.actor)!;
  const an = actor.rig.anchors[f1.anchor];
  const p = pose ?? actorPose(scene, actor, t);
  const m = multiply(actorPlacement(actor, t), multiply(p.world[an.bone], actor.rig.bones[an.bone].setupWorldInv));
  const mirrored = m[0] * m[3] - m[1] * m[2] < 0;
  const boneTurn = mirrored ? -Math.atan2(m[1], -m[0]) : Math.atan2(m[1], m[0]);
  let rot: number;
  let shortened: [number, number] | undefined;
  let side: "front" | "back" | undefined;
  if (f2 && "anchor" in f2) {
    const a2 = anchorPosition(scene, grab.actor, f2.anchor, t, pose);
    rot = Math.atan2(a2[1] - a1[1], a2[0] - a1[0]) - axis(scale);
  } else if (f2 && "dir" in f2) {
    // A 3D direction seen from the current view (of the body, or of a head turned on its own): it
    // turns and foreshortens as the view turns, then turns with the bone like an angle.
    const r3 = actor.rig.rig3d;
    let yaw = p.frame3d?.yaw ?? 0;
    const pitch = p.frame3d?.pitch ?? ((r3?.pitch ?? 0) * Math.PI) / 180;
    const cv = p.state.controls[f2.view ?? "view"] as unknown;
    const name = typeof cv === "string" ? cv : cv && typeof cv === "object" ? Object.entries(cv as Record<string, number>).sort((a, b) => b[1] - a[1])[0]?.[0] : undefined;
    if (name && r3) {
      const mirror = name.startsWith("~"), deg = r3.views[mirror ? name.slice(1) : name];
      if (deg !== undefined) yaw = ((mirror ? -deg : deg) * Math.PI) / 180;
    }
    const v = viewPoint(f2.dir, yaw, pitch);
    const len = Math.hypot(v[0], v[1]) / (Math.hypot(...f2.dir) || 1);
    // Foreshortened along the prop's own axis (from its first point to its second).
    const alongX = Math.abs(f2.point[0] - f1.point[0]) >= Math.abs(f2.point[1] - f1.point[1]);
    shortened = alongX ? [scale[0] * Math.max(0.2, len), scale[1]] : [scale[0], scale[1] * Math.max(0.2, len)];
    if (f2.face) {
      // A flat prop: as wide across its axis as its front squarely faces the camera (an edge-on phone
      // is its thickness), showing its front or its back.
      const n = viewPoint(f2.face, yaw, pitch), nz = n[2] / (Math.hypot(...f2.face) || 1);
      const across = Math.max(FLAT_EDGE, Math.abs(nz));
      shortened = alongX ? [shortened[0], shortened[1] * across] : [shortened[0] * across, shortened[1]];
      side = nz >= 0 ? "front" : "back";
    }
    const dir = Math.atan2(v[1], v[0]) + (f2.fixed ? 0 : mirrored ? -boneTurn : boneTurn);
    const world = mirrored ? Math.PI - dir : dir;
    rot = world - axis(shortened);
  } else if (f2) {
    // A direction in the actor's frame (mirrored when it faces left), turning with the bone.
    const dir = (f2.angle * Math.PI) / 180 + (f2.fixed ? 0 : mirrored ? -boneTurn : boneTurn);
    const world = mirrored ? Math.PI - dir : dir;
    rot = world - axis(scale);
  } else rot = boneTurn;
  const c = Math.cos(rot), s = Math.sin(rot);
  const [px, py] = drawn(f1.point, shortened ?? scale);
  void prop;
  return { x: a1[0] - (px * c - py * s), y: a1[1] - (px * s + py * c), rotation: (rot * 180) / Math.PI, ...(shortened ? { scale: shortened } : {}), ...(side ? { side } : {}) };
}

/** The thinnest a flat prop held with `fit` `face` is drawn across, as a fraction of its width (seen edge-on: its thickness, thicker than life to read). */
const FLAT_EDGE = 0.3;

/**
 * Placement of a prop: held, in the hand (fitted to the body, hung from it swinging, or on the anchor,
 * turned with it) —
 * its rigid body, if any, only follows the hand then; free, where its rigid body is, else its tracks
 * (on its ground surface).
 */
export function propPlacement(scene: CompiledScene, prop: CompiledProp, t: number, poses?: Map<string, EvaluatedPose>): Placement {
  const own = ownPlacement(scene, prop, t, poses);
  // Resting on another prop (`put`): carried with it, keeping where it sat on it when put there
  // (unless held: a hand takes it off).
  const ride = prop.rides ? [...prop.rides].reverse().find((r) => r.t <= t) : undefined;
  if (!ride || prop.grabs.some((g) => t >= g.start && t < g.end && g.start > ride.t)) return own;
  if (!ride.on) {
    // Taken off (`on: null`): it stays where its carrier had brought it (or its own place if it rode nothing).
    const prev = [...prop.rides!].reverse().find((r) => r.t < ride.t);
    return prev?.on ? { ...propPlacement(scene, prop, ride.t - 1e-4), opacity: own.opacity, z: own.z } : own;
  }
  const carrier = scene.props.find((p) => p.id === ride.on);
  if (!carrier || resolvingRide.has(prop)) return own;
  resolvingRide.add(prop);
  try {
    const at0 = ownPlacement(scene, prop, ride.t), c0 = propPlacement(scene, carrier, ride.t), c = propPlacement(scene, carrier, t, poses);
    const a0 = (c0.rotation * Math.PI) / 180, a = (c.rotation * Math.PI) / 180;
    // (Its place on the carrier, in the carrier's frame at the moment it was put there.)
    const dx = at0.x - c0.x, dy = at0.y - c0.y;
    const lx = dx * Math.cos(-a0) - dy * Math.sin(-a0), ly = dx * Math.sin(-a0) + dy * Math.cos(-a0);
    return { ...own, x: c.x + lx * Math.cos(a) - ly * Math.sin(a), y: c.y + lx * Math.sin(a) + ly * Math.cos(a), rotation: at0.rotation + (c.rotation - c0.rotation) };
  } finally {
    resolvingRide.delete(prop);
  }
}
/** Props whose ride is being resolved (guards against riding cycles). */
const resolvingRide = new Set<CompiledProp>();

/**
 * Where a prop let go with `keep` stays: its placement in the hand at the very end of the grab. Not
 * cached: it may first be asked for while its holder's pose is being resolved (a reach towards it),
 * under the recursion guards, where it would be wrong.
 */
function keptPlacement(scene: CompiledScene, prop: CompiledProp, grab: Grab): Placement {
  return ownPlacement(scene, prop, grab.end - 1e-4);
}

/** A prop's placement of its own: held, kept where it was let go, or its rigid body / tracks (`way` 1: at the lips it is on its way to). */
export function ownPlacement(scene: CompiledScene, prop: CompiledProp, t: number, poses?: Map<string, EvaluatedPose>, way?: 1): Placement {
  const base = samplePlacement(prop.placement, prop.def, t);
  const grab = prop.grabs.find((g) => t >= g.start && t < g.end);
  // Held, it is as visible as the hand that holds it: it fades with its holder, and is not drawn
  // while its holder is not (someone waiting out of sight to come in, their things in their hands).
  if (grab) {
    const holder = scene.actors.find((a) => a.id === grab.actor);
    if (holder) base.opacity *= Math.min(1, Math.max(0, actorPlacementState(holder, t).opacity));
  }
  if (!grab) {
    // Let go with `keep` (and not grabbed since): where the hand left it.
    const kept = prop.grabs.filter((g) => g.keep && g.end <= t).sort((x, y) => y.end - x.end)[0];
    if (kept && !prop.def.body) return keptPlacement(scene, prop, kept);
  }
  if (grab?.drinks) {
    // On its way to the lips, or there (`drink`): between its place in the hand and its place at the mouth.
    const actor = scene.actors.find((a) => a.id === grab.actor)!, d = drinkAt(grab, drawnAt(scene, actor, t));
    if (d) {
      const pose = poses?.get(grab.actor) ?? actorPose(scene, actor, t);
      const atMouth = { ...base, ...fittedPlacement(scene, prop, { ...grab, fit: mouthFit(actor, grab, d.drink, d.tip, pose) }, t, base.scale, base.flip, pose) };
      if (way === 1) return atMouth;
      const inHand = ownPlacement(scene, { ...prop, grabs: [{ ...grab, drinks: undefined }] }, t, new Map([[actor.id, pose]]));
      return drinkPlacement({ ...inHand, opacity: base.opacity }, atMouth, gripOf(actor, grab).point, d.drink.lip, d.way);
    }
  }
  if (grab?.fit) return { ...base, ...fittedPlacement(scene, prop, grab, t, base.scale, base.flip, poses?.get(grab.actor)) };
  if (grab?.hang) return hungPlacement(scene, prop, grab, t, base, poses?.get(grab.actor));
  if (grab) {
    const pose = poses?.get(grab.actor);
    const p = anchorPosition(scene, grab.actor, grab.anchor, t, pose);
    const turn = anchorTurn(scene, grab.actor, grab.anchor, t, pose);
    return { ...base, x: p[0], y: p[1], ...(turn ? { rotation: base.rotation + turn } : {}) };
  }
  const rigid = scene.rigid?.sample(prop.id, t);
  if (rigid) return { ...base, x: rigid.x, y: rigid.y, rotation: rigid.rotation };
  if (prop.ground) base.y = surfaceY(prop.ground.surface, base.x) + prop.ground.offset;
  return base;
}

/**
 * A prop's cord as a screen path: from its tie point to the other end, sagging when slack and, coiled,
 * its loops opening up as it stretches. Cut, the far part springs back to its end for 0.35 s.
 */
export function cordPath(scene: CompiledScene, c: NonNullable<PropDef["cord"]>, propM: Mat, view: Mat, t: number, poses: Map<string, EvaluatedPose>): string | undefined {
  const a = apply(propM, (c.point as Vec2 | undefined) ?? [0, 0]);
  let b: Vec2;
  if (c.to === "up") b = [a[0], a[1] - 4000];
  else if (Array.isArray(c.to)) b = c.to as Vec2;
  else if ("actor" in c.to) b = anchorPosition(scene, c.to.actor, c.to.anchor, t, poses.get(c.to.actor));
  else {
    const to = c.to as { prop: string; point?: Vec2 };
    const other = scene.props.find((q) => q.id === to.prop);
    if (!other) return undefined;
    b = apply(placementMatrix(propPlacement(scene, other, t, poses)), to.point ?? [0, 0]);
  }
  let from: Vec2 = a;
  if (c.cut !== undefined && t >= c.cut) {
    // Snapped: the far part springs back (to its end) and is gone.
    const u = (t - c.cut) / 0.35;
    if (u >= 1) return undefined;
    from = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }
  const dx = b[0] - from[0], dy = b[1] - from[1];
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return undefined;
  const len = c.length ?? dist;
  const ux = dx / dist, uy = dy / dist, nx = -uy, ny = ux;
  const slack = Math.max(0, len - dist), coils = c.coils ?? 0;
  // Coils open up as it stretches.
  const rad = (c.radius ?? 7) * Math.max(0.25, Math.min(1, len / dist));
  const n = Math.max(12, Math.ceil(coils * 14), Math.ceil(dist / 12));
  const pts: string[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    // Slack hangs down (a parabola), more in the middle.
    const sag = slack * 0.5 * 4 * u * (1 - u);
    let x = from[0] + dx * u, y = from[1] + dy * u + sag;
    if (coils > 0) {
      const th = u * coils * Math.PI * 2;
      const along = rad * 0.6 * Math.cos(th), across = rad * Math.sin(th);
      x += ux * along + nx * across;
      y += uy * along + ny * across;
    }
    const q = apply(view, [x, y]);
    pts.push(`${Math.round(q[0] * 10) / 10} ${Math.round(q[1] * 10) / 10}`);
  }
  return `M${pts.join(" L")}`;
}

/** Screen position of an actor (its posed head anchor), prop or scene point at time t. */
export function screenPoint(scene: CompiledScene, target: string | Vec2, t: number): Vec2 {
  return transitionCenter(scene, cameraAt(scene, t), target, t);
}
