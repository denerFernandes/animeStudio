import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type SceneDoc, type ToonDoc, compileRig, validateScene } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { component, curveSamples, easeHandles, handlesToEase, isCurveChannel, keyBezier, makeBezier, setKeyValue, valueRange } from "../src/curves";
import { clipValue, setKeyEase, trackKeys } from "../src/doc";
import { applyPose, boneSubtree, capturePose, parsePoseLibrary } from "../src/poses";
import {
  actionDuration,
  actionLabel,
  actionTemplate,
  actionsForRow,
  actorXBefore,
  addAction,
  blockAudio,
  deleteActions,
  duplicateAction,
  issueActions,
  matchAssetFiles,
  moveAction,
  packLanes,
  replaceAction,
  rowOf,
  setActionField,
  shiftActions,
  snapTime,
  timelineRows,
  waveformPeaks,
} from "../src/scene-model";
import { initialSceneState, sceneReducer } from "../src/scene-store";

const root = join(__dirname, "../../..");
const pip = JSON.parse(readFileSync(join(root, "examples/characters/pip.toon.json"), "utf8")) as ToonDoc;
const hello = JSON.parse(readFileSync(join(root, "examples/scenes/hello.scene.json"), "utf8")) as SceneDoc;
const characters = { pip };
const lipsync = Object.fromEntries(Object.entries(hello.lipsync ?? {}).map(([id, p]) => [id, JSON.parse(readFileSync(join(root, "examples/scenes", p), "utf8"))]));
const errors = (doc: SceneDoc) => validateScene(doc, { characters, lipsync }).issues.filter((i) => i.severity === "error");

describe("scene timeline model", () => {
  it("puts every action on a row: camera, actors in order, props with actions, scene, audio", () => {
    const rows = timelineRows(hello);
    expect(rows.map((r) => r.id).slice(0, 3)).toEqual(["camera", "actor:pip", "actor:bia"]);
    expect(rows.map((r) => r.id)).toContain("scene");
    expect(rows.map((r) => r.id)).toContain("audio");
    const all = rows.flatMap((r) => r.actions).sort((a, b) => a - b);
    expect(all).toEqual(hello.script!.map((_, i) => i));
    for (const r of rows) for (const i of r.actions) expect(rowOf(hello.script![i])).toBe(r.id);
  });

  it("gives actions naming an undeclared actor a row of their own, so nothing is hidden", () => {
    const { doc } = addAction(hello, { at: 1, action: "face", actor: "nobody", direction: "left" } as never);
    const row = timelineRows(doc).find((r) => r.id === "actor:nobody");
    expect(row?.actions).toEqual([doc.script!.length - 1]);
  });

  it("measures blocks with the engine's defaults", () => {
    const doc: SceneDoc = {
      ...hello,
      actors: [{ id: "a", character: "pip", x: 100 }],
      script: [
        { at: 0, action: "play", actor: "a", clip: "kick", speed: 0.5 },
        { at: 1, action: "walkTo", actor: "a", x: 540 },
        { at: 2, action: "walkTo", actor: "a", x: 540, speed: 110 },
        { at: 3, action: "say", actor: "a", text: "Hello there" },
        { at: 4, action: "say", actor: "a", audio: "l1" },
        { at: 5, action: "fx", type: "burst", x: 0, y: 0, duration: 2 },
        { at: 6, action: "play", actor: "a", clip: "idle" },
      ] as SceneDoc["script"],
    };
    const assets = { characters, audioDurations: { l1: 2.5 } };
    expect(actionDuration(doc, 0, assets)).toBeCloseTo(pip.clips!.kick.duration / 0.5);
    expect(actionDuration(doc, 1, assets)).toBeCloseTo(440 / 220);
    // The second walk starts where the first ended: no distance left.
    expect(actorXBefore(doc, "a", 2)).toBe(540);
    expect(actionDuration(doc, 2, assets)).toBe(0);
    expect(actionDuration(doc, 3, assets)).toBeCloseTo(11 * 0.07);
    expect(actionDuration(doc, 4, assets)).toBe(2.5);
    expect(actionDuration(doc, 5, assets)).toBe(2);
    // A looping clip stays on (under later plays) to the end of the scene, as in the engine.
    expect(pip.clips!.idle.loop).toBe(true);
    expect(actionDuration(doc, 6, assets)).toBeCloseTo(doc.duration - 6);
  });

  it("labels blocks with their main argument", () => {
    expect(actionLabel({ at: 0, action: "play", actor: "a", clip: "wave" } as never)).toBe("play wave");
    expect(actionLabel({ at: 0, action: "pose", actor: "a", control: "emotion", value: "happy" } as never)).toBe("pose emotion=happy");
    expect(actionLabel({ at: 0, action: "walkTo", actor: "a", x: 740 } as never)).toBe("walkTo x 740");
  });

  it("snaps to frames and clamps into the scene", () => {
    expect(snapTime(hello, 1.0049)).toBe(1);
    expect(snapTime(hello, 1.01)).toBeCloseTo(61 / 60, 3);
    expect(snapTime(hello, -2)).toBe(0);
    expect(snapTime(hello, 99)).toBe(hello.duration);
  });

  it("moves, shifts, adds, duplicates, edits and deletes actions without touching the input", () => {
    const before = JSON.stringify(hello);
    const moved = moveAction(hello, 0, 2.004);
    expect(moved.script![0].at).toBe(2);
    expect(moveAction(hello, 0, hello.script![0].at)).toBe(hello);

    // A group keeps its spacing and stops at the scene's start.
    const shifted = shiftActions(hello, [1, 2], -100);
    const lo = Math.min(hello.script![1].at, hello.script![2].at);
    expect(Math.min(shifted.script![1].at, shifted.script![2].at)).toBe(0);
    expect(shifted.script![2].at - shifted.script![1].at).toBeCloseTo(hello.script![2].at - hello.script![1].at, 3);
    expect(lo).toBeGreaterThanOrEqual(0);

    const added = addAction(hello, { at: 3.3333, action: "face", actor: "pip", direction: "right" } as never);
    expect(added.index).toBe(hello.script!.length);
    expect(added.doc.script![added.index].at).toBe(snapTime(hello, 3.3333));

    const dup = duplicateAction(hello, 0, 5);
    expect(dup.doc.script![dup.index]).toEqual({ ...hello.script![0], at: 5 });

    const edited = setActionField(hello, 0, "at", 1.23456);
    expect(edited.script![0].at).toBe(snapTime(hello, 1.23456));
    const removed = setActionField(added.doc, added.index, "direction", undefined);
    expect("direction" in removed.script![added.index]).toBe(false);
    expect(setActionField(hello, 0, "action", "x")).toBe(hello);
    expect(replaceAction(hello, 999, hello.script![0])).toBe(hello);

    const deleted = deleteActions(hello, [0, 2]);
    expect(deleted.script!.length).toBe(hello.script!.length - 2);
    expect(deleted.script![0]).toEqual(hello.script![1]);
    expect(JSON.stringify(hello)).toBe(before);
  });

  it("adds valid actions from every row's menu", () => {
    const assets = { characters };
    for (const row of timelineRows(hello)) {
      for (const kind of actionsForRow(row.kind)) {
        if (["put", "release", "light", "fall", "getUp"].includes(kind)) continue;
        const action = actionTemplate(hello, row.id, kind, 4, assets);
        const { doc } = addAction(hello, action);
        expect(errors(doc), `${row.id} + ${kind}`).toEqual([]);
      }
    }
    expect(actionTemplate(hello, "actor:pip", "play", 0, { characters })).toMatchObject({ actor: "pip", clip: "wave" });
  });

  it("starts a new pose on the face: the emotion control, on happy when the rig has it", () => {
    expect(actionTemplate(hello, "actor:pip", "pose", 0, { characters })).toMatchObject({ actor: "pip", control: "emotion", value: "happy" });
    // A rig whose first pose control is not the face, and whose emotions have no happy one.
    const emotion = pip.controls!.emotion as { type: "pose"; poses: Record<string, unknown> };
    const { happy: _, ...others } = emotion.poses;
    const odd = { ...pip, controls: { view: { type: "pose", poses: { front: {}, side: {} } }, ...pip.controls, emotion: { ...emotion, poses: others } } } as unknown as ToonDoc;
    const made = actionTemplate(hello, "actor:pip", "pose", 0, { characters: { pip: odd } }) as { control: string; value: string };
    expect(made.control).toBe("emotion");
    expect(made.value).toBe(Object.keys(others)[1]);
    // No emotion control at all: the first pose control, its second pose.
    const { emotion: __, ...rest } = odd.controls!;
    expect(actionTemplate(hello, "actor:pip", "pose", 0, { characters: { pip: { ...odd, controls: rest } as ToonDoc } })).toMatchObject({ control: "view", value: "side" });
  });

  it("finds the actions an issue points at", () => {
    expect(issueActions("script[12] (pose)")).toEqual([12]);
    expect(issueActions("script[3].x")).toEqual([3]);
    expect(issueActions("actors[0]")).toEqual([]);
  });

  it("stacks overlapping blocks into the fewest lanes", () => {
    expect(packLanes([])).toEqual([]);
    expect(packLanes([[0, 10], [1, 2], [2, 3], [2.5, 4]])).toEqual([0, 1, 1, 2]);
    // Order in the input does not matter; touching spans share a lane.
    expect(packLanes([[5, 6], [0, 5]])).toEqual([0, 0]);
  });

  it("computes waveform peaks and the audio a block draws", () => {
    const samples = new Float32Array([0, 0.5, -1, 0.25, 0, 0, 0.1, -0.2]);
    expect(waveformPeaks(samples, 4)).toEqual([0.5, 1, 0, 0.2].map((v) => Math.fround(v)));
    expect(waveformPeaks([], 3)).toEqual([0, 0, 0]);
    expect(blockAudio({ at: 0, action: "sound", audio: "music", from: 2 } as never)).toEqual({ id: "music", offset: 2 });
    expect(blockAudio({ at: 0, action: "say", actor: "a", text: "hi" } as never)).toBeUndefined();
  });

  it("matches the scene's asset paths with picked files by name", () => {
    expect(matchAssetFiles(hello.characters, ["l1.wav", "PIP.toon.json"])).toEqual({ pip: "PIP.toon.json" });
    expect(matchAssetFiles(hello.audio, ["l1.wav", "l3.wav"])).toEqual({ l1: "l1.wav", l3: "l3.wav" });
  });

  it("keeps undo history and coalesces a drag into one step", () => {
    let s = initialSceneState(hello, "hello.scene.json");
    s = sceneReducer(s, { type: "edit", doc: moveAction(hello, 0, 1), gesture: "drag" });
    s = sceneReducer(s, { type: "edit", doc: moveAction(s.doc, 0, 2), gesture: "drag" });
    s = sceneReducer(s, { type: "endGesture" });
    expect(s.past.length).toBe(1);
    s = sceneReducer(s, { type: "edit", doc: deleteActions(s.doc, [0]), select: [0] });
    expect(s.past.length).toBe(2);
    s = sceneReducer(s, { type: "undo" });
    s = sceneReducer(s, { type: "undo" });
    expect(s.doc).toBe(hello);
    s = sceneReducer(s, { type: "redo" });
    expect(s.doc.script![0].at).toBe(2);
    expect(sceneReducer(s, { type: "time", time: 999 }).time).toBe(hello.duration);
  });
});

describe("curve editor helpers", () => {
  const channel = "bones.armFar1.rotation";

  it("samples the curve the engine plays", () => {
    expect(isCurveChannel(pip, "idle", channel)).toBe(true);
    const samples = curveSamples(pip, "idle", channel, 30);
    expect(samples.length).toBe(31);
    for (const [t, v] of samples) expect(v).toBeCloseTo(clipValue(pip, "idle", channel, t) as number, 9);
    const [lo, hi] = valueRange(samples);
    expect(lo).toBeLessThan(Math.min(...samples.map((s) => s[1])));
    expect(hi).toBeGreaterThan(Math.max(...samples.map((s) => s[1])));
    expect(valueRange([], [])).toEqual([-1, 1]);
    expect(component([3, 4], 1)).toBe(4);
    expect(component("x" as never)).toBeUndefined();
  });

  it("drags a key's value, keeping its time and ease", () => {
    const keys = trackKeys(pip, "idle", channel);
    const next = setKeyValue(pip, "idle", channel, 1, 12);
    const k = trackKeys(next, "idle", channel)[1];
    expect(k[0]).toBe(keys[1][0]);
    expect(k[1]).toBe(12);
  });

  it("holds a stepped key's value until the key", () => {
    const keys = trackKeys(pip, "idle", channel);
    const stepped = setKeyEase(pip, "idle", channel, 1, "step");
    const mid = (keys[0][0] + keys[1][0]) / 2;
    expect(clipValue(stepped, "idle", channel, mid)).toBeCloseTo(keys[0][1] as number, 9);
    expect(clipValue(stepped, "idle", channel, keys[1][0])).toBeCloseTo(keys[1][1] as number, 9);
  });

  it("round-trips bezier handles", () => {
    const a: [number, number] = [0, 0];
    const b: [number, number] = [2, 10];
    const ease: [number, number, number, number] = [0.25, 0.1, 0.25, 1];
    const [h1, h2] = easeHandles(a, b, ease);
    expect(h1).toEqual([0.5, 1]);
    expect(handlesToEase(a, b, h1, h2)).toEqual(ease);
    // Time is clamped into the segment (CSS x in 0–1); value overshoot is kept.
    expect(handlesToEase(a, b, [-1, 20], [3, -5])).toEqual([0, 2, 1, -0.5]);
    const doc = makeBezier(pip, "idle", channel, 1);
    expect(keyBezier(doc, "idle", channel, 1)).toEqual([0.42, 0, 0.58, 1]);
    expect(keyBezier(pip, "idle", channel, 1)).toBeUndefined();
  });
});

describe("pose library", () => {
  it("captures a pose and applies it as keys elsewhere", () => {
    const keys = trackKeys(pip, "idle", "bones.armFar1.rotation");
    const pose = capturePose(pip, "idle", keys[1][0]);
    expect(pose["bones.armFar1.rotation"]).toBe(keys[1][1]);
    const rig = compileRig(pip);
    const { doc, skipped } = applyPose(pip, rig, "idle", 0.75, { ...pose, "bones.nope.rotation": 3 });
    expect(skipped).toEqual(["bones.nope.rotation"]);
    for (const [ch, v] of Object.entries(pose)) expect(clipValue(doc, "idle", ch, 0.75)).toBeCloseTo(v as number, 9);
  });

  it("captures one limb: a bone and its children", () => {
    const sub = boneSubtree(pip, "armFar1");
    expect(sub).toEqual(["armFar1", "armFar2"]);
    const pose = capturePose(pip, "idle", 0, sub);
    expect(Object.keys(pose)).toEqual(["bones.armFar1.rotation"]);
  });

  it("parses an exported library and rejects anything else", () => {
    expect(parsePoseLibrary('[{"name":"a","channels":{"bones.x.rotation":1}}]')).toHaveLength(1);
    expect(parsePoseLibrary('{"name":"a","channels":{}}')).toHaveLength(1);
    expect(() => parsePoseLibrary('[{"channels":{}}]')).toThrow(/not a pose library/);
  });
});
