import { describe, expect, it } from "vitest";
import {
  EFFECT_TYPES,
  PARTICLE_PRESETS,
  PARTICLE_SHAPES,
  type EmitterState,
  type SceneDoc,
  compileParticles,
  compileScene,
  evaluateScene,
  frameToSVG,
  fxMarkup,
  particlesMarkup,
  resolveParticleSettings,
  validateScene,
} from "../src";
import { stick } from "./fixtures";

const base = (script: SceneDoc["script"], extra: Partial<SceneDoc> = {}): SceneDoc => ({
  format: "toon-scene",
  version: 1,
  width: 800,
  height: 400,
  fps: 24,
  duration: 4,
  characters: { stick: "x" },
  actors: [{ id: "a", character: "stick", x: 200, y: 380 }],
  script,
  ...extra,
});
const scene = (script: SceneDoc["script"], extra: Partial<SceneDoc> = {}) => compileScene(base(script, extra), { characters: { stick } });
const node = (s: ReturnType<typeof scene>, t: number) => evaluateScene(s, t).nodes.find((n) => n.key.startsWith("particles")) as { key: string; markup: string; transform?: number[] } | undefined;
const still: (ts: number) => EmitterState = () => ({ at: [0, 0], velocity: [0, 0], flip: false });
const env = { width: 800, height: 400, duration: 4 };
/** Circle centres in a particle markup ("M{x - r} {y}a{r} …"). */
const circles = (markup: string) => [...markup.matchAll(/M(-?[\d.]+) (-?[\d.]+)a(-?[\d.]+) /g)].map((m) => ({ x: Number(m[1]) + Number(m[3]), y: Number(m[2]), r: Number(m[3]) }));

describe("particles", () => {
  it("renders every preset and shape without NaN", () => {
    for (const preset of PARTICLE_PRESETS) {
      // (A dust trail only kicks up dust while its emitter moves.)
      const s = scene([{ at: 0, action: "particles", preset, x: 400, y: 200, ...(preset === "dustTrail" ? { whenMoving: false } : {}) }]);
      for (const t of [0.05, 0.5, 1.5, 3.9]) expect(frameToSVG(evaluateScene(s, t))).not.toContain("NaN");
      expect(node(s, 0.3)?.markup.length ?? 0, preset).toBeGreaterThan(20);
    }
    for (const shape of PARTICLE_SHAPES) {
      const e = compileParticles({ at: 0, shape, rate: 30, spin: 90, sway: 10, x: 0, y: 0, ink: "#000" }, 0, env);
      const m = particlesMarkup(e, 0.5, still);
      expect(m, shape).not.toContain("NaN");
      expect(m.length, shape).toBeGreaterThan(20);
    }
  });

  it("is a pure function of time: frames out of order match frames in order", () => {
    const script: SceneDoc["script"] = [
      { at: 0, actor: "a", action: "walkTo", x: 700, speed: 400 },
      { at: 0, action: "particles", preset: "dustTrail", actor: "a" },
      { at: 0.5, action: "particles", preset: "debris", x: 400, y: 380 },
      { at: 0, action: "particles", preset: "rain" },
    ];
    const times = Array.from({ length: 30 }, (_, i) => i / 10);
    const inOrder = scene(script);
    const a = times.map((t) => frameToSVG(evaluateScene(inOrder, t)));
    const shuffled = scene(script);
    const order = [...times.keys()].sort((x, y) => ((x * 7919) % 31) - ((y * 7919) % 31));
    const b: string[] = [];
    for (const i of order) b[i] = frameToSVG(evaluateScene(shuffled, times[i]));
    expect(b).toEqual(a);
  });

  it("bursts a fixed count at once and emits at a rate, capped by max", () => {
    const burst = compileParticles({ at: 1, burst: 12, shape: "circle", lifetime: 2, x: 0, y: 0 }, 0, env);
    expect(circles(particlesMarkup(burst, 1.5, still))).toHaveLength(12);
    expect(particlesMarkup(burst, 0.5, still)).toBe("");
    expect(particlesMarkup(burst, 3.5, still)).toBe("");
    const rate = compileParticles({ at: 0, rate: 20, lifetime: 1, shape: "circle", opacity: 1, x: 0, y: 0 }, 0, env);
    // Alive at t ≥ lifetime: rate × lifetime.
    expect(Math.abs(circles(particlesMarkup(rate, 2, still)).length - 20)).toBeLessThanOrEqual(1);
    const capped = compileParticles({ at: 0, rate: 200, max: 30, lifetime: 1, shape: "circle", opacity: 1, x: 0, y: 0 }, 0, env);
    expect(circles(particlesMarkup(capped, 2, still)).length).toBeLessThanOrEqual(31);
  });

  it("prewarm starts with particles already spread over their lifetime", () => {
    const e = compileParticles({ at: 0, rate: 20, lifetime: 1, prewarm: true, shape: "circle", opacity: 1, x: 0, y: 0 }, 0, env);
    expect(circles(particlesMarkup(e, 0, still)).length).toBeGreaterThanOrEqual(18);
  });

  it("follows gravity, wind and drag in closed form", () => {
    // One particle shot right at 100 px/s, no drag, gravity 200: x = 100 t, y = 100 t².
    const e = compileParticles({ at: 0, burst: 1, shape: "circle", direction: 0, spread: 0, speed: 100, gravity: 200, lifetime: 5, opacity: 1, vary: 0, x: 0, y: 0 }, 0, env);
    const [p] = circles(particlesMarkup(e, 1, still));
    expect(p.x).toBeCloseTo(100 - 100 * 0.03, -1);
    expect(p.y).toBeGreaterThan(80);
    // With drag, a particle drifts towards the wind speed.
    const w = compileParticles({ at: 0, burst: 1, shape: "circle", speed: 0, wind: 50, drag: 5, lifetime: 20, opacity: 1, vary: 0, x: 0, y: 0 }, 0, env);
    const a = circles(particlesMarkup(w, 10, still))[0].x, b = circles(particlesMarkup(w, 11, still))[0].x;
    expect(b - a).toBeCloseTo(50, 0);
  });

  it("bounces, stops or dies on the ground plane", () => {
    const opts = { at: 0, burst: 20, shape: "circle" as const, speed: [100, 300] as [number, number], spread: 90, gravity: 1500, lifetime: 6, opacity: 1, x: 0, y: 0, ground: 100 };
    const stop = compileParticles({ ...opts, onGround: "stop" }, 0, env);
    for (const p of circles(particlesMarkup(stop, 4, still))) expect(p.y).toBeCloseTo(100, 0);
    const bounce = compileParticles({ ...opts, onGround: "bounce", bounce: 0.5 }, 0, env);
    const settled = circles(particlesMarkup(bounce, 5, still));
    expect(settled).toHaveLength(20);
    for (const p of settled) expect(p.y).toBeLessThanOrEqual(100.1);
    const die = compileParticles({ ...opts, onGround: "die" }, 0, env);
    expect(circles(particlesMarkup(die, 4, still))).toHaveLength(0);
  });

  it("leaves world-space particles behind a moving actor, only while it moves", () => {
    const s = scene([
      { at: 1, actor: "a", action: "walkTo", x: 700, duration: 1.5 },
      { at: 0, action: "particles", preset: "dustTrail", actor: "a" },
    ]);
    expect(node(s, 0.8)).toBeUndefined();
    const n = node(s, 2)!;
    expect(n.markup.length).toBeGreaterThan(50);
    // World space: drawn through the camera, and behind the actor (it is attached to it).
    expect(n.transform).toBeDefined();
    const nodes = evaluateScene(s, 2).nodes.map((x) => x.key);
    expect(nodes.indexOf(n.key)).toBeLessThan(nodes.findIndex((k) => k.startsWith("actor-a") || k.startsWith("a/") || k === "a"));
  });

  it("draws screen-space particles fixed to the frame, over the actors by default", () => {
    const s = scene([{ at: 0, action: "particles", preset: "snow" }], { camera: { x: 600, zoom: 2 } });
    const n = node(s, 1)!;
    expect(n.transform).toBeUndefined();
    const keys = evaluateScene(s, 1).nodes.map((x) => x.key);
    expect(keys.indexOf(n.key)).toBe(keys.length - 1);
  });

  it("leaves out particles far outside the frame", () => {
    const e = compileParticles({ at: 0, burst: 50, shape: "circle", spread: 360, speed: 400, lifetime: 5, opacity: 1, x: 0, y: 0 }, 0, env);
    const all = circles(particlesMarkup(e, 3, still)).length;
    const seen = circles(particlesMarkup(e, 3, still, [-50, -50, 50, 50])).length;
    expect(all).toBe(50);
    expect(seen).toBeLessThan(all);
  });

  it("resolves presets with overrides and scale", () => {
    const s = resolveParticleSettings({ preset: "sparks", color: "#00ff00", scale: 2 });
    expect(s.color).toEqual(["#00ff00"]);
    expect(s.size[0]).toBe(16);
    expect(s.burst).toBe(28);
    expect(resolveParticleSettings({ ink: "none", preset: "debris" }).ink).toBeUndefined();
  });

  it("validates attachment and space", () => {
    const bad = (a: SceneDoc["script"]) => validateScene(base(a), { characters: { stick } });
    expect(bad([{ at: 0, action: "particles", preset: "sparks", actor: "a", anchor: "tail" }]).issues[0].message).toContain('unknown anchor "tail"');
    expect(bad([{ at: 0, action: "particles", preset: "rain", actor: "a", space: "screen" }]).issues[0].message).toContain("screen");
    expect(bad([{ at: 0, action: "particles", preset: "sparks", space: "local" }]).issues[0].message).toContain("local");
    expect(bad([{ at: 0, action: "particles", preset: "sparks", prop: "nope" }]).issues[0].message).toContain('unknown prop "nope"');
    expect(bad([{ at: 0, action: "particles", preset: "sparks", actor: "a", anchor: "hand" }]).ok).toBe(true);
  });
});

describe("effects library", () => {
  it("renders every effect across its life, deterministically", () => {
    for (const type of EFFECT_TYPES) {
      for (const u of [0, 0.05, 0.2, 0.5, 0.8, 1]) {
        const a = fxMarkup(type, u, u * 1.5, { color: "#1D2833", seed: 3, duration: 1.5, to: [300, -50] });
        expect(a).not.toContain("NaN");
        expect(fxMarkup(type, u, u * 1.5, { color: "#1D2833", seed: 3, duration: 1.5, to: [300, -50] })).toBe(a);
      }
      expect(fxMarkup(type, 0.4, 0.6, { color: "#1D2833", seed: 3, duration: 1.5 }).length, type).toBeGreaterThan(50);
    }
  });

  it("aims a beam at another actor", () => {
    const doc = base([{ at: 0, action: "fx", type: "beam", actor: "a", to: "b", duration: 1 }]);
    doc.actors!.push({ id: "b", character: "stick", x: 600, y: 380, flip: true });
    const s = compileScene(doc, { characters: { stick } });
    const fx = evaluateScene(s, 0.6).nodes.find((n) => n.key.startsWith("fx-")) as { markup: string };
    // The beam's group is turned towards b (about horizontal: both chests at one height).
    const rot = Number(/rotate\((-?[\d.]+)\)/.exec(fx.markup)![1]);
    expect(Math.abs(rot)).toBeLessThan(5);
  });

  it("puts a magic circle behind its actor and fire over it", () => {
    const s = scene([
      { at: 0, actor: "a", action: "fx", type: "magicCircle" },
      { at: 0, actor: "a", action: "fx", type: "fire", layer: "over" },
    ]);
    const keys = evaluateScene(s, 1).nodes.map((n) => n.key);
    const fx = keys.filter((k) => k.startsWith("fx-"));
    const actorAt = keys.findIndex((k) => !k.startsWith("fx-") && !k.startsWith("layer-"));
    expect(keys.indexOf(fx[0])).toBeLessThan(actorAt);
    expect(keys.indexOf(fx[1])).toBeGreaterThan(actorAt);
  });

  it("validates layers and targets", () => {
    const bad = (a: SceneDoc["script"]) => validateScene(base(a), { characters: { stick } });
    expect(bad([{ at: 0, action: "fx", type: "fire", layer: "replace", x: 1, y: 1 }]).issues[0].message).toContain("behind");
    expect(bad([{ at: 0, action: "fx", type: "beam", actor: "a", to: "zed" }]).issues[0].message).toContain('unknown target "zed"');
    expect(bad([{ at: 0, action: "fx", type: "smoke", layer: "behind", x: 10, y: 10 }]).ok).toBe(true);
  });
});
