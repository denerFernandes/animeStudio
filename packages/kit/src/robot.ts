/**
 * The robot trim of the kit's non-human characters: a mechanical look any builder can wear, in the
 * flat TV style (one ink, one line weight, flat fills). `birdCharacter` and `blobCharacter` take it
 * as `look.robot`; the pieces are exported so a hand-written rig can use the same drawing:
 *
 * - `robotTrim(option)`: `true` or a `RobotTrim` resolved to its defaults (`undefined` / `false` → none);
 * - `robotPalette(trim)`: the palette entries the pieces paint with (`metal`, `metalFar`,
 *   `metalLight`, `metalDark`, `lens`, `led`);
 * - `ledEyePair(e)`: LED eyes with the same variants as `eyePair` (`open wide closed happy half`), so
 *   blinks and emotions work unchanged — a metal bezel round a dark lens, the glowing LED dot as the
 *   `pupils` art (it follows the `look` aim), a shutter for `closed` and the `half` lids, a lit arc
 *   for `happy`;
 * - `rivet`, `panel` (a bolted plate with a vent), `piston` (a housing and a chrome rod along a bone),
 *   `antennaArt` (a stalk with an LED bulb, and its glow drawn apart so a clip can pulse it).
 */
import { CRITTER_LINE, add, circle, ellipse, ink, lerp, mul, pathEl, rr, sub } from "./critter";
import type { P } from "./rig";
import { mix, shade } from "./util";

/** The robot trim of a kit character (every field optional). */
export interface RobotTrim {
  /** The plates' metal (default a cool steel `#9fb0bf`). */
  metal?: string;
  /** The LED colour: eyes and the antenna bulb (default cyan `#3fe0ff`). */
  led?: string;
  /** LED eyes instead of the drawn ones (default true). */
  eyes?: boolean;
  /** An antenna with an LED bulb on a spring (default true). */
  antenna?: boolean;
  /** Bolted plates (head, chest, wings) (default true). */
  plates?: boolean;
  /** Piston legs (default true; only on rigs with drawn shanks, e.g. birds). */
  pistons?: boolean;
}

export type RobotOption = boolean | RobotTrim | undefined;

/** A robot trim with its defaults, or `undefined` for none. */
export function robotTrim(o: RobotOption): Required<RobotTrim> | undefined {
  if (!o) return undefined;
  const t = o === true ? {} : o;
  return { metal: t.metal ?? "#9fb0bf", led: t.led ?? "#3fe0ff", eyes: t.eyes ?? true, antenna: t.antenna ?? true, plates: t.plates ?? true, pistons: t.pistons ?? true };
}

/** The palette entries the robot pieces paint with. */
export function robotPalette(t: Required<RobotTrim>): Record<string, string> {
  return {
    metal: t.metal, metalFar: shade(t.metal, 0.82), metalLight: mix(t.metal, "#ffffff", 0.45), metalDark: shade(t.metal, 0.58),
    lens: "#1c2630", led: t.led,
  };
}

const pt = (p: P) => `${rr(p[0])} ${rr(p[1])}`;

/** A rivet (a small light dome with a thin ink line). */
export const rivet = (c: P, r: number) => circle(c, r, `fill="palette(metalLight)" ${ink(CRITTER_LINE * 0.5)}`);

/** A point `p` turned by `deg` (clockwise) about `c`. */
const rot = (p: P, c: P, deg: number): P => {
  const a = (deg * Math.PI) / 180, dx = p[0] - c[0], dy = p[1] - c[1];
  return [c[0] + dx * Math.cos(a) - dy * Math.sin(a), c[1] + dx * Math.sin(a) + dy * Math.cos(a)];
};

/**
 * A bolted plate: a rounded rectangle `w` × `h` centred on `c`, turned `angle` degrees, a rivet in
 * each corner and (with `vent`) three short slots in the middle.
 */
export function panel(c: P, w: number, h: number, o: { angle?: number; vent?: boolean; fill?: string } = {}): string {
  const a = o.angle ?? 0, rad = Math.min(w, h) * 0.22, hw = w / 2, hh = h / 2;
  const at = (x: number, y: number) => pt(rot([c[0] + x, c[1] + y], c, a));
  const d = `M${at(-hw + rad, -hh)} L${at(hw - rad, -hh)} Q${at(hw, -hh)} ${at(hw, -hh + rad)} L${at(hw, hh - rad)} Q${at(hw, hh)} ${at(hw - rad, hh)}` +
    ` L${at(-hw + rad, hh)} Q${at(-hw, hh)} ${at(-hw, hh - rad)} L${at(-hw, -hh + rad)} Q${at(-hw, -hh)} ${at(-hw + rad, -hh)} Z`;
  const rv = Math.max(1.2, Math.min(w, h) * 0.07);
  const k = 0.72;
  let s = pathEl(d, `fill="${o.fill ?? "palette(metal)"}" ${ink()}`);
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s += rivet(rot([c[0] + x * hw * k, c[1] + y * hh * k], c, a), rv);
  if (o.vent) {
    for (const y of [-0.28, 0, 0.28]) s += pathEl(`M${at(-hw * 0.38, hh * y)} L${at(hw * 0.38, hh * y)}`, `fill="none" ${ink(CRITTER_LINE * 0.9, "palette(metalDark)")}`);
  }
  return s;
}

/**
 * A piston along a bone from `top` to `bottom`: a housing `w` wide over the first `split` of it, a
 * chrome rod half as wide below, a dark collar where they meet and a bolt at the top (the joint).
 */
export function piston(top: P, bottom: P, w: number, split = 0.55): string {
  const v = sub(bottom, top), l = Math.hypot(v[0], v[1]), u: P = mul(v, 1 / l), n: P = [-u[1], u[0]];
  const mid = lerp(top, bottom, split);
  const quad = (a: P, b: P, hw: number) => `M${pt(add(a, mul(n, hw)))} L${pt(add(b, mul(n, hw)))} L${pt(add(b, mul(n, -hw)))} L${pt(add(a, mul(n, -hw)))} Z`;
  const rod = pathEl(quad(mid, bottom, w * 0.26), `fill="palette(metalLight)" ${ink()}`);
  const housing = pathEl(quad(add(top, mul(u, -w * 0.1)), mid, w / 2), `fill="palette(metal)" ${ink()}`);
  const shine = pathEl(`M${pt(add(add(top, mul(u, w * 0.4)), mul(n, -w * 0.22)))} L${pt(add(add(mid, mul(u, -w * 0.3)), mul(n, -w * 0.22)))}`, `fill="none" stroke="palette(metalLight)" stroke-width="${rr(Math.max(1, w * 0.12))}" stroke-linecap="round"`);
  const collar = pathEl(quad(add(mid, mul(u, -w * 0.18)), add(mid, mul(u, w * 0.18)), w * 0.58), `fill="palette(metalDark)" ${ink()}`);
  const bolt = circle(top, w * 0.48, `fill="palette(metalDark)" ${ink()}`) + rivet(top, w * 0.2);
  return rod + housing + shine + collar + bolt;
}

/**
 * An antenna from `base` to `tip`: a nut on the base, a thin metal stalk, an LED bulb of radius `r`
 * at the tip (`art`), and the bulb's soft glow (`glow`, drawn as its own part so a clip can pulse its
 * `opacity`).
 */
export function antennaArt(base: P, tip: P, r: number): { art: string; glow: string } {
  const W = CRITTER_LINE;
  const stalk = pathEl(`M${pt(base)} L${pt(tip)}`, `fill="none" ${ink(W * 2.4)}`) + pathEl(`M${pt(base)} L${pt(tip)}`, `fill="none" stroke="palette(metal)" stroke-width="${rr(W * 1.1)}" stroke-linecap="round"`);
  const nut = ellipse(base, r * 0.95, r * 0.55, `fill="palette(metalDark)" ${ink()}`);
  const bulb = circle(tip, r, `fill="palette(led)" ${ink()}`) + circle(add(tip, [-r * 0.32, -r * 0.32]), r * 0.3, `fill="#ffffff"`);
  return { art: stalk + nut + bulb, glow: circle(tip, r * 2.1, `fill="palette(led)" opacity="0.35"`) };
}

export interface LedEyePair {
  /** Centres of the near and far eye (the far one is drawn first). */
  near: P;
  far: P;
  /** Half width and half height of the near eye's bezel; the far eye is `farScale` of it (default 0.85, 0.95). */
  rx: number;
  ry: number;
  farScale?: [number, number];
  /** Where the LED dot sits in the lens, as a fraction of rx/ry (default looking ahead: [0.22, 0]). */
  look?: P;
}

/**
 * LED eyes with `eyePair`'s variants: `open` and `half` (a metal bezel round a dark lens), `wide`
 * (both 14% bigger), `closed` (a shutter over the lens with a seam), `happy` (a lit arc on the lens);
 * `pupils` is the LED dot with its glow (shown with `open`, `wide`, `half`), `lids` the upper shutter
 * of `half`.
 */
export function ledEyePair(e: LedEyePair) {
  const [fx, fy] = e.farScale ?? [0.85, 0.95];
  const eyes = [{ c: e.far, rx: e.rx * fx, ry: e.ry * fy }, { c: e.near, rx: e.rx, ry: e.ry }];
  const lensK = 0.7;
  const bezel = (k: number) => eyes.map((q) => ellipse(q.c, q.rx * k, q.ry * k, `fill="palette(metal)" ${ink()}`) + ellipse(q.c, q.rx * k * lensK, q.ry * k * lensK, `fill="palette(lens)" ${ink(CRITTER_LINE * 0.6)}`)).join("");
  const closed = eyes.map((q) => ellipse(q.c, q.rx, q.ry, `fill="palette(metal)" ${ink()}`) + ellipse(q.c, q.rx * lensK, q.ry * lensK, `fill="palette(metalDark)" ${ink(CRITTER_LINE * 0.6)}`) +
    pathEl(`M${pt([q.c[0] - q.rx * lensK, q.c[1]])} L${pt([q.c[0] + q.rx * lensK, q.c[1]])}`, `fill="none" ${ink(CRITTER_LINE * 0.7)}`)).join("");
  const happy = bezel(1) + eyes.map((q) => {
    const a: P = [q.c[0] - q.rx * 0.45, q.c[1] + q.ry * 0.2], b: P = [q.c[0] + q.rx * 0.45, a[1]], ctl: P = [q.c[0], q.c[1] - q.ry * 0.55];
    return pathEl(`M${pt(a)} Q${pt(ctl)} ${pt(b)}`, `fill="none" stroke="palette(led)" stroke-width="${rr(Math.max(1.5, q.rx * 0.22))}" stroke-linecap="round"`);
  }).join("");
  const look = e.look ?? [0.22, 0];
  const pupils = eyes.map((q) => {
    const c: P = [q.c[0] + q.rx * look[0] * lensK, q.c[1] + q.ry * look[1] * lensK];
    const r = Math.min(q.rx, q.ry) * 0.3;
    return circle(c, r * 1.7, `fill="palette(led)" opacity="0.35"`) + circle(c, r, `fill="palette(led)"`) + circle(add(c, [-r * 0.3, -r * 0.3]), r * 0.38, `fill="#ffffff"`);
  }).join("");
  const lids = eyes.map((q) => {
    const rx = q.rx * lensK, ry = q.ry * lensK, y = q.c[1] - ry * 0.05;
    return pathEl(`M${pt([q.c[0] - rx, y])} A${rr(rx)} ${rr(ry)} 0 0 1 ${pt([q.c[0] + rx, y])} Z`, `fill="palette(metalDark)" ${ink(CRITTER_LINE * 0.6)}`);
  }).join("");
  return { variants: { open: bezel(1), wide: bezel(1.14), closed, happy, half: bezel(1) }, pupils, lids };
}

/**
 * The back of a round head (centre `c`, radius `r`) as a bolted plate: the circle behind a vertical
 * seam at `seam` (x offset from the centre, negative: behind it), with rivets down the seam.
 */
export function headPlate(c: P, r: number, seam: number): string {
  const dx = Math.max(-r * 0.9, Math.min(r * 0.9, seam)), dy = Math.sqrt(r * r - dx * dx);
  const T: P = [c[0] + dx, c[1] - dy], B: P = [c[0] + dx, c[1] + dy];
  const d = `M${pt(T)} A${rr(r)} ${rr(r)} 0 ${dx > 0 ? 1 : 0} 0 ${pt(B)} Z`;
  const rv = Math.max(1.2, r * 0.07);
  let s = pathEl(d, `fill="palette(metal)" ${ink()}`);
  for (const f of [0.25, 0.5, 0.75]) s += rivet([c[0] + dx - rv * 2.2, lerp(T, B, f)[1]], rv);
  return s;
}
