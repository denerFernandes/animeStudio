import { describe, expect, it } from "vitest";
import { type SceneDoc, type SequenceDoc, audioGain, compileScene, compileSequence, sequenceAudio, speechSpans, validateScene } from "../src";
import { stick } from "./fixtures";

const scene = (extra: Partial<SceneDoc> = {}): SceneDoc => ({
  format: "toon-scene",
  version: 1,
  width: 800,
  height: 400,
  fps: 30,
  duration: 6,
  characters: { stick: "x" },
  actors: [{ id: "a", character: "stick", x: 100, y: 380 }],
  audio: { bed: "bed.mp3", line: "line.wav", pop: "pop.wav" },
  ...extra,
});
const compile = (doc: SceneDoc) => compileScene(doc, { characters: { stick } });

describe("audio mix: fades, stops, loops and ducking", () => {
  it("compiles sounds and speech with their kind, stop and speech length", () => {
    const s = compile(
      scene({
        script: [
          { at: 0, action: "sound", audio: "bed", loop: true, fadeIn: 1, fadeOut: 2, duck: 0.3 },
          { at: 1, action: "sound", audio: "pop", duration: 0.5 },
          { at: 2, actor: "a", action: "say", audio: "line", cues: [{ start: 0, end: 1.2, value: "D" }] },
        ],
      }),
    );
    const [bed, pop, line] = s.audio;
    expect(bed).toMatchObject({ kind: "sound", loop: true, maxDuration: 6, fadeIn: 1, fadeOut: 2, duck: 0.3 });
    expect(pop).toMatchObject({ kind: "sound", maxDuration: 0.5 });
    expect(line).toMatchObject({ kind: "speech", start: 2, length: 1.2 });
  });

  it("fades in, fades out before the stop and is silent outside the clip", () => {
    const c = { start: 1, volume: 0.8, maxDuration: 4, fadeIn: 1, fadeOut: 2 };
    expect(audioGain(c, 0.5)).toBe(0);
    expect(audioGain(c, 1.5)).toBeCloseTo(0.4);
    expect(audioGain(c, 2.5)).toBeCloseTo(0.8);
    expect(audioGain(c, 4)).toBeCloseTo(0.4);
    expect(audioGain(c, 5)).toBe(0);
    // No stop: no fade out, it plays on.
    expect(audioGain({ start: 0, volume: 1, fadeOut: 2 }, 100)).toBe(1);
  });

  it("ducks a bed under speech with a ramp down before and up after each line", () => {
    const spans = speechSpans([
      { start: 2, volume: 1, kind: "speech", length: 1 },
      { start: 2.5, volume: 1, kind: "speech", length: 1 }, // overlaps: one span 2–3.5
      { start: 6, volume: 1, kind: "speech", length: 0.5 },
    ]);
    expect(spans).toEqual([
      [2, 3.5],
      [6, 6.5],
    ]);
    const bed = { start: 0, volume: 1, duck: 0.25 };
    expect(audioGain(bed, 1, spans)).toBe(1);
    expect(audioGain(bed, 2 - 0.075, spans)).toBeCloseTo(0.625); // half way down the 0.15 s attack
    expect(audioGain(bed, 3, spans)).toBeCloseTo(0.25);
    expect(audioGain(bed, 3.5 + 0.2, spans)).toBeCloseTo(0.625); // half way up the 0.4 s release
    expect(audioGain(bed, 5, spans)).toBe(1);
    // Speech itself never ducks; a sound without `duck` neither.
    expect(audioGain({ start: 0, volume: 1 }, 3, spans)).toBe(1);
    expect(audioGain(bed, 3, spans, { attack: 0, release: 0 })).toBeCloseTo(0.25);
  });

  it("carries the mix through a sequence, cut at the shot and trimmed when it starts earlier", () => {
    const a = scene({ duration: 4, script: [{ at: 0, action: "sound", audio: "bed", loop: true, fadeIn: 1, fadeOut: 1, duck: 0.4 }] });
    const doc: SequenceDoc = {
      format: "toon-sequence",
      version: 1,
      width: 800,
      height: 400,
      fps: 30,
      scenes: { a: "a" },
      shots: [{ scene: "a", from: 0, duration: 2 }, { scene: "a", from: 2.5 }],
    };
    const audio = sequenceAudio(compileSequence(doc, { scenes: { a: { doc: a, assets: { characters: { stick } } } } }));
    expect(audio).toHaveLength(2);
    // First shot: cut at 2 s, before the bed's own stop, so no fade out at the cut.
    expect(audio[0]).toMatchObject({ start: 0, trimStart: 0, maxDuration: 2, fadeIn: 1, fadeOut: undefined, loop: true, duck: 0.4 });
    // Second shot starts 2.5 s into the bed: trimmed, no fade in again, its own stop (4 s) inside the shot.
    expect(audio[1]).toMatchObject({ start: 2, trimStart: 2.5, maxDuration: 1.5, fadeIn: undefined, fadeOut: 1 });
  });

  it("starts a sound part way into its file with `from`, through a sequence too", () => {
    const a = scene({ duration: 4, script: [{ at: 0, action: "sound", audio: "bed", from: 10, duration: 4, fadeIn: 1 }] });
    expect(compile(a).audio[0]).toMatchObject({ trimStart: 10, maxDuration: 4, fadeIn: 1 });
    const doc: SequenceDoc = { format: "toon-sequence", version: 1, width: 800, height: 400, fps: 30, scenes: { a: "a" }, shots: [{ scene: "a", from: 1.5 }] };
    const [ev] = sequenceAudio(compileSequence(doc, { scenes: { a: { doc: a, assets: { characters: { stick } } } } }));
    // 1.5 s of the sound skipped by the shot, on top of its own 10 s.
    expect(ev).toMatchObject({ start: 0, trimStart: 11.5, maxDuration: 2.5 });
    expect(ev.fadeIn).toBeUndefined();
  });

  it("validates the new sound fields", () => {
    expect(validateScene(scene({ script: [{ at: 0, action: "sound", audio: "bed", duck: 2 }] as never })).ok).toBe(false);
    expect(validateScene(scene({ script: [{ at: 0, action: "sound", audio: "bed", loop: true, fadeIn: 0.5, duck: 0.3 }] })).ok).toBe(true);
    expect(validateScene(scene({ script: [{ at: 0, action: "sound", audio: "bed", from: -1 }] as never })).ok).toBe(false);
  });
});
