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
export const tone = (hex: string, k: number, dl = 0) => {
  const [h, s, l] = toHsl(hex);
  return fromHsl(h, Math.min(1, s * k), Math.max(0, Math.min(1, l + dl)));
};

/** The palette keys of clothes, hair and props (not skin, eyes or the mouth). */
const DRESS = ["hair", "hairDark", "hairLight", "top", "topDark", "top2", "top2Dark", "pocket", "bottom", "bottomDark", "shoes", "accent", "apron", "stripe", "hat", "hatDark", "lapel", "tie", "sweater", "strap", "cape", "brow", "item", "band", "veil", "flower", "pack", "packTrim", "packEmblem"];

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
    // (A red-brown inside, so a shout reads as a mouth, not a hole.)
    out.mouth = "#6a2620";
    out.tongue = "#d65a5a";
  } else {
    out.mouth = "#7a2e2a";
    out.tongue = "#e27c72";
    out.irisDeep = mix(out.irisDeep ?? "#2a1a12", "#1c120e", 0.6);
    // (One soft highlight: a light tone close to the hair's.)
    if (hex(out.hair)) out.hairLight = tone(out.hair, 1.06, 0.08);
    out.flush = mix(out.flush ?? "#f0a090", "#f08a7a", 0.3);
    // (The brows a clearly darker shade of the hair, so they read over the bangs.)
    if (hex(out.hair)) out.brow = mix(out.hair, "#1c120e", 0.62);
  }
  return out;
}

// ------------------------------------------------------------------ emotions and mouths

/**
 * The emotions a register draws its own way (merged over the shared ones). `adventure`: happiness
 * is the huge grin (`happy`, `joy`, `excited`, `starry`), anger a shout (`angry`, `fuming`: the
 * mouth wide open, the teeth and the tongue), surprise a big round mouth. `film`: a smile that
 * opens a little, joy a big open mouth with the tongue, anger a shout. Every anime register: fear
 * opens the mouth a little, its corners down (`scared`: a closed line read as merely serious).
 */
export function registerEmotions(style: Required<CartoonStyle>): Record<string, Record<string, unknown>> {
  const reg = registerOf(style);
  if (style.eyes !== "anime") return {};
  const scared = { scared: { "parts.eyes.variant": "wide", "parts.mouth.morph.frown": 0.6, "parts.mouth.morph.D": 0.4, "parts.brows.morph.sad": 1 } };
  if (reg === "adventure")
    return {
      ...scared,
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
      ...scared,
      happy: { "parts.eyes.variant": "open", "parts.mouth.morph.smile": 0.8, "parts.mouth.morph.C": 0.3, "parts.brows.morph.up": 0.3, "bones.head.rotation": -3 },
      joy: { "parts.eyes.variant": "happy", "parts.mouth.morph.grin": 1, "parts.brows.morph.up": 0.5, "bones.head.rotation": -6 },
      excited: { "parts.eyes.variant": "shine", "parts.mouth.morph.grin": 0.9, "parts.brows.morph.up": 0.8, "bones.head.rotation": -6 },
      starry: { "parts.eyes.variant": "sparkle", "parts.mouth.morph.grin": 0.9, "parts.brows.morph.up": 0.8, "bones.head.rotation": -6 },
      angry: { "parts.eyes.variant": "open", "parts.mouth.morph.shout": 1, "parts.brows.morph.cross": 1, "bones.head.rotation": 4 },
      fuming: { "parts.eyes.variant": "open", "parts.vein.variant": "on", "parts.mouth.morph.shout": 0.9, "parts.brows.morph.cross": 1, "bones.head.rotation": 4 },
      surprised: { "parts.eyes.variant": "wide", "parts.mouth.morph.E": 0.8, "parts.brows.morph.up": 1, "bones.head.rotation": -5 },
    };
  // (TV: anger lowers the lids towards the nose, sorrow at the outer corners — open eyes under other
  // brows read as the same face.)
  return {
    ...scared,
    sad: { "parts.eyes.variant": "droop", "parts.mouth.morph.frown": 1, "parts.brows.morph.sad": 1, "bones.head.rotation": 8 },
    angry: { "parts.eyes.variant": "mad", "parts.mouth.morph.frown": 1, "parts.brows.morph.cross": 1, "bones.head.rotation": 4 },
    fuming: { "parts.eyes.variant": "mad", "parts.vein.variant": "on", "parts.mouth.morph.frown": 0.9, "parts.mouth.morph.B": 0.4, "parts.brows.morph.cross": 1, "bones.head.rotation": 4 },
    determined: { "parts.eyes.variant": "mad", "parts.mouth.morph.frown": 0.4, "parts.brows.morph.cross": 0.8 },
  };
}

/**
 * A register's mouth shapes (`MouthStyle.table`): `adventure`'s grin is a very wide crescent past
 * the mouth's corners, the corners high towards the cheeks and the top lip's middle kept low (sag); `film`'s a big open D; `undefined` keeps the shared ones.
 */
export function registerMouths(style: Required<CartoonStyle>, theta = 0): MouthStyle["table"] {
  const reg = registerOf(style);
  if (reg === "adventure") {
    // (Turned away from the camera the crescent narrows and opens less: its far half goes round the
    // face, and the near half must stay clear of the nose and on the face; facing away, the front
    // one again.)
    const t = Math.min(1, Math.max(0, Math.min(theta, Math.PI - theta) / 0.9));
    const at = (a: number, b: number) => Math.round((a + (b - a) * t) * 100) / 100;
    return { grin: [at(34, 15), at(3.6, 2.4), at(-2.3, -0.6), at(3, 2)], shout: [at(36, 21), at(-0.4, -0.5), at(-0.5, 0.05)] };
  }
  if (reg === "film") return { grin: [30, 1, -0.5], shout: [28, -0.5, 0.05], smile: [3.5, 2, 0] };
  return undefined;
}

/**
 * The teeth part's stroke in a register: `adventure` inks its teeth (the edge of the white band and
 * the tooth lines) with a fine ink line, well under the outline's weight; the others draw a plain white band.
 */
export function teethStroke(style: Required<CartoonStyle>, w: number): Record<string, unknown> {
  return registerOf(style) === "adventure" ? { stroke: "palette(ink)", strokeWidth: r(w * 0.26), attrs: { "stroke-linejoin": "round", "stroke-linecap": "round" } } : {};
}

/** Points along a quadratic curve whose control point is half way across (`t` = share of the way). */
const quad = (a: P, c: P, b: P, t: number): P => [
  (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0],
  (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1],
];
/** The upper teeth's lines (shares of the width, from the top lip down to the gap between the rows). */
const UPPER_AT = [0.3, 0.5, 0.7];
/** The lower teeth's lines (from the gap down to the bottom lip). */
const LOWER_AT = [0.4, 0.6];
/** Where the thin gap between the rows runs (shares of the width: it stops short of the corners). */
const ROW_AT = [0.12, 0.26, 0.38, 0.5, 0.62, 0.74, 0.88];

/**
 * Teeth for a register (`mouthInside`'s, then changed): `adventure`'s grin is one white tooth band
 * filling the whole crescent (bigger than the mouth, clipped by it, its corners a little inside the
 * mouth's: only tiny dark wedges at the corners), a thin gap line between the rows and five short
 * tooth lines — three on the upper row, two on the lower — drawn as open subpaths after the band
 * (zero long, at the mouth's middle, in every other shape, so every shape keeps the same commands);
 * `film` shows no teeth in its open grin. `gape`: the gape's teeth, given the same lines (at rest).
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
  const [open, smile, round, sag = 0] = mouth.table!.grin;
  const o = open * scale, w = R[0] - L[0], k = mouth.lift ?? 1;
  const l: P = [L[0] + w * round * 0.22, L[1] - smile * (mouth.symmetric ? 5 : 4) * k];
  const rr: P = [R[0] - w * round * 0.22, R[1] - smile * (mouth.symmetric ? 5 : 6) * k];
  const mx = (l[0] + rr[0]) / 2, span = rr[0] - l[0];
  const top: P = [mx, (l[1] + rr[1]) / 2 + smile * 3 * k - o * 0.15 + sag * k];
  const bot: P = [mx, (l[1] + rr[1]) / 2 + smile * 4 * k + o + o * 0.4];
  const upAt = (t: number) => quad(l, top, rr, t), downAt = (t: number) => quad(l, bot, rr, t);
  // The gap between the rows: a little above half way (the upper teeth a touch longer).
  const gapAt = (t: number): P => { const a = upAt(t), b = downAt(t); return [a[0], a[1] + (b[1] - a[1]) * 0.47]; };
  // The white band: the whole crescent and more (the mouth clips it), its corners pulled in a
  // little so a tiny dark wedge shows at each corner.
  const il: P = [l[0] + span * 0.03, l[1]], ir: P = [rr[0] - span * 0.03, rr[1]];
  shapes.grin = `M${r(il[0])} ${r(il[1])} Q${r(top[0])} ${r(top[1] - o * 0.25)} ${r(ir[0])} ${r(ir[1])} Q${r(bot[0])} ${r(bot[1] + o * 0.25)} ${r(il[0])} ${r(il[1])} Z`;
  const pt = (p: P) => `${r(p[0])} ${r(p[1])}`;
  // (The gap line goes across and back along itself: an open subpath is closed for the fill, and a
  // one-way curve would cut a hole in the white band.)
  const row = ROW_AT.map((t) => pt(gapAt(t)));
  const there = [...row, ...row.slice(0, -1).reverse()];
  // The tooth lines run a little past the lips (the mouth's clip ends them on its line).
  const ticks = [
    ...UPPER_AT.map((t) => { const a = upAt(t); return ` M${pt([a[0], a[1] - 2])} L${pt(gapAt(t))}`; }),
    ...LOWER_AT.map((t) => { const b = downAt(t); return ` M${pt(gapAt(t))} L${pt([b[0], b[1] + 2])}`; }),
  ];
  const lines = (real: boolean) => ` M${(real ? there : there.map(() => c)).join(" L")}` + (real ? ticks.join("") : ticks.map(() => ` M${c} L${c}`).join(""));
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
