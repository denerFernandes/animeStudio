/**
 * The 0.4 anime toolkit through resvg (the rasteriser `toon video` uses): silhouette, inverted and
 * posterized impact frames, afterimage tints, clips with holes, masks, blend modes, glows and tiled
 * layers must come out as drawn, not dropped. Checked on pixels of tiny scenes (no text, no fonts).
 */
import { type SceneDoc, type ToonDoc, compileScene, evaluateScene, frameToSVG } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { Rasterizer } from "../src/raster";

const W = 200;
const H = 100;
/** A block "character": one rigid part, 40 × 60, standing on its origin. */
const block: ToonDoc = {
  format: "toon",
  version: 1,
  name: "block",
  art: { body: "<rect x='-20' y='-60' width='40' height='60' fill='#cc3344'/>" },
  skeleton: [{ id: "root" }],
  parts: [{ id: "body", type: "rigid", bone: "root", art: "body" }],
};
const doc = (extra: Partial<SceneDoc>): SceneDoc =>
  ({
    format: "toon-scene",
    version: 1,
    width: W,
    height: H,
    fps: 10,
    duration: 2,
    background: "#3366cc",
    characters: { block: "block" },
    layers: [{ id: "set", art: `<rect width="${W}" height="${H}" fill="#88cc66"/>` }],
    actors: [{ id: "a", character: "block", x: 60, y: 90 }],
    ...extra,
  }) as unknown as SceneDoc;
const raster = new Rasterizer({ width: W, height: H });
const pixels = (d: SceneDoc, t: number) => {
  const sc = compileScene(d, { characters: { block } });
  const px = raster.rgba(frameToSVG(evaluateScene(sc, t)));
  return (x: number, y: number) => [...px.subarray((y * W + x) * 4, (y * W + x) * 4 + 3)];
};
const near = (a: number[], b: number[], tol = 6) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

describe("anime toolkit in resvg", () => {
  it("silhouette impact frame: the actor solid ink on a paper backdrop, then swapped", () => {
    const d = doc({ script: [{ at: 1, action: "fx", type: "impactFrame", style: "silhouette", duration: 0.4, color: "#000000", fill: "#ffffff" }] } as Partial<SceneDoc>);
    const p = pixels(d, 1);
    expect(near(p(60, 60), [0, 0, 0])).toBe(true);
    expect(near(p(150, 50), [255, 255, 255])).toBe(true);
    const q = pixels(d, 1.3);
    expect(near(q(60, 60), [255, 255, 255])).toBe(true);
    expect(near(q(150, 50), [0, 0, 0])).toBe(true);
  });

  it("inverted and posterized impact frames restyle the drawing", () => {
    const inv = pixels(doc({ script: [{ at: 1, action: "fx", type: "impactFrame", style: "invert" }] } as Partial<SceneDoc>), 1);
    expect(near(inv(60, 60), [255 - 0xcc, 255 - 0x33, 255 - 0x44])).toBe(true);
    expect(near(inv(150, 50), [255 - 0x88, 255 - 0xcc, 255 - 0x66])).toBe(true);
    const post = pixels(doc({ script: [{ at: 1, action: "fx", type: "impactFrame", style: "posterize", color: "#000000", fill: "#ffffff" }] } as Partial<SceneDoc>), 1);
    expect(near(post(60, 60), [0, 0, 0])).toBe(true); // dark red → ink
    expect(near(post(150, 50), [255, 255, 255])).toBe(true); // light green → paper
  });

  it("afterimage copies are tinted where the actor was", () => {
    const d = doc({
      tracks: { "actors.a.x": [[0.5, 60], [1, 160, "linear"]] },
      script: [{ at: 0.5, actor: "a", action: "afterimage", duration: 0.5, count: 2, spacing: 0.2, color: "#00ffff", tint: 1, opacity: 1 }],
    } as Partial<SceneDoc>);
    const sc = compileScene(d, { characters: { block } });
    const fr = evaluateScene(sc, 0.9);
    const copy = fr.nodes.find((n) => n.key === "afterimage-a-0-1") as { transform: number[] };
    const p = pixels(d, 0.9);
    expect(near(p(Math.round(copy.transform[4]), 60), [0, 255, 255])).toBe(true);
  });

  it("a clip with a hole, a screen mask, multiply and a glow draw as written", () => {
    const d = doc({
      layers: [
        { id: "set", art: `<rect width="${W}" height="${H}" fill="#88cc66"/>` },
        { id: "wall", art: `<rect width="${W}" height="${H}" fill="#ffffff"/>`, clip: `<path clip-rule="evenodd" d="M0 0H200V100H0Z M120 20H180V80H120Z"/>` },
        { id: "shade", art: `<rect x="0" y="0" width="40" height="40" fill="#808080"/>`, blend: "multiply" },
      ],
      props: [{ id: "dot", art: "<circle r='4' fill='#ffff00'/>", x: 100, y: 50, filter: { glow: { radius: 16, color: "#ff0000", strength: 1 } } }],
      actors: [{ id: "a", character: "block", x: 60, y: 90, mask: { art: `<rect x="0" y="0" width="60" height="${H}" fill="#fff"/>`, space: "screen" } }],
    } as Partial<SceneDoc>);
    const p = pixels(d, 0);
    expect(near(p(150, 50), [0x88, 0xcc, 0x66])).toBe(true); // through the window
    expect(near(p(100, 10), [255, 255, 255])).toBe(true); // the wall
    expect(near(p(20, 20), [128, 128, 128], 8)).toBe(true); // white × grey
    expect(near(p(50, 60), [0xcc, 0x33, 0x44])).toBe(true); // masked in
    expect(near(p(70, 60), [255, 255, 255])).toBe(true); // masked out: the wall shows
    // The red halo around the yellow dot, over the white wall.
    const halo = p(108, 50);
    expect(halo[0]).toBeGreaterThan(240);
    expect(halo[2]).toBeLessThan(230);
  });

  it("a tiled, scrolling layer fills the frame", () => {
    const d = doc({ layers: [{ id: "stripes", art: `<rect width="10" height="${H}" fill="#000000"/><rect x="10" width="10" height="${H}" fill="#ffffff"/>`, tile: { x: 20 }, scroll: 25 }] } as Partial<SceneDoc>);
    const p = pixels(d, 0.2); // moved 5 px
    expect(near(p(2, 5), [255, 255, 255])).toBe(true);
    expect(near(p(7, 5), [0, 0, 0])).toBe(true);
    expect(near(p(187, 5), [0, 0, 0])).toBe(true);
    expect(near(p(197, 5), [255, 255, 255])).toBe(true);
  });
});
