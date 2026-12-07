import { describe, expect, it } from "vitest";
import { compileRig, evaluatePose, makeTrack, resolveChannel, validateToon } from "@anime-studio/core";
import { type CartoonLook, cartoonAnatomy, cast, checkAnatomy, ellipsoid, fieldPath, fluid, gridFor, mouthInside, onSurface, cartoonCharacter, cartoonInfo, sphere } from "../src";

const kid: CartoonLook = {
  name: "kid", build: "kid", skin: "#f6d3b5", hair: "ponytail", hairColor: "#5a3a22", accent: "#ff4fa0",
  top: "shirt", topColor: "#ffffff", pattern: "pinstripes", pocketItem: { color: "#ffffff" }, earItem: "cigarette",
  bottom: "bermuda", bottomColor: "#3a62b0", shoes: "sneakers", glasses: "sun", hat: "capBack", tie: "#a8202f",
};

describe("volumes", () => {
  it("draws a volume from any angle as a closed outline", () => {
    const ball = sphere([0, -50, 0], 40);
    for (const theta of [0, 0.6, Math.PI]) {
      const g = gridFor([{ x: [-45, 45], y: [-95, -5], z: [-45, 45] }], theta, 2);
      const c = cast(ball, g, theta);
      const d = fieldPath(c.val, g);
      expect(d.startsWith("M")).toBe(true);
      expect(d.trim().endsWith("Z")).toBe(true);
      // The outline stays on the sphere's silhouette.
      const xs = [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
      expect(Math.max(...xs)).toBeLessThan(43);
      expect(Math.max(...xs)).toBeGreaterThan(36);
    }
  });
  it("projects points drawn on a surface: a turned face moves its features towards the turn", () => {
    const head = ellipsoid([0, 0, 0], [50, 60, 50]);
    const front = onSurface(head, 0).point(20, 0), turned = onSurface(head, 0.6).point(20, 0);
    expect(front[0]).toBeCloseTo(20, 0);
    expect(turned[0]).toBeGreaterThan(front[0]);
    expect(onSurface(head, Math.PI).visible(20, 0)).toBe(false);
  });
});

describe("sitcom characters", () => {
  const doc = cartoonCharacter(kid, { style: "painted" });
  it("build valid rigs with every drawn angle as a view, in turning order", () => {
    const v = validateToon(doc);
    expect(v.ok).toBe(true);
    const meta = doc.meta as { views: { order: string[] } };
    expect(meta.views.order).toEqual(["front", "half", "q24", "profile", "q50", "q64", "q77", "side", "q112", "away", "q158", "back"]);
    const poses = (doc.controls as Record<string, { poses: Record<string, unknown> }>).view.poses;
    expect(Object.keys(poses).length).toBe(12);
    // A 2.5D rig: every view's yaw, the limbs posed in 3D.
    const r3 = doc.rig3d as { views: Record<string, number>; bones: Record<string, unknown> };
    expect(r3.views.side).toBe(90);
    expect(Object.keys(r3.bones)).toContain("legF2");
    // A ponytail on a spring, follow-through on the forearms.
    const physics = doc.physics as { type: string; bones?: string[] }[];
    expect(physics.some((p) => p.bones?.includes("tail"))).toBe(true);
    expect(physics.some((p) => p.bones?.includes("armF2"))).toBe(true);
  });
  it("evaluates in every view and measures for the director", () => {
    const rig = compileRig(doc);
    for (const view of ["front", "half", "profile", "side", "away", "back"]) expect(() => evaluatePose(rig, { controls: { view } } as never)).not.toThrow();
    const info = cartoonInfo(doc, kid);
    expect(info.height).toBeGreaterThan(380);
    expect(info.legLength!.F).toBeGreaterThan(150);
  });
  it("poses in 3D: a seated pose reads from every angle, the legs are a solid", () => {
    const lady = cartoonCharacter({ ...kid, name: "lady", bottom: "skirt" }, { style: "painted", pitch: 18 });
    const rig = compileRig(lady);
    const seated = (view: string) => {
      const tr = (ch: string, v: unknown) => ({ channel: ch, ref: resolveChannel(rig, ch), track: makeTrack([{ t: 0, v: v as never }]) });
      return evaluatePose(rig, { time: 0, tracks: [tr("controls.view", view), tr("bones.legF1.rotation", -90), tr("bones.legF2.rotation", 90), tr("ik.footF.mix", 0)] } as never);
    };
    const knee = (view: string) => {
      const p = seated(view), w = p.world[rig.boneIndex.get("legF2")!];
      return [w[4], w[5]];
    };
    // In profile the thigh is level (the knee forward of the hip, at its height); from the front it
    // points at the camera: the knee is right below the hip, a short way down.
    const hip = (view: string) => { const w = seated(view).world[rig.boneIndex.get("legF1")!]; return [w[4], w[5]]; };
    expect(knee("side")[0] - hip("side")[0]).toBeGreaterThan(60);
    expect(Math.abs(knee("front")[0] - hip("front")[0])).toBeLessThan(15);
    expect(knee("front")[1] - hip("front")[1]).toBeLessThan(60);
    // The legs are a solid drawn over the torso (where they are nearer than it: an occluder), the
    // skirt one of its bodies.
    const order = (seated("front").drawOrder ?? rig.drawOrder).map((p) => p.id);
    expect(order.indexOf("legs")).toBeGreaterThan(order.indexOf("torsoF"));
    const legs = (lady.parts as { id: string; type: string; bodies: { fill?: string }[] }[]).find((p) => p.id === "legs")!;
    expect(legs.type).toBe("solid");
    expect(legs.bodies[0].fill).toBeUndefined();
    expect(legs.bodies.some((b) => b.fill === "palette(bottom)")).toBe(true);
    expect((lady.anchors as Record<string, { turn?: number }>).hand.turn).toBe(1);
    // Shoes are volumes on 3D feet (level: turning with the body, not the shin).
    expect((lady.rig3d as { bones: Record<string, unknown> }).bones.footF).toBeDefined();
    const w = (v: string, b: string) => seated(v).world[rig.boneIndex.get(b)!];
    expect(Math.abs(Math.atan2(w("side", "footF")[1], w("side", "footF")[0]))).toBeLessThan(0.3);
  });
  it("gives every colour a shadow tone and a line tone", () => {
    const p = doc.palette as Record<string, string>;
    for (const k of ["skin", "top", "hair", "stripe"]) {
      expect(p[`${k}Shade`]).toMatch(/^#[0-9a-f]{6}$/);
      expect(p[`${k}Line`]).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe("anatomy", () => {
  it("every build, nose and jaw makes an anatomy that keeps the rules", () => {
    for (const build of ["child", "kid", "teen", "woman", "man", "big", "elder"] as const)
      for (const nose of ["button", "round", "long", "wide"] as const)
        for (const jaw of ["round", "square", "pointy", "chubby"] as const)
          for (const limbs of ["thin", "normal", "thick"] as const) {
            const errors = checkAnatomy(cartoonAnatomy({ ...kid, build, nose, jaw, limbs })).filter((i) => i.severity === "error");
            expect(errors, `${build} ${nose} ${jaw} ${limbs}`).toEqual([]);
          }
  });
  it("the mouth never touches the nose, in any expression, from any angle", { timeout: 120000 }, () => {
    for (const look of [kid, { ...kid, build: "woman", female: true, lipstick: "#c2334a", nose: "round" }, { ...kid, build: "man", nose: "long", moustache: true }, { ...kid, build: "elder", nose: "wide", jaw: "square" }] as CartoonLook[]) {
      const issues = (cartoonCharacter(look, { style: "painted" }).meta as { anatomyIssues: { rule: string; message: string }[] }).anatomyIssues;
      expect(issues.filter((i) => i.rule === "mouth-nose-view").map((i) => i.message), look.build).toEqual([]);
    }
  });
  it("travels with the character, can be edited, and is checked", () => {
    const a = cartoonAnatomy(kid);
    expect((cartoonCharacter(kid, { style: "painted" }).meta as { anatomy: unknown }).anatomy).toEqual(a);
    // A mouth moved onto the nose is refused, with the rule that says why.
    const bad = { ...a, face: { ...a.face, mouthY: 0.45 } };
    expect(checkAnatomy(bad).map((i) => i.rule)).toContain("mouth-nose");
    expect(() => cartoonCharacter(kid, { style: "painted", anatomy: bad })).toThrow(/mouth-nose/);
    // Longer legs: a taller rig.
    const tall = { ...a, body: { ...a.body, hip: a.body.hip * 1.2 } };
    expect(cartoonInfo(cartoonCharacter(kid, { style: "painted", anatomy: tall }), kid, { anatomy: tall }).height).toBeGreaterThan(cartoonInfo(cartoonCharacter(kid, { style: "painted" }), kid).height + 20);
  });
});

describe("hand-drawn timing", () => {
  it("adds anticipation and overshoot to big gesture moves, never to loops", () => {
    const clips = fluid({
      wave: { duration: 1, tracks: { "bones.armF1.rotation": [[0, 0], [0.4, -120], [1, -120]] } },
      walk: { duration: 1, loop: true, tracks: { "bones.armF1.rotation": [[0, 0], [0.5, -60], [1, 0]] } },
    });
    const k = clips.wave.tracks["bones.armF1.rotation"] as number[][];
    expect(k.length).toBe(5);
    expect(k[1][1]).toBeGreaterThan(0); // the other way first
    expect(k[2][1]).toBeLessThan(-120); // past the pose
    expect(k[3][1]).toBe(-120); // settles
    expect(clips.walk.tracks["bones.armF1.rotation"]).toHaveLength(3);
  });
  it("mouth insides morph with the mouth and hide when it is closed", () => {
    const m = mouthInside([0, 0], [40, 0]);
    expect(Object.keys(m.teeth.shapes)).toContain("D");
    expect(m.teeth.base).toMatch(/^M(\S+ \S+) Q\1 \1 Q\1 \1 Z$/);
  });
});

describe("flat style", () => {
  const look: CartoonLook = { name: "flat", build: "kid", skin: "#f6d3b5", hair: "bowl", hairColor: "#5a3a22", top: "tee", topColor: "#2d8f4e", bottom: "shorts", bottomColor: "#3a62b0", shoes: "sneakers" } as CartoonLook;
  const flat = cartoonCharacter(look, { style: "flat" } as never) as unknown as { palette: Record<string, string>; art: Record<string, string>; parts: { id: string; type: string; default?: string; bodies?: { fill?: string; shade?: string; strokeWidth: number; shapes: { r?: [number, number] }[] }[] }[] };
  const painted = cartoonCharacter(look, { style: "painted" }) as unknown as typeof flat;
  it("inks every line in one ink and one weight, with no cel shadow", () => {
    expect(new Set(Object.entries(flat.palette).filter(([k]) => k.endsWith("Line") || k === "ink").map(([, v]) => v))).toEqual(new Set(["#1b1b1b"]));
    const widths = new Set<string>();
    for (const a of Object.values(flat.art)) for (const m of a.matchAll(/stroke-width="([\d.]+)"/g)) widths.add(m[1]);
    expect(widths).toEqual(new Set(["2.4"]));
    expect(Object.values(flat.art).join("")).not.toMatch(/palette\(\w+Shade\)/);
    expect(Object.values(painted.art).join("")).toMatch(/palette\(\w+Shade\)/);
    for (const p of flat.parts) if (p.bodies) for (const b of p.bodies) { expect(b.shade).toBeUndefined(); if (b.strokeWidth) expect(b.strokeWidth).toBe(2.4); }
  });
  it("draws tube arms (one width, the sleeve flush) and open hands at rest", () => {
    const arms = flat.parts.find((p) => p.id === "arms")!.bodies!;
    const radii = arms.filter((b) => b.fill && b.shapes.every((s) => s.r)).flatMap((b) => b.shapes.flatMap((s) => s.r!));
    expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(1);
    const tapered = painted.parts.find((p) => p.id === "arms")!.bodies!.filter((b) => b.fill).flatMap((b) => b.shapes.flatMap((s) => s.r ?? []));
    expect(Math.max(...tapered) - Math.min(...tapered)).toBeGreaterThan(4);
    for (const id of ["handF", "handB"]) expect(flat.parts.find((p) => p.id === id)!.default).toBe("open");
    expect(painted.parts.find((p) => p.id === "handF")!.default).toBe("fist");
  });
});

describe("flat style design", () => {
  const look: CartoonLook = { name: "flatkid", build: "kid", skin: "#f6d3b5", hair: "bowl", hairColor: "#5a3a22", top: "tee", topColor: "#2d8f4e", bottom: "shorts", bottomColor: "#3a62b0", shoes: "sneakers" } as CartoonLook;
  type Doc = { meta: { anatomy: ReturnType<typeof cartoonAnatomy> }; art: Record<string, string>; rig3d: { bones: Record<string, { from: [number, number, number]; to: [number, number, number] }> } };
  const flat = cartoonCharacter(look, { style: "flat" } as never) as unknown as Doc;
  const plain = cartoonCharacter(look, { style: "painted" }) as unknown as Doc;
  it("wide eyes closer together with dot pupils and no glint; a bigger head on a thinner neck", () => {
    const f = flat.meta.anatomy.face, p = plain.meta.anatomy.face;
    expect(f.eye[0]).toBeGreaterThan(p.eye[0] * 1.2);
    expect(f.eyeX - f.eye[0]).toBeLessThan(p.eyeX - p.eye[0]);
    expect(f.eyeX - f.eye[0]).toBeGreaterThanOrEqual(0.04);
    expect(f.pupil).toBeLessThan(p.pupil * 0.7);
    expect(flat.meta.anatomy.body.head).toBeCloseTo(plain.meta.anatomy.body.head * 1.12, 1);
    // The glint is a white circle inside the pupil art.
    expect(plain.art.pupils).toMatch(/fill="#fff"/);
    expect(flat.art.pupils).not.toMatch(/fill="#fff"/);
    expect(checkAnatomy(flat.meta.anatomy).filter((i) => i.severity === "error")).toEqual([]);
  });
  it("slouches: elbows back and hands forward of the upright rest", () => {
    const b = (d: Doc, id: string) => d.rig3d.bones[id];
    expect(b(flat, "armF2").from[2]).toBeLessThan(b(plain, "armF2").from[2] - 4);
    expect(b(flat, "armF2").to[2]).toBeGreaterThan(b(plain, "armF2").to[2] + 6);
  });
});

describe("modern style: hands by view, hats on hair", () => {
  const look = { name: "T", build: "man", skin: "#e9b48f", hair: "sidePart", hairColor: "#333333", top: "tee", topColor: "#3b4a6b", bottom: "pants", bottomColor: "#2a2f3a", shoes: "sneakers", shoeColor: "#ffffff" } as const;
  it("draws the far hand mirrored from the front and the near hand from behind (thumbs towards the body)", () => {
    const d = cartoonCharacter({ ...look }) as unknown as { parts: { id: string; alt?: { when: { part: string; variant: string[] }; variants: Record<string, string> }[] }[]; art: Record<string, string> };
    const alt = (id: string) => d.parts.find((p) => p.id === id)!.alt![0];
    expect(alt("handB").when).toEqual({ part: "view", variant: ["front", "half", "q24"] });
    expect(alt("handF").when).toEqual({ part: "view", variant: ["q158", "back"] });
    // (A holding hand keeps its grip's drawing.)
    expect(Object.keys(alt("handB").variants).sort()).toEqual(["fist", "open", "point"]);
    expect(d.art.handB_openM).toContain("scale(1 -1)");
    expect(d.art.handB_open).not.toContain("scale(1 -1)");
    compileRig(d as never);
  });
  it("keeps the painted style's hands as they were (no mirrored drawings)", () => {
    const d = cartoonCharacter({ ...look }, { style: "painted" }) as unknown as { parts: { id: string; alt?: unknown }[]; art: Record<string, string> };
    expect(d.parts.find((p) => p.id === "handB")!.alt).toBeUndefined();
    expect(d.art.handB_openM).toBeUndefined();
  });
});

describe("noseColor", () => {
  it("paints the whole nose one colour", async () => {
    const { cartoonCharacter } = await import("../src");
    const base = { name: "Bobo", build: "man", skin: "#f6e6da", hair: "afro", hairColor: "#e3402f", nose: "round", top: "shirt", topColor: "#f2c230", bottom: "pants", bottomColor: "#3f7fd8", shoes: "sneakers" } as const;
    const clown = cartoonCharacter({ ...base, noseColor: "#e0262a" });
    expect(clown.palette).toMatchObject({ noseTint: "#e0262a" });
    expect(JSON.stringify(clown.art)).toContain("palette(noseTint)");
    const plain = cartoonCharacter(base);
    expect(plain.palette).not.toHaveProperty("noseTint");
    expect(JSON.stringify(plain.art)).not.toContain("noseTint");
  });
});
