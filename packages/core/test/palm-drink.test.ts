import { describe, expect, it } from "vitest";
import { type SceneDoc, type ToonDoc, anchorPosition, compileRig, compileScene, evaluateScene, frameToSVG, propPlacement, validateScene } from "../src";

// A prop held in the fist seen from the palm (it passes between the palm and the fingers), and the
// `drink` action, on the kit's cartoon character.

const kit = await import("../../kit/src");
const doc: ToonDoc = kit.cartoonCharacter({ name: "k", build: "man", skin: "#eda67f", hair: "receding", hairColor: "#a19a94", top: "shirt", topColor: "#fdfaf0", bottom: "pants", bottomColor: "#4a4a3a", shoes: "sneakers" } as never);

type Hold = { view?: string; side?: "F" | "B"; dir?: [number, number, number]; flip?: boolean; prop?: Record<string, unknown>; fit?: unknown[]; reach?: [number, number]; script?: unknown[] };
const scene = (o: Hold = {}): SceneDoc => {
  const B = o.side === "B", reach = o.reach ?? [B ? 260 : 140, 260];
  return {
    format: "toon-scene", version: 1, width: 400, height: 600, fps: 30, duration: 3, background: "#fff",
    characters: { c: "x" },
    actors: [{ id: "a", character: "c", x: 200, y: 560, ...(o.flip ? { flip: true } : {}) }],
    props: [{ id: "p", art: `<path id="thing" d="M-5 -60 H5 V40 H-5 Z" fill="#888"/>`, x: 0, y: 0, ...o.prop }],
    script: [
      { at: 0, actor: "a", action: "pose", control: "view", value: o.view ?? "front", duration: 0 },
      { at: 0, actor: "a", action: "grab", prop: "p", anchor: B ? "handB" : "hand", fit: o.fit ?? [{ point: [0, 0], anchor: B ? "palmB" : "palm" }, { point: [0, -40], dir: o.dir ?? [0, -1, 0], fixed: true }] },
      { at: 0, actor: "a", action: "reach", chain: B ? "handB" : "handF", target: reach, duration: 0 },
      ...(o.script ?? []),
    ],
  } as unknown as SceneDoc;
};
const compiled = (o: Hold = {}) => compileScene(scene(o), { characters: { c: doc } });
/** Which drawing of the hand is under the prop and which over it, by an outline only that drawing has. */
const ART = ["grip", "gripPalm", "gripFingers"] as const;
const hand = (o: Hold = {}, t = 1) => {
  const side = o.side ?? "F", svg = frameToSVG(evaluateScene(compiled(o), t)), prop = svg.indexOf('id="thing"');
  const art = (doc as unknown as { art: Record<string, string> }).art;
  const out: Record<string, "under" | "over"> = {};
  for (const v of ART) {
    const others = ART.filter((x) => x !== v).map((x) => art[`hand${side}_${x}`]).join("");
    const own = [...art[`hand${side}_${v}`].matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).find((d) => !others.includes(d))!;
    const i = svg.indexOf(own);
    if (i >= 0) out[v] = i < prop ? "under" : "over";
  }
  return out;
};

describe("a hand seen from its palm", () => {
  const FIST = { gripPalm: "under", gripFingers: "over" }, BACK = { grip: "over" };

  it("has the prop between the palm and the fingers, either hand, and mirrored", () => {
    // Out to the hand's own side, from the front: the palm faces the camera.
    expect(hand({ side: "F", reach: [90, 330] })).toEqual(FIST);
    expect(hand({ side: "B", reach: [310, 330] })).toEqual(FIST);
    expect(hand({ side: "F", reach: [310, 330], flip: true })).toEqual(FIST);
  });

  it("shows its back in front of the chest, and with the thing upside down", () => {
    expect(hand({ side: "F", reach: [225, 330] })).toEqual(BACK);
    expect(hand({ side: "F", reach: [90, 330], dir: [0, 1, 0], fit: [{ point: [0, 0], anchor: "palm" }, { point: [0, 40], dir: [0, -1, 0], fixed: true }] })).toEqual(BACK);
  });

  it("leaves a prop with a back and one held by one point as they were", () => {
    expect(hand({ reach: [90, 330], fit: [{ point: [0, 0], anchor: "palm" }] })).toEqual(BACK);
    expect(hand({ reach: [90, 330], prop: { back: `<path d="M-5 -60 H5 V40 H-5 Z"/>` } })).not.toHaveProperty("gripPalm");
  });

  it("rejects a palm variant the part does not have", () => {
    const bad = structuredClone(doc) as any;
    const part = bad.parts.find((p: any) => p.id === "handF");
    part.palm.variant = "nope";
    expect(() => compileRig(bad)).toThrow(/nope/);
  });
});

describe("drink", () => {
  const drink = { at: 0.3, actor: "a", action: "drink", prop: "p", lip: [4, -60], bottom: [4, 40], duration: 2 };

  it("needs a prop the actor is holding", () => {
    const s = scene({ script: [drink] }) as any;
    s.script = s.script.filter((a: any) => a.action !== "grab");
    const v = validateScene(s, { characters: { c: doc } });
    expect(v.ok).toBe(false);
    expect(JSON.stringify(v)).toContain("not holding");
  });

  for (const [view, side] of [["front", "F"], ["front", "B"], ["half", "F"]] as const) {
    it(`takes the lip to the mouth and back, the hand on the prop (${view}, ${side})`, () => {
      const c = compiled({ view, side, script: [drink] }), still = compiled({ view, side });
      const at = (t: number, [x, y]: [number, number]) => {
        const p = propPlacement(c, c.props[0], t), a = (p.rotation * Math.PI) / 180, sx = p.scale[0] * (p.flip ? -1 : 1);
        return [p.x + Math.cos(a) * x * sx - Math.sin(a) * y * p.scale[1], p.y + Math.sin(a) * x * sx + Math.cos(a) * y * p.scale[1]];
      };
      const far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      for (const t of [0.9, 1.3, 1.7]) expect(far(at(t, [4, -60]), anchorPosition(c, "a", "mouth", t)), `lip at ${t}`).toBeLessThan(1);
      for (let f = 9; f <= 69; f += 4) expect(far(at(f / 30, [0, 0]), anchorPosition(c, "a", side === "F" ? "palm" : "palmB", f / 30)), `hand at frame ${f}`).toBeLessThan(6);
      for (const t of [0.2, 2.4]) expect(far(anchorPosition(c, "a", side === "F" ? "hand" : "handB", t), anchorPosition(still, "a", side === "F" ? "hand" : "handB", t))).toBeLessThan(0.01);
    });
  }

  it("moves the arm without a jump, the elbow below the mouth, wherever the hand starts", () => {
    for (const [view, side, reach] of [["front", "F", [140, 260]], ["front", "B", [260, 260]], ["front", "F", [95, 330]], ["half", "F", [140, 260]], ["profile", "F", [300, 330]]] as const) {
      const c = compiled({ view, side, reach: [...reach], script: [drink] }), names = side === "F" ? ["hand", "elbow"] : ["handB", "elbowB"];
      let was: (readonly number[])[] | undefined;
      for (let f = 5; f < 75; f++) {
        const now = names.map((n) => anchorPosition(c, "a", n, f / 30));
        if (was) now.forEach((q, i) => expect(Math.hypot(q[0] - was![i][0], q[1] - was![i][1]), `${view} ${side} ${reach} ${names[i]} at frame ${f}`).toBeLessThan(26));
        expect(now[1][1]).toBeGreaterThan(anchorPosition(c, "a", "mouth", f / 30)[1]);
        was = now;
      }
    }
  });
});
