import { describe, expect, it } from "vitest";
import { compileRig, compileScene, evaluatePose, renderCharacter, evaluateScene, frameToSVG, makeTrack, resolveChannel, validateScene, validateToon } from "@anime-studio/core";
import { ANIMAL_SPECIES, animalCharacter, animalInfo, animalSpeed, gaitCrouch, quadrupedGait } from "../src";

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

describe("animal runs: the gallop and the bound", () => {
  type Clip = { duration: number; stride: number; tracks: Record<string, (number | string)[][]> };
  type Joints = Record<"withers" | "hip" | "wrist" | "ankle" | "toeF" | "toeH" | "elbow", [number, number]>;
  const N = 48;
  const playing = (clip: string, time: number) => ({ time, clips: [{ clip, start: 0, speed: 1, loop: true, weight: 1, layer: 0, blend: "override", fadeIn: 0, fadeOut: 0 }] }) as never;
  /** The poses over a clip's cycle, with the rig, the rest pose and the construction. */
  const cycle = (doc: ReturnType<typeof animalCharacter>, clip: string) => {
    const rig = compileRig(doc);
    const c = doc.clips![clip] as Clip;
    const poses = Array.from({ length: N }, (_, i) => ({ t: (c.duration * i) / N, pose: evaluatePose(rig, playing(clip, (c.duration * i) / N)) }));
    const rest = evaluatePose(rig, { time: 0, clips: [] } as never);
    const anatomy = (doc.meta as { kit: { anatomy: { joints: Joints; chestLine: number } } }).kit.anatomy;
    return { rig, c, poses, rest, joints: anatomy.joints, legH: -anatomy.chestLine };
  };
  const angle = (m: ArrayLike<number>) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;
  const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;
  const FEET = ["footF", "footB", "handF", "handB"] as const;

  it("keeps the body near level in every gait: it pitches a few degrees and never rears", () => {
    for (const species of ANIMAL_SPECIES) {
      const doc = animalCharacter({ name: species, species, color: "#8a6a4a" });
      for (const gait of ["walk", "trot", "run"]) {
        const { rig, poses, rest } = cycle(doc, gait);
        const turn = (pose: typeof rest, bone: string) => wrap(angle(pose.world[rig.boneIndex.get(bone)!]) - angle(rest.world[rig.boneIndex.get(bone)!]));
        // The trunk's pitch: the mean of its two halves (the spine's flex turns them opposite ways).
        const pitch = Math.max(...poses.map(({ pose }) => Math.abs((turn(pose, "hips") + turn(pose, "body")) / 2)));
        // (A run tips the body nose-down by up to 4°: a horse's high withers come level.)
        expect(pitch, `${species} ${gait}`).toBeLessThan(gait === "run" ? 8 : 9);
        if (gait === "run") expect(Math.min(...poses.map(({ pose }) => (turn(pose, "hips") + turn(pose, "body")) / 2)), `${species} rears`).toBeGreaterThan(-4);
      }
    }
  });

  it("has an extended and a gathered suspension in a rotary gallop: legs stretched out front and back, then crossed under the body", () => {
    for (const species of ["dog", "cat", "fox"] as const) {
      const doc = animalCharacter({ name: species, species, color: "#8a6a4a" });
      const { rig, poses, joints, legH } = cycle(doc, "run");
      const body = joints.withers[0] - joints.hip[0];
      // The gap from the hind feet to the fore feet while all four are off the ground.
      const gaps = poses.flatMap(({ pose }) => {
        const at = (b: string) => pose.world[rig.boneIndex.get(b)!];
        if (!FEET.every((b) => at(b)[5] < (b.startsWith("foot") ? joints.ankle[1] : joints.wrist[1]) - 0.06 * legH)) return [];
        return [Math.min(at("handF")[4], at("handB")[4]) - Math.max(at("footF")[4], at("footB")[4])];
      });
      expect(gaps.length / N, `${species} airborne`).toBeGreaterThan(0.25);
      expect(Math.max(...gaps), `${species} extended`).toBeGreaterThan(1.6 * body);
      expect(Math.min(...gaps), `${species} gathered`).toBeLessThan(0.45 * body);
    }
  });

  it("gives a horse, a hog and a sheep a suspension, and the small bounders a leap", () => {
    for (const species of ["horse", "hog", "sheep", "rabbit", "mouse"] as const) {
      const doc = animalCharacter({ name: species, species, color: "#8a6a4a" });
      const { rig, poses, joints, legH } = cycle(doc, "run");
      const air = poses.filter(({ pose }) => FEET.every((b) => pose.world[rig.boneIndex.get(b)!][5] < (b.startsWith("foot") ? joints.ankle[1] : joints.wrist[1]) - 0.06 * legH));
      expect(air.length / N, species).toBeGreaterThan(0.15);
    }
  });

  it("does not fold the front leg up into the chest: the elbow stays well under the shoulder through the run", () => {
    for (const species of ANIMAL_SPECIES) {
      const doc = animalCharacter({ name: species, species, color: "#8a6a4a" });
      const { rig, poses, joints } = cycle(doc, "run");
      const drop = joints.elbow[1] - joints.withers[1];
      const least = Math.min(...poses.map(({ pose }) => pose.world[rig.boneIndex.get("armF2")!][5] - pose.world[rig.boneIndex.get("armF1")!][5]));
      expect(least / drop, species).toBeGreaterThan(0.42);
    }
  });

  it("folds the front leg under the shoulder in the air: it does not trail back toward the hind legs", () => {
    for (const species of ANIMAL_SPECIES) {
      const doc = animalCharacter({ name: species, species, color: "#8a6a4a" });
      const c = doc.clips!.run as Clip;
      const at = (tr: (number | string)[][], t: number) => {
        let i = 0;
        while (i < tr.length - 2 && (tr[i + 1][0] as number) < t) i++;
        const t0 = tr[i][0] as number, t1 = tr[i + 1][0] as number;
        return (tr[i][1] as number) + ((tr[i + 1][1] as number) - (tr[i][1] as number)) * ((t - t0) / (t1 - t0 || 1));
      };
      // Of the time the front foot is off the ground, the share it spends behind where it stands at rest.
      let air = 0, behind = 0;
      for (let i = 0; i < 200; i++) {
        const t = (c.duration * i) / 200;
        if (at(c.tracks["ik.handF.y"], t) > -1) continue;
        air++;
        if (at(c.tracks["ik.handF.x"], t) < 0) behind++;
      }
      expect(behind / air, species).toBeLessThan(0.3);
    }
  });

  it("keeps the hind leg a lightning bolt in every gait: the stifle forward of the hip→hock line, the hock behind the stifle→ankle line", () => {
    for (const species of ANIMAL_SPECIES) {
      const doc = animalCharacter({ name: species, species, color: "#8a6a4a" });
      for (const gait of ["walk", "trot", "run"]) {
        const { rig, poses } = cycle(doc, gait);
        for (const { pose, t } of poses) {
          const at = (b: string): [number, number] => [pose.world[rig.boneIndex.get(b)!][4], pose.world[rig.boneIndex.get(b)!][5]];
          const side = (a: [number, number], b: [number, number], p: [number, number]) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
          for (const s of ["F", "B"]) {
            const hip = at(`leg${s}1`), stifle = at(`shin${s}`), hock = at(`leg${s}2`), ankle = at(`foot${s}`);
            expect(side(hip, hock, stifle), `${species} ${gait} ${s} stifle at ${t}`).toBeLessThan(0);
            expect(side(stifle, ankle, hock), `${species} ${gait} ${s} hock at ${t}`).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it("pumps the head and streams the tail in a horse's gallop, the neck stretched forward", () => {
    const doc = animalCharacter({ name: "horse", species: "horse", color: "#8a6a4a" });
    const c = doc.clips!.run as Clip;
    const values = (ch: string) => (c.tracks[ch] as number[][]).map((k) => k[1]);
    const neck = values("bones.neck.rotation");
    // The neck is lowered all through the cycle, and nods by more than 10° from top to bottom.
    expect(Math.min(...neck)).toBeGreaterThan(4);
    expect(Math.max(...neck) - Math.min(...neck)).toBeGreaterThan(10);
    // The tail is carried out behind (a walk lets it hang).
    const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
    expect(mean(values("bones.tail1.rotation"))).toBeGreaterThan(40);
    expect(Math.abs(mean(((doc.clips!.walk as Clip).tracks["bones.tail1.rotation"] as number[][]).map((k) => k[1])))).toBeLessThan(1);
    expect(c.tracks["bones.tail2.rotation"]).toBeDefined();
  });

  it("keeps a toe where it landed through the stance of a run (a hoof lands tilted, in line with its leg)", () => {
    for (const species of ANIMAL_SPECIES) {
      const doc = animalCharacter({ name: species, species, color: "#8a6a4a" });
      const { rig, c, joints } = cycle(doc, "run");
      for (const [chain, toe] of [["handF", joints.toeF], ["footF", joints.toeH]] as const) {
        const xs = c.tracks[`ik.${chain}.x`];
        const i = xs.findIndex((k) => k[2] === "linear");
        const t0 = xs[i - 1][0] as number, t1 = xs[i][0] as number;
        // A foot that lands tilted is flat from the middle of its stance: it touched down that long before.
        const tilted = species === "horse" || species === "hog" || species === "sheep";
        const landed = tilted ? t0 - (t1 - t0) * (0.5 / 0.3) * 0.9 : t0;
        // (A leaping rabbit's front legs are still stretching for the ground as their stance begins.)
        const from = species === "rabbit" && chain === "handF" ? landed + (t1 - landed) * 0.35 : landed;
        const b = rig.boneIndex.get(chain)!;
        const inv = rig.bones[b].setupWorldInv;
        const lx = inv[0] * toe[0] + inv[2] * toe[1] + inv[4], ly = inv[1] * toe[0] + inv[3] * toe[1] + inv[5];
        const pts = Array.from({ length: 9 }, (_, k) => {
          const t = from + ((t1 - from) * k) / 8;
          const m = evaluatePose(rig, playing("run", ((t % c.duration) + c.duration) % c.duration)).world[b];
          // The toe on the ground: its place in the character plus the body's travel.
          return [m[0] * lx + m[2] * ly + m[4] + (c.stride * t) / c.duration, m[1] * lx + m[3] * ly + m[5]];
        });
        const spread = (k: number) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
        expect(spread(0), `${species} ${chain} slides`).toBeLessThan(3);
        expect(spread(1), `${species} ${chain} lifts`).toBeLessThan(3);
      }
    }
  });

  it("quadrupedGait: a flight swing follows through behind the stance and reaches ahead of it, hop lifts the body, gaitCrouch lets the legs reach", () => {
    const base = { dur: 1, a: 20, duty: 0.2, phases: { hindB: 0, hindF: 0.07, foreF: 0.48, foreB: 0.55 }, lift: { hind: 12, fore: 14 }, bob: 1, bobs: 1, bobPhase: 0.1, nod: 0, nods: 1, nodPhase: 0, tail: 0 };
    const xs = (g: Parameters<typeof quadrupedGait>[0], chain: string) => (quadrupedGait(g).tracks[`ik.${chain}.x`] as (number | string)[][]).map((k) => k[1] as number);
    expect(Math.min(...xs(base, "footF"))).toBeGreaterThan(-20 - 9);
    const flight = { ...base, flight: { kick: { hind: 0.5, fore: 0.2 }, reach: { hind: 0.4, fore: 0.8 } } };
    expect(Math.min(...xs(flight, "footF"))).toBeLessThan(-20 * 1.4);
    expect(Math.max(...xs(flight, "footF"))).toBeGreaterThan(20 * 1.35);
    expect(Math.max(...xs(flight, "handF"))).toBeGreaterThan(20 * 1.7);
    expect(quadrupedGait(flight).stride).toBeCloseTo(200, 5);
    const ys = (g: Parameters<typeof quadrupedGait>[0]) => (quadrupedGait(g).tracks["bones.hips.y"] as number[][]).map((k) => k[1]);
    expect(Math.min(...ys({ ...flight, hop: 10, hops: 2, hopPhase: 0.38 }))).toBeLessThan(Math.min(...ys(flight)) - 8);
    const legs = { fore: { root: [40, -100] as [number, number], end: [40, -10] as [number, number], length: 92 }, hind: { root: [-40, -100] as [number, number], end: [-45, -8] as [number, number], length: 95 } };
    const low = gaitCrouch(flight, legs), wide = gaitCrouch({ ...flight, a: 40 }, legs);
    expect(low).toBeGreaterThanOrEqual(0);
    expect(wide).toBeGreaterThan(low + 4);
  });
});
