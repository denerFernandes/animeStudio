import type { SceneDoc } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import type { SetDoc } from "../src/project/schema";
import { applySet, removeSet } from "../src/project/sets";

describe("sets", () => {
  const scene = { version: 1, width: 100, height: 100, fps: 30, duration: 1, characters: {}, layers: [{ id: "own", svg: "<svg/>" }] } as unknown as SceneDoc;
  const set = { format: "animestudio.set", version: 1, width: 100, height: 100, background: "#123456", layers: [{ id: "sky", svg: "<svg/>" }], props: [], marks: [] } as unknown as SetDoc;
  it("applies, re-applies and removes a set", () => {
    const once = applySet(scene, set);
    expect(once.layers?.map((l) => l.id)).toEqual(["own", "set.sky"]);
    expect(once.background).toBe("#123456");
    const twice = applySet(once, set);
    expect(twice.layers?.map((l) => l.id)).toEqual(["own", "set.sky"]);
    expect(removeSet(twice).layers?.map((l) => l.id)).toEqual(["own"]);
  });
});
