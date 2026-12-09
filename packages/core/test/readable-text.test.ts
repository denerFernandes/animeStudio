import { describe, expect, it } from "vitest";
import { type RenderNode, type SceneDoc, type ToonDoc, compileScene, evaluateScene, frameToSVG, multiply, readableText } from "../src";

// Lettering stays readable on a drawing that is mirrored: a vehicle driving the other way, a
// character facing left, a prop turned round with the hand that holds it. Each `<text>` is turned
// back about its own anchor, in the place the mirrored text would be.

const van: ToonDoc = {
  format: "toon",
  version: 1,
  name: "van",
  art: {
    body: "<rect x='-100' y='-80' width='200' height='80' fill='#ddd'/>"
      + "<text x=\"40\" y=\"-30\" text-anchor=\"start\" font-size=\"20\">MILK</text>"
      + "<text x=\"-50\" y=\"-60\" font-size=\"12\" transform=\"rotate(-10 -50 -60)\">fresh</text>"
      + "<text x=\"0\" y=\"-10\" text-anchor=\"middle\" font-size=\"10\">88</text>",
  },
  skeleton: [{ id: "root" }, { id: "body", parent: "root", from: [0, 0], to: [100, 0] }],
  parts: [{ id: "body", type: "rigid", bone: "body", art: "body" }],
  clips: { walk: { duration: 1, loop: true, tracks: { "bones.body.y": [[0, 0], [0.5, -2], [1, 0]] } } },
} as unknown as ToonDoc;

const doc = (flip: boolean, script: unknown[] = []): SceneDoc => ({
  format: "toon-scene", version: 1, width: 800, height: 400, fps: 30, duration: 4,
  characters: { van: "van" },
  actors: [{ id: "van", character: "van", x: 400, y: 300, flip }],
  props: [{ id: "paper", art: "<rect width='60' height='40' fill='#fff'/><text x=\"30\" y=\"24\" text-anchor=\"middle\" font-size=\"12\">NEWS</text>", x: 200, y: 200, flip }],
  script,
}) as unknown as SceneDoc;

/** Every markup node of a frame with the transform it is drawn through. */
function markups(nodes: RenderNode[], parent = [1, 0, 0, 1, 0, 0] as never): { key: string; markup: string; det: number }[] {
  return nodes.flatMap((n) => {
    if (n.kind === "path") return [];
    const m = n.transform ? multiply(parent, n.transform) : parent;
    if (n.kind === "group") return markups(n.children, m as never);
    return [{ key: n.key, markup: n.markup, det: m[0] * m[3] - m[1] * m[2] }];
  });
}
const frame = (d: SceneDoc, t = 0.5) => evaluateScene(compileScene(d, { characters: { van } }), t);
const texts = (markup: string) => [...markup.matchAll(/<text\b[^>]*>/g)].map((m) => m[0]);

describe("lettering on a mirrored drawing", () => {
  it("is left alone on a drawing that is not mirrored", () => {
    const body = markups(frame(doc(false)).nodes).find((n) => n.key === "van-body")!;
    expect(body.det).toBeGreaterThan(0);
    expect(body.markup).toBe(van.art!.body);
    expect(frameToSVG(frame(doc(false)))).not.toContain("scale(-1 1)");
  });

  it("is turned back about its own anchor on a flipped actor: the same place, the same lean, readable", () => {
    const body = markups(frame(doc(true)).nodes).find((n) => n.key === "van-body")!;
    expect(body.det).toBeLessThan(0);
    const [milk, fresh, route] = texts(body.markup);
    // Started at x 40 and ran right: mirrored it runs left of where 40 lands, so it now ends there.
    expect(milk).toContain('transform="translate(80 0) scale(-1 1)"');
    expect(milk).toContain('text-anchor="end"');
    // Its own transform is kept outside the turn (the mirrored drawing leans the other way, as the
    // rest of it does), and a text with no anchor starts at its x.
    expect(fresh).toContain('transform="rotate(-10 -50 -60) translate(-100 0) scale(-1 1)"');
    expect(fresh).toContain('text-anchor="end"');
    // Centred text stays centred.
    expect(route).toContain('transform="translate(0 0) scale(-1 1)"');
    expect(route).toContain('text-anchor="middle"');
    // The rest of the drawing is untouched.
    expect(body.markup).toContain("<rect x='-100' y='-80' width='200' height='80' fill='#ddd'/>");
  });

  it("follows a turn made by an action (a walk the other way), and a flipped prop", () => {
    const d = doc(false, [{ at: 1, actor: "van", action: "walkTo", x: 100, duration: 2 }]);
    const body = (t: number) => markups(frame(d, t).nodes).find((n) => n.key === "van-body")!;
    expect(texts(body(0.5).markup)[0]).not.toContain("scale(-1 1)");
    expect(body(2).det).toBeLessThan(0);
    expect(texts(body(2).markup)[0]).toContain("scale(-1 1)");
    const paper = markups(frame(doc(true)).nodes).find((n) => n.key === "prop-paper")!;
    expect(paper.det).toBeLessThan(0);
    expect(texts(paper.markup)[0]).toContain('transform="translate(60 0) scale(-1 1)"');
    expect(markups(frame(doc(false)).nodes).find((n) => n.key === "prop-paper")!.markup).not.toContain("scale(-1 1)");
  });

  it("readableText: anchors in a style, text kept mirrored on request, nothing else touched", () => {
    expect(readableText('<text x="10" style="text-anchor: end; fill: red">a</text>')).toBe('<text x="10" style="text-anchor: start; fill: red" transform="translate(20 0) scale(-1 1)">a</text>');
    expect(readableText('<text x="10" data-mirror="keep">a</text>')).toBe('<text x="10" data-mirror="keep">a</text>');
    expect(readableText("<g><path d='M0 0'/></g>")).toBe("<g><path d='M0 0'/></g>");
    expect(readableText("<text>a</text><text x='5.5' text-anchor='middle'>b</text>")).toBe('<text text-anchor="end" transform="translate(0 0) scale(-1 1)">a</text><text x=\'5.5\' text-anchor=\'middle\' transform="translate(11 0) scale(-1 1)">b</text>');
  });
});
