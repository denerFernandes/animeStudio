/**
 * First frame: build two kit characters, load a scene document, validate it, render one frame to
 * SVG and PNG.
 *
 *   npx tsx first-frame.ts [time=2.6]
 *
 * Writes out/maya.toon.json and out/kai.toon.json (the files hello.scene.json references, so
 * `toon validate hello.scene.json` works afterwards), out/frame.svg and out/frame.png
 * (needs `rsvg-convert` on PATH: `brew install librsvg` / `apt install librsvg2-bin`).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type SceneDoc, evaluateScene, frameToSVG, validateScene } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter } from "@anime-studio/kit";
import { prepareScene } from "@anime-studio/rigid";

const dir = import.meta.dirname;
const out = join(dir, "out");
mkdirSync(out, { recursive: true });

// 1. Characters: a kit character is a whole rig (12 drawn angles, emotions, ~50 clips) from a look.
const looks: Record<string, CartoonLook> = {
  maya: {
    name: "Maya", build: "woman", female: true, skin: "#a8704f", hair: "puffs", hairColor: "#2a1b14",
    top: "jacket", topColor: "#ff6b5b", bottom: "pants", bottomColor: "#2f3a5c", shoes: "sneakers", shoeColor: "#f4f1ea",
  },
  kai: {
    name: "Kai", build: "teen", skin: "#f2c9a6", hair: "spiky", hairColor: "#2b3a8c", top: "tee", topColor: "#ffc93c",
    bottom: "shorts", bottomColor: "#2ec4b6", shoes: "sneakers", shoeColor: "#e2584a", socks: "#ffffff",
  },
};
const characters = Object.fromEntries(Object.entries(looks).map(([id, look]) => [id, cartoonCharacter(look)]));
// Save them as documents so the scene's `characters` paths resolve for the CLI.
for (const [id, doc] of Object.entries(characters)) writeFileSync(join(out, `${id}.toon.json`), JSON.stringify(doc));

// 2. Scene: plain JSON. When assets are passed in code, the paths in `characters` are not read.
const doc = JSON.parse(readFileSync(join(dir, "hello.scene.json"), "utf8")) as SceneDoc;

// 3. Validate with the assets: compiles the script too, so unknown clips/emotions are reported.
const check = validateScene(doc, { characters });
for (const i of check.issues) console.log(`${i.severity} ${i.path}: ${i.message}`);
if (!check.ok) process.exit(1);

// 4. Compile (+ rigid-body bake; harmless without bodies) and evaluate one frame: pure, any order.
const scene = await prepareScene(doc, { characters });
const t = Number(process.argv[2] ?? 2.6);
const svg = join(out, "frame.svg");
writeFileSync(svg, frameToSVG(evaluateScene(scene, t)));

// 5. Rasterize. rsvg-convert renders the engine's SVG faithfully and needs no browser.
const png = join(out, "frame.png");
execFileSync("rsvg-convert", ["-w", String(doc.width), "-o", png, svg]);
console.log(`t=${t}s → ${png}`);
