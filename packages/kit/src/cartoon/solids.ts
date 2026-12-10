/**
 * The solids of a character (occluders and limbs drawn as solid volumes): the torso as an occluder and the legs.
 */
import { type P } from "../rig";
import { type V3 } from "../volume";
import { type CartoonLook } from "./look";
import { lw, r, SW } from "./draw";
import { natural, THIGH_R } from "./anatomy";
import { type Model } from "./model";

/**
 * The torso as an occluder of a solid: the same ellipsoids as its drawing (`model`), a hair smaller,
 * its hips ending at the drawing's cut — so a limb behind it is hidden right to the drawing's edge.
 */
/**
 * The end of the torso's shoulders on one side (`side`: −1 the front arm's, 1 the back arm's): the
 * centre of the round corner of its drawing (the yoke's end, `model.ts`), as a point of the `body`
 * bone, and the radius of the occluder's there. What comes out of the shoulder (a sleeve, an arm)
 * starts on this sphere, a hair inside it: the corner is the torso's own drawing, and the limb's
 * outline leaves it where the two cross — on the corner's line, in every pose and from any side.
 */
export function shoulderEnd(m: Model, side: 1 | -1): { point: { bone: string; at: V3 }; r: number } {
  const { b } = m;
  return { point: { bone: "body", at: [r(side * (b.S - m.sh * 0.6 + m.girth.shoulder)), r(m.y.shoulder + b.L), 0] }, r: r(m.sh * OCCLUDER) };
}

/** The torso's occluder against its drawing: a hair smaller. */
const OCCLUDER = 0.98;
/** How far inside the shoulder's sphere (`shoulderEnd`) what comes out of it starts, rig units. */
export const SHOULDER_IN = 0.3;

export function torsoOccluder(m: Model, look: CartoonLook): Record<string, unknown> {
  const { b } = m;
  const heavy = look.heavy ?? 0;
  const T = b.T, L = b.L, k = OCCLUDER;
  const { W, H } = m.girth, G = m.girth;
  const sh = m.sh;
  const at = (y: number, z = 0) => ({ bone: "body", at: [0, r(y + L), r(z)] });
  const ell = (y: number, z: number, rad: V3) => ({ from: at(y, z), ellipsoid: rad.map((v) => r(v * k)) });
  const hipR = T * m.hipsZ[2];
  // The materials limbs grow out of with no seam (`join`): the torso's colour at the shoulder (a
  // sleeve out of the shirt) and at the hip (a trouser leg out of the seat).
  const join = [...new Set([m.torsoColor([b.S * 0.95, m.y.shoulder + T * 0.08, 0]), m.torsoColor([H * 0.9, -L - 4, 0])])];
  return {
    join,
    blend: r(T * 0.12),
    shapes: [
      ell(-L - T * 0.68, G.chest.z, G.chest.r),
      ell(G.belly.y, G.belly.z, G.belly.r),
      ell(-L + 5 - hipR, b.D * (m.hipsZ[0] - G.seat * 0.5), [Math.max(W * 0.98, H * 0.95), hipR, b.D * (m.hipsZ[1] + G.seat)]),
      { from: shoulderEnd(m, -1).point, to: shoulderEnd(m, 1).point, r: shoulderEnd(m, 1).r },
      // (Heavy: the roll over the waistband — the drawing's own.)
      ...(m.roll ? m.roll.slabs.map((s) => ({ from: at(s.c[1], s.c[2]), box: s.half.map((v) => r(v * k)), round: r(s.round * k) })) : []),
      // (A suit jacket's skirt over the hips: the drawing's own.)
      ...(m.coat ? [{ from: at(m.coat.c[1], m.coat.c[2]), box: m.coat.half.map((v) => r(v * k)), round: r(m.coat.round * k) }] : []),
    ],
  };
}

/**
 * The legs, the hips and the skirt as a solid on the 3D skeleton: each leg a thigh and a shin cone
 * (a round knee between them), shorts or socks over them, the hips between the hip joints, a skirt
 * draped over the lap. The torso is an occluder (the torso's drawing is under the solid).
 */
export function legsSolid(m: Model, look: CartoonLook, j: Record<string, P>, calf = 1.12): Record<string, unknown> {
  void j;
  const { b } = m;
  const heavy = look.heavy ?? 0;
  const bare = look.bottom !== "pants";
  const shorts = look.bottom === "shorts" || look.bottom === "bermuda";
  const skirted = look.bottom === "skirt" || look.bottom === "longSkirt";
  const shortsTo = look.bottom === "bermuda" ? 0.9 : 0.45;
  // TV proportions: the thighs side by side as wide as the hips as drawn (the hip joints half way
  // out, `hipHalf`); trouser legs straight tubes of nearly even width (no knee, no calf: the cloth hangs
  // over them), bare legs tapering to a slim ankle.
  const tv = natural(m.style);
  const R0 = m.hipHalf * 0.5;
  // (Heavy: the thighs fill out with the hips — TV proportions' are as wide as them already — and the
  // knees, calves and ankles after them; a trouser leg narrows a little more to its hem.)
  const [, gk, ga] = m.girth.leg;
  const thigh: [number, number] = tv ? [r(R0), r(R0 * (bare ? 0.7 + heavy * 0.04 : 0.88 - heavy * 0.1))] : [r(m.thigh), r(b.leg[0] * 0.6 * gk)];
  const shin: [number, number] = tv ? (bare ? [r(R0 * (0.6 + heavy * 0.04)), r(b.leg[1] * 0.5 * ga)] : [r(R0 * (0.88 - heavy * 0.1)), r(R0 * (0.78 - heavy * 0.2))]) : [r(b.leg[0] * 0.52 * gk), r(b.leg[1] * 0.5 * ga)];
  // Trousers in the other proportions: cloth hanging from the hips, not the leg's own shape under it
  // (the knee, the calf's swell and a slim ankle drawn in the trouser colour read as tights) — a
  // leg that narrows only a little from the seat to a hem as wide as the shoe's top.
  if (!tv && !bare) {
    const top = Math.max(m.thigh, b.leg[0] * 0.6 * gk);
    thigh[0] = r(top); thigh[1] = r(top * (0.93 - heavy * 0.05));
    shin[0] = thigh[1]; shin[1] = r(Math.max(top * (0.86 - heavy * 0.08), b.leg[1] * 0.62 * ga));
  }
  if (!bare) calf = 1;
  const pt = (bone: string, t = 0, at?: V3) => ({ bone, ...(t ? { t } : {}), ...(at ? { at: at.map(r) } : {}) });
  const paint = (key: string) => ({ fill: `palette(${key})`, ...(m.shade ? { shade: `palette(${key}Shade)` } : {}), stroke: `palette(${key}Line)`, strokeWidth: lw(SW), join: [key] });
  const bodies: Record<string, unknown>[] = [];
  const T = b.T, D = b.D * (1 + heavy * 0.6), G = m.girth;
  bodies.push(torsoOccluder(m, look));
  // (Heavy: the trousers, the shorts or a skirt come out from under the shirt hanging over the
  // waistband — a line where they do, not cloth continuing the torso's drawing.)
  const seamless = !m.roll;
  // The hips: between the hip joints, a little back (the seat).
  const hipsKey = look.top === "dress" ? "top" : bare && !shorts && !skirted ? "skin" : "bottom";
  // Cartoon proportions: the legs grow out of a round seat — the torso's own cross-section at the
  // hips, just under its drawing (as a skirt's top) — each leg one smooth volume with it (trousers),
  // or the shorts' legs with it over bare legs: no peg in a socket, no step at the waist.
  const organic = m.style.proportions === "cartoon" || natural(m.style);
  // The seat is the torso's own hip volume (its occluder's, a little smaller): under the torso's
  // drawing, it is there only for the legs to blend into — the trousers start at the torso's hem as
  // wide as it and the thighs part below it, no block or bulge at the hips.
  const hipsEll = (torsoOccluder(m, look).shapes as { from: unknown; ellipsoid?: number[] }[]).filter((x) => x.ellipsoid).pop()!;
  // (Its lower half, flattened, at the torso's bottom: hidden above it, under the hem it fills the
  // crotch before the thighs part.)
  const hf = hipsEll.from as { bone: string; at: number[] }, [hx, hy, hz] = hipsEll.ellipsoid!;
  const seat = { from: { ...hf, at: [hf.at[0], r(hf.at[1] + hy), hf.at[2]] }, ellipsoid: [r(hx), r(Math.min(hy * 0.5, b.T * 0.1)), r(hz * 0.94)] };
  // (TV: a small blend — a big one swells the trouser leg wherever its cones meet, at the knee.)
  const seatBlend = r(tv ? Math.min(6, thigh[0] * 0.3) : thigh[0] * 0.6);
  // (Under a skirt the cloth is the hips; otherwise no line where they come out of the torso.)
  if (!skirted && !organic) bodies.push({ ...paint(hipsKey), blend: 6, seamless, shapes: [{ from: pt("legF1", 0, [0, -4, -6]), to: pt("legB1", 0, [0, -4, -6]), r: r(b.H * 0.5 * (1 + heavy * 0.15)) }] });
  for (const side of ["B", "F"] as const) {
    const legKey = bare ? "skin" : "bottom";
    const withSeat = organic && !bare;
    bodies.push({ ...paint(legKey), blend: withSeat ? seatBlend : 5, ...(withSeat ? { seamless } : {}), shapes: [
      ...(withSeat ? [seat] : []),
      { from: pt(`leg${side}1`), to: pt(`leg${side}1`, 1), r: thigh },
      // (A trouser leg's round end inside the shoe, not past its sole.)
      { from: pt(`leg${side}2`), to: pt(`leg${side}2`, tv && !bare ? r(1 - (shin[1] * 0.7) / (b.L * 0.5)) : 0.97), r: shin },
      // The calf: a swell at the back of the shin, below the knee.
      ...(calf > 1 ? [{ from: pt(`leg${side}2`, 0.18, [0, 0, -shin[0] * 0.25]), to: pt(`leg${side}2`, 0.5, [0, 0, -shin[0] * 0.12]), r: [r(shin[0] * calf), r(shin[0] * (calf - 0.12))] }] : []),
    ] });
    if (shorts && organic)
      // The shorts' leg out of the seat, flaring a little to the hem.
      // (TV: a straight tube just over the thigh, its hem as wide as its top.)
      bodies.push({ ...paint("bottom"), blend: seatBlend, seamless, shapes: [seat, { from: pt(`leg${side}1`, -0.04), to: pt(`leg${side}1`, shortsTo), r: tv ? [r(thigh[0] + 0.8), r(thigh[0] + 0.8)] : [r(thigh[0] + 3), r(thigh[0] + (thigh[1] - thigh[0]) * shortsTo + 6)] }] });
    else if (shorts) bodies.push({ ...paint("bottom"), shapes: [{ from: pt(`leg${side}1`, -0.04), to: pt(`leg${side}1`, shortsTo), r: [thigh[0] + 3, r(thigh[0] + (thigh[1] - thigh[0]) * shortsTo + 3)] }] });
    if (look.socks) bodies.push({ ...paint("socks"), strokeWidth: 2.4, shapes: [{ from: pt(`leg${side}2`, 0.8), to: pt(`leg${side}2`, 0.97), r: [r(shin[1] + 1.5), r(shin[1] + 2)] }] });
  }
  // Shoes: an upper from the heel to the toe on a sole, flat on the floor standing.
  // (Never thinner than the ankle: thick limbs get bigger shoes.)
  const k = Math.max(b.shoe, shin[1] / 9.5);
  const v = (x: number, y: number, z: number): V3 => [r(x * k), r(y * k), r(z * k)];
  for (const side of ["B", "F"] as const) {
    const foot = `foot${side}`;
    const sole = (key: string, h = 2.5, at = v(0, 10, 13)) => ({ ...paint(key), strokeWidth: 2.4, shapes: [{ from: pt(foot, 0, at), box: v(10, h, 25), round: r(Math.min(h, 2.5) * k) }] });
    if (look.shoes === "flipflops" || look.shoes === "sandals") {
      bodies.push(sole("shoes", 1.6, v(0, 10.5, 13)));
      bodies.push({ ...paint("skin"), strokeWidth: 2.4, blend: 3, shapes: [{ from: pt(foot, 0, v(0, 2, -5)), to: pt(foot, 0, v(0, 4.5, 30)), r: [r(8 * k), r(6.5 * k)] }] });
      bodies.push({ ...paint("shoes"), strokeWidth: 2, shapes: look.shoes === "flipflops"
        ? [{ from: pt(foot, 0, v(-7, 2, 14)), to: pt(foot, 0, v(0, -1, 20)), r: r(2.6 * k) }, { from: pt(foot, 0, v(7, 2, 14)), to: pt(foot, 0, v(0, -1, 20)), r: r(2.6 * k) }]
        : [-2, 12, 24].map((z) => ({ from: pt(foot, 0, v(-8, 2, z)), to: pt(foot, 0, v(8, 2, z)), r: r(3 * k) })) });
    } else if (look.shoes === "heels") {
      bodies.push({ ...paint("shoes"), strokeWidth: 2.4, blend: 3, shapes: [
        { from: pt(foot, 0, v(0, -1, -5)), to: pt(foot, 0, v(0, 6, 30)), r: [r(9.5 * k), r(7 * k)] },
        { from: pt(foot, 0, v(0, 6, -5)), box: v(3, 6, 3), round: r(1.5 * k) },
      ] });
    } else if (tv) {
      // TV proportions: a simple shoe on a flat sole, wider than the ankle (or the trousers' hem).
      const s = b.shoe, wHalf = Math.max(shin[1] + 4.5, 11.5 * s), len = 26 * s;
      const at = (y: number, z: number): V3 => [0, r(y), r(z)];
      const top = 12 * s - 4.4 * s + 1.5 * s;
      bodies.push({ ...paint(look.shoes === "dress" ? "shoes" : "sole"), strokeWidth: 2.4, shapes: [{ from: pt(foot, 0, at(12 * s - 2.2 * s, 9 * s)), box: [r(wHalf), r(2.2 * s), r(len)], round: r(2 * s) }] });
      // The upper: high round the ankle, lower and a little wider over the toes (one volume).
      bodies.push({ ...paint("shoes"), strokeWidth: 2.4, blend: r(5 * s), shapes: [
        { from: pt(foot, 0, at(top - 8.5 * s, -3 * s)), box: [r(wHalf * 0.9), r(8.5 * s), r(len * 0.5)], round: r(Math.min(7.5 * s, wHalf * 0.8)) },
        { from: pt(foot, 0, at(top - 5.5 * s, 17 * s)), box: [r(wHalf * 0.97), r(5.5 * s), r(len * 0.62)], round: r(5.2 * s) },
      ] });
    } else {
      bodies.push(sole(look.shoes === "dress" ? "shoes" : "sole"));
      bodies.push({ ...paint("shoes"), strokeWidth: 2.4, blend: 4, shapes: [{ from: pt(foot, 0, v(0, 1, -7)), to: pt(foot, 0, v(0, 3.5, 32)), r: [r(10.5 * k), r(9 * k)] }] });
    }
  }
  if (look.cape) {
    // A cape from the shoulders down the back to the knees, wider at the hem: on the torso's bone,
    // hanging behind it.
    // (Thin: a sheet of cloth a little behind the back, wider than the shoulders.)
    const top = -b.T * 0.9, bottom = b.L * 0.55, t = b.D * 0.12;
    bodies.push({ ...paint("cape"), blend: 4, shapes: [
      { from: pt("body", 0, [0, r((top + bottom) / 2), r(-b.D * (1 + heavy * 0.6) - t * 1.4)]), box: [r(b.S * 1.12), r((bottom - top) / 2), r(t)], round: r(t * 0.9) },
    ] });
  }
  if (skirted) {
    // Cloth from the hips over both thighs (the torso drawing has its top), wider at the hem: an
    // A-line standing, over the lap seated.
    const long = look.bottom === "longSkirt";
    // The cloth hugs the thighs (a valley between the knees) and ends just above them: seated,
    // the knees show under the hem.
    // The top: the torso's own cross-section (wide, not as deep), just under its drawing, so the
    // cloth comes out of it with no step at the waist; then an A-line over the thighs.
    const kneeR = long ? thigh[1] + b.H * 0.16 : thigh[1] + b.H * 0.14;
    const hipHalf0 = Math.max(b.W * 0.98, b.H * 0.95) * (look.female ? 0.9 : 1) + heavy * b.W * 0.3;
    // (Heavy: the waistband under the roll — as wide and as deep as the hips, not round the belly.)
    // Heavy: the skirt comes out of the roll's flat underside as one band round both thighs — a
    // straight waistband under the shirt, not the round tops of two legs.
    // (A bar between the hip joints, as thick as the cloth round a thigh: round at the sides from above.)
    const bandAt = (s: number) => pt("hips", 0, [s * (m.roll!.cloth[0] - m.roll!.cloth[1]), r(m.roll!.bottom - m.y.hip), 0]);
    const band = m.roll ? { from: bandAt(-1), to: bandAt(1), r: [r(m.roll.cloth[1] + 5.5), r(m.roll.cloth[1] + 5.5)] } : undefined;
    const hipHalf = hipHalf0;
    const topD = D * 0.78, topZ = heavy * b.D * 0.3;
    // TV proportions, long: the hem is flat — the cloth's round ends stop at it (`hemT` along the
    // shin) and a slab round each shin squares it off, following the legs.
    const hemR = kneeR + b.H * 0.16, hemT = 0.42, shinLen = b.L * 0.5;
    const flat = tv && long, endT = flat ? Math.max(0.02, hemT - hemR / shinLen) : hemT, slab = hemR * 0.45;
    // (TV: a small blend — a simple A-line, not swelling at the knees.)
    bodies.push({ ...paint(look.top === "dress" ? "top" : "bottom"), blend: r(tv ? Math.min(6, b.H * 0.3) : b.H * 0.3), seamless, shapes: [
      band ?? { from: pt("hips", 0, [0, r(b.H * 0.1), topZ]), box: [r(hipHalf * 0.88), r(b.H * 0.12), r(topD)], round: r(D * 0.4) },
      ...(["F", "B"] as const).flatMap((side) => [
        { from: pt(`leg${side}1`, 0.05), to: pt(`leg${side}1`, long ? 1 : 0.9), r: [r(thigh[0] + 5), r(kneeR)] },
        // (Long: to mid-calf, the hem's round end still above the ankles — the shoes and a bit of
        // leg show under it, never inside the cloth.)
        ...(long ? [{ from: pt(`leg${side}2`), to: pt(`leg${side}2`, r(endT)), r: [r(kneeR), r(hemR)] }] : []),
        ...(flat ? [{ from: pt(`leg${side}2`, r(hemT - slab / shinLen)), box: [r(hemR), r(slab), r(hemR * 0.92)], round: 3 }] : []),
      ]),
      // One cloth, not two trouser legs: it spans the gap between the legs as they part (a stride,
      // a step to the side) — across the thighs, at the knees and, long, at the hem.
      ...[
        [`legF1`, `legB1`, 0.5, thigh[0] + 5],
        [`legF1`, `legB1`, long ? 1 : 0.9, kneeR],
        ...(long ? (flat ? [[`legF2`, `legB2`, endT, hemR]] : [[`legF2`, `legB2`, 0.25, kneeR + b.H * 0.08], [`legF2`, `legB2`, 0.42, hemR]]) : []),
      ].map(([a, c, t, rad]) => ({ from: pt(a as string, t as number), to: pt(c as string, t as number), r: [r(rad as number), r(rad as number)] })),
    ] });
  }
  return { id: "legs", type: "solid", step: 2, bodies };
}
