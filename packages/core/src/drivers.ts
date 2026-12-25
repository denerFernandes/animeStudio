/**
 * Driven keys (smart-bone style correctives): a driver value — a channel of the solved pose, or the
 * weight of one pose of a pose control — mapped through a curve and added to a target channel (a
 * morph weight, a deformer channel, a bone or an IK target offset). An elbow's angle opens a
 * corrective morph; a head turn warps the face.
 */
import type { DriverDef, ToonDoc } from "./format/schema";
import { type Track, normalizeTrack, sampleTrack } from "./keyframes";
import type { ChannelRef, Rig } from "./rig";
import type { PoseState } from "./pose";

export type DriverSource = { kind: "channel"; ref: ChannelRef } | { kind: "poseWeight"; control: string; pose: string };

export interface RigDriver {
  driver: string;
  target: string;
  source: DriverSource;
  ref: ChannelRef;
  /** The curve: input on the time axis, output as the value. */
  map: Track;
}

/** Compiles a document's drivers against the rig's channels (errors are thrown with a path). */
export function compileDrivers(
  doc: Pick<ToonDoc, "drivers">,
  resolve: (channel: string) => ChannelRef,
  controls: Rig["controls"],
  fail: (msg: string, path: string) => never,
): RigDriver[] {
  return (doc.drivers ?? []).map((def: DriverDef, i) => {
    const path = `drivers[${i}]`;
    let source: DriverSource;
    const seg = def.driver.split(".");
    if (seg[0] === "controls" && seg.length === 3) {
      const c = controls[seg[1]];
      if (!c) fail(`unknown control "${seg[1]}"`, `${path}.driver`);
      if (c.type !== "pose" || !(seg[2] in c.poses)) fail(`"${def.driver}": ${c.type !== "pose" ? `control "${seg[1]}" is not a pose control` : `control "${seg[1]}" has no pose "${seg[2]}"`}`, `${path}.driver`);
      source = { kind: "poseWeight", control: seg[1], pose: seg[2] };
    } else {
      let ref: ChannelRef;
      try {
        ref = resolve(def.driver);
      } catch (e) {
        return fail((e as Error).message, `${path}.driver`);
      }
      if ((ref.kind === "part" && ref.prop === "variant") || ref.kind === "behavior" || ref.kind === "physics") fail(`"${def.driver}" cannot drive (use a bone, control, morph, deformer, IK or opacity channel)`, `${path}.driver`);
      source = { kind: "channel", ref };
    }
    let ref: ChannelRef;
    try {
      ref = resolve(def.target);
    } catch (e) {
      return fail((e as Error).message, `${path}.target`);
    }
    if (!(ref.kind === "bone" || ref.kind === "morph" || ref.kind === "deformer" || (ref.kind === "ik" && (ref.prop === "x" || ref.prop === "y")))) {
      fail(`"${def.target}" cannot be driven (targets: bones.<id>.<prop>, parts.<id>.morph.<shape>, deformers.<id>.<channel>, ik.<id>.x|y)`, `${path}.target`);
    }
    const map = normalizeTrack(def.map);
    if (map.some((k) => typeof k.v !== "number")) fail("map outputs must be numbers", `${path}.map`);
    return { driver: def.driver, target: def.target, source, ref, map };
  });
}

/** The current value of a driver source in a pose state (0 when it has none). */
export function driverValue(s: PoseState, src: DriverSource): number {
  if (src.kind === "poseWeight") {
    const v = s.controls[src.control];
    if (typeof v === "string") return v === src.pose ? 1 : 0;
    if (v && typeof v === "object" && !Array.isArray(v)) return (v as Record<string, number>)[src.pose] ?? 0;
    return 0;
  }
  const ref = src.ref;
  switch (ref.kind) {
    case "bone": {
      const i = ref.index;
      switch (ref.prop) {
        case "x": return s.bx[i];
        case "y": return s.by[i];
        case "rotation": return s.brot[i];
        case "scaleX": return s.bsx[i];
        case "scaleY": return s.bsy[i];
        case "squash": return s.bsq[i];
        case "rotationMix": return s.brotMix[i];
        case "turn": return s.bturn[i];
        case "spread": return s.bspread[i];
        case "sway": return s.bsway[i];
        case "surge": return s.bsurge[i];
        case "hang": return s.bhang[i];
      }
      return 0;
    }
    case "morph":
      return s.morph[ref.index][ref.shape] ?? 0;
    case "deformer":
      return s.deform[ref.index][ref.slot] ?? 0;
    case "part":
      return s.opacity[ref.index];
    case "ik":
      return ref.prop === "x" ? s.ikX[ref.index] : ref.prop === "y" ? s.ikY[ref.index] : ref.prop === "mix" ? s.ikMix[ref.index] : s.ikBend[ref.index];
    case "control": {
      const v = s.controls[ref.name];
      return typeof v === "number" ? v : 0;
    }
    default:
      return 0;
  }
}

/** No weights: what a part's `morph` is until one is written (`morphOf`); few of a character's hundreds of parts ever get any. */
export const NO_MORPH: Record<string, number> = Object.freeze({});

/** The morph weights of a part, to write to. */
export function morphOf(s: PoseState, part: number): Record<string, number> {
  const m = s.morph[part];
  return m === NO_MORPH ? (s.morph[part] = {}) : m;
}

/** Adds `delta` to a numeric target channel. */
function addTo(s: PoseState, ref: ChannelRef, delta: number): void {
  switch (ref.kind) {
    case "bone": {
      const i = ref.index;
      // (`clipMix` is a direct track only: nothing to drive.)
      if (ref.prop === "clipMix") return;
      const arr = { x: s.bx, y: s.by, rotation: s.brot, scaleX: s.bsx, scaleY: s.bsy, squash: s.bsq, rotationMix: s.brotMix, turn: s.bturn, spread: s.bspread, sway: s.bsway, surge: s.bsurge, hang: s.bhang }[ref.prop];
      arr[i] += delta;
      return;
    }
    case "morph": {
      const m = morphOf(s, ref.index);
      m[ref.shape] = (m[ref.shape] ?? 0) + delta;
      return;
    }
    case "deformer":
      s.deform[ref.index][ref.slot] += delta;
      return;
    case "ik":
      if (ref.prop === "x") s.ikX[ref.index] += delta;
      else if (ref.prop === "y") s.ikY[ref.index] += delta;
      return;
  }
}

/**
 * Applies a rig's drivers to a solved pose, in document order (a driver may read what an earlier
 * one drove). Idempotent: what a former call added (`pose.driven`) is taken back first, so it can
 * run again after physics moved the bones. Returns whether a bone changed (the caller recomputes
 * the world matrices).
 */
export function applyDrivers(rig: Pick<Rig, "drivers">, pose: { state: PoseState; driven?: { ref: ChannelRef; delta: number }[] }): boolean {
  if (!rig.drivers.length) return false;
  const s = pose.state;
  let bones = false;
  if (pose.driven) {
    for (let k = pose.driven.length - 1; k >= 0; k--) {
      const e = pose.driven[k];
      addTo(s, e.ref, -e.delta);
      if (e.ref.kind === "bone" && e.delta !== 0) bones = true;
    }
  }
  const driven: { ref: ChannelRef; delta: number }[] = [];
  for (const d of rig.drivers) {
    const out = sampleTrack(d.map, driverValue(s, d.source));
    const delta = typeof out === "number" && Number.isFinite(out) ? out : 0;
    addTo(s, d.ref, delta);
    driven.push({ ref: d.ref, delta });
    if (d.ref.kind === "bone" && delta !== 0) bones = true;
  }
  pose.driven = driven;
  return bones;
}
