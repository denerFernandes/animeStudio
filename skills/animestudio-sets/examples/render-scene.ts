/**
 * Renders stills of a JSON scene (rigid bodies baked) so you can LOOK at the set, the props, the
 * light and the camera at chosen times.
 *
 *   npx tsx skills/animestudio-sets/examples/render-scene.ts [scene.json] [t1 t2 …]
 *
 * Default: hillside.scene.json at 0.1 1.0 1.6 3.4 5.5 s. Output: examples/out/<scene>-<t>.png.
 * Validate first: npx tsx packages/cli/src/bin.ts validate skills/animestudio-sets/examples/hillside.scene.json
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { type SceneDoc, type ToonDoc, evaluateScene, frameToSVG, parseScene } from "@anime-studio/core";
import { prepareScene } from "@anime-studio/rigid";

const here = import.meta.dirname;
const OUT = join(here, "out");
const [file = join(here, "hillside.scene.json"), ...times] = process.argv.slice(2);
const at = times.length ? times.map(Number) : [0.1, 1.0, 1.6, 3.4, 5.5];

const doc = JSON.parse(readFileSync(file, "utf8")) as SceneDoc;
// Character paths are relative to the scene file.
const characters = Object.fromEntries(
  Object.entries(doc.characters).map(([id, p]) => [id, JSON.parse(readFileSync(resolve(dirname(file), p), "utf8")) as ToonDoc]),
);
const scene = await prepareScene(parseScene(doc, { characters }), { characters });

mkdirSync(OUT, { recursive: true });
const name = basename(file).replace(/\.scene\.json$/, "");
for (const t of at) {
  const svg = join(OUT, `${name}-${t}.svg`);
  writeFileSync(svg, frameToSVG(evaluateScene(scene, t)));
  execFileSync("rsvg-convert", ["-w", String(Math.round(doc.width / 2)), "-o", svg.replace(/\.svg$/, ".png"), svg]);
  console.log(`out/${name}-${t}.png`);
}
