import type { SceneDoc } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { characterHeight, projectFiles, projectReader, sceneDependencies } from "../src/workspaces/scenes/files";
import { sampleHost } from "./helpers";

const DIR = "/projects/Puddle Park";

describe("scene files from the project", () => {
  it("reads characters and cues by the scene's relative paths", async () => {
    const host = sampleHost(DIR);
    const reader = projectReader({ host, dir: DIR, open: {} }, "scenes/s01.scene.json");
    const pip = (await reader.character("pip", "../characters/pip.toon.json")) as { name?: string };
    expect(pip).toBeTypeOf("object");
    expect(await reader.lipsync("l1", "../audio/l1.cues.json")).toHaveProperty("mouthCues");
    expect(await reader.character("x", "../characters/nobody.toon.json")).toBeUndefined();
    expect(await reader.audio("x", "../audio/nothing.wav")).toBeUndefined();
    expect(await reader.character("x", "https://example.test/pip.toon.json")).toBeUndefined();
  });

  it("prefers an open document's current state", async () => {
    const host = sampleHost(DIR);
    const edited = { edited: true };
    const reader = projectReader({ host, dir: DIR, open: { "characters/pip.toon.json": edited } }, "scenes/s01.scene.json");
    expect(await reader.character("pip", "../characters/pip.toon.json")).toBe(edited);
  });

  it("lists what a scene depends on and the project's files of a kind", async () => {
    const host = sampleHost(DIR);
    const doc = JSON.parse(await host.readText(`${DIR}/scenes/s01.scene.json`)) as SceneDoc;
    expect(sceneDependencies(doc, "scenes/s01.scene.json")).toEqual([
      "characters/pip.toon.json",
      "audio/l1.cues.json",
      "audio/l2.cues.json",
      "audio/l3.cues.json",
      "audio/l1.wav",
      "audio/l2.wav",
      "audio/l3.wav",
    ]);
    expect(await projectFiles(host, DIR, "audio", [".wav"])).toEqual(["audio/l1.wav", "audio/l2.wav", "audio/l3.wav"]);
    expect(await projectFiles(host, DIR, "audio", [".cues.json"])).toHaveLength(3);
  });

  it("measures a character's height for sizing", async () => {
    const host = sampleHost(DIR);
    expect(characterHeight(JSON.parse(await host.readText(`${DIR}/characters/pip.toon.json`)))).toBe(390);
    expect(characterHeight({ nope: true })).toBeUndefined();
  });
});
