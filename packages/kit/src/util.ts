/**
 * Helpers shared by the kit's builders (colours, bone directions). Internal: not exported by the
 * package.
 */
import type { P } from "./rig";

type Bone = { id: string; from?: P; to?: P; parent?: string };

const r = (n: number) => Math.round(n * 100) / 100;

/** A short hex colour (`#abc`) written out (`#aabbcc`); anything else is returned as is. */
export const longHex = (hex: string) => (/^#[0-9a-f]{3}$/i.test(hex) ? `#${[...hex.slice(1)].map((c) => c + c).join("")}` : hex);

/** A hex colour multiplied by `k` (darker below 1, lighter above), each channel clamped. */
export const shade = (hex: string, k: number) => {
  const n = parseInt(longHex(hex).slice(1), 16);
  const c = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k)));
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, "0")}`;
};

/** Blends two hex colours (`t` = 0: `a`, 1: `b`). */
export const mix = (a: string, b: string, t: number) => {
  const pa = parseInt(longHex(a).slice(1), 16), pb = parseInt(longHex(b).slice(1), 16);
  const c = [16, 8, 0].map((sh) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t));
  return `#${((c[0] << 16) | (c[1] << 8) | c[2]).toString(16).padStart(6, "0")}`;
};

/** Setup-space direction of a bone's rest form (`from` → `to`), in radians; 0 for a bone without one. */
export function restAngle(skeleton: Bone[], id: string): number {
  const b = skeleton.find((x) => x.id === id);
  if (!b?.from || !b.to) return 0;
  return Math.atan2(b.to[1] - b.from[1], b.to[0] - b.from[0]);
}

/**
 * The `forward` of an aim target (degrees): the core aims `matAngle(bone) + forward` at the target,
 * so forward is the facing direction less the bone's rest direction. `facing` is where the drawing
 * looks in setup space (default 0: along +x, a profile facing right).
 */
export const aimForward = (skeleton: Bone[], bone: string, facing = 0) => r(facing - (restAngle(skeleton, bone) * 180) / Math.PI);

const toHsl = (hex: string): [number, number, number] => {
  const n = parseInt(longHex(hex).slice(1), 16);
  const [R, G, B] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const mx = Math.max(R, G, B), mn = Math.min(R, G, B), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === R ? ((G - B) / d + 6) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
};
const fromHsl = (h: number, s: number, l: number) => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [a, b, d] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `#${[a, b, d].map((v) => Math.round(Math.max(0, Math.min(1, v + m)) * 255).toString(16).padStart(2, "0")).join("")}`;
};
/** A colour with its saturation scaled (`k`) and its lightness moved (`dl`). */
export const tone = (hex: string, k: number, dl = 0) => {
  const [h, s, l] = toHsl(hex);
  return fromHsl(h, Math.min(1, s * k), Math.max(0, Math.min(1, l + dl)));
};
