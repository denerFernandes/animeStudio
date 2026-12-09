/**
 * The sounds and the music bed of "The Queue", synthesized here (no samples, no services) into the
 * project's `audio/` folder as small mono MP3s:
 *
 *   pnpm tsx examples/desktop-demo/story/sound.ts
 *
 * SFX: city traffic, cars and a bus passing (a Doppler drop), the bus pulling in (brakes, air) and
 * pulling away, its doors, a sip and the last slurp of a coffee, a flush, a latch, a creak, a boing.
 * Music: a 36 s pizzicato bed in C (a busy walk for the run, a lighter one at the stop, a held
 * minor turn at the toilet, a "wah-wah-wah-waah" for the last image), timed to the shots of staging.ts.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { END, SHOTS } from "./staging";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const AUDIO = join(HERE, "../project/audio");
const SR = 44100;
const TAU = Math.PI * 2;
type Buf = Float32Array;

let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
const buf = (sec: number): Buf => new Float32Array(Math.ceil(sec * SR));
const midi = (m: number) => 440 * 2 ** ((m - 69) / 12);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

function add(b: Buf, t0: number, dur: number, fn: (t: number, i: number) => number) {
  const i0 = Math.round(t0 * SR);
  for (let i = 0; i < dur * SR && i0 + i < b.length; i++) if (i0 + i >= 0) b[i0 + i] += fn(i / SR, i);
}
/** A one-pole low-pass over a signal function (cutoff in Hz, may vary with time). */
function lowpass(fn: (t: number) => number, cutoff: (t: number) => number) {
  let y = 0;
  return (t: number) => {
    const a = 1 - Math.exp((-TAU * cutoff(t)) / SR);
    y += a * (fn(t) - y);
    return y;
  };
}
const env = (t: number, a: number, d: number) => (t < a ? t / a : Math.exp(-(t - a) / d));
const fade = (t: number, dur: number, a: number, r: number) => clamp01(t / a) * clamp01((dur - t) / r);

function normalize(b: Buf, peak = 0.89) {
  let m = 0;
  for (const v of b) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < b.length; i++) b[i] *= peak / m;
  return b;
}

function writeMp3(name: string, b: Buf, peak = 0.89, kbps = 64) {
  normalize(b, peak);
  const pcm = Buffer.alloc(b.length * 2);
  for (let i = 0; i < b.length; i++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, b[i])) * 32767), i * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + pcm.length, 4); head.write("WAVE", 8); head.write("fmt ", 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(SR, 24);
  head.writeUInt32LE(SR * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(pcm.length, 40);
  const wav = join(AUDIO, `${name}.wav`);
  writeFileSync(wav, Buffer.concat([head, pcm]));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-ac", "1", "-b:a", `${kbps}k`, join(AUDIO, `${name}.mp3`)]);
  rmSync(wav);
}

// ── Vehicles ─────────────────────────────────────────────────────────────────────────────────
/** An engine: a buzzy fundamental with harmonics, its pitch over time. */
function engine(f: (t: number) => number, rough = 0.3) {
  let ph = 0;
  const grit = lowpass(() => rnd(), () => 300);
  return (t: number) => {
    ph += (TAU * f(t)) / SR;
    return Math.sin(ph) * 0.6 + Math.sin(2 * ph) * 0.3 + Math.sign(Math.sin(ph)) * 0.12 + grit(t) * rough * 4;
  };
}

/** A vehicle passing the camera: swelling, a Doppler pitch drop at `mid`, then away. */
function passBy(dur: number, mid: number, f0: number, rumble: number) {
  const b = buf(dur);
  const pitch = (t: number) => f0 * (1 + 0.16 * Math.tanh((mid - t) * 2.2));
  const loud = (t: number) => 1 / (1 + ((t - mid) * 1.6) ** 2);
  const eng = engine(pitch, 0.25);
  const air = lowpass(() => rnd(), (t) => 900 + 2600 * loud(t));
  add(b, 0, dur, (t) => (eng(t) * 0.35 + air(t) * rumble) * loud(t) * fade(t, dur, 0.2, 0.4));
  return b;
}

function traffic(dur: number) {
  const b = buf(dur);
  const hum = lowpass(() => rnd(), () => 220);
  const hiss = lowpass(() => rnd(), () => 1600);
  add(b, 0, dur, (t) => (hum(t) * 2.2 + hiss(t) * 0.25 * (0.7 + 0.3 * Math.sin(t * 0.9))) * fade(t, dur, 0.4, 0.6));
  // Far-off horns.
  for (const [t0, m] of [[1.6, 64], [4.1, 61]] as const) add(b, t0, 0.32, (t) => (Math.sign(Math.sin(TAU * midi(m) * t)) * 0.04 + Math.sin(TAU * midi(m + 4) * t) * 0.03) * fade(t, 0.32, 0.02, 0.08));
  return b;
}

function airHiss(b: Buf, t0: number, dur: number, amp: number) {
  const n = lowpass(() => rnd(), () => 7000);
  add(b, t0, dur, (t) => n(t) * amp * env(t, 0.02, dur / 3));
}

function busIn() {
  const dur = 3.4, b = buf(dur);
  const eng = engine((t) => 70 - 22 * clamp01(t / 2.5), 0.4);
  add(b, 0, dur, (t) => eng(t) * 0.5 * clamp01(t / 0.6) * (t < 2.6 ? 1 : Math.exp(-(t - 2.6) / 0.4)));
  // Brakes squeal, then the air of the brakes.
  add(b, 1.9, 0.6, (t) => Math.sin(TAU * (2300 + 90 * Math.sin(TAU * 7 * t)) * t) * 0.09 * fade(t, 0.6, 0.08, 0.2));
  airHiss(b, 2.6, 0.7, 0.9);
  return b;
}

function busOut() {
  const dur = 3.6, b = buf(dur);
  airHiss(b, 0, 0.45, 0.7);
  const eng = engine((t) => 55 + 40 * clamp01((t - 0.2) / 2.6), 0.45);
  add(b, 0.1, dur - 0.1, (t) => eng(t) * 0.55 * clamp01(t / 0.3) * fade(t, dur - 0.1, 0.05, 1.4));
  return b;
}

function doors() {
  const b = buf(1);
  airHiss(b, 0, 0.5, 0.8);
  add(b, 0.45, 0.2, (t) => Math.sin(TAU * 90 * t) * env(t, 0.003, 0.05) * 0.8);
  return b;
}

// ── People and the toilet ────────────────────────────────────────────────────────────────────
function sip(dur: number, gurgle: number) {
  const b = buf(dur);
  const n = lowpass(() => rnd(), (t) => 1800 + 900 * Math.sin(TAU * 9 * t));
  add(b, 0, dur, (t) => n(t) * fade(t, dur, 0.03, 0.08) * (1 + gurgle * Math.sin(TAU * 23 * t)) * (gurgle ? 0.6 + 0.4 * Math.sign(Math.sin(TAU * 6.5 * t)) : 1));
  return b;
}

function flush() {
  const dur = 2.0, b = buf(dur);
  const water = lowpass(() => rnd(), (t) => 1300 - 500 * (t / dur));
  add(b, 0, dur, (t) => water(t) * env(t, 0.1, 0.8) * (1 + 0.5 * Math.sin(TAU * 11 * t)));
  // The gulp at the end.
  for (const t0 of [1.1, 1.3, 1.45]) add(b, t0, 0.12, (t) => Math.sin(TAU * (500 - 1600 * t) * t) * env(t, 0.005, 0.04) * 0.25);
  return b;
}

function latch() {
  const b = buf(0.25);
  for (const [t0, f] of [[0, 2400], [0.05, 1300]] as const) add(b, t0, 0.08, (t) => (Math.sin(TAU * f * t) + rnd() * 0.5) * env(t, 0.001, 0.012));
  return b;
}

function creak() {
  const dur = 0.6, b = buf(dur);
  let ph = 0;
  add(b, 0, dur, (t) => {
    ph += (TAU * (380 + 160 * Math.sin(TAU * 1.4 * t))) / SR;
    return Math.sign(Math.sin(ph)) * 0.15 * (0.5 + 0.5 * Math.sin(TAU * 31 * t)) * fade(t, dur, 0.05, 0.15);
  });
  return b;
}

function boing() {
  const dur = 0.7, b = buf(dur);
  let ph = 0;
  add(b, 0, dur, (t) => {
    ph += (TAU * (180 + 260 * Math.exp(-t * 6) * (1 + 0.3 * Math.sin(TAU * 18 * t)))) / SR;
    return Math.sin(ph) * env(t, 0.005, 0.25);
  });
  return b;
}

// ── The music bed ────────────────────────────────────────────────────────────────────────────
function bed() {
  const b = buf(END + 1);
  const pluck = (t0: number, m: number, amp: number, decay = 0.22) => add(b, t0, decay * 5, (t) => (Math.sin(TAU * midi(m) * t) + 0.35 * Math.sin(TAU * 2 * midi(m) * t)) * amp * env(t, 0.004, decay));
  const bass = (t0: number, m: number, dur: number, amp: number) => add(b, t0, dur, (t) => (Math.sin(TAU * midi(m) * t) + 0.25 * Math.sin(TAU * 2 * midi(m) * t)) * amp * fade(t, dur, 0.01, 0.08));
  const tick = (t0: number, amp: number) => { const n = lowpass(() => rnd(), () => 9000); add(b, t0, 0.05, (t) => (rnd() - n(t)) * amp * env(t, 0.001, 0.012)); };
  const shot = Object.fromEntries(SHOTS.map((s) => [s.id, s.s]));
  // Progressions (MIDI roots) of four beats each.
  const walk = (t0: number, t1: number, bpm: number, roots: number[], amp: number, minor = false) => {
    const beat = 60 / bpm;
    for (let k = 0, t = t0; t < t1 - 0.01; k++, t += beat) {
      const root = roots[Math.floor(k / 4) % roots.length];
      const third = minor ? 3 : 4;
      bass(t, root - 12 + [0, 7, 12, 7][k % 4], beat * 0.9, amp * 0.9);
      pluck(t + beat / 2, root + [12 + third, 19, 12 + third, 24][k % 4], amp * 0.45);
      if (k % 2 === 1) pluck(t, root + 12 + 7, amp * 0.3);
      tick(t + beat / 2, amp * 0.25);
    }
  };
  // 1: the run, quick.
  walk(0, shot.queue, 148, [48, 53, 55, 48], 0.5);
  // 2–3: the stop, lighter and slower; the bus that does not stop gets a fall at its exit.
  walk(shot.queue, shot.occupied, 112, [48, 45, 50, 55], 0.38);
  // 4: the toilet: a held, suspicious minor walk.
  walk(shot.occupied, shot.torn, 96, [45, 45, 41, 40], 0.34, true);
  // 5: torn: faster again, nervous.
  walk(shot.torn, shot.left + 0.3, 132, [50, 52, 50, 52], 0.36, true);
  // 6: the bus leaves; the sad trombone over the last image.
  const wah = (t0: number, m: number, dur: number, bend = 0) => {
    let ph = 0;
    add(b, t0, dur, (t) => {
      ph += (TAU * midi(m - bend * clamp01((t - dur * 0.5) / (dur * 0.5)))) / SR;
      const wa = 0.55 + 0.45 * Math.sin(TAU * 5 * t);
      return (Math.sin(ph) * 0.5 + Math.sin(2 * ph) * 0.3 * wa + Math.sin(3 * ph) * 0.2 * wa) * 0.5 * fade(t, dur, 0.04, 0.12);
    });
  };
  const w0 = shot.left + 3.15;
  wah(w0, 55, 0.42); wah(w0 + 0.48, 54, 0.42); wah(w0 + 0.96, 53, 0.42); wah(w0 + 1.44, 52, 1.3, 1);
  return b;
}

// ── Write ────────────────────────────────────────────────────────────────────────────────────
mkdirSync(AUDIO, { recursive: true });
writeMp3("traffic", traffic(7.5), 0.6);
writeMp3("car-by", passBy(2.2, 0.9, 110, 0.9));
writeMp3("bus-by", passBy(3.6, 1.5, 62, 1.2));
writeMp3("bus-in", busIn());
writeMp3("bus-out", busOut());
writeMp3("doors", doors());
writeMp3("sip", sip(0.45, 0));
writeMp3("slurp", sip(1.1, 0.8));
writeMp3("flush", flush());
writeMp3("latch", latch());
writeMp3("creak", creak(), 0.6);
writeMp3("boing", boing());
writeMp3("bed", bed(), 0.8, 64);
console.log(`audio: ${AUDIO}`);
