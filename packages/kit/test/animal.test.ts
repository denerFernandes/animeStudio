import { describe, expect, it } from "vitest";
import { compileRig, compileScene, evaluatePose, renderCharacter, evaluateScene, frameToSVG, makeTrack, resolveChannel, validateScene, validateToon } from "@anime-studio/core";
import { ANIMAL_SPECIES, animalCharacter, animalInfo, animalSpeed, quadrupedGait } from "../src";

const dog = animalCharacter({ name: "rex", species: "dog", color: "#c98a4a", collar: "#d94f3d" });

/** World position of a bone's joint while a clip plays at time t. */
function boneAt(doc: ReturnType<typeof animalCharacter>, clip: string, t: number, bone: string): [number, number] {
  const rig = compileRig(doc);
  const pose = evaluatePose(rig, { time: t, clips: [{ clip, start: 0, speed: 1, loop: true, weight: 1, layer: 0, blend: "override", fadeIn: 0, fadeOut: 0 }] } as never);
  const w = pose.world[rig.boneIndex.get(bone)!];
  return [w[4], w[5]];
}

describe("animalCharacter", () => {
  it("builds a valid rig for every species", () => {
    for (const species of ANIMAL_SPECIES) {
      const doc = animalCharacter({ name: species, species, color: "#8a6a4a" });
      const v = validateToon(doc);
      expect(v.ok, `${species}: ${JSON.stringify(v.issues.slice(0, 3))}`).toBe(true);
      const clips = Object.keys(doc.clips ?? {});
      for (const c of ["idle", "walk", "trot", "run", "gallop", "sneak", "sit", "lie", "sleep", "jump", "wag", "sniff", "bark", "pant", "shake", "stretch", "paw", "talk", "turn"]) expect(clips, `${species} ${c}`).toContain(c);
      if (species === "dragon") expect(clips).toContain("fly");
    }
  });

  it("has the standard controls: emotion, look, mouth (visemes over the jaw), view", () => {
    const c = dog.controls as Record<string, { type: string; poses?: Record<string, unknown>; part?: string[] }>;
    expect(c.emotion.type).toBe("pose");
    for (const e of ["neutral", "happy", "joy", "sad", "angry", "surprised", "scared", "smug", "sleep"]) expect(Object.keys(c.emotion.poses!)).toContain(e);
    expect(c.look.type).toBe("aim");
    expect(c.mouth.type).toBe("viseme");
    expect(c.mouth.part).toEqual(expect.arrayContaining(["mouth", "jaw", "mouthFront"]));
    expect(Object.keys(c.view.poses!)).toEqual(["profile", "front", "back"]);
  });

  it("opens the jaw for open visemes", () => {
    const rig = compileRig(dog);
    const jawLow = (v: string) => {
      const tr = { channel: "controls.mouth", ref: resolveChannel(rig, "controls.mouth"), track: makeTrack([{ t: 0, v }]) };
      const svg = JSON.stringify(renderCharacter(rig, evaluatePose(rig, { time: 0, tracks: [tr] } as never), "", (id) => id === "jaw"));
      return svg;
    };
    expect(jawLow("D")).not.toEqual(jawLow("X"));
  });

  it("walks with planted feet: a planted paw stays put while the body travels a stride per cycle", () => {
    for (const gait of ["walk", "trot", "run"]) {
      const clip = dog.clips![gait] as { duration: number; stride: number; tracks: Record<string, (number | string)[][]> };
      expect(clip.stride).toBeGreaterThan(0);
      for (const [chain, bone] of [["footF", "footF"], ["handF", "handF"], ["footB", "footB"], ["handB", "handB"]]) {
        // The planted span: the keys arriving "linear" on the chain's x track.
        const xs = clip.tracks[`ik.${chain}.x`];
        const i = xs.findIndex((k) => k[2] === "linear");
        const t0 = xs[i - 1][0] as number, t1 = xs[i][0] as number;
        const travel = (t: number) => (clip.stride * t) / clip.duration;
        const at = (t: number) => boneAt(dog, gait, t, bone);
        const a = at(t0 + (t1 - t0) * 0.1), b = at(t0 + (t1 - t0) * 0.9);
        const ta = t0 + (t1 - t0) * 0.1, tb = t0 + (t1 - t0) * 0.9;
        // Ground position = character-space position + the body's travel.
        expect(Math.abs(a[0] + travel(ta) - (b[0] + travel(tb))), `${gait} ${chain}`).toBeLessThan(1.5);
        expect(Math.abs(a[1] - b[1]), `${gait} ${chain} height`).toBeLessThan(1.5);
      }
    }
  });

  it("orders footfalls as real gaits: lateral walk, diagonal trot, gallop with a suspension", () => {
    const g = (p: Record<string, number>, duty: number) => quadrupedGait({ dur: 1, a: 20, duty, phases: p as never, lift: { hind: 10, fore: 10 }, bob: 1, bobs: 2, bobPhase: 0, nod: 0, nods: 2, nodPhase: 0, tail: 0 });
    expect(g({ hindF: 0, foreF: 0.25, hindB: 0.5, foreB: 0.75 }, 0.65).stride).toBeCloseTo(40 / 0.65, 1);
    const run = dog.clips!.run as { duration: number; tracks: Record<string, (number | string)[][]> };
    // At some moment no foot is planted (y < 0 for all four).
    const rig = compileRig(dog);
    let airborne = false;
    for (let t = 0; t < run.duration; t += run.duration / 40) {
      const ys = ["footF", "footB", "handF", "handB"].map((b) => boneAt(dog, "run", t, b)[1]);
      if (ys.every((y) => y < -16)) airborne = true;
    }
    expect(airborne).toBe(true);
    expect(rig.ik.length).toBe(4);
  });

  it("measures for the director and gives natural speeds", () => {
    const info = animalInfo(dog);
    expect(info.height).toBeGreaterThan(180);
    expect(info.extent.front).toBeGreaterThan(100);
    expect(info.hip).toBeDefined();
    const sp = animalSpeed(dog);
    expect(sp.walk).toBeGreaterThan(80);
    expect(sp.run).toBeGreaterThan(sp.trot);
    expect(sp.trot).toBeGreaterThan(sp.walk);
  });

  it("works in a scene: walkTo with the gait clips, say with lip sync, emotions, views", () => {
    const scene = {
      format: "toon-scene", version: 1, width: 800, height: 450, fps: 24, duration: 6,
      characters: { rex: "rex.toon.json" },
      actors: [{ id: "rex", character: "rex", x: 100, y: 400 }],
      script: [
        { at: 0, actor: "rex", action: "play", clip: "idle", loop: true, layer: -1 },
        { at: 0, actor: "rex", action: "walkTo", x: 500, clip: "trot", speed: animalSpeed(dog).trot },
        { at: 2, actor: "rex", action: "pose", control: "emotion", value: "happy" },
        { at: 2.5, actor: "rex", action: "say", text: "Hello there", duration: 1.2 },
        { at: 4, actor: "rex", action: "pose", control: "view", value: "front" },
      ],
    };
    const v = validateScene(scene, { characters: { rex: dog } });
    expect(v.ok, JSON.stringify(v.issues.slice(0, 3))).toBe(true);
    const sc = compileScene(scene as never, { characters: { rex: dog } });
    for (const t of [0.5, 1.5, 3, 4.5]) expect(frameToSVG(evaluateScene(sc, t)).length).toBeGreaterThan(1000);
  });
});
