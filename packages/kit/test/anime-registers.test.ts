import { describe, expect, it } from "vitest";
import { type RenderNode, type ToonDoc, compileRig, evaluatePose, renderCharacter, validateToon } from "@anime-studio/core";
import { type CartoonLook, ANIME_REGISTERS, animeStyle, cartoonAnatomy, cartoonCharacter, checkAnatomy, humanCharacter, humanInfo, styledAnatomy } from "../src";

type Doc = Record<string, any>;
const keys = (nodes: RenderNode[]): string[] => nodes.flatMap((n) => [n.key, ...(n.kind === "group" ? keys(n.children) : [])]);

const girl: CartoonLook = { name: "Girl", build: "teen", female: true, skin: "#fbe0cb", hair: "animePonytail", hairColor: "#7a4a2a", eyeColor: "#3f7a4f", top: "blouse", topColor: "#f2d24a", bottom: "skirt", bottomColor: "#2f8f8a", shoes: "dress" };
const boy: CartoonLook = { name: "Boy", build: "teen", skin: "#f3cfae", hair: "animeSpiky", hairColor: "#3a2a20", top: "jacket", topColor: "#2f8f5a", top2: "#e8e2d0", bottom: "pants", bottomColor: "#c9a66b", shoes: "sneakers" };
const adv = cartoonCharacter(boy, { style: "anime", anime: "adventure" }) as unknown as Doc;
const film = cartoonCharacter(girl, { style: "anime", anime: "film" }) as unknown as Doc;
const share = (look: CartoonLook, anime: "tv" | "adventure" | "film") => {
  const f = styledAnatomy(cartoonAnatomy(look), animeStyle(anime), look).face;
  return (f.eye[1] * 2) / (1.14 + f.chinY);
};

describe("anime registers", () => {
  it("lists the registers; tv is the default and draws exactly the anime style", () => {
    expect(ANIME_REGISTERS).toEqual(["tv", "adventure", "film"]);
    expect(JSON.stringify(cartoonCharacter(girl, { style: "anime", anime: "tv" }))).toBe(JSON.stringify(cartoonCharacter(girl, { style: "anime" })));
    // The register as a style (`animeStyle`) is the same as the option.
    expect(JSON.stringify(cartoonCharacter(boy, { style: animeStyle("adventure") }))).toBe(JSON.stringify(adv));
  });
  it("builds valid documents with every view, emotion and no face rule broken", () => {
    for (const d of [adv, film]) {
      expect(validateToon(d as ToonDoc).ok).toBe(true);
      expect(Object.keys(d.rig3d.views)).toHaveLength(12);
      expect(d.meta.anatomyIssues.filter((x: { severity: string }) => x.severity === "error")).toEqual([]);
      for (const [k, v] of Object.entries(d.art as Record<string, string>)) expect(v, k).not.toContain("NaN");
      for (const e of ["happy", "joy", "angry", "fuming", "crying", "dizzy", "starry", "wince", "blank"]) expect(d.controls.emotion.poses[e], e).toBeDefined();
      const rig = compileRig(d as ToonDoc);
      for (const view of ["front", "half", "profile", "side", "back"]) for (const emotion of ["neutral", "joy", "angry", "crying"]) {
        const ids = keys(renderCharacter(rig, evaluatePose(rig, { time: 0, controls: { view, emotion } })));
        expect(ids.length, `${view} ${emotion}`).toBeGreaterThan(10);
      }
      // Mirrored heads, chibi, blink, look-at and lip sync still work.
      const p = evaluatePose(rig, { time: 0, controls: { view: "profile", head: "~half", proportions: "chibi", look: [40, -20], mouth: "D", emotion: "happy" } });
      expect(keys(renderCharacter(rig, p)).some((k) => k.includes("~"))).toBe(true);
      expect(d.behaviors.some((b: { type: string }) => b.type === "blink")).toBe(true);
    }
  }, 120_000);
  it("sizes the eyes by register: adventure 13–15 % of the head (a child up to 18 %), film 9–12 % and small", () => {
    for (const look of [boy, girl, { ...girl, build: "woman" as const }]) {
      expect(share(look, "adventure"), look.name).toBeGreaterThanOrEqual(0.13);
      expect(share(look, "adventure"), look.name).toBeLessThanOrEqual(0.15);
      expect(share(look, "film"), look.name).toBeGreaterThanOrEqual(0.09);
      expect(share(look, "film"), look.name).toBeLessThanOrEqual(0.12);
    }
    expect(share({ ...boy, build: "child" }, "adventure")).toBeLessThanOrEqual(0.18);
    const a = styledAnatomy(cartoonAnatomy(boy), animeStyle("adventure"), boy).face;
    expect(a.eye[0] / a.eye[1]).toBeLessThan(1); // upright ovals
    for (const reg of ANIME_REGISTERS) for (const build of ["baby", "child", "kid", "teen", "woman", "man", "big", "elder"] as const)
      for (const female of [false, true]) expect(checkAnatomy(styledAnatomy(cartoonAnatomy({ ...girl, build, female }), animeStyle(reg), { ...girl, build, female })).filter((x) => x.severity === "error"), `${reg} ${build} ${female}`).toEqual([]);
  });
  it("adventure: outlined eyes with a black pupil, a thick near-black line, a toothy grin when happy", () => {
    expect(adv.palette.ink).toBe("#16121a");
    // A thin lip line round the big mouths (0.6 of the outline), a red-brown inside.
    expect(adv.parts.find((p: Doc) => p.id === "mouth").strokeWidth).toBeCloseTo(1.74, 1);
    expect(adv.palette.mouth).toBe("#6a2620");
    // The pupil is ink, no coloured iris.
    expect(adv.art["pupilsF-0"]).toContain("palette(ink)");
    expect(adv.art["pupilsF-0"]).not.toContain("palette(iris)");
    // The white has its lower outline (two shapes: the white and the lower arc).
    expect(adv.art["eyeF_open-0"].match(/<path/g)!.length).toBe(2);
    expect(adv.controls.emotion.poses.happy["parts.mouth.morph.grin"]).toBeGreaterThan(0.5);
    expect(adv.controls.emotion.poses.angry["parts.mouth.morph.shout"]).toBe(1);
    // The grin is one white tooth band, finely inked: the gap between the rows and five tooth lines.
    const teeth = adv.parts.find((p: Doc) => p.id === "teethF");
    expect(teeth.stroke).toBe("palette(ink)");
    expect(teeth.strokeWidth).toBeLessThan(1);
    expect(teeth.shapes.grin.match(/M/g)!.length).toBe(7);
    // Facing the camera the grin is wider than its mouth at rest and its corners rise above it.
    const mouthF = adv.parts.find((p: Doc) => p.id === "mouthF");
    const xs = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    const [gx0, gy0, , , gx1] = xs(mouthF.shapes.grin), [bx0, by0, , , bx1] = xs(mouthF.base);
    expect(gx1 - gx0).toBeGreaterThan((bx1 - bx0) * 1.8);
    expect(gy0).toBeLessThan(by0);
    // Wiry and long-limbed: thinner limbs and longer legs than tv, bigger hands.
    const tvA = styledAnatomy(cartoonAnatomy(boy), animeStyle("tv"), boy), advA = styledAnatomy(cartoonAnatomy(boy), animeStyle("adventure"), boy);
    expect(advA.limbs.arm[0]).toBeLessThan(tvA.limbs.arm[0] * 0.85);
    expect(advA.limbs.leg[0]).toBeLessThan(tvA.limbs.leg[0] * 0.85);
    expect(advA.body.hip).toBeGreaterThan(tvA.body.hip);
    expect(advA.limbs.hand).toBeGreaterThan(tvA.limbs.hand);
    const rig = compileRig(adv as ToonDoc);
    expect(keys(renderCharacter(rig, evaluatePose(rig, { time: 0, controls: { view: "front", emotion: "happy" } })))).toContain("teethF");
  });
  it("film: small dark ovals, coloured lines (no pure black), rosy cheeks, the laugh with no teeth", () => {
    expect(film.palette.ink).not.toBe("#000000");
    expect(film.palette.skinLine).not.toBe(film.palette.ink);
    expect(film.palette.hairLine).not.toMatch(/^#(000000|111111)$/);
    // (A fine lip line: 0.7 of the film line, 1.8.)
    expect(film.parts.find((p: Doc) => p.id === "mouth").strokeWidth).toBe(1.26);
    expect(film.art["pupilsF-0"]).toContain("palette(irisDeep)");
    expect(film.art.noseF).toContain("palette(flush)");
    const teeth = film.parts.find((p: Doc) => p.id === "teethF");
    expect(new Set(teeth.shapes.grin.match(/-?\d+(\.\d+)?/g)).size).toBeLessThanOrEqual(2);
    // A boy's film eye has no lid line: the dark oval alone.
    const b = cartoonCharacter(boy, { style: "anime", anime: "film" }) as unknown as Doc;
    expect(b.art["lashF_open-0"]).toBe("");
    // The brows a darker shade than the hair (they read over the bangs).
    const lum = (h: string) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11; };
    expect(lum(film.palette.brow)).toBeLessThan(lum(film.palette.hair) * 0.6);
    expect(lum(film.palette.hairLight)).toBeGreaterThan(lum(film.palette.hair));
  });
  it("passes through humanCharacter and humanInfo", () => {
    const look = { name: "H", hair: "spiky", hairColor: "#333", skin: "#f0c8a0", outfit: "hoodie", top: "#2a6", pants: "#334", shoes: "#eee", iris: "#4a2" } as const;
    const d = humanCharacter(look, { anime: "film" }) as unknown as Doc;
    expect(d.palette.ink).toBe("#2a201e");
    expect(humanInfo(d as ToonDoc, look, { anime: "film" }).height).toBeGreaterThan(0);
  });
});
