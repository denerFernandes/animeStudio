/**
 * Gestures in 3D: the arm tracks of the clips that bring a hand to a point of the body (`gestures3d`).
 */
import { normalizeTrack, reach3d, rig3dPoint, rig3dPose, sampleTrack } from "@anime-studio/core";
import { actingTracks } from "../acting";
import { type V3 } from "../volume";
import { BESIDE_VIEWS, deg, r, VIEWS, WAVE_IN, WAVE_SWING } from "./draw";

/**
 * Gestures in 3D: the clips that bring a hand somewhere (the ear, the mouth, the chin, the eyes, up
 * by the head, in front of the chest) get their arm tracks from 3D reaches to body points for this
 * rig's own proportions — a hand to the ear bends the elbow up beside the head, from any angle, where
 * a 2D arm swing (made for a profile) would go round the front in 3D. Keys are hand targets at
 * fractions of the clip; `null` is the arm at rest.
 *
 * The arm never goes through the head as drawn (`rig3d.keepOut`: the cranium with its hair, the
 * face — for any anatomy, a big head as much as a small one). Every key and in-between is placed in
 * the clip's own pose at that moment (the body's lean, the head's nod: its tracks), the targets on
 * the head (`head`) moving with it; a target is pushed out of the head to its surface (`touch`: a
 * hand resting on the face — on the eyes, under the chin) or a little past it; and where the arm
 * would still cross the head (a hand out of reach above a big head, a forearm across the face) the
 * nearest place where the hand, the elbow and the middle of the forearm are all clear of it is used.
 *
 * `front` is how far forward the torso as drawn comes at a height (body space: a heavy look's belly)
 * and `wrist` the forearm's thickness there: what is carried in front of the belly is held clear of it.
 * `hand` is the hand's size (its drawing's radius): a big hand at the chin is held lower, off the nose.
 * `leg` (its length) and `acting` give the gestures made here their body (`actingTracks`).
 */
export function gestures3d(doc: Record<string, any>, o: { u: number; sh: number; sx: number; T: number; W: number; hip: number; D: number; arm: number; lookDown?: number; front?: (y: number) => number; wrist?: number; hand?: number; leg?: number; acting?: number }) {
  const { u, sh, sx, T, W, hip, D, arm } = o;
  const P = (n: string): V3 => rig3dPoint(doc as never, {}, n) ?? [0, 0, 0];
  const add = (p: V3, d: V3): V3 => [p[0] + d[0], p[1] + d[1], p[2] + d[2]];
  const sub = (p: V3, d: V3): V3 => [p[0] - d[0], p[1] - d[1], p[2] - d[2]];
  const len = (p: V3) => Math.hypot(p[0], p[1], p[2]);
  const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mouth = P("mouth"), ear = P("ear"), chest = P("chest"), eye = P("eye");
  type Key = [number, V3 | null];
  const hold = (p: V3): Key[] => [[0, p], [1, p]];
  const visit = (p: V3, a = 0.3, b = 0.7): Key[] => [[0, null], [a, p], [b, p], [1, null]];
  // How much farther a big hand's fingers come than a usual one's (0.45 of the head's radius).
  const bigHand = Math.max(0, (o.hand ?? 0) - u * 0.45) * 1.6;
  // On the phone the wrist is under the ear, a little forward of it, a hair off the cheek (the head
  // tips into the hand as it listens): the closed hand goes on up to the ear.
  const earHold = add(lerp3(ear, mouth, 0.35), [Math.sign(ear[0]) * u * 0.04, u * 0.35, 0]);
  // The head's keep-outs as posed, and how far out of them a point is (1: on the surface).
  type Posed = ReturnType<typeof rig3dPose>;
  const mv = (m: number[], v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  const mvT = (m: number[], v: V3): V3 => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
  const keepOut = ((doc.rig3d.keepOut ?? []) as { bone: string; at: V3; radii: V3 }[]).filter((k) => k.bone === "head");
  const frames = (pose: Posed) => keepOut.flatMap((k) => (pose[k.bone] ? [{ c: add(pose[k.bone].from, mv(pose[k.bone].rot, k.at)), rot: pose[k.bone].rot, rad: k.radii }] : []));
  const norm = (l: V3, rad: V3) => Math.hypot(l[0] / rad[0], l[1] / rad[1], l[2] / rad[2]);
  const clearance = (pose: Posed, p: V3) => Math.min(Infinity, ...frames(pose).map((f) => norm(mvT(f.rot, sub(p, f.c)), f.rad)));
  const pushOut = (pose: Posed, p: V3, min: number): V3 => {
    for (let i = 0; i < 6; i++) {
      let moved = false;
      for (const f of frames(pose)) {
        const l = mvT(f.rot, sub(p, f.c)), q = norm(l, f.rad);
        if (q >= min) continue;
        const dir: V3 = q < 1e-6 ? [0, 0, 1] : l, k = min / (norm(dir, f.rad) || 1);
        p = add(f.c, mv(f.rot, [dir[0] * k, dir[1] * k, dir[2] * k]));
        moved = true;
      }
      if (!moved) break;
    }
    return p;
  };
  const rest = rig3dPose(doc as never, {});
  const hands = Object.keys((doc.parts as { id: string; variants?: object }[]).find((p) => p.id === "handF")?.variants ?? {});
  /** A point on the head at rest, where the head is in a pose. */
  const onHead = (pose: Posed, p: V3): V3 => (pose.head && rest.head ? add(pose.head.from, mv(pose.head.rot, sub(p, rest.head.from))) : p);
  /** A point on the torso at rest, where the torso is in a pose (a lean). */
  const onBody = (pose: Posed, p: V3): V3 => (pose.body && rest.body ? add(pose.body.from, mv(pose.body.rot, sub(p, rest.body.from))) : p);
  const unit = (p: V3): V3 => {
    const l = len(p) || 1;
    return [p[0] / l, p[1] / l, p[2] / l];
  };
  const shoulder = (sd: number): V3 => rest[sd < 0 ? "armF1" : "armB1"].from;
  const l1 = len(sub(rest.armF1.to, rest.armF1.from)), l2 = len(sub(rest.armF2.to, rest.armF2.from)), reach = l1 + l2;
  /** The hand `k` of the arm's reach from the shoulder along `dir` (body space, unnormalised). */
  const along = (sd: number, dir: V3, k = 0.95): V3 => add(shoulder(sd), unit(dir).map((v) => v * k * reach) as V3);
  // The head as drawn at rest (its keep-outs: the head's rotation is none) and how far a point is out
  // of its outline in the picture at a view (`yaw`): from the front whatever its depth (an arm level
  // with the head shows beside it or crosses it), else only where it is in front of the head's middle
  // there (behind it, the head hides it).
  const heads = keepOut.map((k) => ({ c: add(rest[k.bone].from, k.at), r: k.radii }));
  const outline = (p: V3, yaw: number, frontOnly: boolean) => {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    let q = Infinity;
    for (const h of heads) {
      const A = (h.r[0] * cy) ** 2 + (h.r[2] * sy) ** 2, C = h.r[1] ** 2;
      const x = p[0] - h.c[0], z = p[2] - h.c[2], dx = x * cy + z * sy, dy = p[1] - h.c[1];
      // (The middle of the head along the line of sight there: the diameter conjugate to it.)
      if (frontOnly && -x * sy + z * cy <= (sy * cy * (h.r[2] ** 2 - h.r[0] ** 2) * dx) / A) continue;
      q = Math.min(q, Math.hypot(dx / Math.sqrt(A), dy / Math.sqrt(C)));
    }
    return q;
  };
  // An arm raised beside the head — fists up in a cheer, a wave, arms thrown up in a jump — as a
  // cartoonist draws it for this anatomy: up and out, opened out from the vertical by the least angle
  // (`min`° at least) at which the whole arm (the visible upper arm, the elbow, the forearm, the hand)
  // is clear of the head as drawn — in 3D by a margin, and in the picture from the angles that face
  // the camera or turn away from it (`BESIDE_VIEWS`): from the front and the back whatever its depth
  // (level with the head, it shows beside it or crosses it), from a three-quarter view where it is in
  // front of the head. A small head on long arms raises them nearly straight up, a big head (big hair)
  // on short arms out wide by its sides — opened out, never folded back over the skull. (Seen from
  // nearer a side the near arm points at the camera, over a big head whatever its angle: there the
  // engine's picture-space face clearance opens it out further — the clips are `clear`.) The hand is
  // `k` of the arm's reach from the shoulder, leaning `fwd` forward (back when negative), the elbow
  // bent towards `pole`; the far arm mirrors the near one (a symmetric V). `a` is the angle found.
  const besides = new Map<string, { at: V3; a: number }>();
  // (The places it makes: the arm travels to and from them round its own side — see the in-betweens.)
  const raised = new WeakSet<V3>();
  const beside = (sd: number, o: { k: number; fwd?: number; min?: number; pole: (sd: number, at?: V3) => V3 }): { at: V3; a: number } => {
    const key = JSON.stringify([o.k, o.fwd ?? 0, o.min ?? 0, o.pole(-1)]);
    let F = besides.get(key);
    if (!F) {
      const S = shoulder(-1), f = o.fwd ?? 0;
      const target = (a: number) => along(-1, [-Math.sin(deg(a)), -Math.cos(deg(a)), f], o.k);
      // How clear the arm is (≥ 1: clear by every margin).
      const clearAt = (a: number) => {
        // The elbow where a two-bone reach puts it (bent towards the pole).
        const T = target(a), d = sub(T, S), dl = len(d), dh = unit(d), pl = o.pole(-1, T), pd = pl[0] * dh[0] + pl[1] * dh[1] + pl[2] * dh[2];
        const ph = unit([pl[0] - dh[0] * pd, pl[1] - dh[1] * pd, pl[2] - dh[2] * pd]);
        const c = Math.min(1, Math.max(-1, (l1 * l1 + dl * dl - l2 * l2) / (2 * l1 * dl))), sn = Math.sqrt(1 - c * c);
        const E = add(S, [l1 * (c * dh[0] + sn * ph[0]), l1 * (c * dh[1] + sn * ph[1]), l1 * (c * dh[2] + sn * ph[2])]);
        let q = Infinity;
        for (const p of [...[0.5, 0.625, 0.75, 0.875, 1].map((x) => lerp3(S, E, x)), ...[0.25, 0.5, 0.75, 1].map((x) => lerp3(E, T, x))]) {
          q = Math.min(q, clearance(rest, p) / 1.12);
          for (const y of BESIDE_VIEWS) {
            const level = Math.abs(Math.sin(y)) < 1e-6;
            q = Math.min(q, outline(p, y, !level) / (level ? 1.08 : 1.05));
          }
        }
        return q;
      };
      // (Out to level at most: the clearest angle there should none clear the head.)
      let best = { a: o.min ?? 0, q: -Infinity };
      for (let a = o.min ?? 0; a <= 95; a += 1) {
        const q = clearAt(a);
        if (q > best.q) best = { a, q };
        if (q >= 1) break;
      }
      F = { at: target(best.a), a: best.a };
      besides.set(key, F);
    }
    const at: V3 = sd < 0 ? [...F.at] : [-F.at[0], F.at[1], F.at[2]];
    raised.add(at);
    return { at, a: F.a };
  };
  // The raising gestures' places. (A raised arm's elbow bends out and down a little, a lowered one's
  // down and back by the side — in between, as high as the hand is; a waving one's sticks out to the
  // side, under the hand.)
  const raisedPole = (sd: number, at?: V3): V3 => {
    const h = at ? Math.min(1, Math.max(0, (sh - at[1]) / (reach * 0.4))) : 1;
    return [sd * (0.3 + 0.7 * h), 1 - 0.4 * h, -0.5 + 0.1 * h];
  };
  const wavePole = (sd: number): V3 => [sd, 0.9, 0];
  // Pointing up: ahead and up, or beside the head when, from a three-quarter view, that is over a big face.
  const ahead = along(-1, [-0.3, -0.5, 0.8], 0.97);
  const pointed = outline(ahead, deg(36), true) > 1.05 ? ahead : beside(-1, { k: 0.74, fwd: 0.1, pole: wavePole }).at;
  const cheerLo = (sd: number) => beside(sd, { k: 0.88, fwd: -0.12, pole: raisedPole }).at;
  // (The pump: the same arm, straighter — as wide, or wider should the straight arm need it.)
  const cheerHi = (sd: number) => beside(sd, { k: 0.98, fwd: -0.12, min: beside(-1, { k: 0.88, fwd: -0.12, pole: raisedPole }).a, pole: raisedPole }).at;
  // A wave: the upper arm out to the side, a little above level and forward, the forearm up from the
  // elbow and swinging about it like a wiper — in towards the head by the most that keeps the forearm
  // and the hand clear of the head as drawn (`WAVE_IN`° at most), then `WAVE_SWING`° out from there.
  const waveElbow = (sd: number): V3 => add(shoulder(sd), unit([sd, -0.3, 0.12]).map((v) => v * l1) as V3);
  const waveHand = (sd: number, a: number): V3 => add(waveElbow(sd), unit([sd * Math.sin(deg(a)), -Math.cos(deg(a)), 0.15]).map((v) => v * l2 * 0.98) as V3);
  let waveA: number | undefined;
  const waveAngle = () => {
    if (waveA !== undefined) return waveA;
    const E = waveElbow(-1);
    const clearAt = (a: number) => {
      let q = Infinity;
      for (const p of [0.4, 0.6, 0.8, 1].map((x) => lerp3(E, waveHand(-1, a), x))) {
        q = Math.min(q, clearance(rest, p) / 1.12);
        // (In the picture from the front and the back only: from three-quarters a waving hand may pass
        // in front of the hair — the engine's face clearance keeps it off the face there.)
        for (const y of [VIEWS.front, VIEWS.back]) q = Math.min(q, outline(p, y, false) / 1.08);
      }
      return q;
    };
    let best = { a: -WAVE_IN, q: -Infinity };
    for (let a = -WAVE_IN; a <= 50; a += 2) {
      const q = clearAt(a);
      if (q > best.q) best = { a, q };
      if (q >= 1) break;
    }
    return (waveA = best.a);
  };
  const waveKey = (sd: number, out: boolean): V3 => {
    const at = waveHand(sd, waveAngle() + (out ? WAVE_SWING : 0));
    raised.add(at);
    return at;
  };
  const waveIn = (sd: number) => waveKey(sd, false);
  const waveOut = (sd: number) => waveKey(sd, true);
  const thrownUp = (sd: number) => beside(sd, { k: 0.95, fwd: -0.1, pole: raisedPole }).at;
  const flail = (sd: number) => beside(sd, { k: 0.95, fwd: -0.05, pole: raisedPole }).at;
  const danceUp = (sd: number) => beside(sd, { k: 0.88, fwd: -0.05, pole: raisedPole }).at;
  /** The hands swung back behind the hips (a jump's wind-up). */
  const swungBack = (sd: number) => along(sd, [sd * 0.25, 0.85, -0.5]);
  /** Both hands together in front (holding something), `lift` of the way from hanging to level (0: down, 1: straight ahead), the elbows bent (`k` of the reach). */
  const together = (sd: number, lift: number, k = 0.78) => along(sd, [-sd * 0.12, Math.cos(lift * Math.PI / 2), Math.sin(lift * Math.PI / 2)], k);
  /** The arm out to the side, low and a little forward (for balance: a landing, a windmill's low point). */
  const outLow = (sd: number) => along(sd, [sd * 0.75, 0.55, 0.35], 0.92);
  /** The arm flung out to the side, `down` below level (0: level, 1: straight down), a little back (a dodge's balance). */
  const outWide = (sd: number, down: number) => along(sd, [sd * Math.cos(down * Math.PI / 2), Math.sin(down * Math.PI / 2), -0.15], 0.95);
  /** The arms flung up from together in front (a toss's release): apart, up beside the head and a little forward. */
  const flungUp = (sd: number) => beside(sd, { k: 0.97, fwd: 0.1, pole: raisedPole }).at;
  /** Wings: the arms out to the sides, down and up. */
  const wingDown = (sd: number) => along(sd, [sd * 0.65, 0.72, 0.15], 0.93);
  const wingUp = (sd: number) => along(sd, [sd * 0.92, -0.38, 0.1], 0.93);
  // `head`: the targets are on the head (they move with its nod); `touch`: the hand rests on it.
  // `torso`: the targets are on the torso (they lean with it: a body leaning over an edge).
  // `wrist`: how far the near hand bends at the wrist (degrees), `shape`: its drawing (a hand variant).
  // `nod`: the head bent forward (degrees) all through the clip — looking down at a phone in the hands;
  // `down`: the eyes lowered too (the pupils down, the lids half closed: reading a screen from any view).
  // Raised arms go up beside the head (`beside`), never across it. `clear`: a new clip whose hands
  // never go to the face is marked `clear` (the engine keeps its arms off the face in the picture, for
  // any anatomy and from any angle; the shared clips are marked where they are made, `characterClips`).
  // (Short arms hold it higher and closer: a box wider than the body is still held at both ends.)
  const carryY = sh + Math.min(T * 0.78, reach * 0.5), carryZ = Math.max(Math.min(T * 0.55, reach * 0.42), (o.front?.(carryY) ?? -Infinity) + (o.wrist ?? 0) * 1.5);
  const G: Record<string, { F?: Key[]; B?: Key[]; pole?: (side: number, at?: V3) => V3; body?: [number, number][]; hips?: [number, number][]; duration?: number; head?: boolean; torso?: boolean; touch?: boolean; nod?: number; down?: boolean; clear?: boolean; wrist?: number; shape?: string }> = {
    // Using a phone (ergonomics studies: held in front of the lower chest, near the middle, about a
    // forearm's length from the eyes, the elbow down by the side, the head bent towards it). One hand,
    // its thumb scrolling (the commonest grip); `textingTwo`: both thumbs typing.
    texting: { duration: 2.4, nod: 24, down: true, F: [[0, [-sx * 0.05, sh + T * 0.48, T * 0.6]], [0.5, [-sx * 0.05, sh + T * 0.48 - 2, T * 0.61]], [1, [-sx * 0.05, sh + T * 0.48, T * 0.6]]], pole: (sd) => [sd * 0.5, 1, -0.5] },
    // Carrying a box in both hands in front of the belly, the hands on its sides, the elbows bent.
    // Reference: a baker or a waiter carrying a tray (a mover a box) at belly height, from life
    // drawing — from the front both hands at the ends, the fingers round the sides or under the rim;
    // from a three-quarter view the near hand's fist on the near end and the far hand behind the
    // prop at the far end, only its knuckles showing past or under it; from the side the far hand
    // hidden. Handedness, facing right (the camera on the character's left): `hand` (F) is the left
    // hand, palm in against the near side, its thumb on the far side of the grip (hidden); `handB`
    // is the right hand, palm in against the far side, seen from its back through the prop. The
    // engine puts each hand on its point of the prop and draws the far one behind it (`carryHold`).
    // (In front of a belly: the wrists a forearm's thickness and a half past its front — seen from the
    // side, the hands and what they hold show in front of it, not inside its outline.)
    carry: { duration: 1.6, clear: true, F: hold([-sx * 0.75, carryY, carryZ]), B: hold([sx * 0.75, carryY, carryZ]), pole: (sd) => [sd, 1, -0.3] },
    textingTwo: { duration: 1.2, nod: 24, down: true, F: [[0, [-sx * 0.2, sh + T * 0.48, T * 0.55]], [0.5, [-sx * 0.2, sh + T * 0.48 - 2, T * 0.56]], [1, [-sx * 0.2, sh + T * 0.48, T * 0.55]]], B: [[0, [sx * 0.2, sh + T * 0.48, T * 0.55]], [0.5, [sx * 0.2, sh + T * 0.48 - 2, T * 0.56]], [1, [sx * 0.2, sh + T * 0.48, T * 0.55]]], pole: (sd) => [sd * 0.6, 1, -0.4] },
    // Holding a game controller in both hands, thumbs busy (in front of the belly, elbows in).
    gamepad: { duration: 1, clear: true, F: [[0, [-sx * 0.12, sh + T * 0.55, T * 0.5]], [0.5, [-sx * 0.12, sh + T * 0.55 - 3, T * 0.52]], [1, [-sx * 0.12, sh + T * 0.55, T * 0.5]]], B: [[0, [sx * 0.12, sh + T * 0.55, T * 0.5]], [0.5, [sx * 0.12, sh + T * 0.56, T * 0.48]], [1, [sx * 0.12, sh + T * 0.55, T * 0.5]]], pole: (sd) => [sd * 0.7, 1, -0.3] },
    // Leaning over a pool table: the near hand far forward (the bridge), the far one back by the hip
    // pushing the cue (strokes).
    cue: { duration: 1.6, clear: true, body: [[0, 28], [1, 28]], F: hold([-sx * 0.25, sh + T * 0.75, arm * 0.95]), B: [[0, [sx * 0.55, sh + T * 0.9, -T * 0.05]], [0.45, [sx * 0.45, sh + T * 0.85, T * 0.3]], [0.6, [sx * 0.45, sh + T * 0.85, T * 0.3]], [1, [sx * 0.55, sh + T * 0.9, -T * 0.05]]], pole: (sd) => [sd * 0.6, 0.6, -0.6] },
    // Dancing: hips swaying with a bounce, the hands up in front swinging in turn.
    groove: { duration: 0.9, clear: true, body: [[0, -6], [0.5, 6], [1, -6]], hips: [[0, 0], [0.25, 6], [0.5, 0], [0.75, 6], [1, 0]], F: [[0, [-sx * 0.9, sh + T * 0.35, T * 0.45]], [0.5, [-sx * 0.7, sh + T * 0.05, T * 0.5]], [1, [-sx * 0.9, sh + T * 0.35, T * 0.45]]], B: [[0, [sx * 0.7, sh + T * 0.05, T * 0.5]], [0.5, [sx * 0.9, sh + T * 0.35, T * 0.45]], [1, [sx * 0.7, sh + T * 0.05, T * 0.5]]], pole: (sd) => [sd, 0.8, -0.3] },
    // (On the phone: the closed hand goes on up from the forearm, along the jaw to the ear, the elbow
    // hanging in front of its shoulder.)
    phone: { head: true, wrist: -20, shape: "grip", F: hold(earHold), pole: (sd) => [sd * 0.5, 1, 0.6] },
    smoke: { head: true, F: [[0, null], [0.3, add(mouth, [0, u * 0.1, u * 0.35])], [0.55, add(mouth, [0, u * 0.1, u * 0.35])], [0.85, [-sx * 1.1, sh + T * 0.45, T * 0.35]], [1, null]], pole: (sd) => [sd * 0.5, 1, 0.2] },
    drink: { head: true, F: visit(add(mouth, [0, u * 0.3, u * 0.4]), 0.25, 0.75), pole: (sd) => [sd * 0.5, 1, 0.2] },
    think: { head: true, touch: true, F: hold(add(mouth, [0, u * 0.35 + bigHand, u * 0.2])), pole: (sd) => [sd * 0.4, 1, 0.3] },
    facepalm: { head: true, touch: true, F: visit(add(eye, [0, 0, u * 0.25])), pole: (sd) => [sd * 0.5, 1, 0.2] },
    cry: { head: true, touch: true, F: [[0, add(eye, [-u * 0.25, 0, u * 0.3])], [0.5, add(eye, [-u * 0.25, u * 0.06, u * 0.3])], [1, add(eye, [-u * 0.25, 0, u * 0.3])]], B: [[0, add(eye, [u * 0.25, 0, u * 0.3])], [0.5, add(eye, [u * 0.25, u * 0.06, u * 0.3])], [1, add(eye, [u * 0.25, 0, u * 0.3])]], pole: (sd) => [sd * 0.6, 1, 0.2] },
    // Waving hello: the elbow out to the side at shoulder height, the forearm up, the hand above and
    // beside the head (never in front of the face) swinging out and back twice a cycle.
    wave: { F: [[0, waveIn(-1)], [0.25, waveOut(-1)], [0.5, waveIn(-1)], [0.75, waveOut(-1)], [1, waveIn(-1)]], pole: wavePole },
    // Scared: both hands up in front of the chest, palms out, below the chin.
    scared: { F: hold([-(sx + u * 0.35), sh + T * 0.12, T * 0.55]), B: hold([sx + u * 0.35, sh + T * 0.12, T * 0.55]), pole: (sd) => [sd * 0.8, 1, -0.2] },
    clap: { F: [[0, add(chest, [-sx * 0.2, 0, T * 0.15])], [0.5, add(chest, [sx * 0.25 - 4, 0, T * 0.2])], [1, add(chest, [-sx * 0.2, 0, T * 0.15])]], B: [[0, [sx * 0.45, chest[1], chest[2] + T * 0.15]], [0.5, [sx * 0.25 + 4, chest[1], chest[2] + T * 0.2]], [1, [sx * 0.45, chest[1], chest[2] + T * 0.15]]], pole: (sd) => [sd * 0.6, 1, -0.2] },
    // Cheering: both fists up in a V beside the head, pumped (the elbows straighten on the beat).
    cheer: { F: [[0, cheerLo(-1)], [0.5, cheerHi(-1)], [1, cheerLo(-1)]], B: [[0, cheerLo(1)], [0.5, cheerHi(1)], [1, cheerLo(1)]], pole: raisedPole },
    // Pointing up and ahead (at a traffic light across the road): the near arm straight, 30° above level
    // and a little out (ahead of the face from a side, beside it from the front).
    pointUp: { F: hold(pointed), pole: raisedPole },
    // Jumping: the arms swing back as the knees bend, are thrown up beside the head on take-off (out
    // and up round the sides), come down out to the sides for the landing (balance).
    jump: { F: [[0, null], [0.2, swungBack(-1)], [0.4, thrownUp(-1)], [0.8, outLow(-1)], [1, null]], B: [[0, null], [0.2, swungBack(1)], [0.41, thrownUp(1)], [0.81, outLow(1)], [1, null]], pole: raisedPole },
    // Throwing something up with both hands: together low in front, a dip, flung up — the hands parting
    // round the sides to up beside the head (never up across the face) — and back down together.
    toss: { F: [[0, together(-1, 0.55)], [0.22, together(-1, 0.4)], [0.44, flungUp(-1)], [1, together(-1, 0.5)]], B: [[0, together(1, 0.55)], [0.22, together(1, 0.4)], [0.44, flungUp(1)], [1, together(1, 0.5)]], pole: raisedPole },
    // Teetering at an edge, leaning out over it: the arms windmill round the sides — up beside the
    // head, out and down, up again.
    teeter: { torso: true, F: [[0, null], [0.14, flail(-1)], [0.32, outLow(-1)], [0.5, flail(-1)], [0.68, outLow(-1)], [1, null]], B: [[0, null], [0.14, flail(1)], [0.32, outLow(1)], [0.5, flail(1)], [0.68, outLow(1)], [1, null]], pole: raisedPole },
    // Dodging back (`dodge`, its lean and bent knees from `humanClips`): the arms flung out wide to the
    // sides for balance, below the shoulders and a little back, drifting out further while the body is
    // held back (on the torso: they lean with it), then in again as it rises. (Never up: seen from the
    // front a body bent back draws its head down between the shoulders, and a raised arm crosses it.)
    dodge: { torso: true, F: [[0, null], [0.16, outWide(-1, 0.8)], [0.44, outWide(-1, 0.72)], [0.72, outWide(-1, 0.76)], [1, null]], B: [[0, null], [0.16, outWide(1, 0.8)], [0.44, outWide(1, 0.72)], [0.72, outWide(1, 0.76)], [1, null]], pole: (sd) => [sd * 0.3, 1, -0.4] },
    // Flapping like wings:the arms out to the sides, down and up (never above the head).
    flap: { F: [[0, wingDown(-1)], [0.5, wingUp(-1)], [1, wingDown(-1)]], B: [[0, wingDown(1)], [0.5, wingUp(1)], [1, wingDown(1)]], pole: (sd) => [sd * 0.3, 1, -0.5] },
    // Dancing: one arm up beside the head while the other is down and out to its side, in turn.
    dance: { torso: true, F: [[0, danceUp(-1)], [0.5, outLow(-1)], [1, danceUp(-1)]], B: [[0, outLow(1)], [0.5, danceUp(1)], [1, outLow(1)]], pole: raisedPole },
    // A fighting stance: the lead fist out in front at shoulder height, the rear one by the chest —
    // both under the chin (the face shows; a guard covering it reads as hiding).
    stance: { torso: true, F: hold([-sx * 0.55, sh + T * 0.1, arm * 0.62]), B: hold([sx * 0.2, sh + T * 0.22, T * 0.62]), pole: (sd) => [sd * 0.6, 1, -0.2] },
    // The palms out to the sides at the height of the ribs, the elbows in by the body.
    shrug: { torso: true, F: visit([-(sx + arm * 0.5), sh + T * 0.42, T * 0.3], 0.32, 0.72), B: visit([sx + arm * 0.5, sh + T * 0.42, T * 0.3], 0.34, 0.72), pole: (sd) => [sd * 0.25, 1, -0.2] },
    // Across the body towards what is ahead, the arm straight and clear of the outline: straight ahead
    // it would point at the camera from the front (a fist over the chest).
    point: { F: hold(along(-1, [0.72, -0.02, 0.66], 0.97)), pole: (sd) => [sd * 0.3, 1, -0.2] },
    present: { F: hold([-(sx + arm * 0.5), sh + T * 0.3, arm * 0.6]), pole: (sd) => [sd * 0.3, 1, -0.3] },
    talk: { F: [[0, add(chest, [-sx * 0.3, T * 0.15, T * 0.1])], [0.5, add(chest, [-sx * 0.6, T * 0.05, T * 0.18])], [1, add(chest, [-sx * 0.3, T * 0.15, T * 0.1])]], pole: (sd) => [sd * 0.5, 1, -0.4] },
    sing: { F: [[0, [-sx * 0.9, sh + T * 0.25, T * 0.5]], [0.5, [-sx * 1.2, sh + T * 0.1, T * 0.6]], [1, [-sx * 0.9, sh + T * 0.25, T * 0.5]]], pole: (sd) => [sd * 0.5, 1, -0.4] },
    read: { F: hold([-sx * 0.35, sh + T * 0.4, T * 0.55]), B: hold([sx * 0.35, sh + T * 0.4, T * 0.55]), pole: (sd) => [sd * 0.5, 1, -0.3] },
    laugh: { F: hold([-W * 0.5, hip - T * 0.3, D + T * 0.1]), B: hold([W * 0.5, hip - T * 0.3, D + T * 0.1]), pole: (sd) => [sd * 0.6, 1, -0.4] },
  };


  for (const [name, g] of Object.entries(G)) {
    // (New gestures are made here; the others take their arm tracks from here.)
    const made = !doc.clips?.[name];
    const clip = doc.clips?.[name] ?? (g.duration ? (doc.clips[name] = { duration: g.duration, loop: true, ...(g.clear ? { clear: true } : {}), tracks: {} }) : undefined);
    if (!clip) continue;
    if (g.body) clip.tracks["bones.body.rotation"] = g.body.map(([f, v]) => [r(f * clip.duration), v, "sineInOut"]);
    if (g.hips) clip.tracks["bones.hips.y"] = g.hips.map(([f, v]) => [r(f * clip.duration), v, "sineInOut"]);
    // (A new gesture's body: the others had theirs from `act` already.)
    if (made && o.leg) Object.assign(clip.tracks, actingTracks(name, clip.duration, { leg: o.leg }, o.acting));
    if (g.wrist !== undefined) clip.tracks["bones.handF.rotation"] = [[0, g.wrist], [r(clip.duration), g.wrist]];
    if (g.shape && hands.includes(g.shape)) clip.tracks["parts.handF.variant"] = [[0, g.shape], [r(clip.duration), g.shape]];
    if (g.nod) clip.tracks["bones.head.rotation"] = [[0, g.nod], [r(clip.duration), g.nod]];
    if (g.down) {
      clip.tracks["bones.pupils.y"] = [[0, r(o.lookDown ?? u * 0.07)], [r(clip.duration), r(o.lookDown ?? u * 0.07)]];
      // (The chin tucked: the head lower on the neck reads as looking down from the front too.)
      clip.tracks["bones.head.y"] = [[0, r(u * 0.14)], [r(clip.duration), r(u * 0.14)]];
      clip.tracks["parts.eyes.variant"] = [[0, "half"]];
    }
    const tracks: Record<string, unknown> = Object.fromEntries(Object.entries(clip.tracks as Record<string, unknown>).filter(([k]) => !/^bones\.arm[FB][12]\.(?!y$)/.test(k)));
    // The clip's pose of the body and head at a fraction of it (its own tracks: a lean, a nod).
    const own = Object.entries(tracks).flatMap(([k, keys]) => {
      const m = /^bones\.([^.]+)\.(rotation|turn|spread)$/.exec(k);
      return m && doc.rig3d.bones[m[1]] ? [{ bone: m[1], ch: m[2] as "rotation", track: normalizeTrack(keys as never, clip.loop ? { loop: { duration: clip.duration } } : {}) }] : [];
    });
    const poseAt = (f: number) => {
      const v: Record<string, Record<string, number>> = {};
      for (const { bone, ch, track } of own) {
        const x = sampleTrack(track, f * clip.duration);
        if (typeof x === "number") (v[bone] ??= {})[ch] = x;
      }
      return v;
    };
    const min = g.touch ? 1 : 1.03;
    for (const side of ["F", "B"] as const) {
      const keys = g[side];
      if (!keys) continue;
      const sd = side === "F" ? -1 : 1;
      // The elbow's way for a hand place (a gesture's own, which may change with how high the hand is).
      const poleAt = (p: V3): V3 => g.pole?.(sd, p) ?? [sd * 0.5, 1, -0.3];
      const upper = `arm${side}1`, lower = `arm${side}2`;
      const reach = len(sub(doc.rig3d.bones[upper].to, doc.rig3d.bones[upper].from)) + len(sub(doc.rig3d.bones[lower].to, doc.rig3d.bones[lower].from));
      const restHand = (doc.rig3d.bones[lower].to as V3);
      const ch: Record<string, [number, number, string?][]> = {};
      const last: Record<string, number> = {};
      const put = (f: number, v: Record<string, Record<string, number>>, ease = "linear") => {
        for (const [b, vals] of Object.entries(v)) for (const [k, x0] of Object.entries(vals)) {
          const key = `bones.${b}.${k}`;
          // The short way round from the previous key.
          const x = last[key] === undefined ? x0 : x0 + 360 * Math.round((last[key] - x0) / 360);
          last[key] = x;
          (ch[key] ??= []).push([r(f * clip.duration), r(x), ease]);
        }
      };
      // (Each key turned the least from the one before, the first from the arm at rest.)
      const zero = { [upper]: { rotation: 0, spread: 0, turn: 0 }, [lower]: { rotation: 0, turn: 0, spread: 0 } };
      let guess: Record<string, Record<string, number>> = zero;
      const solveIn = (p: V3, values: Record<string, Record<string, number>>, pl: V3, near?: Record<string, Record<string, number>>) => reach3d(doc as never, upper, lower, p, values, pl, near) as Record<string, Record<string, number>>;
      // The elbow's other ways (out to the side: up by a big head, the forearm stands beside it).
      const others: V3[] = [[sd, 0.5, 0], [sd, 0.15, -0.1], [sd * 0.7, 1, 0.4]];
      // Where the hand goes for a target in a pose, and the elbow's way: out of the head, the whole
      // arm clear of it — the target itself, else the nearest clear place (the reach turned out to
      // the arm's side, up or down, shorter).
      const place = (p: V3, values: Record<string, Record<string, number>>): { at: V3; pole: V3 } => {
        const pose = rig3dPose(doc as never, values);
        const t0 = pushOut(pose, p, min), pole = poleAt(t0), poles = [pole, ...others];
        if (!keepOut.length) return { at: t0, pole };
        const clear = (t: V3, pl: V3) => {
          const arm3 = rig3dPose(doc as never, { ...values, ...solveIn(t, values, pl) })[lower];
          const mid = lerp3(arm3.from, arm3.to, 0.5);
          return len(sub(arm3.to, t)) < 2 && clearance(pose, arm3.to) >= min - 1e-3 && clearance(pose, mid) >= min && clearance(pose, arm3.from) >= min;
        };
        const S = pose[upper].from, d0 = sub(t0, S), l0 = len(d0) || 1;
        const dir: V3 = [d0[0] / l0, d0[1] / l0, d0[2] / l0], rho = Math.min(l0, reach * 0.96);
        const tries: { c: V3; e: number }[] = [{ c: t0, e: 0 }];
        for (const k of [0.15, 0.3, 0.5, 0.75, 1, 1.5, 2.5])
          for (const j of [0, -0.25, 0.25, -0.5])
            for (const s of [1, 0.85, 0.7]) {
              const d = add(dir, [sd * k, j, 0]), dl = len(d);
              const c = pushOut(pose, add(S, [(d[0] / dl) * rho * s, (d[1] / dl) * rho * s, (d[2] / dl) * rho * s]), min);
              if (len(sub(c, S)) <= reach * 0.98) tries.push({ c, e: len(sub(c, t0)) });
            }
        tries.sort((x, y) => x.e - y.e);
        for (const { c } of tries) for (const pl of poles) if (clear(c, pl)) return { at: c, pole: pl };
        return { at: t0, pole };
      };
      const placed = keys.map(([f, p]) => {
        if (!p) return null;
        const values = poseAt(f);
        const pose = rig3dPose(doc as never, values);
        return place(g.head ? onHead(pose, p) : g.torso ? onBody(pose, p) : p, values);
      });
      // The hand travels between the keys along an arc in front of the body (the arm swings round
      // the front, never through the chest or the head) — to or from a hand raised beside the head,
      // round the arm's own side (up and down beside the head: from a side the arm comes up past the
      // shoulder, under the head, never sweeping up across the face) — every in-between placed and
      // solved again.
      keys.forEach(([f, p], i) => {
        if (i > 0) {
          const [f0, p0] = keys[i - 1];
          const a = placed[i - 1]?.at ?? restHand, b = placed[i]?.at ?? restHand;
          const dist = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
          const round = (!!p0 && raised.has(p0)) || (!!p && raised.has(p));
          if (dist > 8) for (const k of [0.25, 0.5, 0.75]) {
            const bulge = Math.sin(k * Math.PI) * dist * 0.25, fk = f0 + (f - f0) * k, values = poseAt(fk);
            // (Round the side, the arm swings about the shoulder as far out as the keys hold it — its
            // direction turning out past the side, its reach between theirs — not bent in on a chord.)
            const S = shoulder(sd), da = sub(a, S), db = sub(b, S), w = Math.sin(k * Math.PI) * 0.6;
            const d = unit(add(lerp3(unit(da), unit(db), k), [sd * w, 0, w * 0.15]));
            const at: V3 = round ? add(S, d.map((v) => v * (len(da) + (len(db) - len(da)) * k)) as V3) : [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k + bulge];
            const q = place(at, values);
            put(fk, (guess = solveIn(q.at, values, q.pole, guess)));
          }
        }
        const q = placed[i];
        put(f, q ? (guess = solveIn(q.at, poseAt(f), q.pole, guess)) : (guess = zero), "sineInOut");
      });
      Object.assign(tracks, ch);
    }
    doc.clips[name] = { ...clip, tracks };
  }
}
