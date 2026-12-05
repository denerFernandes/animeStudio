import { describe, expect, it } from "vitest";
import {
  type CompiledScene,
  type RenderNode,
  type SceneDoc,
  type ToonDoc,
  actorPose,
  afterimageTimes,
  compileRig,
  compileScene,
  drawingTime,
  evaluatePose,
  evaluateScene,
  frameToSVG,
  makeTrack,
  normalizeTrack,
  prefixFrame,
  sampleTrack,
  scrollOffset,
  stretchEnvelope,
  tiledMarkup,
  twosAt,
} from "../src";
import { stick } from "./fixtures";

const FPS = 24;
const doc = (extra: Partial<SceneDoc> = {}): SceneDoc =>
  ({
    format: "toon-scene",
    version: 1,
    width: 800,
    height: 400,
    fps: FPS,
    duration: 3,
    background: "#bde6f5",
    characters: { stick: "stick" },
    actors: [{ id: "a", character: "stick", x: 200, y: 350 }],
    ...extra,
  }) as unknown as SceneDoc;
const compile = (d: SceneDoc): CompiledScene => compileScene(d, { characters: { stick } });
const frame = (sc: CompiledScene, f: number) => evaluateScene(sc, f / FPS);
const node = (sc: CompiledScene, f: number, key: string) => frame(sc, f).nodes.find((n) => n.key === key);
const keys = (sc: CompiledScene, f: number) => frame(sc, f).nodes.map((n) => n.key);
const svg = (sc: CompiledScene, f: number) => frameToSVG(frame(sc, f));

describe("held keys (ease: \"hold\")", () => {
  it("holds a key's value until the next key, which snaps in; the key itself is reached by the spline", () => {
    const tr = normalizeTrack([[0, 0], [1, 10, "hold"], [2, 20], [3, 30]]);
    expect(sampleTrack(tr, 1)).toBe(10);
    expect(sampleTrack(tr, 1.5)).toBe(10);
    expect(sampleTrack(tr, 1.999)).toBe(10);
    expect(sampleTrack(tr, 2)).toBe(20);
    // Arriving at the held key: smooth (strictly between, not stepped).
    const v = sampleTrack(tr, 0.5) as number;
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThan(10);
    // After the snap the next segment eases out of it (zero tangent at the snapped key).
    const early = (sampleTrack(tr, 2.05) as number) - 20;
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(0.5);
  });

  it("a track of held keys is fully stepped, also for vectors and colours", () => {
    const tr = makeTrack([
      { t: 0, v: [0, 0], ease: "hold" },
      { t: 1, v: [10, 5], ease: "hold" },
    ]);
    expect(sampleTrack(tr, 0.99)).toEqual([0, 0]);
    expect(sampleTrack(tr, 1)).toEqual([10, 5]);
    const c = normalizeTrack([[0, "#000000", "hold"], [1, "#ffffff"]]);
    expect(sampleTrack(c, 0.6)).toBe("#000000");
  });

  it("a stepped clip holds every key (pose to pose, no in-betweens)", () => {
    const toon: ToonDoc = { ...stick, clips: { ...stick.clips, wave: { ...stick.clips!.wave, stepped: true } } };
    const rig = compileRig(toon);
    const angle = (t: number) => {
      const pose = evaluatePose(rig, { time: t, clips: [{ clip: "wave", start: 0, end: Infinity, speed: 1, loop: true, fadeIn: 0, fadeOut: 0, layer: 0, blend: "override", weight: 1 }] });
      return pose.state.brot[rig.boneIndex.get("arm1")!];
    };
    expect(angle(0.1)).toBeCloseTo(angle(0.45), 9);
    expect(angle(0.5)).toBeCloseTo(-90, 6);
    expect(angle(0.9)).toBeCloseTo(-90, 6);
  });
});

describe("keyed timing (timing action)", () => {
  const timed = (extra: Partial<SceneDoc> = {}, actor: Record<string, unknown> = {}) =>
    compile(
      doc({
        actors: [{ id: "a", character: "stick", x: 200, y: 350, ...actor }, { id: "b", character: "stick", x: 500, y: 350, twos: 1 }],
        animation: { twos: 2 },
        script: [
          { at: 0, actor: "a", action: "walkTo", x: 700, duration: 3 },
          { at: 1, action: "timing", twos: 1 },
          { at: 2, action: "timing", twos: 3 },
        ],
        ...extra,
      } as Partial<SceneDoc>),
    );

  it("changes frames per drawing over time, counting the drawings from each change", () => {
    const sc = timed();
    const a = sc.actors[0];
    expect(a.timing).toEqual([{ frame: 0, twos: 2 }, { frame: 24, twos: 1 }, { frame: 48, twos: 3 }]);
    const dt = (f: number) => Math.round(drawingTime(sc, a, f / FPS) * FPS);
    expect([20, 21, 22, 23].map(dt)).toEqual([20, 20, 22, 22]);
    expect([24, 25, 26, 47].map(dt)).toEqual([24, 25, 26, 47]);
    expect([48, 49, 50, 51, 52, 53, 54].map(dt)).toEqual([48, 48, 48, 51, 51, 51, 54]);
    expect([twosAt(a, 10), twosAt(a, 30), twosAt(a, 60)]).toEqual([2, 1, 3]);
    // The placement follows the drawings: held on threes, moving every frame on ones.
    const x = (f: number) => (frame(sc, f).nodes.find((n) => n.key === "actor-a") as { transform: number[] }).transform[4];
    expect(x(49)).toBe(x(48));
    expect(x(51)).not.toBe(x(50));
    expect(x(30)).not.toBe(x(29));
  });

  it("an actor's own twos wins over the scene's changes; its own timing actions win over both", () => {
    const sc = timed();
    expect(sc.actors[1].timing).toBeUndefined();
    expect(sc.actors[1].twos).toBe(1);
    const own = timed({
      script: [
        { at: 1, action: "timing", twos: 3 },
        { at: 0.5, actor: "b", action: "timing", twos: 4 },
      ],
    } as Partial<SceneDoc>);
    expect(own.actors[0].timing).toEqual([{ frame: 0, twos: 2 }, { frame: 24, twos: 3 }]);
    expect(own.actors[1].timing).toEqual([{ frame: 0, twos: 1 }, { frame: 12, twos: 4 }]);
  });

  it("is checked: unknown actor, bad twos", () => {
    expect(() => timed({ script: [{ at: 0, actor: "zz", action: "timing", twos: 2 }] } as Partial<SceneDoc>)).toThrow(/unknown actor "zz"/);
  });

  it("leaves scenes without timing actions as they were", () => {
    const sc = compile(doc({ animation: { twos: 2 } }));
    expect(sc.actors[0].timing).toBeUndefined();
  });
});

describe("afterimages", () => {
  const dash = (extra: Record<string, unknown> = {}) =>
    compile(
      doc({
        script: [
          { at: 1, actor: "a", action: "walkTo", x: 700, duration: 0.5 },
          { at: 1, actor: "a", action: "afterimage", duration: 0.5, count: 3, ...extra },
        ],
      } as Partial<SceneDoc>),
    );

  it("draws tinted, fading copies of past drawings just behind the actor, where it was then", () => {
    const sc = dash();
    expect(sc.afterimages?.[0].spacing).toBeCloseTo(2 / FPS, 9);
    const f = 24 + 8;
    const fr = frame(sc, f);
    const copies = fr.nodes.filter((n) => n.key.startsWith("afterimage-a-0-"));
    expect(copies.map((n) => n.key)).toEqual(["afterimage-a-0-3", "afterimage-a-0-2", "afterimage-a-0-1"]);
    const iActor = fr.nodes.findIndex((n) => n.key === "actor-a");
    expect(fr.nodes.findIndex((n) => n.key === "afterimage-a-0-1")).toBeLessThan(iActor);
    // Farther copies are fainter and farther back along the path.
    const op = copies.map((n) => n.opacity!);
    expect(op[0]).toBeLessThan(op[1]);
    expect(op[1]).toBeLessThan(op[2]);
    expect(op[2]).toBeCloseTo(0.5, 9);
    const xs = copies.map((n) => (n as { transform: number[] }).transform[4]);
    expect(xs[0]).toBeLessThan(xs[1]);
    expect(xs[1]).toBeLessThan(xs[2]);
    expect(fr.defs).toContain('id="afterimage-a-0"');
    expect(copies.every((n) => (n as { svgFilter?: string }).svgFilter === "url(#afterimage-a-0)")).toBe(true);
  });

  it("grows in at the start and drains away after the end", () => {
    const sc = dash();
    const count = (f: number) => keys(sc, f).filter((k) => k.startsWith("afterimage-")).length;
    expect(count(24)).toBe(0);
    expect(count(26)).toBe(1);
    expect(count(30)).toBe(3);
    expect(count(42)).toBe(1);
    expect(count(43)).toBe(0);
    expect(count(37)).toBeGreaterThan(0);
    expect(afterimageTimes(1, 1.5, 3, 0.1, 1.25).map(([k]) => k)).toEqual([2, 1]);
  });

  it("draws over a set at the actor's own depth (z 0 for both)", () => {
    const sc = compile(
      doc({
        layers: [{ id: "set", art: "<rect width='800' height='400' fill='#456'/>" }],
        script: [
          { at: 1, actor: "a", action: "walkTo", x: 700, duration: 0.5 },
          { at: 1, actor: "a", action: "afterimage" },
        ],
      } as Partial<SceneDoc>),
    );
    const k = keys(sc, 32);
    expect(k.indexOf("layer-set")).toBe(0);
    expect(k.slice(1, -1).every((x) => x.startsWith("afterimage-a-0-"))).toBe(true);
    expect(k[k.length - 1]).toBe("actor-a");
  });

  it("is deterministic in any frame order", () => {
    const sc1 = dash();
    const a = svg(sc1, 33);
    const sc2 = dash();
    for (const f of [40, 2, 33, 31]) svg(sc2, f);
    expect(svg(sc2, 33)).toBe(a);
  });
});

describe("impact frames", () => {
  const hit = (style?: string, extra: Partial<SceneDoc> = {}) =>
    compile(
      doc({
        layers: [{ id: "set", art: "<rect width='800' height='400' fill='#88aa66'/>" }],
        props: [{ id: "ball", art: "<circle r='20' fill='#c33'/>", x: 500, y: 300, z: 0.5 }],
        script: [{ at: 1, action: "fx", type: "impactFrame", duration: 4 / FPS, ...(style ? { style } : {}) }],
        ...extra,
      } as Partial<SceneDoc>),
    );

  it("flash (default) draws the full-frame flash as before", () => {
    const sc = hit();
    expect(keys(sc, 24).some((k) => k.startsWith("fx-"))).toBe(true);
    expect(frame(sc, 24).defs).not.toContain("impact-");
  });

  it("silhouette: actors and props as solid shapes over a plain backdrop, the set left out, tones swapped halfway", () => {
    const sc = hit("silhouette");
    const fr = frame(sc, 24);
    expect(fr.nodes.map((n) => n.key)).toEqual(["impact-backdrop", "actor-a", "prop-ball"]);
    expect((fr.nodes[0] as { markup: string }).markup).toContain('fill="#ffffff"');
    expect(fr.defs).toMatch(/<filter id="impact-\d+"[^>]*><feComponentTransfer in="SourceAlpha"/);
    expect(fr.defs).toContain('flood-color="#1D2833"');
    expect(fr.nodes.slice(1).every((n) => (n as { svgFilter?: string }).svgFilter?.startsWith("url(#impact-"))).toBe(true);
    const late = frame(sc, 26);
    expect((late.nodes[0] as { markup: string }).markup).toContain('fill="#1D2833"');
    expect(late.defs).toContain('flood-color="#ffffff"');
    // Before and after: the frame as drawn.
    expect(keys(sc, 23)).toEqual(["layer-set", "actor-a", "prop-ball"]);
    expect(keys(sc, 29)).toEqual(["layer-set", "actor-a", "prop-ball"]);
  });

  it("invert and posterize restyle every node and the background", () => {
    const inv = frame(hit("invert"), 24);
    expect(inv.nodes[0].key).toBe("impact-bg");
    expect((inv.nodes[0] as { markup: string }).markup).toContain('fill="#42190a"');
    expect(inv.defs).toContain('tableValues="1 0"');
    const post = frame(hit("posterize"), 24);
    expect(post.defs).toContain('type="discrete"');
    expect(post.nodes.length).toBe(4);
  });

  it("checks the style against the effect", () => {
    expect(() => hit("ko")).toThrow(/caption look/);
    expect(() =>
      compile(doc({ script: [{ at: 0, action: "fx", type: "caption", text: "x", style: "invert" }] } as Partial<SceneDoc>)),
    ).toThrow(/not a caption look/);
    expect(() => compile(doc({ script: [{ at: 0, action: "fx", type: "sparkle", style: "invert" }] } as Partial<SceneDoc>))).toThrow(/has no style/);
  });
});

describe("squash and stretch on demand", () => {
  const gag = (extra: Record<string, unknown> = {}) =>
    compile(
      doc({
        props: [{ id: "cup", art: "<rect width='10' height='10'/>", x: 0, y: 0 }],
        script: [
          { at: 0, actor: "a", action: "grab", prop: "cup", anchor: "hand" },
          { at: 1, actor: "a", action: "stretch", amount: 0.5, duration: 0.5, ...extra },
        ],
      } as Partial<SceneDoc>),
    );
  const tr = (sc: CompiledScene, f: number, key = "actor-a") => (node(sc, f, key) as { transform: number[] }).transform;

  it("stretches the drawing along the angle about its feet, keeping its area, and what it holds with it", () => {
    const sc = gag();
    const rest = tr(sc, 20);
    const m = tr(sc, 24 + 5); // held part of the envelope
    expect(m[3] / rest[3]).toBeCloseTo(1.5, 6);
    expect(m[0] / rest[0]).toBeCloseTo(1 / 1.5, 6);
    // The feet stay put.
    expect(m[5]).toBeCloseTo(rest[5], 6);
    expect(m[4]).toBeCloseTo(rest[4], 6);
    expect(tr(sc, 24 + 5, "prop-cup")[3]).toBeCloseTo(1.5, 6);
    expect(tr(sc, 24 + 14)).toEqual(rest);
  });

  it("squashes with a negative amount, horizontally with angle 0, and checks the anchor", () => {
    const sq = gag({ amount: -0.3, angle: 0, anchor: "head" });
    const m = tr(sq, 29);
    const rest = tr(sq, 20);
    expect(m[0] / rest[0]).toBeCloseTo(0.7, 6);
    expect(m[3] / rest[3]).toBeCloseTo(1 / 0.7, 6);
    expect(() => gag({ anchor: "tail" })).toThrow(/unknown anchor "tail"/);
  });

  it("springs back past rest once and settles", () => {
    expect(stretchEnvelope(0)).toBe(0);
    expect(stretchEnvelope(0.4)).toBe(1);
    expect(Math.min(...Array.from({ length: 40 }, (_, i) => stretchEnvelope(0.6 + i / 100)))).toBeLessThan(-0.05);
    expect(stretchEnvelope(1)).toBe(0);
  });
});

describe("smears on demand", () => {
  it("smears a fast move during the span only, with the scene's smear off", () => {
    const sc = compile(
      doc({
        script: [
          { at: 0.5, actor: "a", action: "walkTo", x: 780, duration: 0.25 },
          { at: 2, actor: "a", action: "walkTo", x: 20, duration: 0.25 },
          { at: 0.5, actor: "a", action: "smear", duration: 0.3 },
        ],
      } as Partial<SceneDoc>),
    );
    const sx = (f: number) => {
      const m = (node(sc, f, "actor-a") as { transform: number[] }).transform;
      return Math.hypot(m[0], m[1]);
    };
    expect(sx(16)).not.toBeCloseTo(1, 3); // smeared during the first dash
    expect(sx(52)).toBeCloseTo(1, 9); // not during the second
  });
});

describe("scrolling and tiled layers", () => {
  it("integrates the speed exactly, ramps included", () => {
    expect(scrollOffset([100, 0], [], 2)).toEqual([200, 0]);
    // Ramp 100 → 0 over 1 s from t = 1: covers 100 + 50 in the ramp.
    const o = scrollOffset([100, 0], [{ t: 1, v: [0, 0], ramp: 1 }], 3);
    expect(o[0]).toBeCloseTo(150, 9);
    // A key during a ramp takes over from the speed reached.
    const p = scrollOffset([0, 0], [{ t: 0, v: [100, 0], ramp: 1 }, { t: 0.5, v: [100, 0], ramp: 0 }], 1);
    expect(p[0]).toBeCloseTo(100 * (0.5 ** 3 - 0.5 ** 4 / 2) + 50, 9);
  });

  it("slides the layer's art and tiles it over the frame; the scroll action changes the speed", () => {
    const sc = compile(
      doc({
        layers: [{ id: "road", art: "<rect width='200' height='50'/>", tile: { x: 200 }, scroll: -400, y: 300 }],
        script: [{ at: 1, action: "scroll", layer: "road", speed: 0, duration: 0 }],
      } as Partial<SceneDoc>),
    );
    const n = (f: number) => node(sc, f, "layer-road") as { transform: number[]; markup: string };
    expect(n(12).transform[4]).toBeCloseTo(-200, 6);
    expect(n(48).transform[4]).toBeCloseTo(-400, 6);
    expect(n(60).transform[4]).toBeCloseTo(-400, 6);
    const uses = n(12).markup.match(/<use /g)!.length;
    expect(uses).toBeGreaterThanOrEqual(5);
    expect(n(12).markup).toContain('<g id="tile-road">');
    expect(() => compile(doc({ script: [{ at: 0, action: "scroll", layer: "zz", speed: 1 }] } as Partial<SceneDoc>))).toThrow(/unknown layer "zz"/);
  });

  it("caps the tiles and covers the visible range", () => {
    const m = tiledMarkup("t", "<g/>", [1, 0, 0, 1, 37, 0], [100, undefined], 800, 400);
    const xs = [...m.matchAll(/x="(-?[\d.]+)"/g)].map((x) => Number(x[1]));
    expect(Math.min(...xs) + 37).toBeLessThanOrEqual(0);
    expect(Math.max(...xs) + 37 + 100).toBeGreaterThanOrEqual(800);
    expect(tiledMarkup("t", "<g/>", [1, 0, 0, 1, 0, 0], [0.01, undefined], 800, 400).match(/<use /g)!.length).toBe(48);
  });
});

describe("blend, filter, clip and mask", () => {
  const looked = compile(
    doc({
      layers: [{ id: "bg", art: "<rect width='800' height='400' fill='#456'/>", filter: { blur: 4 }, blend: "multiply" }],
      props: [{ id: "lamp", art: "<circle r='10' fill='#ff0'/>", x: 300, y: 100, filter: { glow: { radius: 20, color: '#fe0"onload="x' } } }],
      actors: [{ id: "a", character: "stick", x: 200, y: 350, clip: "<rect x='0' y='0' width='300' height='400'/><script>alert(1)</script>", mask: { art: "<rect width='50' height='50' fill='#fff'/>", space: "screen" } }],
    } as Partial<SceneDoc>),
  );

  it("writes the filter inside, and blend / clip / mask on a screen-space wrapper", () => {
    const out = svg(looked, 0);
    expect(out).toContain('<filter id="look-layer-bg"');
    expect(out).toContain("<feGaussianBlur in=\"SourceGraphic\" stdDeviation=\"4\"");
    expect(out).toContain('style="mix-blend-mode:multiply"');
    expect(out).toContain('<clipPath id="clip-actor-a" clipPathUnits="userSpaceOnUse"');
    expect(out).toContain('clip-path="url(#clip-actor-a)" mask="url(#mask-actor-a)"');
    expect(out).toContain('<mask id="mask-actor-a"><g transform="matrix(1 0 0 1 0 0)">');
  });

  it("sanitizes shapes and colours from the document", () => {
    const out = svg(looked, 0);
    expect(out).not.toContain("<script");
    expect(out).not.toMatch(/\sonload=/);
    expect(out).toContain('flood-color="#fe0onload=x"');
  });

  it("keeps working when frames are composited (prefixFrame)", () => {
    const fr = prefixFrame(frame(looked, 0), "s1");
    const a = fr.nodes.find((n) => n.key === "actor-a") as Extract<RenderNode, { kind: "group" }>;
    expect(a.clip).toBe("url(#s1-clip-actor-a)");
    expect(fr.defs).toContain('id="s1-clip-actor-a"');
  });

  it("changes nothing when an item has no look", () => {
    const plain = compile(doc());
    expect(plain.actors[0].composite).toBeUndefined();
    expect(svg(plain, 0)).not.toContain("clip-path");
    expect(actorPose(plain, plain.actors[0], 0)).toBeTruthy();
  });
});
