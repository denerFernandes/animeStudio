/**
 * Anime eyes eye by eye: each eye of each drawn angle on its own bone, so the chibi switch can grow
 * every eye about its own middle (chibi eyes are about a quarter of the head's height, a modern
 * anime face's about an eighth).
 */
import { restAngle } from "../util";
import { type P2 } from "../volume";
import { type ViewKey, r, SUFFIX, VIEWS } from "./draw";
import { type faceView } from "./face";
import { irisOf } from "./expressions";

type Doc = Record<string, any>;
type Face = ReturnType<typeof faceView>;

/**
 * How the chibi switch changes anime eyes, for an anatomy's eye (`[rx, ry]`, head radii) and head
 * radius `u`: `scale` grows each eye about its middle (to about 27 % of the head's height, at most
 * ×1.75), `down` lowers it (px: the chibi eye line sits lower), `rise` lifts the brows with the
 * eye's top (px).
 */
export function chibiEyes(eye: [number, number], u: number) {
  const ry = eye[1];
  const scale = r(Math.min(1.75, (0.27 * 2.28) / (2 * ry)));
  const down = r((scale - 1) * ry * u * 0.45);
  return { scale, down, rise: r((scale - 1) * ry * u * 0.95 - down) };
}

/**
 * The bones of anime eyes drawn eye by eye: for every drawn angle and eye, one on the head at the
 * eye's middle (`eyeB<suffix><0|1>`: the eye's drawings) and one under `pupils` (`irisB…`: its iris,
 * so the gaze still moves both irises).
 */
export function animeEyeBones(views: Record<ViewKey, { face: Face }>): Doc[] {
  const out: Doc[] = [];
  for (const v of Object.keys(VIEWS) as ViewKey[]) {
    const F = views[v].face;
    if (!F.visible || !F.eyeSides) continue;
    F.eyeSides.forEach((e, i) => {
      if (!e) return;
      const from: P2 = [r(e.at[0]), r(e.at[1])];
      out.push({ id: `eyeB${SUFFIX[v]}${i}`, parent: "head", from }, { id: `irisB${SUFFIX[v]}${i}`, parent: "pupils", from });
    });
  }
  return out;
}

/**
 * The parts of an angle's anime eyes, eye by eye (`-<0|1>` after the id): each variant, the iris, the
 * lash lines and the half-closed lid, each shown with its variant of the `eyes` switch; their
 * drawings are added to `art`.
 */
export function animeEyeParts(F: Face, s: string, art: Record<string, string>): Doc[] {
  const sides = (F.eyeSides ?? []).flatMap((e, i) => (e ? [{ e, i }] : []));
  const rigid = (id: string, bone: string, drawing: string, visibleWhen: Doc) => ((art[id] = drawing), { id, type: "rigid", bone, art: id, visibleWhen });
  return [
    ...Object.keys(F.eyeVariants).flatMap((k) => sides.map(({ e, i }) => rigid(`eye${s}_${k}-${i}`, `eyeB${s}${i}`, e.eyeVariants[k], { part: "eyes", variant: k }))),
    ...sides.map(({ e, i }) => rigid(`pupils${s}-${i}`, `irisB${s}${i}`, e.pupils, { part: "eyes", variant: irisOf(F.eyeVariants, false) })),
    ...Object.keys(F.lashVariants).flatMap((k) => sides.map(({ e, i }) => rigid(`lash${s}_${k}-${i}`, `eyeB${s}${i}`, e.lashVariants[k], { part: "eyes", variant: k }))),
    ...sides.map(({ e, i }) => rigid(`lids${s}-${i}`, `eyeB${s}${i}`, e.lids, { part: "eyes", variant: "half" })),
  ];
}

/**
 * The chibi pose of anime eyes: every eye bone (and its mirror, `~`) grown about its middle and
 * lowered, the brows (all angles, on a `browsB` bone) lifted with the eyes' tops.
 */
export function withAnimeChibi(doc: Doc, chibi: ReturnType<typeof chibiEyes>, browY: number) {
  const bones: Doc[] = doc.skeleton;
  const pose: Record<string, number> = doc.controls.proportions.poses.chibi;
  /** A screen offset as a bone's offset in its parent's frame (rest pose). */
  const offset = (bone: string, parent: string, dx: number, dy: number) => {
    const a = restAngle(bones as never, parent);
    pose[`bones.${bone}.x`] = r(dx * Math.cos(a) + dy * Math.sin(a));
    pose[`bones.${bone}.y`] = r(-dx * Math.sin(a) + dy * Math.cos(a));
  };
  for (const b of bones) {
    if (!/^(eyeB|irisB)/.test(b.id)) continue;
    pose[`bones.${b.id}.scaleX`] = chibi.scale;
    pose[`bones.${b.id}.scaleY`] = chibi.scale;
    offset(b.id, b.parent, 0, chibi.down);
  }
  bones.splice(bones.findIndex((b) => b.id === "head") + 1, 0, { id: "browsB", parent: "head", from: [0, r(browY)] });
  for (const p of doc.parts) if (/^brows[A-Z]?~?$/.test(p.id)) p.bone = "browsB";
  offset("browsB", "head", 0, -chibi.rise);
}
