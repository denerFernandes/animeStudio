import type { Mat } from "@anime-studio/core";
import type { LottieKeyframe, LottieProperty, LottieTransform } from "./types";

/** Lottie's transform channels for one matrix: position, rotation (°), scale (%), skew (°, axis 0). */
export interface Decomposed {
  x: number;
  y: number;
  r: number;
  sx: number;
  sy: number;
  sk: number;
}

const DEG = 180 / Math.PI;

/**
 * Splits an SVG matrix `[a, b, c, d, e, f]` into Lottie's transform, which composes as
 * translate(p) · rotate(r) · skewX(−sk) · scale(s) (anchor 0, skew axis 0). A mirrored matrix gets a
 * negative y scale. Rotation is taken as near `prevR` as possible (unwrapped), so keyframes never
 * spin the long way round between two frames.
 */
export function decompose(m: Mat, prevR?: number): Decomposed {
  const [a, b, c, d, e, f] = m;
  const sx = Math.hypot(a, b);
  if (sx < 1e-12) return { x: e, y: f, r: prevR ?? 0, sx: 0, sy: Math.hypot(c, d), sk: 0 };
  let r = Math.atan2(b, a) * DEG;
  const sy = (a * d - b * c) / sx;
  const k = sy !== 0 ? (a * c + b * d) / (sx * sy) : 0;
  if (prevR !== undefined) r += 360 * Math.round((prevR - r) / 360);
  return { x: e, y: f, r, sx: sx * 100, sy: sy * 100, sk: -Math.atan(k) * DEG };
}

/** The matrix Lottie builds from decomposed channels (the inverse of `decompose`, for tests). */
export function compose(t: Decomposed): Mat {
  const r = t.r / DEG;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const k = Math.tan(-t.sk / DEG);
  const sx = t.sx / 100;
  const sy = t.sy / 100;
  // R · Shx(k) · S
  return [cos * sx, sin * sx, (cos * k - sin) * sy, (sin * k + cos) * sy, t.x, t.y];
}

const LINEAR = { i: { x: [1], y: [1] }, o: { x: [0], y: [0] } };

const round = (v: number, step: number) => Math.round(v / step) * step;
const clean = (v: number) => (Object.is(v, -0) ? 0 : Number(v.toFixed(4)));

/**
 * One animated property from a value per frame (frame `start + i`). Keyframes a straight line
 * between their neighbours already gives (within `tolerance`) are dropped; with `hold` the values
 * step from frame to frame (switches, visibility), so only changes are kept. A property that never
 * changes is written static.
 */
export function property(values: number[][], start: number, tolerance: number, hold = false): LottieProperty {
  const v = values.map((x) => x.map((n) => clean(round(n, tolerance / 4 || 1e-4))));
  const same = (p: number[], q: number[]) => p.every((n, i) => Math.abs(n - q[i]) <= (hold ? 0 : tolerance));
  if (v.every((x) => same(x, v[0]))) return { a: 0, k: v[0] };
  const keep: number[] = [0];
  if (hold) {
    for (let i = 1; i < v.length; i++) if (!same(v[i], v[keep[keep.length - 1]])) keep.push(i);
  } else {
    let last = 0;
    for (let i = 1; i < v.length - 1; i++) {
      // Can the segment last → i + 1 stand for every frame in between?
      let ok = true;
      for (let j = last + 1; j <= i && ok; j++) {
        const u = (j - last) / (i + 1 - last);
        ok = v[j].every((n, d) => Math.abs(v[last][d] + (v[i + 1][d] - v[last][d]) * u - n) <= tolerance);
      }
      if (!ok) {
        keep.push(i);
        last = i;
      }
    }
    keep.push(v.length - 1);
  }
  const k: LottieKeyframe[] = keep.map((i, n) => {
    const kf: LottieKeyframe = { t: start + i, s: v[i] };
    if (n < keep.length - 1) {
      if (hold) kf.h = 1;
      else Object.assign(kf, LINEAR);
    }
    return kf;
  });
  return { a: 1, k };
}

/** A scalar property (rotation, opacity…) from one number per frame. */
export function scalar(values: number[], start: number, tolerance: number, hold = false): LottieProperty<number> {
  const p = property(values.map((x) => [x]), start, tolerance, hold);
  return p.a === 0 ? { a: 0, k: (p.k as number[])[0] } : (p as LottieProperty<number>);
}

/** A static Lottie transform for one matrix. */
export function staticTransform(m: Mat, opacity = 100): LottieTransform {
  const t = decompose(m);
  return {
    a: { a: 0, k: [0, 0, 0] },
    p: { a: 0, k: [clean(t.x), clean(t.y), 0] },
    s: { a: 0, k: [clean(t.sx), clean(t.sy), 100] },
    r: { a: 0, k: clean(t.r) },
    o: { a: 0, k: clean(opacity) },
    sk: { a: 0, k: clean(t.sk) },
    sa: { a: 0, k: 0 },
  };
}

/** Tolerances of the sampled transform channels: px, degrees, percent. */
export const TOLERANCE = { position: 0.05, rotation: 0.05, scale: 0.05, skew: 0.05, opacity: 0.5 };

/** An animated Lottie transform from one matrix and opacity (0–1) per frame. */
export function sampledTransform(matrices: Mat[], start: number, opacity?: number[]): LottieTransform {
  let prev: number | undefined;
  const d = matrices.map((m) => {
    const t = decompose(m, prev);
    prev = t.r;
    return t;
  });
  return {
    a: { a: 0, k: [0, 0, 0] },
    p: property(d.map((t) => [t.x, t.y, 0]), start, TOLERANCE.position),
    s: property(d.map((t) => [t.sx, t.sy, 100]), start, TOLERANCE.scale),
    r: scalar(d.map((t) => t.r), start, TOLERANCE.rotation),
    o: opacity ? scalar(opacity.map((o) => o * 100), start, TOLERANCE.opacity, true) : { a: 0, k: 100 },
    sk: scalar(d.map((t) => t.sk), start, TOLERANCE.skew),
    sa: { a: 0, k: 0 },
  };
}
