import { validateToon } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { BUILDERS } from "../src/project/schema";
import { buildCharacter } from "../src/workspaces/cast/build";
import { BUILDER_DESCS, BUILDER_ORDER, type LookField, lookForSource, normalizeLook, randomLook, seeded, setField, validValue, visibleFields } from "../src/workspaces/cast/looks";
import { summarizeRig, thumbnailSvg, turnaroundRow } from "../src/workspaces/cast/render";

const SLOW = 120_000;

const allFields = (fields: LookField[]): LookField[] => fields.flatMap((f) => (f.kind === "object" ? [f, ...f.fields] : [f]));

describe("cast look descriptions", () => {
  it("describe every builder of the manifest", () => {
    expect([...BUILDER_ORDER].sort()).toEqual([...BUILDERS].sort());
  });

  it("have unique keys per target, options with unique values, defaults in range", () => {
    for (const b of BUILDER_ORDER) {
      const d = BUILDER_DESCS[b];
      const keys = d.fields.map((f) => `${f.target ?? "look"}:${f.key}`);
      expect(new Set(keys).size, b).toBe(keys.length);
      for (const f of allFields(d.fields)) {
        if (f.kind === "enum" || f.kind === "multi") {
          expect(f.options.length, `${b}.${f.key}`).toBeGreaterThan(0);
          expect(new Set(f.options.map((o) => o.value)).size, `${b}.${f.key}`).toBe(f.options.length);
        }
        if (f.kind === "number") expect(f.default >= f.min && f.default <= f.max, `${b}.${f.key}`).toBe(true);
        if (f.kind === "enum" && f.defaultValue !== undefined) expect(f.options.map((o) => o.value), `${b}.${f.key}`).toContain(f.defaultValue);
        if (f.kind === "color" || f.kind === "flagOrColor") expect(validValue({ ...f, kind: "color", optional: false } as LookField, f.fallback), `${b}.${f.key}`).toBe(true);
      }
    }
  });

  it("default looks, presets and random looks hold only valid values", () => {
    for (const b of BUILDER_ORDER) {
      const d = BUILDER_DESCS[b];
      const looks = [d.defaultLook, ...d.presets.map((p) => p.look), ...Array.from({ length: 40 }, (_, i) => randomLook(b, seeded(i + 1)))];
      for (const look of looks) {
        for (const f of d.fields.filter((x) => (x.target ?? "look") === "look")) expect(validValue(f, look[f.key]), `${b}.${f.key} = ${JSON.stringify(look[f.key])}`).toBe(true);
        expect(normalizeLook(b, look).fixed, b).toEqual([]);
      }
      for (const p of d.presets) for (const f of d.fields.filter((x) => x.target === "options")) expect(validValue(f, { ...d.defaultOptions, ...p.options }[f.key]), `${b} preset ${p.id} ${f.key}`).toBe(true);
    }
  });

  it("randomize is repeatable with a seed", () => {
    for (const b of BUILDER_ORDER) expect(randomLook(b, seeded(7))).toEqual(randomLook(b, seeded(7)));
  });

  it("normalizeLook repairs stored looks: bad enums, colours and numbers, keeping unknown keys", () => {
    const n = normalizeLook("cartoon", { build: "giant", hair: "bowl", skin: "pink", hairColor: "#123", top: "tee", topColor: "#fff", bottom: "pants", bottomColor: "#000", shoes: "boots", heavy: 3, nose: "beak", glasses: "monocle", custom: 1 }, { style: "pastel", pitch: -5 });
    expect(n.look.build).toBe("kid"); // the builder's default
    expect(n.look.skin).toBe("#f1c9a5");
    expect(n.look.shoes).toBe("sneakers");
    expect(n.look.heavy).toBe(1); // clamped
    expect("nose" in n.look).toBe(false); // an optional value that is not valid is dropped
    expect("glasses" in n.look).toBe(false);
    expect(n.look.custom).toBe(1);
    expect(n.options.style).toBe("cartoon");
    expect(n.options.pitch).toBe(0);
    expect(n.fixed.sort()).toEqual(["build", "glasses", "heavy", "nose", "pitch", "shoes", "skin", "style"].sort());
  });

  it("fills required fields a stored look leaves out from the builder's defaults", () => {
    const n = normalizeLook("blob", {});
    expect(n.look.color).toBe("#7fb8e6");
    expect(n.fixed).toEqual([]);
    expect(normalizeLook("animal", { color: "#000" }).look.species).toBe("dog");
  });

  it("setField writes the look or the options and removes unset values", () => {
    const d = BUILDER_DESCS.cartoon;
    const style = d.fields.find((f) => f.key === "style")!;
    const nose = d.fields.find((f) => f.key === "nose")!;
    const a = setField(style, { nose: "round" }, { style: "modern" }, "flat");
    expect(a.options.style).toBe("flat");
    const b = setField(nose, a.look, a.options, undefined);
    expect(b.look).toEqual({});
  });

  it("shows dependent fields only when they apply", () => {
    const keys = (look: Record<string, unknown>, o: Record<string, unknown> = {}) => visibleFields("cartoon", look, o).map((f) => f.key);
    expect(keys({ hair: "bowl" })).not.toContain("hairLine");
    expect(keys({ hair: "buzz" })).toContain("hairLine");
    expect(keys({}, { style: "modern" })).not.toContain("anime");
    expect(keys({}, { style: "anime" })).toContain("anime");
  });

  it("lookForSource names the look after the id and drops unset keys", () => {
    expect(lookForSource("pip", { name: "Old", color: "#fff", spots: undefined })).toEqual({ name: "pip", color: "#fff" });
  });
});

describe("cast builds (the kit, validated by the engine)", () => {
  for (const b of BUILDERS) {
    it(
      `${b}: the default look and every preset build valid characters`,
      () => {
        const d = BUILDER_DESCS[b];
        const looks = [{ id: "default", look: d.defaultLook, options: d.defaultOptions }, ...d.presets.map((p) => ({ id: p.id, look: p.look, options: { ...d.defaultOptions, ...p.options } }))];
        for (const l of looks) {
          const doc = buildCharacter(b, `t-${l.id}`, l.look, l.options);
          const v = validateToon(doc);
          expect(v.issues.filter((i) => i.severity === "error"), `${b} ${l.id}`).toEqual([]);
          expect(v.ok, `${b} ${l.id}`).toBe(true);
          expect(doc.name).toBe(`t-${l.id}`);
        }
      },
      SLOW,
    );
  }

  it(
    "random looks of the fast builders build valid characters",
    () => {
      for (const b of ["animal", "bird", "blob", "livingProp"] as const) {
        for (let i = 1; i <= 8; i++) {
          const doc = buildCharacter(b, "r", randomLook(b, seeded(i)));
          expect(validateToon(doc).ok, `${b} seed ${i}`).toBe(true);
        }
      }
    },
    SLOW,
  );

  it(
    "random cartoon looks build valid characters",
    () => {
      for (let i = 1; i <= 3; i++) expect(validateToon(buildCharacter("cartoon", "r", randomLook("cartoon", seeded(i * 11)))).ok, `seed ${i * 11}`).toBe(true);
    },
    SLOW,
  );
});

describe("cast stills", () => {
  it("summarize a rig and draw its thumbnail and a turnaround row", () => {
    const doc = buildCharacter("animal", "rex", { species: "dog", color: "#b07030" });
    const s = summarizeRig(doc);
    expect(s.views).toEqual(expect.arrayContaining(["front", "back"]));
    expect(s.emotions).toContain("happy");
    expect(s.clips.map((c) => c.name)).toContain("walk");
    expect(s.palette.length).toBeGreaterThan(0);
    const svg = thumbnailSvg(doc, { width: 120, height: 150 });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('width="120"');
    const row = turnaroundRow(doc, { views: ["front", "profile", "back"], emotion: "happy", width: 100, height: 130 });
    expect(row).toHaveLength(3);
    expect(new Set(row).size).toBe(3); // three different drawings
  });

  it("draws a rig without views as one cell", () => {
    const doc = buildCharacter("blob", "gloop", { color: "#7fb8e6" });
    expect(summarizeRig(doc).views).toEqual([]);
    expect(turnaroundRow(doc, { views: [], emotion: null })).toHaveLength(1);
  });
});
