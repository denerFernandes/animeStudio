import { type AudioClip, audioGain, speechSpans } from "@anime-studio/core";

/**
 * The audio mix of a scene or sequence, sample by sample, with the engine's own gain curve
 * (`audioGain`: volume, fades, stops, loops, ducking under speech). A port of the CLI's
 * `packages/cli/src/mix.ts` `mixAudio` (which cannot run in a webview: it decodes with an ffmpeg
 * child process): here the files arrive already decoded (Web Audio, see `audio.ts`), and the mix is
 * the same plain arithmetic, so the app and `toon render` give the same samples.
 */

export const SAMPLE_RATE = 48000;

/** A clip whose `src` names a decoded file (an absolute path in the project's host). */
export interface MixClip extends AudioClip {
  src: string;
}

/** A decoded file: one or two channels at {@link SAMPLE_RATE}. */
export interface DecodedAudio {
  channels: Float32Array[];
}

/** A soft knee above 0.9 instead of hard clipping when loud sounds overlap (as the CLI). */
export const soften = (x: number): number => {
  const a = Math.abs(x);
  return a <= 0.9 ? x : Math.sign(x) * (0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1));
};

/**
 * The mix of `clips` over `[from, from + duration)` of their timeline: interleaved stereo float32
 * at {@link SAMPLE_RATE}. Clips whose file is missing from `files` are skipped (the caller reports
 * them). Gains are evaluated every 16 samples, as the CLI does.
 */
export function mixClips(clips: readonly MixClip[], files: ReadonlyMap<string, DecodedAudio>, duration: number, from = 0): Float32Array {
  const rate = SAMPLE_RATE;
  const total = Math.max(0, Math.round(duration * rate));
  const out = new Float32Array(total * 2);
  const spans = speechSpans(clips);
  for (const c of clips) {
    const file = files.get(c.src);
    if (!file || !file.channels.length) continue;
    const left = file.channels[0];
    const right = file.channels[1] ?? left;
    const frames = left.length;
    const trim = Math.round((c.trimStart ?? 0) * rate);
    if (frames === 0 || (!c.loop && trim >= frames)) continue;
    const s0 = Math.round((c.start - from) * rate);
    const play = c.loop ? Infinity : frames - trim;
    const limit = c.maxDuration !== undefined ? Math.round(c.maxDuration * rate) : Infinity;
    const first = Math.max(0, s0);
    const last = Math.min(total, s0 + Math.min(play, limit));
    let gain = 0;
    for (let n = first; n < last; n++) {
      const k = n - s0;
      if (n === first || (n & 15) === 0) gain = audioGain(c, from + n / rate, spans);
      if (gain === 0) continue;
      const i = c.loop ? (trim + k) % frames : trim + k;
      out[2 * n] += left[i] * gain;
      out[2 * n + 1] += right[i] * gain;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = soften(out[i]);
  return out;
}

/** Interleaved stereo float32 samples as a 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, rate = SAMPLE_RATE): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(bytes.buffer);
  const ascii = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i);
  };
  ascii(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 2, true); // stereo
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  ascii(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  return bytes;
}

/** Peak levels (0–1) of `count` equal slices of a channel: a waveform to draw. */
export function waveformPeaks(data: Float32Array, count: number): Float32Array {
  const out = new Float32Array(Math.max(0, count));
  if (!count || !data.length) return out;
  const step = data.length / count;
  for (let i = 0; i < count; i++) {
    const a = Math.floor(i * step);
    const b = Math.max(a + 1, Math.floor((i + 1) * step));
    let m = 0;
    for (let k = a; k < b && k < data.length; k++) {
      const x = Math.abs(data[k]);
      if (x > m) m = x;
    }
    out[i] = Math.min(1, m);
  }
  return out;
}

/** The gain curve of a clip sampled every `step` seconds over its play window inside `[from, to)` (for Web Audio automation). */
export function gainCurve(clip: AudioClip, spans: readonly [number, number][], from: number, to: number, step = 0.02): { start: number; values: Float32Array } | null {
  const a = Math.max(from, clip.start);
  const end = Math.min(to, clip.maxDuration !== undefined ? clip.start + clip.maxDuration : Infinity);
  if (!(end > a)) return null;
  const n = Math.max(2, Math.ceil((end - a) / step) + 1);
  const values = new Float32Array(n);
  for (let i = 0; i < n; i++) values[i] = audioGain(clip, Math.min(end - 1e-6, a + i * step), spans);
  return { start: a, values };
}
