import { describe, expect, it } from "vitest";
import { type ToonDoc, compileRig, evaluatePose, validateToon } from "@anime-studio/core";
import { type CartoonLook, act, actingTracks, cartoonCharacter, cartoonInfo, hasActing } from "../src";

// The body's part in every clip (`act`), the soft spine and clothes, the emotions' own mouths, and
// the default look (`style: "cartoon"`).

const look: CartoonLook = { name: "Mia", build: "woman", female: true, skin: "#d9a07a", hair: "long", hairColor: "#3a2440", top: "tee", topColor: "#ff6b5b", bottom: "skirt", bottomColor: "#2d3e74", shoes: "sneakers" };
type Clips = Record<string, { duration: number; loop?: boolean; tracks: Record<string, [number, unknown, string?][]> }>;
const clipsOf = (d: ToonDoc) => (d as unknown as { clips: Clips }).clips;
const BODY = /^bones\.(hips|body|head|neck)\./;

describe("the default look", () => {
  it("is the broad cartoon: `style: \"cartoon\"`, a bigger head on a shorter body than `modern`", () => {
    const def = cartoonCharacter(look), cartoon = cartoonCharacter(look, { style: "cartoon" }), modern = cartoonCharacter(look, { style: "modern" });
    expect(JSON.stringify(def)).toBe(JSON.stringify(cartoon));
    expect(validateToon(def).ok).toBe(true);
    const heads = (d: ToonDoc, style: "cartoon" | "modern") => {
      const head = (d.meta as { anatomy: { body: { head: number } } }).anatomy.body.head;
      return cartoonInfo(d, look, { style }).height / (2 * head);
    };
    expect(heads(cartoon, "cartoon")).toBeLessThan(4.2);
    expect(heads(modern, "modern")).toBeGreaterThan(heads(cartoon, "cartoon") * 1.3);
  });
});

describe("the body acts in the clips (`act`)", () => {
  const doc = cartoonCharacter(look), clips = clipsOf(doc), still = clipsOf(cartoonCharacter(look, { acting: 0 }));

  it("gives the hips, the trunk and the head a part in every gesture it knows", () => {
    for (const [name, c] of Object.entries(clips)) {
      if (!hasActing(name)) continue;
      const moved = Object.entries(c.tracks).filter(([ch, keys]) => BODY.test(ch) && new Set(keys.map((k) => k[1])).size > 1);
      expect(moved.length, name).toBeGreaterThanOrEqual(2);
    }
    for (const name of ["wave", "talk", "point", "laugh", "cheer", "idle", "walk", "run"]) expect(hasActing(name), name).toBe(true);
  });

  it("loops without a seam", () => {
    for (const [name, c] of Object.entries(clips)) {
      if (!c.loop || !hasActing(name)) continue;
      for (const [ch, keys] of Object.entries(c.tracks)) {
        if (!BODY.test(ch) || keys.length < 2 || typeof keys[0][1] !== "number") continue;
        expect(Math.abs((keys[keys.length - 1][1] as number) - (keys[0][1] as number)), `${name} ${ch}`).toBeLessThan(0.05);
      }
    }
  });

  it("`acting: 0` leaves the body still; between, it scales", () => {
    for (const [name, c] of Object.entries(still)) expect(Object.keys(c.tracks).filter((ch) => /\.(sway|surge)$/.test(ch)), name).toEqual([]);
    const size = { leg: 100 }, peak = (k: number) => Math.max(...(actingTracks("wave", 1, size as never, k)["bones.hips.sway"] as [number, number][]).map((x) => Math.abs(x[1])));
    expect(peak(0.5)).toBeCloseTo(peak(1) / 2, 1);
    expect(actingTracks("wave", 1, size as never, 0)).toEqual({});
  });

  it("only puts back what the idle's pose leaves on in a clip it does not know", () => {
    const own = { duration: 1, tracks: { "bones.body.rotation": [[0, 5], [1, 5]] } };
    const out = act({ mine: own }, { leg: 100 } as never).mine as typeof own;
    expect(out.tracks["bones.body.rotation"]).toEqual([[0, 5], [1, 5]]);
    expect(Object.values(out.tracks).slice(1).every((keys) => keys.every((k) => k[1] === 0 || k[1] === 5))).toBe(true);
  });

  it("leaves the feet where the clip has them: a wave's weight shift moves the hips over them", () => {
    const rig = compileRig(doc), foot = ["footF", "footB"].map((b) => rig.boneIndex.get(b)!), hips = rig.boneIndex.get("hips")!;
    const at = (t: number) => evaluatePose(rig, { time: t, controls: { view: "front" }, clips: [{ clip: "wave", start: 0, end: 9, speed: 1, loop: true, fadeIn: 0, fadeOut: 0, layer: 0, blend: "override", weight: 1 }] } as never);
    const rest = evaluatePose(rig, { time: 0, controls: { view: "front" } } as never), mid = at(clips.wave.duration / 2);
    expect(Math.abs(mid.world[hips][4] - rest.world[hips][4])).toBeGreaterThan(2);
    for (const f of foot) expect(Math.abs(mid.world[f][4] - rest.world[f][4])).toBeLessThan(1.5);
  });
});

describe("emotions of their own", () => {
  it("draw a mouth of their own in every style but anime", () => {
    const mouths = (style: "cartoon" | "modern" | "painted" | "flat" | "anime") => {
      const d = cartoonCharacter(look, { style }) as unknown as { controls: { emotion: { poses: Record<string, Record<string, number>> } } };
      return Object.fromEntries(["happy", "angry", "sad", "excited"].map((e) => [e, Object.keys(d.controls.emotion.poses[e] ?? {}).filter((k) => /mouth.*morph/.test(k)).join()]));
    };
    for (const style of ["cartoon", "modern", "painted", "flat"] as const) expect(new Set(Object.values(mouths(style))).size, style).toBeGreaterThanOrEqual(3);
  });
});
