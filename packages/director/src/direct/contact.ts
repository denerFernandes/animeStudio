/**
 * Contact between actors: hits, giving, high fives, hugs, carrying someone.
 */
import type { BlockScene } from "./scene";
import { r3 } from "./shared";
import { closest } from "./vocabulary";

/**
 * A punch: the attacker dashes in (speed lines), punches; impact frames, a burst, a jolt; the
 * target is thrown back spinning and lands on the back (inside the set), dizzy — or, with `ko`,
 * knocked out (a ghost floats up, "K.O.").
 */
export function hit(this: BlockScene, attacker: string, target: string, at: number, o: { ko?: boolean; until?: number } = {}) {
  if (!this.present.includes(target)) return this.issue("error", `${attacker} cannot hit "${target}": not in block "${this.block.id}"${closest(target, this.present)}`);
  // (Carried on someone's back, the target is where the carrier is.)
  const carried = this.carriedAt(target, at);
  const xa = this.xAt(attacker, at), xv = carried ? this.xAt(carried.vehicle, at) : this.xAt(target, at);
  const dir = xv >= xa ? 1 : -1;
  const A = this.member(attacker)!.rig, V = this.member(target)!.rig;
  const sa = this.scaleOf(attacker), sv = this.scaleOf(target);
  const close = xv - dir * 0.5 * (A.extent.front * sa + V.extent.back * sv);
  let t = at;
  this.face(attacker, dir > 0 ? "right" : "left", at);
  if (Math.abs(close - xa) > 40) {
    const dash = 0.35;
    this.walk(attacker, close, at, dash, { clip: this.hasClip(attacker, "run") ? "run" : "walk", ease: "easeIn" });
    this.push({ at: this.t(at), action: "fx", type: "speedLines", duration: dash + 0.1, angle: dir > 0 ? 0 : 180 });
    this.sfx("dash", at);
    t = at + dash;
  }
  if (this.hasClip(attacker, "punch")) this.play(attacker, "punch", t, 0.9, { fadeIn: 0.05 });
  const hitT = t + 0.28;
  this.closeOK.push({ a: attacker, b: target, t0: at - 0.2, t1: hitT + 1.4 });
  // The hit.
  this.push({ at: this.t(hitT), action: "fx", type: "impactFrame", duration: 0.12 });
  this.sfx("hit", hitT);
  this.push({ at: this.t(hitT), action: "fx", type: "burst", actor: target, duration: 0.35, scale: 1.2 });
  this.push({ at: this.t(hitT), action: "shake", duration: 0.8, amount: 20, frequency: 22 });
  // Sitting, lying, down already or riding: knocked off that first (never thrown while still on a
  // seat, nor one fall stacked on another).
  this.dropOff(target, hitT, 0.3);
  this.standUp(target, hitT, 0.4);
  if (this.hasControl(target, "emotion")) this.push({ at: this.t(hitT), actor: target, action: "pose", control: "emotion", value: "scared", duration: 0.05 });
  // Thrown back, spinning, onto the back — kept inside the set.
  const facing = this.facing(target, hitT) ? 1 : -1;
  const g = this.lying(target, facing, "back");
  const [bx0, , bx1] = this.setDef.bounds ?? [0, 0, this.kit.width ?? 1920, 0];
  const height = V.height * sv;
  const land = Math.max(bx0 + height * 0.8, Math.min(bx1 - height * 0.8, xv + dir * height * 0.9));
  const y = this.groundY(target, hitT);
  const fly = 0.85;
  // The limbs fly with the body (`knocked`, held until the landing) and lie in the K.O. pose.
  const lyingClip = this.knockedLimbs(target, hitT, fly);
  this.slide(target, land, hitT, fly);
  this.set(target, "y", Math.round(y - height * 0.6), hitT, fly * 0.4, "easeOut");
  this.set(target, "y", Math.round(y - g.offset[1]), hitT + fly * 0.4, fly * 0.6, "easeIn");
  this.set(target, "rotation", r3(g.rotation + (g.rotation > 0 ? 360 : -360)), hitT, fly, "easeOut");
  this.set(target, "rotation", g.rotation, hitT + fly + 0.001, 0);
  this.bendNeck(target, g.neck, hitT + fly, 0.2);
  this.shadow(target, hitT, { hide: true }, 0.2);
  this.rests.push({ actor: target, kind: "fallen", on: null, t0: hitT, t1: Infinity, y, ...(lyingClip ? { clip: lyingClip } : {}) });
  if (this.anticipation > 0) this.squash(target, hitT + fly, { ...g, dir: facing, y });
  this.push({ at: this.t(hitT + fly), action: "fx", type: "dust", actor: target, anchor: "origin", scale: 2 });
  this.push({ at: this.t(hitT + fly), action: "fx", type: "stars", actor: target, scale: 1.3 });
  this.push({ at: this.t(hitT + fly), action: "shake", duration: 0.4, amount: 10, frequency: 22 });
  this.sfx("land", hitT + fly);
  if (o.ko) {
    const poses = ((this.kit.characters[this.characterOf(target)]?.controls as Record<string, { poses?: Record<string, unknown> }> | undefined)?.emotion?.poses) ?? {};
    if (poses.dead || poses.sleep) this.push({ at: this.t(hitT + fly + 0.3), actor: target, action: "pose", control: "emotion", value: poses.dead ? "dead" : "sleep", duration: 0.05 });
    this.push({ at: this.t(hitT + 0.05), action: "fx", type: "caption", text: "K.O.", style: "ko", duration: 1.3 });
    this.push({ at: this.t(hitT + fly + 0.6), action: "fx", type: "ghost", actor: target, anchor: "origin", duration: 3.5 });
  }
}

/** Comes (or stays) within `gap` of someone, facing them; returns the time they stand there. */
export function approach(this: BlockScene, actor: string, other: string, gap: number, at: number) {
  const xo = this.xAt(other, at), xa = this.xAt(actor, at);
  const side = xa <= xo ? -1 : 1;
  const x = xo + side * gap;
  // They walk over from the beat's moment; the interaction happens when they get there.
  let t = at;
  if (Math.abs(xa - x) > 20) {
    // At most 1.6 s: running when it is far.
    const walkSpeed = (this.member(actor)?.speed?.walk ?? 170) * this.scaleOf(actor);
    const dur = Math.min(1.6, Math.max(0.5, Math.abs(xa - x) / walkSpeed));
    const fast = Math.abs(xa - x) / dur > walkSpeed * 1.4 && this.hasClip(actor, "run");
    this.walk(actor, x, at, dur, { clip: fast ? "run" : "walk" });
    t = at + dur;
  }
  this.face(actor, side < 0 ? "right" : "left", t);
  this.face(other, side < 0 ? "left" : "right", t);
  return t;
}

export function shoulderHeight(this: BlockScene, actor: string) {
  const rig = this.member(actor)?.rig;
  return Math.abs(rig?.shoulder.F[1] ?? -120) * this.scaleOf(actor);
}

/** Hands a held prop to someone: both reach out, the prop changes hands between them. */
export function give(this: BlockScene, giver: string, to: string, prop: string, at: number) {
  if (!this.present.includes(to)) return this.issue("error", `${giver} cannot give to "${to}": not in block "${this.block.id}"${closest(to, this.present)}`);
  const st = this.propStates.get(prop);
  if (!st?.heldBy.some((h) => h.actor === giver && h.t1 === Infinity)) return this.issue("error", `${giver} cannot give "${prop}": not holding it`);
  const gap = this.pairGap(giver, to) * 0.95;
  const from = at;
  at = this.approach(giver, to, gap, at);
  this.closeOK.push({ a: giver, b: to, t0: from - 0.2, t1: at + 2 });
  const mid = (this.xAt(giver, at) + this.xAt(to, at)) / 2;
  const y = this.groundY(giver, at) - Math.min(this.shoulderHeight(giver), this.shoulderHeight(to)) * 0.82;
  // The giver reaches out with the hand that holds it; a hung prop is taken hanging, in the
  // receiver's far hand when it is free (the near one stays free).
  const side: "F" | "B" = this.hangOf(prop) ? this.hangSide(to, at + 0.5, prop) : "F";
  const chainOf = (actor: string, sd: string) => (this.hasChain(actor, `hand${sd}`) ? `hand${sd}` : "handF");
  for (const [actor, hand] of [[giver, chainOf(giver, this.hand(prop, at).side)], [to, chainOf(to, side)]] as const)
    if (this.hasChain(actor, hand)) {
      this.reach(actor, hand, [Math.round(mid), Math.round(y)], at, 0.4);
      this.reach(actor, hand, null, at + 1.1, 0.4);
    }
  this.release(prop, at + 0.5);
  this.grab(to, prop, at + 0.5, side);
}

/** A high five: both near hands up, meeting above between them (a slap, a sparkle). */
export function highFive(this: BlockScene, a: string, b: string, at: number) {
  const gap = this.pairGap(a, b) * 0.95;
  const from = at;
  at = this.approach(a, b, gap, at) + 0.3;
  this.closeOK.push({ a, b, t0: from - 0.2, t1: at + 1.2 });
  const mid = (this.xAt(a, at) + this.xAt(b, at)) / 2;
  const y = this.groundY(a, at) - Math.max(this.shoulderHeight(a), this.shoulderHeight(b)) * 1.45;
  for (const actor of [a, b])
    if (this.hasChain(actor, "handF")) {
      this.reach(actor, "handF", [Math.round(mid), Math.round(y + 40)], at - 0.3, 0.2);
      this.reach(actor, "handF", [Math.round(mid), Math.round(y)], at - 0.1, 0.1);
      this.reach(actor, "handF", null, at + 0.4, 0.35);
    }
  this.push({ at: this.t(at), action: "fx", type: "impact", x: Math.round(mid), y: Math.round(y), scale: 0.8 });
  this.push({ at: this.t(at), action: "fx", type: "sparkle", x: Math.round(mid), y: Math.round(y - 20), scale: 1 });
  this.sfx("clap", at);
  for (const actor of [a, b]) if (this.hasControl(actor, "emotion")) this.push({ at: this.t(at), actor, action: "pose", control: "emotion", value: "joy", duration: 0.2 });
}

/** A hug: close together, each one's arms around the other's back; hearts. */
export function hug(this: BlockScene, a: string, b: string, at: number, until: number) {
  const close = (this.pairGap(a, b) - 20) * 0.45;
  const arrive = this.approach(a, b, close, at);
  until += arrive - at;
  this.closeOK.push({ a, b, t0: at - 0.2, t1: until + 1 });
  at = arrive;
  const xa = this.xAt(a, at), xb = this.xAt(b, at);
  const y = (who: string) => this.groundY(who, at) - this.shoulderHeight(who) * 0.85;
  for (const [actor, other] of [[a, b], [b, a]] as const) {
    const xo = actor === a ? xb : xa, dir = xo > (actor === a ? xa : xb) ? 1 : -1;
    const back = xo + dir * (this.member(other)?.rig.extent.back ?? 50) * this.scaleOf(other) * 0.5;
    for (const chain of ["handF", "handB"])
      if (this.hasChain(actor, chain)) {
        this.reach(actor, chain, [Math.round(back), Math.round(y(other) + (chain === "handB" ? -10 : 10))], at, 0.4);
        this.reach(actor, chain, null, until, 0.4);
      }
    this.holds.push({ actor, t0: at, t1: until });
    if (this.hasControl(actor, "emotion")) this.push({ at: this.t(at), actor, action: "pose", control: "emotion", value: "joy", duration: 0.3 });
  }
  this.push({ at: this.t(at + 0.3), action: "fx", type: "hearts", actor: a, duration: 1.6 });
  this.sfx("hug", at);
}

/**
 * Carries someone on the back (piggyback): the rider behind the carrier's shoulders, arms around
 * the neck, head and chest showing behind the carrier's head; set down beside them at `until`.
 */
export function carry(this: BlockScene, carrier: string, rider: string, at: number, until?: number) {
  if (!this.present.includes(rider)) return this.issue("error", `${carrier} cannot carry "${rider}": not in block "${this.block.id}"${closest(rider, this.present)}`);
  const anchors = (this.kit.characters[this.characterOf(carrier)]?.anchors ?? {}) as Record<string, { at: [number, number] }>;
  if (!anchors.head) return this.issue("error", `${carrier} cannot carry anyone: the rig has no "head" anchor`);
  const arrive = this.approach(rider, carrier, (this.member(carrier)?.rig.extent.front ?? 60) * this.scaleOf(carrier) * 0.5, at);
  if (until !== undefined) until += arrive - at;
  this.closeOK.push({ a: carrier, b: rider, t0: at - 0.2, t1: (until ?? Infinity) + 1 });
  at = arrive;
  const hip = this.hipOf(rider);
  const headH = (this.member(carrier)?.rig.height ?? 300) * this.scaleOf(carrier) * 0.12;
  this.face(rider, this.facing(carrier, at) ? "right" : "left", at);
  // On the back (piggyback): the rider's hips behind the carrier's shoulders, a little lower than
  // the head, so the rider's head and chest show behind the carrier's head.
  const sr = this.scaleOf(rider);
  const behind = (this.member(carrier)?.rig.extent.back ?? 60) * this.scaleOf(carrier) * 1.1;
  const D: [number, number] = [-behind / sr, (headH * 0.4) / sr];
  this.push({ at: this.t(at), actor: rider, action: "mount", on: carrier, anchor: "head", point: [r3(hip[0] - D[0]), r3(hip[1] - D[1])], duration: 0.5 });
  // Arms around the carrier's neck.
  const neck = { actor: carrier, anchor: "head" };
  if (this.hasChain(rider, "handF")) this.reach(rider, "handF", neck, at + 0.3, 0.3);
  // Legs around the carrier, held by the carrier's hands.
  const cAnchors = Object.keys((this.kit.characters[this.characterOf(carrier)]?.anchors ?? {}) as Record<string, unknown>);
  for (const [foot, hand] of [["footF", "hand"], ["footB", "handB"]] as const)
    if (this.hasChain(rider, foot) && cAnchors.includes(hand)) this.reach(rider, foot, { actor: carrier, anchor: hand }, at + 0.2, 0.3);
  // Drawn behind the carrier while carried (a stepped depth track: back to its own when set down).
  const riderZ = (this.actors.find((x) => x.id === rider) as { z?: number } | undefined)?.z ?? 2;
  const carrierZ = (this.actors.find((x) => x.id === carrier) as { z?: number } | undefined)?.z ?? 2;
  if (riderZ >= carrierZ) {
    this.set(rider, "z", carrierZ - 0.05, at);
    if (until !== undefined) this.set(rider, "z", riderZ, until);
  }
  this.holds.push({ actor: rider, t0: at, t1: until ?? Infinity });
  if (this.hasControl(rider, "emotion")) this.push({ at: this.t(at + 0.4), actor: rider, action: "pose", control: "emotion", value: "joy", duration: 0.3 });
  this.sfx("jump", at);
  this.rides.push({ rider, vehicle: carrier, t0: at, t1: until ?? Infinity });
  if (until !== undefined) {
    for (const chain of ["handF", "footF", "footB"]) if (this.hasChain(rider, chain)) this.reach(rider, chain, null, until, 0.3);
    this.push({ at: this.t(until), actor: rider, action: "mount", on: null, duration: 0.5 });
    const side = this.facing(carrier, until) ? 1 : -1;
    this.slide(rider, this.xAt(carrier, until) + side * this.pairGap(carrier, rider), until, 0.5);
  }
}
