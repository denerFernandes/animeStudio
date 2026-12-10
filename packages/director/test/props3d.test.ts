import { describe, expect, it } from "vitest";
import { cartoonCharacter, cartoonInfo } from "../../kit/src";
import { anchorPosition, compileScene, compileSequence, propPlacement } from "../../core/src";
import { type Kit, type Line, type Staging, check, direct } from "../src";

// A kid sitting on the floor with a candy cigarette on the lips: takes it out, holds it while
// talking, puts it back.
const look = { name: "kid", build: "kid", skin: "#f6d3b5", hair: "bowl", hairColor: "#5a3a22", top: "tee", topColor: "#2d8f4e", bottom: "shorts", bottomColor: "#3a62b0", shoes: "sneakers" } as const;
const doc = cartoonCharacter(look as never, { style: "painted" });
const kit = {
  characters: { kid: doc }, cast: { kid: { name: "kid", scale: 1, rig: cartoonInfo(doc, look as never) } },
  sets: { s: { layers: () => [], ground: { near: 900 }, marks: { a: { x: 960 } }, bounds: [0, 0, 1920, 1080] } },
  props: { cig: { art: () => `<rect width="60" height="6"/>`, radius: 30, points: { tip: [-4, 1], end: [54, 0] } } },
  width: 1920, height: 1080, fps: 30, narrators: ["n"],
} as unknown as Kit;
const lines: Line[] = [{ i: 0, s: 0.3, e: 1, text: "…", speaker: "n" }, { i: 1, s: 1.6, e: 3.2, text: "hi", speaker: "kid" }];
const beats = (extra: unknown[]) => ({ blocks: [{ id: "x", set: "s", from: 0, to: 1, cast: [{ id: "kid", at: "a", facing: "left" }], props: [{ id: "c", kind: "cig", heldBy: "kid" }],
  beats: [{ line: 0, do: "sit", who: "kid", on: "ground", legs: "straight" }, { line: 0, offset: 0.4, do: "use", who: "kid", prop: "c", at: { tip: "mouth", end: 22 }, hands: false }, ...extra] }] }) as unknown as Staging;

describe("props on a 2.5D rig", () => {
  it("hangs on the lips, is taken, held at the chest while talking and put back", () => {
    const d = direct(beats([
      { line: 1, offset: -0.6, do: "take", who: "kid", prop: "c" },
      { line: 1, do: "hold", who: "kid", prop: "c", until: { line: 1, end: true } },
      { line: 1, end: true, offset: 0.3, do: "putBack", who: "kid", prop: "c" },
    ]), lines, kit);
    expect(d.issues.filter((i) => i.severity === "error")).toEqual([]);
    const script = d.scenes.x.script as { action: string; anchor?: string; channel?: string; fit?: { angle?: number; fixed?: boolean }[] }[];
    const grabs = script.filter((a) => a.action === "grab");
    // On the lips (no hand), in the hand standing up, back on the lips.
    expect(grabs.map((g) => g.anchor)).toEqual(["hand", "mouth", "hand", "hand", "mouth"]);
    expect(grabs[2].fit?.[1]).toMatchObject({ angle: -90, fixed: true });
    // The near arm is posed in 3D (no 2D reach that would cross the chest).
    expect(script.some((a) => a.action === "reach")).toBe(false);
    expect(script.filter((a) => a.action === "set" && a.channel === "bones.armF2.rotation").length).toBeGreaterThan(3);
  });
  it("cannot take what does not hang on the body, nor put back what never hung there", () => {
    const d = direct({ blocks: [{ ...beats([]).blocks[0], beats: [{ line: 1, do: "take", who: "kid", prop: "c" }, { line: 1, offset: 0.5, do: "putBack", who: "kid", prop: "c" }] }] } as unknown as Staging, lines, kit);
    const msgs = d.issues.map((i) => i.message).join("\n");
    expect(msgs).toMatch(/cannot take "c"/);
    expect(msgs).toMatch(/cannot put "c" back/);
  });
});

describe("a drink on a 2.5D rig", () => {
  // A takeaway cup carried upright in the near hand, drunk from with the `drink` gesture. (Its grip
  // is its drawing's origin, so the prop's place is where the hand has to be.)
  const cup = { art: () => `<rect x="-7" y="-16" width="14" height="26"/>`, radius: 12, carry: "up", points: { grip: [0, 0], lip: [5, -16], bottom: [0, 10], top: [0, -16] } };
  const k3 = { ...kit, props: { ...kit.props, cup } } as unknown as Kit;
  it("keeps the hand round the cup while it is at the lips (the arm is not moved off the face)", () => {
    const s = { blocks: [{ id: "x", set: "s", from: 0, to: 1, cast: [{ id: "kid", at: "a", facing: "left" }], props: [{ id: "c", kind: "cup", heldBy: "kid" }],
      beats: [{ line: 0, offset: 0.2, do: "gesture", who: "kid", clip: "drink" }] }] } as unknown as Staging;
    // (A scene long enough for the whole drink.)
    const d = direct(s, [lines[0], { i: 1, s: 4, e: 5, text: "hi", speaker: "n" }], k3);
    expect(d.issues.filter((i) => i.severity === "error")).toEqual([]);
    const script = d.scenes.x.script as { at: number; action: string; fit?: { anchor?: string }[] }[];
    const atLips = script.find((a) => a.action === "grab" && a.fit?.[0]?.anchor === "mouth")!;
    expect(atLips).toBeDefined();
    const scene = compileScene(d.scenes.x as never, { characters: kit.characters } as never);
    const prop = scene.props.find((p) => p.id === "c")!;
    const off = (t: number) => {
      const pl = propPlacement(scene, prop, t) as unknown as { x: number; y: number }, palm = anchorPosition(scene, "kid", "palm", t);
      return Math.hypot(pl.x - palm[0], pl.y - palm[1]);
    };
    // Carried: the grip in the middle of the closed hand.
    expect(off(atLips.at - 1)).toBeLessThan(1);
    // At the lips: the cup there, and the hand still round it — its grip within the closed hand
    // (the face clearance used to move the forearm off the head: the hand three hands away from the cup).
    const mouth = anchorPosition(scene, "kid", "mouth", atLips.at + 0.3), there = propPlacement(scene, prop, atLips.at + 0.3) as unknown as { x: number; y: number };
    expect(Math.hypot(there.x - mouth[0], there.y - mouth[1])).toBeLessThan(30);
    const anchors = doc.anchors as unknown as Record<string, { at: number[] }>;
    const hand = Math.hypot(anchors.palm.at[0] - anchors.hand.at[0], anchors.palm.at[1] - anchors.hand.at[1]) / 0.58;
    for (const dt of [0.1, 0.3, 0.5]) expect(off(atLips.at + dt)).toBeLessThan(hand * 0.7);
  });
});

describe("props in the air", () => {
  const k2 = { ...kit, props: { ...kit.props, saucer: { art: () => `<ellipse rx="60" ry="14"/>`, radius: 20, points: { hang: [0, -14] } }, phone: { art: () => `<rect width="20" height="80"/>`, radius: 40, points: { grip: [0, 0], cord: [0, 40] }, cord: { coils: 12, length: 400 } } } } as unknown as Kit;
  it("a saucer flies in on a string, the string snaps, it drops on a head; a phone has a coiled cord", () => {
    const s = { blocks: [{ id: "x", set: "s", from: 0, to: 1, cast: [{ id: "kid", at: "a" }],
      props: [{ id: "u", kind: "saucer" }, { id: "p", kind: "phone", cord: { from: [1500, 500] } }],
      beats: [
        { line: 0, do: "fly", prop: "u", path: [[960, 380]], until: { line: 1 }, bob: 8, hang: true },
        { line: 1, do: "snap", prop: "u" }, { line: 1, do: "dropOn", prop: "u", who: "kid" },
        { line: 1, do: "camera", type: "push-in", who: "kid", until: { line: 1, end: true } },
        { line: 1, offset: 0.5, do: "camera", type: "shake", amount: 6 },
        { line: 1, offset: 0.2, do: "fx", type: "sparkle", prop: "u" },
      ] }] } as unknown as Staging;
    const d = direct(s, lines, k2);
    expect(d.issues.filter((i) => i.severity === "error")).toEqual([]);
    const props = d.scenes.x.props as { id: string; cord?: { to: unknown; cut?: number; coils?: number } }[];
    expect(props.find((p) => p.id === "u")!.cord).toMatchObject({ to: "up" });
    expect(props.find((p) => p.id === "u")!.cord!.cut).toBeGreaterThan(0);
    expect(props.find((p) => p.id === "p")!.cord).toMatchObject({ to: [1500, 500], coils: 12 });
    const script = d.scenes.x.script as { action: string; anchor?: string; blend?: number; prop?: string }[];
    expect(script.some((a) => a.action === "grab" && a.anchor === "top")).toBe(true);
    expect(script.filter((a) => a.action === "shake").length).toBeGreaterThanOrEqual(2);
    expect(script.some((a) => a.action === "camera" && (a.blend ?? 0) > 1)).toBe(true);
    expect(script.some((a) => a.action === "fx" && a.prop === "u")).toBe(true);
  });
});

describe("graphics, rewinds and inserts", () => {
  const kg = { ...kit, graphics: { star: () => `<path d="M0 -20 L5 0 L0 20 L-5 0 Z"/>` } } as unknown as Kit;
  const ls: Line[] = [{ i: 0, s: 0.2, e: 1.5, text: "a", speaker: "n" }, { i: 1, s: 1.6, e: 3.4, text: "b", speaker: "n" }, { i: 2, s: 3.5, e: 6, text: "c", speaker: "n" }];
  it("graphics pop in, idle, and go; the tape rewinds; an insert is cut in, in step", () => {
    const s = {
      blocks: [
        { id: "x", set: "s", from: 0, to: 3, cast: [{ id: "kid", at: "a" }], graphics: [{ id: "g", art: "star", at: [300, 200], enter: "pop", idle: "wobble", exit: "pop", until: { line: 1, end: true } }] },
        { id: "ins", set: "s", from: 0, to: 3, insert: true, cast: [], graphics: [{ id: "logo", art: "<circle r='40'/>", at: [960, 540], enter: "stamp" }] },
      ],
      cuts: [{ line: 1, insert: "ins", until: { line: 1, offset: 1 } }, { line: 2, rewind: { line: 0 }, until: { line: 2, offset: 1.2 } }],
    } as unknown as Staging;
    const d = direct(s, ls, kg);
    expect(d.issues.filter((i) => i.severity === "error")).toEqual([]);
    const props = d.scenes.x.props as { id: string; parallax?: number; z?: number }[];
    expect(props.find((p) => p.id === "g")).toMatchObject({ parallax: 0 });
    const tracks = d.scenes.x.tracks as Record<string, [number, number, string?][]>;
    expect(tracks["props.g.scale"].some((k) => k[1] > 1)).toBe(true); // the overshoot
    expect(tracks["props.g.rotation"].length).toBeGreaterThan(3); // the wobble
    const shots = d.sequence.shots as { scene: string; speed?: number; overlay?: string; from?: number }[];
    expect(shots.some((x) => x.scene === "ins")).toBe(true);
    expect(shots.some((x) => (x.speed ?? 1) < 0 && x.overlay === "vhs")).toBe(true);
  });
});

describe("strict pictures", () => {
  it("refuses walking backwards and queues a walk given while walking; enters from beyond the set", () => {
    const ls: Line[] = [{ i: 0, s: 0.2, e: 1.5, text: "a", speaker: "n" }, { i: 1, s: 1.6, e: 6, text: "b", speaker: "n" }];
    const k3 = { ...kit, sets: { s: { ...(kit.sets as Record<string, unknown>).s as object, bounds: [-400, 0, 2320, 1080] } } } as unknown as Kit;
    const d = direct({ blocks: [{ id: "x", set: "s", from: 0, to: 2, cast: [{ id: "kid", at: "a", enter: { line: 0, from: "left" } }],
      beats: [{ line: 1, do: "walk", who: "kid", to: { mark: "a", dx: 500 } }, { line: 1, offset: 0.3, do: "face", who: "kid", direction: "left" }, { line: 1, offset: 0.5, do: "walk", who: "kid", to: { mark: "a", dx: 800 } }] }] } as unknown as Staging, ls, k3);
    const msgs = d.issues.map((i) => i.message).join("\n");
    expect(msgs).toMatch(/walking backwards/);
    expect(msgs).toMatch(/while still walking/);
    const walks = (d.scenes.x.script as { action: string; x?: number }[]).filter((a) => a.action === "walkTo");
    expect(walks[0].x).toBeGreaterThan(0);
    const firstX = (d.scenes.x.actors as { id: string; x: number }[]).find((a) => a.id === "kid")!.x;
    expect(firstX).toBeLessThan(-400);
  });
});

describe("cuts", () => {
  it("an insert at a block's first line starts with it, comes back with a straight cut; blocks cut straight", () => {
    const ls: Line[] = [{ i: 0, s: 0.2, e: 2, text: "a", speaker: "n" }, { i: 1, s: 2.1, e: 4, text: "b", speaker: "n" }, { i: 2, s: 4.1, e: 6, text: "c", speaker: "n" }];
    const s = { blocks: [
      { id: "x", set: "s", from: 0, to: 1, cast: [{ id: "kid", at: "a" }] },
      { id: "y", set: "s", from: 1, to: 3, cast: [{ id: "kid", at: "a" }] },
      { id: "ins", set: "s", from: 0, to: 3, insert: true, cast: [] },
    ], cuts: [{ line: 1, insert: "ins", until: { line: 1, end: true }, transition: "flash" }] } as unknown as Staging;
    const d = direct(s, ls, kit);
    const shots = d.sequence.shots as { scene: string; duration: number; from?: number; transition?: { type: string } }[];
    expect(shots.every((x) => x.duration >= 0.4)).toBe(true);
    const i = shots.findIndex((x) => x.scene === "ins");
    expect(shots[i].transition?.type).toBe("flash");
    expect(shots[i + 1].transition).toBeUndefined();
    expect(shots.filter((x) => x.transition?.type === "fade")).toEqual([]);
  });
});

const pictures = (art: string) => [...art.matchAll(/data:image\/svg\+xml;base64,([^"]+)/g)].map((m) => Buffer.from(m[1], "base64").toString("utf8"));

describe("albums", () => {
  it("photos of a block on the pages, pages turning, closing on the cover; the camera on a photo", () => {
    const ls: Line[] = [{ i: 0, s: 0.2, e: 1.5, text: "a", speaker: "n" }, { i: 1, s: 1.6, e: 3, text: "b", speaker: "n" }, { i: 2, s: 3.1, e: 5, text: "c", speaker: "n" }];
    const photo = { id: "p1", block: "pic", at: { line: 0 }, place: [40, 40] as [number, number], size: [200, 150] as [number, number], frame: "polaroid" as const, caption: "Praia, 1992", age: 0.6 };
    const s = { blocks: [
      { id: "pic", set: "s", from: 0, to: 3, insert: true, cast: [{ id: "kid", at: "a" }] },
      { id: "x", set: "s", from: 0, to: 3, cast: [], album: { id: "alb", at: [960, 540], page: [600, 800], cover: "<rect width='600' height='800'/>", spreads: [{ right: { photos: [photo] } }, { left: { notes: [{ text: "oi", at: [50, 50] }] }, right: {} }], flips: [{ line: 1 }], close: { line: 2 } },
        beats: [{ line: 1, do: "camera", type: "on", who: "p1" }] },
    ] } as unknown as Staging;
    const d = direct(s, ls, kit);
    expect(d.issues.filter((i) => i.severity === "error")).toEqual([]);
    const props = d.scenes.x.props as { id: string; art: string }[];
    const r0 = props.find((p) => p.id === "alb-r0")!;
    // The photo is a still picture (an SVG document as a data URI).
    expect(r0.art).toContain('href="data:image/svg+xml;base64,');
    const pic = pictures(r0.art).join("");
    expect(pic).toContain("Praia, 1992");
    expect(pic).toContain("<svg"); // the frozen frame
    const tracks = d.scenes.x.tracks as Record<string, unknown[]>;
    expect(tracks["props.alb-r0.scale"]).toBeDefined();
    expect(tracks["props.alb-cover.opacity"]).toBeDefined();
    expect((d.scenes.x.script as { action: string; zoom?: number }[]).some((a) => a.action === "camera" && (a.zoom ?? 1) > 2)).toBe(true);
  });
  it("keeps photos, captions and notes on their page; shows only the sides that can be seen", () => {
    const ls: Line[] = [{ i: 0, s: 0.2, e: 1.5, text: "a", speaker: "n" }, { i: 1, s: 1.6, e: 3, text: "b", speaker: "n" }];
    const caption = "Uma legenda muito comprida que nunca caberia numa linha só";
    const pic = (place?: [number, number]) => ({ block: "pic", at: { line: 0 }, size: [470, 350] as [number, number], caption, ...(place ? { place } : {}) });
    const s = { blocks: [
      { id: "pic", set: "s", from: 0, to: 2, insert: true, cast: [{ id: "kid", at: "a" }] },
      { id: "x", set: "s", from: 0, to: 2, cast: [], album: { id: "alb", at: [960, 540], page: [640, 780], cover: "<rect/>",
        spreads: [{ right: { photos: [pic([320, 360])] } }, { left: { photos: [pic(), pic()], notes: [{ text: "Álbum da família inteira", at: [300, 80], size: 60 }] }, right: {} }, { right: {} }], flips: [{ line: 1 }] } },
    ] } as unknown as Staging;
    const d = direct(s, ls, kit);
    // Placed to run off the page: moved in, said so.
    expect(d.issues.some((i) => /runs off the 640×780 page/.test(i.message))).toBe(true);
    // Without a place: one under the other, no overlap.
    expect(d.issues.some((i) => /overlap/.test(i.message))).toBe(false);
    const props = d.scenes.x.props as { id: string; art: string; opacity?: number }[];
    const side = props.find((p) => p.id === "alb-l1")!.art;
    expect(side).toContain("clip-path=\"url(#alb-l1-page)\"");
    const l1 = side + pictures(side).join("");
    // The long caption on two lines, held to the picture's width; the note held to the page.
    const lens = [...l1.matchAll(/textLength="([\d.]+)"/g)].map((m) => +m[1]);
    expect(lens.length).toBeGreaterThan(0);
    expect(Math.max(...lens)).toBeLessThanOrEqual(640);
    expect((l1.match(/<tspan/g) ?? []).length).toBe(4);
    // The third right side is not there until the page before it turns.
    expect(props.find((p) => p.id === "alb-r2")!.opacity).toBe(0);
    expect((d.scenes.x.tracks as Record<string, [number, number][]>)["props.alb-r2.opacity"].some((k) => k[1] === 1)).toBe(true);
  });
});

describe("carried", () => {
  it("one lifted into someone's arms is carried, not walking backwards", () => {
    const babyLook = { ...look, name: "baby", build: "baby" } as const;
    const bdoc = cartoonCharacter(babyLook as never, { style: "painted" });
    const k = { ...kit, characters: { ...kit.characters, baby: bdoc }, cast: { ...kit.cast, baby: { name: "baby", scale: 1, rig: cartoonInfo(bdoc, babyLook as never) } },
      sets: { s: { ...(kit.sets as Record<string, object>).s, marks: { a: { x: 960 }, b: { x: 1200 } } } } } as unknown as Kit;
    const s = { blocks: [{ id: "x", set: "s", from: 0, to: 2, cast: [{ id: "kid", at: "a" }, { id: "baby", at: "b", facing: "right" }], beats: [{ line: 1, do: "cradle", who: "kid", target: "baby" }] }] } as unknown as Staging;
    const msgs = check(s, lines, k, { strict: true }).map((i) => i.message).join("\n");
    expect(msgs).not.toMatch(/baby walks backwards/);
  });
});

describe("walking and running with drawn angles", () => {
  const s = (beats: unknown[]) => ({ blocks: [{ id: "x", set: "s", from: 0, to: 2, cast: [{ id: "kid", at: "a", facing: "right" }], beats }] }) as unknown as Staging;
  const views = (d: ReturnType<typeof direct>) => (d.scenes.x.script as { at: number; actor?: string; action: string; control?: string; value?: unknown; direction?: string }[]).filter((a) => a.actor === "kid" && ((a.action === "pose" && a.control === "view") || a.action === "face")).map((a) => [a.at, a.action === "face" ? `face:${a.direction}` : a.value] as [number, string]);
  it("turns through its angles to set off the other way (never flipped at once), and runs in its travel view", () => {
    const d = direct(s([{ line: 1, do: "run", who: "kid", to: { mark: "a", dx: -600 } }]), lines, kit);
    expect(d.issues.filter((i) => i.severity === "error")).toEqual([]);
    const v = views(d);
    const flip = v.findIndex(([, x]) => x === "face:left");
    expect(flip).toBeGreaterThan(0);
    // Through the front before the flip, then round to the travel view (side-on, the face showing).
    expect(v.slice(0, flip).map(([, x]) => x)).toContain("front");
    expect(v.slice(flip).map(([, x]) => x)).toContain("q64");
    // Back to its own view on arrival.
    expect(v[v.length - 1][1]).toBe("profile");
  });
  it("walks in its own view (only a run turns side-on)", () => {
    const d = direct(s([{ line: 1, do: "walk", who: "kid", to: { mark: "a", dx: 600 } }]), lines, kit);
    expect(views(d).map(([, x]) => x)).not.toContain("q64");
  });
});

describe("crossfades keep the timeline", () => {
  it("a shot faded into starts earlier in its scene and lasts longer, so the dialogue after it is not early", () => {
    const ls: Line[] = [{ i: 0, s: 0.2, e: 1.5, text: "a", speaker: "n" }, { i: 1, s: 3.0, e: 4.5, text: "b", speaker: "n" }, { i: 2, s: 6.0, e: 7.5, text: "c", speaker: "n" }];
    const s = { blocks: [
      { id: "x", set: "s", from: 0, to: 1, cast: [{ id: "kid", at: "a" }] },
      { id: "y", set: "s", from: 1, to: 2, cast: [{ id: "kid", at: "a" }], transition: "crossfade" },
      { id: "z", set: "s", from: 2, to: 3, cast: [{ id: "kid", at: "a" }], transition: "crossfade" },
    ] } as unknown as Staging;
    const d = direct(s, ls, kit);
    const shots = d.sequence.shots as { scene: string; from: number; duration: number; transition?: { type: string; duration: number } }[];
    const seq = compileSequence(d.sequence as never, { scenes: Object.fromEntries(Object.entries(d.scenes).map(([id, doc]) => [id, { doc, assets: { characters: kit.characters } }])) } as never);
    // The second and third shots fade in; each is laid out 0.6 s early, so each starts 0.6 s earlier in its scene.
    expect(shots[1].transition).toMatchObject({ type: "crossfade", duration: 0.6 });
    // At the cut (line 1 at 3.0 s), the scene y is at the time the cut asked for: its block started at 3.0 → scene time 0 (+ lead).
    const y = seq.shots[1], z = seq.shots[2];
    const cutY = y.start + y.transition.duration, cutZ = z.start + z.transition.duration;
    expect(cutY).toBeCloseTo(3.0, 2);
    expect(cutZ).toBeCloseTo(6.0, 2);
    // The whole sequence ends when the same episode with straight cuts ends.
    const plain = direct({ blocks: (s.blocks as { transition?: string }[]).map(({ transition, ...b }) => b) } as unknown as Staging, ls, kit);
    const seqPlain = compileSequence(plain.sequence as never, { scenes: Object.fromEntries(Object.entries(plain.scenes).map(([id, doc]) => [id, { doc, assets: { characters: kit.characters } }])) } as never);
    expect(seq.shots[seq.shots.length - 1].end).toBeCloseTo(seqPlain.shots[seqPlain.shots.length - 1].end, 2);
    // check() watches the same rule.
    expect(check(s, ls, kit).filter((i) => /early|late/.test(i.message))).toEqual([]);
  });
});
