import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type SceneDoc, type ToonDoc, cameraAt, compileScene, evaluateScene, fromTRS, validateScene, viewMatrix } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { canResize, resizeAction } from "../src/scene-model";
import { initialSceneState, sceneReducer } from "../src/scene-store";
import { missingRefs } from "../src/scene-assets";
import {
  actorActionCount,
  aspectGuide,
  cameraGovernor,
  flipItem,
  framingRect,
  governorTime,
  hitTest,
  insetRect,
  itemBounds,
  itemOfNode,
  keyCamera,
  moveItem,
  placementOf,
  removeActor,
  scaleItem,
  screenToSceneDelta,
  setFraming,
  setPlacement,
  worldFraming,
  worldViewDoc,
} from "../src/stage-model";

const root = join(__dirname, "../../..");
const pip = JSON.parse(readFileSync(join(root, "examples/characters/pip.toon.json"), "utf8")) as ToonDoc;

const scene = (extra: Partial<SceneDoc> = {}): SceneDoc =>
  ({
    format: "toon-scene",
    version: 1,
    width: 1920,
    height: 1080,
    fps: 30,
    duration: 4,
    characters: { pip: "./pip.toon.json" },
    actors: [
      { id: "a", character: "pip", x: 500, y: 900, scale: 1.5 },
      { id: "b", character: "pip", x: 1400, y: 900, flip: true },
    ],
    props: [{ id: "ball", x: 900, y: 860, art: "<circle r='30' fill='#f00'/>" }],
    layers: [{ id: "sky", art: "<rect x='-200' y='-200' width='2400' height='1500' fill='#9cf'/>", parallax: 0.5 }],
    script: [
      { at: 0, actor: "a", action: "play", clip: "idle", loop: true },
      { at: 1, actor: "a", action: "walkTo", x: 800, duration: 1 },
      { at: 0.5, actor: "b", action: "lookAt", target: "a" },
    ],
    ...extra,
  }) as SceneDoc;

describe("stage placement", () => {
  it("reads placements with the engine's defaults", () => {
    expect(placementOf(scene(), { kind: "actor", id: "b" })).toEqual({ x: 1400, y: 900, scale: 1, rotation: 0, flip: true, parallax: 1, z: 0, opacity: 1 });
    expect(placementOf(scene(), { kind: "layer", id: "sky" })?.parallax).toBe(0.5);
    expect(placementOf(scene(), { kind: "prop", id: "nope" })).toBeUndefined();
  });

  it("moves actors along the ground unless free, props and layers in x and y", () => {
    const d = scene();
    const a = moveItem(d, { kind: "actor", id: "a" }, 40.4, -30);
    expect(a.actors![0]).toMatchObject({ x: 540, y: 900 });
    expect(moveItem(d, { kind: "actor", id: "a" }, 40, -30, { free: true }).actors![0]).toMatchObject({ x: 540, y: 870 });
    expect(moveItem(d, { kind: "prop", id: "ball" }, -10, 15.6).props![0]).toMatchObject({ x: 890, y: 876 });
    expect(moveItem(d, { kind: "layer", id: "sky" }, 5, 5).layers![0]).toMatchObject({ x: 5, y: 5 });
    // The document as dragged from is not changed.
    expect(d.actors![0].x).toBe(500);
  });

  it("keeps an actor standing on a surface on it even when free", () => {
    const d = scene({ actors: [{ id: "a", character: "pip", x: 500, ground: { surface: "hill" } }] as SceneDoc["actors"] });
    expect(moveItem(d, { kind: "actor", id: "a" }, 10, 50, { free: true }).actors![0]).toEqual({ id: "a", character: "pip", x: 510, ground: { surface: "hill" } });
  });

  it("scales keeping proportions and flips", () => {
    const d = scene();
    expect(scaleItem(d, { kind: "actor", id: "a" }, 2).actors![0].scale).toBe(3);
    expect(scaleItem(d, { kind: "actor", id: "a" }, 0).actors![0].scale).toBe(1.5);
    const p = setPlacement(d, { kind: "prop", id: "ball" }, { scale: [2, 1] });
    expect(scaleItem(p, { kind: "prop", id: "ball" }, 0.5).props![0].scale).toEqual([1, 0.5]);
    expect(flipItem(d, { kind: "actor", id: "b" }).actors![1].flip).toBeUndefined();
    expect(flipItem(d, { kind: "actor", id: "a" }).actors![0].flip).toBe(true);
    expect(flipItem(d, { kind: "prop", id: "ball" }).props![0].scale).toEqual([-1, 1]);
    expect(flipItem(flipItem(d, { kind: "prop", id: "ball" }), { kind: "prop", id: "ball" }).props![0].scale).toBe(1);
  });

  it("returns the same document when nothing changes", () => {
    const d = scene();
    expect(setPlacement(d, { kind: "actor", id: "a" }, { x: 500 })).toBe(d);
    expect(moveItem(d, { kind: "actor", id: "zz" }, 1, 1)).toBe(d);
  });

  it("converts screen offsets through a view matrix", () => {
    const m = fromTRS(100, 50, 0, 2, 2);
    expect(screenToSceneDelta(m, 20, -10)).toEqual([10, -5]);
    const r = fromTRS(0, 0, 90, 1, 1);
    const [x, y] = screenToSceneDelta(r, 0, 10);
    expect(x).toBeCloseTo(10);
    expect(y).toBeCloseTo(0);
  });
});

describe("hit testing the engine's frame", () => {
  const d = scene();
  const compiled = compileScene(d, { characters: { pip } });
  const frame = evaluateScene(compiled, 0);

  it("maps frame nodes to items", () => {
    expect(itemOfNode(d, "actor-a")).toEqual({ kind: "actor", id: "a" });
    expect(itemOfNode(d, "actor-a-hand")).toEqual({ kind: "actor", id: "a" });
    expect(itemOfNode(d, "prop-ball")).toEqual({ kind: "prop", id: "ball" });
    expect(itemOfNode(d, "layer-sky")).toEqual({ kind: "layer", id: "sky" });
    expect(itemOfNode(d, "prop-ball-g1")).toBeNull();
    expect(itemOfNode(d, "fx-3")).toBeNull();
  });

  it("finds actors and props before layers", () => {
    const a = itemBounds(d, frame, { kind: "actor", id: "a" })!;
    expect(a).toBeDefined();
    expect(hitTest(d, frame, (a[0] + a[2]) / 2, (a[1] + a[3]) / 2)).toEqual({ kind: "actor", id: "a" });
    expect(hitTest(d, frame, 900, 860)).toEqual({ kind: "prop", id: "ball" });
    expect(hitTest(d, frame, 20, 20)).toEqual({ kind: "layer", id: "sky" });
    expect(hitTest(d, frame, 20, 20, (it) => it.kind === "layer")).toBeNull();
  });

  it("drags by the same amount on screen as in the scene at zoom 1", () => {
    const m = viewMatrix(compiled, cameraAt(compiled, 0), 1);
    const [dx] = screenToSceneDelta(m, 30, 0);
    expect(dx).toBeCloseTo(30);
  });
});

describe("camera framing", () => {
  it("finds what governs the framing at a time", () => {
    const d = scene({
      script: [
        { at: 1, action: "camera", x: 700, zoom: 1.5, duration: 0.5 },
        { at: 2, action: "camera", follow: "a" },
        { at: 3, action: "camera", zoom: 1 },
      ] as SceneDoc["script"],
    });
    expect(cameraGovernor(d, 0.5)).toEqual({ kind: "base" });
    expect(cameraGovernor(d, 1)).toEqual({ kind: "move", index: 0 });
    expect(governorTime(d, { kind: "move", index: 0 })).toBe(1.5);
    expect(cameraGovernor(d, 2.5)).toEqual({ kind: "rig", index: 1 });
    expect(cameraGovernor(d, 3.5)).toEqual({ kind: "move", index: 2 });
  });

  it("writes the base camera or the governing move", () => {
    const d = scene({ script: [{ at: 1, action: "camera", x: 700, duration: 1 }] as SceneDoc["script"] });
    const base = setFraming(d, { kind: "base" }, { x: 900.4, y: 500, zoom: 1.23456 });
    expect(base.camera).toEqual({ x: 900, y: 500, zoom: 1.235 });
    const move = setFraming(d, { kind: "move", index: 0 }, { x: 1000, y: 400, zoom: 2 });
    expect(move.script![0]).toEqual({ at: 1, action: "camera", x: 1000, y: 400, zoom: 2, duration: 1 });
    expect(setFraming(d, { kind: "rig", index: 0 }, { x: 0, y: 0, zoom: 1 })).toBe(d);
  });

  it("keys the camera at the playhead (snapped) as a valid move", () => {
    const r = keyCamera(scene(), 1.01, { x: 960, y: 540, zoom: 1.5 });
    expect(r.doc.script![r.index]).toEqual({ at: 1, action: "camera", x: 960, y: 540, zoom: 1.5, duration: 1 });
    expect(validateScene(r.doc).issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(cameraGovernor(r.doc, 1.2)).toEqual({ kind: "move", index: r.index });
  });

  it("frames a camera rectangle and a world view around it", () => {
    expect(framingRect({ width: 1920, height: 1080 }, { x: 960, y: 540, zoom: 2 })).toEqual([480, 270, 1440, 810]);
    const w = worldFraming({ width: 1920, height: 1080 }, [[-960, 0, 960, 1080]], 0);
    expect(w.x).toBe(480);
    expect(w.zoom).toBeCloseTo(1920 / 2880);
  });

  it("makes a world-view document without camera moves", () => {
    const d = scene({ script: [{ at: 1, action: "camera", x: 700 }, { at: 1, action: "shake", duration: 1 }, ...scene().script!] as SceneDoc["script"], tracks: { "camera.zoom": [[0, 1]], "actors.a.x": [[0, 1]] } as SceneDoc["tracks"] });
    const w = worldViewDoc(d, { x: 960, y: 540, zoom: 0.5 });
    expect(w.script!.some((a) => a.action === "camera" || a.action === "shake")).toBe(false);
    expect(Object.keys(w.tracks!)).toEqual(["actors.a.x"]);
    expect(w.camera).toEqual({ x: 960, y: 540, zoom: 0.5 });
  });
});

describe("guides", () => {
  it("centres aspect areas and insets safe areas", () => {
    expect(aspectGuide(1920, 1080, 9 / 16)).toEqual([656.25, 0, 1263.75, 1080]);
    expect(aspectGuide(1080, 1920, 16 / 9)).toEqual([0, 656.25, 1080, 1263.75]);
    insetRect([0, 0, 100, 200], 0.9).forEach((v, i) => expect(v).toBeCloseTo([5, 10, 95, 190][i]));
  });
});

describe("actors", () => {
  it("removes an actor with its actions and tracks, keeping a shared character", () => {
    const d = scene({ tracks: { "actors.a.x": [[0, 1]], "actors.b.x": [[0, 1]] } as SceneDoc["tracks"] });
    expect(actorActionCount(d, "a")).toBe(2);
    const r = removeActor(d, "a");
    expect(r.actors!.map((a) => a.id)).toEqual(["b"]);
    expect(r.script!.map((a) => a.action)).toEqual(["lookAt"]);
    expect(Object.keys(r.tracks!)).toEqual(["actors.b.x"]);
    expect(r.characters).toEqual({ pip: "./pip.toon.json" });
    const both = removeActor(r, "b");
    expect(both.characters).toEqual({});
    expect(removeActor(d, "nope")).toBe(d);
  });
});

describe("dopesheet resizing", () => {
  it("sets duration snapped to frames, at least one frame", () => {
    const d = scene();
    expect(canResize(d.script![0])).toBe(true);
    expect(canResize(d.script![2])).toBe(false);
    expect((resizeAction(d, 1, 2.01).script![1] as { duration: number }).duration).toBe(2);
    expect((resizeAction(d, 1, -1).script![1] as { duration: number }).duration).toBe(0.033);
    expect(resizeAction(d, 2, 3)).toBe(d);
    expect(resizeAction(d, 1, 1)).toBe(d);
  });
});

describe("stage selection in the reducer", () => {
  it("drops the selected item when it leaves the document", () => {
    let s = initialSceneState(scene(), "x.scene.json");
    s = sceneReducer(s, { type: "item", item: { kind: "actor", id: "a" } });
    expect(s.item).toEqual({ kind: "actor", id: "a" });
    s = sceneReducer(s, { type: "edit", doc: moveItem(s.doc, { kind: "actor", id: "a" }, 5, 0) });
    expect(s.item).toEqual({ kind: "actor", id: "a" });
    s = sceneReducer(s, { type: "edit", doc: removeActor(s.doc, "a") });
    expect(s.item).toBeNull();
  });
});

describe("missing references", () => {
  it("lists what is not loaded, by kind", () => {
    const d = scene({ audio: { l1: "./l1.wav" }, lipsync: { l1: "./l1.cues.json" } });
    expect(missingRefs(d, { characters: {}, lipsync: {}, audio: {}, problems: [] })).toEqual([
      { kind: "character", id: "pip", path: "./pip.toon.json" },
      { kind: "lipsync", id: "l1", path: "./l1.cues.json" },
      { kind: "audio", id: "l1", path: "./l1.wav" },
    ]);
  });
});
