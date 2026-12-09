/**
 * Timing: lines and words to episode time, volume envelopes and lip-sync cues of a line.
 */
import { type MouthCue, cuesFromText, mergeCues } from "@anime-studio/core";
import type { Line, When, Block } from "../types";
import { norm, LEAD, CROSSFADE, r3 } from "./shared";
import { closest } from "./vocabulary";

export class Timeline {
  constructor(readonly lines: Line[]) {}
  start(i: number): number {
    return this.lines[i]?.s ?? this.end;
  }
  get end(): number {
    const last = this.lines[this.lines.length - 1];
    return last ? last.e + 0.6 : 0;
  }
  /**
   * Episode time of a `When`. An unknown line throws; a word the line does not have (or a line
   * without word timings) falls back to the line's start (or end) and is reported to `miss`.
   */
  at(w: When, miss?: (message: string) => void): number {
    const l = this.lines[w.line];
    if (!l) throw new Error(`line ${w.line} does not exist (${this.lines.length} lines)`);
    let t = w.end ? l.e : l.s;
    if (w.word) {
      const target = norm(w.word);
      const word = l.words?.find((x) => norm(x.w) === target) ?? l.words?.find((x) => norm(x.w).startsWith(target));
      if (word) t = w.end ? word.e : word.s;
      else miss?.(l.words?.length ? `line ${w.line} has no word "${w.word}"${closest(w.word, l.words.map((x) => x.w))}: timed on the line's ${w.end ? "end" : "start"} instead` : `line ${w.line} has no word timings for "${w.word}": timed on the line's ${w.end ? "end" : "start"} instead`);
    }
    return t + (w.offset ?? 0);
  }
  blockStart(b: Block) {
    // (A block faded into needs the crossfade's length before its first line: the shot begins that
    // early in the scene, so the fade ends on the beat.)
    const lead = b.transition === "crossfade" ? Math.max(LEAD, CROSSFADE) : LEAD;
    return b.from <= 0 ? 0 : Math.max(0, this.start(b.from) - lead);
  }
  /**
   * Where a block's scene ends: on the first line after it — where the cut to the next block is —
   * so the scene runs to the last frame its shot shows (a walk, a fixture's clip, a music bed and
   * every sound go on to the cut; nothing freezes or drops out a lead before it).
   */
  blockEnd(b: Block) {
    return b.to >= this.lines.length ? this.end : this.start(b.to);
  }
}

/** Volume of a music envelope at a time (linear between its keys). */
export function volumeAt(keys: [number, number][], t: number): number {
  if (!keys.length) return 1;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (t <= t1) {
      const [t0, v0] = keys[i - 1];
      return t1 > t0 ? v0 + ((v1 - v0) * (t - t0)) / (t1 - t0) : v1;
    }
  }
  return keys[keys.length - 1][1];
}

/** Mouth cues of a line from its word timings (relative to the line start). */
export function lineCues(l: Line): MouthCue[] {
  if (!l.words?.length) return cuesFromText(l.text, { duration: l.e - l.s });
  const cues: MouthCue[] = [];
  const last = l.words.length - 1;
  for (const [i, w] of l.words.entries()) {
    // Aligners often end the last word early (a drawn-out last word): keep the mouth moving until
    // the voice ends — `voiceEnd` when known, else the line end minus its usual trailing silence.
    const voiceEnd = l.voiceEnd ?? l.e - 0.22;
    const end = i === last ? Math.max(w.e, voiceEnd) : w.e;
    for (const c of cuesFromText(w.w, { start: Math.max(0, w.s - l.s), duration: Math.max(0.08, end - w.s) })) if (c.value !== "X" || c.end - c.start > 0.06) cues.push(c);
  }
  cues.sort((a, b) => a.start - b.start);
  const out: MouthCue[] = [];
  let t = 0;
  for (const c of cues) {
    if (c.start > t + 0.02) out.push({ start: r3(t), end: r3(c.start), value: "X" });
    out.push({ start: r3(Math.max(c.start, t)), end: r3(c.end), value: c.value });
    t = Math.max(t, c.end);
  }
  out.push({ start: r3(t), end: r3(t + 0.1), value: "X" });
  return mergeCues(out.filter((c) => c.end > c.start));
}
