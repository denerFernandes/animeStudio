import { describe, expect, it } from "vitest";
import { type SceneDoc, type ToonDoc, actorPose, anchorPosition, carryHold, compileScene, evaluateScene, propPlacement } from "../src";

// A two-handed carry (the kit's `boxFit` + `also: holdBoth` + `carry`): the prop between the two
// hands, both hands on its two points from every view, the far hand behind it once the body turns,
// never upside down. Checked on the kit's cartoon characters, a heavy baker with a tray included.

const kit = await import("../../kit/src");
const ben: ToonDoc = kit.cartoonCharacter({ name: "ben", build: "man", skin: "#f2d2b6", hair: "slick", hairColor: "#6b4a2b", top: "tee", topColor: "#4a7bd0", bottom: "pants", bottomColor: "#2f3a5c", shoes: "sneakers" } as never, { style: "modern" } as never);
const baker: ToonDoc = kit.cartoonCharacter({ name: "bruno", build: "big", heavy: 1, skin: "#c98f6a", hair: "receding", hairColor: "#2a1c14", top: "shirt", topColor: "#fbf6ea", top2: "#e8e0cf", bottom: "pants", bottomColor: "#3b4a6b", shoes: "dress", shoeColor: "#3b2a24", apron: "#f2b544" } as never, { style: "modern" } as never);

const TRAY = `<g><ellipse id="loaf" cx="0" cy="-18" rx="26" ry="15"/><path id="plate" d="M-62 -6 H62 L58 4 H-58 Z"/></g>`;
const L: [number, number] = [-56, 0], R: [number, number] = [56, 0];

function scene(view: string, o: { flip?: boolean; release?: number } = {}): SceneDoc {
  return {
    format: "toon-scene", version: 1, width: 600, height: 700, fps: 24, duration: 3, background: "#fff",
    characters: { c: "x" },
    actors: [{ id: "a", character: "c", x: 300, y: 680, scale: 0.9, ...(o.flip ? { flip: true } : {}) }],
    props: [{ id: "tray", art: TRAY, x: 0, y: 0, scale: 1.4 }],
    script: [
      { at: 0, actor: "a", action: "pose", control: "view", value: view, duration: 0 },
      { at: 0, actor: "a", action: "grab", prop: "tray", anchor: "hand", fit: kit.boxFit(L, R), also: kit.holdBoth },
      { at: 0, actor: "a", action: "play", clip: kit.HOLD.box.clip, loop: true, layer: 1, fadeIn: 0 },
      ...(o.release ? [{ at: o.release, actor: "a", action: "release", prop: "tray", keep: true }] : []),
    ],
  } as unknown as SceneDoc;
}
const compiled = (doc: ToonDoc, view: string, o: { flip?: boolean; release?: number } = {}) => compileScene(scene(view, o), { characters: { c: doc } });
/** A prop point in the scene (its art's coordinates). */
const pointOf = (c: ReturnType<typeof compiled>, p: [number, number], t = 1) => {
  const pl = propPlacement(c, c.props[0], t);
  const r = (pl.rotation * Math.PI) / 180, x = p[0] * pl.scale[0] * (pl.flip ? -1 : 1), y = p[1] * pl.scale[1];
  return [pl.x + x * Math.cos(r) - y * Math.sin(r), pl.y + x * Math.sin(r) + y * Math.cos(r)];
};
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The part ids drawn over the prop (the holding hands' node). */
const overProp = (c: ReturnType<typeof compiled>, t = 1) => {
  const nodes = evaluateScene(c, t).nodes as { key: string; children?: { key: string }[] }[];
  const hand = nodes.find((n) => n.key === "actor-a-hand");
  return { keys: nodes.map((n) => n.key), hands: JSON.stringify(hand?.children?.map((k) => k.key) ?? []) };
};

describe("two-handed carry", () => {
  it("puts both hands on the prop's two points, from every view and both facings", () => {
    for (const doc of [ben, baker]) for (const view of ["front", "half", "profile", "q64", "side"]) for (const flip of [false, true]) {
      const c = compiled(doc, view, { flip });
      // (Seen end-on the far hand stays behind the near one: checked below.)
      const ends = view === "side" ? [["hand", L]] : [["hand", L], ["handB", R]];
      for (const [an, p] of ends as [string, [number, number]][]) expect(dist(anchorPosition(c, "a", an, 1), pointOf(c, p)), `${doc.meta?.name} ${view} ${flip} ${an}`).toBeLessThan(2);
    }
  });

  it("is centred between the hands and level from the front, both hands closed over it", () => {
    const c = compiled(baker, "front");
    const pl = propPlacement(c, c.props[0], 1);
    expect(Math.abs(pl.rotation)).toBeLessThan(3);
    expect(pl.scale[0]).toBeCloseTo(1.4, 2);
    const { hands } = overProp(c);
    expect(hands).toContain("handF");
    expect(hands).toContain("handB");
    const h = carryHold(c, c.props[0], c.props[0].grabs[0], 1)!;
    expect(h.behind).toEqual([]);
  });

  it("draws the far hand behind it once the body turns, and foreshortens it", () => {
    for (const view of ["profile", "q64", "side"]) {
      const c = compiled(baker, view);
      const h = carryHold(c, c.props[0], c.props[0].grabs[0], 1)!;
      expect(h.behind, view).toEqual(["handB"]);
      const { keys, hands } = overProp(c);
      // The tray over the baker, his near hand over the tray, the far one under it.
      expect(keys.indexOf("prop-tray"), view).toBeGreaterThan(keys.indexOf("actor-a"));
      expect(hands, view).toContain("handF");
      expect(hands, view).not.toContain("handB");
      expect(propPlacement(c, c.props[0], 1).scale[0], view).toBeLessThan(1.4 * 0.9);
    }
  });

  it("keeps it level and readable seen end-on (side), the far hand behind the near one", () => {
    const c = compiled(baker, "side");
    const pl = propPlacement(c, c.props[0], 1);
    expect(Math.abs(pl.rotation)).toBeLessThan(10);
    expect(pl.scale[0]).toBeCloseTo(1.4 * 0.35, 2);
    expect(dist(anchorPosition(c, "a", "handB", 1), anchorPosition(c, "a", "hand", 1))).toBeLessThan(30);
  });

  it("is never drawn upside down: a holder facing left gets it mirrored", () => {
    for (const view of ["front", "profile", "q64"]) {
      const pl = propPlacement(compiled(ben, view, { flip: true }), compiled(ben, view, { flip: true }).props[0], 1);
      expect(Math.cos((pl.rotation * Math.PI) / 180), view).toBeGreaterThan(0.9);
      expect(pl.flip, view).toBe(true);
    }
  });

  it("closes the also hand on it (grip) and lets the hands go after the release", () => {
    const c = compiled(ben, "profile", { release: 1.5 });
    const variant = (t: number) => actorPose(c, c.actors[0], t).state.variant[c.actors[0].rig.partIndex.get("handB")!];
    expect(variant(1)).toBe("grip");
    // While held, the far hand is on the tray's far end; 0.3 s after the release it is back in the clip's pose.
    const held = anchorPosition(c, "a", "handB", 1.4), after = anchorPosition(c, "a", "handB", 1.9);
    expect(dist(held, pointOf(c, R, 1.4))).toBeLessThan(2);
    expect(dist(after, held)).toBeGreaterThan(2);
  });
});
