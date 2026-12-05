/**
 * The other kit builder: `humanCharacter(look)` — an anime human from a short look, built by
 * `cartoonCharacter` in the `anime` style (twelve angles, every clip; `humanClassic` is the old flat
 * drawing).
 *
 * Run from the repo root:  npx tsx skills/animestudio-characters/examples/human.ts
 * Needs `rsvg-convert`. Writes out/hiro.toon.json and out/hiro.png (profile, front, punch, happy).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type SceneDoc, evaluateScene, frameToSVG } from "@anime-studio/core";
import { prepareScene } from "@anime-studio/rigid";
import { type HumanLook, humanCharacter } from "@anime-studio/kit";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "out");
mkdirSync(OUT, { recursive: true });

const look: HumanLook = {
  name: "Hiro", skin: "#f1c7a3", hair: "spiky", hairColor: "#2a2f6b", hairTip: "#4b5bd1", iris: "#3b8fd9",
  outfit: "hoodie", top: "#e2543a", pants: "#2c2f3a", shoes: "#f2f2f2", scarf: "#f2c14e",
};
const hiro = humanCharacter(look);
writeFileSync(join(OUT, "hiro.toon.json"), JSON.stringify(hiro));
const d = hiro as unknown as { controls: Record<string, { poses?: object }>; clips: object };
console.log("views:", Object.keys(d.controls.view?.poses ?? {}).join(" "));
console.log("emotions:", Object.keys(d.controls.emotion?.poses ?? {}).join(" "));
console.log("clips:", Object.keys(d.clips).join(" "));

const cells = [
  { label: "profile", view: "profile" }, { label: "front", view: "front" },
  { label: "punch", view: "profile", clip: "punch" }, { label: "happy", view: "front", emotion: "happy" },
];
const cellW = 300, W = cellW * cells.length, H = 640, floor = 580;
const scene = {
  format: "toon-scene", version: 1, width: W, height: H, fps: 30, duration: 2, background: "#f6efe0",
  characters: { hiro: "hiro.toon.json" },
  camera: { x: W / 2, y: H / 2, zoom: 1 },
  layers: [{ id: "floor", art: `<rect x="0" y="${floor}" width="${W}" height="${H - floor}" fill="#e3d4b5"/>` +
    cells.map((c, i) => `<text x="${cellW * i + cellW / 2}" y="${floor + 40}" font-family="sans-serif" font-size="24" text-anchor="middle" fill="#5a4a3a">${c.label}</text>`).join("") }],
  actors: cells.map((_, i) => ({ id: `h${i}`, character: "hiro", x: cellW * i + cellW / 2, y: floor, z: 1 })),
  script: cells.flatMap((c, i) => [
    { at: 0, actor: `h${i}`, action: "play", clip: "idle", loop: true, layer: -1 },
    { at: 0, actor: `h${i}`, action: "pose", control: "view", value: c.view, duration: 0 },
    ...(c.emotion ? [{ at: 0, actor: `h${i}`, action: "pose", control: "emotion", value: c.emotion, duration: 0 }] : []),
    ...(c.clip ? [{ at: 0, actor: `h${i}`, action: "play", clip: c.clip }] : []),
  ]),
} as unknown as SceneDoc;
const frame = evaluateScene(await prepareScene(scene, { characters: { hiro } }), 0.28);
writeFileSync(join(OUT, "hiro.svg"), frameToSVG(frame));
execFileSync("rsvg-convert", ["-w", String(W), "-o", join(OUT, "hiro.png"), join(OUT, "hiro.svg")]);
console.log("wrote", join(OUT, "hiro.png"));
