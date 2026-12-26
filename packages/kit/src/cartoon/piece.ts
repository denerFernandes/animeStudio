/**
 * Drawing a volume in a view (`piece`): fills, colour regions, cel shading and outlines; the head and body silhouettes of a view.
 */
import { type Box3, type Cast, type Grid, type P2, type Sdf, type V3, type View, type ViewLike, cast, contours, curvePath, depthOf, ellipsoid, fieldPath, gridFor, normal, project, toCam } from "../volume";
import { type CartoonLook } from "./look";
import { SW, lw, pts, stc } from "./draw";
import { natural } from "./anatomy";
import { type Model } from "./model";

// ------------------------------------------------------------------ drawing a view

/** Light from the upper left, in front (view space). */
export const LIGHT: V3 = (() => {
  const v: V3 = [-0.5, -0.62, 0.6];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
})();
/** Cel shading: surfaces turned away from the light more than this are in shadow. */
const SHADE_AT = -0.02;
/**
 * An anime face is flat skin: only what turns well away from the light is shaded (a rim down the far
 * cheek and under the jaw), with the hair's cast shadow. Half a pointed face in shadow reads as a stain.
 */
export const FACE_SHADE_AT = -0.62;

export interface PieceOpts {
  sdf: Sdf;
  theta: ViewLike;
  /** Colour region of a surface point (palette key), else `base`. */
  color?: (p: V3) => string;
  base: string;
  /** Regions outlined with a thin line (collars, pockets…). */
  edges?: string[];
  /** Silhouette field to use instead of the cast's (a piece seen only where it is in front). */
  field?: ArrayLike<number>;
  /** Extra shadow on a cell (cast shadows: under the hair, under the chin). */
  shadow?: (cell: number) => boolean;
  /** Draw the outline only where this holds (cells). */
  keep?: (i: number, j: number) => boolean;
  /** Palette key of the outline (default: `base`). */
  line?: string;
  /** Scale of the shading: normals averaged over this distance (curls shade as one mass). */
  smooth?: number;
  /** Cel shadows drawn (default true; false: flat colour). */
  shade?: boolean;
  /**
   * Colour regions traced with the silhouette's own edge where they reach it (default: the style's,
   * `SNUG`), so the base colour never peeks out at a region's corner on the outline.
   */
  snug?: boolean;
  /**
   * How far a surface must turn away from the light to be in shadow (default `SHADE_AT`, -0.02: the
   * half turned away). Lower keeps the form shadow to a rim (an anime face: `FACE_SHADE_AT`).
   */
  shadeAt?: number;
  /**
   * The shortest run of the kept outline drawn, and the smallest island and hole of the piece, in units:
   * hair cut into locks leaves crumbs no longer than the line is wide, dots of ink on the face.
   */
  least?: number;
  /** Draw the `edges` regions' lines only where this holds (cells): not along a cut the drawing goes on from. */
  edgeKeep?: (i: number, j: number) => boolean;
}

/** Colour regions traced snug to the silhouette (set for a build, as `WEIGHT`). */
export const SNUG = { on: false };

/**
 * A volume drawn flat, the way a cartoon is painted: the fill, its colour regions, cel shading
 * (the side turned away from the light, cast shadows) and an outline in a dark tone of its colour.
 */
export function piece(c: Cast, g: Grid, o: PieceOpts): string {
  const field = o.least ? withoutCrumbs(o.field ?? c.val, g, o.least) : (o.field ?? c.val);
  const outline = fieldPath(field, g);
  if (!outline) return "";
  const n = g.w * g.h;
  const key: string[] = new Array(n);
  const light = new Float32Array(n).fill(1);
  const keys = new Set<string>([o.base]);
  for (let i = 0; i < n; i++) {
    if (field[i] > 0 || Number.isNaN(c.hit[i * 3])) continue;
    const p: V3 = [c.hit[i * 3], c.hit[i * 3 + 1], c.hit[i * 3 + 2]];
    key[i] = o.color ? o.color(p) : o.base;
    keys.add(key[i]);
    const nm = normal(o.sdf, p, o.smooth);
    const [nx, ny, nz] = toCam(nm, o.theta);
    light[i] = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2] - (o.shadeAt ?? SHADE_AT);
    if (o.shadow?.(i)) light[i] = Math.min(light[i], -0.3);
  }
  let out = `<path d="${outline}" fill="palette(${o.base})" fill-rule="evenodd"/>`;
  const snug = o.snug ?? SNUG.on;
  for (const k of keys) {
    if (k === o.base) continue;
    const mask = new Float32Array(n);
    // (Snug: the silhouette's own field across its edge, half a cell either side of a region's edge inside.)
    if (snug) for (let i = 0; i < n; i++) mask[i] = field[i] >= 0 ? field[i] : key[i] === k ? Math.max(field[i], -g.step * 0.5) : g.step * 0.5;
    else for (let i = 0; i < n; i++) mask[i] = key[i] === k ? -1 : 1;
    const d = fieldPath(mask, g, 4);
    const edged = o.edges?.includes(k);
    if (d) out += `<path d="${d}" fill="palette(${k})" fill-rule="evenodd"${edged && !o.edgeKeep ? ` ${stc(k, 1.8)}` : ""}/>`;
    if (d && edged && o.edgeKeep) {
      const e = strokeWhere(mask, g, o.edgeKeep);
      if (e) out += `<path d="${e}" fill="none" ${stc(k, 1.8)}/>`;
    }
  }
  // Shadows, region by region (a smooth terminator: the lighting is a continuous field).
  for (const k of o.shade === false ? [] : keys) {
    const f = new Float32Array(n);
    for (let i = 0; i < n; i++) f[i] = key[i] === k ? light[i] * 20 : 1;
    const d = fieldPath(f, g, 6);
    if (d) out += `<path d="${d}" fill="palette(${k.endsWith("Shade") ? k : `${k}Shade`})" fill-rule="evenodd"/>`;
  }
  const line = o.line ?? o.base;
  if (o.keep) {
    const d = strokeWhere(field, g, o.keep, o.least);
    return out + (d ? `<path d="${d}" fill="none" ${stc(line)}/>` : "");
  }
  return out + `<path d="${outline}" fill="none" fill-rule="evenodd" ${stc(line)}/>`;
}

/** A field without its islands and holes (connected cells inside, or outside) narrower than `least` units both ways. */
function withoutCrumbs(val: ArrayLike<number>, g: Grid, least: number): ArrayLike<number> {
  const out = Float32Array.from(val), seen = new Uint8Array(val.length), max = least / g.step;
  for (let s = 0; s < val.length; s++) {
    if (seen[s]) continue;
    const inside = val[s] < 0, cells = [s];
    seen[s] = 1;
    let x0 = s % g.w, x1 = x0, y0 = Math.floor(s / g.w), y1 = y0;
    for (let k = 0; k < cells.length; k++) {
      const i = cells[k] % g.w, j = Math.floor(cells[k] / g.w);
      x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j);
      for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
        const q = b * g.w + a;
        if (a < 0 || b < 0 || a >= g.w || b >= g.h || seen[q] || val[q] < 0 !== inside) continue;
        seen[q] = 1;
        cells.push(q);
      }
    }
    if (x1 - x0 < max && y1 - y0 < max) for (const c of cells) out[c] = inside ? g.step : -g.step;
  }
  return out;
}

/** Open outline pieces of a field, keeping only points where `keep` holds. */
function strokeWhere(val: ArrayLike<number>, g: Grid, keep: (i: number, j: number) => boolean, least = 0): string {
  let d = "";
  for (const loop of contours(val, g.w, g.h)) {
    const n = loop.length;
    const ok = loop.map(([i, j]) => keep(Math.round(i), Math.round(j)));
    if (ok.every(Boolean)) {
      d += " " + curvePath(loop.map(([i, j]) => [g.x0 + i * g.step, g.y0 + j * g.step] as P2), g.step, true);
      continue;
    }
    const start = ok.indexOf(false);
    let run: P2[] = [];
    const flush = () => {
      const long = !least || run.reduce((l, p, i) => l + (i ? Math.hypot(p[0] - run[i - 1][0], p[1] - run[i - 1][1]) : 0), 0) >= least;
      if (run.length > 3 && long) d += " " + curvePath(run, g.step, false);
      run = [];
    };
    for (let s = 1; s <= n; s++) {
      const i = (start + s) % n;
      if (ok[i]) run.push([g.x0 + loop[i][0] * g.step, g.y0 + loop[i][1] * g.step]);
      else flush();
    }
    flush();
  }
  return d.trim();
}

export interface HeadView {
  hairBack: string;
  earsBack: string;
  head: string;
  earsFront: string;
  hairFront: string;
  /** Long hair from the front to the side: where it covers the head, short of its edge on the face and just past the head's outline — the shirt goes over the hair there (`collar`), the hair falling behind the shoulders. "" where there is none. */
  hairCover: string;
  /** Whether a point is in `hairCover`: the neck is not drawn there (it leans with the body, out from under the hair). */
  underHair?: (p: P2) => boolean;
  /** A ponytail behind the head (most views) or in front of it (seen from behind). */
  tailBack: string;
  tailFront: string;
  /** The nose again, drawn over the mouth: in a three-quarter view it hides the mouth's far corner. */
  noseOver: string;
  /** Seen from behind with long hair: it lies on the back, and what is drawn over the head goes over the shoulders and the arms too. */
  overArms: boolean;
  /** Screen bounds of everything drawn (for the measurements). */
  bounds: [number, number, number, number];
}

export function headView(m: Model, vw: View): HeadView {
  const theta = vw.yaw;
  const u = m.b.u;
  const box: Box3 = { x: [-u * 2, u * 2], y: [m.y.top - u * 0.9, m.y.head + u * m.hairDown], z: [-u * 1.9, u * 1.6] };
  const g = gridFor([box], vw, u / 26);
  const head = cast(m.head, g, vw), hair = cast(m.hair, g, vw), ears = cast(m.ears, g, vw);
  const n = g.w * g.h;
  // Hair that reaches the body: seen from behind it lies on the back, all of it that is nearer than the
  // torso in front (it went behind the body, cut at the neck without a line). From the other angles
  // it falls behind the shoulders, and over the torso what covers the head stops at the head's rim,
  // whose outline is the line between the two (spilling past it, it covered the torso's as well).
  let reaches = false;
  for (let k = 0; k < n && !reaches; k++) reaches = hair.hit[k * 3 + 1] > m.y.torsoTop - u * 0.15;
  const torso = reaches ? cast(m.torso, g, vw) : undefined;
  const fromBehind = Math.cos(theta) < -0.2;
  const hidden = (k: number) => torso !== undefined && torso.val[k] < 0 && torso.depth[k] > hair.depth[k];
  let onBack = false;
  if (torso && fromBehind) for (let k = 0; k < n && !onBack; k++) onBack = hair.val[k] < 0 && torso.val[k] < 0 && !hidden(k);
  const line = lw(SW);
  // In front of the head: hair nearer than the face (spilling past its outline, so the head's outline
  // does not show through — not even while the hair swings behind a nod, when the outline came out
  // from under it, a thin arc across the hair), and ears that stick out of the face (3/4 view).
  // (Over the shoulders too: the shirt is drawn once more over long hair, `hairCover`.)
  const spill = Math.max(3.2, u * 0.16);
  const front = new Float32Array(n), earF = new Float32Array(n);
  // (Depths only where the rays hit: a miss is −Infinity, and a difference with it would be
  // ±Infinity — not a field value the outline can be traced through.)
  let earAll = 0, earOut = 0;
  for (let i = 0; i < n; i++) {
    earF[i] = ears.val[i] < 0 ? Math.max(ears.val[i], head.val[i] < 0 ? head.depth[i] - ears.depth[i] : 1, hair.val[i] < 0 ? hair.depth[i] - ears.depth[i] : -Infinity) : ears.val[i];
    if (ears.val[i] < 0) earAll++;
    if (earF[i] < 0) earOut++;
  }
  // (An ear all but covered by the hair is covered: a sliver of it was a blot of ink on the hair.)
  const earShown = earOut > (m.style.eyes === "anime" ? 0.4 : 0.12) * earAll;
  for (let i = 0; i < n; i++) {
    // Head and ears together: what the hair can be in front of.
    const hv = Math.min(head.val[i], ears.val[i]), hd = earShown ? Math.max(head.depth[i], ears.depth[i]) : head.depth[i];
    const both = hv < 0 && hair.val[i] < 0 && hd > -Infinity;
    // (Past the head it keeps inside the outline of the hair behind, the one line there: over it, it
    // left half of its width, in dashes.)
    const inset = onBack ? 0 : Math.min(line / 2 + 0.6, Math.max(0, hv - 1));
    front[i] = Math.max(hair.val[i] + inset, onBack && !hidden(i) ? -Infinity : hv - spill, both ? hd - hair.depth[i] : -Infinity);
  }
  // Only beside hair that is in front of the head in earnest. At its very edge the head's surface
  // turns away to its middle, behind long hair falling at the back of it: a rim one cell wide counted
  // as hair in front, and spilled over the outline — the chin and the jaw of long and bobbed hair
  // had no line. (And long hair hanging behind the far cheek of a turned face left broken strokes
  // along it.) In front in earnest is where the head round the cell, as far as it goes, is behind too.
  const inHead = (k: number) => Math.min(head.val[k], ears.val[k]) < 0;
  const over = (k: number) => inHead(k) && hair.val[k] < 0 && Math.max(head.depth[k], ears.depth[k]) < hair.depth[k];
  /** Whether `test` holds somewhere within r cells of a cell. */
  const around = (k: number, r: number, test: (q: number) => boolean): boolean => {
    const i = k % g.w, j = Math.floor(k / g.w);
    for (let b = Math.max(0, j - r); b <= Math.min(g.h - 1, j + r); b++) for (let a = Math.max(0, i - r); a <= Math.min(g.w - 1, i + r); a++) if (test(b * g.w + a)) return true;
    return false;
  };
  const earnest = new Uint8Array(n);
  for (let k = 0; k < n; k++) if (over(k) && !around(k, 1, (q) => inHead(q) && !over(q))) earnest[k] = 1;
  // (And the point it narrows to where its edge meets the head's outline: cut short, the outline came
  // out from under the hair before the edge got there, a spur of ink beside it.)
  for (let r = 0; r < 3; r++) {
    const grown: number[] = [];
    for (let k = 0; k < n; k++) if (!earnest[k] && over(k) && around(k, 1, (q) => earnest[q] === 1)) grown.push(k);
    for (const k of grown) earnest[k] = 1;
  }
  // Past the outline, a cell goes with the nearest one of the head: the hair ends square to the
  // outline where it stops being in front.
  /** For each cell within `reach` cells of a seed, the seed nearest to it (−1: none). */
  const spread = (seed: (k: number) => boolean, reach: number): Int32Array => {
    const from = new Int32Array(n).fill(-1);
    let ring: number[] = [];
    for (let k = 0; k < n; k++) if (seed(k)) { from[k] = k; ring.push(k); }
    for (let r = 0; r < reach && ring.length; r++) {
      const next = new Map<number, [number, number]>();
      for (const k of ring) {
        const i = k % g.w, j = Math.floor(k / g.w), s = from[k];
        for (let b = Math.max(0, j - 1); b <= Math.min(g.h - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(g.w - 1, i + 1); a++) {
          const q = b * g.w + a;
          if (from[q] >= 0) continue;
          const d = Math.hypot(a - (s % g.w), b - Math.floor(s / g.w)), best = next.get(q);
          if (!best || d < best[0] || (d === best[0] && s < best[1])) next.set(q, [d, s]);
        }
      }
      for (const [q, [, s]] of next) from[q] = s;
      ring = [...next.keys()];
    }
    return from;
  };
  const nearest = spread(inHead, Math.ceil(spill / g.step) + 1);
  const behind: number[] = [];
  for (let k = 0; k < n; k++) {
    if (front[k] >= 0 || onBack) continue;
    const s = nearest[k];
    if (s < 0) behind.push(k);
    else if ((s !== k || around(k, 2, (q) => !inHead(q))) && !around(s, 2, (q) => earnest[q] === 1)) behind.push(k);
  }
  for (const k of behind) front[k] = Math.max(front[k], 0.5);
  // The head's rim turns away behind its hair all round: what is not hair in earnest there is hair or
  // face as the nearest cell that can tell is.
  const known = (k: number) => inHead(k) && (earnest[k] === 1 || (!over(k) && !around(k, 2, (q) => !inHead(q))));
  const inner = spread(known, 3 + Math.ceil((spill + line) / g.step));
  const hairy = (k: number) => inner[k] >= 0 && earnest[inner[k]] === 1;
  const byFace = (k: number) => !onBack && around(k, 2, (q) => inner[q] >= 0 && !hairy(q));
  // Where long hair covers the head: the shoulders are in front of it there, whichever way the body
  // leans. (Its edge on the face is left out, line and all; the head's outline under it is not.)
  let cover = "", covers: ((p: P2) => boolean) | undefined;
  if (torso && !fromBehind) {
    // How far a cell is from the hair's edge on the face, across or down (where its line runs).
    const toEdge = (k: number) => {
      let best = Infinity;
      for (const d of [-1, 1, -g.w, g.w]) for (let i = 1; i <= 2; i++) {
        const q = k + d * i, was = q - d;
        if (inner[q] < 0 || hairy(q)) continue;
        best = Math.min(best, (i - 1 + (front[was] < 0 && front[q] > 0 ? front[was] / (front[was] - front[q]) : 0.5)) * g.step);
        break;
      }
      return best;
    };
    const field = new Float32Array(n).fill(1);
    for (let k = 0; k < n; k++) if (hairy(k) && Math.min(head.val[k], ears.val[k]) < spill + line / 2) field[k] = Math.max(-1, line / 2 - toEdge(k));
    cover = fieldPath(field, g);
    covers = ([x, y]) => {
      const i = Math.round((x - g.x0) / g.step), j = Math.round((y - g.y0) / g.step);
      return i >= 0 && j >= 0 && i < g.w && j < g.h && field[j * g.w + i] < 0;
    };
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let j = 0; j < g.h; j++)
    for (let i = 0; i < g.w; i++) {
      const k = j * g.w + i;
      if (head.val[k] < 0 || hair.val[k] < 0 || ears.val[k] < 0) {
        const X = g.x0 + i * g.step, Y = g.y0 + j * g.step;
        x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
      }
    }
  const cell = (i: number, j: number) => Math.max(0, Math.min(g.h - 1, j)) * g.w + Math.max(0, Math.min(g.w - 1, i));
  const at = (arr: ArrayLike<number>, i: number, j: number) => arr[cell(i, j)];
  // Cast shadows on the face: under the front hair (the light comes from above, a little left).
  const drop = Math.round((u * 0.12) / g.step), side = Math.round((u * 0.04) / g.step);
  const underHair = (k: number) => {
    const i = k % g.w, j = Math.floor(k / g.w);
    for (let d = 1; d <= drop; d++) if (at(front, i - Math.round((side * d) / drop), j - d) < 0) return true;
    return false;
  };
  // A jump in depth: where the nose stands out of the face (outlined there, like a drawn nose).
  const jump = (i: number, j: number) => {
    let d = 0;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0]]) d = Math.max(d, Math.abs(at(head.depth, i + a, j + b) - at(head.depth, i, j)));
    return d > g.step * 2;
  };
  // The nose as its own layer over the mouth (filled and shaded like the face, outlined only where
  // it stands out), so the far corner of a mouth seen from three-quarters goes behind it.
  const noseVal = new Float32Array(n).fill(1);
  if (m.nose && theta < 1.6)
    for (let i = 0; i < n; i++) if (head.val[i] < 0 && !Number.isNaN(head.hit[i * 3])) noseVal[i] = m.nose(head.hit[i * 3], head.hit[i * 3 + 1], head.hit[i * 3 + 2]) - u * 0.015;
  // (Over the hair too: hair at the side of the face never hides the nose.)
  // (Anime faces: the form shadow kept to a rim.)
  const face = m.style.eyes === "anime" ? { shadeAt: FACE_SHADE_AT } : {};
  // (Anime: the nose is one small mark, `faceView`, or the face's own outline from the side.)
  const noseOver = m.nose && !m.fineNose && theta < 1.6 ? piece(head, g, { ...face, shade: m.shade, sdf: m.head, theta: vw, color: m.headColor, base: "skin", field: noseVal, keep: (i, j) => jump(i, j) && at(noseVal, i, j) < u * 0.02 }) : "";
  const tailArt = m.tail ? piece(cast(m.tail.sdf, g, vw), g, { shade: m.shade, sdf: m.tail.sdf, theta: vw, color: m.tail.color, base: "hair", edges: ["accent"] }) : "";
  const tailInFront = !!m.tail && depthOf(m.tail.pivot, vw) > depthOf([0, m.y.head, 0], vw) + u * 0.2;
  // The front hair's outline is drawn against the face only, not where it meets the hair behind.
  // (Nor past the head, where thin hair goes on beyond it: broken strokes along its outline.)
  // (The ears are of the head there: hair lying over one from behind has its edge drawn on it.)
  const past = (i: number, j: number) => Math.min(at(head.val, i, j), at(ears.val, i, j));
  // (But for its edge on the face, down to the head's outline: the line goes on into the jaw's.)
  const alongRim = (i: number, j: number) => at(hair.val, i, j) < -2 && past(i, j) > -0.5;
  const keepHair = (i: number, j: number) => {
    const face = byFace(cell(i, j));
    return !(at(hair.val, i, j) < -0.5 && past(i, j) > (face ? line * 0.8 : 1)) && !(alongRim(i, j) && !face);
  };
  // The lines between the locks: where the hair is what is seen there, thick where the locks part and
  // tapering up to the crown.
  const strands = (m.strands ?? []).map((q) => {
    const seen = q.map((p) => {
      const [X, Y] = project(p, vw), k = cell(Math.round((X - g.x0) / g.step), Math.round((Y - g.y0) / g.step));
      return hair.val[k] < 0 && Math.abs(hair.depth[k] - depthOf(p, vw)) < u * 0.25 && head.depth[k] < hair.depth[k] ? ([X, Y] as P2) : undefined;
    });
    const from = seen.findIndex((p) => p), run = seen.slice(from).findIndex((p) => !p), line2 = seen.slice(from, run < 0 ? undefined : from + run) as P2[];
    if (from < 0 || line2.length < 4) return "";
    const side = (s: number) => line2.map(([x, y], i): P2 => {
      const a = line2[Math.max(0, i - 1)], b = line2[Math.min(line2.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = (line * 0.42 * (1 - i / (line2.length - 1)) + 0.12) * s;
      return [x - ((b[1] - a[1]) / l) * w, y + ((b[0] - a[0]) / l) * w];
    });
    return `<path d="M${pts([...side(1), ...side(-1).reverse()])} Z" fill="palette(ink)"/>`;
  }).join("");
  return {
    hairBack: piece(hair, g, { shade: m.shade, sdf: m.hairNormals ?? m.hair, theta: vw, color: m.hairColor, base: "hair", edges: ["accent", "earItem", "earTip", "hat", "hatDark"], smooth: u * 0.18 }),
    earsBack: piece(ears, g, { shade: m.shade, sdf: m.ears, theta: vw, base: "skin" }),
    head: piece(head, g, { ...face, shade: m.shade, sdf: m.head, theta: vw, color: m.headColor, base: "skin", shadow: underHair }),
    noseOver,
    earsFront: theta > 0.2 && theta < 2 && earShown ? piece(ears, g, { shade: m.shade, sdf: m.ears, theta: vw, base: "skin", field: earF }) : "",
    hairFront: piece(hair, g, { shade: m.shade, sdf: m.hairNormals ?? m.hair, theta: vw, color: m.hairColor, base: "hair", edges: ["accent", "earItem", "earTip", "hat", "hatDark"], field: front, keep: onBack ? undefined : keepHair, smooth: u * 0.18, ...(m.style.eyes === "anime" ? { least: u * 0.13 } : {}) }) + strands,
    ...(cover && covers ? { underHair: covers } : {}),
    hairCover: cover ? `<path d="${cover}" fill-rule="evenodd"/>` : "",
    tailBack: tailArt && !tailInFront ? tailArt : "",
    tailFront: tailArt && tailInFront ? tailArt : "",
    overArms: onBack,
    bounds: [x0, y0, x1, y1],
  };
}

export function bodyView(m: Model, look: CartoonLook, vw: View, underHair?: (p: P2) => boolean) {
  const theta = vw.yaw;
  void theta;
  const { b } = m;
  const box: Box3 = { x: [-b.S - 30, b.S + 30], y: [m.y.torsoTop - 12, m.y.hip + b.T * 0.3], z: [-b.D * 1.2, b.D * 2.2] };
  const g = gridFor([box], vw, 2);
  // The shirt's hem — where the trousers' colour starts — one ink line (TV proportions: not along
  // the cut at the hips the legs go on from).
  const hem = natural(m.style);
  const edges = ["pocket", "apron", "item", "band", "sweater", "lapel", "tie", "strap", ...(["polo", "shirt", "jacket", "cardigan"].includes(look.top) ? ["top2"] : []), "bottom"];
  const tc = cast(m.torso, g, vw);
  // The head and neck shade the top of the chest.
  const neckShadow = (k: number) => {
    const i = k % g.w, j = Math.floor(k / g.w);
    const X = g.x0 + i * g.step, Y = g.y0 + j * g.step;
    return ((X - 2) / (m.neckR * 1.7)) ** 2 + ((Y - m.y.torsoTop) / (b.T * 0.13)) ** 2 < 1;
  };
  // The torso is outlined whole, its cut at the hips too: the legs, the trousers or a skirt go on
  // from it, painted over that line wherever they cover it — left out here, its sides ended short of
  // theirs, a break at the waist on both sides of most poses.
  // (Under a suit jacket's skirt, part of the same cloth, the drawing's end has no line — `Model.coat`.)
  const cut = m.coat?.end ?? m.y.hip + 5 + (hem ? 5 : 0);
  const atCut = (i: number, j: number) => {
    if (!m.coat) return false;
    // (TV proportions: only the bottom edge itself — the torso's sides are inked down to it, the
    // trousers' outline goes on from there.)
    const R = hem ? 1 : 2, band = hem ? 2.5 : 4 + (look.heavy ?? 0) * b.T * 0.15;
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      const k = (j + dj) * g.w + (i + di);
      // (A belly's lower edge over the trousers is the torso's bottom too.)
      if (k >= 0 && k < g.w * g.h && tc.val[k] < 0 && tc.hit[k * 3 + 1] > cut - band) return true;
    }
    return false;
  };
  const torso = piece(tc, g, { shade: m.shade, sdf: m.torso, theta: vw, color: m.torsoColor, base: "top", edges, shadow: neckShadow, keep: (i, j) => !atCut(i, j), ...(hem ? { edgeKeep: (i: number, j: number) => !atCut(i, j) } : {}) });
  const nb: Box3 = { x: [-m.neckR - 4, m.neckR + 4], y: [m.y.torsoTop + 14, m.y.head + m.b.u * 0.7], z: [-m.b.u, m.b.u * 0.5] };
  const ng = gridFor([nb], vw, 1.5);
  // The neck is in the head's shadow.
  // (Not where long hair falls in front of it: seen from the side it was drawn over the hair, and a
  // body that leans brought it out from under the hair of the head.)
  const nc = cast(m.neck, ng, vw), nh = cast(m.hair, ng, vw), nn = ng.w * ng.h;
  // (And the little of it between that hair and the collar. Only where the hair hangs along the neck:
  // under tails tied up at the sides the nape is bare.)
  const over = (k: number) => {
    if (nh.val[k] >= 0) return false;
    const x = ng.x0 + (k % ng.w) * ng.step, y = ng.y0 + Math.floor(k / ng.w) * ng.step;
    return (nc.val[k] < 0 && nh.depth[k] > nc.depth[k]) || (!!underHair && [0, 0.1, 0.2, 0.3, 0.4].some((d) => underHair([x, y - m.b.u * d])));
  };
  const long = underHair !== undefined;
  const neckField = Float32Array.from(nc.val), hidden = new Uint8Array(nn);
  if (long) for (let k = 0; k < nn; k++) if (over(k)) { hidden[k] = 1; neckField[k] = 0.5; }
  const byHair = (i: number, j: number) => {
    for (let b2 = -1; b2 <= 1; b2++) for (let a2 = -1; a2 <= 1; a2++) if (hidden[Math.max(0, Math.min(ng.h - 1, j + b2)) * ng.w + Math.max(0, Math.min(ng.w - 1, i + a2))]) return true;
    return false;
  };
  const neck = piece(nc, ng, { ...(long ? { field: neckField, keep: (i: number, j: number) => !byHair(i, j) } : {}), shade: m.shade, sdf: m.neck, theta: vw, base: m.shade ? "skinShade" : "skin", line: "skin" });
  let skirt = "";
  if (m.skirt) {
    const sb: Box3 = { x: [-b.H * 2 - 20, b.H * 2 + 20], y: [m.y.waist - 8, 0], z: [-b.D * 2, b.D * 2.4] };
    const sg = gridFor([sb], vw, 2);
    skirt = piece(cast(m.skirt, sg, vw), sg, { shade: m.shade, sdf: m.skirt, theta: vw, color: m.skirtColor, base: m.skirtColor?.([0, m.y.hip, 0]) ?? "bottom", edges: ["apron"] });
  }
  return { torso, neck, skirt };
}
