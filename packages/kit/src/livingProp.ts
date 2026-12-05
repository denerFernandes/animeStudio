/**
 * Living props: an everyday object with a face and stubby limbs — a talking teapot, a mug, a table
 * lamp, a cardboard box, a tin can — built from a short description, like `cartoonCharacter(look)`
 * builds a person. It stands three-quarter towards the right (the face turned a little to the way it
 * walks), with the kit's bone names (`hips body head`, arms `armF1 armF2 handF` / `armB…`, legs on the
 * `footF` / `footB` IK chains), so it takes the same controls (`emotion`, `look`, `mouth` with lip
 * sync), plays in scenes with `walkTo` (a bouncy two-bounce `walk`, a `hop` with the feet together, a
 * `run`) and works with the director (measure it with `critterInfo`).
 */
import type { ToonDoc } from "@anime-studio/core";
import { CRITTER_INK, CRITTER_LINE, add, browPair, circle, critterEmotions, ellipse, eyePair, frontMouth, ink, outlined, pathEl, rr } from "./critter";
import { fitClips, hopCycle } from "./creature";
import { type P, gait } from "./rig";
import { mix, shade } from "./util";

export type LivingPropKind = "teapot" | "mug" | "lamp" | "box" | "can";

export interface LivingPropLook {
  name: string;
  kind: LivingPropKind;
  /** Main colour (the pot, the mug, the lamp's shade, the box, the can). */
  color: string;
  /** Second colour: the lid / knob, the lamp's base, the can's label, the box's tape (default derived). */
  color2?: string;
  /** Limb colour (default the ink colour: thin cartoon "rubber hose" limbs). */
  limbs?: string;
  /** Shoe colour (default a darker tone of `color2`). */
  shoes?: string;
  /** Body height in px without the legs (default by kind, about 130). */
  height?: number;
  /** Rosy cheeks (default true). */
  cheeks?: boolean;
  /** Steam from the spout or the mug (teapot, mug; default false). */
  steam?: boolean;
}

interface PropSpec { h: number; w: number; legs: number; arm: number }
const PROPS: Record<LivingPropKind, PropSpec> = {
  teapot: { h: 110, w: 70, legs: 44, arm: 42 },
  mug: { h: 110, w: 52, legs: 44, arm: 40 },
  lamp: { h: 180, w: 66, legs: 40, arm: 44 },
  box: { h: 110, w: 60, legs: 44, arm: 42 },
  can: { h: 128, w: 44, legs: 44, arm: 40 },
};

export function livingPropCharacter(look: LivingPropLook): ToonDoc {
  const sp = PROPS[look.kind];
  const k = (look.height ?? sp.h) / sp.h;
  const H = sp.h * k, Wd = sp.w * k, L = sp.legs * k, A = sp.arm * k;
  const W = CRITTER_LINE;
  const c2 = look.color2 ?? (look.kind === "lamp" ? "#7a6a5c" : look.kind === "can" ? "#f4ede0" : look.kind === "box" ? "#d9b26a" : shade(look.color, 0.75));
  const limbs = look.limbs ?? CRITTER_INK;
  const palette: Record<string, string> = {
    ink: CRITTER_INK, body: look.color, bodyDark: shade(look.color, 0.82), body2: c2, limbs, shoes: look.shoes ?? shade(mix(c2, "#3a2a26", 0.5), 0.9),
    mouth: "#5a2028", tongue: "#e86a7a", teeth: "#ffffff", cheek: "#f08a8a", glow: "#fff2b0",
  };
  // Proportions: the body's bottom at the hips (y = −L), its top at y = −L − hb; a lid / shade (`head`) above.
  const lamp = look.kind === "lamp";
  const hb = lamp ? H * 0.42 : look.kind === "teapot" ? H * 0.78 : H * 0.92; // the face-carrying body
  const bot = -L, top = -L - hb, mid = (bot + top) / 2;
  // Face on the body (on the lamp, the shade): turned a little to the right.
  const faceC: P = lamp ? [Wd * 0.12, -L - H * 0.75] : [Wd * 0.14, mid - hb * 0.08];
  const shoulderY = lamp ? -L - H * 0.3 : mid + hb * 0.08;
  const shF: P = [Wd * (lamp ? 0.2 : 0.94), shoulderY], shB: P = [-Wd * (lamp ? 0.2 : 0.94), shoulderY];
  const legBones = (side: "F" | "B", x: number) => {
    const hip: P = [x, bot - 2], knee: P = [x + 2 * k, bot + L * 0.5], ankle: P = [x, -6 * k];
    return [
      { id: `leg${side}1`, parent: "hips", from: hip, to: knee },
      { id: `leg${side}2`, parent: `leg${side}1`, from: knee, to: ankle },
      { id: `foot${side}`, parent: `leg${side}2`, from: ankle, to: [x + 14 * k, -6 * k] as P, inheritRotation: false },
    ];
  };
  const armBones = (side: "F" | "B", sh: P, dir: number) => {
    const el: P = add(sh, [dir * A * 0.25, A * 0.45]), wr: P = add(sh, [dir * A * 0.3, A * 0.92]);
    return [
      { id: `arm${side}1`, parent: "body", from: sh, to: el, mass: 0.3 },
      { id: `arm${side}2`, parent: `arm${side}1`, from: el, to: wr, mass: 0.3 },
      { id: `hand${side}`, parent: `arm${side}2`, from: wr, to: add(wr, [dir * 3 * k, 8 * k]) },
    ];
  };
  const headFrom: P = [0, lamp ? -L - H * 0.55 : top];
  const headTo: P = [0, lamp ? -L - H : top - H * 0.2];
  const skeleton = [
    { id: "root" },
    { id: "ground", from: [0, 0] },
    { id: "hips", parent: "root", from: [0, bot], to: [0, mid], mass: 2 },
    { id: "body", parent: "hips", from: [0, bot], to: [0, top], mass: 2 },
    { id: "head", parent: "body", from: headFrom, to: headTo, mass: 0.8 },
    { id: "pupils", parent: lamp ? "head" : "body", from: faceC },
    ...armBones("B", shB, -1),
    ...legBones("B", -Wd * 0.22),
    ...legBones("F", Wd * 0.22),
    ...armBones("F", shF, 1),
  ];
  const art: Record<string, string> = {};
  const parts: Record<string, unknown>[] = [];
  art.shadow = ellipse([0, 0], Wd * 0.95, 6 * k, `fill="#000000" opacity="0.16"`);
  parts.push({ id: "shadow", type: "rigid", bone: "ground", art: "shadow" });
  // Limbs: thin hoses with round gloves and shoes.
  const limbW = Math.max(4, 6.5 * k);
  const shoe = (x: number) => pathEl(`M${rr(x - 7 * k)} ${rr(-1 * k)} Q${rr(x - 8 * k)} ${rr(-13 * k)} ${rr(x + 4 * k)} ${rr(-12 * k)} Q${rr(x + 17 * k)} ${rr(-10 * k)} ${rr(x + 18 * k)} ${rr(-1 * k)} Z`, `fill="palette(shoes)" ${ink()}`);
  const glove = (p: P) => circle(p, 7.5 * k, `fill="#ffffff" ${ink()}`);
  const limbParts = (side: "F" | "B") => {
    const x = side === "F" ? Wd * 0.22 : -Wd * 0.22;
    art[`shoe${side}`] = shoe(x);
    return [
      { id: `leg${side}`, type: "hose", bones: [`leg${side}1`, `leg${side}2`], width: limbW, fill: "palette(limbs)", stroke: "palette(ink)", strokeWidth: rr(W * 0.6) },
      { id: `shoe${side}Art`, type: "rigid", bone: `foot${side}`, art: `shoe${side}` },
    ];
  };
  const armParts = (side: "F" | "B", sh: P, dir: number) => {
    art[`glove${side}`] = glove(add(sh, [dir * A * 0.3, A * 0.92]));
    return [
      { id: `arm${side}`, type: "hose", bones: [`arm${side}1`, `arm${side}2`], width: limbW, fill: "palette(limbs)", stroke: "palette(ink)", strokeWidth: rr(W * 0.6) },
      { id: `hand${side}`, type: "rigid", bone: `hand${side}`, art: `glove${side}` },
    ];
  };
  parts.push(...armParts("B", shB, -1), ...limbParts("B"), ...limbParts("F"));
  // ---------------------------------------------------------------- the object
  const cx = 0;
  if (look.kind === "teapot") {
    const r = hb / 2, c: P = [cx, mid];
    art.spout = pathEl(`M${rr(Wd * 0.7)} ${rr(mid + r * 0.35)} Q${rr(Wd * 1.05)} ${rr(mid + r * 0.2)} ${rr(Wd * 1.18)} ${rr(mid - r * 0.75)} L${rr(Wd * 1.32)} ${rr(mid - r * 0.82)} L${rr(Wd * 1.28)} ${rr(mid - r * 0.6)} Q${rr(Wd * 1.12)} ${rr(mid + r * 0.55)} ${rr(Wd * 0.72)} ${rr(mid + r * 0.75)} Z`, `fill="palette(body)" ${ink()}`);
    art.handle = pathEl(`M${rr(-Wd * 0.8)} ${rr(mid - r * 0.5)} C${rr(-Wd * 1.4)} ${rr(mid - r * 0.7)} ${rr(-Wd * 1.4)} ${rr(mid + r * 0.6)} ${rr(-Wd * 0.85)} ${rr(mid + r * 0.45)}`, `fill="none" stroke="palette(ink)" stroke-width="${rr(10 * k + W * 2)}" stroke-linecap="round"`) +
      pathEl(`M${rr(-Wd * 0.8)} ${rr(mid - r * 0.5)} C${rr(-Wd * 1.4)} ${rr(mid - r * 0.7)} ${rr(-Wd * 1.4)} ${rr(mid + r * 0.6)} ${rr(-Wd * 0.85)} ${rr(mid + r * 0.45)}`, `fill="none" stroke="palette(body)" stroke-width="${rr(10 * k)}" stroke-linecap="round"`);
    art.body = outlined([ellipse(c, Wd, r), ellipse([cx, bot - 3 * k], Wd * 0.6, 6 * k)], "palette(body)") +
      pathEl(`M${rr(-Wd * 0.96)} ${rr(mid - r * 0.3)} Q${rr(cx)} ${rr(mid - r * 0.05)} ${rr(Wd * 0.96)} ${rr(mid - r * 0.3)}`, `fill="none" stroke="palette(bodyDark)" stroke-width="${rr(5 * k)}"`) +
      ellipse([cx, top + 3 * k], Wd * 0.5, 7 * k, `fill="palette(body2)" ${ink()}`);
    art.lid = outlined([pathEl(`M${rr(-Wd * 0.48)} ${rr(top + 2 * k)} Q${rr(cx)} ${rr(top - H * 0.2)} ${rr(Wd * 0.48)} ${rr(top + 2 * k)} Z`), circle([cx, top - H * 0.17], 7 * k)], "palette(body2)");
    parts.push({ id: "handle", type: "rigid", bone: "body", art: "handle" }, { id: "torso", type: "rigid", bone: "body", art: "body" }, { id: "spout", type: "rigid", bone: "body", art: "spout" }, { id: "lid", type: "rigid", bone: "head", art: "lid" });
  } else if (look.kind === "mug") {
    art.handle = pathEl(`M${rr(-Wd * 0.95)} ${rr(top + hb * 0.25)} C${rr(-Wd * 1.6)} ${rr(top + hb * 0.2)} ${rr(-Wd * 1.6)} ${rr(top + hb * 0.75)} ${rr(-Wd * 0.95)} ${rr(top + hb * 0.72)}`, `fill="none" stroke="palette(ink)" stroke-width="${rr(12 * k + W * 2)}" stroke-linecap="round"`) +
      pathEl(`M${rr(-Wd * 0.95)} ${rr(top + hb * 0.25)} C${rr(-Wd * 1.6)} ${rr(top + hb * 0.2)} ${rr(-Wd * 1.6)} ${rr(top + hb * 0.75)} ${rr(-Wd * 0.95)} ${rr(top + hb * 0.72)}`, `fill="none" stroke="palette(body)" stroke-width="${rr(12 * k)}" stroke-linecap="round"`);
    art.body = pathEl(`M${rr(-Wd)} ${rr(top)} L${rr(-Wd * 0.92)} ${rr(bot - 6 * k)} Q${rr(-Wd * 0.9)} ${rr(bot)} ${rr(-Wd * 0.7)} ${rr(bot)} L${rr(Wd * 0.7)} ${rr(bot)} Q${rr(Wd * 0.9)} ${rr(bot)} ${rr(Wd * 0.92)} ${rr(bot - 6 * k)} L${rr(Wd)} ${rr(top)} Z`, `fill="palette(body)" ${ink()}`) +
      pathEl(`M${rr(-Wd * 0.97)} ${rr(top + hb * 0.12)} L${rr(Wd * 0.97)} ${rr(top + hb * 0.12)}`, `fill="none" stroke="palette(body2)" stroke-width="${rr(6 * k)}"`);
    art.rim = ellipse([cx, top], Wd, 8 * k, `fill="palette(body2)" ${ink()}`) + ellipse([cx, top + 1 * k], Wd * 0.82, 5 * k, `fill="#6a4030"`);
    parts.push({ id: "handle", type: "rigid", bone: "body", art: "handle" }, { id: "torso", type: "rigid", bone: "body", art: "body" }, { id: "lid", type: "rigid", bone: "head", art: "rim" });
  } else if (look.kind === "box") {
    const d = Wd * 0.35; // the side face, in perspective (the box turned towards the right)
    art.body = pathEl(`M${rr(-Wd)} ${rr(top)} L${rr(Wd - d)} ${rr(top)} L${rr(Wd - d)} ${rr(bot)} L${rr(-Wd)} ${rr(bot)} Z`, `fill="palette(body)" ${ink()}`) +
      pathEl(`M${rr(Wd - d)} ${rr(top)} L${rr(Wd)} ${rr(top - d * 0.5)} L${rr(Wd)} ${rr(bot - d * 0.5)} L${rr(Wd - d)} ${rr(bot)} Z`, `fill="palette(bodyDark)" ${ink()}`) +
      pathEl(`M${rr(-Wd * 0.15)} ${rr(top)} L${rr(-Wd * 0.15)} ${rr(top + hb * 0.3)}`, `fill="none" stroke="palette(body2)" stroke-width="${rr(10 * k)}"`);
    // The flaps, open like a hat.
    art.flaps = pathEl(`M${rr(-Wd)} ${rr(top)} L${rr(-Wd * 1.25)} ${rr(top - hb * 0.22)} L${rr(-Wd * 0.2)} ${rr(top - hb * 0.24)} L${rr(-Wd * 0.15)} ${rr(top)} Z`, `fill="palette(bodyDark)" ${ink()}`) +
      pathEl(`M${rr(Wd - d)} ${rr(top)} L${rr(Wd * 0.95)} ${rr(top - hb * 0.3)} L${rr(-Wd * 0.05)} ${rr(top - hb * 0.26)} L${rr(-Wd * 0.15)} ${rr(top)} Z`, `fill="palette(body)" ${ink()}`);
    parts.push({ id: "torso", type: "rigid", bone: "body", art: "body" }, { id: "lid", type: "rigid", bone: "head", art: "flaps" });
  } else if (look.kind === "can") {
    art.body = pathEl(`M${rr(-Wd)} ${rr(top)} L${rr(-Wd)} ${rr(bot)} A${rr(Wd)} ${rr(7 * k)} 0 0 0 ${rr(Wd)} ${rr(bot)} L${rr(Wd)} ${rr(top)} Z`, `fill="palette(body)" ${ink()}`) +
      pathEl(`M${rr(-Wd)} ${rr(top + hb * 0.22)} L${rr(Wd)} ${rr(top + hb * 0.22)} L${rr(Wd)} ${rr(bot - hb * 0.2)} L${rr(-Wd)} ${rr(bot - hb * 0.2)} Z`, `fill="palette(body2)" ${ink(W * 0.7)}`);
    art.top = ellipse([cx, top], Wd, 7 * k, `fill="#c9ccd2" ${ink()}`) + pathEl(`M${rr(-Wd * 0.2)} ${rr(top - 1 * k)} q${rr(Wd * 0.3)} ${rr(-6 * k)} ${rr(Wd * 0.5)} 0`, `fill="none" ${ink(W * 1.4)}`);
    parts.push({ id: "torso", type: "rigid", bone: "body", art: "body" }, { id: "lid", type: "rigid", bone: "head", art: "top" });
  } else {
    // A table lamp: base and stem are the body, the shade (with the face) the head.
    const sh0 = -L - H * 0.55, sh1 = -L - H;
    art.body = outlined([ellipse([cx, bot - 4 * k], Wd * 0.7, 10 * k), pathEl(`M${rr(-Wd * 0.38)} ${rr(bot - 6 * k)} Q${rr(-Wd * 0.6)} ${rr(-L - H * 0.25)} ${rr(-Wd * 0.1)} ${rr(-L - H * 0.45)} L${rr(Wd * 0.1)} ${rr(-L - H * 0.45)} Q${rr(Wd * 0.6)} ${rr(-L - H * 0.25)} ${rr(Wd * 0.38)} ${rr(bot - 6 * k)} Z`), pathEl(`M${rr(-5 * k)} ${rr(-L - H * 0.44)} L${rr(-5 * k)} ${rr(sh0 + 2)} L${rr(5 * k)} ${rr(sh0 + 2)} L${rr(5 * k)} ${rr(-L - H * 0.44)} Z`)], "palette(body2)");
    art.shade = pathEl(`M${rr(-Wd * 0.62)} ${rr(sh1)} L${rr(Wd * 0.62)} ${rr(sh1)} L${rr(Wd * 1.05)} ${rr(sh0)} Q${rr(cx)} ${rr(sh0 + 10 * k)} ${rr(-Wd * 1.05)} ${rr(sh0)} Z`, `fill="palette(body)" ${ink()}`) +
      pathEl(`M${rr(-Wd * 0.95)} ${rr(sh0 - 4 * k)} Q${rr(cx)} ${rr(sh0 + 6 * k)} ${rr(Wd * 0.95)} ${rr(sh0 - 4 * k)}`, `fill="none" stroke="palette(bodyDark)" stroke-width="${rr(5 * k)}"`);
    art.glow = pathEl(`M${rr(-Wd * 1.0)} ${rr(sh0 + 2 * k)} L${rr(-Wd * 1.5)} ${rr(-L - H * 0.25)} L${rr(Wd * 1.5)} ${rr(-L - H * 0.25)} L${rr(Wd * 1.0)} ${rr(sh0 + 2 * k)} Z`, `fill="palette(glow)" opacity="0.35"`);
    parts.push({ id: "glow", type: "rigid", bone: "head", art: "glow" }, { id: "torso", type: "rigid", bone: "body", art: "body" }, { id: "lid", type: "rigid", bone: "head", art: "shade" });
  }
  if (look.steam && (look.kind === "teapot" || look.kind === "mug")) {
    const base: P = look.kind === "teapot" ? [Wd * 1.3, mid - hb * 0.45] : [cx, top - 8 * k];
    art.steam = [0, 1].map((i) => pathEl(`M${rr(base[0] + i * 10 * k)} ${rr(base[1] - 4 * k)} q${rr(-8 * k)} ${rr(-10 * k)} 0 ${rr(-20 * k)} q${rr(8 * k)} ${rr(-10 * k)} 0 ${rr(-20 * k)}`, `fill="none" stroke="#ffffff" stroke-width="${rr(4 * k)}" stroke-linecap="round" opacity="0.85"`)).join("");
    parts.push({ id: "steam", type: "rigid", bone: "body", art: "steam" });
  }
  // ---------------------------------------------------------------- the face
  const faceBone = lamp ? "head" : "body";
  const er = Math.min(Wd, hb) * (lamp ? 0.17 : 0.2);
  const gap = er * 1.35;
  const nearEye: P = add(faceC, [gap, -er * 0.4]), farEye: P = add(faceC, [-gap * 0.9, -er * 0.4]);
  const ep = eyePair({ near: nearEye, far: farEye, rx: er * 0.78, ry: er, farScale: [0.85, 0.97], look: [0.3, 0.05], lid: "palette(body)" });
  Object.assign(art, Object.fromEntries(Object.entries(ep.variants).map(([v, a]) => [`eye_${v}`, a])));
  art.pupils = ep.pupils; art.lids = ep.lids;
  const brows = browPair({ near: nearEye, far: farEye, rx: er * 0.78, ry: er });
  const mw = er * 1.25, my = faceC[1] + er * 1.3;
  const fm = frontMouth([faceC[0] - mw + er * 0.2, my], [faceC[0] + mw + er * 0.2, my], (er * 2) / 40);
  if (look.cheeks ?? true) {
    art.cheeks = ellipse([nearEye[0] + er * 0.7, my - er * 0.35], er * 0.45, er * 0.28, `fill="palette(cheek)" opacity="0.6"`) + ellipse([farEye[0] - er * 0.55, my - er * 0.35], er * 0.38, er * 0.26, `fill="palette(cheek)" opacity="0.6"`);
    parts.push({ id: "cheeks", type: "rigid", bone: faceBone, art: "cheeks" });
  }
  parts.push(
    { id: "mouth", type: "morph", bone: faceBone, base: fm.mouth.base, shapes: fm.mouth.shapes, fill: "palette(mouth)", stroke: "palette(ink)", strokeWidth: rr(W * 0.85) },
    { id: "teeth", type: "morph", bone: faceBone, base: fm.teeth.base, shapes: fm.teeth.shapes, fill: "palette(teeth)", clip: "mouth" },
    { id: "tongue", type: "morph", bone: faceBone, base: fm.tongue.base, shapes: fm.tongue.shapes, fill: "palette(tongue)", clip: "mouth" },
    { id: "eyes", type: "switch", bone: faceBone, variants: { open: "eye_open", wide: "eye_wide", closed: "eye_closed", happy: "eye_happy", half: "eye_half" }, default: "open" },
    { id: "pupils", type: "rigid", bone: "pupils", art: "pupils", visibleWhen: { part: "eyes", variant: ["open", "wide", "half"] } },
    { id: "lids", type: "rigid", bone: faceBone, art: "lids", visibleWhen: { part: "eyes", variant: "half" } },
    { id: "brows", type: "morph", bone: faceBone, base: brows.base, shapes: brows.shapes, fill: "none", stroke: "palette(ink)", strokeWidth: rr(W * 1.2) },
    ...armParts("F", shF, 1),
  );
  // ---------------------------------------------------------------- clips
  const legLen = L;
  // The walk: short quick steps with two bounces a cycle and a side-to-side waddle.
  const walk = gait({ a: legLen * 0.32, lift: legLen * 0.35, dur: 0.56, bob: 4 * k, lean: 3, armSwing: 34, leg: legLen, foot: 14 * k, doubleBounce: true }, true);
  walk.tracks["bones.body.rotation"] = [[0, -4], [0.14, 4], [0.28, -4], [0.42, 4], [0.56, -4]];
  walk.tracks["bones.head.rotation"] = [[0, 3], [0.14, -3], [0.28, 3], [0.42, -3], [0.56, 3]];
  const run = gait({ a: legLen * 0.55, lift: legLen * 0.45, dur: 0.36, bob: 6 * k, lean: 10, armSwing: 60, leg: legLen, foot: 14 * k, flight: 0.3, heel: 0.3 }, true);
  run.tracks["bones.head.rotation"] = [[0, -6], [0.09, 2], [0.18, -6], [0.27, 2], [0.36, -6]];
  // The hop: both feet together, the body squashing on landing; the head (lid) rattles.
  const hop = hopCycle({ dur: 0.5, a: legLen * 0.4, duty: 0.4, height: legLen * 0.7, squash: "body", amount: 0.12 });
  hop.tracks["bones.head.y"] = [[0, 0], [0.2, 0], [0.32, -6 * k], [0.45, 0], [0.5, 0]];
  hop.tracks["ik.footF.y"] = [[0, 0], [0.2, 0], [0.32, -legLen * 0.3], [0.5, 0]];
  hop.tracks["ik.footB.y"] = [[0, 0], [0.2, 0], [0.32, -legLen * 0.3], [0.5, 0]];
  const arms = (f: number, b: number) => ({ "bones.armF1.rotation": f, "bones.armB1.rotation": b });
  const hold = (d: number, v: Record<string, number>) => Object.fromEntries(Object.entries(v).map(([ch, x]) => [ch, [[0, 0], [d * 0.25, x, "easeOut"], [d * 0.75, x], [d, 0, "easeInOut"]]]));
  const clips: Record<string, unknown> = {
    idle: { duration: 2.4, loop: true, tracks: { "bones.body.squash": [[0, 0], [1.2, -0.025], [2.4, 0]], "bones.armF1.rotation": [[0, 0], [1.2, 4], [2.4, 0]], "bones.armB1.rotation": [[0, 0], [1.2, -4], [2.4, 0]] } },
    turn: { duration: 0.24, tracks: { "bones.root.scaleX": [[0, 1], [0.1, 0.62, "easeIn"], [0.14, 0.62], [0.24, 1, "easeOut"]] } },
    walk, run, hop,
    jump: { duration: 0.9, tracks: { "bones.body.squash": [[0, 0], [0.15, -0.22], [0.26, 0.18], [0.5, 0], [0.66, -0.2], [0.78, 0.05], [0.9, 0]], "bones.hips.y": [[0, 0], [0.15, rr(legLen * 0.3)], [0.42, rr(-legLen * 1.6), "easeOut"], [0.66, 0, "easeIn"], [0.9, 0]], "bones.head.y": [[0, 0], [0.3, 0], [0.42, -10 * k], [0.66, 0], [0.72, -4 * k], [0.9, 0]], ...Object.fromEntries(Object.entries(arms(-150, 150)).map(([ch, x]) => [ch, [[0, 0], [0.26, x], [0.6, x * 0.3], [0.9, 0]]])) } },
    wave: { duration: 1.3, tracks: { "bones.armF1.rotation": [[0, 0], [0.25, -150], [0.45, -125], [0.65, -150], [0.85, -125], [1.05, -150], [1.3, 0]], "bones.armF2.rotation": [[0, 0], [0.25, -20], [1.05, -20], [1.3, 0]] } },
    // A lid tip (hat-tip) bow: the head lifts and tilts, the body bows.
    bow: { duration: 1.4, tracks: { ...hold(1.4, { "bones.body.rotation": 18, "bones.head.rotation": 18, "bones.armF1.rotation": -40 }), "bones.head.y": [[0, 0], [0.35, -8 * k], [1.05, -8 * k], [1.4, 0]] } },
    shrug: { duration: 1, tracks: hold(1, { "bones.armF1.rotation": -70, "bones.armB1.rotation": 70, "bones.armF2.rotation": -60, "bones.armB2.rotation": 60, "bones.head.y": -5 * k }) },
    point: { duration: 1.4, tracks: hold(1.4, { "bones.armF1.rotation": -95, "bones.armF2.rotation": 0 }) },
    cheer: { duration: 1, tracks: hold(1, { "bones.armF1.rotation": -160, "bones.armB1.rotation": 160, "bones.body.squash": 0.08 }) },
    talk: { duration: 0.8, loop: true, tracks: { "bones.body.rotation": [[0, 0], [0.2, -2], [0.4, 2], [0.6, -1.5], [0.8, 0]], "bones.armF1.rotation": [[0, 0], [0.3, -30], [0.6, -10], [0.8, 0]] } },
    // Only the teapot: tipping to pour from the spout.
    ...(look.kind === "teapot" ? { pour: { duration: 1.8, tracks: hold(1.8, { "bones.body.rotation": 38, "bones.armB1.rotation": -40 }) } } : {}),
    // Lid / shade rattling with excitement (or the box flaps flapping).
    rattle: { duration: 0.6, loop: true, tracks: { "bones.head.y": [[0, 0], [0.1, -6 * k], [0.2, 0], [0.3, -5 * k], [0.4, 0], [0.6, 0]], "bones.head.rotation": [[0, 0], [0.1, 6], [0.2, 0], [0.3, -6], [0.4, 0], [0.6, 0]] } },
  };
  const doc: ToonDoc = {
    format: "toon", version: 1, name: look.name,
    meta: { description: `${look.name}: a living ${look.kind} built by livingPropCharacter (three-quarter, facing right).`, kit: { builder: "livingPropCharacter", kind: look.kind } },
    palette, art, skeleton: skeleton as never, parts: parts as never,
    anchors: {
      head: { bone: faceBone, at: [rr(faceC[0]), rr(faceC[1])] }, face: { bone: faceBone, at: [rr(faceC[0]), rr(faceC[1])] }, eye: { bone: faceBone, at: [rr(nearEye[0]), rr(nearEye[1])] },
      mouth: { bone: faceBone, at: [rr(faceC[0]), rr(my)] }, top: { bone: "head", at: [0, rr(lamp ? -L - H : top - H * 0.2)] },
      hand: { bone: "handF", at: add(shF, [A * 0.3, A * 0.92]) }, handB: { bone: "handB", at: add(shB, [-A * 0.3, A * 0.92]) },
      hip: { bone: "hips", at: [0, rr(bot)] }, seat: { bone: "hips", at: [0, rr(bot)] },
    },
    ik: [{ id: "footF", bones: ["legF1", "legF2"], bend: 1 }, { id: "footB", bones: ["legB1", "legB2"], bend: 1 }],
    physics: [
      { type: "spring", bones: ["head"], stiffness: 0.85, damping: 0.5 },
      { type: "spring", bones: ["armF1", "armF2"], stiffness: 0.6, damping: 0.4 },
      { type: "spring", bones: ["armB1", "armB2"], stiffness: 0.6, damping: 0.4 },
      { type: "jiggle", bone: "body", stiffness: 0.55, damping: 0.4, translate: 0.15, squash: 0.25 },
    ] as never,
    controls: {
      emotion: critterEmotions({ head: "head", mouths: ["mouth", "teeth", "tongue"], brows: true, extra: { joy: { "bones.armF1.rotation": -40, "bones.armB1.rotation": 40 }, scared: { "bones.armF1.rotation": -60, "bones.armB1.rotation": 60 }, sad: { "bones.body.rotation": 6 } } }),
      look: { type: "aim", targets: [{ bone: "pupils", mode: "translate", radius: rr(er * 0.3) }] },
      mouth: { type: "viseme", part: ["mouth", "teeth", "tongue"] },
    } as never,
    behaviors: [
      { type: "blink", id: "blink", part: "eyes", open: "open", closed: "closed", interval: [1.8, 4.4], duration: 0.13 },
      { type: "breathe", id: "breathe", bone: "body", amount: 0.02, period: 2.2 },
    ] as never,
    clips: {} as never,
  };
  doc.clips = fitClips(clips, doc) as never;
  return doc;
}
