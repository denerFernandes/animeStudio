import { getEasing } from "./easing";
import type { FxStyle } from "./fx";
import { mixColor } from "./keyframes";
import { clamp, seededRandom } from "./math";

/**
 * The effects-animation library: the effects artist's elements of a 2D anime / TV cartoon, drawn as
 * flat cel shapes (two or three tones, a bright core, an ink line where the engine's style draws
 * one) and animated over their duration. Like every `fx` they are pure functions of the progress
 * `u` (0..1) and the local time `t`, so any frame renders alone and identically; flicker is
 * continuous in time (smooth sines with seeded phases), never per-frame noise, except where the
 * convention is a held drawing replaced every couple of frames (lightning, a beam's impact star).
 *
 * Coordinates are fx space: the anchor at the origin, y down, 1 unit ≈ 1 px of the character's setup
 * space (or of the scene, at a point or a prop). Ground effects (fire, smoke, splash, explosion,
 * magic circle) stand on the origin; `beam` and `lightning` run from the origin to `style.to`.
 */

export const EFFECT_TYPES = ["fire", "smoke", "splash", "explosion", "beam", "magicCircle", "shockwave", "lightning"] as const;
export type EffectType = (typeof EFFECT_TYPES)[number];

/** Default duration (s) of each effect. */
export const EFFECT_DURATIONS: Record<EffectType, number> = {
  fire: 3,
  smoke: 3,
  splash: 0.9,
  explosion: 1.4,
  beam: 1.8,
  magicCircle: 3,
  shockwave: 0.6,
  lightning: 0.5,
};

/** Default actor anchor of each effect: ground effects at the feet, a beam and a shockwave at the chest. */
export const EFFECT_ANCHORS: Record<EffectType, string> = {
  fire: "origin",
  smoke: "origin",
  splash: "origin",
  explosion: "origin",
  beam: "body",
  magicCircle: "origin",
  shockwave: "body",
  lightning: "origin",
};

/** Default `layer`: a magic circle lies on the ground behind its actor; the rest are drawn over. */
export const EFFECT_LAYERS: Record<EffectType, "behind" | "over"> = {
  fire: "over",
  smoke: "over",
  splash: "over",
  explosion: "over",
  beam: "over",
  magicCircle: "behind",
  shockwave: "over",
  lightning: "over",
};

export const isEffect = (type: string): type is EffectType => (EFFECT_TYPES as readonly string[]).includes(type);

const easeOut = getEasing("easeOut");
const sineOut = getEasing("sineOut");

/** Path numbers rounded to 0.1. */
const n = (v: number): string => {
  const r = Math.round(v * 10) / 10;
  return r === 0 ? "0" : String(r);
};
const o2 = (v: number): string => String(Math.round(clamp(v, 0, 1) * 1000) / 1000);

/** Smooth deterministic flicker in [-1, 1]: two incommensurate sines. */
const flick = (t: number, freq: number, phase: number) => Math.sin(t * freq + phase) * 0.6 + Math.sin(t * freq * 1.73 + phase * 2.1) * 0.4;

const circ = (x: number, y: number, r: number): string => (r <= 0 ? "" : `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`);

/**
 * A flame tongue standing on (x, y): a rounded base `w` either side, a belly, and a pointed tip
 * `h` above, bent sideways by `lean` along an S-curve; the base dips `root` below y.
 */
function flame(x: number, y: number, w: number, h: number, lean: number, root = w * 0.45): string {
  const tx = x + lean, ty = y - h;
  return (
    `M${n(x - w)} ${n(y)}` +
    ` C${n(x - w * 1.02)} ${n(y - h * 0.42)} ${n(x - w * 0.42 + lean * 0.6)} ${n(y - h * 0.7)} ${n(tx)} ${n(ty)}` +
    ` C${n(x + w * 0.42 + lean * 0.6)} ${n(y - h * 0.7)} ${n(x + w * 1.02)} ${n(y - h * 0.42)} ${n(x + w)} ${n(y)}` +
    ` C${n(x + w)} ${n(y + root)} ${n(x - w)} ${n(y + root)} ${n(x - w)} ${n(y)}Z`
  );
}

/** A jagged star (a burst) of `k` points between radii `r0` and `r1`, from a seeded PRNG. */
function jagStar(cx: number, cy: number, k: number, r0: number, r1: number, rnd: () => number): string {
  let d = "";
  for (let i = 0; i < k * 2; i++) {
    const a = (i / (k * 2)) * Math.PI * 2 + (rnd() - 0.5) * 0.15;
    const r = i % 2 ? r0 * (0.85 + rnd() * 0.3) : r1 * (0.75 + rnd() * 0.45);
    d += `${i ? "L" : "M"}${n(cx + Math.cos(a) * r)} ${n(cy + Math.sin(a) * r)}`;
  }
  return d + "Z";
}

/**
 * Cel-shaded puffs, the cartoon smoke cloud: each puff a shaded disc with a lit disc up and to the
 * left and an outline; later puffs drawn over earlier ones (pass them back to front).
 */
function puffCloud(puffs: { x: number; y: number; r: number; o: number }[], fill: string, shade: string, line: string, lw: number): string {
  return puffs
    .filter((p) => p.r > 0.5 && p.o > 0.01)
    .map((p) => `<g${p.o < 1 ? ` opacity="${o2(p.o)}"` : ""}><path d="${circ(p.x, p.y, p.r)}" fill="${shade}" stroke="${line}" stroke-width="${n(lw)}"/><path d="${circ(p.x - p.r * 0.17, p.y - p.r * 0.2, p.r * 0.78)}" fill="${fill}"/></g>`)
    .join("");
}

/** Ballistic drop: position after `t` s from (x, y) at velocity (vx, vy) under gravity `g`. */
const fly = (x: number, y: number, vx: number, vy: number, g: number, t: number): [number, number] => [x + vx * t, y + vy * t + 0.5 * g * t * t];

/** A teardrop aimed along (vx, vy), its round head at (x, y). */
function drop(x: number, y: number, r: number, vx: number, vy: number): string {
  const l = Math.hypot(vx, vy) || 1;
  const c = vx / l, s = vy / l;
  const pts = [[1, 0], [0.7, 0.7], [0, 1], [-0.9, 0.6], [-2.4, 0], [-0.9, -0.6], [0, -1], [0.7, -0.7]];
  return pts.map(([px, py], i) => `${i ? "L" : "M"}${n(x + (px * c - py * s) * r)} ${n(y + (px * s + py * c) * r)}`).join("") + "Z";
}

const g = (content: string, attrs = ""): string => (content ? `<g${attrs ? " " + attrs : ""}>${content}</g>` : "");

// ---------------------------------------------------------------------------
// Fire
// ---------------------------------------------------------------------------

/** The flame's tongues for a fire about 170 units tall: [x, half width, height, outward lean]. */
const FIRE_TONGUES: readonly [number, number, number, number][] = [
  [0, 40, 170, 0],
  [-28, 26, 112, -15],
  [28, 26, 120, 15],
  [-46, 15, 58, -28],
  [46, 15, 54, 28],
];

/**
 * A fire standing on the origin (a campfire, a burning prop, a torch): four nested tones — a dark
 * rim, the flame colour, a hotter middle and a pale core sitting low — the tongues licking up and
 * swaying, little licks breaking off the top, embers rising, and a warm glow round it. `fill` sets
 * the flame colour (the other tones follow it). It flares up as it starts and dies down at the end.
 */
function fire(u: number, t: number, s: FxStyle): string {
  const rnd = seededRandom(s.seed);
  const base = s.fill ?? "#ff6a1f";
  const rim = s.fill ? mixColor(s.fill, "#3a0a06", 0.35) : "#d42a1c";
  const mid = s.fill ? mixColor(s.fill, "#ffffff", 0.45) : "#ffae2e";
  const core = s.fill ? mixColor(s.fill, "#ffffff", 0.82) : "#fff2b8";
  const grow = easeOut(clamp(t / 0.35, 0, 1)) * (0.25 + 0.75 * easeOut(clamp((1 - u) / 0.15, 0, 1)));
  if (grow <= 0.01) return "";
  const sway = 7 * Math.sin(t * 1.9 + rnd() * 6);
  const tune = FIRE_TONGUES.map(() => ({ p: rnd() * 6.28, q: rnd() * 6.28, fh: 7 + rnd() * 4, fl: 5 + rnd() * 3 }));
  const layer = (kx: number, kw: number, kh: number, salt: number) =>
    FIRE_TONGUES.map(([x, w, h, lean], i) => {
      const c = tune[i];
      const hh = h * kh * grow * (1 + 0.17 * flick(t, c.fh, c.p + salt));
      const ll = (lean + sway + 11 * flick(t, c.fl, c.q + salt)) * kh * grow;
      return flame(x * kx * (0.7 + 0.3 * grow), 0, w * kw * (0.75 + 0.25 * grow), hh, ll, w * kw * 0.35);
    }).join("");
  const id = `fire${s.seed}`;
  // Licks: small flames that break off the tips, rise, shrink and go out.
  const licks = Array.from({ length: 3 }, (_, i) => {
    const v = (t * 1.5 + i / 3 + tune[i].p) % 1;
    const x = (i - 1) * 22 + sway * 1.5 + 8 * Math.sin(t * 5 + i * 2);
    const y = -(120 + v * 90) * grow;
    const r = 15 * (1 - v) * grow;
    return r > 1 ? `<path d="${flame(x, y, r * 0.55, r * 2, 4 * Math.sin(t * 7 + i), r * 0.4)}" fill="${i % 2 ? base : rim}" opacity="${o2(1 - v * v)}"/>` : "";
  }).join("");
  const embers = Array.from({ length: 6 }, (_, i) => {
    const v = (t * (0.55 + 0.1 * i) + tune[i % 5].q / 6.28 + i / 6) % 1;
    const x = (rnd() - 0.5) * 70 + 16 * Math.sin(t * 2.6 + i * 1.7) + v * sway * 3;
    const y = -(40 + v * 230) * grow;
    return `<path d="${circ(x, y, 3.2 * (1 - v) + 0.6)}" fill="${i % 2 ? mid : core}" opacity="${o2(Math.sin(v * Math.PI))}"/>`;
  }).join("");
  const glowR = 140 * (0.6 + 0.4 * grow) * (1 + 0.05 * flick(t, 9, 1));
  return (
    `<defs><radialGradient id="${id}-glow"><stop offset="0" stop-color="${mid}" stop-opacity="0.55"/><stop offset="1" stop-color="${base}" stop-opacity="0"/></radialGradient></defs>` +
    `<ellipse cx="0" cy="${n(-55 * grow)}" rx="${n(glowR)}" ry="${n(glowR * 0.85)}" fill="url(#${id}-glow)"/>` +
    licks +
    `<path d="${layer(1.06, 1.12, 1.04, 0)}" fill="${rim}"/>` +
    `<path d="${layer(1, 1, 1, 0.4)}" fill="${base}"/>` +
    `<path d="${layer(0.7, 0.72, 0.68, 1.3)}" fill="${mid}"/>` +
    `<path d="${layer(0.42, 0.48, 0.4, 2.6)}" fill="${core}"/>` +
    embers
  );
}

// ---------------------------------------------------------------------------
// Smoke
// ---------------------------------------------------------------------------

/**
 * A billowing column of smoke rising from the origin: cel-shaded puffs born one after another,
 * swelling as they climb and lean with the drift, thinning away at the top. It stops puffing in
 * time for the last puff to clear by the end. `fill` is the smoke colour (light grey; dark for soot).
 */
function smoke(u: number, t: number, s: FxStyle): string {
  const rnd = seededRandom(s.seed);
  const D = s.duration ?? 3;
  const fill = s.fill ?? "#e4e4ea";
  const shade = mixColor(fill, "#4c4f66", 0.24);
  const line = mixColor(fill, "#1D2833", 0.5);
  const life = 2.4, every = 0.2;
  const last = Math.max(0, D - life * 0.7);
  const puffs: { x: number; y: number; r: number; o: number }[] = [];
  for (let i = 0; i * every <= Math.min(t, last); i++) {
    const r1 = rnd(), r2 = rnd(), r3 = rnd();
    const age = t - i * every;
    if (age < 0 || age >= life) continue;
    const v = age / life;
    // Fast out of the source, slowing as it climbs; wandering wider and leaning with the drift.
    const rise = 480 * (v - 0.3 * v * v) * (0.85 + r1 * 0.3);
    const x = (r2 - 0.5) * (24 + 120 * v) + 90 * v * v + 14 * Math.sin(age * 2.2 + r3 * 6);
    // Swelling, then breaking up (shrinking) near the top instead of turning see-through.
    const r = (20 + 62 * easeOut(v)) * (0.8 + r3 * 0.4) * (1 - 0.75 * clamp((v - 0.65) / 0.35, 0, 1));
    const o = clamp(age / 0.12, 0, 1) * clamp((1 - v) / 0.15, 0, 1);
    puffs.push({ x, y: -rise - 14, r, o });
  }
  // Oldest (highest) first: the newer puffs below overlap them.
  return g(puffCloud(puffs, fill, shade, line, 2.5), `opacity="${o2(clamp((1 - u) * D / 0.25, 0, 1))}"`);
}

// ---------------------------------------------------------------------------
// Splash
// ---------------------------------------------------------------------------

/**
 * Something hits water at the origin (the surface): a crown of water fingers shooting up round a
 * widening hole and throwing drops, a jet rising from the middle after it, and rings spreading on
 * the surface (`tilt`, default 0.3: how much of the ring's circle the camera sees). `fill`: water.
 */
function splash(u: number, t: number, s: FxStyle): string {
  const rnd = seededRandom(s.seed);
  // Splashed water is churned white: a pale sheet with a white core, the deep blue in the hole.
  const water = s.fill ?? "#bfe7fb";
  const foam = mixColor(water, "#ffffff", 0.75);
  const deep = mixColor(water, "#1d5f99", 0.7);
  const ink = s.color === "#1D2833" ? mixColor(water, "#14324f", 0.75) : s.color;
  const tilt = s.tilt ?? 0.3;
  const k = (s.duration ?? 0.9) / 0.9;
  const tt = t / k; // timing for the default duration
  const G = 2900;
  const out: string[] = [];
  // Rings on the surface.
  for (const [delay, r0] of [[0, 60], [0.16, 40]] as const) {
    const v = clamp((tt - delay) / 0.75, 0, 1);
    if (v <= 0 || v >= 1) continue;
    const r = r0 + 300 * easeOut(v);
    out.push(`<ellipse cx="0" cy="0" rx="${n(r)}" ry="${n(r * tilt)}" fill="none" stroke="${foam}" stroke-width="${n(9 * (1 - v) + 1)}" opacity="${o2(1 - v)}"/>`);
  }
  // The crown: wide fingers round an ellipse, overlapping into one sheet, rising and falling back.
  const F = 10;
  const R = 46 + 70 * easeOut(clamp(tt / 0.3, 0, 1));
  const back: string[] = [], front: string[] = [], backCore: string[] = [], frontCore: string[] = [];
  const drops: string[] = [];
  const fall = clamp((tt - 0.3) / 0.35, 0, 1);
  for (let j = 0; j < F; j++) {
    const a = (j / F) * Math.PI * 2 + rnd() * 0.3;
    const vUp = 700 + rnd() * 320;
    const peak = vUp / G;
    const h = Math.max(0, vUp * tt - 0.5 * G * tt * tt);
    const bx = Math.cos(a) * R, by = Math.sin(a) * R * tilt;
    const w = (22 + rnd() * 8) * (1 - 0.55 * fall);
    const lean = Math.cos(a) * h * 0.5;
    const behind = Math.sin(a) < 0;
    if (h > 2) {
      (behind ? back : front).push(flame(bx, by, w, h, lean, w * 0.25));
      (behind ? backCore : frontCore).push(flame(bx + lean * 0.08, by, w * 0.45, h * 0.6, lean * 0.55, w * 0.1));
    }
    // The finger's tip breaks off into a drop at the peak.
    if (tt > peak) {
      const [dx, dy] = fly(bx + lean, by - vUp * peak * 0.5, Math.cos(a) * (140 + rnd() * 140), -vUp * 0.2, G, tt - peak);
      if (dy < by) drops.push(drop(dx, dy, 9 + rnd() * 4, Math.cos(a) * 180, -vUp * 0.2 + G * (tt - peak)));
    }
    // Spray thrown out sideways early on.
    const sv = 380 + rnd() * 300, sa = a + (rnd() - 0.5) * 0.5, su = 600 + rnd() * 400;
    const [sx, sy] = fly(bx, by, Math.cos(sa) * sv, -su, G, tt);
    if (sy < by + 4) drops.push(drop(sx, sy, 6 + rnd() * 4, Math.cos(sa) * sv, -su + G * tt));
  }
  // The jet: a column rising from the middle once the crown falls, a drop on top.
  const jv = clamp((tt - 0.26) / 0.55, 0, 1);
  const jh = 230 * Math.sin(jv * Math.PI);
  const jet = jh > 3 ? flame(0, 0, 20 * (1 - 0.3 * jv), jh, 0, 6) + circ(0, -jh - 16 * (1 - jv) - 9, 13 * (1 - jv * 0.5)) : "";
  const sheet = (d: string) => (d ? `<path d="${d}" fill="${water}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>` : "");
  const core = (d: string) => (d ? `<path d="${d}" fill="${foam}"/>` : "");
  // The hole, dark, while the crown stands.
  const lip = clamp(1 - tt / 0.7, 0, 1);
  if (lip > 0) out.push(`<ellipse cx="0" cy="0" rx="${n(R)}" ry="${n(R * tilt)}" fill="${deep}" stroke="${ink}" stroke-width="3" opacity="${o2(lip)}"/>`);
  out.push(sheet(back.join("")), core(backCore.join("")));
  out.push(sheet(jet), core(jh > 3 ? flame(0, 0, 8, jh * 0.7, 0, 2) : ""));
  out.push(sheet(front.join("")), core(frontCore.join("")));
  // A swell of water round the foot of the crown, hiding the fingers' roots: a crescent along
  // the front of the hole, sinking back as the crown falls.
  if (lip > 0 && front.length) {
    const A = R * 1.12, B = R * tilt * (0.5 + 1.1 * lip), top = R * tilt * 0.15 * lip + 2;
    out.push(`<path d="M${n(-A)} 0A${n(A)} ${n(B)} 0 0 0 ${n(A)} 0A${n(A)} ${n(top)} 0 0 1 ${n(-A)} 0Z" fill="${water}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`);
  }
  out.push(sheet(drops.join("")));
  return g(out.join(""), `opacity="${o2(clamp((1 - u) / 0.15, 0, 1))}"`);
}

// ---------------------------------------------------------------------------
// Explosion
// ---------------------------------------------------------------------------

/**
 * An explosion on the ground at the origin: a white flash, a spiky fireball of cel-shaded fire balls
 * cooling from yellow to red, engulfed by billowing dark smoke that rises, a ring of dust rolling out
 * along the ground, a shock ring, sparks and tumbling debris. About 300 units across (`scale`).
 * `fill` tints the fire.
 */
function explosion(u: number, t: number, s: FxStyle): string {
  const rnd = seededRandom(s.seed);
  const R = 150;
  const cy = -95;
  const out: string[] = [];
  const hot = s.fill ?? "#ffb21f";
  const fireOuter = mixColor(hot, "#ff4a1a", 0.55), fireMid = mixColor(hot, "#ffd84a", 0.5), fireCore = mixColor(hot, "#ffffff", 0.8);
  const cool = clamp((u - 0.12) / 0.4, 0, 1);
  const outer = mixColor(fireOuter, "#b8231a", cool), mid = mixColor(fireMid, "#ff6a1f", cool), core = mixColor(fireCore, "#ffb02e", cool);
  const blobs = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2 + rnd() * 0.5;
    return { a, d: 0.32 + rnd() * 0.3, r: 0.42 + rnd() * 0.2, rise: 0.7 + rnd() * 0.6, p: rnd() * 6.28 };
  });
  const grow = easeOut(clamp((u - 0.01) / 0.22, 0, 1));
  // Dust rolling out along the ground (a flat ring of puffs).
  const du = clamp((u - 0.04) / 0.96, 0, 1);
  if (du > 0) {
    const rr = R * (0.7 + 1.6 * easeOut(du));
    const dust = Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2 + 0.2;
      // Puffs swell as they roll out, then thin (shrink) away.
      return { x: Math.cos(a) * rr, y: Math.sin(a) * rr * 0.22 - 10, r: (26 + 22 * du) * (0.8 + 0.4 * ((i * 7) % 5) / 5) * (1 - 0.7 * clamp((du - 0.55) / 0.45, 0, 1)), o: 1, s: Math.sin(a) };
    });
    // The cloud fades as one (each puff faded alone would show through the others).
    const dop = `opacity="${o2(clamp((1 - du) / 0.25, 0, 1) * clamp(du / 0.05, 0, 1))}"`;
    out.push(g(puffCloud(dust.filter((p) => p.s < 0), "#d9cdb8", "#b9aa92", "#7d6f5c", 2.5), dop));
    out.push(g(puffCloud(dust.filter((p) => p.s >= 0), "#d9cdb8", "#b9aa92", "#7d6f5c", 2.5), dop));
  }
  // Smoke: billows round the fireball, rising and swelling, going dark.
  const su = clamp((u - 0.16) / 0.84, 0, 1);
  if (su > 0) {
    const rise = 150 * easeOut(su);
    const so = clamp(su / 0.12, 0, 1) * clamp((1 - su) / 0.3, 0, 1);
    const puffs = blobs.map((b) => ({
      x: Math.cos(b.a) * b.d * R * 1.35 + 12 * Math.sin(t * 2 + b.p),
      y: cy + Math.sin(b.a) * b.d * R * 1.1 - rise * b.rise,
      r: b.r * R * (1 + 0.55 * su) * (1 - 0.45 * clamp((su - 0.6) / 0.4, 0, 1)),
      o: 1,
    }));
    // Top puffs behind, lower ones in front; the cloud fades as one.
    puffs.sort((p, q) => p.y - q.y);
    out.push(g(puffCloud(puffs, "#6d6672", "#4a4450", "#1D2833", 3), so < 1 ? `opacity="${o2(so)}"` : ""));
  }
  // The fireball: spikes early, then round balls of fire shrinking inside the smoke.
  const fu = clamp((u - 0.01) / 0.6, 0, 1);
  if (fu > 0 && fu < 1) {
    const shrink = 1 - 0.85 * easeOut(clamp((u - 0.28) / 0.35, 0, 1));
    const k = grow * shrink;
    if (u < 0.22) {
      const rr = seededRandom(s.seed + Math.floor(t / 0.05) * 13);
      out.push(`<path d="${jagStar(0, cy, 11, R * 0.75 * grow, R * 1.45 * grow, rr)}" fill="${outer}" opacity="${o2(1 - u / 0.22)}"/>`);
    }
    const ball = (kr: number, kd: number) =>
      blobs.map((b) => circ(Math.cos(b.a) * b.d * R * 1.15 * kd * k + 6 * flickOf(t, b.p), cy + Math.sin(b.a) * b.d * R * 1.15 * kd * k - 30 * fu * b.rise, b.r * R * 1.25 * kr * k * (1 + 0.04 * Math.sin(t * 20 + b.p)))).join("");
    out.push(`<path d="${ball(1, 1)}" fill="${outer}"/>`);
    out.push(`<path d="${ball(0.74, 0.8)}" fill="${mid}"/>`);
    out.push(`<path d="${ball(0.44, 0.55)}" fill="${core}"/>`);
  }
  // Shock ring.
  const ru = clamp(u / 0.22, 0, 1);
  if (ru < 1) {
    const r = R * (0.5 + 2.4 * sineOut(ru));
    out.push(`<ellipse cx="0" cy="${cy}" rx="${n(r)}" ry="${n(r * 0.92)}" fill="none" stroke="#ffffff" stroke-width="${n(16 * (1 - ru) + 1)}" opacity="${o2(1 - ru)}"/>`);
  }
  // Sparks streaking out, debris tumbling (gone below the ground).
  const sp = Array.from({ length: 14 }, () => ({ a: rnd() * Math.PI * 2, v: 700 + rnd() * 700 }));
  if (t < 0.45) {
    const d = sp
      .map(({ a, v }) => {
        const r0 = R * 0.3 + v * t * (1 - t);
        const l = 30 * (1 - t / 0.45);
        return `M${n(Math.cos(a) * r0)} ${n(cy + Math.sin(a) * r0)}l${n(Math.cos(a) * l)} ${n(Math.sin(a) * l)}`;
      })
      .join("");
    out.push(`<path d="${d}" stroke="#fff3a0" stroke-width="5" stroke-linecap="round" opacity="${o2(1 - t / 0.45)}"/>`);
  }
  const chunks = Array.from({ length: 10 }, () => ({ a: -Math.PI / 2 + (rnd() - 0.5) * 2.6, v: 520 + rnd() * 520, sz: 7 + rnd() * 8, spin: (rnd() - 0.5) * 20, k: 5 + Math.floor(rnd() * 3), r: Array.from({ length: 8 }, () => 0.65 + rnd() * 0.45) }));
  const cd = chunks
    .map((c) => {
      // Thrown out of the edge of the fireball.
      const [x, y] = fly(Math.cos(c.a) * R * 0.5, cy + Math.sin(c.a) * R * 0.5, Math.cos(c.a) * c.v, Math.sin(c.a) * c.v, 1500, t);
      if (y > 0 || t < 0.06) return "";
      const rot = c.spin * t;
      return Array.from({ length: c.k }, (_, j) => {
        const a = (j / c.k) * Math.PI * 2 + rot;
        return `${j ? "L" : "M"}${n(x + Math.cos(a) * c.sz * c.r[j])} ${n(y + Math.sin(a) * c.sz * c.r[j])}`;
      }).join("") + "Z";
    })
    .join("");
  if (cd) out.push(`<path d="${cd}" fill="#4a4048" stroke="#1D2833" stroke-width="2" stroke-linejoin="round" opacity="${o2(clamp((1 - u) / 0.2, 0, 1))}"/>`);
  // The flash: the first couple of frames.
  if (u < 0.07) {
    const v = u / 0.07;
    const rr = seededRandom(s.seed + 7);
    out.push(`<path d="${jagStar(0, cy, 14, R * (0.9 + v * 0.5), R * (1.5 + v * 0.8), rr)}" fill="#fff8d6"/><path d="${circ(0, cy, R * (0.85 + 0.5 * v))}" fill="#ffffff"/>`);
  }
  return out.join("");
}

const flickOf = (t: number, p: number) => flick(t, 9, p);

// ---------------------------------------------------------------------------
// Beam
// ---------------------------------------------------------------------------

/**
 * An energy beam fired from the origin to `style.to` (default 900 units ahead): it charges as a
 * glowing ball with streaks of energy drawn into it, shoots out, holds as a wavering beam in four
 * tones (glow, colour, light, white core) with energy racing along it and a flaring star where it
 * hits, then thins away. `fill` is the beam's colour.
 */
function beam(u: number, t: number, s: FxStyle): string {
  const rnd = seededRandom(s.seed);
  const color = s.fill ?? "#43d4ff";
  const light = mixColor(color, "#ffffff", 0.6);
  const [tx, ty] = s.to ?? [900, 0];
  const L = Math.max(1, Math.hypot(tx, ty));
  const ang = (Math.atan2(ty, tx) * 180) / Math.PI;
  const cu = clamp(u / 0.24, 0, 1);
  const fu = clamp((u - 0.24) / 0.07, 0, 1);
  const eu = clamp((u - 0.84) / 0.16, 0, 1);
  const out: string[] = [];
  // Charging ball (it stays as the muzzle flare while the beam fires).
  const orb = (12 + 26 * easeOut(cu)) * (1 - eu) * (1 + 0.08 * flick(t, 31, 1));
  if (orb > 0.5) {
    if (cu < 1) {
      const lines = Array.from({ length: 10 }, (_, i) => {
        const v = (t * 2.8 + i / 10 + rnd() * 0.1) % 1;
        const a = (i / 10) * Math.PI * 2 + rnd() * 0.5 + t;
        const r1 = orb + 150 * (1 - v), r2 = r1 + 38 * (1 - v);
        return `M${n(Math.cos(a) * r1)} ${n(Math.sin(a) * r1)}L${n(Math.cos(a) * r2)} ${n(Math.sin(a) * r2)}`;
      }).join("");
      out.push(`<path d="${lines}" stroke="${light}" stroke-width="4" stroke-linecap="round" opacity="${o2(0.9 * (1 - fu))}"/>`);
    }
    out.push(`<path d="${circ(0, 0, orb * 2.1)}" fill="${color}" opacity="0.3"/><path d="${circ(0, 0, orb * 1.2)}" fill="${color}"/><path d="${circ(0, 0, orb * 0.85)}" fill="${light}"/><path d="${circ(0, 0, orb * 0.5)}" fill="#ffffff"/>`);
  }
  if (fu > 0 && eu < 1) {
    const W = 56 * (1 - eu * eu) * (1 + 0.06 * flick(t, 27, 2));
    const tip = L * fu;
    // A wavering band from 0 to the tip: the edges ripple as waves run along it.
    const band = (k: number) => {
      const top: string[] = [], bot: string[] = [];
      const step = 28;
      for (let x = 0; ; x += step) {
        const xx = Math.min(x, tip);
        const taper = Math.min(1, 0.55 + xx / 120);
        const w1 = (W * k * taper) / 2 * (1 + 0.12 * Math.sin(xx * 0.045 - t * 38));
        const w2 = (W * k * taper) / 2 * (1 + 0.12 * Math.sin(xx * 0.045 - t * 38 + 2.2));
        top.push(`${n(xx)} ${n(-w1)}`);
        bot.push(`${n(xx)} ${n(w2)}`);
        if (xx >= tip) break;
      }
      const r = (W * k) / 2;
      return `M${top.join("L")}A${n(r)} ${n(r)} 0 0 1 ${bot[bot.length - 1]}L${bot.reverse().join("L")}Z`;
    };
    const streak = (y: number, w: number, dash: string, speed: number) =>
      `<path d="M0 ${n(y)}H${n(tip)}" stroke="#ffffff" stroke-width="${n(w)}" stroke-linecap="round" stroke-dasharray="${dash}" stroke-dashoffset="${n(-t * speed)}" opacity="0.85"/>`;
    const body =
      `<path d="${band(1.9)}" fill="${color}" opacity="0.32"/>` +
      `<path d="${band(1)}" fill="${color}"/>` +
      `<path d="${band(0.64)}" fill="${light}"/>` +
      `<path d="${band(0.3)}" fill="#ffffff"/>` +
      streak(-W * 0.26, 4, "60 90", 1600) +
      streak(W * 0.24, 3, "40 120", 2100);
    // Where it hits: a flaring star, redrawn every couple of frames.
    let hit = "";
    if (fu >= 1) {
      const rr = seededRandom(s.seed + Math.floor(t / 0.06) * 17);
      hit =
        `<path d="${jagStar(L, 0, 9, W * 0.9, W * 2.6, rr)}" fill="${light}" opacity="0.9"/>` +
        `<path d="${jagStar(L, 0, 7, W * 0.5, W * 1.3, rr)}" fill="#ffffff"/>`;
    } else {
      hit = `<path d="${circ(tip, 0, W * 0.75)}" fill="#ffffff"/>`;
    }
    out.push(`<g transform="rotate(${n(ang)})">${body}${hit}</g>`);
  }
  return out.join("");
}

// ---------------------------------------------------------------------------
// Magic circle
// ---------------------------------------------------------------------------

/** Perimeter-length dash that draws a stroke on as `k` goes 0 → 1. */
const drawOn = (len: number, k: number): string => (k >= 1 ? "" : ` stroke-dasharray="${n(len * k)} ${n(len + 1)}"`);

/**
 * A magic circle on the ground (seen at `tilt`, default 0.32): double outer rings with a band of
 * marks, a seven-point star and an inner ring, drawn on as it appears, the bands turning opposite
 * ways, glowing (`fill`), with a soft pillar of light and motes rising from it. The marks are
 * abstract geometric runes (no real script).
 */
function magicCircle(u: number, t: number, s: FxStyle): string {
  const rnd = seededRandom(s.seed);
  const color = s.fill ?? "#7ff0ff";
  const line = mixColor(color, "#ffffff", 0.65);
  const tilt = s.tilt ?? 0.32;
  const R = 260;
  const draw = easeOut(clamp(u / 0.22, 0, 1));
  const fade = clamp((1 - u) / 0.15, 0, 1);
  const pulse = 0.85 + 0.15 * Math.sin(t * 5);
  const spinA = t * 24, spinB = -t * 36;
  const C = (r: number) => 2 * Math.PI * r;
  // Seven-point star {7/3}.
  const star = Array.from({ length: 7 }, (_, i) => {
    const a = ((i * 3) / 7) * Math.PI * 2 - Math.PI / 2;
    return `${i ? "L" : "M"}${n(Math.cos(a) * R * 0.86)} ${n(Math.sin(a) * R * 0.86)}`;
  }).join("") + "Z";
  const starLen = 7 * 2 * R * 0.86 * Math.sin((3 * Math.PI) / 7);
  // Rune band: small marks round the ring (dash, ring, triangle, bar pair), appearing as it draws.
  const marks = Array.from({ length: 30 }, (_, i) => {
    const kind = Math.floor(rnd() * 4);
    if (i / 30 > draw) return "";
    const a = (i / 30) * Math.PI * 2;
    const c = Math.cos(a), sn = Math.sin(a);
    const r = R * 0.955;
    const x = c * r, y = sn * r;
    switch (kind) {
      case 0:
        return `M${n(c * R * 0.925)} ${n(sn * R * 0.925)}L${n(c * R * 0.985)} ${n(sn * R * 0.985)}`;
      case 1:
        return circ(x, y, 3.2);
      case 2:
        return `M${n(x - sn * 4)} ${n(y + c * 4)}L${n(x + sn * 4)} ${n(y - c * 4)}L${n(x + c * 4)} ${n(y + sn * 4)}Z`;
      default:
        return `M${n(x - sn * 4 - c * 2)} ${n(y + c * 4 - sn * 2)}L${n(x + sn * 4 - c * 2)} ${n(y - c * 4 - sn * 2)}M${n(x - sn * 4 + c * 2)} ${n(y + c * 4 + sn * 2)}L${n(x + sn * 4 + c * 2)} ${n(y - c * 4 + sn * 2)}`;
    }
  }).join("");
  const ticks = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    const r1 = R * 0.5, r2 = R * (i % 3 ? 0.56 : 0.62);
    return `M${n(Math.cos(a) * r1)} ${n(Math.sin(a) * r1)}L${n(Math.cos(a) * r2)} ${n(Math.sin(a) * r2)}`;
  }).join("");
  const shapes =
    `<path d="${circ(0, 0, R)}"${drawOn(C(R), draw)}/>` +
    `<path d="${circ(0, 0, R * 0.9)}"${drawOn(C(R * 0.9), draw)}/>` +
    `<g transform="rotate(${n(spinA)})"><path d="${marks}"/></g>` +
    `<g transform="rotate(${n(spinB)})"><path d="${star}"${drawOn(starLen, clamp((u - 0.05) / 0.22, 0, 1))}/></g>` +
    `<path d="${circ(0, 0, R * 0.5)}"${drawOn(C(R * 0.5), draw)}/>` +
    `<g transform="rotate(${n(spinA * 1.5)})"><path d="${ticks}"/></g>` +
    `<path d="${circ(0, 0, R * 0.18)}"${drawOn(C(R * 0.18), draw)}/>`;
  const id = `mc${s.seed}`;
  const motes = Array.from({ length: 9 }, (_, i) => {
    const v = (t * 0.5 + rnd()) % 1;
    const x = (rnd() - 0.5) * R * 1.6;
    const y = (rnd() - 0.5) * R * 0.5 * tilt - v * R * 1.5;
    const r = 5 * (1 - v);
    return `M${n(x)} ${n(y - r * 1.6)}L${n(x + r)} ${n(y)}L${n(x)} ${n(y + r * 1.6)}L${n(x - r)} ${n(y)}Z`;
  }).join("");
  // Shafts of light rising off the circle, each fading upwards and breathing on its own.
  const rays = Array.from({ length: 9 }, (_, i) => {
    const x = (i / 8 - 0.5) * R * 1.7 + (rnd() - 0.5) * R * 0.1;
    const w = R * (0.06 + rnd() * 0.12) * (1 - Math.abs(i / 8 - 0.5));
    const h = R * (0.9 + rnd() * 0.9) * draw;
    const o = draw * (0.35 + 0.65 * Math.max(0, Math.sin(t * (1.5 + rnd()) + rnd() * 6)));
    return h > 1 && o > 0.02 ? `<path d="M${n(x - w)} ${n(Math.sqrt(Math.max(0, 1 - (x / R) ** 2)) * R * tilt)}V${n(-h)}H${n(x + w)}V${n(Math.sqrt(Math.max(0, 1 - (x / R) ** 2)) * R * tilt)}Z" fill="url(#${id}-pillar)" opacity="${o2(o)}"/>` : "";
  }).join("");
  return g(
    `<defs><linearGradient id="${id}-pillar" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${color}" stop-opacity="0.6"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>` +
      rays +
      `<g transform="scale(1 ${Math.max(0.01, Math.round(tilt * 1000) / 1000)})" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="${circ(0, 0, R)}" fill="${color}" stroke="none" opacity="${o2(0.16 * draw * pulse)}"/>` +
      `<g stroke="${color}" stroke-width="10" opacity="${o2(0.35 * pulse)}">${shapes}</g>` +
      `<g stroke="${line}" stroke-width="3.5">${shapes}</g></g>` +
      `<path d="${motes}" fill="${line}" opacity="${o2(draw)}"/>`,
    `opacity="${o2(fade * clamp(u / 0.04, 0, 1))}"`,
  );
}

// ---------------------------------------------------------------------------
// Shockwave
// ---------------------------------------------------------------------------

/**
 * A shockwave: a ring of force bursting out from the origin, thick and bright at first, thinning as
 * it spreads, a coloured echo ring behind it, a faint disc of pressure inside and streaks thrown off
 * its edge. Round by default; `tilt` 0.3 lays it on the ground.
 */
function shockwave(u: number, _t: number, s: FxStyle): string {
  const color = s.fill ?? "#9fe2ff";
  const tilt = s.tilt ?? 1;
  const k = sineOut(u);
  const R = 30 + 300 * k;
  const w = 24 * (1 - u) + 2;
  const a = Math.sqrt(1 - u);
  const R2 = 30 + 300 * sineOut(clamp(u - 0.08, 0, 1));
  const streaks = Array.from({ length: 16 }, (_, i) => {
    const ang = (i / 16) * Math.PI * 2 + 0.2;
    const c = Math.cos(ang), sn = Math.sin(ang) * tilt;
    const l = 46 * (1 - u);
    return `M${n(c * (R + 6))} ${n(sn * (R + 6))}L${n(c * (R + 6 + l))} ${n(sn * (R + 6 + l))}`;
  }).join("");
  return (
    `<ellipse cx="0" cy="0" rx="${n(R)}" ry="${n(R * tilt)}" fill="${color}" opacity="${o2(0.12 * (1 - u) * (1 - u))}"/>` +
    `<ellipse cx="0" cy="0" rx="${n(R2)}" ry="${n(R2 * tilt)}" fill="none" stroke="${color}" stroke-width="${n(w * 0.7)}" opacity="${o2(0.7 * a)}"/>` +
    // The white ring with an ink line on both edges (it reads on a light set too).
    `<g opacity="${o2(a)}"><ellipse cx="0" cy="0" rx="${n(R)}" ry="${n(R * tilt)}" fill="none" stroke="${s.color}" stroke-width="${n(w + 5)}"/>` +
    `<ellipse cx="0" cy="0" rx="${n(R)}" ry="${n(R * tilt)}" fill="none" stroke="#ffffff" stroke-width="${n(w)}"/>` +
    `<path d="${streaks}" stroke="${s.color}" stroke-width="${n(3 + 3 * (1 - u))}" stroke-linecap="round"/></g>`
  );
}

// ---------------------------------------------------------------------------
// Lightning
// ---------------------------------------------------------------------------

/** A jagged line from a to b: midpoint displacement, `levels` deep, `rough` of each span sideways. */
function bolt(a: [number, number], b: [number, number], levels: number, rough: number, rnd: () => number): [number, number][] {
  let pts: [number, number][] = [a, b];
  for (let l = 0; l < levels; l++) {
    const next: [number, number][] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      const dx = x1 - x0, dy = y1 - y0;
      const off = (rnd() - 0.5) * 2 * rough;
      next.push([(x0 + x1) / 2 - dy * off, (y0 + y1) / 2 + dx * off], pts[i]);
    }
    pts = next;
  }
  return pts;
}

const polyline = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${n(x)} ${n(y)}`).join("");

/**
 * A lightning bolt striking the origin from `style.to` (default straight down from 1400 units above):
 * a jagged bolt with forks, in a glow, a coloured line and a white core, a new bolt every couple of
 * frames and flickering on and off like a real strike, with a flash where it lands. `fill` is the
 * glow colour.
 */
function lightning(u: number, t: number, s: FxStyle): string {
  const color = s.fill ?? "#8fd3ff";
  const [fx, fy] = s.to ?? [0, -1400];
  const k = Math.floor(t / 0.06);
  const vis = [1, 1, 0.2, 1, 0.9, 0.35, 1, 0.7][k % 8] * clamp((1 - u) / 0.3, 0, 1);
  if (vis <= 0.01) return "";
  const rnd = seededRandom(s.seed + k * 101);
  const main = bolt([fx, fy], [0, 0], 5, 0.24, rnd);
  const forks: string[] = [];
  for (let i = 0; i < 3; i++) {
    const at = 6 + Math.floor(rnd() * (main.length - 12));
    const [x0, y0] = main[at];
    const L = Math.hypot(fx, fy) * (0.18 + rnd() * 0.14);
    const dir = Math.atan2(-fy, -fx) + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.5);
    forks.push(polyline(bolt([x0, y0], [x0 + Math.cos(dir) * L, y0 + Math.sin(dir) * L], 3, 0.25, rnd)));
  }
  const mainD = polyline(main);
  const forkD = forks.join("");
  const strokes = (d: string, w: number) =>
    `<path d="${d}" stroke="${color}" stroke-width="${n(w * 2.6)}" opacity="0.35"/>` +
    `<path d="${d}" stroke="${color}" stroke-width="${n(w)}"/>` +
    `<path d="${d}" stroke="#ffffff" stroke-width="${n(w * 0.42)}"/>`;
  const rr = seededRandom(s.seed + k * 7);
  return g(
    `<ellipse cx="0" cy="4" rx="130" ry="30" fill="${color}" opacity="0.45"/>` +
      `<g fill="none" stroke-linejoin="miter" stroke-linecap="round">${strokes(forkD, 8)}${strokes(mainD, 17)}</g>` +
      `<path d="${jagStar(0, 0, 8, 18, 56, rr)}" fill="#ffffff"/>`,
    `opacity="${o2(vis)}"`,
  );
}

/** SVG markup of an effects-library effect at progress `u`, `t` seconds in. */
export function effectMarkup(type: EffectType, u: number, t: number, style: FxStyle): string {
  switch (type) {
    case "fire":
      return fire(u, t, style);
    case "smoke":
      return smoke(u, t, style);
    case "splash":
      return splash(u, t, style);
    case "explosion":
      return explosion(u, t, style);
    case "beam":
      return beam(u, t, style);
    case "magicCircle":
      return magicCircle(u, t, style);
    case "shockwave":
      return shockwave(u, t, style);
    case "lightning":
      return lightning(u, t, style);
  }
}
