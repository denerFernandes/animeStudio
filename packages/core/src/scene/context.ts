/** The state the action compilers share while `compileScene` compiles a script, and helpers over it. */

import type { AudioClip } from "../audio";
import type { CameraPunch, CameraSegment } from "../camera";
import { type Ease, getEasing } from "../easing";
import type { SceneDoc, Value } from "../format/schema";
import type { Vec2 } from "../math";
import type { CompiledParticles } from "../particles";
import type { ClipInstance } from "../pose";
import { resolveChannel, type Rig } from "../rig";
import { SceneError } from "./errors";
import { defaultChannelValue, KeyBuffer } from "./tracks";
import type { AudioEvent, CameraChannel, CompiledActor, CompiledAfterimage, CompiledFx, CompiledLayer, CompiledProp, CompiledScene, CompiledStretch, CompiledTransition, FallState, MountKey, PlacementProp, ReachKey, SceneAssets, Shake } from "./types";

/** Key buffers of one actor while its script compiles (built into its tracks at the end). */
export interface ActorBuffers {
  placement: Record<PlacementProp, KeyBuffer>;
  channels: Map<string, KeyBuffer>;
  look: Map<string, KeyBuffer>;
  clips: ClipInstance[];
  mounts: MountKey[];
  reach: Map<string, ReachKey[]>;
  /** Grounded actors: height over the surface (a fall's keys). */
  lift?: KeyBuffer;
}

/**
 * What `compileScene` hands every action compiler: the document, the compiled actors, props and
 * layers, the key buffers being filled and the lists of compiled events (all filled in place).
 */
export interface CompileContext {
  doc: SceneDoc;
  assets: SceneAssets;
  rigCache: Map<string, Rig>;
  actorBuffers: Map<string, ActorBuffers>;
  /** Clip instances of walks (`walkTo`): a fall ends the one under way. */
  walkClips: Set<ClipInstance>;
  /** Actors down after a `fall`, until they `getUp` (actions compile in time order). */
  fallen: Map<string, FallState>;
  actors: CompiledActor[];
  actorIds: Set<string>;
  propIds: Set<string>;
  props: CompiledProp[];
  layers: CompiledLayer[];
  speedOf: (v: number | Vec2) => Vec2;
  /** Parallax depth of an actor, prop or layer (for depth of field focus). */
  depthOf: (id: string, path: string) => number;
  cameraBuffers: Record<CameraChannel, KeyBuffer>;
  lightingBuffer: (channel: string, path: string) => KeyBuffer;
  channelBuffer: (actorId: string, channel: string) => KeyBuffer;
  audioEvent: (id: string, at: number, volume: number, path: string, extra: Omit<AudioClip, "start" | "volume"> & { kind: AudioEvent["kind"] }) => void;
  shakes: Shake[];
  cameraSegments: CameraSegment[];
  punches: CameraPunch[];
  transitions: CompiledTransition[];
  fx: CompiledFx[];
  particles: CompiledParticles[];
  afterimages: CompiledAfterimage[];
  stretches: CompiledStretch[];
  smearSpans: NonNullable<CompiledScene["smearSpans"]>;
  /** `timing` actions: the scene's (actor undefined) and each actor's, in time order. */
  timings: { at: number; actor?: string; twos: number; hold?: number }[];
  /** walkTo clips of 2.5D rigs, their speed matched to the view at the end (`drawnStride`). */
  walksIn3d: { actor: string; walk: ClipInstance; from: number; to: number }[];
  /** Every walk of a clip with a stride, and the way it goes (compile: `ClipInstance.backward`). */
  strides: { actor: string; walk: ClipInstance; left: boolean }[];
  /** The time span of each actor's walks (`walkTo`), for the overlap warning. */
  walkSpans: { actor: string; path: string; start: number; end: number }[];
}

export function requireActor(ctx: CompileContext, id: string, path: string) {
  const { rigCache, actorBuffers, actorIds } = ctx;
  const b = actorBuffers.get(id);
  if (!b) throw new SceneError(`unknown actor "${id}".` + ` Known actors: ${[...actorIds].join(", ") || "none"}.`, path);
  return { buffers: b, rig: rigCache.get(id)! };
}

export function firstControl(rig: Rig, type: "aim" | "viseme" | "pose", requested: string | undefined, path: string): string {
  if (requested) {
    const c = rig.controls[requested];
    if (!c || c.type !== type) throw new SceneError(`"${requested}" is not a ${type} control of "${rig.name}"`, path);
    return requested;
  }
  const found = Object.values(rig.controls).find((c) => c.type === type);
  if (!found) throw new SceneError(`character "${rig.name}" has no ${type} control`, path);
  return found.name;
}

export function setPose(ctx: CompileContext, actorId: string, control: string, value: Value, at: number, duration: number, ease: Ease) {
  const { rigCache, channelBuffer } = ctx;
  const buf = channelBuffer(actorId, `controls.${control}`);
  // A 2.5D rig's view turning over a duration goes through the drawn angles in between, one after
  // the other as the eased turn reaches half-way to each (a turn, not a cross-fade of two drawings
  // whose heavier one would pop in at once).
  const rig = rigCache.get(actorId);
  const r3 = control === "view" ? rig?.rig3d : undefined;
  if (r3 && rig && duration > 0 && typeof value === "string" && value in r3.views) {
    const cur = buf.valueAt(at) ?? ("view" in rig.controls ? defaultChannelValue(rig, resolveChannel(rig, "controls.view")) : undefined);
    // (No weights yet: the view drawn when nothing is set — the projection's `profile`.)
    const from = (typeof cur === "string" ? cur : cur && typeof cur === "object" && !Array.isArray(cur) ? Object.entries(cur as Record<string, number>).sort((x, y) => y[1] - x[1])[0]?.[0] : undefined) ?? "profile";
    if (from && from in r3.views && from !== value) {
      const a = r3.views[from], b = r3.views[value];
      const path = [[from, a] as const, ...Object.entries(r3.views).filter(([, d]) => (d - a) * (d - b) < 0).sort((x, y) => Math.abs(x[1] - a) - Math.abs(y[1] - a)), [value, b] as const];
      const E = getEasing(ease);
      // The time the eased turn reaches a fraction of the way.
      const timeAt = (f: number) => {
        let lo = 0, hi = 1;
        for (let k = 0; k < 24; k++) {
          const m = (lo + hi) / 2;
          if (E(m) < f) lo = m;
          else hi = m;
        }
        return at + hi * duration;
      };
      buf.transition(at, from, 0, "step", from);
      for (let i = 1; i < path.length; i++) buf.push({ t: timeAt(((path[i - 1][1] + path[i][1]) / 2 - a) / (b - a)), v: path[i][0], ease: "step" });
      return;
    }
  }
  const toWeights = (v: Value | undefined): Record<string, number> =>
    typeof v === "string" ? { [v]: 1 } : v && typeof v === "object" && !Array.isArray(v) ? v : {};
  // Weights on both sides so the poses cross-fade; it takes over a change under way like `set`.
  buf.transition(at, toWeights(value), duration, ease, toWeights(buf.valueAt(at)));
}
