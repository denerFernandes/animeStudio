/**
 * Sitting: on furniture or the floor, in 2D and on the 2.5D pipeline, seen from the front.
 */
import { type Rig3dValues, rig3dPose, reach3d } from "@anime-studio/core";
import type { BlockScene } from "./scene";
import { r3, type SitFront } from "./shared";

/** Sits on furniture (`seat` anchor), a set seat (mark with `seat`) or the ground: hips down, knees up, feet on the floor. */
export function sit(this: BlockScene, actor: string, on: string | null, at: number, view?: string, how: { legs?: string; hands?: "knees" | "lap" } = {}) {
  // Crossed legs are not something the engine can draw: they sit with the legs apart.
  if ((how.legs as string | undefined) === "crossed") {
    this.issue("warning", `${actor}: crossed legs are not supported by the engine — sitting with the legs apart`);
    how = { ...how, legs: undefined };
  }
  if (this.ridingAt(actor, at)) return this.issue("error", `${actor} cannot sit: riding then (dismount first)`);
  const rest = this.restAt(actor, at);
  if (rest?.kind === "sit" && rest.on === on) return;
  const place = this.restPlace(actor, on, "sit");
  if (!place) return;
  this.standUp(actor, at, 1.6);
  const rig = this.member(actor)?.rig;
  const s = this.scaleOf(actor);
  const hip = this.hipOf(actor);
  const thigh = ((rig?.legLength?.F ?? (rig?.height ?? 200) * 0.4) / 2) * s;
  const legs = rig?.legLength ? rig.legLength.F * s : undefined;
  const hipY = Math.abs(hip[1]) * s;
  // A seat drawn for a room camera knows how far it is turned from the camera (`meta.seat.yaw`):
  // facing it (front), turned a little (half: three-quarter) or sideways (the profile sit).
  const seatYaw = on && on !== "ground" && this.furnitureOf.has(on) ? (this.kit.characters[this.characterOf(on)]?.meta as { seat?: { yaw: number } } | undefined)?.seat?.yaw : undefined;
  const d3 = this.is3d(actor);
  const seatView = view ?? (d3 && seatYaw !== undefined ? this.nearestView(actor, Math.abs(seatYaw)) : seatYaw !== undefined ? (Math.abs(seatYaw) < 15 ? "front" : Math.abs(seatYaw) < 60 ? "half" : undefined) : this.viewAt(actor, at) === "front" ? "front" : undefined);
  // Facing the audience (a sofa in front of the TV, a school desk): thighs towards the camera.
  // A 2.5D rig sits in 3D and is drawn from whatever angle the seat is turned to.
  const front = !d3 && (seatView === "front" || seatView === "half");
  // Someone already sitting there (or settling there, their walk over still under way): the next
  // free seat (furniture `seat2`, `seat3`…; along a set seat).
  let taken = 0;
  if (on && on !== "ground") while (this.rests.some((r) => r.on === on && r.seat === taken && r.t1 > at)) taken++;
  let sitX: number, seatY: number, floor: number, dir: number;
  if ("furniture" in place) {
    const anchor = seatAnchor(taken);
    const seat = this.furniturePoint(place.furniture, anchor);
    if (!seat) return this.issue("error", taken ? `"${place.furniture}" has no free seat for ${actor} (anchor "${anchor}" missing)` : `"${place.furniture}" has no "seat" anchor to sit on`);
    dir = seatYaw !== undefined ? (seatYaw < 0 ? -1 : 1) : this.facing(place.furniture, at) ? 1 : -1;
    // (Walks over first; with no time for that before the beat, sits on arriving.)
    if (Math.abs(this.xAt(actor, at - 0.9) - seat[0]) > 30) at = Math.max(at, this.walk(actor, seat[0], at - 0.9, 0.8) + 0.1);
    this.face(actor, dir > 0 ? "right" : "left", at);
    if (front || (d3 && seatView)) this.view(actor, seatView!, at);
    // Facing the camera the body sinks a little into the cushion (`meta.sitFront.sink`).
    const sink = front ? (this.sitFrontOf(actor)?.sink ?? 0) : 0;
    // Facing the way the seat is turned (not the way its drawing faces: a seat drawn turned left is
    // still an unflipped drawing).
    this.push({ at: this.t(at), actor, action: "mount", on: place.furniture, anchor, point: [hip[0], hip[1] - sink], duration: 0.5, facing: "own" });
    this.shadow(actor, at, { hide: true }, 0.3);
    [sitX, seatY, floor] = [seat[0], seat[1], this.furnitureOf.get(place.furniture)!.y];
  } else {
    const x = place.x !== undefined ? place.x + taken * this.spacing(actor) * (front ? 0.7 : 1) : this.xAt(actor, at);
    if (Math.abs(this.xAt(actor, at - 0.9) - x) > 30) at = Math.max(at, this.walk(actor, x, at - 0.9, 0.8) + 0.1);
    dir = this.facing(actor, at) ? 1 : -1;
    if (front || (d3 && seatView)) this.view(actor, seatView!, at);
    floor = this.groundY(actor, at);
    const h = place.h;
    // The body goes down until the hips are on the seat (or the ground); the shadow stays on the floor.
    const drop = Math.round(-h + hipY * (h > 0 ? 1 : 0.9));
    this.set(actor, "y", Math.round(floor + drop), at, 0.5, "easeOut");
    this.shadow(actor, at, { drop }, 0.5);
    [sitX, seatY] = [x, floor - (h > 0 ? h : hipY * 0.1)];
  }
  // A seat much higher than the knee (a sofa drawn too tall for the cast): seated, they look like
  // they are standing in front of it.
  if (legs && floor - seatY > hipY * 0.95 && floor - seatY <= legs * 1.05) this.issue("warning", `${actor}'s seat on "${on}" is too high (${Math.round(floor - seatY)} px, ${Math.round(((floor - seatY) / hipY) * 100)}% of the hip height): seated they would look like standing — lower the seat or scale the furniture`);
  if (legs && floor - seatY > legs * 1.05) this.issue("warning", `${actor}'s feet do not reach the floor from "${on}" (seat ${Math.round(floor - seatY)} px high, legs ${Math.round(legs)} px): they dangle`);
  if (d3) this.sit3d(actor, (floor - seatY) / s, at, how, !("furniture" in place) && !place.h);
  else if (front) this.frontLegs(actor, sitX, seatY + ("furniture" in place ? (this.sitFrontOf(actor)?.sink ?? 0) * s : 0), floor, dir, at, how, seatView as "front" | "half");
  // Feet on the floor ahead, or (seat too high) dangling: knees bent, shins hanging.
  else if (!d3) this.feetDown(actor, sitX + dir * thigh * (floor - seatY > hipY * 0.3 ? 0.95 : 1.3), dir, Math.min(floor, seatY + (legs ?? 0) * 0.6), at, 0.5);
  // (Getting up, each one stands in front of their own seat; facing the camera, right where they sat.)
  const seatX = "furniture" in place ? { seatX: sitX, seatFront: seatView === "front" || seatView === "half" } : {};
  this.rests.push({ actor, kind: "sit", on, t0: at, t1: Infinity, y: floor, front, seat: taken, ...seatX, hipY: seatY + (front && "furniture" in place ? (this.sitFrontOf(actor)?.sink ?? 0) * s : 0) });
}

/**
 * Sitting seen from the front: the thighs point at the camera (foreshortened: shorter and rounder),
 * the shins hang straight down to the floor under the knees; on the ground both are foreshortened.
 */
/** The anchor of a seat of some furniture (0: the first). */
export function seatAnchor(n: number) {
  return n ? `seat${n + 1}` : "seat";
}

/** A 2.5D rig (`rig3d`): poses are 3D, drawn from any angle. */
export function is3d(this: BlockScene, actor: string) {
  return !!(this.kit.characters[this.characterOf(actor)] as { rig3d?: unknown } | undefined)?.rig3d;
}

/** The view of a 2.5D rig drawn nearest to a yaw (degrees, 0 = facing the camera). */
export function nearestView(this: BlockScene, actor: string, yaw: number): string {
  const views = (this.kit.characters[this.characterOf(actor)] as { rig3d?: { views: Record<string, number> } }).rig3d!.views;
  return Object.entries(views).sort((a, b) => Math.abs(a[1] - yaw) - Math.abs(b[1] - yaw))[0][0];
}

/** Which side of the body's middle a leg's hip is on (−1: −x, +1: +x) in the rig's 3D build; the near leg at −x when they share it. */
export function hipSide(this: BlockScene, actor: string, side: "F" | "B"): -1 | 1 {
  const hip = (this.kit.characters[this.characterOf(actor)] as { rig3d?: { bones?: Record<string, { from: [number, number, number] }> } } | undefined)?.rig3d?.bones?.[`leg${side}1`]?.from[0] ?? 0;
  return hip < 0 ? -1 : hip > 0 ? 1 : side === "F" ? -1 : 1;
}

/**
 * A leg's channels opened outwards by `deg` in a pose: the knee away from the body's middle, on
 * its hip's side. Found on the rig's own forward kinematics (`rig3dPose`): `spread` (about the
 * forward axis) swings a hanging limb sideways, `turn` (about the vertical) a raised one —
 * whichever moves the knee out the most, with the sign that does; nothing when neither does.
 */
export function legOut(this: BlockScene, actor: string, values: Rig3dValues, side: "F" | "B", deg: number): NonNullable<Rig3dValues[string]> {
  const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
  const bone = `leg${side}1`, cur = { ...(values[bone] ?? {}) };
  const base = doc?.rig3d?.bones?.[bone] ? rig3dPose(doc, values)[bone] : undefined;
  if (!base) return cur;
  const away = this.hipSide(actor, side);
  let best = cur, gain = 0;
  for (const ch of ["spread", "turn"] as const)
    for (const sign of [1, -1]) {
      const v = { ...cur, [ch]: (cur[ch] ?? 0) + sign * deg };
      const knee = rig3dPose(doc, { ...values, [bone]: v })[bone].to;
      const g = (knee[0] - base.to[0]) * away;
      if (g > gain) [best, gain] = [v, g];
    }
  return best;
}

/**
 * Sitting in 3D (a 2.5D rig): thighs forward (knees up when the seat is low), shins down to the
 * floor, the body a little back; hands on the thighs (`hands: "knees"`: out on the knees; `"lap"`: in the lap). The same pose reads from any
 * angle the rig is drawn at.
 */
export function sit3d(this: BlockScene, actor: string, seatH: number, at: number, how: { legs?: string; hands?: "knees" | "lap" }, ground = false) {
  if (ground) return this.sitFloor3d(actor, at, how.legs ?? "straight");
  const rig = this.member(actor)?.rig;
  const tl = (rig?.legLength?.F ?? 200) / 2;
  // A low seat (shins longer than it is high): the knees rise a little and the shins slope forward
  // to the floor, feet ahead — people put their feet out rather than their knees up to the chest.
  // A high one: the shins hang (the feet dangle).
  const { up, slope } = seatedLegs(tl * 2, seatH);
  const set = (ch: string, v: number) => this.set(actor, ch, r3(v), at, 0.5, "easeOut");
  for (const side of ["F", "B"]) {
    set(`bones.leg${side}1.rotation`, -90 - up);
    set(`bones.leg${side}2.rotation`, 90 + up - slope);
    if (this.hasChain(actor, `foot${side}`)) this.set(actor, `ik.foot${side}.mix`, 0, at, 0.3);
  }
  set("bones.body.rotation", 4);
  // Hands on the knees or in the lap: reached in 3D, so they
  // land there whatever the build (a belly, wide shoulders) and the seat.
  const lap = how.hands === "lap";
  const v: Rig3dValues = { body: { rotation: 4 } };
  for (const side of ["F", "B"]) v[`leg${side}1`] = { rotation: -90 - up }, v[`leg${side}2`] = { rotation: 90 + up - slope };
  this.pose3d.set(actor, v);
  this.handsOnLegs(actor, at, v, (P, side) => {
    // In the lap, on the knees (arms out straight) or, at rest, on the thighs (elbows bent).
    return lap ? P.on(`leg${side}1`, 0.55, side === "F" ? 0.45 : -0.45) : how.hands === "knees" ? P.on(`leg${side}1`, 0.85, 0) : P.rest(side, 0.58, side === "F" ? 0.15 : -0.15);
  });
}

/**
 * Sitting on the floor in 3D: `straight` — legs out in front, leaning back on the hands behind;
 * `hug` — knees up to the chest, arms around them.
 */
export function sitFloor3d(this: BlockScene, actor: string, at: number, legs: string) {
  const set = (ch: string, v: number) => this.set(actor, ch, v, at, 0.5, "easeOut");
  for (const side of ["F", "B"]) if (this.hasChain(actor, `foot${side}`)) this.set(actor, `ik.foot${side}.mix`, 0, at, 0.3);
  const out = (side: string) => this.hipSide(actor, side as "F" | "B");
  const v: Rig3dValues = { body: { rotation: legs === "straight" ? 16 : legs === "hug" ? -8 : 0 } };
  for (const side of ["F", "B"]) {
    if (legs === "hug") {
      v[`leg${side}1`] = { rotation: -138 };
      v[`leg${side}2`] = { rotation: 128 };
    } else {
      v[`leg${side}1`] = { rotation: -86 };
      v[`leg${side}2`] = { rotation: 4 };
      // Toes up (a foot stays level with the body unless turned).
      if (this.hasBone(actor, `foot${side}`)) set(`bones.foot${side}.rotation`, -70);
    }
  }
  // The legs a little apart: each knee out, away from the body's middle.
  for (const side of ["F", "B"] as const) v[`leg${side}1`] = this.legOut(actor, v, side, legs === "hug" ? 4 : 6);
  for (const [b, val] of Object.entries(v)) if (b.startsWith("leg")) for (const [k, x] of Object.entries(val)) set(`bones.${b}.${k}`, x!);
  set("bones.body.rotation", v.body.rotation!);
  this.pose3d.set(actor, v);
  // Straight: leaning back on the hands, flat on the floor behind the hips; hug: hands clasped in
  // front of the shins, elbows out.
  this.handsOnLegs(actor, at, v, (P, side) => {
    if (legs === "hug") return P.around(side);
    return P.behind(side);
  }, legs === "hug" ? (side) => [out(side), 0.1, 0.25] : undefined);
}

/**
 * Puts a 2.5D rig's hands on its legs in a pose (`values`: the legs and the body's lean): arms
 * reached in 3D (`reach3d`) to points the callback picks — `on(bone, t, inward)`: the top of a
 * thigh at `t` of its length, moved towards the middle by `inward` of the hips' half width;
 * `rest(side, t, inward)`: the same on that side's thigh, nearer the hip for an arm too short to be
 * there with its elbow bent;
 * `around(side)`: in front of the shins (hugging the knees); `behind(side)`: on the floor behind
 * the hips. Elbows go back and out, unless `pole` says otherwise.
 */
export function handsOnLegs(this: BlockScene, actor: string, at: number, values: Rig3dValues, pick: (P: { on: (bone: string, t: number, inward: number) => [number, number, number]; rest: (side: string, t: number, inward: number) => [number, number, number]; around: (side: string) => [number, number, number]; behind: (side: string) => [number, number, number] }, side: string) => [number, number, number], pole?: (side: string) => [number, number, number]) {
  const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
  const bones = doc.rig3d?.bones;
  if (!bones?.armF1 || !bones.armF2 || !bones.legF1 || !bones.legF2) return;
  const pose = rig3dPose(doc, values);
  const thighLen = Math.hypot(bones.legF1.to[0] - bones.legF1.from[0], bones.legF1.to[1] - bones.legF1.from[1], bones.legF1.to[2] - bones.legF1.from[2]);
  const rr = thighLen * 0.13, hx = Math.abs(bones.legF1.from[0]);
  const P = {
    on: (bone: string, t: number, inward: number): [number, number, number] => {
      const b = pose[bone];
      const q = [0, 1, 2].map((k) => b.from[k] + (b.to[k] - b.from[k]) * t);
      return [q[0] + inward * hx, q[1] - rr, q[2]];
    },
    rest: (side: string, t: number, inward: number): [number, number, number] => {
      const S = pose[`arm${side}1`].from, len = (b: { from: number[]; to: number[] }) => Math.hypot(b.to[0] - b.from[0], b.to[1] - b.from[1], b.to[2] - b.from[2]);
      const reach = len(pose[`arm${side}1`]) + len(pose[`arm${side}2`]);
      let p = P.on(`leg${side}1`, t, inward);
      while (t > 0.2 && Math.hypot(p[0] - S[0], p[1] - S[1], p[2] - S[2]) > 0.93 * reach) p = P.on(`leg${side}1`, (t -= 0.04), inward);
      return p;
    },
    around: (side: string): [number, number, number] => {
      const a = pose.legF2, b = pose.legB2;
      const mid = (k: number, s: number) => ((a.from[k] + a.to[k]) / 2 + (b.from[k] + b.to[k]) / 2) / 2 + s;
      return [mid(0, side === "F" ? -rr * 0.6 : rr * 0.6), mid(1, -thighLen * 0.15), Math.max(a.from[2], a.to[2], b.from[2], b.to[2]) + rr * 1.4];
    },
    behind: (side: string): [number, number, number] => {
      const hip = pose[`leg${side}1`].from;
      return [hip[0] * 2.6, hip[1] + rr, hip[2] - thighLen * 0.8];
    },
  };
  for (const side of ["F", "B"] as const) {
    if (!bones[`arm${side}1`] || !bones[`arm${side}2`]) continue;
    const out = this.hipSide(actor, side);
    const sol = reach3d(doc, `arm${side}1`, `arm${side}2`, pick(P, side), values, pole?.(side) ?? [out * 0.6, 0.15, -1]);
    this.restArms.set(actor, { ...(this.restArms.get(actor) ?? {}), ...sol });
    for (const [b, val] of Object.entries(sol)) for (const [k, x] of Object.entries(val)) this.set(actor, `bones.${b}.${k}`, x!, at, 0.5, "easeOut");
  }
}

/**
 * Lets go of what sitting had set, over `dur` seconds: the hands off the knees, the lap, the legs
 * their full length, the feet free (`feet: false`: the feet and a 2.5D rig's legs are left to
 * whoever moves them next). `rise`: see `unsit3d`.
 */
export function unseat(this: BlockScene, actor: string, rest: BlockScene["rests"][number], at: number, dur = 0.45, o: { feet?: boolean; rise?: Parameters<typeof unsit3d>[2] } = {}) {
  const k = dur / 0.45, feet = o.feet ?? true;
  const character = this.kit.characters[this.characterOf(actor)];
  if (this.is3d(actor)) this.unsit3d(actor, at, o.rise, { dur, legs: feet });
  if (rest.front && this.hasChain(actor, "handF") && this.sitFrontOf(actor)?.hands === "knees") {
    for (const side of ["F", "B"]) {
      this.push({ at: this.t(at), actor, action: "reach", chain: `hand${side}`, target: null, duration: 0.4 * k });
      this.set(actor, `bones.arm${side}2.squash`, 0, at, 0.4 * k);
    }
    this.set(actor, "ik.handF.bend", 1, at + 0.4 * k);
  }
  const seat = character?.controls?.seat as { type: string; default?: string } | undefined;
  if (rest.front && seat?.default !== undefined) this.push({ at: this.t(at + 0.15 * k), actor, action: "pose", control: "seat", value: seat.default, duration: 0 });
  else if (rest.front) for (const side of ["F", "B"]) if (this.hasPart(actor, `lap${side}`)) this.set(actor, `parts.lap${side}.variant`, "off", at + 0.15 * k);
  if (feet) for (const c of ["footF", "footB"]) if (this.hasChain(actor, c)) this.push({ at: this.t(at), actor, action: "reach", chain: c, target: null, duration: dur });
  if (rest.front) for (const b of ["legF1", "legF2", "legB1", "legB2"]) this.set(actor, `bones.${b}.squash`, 0, at, dur, "easeOut");
}

/**
 * A 2.5D rig stands up. With `rise` (off a seat seen from the side: where the body's origin is
 * seated and where it will stand, the seat's height in rig units, the way it faces) the legs are
 * solved along the way so the feet stay where they were on the floor while the hips come up and
 * forward over them; else they just straighten (`legs: false`: only their turning out goes).
 */
export function unsit3d(this: BlockScene, actor: string, at: number, rise?: { from: [number, number]; to: [number, number]; seatH: number; dir: number; dur: number }, o: { dur?: number; legs?: boolean } = {}) {
  this.pose3d.delete(actor);
  this.restArms.delete(actor);
  const legs = o.legs ?? true;
  const set = (ch: string, v: number) => this.set(actor, ch, v, at, o.dur ?? 0.45, "easeOut");
  const rig = this.member(actor)?.rig, s = this.scaleOf(actor);
  const keys: { leg1: number; leg2: number }[] = [];
  if (rise && rig?.legLength) {
    const L = rig.legLength.F, l = L / 2, rad = Math.PI / 180, n = 5;
    const { up, slope } = seatedLegs(L, rise.seatH);
    // (The ankle from the hip, seated: ahead and below.)
    const F0 = l * Math.sin((90 + up) * rad) + l * Math.sin(slope * rad), D0 = l * Math.cos((90 + up) * rad) + l * Math.cos(slope * rad);
    for (let k = 1; k <= n; k++) {
      const u = (1 - Math.cos((Math.PI * k) / n)) / 2;
      const F = F0 - ((rise.to[0] - rise.from[0]) * u * rise.dir) / s, D = D0 + ((rise.from[1] - rise.to[1]) * u) / s;
      const d = Math.min(Math.hypot(F, D), L), phi = Math.atan2(F, D) / rad, beta = Math.acos(d / L) / rad;
      keys.push(k === n ? { leg1: 0, leg2: 0 } : { leg1: r3(-(phi + beta)), leg2: r3(2 * beta) });
    }
  }
  for (const side of ["F", "B"]) {
    for (const b of [`arm${side}1`, `arm${side}2`]) set(`bones.${b}.rotation`, 0);
    if (keys.length) keys.forEach((k, i) => {
      const dur = rise!.dur / keys.length, t = at + i * dur;
      this.set(actor, `bones.leg${side}1.rotation`, k.leg1, t, dur);
      this.set(actor, `bones.leg${side}2.rotation`, k.leg2, t, dur);
    });
    else if (legs) for (const b of [`leg${side}1`, `leg${side}2`]) set(`bones.${b}.rotation`, 0);
    for (const b of [`leg${side}1`, `leg${side}2`]) {
      set(`bones.${b}.turn`, 0);
      set(`bones.${b}.spread`, 0);
    }
    set(`bones.arm${side}1.spread`, 0);
    set(`bones.arm${side}2.turn`, 0);
    set(`bones.arm${side}1.turn`, 0);
    set(`bones.arm${side}2.spread`, 0);
    if (legs && this.hasBone(actor, `foot${side}`)) set(`bones.foot${side}.rotation`, 0);
    if (legs && this.hasChain(actor, `foot${side}`)) this.set(actor, `ik.foot${side}.mix`, 1, at + (rise ? rise.dur : 0.3), rise ? 0.1 : 0.3);
  }
  set("bones.body.rotation", 0);
}

/**
 * The legs of a 2.5D rig on a seat `seatH` high (rig units; `L`: the leg's length): how far the
 * knees rise above the hips (`up`, degrees) and the shins slope forward to the floor (`slope`).
 */
export function seatedLegs(L: number, seatH: number) {
  const tl = L / 2, sl = tl;
  const up = (Math.asin(Math.max(-0.35, Math.min(0.2, (sl - seatH) / tl))) * 180) / Math.PI;
  const slope = (Math.acos(Math.min(1, (seatH + tl * Math.sin((up * Math.PI) / 180)) / sl)) * 180) / Math.PI;
  return { up, slope };
}

/** A rig's seated-facing-the-camera description (`meta.sitFront`). */
export function sitFrontOf(this: BlockScene, actor: string) {
  return (this.kit.characters[this.characterOf(actor)]?.meta as { sitFront?: SitFront } | undefined)?.sitFront;
}

export function frontLegs(this: BlockScene, actor: string, x: number, seatY: number, floor: number, dir: number, at: number, how: { legs?: string; hands?: "knees" | "lap" } = {}, view: "front" | "half" = "front") {
  void how; void view;
  const doc = this.kit.characters[this.characterOf(actor)] as unknown as { skeleton: { id: string; from?: [number, number] }[]; meta?: { views?: { move?: { front?: Record<string, [number, number]> } }; sitFront?: SitFront } };
  const bone = (id: string) => doc.skeleton.find((b) => b.id === id)?.from;
  const s = this.scaleOf(actor);
  const drop = floor - seatY;
  // How much of the thigh shows (seen from a little above: the top of the lap) and how far apart
  // the knees and feet are (`meta.sitFront` of the rig).
  const seen = doc.meta?.sitFront?.thigh ?? 0.4, spread = doc.meta?.sitFront?.spread ?? 1;
  for (const side of ["F", "B"] as const) {
    const [hipJ, knee, ankle] = [bone(`leg${side}1`), bone(`leg${side}2`), bone(`foot${side}`)];
    if (!hipJ || !knee || !ankle || !this.hasChain(actor, `foot${side}`)) continue;
    const thigh = Math.hypot(knee[0] - hipJ[0], knee[1] - hipJ[1]) * s;
    const shin = Math.hypot(ankle[0] - knee[0], ankle[1] - knee[1]) * s;
    const ax = (ankle[0] + (doc.meta?.views?.move?.front?.[`leg${side}1`]?.[0] ?? 0)) * s;
    const footX = Math.round(x + dir * ax * spread);
    // The thigh points at the camera (seen end-on: short); the shin hangs from the knee, foreshortened
    // too when the seat is low (knees up), and the foot rests on the floor or dangles.
    const fore = thigh * seen;
    const shinSq = Math.max(-0.6, Math.min(0, (drop - fore) / shin - 1));
    this.set(actor, `bones.leg${side}1.squash`, r3(seen - 1), at, 0.5, "easeOut");
    this.set(actor, `bones.leg${side}2.squash`, r3(shinSq), at, 0.5, "easeOut");
    // A rig can draw the thigh seen end-on (a "lap": short and round, the knee on top).
    // A rig with a `seat` pose control draws the whole seated look itself (the lap, a skirt over it).
    if (this.hasControl(actor, "seat")) {
      if (side === "F") this.push({ at: this.t(at + 0.25), actor, action: "pose", control: "seat", value: "front", duration: 0 });
    } else if (this.hasPart(actor, `lap${side}`)) this.set(actor, `parts.lap${side}.variant`, "on", at + 0.25);
    // Hands on the knees (`sitFront.hands: "knees"`): the forearm comes towards the camera, so it
    // is foreshortened, and the elbow folds outwards, close to the body.
    if (doc.meta?.sitFront?.hands === "knees" && this.hasChain(actor, `hand${side}`)) {
      const kneeY = Math.round(seatY + fore * 0.85);
      this.set(actor, `bones.arm${side}2.squash`, -0.25, at + 0.1, 0.5, "easeOut");
      this.push({ at: this.t(at + 0.1), actor, action: "reach", chain: `hand${side}`, target: [footX, kneeY], duration: 0.5 });
      if (side === "F") this.set(actor, "ik.handF.bend", -1, at + 0.1);
    }
    const footY = Math.min(floor + (drop < fore + shin * 0.5 ? 8 * s : 0), seatY + fore + shin * (1 + shinSq));
    this.push({ at: this.t(at), actor, action: "reach", chain: `foot${side}`, target: [footX, Math.round(footY)], duration: 0.5 });
  }
}
