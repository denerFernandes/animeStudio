import type { SceneDoc, SequenceDoc, ToonDoc } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { readJson } from "../src/project/io";
import { createProjectStore, isDirty } from "../src/project/store";
import { sampleHost } from "./helpers";

const DIR = "/projects/Puddle Park";

describe("project store", () => {
  it("opens, edits, undoes and saves a document", async () => {
    const host = sampleHost();
    const store = createProjectStore(host);
    const s = () => store.getState();
    await s().openProject(DIR);
    expect(s().manifest?.cast.map((c) => c.id)).toEqual(["pip", "pom", "gloop"]);
    const file = "characters/pip.toon.json";
    const d = await s().openDocument(file);
    expect(s().active).toBe(file);
    const doc = d.doc as ToonDoc;
    s().edit(file, { ...doc, name: "pip2" });
    expect(isDirty(s().docs[file])).toBe(true);
    expect(s().unsaved()).toEqual([file]);
    s().undo(file);
    expect(isDirty(s().docs[file])).toBe(false);
    s().redo(file);
    await s().save(file);
    expect(isDirty(s().docs[file])).toBe(false);
    expect(((await readJson(host, `${DIR}/${file}`)) as ToonDoc).name).toBe("pip2");
  });

  it("renames a character: moves the file and rewrites the scenes on disk and open", async () => {
    const host = sampleHost();
    const store = createProjectStore(host);
    const s = () => store.getState();
    await s().openProject(DIR);
    await s().openDocument("scenes/s02.scene.json");
    await s().renameItem("cast", "gloop", "glooper");
    expect(await host.exists(`${DIR}/characters/glooper.toon.json`)).toBe(true);
    expect(await host.exists(`${DIR}/characters/gloop.toon.json`)).toBe(false);
    const open = s().docs["scenes/s02.scene.json"].doc as SceneDoc;
    expect(open.characters.glooper).toBe("../characters/glooper.toon.json");
    expect(isDirty(s().docs["scenes/s02.scene.json"])).toBe(false);
    const onDisk = (await readJson(host, `${DIR}/scenes/s02.scene.json`)) as SceneDoc;
    expect(onDisk.characters.glooper).toBe("../characters/glooper.toon.json");
    const m = (await readJson(host, `${DIR}/project.animestudio.json`)) as { cast: { id: string }[] };
    expect(m.cast.map((c) => c.id)).toContain("glooper");
  });

  it("renames a scene: sequences follow", async () => {
    const host = sampleHost();
    const store = createProjectStore(host);
    await store.getState().openProject(DIR);
    await store.getState().renameItem("scenes", "s01", "opening");
    const seq = (await readJson(host, `${DIR}/sequences/ep01.sequence.json`)) as SequenceDoc;
    expect(seq.scenes.opening).toBe("../scenes/opening.scene.json");
    expect(seq.shots.some((x) => x.scene === "opening")).toBe(true);
  });

  it("adds, duplicates and removes items", async () => {
    const host = sampleHost();
    const store = createProjectStore(host);
    const s = () => store.getState();
    await s().openProject(DIR);
    const id = await s().duplicateItem("cast", "pip");
    expect(await host.exists(`${DIR}/characters/${id}.toon.json`)).toBe(true);
    await s().openDocument(`characters/${id}.toon.json`);
    await s().removeItem("cast", id, { deleteFile: true });
    expect(s().docs[`characters/${id}.toon.json`]).toBeUndefined();
    expect(await host.exists(`${DIR}/characters/${id}.toon.json`)).toBe(false);
  });

  it("creates a project", async () => {
    const host = sampleHost();
    const store = createProjectStore(host);
    const m = await store.getState().createProject("/projects/New", { name: "New", width: 1280, height: 720, fps: 24 });
    expect(m.name).toBe("New");
    expect(await host.exists("/projects/New/project.animestudio.json")).toBe(true);
    expect(await host.exists("/projects/New/scenes")).toBe(true);
  });
});
