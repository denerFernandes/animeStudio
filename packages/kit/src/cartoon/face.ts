/**
 * The face of a view (`faceView`): eyes, pupils, lids, lashes, brows, nose, mouth, teeth and tongue, the jaw of the gape, and the face details drawn over it (glasses, moustache, freckles…), at one angle.
 */
import { parsePath, pathPoints } from "@anime-studio/core";
import { type P, mouthInside, mouthShapes } from "../rig";
import { type P2, type V3, type View, cast, gridFor, onSurface, project, surfaceZ } from "../volume";
import { type CartoonLook } from "./look";
import { lw, PROFILE_EYE, pts, r, st, WEIGHT } from "./draw";
import { type Model, frontHalf } from "./model";
import { emotionMouths } from "./emotions";
import { gapeView } from "./expressions";
import { registerMouths, registerOf, registerTeeth } from "./registers";

/** The least width an anime mouth keeps on a face turned away, as a share of its width seen from the front. */
export const ANIME_MOUTH_TURNED = 0.62;

/** The least width a TV-cartoon mouth keeps on a face turned towards a profile, as a share of its width seen from the front. */
export const CARTOON_MOUTH_TURNED = 0.8;
/**
 * How tall the widest-open viseme (`D`) of a TV-cartoon mouth is drawn at least on a face turned
 * towards a profile, as a share of the head's height (two head radii): the visemes open down past
 * the chin's outline if they must — the jaw drops — so speech reads from the side.
 */
export const PROFILE_TALK = 0.11;

/** The height of a path as drawn (its curves sampled, not their control points). */
function drawnHeight(d: string): number {
  let y0 = Infinity, y1 = -Infinity;
  for (const sp of parsePath(d)) {
    let p = sp.start;
    for (const [c1, c2, e] of sp.segments) {
      for (let t = 0; t <= 1.0001; t += 0.1) {
        const mt = 1 - t, y = mt ** 3 * p[1] + 3 * mt * mt * t * c1[1] + 3 * mt * t * t * c2[1] + t ** 3 * e[1];
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      p = e;
    }
  }
  return y1 - y0;
}

/** Face features of a view: eye variants, pupils, lids, mouth and brow shapes, nose, extras. */
export function faceView(m: Model, look: CartoonLook, vw: View) {
  const theta = vw.yaw;
  const u = m.b.u;
  const s = onSurface(m.head, vw);
  const { x: ex, rx, ry } = m.eye;
  const ey = m.y.eye;
  // Fully side-on: the classic cartoon profile keeps its near eye — it, its brow, the mouth, a
  // moustache and glasses are drawn as from a little in front of the side (`PROFILE_EYE`), where
  // they are still on the face, not left out as slivers on its edge. (Every style: with the eyes
  // where they are from the side — past the face's edge — a profile had no eye at all.)
  const cheat = theta > 1.45 && theta < 1.62;
  const fvw: View = cheat ? { ...vw, yaw: PROFILE_EYE } : vw;
  // (Eyes that reach the nose — wide, oval, big — on the face without it: on the nose's slope the
  // eye's inner corner stood out towards the profile's edge as a point.)
  const se = cheat ? onSurface(m.style.eyes === "round" || m.style.eyes === "anime" ? m.head : m.face, fvw) : s;
  const ring = (cx: number, cy: number, ax: number, ay: number, lift = 0, n = 28) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return se.point(cx + Math.cos(a) * ax, cy + Math.sin(a) * ay, lift);
    });
  const curve = (p: P2[]) => `M${r(p[0][0])} ${r(p[0][1])}` + p.slice(1).map((q) => ` L${r(q[0])} ${r(q[1])}`).join("");
  const eyes = [-1, 1].map((side) => side * ex);
  // An eye turned well away is left out (the classic near-profile: one eye), not drawn as a sliver
  // on the face's edge.
  const vis = eyes.map((x, i) => (!cheat || i === 0) && se.visible(x, ey, 0.4));
  // (`only`: one eye alone — anime eyes are drawn eye by eye too, each on its own bone.)
  let only = -1;
  const each = (fn: (x: number, i: number) => string) => eyes.map((x, i) => (vis[i] && (only < 0 || only === i) ? fn(x, i) : "")).join("");
  const white = (k: number) =>
    each((x) => {
      const ring_ = ring(x, ey, rx * k, ry * k);
      const lid = Array.from({ length: 11 }, (_, i) => {
        const a = Math.PI + (i / 10) * Math.PI;
        return se.point(x + Math.cos(a) * rx * k * 1.04, ey + Math.sin(a) * ry * k * 1.04);
      });
      const lashes = look.female
        ? (() => {
            const o = Math.sign(x) || 1;
            const a = se.point(x + o * rx * k * 0.95, ey - ry * k * 0.35), b = se.point(x + o * rx * k * 1.35, ey - ry * k * 0.7);
            const c = se.point(x + o * rx * k * 0.75, ey - ry * k * 0.75), d = se.point(x + o * rx * k * 1.05, ey - ry * k * 1.12);
            return `<path d="M${r(a[0])} ${r(a[1])} L${r(b[0])} ${r(b[1])} M${r(c[0])} ${r(c[1])} L${r(d[0])} ${r(d[1])}" ${st(2.4)}/>`;
          })()
        : "";
      return `<path d="M${pts(ring_)} Z" fill="#fff" ${st(2.4)}/><path d="${curve(lid)}" fill="none" ${st(3.6)}/>` + lashes;
    });
  const arc = (dy: number, bend: number) =>
    each((x) => {
      const p = Array.from({ length: 9 }, (_, i) => {
        const t = -1 + (i / 8) * 2;
        return se.point(x + t * rx, ey + dy * ry + bend * ry * (1 - t * t));
      });
      return `<path d="${curve(p)}" fill="none" ${st(3.6)}/>`;
    });
  const pupilR = u * m.pupil;
  const pupil = (k = 1) =>
    each((x) => {
      // (Anime eyes: the iris — `aIris`.)
      if (m.style.eyes === "anime") return "";
      const c = se.point(x, ey + ry * 0.08);
      // (A dot pupil has no glint.)
      if (m.style.eyes === "wide" || m.style.eyes === "round") return `<circle cx="${r(c[0])}" cy="${r(c[1])}" r="${r(pupilR * k)}" fill="palette(ink)"/>`;
      // Big eyes: a large glint up on the light's side and a small one across from it.
      if (m.style.eyes === "big") return `<circle cx="${r(c[0])}" cy="${r(c[1])}" r="${r(pupilR * k)}" fill="palette(ink)"/><circle cx="${r(c[0] - pupilR * 0.36 * k)}" cy="${r(c[1] - pupilR * 0.38 * k)}" r="${r(pupilR * 0.36 * k)}" fill="#fff"/><circle cx="${r(c[0] + pupilR * 0.42 * k)}" cy="${r(c[1] + pupilR * 0.4 * k)}" r="${r(pupilR * 0.15 * k)}" fill="#fff"/>`;
      return `<circle cx="${r(c[0])}" cy="${r(c[1])}" r="${r(pupilR * k)}" fill="palette(ink)"/><circle cx="${r(c[0] - pupilR * 0.35 * k)}" cy="${r(c[1] - pupilR * 0.4 * k)}" r="${r(pupilR * 0.32 * k)}" fill="#fff"/>`;
    });
  // (Anime eyes draw their own: `aLids`.)
  const lidsRound = each((x) => {
    const kx = 1.08, ky = 1.08;
    const up = Array.from({ length: 13 }, (_, i) => {
      const a = Math.PI + (i / 12) * Math.PI;
      return se.point(x + Math.cos(a) * rx * kx, ey + Math.min(Math.sin(a) * ry * ky, -ry * 0.05));
    });
    const cut = [se.point(x + rx * kx, ey - ry * 0.05), se.point(x - rx * kx, ey - ry * 0.05)];
    return `<path d="M${pts([...up, ...cut])} Z" fill="palette(skin)"/><path d="${curve([cut[1], cut[0]])}" fill="none" ${st(3.2)}/>`;
  });
  // Lids at a slant, over the pupils (`lash_…`): `mad` down towards the nose, `droop` down to the
  // outer corners — a rage and a sorrow read in the eyes alone. `inner`, `outer`: the lid's height at
  // each corner, in eye heights from the middle (up is −).
  const slant = (inner: number, outer: number) => each((x) => {
    const o = Math.sign(x || 1), K = 1.2, at = (t: number) => ey + ry * (inner + (outer - inner) * t);
    // (From the eye's top round to where the lid's edge cuts its sides; `t` across it from the nose outwards.)
    const edge = Array.from({ length: 9 }, (_, i) => i / 8).map((t) => [x - o * rx * K + o * 2 * rx * K * t, at(t) - ry * 0.1 * Math.sin(Math.PI * t)] as const);
    const inside = edge.map(([xx, yy]) => { const q = (xx - x) / (rx * K), h = ry * K * Math.sqrt(Math.max(0, 1 - q * q)); return [xx, Math.max(ey - h, Math.min(ey + h, yy))] as const; });
    const top = Array.from({ length: 15 }, (_, i) => Math.PI + (i / 14) * Math.PI).map((a) => [x + Math.cos(a) * rx * K, ey + Math.sin(a) * ry * K] as const)
      .map(([xx, yy]) => [xx, Math.min(yy, ey)] as const);
    const line = o > 0 ? inside : [...inside].reverse();
    const low = line.filter(([xx, yy]) => yy > ey - ry * K * Math.sqrt(Math.max(0, 1 - ((xx - x) / (rx * K)) ** 2)) - 0.01);
    return `<path d="M${pts([...top, ...[...line].reverse()].map(([a, b]) => se.point(a, b)))} Z" fill="palette(skin)"/><path d="${curve(low.map(([a, b]) => se.point(a, b)))}" fill="none" ${st(3.4)}/>`;
  });
  const dead = () => each((x) => {
    const a = se.point(x - rx * 0.6, ey - ry * 0.5), b = se.point(x + rx * 0.6, ey + ry * 0.5), c = se.point(x + rx * 0.6, ey - ry * 0.5), d = se.point(x - rx * 0.6, ey + ry * 0.5);
    return `<path d="M${r(a[0])} ${r(a[1])} L${r(b[0])} ${r(b[1])} M${r(c[0])} ${r(c[1])} L${r(d[0])} ${r(d[1])}" ${st(3.6)}/>`;
  });
  // ---- Anime eyes (`eyes: "anime"`), drawn in the modern TV-anime register (the anime-faces rules):
  // no outline round the eye — a strong upper lash line, thick over the middle and the outer part,
  // tapering at both ends, with a small wing turning down at the outer corner; a short thin lower
  // line under the outer half; the white only where the iris leaves it (mainly at the sides), a light
  // shadow under the lid; the iris a vertical oval as tall as the eye, its top hidden under the lid,
  // its bottom on the lower lid, a darker top (the lid's shadow), a lighter bottom, a pupil and two
  // shines with no outline, on the same side in both eyes. A man's eye has a smaller iris and pupil
  // and no lash flicks; a woman's a crease over the lid and two flicks at the outer corner. Shapes
  // are made in face coordinates (x across, y down) and laid on the face's surface.
  const anime = m.style.eyes === "anime";
  // The register (`CartoonStyle.anime`): `tv` (above), `adventure` (shōnen adventure TV: big round
  // white eyes outlined all round — a thick upper arc, a thinner lower one — a small solid black
  // pupil with a tiny glint, no coloured iris) or `film` (hand-drawn feature film: small dark ovals
  // with one glint, an upper lid line on girls and adults only, no lower line).
  const reg = registerOf(m.style);
  const adv = reg === "adventure", film = reg === "film";
  const young = ["baby", "child", "kid"].includes(look.build);
  /** Film eyes with a lid line (girls and adults); the others are the dark oval alone. */
  const lidLine = film && !young && (!!look.female || ["woman", "man", "big", "elder"].includes(look.build));
  const P = (x: number, yy: number, lift = 0) => se.point(x, yy, lift);
  const poly = (q: P2[]) => `M${pts(q)} Z`;
  const male = !look.female;
  /** The line weights of the anime eye (px): the upper lash line's thickest, the lower line. */
  const LW = WEIGHT.w;
  const lashT = (k: number) => (adv ? Math.min(LW * 2.1, ry * k * 0.5) : film ? Math.min(LW * 1.5, ry * k * 0.42) : Math.min(LW * 2.6, ry * k * 0.56));
  // The eye's shape: `sN` from −1 (inner corner) to 1 (outer). The corners lie on a line rising a
  // little to the outer corner; the upper lid arches over it (its top a little inward of the
  // middle), the lower lid is a flatter curve under it. (Adventure and film: an upright oval.)
  const aCorner = (k: number, sN: number) => (adv || film ? ey - ry * k * 0.03 * (sN + 1) / 2 : ey + ry * k * (0.12 - 0.14 * (sN + 1) / 2));
  // (Adventure: the top flattened a little — a heavy lid over the eye, not a perfect circle.)
  const aTop = (k: number, sN: number) => (adv ? aCorner(k, sN) - ry * k * 0.86 * Math.pow(Math.max(0, 1 - sN * sN), 0.3) : film ? aCorner(k, sN) - ry * k * Math.sqrt(Math.max(0, 1 - sN * sN)) : aCorner(k, sN) - ry * k * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(sN), 2.4)), 0.55) * (1.04 - 0.08 * sN));
  const aBot = (k: number, sN: number) => (adv || film ? aCorner(k, sN) + ry * k * (adv ? 0.97 : 1) * Math.sqrt(Math.max(0, 1 - sN * sN)) : aCorner(k, sN) + ry * k * 0.92 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(sN + 0.04), 2.3)), 0.95));
  const across = (x: number, k: number, sN: number) => x + Math.sign(x || 1) * sN * rx * k;
  /** A tapered ink stroke along points (face coordinates): `th(t)` its thickness at t (0..1), `up` the share of it above the line. */
  const taper = (q: [number, number][], th: (t: number) => number, up = 0.5, fill = "palette(ink)") => {
    const a: P2[] = [], b: P2[] = [];
    q.forEach(([x, yy], i) => {
      const w = th(i / (q.length - 1));
      a.push(P(x, yy - w * up));
      b.push(P(x, yy + w * (1 - up)));
    });
    return `<path d="${poly([...a, ...b.reverse()])}" fill="${fill}"/>`;
  };
  const sweep = (from: number, to: number, n: number) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  const aWhite = (k: number) =>
    each((x) => {
      const S = sweep(-1, 1, 16);
      if (adv || film) {
        const top = S.map((sN) => P(across(x, k, sN), aTop(k, sN))), bot = S.map((sN) => P(across(x, k, sN), aBot(k, sN)));
        // Film: the white only round the dark oval of a lidded eye (none on the others).
        if (film) return lidLine ? `<path d="${poly([...top, ...bot.reverse()])}" fill="#fff"/>` : "";
        // Adventure: a thin lower line, broken off short of both corners (the heavy upper lid,
        // `aLash`, carries the eye).
        const lower = taper(sweep(-0.72, 0.8, 12).map((sN) => [across(x, k, sN), aBot(k, sN)]), (t) => LW * 0.42 * Math.sin(Math.PI * (0.08 + t * 0.84)), 0.4);
        return `<path d="${poly([...top, ...bot.reverse()])}" fill="#fff"/>` + lower;
      }
      const top = S.map((sN) => P(across(x, k, sN), aTop(k, sN))), bot = S.map((sN) => P(across(x, k, sN), aBot(k, sN)));
      // (The lid's shadow over the top of the white.)
      const sh = S.map((sN) => P(across(x, k, sN), Math.min(aBot(k, sN), aTop(k, sN) + ry * k * 0.42 * Math.pow(Math.max(0, 1 - sN * sN), 0.3))));
      // The lower lid: a short thin line under the outer half, thickest in its middle.
      const lower = taper(sweep(0.12, 0.98, 8).map((sN) => [across(x, k, sN), aBot(k, sN) + LW * 0.25]), (t) => LW * 0.75 * Math.sin(Math.PI * (0.15 + t * 0.75)));
      // A woman's crease: a thin line over the middle of the lid, following it.
      const crease = male ? "" : taper(sweep(-0.35, 0.7, 8).map((sN) => [across(x, k, sN), aTop(k, sN) - ry * k * 0.3 - lashT(k) * 0.6]), (t) => LW * 0.4 * Math.sin(Math.PI * t), 0.5, "palette(skinShade)");
      return `<path d="${poly([...top, ...bot.reverse()])}" fill="#fff"/><path d="${poly([...top, ...sh.reverse()])}" fill="#dcd6e6"/>` + lower + crease;
    });
  /**
   * The upper lash line along a lid (`lid(sN)`, face y): thin at the inner corner, thickest over the
   * outer half, then past the outer corner in a wing turning down that tapers to a point.
   */
  const lashLine = (x: number, k: number, lid: (sN: number) => number, T: number, wing = true) => {
    const end = wing ? 1.24 : 1;
    const S = sweep(-1, end, 22);
    const yc = lid(1);
    const q = S.map((sN): [number, number] => [across(x, k, sN), sN <= 1 ? lid(sN) : yc + ((sN - 1) / 0.24) * ry * k * 0.24]);
    const th = (t: number) => {
      const sN = -1 + t * (end + 1);
      if (sN <= 0.5) return T * (0.28 + 0.72 * Math.pow((sN + 1) / 1.5, 1.3));
      if (sN <= 0.95 || !wing) return wing ? T : T * Math.max(0.15, 1 - (sN - 0.5) * 1.6);
      return T * Math.pow(Math.max(0, 1 - (sN - 0.95) / (end - 0.95)), 0.7);
    };
    return taper(q, th, 0.72);
  };
  /** The upper arc of a round eye (adventure, film): even over the middle, thinning at both corners; `from`/`to` its ends (`sN`). */
  const arcLine = (x: number, k: number, lid: (sN: number) => number, T: number, from = -1, to = 1) =>
    taper(sweep(from, to, 20).map((sN): [number, number] => [across(x, k, sN), lid(Math.max(-1, Math.min(1, sN))) + (Math.abs(sN) > 1 ? (Math.abs(sN) - 1) * ry * k * 0.8 : 0)]), (t) => T * (0.35 + 0.65 * Math.pow(Math.sin(Math.PI * t), 0.6)), 0.7);
  const aLash = (k: number) =>
    each((x) => {
      const T = lashT(k), o = Math.sign(x || 1);
      if (adv || film) {
        // (A woman's flick: one short pointed lash off the outer end, out and up.)
        const flick = () => {
          const a = P(across(x, k, 0.62), aTop(k, 0.62) - T * 0.3), b = P(across(x, k, 0.92), aTop(k, 0.92) - T * 0.3), c = P(x + o * rx * k * (adv ? 1.32 : 1.45), ey - ry * k * (adv ? 0.92 : 0.95));
          return `<path d="${poly([a, c, b])}" fill="palette(ink)"/>`;
        };
        // Film: a lid line on girls and adults only, a little past the outer corner.
        if (film) return lidLine ? arcLine(x, k, (sN) => aTop(k, sN), T, -0.85, 1.12) + (look.female ? flick() : "") : "";
        return arcLine(x, k, (sN) => aTop(k, sN), T, -1.02, 1.14) + (look.female ? flick() : "");
      }
      // (A woman's two lash flicks off the outer end, pointing out and up.)
      const flick = (s0: number, tx: number, ty: number) => {
        const a = P(across(x, k, s0 - 0.1), aTop(k, s0 - 0.1) - T * 0.5), b = P(across(x, k, s0 + 0.08), aTop(k, s0 + 0.08) - T * 0.5), c = P(x + o * rx * k * tx, ey + ry * k * ty);
        return `<path d="${poly([a, c, b])}" fill="palette(ink)"/>`;
      };
      return lashLine(x, k, (sN) => aTop(k, sN), T) + (male ? "" : flick(0.74, 1.04, -0.98) + flick(0.93, 1.27, -0.56));
    });
  // An ellipse of the face as a polygon; `cut` keeps the part between two heights (a band), `inEye`
  // keeps it inside the eye (the lids hide the rest).
  const oval = (cx: number, cy: number, ax: number, ay: number, lift = 0, n = 22, cut?: [number, number], inEye?: { x: number; k: number }) => {
    const q: P2[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const xx = cx + Math.cos(a) * ax;
      let yy = cy + Math.sin(a) * ay;
      if (cut) yy = Math.max(cut[0], Math.min(cut[1], yy));
      if (inEye) {
        const sN = Math.max(-1, Math.min(1, (xx - inEye.x) * Math.sign(inEye.x || 1) / (rx * inEye.k)));
        yy = Math.max(aTop(inEye.k, sN) + ry * 0.04, Math.min(aBot(inEye.k, sN) - ry * 0.1, yy));
      }
      q.push(P(xx, yy, lift));
    }
    return q;
  };
  const shineAt = (cx: number, cy: number, ax: number, ay: number, lift: number) => `<path d="${poly(oval(cx, cy, ax, ay, lift, 14))}" fill="#fff"/>`;
  const star = (cx: number, cy: number, k: number, lift: number) => {
    const q: P2[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? k * 0.32 : k;
      q.push(P(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, lift));
    }
    return `<path d="${poly(q)}" fill="#fff"/>`;
  };
  // The iris: a vertical oval half the eye's width and as tall as the eye, laid in the eye (the lid
  // hides its top, its bottom on the lower lid): its colour with a thin darker rim, the lid's shadow
  // across the top, a lighter bottom, the pupil, then the shines (the big one up on the light's side,
  // the small one low across from it — the same side in both eyes).
  const aIris = (k = 1, stars = false) =>
    each((x) => {
      if (adv) {
        // A small solid black pupil, a third of the eye, a little below the middle; one tiny glint
        // (stars and a bigger pupil for the shine variants).
        // (Set a little up and towards the nose: a determined look, not a startled stare.)
        const pr = Math.min(rx, ry) * k * (stars ? 0.5 : 0.32), cx = x - Math.sign(x || 1) * rx * k * 0.12, cy = ey - ry * k * 0.04, L = u * 0.01, eye = { x, k };
        return `<path d="${poly(oval(cx, cy, pr, pr * 1.08, L, 20, undefined, eye))}" fill="palette(ink)"/>` +
          (stars ? star(cx - pr * 0.25, cy - pr * 0.3, pr * 0.75, L * 2) + star(cx + pr * 0.4, cy + pr * 0.42, pr * 0.38, L * 2) : shineAt(cx - pr * 0.38, cy - pr * 0.4, pr * 0.24, pr * 0.24, L * 2));
      }
      if (film) {
        // The dark oval: nearly the whole eye of a lidded eye (white only at its sides), the whole
        // eye otherwise; one white glint up on the light's side (stars for the shine variants).
        const ax = rx * k * (lidLine ? 0.8 : 1), ay = ry * k * (lidLine ? 0.94 : 1), cx = x, cy = ey + ry * k * (lidLine ? 0.06 : 0), L = u * 0.01;
        const eye = lidLine ? { x, k } : undefined;
        return `<path d="${poly(oval(cx, cy, ax, ay, L, 22, undefined, eye))}" fill="palette(irisDeep)"/>` +
          (stars ? star(cx - ax * 0.2, cy - ay * 0.3, ax * 0.75, L * 2) + star(cx + ax * 0.4, cy + ay * 0.42, ax * 0.38, L * 2) : shineAt(cx - ax * 0.32, cy - ay * 0.38, ax * 0.3, ay * 0.22, L * 2));
      }
      const ax = rx * (male ? 0.54 : 0.62) * k, ay = ry * k * (male ? 1 : 1.04), L = u * 0.01;
      const cx = x - Math.sign(x || 1) * rx * k * 0.03, cy = aBot(k, 0) - ay * 0.95;
      const eye = { x, k };
      return `<path d="${poly(oval(cx, cy, ax, ay, L, 26, undefined, eye))}" fill="palette(iris)" stroke="palette(irisDeep)" stroke-width="${r(LW * 0.45)}" stroke-linejoin="round"/>` +
        `<path d="${poly(oval(cx, cy, ax * 0.96, ay * 0.98, L, 26, [cy - ay * 2, cy - ay * 0.12], eye))}" fill="palette(irisDark)"/>` +
        `<path d="${poly(oval(cx, cy + ay * 0.42, ax * 0.78, ay * 0.46, L, 18, [cy + ay * 0.3, cy + ay], eye))}" fill="palette(irisLight)"/>` +
        `<path d="${poly(oval(cx, cy + ay * 0.02, ax * (male ? 0.4 : 0.44), ay * (male ? 0.4 : 0.44), L, 18, undefined, eye))}" fill="palette(irisDeep)"/>` +
        (stars
          ? star(cx - ax * 0.25, cy - ay * 0.28, ax * 0.85, L * 2) + star(cx + ax * 0.4, cy + ay * 0.42, ax * 0.42, L * 2)
          : shineAt(cx - ax * 0.38, cy - ay * 0.36, ax * 0.36, ay * 0.26, L * 2) + shineAt(cx + ax * 0.42, cy + ay * 0.44, ax * 0.18, ax * 0.18, L * 2));
    });
  // A lid lowered at one corner (TV): over the inner one for anger (`mad`), the outer one for sorrow
  // (`droop`) — skin down to it, the lash line on it.
  const aSlant = (inner: number, outer: number) => each((x) => {
    const at = (sN: number) => { const c = Math.max(-1, Math.min(1, sN)); return aTop(1, c) + (aBot(1, c) - aTop(1, c)) * (inner + ((outer - inner) * (c + 1)) / 2); };
    const S = sweep(-1.04, 1.04, 16), clear = (c: number) => P(across(x, 1, c), aTop(1, Math.max(-1, Math.min(1, c))) - LW * 0.7);
    return `<path d="${poly([...S.map(clear), ...S.map((sN) => P(across(x, 1, sN), at(sN))).reverse()])}" fill="palette(skin)"/>` + lashLine(x, 1, at, lashT(1) * 0.95);
  });
  // Half-closed (`half`): skin over the top of the eye down to the lowered lid, its lash line there.
  const aLids = () => each((x) => {
    const S = sweep(-1.15, 1.5, 16);
    const lid = (sN: number) => aTop(1, sN) + (aBot(1, sN) - aTop(1, sN)) * 0.42;
    const up = S.map((sN) => P(across(x, 1, sN), ey - ry * 2.1));
    const down = S.map((sN) => { const c = Math.max(-1, Math.min(1, sN)); return P(across(x, 1, sN), c === sN ? lid(c) : sN > 1 ? lid(1) + (sN - 1) * ry * 0.9 : lid(-1)); });
    // (Adventure, film: the lid's line an even arc, no wing — on every film eye, so it reads half closed.)
    return `<path d="${poly([...up, ...down.reverse()])}" fill="palette(skin)"/>` + (adv || film ? arcLine(x, 1, lid, lashT(1) * (film ? 0.8 : 1), -1.02, 1.04) : lashLine(x, 1, lid, lashT(1) * 0.9));
  });
  // Closed: the lid line come down and curving down; happy: an upward arc (both tapered).
  // (Adventure, film: even arcs, no wing.)
  const aClosed = () => each((x) => (adv || film ? arcLine(x, 1, (sN) => ey + ry * 0.1 + ry * 0.28 * (1 - sN * sN), lashT(1) * (film ? 0.8 : 1)) : lashLine(x, 1, (sN) => ey + ry * 0.12 + ry * 0.3 * (1 - sN * sN) - ry * 0.1 * sN, lashT(1) * 0.8)));
  const aHappy = () => each((x) => (adv || film ? arcLine(x, 1, (sN) => ey + ry * 0.4 - ry * 0.6 * (1 - sN * sN), lashT(1) * (film ? 0.85 : 1)) : lashLine(x, 1, (sN) => ey + ry * 0.45 - ry * 0.65 * (1 - sN * sN), lashT(1) * 0.8, false)));
  // ---- Eyes every style draws for the anime emotions.
  // Dot eyes (a blank stare): a small solid oval in the middle of each eye.
  const dots = () => each((x) => anime ? `<path d="${poly(oval(x, ey + ry * 0.1, ry * 0.26, ry * 0.36, 0, 12))}" fill="palette(ink)"/>` : `<path d="${poly(oval(x, ey + ry * 0.05, Math.min(rx, ry) * 0.2, Math.min(rx, ry) * 0.28, 0, 12))}" fill="palette(ink)"/>`);
  // `><`: a chevron on each eye pointing at the nose.
  const squeeze = () => each((x) => {
    const o = Math.sign(x || 1);
    const a = P(x + o * rx * 0.75, ey - ry * 0.55), b = P(x - o * rx * 0.6, ey + ry * 0.05), c = P(x + o * rx * 0.75, ey + ry * 0.6);
    // (Anime: a tapered stroke as heavy as the lash line.)
    if (anime) {
      const q = sweep(0, 1, 12).map((t): [number, number] => [x - o * rx * 0.6 + o * rx * 1.35 * Math.abs(1 - 2 * t), ey - ry * 0.75 + ry * 1.6 * t]);
      return taper(q, (t) => lashT(1) * (0.35 + 0.65 * Math.sin(Math.PI * t)), 0.5);
    }
    return `<path d="M${r(a[0])} ${r(a[1])} L${r(b[0])} ${r(b[1])} L${r(c[0])} ${r(c[1])}" fill="none" ${st(anime ? 4.4 : 3.8)}/>`;
  });
  // Dizzy spirals on white eyes.
  const spiral = () => each((x) => {
    const R = (anime ? ry * 1.3 : Math.min(rx, ry) * 0.9), q: P2[] = [], turns = anime ? 1.7 : 2.6;
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, a = t * Math.PI * 2 * turns, rr = R * (0.08 + 0.92 * t);
      q.push(P(x + Math.cos(a) * rr * (x > 0 ? -1 : 1), ey + Math.sin(a) * rr * 1.05));
    }
    return `<path d="${poly(oval(x, ey, R * 1.08, R * 1.14))}" fill="#fff" ${st(2.2)}/><path d="${curve(q)}" fill="none" ${anime ? `stroke="palette(ink)" stroke-width="${r(LW * 0.8)}" stroke-linecap="round"` : st(2.6)}/>`;
  });
  const sparkleRound = each((x) => {
    const k = pupilR * 1.7, cy = ey + ry * 0.08;
    return star(x - k * 0.3, cy - k * 0.35, k * 0.55, 0) + star(x + k * 0.38, cy + k * 0.4, k * 0.28, 0);
  });
  // The eye drawings (both eyes, or `only` one of them).
  const eyeArt = () => ({
    eyeVariants: (anime
      ? {
          open: aWhite(1), wide: aWhite(1.12), half: aWhite(1), teary: aWhite(1.04),
          ...(adv || film ? {} : { mad: aWhite(1), droop: aWhite(1) }),
          closed: aClosed(), happy: aHappy(), dead: dead(),
          shine: aWhite(1.06) + aIris(1.06, true) + aLash(1.06), sparkle: aWhite(1.06) + aIris(1.06, true) + aLash(1.06),
          dot: dots(), squeeze: squeeze(), spiral: spiral(),
        }
      : {
          open: white(1), wide: white(1.24), half: white(1), teary: white(1.06), mad: white(1), droop: white(1),
          closed: arc(0.1, 0.22), happy: arc(0.2, -0.42), dead: dead(),
          shine: white(1.16) + pupil(1.6),
          sparkle: white(1.16) + pupil(1.7) + sparkleRound,
          dot: dots(), squeeze: squeeze(), spiral: spiral(),
        }) as Record<string, string>,
    // Anime: the lash line over the iris, one drawing per variant that shows the iris.
    lashVariants: (anime ? { open: aLash(1), wide: aLash(1.12), half: aLash(1), teary: aLash(1.04), ...(adv || film ? {} : { mad: aSlant(0.4, 0.04), droop: aSlant(0.02, 0.36) }) } : { mad: slant(-0.02, -0.72), droop: slant(-0.72, -0.06) }) as Record<string, string>,
    // (Startled eyes: small pupils in a lot of white.)
    pupilVariants: (anime ? {} : { wide: pupil(m.style.eyes === "round" || m.style.eyes === "wide" ? 0.8 : 0.58) }) as Record<string, string>,
    pupils: anime ? aIris() : pupil(),
    lids: anime ? aLids() : lidsRound,
  });
  const { eyeVariants, lashVariants, pupilVariants, pupils, lids } = eyeArt();
  // Anime eyes also eye by eye, each with its middle as drawn (the bone it is drawn on: the chibi
  // switch grows each eye about its own middle); an eye left out of this angle is `undefined`.
  const eyeSides = anime
    ? eyes.map((x, i) => {
        if (!vis[i]) return undefined;
        only = i;
        const art = eyeArt();
        only = -1;
        return { ...art, at: se.point(x, ey) };
      })
    : undefined;

  // ---- Face details (every style), shown by the face-detail switches (`blush`, `tears`, `sweat`,
  // `vein`): blush hatching on the cheeks, tears welling up and streaming, a sweat drop, an anger vein.
  const fxs: Record<string, string> = {};
  {
    const sv = (x: number, yy: number) => s.visible(x, yy, 0.15);
    const Ps = (x: number, yy: number, lift = 0) => s.point(x, yy, lift);
    let blush = "";
    for (const sx of [-1, 1]) {
      const cx = sx * (ex + rx * 0.15), cy = ey + ry * (anime ? 1.05 : 1.2) + u * 0.08;
      if (!s.visible(cx, cy, anime ? 0.4 : 0.15)) continue;
      const q: P2[] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        q.push(Ps(cx + Math.cos(a) * u * 0.2, cy + Math.sin(a) * u * 0.075, u * 0.01));
      }
      blush += `<path d="${poly(q)}" fill="palette(flush)" opacity="0.55"/>`;
      for (const i of [-1, 0, 1]) {
        const a = Ps(cx + i * u * 0.1 + u * 0.035, cy - u * 0.05, u * 0.015), b = Ps(cx + i * u * 0.1 - u * 0.035, cy + u * 0.05, u * 0.015);
        blush += `<path d="M${r(a[0])} ${r(a[1])} L${r(b[0])} ${r(b[1])}" stroke="palette(${anime ? "flushMark" : "flushLine"})" stroke-width="${lw(1.8)}" stroke-linecap="round"/>`;
      }
    }
    fxs.blush_on = blush;
    // Welled-up tears: water over the bottom of each eye, its top edge wobbling, a glint along it,
    // and a drop gathering at the outer corner.
    fxs.tears_well = each((x) => {
      const o = Math.sign(x || 1), k = anime ? 1.04 : 1.06, N = 12, q: P2[] = [], lo: P2[] = [];
      for (let i = 0; i <= N; i++) {
        const sN = -0.92 + (1.84 * i) / N, xx = across(x, k, sN);
        const bot = anime ? aBot(k, sN) : ey + ry * k * Math.sqrt(Math.max(0, 1 - sN * sN));
        q.push(P(xx, Math.min(bot, ey + ry * 0.22 + Math.sin(i * 1.7) * ry * 0.06), u * 0.02));
        lo.push(P(xx, bot - ry * 0.03, u * 0.02));
      }
      const g0 = P(x - o * rx * 0.4, ey + ry * 0.3, u * 0.03), g1 = P(x + o * rx * 0.2, ey + ry * 0.26, u * 0.03);
      const d = P(x + o * rx * 0.9, ey + ry * 0.62, u * 0.03);
      return `<path d="${poly([...q, ...lo.reverse()])}" fill="#bfe6ff" fill-opacity="0.7" stroke="#5aa7d8" stroke-width="${lw(1.4)}" stroke-linejoin="round"/>` +
        `<path d="M${r(g0[0])} ${r(g0[1])} L${r(g1[0])} ${r(g1[1])}" stroke="#fff" stroke-width="${lw(2.4)}" stroke-linecap="round"/>` +
        `<circle cx="${r(d[0])}" cy="${r(d[1])}" r="${r(u * (anime ? 0.04 : 0.06))}" fill="#cdeeff" stroke="#5aa7d8" stroke-width="${lw(1.4)}"/>`;
    });
    // Streaming tears: a band from under each eye down the cheek.
    fxs.tears_stream = each((x) => {
      const o = Math.sign(x || 1), x0 = x + o * rx * 0.1, y0 = ey + ry * 0.85, last = Math.min(m.y.mouth + u * 0.35, y0 + u * 0.8);
      const L: P2[] = [], R: P2[] = [];
      // (Down a face that narrows to the chin they run in with it: past its edge there is no skin to run on.)
      const edge = (yy: number) => {
        for (let x = u * 1.2; x > 0; x -= u * 0.04) if ((surfaceZ(m.head, x, yy) ?? -1) > u * 0.12) return x;
        return 0;
      };
      // (They end where they have run in a third of the way: never the two of them into one at the chin.)
      let y1 = last;
      while (y1 > y0 + u * 0.3 && edge(y1) - u * 0.12 < Math.abs(x0) * 0.68) y1 -= u * 0.04;
      for (let i = 0; i <= 8; i++) {
        const t = i / 8, yy = y0 + (y1 - y0) * t, wob = Math.sin(t * 7) * u * 0.025, w = u * (0.05 + 0.03 * t);
        const cx = o * Math.min(Math.abs(x0 + wob), Math.max(0, edge(yy) - w - u * 0.04));
        L.push(P(cx - w, yy, u * 0.02));
        R.push(P(cx + w, yy, u * 0.02));
      }
      return `<path d="${poly([...L, ...R.reverse()])}" fill="#9fd8ff" fill-opacity="0.85" stroke="#4a9ad0" stroke-width="${lw(1.4)}" stroke-linejoin="round"/>`;
    });
    // A sweat drop at the temple on the side turned to the camera (or the middle of the brow).
    const sweatX = [u * 0.72, -u * 0.72, u * 0.35, -u * 0.35].find((x) => sv(x, m.y.brow - u * 0.05));
    if (sweatX !== undefined) {
      const c = Ps(sweatX, m.y.brow - u * 0.02, u * 0.12), h = u * 0.3, w = u * 0.12;
      const d = `M${r(c[0])} ${r(c[1] - h)} C${r(c[0] + w * 0.3)} ${r(c[1] - h * 0.55)} ${r(c[0] + w * 1.15)} ${r(c[1] - h * 0.05)} ${r(c[0] + w)} ${r(c[1] + w * 0.35)} C${r(c[0] + w * 0.8)} ${r(c[1] + w * 1.05)} ${r(c[0] - w * 0.8)} ${r(c[1] + w * 1.05)} ${r(c[0] - w)} ${r(c[1] + w * 0.35)} C${r(c[0] - w * 1.15)} ${r(c[1] - h * 0.05)} ${r(c[0] - w * 0.3)} ${r(c[1] - h * 0.55)} ${r(c[0])} ${r(c[1] - h)} Z`;
      fxs.sweat_on = `<path d="${d}" fill="#d6f1ff" stroke="#4a9ad0" stroke-width="${lw(1.8)}" stroke-linejoin="round"/><path d="M${r(c[0] - w * 0.45)} ${r(c[1] + w * 0.1)} Q${r(c[0] - w * 0.5)} ${r(c[1] - h * 0.25)} ${r(c[0] - w * 0.1)} ${r(c[1] - h * 0.5)}" fill="none" stroke="#fff" stroke-width="${lw(2.2)}" stroke-linecap="round"/>`;
    } else fxs.sweat_on = "";
    // The anger vein: four arcs bulging out of a cross, high on the forehead on the near side.
    const veinX = [u * 0.5, -u * 0.5, u * 0.2, -u * 0.2].find((x) => sv(x, m.y.head - u * 0.45));
    if (veinX !== undefined) {
      const c = Ps(veinX, m.y.head - u * 0.42, u * 0.14), k = u * 0.15;
      const arcs = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => {
        const p0: P2 = [c[0] + a * k * 0.22, c[1] + b * k], p1: P2 = [c[0] + a * k, c[1] + b * k * 0.22], q: P2 = [c[0] + a * k * 0.35, c[1] + b * k * 0.35];
        return `M${r(p0[0])} ${r(p0[1])} Q${r(q[0])} ${r(q[1])} ${r(p1[0])} ${r(p1[1])}`;
      });
      fxs.vein_on = `<path d="${arcs.join(" ")}" fill="none" stroke="#d8283a" stroke-width="${lw(3.4)}" stroke-linecap="round"/>`;
    } else fxs.vein_on = "";
  }

  // Brows (one morph path: two strokes).
  const by = m.y.brow;
  // (Round eyes: thin brows of one width, like a stroke of the outline's pen.)
  const roundEyes = m.style.eyes === "round";
  // (Anime: thin tapering strokes, a little thicker on a man, a lower arch.)
  // (Adventure: thick, short, angular wedges, blunt at the outer end, a little lower at the inner
  // end; film: thin short arcs.)
  const thick = adv ? u * (look.female ? 0.075 : 0.1) : film ? u * (look.female ? 0.048 : 0.056) : anime ? u * (look.female ? 0.045 : 0.065) : roundEyes ? u * 0.05 : u * 0.085;
  const tip = adv ? 0.5 : film ? 0.55 : anime ? 0.3 : roundEyes ? 0.7 : 0.25;
  const arch = adv ? u * 0.012 : film ? u * 0.035 : anime ? u * (look.female ? 0.06 : 0.035) : u * 0.08;
  const [bIn, bOut] = adv ? [0.85, 1.05] : film ? [1.5, 1.6] : [0.95, 1.1];
  const [i0, o0] = adv ? [u * 0.035, -u * 0.02] : [0, 0];
  // (TV: a stroke of the pen, thin at both ends and thickest inside its middle.)
  const tv = anime && !adv && !film, root = tv ? 0.5 : 1, belly = tv ? 1.5 : 0.75;
  const brow = (dys: number | [number, number], inners: number | [number, number], outers: number | [number, number]) =>
    eyes
      .map((x, i) => {
        const of = (v: number | [number, number]) => (typeof v === "number" ? v : v[i]);
        const dy = of(dys), inner = of(inners) + i0, outer = of(outers) + o0;
        // The brow of an eye turned away is collapsed onto the other one (same path commands).
        const shown = vis[i] || !vis[1 - i];
        const xx = shown ? x : eyes[1 - i];
        const o = Math.sign(xx);
        // A filled, tapered stroke: thick at the inner end, thin at the outer one.
        const a = se.point(xx - o * rx * bIn, by + dy + inner), c = se.point(xx, by + dy - arch), e = se.point(xx + o * rx * bOut, by + dy + outer + u * 0.02);
        const a2 = se.point(xx - o * rx * bIn, by + dy + inner + thick * root), c2 = se.point(xx - o * rx * (tv ? 0.25 : 0), by + dy - arch + thick * belly), e2 = se.point(xx + o * rx * bOut, by + dy + outer + u * 0.02 + thick * tip);
        const q = shown ? [a, c, e, e2, c2, a2] : [a, a, a, a, a, a];
        return `M${r(q[0][0])} ${r(q[0][1])} Q${r(q[1][0])} ${r(q[1][1])} ${r(q[2][0])} ${r(q[2][1])} L${r(q[3][0])} ${r(q[3][1])} Q${r(q[4][0])} ${r(q[4][1])} ${r(q[5][0])} ${r(q[5][1])} Z`;
      })
      .join(" ");
  const k = u * (adv ? 0.11 : film ? 0.06 : anime ? 0.11 : 0.1);
  // (Adventure brows are very mobile: anger dives them into the nose.)
  const brows = { base: brow(0, 0, 0), shapes: { up: anime ? brow(-k * (tv ? 0.95 : 1.2), 0, 0) : brow(-k * 1.6, 0, 0),
    sad: tv ? brow(0, -k * 0.95, k * 0.85) : anime ? brow(-k * 0.4, -k * 0.9, k * 0.6) : brow(-k * 0.3, -k * 1.5, k * 0.9),
    cross: adv ? brow(k * 0.3, k * 1.5, -k * 0.7) : tv ? brow(k * 0.55, k * 1.15, -k * 0.85) : anime ? brow(k * 0.4, k * 1.1, -k * 0.5) : brow(k * 0.5, k * 1.6, -k * 0.9),
    // (One brow up, the other down: a TV-cartoon face doubts with both.)
    smug: anime ? brow(-k * 0.3, k * 0.5, -k * 0.4) : brow([k * 0.35, -k * 1.5], [k * 0.6, 0], [-k * 0.1, 0]) } };

  // Mouth.
  // Each corner stays on the part of the face turned to the camera (turned away, a mouth seen from
  // the side is short: its far corner goes round the face, out of sight).
  const corner = (side: number, my: number, k: number) => {
    let x = side * m.mouthW * k;
    for (let i = 0; i < 20 && !se.visible(x, my, m.mouthMargin); i++) x *= 0.88;
    return se.point(x, my);
  };
  // The rules: every mouth shape (expressions and the visemes of speech) stays on the face, inside its
  // outline, and never touches the nose — from every angle. The nose as drawn here (where the face's
  // surface is the nose's) with a gap around it; the face where a ray goes well into the head.
  const ng = gridFor([{ x: [-u * 1.2, u * 1.2], y: [m.y.nose - u * 0.4, m.y.mouth + u * 0.7], z: [-u * 1.2, u * 1.6] }], vw, u / 40);
  const hc = cast(m.head, ng, vw);
  const noseCells: P2[] = [];
  if (m.nose)
    for (let j = 0; j < ng.h; j++)
      for (let i = 0; i < ng.w; i++) {
        const c = j * ng.w + i;
        if (hc.val[c] < 0 && !Number.isNaN(hc.hit[c * 3]) && m.nose(hc.hit[c * 3], hc.hit[c * 3 + 1], hc.hit[c * 3 + 2]) < u * 0.015) noseCells.push([ng.x0 + i * ng.step, ng.y0 + j * ng.step]);
      }
  // A visible gap between the nose and the upper lip.
  const gap = anime ? u * 0.04 + 1.5 : u * 0.08 + 2;
  // Near profile the mouth is on the face's edge: the lips may stand a little out of it.
  const edge = theta > 1.1 ? u * 0.1 : 0;
  const onFace = (p: P2) => {
    const i = Math.round((p[0] - ng.x0) / ng.step), j = Math.round((p[1] - ng.y0) / ng.step);
    return i >= 0 && j >= 0 && i < ng.w && j < ng.h && hc.val[j * ng.w + i] < edge;
  };
  let my = m.y.mouth, kL = 1, kR = 1, lift = Math.max(0.6, Math.min(1, m.mouthW / (u * 0.3)));
  // (A TV-cartoon face turned towards a profile: how much the far corner — under the nose — still
  // lifts in a smile; the near one on the cheek keeps it, so a smile reads from the side.)
  let farLift = 1;
  let mid = se.point(0, my)[0];
  const check = (shapes: { base: string; shapes: Record<string, string> }) => {
    // Every shape, and every expression with every viseme on top (smiling while talking: the
    // morphs add up).
    const base = pathPoints(parsePath(shapes.base));
    const of = (k: string) => pathPoints(parsePath(shapes.shapes[k]));
    // (A register's big grin and its shout — adventure, film — are held, not talked through: no
    // visemes over them.)
    const exprs = ["smile", "grin", "frown"].filter((k) => shapes.shapes[k]), visemes = Object.keys(shapes.shapes).filter((k) => !exprs.includes(k) && k !== "shout");
    const talked = table ? exprs.filter((k) => k !== "grin") : exprs;
    const combos = talked.flatMap((e) => visemes.map((v) => {
      const E = of(e), V = of(v);
      return base.map((b, i): [number, number] => [b[0] + (E[i][0] - b[0]) + (V[i][0] - b[0]), b[1] + (E[i][1] - b[1]) + (V[i][1] - b[1])]);
    }));
    // (A cup's control points stand well off its curves — under the corners, a third deeper than
    // the lower edge: an anime mouth is held to the rule where it is drawn, along its curves.)
    const drawn = (q: [number, number][]) => {
      if (!anime) return q;
      const out: [number, number][] = [];
      for (let i = 0; i + 3 < q.length; i += 3)
        for (let k = 0; k <= 6; k++) {
          const t = k / 6, mt = 1 - t, w = [mt ** 3, 3 * mt * mt * t, 3 * mt * t * t, t ** 3];
          out.push([0, 1].map((c) => w.reduce((sum, wk, j) => sum + wk * q[i + j][c], 0)) as [number, number]);
        }
      return out;
    };
    const pts = [shapes.base, ...Object.values(shapes.shapes)].flatMap((d) => drawn(pathPoints(parsePath(d)) as [number, number][])).concat(combos.flatMap(drawn));
    const v = { noseL: 0, noseR: 0, sideL: 0, sideR: 0, below: 0 };
    for (const p of pts) {
      if (noseCells.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap)) p[0] < mid ? v.noseL++ : v.noseR++;
      if (!onFace(p)) {
        if (p[1] > se.point(0, my)[1] + u * 0.12) v.below++;
        else p[0] < mid ? v.sideL++ : v.sideR++;
      }
    }
    return v;
  };
  const open0 = Math.min((u / 50) * 1.0, m.chinRoom / 27);
  let open = open0;
  // (A register's own mouth shapes: adventure's wide grin, film's open laugh.)
  const table = registerMouths(m.style, theta);
  // Anime mouths are cups (a flat top lip over a round lower edge), not pointed lenses; adventure's
  // crescent grin keeps its shape (its teeth are fitted to it).
  const cup = anime ? { shape: "cup" as const, ...(adv ? { lens: ["grin"] } : {}) } : {};
  // An anime face turned well away keeps a mouth wide enough to read: where the far corner goes
  // round the face the near one moves out over the cheek (the anime convention: a mouth seen from
  // the side is drawn on the cheek, never a dot on the face's edge).
  // (The far corner is the one nearer the middle of the mouth as drawn; it may come in to the
  // middle and past it, the whole mouth on the near cheek — a cup's side goes straight down from
  // its corner, where the face's outline turns in to the chin.)
  // (A TV-cartoon face turned towards a profile does the same, to `CARTOON_MOUTH_TURNED` of its
  // width: the classic three-quarter mouth on the near cheek, its far end at the front of the face.)
  const turned = theta >= 0.35 && theta <= 2.8;
  const farSide = !turned ? 0 : se.point(0, m.y.mouth)[0] - corner(-1, m.y.mouth, 1)[0] < corner(1, m.y.mouth, 1)[0] - se.point(0, m.y.mouth)[0] ? -1 : 1;
  const least = (side: number, off: number) => (farSide === side && off ? -0.8 : table ? 0.4 : 0.5);
  const less = (side: number, k: number) => (farSide === side && k <= (table ? 0.4 : 0.5) ? k - 0.08 : k * 0.92);
  const corners = (): [P2, P2] => {
    const L = corner(-1, my, kL), R = corner(1, my, kR);
    if (!turned) return [L, R];
    // (Shortening the near corner — a rule broken on its side — gives up at most a quarter of it.)
    const want = anime ? m.mouthW * 2 * Math.max(0.75, Math.min(1, farSide < 0 ? kR : kL)) * ANIME_MOUTH_TURNED : m.mouthW * 2 * CARTOON_MOUTH_TURNED;
    if (R[0] - L[0] >= want) return [L, R];
    const side = -farSide, k = side < 0 ? kL : kR;
    let x = side * Math.max(0.2, k) * m.mouthW, near = side < 0 ? L : R;
    for (let i = 0; i < 40 && Math.abs(x) < m.mouthW * 3; i++) {
      // (Out past the part of the cheek still turned away, then as far as the face looks at the camera.)
      const nx = x * 1.05, seen = se.visible(nx, my, m.mouthMargin);
      if (!seen && se.visible(x, my, m.mouthMargin)) break;
      x = nx;
      if (!seen) continue;
      near = se.point(x, my);
      if (Math.abs(near[0] - (side < 0 ? R : L)[0]) >= want) break;
    }
    return side < 0 ? [near, R] : [L, near];
  };
  const build = () => {
    const lifts: [number, number] | undefined = farLift < 1 ? (farSide < 0 ? [farLift, 1] : [1, farLift]) : undefined;
    const style = { symmetric: theta < 0.35 || theta > 2.8, lift, ...(lifts ? { lifts } : {}), visemes: m.style.visemes, ...(table ? { table } : {}), ...cup };
    mid = se.point(0, my)[0];
    const [L, R] = corners();
    return { L, R, style, shapes: mouthShapes(L as P, R as P, open, style) };
  };
  let made = build(), clear = false;
  // Fix what breaks, cheapest change first: shorten the corner that touches (the nose's side or the
  // face's edge), flatten the smile, open less, then lower the mouth (never into the chin).
  for (let i = 0; i < (turned ? 100 : 60); i++) {
    const v = check(made.shapes);
    if (!v.noseL && !v.noseR && !v.sideL && !v.sideR && !v.below) { clear = true; break; }
    // Facing the camera the nose is above the middle of the mouth: shortening the corners does not
    // clear it — flatten the smile and lower the mouth first.
    const frontal = theta < 0.35 || theta > 2.8;
    if (frontal && (v.noseL || v.noseR) && lift > 0.3) lift *= 0.85;
    else if (frontal && (v.noseL || v.noseR) && my - m.y.mouth < m.chinRoom * 0.4) {
      my += u * 0.015;
      open = Math.min(open, (m.chinRoom - (my - m.y.mouth)) / 27);
    } else if (!anime && turned && (farSide > 0 ? v.noseR : v.noseL) && farLift > 0.1) farLift *= 0.75;
    else if ((v.noseR || v.sideR) && v.noseR + v.sideR >= v.noseL + v.sideL && kR > least(1, v.sideR)) kR = less(1, kR);
    else if ((v.noseL || v.sideL) && kL > least(-1, v.sideL)) kL = less(-1, kL);
    else if ((v.noseL || v.noseR) && lift > 0.3) lift *= 0.85;
    // (A register — its big mouths held to the rule — may close the talking mouth a little more.)
    else if (v.below && open > open0 * (table ? 0.32 : 0.45)) open *= 0.9;
    else if ((v.noseL || v.noseR) && my - m.y.mouth < m.chinRoom * 0.4) {
      my += u * 0.015;
      open = Math.min(open, (m.chinRoom - (my - m.y.mouth)) / 27);
    } else if (v.below && my > m.y.mouth - u * 0.06) my -= u * 0.01;
    // (An anime mouth moved out over the cheek: where the jaw's outline rises under it, less far.)
    else if (v.below && farSide > 0 && kL > 0.5) kL *= 0.92;
    else if (v.below && farSide < 0 && kR > 0.5) kR *= 0.92;
    // (Still off the face at its side — the lower edge by the far corner, where the chin's outline
    // turns in under it: the whole mouth moves to the near cheek, then opens less.)
    else if (turned && (v.sideL || v.sideR) && (farSide < 0 ? kL : kR) > -0.8) farSide < 0 ? (kL -= 0.08) : (kR -= 0.08);
    else if (turned && (v.sideL || v.sideR) && open > open0 * 0.3) open *= 0.9;
    else break;
    made = build();
  }
  const { L, R, style } = made;
  const mouth = made.shapes;
  const inside = mouthInside(L as P, R as P, open, style);
  // Turned towards a profile, a TV-cartoon mouth talks big enough to read: its visemes open to at
  // least `PROFILE_TALK` of the head (the widest, D), down past the chin's outline if they must —
  // the jaw drops, as a drawn profile's does — never up into the nose. The rest mouth and the
  // expressions keep the rules above.
  if (!anime && turned && theta <= 1.65) {
    const visemes = Object.keys(mouth.shapes).filter((k) => !["smile", "grin", "frown", "shout"].includes(k));
    const hD = (o: number) => drawnHeight(mouthShapes(L as P, R as P, o, style).shapes.D);
    const slope = (hD(open * 2) - hD(open)) / open;
    let talk = slope > 0 ? Math.max(open, open + (PROFILE_TALK * 2 * u - hD(open)) / slope) : open;
    const nosed = (o: number) => {
      const s = mouthShapes(L as P, R as P, o, style).shapes as Record<string, string>;
      return visemes.some((k) => pathPoints(parsePath(s[k])).some((p) => noseCells.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap)));
    };
    for (let i = 0; i < 30 && talk > open && nosed(talk); i++) talk = Math.max(open, talk * 0.94);
    if (talk > open) {
      const said = mouthShapes(L as P, R as P, talk, style).shapes as Record<string, string>;
      const saidIn = mouthInside(L as P, R as P, talk, style);
      for (const k of visemes) {
        (mouth.shapes as Record<string, string>)[k] = said[k];
        (inside.teeth.shapes as Record<string, string>)[k] = (saidIn.teeth.shapes as Record<string, string>)[k];
        (inside.tongue.shapes as Record<string, string>)[k] = (saidIn.tongue.shapes as Record<string, string>)[k];
      }
    }
  }
  const gape = gapeView(m, vw, { mid: se.point(0, my), nose: se.point(0, m.y.nose)[1], mouth: mouth.base, teeth: inside.teeth.base, tongue: inside.tongue.base, corners: [L, R] as [P2, P2] }, (p) => noseCells.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap));
  (mouth.shapes as Record<string, string>).gape = gape.mouth;
  // The shocked mouth (the `gape` emotion's on a cartoon face: `SHOCK_MOUTH`).
  if (gape.shock) {
    (mouth.shapes as Record<string, string>).shock = gape.shock.mouth;
    (inside.teeth.shapes as Record<string, string>).shock = gape.shock.teeth;
    (inside.tongue.shapes as Record<string, string>).shock = gape.shock.tongue;
  }
  // (A register's teeth: adventure's grin all teeth with tooth lines, film's laugh none.)
  const regTeeth = registerTeeth(m.style, inside.teeth, L as P, R as P, open, style, gape.teeth);
  inside.teeth = regTeeth.teeth as typeof inside.teeth;
  inside.teeth.shapes.gape = regTeeth.gape;
  inside.tongue.shapes.gape = gape.tongue;
  // The mouths of the emotions (`EMOTION_MOUTHS`), held to the same rules; every shape of the teeth
  // takes the lines between clenched teeth along.
  if (!anime) {
    const own = emotionMouths({ mouth: mouth.base, teeth: inside.teeth.base, tongue: inside.tongue.base, corners: [L, R] as [P2, P2], y: se.point(0, my)[1], half: m.mouthW, u }, (p) =>
      onFace([p[0], p[1] + u * 0.05]) && onFace(p) && !noseCells.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap));
    for (const k of Object.keys(inside.teeth.shapes)) (inside.teeth.shapes as Record<string, string>)[k] += own.rest((inside.teeth.shapes as Record<string, string>)[k]);
    inside.teeth.base += own.rest(inside.teeth.base);
    Object.assign(mouth.shapes, own.mouth);
    Object.assign(inside.teeth.shapes, own.teeth);
    Object.assign(inside.tongue.shapes, own.tongue);
  }

  // Nostrils (the nose itself is a volume of the head).
  const ny = m.y.nose;
  let nose = "";
  // (Anime noses have no nostrils: the small tip alone.)
  // (Anime noses facing the camera, where the small tip has no outline of its own: one short tick
  // under it on the shadow side, and nothing else.)
  // (Adventure: one short ink stroke, a little longer; film: a tiny curve under the tip.)
  if (adv && theta < 0.2) {
    const a = s.point(u * 0.04, ny - u * 0.025, u * 0.02), b = s.point(u * 0.005, ny + u * 0.03, u * 0.02);
    nose += `<path d="M${r(a[0])} ${r(a[1])} L${r(b[0])} ${r(b[1])}" fill="none" stroke="palette(ink)" stroke-width="${r(WEIGHT.w * 0.7)}" stroke-linecap="round"/>`;
  } else if (film && theta < 0.3) {
    const a = s.point(-u * 0.03, ny + u * 0.035, u * 0.03), c = s.point(0, ny + u * 0.065, u * 0.03), b = s.point(u * 0.035, ny + u * 0.03, u * 0.03);
    nose += `<path d="M${r(a[0])} ${r(a[1])} Q${r(c[0])} ${r(c[1])} ${r(b[0])} ${r(b[1])}" fill="none" stroke="palette(skinLine)" stroke-width="${r(WEIGHT.w * 0.9)}" stroke-linecap="round"/>`;
  } else if (m.fineNose && theta < 1.2) {
    // The far edge of the ridge near its tip and the turn under it: next to nothing from the front, a
    // small hook as the face turns.
    const zt = surfaceZ(m.head, 0, ny) ?? u * 0.9, turn = Math.min(1, theta / 0.6);
    const at = (x: number, yy: number, back: number) => project([x * u, ny + yy * u, zt - back * u], vw);
    const a = at(0.02, -0.03 - 0.05 * turn, 0.04 * turn), b = at(0.02, 0, 0), c = at(-0.03 - 0.01 * turn, 0.04, 0.04);
    nose += `<path d="M${r(a[0])} ${r(a[1])} L${r(b[0])} ${r(b[1])} L${r(c[0])} ${r(c[1])}" fill="none" stroke="palette(${adv ? "ink" : "skinLine"})" stroke-width="${r(WEIGHT.w * (adv ? 0.7 : 0.8))}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (theta < 1.6 && !anime) {
    const w = look.nose === "wide" ? u * 0.11 : look.nose === "round" ? u * 0.09 : u * 0.065;
    for (const sx of [-1, 1]) {
      const x = sx * w, yy = ny + u * 0.07;
      if (!s.visible(x, yy)) continue;
      const c = s.point(x, yy, 0.5);
      nose += `<ellipse cx="${r(c[0])}" cy="${r(c[1])}" rx="${r(u * 0.035 * Math.max(0.45, Math.cos(theta)))}" ry="${r(u * 0.022)}" fill="palette(skinLine)" opacity="0.85"/>`;
    }
  }

  // Extras on the face.
  let extras = "";
  if (theta < 1.6 && m.style.blush && !look.flushed)
    // Soft rosy cheeks under the eyes, flattened by the turn of the face.
    for (const sx of [-1, 1]) {
      const x = sx * u * 0.5, yy = ey + ry + u * 0.14;
      if (!s.visible(x, yy, 0.3)) continue;
      const c = s.point(x, yy, 0.2), e = s.point(x + u * 0.16, yy, 0.2);
      const rx = Math.max(u * 0.05, Math.hypot(e[0] - c[0], e[1] - c[1]));
      extras += `<ellipse cx="${r(c[0])}" cy="${r(c[1])}" rx="${r(rx)}" ry="${r(u * 0.085)}" fill="palette(flush)" opacity="0.45"/>`;
    }
  if (theta < 1.6) {
    if (look.freckles)
      for (const sx of [-1, 1])
        for (const [dx, dy] of [[0, 0], [0.09, 0.05], [-0.07, 0.07], [0.02, 0.12]]) {
          const x = sx * u * (0.42 + dx), yy = ey + u * (0.32 + dy);
          if (!s.visible(x, yy)) continue;
          const p = s.point(x, yy);
          extras += `<circle cx="${r(p[0])}" cy="${r(p[1])}" r="${r(u * 0.025)}" fill="palette(skinDark)"/>`;
        }
    if (look.wrinkles)
      for (const sx of [-1, 1]) {
        if (!s.visible(sx * ex, ey + ry * 1.3)) continue;
        const a = s.point(sx * (ex - rx * 0.6), ey + ry * 1.25), c = s.point(sx * ex, ey + ry * 1.45), e = s.point(sx * (ex + rx * 0.6), ey + ry * 1.25);
        const f0 = s.point(sx * u * 0.28, ny + u * 0.02), f1 = s.point(sx * u * 0.44, m.y.mouth - u * 0.02);
        extras += `<path d="M${r(a[0])} ${r(a[1])} Q${r(c[0])} ${r(c[1])} ${r(e[0])} ${r(e[1])} M${r(f0[0])} ${r(f0[1])} L${r(f1[0])} ${r(f1[1])}" fill="none" ${st(2)}/>`;
      }
  }
  let over = "";
  if (theta < 1.6) {
    if (look.moustache) {
      const my = m.y.mouth;
      const shape: P2[] = [[-0.46, -0.02], [-0.38, -0.14], [-0.2, -0.22], [0, -0.24], [0.2, -0.22], [0.38, -0.14], [0.46, -0.02], [0.3, -0.08], [0.12, -0.08], [0, -0.1], [-0.12, -0.08], [-0.3, -0.08]];
      over += `<path d="M${pts(shape.map(([x, yy]) => se.point(x * u, my + yy * u, u * 0.05)))} Z" fill="palette(hairDark)" ${st(2.6)}/>`;
    }
    if (look.goatee) {
      const cy = m.y.mouth + u * 0.24;
      over += `<path d="M${pts(ring(0, cy, u * 0.14, u * 0.11, u * 0.03, 16))} Z" fill="palette(hairDark)" ${st(2.4)}/>`;
    }
    if (look.glasses) {
      // A frame in front of the face, made from the face as drawn: each lens round its eye, as wide
      // as the eye allows — never past the middle (a bridge between the lenses) nor round the side
      // of the face — the frame a little out of the face at the eyes' depth and curving back with
      // it, rigid (a turned face foreshortens the far lens instead of wrapping it round the cheek),
      // its arm back to the ear.
      const zAt = (x: number) => surfaceZ(m.head, x, ey) ?? u * 0.8;
      const bridge = u * 0.06;
      const w = Math.max(rx * 0.9, Math.min(rx * 1.35, ex - bridge, Math.max(rx * 1.05, frontHalf(m.head, ey, u) - ex)));
      const h = ry * 1.05;
      // The frame's depth: through the face between the eyes and at the eyes, curving back, a little out.
      const zc = zAt(0), ze = zAt(ex), bend = Math.max(0, zc - ze) / (ex * ex);
      const at = (x: number, yy: number): P2 => project([x, yy, zc - bend * x * x + u * 0.1], fvw);
      const lens = (x: number) => Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2;
        const c = Math.cos(a), sn = Math.sin(a);
        // A rounded square.
        const kx = Math.sign(c) * Math.abs(c) ** 0.6, ky = Math.sign(sn) * Math.abs(sn) ** 0.6;
        return at(x + kx * w, ey + ky * h);
      });
      const bridgeA = at(-ex + w, ey - ry * 0.2), bridgeM = at(0, ey - ry * 0.25), bridgeB = at(ex - w, ey - ry * 0.2);
      const tint = look.glasses === "sun" ? `fill="#1e2228" fill-opacity="0.9"` : `fill="#cfe8f5" fill-opacity="0.28"`;
      over += eyes.map((x, i) => (vis[i] ? `<path d="M${pts(lens(x))} Z" ${tint} ${st(3)}/>` : "")).join("") + `<path d="M${pts(cheat ? [bridgeA, bridgeM] : [bridgeA, bridgeM, bridgeB])}" fill="none" ${st(3)}/>`;
      if (theta > 0.2) {
        // (To the near ear, over its top.)
        const a = at(-ex - w, ey - ry * 0.2), e = project([-u * 0.92, Math.min(ey - ry * 0.1, m.y.ear - u * 0.2), -u * 0.02], vw);
        over += `<path d="M${r(a[0])} ${r(a[1])} L${r(e[0])} ${r(e[1])}" ${st(3)}/>`;
      }
    }
  }
  if (look.earrings) {
    for (const sx of [-1, 1]) {
      const p3: V3 = [sx * u * 1.0, m.y.ear + u * 0.3, -u * 0.06];
      if (theta > 0.2 && theta < 2 && sx > 0) continue; // the far ear is hidden
      const p = project(p3, vw);
      extras += `<circle cx="${r(p[0])}" cy="${r(p[1])}" r="${r(u * 0.07)}" fill="palette(accent)" ${st(2)}/>`;
    }
  }
  const visible = theta < 1.6;
  return { eyeVariants, lashVariants, pupilVariants, eyeSides, fxs, pupils, lids, brows, mouth, teeth: inside.teeth, tongue: inside.tongue, jaw: gape.jaw, jawShade: gape.jawShade, jawLine: gape.jawLine, nose, extras, over, visible, mouthClear: clear && gape.clear, mouthAt: s.point(0, my, u * 0.04) };
}
