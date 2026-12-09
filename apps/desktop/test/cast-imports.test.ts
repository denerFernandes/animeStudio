import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { character, writeOra, writePsd } from "../../../packages/import-psd/test/fixtures";
import { ImportProblem, importCharacter, importKindOf, nameFromFile } from "../src/workspaces/cast/imports";

const file = (rel: string) => new Uint8Array(readFileSync(new URL(rel, import.meta.url)));
const text = (s: string) => new TextEncoder().encode(s);

describe("cast imports", () => {
  it("knows the file kinds and makes names from file names", () => {
    expect(importKindOf("pip.toon.json")).toBe("toon");
    expect(importKindOf("Hero.SVG")).toBe("svg");
    expect(importKindOf("a.psd")).toBe("layered");
    expect(importKindOf("a.PSB")).toBe("layered");
    expect(importKindOf("a.ora")).toBe("layered");
    expect(importKindOf("a.kra")).toBe("layered");
    expect(importKindOf("notes.txt")).toBeNull();
    expect(nameFromFile("/x/pip-the_frog.toon.json")).toBe("Pip the frog");
    expect(nameFromFile("C:\\art\\Lumo.svg")).toBe("Lumo");
  });

  it("imports a valid .toon.json as it is", () => {
    const r = importCharacter("pip.toon.json", file("../sample/puddle-park/characters/pip.toon.json"), "ignored");
    expect(r.doc.format).toBe("toon");
    expect(Object.keys(r.doc.skeleton).length).toBeGreaterThan(0);
  });

  it("refuses broken JSON, other documents and invalid characters with clear problems", () => {
    expect(() => importCharacter("a.toon.json", text("{ nope"), "a")).toThrow(/not valid JSON/);
    expect(() => importCharacter("s.json", text(JSON.stringify({ format: "toon-scene", version: 1 })), "s")).toThrow(/"toon-scene" document, not a character/);
    try {
      importCharacter("bad.toon.json", text(JSON.stringify({ format: "toon", version: 1, name: "bad", skeleton: { a: { parent: "missing" } }, parts: {} })), "bad");
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ImportProblem);
      expect((e as ImportProblem).problems.length).toBeGreaterThan(0);
      expect((e as Error).message).toMatch(/not a valid character/);
    }
  });

  it("imports an SVG drawing through import-svg", () => {
    const r = importCharacter("lumo.svg", file("../../../skills/animestudio-characters/examples/lumo.svg"), "lumo");
    expect(r.doc.name).toBe("lumo");
    expect(Object.keys(r.doc.parts).length).toBeGreaterThan(0);
  });

  it("imports PSD and ORA drawings through import-psd, and explains a Krita file", () => {
    const doc = character();
    const psd = importCharacter("hero.psd", writePsd(doc), "hero");
    expect(psd.doc.name).toBe("hero");
    expect(Object.keys(psd.doc.skeleton).length).toBeGreaterThan(1);
    const ora = importCharacter("hero.ora", writeOra(doc), "hero");
    expect(Object.keys(ora.doc.parts).length).toBeGreaterThan(0);
    expect(() => importCharacter("hero.kra", writeOra(doc, { kra: true }), "hero")).toThrow(/Krita/);
  });

  it("refuses files it does not import", () => {
    expect(() => importCharacter("a.png", new Uint8Array(4), "a")).toThrow(/cannot|not a character/);
  });
});
