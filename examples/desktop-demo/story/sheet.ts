/**
 * Check sheets: stills of the scenes (or of the film) at chosen times, labelled, in a grid.
 *
 *   pnpm tsx examples/desktop-demo/story/sheet.ts shot <scene> 0.5,2,4 [name]   scene times → out/sheet-<name|scene>.png
 *   pnpm tsx examples/desktop-demo/story/sheet.ts film 1,5,9 [name]              film times → out/sheet-<name|film>.png
 *
 * Reads the project folder (build.ts writes it); stills are 640 px wide (PW=… to change).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type SceneDoc, type SequenceDoc, type ToonDoc, compileScene, compileSequence, evaluateScene, evaluateSequence, frameToSVG } from "@anime-studio/core";
import { Rasterizer } from "../../../packages/cli/src/index";
import { OUT, PROJECT } from "./build";

const PW = Number(process.env.PW ?? 640);
const raster = new Rasterizer({ width: PW, height: Math.round((PW * 9) / 16) });
const tmp = join(OUT, "tmp");
mkdirSync(tmp, { recursive: true });

const readJson = <T>(rel: string): T => JSON.parse(readFileSync(join(PROJECT, rel), "utf8")) as T;
const chars = new Map<string, ToonDoc>();
function assetsOf(doc: SceneDoc) {
  const characters: Record<string, ToonDoc> = {};
  for (const [id, ref] of Object.entries(doc.characters)) {
    const file = ref.replace(/^\.\.\//, "");
    if (!chars.has(file)) chars.set(file, readJson<ToonDoc>(file));
    characters[id] = chars.get(file)!;
  }
  return { characters };
}
export const sceneOf = (id: string) => readJson<SceneDoc>(`scenes/${id}.scene.json`);

/** Renders labelled stills in a grid. */
export function sheet(frames: { svg: string; label: string }[], file: string, cols = Number(process.env.COLS ?? 3)) {
  const files = frames.map((f, i) => {
    const png = join(tmp, `f${i}.png`);
    writeFileSync(png, raster.png(f.svg));
    const lab = join(tmp, `l${i}.png`);
    execFileSync("magick", [png, "-gravity", "NorthWest", "-fill", "#ffffffd0", "-draw", `rectangle 0,0 ${PW},26`, "-fill", "#1d1b26", "-font", "/System/Library/Fonts/Supplemental/Arial.ttf", "-pointsize", "16", "-annotate", "+8+5", f.label, lab]);
    return lab;
  });
  const rows: string[] = [];
  for (let i = 0; i < files.length; i += cols) {
    const r = join(tmp, `row${i}.png`);
    execFileSync("magick", [...files.slice(i, i + cols), "-bordercolor", "#1d1b26", "-border", "3", "+append", r]);
    rows.push(r);
  }
  execFileSync("magick", [...rows, "-append", file]);
  console.log(file);
}

export function sceneFrames(id: string, times: number[]) {
  const doc = sceneOf(id);
  const sc = compileScene(doc, assetsOf(doc));
  return times.map((t) => ({ svg: frameToSVG(evaluateScene(sc, Math.min(t, sc.duration - 0.001))), label: `${id} @ ${t.toFixed(2)} s (scene)` }));
}

export function filmFrames(times: number[]) {
  const seq = readJson<SequenceDoc>("sequences/the-queue.sequence.json");
  const scenes = Object.fromEntries(Object.keys(seq.scenes).map((id) => {
    const doc = sceneOf(id);
    return [id, { doc, assets: assetsOf(doc) }];
  }));
  const compiled = compileSequence(seq, { scenes } as never);
  return times.map((t) => ({ svg: frameToSVG(evaluateSequence(compiled, t)), label: `film @ ${t.toFixed(2)} s` }));
}

const [mode = "all", a1, a2, a3] = process.argv.slice(2);
const nums = (s?: string) => (s ?? "0.5").split(",").map(Number);
if (mode === "shot") sheet(sceneFrames(a1, nums(a2)), join(OUT, `sheet-${a3 ?? a1}.png`));
else if (mode === "film") sheet(filmFrames(nums(a1)), join(OUT, `sheet-${a2 ?? "film"}.png`), 4);
