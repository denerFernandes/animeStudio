import { describe, expect, it } from "vitest";
import { parsePath } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter } from "../src";

/** Width and height of a path as drawn (its curves sampled). */
function size(d: string): [number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const sp of parsePath(d)) {
    let p = sp.start;
    for (const [c1, c2, e] of sp.segments) {
      for (let t = 0; t <= 1.0001; t += 0.05) {
        const mt = 1 - t, w = [mt ** 3, 3 * mt * mt * t, 3 * mt * t * t, t ** 3];
        const x = w[0] * p[0] + w[1] * c1[0] + w[2] * c2[0] + w[3] * e[0], y = w[0] * p[1] + w[1] * c1[1] + w[2] * c2[1] + w[3] * e[1];
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      p = e;
    }
  }
  return [x1 - x0, y1 - y0];
}

const base = { skin: "#f1c7a3", hair: "sidePart", hairColor: "#4a3020", top: "tee", topColor: "#c33333", bottom: "pants", bottomColor: "#333355", shoes: "sneakers" } as const;
const BUILDS: Partial<CartoonLook>[] = [{ build: "man" }, { build: "woman", female: true, hair: "bob" }, { build: "elder", hair: "receding" }, { build: "kid", hair: "bowl" }];
type Part = { id: string; base: string; shapes: Record<string, string> };

describe("a mouth that reads in profile (modern)", () => {
  for (const b of BUILDS) {
    it(`${b.build}: open visemes are a clear share of the head, rest stays small; front unchanged`, () => {
      const doc = cartoonCharacter({ name: b.build!, ...base, ...b } as CartoonLook) as unknown as { parts: Part[]; meta: { anatomy: { body: { head: number } } } };
      const head = doc.meta.anatomy.body.head * 2;
      const mouth = (suffix: string) => doc.parts.find((p) => p.id === `mouth${suffix}`)!;
      // `profile` (three-quarter, the main view) and `q50`.
      for (const suffix of ["", "U"]) {
        const m = mouth(suffix);
        const h = (k: string) => size(k === "rest" ? m.base : m.shapes[k])[1] / head;
        const w = (k: string) => size(k === "rest" ? m.base : m.shapes[k])[0] / head;
        expect(h("D"), `${b.build} ${suffix} D`).toBeGreaterThanOrEqual(0.1);
        for (const k of ["C", "E", "H"]) expect(h(k), `${b.build} ${suffix} ${k}`).toBeGreaterThanOrEqual(0.06);
        expect(h("rest"), `${b.build} ${suffix} rest`).toBeLessThan(h("D") * 0.35);
        expect(h("A"), `${b.build} ${suffix} A (closed)`).toBeLessThan(0.03);
        // Wide enough to read as a mouth, not a dot.
        expect(w("rest"), `${b.build} ${suffix} width`).toBeGreaterThan(0.18);
        // The smile and the frown bend the line (a corner up, a corner down).
        expect(h("smile"), `${b.build} ${suffix} smile`).toBeGreaterThan(h("rest") * 2);
        expect(h("frown"), `${b.build} ${suffix} frown`).toBeGreaterThan(h("rest"));
      }
      // Facing the camera: the mouths as before (D about 7% of the head, nearly 30% wide).
      const f = mouth("F");
      expect(size(f.shapes.D)[1] / head).toBeLessThan(0.08);
      expect(size(f.base)[0] / head).toBeGreaterThan(0.25);
    });
  }
});
