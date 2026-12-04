/**
 * Renders a scene or a sequence document to MP4 without a browser:
 * evaluate → frameToSVG → rsvg-convert (a pool of parallel jobs) → ffmpeg, plus the audio.
 *
 *   npx tsx render-video.ts [doc.json=hello.scene.json] [--frames N] [--jobs 8] [-o out/video.mp4]
 *
 * `doc.json` is a `*.scene.json` or a `*.sequence.json`. `--frames N` renders only the first N
 * frames (a quick check of the whole pipeline). Needs `rsvg-convert` and `ffmpeg` on PATH.
 * Run first-frame.ts once first for the bundled examples (it writes the character files they use).
 */
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs, promisify } from "node:util";
import {
  type CompiledScene, type LipsyncDoc, type RenderFrame, type SceneDoc, type SequenceDoc, type ToonDoc,
  compileSequence, evaluateScene, evaluateSequence, frameToSVG, sequenceAudio, validateScene, validateSequence,
} from "@anime-studio/core";
import { prepareScene } from "@anime-studio/rigid";

const run = promisify(execFile);
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { frames: { type: "string" }, jobs: { type: "string" }, out: { type: "string", short: "o" } },
});
const here = import.meta.dirname;
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

/** Loads a scene file with its assets (paths are relative to the scene file), validates and compiles it. */
async function loadScene(path: string): Promise<CompiledScene> {
  const base = dirname(path);
  const doc = readJson(path) as SceneDoc;
  // Absolute audio paths, so ffmpeg finds them whatever document the event comes from.
  doc.audio = Object.fromEntries(Object.entries(doc.audio ?? {}).map(([id, p]) => [id, resolve(base, p)]));
  const assets = {
    characters: Object.fromEntries(Object.entries(doc.characters ?? {}).map(([id, p]) => [id, readJson(resolve(base, p)) as ToonDoc])),
    lipsync: Object.fromEntries(Object.entries(doc.lipsync ?? {}).map(([id, p]) => [id, readJson(resolve(base, p)) as LipsyncDoc])),
  };
  const check = validateScene(doc, assets); // with assets: the script is compiled too
  for (const i of check.issues) console.log(`${i.severity} ${path} ${i.path}: ${i.message}`);
  if (!check.ok) process.exit(1);
  // prepareScene = compileScene + the rigid-body bake (props with a `body`). Always use it for renders.
  return prepareScene(doc, assets);
}

// One evaluable timeline, whatever the document kind.
const docPath = resolve(positionals[0] ?? join(here, "hello.scene.json"));
const root = readJson(docPath) as { format: string };
let width: number, height: number, fps: number, duration: number;
let frameAt: (t: number) => RenderFrame;
let sounds: { src: string; start: number; volume: number; trimStart?: number }[];
if (root.format === "toon-sequence") {
  const seqDoc = root as SequenceDoc;
  const check = validateSequence(seqDoc);
  for (const i of check.issues) console.log(`${i.severity} ${i.path}: ${i.message}`);
  if (!check.ok) process.exit(1);
  const scenes: Record<string, CompiledScene> = {};
  for (const [id, p] of Object.entries(seqDoc.scenes)) scenes[id] = await loadScene(resolve(dirname(docPath), p));
  const seq = compileSequence(seqDoc, { scenes });
  ({ width, height, fps, duration } = seq);
  frameAt = (t) => evaluateSequence(seq, t);
  sounds = sequenceAudio(seq); // already cut at shot boundaries (maxDuration is ignored here for brevity)
} else {
  const scene = await loadScene(docPath);
  ({ width, height, fps, duration } = scene);
  frameAt = (t) => evaluateScene(scene, t);
  sounds = scene.audio;
}

const total = Math.ceil(duration * fps - 1e-6); // like core's frameCount
const n = values.frames ? Math.min(total, Number(values.frames)) : total;
const jobs = Number(values.jobs ?? 8);
const work = join(here, "out", "frames");
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });

// Frames are pure functions of time, so any order and any parallelism is safe.
// SVG → PNG at the document's exact size (PNG, not JPEG: hard cartoon lines ring in JPEG).
let next = 0;
const start = Date.now();
await Promise.all(
  Array.from({ length: jobs }, async () => {
    while (next < n) {
      const i = next++;
      const name = join(work, String(i).padStart(5, "0"));
      writeFileSync(`${name}.svg`, frameToSVG(frameAt(i / fps)));
      await run("rsvg-convert", ["-w", String(width), "-h", String(height), "-o", `${name}.png`, `${name}.svg`]);
    }
  }),
);
console.log(`${n}/${total} frames in ${((Date.now() - start) / 1000).toFixed(1)} s`);

// Encode: x264, near lossless (CRF 14), yuv420p for players. Mix the audio events if any.
const out = resolve(values.out ?? join(here, "out", "video.mp4"));
mkdirSync(dirname(out), { recursive: true });
const seconds = n / fps;
const video = ["-framerate", String(fps), "-i", join(work, "%05d.png")];
const encode = ["-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p"];
const heard = sounds.filter((a) => a.start < seconds);
if (heard.length === 0) {
  execFileSync("ffmpeg", ["-y", "-v", "error", ...video, ...encode, out]);
} else {
  const inputs = heard.flatMap((a) => ["-ss", String(a.trimStart ?? 0), "-i", a.src]);
  const chains = heard.map((a, k) =>
    `[${k + 1}:a]aresample=44100,aformat=channel_layouts=stereo,volume=${a.volume},adelay=${Math.round(a.start * 1000)}:all=1[a${k}]`);
  const mix = `${chains.join(";")};${heard.map((_, k) => `[a${k}]`).join("")}amix=inputs=${heard.length}:normalize=0:duration=longest,apad,atrim=0:${seconds.toFixed(3)}[a]`;
  execFileSync("ffmpeg", ["-y", "-v", "error", ...video, ...inputs, "-filter_complex", mix,
    "-map", "0:v", "-map", "[a]", ...encode, "-c:a", "aac", "-b:a", "192k", out]);
}
console.log(out);
