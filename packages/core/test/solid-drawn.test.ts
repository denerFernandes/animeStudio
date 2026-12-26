import { describe, expect, it } from "vitest";
import { type CompiledRig3d, type Rig3dFrame, type SolidBody, drawSolid, parsePath } from "../src";

// An occluder stands for a drawing, and is drawn through its map (`Rig3dFrame.drawn`: a torso leaning
// towards the viewer is drawn shorter). Its round bars (the shoulders) with it: their radius kept, the
// volume stood out of the drawing, and what is behind it was cut off beside the drawing's own line.

const r3 = { bones: [{ index: 0, parent: -1, from: [0, 0, 0], to: [0, -10, 0] }], byIndex: new Map([[0, 0]]) } as unknown as CompiledRig3d;
const frame = (A?: [number, number, number, number]): Rig3dFrame => ({ yaw: 0, pitch: 0, pos: [[0, 0, 0]], rot: [[1, 0, 0, 0, 1, 0, 0, 0, 1]], off: [0, 0], ...(A ? { drawn: new Map([[0, { o: [0, 0], A }]]) } : {}) }) as unknown as Rig3dFrame;
const at = (x: number, y: number, z = 0) => ({ bone: 0, t: 0, at: [x, y, z] as [number, number, number] });
const none = { strokeWidth: 0, blend: 0 };
const FROM = [-20, 4], TO = [18, -6], R = 16;
const bodies: SolidBody[] = [
  { ...none, shapes: [{ kind: "cone", from: at(FROM[0], FROM[1]), to: at(TO[0], TO[1]), r: [R, R] }] },
  { ...none, fill: "#fff", shapes: [{ kind: "box", at: at(0, 0, -60), size: [70, 70, 5], round: 0 }] },
];

/** The points of the hole the occluder cuts in the plate behind it. */
function hole(A?: [number, number, number, number]): [number, number][] {
  const [plate] = drawSolid(bodies, 1, r3, frame(A));
  const loops = parsePath(plate.d).map((s) => [s.start, ...s.segments.map((q) => q[2])] as [number, number][]);
  return loops.filter((l) => l.every(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) < 60)).flat();
}
/** How far a point is from the bar's middle line. */
const reach = (x: number, y: number) => {
  const d = [TO[0] - FROM[0], TO[1] - FROM[1]], t = Math.min(1, Math.max(0, ((x - FROM[0]) * d[0] + (y - FROM[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2)));
  return Math.hypot(x - FROM[0] - d[0] * t, y - FROM[1] - d[1] * t);
};

describe("an occluder's round bar on a drawing", () => {
  for (const [name, A] of Object.entries({
    "as it is": undefined,
    "drawn shorter": [1, 0, 0, 0.5],
    "drawn shorter, leaning": [0.9, 0.35, -0.2, 0.6],
    "only turned": [Math.cos(0.7), Math.sin(0.7), -Math.sin(0.7), Math.cos(0.7)],
  } as Record<string, [number, number, number, number] | undefined>))
    it(`${name}: hides what is in the drawing, no more and no less`, () => {
      const [a, b, c, e] = A ?? [1, 0, 0, 1], det = a * e - b * c, points = hole(A);
      expect(points.length).toBeGreaterThan(8);
      // (Taken back off the drawing, the hole's edge is the bar's own, to about a cell of the grid.)
      const off = points.map(([x, y]) => Math.abs(reach((e * x - c * y) / det, (a * y - b * x) / det) - R));
      expect(Math.max(...off)).toBeLessThan(1.25);
    });
});

describe("a cone cut short (`until`)", () => {
  it("ends on its way, as wide there as the whole one", () => {
    const cone = (until?: number): SolidBody => ({ ...none, fill: "#fff", shapes: [{ kind: "cone", from: at(0, 0), to: at(80, 0), r: [20, 10], ...(until !== undefined ? { until } : {}) }] });
    const box = (b: SolidBody) => {
      const pts = parsePath(drawSolid([b], 1, r3, frame())[0].d).flatMap((s) => [s.start, ...s.segments.map((q) => q[2])]), xs = pts.map((q) => q[0]);
      return { x0: Math.min(...xs), x1: Math.max(...xs), r: Math.max(...pts.filter((q) => q[0] > Math.max(...xs) - 16).map((q) => q[1])) };
    };
    const whole = box(cone()), half = box(cone(0.5));
    expect(box(cone(1))).toMatchObject({ x0: whole.x0, x1: whole.x1 });
    expect(Math.abs(whole.x1 - 90)).toBeLessThan(1);
    // Half way: the middle of the axis, and the middle radius.
    expect(Math.abs(half.x1 - 55)).toBeLessThan(1);
    expect(Math.abs(half.x0 - whole.x0)).toBeLessThan(0.5);
    expect(Math.abs(half.r - 15)).toBeLessThan(1);
  });
});
