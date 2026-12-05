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
    expect(Object.keys(c.view.poses!)).toEqual(["profile", "front", "half", "back"]);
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

  /** The construction the kit records in meta.kit.anatomy. */
  type Anatomy = {
    ribcage: { c: [number, number]; rx: number; ry: number };
    pelvis: { c: [number, number]; rx: number; ry: number };
    flank: [number, number];
    chestBottom: [number, number];
    joints: Record<string, [number, number]>;
  };
  const anatomy = (species: (typeof ANIMAL_SPECIES)[number]) => (animalCharacter({ name: species, species, color: "#8a6a4a" }).meta as { kit: { anatomy: Anatomy } }).kit.anatomy;
  const inside = (p: [number, number], e: { c: [number, number]; rx: number; ry: number }, slack = 1.15) => ((p[0] - e.c[0]) / e.rx) ** 2 + ((p[1] - e.c[1]) / e.ry) ** 2 <= slack * slack;

  it("hangs the legs inside the masses: the front leg from the ribcage, the hind leg from the pelvis", () => {
    for (const species of ANIMAL_SPECIES) {
      const a = anatomy(species);
      expect(inside(a.joints.shoulder, a.ribcage), `${species} shoulder`).toBe(true);
      expect(inside(a.joints.hip, a.pelvis), `${species} hip`).toBe(true);
    }
  });

  it("bends the legs the right way: front elbow back, hind stifle forward and hock back", () => {
    for (const species of ANIMAL_SPECIES) {
      const j = anatomy(species).joints;
      expect(j.hock[0], `${species} hock behind stifle`).toBeLessThan(j.stifle[0]);
      expect(j.stifle[0], `${species} stifle forward of the hip→hock line`).toBeGreaterThan(Math.min(j.hip[0], j.hock[0]));
      expect(j.elbow[0], `${species} elbow behind the shoulder`).toBeLessThan(j.shoulder[0]);
      expect(j.elbow[0], `${species} elbow behind the wrist`).toBeLessThan(j.wrist[0]);
    }
  });

  it("tucks the belly up in front of the stifle for the lean runners", () => {
    for (const species of ["dog", "cat", "fox", "horse"] as const) {
      const a = anatomy(species);
      const R = a.ribcage.ry * 2;
      expect(a.chestBottom[1] - a.flank[1], species).toBeGreaterThan(0.15 * R);
    }
  });

  it("walks in lateral sequence: hind 0, fore .25, other hind .5, other fore .75", () => {
    for (const species of ["dog", "cat", "fox", "horse", "hog", "bear", "sheep", "dragon"] as const) {
      const doc = animalCharacter({ name: species, species, color: "#8a6a4a" });
      const clip = doc.clips!.walk as { duration: number; tracks: Record<string, (number | string)[][]> };
      // A foot lands where its x track enters a "linear" (planted) span.
      const land = (chain: string) => {
        // (A span that wraps over the loop's start begins at t = 0 without a real landing: skip it.)
        const xs = clip.tracks[`ik.${chain}.x`];
        const wraps = xs[xs.length - 1][2] === "linear";
        const i = xs.findIndex((k, n) => n >= 1 && k[2] === "linear" && !(wraps && n === 1));
        return (((xs[i - 1][0] as number) / clip.duration) % 1 + 1) % 1;
      };
      const h = land("footF");
      const rel = (chain: string) => (((land(chain) - h) % 1) + 1) % 1;
      expect(rel("handF"), `${species} near fore`).toBeCloseTo(0.25, 1);
      expect(rel("footB"), `${species} far hind`).toBeCloseTo(0.5, 1);
      expect(rel("handB"), `${species} far fore`).toBeCloseTo(0.75, 1);
    }
  });

  it("keeps a planted foot still on the ground for every species and gait (stride matches speed)", () => {
    for (const species of ANIMAL_SPECIES) {
      const doc = animalCharacter({ name: species, species, color: "#8a6a4a" });
      for (const gait of ["walk", "trot", "run"]) {
        const clip = doc.clips![gait] as { duration: number; stride: number; tracks: Record<string, (number | string)[][]> };
        for (const chain of ["footF", "handF", "footB", "handB"]) {
          const xs = clip.tracks[`ik.${chain}.x`];
          const i = xs.findIndex((k) => k[2] === "linear");
          const t0 = xs[i - 1][0] as number, t1 = xs[i][0] as number;
          const ta = t0 + (t1 - t0) * 0.1, tb = t0 + (t1 - t0) * 0.9;
          const a = boneAt(doc, gait, ta, chain), b = boneAt(doc, gait, tb, chain);
          const travel = (t: number) => (clip.stride * t) / clip.duration;
          expect(Math.abs(a[0] + travel(ta) - (b[0] + travel(tb))), `${species} ${gait} ${chain}`).toBeLessThan(2);
        }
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

  it("draws each side's legs as one silhouette: an ink pass under the fill pass, no seams between the pieces", () => {
    for (const species of ANIMAL_SPECIES) {
      const doc = animalCharacter({ name: "a", species, color: "#b08050" });
      const ids = doc.parts.map((p) => p.id);
      const pieces = ["thigh", "cannon", "paw", "upperArm", "forearm", "hand"];
      for (const side of ["F", "B"]) {
        const lastInk = Math.max(...pieces.map((id) => ids.indexOf(`${id}${side}Ink`)));
        const firstFill = Math.min(...pieces.map((id) => ids.indexOf(`${id}${side}`)));
        expect(Math.min(...pieces.map((id) => ids.indexOf(`${id}${side}Ink`))), `${species} ${side}`).toBeGreaterThanOrEqual(0);
        expect(lastInk, `${species} ${side}: every ink under every fill`).toBeLessThan(firstFill);
        // The fill pass carries no outline of its own.
        expect(String(doc.art![`thigh${side}`]), `${species} thigh${side}`).not.toMatch(/stroke="palette\(ink\)"/);
      }
      // The near legs join the torso's silhouette: their inks lie under the torso's fill.
      expect(ids.indexOf("thighFInk"), species).toBeLessThan(ids.indexOf("torso"));
    }
  });

  it("gives every species a head of its own, with a jaw under the head in profile", () => {
    const heads = new Set<string>(), fronts = new Set<string>();
    for (const species of ANIMAL_SPECIES) {
      const doc = animalCharacter({ name: "a", species, color: "#b08050" });
      const ids = doc.parts.map((p) => p.id);
      for (const id of ["jawInk", "jaw", "head", "nose", "smile", "eyes", "brows"]) expect(ids, `${species} ${id}`).toContain(id);
      expect(ids.indexOf("jaw"), species).toBeLessThan(ids.indexOf("head"));
      // Shapes only, not positions: the outlines' command letters and point counts differ per species.
      const shape = (art: unknown) => String(art).replace(/-?\d+(\.\d+)?/g, "#");
      heads.add(shape(doc.art!.head) + shape(doc.art!.nose) + shape(doc.art!.eye_open) + shape(doc.art!.pupils));
      fronts.add(shape(doc.art!.headFront) + shape(doc.art!.noseFront));
    }
    expect(heads.size).toBeGreaterThanOrEqual(8);
    expect(fronts.size).toBeGreaterThanOrEqual(6);
  });

  it("keeps a flat foot's sole forward of its heel (a bear, a rabbit, a mouse)", () => {
    for (const species of ["bear", "rabbit", "mouse"] as const) {
      const j = anatomy(species).joints;
      expect(j.ankle[1], `${species}: the ankle under the hock`).toBeGreaterThan(j.hock[1]);
      expect(j.toeH[0] - j.ankle[0], `${species}: the sole ahead of the heel`).toBeGreaterThan(4 * Math.abs(j.ankle[0] - j.hock[0]));
    }
  });

  it("draws the smallest animals with a finer line", () => {
    const width = (species: "mouse" | "bear") => Number(/stroke-width="([\d.]+)"/.exec(String(animalCharacter({ name: "a", species, color: "#b08050" }).art!.head))![1]);
    expect(width("mouse")).toBeLessThan(width("bear"));
  });
});
