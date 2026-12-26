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

/**
 * The torso as a volume standing for its drawing. `clearance`: as the arms are kept out of it (the
 * hips' round bottom at the hip joints: what the drawing is cut from goes on down the thighs, where a
 * hand may be).
 */
export function torsoOccluder(m: Model, look: CartoonLook, clearance = false): Record<string, unknown> {
  const { b } = m;
  const heavy = look.heavy ?? 0;
  const T = b.T, L = b.L, k = OCCLUDER;
  const { W, H } = m.girth, G = m.girth;
  const sh = m.sh;
  const at = (y: number, z = 0, x = 0) => ({ bone: "body", at: [r(x), r(y + L), r(z)] });
  // (The waist and the hips as wide as they are drawn: narrower, the trousers' corner came out
  // through the shirt beside its hem.)
  const ell = (y: number, z: number, rad: V3, by = clearance ? k : 1) => ({ from: at(y, z), ellipsoid: rad.map((v) => r(v * by)) });
  const hipR = T * m.hipsZ[2];
  // The materials limbs grow out of with no seam (`join`): the torso's colour at the shoulder (a
  // sleeve out of the shirt) and at the hip (a trouser leg out of the seat).
  const join = [...new Set([m.torsoColor([b.S * 0.95, m.y.shoulder + T * 0.08, 0]), m.torsoColor([H * 0.9, -L - 4, 0])])];
  // The drawing's own volume, cut where it is. (Heavy, or under a suit jacket: the hips higher up,
  // their round bottom at the hip joints.)
  const whole = !m.roll && !m.coat && !clearance;
  const hips = ell(whole ? -L + T * 0.02 : -L + 5 - hipR, b.D * (m.hipsZ[0] - G.seat * 0.5), [Math.max(W * 0.98, H * 0.95), hipR, b.D * (m.hipsZ[1] + G.seat)]);
  return {
    join,
    // (The shirt curves along the spine in a deep lean.)
    drawing: "torso",
    blend: r(T * 0.12),
    ...(whole ? { end: at(m.cutY) } : {}),
    shapes: [
      ell(-L - T * 0.68, G.chest.z, G.chest.r, k),
      ell(G.belly.y, G.belly.z, G.belly.r),
      hips,
      { from: shoulderEnd(m, -1).point, to: shoulderEnd(m, 1).point, r: shoulderEnd(m, 1).r },
      // (Anime: the shoulder line's slopes up to the neck. Without them the volume's top was under the
      // drawn one all along: a sleeve's line and a bit of a forearm showed in the strip between.)
      ...m.slopes.map((s) => ({ from: at(s.from[1], s.from[2], s.from[0]), to: at(s.to[1], s.to[2], s.to[0]), r: r(s.r * k) })),
      // (Heavy: the roll over the waistband — the drawing's own.)
      ...(m.roll ? m.roll.slabs.map((s) => ({ from: at(s.c[1], s.c[2]), box: s.half.map((v) => r(v * k)), round: r(s.round * k) })) : []),
    ],
  };
}

/** How far the two legs' surfaces turn away from each other where they meet for a line between them (degrees). */
const LEG_CREASE = 40;

/** How far down the thigh (a short skirt) or the shin (a long one) the hem is. */
const HEM = { short: 0.9, long: 0.42 };

/**
 * The bones of loose cloth, each hung from the bone it goes with and swinging after it (a spring):
 * the two sides of a skirt's hem (`hemF`, `hemB`: along the thigh, or the shin under a long one) and a
 * cape (`cape`, from the shoulders). `joints`: the hips, the knees and the ankles, in 3D.
 */
export function clothBones(m: Model, look: CartoonLook, joints: Record<string, V3>): { id: string; parent: string; from: V3; to: V3; stiffness: number; damping: number; limit: number }[] {
  const { b } = m, out: ReturnType<typeof clothBones> = [];
  const mix = (p: V3, q: V3, t: number): V3 => [r(p[0] + (q[0] - p[0]) * t), r(p[1] + (q[1] - p[1]) * t), r(p[2] + (q[2] - p[2]) * t)];
  if (look.bottom === "skirt" || look.bottom === "longSkirt") {
    const long = look.bottom === "longSkirt";
    for (const s of ["F", "B"] as const) {
      const [from, end] = long ? [joints[`knee${s}`], joints[`foot${s}`]] : [joints[`hip${s}`], joints[`knee${s}`]];
      out.push({ id: `hem${s}`, parent: `leg${s}${long ? 2 : 1}`, from, to: mix(from, end, long ? HEM.long : HEM.short), stiffness: 0.5, damping: 0.3, limit: long ? 16 : 11 });
    }
  }
  if (look.cape) {
    const z = r(-b.D * (1 + m.girth.heavy * 0.6) - b.D * CAPE * 1.4);
    out.push({ id: "cape", parent: "body", from: [0, r(m.y.hip - b.T * 0.9), z], to: [0, r(m.y.hip + b.L * 0.55), z], stiffness: 0.38, damping: 0.28, limit: 26 });
  }
  return out;
}

/** How thick a cape is, of the body's depth. */
const CAPE = 0.12;

/**
 * A cape from the shoulders down the back to the knees: a sheet of cloth a little behind the back,
 * wider than the shoulders, on its own bone (`clothBones`). Its drawing (`cape`) is behind the whole
 * body from the front and the sides, over it from behind; `occluder` hides the arms behind it.
 */
export function capeBodies(m: Model, look: CartoonLook): { cape: Record<string, unknown>[]; occluder: Record<string, unknown>[] } | undefined {
  if (!look.cape) return undefined;
  const { b } = m, t = b.D * CAPE;
  const shapes = [{ from: { bone: "cape", t: 0.5 }, box: [r(b.S * 1.12), r((b.T * 0.9 + b.L * 0.55) / 2), r(t)], round: r(t * 0.9) }];
  return { cape: [{ fill: "palette(cape)", ...(m.shade ? { shade: "palette(capeShade)" } : {}), stroke: "palette(capeLine)", strokeWidth: lw(SW), blend: 4, shapes }], occluder: [{ blend: 4, shapes }] };
}

/**
 * The legs, the hips and the skirt as a solid on the 3D skeleton: each leg a thigh and a shin cone
 * (a round knee between them), shorts or socks over them, the hips between the hip joints, a skirt
 * draped over the lap, a suit jacket's skirt hanging over the hips (`Model.coat`). The torso is an
 * occluder (the torso's drawing is under the solid).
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
  // (Under a suit jacket's skirt the thighs and the cloth between them go `under` it: see below.)
  const under = m.coat ? { under: true } : {};
  // (Heavy: the trousers, the shorts or a skirt come out from under the shirt hanging over the
  // waistband — a line where they do, not cloth continuing the torso's drawing.)
  // (So under a suit jacket's hem.)
  // (Only below the shirt's hem as drawn, `Model.hemY`: a thigh coming up over the shirt is outlined.)
  // (A dress is one cloth from the shoulders down.)
  const hem = { bone: "body", at: [0, r((m.hemY ?? m.y.torsoTop - T) + b.L), 0] };
  const seamless = !m.roll && !m.coat ? { seamless: true, hem } : {};
  const lapped = !m.roll && !m.coat ? { hem } : {};
  // (The two legs pressed together — heavy, or striding — are parted by a line all the way down.)
  const parted = { crease: LEG_CREASE };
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
  const hipBottom = r(r(5 - b.T * m.hipsZ[2]) + hy);
  // (On the hips' bone — its joint is the torso's —, upright on the legs: under a torso leaning far
  // over, on the torso's bone it turned with it and stuck out past the drawn hem at the side.)
  const seat = { from: { bone: "hips", at: [hf.at[0], hipBottom, hf.at[2]] }, ellipsoid: [r(hx), r(Math.min(hy * 0.5, b.T * 0.1)), r(hz * 0.94)] };
  // (TV: a small blend — a big one swells the trouser leg wherever its cones meet, at the knee.)
  const seatBlend = r(tv ? Math.min(6, thigh[0] * 0.3) : thigh[0] * 0.6);
  // (Under a skirt the cloth is the hips; otherwise no line where they come out of the torso.)
  // Under a suit jacket (`Model.coat`) the seat is the cloth between the thighs' tops, no wider or
  // deeper than them: the jacket's slabs hold it, and it joins the legs right under the hem.
  const crotch = m.coat ? { from: pt("legF1"), to: pt("legB1"), r: [thigh[0], thigh[0]], ...under } : undefined;
  if (!skirted && !organic) bodies.push({ ...paint(hipsKey), blend: 6, ...seamless, shapes: [crotch ?? { from: pt("legF1", 0, [0, -4, -6]), to: pt("legB1", 0, [0, -4, -6]), r: r(b.H * 0.5 * (1 + heavy * 0.15)) }] });
  for (const side of ["B", "F"] as const) {
    const legKey = bare ? "skin" : "bottom";
    const withSeat = organic && !bare;
    bodies.push({ ...paint(legKey), blend: withSeat ? seatBlend : 5, ...(withSeat ? seamless : lapped), ...parted, shapes: [
      ...(withSeat ? [crotch ?? seat] : []),
      { from: pt(`leg${side}1`), to: pt(`leg${side}1`, 1), r: thigh, ...under },
      // (A trouser leg's round end inside the shoe, not past its sole.)
      { from: pt(`leg${side}2`), to: pt(`leg${side}2`, tv && !bare ? r(1 - (shin[1] * 0.7) / (b.L * 0.5)) : 0.97), r: shin },
      // The calf: a swell at the back of the shin, below the knee.
      ...(calf > 1 ? [{ from: pt(`leg${side}2`, 0.18, [0, 0, -shin[0] * 0.25]), to: pt(`leg${side}2`, 0.5, [0, 0, -shin[0] * 0.12]), r: [r(shin[0] * calf), r(shin[0] * (calf - 0.12))] }] : []),
    ] });
    if (shorts && organic)
      // The shorts' leg out of the seat, flaring a little to the hem.
      // (TV: a straight tube just over the thigh, its hem as wide as its top.)
      bodies.push({ ...paint("bottom"), blend: seatBlend, ...seamless, ...parted, shapes: [crotch ?? seat, { from: pt(`leg${side}1`, -0.04), to: pt(`leg${side}1`, shortsTo), r: tv ? [r(thigh[0] + 0.8), r(thigh[0] + 0.8)] : [r(thigh[0] + 3), r(thigh[0] + (thigh[1] - thigh[0]) * shortsTo + 6)] }] });
    else if (shorts) bodies.push({ ...paint("bottom"), ...lapped, ...parted, shapes: [{ from: pt(`leg${side}1`, -0.04), to: pt(`leg${side}1`, shortsTo), r: [thigh[0] + 3, r(thigh[0] + (thigh[1] - thigh[0]) * shortsTo + 3)] }] });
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
  if (m.coat) {
    // A suit jacket's skirt (`Model.coat`): its slabs on the hips' bone — it hangs upright under a
    // leaning torso —, each in two halves either side of the fronts' parting, and closed behind.
    const { slabs, top, hem, slit } = m.coat;
    const deep = slabs[slabs.length - 1];
    const at = (x: number, y0: number, y1: number, z: number) => pt("hips", 0, [x, (y0 + y1) / 2 - m.y.hip, z]);
    // (`grow`: a hair larger or smaller; `part`: 0 the whole section, 1 its halves, 2 closed behind too.)
    // (Heavy, `taper` < 1: nested from the top down — each a little narrower and longer than the
    // last, the narrowest to the hem — so the side falls in under the belly as a curve, its steps a
    // pixel wide, convex, with no notch where they meet; the narrowest one's corners rounder, the
    // hem's corners rounded off.)
    const BANDS = m.coat.taper < 0.999 ? 7 : 1;
    const boxes = (grow: number, y0: number, y1: number, part: 0 | 1 | 2) => y1 <= top + 1 || BANDS === 1 ? band(grow, y0, y1, part, 1, 1) : Array.from({ length: BANDS }, (_, j) => {
      const t = j / (BANDS - 1);
      return band(grow, y0, Math.min(y1, top + ((hem - top) * (j + 1)) / BANDS), part, 1 - (1 - m.coat!.taper) * t ** 1.4, j === BANDS - 1 ? 3 : 1);
    }).flat();
    const band = (grow: number, y0: number, y1: number, part: 0 | 1 | 2, k: number, rk: number) => [
      ...slabs.flatMap((s) => (part ? [-1, 1] : [0]).map((sd) => ({ from: at((sd * (s.half[0] * k + slit)) / 2, y0, y1, s.c[2]), box: [r((part ? (s.half[0] * k - slit) / 2 : s.half[0] * k) + grow), r((y1 - y0) / 2), r(s.half[2] + grow)], round: r(Math.min(s.round * rk, s.half[2] * 0.5, (y1 - y0) / 2)) }))),
      ...(part === 2 ? [{ from: at(0, y0, y1, deep.c[2] - deep.half[2] / 2), box: [r(slit + deep.round * 2), r((y1 - y0) / 2), r(deep.half[2] / 2)], round: r(deep.round) }] : []),
    ];
    const blend = r(m.coat.blend), lap = T * 0.03;
    // It hangs over the thighs: occluders of its own volume drawn `over` them (the thighs are
    // `under`) as far as a thigh's thickness, so a leg swinging forward in a walk stays under the
    // cloth — not a piece of trouser through the jacket's front — while a knee raised higher (a run,
    // a lap) comes out from under it. Below the torso's drawing, the skirt's two halves, a hair
    // smaller (the trousers show between them); above its end, as high as the thighs' tops, the
    // whole section a hair larger: of the jacket's material, the skirt goes in under it with no line
    // (the torso's occluder, round at the bottom, ends short of the drawing's corners), and the
    // torso's drawing shows there.
    bodies.push({ blend, over: thigh[0], shapes: boxes(-0.5, top - lap, hem, 1) });
    bodies.push({ join: ["top2"], blend, over: thigh[0], shapes: boxes(0.6, top - thigh[0] - lap, top, 0) });
    // (One flat colour: cel shaded, the slabs' steps round the section were stripes down the cloth.)
    const { shade: _, ...cloth } = paint("top2") as Record<string, unknown>;
    bodies.push({ ...cloth, blend, shapes: boxes(0, top - lap, hem, 2) });
    // (Between the fronts, a little behind them, the trousers' cloth the torso's drawing shows there:
    // the skirt's lines either side of it are its own, so none of its own — `seamless`.)
    bodies.push({ ...paint("bottom"), seamless: true, shapes: [{ from: at(0, top - lap, hem, deep.c[2] + deep.half[2] / 2 - 1.5), box: [r(slit + 1), r((hem - top + lap) / 2), r(deep.half[2] / 2)] }] });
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
    // (Cartoon thighs are as wide as the torso already: the cloth over them no wider, or it stepped
    // out at the waist.)
    const over = m.style.proportions === "cartoon" ? 2.5 : 5;
    const topD = D * 0.78, topZ = heavy * b.D * 0.3;
    // TV proportions, long: the hem is flat — the cloth's round ends stop at it (`hemT` along the
    // shin) and a slab round each shin squares it off, following the legs.
    const hemR = kneeR + b.H * 0.16, hemT = HEM.long, shinLen = b.L * 0.5;
    const flat = tv && long, endT = flat ? Math.max(0.02, hemT - hemR / shinLen) : hemT, slab = hemR * 0.45;
    // (TV: a small blend — a simple A-line, not swelling at the knees.)
    bodies.push({ ...paint(look.top === "dress" ? "top" : "bottom"), blend: r(tv ? Math.min(6, b.H * 0.3) : b.H * 0.3), ...seamless, shapes: [
      band ?? { from: pt("hips", 0, [0, r(b.H * 0.1), topZ]), box: [r(hipHalf * 0.88), r(b.H * 0.12), r(topD)], round: r(D * 0.4) },
      ...(["F", "B"] as const).flatMap((side) => [
        { from: pt(`leg${side}1`, 0.05), to: pt(`leg${side}1`, long ? 1 : HEM.short), r: [r(thigh[0] + over), r(kneeR)] },
        // (Long: to mid-calf, the hem's round end still above the ankles — the shoes and a bit of
        // leg show under it, never inside the cloth.)
        ...(long ? [{ from: pt(`leg${side}2`), to: pt(`leg${side}2`, r(endT)), r: [r(kneeR), r(hemR)] }] : []),
        ...(flat ? [{ from: pt(`leg${side}2`, r(hemT - slab / shinLen)), box: [r(hemR), r(slab), r(hemR * 0.92)], round: 3 }] : []),
        // The same cloth on its own bone, swinging after the leg (`clothBones`): at rest it is the
        // cloth on the leg; moving, the skirt trails and the leg stays covered.
        ...(flat
          ? [{ from: pt(`hem${side}`, r(1 - slab / (hemT * shinLen))), box: [r(hemR), r(slab), r(hemR * 0.92)], round: 3 }, { from: pt(`hem${side}`), to: pt(`hem${side}`, r(endT / hemT)), r: [r(kneeR), r(hemR)] }]
          : [{ from: pt(`hem${side}`), to: pt(`hem${side}`, 1), r: long ? [r(kneeR), r(hemR)] : [r(thigh[0] + over), r(kneeR)] }]),
      ]),
      // One cloth, not two trouser legs: it spans the gap between the legs as they part (a stride,
      // a step to the side) — across the thighs, at the knees and, long, at the hem.
      ...[
        [`legF1`, `legB1`, 0.5, thigh[0] + over],
        // (No hole between that one and the hem's, however far apart the knees.)
        [`legF1`, `legB1`, 0.72, thigh[0] + over],
        ...(long ? [[`legF1`, `legB1`, 0.88, kneeR], [`legF1`, `legB1`, 1, kneeR]] : [[`hemF`, `hemB`, 1, kneeR]]),
        ...(long ? (flat ? [[`hemF`, `hemB`, endT / hemT, hemR]] : [[`hemF`, `hemB`, 0.6, kneeR + b.H * 0.08], [`hemF`, `hemB`, 1, hemR]]) : []),
      ].map(([a, c, t, rad]) => ({ from: pt(a as string, t as number), to: pt(c as string, t as number), r: [r(rad as number), r(rad as number)] })),
    ] });
  }
  return { id: "legs", type: "solid", step: 2, bodies };
}
