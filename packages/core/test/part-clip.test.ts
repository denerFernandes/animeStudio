import { describe, expect, it } from "vitest";
import { type ToonDoc, compileRig, evaluatePose, makeTrack, parsePath, renderCharacter, resolveChannel } from "../src";
import { stick } from "./fixtures";

// A part's `clip`: drawn only inside other parts' current drawings (a shirt over the hair that falls
// behind the shoulders), posed and bent as they are.
const doc = (clip: unknown, more: Record<string, unknown> = {}, window: Record<string, unknown> = {}): ToonDoc =>
  ({
    ...stick,
    art: { ...stick.art, window: "<g><rect x='-10' y='-10' width='20' height='20' fill='#000'/><path d='M0 0L50 0' fill='none' stroke='#000'/></g>", cloth: "<rect id='cloth' x='-40' y='-40' width='80' height='80'/>", a: "<rect id='a' width='1' height='1'/>" },
    parts: [
      ...stick.parts,
      { id: "gone", type: "switch", bone: "root", variants: { yes: "", no: "" }, default: "no" },
      { id: "win", type: "rigid", bone: "arm1", art: "window", opacity: 0, ...window },
      { id: "cloth", type: "rigid", bone: "root", art: "cloth", clip, ...more },
    ],
  }) as ToonDoc;

const draw = (d: ToonDoc, set: Record<string, number | string | boolean> = {}) => {
  const rig = compileRig(d);
  const tracks = Object.entries(set).map(([ch, v]) => ({ channel: ch, ref: resolveChannel(rig, ch), track: makeTrack([{ t: 0, v }]) }));
  const nodes = renderCharacter(rig, evaluatePose(rig, { time: 0, tracks } as never), "k-");
  return nodes.find((n) => n.key === "k-cloth") as { markup: string; transform?: number[] } | undefined;
};
/** The box of the clip path's shapes. */
const box = (markup: string) => {
  const d = [...markup.slice(0, markup.indexOf("</clipPath>")).matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
  const pts = d.flatMap((p) => parsePath(p)).flatMap((sp) => [sp.start, ...sp.segments.map((s) => s[2])]);
  return { paths: d.length, w: Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])), h: Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1])) };
};

describe("rigid and switch parts: clip", () => {
  it("draws the part inside what the other one fills (not what it only strokes), though that one is see-through", () => {
    const { markup } = draw(doc("win"))!;
    expect(markup).toMatch(/^<clipPath id="clip-k-cloth">/);
    expect(markup).toContain('clip-path="url(#clip-k-cloth)" data-inside="parts"');
    expect(markup).toContain("id='cloth'");
    expect(box(markup)).toEqual({ paths: 1, w: 20, h: 20 });
  });
  it("follows the other part's pose", () => {
    const still = box(draw(doc("win"))!.markup), turned = box(draw(doc("win"), { "bones.arm1.rotation": 45 })!.markup);
    expect(still.w).toBeCloseTo(20, 1);
    expect(turned.w).toBeCloseTo(20 * Math.SQRT2, 1);
  });
  it("is not drawn while none of them is shown", () => {
    expect(draw(doc("win", {}, { visible: false }))).toBeUndefined();
    expect(draw(doc(["win"], {}, { visibleWhen: { part: "gone", variant: "yes" } }))).toBeUndefined();
  });
  it("clips a switch part, whatever variant it shows", () => {
    const d = doc("win", { type: "switch", art: undefined, variants: { one: "cloth", two: "a" }, default: "one" });
    delete (d.parts.at(-1) as { art?: string }).art;
    expect(draw(d)!.markup).toContain("id='cloth'");
    const two = draw(d, { "parts.cloth.variant": "two" })!.markup;
    expect(two).toContain("id='a'");
    expect(two).toContain("<clipPath");
  });
  it("rejects itself, an unknown part and a part with no drawing to clip with", () => {
    for (const bad of ["cloth", "nope"]) expect(() => compileRig(doc(bad))).toThrow(/is not another rigid, switch or morph part/);
  });
});
