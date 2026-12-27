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
  const sem = cheat ? onSurface(m.style.eyes === "round" || m.style.eyes === "anime" ? m.head : m.face, fvw) : s;
  // An anime face from the side has a profile of its own: one eye, a wedge — tall and open at the front,
  // closing to the outer corner — set back from the bridge of the nose, not the front's eye squeezed.
  const prof = m.style.eyes === "anime" && theta > 1.27 && theta < 1.62;
  /** The face's front edge as seen, at a height (without the nose). */
  const rim = (yy: number) => { let x = -Infinity; for (let i = -10; i <= 10; i++) { const z = surfaceZ(m.face, (i / 10) * u * 0.5, yy); if (z !== undefined) x = Math.max(x, project([(i / 10) * u * 0.5, yy, z], vw)[0]); } return x; };
  const eyeAt = prof ? rim(ey) - u * 0.125 : 0;
  const se = !prof ? sem : {
    visible: sem.visible,
    // (The front of the eye leans: under the lid it stands forward, down to the lower lid it goes back.)
    point: (x: number, yy: number, _lift = 0): P2 => {
      const t = (Math.abs(x) - (ex - rx)) / (2 * rx), down = Math.max(0, Math.min(1.2, ((yy - ey) / ry + 0.5) / 1.4));
      return [eyeAt - (t * 1.2 + 0.24 * down * down * Math.max(0, 1 - Math.max(0, t))) * rx, project([0, yy, u * 0.6], vw)[1]];
    },
  };
  const ring = (cx: number, cy: number, ax: number, ay: number, lift = 0, n = 28) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return se.point(cx + Math.cos(a) * ax, cy + Math.sin(a) * ay, lift);
    });
  const curve = (p: P2[]) => `M${r(p[0][0])} ${r(p[0][1])}` + p.slice(1).map((q) => ` L${r(q[0])} ${r(q[1])}`).join("");
  const eyes = [-1, 1].map((side) => side * ex);
  // An eye turned well away is left out (the classic near-profile: one eye), not drawn as a sliver
  // on the face's edge.
  const vis = eyes.map((x, i) => (!(cheat || prof) || i === 0) && sem.visible(x, ey, 0.4));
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
  // ---- Anime eyes (`eyes: "anime"`): no outline round the eye — a strong upper lash line, thick over the
  // middle and the outer part, tapering at both ends, with a small wing turning down at the outer
  // corner; a short thin lower line; the white only where the iris leaves it (mainly at the sides), a
  // light shadow under the lid; a tall iris whose top is hidden under the lid — dark there, its colour
  // below, a glow along the bottom —, a pupil and two shines with no outline, on the same side in both
  // eyes. A man's eye has a smaller iris and no lash flicks; a woman's a crease over the lid and two
  // flicks at the outer corner. Shapes are made in face coordinates (x across, y down) and laid on the
  // face's surface.
  const anime = m.style.eyes === "anime";
  const P = (x: number, yy: number, lift = 0) => se.point(x, yy, lift);
  const poly = (q: P2[]) => `M${pts(q)} Z`;
  const male = !look.female;
  /** The line weights of the anime eye (px): the upper lash line's thickest, the lower line. */
  const LW = WEIGHT.w;
  const lashT = (k: number) => (ry * k * (male ? 0.2 : 0.24));
  // The eye's shape: `sN` from −1 (inner corner) to 1 (outer). The corners lie on a line rising a
  // little to the outer corner; the upper lid arches over it (its top a little inward of the
  // middle), the lower lid is a round curve under it.
  const aCorner = (k: number, sN: number) => ey - ry * k * 0.06 * (sN + 1) / 2;
  /** From the side (`prof`): from the open front of the eye (0) to its outer corner (1). */
  const back = (sN: number) => Math.max(0, Math.min(1, (sN + 1) / 2));
  const aTop = (k: number, sN: number) => (prof ? ey - ry * k * (0.06 + 0.9 * Math.pow(1 - Math.pow(back(sN), 2.3), 0.85) * (1 - 0.16 * Math.pow(1 - back(sN), 6))) : aCorner(k, sN) - ry * k * 0.92 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(sN), 2.2)), 0.55));
  const aBot = (k: number, sN: number) => (prof ? ey + ry * k * (0.92 * Math.pow(1 - Math.pow(back(sN), 1.7), 0.9) * (1 - 0.22 * Math.pow(1 - back(sN), 5))) : aCorner(k, sN) + ry * k * 1.02 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(sN), 2)), 0.62));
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
      const S = sweep(-1, 1, 26);
      const top = S.map((sN) => P(across(x, k, sN), aTop(k, sN))), bot = S.map((sN) => P(across(x, k, sN), aBot(k, sN)));
      // (The lid's shadow over the top of the white.)
      const sh = S.map((sN) => P(across(x, k, sN), Math.min(aBot(k, sN), aTop(k, sN) + ry * k * 0.42 * Math.pow(Math.max(0, 1 - sN * sN), 0.3))));
      // The lower lid: a short thin line under the outer half, thickest in its middle.
      const lower = taper((prof ? sweep(-0.62, 0.5, 8) : sweep(-0.45, 0.62, 8)).map((sN) => [across(x, k, sN), aBot(k, sN) + LW * 0.25]), (t) => LW * 0.75 * Math.sin(Math.PI * (0.15 + t * 0.75)));
      // A woman's crease: a thin line over the middle of the lid, following it.
      const crease = male ? "" : taper(sweep(-0.35, 0.7, 8).map((sN) => [across(x, k, sN), aTop(k, sN) - ry * k * 0.3 - lashT(k) * 0.6]), (t) => LW * 0.4 * Math.sin(Math.PI * t), 0.5, "palette(skinShade)");
      return `<path d="${poly([...top, ...bot.reverse()])}" fill="#fff"/><path d="${poly([...top, ...sh.reverse()])}" fill="#dcd6e6"/>` + lower + crease;
    });
  /**
   * The upper lash line along a lid (`lid(sN)`, face y): thin at the inner corner, thickest over the
   * outer half, then past the outer corner in a wing turning down that tapers to a point.
   */
  const lashLine = (x: number, k: number, lid: (sN: number) => number, T: number, wing = true, curl = wing ? 1 : 0) => {
    // (From the side: the lashes stand out in front of the eye, turned up to a point; heaviest over the
    // iris, the line thins out along the lid to the outer corner.)
    if (prof) {
      const a = !curl ? -1.06 : look.female ? -1.34 : -1.16, e = 1.08, q = sweep(a, e, 24).map((sN): [number, number] => [across(x, k, sN), lid(Math.max(-1, Math.min(1, sN))) - (sN < -0.95 ? Math.pow((-0.95 - sN) / (-0.95 - a), 1.4) * ry * k * (look.female ? 0.17 : 0.03) * curl : sN > 1 ? -(sN - 1) * ry * k * 0.9 : 0)]);
      return taper(q, (t) => { const sN = a + t * (e - a); return T * (sN < -0.75 ? Math.pow(Math.max(0, (sN - a) / (-0.75 - a)), 0.65) : 0.28 + 0.72 * Math.pow(Math.max(0, 1 - (sN + 0.75) / (e + 0.75)), 0.8)); }, 0.7);
    }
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
  const aLash = (k: number) =>
    each((x) => {
      const T = lashT(k), o = Math.sign(x || 1);
      // (A woman's two lash flicks off the outer end, pointing out and up.)
      const flick = (s0: number, tx: number, ty: number) => {
        const a = P(across(x, k, s0 - 0.1), aTop(k, s0 - 0.1) - T * 0.5), b = P(across(x, k, s0 + 0.08), aTop(k, s0 + 0.08) - T * 0.5), c = P(x + o * rx * k * tx, ey + ry * k * ty);
        return `<path d="${poly([a, c, b])}" fill="palette(ink)"/>`;
      };
      return lashLine(x, k, (sN) => aTop(k, sN), T) + (male || prof ? "" : flick(0.74, 1.04, -0.98) + flick(0.93, 1.27, -0.56));
    });
  // An ellipse of the face as a polygon; `cut` keeps the part between two heights (a band), `inEye`
  // keeps it inside the eye (the lids hide the rest).
  const oval = (cx: number, cy: number, ax: number, ay: number, lift = 0, n = 22, cut?: [number, number], inEye?: { x: number; k: number }) => {
    const q: P2[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      let xx = cx + Math.cos(a) * ax;
      let yy = cy + Math.sin(a) * ay;
      if (cut) yy = Math.max(cut[0], Math.min(cut[1], yy));
      if (inEye) {
        const sN = Math.max(-1, Math.min(1, (xx - inEye.x) * Math.sign(inEye.x || 1) / (rx * inEye.k)));
        // (From the side the front of the eye cuts it off.)
        if (prof) xx = across(inEye.x, inEye.k, sN);
        yy = Math.max(aTop(inEye.k, sN) + ry * 0.04, Math.min(aBot(inEye.k, sN) - ry * (prof ? 0.02 : 0.1), yy));
      }
      q.push(P(xx, yy, lift));
    }
    return q;
  };
  const shineAt = (cx: number, cy: number, ax: number, ay: number, lift: number) => `<path d="${poly(oval(cx, cy, ax, ay, lift, 22))}" fill="#fff"/>`;
  const star = (cx: number, cy: number, k: number, lift: number) => {
    const q: P2[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? k * 0.32 : k;
      q.push(P(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, lift));
    }
    return `<path d="${poly(q)}" fill="#fff"/>`;
  };
  // The iris: a tall oval in a big eye — dark under the lid down to the pupil, its colour below, a glow
  // along the bottom, one big round shine up on the light's side and a spark low across from it (the
  // same side in both eyes; stars for the shine variants).
  const aIris = (k = 1, stars = false) =>
    each((x) => {
      const ax = rx * (prof ? (male ? 0.5 : 0.56) : male ? 0.6 : 0.66) * k, ay = ry * k * 0.93, L = u * 0.01, eye = { x, k };
      const cx = x - Math.sign(x || 1) * (prof ? rx * k - ax * 0.72 : rx * k * 0.04), cy = prof ? ey + ry * k * 0.02 : aBot(k, 0) - ay * 1.02;
      // (The glow: a crescent along the iris's lower edge.)
      const lowArc = (fx: number, fy: number, dy: number) => sweep(0.1, 0.9, 12).map((t): P2 => P(cx + Math.cos(Math.PI * t) * ax * fx, cy + dy * ay + Math.sin(Math.PI * t) * ay * fy, L));
      const glow = [...lowArc(0.8, 0.82, 0), ...lowArc(0.74, 0.4, 0.12).reverse()];
      return `<path d="${poly(oval(cx, cy, ax, ay, L, 44, undefined, eye))}" fill="palette(iris)" stroke="palette(irisDeep)" stroke-width="${r(LW * 0.7)}" stroke-linejoin="round"/>` +
        `<path d="${poly(oval(cx, cy, ax * 0.98, ay * 0.98, L, 44, [cy - ay * 2, cy + ay * 0.12], eye))}" fill="palette(irisDark)"/>` +
        `<path d="${poly(oval(cx, cy, ax * 0.98, ay * 0.98, L, 44, [cy - ay * 2, cy - ay * 0.32], eye))}" fill="palette(irisDeep)"/>` +
        `<path d="${poly(glow)}" fill="palette(irisLight)"/>` +
        `<path d="${poly(oval(cx, cy - ay * 0.08, ax * 0.52, ay * 0.52, L, 30, undefined, eye))}" fill="palette(irisDeep)"/>` +
        (stars
          ? star(cx - ax * 0.25, cy - ay * 0.28, ax * 0.85, L * 2) + star(cx + ax * 0.4, cy + ay * 0.42, ax * 0.42, L * 2)
          : shineAt(cx - ax * 0.36, cy - ay * 0.36, ax * 0.34, ay * 0.27, L * 2) + shineAt(cx + ax * 0.42, cy + ay * 0.3, ax * 0.13, ax * 0.13, L * 2));
    });
  // A lid lowered at one corner: over the inner one for anger (`mad`), the outer one for sorrow
  // (`droop`) — skin down to it, the lash line on it.
  const aSlant = (inner: number, outer: number) => each((x) => {
    const at = (sN: number) => { const c = Math.max(-1, Math.min(1, sN)); return aTop(1, c) + (aBot(1, c) - aTop(1, c)) * (inner + ((outer - inner) * (c + 1)) / 2); };
    const S = sweep(prof ? -1.25 : -1.04, 1.04, 16), clear = (c: number) => P(across(x, 1, c), aTop(1, Math.max(-1, Math.min(1, c))) - LW * 0.7);
    return `<path d="${poly([...S.map(clear), ...S.map((sN) => P(across(x, 1, sN), at(sN))).reverse()])}" fill="palette(skin)"/>` + lashLine(x, 1, at, lashT(1) * 0.95, true, inner > outer ? 0 : 1);
  });
  // Half-closed (`half`): skin over the top of the eye down to the lowered lid, its lash line there.
  const aLids = () => each((x) => {
    // (From the side: out past the lashes in front of the eye.)
    const S = sweep(prof ? -1.5 : -1.15, 1.5, 16);
    const lid = (sN: number) => aTop(1, sN) + (aBot(1, sN) - aTop(1, sN)) * 0.42;
    const up = S.map((sN) => P(across(x, 1, sN), ey - ry * 2.1));
    const down = S.map((sN) => { const c = Math.max(-1, Math.min(1, sN)); return P(across(x, 1, sN), c === sN ? lid(c) : sN > 1 ? lid(1) + (sN - 1) * ry * 0.9 : lid(-1)); });
    return `<path d="${poly([...up, ...down.reverse()])}" fill="palette(skin)"/>` + lashLine(x, 1, lid, lashT(1) * 0.9);
  });
  // Closed: the lid line come down and curving down; happy: an upward arc (both tapered).
  const aClosed = () => each((x) => lashLine(x, 1, (sN) => ey + ry * 0.12 + ry * 0.3 * (1 - sN * sN) - ry * 0.1 * sN, lashT(1) * 0.8));
  const aHappy = () => each((x) => lashLine(x, 1, (sN) => ey + ry * 0.45 - ry * 0.65 * (1 - sN * sN), lashT(1) * 0.8, false));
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
          open: aWhite(1), wide: aWhite(1.12), half: aWhite(1), teary: aWhite(1.04), mad: aWhite(1), droop: aWhite(1),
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
    lashVariants: (anime ? { open: aLash(1), wide: aLash(1.12), half: aLash(1), teary: aLash(1.04), mad: aSlant(0.4, 0.04), droop: aSlant(0.02, 0.36) } : { mad: slant(-0.02, -0.72), droop: slant(-0.72, -0.06) }) as Record<string, string>,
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
  // (Anime: a stroke of the pen, a little thicker on a man, thin at both ends and thickest inside its middle.)
  const thick = anime ? u * (look.female ? 0.036 : 0.055) : roundEyes ? u * 0.05 : u * 0.085;
  const tip = anime ? 0.3 : roundEyes ? 0.7 : 0.25;
  const arch = anime ? u * (look.female ? 0.1 : 0.06) : u * 0.08;
  const [bIn, bOut] = [0.95, 1.1];
  const root = prof ? 0.35 : anime ? 0.5 : 1, belly = anime ? 1.5 : 0.75;
  // (From the side it starts at the front of the forehead, over the lashes, and runs back over the eye.)
  const browAt = prof ? rim(by) - u * 0.075 : 0;
  const bp = !prof ? se.point : (x: number, yy: number): P2 => [browAt - ((Math.abs(x) - (ex - rx * bIn)) / (rx * (bIn + bOut))) * u * 0.36, project([0, yy, u * 0.6], vw)[1]];
  const brow = (dys: number | [number, number], inners: number | [number, number], outers: number | [number, number]) =>
    eyes
      .map((x, i) => {
        const of = (v: number | [number, number]) => (typeof v === "number" ? v : v[i]);
        const dy = of(dys), inner = of(inners), outer = of(outers);
        // The brow of an eye turned away is collapsed onto the other one (same path commands).
        const shown = vis[i] || !vis[1 - i];
        const xx = shown ? x : eyes[1 - i];
        const o = Math.sign(xx);
        // A filled, tapered stroke: thick at the inner end, thin at the outer one.
        const a = bp(xx - o * rx * bIn, by + dy + inner), c = bp(xx, by + dy - arch), e = bp(xx + o * rx * bOut, by + dy + outer + u * 0.02);
        const a2 = bp(xx - o * rx * bIn, by + dy + inner + thick * root), c2 = bp(xx - o * rx * (anime ? 0.25 : 0), by + dy - arch + thick * belly), e2 = bp(xx + o * rx * bOut, by + dy + outer + u * 0.02 + thick * tip);
        const q = shown ? [a, c, e, e2, c2, a2] : [a, a, a, a, a, a];
        return `M${r(q[0][0])} ${r(q[0][1])} Q${r(q[1][0])} ${r(q[1][1])} ${r(q[2][0])} ${r(q[2][1])} L${r(q[3][0])} ${r(q[3][1])} Q${r(q[4][0])} ${r(q[4][1])} ${r(q[5][0])} ${r(q[5][1])} Z`;
      })
      .join(" ");
  const k = u * (anime ? 0.11 : 0.1);
  const brows = { base: brow(0, 0, 0), shapes: { up: anime ? brow(-k * 0.95, 0, 0) : brow(-k * 1.6, 0, 0),
    sad: anime ? brow(0, -k * 0.95, k * 0.85) : brow(-k * 0.3, -k * 1.5, k * 0.9),
    cross: anime ? brow(k * 0.55, k * 1.15, -k * 0.85) : brow(k * 0.5, k * 1.6, -k * 0.9),
    // (One brow up, the other down: a TV-cartoon face doubts with both.)
    smug: anime ? brow(-k * 0.3, k * 0.5, -k * 0.4) : brow([k * 0.35, -k * 1.5], [k * 0.6, 0], [-k * 0.1, 0]) } };

  // Mouth.
  // Each corner stays on the part of the face turned to the camera (turned away, a mouth seen from
  // the side is short: its far corner goes round the face, out of sight).
  const corner = (side: number, my: number, k: number) => {
    let x = side * m.mouthW * k;
    for (let i = 0; i < 20 && !sem.visible(x, my, m.mouthMargin); i++) x *= 0.88;
    return sem.point(x, my);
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
  let my = m.y.mouth, kL = 1, kR = 1, lift = Math.max(0.6, Math.min(1, m.mouthW / (u * 0.3))) * (prof ? 0.4 : 1);
  // (A TV-cartoon face turned towards a profile: how much the far corner — under the nose — still
  // lifts in a smile; the near one on the cheek keeps it, so a smile reads from the side.)
  let farLift = prof ? 0.12 : 1;
  let mid = sem.point(0, my)[0];
  const check = (shapes: { base: string; shapes: Record<string, string> }) => {
    // Every shape, and every expression with every viseme on top (smiling while talking: the
    // morphs add up).
    const base = pathPoints(parsePath(shapes.base));
    const of = (k: string) => pathPoints(parsePath(shapes.shapes[k]));
    const exprs = ["smile", "grin", "frown"].filter((k) => shapes.shapes[k]), visemes = Object.keys(shapes.shapes).filter((k) => !exprs.includes(k));
    const combos = exprs.flatMap((e) => visemes.map((v) => {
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
      if (!prof && noseCells.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap)) p[0] < mid ? v.noseL++ : v.noseR++;
      if (!onFace(p)) {
        if (p[1] > sem.point(0, my)[1] + u * 0.12) v.below++;
        else p[0] < mid ? v.sideL++ : v.sideR++;
      }
    }
    return v;
  };
  const open0 = Math.min((u / 50) * 1.0, m.chinRoom / 27);
  let open = open0;
  // Anime mouths are cups (a flat top lip over a round lower edge), not pointed lenses.
  const cup = anime ? { shape: "cup" as const } : {};
  // An anime face turned well away keeps a mouth wide enough to read: where the far corner goes
  // round the face the near one moves out over the cheek (the anime convention: a mouth seen from
  // the side is drawn on the cheek, never a dot on the face's edge).
  // (The far corner is the one nearer the middle of the mouth as drawn; it may come in to the
  // middle and past it, the whole mouth on the near cheek — a cup's side goes straight down from
  // its corner, where the face's outline turns in to the chin.)
  // (A TV-cartoon face turned towards a profile does the same, to `CARTOON_MOUTH_TURNED` of its
  // width: the classic three-quarter mouth on the near cheek, its far end at the front of the face.)
  const turned = theta >= 0.35 && theta <= 2.8;
  const farSide = !turned ? 0 : sem.point(0, m.y.mouth)[0] - corner(-1, m.y.mouth, 1)[0] < corner(1, m.y.mouth, 1)[0] - sem.point(0, m.y.mouth)[0] ? -1 : 1;
  const least = (side: number, off: number) => (farSide === side && off ? -0.8 : 0.5);
  const less = (side: number, k: number) => (farSide === side && k <= 0.5 ? k - 0.08 : k * 0.92);
  const corners = (): [P2, P2] => {
    const L = corner(-1, my, kL), R = corner(1, my, kR);
    if (!turned) return [L, R];
    // (An anime profile: from the lips, on the face's edge, a short way back.)
    if (prof) { const x = rim(my) - u * 0.01, y = project([0, my, u * 0.6], vw)[1]; return [[x - m.mouthW * 1.1 * Math.max(0.5, kL), y], [x, y]]; }
    // (Shortening the near corner — a rule broken on its side — gives up at most a quarter of it.)
    const want = anime ? m.mouthW * 2 * Math.max(0.75, Math.min(1, farSide < 0 ? kR : kL)) * ANIME_MOUTH_TURNED : m.mouthW * 2 * CARTOON_MOUTH_TURNED;
    if (R[0] - L[0] >= want) return [L, R];
    const side = -farSide, k = side < 0 ? kL : kR;
    let x = side * Math.max(0.2, k) * m.mouthW, near = side < 0 ? L : R;
    for (let i = 0; i < 40 && Math.abs(x) < m.mouthW * 3; i++) {
      // (Out past the part of the cheek still turned away, then as far as the face looks at the camera.)
      const nx = x * 1.05, seen = sem.visible(nx, my, m.mouthMargin);
      if (!seen && sem.visible(x, my, m.mouthMargin)) break;
      x = nx;
      if (!seen) continue;
      near = sem.point(x, my);
      if (Math.abs(near[0] - (side < 0 ? R : L)[0]) >= want) break;
    }
    return side < 0 ? [near, R] : [L, near];
  };
  const build = () => {
    const lifts: [number, number] | undefined = farLift < 1 ? (farSide < 0 ? [farLift, 1] : [1, farLift]) : undefined;
    const style = { symmetric: theta < 0.35 || theta > 2.8, lift, ...(lifts ? { lifts } : {}), visemes: m.style.visemes, ...cup };
    mid = sem.point(0, my)[0];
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
    else if (v.below && open > open0 * 0.45) open *= 0.9;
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
    const visemes = Object.keys(mouth.shapes).filter((k) => !["smile", "grin", "frown"].includes(k));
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
  const gape = gapeView(m, vw, { mid: sem.point(0, my), nose: sem.point(0, m.y.nose)[1], mouth: mouth.base, teeth: inside.teeth.base, tongue: inside.tongue.base, corners: [L, R] as [P2, P2] }, (p) => noseCells.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap));
  (mouth.shapes as Record<string, string>).gape = gape.mouth;
  // The shocked mouth (the `gape` emotion's on a cartoon face: `SHOCK_MOUTH`).
  if (gape.shock) {
    (mouth.shapes as Record<string, string>).shock = gape.shock.mouth;
    (inside.teeth.shapes as Record<string, string>).shock = gape.shock.teeth;
    (inside.tongue.shapes as Record<string, string>).shock = gape.shock.tongue;
  }
  inside.teeth.shapes.gape = gape.teeth;
  inside.tongue.shapes.gape = gape.tongue;
  // The mouths of the emotions (`EMOTION_MOUTHS`), held to the same rules; every shape of the teeth
  // takes the lines between clenched teeth along.
  if (!anime) {
    const own = emotionMouths({ mouth: mouth.base, teeth: inside.teeth.base, tongue: inside.tongue.base, corners: [L, R] as [P2, P2], y: sem.point(0, my)[1], half: m.mouthW, u }, (p) =>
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
  // (Anime: a touch of shadow on the far side of the tip, no line, until the face's own outline draws it.)
  if (anime && theta < 1.2) {
    const q: P2[] = [[-0.005, -0.045], [0.05, -0.012], [0.055, 0.022], [0, 0.05], [0.022, 0.008]].map(([x, yy]) => s.point(x * u, ny + yy * u, u * 0.015));
    nose += `<path d="M${r(q[0][0])} ${r(q[0][1])} Q${r(q[1][0])} ${r(q[1][1])} ${r(q[2][0])} ${r(q[2][1])} Q${r((q[2][0] + q[3][0]) / 2)} ${r(q[3][1])} ${r(q[3][0])} ${r(q[3][1])} Q${r(q[4][0])} ${r(q[4][1])} ${r(q[0][0])} ${r(q[0][1])} Z" fill="palette(noseMark)"/>`;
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
      const x = sx * u * (anime ? 0.56 : 0.5), yy = ey + ry + u * (anime ? 0.15 : 0.14);
      if (!s.visible(x, yy, 0.3)) continue;
      const c = s.point(x, yy, 0.2), e = s.point(x + u * (anime ? 0.2 : 0.16), yy, 0.2);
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
