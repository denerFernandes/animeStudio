import { describe, expect, it } from "vitest";
import { type ToonDoc, compileRig, compileScene, evaluatePose, evaluateScene, frameToSVG, makeTrack, renderCharacter, resolveChannel, validateScene, validateToon } from "@anime-studio/core";
import { birdCharacter, blobCharacter, clipSpeed, critterInfo, fitClips, hopCycle, ledEyePair, livingPropCharacter, robotTrim } from "../src";

const birds = (["songbird", "pigeon", "duck", "chicken", "owl"] as const).map((kind) => birdCharacter({ name: kind, kind, color: "#4f8fd8" }));
const blobs = [blobCharacter({ name: "gloop", color: "#7ccf6a", antennae: true, spots: "#5aae4c" }), blobCharacter({ name: "mono", color: "#a77bd8", cyclops: true, horns: "#fff", arms: false })];
const props = (["teapot", "mug", "lamp", "box", "can"] as const).map((kind) => livingPropCharacter({ name: kind, kind, color: "#e07a5f", steam: true }));

function boneAt(doc: ToonDoc, clip: string, t: number, bone: string): [number, number] {
  const rig = compileRig(doc);
  const pose = evaluatePose(rig, { time: t, clips: [{ clip, start: 0, speed: 1, loop: true, weight: 1, layer: 0, blend: "override", fadeIn: 0, fadeOut: 0 }] } as never);
  const w = pose.world[rig.boneIndex.get(bone)!];
  return [w[4], w[5]];
}

function scene(id: string, doc: ToonDoc, clip: string) {
  const s = {
    format: "toon-scene", version: 1, width: 800, height: 450, fps: 24, duration: 6,
    characters: { [id]: `${id}.toon.json` },
    actors: [{ id, character: id, x: 100, y: 400 }],
    script: [
      { at: 0, actor: id, action: "play", clip: "idle", loop: true, layer: -1 },
      { at: 0, actor: id, action: "walkTo", x: 400, clip, speed: clipSpeed(doc, clip) },
      { at: 3, actor: id, action: "pose", control: "emotion", value: "joy" },
      { at: 3.5, actor: id, action: "say", text: "Hello there", duration: 1.2 },
    ],
  };
  const v = validateScene(s, { characters: { [id]: doc } });
  expect(v.ok, `${id}: ${JSON.stringify(v.issues.slice(0, 3))}`).toBe(true);
  const sc = compileScene(s as never, { characters: { [id]: doc } });
  for (const t of [0.5, 2, 4]) expect(frameToSVG(evaluateScene(sc, t)).length).toBeGreaterThan(800);
}

const mouthDiffers = (doc: ToonDoc, part: string) => {
  const rig = compileRig(doc);
  const draw = (v: string) => {
    const tr = { channel: "controls.mouth", ref: resolveChannel(rig, "controls.mouth"), track: makeTrack([{ t: 0, v }]) };
    return JSON.stringify(renderCharacter(rig, evaluatePose(rig, { time: 0, tracks: [tr] } as never), "", (id) => id === part));
  };
  return draw("D") !== draw("X");
};

describe("hopCycle", () => {
  it("plants the body during the contact and travels a stride a cycle", () => {
    const c = hopCycle({ dur: 0.5, a: 20, duty: 0.4, height: 30, squash: "body" });
    expect(c.stride).toBeCloseTo(100, 5);
    const x = c.tracks["bones.root.x"] as (number | string)[][];
    expect(x[0][1]).toBe(20);
    expect(x[1]).toEqual([0.2, -20, "linear"]);
    // Planted: the root moves back by exactly the travel during the contact (stride/duration · 0.2 s = 40 px).
    expect((x[0][1] as number) - (x[1][1] as number)).toBeCloseTo((c.stride / c.duration) * 0.2, 5);
  });

  it("fitClips drops channels for bones and parts a rig lacks", () => {
    const doc = blobs[1];
    const out = fitClips({ a: { duration: 1, tracks: { "bones.armF1.rotation": [[0, 1]], "bones.body.squash": [[0, 1]], "parts.nope.variant": [[0, "x"]] } } }, doc) as { a: { tracks: Record<string, unknown> } };
    expect(Object.keys(out.a.tracks)).toEqual(["bones.body.squash"]);
  });
});

describe("birdCharacter", () => {
  it("builds a valid bird of every kind with its clips and controls", () => {
    for (const b of birds) {
      const v = validateToon(b);
      expect(v.ok, `${b.name}: ${JSON.stringify(v.issues.slice(0, 3))}`).toBe(true);
      for (const c of ["idle", "walk", "hop", "run", "flap", "fly", "land", "peck", "sing", "talk", "jump", "turn", "bob"]) expect(Object.keys(b.clips ?? {}), `${b.name} ${c}`).toContain(c);
      const ctl = b.controls as Record<string, { type: string }>;
      expect(ctl.emotion.type).toBe("pose");
      expect(ctl.look.type).toBe("aim");
      expect(ctl.mouth.type).toBe("viseme");
    }
    expect(mouthDiffers(birds[0], "jaw")).toBe(true);
  });

  it("walks with a planted foot and leaves the ground when it hops and flies", () => {
    const b = birds[0];
    const walk = b.clips!.walk as { duration: number; stride: number; tracks: Record<string, (number | string)[][]> };
    const xs = walk.tracks["ik.footF.x"];
    const i = xs.findIndex((k) => k[2] === "linear");
    const t0 = xs[i - 1][0] as number, t1 = xs[i][0] as number;
    const ta = t0 + (t1 - t0) * 0.15, tb = t0 + (t1 - t0) * 0.85;
    const pa = boneAt(b, "walk", ta, "footF"), pb = boneAt(b, "walk", tb, "footF");
    const travel = (t: number) => (walk.stride * t) / walk.duration;
    expect(Math.abs(pa[0] + travel(ta) - (pb[0] + travel(tb)))).toBeLessThan(1.5);
    const hop = b.clips!.hop as { duration: number };
    expect(boneAt(b, "hop", hop.duration * 0.7, "footF")[1]).toBeLessThan(-10);
    expect(boneAt(b, "fly", 0.1, "footF")[1]).toBeLessThan(-60);
  });

  it("plays in a scene: walkTo hop, emotion, lip sync; measures for the director", () => {
    scene("tweet", birds[0], "hop");
    scene("duck", birds[2], "walk");
    const info = critterInfo(birds[0]);
    expect(info.height).toBeGreaterThan(60);
    expect(info.armLength.F).toBeGreaterThan(0);
  });
});

describe("blobCharacter", () => {
  it("builds valid blobs (with and without arms) that hop, squash and talk", () => {
    for (const b of blobs) {
      const v = validateToon(b);
      expect(v.ok, `${b.name}: ${JSON.stringify(v.issues.slice(0, 3))}`).toBe(true);
      for (const c of ["idle", "walk", "run", "hop", "bounce", "jump", "squish", "melt", "talk", "shake", "turn"]) expect(Object.keys(b.clips ?? {}), `${b.name} ${c}`).toContain(c);
      expect(mouthDiffers(b, "mouth")).toBe(true);
    }
    expect(Object.keys(blobs[0].clips ?? {})).toContain("wave");
    expect(Object.keys(blobs[1].clips ?? {})).not.toContain("wave");
    // The hop lifts the whole body.
    expect(boneAt(blobs[0], "walk", 0.62 * 0.7, "body")[1]).toBeLessThan(boneAt(blobs[0], "walk", 0.1, "body")[1] - 10);
    scene("gloop", blobs[0], "walk");
    scene("mono", blobs[1], "run");
    expect(critterInfo(blobs[1]).hand).toBeDefined();
  });
});

describe("livingPropCharacter", () => {
  it("builds a valid prop of every kind that walks, hops, talks and emotes", () => {
    for (const p of props) {
      const v = validateToon(p);
      expect(v.ok, `${p.name}: ${JSON.stringify(v.issues.slice(0, 3))}`).toBe(true);
      for (const c of ["idle", "walk", "run", "hop", "jump", "wave", "bow", "shrug", "point", "cheer", "talk", "rattle", "turn"]) expect(Object.keys(p.clips ?? {}), `${p.name} ${c}`).toContain(c);
      expect(mouthDiffers(p, "mouth")).toBe(true);
    }
    expect(Object.keys(props[0].clips ?? {})).toContain("pour");
    scene("teapot", props[0], "walk");
    scene("lamp", props[2], "hop");
    const info = critterInfo(props[0]);
    expect(info.armLength.F).toBeGreaterThan(20);
    expect(info.legLength!.F).toBeGreaterThan(20);
  });
});

describe("robot trim", () => {
  const bird = birdCharacter({ name: "tinpeck", kind: "chicken", color: "#e0873e", robot: true });
  const blob = blobCharacter({ name: "unit", color: "#a77bd8", cyclops: true, robot: { led: "#ff4b5c" } });
  const partIds = (d: ToonDoc) => (d.parts as { id: string; type: string }[]).map((p) => p.id);

  it("resolves the option to its defaults", () => {
    expect(robotTrim(undefined)).toBeUndefined();
    expect(robotTrim(false)).toBeUndefined();
    expect(robotTrim(true)).toMatchObject({ eyes: true, antenna: true, plates: true, pistons: true });
    expect(robotTrim({ antenna: false, led: "#f00" })).toMatchObject({ antenna: false, led: "#f00", plates: true });
  });

  it("builds valid robot rigs with plates, LED eyes, antennae and pistons", () => {
    for (const d of [bird, blob]) {
      const v = validateToon(d);
      expect(v.ok, `${d.name}: ${JSON.stringify(v.issues.slice(0, 3))}`).toBe(true);
      expect(d.palette).toMatchObject({ metal: "#9fb0bf" });
      expect(partIds(d)).toContain("chestPlate");
    }
    expect(blob.palette).toMatchObject({ led: "#ff4b5c" });
    expect(partIds(bird)).toEqual(expect.arrayContaining(["headPlate", "antenna", "antennaGlow"]));
    expect(partIds(blob)).toEqual(expect.arrayContaining(["antennaL", "antennaGlowR"]));
    // Piston legs are rigid parts on the shanks instead of hoses.
    const legF = (bird.parts as { id: string; type: string; bone?: string }[]).find((p) => p.id === "legF");
    expect(legF).toMatchObject({ type: "rigid", bone: "legF2" });
    // The LED eyes keep the eye variants, so blinks and emotions still work.
    const eyes = (bird.parts as { id: string; variants?: Record<string, string> }[]).find((p) => p.id === "eyes")!;
    expect(Object.keys(eyes.variants!)).toEqual(["open", "wide", "closed", "happy", "half"]);
    expect(String(bird.art!.eye_open)).toContain("palette(lens)");
    expect(String(bird.art!.pupils)).toContain("palette(led)");
    expect((bird.clips!.idle as { tracks: Record<string, unknown> }).tracks).toHaveProperty(["parts.antennaGlow.opacity"]);
    scene("tinpeck", bird, "walk");
    scene("unit", blob, "walk");
  });

  it("switches pieces off and leaves a plain bird untouched", () => {
    const owl = birdCharacter({ name: "owl", kind: "owl", color: "#8a6a4a", robot: { antenna: false, pistons: false, plates: false } });
    expect(partIds(owl)).not.toContain("antenna");
    expect(partIds(owl)).not.toContain("headPlate");
    expect((owl.parts as { id: string; type: string }[]).find((p) => p.id === "legF")?.type).toBe("hose");
    const plain = birdCharacter({ name: "hen", kind: "chicken", color: "#e0873e" });
    expect(plain.palette).not.toHaveProperty("metal");
    expect(partIds(plain)).not.toContain("chestPlate");
  });

  it("ledEyePair draws every variant", () => {
    const e = ledEyePair({ near: [0, 0], far: [8, 0], rx: 6, ry: 6 });
    for (const v of ["open", "wide", "closed", "happy", "half"]) expect(e.variants[v as keyof typeof e.variants].length).toBeGreaterThan(50);
    expect(e.lids).toContain("palette(metalDark)");
  });
});
