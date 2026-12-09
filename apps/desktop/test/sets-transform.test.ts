import { type Mat, type SceneDoc, apply, compileScene, viewMatrix } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { artBounds, boxOf, frameLines, itemMatrix, moveBy, placementFields, placementOf, pointInQuad, quadOf, restCamera, rotateTo, scaleBy, snapMove, snapValue, viewFor } from "../src/workspaces/sets/transform";
import { checkArt, elideData, embeddedBytes, imageSize, imageToArt, svgFileToArt } from "../src/workspaces/sets/art";

const I: Mat = [1, 0, 0, 1, 0, 0];
const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));

describe("view and placement", () => {
  it("matches the engine's viewMatrix at every depth", () => {
    const scene = compileScene({ format: "toon-scene", version: 1, width: 1920, height: 1080, fps: 30, duration: 1, characters: {}, script: [] } as SceneDoc, { characters: {} });
    const cam = { x: 1200, y: 400, zoom: 1.4, rotation: 0, handheld: 0, dolly: 0 } as unknown as Parameters<typeof viewMatrix>[1];
    for (const p of [0, 0.3, 1, 1.25]) close(viewFor(1920, 1080, { x: 1200, y: 400, zoom: 1.4 }, p), viewMatrix(scene, cam, p));
    close(viewFor(1920, 1080, restCamera(1920, 1080), 0.5), I);
  });

  it("round-trips placement fields", () => {
    expect(placementFields(placementOf({ x: 1, y: 2 }))).toEqual({ x: 1, y: 2, rotation: undefined, scale: undefined });
    expect(placementFields({ x: 0, y: 0, rotation: 370, sx: 2, sy: 2 })).toEqual({ x: 0, y: 0, rotation: 10, scale: 2 });
    expect(placementFields({ x: 0, y: 0, rotation: 0, sx: 2, sy: 1 }).scale).toEqual([2, 1]);
  });
});

describe("moving, scaling, rotating", () => {
  const b: [number, number, number, number] = [-50, -100, 50, 0]; // a prop standing on its origin
  it("moves by a view delta through the depth's zoom", () => {
    const view = viewFor(1000, 1000, { x: 500, y: 500, zoom: 2 }, 1);
    expect(moveBy({ x: 10, y: 10, rotation: 0, sx: 1, sy: 1 }, view, [20, -40])).toMatchObject({ x: 20, y: -10 });
  });

  it("scales uniformly from a corner keeping the opposite corner still", () => {
    const p0 = { x: 500, y: 500, rotation: 30, sx: 1, sy: 1 };
    const m0 = itemMatrix(I, p0);
    const se = apply(m0, [50, 0]);
    const nw = apply(m0, [-50, -100]);
    // Drag the se corner out along the diagonal to twice the size.
    const target: [number, number] = [nw[0] + (se[0] - nw[0]) * 2, nw[1] + (se[1] - nw[1]) * 2];
    const p = scaleBy(p0, I, b, "se", target);
    expect(p.sx).toBeCloseTo(2);
    expect(p.sy).toBeCloseTo(2);
    close(apply(itemMatrix(I, p), [-50, -100]), nw);
    close(apply(itemMatrix(I, p), [50, 0]), target);
  });

  it("scales one axis from an edge, freely from a corner, and from the centre", () => {
    const p0 = { x: 0, y: 0, rotation: 0, sx: 1, sy: 1 };
    const e = scaleBy(p0, I, b, "e", [150, -50]);
    expect([e.sx, e.sy]).toEqual([2, 1]);
    close(apply(itemMatrix(I, e), [-50, -50]), [-50, -50]);
    const free = scaleBy(p0, I, b, "se", [150, 100], { free: true });
    expect(free.sx).toBeCloseTo(2);
    expect(free.sy).toBeCloseTo(2);
    const tall = scaleBy(p0, I, b, "se", [50, 100], { free: true });
    expect([tall.sx, tall.sy]).toEqual([1, 2]);
    const mid = scaleBy(p0, I, b, "e", [100, -50], { fromCenter: true });
    expect(mid.sx).toBeCloseTo(2);
    close(apply(itemMatrix(I, mid), [0, -50]), [0, -50]);
  });

  it("rotates about the box centre, snapping when asked", () => {
    const p0 = { x: 100, y: 100, rotation: 0, sx: 1, sy: 1 };
    const c: [number, number] = [0, -50];
    const p = rotateTo(p0, c, 37, 15);
    expect(p.rotation).toBe(30);
    close(apply(itemMatrix(I, p), c), apply(itemMatrix(I, p0), c));
  });

  it("hit-tests a turned box", () => {
    const q = quadOf(itemMatrix(I, { x: 0, y: 0, rotation: 45, sx: 1, sy: 1 }), [-10, -10, 10, 10]);
    expect(pointInQuad(q, 0, 13)).toBe(true);
    expect(pointInQuad(q, 12, 12)).toBe(false);
    expect(boxOf(q)[2]).toBeCloseTo(Math.SQRT2 * 10);
  });
});

describe("snapping", () => {
  const lines = frameLines(1920, 1080, 900);
  it("snaps the nearest edge or centre and reports the guide", () => {
    const r = snapMove([100, 700, 300, 896], [0, 0], lines, 8);
    expect(r.delta).toEqual([0, 4]);
    expect(r.guides).toEqual([{ axis: "y", at: 900, from: 100, to: 300, label: "ground" }]);
    const c = snapMove([850, 100, 1065, 200], [3, 0], lines, 8);
    expect(c.delta[0]).toBeCloseTo(960 - 957.5 + 0);
    expect(c.guides[0].label).toBe("centre");
  });
  it("leaves a box far from every line alone", () => {
    expect(snapMove([400, 300, 500, 400], [5, 5], lines, 4)).toEqual({ delta: [5, 5], guides: [] });
    expect(snapValue(97, [100, 0], 4)).toEqual({ value: 100, target: 100 });
  });
});

describe("art", () => {
  it("measures shapes and images", () => {
    expect(artBounds("<rect x='10' y='20' width='30' height='40'/>")).toEqual([10, 20, 40, 60]);
    expect(artBounds('<image href="data:image/png;base64,AAAA" x="0" y="0" width="64" height="32"/>')).toEqual([0, 0, 64, 32]);
    expect(artBounds("<g></g>")).toBeUndefined();
  });

  it("imports an SVG file: sanitized, ids namespaced, viewBox mapped", () => {
    const r = svgFileToArt(`<?xml version="1.0"?><!-- c --><svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="10 10 100 50"><defs><linearGradient id="g"/></defs><rect fill="url(#g)" width="100" height="50" onclick="x()"/><script>alert(1)</script></svg>`, "tree");
    expect(r.width).toBe(200);
    expect(r.height).toBe(100);
    expect(r.art).toContain('transform="scale(2 2) translate(-10 -10)"');
    expect(r.art).toContain('id="tree-g"');
    expect(r.art).toContain("url(#tree-g)");
    expect(r.art).not.toMatch(/script|onclick/);
    expect(() => svgFileToArt("<html/>", "x")).toThrow(/no <svg>/);
  });

  it("embeds images and reads their size from the header", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 1, 0, 0, 0, 0, 0x80, 8, 6, 0, 0, 0]);
    expect(imageSize(png)).toEqual({ width: 256, height: 128 });
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x10, 0, 0x20, 0, 0, 0]);
    expect(imageSize(gif)).toEqual({ width: 16, height: 32 });
    const art = imageToArt("image/png", "QUJD".repeat(40), 256, 128).art;
    expect(checkArt(art).removed).toBe(false);
    expect(embeddedBytes(art)).toBe(120);
    expect(elideData(art)).toContain("…(0 KB)");
    expect(() => imageToArt("image/tiff", "", 1, 1)).toThrow(/Unsupported/);
  });

  it("flags markup the sanitizer changes", () => {
    expect(checkArt("<circle r='3'/>").removed).toBe(false);
    expect(checkArt("<circle r='3' onload='x()'/>").removed).toBe(true);
    expect(checkArt("<image href='https://example.com/a.png'/>").removed).toBe(true);
  });
});
