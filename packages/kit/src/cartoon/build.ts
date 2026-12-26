/**
 * The builder: `cartoonCharacter` puts the model, the views, the parts, the controls and the clips together into a toon document.
 */
import { type ToonDoc } from "@anime-studio/core";
import { act } from "../acting";
import { humanClips } from "../human";
import { type P, cartoonHands, characterClips, emotions, fluid, limbBones, limbIk } from "../rig";
import { aimForward, mix, shade } from "../util";
import { type P2, type V3, type View, onSurface, project, surfaceZ } from "../volume";
import { type CartoonHair, type CartoonLook, type CartoonOptions, type CartoonStyle } from "./look";
import { type ViewKey, deg, HAND_MIRROR, HEAD_PITCH, headAngle, INK, lw, r, SUFFIX, SW, VIEWS, WEIGHT, withTones } from "./draw";
import { armLength, cartoonAnatomy, checkAnatomy, natural, resolveStyle, styledAnatomy } from "./anatomy";
import { tone, registerEmotions, registerOf, registerPalette, registerTones, teethStroke } from "./registers";
import { headKeepOut, model, torsoKeepOut } from "./model";
import { type HeadView, bodyView, headView, SNUG } from "./piece";
import { faceView } from "./face";
import { ANIME_EMOTIONS, ANIME_GAPE, chibiControl, FACE_FX, FACE_FX_CONTROL, fxId, fxParts, irisOf, EMOTION_GAPE, JAW_TURN, jawCones, SHOULDER_UNDER } from "./expressions";
import { SHOULDER_IN, capeBodies, clothBones, legsSolid, shoulderEnd, torsoOccluder } from "./solids";
import { BACKPACK_BACK_VIEWS, BACKPACK_FRONT_VIEWS, backpackBodies } from "./backpack";
import { gestures3d } from "./gestures";
import { jawParts, withTurnaround } from "./turnaround";
import { CARTOON_EMOTIONS, EMOTION_TAKE, TALK_YIELD, toothInk } from "./emotions";
import { withSoftBody } from "./soft";
import { animeEyeBones, animeEyeParts, chibiEyes, withAnimeChibi } from "./animeEyes";

/** The shortest forearm of a heavy look, as a fraction of its upper arm. */
const FOREARM_LEAST = 0.9;

/** How far from the shoulder's corner an arm is of one piece with the torso, in radii of the corner. */
const SHOULDER_JOIN = 1.7;

/**
 * How the anime style draws the everyday haircuts that have an anime one: locks and a fringe of clumps
 * instead of a smooth cap (which read as a helmet over an anime face).
 */
const ANIME_HAIR: Partial<Record<CartoonHair, CartoonHair>> = { spiky: "animeSpiky", long: "animeLong", bob: "animeShort", ponytail: "animePonytail" };

export function cartoonCharacter(look: CartoonLook, opts: CartoonOptions = {}): ToonDoc {
  // Lipstick colours the lips (a thicker outline); the inside of the mouth stays dark.
  const style = resolveStyle(opts);
  if (style.eyes === "anime") look = { ...look, hair: ANIME_HAIR[look.hair] ?? look.hair };
  // (Anime faces: a pointed chin unless the look says otherwise — the film register's a round one.)
  if (style.eyes === "anime" && !look.jaw) look = { ...look, jaw: registerOf(style) === "film" ? "round" : "pointy" };
  WEIGHT.w = style.line ?? SW;
  WEIGHT.uniform = style.line !== undefined;
  SNUG.on = natural(style);
  try {
    return buildCartoon(look, opts, style);
  } finally {
    WEIGHT.w = SW;
    WEIGHT.uniform = false;
    SNUG.on = false;
  }
}

function buildCartoon(look: CartoonLook, opts: CartoonOptions, style: Required<CartoonStyle>): ToonDoc {
  const [LIPS, LIPS_W0] = look.lipstick ? ["palette(lips)", lw(3.6)] : ["palette(mouthLine)", lw(2.4)];
  // (Adventure: a thin lip line round the big mouths, about 0.6 of the outline; the other anime
  // registers a fine one too — 0.7 — so a small open mouth is a shape, not a ring of ink.)
  const LIPS_W = look.lipstick || style.eyes !== "anime" ? LIPS_W0 : r(LIPS_W0 * (registerOf(style) === "adventure" ? 0.6 : 0.7));
  const anatomy = opts.anatomy ?? styledAnatomy(cartoonAnatomy(look), style, look);
  const broken = checkAnatomy(anatomy).filter((x) => x.severity === "error");
  if (broken.length) throw new Error(`${look.name}: anatomy breaks ${broken.length} rule(s): ${broken.map((x) => `${x.rule} — ${x.message}`).join("; ")}`);
  const m = model(look, false, anatomy, style);
  const { b } = m;
  const u = b.u;
  const pitch = deg(opts.pitch ?? 0);
  /** A drawn angle seen from the camera's pitch. */
  const vw = (v: ViewKey): View => ({ yaw: VIEWS[v], pitch });
  /** A drawn angle of the head (nearly level, put back on the neck). */
  const vh = (v: ViewKey): View => headAngle(m, VIEWS[v], pitch);
  // Joints in body space (the front view), and where the main view (three-quarter) draws them.
  const j3: Record<string, V3> = {};
  const at = (x: number, y: number, z = 0): P => {
    const p = project([x, y, z], vw("profile"));
    return [r(p[0]), r(p[1])];
  };
  const joint = (name: string, x: number, y: number, z = 0): P => ((j3[name] = [x, y, z]), at(x, y, z));

  // Joints (front-view model) → the three-quarter skeleton.
  const tv = natural(style);
  // (TV proportions: the hip joints half way out the hips as drawn, the thighs touching under the
  // seat — one pair of trousers, parting below the crotch.)
  // (Heavy: the shoulders a little wider and a fuller upper arm set out by most of what it gains.)
  const sx = b.S - b.arm[0] * 0.35 + m.girth.shoulder + b.arm[0] * 0.5 * (m.girth.arm[0] - 1) * 0.8, hx = tv ? m.hipHalf * 0.5 - 1.5 : b.H * 0.5;
  const armLen = armLength(anatomy.body);
  // A slouch: the shoulders a little lower, the elbows bent back, the hands forward.
  const slouch = style.posture === "slouch";
  const shY = m.y.shoulder + 4 + (slouch ? b.T * 0.04 : 0);
  // (Heavy: the arms hang wider, off the belly's sides as drawn — `Girth`.)
  const G = m.girth;
  const belly = G.belly.r[0] - b.W * (look.female ? 0.86 : 1);
  const waistX = G.belly.r[0] - belly;
  const hipX = Math.max(waistX * 0.98, G.H * 0.95) - belly;
  const ankle = 12 * b.shoe;
  // Cartoon proportions hang the arms loose (an A, not two posts along the body): the elbow a little
  // out, the hand further out and forward, the arm a little bent.
  // (TV proportions: a little off the body, the hands by the thighs.)
  const loose = style.proportions === "cartoon";
  let [eOut, hOut, hDrop, hFwd] = loose ? [armLen * 0.02, armLen * 0.06, 0.95, 20] : tv ? [0, 0, 0.97, 14] : [0, 0, slouch ? 0.93 : 0.98, slouch ? 28 : 16];
  // (Heavy, in any proportions: the same, off a belly and the roll over the waistband.)
  if (tv || G.heavy > 0) {
    // Hanging just clear of the torso as drawn (from a little below the shoulder down), so the arm's
    // outline shows all along its side — no arm melting into a sleeve-coloured side: the elbow and
    // the hand only as far out as that takes.
    const half = (yy: number) => {
      let x = 0;
      for (let z = -b.D * 1.6; z <= b.D * 1.6; z += b.D / 8) for (let xx = x; xx < b.S * 3; xx += 1) if (m.torso(xx, yy, z) < 0) x = xx;
      return x;
    };
    const elbowY = shY + armLen * 0.5, handY = shY + armLen * hDrop;
    const rArm = (t: number) => b.arm[0] * 0.5 * G.arm[0] + (b.arm[1] * G.arm[2] - b.arm[0] * G.arm[0]) * 0.5 * t;
    const ex0 = Math.max(sx + 3, waistX + b.arm[0] * 0.55) + belly * 0.5, hx0 = Math.max(sx + 4, hipX + b.arm[1] * 0.6) + belly;
    let ex = ex0;
    for (let t = 0.5; t <= 1.001; t += 0.1) ex = Math.max(ex, sx + (half(shY + (elbowY - shY) * t) + rArm(t * 0.5) - sx) / t);
    let hxx = Math.max(hx0, ex + armLen * 0.02);
    for (let t = 0.1; t <= 1.001; t += 0.1) {
      const yy = elbowY + (handY - elbowY) * t;
      if (yy < (m.roll ? m.roll.bottom : m.y.hip)) hxx = Math.max(hxx, ex + (half(yy) + rArm(0.5 + t * 0.5) + 1 - ex) / t);
    }
    eOut = Math.max(eOut, ex - ex0);
    hOut = Math.max(hOut, hxx - hx0);
    // (An upper arm set out round a belly is longer than it is tall: the forearm lengthens with it —
    // the hand hangs a little lower — to `FOREARM_LEAST` of it. With a stub of a forearm a hand near
    // the shoulder, at the ear or the chin, could only be reached with the elbow thrown up.)
    const need = FOREARM_LEAST * Math.hypot(ex - sx, armLen * 0.5), out = hxx - ex;
    hDrop = Math.max(hDrop, 0.5 + Math.sqrt(Math.max(0, need * need - out * out - hFwd * hFwd)) / armLen);
  }
  const j = {
    // Arms at rest hang relaxed: the elbow a little bent, the hand a little forward, out past a belly.
    // (Outside the torso's sides — waist and hips — so a hanging arm is beside the body from any angle.)
    shoulderF: joint("shoulderF", -sx, shY), elbowF: joint("elbowF", -Math.max(sx + 3, waistX + b.arm[0] * 0.55) - belly * 0.5 - eOut, shY + armLen * 0.5, slouch ? -9 : -2), handF: joint("handF", -Math.max(sx + 4, hipX + b.arm[1] * 0.6) - belly - hOut, shY + armLen * hDrop, hFwd),
    shoulderB: joint("shoulderB", sx, shY), elbowB: joint("elbowB", Math.max(sx + 3, waistX + b.arm[0] * 0.55) + belly * 0.5 + eOut, shY + armLen * 0.5, slouch ? -9 : -2), handB: joint("handB", Math.max(sx + 4, hipX + b.arm[1] * 0.6) + belly + hOut, shY + armLen * hDrop, hFwd),
    hipF: joint("hipF", -hx, m.y.hip), kneeF: joint("kneeF", -hx, m.y.hip / 2, 6), footF: joint("footF", -hx, -ankle),
    hipB: joint("hipB", hx, m.y.hip), kneeB: joint("kneeB", hx, m.y.hip / 2, 6), footB: joint("footB", hx, -ankle),
  };
  const eyeMid = project([0, m.y.eye, u * 0.9], vh("profile"));
  // Hip to ankle (the gaits' crouch, knee lift and heel kick are fractions of it).
  const legLen = r(Math.abs(j.footF[1] - j.hipF[1]));

  const views = Object.fromEntries((Object.keys(VIEWS) as ViewKey[]).map((v) => {
    const head = headView(m, vh(v));
    return [v, { head, body: bodyView(m, look, vw(v), head.underHair), face: faceView(m, look, vh(v)) }];
  })) as Record<ViewKey, { head: HeadView; body: ReturnType<typeof bodyView>; face: ReturnType<typeof faceView> }>;

  const longSleeves = ["jacket", "cardigan", "blazer"].includes(look.top);
  const shortSleeves = !longSleeves && !["tank", "overalls", "dress"].includes(look.top) || look.top === "overalls";
  const bareLegs = look.bottom !== "pants";
  const shorts = look.bottom === "shorts" || look.bottom === "bermuda";
  const skirted = look.bottom === "skirt" || look.bottom === "longSkirt";
  const shortsTo = look.bottom === "bermuda" ? 0.9 : 0.45;

  // Points of the head for props fitted to the body (a phone at the ear, a cigarette at the mouth),
  // where each drawn angle puts them: the near ear, the middle of the mouth, between the eyes, the top.
  const headPoints = Object.fromEntries((Object.keys(VIEWS) as ViewKey[]).map((v) => {
    const th = vh(v), sp = onSurface(m.head, th);
    return [v, {
      // The ear canal: on the near ear, between the height of the eyes and of the nose.
      ear: project([-u * 0.97, m.y.head + u * 0.22, -u * 0.02], th),
      // The other ear (the far hand's, when someone turned round keeps holding the phone).
      earB: project([u * 0.97, m.y.head + u * 0.22, -u * 0.02], th),
      // (Where the face's rules put the mouth in this angle.)
      mouth: views[v].face.mouthAt,
      eye: sp.point(0, m.y.eye, u * 0.04),
      top: project([0, m.y.top, 0], th),
    }];
  })) as Record<ViewKey, Record<"ear" | "earB" | "mouth" | "eye" | "top", P2>>;
  // The arm's radii at the shoulder, the elbow and the wrist: tube arms one width; TV proportions a
  // gentle taper.
  const tube = style.limbs === "tube";
  // (Heavy: fuller arms, the upper arm most — a tube arm tapers from it.)
  const elbowR = r((b.arm[0] + b.arm[1]) * 0.25 * G.arm[1]);
  const elbow0 = (b.arm[0] + b.arm[1]) * 0.25;
  const [shoulderR, wristR] = tv ? [r(b.arm[0] * 0.5 * G.arm[0]), r(b.arm[1] * 0.5 * G.arm[2])] : tube ? [r(elbow0 * G.arm[0]), r(elbow0 * G.arm[2])] : [r(b.arm[0] * 0.5 * G.arm[0]), r(b.arm[1] * 0.5 * G.arm[2])];
  // Arms of one line (TV proportions, tube arms): hands drawn as one silhouette with the forearm (no
  // line across the wrist), turned along the forearm at rest. (Outlined piece by piece on its own —
  // a palm, four fingers — a hand at the end of a tube arm was a glove stuck on it: under the arm's
  // round end, or over it with a line across the wrist.)
  const weld = tv || tube;
  // (A tube arm of one width is thicker at the wrist than a TV arm: its hand as wide as it at
  // least — narrower than the arm it ends, a hand is a stub on it.)
  const handR = (side: "F" | "B") => Math.max(b.hand, tv ? 0 : wristR * 1.9) * (side === "F" ? 1.2 : 1.16);
  const handOpts = (side: "F" | "B") => weld ? { wrist: wristR, cuff: longSleeves, heel: !longSleeves, dir: r((Math.atan2(j[`hand${side}`][1] - j[`elbow${side}`][1], j[`hand${side}`][0] - j[`elbow${side}`][0]) * 180) / Math.PI) } : {};
  // (Both hands in the skin's own colour, as the arms they end: a darker far hand reads as a glove.)
  const handArt = (side: "F" | "B", mirror = false) => cartoonHands(j[`hand${side}`], { r: handR(side), fill: "palette(skin)", line: "palette(skinLine)", stroke: lw(2.2), detail: lw(2.2 * 0.7), merged: style.limbs === "tube" && style.proportions === "cartoon", ...handOpts(side), ...(mirror ? { mirror } : {}) });
  // The forearm's skin over the heel of the hand (welded hands, bare wrists): a hand bent at the
  // wrist (a limp hand, a wave, a tipped glass) lies over the end of its own forearm there, and its
  // outline would show as a line inside the arm. Only where that skin is seen (`clip`): where a
  // sleeve or the body is in front of the forearm, the heel of the hand keeps its line. Stretched
  // from the wrist back along the forearm as posed, so it follows the bend and shortens with a
  // forearm seen on end (at a fixed length it came out past the elbow, a blob of skin with no
  // outline).
  const wristPart = (side: "F" | "B") => {
    const [hx, hy] = j[`hand${side}`], [ex, ey] = j[`elbow${side}`], l = Math.hypot(hx - ex, hy - ey) || 1;
    const rw = r(wristR + lw(2.2) * 0.1), back = Math.min(l * 0.3, b.hand * 0.6);
    return { id: `wrist${side}`, type: "hull", fill: "palette(skin)", clip: side === "F" ? "arms" : "armsB", covers: ["handF", "handB", "wristF", "wristB"], points: [
      { bone: `wrist${side}`, at: [r(hx), r(hy)], r: rw },
      { bone: `arm${side}2`, at: [r(hx + ((ex - hx) / l) * back), r(hy + ((ey - hy) / l) * back)], r: rw },
    ] };
  };
  const wristPatch = weld && !longSleeves;
  const art: Record<string, string> = {
    ...Object.fromEntries(Object.entries(handArt("F")).map(([k, v]) => [`handF_${k}`, v])),
    ...Object.fromEntries(Object.entries(handArt("B")).map(([k, v]) => [`handB_${k}`, v])),
    // TV proportions: each hand also drawn as the other one (its thumb across the fingers), for the
    // angles it is seen from its other side (`HAND_MIRROR`).
    ...(weld ? Object.fromEntries((["F", "B"] as const).flatMap((side) => Object.entries(handArt(side, true)).filter(([k]) => k !== "grip").map(([k, v]) => [`hand${side}_${k}M`, v]))) : {}),
  };

  // Asymmetric details: a second drawing of the hair and the torso, mirrored on the body, shown when
  // the character faces left (`side` control).
  const asym = look.top === "shirt" || !!look.pocketItem || !!look.earItem || look.hair === "sidePart" || !!look.hairLine || !!look.boutonniere;
  if (asym) {
    const mm = model(look, true, anatomy, style);
    for (const v of Object.keys(VIEWS) as ViewKey[]) {
      const s = SUFFIX[v], H = headView(mm, vh(v)), B = bodyView(mm, look, vw(v));
      art[`hairBack${s}M`] = H.hairBack;
      art[`hairFront${s}M`] = H.hairFront;
      art[`torso${s}M`] = B.torso;
    }
  }
  for (const v of Object.keys(VIEWS) as ViewKey[]) {
    const s = SUFFIX[v], V = views[v];
    art[`hairBack${s}`] = V.head.hairBack;
    art[`earsBack${s}`] = V.head.earsBack;
    art[`head${s}`] = V.head.head;
    art[`earsFront${s}`] = V.head.earsFront;
    art[`hairFront${s}`] = V.head.hairFront;
    if (V.head.hairCover) art[`hairCover${s}`] = V.head.hairCover;
    art[`tailBack${s}`] = V.head.tailBack;
    art[`tailFront${s}`] = V.head.tailFront;
    art[`neck${s}`] = V.body.neck;
    art[`torso${s}`] = V.body.torso;
    art[`skirt${s}`] = V.body.skirt;
    art[`nose${s}`] = V.face.extras;
    // Over the mouth: the nose (with its nostrils), then a moustache, glasses.
    art[`over${s}`] = V.head.noseOver + V.face.nose + V.face.over;
  }
  const F = views.profile.face;
  // (Anime eyes: eye by eye, each on its own bone — `animeEyeParts`; the eyes switch draws nothing.)
  const eyeSides = !!F.eyeSides;
  if (!eyeSides) {
    for (const [k, v] of Object.entries(F.eyeVariants)) art[`eye_${k}`] = v;
    art.pupils = F.pupils;
    for (const [k, v] of Object.entries(F.pupilVariants)) art[`pupils_${k}`] = v;
    art.lids = F.lids;
    for (const [k, v] of Object.entries(F.lashVariants)) art[`lash_${k}`] = v;
  }
  for (const [k, v] of Object.entries(F.fxs)) art[fxId(k)] = v;

  // The arms as solids on the 3D skeleton: the upper arm, the forearm (a round elbow between them),
  // a short sleeve over the upper arm, a watch — each drawn where it is nearest (a forearm bent
  // towards the camera in front of the upper arm, from any angle), cel shaded like the legs.
  const armBodies = (side: "F" | "B"): Record<string, unknown>[] => {
    const pt = (bone: string, t = 0) => ({ bone, ...(t ? { t } : {}) });
    const key = (k: string) => ({ fill: `palette(${k})`, ...(m.shade ? { shade: `palette(${k}Shade)` } : {}), stroke: `palette(${k}Line)`, strokeWidth: lw(SW), join: [k] });
    const up = `arm${side}1`, lo = `arm${side}2`;
    // Tube arms: one width from the shoulder to the wrist, the sleeve flush with it (a hem line).
    const elbow = elbowR, rw = wristR;
    // The head is drawn over the shoulder (`under`), not over the whole upper arm: the elbow's half
    // keeps its depth, so an elbow raised in front of the chest (a hand bringing something to the
    // mouth, under a dropped jaw) is drawn over the chin, not hidden behind it.
    const mid = r((shoulderR + elbow) / 2);
    // The shoulder the arm comes out of: the end of the torso's own shoulders (the round corner of
    // its drawing, `shoulderEnd`), a point of the body, not of the arm. What covers the top of the
    // arm — a short sleeve, or the arm itself — starts as that sphere, a hair inside the torso's
    // volume: the corner stays the torso's own drawing, whole, and the limb's outline leaves it
    // where the two volumes cross, on the corner's line — however the arm turns, from any side.
    // (Started at the arm's joint, lower and further in, and wider than the corner, it covered half
    // of the corner's line and came out beside it: a thin stretch, a step, a tick.)
    const end = shoulderEnd(m, side === "F" ? -1 : 1), cap = end.point, capR = r(end.r - SHOULDER_IN);
    // (A heavy arm is thicker than that corner: it starts no wider than it and fills out down to the
    // elbow's half, or its top would stand up over the shoulder's line as a ball.)
    const gap = Math.hypot(Math.abs(cap.at[0]) - sx, m.y.shoulder - shY);
    const rs = G.heavy > 0 ? Math.min(shoulderR, r(Math.max(capR - gap * 0.5, capR * 0.7))) : shoulderR;
    // Under a short sleeve the arm starts inside it, past the armpit: a sleeve hangs from the
    // shoulder's corner, the arm from its joint a little lower — its top would show under the
    // sleeve of a raised arm.
    const hem = 0.42, hemR = r(tv ? (rs + elbow) / 2 + 1.6 : Math.max(elbow, mid) + 0.8);
    const armR = (t: number) => rs + (mid - rs) * (t / SHOULDER_UNDER);
    const inAt = hem * 0.7, inR = r(Math.min(armR(inAt), capR + (hemR - capR) * 0.7 - gap * 0.3 - 0.4));
    const upper = shortSleeves && (tv || tube)
      ? [{ from: pt(up, inAt), to: pt(up, hem), r: [inR, r(armR(hem))], under: true }, { from: pt(up, hem), to: pt(up, SHOULDER_UNDER), r: [r(armR(hem)), mid], under: true }]
      : tv || tube
        ? [{ from: cap, to: pt(up, hem), r: [capR, r(armR(hem))], under: true }, { from: pt(up), to: pt(up, SHOULDER_UNDER), r: [rs, mid], under: true }]
        : [{ from: pt(up), to: pt(up, SHOULDER_UNDER), r: [rs, mid], under: true }];
    // The upper arm and the forearm are two bodies of one material (`join`): one piece at the elbow
    // — no line where they meet, round at the elbow they share — and two where
    // the arm folds over itself: a forearm brought up in front of the upper arm (hands held before
    // the chest, seen from the front) keeps its outline over it. As one body the fold had no line
    // at all: a single wide shape with the hand stuck on its side.
    const arm = key(longSleeves ? "top2" : "skin");
    // A bare forearm's round end has no line where its hand goes on from it (`open`): the hand's
    // own outline starts there, on the forearm's. Closed, it was a line across the wrist wherever
    // the hand is drawn under its arm — a hand behind the body's drawing (swung back in a walk,
    // the far one from the side), its arm in front of it: a hand behind the arm, apart from it.
    // (Open across the hand's width at the wrist — `silhouetteHands` — the round corners left;
    // centred on the heel of the hand, `on`, so it turns with a bent wrist: the end's line stays
    // on the outside of the bend, where the hand leaves it bare. A little less than the hand's
    // width: the outline is cut at a point of the grid, up to a step — a third of the corner —
    // early, and a line stopping short of the hand's is a break in the silhouette, one going a
    // hair into its heel is not seen.)
    const [hx, hy] = j[`hand${side}`], [ex, ey] = j[`elbow${side}`], l2 = Math.hypot(hx - ex, hy - ey) || 1;
    const foreLen = Math.hypot(...j3[`hand${side}`].map((v, i) => v - j3[`elbow${side}`][i])) || 1;
    const across = Math.min(0.4 * handR(side), rw) * 0.7, heel = 0.35 * handR(side);
    const open = wristPatch
      ? { open: [{ ...pt(lo, 0.96), r: r(Math.hypot(Math.sqrt(rw * rw - across * across) - 0.04 * foreLen - heel, across)), on: { bone: `hand${side}`, at: [r(hx + ((hx - ex) / l2) * heel), r(hy + ((hy - ey) / l2) * heel)] } }] }
      : {};
    // The arm (or its sleeve) is of one piece with the torso at the shoulder it comes out of, not
    // with the cloth or the skin further down: held in against a belly it keeps its line there.
    const vest = { joinAt: { ...cap, r: r(capR * SHOULDER_JOIN), to: pt(up, 1) } };
    const bodies: Record<string, unknown>[] = [
      { ...arm, ...vest, blend: 3, shapes: [...upper, { from: pt(up, SHOULDER_UNDER), to: pt(up, 1), r: [mid, elbow] }] },
      { ...arm, ...vest, ...open, shapes: [{ from: pt(lo), to: pt(lo, 0.96), r: [elbow, rw] }] },
    ];
    if (shortSleeves) bodies.push({ ...key("top"), ...vest, shapes: [tv || tube ? { from: cap, to: pt(up, hem), r: [capR, hemR], under: true } : { from: pt(up, -0.04), to: pt(up, hem), r: [r(b.arm[0] * 0.5 * G.arm[0] + 5), r(b.arm[0] * 0.5 * G.arm[0] + 6)], under: true }] });
    return bodies;
  };
  /** A body as an occluder: its shapes hide what is behind them, drawing nothing. */
  const occluder = (x: Record<string, unknown>) => ({ shapes: x.shapes, ...(x.blend ? { blend: x.blend } : {}) });
  // The far shoulder: its arm goes behind the drawing of the body, whose own outline then closes
  // round the corner as a ball set into the arm. The top of what comes out of the shoulder, painted
  // over that line (no outline of its own, inside the arm's), opens it down to the armpit, as on the
  // near side. Only where the two are of one material (a bare arm keeps the line of a dress), and
  // where the body is not well in front of the shoulder (`joinAt`: from the side it covers it).
  const farShoulder = (): Record<string, unknown>[] => {
    // (The body as a rigid volume: it has no outline of its own, so past the edge of a shirt bent away
    // from the shoulder it would be a patch without a line.)
    const at = shoulderEnd(m, 1), torso = { ...torsoOccluder(m, look), drawing: undefined }, k = shortSleeves ? "top" : longSleeves ? "top2" : "skin";
    if (!(tv || tube) || !((torso as { join?: string[] }).join ?? []).includes(k)) return [];
    const inset = lw(SW) * 0.5, capR = at.r - SHOULDER_IN, arm = armBodies("B"), own = shortSleeves ? 2 : 0;
    // (The top of the arm's own cone, as far as it joins the body, behind the rest of the arm. On the
    // arm's axis instead, which starts at its joint — a heavy look's well outside the corner — it came
    // out over the sleeve's line; in front of the arm, over a forearm brought up to the shoulder;
    // whole down to the hem, over long hair and the line of the shirt's side.)
    const [first] = arm[own].shapes as { from: unknown; to: { t?: number }; r: [number, number] }[];
    const upper = Math.hypot(...j3.elbowB.map((v, i) => v - j3.shoulderB[i])), until = Math.min(1, (capR * (SHOULDER_JOIN - 1)) / (upper * (first.to.t ?? 1)));
    if (first.r[1] - inset <= 1 || capR - inset <= 1) return [];
    // (Not where a long fall of hair comes between the two: the body's line is whole against the hair,
    // and what stands out of it is a bit of cloth on the hair.)
    const between: ViewKey[] = look.hair === "long" || look.hair === "animeLong" ? ["q64", "q77", "side"] : [];
    const seen = between.length ? { visibleWhen: { part: "view", variant: (Object.keys(VIEWS) as ViewKey[]).filter((v) => !between.includes(v)) } } : {};
    return [{ id: "shoulderB", type: "solid", step: 2, ...seen, bodies: [torso, ...arm.filter((_, i) => i !== own).map(occluder), { fill: `palette(${k})`, ...(m.shade ? { shade: `palette(${k}Shade)` } : {}), join: [k], joinAt: { ...at.point, r: r(capR * SHOULDER_JOIN) }, shapes: [{ from: at.point, to: first.to, r: [r(capR - inset), r(first.r[1] - inset)], until: Math.round(until * 1000) / 1000 }] }] }];
  };
  // Both arms in one solid, the torso an occluder: each bit of an arm shows only where it is nearest
  // (a forearm in front of the chest hidden from behind, one arm over the other).
  // The head hides them as drawn: its cranium and its face down to the chin (a big head's jaw comes
  // down past the shoulders), a hair smaller — and, as a cartoon head is drawn over its shoulders,
  // it is drawn over the shoulder's half of the upper arms and the sleeves (`under`,
  // `SHOULDER_UNDER`) whatever their depth: a shoulder turned towards the camera never covers the
  // jaw. The elbow's half and the forearm keep their depth (a phone at the ear, a glass at the mouth,
  // an elbow raised in front of the chest under a dropped jaw).
  // It covers the head as drawn, outline included: the drawing is seen nearly level and put back on
  // the neck (`headAngle`), its chin a little lower than the volume's at the room's pitch — so the
  // volume grows by the outline and by that difference (the face's depth × the pitch left out).
  const grow = SW + u * 0.9 * Math.abs(Math.sin(pitch) - Math.sin(pitch * HEAD_PITCH)) + u * 0.02;
  const headOccluder = { blend: r(u * 0.2), over: r(u * 4), shapes: [...m.headParts, ...m.noseParts].map(([c, rad]) => ({ from: { bone: "head", at: [r(c[0]), r(c[1] - m.y.neckTop), r(c[2])] }, ellipsoid: rad.map((v) => r(v + grow)) })) };
  // The jaw a gape drops: a 3D bone from a hinge at the back of the head (at the mouth's height) to
  // the chin, nothing drawn on it (the dropped jaw is a morph of the face: `gapeView`). Turned by the
  // `jaw` control and the `gape` emotion (`JAW_TURN`° a weight), it takes this occluder down with
  // the drawn jaw — the cheeks to the chin, as cones from the head to the jaw — so the upper arms
  // stay behind a dropped chin. At rest it is inside the head's (it changes nothing).
  // (An anime chin barely drops — `ANIME_GAPE.drop` against the cartoon gape's 0.45 head radius a
  // weight — and its occluder with it.)
  const jawTurn = style.eyes === "anime" ? r(JAW_TURN * (ANIME_GAPE.drop / 0.45)) : JAW_TURN;
  // (An anime gape at weight 1 is already a small mouth inside the face.)
  const emotionGape = style.eyes === "anime" ? 1 : EMOTION_GAPE;
  const jawFrom: V3 = [0, m.y.mouth, -u * 0.5], jawTo: V3 = [0, m.y.head + u * anatomy.face.chinY - u * 0.2, u * 0.55];
  const jawOccluder = { over: r(u * 4), shapes: jawCones(m, jawTo, grow) };
  // The legs, the hips and a skirt hide the arms too (a hand behind the skirt).
  const legOccluders = ((legsSolid(m, look, j, anatomy.limbs.calf).bodies as Record<string, unknown>[]) ?? []).filter((x) => x.fill).map(occluder);
  // Each arm its own solid (as a cut-out animator keeps the far arm on its own layer): the other arm
  // an occluder in it. The far arm's (`armsB`) goes behind the whole drawing of the body while its
  // upper arm is behind the torso (`rig3d.chains`): the torso's own outline then covers where it goes
  // in — no sliver along the outline, no stump cut off by the torso's volume — and comes back to its
  // place, composited by depth, when it is not.
  // Something on the back (`look.backpack`): it hides the arms behind it (seen from behind).
  const pack = backpackBodies(m, look);
  // (And a cape, the same way.)
  const cape = capeBodies(m, look);
  const packOccluders = [...(pack?.occluder ?? []), ...(cape?.occluder ?? [])];
  const armsBSolid = { id: "armsB", type: "solid", step: 2, bodies: [torsoOccluder(m, look), headOccluder, jawOccluder, ...legOccluders, ...packOccluders, ...armBodies("F").map(occluder), ...armBodies("B")] };
  const armsSolid = { id: "arms", type: "solid", step: 2, bodies: [torsoOccluder(m, look), headOccluder, jawOccluder, ...legOccluders, ...packOccluders, ...armBodies("B").map(occluder), ...armBodies("F")] };
  // The backpack's solids: from the front and the sides the box is behind the body — drawn first,
  // under everything (the far arm, the hair, the torso, the near arm all over it); from behind it is
  // drawn over the torso and the legs (`BACKPACK_BACK_VIEWS`), the arms hidden behind it by depth.
  // The straps go over the torso wherever they are nearer than it.
  const packSolids = pack
    ? {
        under: { id: "backpack", type: "solid", step: 2, visibleWhen: { part: "view", variant: [...BACKPACK_FRONT_VIEWS] }, bodies: pack.box },
        over: [
          { id: "backpackBack", type: "solid", step: 2, visibleWhen: { part: "view", variant: [...BACKPACK_BACK_VIEWS] }, bodies: pack.box },
          { id: "backpackStraps", type: "solid", step: 2, bodies: [torsoOccluder(m, look), headOccluder, ...packOccluders, ...pack.straps] },
        ],
      }
    : undefined;
  // A wristwatch: a band round a forearm, its own solid behind the same occluders as the arms (and
  // the arms themselves), one per wrist. The wearer keeps it on the same wrist whichever way they
  // face: the near arm facing right, the far arm facing left (the rig mirrored) — `sideSwitch`
  // (set by the `side` control from the actor's facing) picks the wrist.
  const watchSolids = look.watch
    ? (["F", "B"] as const).map((side) => ({
        id: `watch${side}`, type: "solid", step: 2,
        visibleWhen: { part: "sideSwitch", variant: side === "F" ? "r" : "l" },
        bodies: [
          torsoOccluder(m, look), headOccluder, jawOccluder, ...legOccluders, ...packOccluders, ...armBodies("B").map(occluder), ...armBodies("F").map(occluder),
          { fill: "palette(watch)", ...(m.shade ? { shade: "palette(watchShade)" } : {}), stroke: "palette(watchLine)", strokeWidth: lw(2.2), shapes: [{ from: { bone: `arm${side}2`, t: 0.8 }, to: { bone: `arm${side}2`, t: 0.88 }, r: r(b.arm[1] * 0.5 + 2.5) }] },
        ],
      }))
    : [];
  // (The ponytail's bone where the head's drawing puts it.)
  const tail = m.tail ? [project(m.tail.pivot, vh("profile")), project(m.tail.end, vh("profile"))] : undefined;
  const parts: Record<string, unknown>[] = [
    // Which side of the body faces the camera (set by the `side` control): picks the watch's wrist.
    { id: "sideSwitch", type: "switch", bone: "root", variants: { r: "", l: "" }, default: "r" },
    // The face details' states (set by the emotions and the `faceFx` control; their drawings, one per
    // drawn angle, are shown by them).
    ...Object.entries(FACE_FX).map(([id, variants]) => ({ id, type: "switch", bone: "root", variants: Object.fromEntries(["off", ...variants].map((v) => [v, ""])), default: "off" })),
    ...(cape ? [{ id: "cape", type: "solid", step: 2, visibleWhen: { part: "view", variant: [...BACKPACK_FRONT_VIEWS] }, bodies: cape.cape }] : []),
    ...(packSolids ? [packSolids.under] : []),
    { id: "shadow", type: "rigid", bone: "ground", art: `<ellipse cx="4" cy="2" rx="${r(b.H * 1.6 + 20)}" ry="${r(8 + b.H * 0.08)}" fill="#000" opacity="0.18"/>` },
    ...(tail ? [{ id: "tailBack", type: "rigid", bone: "tail", art: "tailBack" }] : []),
    { id: "hairBack", type: "rigid", bone: "hair", art: "hairBack" },
    { id: "neck", type: "rigid", bone: "neck", art: "neck" },
    { id: "torso", type: "rigid", bone: "body", art: "torso" },
    ...farShoulder(),
    // The legs, the hips and a skirt: volumes on the 3D skeleton, drawn from the view every frame
    // (cel shaded, a knee over its shin, one thigh over the other), over the torso only where they
    // are nearer than it.
    legsSolid(m, look, j, anatomy.limbs.calf),
    ...(cape ? [{ id: "capeBack", type: "solid", step: 2, visibleWhen: { part: "view", variant: [...BACKPACK_BACK_VIEWS] }, bodies: cape.cape }] : []),
    ...(packSolids?.over ?? []),
    { id: "earsBack", type: "rigid", bone: "head", art: "earsBack" },
    { id: "head", type: "rigid", bone: "head", art: "head" },
    // The jaw that drops with a gape (`gapeView`): skin over the rest chin, its new lower outline.
    ...jawParts(F, ""),
    { id: "nose", type: "rigid", bone: "head", art: "nose" },
    { id: "eyes", type: "switch", bone: "head", variants: Object.fromEntries(Object.keys(F.eyeVariants).map((k) => [k, eyeSides ? "" : `eye_${k}`])), default: "open" },
    ...(eyeSides
      ? animeEyeParts(F, "", art)
      : [
          { id: "pupils", type: "rigid", bone: "pupils", art: "pupils", visibleWhen: { part: "eyes", variant: irisOf(F.eyeVariants, "wide" in F.pupilVariants) } },
          ...Object.keys(F.pupilVariants).map((k) => ({ id: `pupils_${k}`, type: "rigid", bone: "pupils", art: `pupils_${k}`, visibleWhen: { part: "eyes", variant: k } })),
          ...Object.keys(F.lashVariants).map((k) => ({ id: `lash_${k}`, type: "rigid", bone: "head", art: `lash_${k}`, visibleWhen: { part: "eyes", variant: k } })),
          { id: "lids", type: "rigid", bone: "head", art: "lids", visibleWhen: { part: "eyes", variant: "half" } },
        ]),
    { id: "mouth", type: "morph", bone: "head", fill: "palette(mouth)", stroke: LIPS, strokeWidth: LIPS_W, attrs: { "stroke-linejoin": "round" }, base: F.mouth.base, shapes: F.mouth.shapes },
    // Inside the mouth: clipped by its shape (never past the lips).
    { id: "tongue", type: "morph", bone: "head", fill: "palette(tongue)", base: F.tongue.base, shapes: F.tongue.shapes, clip: "mouth" },
    { id: "teeth", type: "morph", bone: "head", fill: "#ffffff", ...(style.eyes === "anime" ? teethStroke(style, WEIGHT.w) : toothInk(lw(SW))), base: F.teeth.base, shapes: F.teeth.shapes, clip: "mouth" },
    { id: "hairFront", type: "rigid", bone: "hair", art: "hairFront" },
    ...(tail ? [{ id: "tailFront", type: "rigid", bone: "tail", art: "tailFront" }] : []),
    { id: "earsFront", type: "rigid", bone: "head", art: "earsFront" },
    // The nose, a moustache, glasses: over the mouth and over the hair at the sides of the face.
    { id: "over", type: "rigid", bone: "head", art: "over" },
    { id: "brows", type: "morph", bone: "head", fill: "palette(brow)", base: F.brows.base, shapes: F.brows.shapes },
    ...fxParts(F.fxs, ""),
    armsBSolid,
    armsSolid,
    ...watchSolids,
    ...(["B", "F"] as const).map((side) => ({
      id: `hand${side}`, type: "switch", bone: `hand${side}`, variants: { open: `hand${side}_open`, fist: `hand${side}_fist`, point: `hand${side}_point`, grip: `hand${side}_grip`, cup: `hand${side}_cup` }, default: style.hands,
      // The thumbs towards the body from the front and from behind: the hand on the far side of the
      // picture there is drawn as its mirror image (a hand holding something keeps its grip's drawing).
      ...(weld ? { alt: [{ when: { part: "view", variant: [...HAND_MIRROR[side]] }, variants: { open: `hand${side}_openM`, fist: `hand${side}_fistM`, point: `hand${side}_pointM`, cup: `hand${side}_cupM` } }] } : {}),
    })).flatMap((p, i) => (wristPatch ? [p, wristPart(i ? "F" : "B")] : [p])),
  ];

  // Secondary motion, as in hand-drawn animation: the body jiggles, forearms and the head drag a
  // little behind and settle (follow-through), a ponytail swings, big hair bounces.
  const cloth = clothBones(m, look, j3);
  const physics: Record<string, unknown>[] = [
    { type: "jiggle", bone: "body", stiffness: anatomy.physics.body[0], damping: anatomy.physics.body[1], translate: 0.04, squash: 0.03 },
    { type: "spring", bones: ["armF2"], stiffness: anatomy.physics.forearms[0], damping: anatomy.physics.forearms[1], gravity: [0, 0], inertia: 0.35 },
    { type: "spring", bones: ["armB2"], stiffness: anatomy.physics.forearms[0], damping: anatomy.physics.forearms[1], gravity: [0, 0], inertia: 0.35 },
    { type: "spring", bones: ["head"], stiffness: anatomy.physics.head[0], damping: anatomy.physics.head[1], gravity: [0, 0], inertia: 0.15 },
    ...(tail ? [{ type: "spring", bones: ["tail"], stiffness: anatomy.physics.tail[0], damping: anatomy.physics.tail[1], gravity: [0, 260], inertia: 0.7 }] : []),
    ...(m.bouncy ? [{ type: "jiggle", bone: "hair", stiffness: anatomy.physics.hair[0], damping: anatomy.physics.hair[1], translate: 0.012, squash: 0.12 }] : []),
    ...cloth.map((c) => ({ type: "spring", bones: [c.id], stiffness: c.stiffness, damping: c.damping, gravity: [0, 0], inertia: 0.8, limit: c.limit })),
  ];

  const skeleton = [
    { id: "root" },
    { id: "ground" },
    { id: "hips", parent: "root", from: [0, r(m.y.hip)], to: [0, r(m.y.hip - 10)], mass: 2 },
    { id: "body", parent: "hips", from: [0, r(m.y.hip)], to: [0, r(m.y.torsoTop)], mass: 2 },
    { id: "neck", parent: "body", from: [0, r(m.y.torsoTop)], to: [0, r(m.y.neckTop)], mass: 1, limits: { rotation: [-25, 25] } },
    { id: "head", parent: "neck", from: [0, r(m.y.neckTop)], to: [0, r(m.y.top)], mass: 1.4, limits: { rotation: [-40, 40] } },
    { id: "hair", parent: "head", from: [0, r(m.y.head)], to: [0, r(m.y.top - u * 0.2)], mass: 0.6 },
    // (The jaw: a 3D bone, nothing drawn on it — see `jawOccluder`.)
    { id: "jaw", parent: "head", from: project(jawFrom, vh("profile")).map(r), to: project(jawTo, vh("profile")).map(r), mass: 0.2 },
    ...(tail ? [{ id: "tail", parent: "head", from: [r(tail[0][0]), r(tail[0][1])], to: [r(tail[1][0]), r(tail[1][1])], mass: 0.4 }] : []),
    // (The pupils' pivot on the drawn eye.)
    { id: "pupils", parent: "head", from: [r(eyeMid[0]), r(eyeMid[1])] },
    // (Anime eyes: a bone per eye and angle, and one per iris under the pupils.)
    ...(eyeSides ? animeEyeBones(views) : []),
    ...(["ear", "earB", "mouth", "eye", "top"] as const).map((k) => ({ id: `${k}Pt`, parent: "head", from: [r(headPoints.profile[k][0]), r(headPoints.profile[k][1])] })),
    ...limbBones({ ...j, toeF: 30 * b.shoe, toeB: 30 * b.shoe }),
    ...cloth.map((c) => ({ id: c.id, parent: c.parent, from: at(...c.from), to: at(...c.to), mass: 0.5 })),
    // (The wrists: the forearms' ends as drawn, turned with them and never stretched — see `wristPart`.)
    ...(wristPatch ? (["F", "B"] as const).map((side) => ({ id: `wrist${side}`, parent: `arm${side}2`, from: j[`hand${side}`], inheritScale: false })) : []),
  ] as { id: string; from?: P; to?: P; parent?: string }[];
  const top2 = look.top2 ?? shade(look.topColor, 0.75);
  const doc = {
    format: "toon",
    version: 1,
    name: look.name,
    // Seated facing the camera: half the thigh shows; skirts sit with the knees together.
    // The anatomy it was made from travels with it (edit it and rebuild with `opts.anatomy`).
    meta: {
      description: `${look.name}: TV-cartoon human (three-quarter view facing right; front, half, side, away and back views)`,
      anatomy,
      // Rules checked on the drawings (the mouth clear of the nose in every drawn angle).
      anatomyIssues: [
        ...checkAnatomy(anatomy).filter((x) => x.severity === "warning"),
        ...(Object.keys(VIEWS) as ViewKey[]).filter((v) => views[v].face.visible && !views[v].face.mouthClear).map((v) => ({ severity: "error", rule: "mouth-nose-view", message: `in the ${v} view a mouth shape still touches the nose or leaves the face` })),
      ],
    },
    palette: {
      ink: INK,
      skin: look.skin,
      skinDark: shade(look.skin, 0.86),
      hair: look.hairColor,
      hairDark: shade(look.hairColor, 0.72),
      top: look.topColor,
      topDark: shade(look.topColor, 0.8),
      top2,
      top2Dark: shade(top2, 0.8),
      pocket: shade(look.topColor, 0.92),
      bottom: look.bottomColor,
      bottomDark: shade(look.bottomColor, 0.8),
      shoes: look.shoeColor ?? (look.shoes === "studded" ? "#232323" : look.shoes === "canvas" ? "#2f6fc0" : look.shoes === "dress" ? "#4a2f22" : "#e84a3c"),
      sole: "#f4f1ea",
      socks: look.socks ?? "#ffffff",
      accent: look.accent ?? "#ff6fa8",
      apron: look.apron ?? "#ffffff",
      // The inside of the mouth is always dark; lipstick colours the lips (the mouth's outline).
      mouth: "#5a1c26",
      lips: look.lipstick ?? "#5a1c26",
      tongue: "#d8606a",
      stripe: look.stripe ?? top2,
      flush: mix(look.skin, "#e0584f", 0.32),
      ...(look.noseColor ? { noseTint: look.noseColor } : {}),
      stubble: mix(look.skin, "#5b6577", 0.2),
      item: look.pocketItem?.color ?? "#f4f1ea",
      band: look.pocketItem?.band ?? "#c8282e",
      earItem: look.earItem === "pencil" ? "#f2c230" : "#f7f5ee",
      hat: look.hatColor ?? "#2f6fc0",
      hatDark: shade(look.hatColor ?? "#2f6fc0", 0.82),
      lapel: shade(top2, 0.88),
      tie: look.tie ?? "#8a1f2b",
      sweater: look.sweater ?? "#f2c230",
      jewel: look.necklace?.color ?? (look.necklace?.kind === "chain" ? "#e2b84a" : "#f7f3ea"),
      strap: look.suspenders ?? "#4a3426",
      watch: look.watch ?? "#d4af37",
      earTip: look.earItem === "pencil" ? "#e8d2a8" : "#d9894a",
      // (Anime: near the outline's tone, so they read over the bangs too.)
      brow: shade(look.hairColor, look.hairColor === "#d8d4cc" ? 0.8 : style.eyes === "anime" ? 0.42 : 0.6),
      veil: look.veil ?? "#ffffff",
      flower: look.boutonniere ?? "#e23d5a",
      cape: look.cape ?? "#c8282e",
      ...(look.backpack ? { pack: look.backpack.color, packTrim: look.backpack.trim ?? shade(look.backpack.color, 0.55), packEmblem: look.backpack.emblem ?? look.backpack.color } : {}),
      // (Anime: the blush's hatching in red, not in the outline's ink — under an eye it read as lashes.)
      ...(style.eyes === "anime" ? { flushMark: mix(mix(look.skin, "#e0584f", 0.32), "#c8382f", 0.55) } : {}),
      // Anime eyes: the iris, darker at the top, lighter at the bottom, a deep pupil; the hair's shine.
      iris: look.eyeColor ?? "#7a4a2c",
      irisDark: shade(look.eyeColor ?? "#7a4a2c", 0.55),
      irisLight: tone(look.eyeColor ?? "#7a4a2c", 1.2, 0.2),
      irisDeep: shade(look.eyeColor ?? "#7a4a2c", 0.3),
      hairLight: style.eyes === "anime" ? tone(look.hairColor, 1.1, 0.14) : mix(look.hairColor, "#ffffff", 0.38),
    },
    art,
    skeleton,
    parts,
    // (Points on the head are projected the way its drawing is: nearly level, put back on the neck.)
    anchors: {
      head: { bone: "head", at: project([0, m.y.eye - u * 0.1, u * 0.45], vh("profile")).map(r) },
      // Where props fit on the head, in every view (the points move with the drawing).
      ...Object.fromEntries((["ear", "earB", "mouth", "eye", "top"] as const).map((k) => [k, { bone: `${k}Pt`, at: [r(headPoints.profile[k][0]), r(headPoints.profile[k][1])] }])),
      face: { bone: "head", at: project([0, m.y.eye + u * 0.2, u * 0.9], vh("profile")).map(r) },
      // Held props turn with the hand (a phone at the ear, a bottle tipped to the mouth).
      hand: { bone: "handF", at: j.handF, turn: 1 },
      handB: { bone: "handB", at: j.handB, turn: 1 },
      fist: { bone: "handF", at: [r(j.handF[0] + b.hand * 0.8), j.handF[1]], turn: 1 },
      // The middle of each closed hand (where a gripped thing sits: the fingers wrap it there, not at the wrist).
      ...Object.fromEntries((["F", "B"] as const).map((side) => {
        const h = j[`hand${side}`], e = j[`elbow${side}`], d = Math.hypot(h[0] - e[0], h[1] - e[1]) || 1, R = b.hand * (side === "F" ? 1.2 : 1.16) * 0.58;
        return [side === "F" ? "palm" : "palmB", { bone: `hand${side}`, at: [r(h[0] + ((h[0] - e[0]) / d) * R), r(h[1] + ((h[1] - e[1]) / d) * R)], turn: 1 }];
      })),
      // The elbows: where a partner's hand hooks on, arm in arm.
      elbow: { bone: "armF2", at: j.elbowF },
      elbowB: { bone: "armB2", at: j.elbowB },
    },
    ik: limbIk,
    // 2.5D: the limbs, the torso and the head posed in 3D and projected for every drawn angle, so a
    // pose (sitting, a step towards the camera) reads from any side.
    rig3d: {
      bones: {
        hips: { from: [0, r(m.y.hip), 0], to: [0, r(m.y.hip - 10), 0] },
        body: { from: [0, r(m.y.hip), 0], to: [0, r(m.y.torsoTop), 0] },
        neck: { from: [0, r(m.y.torsoTop), 0], to: [0, r(m.y.neckTop), 0] },
        head: { from: [0, r(m.y.neckTop), 0], to: [0, r(m.y.top), 0] },
        jaw: { from: jawFrom.map(r), to: jawTo.map(r) },
        armF1: { from: j3.shoulderF, to: j3.elbowF }, armF2: { from: j3.elbowF, to: j3.handF },
        armB1: { from: j3.shoulderB, to: j3.elbowB }, armB2: { from: j3.elbowB, to: j3.handB },
        legF1: { from: j3.hipF, to: j3.kneeF }, legF2: { from: j3.kneeF, to: j3.footF },
        legB1: { from: j3.hipB, to: j3.kneeB }, legB2: { from: j3.kneeB, to: j3.footB },
        // The feet point forward (level: they turn with the body, not the shin).
        footF: { from: j3.footF, to: [j3.footF[0], j3.footF[1], r(34 * b.shoe)] },
        footB: { from: j3.footB, to: [j3.footB[0], j3.footB[1], r(34 * b.shoe)] },
        ...Object.fromEntries(cloth.map((c) => [c.id, { from: c.from, to: c.to }])),
      },
      views: Object.fromEntries((Object.keys(VIEWS) as ViewKey[]).map((v) => [v, r((VIEWS[v] * 180) / Math.PI)])),
      pitch: opts.pitch ?? 0,
      chains: [
        // The far arm's drawing, by its upper arm: behind the body's drawing while clearly behind,
        // but for a hand brought round in front of the body (`ahead`).
        // (Listed before the hands: chains brought in front of the body are drawn in this order,
        // and a hand is drawn over its own arm — after it, the end of the forearm closed over the
        // wrist as a line across the hand whenever both came forward: a crouch, a reach.)
        { bones: ["armB1"], parts: ["armsB"], margin: 2, limb: false, ahead: "armB2" },
        // The hands (drawings) by the depth of their forearm.
        { bones: ["armF2"], parts: ["handF", "wristF"], tip: true, margin: 6, behind: "arms" },
        { bones: ["armB2"], parts: ["handB", "wristB"], tip: true, margin: 6, behind: "arms" },
      ].map((c) => ({ ...c, parts: c.parts.filter((id) => parts.some((p) => p.id === id)) })),
      front: "handB",
      // (Behind the body, but in front of the hair falling down the back: seen from the front the far
      // arm was lost behind long hair. The hair of the angles from the side on, nearer than the far
      // arm, comes after it.)
      back: `hairBack${SUFFIX.q50}`,
      // The torso's drawing shortens when it leans towards or away from the viewer (never wider):
      // the sleeves and the neck stay on its shoulders.
      foreshorten: ["body"],
      // The torso as drawn (its occluder's ellipsoids) and the arm's half width: a far arm never lies
      // along the torso's outline in the picture (the torso clearance).
      torso: ((torsoOccluder(m, look, true).shapes as { from?: { at: number[] }; ellipsoid?: number[] }[]) ?? []).filter((x) => x.ellipsoid).map((x) => ({ bone: "body", at: x.from!.at, radii: x.ellipsoid! })),
      // (And its shoulders: the round bars of that occluder. A hand at the ear over thick ones went into them.)
      shoulders: (torsoOccluder(m, look).shapes as { from: { at: number[] }; to?: { at: number[] }; r?: number }[]).flatMap((x) => (x.to ? [{ bone: "body", from: x.from.at, to: x.to.at, r: x.r }] : [])),
      torsoGap: r((b.arm[0] * G.arm[0] + b.arm[1] * G.arm[2]) * 0.25),
      // Where a reached hand never goes: into the torso or the head, as drawn (a hand's half thickness
      // out of them).
      keepOut: [
        ...[torsoKeepOut(m, b.hand * 0.6)].map(([c, rad]) => ({ bone: "body", at: [r(c[0]), r(c[1] - m.y.hip), r(c[2])], radii: rad.map(r) })),
        // The head as drawn: the cranium with its hair, the face (a hand rests on its surface — on
        // the cheek, at the mouth — never inside it).
        ...headKeepOut(m, b.hand * 0.6).map(([c, rad]) => ({ bone: "head", at: [r(c[0]), r(c[1] - m.y.neckTop), r(c[2])], radii: rad.map(r) })),
      ],
      // Where the director's 3D reaches go: the mouth, the near ear, in front of the chest (a held
      // thing, a little to the near side).
      points: {
        mouth: { bone: "head", at: [0, r(m.y.mouth - m.y.neckTop), r(u * 0.92)] },
        eye: { bone: "head", at: [0, r(m.y.eye - m.y.neckTop), r(u * 0.88)] },
        ear: { bone: "head", at: [r(-u * 0.97), r(m.y.ear - m.y.neckTop), 0] },
        earB: { bone: "head", at: [r(u * 0.97), r(m.y.ear - m.y.neckTop), 0] },
        chest: { bone: "body", at: [r(-b.S * 0.3), r(-b.T * 0.42), r(G.belly.z + G.belly.r[2] + b.T * 0.32)] },
      },
    },
    physics,
    controls: {
      mouth: { type: "viseme", part: "mouth", ...(style.eyes === "anime" ? {} : { yield: TALK_YIELD }) },
      // The face looks along +x: `forward` turns the head bone's rest direction (up the neck) there.
      look: { type: "aim", targets: [{ bone: "head", forward: aimForward(skeleton, "head"), maxAngle: 14, weight: 0.35 }, { bone: "pupils", mode: "translate", radius: r(u * (style.eyes === "anime" ? 0.03 : 0.06)) }] },
      emotion: emotions({
        dead: { "parts.eyes.variant": "dead", "parts.mouth.morph.D": 0.6, "bones.head.rotation": 10 },
        ...ANIME_EMOTIONS,
        determined: { "parts.eyes.variant": "half", "parts.mouth.morph.frown": 0.4, "parts.brows.morph.cross": 1 },
        // At ease, the eyes open (the face of someone waiting, listening, sipping a drink) …
        calm: { "parts.eyes.variant": "open", "parts.mouth.morph.smile": 0.35 },
        // … and the eyes shut on purpose (meditating, savouring, "I am not listening"): a face for a
        // moment, never one to stand in for a whole scene — the eyes stay shut as long as it lasts.
        serene: { "parts.eyes.variant": "closed", "parts.brows.morph.cross": 0.3 },
        excited: { "parts.eyes.variant": "shine", "parts.mouth.morph.grin": 0.9, "parts.brows.morph.up": 0.8, "bones.head.rotation": -6 },
        annoyed: { "parts.eyes.variant": "half", "parts.mouth.morph.frown": 0.5, "parts.brows.morph.cross": 0.6, "bones.head.rotation": 3 },
        // A shocked face: eyes wide, brows up, the mouth a tall O inside the face (`SHOCK_MOUTH`: no
        // teeth, no corner turned up — a wide mouth with a row of teeth reads as a laugh) on a jaw
        // dropped a little (`EMOTION_GAPE` of the big gape). An anime face draws its own shock mouth
        // as the gape (`ANIME_GAPE`).
        // (The jaw that swallows something whole, a scream, a big yawn: the `jaw` control's.)
        gape: {
          "parts.eyes.variant": "wide",
          ...(style.eyes === "anime" ? { "parts.mouth.morph.gape": emotionGape } : { "parts.mouth.morph.shock": 1, "parts.jaw.morph.gape": emotionGape }),
          "bones.jaw.rotation": r(jawTurn * emotionGape), "parts.brows.morph.up": 1, "bones.head.rotation": -4,
        },
        // (A register's own: adventure's grin and shout, film's open laugh.)
        ...registerEmotions(style),
        ...(style.eyes === "anime" ? {} : CARTOON_EMOTIONS),
      }, style.eyes === "anime" ? undefined : EMOTION_TAKE),
      // The jaw on its own: `gape` (weighted: `{ gape: 2 }` unhinges it) or `shut`.
      jaw: { type: "pose", poses: { shut: {}, gape: { "parts.mouth.morph.gape": 1, "bones.jaw.rotation": jawTurn } } },
      // The face details on their own, over any emotion (an emotion may set them too).
      faceFx: FACE_FX_CONTROL,
      // Super-deformed at runtime: `chibi` shrinks the body to half (the root, which scales the 3D
      // body with it) and grows the head back so the figure is about 2.6 heads tall. A `pose` action
      // with a `duration` swaps over those frames (and back with `normal`).
      proportions: chibiControl(anatomy),
    },
    behaviors: [
      { type: "blink", id: "blink", part: "eyes", open: "open", closed: "closed", interval: [2.2, 4.8], duration: 0.12 },
      { type: "breathe", id: "breathe", bone: "body", amount: 0.012, period: 3.4 },
    ],
    // Gestures with anticipation and overshoot.
    clips: act(fluid({
      ...characterClips({
        // (TV proportions: long legs take long steps — the feet a little under half a leg apart at the
        // contact, the hips dropping into each step, the arms swinging wide, the head a touch late.)
        walk: tv
          ? loose
            // (Cartoon proportions: short legs that open wide and lift high, a bouncy body.)
            ? { a: r(0.29 * b.L), lift: r(0.17 * b.L), dur: 0.72, bob: r(0.05 * b.L), lean: 3, armSwing: 27, headLag: 0.06 }
            : { a: r(0.23 * b.L), lift: r(0.1 * b.L), dur: 0.84, bob: r(0.028 * b.L), lean: 3, armSwing: 34, headLag: 0.06 }
          : { a: r(26 * (b.L / 200)), lift: r(16 * (b.L / 200)), dur: 0.62, bob: 4, lean: 2, armSwing: 24 },
        // A cartoon run (`gait` flight): a third of the cycle in the air, long steps (0.3 of the leg
        // each way while planted: about two legs of travel a cycle), a deep down, the heel kicked up
        // behind, a runner's arms; 18 frames a cycle at 30 fps.
        run: { a: r(0.3 * legLen), lift: r(0.14 * legLen), dur: 0.6, bob: r(0.055 * legLen), lean: 12, armSwing: 44, crouch: 0.1, flight: 0.34, heel: 0.45, knee: 0.4, paw: 0.15, armStyle: "run" },
        jump: 80,
        hands: true,
        leg: legLen,
        foot: r(30 * b.shoe),
        // (A skirt's runs are cut to it: `skirtRun`.)
        ...(look.bottom === "skirt" ? { skirt: "short" as const } : look.bottom === "longSkirt" ? { skirt: "long" as const } : {}),
      }),
      ...humanClips(),
    }), { leg: legLen }, opts.acting),
  };
  (doc as { palette: Record<string, string> }).palette = registerTones(withTones(registerPalette(doc.palette, style), style.ink ? { ink: style.ink } : {}), style);
  // (The torso's front as drawn at a height — a heavy look's belly — and the forearm's thickness: hands
  // held in front of the body stay clear of it.)
  const torsoFront = (y: number) => {
    let z = -Infinity;
    for (let x = -G.belly.r[0]; x <= G.belly.r[0]; x += Math.max(1, G.belly.r[0] / 12)) z = Math.max(z, surfaceZ(m.torso, x, y) ?? -Infinity);
    return z;
  };
  gestures3d(doc as never, { u, sh: j3.shoulderF[1], sx: -j3.shoulderF[0], T: b.T, W: b.W, hip: m.y.hip, D: b.D, arm: armLen, front: torsoFront, wrist: b.arm[1] * G.arm[2], hand: handR("F"), leg: legLen, ...(opts.acting === undefined ? {} : { acting: opts.acting }), ...(style.eyes === "anime" ? { lookDown: m.eye.ry * 0.2 } : {}) });
  const turned = withSoftBody(withTurnaround(doc, views, sx, hx, !!tail, headPoints), { torsoTop: m.y.torsoTop, hip: m.y.hip, head: m.y.head, u, hair: anatomy.physics.hair });
  // (Anime eyes: the chibi switch grows each eye about its middle.)
  if (eyeSides) withAnimeChibi(turned as never, chibiEyes(anatomy.face.eye, u), m.y.brow);
  return turned;
}
