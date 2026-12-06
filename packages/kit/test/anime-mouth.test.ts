import { describe, expect, it } from "vitest";
import { parsePath } from "@anime-studio/core";
import { type CartoonLook, ANIME_GAPE, ANIME_REGISTERS, cartoonCharacter, cupFrame, mouthInside, mouthPath, mouthShapes } from "../src";

type Doc = Record<string, any>;
type Pt = [number, number];

/** Points along a path's curves (every subpath, 12 a segment). */
const sample = (d: string): Pt[] =>
  parsePath(d).flatMap((sp) => {
    const out: Pt[] = [];
    let p0 = sp.start;
    for (const [c1, c2, e] of sp.segments) {
      for (let k = 0; k <= 12; k++) {
        const t = k / 12, mt = 1 - t;
        out.push([0, 1].map((i) => mt ** 3 * p0[i] + 3 * mt * mt * t * c1[i] + 3 * mt * t * t * c2[i] + t ** 3 * e[i]) as Pt);
      }
      p0 = e;
    }
    return out;
  });
const box = (p: Pt[]) => {
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0 };
};
/** How much of its bounding box a closed shape fills (a pointed lens about a half, a cup three quarters). */
const fill = (p: Pt[]) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i][0] * q[1] - q[0] * p[i][1];
  }
  const b = box(p);
  return Math.abs(a) / 2 / (b.w * b.h);
};
const part = (doc: Doc, id: string) => doc.parts.find((p: Doc) => p.id === id);

const L: Pt = [0, 0], R: Pt = [20, 0];
const cup = { shape: "cup" as const, visemes: "japanese" as const, symmetric: true };

describe("the cup mouth (MouthStyle.shape)", () => {
  it("leaves the lens as it was", () => {
    expect(mouthPath(L, R, 10, 0, 0)).toBe("M0 0 Q10 -1.5 20 0 Q10 14 0 0 Z");
    expect(mouthShapes(L, R, 1).shapes.D).toMatch(/^M[^C]*Q[^C]*Q[^C]*Z$/);
  });
  it("draws a flat top lip over a round U, as deep as the lens and between the same corners", () => {
    const lens = mouthShapes(L, R, 1, { visemes: "japanese", symmetric: true }), c = mouthShapes(L, R, 1, cup);
    for (const k of ["B", "C", "D", "grin"] as const) {
      const a = box(sample(lens.shapes[k])), b = box(sample(c.shapes[k]));
      expect(c.shapes[k], k).toMatch(/^M[^Q]*C[^Q]*C[^Q]*Z$/);
      expect(b.w, k).toBeCloseTo(a.w, 1);
      expect(b.y1, k).toBeCloseTo(a.y1, 1);
      // (i is a slot too thin to tell a cup from a lens.)
      if (k !== "B") expect(fill(sample(c.shapes[k])), k).toBeGreaterThan(fill(sample(lens.shapes[k])) + 0.08);
      if (k === "C" || k === "D") expect(fill(sample(c.shapes[k])), k).toBeGreaterThan(0.68);
    }
    // The open "a": the top lip within a sixth of the opening of flat.
    const f = cupFrame(L, R, 24, 0.2, 0.14, cup);
    expect(Math.abs(f.top - f.my)).toBeLessThan((f.bot - f.top) / 6);
    // A round mouth (o) arches its top lip too: an oval, the corners near its middle height.
    const o = box(sample(c.shapes.E)), e = cupFrame(L, R, 18, -0.1, 0.46, cup);
    expect(e.my - o.y0).toBeGreaterThan(o.h * 0.25);
    expect(fill(sample(c.shapes.E))).toBeGreaterThan(0.7);
    // The smile is a closed line; every shape keeps the base's commands (they morph).
    expect(box(sample(c.shapes.smile)).h).toBeLessThan(box(sample(lens.shapes.smile)).h);
    for (const d of Object.values(c.shapes)) expect(d.replace(/[-\d. ]/g, "")).toBe(c.base.replace(/[-\d. ]/g, ""));
  });
  it("keeps a named shape as the lens, in the cup's commands", () => {
    const lens = mouthShapes(L, R, 1, { symmetric: true }), kept = mouthShapes(L, R, 1, { shape: "cup", symmetric: true, lens: ["grin"] });
    expect(kept.shapes.grin).toMatch(/^M[^Q]*C[^Q]*C[^Q]*Z$/);
    const a = sample(lens.shapes.grin), b = sample(kept.shapes.grin);
    for (let i = 0; i < a.length; i++) {
      expect(b[i][0]).toBeCloseTo(a[i][0], 1);
      expect(b[i][1]).toBeCloseTo(a[i][1], 1);
    }
    expect(fill(sample(kept.shapes.D))).toBeGreaterThan(0.68);
  });
  it("draws the teeth as one even band under the top lip, none in a round mouth, and the tongue across the bottom", () => {
    const inside = mouthInside(L, R, 1, cup), f = cupFrame(L, R, 14, 0.8, 0.05, cup);
    // (e: the band's lower edge a tooth below the lip all along — the same drop at the corners and in the middle.)
    const band = parsePath(inside.teeth.shapes.C)[0], low = sample(inside.teeth.shapes.C).slice(13);
    const drop = band.start[1] - f.l[1];
    expect(drop).toBeGreaterThan(2);
    expect(Math.max(...low.map((p) => p[1])) - f.top).toBeCloseTo(drop, 0);
    for (const k of ["E", "F", "G"]) expect(box(sample(inside.teeth.shapes[k])).h, k).toBe(0);
    const tongue = box(sample(inside.tongue.shapes.D)), a = cupFrame(L, R, 24, 0.2, 0.14, cup);
    expect(tongue.y0).toBeGreaterThan(a.top + (a.bot - a.top) * 0.5);
    expect(tongue.y0).toBeLessThan(a.bot);
    expect(box(sample(inside.tongue.base)).h).toBe(0);
  });
});

const girl: CartoonLook = { name: "Girl", build: "kid", female: true, skin: "#f3c9a5", hair: "animePonytail", hairColor: "#3a2440", eyeColor: "#3f7fd0", top: "tee", topColor: "#ff6b5b", bottom: "shorts", bottomColor: "#2d3e74", shoes: "sneakers" };
const man: CartoonLook = { name: "Man", build: "man", skin: "#f3cfae", hair: "animeShort", hairColor: "#2a2a30", top: "jacket", topColor: "#2f4f8a", top2: "#e8e2d0", bottom: "pants", bottomColor: "#3a3a44", shoes: "sneakers" };
const docs = ANIME_REGISTERS.flatMap((anime) => [girl, man].map((look) => [`${anime} ${look.name}`, cartoonCharacter(look, { style: "anime", anime }) as unknown as Doc] as const));
const modern = cartoonCharacter(girl, { style: "modern" }) as unknown as Doc;

describe("anime mouths on a face (every register)", () => {
  it("are cups with a fine lip line; other styles keep the lens", () => {
    for (const [name, d] of docs) {
      for (const id of ["mouth", "mouthF", "mouthH", "mouthV"]) {
        const m = part(d, id);
        expect(m.base, `${name} ${id}`).toMatch(/^M[^Q]*C[^Q]*C[^Q]*Z$/);
        expect(fill(sample(m.shapes.D)), `${name} ${id} a`).toBeGreaterThan(0.66);
      }
      expect(d.meta.anatomyIssues.filter((x: Doc) => x.severity === "error"), name).toEqual([]);
    }
    const [tv, adv, film] = [docs[0][1], docs[2][1], docs[4][1]];
    expect(part(tv, "mouth").strokeWidth / part(modern, "mouth").strokeWidth).toBeLessThan(0.75);
    expect(part(film, "mouth").strokeWidth).toBeCloseTo(1.26, 2);
    expect(part(adv, "mouth").strokeWidth).toBeCloseTo(1.74, 1);
    expect(part(modern, "mouthF").base).toMatch(/^M[^C]*Q[^C]*Q[^C]*Z$/);
  }, 60_000);
  it("keep a readable width on a face turned away: the near corner moves out over the cheek", () => {
    for (const [name, d] of docs) {
      const front = box(sample(part(d, "mouthF").base)).w;
      for (const id of ["mouthH", "mouth", "mouthU", "mouthV", "mouthW", "mouthS"]) {
        const m = part(d, id);
        if (!m) continue;
        expect(box(sample(m.base)).w, `${name} ${id}`).toBeGreaterThan(front * 0.42);
        // (The open "a" is a shape there too, never a dot on the face's edge.)
        expect(box(sample(m.shapes.D)).w, `${name} ${id} a`).toBeGreaterThan(front * 0.4);
      }
    }
  });
  it("gape is the small shock mouth inside the face: wider than tall, no teeth, a small tongue, the chin barely dropping", () => {
    expect(ANIME_GAPE).toEqual({ drop: 0.08, width: 0.38, height: 0.72, tongue: 0.6 });
    for (const [name, d] of docs) {
      // (The mouth at rest, seen from the front, is 0.3 head radius wide.)
      const u = box(sample(part(d, "mouthF").base)).w / 0.3;
      for (const s of ["F", "H", "", "V"]) {
        const mouth = part(d, `mouth${s}`), line = part(d, `jawLine${s}`);
        const open = sample(mouth.shapes.gape), b = box(open);
        const jaw0 = box(sample(line.base)), jaw1 = box(sample(line.shapes.gape));
        // Small to medium, never a slit and never taller than wide.
        expect(b.w, `${name} ${s}`).toBeGreaterThan(u * 0.16);
        expect(b.w, `${name} ${s}`).toBeLessThan(u * 0.5);
        expect(b.h, `${name} ${s}`).toBeGreaterThan(b.w * 0.5);
        expect(b.h, `${name} ${s}`).toBeLessThan(b.w * 1.1);
        // A soft trapezoid: a flat top lip, filling its box.
        expect(fill(open), `${name} ${s}`).toBeGreaterThan(0.66);
        // The face keeps its outline: the jaw no wider, the chin a little lower, the mouth well above it.
        expect(jaw1.w, `${name} ${s}`).toBeLessThan(jaw0.w + 1);
        expect(jaw1.y1, `${name} ${s}`).toBeGreaterThan(jaw0.y1 + 0.5);
        expect(jaw1.y1 - jaw0.y1, `${name} ${s}`).toBeLessThan(u * 0.12);
        expect(b.y1, `${name} ${s}`).toBeLessThan(jaw1.y1 - u * 0.08);
        // A small tongue at the bottom, no cel shadow on the jaw.
        const tongue = box(sample(part(d, `tongue${s}`).shapes.gape));
        expect(tongue.w, `${name} ${s}`).toBeLessThan(b.w * 0.6);
        expect(part(d, `jawShade${s}`), `${name} ${s}`).toBeUndefined();
      }
    }
    // tv shows no teeth in the gape; every register's fear opens the mouth a little.
    const tv = docs[0][1];
    expect(part(tv, "teethF").shapes.gape).toBe(part(tv, "teethF").base);
    for (const [name, d] of docs) expect(d.controls.emotion.poses.scared["parts.mouth.morph.D"], name).toBeCloseTo(0.4);
    expect(modern.controls.emotion.poses.scared["parts.mouth.morph.D"]).toBeUndefined();
    // Other styles keep the cartoon gape: a mouth as wide as the head.
    const m = box(sample(part(modern, "mouthF").shapes.gape)), j = box(sample(part(modern, "jawLineF").base));
    expect(m.w).toBeGreaterThan(j.w * 0.62);
  });
});
