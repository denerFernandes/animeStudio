import { describe, expect, it } from "vitest";
import { FX_TYPES, type SceneDoc, cameraAt, compileScene, evaluateScene, frameToSVG, fxMarkup, validateScene, wrapSpeech } from "../src";
import { stick } from "./fixtures";

const base = (script: SceneDoc["script"], extra: Partial<SceneDoc> = {}): SceneDoc => ({
  format: "toon-scene",
  version: 1,
  width: 800,
  height: 400,
  fps: 30,
  duration: 4,
  characters: { stick: "x" },
  actors: [{ id: "a", character: "stick", x: 100, y: 380 }],
  script,
  ...extra,
});

describe("cartoon fx", () => {
  it("renders every effect type across its lifetime", () => {
    for (const type of FX_TYPES) {
      for (const u of [0, 0.1, 0.5, 0.9, 1]) {
        const svg = fxMarkup(type, u, u, { color: "#000", seed: 1 });
        expect(svg).not.toContain("NaN");
      }
      expect(fxMarkup(type, 0.4, 0.4, { color: "#000", seed: 1 }).length).toBeGreaterThan(20);
    }
  });

  it("attaches effects to actors and only shows them while active", () => {
    const s = compileScene(base([{ at: 1, actor: "a", action: "fx", type: "surprise", duration: 0.5 }]), { characters: { stick } });
    const key = (t: number) => evaluateScene(s, t).nodes.find((n) => n.key.startsWith("fx-"));
    expect(key(0.5)).toBeUndefined();
    const node = key(1.2) as { transform: number[] };
    expect(node).toBeDefined();
    // Positioned at the actor's head anchor (x ≈ actor x).
    expect(Math.abs(node.transform[4] - 100)).toBeLessThan(5);
    expect(key(1.6)).toBeUndefined();
  });

  it("mirrors effects with flipped actors", () => {
    const doc = base([{ at: 0, actor: "a", action: "fx", type: "sweat" }]);
    doc.actors![0].flip = true;
    const node = evaluateScene(compileScene(doc, { characters: { stick } }), 0.5).nodes.find((n) => n.key.startsWith("fx-")) as { transform: number[] };
    expect(node.transform[0]).toBeLessThan(0);
  });

  it("validates anchors", () => {
    const r = validateScene(base([{ at: 0, actor: "a", action: "fx", type: "dust", anchor: "tail" }]), { characters: { stick } });
    expect(r.ok).toBe(false);
    expect(r.issues[0].message).toContain('unknown anchor "tail"');
  });

  it("renders scene-point effects", () => {
    const s = compileScene(base([{ at: 0, action: "fx", type: "impact", x: 400, y: 200 }]), { characters: { stick } });
    expect(frameToSVG(evaluateScene(s, 0.1))).toContain("<line");
  });
});

describe("speed and focus lines: layering", () => {
  const set = { layers: [{ id: "sky", art: "<rect width='800' height='400' fill='#cfe8f3'/>", z: -10 }, { id: "bush", art: "<rect y='350' width='800' height='50'/>", z: 10 }] };
  const order = (script: SceneDoc["script"], extra: Partial<SceneDoc> = {}) => {
    const keys = evaluateScene(compileScene(base(script, { ...set, ...extra }), { characters: { stick } }), 0.5).nodes.map((n) => n.key);
    const at = (p: string) => keys.findIndex((k) => k.startsWith(p));
    return { keys, at };
  };

  for (const type of ["speedLines", "focusLines"] as const) {
    it(`${type}: behind the actors (over the set) by default`, () => {
      const { at } = order([{ at: 0, action: "fx", type }]);
      expect(at("fx-")).toBeGreaterThan(at("layer-sky"));
      expect(at("fx-")).toBeLessThan(at("actor-a"));
      // A foreground layer above the actors stays on top of the lines.
      expect(at("fx-")).toBeLessThan(at("layer-bush"));
    });

    it(`${type}: over everything with layer "over"`, () => {
      const { at } = order([{ at: 0, action: "fx", type, layer: "over" }]);
      expect(at("fx-")).toBeGreaterThan(at("actor-a"));
      expect(at("fx-")).toBeGreaterThan(at("layer-bush"));
    });
  }

  it("replace paints a backdrop over the whole frame under the actors", () => {
    const s = compileScene(base([{ at: 0, action: "fx", type: "speedLines", layer: "replace", color: "#102030", x: 600, y: 100 }], set), { characters: { stick } });
    const nodes = evaluateScene(s, 0.5).nodes;
    const i = nodes.findIndex((n) => n.key.startsWith("fx-"));
    expect(i).toBeGreaterThan(nodes.findIndex((n) => n.key === "layer-sky"));
    expect(i).toBeLessThan(nodes.findIndex((n) => n.key === "actor-a"));
    const node = nodes[i] as { markup: string; transform: number[] };
    // The backdrop covers the frame wherever the lines' origin is: (0, 0)–(800, 400) on screen.
    const m = node.markup.match(/<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="#102030"/);
    expect(m).not.toBeNull();
    const [x, y, w, h] = m!.slice(1).map(Number);
    const [, , , , tx, ty] = node.transform;
    expect([x + tx, y + ty, w, h]).toEqual([0, 0, 800, 400]);
    // focusLines: the backdrop is the fill (white by default).
    const f2 = evaluateScene(compileScene(base([{ at: 0, action: "fx", type: "focusLines", layer: "replace" }], set), { characters: { stick } }), 0.5).nodes.find((n) => n.key.startsWith("fx-")) as { markup: string };
    expect(f2.markup).toContain('fill="#ffffff"');
  });

  it("with an actor, sits just behind that actor only", () => {
    const doc = base([{ at: 0, action: "fx", type: "speedLines", actor: "b" }], set);
    doc.actors = [{ id: "a", character: "stick", x: 100, y: 380, z: 0 }, { id: "b", character: "stick", x: 400, y: 380, z: 2 }];
    const keys = evaluateScene(compileScene(doc, { characters: { stick } }), 0.5).nodes.map((n) => n.key);
    const fx = keys.findIndex((k) => k.startsWith("fx-"));
    expect(fx).toBeGreaterThan(keys.indexOf("actor-a"));
    expect(fx).toBeLessThan(keys.indexOf("actor-b"));
  });

  it("only speed and focus lines take a layer", () => {
    const r = validateScene(base([{ at: 0, action: "fx", type: "burst", layer: "over" }]), { characters: { stick } });
    expect(r.ok).toBe(false);
    expect(r.issues[0].message).toContain("has no layer");
  });
});

describe("burst: at the contact point", () => {
  const at = (fx: Record<string, unknown>, extra: Partial<SceneDoc> = {}) => {
    const s = compileScene(base([{ at: 0, action: "fx", type: "burst", ...fx } as NonNullable<SceneDoc["script"]>[number]], extra), { characters: { stick } });
    const n = evaluateScene(s, 0.1).nodes.find((x) => x.key.startsWith("fx-")) as { transform: number[] };
    return [n.transform[4], n.transform[5]];
  };

  it("defaults to the chest (body), below the head", () => {
    // stick: head anchor at (0, -150), the actor's feet at (100, 380): the chest is 60 % of the way up.
    const [x, y] = at({ actor: "a" });
    expect(x).toBeCloseTo(100, 0);
    expect(y).toBeCloseTo(380 - 150 * 0.6, 0);
    expect(at({ actor: "a", anchor: "head" })[1]).toBeCloseTo(230, 0);
  });

  it("anchors at an actor's anchor (a hand), a scene point or a prop", () => {
    const [hx, hy] = at({ actor: "a", anchor: "hand" });
    expect(hx).toBeCloseTo(180, 0);
    expect(hy).toBeCloseTo(270, 0);
    expect(at({ x: 500, y: 120 })).toEqual([500, 120]);
    const [px, py] = at({ prop: "bag" }, { props: [{ id: "bag", art: "<rect width='10' height='10'/>", x: 640, y: 300 }] });
    expect(px).toBeCloseTo(640, 0);
    expect(py).toBeCloseTo(300, 0);
  });

  it("stays about a head across (never covers a whole character)", () => {
    const svg = fxMarkup("burst", 1, 0.35, { color: "#000", seed: 3 });
    const scale = Number(svg.match(/scale\(([\d.]+)\)/)![1]);
    const r = Math.max(...[...svg.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => Math.hypot(Number(m[1]), Number(m[2])))) * scale;
    expect(r).toBeLessThan(140);
  });

  it("accepts the body pseudo-anchor on any effect", () => {
    expect(validateScene(base([{ at: 0, actor: "a", action: "fx", type: "impact", anchor: "body" }]), { characters: { stick } }).ok).toBe(true);
  });
});

describe("aura: animated flame", () => {
  const style = { color: "#000", seed: 42 };
  const numbers = (s: string) => [...s.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

  it("is deterministic: the same t gives the same markup", () => {
    expect(fxMarkup("aura", 0.4, 1.2, style)).toBe(fxMarkup("aura", 0.4, 1.2, style));
    expect(fxMarkup("aura", 0.4, 1.2, style)).not.toBe(fxMarkup("aura", 0.4, 1.25, style));
    const s = compileScene(base([{ at: 0, actor: "a", action: "fx", type: "aura" }]), { characters: { stick } });
    expect(JSON.stringify(evaluateScene(s, 1.3))).toBe(JSON.stringify(evaluateScene(s, 1.3)));
  });

  it("is smooth curves with a soft glow, drawn behind its actor from the feet", () => {
    const svg = fxMarkup("aura", 0.5, 1.5, style);
    expect(svg).toContain(" C");
    expect(svg).not.toMatch(/ L-?\d/);
    expect(svg).toContain("feGaussianBlur");
    expect(svg).toContain("radialGradient");
    const s = compileScene(base([{ at: 0, actor: "a", action: "fx", type: "aura" }]), { characters: { stick } });
    const nodes = evaluateScene(s, 1).nodes;
    const i = nodes.findIndex((n) => n.key.startsWith("fx-"));
    expect(i).toBeLessThan(nodes.findIndex((n) => n.key === "actor-a"));
    // Default anchor: the feet (origin).
    expect((nodes[i] as { transform: number[] }).transform.slice(4)).toEqual([100, 380]);
  });

  it("flickers smoothly: a frame apart, the flames move a little, not to a new random shape", () => {
    // The flames (the outer and middle layers; the wisps are born invisible and fade away) keep
    // their structure frame to frame (same number of coordinates), each point moving a few units.
    const flames = (t: number) => numbers([...fxMarkup("aura", 0.4, t, style).matchAll(/<path d="([^"]+)" fill="[^"]+"\/>/g)].map((m) => m[1]).join(" "));
    let worst = 0;
    for (let k = 0; k < 30; k++) {
      const t = 0.6 + k / 30;
      const a = flames(t), b = flames(t + 1 / 30);
      expect(a.length).toBeGreaterThan(100);
      expect(b.length).toBe(a.length);
      worst = Math.max(worst, ...a.map((v, i) => Math.abs(v - b[i])));
    }
    expect(worst).toBeLessThan(25);
  });
});

describe("camera follow", () => {
  it("tracks a walking actor with smoothing and releases it", () => {
    const doc = base(
      [
        { at: 0, actor: "a", action: "walkTo", x: 700, duration: 3 },
        { at: 0, action: "camera", follow: "a", offset: [50, 0], lag: 0.2 },
        { at: 3.2, action: "camera", follow: null },
      ],
      { camera: { x: 400, y: 200 } },
    );
    const s = compileScene(doc, { characters: { stick } });
    const xAt = (t: number) => cameraAt(s, t).x;
    expect(xAt(0)).toBeCloseTo(400); // follow blends in
    expect(xAt(2)).toBeGreaterThan(400);
    expect(xAt(1.5)).toBeLessThan(xAt(2.5));
    // Released: the camera holds where it is (director model), it does not jump back.
    expect(xAt(3.9)).toBeCloseTo(xAt(3.2), 3);
  });

  it("starts moves from wherever the camera actually is (no jumps after rigs)", () => {
    const doc = base(
      [
        { at: 0, actor: "a", action: "walkTo", x: 700, duration: 2 },
        { at: 0, action: "camera", follow: "a", lag: 0, blend: 0 },
        { at: 2.5, action: "camera", x: 100, duration: 1, ease: "linear" },
      ],
      { camera: { x: 400, y: 200 } },
    );
    const s = compileScene(doc, { characters: { stick } });
    const before = cameraAt(s, 2.49).x;
    const after = cameraAt(s, 2.51).x;
    expect(Math.abs(after - before)).toBeLessThan(15);
    expect(cameraAt(s, 3.6).x).toBeCloseTo(100);
  });
});

describe("speech balloons", () => {
  it("wraps text into balanced lines", () => {
    expect(wrapSpeech("Have you seen my dog?")).toEqual(["Have you", "seen my dog?"]);
    expect(wrapSpeech("Woof!")).toEqual(["Woof!"]);
    expect(wrapSpeech("one\ntwo three")).toEqual(["one", "two three"]);
    expect(wrapSpeech("A little white one, with a paper ball? He went that way!").every((l) => l.length <= 20)).toBe(true);
  });

  it("draws a balloon over the speaker that never mirrors and leans the way the speaker faces", () => {
    const at = (flip: boolean) => {
      const doc = base([{ at: 0, actor: "a", action: "fx", type: "speech", text: "Hello & <bye>", duration: 2 }]);
      doc.actors![0].flip = flip;
      return evaluateScene(compileScene(doc, { characters: { stick } }), 1).nodes.find((n) => n.key.startsWith("fx-")) as { transform: number[]; markup: string };
    };
    const right = at(false), left = at(true);
    expect(right.transform[0]).toBeGreaterThan(0);
    expect(left.transform[0]).toBeGreaterThan(0);
    expect(right.markup).toContain("Hello &amp; &lt;bye&gt;");
    // The text sits in front of the speaker: right of the anchor facing right, left facing left.
    const textX = (m: string) => Number(/<text x="(-?[\d.]+)"/.exec(m)![1]);
    expect(textX(right.markup)).toBeGreaterThan(0);
    expect(textX(left.markup)).toBeLessThan(0);
  });

  it("sizes a balloon from its letters: capitals are wider, the shout's spikes clear the text", () => {
    const burst = (text: string) => {
      const m = fxMarkup("speech", 0.5, 1, { color: "#000", variant: "shout", text, duration: 2, seed: 1 });
      const pts = [...m.matchAll(/<path d="M([^"]+) Z" fill="#ffffff"/g)].at(-1)![1].split(" L").map((p) => p.split(" ").map(Number));
      const cx = Number(/<text x="(-?[\d.]+)"/.exec(m)![1]);
      const ys = pts.map((p) => p[1]);
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      // The narrowest valley level with the text (within 20 px of its middle line).
      const inner = Math.min(...pts.filter((p) => Math.abs(p[1] - cy) < 20).map((p) => Math.abs(p[0] - cx)));
      return { width: Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])), inner };
    };
    const caps = burst("HANG ON, COMMA!"), lower = burst("hang on, comma!");
    expect(caps.width).toBeGreaterThan(lower.width * 1.1);
    // 15 heavy capitals at 40 px are about 380 px wide: the spikes stay outside them.
    expect(caps.inner).toBeGreaterThan(190);
  });

  it("takes the say, think and shout looks and rejects others", () => {
    for (const style of ["say", "think", "shout"]) {
      expect(validateScene(base([{ at: 0, actor: "a", action: "fx", type: "speech", text: "Hi", style }]), { characters: { stick } }).ok).toBe(true);
    }
    const bad = validateScene(base([{ at: 0, actor: "a", action: "fx", type: "speech", text: "Hi", style: "title" }]), { characters: { stick } });
    expect(bad.ok).toBe(false);
    expect(bad.issues[0].message).toContain("not a balloon look");
    expect(validateScene(base([{ at: 0, action: "fx", type: "impactFrame", style: "shout" }]), { characters: { stick } }).ok).toBe(false);
  });

  it("shows a say's text in a balloon for the length of the line", () => {
    const s = compileScene(base([{ at: 1, actor: "a", action: "say", text: "Comma, wait!", duration: 1.2, bubble: "shout" }]), { characters: { stick } });
    const balloon = (t: number) => evaluateScene(s, t).nodes.find((n) => n.key.startsWith("fx-")) as { markup: string } | undefined;
    expect(balloon(0.9)).toBeUndefined();
    expect(balloon(1.5)!.markup).toContain("Comma, wait!");
    expect(balloon(2.6)).toBeDefined();
    expect(balloon(2.8)).toBeUndefined();
    const r = validateScene(base([{ at: 0, actor: "a", action: "say", cues: [{ start: 0, end: 1, value: "B" }], bubble: true }]), { characters: { stick } });
    expect(r.ok).toBe(false);
    expect(r.issues[0].message).toContain("needs the line's `text`");
  });
});
