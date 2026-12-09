import type { SceneDoc, SequenceDoc } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { addItem, duplicateItem, newManifest, planRename, removeItem, reorderItem, rewriteSceneRefs, rewriteSequenceRefs, slugify, uniqueId, usages } from "../src/project/project";
import { parseManifest } from "../src/project/schema";

const base = () => {
  let m = newManifest({ name: "Show", width: 1920, height: 1080, fps: 30 });
  m = addItem(m, "cast", { id: "pip", name: "Pip" });
  m = addItem(m, "cast", { id: "pom", name: "Pom" });
  m = addItem(m, "sets", { id: "park", name: "Park" });
  m = addItem(m, "scenes", { id: "s01", name: "Hello", set: "park" });
  m = addItem(m, "sequences", { id: "ep01", name: "Episode 1" });
  return m;
};

describe("manifest operations", () => {
  it("adds items with default files and rejects bad or taken ids", () => {
    const m = base();
    expect(m.cast.map((c) => c.file)).toEqual(["characters/pip.toon.json", "characters/pom.toon.json"]);
    expect(() => addItem(m, "cast", { id: "pip", name: "Again" })).toThrow();
    expect(() => addItem(m, "cast", { id: "Bad Id", name: "x" })).toThrow();
    expect(parseManifest(JSON.parse(JSON.stringify(m))).cast).toHaveLength(2);
  });
  it("makes ids", () => {
    expect(slugify("Gloop Meets Pom!")).toBe("gloop-meets-pom");
    expect(uniqueId("Pip", ["pip", "pip-2"])).toBe("pip-3");
  });
  it("removes a set and clears the scenes using it", () => {
    const m = removeItem(base(), "sets", "park");
    expect(m.sets).toEqual([]);
    expect(m.scenes[0].set).toBeUndefined();
  });
  it("reorders and duplicates", () => {
    const m = reorderItem(base(), "cast", 0, 1);
    expect(m.cast.map((c) => c.id)).toEqual(["pom", "pip"]);
    const d = duplicateItem(m, "cast", "pip");
    expect(d.id).toBe("pip-copy");
    expect(d.copy).toEqual({ from: "characters/pip.toon.json", to: "characters/pip-copy.toon.json" });
    expect(d.manifest.cast.map((c) => c.id)).toContain("pip-copy");
  });
});

describe("renames", () => {
  const scene = { version: 1, width: 1920, height: 1080, fps: 30, duration: 1, characters: { pip: "../characters/pip.toon.json", pom: "../characters/pom.toon.json" }, actors: [{ id: "a", character: "pip" }], layers: [] } as unknown as SceneDoc;
  const sequence = { version: 1, scenes: { s01: "../scenes/s01.scene.json" }, shots: [{ scene: "s01" }] } as unknown as SequenceDoc;

  it("plans a character rename: the file moves and scenes are affected", () => {
    const p = planRename(base(), "cast", "pip", "pippa");
    expect(p.move).toEqual({ from: "characters/pip.toon.json", to: "characters/pippa.toon.json" });
    expect(p.affects).toEqual([{ kind: "scene", file: "scenes/s01.scene.json" }]);
    expect(p.manifest.cast[0]).toMatchObject({ id: "pippa", file: "characters/pippa.toon.json" });
  });
  it("rewrites a scene's characters and its actors", () => {
    const p = planRename(base(), "cast", "pip", "pippa");
    const out = rewriteSceneRefs(scene, "scenes/s01.scene.json", p.rename);
    expect(out.characters).toEqual({ pippa: "../characters/pippa.toon.json", pom: "../characters/pom.toon.json" });
    expect(out.actors?.[0].character).toBe("pippa");
    expect(rewriteSceneRefs(scene, "scenes/s01.scene.json", planRename(base(), "sets", "park", "lot").rename)).toBe(scene);
  });
  it("renaming a set renames the scenes' set", () => {
    expect(planRename(base(), "sets", "park", "lot").manifest.scenes[0].set).toBe("lot");
  });
  it("rewrites a sequence's scenes and shots", () => {
    const p = planRename(base(), "scenes", "s01", "opening");
    const out = rewriteSequenceRefs(sequence, "sequences/ep01.sequence.json", p.rename);
    expect(out.scenes).toEqual({ opening: "../scenes/opening.scene.json" });
    expect(out.shots[0].scene).toBe("opening");
  });
  it("refuses a taken id", () => {
    expect(() => planRename(base(), "cast", "pip", "pom")).toThrow();
  });
  it("finds usages", () => {
    const m = base();
    expect(usages(m, "cast", "pip", { scenes: { "scenes/s01.scene.json": scene }, sequences: {} })).toEqual(['scene "Hello"']);
    expect(usages(m, "sets", "park", { scenes: {}, sequences: {} })).toEqual(['scene "Hello"']);
    expect(usages(m, "scenes", "s01", { scenes: {}, sequences: { "sequences/ep01.sequence.json": sequence } })).toEqual(['sequence "Episode 1"']);
  });
});
