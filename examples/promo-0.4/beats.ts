/**
 * The music's beat grid, measured from the file: the promo cuts and hits on it.
 *
 * Method (an energy-envelope onset detector, as in the classic beat trackers): the track is decoded
 * to mono 22.05 kHz with ffmpeg, cut into 256-sample hops, and each hop's onset strength is the
 * half-wave rectified rise of its log energy in three bands (low < 200 Hz, mid, high > 2 kHz, split
 * with one-pole filters) summed. The tempo is the autocorrelation peak of that envelope between 70
 * and 190 BPM, refined to 0.01 BPM; the phase is the offset whose comb of beats collects the most
 * onset strength. Everything is plain arithmetic, so the same file always gives the same grid.
 */
import { execFileSync } from "node:child_process";

export interface BeatGrid {
  /** Seconds per beat. */
  beat: number;
  /** Beats per minute. */
  bpm: number;
  /** Time of the first beat in the file (s). */
  phase: number;
  /** The file's length (s). */
  length: number;
  /** Strong onsets (s): peaks of the envelope above 2 standard deviations. */
  onsets: number[];
}

export function beatGrid(file: string): BeatGrid {
  const SR = 22050, HOP = 256;
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(SR), "-f", "f32le", "-"], { maxBuffer: 1 << 28 });
  const x = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength >> 2);
  const n = Math.floor(x.length / HOP);
  // Three bands with one-pole filters: low (< 200 Hz), high (> 2 kHz), the rest.
  const aLow = Math.exp((-2 * Math.PI * 200) / SR), aHigh = Math.exp((-2 * Math.PI * 2000) / SR);
  let lp = 0, lp2 = 0;
  const e = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  for (let h = 0; h < n; h++) {
    let sl = 0, sm = 0, sh = 0;
    for (let i = h * HOP; i < (h + 1) * HOP; i++) {
      lp = (1 - aLow) * x[i] + aLow * lp;
      lp2 = (1 - aHigh) * x[i] + aHigh * lp2;
      const hi = x[i] - lp2, mid = lp2 - lp;
      sl += lp * lp; sm += mid * mid; sh += hi * hi;
    }
    e[0][h] = Math.log(1e-9 + sl); e[1][h] = Math.log(1e-9 + sm); e[2][h] = Math.log(1e-9 + sh);
  }
  const env = new Float64Array(n);
  for (let h = 1; h < n; h++) for (const b of e) env[h] += Math.max(0, b[h] - b[h - 1]);
  const mean = env.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(env.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  for (let h = 0; h < n; h++) env[h] = (env[h] - mean) / sd;
  const fr = SR / HOP;
  // Tempo: the autocorrelation peak between 70 and 190 BPM.
  const ac = (lag: number) => { let s = 0; for (let h = 0; h + lag < n; h++) s += env[h] * env[h + lag]; return s; };
  let bestLag = 0, bestAc = -Infinity;
  for (let lag = Math.floor((60 / 190) * fr); lag <= Math.ceil((60 / 70) * fr); lag++) {
    const v = ac(lag);
    if (v > bestAc) { bestAc = v; bestLag = lag; }
  }
  // Refine the tempo and find the phase: the comb (beats at phase + k × period) collecting the most onset strength.
  const at = (t: number) => { const i = Math.round(t * fr); let m = -Infinity; for (let j = i - 1; j <= i + 1; j++) if (j >= 0 && j < n) m = Math.max(m, env[j]); return m; };
  const length = x.length / SR;
  let best = { score: -Infinity, bpm: 0, phase: 0 };
  const bpm0 = (60 * fr) / bestLag;
  for (let bpm = bpm0 - 3; bpm <= bpm0 + 3; bpm += 0.01) {
    const p = 60 / bpm;
    for (let ph = 0; ph < p; ph += 0.005) {
      let s = 0, k = 0;
      for (let t = ph; t < length; t += p, k++) s += at(t);
      if (s / k > best.score) best = { score: s / k, bpm, phase: ph };
    }
  }
  const onsets: number[] = [];
  for (let h = 1; h < n - 1; h++) if (env[h] > 2 && env[h] >= env[h - 1] && env[h] >= env[h + 1] && (!onsets.length || h / fr - onsets.at(-1)! > 0.2)) onsets.push(+(h / fr).toFixed(3));
  const bpm = Math.round(best.bpm * 100) / 100;
  return { beat: 60 / bpm, bpm, phase: Math.round(best.phase * 1000) / 1000, length, onsets };
}
