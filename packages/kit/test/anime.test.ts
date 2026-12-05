import { describe, expect, it } from "vitest";
import { type RenderNode, type SceneDoc, type ToonDoc, compileRig, evaluatePose, parsePath, pathPoints, renderCharacter, validateScene, validateToon } from "@anime-studio/core";
import { type CartoonLook, type HumanLook, CHIBI_HEADS, FACE_FX, JAPANESE_MOUTHS, cartoonCharacter, checkAnatomy, humanCharacter, humanClassic, humanLook, mouthShapes, styledAnatomy, cartoonAnatomy } from "../src";

type Doc = Record<string, any>;
const keys = (nodes: RenderNode[]): string[] => nodes.flatMap((n) => [n.key, ...(n.kind === "group" ? keys(n.children) : [])]);

const aoi: CartoonLook = { name: "Aoi", build: "teen", female: true, skin: "#fbe2cf", hair: "animeLong", hairColor: "#3b3f8f", eyeColor: "#3f7fd0", top: "blouse", topColor: "#ffffff", bottom: "skirt", bottomColor: "#2d3e74", shoes: "dress" };
const ren: CartoonLook = { name: "Ren", build: "teen", skin: "#f6d6bd", hair: "animeSpiky", hairColor: "#e0702a", eyeColor: "#c0392b", top: "jacket", topColor: "#222831", top2: "#2f3b52", bottom: "pants", bottomColor: "#2a2f3a", shoes: "sneakers" };
const doc = cartoonCharacter(aoi, { style: "anime" }) as unknown as Doc;
const ANIME = ["dizzy", "teary", "crying", "flustered", "embarrassed", "starry", "blank", "wince", "fuming", "nervous"];

describe("the anime style", () => {
  it("builds a valid 2.5D character with anime eyes, hair and proportions", () => {
    expect(validateToon(doc as ToonDoc).ok).toBe(true);
    expect(Object.keys(doc.rig3d.views)).toHaveLength(12);
    expect(doc.meta.anatomyIssues.filter((x: { severity: string }) => x.severity === "error")).toEqual([]);
    expect(doc.palette.iris).toBe("#3f7fd0");
    for (const k of ["irisDark", "irisLight", "irisDeep", "hairLight"]) expect(doc.palette[k]).toMatch(/^#[0-9a-f]{6}$/);
    for (const [k, v] of Object.entries(doc.art as Record<string, string>)) expect(v, k).not.toContain("NaN");
  });
  it("is six to seven heads tall for teens and adults, fewer for the young", () => {
    const heads = (look: CartoonLook) => {
      const a = styledAnatomy(cartoonAnatomy(look), "anime", look).body;
      return (a.hip + a.torso + a.neck + a.head * 2.06) / (a.head * 2.28);
    };
    expect(heads(aoi)).toBeCloseTo(6, 1);
    expect(heads({ ...ren, build: "man" })).toBeGreaterThan(6.4);
    expect(heads({ ...ren, build: "man" })).toBeLessThan(7.1);
    expect(heads({ ...aoi, build: "kid" })).toBeLessThan(5);
    for (const build of ["baby", "child", "kid", "teen", "woman", "man", "big", "elder"] as const)
      for (const female of [false, true]) expect(checkAnatomy(styledAnatomy(cartoonAnatomy({ ...aoi, build, female }), "anime", { ...aoi, build, female })).filter((x) => x.severity === "error"), `${build} ${female}`).toEqual([]);
  });
  it("draws every anime hair from every angle", () => {
    for (const hair of ["animeSpiky", "animeShort", "animeLong", "animePonytail", "animeTwintails"] as const) {
      const d = cartoonCharacter({ ...ren, hair }, { style: "anime" }) as unknown as Doc;
      for (const s of ["", "F", "H", "S", "K"]) expect(d.art[`hairBack${s}`] + d.art[`hairFront${s}`], `${hair} ${s}`).toMatch(/<path/);
      expect(validateToon(d as ToonDoc).ok).toBe(true);
    }
  }, 180_000);
  it("draws the iris under a lash line, per angle, shown with the iris variants", () => {
    const lash = doc.parts.find((p: Doc) => p.id === "lashF_open");
    expect(lash.visibleWhen).toEqual({ part: "eyes", variant: "open", and: { part: "headView", variant: "front" } });
    expect(doc.art.pupilsF).toContain("palette(irisDeep)");
    expect(doc.parts.find((p: Doc) => p.id === "pupilsF").visibleWhen.variant).toEqual(["open", "wide", "half", "teary"]);
  });
});

describe("anime emotions and face details (every cartoon style)", () => {
  it("lists the anime emotions, the faceFx and proportions controls", () => {
    for (const d of [doc, cartoonCharacter(ren) as unknown as Doc]) {
      expect(Object.keys(d.controls.emotion.poses)).toEqual(expect.arrayContaining(ANIME));
      expect(Object.keys(d.controls.faceFx.poses)).toEqual(["none", "blush", "sweat", "vein", "teary", "tears", "crying"]);
      expect(Object.keys(d.controls.proportions.poses)).toEqual(["normal", "chibi"]);
      for (const v of ["dot", "squeeze", "spiral", "sparkle", "teary"]) expect(d.art[`eye_${v}`], v).toMatch(/<path/);
      for (const id of Object.keys(FACE_FX)) expect(d.parts.find((p: Doc) => p.id === id).type).toBe("switch");
    }
  });
  it("crying shows the teary eyes and both tears; the face details follow the head's angle", () => {
    const rig = compileRig(doc as ToonDoc);
    const ids = keys(renderCharacter(rig, evaluatePose(rig, { time: 0, controls: { view: "front", emotion: "crying" } })));
    expect(ids).toContain("fxTearsF_stream");
    expect(ids).toContain("fxTearsF_well");
    expect(ids).toContain("eyeF_teary");
    expect(ids).not.toContain("fxTears_stream");
    const fum = keys(renderCharacter(rig, evaluatePose(rig, { time: 0, controls: { view: "half", faceFx: "blush", emotion: "fuming" } })));
    expect(fum).toContain("fxVeinH_on");
    expect(fum).toContain("fxBlushH_on");
  });
  it("a scene names them: validateScene accepts the new emotions and lists them for a typo", () => {
    const scene = (value: string) => ({
      format: "toon-scene", version: 1, width: 400, height: 300, fps: 30, duration: 2, characters: { aoi: "aoi.toon.json" },
      actors: [{ id: "a", character: "aoi", x: 200, y: 280 }],
      script: [{ at: 0, actor: "a", action: "pose", control: "emotion", value }, { at: 1, actor: "a", action: "pose", control: "proportions", value: "chibi", duration: 0.2 }],
    }) as unknown as SceneDoc;
    const errors = (v: string) => validateScene(scene(v), { characters: { aoi: doc as ToonDoc } }).issues.filter((i) => i.severity === "error");
    expect(errors("dizzy")).toEqual([]);
    expect(JSON.stringify(errors("dizy"))).toContain("dizzy");
  });
});

describe("Japanese vowel mouths", () => {
  it("draws the visemes as the vowels on an anime face", () => {
    const pre = mouthShapes([0, 0], [20, 0], 1), jp = mouthShapes([0, 0], [20, 0], 1, { visemes: "japanese" });
    expect(jp.shapes.D).not.toEqual(pre.shapes.D);
    const h = (d: string) => { const ys = pathPoints(parsePath(d)).map((p) => p[1]); return Math.max(...ys) - Math.min(...ys); };
    // a opens widest, then o, e, u, i; n nearly closed.
    expect(h(jp.shapes.D)).toBeGreaterThan(h(jp.shapes.E));
    expect(h(jp.shapes.E)).toBeGreaterThan(h(jp.shapes.F));
    expect(h(jp.shapes.H)).toBeLessThan(h(jp.shapes.B));
    expect(Object.keys(JAPANESE_MOUTHS)).toEqual(["A", "B", "C", "D", "E", "F", "G", "H"]);
  });
  it("is the anime default and an option of any style", () => {
    const mouth = (d: Doc) => d.parts.find((p: Doc) => p.id === "mouth").shapes.D as string;
    expect(mouth(doc)).not.toEqual(mouth(cartoonCharacter(aoi, { style: "anime", visemes: "preston" }) as unknown as Doc));
    expect(mouth(cartoonCharacter(aoi, { visemes: "japanese" }) as unknown as Doc)).not.toEqual(mouth(cartoonCharacter(aoi) as unknown as Doc));
  });
});

describe("the chibi switch", () => {
  it("halves the body (the 3D pose with it) and grows the head to about 2.6 heads tall, feet on the ground", () => {
    const rig = compileRig(doc as ToonDoc);
    const at = (proportions: string, view = "half") => evaluatePose(rig, { time: 0, controls: { view, proportions } });
    const head = rig.boneIndex.get("head")!, foot = rig.boneIndex.get("footF")!, hips = rig.boneIndex.get("hips")!;
    for (const view of ["half", "front", "side"]) {
      const n = at("normal", view), c = at("chibi", view);
      expect(c.world[hips][5] / n.world[hips][5], view).toBeCloseTo(0.5, 2);
      expect(Math.abs(c.world[foot][5] - n.world[foot][5] * 0.5), view).toBeLessThan(1.5);
      expect(Math.hypot(c.world[head][0], c.world[head][1]) / Math.hypot(n.world[head][0], n.world[head][1])).toBeGreaterThan(1.2);
    }
    const p = doc.controls.proportions.poses.chibi;
    expect(p["bones.root.scaleX"]).toBe(0.5);
    // The head grown so that the figure is CHIBI_HEADS tall.
    const B = doc.meta.anatomy.body, headH = (1.14 + doc.meta.anatomy.face.chinY) * B.head, H = B.hip + B.torso + B.neck + B.head * 2.06;
    expect(((H - headH) * 0.5) / (headH * 0.5 * p["bones.head.scaleX"]) + 1).toBeCloseTo(CHIBI_HEADS, 1);
  });
});

describe("humanCharacter on the 2.5D pipeline", () => {
  const hiro: HumanLook = { name: "Hiro", skin: "#f1c7a3", hair: "spiky", hairColor: "#2a2f6b", iris: "#3b8fd9", outfit: "hoodie", top: "#e2543a", pants: "#2c2f3a", shoes: "#f2f2f2", scarf: "#f2c14e" };
  it("maps the old look onto an anime CartoonLook", () => {
    expect(humanLook(hiro)).toMatchObject({ build: "teen", female: false, hair: "animeSpiky", eyeColor: "#3b8fd9", top: "jacket", top2: "#e2543a", bottom: "pants", bottomColor: "#2c2f3a", shoeColor: "#f2f2f2" });
    expect(humanLook({ ...hiro, hair: "ponytail" })).toMatchObject({ female: true, hair: "animePonytail" });
    expect(humanLook({ ...hiro, hair: "cap", accent: "#123456" })).toMatchObject({ hat: "capBack", hatColor: "#123456" });
    expect(humanLook({ ...hiro, bulk: 1.3 }).build).toBe("man");
  });
  it("draws all twelve angles; the classic drawing stays as humanClassic", () => {
    const d = humanCharacter(hiro) as unknown as Doc;
    expect(validateToon(d as ToonDoc).ok).toBe(true);
    expect(Object.keys(d.controls.view.poses)).toHaveLength(12);
    expect(d.parts.some((p: Doc) => p.id === "eyeF_open")).toBe(true);
    const c = humanClassic(hiro) as unknown as Doc;
    expect(Object.keys(c.controls.view.poses).sort()).toEqual(["front", "profile"]);
    expect(validateToon(humanClassic({ ...hiro, hair: "long" })).ok).toBe(true);
  });
});
