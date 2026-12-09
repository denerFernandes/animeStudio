import { type SequenceDoc, frameToSVG } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { type ProjectSource, buildSequence, loadEvaluable, loadScene, loadSequenceScenes, sceneDurations } from "../src/engine/load";
import { sampleHost } from "./helpers";

const DIR = "/projects/Puddle Park";

const source = (open: Record<string, unknown> = {}, revision = 0): ProjectSource => ({ host: sampleHost(), dir: DIR, open: (f) => open[f], revision });

describe("loading scenes and sequences from a project", () => {
  it("loads the sample episode with its scenes, rigid bodies and audio", async () => {
    const ev = await loadEvaluable(source(), "sequences/ep01.sequence.json");
    expect(ev.kind).toBe("sequence");
    expect(ev.warnings).toEqual([]);
    expect(ev.width).toBe(1920);
    // s01 (14.8 s) + s02 crossfading 0.8 s.
    expect(ev.duration).toBeGreaterThan(14.8);
    expect(ev.audio.length).toBeGreaterThan(0);
    for (const a of ev.audio) expect(a.src.startsWith(`${DIR}/audio/`)).toBe(true);
    const svg = frameToSVG(ev.frameAt(1));
    expect(svg.startsWith("<svg")).toBe(true);
    // The ball is a rigid body: baked, it falls and moves over time.
    const s = await loadScene(source(), "scenes/s01.scene.json");
    expect(s.compiled.rigid).toBeDefined();
  });

  it("uses open documents (unsaved edits) and caches by identity", async () => {
    const src = source();
    const a = await loadScene(src, "scenes/s02.scene.json");
    expect(await loadScene(src, "scenes/s02.scene.json")).toBe(a);
    const edited = { ...a.doc, duration: 3 };
    const b = await loadScene({ ...src, open: (f) => (f === "scenes/s02.scene.json" ? edited : undefined) }, "scenes/s02.scene.json");
    expect(b.compiled.duration).toBe(3);
  });

  it("builds muted shots and reports missing scenes", async () => {
    const src = source();
    const doc: SequenceDoc = {
      format: "toon-sequence",
      version: 1,
      width: 1920,
      height: 1080,
      fps: 60,
      scenes: { s01: "../scenes/s01.scene.json", gone: "../scenes/gone.scene.json" },
      shots: [{ scene: "s01", duration: 2 }, { scene: "s01", muteSpeech: true }],
    };
    const scenes = await loadSequenceScenes(src, "sequences/x.sequence.json", doc);
    expect(Object.keys(scenes).sort()).toEqual(["s01", "s01\u0000mute"]);
    expect(sceneDurations(scenes)).toEqual({ s01: 14.8 });
    const seq = buildSequence(doc, scenes);
    expect(seq.duration).toBeCloseTo(2 + 14.8);
    expect(seq.shots[1].scene.audio.filter((a) => a.kind === "speech")).toEqual([]);
    expect(seq.shots[0].scene.audio.some((a) => a.kind === "speech")).toBe(true);
    const missing = await loadSequenceScenes(src, "sequences/x.sequence.json", { ...doc, shots: [{ scene: "gone" }] });
    expect("error" in missing.gone && missing.gone.error).toMatch(/gone\.scene\.json/);
    expect(() => buildSequence({ ...doc, shots: [{ scene: "gone" }] }, missing)).toThrow(/gone/);
  });
});
