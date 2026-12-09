import { describe, expect, it } from "vitest";
import { cartoonCharacter, cartoonInfo } from "../../kit/src";
import { check, direct, type Kit, type Line, type Staging } from "../src";
import { stick } from "../../core/test/fixtures";

// Comedy staging: hard cuts and locked-off shots, reaction shots, freezes, sound volumes, voices
// and a music bed written into the scenes, trays and pulled suitcases, bodies that do not cross.

type Act = { action: string; actor?: string; at: number; duration?: number; channel?: string; value?: unknown; anchor?: string; prop?: string; frame?: unknown; blend?: number; lock?: number; lag?: number; fit?: { point: [number, number]; anchor?: string; angle?: number; fixed?: boolean }[]; audio?: string; volume?: number; loop?: boolean; from?: number; duck?: number; kind?: string };

const rig = { hand: { F: [80, -110], B: [80, -110] }, shoulder: { F: [0, -110], B: [0, -110] }, armLength: { F: 80, B: 80 }, backShoulder: { F: [0, 0], B: [0, 0] }, extent: { front: 60, back: 40 }, height: 160 } as const;
const holder = { ...stick, ik: [{ id: "handF", bones: ["arm1", "arm2"], mix: 0 }, { id: "handB", bones: ["arm1", "arm2"], mix: 0 }], clips: { ...stick.clips, hold: { duration: 1, loop: true, tracks: {} }, talk: { duration: 1, loop: true, tracks: {} } } } as unknown as typeof stick;
const kit: Kit = {
  characters: { a: holder, b: holder },
  cast: { a: { name: "Ana", scale: 1, rig: rig as never }, b: { name: "Bia", scale: 1, rig: rig as never } },
  sets: { room: { layers: [{ id: "bg", art: "<rect width='1920' height='1080' fill='#eee'/>" }], ground: { near: 900 }, marks: { a: { x: 500 }, mid: { x: 960 }, b: { x: 1400 }, door: { x: 150, door: "left" } } } },
  props: {
    tray: { art: () => "<rect x='-60' y='-6' width='120' height='6'/>", radius: 8, tray: {}, points: { grip: [0, 0] } },
    plate: { art: () => "<rect x='-60' y='-6' width='120' height='6'/>", radius: 8, tray: { hand: "near" }, points: { grip: [0, 0] } },
    case: { art: () => "<rect x='-30' y='-50' width='60' height='100'/>", radius: 50, pull: { tilt: 20 }, points: { handle: [0, -140], wheel: [0, 50] } },
    tiny: { art: () => "<rect x='-10' y='-10' width='20' height='20'/>", radius: 10, pull: {}, points: { handle: [0, -20], wheel: [0, 10] } },
  },
  sounds: { ding: { src: "ding.mp3", volume: 0.5 }, pop: "pop.mp3" },
  width: 1920,
  height: 1080,
};
const lines: Line[] = [
  { i: 0, s: 0.2, e: 1.4, text: "Oi, Bia!", speaker: "Ana", audio: "v/0.mp3", volume: 0.9 },
  { i: 1, s: 1.8, e: 3.0, text: "Oi, Ana.", speaker: "Bia", audio: "v/1.mp3" },
  { i: 2, s: 3.4, e: 4.6, text: "Vamos lá fora?", speaker: "Ana" },
  { i: 3, s: 5.0, e: 6.2, text: "Vamos!", speaker: "Bia" },
];
const staging = (beats: unknown[], extra: Partial<Staging["blocks"][number]> = {}, top: Partial<Staging> = {}): Staging => ({ ...top, blocks: [{ id: "x", set: "room", from: 0, to: 4, cast: [{ id: "a", at: "a" }, { id: "b", at: "b", facing: "left" }], beats: beats as never, ...extra }] });
const run = (s: Staging, k: Kit = kit) => {
  const out = direct(s, lines, k);
  return { out, script: out.scenes.x.script as Act[], errors: out.issues.filter((i) => i.severity === "error").map((i) => i.message), warnings: out.issues.filter((i) => i.severity === "warning").map((i) => i.message) };
};
const cams = (script: Act[]) => script.filter((x) => x.action === "camera");

describe("sound", () => {
  it("a kit sound's volume is kept, and the beat's volume scales it", () => {
    const { script } = run(staging([{ line: 0, do: "sound", name: "ding" }, { line: 1, do: "sound", name: "ding", volume: 0.5 }, { line: 2, do: "sound", name: "pop", volume: 0.7 }]));
    const sounds = script.filter((x) => x.action === "sound");
    expect(sounds.map((x) => [x.audio, x.volume])).toEqual([["ding.mp3", 0.5], ["ding.mp3", 0.25], ["pop.mp3", 0.7]]);
  });

  it("a line's audio is spoken by its say (speech: the music ducks under it)", () => {
    const { script, out } = run(staging([]));
    const says = script.filter((x) => x.action === "say");
    expect(says[0]).toMatchObject({ audio: "v/0.mp3", volume: 0.9 });
    expect(says[1]).toMatchObject({ audio: "v/1.mp3" });
    expect(says[2].audio).toBeUndefined();
    expect(JSON.stringify(out.scenes.x.audio ?? {})).toContain("v/0.mp3");
  });

  it("an embedded music bed is a looping sound of every block, carried across the cut", () => {
    const s: Staging = {
      music: [{ src: "bed.mp3", volume: 0.2, duck: 0.1, embed: true }],
      blocks: [
        { id: "x", set: "room", from: 0, to: 2, cast: [{ id: "a", at: "a" }, { id: "b", at: "b" }] },
        { id: "y", set: "room", from: 2, to: 4, cast: [{ id: "a", at: "a" }, { id: "b", at: "b" }] },
      ],
    };
    const out = direct(s, lines, kit);
    const bed = (id: string) => (out.scenes[id].script as Act[]).find((x) => x.action === "sound" && x.audio === "bed.mp3")!;
    expect(bed("x")).toMatchObject({ loop: true, volume: 0.2 });
    expect(bed("x").duck).toBeCloseTo(0.5, 5);
    // The first block plays it to the cut, and the second one's shot (which starts a lead into its
    // scene) picks it up exactly there.
    expect(bed("x").at + bed("x").duration!).toBeCloseTo(out.scenes.x.duration, 3);
    const shotY = out.sequence.shots.find((sh) => sh.scene === "y")!;
    expect(bed("y").from! + (shotY.from ?? 0)).toBeCloseTo(out.scenes.x.duration, 3);
    expect(direct({ ...s, music: [{ src: "bed.mp3" }] }, lines, kit).scenes.x.script!.some((x) => (x as Act).audio === "bed.mp3")).toBe(false);
  });
});

describe("hard cuts, locked shots, reaction shots", () => {
  const beats = [{ line: 1, do: "camera", type: "close", who: "b" }, { line: 2, do: "camera", type: "two-shot", who: ["a", "b"] }];

  it("camera.cut: \"hard\" makes every framing a cut to a locked-off shot", () => {
    const soft = cams(run(staging(beats)).script).filter((c) => Array.isArray(c.frame));
    const hard = cams(run(staging(beats, {}, { camera: { cut: "hard" } })).script).filter((c) => Array.isArray(c.frame));
    expect(hard.length).toBeGreaterThanOrEqual(2);
    for (const c of hard) expect(c).toMatchObject({ blend: 0, lock: 0, lag: 0 });
    expect(soft.some((c) => c.lock !== undefined)).toBe(false);
  });

  it("a camera beat's cut and lock say it for one shot", () => {
    const { script } = run(staging([{ line: 1, do: "camera", type: "close", who: "b", cut: true, lock: 0.5 }]));
    const c = cams(script).filter((c) => Array.isArray(c.frame)).pop()!;
    expect(c).toMatchObject({ blend: 0, lock: 0.5, lag: 0 });
  });

  it("reaction: a locked close-up for its duration, then a cut back to the shot before it", () => {
    const { script, errors } = run(staging([{ line: 0, do: "camera", type: "two-shot", who: ["a", "b"] }, { line: 1, do: "camera", type: "reaction", who: "a", duration: 0.8 }]));
    expect(errors).toEqual([]);
    const t = lines[1].s;
    const framed = cams(script).filter((c) => Array.isArray(c.frame));
    const close = framed.find((c) => Math.abs(c.at - t) < 0.01)!;
    expect(close).toMatchObject({ frame: ["a"], blend: 0, lock: 0 });
    const back = framed.find((c) => Math.abs(c.at - (t + 0.8)) < 0.01)!;
    expect(back.blend).toBe(0);
    expect([...(back.frame as string[])].sort()).toEqual(["a", "b"]);
  });
});

describe("freeze", () => {
  it("holds an actor on one drawing until a moment", () => {
    const { script, errors } = run(staging([{ line: 1, do: "freeze", who: "a", until: { line: 2 } }, { line: 3, do: "freeze", who: "b", duration: 0.5 }]));
    expect(errors).toEqual([]);
    const fr = script.filter((x) => x.action === "freeze");
    expect(fr[0]).toMatchObject({ actor: "a" });
    expect(fr[0].at).toBeCloseTo(lines[1].s, 2);
    expect(fr[0].duration).toBeCloseTo(lines[2].s - lines[1].s, 2);
    expect(fr[1]).toMatchObject({ actor: "b", duration: 0.5 });
  });
});

describe("trays and pulled suitcases", () => {
  it("a tray sits level on a held hand and is offered by a hold beat", () => {
    const { script, errors } = run(staging([{ line: 1, do: "hold", who: "a", prop: "t", until: { line: 2 } }], { props: [{ id: "t", kind: "tray", heldBy: "a" }] }));
    expect(errors).toEqual([]);
    const grab = script.find((x) => x.action === "grab" && x.prop === "t")!;
    // Level whichever way the holder faces: the point above the grip kept straight up.
    expect(grab.fit).toEqual([{ point: [0, 0], anchor: grab.anchor }, { point: [0, -50], angle: -90, fixed: true }]);
    const chain = grab.anchor === "hand" ? "handF" : "handB";
    const xs = script.filter((x) => x.action === "set" && x.actor === "a" && x.channel === `ik.${chain}.x`).map((x) => x.value as number);
    expect(script.some((x) => x.channel === `ik.${chain}.mix` && x.value === 1)).toBe(true);
    // Carried close, stretched out for the offer, back again.
    expect(xs.length).toBe(3);
    expect(xs[1]).toBeGreaterThan(xs[0]);
    expect(xs[2]).toBe(xs[0]);
  });

  it("tray.hand: \"near\" carries it in the near hand; a hold of something else then uses the far one", () => {
    const { script, errors } = run(staging([{ line: 1, do: "hold", who: "a", prop: "ball2", until: { line: 2 } }], { props: [{ id: "p", kind: "plate", heldBy: "a" }, { id: "ball2", kind: "tiny", heldBy: "a" }] }));
    expect(script.find((x) => x.action === "grab" && x.prop === "p")!.anchor).toBe("hand");
    expect(errors).toEqual([]);
  });

  it("a pulled suitcase leans from the hand to its wheel on the floor, and stands when let go", () => {
    const { script, errors, warnings } = run(staging([{ line: 0, do: "pick", who: "a", prop: "c" }, { line: 1, do: "walk", who: "a", to: "mid" }, { line: 3, do: "drop", who: "a", prop: "c" }], { cast: [{ id: "a", at: "a" }], props: [{ id: "c", kind: "case", at: { mark: "a", dx: 60 } }] }));
    expect(errors).toEqual([]);
    expect(warnings.filter((w) => /too short/.test(w))).toEqual([]);
    const grab = script.find((x) => x.action === "grab" && x.prop === "c")!;
    expect(grab.fit![0]).toMatchObject({ point: [0, -140] });
    expect(grab.fit![1]).toMatchObject({ point: [0, 50], angle: 110, fixed: true });
    const chain = grab.anchor === "hand" ? "handF" : "handB";
    const mix = script.filter((x) => x.channel === `ik.${chain}.mix`).map((x) => x.value);
    expect(mix[0]).toBe(1);
    expect(mix[mix.length - 1]).toBe(0);
    // The hand is held behind the shoulder, at the handle's height.
    expect(script.find((x) => x.channel === `ik.${chain}.x`)!.value as number).toBeLessThan(-80);
  });

  it("warns when the case is too short for its wheel to reach the floor", () => {
    const { warnings } = run(staging([], { cast: [{ id: "a", at: "a" }], props: [{ id: "c", kind: "tiny", heldBy: "a" }] }));
    expect(warnings.join("\n")).toMatch(/"c" is too short to be pulled by a/);
  });

  it("a 2.5D rig's held arm is posed in 3D and the clips no longer move it (clipMix)", () => {
    const look = { name: "kid", build: "kid", skin: "#f6d3b5", hair: "bowl", hairColor: "#5a3a22", top: "tee", topColor: "#2d8f4e", bottom: "shorts", bottomColor: "#3a62b0", shoes: "sneakers" } as const;
    const doc = cartoonCharacter(look as never);
    const k3 = { ...kit, characters: { ...kit.characters, a: doc }, cast: { ...kit.cast, a: { name: "Ana", scale: 1, rig: cartoonInfo(doc, look as never) } } } as unknown as Kit;
    const { script, errors } = run(staging([{ line: 1, do: "walk", who: "a", to: "mid" }, { line: 3, do: "drop", who: "a", prop: "t" }], { cast: [{ id: "a", at: "a" }], props: [{ id: "t", kind: "plate", heldBy: "a" }] }), k3);
    expect(errors).toEqual([]);
    const mix = script.filter((x) => x.actor === "a" && x.channel === "bones.armF1.clipMix").map((x) => x.value);
    expect(mix).toEqual([0, 1]);
    expect(script.some((x) => x.actor === "a" && x.channel === "bones.armF2.rotation")).toBe(true);
    expect(script.some((x) => x.actor === "a" && /^ik\.hand/.test(x.channel ?? ""))).toBe(false);
  });
});

describe("checks", () => {
  it("nobody walks through anybody", () => {
    const through = (beats: unknown[], extra = {}) => check(staging(beats, extra), lines, kit).map((i) => i.message).filter((m) => /walks through/.test(m));
    expect(through([{ line: 0, do: "walk", who: "a", to: { mark: "b", dx: 300 } }])).toEqual([expect.stringMatching(/a walks through b/)]);
    // Stopping before them, or leaving the other way, is fine.
    expect(through([{ line: 0, do: "walk", who: "a", to: "mid" }])).toEqual([]);
    expect(through([{ line: 0, do: "exit", who: "a", to: "left" }])).toEqual([]);
  });

  it("an entrance through a door of the set is not an appearance in the frame", () => {
    const s = staging([], { cast: [{ id: "a", enter: { line: 1, from: "left" }, at: "a" }, { id: "b", at: "b" }], camera: { type: "wide" } });
    expect(check(s, lines, kit).map((i) => i.message).filter((m) => /appears/.test(m))).toEqual([]);
  });
});
