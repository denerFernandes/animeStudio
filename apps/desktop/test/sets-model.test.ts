import { compileScene, evaluateScene, validateScene } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { type SetDoc, validateSet } from "../src/project/schema";
import { SHAPES } from "../src/workspaces/sets/library";
import {
  type ItemRef,
  addItem,
  drawOrder,
  duplicateItems,
  getItem,
  idProblem,
  isHidden,
  isLocked,
  itemKey,
  metaOf,
  moveInOrder,
  removeItems,
  renameItem,
  setFlag,
  setSource,
  setToScene,
  stepOrder,
} from "../src/workspaces/sets/model";
import { TEMPLATES } from "../src/workspaces/sets/templates";

const L = (id: string): ItemRef => ({ kind: "layer", id });
const P = (id: string): ItemRef => ({ kind: "prop", id });
const ids = (d: SetDoc) => drawOrder(d).map(itemKey);

const doc = (): SetDoc => ({
  format: "animestudio-set",
  version: 1,
  width: 1920,
  height: 1080,
  layers: [
    { id: "sky", art: "<rect width='10' height='10'/>", z: -100 },
    { id: "hills", art: "<rect width='10' height='10'/>", z: -80 },
    { id: "ground", art: "<rect width='10' height='10'/>", z: -60 },
  ],
  props: [
    { id: "tree", art: "<circle r='5'/>", z: -50 },
    { id: "bench", art: "<circle r='5'/>", z: 0 },
  ],
});

describe("draw order", () => {
  it("sorts by z, then layers before props, then array order", () => {
    expect(ids(doc())).toEqual(["layer:sky", "layer:hills", "layer:ground", "prop:tree", "prop:bench"]);
    const flat: SetDoc = { ...doc(), layers: doc().layers.map(({ z: _z, ...l }) => l), props: doc().props.map(({ z: _z, ...p }) => p) };
    expect(ids(flat)).toEqual(["layer:sky", "layer:hills", "layer:ground", "prop:tree", "prop:bench"]);
  });

  it("moves an item by changing its z only when there is room", () => {
    const d = moveInOrder(doc(), P("bench"), 1);
    expect(ids(d)).toEqual(["layer:sky", "prop:bench", "layer:hills", "layer:ground", "prop:tree"]);
    expect(getItem(d, P("bench"))?.z).toBe(-90);
    // Nothing else changed.
    expect(d.layers).toEqual(doc().layers);
  });

  it("reorders within an array when neighbours share a z", () => {
    const flat: SetDoc = { ...doc(), layers: doc().layers.map(({ z: _z, ...l }) => l), props: [] };
    const d = moveInOrder(flat, L("sky"), 2);
    expect(ids(d)).toEqual(["layer:hills", "layer:ground", "layer:sky"]);
    expect(d.layers.map((l) => l.z ?? 0)).toEqual([0, 0, 0]);
  });

  it("renumbers when it has to and always reaches the wanted order", () => {
    // A prop cannot go under a layer of the same z by array order alone.
    const tie: SetDoc = { ...doc(), layers: [{ id: "a", art: "", z: 0 }, { id: "b", art: "", z: 0 }], props: [{ id: "p", art: "", z: 0 }] };
    for (let to = 0; to < 3; to++) {
      const d = moveInOrder(tie, P("p"), to);
      expect(drawOrder(d).findIndex((r) => r.kind === "prop")).toBe(to);
    }
    // Every move of every item lands where asked.
    const base = doc();
    for (const r of drawOrder(base)) {
      for (let to = 0; to < 5; to++) {
        const d = moveInOrder(base, r, to);
        expect(drawOrder(d).findIndex((x) => itemKey(x) === itemKey(r))).toBe(to);
      }
    }
  });

  it("steps up, down, to the top and bottom", () => {
    expect(ids(stepOrder(doc(), L("sky"), 1)).slice(0, 2)).toEqual(["layer:hills", "layer:sky"]);
    expect(ids(stepOrder(doc(), L("sky"), "top")).at(-1)).toBe("layer:sky");
    expect(ids(stepOrder(doc(), P("bench"), "bottom"))[0]).toBe("prop:bench");
    expect(stepOrder(doc(), L("sky"), -1)).toEqual(doc());
  });
});

describe("editor state", () => {
  it("hides and locks under the editor key, and setToScene leaves it out", () => {
    let d = setFlag(doc(), "hidden", [L("sky")]);
    d = setFlag(d, "locked", [P("tree"), L("ground")]);
    expect(isHidden(d, L("sky"))).toBe(true);
    expect(isLocked(d, P("tree"))).toBe(true);
    expect(metaOf(d)).toEqual({ hidden: ["layer:sky"], locked: ["prop:tree", "layer:ground"] });
    const scene = setToScene(d);
    expect(JSON.stringify(scene)).not.toMatch(/editor|hidden|locked|animestudio-set|marks/);
    expect(scene.layers?.map((l) => l.id)).toEqual(["sky", "hills", "ground"]);
    expect(setToScene(d, { editorView: true }).layers?.map((l) => l.id)).toEqual(["hills", "ground"]);
    // Toggling back removes the key entirely.
    const back = setFlag(setFlag(d, "hidden", [L("sky")]), "locked", [P("tree"), L("ground")]);
    expect("editor" in back).toBe(false);
  });

  it("renames ids with their references and editor state", () => {
    let d: SetDoc = { ...doc(), props: [...doc().props, { id: "lamp", art: "", cord: { to: { prop: "tree" } } }], camera: { focus: "tree" } };
    d = setFlag(d, "locked", [P("tree")]);
    d = setSource(d, P("tree"), "assets/tree.svg");
    const r = renameItem(d, P("tree"), "oak");
    expect(getItem(r, P("oak"))).toBeDefined();
    expect(r.props.find((p) => p.id === "lamp")?.cord?.to).toEqual({ prop: "oak" });
    expect(r.camera?.focus).toBe("oak");
    expect(metaOf(r)).toEqual({ locked: ["prop:oak"], sources: { "prop:oak": "assets/tree.svg" } });
    expect(() => renameItem(d, P("tree"), "bench")).toThrow(/already used/);
    expect(() => renameItem(d, P("tree"), "a.b")).toThrow();
    expect(idProblem(d, "layer", "tree")).toBeNull();
  });

  it("adds on top, duplicates next to the original and removes with editor state", () => {
    const a = addItem(doc(), "prop", { id: "bench", art: "" });
    expect(a.ref.id).toBe("bench-2");
    expect(ids(a.doc).at(-1)).toBe("prop:bench-2");
    const dup = duplicateItems(setSource(doc(), L("hills"), "assets/h.svg"), [L("hills")], [10, 0]);
    expect(dup.refs).toEqual([L("hills-copy")]);
    expect(dup.doc.layers.map((l) => l.id)).toEqual(["sky", "hills", "hills-copy", "ground"]);
    expect(getItem(dup.doc, L("hills-copy"))?.x).toBe(10);
    expect(metaOf(dup.doc).sources?.["layer:hills-copy"]).toBe("assets/h.svg");
    const gone = removeItems(setFlag(dup.doc, "hidden", [L("hills-copy")]), [L("hills-copy")]);
    expect(gone.layers.map((l) => l.id)).toEqual(["sky", "hills", "ground"]);
    expect(metaOf(gone).hidden).toBeUndefined();
  });
});

describe("templates and shapes", () => {
  for (const t of TEMPLATES) {
    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1080, height: 1920 },
    ]) {
      it(`${t.name} at ${size.width}×${size.height} is a valid set the engine draws`, () => {
        const set = t.make(size);
        expect(validateSet(set).ok).toBe(true);
        const scene = setToScene(set);
        const v = validateScene(scene);
        expect(v.issues.filter((i) => i.severity === "error")).toEqual([]);
        const frame = evaluateScene(compileScene(scene, { characters: {} }), 0);
        expect(frame.nodes.length).toBe(set.layers.length + set.props.length);
      });
    }
  }

  it("every built-in shape makes a valid item", () => {
    let set = TEMPLATES[0].make({ width: 1920, height: 1080 });
    for (const s of SHAPES) set = addItem(set, s.kind, s.make(set, s.id, [960, 900])).doc;
    expect(validateSet(set).ok).toBe(true);
    expect(validateScene(setToScene(set)).ok).toBe(true);
    expect(evaluateScene(compileScene(setToScene(set), { characters: {} }), 0).nodes.length).toBe(SHAPES.length);
  });
});
