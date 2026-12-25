import { describe, expect, it } from "vitest";
import { rig3dPose } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter, cartoonInfo } from "../../kit/src";
import { type Kit, type Line, type Staging, check, direct } from "../src";

// Holding props, side by side hand in hand / arm in arm, sitting and lying on 2.5D rigs.
const LOOKS: Record<string, CartoonLook> = {
  ana: { name: "Ana", build: "woman", female: true, skin: "#c68863", hair: "long", hairColor: "#3a2418", top: "tee", topColor: "#e2584a", bottom: "pants", bottomColor: "#34406b", shoes: "sneakers" } as CartoonLook,
  ben: { name: "Ben", build: "man", tall: 1.1, skin: "#f0c8a8", hair: "sidePart", hairColor: "#5a3b22", top: "polo", topColor: "#3f8fd2", bottom: "pants", bottomColor: "#4a4038", shoes: "sneakers" } as CartoonLook,
};
const docs = Object.fromEntries(Object.entries(LOOKS).map(([id, l]) => [id, cartoonCharacter(l)]));
const rig = (name: string, anchors: Record<string, [number, number]>) => ({ format: "toon", version: 1, name, skeleton: [{ id: "root" }], parts: [{ id: "p", type: "rigid", bone: "root", art: "<rect x='-300' y='-170' width='600' height='170'/>" }], anchors: Object.fromEntries(Object.entries(anchors).map(([k, at]) => [k, { bone: "root", at }])) });
const FLOOR = 950;
const kit = {
  characters: { ...docs, sofa: rig("sofa", { seat: [-120, -170], seat2: [120, -170] }), chair: rig("chair", { seat: [-10, -186] }) },
  cast: Object.fromEntries(Object.entries(LOOKS).map(([id, l]) => [id, { name: l.name!, scale: 1, rig: cartoonInfo(docs[id], l) }])),
  sets: { room: { layers: [], ground: { near: FLOOR }, bounds: [-200, -200, 2120, 1080], marks: { a: { x: 300 }, b: { x: 620 }, c: { x: 940 }, d: { x: 1260 }, e: { x: 1580 } } } },
  furniture: { sofa: { character: "sofa", scale: 1 }, chair: { character: "chair", scale: 1 } },
  props: {
    phone: { radius: 28, art: () => `<rect x="-15" y="-52" width="30" height="56"/>`, back: () => `<rect x="-15" y="-52" width="30" height="56" fill="#333"/>`, points: { grip: [0, -6], top: [0, -52] } },
    cup: { radius: 26, art: () => `<path d="M-16 -44 H16 L12 6 H-12 Z"/>`, points: { grip: [0, -14], lip: [14, -44] } },
    bat: { radius: 60, art: () => `<path d="M-7 60 L-12 -70 L12 -70 L7 60 Z"/>`, points: { grip: [0, 44], top: [0, -70] } },
    bag: { radius: 40, hang: {}, art: () => `<rect x="-34" y="-40" width="68" height="70"/>`, points: { grip: [0, -66] } },
  },
  width: 1920, height: 1080, fps: 30, narrators: ["n"],
} as unknown as Kit;
const lines: Line[] = [{ i: 0, s: 0, e: 7.8, text: "…", speaker: "n" }];
type Act = { at: number; action: string; actor?: string; channel?: string; value?: unknown; duration?: number; anchor?: string; chain?: string; target?: unknown; prop?: string; fit?: Record<string, unknown>[]; hang?: { point?: [number, number] }; on?: string | null };
const run = (block: Record<string, unknown>) => {
  const staging = { blocks: [{ id: "x", set: "room", from: 0, to: 1, ...block }] } as unknown as Staging;
  const d = direct(staging, lines, kit);
  return { script: d.scenes.x.script as Act[], errors: check(staging, lines, kit).filter((i) => i.severity === "error").map((i) => i.message) };
};
const sets = (script: Act[], actor: string, channel: string) => script.filter((a) => a.action === "set" && a.actor === actor && a.channel === channel);
const last = <T,>(xs: T[]) => xs[xs.length - 1];

describe("props in the hand of a 2.5D rig", () => {
  const { script, errors } = run({
    cast: [{ id: "ana", at: "a", facing: "right" }, { id: "ben", at: "d", facing: "left" }],
    props: [{ id: "p", kind: "phone", heldBy: "ana" }, { id: "g", kind: "bag", heldBy: "ben" }],
    beats: [{ line: 0, offset: 1, do: "hold", who: "ana", prop: "p", until: { line: 0, offset: 4 } }],
  });
  const grabs = (prop: string) => script.filter((a) => a.action === "grab" && a.prop === prop);
  it("has no errors", () => expect(errors).toEqual([]));
  it("grips in the palm, not at the wrist", () => {
    for (const g of [...grabs("p"), ...grabs("g")]) for (const f of g.fit ?? []) if (f.anchor) expect(f.anchor).toMatch(/^palm/);
  });
  it("holds a flat prop with a back (a phone) facing its holder: the camera sees its back", () => {
    const fits = grabs("p").flatMap((g) => g.fit ?? []).filter((f) => f.face);
    expect(fits.length).toBeGreaterThan(1);
    // Held up to look at: the screen towards the face (back along −z, away from the camera's side of the body).
    expect(fits.some((f) => (f.face as number[])[2] < 0 && f.fixed)).toBe(true);
  });
  it("hangs a bag from its grip point (the handle) when no hang point is given", () => {
    expect(grabs("g")[0].hang?.point).toEqual([0, -66]);
  });
});

describe("carrying an upright prop", () => {
  const { script, errors } = run({
    cast: [{ id: "ben", at: "c", facing: "left" }, { id: "ana", at: "a", facing: "right" }],
    props: [{ id: "cup1", kind: "cup", heldBy: "ben" }, { id: "bat1", kind: "bat", heldBy: "ana" }],
    beats: [{ line: 0, offset: 3, do: "walk", who: "ben", to: "b" }],
  });
  it("has no errors", () => expect(errors).toEqual([]));
  it("keeps a cup upright in front of the body, the forearm raised (not hanging from a straight arm)", () => {
    const g = script.find((a) => a.action === "grab" && a.prop === "cup1")!;
    expect(g.fit?.some((f) => f.angle === -90 && f.fixed)).toBe(true);
    // The carrying arm is held against the walk's swing.
    expect(sets(script, "ben", "bones.armF.clipMix").length + sets(script, "ben", "bones.armF1.clipMix").length + sets(script, "ben", "bones.armF2.clipMix").length).toBeGreaterThan(0);
  });
  it("lets a long prop (a bat) hang down from the hand at rest", () => {
    const g = script.find((a) => a.action === "grab" && a.prop === "bat1")!;
    expect(g.fit?.some((f) => f.angle === 70 && f.fixed)).toBe(true);
  });
});

describe("side by side on 2.5D rigs", () => {
  const cast = [{ id: "ana", at: "a", facing: "right" }, { id: "ben", at: "b", facing: "right" }];
  it("hand in hand: the nearer one's far hand reaches the farther one's hand, and they walk as one", () => {
    const { script, errors } = run({ cast, beats: [{ line: 0, offset: 1, do: "hold", who: ["ana", "ben"] }, { line: 0, offset: 2.5, do: "walk", who: ["ana", "ben"], to: "d" }, { line: 0, offset: 7.5, do: "release", who: "ana" }] });
    expect(errors).toEqual([]);
    const reach = script.filter((a) => a.action === "reach" && a.chain === "handB" && a.target);
    expect(reach.length).toBe(1);
    // The taller one stands farther from the camera; the nearer one reaches.
    expect(reach[0].actor).toBe("ana");
    expect(reach[0].target).toMatchObject({ actor: "ben", anchor: "hand" });
    // Both walks end together.
    const walks = script.filter((a) => a.action === "walkTo");
    const ends = ["ana", "ben"].map((id) => last(walks.filter((w) => w.actor === id))).map((w) => w.at + (w.duration ?? 0));
    expect(Math.abs(ends[0] - ends[1])).toBeLessThan(0.05);
    // Released: the reach is let go.
    expect(script.some((a) => a.action === "reach" && a.chain === "handB" && a.actor === "ana" && a.target === null)).toBe(true);
  });
  it("arm in arm (`arms: \"linked\"`): the hand goes through the partner's bent arm, to the elbow", () => {
    const { script, errors } = run({ cast, beats: [{ line: 0, offset: 1, do: "hold", who: ["ana", "ben"], arms: "linked" }] });
    expect(errors).toEqual([]);
    expect(script.find((a) => a.action === "reach" && a.chain === "handB" && a.target)?.target).toMatchObject({ actor: "ben", anchor: "elbow" });
  });
});

describe("sitting on 2.5D rigs", () => {
  it("rests the hands on the thighs, elbows bent (`hands: \"knees\"` reaches out to the knees)", () => {
    const sit = (hands?: string) => run({ cast: [{ id: "ana", at: "a", facing: "right" }], furniture: [{ id: "c1", kind: "chair", at: "a", facing: "right" }], beats: [{ line: 0, offset: 1, do: "sit", who: "ana", on: "c1", ...(hands ? { hands } : {}) }] });
    // How far the forearm turns from the upper arm's line, in 3D (degrees).
    const elbow = (s: Act[]) => {
      const values: Record<string, Record<string, number>> = {};
      for (const b of ["armF1", "armF2"]) for (const k of ["rotation", "turn", "spread"]) (values[b] ??= {})[k] = (last(sets(s, "ana", `bones.${b}.${k}`))?.value as number) ?? 0;
      const pose = rig3dPose(docs.ana as never, values), dir = (b: { from: number[]; to: number[] }) => b.to.map((x, i) => x - b.from[i]);
      const u = dir(pose.armF1), f = dir(pose.armF2);
      return (Math.acos(Math.min(1, (u[0] * f[0] + u[1] * f[1] + u[2] * f[2]) / (Math.hypot(...u) * Math.hypot(...f)))) * 180) / Math.PI;
    };
    const rest = sit(), knees = sit("knees");
    expect(rest.errors).toEqual([]);
    expect(elbow(rest.script)).toBeGreaterThan(elbow(knees.script) + 10);
    expect(elbow(rest.script)).toBeGreaterThan(35);
  });
  it("gets up in front of one's own seat on a sofa, and off a chair with the legs keyed along the rise", () => {
    const { script, errors } = run({
      cast: [{ id: "ana", at: "a", facing: "right" }, { id: "ben", at: "b", facing: "right" }],
      furniture: [{ id: "s", kind: "sofa", at: "d" }],
      beats: [{ line: 0, offset: 1, do: "sit", who: ["ana", "ben"], on: "s", view: "front" }, { line: 0, offset: 5, do: "getUp", who: ["ana", "ben"] }],
    });
    expect(errors).toEqual([]);
    const xs = ["ana", "ben"].map((id) => last(sets(script, id, "x")).value as number);
    expect(Math.abs(xs[0] - xs[1])).toBeGreaterThan(200);
    const chair = run({ cast: [{ id: "ana", at: "a", facing: "right" }], furniture: [{ id: "c1", kind: "chair", at: "a", facing: "right" }], beats: [{ line: 0, offset: 1, do: "sit", who: "ana", on: "c1" }, { line: 0, offset: 4, do: "getUp", who: "ana" }] });
    expect(chair.errors).toEqual([]);
    // Several knee keys on the way up (the feet stay on the floor), ending straight.
    const knee = sets(chair.script, "ana", "bones.legF2.rotation").filter((a) => a.at >= 4);
    expect(knee.length).toBeGreaterThanOrEqual(5);
    expect(last(knee).value).toBe(0);
  });
});

describe("lying down on 2.5D rigs", () => {
  const { script, errors } = run({ cast: [{ id: "ana", at: "c", facing: "right" }], beats: [{ line: 0, offset: 1, do: "lie", who: "ana", on: "ground" }, { line: 0, offset: 4, do: "getUp", who: "ana" }] });
  it("has no errors (sitting down backwards is not walking backwards)", () => expect(errors).toEqual([]));
  it("sits down first — the hips down and back, the body upright — then lies back", () => {
    const rot = sets(script, "ana", "rotation").filter((a) => a.at < 4);
    const down = sets(script, "ana", "y").filter((a) => a.at < 4);
    // The body starts to tilt only after the hips are down.
    expect(rot[0].at).toBeGreaterThan(down[0].at + 0.6);
    expect(Math.abs(last(rot).value as number)).toBeGreaterThan(80);
    // The knees bend on the way down and the legs end out straight along the floor.
    const knee = sets(script, "ana", "bones.legF2.rotation").filter((a) => a.at < rot[0].at);
    expect(Math.max(...knee.map((a) => a.value as number))).toBeGreaterThan(60);
    expect(last(knee).value).toBe(0);
    expect(last(sets(script, "ana", "bones.legF1.rotation").filter((a) => a.at < rot[0].at)).value).toBe(-90);
  });
  it("gets up the same way and ends standing where it stood", () => {
    expect(last(sets(script, "ana", "rotation")).value).toBe(0);
    expect(last(sets(script, "ana", "x")).value).toBe(940);
    expect(last(sets(script, "ana", "y")).value).toBe(FLOOR);
    expect(last(sets(script, "ana", "bones.legF1.rotation")).value).toBe(0);
  });
});

describe("the cartoon rig's hand and elbow anchors", () => {
  it("has palm and elbow anchors on both arms", () => {
    const anchors = (docs.ana as unknown as { anchors: Record<string, unknown> }).anchors;
    for (const a of ["palm", "palmB", "elbow", "elbowB"]) expect(anchors[a]).toBeDefined();
  });
});
