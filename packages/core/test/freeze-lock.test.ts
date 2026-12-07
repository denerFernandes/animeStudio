import { describe, expect, it } from "vitest";
import { type CompiledScene, type SceneDoc, actorPlacement, actorPose, cameraAt, compileScene, validateScene } from "../src";
import { stick } from "./fixtures";

// `freeze` (an actor held on one drawing), a locked-off framing (`camera … frame … lock`) and a
// bone's `clipMix` (the clips' motion taken off a bone).

const FPS = 24;
const sceneDoc = (script: unknown[]): SceneDoc =>
  ({
    format: "toon-scene", version: 1, width: 800, height: 400, fps: FPS, duration: 4,
    characters: { stick: "stick" },
    actors: [{ id: "a", character: "stick", x: 100, y: 350 }, { id: "b", character: "stick", x: 100, y: 300 }],
    script: [{ at: 0, actor: "a", action: "walkTo", x: 700, duration: 4 }, { at: 0, actor: "b", action: "walkTo", x: 600, duration: 4 }, ...script],
  }) as unknown as SceneDoc;
const compile = (doc: SceneDoc): CompiledScene => compileScene(doc, { characters: { stick } });
const actor = (sc: CompiledScene, id: string) => sc.actors.find((a) => a.id === id)!;
const x = (sc: CompiledScene, id: string, f: number) => actorPlacement(actor(sc, id), f / FPS)[4];
const pose = (sc: CompiledScene, id: string, f: number) => actorPose(sc, actor(sc, id), f / FPS).world;

describe("freeze", () => {
  const sc = compile(sceneDoc([{ at: 1, actor: "a", action: "freeze", duration: 1 }]));

  it("holds the actor on the drawing it had when it began, for its duration", () => {
    for (let f = FPS; f < 2 * FPS; f++) {
      expect(x(sc, "a", f)).toBe(x(sc, "a", FPS));
      expect(pose(sc, "a", f)).toEqual(pose(sc, "a", FPS));
    }
  });

  it("lets it move before and after, and never touches the others", () => {
    const free = compile(sceneDoc([]));
    for (const f of [5, 12, 2 * FPS + 2, 3 * FPS]) expect(x(sc, "a", f)).toBe(x(free, "a", f));
    expect(x(sc, "a", 2 * FPS + 1)).not.toBe(x(sc, "a", 2 * FPS));
    for (let f = FPS; f < 2 * FPS; f++) expect(x(sc, "b", f + 1)).not.toBe(x(sc, "b", f));
  });

  it("is validated (an actor, a positive duration)", () => {
    expect(validateScene(sceneDoc([{ at: 1, actor: "a", action: "freeze", duration: 1 }]), { characters: { stick } }).ok).toBe(true);
    expect(validateScene(sceneDoc([{ at: 1, actor: "a", action: "freeze" }]), { characters: { stick } }).ok).toBe(false);
  });
});

describe("a locked-off framing", () => {
  it("is measured once and held while the framed actor walks on", () => {
    const locked = compile(sceneDoc([{ at: 1, action: "camera", frame: ["a"], blend: 0, lock: true }]));
    const tracking = compile(sceneDoc([{ at: 1, action: "camera", frame: ["a"], blend: 0 }]));
    const at1 = cameraAt(locked, 1.05);
    for (const t of [1.5, 2.5, 3.5]) {
      expect(cameraAt(locked, t).x).toBeCloseTo(at1.x, 6);
      expect(cameraAt(locked, t).zoom).toBeCloseTo(at1.zoom, 6);
    }
    expect(Math.abs(cameraAt(tracking, 3.5).x - cameraAt(tracking, 1.05).x)).toBeGreaterThan(100);
  });

  it("lock: seconds measures the framing that long after the cut", () => {
    const now = compile(sceneDoc([{ at: 1, action: "camera", frame: ["a"], blend: 0, lock: 0 }]));
    const later = compile(sceneDoc([{ at: 1, action: "camera", frame: ["a"], blend: 0, lock: 1 }]));
    expect(cameraAt(later, 1.2).x - cameraAt(now, 1.2).x).toBeGreaterThan(50);
    expect(cameraAt(later, 3).x).toBeCloseTo(cameraAt(later, 1.2).x, 6);
  });
});

describe("bones.<id>.clipMix", () => {
  const rot = (script: unknown[], t = 0.3) => {
    const sc = compile(sceneDoc([{ at: 0, actor: "b", action: "play", clip: "wave", loop: true }, ...script]));
    const b = actor(sc, "b");
    return actorPose(sc, b, t).state.brot[b.rig.boneIndex.get("arm1")!];
  };
  const set = (prop: string, value: number) => ({ at: 0, actor: "b", action: "set", channel: `bones.arm1.${prop}`, value });

  it("takes the clips' motion off a bone; direct tracks still pose it", () => {
    const moved = rot([]);
    expect(Math.abs(moved)).toBeGreaterThan(1);
    expect(rot([set("clipMix", 0)])).toBeCloseTo(0, 9);
    expect(rot([set("clipMix", 0.5)])).toBeCloseTo(moved / 2, 6);
    expect(rot([set("clipMix", 0), set("rotation", 25)])).toBe(25);
    expect(rot([set("clipMix", 1)])).toBe(moved);
  });
});
