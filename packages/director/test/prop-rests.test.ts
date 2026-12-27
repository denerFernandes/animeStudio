import { describe, expect, it } from "vitest";
import { compileScene, propPlacement } from "@anime-studio/core";
import { direct, type Kit, type Line, type Staging } from "../src";
import { stick } from "../../core/test/fixtures";

// A prop put down stays where it is until something takes it: on the floor after a drop, a roll or a
// throw, and in the place it was given in the block, however long before the next beat that moves it.

const rig = { hand: { F: [80, -110], B: [80, -110] }, shoulder: { F: [0, -110], B: [0, -110] }, armLength: { F: 80, B: 80 }, backShoulder: { F: [0, 0], B: [0, 0] }, extent: { front: 60, back: 40 }, height: 160 } as const;
const clip = { duration: 1, loop: true, tracks: {} };
const holder = { ...stick, ik: [{ id: "handF", bones: ["arm1", "arm2"], mix: 0 }, { id: "handB", bones: ["arm1", "arm2"], mix: 0 }], clips: { ...stick.clips, hold: clip, dribble: clip } } as unknown as typeof stick;
const kit: Kit = {
  characters: { a: holder, b: holder },
  cast: { a: { name: "Ana", scale: 1, rig: rig as never }, b: { name: "Bia", scale: 1, rig: rig as never } },
  sets: { yard: { layers: [], ground: { near: 900, far: 700 }, depthScale: 0.6, marks: { left: { x: 300 }, mid: { x: 900 }, right: { x: 1500 }, bank: { x: 1300, y: 700 }, end: { x: 1750 } } } },
  props: { ball: { art: () => "<circle r='20'/>", radius: 20 } },
  width: 1920, height: 1080, fps: 30, narrators: ["n"],
};
const lines: Line[] = Array.from({ length: 14 }, (_, i) => ({ i, s: i, e: i + 0.9, text: "…", speaker: "n" }));

/** The ball's placement at any moment of a staging, and whether a hand has it then. */
function ball(beats: Record<string, unknown>[], prop: Record<string, unknown> = { heldBy: "a" }) {
  const staging = { blocks: [{ id: "x", set: "yard", from: 0, to: 13, cast: [{ id: "a", at: "left" }, { id: "b", at: "end", facing: "left" }], props: [{ id: "ball", kind: "ball", ...prop }], beats }] } as unknown as Staging;
  const out = direct(staging, lines, kit);
  expect(out.issues.filter((i) => i.severity === "error")).toEqual([]);
  const scene = compileScene(out.scenes.x, { characters: kit.characters } as never);
  const p = scene.props.find((q) => q.id === "ball")!;
  const held = (t: number) => p.grabs.some((g) => t >= g.start && t < g.end);
  const at = (t: number) => {
    const q = propPlacement(scene, p, t);
    return { z: q.z, x: q.x, y: q.y, scale: (q.scale as unknown as number[])[0], rotation: q.rotation };
  };
  /** From `t0` until a hand takes it (or `t1`), checked every 50 ms: never moved, grown nor turned. */
  const still = (t0: number, t1: number) => {
    const was = at(t0);
    let n = 0;
    for (let t = t0; t < t1 && !held(t); t += 0.05, n++) {
      const q = at(t);
      for (const ch of ["x", "y", "scale", "rotation"] as const) expect(Math.abs(q[ch] - was[ch]), `${ch} at ${t.toFixed(2)} s`).toBeLessThan(0.01);
    }
    expect(n).toBeGreaterThan(10);
    return was;
  };
  return { at, held, still, firstHeld: (from: number) => { let t = from; while (!held(t) && t < 14) t += 0.01; return t; } };
}

describe("a prop at rest stays there", () => {
  it("rolled, then picked up and dropped somewhere else", () => {
    const b = ball([
      { line: 1, do: "drop", who: "a", prop: "ball" },
      { line: 2, do: "roll", prop: "ball", to: "mid", until: { line: 4 } },
      { line: 8, do: "pick", who: "a", prop: "ball" },
      { line: 9, do: "walk", who: "a", to: "right" },
      { line: 12, do: "drop", who: "a", prop: "ball" },
    ]);
    const lay = b.still(4, 9);
    expect(lay.x).toBeCloseTo(900, 0);
    expect(lay.y).toBeCloseTo(880, 0);
    expect(b.held(8.5)).toBe(true);
    expect(b.still(12.2, 13.5).x).toBeGreaterThan(1400);
  });

  it("on the floor from the start: where the block put it, not where it is dropped later", () => {
    const b = ball([
      { line: 5, do: "pick", who: "a", prop: "ball" },
      { line: 6, do: "walk", who: "a", to: "right" },
      { line: 10, do: "drop", who: "a", prop: "ball" },
    ], { at: "mid" });
    expect(b.still(0, 6)).toMatchObject({ x: 900, y: 880, scale: 1 });
  });

  it("thrown, given and rolled on: it lies still in between, the way round it stopped", () => {
    const b = ball([
      { line: 1, do: "throw", who: "a", prop: "ball", to: "mid" },
      { line: 5, do: "roll", prop: "ball", to: "left", until: { line: 6 } },
      { line: 10, do: "roll", prop: "ball", to: "mid", until: { line: 12 } },
    ]);
    expect(b.still(2.6, 5).x).toBeCloseTo(900, 0);
    const lay = b.still(6.1, 10);
    expect(lay.x).toBeCloseTo(300, 0);
    expect(Math.abs(lay.rotation)).toBeGreaterThan(90);
    // (It sets off the way round it lay: no jump.)
    expect(Math.abs(b.at(10.03).rotation - lay.rotation)).toBeLessThan(90);
  });

  it("lying a while before it is dribbled", () => {
    const b = ball([
      { line: 1, do: "roll", prop: "ball", to: "left", until: { line: 2 } },
      { line: 7, do: "dribble", who: "a", prop: "ball", until: { line: 9 } },
    ], { at: "mid" });
    expect(b.still(2.1, 6.9).x).toBeCloseTo(300, 0);
  });

  it("rolled to the far ground: small up there, back to its size once taken to the front", () => {
    const b = ball([
      { line: 1, do: "roll", prop: "ball", to: "bank", until: { line: 3 } },
      { line: 7, do: "roll", prop: "ball", to: "mid", until: { line: 9 } },
    ], { at: "left" });
    expect(b.still(0, 0.9)).toMatchObject({ x: 300, scale: 1 });
    const far = b.still(3.1, 7);
    expect(far.scale).toBeCloseTo(0.6, 2);
    expect(far.y).toBeCloseTo(688, 0);
    // (…setting off from up there, not from the near ground.)
    expect(Math.abs(b.at(7.05).y - far.y)).toBeLessThan(40);
    expect(b.still(9.1, 12)).toMatchObject({ scale: 1, y: 880 });
  });

  it("caught halfway through a roll, it stops there", () => {
    const b = ball([
      { line: 1, do: "roll", prop: "ball", to: "right", until: { line: 7 } },
      { line: 3, do: "pick", who: "b", prop: "ball" },
      { line: 9, do: "drop", who: "b", prop: "ball" },
    ], { at: "left" });
    const t = b.firstHeld(1);
    expect(t).toBeLessThan(7);
    b.still(9.2, 13);
  });
});

describe("whose drawing a prop on the floor is behind", () => {
  // (The cast is drawn at 2, a prop at 3, the furniture at 1.9.)
  const under = (z: number) => z < 2 && z > 1.9;

  it("someone lies down over it: behind them, and still there once they are up", () => {
    const b = ball([{ line: 1, do: "walk", who: "a", to: "mid" }, { line: 6, do: "sleep", who: "a", on: "ground" }, { line: 10, do: "getUp", who: "a" }], { at: "mid" });
    expect(b.at(0.5).z).toBe(3);
    // (From before they stand over it: it never changes sides in front of our eyes.)
    for (let t = 4.75; t < 13; t += 0.25) expect(under(b.at(t).z), `at ${t} s`).toBe(true);
  });

  it("fallen over it, too", () => {
    const b = ball([{ line: 3, do: "fall", who: "a" }], { at: "left" });
    expect(under(b.at(5).z)).toBe(true);
  });

  it("out of the way, on somebody's lap or in a hand: as it was", () => {
    expect(ball([{ line: 3, do: "sleep", who: "a", on: "ground" }], { at: "right" }).at(6).z).toBe(3);
    expect(ball([{ line: 3, do: "sit", who: "a", on: "ground" }], { at: "left" }).at(6).z).toBe(3);
    const b = ball([{ line: 3, do: "sleep", who: "a", on: "ground" }, { line: 8, do: "getUp", who: "a" }, { line: 10, do: "pick", who: "a", prop: "ball" }, { line: 12, do: "drop", who: "a", prop: "ball" }], { at: "left" });
    expect(under(b.at(6).z)).toBe(true);
    // (Taken and dropped, it is on this side again.)
    expect(b.at(12.9).z).toBe(3);
  });

  it("put there while they lie: on this side of them", () => {
    const b = ball([{ line: 2, do: "sleep", who: "a", on: "ground" }, { line: 5, do: "roll", prop: "ball", to: "left", until: { line: 7 } }], { at: "right" });
    expect(b.at(9).z).toBe(3);
  });

  it("rolled to the far ground: behind everyone from when it leaves until it is back", () => {
    const b = ball([{ line: 3, do: "roll", prop: "ball", to: "bank", until: { line: 5 } }, { line: 8, do: "roll", prop: "ball", to: "mid", until: { line: 10 } }], { at: "left" });
    expect([1, 4, 6, 9, 11].map((t) => b.at(t).z)).toEqual([3, 0.5, 0.5, 0.5, 3]);
  });
});
