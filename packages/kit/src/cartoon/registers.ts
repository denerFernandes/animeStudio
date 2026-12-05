/**
 * The anime registers (`CartoonStyle.anime`): what the `adventure` and `film` registers change
 * besides the eyes and the hair (drawn in `face.ts` and `model.ts`) — the palette, the emotions'
 * mouths, the mouth shapes and the teeth. The `tv` register changes nothing here.
 *
 * Both are line and shape vocabularies inspired by well-known traditions (a long-running shōnen
 * adventure TV anime; hand-drawn Japanese feature films), never a character's design.
 */
import { type P, type MouthStyle } from "../rig";
import { longHex, mix } from "../util";
import { r } from "./draw";
import { type AnimeRegister, type CartoonStyle } from "./look";

/** The anime registers, the default first. */
export const ANIME_REGISTERS: readonly AnimeRegister[] = ["tv", "adventure", "film"];

/** The register a style draws anime faces in (`tv` unless the eyes are anime and it says otherwise). */
export const registerOf = (style: Required<CartoonStyle>): AnimeRegister => (style.eyes === "anime" ? (style.anime ?? "tv") : "tv");

// ------------------------------------------------------------------ colours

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
const tone = (hex: string, k: number, dl = 0) => {
  const [h, s, l] = toHsl(hex);
  return fromHsl(h, Math.min(1, s * k), Math.max(0, Math.min(1, l + dl)));
};

/** The palette keys of clothes, hair and props (not skin, eyes or the mouth). */
const DRESS = ["hair", "hairDark", "hairLight", "top", "topDark", "top2", "top2Dark", "pocket", "bottom", "bottomDark", "shoes", "accent", "apron", "stripe", "hat", "hatDark", "lapel", "tie", "sweater", "strap", "cape", "brow", "item", "band", "veil", "flower"];

/**
 * A register's palette: `adventure` saturates the clothes and the hair (bright primaries) and
 * darkens the mouth; `film` mutes them a little towards a warm natural tone, warms the inside of the
 * mouth (a red-brown, a pink tongue) and makes the eyes a very dark brown-black.
 */
export function registerPalette(palette: Record<string, string>, style: Required<CartoonStyle>): Record<string, string> {
  const reg = registerOf(style);
  if (reg === "tv") return palette;
  const out = { ...palette };
  const hex = (v: string | undefined) => !!v && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v);
  for (const k of DRESS) {
    if (!hex(out[k])) continue;
    out[k] = reg === "adventure" ? tone(out[k], 1.25) : mix(tone(out[k], 0.8), "#cdb894", 0.1);
  }
  if (reg === "adventure") {
    out.mouth = "#3b1118";
    out.tongue = "#d4535e";
  } else {
    out.mouth = "#7a2e2a";
    out.tongue = "#e27c72";
    out.irisDeep = mix(out.irisDeep ?? "#2a1a12", "#1c120e", 0.6);
    // (One soft highlight: a light tone close to the hair's.)
    if (hex(out.hair)) out.hairLight = mix(out.hair, "#ffffff", 0.2);
    out.flush = mix(out.flush ?? "#f0a090", "#f08a7a", 0.3);
  }
  return out;
}

// ------------------------------------------------------------------ emotions and mouths

/**
 * The emotions a register draws its own way (merged over the shared ones). `adventure`: happiness
 * is the huge grin (`happy`, `joy`, `excited`, `starry`), anger a shout (`angry`, `fuming`: the
 * mouth wide open, the teeth and the tongue), surprise a big round mouth. `film`: a smile that
 * opens a little, joy a big open mouth with the tongue, anger a shout.
 */
export function registerEmotions(style: Required<CartoonStyle>): Record<string, Record<string, unknown>> {
  const reg = registerOf(style);
  if (reg === "adventure")
    return {
      happy: { "parts.eyes.variant": "open", "parts.mouth.morph.grin": 0.9, "parts.brows.morph.up": 0.4, "bones.head.rotation": -3 },
      joy: { "parts.eyes.variant": "happy", "parts.mouth.morph.grin": 1, "parts.brows.morph.up": 0.6, "bones.head.rotation": -6 },
      excited: { "parts.eyes.variant": "shine", "parts.mouth.morph.grin": 1, "parts.brows.morph.up": 0.8, "bones.head.rotation": -6 },
      starry: { "parts.eyes.variant": "sparkle", "parts.mouth.morph.grin": 1, "parts.brows.morph.up": 0.8, "bones.head.rotation": -6 },
      angry: { "parts.eyes.variant": "open", "parts.mouth.morph.shout": 1, "parts.brows.morph.cross": 1, "bones.head.rotation": 4 },
      fuming: { "parts.eyes.variant": "open", "parts.vein.variant": "on", "parts.mouth.morph.shout": 0.9, "parts.brows.morph.cross": 1, "bones.head.rotation": 4 },
      surprised: { "parts.eyes.variant": "wide", "parts.mouth.morph.E": 1, "parts.brows.morph.up": 1, "bones.head.rotation": -5 },
    };
  if (reg === "film")
    return {
      happy: { "parts.eyes.variant": "open", "parts.mouth.morph.smile": 0.8, "parts.mouth.morph.C": 0.3, "parts.brows.morph.up": 0.3, "bones.head.rotation": -3 },
      joy: { "parts.eyes.variant": "happy", "parts.mouth.morph.grin": 1, "parts.brows.morph.up": 0.5, "bones.head.rotation": -6 },
      excited: { "parts.eyes.variant": "shine", "parts.mouth.morph.grin": 0.9, "parts.brows.morph.up": 0.8, "bones.head.rotation": -6 },
      starry: { "parts.eyes.variant": "sparkle", "parts.mouth.morph.grin": 0.9, "parts.brows.morph.up": 0.8, "bones.head.rotation": -6 },
      angry: { "parts.eyes.variant": "open", "parts.mouth.morph.shout": 1, "parts.brows.morph.cross": 1, "bones.head.rotation": 4 },
      fuming: { "parts.eyes.variant": "open", "parts.vein.variant": "on", "parts.mouth.morph.shout": 0.9, "parts.brows.morph.cross": 1, "bones.head.rotation": 4 },
      surprised: { "parts.eyes.variant": "wide", "parts.mouth.morph.E": 0.8, "parts.brows.morph.up": 1, "bones.head.rotation": -5 },
    };
  return {};
}

/**
 * A register's mouth shapes (`MouthStyle.table`): `adventure`'s grin is a wide crescent past the
 * mouth's corners; `film`'s a big open D; `undefined` keeps the shared ones.
 */
export function registerMouths(style: Required<CartoonStyle>): MouthStyle["table"] {
  const reg = registerOf(style);
  if (reg === "adventure") return { grin: [26, 2.4, -2.6], shout: [26, -0.5, 0.05] };
  if (reg === "film") return { grin: [30, 1, -0.5], shout: [28, -0.5, 0.05], smile: [3.5, 2, 0] };
  return undefined;
}

/**
 * The teeth part's stroke in a register: `adventure` inks its teeth (the edge of the white band and
 * the tooth lines) with a thin ink line; the others draw a plain white band.
 */
export function teethStroke(style: Required<CartoonStyle>, w: number): Record<string, unknown> {
  return registerOf(style) === "adventure" ? { stroke: "palette(ink)", strokeWidth: r(w * 0.42), attrs: { "stroke-linejoin": "round" } } : {};
}

/** Points along a quadratic curve whose control point is half way across (`t` = share of the way). */
const quad = (a: P, c: P, b: P, t: number): P => [
  (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0],
  (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1],
];
/** Where the shares of the mouth's width the tooth lines stand at (the middle one the gap between the front teeth). */
const TOOTH_AT = [0.2, 0.34, 0.5, 0.66, 0.8];
/** The share of the width the line between the upper and lower teeth runs across. */
const ROW_AT = [0.06, 0.2, 0.35, 0.5, 0.65, 0.8, 0.94];

/**
 * Teeth for a register (`mouthInside`'s, then changed): `adventure`'s grin is all teeth — the white
 * fills the mouth — with a line between the upper and lower rows and five tooth lines across them,
 * drawn as open subpaths after the band (zero long, at the mouth's middle, in every other shape, so
 * every shape keeps the same commands); `film` shows no teeth in its open grin. `gape`: the gape's
 * teeth, given the same tooth lines (at rest).
 */
export function registerTeeth(
  style: Required<CartoonStyle>, teeth: { base: string; shapes: Record<string, string> }, L: P, R: P, scale: number, mouth: MouthStyle, gape: string,
): { teeth: { base: string; shapes: Record<string, string> }; gape: string } {
  const reg = registerOf(style);
  if (reg === "tv") return { teeth, gape };
  const shapes = { ...teeth.shapes };
  const c = `${r((L[0] + R[0]) / 2)} ${r((L[1] + R[1]) / 2)}`;
  if (reg === "film") {
    // (Collapsed in the middle of the mouth, same commands: no teeth in the laugh.)
    shapes.grin = `M${c} Q${c} ${c} Q${c} ${c} Z`;
    return { teeth: { base: teeth.base, shapes }, gape };
  }
  // The grin's geometry as `mouthPath` draws it (the corners, the lips' control points).
  const [open, smile, round] = mouth.table!.grin;
  const o = open * scale, w = R[0] - L[0], k = mouth.lift ?? 1;
  const l: P = [L[0] + w * round * 0.22, L[1] - smile * (mouth.symmetric ? 5 : 4) * k];
  const rr: P = [R[0] - w * round * 0.22, R[1] - smile * (mouth.symmetric ? 5 : 6) * k];
  const mx = (l[0] + rr[0]) / 2;
  const top: P = [mx, (l[1] + rr[1]) / 2 + smile * 3 * k - o * 0.15];
  const bot: P = [mx, (l[1] + rr[1]) / 2 + smile * 4 * k + o + o * 0.4];
  const at = (t: number, dy = 0): string => {
    const a = quad(l, top, rr, t), b = quad(l, bot, rr, t);
    return `${r(a[0])} ${r(a[1] + dy)}|${r(b[0])} ${r(b[1])}`;
  };
  // The white band: the whole mouth (the grin is all teeth).
  shapes.grin = `M${r(l[0])} ${r(l[1])} Q${r(top[0])} ${r(top[1] - 2)} ${r(rr[0])} ${r(rr[1])} Q${r(bot[0])} ${r(bot[1])} ${r(l[0])} ${r(l[1])} Z`;
  // The lines: between the rows (a bit above half way, the upper teeth longer), and across them.
  const row = ROW_AT.map((t) => {
    const [a, b] = at(t).split("|").map((q) => q.split(" ").map(Number));
    return `${r(a[0])} ${r(a[1] + (b[1] - a[1]) * 0.48)}`;
  });
  // (The row line goes across and back along itself: an open subpath is closed for the fill, and a
  // one-way curve would cut a hole in the white band.)
  const there = [...row, ...row.slice(0, -1).reverse()];
  const lines = (real: boolean) =>
    ` M${(real ? there : there.map(() => c)).join(" L")}` +
    TOOTH_AT.map((t) => {
      if (!real) return ` M${c} L${c}`;
      const [a, b] = at(t).split("|");
      return ` M${a} L${b}`;
    }).join("");
  const add = (d: string, real: boolean) => d + lines(real);
  return {
    teeth: { base: add(teeth.base, false), shapes: Object.fromEntries(Object.entries(shapes).map(([key, d]) => [key, add(d, key === "grin")])) },
    gape: add(gape, false),
  };
}

/**
 * A register's tones once `withTones` has made them: `film` softens every shadow tone half way back
 * to its colour (one soft shadow, never a hard dark cel).
 */
export function registerTones(palette: Record<string, string>, style: Required<CartoonStyle>): Record<string, string> {
  if (registerOf(style) !== "film") return palette;
  const out = { ...palette };
  for (const [k, v] of Object.entries(palette)) {
    const base = k.endsWith("Shade") ? palette[k.slice(0, -5)] : undefined;
    if (base && /^#[0-9a-f]{6}$/i.test(base) && /^#[0-9a-f]{6}$/i.test(v)) out[k] = mix(v, base, 0.45);
  }
  return out;
}
