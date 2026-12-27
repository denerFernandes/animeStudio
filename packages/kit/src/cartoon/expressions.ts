/**
 * Face effects and expressions: blush, tears, sweat and veins, the chibi switch, anime emotions, and the gape (the jaw dropped to swallow something).
 */
import { parsePath, pathPoints, pathToString, withPoints } from "@anime-studio/core";
import { type P, gapeMouth, morphTowards } from "../rig";
import { type P2, type V3, type View, cast, gridFor, rayHits, smoothstep } from "../volume";
import { r } from "./draw";
import { type CartoonAnatomy } from "./anatomy";
import { type Model, inProfile } from "./model";
import { LIGHT } from "./piece";

/** The variants of an anime eye that show the iris (pupils) and the lash line over it. */
export const IRIS = ["open", "wide", "half", "teary", "mad", "droop"] as const;
/** The same for a round eye: under the slanted lids too, but not startled (`wide` has pupils of its own). */
export const ROUND_IRIS = ["open", "half", "teary", "mad", "droop"] as const;
/** The variants a face's pupils show in; `ownWide`: its startled eyes have pupils of their own (a round eye). */
export const irisOf = (eyeVariants: Record<string, unknown>, ownWide: boolean): string[] => (ownWide ? ROUND_IRIS : IRIS).filter((k) => k in eyeVariants);

/**
 * The face details: a switch per detail (its states besides `off`), each state drawn per angle as
 * `fx<Detail><suffix>_<state>` (the face's surface: blush hatching, tears, a sweat drop, a vein).
 * Tears `both` shows the welled-up eyes and the streams.
 */
export const FACE_FX: Record<"blush" | "tears" | "sweat" | "vein", string[]> = { blush: ["on"], tears: ["well", "stream", "both"], sweat: ["on"], vein: ["on"] };
/** A face detail's drawing id: `blush_on` → `fxBlush_on` (`fxBlushF_on` with the front's suffix). */
export const fxId = (key: string, suffix = "") => {
  const [d, v] = key.split("_");
  return `fx${d[0].toUpperCase()}${d.slice(1)}${suffix}_${v}`;
};
/** When a face detail's drawing shows: its switch in that state (tears: `both` too). */
export const fxGate = (kind: string, state: string) => {
  const part = kind[2].toLowerCase() + kind.slice(3);
  return { part, variant: part === "tears" ? [state, "both"] : state };
};
/** The face details' parts of an angle (rigid on the head, shown by their switches). */
export const fxParts = (fxs: Record<string, string>, suffix: string): Record<string, unknown>[] =>
  Object.entries(fxs).filter(([, art]) => art).map(([k]) => {
    const [d, v] = k.split("_");
    return { id: fxId(k, suffix), type: "rigid", bone: "head", art: fxId(k, suffix), visibleWhen: { part: d, variant: d === "tears" ? [v, "both"] : v } };
  });
/** How tall a chibi is, in heads (`proportions` control). */
export const CHIBI_HEADS = 2.6;
/**
 * The `proportions` control of an anatomy: `normal`, or `chibi` — the root at half scale (the body
 * and the limbs, the 3D pose with them) and the head scaled up so the figure is `CHIBI_HEADS` tall (a
 * figure of few heads already keeps its head's size: only its body shrinks, less than by half).
 */
export function chibiControl(a: CartoonAnatomy) {
  const B = a.body, headH = (1.14 + a.face.chinY) * B.head, H = B.hip + B.torso + B.neck + B.head * 2.06;
  const grow = (H / headH - 1) / (CHIBI_HEADS - 1), s = r(Math.min(1, Math.max(0.5, 1 / grow))), hk = r(Math.max(1, grow));
  return { type: "pose", poses: { normal: {}, chibi: { "bones.root.scaleX": s, "bones.root.scaleY": s, "bones.head.scaleX": hk, "bones.head.scaleY": hk } } };
}

/** The `faceFx` control: a face detail over any emotion. */
export const FACE_FX_CONTROL = {
  type: "pose",
  poses: {
    none: {},
    blush: { "parts.blush.variant": "on" },
    sweat: { "parts.sweat.variant": "on" },
    vein: { "parts.vein.variant": "on" },
    teary: { "parts.tears.variant": "well" },
    tears: { "parts.tears.variant": "stream" },
    crying: { "parts.tears.variant": "both" },
  },
};
/**
 * The anime emotions every cartoon character has (anime eyes draw them best): spiral eyes, tears,
 * blush, a sweat drop, an anger vein, sparkling, dot and `><` eyes.
 */
export const ANIME_EMOTIONS: Record<string, Record<string, unknown>> = {
  dizzy: { "parts.eyes.variant": "spiral", "parts.mouth.morph.C": 0.35, "parts.mouth.morph.frown": 0.3, "parts.brows.morph.sad": 0.6, "parts.sweat.variant": "on", "bones.head.rotation": 9 },
  teary: { "parts.eyes.variant": "teary", "parts.tears.variant": "well", "parts.mouth.morph.frown": 0.6, "parts.brows.morph.sad": 0.8, "bones.head.rotation": 5 },
  crying: { "parts.eyes.variant": "teary", "parts.tears.variant": "both", "parts.mouth.morph.frown": 0.7, "parts.mouth.morph.D": 0.9, "parts.brows.morph.sad": 1, "bones.head.rotation": 7 },
  flustered: { "parts.eyes.variant": "wide", "parts.blush.variant": "on", "parts.sweat.variant": "on", "parts.mouth.morph.frown": 0.3, "parts.mouth.morph.B": 0.4, "parts.brows.morph.sad": 0.7, "bones.head.rotation": 4 },
  embarrassed: { "parts.eyes.variant": "open", "parts.blush.variant": "on", "parts.mouth.morph.smile": 0.4, "parts.brows.morph.sad": 0.5, "bones.head.rotation": 7 },
  starry: { "parts.eyes.variant": "sparkle", "parts.mouth.morph.grin": 0.8, "parts.brows.morph.up": 0.8, "bones.head.rotation": -6 },
  blank: { "parts.eyes.variant": "dot", "parts.mouth.morph.A": 0.6 },
  wince: { "parts.eyes.variant": "squeeze", "parts.mouth.morph.D": 0.55, "parts.mouth.morph.frown": 0.5, "parts.brows.morph.sad": 1, "bones.head.rotation": 4 },
  fuming: { "parts.eyes.variant": "open", "parts.vein.variant": "on", "parts.mouth.morph.frown": 0.9, "parts.mouth.morph.B": 0.4, "parts.brows.morph.cross": 1, "bones.head.rotation": 4 },
  nervous: { "parts.eyes.variant": "open", "parts.sweat.variant": "on", "parts.mouth.morph.smile": 0.5, "parts.brows.morph.sad": 0.8 },
};

/**
 * The emotions an anime face draws its own way: at rest the mouth turned up a little; anger lowers the
 * lids towards the nose, sorrow at the outer corners (open eyes under other brows read as the same
 * face); fear opens the mouth a little, its corners down (a closed line read as merely serious).
 */
export const ANIME_FACES: Record<string, Record<string, unknown>> = {
  neutral: { "parts.mouth.morph.smile": 0.85 },
  scared: { "parts.eyes.variant": "wide", "parts.mouth.morph.frown": 0.6, "parts.mouth.morph.D": 0.4, "parts.brows.morph.sad": 1 },
  sad: { "parts.eyes.variant": "droop", "parts.mouth.morph.frown": 1, "parts.brows.morph.sad": 1, "bones.head.rotation": 8 },
  angry: { "parts.eyes.variant": "mad", "parts.mouth.morph.frown": 1, "parts.brows.morph.cross": 1, "bones.head.rotation": 4 },
  fuming: { "parts.eyes.variant": "mad", "parts.vein.variant": "on", "parts.mouth.morph.frown": 0.9, "parts.mouth.morph.B": 0.4, "parts.brows.morph.cross": 1, "bones.head.rotation": 4 },
  determined: { "parts.eyes.variant": "mad", "parts.mouth.morph.frown": 0.4, "parts.brows.morph.cross": 0.8 },
};

/** Weight of the `gape` morph that draws the jaw fully unhinged (weight 1: a big cartoon gape). */
export const GAPE_FULL = 2;
/**
 * The anime gape at weight 1 (the `gape` emotion) — the shock mouth of TV anime, a small soft
 * trapezoid whose eyes carry the shock: `width` of the mouth and `drop` of the chin in head radii
 * (the face keeps its outline: the chin barely moves), `height` of the mouth as a share of its
 * width (never taller than wide), `tongue` the size of the tongue against a cartoon gape's (a
 * small mound at the bottom; no teeth). Weight 2 opens twice as far (a scream), still inside the face.
 */
export const ANIME_GAPE = { drop: 0.08, width: 0.38, height: 0.72, tongue: 0.6 };
/**
 * Weight of the gape the `gape` emotion drops the jaw of a cartoon face by, under its shocked mouth
 * (`SHOCK_MOUTH`): the chin a little lower, the head keeping its shape. The big gape (weight 1: the
 * jaw dropped to swallow something, the lower head stretched with it) and the unhinged one
 * (`GAPE_FULL`) are asked of the `jaw` control or the mouth's `gape` shape.
 */
export const EMOTION_GAPE = 0.5;
/**
 * The shocked mouth of a cartoon face — the mouth's `shock` shape, which the `gape` emotion draws —
 * in head radii: a tall O (`width` across, `height` tall at the most), its corners `corner` of the
 * way down so the top lip arches over them (no corner turned up and no flat top lip: nothing of a
 * smile or a laugh), no teeth, a small `tongue` (its size against the gape's), the round lower edge
 * `chin` above the chin the emotion drops (`EMOTION_GAPE`). It is whole at weight 1 (a morph is
 * linear: past 1 the corners go on closing in — the big mouths are the `jaw` control's).
 */
export const SHOCK_MOUTH = { width: 0.36, height: 0.46, corner: 0.42, chin: 0.2, tongue: 0.7 };
/** Degrees the 3D `jaw` bone turns a weight of gape (its occluder follows the drawn jaw down). */
export const JAW_TURN = 36;
/**
 * How much of the upper arm (from the shoulder) is drawn under the head whatever its depth (the
 * cartoon convention of a head drawn over its shoulders); the rest of the arm keeps its true depth.
 */
export const SHOULDER_UNDER = 0.5;

/**
 * The jaw's occluder: cones from the cheeks and the middle of the face (on the head) to the chin (on
 * the jaw bone), each thinned until it is inside the head's occluder at rest (the head's volume grown
 * by `grow`) — they only reach out of it as the jaw drops.
 */
export function jawCones(m: Model, to: V3, grow: number) {
  const u = m.b.u, nt = m.y.neckTop;
  // (Deep in the head and wide there, narrower at the chin: what counts is how much of the picture
  // they cover once the chin has dropped.)
  const cones = [
    ...[-1, 0, 1].map((sx) => ({
      a: [sx * u * 0.45, m.y.mouth - u * 0.22, sx ? -u * 0.05 : u * 0.1] as V3,
      b: [sx * u * 0.4, -u * 0.12, sx ? -u * 0.25 : -u * 0.12] as V3,
      r: [u * 0.45, u * 0.3] as [number, number],
    })),
    // (The cheeks round out to the head's width.)
    ...[-1, 1].map((sx) => ({ a: [sx * u * 0.6, m.y.nose, -u * 0.35] as V3, b: [sx * u * 0.55, -u * 0.3, -u * 0.6] as V3, r: [u * 0.42, u * 0.3] as [number, number] })),
  ];
  return cones.map(({ a, b, r: r0 }) => {
    const tip: V3 = [to[0] + b[0], to[1] + b[1], to[2] + b[2]];
    let k = 1;
    // (Points all round spheres along the cone: a golden-angle spiral.)
    const inside = () => {
      for (let h = 0; h <= 1; h += 0.125) for (let i = 0; i < 40; i++) {
        const c: V3 = [a[0] + (tip[0] - a[0]) * h, a[1] + (tip[1] - a[1]) * h, a[2] + (tip[2] - a[2]) * h];
        const rad = (r0[0] + (r0[1] - r0[0]) * h) * k;
        const z = 1 - ((i + 0.5) / 40) * 2, q = Math.sqrt(1 - z * z), t = i * 2.39996;
        if (m.head(c[0] + Math.cos(t) * q * rad, c[1] + Math.sin(t) * q * rad, c[2] + z * rad) > grow * 0.5) return false;
      }
      return true;
    };
    for (let i = 0; i < 30 && !inside(); i++) k *= 0.92;
    return { from: { bone: "head", at: [r(a[0]), r(a[1] - nt), r(a[2])] }, to: { bone: "jaw", t: 1, at: b.map(r) }, r: [r(r0[0] * k), r(r0[1] * k)] };
  });
}

/**
 * The gape of a view: the mouth opened to swallow something whole, with the lower head following it.
 * Everything is drawn for the jaw **unhinged** (weight `GAPE_FULL`) and the `gape` shapes are made
 * half way there (`morphTowards`): the morph is linear, so weight 1 is a big gape (the mouth ≈ 2.2×
 * viseme D tall, the chin ≈ 0.45 head radius lower) and weight 2 the unhinged jaw — the mouth as
 * wide as the head, the chin ≈ 0.9 head radius below its rest — every weight between them (and a
 * close from 2 to 0) a valid shape.
 *
 * The jaw is morph parts over the head's drawing, made from the head's outline in this view (rays
 * from the middle of the face, between the nose and the mouth, to the outline below): `jawLine`,
 * the lower outline (at rest exactly on the drawn chin), `jaw`, the skin between that outline and a
 * band inside the rest chin (no area at rest), and for cel-shaded looks `jawShade`, its side away
 * from the light. Opening, the lower head stretches down and its cheeks round out to the head's full
 * width, the old chin covered by the skin.
 *
 * The mouth's top lip stays clear of the nose (`touchesNose`, the face's rule: lowered until it
 * is); below, the mouth goes past the rest chin by design — the jaw drops with it.
 *
 * An anime face draws the shock mouth instead, at weight 1 (`ANIME_GAPE`): small, wider than tall,
 * inside the face, no teeth and no jaw shadow, the chin barely lower. (`at.corners`: the mouth's
 * corners at rest — a turned face keeps its short far side.)
 *
 * `shock` (every other face): the mouth, teeth and tongue of the shocked mouth (`SHOCK_MOUTH`), the
 * `shock` shape of each — whole at weight 1, with the jaw dropped by `EMOTION_GAPE` of the gape.
 */
export function gapeView(m: Model, vw: View, at: { mid: P2; nose: number; mouth: string; teeth: string; tongue: string; corners?: [P2, P2] }, touchesNose: (p: P2) => boolean) {
  const u = m.b.u;
  const g = gridFor([{ x: [-u * 1.7, u * 1.7], y: [m.y.top - u * 0.1, m.y.head + u * 1.5], z: [-u * 1.7, u * 1.7] }], vw, u / 30);
  const hc = cast(m.head, g, vw);
  // The head's field between grid points (negative inside its outline).
  const field = (X: number, Y: number) => {
    const fi = (X - g.x0) / g.step, fj = (Y - g.y0) / g.step;
    const i = Math.floor(fi), j = Math.floor(fj);
    if (i < 0 || j < 0 || i >= g.w - 1 || j >= g.h - 1) return 1;
    const a = fi - i, b = fj - j, v = (ii: number, jj: number) => hc.val[jj * g.w + ii];
    return (v(i, j) * (1 - a) + v(i + 1, j) * a) * (1 - b) + (v(i, j + 1) * (1 - a) + v(i + 1, j + 1) * a) * b;
  };
  // The head's widest reach on each side.
  let xmin = Infinity, xmax = -Infinity;
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) if (hc.val[j * g.w + i] < 0) {
    xmin = Math.min(xmin, g.x0 + i * g.step);
    xmax = Math.max(xmax, g.x0 + i * g.step);
  }
  const profile = inProfile(m, vw.yaw), exact = !!m.fineNose;
  // The jaw hinges between the nose and the mouth; rays from there to the outline below.
  const Yj = (at.nose + at.mid[1]) / 2;
  const cx = Math.max(xmin + u * 0.35, Math.min(xmax - u * 0.35, at.mid[0]));
  const ray = (phi: number): P2 => {
    const dx = Math.cos(phi), dy = Math.sin(phi);
    let t0 = 0, t1 = 0;
    for (let t = 0; t < u * 3; t += u / 60) {
      if (field(cx + dx * t, Yj + dy * t) > 0) { t1 = t; break; }
      t0 = t;
    }
    // (An anime face: the outline itself, as the head's is drawn close up, not between the grid's points.)
    if (exact) { t0 = Math.max(0, t0 - g.step); t1 += g.step; }
    for (let k = 0; k < 14; k++) {
      const t = (t0 + t1) / 2, x = cx + dx * t, y = Yj + dy * t;
      if (exact ? !rayHits(m.head, vw, x, y, g.zr[1], g.zr[0]) : field(x, y) > 0) t1 = t;
      else t0 = t;
    }
    const t = (t0 + t1) / 2;
    return [cx + dx * t, Yj + dy * t];
  };
  const N = profile ? 40 : exact ? 28 : 16;
  // (An anime face keeps its own jaw: only the outline under the cheeks is redrawn — the jaw's
  // ends stay where they are, under the hair at the sides of the face.)
  const anime = m.style.eyes === "anime" && !!at.corners;
  const phi0 = anime ? 0.45 : 0;
  const phis = Array.from({ length: N + 1 }, (_, i) => phi0 + (i / N) * (Math.PI - 2 * phi0));
  const B = phis.map(ray);
  // Unhinged: the lower head stretched down by `drop`, its cheeks out to the head's widest (and a
  // little past it: they round out), from the hinge — where it meets the head's outline — down.
  // (Anime: the chin drops less and the lower head only stretches down — no cheeks rounding out to
  // the head's width.)
  // (The anime shapes are drawn for weight 1 — the others for the jaw unhinged, weight `GAPE_FULL`.)
  const full = anime ? 1 : GAPE_FULL;
  const drop = u * (anime ? ANIME_GAPE.drop : 0.9);
  const rest = Math.max(...B.map((q) => q[1])) - Yj;
  const b = rest + drop;
  const a0 = [B[0][0] - cx, cx - B[N][0]], a1 = [(xmax - cx) * 1.08, (cx - xmin) * 1.08];
  const jawAt = (phi: number): P2 => {
    const sn = Math.sin(phi), c = Math.cos(phi), k = c >= 0 ? 0 : 1;
    const a = a0[k] + (a1[k] - a0[k]) * (1 - (1 - Math.min(1, sn * 1.4)) ** 3);
    return [cx + a * c, Yj + b * sn];
  };
  // (The chin and the jaw under the mouth go down whole — the chin keeps its shape — and the cheeks
  // above them follow less and less up to the hinge, which stays.)
  const ends = Math.max(B[0][1], B[N][1]) - Yj, from = ends / rest + 0.02;
  const moved = (q: P2) => smoothstep(from, Math.max(0.9, from + 0.3), (q[1] - Yj) / rest);
  const U = anime ? B.map((q): P2 => [q[0], q[1] + drop * moved(q)]) : phis.map(jawAt);
  // Catmull-Rom through points, as cubic segments.
  const segs = (p: P2[]) => p.slice(0, -1).map((q, i) => {
    const p0 = p[Math.max(0, i - 1)], p2 = p[i + 1], p3 = p[Math.min(p.length - 1, i + 2)];
    return `C${r(q[0] + (p2[0] - p0[0]) / 6)} ${r(q[1] + (p2[1] - p0[1]) / 6)} ${r(p2[0] - (p3[0] - q[0]) / 6)} ${r(p2[1] - (p3[1] - q[1]) / 6)} ${r(p2[0])} ${r(p2[1])}`;
  }).join(" ");
  const line = (p: P2[]) => `M${r(p[0][0])} ${r(p[0][1])} ${segs(p)}`;
  // The jaw's skin: from its outline up to a band inside the rest chin (covering the drawn chin's
  // line from the smallest gape on, keeping the head's own drawing and shading above it).
  const Bin = B.map((q): P2 => {
    // (Anime: no band where the outline stays.)
    const d = Math.hypot(q[0] - cx, q[1] - Yj) || 1, k = (Math.min(u * (anime ? 0.1 : 0.3), d * 0.6) / d) * (anime ? Math.min(1, moved(q) * 14) : 1);
    return [q[0] + (cx - q[0]) * k, q[1] + (Yj - q[1]) * k];
  });
  const jawLine = { base: line(B), shapes: { gape: morphTowards(line(B), line(U), full) } };
  const jawBase = `${line(B)} ${segs([...B].reverse())} Z`, jawOpen = `${line(U)} ${segs([...Bin].reverse())} Z`;
  const jaw = { base: jawBase, shapes: { gape: morphTowards(jawBase, jawOpen, full) } };
  // Cel shaded looks: the side of the dropped jaw turned away from the light (lower right) in
  // shadow, up to the rest chin (whose drawing is shaded there too) — none at rest.
  const inner = U.map((q, i): P2 => {
    const a = U[Math.max(0, i - 1)], c = U[Math.min(N, i + 1)];
    const tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty) || 1;
    // (The outward normal: the curve runs right → bottom → left, the outside on its right.)
    const nx = ty / l, ny = -tx / l;
    const f = smoothstep(0.05, 0.45, -(nx * LIGHT[0] + ny * LIGHT[1]));
    return [q[0] + (Bin[i][0] - q[0]) * f, q[1] + (Bin[i][1] - q[1]) * f];
  });
  const shadeBase = `${line(B)} ${segs([...B].reverse())} Z`, shadeOpen = `${line(U)} ${segs([...inner].reverse())} Z`;
  // (None on an anime face: its chin barely moves, and a patch of shadow beside the mouth reads as a stain.)
  const jawShade = m.shade && !anime ? { base: shadeBase, shapes: { gape: morphTowards(shadeBase, shadeOpen, full) } } : undefined;
  // The mouth unhinged: its corners on the jaw's sides a third of the way down (pulled down and out
  // to the head's width), the top lip under the nose, the round lower edge a chin's thickness above
  // the dropped chin.
  const margin = u * 0.06, sc = 0.3;
  const cr = jawAt(Math.asin(sc)), cl = jawAt(Math.PI - Math.asin(sc));
  let l: P = [cl[0] + margin, cl[1]], rr: P = [cr[0] - margin, cr[1]];
  let bottom = Yj + b - u * 0.16;
  // The anime gape: a small rounded trapezoid inside the face — the rest mouth's corners moved out
  // from its middle (so a turned face keeps its short far side) to `ANIME_GAPE.width` head radii,
  // never nearer the face's outline than a tenth of a head radius (what the far side loses there the
  // near side takes half of: never a slit); a flat top lip on the mouth's line, a round lower edge
  // `ANIME_GAPE.height` of the width below it — never taller than the mouth is wide, and clear of
  // the chin. No teeth; a small tongue.
  const opts: { out: number; teeth: number; tongue?: number } = { out: (rr[0] - l[0]) * 0.07, teeth: u * 0.13 };
  const tall = () => Math.min(u * ANIME_GAPE.width * ANIME_GAPE.height, (rr[0] - l[0]) * 0.9);
  /**
   * The corners of a mouth `W` wide and `H` tall that opens down from the line `y`, inside the face:
   * the rest mouth's corners moved out from its middle, clear of the face's outline all the way down.
   */
  const cornersInside = (W: number, H: number, y: number): [P, P] => {
    const [L, R] = at.corners!, k = W / Math.max(1, R[0] - L[0]);
    let a: P, c: P;
    if (R[0] - L[0] > u * 0.05) {
      // The face's own span at a height (the run of its inside nearest the mouth's middle).
      const span = (yy: number): [number, number] => {
        let best: [number, number] = [at.mid[0], at.mid[0]], gap = Infinity, a0: number | undefined;
        for (let x = xmin - u * 0.1; x <= xmax + u * 0.2; x += u / 60) {
          const inside = x <= xmax + u * 0.1 && field(x, yy) < 0;
          if (inside && a0 === undefined) a0 = x;
          if (!inside && a0 !== undefined) {
            const d = at.mid[0] < a0 ? a0 - at.mid[0] : at.mid[0] > x ? at.mid[0] - x : 0;
            if (d < gap) { gap = d; best = [a0, x]; }
            a0 = undefined;
          }
        }
        return best;
      };
      // (Clear of the outline all the way down the mouth: the cheek comes in towards the chin.)
      let lo = -Infinity, hi = Infinity;
      for (const h of [0, 0.4, 0.8]) {
        // (The round lower edge is narrower than the top lip: a seventh of the width in on each side.)
        const [s0, s1] = span(y + H * h), pad = u * (0.1 - h * 0.05) - (h > 0.5 ? W * 0.15 : 0);
        lo = Math.max(lo, s0 + pad);
        hi = Math.min(hi, s1 - pad);
      }
      const lx = at.mid[0] + (L[0] - at.mid[0]) * k, rx = at.mid[0] + (R[0] - at.mid[0]) * k;
      a = [Math.max(lx, lo), y];
      c = [Math.min(rx, hi), y];
      // (What one side loses to the outline the other takes half of.)
      const lost = (W - (c[0] - a[0])) / 2;
      if (lost > 0) { a = [Math.max(lx - lost, lo), y]; c = [Math.min(rx + lost, hi), y]; }
      if (c[0] - a[0] < W * 0.5) a = [Math.max(c[0] - W * 0.5, lo), y];
      if (c[0] - a[0] < W * 0.5) c = [Math.min(a[0] + W * 0.5, hi), y];
    } else {
      // (A side view: the mouth opens from the face's outline in, half as wide.)
      const dir = at.mid[0] >= 0 ? 1 : -1;
      let x = Math.max(L[0] * dir, R[0] * dir) * dir;
      for (let i = 0; i < 60 && field(x + dir * u * 0.04, y) < 0; i++) x += (dir * u) / 60;
      for (let i = 0; i < 60 && field(x + dir * u * 0.04, y) >= 0; i++) x -= (dir * u) / 60;
      a = [Math.min(x, x - dir * W * 0.5), y];
      c = [Math.max(x, x - dir * W * 0.5), y];
    }
    return [a, c];
  };
  if (anime) {
    const W = u * ANIME_GAPE.width, y = at.mid[1];
    [l, rr] = cornersInside(W, W * ANIME_GAPE.height, y);
    opts.out = -(rr[0] - l[0]) * 0.04;
    opts.tongue = ANIME_GAPE.tongue;
    bottom = Math.min(y + tall(), Yj + b - u * 0.12);
  }
  const sample = (d: string) => parsePath(d).flatMap((sp) => {
    const out: P2[] = [];
    let p0 = sp.start;
    for (const [c1, c2, e] of sp.segments) {
      for (let k = 0; k <= 8; k++) {
        const t = k / 8, mt = 1 - t;
        out.push([mt ** 3 * p0[0] + 3 * mt * mt * t * c1[0] + 3 * mt * t * t * c2[0] + t ** 3 * e[0], mt ** 3 * p0[1] + 3 * mt * mt * t * c1[1] + 3 * mt * t * t * c2[1] + t ** 3 * e[1]]);
      }
      p0 = e;
    }
    return out;
  });
  let top = at.mid[1] - u * (anime ? 0.03 : 0.06), made = gapeMouth(l, rr, top, bottom, opts), clear = false;
  for (let i = 0; i < 30; i++) {
    const half = morphTowards(at.mouth, made.mouth, full);
    if (![...sample(made.mouth), ...sample(half)].some(touchesNose)) { clear = true; break; }
    top += u * 0.015;
    // (The anime gape's corners stay level with its top lip: a flat top.)
    if (anime) { l = [l[0], l[1] + u * 0.015]; rr = [rr[0], rr[1] + u * 0.015]; bottom = Math.min(l[1] + tall(), Yj + b - u * 0.12); }
    made = gapeMouth(l, rr, top, bottom, opts);
  }
  // The shocked mouth (`SHOCK_MOUTH`, the `gape` emotion's): a tall O under the nose, its corners
  // part of the way down (the top lip arched over them), the round lower edge a chin's thickness
  // above the chin as the emotion drops it.
  let shock: { mouth: string; teeth: string; tongue: string } | undefined;
  if (!anime && at.corners) {
    const S = SHOCK_MOUTH, W = u * S.width, y = at.mid[1];
    const build = (sTop: number) => {
      const [a, c] = cornersInside(W, u * S.height, sTop), mx = (a[0] + c[0]) / 2;
      // The chin under the mouth: where it is at rest, and how far the emotion drops it.
      const under = B.map((_, j) => j).filter((j) => B[j][1] > y);
      const i = under.reduce((best, j) => (Math.abs(B[j][0] - mx) < Math.abs(B[best][0] - mx) ? j : best), under[0] ?? N / 2);
      const chin = B[i][1], fall = ((U[i][1] - chin) / full) * EMOTION_GAPE;
      const sBottom = Math.min(sTop + u * S.height, chin + fall - u * S.chin);
      const yc = sTop + (sBottom - sTop) * S.corner;
      return { ...gapeMouth([a[0], yc], [c[0], yc], sTop, sBottom, { out: (c[0] - a[0]) * 0.1, tongue: S.tongue }), mx, sTop };
    };
    let sTop = y - u * 0.05, o = build(sTop);
    for (let i = 0; i < 30 && sample(o.mouth).some(touchesNose); i++) o = build((sTop += u * 0.015));
    // (No teeth: every point of theirs on the top lip's middle — nothing drawn, the same commands.)
    const teeth = parsePath(at.teeth);
    shock = {
      mouth: morphTowards(at.mouth, o.mouth, 1),
      teeth: pathToString(withPoints(teeth, pathPoints(teeth).map((): [number, number] => [r(o.mx), r(o.sTop + 1)]))),
      tongue: morphTowards(at.tongue, o.tongue, 1),
    };
  }
  return {
    mouth: morphTowards(at.mouth, made.mouth, full),
    // (The anime gape shows no teeth: a dark inside.)
    teeth: anime ? at.teeth : morphTowards(at.teeth, made.teeth, full),
    tongue: morphTowards(at.tongue, made.tongue, full),
    jaw, jawShade, jawLine, clear, shock,
  };
}
