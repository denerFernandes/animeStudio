import type { AudioClip } from "./audio";
import type { SceneDoc, SequenceDoc, ShotTransitionDef } from "./format/schema";
import type { Vec2 } from "./math";
import { type RenderFrame, type RenderNode, prefixFrame } from "./render";
import { type CompiledScene, type SceneAssets, SceneError, compileScene, evaluateScene, screenPoint } from "./scene";
import { transitionCoverage, transitionMarkup } from "./transitions";

/**
 * Sequences: a list of shots (scenes, optionally trimmed) joined by transitions — cuts,
 * crossfades, fades through a color, cartoon irises, wipes and flashes. A sequence is evaluated
 * like a scene: `evaluateSequence(seq, t)` is pure, so it renders in any order.
 */

export interface CompiledShot {
  index: number;
  sceneId: string;
  scene: CompiledScene;
  /** Start time inside the scene. */
  from: number;
  duration: number;
  /** Global start / end. */
  start: number;
  end: number;
  /** Scene seconds per shot second (negative: backwards). */
  speed: number;
  overlay?: "vhs";
  transition: Required<Pick<ShotTransitionDef, "type" | "duration">> & ShotTransitionDef;
}

export interface CompiledSequence {
  doc: SequenceDoc;
  width: number;
  height: number;
  fps: number;
  duration: number;
  shots: CompiledShot[];
}

export interface SequenceAssets {
  /** Scenes by the ids used in `sequence.scenes`: documents with their assets, or compiled scenes. */
  scenes: Record<string, { doc: SceneDoc; assets: SceneAssets } | CompiledScene>;
}

const DEFAULT_DURATION: Record<ShotTransitionDef["type"], number> = {
  cut: 0,
  crossfade: 0.6,
  fade: 0.8,
  iris: 1.2,
  wipe: 0.8,
  flash: 0.3,
};

/** Lays out shots on the timeline (crossfades overlap; other transitions happen at the cut). */
export function layoutShots(doc: SequenceDoc, sceneDuration: (id: string) => number) {
  let cursor = 0;
  return doc.shots.map((shot, index) => {
    if (!(shot.scene in doc.scenes)) throw new SceneError(`unknown scene "${shot.scene}"`, `shots[${index}]`);
    const from = shot.from ?? 0;
    const speed = shot.speed ?? 1;
    const duration = shot.duration ?? Math.max(0.001, (speed > 0 ? sceneDuration(shot.scene) - from : from) / Math.abs(speed));
    const tr = shot.transition ?? { type: "cut" as const };
    const transition = { ...tr, duration: tr.duration ?? DEFAULT_DURATION[tr.type] };
    const start = index > 0 && transition.type === "crossfade" ? Math.max(0, cursor - transition.duration) : cursor;
    const end = start + duration;
    cursor = end;
    return { index, sceneId: shot.scene, from, duration, start, end, transition, speed, ...(shot.overlay ? { overlay: shot.overlay } : {}) };
  });
}

/** Total length (s) of a sequence given its scene documents (no compilation needed). */
export function sequenceDuration(doc: SequenceDoc, scenes: Record<string, SceneDoc>): number {
  const shots = layoutShots(doc, (id) => scenes[id].duration);
  return shots[shots.length - 1].end;
}

export function compileSequence(doc: SequenceDoc, assets: SequenceAssets): CompiledSequence {
  const compiled = new Map<string, CompiledScene>();
  const sceneOf = (id: string, muteSpeech = false): CompiledScene => {
    const key = muteSpeech ? `${id}\u0000mute` : id;
    let c = compiled.get(key);
    if (!c) {
      const src = assets.scenes[id];
      if (!src) throw new SceneError(`scene "${id}" was not provided`, `scenes.${id}`);
      if ("doc" in src && "assets" in src) {
        // A muted replay: the same scene without its speech (no lip sync, no voice audio).
        const sceneDoc = muteSpeech ? { ...src.doc, script: (src.doc.script ?? []).filter((a) => a.action !== "say") } : src.doc;
        c = compileScene(sceneDoc, src.assets);
      } else if (muteSpeech) {
        throw new SceneError(`muteSpeech needs the scene document of "${id}", not a compiled scene`, `scenes.${id}`);
      } else c = src as CompiledScene;
      compiled.set(key, c);
    }
    return c;
  };
  const layout = layoutShots(doc, (id) => sceneOf(id).duration);
  const shots: CompiledShot[] = layout.map((l) => ({ ...l, scene: sceneOf(l.sceneId, !!doc.shots[l.index].muteSpeech) }));
  return { doc, width: doc.width, height: doc.height, fps: doc.fps, duration: shots[shots.length - 1].end, shots };
}

/** Scene time a shot shows at global time t: from its `from` at its `speed`, held at its ends. */
function shotSceneTime(shot: CompiledShot, t: number): number {
  const local = Math.max(0, Math.min(shot.duration, t - shot.start));
  return Math.max(0, Math.min(shot.scene.duration, shot.from + local * shot.speed));
}

function shotFrame(shot: CompiledShot, t: number): RenderFrame {
  const frame = evaluateScene(shot.scene, shotSceneTime(shot, t));
  if (shot.overlay !== "vhs") return frame;
  return { ...frame, nodes: [...frame.nodes, { kind: "markup", key: `vhs-${shot.index}`, markup: vhsOverlay(t, frame.width, frame.height) }] };
}

/**
 * A tape rewinding, drawn over a frame: scanlines, a tracking band rolling down (torn, shifted strips
 * with colour fringes), the picture a little washed out, and ◀◀ in the corner. Deterministic by time.
 */
export function vhsOverlay(t: number, w: number, h: number): string {
  const r = (n: number) => Math.round(n * 10) / 10;
  const rand = (i: number) => {
    const x = Math.sin(i * 127.1 + Math.floor(t * 30) * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  let out = `<rect width="${w}" height="${h}" fill="#3a4a6a" opacity="0.12" style="mix-blend-mode:screen"/>`;
  out += `<defs><pattern id="vhs-lines" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1.4" fill="#000" opacity="0.22"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#vhs-lines)"/>`;
  // The tracking band rolls down the picture.
  const bandY = ((t * 0.9) % 1.3) * h - h * 0.15, bandH = h * 0.09;
  for (let i = 0; i < 14; i++) {
    const y = bandY + rand(i) * bandH, sh = 2 + rand(i + 50) * 7, x = (rand(i + 100) - 0.5) * 60;
    out += `<rect x="${r(x)}" y="${r(y)}" width="${w}" height="${r(sh)}" fill="#ffffff" opacity="${r(0.15 + rand(i + 150) * 0.35)}"/>`;
    out += `<rect x="${r(x + 6)}" y="${r(y + sh)}" width="${w}" height="1.5" fill="#ff2a6d" opacity="0.35"/><rect x="${r(x - 6)}" y="${r(y - 1.5)}" width="${w}" height="1.5" fill="#05d9e8" opacity="0.35"/>`;
  }
  // Noise specks.
  for (let i = 0; i < 40; i++) out += `<rect x="${r(rand(i + 200) * w)}" y="${r(rand(i + 300) * h)}" width="${r(4 + rand(i + 400) * 30)}" height="1.5" fill="#fff" opacity="0.4"/>`;
  out += `<text x="${r(w * 0.06)}" y="${r(h * 0.12)}" font-family="monospace" font-size="${r(h * 0.06)}" font-weight="700" fill="#ffffff" stroke="#000" stroke-width="2" paint-order="stroke">◀◀ REW</text>`;
  return out;
}

function backgroundNode(frame: RenderFrame, key: string): RenderNode[] {
  return frame.background ? [{ kind: "markup", key, markup: `<rect width="${frame.width}" height="${frame.height}" fill="${frame.background}"/>` }] : [];
}

/** Evaluates a sequence frame at global time t. */
export function evaluateSequence(seq: CompiledSequence, t: number): RenderFrame {
  const { shots } = seq;
  let i = shots.findIndex((s) => t < s.end);
  if (i < 0) i = shots.length - 1;
  const shot = shots[i];
  const next = shots[i + 1];

  // Crossfade: the next shot fades in over this one.
  if (next && next.transition.type === "crossfade" && t >= next.start) {
    const a = shotFrame(shot, t);
    const b = prefixFrame(shotFrame(next, t), `s${next.index}`);
    const w = transitionCoverage("out", (t - next.start) / Math.max(1e-3, next.transition.duration));
    return {
      ...a,
      defs: a.defs + b.defs,
      nodes: [...a.nodes, { kind: "group", key: `shot-${next.index}`, opacity: w, children: [...backgroundNode(b, "bg"), ...b.nodes] }],
    };
  }

  const frame = shotFrame(shot, t);
  // Through-color transitions: the second half covers the start of this shot, the first half
  // covers the end of the previous one. A transition belongs to the shot it leads into: its
  // `target` is an id of that shot's scene (FORMAT §4), sampled at the scene time the shot shows —
  // closing, where the target will be when the shot opens, so the iris closes and opens on the same
  // point; an id the incoming scene does not have is looked up in the outgoing one.
  const overlays: string[] = [];
  const has = (sc: CompiledScene, id: string) => sc.actors.some((a) => a.id === id) || sc.props.some((p) => p.id === id);
  const add = (into: CompiledShot, outOf: CompiledShot | undefined, mode: "in" | "out", u: number) => {
    const tr = into.transition;
    if (tr.type === "cut" || tr.type === "crossfade" || tr.duration <= 0) return;
    let center: Vec2;
    if (typeof tr.target === "string") {
      const owner = outOf && !has(into.scene, tr.target) ? outOf : into;
      center = screenPoint(owner.scene, tr.target, shotSceneTime(owner, t));
    } else center = tr.target ?? [seq.width / 2, seq.height / 2];
    overlays.push(
      transitionMarkup({
        type: tr.type,
        coverage: transitionCoverage(mode, u),
        uncovering: mode === "in",
        color: tr.color ?? (tr.type === "flash" ? "#FFFFFF" : "#000000"),
        direction: tr.direction ?? "right",
        center,
        width: seq.width,
        height: seq.height,
        id: `seq${mode === "in" ? into.index : into.index - 1}${mode}`,
      }),
    );
  };
  const half = (s: CompiledShot) => s.transition.duration / 2;
  if (i > 0 && t - shot.start < half(shot)) add(shot, undefined, "in", (t - shot.start) / half(shot));
  if (next && shot.end - t < half(next)) add(next, shot, "out", 1 - (shot.end - t) / half(next));
  if (!overlays.length) return frame;
  return { ...frame, nodes: [...frame.nodes, { kind: "markup", key: "sequence-transition", markup: overlays.join("") }] };
}

export interface SequenceAudioEvent extends AudioClip {
  id: string;
  src: string;
  /** Global start (s). */
  start: number;
  volume: number;
  kind: "speech" | "sound";
  /** Seconds to skip at the beginning of the file (the sound's `from`, plus the time it played before the shot). */
  trimStart: number;
  /** Max playing time (s): the sound's own stop, or the end of the shot, whichever comes first. */
  maxDuration: number;
}

/** All audio of a sequence on the global timeline, cut at shot boundaries. */
export function sequenceAudio(seq: CompiledSequence): SequenceAudioEvent[] {
  const out: SequenceAudioEvent[] = [];
  for (const shot of seq.shots) {
    // Fast-forward or rewinding: no sound.
    if (shot.speed !== 1) continue;
    for (const ev of shot.scene.audio) {
      const local = ev.start - shot.from;
      if (local >= shot.duration) continue;
      // Seconds of the sound the shot skips (it started before the shot).
      const skip = Math.max(0, -local);
      // A sound that stopped before the shot starts is not heard in it.
      const own = ev.maxDuration !== undefined ? ev.maxDuration - skip : Infinity;
      if (own <= 0) continue;
      out.push({
        ...ev,
        start: shot.start + Math.max(0, local),
        trimStart: (ev.trimStart ?? 0) + skip,
        // Fades and the speech span are kept relative to the sound's start, so a clip cut in by a
        // shot does not fade in again and a cut line ducks only while it is heard.
        fadeIn: ev.fadeIn && skip < ev.fadeIn ? ev.fadeIn - skip : undefined,
        length: ev.length !== undefined ? Math.max(0, ev.length - skip) : undefined,
        // The fade out belongs to the sound's own stop, not to a cut.
        fadeOut: own <= shot.duration - Math.max(0, local) ? ev.fadeOut : undefined,
        maxDuration: Math.min(own, shot.duration - Math.max(0, local)),
      });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
