/**
 * Compilers of the stage's script actions: camera, transition, shake, sound, fx, particles, light,
 * afterimage, timing, stretch, smear and scroll; `fall` and `getUp` are passed on to fallActions.
 */

import { AFTERIMAGE_DEFAULTS, STRETCH_DEFAULTS } from "../anime";
import type { CameraFollow, CameraFrame } from "../camera";
import type { ActionDef } from "../format/schema";
import { CAPTION_STYLES, FX_DEFAULT_LAYER, FX_DURATIONS, LAYERED_FX, SPEECH_STYLES } from "../fx";
import { EFFECT_LAYERS, isEffect } from "../fxlib";
import { clamp, hashString, type Vec2 } from "../math";
import { compileParticles } from "../particles";
import { type CompileContext, requireActor } from "./context";
import { SceneError } from "./errors";
import { compileFall, compileGetUp } from "./fallActions";
import { easeOf, framesPerDrawing, fxDefaultPoint } from "./tracks";

/** Compiles a script action on the stage: camera, transitions, fx, particles, sound, light, anime effects, timing, scroll, falls. */
export function compileStageAction(ctx: CompileContext, a: ActionDef, path: string): void {
  const { doc, rigCache, actorIds, propIds, layers, speedOf, depthOf, cameraBuffers, lightingBuffer, audioEvent, shakes, cameraSegments, punches, transitions, fx, particles, afterimages, stretches, smearSpans, timings } = ctx;
  switch (a.action) {
    case "camera": {
      const ease = easeOf(a.ease, "sineInOut");
      const blend = a.blend ?? 0.6;
      const isRig = a.follow !== undefined || a.frame !== undefined;
      if (a.follow !== undefined) {
        if (a.follow === null) cameraSegments.push({ kind: "hold", start: a.at });
        else {
          if (!actorIds.has(a.follow)) throw new SceneError(`camera can't follow unknown actor "${a.follow}"`, path);
          const follow: CameraFollow = {
            actor: a.follow,
            start: a.at,
            end: Infinity,
            offset: a.offset ?? [0, 0],
            lag: a.lag ?? 0.3,
            axes: a.axes ?? "x",
            deadZone: a.deadZone ?? [0, 0],
            lookAhead: a.lookAhead ?? 0,
            blend,
          };
          cameraSegments.push({ kind: "follow", start: a.at, follow, zoom: a.zoom });
          if (a.duration !== undefined) cameraSegments.push({ kind: "hold", start: a.at + a.duration });
        }
      } else if (a.frame !== undefined) {
        if (a.frame === null) cameraSegments.push({ kind: "hold", start: a.at });
        else {
          for (const id of a.frame) {
            if (!actorIds.has(id) && !propIds.has(id)) throw new SceneError(`camera can't frame unknown actor/prop "${id}"`, path);
          }
          const frame: CameraFrame = {
            targets: a.frame,
            start: a.at,
            end: Infinity,
            padding: a.padding ?? 80,
            blend,
            minZoom: a.minZoom ?? 0.3,
            maxZoom: a.maxZoom ?? 4,
            lag: a.lag ?? 0.4,
            ...(a.band ? { band: a.band as [number, number] } : {}),
            ...(a.on ? { on: a.on } : {}),
            ...(a.lock !== undefined && a.lock !== false ? { lock: a.lock === true ? 0 : a.lock } : {}),
          };
          cameraSegments.push({ kind: "frame", start: a.at, frame });
          if (a.duration !== undefined) cameraSegments.push({ kind: "hold", start: a.at + a.duration });
        }
      } else if (a.path) {
        cameraSegments.push({ kind: "path", start: a.at, duration: a.duration ?? 1, ease, points: a.path, zoom: a.zoom });
      } else if (a.x !== undefined || a.y !== undefined || a.zoom !== undefined || a.rotation !== undefined) {
        cameraSegments.push({ kind: "move", start: a.at, duration: a.duration ?? 1, ease, x: a.x, y: a.y, zoom: a.zoom, rotation: a.rotation });
      }
      // Lens / feel properties animate as tracks (`duration` = transition time; rigs use `blend`).
      const moveTime = isRig ? blend : (a.duration ?? 1);
      for (const k of ["handheld", "dolly", "blur", "focusRange", "motionBlur"] as const) {
        const v = a[k];
        if (v !== undefined) cameraBuffers[k].transition(a.at, v, moveTime, ease);
      }
      if (a.focus !== undefined) {
        const depth = typeof a.focus === "string" ? depthOf(a.focus, path) : a.focus;
        cameraBuffers.focus.transition(a.at, depth, moveTime, ease);
      }
      // A punch settles over the move's time; a rig or a cut (`duration: 0`) gives it the default.
      if (a.punch !== undefined) punches.push({ start: a.at, duration: isRig || !a.duration ? 0.4 : a.duration, amount: a.punch });
      return;
    }
    case "transition": {
      const defaults = { fade: 0.8, iris: 1.2, wipe: 0.8, flash: 0.3 } as const;
      if (typeof a.target === "string" && !actorIds.has(a.target) && !propIds.has(a.target)) {
        throw new SceneError(`transition target "${a.target}" is not an actor or prop`, path);
      }
      transitions.push({
        type: a.type,
        start: a.at,
        duration: a.duration ?? defaults[a.type],
        mode: a.mode ?? "outIn",
        color: a.color ?? (a.type === "flash" ? "#FFFFFF" : "#000000"),
        direction: a.direction ?? "right",
        target: a.target,
      });
      return;
    }
    case "shake":
      shakes.push({
        start: a.at,
        duration: a.duration ?? 0.5,
        amount: a.amount ?? 10,
        frequency: a.frequency ?? 12,
        seed: hashString(`shake${shakes.length}`),
      });
      return;
    case "sound": {
      // A loop without a duration plays to the end of the scene (and fades out there).
      const maxDuration = a.duration ?? (a.loop ? Math.max(0, doc.duration - a.at) : undefined);
      audioEvent(a.audio, a.at, a.volume ?? 1, path, { kind: "sound", ...(a.from ? { trimStart: a.from } : {}), maxDuration, loop: a.loop, fadeIn: a.fadeIn, fadeOut: a.fadeOut, duck: a.duck });
      return;
    }
    case "fx": {
      if (a.actor) {
        requireActor(ctx, a.actor, path);
        const rig = rigCache.get(a.actor)!;
        if (a.anchor && a.anchor !== "origin" && a.anchor !== "body" && !rig.anchors[a.anchor]) {
          throw new SceneError(`unknown anchor "${a.anchor}" on actor "${a.actor}". Known anchors: ${Object.keys(rig.anchors).join(", ") || "none"}, origin, body.`, path);
        }
      }
      if (a.prop && !propIds.has(a.prop)) throw new SceneError(`unknown prop "${a.prop}". Known props: ${[...propIds].join(", ") || "none"}.`, path);
      const effect = isEffect(a.type);
      if (a.layer && !LAYERED_FX.includes(a.type) && !effect) throw new SceneError(`fx "${a.type}" has no layer: only ${LAYERED_FX.join(" and ")} and the effects library take one (the others are placed by their type).`, path);
      if (a.layer === "replace" && effect) throw new SceneError(`fx "${a.type}" takes layer "behind" or "over" ("replace" is only for ${LAYERED_FX.join(" and ")}).`, path);
      if (typeof a.to === "string" && !actorIds.has(a.to) && !propIds.has(a.to)) throw new SceneError(`unknown target "${a.to}" (not an actor or a prop id).`, path);
      if (a.style !== undefined) {
        const caption = (CAPTION_STYLES as readonly string[]).includes(a.style);
        const speech = (SPEECH_STYLES as readonly string[]).includes(a.style);
        if (a.type === "caption" && !caption) throw new SceneError(`caption style "${a.style}" is not a caption look. Use one of: ${CAPTION_STYLES.join(", ")}.`, path);
        if (a.type === "speech" && !speech) throw new SceneError(`speech style "${a.style}" is not a balloon look. Use one of: ${SPEECH_STYLES.join(", ")}.`, path);
        if (a.type === "impactFrame" && (caption || speech)) throw new SceneError(`impactFrame style "${a.style}" is a ${caption ? "caption" : "balloon"} look. Use one of: flash, silhouette, invert, posterize.`, path);
        if (a.type !== "caption" && a.type !== "impactFrame" && a.type !== "speech") throw new SceneError(`fx "${a.type}" has no style: only caption, speech and impactFrame take one.`, path);
      }
      const dflt = fxDefaultPoint(a.type, a.style, doc.width, doc.height);
      fx.push({
        type: a.type,
        start: a.at,
        duration: a.duration ?? FX_DURATIONS[a.type],
        actor: a.actor,
        anchor: a.anchor,
        ...(a.prop ? { prop: a.prop } : {}),
        offset: a.offset ?? [0, 0],
        x: a.x ?? dflt[0],
        y: a.y ?? dflt[1],
        scale: a.scale ?? 1,
        color: a.color ?? "#1D2833",
        fill: a.fill,
        seed: hashString(`fx${fx.length}:${a.type}`),
        ...(a.text !== undefined ? { text: a.text } : {}),
        ...(a.style ? { variant: a.style } : {}),
        ...(a.angle !== undefined ? { angle: a.angle } : {}),
        ...(LAYERED_FX.includes(a.type) ? { layer: a.layer ?? FX_DEFAULT_LAYER } : {}),
        ...(effect ? { layer: a.layer ?? EFFECT_LAYERS[a.type as keyof typeof EFFECT_LAYERS] } : {}),
        ...(a.to !== undefined ? { to: a.to as string | Vec2 } : {}),
        ...(a.tilt !== undefined ? { tilt: a.tilt } : {}),
      });
      return;
    }
    case "particles": {
      if (a.actor) {
        const rig = requireActor(ctx, a.actor, path).rig;
        if (a.anchor && a.anchor !== "origin" && a.anchor !== "body" && !rig.anchors[a.anchor]) {
          throw new SceneError(`unknown anchor "${a.anchor}" on actor "${a.actor}". Known anchors: ${Object.keys(rig.anchors).join(", ") || "none"}, origin, body.`, path);
        }
      }
      if (a.prop && !propIds.has(a.prop)) throw new SceneError(`unknown prop "${a.prop}". Known props: ${[...propIds].join(", ") || "none"}.`, path);
      if (a.actor && a.prop) throw new SceneError("particles: attach to an actor or a prop, not both.", path);
      if ((a.actor || a.prop) && a.space === "screen") throw new SceneError('particles: an emitter in "screen" space cannot be attached to an actor or a prop (use "world" or "local").', path);
      if (a.space === "local" && !a.actor && !a.prop) throw new SceneError('particles: "local" space needs an actor or a prop to move with.', path);
      particles.push(compileParticles(a, particles.length, { width: doc.width, height: doc.height, duration: doc.duration, worldGround: doc.world?.ground }));
      return;
    }
    case "light":
      lightingBuffer(a.channel, path).transition(a.at, a.value, a.duration ?? 0, easeOf(a.ease, "sineInOut"));
      return;
    case "afterimage": {
      requireActor(ctx, a.actor, path);
      afterimages.push({
        actor: a.actor,
        start: a.at,
        duration: a.duration ?? AFTERIMAGE_DEFAULTS.duration,
        count: a.count ?? AFTERIMAGE_DEFAULTS.count,
        // (Resolved once the timing is known: two drawings of the actor at `at`.)
        spacing: a.spacing ?? 0,
        color: a.color ?? AFTERIMAGE_DEFAULTS.color,
        tint: a.tint ?? AFTERIMAGE_DEFAULTS.tint,
        opacity: a.opacity ?? AFTERIMAGE_DEFAULTS.opacity,
      });
      return;
    }
    case "timing":
      if (a.actor !== undefined) requireActor(ctx, a.actor, path);
      timings.push({ at: a.at, ...(a.actor !== undefined ? { actor: a.actor } : {}), twos: framesPerDrawing(a.twos, 1) });
      return;
    case "freeze":
      requireActor(ctx, a.actor, path);
      timings.push({ at: a.at, actor: a.actor, twos: 1, hold: a.duration });
      return;
    case "stretch": {
      const { rig } = requireActor(ctx, a.actor, path);
      const anchor = a.anchor ?? STRETCH_DEFAULTS.anchor;
      if (anchor !== "origin" && anchor !== "body" && !rig.anchors[anchor]) {
        throw new SceneError(`unknown anchor "${anchor}" on actor "${a.actor}". Known anchors: ${Object.keys(rig.anchors).join(", ") || "none"}, origin, body.`, path);
      }
      stretches.push({ actor: a.actor, start: a.at, duration: a.duration ?? STRETCH_DEFAULTS.duration, amount: a.amount, angle: a.angle ?? STRETCH_DEFAULTS.angle, anchor });
      return;
    }
    case "smear":
      requireActor(ctx, a.actor, path);
      smearSpans.push({ actor: a.actor, start: a.at, end: a.at + (a.duration ?? 0.3), amount: clamp(a.amount ?? 1, 0, 1) });
      return;
    case "scroll": {
      const layer = layers.find((l) => l.id === a.layer);
      if (!layer) throw new SceneError(`unknown layer "${a.layer}". Known layers: ${layers.map((l) => l.id).join(", ") || "none"}.`, path);
      layer.scroll ??= { initial: [0, 0], keys: [] };
      layer.scroll.keys.push({ t: a.at, v: speedOf(a.speed), ramp: a.duration ?? 0.3 });
      return;
    }
    case "fall":
      compileFall(ctx, a, path);
      return;
    case "getUp":
      compileGetUp(ctx, a, path);
      return;
  }
}
