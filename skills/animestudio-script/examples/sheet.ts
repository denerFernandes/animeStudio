/**
 * Helpers shared by the examples: write documents, render a contact sheet of key frames.
 * Not an example on its own (imported by short.ts and director.ts).
 *
 * Needs `rsvg-convert` (librsvg) and `magick` (ImageMagick) on PATH for the contact sheet.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type SceneDoc, type ToonDoc, evaluateScene, frameToSVG } from "@anime-studio/core";
import { prepareScene } from "@anime-studio/rigid";

export const OUT = join(import.meta.dirname, "out");
const FONTS = ["/System/Library/Fonts/Supplemental/Arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "C:/Windows/Fonts/arial.ttf"];

export function writeJson(path: string, data: unknown): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
  console.log("wrote", path);
  return path;
}

/**
 * Renders `picks` ([scene, time, label]) to PNGs and tiles them 3 per row into `out`.
 * The scene docs are evaluated in memory with the given character docs.
 */
export async function contactSheet(
  picks: [SceneDoc, number, string][],
  characters: Record<string, ToonDoc>,
  out: string,
): Promise<string> {
  const work = join(dirname(out), "frames");
  mkdirSync(work, { recursive: true });
  const compiled = new Map<SceneDoc, Awaited<ReturnType<typeof prepareScene>>>();
  const files: string[] = [];
  for (const [i, [doc, t, label]] of picks.entries()) {
    if (!compiled.has(doc)) compiled.set(doc, await prepareScene(doc, { characters }));
    const svg = join(work, `k${i}.svg`);
    const png = join(work, `k${i}.png`);
    writeFileSync(svg, frameToSVG(evaluateScene(compiled.get(doc)!, t)));
    execFileSync("rsvg-convert", ["-w", "640", "-o", png, svg]);
    // Label each frame with its time and beat, so the sheet reads like a storyboard (skipped when
    // ImageMagick has no usable font).
    const font = FONTS.find((f) => existsSync(f));
    if (font) execFileSync("magick", [png, "-font", font, "-gravity", "south", "-background", "#222", "-fill", "white", "-pointsize", "18", "-splice", "0x28", "-annotate", "+0+4", `${t.toFixed(2)} s  ${label}`, png]);
    files.push(png);
  }
  // Rows of three, then the rows stacked (plain append: no font needed, unlike `montage`).
  const rows: string[] = [];
  for (let i = 0; i < files.length; i += 3) {
    const row = join(work, `row${i}.png`);
    execFileSync("magick", [...files.slice(i, i + 3), "-background", "#111", "+append", row]);
    rows.push(row);
  }
  execFileSync("magick", [...rows, "-background", "#111", "-append", out]);
  console.log("wrote", out);
  return out;
}
