import { describe, expect, it } from "vitest";
import { type SceneDoc, type ToonDoc, actorPlacement, actorPose, anchorPosition, compileScene, currentVariant, evaluateScene } from "@anime-studio/core";
import { check, direct, type Kit, type Line, type Staging } from "../src";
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
    close: { duration: 0.4, tracks: { "bones.door.scaleX": [[0, 0.1], [0.4, 1]] } },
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
  vehicles: { bus: { character: "bus", scale: 1, speed: 600 }, coach: { character: "bus", scale: 1, speed: 1500 } },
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

describe("going in and out through a door", () => {
  // The cabin's doorway (its rig's `door` anchor, on the mark it stands on).
  const DOOR = 1300, MID = 960;
  const cup = [{ id: "cup", kind: "cup", heldBy: "a" }];
  const staging: Staging = {
    camera: { cut: "hard" },
    blocks: [
      // Ana walks into the cabin, a cup in her hand.
      blockOf("one", 0, { cast: [{ id: "a", at: "mid" }], props: cup, beats: [{ line: 0, offset: 0.5, do: "exit", who: "a", through: "cabin" }] }),
      // After the cut she is inside.
      blockOf("two", 1, { cast: [{ id: "a", inside: "cabin" }, { id: "b", at: "left" }], props: cup }),
      // And she comes out, back to her mark.
      blockOf("three", 2, { cast: [{ id: "a", at: "mid", inside: "cabin" }], props: cup, beats: [{ line: 2, offset: 1, do: "enter", who: "a", from: "cabin" }] }),
      // In and out again in one block.
      blockOf("four", 3, { cast: [{ id: "a", at: "mid" }], beats: [{ line: 3, offset: 0.1, do: "exit", who: "a", through: "cabin" }, { line: 3, offset: 3, do: "enter", who: "a", from: "cabin" }] }),
    ],
  };
  const out = direct(staging, lines, kit);
  const scenes = Object.fromEntries(Object.entries(out.scenes).map(([id, doc]) => [id, compiled(doc)]));
  type Node = { key?: string; opacity?: number };
  const node = (scene: string, t: number, key: string) => evaluateScene(scenes[scene], t).nodes.find((n) => (n as Node).key === key) as Node | undefined;
  const shown = (scene: string, t: number) => node(scene, t, "actor-a")!.opacity ?? 1;
  /** Where an actor stands (scene x, whatever the camera frames). */
  const xOf = (scene: string, t: number, id = "a") => actorPlacement(scenes[scene].actors.find((a) => a.id === id)!, t)[4];
  // (A block after the first starts a lead before its first line: scene time = the beat's offset + the lead.)
  const LEAD = 0.25;
  const plays = (scene: string, clip: string) => acts(out.scenes[scene]).filter((a) => a.action === "play" && a.actor === "cabin" && a.clip === clip);
  /** The first moment (to a frame) the actor's opacity is on one side of 0.5. */
  const first = (scene: string, visible: boolean) => {
    for (let t = 0; t < scenes[scene].duration; t += 1 / 30) if ((shown(scene, t) > 0.5) === visible) return t;
    return Infinity;
  };

  it("walks to the doorway and is gone: nothing of them is drawn, the prop in their hand included", () => {
    expect(shown("one", 0.4)).toBe(1);
    const gone = first("one", false);
    expect(gone).toBeGreaterThan(0.5 + (DOOR - MID) / 200 - 0.05);
    expect(gone).toBeLessThan(3.2);
    // In the doorway when they go in …
    expect(xOf("one", gone)).toBeCloseTo(DOOR, 0);
    // … and not in the picture after that: body, shoes, shadow (one actor) and the cup.
    for (const t of [gone + 0.3, 3.5, 3.95]) {
      expect(shown("one", t), `t = ${t}`).toBe(0);
      expect(node("one", t, "prop-cup"), `t = ${t}`).toBeUndefined();
    }
    expect(node("one", 0.4, "prop-cup")).toBeDefined();
  });

  it("the door opens for them and closes behind them", () => {
    const [open] = plays("one", "open"), [close] = plays("one", "close");
    expect(plays("one", "open")).toHaveLength(1);
    expect(plays("one", "close")).toHaveLength(1);
    // Open (0.4 s) by the time they step in, not before the beat; shut once they are gone.
    const gone = first("one", false);
    expect(open.at).toBeGreaterThanOrEqual(0.5);
    expect(open.at + 0.4).toBeLessThanOrEqual(gone);
    expect(close.at).toBeGreaterThanOrEqual(gone - 0.2);
    expect(close.at).toBeLessThan(gone + 0.6);
  });

  it("inside from the first frame of a block (`inside` on the cast entry)", () => {
    for (const t of [0, 2, 3.95]) {
      expect(shown("two", t), `t = ${t}`).toBe(0);
      expect(node("two", t, "prop-cup"), `t = ${t}`).toBeUndefined();
    }
    expect(plays("two", "open")).toHaveLength(0);
    // (Whoever is inside does not push the others off their marks.)
    expect(xOf("two", 0, "b")).toBeCloseTo(400, 0);
    // (Unseen, they are at the doorway: a look at them goes to the door.)
    expect(xOf("two", 0)).toBeCloseTo(DOOR, 0);
  });

  it("comes out: the door opens, they appear in the doorway and walk to their mark", () => {
    expect(shown("three", LEAD + 0.9)).toBe(0);
    const back = first("three", true);
    expect(back).toBeGreaterThanOrEqual(LEAD + 1);
    expect(back).toBeLessThan(LEAD + 2);
    expect(xOf("three", back)).toBeCloseTo(DOOR, 0);
    expect(node("three", back + 0.3, "prop-cup")).toBeDefined();
    expect(shown("three", 3.95)).toBe(1);
    expect(xOf("three", 3.95)).toBeCloseTo(MID, 0);
    const [open] = plays("three", "open"), [close] = plays("three", "close");
    expect(open.at).toBeCloseTo(LEAD + 1, 2);
    expect(open.at + 0.4).toBeLessThanOrEqual(back + 0.05);
    expect(close.at).toBeGreaterThan(back);
  });

  it("an `enter` after an `exit` is a coming back, not their first entrance: they are there from the start", () => {
    expect(shown("four", 0)).toBe(1);
    expect(shown("four", LEAD + 2.6)).toBe(0);
    expect(shown("four", LEAD + 3.9)).toBe(1);
  });

  it("also as the cast entry's `enter`, and with `door: false` the door is left to `fixture` beats", () => {
    const doc = direct({ blocks: [blockOf("one", 0, {
      cast: [{ id: "a", at: "mid", enter: { line: 0, offset: 2, from: "cabin" } }, { id: "b", at: "right" }],
      beats: [{ line: 0, offset: 0.2, do: "exit", who: "b", through: "cabin", door: false }],
    })] }, lines, kit).scenes.one;
    const sc = compiled(doc);
    const a = (t: number) => evaluateScene(sc, t).nodes.find((n) => (n as Node).key === "actor-a") as Node;
    expect(a(1.9).opacity).toBe(0);
    expect(a(3.9).opacity ?? 1).toBe(1);
    // Out of the doorway, on her way to her mark.
    expect(actorPlacement(sc.actors.find((x) => x.id === "a")!, 3.9)[4]).toBeLessThan(DOOR - 100);
    expect(acts(doc).filter((x) => x.action === "walkTo" && x.actor === "a").map((x) => x.x)).toEqual([MID]);
    // One opening (for Ana, on her beat): none for Bia, whose beat leaves the door alone.
    const opens = acts(doc).filter((x) => x.action === "play" && x.actor === "cabin" && x.clip === "open");
    expect(opens).toHaveLength(1);
    expect(opens[0].at).toBeCloseTo(2, 2);
  });

  it("a door is not shut in the face of whoever is on the way to it", () => {
    // Bia comes out and Ana sets off for the door (`exit` at `go`) from `from`.
    const stage = (out: number, from: string, go: number) => direct({ blocks: [blockOf("one", 0, {
      cast: [{ id: "a", at: from }, { id: "b", at: "right", inside: "cabin" }],
      beats: [{ line: 0, offset: out, do: "enter", who: "b", from: "cabin" }, { line: 0, offset: go, do: "exit", who: "a", through: "cabin" }],
    })] }, lines, kit).scenes.one;
    const of = (doc: SceneDoc, clip: string) => acts(doc).filter((x) => x.action === "play" && x.actor === "cabin" && x.clip === clip);
    // A few steps away as Bia steps out: the door stays open for her — one opening, closed behind Ana.
    const near = stage(0.2, "mid", 1.1);
    expect(of(near, "open")).toHaveLength(1);
    expect(of(near, "close")).toHaveLength(1);
    expect(of(near, "close")[0].at).toBeGreaterThan(1.1 + (DOOR - MID) / 200);
    // Still on her way when the block ends: it stays open to the cut, and nothing of her going in
    // (a turn, the step, the fade) is squeezed onto the last frame.
    const cut = stage(1.2, "mid", 2.4);
    expect(of(cut, "open")).toHaveLength(1);
    expect(of(cut, "close")).toHaveLength(0);
    expect(acts(cut).filter((x) => x.actor === "a" && x.action !== "walkTo" && (x.at as number) > 2.4)).toEqual([]);
    expect(((cut.tracks ?? {}) as Record<string, [number, number][]>)["actors.a.opacity"] ?? []).toEqual([]);
    // A long way off: it does not hang open for her — it closes behind Bia.
    const far = stage(0.2, "left", 1.1);
    expect(of(far, "open")).toHaveLength(1);
    expect(of(far, "close")).toHaveLength(1);
    expect(of(far, "close")[0].at).toBeLessThan(2.5);
  });

  it("the check takes it for what it is (nobody \"appears inside the frame\"), and names what has no such thing", () => {
    expect(check(staging, lines, kit).filter((i) => i.severity === "error")).toEqual([]);
    const bad = direct({ blocks: [blockOf("one", 0, { beats: [{ line: 0, offset: 1, do: "exit", who: "a", through: "cabinn" }] })] }, lines, kit).issues;
    expect(bad.map((i) => i.message).join("\n")).toMatch(/"cabinn".*did you mean "cabin"/);
  });
});

describe("a vehicle pulls in, stops and leaves", () => {
  const KERB = 1000;
  // A coach (the bus's rig, at 1500 px/s) on the near lane, driving left, named so that other beats reach it.
  const coach = { do: "vehicle", kind: "coach", lane: "near", dir: "left", id: "eight" };
  const staging: Staging = {
    camera: { cut: "hard" },
    blocks: [
      // It pulls in half a second into the shot and stops at the kerb.
      blockOf("one", 0, { beats: [{ line: 0, offset: 0.5, ...coach, stop: "kerb" }, { line: 0, offset: 3, do: "fixture", id: "eight", value: "flash" }] }),
      // After the cut it stands there still (`from`), and pulls away a second in.
      blockOf("two", 1, { beats: [{ line: 1, offset: 1, ...coach, from: "kerb", duration: 1.6 }] }),
      // In one block: in (taking 1.2 s over it), a wait, and out again at `until`.
      blockOf("three", 2, { beats: [{ line: 2, offset: 0.2, ...coach, stop: "kerb", duration: 1.2, until: { line: 2, offset: 2.4 } }] }),
      // Passengers: Bia gets off it, Ana gets on.
      blockOf("four", 3, { cast: [{ id: "a", at: "cabinDoor" }, { id: "b", at: "left", inside: "eight" }], beats: [
        { line: 3, offset: 0.1, ...coach, stop: "kerb", duration: 1.2 },
        { line: 3, offset: 1.4, do: "enter", who: "b", from: "eight" },
        { line: 3, offset: 1.9, do: "exit", who: "a", through: "eight" },
      ] }),
    ],
  };
  const out = direct(staging, lines, kit);
  const scenes = Object.fromEntries(Object.entries(out.scenes).map(([id, doc]) => [id, compiled(doc)]));
  const actor = (scene: string, id: string) => scenes[scene].actors.find((a) => a.id === id)!;
  const xOf = (scene: string, t: number, id = "eight") => actorPlacement(actor(scene, id), t)[4];
  type Node = { key?: string; opacity?: number };
  const shown = (scene: string, t: number, id = "eight") => (evaluateScene(scenes[scene], t).nodes.find((n) => (n as Node).key === `actor-${id}`) as Node).opacity ?? 1;
  const LEAD = 0.25;
  /** When it has come to a halt (to a frame): where it stays for the next half second. */
  const halt = (scene: string) => {
    for (let t = 0; t < scenes[scene].duration - 0.5; t += 1 / 30) if (shown(scene, t) === 1 && Math.abs(xOf(scene, t) - xOf(scene, t + 0.5)) < 0.01) return t;
    return Infinity;
  };

  it("drives in from out of the picture, brakes and stands at the mark", () => {
    expect(shown("one", 0.3)).toBe(0);
    const stopped = halt("one");
    expect(stopped).toBeGreaterThan(1.2);
    expect(stopped).toBeLessThan(3);
    // From beyond the frame, always forwards (it drives left), never past the mark …
    expect(xOf("one", 0.55)).toBeGreaterThan(1920 + 300);
    for (let t = 0.55; t < stopped; t += 1 / 30) {
      expect(xOf("one", t + 1 / 30), `t = ${t.toFixed(2)}`).toBeLessThanOrEqual(xOf("one", t) + 1e-6);
      expect(xOf("one", t), `t = ${t.toFixed(2)}`).toBeGreaterThanOrEqual(KERB - 0.5);
    }
    // … slowing down into it (the last quarter second covers far less ground than the first) …
    const early = xOf("one", 0.6) - xOf("one", 0.85), late = xOf("one", stopped - 0.25) - xOf("one", stopped);
    expect(late).toBeLessThan(early / 4);
    // … and it stands there to the end of the block, facing the way it came.
    expect(xOf("one", 3.95)).toBeCloseTo(KERB, 0);
    expect(shown("one", 3.95)).toBe(1);
    expect(actorPlacement(actor("one", "eight"), 3.95)[0]).toBeLessThan(0);
  });

  it("its wheels keep to the road: they turn with the ground covered and stop with it", () => {
    const wheel = actor("one", "eight").rig.boneIndex.get("wheel")!;
    const turned = (t: number) => actorPose(scenes.one, actor("one", "eight"), t).state.brot[wheel];
    const stopped = halt("one");
    const x0 = xOf("one", 0.5);
    for (let t = 0.9; t < stopped - 0.35; t += 0.1) {
      const off = (((turned(t) - (Math.abs(xOf("one", t) - x0) / 188) * 360) % 360) + 540) % 360 - 180;
      expect(Math.abs(off), `t = ${t.toFixed(1)}`).toBeLessThan(3);
    }
    expect(Math.abs(turned(3.5) - turned(3.9))).toBeLessThan(0.01);
  });

  it("the block after a cut finds it standing there (`from`), and it pulls away on the beat", () => {
    expect(xOf("two", 0)).toBeCloseTo(KERB, 0);
    expect(shown("two", 0)).toBe(1);
    expect(xOf("two", LEAD + 0.95)).toBeCloseTo(KERB, 0);
    // Away to the left, gathering speed, and out of the picture.
    const a = xOf("two", LEAD + 1) - xOf("two", LEAD + 1.3), b = xOf("two", LEAD + 1.6) - xOf("two", LEAD + 1.9);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a * 2);
    // (`duration`: how long the pull-away takes; then it is gone.)
    expect(shown("two", LEAD + 1 + 1.5)).toBe(1);
    expect(xOf("two", LEAD + 1 + 1.5)).toBeLessThan(-300);
    expect(shown("two", LEAD + 1 + 1.7)).toBe(0);
  });

  it("with `until` it waits and then leaves; `duration` says how long the pull-in takes", () => {
    expect(halt("three")).toBeCloseTo(LEAD + 0.2 + 1.2, 1);
    expect(xOf("three", LEAD + 2.35)).toBeCloseTo(KERB, 0);
    expect(xOf("three", LEAD + 3)).toBeLessThan(KERB - 50);
  });

  it("other beats reach it by its `id`: a `fixture` beat plays its clips, people get off and on through it", () => {
    expect(acts(out.scenes.one).some((a) => a.action === "play" && a.actor === "eight" && a.clip === "flash")).toBe(true);
    const seen = (id: string, t: number) => shown("four", t, id);
    // Bia is on it when it pulls in (unseen), gets off at its door (its middle: the rig has no `door`
    // anchor) and walks to her mark; Ana gets on.
    expect(seen("b", LEAD + 1.3)).toBe(0);
    let off = Infinity;
    for (let t = 0; t < 4 && off === Infinity; t += 1 / 30) if (seen("b", t) > 0.5) off = t;
    expect(off).toBeGreaterThanOrEqual(LEAD + 1.4);
    expect(xOf("four", off, "b")).toBeCloseTo(KERB, 0);
    expect(xOf("four", scenes.four.duration - 0.05, "b")).toBeLessThan(KERB - 200);
    expect(seen("a", LEAD + 1.8)).toBe(1);
    expect(seen("a", scenes.four.duration - 0.05)).toBe(0);
    expect(check(staging, lines, kit).filter((i) => i.severity === "error")).toEqual([]);
  });

  it("what stands there from the start is there for the beats before it leaves; a clip `done` is on its last pose at once", () => {
    // After a cut: the coach at the kerb, its lamp up (the `flash` clip, done already) and the cabin's
    // door open; the lamp flashes again before it pulls away.
    const doc = direct({ blocks: [blockOf("one", 0, { beats: [
      { line: 0, offset: 0, do: "fixture", id: "eight", value: "flash", done: true },
      { line: 0, offset: 0, do: "fixture", id: "cabin", value: "open", done: true },
      { line: 0, offset: 1, do: "fixture", id: "eight", value: "flash" },
      { line: 0, offset: 2, ...coach, from: "kerb" },
    ] })] }, lines, kit);
    expect(doc.issues.filter((i) => i.severity === "error")).toEqual([]);
    const sc = compiled(doc.scenes.one);
    const pose = (id: string, bone: string, t: number) => {
      const a = sc.actors.find((x) => x.id === id)!, st = actorPose(sc, a, t).state, i = a.rig.boneIndex.get(bone)!;
      return { y: st.by[i], sx: st.bsx[i] };
    };
    // (The flash ends with the lamp 8 px up; the door's `open` ends edge-on, at a tenth of its width.)
    expect(pose("eight", "lamp", 0).y).toBeCloseTo(-8, 3);
    expect(pose("eight", "lamp", 0.5).y).toBeCloseTo(-8, 3);
    expect(pose("cabin", "door", 0).sx).toBeCloseTo(0.1, 3);
    expect(pose("cabin", "door", 3).sx).toBeCloseTo(0.1, 3);
    expect(pose("eight", "lamp", 1.2).y).toBeLessThan(-15);
  });

  it("says what is wrong: an id taken twice, `from` with `stop`, a mark the set does not have", () => {
    const issues = (beats: Staging["blocks"][number]["beats"]) => direct({ blocks: [blockOf("one", 0, { beats })] }, lines, kit).issues.map((i) => i.message).join("\n");
    expect(issues([{ line: 0, offset: 0.5, ...coach, id: "cabin", stop: "kerb" }])).toMatch(/"cabin" is already in block/);
    expect(issues([{ line: 0, offset: 0.5, ...coach, stop: "kerb", from: "kerb" }])).toMatch(/`from`.*`stop`/);
    expect(issues([{ line: 0, offset: 0.5, ...coach, stop: "kerbb" }])).toMatch(/unknown mark "kerbb"/);
  });
});

describe("the door of something still on the move", () => {
  const KERB = 1000;
  const coach = { do: "vehicle", kind: "coach", lane: "near", dir: "left", id: "eight" };
  const stage = (block: Parameters<typeof blockOf>[2]) => {
    const out = direct({ camera: { cut: "hard" }, blocks: [blockOf("one", 0, block)] }, lines, kit);
    const sc = compiled(out.scenes.one);
    return {
      issues: out.issues.map((i) => `${i.severity}: ${i.message}`).join("\n"),
      x: (id: string, t: number) => actorPlacement(sc.actors.find((a) => a.id === id)!, t)[4],
      shown: (id: string, t: number) => (evaluateScene(sc, t).nodes.find((n) => (n as { key?: string }).key === `actor-${id}`) as { opacity?: number }).opacity ?? 1,
    };
  };
  // (The coach pulls in from 0.2 s, 2 s over it: it stands at the kerb from 2.2 s.)
  const pullIn = { line: 0, offset: 0.2, ...coach, stop: "kerb", duration: 2 };

  it("someone who sets off while it pulls in walks to where it will stand, and gets on once it stands", () => {
    const s = stage({ cast: [{ id: "a", at: "mid" }], beats: [pullIn, { line: 0, offset: 0.4, do: "exit", who: "a", through: "eight" }] });
    expect(s.issues).toBe("");
    // At the kerb, waiting, while it is still coming …
    expect(s.x("eight", 1.5)).toBeGreaterThan(KERB + 200);
    expect(s.x("a", 1.5)).toBeCloseTo(KERB, 0);
    expect(s.shown("a", 2.15)).toBe(1);
    // … and on it once it has stopped.
    expect(s.shown("a", 3.2)).toBe(0);
    expect(s.x("a", 3.2)).toBeCloseTo(KERB, 0);
  });

  it("someone on it gets off once it stands, at its door", () => {
    const s = stage({ cast: [{ id: "a", at: "left", inside: "eight" }], beats: [pullIn, { line: 0, offset: 0.8, do: "enter", who: "a", from: "eight" }] });
    expect(s.issues).toBe("");
    for (const t of [0.9, 1.5, 2.15]) expect(s.shown("a", t), `t = ${t}`).toBe(0);
    let off = Infinity;
    for (let t = 0; t < 3.9 && off === Infinity; t += 1 / 30) if (s.shown("a", t) > 0.5) off = t;
    expect(off).toBeGreaterThanOrEqual(2.2);
    expect(off).toBeLessThan(2.5);
    expect(s.x("a", off)).toBeCloseTo(KERB, 0);
  });

  it("it pulls away before they get to it: they stay outside, and the staging is told", () => {
    const s = stage({ cast: [{ id: "a", at: "left" }], beats: [{ ...pullIn, offset: 0.1, duration: 1, until: { line: 0, offset: 1.6 } }, { line: 0, offset: 1.2, do: "exit", who: "a", through: "eight" }] });
    expect(s.issues).toMatch(/^warning: a does not get to "eight" in time: it pulls away/);
    expect(s.shown("a", 3.9)).toBe(1);
    // (Nobody steps out of, or into, something that has left.)
    const late = stage({ cast: [{ id: "a", at: "left", inside: "eight" }], beats: [{ ...pullIn, offset: 0.1, duration: 1, until: { line: 0, offset: 1.6 } }, { line: 0, offset: 2, do: "enter", who: "a", from: "eight" }] });
    expect(late.issues).toMatch(/^error: a cannot come out of "eight" then: it pulls away/);
    expect(late.shown("a", 3.9)).toBe(0);
    const gone = stage({ cast: [{ id: "a", at: "left" }], beats: [{ ...pullIn, offset: 0.1, duration: 1, until: { line: 0, offset: 1.6 } }, { line: 0, offset: 2, do: "exit", who: "a", through: "eight" }] });
    expect(gone.issues).toMatch(/^error: a cannot go in through "eight": it has pulled away by then/);
  });
});

describe("a gesture without a length plays once", () => {
  // The fixture's `wave` loops by itself (`loop: true` on the clip). Staged with no `until` it is one
  // wave — the arm is the staging's again afterwards — and with `until` it loops up to there.
  const stage = (until?: number) => {
    const beat = { line: 0, offset: 1, do: "gesture", who: "a", clip: "wave", ...(until !== undefined ? { until: { line: 0, offset: until } } : {}) };
    const doc = direct({ blocks: [blockOf("one", 0, { beats: [beat] })] }, lines, kit).scenes.one;
    const sc = compiled(doc), actor = sc.actors.find((x) => x.id === "a")!, arm = actor.rig.boneIndex.get("arm1")!;
    return { play: acts(doc).find((x) => x.action === "play" && x.clip === "wave")!, arm: (t: number) => actorPose(sc, actor, t).state.brot[arm] };
  };

  it("one wave, then the arm is down again for the rest of the scene", () => {
    const { play, arm } = stage();
    expect(play.loop).toBe(false);
    expect(play.duration).toBeUndefined();
    // (The clip starts 0.1 s before the beat: its middle, the arm up, is 0.4 s after it.)
    expect(Math.abs(arm(1.4))).toBeGreaterThan(60);
    for (const t of [2.2, 2.4, 2.9, 3.4]) expect(Math.abs(arm(t))).toBeLessThan(1);
  });

  it("with `until` it loops up to there", () => {
    const { play, arm } = stage(3.5);
    expect(play.loop).toBe(true);
    expect(play.duration).toBeCloseTo(2.6, 3);
    // The middle of the second wave (where one wave alone has the arm down again).
    expect(Math.abs(arm(2.4))).toBeGreaterThan(60);
    expect(Math.abs(arm(3.9))).toBeLessThan(1);
  });
});

describe("a follow camera leads the way they go", () => {
  // The lead room of a `follow` is in front of whoever it travels with: to the left of someone who
  // runs (or only looks) to the left.
  const follow = (cast: Staging["blocks"][number]["cast"], beats: Staging["blocks"][number]["beats"] = []) => {
    const doc = direct({ blocks: [blockOf("one", 0, { cast, beats: [...beats, { line: 0, offset: 1, do: "camera", type: "follow", who: "a" }] })] }, lines, kit).scenes.one;
    return (acts(doc) as unknown as { action: string; follow?: string; offset?: [number, number] }[]).find((x) => x.action === "camera" && x.follow === "a")!.offset![0];
  };

  it("in front of a walk under way, whichever way it goes", () => {
    expect(follow([{ id: "a", at: "right" }], [{ line: 0, offset: 0.5, do: "run", who: "a", to: "left" }])).toBe(-120);
    expect(follow([{ id: "a", at: "left" }], [{ line: 0, offset: 0.5, do: "run", who: "a", to: "right" }])).toBe(120);
    // Coming in from the right, on the way to the left.
    expect(follow([{ id: "a", at: "left", enter: { line: 0, offset: 0.2, from: "right", run: true } }])).toBe(-120);
  });

  it("standing: the way they face", () => {
    expect(follow([{ id: "a", at: "mid", facing: "left" }])).toBe(-120);
    expect(follow([{ id: "a", at: "mid", facing: "right" }])).toBe(120);
  });
});
