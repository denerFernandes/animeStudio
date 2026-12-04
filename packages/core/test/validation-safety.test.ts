/**
 * 0.3 validation and safety: unknown pose values, views and clips are errors naming the valid
 * ones; every script error is reported; overlapping walks warn; previews frame tall characters.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type ActionDef,
  type SceneDoc,
  SceneError,
  type ToonDoc,
  compileRig,
  compileScene,
  evaluateScene,
  nodeBounds,
  poseNames,
  previewScene,
  previewSceneDoc,
  validateScene,
} from "../src";

const pip = JSON.parse(readFileSync(new URL("../../../examples/characters/pip.toon.json", import.meta.url), "utf8")) as ToonDoc;

const sceneOf = (script: ActionDef[], extra: Partial<SceneDoc> = {}): SceneDoc => ({
  format: "toon-scene",
  version: 1,
  width: 800,
  height: 600,
  fps: 30,
  duration: 6,
  characters: { pip: "pip.toon.json" },
  actors: [{ id: "p", character: "pip", x: 100, y: 500 }],
  script,
  ...extra,
});

const errorsOf = (doc: SceneDoc, characters: Record<string, ToonDoc> = { pip }) => {
  const r = validateScene(doc, { characters });
  return r.issues.filter((i) => i.severity === "error");
};

async function cartoon(): Promise<ToonDoc> {
  const kit = await import("../../kit/src");
  return kit.cartoonCharacter({
    name: "Tito", build: "child", skin: "#f6d3b8", hair: "spiky", hairColor: "#c8612e", top: "stripes", topColor: "#f2b544", top2: "#fbf3df",
    bottom: "shorts", bottomColor: "#4f6fa8", shoes: "sneakers", shoeColor: "#e2584a", socks: "#ffffff",
  } as never);
}

describe("unknown pose values, views and clips", () => {
  it("an emotion the character does not have is an error naming the valid ones", () => {
    const issues = errorsOf(sceneOf([{ at: 0, actor: "p", action: "pose", control: "emotion", value: "dizzy" }]));
    expect(issues).toEqual([
      { path: "script[0] (pose)", message: '"dizzy" is not a pose of the "emotion" control of "pip". Valid: happy, sad, surprised.', severity: "error" },
    ]);
  });

  it("checks weight blends, `set` on a pose control and tracks too; known names and null pass", () => {
    const issues = errorsOf(
      sceneOf(
        [
          { at: 0, actor: "p", action: "pose", control: "emotion", value: { happy: 0.5, angry: 0.5 } },
          { at: 1, actor: "p", action: "set", channel: "controls.emotion", value: "grumpy" },
          { at: 2, actor: "p", action: "pose", control: "emotion", value: { happy: 0.4, sad: 0.6 } },
          { at: 3, actor: "p", action: "pose", control: "emotion", value: null },
        ],
        { tracks: { "actors.p.controls.emotion": [{ t: 0, v: "sad" }, { t: 1, v: "bored" }] } },
      ),
    );
    expect(issues.map((i) => i.path)).toEqual(['tracks["actors.p.controls.emotion"]']);
    expect(issues[0].message).toContain('"bored" is not a pose');
    // Without the bad track: both bad script actions, each at its own path.
    const script = errorsOf(
      sceneOf([
        { at: 0, actor: "p", action: "pose", control: "emotion", value: { happy: 0.5, angry: 0.5 } },
        { at: 1, actor: "p", action: "set", channel: "controls.emotion", value: "grumpy" },
        { at: 2, actor: "p", action: "pose", control: "emotion", value: { happy: 0.4, sad: 0.6 } },
      ]),
    );
    expect(script.map((i) => [i.path, i.message.split(".")[0]])).toEqual([
      ["script[0] (pose)", '"angry" is not a pose of the "emotion" control of "pip"'],
      ["script[1] (set)", '"grumpy" is not a pose of the "emotion" control of "pip"'],
    ]);
  });

  it("an unknown clip names the clips (play and walkTo)", () => {
    const issues = errorsOf(
      sceneOf([
        { at: 0, actor: "p", action: "play", clip: "wavee" },
        { at: 1, actor: "p", action: "walkTo", x: 300, clip: "strut" },
      ]),
    );
    expect(issues.map((i) => i.message)).toEqual([
      'unknown clip "wavee". Known clips: idle, wave, walk, kick, jump.',
      'walkTo needs a "strut" clip on "pip". Known clips: idle, wave, walk, kick, jump.',
    ]);
  });

  it("a view the character does not draw is an error; a mirrored body view points to `flip`", async () => {
    const tito = await cartoon();
    const rig = compileRig(tito);
    expect(poseNames(rig, "view")).toContain("half");
    expect(poseNames(rig, "head")).toContain("~q50");
    const doc = sceneOf(
      [
        { at: 0, actor: "t", action: "pose", control: "view", value: "~half" },
        { at: 1, actor: "t", action: "pose", control: "view", value: "q30" },
        // A head turned on its own has mirrored drawings: valid.
        { at: 2, actor: "t", action: "pose", control: "head", value: "~q50" },
        { at: 3, actor: "t", action: "pose", control: "view", value: "q24", duration: 0.4 },
      ],
      { characters: { tito: "tito.toon.json" }, actors: [{ id: "t", character: "tito", x: 400, y: 500 }] },
    );
    const issues = errorsOf(doc, { tito });
    expect(issues.map((i) => i.path)).toEqual(["script[0] (pose)", "script[1] (pose)"]);
    expect(issues[0].message).toContain('"~half" is not a pose of the "view" control of "Tito". Valid: profile, front, half, q24');
    expect(issues[0].message).toContain('use "half" and turn the actor round with its "flip"');
    expect(issues[1].message).not.toContain("flip");
  });
});

describe("every script error is reported", () => {
  const doc = sceneOf([
    { at: 2, actor: "q", action: "play", clip: "idle" },
    { at: 0, actor: "p", action: "pose", control: "emotion", value: "dizzy" },
    { at: 1, actor: "p", action: "play", clip: "idle" },
    { at: 0.5, actor: "p", action: "play", clip: "wavee" },
  ]);

  it("validateScene lists one error per bad action, in script order, with its path", () => {
    expect(errorsOf(doc).map((i) => i.path)).toEqual(["script[0] (play)", "script[1] (pose)", "script[3] (play)"]);
    expect(errorsOf(doc)[0].message).toBe('unknown actor "q". Known actors: p.');
  });

  it("compileScene still throws: one SceneError listing them all", () => {
    let err: unknown;
    try {
      compileScene(doc, { characters: { pip } });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(SceneError);
    const e = err as SceneError;
    expect(e.problems).toHaveLength(3);
    expect(e.message).toMatch(/^3 errors in the script:\n {2}- script\[0\] \(play\): unknown actor "q"/);
  });

  it("a single error keeps its own message and path", () => {
    const one = sceneOf([{ at: 0, actor: "p", action: "play", clip: "wavee" }]);
    expect(() => compileScene(one, { characters: { pip } })).toThrow('script[0] (play): unknown clip "wavee"');
    try {
      compileScene(one, { characters: { pip } });
    } catch (e) {
      expect((e as SceneError).path).toBe("script[0] (play)");
      expect((e as SceneError).detail).toBe('unknown clip "wavee". Known clips: idle, wave, walk, kick, jump.');
    }
  });
});

describe("overlapping walkTo", () => {
  it("warns, naming both walks", () => {
    const r = validateScene(
      sceneOf([
        { at: 1, actor: "p", action: "walkTo", x: 600 },
        { at: 2, actor: "p", action: "walkTo", x: 200 },
      ]),
      { characters: { pip } },
    );
    expect(r.ok).toBe(true);
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]).toMatchObject({ path: "script[1] (walkTo)", severity: "warning" });
    // 500 px at the default 220 px/s: 1–3.273 s.
    expect(r.issues[0].message).toMatch(/^walkTo of "p" \(2–[\d.]+ s\) overlaps script\[0\] \(1–3\.273 s\)/);
  });

  it("walks one after the other, or of different actors, do not warn", () => {
    const doc = sceneOf(
      [
        { at: 0, actor: "p", action: "walkTo", x: 300, duration: 1 },
        { at: 1, actor: "p", action: "walkTo", x: 500, duration: 1 },
        { at: 0.5, actor: "o", action: "walkTo", x: 600, duration: 2 },
      ],
      { actors: [{ id: "p", character: "pip", x: 100, y: 500 }, { id: "o", character: "pip", x: 700, y: 500 }] },
    );
    expect(validateScene(doc, { characters: { pip } }).issues).toEqual([]);
    expect(compileScene(doc, { characters: { pip } }).warnings).toBeUndefined();
  });
});

describe("previewScene frames the character by its real bounds", () => {
  const inside = (toon: ToonDoc, opts: Parameters<typeof previewScene>[1] = {}) => {
    const scene = previewScene(toon, opts);
    const b = nodeBounds(evaluateScene(scene, 0).nodes)!;
    return { b, scene };
  };

  it("a tall character is scaled down and centred, with a margin all round", async () => {
    const kit = await import("../../kit/src");
    for (const toon of [
      kit.cartoonCharacter({ name: "Stretch", build: "man", tall: true, skin: "#e9b48f", hair: "afro", hairColor: "#2a1b14", top: "shirt", topColor: "#4f6fa8", bottom: "pants", bottomColor: "#333", shoes: "dress", hat: "top" } as never),
      kit.humanCharacter({ name: "ana", skin: "#fc9", hair: "ponytail", hairColor: "#5a3a22", iris: "#3a7", outfit: "tee", top: "#e8414f", pants: "#345", shoes: "#222" } as never),
    ]) {
      const { b, scene } = inside(toon);
      const m = 0.06 * 600;
      expect(b[1]).toBeGreaterThanOrEqual(m - 1);
      expect(b[3]).toBeLessThanOrEqual(600 - m + 1);
      expect(b[0]).toBeGreaterThanOrEqual(m - 1);
      expect(b[2]).toBeLessThanOrEqual(800 - m + 1);
      // Moved (and, when that is not enough, scaled down) from the usual place.
      expect(scene.actors[0].def.scale).toBeLessThanOrEqual(1);
      expect(scene.actors[0].def).not.toMatchObject({ x: 400, y: 510, scale: 1 });
      if (toon.name === "Stretch") expect(scene.actors[0].def.scale).toBeLessThan(1);
      // Without fitting: the usual place, the tall one cut off at the top (ana's head too close to it).
      const plain = inside(toon, { fit: false });
      expect(plain.b[1]).toBeLessThan(toon.name === "Stretch" ? 0 : m + 10);
      expect(plain.scene.actors[0].def).toMatchObject({ x: 400, y: 510, scale: 1 });
    }
  });

  it("a character that fits keeps the usual place and scale", () => {
    expect(previewSceneDoc(pip).actors![0]).toMatchObject({ x: 400, y: 510, scale: 1 });
    expect(previewSceneDoc(pip, { scale: 0.5 }).actors![0]).toMatchObject({ x: 400, y: 510, scale: 0.5 });
  });
});
