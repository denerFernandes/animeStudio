/**
 * 2.5D rigs (`rig3d`): the bones listed there are posed in 3D and projected for the current view.
 *
 * A bone's 2D `rotation` channel is a rotation about the body's sideways axis (the plane of a side
 * view: what a clip authored in profile means — an arm swinging forward, a knee bending), `turn`
 * a rotation about the vertical axis and `spread` one about the forward axis. Each frame, before
 * IK, the posed 3D skeleton is projected with the view's yaw (the `view` control → `rig3d.views`)
 * and the rig's pitch, and the 2D bones are set to match: their place, their direction and their
 * foreshortening (a squash). `sway` and `surge` move a bone's joint sideways and forwards. Leg IK
 * (feet planted while walking) is solved in the side plane — leaning sideways to the foot when the
 * hips move over it — before projecting, so walks foreshorten correctly from the front (which chains
 * are legs: `sideIk`).
 * A two-bone chain of 3D bones held on a target (`ikTarget`: a scene `reach`) is solved in 3D too,
 * on the plane through its root parallel to the picture, so the drawn limb (a solid posed on the 3D
 * bones) and its 2D bones agree. After that, every arm (a `chains` entry that is not a leg) is kept
 * out of the head (`keepOut`): the face clearance. Limbs nearer or farther than the body are drawn in
 * front of or behind it (`chains`).
 */
import type { Mat, Vec2 } from "./math";
import { DEG, angleOf, apply, applyLinear, clamp, invert, matAngle, multiply, wrapAngle } from "./math";
import type { PoseState } from "./pose";
import type { Rig, RigIk, RigPart } from "./rig";
import { boneLocalMatrix, composeWorld } from "./rig";
import { occluderDepthAt } from "./solid";

export type V3 = [number, number, number];
type M3 = number[]; // row-major 3×3

export interface CompiledRig3d {
  /** 3D bones in rig order: index, nearest 3D ancestor (−1), rest joint and tip. */
  bones: { index: number; parent: number; from: V3; to: V3 }[];
  byIndex: Map<number, number>;
  views: Record<string, number>;
  pitch: number;
  /**
   * `limb: false`: the bones only rank the parts (no foreshortening, no face clearance). `ahead`: a
   * bone whose tip in front of the body keeps the parts from going behind it (`rig3dDrawOrder`).
   */
  chains: { bones: number[]; parts: number[]; tip?: boolean; margin?: number; behind?: number; ahead?: number; limb?: false }[];
  front?: number;
  back?: number;
  body: number[];
  /**
   * `rig3d.foreshorten`: bones drawn as a volume (a torso) whose drawing follows the projection
   * (`PoseState.bfs`, `bfk`, `bfw`): shorter along the bone by its projected length over its rest
   * pose's in the same view, and sheared and narrowed so that the plane of the bone and its joints
   * stays where the pose puts it. `across`: that plane's second axis (body space at rest, a unit
   * vector across the bone towards the farthest joint that starts on it), none when every joint is
   * on the bone's line.
   */
  foreshorten: number[];
  across: Map<number, V3>;
  /** IK chains (indices into `rig.ik`) solved in the side plane before projecting: the legs. */
  sideIk: number[];
  /** `keepOut` ellipsoids on 3D bones: the bone (rig index), the centre (offset from the bone's rest joint, body space at rest) and the radii. */
  keepOut: { bone: number; at: V3; radii: V3 }[];
  /**
   * The face clearance (`applyRig3d`): each arm — a `chains` entry whose last bone and that bone's
   * 3D parent make a two-bone limb, not a leg (`sideIk`) — with the keep-outs (indices into
   * `keepOut`) its hand and forearm are kept out of: those on bones that are neither an ancestor
   * of the limb's root (the torso's, on `body`, which the shoulder hangs from) nor in the limb itself.
   */
  clear: { upper: number; lower: number; keepOut: number[] }[];
  /** The torso as drawn (`rig3d.torso`: ellipsoids on 3D bones) and an arm's half width (`torsoGap`), for the torso clearance. */
  torso: { bone: number; at: V3; radii: V3 }[];
  /** The torso's shoulders as drawn (`rig3d.shoulders`: round bars on 3D bones), for the body clearance of the forearm and the hand. */
  shoulders: { bone: number; from: V3; to: V3; r: number }[];
  torsoGap?: number;
}

/**
 * The IK chains a 2.5D rig solves in the side plane (`CompiledRig3d.sideIk`): a two-bone chain
 * of 3D bones that hangs — mostly vertical at rest, pointing down — and ends at the bottom of the
 * 3D skeleton (its rest tip within a tenth of the skeleton's height of the lowest 3D point): a leg
 * standing on the ground. Arms hang too but end at the hips; a tail ends behind.
 */
function sidePlaneChains(ik: RigIk[], bones: CompiledRig3d["bones"], byIndex: Map<number, number>): number[] {
  let minY = Infinity, maxY = -Infinity;
  for (const b of bones) for (const p of [b.from, b.to]) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  const floor = maxY - 0.1 * (maxY - minY);
  const out: number[] = [];
  ik.forEach((k, c) => {
    if (k.bones.length !== 2) return;
    const ia = byIndex.get(k.bones[0]), ib = byIndex.get(k.bones[1]);
    if (ia === undefined || ib === undefined) return;
    const d = sub3(bones[ib].to, bones[ia].from);
    const hangs = d[1] > 0 && d[1] >= Math.abs(d[0]) && d[1] >= Math.abs(d[2]);
    if (hangs && bones[ib].to[1] >= floor) out.push(c);
  });
  return out;
}

export function compileRig3d(rig: Pick<Rig, "bones" | "boneIndex" | "partIndex"> & { ik?: RigIk[] }, def: { bones: Record<string, { from: V3; to: V3 }>; views: Record<string, number>; pitch?: number; chains?: { bones: string[]; parts: string[]; tip?: boolean; margin?: number; behind?: string; ahead?: string; limb?: boolean }[]; front?: string; back?: string; body?: string[]; foreshorten?: string[]; keepOut?: { bone: string; at: V3; radii: V3 }[]; torso?: { bone: string; at: V3; radii: V3 }[]; shoulders?: { bone: string; from: V3; to: V3; r: number }[]; torsoGap?: number }): CompiledRig3d {
  const listed = new Set(Object.keys(def.bones));
  const bones: CompiledRig3d["bones"] = [];
  const byIndex = new Map<number, number>();
  for (const b of rig.bones) {
    if (!listed.has(b.id)) continue;
    let p = b.parent;
    while (p >= 0 && !listed.has(rig.bones[p].id)) p = rig.bones[p].parent;
    byIndex.set(b.index, bones.length);
    bones.push({ index: b.index, parent: p, from: def.bones[b.id].from, to: def.bones[b.id].to });
  }
  const bi = (id: string) => rig.boneIndex.get(id);
  const sideIk = sidePlaneChains(rig.ik ?? [], bones, byIndex);
  const keepOut = (def.keepOut ?? []).flatMap((k) => {
    const b = bi(k.bone);
    return b !== undefined && byIndex.has(b) ? [{ bone: b, at: k.at, radii: k.radii }] : [];
  });
  // The arms' face clearance: the chain's last bone and its 3D parent, unless a leg's.
  const ancestorOrSelf = (a: number, of: number) => {
    for (let p = of; p >= 0; p = rig.bones[p].parent) if (p === a) return true;
    return false;
  };
  const legBones = new Set(sideIk.flatMap((c) => rig.ik![c].bones));
  const clear: CompiledRig3d["clear"] = [];
  for (const c of def.chains ?? []) {
    if (c.limb === false) continue;
    const lower = bi(c.bones[c.bones.length - 1] ?? "");
    const li = lower !== undefined ? byIndex.get(lower) : undefined;
    if (lower === undefined || li === undefined) continue;
    const upper = bones[li].parent;
    if (upper < 0 || legBones.has(lower) || legBones.has(upper) || clear.some((x) => x.lower === lower)) continue;
    const ks = keepOut.flatMap((k, i) => (ancestorOrSelf(k.bone, upper) || ancestorOrSelf(upper, k.bone) ? [] : [i]));
    if (ks.length) clear.push({ upper, lower, keepOut: ks });
  }
  const torso = (def.torso ?? []).flatMap((k) => {
    const b = bi(k.bone);
    return b !== undefined && byIndex.has(b) ? [{ bone: b, at: k.at, radii: k.radii }] : [];
  });
  const shoulders = (def.shoulders ?? []).flatMap((k) => {
    const b = bi(k.bone);
    return b !== undefined && byIndex.has(b) ? [{ bone: b, from: k.from, to: k.to, r: k.r }] : [];
  });
  // Volumes: the plane of each one's joints — the bone and, across it, the farthest joint that
  // starts on it (a torso's shoulders).
  const foreshorten = (def.foreshorten ?? []).map(bi).filter((x): x is number => x !== undefined && byIndex.has(x));
  const across = new Map<number, V3>();
  for (const f of foreshorten) {
    const B = bones[byIndex.get(f)!];
    const ax = sub3(B.to, B.from), l2 = ax[0] * ax[0] + ax[1] * ax[1] + ax[2] * ax[2];
    if (l2 < 1e-9) continue;
    let far = 1e-3, dir: V3 | undefined;
    for (const c of bones) {
      if (c.parent !== f) continue;
      const d = sub3(c.from, B.from), t = (d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2]) / l2;
      const o: V3 = [d[0] - ax[0] * t, d[1] - ax[1] * t, d[2] - ax[2] * t], l = Math.hypot(o[0], o[1], o[2]);
      // (The first of two joints as far out on either side: a pair of shoulders gives one axis.)
      if (l > far + 1e-6) { far = l; dir = [o[0] / l, o[1] / l, o[2] / l]; }
    }
    if (dir) across.set(f, dir);
  }
  return {
    bones,
    byIndex,
    views: def.views,
    pitch: def.pitch ?? 0,
    chains: (def.chains ?? []).map((c) => ({ bones: c.bones.map(bi).filter((x): x is number => x !== undefined), parts: c.parts.map((p) => rig.partIndex.get(p)).filter((x): x is number => x !== undefined), ...(c.tip ? { tip: true } : {}), ...(c.margin !== undefined ? { margin: c.margin } : {}), ...(c.behind && rig.partIndex.get(c.behind) !== undefined ? { behind: rig.partIndex.get(c.behind) } : {}), ...(c.ahead && bi(c.ahead) !== undefined ? { ahead: bi(c.ahead) } : {}), ...(c.limb === false ? { limb: false as const } : {}) })),
    front: def.front ? rig.partIndex.get(def.front) : undefined,
    back: def.back ? rig.partIndex.get(def.back) : undefined,
    body: (def.body ?? ["body", "neck"]).map(bi).filter((x): x is number => x !== undefined),
    foreshorten,
    across,
    sideIk,
    keepOut,
    clear,
    torso,
    shoulders,
    ...(def.torsoGap ? { torsoGap: def.torsoGap } : {}),
  };
}

// ------------------------------------------------------------------ 3×3 rotations

const mul = (a: M3, b: M3): M3 => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
];
const mv = (m: M3, v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const I3: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** About the sideways axis (x), with the 2D rotation's sign: + swings a hanging limb backwards. */
const rx = (a: number): M3 => {
  const c = Math.cos(a), s = Math.sin(a);
  return [1, 0, 0, 0, c, s, 0, -s, c];
};
/** About the vertical axis: + turns the front (+z) towards +x. */
const ry = (a: number): M3 => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
};
/** About the forward axis (z): + swings a hanging limb towards −x (to the viewer's left in the front view). */
const rz = (a: number): M3 => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
};
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** The view `viewPoint` was last asked for, with its sines and cosines. */
const SEEN = { yaw: 0, pitch: 0, cy: 1, sy: 0, cp: 1, sp: 0 };

/** View space of a body-space point: screen x, screen y, depth (larger = nearer). */
export function viewPoint(p: V3, yaw: number, pitch: number): V3 {
  // (Every point of a pose is seen from the same angle: its sines are kept from the call before.)
  if (!Object.is(yaw, SEEN.yaw) || !Object.is(pitch, SEEN.pitch)) {
    SEEN.yaw = yaw; SEEN.pitch = pitch;
    SEEN.cy = Math.cos(yaw); SEEN.sy = Math.sin(yaw); SEEN.cp = Math.cos(pitch); SEEN.sp = Math.sin(pitch);
  }
  const { cy, sy, cp, sp } = SEEN;
  const X = p[0] * cy + p[2] * sy, Z = -p[0] * sy + p[2] * cy;
  return [X, p[1] * cp + Z * sp, -p[1] * sp + Z * cp];
}

// ------------------------------------------------------------------ the projection stage

export interface Rig3dFrame {
  /** Depth (view space) of each 3D bone: the middle of it, and its tip. */
  depth: Map<number, number>;
  tipDepth: Map<number, number>;
  /** Each 3D bone's tip in the picture (character space) and its depth. */
  tipView: Map<number, V3>;
  /** Posed 3D bones (in `CompiledRig3d.bones` order): joint position and rotation (row-major 3×3), body space. */
  pos: V3[];
  rot: number[][];
  /** The view (radians) and the screen offset of the projection (view x, y + `off` = character space). */
  yaw: number;
  pitch: number;
  off: Vec2;
  /** The IK chains (indices into `rig.ik`) placed in the side plane this frame: the 2D IK pass skips them. */
  sideIk: number[];
  /** The IK chains held on a target (`ikTarget`) that were solved in 3D this frame: the 2D IK pass skips them too. */
  ik3d: number[];
  /** How the picture-space face clearance moved each arm this frame (per `CompiledRig3d.clear` entry). */
  face: FaceClear[];
  /**
   * The uniform scale of the 3D body (the world scale of the first 3D bone's parent: a scaled root);
   * `pos` is already scaled about the first bone's joint, solids scale their shapes by it. Default 1.
   */
  k?: number;
  /**
   * Each `rig3d.foreshorten` volume's drawing (by index in `CompiledRig3d.bones`): its joint in the
   * picture (character space) and the linear map `A` (`[a, b, c, d]`: x' = a x + c y, y' = b x + d y)
   * from its rest pose's picture in this view, about that joint, to its drawing now. The solids'
   * occluders on the bone are placed with it (they stand for the drawing).
   */
  drawn?: Map<number, { o: Vec2; A: [number, number, number, number] }>;
}

/**
 * A way the picture-space face clearance moves an arm off the head: `1` its rotation forward, `-1`
 * back; `2` its spread out to its own side, `-2` in; `0` none.
 */
export type FaceWay = -2 | -1 | 0 | 1 | 2;

/**
 * How the picture-space face clearance moved one arm: the way (`FaceWay`) and how far — the turn
 * added to its upper bone's rotation and spread (degrees, before an authored clip's exemption scales
 * it). A scene carries it from frame to frame (`FaceCarry`).
 */
export interface FaceClear {
  way: FaceWay;
  turn: [number, number];
}

/**
 * The face clearance carried from the frame before (a scene's bake): each arm's `FaceClear` then and
 * the time since (seconds). The way is kept while the arm still covers the head, and the turn changes
 * by at most `FACE_SPEED` a second — an arm stays on the side of the head it went to, and where it
 * must go round to the other side (an arm swept right across the head) it crosses quickly instead of
 * jumping.
 */
export interface FaceCarry {
  arms: FaceClear[];
  dt: number;
}

/** An absolute IK target (character space), as `evaluatePose` gets it (`CharacterInput.ikTarget`). */
export interface IkHold {
  point: Vec2;
  weight: number;
  /** Where the forearm comes from at the grip (a unit vector in character space). */
  from?: Vec2;
  /** The side the elbow goes to on a limb of 3D bones, body space (over `from`): the pose's own, turned little by little into another. */
  pole?: V3;
  /**
   * How far the target is from the camera (view space: `viewPoint`'s depth, of the body at rest size);
   * left out, on the plane through the chain's root parallel to the picture.
   */
  depth?: number;
}

/**
 * The face clearance: a hand or forearm nearer a keep-out's centre than this normalised distance
 * (1: its surface) is inside it — one resting on the surface (a hand on the face, the kit's
 * `touch` gestures) is left alone — and is pushed out to `FACE_SHELL` (a hair past it, so that
 * the solved arm is out despite rounding: a step of 0.002 of the radius as a point crosses it).
 */
const FACE_CLEARANCE = 0.98;
const FACE_SHELL = 0.982;

/**
 * Poses the 3D bones and writes the matching 2D state (offsets, rotations, squash) so that
 * `computeWorld` reproduces the projection. `world` is the current world (for the hips' place).
 * Leg chains (`r3.sideIk`) with IK on and no absolute target are solved in the side plane first
 * and listed in the frame's `sideIk` for the 2D pass to skip; their mix is left as it is (springs
 * on a placed leg give way). `ikOffset` (the ground under a foot, a held foot) moves the target: its
 * vertical part as a height, its horizontal part along the side plane's forward axis (by 1 / sin yaw).
 *
 * A two-bone chain of 3D bones held on a target (`ikTargets`, not a leg) is solved in 3D and listed
 * in the frame's `ik3d` for the 2D pass to skip: the target (character space) is put on the plane
 * through the chain's root parallel to the picture (or at the hold's `depth`), the limb reaches it (`solveLimb3d`) bending
 * towards the grip's `from` (else the way the elbow bends in the pose, else down and back), and the
 * four channel values are blended with the pose's by the hold's weight. Then the face clearance,
 * of the whole arm (`r3.clear`): in 3D, an upper arm or elbow inside a keep-out (normalised distance
 * below `FACE_CLEARANCE`) turns the whole arm rigidly about the shoulder by the least that takes it
 * out (`clearUpperArm`), and a hand (the last bone's tip) or forearm (its middle) inside one has its
 * hand target moved out along the ellipsoid's normal and the limb solved again, the elbow kept the
 * way it bends. Before that, the body clearance (`clearBody`): an elbow, a forearm or a hand inside the
 * torso comes out to lie on it. And in the picture (`clearPicture`): an arm that covers the head's outline is moved
 * off it, scaled by 1 − `faceExempt[i]` (per `r3.clear` entry: the weight of a playing clip that
 * moves that arm and is not marked `clear` — authored motion is left as authored), the way and the
 * turn carried from the frame before (`faceFrom`, a scene's bake: the frame's `face`), then kept out
 * of the head in 3D again. `clearArms` false: none of these clearances (a step that looks at the legs).
 */
/** The last fraction of a leg's length over which its side-plane IK eases to full reach (soft IK). */
const SOFT_IK = 0.012;

export function applyRig3d(rig: Rig, r3: CompiledRig3d, s: PoseState, world: Mat[], ikTargets: Record<string, IkHold> | undefined, ikOffset?: Record<string, Vec2>, faceExempt?: number[], faceFrom?: FaceCarry, clearArms = true): Rig3dFrame {
  // The view control holds a name or (while blending) weights per name: the heaviest wins.
  const vc = s.controls.view as unknown;
  const view = typeof vc === "string" ? vc : vc && typeof vc === "object" && !Array.isArray(vc) ? Object.entries(vc as Record<string, number>).sort((x, y) => y[1] - x[1])[0]?.[0] ?? "profile" : "profile";
  const yaw = ((r3.views[view] ?? r3.views.profile ?? 0) * Math.PI) / 180;
  const pitch = (r3.pitch * Math.PI) / 180;
  // A scaled root (`bones.root.scaleX/Y`: a chibi swap) scales the whole 3D body uniformly: the pose
  // is solved at rest size and scaled about the first bone's joint at the projection.
  const R0 = rig.bones[r3.bones[0].index].parent;
  const K = R0 >= 0 ? Math.sqrt(Math.abs(world[R0][0] * world[R0][3] - world[R0][1] * world[R0][2])) || 1 : 1;
  // 3D FK.
  const n = r3.bones.length;
  const rot: M3[] = new Array(n), pos: V3[] = new Array(n);
  // The squash & stretch the pose gives a bone that is not part of a limb (a torso breathing, a head
  // squashed by a landing): what hangs from it moves with it (a limb's is its foreshortening, below).
  const limbs = new Set(r3.chains.flatMap((c) => (c.limb === false ? [] : c.bones)));
  const inLimb = new Set([...limbs, ...rig.ik.flatMap((k) => k.bones), ...r3.clear.flatMap((c) => [c.upper, c.lower])]);
  const legs = new Set(r3.sideIk.flatMap((c) => rig.ik[c].bones));
  const own = r3.bones.map((B) => (inLimb.has(B.index) ? 0 : clamp(s.bsq[B.index], -0.8, 2)));
  /** An offset from a bone's joint (body space, at rest) as its squash puts it: longer along the bone, narrower across it. */
  const squashed = (i: number, d: V3): V3 => {
    if (!own[i]) return d;
    const ax = sub3(r3.bones[i].to, r3.bones[i].from), l2 = ax[0] * ax[0] + ax[1] * ax[1] + ax[2] * ax[2];
    if (l2 < 1e-9) return d;
    const t = (d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2]) / l2, k = 1 + own[i];
    return [0, 1, 2].map((j) => ax[j] * t * k + (d[j] - ax[j] * t) / k) as V3;
  };
  // How much each leg's IK holds its foot (by the leg's last bone): a held foot stays level whatever
  // the hips do.
  const planted = new Map<number, number>();
  const fk = () => {
    for (let i = 0; i < n; i++) {
      const B = r3.bones[i];
      const local = mul(mul(ry(s.bturn[B.index] * DEG), rz(s.bspread[B.index] * DEG)), rx(s.brot[B.index] * DEG));
      // (`y` of the bones above the hips — a shoulder raised in a shrug, a chin tucked — is a height.
      // The hips' own is a move of the whole drawing: the anchor of the projection.)
      const shift: V3 = [s.bsway[B.index], B.parent < 0 || legs.has(B.index) ? 0 : s.by[B.index], s.bsurge[B.index]];
      if (B.parent < 0) {
        rot[i] = local;
        pos[i] = add3(B.from, shift);
      } else {
        const P = r3.byIndex.get(B.parent)!;
        // A bone that does not inherit its parent's rotation (a foot staying level) turns with the
        // body (the first 3D bone) only — on a planted leg, not even with that.
        const m = planted.get(B.parent) ?? 0, H = r3.bones[0].index;
        const body = m > 0 ? mul(mul(ry(s.bturn[H] * (1 - m) * DEG), rz(s.bspread[H] * (1 - m) * DEG)), rx(s.brot[H] * (1 - m) * DEG)) : rot[0];
        rot[i] = mul(rig.bones[B.index].inheritRotation ? rot[P] : body, local);
        pos[i] = add3(pos[P], mv(rot[P], add3(squashed(P, sub3(B.from, r3.bones[P].from)), shift)));
      }
    }
  };
  fk();
  // Leg IK: the foot's target in the side plane (forward = the 2D target's x, down = its y) stays
  // where it is while the hips move, tilt or turn over it — the leg leans sideways to it.
  const sideIk: number[] = [];
  const cosYaw = Math.cos(yaw), sinYaw = Math.sin(yaw);
  for (const c of r3.sideIk) {
    const k = rig.ik[c];
    if (s.ikMix[c] <= 0 || ikTargets?.[k.id]) continue;
    const [a, b] = k.bones;
    const ia = r3.byIndex.get(a)!, A = r3.bones[ia], B = r3.bones[r3.byIndex.get(b)!];
    const end: V3 = B.to;
    const ip = A.parent >= 0 ? r3.byIndex.get(A.parent)! : -1;
    const l1 = Math.hypot(B.from[1] - A.from[1], B.from[2] - A.from[2]), l2 = Math.hypot(end[1] - B.from[1], end[2] - B.from[2]);
    // The target is in character space like a 2D chain's (rest tip + offsets): the hips moving in the
    // picture (a crouch, the bob of a walk: `bones.hips.y`) do not carry the planted foot with them.
    // (Under a scaled root: the hips' move in the root's units, the root's own move included.)
    const W = ip >= 0 ? r3.bones[0].index : a;
    const moved = (o: 4 | 5) => (K === 1 ? world[W][o] - rig.bones[W].setupWorld[o]
      : (world[W][o] - world[R0][o]) / K - (rig.bones[W].setupWorld[o] - rig.bones[R0].setupWorld[o]) + (world[R0][o] - rig.bones[R0].setupWorld[o]) / K);
    // A move in the picture — the hips', undone; a horizontal `ikOffset` (a planted foot held in place:
    // `footLock`) — made in the body's space: the hips' along the picture, the foot's along the side
    // plane's forward axis (drawn at sin yaw of its length), sideways where that axis points at the viewer.
    // (The ground under the foot, `ikOffset`'s y, is a height, which the body's space shares with the picture.)
    const dx = moved(4), ox = (ikOffset?.[k.id]?.[0] ?? 0) / K, along = Math.abs(sinYaw) > 0.2;
    const T: V3 = [
      end[0] - dx * cosYaw + (ox && !along ? ox / cosYaw : 0),
      end[1] + s.ikY[c] + (ikOffset?.[k.id]?.[1] ?? 0) - moved(5),
      end[2] - dx * sinYaw + s.ikX[c] + (ox && along ? ox / sinYaw : 0),
    ];
    // Relative to the hip joint, in the space of the bone the leg hangs from.
    const v = ip >= 0 ? mv(T3(rot[ip]), sub3(T, pos[ia])) : sub3(T, pos[ia]);
    // Sideways: the leg's plane leans about the forward axis (the foot's own offset from the hip kept).
    const side = end[0] - A.from[0];
    let ty = v[1], lean = 0;
    if (Math.abs(v[0] - side) > 1e-6) {
      const down = Math.sqrt(Math.max(1e-6, v[0] * v[0] + v[1] * v[1] - side * side));
      lean = clamp(wrapAngle((Math.atan2(v[1], v[0]) - Math.atan2(down, side)) / DEG), -70, 70);
      ty = down;
    }
    const tz = v[2];
    // Soft IK: near full reach the foot eases out to it (the reach approaches the leg's length
    // exponentially over the last `SOFT_IK` of it) instead of the knee snapping straight the frame
    // the target comes within reach — a planted leg straightening in a walk no longer pops.
    const raw = Math.hypot(tz, ty), L = l1 + l2, soft = L * SOFT_IK, da = L - soft;
    const d = clamp(raw > da ? da + soft * (1 - Math.exp(-(raw - da) / soft)) : raw, Math.abs(l1 - l2) + 1e-3, L - 1e-3);
    const base = Math.atan2(ty, tz);
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    // The knee bends forward (towards +z) with the chain's `bend`, or the other way when the
    // `ik.<id>.bend` channel says so: the thigh turns from the line to the target towards +z.
    const bend = s.ikBend[c] < 0 ? -k.bend : k.bend;
    const thigh = base - bend * Math.acos(cosA);
    const knee: [number, number] = [Math.cos(thigh) * l1, Math.sin(thigh) * l1];
    const shin = Math.atan2(Math.sin(base) * d - knee[1], Math.cos(base) * d - knee[0]);
    const restThigh = Math.atan2(B.from[1] - A.from[1], B.from[2] - A.from[2]), restShin = Math.atan2(end[1] - B.from[1], end[2] - B.from[2]);
    const m = clamp(s.ikMix[c], 0, 1);
    // In the side plane a rotation + swings the limb backwards: the plane angle grows with it.
    s.brot[a] += wrapAngle((thigh - restThigh) / DEG) * m;
    s.brot[b] += wrapAngle((shin - thigh - (restShin - restThigh)) / DEG) * m;
    // A roll the pose gives the leg goes on top, but for the part that undoes the hips' (a gait made to
    // keep its feet under rolling hips): the foot is kept there already.
    const roll = s.bspread[a], hips = s.bspread[r3.bones[0].index];
    const extra = roll * hips < 0 ? Math.sign(roll) * Math.max(0, Math.abs(roll) - Math.abs(hips)) : roll;
    s.bspread[a] = roll + (lean + extra - roll) * m;
    planted.set(b, m);
    sideIk.push(c);
  }
  if (sideIk.length) fk();
  // Projection, anchored on the first 3D bone's current 2D place (the hips). (The first bone sits
  // at its rest joint whatever the pose, but for its `sway` and `surge`: the reaches below do not move the anchor.)
  const first = r3.bones[0];
  const anchor: Vec2 = [world[first.index][4], world[first.index][5]];
  const p0 = viewPoint(first.from, yaw, pitch);
  const off: Vec2 = [anchor[0] - p0[0], anchor[1] - p0[1]];
  const tipOf = (i: number): V3 => add3(pos[i], mv(rot[i], squashed(i, sub3(r3.bones[i].to, r3.bones[i].from))));
  const set = (ia: number, ib: number, v: LimbPose) => {
    const U = r3.bones[ia].index, L = r3.bones[ib].index;
    s.brot[U] = v[0];
    s.bspread[U] = v[1];
    s.brot[L] = v[2];
    s.bturn[L] = v[3];
    s.bturn[U] = v[4];
  };
  // 3D reaches: a held limb of 3D bones (not a leg: those keep the 2D pass on an absolute target).
  const ik3d: number[] = [];
  // (A hand held on a point of the picture has no depth of its own, but for a hold that gives one: the
  // body clearance slides it along the line of sight, by the lower bone, towards the side given here.)
  const slides = new Map<number, V3>();
  let moved = false;
  rig.ik.forEach((k, c) => {
    const held = ikTargets?.[k.id];
    if (!held || k.bones.length !== 2 || r3.sideIk.includes(c)) return;
    const ia = r3.byIndex.get(k.bones[0]), ib = r3.byIndex.get(k.bones[1]);
    if (ia === undefined || ib === undefined || r3.bones[ib].parent !== k.bones[0]) return;
    ik3d.push(c);
    // As in the 2D pass: the chain's mix is raised to the hold's weight, the aimed-at point is its own
    // target pulled towards the held one by the weight (the held point itself when the mix is off).
    const w = clamp(held.weight, 0, 1), mix = Math.max(clamp(s.ikMix[c], 0, 1), w);
    if (mix <= 0) return;
    const extra = ikOffset?.[k.id];
    const own: Vec2 = [k.restTarget[0] + s.ikX[c] + (extra?.[0] ?? 0), k.restTarget[1] + s.ikY[c] + (extra?.[1] ?? 0)];
    const u = w / mix;
    const aim: Vec2 = [own[0] + (held.point[0] - own[0]) * u, own[1] + (held.point[1] - own[1]) * u];
    // On the plane through the root joint parallel to the picture (or at the hold's own depth).
    const depth = held.depth ?? viewPoint(pos[ia], yaw, pitch)[2];
    const target = fromView([aim[0] - off[0], aim[1] - off[1]], depth, yaw, pitch);
    if (held.depth === undefined) {
      // Round the front of the body; turned from about three quarters to the side, past the arm's own
      // side (the far arm behind the body, as it cannot get round its front).
      const sight = fromView([0, 0], 1, yaw, pitch), way = sight[2] + 1.2 * sight[0] * Math.sign(r3.bones[ia].from[0] - r3.bones[0].from[0]) < 0 ? -1 : 1;
      slides.set(k.bones[1], [sight[0] * way, sight[1] * way, sight[2] * way]);
    }
    // The elbow: towards where the forearm comes from at a grip, else the way it bends in the pose.
    const pole = held.pole ?? (held.from ? fromView(held.from, 0, yaw, pitch) : elbowPole(r3, rot, pos, ia, ib, 0.1));
    const v = solveLimb3d(rig, r3, s, rot, pos, ia, ib, target, pole);
    if (!v) return;
    const U = r3.bones[ia].index, L = r3.bones[ib].index;
    const cur = [s.brot[U], s.bspread[U], s.brot[L], s.bturn[L], s.bturn[U]];
    set(ia, ib, v.map((x, j) => cur[j] + (x - cur[j]) * mix) as LimbPose);
    moved = true;
  });
  if (moved) fk();
  // The face clearance, in 3D: the whole arm out of the head (the keep-outs it is kept out of) — first
  // the upper arm (the whole arm turned about the shoulder), then the forearm and the hand.
  const clear3d = (cl: CompiledRig3d["clear"][number]) => {
    const ia = r3.byIndex.get(cl.upper)!, ib = r3.byIndex.get(cl.lower)!;
    // (The keep-outs are on bones the arm does not move.)
    const ks = cl.keepOut.map((i) => {
      const k = r3.keepOut[i], j = r3.byIndex.get(k.bone)!;
      return { c: add3(pos[j], mv(rot[j], k.at)), r: rot[j], radii: k.radii };
    });
    // The upper arm: an elbow or an upper arm in the head (arms thrown up, a straight arm swung up
    // across the face) turns the whole arm rigidly about the shoulder — the elbow keeps its bend —
    // the least that takes every sample of it out (`clearUpperArm`). Then the forearm and the hand,
    // which that turn may have brought in; and both again once if pulling the hand out swung the
    // elbow back in.
    for (let round = 0; round < 2; round++) {
      let changed = false;
      const turn = clearUpperArm(r3, rot, pos, ia, ib, ks);
      if (turn) {
        const v = solveLimb3d(rig, r3, s, rot, pos, ia, ib, turn.target, turn.pole);
        if (v) {
          set(ia, ib, v);
          fk();
          changed = true;
        }
      }
      if (clearForearm(ia, ib, ks)) changed = true;
      if (!changed) break;
    }
  };
  // The forearm (`FOREARM` samples) and the hand out of the head: true if the arm was moved.
  const clearForearm = (ia: number, ib: number, ks: { c: V3; r: M3; radii: V3 }[]): boolean => {
    let changed = false;
    for (let pass = 0; pass < 6; pass++) {
      const S = pos[ia], hand = tipOf(ib), reach = Math.hypot(...sub3(hand, S));
      const dh = pushOut(hand, ks);
      // The hand moves out by its own push and by the forearm's — its deepest sample's, scaled as a
      // turn of the whole arm about the shoulder would carry it (the hand is farther out than the
      // forearm) — and stays as far from the shoulder as it was: the arm swings out of the head keeping
      // its bend (pushed straight out, it would straighten against the head). The elbow keeps the way
      // it bends — its pole leaning towards down and back only as much as the push, so a small push is
      // a small change.
      let dm: V3 = [0, 0, 0], k = 0;
      for (const f of FOREARM) {
        const p = lerp3(pos[ib], hand, f), d = pushOut(p, ks), kf = reach / (Math.hypot(...sub3(p, S)) || 1);
        if (Math.hypot(...d) * kf > Math.hypot(...dm) * k) [dm, k] = [d, kf];
      }
      const amount = Math.hypot(...dh) + Math.hypot(...dm);
      if (amount < 1e-9) break;
      const out = sub3(add3(hand, add3(dh, [k * dm[0], k * dm[1], k * dm[2]])), S), ol = Math.hypot(...out) || 1;
      const target = add3(S, [(out[0] * reach) / ol, (out[1] * reach) / ol, (out[2] * reach) / ol]);
      const l1 = Math.hypot(...sub3(r3.bones[ib].from, r3.bones[ia].from));
      const v = solveLimb3d(rig, r3, s, rot, pos, ia, ib, target, elbowPole(r3, rot, pos, ia, ib, 0.02 * Math.min(1, amount / (0.05 * l1 || 1))));
      if (!v) break;
      set(ia, ib, v);
      fk();
      changed = true;
    }
    return changed;
  };
  // Then in the picture: an arm between the camera and the face hides it, and a hand behind the head
  // is lost (the drawing has no depth), so the arm is moved off the head's outline — unless a clip
  // not marked `clear` moves it (`faceExempt`: the correction is scaled by 1 − that clip's weight) —
  // and checked in 3D again.
  const face: FaceClear[] = r3.clear.map(() => ({ way: 0, turn: [0, 0] }));
  const held = new Set(rig.ik.flatMap((k, c) => (ik3d.includes(c) || ikTargets?.[k.id] ? k.bones : [])));
  // And first out of the torso (the body clearance): an arm lies on a belly, never in it.
  // (`off`: how far off it, of the usual. Moved off the face it is kept from going in alone, or it
  // would come back over the face.)
  const clearBody3d = (cl: CompiledRig3d["clear"][number], off = 1) => {
    const ia = r3.byIndex.get(cl.upper)!, ib = r3.byIndex.get(cl.lower)!;
    const to = clearBody(r3, rot, pos, ia, ib, held.has(cl.lower), off, slides.get(cl.lower));
    const v = to && solveLimb3d(rig, r3, s, rot, pos, ia, ib, to.target, to.pole);
    if (!v) return;
    set(ia, ib, v);
    fk();
  };
  if (clearArms) r3.clear.forEach((cl, ci) => {
    clearBody3d(cl);
    clear3d(cl);
    const strength = 1 - clamp(faceExempt?.[ci] ?? 0, 0, 1);
    if (strength <= 0) return;
    const from = faceFrom?.arms[ci];
    face[ci] = clearPicture(rig, r3, s, rot, pos, cl, yaw, pitch, strength, from && { from, max: FACE_SPEED * Math.max(0, faceFrom!.dt) });
    if (face[ci].turn[0] || face[ci].turn[1]) {
      fk();
      clearBody3d(cl, 0);
      clear3d(cl);
    }
  });
  // The torso clearance, in the picture: a far arm never lies along the torso's drawn outline (half
  // of it peeking out as a crescent, a stump of forearm cut off at the waist): it swings out or in,
  // the least that shows it clear of the torso or tucks it behind, wherever it is along it.
  // (An arm held on a target — a reach, a grip — goes where it is held.)
  if (clearArms && r3.torso.length && r3.torsoGap) for (const cl of r3.clear) if (!held.has(cl.lower) && clearTorso(rig, r3, s, rot, pos, cl, yaw, pitch)) fk();
  const depth = new Map<number, number>(), tipDepth = new Map<number, number>(), tipView = new Map<number, V3>();
  const volumes = new Set(r3.foreshorten);
  // (The body scaled about the first joint: `K`.)
  const P0 = first.from;
  const scaled = (q: V3): V3 => (K === 1 ? q : [P0[0] + (q[0] - P0[0]) * K, P0[1] + (q[1] - P0[1]) * K, P0[2] + (q[2] - P0[2]) * K]);
  const posS = K === 1 ? pos : pos.map(scaled);
  // Desired world (unsquashed basis + squash) of each 3D bone, set into the 2D state in rig order.
  const basis = new Map<number, Mat>(), full = new Map<number, Mat>();
  let drawn: Rig3dFrame["drawn"];
  for (let i = 0; i < n; i++) {
    const B = r3.bones[i], bone = rig.bones[B.index];
    // (Its own squash is drawn as one, over the rest: the projection is measured without it.)
    const tip = scaled(own[i] ? add3(pos[i], mv(rot[i], sub3(B.to, B.from))) : tipOf(i));
    const a = viewPoint(posS[i], yaw, pitch), t = viewPoint(tip, yaw, pitch);
    // Depth for the draw order: towards the camera horizontally (the pitch would rank by height).
    const hz = (q: V3) => -q[0] * Math.sin(yaw) + q[2] * Math.cos(yaw);
    depth.set(B.index, (hz(posS[i]) + hz(tip)) / 2);
    tipDepth.set(B.index, hz(tip));
    tipView.set(B.index, [t[0] + off[0], t[1] + off[1], t[2]]);
    const o: Vec2 = [a[0] + off[0], a[1] + off[1]];
    const dx = t[0] - a[0], dy = t[1] - a[1];
    const len = Math.hypot(dx, dy);
    const rest = bone.length || Math.hypot(...sub3(B.to, B.from));
    const ang = len > 1e-6 ? Math.atan2(dy, dx) / DEG : matAngle(world[B.index]);
    // The 2D parent's world: a 3D bone's (as set here) or the current one — its unsquashed basis
    // and its full matrix, scale included: the offsets are set so that `computeWorld`, composing
    // the bone the way it always does (rest scale, scale channels, the parent's scale and squash),
    // puts the joint on `o` pointing along `ang`.
    const p = bone.parent;
    const pw = p >= 0 ? (full.get(p) ?? world[p]) : undefined;
    const pb = p >= 0 ? (basis.get(p) ?? world[p]) : undefined;
    if (pw && pb) {
      const lp = apply(invert(pw), o);
      s.bx[B.index] = lp[0] - bone.x;
      s.by[B.index] = lp[1] - bone.y;
      if (bone.inheritRotation && bone.inheritScale) {
        // Inside a parent scaled unevenly a local direction is sheared: the local angle is the one
        // whose image under the parent's linear part points along `ang` (a mirrored bone — its own
        // x scale negative — points its x axis the other way).
        const flip = bone.scaleX * s.bsx[B.index] < 0 ? -1 : 1;
        const ld = applyLinear(invert(pb), [flip * Math.cos(ang * DEG), flip * Math.sin(ang * DEG)]);
        s.brot[B.index] = wrapAngle(angleOf(ld) - bone.rotation);
      } else s.brot[B.index] = wrapAngle(ang - (bone.inheritRotation ? matAngle(pb) : 0) - bone.rotation);
    } else {
      s.bx[B.index] = o[0] - bone.x;
      s.by[B.index] = o[1] - bone.y;
      s.brot[B.index] = wrapAngle(ang - bone.rotation);
    }
    // The bone's unsquashed basis as `computeWorld` composes it (its joint lands on `o` by construction).
    const local = boneLocalMatrix(bone, s.bx[B.index], s.by[B.index], s.brot[B.index], s.bsx[B.index], s.bsy[B.index], 0);
    const cw = composeWorld(bone, pb, local, bone.rotation + s.brot[B.index]);
    const bm: Mat = [cw[0], cw[1], cw[2], cw[3], o[0], o[1]];
    // Limbs (the chains' bones) foreshorten by a squash: it brings the tip — the bone's length,
    // stretched by its world scale along itself — to the projected length. A head is a drawing of a
    // volume, the same seen tilted (squashed, it would bare the scalp's edges under the hair). A
    // torso (`rig3d.foreshorten`) is a drawing of a volume too, but a long one with joints near its
    // end (the shoulders, the neck): leaning towards or away from the viewer it is drawn shorter
    // along itself — by its projected length over its rest pose's in this view — and no wider, so
    // the sleeves and the neck stay on the drawn shoulders instead of sinking into the chest.
    // (Bounded only against degenerate values: a limb seen end-on squashes to a tenth, a limb drawn
    // inside a strongly squashed parent may need to stretch many times to reach its projected length.)
    const stretch = Math.hypot(bm[0], bm[1]) || 1;
    // (Any other bone keeps the squash its pose gives it.)
    const sq = rest > 1e-6 && limbs.has(B.index) ? clamp(len / (rest * stretch), 0.1, 20) : 1 + own[i];
    s.bsq[B.index] = sq - 1;
    let fs = 1, fk = 0, fw = 1;
    if (volumes.has(B.index)) {
      const ra = viewPoint(B.from, yaw, pitch), rt = viewPoint(B.to, yaw, pitch);
      const rx = (rt[0] - ra[0]) * K, ry = (rt[1] - ra[1]) * K, restLen = Math.hypot(rx, ry);
      if (restLen > 1e-6) fs = clamp(len / restLen, 0.1, 1.5);
      if (Math.abs(fs - 1) < 1e-9) fs = 1;
      // The plane of its joints (`across`: a torso's shoulders across its spine): where the pose
      // puts that axis in the picture against where the rest pose does, along the bone and across
      // it. A torso leaning forwards seen from three quarters keeps its shoulders level and shifts
      // them over the hips — a shear —, one turning on its spine draws them closer together: turned
      // as a whole with the spine's picture, the drawing would lift one shoulder and drop the other
      // away from the joints the arms hang from. Faded out as the plane turns edge-on in the rest
      // picture (a profile: its joints are on the bone's line whatever is done, and the drawing's
      // outline there is the chest and the back, which the bone's own turn carries).
      const ax = r3.across.get(B.index);
      if (ax && restLen > 1e-6 && len > 1e-6) {
        const c0 = viewPoint(ax, yaw, pitch), c1 = viewPoint(mv(rot[i], ax), yaw, pitch);
        // (The bone's own axes in the picture: its drawing may be mirrored.)
        const hand = bm[0] * bm[3] - bm[1] * bm[2] < 0 ? -1 : 1;
        const u0x = rx / restLen, u0y = ry / restLen, u1x = dx / len, u1y = dy / len;
        const p0 = c0[0] * u0x + c0[1] * u0y, q0 = hand * (-c0[0] * u0y + c0[1] * u0x);
        const p1 = c1[0] * u1x + c1[1] * u1y, q1 = hand * (-c1[0] * u1y + c1[1] * u1x);
        const e = clamp((Math.abs(q0) - 0.15) / 0.35, 0, 1), seen = e * e * (3 - 2 * e);
        if (seen > 0) {
          fw = 1 + seen * (clamp(q1 / q0, 0.6, 1.3) - 1);
          fk = seen * clamp((p1 - fs * p0) / q0, -0.9, 0.9);
          if (Math.abs(fw - 1) < 1e-9) fw = 1;
          if (Math.abs(fk) < 1e-9) fk = 0;
        }
      }
    }
    s.bfs[B.index] = fs - 1;
    s.bfk[B.index] = fk;
    s.bfw[B.index] = fw - 1;
    basis.set(B.index, bm);
    full.set(B.index, sq === 1 && fs === 1 && fk === 0 && fw === 1 ? bm : multiply(bm, [sq * fs, 0, fk, fw / sq, 0, 0]));
    // A volume's drawing in the picture against its rest pose's in this view, its joint where it is
    // now: the drawing turned to the bone's picture and shortened, sheared and narrowed as above. The
    // solids' occluders on the bone (they stand for that drawing) are placed with it, so they hide
    // what the drawing covers and nothing more (turned as a 3D volume, a torso leaning far back seen
    // from behind hid the trousers below its drawn hem: a gap at the waist).
    if (volumes.has(B.index) && len > 1e-6) {
      const ra = viewPoint(B.from, yaw, pitch), rt = viewPoint(B.to, yaw, pitch);
      const rx = rt[0] - ra[0], ry = rt[1] - ra[1];
      if (Math.hypot(rx, ry) > 1e-6) {
        const F = full.get(B.index)!, d = Math.atan2(ry, rx) - Math.atan2(dy, dx), cd = Math.cos(d), sd = Math.sin(d);
        // (Inside a parent scaled unevenly — a body squeezed as it turns round — the drawing is squeezed
        // too, the volume only scaled by `k`: measured against the bone turned and scaled by that.)
        const uneven = Math.abs(Math.hypot(bm[0], bm[1]) / K - 1) > 1e-6 || Math.abs(Math.hypot(bm[2], bm[3]) / K - 1) > 1e-6;
        const hand = bm[0] * bm[3] - bm[1] * bm[2] < 0 ? -1 : 1, ux = (dx / len) * K, uy = (dy / len) * K;
        const b0: Mat = uneven ? [ux, uy, -uy * hand, ux * hand, 0, 0] : bm;
        const det = b0[0] * b0[3] - b0[1] * b0[2];
        if (Math.abs(det) > 1e-12) {
          // linear(F) · linear(b0)⁻¹ · rotation(−d) — [a, b, c, d]: x' = a x + c y, y' = b x + d y.
          const ia = b0[3] / det, ib = -b0[1] / det, ic = -b0[2] / det, id = b0[0] / det;
          const m0 = F[0] * ia + F[2] * ib, m1 = F[1] * ia + F[3] * ib, m2 = F[0] * ic + F[2] * id, m3 = F[1] * ic + F[3] * id;
          (drawn ??= new Map()).set(i, { o, A: [m0 * cd - m2 * sd, m1 * cd - m3 * sd, m0 * sd + m2 * cd, m1 * sd + m3 * cd] });
        }
      }
    }
  }
  return { depth, tipDepth, tipView, pos: posS, rot, yaw, pitch, off, sideIk, ik3d, face, ...(K === 1 ? {} : { k: K }), ...(drawn ? { drawn } : {}) };
}

/**
 * The 3D bones moved the way something later in the pipeline moved their drawings — the springs, a
 * bone that hangs —, so what is posed on them (the solids: a forearm, a skirt's hem) stays with what
 * hangs from the drawn bones (a hand). `before` and `after` are the bones' world matrices around that
 * step. Each joint moves in the picture as its bone's did, and the bone turns in the picture plane as
 * its drawing did; the depth is the pose's. Returns the same frame when no 3D bone moved.
 */
export function carryRig3d(r3: CompiledRig3d, frame: Rig3dFrame, before: Mat[], after: Mat[]): Rig3dFrame {
  let pos: V3[] | undefined, rot: number[][] = frame.rot, tipView = frame.tipView, drawn = frame.drawn;
  const { yaw, pitch } = frame;
  r3.bones.forEach((B, i) => {
    const m = before[B.index], w = after[B.index];
    if (m === w) return;
    const dx = w[4] - m[4], dy = w[5] - m[5];
    const cross = m[0] * w[1] - m[1] * w[0], dot = m[0] * w[0] + m[1] * w[1];
    const turn = Math.atan2(cross, dot), moved = Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6, turned = Math.abs(turn) > 1e-7;
    if (!moved && !turned) return;
    if (!pos) {
      pos = [...frame.pos];
      rot = [...frame.rot];
      tipView = new Map(frame.tipView);
      if (drawn) drawn = new Map(drawn);
    }
    const q = viewPoint(frame.pos[i], yaw, pitch);
    pos[i] = fromView([q[0] + dx, q[1] + dy], q[2], yaw, pitch);
    const c = Math.cos(turn), n = Math.sin(turn);
    if (turned) {
      // Each axis of the bone turned about the line of sight.
      const R = frame.rot[i], out = new Array<number>(9);
      for (let k = 0; k < 3; k++) {
        const v = viewPoint([R[k], R[3 + k], R[6 + k]], yaw, pitch);
        const t = fromView([v[0] * c - v[1] * n, v[0] * n + v[1] * c], v[2], yaw, pitch);
        out[k] = t[0];
        out[3 + k] = t[1];
        out[6 + k] = t[2];
      }
      rot[i] = out;
    }
    const tip = frame.tipView.get(B.index);
    if (tip) {
      const tx = tip[0] - m[4], ty = tip[1] - m[5];
      tipView.set(B.index, [w[4] + tx * c - ty * n, w[5] + tx * n + ty * c, tip[2]]);
    }
    const d = frame.drawn?.get(i);
    if (d) {
      // (A volume's drawing: its map goes on through the bone's own change, its squash included.)
      const det = m[0] * m[3] - m[1] * m[2];
      if (Math.abs(det) > 1e-12) {
        const l0 = (w[0] * m[3] - w[2] * m[1]) / det, l1 = (w[1] * m[3] - w[3] * m[1]) / det, l2 = (w[2] * m[0] - w[0] * m[2]) / det, l3 = (w[3] * m[0] - w[1] * m[2]) / det;
        const [a, b, e, f] = d.A;
        drawn!.set(i, { o: [w[4], w[5]], A: [l0 * a + l2 * b, l1 * a + l3 * b, l0 * e + l2 * f, l1 * e + l3 * f] });
      }
    }
  });
  return pos ? { ...frame, pos, rot, tipView, ...(drawn ? { drawn } : {}) } : frame;
}

/** Body space of a view-space point (`viewPoint` inverted): screen x, y (without the offset) and depth. */
export function fromView(q: Vec2, depth: number, yaw: number, pitch: number): V3 {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const Z = q[1] * sp + depth * cp;
  return [q[0] * cy - Z * sy, q[1] * cp - depth * sp, q[0] * sy + Z * cy];
}

const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The way a limb's middle joint bends in the pose (body space): the elbow's offset from the line
 * shoulder → hand, plus `lean` × the upper bone's length towards down, back and out to the limb's
 * side in its parent's frame — the bend of a limb held straight (the offset is then nothing).
 */
function elbowPole(r3: CompiledRig3d, rot: M3[], pos: V3[], ia: number, ib: number, lean: number): V3 {
  const U = r3.bones[ia], L = r3.bones[ib];
  const S = pos[ia], E = pos[ib], H = add3(pos[ib], mv(rot[ib], sub3(L.to, L.from)));
  const d = sub3(H, S), dl = Math.hypot(...d) || 1, dh: V3 = [d[0] / dl, d[1] / dl, d[2] / dl];
  const e = sub3(E, S), k = dot3(e, dh);
  const perp: V3 = [e[0] - dh[0] * k, e[1] - dh[1] * k, e[2] - dh[2] * k];
  const side = Math.sign(U.from[0] - r3.bones[0].from[0]);
  const P = U.parent >= 0 ? rot[r3.byIndex.get(U.parent)!] : I3;
  const fall = mv(P, norm3([side * 0.4, 1, -0.6]));
  const l1 = Math.hypot(...sub3(L.from, U.from));
  return add3(perp, [fall[0] * lean * l1, fall[1] * lean * l1, fall[2] * lean * l1]);
}

/**
 * The displacement taking a body-space point out of keep-out ellipsoids (centre `c`, rotation `r`,
 * `radii`) inside `FACE_CLEARANCE` to the shell at `FACE_SHELL`, along each ellipsoid's normal there
 * (the gradient of the normalised distance: the least move, continuous everywhere but the centre).
 * Nothing for a point outside. Overlapping ellipsoids are passed over again (a few times at most).
 */
function pushOut(p: V3, ks: { c: V3; r: M3; radii: V3 }[]): V3 {
  let q = p;
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const k of ks) {
      const l = mv(T3(k.r), sub3(q, k.c));
      const D: V3 = [l[0] / k.radii[0], l[1] / k.radii[1], l[2] / k.radii[2]];
      const qq = Math.hypot(...D);
      if (qq >= FACE_CLEARANCE) continue;
      const nrm = qq < 1e-9 ? ([0, 0, 1] as V3) : norm3([D[0] / k.radii[0], D[1] / k.radii[1], D[2] / k.radii[2]]);
      const Dn: V3 = [nrm[0] / k.radii[0], nrm[1] / k.radii[1], nrm[2] / k.radii[2]];
      // |D + t·Dn| = FACE_SHELL, the positive root.
      const a = dot3(Dn, Dn), b = dot3(D, Dn), c = dot3(D, D) - FACE_SHELL * FACE_SHELL;
      const t = (-b + Math.sqrt(Math.max(0, b * b - a * c))) / a;
      q = add3(k.c, mv(k.r, [l[0] + nrm[0] * t, l[1] + nrm[1] * t, l[2] + nrm[2] * t]));
      moved = true;
    }
    if (!moved) break;
  }
  return sub3(q, p);
}

/**
 * How much of an upper arm (a fraction of it from the shoulder) is where it joins the body: by the
 * head whatever the pose — under it, as a cartoon draws a head over its shoulders — so neither face
 * clearance tests it (it is turned out with the rest of the arm).
 */
const SHOULDER_UNDER = 0.5;
/** Where a forearm is kept out of the head in 3D besides the hand (fractions of it from the elbow). */
const FOREARM = [0.25, 0.5, 0.75];
/** Where an upper arm is kept out of the head in 3D (fractions of it from the shoulder): from `SHOULDER_UNDER` to the elbow. */
const UPPER_ARM = [SHOULDER_UNDER, 0.625, 0.75, 0.875, 1];
/** How far `clearUpperArm` turns an arm at most (degrees: down to hanging from overhead), and its search step. */
const UPPER_TURN = 180;
const UPPER_STEP = 2;

/**
 * The upper arm's face clearance (3D bones `ia` → `ib`, keep-outs `ks` as posed): when a sample of the
 * upper arm (`UPPER_ARM`) is inside a keep-out (`FACE_CLEARANCE`), the turn of the whole arm about the
 * shoulder — rigid: the elbow keeps its bend, the forearm its place along the arm — that brings every
 * sample out to `FACE_SHELL`, as the hand target and elbow pole for `solveLimb3d`. The arm turns
 * along the great circle the samples' way out leads: each inside sample's normal (the gradient of its
 * normalised distance) without its part along the arm, weighted by how deep it is and how far out
 * along the arm (a turn moves it that much) — a continuous direction, so an arm swept through the
 * head slides round its surface (an arm raised by a big head goes up beside it) without a jump; the
 * angle is the least clearing them, found in `UPPER_STEP`s and bisected to the shell. (Straight at
 * the middle, with no way out to lean towards: out to the arm's own side.) Undefined when the upper
 * arm is clear.
 */
function clearUpperArm(r3: CompiledRig3d, rot: M3[], pos: V3[], ia: number, ib: number, ks: { c: V3; r: M3; radii: V3 }[]): { target: V3; pole: V3 } | undefined {
  if (!ks.length) return undefined;
  const S = pos[ia], E = pos[ib], L = r3.bones[ib];
  const H = add3(E, mv(rot[ib], sub3(L.to, L.from)));
  const e = sub3(E, S), l1 = Math.hypot(...e);
  if (l1 < 1e-6) return undefined;
  const u: V3 = [e[0] / l1, e[1] / l1, e[2] / l1];
  // The least normalised distance of the samples along a direction of the upper arm.
  const least = (d: V3) => {
    let q = Infinity;
    for (const f of UPPER_ARM) {
      const p: V3 = [S[0] + d[0] * l1 * f, S[1] + d[1] * l1 * f, S[2] + d[2] * l1 * f];
      for (const k of ks) {
        const l = mv(T3(k.r), sub3(p, k.c));
        q = Math.min(q, Math.hypot(l[0] / k.radii[0], l[1] / k.radii[1], l[2] / k.radii[2]));
      }
    }
    return q;
  };
  if (least(u) >= FACE_CLEARANCE) return undefined;
  // The way out: the inside samples' normals across the arm, by depth and lever.
  let g: V3 = [0, 0, 0];
  for (const f of UPPER_ARM) {
    const p: V3 = [S[0] + u[0] * l1 * f, S[1] + u[1] * l1 * f, S[2] + u[2] * l1 * f];
    for (const k of ks) {
      const l = mv(T3(k.r), sub3(p, k.c));
      const D: V3 = [l[0] / k.radii[0], l[1] / k.radii[1], l[2] / k.radii[2]];
      const q = Math.hypot(...D);
      if (q >= FACE_CLEARANCE || q < 1e-9) continue;
      const n = norm3(mv(k.r, [D[0] / k.radii[0], D[1] / k.radii[1], D[2] / k.radii[2]]));
      const w = (FACE_CLEARANCE - q) * f, a = dot3(n, u);
      g = add3(g, [(n[0] - u[0] * a) * w, (n[1] - u[1] * a) * w, (n[2] - u[2] * a) * w]);
    }
  }
  if (Math.hypot(...g) < 1e-9) {
    // Out to the arm's side of the body (its parent's sideways axis).
    const U = r3.bones[ia], P = U.parent >= 0 ? rot[r3.byIndex.get(U.parent)!] : I3;
    const side = mv(P, [Math.sign(U.from[0] - r3.bones[0].from[0]) || -1, 0, 0]), a = dot3(side, u);
    g = [side[0] - u[0] * a, side[1] - u[1] * a, side[2] - u[2] * a];
    if (Math.hypot(...g) < 1e-9) g = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  }
  const t = norm3(g);
  const along = (th: number): V3 => [u[0] * Math.cos(th) + t[0] * Math.sin(th), u[1] * Math.cos(th) + t[1] * Math.sin(th), u[2] * Math.cos(th) + t[2] * Math.sin(th)];
  const ok = (th: number) => least(along(th)) >= FACE_SHELL;
  let lo = 0, found: number | undefined, best = 0, bestQ = -Infinity;
  for (let d = UPPER_STEP; d <= UPPER_TURN + 1e-9; d += UPPER_STEP) {
    const th = d * DEG;
    if (!ok(th)) {
      const q = least(along(th));
      if (q > bestQ) [best, bestQ] = [th, q];
      lo = th;
      continue;
    }
    let hi = th;
    for (let i = 0; i < 16; i++) {
      const m = (lo + hi) / 2;
      if (ok(m)) hi = m;
      else lo = m;
    }
    found = hi;
    break;
  }
  const th = found ?? best;
  // The turn (Rodrigues, about u × t) applied to the hand and to the elbow's offset from the line
  // shoulder → hand (the bend's plane).
  const ax = norm3([u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]]);
  const c = Math.cos(th), sn = Math.sin(th);
  const turn = (v: V3): V3 => {
    const x = [ax[1] * v[2] - ax[2] * v[1], ax[2] * v[0] - ax[0] * v[2], ax[0] * v[1] - ax[1] * v[0]], k = dot3(ax, v) * (1 - c);
    return [v[0] * c + x[0] * sn + ax[0] * k, v[1] * c + x[1] * sn + ax[1] * k, v[2] * c + x[2] * sn + ax[2] * k];
  };
  const dh = sub3(H, S), dl = Math.hypot(...dh) || 1, hu: V3 = [dh[0] / dl, dh[1] / dl, dh[2] / dl], k = dot3(e, hu);
  const perp: V3 = [e[0] - hu[0] * k, e[1] - hu[1] * k, e[2] - hu[2] * k];
  // (A straight arm has no bend to keep: it bends the way it would, down and back, a hair.)
  const pole = Math.hypot(...perp) > 1e-3 * l1 ? perp : elbowPole(r3, rot, pos, ia, ib, 0.1);
  return { target: add3(S, turn(dh)), pole: turn(pole) };
}

/** How far off the torso the middle of an arm is kept (of its half width, `torsoGap`): it lies on it, its rims showing. */
const BODY_OFF = 0.7;
/** The same of the wrist: a hand rests on the body. */
const BODY_HAND = 0.35;
/** Where an arm is kept out of the torso: fractions of the upper arm (its first half is the shoulder's) and of the forearm. */
const BODY_UPPER = [0.7, 0.85];
const BODY_FOREARM = [0, 0.25, 0.5, 0.75];
/** From where along the forearm it is kept out of the shoulders too: nearer the elbow it may be the arm's own. */
const BODY_SHOULDERS = 0.5;
/** The search step of the elbow's turn out (degrees). */
const BODY_STEP = 3;
/** Where the line from the shoulder to a held hand goes round the torso (fractions of it: nearer the shoulder it comes out of the body). */
const BODY_LINE = [0.45, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
/** How wide the rim round the torso's outline is where a held hand begins to go round it (of the torso's radius). */
const BODY_RIM = 0.35;

/**
 * The body clearance of one arm (3D bones `ia` → `ib`) against the torso as drawn (`rig3d.torso`): an
 * elbow, a forearm or a hand inside it — a clip made on a lean body played by a heavy one, hands held
 * before a belly, a body leaning over its arm — comes out to lie on it. (The shoulders, `rig3d.shoulders`,
 * the arm comes out of: only its hand and the forearm's half next to it are kept out of them — a hand
 * at the ear over thick shoulders.) The hand first, along the
 * way out of the torso (not a held one: it stays where it is held — on its point of the picture, but
 * with `slide`, the line of sight, it comes along it as far as the arm needs to go round the
 * body: a hand sent across the chest goes over it, not through it); then the elbow, turned about the line
 * from the shoulder to the hand towards the arm's own side by the least that takes the whole arm out
 * (all the way out at most); and where that is not enough, the hand out by what is left, and the elbow
 * again. Each step is as small as the arm is deep, so an arm that touches the body slides on it
 * without a jump. `k` scales how far off the body the arm is kept (0: just not in it). The hand
 * target and elbow pole for `solveLimb3d`, undefined when the arm is clear.
 */
function clearBody(r3: CompiledRig3d, rot: M3[], pos: V3[], ia: number, ib: number, held: boolean, k = 1, slide?: V3): { target: V3; pole: V3 } | undefined {
  if (!r3.torso.length || !r3.torsoGap) return undefined;
  const gap = r3.torsoGap * k, S = pos[ia], E0 = pos[ib], L = r3.bones[ib], U = r3.bones[ia];
  const H0 = add3(E0, mv(rot[ib], sub3(L.to, L.from)));
  const ells = r3.torso.map((k) => {
    const j = r3.byIndex.get(k.bone)!, R = rot[j];
    return { c: add3(pos[j], mv(R, k.at)), R, rad: k.radii };
  });
  const bars = r3.shoulders.map((k) => {
    const j = r3.byIndex.get(k.bone)!, R = rot[j], a = add3(pos[j], mv(R, k.from)), d = sub3(add3(pos[j], mv(R, k.to)), a);
    return { a, d, l2: dot3(d, d), r: k.r };
  });
  // How far out of the torso a point is (about: negative inside), and the way out there. (`near`: the
  // shoulders count too.)
  const out = (p: V3, near = false): { d: number; n: V3 } => {
    let d = Infinity, n: V3 = [0, 0, 1];
    for (const e of ells) {
      const l = mv(T3(e.R), sub3(p, e.c)), q: V3 = [l[0] / e.rad[0], l[1] / e.rad[1], l[2] / e.rad[2]];
      const g: V3 = [q[0] / e.rad[0], q[1] / e.rad[1], q[2] / e.rad[2]], k0 = Math.hypot(...q), k1 = Math.hypot(...g);
      const x = k1 < 1e-9 ? -Math.min(...e.rad) : (k0 * (k0 - 1)) / k1;
      if (x < d) [d, n] = [x, k1 < 1e-9 ? mv(e.R, [0, 0, 1]) : norm3(mv(e.R, g))];
    }
    if (near) for (const b of bars) {
      const v = sub3(p, b.a), t = b.l2 > 1e-9 ? clamp(dot3(v, b.d) / b.l2, 0, 1) : 0;
      const w: V3 = [v[0] - b.d[0] * t, v[1] - b.d[1] * t, v[2] - b.d[2] * t], l = Math.hypot(...w);
      if (l - b.r < d) [d, n] = [l - b.r, l < 1e-9 ? [0, 0, 1] : norm3(w)];
    }
    return { d, n };
  };
  const off = gap * BODY_OFF, offHand = gap * BODY_HAND;
  /** The deepest place of an arm (its elbow at `E`, its hand at `H`): how deep, the way out there and how far along the forearm. */
  const deepest = (E: V3, H: V3) => {
    let deep = 0, n: V3 = [0, 0, 1], f = 0;
    for (const t of BODY_UPPER) {
      const o = out(lerp3(S, E, t));
      if (off - o.d > deep) [deep, n, f] = [off - o.d, o.n, 0];
    }
    for (const t of BODY_FOREARM) {
      const o = out(lerp3(E, H, t), t >= BODY_SHOULDERS);
      if (off - o.d > deep) [deep, n, f] = [off - o.d, o.n, t];
    }
    return { deep, n, f };
  };
  const wrist = (H: V3) => Math.max(0, offHand - out(H, true).d);
  if (!slide && deepest(E0, H0).deep <= 1e-6 && (held || wrist(H0) <= 1e-6)) return undefined;
  const l1 = Math.hypot(...sub3(L.from, U.from)), l2 = Math.hypot(...sub3(L.to, L.from));
  if (l1 < 1e-6 || l2 < 1e-6) return undefined;
  // The arm's own side: the shoulders' axis of what it hangs from.
  const P = U.parent >= 0 ? rot[r3.byIndex.get(U.parent)!] : I3;
  const side = mv(P, [Math.sign(U.from[0] - r3.bones[0].from[0]) || -1, 0, 0]);
  const pose0 = norm3(sub3(H0, S)), e0 = sub3(E0, S), k0 = dot3(e0, pose0);
  let pole: V3 = sub3(e0, [pose0[0] * k0, pose0[1] * k0, pose0[2] * k0]);
  if (Math.hypot(...pole) < 1e-3 * l1) pole = elbowPole(r3, rot, pos, ia, ib, 0.1);
  let H = H0;
  const reach = (p: V3): V3 => {
    const d = sub3(p, S), l = Math.hypot(...d) || 1, k = clamp(l, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3) / l;
    return add3(S, [d[0] * k, d[1] * k, d[2] * k]);
  };
  const move = (p: V3, n: V3, k: number): V3 => reach([p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k]);
  /** The elbow turned out for a hand at `H` (its bend towards `pole`): the bend it ends with and what is left inside. */
  const turnOut = (H: V3, pole: V3) => {
    // The elbow's circle about the line to the hand: from where it is (`a`) towards the side (`b`).
    const d = sub3(H, S), dl = Math.hypot(...d) || 1, dh: V3 = [d[0] / dl, d[1] / dl, d[2] / dl];
    const flat = (v: V3): V3 => {
      const k = dot3(v, dh);
      return [v[0] - dh[0] * k, v[1] - dh[1] * k, v[2] - dh[2] * k];
    };
    const p = flat(pole), a: V3 = Math.hypot(...p) < 1e-6 ? norm3(flat(side)) : norm3(p);
    const cosA = clamp((l1 * l1 + dl * dl - l2 * l2) / (2 * l1 * dl), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    const o = flat(side), full = Math.hypot(...o) < 1e-6 ? 0 : Math.acos(clamp(dot3(a, norm3(o)), -1, 1));
    const kb = dot3(o, a), b: V3 = full < 1e-6 ? a : norm3([o[0] - a[0] * kb, o[1] - a[1] * kb, o[2] - a[2] * kb]);
    const at = (th: number): V3 => [a[0] * Math.cos(th) + b[0] * Math.sin(th), a[1] * Math.cos(th) + b[1] * Math.sin(th), a[2] * Math.cos(th) + b[2] * Math.sin(th)];
    const elbow = (th: number): V3 => {
      const q = at(th);
      return add3(S, [l1 * (cosA * dh[0] + sinA * q[0]), l1 * (cosA * dh[1] + sinA * q[1]), l1 * (cosA * dh[2] + sinA * q[2])]);
    };
    let best = 0, left = deepest(elbow(0), H);
    if (left.deep > 1e-6) {
      let lo = 0;
      for (let t = BODY_STEP * DEG; ; t += BODY_STEP * DEG) {
        const th = Math.min(t, full), x = deepest(elbow(th), H);
        if (x.deep < left.deep) [best, left] = [th, x];
        if (x.deep <= 1e-6) {
          let hi = th;
          for (let i = 0; i < 12; i++) {
            const m = (lo + hi) / 2;
            if (deepest(elbow(m), H).deep <= 1e-6) hi = m;
            else lo = m;
          }
          best = hi;
          break;
        }
        lo = th;
        if (th >= full) break;
      }
    }
    return { pole: at(best), left };
  };
  // A held hand's slide: how far along the line of sight it comes for the straight line from the
  // shoulder to it to pass on that side of the torso (`off` off it), as seen from there. Nothing past
  // the torso's outline — but for a rim round it (`BODY_RIM`) where it eases out to that, so a hand
  // moved across the body goes round it without a jump.
  const past = (v: V3): number => {
    let most = 0;
    for (const e of ells) {
      // In the ellipsoid's own measure (1: on its surface, grown by `off`).
      const inside = (q: V3): V3 => {
        const l = mv(T3(e.R), q);
        return [l[0] / (e.rad[0] + off), l[1] / (e.rad[1] + off), l[2] / (e.rad[2] + off)];
      };
      const w = inside(v), a = dot3(w, w);
      for (const t of BODY_LINE) {
        const q = inside(sub3(lerp3(S, H0, t), e.c)), mid = -dot3(q, w) / a, far2 = dot3(q, q) - mid * mid * a;
        const z = far2 < 1 ? mid + Math.sqrt((1 - far2) / a) : mid * clamp(1 - (Math.sqrt(far2) - 1) / BODY_RIM, 0, 1);
        most = Math.max(most, z / t);
      }
    }
    return most;
  };
  // (Where the arm is too short to go all the way round, the hand falls short of its point, on the way there.)
  let slid = 0;
  const slideBy = (k: number) => {
    slid += k;
    H = move(H0, slide!, slid);
  };
  if (slide) {
    const k = past(slide);
    if (k <= 1e-6 && deepest(E0, H0).deep <= 1e-6 && wrist(H0) <= 1e-6) return undefined;
    slideBy(k);
  }
  for (let pass = 0; pass < 5; pass++) {
    if (!held || slide)
      for (let i = 0; i < 4; i++) {
        const w = wrist(H);
        if (w <= 1e-6) break;
        if (slide) slideBy(w);
        else H = move(H, out(H, true).n, w);
      }
    const { pole: turned, left } = turnOut(H, pole);
    pole = turned;
    if (left.deep <= 1e-6 || (held && !slide)) break;
    // (The hand carries the forearm out: farther than the place that is in, as it is farther along.)
    const k = left.deep / Math.max(0.5, left.f);
    if (slide) slideBy(k);
    else H = move(H, left.n, k);
  }
  return { target: H, pole };
}

/** Normalised distance (1: the outline) under which an arm covers the head in the picture. */
const FACE_SCREEN = 1.1;
/** How far a hand is drawn past the wrist (a fraction of the forearm): the picture-space clearance keeps it off the head too. */
const HAND_PAST = 0.2;
/**
 * How far the picture-space clearance turns an arm at most (degrees of its `rotation` and `spread`
 * together), and its search step.
 */
const FACE_TURN = 135;
const FACE_STEP = 2;
/**
 * What the picture-space clearance's way back (the rotation turning a raised arm back over the head,
 * behind it) costs more than its turn (degrees): an arm goes round the face in front sooner than it
 * folds back behind the head.
 */
const FACE_BACK = 30;
/** How much cheaper (degrees) the other way must be for the picture-space clearance to leave the way it kept. */
const FACE_KEEP = 45;
/** How fast the picture-space clearance's turn of an arm may change when carried from frame to frame (degrees a second). */
const FACE_SPEED = 1080;

/** The most an arm swings out or in to clear the torso's outline (degrees of `spread`), and the step. */
const TORSO_TURN = 36;
const TORSO_STEP = 0.5;
/** How hard an arm on the torso's outline is squeezed towards the nearer edge (the S-curve's power). */
const TORSO_SQUEEZE = 3;

/**
 * The torso clearance for one arm (`rig3d.torso`, `torsoGap` = r): its centre line sampled — the middle
 * of the upper arm, the elbow, the middle of the forearm, the wrist — against the torso's drawn
 * outlines in the picture. A sample is clear when it is outside every outline grown by r (the arm's
 * edge outside the torso), covered when it is inside one shrunk by r (the arm wholly behind it there),
 * and on the outline otherwise. An arm behind the torso (its upper arm farther than the torso's
 * middle: the far arm) hanging down (the wrist well below the elbow), not held on a target, with a
 * sample on the outline has its upper bone's `spread` turned by the least
 * (in `TORSO_STEP`s, either way, at most `TORSO_TURN`; outward on a tie) that leaves none on it.
 */
function clearTorso(rig: Rig, r3: CompiledRig3d, s: PoseState, rot: M3[], pos: V3[], cl: CompiledRig3d["clear"][number], yaw: number, pitch: number): boolean {
  const ia = r3.byIndex.get(cl.upper)!, ib = r3.byIndex.get(cl.lower)!;
  const Ub = r3.bones[ia], Lb = r3.bones[ib], gap = r3.torsoGap!;
  const outline = (R: number[], at: V3, j: number, rad: V3) => {
    const c = viewPoint(add3(pos[j], mv(R, at)), yaw, pitch);
    let A = 0, B = 0, C = 0;
    for (let m = 0; m < 3; m++) {
      const a = viewPoint([R[m] * rad[m], R[3 + m] * rad[m], R[6 + m] * rad[m]], yaw, pitch);
      A += a[0] * a[0]; B += a[0] * a[1]; C += a[1] * a[1];
    }
    const det = A * C - B * B || 1e-9;
    const n11 = C / det, n12 = -B / det, n22 = A / det, w11 = Math.sqrt(n11), w12 = n12 / w11, w22 = Math.sqrt(Math.max(1e-12, n22 - n12 * w12));
    return { c, w11, w12, w22 };
  };
  const P = Ub.parent < 0 ? I3 : rig.bones[Ub.index].inheritRotation ? rot[r3.byIndex.get(Ub.parent)!] : rot[0];
  const r0 = s.brot[Ub.index], sp0 = s.bspread[Ub.index], t0 = s.bturn[Ub.index] * DEG;
  const local2 = mul(mul(ry(s.bturn[Lb.index] * DEG), rz(s.bspread[Lb.index] * DEG)), rx(s.brot[Lb.index] * DEG));
  const e1 = sub3(Lb.from, Ub.from), e2 = sub3(Lb.to, Lb.from), S = pos[ia];
  const samples = (sp: number): V3[] => {
    const R1 = mul(P, mul(ry(t0), mul(rz(sp * DEG), rx(r0 * DEG))));
    const E = add3(S, mv(R1, e1));
    const H = add3(E, mv(mul(rig.bones[Lb.index].inheritRotation ? R1 : rot[0], local2), e2));
    // (The hand too, past the wrist: wider than the arm, it would peek out first.)
    return [lerp3(S, E, 0.5), E, lerp3(E, H, 0.5), lerp3(E, H, 0.9), lerp3(E, H, 1.15)];
  };
  const pts = samples(sp0);
  // (Only an arm hanging down — the wrist below the elbow, y down: a hand at the face, raised or
  // brought up to the chest is left as it is.)
  if (!(pts[3][1] > pts[1][1] + 0.25 * Math.hypot(...e2))) return false;
  const shapes = r3.torso.map((k) => {
    const j = r3.byIndex.get(k.bone)!, R = rot[j];
    return {
      grown: outline(R, k.at, j, [k.radii[0] + gap, k.radii[1] + gap, k.radii[2] + gap]),
      shrunk: outline(R, k.at, j, [Math.max(1, k.radii[0] - gap), Math.max(1, k.radii[1] - gap), Math.max(1, k.radii[2] - gap)]),
    };
  });
  const norm = (o: ReturnType<typeof outline>, v: V3) => {
    const x = v[0] - o.c[0], y = v[1] - o.c[1];
    return Math.hypot(o.w11 * x + o.w12 * y, o.w22 * y);
  };
  const onOutline = (p: V3) => {
    const v = viewPoint(p, yaw, pitch);
    const clear = shapes.every((sh) => norm(sh.grown, v) >= 1), covered = shapes.some((sh) => norm(sh.shrunk, v) <= 1);
    return !clear && !covered;
  };
  const middle = shapes.reduce((a, sh) => a + sh.grown.c[2], 0) / shapes.length;
  // (Clearly behind: an arm level with the torso — at its side, seen from the front — is not.)
  if (!(viewPoint(pts[0], yaw, pitch)[2] < middle - 2 * gap)) return false;
  if (!pts.some(onOutline)) return false;
  // The least turn either way that leaves no sample on the outline: out (the arm shown clear of the
  // torso) and in (tucked behind it).
  const free = (sp: number) => !samples(sp).some(onOutline);
  const cx = shapes.reduce((a, sh) => a + sh.grown.c[0], 0) / shapes.length;
  const away = (sp: number) => Math.abs(viewPoint(samples(sp)[3], yaw, pitch)[0] - cx);
  const outDir = away(sp0 + 1) >= away(sp0 - 1) ? 1 : -1;
  const least = (dir: number) => {
    let lo = 0;
    for (let t = TORSO_STEP; t <= TORSO_TURN + 1e-9; t += TORSO_STEP) {
      if (!free(sp0 + dir * t)) { lo = t; continue; }
      let hi = t;
      for (let k = 0; k < 10; k++) {
        const m = (lo + hi) / 2;
        if (free(sp0 + dir * m)) hi = m;
        else lo = m;
      }
      return hi;
    }
    return Infinity;
  };
  const tOut = least(outDir), tIn = least(-outDir);
  if (!Number.isFinite(tOut) || !Number.isFinite(tIn)) return false;
  // Continuous: x, where the arm is across the band (0: just tucked behind, 1: just clear), is
  // squeezed towards the nearer edge (x' = an S-curve of x), so a still arm hardly lies on the
  // outline, and a swinging one crosses it quickly but never jumps; a wide band (an arm far from
  // both ways out) fades out of the rule.
  const span = tOut + tIn, x = tIn / span;
  const xs = x < 0.5 ? 0.5 * (2 * x) ** TORSO_SQUEEZE : 1 - 0.5 * (2 * (1 - x)) ** TORSO_SQUEEZE;
  const fade = clamp((TORSO_TURN - span) / (TORSO_TURN * 0.35), 0, 1);
  const turn = (xs - x) * span * fade;
  if (Math.abs(turn) < 1e-6) return false;
  s.bspread[Ub.index] = sp0 + outDir * turn;
  return true;
}

/**
 * The picture-space face clearance of one arm (`r3.clear` entry `cl`): the head's keep-outs are
 * projected to the picture (each ellipsoid's outline: the ellipse whose shape matrix is the sum of
 * its projected axes' outer products, grown by the arm's half width), and the arm as it shows over
 * the head must stay outside them by `FACE_SCREEN`: the upper arm from `SHOULDER_UNDER` (its
 * shoulder's end is drawn under the head) to the elbow and the forearm wherever they are in front of
 * the head's middle (behind it the head hides them), the forearm and the hand (`HAND_PAST` past the
 * wrist) wherever they are — a hand is neither lost behind the head nor seen sticking out of the face.
 * If it does not, the upper bone is turned by the least that clears it (found in `FACE_STEP`s up to
 * `FACE_TURN`, bisected to the outline) along one of four ways (`FaceWay`), each taken in body space,
 * never from the picture: its `rotation` forward (round the face in front, or down under the chin) or
 * back (behind the head: dearer by `FACE_BACK`), its `spread` out to its own side or in. The way kept
 * from the frame before (`carry`) holds while it clears and the other way of its channel is not
 * cheaper by `FACE_KEEP`; else the cheaper way (by how far the hand's direction from the shoulder
 * turns) of the channel that turns the arm in the picture — facing the camera (|sin yaw| < 0.5) the
 * spread, from a side the rotation — then of the other. Carried, the turn changes by at most
 * `carry.max` from the frame before's: an arm going round to the other side crosses quickly, never
 * jumps. The change is scaled by `strength` and written into the pose; returns the way and the turn.
 */
function clearPicture(rig: Rig, r3: CompiledRig3d, s: PoseState, rot: M3[], pos: V3[], cl: CompiledRig3d["clear"][number], yaw: number, pitch: number, strength: number, carry?: { from: FaceClear; max: number }): FaceClear {
  const ia = r3.byIndex.get(cl.upper)!, ib = r3.byIndex.get(cl.lower)!;
  const Ub = r3.bones[ia], Lb = r3.bones[ib];
  const vp = (p: V3): V3 => viewPoint(p, yaw, pitch);
  // The head's outlines, grown by the arm's half width (`torsoGap`: the arm's edge, not its middle,
  // stays off the head): centre (with its depth), the whitening W (|W·(x − c)| = normalised
  // distance) and the depth of the middle of the head along the line of sight through a place of the
  // picture (the middle of the chord there: c's depth + g·(x − c), the diameter conjugate to the line
  // of sight) — what is nearer than it, and outside the head, is drawn over it.
  const gap = r3.torsoGap ?? 0;
  const ells = cl.keepOut.map((i) => {
    const k = r3.keepOut[i], j = r3.byIndex.get(k.bone)!, R = rot[j];
    const c = vp(add3(pos[j], mv(R, k.at)));
    const rad: V3 = [k.radii[0] + gap, k.radii[1] + gap, k.radii[2] + gap];
    let A = 0, B = 0, C = 0, X = 0, Y = 0;
    for (let m = 0; m < 3; m++) {
      const a = vp([R[m] * rad[m], R[3 + m] * rad[m], R[6 + m] * rad[m]]);
      A += a[0] * a[0];
      B += a[0] * a[1];
      C += a[1] * a[1];
      X += a[0] * a[2];
      Y += a[1] * a[2];
    }
    const det = A * C - B * B || 1e-9;
    const n11 = C / det, n12 = -B / det, n22 = A / det, w11 = Math.sqrt(n11), w12 = n12 / w11, w22 = Math.sqrt(Math.max(1e-12, n22 - n12 * w12));
    return { c, w11, w12, w22, gx: n11 * X + n12 * Y, gy: n12 * X + n22 * Y };
  });
  if (!ells.length) return { way: 0, turn: [0, 0] };
  // The arm for upper-bone values (degrees): elbow and hand in the picture, hand in body space.
  const P = Ub.parent < 0 ? I3 : rig.bones[Ub.index].inheritRotation ? rot[r3.byIndex.get(Ub.parent)!] : rot[0];
  const t0 = s.bturn[Ub.index] * DEG;
  const local2 = mul(mul(ry(s.bturn[Lb.index] * DEG), rz(s.bspread[Lb.index] * DEG)), rx(s.brot[Lb.index] * DEG));
  const e1 = sub3(Lb.from, Ub.from), e2 = sub3(Lb.to, Lb.from);
  const arm = (r: number, sp: number) => {
    const R1 = mul(P, mul(ry(t0), mul(rz(sp * DEG), rx(r * DEG))));
    const E = add3(pos[ia], mv(R1, e1));
    const H = add3(E, mv(mul(rig.bones[Lb.index].inheritRotation ? R1 : rot[0], local2), e2));
    return { E, H };
  };
  // The least normalised distance from the outlines of the arm as it shows over the head: the upper
  // arm from `SHOULDER_UNDER` to the elbow and the forearm to the wrist, each only where it is in front
  // of the head's middle there (behind it, it is hidden by the head: a far arm raised behind the head
  // shows from behind it), and the hand (the wrist to `HAND_PAST` past it) wherever it is — a hand is
  // never lost behind the head, nor seen sticking out of the face. `seen`: the parts that show in the
  // pose as it came, which count wherever they are moved to (an arm drawn over the head is moved off
  // it, never tucked behind it).
  const parts = ({ E, H }: { E: V3; H: V3 }) => {
    const m = vp(lerp3(pos[ia], E, SHOULDER_UNDER)), e = vp(E), w = vp(H), h = vp(lerp3(E, H, 1 + HAND_PAST));
    return [[m, e], [e, w], [w, h]];
  };
  // In front of the middle there: f(u) = fa + (fb − fa)·u > 0 along a segment.
  const front = (o: (typeof ells)[number], v: V3) => v[2] - o.c[2] - o.gx * (v[0] - o.c[0]) - o.gy * (v[1] - o.c[1]);
  const shows = (a: { E: V3; H: V3 }) => {
    const ps = parts(a);
    return ells.flatMap((o) => ps.map(([x, y], i) => i > 0 || front(o, x) > 0 || front(o, y) > 0));
  };
  const cover = (arm: { E: V3; H: V3 }, seen?: boolean[]) => {
    const ps = parts(arm);
    let q = Infinity, n = 0;
    for (const o of ells)
      for (const [i, [a, b]] of ps.entries()) {
        const fa = front(o, a), fb = front(o, b), shown = i > 0 || seen?.[n];
        n++;
        if (shown === false || (shown === undefined && fa <= 0 && fb <= 0)) continue;
        const cut = shown || (fa > 0 && fb > 0) ? undefined : fa / (fa - fb);
        const [u0, u1] = cut === undefined ? [0, 1] : fa > 0 ? [0, cut] : [cut, 1];
        const ax = a[0] - o.c[0], ay = a[1] - o.c[1], bx = b[0] - o.c[0], by = b[1] - o.c[1];
        const p: Vec2 = [o.w11 * ax + o.w12 * ay, o.w22 * ay], d: Vec2 = [o.w11 * (bx - ax) + o.w12 * (by - ay), o.w22 * (by - ay)];
        const dd = d[0] * d[0] + d[1] * d[1];
        const u = dd > 1e-12 ? clamp(-(p[0] * d[0] + p[1] * d[1]) / dd, u0, u1) : u0;
        q = Math.min(q, Math.hypot(p[0] + d[0] * u, p[1] + d[1] * u));
      }
    return q;
  };
  const r0 = s.brot[Ub.index], sp0 = s.bspread[Ub.index];
  // The turn found (`want`, none when the arm is clear) is applied as it is, or, carried from the frame
  // before, changed by at most `carry.max` degrees.
  const apply = (way: FaceWay, want: [number, number]): FaceClear => {
    let turn = want;
    if (carry) {
      const [a, b] = carry.from.turn, d = Math.hypot(want[0] - a, want[1] - b);
      if (d > carry.max) turn = [a + ((want[0] - a) * carry.max) / d, b + ((want[1] - b) * carry.max) / d];
    }
    s.brot[Ub.index] = r0 + turn[0] * strength;
    s.bspread[Ub.index] = sp0 + turn[1] * strength;
    return { way: turn[0] || turn[1] ? (way || carry?.from.way || 0) : 0, turn };
  };
  if (cover(arm(r0, sp0)) >= FACE_SCREEN) return apply(0, [0, 0]);
  const keep = carry?.from.way || undefined;
  // The least amount along a way (`dr`, `ds`: the rotation's and the spread's share) that clears the
  // outline (the parts that show in the pose as it came counting wherever they go): in steps, then
  // bisected to the outline.
  const seen = shows(arm(r0, sp0));
  const least = (dr: number, ds: number): number | undefined => {
    let lo = 0;
    for (let t = FACE_STEP; t <= FACE_TURN + 1e-9; t += FACE_STEP) {
      if (cover(arm(r0 + dr * t, sp0 + ds * t), seen) < FACE_SCREEN) {
        lo = t;
        continue;
      }
      let hi = t;
      for (let k = 0; k < 14; k++) {
        const m = (lo + hi) / 2;
        if (cover(arm(r0 + dr * m, sp0 + ds * m), seen) >= FACE_SCREEN) hi = m;
        else lo = m;
      }
      return hi;
    }
    return undefined;
  };
  // Which way a channel turns the hand (body space, the arm's parent's frame): the rotation, forward
  // (its angle in the side plane from straight up growing: on forward, or down from ahead), the
  // spread, out (its angle in the front plane from straight up growing: out to the arm's own side).
  const S = pos[ia], side = Math.sign(Ub.from[0] - r3.bones[0].from[0]) || -1;
  const local = (p: V3) => mv(T3(P), sub3(p, S));
  const sidePlane = (v: V3) => Math.atan2(v[2], -v[1]), frontPlane = (v: V3) => Math.atan2(side * v[0], -v[1]);
  const sign = (dr: number, ds: number) => {
    const ang = dr ? sidePlane : frontPlane;
    return wrapAngle((ang(local(arm(r0 + dr, sp0 + ds).H)) - ang(local(arm(r0 - dr, sp0 - ds).H))) / DEG) >= 0 ? 1 : -1;
  };
  // A way (`FaceWay`: ±1 the rotation forward or back, ±2 the spread out or in): the least amount
  // along it that clears the outline, and what it costs — how far the hand's direction from the
  // shoulder turns (degrees).
  const h0 = norm3(sub3(arm(r0, sp0).H, S));
  const found = new Map<number, { r: number; sp: number; cost: number } | undefined>();
  const way = (code: number) => {
    if (!found.has(code)) {
      const [dr, ds] = Math.abs(code) === 1 ? [1, 0] : [0, 1], k = sign(dr, ds) * Math.sign(code);
      const t = least(dr * k, ds * k);
      const r = r0 + dr * k * (t ?? 0), sp = sp0 + ds * k * (t ?? 0);
      found.set(code, t === undefined ? undefined : { r, sp, cost: Math.acos(clamp(dot3(norm3(sub3(arm(r, sp).H, S)), h0), -1, 1)) / DEG + (code === -1 ? FACE_BACK : 0) });
    }
    return found.get(code);
  };
  // The way kept from the frame before (`keep`), while it clears the arm within `FACE_TURN` and the
  // other way of its channel is not cheaper by `FACE_KEEP`; else the cheaper way of the channel that
  // turns the arm in the picture — facing the camera its spread, from a side its rotation — then of
  // the other channel (out and forward on a tie).
  let pick: FaceWay | undefined;
  if (keep) {
    const k = way(keep), o = way(-keep);
    if (k && !(o && o.cost + FACE_KEEP < k.cost)) pick = keep;
  }
  const facing = Math.abs(Math.sin(yaw)) < 0.5;
  if (pick === undefined)
    for (const c of facing ? ([2, 1] as const) : ([1, 2] as const)) {
      const a = way(c), b = way(-c);
      if (a || b) {
        pick = a && (!b || a.cost <= b.cost) ? c : (-c as FaceWay);
        break;
      }
    }
  if (pick === undefined) return apply(0, [0, 0]);
  const best = way(pick)!;
  return apply(pick, [best.r - r0, best.sp - sp0]);
}

/** The channel values of a two-bone limb (degrees): upper rotation, upper spread, lower rotation, lower turn, upper turn. */
type LimbPose = [number, number, number, number, number];

/** `a` plus the whole turns bringing it nearest `ref` (radians). */
const nearTurn = (a: number, ref: number) => a + 2 * Math.PI * Math.round((ref - a) / (2 * Math.PI));

/**
 * The turn about the vertical (radians, the least) an upper bone needs before its `spread` and
 * `rotation` can point it along `u` (a unit vector in its parent's frame): 0 for most. Those two keep
 * the part of its rest direction `v` along the shoulders' axis, so a bone that hangs outwards — an
 * arm set out round a belly — cannot point straight ahead or straight back with them alone.
 */
function shoulderTurn(u: V3, v: V3): number {
  const h = Math.hypot(u[0], u[2]), m = Math.hypot(v[1], v[2]) * 0.9999;
  if (Math.abs(u[2]) <= m || h < 1e-9) return 0;
  const at = Math.atan2(u[0], u[2]), lim = Math.acos(clamp(m / h, -1, 1)), g = u[2] > 0 ? lim : Math.PI - lim;
  const a = wrapAngle((at - g) / DEG), b = wrapAngle((at + g) / DEG);
  return (Math.abs(a) <= Math.abs(b) ? a : b) * DEG;
}

/** The solutions `r` of A·cos r + B·sin r = C (the nearest value when there is none); `r0` when A, B vanish. */
function trig(A: number, B: number, C: number, r0: number): number[] {
  const R = Math.hypot(A, B);
  if (R < 1e-9) return [r0];
  const phi = Math.atan2(B, A), a = Math.acos(clamp(C / R, -1, 1));
  return [phi + a, phi - a];
}

/** The rotation and spread (radians) with which rz(spread)·rx(rotation) turns `v` onto `u`: of the two ways, the one nearest `r0`, `s0`. */
function aimUpper(v: V3, u: V3, r0: number, s0: number): [number, number] {
  let best: [number, number] = [r0, s0], cost = Infinity;
  // rx keeps x; rz keeps z: the z of rx(r)·v is u's.
  for (const rr of trig(v[2], -v[1], u[2], r0)) {
    const w = mv(rx(rr), v);
    const sr = Math.hypot(w[0], w[1]) < 1e-9 || Math.hypot(u[0], u[1]) < 1e-9 ? s0 : Math.atan2(u[1], u[0]) - Math.atan2(w[1], w[0]);
    const a = nearTurn(rr, r0), b = nearTurn(sr, s0), e = (a - r0) ** 2 + (b - s0) ** 2;
    if (e < cost) [best, cost] = [[a, b], e];
  }
  return best;
}

/** The rotation and turn (radians) with which ry(turn)·rz(spread)·rx(rotation) turns `v` onto `f`: of the two ways, the one nearest `r0`, `t0`. */
function aimLower(v: V3, f: V3, spread: number, r0: number, t0: number): [number, number] {
  const c = Math.cos(spread), sn = Math.sin(spread);
  let best: [number, number] = [r0, t0], cost = Infinity;
  // ry keeps y: the y of rz(spread)·rx(r)·v is f's.
  for (const rr of trig(c * v[1], c * v[2], f[1] - sn * v[0], r0)) {
    const p = mv(rz(spread), mv(rx(rr), v));
    const tr = Math.hypot(p[0], p[2]) < 1e-9 || Math.hypot(f[0], f[2]) < 1e-9 ? t0 : Math.atan2(-f[2], f[0]) - Math.atan2(-p[2], p[0]);
    const a = nearTurn(rr, r0), b = nearTurn(tr, t0), e = (a - r0) ** 2 + (b - t0) ** 2;
    if (e < cost) [best, cost] = [[a, b], e];
  }
  return best;
}

/**
 * Two-bone reach of a 2.5D rig's limb in 3D (3D bones `ia` → `ib`, the second a child of the first):
 * the channel values (degrees) `[upper rotation, upper spread, lower rotation, lower turn, upper turn]`
 * putting the lower bone's tip on `target` (body space) with the middle joint bent towards `pole` — the
 * lower bone's `spread` kept as posed, and the upper one's `turn` but where the elbow is out of reach
 * without it (`shoulderTurn`). Of the two solutions of each bone,
 * the one nearest the current values (no jump to an equivalent turn). Out of reach the limb points
 * straight at the target. Undefined for a degenerate limb.
 */
function solveLimb3d(rig: Rig, r3: CompiledRig3d, s: PoseState, rot: number[][], pos: V3[], ia: number, ib: number, target: V3, pole: V3): LimbPose | undefined {
  const U = r3.bones[ia], L = r3.bones[ib];
  const e1 = sub3(L.from, U.from), e2 = sub3(L.to, L.from);
  const l1 = Math.hypot(...e1), l2 = Math.hypot(...e2);
  if (l1 < 1e-6 || l2 < 1e-6) return undefined;
  const parentOf = (i: number, own?: M3): M3 => {
    const B = r3.bones[i];
    if (B.parent < 0) return I3;
    return rig.bones[B.index].inheritRotation ? (own ?? rot[r3.byIndex.get(B.parent)!]) : rot[0];
  };
  const S = pos[ia];
  const D = sub3(target, S), dl = Math.hypot(...D);
  const dh = dl > 1e-6 ? ([D[0] / dl, D[1] / dl, D[2] / dl] as V3) : norm3(sub3(add3(pos[ib], mv(rot[ib], e2)), S));
  const d = clamp(dl, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  // The bend plane: the pole without its part along the reach (any perpendicular if it has none).
  const pd = dot3(pole, dh);
  let ph: V3 = [pole[0] - dh[0] * pd, pole[1] - dh[1] * pd, pole[2] - dh[2] * pd];
  if (Math.hypot(...ph) < 1e-9) ph = Math.abs(dh[0]) < 0.9 ? [0, -dh[2], dh[1]] : [dh[2], 0, -dh[0]];
  ph = norm3(ph);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  const E = add3(S, [l1 * (cosA * dh[0] + sinA * ph[0]), l1 * (cosA * dh[1] + sinA * ph[1]), l1 * (cosA * dh[2] + sinA * ph[2])]);
  const T = add3(S, [dh[0] * d, dh[1] * d, dh[2] * d]);
  // Upper: ry(turn)·rz(spread)·rx(rotation) turns its rest direction onto the elbow's, in its parent's frame.
  const ui = U.index, li = L.index;
  const r0 = s.brot[ui] * DEG, s0 = s.bspread[ui] * DEG;
  const Rp = parentOf(ia), v1 = norm3(e1), aim = mv(T3(Rp), norm3(sub3(E, S)));
  let t0 = s.bturn[ui] * DEG, u = mv(ry(-t0), aim);
  const more = shoulderTurn(u, v1);
  if (more) [t0, u] = [t0 + more, mv(ry(-t0 - more), aim)];
  const best1 = aimUpper(v1, u, r0, s0);
  const R1 = mul(Rp, mul(ry(t0), mul(rz(best1[1]), rx(best1[0]))));
  // Lower: ry(turn)·rz(spread)·rx(rotation) turns its rest direction onto the forearm's.
  const sp = s.bspread[li] * DEG, r20 = s.brot[li] * DEG, t20 = s.bturn[li] * DEG;
  const f = mv(T3(parentOf(ib, R1)), norm3(sub3(T, E)));
  const best2 = aimLower(norm3(e2), f, sp, r20, t20);
  return [best1[0] / DEG, best1[1] / DEG, best2[0] / DEG, best2[1] / DEG, t0 / DEG];
}

/** Whether a chain's `ahead` tip is over the occluders of its own solid in the picture and in front of them. */
function aheadOfBody(rig: Rig, r3: CompiledRig3d, frame: Rig3dFrame, ch: CompiledRig3d["chains"][number]): boolean {
  const tv = ch.ahead === undefined ? undefined : frame.tipView.get(ch.ahead);
  if (!tv) return false;
  return ch.parts.some((p) => {
    const part = rig.parts[p];
    if (part.type !== "solid") return false;
    const z = occluderDepthAt(part.bodies, r3, frame, tv[0], tv[1]);
    return z > -Infinity && z < tv[2];
  });
}

/**
 * Draw order for a 2.5D rig this frame: limbs (chains) clearly nearer than the body move just before
 * the `front` part, clearly farther ones just after the `back` part; the rest keeps the rig's order.
 */
export function rig3dDrawOrder(rig: Rig, r3: CompiledRig3d, frame: Rig3dFrame): RigPart[] | undefined {
  const bodyDepth = r3.body.map((b) => frame.depth.get(b)).filter((d): d is number => d !== undefined);
  if (!bodyDepth.length || (r3.front === undefined && r3.back === undefined)) return undefined;
  const bd = bodyDepth.reduce((a, b) => a + b, 0) / bodyDepth.length;
  const key = new Map<number, number>();
  rig.drawOrder.forEach((p, i) => key.set(p.index, i));
  const frontKey = r3.front !== undefined ? key.get(r3.front)! - 0.5 : undefined;
  const backKey = r3.back !== undefined ? key.get(r3.back)! + 0.5 : undefined;
  // Chains moving to a slot, the farthest drawn first.
  const moves: { parts: number[]; slot: number; depth: number }[] = [];
  for (const [ci, ch] of r3.chains.entries()) {
    // (A hand goes by where it is: the tip of its forearm.)
    const ds = ch.bones.map((b) => (ch.tip ? frame.tipDepth : frame.depth).get(b)).filter((d): d is number => d !== undefined);
    if (!ds.length) continue;
    const d = Math.max(...ds) - bd;
    const margin = ch.margin ?? 25;
    // (A hand hidden by the body — its wrist behind the solid's occluders there — goes behind it.
    // Only something else hides it: an occluder on the chain's own bones — its own arm, an occluder
    // in the other arm's solid — always has the wrist inside it, a hand thrust out in front of the
    // chest would go behind the torso and pop back between frames.)
    const cover = ch.behind !== undefined ? rig.parts[ch.behind] : undefined;
    const last = ch.bones[ch.bones.length - 1], tv = frame.tipView.get(last);
    const others = cover?.type === "solid" ? cover.bodies.filter((b) => b.fill || !b.shapes.some((sh) => (sh.kind === "cone" ? [sh.from.bone, sh.to.bone] : [sh.at.bone]).some((x) => ch.bones.includes(x)))) : [];
    if (cover?.type === "solid" && tv && occluderDepthAt(others, r3, frame, tv[0], tv[1]) > tv[2] + 2) {
      if (backKey !== undefined) moves.push({ parts: ch.parts, slot: backKey, depth: -1e6 });
      continue;
    }
    // In front of the body: in the chains' order (legs, then the arms resting on them).
    if (d > margin && frontKey !== undefined) moves.push({ parts: ch.parts, slot: frontKey, depth: 1e6 + ci });
    // Behind it — but for an arm brought round in front (`ahead`: a hand on the belly, its elbow back):
    // behind the whole drawing its forearm would be lost in the body, the hand left alone over it.
    // It keeps its place then, drawn by depth against the solid's own occluders.
    else if (d < -margin && backKey !== undefined && !aheadOfBody(rig, r3, frame, ch)) moves.push({ parts: ch.parts, slot: backKey, depth: d });
  }
  moves.sort((a, b) => a.depth - b.depth);
  moves.forEach((m, rank) => m.parts.forEach((pi, k) => key.set(pi, m.slot + rank * 0.01 + k * 1e-4)));
  const changed = moves.length > 0;
  if (!changed) return undefined;
  return [...rig.drawOrder].sort((a, b) => key.get(a.index)! - key.get(b.index)!);
}

// ------------------------------------------------------------------ posing a 3D skeleton (authoring)

/** Channel values of 3D bones (degrees), as a clip or the director would set them. */
export type Rig3dValues = Record<string, { rotation?: number; turn?: number; spread?: number }>;

interface Rig3dDocLike {
  skeleton: { id: string; parent?: string; inheritRotation?: boolean }[];
  rig3d?: { bones: Record<string, { from: V3; to: V3 }>; points?: Record<string, { bone: string; at: V3 }>; keepOut?: { bone: string; at: V3; radii: V3 }[] };
}

/** Where a named point of a document's `rig3d` (`points`) is in a pose (body space), or undefined. */
export function rig3dPoint(doc: Rig3dDocLike, values: Rig3dValues, name: string): V3 | undefined {
  const pt = doc.rig3d?.points?.[name];
  if (!pt) return undefined;
  const b = rig3dPose(doc, values)[pt.bone];
  return b ? add3(b.from, mv(b.rot, pt.at)) : undefined;
}

/**
 * Forward kinematics of a document's `rig3d` for channel values (body space, the hips at rest):
 * each 3D bone's joint, tip and rotation. The same posing as `applyRig3d` (before projection).
 */
export function rig3dPose(doc: Rig3dDocLike, values: Rig3dValues): Record<string, { from: V3; to: V3; rot: number[] }> {
  const def = doc.rig3d?.bones ?? {};
  const parentOf = new Map(doc.skeleton.map((b) => [b.id, b.parent]));
  const inherit = new Map(doc.skeleton.map((b) => [b.id, b.inheritRotation !== false]));
  const out: Record<string, { from: V3; to: V3; rot: number[] }> = {};
  let first: string | undefined;
  for (const b of doc.skeleton) {
    const d = def[b.id];
    if (!d) continue;
    let p = parentOf.get(b.id);
    while (p && !def[p]) p = parentOf.get(p);
    const v = values[b.id] ?? {};
    const local = mul(mul(ry((v.turn ?? 0) * DEG), rz((v.spread ?? 0) * DEG)), rx((v.rotation ?? 0) * DEG));
    let rot: M3, pos: V3;
    if (!p || !out[p]) {
      rot = local;
      pos = d.from;
      first ??= b.id;
    } else {
      const P = out[p];
      rot = mul(inherit.get(b.id) ? P.rot : out[first!].rot, local);
      pos = add3(P.from, mv(P.rot, sub3(d.from, def[p].from)));
    }
    out[b.id] = { from: pos, to: add3(pos, mv(rot, sub3(d.to, d.from))), rot };
  }
  return out;
}

const norm3 = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const T3 = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

/** How far from the guess's `spread` `reach3d` looks for the way that turns an arm the least (degrees). */
const REACH_SPREAD = 120;
/** What a degree of the upper arm's `turn` counts there, against one of its other channels: used where they alone would swing the arm. */
const REACH_TURN = 2;

/**
 * Two-bone reach in 3D for a 2.5D rig (an arm onto a knee, around the shins): the channel values
 * of `upper` (`rotation`, `spread`, and `turn` where the place needs it) and `lower` (`rotation`,
 * `turn`) putting the tip of `lower` on `target` (body space), the middle joint bent towards `pole` (a
 * direction: elbows back and out).
 * `values` holds the rest of the pose (the body's lean, the legs). Out of reach, the limb points
 * straight at the target. `near` is the pose the arm comes from (the key before): of all the ways of
 * pointing it, the one that turns it the least from there, so a blend between the two goes straight.
 */
export function reach3d(doc: Rig3dDocLike, upper: string, lower: string, target: V3, values: Rig3dValues, pole: V3, near?: Rig3dValues): Rig3dValues {
  const def = doc.rig3d!.bones;
  const posed = rig3dPose(doc, { ...values, [upper]: {}, [lower]: {} });
  // A hand never goes into the body: a target inside a keep-out volume (an ellipsoid on a bone, as
  // posed) is moved out to its surface, straight out from its middle.
  for (const k of doc.rig3d!.keepOut ?? []) {
    const b = rig3dPose(doc, values)[k.bone];
    if (!b) continue;
    const c = add3(b.from, mv(b.rot, k.at));
    const local = mv(T3(b.rot), sub3(target, c));
    const q = Math.hypot(local[0] / k.radii[0], local[1] / k.radii[1], local[2] / k.radii[2]);
    if (q >= 1) continue;
    const dir = q < 1e-6 ? ([0, 0, 1] as V3) : local;
    const s = 1 / (Math.hypot(dir[0] / k.radii[0], dir[1] / k.radii[1], dir[2] / k.radii[2]) || 1);
    target = add3(c, mv(b.rot, [dir[0] * s, dir[1] * s, dir[2] * s]));
  }
  const U = posed[upper];
  // The upper bone's parent frame (its rotation with no channel of its own).
  const Rp = U.rot;
  const S = U.from;
  const l1 = Math.hypot(...sub3(def[upper].to, def[upper].from)), l2 = Math.hypot(...sub3(def[lower].to, def[lower].from));
  const D = sub3(target, S);
  const d = clamp(Math.hypot(...D), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const dh = norm3(D);
  // The bend plane: the pole without its part along the reach.
  const pd = pole[0] * dh[0] + pole[1] * dh[1] + pole[2] * dh[2];
  const ph = norm3([pole[0] - dh[0] * pd, pole[1] - dh[1] * pd, pole[2] - dh[2] * pd]);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  const E = add3(S, [l1 * (cosA * dh[0] + sinA * ph[0]), l1 * (cosA * dh[1] + sinA * ph[1]), l1 * (cosA * dh[2] + sinA * ph[2])]);
  const T = add3(S, [dh[0] * d, dh[1] * d, dh[2] * d]);
  const restU = norm3(sub3(def[upper].to, def[upper].from)), restL = norm3(sub3(def[lower].to, def[lower].from));
  const aim = mv(T3(Rp), norm3(sub3(E, S))), fore = norm3(sub3(T, E));
  const n1 = near?.[upper], n2 = near?.[lower];
  const g1 = [n1?.rotation, n1?.spread, n1?.turn].map((v) => (v ?? 0) * DEG), g2 = [n2?.rotation, n2?.turn].map((v) => (v ?? 0) * DEG);
  // The forearm's channels for the upper arm's (`[rotation, spread, turn]`), and how far they all are from the guess.
  const whole = (u: V3): { u: V3; l: [number, number]; cost: number } => {
    const R1 = mul(Rp, mul(ry(u[2]), mul(rz(u[1]), rx(u[0]))));
    const l = aimLower(restL, mv(T3(R1), fore), 0, g2[0], g2[1]);
    return { u, l, cost: (u[0] - g1[0]) ** 2 + (u[1] - g1[1]) ** 2 + (REACH_TURN * u[2]) ** 2 + (l[0] - g2[0]) ** 2 + (l[1] - g2[1]) ** 2 };
  };
  const turn = shoulderTurn(aim, restU);
  let best = whole([...aimUpper(restU, turn ? mv(ry(-turn), aim) : aim, g1[0], g1[1]), turn]);
  // Near a guess (the key before): three angles point one bone, so there is a way for every spread —
  // the one that turns the whole arm the least. Straight ahead, an arm turns about its own length by
  // its spread: the nearest without its turn may be half a turn round, and the blend between two keys
  // would swing the forearm about.
  if (near) {
    const way = (sp: number) => {
      const c = Math.cos(sp), sn = Math.sin(sp);
      if (Math.abs(aim[1] - sn * restU[0]) > Math.abs(c) * Math.hypot(restU[1], restU[2])) return;
      const [a, t] = aimLower(restU, aim, sp, g1[0], g1[2]), w = whole([a, sp, t]);
      if (w.cost < best.cost) best = w;
    };
    for (let k = -REACH_SPREAD; k <= REACH_SPREAD; k += 6) way(g1[1] + k * DEG);
    for (let step = 3; step > 0.01; step /= 2) for (const at of [best.u[1] - step * DEG, best.u[1] + step * DEG]) way(at);
  }
  const k = (n: number) => Math.round((n / DEG) * 100) / 100;
  return { [upper]: { rotation: k(best.u[0]), spread: k(best.u[1]), turn: k(best.u[2]) }, [lower]: { rotation: k(best.l[0]), turn: k(best.l[1]), spread: 0 } };
}
