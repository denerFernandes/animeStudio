import { getEasing } from "./easing";
import { parseHex } from "./keyframes";
import { type Mat, type Vec2, apply, clamp, formatNumber as f, invert, matToString } from "./math";

/**
 * Anime timing and compositing helpers for scenes: afterimages, silhouette impact frames, authored
 * squash and stretch, scrolling and tiled layers, and the per-item look (blend mode, filter presets,
 * clip and mask). Everything here is a pure function of its inputs; the SVG it writes uses only
 * primitives that resvg (the CLI rasteriser) and browsers draw the same (`feFlood`, `feComposite`,
 * `feComponentTransfer`, `feColorMatrix`, `feGaussianBlur`, `feMerge`, `clipPath`, `mask`, `use`,
 * `mix-blend-mode`).
 */

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

/** A colour from a document, safe inside a double-quoted attribute (quotes and markup stripped). */
export const safeColor = (c: string | undefined, fallback: string): string => {
  const v = (c ?? "").replace(/["'<>&\\]/g, "").trim();
  return v || fallback;
};

/** An id made only of characters every SVG reader accepts. */
const idOf = (s: string) => s.replace(/[^\w-]/g, "_");

/** sRGB components 0..1 of a hex colour (black when it is not hex). */
function rgb01(c: string): [number, number, number] {
  const h = parseHex(c);
  return h ? [h[0] / 255, h[1] / 255, h[2] / 255] : [0, 0, 0];
}

// ---------------------------------------------------------------------------
// Afterimages
// ---------------------------------------------------------------------------

/** Defaults of the `afterimage` action. */
export const AFTERIMAGE_DEFAULTS = { duration: 0.5, count: 4, color: "#5ec8ff", tint: 0.6, opacity: 0.5 } as const;

/**
 * The tint of an afterimage copy: the drawing mixed with a flat `color` silhouette of itself by
 * `tint` (0: the drawing as it is, 1: a flat coloured shape). Set on the copy's own element.
 */
export function afterimageFilter(id: string, color: string, tint: number): string {
  const k = clamp(tint, 0, 1);
  return (
    `<filter id="${idOf(id)}" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">` +
    `<feFlood flood-color="${safeColor(color, AFTERIMAGE_DEFAULTS.color)}" result="c"/>` +
    `<feComposite in="c" in2="SourceAlpha" operator="in" result="s"/>` +
    `<feComposite in="SourceGraphic" in2="s" operator="arithmetic" k1="0" k2="${f(1 - k)}" k3="${f(k)}" k4="0"/></filter>`
  );
}

/**
 * Times of an afterimage's copies at drawing time `td`: copy k (1 = nearest) shows the actor as it
 * was `k × spacing` earlier. A copy exists while its own time lies inside the effect's span
 * `[start, end]`, so the trail grows in at the start and drains away after the end. Returns
 * `[k, time]` pairs, farthest first.
 */
export function afterimageTimes(start: number, end: number, count: number, spacing: number, td: number): [number, number][] {
  const out: [number, number][] = [];
  for (let k = count; k >= 1; k--) {
    const tk = td - k * spacing;
    if (tk >= start - 1e-9 && tk <= end + 1e-9 && tk >= 0) out.push([k, tk]);
  }
  return out;
}

/** Opacity of copy k of `count` (1 = nearest, the strongest; the farthest fades towards 0). */
export const afterimageOpacity = (opacity: number, k: number, count: number): number => opacity * (1 - (k - 1) / count);

// ---------------------------------------------------------------------------
// Impact frames
// ---------------------------------------------------------------------------

/**
 * Looks of an `impactFrame`: `flash` (the whole frame white, then black), `silhouette` (the actors,
 * props and everything in front of the set as solid shapes on a plain backdrop, the two tones swapping
 * halfway), `invert` (the whole drawing's colours inverted), `posterize` (the whole drawing reduced
 * to two tones by brightness, swapping halfway).
 */
export const IMPACT_STYLES = ["flash", "silhouette", "invert", "posterize"] as const;
export type ImpactStyle = (typeof IMPACT_STYLES)[number];

/** The SVG filter of an impact frame's look, set on each node it restyles (not for `flash`). */
export function impactFilter(id: string, style: Exclude<ImpactStyle, "flash">, ink: string, paper: string): string {
  const head = `<filter id="${idOf(id)}" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">`;
  switch (style) {
    case "silhouette":
      // A solid shape of `ink`: the alpha made hard (faint shadows drop out, half-transparent parts
      // fill in, edges stay smooth), flooded.
      return (
        head +
        `<feComponentTransfer in="SourceAlpha" result="a"><feFuncA type="table" tableValues="0 0 1 1"/></feComponentTransfer>` +
        `<feFlood flood-color="${safeColor(ink, "#000000")}"/><feComposite in2="a" operator="in"/></filter>`
      );
    case "invert":
      return head + `<feComponentTransfer><feFuncR type="table" tableValues="1 0"/><feFuncG type="table" tableValues="1 0"/><feFuncB type="table" tableValues="1 0"/></feComponentTransfer></filter>`;
    case "posterize": {
      // Brightness (Rec. 601 luma), then two tones: darker than half → ink, else paper.
      const a = rgb01(ink), b = rgb01(paper);
      const fn = (ch: string, i: number) => `<feFunc${ch} type="discrete" tableValues="${f(a[i])} ${f(b[i])}"/>`;
      return (
        head +
        `<feColorMatrix type="matrix" values="0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0 0 0 1 0"/>` +
        `<feComponentTransfer>${fn("R", 0)}${fn("G", 1)}${fn("B", 2)}</feComponentTransfer></filter>`
      );
    }
  }
}

/** A hex colour inverted (the `invert` impact frame's backdrop); other colours are kept. */
export function invertColor(c: string): string {
  const h = parseHex(c);
  return h ? `#${h.map((v) => (255 - v).toString(16).padStart(2, "0")).join("")}` : c;
}

/** The two-tone colour of a background under `posterize`: ink when darker than half, else paper. */
export function posterizeColor(c: string, ink: string, paper: string): string {
  const h = parseHex(c);
  if (!h) return paper;
  return (0.299 * h[0] + 0.587 * h[1] + 0.114 * h[2]) / 255 < 0.5 ? ink : paper;
}

// ---------------------------------------------------------------------------
// Squash and stretch on demand
// ---------------------------------------------------------------------------

/** Defaults of the `stretch` action. */
export const STRETCH_DEFAULTS = { angle: 90, duration: 0.4, anchor: "origin" } as const;

/**
 * Envelope of a `stretch` over its span (u 0..1): in over the first 20% (easing out), held to 60%,
 * then back to rest springing past it once (to about −10%) and settling at 0 at the end.
 */
export function stretchEnvelope(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  if (u < 0.2) return getEasing("easeOut")(u / 0.2);
  if (u < 0.6) return 1;
  const w = (u - 0.6) / 0.4;
  return (1 - w) * (1 - w) * Math.cos(w * 1.5 * Math.PI);
}

/**
 * Area-keeping stretch about `p`: `f` along the direction `angle` (degrees, screen space; 90 =
 * vertical) and `1/f` across it. `f` < 1 squashes.
 */
export function stretchMatrix(p: Vec2, angle: number, f0: number): Mat {
  const fac = Math.max(0.1, f0);
  const g = 1 / fac;
  const r = (angle * Math.PI) / 180;
  const c = Math.cos(r), s = Math.sin(r);
  const a = fac * c * c + g * s * s;
  const b = (fac - g) * c * s;
  const d = fac * s * s + g * c * c;
  return [a, b, b, d, p[0] - (a * p[0] + b * p[1]), p[1] - (b * p[0] + d * p[1])];
}

// ---------------------------------------------------------------------------
// Scrolling and tiled layers
// ---------------------------------------------------------------------------

/** A change of a layer's scroll speed: from `t`, over `ramp` seconds (smoothstep), to `v` (art px/s). */
export interface ScrollKey {
  t: number;
  v: Vec2;
  ramp: number;
}

/** ∫₀ᵘ smoothstep: the distance covered over a ramp's first u (0..1), per unit of speed change and time. */
const rampArea = (u: number) => u * u * u - (u * u * u * u) / 2;
const smooth = (u: number) => u * u * (3 - 2 * u);

/**
 * How far a scrolling layer's art has moved by `t` (art px): the integral of its speed, which starts
 * at `initial` and changes at each key from what it is then to the key's speed over the key's ramp
 * (a key during another's ramp takes over from the speed reached). Exact, so any frame comes out the
 * same in any order.
 */
export function scrollOffset(initial: Vec2, keys: ScrollKey[], t: number): Vec2 {
  let pos: Vec2 = [0, 0];
  let speed: Vec2 = [initial[0], initial[1]];
  let from = 0; // time `speed` (constant, or a ramp's start) is measured from
  let ramp: { t: number; d: number; a: Vec2; b: Vec2 } | null = null;
  const advance = (to: number) => {
    // Moves `pos` from `from` to `to` under the current ramp (if any) then the constant speed.
    let t0 = from;
    if (ramp && t0 < ramp.t + ramp.d) {
      const u0 = (t0 - ramp.t) / ramp.d, u1 = Math.min(1, (to - ramp.t) / ramp.d);
      for (let i = 0; i < 2; i++) pos[i] += ramp.d * (ramp.a[i] * (u1 - u0) + (ramp.b[i] - ramp.a[i]) * (rampArea(u1) - rampArea(u0)));
      t0 = Math.min(to, ramp.t + ramp.d);
      speed = u1 >= 1 ? [ramp.b[0], ramp.b[1]] : [ramp.a[0] + (ramp.b[0] - ramp.a[0]) * smooth(u1), ramp.a[1] + (ramp.b[1] - ramp.a[1]) * smooth(u1)];
      if (u1 >= 1) ramp = null;
    }
    if (to > t0 && !ramp) pos = [pos[0] + speed[0] * (to - t0), pos[1] + speed[1] * (to - t0)];
    from = to;
  };
  for (const k of keys) {
    if (k.t >= t) break;
    advance(k.t);
    if (k.ramp > 0) ramp = { t: k.t, d: k.ramp, a: [speed[0], speed[1]], b: [k.v[0], k.v[1]] };
    else {
      speed = [k.v[0], k.v[1]];
      ramp = null;
    }
  }
  advance(t);
  return pos;
}

/** Most copies of a tiled layer's art drawn along one axis (a tiny period would otherwise explode). */
const TILE_MAX = 48;

/**
 * A layer's art repeated every `period` (art px; an axis without one is not repeated) over the part
 * of its plane the frame shows, through `m` (screen ← art). The art is drawn once in a local `<defs>`
 * and placed with `<use>`, so a long run of tiles stays small. The art's first copy covers
 * `[0, period)` from its origin; one more copy is drawn at each end for art that overhangs.
 */
export function tiledMarkup(id: string, art: string, m: Mat, period: [number | undefined, number | undefined], width: number, height: number): string {
  const inv = invert(m);
  const corners = [apply(inv, [0, 0]), apply(inv, [width, 0]), apply(inv, [0, height]), apply(inv, [width, height])];
  const range = (axis: 0 | 1): number[] => {
    const p = period[axis];
    if (!(p && p > 0)) return [0];
    const lo = Math.min(...corners.map((c) => c[axis])), hi = Math.max(...corners.map((c) => c[axis]));
    let i0 = Math.floor(lo / p) - 1, i1 = Math.floor(hi / p) + 1;
    if (i1 - i0 + 1 > TILE_MAX) {
      const mid = Math.floor((i0 + i1) / 2);
      i0 = mid - TILE_MAX / 2;
      i1 = mid + TILE_MAX / 2 - 1;
    }
    const out: number[] = [];
    for (let i = i0; i <= i1; i++) out.push(i * p);
    return out;
  };
  const ref = idOf(id);
  let uses = "";
  for (const y of range(1)) for (const x of range(0)) uses += `<use href="#${ref}" x="${f(x)}" y="${f(y)}"/>`;
  return `<defs><g id="${ref}">${art}</g></defs>${uses}`;
}

// ---------------------------------------------------------------------------
// Item look: blend mode, filter presets, clip, mask
// ---------------------------------------------------------------------------

/** CSS `mix-blend-mode` values a layer, prop or actor can be composited with. */
export const BLEND_MODES = [
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
] as const;
export type CompositeBlend = (typeof BLEND_MODES)[number];

/** Where a clip or mask shape is drawn: the scene (with the item's parallax), the screen, or the item's own art. */
export const CLIP_SPACES = ["scene", "screen", "local"] as const;
export type ClipSpace = (typeof CLIP_SPACES)[number];

/** Filter presets of a layer, prop or actor (in the item's own units: they scale with it and the camera). */
export interface ItemFilter {
  /** Gaussian blur, px. */
  blur?: number;
  /** A soft halo of `color` around the drawing (`radius` px, `strength` 0..1 opacity of the halo). A number is the radius. */
  glow?: number | { radius?: number; color?: string; strength?: number };
  /** Brightness factor (1 = as drawn, 0 = black, 2 = twice as bright). */
  brightness?: number;
  /** Saturation factor (1 = as drawn, 0 = grey). */
  saturate?: number;
}

/** Defaults of the `glow` preset. */
export const GLOW_DEFAULTS = { radius: 12, color: "#fff6b0", strength: 0.9 } as const;

/** Whether a filter preset changes anything (an empty `{}` or all-neutral values: no filter). */
export function hasItemFilter(fl: ItemFilter | undefined): fl is ItemFilter {
  if (!fl) return false;
  return !!(fl.blur && fl.blur > 0) || fl.glow !== undefined || (fl.brightness !== undefined && fl.brightness !== 1) || (fl.saturate !== undefined && fl.saturate !== 1);
}

/**
 * The SVG filter of an item's presets, in order: saturate, brightness, blur, then the glow drawn
 * under the result. Its region has room for the blur and the glow around the item's box.
 */
export function itemFilterDef(id: string, fl: ItemFilter, size?: [number, number]): string {
  let body = "";
  let last = "SourceGraphic";
  let n = 0;
  const step = (prim: string) => {
    const out = `r${n++}`;
    body += prim.replace("IN", last).replace("OUT", out);
    last = out;
  };
  if (fl.saturate !== undefined && fl.saturate !== 1) step(`<feColorMatrix in="IN" type="saturate" values="${f(Math.max(0, fl.saturate))}" result="OUT"/>`);
  if (fl.brightness !== undefined && fl.brightness !== 1) {
    const s = f(Math.max(0, fl.brightness));
    step(`<feComponentTransfer in="IN" result="OUT"><feFuncR type="linear" slope="${s}"/><feFuncG type="linear" slope="${s}"/><feFuncB type="linear" slope="${s}"/></feComponentTransfer>`);
  }
  if (fl.blur && fl.blur > 0) step(`<feGaussianBlur in="IN" stdDeviation="${f(fl.blur)}" result="OUT"/>`);
  if (fl.glow !== undefined) {
    const g = typeof fl.glow === "number" ? { radius: fl.glow } : fl.glow;
    const radius = Math.max(0, g.radius ?? GLOW_DEFAULTS.radius);
    const color = safeColor(g.color, GLOW_DEFAULTS.color);
    const strength = clamp(g.strength ?? GLOW_DEFAULTS.strength, 0, 1);
    // The drawing's alpha blurred and boosted (×3: the halo stays dense out to about half the radius,
    // then fades), filled with the colour, under the drawing.
    body +=
      `<feGaussianBlur in="${last}" stdDeviation="${f(radius / 2)}" result="gb"/>` +
      `<feComponentTransfer in="gb" result="ga"><feFuncA type="linear" slope="3"/></feComponentTransfer>` +
      `<feFlood flood-color="${color}" flood-opacity="${f(strength)}"/><feComposite in2="ga" operator="in" result="g1"/>` +
      `<feMerge><feMergeNode in="g1"/><feMergeNode in="${last}"/></feMerge>`;
  }
  // The region (a fraction of the item's box) leaves room for the blur and the halo: from the art's
  // size when it is known (a small lamp with a wide glow needs more than its own size around it),
  // else half the box on each side.
  const glowR = fl.glow === undefined ? 0 : typeof fl.glow === "number" ? fl.glow : (fl.glow.radius ?? GLOW_DEFAULTS.radius);
  const reach = 3 * (fl.blur ?? 0) + 1.6 * glowR + 2;
  const margin = (axis: 0 | 1) => (size && size[axis] > 0 ? clamp(reach / size[axis], 0.1, 20) : 0.5);
  const [mx, my] = [margin(0), margin(1)];
  return (
    `<filter id="${idOf(id)}" x="${f(-mx * 100)}%" y="${f(-my * 100)}%" width="${f((1 + 2 * mx) * 100)}%" height="${f((1 + 2 * my) * 100)}%" color-interpolation-filters="sRGB">` +
    `${body}</filter>`
  );
}

/**
 * A clip path: `art` (shapes: path, rect, circle, ellipse, polygon, text, use) placed by `m` in the
 * user space of the screen-space wrapper it is set on. Only the inside of the shapes shows.
 */
export function clipDef(id: string, art: string, m: Mat): string {
  return `<clipPath id="${idOf(id)}" clipPathUnits="userSpaceOnUse" transform="${matToString(m)}">${art}</clipPath>`;
}

/** A luminance mask: `art` placed by `m`; white shows the item, black hides it, greys fade it. */
export function maskDef(id: string, art: string, m: Mat): string {
  return `<mask id="${idOf(id)}"><g transform="${matToString(m)}">${art}</g></mask>`;
}

/** The id `clipDef` / `maskDef` / filter defs get for an item key and a kind. */
export const lookId = (kind: "clip" | "mask" | "look", key: string): string => `${kind}-${idOf(key)}`;
