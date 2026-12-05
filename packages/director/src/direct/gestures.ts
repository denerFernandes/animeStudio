/**
 * Gestures: hands on things, resolving clip gestures into reaches, seated gestures, cradling.
 */
import { type SceneDoc, compileScene, anchorPosition, rig3dPose, type Rig3dValues } from "@anime-studio/core";
import type { BlockScene } from "./scene";
import { FRONT_GESTURES } from "./vocabulary";

/** Scene point of an anchor of a placed rig (furniture, fixtures: they stand still). */
export function placedAnchor(this: BlockScene, id: string, anchor: string): [number, number] | undefined {
  const a = this.actors.find((x) => x.id === id) as { x: number; y: number; scale?: number; flip?: boolean; character: string } | undefined;
  const at = a && ((this.kit.characters[a.character]?.anchors ?? {}) as Record<string, { at: [number, number] }>)[anchor]?.at;
  if (!a || !at) return undefined;
  const s = a.scale ?? 1;
  return [a.x + at[0] * s * (a.flip ? -1 : 1), a.y + at[1] * s];
}

/** Forearms on a table (a fixture or furniture with a `top` anchor): both hands on its top. */
export function handsOn(this: BlockScene, actor: string, on: string, at: number) {
  const top = this.placedAnchor(on, "top");
  if (!top) return this.issue("error", `${actor} cannot put the hands on "${on}": no fixture or furniture with a "top" anchor`);
  const x = this.xAt(actor, at), s = this.scaleOf(actor);
  const near = this.facing(actor, at) ? 1 : -1;
  for (const [chain, side] of [["handF", 1], ["handB", -1]] as const) if (this.hasChain(actor, chain)) this.reach(actor, chain, [Math.round(x + near * side * 34 * s), Math.round(top[1] + 6)], at, 0.35);
}

/** The chain's staged reach target just before a moment (to come back to after a gesture). */
export function reachBefore(this: BlockScene, actor: string, chain: string, abs: number) {
  const log = this.reachLog.filter((r) => r.actor === actor && r.chain === chain && r.t <= abs + 1e-6);
  return log.length ? log[log.length - 1].target : null;
}

/**
 * Front-view gestures as hand positions on the posed face: compiled once the block is staged
 * (sitting, leaning and moving are all known), the near hand (both for some) goes there and back.
 */
export function resolveGestures(this: BlockScene, doc: SceneDoc) {
  if (!this.pendingGestures.length) return;
  const compiled = compileScene(doc, { characters: this.kit.characters } as never);
  for (const g of this.pendingGestures) {
    const fg = FRONT_GESTURES[g.clip];
    const rig = this.member(g.actor)?.rig;
    const anchors = (this.kit.characters[this.characterOf(g.actor)]?.anchors ?? {}) as Record<string, unknown>;
    const anchor = anchors.face ? "face" : anchors.head ? "head" : undefined;
    if (!anchor) {
      this.issue("warning", `${g.actor}: "${g.clip}" from the front needs a "face" (or "head") anchor`);
      continue;
    }
    const [fx, fy] = anchorPosition(compiled, g.actor, anchor, this.t(g.at)) as [number, number];
    const h = (rig?.height ?? 300) * this.scaleOf(g.actor) * 0.22;
    const near = this.facing(g.actor, g.at) ? 1 : -1;
    // (An arm carrying something or moved by a beat is left alone: the other one gestures.)
    const free = (c: string) => !this.armBusy.some((b) => b.actor === g.actor && `hand${b.side}` === c && b.t0 <= g.at + 1e-6 && b.t1 > g.at);
    let chains: [string, number][] = (fg.both ? [["handF", 1], ["handB", -1]] : [["handF", 1]]) as [string, number][];
    chains = chains.filter(([c]) => free(c));
    if (!chains.length && !fg.both && free("handB")) chains = [["handB", 1]];
    for (const [chain, side] of chains) {
      if (!this.hasChain(g.actor, chain)) continue;
      const back = this.reachBefore(g.actor, chain, g.at);
      this.reach(g.actor, chain, [Math.round(fx + near * side * fg.hand[0] * h), Math.round(fy + fg.hand[1] * h)], g.at - 0.15, 0.2);
      this.reach(g.actor, chain, back, g.until, 0.4);
    }
  }
}

/**
 * A gesture clip's arms, for someone seated on a 2.5D rig: its arm keys looped from `at` to
 * `until` (else once) as sets, then back to rest.
 */
export function gestureSeated(this: BlockScene, actor: string, clip: string, at: number, until?: number): boolean {
  const c = (this.kit.characters[this.characterOf(actor)]?.clips as Record<string, { duration: number; loop?: boolean; tracks: Record<string, [number, unknown, string?][]> }> | undefined)?.[clip];
  if (!c) return false;
  const arms = Object.entries(c.tracks).filter(([k]) => /^bones\.arm[FB][12]\.(rotation|turn|spread)$/.test(k));
  if (!arms.length) return false;
  const end = until ?? at + c.duration;
  for (const side of ["F", "B"] as const) if (arms.some(([k]) => k.startsWith(`bones.arm${side}`))) this.cutArm(actor, side, at - 0.3, end);
  // Into the clip's first pose: the hand along an arc to where it puts it (no snap, no swing round).
  const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
  for (const side of ["F", "B"] as const) {
    const first: Rig3dValues = {};
    for (const [ch, keys] of arms) {
      const m = /^bones\.(arm[FB][12])\.(\w+)$/.exec(ch)!;
      if (!m[1].startsWith(`arm${side}`) || typeof keys[0]?.[1] !== "number") continue;
      (first[m[1]] ??= {})[m[2] as "rotation"] = keys[0][1] as number;
    }
    if (!Object.keys(first).length) continue;
    const hand = rig3dPose(doc, { ...(this.pose3d.get(actor) ?? {}), ...first })[`arm${side}2`]?.to;
    const full: Rig3dValues = Object.fromEntries([`arm${side}1`, `arm${side}2`].map((b) => [b, { rotation: 0, turn: 0, spread: 0, ...(first[b] ?? {}) }]));
    if (hand) this.arm3d(actor, hand, at, 0.3, side, full);
  }
  for (let t0 = at; t0 < end - 0.05; t0 += c.duration) {
    for (const [ch, keys] of arms) {
      let prev = 0;
      for (const [kt, v] of keys) {
        const t = t0 + kt;
        if (t > end) break;
        if (t > at + 1e-6) this.set(actor, ch, v, t0 + prev, Math.max(0, kt - prev), "sineInOut");
        prev = kt;
      }
    }
    if (!c.loop) break;
  }
  for (const side of ["F", "B"] as const) if (arms.some(([k]) => k.startsWith(`bones.arm${side}`))) {
    this.armBusy.push({ actor, side, t0: at, t1: end });
    this.armRest(actor, end, 0.45, side);
  }
  if (this.hasPart(actor, "handF")) this.set(actor, "parts.handF.variant", "open", at);
  return true;
}

/**
 * Holding a baby (or anyone small) in the arms: both arms in front of the chest in 3D, the little
 * one sitting on them (riding the near hand), drawn in front; until `until`, then put down beside.
 */
export function cradle(this: BlockScene, adult: string, baby: string, at: number, until?: number) {
  if (!this.present.includes(baby)) return this.issue("error", `${adult} cannot cradle "${baby}": not in the block`);
  if (!this.is3d(adult) || !this.point3d(adult, "chest")) return this.issue("error", `${adult} cannot cradle: needs a 2.5D rig with a chest point (rig3d.points.chest)`);
  this.closeOK.push({ a: adult, b: baby, t0: at - 0.5, t1: (until ?? Infinity) + 1 });
  const chest = this.point3d(adult, "chest")!;
  // (The forearms across the belly, a seat for the little one.)
  this.arm3d(adult, [chest[0] - 6, chest[1] + 70, chest[2] + 22], at, 0.5, "F");
  this.arm3d(adult, [chest[0] + 26, chest[1] + 64, chest[2] + 16], at, 0.5, "B");
  // The little one sits: thighs forward, shins down.
  for (const side of ["F", "B"]) {
    this.set(baby, `bones.leg${side}1.rotation`, -90, at - 0.3, 0.3);
    this.set(baby, `bones.leg${side}2.rotation`, 80, at - 0.3, 0.3);
    if (this.hasChain(baby, `foot${side}`)) this.set(baby, `ik.foot${side}.mix`, 0, at - 0.3, 0.2);
  }
  this.face(baby, this.facing(adult, at) ? "right" : "left", at);
  this.push({ at: this.t(at), actor: baby, action: "mount", on: adult, anchor: "hand", point: this.hipOf(baby), duration: 0.5, facing: "own" });
  // Drawn in front of the adult while held (the depth is a stepped track: back to its own after).
  const adultZ = (this.actors.find((x) => x.id === adult) as { z?: number } | undefined)?.z ?? 0;
  const babyZ = (this.actors.find((x) => x.id === baby) as { z?: number } | undefined)?.z ?? 0;
  this.set(baby, "z", adultZ + 0.5, at);
  this.shadow(baby, at, { hide: true }, 0.3);
  if (until !== undefined) {
    this.push({ at: this.t(until), actor: baby, action: "mount", on: null, duration: 0.5 });
    for (const side of ["F", "B"] as const) this.armRest(adult, until, 0.45, side);
    this.set(baby, "z", babyZ, until + 0.5);
    for (const side of ["F", "B"]) {
      this.set(baby, `bones.leg${side}1.rotation`, 0, until, 0.4);
      this.set(baby, `bones.leg${side}2.rotation`, 0, until, 0.4);
      if (this.hasChain(baby, `foot${side}`)) this.set(baby, `ik.foot${side}.mix`, 1, until + 0.3, 0.2);
    }
    this.shadow(baby, until, { hide: false }, 0.3);
  }
}

/** The arms a clip moves held at rest (no 3D pose under it) while it plays, kept for it. */
export function clearArms(this: BlockScene, actor: string, clip: string, at: number, until?: number) {
  const c = (this.kit.characters[this.characterOf(actor)]?.clips as Record<string, { duration: number; tracks: Record<string, unknown> }> | undefined)?.[clip];
  if (!c) return;
  const end = (until ?? at + c.duration) + 0.1;
  for (const side of ["F", "B"] as const) {
    if (!Object.keys(c.tracks).some((k) => k.startsWith(`bones.arm${side}`))) continue;
    this.cutArm(actor, side, at - 0.1, end);
    for (const b of [`arm${side}1`, `arm${side}2`]) for (const k of ["rotation", "turn", "spread"]) this.set(actor, `bones.${b}.${k}`, 0, at - 0.1, 0.2, "easeInOut");
    this.armBusy.push({ actor, side, t0: at - 0.1, t1: end });
  }
}

/** Talking hands while seated: the near hand up in front of the chest and back, a beat every ~1.6 s. */
export function talkSeated(this: BlockScene, actor: string, s: number, e: number) {
  const chest = this.point3d(actor, "chest");
  if (!chest) return;
  const d = e - s;
  const n = Math.max(1, Math.round(d / 1.6));
  // (Its own moves are automatic: they do not keep later gestures away.)
  const busy = this.armBusy.length;
  for (let k = 0; k < n; k++) {
    const t0 = s + 0.15 + (k * d) / n, span = d / n;
    // Not with an arm doing something else (holding a phone, a glass…): the other one, else none.
    const free = (sd: string) => !this.armBusy.some((b) => b.actor === actor && b.side === sd && b.t0 < t0 + span + 0.5 && b.t1 > t0 - 0.5);
    const hand: "F" | "B" | undefined = free("F") ? "F" : free("B") ? "B" : undefined;
    if (!hand) continue;
    const up = Math.min(0.45, span * 0.3);
    // In front of the chest, a little lower and out, varying from beat to beat.
    const side = k % 2 ? 1 : -1;
    // (The far hand mirrors the chest point; its gesture smaller, lower.)
    const x = hand === "F" ? chest[0] + side * 6 : -chest[0] + side * 4, lower = hand === "F" ? 0 : 14;
    this.arm3d(actor, [x, chest[1] + 28 + lower + (k % 3) * 6, chest[2] - 4], t0 + up, up, hand);
    if (this.hasPart(actor, `hand${hand}`)) this.set(actor, `parts.hand${hand}.variant`, "open", t0);
    this.armRest(actor, t0 + Math.max(up + 0.3, span * 0.75), Math.min(0.5, span * 0.25), hand);
  }
  for (const hand of ["F", "B"]) if (this.hasPart(actor, `hand${hand}`) && !this.armBusy.some((b) => b.actor === actor && b.side === hand && b.t0 <= e && b.t1 > e)) this.set(actor, `parts.hand${hand}.variant`, null, e + 0.2);
  this.armBusy.length = busy;
}
