import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compileScene, evaluateScene, frameToSVG, previewScene, validateToon } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { decodePng, encodePng, importLayered, importOra, importPsd, layeredFormat, readLayered, readOra, readPsd } from "../src";
import { character, disc, line, paint, writeOra, writePsd } from "./fixtures";

const valid = (doc: unknown) => {
  const r = validateToon(doc);
  expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
  return r.ok;
};

describe("png", () => {
  it("round-trips RGBA pixels", () => {
    const data = new Uint8Array(7 * 5 * 4).map((_, i) => (i * 37) % 256);
    const png = encodePng({ width: 7, height: 5, data });
    const back = decodePng(png);
    expect(back.width).toBe(7);
    expect(back.height).toBe(5);
    expect([...back.data]).toEqual([...data]);
  });
});

describe("readPsd", () => {
  for (const compression of [0, 1] as const) {
    it(`reads names, groups, visibility, opacity and pixels (${compression ? "RLE" : "raw"})`, () => {
      const src = character();
      const psd = readPsd(writePsd(src, compression));
      expect(psd.width).toBe(200);
      expect(psd.height).toBe(300);
      expect(psd.layers.map((l) => l.name)).toEqual(src.layers.map((l) => l.name));
      const face = psd.layers.find((l) => l.name === "part:face@head")!;
      expect(face.children?.map((l) => l.name)).toEqual(["eyes", "skin"]);
      expect(psd.layers[0].hidden).toBe(true);
      const torso = psd.layers.find((l) => l.name === "part:torso@body")!;
      expect(torso.opacity).toBeCloseTo(0.5, 2);
      expect(torso.image).toMatchObject({ left: 70, top: 150, width: 60, height: 100 });
      expect([...torso.image!.data.subarray(0, 4)]).toEqual([60, 120, 220, 255]);
    });
  }

  it("reads a PSD written by another program (ag-psd: RLE, groups, hidden layers)", () => {
    const psd = readPsd(readFileSync(join(__dirname, "fixtures/ag-psd.psd")));
    expect(psd.width).toBe(64);
    expect(psd.height).toBe(64);
    expect(psd.layers.map((l) => l.name)).toEqual(["origin", "bone:body", "part:head@body", "background"]);
    const head = psd.layers[2];
    expect(head.children?.map((l) => l.name)).toEqual(["eye", "skin"]);
    const skin = head.children![1].image!;
    expect(skin).toMatchObject({ left: 22, top: 4, width: 20, height: 20 });
    expect([...skin.data.subarray((10 * 20 + 10) * 4, (10 * 20 + 10) * 4 + 4)]).toEqual([255, 204, 153, 255]);
    expect(psd.layers[0].hidden).toBe(true);
  });

  it("rejects what it cannot read", () => {
    expect(() => readPsd(new Uint8Array([1, 2, 3, 4]))).toThrow(/not a Photoshop file/);
    const bytes = writePsd(character());
    bytes[25] = 4; // CMYK
    expect(() => readPsd(bytes)).toThrow(/CMYK/);
  });
});

describe("importPsd", () => {
  const { doc, warnings } = importPsd(writePsd(character()), { name: "painted" });

  it("builds a valid character with the import-svg naming convention", () => {
    expect(valid(doc)).toBe(true);
    expect(doc.name).toBe("painted");
    expect(doc.skeleton.map((b) => b.id)).toEqual(["root", "body", "arm", "head"]);
    // The joint is the end nearer the parent; positions are relative to the origin dot (100, 290).
    const [, body, arm, head] = doc.skeleton;
    expect(body.from![0]).toBeCloseTo(0, -0.5);
    expect(body.from![1]).toBeCloseTo(-40, -0.5);
    expect(body.to![1]).toBeCloseTo(-140, -0.5);
    expect(head.from![1]).toBeCloseTo(-140, -0.5);
    expect(head.to![1]).toBeCloseTo(-190, -0.5);
    expect(arm.from![0]).toBeCloseTo(0, -0.5);
    expect(arm.to![0]).toBeCloseTo(50, -0.5);
    expect(doc.anchors?.hand.bone).toBe("arm");
    expect(doc.anchors?.hand.at[0]).toBeCloseTo(50, -0.5);
    expect(doc.anchors?.hand.at[1]).toBeCloseTo(-90, -0.5);
  });

  it("embeds the pixels as positioned PNG images in draw order", () => {
    // Bottom first: the unnamed background, the torso, the face group, the mouth switch.
    expect(doc.parts.map((p) => p.id)).toEqual(["art0", "torso", "face", "mouth"]);
    const torso = doc.parts.find((p) => p.id === "torso")!;
    expect(torso.type === "rigid" && torso.bone).toBe("body");
    const art = torso.type === "rigid" ? torso.art : "";
    expect(art).toMatch(/^<image x="-30" y="-140" width="60" height="100" opacity="0.5" href="data:image\/png;base64,/);
    // A group's layers become several images in one part: the skin under the eyes.
    const face = doc.parts.find((p) => p.id === "face")!;
    const faceArt = face.type === "rigid" ? face.art : "";
    expect(faceArt.match(/<image /g)).toHaveLength(2);
    expect(faceArt.indexOf('width="80"')).toBeLessThan(faceArt.indexOf('width="30"'));
    const mouth = doc.parts.find((p) => p.id === "mouth")!;
    expect(mouth.type).toBe("switch");
    if (mouth.type === "switch") {
      expect(Object.keys(mouth.variants)).toEqual(["open", "closed"]);
      expect(mouth.default).toBe("open");
      expect(mouth.bone).toBe("head");
    }
  });

  it("warns about what it skipped", () => {
    expect(warnings).toEqual(['hidden layer "sketch" skipped']);
  });

  it("renders: the embedded image survives sanitizing and placement", () => {
    const svg = frameToSVG(evaluateScene(previewScene(doc), 0));
    expect(svg).toContain("data:image/png;base64,");
    const scene = compileScene(
      { format: "toon-scene", version: 1, width: 400, height: 400, fps: 30, duration: 1, characters: { c: "c" }, actors: [{ id: "a", character: "c", x: 200, y: 380 }] },
      { characters: { c: doc } },
    );
    expect(frameToSVG(evaluateScene(scene, 0.5)).match(/<image /g)!.length).toBeGreaterThanOrEqual(5);
  });

  it("handles a skin layer, a missing bone and an empty marker with warnings", () => {
    const W = 50, H = 50;
    const { doc, warnings } = importPsd(
      writePsd({
        width: W,
        height: H,
        layers: [
          paint("bone:tail@nobody", W, H, line(10, 10, 40, 10, [0, 0, 0])),
          paint("anchor:empty@root", W, H, () => {}),
          paint("skin:arm@root,tail", W, H, disc(25, 25, 10, [200, 0, 0])),
        ],
      }),
    );
    expect(valid(doc)).toBe(true);
    expect(warnings).toEqual([
      'skin "arm": raster art cannot be skinned; imported as a rigid part on "root"',
      'anchor "empty": nothing painted on the marker layer',
      'bone "tail" has unknown parent "nobody"; attached to root',
    ]);
  });
});

describe("importOra", () => {
  it("imports an OpenRaster file the same way as the PSD", () => {
    const src = character();
    const ora = importOra(writeOra(src), { name: "painted" });
    const psd = importPsd(writePsd(src), { name: "painted" });
    expect(valid(ora.doc)).toBe(true);
    expect(ora.doc).toEqual(psd.doc);
    expect(ora.warnings).toEqual(psd.warnings);
  });

  it("reads stack.xml groups and attributes", () => {
    const img = readOra(writeOra(character()));
    expect(img.layers.find((l) => l.name === "part:face@head")?.children?.length).toBe(2);
    expect(img.layers.find((l) => l.name === "part:torso@body")?.opacity).toBe(0.5);
  });
});

describe("format detection", () => {
  it("detects PSD and ORA, and explains .kra", () => {
    expect(layeredFormat(writePsd(character()))).toBe("psd");
    expect(layeredFormat(writeOra(character()))).toBe("ora");
    expect(importLayered(writeOra(character())).doc.parts.length).toBe(4);
    expect(() => readLayered(writeOra(character(), { kra: true }))).toThrow(/OpenRaster \(\.ora\)/);
    expect(() => readLayered(new TextEncoder().encode("<svg/>"))).toThrow(/not a layered drawing/);
  });
});
