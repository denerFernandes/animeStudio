import { compileScene, evaluateScene, frameToSVG } from "@anime-studio/core";
import { beforeEach, describe, expect, it } from "vitest";
import { setHost } from "../src/host";
import { validateSet } from "../src/project/schema";
import { initProjectStore } from "../src/project/store";
import { importArtFile } from "../src/workspaces/sets/importing";
import { addItem, setSource, setToScene } from "../src/workspaces/sets/model";
import { sampleHost } from "./helpers";

const DIR = "/projects/Puddle Park";
// A 2 × 1 PNG.
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8DwHwQZGBgAHvIB/0uaPdQAAAAASUVORK5CYII="), (c) => c.charCodeAt(0));
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 150 100"><defs><linearGradient id="a"><stop offset="0" stop-color="#f80"/></linearGradient></defs><rect width="150" height="100" fill="url(#a)"/><image href="https://example.com/x.png" width="10" height="10"/></svg>`;

describe("importing art", () => {
  let host = sampleHost();
  let store = initProjectStore(host);
  beforeEach(async () => {
    host = sampleHost();
    setHost(host);
    store = initProjectStore(host);
    await store.getState().openProject(DIR);
    await host.writeBytes("/uploads/Sign Board.svg", new TextEncoder().encode(SVG));
    await host.writeBytes("/uploads/dot.png", PNG);
  });

  it("copies the files into assets/ and makes art the engine draws (SVG inlined, images embedded)", async () => {

    const svg = await importArtFile("/uploads/Sign Board.svg", "sign");
    expect(svg.asset).toBe("assets/Sign-Board.svg");
    expect([svg.width, svg.height]).toEqual([300, 200]);
    expect(svg.art).toContain("url(#sign-a)");
    expect(svg.art).not.toContain("example.com");
    expect(await host.exists(`${DIR}/assets/Sign-Board.svg`)).toBe(true);

    const png = await importArtFile("/uploads/dot.png", "dot");
    expect([png.width, png.height]).toEqual([2, 1]);
    expect(png.art).toMatch(/^<image href="data:image\/png;base64,/);
    // A second import of the same name gets a free file.
    expect((await importArtFile("/uploads/dot.png", "dot")).asset).toBe("assets/dot-2.png");

    let set = (await store.getState().readDocument("sets/park.set.json")) as Parameters<typeof setToScene>[0];
    const a = addItem(set, "layer", { id: "sign", art: svg.art });
    set = setSource(a.doc, a.ref, svg.asset);
    set = addItem(set, "prop", { id: "dot", art: png.art }).doc;
    expect(validateSet(set).ok).toBe(true);
    const out = frameToSVG(evaluateScene(compileScene(setToScene(set), { characters: {} }), 0));
    expect(out).toContain("data:image/png;base64,");
    expect(out).toContain('id="sign-a"');
  });

  it("refuses files that are not art", async () => {
    await expect(importArtFile("/uploads/notes.txt", "x")).rejects.toThrow(/not an SVG drawing or an image/);
  });
});
