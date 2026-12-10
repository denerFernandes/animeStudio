/**
 * Fixtures (traffic lights, switches…) and pressing them.
 */
import type { Beat } from "../types";
import type { BlockScene } from "./scene";
import { r3, type Action } from "./shared";
import { closest } from "./vocabulary";

/**
 * Changes a set fixture: a clip of its rig named like the value (`open`, `close`, `slide`…) plays
 * once from that moment and holds its last pose to the end of the block; a later clip of that
 * fixture takes over what it moves from where the earlier ones left it (a short blend: `close` from
 * the open door, `depart` from where `arrive` stopped — never through the rig's rest pose or the
 * fixture's looping `clip`), and whatever it does not move stays as it was (the doors stay open
 * while the lights flash). `done`: the clip is over already — its last pose at once, with no motion
 * (the doors open when the block starts, after a cut). Any other value sets the fixture's channel
 * (a traffic light's `red`). Something else that stands in the block (a vehicle named by its beat,
 * a piece of furniture) plays its clips the same way.
 */
export function fixture(this: BlockScene, id: string, value: unknown, at: number, done = false) {
  const f = this.setDef.fixtures?.find((x) => x.id === id);
  if (!f) {
    // Something else that stands in the block (a vehicle named by its beat, a piece of furniture): its clips play the same way.
    if (typeof value === "string" && this.things().includes(id)) {
      if (this.hasClip(id, value)) return void this.holdClip(id, value, at, done);
      return this.issue("error", `"${id}" has no clip "${value}"${closest(value, Object.keys(this.kit.characters[this.characterOf(id)]?.clips ?? {}))}`);
    }
    return this.issue("error", `unknown fixture "${id}"${closest(id, [...(this.setDef.fixtures ?? []).map((x) => x.id), ...this.things()])}`);
  }
  const clips = (this.kit.characters[f.character]?.clips ?? {}) as Record<string, unknown>;
  if (typeof value === "string" && clips[value]) return void this.holdClip(f.id, value, at, done);
  this.set(f.id, f.channel ?? "parts.light.variant", value, at);
}

/**
 * A clip of something that stands in the block (a fixture, furniture, a vehicle) played once and
 * held on its last pose to the end of the block (a long instance: the scene holds a clip played
 * once on its last pose while it lasts). The clips before it are still held under it — the scene
 * applies a layer's clips in the order they start — so each one fades in over the pose the earlier
 * ones left, not over the default one (`settleHeldClips`).
 */
export function holdClip(this: BlockScene, id: string, clip: string, at: number, done = false) {
  const t = this.t(at);
  const play: Action = { at: t, actor: id, action: "play", clip, loop: false, duration: r3(Math.max(0.1, this.t1 - this.t0 - t)), fadeIn: 0.05, fadeOut: 0, layer: 1, ...(done ? { from: this.clipLength(id, clip) } : {}) };
  this.push(play);
  (this.heldClips.get(id) ?? this.heldClips.set(id, []).get(id)!).push(play);
}

/** Once every held clip of the block is known: the first of a thing comes in at once, each later one blends from the pose held under it. */
export function settleHeldClips(this: BlockScene) {
  // (One that is done already is simply there: no blend into it.)
  for (const plays of this.heldClips.values()) [...plays].sort((a, b) => a.at - b.at).forEach((p, i) => (p.fadeIn = p.from !== undefined ? 0 : i ? 0.15 : 0.05));
}

/**
 * Presses something (a doorbell, a lift button, an intercom, a switch on a prop): walks within the
 * arm's real reach of it if needed (the rig's shoulder and arm length) — on the side they come from,
 * facing the way they go, then facing it — reaches a free hand to it (a
 * fixture's or furniture's anchor named in `at` ("bell.high"), else its `press`, `button` or `top`
 * anchor; a prop's `grip` or first point), pushes in (0.12 s), holds (0.1 s, or until `until`), comes back
 * (0.2 s) and lets go. With `value`, the fixture changes at the press (a doorbell lights up).
 */
export function press(this: BlockScene, actor: string, b: Beat, at: number, until?: number) {
  const spec = typeof b.at === "string" ? b.at : "";
  const [id, named] = spec.includes(".") ? [spec.slice(0, spec.indexOf(".")), spec.slice(spec.indexOf(".") + 1)] : [spec, undefined];
  const fixtures = (this.setDef.fixtures ?? []).map((f) => f.id);
  const rigs = [...fixtures, ...this.furnitureOf.keys()];
  const known = [...rigs, ...this.propStates.keys()];
  if (!known.includes(id)) return this.issue("error", `line ${b.line} "press": ${actor} cannot press "${spec}": no fixture, furniture or prop with that id${closest(id, known)}`);
  if (b.value !== undefined && !fixtures.includes(id)) this.issue("error", `line ${b.line} "press": "${id}" is not a set fixture: \`value\` changes a fixture (the press still happens)`);
  const s = this.scaleOf(actor), rig = this.member(actor)?.rig;
  // Where the finger goes (scene px), and the reach target (a rig's anchor, followed; a prop's point; a scene point).
  let point: [number, number], target: unknown;
  if (rigs.includes(id)) {
    const anchors = (this.kit.characters[this.characterOf(id)]?.anchors ?? {}) as Record<string, unknown>;
    if (named && !anchors[named]) return this.issue("error", `line ${b.line} "press": "${id}" has no anchor "${named}"${closest(named, Object.keys(anchors))}`);
    const anchor = named ?? ["press", "button", "top"].find((n) => anchors[n]);
    const p = anchor ? this.placedAnchor(id, anchor) : undefined;
    if (anchor && p) [point, target] = [p, { actor: id, anchor }];
    else {
      // No anchor to press: the top of its drawing, in the middle.
      const x = this.xAt(id, at), top = this.drawnTop(id, x);
      point = [x, Number.isFinite(top) ? top : this.setDef.ground.near - 100];
      target = [Math.round(point[0]), Math.round(point[1])];
    }
  } else {
    if (named) this.issue("warning", `line ${b.line} "press": a prop has no anchors ("${named}" ignored): its grip is pressed`);
    const pts = this.kit.props[this.propKinds.get(id) ?? ""]?.points ?? {};
    const pt = pts.grip ?? Object.values(pts)[0];
    point = [this.propX(id, at) + (pt?.[0] ?? 0), this.propY(id, at) + (pt?.[1] ?? 0)];
    target = pt ? { prop: id, point: pt } : [Math.round(point[0]), Math.round(point[1])];
  }
  // Where they press from: the side they come from (once any walk under way has arrived), facing it.
  const settle = Math.max(at, ...this.walks.filter((w) => w.actor === actor && w.t0 < at).map((w) => w.t1));
  const x0 = this.xAt(actor, settle);
  const from = x0 <= point[0] ? -1 : 1;
  const right = from < 0;
  // The hand: the one asked for, else a free one after they turn to it (the near one first).
  const side: "F" | "B" = b.hand === "F" || b.hand === "B" ? b.hand : this.pressHand(actor, settle, right, spec);
  const chain = `hand${side}`;
  if (!this.hasChain(actor, chain)) return this.issue("error", `line ${b.line} "press": ${actor} has no IK chain "${chain}" to reach with`);
  // Within the arm's real reach: the shoulder (the rig's, at their scale, over the ground) at most
  // 0.9 arm lengths from the point — sideways up to 0.7 of it, nearer when the point is high.
  const L = (rig?.armLength?.[side] ?? 80) * s, reachLen = 0.9 * L;
  const sh = (rig?.shoulder?.[side] ?? [0, -110]) as [number, number];
  const shoulderDx = (right ? 1 : -1) * sh[0] * s;
  const shoulderY = this.groundY(actor, settle) + sh[1] * s;
  const dy = point[1] - shoulderY;
  const over = Math.abs(dy) - reachLen;
  if (dy < 0 && over > 0) this.issue("warning", `line ${b.line} "press": "${spec}" is ${Math.round(over)} px above ${actor}'s reach: they reach up as far as they can`);
  const most = over > 0 ? 0.4 * L : Math.sqrt(reachLen * reachLen - dy * dy);
  const d = over > 0 ? 0.25 * L : Math.min(most, 0.7 * L);
  // (How far the point is in front of the shoulder now: already within reach, they only turn to it.)
  const ahead = (point[0] - (x0 + shoulderDx)) * (right ? 1 : -1);
  const x = ahead >= 0 && ahead <= most ? x0 : point[0] + from * d - shoulderDx;
  const IN = 0.35, PUSH = 0.12, OUT = 0.2;
  let arrive = -Infinity;
  if (Math.abs(x - x0) > 1) {
    // Walks over beforehand when the block has the time (else the press waits for the arrival),
    // facing the way they go; the walk turns them, and they turn to the point on arrival.
    const dur = Math.abs(x - x0) / this.speedOf(actor, "walk");
    arrive = this.walk(actor, x, at - IN - PUSH - dur, dur);
  }
  // The press itself on the beat's moment (the hand on its way before it), or as soon as they are there.
  const pressAt = Math.max(at, arrive + IN + PUSH, this.t0 + IN + PUSH);
  const contact = pressAt - PUSH;
  this.face(actor, right ? "right" : "left", Math.max(arrive, contact - IN - 0.05));
  const hold = until !== undefined ? Math.max(0.1, until - pressAt) : 0.1;
  // The push: past the point along the reach (from the shoulder), then back on it.
  const sx = this.xAt(actor, pressAt) + shoulderDx;
  const dx = point[0] - sx, dl = Math.hypot(dx, dy) || 1, depth = Math.max(4, L * 0.08);
  const pushed = [Math.round(point[0] + (dx / dl) * depth), Math.round(point[1] + (dy / dl) * depth)];
  this.reach(actor, chain, target, contact - IN, IN);
  this.reach(actor, chain, pushed, contact, PUSH);
  this.reach(actor, chain, target, pressAt + hold, OUT);
  this.reach(actor, chain, null, pressAt + hold + OUT, 0.35);
  this.armBusy.push({ actor, side, t0: contact - IN, t1: pressAt + hold + OUT + 0.35 });
  this.busy.push({ actor, t0: contact - IN, t1: pressAt + hold + OUT + 0.35 });
  if (this.hasPart(actor, chain) && this.hasPartVariant(actor, chain, "point")) {
    this.set(actor, `parts.${chain}.variant`, "point", contact - IN);
    this.set(actor, `parts.${chain}.variant`, null, pressAt + hold + OUT);
  }
  if (b.value !== undefined && fixtures.includes(id)) this.fixture(id, b.value, pressAt);
}

/**
 * The hand that presses, once turned to face the point (`right`): the near one, else the far one,
 * when it holds nothing (a hung prop included), holds nobody's hand and no beat moves its arm; both
 * taken, the near one (warned). A 2.5D rig turning round keeps its props in the same hand, which
 * becomes the other side of the drawing.
 */
export function pressHand(this: BlockScene, actor: string, abs: number, right: boolean, spec: string): "F" | "B" {
  const turns = this.is3d(actor) && this.facing(actor, abs) !== right;
  const now = (sd: "F" | "B"): "F" | "B" => (turns ? (sd === "F" ? "B" : "F") : sd);
  const free = (sd: "F" | "B") => this.handFree(actor, now(sd), abs) && !this.armBusy.some((b) => b.actor === actor && b.side === now(sd) && b.t0 < abs + 0.5 && b.t1 > abs - 0.6);
  const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, unknown>;
  if (free("F")) return "F";
  if (anchors.handB && this.hasChain(actor, "handB") && free("B")) return "B";
  this.issue("warning", `${actor} presses "${spec}" with the near hand although it is busy (holding something, holding someone's hand or in a gesture) and the other one is too`);
  return "F";
}

export function hasPartVariant(this: BlockScene, actor: string, part: string, variant: string) {
  return !!((this.kit.characters[this.characterOf(actor)]?.parts ?? []) as { id: string; variants?: Record<string, unknown> }[]).find((p) => p.id === part)?.variants?.[variant];
}
