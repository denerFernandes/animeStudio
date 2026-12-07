/**
 * Birds and creatures from a short description, in the flat TV style of the kit's animals:
 *
 * - `birdCharacter(look)`: a bird in profile (a songbird, a pigeon, a duck, a chicken, an owl) —
 *   a hinged beak that lip syncs, wings on the near/far arm chains (`armF1 armF2 handF`), thin legs
 *   on two IK chains; clips `walk` (head-bobbing steps), `hop` (both feet together), `run`, `flap`,
 *   `fly`, `peck`, `sing`, `talk`, `jump`, `land`…
 * - `blobCharacter(look)`: a jelly creature facing the camera — a soft body that squashes and
 *   stretches, a big face, optional stubby arms and antennae; it moves by hopping (`walk`, `run`)
 *   with its whole body planted on each landing, so `walkTo` does not slide it.
 *
 * Both have the standard controls (`emotion`, `look`, `mouth`) and work with scenes and the director
 * like the human cast (measure them with `critterInfo`).
 */
import type { ToonDoc } from "@anime-studio/core";
import {
  CRITTER_INK, CRITTER_LINE, add, browPair, circle, critterEmotions, ellipse, eyePair, frontMouth, ink, jawMouth, lerp, outlined, pathEl, rr,
} from "./critter";
import { type P, type Tracks, gait } from "./rig";
import { type RobotOption, antennaArt, headPlate, ledEyePair, panel, piston, rivet, robotPalette, robotTrim } from "./robot";
import { aimForward, mix, shade } from "./util";

// ------------------------------------------------------------------ helpers

/**
 * Whole-body hops for a character without planted feet (a blob, a living prop hopping with its feet
 * together): `bones.root.x` holds the body in place on the ground while the actor's placement moves
 * on (it slides back at the walk's speed during the contact, `duty` of the cycle), then carries it
 * forward through the air; `bones.root.y` lifts it `height` px in an arc; `bones.<squash>.squash`
 * squashes it on landing and stretches it at take-off. `stride` = 2·`a` ÷ `duty`.
 */
export function hopCycle(o: { dur: number; a: number; duty: number; height: number; squash?: string; amount?: number }): { duration: number; loop: boolean; stride: number; tracks: Tracks } {
  const d = o.dur, a = o.a, beta = o.duty, h = o.height, q = o.amount ?? 0.22;
  const t = (p: number) => Math.round(p * d * 1e4) / 1e4;
  const tracks: Tracks = {
    // Planted: x goes from +a to −a linearly while the body is on the ground.
    "bones.root.x": [[0, rr(a)], [t(beta), rr(-a), "linear"], [t(beta + (1 - beta) * 0.5), 0], [t(1), rr(a)]],
    "bones.root.y": [[0, 0], [t(beta), 0], [t(beta + (1 - beta) * 0.5), rr(-h), "sineOut"], [t(1), 0, "sineIn"]],
  };
  if (o.squash) {
    tracks[`bones.${o.squash}.squash`] = [[0, rr(-q)], [t(beta * 0.5), rr(-q * 0.35)], [t(beta * 0.92), rr(-q * 0.6)], [t(beta + (1 - beta) * 0.15), rr(q * 0.8)], [t(beta + (1 - beta) * 0.55), 0], [t(beta + (1 - beta) * 0.9), rr(q * 0.4)], [t(1), rr(-q)]];
  }
  return { duration: d, loop: true, stride: rr((2 * a) / beta), tracks };
}

/** Drops the channels of clips a rig cannot take (bones and parts it lacks; 2.5D-only channels on a 2D rig). */
export function fitClips<T extends Record<string, unknown>>(clips: T, doc: ToonDoc): T {
  const bones = new Set((doc.skeleton as { id: string }[]).map((b) => b.id));
  const parts = new Set((doc.parts as { id: string }[]).map((p) => p.id));
  const chains = new Set(((doc.ik ?? []) as { id: string }[]).map((k) => k.id));
  const ok = (ch: string) => {
    const m = /^(bones|parts|ik)\.([^.]+)\.(.+)$/.exec(ch);
    if (!m) return true;
    if (m[1] === "bones") return bones.has(m[2]) && (doc.rig3d || !/^(turn|spread)$/.test(m[3]));
    if (m[1] === "parts") return parts.has(m[2]);
    return chains.has(m[2]);
  };
  const out: Record<string, unknown> = {};
  for (const [name, c] of Object.entries(clips)) {
    const clip = c as { tracks?: Record<string, unknown> };
    if (!clip?.tracks) continue;
    out[name] = { ...clip, tracks: Object.fromEntries(Object.entries(clip.tracks).filter(([ch]) => ok(ch))) };
  }
  return out as T;
}

// ------------------------------------------------------------------ bird

export type BirdKind = "songbird" | "pigeon" | "duck" | "chicken" | "owl";

export interface BirdLook {
  name: string;
  /** Body shape and proportions (default `songbird`). */
  kind?: BirdKind;
  /** Plumage, and the belly and face (default a light tone). */
  color: string;
  color2?: string;
  /** Wing colour (default a darker tone of `color`). */
  wing?: string;
  beak?: string;
  legs?: string;
  /** A crest of feathers on the head (its colour; `true`: the plumage). */
  crest?: string | boolean;
  /** A comb and wattle (chicken; default on a chicken). */
  comb?: string;
  size?: number;
  eyes?: number;
  /**
   * A robot trim (`true` or a `RobotTrim`): LED eyes, an antenna with a glowing bulb, a bolted plate
   * on the back of the head and on the chest, metal wings with rivets and piston legs.
   */
  robot?: RobotOption;
}

interface BirdSpec { body: [number, number]; head: number; neck: number; beak: [number, number]; leg: number; tail: number; walkA: number; eye: number; flat?: boolean }
const BIRDS: Record<BirdKind, BirdSpec> = {
  songbird: { body: [34, 29], head: 22, neck: 6, beak: [17, 9], leg: 30, tail: 34, walkA: 7, eye: 0.36 },
  pigeon: { body: [42, 34], head: 20, neck: 12, beak: [14, 7], leg: 30, tail: 34, walkA: 9, eye: 0.34 },
  duck: { body: [48, 32], head: 24, neck: 26, beak: [30, 9], leg: 26, tail: 20, walkA: 9, eye: 0.3, flat: true },
  chicken: { body: [46, 40], head: 22, neck: 22, beak: [15, 9], leg: 40, tail: 30, walkA: 11, eye: 0.32 },
  owl: { body: [40, 46], head: 34, neck: 0, beak: [10, 10], leg: 18, tail: 18, walkA: 6, eye: 0.44 },
};

/**
 * A cartoon bird in profile facing right. The wings are the arm chains (`armF1 armF2 handF` near,
 * `armB…` far: folded along the body at rest), the legs the `footF` / `footB` IK chains; the lower
 * beak is a hinged jaw driven by the visemes.
 */
export function birdCharacter(look: BirdLook): ToonDoc {
  const kind = look.kind ?? "songbird";
  const sp = BIRDS[kind];
  const k = look.size ?? 1;
  const s = (v: number) => v * k;
  const [brx, bry] = [s(sp.body[0]), s(sp.body[1])];
  const legL = s(sp.leg), hr = s(sp.head);
  const hipY = -legL - bry * 0.55;
  const bc: P = [0, hipY - bry * 0.1];
  const neckTop: P = [brx * 0.55, bc[1] - bry * 0.55 - s(sp.neck)];
  const hc: P = add(neckTop, [hr * 0.25, -hr * 0.55]);
  const [bl, bh] = [s(sp.beak[0]), s(sp.beak[1])];
  const beakBase: P = [hc[0] + hr * 0.82, hc[1] + hr * 0.12];
  const beakTip: P = add(beakBase, [bl, sp.flat ? bh * 0.1 : bh * 0.35]);
  const W = CRITTER_LINE;
  const c2 = look.color2 ?? mix(look.color, "#fff8ec", 0.6);
  const wingC = look.wing ?? shade(look.color, 0.8);
  const crestC = look.crest === true ? look.color : look.crest || undefined;
  const comb = look.comb ?? (kind === "chicken" ? "#d8392f" : undefined);
  const robo = robotTrim(look.robot);
  const palette: Record<string, string> = {
    ink: CRITTER_INK, plume: look.color, plumeFar: shade(look.color, 0.85), plume2: c2, wing: wingC, wingFar: shade(wingC, 0.82),
    beak: look.beak ?? (kind === "duck" ? "#f2a33a" : "#f2c14e"), legs: look.legs ?? (robo ? shade(robo.metal, 0.58) : "#e8a23a"), mouth: "#5a2028", tongue: "#e86a7a", teeth: "#ffffff",
    ...(crestC ? { crest: crestC } : {}), ...(comb ? { comb } : {}), ...(robo ? robotPalette(robo) : {}),
  };
  const plates = !!robo?.plates, pistons = !!robo?.pistons, ledEyes = !!robo?.eyes, antenna = !!robo?.antenna;
  // Legs: hidden thigh in the belly, the visible shank from the "knee" (the ankle) to the toes.
  const legBones = (side: "F" | "B", dx: number) => {
    const hip: P = [dx, hipY + bry * 0.25], knee: P = [dx + s(6), -legL * 0.6], ankle: P = [dx - s(1), -s(3)];
    return [
      { id: `leg${side}1`, parent: "hips", from: hip, to: knee },
      { id: `leg${side}2`, parent: `leg${side}1`, from: knee, to: ankle },
      { id: `foot${side}`, parent: `leg${side}2`, from: ankle, to: [ankle[0] + s(12), ankle[1]] as P, inheritRotation: false },
    ];
  };
  // Wings, folded along the body: shoulder, wrist, tip.
  const wing = (side: "F" | "B", dx: number) => {
    const sh: P = [brx * 0.22 + dx, bc[1] - bry * 0.45], wr: P = [-brx * 0.2 + dx, bc[1] + bry * 0.05], tip: P = [-brx * 1.05 + dx, bc[1] + bry * 0.12];
    return { sh, wr, tip, bones: [
      { id: `arm${side}1`, parent: "body", from: sh, to: wr, mass: 0.3 },
      { id: `arm${side}2`, parent: `arm${side}1`, from: wr, to: tip, mass: 0.3 },
      { id: `hand${side}`, parent: `arm${side}2`, from: tip },
    ] };
  };
  const wF = wing("F", 0), wB = wing("B", s(6));
  const tail0: P = [-brx * 0.8, bc[1] + bry * 0.05];
  // The antenna (robot): from the back of the crown, up and back.
  const antBase: P = add(hc, [-hr * 0.5, -hr * 0.78]), antTip: P = add(antBase, [-hr * 0.45, -hr * 1.25]);
  const tailTip: P = add(tail0, [-s(sp.tail), kind === "duck" ? -s(8) : s(4)]);
  const skeleton = [
    { id: "root" },
    { id: "ground", from: [0, 0] },
    { id: "hips", parent: "root", from: bc, to: add(bc, [-brx * 0.5, 0]), mass: 2 },
    { id: "body", parent: "hips", from: bc, to: neckTop, mass: 2 },
    { id: "head", parent: "body", from: neckTop, to: beakTip, mass: 1, limits: { rotation: [-45, 45] } },
    { id: "pupils", parent: "head", from: add(hc, [hr * 0.4, -hr * 0.1]) },
    { id: "tail1", parent: "hips", from: tail0, to: tailTip, mass: 0.3 },
    ...(antenna ? [{ id: "antenna", parent: "head", from: antBase, to: antTip, mass: 0.2 }] : []),
    ...wB.bones,
    ...legBones("B", s(-6)),
    ...legBones("F", s(4)),
    ...wF.bones,
  ];
  const art: Record<string, string> = {};
  const parts: Record<string, unknown>[] = [];
  art.shadow = ellipse([0, 0], brx * 1.2, s(5), `fill="#000000" opacity="0.16"`);
  parts.push({ id: "shadow", type: "rigid", bone: "ground", art: "shadow" });
  // Wing drawing: a feathered blade along the bones (inner coverts on armX1, primaries on armX2).
  const wingArt = (w: typeof wF, fill: string) => {
    // The coverts: a rounded teardrop from the shoulder to the wrist (on armX1).
    const ax = w.wr[0] - w.sh[0], ay = w.wr[1] - w.sh[1], l = Math.hypot(ax, ay), ux = ax / l, uy = ay / l, nx = -uy, ny = ux;
    const at = (p: P, f: number, side: number): string => `${rr(p[0] + ux * f + nx * side)} ${rr(p[1] + uy * f + ny * side)}`;
    const wd = bry * 0.42;
    const inner = pathEl(`M${at(w.sh, -wd * 0.4, -wd * 0.2)} C${at(w.sh, l * 0.3, -wd * 1.05)} ${at(w.wr, -l * 0.1, -wd * 0.9)} ${at(w.wr, wd * 0.25, -wd * 0.55)} L${at(w.wr, wd * 0.2, wd * 0.75)} C${at(w.wr, -l * 0.2, wd * 1.25)} ${at(w.sh, l * 0.2, wd * 1.05)} ${at(w.sh, -wd * 0.4, -wd * 0.2)} Z`, `fill="${fill}" ${ink()}`);
    // The primaries: one pointed leaf from the wrist to the tip with two feather notches (on armX2).
    const bx = w.tip[0] - w.wr[0], by = w.tip[1] - w.wr[1], m = Math.hypot(bx, by), vx = bx / m, vy = by / m, mx = -vy, my = vx;
    const bt = (f: number, side: number): string => `${rr(w.wr[0] + vx * f + mx * side)} ${rr(w.wr[1] + vy * f + my * side)}`;
    const fw = bry * 0.36;
    let feathers = pathEl(`M${bt(-fw * 0.3, -fw * 0.75)} Q${bt(m * 0.55, -fw * 0.8)} ${bt(m, 0)} L${bt(m * 0.82, fw * 0.4)} L${bt(m * 0.66, fw * 0.55)} L${bt(m * 0.5, fw * 0.8)} Q${bt(m * 0.2, fw * 1.15)} ${bt(-fw * 0.3, fw * 0.75)} Z`, `fill="${fill}" ${ink()}`);
    feathers += pathEl(`M${bt(m * 0.82, fw * 0.4)} L${bt(m * 0.45, fw * 0.05)} M${bt(m * 0.66, fw * 0.55)} L${bt(m * 0.3, fw * 0.3)}`, `fill="none" ${ink(CRITTER_LINE * 0.8)}`);
    // Robot plates: a row of rivets along the coverts and one at the wrist.
    const bolts = plates ? [0.25, 0.5, 0.75].map((f) => rivet([w.sh[0] + ax * f, w.sh[1] + ay * f], Math.max(1.2, wd * 0.12))).join("") + rivet(w.wr, Math.max(1.2, wd * 0.14)) : "";
    return { inner: inner + bolts, feathers };
  };
  const wbArt = wingArt(wB, plates ? "palette(metalFar)" : "palette(wingFar)"), wfArt = wingArt(wF, plates ? "palette(metal)" : "palette(wing)");
  art.wingB2 = wbArt.feathers; art.wingB1 = wbArt.inner; art.wingF2 = wfArt.feathers; art.wingF1 = wfArt.inner;
  parts.push({ id: "wingB2", type: "rigid", bone: "armB2", art: "wingB2" }, { id: "wingB1", type: "rigid", bone: "armB1", art: "wingB1" });
  // Legs and toes.
  const toes = (side: "F" | "B", dx: number, fill: string) => {
    const a: P = [dx - s(1), -s(3)];
    return [0, 1].map((i) => pathEl(`M${rr(a[0])} ${rr(a[1])} l${rr(s(i ? 11 : 7))} ${rr(s(i ? 2 : 3))}`, `fill="none" stroke="palette(ink)" stroke-width="${rr(s(4.6) + W)}" stroke-linecap="round"`) + pathEl(`M${rr(a[0])} ${rr(a[1])} l${rr(s(i ? 11 : 7))} ${rr(s(i ? 2 : 3))}`, `fill="none" stroke="${fill}" stroke-width="${rr(s(4.6) - W * 0.4)}" stroke-linecap="round"`)).join("") +
      pathEl(`M${rr(a[0])} ${rr(a[1])} l${rr(-s(6))} ${rr(s(1.5))}`, `fill="none" stroke="palette(ink)" stroke-width="${rr(s(4) + W)}" stroke-linecap="round"`) + pathEl(`M${rr(a[0])} ${rr(a[1])} l${rr(-s(6))} ${rr(s(1.5))}`, `fill="none" stroke="${fill}" stroke-width="${rr(s(4) - W * 0.4)}" stroke-linecap="round"`) + (side ? "" : "");
  };
  const webbed = kind === "duck";
  const footArt = (side: "F" | "B", dx: number) => webbed
    ? pathEl(`M${rr(dx - s(4))} ${rr(-s(5))} L${rr(dx + s(14))} ${rr(-s(1))} L${rr(dx + s(12))} ${rr(s(1))} L${rr(dx - s(4))} ${rr(s(1))} Z`, `fill="palette(legs)" ${ink()}`)
    : toes(side, dx, "palette(legs)");
  art.footB = footArt("B", s(-6)); art.footF = footArt("F", s(4));
  const legW = Math.max(3, s(kind === "chicken" || kind === "duck" ? 6 : 4.5));
  // Piston legs (robot): a housing and a rod along the shank, from the knee to the ankle.
  const shank = (dx: number): [P, P] => [[dx + s(6), -legL * 0.6], [dx - s(1), -s(3)]];
  if (pistons) { art.legB = piston(...shank(s(-6)), legW * 1.4); art.legF = piston(...shank(s(4)), legW * 1.4); }
  const legPart = (side: "F" | "B") => (pistons ? { id: `leg${side}`, type: "rigid", bone: `leg${side}2`, art: `leg${side}` } : { id: `leg${side}`, type: "hose", bones: [`leg${side}2`], width: legW, fill: "palette(legs)", stroke: "palette(ink)", strokeWidth: W });
  parts.push(legPart("B"), { id: "footBArt", type: "rigid", bone: "footB", art: "footB" });
  // Tail feathers.
  const tw = s(kind === "chicken" ? 22 : kind === "owl" ? 14 : 12);
  art.tail = pathEl(`M${rr(tail0[0] + s(6))} ${rr(tail0[1] - tw * 0.5)} L${rr(tailTip[0])} ${rr(tailTip[1] - tw * (kind === "chicken" ? 1.6 : 0.7))} Q${rr(tailTip[0] - s(5))} ${rr(tailTip[1])} ${rr(tailTip[0])} ${rr(tailTip[1] + tw * 0.4)} L${rr(tail0[0] + s(6))} ${rr(tail0[1] + tw * 0.5)} Z`, `fill="palette(wing)" ${ink()}`);
  parts.push({ id: "tail", type: "rigid", bone: "tail1", art: "tail" });
  // Body and head (one outline), the belly.
  parts.push(legPart("F"), { id: "footFArt", type: "rigid", bone: "footF", art: "footF" });
  parts.push({ id: "torso", type: "hull", points: [{ bone: "hips", at: add(bc, [-brx * 0.35, 0]), r: bry * 0.9 }, { bone: "body", at: add(bc, [brx * 0.25, -bry * 0.05]), r: bry }, { bone: "body", at: add(neckTop, [0, bry * 0.15]), r: Math.min(bry * 0.6, hr * 0.8) }], fill: "palette(plume)", stroke: "palette(ink)", strokeWidth: W });
  parts.push({ id: "belly", type: "hull", points: [{ bone: "hips", at: add(bc, [-brx * 0.1, bry * 0.45]), r: bry * 0.45 }, { bone: "body", at: add(bc, [brx * 0.4, bry * 0.15]), r: bry * 0.55 }], fill: "palette(plume2)" });
  if (plates) {
    // A bolted chest plate with a vent.
    art.chestPlate = panel(add(bc, [brx * 0.42, -bry * 0.08]), bry * 0.62, bry * 0.55, { angle: -12, vent: true });
    parts.push({ id: "chestPlate", type: "rigid", bone: "body", art: "chestPlate" });
  }
  if (antenna) {
    const a = antennaArt(antBase, antTip, hr * 0.2);
    art.antenna = a.art; art.antennaGlow = a.glow;
    parts.push({ id: "antennaGlow", type: "rigid", bone: "antenna", art: "antennaGlow" }, { id: "antenna", type: "rigid", bone: "antenna", art: "antenna" });
  }
  if (crestC) {
    art.crest = pathEl(`M${rr(hc[0] - hr * 0.3)} ${rr(hc[1] - hr * 0.8)} Q${rr(hc[0] - hr * 0.9)} ${rr(hc[1] - hr * 1.7)} ${rr(hc[0] - hr * 0.1)} ${rr(hc[1] - hr * 1.6)} Q${rr(hc[0])} ${rr(hc[1] - hr * 1.25)} ${rr(hc[0] + hr * 0.3)} ${rr(hc[1] - hr * 0.9)} Z`, `fill="palette(crest)" ${ink()}`);
    parts.push({ id: "crest", type: "rigid", bone: "head", art: "crest" });
  }
  if (comb) {
    art.comb = [0, 1, 2].map((i) => circle([hc[0] - hr * 0.2 + i * hr * 0.32, hc[1] - hr * 0.95 + Math.abs(i - 1) * hr * 0.1], hr * 0.22, `fill="palette(comb)" ${ink()}`)).join("") +
      ellipse([beakBase[0] + bl * 0.1, beakBase[1] + bh * 1.3], hr * 0.16, hr * 0.28, `fill="palette(comb)" ${ink()}`);
    parts.push({ id: "comb", type: "rigid", bone: "head", art: "comb" });
  }
  art.head = outlined([circle(hc, hr), ...(sp.neck > 10 ? [ellipse(lerp(hc, neckTop, 0.6), hr * 0.62, hr * 0.8)] : [])], "palette(plume)");
  if (kind === "owl") art.head += ellipse(add(hc, [hr * 0.38, hr * 0.05]), hr * 0.55, hr * 0.62, `fill="palette(plume2)"`);
  // The upper beak: from the mouth line up over the base to the tip.
  art.beak = pathEl(`M${rr(beakBase[0] - bl * 0.1)} ${rr(beakBase[1])} Q${rr(beakBase[0] + bl * 0.1)} ${rr(beakBase[1] - bh * 1.15)} ${rr(beakBase[0] + bl * 0.55)} ${rr(beakBase[1] - bh * 0.45)} Q${rr(beakTip[0] - bl * 0.05)} ${rr(beakTip[1] - bh * (sp.flat ? 0.8 : 0.3))} ${rr(beakTip[0])} ${rr(beakTip[1])} L${rr(beakBase[0] - bl * 0.1)} ${rr(beakBase[1])} Z`, `fill="palette(beak)" ${ink()}`);
  const jm = jawMouth({ corner: [beakBase[0] - bl * 0.05, beakBase[1]], front: [beakTip[0] - bl * 0.04, beakTip[1] - bh * 0.02], chin: bh * 0.55, open: bh * 1.4, lift: bh * 0.25, teeth: false });
  const erx = hr * sp.eye * (look.eyes ?? 1) * 0.75, ery = erx * 1.2;
  const nearEye: P = add(hc, [hr * 0.22, -hr * 0.18]), farEye: P = add(nearEye, [erx * 1.4, -hr * 0.04]);
  const ep = ledEyes
    ? ledEyePair({ near: nearEye, far: farEye, rx: erx * 1.1, ry: erx * 1.1 })
    : eyePair({ near: nearEye, far: farEye, rx: erx, ry: ery, lid: "palette(plume)" });
  if (plates) art.headPlate = headPlate(hc, hr, -hr * 0.28);
  Object.assign(art, Object.fromEntries(Object.entries(ep.variants).map(([v, a]) => [`eye_${v}`, a])));
  art.pupils = ep.pupils; art.lids = ep.lids;
  const brows = browPair({ near: nearEye, far: farEye, rx: erx, ry: ery });
  parts.push(
    { id: "head", type: "rigid", bone: "head", art: "head" },
    ...(plates ? [{ id: "headPlate", type: "rigid", bone: "head", art: "headPlate" }] : []),
    { id: "mouth", type: "morph", bone: "head", base: jm.mouth.base, shapes: jm.mouth.shapes, fill: "palette(mouth)", stroke: "palette(ink)", strokeWidth: rr(W * 0.8) },
    { id: "tongue", type: "morph", bone: "head", base: jm.tongue.base, shapes: jm.tongue.shapes, fill: "palette(tongue)", clip: "mouth" },
    { id: "jaw", type: "morph", bone: "head", base: jm.jaw.base, shapes: jm.jaw.shapes, fill: "palette(beak)", stroke: "palette(ink)", strokeWidth: W },
    { id: "beak", type: "rigid", bone: "head", art: "beak" },
    { id: "eyes", type: "switch", bone: "head", variants: { open: "eye_open", wide: "eye_wide", closed: "eye_closed", happy: "eye_happy", half: "eye_half" }, default: "open" },
    { id: "pupils", type: "rigid", bone: "pupils", art: "pupils", visibleWhen: { part: "eyes", variant: ["open", "wide", "half"] } },
    { id: "lids", type: "rigid", bone: "head", art: "lids", visibleWhen: { part: "eyes", variant: "half" } },
    { id: "brows", type: "morph", bone: "head", base: brows.base, shapes: brows.shapes, fill: "none", stroke: "palette(ink)", strokeWidth: rr(W * 1.2) },
    { id: "wingF2", type: "rigid", bone: "armF2", art: "wingF2" },
    { id: "wingF1", type: "rigid", bone: "armF1", art: "wingF1" },
  );
  // ---------------------------------------------------------------- clips
  const legLen = legL;
  const walk = gait({ a: s(sp.walkA), lift: s(sp.walkA * 0.9), dur: kind === "duck" ? 0.6 : 0.46, bob: s(1.4), lean: 0, armSwing: 0, leg: legLen, foot: s(10), headLag: 0.1 }, false);
  // The head-bob of a walking bird: thrust forward, then held while the body catches up (twice a cycle).
  const wd = walk.duration;
  walk.tracks["bones.head.x"] = [[0, 0], [wd * 0.2, s(5)], [wd * 0.5, 0], [wd * 0.7, s(5)], [wd, 0]];
  if (kind === "duck") walk.tracks["bones.hips.rotation"] = [[0, -4], [wd * 0.25, 4], [wd * 0.5, -4], [wd * 0.75, 4], [wd, -4]];
  // The hop: both feet together, the whole bird off the ground (planted on each landing); the legs
  // crouch before take-off and on landing, tuck in the air; the tail flicks.
  const hd = 0.4, hb = 0.42;
  const hop = hopCycle({ dur: hd, a: s(sp.walkA * 1.5), duty: hb, height: legLen * 0.7 });
  const ht = (f: number) => rr(f * hd);
  hop.tracks["bones.hips.y"] = [[0, rr(legLen * 0.18)], [ht(hb * 0.5), rr(legLen * 0.05)], [ht(hb), rr(legLen * 0.15)], [ht(hb + 0.1), 0], [ht(0.92), 0], [ht(1), rr(legLen * 0.18)]];
  for (const f of ["footF", "footB"]) hop.tracks[`ik.${f}.y`] = [[0, rr(legLen * 0.18)], [ht(hb * 0.5), rr(legLen * 0.05)], [ht(hb), rr(legLen * 0.15)], [ht(hb + 0.18), rr(-legLen * 0.2)], [ht(0.88), 0], [ht(1), rr(legLen * 0.18)]];
  hop.tracks["bones.tail1.rotation"] = [[0, 8], [ht(hb), -6], [ht(0.75), 4], [ht(1), 8]];
  hop.tracks["bones.body.rotation"] = [[0, 6], [ht(hb), -6], [ht(0.8), 0], [ht(1), 6]];
  const run = gait({ a: s(sp.walkA * 1.7), lift: s(sp.walkA * 1.3), dur: 0.32, bob: s(3), lean: 12, armSwing: 0, leg: legLen, foot: s(10), flight: 0.25, heel: 0.3 }, false);
  run.tracks["bones.armF1.rotation"] = [[0, 0], [0.08, 35], [0.16, 0], [0.24, 35], [0.32, 0]];
  run.tracks["bones.armB1.rotation"] = [[0, 0], [0.08, 30], [0.16, 0], [0.24, 30], [0.32, 0]];
  const flapK = (lo: number, hi: number, d: number) => ({ "bones.armF1.rotation": [[0, lo], [d / 2, hi, "easeInOut"], [d, lo, "easeInOut"]], "bones.armB1.rotation": [[0, lo * 0.9], [d / 2, hi * 0.9, "easeInOut"], [d, lo * 0.9, "easeInOut"]], "bones.armF2.rotation": [[0, -10], [d / 2, 25], [d, -10]], "bones.armB2.rotation": [[0, -10], [d / 2, 25], [d, -10]] });
  const up = -legLen * 3.2;
  const clips: Record<string, unknown> = {
    idle: { duration: 2.4, loop: true, tracks: { "bones.head.rotation": [[0, 0], [0.5, 0], [0.56, -8, "step"], [1.3, -8], [1.36, 4, "step"], [2, 4], [2.06, 0, "step"], [2.4, 0]], "bones.tail1.rotation": [[0, 0], [1.2, 6], [2.4, 0]],
      ...(antenna ? { "parts.antennaGlow.opacity": [[0, 1], [0.6, 0.25], [1.2, 1], [1.8, 0.25], [2.4, 1]] } : {}) } },
    // Standing head-bob: the head thrusts forward, holds while the body settles, pulls back and holds (twice a cycle).
    bob: { duration: 0.9, loop: true, tracks: {
      "bones.head.x": [[0, 0], [0.07, s(7), "easeOut"], [0.38, s(7)], [0.45, 0, "easeOut"], [0.52, 0], [0.59, s(5), "easeOut"], [0.8, s(5)], [0.87, 0, "easeOut"], [0.9, 0]],
      "bones.head.rotation": [[0, 0], [0.07, 4], [0.38, 4], [0.45, -2], [0.52, -2], [0.59, 3], [0.8, 3], [0.87, 0], [0.9, 0]],
      "bones.body.rotation": [[0, 0], [0.2, 2], [0.45, 0], [0.65, 2], [0.9, 0]],
      "bones.tail1.rotation": [[0, 0], [0.45, 5], [0.9, 0]],
    } },
    turn: { duration: 0.24, tracks: { "bones.root.scaleX": [[0, 1], [0.1, 0.62, "easeIn"], [0.14, 0.62], [0.24, 1, "easeOut"]] } },
    walk, hop, run,
    flap: { duration: 0.36, loop: true, tracks: { ...flapK(10, 80, 0.36), "bones.hips.y": [[0, 0], [0.18, -3], [0.36, 0]] } },
    // Flying: up off the ground, level, the legs tucked, the wings beating (stride 0: it moves at the walk's speed).
    fly: { duration: 0.4, loop: true, stride: 0, tracks: { ...flapK(-30, 85, 0.4), "bones.hips.y": [[0, rr(up)], [0.2, rr(up - 8)], [0.4, rr(up)]], "bones.body.rotation": [[0, 20], [0.4, 20]], "bones.head.rotation": [[0, -20], [0.4, -20]], "ik.footF.y": [[0, rr(up + legLen * 0.5)], [0.4, rr(up + legLen * 0.5)]], "ik.footB.y": [[0, rr(up + legLen * 0.5)], [0.4, rr(up + legLen * 0.5)]], "ik.footF.x": [[0, rr(-legLen * 0.6)], [0.4, rr(-legLen * 0.6)]], "ik.footB.x": [[0, rr(-legLen * 0.6)], [0.4, rr(-legLen * 0.6)]], "bones.tail1.rotation": [[0, -10], [0.4, -10]] } },
    // Landing from the air: wings braking, feet reaching down, a bob on touchdown.
    land: { duration: 0.6, tracks: { ...flapK(20, 85, 0.3), "bones.hips.y": [[0, rr(-legLen * 1.5)], [0.4, 0, "easeIn"], [0.48, s(4)], [0.6, 0]] } },
    peck: { duration: 0.9, loop: true, tracks: { "bones.body.rotation": [[0, 0], [0.15, 40, "easeIn"], [0.3, 38], [0.38, 44], [0.46, 38], [0.6, 0, "easeOut"], [0.9, 0]], "bones.head.rotation": [[0, 0], [0.15, 25], [0.38, 32], [0.6, 0], [0.9, 0]], "bones.tail1.rotation": [[0, 0], [0.15, -25], [0.6, 0]] } },
    sing: { duration: 0.8, loop: true, tracks: { "bones.head.rotation": [[0, -18], [0.4, -12], [0.8, -18]], "parts.mouth.morph.C": [[0, 0.2], [0.2, 0.9], [0.4, 0.3], [0.6, 0.8], [0.8, 0.2]], "parts.jaw.morph.C": [[0, 0.2], [0.2, 0.9], [0.4, 0.3], [0.6, 0.8], [0.8, 0.2]], "parts.tongue.morph.C": [[0, 0.2], [0.2, 0.9], [0.4, 0.3], [0.6, 0.8], [0.8, 0.2]], "bones.body.rotation": [[0, -6], [0.8, -6]] } },
    talk: { duration: 0.8, loop: true, tracks: { "bones.head.rotation": [[0, 0], [0.2, -4], [0.4, 2], [0.6, -3], [0.8, 0]] } },
    jump: { duration: 0.7, tracks: { "bones.hips.y": [[0, 0], [0.12, s(5)], [0.35, rr(-legLen * 1.4), "easeOut"], [0.58, 0, "easeIn"], [0.64, s(4)], [0.7, 0]], ...flapK(5, 70, 0.7) } },
    wave: { duration: 1.2, tracks: { "bones.armF1.rotation": [[0, 0], [0.25, 80], [0.45, 55], [0.65, 80], [0.85, 55], [1.2, 0]], "bones.armF2.rotation": [[0, 0], [0.25, 30], [1, 30], [1.2, 0]] } },
  };
  const doc: ToonDoc = {
    format: "toon", version: 1, name: look.name,
    meta: { description: `${look.name}: a cartoon ${robo ? "robot " : ""}${kind} built by birdCharacter (profile facing right).`, kit: { builder: "birdCharacter", kind, ...(robo ? { robot: true } : {}) } },
    palette, art, skeleton: skeleton as never, parts: parts as never,
    anchors: {
      head: { bone: "head", at: [rr(hc[0]), rr(hc[1])] }, face: { bone: "head", at: [rr(hc[0] + hr * 0.5), rr(hc[1])] },
      mouth: { bone: "head", at: [rr(lerp(beakBase, beakTip, 0.6)[0]), rr(beakBase[1])] }, top: { bone: "head", at: [rr(hc[0]), rr(hc[1] - hr)] },
      eye: { bone: "head", at: [rr(nearEye[0]), rr(nearEye[1])] }, hand: { bone: "head", at: [rr(beakTip[0]), rr(beakTip[1])] }, handB: { bone: "handB", at: [rr(wB.tip[0]), rr(wB.tip[1])] },
      hip: { bone: "hips", at: [0, rr(hipY + bry * 0.25)] },
    },
    ik: [{ id: "footF", bones: ["legF1", "legF2"], bend: -1 }, { id: "footB", bones: ["legB1", "legB2"], bend: -1 }],
    physics: [{ type: "spring", bones: ["tail1"], stiffness: 0.5, damping: 0.35 }, { type: "jiggle", bone: "body", stiffness: 0.6, damping: 0.4, translate: 0.2, squash: 0.2 },
      ...(antenna ? [{ type: "spring", bones: ["antenna"], stiffness: 0.35, damping: 0.2 }] : [])] as never,
    controls: {
      emotion: critterEmotions({ head: "head", mouths: ["mouth", "tongue", "jaw"], brows: true, tail: { bone: "tail1", up: -12 } }),
      look: { type: "aim", targets: [{ bone: "head", weight: 0.6, mode: "rotate", forward: 0, maxAngle: 35 }, { bone: "pupils", mode: "translate", radius: rr(erx * 0.35) }] },
      mouth: { type: "viseme", part: ["mouth", "tongue", "jaw"] },
    } as never,
    behaviors: [
      { type: "blink", id: "blink", part: "eyes", open: "open", closed: "closed", interval: [1.6, 4], duration: 0.12 },
      { type: "breathe", id: "breathe", bone: "body", amount: 0.02, period: 1.6 },
    ] as never,
    clips: {} as never,
  };
  (doc.controls as Record<string, { targets: { forward: number }[] }>).look.targets[0].forward = aimForward(doc.skeleton as never, "head", 0);
  doc.clips = fitClips(clips, doc) as never;
  return doc;
}

// ------------------------------------------------------------------ blob

export interface BlobLook {
  name: string;
  /** Body colour, and the belly / cheeks (default a light tone). */
  color: string;
  color2?: string;
  /** Body height (default 150) and width as a fraction of it (default 0.9). */
  height?: number;
  width?: number;
  /** Stubby arms (default true). */
  arms?: boolean;
  /** Antennae on top (their colour; `true`: the body's). */
  antennae?: string | boolean;
  /** One big eye instead of two. */
  cyclops?: boolean;
  /** Spots on the body (their colour). */
  spots?: string;
  /** Little horns (their colour). */
  horns?: string;
  /** How wobbly the jelly is (0..1, default 0.6). */
  wobble?: number;
  /** A robot trim (`true` or a `RobotTrim`): LED eyes, a bolted chest plate with a vent, antennae with LED bulbs. */
  robot?: RobotOption;
}

/**
 * A jelly creature facing the camera (an original monster template): the body a soft hull over three
 * points that squashes and stretches, the face on its upper half (two eyes or one, brows, a wide
 * mouth with teeth and tongue), optional stubby arms (`armF1 armF2 handF`…) and antennae on springs.
 * It hops (`walk`, `run`: the body planted on each landing), bounces, jumps, waves, talks.
 */
export function blobCharacter(look: BlobLook): ToonDoc {
  const H = look.height ?? 150, Wd = H * (look.width ?? 0.9) / 2;
  const W = CRITTER_LINE;
  const c2 = look.color2 ?? mix(look.color, "#fff8ec", 0.55);
  const robo = robotTrim(look.robot);
  const roboAntennae = !!robo?.antenna;
  const hasAntennae = !!look.antennae || roboAntennae;
  const palette: Record<string, string> = {
    ink: CRITTER_INK, body: look.color, bodyFar: shade(look.color, 0.85), body2: c2, mouth: "#5a2028", tongue: "#e86a7a", teeth: "#ffffff",
    ...(look.spots ? { spots: look.spots } : {}), ...(look.horns ? { horn: look.horns } : {}),
    ...(hasAntennae ? { antenna: !look.antennae || look.antennae === true ? look.color : look.antennae } : {}),
    ...(robo ? robotPalette(robo) : {}),
  };
  const base: P = [0, -H * 0.28], mid: P = [0, -H * 0.5], top: P = [0, -H * 0.74];
  const arms = look.arms ?? true;
  const shL: P = [-Wd * 0.95, -H * 0.4], shR: P = [Wd * 0.95, -H * 0.4];
  const skeleton: Record<string, unknown>[] = [
    { id: "root" },
    { id: "ground", from: [0, 0] },
    { id: "hips", parent: "root", from: [0, 0], to: base, mass: 2 },
    { id: "body", parent: "hips", from: base, to: mid, mass: 2 },
    { id: "head", parent: "body", from: mid, to: top, mass: 1.5 },
    { id: "pupils", parent: "head", from: [0, -H * 0.6] },
    ...(arms ? [
      { id: "armB1", parent: "hips", from: shL, to: add(shL, [-H * 0.1, H * 0.08]), mass: 0.3 },
      { id: "armB2", parent: "armB1", from: add(shL, [-H * 0.1, H * 0.08]), to: add(shL, [-H * 0.14, H * 0.2]), mass: 0.3 },
      { id: "handB", parent: "armB2", from: add(shL, [-H * 0.14, H * 0.2]) },
      { id: "armF1", parent: "hips", from: shR, to: add(shR, [H * 0.1, H * 0.08]), mass: 0.3 },
      { id: "armF2", parent: "armF1", from: add(shR, [H * 0.1, H * 0.08]), to: add(shR, [H * 0.14, H * 0.2]), mass: 0.3 },
      { id: "handF", parent: "armF2", from: add(shR, [H * 0.14, H * 0.2]) },
    ] : []),
    ...(hasAntennae ? [
      { id: "antennaL", parent: "head", from: [-Wd * 0.35, -H * 0.92], to: [-Wd * 0.6, -H * 1.18], mass: 0.2 },
      { id: "antennaR", parent: "head", from: [Wd * 0.35, -H * 0.92], to: [Wd * 0.6, -H * 1.18], mass: 0.2 },
    ] : []),
  ];
  const art: Record<string, string> = {};
  const parts: Record<string, unknown>[] = [];
  art.shadow = ellipse([0, 0], Wd * 1.1, H * 0.05, `fill="#000000" opacity="0.16"`);
  parts.push({ id: "shadow", type: "rigid", bone: "ground", art: "shadow" });
  if (roboAntennae) {
    for (const side of ["L", "R"]) {
      const sx = side === "L" ? -1 : 1;
      const a = antennaArt([sx * Wd * 0.35, -H * 0.9], [sx * Wd * 0.6, -H * 1.18], H * 0.045);
      art[`antenna${side}`] = a.art; art[`antennaGlow${side}`] = a.glow;
      parts.push({ id: `antennaGlow${side}`, type: "rigid", bone: `antenna${side}`, art: `antennaGlow${side}` }, { id: `antenna${side}`, type: "rigid", bone: `antenna${side}`, art: `antenna${side}` });
    }
  } else if (look.antennae) {
    for (const side of ["L", "R"]) {
      const sx = side === "L" ? -1 : 1;
      art[`antenna${side}`] = pathEl(`M${rr(sx * Wd * 0.35)} ${rr(-H * 0.9)} Q${rr(sx * Wd * 0.4)} ${rr(-H * 1.1)} ${rr(sx * Wd * 0.6)} ${rr(-H * 1.18)}`, `fill="none" ${ink(W * 2.2)}`) + pathEl(`M${rr(sx * Wd * 0.35)} ${rr(-H * 0.9)} Q${rr(sx * Wd * 0.4)} ${rr(-H * 1.1)} ${rr(sx * Wd * 0.6)} ${rr(-H * 1.18)}`, `fill="none" stroke="palette(antenna)" stroke-width="${rr(W)}" stroke-linecap="round"`) +
        circle([sx * Wd * 0.6, -H * 1.18], H * 0.05, `fill="palette(antenna)" ${ink()}`);
      parts.push({ id: `antenna${side}`, type: "rigid", bone: `antenna${side}`, art: `antenna${side}` });
    }
  }
  if (look.horns) {
    art.horns = [-1, 1].map((sx) => pathEl(`M${rr(sx * Wd * 0.25)} ${rr(-H * 0.93)} Q${rr(sx * Wd * 0.3)} ${rr(-H * 1.1)} ${rr(sx * Wd * 0.5)} ${rr(-H * 1.12)} Q${rr(sx * Wd * 0.45)} ${rr(-H * 1)} ${rr(sx * Wd * 0.48)} ${rr(-H * 0.88)} Z`, `fill="palette(horn)" ${ink()}`)).join("");
    parts.push({ id: "horns", type: "rigid", bone: "head", art: "horns" });
  }
  if (arms) {
    for (const side of ["B", "F"]) {
      const sh = side === "B" ? shL : shR, sx = side === "B" ? -1 : 1;
      parts.push({ id: `arm${side}`, type: "hose", bones: [`arm${side}1`, `arm${side}2`], width: [H * 0.09, H * 0.075, H * 0.07], fill: "palette(body)", stroke: "palette(ink)", strokeWidth: W });
      art[`hand${side}`] = circle(add(sh, [sx * H * 0.14, H * 0.2]), H * 0.06, `fill="palette(body)" ${ink()}`);
      parts.push({ id: `hand${side}`, type: "rigid", bone: `hand${side}`, art: `hand${side}` });
    }
  }
  // The body: wide at the bottom, round at the top.
  parts.push({ id: "torso", type: "hull", points: [
    { bone: "hips", at: [-Wd * 0.55, -H * 0.2], r: H * 0.2 }, { bone: "hips", at: [Wd * 0.55, -H * 0.2], r: H * 0.2 },
    { bone: "body", at: [0, -H * 0.45], r: Wd * 0.98 }, { bone: "head", at: [0, -H * 0.66], r: Wd * 0.82 },
  ], fill: "palette(body)", stroke: "palette(ink)", strokeWidth: W });
  parts.push({ id: "belly", type: "hull", points: [{ bone: "hips", at: [0, -H * 0.22], r: H * 0.16 }, { bone: "body", at: [0, -H * 0.32], r: Wd * 0.55 }], fill: "palette(body2)" });
  if (robo?.plates) {
    art.chestPlate = panel([0, -H * 0.27], Wd * 0.7, H * 0.17, { vent: true });
    parts.push({ id: "chestPlate", type: "rigid", bone: "body", art: "chestPlate" });
  }
  if (look.spots) {
    art.spots = [[-0.55, -0.62, 0.1], [0.62, -0.5, 0.07], [-0.4, -0.85, 0.06], [0.45, -0.82, 0.08]].map(([x, y, rad]) => circle([x * Wd, y * H], rad * H, `fill="palette(spots)"`)).join("");
    parts.push({ id: "spots", type: "rigid", bone: "head", art: "spots" });
  }
  // Face.
  const eyeY = -H * 0.66;
  const erx = look.cyclops ? Wd * 0.34 : Wd * 0.2, ery = erx * 1.15;
  const ep = robo?.eyes
    ? (look.cyclops
      ? ledEyePair({ near: [0, eyeY], far: [0, eyeY], rx: erx, ry: erx, farScale: [1, 1], look: [0, 0] })
      : ledEyePair({ near: [-Wd * 0.26, eyeY], far: [Wd * 0.26, eyeY], rx: erx, ry: erx, farScale: [1, 1], look: [0, 0] }))
    : look.cyclops
    ? eyePair({ near: [0, eyeY], far: [0, eyeY], rx: erx, ry: ery, farScale: [1, 1], look: [0, 0.05], lid: "palette(body)" })
    : eyePair({ near: [-Wd * 0.26, eyeY], far: [Wd * 0.26, eyeY], rx: erx, ry: ery, farScale: [1, 1], look: [0, 0.05], lid: "palette(body)" });
  Object.assign(art, Object.fromEntries(Object.entries(ep.variants).map(([v, a]) => [`eye_${v}`, a])));
  art.pupils = ep.pupils; art.lids = ep.lids;
  const brows = browPair(look.cyclops ? { near: [-erx * 0.5, eyeY], far: [erx * 0.5, eyeY], rx: erx * 0.6, ry: ery } : { near: [-Wd * 0.26, eyeY], far: [Wd * 0.26, eyeY], rx: erx, ry: ery });
  const mw = Wd * 0.42, my = -H * 0.47;
  const fm = frontMouth([-mw, my], [mw, my], H / 120);
  parts.push(
    { id: "mouth", type: "morph", bone: "head", base: fm.mouth.base, shapes: fm.mouth.shapes, fill: "palette(mouth)", stroke: "palette(ink)", strokeWidth: rr(W * 0.9) },
    { id: "teeth", type: "morph", bone: "head", base: fm.teeth.base, shapes: fm.teeth.shapes, fill: "palette(teeth)", clip: "mouth" },
    { id: "tongue", type: "morph", bone: "head", base: fm.tongue.base, shapes: fm.tongue.shapes, fill: "palette(tongue)", clip: "mouth" },
    { id: "eyes", type: "switch", bone: "head", variants: { open: "eye_open", wide: "eye_wide", closed: "eye_closed", happy: "eye_happy", half: "eye_half" }, default: "open" },
    { id: "pupils", type: "rigid", bone: "pupils", art: "pupils", visibleWhen: { part: "eyes", variant: ["open", "wide", "half"] } },
    { id: "lids", type: "rigid", bone: "head", art: "lids", visibleWhen: { part: "eyes", variant: "half" } },
    { id: "brows", type: "morph", bone: "head", base: brows.base, shapes: brows.shapes, fill: "none", stroke: "palette(ink)", strokeWidth: rr(W * 1.3) },
  );
  // ---------------------------------------------------------------- clips
  const wob = look.wobble ?? 0.6;
  const walk = hopCycle({ dur: 0.62, a: H * 0.16, duty: 0.4, height: H * 0.18, squash: "body", amount: 0.12 + 0.12 * wob });
  const run = hopCycle({ dur: 0.46, a: H * 0.28, duty: 0.3, height: H * 0.28, squash: "body", amount: 0.14 + 0.14 * wob });
  for (const c of [walk, run]) {
    c.tracks["bones.head.rotation"] = [[0, 0], [c.duration * 0.6, -4], [c.duration, 0]];
    if (arms) {
      c.tracks["bones.armF1.rotation"] = [[0, 10], [c.duration * 0.6, -50], [c.duration, 10]];
      c.tracks["bones.armB1.rotation"] = [[0, -10], [c.duration * 0.6, 50], [c.duration, -10]];
    }
  }
  const sq = (pairs: [number, number][]) => pairs.map(([t, v]) => [t, rr(v)]);
  const clips: Record<string, unknown> = {
    idle: { duration: 2.4, loop: true, tracks: { "bones.body.squash": sq([[0, 0], [1.2, -0.03 * (1 + wob)], [2.4, 0]]), "bones.head.rotation": [[0, 0], [0.8, -3], [1.6, 3], [2.4, 0]],
      ...(roboAntennae ? Object.fromEntries(["L", "R"].map((sd, i) => [`parts.antennaGlow${sd}.opacity`, i ? [[0, 0.25], [0.6, 1], [1.2, 0.25], [1.8, 1], [2.4, 0.25]] : [[0, 1], [0.6, 0.25], [1.2, 1], [1.8, 0.25], [2.4, 1]]])) : {}) } },
    turn: { duration: 0.24, tracks: { "bones.root.scaleX": [[0, 1], [0.1, 0.62, "easeIn"], [0.14, 0.62], [0.24, 1, "easeOut"]] } },
    walk, run, hop: walk,
    bounce: { ...hopCycle({ dur: 0.6, a: 0, duty: 0.4, height: H * 0.22, squash: "body", amount: 0.2 }), stride: 0 },
    jump: { duration: 1, tracks: { "bones.body.squash": sq([[0, 0], [0.2, -0.3], [0.32, 0.3], [0.6, 0], [0.74, -0.32], [0.86, 0.08], [1, 0]]), "bones.root.y": sq([[0, 0], [0.24, 0], [0.48, -H * 0.6], [0.72, 0, ], [1, 0]]) } },
    squish: { duration: 0.8, tracks: { "bones.body.squash": sq([[0, 0], [0.15, -0.45], [0.45, -0.45], [0.6, 0.15], [0.8, 0]]) } },
    // Melting into a puddle (held), e.g. sad or relieved.
    melt: { duration: 1.2, tracks: { "bones.body.squash": sq([[0, 0], [1, -0.6], [1.2, -0.6]]), "bones.head.squash": sq([[0, 0], [1, -0.3], [1.2, -0.3]]) } },
    talk: { duration: 0.8, loop: true, tracks: { "bones.head.rotation": [[0, 0], [0.2, -3], [0.4, 2], [0.6, -2], [0.8, 0]], "bones.body.squash": sq([[0, 0], [0.4, -0.04], [0.8, 0]]) } },
    shake: { duration: 0.8, tracks: { "bones.body.rotation": [[0, 0], [0.1, 8], [0.2, -8], [0.3, 8], [0.4, -8], [0.5, 4], [0.65, 0]] } },
    ...(arms ? {
      wave: { duration: 1.2, tracks: { "bones.armF1.rotation": [[0, 0], [0.25, -130], [0.45, -105], [0.65, -130], [0.85, -105], [1.2, 0]], "bones.armF2.rotation": [[0, 0], [0.25, -20], [1, -20], [1.2, 0]] } },
      cheer: { duration: 1, tracks: { "bones.armF1.rotation": [[0, 0], [0.25, -150], [0.75, -150], [1, 0]], "bones.armB1.rotation": [[0, 0], [0.25, 150], [0.75, 150], [1, 0]], "bones.body.squash": sq([[0, 0], [0.25, 0.12], [0.75, 0.12], [1, 0]]) } },
    } : {}),
  };
  const doc: ToonDoc = {
    format: "toon", version: 1, name: look.name,
    meta: { description: `${look.name}: a ${robo ? "robot " : ""}jelly creature built by blobCharacter (facing the camera).`, kit: { builder: "blobCharacter", ...(robo ? { robot: true } : {}) } },
    palette, art, skeleton: skeleton as never, parts: parts as never,
    anchors: {
      head: { bone: "head", at: [0, rr(eyeY)] }, face: { bone: "head", at: [0, rr(eyeY)] }, mouth: { bone: "head", at: [0, rr(my)] }, top: { bone: "head", at: [0, rr(-H * 0.95)] },
      eye: { bone: "head", at: [0, rr(eyeY)] },
      ...(arms ? { hand: { bone: "handF", at: add(shR, [H * 0.14, H * 0.2]) }, handB: { bone: "handB", at: add(shL, [-H * 0.14, H * 0.2]) } } : { hand: { bone: "head", at: [0, rr(my)] } }),
      hip: { bone: "hips", at: [0, rr(-H * 0.2)] },
    },
    ik: [],
    physics: [
      { type: "jiggle", bone: "head", stiffness: 0.45 - 0.2 * wob, damping: 0.25, translate: 0.35, squash: 0.5 * wob + 0.1 },
      ...(hasAntennae ? [{ type: "spring", bones: ["antennaL"], stiffness: 0.4, damping: 0.25 }, { type: "spring", bones: ["antennaR"], stiffness: 0.4, damping: 0.25 }] : []),
      ...(arms ? [{ type: "spring", bones: ["armF2"], stiffness: 0.55, damping: 0.4 }, { type: "spring", bones: ["armB2"], stiffness: 0.55, damping: 0.4 }] : []),
    ] as never,
    controls: {
      emotion: critterEmotions({ head: "head", mouths: ["mouth", "teeth", "tongue"], brows: true, extra: { sad: { "bones.body.squash": -0.12 }, joy: { "bones.body.squash": 0.08 }, scared: { "bones.body.squash": -0.08, "bones.head.rotation": 0 } } }),
      look: { type: "aim", targets: [{ bone: "pupils", mode: "translate", radius: rr(erx * 0.4) }] },
      mouth: { type: "viseme", part: ["mouth", "teeth", "tongue"] },
    } as never,
    behaviors: [
      { type: "blink", id: "blink", part: "eyes", open: "open", closed: "closed", interval: [2, 4.6], duration: 0.14 },
      { type: "breathe", id: "breathe", bone: "body", amount: 0.025, period: 2.4 },
    ] as never,
    clips: {} as never,
  };
  doc.clips = fitClips(clips, doc) as never;
  return doc;
}
