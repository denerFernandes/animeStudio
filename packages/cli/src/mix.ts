import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { type AudioClip, audioGain, speechSpans } from "@anime-studio/core";

/**
 * Mixes a timeline's sounds into one stereo track, sample by sample, with the engine's own gain
 * curve (`audioGain`: volume, fades, stops, loops, ducking under speech). Files are decoded with
 * ffmpeg; the mix itself is plain arithmetic, so the same timeline always gives the same samples.
 */

export const SAMPLE_RATE = 48000;

export interface MixClip extends AudioClip {
  /** An absolute path or URL ffmpeg can read. */
  src: string;
}

/** Decodes any file ffmpeg reads to interleaved stereo float32 at 48 kHz. */
export function decodeAudio(src: string): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", ["-v", "error", "-i", src, "-f", "f32le", "-ac", "2", "-ar", String(SAMPLE_RATE), "-"]);
    const chunks: Buffer[] = [];
    let errors = "";
    ff.stdout.on("data", (c: Buffer) => chunks.push(c));
    ff.stderr.on("data", (c: Buffer) => (errors += c));
    ff.on("error", (e) => reject(new Error(`cannot run ffmpeg to decode "${src}": ${e.message}`)));
    ff.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg could not decode "${src}": ${errors.trim() || `exit ${code}`}`));
      const buf = Buffer.concat(chunks);
      // Copy into an aligned buffer: a Buffer's offset into its pool need not be a multiple of 4.
      const out = new Float32Array(buf.length >> 2);
      new Uint8Array(out.buffer).set(buf.subarray(0, out.length * 4));
      resolve(out);
    });
  });
}

/** A soft knee above 0.9 instead of hard clipping when loud sounds overlap. */
const soften = (x: number) => {
  const a = Math.abs(x);
  return a <= 0.9 ? x : Math.sign(x) * (0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1));
};

/**
 * The mix of `clips` over `[from, from + duration)` of their timeline: interleaved stereo float32 at
 * 48 kHz. Gains are evaluated every 16 samples (a third of a millisecond).
 */
export async function mixAudio(clips: readonly MixClip[], duration: number, from = 0): Promise<Float32Array> {
  const total = Math.max(0, Math.round(duration * SAMPLE_RATE));
  const out = new Float32Array(total * 2);
  const spans = speechSpans(clips);
  const files = new Map<string, Promise<Float32Array>>();
  for (const c of clips) if (!files.has(c.src)) files.set(c.src, decodeAudio(c.src));
  for (const c of clips) {
    const data = await files.get(c.src)!;
    const frames = data.length >> 1;
    const trim = Math.round((c.trimStart ?? 0) * SAMPLE_RATE);
    if (frames === 0 || (!c.loop && trim >= frames)) continue;
    const s0 = Math.round((c.start - from) * SAMPLE_RATE);
    const play = c.loop ? Infinity : frames - trim;
    const limit = c.maxDuration !== undefined ? Math.round(c.maxDuration * SAMPLE_RATE) : Infinity;
    const first = Math.max(0, s0);
    const last = Math.min(total, s0 + Math.min(play, limit));
    let gain = 0;
    for (let n = first; n < last; n++) {
      const k = n - s0;
      if (n === first || (n & 15) === 0) gain = audioGain(c, from + n / SAMPLE_RATE, spans);
      if (gain === 0) continue;
      const i = c.loop ? (trim + k) % frames : trim + k;
      out[2 * n] += data[2 * i] * gain;
      out[2 * n + 1] += data[2 * i + 1] * gain;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = soften(out[i]);
  return out;
}

/** Writes interleaved stereo float32 samples as a 16-bit PCM WAV file. */
export function writeWav(path: string, samples: Float32Array, rate = SAMPLE_RATE): void {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), i * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([h, data]));
}
