import { type Ease, type ToonDoc, type Value } from "@anime-studio/core";
import { clipValue, setKey, setKeyEase, trackKeys } from "./doc";

/** Pure helpers for the curve editor: sampled curves, value ranges, bezier ease handles. */

/** The numeric component of a value (`[x, y]` vectors: component 0 or 1), or undefined. */
export function component(v: Value | undefined, c: 0 | 1 = 0): number | undefined {
  if (typeof v === "number") return v;
  if (Array.isArray(v)) return v[c];
  return undefined;
}

/** Whether a channel's keys can be drawn as a curve (numbers or vectors). */
export function isCurveChannel(doc: ToonDoc, clip: string, channel: string): boolean {
  const keys = trackKeys(doc, clip, channel);
  return keys.length > 0 && keys.every((k) => typeof k[1] === "number" || Array.isArray(k[1]));
}

/** The curve as the engine plays it: `n + 1` samples `[t, value]` over the clip (seam-aware for loops). */
export function curveSamples(doc: ToonDoc, clip: string, channel: string, n = 200, c: 0 | 1 = 0): [number, number][] {
  const def = doc.clips?.[clip];
  if (!def) return [];
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = (def.duration * i) / n;
    const v = component(clipValue(doc, clip, channel, t), c);
    if (v !== undefined) out.push([t, v]);
  }
  return out;
}

/** The value range to show: the curve's and the keys' extremes, padded by 10% (at least ±1). */
export function valueRange(samples: [number, number][], keys: number[] = []): [number, number] {
  const vs = [...samples.map((s) => s[1]), ...keys];
  if (!vs.length) return [-1, 1];
  let lo = Math.min(...vs);
  let hi = Math.max(...vs);
  if (hi - lo < 2) {
    const mid = (hi + lo) / 2;
    lo = mid - 1;
    hi = mid + 1;
  }
  const pad = (hi - lo) * 0.1;
  return [lo - pad, hi + pad];
}

/** Sets the value of key `index` (one component of a vector), keeping its time and ease. */
export function setKeyValue(doc: ToonDoc, clip: string, channel: string, index: number, value: number, c: 0 | 1 = 0): ToonDoc {
  const k = trackKeys(doc, clip, channel)[index];
  if (!k) return doc;
  const v: Value = Array.isArray(k[1]) ? (c === 0 ? [value, k[1][1]] : [k[1][0], value]) : value;
  return setKey(doc, clip, channel, k[0], v, k[2]);
}

export type Bezier = [number, number, number, number];

/** The cubic-bezier ease of the segment arriving at key `index` (a named ease or auto → linear handles). */
export function keyBezier(doc: ToonDoc, clip: string, channel: string, index: number): Bezier | undefined {
  const k = trackKeys(doc, clip, channel)[index];
  return k && Array.isArray(k[2]) ? (k[2] as Bezier) : undefined;
}

/** Handle positions (time, value) of a bezier ease on the segment from key a to key b. */
export function easeHandles(a: [number, number], b: [number, number], ease: Bezier): [[number, number], [number, number]] {
  const dt = b[0] - a[0];
  const dv = b[1] - a[1];
  return [
    [a[0] + ease[0] * dt, a[1] + ease[1] * dv],
    [a[0] + ease[2] * dt, a[1] + ease[3] * dv],
  ];
}

/**
 * The bezier ease whose handles sit at `h1`, `h2` on the segment a → b (time clamped into the
 * segment, as CSS requires x in 0–1; a flat segment keeps the handles' heights relative to 1 px).
 */
export function handlesToEase(a: [number, number], b: [number, number], h1: [number, number], h2: [number, number]): Bezier {
  const dt = b[0] - a[0] || 1;
  const dv = b[1] - a[1] || 1;
  const cl = (v: number) => Math.max(0, Math.min(1, v));
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return [r(cl((h1[0] - a[0]) / dt)), r((h1[1] - a[1]) / dv), r(cl((h2[0] - a[0]) / dt)), r((h2[1] - a[1]) / dv)];
}

/** Gives key `index` a bezier ease (the default handles: CSS `ease-in-out`). */
export function makeBezier(doc: ToonDoc, clip: string, channel: string, index: number, ease: Bezier = [0.42, 0, 0.58, 1]): ToonDoc {
  return setKeyEase(doc, clip, channel, index, ease as Ease);
}
