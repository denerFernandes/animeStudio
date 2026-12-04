import { describe, expect, it } from "vitest";
import { type ToonDoc, compileRig, evaluatePose, makeTrack, renderCharacter, resolveChannel } from "../src";
import { stick } from "./fixtures";

// A switch part's `alt`: other drawings of its variants while another switch shows a given variant
// (a hand mirrored in the views it is seen from the other side). The variant itself does not change.
const doc = (alt: unknown): ToonDoc =>
  ({
    ...stick,
    art: { ...stick.art, plain: "<rect id='plain' width='1' height='1'/>", mirrored: "<rect id='mirrored' width='1' height='1'/>", other: "<rect id='other' width='1' height='1'/>" },
    parts: [
      ...stick.parts,
      { id: "view", type: "switch", bone: "root", variants: { side: "", front: "" }, default: "side" },
      { id: "hand", type: "switch", bone: "arm2", variants: { open: "plain", fist: "other" }, default: "open", alt },
    ],
  }) as ToonDoc;

const draw = (d: ToonDoc, set: Record<string, string> = {}) => {
  const rig = compileRig(d);
  const tracks = Object.entries(set).map(([ch, v]) => ({ channel: ch, ref: resolveChannel(rig, ch), track: makeTrack([{ t: 0, v }]) }));
  return JSON.stringify(renderCharacter(rig, evaluatePose(rig, { time: 0, tracks })));
};

describe("switch parts: alternate drawings (alt)", () => {
  const alt = [{ when: { part: "view", variant: ["front"] }, variants: { open: "mirrored" } }];
  it("draws the alternate art while the other switch shows the variant", () => {
    expect(draw(doc(alt))).toContain("plain");
    const front = draw(doc(alt), { "parts.view.variant": "front" });
    expect(front).toContain("mirrored");
    expect(front).not.toContain("plain");
  });
  it("keeps a variant the alternate does not draw", () => {
    const fist = draw(doc(alt), { "parts.view.variant": "front", "parts.hand.variant": "fist" });
    expect(fist).toContain("other");
    expect(fist).not.toContain("mirrored");
  });
  it("rejects unknown parts and variants", () => {
    expect(() => compileRig(doc([{ when: { part: "nope", variant: "front" }, variants: { open: "mirrored" } }]))).toThrow(/unknown part/);
    expect(() => compileRig(doc([{ when: { part: "view", variant: "front" }, variants: { wave: "mirrored" } }]))).toThrow(/not in variants/);
  });
});
