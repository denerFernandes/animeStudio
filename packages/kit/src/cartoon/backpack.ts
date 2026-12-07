/**
 * Something worn on the back (`CartoonLook.backpack`): a backpack, a courier's delivery box or a
 * coffin-shaped box, as volumes on the torso's bone (like a `cape`), with two straps over the
 * shoulders.
 */
import { type V3 } from "../volume";
import { type CartoonLook } from "./look";
import { lw, r, SW } from "./draw";
import { type Model } from "./model";

/** The shapes of a backpack (`CartoonLook.backpack.shape`). */
export type CartoonBackpackShape = "pack" | "box" | "coffin";

/**
 * The views that see the wearer's back (the box nearer than the torso): the backpack is drawn over
 * the body's drawing there, under it in the others.
 */
export const BACKPACK_BACK_VIEWS = ["q112", "away", "q158", "back"] as const;
/** The views that see the wearer's front or side (the box behind the torso). */
export const BACKPACK_FRONT_VIEWS = ["front", "half", "q24", "profile", "q50", "q64", "q77", "side"] as const;

type Body = Record<string, unknown>;

/**
 * A backpack's volumes, on the torso's bone (`body`: its joint at the hips; y down, z towards the
 * viewer seen from the front): `box` — the bag or the box with its trim (a lid's band, a pocket,
 * an emblem on its back face) — and `straps`, two bands from its top over the shoulders down the
 * chest and back under the arms. Sizes come from the build, so a kid's pack is a kid's.
 */
export function backpackBodies(m: Model, look: CartoonLook): { box: Body[]; straps: Body[]; occluder: Body[] } | undefined {
  const bp = look.backpack;
  if (!bp) return undefined;
  const shape = bp.shape ?? "pack";
  const { b } = m;
  const T = b.T, L = b.L, S = b.S;
  const paint = (key: string, w = SW) => ({ fill: `palette(${key})`, ...(m.shade ? { shade: `palette(${key}Shade)` } : {}), stroke: `palette(${key}Line)`, strokeWidth: lw(w) });
  const pt = (x: number, y: number, z: number) => ({ bone: "body", at: [r(x), r(y), r(z)] });
  // Model space (y from the ground) → the body bone's (y from the hips).
  const by = (y: number) => y + L;
  // The torso's back as drawn (its deepest point behind, over the box's height): the box rests on it.
  const back = (x: number, y: number) => {
    for (let z = -b.D * 3; z < 0; z += 0.5) if (m.torso(x, y, z) < 0) return z;
    return -b.D;
  };
  const topY = m.y.torsoTop, hipY = m.y.hip;
  let zBack = 0;
  for (let y = topY + T * 0.08; y < hipY - T * 0.1; y += T * 0.05) zBack = Math.min(zBack, back(0, y));
  const box: Body[] = [];
  /** Top and bottom (body bone y), the half width at its widest and the half depth of the box. */
  let top: number, bottom: number, half: number, hz: number;
  if (shape === "coffin") {
    // Upright, a bit above the shoulders to the hips: a hexagon wider at the shoulders, tapering to
    // the foot, a short slope to the head. Its edges are rows of capsules (round edges, flat faces),
    // its inside slabs reaching the edges.
    top = by(topY - T * 0.14);
    bottom = by(hipY - T * 0.02);
    const shoulder = top + (bottom - top) * 0.24;
    hz = b.D * 0.62;
    const rho = hz * 0.42;
    const wS = S * 1.02 - rho, wT = S * 0.62 - rho, wB = S * 0.5 - rho;
    half = wS + rho;
    const yT = top + rho, yB = bottom - rho;
    const zc = zBack - 1 - hz;
    const hex: [number, number][] = [[-wT, yT], [wT, yT], [wS, shoulder], [wB, yB], [-wB, yB], [-wS, shoulder]];
    const widthAt = (y: number) => (y <= shoulder ? wT + ((wS - wT) * (y - yT)) / (shoulder - yT) : wS + ((wB - wS) * (y - shoulder)) / (yB - shoulder));
    const shapes: Body[] = [];
    // The slabs: each as wide as the hexagon at its narrower end (inside it).
    const n = 14;
    for (let i = 0; i < n; i++) {
      const y0 = yT + ((yB - yT) * i) / n, y1 = yT + ((yB - yT) * (i + 1)) / n;
      const w = Math.min(widthAt(y0), widthAt(y1));
      shapes.push({ from: pt(0, (y0 + y1) / 2, zc), box: [r(w), r((y1 - y0) / 2 + 0.6), r(hz)], round: 0.5 });
    }
    // The edges: three capsules deep each (a flat side wall with round corners).
    for (let i = 0; i < hex.length; i++) {
      const [a, c] = [hex[i], hex[(i + 1) % hex.length]];
      for (const dz of [-(hz - rho), 0, hz - rho]) shapes.push({ from: pt(a[0], a[1], zc + dz), to: pt(c[0], c[1], zc + dz), r: r(rho) });
    }
    box.push({ ...paint("pack"), blend: r(rho * 0.25), shapes });
    if (bp.emblem) {
      // A cross on the lid (the back face), in the upper half.
      const zf = zc - hz - 0.8, cy = shoulder + (yB - shoulder) * 0.18, arm = (yB - yT) * 0.2, t = Math.max(2.4, S * 0.075);
      box.push({ ...paint("packEmblem", 2), shapes: [
        { from: pt(0, cy + arm * 0.35, zf), box: [r(t), r(arm), 1.4], round: 0.6 },
        { from: pt(0, cy, zf), box: [r(arm * 0.62), r(t), 1.4], round: 0.6 },
      ] });
    }
  } else if (shape === "box") {
    // A courier's thermal box: as wide as the shoulders, from above them to the small of the back,
    // deep; a band round its lid.
    top = by(topY - T * 0.12);
    bottom = by(hipY - T * 0.18);
    half = S * 1.02;
    hz = b.D * 0.9;
    const zc = zBack - 1 - hz, hy = (bottom - top) / 2, round = Math.min(hz, half) * 0.16;
    box.push({ ...paint("pack"), shapes: [{ from: pt(0, top + hy, zc), box: [r(half), r(hy), r(hz)], round: r(round) }] });
    // The lid's band (trim).
    const band = hy * 0.12;
    box.push({ ...paint("packTrim", 2.2), shapes: [{ from: pt(0, top + hy * 0.3, zc), box: [r(half + 1.2), r(band), r(hz + 1.2)], round: r(Math.min(band, round)) }] });
    if (bp.emblem) {
      // A square plate on the back face (a logo's ground).
      const s = Math.min(half, hy) * 0.42;
      box.push({ ...paint("packEmblem", 2), shapes: [{ from: pt(0, top + hy * 1.08, zc - hz - 0.8), box: [r(s), r(s), 1.4], round: r(s * 0.25) }] });
    }
  } else {
    // A school or hiking backpack: a soft rounded bag between the shoulder blades and the waist, a
    // pocket on its back face (in `emblem`, or the bag's colour).
    top = by(topY - T * 0.02);
    bottom = by(hipY - T * 0.2);
    half = S * 0.78;
    hz = b.D * 0.75;
    const zc = zBack - 1 - hz, hy = (bottom - top) / 2;
    box.push({ ...paint("pack"), blend: r(hz * 0.3), shapes: [
      { from: pt(0, top + hy, zc), box: [r(half), r(hy), r(hz)], round: r(hz * 0.85) },
      // (A rounder top: the bag's flap.)
      { from: pt(0, top + hy * 0.55, zc), ellipsoid: [r(half * 0.98), r(hy * 0.62), r(hz * 0.98)] },
    ] });
    box.push({ ...paint(bp.emblem ? "packEmblem" : "pack"), shapes: [{ from: pt(0, top + hy * 1.42, zc - hz * 0.7), box: [r(half * 0.66), r(hy * 0.42), r(hz * 0.55)], round: r(hz * 0.45) }] });
  }
  // The straps: from the box's top, over the shoulder (between the neck and the shoulder's end),
  // down the chest, then round the side under the arm back to the box (on the torso's surface).
  const rs = Math.max(2, T * 0.024);
  const xs = m.neckR + (S - m.neckR) * 0.5;
  const yC = m.y.shoulder + T * 0.28;
  const hit = (x: number, a: number): V3 => {
    // The torso's surface along a ray from (x, yC, 0) in the y-z plane (a: 0 up, 90° forward).
    const dy = -Math.cos(a), dz = Math.sin(a);
    let t = T;
    while (t > 0 && m.torso(x, yC + dy * t, dz * t) > 0) t -= 0.5;
    const out = t + rs * 0.85;
    return [x, yC + dy * out, dz * out];
  };
  const straps: Body[] = [];
  const yEnd = m.y.shoulder + T * 0.5;
  for (const s of [-1, 1]) {
    const pts: V3[] = [];
    const deg = Math.PI / 180;
    for (let a = -70; a <= 150; a += 10) {
      const p = hit(s * xs, a * deg);
      if (a > 0 && p[1] > yEnd) break;
      pts.push(p);
    }
    // Then round the side under the arm, on the torso's surface at that height, back to the box.
    const end = pts[pts.length - 1];
    const yw = end[1];
    const side: V3[] = [];
    for (let a = Math.atan2(Math.abs(end[0]), Math.max(1, end[2])) + 0.2; a < Math.PI * 0.95; a += 0.2) {
      const dx = s * Math.sin(a), dz = Math.cos(a);
      let t = S * 2;
      while (t > 0 && m.torso(dx * t, yw, dz * t) > 0) t -= 0.5;
      const out = t + rs * 0.85;
      const p: V3 = [dx * out, yw, dz * out];
      side.push(p);
      if (p[2] < zBack * 0.6) break;
    }
    for (const p of side) pts.push(p);
    const shapes: Body[] = [];
    for (let i = 0; i + 1 < pts.length; i++) shapes.push({ from: pt(pts[i][0], by(pts[i][1]), pts[i][2]), to: pt(pts[i + 1][0], by(pts[i + 1][1]), pts[i + 1][2]), r: r(rs) });
    straps.push({ ...paint("packTrim", 2), blend: r(rs), shapes });
  }
  const occluder = box.map((x) => ({ shapes: x.shapes, ...(x.blend ? { blend: x.blend } : {}) }));
  return { box, straps, occluder };
}
