/**
 * An SVG drawing → a character: import lumo.svg, then add what a drawing cannot carry (behaviours,
 * controls, clips), validate it and render a strip to LOOK at.
 *
 * Run from the repo root:  npx tsx skills/animestudio-characters/examples/import-svg.ts
 * Needs `rsvg-convert`. Writes out/lumo.imported.toon.json (raw import), out/lumo.toon.json (finished)
 * and out/lumo.png.
 *
 * The CLI does the same import: `toon import-svg lumo.svg --name lumo -o lumo.toon.json`.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type SceneDoc, type ToonDoc, evaluateScene, frameToSVG, parseToon } from "@anime-studio/core";
import { importSvg } from "@anime-studio/import-svg";
import { prepareScene } from "@anime-studio/rigid";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
mkdirSync(OUT, { recursive: true });

// 1. Import: skeleton, parts (rigid / switch / skinned) and anchors come from the drawing's names.
const imported = importSvg(readFileSync(join(HERE, "lumo.svg"), "utf8"), { name: "lumo" });
for (const w of imported.warnings) console.warn(`warn ${w}`);
writeFileSync(join(OUT, "lumo.imported.toon.json"), JSON.stringify(imported.doc, null, 2));
const doc = imported.doc as ToonDoc;

// 2. Add life: a blink, an emotion-ish pose control, a looping idle and a nod.
doc.meta = { description: "A desk-lamp creature imported from an SVG drawing. Facing right." };
doc.behaviors = [{ type: "blink", id: "blink", part: "eyes", open: "open", closed: "closed", interval: [2, 4], duration: 0.15 }];
doc.controls = {
  emotion: { type: "pose", poses: {
    neutral: {},
    curious: { "bones.shade.rotation": -15, "bones.neck2.rotation": -8 },
    sad: { "bones.neck1.rotation": 10, "bones.neck2.rotation": 35, "bones.shade.rotation": 30, "parts.eyes.variant": "closed" },
  } },
};
doc.clips = {
  idle: { duration: 2.4, loop: true, tracks: { "bones.neck2.rotation": [[0, 0], [1.2, 3], [2.4, 0]], "bones.shade.rotation": [[0, 0], [1.2, -3], [2.4, 0]] } },
  nod: { duration: 0.8, tracks: { "bones.shade.rotation": [[0, 0], [0.2, 20, "easeOut"], [0.4, -6], [0.6, 10], [0.8, 0]] } },
};
// A small spring on the shade for follow-through when the neck moves.
doc.physics = [{ type: "spring", bones: ["shade"], stiffness: 0.55, damping: 0.35 }];

const lumo = parseToon(doc); // throws with every issue listed if something is wrong
writeFileSync(join(OUT, "lumo.toon.json"), JSON.stringify(lumo, null, 2));

// 3. Render: rest, curious, sad, mid-nod.
const cells = [{ label: "neutral" }, { label: "curious", emotion: "curious" }, { label: "sad", emotion: "sad" }, { label: "nod", clip: "nod" }];
const cellW = 260, W = cellW * cells.length, H = 340, floor = 290;
const scene = {
  format: "toon-scene", version: 1, width: W, height: H, fps: 30, duration: 2, background: "#f6efe0",
  characters: { lumo: "lumo.toon.json" },
  camera: { x: W / 2, y: H / 2, zoom: 1 },
  layers: [{ id: "floor", art: `<rect x="0" y="${floor}" width="${W}" height="${H - floor}" fill="#e3d4b5"/>` +
    cells.map((c, i) => `<text x="${cellW * i + cellW / 2}" y="${floor + 34}" font-family="sans-serif" font-size="22" text-anchor="middle" fill="#5a4a3a">${c.label}</text>`).join("") }],
  actors: cells.map((_, i) => ({ id: `l${i}`, character: "lumo", x: cellW * i + cellW / 2, y: floor, z: 1 })),
  script: cells.flatMap((c, i) => [
    { at: 0, actor: `l${i}`, action: "play", clip: "idle", loop: true, layer: -1 },
    ...(c.emotion ? [{ at: 0, actor: `l${i}`, action: "pose", control: "emotion", value: c.emotion, duration: 0 }] : []),
    ...(c.clip ? [{ at: 0, actor: `l${i}`, action: "play", clip: c.clip }] : []),
  ]),
} as unknown as SceneDoc;
const frame = evaluateScene(await prepareScene(scene, { characters: { lumo } }), 0.2);
writeFileSync(join(OUT, "lumo.svg"), frameToSVG(frame));
execFileSync("rsvg-convert", ["-w", String(W), "-o", join(OUT, "lumo.png"), join(OUT, "lumo.svg")]);
console.log("wrote", join(OUT, "lumo.toon.json"), "and", join(OUT, "lumo.png"));
