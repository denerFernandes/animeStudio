import { beforeAll, describe, expect, it } from "vitest";
import { type CompiledActor, type CompiledScene, type SceneDoc, type ToonDoc, actorPlacement, actorPose, apply, compileRig, compileScene, evaluatePose } from "../src";
import { limbChains } from "../src/scene/footLock";
import { cartoonDocs, tracksOf } from "./face-clearance.helpers";

// The body moving over planted feet, feet that step instead of sliding, and the parts that give way
// or follow: `sway` / `surge`, steps, walking backwards, limbs held under physics, spring `limit`,
// viseme `yield` and pose `take`.

let kid: ToonDoc;
let dog: ToonDoc;
beforeAll(async () => {
  kid = (await cartoonDocs()).kid;
  dog = (await import("../../kit/src")).animalCharacter({ name: "Rex", species: "dog", color: "#c98d4e" } as never);
}, 60_000);

const scene = (script: unknown[], actor: Record<string, unknown> = {}, duration = 4): SceneDoc =>
  ({
    format: "toon-scene", version: 1, width: 1920, height: 1080, fps: 30, duration,
    characters: { c: "c" }, actors: [{ id: "a", character: "c", x: 600, y: 900, ...actor }],
    script: [{ at: 0, actor: "a", action: "play", clip: "idle", loop: true, layer: -1 }, ...script],
  }) as unknown as SceneDoc;
/** Where a leg's foot is in the scene. */
const footAt = (sc: CompiledScene, a: CompiledActor, chain: string, t: number) => {
  const k = a.rig.ik.find((x) => x.id === chain)!, last = k.bones[k.bones.length - 1];
  const foot = a.rig.bones.find((b) => b.parent === last && b.length > 0);
  const p = actorPose(sc, a, t);
  return apply(actorPlacement(a, t), foot ? apply(p.world[foot.index], [0, 0]) : apply(p.world[last], [a.rig.bones[last].length, 0]));
};

describe("the hips moved over planted feet (`bones.hips.sway` / `.surge`)", () => {
  it("moves the body to the side and forwards, the feet staying where they are", () => {
    const rig = compileRig(kid), hips = rig.boneIndex.get("hips")!, foot = rig.boneIndex.get("footF")!;
    const at = (values: Record<string, number>, view: string) =>
      evaluatePose(rig, { time: 0, controls: { view }, tracks: tracksOf(rig, values) } as never);
    for (const [view, channel, by] of [["front", "bones.hips.sway", 12], ["side", "bones.hips.surge", 12]] as const) {
      const rest = at({}, view), moved = at({ [channel]: by }, view);
      expect(Math.abs(moved.world[hips][4] - rest.world[hips][4]), channel).toBeGreaterThan(by * 0.8);
      expect(Math.hypot(moved.world[foot][4] - rest.world[foot][4], moved.world[foot][5] - rest.world[foot][5]), channel).toBeLessThan(1);
    }
  });
});

describe("feet that step", () => {
  it("a walk come to a halt: the foot left behind lifts and comes down beside the other, not along the floor", () => {
    const sc = compileScene(scene([{ at: 0.3, actor: "a", action: "walkTo", x: 1000, duration: 1.7 }]), { characters: { c: kid } });
    const a = sc.actors[0];
    for (const chain of ["footF", "footB"]) {
      let worst = 0;
      for (let t = 2.05; t < 3; t += 1 / 60) {
        const p = footAt(sc, a, chain, t), q = footAt(sc, a, chain, t + 1 / 60), rest = footAt(sc, a, chain, 3.8);
        // On the floor (as low as it stands at rest) on both frames: it is not going anywhere.
        if (Math.min(p[1], q[1]) > rest[1] - 1) worst = Math.max(worst, Math.abs(q[0] - p[0]));
      }
      expect(worst, chain).toBeLessThan(2);
    }
  });

  it("a run seen at three quarters keeps the planted foot in place", () => {
    const sc = compileScene(scene([{ at: 0, actor: "a", action: "pose", control: "view", value: "profile", duration: 0 }, { at: 0, actor: "a", action: "walkTo", x: 1100, duration: 2, clip: "run" }]), { characters: { c: kid } });
    const a = sc.actors[0], locked = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4].map((t) => footAt(sc, a, "footF", t));
    const plain = compileScene(scene([{ at: 0, actor: "a", action: "pose", control: "view", value: "profile", duration: 0 }, { at: 0, actor: "a", action: "walkTo", x: 1100, duration: 2, clip: "run" }], { footLock: false }), { characters: { c: kid } });
    // The clip's own stance holds there: locking the foot has nothing to add while it is down.
    [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4].forEach((t, i) => {
      const q = footAt(plain, plain.actors[0], "footF", t);
      if (q[1] > 895 - 12) expect(Math.abs(q[0] - locked[i][0]), `t ${t}`).toBeLessThan(4);
    });
  });
});

describe("walking backwards", () => {
  it("turned against the way it walks, the steps run backwards", () => {
    const sc = compileScene(
      scene([{ at: 0.2, actor: "a", action: "walkTo", x: 1400, duration: 3 }, { at: 1.2, actor: "a", action: "face", direction: "left" }]),
      { characters: { c: kid } },
    );
    const walk = sc.actors[0].clips.find((c) => c.clip === "walk")!;
    expect(walk.backward?.length).toBe(1);
    expect(walk.backward![0][0]).toBeGreaterThanOrEqual(1.1);
    expect(walk.backward![0][1]).toBeGreaterThan(2.5);
    // A walk faced the way it goes has none.
    const plain = compileScene(scene([{ at: 0.2, actor: "a", action: "walkTo", x: 200, duration: 3 }]), { characters: { c: kid } });
    expect(plain.actors[0].clips.find((c) => c.clip === "walk")!.backward).toBeUndefined();
  });
});

describe("limbs held in place under physics", () => {
  it("a quadruped's front paws stay on the floor where they are while its body bounces on its springs", () => {
    const sc = compileScene(scene([{ at: 0.5, actor: "a", action: "walkTo", x: 1000, duration: 1.2 }]), { characters: { c: dog } });
    const a = sc.actors[0], legs = limbChains(a).legs.map((k) => k.id);
    expect(legs.length).toBe(4);
    for (const chain of legs) {
      const end = footAt(sc, a, chain, 3.8);
      for (let t = 2.6; t < 3.8; t += 0.1) expect(Math.abs(footAt(sc, a, chain, t)[0] - end[0]), `${chain} ${t.toFixed(1)}`).toBeLessThan(2);
    }
  });

  it("a spring's `limit` is the most its bone turns", () => {
    const swung = (limit?: number) => {
      const doc = {
        format: "toon", version: 1, name: "flag",
        skeleton: [{ id: "root" }, { id: "tail", parent: "root", x: 0, y: -100, rotation: 90, length: 60 }],
        parts: [{ id: "p", type: "rigid", bone: "tail", art: "<rect x='-4' y='-100' width='8' height='60'/>" }],
        physics: [{ type: "spring", bones: ["tail"], stiffness: 0.3, damping: 0.2, ...(limit === undefined ? {} : { limit }) }],
      } as unknown as ToonDoc;
      const s = { ...scene([{ at: 0.2, actor: "a", action: "set", channel: "x", value: 1500, duration: 0.3 }]), script: [{ at: 0.2, actor: "a", action: "set", channel: "x", value: 1500, duration: 0.3 }] } as unknown as SceneDoc;
      const sc = compileScene(s, { characters: { c: doc } }), a = sc.actors[0], i = a.rig.boneIndex.get("tail")!;
      let most = 0;
      for (let t = 0; t < 2; t += 1 / 30) {
        const w = actorPose(sc, a, t).world[i];
        most = Math.max(most, Math.abs((Math.atan2(w[1], w[0]) * 180) / Math.PI - 90));
      }
      return most;
    };
    expect(swung()).toBeGreaterThan(12);
    expect(swung(10)).toBeLessThan(10.01);
    expect(swung(10)).toBeGreaterThan(5);
  });
});

describe("a face that speaks and changes", () => {
  it("`yield`: an emotion's mouth gives way to the visemes", () => {
    const rig = compileRig(kid), viseme = Object.values(rig.controls).find((c) => c.type === "viseme") as unknown as { yield?: Record<string, number>; parts: string[] };
    expect(Object.keys(viseme.yield ?? {}).length).toBeGreaterThan(0);
    const shape = Object.entries(viseme.yield!).find(([, y]) => y > 0.5)![0];
    const emotion = Object.entries((kid as unknown as { controls: { emotion: { poses: Record<string, Record<string, unknown>> } } }).controls.emotion.poses).find(([, p]) => Object.keys(p).some((k) => k.endsWith(`morph.${shape}`)))![0];
    const of = (controls: Record<string, unknown>) => {
      const p = evaluatePose(rig, { time: 0, controls: { view: "front", emotion, ...controls } } as never);
      return Math.max(0, ...p.state.morph.map((m) => (m as Record<string, number> | undefined)?.[shape] ?? 0));
    };
    const name = Object.entries(rig.controls).find(([, c]) => c.type === "viseme")![0];
    expect(of({})).toBeGreaterThan(0.5);
    expect(of({ [name]: { AI: 1 } })).toBeLessThan(of({}) * 0.6);
  });

  it("`take`: the head gives half way from one face to another, and nowhere else", () => {
    const rig = compileRig(kid), head = rig.boneIndex.get("head")!;
    const at = (happy: number) => evaluatePose(rig, { time: 0, controls: { view: "front", emotion: { calm: 1 - happy, happy } } } as never).world[head];
    const d = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.max(...Array.from(a).map((x, i) => Math.abs(x - b[i])));
    const from = at(0), to = at(1), mid = at(0.5);
    const half = from.map((x, i) => (x + to[i]) / 2);
    expect(d(mid, half)).toBeGreaterThan(0.004);
  });
});
