import { type ClipInstance, type EvaluatedPose, type Rig, type V3, compileRig, evaluatePose, frameToSVG, reach3d, renderCharacter, rig3dPoint, rig3dPose, viewPoint } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { type CartoonLook } from "../src";
import { cartoonCharacter } from "./built";

// An arm lies on the body, never in it (the body clearance), for the heavy builds whose bellies the
// clips' hands were made without; it comes out of the shoulder with no line across; and a phone call
// has its hand at the ear and its elbow down.

const base = { skin: "#d2986d", hair: "buzz", hairColor: "#333333", bottom: "pants", bottomColor: "#5b4a86", shoes: "sneakers" } as const;
const LOOKS: Record<string, CartoonLook> = {
  big: { ...base, name: "Big", build: "big", heavy: 1, top: "tank", topColor: "#eeeeee" } as CartoonLook,
  heavy: { ...base, name: "Eva", build: "woman", female: true, heavy: 0.8, top: "tee", topColor: "#7cc4a0" } as CartoonLook,
  man: { ...base, name: "Man", build: "man", top: "tank", topColor: "#eeeeee" } as CartoonLook,
};
const mtv = (R: number[], v: V3): V3 => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
const mv = (R: number[], v: V3): V3 => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const play = (clip: string, dur: number, loop: boolean): ClipInstance => ({ clip, start: 0, end: dur + 1, speed: 1, loop, fadeIn: 0, fadeOut: 0, layer: 0, blend: "override", weight: 1 });

/** How deep the arms' middle line is in the torso as drawn: the least normalised distance (1: on its surface) from the elbow to the wrist. */
function depth(rig: Rig, pose: EvaluatedPose): number {
  const r3 = rig.rig3d!, f = pose.frame3d!;
  let q = Infinity;
  for (const cl of r3.clear) {
    const ib = r3.byIndex.get(cl.lower)!, E = f.pos[ib], H = add(E, mv(f.rot[ib], sub(r3.bones[ib].to, r3.bones[ib].from)));
    for (const k of r3.torso) {
      const j = r3.byIndex.get(k.bone)!, c = add(f.pos[j], mv(f.rot[j], k.at));
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const l = mtv(f.rot[j], sub(lerp(E, H, t), c));
        q = Math.min(q, Math.hypot(l[0] / k.radii[0], l[1] / k.radii[1], l[2] / k.radii[2]));
      }
    }
  }
  return q;
}

/** How far a clip's hands go into the shoulders as drawn: the least distance of the forearm's outer half from their surface (rig units, negative: inside). */
function offShoulders(rig: Rig, pose: EvaluatedPose): number {
  const r3 = rig.rig3d!, f = pose.frame3d!;
  let d = Infinity;
  for (const cl of r3.clear) {
    const ib = r3.byIndex.get(cl.lower)!, E = f.pos[ib], H = add(E, mv(f.rot[ib], sub(r3.bones[ib].to, r3.bones[ib].from)));
    for (const k of r3.shoulders) {
      const j = r3.byIndex.get(k.bone)!, a = add(f.pos[j], mv(f.rot[j], k.from)), ab = sub(add(f.pos[j], mv(f.rot[j], k.to)), a), l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
      for (const t of [0.5, 0.75, 1]) {
        const p = lerp(E, H, t), v = sub(p, a), u = Math.min(1, Math.max(0, (v[0] * ab[0] + v[1] * ab[1] + v[2] * ab[2]) / l2));
        d = Math.min(d, Math.hypot(v[0] - ab[0] * u, v[1] - ab[1] * u, v[2] - ab[2] * u) - k.r);
      }
    }
  }
  return d;
}

describe("arms and the body", () => {
  for (const style of ["cartoon", "modern"] as const)
    for (const [name, look] of Object.entries(LOOKS))
      it(`${name} (${style}): no clip puts an elbow, a forearm or a hand into the torso`, () => {
        const rig = compileRig(cartoonCharacter(look, { style }) as never), bad: string[] = [];
        for (const [clip, c] of Object.entries(rig.clips)) {
          const dur = c.duration || 1;
          for (let i = 0; i < 8; i++) {
            const t = (i / 8) * dur, q = depth(rig, evaluatePose(rig, { time: t, clips: [play(clip, dur, !!c.loop)], controls: { view: "half" } }));
            if (q < 0.98) bad.push(`${clip} t=${t.toFixed(2)} q=${q.toFixed(2)}`);
          }
        }
        expect(bad).toEqual([]);
      }, 60_000);

  // Thick shoulders (an anime look's slope up to the neck): a hand at the ear was inside them, drawn
  // behind the body from three quarters on and in bits on its shirt from behind.
  for (const [name, style] of [["big", "anime"], ["man", "anime"], ["big", "cartoon"], ["big", "painted"]] as const)
    it(`${name} (${style}): no clip puts a hand into the shoulders; at the ear it is in front of the body`, () => {
      const rig = compileRig(cartoonCharacter({ ...LOOKS[name], top: "tee" } as CartoonLook, { style }) as never), bad: string[] = [];
      expect(rig.rig3d!.shoulders.length).toBe(style === "anime" ? 3 : 1);
      for (const [clip, c] of Object.entries(rig.clips)) {
        const dur = c.duration || 1;
        for (let i = 0; i < 8; i++) {
          const t = (i / 8) * dur, d = offShoulders(rig, evaluatePose(rig, { time: t, clips: [play(clip, dur, !!c.loop)], controls: { view: "half" } }));
          if (d < 0) bad.push(`${clip} t=${t.toFixed(2)} ${d.toFixed(1)}`);
        }
      }
      expect(bad).toEqual([]);
      const d = rig.clips.phone.duration;
      for (const view of ["front", "half", "q24", "profile", "q50", "q64", "q77", "side"]) for (const u of [0.15, 0.5, 0.85]) {
        const order = evaluatePose(rig, { time: u * d, clips: [play("phone", d, true)], controls: { view } }).drawOrder!.map((p) => p.id);
        expect(order.indexOf("handF"), `${view} ${u}`).toBeGreaterThan(Math.max(...order.map((id, i) => (/^torso/.test(id) ? i : -1))));
      }
    }, 60_000);

  it("a call: the hand by the ear, the elbow under it and in front of the shoulder, closed", () => {
    for (const [name, look] of Object.entries(LOOKS)) {
      const doc = cartoonCharacter(look) as never as Parameters<typeof rig3dPose>[0] & { clips: Record<string, { tracks: Record<string, [number, number | string][]> }> };
      const tr = doc.clips.phone.tracks, at = (k: string) => tr[k]?.[0][1] as number | undefined;
      const pose = rig3dPose(doc, Object.fromEntries(["armF1", "armF2"].map((b) => [b, { rotation: at(`bones.${b}.rotation`) ?? 0, spread: at(`bones.${b}.spread`) ?? 0, turn: at(`bones.${b}.turn`) ?? 0 }])));
      const ear = rig3dPoint(doc, {}, "ear")!, hand = pose.armF2.to, elbow = pose.armF2.from, shoulder = pose.armF1.from, len = Math.hypot(...sub(elbow, shoulder));
      expect(Math.hypot(...sub(hand, ear)), `${name}: hand to ear`).toBeLessThan(len);
      expect(elbow[1] - hand[1], `${name}: elbow below the hand`).toBeGreaterThan(len * 0.3);
      expect(elbow[1] - shoulder[1], `${name}: elbow below the shoulder`).toBeGreaterThan(0);
      expect(elbow[2], `${name}: elbow in front`).toBeGreaterThan(shoulder[2]);
      expect(at("parts.handF.variant")).toBe("grip");
      expect(Math.abs(at("bones.handF.rotation")!)).toBeLessThan(45);
    }
  });

  it("reach3d lands on its target whichever way the elbow bends, and near the pose before", () => {
    const doc = cartoonCharacter(LOOKS.big) as never as Parameters<typeof reach3d>[0];
    const S = rig3dPose(doc, {}).armF1.from;
    for (const target of [[-20, -45, 15], [-30, -20, 40], [-60, 20, 110], [-90, 60, 10]].map((d) => add(S, d as V3)))
      for (const pole of [[-0.4, 1, 1], [-1, 1, 0.3], [-0.5, 1, 0.6], [-1, 0.2, 0]] as V3[]) {
        const alone = reach3d(doc, "armF1", "armF2", target, {}, pole), near = reach3d(doc, "armF1", "armF2", target, {}, pole, { armF1: { rotation: 0, spread: 0, turn: 0 }, armF2: { rotation: 0, turn: 0 } });
        for (const v of [alone, near]) expect(Math.hypot(...sub(rig3dPose(doc, v).armF2.to, target)), `${target} ${pole}`).toBeLessThan(0.2);
        const turned = (v: typeof near) => Math.hypot(v.armF1.rotation!, v.armF1.spread!, 2 * v.armF1.turn!, v.armF2.rotation!, v.armF2.turn!);
        expect(turned(near)).toBeLessThanOrEqual(turned(alone) + 0.05);
      }
  });

  // A hand held on a point of the picture (a `reach`) was put at its shoulder's depth: sent to the other
  // side of the body its arm went through it, the forearm coming out beyond.
  const held = (rig: Rig, view: string, chain: string, point: [number, number]) => evaluatePose(rig, { time: 0, controls: { view }, ikTarget: { [chain]: { point, weight: 1 } } });
  const tip = (rig: Rig, pose: EvaluatedPose, chain: string) => pose.frame3d!.tipView.get(rig.ik.find((k) => k.id === chain)!.bones[1])!;
  const heights = (rig: Rig) => {
    const r3 = rig.rig3d!, y = (id: string, end: "from" | "to") => r3.bones[r3.byIndex.get(rig.boneIndex.get(id)!)!][end];
    const S = y("armB1", "from"), hip = y("body", "from")[1];
    return { x: Math.abs(S[0]), chest: S[1] + (hip - S[1]) * 0.3, belly: S[1] + (hip - S[1]) * 0.65 };
  };
  it.each(Object.entries(LOOKS))("%s: a hand sent to the other side of the body goes round its front, on its point", (_, look) => {
    const rig = compileRig(cartoonCharacter(look) as never), { x, chest, belly } = heights(rig);
    for (const view of ["front", "half"])
      for (const [chain, arm, side] of [["handF", "arms", 1], ["handB", "armsB", -1]] as const)
        for (const y of [chest, belly]) {
          const pose = held(rig, view, chain, [side * x * 0.5, y]), t = tip(rig, pose, chain), at = `${view} ${chain} ${y.toFixed(0)}`, o = pose.drawOrder?.map((p) => p.id);
          expect(depth(rig, pose), at).toBeGreaterThan(0.97);
          // (A short arm round a big belly falls short of it.)
          expect(Math.hypot(t[0] - side * x * 0.5, t[1] - y), at).toBeLessThan(x * 0.65);
          // (In front of the body's middle, and drawn there.)
          expect(t[2], at).toBeGreaterThan(rig.rig3d!.torso[0].radii[2]);
          if (o) expect(o.indexOf(arm), at).toBeGreaterThan(o.indexOf("body"));
          // Sent farther than the arm gets round the body, it falls short, still in front of it.
          expect(depth(rig, held(rig, view, chain, [side * x * 1.6, y])), `${at}, far`).toBeGreaterThan(0.95);
        }
  });
  it("a hand moved from one side of the body to the other goes round it without a jump", () => {
    for (const look of Object.values(LOOKS)) {
      const rig = compileRig(cartoonCharacter(look) as never), { x, belly } = heights(rig), n = 80, step = (x * 3) / n;
      for (const view of ["front", "half"])
        for (const [chain, side] of [["handF", 1], ["handB", -1]] as const) {
          const bone = rig.ik.find((k) => k.id === chain)!.bones[1];
          let last: number[] | undefined;
          for (let i = 0; i <= n; i++) {
            const pose = held(rig, view, chain, [side * (step * i - x * 1.5), belly]), t = tip(rig, pose, chain), p = [t[0], t[1], pose.world[bone][4], pose.world[bone][5]];
            if (last) expect(Math.max(Math.hypot(p[0] - last[0], p[1] - last[1]), Math.hypot(p[2] - last[2], p[3] - last[3])) / step, `${look.name} ${view} ${chain} ${i}`).toBeLessThan(10);
            last = p;
          }
        }
    }
  });
  it("turned three quarters, the far hand gets to a point behind the body: the arm goes behind it", () => {
    const rig = compileRig(cartoonCharacter(LOOKS.man) as never), { x, chest } = heights(rig), to: [number, number] = [-x * 1.4, chest];
    const pose = held(rig, "q50", "handB", to), t = tip(rig, pose, "handB");
    expect(Math.hypot(t[0] - to[0], t[1] - to[1])).toBeLessThan(x * 0.5);
    expect(depth(rig, pose)).toBeGreaterThan(0.97);
  });

  it("a far arm brought round in front of the body is drawn in front of it", () => {
    const rig = compileRig(cartoonCharacter(LOOKS.man) as never), order = (clip: string) => {
      const d = rig.clips[clip].duration, o = evaluatePose(rig, { time: d * 0.4, clips: [play(clip, d, true)], controls: { view: "front" } }).drawOrder!.map((p) => p.id);
      return o.indexOf("armsB") > o.indexOf("torsoF");
    };
    expect(order("laugh")).toBe(true);
  });

  it("from the side no line crosses the top of the shoulder the arm comes out of, also with the body leaning towards the viewer: the arm's two sides start at its joint", () => {
    type Path = { d?: string; key?: string; attrs?: { fill?: string } };
    // (Bare arms: a short sleeve pointing at the viewer has its hem there.)
    for (const [name, look] of Object.entries({ ...LOOKS, heavy: { ...LOOKS.heavy, top: "tank" } as CartoonLook })) {
      const doc = cartoonCharacter(look) as never as { parts: { id: string; bodies?: { joinAt?: { at: V3; r: number } }[] }[] }, rig = compileRig(doc as never), r3 = rig.rig3d!;
      const { at, r } = doc.parts.find((p) => p.id === "arms")!.bodies!.find((b) => b.joinAt)!.joinAt!, body = rig.boneIndex.get("body")!, i = r3.byIndex.get(body)!;
      const arm = r3.byIndex.get(rig.boneIndex.get("armF1")!)!;
      for (const [clip, times] of Object.entries({ idle: [0], walk: [0, 0.5], wave: [0.1, 0.4, 0.7], scared: [0.2] })) {
        for (const t of times) {
          const d = rig.clips[clip].duration, pose = evaluatePose(rig, { time: t * d, clips: [play(clip, d, true)], controls: { view: "side" } }), f = pose.frame3d!;
          // Where the shoulder is on the volume and on its drawing (the volume at rest, through the drawing's map).
          const [ax, ay] = viewPoint(add(f.pos[i], mv(f.rot[i], at)), f.yaw, f.pitch), [qx, qy] = viewPoint(add(f.pos[i], at), f.yaw, f.pitch), m = f.drawn?.get(i);
          const x = qx + f.off[0] - (m?.o[0] ?? 0), y = qy + f.off[1] - (m?.o[1] ?? 0);
          const a = [ax + f.off[0], ay + f.off[1]], b = m ? [m.o[0] + m.A[0] * x + m.A[2] * y, m.o[1] + m.A[1] * x + m.A[3] * y] : a;
          const nodes = (renderCharacter(rig, pose, "") as { key?: string; children?: Path[] }[]).find((n) => n.key === "arms")!.children!;
          // (The way down the arm, in the picture: past the joint its sides have their line.)
          const [ex, ey] = viewPoint(add(f.pos[arm], mv(f.rot[arm], sub(r3.bones[arm].to as V3, r3.bones[arm].from as V3))), f.yaw, f.pitch), down = [ex + f.off[0] - a[0], ey + f.off[1] - a[1]], dl = Math.hypot(down[0], down[1]);
          for (const n of nodes.filter((n) => n.attrs?.fill === "none"))
            for (const [, px, py] of n.d!.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=$| [A-Z]| ?C|Z)/g)) {
              const w = [b[0] - a[0], b[1] - a[1]], l = w[0] ** 2 + w[1] ** 2, k = l ? Math.min(1, Math.max(0, ((+px - a[0]) * w[0] + (+py - a[1]) * w[1]) / l)) : 0;
              // (To a cell and a half of the grid.)
              if (((+px - a[0]) * down[0] + (+py - a[1]) * down[1]) / dl < -3) expect(Math.hypot(+px - a[0] - w[0] * k, +py - a[1] - w[1] * k), `${name} ${clip} ${t}: a line at ${px},${py}`).toBeGreaterThan(r - 3);
            }
        }
      }
    }
  }, 60_000);

  it("the far shoulder is opened over the torso's line, in the arm's own colour — not on a sleeveless dress", () => {
    const part = (look: CartoonLook) => (cartoonCharacter(look) as never as { parts: { id: string; bodies?: { fill?: string }[] }[] }).parts;
    const fill = (look: CartoonLook) => part(look).find((p) => p.id === "shoulderB")?.bodies?.find((b) => b.fill)?.fill;
    expect(fill(LOOKS.man)).toBe("palette(skin)");
    expect(fill(LOOKS.heavy)).toBe("palette(top)");
    expect(fill({ ...LOOKS.heavy, top: "dress" } as CartoonLook)).toBeUndefined();
    // (After every angle's torso, before the head.)
    const ids = part(LOOKS.man).map((p) => p.id), at = ids.indexOf("shoulderB");
    for (const id of ids.filter((x) => /^torso/.test(x))) expect(ids.indexOf(id), id).toBeLessThan(at);
    expect(ids.indexOf("head")).toBeGreaterThan(at);
    const rig = compileRig(cartoonCharacter(LOOKS.man) as never);
    expect(frameToSVG({ width: 1, height: 1, nodes: renderCharacter(rig, evaluatePose(rig, { time: 0, clips: [], controls: { view: "half" } }), "a") } as never)).toContain("<path");
  });
});
