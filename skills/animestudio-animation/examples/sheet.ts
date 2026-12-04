/**
 * Shared helpers for the animation examples: a plain set, a cast built by the kit, and a contact
 * sheet of key frames (evaluateScene → frameToSVG → rsvg-convert → magick montage).
 * Every output goes to `skills/animestudio-animation/examples/out/`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type SceneDoc, type ToonDoc, evaluateScene, frameToSVG } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter } from "@anime-studio/kit";
import { prepareScene } from "@anime-studio/rigid";

export const W = 1280;
export const H = 720;
/** Where the feet stand. */
export const FLOOR = 620;
export const OUT = join(import.meta.dirname, "out");
const FONTS = [
  "/System/Library/Fonts/Supplemental/Arial.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/TTF/DejaVuSans.ttf",
  "C:\\Windows\\Fonts\\arial.ttf",
];

/** Two generic looks; any `CartoonLook` works. */
export const LOOKS: Record<string, CartoonLook> = {
  ana: {
    name: "Ana", build: "woman", female: true, skin: "#c68863", hair: "ponytail", hairColor: "#3a2418",
    top: "tee", topColor: "#e2584a", bottom: "pants", bottomColor: "#34406b", shoes: "sneakers", shoeColor: "#f4f1ea",
  } as CartoonLook,
  ben: {
    name: "Ben", build: "man", skin: "#f0c8a8", hair: "sidePart", hairColor: "#5a3b22",
    top: "polo", topColor: "#3f8fd2", bottom: "pants", bottomColor: "#4a4038", shoes: "sneakers", shoeColor: "#2b2b2b",
  } as CartoonLook,
};

export const cast = (...ids: string[]): Record<string, ToonDoc> =>
  Object.fromEntries(ids.map((id) => [id, cartoonCharacter(LOOKS[id])]));

/** A flat room: a wall, a floor from FLOOR down, a ruler of ticks so sliding feet show. */
export const room = () => {
  const ticks = Array.from({ length: 17 }, (_, i) => `<path d="M${i * 80} ${FLOOR} v14" stroke="#b9a98f" stroke-width="3"/>`).join("");
  return `<rect x="0" y="0" width="${W}" height="${FLOOR}" fill="#f3ead8"/>
  <rect x="0" y="${FLOOR}" width="${W}" height="${H - FLOOR}" fill="#d8c7a6"/>
  <path d="M0 ${FLOOR} H${W}" stroke="#8c7a5c" stroke-width="4"/>${ticks}`;
};

/** A scene document with the room as its only layer. */
export const sceneDoc = (duration: number, extra: Partial<SceneDoc>): SceneDoc =>
  ({
    format: "toon-scene", version: 1, width: W, height: H, fps: 30, duration, background: "#f3ead8",
    camera: { x: W / 2, y: H / 2, zoom: 1 },
    layers: [{ id: "room", art: room() }],
    ...extra,
  }) as SceneDoc;

/**
 * Renders the frames at `times` and tiles them, labelled with their time (or `labels`), into `out/<name>.png`.
 * Returns the sheet's path. Look at it: a contact sheet is the only proof the motion reads.
 */
export async function contactSheet(doc: SceneDoc, characters: Record<string, ToonDoc>, times: number[], name: string, cols = 4, labels?: string[]) {
  const work = join(OUT, name);
  mkdirSync(work, { recursive: true });
  // prepareScene = compileScene + the rigid-body bake (needed for falls with physics props, harmless otherwise).
  const scene = await prepareScene(doc, { characters });
  const args: string[] = [];
  times.forEach((t, i) => {
    const svg = join(work, `f${i}.svg`), png = join(work, `f${i}.png`);
    writeFileSync(svg, frameToSVG(evaluateScene(scene, t)));
    execFileSync("rsvg-convert", ["-w", String(W / 2), "-h", String(H / 2), "-o", png, svg]);
    args.push("-label", labels?.[i] ?? `t=${t.toFixed(2)}s`, png);
  });
  const out = join(OUT, `${name}.png`);
  // ImageMagick needs a font file for the labels; without one found, the sheet is tiled unlabelled.
  const font = FONTS.find((f) => existsSync(f));
  const tiles = font ? args : args.filter((a, i) => a !== "-label" && args[i - 1] !== "-label");
  execFileSync("magick", ["montage", ...(font ? ["-font", font, "-pointsize", "18"] : []), ...tiles, "-tile", `${cols}x`, "-geometry", "+4+4", out]);
  console.log(out);
  return out;
}
