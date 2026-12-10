import { describe, expect, it } from "vitest";
import { type SceneDoc, actorPlacement, actorPose, compileScene } from "../src";

// A cart whose wheel turns once for every 200 px of ground (its `drive` clip's `stride`).
const cart = {
  format: "toon", version: 1, name: "cart",
  skeleton: [{ id: "root" }, { id: "wheel", parent: "root", from: [0, -20], to: [20, -20] }],
  parts: [{ id: "wheel", type: "rigid", bone: "wheel", art: "<circle r='20'/>" }],
  clips: { drive: { duration: 1, loop: true, stride: 200, tracks: { "bones.wheel.rotation": [[0, 0], [1, 360, "linear"]] } } },
};

const drive = (ease: unknown) =>
  compileScene(
    {
      format: "toon-scene", version: 1, width: 800, height: 400, fps: 30, duration: 4,
      characters: { cart: "cart" },
      actors: [{ id: "cart", character: "cart", x: 0, y: 300 }],
      script: [{ at: 0, actor: "cart", action: "walkTo", x: 1000, duration: 3, clip: "drive", ease }],
    } as SceneDoc,
    { characters: { cart: cart as never } },
  );

describe("an eased walkTo keeps its clip to the ground covered", () => {
  // Pulling in and braking (`easeOut`), pulling away (`easeIn`), a cruise that ends in a brake (a
  // bezier), and an even move: the wheel is where the ground it has covered puts it.
  for (const ease of ["easeOut", "easeIn", [0.36, 0.5, 0.71, 1], "linear"] as const) {
    it(`${JSON.stringify(ease)}: the wheel turns with the distance, slow where the move is slow`, () => {
      const sc = drive(ease), actor = sc.actors[0], wheel = actor.rig.boneIndex.get("wheel")!;
      for (let t = 0.4; t <= 2.6; t += 0.1) {
        const x = actorPlacement(actor, t)[4];
        const turned = actorPose(sc, actor, t).state.brot[wheel];
        const off = (((turned - (x / 200) * 360) % 360) + 540) % 360 - 180;
        expect(Math.abs(off), `t = ${t.toFixed(1)}: x ${x.toFixed(1)}, wheel ${turned.toFixed(1)}°`).toBeLessThan(1.5);
      }
    });
  }

  it("a wheel that has stopped does not turn on", () => {
    const sc = drive("easeOut"), actor = sc.actors[0], wheel = actor.rig.boneIndex.get("wheel")!;
    const turn = (t: number) => actorPose(sc, actor, t).state.brot[wheel];
    // The last tenth of a second of the brake covers a pixel or so: the wheel hardly moves.
    const last = Math.abs(turn(2.69) - turn(2.6)), first = Math.abs((((turn(0.49) - turn(0.4)) % 360) + 360) % 360);
    expect(last).toBeLessThan(first / 10);
  });
});

describe("an eased walk cut short", () => {
  it("keeps the steps it had taken (a fall under way does not re-time them)", () => {
    const whole = drive("easeIn");
    const cut = compileScene(
      {
        format: "toon-scene", version: 1, width: 800, height: 400, fps: 30, duration: 4,
        characters: { cart: "cart" },
        actors: [{ id: "cart", character: "cart", x: 0, y: 300 }],
        script: [{ at: 0, actor: "cart", action: "walkTo", x: 1000, duration: 3, clip: "drive", ease: "easeIn" }, { at: 1.5, actor: "cart", action: "fall" }],
      } as SceneDoc,
      { characters: { cart: cart as never } },
    );
    const wheel = (sc: typeof whole, t: number) => actorPose(sc, sc.actors[0], t).state.brot[sc.actors[0].rig.boneIndex.get("wheel")!];
    for (const t of [0.6, 1, 1.4]) expect(wheel(cut, t), `t = ${t}`).toBeCloseTo(wheel(whole, t), 3);
  });
});

describe("a clip started part-way (`play.from`)", () => {
  // A hatch that takes a second to open.
  const hatch = {
    format: "toon", version: 1, name: "hatch",
    skeleton: [{ id: "root" }, { id: "lid", parent: "root", from: [0, -20], to: [20, -20] }],
    parts: [{ id: "lid", type: "rigid", bone: "lid", art: "<rect width='40' height='6'/>" }],
    clips: { open: { duration: 1, tracks: { "bones.lid.rotation": [[0, 0], [1, 90, "linear"]] } } },
  };
  const scene = (play: Record<string, unknown>) =>
    compileScene(
      { format: "toon-scene", version: 1, width: 800, height: 400, fps: 30, duration: 4, characters: { hatch: "hatch" }, actors: [{ id: "hatch", character: "hatch", x: 0, y: 300 }], script: [{ at: 0, actor: "hatch", action: "play", clip: "open", loop: false, fadeIn: 0, fadeOut: 0, ...play }] } as SceneDoc,
      { characters: { hatch: hatch as never } },
    );
  const lid = (sc: ReturnType<typeof scene>, t: number) => actorPose(sc, sc.actors[0], t).state.brot[sc.actors[0].rig.boneIndex.get("lid")!];

  it("starts that far into the clip and plays on from there", () => {
    const sc = scene({ from: 0.5, duration: 3 });
    expect(lid(sc, 0)).toBeCloseTo(45, 3);
    expect(lid(sc, 0.25)).toBeCloseTo(67.5, 3);
    expect(lid(sc, 2)).toBeCloseTo(90, 3);
  });

  it("from its end, it is on its last pose from the first frame (open already when the scene starts)", () => {
    const sc = scene({ from: 1, duration: 3 });
    for (const t of [0, 0.1, 1.5, 2.9]) expect(lid(sc, t), `t = ${t}`).toBeCloseTo(90, 3);
  });
});
