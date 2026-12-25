/**
 * Holding hands: pairs and lines of people hand in hand, letting go, stepping apart.
 */
import type { BlockScene } from "./scene";
import { r3 } from "./shared";

export function hold(this: BlockScene, who: string[], at: number, view: "profile" | "back" = "profile", arms: "hands" | "linked" = "hands") {
  // Anyone already hand in hand with one of them joins: the whole chain steps together.
  const group = new Set(who);
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of this.handPairs)
      if (p.t1 > at && group.has(p.a) !== group.has(p.b)) {
        group.add(p.a).add(p.b);
        grew = true;
      }
  }
  // 2.5D rigs stand side by side (one behind the other in depth); flat rigs line up along the picture.
  if (view === "profile" && [...group].every((id) => this.is3d(id))) return this.holdBeside([...group], at, arms);
  const order = [...group].sort((a, b) => this.xAt(a, at) - this.xAt(b, at));
  // (With no time to step together before the beat, the hands meet when everyone is there.)
  at = Math.max(at, this.gather(order, at, view));
  for (const id of order) this.face(id, "right", at);
  for (let i = 1; i < order.length; i++) this.holdPair(order[i - 1], order[i], at, view);
}

/** How deep (scene px up the picture, per step) a row of people side by side stands behind the nearest one. */
const DEPTH = 12;

/**
 * The people side by side with an actor at a moment (hand in hand or arm in arm, seen from the
 * side), from the farthest from the camera to the nearest; just the actor when there is nobody.
 */
export function besideRow(this: BlockScene, actor: string, at: number): string[] {
  const row = new Set([actor]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of this.handPairs)
      if (p.beside && p.t0 <= at + 1e-6 && p.t1 > at + 1e-6 && row.has(p.a) !== row.has(p.b)) {
        row.add(p.a).add(p.b);
        grew = true;
      }
  }
  // (a is the far one of each pair.)
  const depth = (id: string): number => {
    const p = this.handPairs.find((q) => q.beside && q.b === id && q.t0 <= at + 1e-6 && q.t1 > at + 1e-6);
    return p ? depth(p.a) - 1 : 0;
  };
  return [...row].sort((a, b) => depth(b) - depth(a));
}

/**
 * How far ahead of the nearer one the farther one of two people side by side walks (scene px): far
 * enough for the farther one's face to show past the nearer one's head (less when the nearer one is
 * so much shorter that the heads are not level), never further than the arms reach.
 */
export function besideGap(this: BlockScene, far: string, near: string): number {
  const F = this.member(far)!.rig, N = this.member(near)!.rig;
  const sf = this.scaleOf(far), sn = this.scaleOf(near);
  const level = N.height * sn > -F.shoulder.F[1] * sf;
  // (Heads not level — an adult and a small child: the hands still show between the two bodies.)
  const clear = level ? N.extent.front * sn * 0.95 + F.extent.back * sf * 0.35 : N.extent.front * sn * 0.85;
  return Math.round(Math.max(30 * Math.min(sf, sn), Math.min(clear, (F.armLength.F * sf + N.armLength.B * sn) * 0.45)));
}

/**
 * Where a row of people side by side stands around a centre, facing `dir`: the nearest one behind,
 * each farther one a little ahead (`besideGap`), so every face shows.
 */
export function besideSpots(this: BlockScene, row: string[], centre: number, dir: number): Map<string, number> {
  const ahead = [0];
  // (row: far → near; measured from the nearest one.)
  const order = [...row].reverse();
  for (let i = 1; i < order.length; i++) ahead.push(ahead[i - 1] + this.besideGap(order[i], order[i - 1]));
  const mid = ahead[ahead.length - 1] / 2;
  return new Map(order.map((id, i) => [id, centre + dir * (ahead[i] - mid)]));
}

/**
 * Hand in hand or arm in arm seen from the side: side by side in depth, not in a line. The taller
 * stand farther from the camera (drawn behind, a little higher up the picture and a little ahead,
 * so every face shows); each one's far arm goes to the near arm of the next one out — its hand
 * (`hands`), or hooked on its elbow, that arm bent across the waist (`linked`). They face the same
 * way and from then on walk as one (`walkBeside`).
 */
export function holdBeside(this: BlockScene, who: string[], at: number, arms: "hands" | "linked") {
  // Far → near: the taller behind; a row already standing keeps its order.
  const standing = who.filter((w) => this.besideRow(w, at).length > 1);
  const tall = (id: string) => (this.member(id)?.rig.height ?? 300) * this.scaleOf(id);
  const row = [...who].sort((a, b) => {
    const ra = standing.includes(a) ? this.besideRow(a, at) : [], rb = ra.includes(b) ? ra : [];
    return rb.length ? rb.indexOf(a) - rb.indexOf(b) : tall(b) - tall(a) || this.xAt(a, at) - this.xAt(b, at);
  });
  const dir = row.every((id) => !this.facing(id, at)) ? -1 : 1;
  const centre = row.reduce((s, id) => s + this.xAt(id, at - 0.6), 0) / row.length;
  const spots = this.besideSpots(row, centre, dir);
  // As the block opens (no time to step together before it), they are there already.
  const opening = at - 0.6 < this.t0 + 0.05;
  let there = at;
  for (const id of row) {
    const x = spots.get(id)!;
    if (Math.abs(this.xAt(id, at - 0.6) - x) <= 6) continue;
    const actor = this.actors.find((a) => a.id === id);
    if (opening && actor && !this.walks.some((w) => w.actor === id)) {
      actor.x = Math.round(x);
      this.x0[id] = x;
    } else there = Math.max(there, this.walk(id, x, at - 0.6, 0.6));
  }
  at = there;
  for (const id of row) this.face(id, dir > 0 ? "right" : "left", at);
  // Depth: each one behind the next, a step up the picture.
  row.forEach((id, i) => {
    const steps = row.length - 1 - i;
    if (!steps) return;
    this.set(id, "y", Math.round(this.groundY(id, at) - steps * DEPTH * this.scaleOf(id)), at - 0.3, 0.3, "sineInOut");
    this.set(id, "z", 2 - steps * 0.02, at - 0.3);
  });
  for (let i = 1; i < row.length; i++) if (!this.handPairs.some((p) => p.beside && p.a === row[i - 1] && p.b === row[i] && p.t1 > at)) this.linkPair(row[i - 1], row[i], at, arms);
}

/** Two people side by side (`far` behind `near`): `near`'s far hand in `far`'s near hand, or on its elbow (`linked`). */
export function linkPair(this: BlockScene, far: string, near: string, at: number, arms: "hands" | "linked") {
  const chain = (id: string, c: string) => this.hasChain(id, c);
  if (!chain(far, "handF") || !chain(near, "handB")) return this.issue("warning", `${far} and ${near} cannot hold hands (IK chains handF / handB missing)`);
  // A hung prop in a hand that is about to hold someone's goes into the other hand.
  this.clearHand(far, "F", at);
  this.clearHand(near, "B", at);
  const F = this.member(far)!.rig, sf = this.scaleOf(far), sn = this.scaleOf(near);
  const anchors = (this.kit.characters[this.characterOf(far)]?.anchors ?? {}) as Record<string, unknown>;
  const elbow = arms === "linked" && !!anchors.elbow;
  // The far one's near arm: bent across the waist to be held by the elbow, else hanging a little
  // towards the partner; the walk does not swing it.
  const armF = F.armLength.F;
  // (A partner too short to reach an elbow is led by the hand, lowered to them.)
  const low = this.member(near)!.rig, reachUp = (-low.shoulder.B[1] + low.armLength.B * 0.5) * sn;
  const bent = elbow && reachUp >= (-F.shoulder.F[1] - armF * 0.5) * sf;
  this.armHeld(far, "F", bent ? [armF * 0.42, armF * 0.5] : [-armF * 0.06, armF * 0.9], at - 0.45, 0.45);
  const busyF = { actor: far, side: "F", t0: at - 0.45, t1: Infinity }, busyB = { actor: near, side: "B", t0: at - 0.45, t1: Infinity };
  this.armBusy.push(busyF, busyB);
  // The near one's far hand follows it every frame, whatever the two bodies do — from when both face
  // the way they go: one still coming the other way has that arm on the other side of the body.
  const turning = [far, near].some((id) => this.facing(id, at - 0.45) !== this.facing(id, at));
  const from = turning ? at : at - 0.45;
  this.reach(near, "handB", { actor: far, anchor: bent ? "elbow" : "hand" }, from, 0.45);
  for (const b of ["armB1", "armB2"]) if (this.hasBone(near, b)) this.set(near, `bones.${b}.clipMix`, 0, from, 0.45, "sineInOut");
  for (const id of [far, near]) if (!this.holds.some((h) => h.actor === id && h.t1 === Infinity)) this.holds.push({ actor: id, t0: at, t1: Infinity });
  this.handPairs.push({ a: far, b: near, t0: at, t1: Infinity, beside: true, linked: bent, busy: [busyF, busyB] });
  // Whoever holds something in the near hand passes it to the other hand (a "heldHand" switch: near | far).
  if (this.hasPart(far, "heldHand")) this.set(far, "parts.heldHand.variant", "far", at);
}

/**
 * A row of people side by side walks as one: to places around `x` (the farther ones ahead, the way
 * they go), setting off and arriving together at the pace of the slowest. Returns the arrival, or
 * undefined when the actor walks alone.
 */
export function walkBeside(this: BlockScene, actor: string, x: number, at: number, clip: string, until?: number): number | undefined {
  const row = this.besideRow(actor, at);
  if (row.length < 2) return undefined;
  const centre = row.reduce((s, id) => s + this.xAt(id, at), 0) / row.length;
  const dir = x >= centre ? 1 : -1;
  // Setting off the other way, the farther ones first step round to be ahead again (a short walk
  // on the spot of the row), then everyone goes.
  const nearest = row[row.length - 1];
  if (row.some((id) => id !== nearest && (this.xAt(id, at) - this.xAt(nearest, at)) * dir < -4)) {
    const swap = this.besideSpots(row, centre, dir);
    let ready = at;
    for (const id of row) if (Math.abs(swap.get(id)! - this.xAt(id, at)) > 4) ready = Math.max(ready, this.walk(id, swap.get(id)!, at, 0.5));
      else this.face(id, dir > 0 ? "right" : "left", at + 0.25);
    at = ready;
  }
  const spots = this.besideSpots(row, x, dir);
  const dur = until !== undefined ? until - at : Math.max(0.4, ...row.map((id) => Math.abs(spots.get(id)! - this.xAt(id, at)) / this.speedOf(id, clip === "run" ? "run" : "walk")));
  let there = at;
  for (const id of row) there = Math.max(there, this.walk(id, spots.get(id)!, at, dur, { clip, ...(until !== undefined ? { until } : {}) }));
  return there;
}

/** Shoulder of an arm in setup space (the back view moves the shoulders to the sides). */
export function shoulder(this: BlockScene, id: string, arm: "F" | "B", view: "profile" | "back"): [number, number] {
  const rig = this.member(id)!.rig;
  const s = rig.shoulder[arm];
  return view === "back" ? [s[0] + rig.backShoulder[arm][0], s[1] + rig.backShoulder[arm][1]] : s;
}

/**
 * Distance between two neighbours holding hands (a left of b, scene px): heads (and, from behind,
 * bodies) side by side without covering each other, unless the arms are too short for that.
 */
export function holdGap(this: BlockScene, a: string, b: string, view: "profile" | "back"): number {
  const sa = this.scaleOf(a), sb = this.scaleOf(b);
  const A = this.member(a)!.rig, B = this.member(b)!.rig;
  // From behind the head is centred: half its width on each side.
  const apart = view === "back"
    ? (((A.extent.front + A.extent.back) / 2) * sa + ((B.extent.front + B.extent.back) / 2) * sb) * 0.8
    : (A.extent.front * sa + B.extent.back * sb) * 0.85;
  const shoulders = this.shoulder(a, "F", view)[0] * sa - this.shoulder(b, "B", view)[0] * sb;
  const reach = shoulders + (A.armLength.F * sa + B.armLength.B * sb) * 0.94 * 1.3;
  return Math.max(60, Math.min(apart, reach));
}

/** Neighbours step together (around their centre) to holding distance, ending at `at`; returns when the last one is there. */
export function gather(this: BlockScene, order: string[], at: number, view: "profile" | "back"): number {
  const xs = [0];
  for (let i = 1; i < order.length; i++) xs.push(xs[i - 1] + this.holdGap(order[i - 1], order[i], view));
  const centre = order.reduce((s, id) => s + this.xAt(id, at - 0.6), 0) / order.length;
  const mid = xs.reduce((s, x) => s + x, 0) / xs.length;
  // As the block opens (no time to step together before it), they are there already.
  const opening = at - 0.6 < this.t0 + 0.05;
  let there = at;
  order.forEach((id, i) => {
    const x = centre - mid + xs[i];
    if (Math.abs(this.xAt(id, at - 0.6) - x) <= 6) return;
    const actor = this.actors.find((a) => a.id === id);
    if (opening && actor && !this.walks.some((w) => w.actor === id)) {
      actor.x = Math.round(x);
      this.x0[id] = x;
    } else there = Math.max(there, this.walk(id, x, at - 0.6, 0.6));
  });
  return there;
}

/** Hand in hand, computed in scene space so each character uses its own scale. */
export function holdPair(this: BlockScene, a: string, b: string, at: number, view: "profile" | "back") {
  const ik = (id: string, chain: string) => ((this.kit.characters[this.characterOf(id)]?.ik ?? []) as { id: string }[]).some((k) => k.id === chain);
  if (!ik(a, "handF") || !ik(b, "handB")) return this.issue("warning", `${a} and ${b} cannot hold hands (IK chains handF / handB missing)`);
  // A hung prop in a hand that is about to hold someone's goes into the other hand.
  this.clearHand(a, "F", at);
  this.clearHand(b, "B", at);
  const A = this.member(a)!.rig, B = this.member(b)!.rig;
  const sa = this.scaleOf(a), sb = this.scaleOf(b);
  const pa = this.xAt(a, at), pb = this.xAt(b, at);
  const shA = this.shoulder(a, "F", view), shB = this.shoulder(b, "B", view);
  // Shoulders in scene space (y relative to the ground line).
  const SA: [number, number] = [pa + shA[0] * sa, shA[1] * sa];
  const SB: [number, number] = [pb + shB[0] * sb, shB[1] * sb];
  // The hands meet between the shoulders (split by arm length), as low as the arms allow unstretched.
  const LA = A.armLength.F * sa * 0.94, LB = B.armLength.B * sb * 0.94;
  const mx = SA[0] + (SB[0] - SA[0]) * (LA / (LA + LB));
  const top = Math.max(SA[1], SB[1]);
  const drop = (L: number, dx: number, dy: number) => Math.sqrt(Math.max(0, L * L - dx * dx)) - dy;
  const low = Math.max(18 * Math.min(sa, sb), Math.min((view === "back" ? 62 : 42) * Math.min(sa, sb), drop(LA, mx - SA[0], top - SA[1]), drop(LB, SB[0] - mx, top - SB[1])));
  const M: [number, number] = [mx, top + low];
  const arms = [
    { actor: a, chain: "handF", bones: ["armF1", "armF2"], target: [(M[0] - pa) / sa, M[1] / sa] as [number, number], rest: A.hand.F, shoulder: shA, len: A.armLength.F },
    { actor: b, chain: "handB", bones: ["armB1", "armB2"], target: [(M[0] - pb) / sb, M[1] / sb] as [number, number], rest: B.hand.B, shoulder: shB, len: B.armLength.B },
  ];
  for (const arm of arms) {
    const need = Math.hypot(arm.target[0] - arm.shoulder[0], arm.target[1] - arm.shoulder[1]);
    const stretch = r3(Math.max(0, need / (arm.len * 0.94) - 1));
    if (stretch > 0.6) this.issue("error", `${a} and ${b} are too far apart to hold hands (${arm.actor}'s arm would stretch ${Math.round(stretch * 100)}%): hold them before they move apart`);
    this.set(arm.actor, `ik.${arm.chain}.x`, r3(arm.target[0] - arm.rest[0]), at);
    this.set(arm.actor, `ik.${arm.chain}.y`, r3(arm.target[1] - arm.rest[1]), at);
    this.set(arm.actor, `ik.${arm.chain}.mix`, 1, at, 0.45, "sineInOut");
    for (const bone of arm.bones) this.set(arm.actor, `bones.${bone}.squash`, Math.min(0.6, stretch), at, 0.45, "sineInOut");
    const already = this.holds.some((h) => h.actor === arm.actor && h.t1 === Infinity);
    this.holds.push({ actor: arm.actor, t0: at, t1: Infinity });
    if (!already) {
      // The holding clip (and its busy window) last until the hands let go: settled when the block is built.
      const n = this.script.length;
      this.play(arm.actor, "hold", at, 60, { fadeIn: 0.4 });
      if (this.script.length > n) this.holdClips.push({ actor: arm.actor, t0: at, clip: this.script[n], busy: this.busy[this.busy.length - 1] });
    }
  }
  for (const p of this.handPairs) if (p.a === a && p.b === b && p.t1 === Infinity) p.t1 = at;
  this.handPairs.push({ a, b, t0: at, t1: Infinity });
  // Whoever holds something in the near hand passes it to the other hand (a "heldHand" switch: near | far).
  const ca = this.kit.characters[this.characterOf(a)];
  if ((ca?.parts as { id: string }[] | undefined)?.some((p) => p.id === "heldHand")) this.set(a, "parts.heldHand.variant", "far", at);
}

/**
 * Lets go of every hand held: the actor's arms come back, and so does the hand of each partner
 * that held theirs (a partner still holding someone else keeps that hand). Returns the partners.
 */
export function releaseHands(this: BlockScene, actor: string, at: number): string[] {
  const partners: string[] = [];
  // (Side by side: the row as it stood, to bring everyone back to the front of the floor.)
  const row = this.besideRow(actor, at);
  for (const p of this.handPairs) {
    if ((p.a !== actor && p.b !== actor) || p.t1 !== Infinity) continue;
    p.t1 = at;
    const partner = p.a === actor ? p.b : p.a;
    partners.push(partner);
    if (p.beside) {
      for (const b of p.busy ?? []) b.t1 = at;
      this.armFreed(p.a, "F", at, 0.4);
      this.reach(p.b, "handB", null, at, 0.4);
      for (const b of ["armB1", "armB2"]) if (this.hasBone(p.b, b)) this.set(p.b, `bones.${b}.clipMix`, 1, at, 0.4, "sineInOut");
      if (!this.handPairs.some((q) => (q.a === partner || q.b === partner) && q.t1 === Infinity)) for (const h of this.holds) if (h.actor === partner && h.t1 === Infinity) h.t1 = at;
      continue;
    }
    // The partner's hand in this pair (the left one holds with the near hand, the right one with the far).
    this.freeHand(partner, p.a === actor ? "handB" : "handF", at);
    if (!this.handPairs.some((q) => (q.a === partner || q.b === partner) && q.t1 === Infinity)) for (const h of this.holds) if (h.actor === partner && h.t1 === Infinity) h.t1 = at;
  }
  for (const h of this.holds) if (h.actor === actor && h.t1 === Infinity) h.t1 = at;
  // Whoever is left alone comes back to the front of the floor.
  for (const id of row) {
    if (this.besideRow(id, at + 0.01).length > 1 && this.besideRow(id, at + 0.01)[0] !== id) continue;
    if (row.indexOf(id) === row.length - 1) continue;
    this.set(id, "y", Math.round(this.groundY(id, at)), at, 0.4, "sineInOut");
    this.set(id, "z", 2, at + 0.4);
  }
  if (row.length > 1 && !this.handPairs.some((p) => !p.beside && (p.a === actor || p.b === actor) && p.t1 === at)) {
    if (this.hasPart(actor, "heldHand")) this.set(actor, "parts.heldHand.variant", "near", at);
    return partners;
  }
  this.freeHand(actor, "handF", at);
  this.freeHand(actor, "handB", at);
  if ((this.kit.characters[this.characterOf(actor)]?.parts as { id: string }[] | undefined)?.some((p) => p.id === "heldHand")) this.set(actor, "parts.heldHand.variant", "near", at);
  return partners;
}

/** An arm held out to someone's hand comes back (its IK off, its stretch gone). */
export function freeHand(this: BlockScene, actor: string, chain: "handF" | "handB", at: number) {
  this.set(actor, `ik.${chain}.mix`, 0, at, 0.4, "sineInOut");
  for (const bone of [`arm${chain === "handF" ? "F" : "B"}1`, `arm${chain === "handF" ? "F" : "B"}2`]) this.set(actor, `bones.${bone}.squash`, 0, at, 0.4);
}

/** Hand-in-hand clips last until the hands let go (the end of the block at most). */
export function settleHolds(this: BlockScene) {
  for (const h of this.holdClips) {
    // The actor keeps holding while any pair of theirs begun by then is still open.
    let end = h.t0;
    for (let guard = 0; guard < 64; guard++) {
      const open = this.handPairs.filter((p) => (p.a === h.actor || p.b === h.actor) && p.t0 <= end + 1e-6 && p.t1 > end + 1e-6);
      if (!open.length) break;
      end = Math.max(...open.map((p) => p.t1));
    }
    end = Math.min(end, this.t1);
    h.clip.duration = r3(Math.max(0.1, end - h.t0));
    h.busy.t1 = end;
  }
}

/** After letting go, neighbours who stood hand in hand step back to their usual spacing. */
export function stepApart(this: BlockScene, who: string[], at: number) {
  const t = at + 0.25;
  const order = [...who].sort((a, b) => this.xAt(a, t) - this.xAt(b, t));
  const xs = [0];
  for (let i = 1; i < order.length; i++) xs.push(xs[i - 1] + Math.max(this.xAt(order[i], t) - this.xAt(order[i - 1], t), this.pairGap(order[i - 1], order[i], this.facing(order[i - 1], t), this.facing(order[i], t))));
  const centre = order.reduce((s, id) => s + this.xAt(id, t), 0) / order.length;
  const mid = xs.reduce((s, x) => s + x, 0) / xs.length;
  order.forEach((id, i) => {
    const x = centre - mid + xs[i];
    const busy = this.walks.some((w) => w.actor === id && w.t1 > t && w.t0 < t + 0.7);
    if (!busy && Math.abs(this.xAt(id, t) - x) > 6) this.walk(id, x, t, 0.7);
  });
}
