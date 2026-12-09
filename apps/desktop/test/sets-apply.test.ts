import { type SceneDoc, compileScene, validateScene } from "@anime-studio/core";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { SetDoc } from "../src/project/schema";
import { applySet, fromSet, hasSet, removeSet, setMarks } from "../src/project/sets";

const scene = (): SceneDoc => ({
  format: "toon-scene",
  version: 1,
  width: 1920,
  height: 1080,
  fps: 30,
  duration: 2,
  background: "#000000",
  characters: {},
  actors: [],
  layers: [{ id: "own", art: "<rect width='10' height='10'/>", z: 3 }],
  props: [{ id: "cup", art: "<circle r='4'/>", x: 10, y: 10 }],
  world: { surfaces: [{ id: "stage", path: "M0 900 L1920 900" }] },
  script: [],
});

const kitchen = (): SetDoc =>
  ({
    format: "animestudio-set",
    version: 1,
    width: 1920,
    height: 1080,
    background: "#F0E0C0",
    layers: [{ id: "wall", art: "<rect width='1920' height='800' fill='#eee'/>", z: -100 }],
    props: [
      { id: "table", art: "<rect x='-100' y='-60' width='200' height='60'/>", x: 900, y: 900, ground: { surface: "floor" } },
      { id: "lamp", art: "<circle r='20'/>", x: 900, y: 300, cord: { to: { prop: "table" } } },
    ],
    world: { ground: 900, gravity: [0, 2000], surfaces: [{ id: "floor", path: "M-200 900 L2200 900" }] },
    lighting: { ambient: { color: "#20203a", opacity: 0.3 } },
    camera: { x: 960, y: 540, zoom: 1.1, focus: "table" },
    marks: [{ id: "door", x: 300, y: 900 }],
    editor: { hidden: ["layer:wall"], locked: ["prop:table"] },
  }) as SetDoc;

const park = (): SetDoc => ({ format: "animestudio-set", version: 1, width: 1920, height: 1080, layers: [{ id: "sky", art: "<rect width='1920' height='1080'/>" }], props: [], world: { surfaces: [{ id: "hill", path: "M0 950 L1920 950" }] } });

describe("applySet", () => {
  it("copies the set with ids prefixed and leaves the scene's own items alone", () => {
    const out = applySet(scene(), kitchen());
    expect(out.layers?.map((l) => l.id)).toEqual(["own", "set.wall"]);
    expect(out.props?.map((p) => p.id)).toEqual(["cup", "set.table", "set.lamp"]);
    expect(out.world?.surfaces?.map((s) => s.id)).toEqual(["stage", "set.floor"]);
    expect(out.background).toBe("#F0E0C0");
    expect(out.world?.ground).toBe(900);
    expect(out.lighting?.ambient?.opacity).toBe(0.3);
    expect(out.camera?.zoom).toBe(1.1);
    expect(out.script).toEqual([]);
  });

  it("rewrites references between the set's own items", () => {
    const out = applySet(scene(), kitchen());
    const table = out.props!.find((p) => p.id === "set.table")!;
    const lamp = out.props!.find((p) => p.id === "set.lamp")!;
    expect(table.ground?.surface).toBe("set.floor");
    expect(lamp.cord?.to).toEqual({ prop: "set.table" });
    expect(out.camera?.focus).toBe("set.table");
  });

  it("never copies marks nor the editor state, and builds a scene the engine accepts", () => {
    const out = applySet(scene(), kitchen()) as SceneDoc & Record<string, unknown>;
    expect(out.marks).toBeUndefined();
    expect(out.editor).toBeUndefined();
    expect(JSON.stringify(out)).not.toContain("locked");
    expect(validateScene(out).ok).toBe(true);
    expect(() => compileScene(out, { characters: {} })).not.toThrow();
  });

  it("re-applying replaces only what came from a set", () => {
    const once = applySet(scene(), kitchen());
    const twice = applySet(once, kitchen());
    expect(twice).toEqual(once);
    const other = applySet(once, park());
    expect(other.layers?.map((l) => l.id)).toEqual(["own", "set.sky"]);
    expect(other.props?.map((p) => p.id)).toEqual(["cup"]);
    expect(other.world?.surfaces?.map((s) => s.id)).toEqual(["stage", "set.hill"]);
    // Without `previous`, whole-scene settings the new set lacks are kept…
    expect(other.lighting).toBeDefined();
    // …with it, the previous set's settings are taken away.
    const clean = applySet(once, park(), { previous: kitchen() });
    expect(clean.lighting).toBeUndefined();
    expect(clean.camera).toBeUndefined();
    expect(clean.background).toBeUndefined();
    expect(clean.world?.ground).toBeUndefined();
    expect(clean.world?.gravity).toBeUndefined();
  });

  it("keeps a scene's own change to a setting the previous set brought", () => {
    const once = applySet(scene(), kitchen());
    const edited = { ...once, lighting: { ambient: { color: "#000000", opacity: 0.8 } } };
    const out = applySet(edited, park(), { previous: kitchen() });
    expect(out.lighting?.ambient?.opacity).toBe(0.8);
  });

  it("removes a set", () => {
    const once = applySet(scene(), kitchen());
    expect(hasSet(once)).toBe(true);
    const gone = removeSet(once);
    expect(hasSet(gone)).toBe(false);
    expect(gone.layers?.map((l) => l.id)).toEqual(["own"]);
    expect(gone.world?.surfaces?.map((s) => s.id)).toEqual(["stage"]);
    const all = removeSet(once, { set: kitchen() });
    expect(all.lighting).toBeUndefined();
    expect(all.camera).toBeUndefined();
    expect(all.world).toEqual({ surfaces: [{ id: "stage", path: "M0 900 L1920 900" }] });
    expect([...(all.layers ?? []), ...(all.props ?? [])].some((x) => fromSet(x.id))).toBe(false);
  });

  it("applies the sample project's set to its scene", () => {
    const set = JSON.parse(readFileSync(new URL("../sample/puddle-park/sets/park.set.json", import.meta.url), "utf8")) as SetDoc;
    const s = JSON.parse(readFileSync(new URL("../sample/puddle-park/scenes/s01.scene.json", import.meta.url), "utf8")) as SceneDoc;
    const out = applySet(removeSet(s), set);
    expect(out.layers?.filter((l) => fromSet(l.id)).length).toBe(set.layers.length);
    expect(validateScene(out).issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("lists marks", () => {
    expect(setMarks(kitchen())).toEqual({ door: { x: 300, y: 900 } });
  });
});
