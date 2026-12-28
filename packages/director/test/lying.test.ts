import { describe, expect, it } from "vitest";
import { type CompiledScene, type ToonDoc, actorPlacement, actorPose, anchorPosition, compileScene, propPlacement } from "@anime-studio/core";
import { animalCharacter, animalInfo, cartoonCharacter, cartoonInfo, drawnBounds, humanClassic, rigInfo } from "@anime-studio/kit";
import { check, direct, type Kit, type Line, type Staging } from "../src";
import { stick } from "../../core/test/fixtures";

// Lying down and sleeping, each rig in its own way: a flat rig turns to the camera, a four-legged
// animal lies as its clip draws it, one that tucks in goes into its shell and comes out of it whole.

const rig = { hand: { F: [80, -110], B: [80, -110] }, shoulder: { F: [0, -110], B: [0, -110] }, armLength: { F: 80, B: 80 }, backShoulder: { F: [0, 0], B: [0, 0] }, extent: { front: 60, back: 40 }, height: 160 } as const;
const view = { type: "pose", default: "profile", poses: { profile: {}, front: { "parts.mouth.variant": "A" }, back: { "parts.mouth.variant": "D" } } };
/** Drawn from three sides, like most flat rigs. */
const flat = { ...stick, name: "flat", controls: { ...stick.controls, view } } as unknown as ToonDoc;
/** A turtle: tucked in, the whole drawing changes for a low shell. */
const turtle = {
  ...flat, name: "turtle",
  parts: [...stick.parts, { id: "shell", type: "switch", bone: "root", variants: { out: "<g/>", in: "<rect x='-50' y='-60' width='100' height='60'/>" }, default: "out" }],
  controls: { ...flat.controls, tuck: { type: "pose", default: "out", poses: { out: { "parts.shell.variant": "out" }, in: { ...Object.fromEntries(stick.parts.map((p) => [`parts.${p.id}.opacity`, -1])), "parts.shell.variant": "in" } } } },
} as unknown as ToonDoc;
/** A hedgehog: its limbs fold, the drawing stays. */
const hedgehog = { ...flat, name: "hedgehog", controls: { ...flat.controls, tuck: { type: "pose", default: "out", poses: { out: {}, in: { "bones.head.rotation": 60, "bones.arm1.rotation": 40 } } } } } as unknown as ToonDoc;
const dog = animalCharacter({ name: "Biscuit", species: "dog", color: "#c98a4a" });
const sofa = { format: "toon", version: 1, name: "sofa", skeleton: [{ id: "root" }], parts: [{ id: "s", type: "rigid", bone: "root", art: "<rect x='-200' y='-100' width='400' height='100'/>" }], anchors: { seat: { bone: "root", at: [0, -100] } } } as unknown as ToonDoc;

const cast = (name: string, r: unknown = rig) => ({ name, scale: 1, rig: r as never });
const kit: Kit = {
  characters: { flat, turtle, hedgehog, dog, sofa },
  cast: { flat: cast("Flat"), turtle: cast("Turtle"), hedgehog: cast("Hedgehog"), dog: cast("Biscuit", animalInfo(dog)) },
  sets: { room: { layers: [], ground: { near: 900 }, marks: { left: { x: 400 }, mid: { x: 960 }, right: { x: 1500 } } } },
  furniture: { sofa: { character: "sofa", scale: 1 } },
  props: {}, width: 1920, height: 1080, fps: 30, narrators: ["n"],
};
const lines: Line[] = Array.from({ length: 10 }, (_, i) => ({ i, s: i, e: i + 0.9, text: "…", speaker: "n" }));

type Act = { at: number; action: string; actor?: string; channel?: string; control?: string; value?: unknown; duration?: number; clip?: string };
function stage(who: string, beats: Record<string, unknown>[]) {
  const staging = { blocks: [{ id: "x", set: "room", from: 0, to: 9, cast: [{ id: who, at: "mid", facing: "right" }], furniture: [{ id: "sofa1", kind: "sofa", at: "mid" }], beats: beats.map((b) => ({ who, ...b })) }] } as unknown as Staging;
  const out = direct(staging, lines, kit);
  expect(out.issues.filter((i) => i.severity === "error")).toEqual([]);
  const scene: CompiledScene = compileScene(out.scenes.x, { characters: kit.characters } as never);
  const actor = scene.actors.find((a) => a.id === who)!;
  const script = (out.scenes.x.script as Act[]).filter((a) => a.actor === who);
  const part = (id: string) => actor.rig.parts.findIndex((p) => p.id === id);
  return {
    script,
    poses: (control: string) => script.filter((a) => a.action === "pose" && a.control === control).map((a) => a.value),
    rotated: script.some((a) => a.action === "set" && a.channel === "rotation" && a.value !== 0),
    /** The two drawings of a turtle at a moment: how much of its body shows, and whether the shell does. */
    drawn: (t: number) => { const s = actorPose(scene, actor, t).state; return { body: s.opacity[part("body")], shell: s.variant[part("shell")] === "in" }; },
    /** Where its feet are and how much it is stretched, up and across. */
    place: (t: number) => { const m = actorPlacement(actor, t); return { x: m[4], y: m[5], h: Math.hypot(m[2], m[3]), w: Math.hypot(m[0], m[1]) }; },
  };
}

describe("a flat rig goes to sleep from the side", () => {
  for (const [name, on] of [["on the ground", "ground"], ["on a sofa", "sofa1"]] as const)
    it(`${name}: turned to the camera to lie, side-on again once up`, () => {
      const s = stage("flat", [{ line: 1, do: "sit", on: "ground" }, { line: 4, do: "sleep", on }, { line: 7, do: "getUp" }]);
      expect(s.rotated).toBe(true);
      expect(s.poses("view").slice(-2)).toEqual(["front", "profile"]);
      const turns = s.script.filter((a) => a.control === "view").slice(-2);
      expect(turns[0].at).toBeLessThan(5);
      expect(turns[1].at).toBeGreaterThan(7);
      expect(turns[1].at).toBeLessThan(7.6);
    });

  it("stays as it is turned already; `view` picks another", () => {
    expect(stage("flat", [{ line: 1, do: "view", value: "back" }, { line: 3, do: "sleep", on: "ground" }, { line: 6, do: "getUp" }]).poses("view").at(-1)).toBe("back");
    const kept = stage("flat", [{ line: 3, do: "sleep", on: "ground", view: "profile" }]);
    expect(kept.poses("view")).not.toContain("front");
    expect(stage("flat", [{ line: 3, do: "lie", on: "ground", view: "back" }]).poses("view").at(-1)).toBe("back");
  });

  it("a turn of its own while getting up wins over the turn back", () => {
    const s = stage("flat", [{ line: 3, do: "sleep", on: "ground" }, { line: 6, do: "getUp" }, { line: 6, offset: 0.1, do: "view", value: "back" }]);
    expect(s.poses("view").at(-1)).toBe("back");
  });
});

describe("a four-legged animal sleeps as its rig draws it", () => {
  it("its own clip, held until it gets up, side-on and never tipped over", () => {
    for (const turned of [[], [{ line: 1, do: "view", value: "front" }]]) {
      const s = stage("dog", [...turned, { line: 3, do: "sleep", on: "ground" }, { line: 7, do: "getUp" }]);
      const clip = s.script.find((a) => a.action === "play" && a.clip === "sleep")!;
      expect(clip.at).toBeCloseTo(3, 1);
      expect(clip.at + clip.duration!).toBeCloseTo(7.3, 1);
      expect(s.rotated).toBe(false);
      // (Turning back through the drawings in between.)
      if (turned.length) expect(s.poses("view").filter((v) => v !== "half").slice(-3)).toEqual(["front", "profile", "front"]);
      else expect(s.poses("view")).not.toContain("front");
    }
  });
  it("lies with the other one", () => {
    expect(stage("dog", [{ line: 3, do: "lie", on: "ground" }]).script.some((a) => a.clip === "lie")).toBe(true);
  });
});

describe("Zzz", () => {
  type Fx = { at: number; type?: string; duration?: number };
  /** When there are Zzz over the sleeper: [from, until]. */
  const zzz = (who: string, beats: Record<string, unknown>[]) => {
    const staging = { blocks: [{ id: "x", set: "room", from: 0, to: 9, cast: [{ id: who, at: "mid", facing: "right" }], beats: beats.map((b) => ({ who, ...b })) }] } as unknown as Staging;
    const out = direct(staging, lines, kit);
    const spans = (out.scenes.x.script as Fx[]).filter((a) => a.type === "zzz").map((a) => [a.at, a.at + (a.duration ?? 2.4)] as const).sort((a, b) => a[0] - b[0]);
    return { spans, over: (t: number) => spans.some(([a, b]) => t >= a && t < b - 1e-6), issues: out.issues };
  };

  for (const who of ["flat", "turtle"])
    it(`${who}: none while the sleeper is quiet, up to the moment it starts and again as it ends`, () => {
      const z = zzz(who, [{ line: 1, do: "sleep", on: "ground" }, { line: 4, do: "quiet", until: { line: 7 } }]);
      expect(z.issues.filter((i) => i.severity !== "info" as never)).toEqual([]);
      expect(z.over(3.8)).toBe(true);
      for (let t = 4; t < 7; t += 0.05) expect(z.over(t), `at ${t.toFixed(2)} s`).toBe(false);
      expect(z.over(7.05)).toBe(true);
    });

  it("a `duration`, or neither: until they wake", () => {
    const short = zzz("flat", [{ line: 1, do: "sleep", on: "ground" }, { line: 4, do: "quiet", duration: 1 }]);
    expect(short.over(4.5)).toBe(false);
    expect(short.over(5.05)).toBe(true);
    const rest = zzz("flat", [{ line: 1, do: "sleep", on: "ground" }, { line: 4, do: "quiet" }]);
    expect(rest.spans.every(([, b]) => b <= 4.001)).toBe(true);
  });

  it("gone when they wake, and not there before they sleep", () => {
    const z = zzz("flat", [{ line: 1, do: "lie", on: "ground" }, { line: 4, do: "sleep", on: "ground" }, { line: 7, do: "getUp" }]);
    expect(z.spans.length).toBeGreaterThan(0);
    expect(z.spans[0][0]).toBeGreaterThan(4);
    expect(z.spans.at(-1)![1]).toBeLessThanOrEqual(7.001);
  });

  it("nobody asleep to go quiet: a warning", () => {
    expect(zzz("flat", [{ line: 1, do: "quiet" }]).issues.map((i) => i.message).join()).toMatch(/not asleep/);
    expect(zzz("flat", [{ line: 1, do: "lie", on: "ground" }, { line: 3, do: "quiet" }]).issues.map((i) => i.message).join()).toMatch(/not asleep/);
  });
});

describe("tucked into a shell", () => {
  for (const on of ["ground", "sofa1"]) {
    it(`${on}: in and out in one drawing or the other, never see-through`, () => {
      const s = stage("turtle", [{ line: 2, do: "sleep", on }, { line: 6, do: "getUp" }]);
      const seen = new Set<boolean>();
      for (let t = 1; t < 9; t += 0.01) {
        const { body, shell } = s.drawn(t);
        expect(body, `body at ${t.toFixed(2)} s`).toBe(shell ? 0 : 1);
        seen.add(shell);
      }
      expect(seen.size).toBe(2);
      expect(s.drawn(4).shell).toBe(true);
      expect(s.drawn(8).shell).toBe(false);
      expect(s.rotated).toBe(false);
    });
  }

  it("on a sofa: up there only as a shell, moving without a jump", () => {
    const s = stage("turtle", [{ line: 2, do: "sleep", on: "sofa1" }, { line: 6, do: "getUp" }]);
    expect(s.place(4).y).toBeCloseTo(800, 0);
    expect(s.place(8).y).toBeCloseTo(900, 0);
    let was = s.place(1);
    for (let t = 1.01; t < 9; t += 0.01) {
      const p = s.place(t);
      if (!s.drawn(t).shell) expect(p.y, `standing at ${t.toFixed(2)} s`).toBeCloseTo(900, 0);
      expect(Math.abs(p.y - was.y), `y at ${t.toFixed(2)} s`).toBeLessThan(20);
      expect(Math.abs(p.x - was.x), `x at ${t.toFixed(2)} s`).toBeLessThan(20);
      was = p;
    }
  });

  it("the two drawings are as high as each other when they change places", () => {
    const s = stage("turtle", [{ line: 2, do: "sleep", on: "ground" }, { line: 6, do: "getUp" }]);
    const tall = -drawnBounds(turtle, "profile", { controls: { tuck: "out" } })![1];
    expect(tall).toBeGreaterThan(100);
    const high = (t: number) => s.place(t).h * (s.drawn(t).shell ? 60 : tall);
    let was = high(1), jump = 0;
    for (let t = 1.01; t < 9; t += 0.01) [jump, was] = [Math.max(jump, Math.abs(high(t) - was)), high(t)];
    expect(jump).toBeLessThan(30);
    // …and it ends at its own size.
    expect(s.place(8)).toMatchObject({ h: 1, w: 1 });
  });

  it("limbs that fold still fold little by little", () => {
    const s = stage("hedgehog", [{ line: 2, do: "sleep", on: "ground" }, { line: 6, do: "getUp" }]);
    const tuck = s.script.filter((a) => a.control === "tuck");
    expect(tuck.map((a) => a.value)).toEqual(["in", "out"]);
    for (const a of tuck) expect(a.duration).toBeCloseTo(0.3, 2);
  });

  it("walks off only once it is out", () => {
    const s = stage("turtle", [{ line: 2, do: "sleep", on: "ground" }, { line: 2, offset: 0.4, do: "walk", to: "right" }]);
    const out = s.script.find((a) => a.control === "tuck" && a.value === "out")!, walk = s.script.find((a) => a.action === "walkTo")!;
    expect(walk.at).toBeGreaterThan(out.at);
  });
});

describe("lying down from a seat", () => {
  const look = { name: "kid", build: "kid", skin: "#f6d3b5", hair: "bowl", hairColor: "#5a3a22", top: "tee", topColor: "#2d8f4e", bottom: "shorts", bottomColor: "#3a62b0", shoes: "sneakers" } as never;
  const kid = cartoonCharacter(look), ana = humanClassic({ name: "ana", skin: "#fc9", hair: "ponytail", hairColor: "#5a3a22", iris: "#3a7", outfit: "tee", top: "#e8414f", pants: "#345", shoes: "#222" });
  const sofa2 = { ...sofa, anchors: { seat: { bone: "root", at: [0, -40] }, seat2: { bone: "root", at: [-140, -40] } } } as unknown as ToonDoc;
  const top = (doc: ToonDoc) => ({ ...doc, anchors: { ...doc.anchors, top: { bone: "head", at: [0, -160] } } }) as ToonDoc;
  const room: Kit = {
    ...kit,
    characters: { ...kit.characters, sofa: sofa2, kid, ana, turtle: top(turtle), other: top({ ...flat, name: "other" } as ToonDoc) },
    cast: { ...kit.cast, kid: cast("Kid", cartoonInfo(kid, look)), ana: cast("Ana", rigInfo(ana)), other: cast("Other") },
    sets: { room: { ...kit.sets.room, marks: { ...kit.sets.room.marks, bank: { x: 700, seat: 40, lie: true }, stool: { x: 700, seat: 40 } } } },
    props: { ball: { art: () => "<circle r='20'/>", radius: 20, points: { grip: [0, 0] } } },
    sounds: { bonk: "sfx:bonk" },
  };
  /** Who (with "other" there too) in a block 9 s long, and where they are at any moment of it. */
  const run = (who: string, beats: Record<string, unknown>[], props: Record<string, unknown>[] = []) => {
    const staging = { blocks: [{ id: "x", set: "room", from: 0, to: 9, cast: [{ id: who, at: "mid", facing: "right" }, { id: "other", at: "right", facing: "left" }], furniture: [{ id: "sofa1", kind: "sofa", at: "mid" }], props, beats: beats.map((b) => ({ who, ...b })) }] } as unknown as Staging;
    const out = direct(staging, lines, room);
    expect(out.issues.filter((i) => i.severity === "error")).toEqual([]);
    const scene = compileScene(out.scenes.x, { characters: room.characters } as never);
    const actor = scene.actors.find((a) => a.id === who)!;
    return {
      script: (out.scenes.x.script as (Act & { chain?: string; target?: unknown; on?: string | null; anchor?: string })[]).filter((a) => a.actor === who),
      head: (t: number) => anchorPosition(scene, who, "head", t),
      at: (t: number) => { const m = actorPlacement(actor, t); return { x: m[4], y: m[5] }; },
      shell: (t: number) => actorPose(scene, actor, t).state.variant[actor.rig.parts.findIndex((p) => p.id === "shell")] === "in",
      prop: (id: string, t: number) => propPlacement(scene, scene.props.find((p) => p.id === id)!, t),
      held: (id: string, t: number) => scene.props.find((p) => p.id === id)!.grabs.some((g) => t >= g.start && t < g.end),
    };
  };
  const tall: Record<string, number> = { flat: 160, turtle: 160, hedgehog: 160, ana: 455, kid: cartoonInfo(kid, look).height };

  for (const who of ["flat", "ana", "kid", "turtle", "hedgehog"])
    for (const on of ["ground", "sofa1", "bank"])
      it(`${who} on ${on}: never stands up in between, moves without a jump and stands up where it sat`, () => {
        const s = run(who, [{ line: 1, do: "sit", on }, { line: 4, do: "sleep", on }, { line: 6, do: "getUp" }]);
        const seated = s.head(3.5)[1], standing = on === "bank" ? s.head(8.9)[1] : s.head(0.1)[1];
        expect(standing).toBeLessThan(seated - 0.1 * tall[who]);
        // (Inside the shell there is no head to look at; this hedgehog has no legs to fold under it.)
        for (let t = 2.2; t < 5.9; t += 0.02) if (who !== "hedgehog" && !s.shell(t)) expect(s.head(t)[1], `head at ${t.toFixed(2)} s`).toBeGreaterThan(seated - 0.06 * tall[who]);
        let was = s.head(4);
        for (let t = 4; t < 5.9; t += 1 / 30) {
          const p = s.head(t);
          if (!s.shell(t)) expect(Math.hypot(p[0] - was[0], p[1] - was[1]), `head at ${t.toFixed(2)} s`).toBeLessThan(0.2 * tall[who]);
          was = p;
        }
        const never = run(who, [{ line: 1, do: "sit", on }, { line: 6, do: "getUp" }]);
        expect(Math.abs(s.at(8.9).x - never.at(8.9).x)).toBeLessThan(on === "sofa1" ? 80 : 2);
        expect(s.at(8.9).y).toBeCloseTo(900, 0);
      });

  it("the hips stay where they are on the ground, the feet go along it", () => {
    const s = run("ana", [{ line: 1, do: "sit", on: "ground" }, { line: 4, do: "sleep", on: "ground" }]);
    const feet = s.script.filter((a) => a.action === "reach" && a.chain === "footF" && a.at > 3.9);
    expect(feet.map((a) => a.target === null)).toEqual([false, true]);
    expect((feet[0].target as number[])[1]).toBeLessThanOrEqual(900);
    // (Ahead of where they sat, by about a leg.)
    expect((feet[0].target as number[])[0]).toBeGreaterThan(s.at(3.9).x + 100);
  });

  it("turned round since they sat, the feet behind them: no leg goes round", () => {
    for (const who of ["ana", "kid"]) {
      const beats = [{ line: 1, do: "sit", on: "ground" }, { line: 3, do: "face", dir: "left" }, { line: 5, do: "sleep", on: "ground" }].map((b) => ({ who, ...b }));
      const issues = check({ blocks: [{ id: "x", set: "room", from: 0, to: 9, cast: [{ id: who, at: "mid", facing: "right" }], beats }] } as unknown as Staging, lines, room);
      expect(issues.filter((i) => i.severity === "error").map((i) => i.message)).toEqual([]);
    }
  });

  it("with no place given they sleep where they sit; on a seat that is no place to lie, on the ground", () => {
    expect(run("flat", [{ line: 1, do: "sit", on: "sofa1" }, { line: 4, do: "sleep" }]).script.some((a) => a.action === "mount" && a.on === null)).toBe(false);
    expect(run("flat", [{ line: 1, do: "sit", on: "stool" }, { line: 4, do: "sleep" }, { line: 7, do: "getUp" }]).at(8.9).y).toBeCloseTo(900, 0);
  });

  it("somewhere else they get up and go there, as before", () => {
    const s = run("flat", [{ line: 1, do: "sit", on: "sofa1" }, { line: 4, do: "sleep", on: "ground" }]);
    expect(s.script.some((a) => a.action === "mount" && a.on === null)).toBe(true);
  });

  it("everyone on their own seat, the shell too; a seat left is free again", () => {
    const s = run("turtle", [{ line: 0, do: "sit", who: "other", on: "sofa1" }, { line: 2, do: "sit", on: "sofa1" }, { line: 5, do: "sleep", on: "sofa1" }]);
    expect(s.shell(6)).toBe(true);
    expect(s.at(6)).toMatchObject({ x: 820, y: 860 });
    const back = run("turtle", [{ line: 0, do: "sit", who: "other", on: "sofa1" }, { line: 2, do: "sit", on: "sofa1" }, { line: 3, do: "walk", who: "other", to: "right", until: { line: 5 } }, { line: 5, do: "getUp" }, { line: 7, do: "sit", on: "sofa1" }]);
    expect(back.script.filter((a) => a.action === "mount" && a.on === "sofa1").map((a) => a.anchor)).toEqual(["seat2", "seat"]);
  });

  describe("into a shell with something in hand", () => {
    const ball = [{ id: "ball", kind: "ball", heldBy: "turtle" }];
    for (const [name, sit] of [["standing", []], ["from the sofa", [{ line: 1, do: "sit", on: "sofa1" }]]] as const)
      it(`${name}: it falls from the hand and lies beside the shell`, () => {
        const s = run("turtle", [...sit, { line: 4, do: "sleep", on: sit.length ? "sofa1" : "ground" }, { line: 7, do: "getUp" }], ball);
        const out = s.script.find((a) => a.action === "release")!.at;
        expect(out).toBeCloseTo(4, 1);
        for (let t = out + 0.02; t < 9; t += 0.1) expect(s.held("ball", t)).toBe(false);
        let was = s.prop("ball", out - 0.01);
        for (let t = out; t < out + 1; t += 1 / 60) {
          const p = s.prop("ball", t);
          expect(Math.hypot(p.x - was.x, p.y - was.y), `ball at ${t.toFixed(2)} s`).toBeLessThan(30);
          was = p;
        }
        // On the floor, clear of the shell (50 wide each side), and still.
        for (const t of [5, 6, 8.9]) {
          expect(s.prop("ball", t).y).toBeCloseTo(880, 0);
          expect(s.prop("ball", t).x).toBeGreaterThanOrEqual(s.at(5).x + 69);
          expect(s.prop("ball", t).x).toBeCloseTo(s.prop("ball", 5).x, 5);
        }
      });

    it("in use at that moment, or with sounds in the block, too", () => {
      const s = run("turtle", [{ line: 3, do: "use", prop: "ball", at: { grip: "head" }, until: { line: 6 } }, { line: 4, do: "sleep", on: "ground" }, { line: 1, do: "dropOn", who: "other", prop: "hat" }], [...ball, { id: "hat", kind: "ball", at: [1500, 200] }]);
      expect(s.held("ball", 6.5)).toBe(false);
      expect(s.prop("ball", 6.5).y).toBeCloseTo(880, 0);
    });

    it("a `drop` in the middle of a use ends the use; sounds go with a gesture measured on the face", () => {
      const s = run("flat", [{ line: 1, do: "use", prop: "ball", at: { grip: "head" }, until: { line: 6 } }, { line: 3, do: "drop", prop: "ball" }], [{ id: "ball", kind: "ball", heldBy: "flat" }]);
      expect([s.held("ball", 2), s.held("ball", 4), s.held("ball", 7)]).toEqual([true, false, false]);
      const beats = [{ line: 0, do: "view", value: "front" }, { line: 1, do: "dropOn", prop: "hat" }, { line: 4, do: "gesture", clip: "facepalm" }];
      expect(run("turtle", beats, [{ id: "hat", kind: "ball", at: [960, 200] }]).held("hat", 5)).toBe(true);
    });

    it("what sits on the head stays with them, and lying down holds on to things", () => {
      const s = run("turtle", [{ line: 1, do: "dropOn", prop: "hat" }, { line: 4, do: "sleep", on: "ground" }], [{ id: "hat", kind: "ball", at: [960, 200] }]);
      expect(s.held("hat", 6)).toBe(true);
      expect(run("flat", [{ line: 4, do: "sleep", on: "ground" }], [{ id: "ball", kind: "ball", heldBy: "flat" }]).held("ball", 6)).toBe(true);
    });
  });
});
