import { describe, expect, it } from "vitest";
import { basename, dirname, isInside, join, normalize, relative, safeFileName, toSlash } from "../src/host/path";
import { defaultFile, isExternalRef, kindOfFile, refFrom, resolveRef } from "../src/project/paths";

describe("path helpers", () => {
  it("joins and normalizes slash paths", () => {
    expect(join("/a/b", "c", "../d")).toBe("/a/b/d");
    expect(normalize("/a/./b//c/")).toBe("/a/b/c");
    expect(toSlash("C:\\x\\y")).toBe("C:/x/y");
    expect(dirname("/a/b/c.json")).toBe("/a/b");
    expect(basename("/a/b/c.json")).toBe("c.json");
  });
  it("relates and contains", () => {
    expect(relative("/p/scenes", "/p/characters/pip.toon.json")).toBe("../characters/pip.toon.json");
    expect(isInside("/p", "/p/scenes/a.json")).toBe(true);
    expect(isInside("/p", "/pq/a.json")).toBe(false);
    expect(isInside("/p", "/p/../q")).toBe(false);
  });
  it("makes safe file names", () => {
    expect(safeFileName('My: "Show"/1')).not.toMatch(/[:"/]/);
    expect(safeFileName("   ")).toBe("Untitled");
  });
  it("resolves document references", () => {
    expect(defaultFile("character", "pip")).toBe("characters/pip.toon.json");
    expect(kindOfFile("scenes/a.scene.json")).toBe("scene");
    expect(kindOfFile("notes.txt")).toBeNull();
    expect(resolveRef("scenes/s01.scene.json", "../characters/pip.toon.json")).toBe("characters/pip.toon.json");
    expect(refFrom("scenes/s01.scene.json", "characters/pip.toon.json")).toBe("../characters/pip.toon.json");
    expect(isExternalRef("https://x/y.json")).toBe(true);
    expect(isExternalRef("../a.json")).toBe(false);
  });
});
