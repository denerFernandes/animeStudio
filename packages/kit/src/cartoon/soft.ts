/**
 * The soft parts of a drawn body: a trunk that bends along its spine and hair that hangs and swings.
 * Both are deformers over the drawings of every angle, so the art stays as it was drawn at rest.
 */
import { svgBounds, type ToonDoc } from "@anime-studio/core";
import { r } from "./draw";

export interface SoftBody {
  /** Heights (setup space): the top of the trunk, the hips, the middle of the head; the head's radius. */
  torsoTop: number;
  hip: number;
  head: number;
  u: number;
  /** The springs of the hair (`CartoonAnatomy.physics.hair`): stiffness, damping. */
  hair: [number, number];
}

/** The most a lock turns at its joint (degrees): hair lies against the neck and the back, it does not go through them. */
const LOCK = 17;

/** How much the trunk curves for its lean, against an arc leaving the pelvis upright (1). */
const SPINE = 1.15;

/**
 * Adds to a character:
 *
 * - `spine` (a lattice over the torso's drawings, driven by the lean): the trunk leaves the pelvis
 *   along it and arrives at the shoulders leaning — a curve (the line of action), not a tilted plank.
 *   The shoulders, the neck and the hem stay where the skeleton has them.
 * - `lock1`, `lock2` (bones) and `locks` (a lattice over the hair's drawings), where the hair comes down
 *   past the jaw: the scalp stays on the skull, the length hangs towards the floor when the head tilts
 *   and swings after it (a spring).
 */
export function withSoftBody(doc: ToonDoc, o: SoftBody): ToonDoc {
  const on = (bone: string) => doc.parts.filter((p) => (p as { bone?: string }).bone === bone).map((p) => p.id);
  const bounds = (name: RegExp) => {
    let out: [number, number, number, number] | undefined;
    for (const [k, svg] of Object.entries(doc.art ?? {})) {
      const b = name.test(k) ? svgBounds(svg) : undefined;
      if (b) out = out ? [Math.min(out[0], b[0]), Math.min(out[1], b[1]), Math.max(out[2], b[2]), Math.max(out[3], b[3])] : [b[0], b[1], b[2], b[3]];
    }
    return out;
  };
  const deformers: unknown[] = [...(doc.deformers ?? [])], drivers: unknown[] = [...(doc.drivers ?? [])];
  const skeleton: unknown[] = [...doc.skeleton];
  let physics = [...(doc.physics ?? [])];

  const torso = bounds(/^torso/), trunk = on("body"), L = o.hip - o.torsoTop;
  if (torso && trunk.length && L > 1) {
    deformers.push({ id: "spine", type: "lattice", parts: trunk, bone: "body", box: [r(torso[0]), r(o.torsoTop), r(torso[2] - torso[0]), r(L)], cols: 2, rows: 4 });
    // An arc whose foot stands on the pelvis: its middle is L/2 · tan(lean/2) off the straight line, on
    // the side it leans away from (the lattice's two middle rows carry 3/4 of their own move there).
    const at = (deg: number) => r(-SPINE * (L / 2) * Math.tan((deg * Math.PI) / 360) / 0.75);
    const map = [-60, -30, 0, 30, 60].map((d) => [d, at(d)]);
    for (const k of [2, 3, 4, 5]) drivers.push({ driver: "bones.body.rotation", target: `deformers.spine.points.${k}.x`, map });
  }

  const hair = bounds(/^hair(Back|Front)/), locks = on("hair");
  const root = o.head + o.u * 0.15;
  if (hair && locks.length && hair[3] - root > o.u * 0.9) {
    const mid = root + (hair[3] - root) * 0.5;
    skeleton.push(
      { id: "lock1", parent: "hair", from: [0, r(root)], to: [0, r(mid)], mass: 0.7, hang: 0.8, limits: { rotation: [-LOCK, LOCK] } },
      { id: "lock2", parent: "lock1", from: [0, r(mid)], to: [0, r(hair[3])], mass: 0.5, hang: 0.25, limits: { rotation: [-LOCK, LOCK] } },
    );
    // (A net from the ears down: its two upper rows are the skull's, so the scalp never moves on it and
    // the length leaves it without a corner; the two lower ones are the locks'.)
    deformers.push({
      id: "locks",
      type: "lattice",
      parts: locks,
      bone: "hair",
      box: [r(hair[0]), r(root), r(hair[2] - hair[0]), r(hair[3] - root)],
      cols: 2,
      rows: 4,
      bind: { 4: "lock1", 5: "lock1", 6: "lock2", 7: "lock2" },
    });
    // (Its own springs, in place of the bounce of a whole head of hair: the scalp does not leave the skull.)
    physics = [...physics.filter((p) => (p as { bone?: string }).bone !== "hair"), { type: "spring", bones: ["lock1", "lock2"], stiffness: o.hair[0], damping: o.hair[1], gravity: [0, 0], inertia: 0.85, limit: LOCK } as never];
  }
  return { ...doc, skeleton, physics, ...(deformers.length ? { deformers } : {}), ...(drivers.length ? { drivers } : {}) } as ToonDoc;
}
