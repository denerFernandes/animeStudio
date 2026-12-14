/**
 * `check()`: direct() plus document validation, continuity and motion checks.
 */
import { checkScene, validateScene, validateSequence, layoutShots, compileScene, screenPoint, multiply as multiplyMat, viewMatrix, cameraAt, actorPlacement, apply, actorPose, anchorPosition, type Rig3dValues, propPlacement } from "@anime-studio/core";
import type { Staging, Line, Kit, Issue, Directed, Block } from "../types";
import { direct, blocks0 } from "./episode";
import { pictureIssues } from "./pictures";
import { speakerId, STAGED } from "./shared";
import { Timeline } from "./timeline";

/** direct() + document validation + continuity checks. */
/**
 * `strict`: the motion checks sample every frame instead of every tenth of a second (slower; run it
 * before a render).
 */
export interface CheckOptions { strict?: boolean }

export function check(staging: Staging, lines: Line[], kit: Kit, opts: CheckOptions = {}): Issue[] {
  let out: Directed;
  try {
    out = direct(staging, lines, kit);
  } catch (e) {
    return [{ severity: "error", where: "staging", message: (e as Error).message }];
  }
  const issues = [...out.issues];
  const assets = { characters: kit.characters };
  for (const [id, doc] of Object.entries(out.scenes)) {
    const v = validateScene(doc, assets as never);
    for (const i of v.issues) issues.push({ severity: i.severity === "warning" ? "warning" : "error", where: `scene ${id} ${i.path}`, message: i.message });
  }
  const sv = validateSequence(out.sequence);
  for (const i of sv.issues) issues.push({ severity: "error", where: `sequence ${i.path}`, message: i.message });
  // Shots that read as a blink, and white flashes too close together.
  {
    let t = 0, lastFlash = -Infinity;
    for (const sh of out.sequence.shots as { scene: string; duration?: number; speed?: number; transition?: { type: string; color?: string } }[]) {
      const d = sh.duration ?? 0;
      if (d < 0.4 && (sh.speed ?? 1) === 1) issues.push({ severity: "error", where: `sequence at ${t.toFixed(2)} s`, message: `a shot of "${sh.scene}" lasts ${d.toFixed(2)} s: it reads as a blink` });
      const white = sh.transition && (sh.transition.type === "flash" || ((sh.transition.color ?? "").toLowerCase() === "#ffffff"));
      if (white) {
        if (t - lastFlash < 2) issues.push({ severity: "error", where: `sequence at ${t.toFixed(2)} s`, message: `a white flash ${(t - lastFlash).toFixed(2)} s after another: the screen blinks` });
        lastFlash = t;
      }
      t += d;
    }
  }
  const time = new Timeline(lines);
  // The picture on the beat: every live shot's scene is laid out so that its time 0 falls on the
  // block's start (a transition that overlaps shots never pulls what follows early: the mouths
  // would move before the voices). Replays and rewinds are shown out of their time on purpose.
  for (const sh of layoutShots(out.sequence, (id) => out.scenes[id].duration)) {
    const block = staging.blocks.find((b) => b.id === sh.sceneId);
    const src = out.sequence.shots[sh.index] as { muteSpeech?: boolean; speed?: number };
    if (!block || src.muteSpeech || (src.speed ?? 1) !== 1) continue;
    const drift = sh.start - sh.from - blocks0(staging, time, block);
    if (Math.abs(drift) > 0.02) issues.push({ severity: "error", where: `sequence at ${sh.start.toFixed(2)} s`, message: `the shot of "${block.id}" runs ${Math.abs(drift).toFixed(2)} s ${drift < 0 ? "early" : "late"} against the dialogue (its scene's time 0 should fall on the block's start)` });
  }
  // Every speaking cast member is in the block where they speak.
  for (const l of lines) {
    const id = speakerId(kit, l.speaker);
    if (!id) continue;
    const block = staging.blocks.find((b) => !b.insert && l.i >= b.from && l.i < b.to);
    const replayed = staging.cuts?.some((c) => time.at(c) <= l.s && (c.until ? time.at(c.until) : time.at({ line: c.line, end: true })) >= l.e);
    if (block && !replayed && !block.cast.some((c) => c.id === id)) issues.push({ severity: "error", where: `line ${l.i}`, message: `${l.speaker} speaks but is not in block "${block.id}"` });
  }
  // Whoever speaks must be in the frame (camera rigs are evaluated, not guessed).
  const W = kit.width ?? 1920, H = kit.height ?? 1080;
  const compiled = new Map<string, ReturnType<typeof compileScene>>();
  for (const l of lines) {
    const id = speakerId(kit, l.speaker);
    const block = staging.blocks.find((b) => !b.insert && l.i >= b.from && l.i < b.to);
    if (!id || !block || !block.cast.some((c) => c.id === id) || !out.scenes[block.id]) continue;
    const replayed = staging.cuts?.some((c) => time.at(c) <= l.s && (c.until ? time.at(c.until) : time.at({ line: c.line, end: true })) >= l.e);
    if (replayed) continue;
    try {
      if (!compiled.has(block.id)) compiled.set(block.id, compileScene(out.scenes[block.id], assets as never));
      const sc = compiled.get(block.id)!;
      const t0 = blocks0(staging, time, block);
      const [x, y] = screenPoint(sc, id, Math.max(0, (l.s + l.e) / 2 - t0));
      if (x < W * 0.06 || x > W * 0.94 || y < H * 0.03 || y > H)
        issues.push({ severity: "error", where: `line ${l.i}`, message: `${l.speaker} speaks out of the frame or at its edge (head at x ${Math.round(x)}, y ${Math.round(y)}): change the camera so the speaker is in shot` });
    } catch {
      // validation already reports scenes that do not compile
    }
  }
  // What the pictures show: characters past the edge of the set, faces covered by something.
  for (const block of staging.blocks) {
    const doc = out.scenes[block.id];
    if (!doc) continue;
    try {
      if (!compiled.has(block.id)) compiled.set(block.id, compileScene(doc, assets as never));
      issues.push(...pictureIssues(compiled.get(block.id)!, block, kit, time, blocks0(staging, time, block)));
      issues.push(...motionIssues(compiled.get(block.id)!, block, kit, time, blocks0(staging, time, block), opts.strict ? 1 / (kit.fps ?? 30) : 0.1));
      issues.push(...engineChecks(compiled.get(block.id)!, block, opts));
    } catch {
      // validation already reports scenes that do not compile
    }
  }
  return issues;
}

/**
 * Checks of the motion, sampled finely: someone appearing inside the frame (they must come in from
 * outside it, or through a door); walking backwards or looking back while walking; a speaker who does
 * not move for more than two seconds; a limb turning more than 120° from one frame to the next (a
 * spin); a held object jumping (changing hands, or going round); a hand over the face outside the
 * gestures made for it.
 */
function motionIssues(sc: ReturnType<typeof compileScene>, block: Block, kit: Kit, time: Timeline, t0: number, dt: number): Issue[] {
  const issues: Issue[] = [];
  const W = kit.width ?? 1920, H = kit.height ?? 1080;
  const cast = new Set(block.cast.map((c) => c.id));
  const lineAt = (t: number) => time.lines.filter((l) => l.s <= t0 + t).pop()?.i ?? block.from;
  const reported = new Set<string>();
  const report = (severity: "error" | "warning", key: string, t: number, message: string) => {
    if (reported.has(key)) return;
    reported.add(key);
    issues.push({ severity, where: `block ${block.id}`, message: `t ${(t0 + t).toFixed(2)} (line ${lineAt(t)}): ${message}` });
  };
  const opacity = (id: string, t: number) => {
    const tr = (sc.doc as { tracks?: Record<string, [number, number][]> }).tracks?.[`actors.${id}.opacity`];
    if (!tr?.length) return 1;
    let v = tr[0][1];
    for (const [k, val] of tr) if (k <= t) v = val;
    return v;
  };
  const onScreen = (id: string, t: number) => {
    const actor = sc.actors.find((a) => a.id === id)!;
    const m = multiplyMat(viewMatrix(sc, cameraAt(sc, t), actor.def.parallax ?? 1), actorPlacement(actor, t));
    const h = (actor.rig.anchors.head ? actor.rig.anchors.head.at[1] : -200);
    const pts = [apply(m, [0, 0]), apply(m, [0, h])];
    return pts.some(([x, y]) => x > -20 && x < W + 20 && y > -20 && y < H + 20);
  };
  const FACE_CLIPS = ["think", "facepalm", "cry", "drink", "phone", "smoke", "scared", "laugh"];
  const speaking = (id: string) => time.lines.filter((l) => l.s >= t0 && l.s < t0 + sc.duration && speakerId(kit, l.speaker) === id);
  for (const actor of sc.actors.filter((a) => cast.has(a.id))) {
    const height = kit.cast[actor.id]?.rig?.height ?? 300;
    const bones = actor.rig.bones.filter((b) => /^(arm|leg)[FB][12]$/.test(b.id));
    let prev: { t: number; ang: Map<number, [number, number, number]>; x: number; y: number; op: number; props: Map<string, [number, number]>; det: number } | undefined;
    const held = sc.props.filter((p) => p.grabs.some((g) => g.actor === actor.id));
    // An actor on twos changes every n frames: compare its drawings (a step of whole drawings), or
    // every held frame would read as a stop and every change as twice the speed.
    const drawing = actor.twos > 1 ? actor.twos / sc.fps : 0;
    const step = drawing ? Math.ceil(dt / drawing - 1e-6) * drawing : dt;
    for (let t = 0; t < sc.duration; t += step) {
      const op = opacity(actor.id, t);
      const pose = actorPose(sc, actor, t);
      const pl = actorPlacement(actor, t);
      // Each limb's direction: in 3D on a 2.5D rig (a limb swinging through pointing at the camera
      // turns fast on screen, not in the body), else on screen.
      const r3 = actor.rig.rig3d, f3 = pose.frame3d;
      const dir = new Map<number, [number, number, number]>(bones.map((b) => {
        const i = r3?.byIndex.get(b.index);
        if (r3 && f3 && i !== undefined) {
          const B = r3.bones[i], R = f3.rot[i], v = [B.to[0] - B.from[0], B.to[1] - B.from[1], B.to[2] - B.from[2]];
          return [b.index, [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]]];
        }
        return [b.index, [pose.world[b.index][0], pose.world[b.index][1], 0]];
      }));
      const ang = new Map<number, [number, number, number]>([...dir].map(([k, v]) => {
        const l = Math.hypot(...v) || 1;
        return [k, [v[0] / l, v[1] / l, v[2] / l]];
      }));
      const det = pl[0] * pl[3] - pl[1] * pl[2];
      // Held props relative to the holding hand (a fast gesture moves both; a jump moves the prop alone).
      const handAt = (g: { anchor: string }) => (actor.rig.anchors[g.anchor] ? anchorPosition(sc, actor.id, g.anchor, t, pose) : [pl[4], pl[5]]);
      const props = new Map(held.flatMap((p) => {
        const g = p.grabs.find((g) => g.actor === actor.id && g.start <= t && g.end > t);
        if (!g) return [];
        // (Fitted to the body — an ear, the mouth — it is measured from the near hand; fitted on the hand that holds it, from that hand.)
        const onHand = (g.fit as { anchor?: string }[] | undefined)?.[0]?.anchor === g.anchor;
        const pp = propPlacementAt(sc, p, t), h = handAt(g.fit && !onHand ? { anchor: actor.rig.anchors.hand ? "hand" : g.anchor } : g);
        return [[p.id, [pp[0] - h[0], pp[1] - h[1]] as [number, number]]];
      }));
      if (prev) {
        // Appearing inside the frame.
        // (Coming in through a door of the set — a mark with `door`, where the entrance puts them — is an entrance.)
        // (So is coming out of something that stands there: an `enter` beat `from` a fixture, furniture or a vehicle.)
        const atDoor = Object.values(kit.sets[block.set]?.marks ?? {}).some((mk) => mk.door && Math.abs(mk.x - pl[4]) < 40) || !!STAGED.get(sc.doc)?.doors.some((d) => d.actor === actor.id && Math.abs(d.t - t) < 0.5);
        if (prev.op <= 0.01 && op > 0.01 && !atDoor && onScreen(actor.id, t))
          report("error", `appear:${actor.id}:${Math.round(t)}`, t, `${actor.id} appears inside the frame: come in from outside the camera's view (enter from a side beyond it, or through a door: a mark with \`door\`)`);
        if (op > 0.01) {
          // Walking backwards (moving one way while facing the other) — not one carried: lifted onto
          // someone, held by them or set down, it does not walk.
          const vx = (pl[4] - prev.x) / (t - prev.t);
          const faceLeft = pl[0] * pl[3] - pl[1] * pl[2] < 0 || pl[0] < 0;
          const mk = (actor.mounts ?? []).filter((k) => k.t <= t).pop();
          const carried = !!mk && (mk.on !== null || t <= mk.t + mk.blend + dt);
          // (Nor one sitting down on the floor or lying back: the body tilts, or both thighs are up.)
          const thighsUp = !!r3 && ["legF1", "legB1"].every((id) => {
            const b = actor.rig.bones.find((x) => x.id === id), i = b && r3.byIndex.get(b.index), a = b && ang.get(b.index);
            if (i === undefined || !a) return false;
            const B = r3.bones[i], v = [B.to[0] - B.from[0], B.to[1] - B.from[1], B.to[2] - B.from[2]], l = Math.hypot(...v) || 1;
            return (a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) / l < 0.7;
          });
          const settling = Math.abs(pl[1]) > 0.05 || thighsUp;
          if (Math.abs(vx) > 60 && (vx > 0) === faceLeft && !carried && !settling) report("error", `back:${actor.id}:${Math.round(t)}`, t, `${actor.id} walks backwards (moving ${vx > 0 ? "right" : "left"} while facing ${faceLeft ? "left" : "right"})`);
          const head = pose.state.controls.head as unknown;
          if (Math.abs(vx) > 60 && typeof head === "string") report("warning", `look:${actor.id}:${Math.round(t)}`, t, `${actor.id} walks with the head turned (${head}): one looks where one goes`);
          // A limb going round.
          for (const [b, a] of prev.det * det < 0 ? [] : ang) {
            const q = prev.ang.get(b);
            if (!q) continue;
            const d = (Math.acos(Math.max(-1, Math.min(1, a[0] * q[0] + a[1] * q[1] + a[2] * q[2]))) * 180) / Math.PI;
            // Sampled every frame, a turn faster than ~2500°/s is a limb going round (a fast run swings
            // the arms at half that); sampled coarsely only a near half turn can be told.
            if (dt <= 1 / 20 ? d / dt > 2500 : d > 165) report("error", `spin:${actor.id}`, t, `${actor.id}'s ${actor.rig.bones[b].id} turns ${Math.round(d)}° in one step: a limb goes round (take the short way)`);
          }
          // A held object jumping.
          for (const [id, p] of props) {
            const q = prev.props.get(id);
            if (q && Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.35 * height * Math.hypot(pl[0], pl[1]))
              report("error", `jump:${actor.id}:${id}`, t, `"${id}" jumps in ${actor.id}'s hands (changing hands or going round): an object changes hands only by a beat`);
          }
          // A hand over the face outside the gestures for it.
          const face = actor.rig.anchors.face ?? actor.rig.anchors.head;
          if (face && !actor.clips.some((c) => FACE_CLIPS.includes(c.clip) && c.start <= t && c.end > t) && !props.size) {
            const fp = apply(multiplyMat(pose.world[face.bone], actor.rig.bones[face.bone].setupWorldInv), face.at);
            for (const hn of ["handF", "handB"]) {
              const hb = actor.rig.boneIndex.get(hn);
              if (hb === undefined) continue;
              const hp = [pose.world[hb][4], pose.world[hb][5]];
              if (Math.hypot(hp[0] - fp[0], hp[1] - fp[1]) < height * 0.05)
                report("warning", `face:${actor.id}:${Math.round(t)}`, t, `${actor.id}'s hand is over the face outside a face gesture`);
            }
          }
        }
      }
      prev = { t, ang, x: pl[4], y: pl[5], op, props, det };
    }
    // A speaker who stays still.
    for (const l of speaking(actor.id)) {
      if (l.e - l.s < 2) continue;
      const a = l.s - t0, z = Math.min(sc.duration, l.e - t0);
      const pts = (t: number) => {
        const pose = actorPose(sc, actor, t);
        return ["handF", "handB", "head"].map((n) => actor.rig.boneIndex.get(n)).filter((i): i is number => i !== undefined).map((i) => [pose.world[i][4], pose.world[i][5]]);
      };
      const ref = pts(a);
      let most = 0;
      for (let t = a; t < z; t += 0.2) pts(t).forEach((p, i) => (most = Math.max(most, Math.hypot(p[0] - ref[i][0], p[1] - ref[i][1]))));
      if (most < 4) report("warning", `still:${actor.id}:${l.i}`, a, `${actor.id} speaks line ${l.i} for ${(l.e - l.s).toFixed(1)} s without moving (no hand, head or body motion)`);
    }
  }
  return issues;
}

/**
 * The engine's checks of the block's scene (`checkScene`): feet sliding, reaches that miss, looks
 * behind the back, and the block's `checks.expect`. (Speakers in frame and hands over the face are
 * checked above with the staging's own knowledge; appeal hints are left to `toon check`.)
 */
function engineChecks(sc: ReturnType<typeof compileScene>, block: Block, opts: CheckOptions): Issue[] {
  const r = checkScene(sc, { every: opts.strict ? 1 : 2, lints: false, ignore: ["speaker-off-frame", "speaker-hidden", "hand-on-face"] });
  const out: Issue[] = [];
  for (const i of r.issues) {
    if (i.severity === "hint") continue;
    out.push({ severity: i.severity, where: `block ${block.id} ${i.path ?? ""}`.trimEnd(), message: `t ${i.from.toFixed(2)}–${i.to.toFixed(2)} (scene): ${i.message} [${i.code}]${i.fix ? ` — ${i.fix}` : ""}` });
  }
  for (const e of r.expectations) if (!e.pass) out.push({ severity: e.severity, where: `block ${block.id} ${e.path}`, message: e.message });
  return out;
}

/** Channel values blended (each angle the short way from `a` towards `b`). */
export function blendValues(a: Rig3dValues, b: Rig3dValues, u: number): Rig3dValues {
  const out: Rig3dValues = {};
  for (const bone of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const v: Record<string, number> = {};
    for (const k of ["rotation", "turn", "spread"] as const) {
      const x = a[bone]?.[k] ?? 0, y0 = b[bone]?.[k] ?? 0, y = y0 + 360 * Math.round((x - y0) / 360);
      v[k] = x + (y - x) * u;
    }
    out[bone] = v;
  }
  return out;
}

/** A prop's place at a moment (scene px). */
function propPlacementAt(sc: ReturnType<typeof compileScene>, p: (ReturnType<typeof compileScene>)["props"][number], t: number): [number, number] {
  const pl = propPlacement(sc, p, t);
  return [pl.x, pl.y];
}
