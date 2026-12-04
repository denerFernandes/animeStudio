import { type Bounds, type Rig, type ToonDoc, type Value, compileRig, evaluatePose, nodeBounds, renderCharacter } from "@anime-studio/core";
import type { P } from "./rig";

/**
 * Measurements of a kit character used by the director (hand-holding, spacing): read from the
 * skeleton, not measured by hand. All values in setup space (facing right, feet at y = 0).
 */
export interface RigInfo {
  /** Rest positions of the hands (near F / far B). */
  hand: { F: P; B: P };
  /** Shoulder joints. */
  shoulder: { F: P; B: P };
  /** Upper + lower arm length. */
  armLength: { F: number; B: number };
  /** How the back view moves the shoulders (added to `shoulder`). */
  backShoulder: { F: P; B: P };
  /**
   * How far the drawing reaches in front of / behind the feet (snout, beak, cap, shell, a big head…):
   * measured from the character as drawn at rest (`drawnBounds`, main view) unless given.
   */
  extent: { front: number; back: number };
  /** Height of the top of the drawing (positive, px): measured as drawn unless given. */
  height: number;
  /** Hip joint (between the legs' joints): the point that sits on a saddle when riding. */
  hip?: P;
  /** Thigh + shin length (hip joint to ankle). */
  legLength?: { F: number; B: number };
  /**
   * Half thickness of the torso (back and belly, from the body's centre line): what rests on a bed
   * or the ground when lying. Not the reach (`extent` includes tails, backpacks, shells, snouts).
   */
  depth?: { back: number; front: number };
}

type Bone = { id: string; from?: P; to?: P };

// (`svgBounds`, `nodeBounds` and `Bounds` moved to core, which frames previews with them; the
// kit keeps exporting `svgBounds` and `Bounds`.)
export { type Bounds, svgBounds } from "@anime-studio/core";

/** The bones a part is drawn on (a solid: the bones of its drawn bodies, not its occluders). */
function partBones(part: Rig["parts"][number]): number[] {
  switch (part.type) {
    case "solid": return part.bodies.filter((b) => b.fill).flatMap((b) => b.shapes.flatMap((s) => (s.kind === "cone" ? [s.from.bone, s.to.bone] : [s.at.bone])));
    case "skinned": return part.influences;
    case "hose": return part.bones;
    case "hull": return part.points.map((q) => q.bone);
    default: return [part.bone];
  }
}

/**
 * Bounds of a character as drawn (`[minX, minY, maxX, maxY]`, character space: feet at y = 0,
 * facing right): the document compiled, its rest pose evaluated in `view` (a `view` control's pose,
 * when the rig has one — the main `profile` view by default), every part rendered and measured
 * through its transforms (`svgBounds`) — hair, hats, noses, tails included. Parts on a bone named
 * `ground` (the shadow on the floor) are left out, and so is anything `skip` names; `arms: false`
 * leaves out the arms too (the parts on the bones of the `handF` / `handB` chains and below them,
 * and solids drawing only those bones): they hang at rest and move with every gesture.
 */
export function drawnBounds(doc: ToonDoc, view = "profile", o: { controls?: Record<string, Value>; skip?: (partId: string) => boolean; arms?: boolean } = {}): Bounds | undefined {
  const rig = compileRig(doc);
  const viewControl = rig.controls.view as { type: string; poses?: Record<string, unknown> } | undefined;
  const controls: Record<string, Value> = { ...(viewControl?.type === "pose" && viewControl.poses?.[view] ? { view } : {}), ...(o.controls ?? {}) };
  const pose = evaluatePose(rig, { time: 0, controls });
  const left = new Set(rig.parts.filter((p) => partBones(p).some((b) => rig.bones[b]?.id === "ground")).map((p) => p.id));
  if (o.arms === false) {
    // The arms' bones: the hand chains and every bone below them.
    const arm = new Set(rig.ik.filter((k) => /^hand/.test(k.id)).flatMap((k) => k.bones));
    for (let grew = true; grew; ) {
      grew = false;
      rig.bones.forEach((b, i) => {
        if (!arm.has(i) && b.parent !== undefined && b.parent >= 0 && arm.has(b.parent)) (arm.add(i), (grew = true));
      });
    }
    for (const p of rig.parts) {
      const bones = partBones(p);
      if (arm.size && bones.length && bones.every((b) => arm.has(b))) left.add(p.id);
    }
  }
  return nodeBounds(renderCharacter(rig, pose, "", (id) => !left.has(id) && !o.skip?.(id)));
}

/**
 * Measurements of a rig for the director, read from its skeleton. `extent` and `height` are measured
 * from the character as drawn at rest in its main view unless given (`drawnBounds`, the arms left
 * out: whatever the head and body reach — a big head, hair, a cap's peak, a snout, a belly);
 * `view` picks the view measured (default `profile`).
 */
export function rigInfo(doc: ToonDoc, o: { extent?: { front: number; back: number }; height?: number; depth?: number | { back: number; front: number }; view?: string } = {}): RigInfo {
  const bones = new Map((doc.skeleton as Bone[]).map((b) => [b.id, b]));
  const from = (id: string): P => {
    const b = bones.get(id);
    if (!b?.from) throw new Error(`${doc.name}: bone "${id}" needs a setup-form "from"`);
    return b.from;
  };
  const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const move = ((doc.meta as { views?: { move?: Record<string, Record<string, P>> } } | undefined)?.views?.move?.back ?? {}) as Record<string, P>;
  const drawn = o.extent && o.height !== undefined ? undefined : drawnBounds(doc, o.view, { arms: false });
  const rd = (n: number) => Math.round(n * 100) / 100;
  return {
    hand: { F: from("handF"), B: from("handB") },
    shoulder: { F: from("armF1"), B: from("armB1") },
    armLength: {
      F: dist(from("armF1"), from("armF2")) + dist(from("armF2"), from("handF")),
      B: dist(from("armB1"), from("armB2")) + dist(from("armB2"), from("handB")),
    },
    backShoulder: { F: move.armF1 ?? [0, 0], B: move.armB1 ?? [0, 0] },
    extent: o.extent ?? { front: rd(Math.max(0, drawn?.[2] ?? 0)), back: rd(Math.max(0, -(drawn?.[0] ?? 0))) },
    height: o.height ?? rd(Math.max(0, -(drawn?.[1] ?? 0))),
    ...(o.depth !== undefined ? { depth: typeof o.depth === "number" ? { back: o.depth, front: o.depth } : o.depth } : {}),
    hip: [(from("legF1")[0] + from("legB1")[0]) / 2, (from("legF1")[1] + from("legB1")[1]) / 2],
    legLength: {
      F: dist(from("legF1"), from("legF2")) + dist(from("legF2"), from("footF")),
      B: dist(from("legB1"), from("legB2")) + dist(from("legB2"), from("footB")),
    },
  };
}
