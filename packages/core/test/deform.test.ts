import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  createPoseState,
  morphOf,
  type DeformerDef,

  type RigTrack,
  type ToonDoc,
  type Vec2,
  applyDrivers,
  compileRig,
  deformMarkup,
  deformPathData,
  deformTemplate,
  evaluatePose,
  makeTrack,
  nodeToString,
  parsePath,
  parseTransform,
  pathPoints,
  poseDeformer,
  renderCharacter,
  resolveChannel,
  shapeToPathData,
  validateToon,
} from "../src";

const ART =
  `<g fill="#7fd6c2" stroke="#2f4858" stroke-width="5"><ellipse cx="0" cy="-236" rx="94" ry="82"/><rect x="-30" y="-200" width="60" height="20" rx="6"/></g>` +
  `<circle cx="-33" cy="-250" r="15" fill="#fff"/><polygon points="-10,-220 10,-220 0,-210" fill="#e86a6a"/>` +
  `<path d="M-15 -205 Q-7.5 -195 0 -205 Q7.5 -195 15 -205" fill="none" stroke="#222"/><line x1="-40" y1="-280" x2="40" y2="-280" stroke="#222"/>` +
  `<g transform="translate(20 0) rotate(10)"><ellipse cx="0" cy="-160" rx="20" ry="10"/></g><text x="0" y="0">hi</text>`;

/** A one-part character whose head art is bent by the given deformers. */
function doc(deformers: DeformerDef[], extra: Partial<ToonDoc> = {}): ToonDoc {
  return {
    format: "toon",
    version: 1,
    name: "d",
    skeleton: [
      { id: "root" },
      { id: "body", parent: "root", from: [0, 0], to: [0, -150] },
      { id: "head", parent: "body", from: [0, -150], to: [0, -320] },
      { id: "arm", parent: "body", from: [40, -120], to: [90, -120] },
      { id: "fore", parent: "arm", from: [90, -120], to: [140, -120] },
    ],
    parts: [
      { id: "head", type: "rigid", bone: "head", art: ART },
      { id: "mouth", type: "morph", bone: "head", base: "M-10 -200 L10 -200 L0 -190 Z", shapes: { open: "M-10 -205 L10 -205 L0 -180 Z" }, fill: "#000" },
      { id: "elbow", type: "morph", bone: "arm", base: "M40 -130 L90 -130 L90 -110 L40 -110 Z", shapes: { flex: "M40 -150 L90 -150 L90 -110 L40 -110 Z" }, fill: "#0a0" },
    ],
    deformers,
    ...extra,
  };
}

const LATTICE: DeformerDef = { id: "warp", type: "lattice", parts: ["head", "mouth"], bone: "head", box: [-120, -330, 240, 200], cols: 4, rows: 3 };

const tracks = (rig: ReturnType<typeof compileRig>, set: Record<string, number>): RigTrack[] =>
  Object.entries(set).map(([channel, v]) => ({ channel, ref: resolveChannel(rig, channel), track: makeTrack([{ t: 0, v }]) }));

const render = (d: ToonDoc, set: Record<string, number> = {}) => {
  const rig = compileRig(d);
  const pose = evaluatePose(rig, { time: 0, tracks: tracks(rig, set) });
  return renderCharacter(rig, pose).map(nodeToString).join("");
};

const near = (a: Vec2, b: Vec2, eps = 1e-6) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(eps);

/** Poses a single deformer of a doc with given channel values (bones at rest). */
function frameOf(def: DeformerDef, values: Record<string, number>) {
  const rig = compileRig(doc([def]));
  const d = rig.deformers[0];
  const v = Float64Array.from(d.defaults);
  for (const [k, x] of Object.entries(values)) v[d.channels.indexOf(k)] = x;
  const world = rig.bones.map((b) => b.setupWorld);
  return poseDeformer(d, rig.bones, world, v);
}

describe("deformers: geometry", () => {
  it("an identity lattice leaves the drawing unchanged byte for byte", () => {
    const plain = render(doc([]));
    expect(render(doc([LATTICE]))).toBe(plain);
    // Every deformer type at rest, together.
    const all: DeformerDef[] = [
      LATTICE,
      { id: "b", type: "bend", parts: ["head"], bone: "head", from: [0, -150], to: [0, -320] },
      { id: "u", type: "bulge", parts: ["head"], bone: "head", center: [0, -240], radius: 60 },
      { id: "s", type: "squash", parts: ["head", "mouth", "elbow"], bone: "root", from: [0, 0], to: [0, -320] },
      { id: "c", type: "curve", parts: ["head"], bone: "head", points: [{ at: [0, -150] }, { at: [0, -240] }, { at: [0, -320], bone: "head" }] },
    ];
    expect(render(doc(all))).toBe(plain);
  });

  it("the deformation pipeline itself reproduces a drawing under an identity map", () => {
    const out = deformMarkup(ART, (p) => p, 8);
    // Each shape became a path through the same points (to 3 decimals).
    const shapes = [...out.matchAll(/<path[^>]* d="([^"]+)"/g)].map((m) => pathPoints(parsePath(m[1])));
    expect(shapes.length).toBe(7);
    expect(out).toContain("<text x=\"0\" y=\"0\">hi</text>");
    expect(out).not.toMatch(/<(rect|circle|ellipse|polygon|line)\b/);
    const ellipse = shapes[0];
    for (const p of ellipse.filter((_, i) => i % 3 === 0)) {
      // On-curve points stay on the ellipse.
      expect(Math.abs(((p[0] - 0) / 94) ** 2 + ((p[1] + 236) / 82) ** 2 - 1)).toBeLessThan(0.01);
    }
    // Nothing moved: an identity map of the converted markup is a fixed point.
    expect(deformMarkup(out, (p) => p)).toBe(out);
  });

  it("splits long segments before deforming path data", () => {
    // A straight line pushed by a quadratic map: split into short segments it follows the curve.
    const sag = (p: Vec2): Vec2 => [p[0], p[1] + (p[0] * (100 - p[0])) / 50];
    const coarse = pathPoints(parsePath(deformPathData("M0 0L100 0", sag)));
    const fine = pathPoints(parsePath(deformPathData("M0 0L100 0", sag, 10)));
    expect(coarse.length).toBe(4);
    expect(fine.length).toBeGreaterThan(30);
    for (let i = 0; i < fine.length; i += 3) expect(fine[i][1]).toBeCloseTo((fine[i][0] * (100 - fine[i][0])) / 50, 2);
  });

  it("converts shapes to path data", () => {
    const at = (o: Record<string, string>) => (k: string) => o[k];
    expect(shapeToPathData("rect", at({ x: "1", y: "2", width: "10", height: "5" }))).toBe("M1 2H11V7H1Z");
    expect(shapeToPathData("line", at({ x1: "0", y1: "0", x2: "5", y2: "5" }))).toBe("M0 0L5 5");
    expect(shapeToPathData("polygon", at({ points: "0,0 4,0 4,4" }))).toBe("M0 0L4 0L4 4Z");
    expect(shapeToPathData("rect", at({ x: "0", y: "0", width: "50%", height: "5" }))).toBeUndefined();
    const circle = pathPoints(parsePath(shapeToPathData("circle", at({ cx: "10", cy: "10", r: "5" }))!));
    near(circle[0], [15, 10]);
    near(circle[3], [10, 15]);
  });

  it("follows nested transforms: shapes are deformed in the drawing's coordinates", () => {
    expect(parseTransform("translate(10 5) scale(2)")).toEqual([2, 0, 0, 2, 10, 5]);
    // A shift of +5 in x in the drawing's coordinates is +2.5 inside a scale(2) group.
    const out = deformMarkup(`<g transform="translate(100 0) scale(2)"><circle cx="0" cy="0" r="10"/></g>`, (p) => [p[0] + 5, p[1]]);
    const pts = pathPoints(parsePath(/d="([^"]+)"/.exec(out)![1]));
    near(pts[0], [12.5, 0], 1e-3);
    expect(out.startsWith(`<g transform="translate(100 0) scale(2)"><path`)).toBe(true);
  });

  it("leaves patterns, markers, symbols and bounding-box clip paths alone", () => {
    const art = `<defs><pattern id="p"><rect x="0" y="0" width="4" height="4"/></pattern><clipPath id="c" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></defs>`;
    expect(deformTemplate(art, 0).shapes.length).toBe(0);
  });

  it("lattice: moving every control point translates the art; a corner moves its corner", () => {
    const shift: Record<string, number> = {};
    for (let k = 0; k < 12; k++) shift[`points.${k}.x`] = 10;
    for (const interpolation of ["bezier", "linear"] as const) {
      const f = frameOf({ ...LATTICE, interpolation }, shift);
      near(f.map([0, -240]), [10, -240]);
      near(f.map([200, 0]), [210, 0]); // outside the box: carried with its edge
    }
    const corner = frameOf(LATTICE, { "points.11.x": 20, "points.11.y": 8 });
    near(corner.map([120, -130]), [140, -122]);
    near(corner.map([-120, -330]), [-120, -330]);
  });

  it("bend: a straight axis curls into an arc of the given angle", () => {
    const f = frameOf({ id: "b", type: "bend", parts: ["head"], bone: "head", from: [0, 0], to: [100, 0] }, { angle: 90 });
    const R = 100 / (Math.PI / 2);
    near(f.map([100, 0]), [R, R]);
    near(f.map([-10, 3]), [-10, 3]); // before the axis: still
    near(f.map([150, 0]), [R, R + 50]); // past the end: carried along the end's tangent
    const half = f.map([50, 0]);
    near(half, [R * Math.sin(Math.PI / 4), R - R * Math.cos(Math.PI / 4)]);
  });

  it("bulge and squash", () => {
    const b = frameOf({ id: "u", type: "bulge", parts: ["head"], bone: "head", center: [0, 0], radius: 40 }, { amount: 0.5 });
    near(b.map([0, 0]), [0, 0]);
    near(b.map([40, 0]), [40, 0]);
    near(b.map([20, 0]), [20 * (1 + 0.5 * 0.75 * 0.75), 0]);
    const s = frameOf({ id: "s", type: "squash", parts: ["head"], bone: "head", from: [0, 0], to: [0, -100] }, { amount: 1, taper: 0 });
    near(s.map([0, -100]), [0, -200]);
    near(s.map([10, -50]), [5, -100]);
    near(s.map([0, -150]), [0, -250]);
    const t = frameOf({ id: "s", type: "squash", parts: ["head"], bone: "head", from: [0, 0], to: [0, -100] }, { taper: 0.5 });
    near(t.map([10, -100]), [15, -100]);
    near(t.map([10, 0]), [10, 0]);
  });

  it("curve: the art follows its spine points (offsets and bones)", () => {
    const def: DeformerDef = { id: "c", type: "curve", parts: ["head"], bone: "head", points: [{ at: [0, 0] }, { at: [100, 0] }, { at: [200, 0] }] };
    const lift = frameOf(def, { "points.0.y": -20, "points.1.y": -20, "points.2.y": -20 });
    near(lift.map([50, 7]), [50, -13], 1e-6);
    // Bending the far point up: the end of the art turns with the spine, its width kept.
    const bend = frameOf(def, { "points.2.x": -100, "points.2.y": -100 });
    const tip = bend.map([200, 0]);
    near(tip, [100, -100], 1e-6);
  });

  it("deforms path parts (morph, skinned) and keeps a markup node's transform", () => {
    const rig = compileRig(doc([{ id: "s", type: "squash", parts: ["head", "mouth"], bone: "root", from: [0, 0], to: [0, -320], amount: -0.2 }]));
    const nodes = renderCharacter(rig, evaluatePose(rig, { time: 0 }));
    const head = nodes.find((n) => n.key === "head")!;
    const mouth = nodes.find((n) => n.key === "mouth")!;
    expect(head.kind).toBe("markup");
    expect(mouth.kind === "path" && pathPoints(parsePath(mouth.d))[0][1]).toBeCloseTo(-160, 2);
    expect(head.kind === "markup" && head.markup).not.toContain("<ellipse");
  });
});

describe("deformers: channels and validation", () => {
  it("resolves deformer channels and rejects unknown ones", () => {
    const rig = compileRig(doc([LATTICE, { id: "b", type: "bend", parts: ["head"], bone: "head", from: [0, -150], to: [0, -320] }]));
    expect(resolveChannel(rig, "deformers.warp.points.5.x")).toEqual({ kind: "deformer", index: 0, slot: 11 });
    expect(resolveChannel(rig, "deformers.b.angle")).toEqual({ kind: "deformer", index: 1, slot: 1 });
    expect(() => resolveChannel(rig, "deformers.b.amount")).toThrow(/expected deformers\.b\.\(mix\|angle\)/);
    expect(() => resolveChannel(rig, "deformers.nope.angle")).toThrow(/unknown deformer "nope"/);
  });

  it("animates through clips and pose controls", () => {
    const d = doc([LATTICE], {
      controls: { look: { type: "pose", poses: { right: { "deformers.warp.points.5.x": 30 } } } },
      clips: { pop: { duration: 1, tracks: { "deformers.warp.points.6.y": [[0, 0], [1, 10]] } } },
    });
    const rig = compileRig(d);
    const look = evaluatePose(rig, { time: 0, controls: { look: "right" } });
    expect(look.state.deform[0][11]).toBe(30);
    const clip = evaluatePose(rig, { time: 1, clips: [{ clip: "pop", start: 0, end: Infinity, speed: 1, loop: false, fadeIn: 0, fadeOut: 0, layer: 0, blend: "override", weight: 1 }] });
    expect(clip.state.deform[0][14]).toBe(10);
    expect(render(d, { "deformers.warp.points.5.x": 30 })).not.toBe(render(d));
  });

  it("reports bad deformers with a path", () => {
    const bad = (def: unknown) => validateToon({ ...doc([]), deformers: [def] });
    const r1 = bad({ ...LATTICE, parts: ["nope"] });
    expect(!r1.ok && r1.issues[0].message).toMatch(/unknown part "nope"/);
    const r2 = bad({ ...LATTICE, bind: { "99": "head" } });
    expect(!r2.ok && r2.issues[0].path).toMatch(/deformers\[0\]/);
    const r3 = bad({ id: "b", type: "bend", parts: ["head"], bone: "head", from: [0, 0], to: [0, 0] });
    expect(!r3.ok && r3.issues[0].message).toMatch(/from and to must differ/);
    const r4 = bad({ ...LATTICE, cols: 12 });
    expect(r4.ok).toBe(false);
  });
});

describe("drivers", () => {
  const withDrivers = (drivers: ToonDoc["drivers"], extra: Partial<ToonDoc> = {}) => compileRig(doc([LATTICE], { drivers, ...extra }));

  it("an elbow angle drives a corrective morph", () => {
    const rig = withDrivers([{ driver: "bones.fore.rotation", target: "parts.elbow.morph.flex", map: [[0, 0], [-120, 1, "linear"]] }]);
    const at = (rot: number) => evaluatePose(rig, { time: 0, tracks: tracks(rig, { "bones.fore.rotation": rot }) }).state.morph[2].flex;
    expect(at(0)).toBe(0);
    expect(at(-60)).toBeCloseTo(0.5, 6);
    expect(at(-200)).toBe(1); // held past the last key
  });

  it("a pose's morph weights are its own: written in one, they show in no other pose and on no other part", () => {
    const rig = withDrivers([{ driver: "bones.fore.rotation", target: "parts.elbow.morph.flex", map: [[0, 0], [-120, 1, "linear"]] }]);
    const flexed = evaluatePose(rig, { time: 0, tracks: tracks(rig, { "bones.fore.rotation": -120 }) }).state;
    const empty = createPoseState(rig);
    expect(flexed.morph.map((m) => Object.keys(m).length)).toEqual(rig.parts.map((_, i) => (i === 2 ? 1 : 0)));
    expect(empty.morph.every((m) => Object.keys(m).length === 0)).toBe(true);
    morphOf(empty, 0).flex = 1;
    expect(empty.morph[0]).toEqual({ flex: 1 });
    expect(empty.morph[1]).toEqual({});
    expect(createPoseState(rig).morph[0]).toEqual({});
  });

  it("a pose weight drives a deformer channel; drivers chain in order", () => {
    const rig = withDrivers(
      [
        { driver: "controls.look.right", target: "deformers.warp.points.5.x", map: [[0, 0], [1, 30, "linear"]] },
        { driver: "deformers.warp.points.5.x", target: "bones.head.rotation", map: [[0, 0], [30, 6, "linear"]] },
      ],
      { controls: { look: { type: "pose", poses: { right: {}, left: {} } } } },
    );
    const p = evaluatePose(rig, { time: 0, controls: { look: { right: 0.5 } } });
    expect(p.state.deform[0][11]).toBeCloseTo(15, 6);
    expect(p.state.brot[2]).toBeCloseTo(3, 6);
    // The world matrices follow the driven bone.
    expect(Math.atan2(p.world[2][1], p.world[2][0]) * (180 / Math.PI)).toBeCloseTo(-90 + 3, 4);
  });

  it("is idempotent (runs again after physics without adding twice)", () => {
    const rig = withDrivers([{ driver: "bones.fore.rotation", target: "bones.arm.y", map: [[0, 0], [-90, 9, "linear"]] }]);
    const pose = evaluatePose(rig, { time: 0, tracks: tracks(rig, { "bones.fore.rotation": -90 }) });
    const y = pose.state.by[3];
    applyDrivers(rig, pose);
    applyDrivers(rig, pose);
    expect(pose.state.by[3]).toBe(y);
    expect(y).toBeCloseTo(9, 6);
  });

  it("validates drivers", () => {
    const bad = (driver: unknown) => validateToon({ ...doc([LATTICE]), drivers: [driver] });
    const r1 = bad({ driver: "bones.nope.rotation", target: "parts.elbow.morph.flex", map: [[0, 0]] });
    expect(!r1.ok && r1.issues[0].path).toBe("drivers[0].driver");
    const r2 = bad({ driver: "bones.fore.rotation", target: "controls.x", map: [[0, 0]] });
    expect(r2.ok).toBe(false);
    const r3 = bad({ driver: "bones.fore.rotation", target: "parts.head.opacity", map: [[0, 0]] });
    expect(!r3.ok && r3.issues[0].message).toMatch(/cannot be driven/);
    const r4 = bad({ driver: "controls.look.up", target: "deformers.warp.mix", map: [[0, 0]] });
    expect(!r4.ok && r4.issues[0].message).toMatch(/unknown control "look"/);
  });
});

describe("deformers: the example character", () => {
  const pom = JSON.parse(readFileSync(join(__dirname, "../../../examples/characters/pom.toon.json"), "utf8")) as ToonDoc;
  const rig = compileRig(pom);
  const clip = (name: string) => ({ clip: name, start: 0, end: Infinity, speed: 1, loop: true, fadeIn: 0, fadeOut: 0, layer: 0, blend: "override" as const, weight: 1 });
  const frame = (t: number) => {
    const pose = evaluatePose(rig, { time: t, clips: [clip("hop"), clip("wag")], controls: { look: { right: 0.7 } } });
    return renderCharacter(rig, pose).map(nodeToString).join("");
  };

  it("validates", () => {
    expect(validateToon(pom).ok).toBe(true);
  });

  it("is deterministic and order independent", () => {
    const times = [0.1, 0.35, 0.6, 0.9];
    const forward = times.map(frame);
    const backward = [...times].reverse().map(frame).reverse();
    expect(backward).toEqual(forward);
    expect(new Set(forward).size).toBe(times.length);
  });

  it("deforms a whole character in a few milliseconds", () => {
    for (let i = 0; i < 5; i++) frame(i * 0.07); // warm the template caches
    const n = 40;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) frame(0.05 + i * 0.013);
    const per = (performance.now() - t0) / n;
    // Pose + render + every deformer (lattice, squash, bends, bulges, curve) on all ten parts.
    expect(per).toBeLessThan(15);
  });
});
