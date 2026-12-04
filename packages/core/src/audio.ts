import { clamp } from "./math";

/**
 * The audio mix of a scene or sequence as pure functions of time, so every renderer (the CLI's
 * video export, Remotion) plays the same levels: fades, a stop time, loops, and music beds that
 * duck under speech.
 */

/** One sound on a timeline: the fields shared by a scene's `AudioEvent` and a `SequenceAudioEvent`. */
export interface AudioClip {
  /** Start on the timeline (s). */
  start: number;
  /** Base volume (1 = as recorded). */
  volume: number;
  /** `speech` for a `say` line's voice, `sound` for everything else. */
  kind?: "speech" | "sound";
  /** Seconds to skip at the beginning of the file. */
  trimStart?: number;
  /** Stop playing after this many seconds (a `sound`'s `duration`, or the end of a shot). */
  maxDuration?: number;
  /** Repeat the file until the clip stops. */
  loop?: boolean;
  /** Seconds to rise from silence after the start. */
  fadeIn?: number;
  /** Seconds to fall to silence before the clip stops (needs a stop: `maxDuration`). */
  fadeOut?: number;
  /** Volume factor (0–1) while someone speaks: 0.3 keeps a music bed at 30 % under the lines. */
  duck?: number;
  /** How long the line is spoken (s), for speech: the span other clips duck under. */
  length?: number;
}

export interface DuckingOptions {
  /** Seconds the bed takes to go down before a line starts. Default 0.15. */
  attack?: number;
  /** Seconds the bed takes to come back after a line ends. Default 0.4. */
  release?: number;
}

/** The time spans in which someone speaks, merged and sorted: what music beds duck under. */
export function speechSpans(clips: readonly AudioClip[]): [number, number][] {
  const spans = clips
    .filter((c) => c.kind === "speech" && (c.length ?? 0) > 0)
    .map((c): [number, number] => [c.start, c.start + Math.min(c.length!, c.maxDuration ?? Infinity)])
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const s of spans) {
    const last = out[out.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else out.push([s[0], s[1]]);
  }
  return out;
}

/** When the clip stops on the timeline (Infinity: it plays to the end of its file). */
export const clipEnd = (c: AudioClip): number => c.start + (c.maxDuration ?? Infinity);

/**
 * How much a speech span weighs at `t` (0–1): 1 inside it, ramping in over `attack` before it and
 * out over `release` after it.
 */
function duckWeight(t: number, spans: readonly [number, number][], attack: number, release: number): number {
  let w = 0;
  for (const [a, b] of spans) {
    if (t < a - attack) break;
    if (t <= b) w = Math.max(w, t >= a ? 1 : attack > 0 ? 1 - (a - t) / attack : 1);
    else if (t < b + release) w = Math.max(w, release > 0 ? 1 - (t - b) / release : 0);
    if (w >= 1) return 1;
  }
  return w;
}

/**
 * The clip's gain at timeline time `t`: its volume × fade in × fade out × ducking (when it has a
 * `duck` factor and `spans` from `speechSpans`). 0 outside the clip's play window.
 */
export function audioGain(clip: AudioClip, t: number, spans: readonly [number, number][] = [], opts: DuckingOptions = {}): number {
  const end = clipEnd(clip);
  if (t < clip.start || t >= end) return 0;
  let g = clip.volume;
  if (clip.fadeIn && clip.fadeIn > 0) g *= clamp((t - clip.start) / clip.fadeIn, 0, 1);
  if (clip.fadeOut && clip.fadeOut > 0 && Number.isFinite(end)) g *= clamp((end - t) / clip.fadeOut, 0, 1);
  if (clip.duck !== undefined && clip.duck < 1 && spans.length) {
    const w = duckWeight(t, spans, opts.attack ?? 0.15, opts.release ?? 0.4);
    g *= 1 - (1 - clamp(clip.duck, 0, 1)) * w;
  }
  return g;
}
