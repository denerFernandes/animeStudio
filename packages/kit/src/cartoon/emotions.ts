/**
 * The emotions of a TV-cartoon face (every eye style but `anime`): each one a different mouth, a
 * different pair of eyes and brows — told apart at a glance and from afar — and the mouths they are
 * drawn with. An anime face, and its registers, have their own (`ANIME_EMOTIONS`, `registerEmotions`).
 */
import { morphTowards } from "../rig";
import { type P2 } from "../volume";
import { r } from "./draw";

/**
 * A mouth of an emotion, in head radii about the middle of the mouth: `half` the width; the heights
 * (down is +) of the corners and of the middle of the top and the bottom lip; how far in (or, below
 * 0, out) from the corners the lips' curves are pulled; `teeth` an upper row this deep, or clenched
 * (`"grit"`: both rows, the lines between them); `tongue` its size.
 */
interface EmotionMouth {
  half: number;
  corner: number;
  top: number;
  bottom: number;
  in: [number, number];
  teeth?: number | "grit";
  tongue?: number;
}

/**
 * The mouth shapes of the emotions (morphs of the mouth, its teeth and its tongue, whole at weight 1):
 *
 * - `beam`: a big open smile, the corners up in the cheeks, the upper teeth and the tongue;
 * - `grit`: clenched teeth, the corners pulled down (rage, a nervous grin);
 * - `wail`: an open mouth bent down, as in crying and in fear;
 * - `pout`: a deep closed frown;
 * - `ooh`: a round open mouth (surprise).
 */
export const EMOTION_MOUTHS: Record<string, EmotionMouth> = {
  beam: { half: 0.43, corner: -0.12, top: -0.02, bottom: 0.27, in: [0.2, 0.02], teeth: 0.1, tongue: 0.8 },
  grit: { half: 0.36, corner: 0.07, top: -0.09, bottom: 0.13, in: [-0.02, 0.06], teeth: "grit" },
  wail: { half: 0.31, corner: 0.17, top: -0.1, bottom: 0.13, in: [0, 0.24], tongue: 0.55 },
  pout: { half: 0.27, corner: 0.11, top: -0.05, bottom: -0.03, in: [0.22, 0.24] },
  ooh: { half: 0.13, corner: 0.05, top: -0.09, bottom: 0.21, in: [-0.05, -0.12], tongue: 0.5 },
};

/**
 * How much of an emotion's mouth gives way to speech (the viseme control's `yield`): the visemes shape
 * the mouth of someone talking, tinted by what they feel; between the lines the whole expression is back.
 */
export const TALK_YIELD = { beam: 0.75, grit: 1, wail: 0.7, pout: 0.5, ooh: 0.9, shock: 0.9 };

/** The emotions, over the shared ones. */
export const CARTOON_EMOTIONS: Record<string, Record<string, unknown>> = {
  happy: { "parts.eyes.variant": "open", "parts.mouth.morph.beam": 0.62, "parts.mouth.morph.smile": 0.35, "parts.brows.morph.up": 0.55, "bones.head.rotation": -3, "bones.head.squash": 0.015 },
  joy: { "parts.eyes.variant": "happy", "parts.mouth.morph.beam": 1, "parts.brows.morph.up": 0.9, "bones.head.rotation": -6, "bones.head.squash": 0.03 },
  excited: { "parts.eyes.variant": "shine", "parts.mouth.morph.beam": 1.05, "parts.brows.morph.up": 1.1, "bones.head.rotation": -6, "bones.head.squash": 0.045 },
  starry: { "parts.eyes.variant": "sparkle", "parts.mouth.morph.beam": 0.9, "parts.brows.morph.up": 1, "bones.head.rotation": -6, "bones.head.squash": 0.03 },
  surprised: { "parts.eyes.variant": "wide", "parts.mouth.morph.ooh": 1, "parts.brows.morph.up": 1.25, "bones.head.rotation": -5, "bones.head.squash": 0.055 },
  scared: { "parts.eyes.variant": "wide", "parts.mouth.morph.wail": 0.95, "parts.brows.morph.sad": 1.1, "parts.brows.morph.up": 0.35, "bones.head.rotation": -4, "bones.head.squash": -0.03 },
  sad: { "parts.eyes.variant": "droop", "parts.mouth.morph.pout": 1, "parts.brows.morph.sad": 1.1, "bones.head.rotation": 8, "bones.head.squash": -0.025 },
  teary: { "parts.eyes.variant": "teary", "parts.tears.variant": "well", "parts.mouth.morph.pout": 0.9, "parts.brows.morph.sad": 1.1, "bones.head.rotation": 5 },
  crying: { "parts.eyes.variant": "droop", "parts.tears.variant": "both", "parts.mouth.morph.wail": 1.1, "parts.brows.morph.sad": 1.2, "bones.head.rotation": 7, "bones.head.squash": -0.02 },
  angry: { "parts.eyes.variant": "mad", "parts.mouth.morph.pout": 1.1, "parts.brows.morph.cross": 1, "bones.head.rotation": 5, "bones.head.squash": -0.035 },
  fuming: { "parts.eyes.variant": "mad", "parts.vein.variant": "on", "parts.mouth.morph.grit": 1, "parts.brows.morph.cross": 1.15, "bones.head.rotation": 5, "bones.head.squash": -0.045 },
  annoyed: { "parts.eyes.variant": "half", "parts.mouth.morph.pout": 0.55, "parts.brows.morph.cross": 0.7, "bones.head.rotation": 3 },
  determined: { "parts.eyes.variant": "mad", "parts.mouth.morph.frown": 0.5, "parts.brows.morph.cross": 0.85, "bones.head.rotation": 2 },
  smug: { "parts.eyes.variant": "half", "parts.mouth.morph.smile": 1.1, "parts.mouth.morph.beam": 0.18, "parts.brows.morph.smug": 1.2, "bones.head.rotation": -5 },
  nervous: { "parts.eyes.variant": "open", "parts.sweat.variant": "on", "parts.mouth.morph.grit": 0.7, "parts.mouth.morph.smile": 0.7, "parts.brows.morph.sad": 1 },
  wince: { "parts.eyes.variant": "squeeze", "parts.mouth.morph.grit": 0.8, "parts.brows.morph.sad": 0.7, "bones.head.rotation": 4, "bones.head.squash": -0.04 },
};

/** Changing face, the head gives for an instant half way (the `emotion` control's `take`). */
export const EMOTION_TAKE = { "bones.head.squash": -0.055, "bones.head.rotation": 2.5 };

/** The lines between clenched teeth: across the middle, then down at these shares of the width. */
const TOOTH_AT = [0.22, 0.41, 0.59, 0.78];

const cubic = (a: P2, b: P2, c: P2, d: P2, t: number): P2 => {
  const k = 1 - t, w = [k ** 3, 3 * k * k * t, 3 * k * t * t, t ** 3];
  return [0, 1].map((i) => w[0] * a[i] + w[1] * b[i] + w[2] * c[i] + w[3] * d[i]) as unknown as P2;
};

/**
 * The mouths of the emotions for a drawn angle, as shapes of the mouth, the teeth and the tongue.
 * `at`: those at rest, the corners of the mouth as drawn (`half`: its half width at rest in the
 * front view), its height and the head radius. `ok` says whether a point of a mouth may be drawn there (on the face,
 * off the nose): a mouth that breaks the rule is drawn smaller until it fits. The teeth of every
 * other shape take `rest(shape)` after them: the lines between the teeth, of no length.
 */
export function emotionMouths(at: { mouth: string; teeth: string; tongue: string; corners: [P2, P2]; y: number; half: number; u: number }, ok: (p: P2) => boolean) {
  const [L, R] = at.corners, mx = (L[0] + R[0]) / 2, { u } = at;
  // (A mouth turned away is as narrow as the mouth drawn there, against the one facing the camera.)
  const wide = Math.min(1, (R[0] - L[0]) / 2 / at.half);
  const pt = (p: P2) => `${r(p[0])} ${r(p[1])}`;
  const mid: P2 = [mx, at.y], none = ` M${pt(mid)} Q${pt(mid)} ${pt(mid)}`;
  const out: Record<"mouth" | "teeth" | "tongue", Record<string, string>> = { mouth: {}, teeth: {}, tongue: {} };
  const point = (p: P2) => `M${pt(p)} C${pt(p)} ${pt(p)} ${pt(p)} C${pt(p)} ${pt(p)} ${pt(p)} Z`;
  for (const [name, m] of Object.entries(EMOTION_MOUTHS)) {
    const make = (k: number) => {
      const h = m.half * u * wide * k, Y = (v: number) => at.y + v * u * k;
      const l: P2 = [mx - h, Y(m.corner)], q: P2 = [mx + h, Y(m.corner)];
      // (A cubic with its two control points at one height passes three quarters of the way to it.)
      const ctl = (v: number) => l[1] + (Y(v) - l[1]) / 0.75;
      const t1: P2 = [l[0] + 2 * h * m.in[0], ctl(m.top)], t2: P2 = [q[0] - 2 * h * m.in[0], ctl(m.top)];
      const b1: P2 = [q[0] - 2 * h * m.in[1], ctl(m.bottom)], b2: P2 = [l[0] + 2 * h * m.in[1], ctl(m.bottom)];
      return { l, q, t1, t2, b1, b2, h, k, up: (t: number) => cubic(l, t1, t2, q, t), down: (t: number) => cubic(l, b2, b1, q, t) };
    };
    let g = make(1);
    for (let i = 0; i < 24; i++) {
      const pts = Array.from({ length: 13 }, (_, j) => j / 12).flatMap((t) => [g.up(t), g.down(t)]);
      if (pts.every(ok)) break;
      g = make(g.k * 0.94);
    }
    const { l, q, t1, t2, b1, b2, h } = g;
    out.mouth[name] = morphTowards(at.mouth, `M${pt(l)} C${pt(t1)} ${pt(t2)} ${pt(q)} C${pt(b1)} ${pt(b2)} ${pt(l)} Z`, 1);
    const inside = g.up(0.5), deep = g.down(0.5)[1] - inside[1];
    // The teeth: clipped by the mouth, so they run a little past its edges.
    let teeth: string, lines = none.repeat(TOOTH_AT.length + 1);
    if (m.teeth === "grit") {
      const o = u * 0.03;
      teeth = `M${pt([l[0] - o, l[1]])} C${pt([t1[0], t1[1] - o])} ${pt([t2[0], t2[1] - o])} ${pt([q[0] + o, q[1]])} C${pt([b1[0], b1[1] + o])} ${pt([b2[0], b2[1] + o])} ${pt([l[0] - o, l[1]])} Z`;
      const at2 = (t: number): P2 => { const a = g.up(t), b = g.down(t); return [(a[0] + b[0]) / 2, a[1] + (b[1] - a[1]) * 0.5]; };
      const c = at2(0.5), ends = [at2(0.02), at2(0.98)];
      lines = ` M${pt(ends[0])} Q${pt([c[0], 2 * c[1] - (ends[0][1] + ends[1][1]) / 2])} ${pt(ends[1])}` + TOOTH_AT.map((t) => { const a = g.up(t), b = g.down(t); return ` M${pt(a)} Q${pt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])} ${pt(b)}`; }).join("");
    } else if (m.teeth) {
      const d = Math.min(m.teeth * u * g.k, deep * 0.45) / 0.75;
      teeth = `M${pt([l[0] + h * 0.05, l[1] - 1])} C${pt([t1[0], t1[1] - 3])} ${pt([t2[0], t2[1] - 3])} ${pt([q[0] - h * 0.05, q[1] - 1])} C${pt([t2[0], t2[1] + d])} ${pt([t1[0], t1[1] + d])} ${pt([l[0] + h * 0.05, l[1] - 1])} Z`;
    } else teeth = point([mx, inside[1] + 1]);
    out.teeth[name] = morphTowards(at.teeth, teeth, 1) + lines;
    const T = m.tongue, foot = inside[1] + deep;
    const a: P2 = [mx - h * 0.72 * (T ?? 0), foot - deep * 0.18], b: P2 = [mx + h * 0.72 * (T ?? 0), foot - deep * 0.18];
    out.tongue[name] = morphTowards(at.tongue, T ? `M${pt(a)} C${pt([a[0] + h * 0.16, foot - deep * 0.72 * T])} ${pt([b[0] - h * 0.16, foot - deep * 0.72 * T])} ${pt(b)} C${pt([b[0], foot + deep * 0.4])} ${pt([a[0], foot + deep * 0.4])} ${pt(a)} Z` : point([mx, inside[1] + deep * 0.5]), 1);
  }
  // (On the shape's own first point: where it is closed to nothing, so are they.)
  const rest = (shape: string) => {
    const at = /^\s*M\s*([-\d.eE]+)[\s,]+([-\d.eE]+)/.exec(shape), p = at ? `${at[1]} ${at[2]}` : pt(mid);
    return ` M${p} Q${p} ${p}`.repeat(TOOTH_AT.length + 1);
  };
  return { ...out, rest };
}

/** The teeth part's ink (`emotionMouths`): fine lines, none where a line has no length. */
export const toothInk = (w: number) => ({ stroke: "palette(ink)", strokeWidth: r(w * 0.42), attrs: { "stroke-linejoin": "round", "stroke-linecap": "butt" } });
