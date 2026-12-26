import { describe, expect, it } from "vitest";
import { type CompiledRig3d, type Rig3dFrame, type SolidBody, contours, drawSolid, fieldStroke, parsePath } from "../src";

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

  it("`joinAt` with `to`: a limb in front of its drawing is outlined from the joint down, its round top open", () => {
    const belly: SolidBody = { blend: 0, strokeWidth: 0, join: ["skin"], shapes: [{ kind: "box", at: { bone: 0, t: 0, at: [0, 0, -30] }, size: [60, 80, 5], round: 0 }] };
    const at = { bone: 0, t: 0, at: [0, 0, 0] as [number, number, number] }, to = { bone: 0, t: 1, at: [0, 0, 0] as [number, number, number] };
    const ys = (extra: Partial<SolidBody>) => lines([belly, { ...upper(["skin"]), ...extra }], arm()).flatMap((p) => points(p.d)).map((q) => q[1]);
    // Without it nothing is drawn within r, however far in front the limb is.
    expect(Math.min(...ys({ joinAt: { at, r: 12 } }))).toBeGreaterThan(8);
    const top = Math.min(...ys({ joinAt: { at, r: 12, to } }));
    expect(top).toBeGreaterThan(-2.5);
    expect(top).toBeLessThan(2.5);
    // Level with the drawing past the joint, they are still one there.
    const level: SolidBody = { ...belly, shapes: [{ kind: "box", at: { bone: 0, t: 0, at: [0, 0, 0] }, size: [60, 80, 5], round: 0 }] };
    expect(Math.min(...lines([level, { ...upper(["skin"]), joinAt: { at, r: 12, to } }], arm()).flatMap((p) => points(p.d)).map((q) => q[1]))).toBeGreaterThan(8);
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
    // (To the elbow, 40, and a few points on under the outline it comes from.)
    expect(Math.max(...ys)).toBeLessThan(43);
    // Bent a little at the elbow, nothing over anything: there is none.
    expect(lines([upper(["skin"]), lower(["skin"])], arm((30 * Math.PI) / 180))).toHaveLength(1);
  });
});

describe("a body going on from a drawing (`seamless`, `hem`, `end`)", () => {
  type P3 = [number, number, number];
  // The drawing: 60 wide, from y −40 to 40, its front at z = 5; a limb of radius 6 down its middle.
  const drawing = (extra: Partial<SolidBody> = {}): SolidBody => ({ blend: 0, strokeWidth: 0, ...extra, shapes: [{ kind: "box", at: { bone: 0, t: 0, at: [0, 0, 0] }, size: [30, 40, 5], round: 0 }] });
  const limb = (from: number, to: number, z: number, extra: Partial<SolidBody> = {}): SolidBody => ({ ...paint, seamless: true, ...extra, shapes: [{ kind: "cone", from: { bone: 0, t: 0, at: [0, from, z] }, to: { bone: 0, t: 0, at: [0, to, z] }, r: [6, 6] }] });
  const at = (y: number) => ({ bone: 0, t: 0, at: [0, y, 0] as P3 });
  const ys = (d: { d: string }[]) => d.flatMap((p) => points(p.d)).map((q) => q[1]);
  const fillYs = (bodies: SolidBody[]) => ys(drawSolid(bodies, 2, arm().r3, arm().frame).filter((p) => p.attrs.fill !== "none"));

  it("has no line over the drawing it is level with, and keeps it where it passes in front", () => {
    expect(lines([drawing(), limb(-10, 10, 2)], arm())).toHaveLength(0);
    const front = ys(lines([drawing(), limb(-10, 10, 25)], arm()));
    expect(Math.min(...front)).toBeLessThan(-14);
    expect(Math.max(...front)).toBeGreaterThan(14);
  });

  it("goes under the drawing above its `hem` (a shirt over trousers), unless well in front of it, and then with its line", () => {
    const hem = at(0);
    // Level: cloth coming up under the shirt — cut at the hem, no line of its own along it.
    expect(Math.min(...fillYs([drawing(), limb(-20, 60, 4)]))).toBeLessThan(-20);
    expect(Math.min(...fillYs([drawing(), limb(-20, 60, 4, { hem })]))).toBeGreaterThan(-1);
    expect(Math.min(...ys(lines([drawing(), limb(-20, 60, 4, { hem })], arm())))).toBeGreaterThan(30);
    // A thigh raised over the belly.
    const raised = [drawing(), limb(-20, 60, 25, { hem })];
    expect(Math.min(...fillYs(raised))).toBeLessThan(-24);
    expect(Math.min(...ys(lines(raised, arm())))).toBeLessThan(-24);
  });

  it("an occluder is cut flat at its `end`: a body behind it shows past there, one going on from it from a little before", () => {
    const behind = (extra: Partial<SolidBody>, o: Partial<SolidBody> = {}) => Math.min(...fillYs([drawing(o), limb(-30, 60, -20, extra)]));
    expect(behind({ seamless: false })).toBeGreaterThan(38);
    const cut = behind({ seamless: false }, { end: at(20) });
    expect(cut).toBeGreaterThan(17);
    expect(cut).toBeLessThan(23);
    const lapped = behind({}, { end: at(20) });
    expect(lapped).toBeGreaterThan(7);
    expect(lapped).toBeLessThan(13);
    // Its line starts where the drawing ends: no gap below it, none drawn over it.
    const top = Math.min(...ys(lines([drawing({ end: at(20) }), limb(-30, 60, -20)], arm())));
    expect(top).toBeGreaterThan(17);
    expect(top).toBeLessThan(23);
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

describe("lines between two bodies", () => {
  type P3 = [number, number, number];
  // Two legs down the picture, 8 apart; of radius 8 they run into each other.
  const leg = (x: number, z = 0, extra: Partial<SolidBody> = {}): SolidBody => ({ ...paint, join: ["cloth"], ...extra, shapes: [{ kind: "cone", from: { bone: 0, t: 0, at: [x, 0, z] as P3 }, to: { bone: 0, t: 1, at: [x, 0, z] as P3 }, r: [8, 8] }] });
  const between = (ls: { d: string }[]) => ls.flatMap((p) => points(p.d)).filter(([x, y]) => Math.abs(x) < 2 && y > 4 && y < 36);

  it("`crease`: two bodies of a piece pressed together are parted by one line, however they are listed", () => {
    expect(between(lines([leg(-4), leg(4)], arm()))).toHaveLength(0);
    // (On both: one alone has none.)
    expect(between(lines([leg(-4, 0, { crease: 40 }), leg(4)], arm()))).toHaveLength(0);
    for (const x of [-4, 4]) {
      const parted = lines([leg(x, 0, { crease: 40 }), leg(-x, 0, { crease: 40 })], arm());
      // The outline round both and the line between them.
      expect(parted).toHaveLength(2);
      const ys = between(parted).map((q) => q[1]);
      expect(Math.min(...ys)).toBeLessThan(8);
      expect(Math.max(...ys)).toBeGreaterThan(32);
      expect(Math.max(...between(parted).map((q) => Math.abs(q[0])))).toBeLessThan(1);
    }
    // Surfaces that hardly turn away from each other have none.
    expect(between(lines([leg(-4, 0, { crease: 80 }), leg(4, 0, { crease: 80 })], arm()))).toHaveLength(0);
  });

  it("two outlines sharing a border run along the same line there", () => {
    // A sleeve on an arm, of two materials: the arm's own end is under it, the border the sleeve's hem.
    const hem = (d: string) => points(d).filter(([x, y]) => Math.abs(x) < 8 && y > 40 && y < 70);
    const wide = (b: SolidBody, r: number) => ({ ...b, shapes: [{ ...b.shapes[0], r: [r, r] }] }) as SolidBody;
    const [sleeve, bare] = lines([wide(upper(["top"]), 17), wide(lower(["skin"]), 15)], arm(0.3));
    expect(hem(sleeve.d).length).toBeGreaterThan(3);
    const apart = hem(sleeve.d).map(([x, y]) => nearest(bare.d, x, y));
    expect(Math.max(...apart)).toBeLessThan(0.7);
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
    // (A number: how many points one counts for.)
    expect(fieldStroke(val, g, (x) => x > 0, (x, y) => (core(x, y) ? 40 : 0), 40)).not.toBe("");
  });

  it("carries a stretch on past its ends where `lap` holds, a few points and no more", () => {
    const right = points(fieldStroke(val, g, (x) => x > 0)), least = (p: number[][]) => Math.min(...p.map((q) => q[0]));
    const on = points(fieldStroke(val, g, (x) => x > 0, undefined, 1, 3, undefined, () => true));
    expect(least(on)).toBeLessThan(least(right) - 2);
    expect(least(on)).toBeGreaterThan(-9);
    // (At the top end only: the other one stays where it was.)
    const top = points(fieldStroke(val, g, (x) => x > 0, undefined, 1, 3, undefined, (_, y) => y < 0));
    expect(least(top.filter((p) => p[1] < 0))).toBeLessThan(least(right) - 2);
    expect(least(top.filter((p) => p[1] > 0))).toBeCloseTo(least(right.filter((p) => p[1] > 0)), 5);
  });

  it("leaves out specks, and crosses between two cells where it is told", () => {
    const speck = val.map((_, c) => (c === 10 * g.w + 10 ? -0.1 : 1));
    expect(fieldStroke(speck, g, (x) => x > -99)).toBe("");
    expect(fieldStroke(speck, g, (x) => x > -99, undefined, 1, 0)).not.toBe("");
    // The crossing on the disc's right side, on its middle row (10), from column 14 to 15.
    const right = (cross?: (from: number, to: number) => number | undefined) => contours(val, g.w, g.h, cross)[0].filter(([i, j]) => j === 10 && i > 10).map(([i]) => i);
    expect(right()).toEqual([15]);
    expect(right((from, to) => (from === 10 * g.w + 14 && to === from + 1 ? 0.25 : undefined))).toEqual([14.25]);
  });
});
