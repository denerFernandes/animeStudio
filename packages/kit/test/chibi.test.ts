import { describe, expect, it } from "vitest";
import { type RenderNode, type ToonDoc, compileRig, evaluatePose, renderCharacter, validateToon } from "@anime-studio/core";
import { type CartoonAnatomy, type CartoonLook, animeStyle, cartoonAnatomy, cartoonCharacter, checkAnatomy, chibiStyle, humanCharacter, humanInfo, styledAnatomy } from "../src";

type Doc = Record<string, any>;
const keys = (nodes: RenderNode[]): string[] => nodes.flatMap((n) => [n.key, ...(n.kind === "group" ? keys(n.children) : [])]);

const girl: CartoonLook = { name: "Girl", build: "teen", female: true, skin: "#fbe0cb", hair: "animeTwintails", hairColor: "#7a4a2a", eyeColor: "#3f7a4f", top: "blouse", topColor: "#f2d24a", bottom: "skirt", bottomColor: "#2f8f8a", shoes: "dress" };
const boy: CartoonLook = { name: "Boy", build: "teen", skin: "#f3cfae", hair: "animeSpiky", hairColor: "#3a2a20", top: "jacket", topColor: "#2f8f5a", top2: "#e8e2d0", bottom: "pants", bottomColor: "#c9a66b", shoes: "sneakers" };
const doc = cartoonCharacter(girl, { style: "chibi" }) as unknown as Doc;
const heads = (a: CartoonAnatomy) => (a.body.hip + a.body.torso + a.body.neck + a.body.head * 2.06) / (a.body.head * 2.28);
const eyes = (a: CartoonAnatomy) => (a.face.eye[1] * 2) / (1.14 + a.face.chinY);

describe("the chibi style", () => {
  it("is anime with other proportions, and the same as its settings", () => {
    const { proportions, line, blush, ...rest } = chibiStyle(), { proportions: _p, line: _l, blush: _b, ...anime } = animeStyle();
    expect(rest).toEqual(anime);
    expect([proportions, blush, line]).toEqual(["chibi", true, 2]);
    expect(JSON.stringify(cartoonCharacter(girl, { style: chibiStyle() }))).toBe(JSON.stringify(doc));
  }, 60_000);
  it("puts a big head with bigger eyes on a small body, whatever the build, and breaks no face rule", () => {
    for (const build of ["baby", "child", "kid", "teen", "woman", "man", "big", "elder"] as const) for (const female of [false, true]) {
      const look = { ...girl, build, female }, chibi = styledAnatomy(cartoonAnatomy(look), "chibi", look), tv = styledAnatomy(cartoonAnatomy(look), "anime", look);
      expect(checkAnatomy(chibi).filter((x) => x.severity === "error"), `${build} ${female}`).toEqual([]);
      expect(heads(chibi), build).toBeLessThan(heads(tv));
      expect(heads(chibi), build).toBeGreaterThan(2);
      expect(heads(chibi), build).toBeLessThan(4.1);
      expect(eyes(chibi), `${build} ${female}`).toBeGreaterThan(eyes(tv));
      expect(eyes(chibi), `${build} ${female}`).toBeLessThan(0.3);
    }
  });
  it("builds a valid document with every view and emotion", () => {
    expect(validateToon(doc as ToonDoc).ok).toBe(true);
    expect(Object.keys(doc.rig3d.views)).toHaveLength(12);
    expect(doc.meta.anatomyIssues.filter((x: { severity: string }) => x.severity === "error")).toEqual([]);
    for (const [k, v] of Object.entries(doc.art as Record<string, string>)) expect(v, k).not.toContain("NaN");
    const rig = compileRig(doc as ToonDoc);
    for (const view of ["front", "half", "profile", "side", "back"]) for (const emotion of ["neutral", "joy", "angry", "crying"])
      expect(keys(renderCharacter(rig, evaluatePose(rig, { time: 0, controls: { view, emotion } }))).length, `${view} ${emotion}`).toBeGreaterThan(10);
    // Mirrored heads, blink, look-at and lip sync work with the `proportions` switch on.
    const p = evaluatePose(rig, { time: 0, controls: { view: "profile", head: "~half", proportions: "chibi", look: [40, -20], mouth: "D", emotion: "happy" } });
    expect(keys(renderCharacter(rig, p)).some((k) => k.includes("~"))).toBe(true);
    expect(doc.behaviors.some((b: { type: string }) => b.type === "blink")).toBe(true);
  }, 60_000);
  it("keeps its head's size with the `proportions` switch: only the body shrinks", () => {
    const p = doc.controls.proportions.poses.chibi;
    expect(p["bones.root.scaleX"]).toBeLessThan(0.8);
    expect(p["bones.root.scaleX"] * p["bones.head.scaleX"]).toBeCloseTo(1, 1);
  });
  it("passes through humanCharacter and humanInfo", () => {
    const look = { name: "H", hair: "spiky", hairColor: "#333", skin: "#f0c8a0", outfit: "hoodie", top: "#2a6", pants: "#334", shoes: "#eee", iris: "#4a2" } as const;
    const d = humanCharacter(look, { style: "chibi" }) as unknown as Doc, tall = humanCharacter(look) as unknown as Doc;
    expect(humanInfo(d as ToonDoc, look, { style: "chibi" }).height).toBeGreaterThan(0);
    expect(d.meta.anatomy.face.eye[1]).toBeGreaterThan(tall.meta.anatomy.face.eye[1]);
  }, 60_000);
  it("dresses a boy as well", () => {
    expect(validateToon(cartoonCharacter(boy, { style: "chibi" }) as ToonDoc).ok).toBe(true);
  }, 60_000);
});
