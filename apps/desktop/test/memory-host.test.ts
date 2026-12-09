import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { createMemoryHost, unsafeEntry } from "../src/host/memory";

describe("memory host", () => {
  it("reads, writes, lists, renames and removes", async () => {
    const h = createMemoryHost({ storage: null });
    await h.writeText("/p/a/b.txt", "hi");
    expect(await h.readText("/p/a/b.txt")).toBe("hi");
    expect(await h.exists("/p/a")).toBe(true);
    expect((await h.list("/p/a")).map((e) => e.name)).toEqual(["b.txt"]);
    await h.rename("/p/a/b.txt", "/p/c.txt");
    expect(await h.exists("/p/a/b.txt")).toBe(false);
    await h.copy("/p/c.txt", "/p/d.txt");
    expect(await h.readText("/p/d.txt")).toBe("hi");
    await h.remove("/p");
    expect(await h.exists("/p/c.txt")).toBe(false);
    await expect(h.readText("/nope")).rejects.toThrow();
  });
  it("round-trips an archive, leaving renders out", async () => {
    let downloaded = "";
    const h = createMemoryHost({ storage: null, ui: { download: (name) => (downloaded = name) } });
    await h.writeText("/p/project.animestudio.json", "{}");
    await h.writeText("/p/scenes/a.scene.json", "{}");
    await h.writeText("/p/renders/out.mp4", "x");
    await h.exportArchive("/p", "/downloads/p.animestudio");
    expect(downloaded).toBe("p.animestudio");
    const dir = await h.importArchive("/downloads/p.animestudio", "/q");
    expect(dir).toBe("/q");
    expect(await h.readText("/q/scenes/a.scene.json")).toBe("{}");
    expect(await h.exists("/q/renders/out.mp4")).toBe(false);
    await expect(h.importArchive("/downloads/p.animestudio", "/q")).rejects.toThrow(/not empty/);
  });
  it("refuses zip-slip entries", async () => {
    expect(unsafeEntry("../evil.txt")).toBe(true);
    expect(unsafeEntry("/abs.txt")).toBe(true);
    expect(unsafeEntry("a/../../b")).toBe(true);
    expect(unsafeEntry("a/b.txt")).toBe(false);
    const h = createMemoryHost({ storage: null });
    h.fs.write("/evil.animestudio", zipSync({ "../x.txt": new Uint8Array([1]) }));
    await expect(h.importArchive("/evil.animestudio", "/q")).rejects.toThrow(/unsafe/);
    expect(await h.exists("/x.txt")).toBe(false);
  });
  it("collects render frames but cannot encode", async () => {
    const h = createMemoryHost({ storage: null });
    const job = await h.renderStart({ output: "/r/out.mp4", width: 2, height: 2, fps: 30 });
    await h.renderFrame(job, new Uint8Array([1, 2]));
    await expect(h.renderFinish(job)).rejects.toThrow(/ffmpeg/);
    expect(await h.exists("/r/out_frames/frame_00001.png")).toBe(true);
  });
});
