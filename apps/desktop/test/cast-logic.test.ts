import { describe, expect, it } from "vitest";
import type { CastMember, Manifest } from "../src/project/schema";
import { EMPTY_FILTER, allRoles, allTags, dropIndex, fileKey, filterAndSort, matches, parseQuery, parseTags, sceneUses, scenesUsing, selectionInOrder, usageIndex } from "../src/workspaces/cast/logic";

const cast: CastMember[] = [
  { id: "pip", name: "Pip", file: "characters/pip.toon.json", role: "lead", tags: ["frog", "kid"], notes: "Talks to everyone." },
  { id: "pom", name: "Pom", file: "characters/pom.toon.json", role: "supporting", tags: ["critter"] },
  { id: "gloop", name: "Gloop", file: "characters/gloop.toon.json", role: "supporting", tags: ["monster", "kid"], source: { builder: "blob", look: { color: "#fff" } } },
  { id: "ana", name: "Ána", file: "characters/ana.toon.json", tags: [] },
];
const ids = (l: CastMember[]) => l.map((m) => m.id);

describe("cast filter and sort", () => {
  it("matches words against name, id, role, tags, notes and kind (accents ignored)", () => {
    const f = (query: string) => ids(filterAndSort(cast, { ...EMPTY_FILTER, query }, "manual"));
    expect(f("")).toEqual(["pip", "pom", "gloop", "ana"]);
    expect(f("pom")).toEqual(["pom"]);
    expect(f("kid")).toEqual(["pip", "gloop"]);
    expect(f("everyone")).toEqual(["pip"]);
    expect(f("blob")).toEqual(["gloop"]);
    expect(f("ana")).toEqual(["ana"]);
    expect(f("ÁNA")).toEqual(["ana"]);
  });

  it("understands tag:, role: and kind: terms", () => {
    expect(parseQuery("tag:Kid pip role:lead").terms).toEqual([
      { key: "tag", value: "kid" },
      { key: "role", value: "lead" },
    ]);
    const f = (query: string) => ids(filterAndSort(cast, { ...EMPTY_FILTER, query }, "manual"));
    expect(f("tag:kid")).toEqual(["pip", "gloop"]);
    expect(f("tag:kid role:sup")).toEqual(["gloop"]);
    expect(f("kind:rig")).toEqual(["pip", "pom", "ana"]);
    expect(f("kind:blob")).toEqual(["gloop"]);
  });

  it("filters by role and by every selected tag", () => {
    expect(ids(filterAndSort(cast, { ...EMPTY_FILTER, role: "supporting" }, "manual"))).toEqual(["pom", "gloop"]);
    expect(ids(filterAndSort(cast, { ...EMPTY_FILTER, tags: ["kid", "monster"] }, "manual"))).toEqual(["gloop"]);
    expect(matches(cast[0], { query: "", role: "LEAD", tags: ["FROG"] })).toBe(true);
  });

  it("sorts by name, role (the usual roles first, none last) and kind, stable otherwise", () => {
    expect(ids(filterAndSort(cast, EMPTY_FILTER, "name"))).toEqual(["ana", "gloop", "pip", "pom"]);
    expect(ids(filterAndSort(cast, EMPTY_FILTER, "role"))).toEqual(["pip", "gloop", "pom", "ana"]);
    expect(ids(filterAndSort(cast, EMPTY_FILTER, "kind"))).toEqual(["gloop", "ana", "pip", "pom"]);
    expect(ids(filterAndSort(cast, EMPTY_FILTER, "manual"))).toEqual(["pip", "pom", "gloop", "ana"]);
  });

  it("lists tags by use and roles with the usual ones first", () => {
    expect(allTags(cast)).toEqual(["kid", "critter", "frog", "monster"]);
    expect(allRoles([...cast, { id: "x", name: "X", file: "x.toon.json", role: "villain" }])).toEqual(["lead", "supporting", "background", "extra", "villain"]);
  });

  it("parses typed tags", () => {
    expect(parseTags(" Kid, frog ,, kid\nBig  Hero ")).toEqual(["kid", "frog", "big hero"]);
    expect(parseTags("")).toEqual([]);
  });
});

describe("cast usage", () => {
  const m = {
    cast,
    scenes: [
      { id: "s01", name: "Hello", file: "scenes/s01.scene.json" },
      { id: "s02", name: "Meet", file: "scenes/s02.scene.json" },
      { id: "s03", name: "Gone", file: "scenes/s03.scene.json" },
    ],
  } as unknown as Manifest;
  const scenes = {
    "scenes/s01.scene.json": { characters: { pip: "../characters/pip.toon.json", pom: "../characters/pom.toon.json" } },
    "scenes/s02.scene.json": { characters: { hero: "../characters/pip.toon.json", ext: "/abs/characters/gloop.toon.json", web: "https://x/characters/gloop.toon.json" } },
    "scenes/s03.scene.json": undefined,
  };

  it("finds the scenes whose characters point at a file (whatever the key), ignoring external references", () => {
    expect(scenesUsing(m, "characters/pip.toon.json", scenes).map((s) => s.id)).toEqual(["s01", "s02"]);
    expect(scenesUsing(m, "characters/gloop.toon.json", scenes)).toEqual([]);
    expect(sceneUses("scenes/s01.scene.json", undefined, "characters/pip.toon.json")).toBe(false);
  });

  it("indexes every member", () => {
    const ix = usageIndex(m, scenes);
    expect(ix.get("characters/pom.toon.json")?.map((s) => s.id)).toEqual(["s01"]);
    expect(ix.get("characters/ana.toon.json")).toEqual([]);
  });
});

describe("cast selection and reordering", () => {
  it("keeps the selection in cast order without unknown ids", () => {
    expect(selectionInOrder(cast, ["gloop", "nope", "pip", "pip"])).toEqual(["pip", "gloop"]);
  });

  it("computes reorder indices for a drop before or after a card", () => {
    expect(dropIndex(cast, "pip", "gloop", false)).toEqual({ from: 0, to: 1 });
    expect(dropIndex(cast, "pip", "gloop", true)).toEqual({ from: 0, to: 2 });
    expect(dropIndex(cast, "ana", "pip", false)).toEqual({ from: 3, to: 0 });
    expect(dropIndex(cast, "pom", "pip", true)).toBeNull(); // already there
    expect(dropIndex(cast, "pip", "pip", true)).toBeNull();
    expect(dropIndex(cast, "x", "pip", true)).toBeNull();
  });

  it("makes file thumbnail keys from the stamp", () => {
    expect(fileKey(10, 20)).toBe("file:10:20");
  });
});
