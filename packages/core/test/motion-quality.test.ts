import { beforeAll, describe, expect, it } from "vitest";
import { type SceneDoc, type ToonDoc, actorPlacement, actorPose, apply, checkScene, compileScene, getEasing, springEasing } from "../src";
import { cartoonDocs } from "./face-clearance.helpers";

let kid: ToonDoc;
beforeAll(async () => {
  kid = (await cartoonDocs()).kid;
}, 60_000);

function scene(script: unknown[], actor: Record<string, unknown> = {}): SceneDoc {
  return {
    format: "toon-scene",
    version: 1,
    width: 1920,
    height: 1080,
    fps: 30,
    duration: 3,
    characters: { kid: "kid.toon.json" },
    actors: [{ id: "ana", character: "kid", x: 900, y: 900, ...actor }],
    script: [{ at: 0, actor: "ana", action: "play", clip: "idle", loop: true }, ...script],
  } as SceneDoc;
}


describe("foot locking", () => {
  // A sneak cycle played in place while the actor is moved along: its stance and the travel disagree.
  const sneak = (footLock?: boolean) => ({
    ...scene(
      [
        { at: 0.2, actor: "ana", action: "play", clip: "sneak", loop: true, duration: 3.5 },
        { at: 0.2, actor: "ana", action: "set", channel: "x", value: 1200, duration: 3.5, ease: "linear" },
      ],
      footLock === undefined ? {} : { footLock },
    ),
    duration: 4,
  }) as SceneDoc;
  const slid = (doc: SceneDoc) => checkScene(compileScene(doc, { characters: { kid } }), { lints: false }).issues.filter((i) => i.code === "foot-slide").reduce((a, i) => a + (i.measured ?? 0), 0);

  it("holds planted feet where they were put down: most of the slide is gone", () => {
    const off = slid(sneak(false)), on = slid(sneak());
    expect(off).toBeGreaterThan(0.1);
    expect(on).toBeLessThan(off * 0.85);
  });

  it("lets a foot go no further than the leg reaches: a long skate still slides, the foot on the floor", () => {
    const doc = scene([{ at: 0.5, actor: "ana", action: "set", channel: "x", value: 1400, duration: 1, ease: "linear" }]);
    const r = checkScene(compileScene(doc, { characters: { kid } }));
    expect(r.issues.some((i) => i.code === "foot-slide")).toBe(true);
  });

  it("is deterministic whatever frame is asked first", () => {
    const at = (order: number[]) => {
      const sc = compileScene(sneak(), { characters: { kid } });
      const got = new Map<number, string>();
      for (const t of order) got.set(t, JSON.stringify(actorPose(sc, sc.actors[0], t).world[sc.actors[0].rig.ik[0].bones[1]]));
      return [...got.entries()].sort((x, y) => x[0] - y[0]).map((e) => e[1]);
    };
    expect(at([0.4, 1.9, 2.6])).toEqual(at([2.6, 0.4, 1.9]));
  });
});

describe("dead blending: a fading clip carries on and stops, it is not played on", () => {
  it("holds a fading gesture near where its fade started", () => {
    const sc = compileScene(scene([{ at: 0.2, actor: "ana", action: "play", clip: "wave", duration: 1.2, fadeOut: 0.4 }]), { characters: { kid } });
    const a = sc.actors[0];
    const ch = a.rig.ik.find((k) => k.id === "handF")!;
    const tip = (t: number) => {
      const p = actorPose(sc, a, t);
      const last = ch.bones[ch.bones.length - 1];
      return apply(p.world[last], [a.rig.bones[last].length, 0]);
    };
    // The fade starts at 1.0 s; with the weight falling the hand goes towards the idle pose in one
    // way — it does not swing back up as the wave would have.
    const ys = [1.0, 1.1, 1.2, 1.3, 1.4].map((t) => tip(t)[1]);
    const steps = ys.slice(1).map((y, i) => y - ys[i]);
    expect(steps.every((d) => d >= -0.5) || steps.every((d) => d <= 0.5)).toBe(true);
  });
});

describe("spring easing", () => {
  it("lands on its value at both ends", () => {
    for (const [d, r] of [[0.5, 0], [1, 0], [2, 0], [0.4, -2], [0.6, 2]]) {
      const f = springEasing(d, r);
      expect(f(0)).toBe(0);
      expect(f(1)).toBe(1);
      expect(Math.abs(f(0.999) - 1)).toBeLessThan(0.02);
    }
  });

  it("overshoots under damping 1, not at 1 or above", () => {
    const peak = (f: (u: number) => number) => Math.max(...Array.from({ length: 201 }, (_, i) => f(i / 200)));
    expect(peak(springEasing(0.5))).toBeGreaterThan(1.1);
    expect(peak(springEasing(1))).toBeLessThanOrEqual(1 + 1e-9);
    expect(peak(springEasing(2))).toBeLessThanOrEqual(1 + 1e-9);
  });

  it("anticipates with a negative response", () => {
    const low = (f: (u: number) => number) => Math.min(...Array.from({ length: 201 }, (_, i) => f(i / 200)));
    expect(low(springEasing(0.5, -2))).toBeLessThan(-0.2);
    expect(low(springEasing(0.5, 0))).toBeGreaterThanOrEqual(0);
  });

  it("is an ease of keys and actions", () => {
    expect(getEasing({ spring: { damping: 0.5 } })(0.4)).toBeCloseTo(springEasing(0.5)(0.4), 9);
    const doc = scene([{ at: 0.5, actor: "ana", action: "set", channel: "x", value: 1100, duration: 1, ease: { spring: { damping: 0.4 } } }]);
    const sc = compileScene(doc, { characters: { kid } });
    const xs = [0.9, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5].map((t) => actorPlacement(sc.actors[0], t)[4]);
    expect(Math.max(...xs)).toBeGreaterThan(1110); // past 1100, then back
    expect(xs[6]).toBeCloseTo(1100, 3);
  });
});

describe("walk-backward", () => {
  it("flags turning round against a walk", () => {
    const doc = { ...scene([{ at: 0.2, actor: "ana", action: "walkTo", x: 1500 }, { at: 0.8, actor: "ana", action: "face", direction: "left" }]), duration: 4 } as SceneDoc;
    const r = checkScene(compileScene(doc, { characters: { kid } }), { every: 2 });
    const w = r.issues.find((i) => i.code === "walk-backward");
    expect(w).toBeDefined();
    expect(w!.path).toBe("script[2]");
  });
});
