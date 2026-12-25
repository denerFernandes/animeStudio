/** `compileScene`: a scene document and its assets compiled into an evaluable scene. */

import type { AudioClip } from "../audio";
import type { CameraPunch, CameraSegment } from "../camera";
import type { PropDef, SceneDoc } from "../format/schema";
import { makeTrack, normalizeTrack } from "../keyframes";
import { LIGHTING_DEFS, lightingChannelDefault, unknownKeyLight } from "../lighting";
import { clamp, hashString, type Vec2 } from "../math";
import type { CompiledParticles } from "../particles";
import type { ClipInstance } from "../pose";
import { compileRig, resolveChannel, type Rig } from "../rig";
import { sanitizeSvg } from "../sanitize";
import { compileSurface, type Surface } from "../surface";
import { compileAction } from "./actions";
import type { ActorBuffers, CompileContext } from "./context";
import { SceneError, type SceneWarning } from "./errors";
import { sceneOfActor, twosAt } from "./placement";
import { checkPoseValue, compileLook, defaultChannelValue, drawnStride, framesPerDrawing, initialPlacement, KeyBuffer, WALK_RATE_MAX, WALK_STRIDE_MAX } from "./tracks";
import { type AudioEvent, CAMERA_CHANNELS, type CameraChannel, type CompiledActor, type CompiledAfterimage, type CompiledFx, type CompiledLayer, type CompiledProp, type CompiledScene, type CompiledStretch, type CompiledTransition, type FallState, PLACEMENT, type PlacementProp, type SceneAssets, type Shake, type TimingSpan } from "./types";

/** Compiles a validated scene and its assets into an evaluable scene. */
export function compileScene(doc: SceneDoc, assets: SceneAssets): CompiledScene {
  const rigCache = new Map<string, Rig>();
  const smear = clamp(doc.animation?.smear ?? 0, 0, 1);
  const arcs = clamp(doc.animation?.arcs ?? 0, 0, 1);
  const boil = clamp(doc.animation?.boil ?? 0, 0, 1);
  const animation = {
    twos: framesPerDrawing(doc.animation?.twos, 1),
    holds: clamp(doc.animation?.holds ?? 0, 0, 1),
    ...(smear > 0 ? { smear } : {}),
    ...(arcs > 0 ? { arcs } : {}),
    ...(boil > 0 ? { boil } : {}),
  };

  // Actors -----------------------------------------------------------------
  const actorBuffers = new Map<string, ActorBuffers>();
  /** Clip instances of walks (`walkTo`): a fall ends the one under way. */
  const walkClips = new Set<ClipInstance>();
  /** Actors down after a `fall`, until they `getUp` (actions compile in time order). */
  const fallen = new Map<string, FallState>();

  const actors: CompiledActor[] = (doc.actors ?? []).map((def, i) => {
    const path = `actors[${i}] (${def.id})`;
    const charDoc = assets.characters[def.character];
    if (!doc.characters[def.character]) {
      throw new SceneError(`character "${def.character}" is not declared in "characters"`, path);
    }
    if (!charDoc) throw new SceneError(`character document "${def.character}" was not provided`, path);
    let rig: Rig;
    try {
      rig = compileRig(charDoc, { palette: def.palette, idPrefix: `${def.id}` });
    } catch (e) {
      throw new SceneError((e as Error).message, `${path} → ${def.character}`);
    }
    rigCache.set(def.id, rig);
    const init = initialPlacement(def);
    actorBuffers.set(def.id, {
      placement: Object.fromEntries(PLACEMENT.map((p) => [p, new KeyBuffer(init[p])])) as Record<PlacementProp, KeyBuffer>,
      channels: new Map(),
      look: new Map(),
      clips: [],
      mounts: [],
      reach: new Map(),
    });
    return {
      id: def.id,
      def,
      rig,
      seed: typeof def.seed === "string" ? hashString(def.seed) : (def.seed ?? hashString(def.id)),
      clock: doc.clock ?? 0,
      twos: framesPerDrawing(def.twos, animation.twos),
      holds: clamp(def.holds ?? animation.holds, 0, 1),
      ...(compileLook(def) ? { composite: compileLook(def) } : {}),
      clips: [],
      tracks: [],
      placement: {},
      look: {},
    };
  });
  const actorIds = new Set(actors.map((a) => a.id));
  const propIds = new Set((doc.props ?? []).map((p) => p.id));

  const propSurfaces: Record<string, Surface> = {};
  for (const sd of doc.world?.surfaces ?? []) propSurfaces[sd.id] = compileSurface(sd);
  const props: CompiledProp[] = (doc.props ?? []).map((def, i) => {
    let ground: CompiledProp["ground"];
    if (def.ground) {
      const sf = propSurfaces[def.ground.surface];
      if (!sf) throw new SceneError(`unknown surface "${def.ground.surface}"`, `props[${i}].ground`);
      ground = { surface: sf, offset: def.ground.offset ?? 0 };
    }
    // Art from the document is sanitized here, once (it ends up in the DOM: see `sanitizeSvg`).
    const safe: PropDef = { ...def, art: sanitizeSvg(def.art), ...(def.back !== undefined ? { back: sanitizeSvg(def.back) } : {}) };
    const look = compileLook(def, def.art);
    return { id: def.id, def: safe, markup: safe.art, placement: {}, grabs: [], impulses: [], ground, ...(look ? { composite: look } : {}) };
  });
  const propBuffers = new Map(
    props.map((p) => {
      const init = initialPlacement(p.def);
      return [p.id, Object.fromEntries(PLACEMENT.map((k) => [k, new KeyBuffer(init[k])])) as Record<PlacementProp, KeyBuffer>];
    }),
  );
  const speedOf = (v: number | Vec2): Vec2 => (typeof v === "number" ? [v, 0] : [v[0], v[1]]);
  const layers: CompiledLayer[] = (doc.layers ?? []).map((def) => {
    const look = compileLook(def, def.art);
    return {
      id: def.id,
      def: { ...def, art: sanitizeSvg(def.art) },
      placement: {},
      ...(def.scroll !== undefined ? { scroll: { initial: speedOf(def.scroll), keys: [] } } : {}),
      ...(look ? { composite: look } : {}),
    };
  });
  const layerBuffers = new Map(
    layers.map((l) => {
      const init = initialPlacement(l.def);
      return [l.id, Object.fromEntries(PLACEMENT.map((k) => [k, new KeyBuffer(init[k])])) as Record<PlacementProp, KeyBuffer>];
    }),
  );

  /** Parallax depth of an actor, prop or layer (for depth of field focus). */
  const depthOf = (id: string, path: string): number => {
    const item = [...(doc.actors ?? []), ...(doc.props ?? []), ...(doc.layers ?? [])].find((x) => x.id === id);
    if (!item) throw new SceneError(`focus target "${id}" is not an actor, prop or layer`, path);
    return item.parallax ?? 1;
  };
  const cam = doc.camera ?? {};
  const cameraBuffers: Record<CameraChannel, KeyBuffer> = {
    x: new KeyBuffer(cam.x ?? doc.width / 2),
    y: new KeyBuffer(cam.y ?? doc.height / 2),
    zoom: new KeyBuffer(cam.zoom ?? 1),
    rotation: new KeyBuffer(cam.rotation ?? 0),
    handheld: new KeyBuffer(cam.handheld ?? 0),
    dolly: new KeyBuffer(cam.dolly ?? 0),
    focus: new KeyBuffer(typeof cam.focus === "string" ? depthOf(cam.focus, "camera.focus") : (cam.focus ?? 1)),
    blur: new KeyBuffer(cam.blur ?? 0),
    focusRange: new KeyBuffer(cam.focusRange ?? 0.5),
    motionBlur: new KeyBuffer(cam.motionBlur ?? 0),
  };

  // Surfaces and grounded items.
  const surfaces: Record<string, Surface> = {};
  for (const sd of doc.world?.surfaces ?? []) surfaces[sd.id] = compileSurface(sd);
  const surfaceRef = (id: string, path: string) => {
    const sf = surfaces[id];
    if (!sf) throw new SceneError(`unknown surface "${id}". Known surfaces: ${Object.keys(surfaces).join(", ") || "none"}.`, path);
    return sf;
  };
  actors.forEach((actor, i) => {
    const g = actor.def.ground;
    if (!g) return;
    const path = `actors[${i}].ground`;
    for (const foot of g.feet ?? []) {
      if (!actor.rig.ik.some((k) => k.id === foot)) throw new SceneError(`unknown IK chain "${foot}" on "${actor.rig.name}"`, path);
    }
    actor.ground = { surface: surfaceRef(g.surface, path), offset: g.offset ?? 0, feet: g.feet ?? [] };
  });

  const lightingDef = doc.lighting;
  const badKeyLight = unknownKeyLight(lightingDef);
  if (badKeyLight) throw new SceneError(badKeyLight, "lighting.shading.light");
  const lightingBuffers = new Map<string, KeyBuffer>();
  const lightingBuffer = (channel: string, path: string): KeyBuffer => {
    if (!lightingDef) throw new SceneError(`lighting channel "${channel}" used but the scene has no "lighting"`, path);
    let buf = lightingBuffers.get(channel);
    if (!buf) {
      try {
        buf = new KeyBuffer(lightingChannelDefault(lightingDef, channel));
      } catch (e) {
        throw new SceneError((e as Error).message, path);
      }
      lightingBuffers.set(channel, buf);
    }
    return buf;
  };

  const channelBuffer = (actorId: string, channel: string): KeyBuffer => {
    const b = actorBuffers.get(actorId)!;
    let buf = b.channels.get(channel);
    if (!buf) {
      const rig = rigCache.get(actorId)!;
      buf = new KeyBuffer(defaultChannelValue(rig, resolveChannel(rig, channel)));
      b.channels.set(channel, buf);
    }
    return buf;
  };

  // User tracks --------------------------------------------------------------
  for (const [channel, keys] of Object.entries(doc.tracks ?? {})) {
    const path = `tracks["${channel}"]`;
    const seg = channel.split(".");
    const norm = normalizeTrack(keys).map((k) => ({ t: k.t, v: k.v, ease: k.ease }));
    if (seg[0] === "camera" && seg.length === 2 && (CAMERA_CHANNELS as readonly string[]).includes(seg[1])) {
      cameraBuffers[seg[1] as keyof typeof cameraBuffers].push(...norm);
    } else if (seg[0] === "actors" && actorIds.has(seg[1])) {
      const rest = seg.slice(2).join(".");
      if ((PLACEMENT as readonly string[]).includes(rest)) actorBuffers.get(seg[1])!.placement[rest as PlacementProp].push(...norm);
      else {
        try {
          const rig = rigCache.get(seg[1])!;
          const ref = resolveChannel(rig, rest);
          if (ref.kind === "control") for (const k of norm) checkPoseValue(rig, ref.name, k.v, path);
          channelBuffer(seg[1], rest).push(...norm);
        } catch (e) {
          if (e instanceof SceneError) throw e;
          throw new SceneError((e as Error).message, path);
        }
      }
    } else if (seg[0] === "props" && propIds.has(seg[1]) && (PLACEMENT as readonly string[]).includes(seg[2])) {
      propBuffers.get(seg[1])![seg[2] as PlacementProp].push(...norm);
    } else if (seg[0] === "layers" && layerBuffers.has(seg[1]) && (PLACEMENT as readonly string[]).includes(seg[2])) {
      layerBuffers.get(seg[1])![seg[2] as PlacementProp].push(...norm);
    } else if (seg[0] === "lights" || seg[0] === "lighting") {
      lightingBuffer(channel, path).push(...norm);
    } else {
      throw new SceneError(
        "unknown channel. Use camera.(x|y|zoom|rotation|handheld|dolly|focus|blur|focusRange|motionBlur), actors.<id>.<placement|character channel>, props.<id>.<placement>, layers.<id>.<placement>, lights.<id>.<prop> or lighting.<section>.<prop>.",
        path,
      );
    }
  }

  // Script ---------------------------------------------------------------------
  const shakes: Shake[] = [];
  const cameraSegments: CameraSegment[] = [];
  const punches: CameraPunch[] = [];
  const transitions: CompiledTransition[] = [];
  const fx: CompiledFx[] = [];
  const particles: CompiledParticles[] = [];
  const audio: AudioEvent[] = [];
  const afterimages: CompiledAfterimage[] = [];
  const stretches: CompiledStretch[] = [];
  const smearSpans: NonNullable<CompiledScene["smearSpans"]> = [];
  /** `timing` actions: the scene's (actor undefined) and each actor's, in time order. */
  const timings: { at: number; actor?: string; twos: number; hold?: number }[] = [];
  const script = (doc.script ?? []).map((a, i) => ({ a, i })).sort((x, y) => x.a.at - y.a.at || x.i - y.i);

  const audioEvent = (id: string, at: number, volume: number, path: string, extra: Omit<AudioClip, "start" | "volume"> & { kind: AudioEvent["kind"] }) => {
    const src = doc.audio?.[id];
    if (src === undefined) throw new SceneError(`unknown audio "${id}" (declare it in "audio")`, path);
    audio.push({ id, src, start: at, volume, ...extra });
  };

  // walkTo clips of 2.5D rigs, their speed matched to the view at the end (`drawnStride`).
  const walksIn3d: { actor: string; walk: ClipInstance; from: number; to: number }[] = [];

  /** The time span of each actor's walks (`walkTo`), for the overlap warning. */
  const strides: { actor: string; walk: ClipInstance; left: boolean }[] = [];
  const walkSpans: { actor: string; path: string; start: number; end: number }[] = [];
  const ctx: CompileContext = {
    doc,
    assets,
    rigCache,
    actorBuffers,
    walkClips,
    fallen,
    actors,
    actorIds,
    propIds,
    props,
    layers,
    speedOf,
    depthOf,
    cameraBuffers,
    lightingBuffer,
    channelBuffer,
    audioEvent,
    shakes,
    cameraSegments,
    punches,
    transitions,
    fx,
    particles,
    afterimages,
    stretches,
    smearSpans,
    timings,
    walksIn3d,
    walkSpans,
    strides,
  };
  // Every action is compiled, so a script with several mistakes reports them all (one error per
  // action, in script order); the scene still does not compile.
  const scriptErrors: { index: number; error: SceneError }[] = [];
  for (const { a, i } of script) {
    const path = `script[${i}] (${a.action})`;
    try {
      compileAction(ctx, a, path);
    } catch (e) {
      scriptErrors.push({ index: i, error: e instanceof SceneError ? e : new SceneError((e as Error).message, path) });
    }
  }
  if (scriptErrors.length === 1) throw scriptErrors[0].error;
  if (scriptErrors.length > 1) {
    const problems = scriptErrors.sort((x, y) => x.index - y.index).flatMap((x) => x.error.problems);
    throw new SceneError(`${problems.length} errors in the script:\n${problems.map((p) => `  - ${p.path}: ${p.message}`).join("\n")}`, undefined, problems);
  }

  // Two walks of one actor at the same time: the later one takes over where the actor is, which is
  // rarely what was meant (a walk's length comes from its distance and speed when no duration is given).
  const warnings: SceneWarning[] = [];
  const span = (w: (typeof walkSpans)[number]) => `${+w.start.toFixed(3)}–${+w.end.toFixed(3)} s`;
  for (const [k, w] of walkSpans.entries()) {
    for (const v of walkSpans.slice(0, k)) {
      if (v.actor !== w.actor || !(w.start < v.end - 1e-6 && v.start < w.end - 1e-6)) continue;
      const [first, second] = v.start <= w.start ? [v, w] : [w, v];
      warnings.push({
        path: second.path,
        message:
          `walkTo of "${w.actor}" (${span(second)}) overlaps ${first.path.replace(/ \(.*\)$/, "")} (${span(first)}): the later walk takes over at ${+second.start.toFixed(3)} s` +
          ` from wherever the earlier one has got to. Start it when the first one ends, or shorten the first (its "duration", or a higher "speed").`,
      });
    }
  }

  // Finalize -----------------------------------------------------------------
  // A 2.5D rig steps in its body's side plane, which its view draws |sin yaw| as long (the
  // three-quarter `profile`: 0.59): a walk plays its clip that much faster, so a planted foot keeps
  // its place in the picture while the actor crosses it. The view is read over the walk's cruise
  // once every action is in (a turn round through the in-between views, a run's travel view: all
  // keyed after the walk starts) — the mean of |sin yaw| there, the heaviest view while views blend,
  // never under `WALK_FORESHORTEN_MIN` (walked across the picture facing the camera, the legs would
  // otherwise whirl). The rate it comes to is capped at `WALK_RATE_MAX` × the clip's natural rate
  // (or the rate the speed alone asks for, when faster): past that, a cadence reads as legs
  // whirling. What the cap leaves is made up by longer steps (`ClipInstance.stride`, up to
  // `WALK_STRIDE_MAX`): the feet reach further along the step, so the planted foot still keeps its
  // place in the picture.
  for (const { actor, walk, from, to } of walksIn3d) {
    const r3 = rigCache.get(actor)!.rig3d!;
    // (Never keyed: the control's default value, as the pose evaluates it.)
    const rig = rigCache.get(actor)!, view = actorBuffers.get(actor)!.channels.get("controls.view");
    const unkeyed = "view" in rig.controls ? defaultChannelValue(rig, resolveChannel(rig, "controls.view")) : undefined;
    let sum = 0;
    for (let k = 0; k <= 8; k++) sum += drawnStride(r3, view ? view.valueAt(from + ((to - from) * k) / 8) : unkeyed);
    const need = walk.speed / (sum / 9), rate = Math.min(need, Math.max(WALK_RATE_MAX, walk.speed));
    walk.speed = rate;
    if (need / rate > 1.001) walk.stride = Math.min(WALK_STRIDE_MAX, need / rate);
  }
  // Turned (`face`) against the way a walk goes, once it has turned to it: the steps run backwards.
  for (const { actor, walk, left } of strides) {
    const flip = actorBuffers.get(actor)!.placement.flip, end = Math.min(walk.end, walk.start + 1e6);
    const at = [walk.start, ...flip.keys.map((k) => k.t).filter((t) => t > walk.start && t < end), end];
    let turned = false;
    const back: [number, number][] = [];
    for (let i = 0; i + 1 < at.length; i++) {
      if (at[i + 1] - at[i] < 1e-9) continue;
      const against = !!flip.valueAt((at[i] + at[i + 1]) / 2) !== left;
      if (!against) turned = true;
      else if (turned) back.push([at[i], at[i + 1]]);
    }
    if (back.length) walk.backward = back;
  }
  // Cartoon timing changed by `timing` actions: each actor's frames per drawing over time, from its
  // own changes, else its own `twos`, else the scene's (both at whole frames).
  if (timings.length) {
    const frameOf = (at: number) => Math.round(at * doc.fps);
    const sceneAt = (fr: number) => {
      let v = animation.twos;
      for (const k of timings) if (k.actor === undefined && k.hold === undefined && frameOf(k.at) <= fr) v = k.twos;
      return v;
    };
    for (const actor of actors) {
      const own = timings.filter((k) => k.actor === actor.id && k.hold === undefined);
      // A `freeze` holds one drawing for its whole length: a span of that many frames per drawing.
      const holds = timings.filter((k) => k.actor === actor.id && k.hold !== undefined).map((k) => [frameOf(k.at), frameOf(k.at) + Math.max(1, Math.round(k.hold! * doc.fps))] as const);
      const frames = [...new Set([0, ...timings.filter((k) => k.actor === undefined || k.actor === actor.id).map((k) => frameOf(k.at)), ...holds.map((h) => h[1])])].sort((x, y) => x - y);
      const spans: TimingSpan[] = [];
      for (const fr of frames) {
        let v: number | undefined;
        for (const k of own) if (frameOf(k.at) <= fr) v = k.twos;
        v ??= actor.def.twos !== undefined ? framesPerDrawing(actor.def.twos, 1) : sceneAt(fr);
        const held = holds.find((h) => h[0] <= fr && fr < h[1]);
        if (held) v = held[1] - held[0];
        if (!spans.length || spans[spans.length - 1].twos !== v) spans.push({ frame: fr, twos: v });
      }
      actor.twos = spans[0].twos;
      if (spans.length > 1) actor.timing = spans;
    }
  }
  // An afterimage's copies are two drawings apart by default.
  for (const e of afterimages) {
    if (e.spacing > 0) continue;
    const actor = actors.find((a) => a.id === e.actor)!;
    e.spacing = Math.max(2, twosAt(actor, Math.round(e.start * doc.fps))) / doc.fps;
  }
  for (const layer of layers) layer.scroll?.keys.sort((x, y) => x.t - y.t);

  for (const actor of actors) {
    const b = actorBuffers.get(actor.id)!;
    actor.clips = b.clips;
    actor.tracks = [...b.channels.entries()].flatMap(([channel, buf]) => {
      const track = buf.build();
      return track ? [{ channel, ref: resolveChannel(actor.rig, channel), track }] : [];
    });
    for (const p of PLACEMENT) {
      const track = b.placement[p].build();
      if (track) actor.placement[p] = track;
    }
    for (const [control, buf] of b.look) {
      const track = buf.build();
      if (track) actor.look[control] = track;
    }
    if (b.lift && actor.ground) {
      const lift = b.lift.build();
      if (lift) actor.ground.lift = lift;
    }
    if (b.mounts.length) actor.mounts = [...b.mounts].sort((x, y) => x.t - y.t);
    if (b.reach.size) actor.reach = Object.fromEntries([...b.reach].map(([c, keys]) => [c, [...keys].sort((x, y) => x.t - y.t)]));
  }
  for (const prop of props) {
    for (const p of PLACEMENT) {
      const track = propBuffers.get(prop.id)![p].build();
      if (track) prop.placement[p] = track;
    }
  }
  for (const layer of layers) {
    for (const p of PLACEMENT) {
      const track = layerBuffers.get(layer.id)![p].build();
      if (track) layer.placement[p] = track;
    }
  }
  // Every camera channel gets a track (constant when not animated) so document values apply.
  const camera: CompiledScene["camera"] = {};
  for (const k of CAMERA_CHANNELS) {
    camera[k] = cameraBuffers[k].build() ?? makeTrack([{ t: 0, v: cameraBuffers[k].initial ?? 0 }]);
  }

  const lighting = lightingDef
    ? {
        def: lightingDef,
        tracks: Object.fromEntries(
          [...lightingBuffers.entries()].flatMap(([ch, buf]) => {
            const track = buf.build();
            return track ? [[ch, track]] : [];
          }),
        ),
      }
    : undefined;

  const compiled: CompiledScene = {
    doc,
    lighting,
    width: doc.width,
    height: doc.height,
    fps: doc.fps,
    duration: doc.duration,
    background: doc.background,
    defs:
      (lightingDef ? LIGHTING_DEFS : "") +
      actors.map((a) => a.rig.defs).join(""),
    layers,
    actors,
    props,
    camera,
    shakes,
    cameraSegments: cameraSegments.sort((x, y) => x.start - y.start),
    punches,
    bounds: cam.bounds ? { minX: cam.bounds[0], minY: cam.bounds[1], maxX: cam.bounds[2], maxY: cam.bounds[3] } : undefined,
    transitions,
    surfaces,
    fx,
    particles,
    audio: audio.sort((x, y) => x.start - y.start),
    animation,
    ...(afterimages.length ? { afterimages } : {}),
    ...(stretches.length ? { stretches } : {}),
    ...(smearSpans.length ? { smearSpans } : {}),
    ...(warnings.length ? { warnings } : {}),
  };
  // Every actor knows its scene: riding resolves the ridden actor, drawings need the frame rate.
  for (const actor of actors) sceneOfActor.set(actor, compiled);
  return compiled;
}
