/**
 * The film's offline sound (the fallback when eleven.ts's ElevenLabs files are missing), synthesized in code (no samples, no copyrighted music): the score — one file
 * for the whole film, a cue per act timed to the shots — and every effect the scenes name.
 *
 *   npx tsx examples/story-0.5/sound.ts      → examples/story-0.5/audio/*.mp3 (needs ffmpeg)
 *
 * A few effects are reused from the earlier promos (whoosh, pop, sparkle, steps, crickets, hit,
 * boom); the rest are made here from sines, noise and envelopes.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dir } from "./common";
import { SHOT_LIST } from "./shots";

const SR = 44100;
const AUD = join(dir, "audio");
const TMP = join(dir, "out", "wav");
mkdirSync(AUD, { recursive: true });
mkdirSync(TMP, { recursive: true });

// --- Tiny synth --------------------------------------------------------------------------------------
type Buf = Float32Array;
const buf = (sec: number): Buf => new Float32Array(Math.ceil(sec * SR));
const midi = (m: number) => 440 * 2 ** ((m - 69) / 12);
let seed = 1;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const TAU = Math.PI * 2;

/** Adds `fn(t)` (t seconds from the note's start) into `b` from `t0` for `dur` seconds. */
function add(b: Buf, t0: number, dur: number, fn: (t: number) => number) {
  const i0 = Math.max(0, Math.floor(t0 * SR)), i1 = Math.min(b.length, Math.floor((t0 + dur) * SR));
  for (let i = i0; i < i1; i++) b[i] += fn(i / SR - t0);
}
const env = (t: number, a: number, d: number) => (t < a ? t / a : Math.exp(-(t - a) / d));
const adsr = (t: number, dur: number, a: number, r: number) => Math.min(1, t / a) * Math.min(1, Math.max(0, (dur - t) / r));

/** A plucked string: a few harmonics, the high ones dying first. */
const pluck = (b: Buf, t0: number, f: number, amp: number, decay = 0.5) =>
  add(b, t0, decay * 5, (t) => amp * (Math.sin(TAU * f * t) * Math.exp(-t / decay) + 0.45 * Math.sin(TAU * 2 * f * t) * Math.exp(-t / (decay * 0.45)) + 0.2 * Math.sin(TAU * 3 * f * t) * Math.exp(-t / (decay * 0.25))) * Math.min(1, t / 0.004));
/** A music box / celesta: a sine and its inharmonic bell partial. */
const bell = (b: Buf, t0: number, f: number, amp: number, decay = 0.9) =>
  add(b, t0, decay * 5, (t) => amp * (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * 2.76 * f * t) * Math.exp(-t / 0.15)) * Math.exp(-t / decay) * Math.min(1, t / 0.003));
/** A soft pad: detuned sines with octave, slow attack and release. */
const pad = (b: Buf, t0: number, notes: number[], dur: number, amp: number) => {
  for (const m of notes) {
    const f = midi(m);
    add(b, t0, dur, (t) => amp * adsr(t, dur, Math.min(0.8, dur / 3), Math.min(1.2, dur / 2)) * (Math.sin(TAU * f * t) + Math.sin(TAU * f * 1.004 * t) * 0.7 + Math.sin(TAU * f * 2.002 * t) * 0.18) / 1.9);
  }
};
const bass = (b: Buf, t0: number, m: number, dur: number, amp: number) => {
  const f = midi(m);
  add(b, t0, dur, (t) => amp * (Math.sin(TAU * f * t) + 0.25 * Math.sin(TAU * 2 * f * t)) * adsr(t, dur, 0.01, 0.08) * Math.exp(-t / 1.2));
};
const lead = (b: Buf, t0: number, m: number, dur: number, amp: number) => {
  const f = midi(m);
  add(b, t0, dur, (t) => amp * adsr(t, dur, 0.04, 0.12) * (Math.sin(TAU * f * t + 0.12 * Math.sin(TAU * 5.5 * t) * Math.min(1, t / 0.4)) + 0.12 * Math.sin(TAU * 2 * f * t)));
};
const kick = (b: Buf, t0: number, amp: number) => {
  let ph = 0;
  add(b, t0, 0.35, (t) => {
    ph += (TAU * (50 + 90 * Math.exp(-t / 0.04))) / SR;
    return amp * Math.sin(ph) * Math.exp(-t / 0.12);
  });
};
function noiseHit(b: Buf, t0: number, dur: number, amp: number, decay: number, hp = 0.6) {
  let prev = 0;
  add(b, t0, dur, (t) => {
    const w = rnd() * 2 - 1;
    const v = w - hp * prev;
    prev = w;
    return amp * v * Math.exp(-t / decay);
  });
}
const snare = (b: Buf, t0: number, amp: number) => {
  noiseHit(b, t0, 0.25, amp, 0.06, 0.3);
  add(b, t0, 0.15, (t) => amp * 0.5 * Math.sin(TAU * 190 * t) * Math.exp(-t / 0.05));
};
const hat = (b: Buf, t0: number, amp: number) => noiseHit(b, t0, 0.06, amp, 0.015, 0.95);
const clap = (b: Buf, t0: number, amp: number) => { for (const d of [0, 0.012, 0.024]) noiseHit(b, t0 + d, 0.15, amp, 0.035, 0.5); };
const timpani = (b: Buf, t0: number, m: number, amp: number) => {
  const f = midi(m);
  add(b, t0, 2.5, (t) => amp * (Math.sin(TAU * f * t * (1 + 0.02 * Math.exp(-t / 0.1))) + 0.4 * Math.sin(TAU * f * 1.5 * t) * Math.exp(-t / 0.3)) * Math.exp(-t / 0.7));
  noiseHit(b, t0, 0.2, amp * 0.3, 0.03, 0.2);
};
/** A rising swell of noise and a sine sweep. */
function riser(b: Buf, t0: number, dur: number, amp: number) {
  let lp = 0, ph = 0;
  add(b, t0, dur, (t) => {
    const u = t / dur;
    const k = 0.02 + 0.5 * u * u;
    lp += k * ((rnd() * 2 - 1) - lp);
    ph += (TAU * (200 + 1400 * u * u)) / SR;
    return amp * u * u * (lp * 1.6 + 0.25 * Math.sin(ph)) * Math.min(1, (dur - t) / 0.05);
  });
}

// --- The score -----------------------------------------------------------------------------------------
const ids = Object.keys(SHOT_LIST);
const lens = ids.map((id) => SHOT_LIST[id]().duration);
const START: Record<string, number> = {};
let acc = 0;
ids.forEach((id, i) => { START[id] = acc; acc += lens[i]; });
const TOTAL = acc;
const LEN: Record<string, number> = Object.fromEntries(ids.map((id, i) => [id, lens[i]]));
const at = (id: string, local: number) => START[id] + local;

/** Chords as MIDI roots + quality; the bar's notes. */
const TRIAD: Record<string, number[]> = { M: [0, 4, 7], m: [0, 3, 7], sus: [0, 5, 7] };
const chord = (root: number, q = "M") => TRIAD[q].map((x) => root + x);
const N: Record<string, number> = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71, Bb: 70, "F#": 66 };
type Prog = [string, string][];

/** Nib's theme: scale steps (0 = the chord's root) over two bars of eighths; null = rest. */
const THEME = [0, 2, 4, 7, 4, 2, 4, null, 5, 4, 2, 0, 2, null, 0, null];
const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12, 14];
const step = (key: number, deg: number) => key + MAJOR[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);

const score = buf(TOTAL + 2);
const s = score;
/** A groove section: chords every bar, bass on 1 and 3, plucks/bells arpeggiating, optional drums and theme. */
function groove(t0: number, t1: number, bpm: number, prog: Prog, o: { key: number; arp?: "pluck" | "bell"; drums?: 0 | 1 | 2; theme?: boolean; padAmp?: number; amp?: number; clap?: boolean }) {
  const beat = 60 / bpm, bar = beat * 4;
  const amp = o.amp ?? 1;
  let k = 0;
  for (let t = t0; t < t1 - 0.05; t += bar, k++) {
    const [r, q] = prog[k % prog.length];
    const notes = chord(N[r], q);
    const len = Math.min(bar, t1 - t);
    pad(s, t, notes.map((m) => m - 12), len + 0.3, 0.05 * (o.padAmp ?? 1) * amp);
    bass(s, t, N[r] - 24, beat * 1.8, 0.16 * amp);
    if (len > beat * 2) bass(s, t + beat * 2, N[r] - 24 + (k % 2 ? 7 : 0), beat * 1.8, 0.13 * amp);
    if (o.arp) {
      const pat = [0, 1, 2, 1, 0, 2, 1, 2];
      for (let e = 0; e < 8 && t + e * beat / 2 < t1; e++) {
        const m = notes[pat[e]] + (e >= 4 ? 12 : 0);
        if (o.arp === "pluck") pluck(s, t + (e * beat) / 2, midi(m), 0.07 * amp, 0.35);
        else bell(s, t + (e * beat) / 2, midi(m + 12), 0.045 * amp, 0.7);
      }
    }
    if (o.drums) {
      for (let bt = 0; bt < 4 && t + bt * beat < t1; bt++) {
        const tb = t + bt * beat;
        if (bt % 2 === 0) kick(s, tb, 0.32 * amp);
        else if (o.clap) clap(s, tb, 0.12 * amp); else snare(s, tb, 0.14 * amp);
        if (o.drums === 2) { hat(s, tb + beat / 2, 0.08 * amp); hat(s, tb, 0.05 * amp); }
      }
    }
    if (o.theme) {
      const half = k % 2;
      for (let e = 0; e < 8; e++) {
        const d = THEME[half * 8 + e];
        if (d === null || t + (e * beat) / 2 >= t1) continue;
        lead(s, t + (e * beat) / 2, step(o.key, d) + 12, beat * 0.45, 0.07 * amp);
      }
    }
  }
}

// 1. desk: a music box in the night.
groove(0, at("page", 0), 76, [["C", "M"], ["A", "m"], ["F", "M"], ["G", "M"]], { key: N.C, arp: "bell", padAmp: 0.6, amp: 0.8 });
// 2–3. page and edge: bouncy plucks and Nib's theme; the edge holds its breath, then a swell into the jump.
groove(at("page", 0), at("page", LEN.page), 116, [["C", "M"], ["A", "m"], ["F", "M"], ["G", "M"]], { key: N.C, arp: "pluck", drums: 1, theme: true });
groove(at("edge", 0), at("edge", 6.2), 116, [["A", "m"], ["F", "M"], ["D", "m"], ["E", "M"]], { key: N.A - 12, arp: "pluck", padAmp: 1.4, amp: 0.8 });
riser(s, at("edge", 4.6), 2.4, 0.22);
timpani(s, at("edge", 6.9), 40, 0.35);
// 4. town: a sunny groove with claps; the park gate goes quiet and sneaky (pizzicato on the off-beats).
const TOWN_SNEAK = LEN.town - 12.5;
groove(at("town", 0), at("town", TOWN_SNEAK), 124, [["F", "M"], ["D", "m"], ["Bb", "M"], ["C", "M"]], { key: N.F, arp: "pluck", drums: 2, theme: true, clap: true });
{
  const beat = 60 / 96;
  for (let t = at("town", TOWN_SNEAK), k = 0; t < at("town", LEN.town - 1.2); t += beat, k++) {
    pluck(s, t, midi([45, 48, 52, 48][k % 4]), 0.1, 0.18);
    if (k % 2) pluck(s, t + beat / 2, midi([57, 60][k % 2]), 0.05, 0.12);
  }
  riser(s, at("town", LEN.town - 2.2), 1.8, 0.18);
}
// 5. meadow: a pastoral tune, then the storm (a low drone, timpani, the strike).
const STORM = 13.3, STRIKE = 17.5;
groove(at("meadow", 0), at("meadow", STORM), 92, [["G", "M"], ["E", "m"], ["C", "M"], ["D", "M"]], { key: N.G, arp: "bell", theme: true, padAmp: 1.5, amp: 0.9 });
pad(s, at("meadow", STORM - 0.5), [40, 47, 52], LEN.meadow - STORM + 0.5, 0.09);
for (const d of [1.2, 3.2, 5.2]) timpani(s, at("meadow", STORM + d), 40, 0.3);
timpani(s, at("meadow", STRIKE), 36, 0.5);
groove(at("meadow", STRIKE + 0.5), at("meadow", LEN.meadow), 132, [["E", "m"], ["C", "M"], ["D", "M"], ["B", "m"]], { key: N.E - 12, drums: 1, padAmp: 0.6, amp: 0.8 });
// 6. alley: a dark pulse; the cry (a sad piano); the turn (a riser); the hero (a driving major theme); home free.
const A = { THUNDER: 7.9, CRY: 14.7, TURN: 18.1, SWAP: 24.4, HIT: 28.1, REUNION: 29.7 };
groove(at("alley", 0), at("alley", A.CRY), 100, [["A", "m"], ["F", "M"], ["C", "M"], ["G", "M"]], { key: N.A - 12, arp: "pluck", drums: 1, padAmp: 1.4, amp: 0.75 });
timpani(s, at("alley", A.THUNDER), 33, 0.45);
{
  const beat = 60 / 66;
  const sad = [[57, 60, 64], [50, 53, 57], [57, 60, 64], [52, 56, 59]];
  for (let k = 0; at("alley", A.CRY) + k * beat * 2 < at("alley", A.TURN); k++) {
    const t = at("alley", A.CRY) + k * beat * 2;
    const c = sad[Math.floor(k / 1) % 4];
    c.forEach((m, j) => bell(s, t + j * 0.12, midi(m), 0.05, 1.4));
    pad(s, t, c.map((m) => m - 12), beat * 2 + 0.3, 0.04);
  }
}
pad(s, at("alley", A.TURN), [45, 52, 57], A.SWAP - A.TURN, 0.06);
riser(s, at("alley", A.SWAP - 3.2), 3.2, 0.3);
groove(at("alley", A.SWAP), at("alley", A.REUNION), 140, [["A", "M"], ["E", "M"], ["F#", "m"], ["D", "M"]], { key: N.A, arp: "pluck", drums: 2, theme: true, amp: 1.05 });
timpani(s, at("alley", A.HIT), 33, 0.5);
groove(at("alley", A.REUNION), at("alley", LEN.alley), 100, [["A", "M"], ["D", "M"], ["A", "M"], ["E", "M"]], { key: N.A, arp: "bell", padAmp: 1.2, amp: 0.8 });
// 7. dawn: warm and slow.
groove(at("dawn", 0), at("dawn", LEN.dawn - 1.5), 72, [["D", "M"], ["B", "m"], ["G", "M"], ["A", "M"]], { key: N.D, arp: "bell", theme: true, padAmp: 1.6, amp: 0.8 });
riser(s, at("dawn", LEN.dawn - 2.4), 2.4, 0.2);
// 8. home: the fall through the styles (a riser and hits), then the theme back on the page.
const MONTAGE = 3.5;
riser(s, at("home", 0), MONTAGE, 0.25);
for (let i = 0; i < 7; i++) pluck(s, at("home", i * 0.5), midi(72 + MAJOR[i]), 0.08, 0.3);
groove(at("home", MONTAGE + 0.5), at("home", LEN.home), 116, [["C", "M"], ["A", "m"], ["F", "M"], ["G", "M"]], { key: N.C, arp: "pluck", drums: 1, theme: true });
// 9. desk at the end: the music box again, slowing to a close.
groove(at("deskEnd", 0), at("deskEnd", 7.2), 76, [["F", "M"], ["G", "M"], ["C", "M"], ["C", "M"]], { key: N.C, arp: "bell", padAmp: 0.7, amp: 0.75 });
bell(s, at("deskEnd", 7.2), midi(84), 0.08, 2.0);
// 10. end card: the sunny groove and a final chord.
groove(at("end", 0), at("end", LEN.end - 2.4), 124, [["F", "M"], ["Bb", "M"], ["C", "M"], ["F", "M"]], { key: N.F, arp: "pluck", drums: 2, theme: true, clap: true });
pad(s, at("end", LEN.end - 2.4), [53, 57, 60, 65], 2.4, 0.08);
pluck(s, at("end", LEN.end - 2.4), midi(77), 0.1, 0.8);
kick(s, at("end", LEN.end - 2.4), 0.35);

// --- Effects -------------------------------------------------------------------------------------------
const fx: Record<string, Buf> = {};
fx.tap = (() => { const b = buf(0.11); noiseHit(b, 0, 0.03, 0.5, 0.006, 0.9); add(b, 0, 0.03, (t) => 0.25 * Math.sin(TAU * 2600 * t) * Math.exp(-t / 0.006)); return b; })();
fx.click = (() => { const b = buf(0.25); for (const d of [0, 0.09]) { noiseHit(b, d, 0.03, 0.7, 0.004, 0.95); add(b, d, 0.03, (t) => 0.4 * Math.sin(TAU * 1500 * t) * Math.exp(-t / 0.005)); } return b; })();
fx.scribble = (() => {
  const b = buf(1.3);
  let lp = 0;
  add(b, 0, 1.3, (t) => { lp += 0.25 * ((rnd() * 2 - 1) - lp); const m = 0.5 + 0.5 * Math.sin(TAU * (9 + 3 * Math.sin(TAU * 0.7 * t)) * t); return 0.5 * lp * m * adsr(t, 1.3, 0.05, 0.2); });
  return b;
})();
fx.boing = (() => { const b = buf(0.6); let ph = 0; add(b, 0, 0.6, (t) => { ph += (TAU * (180 + 260 * t + 40 * Math.sin(TAU * 18 * t))) / SR; return 0.5 * Math.sin(ph) * Math.exp(-t / 0.2); }); return b; })();
fx.thud = (() => { const b = buf(0.5); let ph = 0; add(b, 0, 0.5, (t) => { ph += (TAU * (45 + 60 * Math.exp(-t / 0.05))) / SR; return 0.8 * Math.sin(ph) * Math.exp(-t / 0.1); }); noiseHit(b, 0, 0.12, 0.25, 0.02, 0.1); return b; })();
/** A small dog's bark: a voiced burst with a falling pitch and two formants, plus breath. */
function barkSound(len = 0.22, f0 = 520) {
  const b = buf(len + 0.1);
  let ph = 0;
  add(b, 0, len, (t) => {
    const f = f0 * (1.15 - 0.45 * (t / len));
    ph += (TAU * f) / SR;
    const voiced = Math.sin(ph) + 0.6 * Math.sin(2 * ph) + 0.35 * Math.sin(3 * ph) + 0.2 * Math.sin(4 * ph);
    return 0.45 * voiced * Math.min(1, t / 0.008) * Math.exp(-t / (len * 0.45));
  });
  noiseHit(b, 0, len, 0.12, len * 0.4, 0.4);
  return b;
}
fx.woof = barkSound(0.2, 560);
fx.bark = barkSound(0.16, 640);
fx.whine = (() => { const b = buf(1.0); let ph = 0; add(b, 0, 1.0, (t) => { const f = 950 + 350 * Math.sin(Math.PI * t) + 25 * Math.sin(TAU * 7 * t); ph += (TAU * f) / SR; return 0.22 * Math.sin(ph) * adsr(t, 1.0, 0.08, 0.3); }); return b; })();
function loopNoise(sec: number, k: number, amp: number, mod = 0) {
  const b = buf(sec);
  let lp = 0, lp2 = 0;
  for (let i = 0; i < b.length; i++) {
    lp += k * ((rnd() * 2 - 1) - lp);
    lp2 += k * 0.5 * (lp - lp2);
    const t = i / SR;
    b[i] = amp * (lp - lp2 * 0.5) * (1 + mod * Math.sin((TAU * t) / sec * 2));
  }
  // Seamless loop: crossfade the last half second into the start.
  const X = Math.floor(0.5 * SR);
  for (let i = 0; i < X; i++) { const u = i / X; b[i] = b[i] * u + b[b.length - X + i] * (1 - u); }
  return b.slice(0, b.length - X);
}
fx.rain = (() => { const b = loopNoise(6.5, 0.6, 0.35); for (let n = 0; n < 160; n++) { const t = rnd() * 5.9; noiseHit(b, t, 0.03, 0.15 * rnd(), 0.004, 0.9); } return b; })();
fx.wind = loopNoise(8.5, 0.03, 1.4, 0.5);
fx.thunder = (() => { const b = buf(3.5); noiseHit(b, 0, 0.3, 0.8, 0.08, 0.2); let lp = 0; add(b, 0.05, 3.4, (t) => { lp += 0.01 * ((rnd() * 2 - 1) - lp); return 6 * lp * Math.exp(-t / 1.1) * (1 + 0.5 * Math.sin(TAU * 1.3 * t)); }); return b; })();
fx.magic = (() => { const b = buf(2.0); [72, 76, 79, 84, 88, 91].forEach((m, i) => bell(b, i * 0.08, midi(m), 0.12, 0.6)); riser(b, 0, 0.9, 0.12); return b; })();
fx.chime = (() => { const b = buf(2.5); [79, 84, 88].forEach((m, i) => bell(b, i * 0.05, midi(m), 0.14, 1.0)); return b; })();
fx.glitch = (() => { const b = buf(0.7); for (let k = 0; k < 9; k++) { const t0 = k * 0.07 + rnd() * 0.02, f = 200 + rnd() * 1200; add(b, t0, 0.05, (t) => 0.3 * Math.sign(Math.sin(TAU * f * t)) * (Math.floor(t * 2000) % 3 ? 1 : 0.3)); } return b; })();
fx.tiptoe = (() => { const b = buf(0.62); for (const d of [0, 0.31]) add(b, d, 0.06, (t) => 0.3 * Math.sin(TAU * 900 * t) * Math.exp(-t / 0.012)); return b; })();
fx.birds = (() => {
  const b = buf(6);
  for (let n = 0; n < 14; n++) {
    const t0 = rnd() * 5.5, f0 = 2400 + rnd() * 1800, dur = 0.08 + rnd() * 0.1;
    for (let r = 0; r < 1 + Math.floor(rnd() * 3); r++) { let ph = 0; add(b, t0 + r * (dur + 0.04), dur, (t) => { ph += (TAU * (f0 + 900 * Math.sin(Math.PI * t / dur))) / SR; return 0.12 * Math.sin(ph) * Math.sin(Math.PI * t / dur); }); }
  }
  return b;
})();
fx.gallop = (() => { const b = buf(0.75); for (const d of [0, 0.1, 0.2, 0.42]) { let ph = 0; add(b, d, 0.12, (t) => { ph += (TAU * (90 + 80 * Math.exp(-t / 0.02))) / SR; return 0.6 * Math.sin(ph) * Math.exp(-t / 0.04); }); noiseHit(b, d, 0.05, 0.2, 0.01, 0.6); } return b; })();
fx.splash = (() => { const b = buf(1.2); noiseHit(b, 0, 1.2, 0.5, 0.25, 0.3); return b; })();
fx.zap = (() => { const b = buf(1.4); let ph = 0; add(b, 0, 1.4, (t) => { ph += (TAU * (300 + 900 * Math.min(1, t / 0.3) + 40 * Math.sin(TAU * 30 * t))) / SR; const saw = ((ph / TAU) % 1) * 2 - 1; return 0.25 * saw * adsr(t, 1.4, 0.05, 0.4); }); noiseHit(b, 0, 1.4, 0.12, 0.6, 0.7); return b; })();

// --- Write ---------------------------------------------------------------------------------------------
function wav(b: Buf, file: string, peak = 0.89) {
  let m = 0;
  for (const v of b) m = Math.max(m, Math.abs(v));
  const g = m > 0 ? peak / m : 1;
  const data = Buffer.alloc(b.length * 2);
  for (let i = 0; i < b.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, b[i] * g)) * 32767), i * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([h, data]));
}
const mp3 = (src: string, dst: string) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-ac", "2", "-b:a", "192k", dst]);

wav(score, join(TMP, "score.wav"), 0.7);
mp3(join(TMP, "score.wav"), join(AUD, "score.mp3"));
for (const [id, b] of Object.entries(fx)) {
  wav(b, join(TMP, `${id}.wav`), id === "rain" || id === "wind" || id === "birds" ? 0.6 : 0.85);
  mp3(join(TMP, `${id}.wav`), join(AUD, `${id}.mp3`));
}
// Reused from the earlier promos.
const reuse: Record<string, string> = {
  whoosh: "promo/audio/whoosh.mp3", pop: "promo/audio/pop.mp3", sparkle: "promo/audio/sparkle.mp3", steps: "promo/audio/steps.mp3",
  crickets: "promo/audio/crickets.mp3", hit: "promo-0.4/audio/hit.mp3", crash: "promo-0.4/audio/boom.mp3",
};
for (const [id, p] of Object.entries(reuse)) copyFileSync(join(dir, "..", p), join(AUD, `${id}.mp3`));
console.log(`score ${TOTAL.toFixed(1)} s and ${Object.keys(fx).length + Object.keys(reuse).length} effects → ${AUD}`);
