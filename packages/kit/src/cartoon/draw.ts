/**
 * Shared drawing settings: the ink and line weights, the drawn angles (views) and their suffixes, stroke helpers, and the palette tones (`withTones`).
 */
import { longHex } from "../util";
import { type P2, type View } from "../volume";
import { type Model } from "./model";

export const INK = "#2a201e";
export const SW = 2.8;
/**
 * The line weights of the drawing being built: the painted style's own (`SW` for outlines, thinner
 * for seams and lips), or one weight for every line (`CartoonStyle.line`), set for a build.
 */
export const WEIGHT = { w: SW, uniform: false };
/** A line weight as the style draws it (one weight for everything when uniform). */
export const lw = (w: number) => (WEIGHT.uniform ? WEIGHT.w : w);
/** The three-quarter angle of the main view. */
export const Q = (36 * Math.PI) / 180;
export const deg = (d: number) => (d * Math.PI) / 180;
/** How much of the camera's pitch the head is drawn with. */
export const HEAD_PITCH = 0.3;
/**
 * The angle an anime head is drawn at from nearly the side (the view at 64°): turned a little further, for
 * its fine nose to stand out past the far cheek — at 64° it was lost in it, a face with no nose.
 */
const NEAR_PROFILE = deg(71);
/**
 * The view the head is drawn in at a camera pitch: nearly level (`HEAD_PITCH` of the pitch — seen
 * from above, the nose would come down over the mouth) and put back where the camera's pitch puts
 * the top of the neck. Everything placed on the head (its points, anchors, the ponytail's pivot,
 * the measurements) is projected with it.
 */
export const headAngle = (m: Model, yaw: number, pitch: number): View => ({ yaw: m.fineNose && yaw === VIEWS.q64 ? NEAR_PROFILE : yaw, pitch: pitch * HEAD_PITCH, dy: m.y.neckTop * (Math.cos(pitch) - Math.cos(pitch * HEAD_PITCH)) });
/** Drawn angles, in turning order (the in-betweens make turns fluid). */
export const VIEWS = {
  front: 0, half: deg(12), q24: deg(24), profile: Q, q50: deg(50), q64: deg(64), q77: deg(77), side: deg(90),
  q112: deg(112), away: deg(135), q158: deg(158), back: Math.PI,
} as const;
export type ViewKey = keyof typeof VIEWS;
/**
 * The drawn angles a raised arm is kept beside the head in by its gesture (`gestures3d`): those facing
 * the camera, three-quarters and turned away. (From nearer a side the near arm points at the camera —
 * over a big head whatever its angle — and the engine's picture-space face clearance opens it out.)
 */
export const BESIDE_VIEWS = [VIEWS.front, VIEWS.half, VIEWS.q24, VIEWS.profile, VIEWS.q50, VIEWS.away, VIEWS.q158, VIEWS.back];
/**
 * The angles a hand's drawing is mirrored in (TV proportions): the drawing has its thumb towards the
 * way the character faces (right in the picture) — from the front the far hand's would point away
 * from the body, from behind the near hand's.
 */
export const HAND_MIRROR: Record<"F" | "B", ViewKey[]> = { B: ["front", "half", "q24"], F: ["q158", "back"] };
/** The yaw the near eye, the mouth and glasses of a fully side-on face are drawn from (radians). */
export const PROFILE_EYE = deg(68);
/** A wave's forearm: how far in towards the head it leans at most, and its swing out from there (degrees). */
export const WAVE_IN = 12, WAVE_SWING = 44;
export const SUFFIX: Record<ViewKey, string> = { front: "F", half: "H", q24: "T", profile: "", q50: "U", q64: "V", q77: "W", side: "S", q112: "X", away: "A", q158: "Y", back: "K" };

export const r = (n: number) => Math.round(n * 100) / 100;
export const st = (w = SW) => `stroke="palette(ink)" stroke-width="${lw(w)}" stroke-linejoin="round" stroke-linecap="round"`;
/** Outline in a dark tone of a palette colour (`<key>Line`). */
export const stc = (key: string, w = SW) => `stroke="palette(${key}Line)" stroke-width="${lw(w)}" stroke-linejoin="round" stroke-linecap="round"`;
/** The line colour that goes with a fill (`palette(x)` → `palette(xLine)`). */
const LINE = (fill: string) => fill.replace(/palette\(([^)]+)\)/, (_, k: string) => `palette(${k.replace(/Shade$|Dark$/, "")}Line)`);
export const pts = (p: P2[]) => p.map((q) => `${r(q[0])} ${r(q[1])}`).join(" L");

/**
 * Every colour gets a shadow tone (`<key>Shade`, darker and a little cooler) and a line tone
 * (`<key>Line`, darker than its shadow: coloured lines instead of black ones).
 */
export function withTones(palette: Record<string, string>, o: { ink?: string } = {}): Record<string, string> {
  // Short hex colours (#abc) written out (#aabbcc).
  palette = Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, longHex(v)]));
  const out = { ...palette };
  // One ink for every line (a flat TV cartoon): the `ink` key and every `<key>Line`.
  if (o.ink) out.ink = longHex(o.ink);
  // A painter's shadow layer: the colour multiplied by a dusty rose (warm shadows, never grey);
  // lines multiplied further, a dark tone of the same colour.
  const multiply = (hex: string, m: [number, number, number]) => {
    const n = parseInt(hex.slice(1), 16);
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) => Math.round(v * m[i]));
    return `#${((c[0] << 16) | (c[1] << 8) | c[2]).toString(16).padStart(6, "0")}`;
  };
  for (const [k, v] of Object.entries(palette)) {
    if (!/^#[0-9a-f]{6}$/i.test(v)) continue;
    out[`${k}Shade`] = multiply(v, [0.86, 0.77, 0.8]);
    out[`${k}Line`] = o.ink ? out.ink : multiply(v, [0.46, 0.34, 0.36]);
    // A shadow tone drawn as a base colour (a neck in the head's shadow) is outlined like its colour.
    out[`${k}ShadeLine`] = out[`${k}Line`];
  }
  return out;
}
