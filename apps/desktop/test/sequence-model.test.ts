import type { SequenceDoc } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import {
  duplicateShots,
  effectiveTransition,
  ensureScene,
  fitZoom,
  insertScene,
  layout,
  maxShotDuration,
  moveShots,
  pruneScenes,
  removeShots,
  rulerSteps,
  setTransition,
  shotAt,
  snapTime,
  splitShot,
  timeToX,
  timecode,
  totalDuration,
  trimEnd,
  trimStart,
  updateShot,
  xToTime,
  zoomAround,
} from "../src/workspaces/sequence/model";

const FILE = "sequences/ep.sequence.json";
const DUR: Record<string, number> = { a: 4, b: 6, c: 2 };
const dur = (id: string) => DUR[id];

const seq = (shots: SequenceDoc["shots"]): SequenceDoc => ({
  format: "toon-sequence",
  version: 1,
  width: 1920,
  height: 1080,
  fps: 30,
  scenes: { a: "../scenes/a.scene.json", b: "../scenes/b.scene.json", c: "../scenes/c.scene.json" },
  shots,
});

describe("sequence shots", () => {
  it("lays shots out like the engine, with crossfades overlapping", () => {
    const doc = seq([{ scene: "a" }, { scene: "b", transition: { type: "crossfade", duration: 1 } }, { scene: "c", transition: { type: "fade" } }]);
    const l = layout(doc, dur);
    expect(l.map((s) => [s.start, s.end])).toEqual([
      [0, 4],
      [3, 9],
      [9, 11],
    ]);
    expect(totalDuration(l)).toBe(11);
    expect(shotAt(l, 3.5)).toBe(1); // the later shot where two overlap
    expect(shotAt(l, 11)).toBe(2);
    expect(effectiveTransition(doc.shots[2])).toEqual({ type: "fade", duration: 0.8 });
    // A shot naming an undeclared scene still lays out (with the fallback length).
    expect(layout(seq([{ scene: "zzz" }]), dur, 3)[0].end).toBe(3);
  });

  it("inserts a project scene, declaring it once with a path relative to the sequence", () => {
    const empty = { ...seq([{ scene: "a" }]), scenes: { a: "../scenes/a.scene.json" } };
    const r = insertScene(empty, FILE, { id: "s02", file: "scenes/s02.scene.json" }, 0);
    expect(r.index).toBe(0);
    expect(r.doc.scenes.s02).toBe("../scenes/s02.scene.json");
    expect(r.doc.shots.map((s) => s.scene)).toEqual(["s02", "a"]);
    // Already declared (under another id): reused.
    const again = insertScene(r.doc, FILE, { id: "other", file: "scenes/a.scene.json" });
    expect(again.doc.shots.at(-1)!.scene).toBe("a");
    expect(Object.keys(again.doc.scenes)).toEqual(["a", "s02"]);
    // An id taken by another file gets a suffix.
    expect(ensureScene(empty, FILE, "a", "scenes/x.scene.json").id).toBe("a-2");
    expect(empty.shots.length).toBe(1); // inputs are not mutated
  });

  it("moves, duplicates and removes shots, keeping the selection", () => {
    const doc = seq([{ scene: "a" }, { scene: "b" }, { scene: "c" }, { scene: "a", from: 1 }]);
    const m = moveShots(doc, [0, 1], 4);
    expect(m.doc.shots.map((s) => s.scene)).toEqual(["c", "a", "a", "b"]);
    expect(m.doc.shots[1].from).toBe(1);
    expect(m.selection).toEqual([2, 3]);
    const back = moveShots(doc, [3], 0);
    expect(back.doc.shots.map((s) => s.scene)).toEqual(["a", "a", "b", "c"]);
    expect(back.selection).toEqual([0]);
    expect(moveShots(doc, [1], 1).doc).toBe(doc); // no change
    const d = duplicateShots(doc, [2, 0]);
    expect(d.doc.shots.map((s) => s.scene)).toEqual(["a", "b", "c", "a", "c", "a"]);
    expect(d.selection).toEqual([3, 4]);
    expect(d.doc.shots[3]).not.toBe(doc.shots[0]);
    expect(removeShots(doc, [1, 2])!.shots.map((s) => s.scene)).toEqual(["a", "a"]);
    expect(removeShots(doc, [0, 1, 2, 3])).toBeNull();
  });

  it("trims a shot's in and out points on frames, within its scene", () => {
    const doc = seq([{ scene: "a" }, { scene: "b" }]);
    const ctx = (i: number, d = doc) => ({ layout: layout(d, dur)[i], sceneDuration: DUR[d.shots[i].scene], fps: 30 });
    // In point 1 s later: from 1, one second shorter.
    const a = trimStart(doc, 0, 1.01, ctx(0));
    expect(a.shots[0]).toEqual({ scene: "a", from: 1, duration: 3 });
    // Back past the scene's start: clamped at 0 (and `from: 0` left out).
    expect(trimStart(a, 0, -5, ctx(0, a)).shots[0]).toEqual({ scene: "a", duration: 4 });
    // Never shorter than one frame.
    expect(trimStart(doc, 0, 99, ctx(0)).shots[0].duration).toBeCloseTo(1 / 30, 6);
    // Out point: shorter, and not past the scene's end.
    expect(trimEnd(doc, 1, -2.5, ctx(1)).shots[1]).toEqual({ scene: "b", duration: 3.5 });
    const shorter = trimEnd(doc, 1, -2.5, ctx(1));
    expect(trimEnd(shorter, 1, 3, ctx(1, shorter)).shots[1].duration).toBe(6);
    // Backwards shots (negative speed) run from `from` towards 0.
    const rev = seq([{ scene: "b", from: 5, speed: -2 }]);
    const rl = layout(rev, dur)[0];
    expect(rl.duration).toBe(2.5);
    expect(maxShotDuration(rl, 6)).toBe(2.5);
    expect(trimStart(rev, 0, 1, { layout: rl, sceneDuration: 6, fps: 30 }).shots[0]).toMatchObject({ from: 3, duration: 1.5 });
    expect(trimEnd(rev, 0, 5, { layout: rl, sceneDuration: 6, fps: 30 })).toBe(rev);
  });

  it("splits a shot at a frame, the second part continuing the scene with a cut", () => {
    const doc = seq([{ scene: "a" }, { scene: "b", from: 1, speed: 0.5, transition: { type: "crossfade", duration: 1 }, overlay: "vhs" }]);
    const l = layout(doc, dur);
    expect(l[1].start).toBe(3);
    const r = splitShot(doc, l, 5.01, 30)!;
    expect(r.index).toBe(2);
    expect(r.doc.shots[1]).toEqual({ scene: "b", from: 1, speed: 0.5, transition: { type: "crossfade", duration: 1 }, overlay: "vhs", duration: 2 });
    expect(r.doc.shots[2]).toEqual({ scene: "b", from: 2, speed: 0.5, overlay: "vhs", duration: 8 });
    // The total length is unchanged.
    expect(totalDuration(layout(r.doc, dur))).toBe(totalDuration(l));
    // Not on a shot's edge.
    expect(splitShot(doc, l, 0, 30)).toBeNull();
    expect(splitShot(doc, l, 13, 30)).toBeNull();
  });

  it("edits fields and transitions", () => {
    const doc = seq([{ scene: "a" }, { scene: "b" }]);
    const t = setTransition(doc, 1, { type: "iris", duration: 1, target: "pip" });
    expect(t.shots[1].transition).toEqual({ type: "iris", duration: 1, target: "pip" });
    expect(setTransition(t, 1, { type: "cut" }).shots[1]).toEqual({ scene: "b" });
    expect(updateShot(doc, 0, { speed: 2, muteSpeech: true }).shots[0]).toEqual({ scene: "a", speed: 2, muteSpeech: true });
    expect(updateShot(updateShot(doc, 0, { speed: 2 }), 0, { speed: undefined }).shots[0]).toEqual({ scene: "a" });
    expect(Object.keys(pruneScenes(doc).scenes)).toEqual(["a", "b"]);
  });
});

describe("timeline geometry", () => {
  it("maps time and pixels both ways and zooms around a point", () => {
    const v = { zoom: 100, scroll: 2 };
    expect(timeToX(3, v)).toBe(100);
    expect(xToTime(100, v)).toBe(3);
    const z = zoomAround(v, 200, 3);
    expect(timeToX(3, z)).toBeCloseTo(100);
    expect(zoomAround(v, 1e9, 3).zoom).toBe(2400);
    expect(fitZoom(10, 1024)).toBeCloseTo(1000 / 10.4);
  });

  it("snaps to edges within a threshold, else to frames", () => {
    expect(snapTime(4.02, 30, [4, 9], 0.05)).toEqual({ t: 4, target: 4 });
    expect(snapTime(4.2, 30, [4, 9], 0.05).target).toBeNull();
    expect(snapTime(4.2, 30, [4, 9], 0.05).t).toBeCloseTo(4.2);
    expect(snapTime(4.21, 30, [], 0.05).t).toBeCloseTo(126 / 30);
  });

  it("writes timecodes and picks ruler steps", () => {
    expect(timecode(0, 30)).toBe("00:00:00");
    expect(timecode(61.5, 30)).toBe("01:01:15");
    expect(timecode(3600 + 1 / 30, 30)).toBe("1:00:00:01");
    const r = rulerSteps(100, 30);
    expect(r.major).toBe(1);
    expect(r.minor).toBeCloseTo(5 / 30); // every 5 frames
    expect(rulerSteps(2000, 30).major).toBeCloseTo(1 / 30);
  });
});
