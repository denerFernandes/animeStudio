import { describe, expect, it } from "vitest";
import { type ToonDoc, compileRig, evaluatePose, makeTrack, resolveChannel } from "../src";

// `bones.<id>.hang`: a bone hanging from its joint under gravity (a limp hand at the end of a forearm).

const doc = (to: [number, number]): ToonDoc => ({
  format: "toon", version: 1, name: "arm",
  skeleton: [
    { id: "root" },
    { id: "arm", parent: "root", from: [0, 0], to },
    // A hand: no length of its own, drawn along the forearm.
    { id: "hand", parent: "arm", from: to },
    // A finger with a length, pointing the way the forearm does.
    { id: "ear", parent: "root", from: [0, -50], to: [to[0], to[1] - 50] },
  ],
  parts: [],
}) as unknown as ToonDoc;

/** The direction (degrees in the picture: 0 right, 90 down) the hand is drawn along. */
function handAngle(to: [number, number], channels: Record<string, number>, bone = "hand"): number {
  const rig = compileRig(doc(to));
  const tracks = Object.entries(channels).map(([channel, v]) => ({ channel, ref: resolveChannel(rig, channel), track: makeTrack([{ t: 0, v }]) }));
  const pose = evaluatePose(rig, { time: 0, tracks } as never);
  const b = rig.bones[rig.boneIndex.get(bone)!], m = pose.world[b.index];
  // A bone without a length continues its parent: the parent's rest direction, carried by its matrix.
  const p = rig.bones[b.parent].setupWorld, i = b.setupWorldInv;
  const v = b.length > 0 ? [1, 0] : [i[0] * p[0] + i[2] * p[1], i[1] * p[0] + i[3] * p[1]];
  return (Math.atan2(m[1] * v[0] + m[3] * v[1], m[0] * v[0] + m[2] * v[1]) * 180) / Math.PI;
}
const norm = (a: number) => a - 360 * Math.round(a / 360);

describe("bones.<id>.hang", () => {
  it("leaves the bone as posed at 0", () => {
    expect(handAngle([100, 0], {})).toBeCloseTo(0, 6);
    expect(handAngle([100, 0], { "bones.hand.hang": 0 })).toBeCloseTo(0, 6);
  });

  it("turns a hand straight down from a level forearm, whichever way the forearm points", () => {
    expect(handAngle([100, 0], { "bones.hand.hang": 1 })).toBeCloseTo(90, 4);
    expect(norm(handAngle([-100, 0], { "bones.hand.hang": 1 }))).toBeCloseTo(90, 4);
    // Half way at 0.5.
    expect(handAngle([100, 0], { "bones.hand.hang": 0.5 })).toBeCloseTo(45, 4);
  });

  it("bends at most 95° at the joint (a forearm raised steeply)", () => {
    // 60° above level to the right: 150° from down, capped at 95.
    const a = handAngle([50, -86.6025], { "bones.hand.hang": 1 });
    expect(norm(a - -60)).toBeCloseTo(95, 3);
    // And to the left: the other way round.
    const b = handAngle([-50, -86.6025], { "bones.hand.hang": 1 });
    expect(norm(b - -120)).toBeCloseTo(-95, 3);
  });

  it("fades out for a bone pointing straight up (it could fall either way)", () => {
    expect(handAngle([0, -100], { "bones.hand.hang": 1 })).toBeCloseTo(-90, 4);
    // Just off vertical: a small turn, on the side it leans to.
    const a = norm(handAngle([3, -100], { "bones.hand.hang": 1 }) - -88.28);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(10);
  });

  it("hangs from the pose: a keyed rotation is where it starts from", () => {
    // (120° from down: the 95° cap leaves it 25° short.)
    expect(handAngle([100, 0], { "bones.hand.rotation": -30, "bones.hand.hang": 1 })).toBeCloseTo(65, 4);
    expect(handAngle([100, 0], { "bones.hand.rotation": 20, "bones.hand.hang": 1 })).toBeCloseTo(90, 4);
    expect(handAngle([100, 0], { "bones.hand.rotation": -30 })).toBeCloseTo(-30, 4);
  });

  it("turns a bone with a length by its own direction", () => {
    expect(handAngle([100, 0], { "bones.ear.hang": 1 }, "ear")).toBeCloseTo(90, 4);
  });

  it("hangs down under a mirrored parent too", () => {
    expect(norm(handAngle([100, 0], { "bones.root.scaleX": -1, "bones.hand.hang": 1 }))).toBeCloseTo(90, 4);
  });
});
