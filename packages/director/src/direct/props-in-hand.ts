/**
 * Props in hand: grabbing, carrying, switching and clearing hands, using props with fits.
 */
import { rig3dPose } from "@anime-studio/core";
import type { BlockScene } from "./scene";
import type { Action } from "./shared";
import { closest } from "./vocabulary";

/**
 * Takes a prop in a hand (default the near one). A prop whose kind hangs (`kit.props.<kind>.hang`)
 * is grabbed hanging from the hand (the scene swings it), in the far hand when it is free so the
 * near one stays free for gestures; that arm is busy while it carries it.
 */
export function grab(this: BlockScene, actor: string, prop: string, abs: number, side?: "F" | "B") {
  const st = this.propStates.get(prop);
  if (!st) return this.issue("error", `unknown prop "${prop}"`);
  const hang = this.hangOf(prop);
  const def = this.kit.props[this.propKinds.get(prop) ?? ""];
  // (Something that stands upright — a glass, a flower, a candle — is carried like a tray: the
  // forearm out in front, the hand round it.)
  const up = !hang && !def?.pull && !def?.tray && this.carryStyle(actor, prop, "F") === "up";
  const pulled = !hang && !!(def?.pull || def?.tray || up);
  // The hand: a hung or pulled prop in the far one when it is free (the near one stays free), a tray
  // where its kind says (`tray.hand`), anything else in the near one — or the far one when the near one is taken.
  const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, unknown>;
  const near = this.handFree(actor, "F", abs, prop) || !anchors.handB || !this.handFree(actor, "B", abs, prop) ? "F" : "B";
  const hand = side ?? (hang || (pulled && !up && (def?.pull || def?.tray?.hand !== "near")) ? this.hangSide(actor, abs, prop) : near);
  const pull = !pulled ? undefined : def?.pull ? this.pullFit(actor, prop, hand) : this.trayFit(actor, prop, hand);
  // (Taken, it stops where it had got to; in the hand it is the size things have where its holder stands.)
  this.propStop(prop, abs);
  this.propTrack(prop, "scale", [[this.t(abs), this.depthAt(actor, abs)]]);
  st.heldBy.push({ actor, t0: abs, t1: Infinity });
  this.setHand(prop, hand, abs);
  const rest = hang || pull ? undefined : this.restFit(actor, prop, hand);
  // (Hung by its handle: its `grip` point, unless the kind says where.)
  const grip = def?.points?.grip;
  this.push({ at: this.t(abs), action: "grab", actor, prop, anchor: this.hand(prop).anchor, ...(hang ? { hang: { ...(grip ? { point: grip } : {}), ...hang } } : {}), ...(pull ? { fit: [{ point: pull.handle, anchor: this.heldAnchor(actor, prop, hand) }, { point: pull.wheel, angle: pull.angle, fixed: true }] } : {}), ...(rest ? { fit: rest } : {}) });
  if (hang) this.startCarry(actor, prop, hand, abs);
  if (pull) {
    // The arm held back and down to the handle (its IK chain on a point of the body's frame), so the
    // wheels stay on the floor whatever the walk swings; that arm is busy while it pulls.
    this.armHeld(actor, hand, pull.offset, abs, abs - this.t0 < 0.05 ? 0 : 0.25);
    const busy = { actor, side: hand, t0: abs, t1: Infinity };
    this.armBusy.push(busy);
    this.pulls.push({ actor, prop, side: hand, t0: abs, t1: Infinity, busy, offsets: [[abs, pull.offset]] });
  }
}

/** A prop's kind in the kit. */
export function propDef(this: BlockScene, prop: string) {
  return this.kit.props[this.propKinds.get(prop) ?? ""];
}

/**
 * The grip of a prop and the point that says which way it stands (its `top` point, else straight
 * above the grip: the prop stands as it is drawn), in its own art; nothing without a `grip` point.
 */
export function gripAxis(this: BlockScene, prop: string): { grip: [number, number]; top: [number, number]; length: number } | undefined {
  const points = this.propDef(prop)?.points;
  if (!points?.grip) return undefined;
  const grip = points.grip, top = points.top ?? [grip[0], grip[1] - 50];
  return { grip, top, length: points.top ? Math.hypot(top[0] - grip[0], top[1] - grip[1]) : 0 };
}

/** The anchor a gripped prop sits on: the middle of the closed hand (`palm` / `palmB`) when the rig has it, else the hand's. */
export function gripAnchor(this: BlockScene, actor: string, side: "F" | "B"): string {
  const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, unknown>;
  const palm = side === "F" ? "palm" : "palmB";
  return anchors[palm] ? palm : side === "F" ? "hand" : "handB";
}

/**
 * How a prop with a `grip` point is carried in a hand at rest (the `grab`'s `fit`), so that it reads
 * from every drawn angle:
 * - a flat two-sided one (`back`: a phone, a book, a letter) lies along the hand, its front towards
 *   the thigh — the camera sees its back from the holder's side, its edge from the front;
 * - a long one (`carry: "down"`, or by default one longer than 0.45 of the arm: a bat, a torch, a
 *   closed umbrella) points down and forward from the fist, unless it would touch the floor;
 * - anything else stands upright whatever the arm does (a glass does not spill, a flower stands),
 *   and is carried with the forearm out in front (`trayFit`), the hand closed round it.
 */
export function carryStyle(this: BlockScene, actor: string, prop: string, side: "F" | "B"): "flat" | "down" | "up" | undefined {
  const axis = this.gripAxis(prop), def = this.propDef(prop);
  if (!axis || !def || def.pull || def.tray || def.hang) return undefined;
  if (def.back && this.is3d(actor)) return "flat";
  const rig = this.member(actor)?.rig, s = this.scaleOf(actor);
  const len = axis.length / s, arm = rig?.armLength[side] ?? 100;
  const handUp = rig ? -rig.hand[side][1] : 200;
  const down = def.carry ? def.carry === "down" : len > arm * 0.45;
  return down && len * Math.cos((20 * Math.PI) / 180) < handUp * 0.92 ? "down" : "up";
}

export function restFit(this: BlockScene, actor: string, prop: string, side: "F" | "B") {
  const axis = this.gripAxis(prop), style = this.carryStyle(actor, prop, side);
  if (!axis || !style) return undefined;
  const first = { point: axis.grip, anchor: this.gripAnchor(actor, side) };
  if (style === "flat") return [first, { point: axis.top, dir: [0, 0.94, 0.34], face: [side === "F" ? 1 : -1, 0, 0] }];
  return [first, { point: axis.top, angle: style === "down" ? 70 : -90, fixed: true }];
}

/**
 * How a prop is held up in front of the chest (`hold`): a flat two-sided one (`back`) tilted with
 * its front to the holder's eyes (the camera sees its back or its edge); a long one (its top would
 * come up over the face) leaning forward, clear of the face; anything else upright. `long`: the
 * hand is then held lower and further out.
 */
export function upFit(this: BlockScene, actor: string, prop: string, side: "F" | "B", grip: [number, number], up: [number, number]): { fit: unknown[]; long: boolean } {
  const def = this.propDef(prop);
  const first = { point: grip, anchor: this.gripAnchor(actor, side) };
  if (def?.back && this.is3d(actor)) return { fit: [first, { point: up, dir: [0, -0.8, 0.6], face: [0, -0.6, -0.8], fixed: true }], long: false };
  const rig = this.member(actor)?.rig, s = this.scaleOf(actor);
  const len = Math.hypot(up[0] - grip[0], up[1] - grip[1]) / s;
  // (From the chest to the chin: about a fifth of the arm on an adult, less under a child's big head.)
  const long = !!def?.points?.top && !!rig && len > rig.armLength[side] * 0.3;
  return { fit: [first, { point: up, angle: long ? -52 : -90, fixed: true }], long };
}

/**
 * How a tray (`kit.props.<kind>.tray`) sits on its holder's hand: its point on the palm, level (the
 * angle 0: forward in the actor's frame), the hand held in front of the body; `offer` stretches the
 * arm out and up a little (a `hold` beat).
 */
export function trayFit(this: BlockScene, actor: string, prop: string, side: "F" | "B", offer = false): { handle: [number, number]; wheel: [number, number]; angle: number; offset: [number, number] } {
  const def = this.kit.props[this.propKinds.get(prop) ?? ""], tray = def?.tray;
  const grip = def?.points?.[tray?.point ?? "grip"] ?? [0, 0];
  const rig = this.member(actor)?.rig;
  const arm = rig?.armLength[side] ?? 100;
  // A tray: on the palm, offered at arm's length. Anything else carried upright (a glass): in the
  // closed hand, the forearm level in front of the waist; held up (`hold`), in front of the chest.
  const reach = tray ? (offer ? 0.78 : (tray.reach ?? 0.5)) : offer ? 0.5 : 0.42;
  const drop = tray ? (offer ? 0.6 : (tray.drop ?? 0.6)) : offer ? 0.25 : 0.62;
  // (Level: the point above the grip kept straight up, whichever way the holder faces.)
  return { handle: grip, wheel: tray ? [grip[0], grip[1] - 50] : (this.gripAxis(prop)?.top ?? [grip[0], grip[1] - 50]), angle: -90, offset: [Math.round(reach * arm), Math.round(drop * arm)] };
}

/** The anchor of the hand a carried prop sits on: the palm of a tray's or a suitcase's hand, the middle of the hand closed round anything else. */
export function heldAnchor(this: BlockScene, actor: string, prop: string, side: "F" | "B"): string {
  const def = this.propDef(prop);
  return def?.pull || def?.tray ? (side === "F" ? "hand" : "handB") : this.gripAnchor(actor, side);
}

/**
 * How a pulled prop (`kit.props.<kind>.pull`) sits in its holder's hand: the handle and wheel points
 * of its art, the angle (actor frame) from the handle to the wheel, and where the hand is held (forward
 * of and below the shoulder), so that the wheel rests on the floor.
 */
export function pullFit(this: BlockScene, actor: string, prop: string, side: "F" | "B"): { handle: [number, number]; wheel: [number, number]; angle: number; offset: [number, number] } | undefined {
  const def = this.kit.props[this.propKinds.get(prop) ?? ""];
  if (!def?.pull) return undefined;
  const st = this.propStates.get(prop)!;
  const handle = def.points?.[def.pull.handle ?? "handle"] ?? def.points?.grip ?? [0, -st.radius];
  const wheel = def.points?.[def.pull.wheel ?? "wheel"] ?? [0, st.radius];
  const rig = this.member(actor)?.rig, s = this.scaleOf(actor);
  const len = Math.hypot(wheel[0] - handle[0], wheel[1] - handle[1]);
  const shoulder = rig?.shoulder[side] ?? [0, -(rig?.height ?? 300) * 0.75], arm = (rig?.armLength[side] ?? 100) * 0.92;
  // (Everything in the actor's own units: the prop is drawn at scene scale.)
  const L = len / s, top = -shoulder[1];
  // The lean: as asked, more when the case is too short for the hand to come down to its handle.
  let tilt = ((def.pull.tilt ?? 20) * Math.PI) / 180;
  const lowest = top - arm;
  if (L * Math.cos(tilt) < lowest) {
    if (L >= lowest) tilt = Math.acos(Math.min(1, lowest / L)) * 0.5;
    else this.issue("warning", `"${prop}" is too short to be pulled by ${actor} (its handle ${Math.round(len)} px above its wheel; the hand comes down to ${Math.round(lowest * s)} px): its wheel will not touch the floor`);
  }
  const h = Math.max(L * Math.cos(tilt), lowest);
  // The hand: at the handle's height, behind the shoulder as far as the arm allows (at least a hand's width behind the body).
  const drop = top - h;
  const back = Math.min(arm * 0.75, Math.max((rig?.extent.back ?? 30) * 0.5, Math.sqrt(Math.max(0, arm * arm - drop * drop)) * 0.8));
  return { handle, wheel, angle: 90 + (tilt * 180) / Math.PI, offset: [Math.round(-back), Math.round(drop)] };
}

/**
 * An arm held with its hand at a point forward of (behind: negative) and below its shoulder, whatever
 * the body does: a 2.5D rig's arm posed in 3D, any other rig's on its IK chain (`hand<side>`).
 */
export function armHeld(this: BlockScene, actor: string, side: "F" | "B", [fwd, down]: [number, number], at: number, dur: number) {
  const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
  const sh = doc?.rig3d ? rig3dPose(doc, this.pose3d.get(actor) ?? {})[`arm${side}1`]?.from : undefined;
  if (sh && this.arm3d(actor, [sh[0], sh[1] + down, sh[2] + fwd], at + dur, dur, side)) {
    // (The clips — a walk's arm swing — do not move a held arm.)
    for (const b of [`arm${side}1`, `arm${side}2`]) this.set(actor, `bones.${b}.clipMix`, 0, at, dur, "sineInOut");
    return;
  }
  const chain = `hand${side}`, rig = this.member(actor)?.rig;
  if (!this.hasChain(actor, chain) || !rig) return;
  const rest = rig.hand[side], shoulder = rig.shoulder[side];
  this.set(actor, `ik.${chain}.x`, Math.round(shoulder[0] + fwd - rest[0]), at, dur, "sineInOut");
  this.set(actor, `ik.${chain}.y`, Math.round(shoulder[1] + down - rest[1]), at, dur, "sineInOut");
  this.set(actor, `ik.${chain}.mix`, 1, at, dur, "sineInOut");
}

/** A held arm (`armHeld`) back to rest. */
export function armFreed(this: BlockScene, actor: string, side: "F" | "B", at: number, dur: number) {
  const doc = this.kit.characters[this.characterOf(actor)] as { rig3d?: unknown } | undefined;
  if (doc?.rig3d) {
    this.armRest(actor, at, dur, side);
    for (const b of [`arm${side}1`, `arm${side}2`]) this.set(actor, `bones.${b}.clipMix`, 1, at, Math.max(dur, 0.2), "sineInOut");
  }
  else if (this.hasChain(actor, `hand${side}`)) this.set(actor, `ik.hand${side}.mix`, 0, at, dur, "sineInOut");
}

/** How a prop's kind hangs from the hand (`kit.props.<kind>.hang`), if it does. */
export function hangOf(this: BlockScene, prop: string) {
  return this.kit.props[this.propKinds.get(prop) ?? ""]?.hang;
}

export function startCarry(this: BlockScene, actor: string, prop: string, side: "F" | "B", abs: number) {
  this.endCarry(prop, abs);
  const busy = { actor, side, t0: abs, t1: Infinity };
  this.armBusy.push(busy);
  this.carries.push({ actor, prop, side, t0: abs, t1: Infinity, busy });
}

export function endCarry(this: BlockScene, prop: string, abs: number) {
  for (const c of this.carries) if (c.prop === prop && c.t1 === Infinity) c.t1 = c.busy.t1 = Math.max(c.t0, abs);
  // A pulled prop let go: it stands where it is and the arm goes back to rest.
  for (const p of this.pulls) {
    if (p.prop !== prop || p.t1 !== Infinity) continue;
    p.t1 = p.busy.t1 = Math.max(p.t0, abs);
    this.armFreed(p.actor, p.side, abs, 0.3);
  }
}

/** Whether an actor's hand (F near / B far) is free at a moment: holding nothing, in no one's hand, moved by no beat. */
export function handFree(this: BlockScene, actor: string, side: "F" | "B", abs: number, except?: string) {
  for (const [id, st] of this.propStates) if (id !== except && st.heldBy.some((h) => h.actor === actor && h.t0 <= abs + 1e-6 && h.t1 > abs) && this.hand(id, abs).side === side) return false;
  // (Hand in hand, the one on the left holds with the near hand, the one on the right with the far one.)
  if (this.handPairs.some((p) => p.t0 <= abs + 1e-6 && p.t1 > abs && ((p.a === actor && side === "F") || (p.b === actor && side === "B")))) return false;
  return !this.armBusy.some((b) => b.actor === actor && b.side === side && b.t0 <= abs + 1e-6 && b.t1 > abs);
}

/** The hand a hung prop goes into: the far one when the rig has it and it is free, else the near one. */
export function hangSide(this: BlockScene, actor: string, abs: number, prop?: string): "F" | "B" {
  const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, unknown>;
  return anchors.handB && this.handFree(actor, "B", abs, prop) ? "B" : "F";
}

/** A hung prop moves to the other hand (that hand is needed: holding someone's hand). */
export function switchHand(this: BlockScene, actor: string, prop: string, side: "F" | "B", abs: number) {
  const hang = this.hangOf(prop);
  // (Already hanging from that hand: nothing to do.)
  if (this.hand(prop, abs).side === side && this.carries.some((c) => c.prop === prop && c.actor === actor && c.t1 === Infinity)) return;
  this.setHand(prop, side, abs);
  this.push({ at: this.t(abs), action: "release", actor, prop });
  this.push({ at: this.t(abs), action: "grab", actor, prop, anchor: this.hand(prop).anchor, ...(hang ? { hang: { ...hang } } : {}) });
  if (hang) this.startCarry(actor, prop, side, abs);
}

/** Hung props held in a hand that a beat needs (hand in hand): moved to the other hand when it is free. */
export function clearHand(this: BlockScene, actor: string, side: "F" | "B", abs: number) {
  const other = side === "F" ? "B" : "F";
  for (const c of this.carries.filter((c) => c.actor === actor && c.side === side && c.t0 <= abs + 1e-6 && c.t1 > abs)) {
    const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, unknown>;
    if (!anchors[other === "F" ? "hand" : "handB"] || !this.handFree(actor, other, abs, c.prop)) {
      this.issue("warning", `${actor} holds hands with the hand that carries "${c.prop}" and the other hand is not free: it keeps hanging from that hand`);
      continue;
    }
    this.switchHand(actor, c.prop, other, abs);
  }
}

/**
 * 2D rigs: the arm carrying a hung prop hangs still at its rest (its IK chain held there), so the
 * clips' arm swings (talking, walking) are left to the other arm. Not while sitting, lying, riding
 * or holding on to someone (their own poses place the arms).
 */
export function settleCarries(this: BlockScene) {
  for (const c of this.carries) {
    const chain = `hand${c.side}`;
    if (this.is3d(c.actor) || !this.hasChain(c.actor, chain)) continue;
    const end = Math.min(c.t1, this.t1);
    const gaps = [
      ...this.rests.filter((r) => r.actor === c.actor),
      ...this.rides.filter((r) => r.rider === c.actor),
      ...this.holds.filter((h) => h.actor === c.actor),
    ].map((r) => [r.t0, r.t1] as [number, number]).sort((a, b) => a[0] - b[0]);
    let from = c.t0;
    const spans: [number, number][] = [];
    for (const [a, b] of gaps) {
      if (b <= from || a >= end) continue;
      if (a > from) spans.push([from, a]);
      from = Math.max(from, b);
    }
    if (from < end) spans.push([from, end]);
    for (const [a, b] of spans) {
      if (b - a < 0.3) continue;
      this.set(c.actor, `ik.${chain}.x`, 0, a);
      this.set(c.actor, `ik.${chain}.y`, 0, a);
      this.set(c.actor, `ik.${chain}.mix`, 1, a, 0.3, "sineInOut");
      if (b < this.t1 - 0.05) this.set(c.actor, `ik.${chain}.mix`, 0, b, 0.3, "sineInOut");
    }
  }
}

/** Which hand holds a prop from a moment on. */
export function setHand(this: BlockScene, prop: string, side: "F" | "B", abs: number) {
  this.handOf.set(prop, side);
  (this.handLog.get(prop) ?? this.handLog.set(prop, []).get(prop)!).push([abs, side]);
}

/** The anchor and chain of the hand holding a prop (now, or at a moment of the block). */
export function hand(this: BlockScene, prop: string, abs?: number) {
  const side = abs === undefined ? (this.handOf.get(prop) ?? "F") : ([...(this.handLog.get(prop) ?? [])].filter((h) => h[0] <= abs + 1e-6).sort((a, b) => a[0] - b[0]).pop()?.[1] ?? this.handOf.get(prop) ?? "F");
  return { side, anchor: side === "F" ? "hand" : "handB", chain: `hand${side}`, part: `hand${side}` };
}

/**
 * Turned round: the props in hand stay in the same hand, which is now the other side of the drawing
 * (the near hand becomes the far one): re-held there, the arm doing the holding moved over.
 */
export function keepHands(this: BlockScene, actor: string, abs: number) {
  for (const [id, st] of this.propStates) {
    if (!st.heldBy.some((h) => h.actor === actor && h.t0 <= abs && h.t1 > abs) || this.hung.get(id)?.actor === actor) continue;
    // Carried on a held hand (a tray, a pulled suitcase): the same hand, now the other side of the
    // drawing, held the same way.
    const pl = this.pulls.find((p) => p.prop === id && p.actor === actor && p.t0 <= abs + 1e-6 && p.t1 > abs);
    if (pl) {
      const from = pl.side, to = from === "F" ? "B" : "F";
      const off = [...pl.offsets].filter((o) => o[0] <= abs + 1e-6).pop()![1], base = (pl.offsets[0][1]);
      const def = this.kit.props[this.propKinds.get(id) ?? ""];
      const fit = def?.pull ? this.pullFit(actor, id, to)! : this.trayFit(actor, id, to);
      // (The offset it had over its rest one — an offered tray stays offered.)
      const now: [number, number] = [fit.offset[0] + off[0] - base[0], fit.offset[1] + off[1] - base[1]];
      pl.busy.t1 = abs;
      pl.side = to;
      pl.busy = { actor, side: to, t0: abs, t1: pl.t1 };
      this.armBusy.push(pl.busy);
      pl.offsets = [[pl.t0, fit.offset], ...pl.offsets.slice(1).map(([t, o]) => [t, [fit.offset[0] + o[0] - base[0], fit.offset[1] + o[1] - base[1]]] as [number, [number, number]])];
      this.setHand(id, to, abs);
      const anchor = this.hand(id).anchor;
      this.push({ at: this.t(abs), action: "release", actor, prop: id });
      this.push({ at: this.t(abs), action: "grab", actor, prop: id, anchor, fit: [{ point: fit.handle, anchor: this.heldAnchor(actor, id, to) }, { point: fit.wheel, angle: fit.angle, fixed: true }] });
      this.armFreed(actor, from, abs, 0);
      this.armHeld(actor, to, now, abs, 0);
      continue;
    }
    const old = this.hand(id);
    this.setHand(id, old.side === "F" ? "B" : "F", abs);
    const now = this.hand(id);
    const use = this.inUse.get(id);
    const active = use && use.actor === actor && use.until > abs;
    // Grabs planned for later go into the hand that holds it then.
    for (const g of this.regrabs) if (g.prop === id && g.t > abs) this.regrab(g);
    // The arm doing the holding is the other one from now on (the old one is free again).
    if (active && use) {
      for (const b of this.armBusy) if (b.actor === actor && b.side === old.side && b.t0 <= abs && b.t1 > abs) b.t1 = abs;
      this.armBusy.push({ actor, side: now.side, t0: abs, t1: use.until });
    }
    // Fitted to one side of the head (an ear), it stays on that ear: now the other side of the drawing.
    const other: Record<string, string> = { ear: "earB", earB: "ear", hand: "handB", handB: "hand" };
    const fit = active && use.fit ? use.fit.map((f) => ("anchor" in f && other[f.anchor as string] ? { ...f, anchor: other[f.anchor as string] } : f)) : undefined;
    if (active && use) {
      use.fit = fit;
      if (use.target) use.target = [-use.target[0], use.target[1], use.target[2]];
    }
    this.push({ at: this.t(abs), action: "release", actor, prop: id });
    const hang = fit ? undefined : this.hangOf(id);
    const rest = fit || hang ? undefined : this.restFit(actor, id, now.side as "F" | "B");
    this.push({ at: this.t(abs), action: "grab", actor, prop: id, anchor: now.anchor, ...(fit ? { fit } : rest ? { fit: rest } : {}), ...(hang ? { hang: { ...hang } } : {}) });
    // A hung prop stays in the same hand: that arm (now the other side of the drawing) carries it.
    if (this.carries.some((c) => c.prop === id && c.t1 === Infinity)) this.startCarry(actor, id, now.side as "F" | "B", abs);
    if (active && use.target) {
      // The same arm, seen from the other side: set at once (the turn hides the change).
      this.arm3d(actor, use.target, abs, 0, now.side as "F" | "B");
      this.armRest(actor, abs, 0, old.side as "F" | "B");
      this.armRest(actor, use.until, 0.45, now.side as "F" | "B");
    }
    if (active && this.hasChain(actor, old.chain)) this.push({ at: this.t(abs), actor, action: "reach", chain: old.chain, target: null, duration: 0.2 });
    if (this.hasPart(actor, old.part)) this.set(actor, `parts.${old.part}.variant`, null, abs);
    if (this.hasPart(actor, now.part)) this.set(actor, `parts.${now.part}.variant`, "grip", abs);
  }
}

/** The prop an actor holds at a moment (by `pick` or `heldBy`). */
export function heldProp(this: BlockScene, actor: string, abs: number) {
  for (const [id, st] of this.propStates) if (st.heldBy.some((h) => h.actor === actor && h.t0 <= abs && h.t1 > abs)) return id;
  return undefined;
}

/** The fit of a prop (`{ point: anchor | angle }`) as grab fit entries, or undefined (issues reported). */
export function fitList(this: BlockScene, actor: string, prop: string, fit: Record<string, string | number>, what: string) {
  const st = this.propStates.get(prop);
  if (!st) return void this.issue("error", `unknown prop "${prop}"${closest(prop, [...this.propStates.keys()])}`);
  if (!st.heldBy.some((h) => h.actor === actor && h.t1 === Infinity) && this.hung.get(prop)?.actor !== actor) return void this.issue("error", `${actor} cannot ${what} "${prop}": not holding it (pick it up first, or heldBy)`);
  const points = this.kit.props[this.propKinds.get(prop) ?? ""]?.points ?? {};
  const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, unknown>;
  const list = Object.entries(fit).slice(0, 2);
  for (const [k, [pt, an]] of list.entries()) {
    if (!points[pt]) return void this.issue("error", `prop "${prop}" has no contact point "${pt}"${closest(pt, Object.keys(points))} (kit.props.<kind>.points)`);
    if (typeof an === "number" && k === 0) return void this.issue("error", `${what}: the first contact point of "${prop}" goes on an anchor, not an angle`);
    if (typeof an === "string" && !anchors[an]) return void this.issue("error", `${actor} has no anchor "${an}"${closest(an, Object.keys(anchors))}`);
  }
  // On a 2.5D rig, a direction from a point of the head (a cigarette on the lips, a phone at the ear)
  // is a 3D direction (the angle: down from straight ahead), seen from the head's angle every
  // frame — it turns and foreshortens with the head.
  const first = list.find(([, an]) => typeof an === "string")?.[1] as string | undefined;
  const onHead = !!first && !!this.point3d(actor, first);
  return list.map(([pt, an]) => {
    if (typeof an !== "number") return { point: points[pt], anchor: an };
    if (!onHead) return { point: points[pt], angle: an };
    const a = (an * Math.PI) / 180;
    return { point: points[pt], dir: [0, Math.round(Math.sin(a) * 1000) / 1000, Math.round(Math.cos(a) * 1000) / 1000] as [number, number, number], view: "head" };
  });
}

/**
 * Fits a held prop to the body (a phone at the ear, a cigarette at the mouth): its contact points
 * (`kit.props[kind].points`) on anchors of the rig (`ear`, `mouth`…), following the head every
 * frame; the hand holds it by its `grip` point. Back in the hand at `until`.
 */
export function use(this: BlockScene, actor: string, prop: string, fit: Record<string, string | number>, at: number, until: number | undefined, hands = true) {
  const list = this.fitList(actor, prop, fit, "use");
  if (!list) return;
  if (!hands) {
    // Hung on the body (a cigarette on the lips): fitted to the anchors, no hand, until taken.
    this.push({ at: this.t(at), action: "release", actor, prop });
    this.push({ at: this.t(at), action: "grab", actor, prop, anchor: list.find((f) => "anchor" in f)!.anchor as string, fit: list });
    this.hung.set(prop, { actor, fit });
    this.lastHang.set(prop, fit);
    this.endCarry(prop, at);
    return;
  }
  until ??= at + 2;
  const pdef = this.kit.props[this.propKinds.get(prop) ?? ""];
  const points = pdef?.points ?? {};
  // A 2.5D rig brings the holding hand up in 3D (no 2D swing of the arm, which in 3D goes round
  // the front); the prop fits when the hand gets there.
  const first = Object.values(fit).find((a): a is string => typeof a === "string");
  const p0 = first ? this.point3d(actor, first) : undefined;
  const fitAt = p0 ? at + 0.3 : at;
  const t0 = this.t(fitAt), t1 = this.t(until);
  this.hung.delete(prop);
  this.push({ at: t0, action: "release", actor, prop });
  this.push({ at: t0, action: "grab", actor, prop, anchor: this.hand(prop).anchor, fit: list });
  if (p0) {
    // The hand goes to where the grip is when the prop sits there: along the prop's axis from the
    // point on the body (in the 3D direction its fit gives), so the arm reaches it from below, in
    // 3D — no 2D reach, whose arm would cross the face.
    const dirFit = list.find((f) => "dir" in f) as { dir: [number, number, number] } | undefined;
    const firstPt = list[0].point as [number, number], second = list[1]?.point as [number, number] | undefined;
    const grip = (points.grip ?? firstPt) as [number, number];
    const s = this.scaleOf(actor);
    const side = this.hand(prop).side as "F" | "B";
    let target: [number, number, number];
    if (dirFit && second) {
      const ax = [second[0] - firstPt[0], second[1] - firstPt[1]], al = Math.hypot(ax[0], ax[1]) || 1;
      const along = ((grip[0] - firstPt[0]) * ax[0] + (grip[1] - firstPt[1]) * ax[1]) / al / s;
      const d = dirFit.dir, dl = Math.hypot(...d) || 1;
      // (The wrist under the grip: the forearm comes up from below, and it is the middle of the
      // closed hand — the rig's `palm` anchor, further along it — that goes round the grip.)
      const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, { at?: number[] } | undefined>;
      const palm = anchors[side === "F" ? "palm" : "palmB"]?.at, wrist = anchors[side === "F" ? "hand" : "handB"]?.at;
      const under = palm && wrist ? Math.max(4, 0.9 * Math.hypot(palm[0] - wrist[0], palm[1] - wrist[1])) : 4;
      target = [p0[0] + (d[0] / dl) * along, p0[1] + (d[1] / dl) * along + under, p0[2] + (d[2] / dl) * along];
    } else {
      const ear = this.point3d(actor, "ear"), mouth = this.point3d(actor, "mouth");
      const d = ear && mouth ? Math.hypot(ear[0] - mouth[0], ear[1] - mouth[1], ear[2] - mouth[2]) : 40;
      target = first === "ear" && mouth ? [p0[0] + (mouth[0] - p0[0]) * 0.45, p0[1] + d * 0.3, p0[2] + (mouth[2] - p0[2]) * 0.45] : [p0[0], p0[1] + d * 0.3, p0[2] + d * 0.35];
    }
    this.arm3d(actor, target, fitAt, 0.4, side);
    // Back to where the arm rests — or to where it carries the prop (a glass held in front).
    const carried = this.pulls.find((q) => q.prop === prop && q.actor === actor && q.t1 === Infinity);
    if (carried) this.armHeld(actor, side, [...carried.offsets].pop()![1], until, 0.45);
    else this.armRest(actor, until, 0.45, side);
    this.armBusy.push({ actor, side, t0: fitAt, t1: until });
    this.inUse.set(prop, { actor, fit: list as Record<string, unknown>[], target, until });
    if (this.hasPart(actor, `hand${side}`)) this.set(actor, `parts.hand${side}.variant`, "grip", fitAt - 0.1);
  } else if (this.hasChain(actor, "handF")) {
    // The hand holds it by its grip, the elbow low and forward (the forearm along the face).
    this.push({ at: t0, actor, action: "reach", chain: "handF", target: { prop, point: points.grip ?? [0, 0], from: pdef?.gripFrom ?? 70 }, duration: 0.3 });
    if (this.hasPart(actor, "handF")) this.set(actor, "parts.handF.variant", "grip", at);
    this.push({ at: t1, actor, action: "reach", chain: "handF", target: null, duration: 0.3 });
  }
  this.push({ at: t1, action: "release", actor, prop });
  // Back into the holding hand — the one holding it then (a turn round in between swaps hands):
  // settled when the block is built.
  const hang = this.hangOf(prop);
  const back: Action = { at: t1, action: "grab", actor, prop, anchor: this.hand(prop).anchor, ...(hang ? { hang: { ...hang } } : {}) };
  this.push(back);
  this.regrabs.push({ action: back, prop, t: until, actor });
  this.regrab(this.regrabs[this.regrabs.length - 1]);
}

/** A grab back into the holding hand: the hand holding it then, the prop carried the way it rests (`restFit`). */
export function regrab(this: BlockScene, g: { action: Action; prop: string; t: number; actor?: string }) {
  const hand = this.hand(g.prop, g.t);
  g.action.anchor = hand.anchor;
  const fit = g.actor && !this.hangOf(g.prop) ? this.restFit(g.actor, g.prop, hand.side as "F" | "B") : undefined;
  if (fit) g.action.fit = fit;
}
