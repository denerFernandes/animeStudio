/** Compilers of the script actions that act on actors and props (play, set, pose, walkTo, say, grab, …). */

import type { Ease } from "../easing";
import type { ActionDef, MouthCue } from "../format/schema";
import { cuesFromText } from "../lipsync";
import type { Vec2 } from "../math";
import type { ClipInstance } from "../pose";
import { resolveChannel } from "../rig";
import { type CompileContext, firstControl, requireActor, setPose } from "./context";
import { SceneError } from "./errors";
import { notDown } from "./fallActions";
import { compileStageAction } from "./stageActions";
import { ACCEL, checkPoseValue, cuesToVisemeKeys, DECEL, easeOf, hangLength, KeyBuffer, toCues, TURN_ROUND } from "./tracks";
import { type Grab, type GrabHang, PLACEMENT, type PlacementProp, type ReachKey } from "./types";

/** Compiles one script action into the context's key buffers and lists (actions compile in time order). */
export function compileAction(ctx: CompileContext, a: ActionDef, path: string): void {
  const { doc, assets, rigCache, walkClips, actorIds, propIds, props, channelBuffer, audioEvent, walksIn3d, walkSpans, strides } = ctx;
  switch (a.action) {
    case "play": {
      const { buffers, rig } = requireActor(ctx, a.actor, path);
      const clip = rig.clips[a.clip];
      if (!clip) throw new SceneError(`unknown clip "${a.clip}". Known clips: ${Object.keys(rig.clips).join(", ") || "none"}.`, path);
      const speed = a.speed ?? 1;
      const loop = a.loop ?? clip.loop;
      // Started part-way (`from`): what is left of a clip played once is what it lasts.
      const from = Math.min(a.from ?? 0, loop ? Infinity : clip.duration);
      const end = a.duration !== undefined ? a.at + a.duration : loop ? Infinity : a.at + Math.max(1e-3, (clip.duration - from) / speed);
      buffers.clips.push({
        clip: a.clip,
        start: a.at,
        end,
        speed,
        loop,
        fadeIn: a.fadeIn ?? 0.2,
        fadeOut: a.fadeOut ?? 0.2,
        layer: a.layer ?? 0,
        blend: a.blend ?? "override",
        weight: a.weight ?? 1,
        ...(from > 0 ? { offset: from } : {}),
      });
      return;
    }
    case "set": {
      const { buffers, rig } = requireActor(ctx, a.actor, path);
      const duration = a.duration ?? 0;
      const ease = easeOf(a.ease, "sineInOut");
      if ((PLACEMENT as readonly string[]).includes(a.channel)) {
        buffers.placement[a.channel as PlacementProp].transition(a.at, a.value, a.channel === "flip" || a.channel === "z" ? 0 : duration, ease);
        return;
      }
      const ref = resolveChannel(rig, a.channel);
      if (ref.kind === "control" && rig.controls[ref.name].type === "pose") {
        checkPoseValue(rig, ref.name, a.value, path);
        setPose(ctx, a.actor, ref.name, a.value, a.at, duration, ease);
        return;
      }
      channelBuffer(a.actor, a.channel).transition(a.at, a.value, duration, ease);
      return;
    }
    case "pose": {
      const { rig } = requireActor(ctx, a.actor, path);
      firstControl(rig, "pose", a.control, path);
      checkPoseValue(rig, a.control, a.value, path);
      setPose(ctx, a.actor, a.control, a.value, a.at, a.duration ?? 0.3, easeOf(a.ease, "sineInOut"));
      return;
    }
    case "walkTo": {
      const { buffers, rig } = requireActor(ctx, a.actor, path);
      notDown(ctx, a.actor, "walkTo", path);
      const clipName = a.clip ?? "walk";
      const clip = rig.clips[clipName];
      if (!clip) throw new SceneError(`walkTo needs a "${clipName}" clip on "${rig.name}". Known clips: ${Object.keys(rig.clips).join(", ") || "none"}.`, path);
      const x0 = buffers.placement.x.valueAt(a.at) as number;
      const y0 = buffers.placement.y.valueAt(a.at) as number;
      const y1 = a.y ?? y0;
      // The walk takes over from where the actor is: a move under way (on either axis) stops here.
      for (const [buf, from] of [
        [buffers.placement.x, x0],
        [buffers.placement.y, y0],
      ] as const) {
        if (buf.takeOver(a.at)) buf.push({ t: a.at, v: from, ease: "linear" });
      }
      const distance = Math.hypot(a.x - x0, y1 - y0);
      if (distance < 1e-6) return;
      const duration = a.duration ?? distance / (a.speed ?? 220);
      walkSpans.push({ actor: a.actor, path, start: a.at, end: a.at + duration });
      // Trapezoidal velocity profile: accelerate, cruise, decelerate (no foot sliding pops).
      const ramp = Math.min(0.3, duration / 3);
      const v = distance / (duration - ramp);
      const rampDist = (v * ramp) / 2;
      const ux = (a.x - x0) / distance;
      const uy = (y1 - y0) / distance;
      for (const [buf, from, to, u] of [
        [buffers.placement.x, x0, a.x, ux],
        [buffers.placement.y, y0, y1, uy],
      ] as const) {
        if (Math.abs(to - from) < 1e-9) continue;
        if (a.ease) {
          buf.transition(a.at, to, duration, a.ease as Ease, from);
          continue;
        }
        buf.push(
          { t: a.at, v: from, ease: "linear" },
          { t: a.at + ramp, v: from + u * rampDist, ease: ACCEL },
          { t: a.at + duration - ramp, v: to - u * rampDist, ease: "linear" },
          { t: a.at + duration, v: to, ease: DECEL },
        );
      }
      if (Math.abs(a.x - x0) > 1e-6) {
        const was = !!buffers.placement.flip.valueAt(a.at), now = a.x < x0;
        const r3 = rig.rig3d, vb = r3 && "view" in rig.controls ? channelBuffer(a.actor, "controls.view") : undefined;
        const cur = vb?.valueAt(a.at);
        const view = typeof cur === "string" ? cur : cur && typeof cur === "object" && !Array.isArray(cur) ? (Object.entries(cur as Record<string, number>).sort((x, y) => y[1] - x[1])[0]?.[0] ?? "profile") : "profile";
        if (was !== now && r3 && vb && view in r3.views && r3.views[view] > 1 && r3.views[view] < 179) {
          // A 2.5D rig turning round to walk back turns through the drawn angles to the front (or
          // the back, when it is turned away), mirrors there — where the drawing is symmetric — and
          // turns on to the same angle the other way: no mirror flip of a three-quarter drawing.
          const via = r3.views[view] > 90 ? "back" : "front";
          const half = Math.min(TURN_ROUND, duration * 0.25) / 2;
          if (via in r3.views) {
            setPose(ctx, a.actor, "view", via, a.at, half, "sineIn");
            buffers.placement.flip.transition(a.at + half, now, 0, "step");
            setPose(ctx, a.actor, "view", view, a.at + half, half, "sineOut");
          } else buffers.placement.flip.transition(a.at, now, 0, "step");
        } else buffers.placement.flip.transition(a.at, now, 0, "step");
      }
      const sc = buffers.placement.scale.valueAt(a.at);
      const actorScale = Math.abs(Array.isArray(sc) ? sc[0] : typeof sc === "number" ? sc : 1);
      // (An actor at scale 0 — popping in — walks at the clip's own rate, not an infinite one.)
      // An eased move is not that trapezoid: a clip with a stride keeps to the ground it covers —
      // as much of it as the whole distance takes, its own time on the move's curve (a vehicle
      // braking to a halt slows its wheels down with it; a dash that speeds up, its steps).
      const eased = a.ease !== undefined && clip.stride > 0;
      const speed = clip.stride > 0 && actorScale > 1e-6 ? (eased ? distance / duration : v) / ((clip.stride * actorScale) / clip.duration) : 1;
      const walk: ClipInstance = {
        clip: clipName,
        start: a.at,
        end: a.at + duration,
        speed,
        loop: true,
        fadeIn: ramp,
        fadeOut: ramp,
        layer: 0,
        blend: "override",
        weight: 1,
        ...(eased ? { ease: a.ease as Ease, easeSpan: duration } : {}),
      };
      buffers.clips.push(walk);
      walkClips.add(walk);
      if (clip.stride > 0 && Math.abs(a.x - x0) > 1e-6) strides.push({ actor: a.actor, walk, left: a.x < x0 });
      // (A 2.5D rig's steps are matched to its view once the whole script is in: see `drawnStride`.)
      if (rig.rig3d && clip.stride > 0) walksIn3d.push({ actor: a.actor, walk, from: a.at + ramp, to: a.at + duration - ramp });
      return;
    }
    case "face": {
      const { buffers } = requireActor(ctx, a.actor, path);
      notDown(ctx, a.actor, "face", path);
      buffers.placement.flip.transition(a.at, a.direction === "left", 0, "step");
      return;
    }
    case "mount": {
      const { buffers } = requireActor(ctx, a.actor, path);
      const anchor = a.anchor ?? "seat";
      if (a.on !== null) {
        if (a.on === a.actor) throw new SceneError(`"${a.actor}" cannot ride itself`, path);
        const ridden = rigCache.get(a.on);
        if (!ridden) throw new SceneError(`mount: unknown actor "${a.on}"`, path);
        if (!ridden.anchors[anchor]) throw new SceneError(`mount: "${a.on}" has no anchor "${anchor}". Known anchors: ${Object.keys(ridden.anchors).join(", ") || "none"}.`, path);
      }
      const { rig } = requireActor(ctx, a.actor, path);
      for (const id of a.behind ?? []) if (!rig.partIndex.has(id)) throw new SceneError(`mount: unknown part "${id}" in "behind". Known parts: ${[...rig.partIndex.keys()].join(", ")}.`, path);
      buffers.mounts.push({ t: a.at, on: a.on, anchor, point: (a.point as Vec2 | undefined) ?? [0, 0], blend: a.duration ?? 0.3, ...(a.behind?.length ? { behind: a.behind } : {}), ...(a.facing === "own" ? { own: true } : {}) });
      return;
    }
    case "reach": {
      const { buffers, rig } = requireActor(ctx, a.actor, path);
      if (!rig.ik.some((k) => k.id === a.chain)) throw new SceneError(`reach: unknown IK chain "${a.chain}". Known chains: ${rig.ik.map((k) => k.id).join(", ") || "none"}.`, path);
      const tg = a.target;
      if (tg && !Array.isArray(tg) && "prop" in tg) {
        if (!props.some((p) => p.id === tg.prop)) throw new SceneError(`reach: unknown prop "${tg.prop}"`, path);
      } else if (tg && !Array.isArray(tg)) {
        const other = rigCache.get(tg.actor);
        if (!other) throw new SceneError(`reach: unknown actor "${tg.actor}"`, path);
        if (!other.anchors[tg.anchor]) throw new SceneError(`reach: "${tg.actor}" has no anchor "${tg.anchor}". Known anchors: ${Object.keys(other.anchors).join(", ") || "none"}.`, path);
      }
      const list = buffers.reach.get(a.chain) ?? [];
      list.push({ t: a.at, target: (tg as ReachKey["target"]) ?? null, blend: a.duration ?? 0.3 });
      buffers.reach.set(a.chain, list);
      return;
    }
    case "lookAt": {
      const { buffers, rig } = requireActor(ctx, a.actor, path);
      const control = firstControl(rig, "aim", a.control, path);
      if (typeof a.target === "string" && !actorIds.has(a.target) && !propIds.has(a.target)) {
        throw new SceneError(`lookAt target "${a.target}" is not an actor or prop id`, path);
      }
      let buf = buffers.look.get(control);
      if (!buf) {
        buf = new KeyBuffer(null);
        buffers.look.set(control, buf);
      }
      buf.push({ t: a.at, v: a.target, ease: "step" });
      return;
    }
    case "say": {
      const { rig } = requireActor(ctx, a.actor, path);
      const control = firstControl(rig, "viseme", a.control, path);
      let cues: MouthCue[];
      if (a.cues) cues = a.cues;
      else if (a.lipsync) {
        const src = assets.lipsync?.[a.lipsync];
        if (!src) throw new SceneError(`lip sync data "${a.lipsync}" was not provided`, path);
        cues = toCues(src);
      } else if (a.text) cues = cuesFromText(a.text, { duration: a.duration });
      else throw new SceneError("say needs one of: cues, lipsync, text", path);
      channelBuffer(a.actor, `controls.${control}`).push(...cuesToVisemeKeys(cues, a.at));
      if (a.audio) audioEvent(a.audio, a.at, a.volume ?? 1, path, { kind: "speech", length: cues.length ? cues[cues.length - 1].end : a.duration });
      if (a.bubble) {
        // The line in a balloon over the speaker, held half a second after the mouth stops.
        if (!a.text) throw new SceneError("say with `bubble` needs the line's `text`", path);
        const length = a.duration ?? (cues.length ? cues[cues.length - 1].end : 1.5);
        const style = a.bubble === true ? undefined : a.bubble;
        compileStageAction(ctx, { at: a.at, action: "fx", type: "speech", actor: a.actor, text: a.text, duration: length + 0.5, ...(style ? { style } : {}) }, path);
      }
      return;
    }
    case "grab": {
      requireActor(ctx, a.actor, path);
      const prop = props.find((p) => p.id === a.prop);
      if (!prop) throw new SceneError(`unknown prop "${a.prop}"`, path);
      for (const an of [a.anchor, ...(a.also ?? []), ...(a.fit ?? []).flatMap((f) => ("anchor" in f ? [f.anchor] : []))]) {
        if (!rigCache.get(a.actor)!.anchors[an]) throw new SceneError(`unknown anchor "${an}" on actor "${a.actor}"`, path);
      }
      if (a.fit && a.hang) throw new SceneError("a grab cannot both `fit` the prop to the body and `hang` it from the hand", path);
      let hang: GrabHang | undefined;
      if (a.hang) {
        const point = (a.hang.point ?? [0, 0]) as Vec2;
        hang = {
          point,
          length: a.hang.length ?? hangLength(prop.markup, point),
          damping: a.hang.damping ?? 0.25,
          limit: a.hang.limit ?? 70,
          gravity: a.hang.gravity ?? doc.world?.gravity?.[1] ?? 1800,
        };
      }
      prop.grabs.push({ actor: a.actor, anchor: a.anchor, start: a.at, end: Infinity, ...(a.also?.length ? { also: a.also } : {}), ...(a.fit ? { fit: a.fit as Grab["fit"] } : {}), ...(hang ? { hang } : {}) });
      return;
    }
    case "release": {
      const prop = props.find((p) => p.id === a.prop);
      const grab = prop?.grabs.find((g) => g.actor === a.actor && g.end === Infinity && g.start <= a.at);
      if (!prop || !grab) throw new SceneError(`actor "${a.actor}" is not holding "${a.prop}"`, path);
      grab.end = a.at;
      grab.releaseVelocity = a.velocity;
      if (a.keep) grab.keep = true;
      return;
    }
    case "drink": {
      const { rig } = requireActor(ctx, a.actor, path);
      const prop = props.find((p) => p.id === a.prop);
      if (!prop) throw new SceneError(`unknown prop "${a.prop}"`, path);
      const grab = prop.grabs.find((g) => g.actor === a.actor && g.start <= a.at && a.at < g.end);
      if (!grab) throw new SceneError(`drink: actor "${a.actor}" is not holding "${a.prop}" at ${a.at} s (grab it first)`, path);
      if (!rig.anchors.mouth) throw new SceneError(`drink: "${rig.name}" has no "mouth" anchor`, path);
      const hand = rig.anchors[grab.anchor].bone;
      if (!rig.ik.some((k) => k.bones[k.bones.length - 1] === rig.bones[hand].parent)) throw new SceneError(`drink: "${a.prop}" is held at "${grab.anchor}", which is not a hand at the end of an arm (an IK chain)`, path);
      (grab.drinks ??= []).push({ start: a.at, end: a.at + (a.duration ?? 2), lip: a.lip as Vec2, bottom: a.bottom as Vec2, tip: a.tip ?? 20 });
      return;
    }
    case "put": {
      const prop = props.find((p) => p.id === a.prop);
      if (!prop) throw new SceneError(`unknown prop "${a.prop}"`, path);
      if (a.on !== null && !props.some((p) => p.id === a.on)) throw new SceneError(`put: unknown prop "${a.on}". Known props: ${props.map((p) => p.id).join(", ")}`, path);
      if (a.on === a.prop) throw new SceneError("put: a prop cannot rest on itself", path);
      (prop.rides ??= []).push({ t: a.at, on: a.on });
      prop.rides.sort((x, y) => x.t - y.t);
      return;
    }
    case "impulse": {
      const prop = props.find((p) => p.id === a.prop);
      if (!prop) throw new SceneError(`unknown prop "${a.prop}"`, path);
      prop.impulses.push({ at: a.at, vector: a.vector });
      return;
    }
    default:
      compileStageAction(ctx, a, path);
  }
}
