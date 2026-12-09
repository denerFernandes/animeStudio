import { speechSpans } from "@anime-studio/core";
import { create } from "zustand";
import type { LoadedAudio } from "../../engine/audio";
import { type MixClip, gainCurve } from "../../engine/mix";

/**
 * The sequence preview's transport: the playhead, play / pause, loop, and the audio played with
 * Web Audio. Each clip is a buffer source with a gain curve sampled from the engine's `audioGain`
 * (fades, stops, ducking under speech), so the preview's levels match the render's mix.
 */

export interface Transport {
  time: number;
  playing: boolean;
  loop: boolean;
}

export const useTransport = create<Transport>(() => ({ time: 0, playing: false, loop: false }));

let ctx: AudioContext | null = null;
let voices: AudioScheduledSourceNode[] = [];

function audioContext(): AudioContext | null {
  if (typeof AudioContext === "undefined") return null;
  ctx ??= new AudioContext({ latencyHint: "interactive" });
  return ctx;
}

/** Stops every sound of the preview. */
export function stopAudio(): void {
  for (const v of voices) {
    try {
      v.stop();
    } catch {
      // Already stopped.
    }
    v.disconnect();
  }
  voices = [];
}

/**
 * Plays the clips from timeline time `from` until `end`. Returns the audio clock's time that
 * corresponds to `from` (so the picture can follow the sound), or `null` without Web Audio.
 */
export function playAudio(clips: readonly MixClip[], files: ReadonlyMap<string, LoadedAudio>, from: number, end: number): { at: number; ctx: AudioContext } | null {
  stopAudio();
  const ac = audioContext();
  if (!ac) return null;
  if (ac.state === "suspended") void ac.resume();
  const at = ac.currentTime + 0.04;
  const spans = speechSpans(clips);
  for (const c of clips) {
    const file = files.get(c.src);
    if (!file) continue;
    const trim = c.trimStart ?? 0;
    const natural = c.loop ? Infinity : file.duration - trim;
    const stop = Math.min(end, c.start + Math.min(natural, c.maxDuration ?? Infinity));
    const begin = Math.max(from, c.start);
    if (!(stop > begin)) continue;
    const curve = gainCurve(c, spans, begin, stop);
    if (!curve) continue;
    const src = ac.createBufferSource();
    src.buffer = file.buffer;
    src.loop = !!c.loop;
    const gain = ac.createGain();
    gain.gain.value = curve.values[0];
    const when = at + (begin - from);
    gain.gain.setValueCurveAtTime(curve.values, when, Math.max(0.001, stop - begin));
    src.connect(gain).connect(ac.destination);
    let offset = trim + (begin - c.start);
    if (c.loop && file.duration > 0) offset %= file.duration;
    src.start(when, Math.max(0, offset));
    src.stop(when + (stop - begin));
    voices.push(src);
  }
  return { at, ctx: ac };
}
