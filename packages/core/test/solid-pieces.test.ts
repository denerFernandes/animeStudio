import { describe, expect, it } from "vitest";
import { type CompiledRig3d, type Rig3dFrame, type SolidBody, drawSolid, fieldStroke, parsePath } from "../src";

// Solid bodies of one material: outlined together as one piece (`join`), a line inside it only where
// one folds over another; and outlines left open where another drawing goes on from a body (`open`).

/** Two bones end to end down the picture (y down), the second posed by a turn in the picture plane about its joint. */
function arm(turn = 0, nearer = 0): { r3: CompiledRig3d; frame: Rig3dFrame } {
  const c = Math.cos(turn), s = Math.sin(turn);
  const r3 = { byIndex: new Map([[0, 0], [1, 1]]), bones: [{ index: 0, from: [0, 0, 0], to: [0, 40, 0] }, { index: 1, from: [0, 40, 0], to: [0, 80, 0] }] };
  const frame = { yaw: 0, pitch: 0, off: [0, 0], pos: [[0, 0, 0], [0, 40, nearer]], rot: [[1, 0, 0, 0, 1, 0, 0, 0, 1], [c, -s, 0, s, c, 0, 0, 0, 1]] };
  return { r3: r3 as unknown as CompiledRig3d, frame: frame as unknown as Rig3dFrame };
}
const paint = { fill: "#eec", stroke: "#111", strokeWidth: 2.4, blend: 0 };
const upper = (join?: string[]): SolidBody => ({ ...paint, ...(join ? { join } : {}), shapes: [{ kind: "cone", from: { bone: 0, t: 0, at: [0, 0, 0] }, to: { bone: 0, t: 1, at: [0, 0, 0] }, r: [6, 6] }] });
const lower = (join?: string[], extra: Partial<SolidBody> = {}): SolidBody => ({ ...paint, ...(join ? { join } : {}), ...extra, shapes: [{ kind: "cone", from: { bone: 1, t: 0, at: [0, 0, 0] }, to: { bone: 1, t: 1, at: [0, 0, 0] }, r: [6, 6] }] });
const lines = (bodies: SolidBody[], pose: ReturnType<typeof arm>, at2d?: Parameters<typeof drawSolid>[4]) => drawSolid(bodies, 2, pose.r3, pose.frame, at2d).filter((p) => p.attrs.fill === "none");
/** Points along a path: each curve sampled (the outlines are fitted with long curves). */
const points = (d: string) =>
  parsePath(d).flatMap((sp) => {
    const out = [sp.start];
    let p0 = sp.start;
    for (const [c1, c2, p1] of sp.segments) {
      for (let k = 1; k <= 48; k++) {
        const t = k / 48, u = 1 - t;
        out.push([0, 1].map((i) => u * u * u * p0[i] + 3 * u * u * t * c1[i] + 3 * u * t * t * c2[i] + t * t * t * p1[i]) as [number, number]);
      }
      p0 = p1;
    }
    return out;
  });
const nearest = (d: string, x: number, y: number) => Math.min(...points(d).map((p) => Math.hypot(p[0] - x, p[1] - y)));

describe("solid pieces (bodies sharing a join tag and an ink)", () => {
  it("outlines two bodies of one material once: a single closed line round both, none where they meet", () => {
    const one = lines([upper(["skin"]), lower(["skin"])], arm());
    expect(one).toHaveLength(1);
    expect(parsePath(one[0].d)).toHaveLength(1);
    // (The elbow they share, at [0, 40], is inside the piece: no line crosses it.)
    expect(nearest(one[0].d, 0, 40)).toBeGreaterThan(4);
    // Of two materials, each keeps its own outline.
    expect(lines([upper(["skin"]), lower(["top"])], arm())).toHaveLength(2);
    expect(lines([upper(), lower()], arm())).toHaveLength(2);
  });

  it("`joinAt`: flows into a drawing of its material near a point only, and keeps its line over it further on", () => {
    // An arm sunk half way into a belly standing for a drawing of the same material: no line at all…
    const belly: SolidBody = { blend: 0, strokeWidth: 0, join: ["skin"], shapes: [{ kind: "box", at: { bone: 0, t: 0, at: [0, 40, 0] }, size: [60, 80, 5], round: 0 }] };
    const at = { bone: 0, t: 0, at: [0, 0, 0] as [number, number, number] };
    const ys = (extra: Partial<SolidBody>) => lines([belly, { ...upper(["skin"]), ...extra }], arm()).flatMap((p) => points(p.d)).map((q) => q[1]);
    expect(ys({})).toEqual([]);
    // … and with a shoulder 20 wide, its line from there on.
    const cut = ys({ joinAt: { at, r: 20 } });
    expect(cut.length).toBeGreaterThan(0);
    expect(Math.min(...cut)).toBeGreaterThan(14);
    expect(Math.max(...cut)).toBeGreaterThan(38);
  });

  it("paints the piece whole under its bodies when they share a fill", () => {
    const fills = drawSolid([upper(["skin"]), lower(["skin"])], 2, arm().r3, arm().frame).filter((p) => p.attrs.fill !== "none");
    // The whole piece first, then each body.
    expect(fills).toHaveLength(3);
    expect(fills.every((p) => p.attrs.fill === "#eec")).toBe(true);
  });

  it("draws a line where one body folds over another: the forearm brought back over the upper arm", () => {
    // Folded back by 150°, a little nearer: the forearm lies across the upper arm.
    const folded = lines([upper(["skin"]), lower(["skin"])], arm((150 * Math.PI) / 180, 8));
    expect(folded.length).toBeGreaterThanOrEqual(2);
    // The fold's line runs inside the piece, along the forearm's edge over the upper arm: longer
    // than the arm is wide, between the shoulder and the elbow.
    const fold = points(folded.slice(1).map((p) => p.d).join(" "));
    const ys = fold.map((q) => q[1]);
    expect(Math.hypot(fold[0][0] - fold.at(-1)![0], fold[0][1] - fold.at(-1)![1])).toBeGreaterThan(12);
    expect(Math.min(...ys)).toBeGreaterThan(0);
    expect(Math.max(...ys)).toBeLessThan(40);
    // Bent a little at the elbow, nothing over anything: there is none.
    expect(lines([upper(["skin"]), lower(["skin"])], arm((30 * Math.PI) / 180))).toHaveLength(1);
  });
});

describe("solid open ends", () => {
  // The forearm's round end (its tip at [0, 86]) with a hand going on from it.
  const tip = { bone: 1, t: 1.15, at: [0, 0, 0] as [number, number, number] };

  it("leaves the outline open within r of the point, and closed elsewhere", () => {
    const closed = lines([lower()], arm())[0].d, open = lines([lower(undefined, { open: [{ at: tip, r: 5 }] })], arm())[0].d;
    expect(nearest(closed, 0, 86)).toBeLessThan(1.5);
    expect(nearest(open, 0, 86)).toBeGreaterThan(3.5);
    // The sides and the other end keep their line.
    for (const [x, y] of [[6, 60], [-6, 60], [0, 34]]) expect(nearest(open, x, y)).toBeLessThan(1.5);
    // One line, no longer a closed loop.
    expect(open).not.toMatch(/Z\s*$/);
  });

  it("opens inside a piece too (the forearm of an arm of two bodies)", () => {
    const d = lines([upper(["skin"]), lower(["skin"], { open: [{ at: tip, r: 5 }] })], arm())[0].d;
    expect(nearest(d, 0, 86)).toBeGreaterThan(3.5);
    expect(nearest(d, 0, -6)).toBeLessThan(1.5);
  });

  it("follows a point of a 2D bone's drawing (`on`): the opening turns with a hand bent at the wrist", () => {
    const body = lower(undefined, { open: [{ at: tip, r: 5, on: { bone: 7, at: [0, 0] } }] });
    // The heel of the hand off to one side of the end: the line opens there, and closes across the tip's other side.
    const d = lines([body], arm(), (bone, at) => (bone === 7 ? [at[0] + 5, at[1] + 83] : [0, 0]))[0].d;
    expect(nearest(d, 4.6, 84.6)).toBeGreaterThan(3);
    expect(nearest(d, -4.6, 84.6)).toBeLessThan(1.5);
    // Without a 2D pose (no `at2d`), the point itself is the centre.
    expect(nearest(lines([body], arm())[0].d, 0, 86)).toBeGreaterThan(3.5);
  });

  it("keeps the line where the body passes far in front of the point (the elbow over its own wrist)", () => {
    // The opening's point 40 units behind the body's surface: not this end.
    const far = lower(undefined, { open: [{ at: { bone: 1, t: 1.15, at: [0, 0, -40] }, r: 5 }] });
    expect(nearest(lines([far], arm())[0].d, 0, 86)).toBeLessThan(1.5);
  });
});

describe("fieldStroke", () => {
  // A disc of radius 10 on a grid of step 2.
  const g = { x0: -20, y0: -20, step: 2, w: 21, h: 21 };
  const val = Float32Array.from({ length: g.w * g.h }, (_, c) => Math.hypot(g.x0 + (c % g.w) * 2, g.y0 + Math.floor(c / g.w) * 2) - 10);

  it("draws only the kept stretches", () => {
    const all = fieldStroke(val, g, () => true), right = fieldStroke(val, g, (x) => x > 0);
    expect(points(all).length).toBeGreaterThan(points(right).length);
    expect(Math.min(...points(right).map((p) => p[0]))).toBeGreaterThan(-2.5);
  });

  it("draws a stretch only with `min` points of its core: a line along an edge, not a crease", () => {
    // The whole right half kept; its core the few points near the x axis.
    const core = (x: number, y: number) => x > 0 && Math.abs(y) < 3;
    expect(fieldStroke(val, g, (x) => x > 0, core, 1)).not.toBe("");
    expect(fieldStroke(val, g, (x) => x > 0, core, 40)).toBe("");
    // With enough core points the stretch is drawn as far as it is kept, not only its core.
    const d = fieldStroke(val, g, (x) => x > 0, core, 1);
    expect(Math.max(...points(d).map((p) => Math.abs(p[1])))).toBeGreaterThan(6);
  });
});
