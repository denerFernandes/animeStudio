/**
 * Check the hand-written character sprout.toon.json: validate it, then render one strip with its
 * emotions, a blink-free frame of `wave`, the top of `hop` and a `say`-style viseme — and LOOK at it.
 *
 * Run from the repo root:  npx tsx skills/animestudio-characters/examples/sprout.ts
 * Needs `rsvg-convert`. Writes skills/animestudio-characters/examples/out/sprout.png.
 * (CLI equivalents: `toon validate`, `toon describe`, `toon render sprout.toon.json --clip wave --time 0.5 -o f.svg`.)
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type SceneDoc, evaluateScene, frameToSVG, parseToon } from "@anime-studio/core";
import { prepareScene } from "@anime-studio/rigid";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
mkdirSync(OUT, { recursive: true });

// parseToon throws a readable error listing every issue (unknown bone, typo'd field…).
const sprout = parseToon(JSON.parse(readFileSync(join(HERE, "sprout.toon.json"), "utf8")));

const cells: { label: string; emotion?: string; clip?: string; mouth?: string }[] = [
  { label: "neutral" }, { label: "happy", emotion: "happy" }, { label: "sad", emotion: "sad" },
  { label: "surprised", emotion: "surprised" }, { label: "wave", clip: "wave" }, { label: "hop", clip: "hop" },
  { label: "viseme D", mouth: "D" },
];
const cellW = 220, W = cellW * cells.length, H = 360, floor = 300, T = 0.35;
const scene = {
  format: "toon-scene", version: 1, width: W, height: H, fps: 30, duration: 2, background: "#f6efe0",
  characters: { sprout: "sprout.toon.json" },
  camera: { x: W / 2, y: H / 2, zoom: 1 },
  layers: [{ id: "floor", art: `<rect x="0" y="${floor}" width="${W}" height="${H - floor}" fill="#e3d4b5"/>` +
    cells.map((c, i) => `<text x="${cellW * i + cellW / 2}" y="${floor + 40}" font-family="sans-serif" font-size="22" text-anchor="middle" fill="#5a4a3a">${c.label}</text>`).join("") }],
  actors: cells.map((_, i) => ({ id: `s${i}`, character: "sprout", x: cellW * i + cellW / 2, y: floor, z: 1 })),
  script: cells.flatMap((c, i) => [
    { at: 0, actor: `s${i}`, action: "play", clip: "idle", loop: true, layer: -1 },
    ...(c.emotion ? [{ at: 0, actor: `s${i}`, action: "pose", control: "emotion", value: c.emotion, duration: 0 }] : []),
    ...(c.clip ? [{ at: 0, actor: `s${i}`, action: "play", clip: c.clip }] : []),
  ]),
  // A direct track drives the viseme control, the way `say` does.
  tracks: Object.fromEntries(cells.flatMap((c, i) => (c.mouth ? [[`actors.s${i}.controls.mouth`, [[0, c.mouth]]]] : []))),
} as unknown as SceneDoc;

const frame = evaluateScene(await prepareScene(scene, { characters: { sprout } }), T);
writeFileSync(join(OUT, "sprout.svg"), frameToSVG(frame));
execFileSync("rsvg-convert", ["-w", String(W), "-o", join(OUT, "sprout.png"), join(OUT, "sprout.svg")]);
console.log("wrote", join(OUT, "sprout.png"));
