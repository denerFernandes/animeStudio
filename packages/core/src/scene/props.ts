/** Props at a time: held (fitted, hung), kept, riding other props, rigid bodies; cords; screen points. */

import type { PropDef } from "../format/schema";
import { apply, type Mat, multiply, type Vec2 } from "../math";
import { bakeHang, type HangBake, sampleHang } from "../physics";
import type { EvaluatedPose } from "../pose";
import { viewPoint } from "../pose3d";
import { surfaceY } from "../surface";
import { actorPose, anchorPosition, anchorTurn, baking, resolvingAim } from "./actorPose";
import { cameraAt } from "./camera";
import { transitionCenter } from "./drawing";
import { actorPlacement, drawnAt, inSmoothTime, type Placement, placementMatrix, resolvingMount, samplePlacement } from "./placement";
import type { CompiledProp, CompiledScene, Grab } from "./types";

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
 * A prop fitted to the body: its first point on the first anchor, turned so its second point points
 * at the second anchor (or, with one point, turning with that anchor's bone). The points are taken
 * in the prop's own drawing: scaled, and mirrored when the prop is flipped.
 */
function fittedPlacement(scene: CompiledScene, prop: CompiledProp, grab: Grab, t: number, scale: [number, number], flip: boolean, pose?: EvaluatedPose): { x: number; y: number; rotation: number; scale?: [number, number]; side?: "front" | "back" } {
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

/** A prop's placement of its own: held, kept where it was let go, or its rigid body / tracks. */
function ownPlacement(scene: CompiledScene, prop: CompiledProp, t: number, poses?: Map<string, EvaluatedPose>): Placement {
  const base = samplePlacement(prop.placement, prop.def, t);
  const grab = prop.grabs.find((g) => t >= g.start && t < g.end);
  if (!grab) {
    // Let go with `keep` (and not grabbed since): where the hand left it.
    const kept = prop.grabs.filter((g) => g.keep && g.end <= t).sort((x, y) => y.end - x.end)[0];
    if (kept && !prop.def.body) return keptPlacement(scene, prop, kept);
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
