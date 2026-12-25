/**
 * Model sheets for the cast in cast.ts: render them, then LOOK at the PNGs before using the cast.
 *
 * Run from the repo root:  npx tsx skills/animestudio-characters/examples/turnaround.ts [style] [views]
 *   style  cartoon (default) | modern | painted | flat
 *   views  comma list of drawn views (default front,half,profile,side,away,back; "all" = the twelve)
 * Needs `rsvg-convert` (librsvg) on PATH; `magick` (ImageMagick) is optional and stacks the sheets.
 *
 * Writes to skills/animestudio-characters/examples/out/:
 *   lineup.png        the cast side by side in the main view (heights, silhouettes, colours)
 *   lineup-small.png  the same at 360 px wide: can you still tell who is who?
 *   turn-<id>.png     one character across the views (do the angles match? does the hair hold?)
 *   emotions.png      every character x six emotions in the `half` view
 *   sheet.png         all of the above stacked (with magick)
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type SceneDoc, type ToonDoc, evaluateScene, frameToSVG } from "@anime-studio/core";
import { prepareScene } from "@anime-studio/rigid";
import { type CartoonOptions, cartoonInfo } from "@anime-studio/kit";
import { LOOKS, cast } from "./cast";

const ALL = ["front", "half", "q24", "profile", "q50", "q64", "q77", "side", "q112", "away", "q158", "back"];
const style = (process.argv[2] ?? "cartoon") as CartoonOptions["style"];
const views = !process.argv[3] ? ["front", "half", "profile", "side", "away", "back"] : process.argv[3] === "all" ? ALL : process.argv[3].split(",");
const EMOTIONS = ["neutral", "happy", "sad", "angry", "surprised", "scared"];
const OUT = join(dirname(fileURLToPath(import.meta.url)), "out");
mkdirSync(OUT, { recursive: true });

const docs = cast(style);
const ids = Object.keys(LOOKS);

interface Cell { character: string; view: string; emotion?: string; label: string }

/** One row of characters standing on a floor, each in its own view and emotion, rendered to PNG. */
async function row(file: string, cells: Cell[], { cellW = 300, H = 720, floor = 640, width, zoom = 1, focus }: { cellW?: number; H?: number; floor?: number; width?: number; zoom?: number; focus?: number } = {}) {
  const W = cellW * cells.length;
  // Zoomed rows (faces): the camera looks at `focus` (scene y) and the actors stand closer together
  // in scene units, so each still fills one cell of the picture.
  const camY = focus ?? H / 2;
  const step = cellW / zoom;
  const xOf = (i: number) => W / 2 + (i - (cells.length - 1) / 2) * step;
  const labelY = zoom === 1 ? floor + 50 : camY + (H / 2 - 14) / zoom;
  const used = [...new Set(cells.map((c) => c.character))];
  const scene = {
    format: "toon-scene", version: 1, width: W, height: H, fps: 30, duration: 2, background: "#f6efe0",
    characters: Object.fromEntries(used.map((id) => [id, `${id}.toon.json`])),
    camera: { x: W / 2, y: camY, zoom },
    layers: [
      { id: "floor", art: `<rect x="-${W}" y="${floor}" width="${W * 3}" height="${H}" fill="#e3d4b5"/>` },
      // Labels in front of the actors (z 2 > their z 1), on a plate so they read over clothes.
      { id: "labels", z: 2, art: cells.filter((c) => c.label).map((c, i) =>
        `<rect x="${xOf(i) - 60 / zoom}" y="${labelY - 24 / zoom}" width="${120 / zoom}" height="${32 / zoom}" rx="${6 / zoom}" fill="#f6efe0" opacity="0.85"/>` +
        `<text x="${xOf(i)}" y="${labelY}" font-family="sans-serif" font-size="${22 / zoom}" text-anchor="middle" fill="#5a4a3a">${c.label}</text>`).join("") },
    ],
    actors: cells.map((c, i) => ({ id: `a${i}`, character: c.character, x: xOf(i), y: floor, z: 1 })),
    script: cells.flatMap((c, i) => [
      // A looping base clip so nobody freezes, then the drawn view and the emotion, set instantly.
      { at: 0, actor: `a${i}`, action: "play", clip: "idle", loop: true, layer: -1 },
      { at: 0, actor: `a${i}`, action: "pose", control: "view", value: c.view, duration: 0 },
      { at: 0, actor: `a${i}`, action: "pose", control: "emotion", value: c.emotion ?? "neutral", duration: 0 },
    ]),
  } as unknown as SceneDoc;
  const characters: Record<string, ToonDoc> = Object.fromEntries(used.map((id) => [id, docs[id]]));
  const frame = evaluateScene(await prepareScene(scene, { characters }), 0.5);
  const svg = join(OUT, file.replace(/\.png$/, ".svg"));
  writeFileSync(svg, frameToSVG(frame));
  execFileSync("rsvg-convert", ["-w", String(width ?? W), "-o", join(OUT, file), svg]);
  console.log("wrote", join(OUT, file));
}

await row("lineup.png", ids.map((id) => ({ character: id, view: "profile", label: LOOKS[id].name })));
await row("lineup-small.png", ids.map((id) => ({ character: id, view: "profile", label: "" })), { width: 360 });
for (const id of ids) await row(`turn-${id}.png`, views.map((v) => ({ character: id, view: v, label: v })), { cellW: 260 });
// Emotions read on the face: zoom in on the head and chest (the height comes from cartoonInfo).
for (const id of ids) {
  const height = cartoonInfo(docs[id], LOOKS[id], { style }).height;
  await row(`emotions-${id}.png`, EMOTIONS.map((e) => ({ character: id, view: "half", emotion: e, label: e })),
    { cellW: 300, H: 460, zoom: 1.6, focus: 640 - height * 0.8 });
}

try {
  execFileSync("magick", [...ids.map((id) => join(OUT, `emotions-${id}.png`)), "-background", "#f6efe0", "-gravity", "center", "-append", join(OUT, "emotions.png")]);
  execFileSync("magick", [join(OUT, "lineup.png"), ...ids.map((id) => join(OUT, `turn-${id}.png`)), join(OUT, "emotions.png"),
    "-background", "#f6efe0", "-gravity", "center", "-append", "-resize", "1800x>", join(OUT, "sheet.png")]);
  console.log("wrote", join(OUT, "emotions.png"), "and", join(OUT, "sheet.png"));
} catch {
  console.log("magick not found: the row PNGs are in", OUT);
}
