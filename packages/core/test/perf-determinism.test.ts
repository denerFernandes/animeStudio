/**
 * The per-frame caches never change a frame: the benchmark scenes (`scripts/bench.ts`) are rendered
 * in order, in reverse and shuffled — each order on a freshly prepared scene, so every cache starts
 * cold — and every SVG must hash to the golden set captured from the code before the caches.
 *
 * Regenerate the golden set (only when a change is meant to alter the pictures):
 *   UPDATE_GOLDEN=1 pnpm vitest run packages/core/test/perf-determinism.test.ts
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type CompiledScene, type SceneDoc, type ToonDoc, evaluateScene, frameToSVG, seededRandom } from "../src";
import { hypot3 } from "../src/fastmath";

const GOLDEN = new URL("./fixtures/perf-golden.json", import.meta.url);
const FRAMES = 20;
const update = !!process.env.UPDATE_GOLDEN;

// The kit, rigid and the examples depend on core, so they are test-only dynamic imports.
const { prepareScene } = await import("../../rigid/src");
const promo = await import("../../../examples/promo/shots");
const whatsNew = await import("../../../examples/whats-new/shots");
const CASES: Record<string, [SceneDoc, Record<string, ToonDoc>]> = {
  dialogue: [promo.shots[2], promo.characters],
  walk: [promo.shots[3], promo.characters],
  night: [promo.shots[5], promo.characters],
  fight: [promo.shots[4], promo.characters],
  run: [whatsNew.shots[4], whatsNew.characters],
  look: [whatsNew.shots[1], whatsNew.characters],
};

const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
/** Frame times spread over the shot, off the frame grid too (an odd step), so held and moving frames both appear. */
const times = (doc: SceneDoc) => Array.from({ length: FRAMES }, (_, i) => Math.round(((i + 0.37) / FRAMES) * doc.duration * 1000) / 1000);
/** A fixed shuffle (a seeded Fisher–Yates), so a failure reproduces. */
function shuffled<T>(xs: T[], seed: number): T[] {
  const a = [...xs];
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const render = (scene: CompiledScene, order: number[], ts: number[]) => {
  const out: string[] = new Array(ts.length);
  for (const i of order) out[i] = sha(frameToSVG(evaluateScene(scene, ts[i])));
  return out;
};

describe("hypot3", () => {
  it("is Math.hypot bit for bit on this engine", () => {
    const rnd = seededRandom("hypot3");
    const pick = (): number => {
      const k = rnd();
      if (k < 0.04) return [0, -0, 1, -1, 1e-320, -5e-324, 1e300, Number.MAX_VALUE][Math.floor(rnd() * 8)];
      return (rnd() - 0.5) * 10 ** (rnd() * 12 - 4);
    };
    let bad = 0;
    for (let n = 0; n < 300000; n++) {
      const a = pick(), b = pick(), c = pick();
      if (!Object.is(hypot3(a, b, c), Math.hypot(a, b, c))) bad++;
    }
    for (const t of [[NaN, 1, 2], [Infinity, NaN, 1], [NaN, -Infinity, 0], [0, 0, 0], [-0, -0, -0], [3, 4, 12]] as [number, number, number][])
      if (!Object.is(hypot3(...t), Math.hypot(...t))) bad++;
    expect(bad).toBe(0);
  });
});

const golden: Record<string, string[]> = update ? {} : JSON.parse(readFileSync(GOLDEN, "utf8"));

describe("per-frame caches keep frames byte-identical in any order", () => {
  for (const [name, [doc, characters]] of Object.entries(CASES)) {
    it(name, async () => {
      const ts = times(doc);
      const idx = ts.map((_, i) => i);
      const forward = render(await prepareScene(doc, { characters }), idx, ts);
      if (update) { golden[name] = forward; return; }
      expect(forward).toEqual(golden[name]);
      expect(render(await prepareScene(doc, { characters }), [...idx].reverse(), ts)).toEqual(golden[name]);
      expect(render(await prepareScene(doc, { characters }), shuffled(idx, 7), ts)).toEqual(golden[name]);
      // Two scenes prepared from the same document, interleaved frame by frame, share nothing that leaks.
      const a = await prepareScene(doc, { characters }), b = await prepareScene(doc, { characters });
      const mixed = shuffled(idx, 11).map((i, k) => sha(frameToSVG(evaluateScene(k % 2 ? a : b, ts[i]))));
      expect(mixed).toEqual(shuffled(idx, 11).map((i) => golden[name][i]));
    }, 180000);
  }
  if (update) it("writes the golden set", () => { writeFileSync(GOLDEN, JSON.stringify(golden, null, 1) + "\n"); });
});
