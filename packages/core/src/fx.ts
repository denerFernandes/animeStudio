import { getEasing } from "./easing";
import { EFFECT_ANCHORS, EFFECT_DURATIONS, EFFECT_TYPES, effectMarkup, isEffect } from "./fxlib";
import { mixColor } from "./keyframes";
import { clamp, formatNumber as f, seededRandom } from "./math";

/**
 * Cartoon effects ("emanata"): procedural, deterministic SVG drawn around a character or at a
 * scene point. Each effect is a pure function of its normalized progress `u` (0..1) and local time.
 * Coordinates are in fx space: origin at the anchor, 1 unit ≈ 1 px of the character's setup space,
 * y down; the scene scales/flips it with the actor.
 */

export const FX_TYPES = [
  "surprise",
  "exclaim",
  "question",
  "sweat",
  "sparkle",
  "dust",
  "hearts",
  "zzz",
  "anger",
  "impact",
  "gloom",
  "notes",
  "stars",
  "lightbulb",
  "birds",
  // Anime effects.
  "focusLines",
  "speedLines",
  "impactFrame",
  "burst",
  "aura",
  "ghost",
  "caption",
  // Comics.
  "speech",
  // The effects-animation library (fxlib.ts).
  ...EFFECT_TYPES,
] as const;

/** Effects drawn in screen space (fixed to the frame, never moved by the camera). */
export const SCREEN_FX: readonly FxType[] = ["focusLines", "speedLines", "impactFrame", "caption"];
/** Effects drawn just behind their actor. */
export const BEHIND_FX: readonly FxType[] = ["aura"];
/**
 * Where a screen-space line effect (`speedLines`, `focusLines`) is layered: `behind` the actors
 * (over the set), `replace` (a plain backdrop in place of the set, the actors drawn clean on top)
 * or `over` everything.
 */
export const FX_LAYERS = ["behind", "replace", "over"] as const;
export type FxLayer = (typeof FX_LAYERS)[number];
/** Effects that take a `layer` (the others are placed by their type). */
export const LAYERED_FX: readonly FxType[] = ["speedLines", "focusLines"];
/** Default `layer` of the effects that take one. */
export const FX_DEFAULT_LAYER: FxLayer = "behind";
/**
 * Default actor anchor of effects that are not drawn at the head: a `burst` lands on the body (a
 * contact point, never over the face), an `aura` rises from the feet. Others: `head` if present.
 */
export const FX_DEFAULT_ANCHOR: Partial<Record<FxType, string>> = { burst: "body", aura: "origin", ...EFFECT_ANCHORS };
/** Where the `body` pseudo-anchor sits, from the feet (0) to the head anchor (1). */
export const BODY_ANCHOR_AT = 0.6;
/** Caption looks: a title card, a shouted impact word, a big K.O., a place name. */
export const CAPTION_STYLES = ["title", "impact", "ko", "place"] as const;
/** Speech balloon looks (`speech` fx `style`): a spoken line, a thought cloud, a shout burst. */
export const SPEECH_STYLES = ["say", "think", "shout"] as const;
export type SpeechStyle = (typeof SPEECH_STYLES)[number];
/** Effects whose markup reads like text: never mirrored with a flipped actor (moved to its other side instead). */
export const GLYPH_FX: readonly FxType[] = ["question", "exclaim", "zzz", "notes", "speech"];

export type FxType = (typeof FX_TYPES)[number];

/** Default duration (s) of each effect. */
export const FX_DURATIONS: Record<FxType, number> = {
  surprise: 0.7,
  exclaim: 0.9,
  question: 1.2,
  sweat: 1.4,
  sparkle: 1.2,
  dust: 0.6,
  hearts: 1.6,
  zzz: 2.4,
  anger: 1.0,
  impact: 0.35,
  gloom: 1.8,
  notes: 2.0,
  stars: 1.6,
  lightbulb: 1.2,
  birds: 3.2,
  focusLines: 1.2,
  speedLines: 0.8,
  impactFrame: 0.14,
  burst: 0.35,
  aura: 3,
  ghost: 4,
  caption: 2,
  speech: 2,
  ...EFFECT_DURATIONS,
};

export interface FxStyle {
  /** Line / ink color. */
  color: string;
  /** Secondary fill (sweat drop, hearts, sparkles…). */
  fill?: string;
  seed: number;
  /** caption: the text and its look. */
  text?: string;
  variant?: string;
  /** speedLines: direction of travel (degrees, 0 = to the right). */
  angle?: number;
  /** Screen size (screen-space effects). */
  width?: number;
  height?: number;
  /**
   * speedLines/focusLines with `layer: "replace"`: a backdrop painted under the lines in place of
   * the set — its colour and the frame's box `[x, y, width, height]` in fx space.
   */
  backdrop?: { color: string; box: [number, number, number, number] };
  /** beam / lightning: the other end, in fx space. */
  to?: [number, number];
  /** magicCircle / shockwave / splash: how round the ground ring is seen (1 = a circle, 0.3 = lying on the ground). */
  tilt?: number;
  /** The effect's duration (s), for effects that pace themselves by it. */
  duration?: number;
  /** speech: the side the speaker faces (1 right, -1 left): the balloon leans that way. */
  dir?: number;
}

const backOut = getEasing("backOut");
const easeOut = getEasing("easeOut");
const sineInOut = getEasing("sineInOut");

/** Standard envelope: pop in over `inT`, fade out over the last `outT` of the effect (0..1). */
function envelope(u: number, inT = 0.18, outT = 0.3): { pop: number; alpha: number } {
  return {
    pop: backOut(clamp(u / inT, 0, 1)),
    alpha: clamp((1 - u) / outT, 0, 1),
  };
}

const line = (x1: number, y1: number, x2: number, y2: number, color: string, w: number) =>
  `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${color}" stroke-width="${f(w)}" stroke-linecap="round"/>`;

const g = (content: string, attrs: string) => `<g ${attrs}>${content}</g>`;

const backdropRect = (b: NonNullable<FxStyle["backdrop"]>) =>
  `<rect x="${f(b.box[0])}" y="${f(b.box[1])}" width="${f(b.box[2])}" height="${f(b.box[3])}" fill="${b.color}"/>`;

/** Four-point sparkle star. */
const star = (x: number, y: number, r: number, fill: string, stroke: string) =>
  `<path d="M${f(x)} ${f(y - r)} Q${f(x + r * 0.18)} ${f(y - r * 0.18)} ${f(x + r)} ${f(y)} Q${f(x + r * 0.18)} ${f(y + r * 0.18)} ${f(x)} ${f(y + r)} Q${f(x - r * 0.18)} ${f(y + r * 0.18)} ${f(x - r)} ${f(y)} Q${f(x - r * 0.18)} ${f(y - r * 0.18)} ${f(x)} ${f(y - r)} Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>`;

const heart = (s: number, fill: string, stroke: string) =>
  `<path d="M0 ${f(s * 0.35)} C${f(-s)} ${f(-s * 0.35)} ${f(-s * 0.45)} ${f(-s * 1.05)} 0 ${f(-s * 0.45)} C${f(s * 0.45)} ${f(-s * 1.05)} ${f(s)} ${f(-s * 0.35)} 0 ${f(s * 0.35)} Z" fill="${fill}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/>`;

/** Smooth deterministic flicker in [-1, 1]: two incommensurate sines (no frame-to-frame noise). */
const flicker = (t: number, freq: number, phase: number) => Math.sin(t * freq + phase) * 0.6 + Math.sin(t * freq * 1.73 + phase * 2.1) * 0.4;

/**
 * A flame tongue: a lens of flame swelling out to `w` either side of (x, y), tapering down to a
 * root `w × 1.3` below it (so neighbouring tongues melt into one mass, no ledges) and up to a
 * pointed tip `h` above it, bent sideways by `lean` — an S-curve along its length.
 */
function tongue(x: number, y: number, w: number, h: number, lean: number): string {
  const tx = x + lean, ty = y - h;
  const bx = x - lean * 0.25, by = y + w * 1.3;
  return (
    `M${f(x - w)} ${f(y)}` +
    ` C${f(x - w)} ${f(y - h * 0.38)} ${f(x - w * 0.5 + lean * 0.55)} ${f(y - h * 0.72)} ${f(tx)} ${f(ty)}` +
    ` C${f(x + w * 0.5 + lean * 0.55)} ${f(y - h * 0.72)} ${f(x + w)} ${f(y - h * 0.38)} ${f(x + w)} ${f(y)}` +
    ` C${f(x + w)} ${f(y + w * 0.55)} ${f(bx + w * 0.3)} ${f(by - w * 0.1)} ${f(bx)} ${f(by)}` +
    ` C${f(bx - w * 0.3)} ${f(by - w * 0.1)} ${f(x - w)} ${f(y + w * 0.55)} ${f(x - w)} ${f(y)} Z`
  );
}

/**
 * The flame tongues of a battle aura in fx space (origin between the feet, y up negative), for a
 * figure about 520 units tall: a lower row hugging the legs and torso, an upper row around the
 * shoulders and head, and a crown above it. [x, y, half width, height, outward lean].
 */
const AURA_TONGUES: readonly [number, number, number, number, number][] = [
  // Around the feet and legs: narrow at the ground.
  [-58, -60, 44, 250, -34],
  [58, -60, 44, 250, 34],
  [0, -80, 64, 470, 0],
  // Flaring out at the waist and the shoulders.
  [-112, -170, 50, 250, -48],
  [112, -170, 50, 250, 48],
  [-52, -190, 58, 300, -18],
  [52, -190, 58, 300, 18],
  [-100, -330, 44, 210, -38],
  [100, -330, 44, 210, 38],
  // Licking up around the head; the crown above it.
  [-40, -380, 52, 280, -14],
  [40, -380, 52, 280, 14],
  [0, -430, 56, 270, 0],
];

/**
 * Battle aura: tongues of flame licking up around the actor, in three nested layers (outer colour,
 * a hotter middle, a pale core) over a soft blurred halo, with a glow inside and small wisps that
 * break off the top and rise. Everything moves continuously with `t` (smooth sines with seeded
 * phases), so consecutive frames flicker smoothly instead of jumping.
 */
function auraMarkup(u: number, t: number, style: FxStyle): string {
  const rnd = seededRandom(style.seed);
  // Custom colour: the layers lighten towards white; default: red → orange → pale yellow fire.
  const outer = style.fill ?? "#ff3b4e";
  const mid = style.fill ? mixColor(style.fill, "#ffffff", 0.45) : "#ffb347";
  const core = style.fill ? mixColor(style.fill, "#ffffff", 0.85) : "#fff3c8";
  // Flames shoot up as it starts, die down as it ends.
  const grow = 0.35 + 0.65 * easeOut(clamp(u / 0.12, 0, 1)) * (0.6 + 0.4 * clamp((1 - u) / 0.1, 0, 1));
  const alpha = clamp(u / 0.08, 0, 1) * clamp((1 - u) / 0.1, 0, 1);
  // Per-tongue phases and speeds (fixed by the seed), shared by the layers with an offset each.
  const tune = AURA_TONGUES.map(() => ({ p: rnd() * Math.PI * 2, q: rnd() * Math.PI * 2, fh: 5 + rnd() * 3, fl: 4 + rnd() * 3, h: 0.9 + rnd() * 0.2 }));
  const layer = (k: number, salt: number) =>
    AURA_TONGUES.map(([x, y, w, h, lean], i) => {
      const c = tune[i];
      const hh = h * c.h * grow * (1 + 0.13 * flicker(t, c.fh, c.p + salt));
      const ll = lean * (0.7 + 0.3 * grow) + 16 * flicker(t, c.fl, c.q + salt);
      const ww = w * (1 + 0.06 * flicker(t, c.fh * 0.8, c.q + salt * 2));
      // Nested layers shrink towards the middle of the body.
      return tongue(x * k, -250 + (y + 250) * k, ww * k, hh * k, ll * k);
    }).join(" ");
  const id = `aura${style.seed}`;
  // Wisps: little flames that break off the top, rise, shrink and fade (each on its own cycle).
  const wisps = Array.from({ length: 5 }, (_, i) => {
    const v = (t * (0.8 + rnd() * 0.4) + rnd()) % 1;
    const x0 = (rnd() - 0.5) * 180;
    const x = x0 + 14 * Math.sin(t * 4 + i * 1.9) + x0 * v * 0.3;
    const y = (-430 - v * 330) * (0.4 + 0.6 * grow);
    const s = 34 * (1 - v);
    return `<path d="${tongue(x, y, s * 0.55, s * 1.9, 6 * Math.sin(t * 6 + i))}" fill="${outer}" opacity="${f(Math.sin(v * Math.PI))}"/>`;
  }).join("");
  const outerD = layer(1, 0);
  return g(
    `<defs><filter id="${id}-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="18"/></filter>` +
      `<filter id="${id}-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter>` +
      `<radialGradient id="${id}-glow" cx="0.5" cy="0.55" r="0.5"><stop offset="0" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="0.45" stop-color="${core}" stop-opacity="0.55"/><stop offset="1" stop-color="${core}" stop-opacity="0"/></radialGradient></defs>` +
      // A soft halo around the flames, then the crisp outer flames, the hotter middle and the core.
      `<path d="${outerD}" fill="${outer}" opacity="0.55" filter="url(#${id}-soft)" transform="translate(0 -250) scale(1.08) translate(0 250)"/>` +
      wisps +
      `<path d="${outerD}" fill="${outer}"/>` +
      `<path d="${layer(0.76, 1.3)}" fill="${mid}"/>` +
      `<path d="${layer(0.5, 2.6)}" fill="${core}" filter="url(#${id}-blur)"/>` +
      // The glow inside: brightest behind the chest, fading out before the flames' edge.
      `<ellipse cx="0" cy="-260" rx="${f(150 * (0.9 + 0.1 * grow))}" ry="${f(260 * grow)}" fill="url(#${id}-glow)" opacity="${f(0.75 + 0.15 * flicker(t, 9, rnd() * 6))}"/>`,
    `opacity="${f(alpha)}"`,
  );
}

/**
 * Width of a line of balloon text in em, character by character (a bold sans: capitals and m/w
 * wide, i/l/punctuation narrow, about 0.58 em otherwise), `heavy` for the shout's black weight.
 */
function speechWidth(line: string, heavy = false): number {
  let w = 0;
  for (const ch of line) {
    if (ch === " ") w += 0.3;
    else if ("MWmw@%".includes(ch)) w += 0.88;
    else if ("iljI.,:;!'|".includes(ch)) w += 0.3;
    else if ('ftr()-"'.includes(ch)) w += 0.4;
    else if (ch >= "A" && ch <= "Z") w += 0.72;
    else if (ch >= "0" && ch <= "9") w += 0.6;
    else w += 0.58;
  }
  return w * (heavy ? 1.06 : 1);
}

/** Greedy line breaking at spaces: no line longer than `max` characters (unless one word is). */
function greedyLines(words: string[], max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of words) {
    if (cur && cur.length + 1 + word.length > max) {
      out.push(cur);
      cur = word;
    } else cur = cur ? `${cur} ${word}` : word;
  }
  out.push(cur);
  return out;
}

/**
 * Splits balloon text into lines: at every "\n", then at spaces into as few lines as fit `max`
 * characters, balanced so the lines are about the same length (no lone word on the last line; a
 * single word longer than `max` keeps a line of its own).
 */
export function wrapSpeech(text: string, max = 20): string[] {
  return text.split("\n").flatMap((para) => {
    const words = para.split(/\s+/).filter(Boolean);
    const n = greedyLines(words, max).length;
    for (let w = Math.ceil(para.trim().length / n); w < max; w++) {
      const lines = greedyLines(words, w);
      if (lines.length <= n) return lines;
    }
    return greedyLines(words, max);
  });
}

/**
 * A comic speech balloon above the anchor (a head): `say` — a rounded balloon with a tail pointing
 * down at the speaker; `think` — a cloud with little puffs trailing down to the head; `shout` — a
 * spiky burst with bold text that trembles. The tail's tip sits 70 units above and a little in
 * front of the anchor (`dir`: the side the speaker faces), the balloon above it, leaning forward.
 * It pops up out of the tail over 0.2 s and fades out over the last 0.25 s; the text is never
 * mirrored. Fill `fill` (white), ink `color`.
 */
function speechMarkup(t: number, style: FxStyle): string {
  const c = style.color;
  const fill = style.fill ?? "#ffffff";
  const v = (style.variant ?? "say") as SpeechStyle;
  const dir = (style.dir ?? 1) < 0 ? -1 : 1;
  const lines = wrapSpeech(style.text ?? "", v === "shout" ? 16 : 20);
  const size = v === "shout" ? 40 : 34;
  const lh = size * 1.18;
  const textW = Math.max(0.6, ...lines.map((l) => speechWidth(l, v === "shout"))) * size;
  const padX = v === "say" ? 30 : 44;
  const padY = v === "say" ? 20 : 32;
  const w = textW + padX * 2;
  const h = lines.length * lh + padY * 2;
  // The tail's tip, then the balloon above it, its near edge just behind the tip.
  const tip: [number, number] = [dir * 26, -70];
  const gap = v === "think" ? 70 : 46;
  const cx = dir * (w / 2 - 54);
  const cy = tip[1] - gap - h / 2;
  const life = style.duration ?? 2;
  const pop = backOut(clamp(t / 0.2, 0, 1));
  const alpha = clamp((life - t) / 0.25, 0, 1) * clamp(t / 0.06, 0, 1);
  const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const text =
    `<text x="${f(cx)}" y="${f(cy - (lines.length * lh) / 2 + size * 0.86)}" text-anchor="middle" font-family="'Avenir Next', 'Helvetica Neue', Arial, sans-serif" font-weight="${v === "shout" ? 900 : 700}" font-size="${size}" fill="${c}">` +
    lines.map((l, i) => `<tspan x="${f(cx)}"${i ? ` dy="${f(lh)}"` : ""}>${esc(l)}</tspan>`).join("") +
    `</text>`;
  const ink = `stroke="${c}" stroke-width="4" stroke-linejoin="round"`;
  let body: string;
  if (v === "think") {
    // A cloud: an ellipse ringed with overlapping puffs (inked as one outline), puffs trailing down.
    const rx = w / 2, ry = h / 2;
    const n = Math.max(8, Math.round((rx + ry) / 26));
    const bumps = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return `<circle cx="${f(cx + Math.cos(a) * rx * 0.92)}" cy="${f(cy + Math.sin(a) * ry * 0.88)}" r="${f(26 + (i % 2) * 8)}"/>`;
    }).join("");
    const cloud = `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}"/>${bumps}`;
    const puffs = [0.15, 0.45, 0.78]
      .map((k, i) => `<circle cx="${f(tip[0] + dir * 14 * k)}" cy="${f(tip[1] - (gap + 6) * k)}" r="${f(7 + i * 5)}" fill="${fill}" ${ink}/>`)
      .join("");
    // Ink: the shapes stroked wide under the fill, so the overlaps read as one outline.
    body = puffs + `<g fill="${c}" stroke="${c}" stroke-width="8">${cloud}</g><g fill="${fill}">${cloud}</g>`;
  } else if (v === "shout") {
    // A burst: spikes round an ellipse, a zigzag tail. The spikes' valleys (0.86 of the ellipse)
    // must clear the text's corners, so the ellipse is sized from the text, not from the box.
    const ry = h / 2 + 16;
    const corner = Math.min(0.95, (lines.length * lh) / 2 / ry);
    const rx = Math.max(w / 2 + 18, (textW / 2 + 14) / (0.86 * Math.sqrt(1 - corner * corner)));
    const n = Math.max(14, Math.round((rx + ry) / 18));
    const rr = seededRandom(style.seed);
    const pts = Array.from({ length: n * 2 }, (_, i) => {
      const a = (i / (n * 2)) * Math.PI * 2;
      const k = i % 2 ? 0.86 : 1.06 + rr() * 0.12;
      return `${f(cx + Math.cos(a) * rx * k)} ${f(cy + Math.sin(a) * ry * k)}`;
    });
    const by = cy + ry * 0.7;
    const tail = `M${f(tip[0] - dir * 4)} ${f(by)} L${f(tip[0] + dir * 22)} ${f(tip[1] - gap * 0.5)} L${f(tip[0] - dir * 4)} ${f(tip[1] - gap * 0.4)} L${f(tip[0])} ${f(tip[1])} L${f(tip[0] + dir * 30)} ${f(tip[1] - gap * 0.62)} L${f(tip[0] + dir * 14)} ${f(tip[1] - gap * 0.72)} L${f(tip[0] + dir * 48)} ${f(by)} Z`;
    body = `<path d="${tail}" fill="${fill}" ${ink}/><path d="M${pts.join(" L")} Z" fill="${fill}" ${ink}/>`;
  } else {
    // A rounded balloon with a curved tail; the tail's base is covered by the balloon's fill.
    const r = Math.min(h / 2, 34);
    const x0 = cx - w / 2, y0 = cy - h / 2;
    const bx = tip[0] + dir * 30, by = y0 + h - 2;
    const tail = `M${f(bx - dir * 18)} ${f(by)} Q${f(tip[0] + dir * 6)} ${f(tip[1] - gap * 0.45)} ${f(tip[0])} ${f(tip[1])} Q${f(tip[0] + dir * 22)} ${f(tip[1] - gap * 0.55)} ${f(bx + dir * 18)} ${f(by)} Z`;
    body =
      `<path d="${tail}" fill="${fill}" ${ink}/>` +
      `<rect x="${f(x0)}" y="${f(y0)}" width="${f(w)}" height="${f(h)}" rx="${f(r)}" fill="${fill}" ${ink}/>` +
      `<path d="M${f(bx - dir * 15)} ${f(by - 3)} L${f(bx + dir * 15)} ${f(by - 3)} L${f(bx + dir * 15)} ${f(by + 3.5)} L${f(bx - dir * 15)} ${f(by + 3.5)} Z" fill="${fill}"/>`;
  }
  const jit = v === "shout" ? Math.sin(t * 61) * 2.5 : 0;
  return g(body + text, `transform="translate(${f(tip[0] + jit)} ${f(tip[1])}) scale(${f(pop)}) translate(${f(-tip[0])} ${f(-tip[1])})" opacity="${f(alpha)}"`);
}

/**
 * SVG markup of an effect at progress `u` (0..1), `t` seconds into the effect.
 * The anchor is the origin: head-type effects draw above it, `dust`/`impact` around it.
 */
export function fxMarkup(type: FxType, u: number, t: number, style: FxStyle): string {
  if (isEffect(type)) return effectMarkup(type, u, t, style);
  const c = style.color;
  const rnd = seededRandom(style.seed);
  const { pop, alpha } = envelope(u);
  switch (type) {
    case "surprise": {
      // Radiating strokes above the head, like the comic's "\ | /": shoot out, then fade.
      const out = easeOut(clamp(u / 0.35, 0, 1));
      const lines = [-42, -16, 12, 38]
        .map((deg, i) => {
          const a = ((deg - 90) * Math.PI) / 180;
          const r0 = 26 + out * 14 + i * 2;
          const r1 = r0 + 18 * pop;
          return line(Math.cos(a) * r0, Math.sin(a) * r0 - 20, Math.cos(a) * r1, Math.sin(a) * r1 - 20, c, 5);
        })
        .join("");
      return g(lines, `opacity="${f(alpha)}"`);
    }
    case "exclaim": {
      const s = pop;
      const wob = Math.sin(t * 28) * 6 * (1 - clamp(u / 0.4, 0, 1));
      return g(
        `<path d="M-7 -96 L7 -96 L4 -44 L-4 -44 Z" fill="${style.fill ?? "#E4473B"}" stroke="${c}" stroke-width="3.5" stroke-linejoin="round"/><circle cx="0" cy="-26" r="7" fill="${style.fill ?? "#E4473B"}" stroke="${c}" stroke-width="3.5"/>`,
        `transform="translate(0 -30) rotate(${f(wob)}) scale(${f(s)})" opacity="${f(alpha)}"`,
      );
    }
    case "question": {
      const bob = Math.sin(t * 5) * 4;
      const tilt = Math.sin(t * 3.4) * 8;
      return g(
        `<path d="M-14 -88 C-14 -110 16 -112 18 -92 C20 -76 2 -72 2 -56" fill="none" stroke="${c}" stroke-width="8" stroke-linecap="round"/><circle cx="2" cy="-38" r="5.5" fill="${c}"/>`,
        `transform="translate(0 ${f(-30 + bob)}) rotate(${f(tilt)}) scale(${f(pop)})" opacity="${f(alpha)}"`,
      );
    }
    case "sweat": {
      // A drop appears at the back of the head and slides down.
      const slide = sineInOut(clamp((u - 0.15) / 0.7, 0, 1)) * 34;
      const fill = style.fill ?? "#9FD3F5";
      return g(
        `<path d="M0 -18 C8 -6 12 2 12 8 C12 16 6 20 0 20 C-6 20 -12 16 -12 8 C-12 2 -8 -6 0 -18 Z" fill="${fill}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/><path d="M-5 6 C-5 2 -3 -1 -1 -4" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>`,
        `transform="translate(-34 ${f(-40 + slide)}) scale(${f(pop * 0.9)})" opacity="${f(alpha)}"`,
      );
    }
    case "sparkle": {
      const fill = style.fill ?? "#FFE27A";
      const stars = Array.from({ length: 4 }, (_, i) => {
        const x = (rnd() - 0.5) * 120;
        const y = -40 - rnd() * 90;
        const phase = rnd();
        const tw = Math.max(0, Math.sin((u * 2.2 + phase) * Math.PI));
        return star(x, y, 9 + 9 * tw * pop, fill, c);
      }).join("");
      return g(stars, `opacity="${f(alpha)}"`);
    }
    case "dust": {
      // Puffs expanding sideways from the feet.
      const k = easeOut(u);
      const puffs = [-1, 1]
        .flatMap((side) =>
          [0, 1, 2].map((i) => {
            const x = side * (14 + k * (30 + i * 18));
            const y = -6 - i * 5 - k * 6;
            const r = (7 + i * 2) * (0.6 + k * 0.8);
            return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${style.fill ?? "#F1E6D2"}" stroke="${c}" stroke-width="2.5"/>`;
          }),
        )
        .join("");
      return g(puffs, `opacity="${f(clamp((1 - u) / 0.5, 0, 1))}"`);
    }
    case "hearts": {
      const fill = style.fill ?? "#F06292";
      return Array.from({ length: 3 }, (_, i) => {
        const delay = i * 0.18;
        const v = clamp((u - delay) / (1 - delay), 0, 1);
        if (v <= 0) return "";
        const x = (i - 1) * 28 + Math.sin(t * 4 + i) * 6;
        const y = -50 - v * 70;
        const s = 10 * backOut(clamp(v / 0.25, 0, 1));
        return g(heart(s, fill, c), `transform="translate(${f(x)} ${f(y)})" opacity="${f(clamp((1 - v) / 0.35, 0, 1))}"`);
      }).join("");
    }
    case "zzz": {
      // (They rise at their own pace however long it lasts: one cut short fades out where it is.)
      const rise = (t / FX_DURATIONS.zzz) * 1.6;
      return [0, 1, 2]
        .map((i) => {
          const v = (rise + i / 3) % 1;
          const x = 20 + v * 40 + i * 4;
          const y = -60 - v * 70;
          const s = 10 + i * 4;
          return g(
            `<path d="M0 0 H${s} L0 ${s} H${s}" fill="none" stroke="${c}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`,
            `transform="translate(${f(x)} ${f(y)})" opacity="${f(Math.sin(v * Math.PI) * alpha)}"`,
          );
        })
        .join("");
    }
    case "anger": {
      const pulse = 1 + Math.sin(t * 18) * 0.12;
      const fill = style.fill ?? "#E53935";
      const vein = [0, 90, 180, 270]
        .map((r) => `<path d="M4 -4 Q12 -6 16 -16" transform="rotate(${r})" fill="none" stroke="${fill}" stroke-width="6" stroke-linecap="round"/>`)
        .join("");
      return g(vein, `transform="translate(38 -70) scale(${f(pop * pulse)})" opacity="${f(alpha)}"`);
    }
    case "impact": {
      const k = easeOut(u);
      const rays = Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2 + rnd() * 0.2;
        const r0 = 18 + k * 30;
        const r1 = r0 + 26 * (1 - k * 0.6);
        return line(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1, c, 5);
      }).join("");
      return g(rays, `opacity="${f(clamp((1 - u) / 0.6, 0, 1))}"`);
    }
    case "notes": {
      // Music notes drifting up and swaying (singing, humming).
      const fills = [style.fill ?? "#F06292", "#4FC3F7", "#FFB300", "#7C4DFF"];
      return Array.from({ length: 4 }, (_, i) => {
        const v = (u * 1.3 + i / 4) % 1;
        const x = (i - 1.5) * 26 + Math.sin(t * 3 + i * 1.7) * 10;
        const y = -50 - v * 90;
        const s = 0.8 + (i % 2) * 0.25;
        const head = `<ellipse cx="0" cy="0" rx="8" ry="6" transform="rotate(-20)" fill="${fills[i]}" stroke="${c}" stroke-width="2.5"/>`;
        const stem = `<path d="M7 -2 V-30 ${i % 2 ? "Q16 -24 18 -14" : "L22 -34 V-8"}" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
        const second = i % 2 ? "" : `<ellipse cx="15" cy="-6" rx="8" ry="6" transform="rotate(-20 15 -6)" fill="${fills[i]}" stroke="${c}" stroke-width="2.5"/>`;
        return g(head + second + stem, `transform="translate(${f(x)} ${f(y)}) scale(${f(s * pop)})" opacity="${f(Math.sin(v * Math.PI) * alpha)}"`);
      }).join("");
    }
    case "stars": {
      // Little stars circling above the head (dizzy, starstruck).
      const fill = style.fill ?? "#FFE27A";
      return g(
        [0, 1, 2]
          .map((i) => {
            const a = t * 4 + (i * Math.PI * 2) / 3;
            const x = Math.cos(a) * 34;
            const y = -70 + Math.sin(a) * 9;
            const five = Array.from({ length: 10 }, (_, k) => {
              const r = k % 2 ? 4.5 : 11;
              const b = (k * Math.PI) / 5 - Math.PI / 2;
              return `${f(x + Math.cos(b) * r)} ${f(y + Math.sin(b) * r)}`;
            }).join(" L");
            return `<path d="M${five} Z" fill="${fill}" stroke="${c}" stroke-width="2.5" stroke-linejoin="round" opacity="${f(0.6 + 0.4 * Math.sin(a))}"/>`;
          })
          .join(""),
        `transform="scale(${f(pop)})" opacity="${f(alpha)}"`,
      );
    }
    case "lightbulb": {
      // A bulb pops up above the head and glows (an idea).
      const glow = 0.5 + 0.5 * Math.sin(t * 10);
      const fill = style.fill ?? "#FFE14D";
      const rays = [-60, -30, 0, 30, 60]
        .map((deg) => {
          const a = ((deg - 90) * Math.PI) / 180;
          return line(Math.cos(a) * 30, Math.sin(a) * 30 - 26, Math.cos(a) * (40 + glow * 6), Math.sin(a) * (40 + glow * 6) - 26, c, 4);
        })
        .join("");
      return g(
        `<circle cx="0" cy="-26" r="${f(30 + glow * 4)}" fill="${fill}" opacity="0.35"/>` +
          `<path d="M-18 -30 C-18 -54 18 -54 18 -30 C18 -18 8 -14 8 -4 H-8 C-8 -14 -18 -18 -18 -30 Z" fill="${fill}" stroke="${c}" stroke-width="3.5" stroke-linejoin="round"/>` +
          `<rect x="-9" y="-4" width="18" height="12" rx="3" fill="#B8B8C0" stroke="${c}" stroke-width="3"/>` +
          rays,
        `transform="translate(0 -40) scale(${f(pop)})" opacity="${f(alpha)}"`,
      );
    }
    case "birds": {
      // A few little birds crossing the sky (left → right) with flapping wings; around the origin.
      const fill = style.fill ?? "#ff8a3d";
      return Array.from({ length: 3 }, (_, i) => {
        const delay = i * 0.12;
        const v = clamp((u - delay) / (1 - delay), 0, 1);
        if (v <= 0 || v >= 1) return "";
        const x = -320 + v * 640 + (i - 1) * 40;
        const y = -40 * i + Math.sin(v * Math.PI * 2 + i) * 18;
        const flapUp = Math.sin(t * 22 + i * 2) > 0;
        const wing = flapUp ? "M-2 -2 C4 -16 16 -18 20 -10 C12 -8 6 -4 -2 -2 Z" : "M-2 0 C4 12 14 14 18 8 C10 6 6 2 -2 0 Z";
        const body =
          `<ellipse cx="0" cy="0" rx="13" ry="9" fill="${fill}" stroke="${c}" stroke-width="2.5"/>` +
          `<circle cx="10" cy="-6" r="7" fill="${fill}" stroke="${c}" stroke-width="2.5"/><circle cx="12.5" cy="-7.5" r="1.8" fill="${c}"/>` +
          `<path d="M16 -7 L23 -5 L16 -3 Z" fill="#ffd23f" stroke="${c}" stroke-width="1.8" stroke-linejoin="round"/>` +
          `<path d="${wing}" fill="${fill}" stroke="${c}" stroke-width="2.2" stroke-linejoin="round"/>`;
        return g(body, `transform="translate(${f(x)} ${f(y - 120)}) scale(${f(1 - i * 0.12)})" opacity="${f(clamp(Math.min(v, 1 - v) / 0.08, 0, 1))}"`);
      }).join("");
    }
    case "focusLines": {
      // Anime focus lines: wedges converging on the centre, a new pattern every two frames.
      const k = Math.floor(t / 0.066);
      const rr = seededRandom(style.seed + k * 7919);
      const R = Math.hypot(style.width ?? 1920, style.height ?? 1080) * 0.6;
      const inner = Math.min(style.width ?? 1920, style.height ?? 1080) * 0.36;
      const wedges = Array.from({ length: 64 }, (_, i) => {
        const a = (i / 64) * Math.PI * 2 + rr() * 0.07;
        const r0 = inner + rr() * inner * 0.45;
        const w = (3 + rr() * 10) * 6;
        const [cs, sn] = [Math.cos(a), Math.sin(a)];
        return `<path d="M${f(cs * r0)} ${f(sn * r0)} L${f(cs * R - sn * w)} ${f(sn * R + cs * w)} L${f(cs * R + sn * w)} ${f(sn * R - cs * w)} Z" fill="${c}"/>`;
      }).join("");
      const fade = clamp(u / 0.06, 0, 1) * clamp((1 - u) / 0.15, 0, 1);
      // Replacing the set: the backdrop, then the lines at full strength.
      if (style.backdrop) return g(backdropRect(style.backdrop) + wedges, `opacity="${f(fade)}"`);
      return g(wedges, `opacity="${f(fade * 0.7)}"`);
    }
    case "speedLines": {
      // Streaks across the frame in the direction of travel, re-drawn every frame and a half.
      const k = Math.floor(t / 0.05);
      const rr = seededRandom(style.seed + k * 104729);
      const W = style.width ?? 1920, H = style.height ?? 1080;
      const streaks = Array.from({ length: 36 }, () => {
        const y = (rr() - 0.5) * H, x = (rr() - 0.7) * W, l = W * (0.15 + rr() * 0.4);
        return `<path d="M${f(x)} ${f(y)} h${f(l)}" stroke="${style.fill ?? "#ffffff"}" stroke-width="${f(2 + rr() * 7)}" stroke-linecap="round"/>`;
      }).join("");
      const fade = clamp(u / 0.08, 0, 1) * clamp((1 - u) / 0.2, 0, 1);
      const rotated = g(streaks, `transform="rotate(${f(style.angle ?? 0)})"`);
      if (style.backdrop) return g(backdropRect(style.backdrop) + rotated, `opacity="${f(fade)}"`);
      return g(rotated, `opacity="${f(fade * 0.85)}"`);
    }
    case "impactFrame": {
      // The flash of a hit: a frame or two of white, then of black.
      const W = style.width ?? 1920, H = style.height ?? 1080;
      return `<rect x="${f(-W / 2)}" y="${f(-H / 2)}" width="${W}" height="${H}" fill="${u < 0.5 ? (style.fill ?? "#ffffff") : c}"/>`;
    }
    case "burst": {
      // An anime hit at the contact point: a jagged star (yellow, red heart, white core) that grows
      // and flickers — about a head across at full size, so on the chest it leaves the face clear.
      const k = Math.floor(t / 0.05);
      const rr = seededRandom(style.seed + k * 31);
      const s = 0.6 + easeOut(clamp(u / 0.4, 0, 1)) * 0.6;
      const pts = Array.from({ length: 22 }, (_, i) => {
        const a = (i / 22) * Math.PI * 2, rad = i % 2 ? 26 + rr() * 12 : 62 + rr() * 50;
        return [Math.cos(a) * rad, Math.sin(a) * rad];
      });
      const d = (k2: number) => `M${pts.map(([x, y]) => `${f(x * k2)} ${f(y * k2)}`).join(" L")} Z`;
      return g(
        `<path d="${d(1)}" fill="${style.fill ?? "#ffe14a"}" stroke="${c}" stroke-width="4" stroke-linejoin="round"/><path d="${d(0.55)}" fill="#ff3b4e" opacity="0.75"/><circle r="23" fill="#ffffff"/>`,
        `transform="scale(${f(s)})" opacity="${f(clamp((1 - u) / 0.3, 0, 1))}"`,
      );
    }
    case "aura":
      return auraMarkup(u, t, style);
    case "speech":
      return speechMarkup(t, style);
    case "ghost": {
      // The comic soul leaving the body: a little ghost with a halo, floating up and swaying.
      const rise = sineInOut(clamp(u, 0, 1)) * 480;
      const sway = Math.sin(t * 5) * 10;
      return g(
        `<path d="M-50 40 C-60 -40 -40 -110 0 -110 C40 -110 60 -40 50 40 L34 22 L18 44 L0 22 L-18 44 L-34 22 Z" fill="#f4f7ff" fill-opacity="0.92" stroke="${c}" stroke-width="4" stroke-linejoin="round"/>` +
          `<path d="M-24 -60 l14 14 M-10 -60 l-14 14 M12 -60 l14 14 M26 -60 l-14 14" stroke="${c}" stroke-width="4" stroke-linecap="round"/><ellipse cx="0" cy="-26" rx="8" ry="6" fill="${c}"/>` +
          `<ellipse cx="0" cy="-150" rx="40" ry="10" fill="none" stroke="${style.fill ?? "#ffd23f"}" stroke-width="7"/>`,
        `transform="translate(${f(sway)} ${f(-60 - rise)}) rotate(${f(sway * 0.6)})" opacity="${f(clamp(u / 0.1, 0, 1) * 0.95)}"`,
      );
    }
    case "caption": {
      // Screen text: a title card, a shouted impact word, a big K.O., a place name.
      const text = (style.text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
      const v = style.variant ?? "title";
      const fade = clamp((1 - u) / 0.12, 0, 1);
      if (v === "place") {
        const slide = easeOut(clamp(u / 0.12, 0, 1));
        const w = text.length * 28 + 70;
        return g(
          `<rect x="0" y="-44" width="${w}" height="72" fill="#0a0414" fill-opacity="0.7"/><rect x="0" y="-44" width="8" height="72" fill="${style.fill ?? "#e8414f"}"/>` +
            `<text x="34" y="8" font-family="Georgia, serif" font-style="italic" font-size="52" fill="#ffffff">${text}</text>`,
          `transform="translate(${f((slide - 1) * 600)} 0)" opacity="${f(fade)}"`,
        );
      }
      const look = { title: { size: 150, fill: "#ffd23f", line: "#1d1a2b", rot: -5 }, impact: { size: 140, fill: "#ff2a3c", line: "#ffffff", rot: -3 }, ko: { size: 230, fill: "#ffd23f", line: "#c0122a", rot: -8 } }[v as "title" | "impact" | "ko"] ?? { size: 150, fill: "#ffd23f", line: "#1d1a2b", rot: -5 };
      const pop = backOut(clamp(u / 0.15, 0, 1));
      const jit = v === "impact" ? Math.sin(t * 69) * 6 : 0;
      return g(
        `<text x="0" y="${f(look.size * 0.35)}" font-family="'Arial Black', Impact, sans-serif" font-weight="900" font-size="${look.size}" text-anchor="middle" fill="${style.fill ?? look.fill}" stroke="${c === "#1D2833" ? look.line : c}" stroke-width="${f(look.size * 0.12)}" stroke-linejoin="round" paint-order="stroke" letter-spacing="4">${text}</text>`,
        `transform="translate(${f(jit)} ${f(-jit / 2)}) rotate(${look.rot}) scale(${f(pop)})" opacity="${f(fade)}"`,
      );
    }
    case "gloom": {
      // Wavy vertical lines hanging above the head.
      const drop = easeOut(clamp(u / 0.3, 0, 1));
      return g(
        [-30, -10, 10, 30]
          .map((x, i) => {
            const len = 30 + (i % 2) * 12;
            const w = Math.sin(t * 3 + i) * 3;
            const y0 = -96 + (1 - drop) * -20;
            return `<path d="M${x} ${f(y0)} q${f(4 + w)} ${f(len / 4)} 0 ${f(len / 2)} q${f(-4 - w)} ${f(len / 4)} 0 ${f(len / 2)}" fill="none" stroke="${c}" stroke-width="3.5" stroke-linecap="round" opacity="0.8"/>`;
          })
          .join(""),
        `opacity="${f(alpha)}"`,
      );
    }
  }
}
