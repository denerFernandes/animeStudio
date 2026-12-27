import { describe, expect, it } from "vitest";
import { type ToonDoc, compileScene, evaluateScene, frameToSVG, validateToon } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter, cartoonInfo } from "../src";

const base: CartoonLook = {
  name: "Rider", build: "woman", female: true, skin: "#e8e0d6", hair: "ponytail", hairColor: "#1c1a2e",
  top: "jacket", topColor: "#2a2a30", top2: "#2b8a3e", bottom: "pants", bottomColor: "#22222a", shoes: "sneakers", hat: "cap",
};
const PACK = "#7a4a2a", TRIM = "#c03030", EMBLEM = "#e8d070";

/** The character drawn at rest in one view, as SVG. */
function draw(doc: ToonDoc, view: string, clip?: string): string {
  const s = {
    format: "toon-scene", version: 1, width: 600, height: 700, fps: 24, duration: 2,
    characters: { a: "a.toon.json" },
    actors: [{ id: "a", character: "a", x: 300, y: 650 }],
    script: [
      { at: 0, actor: "a", action: "play", clip: "idle", loop: true, layer: -1 },
      ...(clip ? [{ at: 0, actor: "a", action: "play", clip, loop: true }] : []),
      { at: 0, actor: "a", action: "pose", control: "view", value: view, duration: 0 },
    ],
  };
  return frameToSVG(evaluateScene(compileScene(s as never, { characters: { a: doc } }), 0.4));
}
const has = (svg: string, colour: string) => svg.toLowerCase().includes(`fill="${colour}"`);

describe("backpack", () => {
  for (const shape of ["pack", "box", "coffin"] as const) {
    it(`${shape}: validates, adds its palette and solids, reads in every view`, () => {
      const look = { ...base, backpack: { shape, color: PACK, trim: TRIM, emblem: EMBLEM } };
      const doc = cartoonCharacter(look);
      expect(validateToon(doc).ok).toBe(true);
      expect(doc.palette).toMatchObject({ pack: PACK, packTrim: TRIM, packEmblem: EMBLEM });
      const ids = (doc.parts as { id: string; visibleWhen?: { part: string; variant: string[] } }[]).map((p) => p.id);
      // Under the body from the front and the sides, over it from behind; the straps always.
      expect(ids.indexOf("backpack")).toBeLessThan(ids.indexOf("shadow"));
      expect(ids.indexOf("backpackBack")).toBeGreaterThan(ids.indexOf("legs"));
      expect(ids.indexOf("backpackBack")).toBeLessThan(ids.indexOf("armsB"));
      expect(ids).toContain("backpackStraps");
      for (const view of ["front", "half", "profile", "side", "away", "back"]) {
        const svg = draw(doc, view);
        // The bag's colour (or its shade) shows from every side the box peeks out of.
        // (A small pack hides behind the body from straight in front.)
        if (view !== "front" || shape !== "pack") expect(has(svg, PACK), `${shape} ${view}: the bag`).toBe(true);
        // The straps over the shoulders and the chest from the front.
        if (["front", "half", "profile"].includes(view)) expect(has(svg, TRIM), `${shape} ${view}: the straps`).toBe(true);
        // The emblem on the back face, seen from behind (the coffin's cross, the box's plate).
        if (shape !== "pack" && view !== "side") expect(has(svg, EMBLEM), `${shape} ${view}: the emblem`).toBe(["away", "back"].includes(view));
        else if (["away", "back"].includes(view)) expect(has(svg, EMBLEM), `pack ${view}: the pocket`).toBe(true);
      }
      // Mid-walk it still draws (it follows the torso).
      expect(has(draw(doc, "profile", "walk"), PACK)).toBe(true);
    });
  }

  it("sticks out behind in profile; the director's depth is the body's (as a cape's)", () => {
    // (The natural figure with short hair: a big cartoon head, or a ponytail, reaches as far back as a small pack.)
    const style = { style: "modern" } as const, short: CartoonLook = { ...base, hair: "buzz" };
    const plain = cartoonCharacter(short, style);
    const info0 = cartoonInfo(plain, short, style);
    for (const shape of ["pack", "box", "coffin"] as const) {
      const look = { ...short, backpack: { shape, color: PACK } };
      const info = cartoonInfo(cartoonCharacter(look, style), look, style);
      // (A small pack a little, the boxes clearly.)
      expect(info.extent.back, shape).toBeGreaterThan(info0.extent.back + (shape === "pack" ? 2 : 8));
      expect(info.extent.front).toBeCloseTo(info0.extent.front, 0);
      expect(info.depth).toEqual(info0.depth);
      // Never over the head: the height as drawn is the same.
      expect(info.height).toBeCloseTo(info0.height, 0);
    }
  });

  it("defaults: a pack, the trim a dark tone of the colour, no emblem on a box or a coffin", () => {
    const doc = cartoonCharacter({ ...base, backpack: { color: PACK } });
    expect((doc.palette as Record<string, string>).packTrim).not.toBe(PACK);
    const box = cartoonCharacter({ ...base, backpack: { shape: "box", color: PACK } });
    expect(JSON.stringify(box.parts)).not.toContain("packEmblem");
    expect(cartoonCharacter(base).palette).not.toHaveProperty("pack");
    expect((cartoonCharacter(base).parts as { id: string }[]).some((p) => p.id.startsWith("backpack"))).toBe(false);
  });
});
