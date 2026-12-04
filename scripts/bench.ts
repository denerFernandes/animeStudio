/**
 * Per-frame cost benchmark: times `evaluateScene` and `frameToSVG` separately (median and p95, ms/frame)
 * on representative shots of the example videos. No rasterising.
 *
 *   pnpm bench                     (a table)
 *   pnpm bench --json              (the results as JSON on stdout)
 *   pnpm bench --frames 30         (frames per scene, default 60)
 *   pnpm bench --only dialogue     (scenes whose name contains the text)
 *
 * Profile it with `node --import tsx --cpu-prof scripts/bench.ts`.
 */
import { evaluateScene, frameToSVG, type SceneDoc } from "@anime-studio/core";
import { prepareScene } from "@anime-studio/rigid";
import * as promo from "../examples/promo/shots";
import * as whatsNew from "../examples/whats-new/shots";

const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const json = args.includes("--json");
const FRAMES = Number(flag("--frames") ?? 60);
const only = flag("--only");

/** The benchmark scenes: [name, doc, characters]. */
const CASES: [string, SceneDoc, typeof promo.characters][] = [
  ["dialogue (promo talk, 2 chars)", promo.shots[2], promo.characters],
  ["walk (promo walks)", promo.shots[3], promo.characters],
  ["lighting + fx (promo night)", promo.shots[5], promo.characters],
  ["fx + impact (promo fight)", promo.shots[4], promo.characters],
  ["run (whats-new run)", whatsNew.shots[4], whatsNew.characters],
  ["turnaround (whats-new look)", whatsNew.shots[1], whatsNew.characters],
];

const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const r = (x: number) => Math.round(x * 100) / 100;

interface Result { scene: string; frames: number; evalMedian: number; evalP95: number; svgMedian: number; svgP95: number; totalMedian: number; totalP95: number; svgKB: number }
const results: Result[] = [];

for (const [name, doc, characters] of CASES) {
  if (only && !name.includes(only)) continue;
  const scene = await prepareScene(doc, { characters });
  const times = Array.from({ length: FRAMES }, (_, i) => (i / FRAMES) * doc.duration);
  // Warm-up: one pass so lazy setup and the JIT are not charged to the first frames.
  for (const t of times.slice(0, 5)) frameToSVG(evaluateScene(scene, t));
  const ev: number[] = [], sv: number[] = [], tot: number[] = [];
  let bytes = 0;
  for (const t of times) {
    const a = performance.now();
    const frame = evaluateScene(scene, t);
    const b = performance.now();
    const svg = frameToSVG(frame);
    const c = performance.now();
    ev.push(b - a); sv.push(c - b); tot.push(c - a); bytes += svg.length;
  }
  results.push({
    scene: name, frames: FRAMES,
    evalMedian: r(quantile(ev, 0.5)), evalP95: r(quantile(ev, 0.95)),
    svgMedian: r(quantile(sv, 0.5)), svgP95: r(quantile(sv, 0.95)),
    totalMedian: r(quantile(tot, 0.5)), totalP95: r(quantile(tot, 0.95)),
    svgKB: r(bytes / FRAMES / 1024),
  });
}

if (json) {
  console.log(JSON.stringify({ node: process.version, frames: FRAMES, results }, null, 2));
} else {
  const head = ["scene", "eval med", "eval p95", "svg med", "svg p95", "total med", "total p95", "KB/frame"];
  const rows = results.map((x) => [x.scene, x.evalMedian, x.evalP95, x.svgMedian, x.svgP95, x.totalMedian, x.totalP95, x.svgKB].map(String));
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
  const line = (cells: string[]) => cells.map((c, i) => (i ? c.padStart(w[i]) : c.padEnd(w[i]))).join("  ");
  console.log(`ms per frame, ${FRAMES} frames per scene, Node ${process.version}`);
  console.log(line(head));
  console.log(w.map((n) => "-".repeat(n)).join("  "));
  for (const row of rows) console.log(line(row));
}
