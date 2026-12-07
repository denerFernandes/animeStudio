/**
 * Lying, sleeping, falling down and getting up.
 */
import type { BlockScene } from "./scene";
import { r3 } from "./shared";

/** Lies down face up on furniture (`bed` anchor, else `seat`), a set place (mark with `seat` and `lie`) or the ground; head towards the back. */
export function lie(this: BlockScene, actor: string, on: string | null, at: number, sleep = false) {
  if (this.ridingAt(actor, at)) return this.issue("error", `${actor} cannot lie down: riding then (dismount first)`);
  const rest = this.restAt(actor, at);
  if (rest?.kind === "lie" && rest.on === on) {
    if (sleep && !rest.sleep) this.fallAsleep(actor, rest, at);
    return;
  }
  const place = this.restPlace(actor, on, "lie");
  if (!place) return;
  this.standUp(actor, at, 1.6);
  // Characters that tuck in (a turtle into its shell, a hedgehog curling up) do that instead.
  if (this.tucks(actor)) {
    if ("furniture" in place) {
      const anchor = this.furniturePoint(place.furniture, "bed") ? "bed" : "seat";
      const bed = this.furniturePoint(place.furniture, anchor);
      if (!bed) return this.issue("error", `"${place.furniture}" has no "bed" or "seat" anchor to lie on`);
      if (Math.abs(this.xAt(actor, at - 0.9) - bed[0]) > 30) at = Math.max(at, this.walk(actor, bed[0], at - 0.9, 0.8) + 0.1);
      this.push({ at: this.t(at), actor, action: "mount", on: place.furniture, anchor, point: [0, 0], duration: 0.5 });
      this.coverUp(place.furniture, at);
    } else {
      if (place.x !== undefined && Math.abs(this.xAt(actor, at - 0.9) - place.x) > 30) at = Math.max(at, this.walk(actor, place.x, at - 0.9, 0.8) + 0.1);
      if (place.h) this.set(actor, "y", Math.round(this.groundY(actor, at) - place.h), at, 0.5, "sineInOut");
    }
    this.push({ at: this.t(at + 0.2), actor, action: "pose", control: "tuck", value: "in", duration: 0.4 });
    const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y: this.groundY(actor, at), tuck: true };
    this.rests.push(r);
    if (sleep) this.fallAsleep(actor, r, at);
    return;
  }
  const rig = this.member(actor)?.rig;
  const s = this.scaleOf(actor);
  const hip = this.hipOf(actor);
  // The back rests on the surface, not the spine: about half the body's depth.
  const back = this.depthOf(actor, "back");
  if ("furniture" in place) {
    // With a `pillow` anchor the head goes on it (any body length); else the hips go on `bed` / `seat`.
    const head = ((this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, { at: [number, number] }>).head?.at;
    const anchor = this.furniturePoint(place.furniture, "pillow") && head ? "pillow" : this.furniturePoint(place.furniture, "bed") ? "bed" : "seat";
    const bed = this.furniturePoint(place.furniture, anchor);
    if (!bed) return this.issue("error", `"${place.furniture}" has no "bed" or "seat" anchor to lie on`);
    const dir = this.facing(place.furniture, at) ? 1 : -1;
    if (Math.abs(this.xAt(actor, at - 0.9) - bed[0]) > 30) at = Math.max(at, this.walk(actor, bed[0], at - 0.9, 0.8) + 0.1);
    this.face(actor, dir > 0 ? "right" : "left", at);
    const g = this.lying(actor, dir, "back");
    // On the pillow: the back of the head; on the bed: the back at the hips.
    const point: [number, number] = anchor === "pillow" ? [g.head[0] + g.normal[0] * back, g.head[1] + g.normal[1] * back] : g.contact;
    if (this.is3d(actor)) {
      const settled = this.foldDown(actor, at, g.rotation, dir, g.neck, { on: place.furniture, anchor, point });
      this.coverUp(place.furniture, settled - 0.5);
      const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y: this.groundY(actor, at), fold: { rotation: g.rotation, dir, mount: { on: place.furniture, anchor, point } } };
      this.rests.push(r);
      if (sleep) this.fallAsleep(actor, r, settled - 0.4);
      return;
    }
    this.set(actor, "rotation", g.rotation, at, 0.6, "sineInOut");
    this.bendNeck(actor, g.neck, at, 0.6);
    this.push({ at: this.t(at), actor, action: "mount", on: place.furniture, anchor, point, duration: 0.6 });
    this.shadow(actor, at, { hide: true }, 0.4);
    this.coverUp(place.furniture, at);
  } else {
    const dir = this.facing(actor, at) ? 1 : -1;
    const g = this.lying(actor, dir, "back");
    // Rotated about the feet, the back (at the hips) must land on the place.
    if (place.x !== undefined) {
      const x = place.x - g.offset[0];
      if (Math.abs(this.xAt(actor, at - 0.9) - x) > 30) at = Math.max(at, this.walk(actor, x, at - 0.9, 0.8) + 0.1);
      this.face(actor, dir > 0 ? "right" : "left", at);
    }
    const y = this.groundY(actor, at);
    if (this.is3d(actor)) {
      const lain = { x: this.xAt(actor, at), y: Math.round(y - place.h - g.offset[1]), floor: y };
      const settled = this.foldDown(actor, at, g.rotation, dir, g.neck, lain);
      const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y, fold: { rotation: g.rotation, dir, ground: lain } };
      this.rests.push(r);
      if (sleep) this.fallAsleep(actor, r, settled - 0.4);
      return;
    }
    this.set(actor, "rotation", g.rotation, at, 0.6, "sineInOut");
    this.set(actor, "y", Math.round(y - place.h - g.offset[1]), at, 0.6, "sineInOut");
    this.bendNeck(actor, g.neck, at, 0.6);
    this.shadow(actor, at, { hide: true }, 0.4);
  }
  const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y: this.groundY(actor, at) };
  this.rests.push(r);
  if (sleep) this.fallAsleep(actor, r, at);
}

/** How long a 2.5D rig takes to sit down where it will lie (`FOLD[0]`) and to lie back (`FOLD[1]`), s. */
const FOLD = [0.5, 0.6] as const;
type Lain = { on: string; anchor: string; point: [number, number] } | { x: number; y: number; floor: number };

/**
 * The placement of a body lying with its hip joint where it ends, turned by `theta` (degrees; the
 * lying rotation `R` when flat, 0 sitting up): for furniture the point of the body that then sits on
 * the anchor, on the ground the actor's own position. The hips never move: the torso turns round them.
 */
export function foldAt(this: BlockScene, actor: string, lain: Lain, R: number, dir: number, theta: number): [number, number] {
  const h = this.hipOf(actor), s = this.scaleOf(actor);
  const turn = (deg: number, v: [number, number]): [number, number] => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a);
    return [v[0] * c - v[1] * n, v[0] * n + v[1] * c];
  };
  if ("on" in lain) {
    const v = turn(dir * (R - theta), [lain.point[0] - h[0], lain.point[1] - h[1]]);
    return [r3(v[0] + h[0]), r3(v[1] + h[1])];
  }
  // (The hip in the scene, from where the body lies; then the origin that puts it there at `theta`.)
  const hip: [number, number] = [h[0] * dir * s, h[1] * s];
  const flat = turn(R, hip), now = turn(theta, hip);
  return [Math.round(lain.x + flat[0] - now[0]), Math.round(lain.y + flat[1] - now[1])];
}

/**
 * Sitting down on the ground where the hips will rest, the feet planted where they stood: the hips
 * go down first (a squat) and then back, the legs solved to keep the ankles in place and ending
 * straight out along the floor. `n` keys: the origin, the leg rotations, the toes (up at the end)
 * and the body's lean (forward over the feet on the way).
 */
export function squatKeys(this: BlockScene, actor: string, lain: { x: number; y: number; floor: number }, R: number, dir: number, n = 6) {
  const s = this.scaleOf(actor), L = this.member(actor)?.rig.legLength?.F ?? Math.abs(this.hipOf(actor)[1]) * 0.9, l = L / 2;
  const end = this.foldAt(actor, lain, R, dir, 0), deg = 180 / Math.PI;
  return Array.from({ length: n }, (_, i) => {
    const w = (1 - Math.cos((Math.PI * (i + 1)) / n)) / 2, down = 1 - (1 - w) ** 2, back = w * w;
    const x = lain.x + (end[0] - lain.x) * back, y = lain.floor + (end[1] - lain.floor) * down;
    // (The ankle from the hip: ahead by what the hips went back, below by what is left of the height.)
    const F = (-(x - lain.x) * dir) / s, D = L - (y - lain.floor) / s, d = Math.min(Math.hypot(F, D), L);
    const phi = Math.atan2(F, D) * deg, beta = Math.acos(d / (2 * l)) * deg;
    const last = i === n - 1;
    return { w, x: Math.round(x), y: Math.round(y), leg1: last ? -90 : r3(-(phi + beta)), leg2: last ? 0 : r3(2 * beta), foot: r3(-70 * w ** 3), lean: r3(-14 * Math.sin(Math.PI * w)) };
  });
}

/**
 * A 2.5D rig lies down the way people do, not like a falling plank: it sits down where its hips
 * will rest — on the ground a squat, the feet planted, the legs then out along the floor; on a bed
 * the legs swing up onto it — then lies back, the torso turning round the hips while the legs stay
 * flat. Returns when it has settled.
 */
export function foldDown(this: BlockScene, actor: string, at: number, R: number, dir: number, neck: { bone: string; rotation: number; spread?: number } | undefined, lain: Lain): number {
  const ground = !("on" in lain), A = ground ? FOLD[0] + 0.25 : FOLD[0], B = FOLD[1], N = 4;
  for (const side of ["F", "B"]) if (this.hasChain(actor, `foot${side}`)) this.set(actor, `ik.foot${side}.mix`, 0, at, 0.1);
  if (ground) {
    const keys = this.squatKeys(actor, lain, R, dir), dur = A / keys.length;
    keys.forEach((k, i) => {
      const t = at + i * dur;
      this.set(actor, "x", k.x, t, dur);
      this.set(actor, "y", k.y, t, dur);
      for (const side of ["F", "B"]) {
        this.set(actor, `bones.leg${side}1.rotation`, k.leg1, t, dur);
        this.set(actor, `bones.leg${side}2.rotation`, k.leg2, t, dur);
        if (this.hasBone(actor, `foot${side}`)) this.set(actor, `bones.foot${side}.rotation`, k.foot, t, dur);
      }
      this.set(actor, "bones.body.rotation", k.lean, t, dur);
    });
  } else {
    for (const side of ["F", "B"]) {
      this.set(actor, `bones.leg${side}1.rotation`, -90, at, A, "sineInOut");
      // (The knees give on the way.)
      this.set(actor, `bones.leg${side}2.rotation`, 50, at, A * 0.5, "sineInOut");
      this.set(actor, `bones.leg${side}2.rotation`, 0, at + A * 0.5, A * 0.5, "sineInOut");
    }
    this.push({ at: this.t(at), actor, action: "mount", on: lain.on, anchor: lain.anchor, point: this.foldAt(actor, lain, R, dir, 0), duration: r3(A) });
  }
  this.shadow(actor, at, { hide: true }, ground ? 0.15 : A);
  for (let k = 1; k <= N; k++) {
    const u = (1 - Math.cos((k / N) * Math.PI)) / 2, t = at + A + ((k - 1) * B) / N;
    this.foldKey(actor, lain, R, dir, u, t, B / N);
  }
  this.bendNeck(actor, neck, at + A, B);
  return at + A + B;
}

/** One key of lying back (`u` 1: flat) or sitting up (`u` 0): the torso round the hips, the legs flat, the toes up. */
export function foldKey(this: BlockScene, actor: string, lain: Lain, R: number, dir: number, u: number, t: number, dur: number) {
  const p = this.foldAt(actor, lain, R, dir, R * u);
  if ("on" in lain) this.push({ at: this.t(t), actor, action: "mount", on: lain.on, anchor: lain.anchor, point: p, duration: r3(dur) });
  else {
    this.set(actor, "x", p[0], t, dur);
    this.set(actor, "y", p[1], t, dur);
  }
  this.set(actor, "rotation", r3(R * u) + 0, t, dur);
  for (const side of ["F", "B"]) {
    this.set(actor, `bones.leg${side}1.rotation`, r3(-90 * (1 - u)), t, dur);
    if (!("on" in lain) && this.hasBone(actor, `foot${side}`)) this.set(actor, `bones.foot${side}.rotation`, r3(-70 * (1 - u)), t, dur);
  }
}

/** …and gets up the same way: sits up (the torso round the hips), then stands — on the ground over its feet, off a bed in front of it. Returns when it stands. */
export function foldUp(this: BlockScene, actor: string, at: number, fold: { rotation: number; dir: number; mount?: Lain; ground?: Lain }): number {
  const R = fold.rotation, lain = (fold.mount ?? fold.ground)!, ground = !("on" in lain);
  const A = ground ? FOLD[0] + 0.25 : FOLD[0], B = FOLD[1], N = 4;
  for (let k = 1; k <= N; k++) {
    const u = 1 - (1 - Math.cos((k / N) * Math.PI)) / 2;
    this.foldKey(actor, lain, R, fold.dir, u, at + ((k - 1) * B) / N, B / N);
  }
  const t = at + B;
  if (!("on" in lain)) {
    // (The squat backwards: the legs come in under the hips, which rise over the feet.)
    const keys = this.squatKeys(actor, lain, R, fold.dir), dur = A / keys.length;
    const back = [...keys.slice(0, -1).reverse(), { x: lain.x, y: lain.floor, leg1: 0, leg2: 0, foot: 0, lean: 0 }];
    back.forEach((k, i) => {
      const tk = t + i * dur;
      this.set(actor, "x", k.x, tk, dur);
      this.set(actor, "y", k.y, tk, dur);
      for (const side of ["F", "B"]) {
        this.set(actor, `bones.leg${side}1.rotation`, k.leg1, tk, dur);
        this.set(actor, `bones.leg${side}2.rotation`, k.leg2, tk, dur);
        if (this.hasBone(actor, `foot${side}`)) this.set(actor, `bones.foot${side}.rotation`, k.foot, tk, dur);
      }
      this.set(actor, "bones.body.rotation", k.lean, tk, dur);
    });
  } else {
    for (const side of ["F", "B"]) {
      this.set(actor, `bones.leg${side}1.rotation`, 0, t, A, "sineInOut");
      this.set(actor, `bones.leg${side}2.rotation`, 50, t, A * 0.5, "sineInOut");
      this.set(actor, `bones.leg${side}2.rotation`, 0, t + A * 0.5, A * 0.5, "sineInOut");
    }
    // Off the bed, standing in front of it (where the hips were).
    this.push({ at: this.t(t), actor, action: "mount", on: null, duration: A });
  }
  for (const side of ["F", "B"]) if (this.hasChain(actor, `foot${side}`)) this.set(actor, `ik.foot${side}.mix`, 1, t + A, 0.1);
  // (On the ground the shadow comes back under the feet once the body is over them.)
  if (ground) this.shadow(actor, t + A - 0.15, { drop: 0, hide: false }, 0.15);
  else this.shadow(actor, t, { drop: 0, hide: false }, A);
  return t + A;
}

/** The blanket of a bed comes over whoever lies down (pulled up after they settle). */
export function coverUp(this: BlockScene, furniture: string, at: number) {
  const c = this.furnitureOf.get(furniture)?.cover;
  if (!c) return;
  // Pulled up from the foot of the bed: in quickly, sliding into place.
  const x = this.xAt(furniture, at), foot = this.facing(furniture, at) ? 1 : -1;
  this.set(c, "x", Math.round(x + foot * 70 * this.furnitureOf.get(furniture)!.scale), at + 0.4, 0);
  this.set(c, "opacity", 1, at + 0.4, 0.12, "easeOut");
  this.set(c, "x", Math.round(x), at + 0.4, 0.45, "easeOut");
}

/** …and goes when the last one gets up. */
export function uncover(this: BlockScene, furniture: string, actor: string, at: number) {
  const c = this.furnitureOf.get(furniture)?.cover;
  const others = this.rests.some((r) => r.kind === "lie" && r.on === furniture && r.actor !== actor && r.t0 <= at && r.t1 > at);
  if (c && !others) this.set(c, "opacity", 0, at, 0.3, "easeIn");
}

/** A rig with a `tuck` pose control (poses `out` / `in`) tucks in to lie down or sleep. */
export function tucks(this: BlockScene, actor: string) {
  const c = (this.kit.characters[this.characterOf(actor)]?.controls as Record<string, { type: string; poses?: Record<string, unknown> }> | undefined)?.tuck;
  return c?.type === "pose" && !!c.poses?.in;
}

/** Eyes closed ("sleep" emotion) and floating Zzz until they get up. */
export function fallAsleep(this: BlockScene, actor: string, rest: { actor: string; sleep?: boolean }, at: number) {
  rest.sleep = true;
  if ((this.kit.characters[this.characterOf(actor)]?.controls as Record<string, { poses?: Record<string, unknown> }> | undefined)?.emotion?.poses?.sleep)
    this.push({ at: this.t(at + 0.4), actor, action: "pose", control: "emotion", value: "sleep", duration: 0.5 });
}

/** Zzz over every sleeper, one after the other, while they sleep. */
export function snores(this: BlockScene) {
  for (const r of this.rests.filter((x) => x.sleep)) {
    const end = Math.min(r.woke ?? r.t1, this.t1);
    // Tucked in: from the rig's `tuck` anchor, else just above the tucked body.
    const tuckAnchor = r.tuck && ((this.kit.characters[this.characterOf(r.actor)]?.anchors ?? {}) as Record<string, unknown>).tuck;
    for (let t = r.t0 + 0.9; t + 0.5 < end; t += 2.6) {
      if (!r.tuck || tuckAnchor) this.push({ at: this.t(t), action: "fx", type: "zzz", actor: r.actor, ...(tuckAnchor ? { anchor: "tuck" } : {}) });
      else this.push({ at: this.t(t), action: "fx", type: "zzz", x: Math.round(this.xAt(r.actor, t)), y: Math.round(this.groundY(r.actor, t) - (this.member(r.actor)?.rig.height ?? 200) * 0.35 * this.scaleOf(r.actor)) });
    }
  }
}

/** Trips and falls (standing), or falls off what they ride. */
export function fallDown(this: BlockScene, actor: string, at: number, side: "front" | "back") {
  if (this.ridingAt(actor, at)) return this.fall(actor, at, side);
  if (this.restAt(actor, at)) return this.issue("warning", `${actor} cannot fall: already sitting or lying`);
  this.knockDown(actor, at, side, this.facing(actor, at) ? 1 : -1, 0.4);
}

/** Stands back up: from furniture, a set seat, the ground or after a fall. */
export function getUp(this: BlockScene, actor: string, at: number) {
  const l = this.restAt(actor, at);
  if (!l) return this.issue("warning", `${actor} is not sitting or lying to get up`);
  l.t1 = at + 0.6;
  if (l.sleep) l.woke = at;
  if (l.kind === "lie" && l.on) this.uncover(l.on, actor, at);
  if (l.sleep && this.hasControl(actor, "emotion")) this.push({ at: this.t(at), actor, action: "pose", control: "emotion", value: "happy", duration: 0.3 });
  if (l.tuck) {
    this.push({ at: this.t(at), actor, action: "pose", control: "tuck", value: "out", duration: 0.4 });
    if (l.on && this.furnitureOf.has(l.on)) {
      this.push({ at: this.t(at + 0.3), actor, action: "mount", on: null, duration: 0.5 });
      this.slide(actor, this.xAt(l.on, at) + (this.facing(l.on, at) ? 1 : -1) * 60 * this.scaleOf(actor), at + 0.3, 0.5);
    } else this.set(actor, "y", Math.round(l.y ?? this.groundY(actor, at)), at + 0.2, 0.4, "sineInOut");
    return;
  }
  if (l.fold) {
    // A 2.5D rig that lay down in two moves gets up in two.
    l.t1 = this.foldUp(actor, at, l.fold);
    const neck = this.lying(actor, 1, "back").neck;
    this.bendNeck(actor, neck && { bone: neck.bone, rotation: 0 }, at, FOLD[1]);
    return;
  }
  this.shadow(actor, at, { drop: 0, hide: false }, 0.5);
  if (l.kind !== "sit") this.bendNeck(actor, this.lying(actor, 1, "back").neck && { bone: this.lying(actor, 1, "back").neck!.bone, rotation: 0 }, at, 0.5);
  if (l.kind === "fallen") {
    // The lying clip lets go as the body comes up.
    if (l.clip) {
      l.clip.duration = r3(Math.max(0.1, this.t(at) + 0.3 - (l.clip.at as number)));
      l.clip.fadeOut = 0.3;
    }
    this.set(actor, "rotation", 0, at, 0.6, "backOut");
    return this.set(actor, "y", Math.round(l.y ?? this.groundY(actor, at)), at, 0.6, "backOut");
  }
  // Off a seat seen from the side, a 2.5D rig rises over its feet: the hips up and forward, the feet where they were.
  const rig3 = this.member(actor)?.rig, sc = this.scaleOf(actor);
  const off = l.kind === "sit" && this.is3d(actor) && l.on && this.furnitureOf.has(l.on) && !l.seatFront && l.seatX !== undefined && l.hipY !== undefined && l.y !== undefined
    ? { dir: this.facing(l.on, at) ? 1 : -1, hip: this.hipOf(actor) } : undefined;
  const rise = off && { from: [l.seatX! - off.dir * off.hip[0] * sc, l.hipY! + Math.abs(off.hip[1]) * sc] as [number, number], to: [l.seatX! + off.dir * ((rig3?.legLength?.F ?? 80) / 2) * sc, l.y!] as [number, number], seatH: (l.y! - l.hipY!) / sc, dir: off.dir, dur: 0.5 };
  if (l.kind === "sit" && this.is3d(actor)) this.unsit3d(actor, at, rise || undefined);
  if (l.kind === "sit" && l.front && this.hasChain(actor, "handF") && (this.kit.characters[this.characterOf(actor)]?.meta as { sitFront?: { hands?: string } } | undefined)?.sitFront?.hands === "knees") {
    for (const side of ["F", "B"]) {
      this.push({ at: this.t(at), actor, action: "reach", chain: `hand${side}`, target: null, duration: 0.4 });
      this.set(actor, `bones.arm${side}2.squash`, 0, at, 0.4);
    }
    this.set(actor, "ik.handF.bend", 1, at + 0.4);
  }
  if (l.kind === "sit" && l.front) for (const side of ["F", "B"]) if (this.hasPart(actor, `lap${side}`)) this.set(actor, `parts.lap${side}.variant`, "off", at + 0.15);
  if (l.kind === "sit") for (const c of ["footF", "footB"]) if (this.hasChain(actor, c)) this.push({ at: this.t(at), actor, action: "reach", chain: c, target: null, duration: 0.45 });
  if (l.front) for (const b of ["legF1", "legF2", "legB1", "legB2"]) this.set(actor, `bones.${b}.squash`, 0, at, 0.45, "easeOut");
  if (l.on && this.furnitureOf.has(l.on)) {
    // Off the seat (or the bed), standing in front of it.
    const dir = this.facing(l.on, at) ? 1 : -1;
    this.push({ at: this.t(at), actor, action: "mount", on: null, duration: 0.5 });
    if (l.kind === "lie") this.set(actor, "rotation", 0, at, 0.5, "sineInOut");
    const rig = this.member(actor)?.rig;
    // (In front of their own seat; one who sat facing the camera stands right where they sat.)
    const x = (l.seatX ?? this.xAt(l.on, at)) + (l.seatFront ? 0 : dir * ((rig?.legLength?.F ?? 80) / 2) * this.scaleOf(actor));
    if (rise) {
      // (The mount's release carries the body there: the legs are solved along that path.)
      this.walks.push({ actor, t0: at, t1: at + 0.5, x0: this.xAt(actor, at), x1: x });
      this.set(actor, "x", Math.round(x), at, 0);
    } else this.slide(actor, x, at, 0.5);
  } else {
    this.set(actor, "y", Math.round(l.y ?? this.groundY(actor, at)), at, 0.5, "backOut");
    if (l.kind === "lie") this.set(actor, "rotation", 0, at, 0.6, "backOut");
  }
}
