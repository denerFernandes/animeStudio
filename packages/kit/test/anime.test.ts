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
  it("draws the iris under a lash line, per angle and eye, shown with the iris variants", () => {
    for (const i of [0, 1]) {
      const lash = doc.parts.find((p: Doc) => p.id === `lashF_open-${i}`);
      expect(lash.visibleWhen).toEqual({ part: "eyes", variant: "open", and: { part: "headView", variant: "front" } });
      expect(lash.bone).toBe(`eyeBF${i}`);
      expect(doc.art[`pupilsF-${i}`]).toContain("palette(irisDeep)");
      const iris = doc.parts.find((p: Doc) => p.id === `pupilsF-${i}`);
      expect(iris.visibleWhen.variant).toEqual(["open", "wide", "half", "teary", "mad", "droop"]);
      // (The iris under the pupils: the gaze moves it.)
      expect(doc.skeleton.find((b: Doc) => b.id === iris.bone).parent).toBe("pupils");
    }
    // Side-on, one eye.
    expect(doc.parts.some((p: Doc) => p.id === "eyeS_open-0") !== doc.parts.some((p: Doc) => p.id === "eyeS_open-1")).toBe(true);
    // The eyes switch keeps the variants (emotions, blinks) and draws nothing itself.
    expect(Object.values(doc.parts.find((p: Doc) => p.id === "eyes").variants).every((a) => a === "")).toBe(true);
  });
  it("draws big anime eyes: 22 % of the head on a child, 20 on a girl, 17 on a woman, 14 on a man, about an eye apart", () => {
    for (const [look, lo, hi] of [[{ ...aoi, build: "woman" as const }, 0.165, 0.185], [aoi, 0.185, 0.205], [{ ...ren, build: "man" as const }, 0.13, 0.15], [{ ...aoi, build: "kid" as const }, 0.21, 0.23]] as const) {
      const f = styledAnatomy(cartoonAnatomy(look), "anime", look).face;
      const share = (f.eye[1] * 2) / (1.14 + f.chinY);
      expect(share, look.name).toBeGreaterThanOrEqual(lo);
      expect(share, look.name).toBeLessThanOrEqual(hi);
      // (Wider than tall, the more the older.)
      expect(f.eye[0] / f.eye[1], look.name).toBeGreaterThan(look.build === "man" ? 1.3 : look.build === "woman" ? 1.15 : 1);
      // The gap between the eyes about one eye width; the eye line a little under half the head.
      expect((f.eyeX - f.eye[0]) / f.eye[0]).toBeCloseTo(0.9, 1);
      expect((1.14 + f.eyeY) / (1.14 + f.chinY)).toBeGreaterThan(0.5);
      expect((1.14 + f.eyeY) / (1.14 + f.chinY)).toBeLessThan(0.61);
    }
  });
  it("draws no outline round the eye: a filled white, the lash line a filled shape, the shines without a stroke", () => {
    expect(doc.art["eyeF_open-0"]).toContain(`fill="#fff"`);
    expect(doc.art["eyeF_open-0"]).not.toMatch(/fill="#fff" stroke/);
    expect(doc.art["lashF_open-0"]).not.toContain("stroke=");
    expect(doc.art["pupilsF-0"]).not.toMatch(/fill="#fff"[^/]*stroke/);
  });
});

describe("an anime face, not a cartoon one with other eyes", () => {
  it.each([["spiky", "animeSpiky", ren], ["long", "animeLong", ren], ["ponytail", "animePonytail", ren], ["bob", "animeShort", aoi]] as const)("draws the everyday `%s` as `%s`", (plain, cut, look) => {
    const a = cartoonCharacter({ ...look, hair: plain }, { style: "anime" }) as unknown as Doc, b = cartoonCharacter({ ...look, hair: cut }, { style: "anime" }) as unknown as Doc;
    expect(a.art.hairFrontF).toBe(b.art.hairFrontF);
    expect(a.art.hairBackS).toBe(b.art.hairBackS);
    // Only there: the default style keeps its own.
    expect((cartoonCharacter({ ...look, hair: plain }) as unknown as Doc).art.hairFrontF).not.toBe(a.art.hairFrontF);
  }, 120_000);
  it("lowers the lids for anger and sorrow, and keeps the iris in every variant that shows an eye", () => {
    expect(doc.controls.emotion.poses.angry["parts.eyes.variant"]).toBe("mad");
    expect(doc.controls.emotion.poses.sad["parts.eyes.variant"]).toBe("droop");
    expect(new Set(["open", "mad", "droop"].map((k) => doc.art[`lashF_${k}-0`])).size).toBe(3);
    const rig = compileRig(doc as ToonDoc);
    for (const emotion of ["neutral", "surprised", "scared", "angry", "sad", "smug", "teary"]) for (const view of ["front", "half", "side"]) {
      const ids = keys(renderCharacter(rig, evaluatePose(rig, { time: 0, controls: { view, emotion } })));
      expect(ids.some((k) => /^pupils\w?-\d/.test(k)), `${emotion} ${view}`).toBe(true);
    }
  }, 60_000);
  it("narrows to the chin, with a neck to see under it", () => {
    const xs = (d: string) => pathPoints(parsePath(d));
    for (const look of [aoi, ren]) {
      const d = look === aoi ? doc : (cartoonCharacter(look, { style: "anime" }) as unknown as Doc), f = d.meta.anatomy.face, u = d.meta.anatomy.body.head;
      const pts = xs(/d="([^"]+)"/.exec(d.art.headF)![1]), chin = Math.max(...pts.map((p) => p[1]));
      /** Half the face's width this far (head radii) above the chin. */
      const half = (up: number) => Math.max(...pts.filter((p) => Math.abs(p[1] - (chin - up * u)) < u * 0.08).map((p) => Math.abs(p[0]))) / u;
      expect(half(1), look.name).toBeGreaterThan(0.85);
      expect(half(0.25), look.name).toBeLessThan(half(1) * 0.6);
      expect(d.meta.anatomy.body.neck / u, look.name).toBeGreaterThan(f.chinY - 1 + 0.4);
    }
  }, 60_000);
  it("has no crumbs of hair: no island or run of line no longer than the line is wide", () => {
    for (const hair of ["animeShort", "animeSpiky"] as const) {
      const d = cartoonCharacter({ ...ren, build: "man", hair }, { style: "anime" }) as unknown as Doc, u = d.meta.anatomy.body.head;
      for (const [k, art] of Object.entries(d.art as Record<string, string>)) {
        if (!/^hairFront\w?$/.test(k)) continue;
        for (const m of art.matchAll(/<path d="([^"]+)" fill="(?:palette\(hair\)|none)"/g))
          for (const sub of m[1].split(/(?=M)/).filter((x) => x.trim())) {
            const p = pathPoints(parsePath(sub)), w = Math.max(...p.map((q) => q[0])) - Math.min(...p.map((q) => q[0])), h = Math.max(...p.map((q) => q[1])) - Math.min(...p.map((q) => q[1]));
            expect(Math.max(w, h) / u, `${hair} ${k}`).toBeGreaterThan(0.07);
          }
      }
    }
  }, 120_000);
  it("draws the lines between the locks on the hair, none across a hat", () => {
    const inks = (d: Doc) => [...d.art.hairFrontF.matchAll(/<path d="([^"]+)" fill="palette\(ink\)"/g)].map((m) => pathPoints(parsePath(m[1])).map((p) => p[1]));
    expect(inks(doc).length).toBeGreaterThan(3);
    // Under a hat only their ends show: none starts above its band.
    const capped = cartoonCharacter({ ...aoi, hat: "cap" }, { style: "anime" }) as unknown as Doc, u = capped.meta.anatomy.body.head;
    const band = Math.max(...pathPoints(parsePath(/<path d="([^"]+)" fill="palette\(hat\)"/.exec(capped.art.hairFrontF)![1])).map((p) => p[1]));
    expect(inks(capped).length).toBeGreaterThan(3);
    for (const ys of inks(capped)) expect(Math.min(...ys)).toBeGreaterThan(band - u * 0.2);
  }, 60_000);
});

describe("anime emotions and face details (every cartoon style)", () => {
  it("lists the anime emotions, the faceFx and proportions controls", () => {
    for (const d of [doc, cartoonCharacter(ren) as unknown as Doc]) {
      expect(Object.keys(d.controls.emotion.poses)).toEqual(expect.arrayContaining(ANIME));
      expect(Object.keys(d.controls.faceFx.poses)).toEqual(["none", "blush", "sweat", "vein", "teary", "tears", "crying"]);
      expect(Object.keys(d.controls.proportions.poses)).toEqual(["normal", "chibi"]);
      for (const v of ["dot", "squeeze", "spiral", "sparkle", "teary"]) expect(d.art[d === doc ? `eye_${v}-0` : `eye_${v}`], v).toMatch(/<path/);
      for (const id of Object.keys(FACE_FX)) expect(d.parts.find((p: Doc) => p.id === id).type).toBe("switch");
    }
  });
  it("crying shows the teary eyes and both tears; the face details follow the head's angle", () => {
    const rig = compileRig(doc as ToonDoc);
    const ids = keys(renderCharacter(rig, evaluatePose(rig, { time: 0, controls: { view: "front", emotion: "crying" } })));
    expect(ids).toContain("fxTearsF_stream");
    expect(ids).toContain("fxTearsF_well");
    expect(ids).toContain("eyeF_teary-0");
    expect(ids).toContain("eyeF_teary-1");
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
  it("grows anime eyes to the chibi band (about a quarter of the head), each about its own middle, mirrors too", () => {
    const p = doc.controls.proportions.poses.chibi;
    const f = doc.meta.anatomy.face;
    const eyeBones = doc.skeleton.filter((b: Doc) => /^(eyeB|irisB)/.test(b.id)).map((b: Doc) => b.id);
    expect(eyeBones).toEqual(expect.arrayContaining(["eyeB0", "eyeBF0", "eyeBF1", "irisBF1", "eyeBU0~"]));
    for (const id of eyeBones) expect(p[`bones.${id}.scaleX`], id).toBe(p["bones.eyeBF0.scaleX"]);
    const share = (f.eye[1] * 2 * p["bones.eyeBF0.scaleX"]) / (1.14 + f.chinY);
    expect(share).toBeGreaterThanOrEqual(0.22);
    expect(share).toBeLessThanOrEqual(0.28);
    // Each eye stays where it was, grown: its pivot is its middle (front view, x mirrored between the eyes).
    const b0 = doc.skeleton.find((b: Doc) => b.id === "eyeBF0"), b1 = doc.skeleton.find((b: Doc) => b.id === "eyeBF1");
    expect(b0.from[0]).toBeCloseTo(-b1.from[0], 0);
    expect(p["bones.browsB.x"] ?? 0).not.toBe(0);
    // Other styles have no eye bones.
    expect((cartoonCharacter(ren) as unknown as Doc).skeleton.some((b: Doc) => /^(eyeB|irisB|browsB)/.test(b.id))).toBe(false);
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
    expect(d.parts.some((p: Doc) => p.id === "eyeF_open-0")).toBe(true);
    const c = humanClassic(hiro) as unknown as Doc;
    expect(Object.keys(c.controls.view.poses).sort()).toEqual(["front", "profile"]);
    expect(validateToon(humanClassic({ ...hiro, hair: "long" })).ok).toBe(true);
  });
});
