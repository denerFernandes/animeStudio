import { type SequenceDoc, type ShotTransitionDef, layoutShots } from "@anime-studio/core";
import { refFrom } from "../../project/paths";

/**
 * The sequence workspace's pure logic: shot operations on a sequence document (insert, move, trim,
 * split, duplicate, delete, transitions), the timeline's time ↔ pixel mapping, snapping and
 * timecodes. Every operation returns a new document and never mutates its input; the editor sends
 * the result to the project store (one undo step, or one per drag through a gesture id).
 */

export type Shot = SequenceDoc["shots"][number];
export type TransitionType = ShotTransitionDef["type"];

/** A shot placed on the timeline (the engine's `layoutShots`). */
export type ShotLayout = ReturnType<typeof layoutShots>[number];

/** The engine's default transition lengths (`layoutShots`), shown when a shot leaves `duration` out. */
export const TRANSITION_DEFAULTS: Record<TransitionType, number> = { cut: 0, crossfade: 0.6, fade: 0.8, iris: 1.2, wipe: 0.8, flash: 0.3 };
export const TRANSITION_TYPES: TransitionType[] = ["cut", "crossfade", "fade", "iris", "wipe", "flash"];

/** Seconds kept to the microsecond in the document (no 0.30000000000000004). */
export const tidy = (n: number): number => Math.round(n * 1e6) / 1e6;

/**
 * The shots on the timeline. Unknown scenes (a shot naming an id missing from `scenes`) and scenes
 * not loaded yet get `fallback` seconds, so the timeline can still be drawn.
 */
export function layout(doc: SequenceDoc, sceneDuration: (id: string) => number | undefined, fallback = 5): ShotLayout[] {
  const safe: SequenceDoc = { ...doc, scenes: { ...doc.scenes } };
  for (const s of doc.shots) if (!(s.scene in safe.scenes)) safe.scenes[s.scene] = "";
  return layoutShots(safe, (id) => sceneDuration(id) ?? fallback);
}

/** The sequence's length (the end of its last shot). */
export const totalDuration = (shots: ShotLayout[]): number => (shots.length ? Math.max(...shots.map((s) => s.end)) : 0);

/** The shot under global time `t` (the later one where crossfades overlap), or -1. */
export function shotAt(shots: ShotLayout[], t: number): number {
  for (let i = shots.length - 1; i >= 0; i--) if (t >= shots[i].start && t < shots[i].end) return i;
  return t >= totalDuration(shots) && shots.length ? shots.length - 1 : -1;
}

// Shot operations -------------------------------------------------------------------------------

const withShots = (doc: SequenceDoc, shots: Shot[]): SequenceDoc => ({ ...doc, shots });

/** The id under which `sceneFile` (project-relative) is declared in `scenes`, adding it when missing. */
export function ensureScene(doc: SequenceDoc, seqFile: string, sceneId: string, sceneFile: string): { doc: SequenceDoc; id: string } {
  const ref = refFrom(seqFile, sceneFile);
  const existing = Object.entries(doc.scenes).find(([, r]) => r === ref || r === ref.replace(/^\.\//, ""));
  if (existing) return { doc, id: existing[0] };
  let id = sceneId;
  for (let i = 2; id in doc.scenes; i++) id = `${sceneId}-${i}`;
  return { doc: { ...doc, scenes: { ...doc.scenes, [id]: ref } }, id };
}

/** Inserts a shot of a project scene at `at` (default: the end), declaring the scene when needed. */
export function insertScene(doc: SequenceDoc, seqFile: string, scene: { id: string; file: string }, at = doc.shots.length): { doc: SequenceDoc; index: number } {
  const r = ensureScene(doc, seqFile, scene.id, scene.file);
  const index = Math.max(0, Math.min(at, r.doc.shots.length));
  const shots = [...r.doc.shots];
  shots.splice(index, 0, { scene: r.id });
  return { doc: withShots(r.doc, shots), index };
}

/** Moves the selected shots (kept in order) so they start at insertion index `to` of the original list. Returns the new selection. */
export function moveShots(doc: SequenceDoc, indices: number[], to: number): { doc: SequenceDoc; selection: number[] } {
  const sel = [...new Set(indices)].filter((i) => i >= 0 && i < doc.shots.length).sort((a, b) => a - b);
  if (!sel.length) return { doc, selection: [] };
  const moving = sel.map((i) => doc.shots[i]);
  const rest = doc.shots.filter((_, i) => !sel.includes(i));
  const at = Math.max(0, Math.min(rest.length, to - sel.filter((i) => i < to).length));
  const shots = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
  const selection = moving.map((_, k) => at + k);
  if (shots.every((s, i) => s === doc.shots[i])) return { doc, selection };
  return { doc: withShots(doc, shots), selection };
}

/** Removes shots; a sequence keeps at least one, so removing them all is refused (`null`). */
export function removeShots(doc: SequenceDoc, indices: number[]): SequenceDoc | null {
  const set = new Set(indices);
  const shots = doc.shots.filter((_, i) => !set.has(i));
  if (!shots.length) return null;
  return shots.length === doc.shots.length ? doc : withShots(doc, shots);
}

/** Copies the selected shots right after the last of them. Returns the copies' indices. */
export function duplicateShots(doc: SequenceDoc, indices: number[]): { doc: SequenceDoc; selection: number[] } {
  const sel = [...new Set(indices)].filter((i) => i >= 0 && i < doc.shots.length).sort((a, b) => a - b);
  if (!sel.length) return { doc, selection: [] };
  const after = sel[sel.length - 1] + 1;
  const copies = sel.map((i) => structuredClone(doc.shots[i]));
  const shots = [...doc.shots.slice(0, after), ...copies, ...doc.shots.slice(after)];
  return { doc: withShots(doc, shots), selection: copies.map((_, k) => after + k) };
}

/** Changes one shot's fields (`undefined` removes a field). */
export function updateShot(doc: SequenceDoc, index: number, patch: Partial<Shot>): SequenceDoc {
  const cur = doc.shots[index];
  if (!cur) return doc;
  const next: Record<string, unknown> = { ...cur };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete next[k];
    else next[k] = v;
  }
  const shots = [...doc.shots];
  shots[index] = next as Shot;
  return withShots(doc, shots);
}

/** Sets the transition into a shot (`undefined` or a plain cut without fields: removed). */
export function setTransition(doc: SequenceDoc, index: number, tr: ShotTransitionDef | undefined): SequenceDoc {
  const keep = tr && !(tr.type === "cut" && Object.keys(tr).length === 1) ? tr : undefined;
  return updateShot(doc, index, { transition: keep });
}

/** The transition into a shot as the engine applies it (type and duration filled in). */
export function effectiveTransition(shot: Shot): ShotTransitionDef & { duration: number } {
  const tr = shot.transition ?? { type: "cut" as const };
  return { ...tr, duration: tr.duration ?? TRANSITION_DEFAULTS[tr.type] };
}

/** The scene-time range a shot can show: its scene's length bounds `from` and the duration. */
interface TrimContext {
  /** The shot as laid out. */
  layout: ShotLayout;
  /** Its scene's length (s). */
  sceneDuration: number;
  /** The sequence's frame rate (durations snap to whole frames, and are at least one). */
  fps: number;
}

const frameRound = (t: number, fps: number) => Math.round(t * fps) / fps;

/**
 * Moves a shot's in point by `delta` seconds: the shot starts later in its scene (`from` grows by
 * `delta × speed`) and gets shorter by `delta`. A sequence has no gaps, so the shots after it move
 * up (a ripple trim, like a magnetic timeline). Clamped to the scene's length and to one frame.
 */
export function trimStart(doc: SequenceDoc, index: number, delta: number, ctx: TrimContext): SequenceDoc {
  const shot = doc.shots[index];
  if (!shot) return doc;
  const { layout: l, sceneDuration, fps } = ctx;
  const speed = l.speed;
  const minLen = 1 / fps;
  // from + d·speed must stay within [0, sceneDuration]; the duration within [minLen, …].
  const lo = speed > 0 ? -l.from / speed : (sceneDuration - l.from) / speed;
  const hi = Math.min(l.duration - minLen, speed > 0 ? (sceneDuration - l.from) / speed : -l.from / speed);
  const d = Math.max(Math.min(lo, hi), Math.min(hi, frameRound(delta, fps)));
  if (Math.abs(d) < 1e-9) return doc;
  const from = tidy(Math.max(0, Math.min(sceneDuration, l.from + d * speed)));
  const duration = tidy(Math.max(minLen, l.duration - d));
  return updateShot(doc, index, { from: from > 0 ? from : undefined, duration });
}

/** The longest a shot can be: until the end of its scene (or its start, played backwards). */
export function maxShotDuration(l: Pick<ShotLayout, "from" | "speed">, sceneDuration: number): number {
  return l.speed > 0 ? (sceneDuration - l.from) / l.speed : l.from / -l.speed;
}

/** Moves a shot's right edge by `delta` seconds: a longer or shorter `duration`, within the scene and at least one frame. */
export function trimEnd(doc: SequenceDoc, index: number, delta: number, ctx: TrimContext): SequenceDoc {
  const shot = doc.shots[index];
  if (!shot) return doc;
  const { layout: l, sceneDuration, fps } = ctx;
  const max = Math.max(1 / fps, maxShotDuration(l, sceneDuration));
  const duration = tidy(Math.max(1 / fps, Math.min(max, frameRound(l.duration + delta, fps))));
  if (Math.abs(duration - l.duration) < 1e-9) return doc;
  return updateShot(doc, index, { duration });
}

/**
 * Splits the shot under global time `t` in two at that frame: the first part ends at `t`, the
 * second starts there with a cut (and the same scene, speed, overlay and mute). `null` when `t` is
 * not inside a shot with at least a frame on each side.
 */
export function splitShot(doc: SequenceDoc, shots: ShotLayout[], t: number, fps: number): { doc: SequenceDoc; index: number } | null {
  const tt = frameRound(t, fps);
  const i = shotAt(shots, tt);
  const l = shots[i];
  if (!l) return null;
  const cut = tt - l.start;
  if (cut < 1 / fps - 1e-9 || l.duration - cut < 1 / fps - 1e-9) return null;
  const shot = doc.shots[i];
  const first: Shot = { ...shot, duration: tidy(cut) };
  if (l.from > 0) first.from = tidy(l.from);
  const secondFrom = tidy(Math.max(0, l.from + cut * l.speed));
  const { transition: _t, ...rest } = shot;
  const second: Shot = { ...rest, duration: tidy(l.duration - cut) };
  if (secondFrom > 0) second.from = secondFrom;
  else delete second.from;
  const list = [...doc.shots];
  list.splice(i, 1, first, second);
  return { doc: withShots(doc, list), index: i + 1 };
}

/** Removes `scenes` entries no shot uses. */
export function pruneScenes(doc: SequenceDoc): SequenceDoc {
  const used = new Set(doc.shots.map((s) => s.scene));
  const entries = Object.entries(doc.scenes).filter(([id]) => used.has(id));
  return entries.length === Object.keys(doc.scenes).length ? doc : { ...doc, scenes: Object.fromEntries(entries) };
}

// Timeline geometry -----------------------------------------------------------------------------

/** The timeline's view: `zoom` pixels per second, `scroll` seconds at the left edge. */
export interface TimelineView {
  zoom: number;
  scroll: number;
}

export const MIN_ZOOM = 4;
export const MAX_ZOOM = 2400;

export const timeToX = (t: number, v: TimelineView): number => (t - v.scroll) * v.zoom;
export const xToTime = (x: number, v: TimelineView): number => x / v.zoom + v.scroll;

/** Zooms keeping time `at` under the same pixel. */
export function zoomAround(v: TimelineView, zoom: number, at: number): TimelineView {
  const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
  const x = timeToX(at, v);
  return { zoom: z, scroll: Math.max(0, at - x / z) };
}

/** A zoom fitting `duration` into `width` pixels (with a little room after the end). */
export const fitZoom = (duration: number, width: number): number => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, (width - 24) / Math.max(0.5, duration * 1.04)));

/** A time on a whole frame. */
export const snapToFrame = (t: number, fps: number): number => Math.max(0, Math.round(t * fps) / fps);

/**
 * Snaps a time to the nearest of `targets` (shot edges, the playhead) within `threshold` seconds,
 * else to the nearest frame. Returns the time and the target it snapped to (or `null`).
 */
export function snapTime(t: number, fps: number, targets: number[], threshold: number): { t: number; target: number | null } {
  let best: number | null = null;
  for (const x of targets) if (Math.abs(x - t) <= threshold && (best === null || Math.abs(x - t) < Math.abs(best - t))) best = x;
  return best !== null ? { t: best, target: best } : { t: snapToFrame(t, fps), target: null };
}

/** Ruler ticks for a zoom: a major step in seconds (labelled) and a minor one, at least ~`minPx` apart. */
export function rulerSteps(zoom: number, fps: number, minPx = 64): { major: number; minor: number } {
  const frame = 1 / fps;
  const candidates = [frame, 2 * frame, 5 * frame, 10 * frame, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const major = candidates.find((c) => c * zoom >= minPx) ?? 600;
  const minorPick = candidates.filter((c) => c < major && major / c <= 10 && Math.abs(major / c - Math.round(major / c)) < 1e-6);
  const minor = minorPick.find((c) => c * zoom >= 8) ?? major;
  return { major, minor };
}

/** `MM:SS:FF` (or `H:MM:SS:FF` past an hour): minutes, seconds and the frame within the second. */
export function timecode(t: number, fps: number): string {
  const total = Math.max(0, Math.round(t * fps));
  const f = Math.round(fps);
  const frames = total % f;
  const secs = Math.floor(total / f);
  const s = secs % 60;
  const m = Math.floor(secs / 60) % 60;
  const h = Math.floor(secs / 3600);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${h ? `${h}:` : ""}${two(m)}:${two(s)}:${two(frames)}`;
}

/** A short length: "4.5 s", "1:12". */
export function shortDuration(t: number): string {
  if (t < 60) return `${Number(t.toFixed(t < 10 ? 2 : 1))} s`;
  const m = Math.floor(t / 60);
  return `${m}:${String(Math.round(t - m * 60)).padStart(2, "0")}`;
}
