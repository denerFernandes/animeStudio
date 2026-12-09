import { describe, expect, it } from "vitest";
import { type SceneDoc, type ToonDoc, actorPose, anchorPosition, compileScene, currentVariant, evaluateScene } from "@anime-studio/core";
import { direct, type Kit, type Line, type Staging } from "../src";
import { stick } from "../../core/test/fixtures";

// What the short "The Queue" (examples/desktop-demo/story) had to work around in its own generator:
// one case per gap, each staged the way the short staged it.

type Act = { action: string; actor?: string; at: number; duration?: number; channel?: string; value?: unknown; clip?: string; audio?: string; from?: number; x?: number; prop?: string; fadeIn?: number; fadeOut?: number; loop?: boolean };

const rig = { hand: { F: [80, -110], B: [80, -110] }, shoulder: { F: [0, -110], B: [0, -110] }, armLength: { F: 80, B: 80 }, backShoulder: { F: [0, 0], B: [0, 0] }, extent: { front: 60, back: 40 }, height: 160 } as const;
const person = { ...stick, ik: [{ id: "handF", bones: ["arm1", "arm2"], mix: 0 }, { id: "handB", bones: ["arm1", "arm2"], mix: 0 }] } as unknown as ToonDoc;

/** A cabin with a door (a fixture): `open` and `shut` clips, a `door` anchor on its sill. */
const cabin = {
  format: "toon", version: 1, name: "cabin",
  skeleton: [{ id: "root" }, { id: "door", parent: "root", from: [-40, -100], to: [40, -100] }],
  parts: [
    { id: "shell", type: "rigid", bone: "root", art: "<rect x='-60' y='-240' width='120' height='240' fill='#27c'/>" },
    { id: "door", type: "rigid", bone: "door", art: "<rect x='-40' y='-200' width='80' height='200' fill='#39d'/>" },
  ],
  anchors: { door: { bone: "root", at: [0, 0] } },
  clips: {
    open: { duration: 0.4, tracks: { "bones.door.scaleX": [[0, 1], [0.4, 0.1]] } },
    shut: { duration: 0.4, tracks: { "bones.door.scaleX": [[0, 0.1], [0.4, 1]] } },
  },
} as unknown as ToonDoc;

/** A bus: `away` (held out of the picture), `arrive` and `depart` move its body; a `drive` clip for drive-bys; lettering on its side. */
const bus = {
  format: "toon", version: 1, name: "bus",
  skeleton: [{ id: "root" }, { id: "body", parent: "root", from: [0, -100], to: [100, -100] }, { id: "wheel", parent: "body", from: [-200, -30] }, { id: "lamp", parent: "body", from: [280, -60] }],
  parts: [
    { id: "body", type: "rigid", bone: "body", art: "<rect x='-300' y='-200' width='600' height='170' fill='#fb3'/><text x='0' y='-120' text-anchor='middle' font-size='40'>88</text>" },
    { id: "wheel", type: "rigid", bone: "wheel", space: "bone", art: "<circle r='30'/>" },
    { id: "lamp", type: "rigid", bone: "lamp", art: "<circle cx='280' cy='-60' r='10' fill='#ff8'/>" },
  ],
  anchors: { nose: { bone: "body", at: [300, -100] }, lamp: { bone: "lamp", at: [280, -60] } },
  clips: {
    // (The lamp flashes: a clip that does not move the body.)
    flash: { duration: 0.4, tracks: { "bones.lamp.y": [[0, 0], [0.2, -20], [0.4, -8]] } },
    drive: { duration: 1, loop: true, stride: 188, tracks: { "bones.wheel.rotation": [[0, 0], [1, 360, "linear"]] } },
    away: { duration: 1, loop: true, tracks: { "bones.body.x": [[0, -3000], [1, -3000]] } },
    arrive: { duration: 2, tracks: { "bones.body.x": [[0, -3000], [2, 0, "easeOut"]] } },
    depart: { duration: 2, tracks: { "bones.body.x": [[0, 0], [2, 3000, "easeIn"]] } },
  },
} as unknown as ToonDoc;

const GROUND = 900;
const kit: Kit = {
  characters: { a: person, b: person, cabin, bus },
  cast: { a: { name: "Ana", scale: 1, rig: rig as never, speed: { walk: 200, run: 400 } }, b: { name: "Bia", scale: 1, rig: rig as never, speed: { walk: 200, run: 400 } } },
  sets: {
    stop: {
      layers: [
        { id: "sky", art: "<rect width='1920' height='1080' fill='#cde'/>", parallax: 0 },
        { id: "shelter", art: "<rect x='200' y='500' width='300' height='400' fill='#888'/>" },
      ],
      ground: { near: GROUND },
      bounds: [-400, 0, 2320, 1080],
      marks: { left: { x: 400 }, mid: { x: 960 }, right: { x: 1500 }, cabin: { x: 1300 }, cabinDoor: { x: 1300, door: "right" }, kerb: { x: 1000, y: 860 } },
      fixtures: [
        { id: "cabin", character: "cabin", mark: "cabin", y: GROUND, z: 1.8 },
        { id: "bus", character: "bus", mark: "kerb", z: 1, clip: "away" },
      ],
    },
  },
  props: { cup: { art: () => "<rect x='-10' y='-20' width='20' height='40' fill='#fff'/>", radius: 20, points: { grip: [0, 0] } } },
  vehicles: { bus: { character: "bus", scale: 1, speed: 600 } },
  width: 1920, height: 1080, fps: 30,
};

/** A wordless film: one sound line per shot (as the short has), cut where the lines start. */
const lines: Line[] = [0, 4, 8, 12].map((s, i, all) => ({ i, speaker: "sfx", text: `(shot ${i})`, s, e: i + 1 < all.length ? all[i + 1] - 0.1 : s + 3.4 }));
const blockOf = (id: string, from: number, extra: Partial<Staging["blocks"][number]> = {}): Staging["blocks"][number] => ({ id, set: "stop", from, to: from + 1, cast: [{ id: "a", at: "left" }], ...extra });
const acts = (doc: SceneDoc) => doc.script as unknown as Act[];
const compiled = (doc: SceneDoc) => compileScene(doc, { characters: kit.characters } as never);

describe("scenes run to the cut", () => {
  const staging: Staging = {
    camera: { cut: "hard" },
    music: [{ src: "bed.mp3", volume: 0.4, fade: 0.5, embed: true }],
    blocks: [
      blockOf("one", 0, { beats: [{ line: 0, offset: 1, do: "fixture", id: "cabin", value: "open" }, { line: 0, offset: 2, do: "walk", who: "a", to: "right", until: { line: 1 } }] }),
      blockOf("two", 1),
      blockOf("three", 2),
      blockOf("four", 3),
    ],
  };
  const out = direct(staging, lines, kit);

  it("every scene lasts as long as its shot shows it (no frozen tail before a hard cut)", () => {
    for (const shot of out.sequence.shots) {
      const shown = (shot.from ?? 0) + (shot.duration ?? 0);
      expect(out.scenes[shot.scene].duration, shot.scene).toBeCloseTo(shown, 3);
    }
    // The cut is on the next line: the scene of a block ends there, not a lead before it.
    expect(out.scenes.one.duration).toBeCloseTo(4, 3);
    expect(out.scenes.two.duration).toBeCloseTo(4.25, 3);
  });

  it("a music bed plays through every cut: each scene's part ends where the next shot's begins", () => {
    const beds = out.sequence.shots.map((shot) => ({ shot, bed: acts(out.scenes[shot.scene]).find((a) => a.action === "sound" && a.audio === "bed.mp3")! }));
    for (const [i, { shot, bed }] of beds.entries()) {
      expect(bed, shot.scene).toBeDefined();
      // To the scene's last frame …
      expect(bed.at + bed.duration!).toBeCloseTo(out.scenes[shot.scene].duration, 3);
      // … which is where the next shot picks the bed up.
      const next = beds[i + 1];
      if (next) expect(bed.from! + bed.duration!).toBeCloseTo(next.bed.from! + ((next.shot.from ?? 0) - next.bed.at), 3);
    }
  });

  it("what plays to the end of a block (a fixture's clip, a walk until the cut) reaches the scene's last frame", () => {
    const one = acts(out.scenes.one);
    const open = one.find((a) => a.action === "play" && a.actor === "cabin" && a.clip === "open")!;
    expect(open.at + open.duration!).toBeCloseTo(4, 3);
    const walk = one.find((a) => a.action === "walkTo" && a.actor === "a")!;
    expect(walk.at + walk.duration!).toBeCloseTo(4, 3);
    // Still moving on the last frame the shot shows.
    const sc = compiled(out.scenes.one);
    const x = (t: number) => anchorPosition(sc, "a", "head", t)[0];
    expect(x(3.99)).toBeGreaterThan(x(3.8) + 5);
  });
});

describe("a held prop appears with its holder", () => {
  // Bia comes out of the cabin's door 2 s in, a cup in her hand: until then she is not in the
  // picture (she stands in the doorway, invisible) and neither is her cup.
  const staging: Staging = {
    blocks: [blockOf("one", 0, { cast: [{ id: "a", at: "left" }, { id: "b", at: "mid", enter: { line: 0, offset: 2, from: "right" } }], props: [{ id: "cup", kind: "cup", heldBy: "b" }] })],
  };
  const doc = direct(staging, lines, kit).scenes.one;
  const sc = compiled(doc);
  type Node = { key?: string; opacity?: number };
  const node = (scene: typeof sc, t: number, key: string) => evaluateScene(scene, t).nodes.find((n) => (n as Node).key === key) as Node | undefined;

  it("nothing of an actor waiting to enter is drawn, the prop in their hand included", () => {
    expect(node(sc, 1, "actor-b")!.opacity).toBe(0);
    expect(node(sc, 1, "prop-cup")).toBeUndefined();
    // Once she is in, so is the cup, in her hand.
    expect(node(sc, 2.5, "actor-b")!.opacity ?? 1).toBe(1);
    expect(node(sc, 2.5, "prop-cup")).toBeDefined();
  });

  it("a held prop fades with its holder (a scene's opacity track on the actor)", () => {
    const faded = compiled({ ...doc, tracks: { ...doc.tracks, "actors.b.opacity": [[0, 0], [3, 0], [4, 1]] } } as SceneDoc);
    const cup = (t: number) => node(faded, t, "prop-cup");
    expect(cup(2.5)).toBeUndefined();
    expect(cup(3.5)!.opacity).toBeCloseTo(0.5, 1);
    expect(cup(4.5)!.opacity ?? 1).toBe(1);
  });
});

describe("a fixture's clips follow one another", () => {
  // The bus is a fixture held out of the picture by its default clip (`away`); it arrives, flashes
  // its lamp and departs.
  const staging: Staging = {
    blocks: [{ ...blockOf("one", 0), to: 4, beats: [
      { line: 0, offset: 1, do: "fixture", id: "bus", value: "arrive" },
      { line: 0, offset: 4, do: "fixture", id: "bus", value: "flash" },
      { line: 0, offset: 6, do: "fixture", id: "bus", value: "depart" },
    ] }],
  };
  const sc = compiled(direct(staging, lines, kit).scenes.one);
  const at = (anchor: string, t: number) => anchorPosition(sc, "bus", anchor, t);
  const KERB = 1000;

  it("a new clip takes over from where the one before it left the rig, never through the default clip", () => {
    // Arrived (the body at the kerb), it departs from there: at no frame of the change does the
    // body jump back towards where the default clip keeps it (3000 px away).
    expect(at("nose", 5.9)[0]).toBeCloseTo(KERB + 300, 0);
    for (let t = 5.9; t <= 6.3; t += 1 / 60) expect(at("nose", t)[0], `t = ${t.toFixed(3)}`).toBeGreaterThan(KERB + 300 - 2);
    // And it does leave.
    expect(at("nose", 7.9)[0]).toBeGreaterThan(KERB + 2000);
  });

  it("a clip that moves something else leaves the rest where the earlier clips put it", () => {
    // The lamp flashes at 4 s: the body stays at the kerb (it does not go back to `away`).
    for (let t = 3.9; t <= 5; t += 1 / 30) expect(at("nose", t)[0], `t = ${t.toFixed(3)}`).toBeCloseTo(KERB + 300, 0);
    // The lamp keeps the flash's last pose while the bus departs under it.
    expect(at("lamp", 4.2)[1] - at("nose", 4.2)[1]).toBeCloseTo(20, 0);
    expect(at("lamp", 7)[1] - at("nose", 7)[1]).toBeCloseTo(32, 0);
  });
});

describe("set layers in depth", () => {
  // A shelter the cast stands in front of but the traffic passes behind, and a lamp post in front
  // of everyone: layers with a `z` among the actors (the cast is at 2, a near-lane vehicle at 1).
  const layered: Kit = {
    ...kit,
    sets: { stop: { ...kit.sets.stop, layers: [
      { id: "sky", art: "<rect width='1920' height='1080' fill='#cde'/>", parallax: 0 },
      { id: "shelter", art: "<rect x='200' y='500' width='300' height='400' fill='#888'/>", z: 1.5 },
      { id: "lamp", art: "<rect x='900' y='200' width='30' height='880' fill='#345'/>", parallax: 1.3, z: 6 },
    ] } },
  };
  const staging: Staging = { blocks: [blockOf("one", 0, { beats: [{ line: 0, offset: 0.5, do: "vehicle", kind: "bus", lane: "near", dir: "right" }] })] };
  const doc = direct(staging, lines, layered).scenes.one;

  it("a layer keeps the `z` its set gives it (default -10: behind everything)", () => {
    expect((doc.layers as { id: string; z: number }[]).map((l) => [l.id, l.z])).toEqual([["sky", -10], ["shelter", 1.5], ["lamp", 6]]);
  });

  it("the picture is drawn in that order: backdrop, traffic, the shelter, the cast, the foreground", () => {
    const sc = compileScene(doc, { characters: layered.characters } as never);
    const keys = evaluateScene(sc, 2).nodes.map((n) => String((n as { key?: string }).key));
    const order = ["layer-sky", "actor-bus2", "layer-shelter", "actor-a", "layer-lamp"].map((k) => keys.indexOf(k));
    expect(order.every((i) => i >= 0), keys.join(" ")).toBe(true);
    expect([...order].sort((p, q) => p - q)).toEqual(order);
  });
});

describe("blinks and eye darts run on the film's clock", () => {
  // A face that blinks by itself (the rig's `blink` behaviour) and has pupils for the eye darts.
  const face = {
    ...person,
    art: { ...(person.art as Record<string, string>), eyeOpen: "<circle r='4'/>", eyeClosed: "<path d='M-4 0h8'/>", pupils: "<circle r='2'/>" },
    skeleton: [...(person.skeleton as unknown[]), { id: "pupils", parent: "head", from: [6, -150] }],
    parts: [...(person.parts as unknown[]), { id: "eyes", type: "switch", bone: "head", variants: { open: "eyeOpen", closed: "eyeClosed" }, default: "open" }, { id: "pupils", type: "rigid", bone: "pupils", art: "pupils" }],
    behaviors: [{ type: "blink", id: "blink", part: "eyes", open: "open", closed: "closed", interval: [1.2, 2.4], duration: 0.15 }],
  } as unknown as ToonDoc;
  const k: Kit = { ...kit, characters: { ...kit.characters, a: face } };
  const FPS = 30;
  /** The same wordless 16 s, as one block or cut into four (one per sound line). */
  const whole: Staging = { animation: { life: 1 }, blocks: [{ ...blockOf("b0", 0), to: 4 }] };
  const cutUp: Staging = { animation: { life: 1 }, camera: { cut: "hard" }, blocks: [0, 1, 2, 3].map((i) => blockOf(`b${i}`, i)) };
  /** What the film shows of an actor, frame by frame: the scene and scene time under each film frame. */
  function film(staging: Staging, ls: Line[] = lines) {
    const out = direct(staging, ls, k);
    const scenes = Object.fromEntries(Object.entries(out.scenes).map(([id, doc]) => [id, compileScene(doc, { characters: k.characters } as never)]));
    const frames: { scene: string; t: number }[] = [];
    for (const shot of out.sequence.shots) for (let f = 0; f < Math.round((shot.duration ?? 0) * FPS); f++) frames.push({ scene: shot.scene, t: (shot.from ?? 0) + f / FPS });
    const closed = frames.map(({ scene, t }) => {
      const sc = scenes[scene], actor = sc.actors.find((x) => x.id === "a")!;
      return currentVariant(actor.rig, actorPose(sc, actor, t).state, actor.rig.partIndex.get("eyes")!) === "closed";
    });
    // Film times of the eye darts (the pupils' `set`s away from rest).
    const starts: Record<string, number> = {};
    let at = 0;
    for (const shot of out.sequence.shots) {
      starts[shot.scene] = at - (shot.from ?? 0);
      at += shot.duration ?? 0;
    }
    const darts = Object.entries(out.scenes).flatMap(([id, doc]) => acts(doc).filter((x) => x.actor === "a" && x.channel === "bones.pupils.x" && x.value !== 0).map((x) => Math.round((starts[id] + x.at) * 100) / 100)).sort((p, q) => p - q);
    return { out, closed, darts };
  }
  /** Blinks as [first frame, frames closed]. */
  const blinksOf = (closed: boolean[]) => closed.flatMap((c, i) => (c && !closed[i - 1] ? [[i, closed.slice(i).findIndex((x) => !x)]] : []));

  it("a scene says where it is on the film's clock", () => {
    const { out } = film(cutUp);
    expect(Object.values(out.scenes).map((d) => (d as { clock?: number }).clock ?? 0)).toEqual([0, 3.75, 7.75, 11.75]);
  });

  it("the cast blinks at the same moments of the film however it is cut into blocks", () => {
    const a = film(whole), b = film(cutUp);
    expect(blinksOf(a.closed).length).toBeGreaterThan(5);
    // Not one blink restarted, lost or doubled by a cut.
    expect(blinksOf(b.closed)).toEqual(blinksOf(a.closed));
    // (They never fall in step with the cuts: the gaps between blinks are the rig's, 1.2 to 2.4 s.)
    const gaps = blinksOf(b.closed).map(([f], i, all) => (i ? (f - all[i - 1][0]) / FPS : 0)).slice(1);
    expect(Math.min(...gaps)).toBeGreaterThan(1.2);
    expect(Math.max(...gaps)).toBeLessThan(2.4 + 0.15 + 0.1);
  });

  it("the eyes dart at the same moments too, whatever the lines are numbered", () => {
    const a = film(whole), b = film(cutUp);
    expect(a.darts.length).toBeGreaterThan(4);
    // Cut up, a dart too close to a block's end or start to fit is the only one missing.
    expect(b.darts.every((t) => a.darts.includes(t)), `${b.darts} in ${a.darts}`).toBe(true);
    expect(b.darts.length).toBeGreaterThanOrEqual(a.darts.length - 3);
    // An extra sound line in the middle (every later line number moves) changes nothing.
    const more: Line[] = [lines[0], { i: 1, speaker: "sfx", text: "(a car)", s: 2, e: 2.5 }, ...lines.slice(1).map((l) => ({ ...l, i: l.i + 1 }))];
    const c = film({ ...whole, blocks: [{ ...whole.blocks[0], to: 5 }] }, more);
    expect(c.darts).toEqual(a.darts);
    expect(c.closed).toEqual(a.closed);
  });

  it("a blink staged on a head turn is the only one then: the rig's own blink next to it is left out", () => {
    // Without beats, when does she blink by herself?
    const own = blinksOf(film(whole).closed).map(([f]) => f / FPS);
    const T = own.find((t) => t > 3)!;
    // A look 0.25 s after one of them (its blink starts a frame before the look).
    const look: Staging = { animation: { life: 1 }, blocks: [{ ...blockOf("b0", 0), to: 4, beats: [{ line: 0, offset: T + 0.25, do: "look", who: "a", target: "right" }] }] };
    const blinks = blinksOf(film(look).closed).map(([f, n]) => [f / FPS, n]);
    const near = blinks.filter(([t]) => Math.abs(t - T) < 0.8);
    expect(near.length, JSON.stringify(blinks)).toBe(1);
    expect(near[0][0]).toBeCloseTo(T + 0.25 - 1 / FPS, 1);
    // The others are where they were.
    expect(blinks.filter(([t]) => Math.abs(t - T) >= 0.8).map(([t]) => t)).toEqual(own.filter((t) => Math.abs(t - T) >= 0.8));
  });
});

describe("lettering on a rig that faces the other way", () => {
  // A bus drives by to the left (the rig is drawn facing right: the director flips it), and the
  // set's own bus — a fixture — stands flipped at the stop.
  const staging: Staging = { blocks: [blockOf("one", 0, { beats: [
    { line: 0, offset: 0.5, do: "vehicle", kind: "bus", lane: "near", dir: "left" },
    { line: 0, offset: 0.2, do: "fixture", id: "bus", value: "arrive" },
  ] })] };
  const flipped: Kit = { ...kit, sets: { stop: { ...kit.sets.stop, fixtures: kit.sets.stop.fixtures!.map((f) => (f.id === "bus" ? { ...f, flip: true } : f)) } } };
  const texts = (k: Kit, id: string, t: number) => {
    const sc = compileScene(direct(staging, lines, k).scenes.one, { characters: k.characters } as never);
    const node = evaluateScene(sc, t).nodes.find((n) => (n as { key?: string }).key === `actor-${id}`) as { children: { key: string; markup?: string }[] };
    return node.children.filter((c) => c.markup?.includes("<text")).map((c) => /<text[^>]*>/.exec(c.markup!)![0]);
  };

  it("the route number of a bus driving left reads the right way round", () => {
    expect(texts(kit, "bus2", 1.5)).toEqual([`<text x='0' y='-120' text-anchor='middle' font-size='40' transform="translate(0 0) scale(-1 1)">`]);
  });

  it("and of a fixture standing flipped; one facing its own way is left as drawn", () => {
    expect(texts(flipped, "bus", 3)).toEqual([`<text x='0' y='-120' text-anchor='middle' font-size='40' transform="translate(0 0) scale(-1 1)">`]);
    expect(texts(kit, "bus", 3)).toEqual([`<text x='0' y='-120' text-anchor='middle' font-size='40'>`]);
  });
});
