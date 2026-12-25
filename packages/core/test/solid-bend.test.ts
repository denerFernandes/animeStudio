import { describe, expect, it } from "vitest";
import { type SolidBody, compileRig, drawSolid, evaluatePose, makeTrack, parsePath, resolveChannel } from "../src";

// An occluder stands for a drawing (`drawing`): where that drawing is bent by its deformers, or
// squeezed with the whole body, the occluder hides what the drawing covers there, not where a rigid
// volume would be.
const doc = (drawing?: string) => ({
  format: "toon", version: 1, name: "bent",
  skeleton: [{ id: "root" }, { id: "body", parent: "root", from: [0, -100], to: [0, -180] }],
  parts: [
    { id: "torso", type: "rigid", bone: "body", art: "<rect x='-10' y='-180' width='20' height='80'/>" },
    {
      id: "arm", type: "solid", step: 1, bodies: [
        { fill: "#f00", shapes: [{ from: { bone: "body", at: [0, -140, -30] }, ellipsoid: [40, 20, 6] }] },
        { ...(drawing ? { drawing } : {}), shapes: [{ from: { bone: "body", at: [-30, -140, 0] }, ellipsoid: [30, 60, 10] }] },
      ],
    },
  ],
  controls: { view: { type: "pose", poses: { front: {} } } },
  rig3d: { bones: { body: { from: [0, -100, 0], to: [0, -180, 0] } }, views: { front: 0 }, chains: [], foreshorten: ["body"] },
});
const posed = (d: unknown, set: Record<string, number> = {}) => {
  const rig = compileRig(d as never);
  const tracks = Object.entries(set).map(([ch, v]) => ({ channel: ch, ref: resolveChannel(rig, ch), track: makeTrack([{ t: 0, v }]) }));
  const pose = evaluatePose(rig, { time: 0, controls: { view: "front" }, tracks } as never);
  return { rig, frame: pose.frame3d! };
};
/** The left edge of what shows of the body past the occluder. */
const left = (d: unknown, bend?: (part: number) => { map: (p: [number, number]) => [number, number]; key: string } | undefined) => {
  const { rig, frame } = posed(d), part = rig.parts[rig.partIndex.get("arm")!] as unknown as { bodies: SolidBody[]; step: number };
  const fill = drawSolid(part.bodies, part.step, rig.rig3d!, frame, undefined, bend).find((p) => p.attrs.fill === "#f00")!;
  return Math.min(...parsePath(fill.d).flatMap((sp) => [sp.start, ...sp.segments.map((s) => s[2])]).map((p) => p[0]));
};

describe("an occluder that stands for a drawing", () => {
  const shift = () => ({ map: ([x, y]: [number, number]): [number, number] => [x + 12, y], key: "12" });
  it("is bent as its drawing is", () => {
    expect(left(doc("torso"), shift) - left(doc("torso"))).toBeCloseTo(12, 0);
  });
  it("stays rigid without one, and is asked for by the part it stands for", () => {
    expect(left(doc(), shift)).toBe(left(doc()));
    const asked: number[] = [];
    left(doc("torso"), (part) => { asked.push(part); return undefined; });
    expect(new Set(asked)).toEqual(new Set([0]));
  });
  it("rejects the drawing of an unknown part", () => {
    expect(() => compileRig(doc("nope") as never)).toThrow(/unknown part "nope"/);
  });
  it("is squeezed with the whole body (a turn: the root narrower than it is tall)", () => {
    // The volume is only scaled evenly, by the square root of the two; the drawing is 0.64 as wide.
    const { frame } = posed(doc("torso"), { "bones.root.scaleX": 0.64 });
    expect(frame.k).toBeCloseTo(0.8, 6);
    const { A } = [...frame.drawn!.values()][0];
    expect(A[0] * 0.8).toBeCloseTo(0.64, 6);
    expect(A[3] * 0.8).toBeCloseTo(1, 6);
    expect(Math.abs(A[1]) + Math.abs(A[2])).toBeLessThan(1e-6);
  });
});
