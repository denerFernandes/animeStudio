/**
 * Tinpeck, an original robot chicken: `birdCharacter({ kind: "chicken", robot: … })` from the kit —
 * LED eyes, an antenna with a glowing bulb, bolted head and chest plates, metal wings and piston legs.
 *
 * Run from the repo root:  npx tsx examples/robot-chicken/character.ts
 * Writes examples/robot-chicken/out/tinpeck.toon.json and the model sheet out/sheet.png (both
 * facings, a plain chicken for scale, the emotions zoomed, and frames of walk, bob, peck, flap, hop).
 * Needs `rsvg-convert`; `magick` stacks the rows.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type SceneDoc, type ToonDoc, evaluateScene, frameToSVG } from "@anime-studio/core";
import { prepareScene } from "@anime-studio/rigid";
import { type BirdLook, birdCharacter } from "@anime-studio/kit";

export const TINPECK: BirdLook = {
  name: "Tinpeck", kind: "chicken", size: 1.6,
  color: "#e0873e", color2: "#f6d9a8", comb: "#d8392f", beak: "#f2c14e",
  robot: { metal: "#a3b3c2", led: "#3fe0ff" },
};

export const tinpeck = (): ToonDoc => birdCharacter(TINPECK);

const OUT = join(dirname(fileURLToPath(import.meta.url)), "out");

interface Cell { character: string; label: string; flip?: boolean; emotion?: string; clip?: string; t?: number }

async function row(file: string, docs: Record<string, ToonDoc>, cells: Cell[], o: { cellW?: number; H?: number; floor?: number; zoom?: number; focus?: number; time?: number } = {}) {
  const cellW = o.cellW ?? 300, H = o.H ?? 420, floor = o.floor ?? 360, zoom = o.zoom ?? 1;
  const W = cellW * cells.length, camY = o.focus ?? H / 2, step = cellW / zoom;
  const xOf = (i: number) => W / 2 + (i - (cells.length - 1) / 2) * step;
  const labelY = zoom === 1 ? floor + 40 : camY + (H / 2 - 14) / zoom;
  const scene = {
    format: "toon-scene", version: 1, width: W, height: H, fps: 30, duration: 4, background: "#f6efe0",
    characters: Object.fromEntries(Object.keys(docs).map((id) => [id, `${id}.toon.json`])),
    camera: { x: W / 2, y: camY, zoom },
    layers: [
      { id: "floor", art: `<rect x="-${W}" y="${floor}" width="${W * 3}" height="${H * 2}" fill="#e3d4b5"/>` },
      { id: "labels", z: 2, art: cells.map((c, i) => `<rect x="${xOf(i) - 70 / zoom}" y="${labelY - 22 / zoom}" width="${140 / zoom}" height="${30 / zoom}" rx="${6 / zoom}" fill="#f6efe0" opacity="0.9"/><text x="${xOf(i)}" y="${labelY}" font-family="sans-serif" font-size="${20 / zoom}" text-anchor="middle" fill="#5a4a3a">${c.label}</text>`).join("") },
    ],
    actors: cells.map((c, i) => ({ id: `a${i}`, character: c.character, x: xOf(i), y: floor, z: 1, ...(c.flip ? { flip: true } : {}) })),
    script: cells.flatMap((c, i) => [
      { at: 0, actor: `a${i}`, action: "play", clip: "idle", loop: true, layer: -1 },
      ...(c.emotion ? [{ at: 0, actor: `a${i}`, action: "pose", control: "emotion", value: c.emotion, duration: 0 }] : []),
      ...(c.clip ? [{ at: 2 - (c.t ?? 0), actor: `a${i}`, action: "play", clip: c.clip, loop: true }] : []),
    ]),
  } as unknown as SceneDoc;
  const frame = evaluateScene(await prepareScene(scene, { characters: docs }), o.time ?? 2);
  const svg = join(OUT, `${file}.svg`), png = join(OUT, `${file}.png`);
  writeFileSync(svg, frameToSVG(frame));
  execFileSync("rsvg-convert", ["-w", String(W), "-o", png, svg]);
  return png;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync(OUT, { recursive: true });
  const doc = tinpeck();
  writeFileSync(join(OUT, "tinpeck.toon.json"), JSON.stringify(doc, null, 2));
  const plain = birdCharacter({ ...TINPECK, name: "Hen", robot: undefined });
  const docs = { tinpeck: doc, hen: plain };
  const T = "tinpeck";
  const rows = [
    await row("views", docs, [
      { character: T, label: "facing right" }, { character: T, label: "facing left", flip: true },
      { character: T, label: "blink (shutter)", emotion: "sleep" }, { character: "hen", label: "plain chicken (scale)" },
    ]),
    await row("emotions", docs, ["neutral", "happy", "joy", "sad", "angry", "surprised", "scared", "smug"].map((e) => ({ character: T, label: e, emotion: e })),
      { cellW: 300, H: 320, zoom: 1.7, focus: 360 - 200, time: 2.9 }),
    await row("clips", docs, [
      { character: T, label: "walk", clip: "walk", t: 0.1 }, { character: T, label: "walk", clip: "walk", t: 0.32 },
      { character: T, label: "bob", clip: "bob", t: 0.2 }, { character: T, label: "peck", clip: "peck", t: 0.35 },
      { character: T, label: "flap", clip: "flap", t: 0.18 }, { character: T, label: "hop", clip: "hop", t: 0.28 },
    ], { cellW: 240 }),
  ];
  const sheet = join(OUT, "sheet.png");
  try {
    execFileSync("magick", [...rows, "-background", "#f6efe0", "-gravity", "center", "-append", sheet]);
    console.log("wrote", sheet);
  } catch {
    console.log("wrote", rows.join(", "));
  }
}
