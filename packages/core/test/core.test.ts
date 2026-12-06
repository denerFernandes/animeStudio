import { describe, expect, it } from "vitest";
import {
  type P2,
  bakeFrame,
  contours,
  curvePath,
  refineEdges,
  smoothDamp,
  actorPlacement,
  anchorPosition,
  apply,
  bakePhysics,
  compileRig,
  drawSolid,
  lightingAt,
  makeTrack,
  nodeToString,
  renderCharacter,
  resolveChannel,
  compileScene,
  cuesFromText,
  evaluatePose,
  evaluateScene,
  frameToSVG,
  fromTRS,
  invert,
  jsonSchemas,
  multiply,
  normalizeTrack,
  samplePhysics,
  sampleTrack,
  validateScene,
  validateToon,
  type SceneDoc,
} from "../src";
import { stick } from "./fixtures";

const close = (a: number, b: number, eps = 1e-3) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe("math", () => {
  it("inverts matrices", () => {
    const m = fromTRS(10, 20, 33, 2, 0.5);
    const id = multiply(m, invert(m));
    [1, 0, 0, 1, 0, 0].forEach((v, i) => close(id[i], v));
  });
});

describe("keyframes", () => {
  it("passes through keys smoothly without overshoot", () => {
    const tr = normalizeTrack([[0, 0], [1, 10], [2, 10], [3, 0]]);
    close(sampleTrack(tr, 1) as number, 10);
    for (let t = 0; t <= 3; t += 0.01) {
      const v = sampleTrack(tr, t) as number;
      expect(v).toBeLessThanOrEqual(10 + 1e-9);
      expect(v).toBeGreaterThanOrEqual(-1e-9);
    }
  });

  it("keeps velocity through intermediate keys (fluid motion)", () => {
    const tr = normalizeTrack([[0, 0], [1, 10], [2, 20]]);
    // Monotone spline: no stop at t = 1, so the value just after the key keeps rising quickly.
    const v1 = sampleTrack(tr, 1.05) as number;
    expect(v1 - 10).toBeGreaterThan(0.3);
  });

  it("honours explicit easing and steps strings", () => {
    const tr = normalizeTrack([[0, 0], [1, 10, "linear"]]);
    close(sampleTrack(tr, 0.25) as number, 2.5);
    const s = normalizeTrack([[0, "a"], [1, "b"]]);
    expect(sampleTrack(s, 0.99)).toBe("a");
    expect(sampleTrack(s, 1)).toBe("b");
  });
});

describe("rig", () => {
  it("builds setup-space bones", () => {
    const rig = compileRig(stick);
    const arm2 = rig.bones[rig.boneIndex.get("arm2")!];
    const o = apply(arm2.setupWorld, [0, 0]);
    close(o[0], 40);
    close(o[1], -110);
    const tip = apply(arm2.setupWorld, [arm2.length, 0]);
    close(tip[0], 80);
  });

  it("reports actionable errors", () => {
    const bad = structuredClone(stick);
    bad.parts[1] = { id: "body", type: "rigid", bone: "torso", art: "body" };
    const r = validateToon(bad);
    expect(r.ok).toBe(false);
    expect(r.issues[0].message).toContain('unknown bone "torso"');
    expect(r.issues[0].message).toContain("Known bones");
  });

  it("rejects unknown fields (typos)", () => {
    const bad = structuredClone(stick) as Record<string, unknown>;
    (bad.skeleton as Record<string, unknown>[])[0].rotaton = 5;
    expect(validateToon(bad).ok).toBe(false);
  });
});

describe("pose", () => {
  it("applies clips with forward kinematics", () => {
    const rig = compileRig(stick);
    const { world } = evaluatePose(rig, {
      time: 0.5,
      clips: [{ clip: "wave", start: 0, end: Infinity, speed: 1, loop: true, fadeIn: 0, fadeOut: 0, layer: 0, blend: "override", weight: 1 }],
    });
    const i = rig.boneIndex.get("arm2")!;
    const o = apply(world[i], [0, 0]);
    // arm1 rotated -90° (counter-clockwise) → arm2 origin is now above the shoulder.
    close(o[0], 0, 1e-2);
    close(o[1], -150, 1e-2);
  });

  it("keeps squash local: children are not scaled or sheared", () => {
    const rig = compileRig(stick);
    const body = rig.boneIndex.get("body")!;
    const head = rig.boneIndex.get("head")!;
    const squash = { channel: "bones.body.squash", ref: { kind: "bone" as const, index: body, prop: "squash" as const }, track: normalizeTrack([[0, -0.3]]) };
    const rot = { channel: "bones.body.rotation", ref: { kind: "bone" as const, index: body, prop: "rotation" as const }, track: normalizeTrack([[0, 25]]) };
    const { world } = evaluatePose(rig, { time: 0, tracks: [squash, rot] });
    const h = world[head];
    // Orthonormal (rotation only): unit columns, perpendicular.
    close(Math.hypot(h[0], h[1]), 1);
    close(Math.hypot(h[2], h[3]), 1);
    close(h[0] * h[2] + h[1] * h[3], 0);
    // But the head still moved down with the squashed body.
    const restHead = apply(rig.bones[head].setupWorld, [0, 0]);
    expect(Math.hypot(h[4] - restHead[0], h[5] - restHead[1])).toBeGreaterThan(5);
    // The body itself is squashed along its own axis and widened across it.
    expect(Math.hypot(world[body][0], world[body][1])).toBeLessThan(0.8);
    expect(Math.hypot(world[body][2], world[body][3])).toBeGreaterThan(1.3);
  });

  it("solves two-bone IK", () => {
    const rig = compileRig(stick);
    const ref = { kind: "ik" as const, index: 0 };
    const target: [number, number] = [50, -60];
    const rest = rig.ik[0].restTarget;
    const { world } = evaluatePose(rig, {
      time: 0,
      tracks: [
        { channel: "ik.hand.mix", ref: { ...ref, prop: "mix" }, track: normalizeTrack([[0, 1]]) },
        { channel: "ik.hand.x", ref: { ...ref, prop: "x" }, track: normalizeTrack([[0, target[0] - rest[0]]]) },
        { channel: "ik.hand.y", ref: { ...ref, prop: "y" }, track: normalizeTrack([[0, target[1] - rest[1]]]) },
      ],
    });
    const i = rig.boneIndex.get("arm2")!;
    const tip = apply(world[i], [rig.bones[i].length, 0]);
    close(tip[0], target[0], 0.05);
    close(tip[1], target[1], 0.05);
  });

  it("solves a zigzag chain: the last bone turns with the first, both joints fold together", () => {
    // A hind leg: the thigh forward and down, the gaskin back and down, the cannon straight down.
    const leg = {
      format: "toon", version: 1, name: "leg",
      skeleton: [
        { id: "root" },
        { id: "thigh", parent: "root", from: [0, -100], to: [20, -65] },
        { id: "gaskin", parent: "thigh", from: [20, -65], to: [-10, -30] },
        { id: "cannon", parent: "gaskin", from: [-10, -30], to: [-8, 0] },
      ],
      parts: [],
      ik: [{ id: "foot", bones: ["thigh", "gaskin", "cannon"], bend: 1, zigzag: true }],
    };
    const rig = compileRig(leg as never);
    const ref = { kind: "ik" as const, index: 0 };
    const at = (dx: number, dy: number) =>
      evaluatePose(rig, {
        time: 0,
        tracks: [
          { channel: "ik.foot.x", ref: { ...ref, prop: "x" }, track: normalizeTrack([[0, dx]]) },
          { channel: "ik.foot.y", ref: { ...ref, prop: "y" }, track: normalizeTrack([[0, dy]]) },
        ],
      }).world;
    const ang = (m: ArrayLike<number>) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;
    const [t, g, c] = ["thigh", "gaskin", "cannon"].map((b) => rig.boneIndex.get(b)!);
    // On its rest target the leg stands as drawn.
    const rest = at(0, 0);
    close(ang(rest[t]), ang(rig.bones[t].setupWorld), 0.01);
    close(ang(rest[g]), ang(rig.bones[g].setupWorld), 0.01);
    for (const [dx, dy] of [[30, -40], [-45, -10], [10, -60]]) {
      const world = at(dx, dy);
      const tip = apply(world[c], [rig.bones[c].length, 0]);
      close(tip[0], -8 + dx, 0.05);
      close(tip[1], dy, 0.05);
      // The cannon keeps its angle to the thigh; the stifle stays forward of the hip→hock line.
      close(ang(world[c]) - ang(world[t]), ang(rig.bones[c].setupWorld) - ang(rig.bones[t].setupWorld), 0.01);
      const hip = [world[t][4], world[t][5]], stifle = [world[g][4], world[g][5]], hock = [world[c][4], world[c][5]];
      expect((hock[0] - hip[0]) * (stifle[1] - hip[1]) - (hock[1] - hip[1]) * (stifle[0] - hip[0])).toBeLessThan(0);
    }
    expect(() => compileRig({ ...leg, ik: [{ id: "foot", bones: ["gaskin", "cannon"], zigzag: true }] } as never)).toThrow(/three bones/);
  });

  it("drives switch parts from visemes and poses", () => {
    const rig = compileRig(stick);
    const ctrl = (name: string, v: string) => ({ channel: `controls.${name}`, ref: { kind: "control" as const, name }, track: normalizeTrack([[0, v]]) });
    const a = evaluatePose(rig, { time: 0, tracks: [ctrl("mouth", "D")] });
    expect(a.state.variant[rig.partIndex.get("mouth")!]).toBe("D");
    // "C" is missing → falls back to a close shape.
    const b = evaluatePose(rig, { time: 0, tracks: [ctrl("mouth", "C")] });
    expect(b.state.variant[rig.partIndex.get("mouth")!]).toBe("D");
    const c = evaluatePose(rig, { time: 0, tracks: [ctrl("emotion", "sad")] });
    close(c.state.brot[rig.boneIndex.get("head")!], 20);
  });

  it("scales a bone's rotation with rotationMix", () => {
    const rig = compileRig(stick);
    const ch = (channel: string, v: number) => ({ channel, ref: { kind: "bone" as const, index: rig.boneIndex.get("head")!, prop: channel.split(".")[2] as never }, track: normalizeTrack([[0, v]]) });
    const p = evaluatePose(rig, { time: 0, tracks: [ch("bones.head.rotation", 20), ch("bones.head.rotationMix", -0.85)] });
    close(p.state.brot[rig.boneIndex.get("head")!], 3);
  });

  it("drives several mouths (one per view) from one viseme control", () => {
    const doc = structuredClone(stick);
    doc.parts!.push({ id: "mouthFront", type: "switch", bone: "head", variants: { A: "mouthA", D: "mouthD", X: "mouthX" }, default: "X" } as never);
    doc.controls!.mouth = { type: "viseme", part: ["mouth", "mouthFront"] };
    const rig = compileRig(doc);
    const track = { channel: "controls.mouth", ref: { kind: "control" as const, name: "mouth" }, track: normalizeTrack([[0, "D"]]) };
    const pose = evaluatePose(rig, { time: 0, tracks: [track] });
    expect(pose.state.variant[rig.partIndex.get("mouth")!]).toBe("D");
    expect(pose.state.variant[rig.partIndex.get("mouthFront")!]).toBe("D");
  });
});

const scene: SceneDoc = {
  format: "toon-scene",
  version: 1,
  width: 640,
  height: 360,
  fps: 30,
  duration: 4,
  background: "#fff",
  characters: { stick: "stick.toon.json" },
  actors: [
    { id: "a", character: "stick", x: 100, y: 300 },
    { id: "b", character: "stick", x: 500, y: 300, flip: true },
  ],
  script: [
    { at: 0, actor: "a", action: "walkTo", x: 300, duration: 2 },
    { at: 0.5, actor: "b", action: "say", text: "Hello there!", duration: 1 },
    { at: 1, actor: "a", action: "lookAt", target: "b" },
    { at: 2.5, actor: "a", action: "pose", control: "emotion", value: "sad", duration: 0.5 },
    { at: 3, action: "shake", duration: 0.5 },
  ],
};

describe("scene", () => {
  it("validates and compiles", () => {
    const r = validateScene(scene, { characters: { stick } });
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it("walks actors with eased motion and faces direction", () => {
    const s = compileScene(scene, { characters: { stick } });
    const xs = [0, 0.15, 1, 1.85, 2].map((t) => {
      const node = evaluateScene(s, t).nodes.find((n) => n.key === "actor-a")!;
      return (node as { transform: number[] }).transform[4];
    });
    close(xs[0], 100);
    close(xs[4], 300);
    expect(xs[1] - xs[0]).toBeLessThan(xs[2] - xs[1]); // accelerates
    expect(xs.every((x, i) => i === 0 || x >= xs[i - 1])).toBe(true);
  });

  it("is deterministic and bakes physics", () => {
    const s1 = compileScene(scene, { characters: { stick } });
    const s2 = compileScene(scene, { characters: { stick } });
    for (const t of [3.2, 0.7, 1.9]) expect(frameToSVG(evaluateScene(s1, t))).toBe(frameToSVG(evaluateScene(s2, t)));
    expect(s1.actors[0].bake?.samples.length).toBeGreaterThan(400);
  });

  it("makes the tail lag behind while walking (follow-through)", () => {
    const s = compileScene(scene, { characters: { stick } });
    evaluateScene(s, 0);
    const bake = s.actors[0].bake!;
    const max = Math.max(...bake.samples.slice(0, Math.round(2.5 * bake.rate)).map((s) => Math.abs(s.values[0][0])));
    expect(max).toBeGreaterThan(2);
    // Settles back after stopping.
    expect(Math.abs(bake.samples[bake.samples.length - 1].values[0][0])).toBeLessThan(0.5);
  });

  it("renders SVG", () => {
    const s = compileScene(scene, { characters: { stick } });
    const svg = frameToSVG(evaluateScene(s, 1.2));
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("#f0c");
    expect(svg).not.toContain("palette(");
  });

  it("reports unknown clips in scripts", () => {
    const bad = structuredClone(scene);
    bad.script!.push({ at: 1, actor: "a", action: "play", clip: "dance" });
    const r = validateScene(bad, { characters: { stick } });
    expect(r.ok).toBe(false);
    expect(r.issues[0].message).toContain('unknown clip "dance"');
  });
});

describe("physics", () => {
  it("is deterministic", () => {
    const rig = compileRig(stick);
    const run = () =>
      bakePhysics(rig, {
        duration: 1,
        poseAt: (t) => evaluatePose(rig, { time: t }),
        placementAt: (t) => fromTRS(Math.sin(t * 6) * 100, 0, 0),
      });
    expect(run()).toEqual(run());
  });
});

describe("lipsync", () => {
  it("spreads text cues over the duration", () => {
    const cues = cuesFromText("Hello, world!", { start: 1, duration: 2 });
    close(cues[0].start, 1);
    expect(cues[cues.length - 1].value).toBe("X");
    close(cues[cues.length - 1].end, 3.1, 0.01);
    for (let i = 1; i < cues.length; i++) expect(cues[i].value).not.toBe(cues[i - 1].value);
  });
});

describe("json schema", () => {
  it("exports JSON schemas", () => {
    const s = jsonSchemas();
    expect(JSON.stringify(s.toon)).toContain("skeleton");
    expect(JSON.stringify(s.scene)).toContain("script");
  });
});

describe("physics on flips", () => {
  it("restarts at rest when an actor turns instead of whipping the tail", () => {
    const doc: SceneDoc = {
      format: "toon-scene",
      version: 1,
      width: 400,
      height: 300,
      fps: 30,
      duration: 2,
      characters: { stick: "x" },
      actors: [{ id: "a", character: "stick", x: 200, y: 280 }],
      script: [{ at: 1, actor: "a", action: "face", direction: "left" }],
    };
    const s = compileScene(doc, { characters: { stick } });
    evaluateScene(s, 0);
    const bake = s.actors[0].bake!;
    const after = bake.samples.slice(Math.round(1 * bake.rate), Math.round(1.5 * bake.rate));
    const maxDelta = Math.max(...after.map((x) => Math.abs(x.values[0][0])));
    expect(maxDelta).toBeLessThan(0.5);
    // Sampling right at the turn never blends pre- and post-flip states.
    expect(bake.resets?.length).toBe(1);
    const r = bake.resets![0];
    const mid = samplePhysics(bake, (r - 0.5) / bake.rate)!;
    expect([bake.samples[r - 1], bake.samples[r]]).toContainEqual(mid);
  });
});

describe("anime effects", () => {
  it("draws screen effects fixed to the frame and the aura behind its actor", () => {
    const doc = {
      format: "toon-scene", version: 1, width: 800, height: 400, fps: 30, duration: 3,
      characters: { stick: "stick" },
      camera: { x: 400, y: 200, zoom: 2 },
      actors: [{ id: "a", character: "stick", x: 300, y: 350, z: 2 }],
      script: [
        { at: 0, action: "fx", type: "caption", text: "K.O.", style: "ko" },
        { at: 0, action: "fx", type: "aura", actor: "a", anchor: "origin" },
        { at: 0, action: "fx", type: "focusLines" },
      ],
    } as unknown as SceneDoc;
    expect(validateScene(doc, { characters: { stick } }).ok).toBe(true);
    const frame = evaluateScene(compileScene(doc, { characters: { stick } }), 1);
    const json = JSON.stringify(frame);
    expect(json).toContain("K.O.");
    // The caption sits at the screen centre (default for "ko"), unscaled by the camera's zoom.
    const caption = (frame as unknown as { nodes: { kind: string; markup?: string; transform?: number[] }[] }).nodes.find((n) => n.markup?.includes("K.O."));
    expect(caption?.transform?.slice(0, 1)).toEqual([1]);
    // The aura comes before the actor in drawing order.
    expect(json.indexOf("#ff3b4e")).toBeLessThan(json.indexOf("actor-a"));
  });
});

describe("riding (mount + reach)", () => {
  const bike = {
    format: "toon",
    version: 1,
    name: "bike",
    skeleton: [
      { id: "root" },
      { id: "frame", parent: "root", from: [0, -10], to: [60, -10] },
      { id: "crank", parent: "frame", from: [30, -60], to: [45, -60] },
    ],
    parts: [{ id: "frame", type: "rigid", bone: "frame", art: "<rect x='-40' y='-60' width='100' height='50'/>" }],
    anchors: { seat: { bone: "frame", at: [0, -20] }, pedal: { bone: "crank", at: [45, -60] } },
    clips: { drive: { duration: 1, loop: true, tracks: { "bones.crank.rotation": [[0, 0, "linear"], [1, 360]] } } },
  } as unknown as SceneDoc["characters"][string];
  const doc: SceneDoc = {
    format: "toon-scene",
    version: 1,
    width: 800,
    height: 400,
    fps: 30,
    duration: 3,
    characters: { stick: "stick", bike: "bike" },
    actors: [
      { id: "bike", character: "bike", x: 200, y: 300 },
      { id: "kid", character: "stick", x: 100, y: 300 },
    ],
    script: [
      { at: 0, actor: "bike", action: "play", clip: "drive", loop: true },
      { at: 0, actor: "bike", action: "walkTo", x: 600, duration: 2, clip: "drive", ease: "linear" },
      { at: 0.2, actor: "kid", action: "mount", on: "bike", point: [0, -40], duration: 0 },
      { at: 0.2, actor: "kid", action: "reach", chain: "hand", target: { actor: "bike", anchor: "pedal" }, duration: 0 },
      { at: 2.5, actor: "kid", action: "mount", on: null, duration: 0 },
    ],
  };
  const scene = compileScene(doc, { characters: { stick, bike: bike as never } });

  it("carries the rider on the anchor and keeps the hand on a turning pedal", () => {
    for (const t of [0.5, 0.9, 1.3]) {
      const seat = anchorPosition(scene, "bike", "seat", t);
      const kid = scene.actors.find((a) => a.id === "kid")!;
      const hip = apply(actorPlacement(kid, t), [0, -40]);
      expect(hip[0]).toBeCloseTo(seat[0], 3);
      expect(hip[1]).toBeCloseTo(seat[1], 3);
      const hand = anchorPosition(scene, "kid", "hand", t);
      const pedal = anchorPosition(scene, "bike", "pedal", t);
      expect(Math.hypot(hand[0] - pedal[0], hand[1] - pedal[1])).toBeLessThan(0.5);
    }
    // Off again: back on its own placement.
    expect(apply(actorPlacement(scene.actors[1], 2.8), [0, 0])[0]).toBeCloseTo(100, 3);
    expect(() => evaluateScene(scene, 1)).not.toThrow();
  });

  it("draws the parts listed in `behind` just under the ridden actor", () => {
    const behind = { ...doc, script: [...doc.script!.slice(0, 2), { at: 0.2, actor: "kid", action: "mount", on: "bike", point: [0, -40], duration: 0, behind: ["tail"] }] } as SceneDoc;
    const json = JSON.stringify(evaluateScene(compileScene(behind, { characters: { stick, bike: bike as never } }), 1));
    // Order: the kid's tail, then the bike, then the rest of the kid.
    const tail = json.indexOf('"actor-kid-behind"'), bikeArt = json.indexOf('"actor-bike"'), kid = json.indexOf('"actor-kid"');
    expect(tail).toBeGreaterThan(-1);
    expect(tail).toBeLessThan(bikeArt);
    expect(bikeArt).toBeLessThan(kid);
  });

  it("rejects unknown anchors and chains", () => {
    const bad = { ...doc, script: [{ at: 0, actor: "kid", action: "reach", chain: "foot", target: { actor: "bike", anchor: "pedal" } }] } as SceneDoc;
    expect(() => compileScene(bad, { characters: { stick, bike: bike as never } })).toThrow(/unknown IK chain "foot"/);
    const bad2 = { ...doc, script: [{ at: 0, actor: "kid", action: "mount", on: "bike", anchor: "saddle" }] } as SceneDoc;
    expect(() => compileScene(bad2, { characters: { stick, bike: bike as never } })).toThrow(/no anchor "saddle"/);
  });
});

describe("solids", () => {
  // A leg on a 2.5D rig: a thigh and a shin as a solid, a torso drawn flat with an occluder for it.
  const doc = {
    format: "toon", version: 1, name: "leg",
    skeleton: [
      { id: "root" },
      { id: "body", parent: "root", from: [0, -100], to: [0, -200] },
      { id: "thigh", parent: "body", from: [0, -100], to: [0, -50] },
      { id: "shin", parent: "thigh", from: [0, -50], to: [0, 0] },
    ],
    parts: [
      { id: "torso", type: "rigid", bone: "body", art: `<rect x="-30" y="-200" width="60" height="100" fill="#00f"/>` },
      {
        id: "leg", type: "solid", step: 2,
        bodies: [
          { shapes: [{ from: { bone: "body", t: 0.5 }, box: [25, 45, 15] }] },
          { fill: "#fc0", shade: "#a80", stroke: "#530", strokeWidth: 2, blend: 4, shapes: [{ from: { bone: "thigh" }, to: { bone: "thigh", t: 1 }, r: [12, 9] }, { from: { bone: "shin" }, to: { bone: "shin", t: 1 }, r: [9, 7] }] },
        ],
      },
    ],
    rig3d: {
      bones: { body: { from: [0, -100, 0], to: [0, -200, 0] }, thigh: { from: [0, -100, 0], to: [0, -50, 0] }, shin: { from: [0, -50, 0], to: [0, 0, 0] } },
      views: { front: 0, side: 90 },
    },
  };
  const rig = compileRig(doc as never);
  const pose = (view: string) => evaluatePose(rig, { controls: { view } } as never);
  it("draws its bodies from the 3D pose: a fill, a cel shadow and an outline", () => {
    const p = pose("front");
    expect(p.frame3d).toBeDefined();
    const nodes = (renderCharacterNodes(rig, p));
    expect(nodes).toMatch(/fill="#fc0"/);
    expect(nodes).toMatch(/fill="#a80"/);
    expect(nodes).toMatch(/stroke="#530"/);
  });
  it("needs a rig3d, and bones of it", () => {
    const flat = { ...doc, rig3d: undefined };
    expect(() => compileRig(flat as never)).toThrow(/needs a rig3d/);
    const bad = { ...doc, rig3d: { ...doc.rig3d, bones: { body: doc.rig3d.bones.body, thigh: doc.rig3d.bones.thigh } } };
    expect(() => compileRig(bad as never)).toThrow(/not a rig3d bone/);
  });
  it("hides what the occluder covers: a thigh pointing at the camera shows only in front of the torso", () => {
    const sit = evaluatePose(rig, { time: 0, tracks: [
      { channel: "controls.view", ref: { kind: "control", name: "view" }, track: makeTrack([{ t: 0, v: "front" }]) },
      { channel: "bones.thigh.rotation", ref: resolveChannel(rig, "bones.thigh.rotation"), track: makeTrack([{ t: 0, v: -90 }]) },
      { channel: "bones.shin.rotation", ref: resolveChannel(rig, "bones.shin.rotation"), track: makeTrack([{ t: 0, v: 90 }]) },
    ] } as never);
    const part = rig.parts.find((q) => q.id === "leg")! as Extract<(typeof rig.parts)[number], { type: "solid" }>;
    const paths = drawSolid(part.bodies, part.step, rig.rig3d!, sit.frame3d!);
    expect(paths.length).toBeGreaterThan(0);
    // The same pose again comes from the cache (the same objects).
    expect(drawSolid(part.bodies, part.step, rig.rig3d!, sit.frame3d!)).toBe(paths);
    // Seen from the side the thigh is level, from the front it is foreshortened: a shorter drawing.
    const height = (ps: { d: string }[]) => {
      const ys = [...ps[0].d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[2]));
      return Math.max(...ys) - Math.min(...ys);
    };
    const stand = drawSolid(part.bodies, part.step, rig.rig3d!, pose("front").frame3d!);
    expect(height(paths)).toBeLessThan(height(stand) * 0.75);
  });
  it("draws an occluder with `over` over the shapes marked `under`, whatever their depth (a head over its shoulders)", () => {
    const front = pose("front").frame3d!;
    const part = rig.parts.find((q) => q.id === "leg")! as Extract<(typeof rig.parts)[number], { type: "solid" }>;
    // An occluder behind the thigh (20 px back): the thigh is in front of it, and drawn whole.
    const thigh = rig.bones.find((b) => b.id === "thigh")!.index;
    const behind = { strokeWidth: 0, blend: 0, shapes: [{ kind: "ellipsoid", at: { bone: thigh, t: 0.5, at: [0, 0, -20] }, radii: [14, 14, 6] }] } as never;
    const leg = part.bodies[1];
    const underLeg = { ...leg, shapes: leg.shapes.map((x, i) => (i === 0 ? { ...x, under: true } : x)) };
    const plain = drawSolid([behind, leg], part.step, rig.rig3d!, front);
    const over = drawSolid([{ ...(behind as object), over: 40 } as never, underLeg], part.step, rig.rig3d!, front);
    // Over the thigh (under) it is drawn, hiding it where they overlap.
    expect(over[0].d).not.toBe(plain[0].d);
    // Shapes not marked under keep their true depth: nothing changes.
    expect(drawSolid([{ ...(behind as object), over: 40 } as never, leg], part.step, rig.rig3d!, front)[0].d).toBe(plain[0].d);
  });
});

describe("camera smoothing", () => {
  it("never jolts: a framing target that jumps is reached with a continuous velocity", () => {
    const frame = { targets: [], start: 0, lag: 0.3, padding: 0, minZoom: 1, maxZoom: 1, blend: 0 } as never;
    const s = bakeFrame(frame, 2, (t) => ({ x: t < 0.5 ? 0 : 100, y: 0, zoom: 1 }));
    const x = (i: number) => s[i * 3];
    let jerk = 0;
    for (let i = 2; i < s.length / 3; i++) jerk = Math.max(jerk, Math.abs(x(i) - 2 * x(i - 1) + x(i - 2)));
    // An exponential lag would move ~5 px in the first 1/60 s after the jump, from standing still.
    expect(x(31) - x(30)).toBeLessThan(4);
    expect(jerk).toBeLessThan(3.5);
    // A jump is not a speed: no lead, no overshoot.
    expect(Math.max(...Array.from({ length: s.length / 3 }, (_, i) => x(i)))).toBeLessThan(100.5);
    expect(x(119)).toBeCloseTo(100, 0);
  });
  it("keeps up with a target moving steadily (it aims ahead by its speed), filtering a wobble", () => {
    const frame = { targets: [], start: 0, lag: 0.3, padding: 0, minZoom: 1, maxZoom: 1, blend: 0 } as never;
    // 480 px/s with a 6 Hz bob of ±3 px.
    const s = bakeFrame(frame, 3, (t) => ({ x: 480 * t + 3 * Math.sin(2 * Math.PI * 6 * t), y: 0, zoom: 1 }));
    const i = 150, t = i / 60;
    expect(Math.abs(s[i * 3] - 480 * t)).toBeLessThan(8);
    const v = [140, 141, 142, 143, 144, 145, 146, 147, 148].map((k) => (s[(k + 1) * 3] - s[k * 3]) * 60);
    expect(Math.max(...v) - Math.min(...v)).toBeLessThan(80);
  });
  it("smoothDamp is critically damped: no overshoot towards a still target", () => {
    let x = 0, v = 0, peak = 0;
    for (let i = 0; i < 240; i++) {
      [x, v] = smoothDamp(x, 10, v, 0.3, 1 / 60);
      peak = Math.max(peak, x);
    }
    expect(peak).toBeLessThanOrEqual(10 + 1e-6);
    expect(x).toBeCloseTo(10, 3);
  });
});

function renderCharacterNodes(rig: ReturnType<typeof compileRig>, p: ReturnType<typeof evaluatePose>) {
  return renderCharacter(rig, p).map(nodeToString).join("");
}

describe("cords and flickering lights", () => {
  it("draws a prop's coiled cord to a scene point, and a light flickers by itself", () => {
    const doc = {
      format: "toon-scene", version: 1, width: 800, height: 600, fps: 30, duration: 2, characters: {},
      lighting: { lights: [{ id: "tv", type: "point", x: 400, y: 300, intensity: 1, flicker: { amount: 0.6 } }] },
      props: [{ id: "p", art: "<rect width='10' height='10'/>", x: 200, y: 300, cord: { to: [600, 300], coils: 8, length: 300 } }],
    } as unknown as SceneDoc;
    const scene = compileScene(doc, { characters: {} });
    const svg = frameToSVG(evaluateScene(scene, 0.5));
    expect(svg).toMatch(/stroke="#2a2a2a"/);
    const i = lightingAt(doc.lighting as never, {}, 0.1).lights[0].intensity, j = lightingAt(doc.lighting as never, {}, 0.9).lights[0].intensity;
    expect(i).toBeLessThanOrEqual(1);
    expect(i).not.toBeCloseTo(j, 3);
  });
});

describe("hidden props", () => {
  it("draws nothing for a prop at opacity 0 (its art is not in the frame)", () => {
    const doc = {
      format: "toon-scene", version: 1, width: 800, height: 600, fps: 30, duration: 2, characters: {},
      props: [{ id: "shown", art: "<rect id='SHOWN'/>", x: 100, y: 100 }, { id: "gone", art: "<rect id='GONE'/>", x: 200, y: 100, opacity: 0 }],
      tracks: { "props.gone.opacity": [[0, 0, "step"], [1, 1, "step"]] },
    } as unknown as SceneDoc;
    const scene = compileScene(doc, { characters: {} });
    const a = frameToSVG(evaluateScene(scene, 0.5)), b = frameToSVG(evaluateScene(scene, 1.5));
    expect(a).toContain("SHOWN");
    expect(a).not.toContain("GONE");
    expect(b).toContain("GONE");
  });
});

describe("clean outlines", () => {
  it("refineEdges puts a cast field's crossing on the silhouette (a circle traced round, not lumpy)", () => {
    // A disc of radius 20 on a 2-unit grid, cast the way a volume is: outside cells get their distance,
    // inside cells "how deep the ray goes" (its chord), which is no distance at all.
    const step = 2, w = 30, h = 30, R = 20;
    const val = new Float32Array(w * h);
    const xy = (c: number): [number, number] => [(c % w) * step - 29, Math.floor(c / w) * step - 29];
    for (let c = 0; c < val.length; c++) {
      const [x, y] = xy(c), d = Math.hypot(x, y) - R;
      val[c] = d > 0 ? d : -Math.max(0.05, 2 * Math.sqrt(R * R - x * x - y * y));
    }
    const lumpy = contours(val, w, h)[0].map(([i, j]) => Math.hypot(i * step - 29, j * step - 29));
    refineEdges(val, w, h, step);
    const clean = contours(val, w, h)[0].map(([i, j]) => Math.hypot(i * step - 29, j * step - 29));
    const spread = (rs: number[]) => Math.max(...rs) - Math.min(...rs);
    expect(spread(lumpy)).toBeGreaterThan(0.8);
    expect(spread(clean)).toBeLessThan(0.5);
    expect(clean.reduce((s, r) => s + r, 0) / clean.length).toBeCloseTo(R, 0);
  });
  it("curvePath draws cubic curves, keeps a sharp corner and smooths a lumpy run", () => {
    // A square with a notch: four corners stay corners.
    const square: P2[] = [];
    for (let t = 0; t < 40; t++) square.push([t, 0]);
    for (let t = 0; t < 40; t++) square.push([40, t]);
    for (let t = 0; t < 40; t++) square.push([40 - t, 40]);
    for (let t = 0; t < 40; t++) square.push([0, 40 - t]);
    const d = curvePath(square, 1, true);
    expect(d).toMatch(/^M[\d. -]+( C[\d. -]+)+ Z$/);
    for (const [x, y] of [[0, 0], [40, 0], [40, 40], [0, 40]]) expect(d).toContain(` ${x} ${y}`);
    // A circle sampled with ±0.4 lumps comes out within 0.15 of round.
    const n = 120, lumpy: P2[] = [];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, r = 30 + (k % 2 ? 0.4 : -0.4);
      lumpy.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const path = curvePath(lumpy, 1.5, true);
    const pts = [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)(?= C| Z|$)/g)].map((m) => Math.hypot(+m[1], +m[2]));
    expect(pts.length).toBeGreaterThan(6);
    expect(Math.max(...pts) - Math.min(...pts)).toBeLessThan(0.3);
  });
});
