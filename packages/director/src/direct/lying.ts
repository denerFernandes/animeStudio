/**
 * Lying, sleeping, falling down and getting up.
 */
import { FX_DURATIONS, type ToonDoc } from "@anime-studio/core";
import { drawnBounds } from "@anime-studio/kit";
import type { BlockScene } from "./scene";
import { r3, type Action } from "./shared";
import { seatAnchor } from "./sitting";

/**
 * Lies down face up on furniture (`bed` anchor, else `seat`), a set place (mark with `seat` and
 * `lie`) or the ground; head towards the back. A flat rig seen from the side turns to the camera for
 * it: its profile head, drawn straight ahead of the body, would stick up across it, muzzle in the
 * air. A rig with a lying clip lies side-on, as the clip draws it. `view`: another view to lie in.
 * Whoever sits there already lies down from their seat, without standing up first.
 */
export function lie(this: BlockScene, actor: string, on: string | null, at: number, sleep = false, view?: string) {
  if (this.ridingAt(actor, at)) return this.issue("error", `${actor} cannot lie down: riding then (dismount first)`);
  const rest = this.restAt(actor, at);
  if (rest?.kind === "lie" && samePlace(rest.on, on)) {
    if (sleep && !rest.sleep) {
      // (Lying in its own clip already: into the sleeping one, from its end — down already.)
      const clip = rest.clip && this.lyingClip(actor, true);
      if (clip && clip !== rest.clip!.clip) {
        const own = this.kit.characters[this.characterOf(actor)]!.clips![clip] as { duration: number };
        rest.clip = this.layDown(actor, clip, Math.max(at, rest.own?.down ?? at), 0.6);
        rest.clip.from = own.duration;
      }
      this.fallAsleep(actor, rest, at);
    }
    return;
  }
  const place = this.restPlace(actor, on, "lie");
  if (!place) return;
  // (Once they have settled on it.)
  const sat = rest?.kind === "sit" && rest.t1 === Infinity && samePlace(rest.on, on) ? rest : undefined;
  if (sat) sat.t1 = at = Math.max(at, sat.t0 + 0.6);
  else this.standUp(actor, at, 1.6);
  const seated = sat && { seat: sat.seat, seatX: sat.seatX, seatFront: sat.seatFront };
  // Characters with a way of their own do that instead: tucked in (a turtle into its shell, a
  // hedgehog curling up), or lying as their rig draws it (a four-legged animal, on its belly).
  const clip = this.tucks(actor) ? undefined : this.lyingClip(actor, sleep);
  // (Turned as they go down, once they are there; back to how they stood when they get up.)
  const before = this.viewAt(actor, at), to = view ?? (clip ? "profile" : before === "profile" ? "front" : before);
  const turned = !this.is3d(actor) && !this.tucks(actor) && to !== before && this.drawsView(actor, to) && this.drawsView(actor, before) ? { from: before, to } : undefined;
  if (this.tucks(actor) || clip) {
    const s = this.scaleOf(actor);
    // (Who sits there tucks in or lies down on their own seat — and goes to the `bed` from it.)
    const seat = sat && this.seatOf(actor, sat, at);
    let spot: [number, number] | undefined, mount: { on: string; anchor: string } | undefined;
    if ("furniture" in place) {
      const anchor = this.furniturePoint(place.furniture, "bed") ? "bed" : (seat?.mount?.anchor ?? "seat");
      spot = this.furniturePoint(place.furniture, anchor);
      if (!spot) return this.issue("error", `"${place.furniture}" has no "bed" or "seat" anchor to lie on`);
      mount = { on: place.furniture, anchor };
    } else if (place.x !== undefined) spot = seat?.spot ?? [place.x, this.groundY(actor, at) - place.h];
    if (!sat && spot && Math.abs(this.xAt(actor, at - 0.9) - spot[0]) > 30) at = Math.max(at, this.walk(actor, spot[0], at - 0.9, 0.8) + 0.1);
    const y = this.groundY(actor, at), up = spot && y - spot[1] > 1 ? spot : undefined;
    const r: BlockScene["rests"][number] = { actor, kind: "lie", on, t0: at, t1: Infinity, y, ...seated, ...(turned ? { turned } : {}) };
    if (turned) this.view(actor, turned.to, at);
    // Tucked in on the floor, then up onto the place in one hop; an animal gets up there and lies down.
    let t = at;
    if (this.tucks(actor)) {
      this.emptyHands(actor, at);
      [r.tuck, t] = [true, sat ? this.tuckSeated(actor, sat, at) : this.tuckTo(actor, "in", at)];
    } else if (sat) {
      this.offHips(actor, sat, at, 0.3);
      t = at + 0.3;
    }
    const from: [number, number] = seat?.spot ?? [this.xAt(actor, at), y];
    if (up && Math.hypot(up[0] - from[0], up[1] - from[1]) > 1) {
      if (seat?.mount) this.push({ at: this.t(t), actor, action: "mount", on: null, duration: 0 });
      this.hop(actor, from, up, t, 0.35);
      t += 0.35;
      this.set(actor, "scale", [r3(s * 1.08), r3(s * 0.9)], t, 0.06, "easeOut");
      this.set(actor, "scale", s, t + 0.06, 0.12, "sineInOut");
      if (mount) this.push({ at: this.t(t), actor, action: "mount", ...mount, point: [0, 0], duration: 0, facing: "own" });
    }
    if (mount) this.coverUp(mount.on, t);
    if (clip) r.clip = this.layDown(actor, clip, t);
    r.own = { down: t, ...(up ? { up } : {}) };
    this.rests.push(r);
    if (sleep) this.fallAsleep(actor, r, at);
    return;
  }
  const rig = this.member(actor)?.rig;
  const s = this.scaleOf(actor);
  const hip = this.hipOf(actor);
  // The back rests on the surface, not the spine: about half the body's depth.
  const back = this.depthOf(actor, "back");
  let stand: number | undefined;
  if ("furniture" in place) {
    // With a `pillow` anchor the head goes on it (any body length); else the hips go on `bed` / `seat`.
    const head = ((this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, { at: [number, number] }>).head?.at;
    const anchor = this.furniturePoint(place.furniture, "pillow") && head ? "pillow" : this.furniturePoint(place.furniture, "bed") ? "bed" : seatAnchor(sat?.seat ?? 0);
    const bed = this.furniturePoint(place.furniture, anchor);
    if (!bed) return this.issue("error", `"${place.furniture}" has no "bed" or "seat" anchor to lie on`);
    // (On a plain seat, back the way they sit.)
    const dir = this.facing(sat && anchor.startsWith("seat") ? actor : place.furniture, at) ? 1 : -1;
    if (!sat && Math.abs(this.xAt(actor, at - 0.9) - bed[0]) > 30) at = Math.max(at, this.walk(actor, bed[0], at - 0.9, 0.8) + 0.1);
    this.face(actor, dir > 0 ? "right" : "left", at);
    const g = this.lying(actor, dir, "back");
    // On the pillow: the back of the head; on the bed: the back at the hips.
    const point: [number, number] = anchor === "pillow" ? [g.head[0] + g.normal[0] * back, g.head[1] + g.normal[1] * back] : g.contact;
    if (sat) this.unseat(actor, sat, at, 0.45, { feet: false });
    if (this.is3d(actor)) {
      const settled = this.foldDown(actor, at, g.rotation, dir, g.neck, { on: place.furniture, anchor, point });
      this.coverUp(place.furniture, settled - 0.5);
      const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y: this.groundY(actor, at), ...seated, fold: { rotation: g.rotation, dir, mount: { on: place.furniture, anchor, point } } };
      this.rests.push(r);
      if (sleep) this.fallAsleep(actor, r, settled - 0.4);
      return;
    }
    if (turned) this.view(actor, turned.to, at);
    this.set(actor, "rotation", g.rotation, at, 0.6, "sineInOut");
    if (sat) this.legsAlong(actor, this.seatOf(actor, sat, at).spot, bed, point, g.rotation, dir, at, 0.6);
    this.bendNeck(actor, g.neck, at, 0.6);
    this.push({ at: this.t(at), actor, action: "mount", on: place.furniture, anchor, point, duration: 0.6 });
    this.shadow(actor, at, { hide: true }, 0.4);
    this.coverUp(place.furniture, at);
  } else {
    const dir = this.facing(actor, at) ? 1 : -1;
    const g = this.lying(actor, dir, "back");
    // Rotated about the feet, the back (at the hips) must land on the place.
    if (place.x !== undefined && !sat) {
      const x = place.x - g.offset[0];
      if (Math.abs(this.xAt(actor, at - 0.9) - x) > 30) at = Math.max(at, this.walk(actor, x, at - 0.9, 0.8) + 0.1);
      this.face(actor, dir > 0 ? "right" : "left", at);
    }
    const y = this.groundY(actor, at), flat = Math.round(y - place.h - g.offset[1]);
    // (From a seat the hips stay where they are: the body lies back from them, the feet ahead.)
    const back = sat && this.lainBack(actor, at, g.rotation, dir, flat, y);
    if (sat) this.unseat(actor, sat, at, 0.45, { feet: false });
    if (this.is3d(actor)) {
      const lain = back ?? { x: this.xAt(actor, at), y: flat, floor: y };
      const settled = this.foldDown(actor, at, g.rotation, dir, g.neck, lain);
      const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y, fold: { rotation: g.rotation, dir, ground: lain } };
      this.rests.push(r);
      if (sleep) this.fallAsleep(actor, r, settled - 0.4);
      return;
    }
    if (turned) this.view(actor, turned.to, at);
    if (back) {
      stand = back.stand;
      this.legsAlong(actor, [back.stand + hip[0] * dir * s, this.seatedY(actor, sat!, at) + hip[1] * s], [back.x, back.y], [0, 0], g.rotation, dir, at, 0.6);
      this.walks.push({ actor, t0: at, t1: at + 0.6, x0: back.stand, x1: back.x });
      // (Sitting, the hips are lower than the back is thick: they come up by that much on the way.)
      const low = this.seatedY(actor, sat!, at) - this.foldAt(actor, back, g.rotation, dir, 0)[1];
      for (let k = 1; k <= 6; k++) {
        const u = (1 - Math.cos((k / 6) * Math.PI)) / 2, p = this.foldAt(actor, back, g.rotation, dir, g.rotation * u), t = at + (k - 1) * 0.1;
        this.set(actor, "x", p[0], t, 0.1, "linear");
        this.set(actor, "y", Math.round(p[1] + low * (1 - u)), t, 0.1, "linear");
        this.set(actor, "rotation", r3(g.rotation * u), t, 0.1, "linear");
      }
    } else {
      this.set(actor, "rotation", g.rotation, at, 0.6, "sineInOut");
      this.set(actor, "y", flat, at, 0.6, "sineInOut");
    }
    this.bendNeck(actor, g.neck, at, 0.6);
    this.shadow(actor, at, { hide: true }, 0.4);
  }
  const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y: this.groundY(actor, at), ...seated, ...(stand !== undefined ? { stand } : {}), ...(turned ? { turned } : {}) };
  this.rests.push(r);
  if (sleep) this.fallAsleep(actor, r, at);
}

/** Whether two places to rest on are the same one (nothing and `"ground"` are both the ground). */
export function samePlace(a: string | null, b: string | null) {
  return (a || "ground") === (b || "ground");
}

/** Where someone told to lie down with no place given does: where they sit or lie already — unless it is only a seat —, else on the ground. */
export function lyingWhere(this: BlockScene, actor: string, at: number): string | null {
  const rest = this.restAt(actor, at);
  if (!rest || rest.kind === "fallen" || rest.t1 !== Infinity || !rest.on) return null;
  return this.furnitureOf.has(rest.on) || this.setDef.marks[rest.on]?.lie ? rest.on : null;
}

/** Where someone sits: the point under their hips and, on furniture, the anchor of their seat. */
export function seatOf(this: BlockScene, actor: string, sat: BlockScene["rests"][number], at: number): { spot: [number, number]; mount?: { on: string; anchor: string } } {
  if (sat.on && this.furnitureOf.has(sat.on)) {
    const anchor = seatAnchor(sat.seat ?? 0);
    return { spot: this.furniturePoint(sat.on, anchor)!, mount: { on: sat.on, anchor } };
  }
  const h = (sat.on && this.setDef.marks[sat.on]?.seat) || 0;
  return { spot: [this.xAt(actor, at), this.groundY(actor, at) - h] };
}

/** How far down the body's origin (its feet, standing) is while they sit on the ground or on a seat of the set: under it, the hips on the seat. */
export function seatedY(this: BlockScene, actor: string, sat: BlockScene["rests"][number], at: number) {
  const { spot } = this.seatOf(actor, sat, at), hip = Math.abs(this.hipOf(actor)[1]) * this.scaleOf(actor);
  return Math.round(spot[1] + hip * (spot[1] < this.groundY(actor, at) ? 1 : 0.9));
}

/** From sitting on the hips to resting on the feet of the drawing — the underside of a shell, an animal's belly — on the same seat. */
export function offHips(this: BlockScene, actor: string, sat: BlockScene["rests"][number], at: number, dur: number) {
  const { spot, mount } = this.seatOf(actor, sat, at);
  this.unseat(actor, sat, at, dur);
  if (mount) {
    this.push({ at: this.t(at), actor, action: "mount", ...mount, point: [0, 0], duration: dur, facing: "own" });
    this.walks.push({ actor, t0: at, t1: at + 0.01, x0: this.xAt(actor, at), x1: spot[0] });
    this.set(actor, "x", Math.round(spot[0]), at + dur);
  }
  this.set(actor, "y", Math.round(spot[1]), mount ? at + dur : at, mount ? 0 : dur, "sineInOut");
  this.shadow(actor, at, { drop: 0, hide: false }, dur);
}

/**
 * Tucks in where they sit. The hips stay on the seat while the body comes down to the height of the
 * shell, which is there in its place the next moment. Returns when it is done.
 */
export function tuckSeated(this: BlockScene, actor: string, sat: BlockScene["rests"][number], at: number): number {
  if (!this.tuckSwaps(actor)) {
    this.offHips(actor, sat, at, 0.3);
    return this.tuckTo(actor, "in", at);
  }
  const { spot, mount } = this.seatOf(actor, sat, at);
  // (What shows over the seat is what is over the hips; on the ground the body's origin is under it.)
  const hip = Math.abs(this.hipOf(actor)[1]), over = Math.max(0.3, 1 - hip / Math.max(1, this.member(actor)?.rig.height ?? 200));
  const low = Math.min(1, this.tuckedHeight(actor, at) / over);
  if (!mount) this.set(actor, "y", Math.round(spot[1] + (this.seatedY(actor, sat, at) - spot[1]) * low), at, 0.16, "easeIn");
  const end = this.tuckTo(actor, "in", at, low);
  this.offHips(actor, sat, at + 0.16, 0);
  return end;
}

/**
 * Where someone who sits (on the ground, on a seat of the set) lies once they have lain back: the
 * hips stay, so the body's origin, at the feet, goes ahead of them. `stand`: where they sat.
 */
export function lainBack(this: BlockScene, actor: string, at: number, R: number, dir: number, y: number, floor: number) {
  const x = this.xAt(actor, at);
  return { x: Math.round(x - this.foldAt(actor, { x: 0, y, floor }, R, dir, 0)[0]), y, floor, stand: Math.round(x) };
}

/**
 * The feet of a flat rig that lies back from sitting: along the ground or up onto the seat to where
 * they end, straight out from the hips (`point`, a point of the drawing, on the scene point `on`,
 * turned by `R`) — never down through what the body lies on, as legs that just straighten would go.
 * Feet that are behind the hips (`hips`, scene px; they turned round since they sat down) would pass
 * under them there, and the leg folded up on itself go round: those legs do just straighten.
 */
export function legsAlong(this: BlockScene, actor: string, hips: [number, number], on: [number, number], point: [number, number], R: number, dir: number, at: number, dur: number) {
  const s = this.scaleOf(actor), a = (R * Math.PI) / 180, skeleton = this.kit.characters[this.characterOf(actor)]!.skeleton as { id: string; from?: [number, number]; to?: [number, number] }[];
  for (const side of ["F", "B"]) {
    const foot = skeleton.find((b) => b.id === `foot${side}`)?.from ?? skeleton.find((b) => b.id === `leg${side}2`)?.to;
    if (!foot || !this.hasChain(actor, `foot${side}`)) continue;
    const x = (foot[0] - point[0]) * dir * s, y = (foot[1] - point[1]) * s;
    const to = [Math.round(on[0] + x * Math.cos(a) - y * Math.sin(a)), Math.round(on[1] + x * Math.sin(a) + y * Math.cos(a))];
    const from = this.script.filter((k) => k.action === "reach" && k.actor === actor && k.chain === `foot${side}` && k.at <= this.t(at)).pop()?.target as number[] | null | undefined;
    if (from) {
      // How close to the hips the way there goes, and how far along it.
      const d = [to[0] - from[0], to[1] - from[1]], u = Math.min(1, ((hips[0] - from[0]) * d[0] + (hips[1] - from[1]) * d[1]) / Math.max(1, d[0] ** 2 + d[1] ** 2));
      const near = Math.hypot(from[0] + d[0] * u - hips[0], from[1] + d[1] * u - hips[1]), leg = (this.member(actor)?.rig.legLength?.[side as "F" | "B"] ?? Math.abs(this.hipOf(actor)[1])) * s;
      if (u > 0.05 && near < 0.5 * leg) {
        this.push({ at: this.t(at), actor, action: "reach", chain: `foot${side}`, target: null, duration: dur });
        continue;
      }
    }
    this.push({ at: this.t(at), actor, action: "reach", chain: `foot${side}`, target: to, duration: dur });
    this.push({ at: this.t(at + dur), actor, action: "reach", chain: `foot${side}`, target: null, duration: 0.15 });
  }
}

/** How long a 2.5D rig takes to sit down where it will lie (`FOLD[0]`) and to lie back (`FOLD[1]`), s. */
const FOLD = [0.5, 0.6] as const;
type Lain = { on: string; anchor: string; point: [number, number] } | { x: number; y: number; floor: number; /** Where they sat before lying back, and stand up again (default `x`). */ stand?: number };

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
 * and the body's lean (forward over the feet on the way). Standing somewhere else than where the feet
 * lie (`lain.stand`), the feet go there on the way.
 */
export function squatKeys(this: BlockScene, actor: string, lain: { x: number; y: number; floor: number; stand?: number }, R: number, dir: number, n = 6) {
  const s = this.scaleOf(actor), L = this.member(actor)?.rig.legLength?.F ?? Math.abs(this.hipOf(actor)[1]) * 0.9, l = L / 2;
  const end = this.foldAt(actor, lain, R, dir, 0), x0 = lain.stand ?? lain.x, deg = 180 / Math.PI;
  return Array.from({ length: n }, (_, i) => {
    const w = (1 - Math.cos((Math.PI * (i + 1)) / n)) / 2, down = 1 - (1 - w) ** 2, back = w * w;
    const x = x0 + (end[0] - x0) * back, y = lain.floor + (end[1] - lain.floor) * down;
    // (The ankle from the hip: ahead by what the hips went back, below by what is left of the height.)
    const F = (-(x - (x0 + (lain.x - x0) * w)) * dir) / s, D = L - (y - lain.floor) / s, d = Math.min(Math.hypot(F, D), L);
    const phi = Math.atan2(F, D) * deg, beta = Math.acos(d / (2 * l)) * deg;
    const last = i === n - 1;
    return { w, x: Math.round(x), y: Math.round(y), leg1: last ? -90 : r3(-(phi + beta)), leg2: last ? 0 : r3(2 * beta), foot: r3(-70 * w ** 3), lean: r3(-14 * Math.sin(Math.PI * w)) };
  });
}

/**
 * A 2.5D rig lies down the way people do, not like a falling plank: it sits down where its hips
 * will rest — on the ground a squat, the feet planted, the legs then out along the floor; on a bed
 * the legs swing up onto it — then lies back, the torso turning round the hips while the legs stay
 * flat. Someone who sits there already (`lain.stand`) only lies back. Returns when it has settled.
 */
export function foldDown(this: BlockScene, actor: string, at: number, R: number, dir: number, neck: { bone: string; rotation: number; spread?: number } | undefined, lain: Lain): number {
  const ground = !("on" in lain), sat = !("on" in lain) && lain.stand !== undefined, A = sat ? 0.3 : ground ? FOLD[0] + 0.25 : FOLD[0], B = FOLD[1], N = 4;
  for (const side of ["F", "B"]) if (this.hasChain(actor, `foot${side}`)) this.set(actor, `ik.foot${side}.mix`, 0, at, 0.1);
  if (!("on" in lain) && lain.stand !== undefined) {
    // (The legs out along the floor, then back.)
    const p = this.foldAt(actor, lain, R, dir, 0);
    this.walks.push({ actor, t0: at, t1: at + A + B, x0: lain.stand, x1: lain.x });
    this.set(actor, "x", p[0], at, A);
    this.set(actor, "y", p[1], at, A);
    for (const side of ["F", "B"]) {
      this.set(actor, `bones.leg${side}1.rotation`, -90, at, A);
      this.set(actor, `bones.leg${side}2.rotation`, 0, at, A);
      if (this.hasBone(actor, `foot${side}`)) this.set(actor, `bones.foot${side}.rotation`, -70, at, A);
    }
  } else if (!("on" in lain)) {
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
    const x = lain.stand ?? lain.x;
    if (x !== lain.x) this.walks.push({ actor, t0: at, t1: t + A, x0: lain.x, x1: x });
    const back = [...keys.slice(0, -1).reverse(), { x, y: lain.floor, leg1: 0, leg2: 0, foot: 0, lean: 0 }];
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

/**
 * Whether tucking in changes the drawing (parts hidden or shown, another variant: a shell for a whole
 * turtle) instead of folding the limbs. Such a pose cannot be eased into: half way there both
 * drawings would be see-through.
 */
export function tuckSwaps(this: BlockScene, actor: string) {
  const poses = (this.kit.characters[this.characterOf(actor)]?.controls as Record<string, { poses?: Record<string, object> }> | undefined)?.tuck?.poses ?? {};
  return Object.values(poses).some((p) => Object.keys(p).some((ch) => /^parts\..+\.(opacity|variant)$/.test(ch)));
}

/** How high the tucked drawing is, as a share of the standing one (measured as drawn, in the actor's view). */
export function tuckedHeight(this: BlockScene, actor: string, abs: number): number {
  const character = this.characterOf(actor), view = this.viewAt(actor, abs), key = `${character}|${view}`;
  let share = this.tuckShares.get(key);
  if (share === undefined) {
    const top = (tuck: string) => -(drawnBounds(this.kit.characters[character] as ToonDoc, view, { controls: { tuck } })?.[1] ?? -1);
    this.tuckShares.set(key, (share = Math.min(1, Math.max(0.25, top("in") / Math.max(1, top("out"))))));
  }
  return share;
}

/**
 * Tucks in or comes out, where they are. Limbs that fold, fold. A drawing that changes, changes at
 * once, as high as the other at that moment: in, the body squashes down to the height of the shell;
 * out, it pops up from it, a little past its height, and settles. `low`: the share of its own height
 * it comes down to, when that is not the shell's to the whole body. Returns when it is done.
 */
export function tuckTo(this: BlockScene, actor: string, value: "in" | "out", at: number, low?: number): number {
  const pose = (t: number, duration: number) => this.push({ at: this.t(t), actor, action: "pose", control: "tuck", value, duration });
  if (!this.tuckSwaps(actor)) {
    pose(at, 0.3);
    return at + 0.3;
  }
  low ??= this.tuckedHeight(actor, at);
  const { base } = this.scaleAt(actor, at), wide = 1 + (1 - low) * 0.3;
  const size = (w: number, h: number, t: number, dur: number, ease?: string) => this.set(actor, "scale", [r3(base[0] * w), r3(base[1] * h)], t, dur, ease);
  // (A pair from here on: a number would step to a pair instead of easing into it.)
  size(1, 1, at - 0.002, 0);
  if (value === "in") {
    size(wide, low, at, 0.16, "easeIn");
    pose(at + 0.16, 0);
    size(1, 1, at + 0.162, 0);
    size(1.05, 0.93, at + 0.164, 0.06, "easeOut");
    size(1, 1, at + 0.224, 0.1, "sineInOut");
    return at + 0.324;
  }
  size(1.05, 0.93, at, 0.06, "easeOut");
  pose(at + 0.06, 0);
  size(wide, low * 0.93, at + 0.062, 0);
  size(0.96, 1.05, at + 0.064, 0.14, "easeOut");
  size(1, 1, at + 0.204, 0.09, "sineInOut");
  return at + 0.294;
}

/** One hop from a scene point to another (up onto a seat, down off it): a little over the higher of the two, rising and falling as things fall. */
export function hop(this: BlockScene, actor: string, from: [number, number], to: [number, number], at: number, dur: number) {
  const top = Math.min(from[1], to[1]) - 40 * this.scaleOf(actor);
  const rise = Math.sqrt(from[1] - top), up = (dur * rise) / (rise + Math.sqrt(to[1] - top));
  this.walks.push({ actor, t0: at, t1: at + dur, x0: from[0], x1: to[0] });
  this.set(actor, "x", Math.round(to[0]), at, dur, "linear");
  this.set(actor, "y", Math.round(top), at, up, "sineOut");
  this.set(actor, "y", Math.round(to[1]), at + up, dur - up, "sineIn");
}

/** The clip a rig lies down with, if it draws one: `sleep` to sleep (else `lie`), `lie` to lie. */
export function lyingClip(this: BlockScene, actor: string, sleep: boolean): string | undefined {
  return (sleep ? ["sleep", "lie"] : ["lie"]).find((c) => this.hasClip(actor, c));
}

/** Plays a lying clip and stays on its last pose until they get up (`getUp` ends it). */
export function layDown(this: BlockScene, actor: string, clip: string, at: number, fadeIn = 0): Action {
  const a: Action = { at: this.t(at), actor, action: "play", clip, loop: false, duration: r3(Math.max(0.5, this.t1 - at + 0.5)), fadeIn, fadeOut: 0.3 };
  this.push(a);
  return a;
}

/** Eyes closed ("sleep" emotion) and floating Zzz until they get up. */
export function fallAsleep(this: BlockScene, actor: string, rest: BlockScene["rests"][number], at: number) {
  rest.sleep = true;
  rest.slept = at;
  if ((this.kit.characters[this.characterOf(actor)]?.controls as Record<string, { poses?: Record<string, unknown> }> | undefined)?.emotion?.poses?.sleep)
    this.push({ at: this.t(at + 0.4), actor, action: "pose", control: "emotion", value: "sleep", duration: 0.5 });
}

/**
 * Zzz over every sleeper, one after the other, while they sleep. They stop when the snoring does — a
 * `quiet` beat, waking up —, the last one cut short to be gone by then, and start again with it.
 */
export function snores(this: BlockScene) {
  for (const r of this.rests.filter((x) => x.sleep)) {
    const woke = r.woke ?? r.t1;
    // Tucked in: from the rig's `tuck` anchor, else just above the tucked body.
    const tuckAnchor = r.tuck && ((this.kit.characters[this.characterOf(r.actor)]?.anchors ?? {}) as Record<string, unknown>).tuck;
    // From when the eyes are shut; between the silences.
    const spans: [number, number][] = [];
    let from = (r.slept ?? r.t0) + 0.9;
    for (const q of this.quiets.filter((q) => q.actor === r.actor && q.t1 > from && q.t0 < woke).sort((a, b) => a.t0 - b.t0)) {
      if (q.t0 > from) spans.push([from, q.t0]);
      from = Math.max(from, q.t1);
    }
    if (from < woke) spans.push([from, woke]);
    for (const [a, end] of spans) for (let t = a; t + 0.5 < Math.min(end, this.t1); t += 2.6) {
      const cut = t + FX_DURATIONS.zzz > end ? { duration: r3(end - t) } : {};
      if (!r.tuck || tuckAnchor) this.push({ at: this.t(t), action: "fx", type: "zzz", actor: r.actor, ...(tuckAnchor ? { anchor: "tuck" } : {}), ...cut });
      else this.push({ at: this.t(t), action: "fx", type: "zzz", ...cut, x: Math.round(this.xAt(r.actor, t)), y: Math.round(this.groundY(r.actor, t) - (this.member(r.actor)?.rig.height ?? 200) * 0.35 * this.scaleOf(r.actor)) });
    }
  }
}

/** Trips and falls (standing), or falls off what they ride. */
export function fallDown(this: BlockScene, actor: string, at: number, side: "front" | "back") {
  if (this.ridingAt(actor, at)) return this.fall(actor, at, side);
  if (this.restAt(actor, at)) return this.issue("warning", `${actor} cannot fall: already sitting or lying`);
  this.knockDown(actor, at, side, this.facing(actor, at) ? 1 : -1, 0.4);
}

/**
 * Who turned to another view to lie down turns back to how they stood, at `t` of a getting up that
 * starts at `at` — unless a beat turned them since, or turns them before that.
 */
export function unturn(this: BlockScene, actor: string, rest: BlockScene["rests"][number], at: number, t: number) {
  if (!rest.turned || this.viewAt(actor, at) !== rest.turned.to) return;
  const n = this.script.length;
  this.view(actor, rest.turned.from, t);
  for (const a of this.script.slice(n)) this.turnBack.add(a);
  this.views[this.views.length - 1].back = true;
}

/** Stands back up: from furniture, a set seat, the ground or after a fall. */
export function getUp(this: BlockScene, actor: string, at: number) {
  const l = this.restAt(actor, at);
  if (!l) return this.issue("warning", `${actor} is not sitting or lying to get up`);
  // (Still getting there — into the shell, up onto the sofa: that ends first.)
  at = Math.max(at, l.own?.down ?? at);
  l.t1 = at + 0.6;
  if (l.sleep) l.woke = at;
  if (l.kind === "lie" && l.on) this.uncover(l.on, actor, at);
  if (l.sleep && this.hasControl(actor, "emotion")) this.push({ at: this.t(at), actor, action: "pose", control: "emotion", value: "happy", duration: 0.3 });
  if (l.own) {
    // Lying in a way of their own: off the place first, in one hop, still tucked in (never standing
    // on top of it), then out — an animal stands up as it goes.
    const y = l.y ?? this.groundY(actor, at), up = l.own.up;
    if (l.clip) {
      l.clip.duration = r3(Math.max(0.1, this.t(at) + 0.3 - (l.clip.at as number)));
      l.clip.fadeOut = 0.3;
    }
    let t = at;
    if (up) {
      const seat = l.on && this.furnitureOf.has(l.on) ? l.on : undefined;
      if (seat) this.push({ at: this.t(at), actor, action: "mount", on: null, duration: 0 });
      this.hop(actor, up, [seat ? (l.seatX ?? this.xAt(seat, at)) + (l.seatFront ? 0 : (this.facing(seat, at) ? 1 : -1) * 60 * this.scaleOf(actor)) : (l.stand ?? up[0]), y], at, 0.3);
      t += 0.3;
      if (!l.tuck) this.touchDown(actor, t);
    }
    l.t1 = l.tuck ? this.tuckTo(actor, "out", t) : t + 0.3;
    this.unturn(actor, l, at, l.t1);
    return;
  }
  // (Once the body is nearly upright: off a bed it comes up slower than off the ground.)
  this.unturn(actor, l, at, at + (l.on && this.furnitureOf.has(l.on) ? 0.4 : 0.25));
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
  if (l.kind === "sit") this.unseat(actor, l, at, 0.45, { rise });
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
    // (Who lay back from sitting there gets their feet under them where they sat.)
    if (l.stand !== undefined) this.slide(actor, l.stand, at, 0.5);
  }
}
