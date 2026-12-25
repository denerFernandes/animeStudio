import { describe, expect, it } from "vitest";
import { applyPhysicsSample, compileRig, evaluatePose } from "@anime-studio/core";
import { cartoonCharacter } from "../src";

// The far arm is its own solid (`armsB`, like a cut-out animator's far-arm layer): while its upper
// arm is behind the torso it is drawn before the body's whole drawing — the torso's outline covers
// where it goes in — and in its place among the parts otherwise.

const doc = cartoonCharacter({
  name: "mom", build: "woman", female: true, skin: "#e8b896", hair: "bun", hairColor: "#5b3a29", top: "blouse", topColor: "#e98a7b",
  bottom: "longSkirt", bottomColor: "#7c8f6a", shoes: "sandals", nose: "round",
} as never, { style: "painted" });
const rig = compileRig(doc);
const order = (view: string) => {
  const pose = evaluatePose(rig, { time: 0.4, controls: { view } } as never);
  return (pose.drawOrder ?? rig.drawOrder).map((p) => p.id);
};

describe("far arm layer", () => {
  it("has a solid of its own before the near arm's", () => {
    const ids = rig.drawOrder.map((p) => p.id);
    expect(ids).toContain("armsB");
    expect(ids.indexOf("armsB")).toBeLessThan(ids.indexOf("arms"));
  });
  for (const view of ["profile", "half", "q50"]) {
    it(`${view}: hanging behind the torso, it is drawn before the torso's drawing`, () => {
      const ids = order(view);
      const torso = ids.findIndex((id) => /^torso/.test(id));
      expect(ids.indexOf("armsB")).toBeLessThan(torso);
    });
  }
  it("the order is the frame's as posed, whenever it is read (it is worked out then, for the frames that are drawn)", () => {
    const pose = () => evaluatePose(rig, { time: 0.4, controls: { view: "half" } } as never);
    const first = pose(), later = pose();
    const ids = first.drawOrder!.map((p) => p.id);
    // (The springs move the bones afterwards: the order stays.)
    applyPhysicsSample(rig, later, { values: rig.physics.map((p) => (p.type === "spring" ? p.bones.map(() => 20) : [5, 5, 0])) });
    expect(later.drawOrder!.map((p) => p.id)).toEqual(ids);
    expect(later.drawOrder).toBe(later.drawOrder);
  });
  it("`clearArms` false leaves the legs where they are (the foot locking's steps look at nothing else)", () => {
    const legs = rig.ik.filter((k) => /^foot/.test(k.id)).flatMap((k) => k.bones);
    expect(legs.length).toBeGreaterThan(3);
    for (const clip of ["walk", "facepalm", "think"]) for (const view of ["half", "side"]) {
      const at = (clearArms: boolean) => evaluatePose(rig, { time: 0.3, clearArms, controls: { view }, clips: [{ clip, start: 0, end: Infinity, speed: 1, loop: true, fadeIn: 0, fadeOut: 0, layer: 0, weight: 1 }] } as never);
      const a = at(true), b = at(false);
      for (const l of legs) expect(b.world[l], `${clip} ${view}`).toEqual(a.world[l]);
    }
  });
  it("front: level with the torso, it keeps its place after it", () => {
    const ids = order("front");
    const torso = ids.findIndex((id) => /^torso/.test(id));
    expect(ids.indexOf("armsB")).toBeGreaterThan(torso);
  });
});

// A hand goes behind the body only when something else covers its wrist: its own arm (an occluder
// in the other arm's solid) always has the wrist inside it, and a hand thrust out in front of the
// chest would pop behind the torso and back between frames.
describe("hands in front of the chest", () => {
  const play = (clip: string) => [{ clip, start: 0, end: Infinity, speed: 1, loop: true, fadeIn: 0, fadeOut: 0, layer: 0, blend: "override" as const, weight: 1 }];
  for (const view of ["front", "half"]) {
    it(`${view}: the scared run's hands, thrust out ahead, stay drawn over the torso every frame`, () => {
      const d = rig.clips.scaredRun.duration;
      for (let i = 0; i < 16; i++) {
        const pose = evaluatePose(rig, { time: (i / 16) * d, clips: play("scaredRun"), controls: { view } } as never);
        const ids = (pose.drawOrder ?? rig.drawOrder).map((p) => p.id);
        const torso = ids.findIndex((id) => /^torso/.test(id));
        expect(ids.indexOf("handF"), `@${i}`).toBeGreaterThan(torso);
        expect(ids.indexOf("handB"), `@${i}`).toBeGreaterThan(torso);
      }
    });
  }
});
