/** Compilers of `fall` and `getUp`: placement keys, clips and the lying pose of an actor knocked down and back up. */

import { fallHeight, type FallKeys, groundParts, hipBone, lyingPose, planFall, planGetUp } from "../fall";
import type { ActionDef } from "../format/schema";
import type { Key } from "../keyframes";
import type { ClipInstance } from "../pose";
import type { Rig } from "../rig";
import { type CompileContext, requireActor } from "./context";
import { SceneError } from "./errors";
import { KeyBuffer } from "./tracks";

/** A `face` or a walk while down after a fall would mirror or drag the lying body: `getUp` comes first. */
export function notDown(ctx: CompileContext, actor: string, what: string, path: string) {
  const { fallen } = ctx;
  const f = fallen.get(actor);
  if (f) throw new SceneError(`"${actor}" is down (fell at ${f.at}s): ${what} needs a getUp first`, path);
}

/** The `y` of a fall: placement `y`, or the height over the ground surface for a grounded actor. */
export function fallY(ctx: CompileContext, actorId: string): KeyBuffer {
  const { actorBuffers, actors } = ctx;
  const b = actorBuffers.get(actorId)!;
  if (!actors.find((x) => x.id === actorId)!.ground) return b.placement.y;
  return (b.lift ??= new KeyBuffer(0));
}

/** Placement keys from `planFall` / `planGetUp`, taking over what was planned from their start. */
function pushFallKeys(ctx: CompileContext, actorId: string, at: number, keys: FallKeys) {
  const { actorBuffers } = ctx;
  const b = actorBuffers.get(actorId)!;
  const lists: [KeyBuffer, Key[]][] = [[b.placement.x, keys.x], [fallY(ctx, actorId), keys.y], [b.placement.rotation, keys.rotation], [b.placement.scale, keys.scale]];
  for (const [buf, list] of lists) {
    if (!list.length) continue;
    buf.takeOver(at);
    buf.push(...list);
  }
}

/** The view (a pose name) an actor is drawn in at `t`: the heaviest weight of its `view` control. */
function viewAt(ctx: CompileContext, actorId: string, rig: Rig, t: number): string | undefined {
  const { actorBuffers } = ctx;
  if (!rig.controls.view) return undefined;
  const v = actorBuffers.get(actorId)!.channels.get("controls.view")?.valueAt(t);
  if (typeof v === "string") return v;
  if (v && typeof v === "object" && !Array.isArray(v)) return Object.entries(v as Record<string, number>).sort((x, y) => y[1] - x[1])[0]?.[0];
  return undefined;
}

export function compileFall(ctx: CompileContext, a: Extract<ActionDef, { action: "fall" }>, path: string) {
  const { walkClips, fallen, channelBuffer } = ctx;
  const { buffers, rig } = requireActor(ctx, a.actor, path);
  const prior = fallen.get(a.actor);
  if (prior) throw new SceneError(`"${a.actor}" is already down (fell at ${prior.at}s): getUp first`, path);
  const mount = buffers.mounts.filter((m) => m.t <= a.at + 1e-9).sort((x, y) => x.t - y.t).pop();
  if (mount?.on) throw new SceneError(`"${a.actor}" is riding "${mount.on}": get off first (mount on: null), then fall`, path);
  for (const [k, name] of [["clip", a.clip], ["pose", a.pose]] as const) {
    if (typeof name === "string" && !rig.clips[name]) throw new SceneError(`fall: unknown ${k === "clip" ? "flight" : "lying"} clip "${name}". Known clips: ${Object.keys(rig.clips).join(", ") || "none"}.`, path);
  }
  const side = a.side ?? "back";
  const dir: 1 | -1 = buffers.placement.flip.valueAt(a.at) ? -1 : 1;
  const sc = buffers.placement.scale.valueAt(a.at) as number | [number, number];
  const scale: [number, number] = Array.isArray(sc) ? [Math.abs(sc[0]), Math.abs(sc[1])] : [Math.abs(sc), Math.abs(sc)];
  const x = buffers.placement.x.valueAt(a.at) as number;
  const y = fallY(ctx, a.actor).valueAt(a.at) as number;
  // (Moving — a walk under way — the body carries on with the speed it had.)
  const velocity = a.at > 0.02 ? (x - (buffers.placement.x.valueAt(a.at - 0.02) as number)) / 0.02 : 0;
  let away: 1 | -1 = side === "back" ? (-dir as 1 | -1) : dir;
  if (a.from !== undefined) {
    if (a.from === a.actor) throw new SceneError("fall: an actor cannot be thrown away from itself", path);
    const xf = requireActor(ctx, a.from, path).buffers.placement.x.valueAt(a.at) as number;
    if (Math.abs(x - xf) > 1e-6) away = x > xf ? 1 : -1;
  }
  const height = fallHeight(rig) * scale[1];
  // (Thrown, the hips land about 0.9 of the standing height away: half of it the throw, the rest the
  // body sitting back and turning about its feet.)
  const distance = a.distance ?? (a.from !== undefined ? 0.5 * height : 0);
  const hop = a.height ?? (distance > 0 ? 0.15 * height : 0);
  const thrown = distance > 0 || hop > 0;
  const duration = a.duration ?? (thrown ? 0.85 : 0.45);
  // The limbs: a flight clip timed to end as the hips land (default the rig's `knocked`), then the
  // lying pose from the landing (default `down`) — both made for falling on the back.
  const flightName = a.clip === null ? undefined : (a.clip ?? (side === "back" && rig.clips.knocked ? "knocked" : undefined));
  const poseName = a.pose === null ? undefined : (a.pose ?? (side === "back" && rig.clips.down ? "down" : undefined));
  const pose = lyingPose(rig, { dir, side, scale, view: viewAt(ctx, a.actor, rig, a.at) });
  const plan = planFall({
    at: a.at,
    x,
    y,
    rotation: buffers.placement.rotation.valueAt(a.at) as number,
    scale,
    floor: y,
    dir,
    away,
    pose,
    duration,
    distance,
    hop,
    height,
    spin: a.spin ?? false,
    squash: a.squash ?? true,
    staged: !!flightName,
    velocity,
  });
  pushFallKeys(ctx, a.actor, a.at, plan);
  // Back to the actor's own scale after the squash (a number stays a number: a later `set` eases from it).
  if (plan.scale.length) buffers.placement.scale.push({ t: plan.end + 1e-3, v: sc, ease: "step" });
  // A walk under way ends: its clip fades out as the body leaves its feet.
  for (const inst of buffers.clips) {
    if (walkClips.has(inst) && inst.start <= a.at && inst.end > a.at + 0.12) {
      inst.end = a.at + 0.12;
      inst.fadeOut = Math.min(inst.fadeOut, 0.12);
    }
  }
  // The limbs: the flight clip, timed to end as the hips touch down (its last pose held until
  // then), and from that moment the lying clip — played once and held (a loop keeps looping) —
  // which should start where the flight clip ends: the two only crossfade over a few frames.
  const clips: ClipInstance[] = [];
  const XFADE = poseName && flightName ? 0.1 : 0.3;
  if (flightName) {
    const clip = rig.clips[flightName];
    clips.push({ clip: flightName, start: a.at, end: poseName ? plan.land + XFADE : Infinity, speed: clip.duration / duration, loop: false, fadeIn: 0.04, fadeOut: XFADE, layer: 0, blend: "override", weight: 1 });
  }
  if (poseName) clips.push({ clip: poseName, start: plan.land, end: Infinity, speed: 1, loop: rig.clips[poseName].loop, fadeIn: XFADE, fadeOut: 0.4, layer: 0, blend: "override", weight: 1 });
  buffers.clips.push(...clips);
  // The neck lines the head up with the spine (and lifts a big head off the floor) as the back
  // slaps down; the shadow on the floor goes as the feet leave it (the actor's rotation would turn
  // it with the body).
  if (pose.neck) {
    const t = Math.max(a.at, plan.land - 0.1);
    channelBuffer(a.actor, `bones.${pose.neck.bone}.rotation`).transition(t, pose.neck.rotation, 0.2, "sineInOut");
    if (pose.neck.spread) channelBuffer(a.actor, `bones.${pose.neck.bone}.spread`).transition(t, pose.neck.spread, 0.2, "sineInOut");
  }
  const shadows = groundParts(rig);
  for (const id of shadows) channelBuffer(a.actor, `parts.${id}.opacity`).transition(a.at, 0, thrown ? 0.1 : duration * 0.6, "sineInOut");
  fallen.set(a.actor, { at: a.at, land: plan.land, floor: y, dir, pose, scale: sc, shadows, clips });
}

export function compileGetUp(ctx: CompileContext, a: Extract<ActionDef, { action: "getUp" }>, path: string) {
  const { fallen, channelBuffer } = ctx;
  const { buffers, rig } = requireActor(ctx, a.actor, path);
  const f = fallen.get(a.actor);
  if (!f) throw new SceneError(`"${a.actor}" is not down: getUp needs a fall before it`, path);
  if (typeof a.clip === "string" && !rig.clips[a.clip]) throw new SceneError(`getUp: unknown clip "${a.clip}". Known clips: ${Object.keys(rig.clips).join(", ") || "none"}.`, path);
  const duration = a.duration ?? 1.2;
  const sc = buffers.placement.scale.valueAt(a.at) as number | [number, number];
  const scale: [number, number] = Array.isArray(sc) ? [Math.abs(sc[0]), Math.abs(sc[1])] : [Math.abs(sc), Math.abs(sc)];
  // Sitting up about the hips (the bone the legs hang from lowered so the feet stay on the floor),
  // then standing up over the feet.
  const hb = hipBone(rig);
  const up = planGetUp({
    at: a.at,
    duration,
    x: buffers.placement.x.valueAt(a.at) as number,
    y: fallY(ctx, a.actor).valueAt(a.at) as number,
    floor: f.floor,
    rotation: buffers.placement.rotation.valueAt(a.at) as number,
    scale,
    dir: f.dir,
    pose: f.pose,
    ...(hb ? { hipBone: hb } : {}),
  });
  pushFallKeys(ctx, a.actor, a.at, up);
  if (hb && up.hipsY.length) {
    const buf = channelBuffer(a.actor, `bones.${hb}.y`);
    const before = buf.valueAt(a.at);
    buf.takeOver(a.at);
    // Until the getUp the hips keep what they had: the channel's first key would otherwise hold from
    // the start of the scene (the lowered hips of the sit-up, a crouch long before the fall).
    if (before !== undefined && a.at > 0 && !buf.keys.some((k) => k.t < a.at - 1e-9)) buf.push({ t: 0, v: before, ease: "step" });
    buf.push({ ...up.hipsY[0], ease: "step" }, ...up.hipsY.slice(1));
  }
  // (Up before the landing's squash is over: eased back to the actor's own scale, as a pair, then
  // the number it was.)
  if (JSON.stringify(sc) !== JSON.stringify(f.scale)) {
    const own = f.scale, ease = Math.min(0.15, duration);
    buffers.placement.scale.transition(a.at, Array.isArray(own) ? own : [own, own], ease, "sineInOut");
    if (!Array.isArray(own)) buffers.placement.scale.push({ t: a.at + ease + 1e-3, v: own, ease: "step" });
  }
  // The limbs: the getting-up clip (default the rig's `rise`) over the whole move, crossfading out
  // of the lying pose and, at its end, into whatever plays under it; without one the lying pose
  // just lets go as the body rises.
  const riseName = a.clip === null ? undefined : (a.clip ?? (rig.clips.rise ? "rise" : undefined));
  const fade = riseName ? Math.min(0.15, duration * 0.3) : duration * 0.55;
  for (const inst of f.clips) {
    if (inst.end > a.at + fade) {
      inst.end = a.at + fade;
      inst.fadeOut = Math.min(fade, Math.max(0.05, a.at + fade - inst.start));
    }
  }
  if (riseName) {
    const clip = rig.clips[riseName];
    buffers.clips.push({ clip: riseName, start: a.at, end: a.at + duration + 0.2, speed: clip.duration / duration, loop: false, fadeIn: fade, fadeOut: 0.2, layer: 0, blend: "override", weight: 1 });
  }
  // The neck straightens; the shadow comes back once the body is nearly upright.
  if (f.pose.neck) {
    channelBuffer(a.actor, `bones.${f.pose.neck.bone}.rotation`).transition(a.at, 0, duration * 0.5, "sineInOut");
    if (f.pose.neck.spread) channelBuffer(a.actor, `bones.${f.pose.neck.bone}.spread`).transition(a.at, 0, duration * 0.5, "sineInOut");
  }
  for (const id of f.shadows) channelBuffer(a.actor, `parts.${id}.opacity`).transition(a.at + duration * 0.7, 1, duration * 0.3, "sineInOut");
  fallen.delete(a.actor);
}
