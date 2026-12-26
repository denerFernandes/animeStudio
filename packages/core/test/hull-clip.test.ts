import { describe, expect, it } from "vitest";
import { compileRig, evaluatePose, makeTrack, parsePath, renderCharacter, resolveChannel } from "../src";
import { shapeOver } from "../src/over";

// A hull's `clip`: drawn only over what a solid behind it shows in the hull's own colour (the skin
// over a wrist, never over the sleeve or the body in front of that forearm).
const doc = (hull: Record<string, unknown> = {}, parts: unknown[] = []) => ({
  format: "toon", version: 1, name: "patch",
  skeleton: [{ id: "root" }, { id: "body", parent: "root", from: [0, -100], to: [0, -180] }],
  parts: [
    // A bar of "skin", 80 wide and 40 high round (0, -140), outlined.
    { id: "arm", type: "solid", step: 1, bodies: [{ fill: "#f00", stroke: "#000", strokeWidth: 4, shapes: [{ from: { bone: "body", at: [0, -40, 0] }, ellipsoid: [40, 20, 20] }] }] },
    ...parts,
    { id: "patch", type: "hull", fill: "#f00", points: [{ bone: "body", at: [20, -140], r: 10 }, { bone: "body", at: [60, -140], r: 10 }], ...hull },
  ],
  controls: { view: { type: "pose", poses: { front: {} } } },
  rig3d: { bones: { body: { from: [0, -100, 0], to: [0, -180, 0] } }, views: { front: 0 }, chains: [], foreshorten: ["body"] },
});
const patch = (d: unknown, only?: (id: string) => boolean, set: Record<string, number> = {}) => {
  const rig = compileRig(d as never);
  const tracks = Object.entries(set).map(([ch, v]) => ({ channel: ch, ref: resolveChannel(rig, ch), track: makeTrack([{ t: 0, v }]) }));
  const node = renderCharacter(rig, evaluatePose(rig, { time: 0, controls: { view: "front" }, tracks } as never), "", only).find((n) => n.key === "patch") as { kind: string; d: string } | undefined;
  if (!node) return undefined;
  expect(node.kind).toBe("path");
  return span(node.d);
};
/** The box of a path. */
const span = (d: string) => {
  const p = parsePath(d).flatMap((sp) => [sp.start, ...sp.segments.map((s) => s[2])]);
  return { x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), y1: Math.max(...p.map((q) => q[1])) };
};

/** (Traced on a grid: within a unit.) */
const at = (got: number, want: number) => expect(Math.abs(got - want), `${got} for ${want}`).toBeLessThan(1);

describe("a hull's clip", () => {
  it("ends at the line round the solid's fill, a path as any other", () => {
    at(patch(doc())!.x1, 70);
    const kept = patch(doc({ clip: "arm" }))!;
    at(kept.x0, 10);
    // (The bar ends at 40, its line half as wide inside it.)
    expect(kept.x1).toBeGreaterThan(36);
    expect(kept.x1).toBeLessThan(39);
  });
  it("is hidden by what is painted between the two, but for what it covers and what is seen through", () => {
    const box = (more: Record<string, unknown> = {}, fill = "#00f") => [{ id: "shirt", type: "rigid", bone: "body", art: `<rect x='-60' y='-200' width='80' height='120' fill='${fill}'/>`, ...more }];
    at(patch(doc({ clip: "arm" }, box()))!.x0, 20);
    at(patch(doc({ clip: "arm", covers: ["shirt"] }, box()))!.x0, 10);
    at(patch(doc({ clip: "arm" }, box({ opacity: 0.4 })))!.x0, 10);
    // (More of its own colour hides nothing: there it is drawn too.)
    at(patch(doc({ clip: "arm" }, box({}, "#f00")))!.x0, 10);
    expect(patch(doc({ clip: "arm" }, [{ id: "wall", type: "rigid", bone: "body", art: "<rect x='-90' y='-200' width='200' height='120' fill='#00f'/>" }]))).toBeUndefined();
  });
  it("is hidden by what a drawing shows, not by what it clips or keeps in its defs", () => {
    const stripes = "<g><defs><rect id='r' x='-60' y='-200' width='200' height='120' fill='#00f'/></defs><clipPath id='c'><rect x='-60' y='-200' width='80' height='120'/></clipPath><rect x='-60' y='-200' width='80' height='120' fill='#00f'/><path clip-path='url(#c)' d='M-60 -140H140' stroke='#0f0' stroke-width='60'/></g>";
    at(patch(doc({ clip: "arm" }, [{ id: "shirt", type: "rigid", bone: "body", art: stripes }]))!.x0, 20);
  });
  it("is not drawn over a solid that shows nothing of its colour, and whole when that solid is not drawn", () => {
    expect(patch(doc({ clip: "arm", fill: "#0f0" }))).toBeUndefined();
    at(patch(doc({ clip: "arm" }), (id) => id === "patch")!.x1, 70);
  });
  it("rejects a clip that is not a solid part and an unknown part it covers", () => {
    for (const bad of ["patch", "nope"]) expect(() => compileRig(doc({ clip: bad }) as never)).toThrow(/is not a solid part/);
    expect(() => compileRig(doc({ clip: "arm", covers: ["nope"] }) as never)).toThrow(/covers: unknown part "nope"/);
  });
});

describe("shapeOver", () => {
  const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`, shape = box(0, 0, 40, 40);
  const fill = (d: string, own = true) => ({ path: parsePath(d), fill: own ? ("own" as const) : ("other" as const), line: 0 });
  it("follows the paint order: a colour painted again over what hid it shows", () => {
    const [skin, cloth, hand] = [fill(box(-10, -10, 60, 60)), fill(box(-10, -10, 60, 30), false), fill(box(-10, -10, 60, 20))];
    expect(span(shapeOver(shape, [skin, cloth])).y0).toBeCloseTo(20, 0);
    expect(span(shapeOver(shape, [skin, cloth, hand])).y0).toBeCloseTo(0, 0);
    expect(shapeOver(shape, [cloth])).toBe("");
    expect(shapeOver(shape, [])).toBe("");
  });
  it("keeps off a line its whole width", () => {
    const line = { path: parsePath("M-10 30H50"), line: 6 };
    const parts = shapeOver(shape, [fill(box(-10, -10, 60, 60)), line]).split(/(?=M)/).map((d) => span(d)).sort((a, b) => a.y0 - b.y0);
    expect(parts).toHaveLength(2);
    expect(parts[0].y1).toBeCloseTo(27, 0);
    expect(parts[1].y0).toBeCloseTo(33, 0);
  });
});
