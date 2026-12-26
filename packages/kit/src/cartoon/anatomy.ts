/**
 * Anatomy and proportions: the builds, `CartoonAnatomy` derived from a look and checked by rules, and the anatomy as a style draws it (`styledAnatomy`).
 */
import { type AnimeRegister, type CartoonBuild, type CartoonJaw, type CartoonLook, type CartoonNose, type CartoonOptions, type CartoonStyle } from "./look";
import { r } from "./draw";

export interface Build {
  /** Hip height, torso length, neck length, head radius (cranium half width). */
  L: number; T: number; n: number; u: number;
  /** Shoulder, waist and hip half widths, body half depth. */
  S: number; W: number; H: number; D: number;
  arm: [number, number]; leg: [number, number]; hand: number; shoe: number; eye: number;
}

const BUILDS: Record<CartoonBuild, Build> = {
  // A baby: a big head on a small round body, short limbs.
  baby: { L: 50, T: 54, n: 3, u: 38, S: 22, W: 24, H: 22, D: 19, arm: [9, 8], leg: [12, 10], hand: 6.5, shoe: 0.5, eye: 1.2 },
  child: { L: 150, T: 96, n: 16, u: 58, S: 34, W: 30, H: 28, D: 22, arm: [13, 11], leg: [17, 14], hand: 10, shoe: 0.9, eye: 1.12 },
  kid: { L: 192, T: 110, n: 24, u: 56, S: 38, W: 31, H: 30, D: 22, arm: [14, 12], leg: [18, 15], hand: 10.5, shoe: 1, eye: 1.06 },
  teen: { L: 236, T: 134, n: 26, u: 51, S: 44, W: 34, H: 36, D: 25, arm: [15, 13], leg: [20, 17], hand: 11, shoe: 1.06, eye: 1 },
  woman: { L: 250, T: 148, n: 26, u: 46, S: 44, W: 33, H: 44, D: 26, arm: [15, 13], leg: [20, 17], hand: 11, shoe: 1.02, eye: 0.94 },
  man: { L: 254, T: 168, n: 22, u: 48, S: 58, W: 50, H: 46, D: 34, arm: [19, 16], leg: [24, 20], hand: 13, shoe: 1.16, eye: 0.88 },
  big: { L: 250, T: 196, n: 18, u: 47, S: 80, W: 66, H: 54, D: 46, arm: [30, 24], leg: [30, 26], hand: 16, shoe: 1.26, eye: 0.86 },
  elder: { L: 214, T: 150, n: 18, u: 48, S: 50, W: 48, H: 46, D: 32, arm: [17, 14], leg: [21, 18], hand: 12, shoe: 1.04, eye: 0.84 },
};

// ------------------------------------------------------------------ anatomy

/**
 * A character's anatomy: every measure the drawings, the 3D skeleton, the director and the physics
 * are made from — one document, kept with the character (`meta.anatomy`), editable, and checked by
 * rules (`checkAnatomy`) before anything is drawn. `cartoonAnatomy(look)` derives it from a look.
 */
export interface CartoonAnatomy {
  /**
   * Body (character units): hip height, torso length, neck length, head radius (`head`: the face's
   * unit); half widths of the shoulders, waist and hips, half depth of the body — before the look's
   * shaping (`female`: narrower waist, wider hips; `heavy`: weight all over). `arm`: the arm's length from
   * the shoulder to the wrist (default `armLength`: 0.9 × torso + 0.34 × hip — the hands at
   * mid-thigh; the modern style's short arms bring them to the hips).
   */
  body: { hip: number; torso: number; neck: number; head: number; shoulders: number; waist: number; hips: number; depth: number; arm?: number };
  /**
   * Arm diameters at the shoulder and the wrist; leg thickness at the knee and the ankle (the shin's
   * diameters there; the thigh is drawn `THIGH_R` × the knee value in radius at the hip, 1.6 ×
   * across); hand radius; shoe scale; the calf's swell (× the shin's width below the knee).
   */
  limbs: { arm: [number, number]; leg: [number, number]; hand: number; shoe: number; calf: number };
  /**
   * Face, in head radii from the head's centre (down is +): eye height, eye centre's distance from
   * the middle, eye half width and half height, pupil radius; gap between eye and brow; nose height,
   * nose half sizes (width, height, depth) and how far it stands out of the face; mouth height and
   * half width (the widest it gets), how squarely a mouth corner must face the camera to be drawn
   * (0..1: higher keeps it off the face's edge in a three-quarter view); ear height; chin bottom.
   */
  face: {
    eyeY: number; eyeX: number; eye: [number, number]; pupil: number; brow: number;
    noseY: number; nose: [number, number, number]; noseOut: number;
    mouthY: number; mouthW: number; mouthMargin: number; earY: number; chinY: number;
  };
  /** Secondary motion: [stiffness, damping] (0..1) of the body's jiggle, forearms, head, ponytail, big hair. */
  physics: { body: [number, number]; forearms: [number, number]; head: [number, number]; tail: [number, number]; hair: [number, number] };
}

const NOSES: Record<CartoonNose, { size: [number, number, number]; out: number }> = {
  button: { size: [0.16, 0.13, 0.2], out: 0.08 },
  round: { size: [0.22, 0.15, 0.22], out: 0.09 },
  wide: { size: [0.24, 0.14, 0.17], out: 0.04 },
  long: { size: [0.13, 0.11, 0.15], out: 0.12 },
};
const CHINS: Record<CartoonJaw, number> = { round: 1.14, chubby: 1.14, pointy: 1.14, square: 1.16 };
/** The arm's length (shoulder to wrist) of an anatomy: `body.arm`, or 0.9 × torso + 0.34 × hip. */
export const armLength = (B: CartoonAnatomy["body"]) => B.arm ?? B.torso * 0.9 + B.hip * 0.34;
/** Thigh radius at the hip, as a fraction of `limbs.leg[0]` (the legs are drawn and checked with it). */
export const THIGH_R = 0.8;

/** The anatomy of a look (the defaults of its build, limbs, height, nose and jaw). */
export function cartoonAnatomy(look: CartoonLook): CartoonAnatomy {
  const base = BUILDS[look.build];
  const k = look.tall ?? 1;
  // Limb thickness: thin (the default, long thin limbs), normal or thick.
  const lk = look.limbs === "thick" ? 1.6 : look.limbs === "normal" ? 1.32 : 1;
  const nose = NOSES[look.nose ?? "button"];
  // A smaller nose on a female face.
  const nk = look.female ? 0.85 : 1;
  return {
    body: { hip: r(base.L * k), torso: r(base.T * k), neck: base.n, head: base.u, shoulders: base.S, waist: base.W, hips: base.H, depth: base.D },
    limbs: { arm: [r(base.arm[0] * lk), r(base.arm[1] * lk)], leg: [r(base.leg[0] * lk), r(base.leg[1] * lk)], hand: r(base.hand * (1 + (lk - 1) * 0.5)), shoe: base.shoe, calf: look.female ? 1.22 : 1.12 },
    face: {
      eyeY: 0.12, eyeX: 0.3, eye: [r(0.185 * base.eye), r(0.235 * base.eye)], pupil: r(0.075 * base.eye), brow: 0.13,
      noseY: 0.38, nose: [r(nose.size[0] * nk), r(nose.size[1] * nk), r(nose.size[2] * nk)], noseOut: r(nose.out * nk),
      mouthY: 0.74, mouthW: 0.28, mouthMargin: 0.45, earY: 0.3, chinY: CHINS[look.jaw ?? "round"],
    },
    physics: { body: [0.75, 0.6], forearms: [0.55, 0.45], head: [0.7, 0.55], tail: [0.32, 0.25], hair: [0.45, 0.35] },
  };
}

/** A broken rule of an anatomy: `error` (it would draw wrong) or `warning`. */
export interface AnatomyIssue { severity: "error" | "warning"; rule: string; message: string }

/**
 * The rules an anatomy must follow: features that do not touch (the mouth below the nose with room
 * for a smile, the nose below the eyes, the eyes apart and inside the face), a chin under the mouth,
 * limbs that fit the body, hands that reach the lap seated, physics in range.
 */
export function checkAnatomy(a: CartoonAnatomy): AnatomyIssue[] {
  const out: AnatomyIssue[] = [];
  const f = a.face, B = a.body, Lm = a.limbs;
  const err = (rule: string, message: string) => out.push({ severity: "error", rule, message });
  const warn = (rule: string, message: string) => out.push({ severity: "warning", rule, message });
  // A smile lifts the corners about 0.1 head radius; the lips need 0.06 more below the nose.
  const noseBottom = f.noseY + f.nose[1];
  if (f.mouthY - 0.1 - noseBottom < 0.06) err("mouth-nose", `the mouth (at ${f.mouthY}) touches the nose (its bottom at ${r(noseBottom)}): keep mouthY ≥ ${r(noseBottom + 0.16)}`);
  if (f.chinY - f.mouthY < 0.3) err("chin", `no chin under the mouth (mouth at ${f.mouthY}, chin at ${f.chinY}): an open mouth needs 0.3 head radius`);
  if (f.noseY - f.nose[1] < f.eyeY) warn("nose-eyes", "the nose starts above the eyes' centre: it will cover them in a three-quarter view");
  if (f.eyeX - f.eye[0] < 0.04) err("eyes-apart", "the eyes touch each other");
  if (f.eyeX + f.eye[0] > 0.8) err("eyes-inside", "the eyes go past the side of the face");
  if (f.eyeY - f.eye[1] - f.brow < -0.95) err("brows", "the brows are above the top of the head");
  if (f.mouthW < 0.15 || f.mouthW > 0.45) err("mouth-width", `mouthW ${f.mouthW} out of 0.15..0.45 head radii`);
  if (f.mouthMargin < 0 || f.mouthMargin > 0.9) err("mouth-margin", "mouthMargin out of 0..0.9");
  if (f.pupil > f.eye[0] * 0.8) err("pupil", "the pupil is bigger than the eye");
  if (Lm.leg[0] * THIGH_R > B.hips) err("legs-fit", `the thighs (${r(Lm.leg[0] * THIGH_R)} radius at the hip) are wider than the hips (${B.hips})`);
  if (Lm.calf < 1 || Lm.calf > 1.6) err("calf", "limbs.calf out of 1..1.6");
  if (Lm.arm[0] / 2 > B.shoulders * 0.6) warn("arms-fit", "the arms are very thick for the shoulders");
  // Seated, a hand reaches the middle of the thigh: from the shoulder, down the torso, forward half a thigh.
  const arm = armLength(B), need = Math.hypot(B.torso * 0.82, B.hip * 0.28);
  if (arm < need) warn("reach", `the arms (${r(arm)}) are too short for the hands to rest in the lap seated (${r(need)})`);
  if (B.head > (B.hip + B.torso) * 0.5) warn("head", "the head is wider than half the body's height: it will hide the shoulders when it turns");
  for (const [k, v] of Object.entries(a.physics)) if (v.some((x) => x <= 0 || x > 1)) err("physics", `physics.${k} must be in (0, 1]`);
  return out;
}

/** A figure of one flowing outline (cartoon, TV or anime proportions): snug clothes, a hem line, hands drawn with the forearm. */
export const natural = (st: { proportions?: CartoonStyle["proportions"] }) => st.proportions === "tv" || st.proportions === "anime" || st.proportions === "cartoon";

/** Eye half height (as drawn). */
export const m_ry = (u: number) => u * 0.235;

/** The style's settings from `CartoonOptions.style` (anime faces in the register `anime`). */
export function styleOf(style: CartoonOptions["style"], anime?: AnimeRegister): Required<CartoonStyle> {
  const painted: Required<CartoonStyle> = { ink: "", shade: true, line: undefined as unknown as number, limbs: "tapered", hands: "fist", eyes: "oval", posture: "upright", proportions: "normal", blush: false, visemes: "preston", anime: anime ?? "tv" };
  if (style === "flat") return { ink: "#1b1b1b", shade: false, line: 2.4, limbs: "tube", hands: "open", eyes: "wide", posture: "slouch", proportions: "bigHead", blush: false, visemes: "preston", anime: anime ?? "tv" };
  if (style === "painted") return painted;
  const modern: Required<CartoonStyle> = { ink: "#2b2238", shade: false, line: 2.4, limbs: "tube", hands: "open", eyes: "round", posture: "upright", proportions: "tv", blush: false, visemes: "preston", anime: anime ?? "tv" };
  // The default: a big head on a short, chunky body, big eyes, a thick ink line.
  if (!style || style === "cartoon") return { ...modern, ink: "#1f1b2e", line: 3.4, eyes: "big", proportions: "cartoon" };
  if (style === "modern") return modern;
  // Anime: a natural figure six to seven heads tall, anime eyes, one even line, cel shadows — the
  // register's ink, line and blush (`animeStyle`).
  if (style === "anime") return animeStyle(anime ?? "tv");
  // A partial style refines the painted look (as before the modern default).
  return { ...painted, ...style, anime: anime ?? style.anime ?? "tv" };
}

/**
 * The `anime` style in a register (`CartoonStyle.anime`): `tv` (one even dark line 2.2 wide, cel
 * shadows), `adventure` (a near-black line about 1.3 × as thick) or `film` (a thin line in a dark
 * tone of each colour — no single ink — and rosy cheeks). Pass it as `style`, or refine it
 * (`{ ...animeStyle("film"), line: 2 }`).
 */
export function animeStyle(anime: AnimeRegister = "tv"): Required<CartoonStyle> {
  const tv: Required<CartoonStyle> = { ink: "#2a2233", shade: true, line: 1.7, limbs: "tapered", hands: "open", eyes: "anime", posture: "upright", proportions: "anime", blush: false, visemes: "japanese", anime: "tv" };
  if (anime === "adventure") return { ...tv, ink: "#16121a", line: 2.9, anime };
  if (anime === "film") return { ...tv, ink: "", line: 1.8, blush: true, anime };
  return tv;
}

/** The style a build draws in: `opts.style` in the register `opts.anime`, with `opts.visemes`. */
export function resolveStyle(opts: CartoonOptions): Required<CartoonStyle> {
  return { ...styleOf(opts.style, opts.anime), ...(opts.visemes ? { visemes: opts.visemes } : {}) };
}

/** The legs' widths (thigh, ankle) of thighs that, side by side, are as wide as the hips as drawn. */
function legsOf(out: CartoonAnatomy, a: CartoonAnatomy, look?: CartoonLook): [number, number] {
  const f = look?.female;
  const hipHalf = Math.max(out.body.waist * (f ? 0.86 : 1) * 0.98, out.body.hips * (f ? 1.04 : 1) * 0.95);
  const leg = r(Math.min(out.body.hips / THIGH_R, (hipHalf + 0.5 - out.body.hips * 0.44) / THIGH_R));
  return [leg, r(Math.min(a.limbs.leg[1], leg * 0.62))];
}

/**
 * A look's anatomy as a style draws it: wide eyes closer together with dot pupils, a bigger head;
 * `big` eyes and `cartoon` proportions (the `cartoon` default): a big head on a short, chunky body;
 * `round` eyes and `tv` proportions (`modern`): big round eyes nearly touching, a natural figure with
 * long slim legs and thin limbs.
 */
export function styledAnatomy(a: CartoonAnatomy, style: CartoonOptions["style"], look?: CartoonLook): CartoonAnatomy {
  const st = styleOf(style);
  const out: CartoonAnatomy = { ...a, body: { ...a.body }, face: { ...a.face }, limbs: { ...a.limbs } };
  if (st.eyes === "big") {
    // Big eyes set a little lower on a big cranium, a big pupil with two glints; the nose and the
    // mouth come down with them (the face's rules — `checkAnatomy` — still hold).
    out.face.eye = [r(a.face.eye[0] * 1.3), r(a.face.eye[1] * 1.28)];
    out.face.eyeX = r(Math.max(a.face.eyeX * 1.04, out.face.eye[0] + 0.06));
    out.face.eyeY = r(a.face.eyeY + 0.04);
    out.face.pupil = r(Math.min(a.face.pupil * 1.55, out.face.eye[0] * 0.62));
    out.face.noseY = r(a.face.noseY + 0.1);
    out.face.mouthY = r(Math.max(a.face.mouthY + 0.06, out.face.noseY + out.face.nose[1] + 0.17));
    out.face.mouthW = r(Math.min(0.45, a.face.mouthW * 1.12));
  }
  if (st.proportions === "cartoon") {
    // A modern TV cartoon's: about three heads tall (two and a half for children), short legs, a
    // compact torso, noodle limbs thick enough to read at a distance, big mitten hands and shoes.
    const young = ["baby", "child", "kid"].includes(look?.build ?? "");
    const baby = look?.build === "baby";
    out.body.head = r(a.body.head * (baby ? 1.08 : young ? 1.22 : 1.42));
    out.body.hip = r(a.body.hip * (baby ? 1 : young ? 0.84 : 0.78));
    out.body.torso = r(a.body.torso * (baby ? 1 : young ? 0.9 : 0.84));
    out.body.neck = r(a.body.neck * (young ? 0.8 : 0.5));
    // A softer torso: shoulders a little narrower, the waist a little fuller (a bean, not a box).
    out.body.shoulders = r(a.body.shoulders * 0.94);
    out.body.waist = r(a.body.waist * (look?.female ? 1 : 1.04));
    // Hips no wider than the waist (a little more on a woman): the body one bean down to the crotch.
    out.body.hips = r(Math.min(a.body.hips, out.body.waist * (look?.female ? 1.04 : 0.98)));
    // Short arms: hanging, the wrist comes just below the hip joint and the fingertips to the top of
    // the thigh (not the knee).
    out.body.arm = r((out.body.torso * 0.9 + out.body.hip * 0.08) / 0.98);
    // Noodle limbs: arms of nearly one width, ending in big hands; legs that fill the hips, the
    // trousers going on down from the torso's edge.
    out.limbs.arm = [r(a.limbs.arm[0] * 0.86), r(a.limbs.arm[1] * 0.84)];
    out.limbs.hand = r(out.limbs.arm[1] * 1.85);
    out.limbs.leg = legsOf(out, a, look);
    out.limbs.calf = r(Math.min(a.limbs.calf, 1.1));
    out.limbs.shoe = r(a.limbs.shoe * 1.3);
  }
  if (st.eyes === "round") {
    // Big round eyes, nearly touching, a little above the middle of the face; a small dot pupil;
    // the nose and the mouth below them (the face's rules — `checkAnatomy` — still hold).
    const e = r(a.face.eye[1] * 1.22);
    out.face.eye = [e, e];
    out.face.eyeX = r(e + 0.045);
    out.face.eyeY = r(a.face.eyeY + 0.02);
    out.face.pupil = r(Math.max(0.045, e * 0.2));
    out.face.brow = r(a.face.brow * 0.7);
    out.face.noseY = r(Math.max(a.face.noseY + 0.06, out.face.eyeY + e * 0.95));
    out.face.mouthY = r(Math.max(a.face.mouthY + 0.04, out.face.noseY + out.face.nose[1] + 0.2));
  }
  if (st.proportions === "tv") {
    // A modern TV cartoon's: a natural figure — about five heads tall (four for a teen, three and a
    // half for a child) — narrow hips the torso goes straight down into, long slim legs filling the
    // hips and tapering to a slim ankle, thin arms with a gentle taper hanging to mid-thigh, simple
    // hands about a wrist and a fifth across, shoes a little bigger than the foot.
    const HEAD: Record<CartoonBuild, number> = { baby: 1, child: 0.88, kid: 0.92, teen: 1.02, woman: 1.02, man: 1.02, big: 1.08, elder: 0.98 };
    out.body.head = r(a.body.head * HEAD[look?.build ?? "man"]);
    out.body.shoulders = r(a.body.shoulders * 0.9);
    out.body.waist = r(a.body.waist * 0.86);
    out.body.hips = r(Math.min(a.body.hips, out.body.waist * (look?.female ? 0.92 : 0.96)));
    out.limbs.arm = [r(a.limbs.arm[0] * 0.8), r(a.limbs.arm[1] * 0.72)];
    out.limbs.hand = r(out.limbs.arm[1] * 1.5);
    // Hanging, the fingertips at mid-thigh.
    out.body.arm = r(out.body.torso * 0.9 + out.body.hip * 0.16);
    // The thighs side by side as wide as the hips as drawn (`model`: the hip joints 0.44 of the hips
    // out, the thigh `THIGH_R` of the leg at the hip): the trousers go on down from the torso's edge.
    out.limbs.leg = legsOf(out, a, look);
    out.limbs.calf = r(Math.min(a.limbs.calf, 1.1));
    out.limbs.shoe = r(a.limbs.shoe * 1.1);
  }
  if (st.proportions === "anime") {
    // Anime: a natural figure about six heads tall for a teen, six and a half to seven for an adult
    // (fewer for the young), a little taller than the TV figure of the same build; long legs, a slim
    // neck you can see, narrow shoulders and waist on a woman, slim tapering limbs (a round shoulder,
    // a thin wrist, a calf), small hands and feet.
    // (The film register: natural proportions, a little fewer heads — children about four; the
    // adventure register: the TV heights, wiry long limbs.)
    const build = look?.build ?? "man";
    const film = st.anime === "film", adventure = st.anime === "adventure";
    const HEADS: Record<CartoonBuild, number> = film
      ? { baby: 2.6, child: 3.7, kid: 4.4, teen: 5.6, woman: 6, man: 6.3, big: 6.1, elder: 5.9 }
      : { baby: 2.7, child: 4, kid: 4.8, teen: 6, woman: 6.4, man: 6.7, big: 6.5, elder: 6.2 };
    const TALL: Record<CartoonBuild, number> = { baby: 1, child: 1, kid: 1.02, teen: 1.1, woman: 1.08, man: 1.08, big: 1.06, elder: 1.02 };
    const f = !!look?.female, young = build === "baby" || build === "child" || build === "kid";
    const total0 = a.body.hip + a.body.torso + a.body.neck + a.body.head * 2.06;
    const total = total0 * TALL[build];
    const u = total / HEADS[build] / (1.14 + a.face.chinY);
    // (A neck to see between the chin and the collar.)
    const neck = u * (young ? 0.46 : film ? 0.55 : 0.72);
    const trunk = total - neck - u * 2.06;
    const legShare = build === "baby" ? 0.5 : young ? 0.6 : 0.66;
    out.body.head = r(u);
    out.body.neck = r(neck);
    out.body.hip = r(trunk * legShare);
    out.body.torso = r(trunk * (1 - legShare));
    out.body.shoulders = r(a.body.shoulders * (f ? 0.92 : 1.12));
    out.body.waist = r(a.body.waist * (f ? 0.78 : 0.94));
    out.body.hips = r(Math.min(a.body.hips * (f ? 0.98 : 0.96), out.body.waist * (f ? 1.3 : 1.06)));
    out.body.depth = r(a.body.depth * 0.92);
    // (Slim, not sticks: an upper arm about a twentieth of the height across, tapering to the wrist;
    // the hand keeps its size — about a wrist and three quarters of the old thin wrist.)
    out.limbs.arm = [r(a.limbs.arm[0] * (f ? 1.1 : 1.24)), r(a.limbs.arm[1] * (f ? 0.78 : 0.88))];
    out.limbs.hand = r(a.limbs.arm[1] * (f ? 0.68 : 0.76) * 1.75);
    // Hanging, the fingertips at mid-thigh.
    out.body.arm = r(out.body.torso * 0.9 + out.body.hip * 0.2);
    const hipHalf = Math.max(out.body.waist * (f ? 0.86 : 1) * 0.98, out.body.hips * (f ? 1.04 : 1) * 0.95);
    const leg = r(Math.min(out.body.hips / THIGH_R, (hipHalf + 0.5 - out.body.hips * 0.44) / THIGH_R));
    out.limbs.leg = [leg, r(Math.min(a.limbs.leg[1], leg * 0.56))];
    out.limbs.calf = f ? 1.22 : 1.14;
    out.limbs.shoe = r(a.limbs.shoe * 0.92);
    if (adventure) {
      // Wiry and long-limbed: slim upper arms and thighs, longer legs (more of the trunk below the
      // waist), the arms a little longer (the hands lower on the thigh), big hands for big fists.
      out.limbs.arm = [r(out.limbs.arm[0] * 0.8), r(out.limbs.arm[1] * 0.88)];
      out.limbs.leg = [r(out.limbs.leg[0] * 0.82), r(out.limbs.leg[1] * 0.9)];
      if (!young) {
        out.body.hip = r(trunk * (legShare + 0.035));
        out.body.torso = r(trunk * (1 - legShare - 0.035));
      }
      out.body.arm = r(out.body.arm * 1.05);
      out.limbs.hand = r(out.limbs.hand * 1.15);
      out.body.shoulders = r(out.body.shoulders * (f ? 1 : 1.04));
    }
    if (film) {
      // Natural: limbs a little fuller, a softer waist.
      out.limbs.arm = [r(out.limbs.arm[0] * 1.06), r(out.limbs.arm[1] * 1.1)];
      out.body.waist = r(out.body.waist * 1.05);
    }
  }
  if (st.eyes === "anime") {
    // Anime eyes, in the modern TV-anime register: the head is about 2.28 head radii tall (crown
    // −1.14, chin +1.14), so the fractions below are of that height. Each eye is wider than tall and
    // 12–15 % of the head's height (a teen or a woman: 0.155 × 2 / 2.28 = 13.6 %); a man's is
    // narrower and more horizontal (11.4 %, 1.6 : 1); a child's a little bigger and rounder, set
    // lower (16.7 %, the shoujo / young band). The eye line about half the head (0.52–0.57 down),
    // the eyes about one eye width apart, the brows just above the lash line (closer on a man), a
    // single small nose at about 0.73 of the head, a short mouth a third of the way to the chin.
    const young = ["baby", "child", "kid"].includes(look?.build ?? ""), male = !look?.female && !young;
    // (Eye height by age, of the head: a child's 0.18, a girl's 0.16, a woman's 0.15, a man's 0.13.)
    const [erx, ery] = young ? [0.25, 0.205] : male ? [0.225, 0.15] : look?.build === "teen" ? [0.235, 0.185] : [0.23, 0.17];
    out.face.eye = [erx, ery];
    out.face.eyeX = r(erx * 1.9);
    out.face.eyeY = young ? 0.18 : 0.12;
    out.face.pupil = r(erx * 0.22);
    out.face.brow = male ? 0.12 : 0.16;
    out.face.nose = [0.045, 0.03, 0.06];
    out.face.noseOut = 0.025;
    out.face.noseY = young ? 0.57 : 0.55;
    out.face.mouthY = r(Math.min(0.77, a.face.chinY - 0.34));
    out.face.mouthW = 0.15;
    out.face.mouthMargin = 0.4;
    if (st.anime === "adventure") {
      // Shōnen adventure: big round eyes — upright ovals a little taller than wide, 13–15 % of the
      // head (a man's 14 %, a woman's 14.5 %, a child's 17.5 %: determined, not startled), about an
      // eye apart; thick brows close over them; a wider mouth (the grin reaches under the eyes).
      const [rx, ry] = young ? [0.185, 0.2] : male ? [0.15, 0.16] : [0.155, 0.165];
      out.face.eye = [rx, ry];
      out.face.eyeX = r(rx * 2.05);
      out.face.eyeY = young ? 0.14 : male ? 0.05 : 0.03;
      out.face.pupil = r(rx * 0.36);
      out.face.brow = male ? 0.07 : 0.1;
      out.face.nose = [0.05, 0.035, 0.06];
      out.face.mouthW = 0.17;
    }
    if (st.anime === "film") {
      // Hand-drawn film: small dark oval eyes, 9–12 % of the head (a man's 9.2 %, a woman's 10 %, a
      // child's 11.4 %), set wide apart (about two eye widths) and a little lower on a child; thin
      // brows set high; a small rounded nose standing out a little (a bump from the side); a calm
      // mouth at the rule's narrowest that opens into a big laugh (registers.ts).
      const [rx, ry] = young ? [0.095, 0.13] : male ? [0.08, 0.105] : [0.085, 0.115];
      out.face.eye = [rx, ry];
      out.face.eyeX = r(rx * 3.9);
      out.face.eyeY = young ? 0.2 : male ? 0.12 : 0.1;
      out.face.pupil = r(rx * 0.5);
      out.face.brow = young ? 0.17 : 0.2;
      out.face.nose = [0.055, 0.035, 0.07];
      out.face.noseOut = 0.04;
      out.face.noseY = young ? 0.53 : 0.5;
    }
  }
  if (st.eyes === "wide") {
    out.face.eye = [r(a.face.eye[0] * 1.25), r(a.face.eye[1] * 1.2)];
    out.face.eyeX = r(Math.max(a.face.eyeX * 0.93, out.face.eye[0] + 0.045));
    out.face.pupil = r(a.face.pupil * 0.6);
  }
  if (st.proportions === "bigHead") out.body.head = r(a.body.head * (["baby", "child", "kid"].includes(look?.build ?? "") ? 1.12 : 1.06));
  return out;
}
