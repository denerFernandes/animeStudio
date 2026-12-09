import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type SceneDoc, compileScene, validateScene } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { emptyScene } from "../src/project/io";
import type { SetDoc } from "../src/project/schema";
import { addCastActors, audioIdFor, audioTarget, groundOf, newSceneDoc, projectFileOf, registerAudio, retargetRef, scaleFor, sceneSummary, spotsFor, uniqueActorId } from "../src/workspaces/scenes/model";

const sample = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../sample/puddle-park/${rel}`, import.meta.url)), "utf8"));
const manifest = { width: 1920, height: 1080, fps: 30 };
const park = sample("sets/park.set.json") as SetDoc;

describe("new scenes", () => {
  it("starts empty at the project's size and frame rate, on a ground line", () => {
    const doc = newSceneDoc(manifest, "scenes/a.scene.json");
    expect(doc).toMatchObject({ format: "toon-scene", width: 1920, height: 1080, fps: 30, duration: 5, characters: {}, actors: [], script: [] });
    expect(doc.world?.ground).toBe(896);
    expect(validateScene(doc).ok).toBe(true);
  });

  it("applies a set and stands the cast on its marks, facing the middle", () => {
    const doc = newSceneDoc(manifest, "scenes/a.scene.json", {
      set: park,
      duration: 8,
      cast: [
        { id: "pip", file: "characters/pip.toon.json", height: 390 },
        { id: "pom", file: "characters/pom.toon.json", height: 442 },
      ],
    });
    expect(doc.duration).toBe(8);
    expect(doc.layers?.every((l) => l.id.startsWith("set."))).toBe(true);
    expect(doc.world?.ground).toBe(900);
    expect(doc.characters).toEqual({ pip: "../characters/pip.toon.json", pom: "../characters/pom.toon.json" });
    // Two actors on a set with three marks: the outer ones.
    expect(doc.actors).toEqual([
      { id: "pip", character: "pip", x: 420, y: 900, scale: 1.45 },
      { id: "pom", character: "pom", x: 1460, y: 900, scale: 1.25, flip: true },
    ]);
    const chars = { pip: sample("characters/pip.toon.json"), pom: sample("characters/pom.toon.json") };
    expect(validateScene(doc, { characters: chars }).ok).toBe(true);
    expect(() => compileScene(doc, { characters: chars })).not.toThrow();
  });
});

describe("placing cast members", () => {
  it("sizes characters to about half the frame", () => {
    expect(scaleFor(1080, 390)).toBe(1.45);
    expect(scaleFor(1080, 217)).toBe(1.85); // short ones count as 300 tall
    expect(scaleFor(1080)).toBe(1);
    expect(scaleFor(100, 10000)).toBe(0.2);
  });

  it("finds free spots: marks spread, then the thirds, away from who is there", () => {
    expect(spotsFor(1920, 1, [], [{ x: 420 }, { x: 960 }, { x: 1460 }])).toEqual([960]);
    expect(spotsFor(1920, 3, [], [{ x: 1460 }, { x: 420 }, { x: 960 }])).toEqual([420, 960, 1460]);
    expect(spotsFor(1920, 1, [420])).toEqual([1440]);
    expect(spotsFor(1920, 2, [480, 1440])).toEqual([230, 960]);
    expect(spotsFor(1920, 12, []).length).toBe(12);
  });

  it("adds actors with unique ids and paths relative to the scene", () => {
    const base = newSceneDoc(manifest, "scenes/a.scene.json", { cast: [{ id: "pip", file: "characters/pip.toon.json" }] });
    const r = addCastActors(base, "scenes/a.scene.json", [{ id: "pip", file: "characters/pip.toon.json" }, { id: "gloop", file: "characters/sub/gloop.toon.json", height: 217 }]);
    expect(r.ids).toEqual(["pip-2", "gloop"]);
    expect(r.doc.characters).toEqual({ pip: "../characters/pip.toon.json", gloop: "../characters/sub/gloop.toon.json" });
    expect(r.doc.actors!.map((a) => a.id)).toEqual(["pip", "pip-2", "gloop"]);
    expect(r.doc.actors!.every((a) => a.y === groundOf(base))).toBe(true);
    expect(uniqueActorId(r.doc, "pip")).toBe("pip-3");
    expect(addCastActors(base, "scenes/a.scene.json", [])).toEqual({ doc: base, ids: [] });
  });

  it("keeps an existing character path when the cast member is already in the scene", () => {
    const base = { ...emptyScene(manifest), characters: { pip: "./elsewhere/pip.toon.json" } } as SceneDoc;
    expect(addCastActors(base, "scenes/a.scene.json", [{ id: "pip", file: "characters/pip.toon.json" }]).doc.characters.pip).toBe("./elsewhere/pip.toon.json");
  });
});

describe("audio and references", () => {
  it("names audio ids after the file, unique in the scene", () => {
    const doc = { ...emptyScene(manifest), audio: { "line-1": "../audio/x.wav" } } as SceneDoc;
    expect(audioIdFor("Line 1.wav", doc)).toBe("line-1-2");
    expect(audioIdFor("hello.cues.json", doc)).toBe("hello");
  });

  it("copies into audio/ without overwriting", () => {
    expect(audioTarget("/uploads/Hello World.wav", [])).toBe("audio/Hello World.wav");
    expect(audioTarget("hello.wav", ["audio/hello.wav", "audio/hello-2.wav"])).toBe("audio/hello-3.wav");
    expect(audioTarget("l1.cues.json", ["audio/l1.cues.json"])).toBe("audio/l1-2.cues.json");
    expect(audioTarget("we!rd:name.mp3", [])).toBe("audio/we_rd_name.mp3");
  });

  it("registers audio and cues relative to the scene", () => {
    const doc = registerAudio(emptyScene(manifest), "scenes/a.scene.json", "hi", "audio/hi.wav", "audio/hi.cues.json");
    expect(doc.audio).toEqual({ hi: "../audio/hi.wav" });
    expect(doc.lipsync).toEqual({ hi: "../audio/hi.cues.json" });
    expect(registerAudio(emptyScene(manifest), "scenes/a.scene.json", "x", "audio/x.mp3").lipsync).toBeUndefined();
  });

  it("points a missing reference at a project file", () => {
    const doc = { ...emptyScene(manifest), characters: { pip: "../old/pip.toon.json" }, audio: { a: "./a.wav" } } as SceneDoc;
    expect(retargetRef(doc, { kind: "character", id: "pip" }, "scenes/s.scene.json", "characters/pip.toon.json").characters).toEqual({ pip: "../characters/pip.toon.json" });
    expect(retargetRef(doc, { kind: "audio", id: "a" }, "scenes/s.scene.json", "audio/a.wav").audio).toEqual({ a: "../audio/a.wav" });
    expect(retargetRef(doc, { kind: "lipsync", id: "a" }, "scenes/s.scene.json", "audio/a.cues.json").lipsync).toEqual({ a: "../audio/a.cues.json" });
  });

  it("resolves references against the project", () => {
    expect(projectFileOf("scenes/s.scene.json", "../characters/pip.toon.json")).toBe("characters/pip.toon.json");
    expect(projectFileOf("scenes/s.scene.json", "./local.wav")).toBe("scenes/local.wav");
    expect(projectFileOf("scenes/s.scene.json", "https://x.test/a.wav")).toBeNull();
    expect(projectFileOf("scenes/s.scene.json", "/abs/a.wav")).toBeNull();
  });
});

describe("scene cards", () => {
  it("summarises the length and the cast by name", () => {
    const doc = sample("scenes/s01.scene.json") as SceneDoc;
    const cast = sample("project.animestudio.json").cast;
    expect(sceneSummary(doc, "scenes/s01.scene.json", cast)).toEqual({ duration: 14.8, actors: 2, cast: ["Pip ×2"] });
  });
});
