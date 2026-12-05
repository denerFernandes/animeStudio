/** Track building helpers and small compile-time utilities shared by the action compilers. */

import { type ClipSpace, hasItemFilter } from "../anime";
import type { Ease } from "../easing";
import type { ActorDef, LipsyncDoc, MouthCue, Value } from "../format/schema";
import type { FxType } from "../fx";
import { type Key, makeTrack, sampleTrack, type Track } from "../keyframes";
import type { Vec2 } from "../math";
import { markupBounds } from "../paths";
import type { ChannelRef, Rig } from "../rig";
import { sanitizeSvg } from "../sanitize";
import { SceneError } from "./errors";
import type { CompiledLook, PlacementProp } from "./types";

/** Default handle → centre of mass length of a hung prop: half the art's extent below the handle (art px). */
export function hangLength(art: string, point: Vec2): number {
  const b = markupBounds(art);
  if (!b) return 40;
  const below = b[3] - point[1];
  return Math.max(4, below > 0 ? below / 2 : (b[3] - b[1]) / 2);
}

// ---------------------------------------------------------------------------
// Track building helpers
// ---------------------------------------------------------------------------

export class KeyBuffer {
  keys: Key[] = [];
  private cached?: Track;

  constructor(public initial: Value | undefined) {}

  valueAt(t: number): Value | undefined {
    if (!this.keys.length) return this.initial;
    this.cached ??= makeTrack(this.keys);
    return sampleTrack(this.cached, t);
  }

  /**
   * A new change at `at` takes over from where the channel is: what was still planned after `at` is
   * dropped (a move under way stops there and turns into the new one, with no jump), and a stepped
   * key at that very instant is replaced by it (a key a ramp ends on stays: the ramp still ends
   * there, then the new change applies). Returns whether anything was dropped.
   */
  takeOver(at: number): boolean {
    const keep = this.keys.filter((k) => k.t < at - 1e-9 || (k.t <= at + 1e-9 && k.ease !== "step"));
    if (keep.length === this.keys.length) return false;
    this.keys = keep;
    this.cached = undefined;
    return true;
  }

  /**
   * Animates to `value` over [at, at + duration] from `from` (default: where the channel is at `at`),
   * taking over what was planned after `at`. With no duration the value steps in at `at`.
   */
  transition(at: number, value: Value, duration: number, ease: Ease, from: Value | undefined = this.valueAt(at)): void {
    this.takeOver(at);
    if (duration > 0 && from !== undefined) {
      this.keys.push({ t: at, v: from, ease: "linear" });
      this.keys.push({ t: at + duration, v: value, ease });
    } else {
      // Before a later step the channel keeps what it was; a step at the start needs no key before it.
      if (from !== undefined && !this.keys.length && at > 0) this.keys.push({ t: 0, v: from, ease: "step" });
      this.keys.push({ t: at, v: value, ease: "step" });
    }
    this.cached = undefined;
  }

  push(...keys: Key[]): void {
    this.keys.push(...keys);
    this.cached = undefined;
  }

  build(): Track | undefined {
    if (!this.keys.length) return undefined;
    return makeTrack(this.keys);
  }
}

/** Rest value of a character channel (what it is when nothing animates it). */
export function defaultChannelValue(rig: Rig, ref: ChannelRef): Value | undefined {
  switch (ref.kind) {
    case "bone":
      return ref.prop === "scaleX" || ref.prop === "scaleY" ? 1 : 0;
    case "part": {
      const part = rig.parts[ref.index];
      // A variant channel starts with no opinion (`null`): the pose controls choose the variant until a
      // `set` names one, and again after a `set` of `null` (a blink closing the eyes, then letting go).
      return ref.prop === "opacity" ? 1 : part.type === "switch" ? null : undefined;
    }
    case "morph":
      return 0;
    case "ik":
      return ref.prop === "mix" ? rig.ik[ref.index].mix : 0;
    case "behavior":
      return 1;
    case "physics":
      return rig.physics[ref.index].mix;
    case "control":
      return undefined;
    case "deformer":
      // The mix is set; the deformer's own channels are offsets added to its rest values.
      return ref.slot === 0 ? (rig.deformers[ref.index].defaults[0] ?? 1) : 0;
  }
}

export const easeOf = (e: unknown, fallback: Ease): Ease => (e as Ease | undefined) ?? fallback;
/** Quadratic ease-in / ease-out as cubic-béziers (constant acceleration). */
export const ACCEL: Ease = [1 / 3, 0, 2 / 3, 1 / 3];
export const DECEL: Ease = [1 / 3, 2 / 3, 2 / 3, 1];
/** The least a 2.5D rig's view foreshortens its steps for a `walkTo` (|sin yaw|; see the finalize step). */
const WALK_FORESHORTEN_MIN = 0.35;
/**
 * The fastest a `walkTo`'s view matching plays a clip: this × its natural rate, or the rate the
 * actor's speed alone asks for when that is already faster (the legs never whirl; see the finalize step).
 */
export const WALK_RATE_MAX = 1.3;
/** How long a 2.5D rig takes to turn round when a `walkTo` reverses its direction (through the front or back view). */
export const TURN_ROUND = 0.3;
/** The most a `walkTo`'s view matching lengthens the drawn stride (the rest of what the cadence cap leaves). */
export const WALK_STRIDE_MAX = 1.8;

/**
 * How long a 2.5D rig's view draws its steps (|sin yaw|, at least `WALK_FORESHORTEN_MIN`), given
 * the `view` control's value: a name (`~name`: mirrored, the same length) or, while views blend,
 * weights per name — the heaviest wins, as the projection picks it; none: `profile`.
 */
export function drawnStride(r3: { views: Record<string, number> }, value: unknown): number {
  const name =
    typeof value === "string" ? value : value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value as Record<string, number>).sort((x, y) => y[1] - x[1])[0]?.[0] : undefined;
  const deg = r3.views[(name ?? "profile").replace(/^~/, "")] ?? r3.views.profile;
  return deg === undefined ? 1 : Math.max(WALK_FORESHORTEN_MIN, Math.abs(Math.sin((deg * Math.PI) / 180)));
}

export function toCues(src: LipsyncDoc | MouthCue[]): MouthCue[] {
  return Array.isArray(src) ? src : src.mouthCues;
}

/**
 * Where a cartoon effect goes when it is given no point: screen effects at the centre of the frame
 * (captions at their look's place), effects at a scene point at the centre of the scene.
 */
export function fxDefaultPoint(type: FxType, variant: string | undefined, width: number, height: number): Vec2 {
  if (type === "caption") return variant === "place" ? [70, height - 130] : variant === "impact" ? [width / 2, 200] : [width / 2, height * 0.42];
  return [width / 2, height / 2];
}

/** Converts mouth cues to a weight-record track with short cross-fades (smooth mouths). */
export function cuesToVisemeKeys(cues: MouthCue[], offset: number, blend = 0.06): Key[] {
  const keys: Key[] = [{ t: offset, v: { X: 1 }, ease: "step" }];
  let prev: Record<string, number> = { X: 1 };
  for (const c of cues) {
    const start = offset + c.start;
    const span = Math.max(0, c.end - c.start);
    const fade = Math.min(blend, span / 2);
    const next = { [c.value]: 1 };
    keys.push({ t: start, v: prev, ease: "linear" });
    keys.push({ t: start + fade, v: next, ease: "linear" });
    prev = next;
  }
  const end = offset + (cues.length ? cues[cues.length - 1].end : 0);
  keys.push({ t: end, v: prev, ease: "linear" }, { t: end + blend, v: { X: 1 }, ease: "linear" });
  return keys;
}

// ---------------------------------------------------------------------------
// Compilation
// ---------------------------------------------------------------------------

export function initialPlacement(def: { x?: number; y?: number; rotation?: number; scale?: number | [number, number]; opacity?: number; flip?: boolean; z?: number }): Record<PlacementProp, Value> {
  return {
    x: def.x ?? 0,
    y: def.y ?? 0,
    rotation: def.rotation ?? 0,
    scale: def.scale ?? 1,
    opacity: def.opacity ?? 1,
    flip: def.flip ?? false,
    z: def.z ?? 0,
  };
}

/** Frames per drawing from a `twos` field: `true` = 2, `false` = 1, a number as is (unset: `fallback`). */
export const framesPerDrawing = (v: boolean | number | undefined, fallback: number): number =>
  v === undefined ? fallback : v === true ? 2 : v === false ? 1 : Math.max(1, Math.round(v));

/**
 * The names a pose control accepts: its poses (a 2.5D rig's `view`: its drawn views too). An
 * unknown name would draw the default in silence, so it is an error naming the valid ones.
 */
export function poseNames(rig: Rig, control: string): string[] | undefined {
  const c = rig.controls[control];
  if (!c || c.type !== "pose") return undefined;
  const names = Object.keys(c.poses);
  if (control === "view" && rig.rig3d) for (const v of Object.keys(rig.rig3d.views)) if (!names.includes(v)) names.push(v);
  return names;
}

/** Throws a SceneError when a pose control's value (a name or `{ name: weight }`) is not one of its poses. */
export function checkPoseValue(rig: Rig, control: string, value: unknown, path: string): void {
  const valid = poseNames(rig, control);
  if (!valid || value === null || value === undefined) return;
  const names = typeof value === "string" ? [value] : typeof value === "object" && !Array.isArray(value) ? Object.keys(value) : undefined;
  const list = valid.join(", ") || "none";
  if (!names) throw new SceneError(`the "${control}" control takes a pose name or { name: weight } weights, not ${JSON.stringify(value)}. Valid: ${list}.`, path);
  for (const name of names) {
    if (valid.includes(name)) continue;
    // A mirrored view ("~half") exists for a head turned on its own, not for the body.
    const hint =
      name.startsWith("~") && valid.includes(name.slice(1))
        ? ` The "${control}" control has no mirrored drawings: use "${name.slice(1)}" and turn the actor round with its "flip" (or a "face" action).`
        : "";
    throw new SceneError(`"${name}" is not a pose of the "${control}" control of "${rig.name}". Valid: ${list}.${hint}`, path);
  }
}

/** The look of a layer, prop or actor (`blend`, `filter`, `clip`, `mask`), its shapes sanitized; undefined when it has none. */
export function compileLook(def: Pick<ActorDef, "blend" | "filter" | "clip" | "mask">, art?: string): CompiledLook | undefined {
  const shape = (v: ActorDef["clip"]) => (v === undefined ? undefined : typeof v === "string" ? { art: sanitizeSvg(v), space: "scene" as ClipSpace } : { art: sanitizeSvg(v.art), space: v.space ?? "scene" });
  const look: CompiledLook = {
    ...(def.blend && def.blend !== "normal" ? { blend: def.blend } : {}),
    ...(hasItemFilter(def.filter) ? { filter: def.filter } : {}),
    ...(def.clip !== undefined ? { clip: shape(def.clip) } : {}),
    ...(def.mask !== undefined ? { mask: shape(def.mask) } : {}),
  };
  const box = look.filter && art ? markupBounds(art) : undefined;
  if (box) look.size = [box[2] - box[0], box[3] - box[1]];
  return Object.keys(look).length ? look : undefined;
}
