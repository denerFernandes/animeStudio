import { mixColor } from "./keyframes";
import { DEG, type Vec2, clamp, hashString, seededRandom } from "./math";

/**
 * Deterministic particles: emitters whose every particle is a pure function of its index and of
 * time. Particle `i` gets its spawn time, start point, velocity, life, size, spin… from a PRNG
 * seeded with (emitter seed, i); its path is closed-form motion under gravity, wind and linear drag
 * (`v' = g + drag · (wind − v)`), with the ground hits (bounce / stop / die) solved once per
 * particle and remembered. So any frame can be computed on its own, out of order, and is identical
 * to the frame computed in sequence; only the particles alive at `t` are visited (O(alive)).
 *
 * Particles are drawn in the engine's flat style: flat fills, ink outlines on the bigger shapes,
 * one `<path>` per colour and opacity step (hundreds of rain drops are a handful of elements).
 */

export const PARTICLE_SHAPES = ["circle", "streak", "drop", "flake", "leaf", "confetti", "spark", "debris", "puff", "bubble"] as const;
export type ParticleShape = (typeof PARTICLE_SHAPES)[number];
export const PARTICLE_PRESETS = ["dustTrail", "sparks", "debris", "rain", "snow", "leaves", "confetti", "smoke", "bubbles"] as const;
export type ParticlePreset = (typeof PARTICLE_PRESETS)[number];
/** Where particles are born: one point, along a horizontal line `width` long, or in a `width` × `height` box. */
export const PARTICLE_EMITTERS = ["point", "line", "area"] as const;
export type ParticleEmitter = (typeof PARTICLE_EMITTERS)[number];
/**
 * `world`: particles are left in the scene where they were born (a dust trail stays behind a runner);
 * `local`: they move with their emitter (sparks around a moving hand);
 * `screen`: fixed to the frame, never moved by the camera (rain or snow over the picture).
 */
export const PARTICLE_SPACES = ["world", "local", "screen"] as const;
export type ParticleSpace = (typeof PARTICLE_SPACES)[number];
/** `behind` the actors (just under the actor it is attached to) or `over` them. */
export const PARTICLE_LAYERS = ["behind", "over"] as const;
export type ParticleLayer = (typeof PARTICLE_LAYERS)[number];
/** What a particle does when it reaches the ground plane. */
export const PARTICLE_GROUND_MODES = ["bounce", "stop", "die"] as const;
export type ParticleGroundMode = (typeof PARTICLE_GROUND_MODES)[number];

/** Most particles one emitter ever emits (a runaway `rate × duration` is cut here). */
export const PARTICLE_MAX_TOTAL = 100_000;
/** Default cap on the particles of one emitter alive at once (`max`). */
export const PARTICLE_MAX_ALIVE = 2000;
/** How long a rain drop's splash lasts (s). */
const SPLASH_TIME = 0.16;

/** An emitter's settings with every default filled in (presets merged, user fields on top). */
export interface ParticleSettings {
  shape: ParticleShape;
  emitter: ParticleEmitter;
  /** Emitter extent: the line's length / the area's width, and the area's height (px). */
  width: number;
  height: number;
  /** Particles per second while emitting. */
  rate: number;
  /** Particles born at once at the start. */
  burst: number;
  /** Cap on particles alive at once: the rate is lowered so that `rate × lifetime ≤ max`. */
  max: number;
  /** Start as if it had been emitting for a whole lifetime already (rain already falling). */
  prewarm: boolean;
  /** Life of a particle, seconds: [min, max]. */
  lifetime: [number, number];
  /** Launch speed, px/s: [min, max]. */
  speed: [number, number];
  /** Launch direction, degrees: 0 = right, 90 = down, -90 = up (mirrored on an actor facing left). */
  direction: number;
  /** Width of the launch cone, degrees (360 = every way). */
  spread: number;
  /** Acceleration, px/s² (y down). */
  gravity: Vec2;
  /** Air velocity, px/s: with drag particles drift towards it; without, it adds to their velocity. */
  wind: Vec2;
  /** Linear drag, 1/s (0 = none). */
  drag: number;
  /** Particle size over its life (px; evenly spaced stops, linearly interpolated): a radius for round shapes. */
  size: number[];
  /** Random size variation per particle (0..1: ±). */
  vary: number;
  /** Opacity over life (stops). */
  opacity: number[];
  /** Colour over life (stops; hex colours blend). */
  color: string[];
  /** One colour picked per particle (overrides `color`). */
  palette?: string[];
  /** Outline colour (none when absent). */
  ink?: string;
  inkWidth: number;
  /** Initial rotation, degrees: [min, max]. */
  rotation: [number, number];
  /** Spin, degrees/s: [min, max]. */
  spin: [number, number];
  /** Side-to-side flutter amplitude (px) and its rate (Hz). */
  sway: number;
  swayRate: number;
  /**
   * Ground plane (in the emitter's space: scene y for `world`, screen y for `screen`): a y, a range
   * (each particle draws its own — rain landing at different depths) or `origin` (the emitter's y
   * when the particle was born, or the scene's `world.ground`).
   */
  ground?: number | [number, number] | "origin";
  onGround: ParticleGroundMode;
  /** Bounce restitution (0..1) and the share of sideways speed kept at each bounce. */
  bounce: number;
  friction: number;
  /** A little splash where a particle dies on the ground. */
  splash: boolean;
  /** Share of the emitter's own velocity given to a newborn particle (negative: kicked back). */
  inherit: number;
  /** Only emit while the emitter moves faster than this (px/s; 0 = always). */
  whenMoving: number;
  space: ParticleSpace;
  layer: ParticleLayer;
}

const BASE: ParticleSettings = {
  shape: "circle",
  emitter: "point",
  width: 0,
  height: 0,
  rate: 0,
  burst: 0,
  max: PARTICLE_MAX_ALIVE,
  prewarm: false,
  lifetime: [1, 1.5],
  speed: [80, 160],
  direction: -90,
  spread: 40,
  gravity: [0, 0],
  wind: [0, 0],
  drag: 0,
  size: [6],
  vary: 0.3,
  opacity: [1, 1, 0],
  color: ["#ffffff"],
  inkWidth: 2.5,
  rotation: [0, 360],
  spin: [0, 0],
  sway: 0,
  swayRate: 0.5,
  onGround: "bounce",
  bounce: 0.4,
  friction: 0.6,
  splash: false,
  inherit: 0,
  whenMoving: 0,
  space: "world",
  layer: "over",
};

const INK = "#1D2833";

/**
 * The presets, in px of a 1920 × 1080 scene. Weather presets (`rain`, `snow`, `leaves`) fill the
 * frame in screen space by default, already falling when they start (`prewarm`).
 */
export const PARTICLE_PRESET_SETTINGS: Record<ParticlePreset, Partial<ParticleSettings>> = {
  // Puffs kicked up at a runner's feet, left behind and drifting up as they grow and fade.
  dustTrail: {
    shape: "puff", emitter: "line", width: 50, rate: 22, whenMoving: 60, inherit: -0.12, lifetime: [0.45, 0.75], speed: [20, 60], direction: -90, spread: 80,
    gravity: [0, -40], drag: 2.5, size: [12, 30, 40], vary: 0.35, opacity: [0.95, 0.85, 0], color: ["#f1e6d2"], ink: "#a8977a", inkWidth: 2.5, layer: "behind",
  },
  // A spray of hot sparks from a hit or a grinder: white-hot streaks cooling to orange, falling.
  sparks: {
    shape: "spark", burst: 28, rate: 0, lifetime: [0.25, 0.6], speed: [350, 950], direction: -90, spread: 360, gravity: [0, 1400], drag: 2.2,
    size: [8, 6, 2.5], vary: 0.4, opacity: [1, 1, 0], color: ["#ffffff", "#ffe066", "#ff7a1a"], layer: "over",
  },
  // Chunks of rubble thrown up, tumbling, bouncing on the ground and settling, then fading.
  debris: {
    shape: "debris", burst: 14, rate: 0, lifetime: [1.8, 2.6], speed: [280, 760], direction: -90, spread: 110, gravity: [0, 1800], drag: 0.3,
    size: [16], vary: 0.5, opacity: [1, 1, 1, 1, 0], palette: ["#8a7f72", "#6f655b", "#a59a8b", "#5a5048"], ink: INK, inkWidth: 2.5,
    spin: [-540, 540], ground: "origin", onGround: "bounce", bounce: 0.35, friction: 0.55, layer: "over",
  },
  // Slanted streaks over the frame, landing at different depths in the lower part with a splash.
  rain: {
    shape: "streak", emitter: "line", rate: 340, prewarm: true, lifetime: [2, 2], speed: [1500, 1800], direction: 100, spread: 2, size: [3], vary: 0.3,
    opacity: [0.8], color: ["#f2f8ff"], onGround: "die", splash: true, space: "screen", layer: "over", max: 4000,
  },
  // Soft round flakes drifting down and swaying.
  snow: {
    shape: "flake", emitter: "line", rate: 40, prewarm: true, lifetime: [16, 22], speed: [60, 120], direction: 90, spread: 25, size: [5], vary: 0.55,
    opacity: [1], color: ["#ffffff"], sway: 30, swayRate: 0.5, onGround: "die", space: "screen", layer: "over",
  },
  // Autumn leaves fluttering down, turning over.
  leaves: {
    shape: "leaf", emitter: "line", rate: 3, prewarm: true, lifetime: [12, 16], speed: [70, 120], direction: 92, spread: 30, wind: [40, 0], size: [18], vary: 0.3,
    opacity: [1], palette: ["#e8833a", "#d9542b", "#f2b13d", "#9fbf4a"], ink: INK, inkWidth: 2, spin: [-90, 90], sway: 60, swayRate: 0.4,
    onGround: "die", space: "screen", layer: "over",
  },
  // A party popper: bright paper bits shot up, fluttering down, flipping over.
  confetti: {
    shape: "confetti", burst: 140, rate: 0, lifetime: [3, 4.5], speed: [800, 1400], direction: -90, spread: 70, gravity: [0, 520], drag: 1.5, sway: 25, swayRate: 1.2, ground: "origin", onGround: "stop",
    size: [9], vary: 0.3, opacity: [1, 1, 1, 0], palette: ["#ff4f6d", "#ffc93c", "#2ec4b6", "#4f8cff", "#a66bff", "#ff8a3d"], spin: [-720, 720], layer: "over",
  },
  // Puffs of smoke rising from a chimney or a fire, billowing out and thinning away.
  smoke: {
    shape: "puff", rate: 5, lifetime: [2.6, 3.4], speed: [90, 140], direction: -90, spread: 35, gravity: [0, -60], wind: [30, 0], drag: 0.5,
    size: [16, 44, 64, 34], vary: 0.25, opacity: [1, 1, 1, 0.7, 0], color: ["#f2f2f5", "#c9c9d2"], ink: "#7d7d8c", inkWidth: 2.5, layer: "over",
  },
  // Bubbles wobbling up.
  bubbles: {
    shape: "bubble", rate: 4, lifetime: [2.2, 3.4], speed: [60, 110], direction: -90, spread: 20, gravity: [0, -30], drag: 0.5, sway: 14, swayRate: 1,
    size: [15], vary: 0.5, opacity: [0.95, 0.95, 0.95, 0], color: ["#cfeeff"], ink: "#f2fbff", inkWidth: 3, layer: "over",
  },
};

/** The user's fields of a `particles` action (see FORMAT §3.4b). */
export interface ParticlesOptions {
  preset?: ParticlePreset;
  shape?: ParticleShape;
  emitter?: ParticleEmitter;
  width?: number;
  height?: number;
  rate?: number;
  burst?: number;
  max?: number;
  prewarm?: boolean;
  lifetime?: number | [number, number];
  speed?: number | [number, number];
  direction?: number;
  spread?: number;
  gravity?: number | Vec2;
  wind?: number | Vec2;
  drag?: number;
  size?: number | number[];
  vary?: number;
  opacity?: number | number[];
  color?: string | string[];
  palette?: string[];
  ink?: string;
  inkWidth?: number;
  rotation?: number | [number, number];
  spin?: number | [number, number];
  sway?: number;
  swayRate?: number;
  ground?: number | [number, number] | boolean;
  onGround?: ParticleGroundMode;
  bounce?: number;
  friction?: number;
  splash?: boolean;
  inherit?: number;
  whenMoving?: boolean | number;
  space?: ParticleSpace;
  layer?: ParticleLayer;
  scale?: number;
}

const range = (v: number | [number, number]): [number, number] => (typeof v === "number" ? [v, v] : [Math.min(v[0], v[1]), Math.max(v[0], v[1])]);
const vec = (v: number | Vec2, horizontal: boolean): Vec2 => (typeof v === "number" ? (horizontal ? [v, 0] : [0, v]) : v);
const stops = <T>(v: T | T[]): T[] => (Array.isArray(v) ? (v.length ? v : []) : [v]);

/**
 * Merges a preset and the user's fields into full settings. `scale` multiplies every length (sizes,
 * speeds, gravity, the emitter) so a preset can be resized as a whole.
 */
export function resolveParticleSettings(o: ParticlesOptions): ParticleSettings {
  const s: ParticleSettings = { ...BASE, ...(o.preset ? PARTICLE_PRESET_SETTINGS[o.preset] : {}) };
  if (o.shape) s.shape = o.shape;
  if (o.emitter) s.emitter = o.emitter;
  if (o.width !== undefined) s.width = o.width;
  if (o.height !== undefined) s.height = o.height;
  if (o.emitter && o.width === undefined && o.emitter !== "point" && !s.width) s.width = 200;
  if (o.emitter === "area" && o.height === undefined && !s.height) s.height = 200;
  if (o.rate !== undefined) s.rate = o.rate;
  if (o.burst !== undefined) s.burst = o.burst;
  if (o.max !== undefined) s.max = o.max;
  if (o.prewarm !== undefined) s.prewarm = o.prewarm;
  if (o.lifetime !== undefined) s.lifetime = range(o.lifetime);
  if (o.speed !== undefined) s.speed = range(o.speed);
  if (o.direction !== undefined) s.direction = o.direction;
  if (o.spread !== undefined) s.spread = o.spread;
  if (o.gravity !== undefined) s.gravity = vec(o.gravity, false);
  if (o.wind !== undefined) s.wind = vec(o.wind, true);
  if (o.drag !== undefined) s.drag = o.drag;
  if (o.size !== undefined) s.size = stops(o.size);
  if (o.vary !== undefined) s.vary = o.vary;
  if (o.opacity !== undefined) s.opacity = stops(o.opacity);
  if (o.color !== undefined) {
    s.color = stops(o.color);
    if (!o.palette) delete s.palette;
  }
  if (o.palette !== undefined) s.palette = o.palette;
  if (o.ink !== undefined) {
    if (o.ink === "none") delete s.ink;
    else s.ink = o.ink;
  }
  if (o.inkWidth !== undefined) s.inkWidth = o.inkWidth;
  if (o.rotation !== undefined) s.rotation = range(o.rotation);
  if (o.spin !== undefined) s.spin = range(o.spin);
  if (o.sway !== undefined) s.sway = o.sway;
  if (o.swayRate !== undefined) s.swayRate = o.swayRate;
  if (o.ground !== undefined) {
    if (o.ground === false) delete s.ground;
    else s.ground = o.ground === true ? "origin" : o.ground;
  }
  if (o.onGround) s.onGround = o.onGround;
  if (o.bounce !== undefined) s.bounce = o.bounce;
  if (o.friction !== undefined) s.friction = o.friction;
  if (o.splash !== undefined) s.splash = o.splash;
  if (o.inherit !== undefined) s.inherit = o.inherit;
  if (o.whenMoving !== undefined) s.whenMoving = o.whenMoving === true ? 60 : o.whenMoving === false ? 0 : o.whenMoving;
  if (o.space) s.space = o.space;
  if (o.layer) s.layer = o.layer;
  const k = o.scale ?? 1;
  if (k !== 1) {
    s.width *= k;
    s.height *= k;
    s.speed = [s.speed[0] * k, s.speed[1] * k];
    s.gravity = [s.gravity[0] * k, s.gravity[1] * k];
    s.wind = [s.wind[0] * k, s.wind[1] * k];
    s.size = s.size.map((x) => x * k);
    s.sway *= k;
    s.inkWidth *= k;
  }
  if (!s.rate && !s.burst) s.rate = 20;
  if (!s.size.length) s.size = [BASE.size[0]];
  if (!s.opacity.length) s.opacity = [1];
  if (!s.color.length) s.color = [BASE.color[0]];
  return s;
}

/** One emitter as compiled into a scene. */
export interface CompiledParticles {
  seed: number;
  /** When it starts being drawn, and how long it emits (s). */
  start: number;
  duration: number;
  settings: ParticleSettings;
  actor?: string;
  anchor?: string;
  prop?: string;
  offset: Vec2;
  /** Scene point (screen point in `screen` space) when not attached. */
  x: number;
  y: number;
  /** Explicit draw order (else from `layer`). */
  z?: number;
  /** The scene's `world.ground`, for `ground: "origin"` in world space. */
  worldGround?: number;
  /** Particles worked out so far (pure results, remembered: the same in any frame order). */
  cache: Map<number, Particle>;
}

/** Where an emitter is when a particle is born, in the emitter's space. */
export interface EmitterState {
  at: Vec2;
  /** Its velocity (px/s), for `inherit` and `whenMoving`. */
  velocity: Vec2;
  /** Facing left (directions and offsets are mirrored). */
  flip: boolean;
}

interface Segment {
  /** Age at which the segment starts (s). */
  a: number;
  p: Vec2;
  v: Vec2;
  /** At rest on the ground from here. */
  rest?: boolean;
}

/** A particle's fixed data, worked out once. */
export interface Particle {
  /** Born at (s); absent when it is never born (emitter not moving). */
  born: number;
  life: number;
  /** Dies on the ground at this age (≤ life). */
  end: number;
  /** Hit the ground and died there (a splash). */
  landed: boolean;
  segs: Segment[];
  size: number;
  rot: number;
  spin: number;
  fill?: string;
  swayPhase: number;
  swayRate: number;
  /** debris: its outline as unit radii. */
  radii?: number[];
  skip?: boolean;
}

/** First and last spawn times and the effective rate of an emitter. */
function timing(e: CompiledParticles) {
  const s = e.settings;
  const lifeMax = s.lifetime[1];
  const rate = s.rate > 0 ? Math.min(s.rate, s.max / Math.max(lifeMax, 1e-3)) : 0;
  const emitStart = e.start - (s.prewarm ? lifeMax : 0);
  const emitEnd = e.start + e.duration;
  const count = rate > 0 ? Math.min(PARTICLE_MAX_TOTAL, Math.max(0, Math.floor((emitEnd - emitStart) * rate))) : 0;
  return { lifeMax, rate, emitStart, emitEnd, count, burst: Math.min(s.burst, s.max, PARTICLE_MAX_TOTAL) };
}

/** When an emitter has nothing left to draw (s). */
export function particlesEnd(e: CompiledParticles): number {
  const { lifeMax, emitEnd } = timing(e);
  return emitEnd + lifeMax + (e.settings.splash ? SPLASH_TIME : 0);
}

/** Position and velocity `tau` seconds into a free segment (closed form). */
function motion(s: ParticleSettings, seg: Segment, tau: number): [Vec2, Vec2] {
  if (seg.rest) return [seg.p, [0, 0]];
  const k = s.drag;
  const [gx, gy] = s.gravity;
  const [wx, wy] = s.wind;
  if (k <= 1e-6) {
    const vx = seg.v[0] + wx, vy = seg.v[1] + wy;
    return [
      [seg.p[0] + vx * tau + 0.5 * gx * tau * tau, seg.p[1] + vy * tau + 0.5 * gy * tau * tau],
      [vx + gx * tau, vy + gy * tau],
    ];
  }
  // v' = g + k (w − v): v → vT = w + g / k exponentially.
  const tx = wx + gx / k, ty = wy + gy / k;
  const e = Math.exp(-k * tau);
  const q = (1 - e) / k;
  return [
    [seg.p[0] + tx * tau + (seg.v[0] - tx) * q, seg.p[1] + ty * tau + (seg.v[1] - ty) * q],
    [tx + (seg.v[0] - tx) * e, ty + (seg.v[1] - ty) * e],
  ];
}

/** First age in (a0, a1] at which a segment crosses y = ground going down, or undefined. */
function groundHit(s: ParticleSettings, seg: Segment, a0: number, a1: number, ground: number): number | undefined {
  const steps = 24;
  let prev = a0;
  for (let i = 1; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const [p] = motion(s, seg, a - seg.a);
    if (p[1] >= ground) {
      // Bisect between the last age above the ground and this one.
      let lo = prev, hi = a;
      for (let j = 0; j < 22; j++) {
        const mid = (lo + hi) / 2;
        if (motion(s, seg, mid - seg.a)[0][1] >= ground) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    prev = a;
  }
  return undefined;
}

/** Linear interpolation over evenly spaced stops. */
function overLife(v: number[], u: number): number {
  if (v.length === 1) return v[0];
  const x = clamp(u, 0, 1) * (v.length - 1);
  const i = Math.min(v.length - 2, Math.floor(x));
  return v[i] + (v[i + 1] - v[i]) * (x - i);
}

function colorOverLife(v: string[], u: number): string {
  if (v.length === 1) return v[0];
  // Eight steps per span: smooth enough, and few distinct colours to group by.
  const x = clamp(u, 0, 1) * (v.length - 1);
  const i = Math.min(v.length - 2, Math.floor(x));
  return mixColor(v[i], v[i + 1], Math.round((x - i) * 8) / 8);
}

/** Works out particle `i` (deterministic, from the seed and the index). */
function makeParticle(e: CompiledParticles, i: number, at: (ts: number) => EmitterState): Particle {
  const s = e.settings;
  const tm = timing(e);
  const rnd = seededRandom((e.seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0);
  const born = i < tm.burst ? e.start + rnd() * 0.03 : tm.emitStart + (i - tm.burst + 0.1 + rnd() * 0.8) / tm.rate;
  const life = s.lifetime[0] + rnd() * (s.lifetime[1] - s.lifetime[0]);
  const st = at(born);
  const speedNow = Math.hypot(st.velocity[0], st.velocity[1]);
  const skip = s.whenMoving > 0 && speedNow < s.whenMoving;
  const fx = st.flip ? -1 : 1;
  // Birth point on the emitter.
  let ox = 0, oy = 0;
  if (s.emitter === "line") ox = (rnd() - 0.5) * s.width;
  else if (s.emitter === "area") {
    ox = (rnd() - 0.5) * s.width;
    oy = (rnd() - 0.5) * s.height;
  }
  const p0: Vec2 = [st.at[0] + ox * fx, st.at[1] + oy];
  const dir = (s.direction + (rnd() - 0.5) * s.spread) * DEG;
  const speed = s.speed[0] + rnd() * (s.speed[1] - s.speed[0]);
  const v0: Vec2 = [Math.cos(dir) * speed * fx + st.velocity[0] * s.inherit, Math.sin(dir) * speed + st.velocity[1] * s.inherit];
  const size = 1 + (rnd() * 2 - 1) * s.vary;
  const rot = s.rotation[0] + rnd() * (s.rotation[1] - s.rotation[0]);
  const spin = (s.spin[0] + rnd() * (s.spin[1] - s.spin[0])) * fx;
  const fill = s.palette?.length ? s.palette[Math.floor(rnd() * s.palette.length) % s.palette.length] : undefined;
  const swayPhase = rnd() * Math.PI * 2;
  const swayRate = s.swayRate * (0.7 + rnd() * 0.6);
  const radii = s.shape === "debris" ? Array.from({ length: 5 + Math.floor(rnd() * 3) }, () => 0.65 + rnd() * 0.45) : undefined;
  const gr = rnd();
  // The ground and what happens there.
  let ground: number | undefined;
  if (s.ground !== undefined) {
    if (s.ground === "origin") ground = s.space === "world" && e.worldGround !== undefined ? e.worldGround : st.at[1];
    else if (typeof s.ground === "number") ground = s.ground;
    else ground = s.ground[0] + gr * (s.ground[1] - s.ground[0]);
  }
  const segs: Segment[] = [{ a: 0, p: p0, v: v0 }];
  let end = life;
  let landed = false;
  if (ground !== undefined && p0[1] <= ground) {
    for (let b = 0; b < 6; b++) {
      const seg = segs[segs.length - 1];
      const hit = groundHit(s, seg, seg.a, life, ground);
      if (hit === undefined) break;
      const [p, v] = motion(s, seg, hit - seg.a);
      const at0: Vec2 = [p[0], ground];
      if (s.onGround === "die") {
        end = hit;
        landed = true;
        break;
      }
      const up = -v[1] * s.bounce;
      if (s.onGround === "stop" || up < 60 || b === 5) {
        segs.push({ a: hit, p: at0, v: [0, 0], rest: true });
        break;
      }
      segs.push({ a: hit, p: at0, v: [v[0] * s.friction, -up] });
    }
  }
  return { born, life, end, landed, segs, size, rot, spin, fill, swayPhase, swayRate, radii, ...(skip ? { skip } : {}) };
}

/** Rounds to 0.1 px for the path data (smaller frames, no visible difference). */
const n = (v: number): string => {
  const r = Math.round(v * 10) / 10;
  return r === 0 ? "0" : String(r);
};

const circle = (x: number, y: number, r: number): string => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;

/** A closed polygon through points given in the particle's own frame (rotated by `c`/`s`, scaled by `r`). */
function poly(x: number, y: number, r: number, c: number, s: number, pts: readonly number[]): string {
  let d = "";
  for (let i = 0; i < pts.length; i += 2) {
    const px = pts[i] * r, py = pts[i + 1] * r;
    d += `${i ? "L" : "M"}${n(x + px * c - py * s)} ${n(y + px * s + py * c)}`;
  }
  return d + "Z";
}

/** Unit outlines (x along the particle's heading). */
const SHAPES = {
  // A teardrop: round head forward, the point trailing.
  drop: [1, 0, 0.7, 0.7, 0, 1, -0.9, 0.55, -2.6, 0, -0.9, -0.55, 0, -1, 0.7, -0.7],
  // A long thin diamond, white-hot.
  spark: [1.2, 0, 0, 0.55, -3.4, 0, 0, -0.55],
  // An almond leaf with a pointed tip and a little stem.
  leaf: [1.25, 0, 0.75, 0.42, 0, 0.62, -0.75, 0.42, -1.15, 0.08, -1.55, 0.06, -1.55, -0.06, -1.15, -0.08, -0.75, -0.42, 0, -0.62, 0.75, -0.42],
  flake: Array.from({ length: 12 }, (_, k) => {
    const a = (k * Math.PI) / 6;
    const r = k % 2 ? 0.72 : 1;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }).flat(),
} as const;

interface Group {
  fill: string;
  opacity: number;
  d: string[];
  /** Ink strokes inside the shapes (a leaf's midrib), and highlights (a bubble's shine). */
  detail?: string[];
  shine?: string[];
  /** Puffs: the shaded tone under the lit one. */
  light?: string[];
  /** A particle's centre is inside the view (see `particlesMarkup`). */
  seen?: boolean;
}

/**
 * The particles of an emitter alive at time `t`, as SVG markup in the emitter's space. `at(ts)` is
 * where the emitter was when a particle was born (`world`: scene coordinates; `local` / `screen`:
 * its own frame); it must be a pure function of `ts`. `view` (`[minX, minY, maxX, maxY]` in the
 * emitter's space) is the visible area: particles well outside it are left out.
 */
export function particlesMarkup(e: CompiledParticles, t: number, at: (ts: number) => EmitterState, view?: [number, number, number, number]): string {
  const s = e.settings;
  const tm = timing(e);
  if (t < e.start || t > particlesEnd(e)) return "";
  const groups = new Map<string, Group>();
  const splashes: string[] = [];
  const splashColor = s.color[0];
  const visit = (i: number) => {
    let p = e.cache.get(i);
    if (!p) {
      p = makeParticle(e, i, at);
      e.cache.set(i, p);
    }
    if (p.skip) return;
    const age = t - p.born;
    if (age < 0) return;
    if (age >= p.end) {
      // A drop that died on the ground splashes for a moment.
      if (p.landed && s.splash && age < p.end + SPLASH_TIME) {
        const [hp] = motion(s, p.segs[p.segs.length - 1], p.end - p.segs[p.segs.length - 1].a);
        const k = (age - p.end) / SPLASH_TIME;
        const r = (3 + 11 * k) * p.size * (s.size[0] / 2.2);
        splashes.push(`M${n(hp[0] - r)} ${n(hp[1])}a${n(r)} ${n(r * 0.3)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r * 0.3)} 0 1 0 ${n(-2 * r)} 0`);
        // Two droplets hopping out.
        const h = 14 * k * (1 - k) * 4 * p.size;
        splashes.push(`M${n(hp[0] - r * 0.7)} ${n(hp[1] - h)}h0.1M${n(hp[0] + r * 0.6)} ${n(hp[1] - h * 0.8)}h0.1`);
      }
      return;
    }
    if (age > p.life) return;
    const u = age / p.life;
    let si = 0;
    for (let k = 1; k < p.segs.length; k++) if (p.segs[k].a <= age) si = k;
    const seg = p.segs[si];
    const [pos, vel] = motion(s, seg, age - seg.a);
    const restAge = seg.rest ? seg.a : age;
    let x = pos[0], y = pos[1];
    if (s.sway) x += s.sway * Math.sin(Math.PI * 2 * p.swayRate * restAge + p.swayPhase);
    const r = overLife(s.size, u) * p.size;
    const op = overLife(s.opacity, u);
    if (r <= 0.05 || op <= 0.01) return;
    // Off screen (with room for the biggest shapes and streaks): not drawn.
    const seen = !view || (x >= view[0] && x <= view[2] && y >= view[1] && y <= view[3]);
    if (view && !seen) {
      const m = r * 4 + 120;
      if (x < view[0] - m || x > view[2] + m || y < view[1] - m || y > view[3] + m) return;
    }
    const fill = p.fill ?? colorOverLife(s.color, u);
    let rot = (p.rot + p.spin * restAge) * DEG;
    const speed = Math.hypot(vel[0], vel[1]);
    const heading = speed > 1 ? Math.atan2(vel[1], vel[0]) : rot;
    let key = fill;
    let shapeFill = fill;
    let d: string;
    switch (s.shape) {
      case "circle":
      case "puff":
      case "bubble":
        d = circle(x, y, r);
        break;
      case "streak": {
        // A thin wedge trailing behind along the velocity (a 1/30 s motion streak).
        const len = Math.max(r * 4, speed * 0.05);
        const c = Math.cos(heading), sn = Math.sin(heading);
        d = `M${n(x - sn * r * 0.5)} ${n(y + c * r * 0.5)}L${n(x + c * r * 0.6)} ${n(y + sn * r * 0.6)}L${n(x + sn * r * 0.5)} ${n(y - c * r * 0.5)}L${n(x - c * len)} ${n(y - sn * len)}Z`;
        break;
      }
      case "drop":
        d = poly(x, y, r, Math.cos(heading), Math.sin(heading), SHAPES.drop);
        break;
      case "spark": {
        // Stretched by its speed: a fast spark is a long streak, a slow one a dot.
        const stretch = clamp(speed / 500, 0.35, 2.2);
        const c = Math.cos(heading), sn = Math.sin(heading);
        const pts = SHAPES.spark.map((v, k) => (k % 2 === 0 && v < 0 ? v * stretch : v));
        d = poly(x, y, r, c, sn, pts);
        break;
      }
      case "flake":
        d = r < 3.5 ? circle(x, y, r) : poly(x, y, r, Math.cos(rot), Math.sin(rot), SHAPES.flake);
        break;
      case "leaf": {
        // Turning over as it flutters (the flutter swings its angle with the sway).
        rot += 0.6 * Math.sin(Math.PI * 2 * p.swayRate * restAge + p.swayPhase + 1.2);
        const c = Math.cos(rot), sn = Math.sin(rot);
        const flip = Math.cos(Math.PI * 2 * p.swayRate * 0.5 * restAge + p.swayPhase);
        const w = 0.35 + 0.65 * Math.abs(flip);
        const pts = SHAPES.leaf.map((v, k) => (k % 2 ? v * w : v));
        d = poly(x, y, r, c, sn, pts);
        if (flip < 0) {
          shapeFill = mixColor(fill, "#3a2414", 0.18);
          key = shapeFill;
        }
        break;
      }
      case "confetti": {
        // A paper rectangle tumbling: foreshortened as it turns, its back a shade darker.
        const tumble = Math.cos(Math.PI * 2 * p.swayRate * 1.3 * restAge + p.swayPhase);
        const h = Math.max(0.12, Math.abs(tumble)) * 0.55;
        const c = Math.cos(rot), sn = Math.sin(rot);
        d = poly(x, y, r, c, sn, [-1, -h, 1, -h, 1, h, -1, h]);
        if (tumble < 0) {
          shapeFill = mixColor(fill, "#000000", 0.22);
          key = shapeFill;
        }
        break;
      }
      case "debris": {
        const c = Math.cos(rot), sn = Math.sin(rot);
        const k = p.radii!.length;
        const pts = p.radii!.flatMap((rr, j) => [Math.cos((j / k) * Math.PI * 2) * rr, Math.sin((j / k) * Math.PI * 2) * rr * 0.8]);
        d = poly(x, y, r, c, sn, pts);
        break;
      }
    }
    // Opacity in 1/16 steps: the particles share a few elements.
    const ob = Math.round(op * 16) / 16;
    key += `|${ob}`;
    let gr = groups.get(key);
    if (!gr) {
      gr = { fill: shapeFill, opacity: ob, d: [] };
      groups.set(key, gr);
    }
    gr.d.push(d);
    if (seen) gr.seen = true;
    if (s.shape === "leaf") {
      const c = Math.cos(rot), sn = Math.sin(rot);
      (gr.detail ??= []).push(`M${n(x + c * r * 1.0)} ${n(y + sn * r * 1.0)}L${n(x - c * r * 1.4)} ${n(y - sn * r * 1.4)}`);
    } else if (s.shape === "bubble") {
      (gr.shine ??= []).push(circle(x - r * 0.38, y - r * 0.38, r * 0.22));
    } else if (s.shape === "puff") {
      (gr.light ??= []).push(circle(x - r * 0.16, y - r * 0.2, r * 0.8));
    }
  };
  for (let i = 0; i < tm.burst; i++) visit(i);
  if (tm.count > 0) {
    const from = Math.max(0, Math.floor((t - tm.lifeMax - SPLASH_TIME - tm.emitStart) * tm.rate) - 1);
    const to = Math.min(tm.count - 1, Math.ceil((t - tm.emitStart) * tm.rate) + 1);
    for (let k = from; k <= to; k++) visit(tm.burst + k);
  }
  let out = "";
  const ink = s.ink;
  const iw = n(s.inkWidth);
  for (const gr of groups.values()) {
    const d = gr.d.join("");
    // Plain shapes fade with fill / stroke opacity, never an `opacity` layer: a layer wholly
    // outside the canvas makes resvg (the CLI's rasteriser) panic. Puffs and bubbles composite as
    // one layer only while one of them is on screen.
    const o = gr.opacity < 1 ? ` fill-opacity="${gr.opacity}" stroke-opacity="${gr.opacity}"` : "";
    const layered = gr.seen ? (gr.opacity < 1 ? ` opacity="${gr.opacity}"` : "") : o;
    if (s.shape === "puff") {
      // Cel-shaded puffs with one outline round the whole cloud: the ink drawn wide under the
      // fills, a shaded tone, then the lit tone up and to the left.
      const shade = mixColor(gr.fill, "#3b3f55", 0.16);
      out += `<g${layered}>${ink ? `<path d="${d}" fill="${ink}" stroke="${ink}" stroke-width="${n(s.inkWidth * 2)}"/>` : ""}<path d="${d}" fill="${shade}"/><path d="${gr.light!.join("")}" fill="${gr.fill}"/></g>`;
    } else if (s.shape === "bubble") {
      out += `<g${layered}><path d="${d}" fill="${gr.fill}" fill-opacity="0.35"${ink ? ` stroke="${ink}" stroke-width="${iw}"` : ""}/><path d="${gr.shine!.join("")}" fill="#ffffff"/></g>`;
    } else {
      const stroke = ink && s.shape !== "streak" && s.shape !== "spark" ? ` stroke="${ink}" stroke-width="${iw}" stroke-linejoin="round"` : "";
      out += `<path d="${d}" fill="${gr.fill}"${stroke}${o}/>`;
      if (gr.detail && ink) out += `<path d="${gr.detail.join("")}" fill="none" stroke="${ink}" stroke-width="${n(s.inkWidth * 0.7)}" stroke-linecap="round"${o}/>`;
    }
  }
  if (splashes.length) out += `<path d="${splashes.join("")}" fill="none" stroke="${splashColor}" stroke-width="${n(Math.max(1.2, s.size[0] * 0.7))}" stroke-linecap="round" stroke-opacity="${overLife(s.opacity, 0.9)}"/>`;
  return out;
}

/** A stable seed for an emitter (its index in the script, or the user's `seed`). */
export const particleSeed = (index: number, seed?: number): number => (seed !== undefined ? hashString(`particles-seed:${seed}`) : hashString(`particles${index}`));

/** Where an emitter sits and when it runs (the placement fields of a `particles` action). */
export interface ParticlesPlacement {
  at: number;
  duration?: number;
  actor?: string;
  anchor?: string;
  prop?: string;
  offset?: Vec2;
  x?: number;
  y?: number;
  z?: number;
  seed?: number;
}

/**
 * Compiles a `particles` action: settings resolved, the emission time fixed (an emitter with a
 * `rate` emits to the end of the scene unless given a `duration`; a burst alone, at `at`), and the
 * weather presets fitted to the frame: a falling line emitter given no point is a line just above
 * the top edge, wide enough (and shifted against the slant) to fill the frame; in screen space
 * `rain` lands across the lower 40 % of the frame, other falling particles leave through the bottom.
 */
export function compileParticles(o: ParticlesOptions & ParticlesPlacement, index: number, scene: { width: number; height: number; duration: number; worldGround?: number }): CompiledParticles {
  const s = resolveParticleSettings(o);
  const W = scene.width, H = scene.height;
  let x = o.x, y = o.y;
  const falling = Math.sin(s.direction * DEG) > 0.5 && s.emitter !== "point";
  if (falling && !o.actor && !o.prop && x === undefined && y === undefined) {
    // Mean horizontal drift over the frame's height, wind included.
    const sp = (s.speed[0] + s.speed[1]) / 2;
    const vx = Math.cos(s.direction * DEG) * sp + s.wind[0], vy = Math.max(1, Math.sin(s.direction * DEG) * sp + s.wind[1]);
    const drift = (vx / vy) * H;
    x = W / 2 - drift / 2;
    y = -40;
    if (o.width === undefined) s.width = (W + Math.abs(drift)) * 1.15 + s.sway * 2;
  }
  if (s.space === "screen" && s.onGround === "die" && o.ground === undefined && s.ground === undefined) {
    s.ground = o.preset === "rain" ? [H * 0.62, H * 1.02] : H + 40;
  }
  return {
    seed: particleSeed(index, o.seed),
    start: o.at,
    duration: o.duration ?? (s.rate > 0 ? Math.max(0, scene.duration - o.at) : 0),
    settings: s,
    ...(o.actor ? { actor: o.actor } : {}),
    ...(o.anchor ? { anchor: o.anchor } : {}),
    ...(o.prop ? { prop: o.prop } : {}),
    offset: o.offset ?? [0, 0],
    x: x ?? W / 2,
    y: y ?? H / 2,
    ...(o.z !== undefined ? { z: o.z } : {}),
    ...(scene.worldGround !== undefined ? { worldGround: scene.worldGround } : {}),
    cache: new Map(),
  };
}
