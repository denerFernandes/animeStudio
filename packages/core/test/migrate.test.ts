import { describe, expect, it } from "vitest";
import { FORMAT_VERSIONS, MIGRATIONS, type Migration, MigrationError, migrateDocument, validateScene, validateToon } from "../src";
import { stick } from "./fixtures";

const scene = { format: "toon-scene", version: 1, width: 100, height: 100, fps: 30, duration: 1, characters: {} };

describe("format migrations", () => {
  it("leaves current documents and non-documents untouched", () => {
    expect(MIGRATIONS).toHaveLength(0);
    expect(FORMAT_VERSIONS).toEqual({ toon: 1, "toon-scene": 1, "toon-sequence": 1 });
    const r = migrateDocument(scene);
    expect(r.doc).toBe(scene);
    expect(r).toMatchObject({ format: "toon-scene", from: 1, to: 1, steps: [] });
    for (const x of [null, 3, "x", [1], { format: "other", version: 1 }, { format: "toon" }]) expect(migrateDocument(x)).toEqual({ doc: x, steps: [] });
  });

  it("refuses a newer version with a clear message, in validation too", () => {
    expect(() => migrateDocument({ ...scene, version: 7 })).toThrow(MigrationError);
    expect(() => migrateDocument({ ...scene, version: 7 })).toThrow(/version 7, written for a newer animeStudio; this release reads up to version 1/);
    const v = validateToon({ ...stick, version: 2 });
    expect(v.ok).toBe(false);
    expect(v.issues[0]).toMatchObject({ path: "version", severity: "error" });
  });

  it("runs the steps in order on a copy, up to the current version", () => {
    const steps: Migration[] = [
      { format: "toon-scene", from: 2, describe: "width and height become size", up: (d) => ({ ...d, size: [d.width, d.height] }) },
      { format: "toon-scene", from: 1, describe: "fps defaults to 30", up: (d) => ({ ...d, fps: d.fps ?? 30 }) },
    ];
    const old = { ...scene, fps: undefined };
    const r = migrateDocument(old, steps, { toon: 1, "toon-scene": 3, "toon-sequence": 1 });
    expect(r).toMatchObject({ from: 1, to: 3, steps: ["fps defaults to 30", "width and height become size"] });
    expect(r.doc).toMatchObject({ version: 3, fps: 30, size: [100, 100] });
    expect(old.version).toBe(1); // the input is not modified
    expect(() => migrateDocument(scene, [steps[0]], { toon: 1, "toon-scene": 3, "toon-sequence": 1 })).toThrow(/no migration from toon-scene version 1 to 2/);
  });

  it("validation passes current documents without warnings", () => {
    expect(validateScene(scene)).toMatchObject({ ok: true, issues: [] });
  });
});
