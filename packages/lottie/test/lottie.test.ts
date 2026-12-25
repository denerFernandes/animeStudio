import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Mat, type ToonDoc, compileScene, multiply } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { compose, decompose, lottieFromCharacter, lottieFromScene, parseColor, pathToBeziers, svgToPieces, validateLottie } from "../src";
import type { LottieLayer, LottieShape } from "../src";

const pip = JSON.parse(readFileSync(join(__dirname, "../../../examples/characters/pip.toon.json"), "utf8")) as ToonDoc;

const close = (a: Mat, b: Mat) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));

describe("decompose", () => {
  it("round-trips rotation, non-uniform scale, skew and mirroring", () => {
    const mats: Mat[] = [
      [1, 0, 0, 1, 5, 7],
      [0, 1, -1, 0, 0, 0],
      [2, 0.5, 0.3, -1.5, 10, -4],
      [-1, 0, 0, 1, 3, 3],
      multiply([0.8, 0.6, -0.6, 0.8, 0, 0], [1, 0, 0.4, 1, 0, 0]),
    ];
    for (const m of mats) close(compose(decompose(m)), m);
  });

  it("unwraps rotation next to the previous frame", () => {
    const a = decompose([Math.cos(3.1), Math.sin(3.1), -Math.sin(3.1), Math.cos(3.1), 0, 0]);
    const b = decompose([Math.cos(-3.1), Math.sin(-3.1), -Math.sin(-3.1), Math.cos(-3.1), 0, 0], a.r);
    expect(Math.abs(b.r - a.r)).toBeLessThan(10);
  });
});

describe("SVG → Lottie shapes", () => {
  const ctx = (warnings: string[] = []) => ({ defs: new Map(), warn: (m: string) => warnings.push(m) });

  it("parses colours", () => {
    expect(parseColor("#f80")).toEqual([1, 0x88 / 255, 0, 1]);
    expect(parseColor("rgba(255, 0, 0, 0.5)")).toEqual([1, 0, 0, 0.5]);
    expect(parseColor("white")).toEqual([1, 1, 1, 1]);
    expect(parseColor("none")).toBeUndefined();
  });

  it("converts paths with curves, arcs and closing into vertices and tangents", () => {
    const [sq] = pathToBeziers("M0 0H10V10H0Z");
    expect(sq.c).toBe(true);
    expect(sq.v).toEqual([[0, 0], [10, 0], [10, 10], [0, 10]]);
    const [curve] = pathToBeziers("M0 0C0 10 10 10 10 0");
    expect(curve.o[0]).toEqual([0, 10]);
    expect(curve.i[1]).toEqual([0, 10]);
    expect(pathToBeziers("M0 0A5 5 0 0 1 10 0")[0].v.length).toBeGreaterThan(1);
  });

  it("turns elements into groups with stroke over fill, transform and opacity", () => {
    const pieces = svgToPieces(`<g transform="translate(10 0)" opacity="0.5"><circle r="5" fill="#f00" stroke="#000" stroke-width="2"/><rect width="4" height="4" fill="url(#g)"/></g><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient></defs>`, ctx());
    expect(pieces).toHaveLength(1);
    const groups = (pieces[0] as { groups: LottieShape[] }).groups as { ty: string; it: LottieShape[] }[];
    expect(groups.map((g) => g.it.map((s) => s.ty))).toEqual([
      ["sh", "st", "fl", "tr"],
      ["sh", "gf", "tr"],
    ]);
    const tr = groups[0].it[3] as { p: { k: number[] }; o: { k: number } };
    expect(tr.p.k).toEqual([10, 0, 0]);
    expect(tr.o.k).toBe(50);
  });

  it("splits embedded images into their own pieces and warns about the rest", () => {
    const warnings: string[] = [];
    const pieces = svgToPieces(`<rect width="2" height="2"/><image x="3" y="4" width="8" height="6" href="data:image/png;base64,AAAA"/><text>hi</text><circle r="1" clip-path="url(#c)"/>`, ctx(warnings));
    expect(pieces.map((p) => p.kind)).toEqual(["shapes", "image", "shapes"]);
    expect(pieces[1]).toMatchObject({ width: 8, height: 6, matrix: [1, 0, 0, 1, 3, 4] });
    expect(warnings.join("\n")).toMatch(/text/);
    expect(warnings.join("\n")).toMatch(/clip paths/);
  });

  it("leaves out a part drawn only inside other parts (whole, it would cover what is in front of it)", () => {
    const warnings: string[] = [];
    const pieces = svgToPieces(`<rect width="2" height="2"/><clipPath id="c"><path d="M0 0h1v1z"/></clipPath><g clip-path="url(#c)" data-inside="parts"><circle r="9"/></g>`, ctx(warnings));
    expect(pieces).toHaveLength(1);
    expect(JSON.stringify(pieces)).not.toContain("9");
    expect(warnings.join("\n")).toMatch(/left out/);
  });
});

const findLayer = (layers: LottieLayer[], name: string) => layers.find((l) => l.nm === name);

describe("lottieFromCharacter", () => {
  const { lottie, warnings } = lottieFromCharacter(pip, { clip: "walk", fps: 24 });

  it("writes a structurally valid animation of one clip cycle", () => {
    expect(validateLottie(lottie)).toEqual([]);
    expect(warnings).toEqual([]);
    expect(lottie.fr).toBe(24);
    expect(lottie.op).toBe(Math.round(pip.clips!.walk.duration * 24));
    expect(lottie.w).toBe(512);
    expect(lottie.nm).toBe(pip.name);
  });

  it("nests parts under one null per bone, the bones carrying the motion", () => {
    const head = findLayer(lottie.layers, "bone:head")!;
    expect(head.ty).toBe(3);
    const parentOf = (l: LottieLayer) => lottie.layers.find((p) => p.ind === l.parent);
    // The head bone hangs under its parent bone, up to the actor's null.
    let chain: string[] = [];
    for (let l: LottieLayer | undefined = head; l; l = parentOf(l)) chain.push(l.nm);
    expect(chain[chain.length - 1]).toBe("actor-actor");
    expect(chain.length).toBeGreaterThan(2);
    // A rigid part on the head bone sits still on it.
    const headPart = pip.parts.find((p) => p.type !== "hose" && "bone" in p && p.bone === "head")!;
    const layer = lottie.layers.find((l) => l.nm === `actor-${headPart.id}` || l.nm.startsWith(`actor-${headPart.id} `))!;
    expect(parentOf(layer)?.nm).toBe("bone:head");
    expect(layer.ks.p.a).toBe(0);
  });

  it("animates the hoses as keyframed paths", () => {
    const leg = lottie.layers.find((l) => l.nm === "actor-legNear") as { shapes: { it: { ty: string; ks?: { a: number } }[] }[] };
    expect(leg).toBeDefined();
    expect(leg.shapes[0].it.find((s) => s.ty === "sh")!.ks!.a).toBe(1);
  });

  it("is deterministic", () => {
    expect(JSON.stringify(lottieFromCharacter(pip, { clip: "walk", fps: 24 }).lottie)).toBe(JSON.stringify(lottie));
  });

  it("can export flat (no bone nulls)", () => {
    const flat = lottieFromCharacter(pip, { clip: "walk", fps: 12, bones: false }).lottie;
    expect(validateLottie(flat)).toEqual([]);
    expect(flat.layers.some((l) => l.nm.startsWith("bone:"))).toBe(false);
  });

  it("rejects an unknown clip", () => {
    expect(() => lottieFromCharacter(pip, { clip: "moonwalk" })).toThrow(/unknown clip/);
  });
});

describe("lottieFromScene", () => {
  it("exports layers with gradients, actors, a switch and a background", () => {
    const scene = compileScene(
      {
        format: "toon-scene",
        version: 1,
        width: 320,
        height: 180,
        fps: 12,
        duration: 2,
        background: "#ddeeff",
        characters: { pip: "pip" },
        layers: [{ id: "sky", art: `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8cf"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="320" height="180" fill="url(#sky)"/>` }],
        actors: [{ id: "pip", character: "pip", x: 100, y: 170, scale: 0.6 }],
        script: [
          { at: 0, actor: "pip", action: "walkTo", x: 220, duration: 1.5 },
          { at: 1, actor: "pip", action: "pose", control: "emotion", value: Object.keys((pip.controls?.emotion as { poses: object })?.poses ?? { happy: 1 })[1] ?? "happy" },
        ],
      },
      { characters: { pip } },
    );
    const { lottie, warnings } = lottieFromScene(scene);
    expect(validateLottie(lottie)).toEqual([]);
    expect(warnings).toEqual([]);
    expect(lottie.op).toBe(24);
    expect(lottie.layers.at(-1)).toMatchObject({ ty: 1, sc: "#ddeeff", sw: 320, sh: 180 });
    const sky = findLayer(lottie.layers, "layer-sky") as { shapes: { it: { ty: string }[] }[] };
    expect(sky.shapes[0].it.map((s) => s.ty)).toContain("gf");
    // The actor's null carries the walk: its position is keyframed.
    expect(findLayer(lottie.layers, "actor-pip")!.ks.p.a).toBe(1);
    const sub = lottieFromScene(scene, { from: 0.5, to: 1, fps: 24 }).lottie;
    expect(sub.op).toBe(12);
    expect(sub.fr).toBe(24);
  });
});

describe("validateLottie", () => {
  it("reports structural problems", () => {
    const issues = validateLottie({
      v: "5.7.4",
      fr: 30,
      ip: 0,
      op: 10,
      w: 10,
      h: 10,
      assets: [],
      layers: [
        { ty: 4, ind: 1, ip: 0, op: 10, st: 0, parent: 9, ks: { p: { a: 0, k: [0, 0] } }, shapes: [{ ty: "gr", it: [{ ty: "sh", ks: { a: 0, k: { v: [[0, 0]], i: [], o: [] } } }] }] },
        { ty: 2, ind: 1, ip: 0, op: 10, st: 0, refId: "nope", ks: { p: { a: 1, k: [{ t: 5, s: [0, 0], h: 1 }, { t: 2, s: [1] }] } } },
      ],
    });
    const text = issues.map((i) => `${i.path}: ${i.message}`).join("\n");
    expect(text).toMatch(/duplicate index 1/);
    expect(text).toMatch(/no layer with index 9/);
    expect(text).toMatch(/last item must be its transform/);
    expect(text).toMatch(/v, i and o must have the same length/);
    expect(text).toMatch(/no asset "nope"/);
    expect(text).toMatch(/out of time order/);
    expect(text).toMatch(/value size changes/);
  });
});
