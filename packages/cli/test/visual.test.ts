/**
 * Visual regression: a few small scenes rendered to PNG (resvg, the rasteriser `toon video` uses)
 * and compared with the golden images in `golden/`. Text is left out on purpose: fonts differ
 * between machines, drawings do not.
 *
 * After an intended visual change, regenerate and LOOK at the images before committing them:
 *   pnpm test:visual:update
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { type ActionDef, type SceneDoc, type ToonDoc, compileScene, evaluateScene, frameToSVG } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter } from "@anime-studio/kit";
import { describe, expect, it } from "vitest";
import { Rasterizer } from "../src/raster";

const GOLDEN = join(__dirname, "golden");
const UPDATE = !!process.env.UPDATE_GOLDEN;
const W = 480;
const H = 270;

const LOOKS: Record<string, CartoonLook> = {
  ana: { name: "Ana", build: "woman", female: true, skin: "#c98a62", hair: "bob", hairColor: "#2a1b14", top: "jacket", topColor: "#ff6b5b", bottom: "pants", bottomColor: "#2f3a5c", shoes: "sneakers", shoeColor: "#f4f1ea" },
  ben: { name: "Ben", build: "kid", skin: "#f1c9a5", hair: "curtains", hairColor: "#d08a2e", top: "polo", topColor: "#6cbf4f", bottom: "bermuda", bottomColor: "#c8a16a", shoes: "canvas", shoeColor: "#e64a3b", glasses: true },
  cal: { name: "Cal", build: "big", heavy: 0.6, skin: "#8d5a3b", hair: "buzz", hairColor: "#1d1410", jaw: "square", top: "shirt", topColor: "#3a6ea5", bottom: "pants", bottomColor: "#3d4a5c", shoes: "dress", shoeColor: "#3b2a24", hat: "flatCap", hatColor: "#6a5a48" },
};
const characters: Record<string, ToonDoc> = Object.fromEntries(Object.entries(LOOKS).map(([id, look]) => [id, cartoonCharacter(look)]));

const SET = `<rect width="${W}" height="${H}" fill="#bfe3f2"/><rect y="210" width="${W}" height="60" fill="#7cbf5a"/><circle cx="400" cy="50" r="24" fill="#ffd95a"/>`;
const base = (extra: Partial<SceneDoc>): SceneDoc => ({
  format: "toon-scene",
  version: 1,
  width: W,
  height: H,
  fps: 30,
  duration: 3,
  characters: { ana: "ana", ben: "ben", cal: "cal" },
  layers: [{ id: "set", art: SET }],
  ...extra,
});
const idle = (id: string): ActionDef => ({ at: 0, actor: id, action: "play", clip: "idle", loop: true, layer: -1 });
const pose = (id: string, control: string, value: string): ActionDef => ({ at: 0, actor: id, action: "pose", control, value, duration: 0 });

/** name → [scene, times] */
const CASES: Record<string, [SceneDoc, number[]]> = {
  // Three builds, three views, three emotions.
  cast: [
    base({
      actors: [
        { id: "ana", character: "ana", x: 120, y: 240, scale: 0.3 },
        { id: "ben", character: "ben", x: 240, y: 240, scale: 0.3 },
        { id: "cal", character: "cal", x: 370, y: 240, scale: 0.3, flip: true },
      ],
      script: [idle("ana"), idle("ben"), idle("cal"), pose("ana", "view", "half"), pose("cal", "view", "q24"), pose("ana", "emotion", "happy"), pose("ben", "emotion", "surprised"), pose("cal", "emotion", "angry")],
    }),
    [0.6],
  ],
  // A walk mid-stride and a wave.
  motion: [
    base({
      actors: [
        { id: "ana", character: "ana", x: 80, y: 240, scale: 0.3 },
        { id: "ben", character: "ben", x: 380, y: 240, scale: 0.3, flip: true },
      ],
      script: [idle("ana"), idle("ben"), { at: 0.2, actor: "ana", action: "walkTo", x: 260 }, { at: 0.4, actor: "ben", action: "play", clip: "wave", duration: 1.4 }],
    }),
    [0.9, 1.3],
  ],
  // Cartoon effects and a camera push-in.
  fx: [
    base({
      actors: [
        { id: "ben", character: "ben", x: 160, y: 240, scale: 0.3 },
        { id: "cal", character: "cal", x: 330, y: 240, scale: 0.3, flip: true },
      ],
      script: [
        idle("ben"),
        idle("cal"),
        { at: 0, action: "fx", type: "sparkle", actor: "ben" },
        { at: 0, action: "fx", type: "anger", actor: "cal" },
        { at: 0.1, action: "camera", zoom: 1.15, x: 240, y: 160, duration: 1 },
      ],
    }),
    [0.5],
  ],
};

/** The fraction of pixels whose largest channel difference exceeds 24. */
function mismatch(a: Buffer, b: Buffer): number {
  let bad = 0;
  const n = a.length / 4;
  for (let i = 0; i < n; i++) {
    let d = 0;
    for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a[i * 4 + c] - b[i * 4 + c]));
    if (d > 24) bad++;
  }
  return bad / n;
}

const dataUri = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;
const svgOf = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${body}</svg>`;
const rasterize = (svg: string) => new Resvg(svg, { font: { loadSystemFonts: false } }).render();

/** A PNG decoded to RGBA by resvg (an SVG wrapping it as an image): no extra dependency. */
const decodePng = (png: Buffer) => rasterize(svgOf(`<image width="${W}" height="${H}" href="${dataUri(png)}"/>`)).pixels;

/** Where the two images differ, bright on black. */
const diffPng = (a: Buffer, b: Buffer) =>
  rasterize(svgOf(`<rect width="100%" height="100%" fill="#000"/><image width="${W}" height="${H}" href="${dataUri(a)}"/><image width="${W}" height="${H}" href="${dataUri(b)}" style="mix-blend-mode:difference"/>`)).asPng();

describe("visual regression (golden PNGs)", () => {
  const raster = new Rasterizer({ width: W, height: H });
  for (const [name, [doc, times]] of Object.entries(CASES)) {
    it(name, () => {
      const scene = compileScene(doc, { characters });
      for (const t of times) {
        const file = join(GOLDEN, `${name}@${t}.png`);
        const svg = frameToSVG(evaluateScene(scene, t));
        const png = raster.png(svg);
        if (UPDATE || !existsSync(file)) {
          mkdirSync(GOLDEN, { recursive: true });
          writeFileSync(file, png);
          if (!UPDATE) throw new Error(`no golden image for ${name}@${t}: wrote ${file}, look at it and commit it`);
          continue;
        }
        const golden = readFileSync(file);
        const ratio = mismatch(raster.rgba(svg), decodePng(golden));
        if (ratio > 0.002) {
          const dir = join(tmpdir(), "toon-visual");
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, `${name}@${t}.actual.png`), png);
          writeFileSync(join(dir, `${name}@${t}.diff.png`), diffPng(png, golden));
          expect.fail(`${name}@${t}: ${(ratio * 100).toFixed(2)} % of pixels differ from ${file} (actual and diff images in ${dir}). If the change is intended: pnpm test:visual:update, then look at the images.`);
        }
      }
    });
  }
});
