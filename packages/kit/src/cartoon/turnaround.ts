/**
 * The other drawn angles as views (`withTurnaround`) and the head turning on its own (`withHeadTurn`).
 */
import { type ToonDoc, parsePath, pathPoints, pathToString, withPoints } from "@anime-studio/core";
import { type P } from "../rig";
import { type ViewSpec, withViews } from "../views";
import { type P2 } from "../volume";
import { type ViewKey, lw, Q, r, SUFFIX, SW, VIEWS } from "./draw";
import { faceView } from "./face";
import { fxGate, fxId, fxParts, irisOf } from "./expressions";
import { animeEyeParts } from "./animeEyes";

/** The jaw's parts of a view (`gapeView`): the skin of the dropped lower head, then its outline. */
export function jawParts(F: ReturnType<typeof faceView>, s: string): Record<string, unknown>[] {
  return [
    { id: `jaw${s}`, type: "morph", bone: "head", fill: "palette(skin)", base: F.jaw.base, shapes: F.jaw.shapes },
    ...(F.jawShade ? [{ id: `jawShade${s}`, type: "morph", bone: "head", fill: "palette(skinShade)", base: F.jawShade.base, shapes: F.jawShade.shapes }] : []),
    { id: `jawLine${s}`, type: "morph", bone: "head", fill: "none", stroke: "palette(skinLine)", strokeWidth: lw(SW), attrs: { "stroke-linejoin": "round", "stroke-linecap": "round" }, base: F.jawLine.base, shapes: F.jawLine.shapes },
  ];
}

/**
 * The other drawn angles as views (front, half, side, away, back), in turning order: arms and legs
 * move to where each angle puts them, the face parts of each angle follow the same emotions,
 * blinks and lip sync.
 */
export function withTurnaround(doc: Record<string, any>, views: Record<ViewKey, { face: ReturnType<typeof faceView>; head: { overArms: boolean } }>, sx: number, hx: number, tail: boolean, headPoints: Record<ViewKey, Record<"ear" | "earB" | "mouth" | "eye" | "top", P2>>): ToonDoc {
  const { stroke: LIPS, strokeWidth: LIPS_W } = doc.parts.find((p: { id: string }) => p.id === "mouth");
  // (Inked teeth — the adventure register's — are inked in every angle.)
  const { stroke: TS, strokeWidth: TW, attrs: TA } = doc.parts.find((p: { id: string }) => p.id === "teeth") ?? {};
  const teethInk = TS ? { stroke: TS, strokeWidth: TW, attrs: TA } : {};
  const cq = Math.cos(Q);
  const overTorso = doc.parts.some((p: { id: string }) => p.id === "shoulderB") ? "shoulderB" : "legs";
  const others = (Object.keys(VIEWS) as ViewKey[]).filter((v) => v !== "profile");
  const viewParts = (v: ViewKey) => {
    const s = SUFFIX[v];
    const before = (id: string, part: Record<string, unknown>) => ({ before: id, part });
    const list: { before?: string; part: Record<string, unknown> }[] = [
      ...(tail ? [before("neck", { id: `tailBack${s}`, type: "rigid", bone: "tail", art: `tailBack${s}` })] : []),
      before("neck", { id: `hairBack${s}`, type: "rigid", bone: "hair", art: `hairBack${s}` }),
      // The torso under the legs' solid (it is drawn over the torso where the legs are nearer) and
      // under the far shoulder's, where there is one.
      before(overTorso, { id: `neck${s}`, type: "rigid", bone: "neck", art: `neck${s}` }),
      before(overTorso, { id: `torso${s}`, type: "rigid", bone: "body", art: `torso${s}` }),
      before("arms", { id: `earsBack${s}`, type: "rigid", bone: "head", art: `earsBack${s}` }),
      before("arms", { id: `head${s}`, type: "rigid", bone: "head", art: `head${s}` }),
      ...(views[v].face.visible ? jawParts(views[v].face, s).map((p) => before("arms", p)) : []),
      before("arms", { id: `nose${s}`, type: "rigid", bone: "head", art: `nose${s}` }),
    ];
    const F = views[v].face;
    // (Anime eyes: eye by eye, each on its own bone.)
    if (F.visible && F.eyeSides) list.push(...animeEyeParts(F, s, doc.art).map((p) => before("arms", p)));
    else if (F.visible) {
      for (const [k, art] of Object.entries(F.eyeVariants)) {
        doc.art[`eye${s}_${k}`] = art;
        // (Each angle's eyes follow the main eyes' variant: blinks, emotions.)
        list.push(before("arms", { id: `eye${s}_${k}`, type: "rigid", bone: "head", art: `eye${s}_${k}`, visibleWhen: { part: "eyes", variant: k } }));
      }
      doc.art[`pupils${s}`] = F.pupils;
      doc.art[`lids${s}`] = F.lids;
      list.push(
        before("arms", { id: `pupils${s}`, type: "rigid", bone: "pupils", art: `pupils${s}`, visibleWhen: { part: "eyes", variant: irisOf(F.eyeVariants, "wide" in F.pupilVariants) } }),
        ...Object.entries(F.pupilVariants).map(([k, art]) => {
          doc.art[`pupils${s}_${k}`] = art;
          return before("arms", { id: `pupils${s}_${k}`, type: "rigid", bone: "pupils", art: `pupils${s}_${k}`, visibleWhen: { part: "eyes", variant: k } });
        }),
        ...Object.entries(F.lashVariants).map(([k, art]) => {
          doc.art[`lash${s}_${k}`] = art;
          return before("arms", { id: `lash${s}_${k}`, type: "rigid", bone: "head", art: `lash${s}_${k}`, visibleWhen: { part: "eyes", variant: k } });
        }),
        before("arms", { id: `lids${s}`, type: "rigid", bone: "head", art: `lids${s}`, visibleWhen: { part: "eyes", variant: "half" } }),
      );
    }
    if (F.visible) {
      list.push(
        before("arms", { id: `mouth${s}`, type: "morph", bone: "head", fill: "palette(mouth)", stroke: LIPS, strokeWidth: LIPS_W, attrs: { "stroke-linejoin": "round" }, base: F.mouth.base, shapes: F.mouth.shapes }),
        before("arms", { id: `tongue${s}`, type: "morph", bone: "head", fill: "palette(tongue)", base: F.tongue.base, shapes: F.tongue.shapes, clip: `mouth${s}` }),
        before("arms", { id: `teeth${s}`, type: "morph", bone: "head", fill: "#ffffff", ...teethInk, base: F.teeth.base, shapes: F.teeth.shapes, clip: `mouth${s}` }),
      );
    }
    // (Long hair on the back, seen from behind, is nearer than the shoulders and the arms: over them all.)
    const top = (id: string, part: Record<string, unknown>) => (views[v].head.overArms ? { part } : before(id, part));
    list.push(
      top("arms", { id: `hairFront${s}`, type: "rigid", bone: "hair", art: `hairFront${s}` }),
      ...(tail ? [top("arms", { id: `tailFront${s}`, type: "rigid", bone: "tail", art: `tailFront${s}` })] : []),
      top("arms", { id: `earsFront${s}`, type: "rigid", bone: "head", art: `earsFront${s}` }),
      top("arms", { id: `over${s}`, type: "rigid", bone: "head", art: `over${s}` }),
    );
    if (F.visible) list.push(before("arms", { id: `brows${s}`, type: "morph", bone: "head", fill: "palette(brow)", base: F.brows.base, shapes: F.brows.shapes }));
    // The face details of this angle (a sweat drop is drawn from behind too: on the side of the head).
    for (const [k, art] of Object.entries(F.fxs)) if (art) doc.art[fxId(k, s)] = art;
    list.push(...fxParts(F.fxs, s).map((p) => before("arms", p)));
    return list;
  };
  const face = ["eyes", "pupils", "lids", "mouth", "teeth", "tongue", "jaw", "jawShade", "jawLine", "brows", ...doc.parts.map((p: { id: string }) => p.id).filter((id: string) => /^(lash|pupils|fx[A-Z][a-z]+)_/.test(id))].filter((id) => doc.parts.some((p: { id: string }) => p.id === id));
  // Where an angle puts the shoulders and hips (relative to the three-quarter skeleton).
  const move = (theta: number, v: ViewKey) => {
    const c = Math.cos(theta);
    const pts = Object.fromEntries((["ear", "earB", "mouth", "eye", "top"] as const).map((k) => [`${k}Pt`, [r(headPoints[v][k][0] - headPoints.profile[k][0]), r(headPoints[v][k][1] - headPoints.profile[k][1])] as P]));
    return { armF1: [r(sx * (cq - c)), 0] as P, armB1: [r(sx * (c - cq)), 0] as P, legF1: [r(hx * (cq - c)), 0] as P, legB1: [r(hx * (c - cq)), 0] as P, ...pts };
  };
  const jaws = ["jaw", "jawShade", "jawLine"].filter((id) => doc.parts.some((p: { id: string }) => p.id === id));
  const spec: ViewSpec = {
    // (On the face, not at the ground: a head that stretches carries them where it carries the face.)
    eyes: { center: [r(headPoints.profile.eye[0]), r(headPoints.profile.eye[1])], parts: [] },
    mouth: { center: [r(headPoints.profile.mouth[0]), r(headPoints.profile.mouth[1])], parts: [] },
    profileOnly: ["hairBack", "neck", "torso", "earsBack", "head", "earsFront", "nose", "over", "hairFront", ...(tail ? ["tailBack", "tailFront"] : [])],
    hide: Object.fromEntries(others.map((v) => [v, face])),
    parts: Object.fromEntries(others.map((v) => [v, viewParts(v)])),
    move: Object.fromEntries(others.map((v) => [v, move(VIEWS[v], v)])),
    // (The jaw's parts have only the `gape` shape: the visemes leave them at rest.)
    mouths: ["teeth", "tongue", ...jaws, ...others.filter((v) => views[v].face.visible).flatMap((v) => ["mouth", "teeth", "tongue", ...jaws].map((k) => `${k}${SUFFIX[v]}`))],
    order: Object.keys(VIEWS),
    // (Running across the frame: three-quarters side-on — fully side-on, a big round head hides the eye.)
    travel: "q64",
  };
  const out = withViews(doc as unknown as ToonDoc, spec) as unknown as Record<string, any>;
  // The mouth control takes the gape as a shape too (`"gape"`, `{ gape: 2 }`: every view's mouth,
  // teeth, tongue and jaw), and `"shut"` (the rest viseme).
  out.controls.mouth.map = { shut: "X" };
  // The limbs are placed by the 3D projection (rig3d): the views' 2D limb moves and foot targets
  // would push the 3D legs and arms off.
  for (const pose of Object.values(out.controls.view.poses as Record<string, Record<string, unknown>>)) {
    for (const k of Object.keys(pose)) if (/^(ik\.foot[FB]\.[xy]|bones\.(arm|leg)[FB]1\.[xy])$/.test(k)) delete pose[k];
  }

  // Facing left (the rig mirrored): the mirrored drawings of the asymmetric details (`side`, set by
  // the scene from the actor's facing).
  const sideLeft: Record<string, unknown> = {};
  for (const p of out.parts) {
    if (p.type !== "rigid" || !/^(hairBack|hairFront|torso)[A-Z]?$/.test(p.id) || typeof p.art !== "string" || !out.art[`${p.art}M`]) continue;
    const key = p.art;
    delete p.art;
    Object.assign(p, { type: "switch", default: "r", variants: { r: key, l: `${key}M` } });
    sideLeft[`parts.${p.id}.variant`] = "l";
  }
  sideLeft["parts.sideSwitch.variant"] = "l";
  // (The control exists when anything depends on the side: a mirrored drawing, a part shown by
  // `sideSwitch` such as a watch.)
  const sided = out.parts.some((p: { visibleWhen?: { part: string } }) => p.visibleWhen?.part === "sideSwitch");
  if (Object.keys(sideLeft).length > 1 || sided) out.controls.side = { type: "pose", poses: { right: {}, left: sideLeft } };
  const suffixes = others.filter((v) => views[v].face.visible).map((v) => SUFFIX[v]);
  for (const pose of [out.controls.emotion, out.controls.jaw].flatMap((c) => Object.values(c.poses as Record<string, Record<string, unknown>>))) {
    for (const [k, v] of Object.entries({ ...pose })) {
      for (const s of ["", ...suffixes]) {
        // (The gape drops the jaw too.)
        if (k.startsWith("parts.mouth.morph.")) for (const part of ["mouth", "teeth", "tongue", ...(k === "parts.mouth.morph.gape" ? jaws : [])]) if (part !== "mouth" || s) pose[k.replace("parts.mouth.", `parts.${part}${s}.`)] = v;
        // (The jaw dropped on its own, under a mouth of another shape: all of its parts.)
        if (k === "parts.jaw.morph.gape") for (const part of jaws) if (part !== "jaw" || s) pose[`parts.${part}${s}.morph.gape`] = v;
        if (k.startsWith("parts.brows.morph.") && s) pose[k.replace("parts.brows.", `parts.brows${s}.`)] = v;
      }
    }
  }
  // Long hair falls behind the shoulders: where it covers the head, the shirt is drawn once more over
  // it, up to its edge on the face (the head and its hair are over the body, and a body that leans
  // came under them: the hair ended on the shirt with no line).
  const covered = (Object.keys(VIEWS) as ViewKey[]).filter((v) => out.art[`hairCover${SUFFIX[v]}`]);
  for (const v of covered) {
    const id = `hairCover${SUFFIX[v]}`;
    out.parts.splice(out.parts.findIndex((p: { id: string }) => p.id === `hairFront${SUFFIX[v]}`) + 1, 0, { id, type: "rigid", bone: "hair", art: id, opacity: 0 });
  }
  withHeadTurn(out, others);
  if (covered.length) {
    const clip = out.parts.map((p: { id: string }) => p.id).filter((id: string) => id.startsWith("hairCover"));
    const collars = covered.map((v) => {
      const { type, bone, art, variants, default: first } = out.parts.find((p: { id: string }) => p.id === `torso${SUFFIX[v]}`);
      const id = `collar${SUFFIX[v]}`;
      if (type === "switch") (out.controls.side.poses.left as Record<string, unknown>)[`parts.${id}.variant`] = "l";
      return { id, type, bone, ...(type === "switch" ? { variants, default: first } : { art }), clip, visibleWhen: { part: "view", variant: v } };
    });
    out.parts.splice(out.parts.findIndex((p: { id: string }) => p.id === "arms"), 0, ...collars);
  }
  return out as unknown as ToonDoc;
}

/** Head parts (per view): the head's own drawings, chosen by `headView`. */
const HEAD_PART = /^(lash|fxBlush|fxTears|fxSweat|fxVein|hairBack|hairCover|tailBack|earsBack|head|jawLine|jawShade|jaw|nose|eyes|eye|pupils|lids|mouth|teeth|tongue|over|hairFront|tailFront|earsFront|brows)([A-Z]?)(?:_(.+?))?(?:-[01])?$/;

/**
 * The head turns on its own (a listener looking at whoever speaks while sitting facing the TV): a
 * hidden `headView` switch picks the head's drawings — any drawn angle, or one mirrored (`~q50`:
 * turned the other way) — the `view` control sets it to the body's view, the `head` control
 * overrides it.
 */
function withHeadTurn(out: Record<string, any>, others: ViewKey[]) {
  const viewOf = (suffix: string): ViewKey => (suffix ? others.find((v) => SUFFIX[v] === suffix)! : "profile");
  const mirrorable = (v: ViewKey) => VIEWS[v] > 0.01 && VIEWS[v] < Math.PI - 0.01;
  const names = Object.keys(VIEWS) as ViewKey[];
  const allHead = [...names, ...names.filter(mirrorable).map((v) => `~${v}`)];
  // Mirroring: rigid art wrapped in a flip about the head's centre line (x = 0); morph paths flipped.
  const flipArt = (key: string) => {
    const k = `${key}~`;
    if (!out.art[k]) out.art[k] = `<g transform="scale(-1 1)">${out.art[key] ?? key}</g>`;
    return k;
  };
  const flipPath = (d: string) => pathToString(withPoints(parsePath(d), pathPoints(parsePath(d)).map(([x, y]) => [-x, y] as [number, number])));
  const added: Record<string, any>[] = [];
  const morphMirrors: Record<string, string> = {};
  const gate = (v: string) => ({ part: "headView", variant: v });
  const iris = irisOf(out.parts.find((p: { id?: string }) => p.id === "eyes").variants, out.parts.some((p: { id?: string }) => p.id === "pupils_wide"));
  for (const p of out.parts) {
    const m = HEAD_PART.exec(p.id ?? "");
    if (!m) continue;
    const v = viewOf(m[2]);
    const kind = m[1];
    const eyeVariant = kind === "eye" ? m[3] : undefined;
    // Gate on the head view (eye drawings also on the eyes' variant: blinks, emotions).
    const face = kind === "eye" || kind === "lash" || (kind === "pupils" && m[3]) ? { part: "eyes", variant: m[3]! } : kind === "pupils" ? { part: "eyes", variant: iris } : kind === "lids" ? { part: "eyes", variant: "half" } : kind.startsWith("fx") ? fxGate(kind, m[3]!) : undefined;
    p.visibleWhen = face ? { ...face, and: gate(v) } : gate(v);
    if (!mirrorable(v)) continue;
    const id = `${p.id}~`;
    let dup: Record<string, any> | undefined;
    if (p.type === "rigid") {
      dup = { ...p, id, art: flipArt(p.art) };
      // (An anime eye on its own bone: the mirrored eye on a mirrored bone — the chibi switch grows
      // it about its own middle.)
      const bone = out.skeleton.find((b: { id: string }) => b.id === p.bone);
      if (/^(eyeB|irisB)/.test(p.bone) && bone) {
        if (!out.skeleton.some((b: { id: string }) => b.id === `${p.bone}~`)) out.skeleton.splice(out.skeleton.indexOf(bone) + 1, 0, { ...bone, id: `${p.bone}~`, from: [r(-bone.from[0]), bone.from[1]] });
        dup!.bone = `${p.bone}~`;
      }
    }
    else if (p.type === "morph") {
      dup = { ...p, id, base: flipPath(p.base), shapes: Object.fromEntries(Object.entries(p.shapes as Record<string, string>).map(([k, d]) => [k, flipPath(d)])), ...(p.clip ? { clip: `${p.clip}~` } : {}) };
      morphMirrors[p.id] = id;
    } else if (p.type === "switch" && kind === "eyes") {
      // The main eyes switch holds the variant: its mirror is one drawing per variant.
      // (Anime eyes leave the switch's drawings empty: each eye is its own part.)
      for (const [k, key] of Object.entries(p.variants as Record<string, string>)) if (key) added.push({ after: p.id, part: { id: `eyes~_${k}`, type: "rigid", bone: p.bone, art: flipArt(key), visibleWhen: { part: "eyes", variant: k, and: gate(`~${v}`) } } });
    } else if (p.type === "switch") dup = { ...p, id, variants: Object.fromEntries(Object.entries(p.variants as Record<string, string>).map(([k, key]) => [k, flipArt(key)])) };
    if (!dup) continue;
    dup.visibleWhen = face ? { ...face, and: gate(`~${v}`) } : gate(`~${v}`);
    added.push({ after: p.id, part: dup });
  }
  for (const { after, part } of added) out.parts.splice(out.parts.findIndex((q: { id: string }) => q.id === after) + 1, 0, part);
  out.parts.splice(1, 0, { id: "headView", type: "switch", bone: "root", variants: Object.fromEntries(allHead.map((v) => [v, "viewNone"])), default: "profile" });
  // The face's opacity gating per view is replaced by the head view.
  for (const pose of Object.values(out.controls.view.poses as Record<string, Record<string, unknown>>)) {
    for (const k of Object.keys(pose)) {
      const m = /^parts\.([^.]+)\.opacity$/.exec(k);
      if (m && HEAD_PART.test(m[1])) delete pose[k];
    }
  }
  for (const [v, pose] of Object.entries(out.controls.view.poses as Record<string, Record<string, unknown>>)) pose["parts.headView.variant"] = v;
  // Emotions, visemes and the asymmetric side drive the mirrored parts too.
  for (const pose of [out.controls.emotion, out.controls.jaw].flatMap((c) => Object.values(c.poses as Record<string, Record<string, unknown>>))) {
    for (const [k, val] of Object.entries({ ...pose })) {
      const m = /^parts\.([^.]+)\.(morph\..+)$/.exec(k);
      if (m && morphMirrors[m[1]]) pose[`parts.${morphMirrors[m[1]]}.${m[2]}`] = val;
    }
  }
  const mouths = out.controls.mouth.part as string | string[];
  out.controls.mouth.part = [...(Array.isArray(mouths) ? mouths : [mouths]), ...Object.entries(morphMirrors).filter(([id]) => /^(mouth|teeth|tongue|jaw)/.test(id)).map(([, id]) => id)];
  const side = out.controls.side?.poses?.left as Record<string, unknown> | undefined;
  if (side) for (const [k, val] of Object.entries({ ...side })) {
    const m = /^parts\.([^.]+)\.variant$/.exec(k);
    if (m && out.parts.some((q: { id: string }) => q.id === `${m[1]}~`)) side[`parts.${m[1]}~.variant`] = val;
  }
  // The head's points (where props fit: the mouth, an ear…) go with the head's drawing, not the
  // body's view: the head control sets them (override) for its angle, mirrored ones flipped about the
  // head's middle.
  const pts = (["ear", "earB", "mouth", "eye", "top"] as const).filter((k) => out.skeleton.some((b: { id: string }) => b.id === `${k}Pt`));
  const fromX = (k: string) => (out.skeleton.find((b: { id: string; from?: number[] }) => b.id === `${k}Pt`)?.from?.[0] ?? 0) as number;
  const ptPose = (v: string): Record<string, number> => {
    const mirror = v.startsWith("~"), base = mirror ? v.slice(1) : v;
    const vp = (out.controls.view.poses[base] ?? {}) as Record<string, number>;
    const o: Record<string, number> = {};
    // (Offsets are in the head bone's frame: turned to setup space to mirror them.)
    const hb = out.skeleton.find((b: { id: string }) => b.id === "head") as { from: number[]; to: number[] };
    const th = Math.atan2(hb.to[1] - hb.from[1], hb.to[0] - hb.from[0]), c = Math.cos(th), sn = Math.sin(th);
    for (const k of pts) {
      const dx = vp[`bones.${k}Pt.x`] ?? 0, dy = vp[`bones.${k}Pt.y`] ?? 0;
      if (!mirror) {
        o[`bones.${k}Pt.x`] = r(dx);
        o[`bones.${k}Pt.y`] = r(dy);
        continue;
      }
      const sx = dx * c - dy * sn, sy = dx * sn + dy * c;
      const mx = -2 * fromX(k) - sx, my = sy;
      o[`bones.${k}Pt.x`] = r(mx * c + my * sn);
      o[`bones.${k}Pt.y`] = r(-mx * sn + my * c);
    }
    return o;
  };
  out.controls.head = { type: "pose", override: true, poses: Object.fromEntries(allHead.map((v) => [v, { "parts.headView.variant": v, ...ptPose(v) }])) };
}
