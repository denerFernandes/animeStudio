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
    this.set(actor, "rotation", g.rotation, at, 0.6, "sineInOut");
    // On the pillow: the back of the head; on the bed: the back at the hips.
    const point: [number, number] = anchor === "pillow" ? [g.head[0] + g.normal[0] * back, g.head[1] + g.normal[1] * back] : g.contact;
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
    this.set(actor, "rotation", g.rotation, at, 0.6, "sineInOut");
    this.set(actor, "y", Math.round(y - place.h - g.offset[1]), at, 0.6, "sineInOut");
    this.bendNeck(actor, g.neck, at, 0.6);
    this.shadow(actor, at, { hide: true }, 0.4);
  }
  const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y: this.groundY(actor, at) };
  this.rests.push(r);
  if (sleep) this.fallAsleep(actor, r, at);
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
    const end = Math.min(r.t1, this.t1);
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
  if (l.kind === "sit" && this.is3d(actor)) this.unsit3d(actor, at);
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
    this.slide(actor, this.xAt(l.on, at) + dir * ((rig?.legLength?.F ?? 80) / 2) * this.scaleOf(actor), at, 0.5);
  } else {
    this.set(actor, "y", Math.round(l.y ?? this.groundY(actor, at)), at, 0.5, "backOut");
    if (l.kind === "lie") this.set(actor, "rotation", 0, at, 0.6, "backOut");
  }
}
