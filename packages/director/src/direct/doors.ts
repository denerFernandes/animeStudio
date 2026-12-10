/**
 * Doors: going into and coming out of something that stands in the block (a fixture, a piece of
 * furniture, a vehicle), and its door opening and closing for whoever goes through.
 */
import type { BlockScene } from "./scene";
import { r3 } from "./shared";
import { closest } from "./vocabulary";

/** The step through a doorway (seconds), how much smaller they are a step inside, and the fade. */
const STEP = 0.3, DEPTH = 0.9, FADE = 0.2;
/**
 * A door stays open for the next one through when they set off for it within `AGAIN` seconds of
 * when it would close and get there within `WAIT` seconds of it.
 */
const AGAIN = 0.8, WAIT = 3;
/** Sides of the set an entrance comes from (anything else names something to come out of). */
const SIDES = ["left", "right", "top"];

/** Whether an entrance's `from` names something to come out of, not a side of the set. */
export function isDoorway(this: BlockScene, from: unknown): from is string {
  return typeof from === "string" && !SIDES.includes(from);
}

/** What stands in the block and can be gone into: fixtures, furniture, vehicles (never the cast). */
export function things(this: BlockScene): string[] {
  return this.actors.map((a) => a.id as string).filter((id) => !this.kit.cast[id]);
}

/** The doorway of a thing at a moment (scene x): its rig's `door` anchor, else its middle. */
export function doorway(this: BlockScene, thing: string, abs: number): number {
  const a = this.actors.find((x) => x.id === thing) as { scale?: number; flip?: boolean; character: string } | undefined;
  const at = ((this.kit.characters[a?.character ?? ""]?.anchors ?? {}) as Record<string, { at: [number, number] }>).door?.at;
  return this.xAt(thing, abs) + (at ? at[0] * (a?.scale ?? 1) * (a?.flip ? -1 : 1) : 0);
}

/**
 * When something that is on the move at a moment has come to a halt (a bus pulling in): that
 * moment itself when it stands.
 */
export function standsFrom(this: BlockScene, thing: string, abs: number): number {
  let t = abs;
  for (const k of this.walks.filter((k) => k.actor === thing).sort((p, q) => p.t0 - q.t0)) if (k.t0 <= t + 1e-6 && k.t1 > t) t = k.t1;
  return t;
}

/** Length of a clip of an actor's rig (0 when it has none). */
export function clipLength(this: BlockScene, actor: string, clip: string): number {
  return ((this.kit.characters[this.characterOf(actor)]?.clips ?? {}) as Record<string, { duration?: number }>)[clip]?.duration ?? 0;
}

/** Whether the actor's rig draws a view (a pose of its `view` control). */
export function drawsView(this: BlockScene, actor: string, view: string): boolean {
  return this.hasControl(actor, "view") && this.hasPose(actor, "view", view);
}

/** How long a turn from one view to another takes (the drawings in between, on twos). */
export function turnTime(this: BlockScene, actor: string, from: string, to: string): number {
  const order = this.viewOrder(actor);
  if (order && order.includes(from) && order.includes(to)) return Math.max(0, this.viewPath(order, from, to).length - 1) * this.twos();
  return this.hasClip(actor, "turn") ? 0.12 : 0;
}

/**
 * The actor's opacity goes to `to` over `dur` seconds from `abs` (keys on its track, in time
 * order; what was planned after that moment is dropped). Visible unless a key says otherwise.
 */
export function fadeTo(this: BlockScene, actor: string, abs: number, to: number, dur = 0) {
  const key = `actors.${actor}.opacity`;
  const tr = (this.tracks[key] ?? [[0, 1]]) as [number, number, string?][];
  const t = this.t(abs);
  const before = tr.filter((k) => k[0] < t - 1e-6), next = tr.find((k) => k[0] >= t - 1e-6);
  const last = before[before.length - 1] ?? tr[0];
  // (Where it is then: part-way through a fade under way, else what the last key left.)
  const from = before.length && next && next[0] > last[0] ? last[1] + ((next[1] - last[1]) * (t - last[0])) / (next[0] - last[0]) : before.length ? last[1] : tr[0][1];
  this.tracks[key] = [...before, [t, r3(from), "linear"], [r3(t + Math.max(dur, 0.001)), to, "linear"]];
}

/**
 * Goes in through the door of something: walks to its doorway (setting off at `at`; with `until`,
 * there by then), the door opening as they come up to it (never before the beat's moment), turns
 * their back to us when the rig draws it, steps in — a step into the depth, fading — and is gone:
 * nothing of them is drawn (the shoes, the shadow, what they hold) until they come out. One at a
 * time through a doorway: the next one sets off so as to get there when it is free. Something
 * still on the move (a bus pulling in) is walked up to where it will stand, and gone into once it
 * stands; one that pulls away before they are through its door leaves them outside, where it stood.
 */
export function goIn(this: BlockScene, actor: string, thing: string, at: number, o: { run?: boolean; until?: number; door?: boolean } = {}) {
  if (!this.things().includes(thing)) return this.issue("error", `${actor} cannot go in through "${thing}": nothing with that id stands in block "${this.block.id}"${closest(thing, this.things())}`);
  const doors = o.door !== false, openDur = doors ? this.clipLength(thing, "open") : 0;
  const mode = o.run ? "run" : "walk";
  const free = this.doorFree.get(thing) ?? -Infinity;
  at = Math.max(at, this.t0);
  const halt = this.standsFrom(thing, at), leaves = this.departs.get(thing) ?? Infinity;
  if (at >= leaves - 1e-6) return this.issue("error", `${actor} cannot go in through "${thing}": it has pulled away by then (have them set off before it leaves)`);
  const x0 = this.xAt(actor, at), x = this.doorway(thing, halt);
  const dur = Math.abs(x - x0) / this.speedOf(actor, mode);
  let arrive = at;
  if (Math.abs(x - x0) > 1) arrive = this.walk(actor, x, Math.max(at, free - dur), dur, { clip: mode, ...(o.until !== undefined ? { until: o.until } : {}) });
  // The door opens as they come up to it — once the thing stands; they go through once it is open and the doorway is free.
  const opened = Math.max(at, halt, arrive - openDur);
  let t = Math.max(arrive, opened + openDur, free);
  // It pulls away before they are through its door: they get to where it stood, and stay outside.
  if (t + STEP > leaves + 1e-6) return this.issue("warning", `${actor} does not get to "${thing}" in time: it pulls away ${r3(t + STEP - leaves)} s before they are through its door, and they stay outside (set off earlier, \`run: true\`, or have it leave later)`);
  this.insideHome.set(actor, x0);
  // (Still on their way when the block ends: the door is theirs from when they set off, and that is all.)
  if (t >= this.t1 - 1e-3) return void (doors && this.doorUses.push({ thing, claim: at, t0: opened, t1: Infinity }));
  const rest = this.viewAt(actor, t), s0 = this.scaleOf(actor);
  const away = rest !== "back" && this.drawsView(actor, "back");
  if (away) {
    t += this.turnTime(actor, rest, "back");
    this.view(actor, "back", t);
  }
  this.set(actor, "scale", r3(s0 * DEPTH), t, STEP, "easeIn");
  this.fadeTo(actor, t + STEP - FADE, 0, FADE);
  const gone = t + STEP;
  // (Unseen, they are themselves again for when they come out.)
  if (gone + 0.01 < this.t1) {
    this.set(actor, "scale", s0, gone + 0.01, 0);
    if (away) this.view(actor, rest, gone + 0.01, false);
  }
  this.busy.push({ actor, t0: arrive, t1: gone });
  this.doorFree.set(thing, gone);
  this.throughDoor.push({ actor, t: gone });
  if (doors) this.doorUses.push({ thing, claim: at, t0: opened, t1: gone + 0.05 });
}

/**
 * Comes out through the door of something they are inside: the door opens on the beat (of
 * something still on the move — a bus pulling in — once it stands), they appear in the doorway
 * facing us (a rig that draws it) — a step out of the depth — turn the way they go and walk to `x`
 * (default: their cast mark, or where they stood before going in).
 */
export function comeOut(this: BlockScene, actor: string, thing: string, at: number, x: number | undefined, o: { run?: boolean; door?: boolean } = {}) {
  if (!this.things().includes(thing)) return this.issue("error", `${actor} cannot come out of "${thing}": nothing with that id stands in block "${this.block.id}"${closest(thing, this.things())}`);
  const doors = o.door !== false, openDur = doors ? this.clipLength(thing, "open") : 0;
  const mode = o.run ? "run" : "walk";
  at = Math.max(at, this.t0);
  // The door opens on the beat — once the thing stands; they step out once it is open and the doorway is free.
  const show = Math.max(this.standsFrom(thing, at) + openDur, this.doorFree.get(thing) ?? -Infinity);
  const leaves = this.departs.get(thing) ?? Infinity;
  if (show + STEP > leaves + 1e-6) return this.issue("error", `${actor} cannot come out of "${thing}" then: it pulls away ${r3(show + STEP - leaves)} s before they are out of its door (bring them out earlier, or have it leave later)`);
  const door = this.doorway(thing, show), s0 = this.scaleOf(actor);
  const dest = x ?? this.insideHome.get(actor) ?? door;
  this.insideHome.delete(actor);
  this.jump(actor, door, show);
  // Unseen still: a step inside, turned the way they will go, facing us.
  const pre = Math.max(this.t0, show - 0.002);
  const rest = this.viewAt(actor, pre);
  const front = rest !== "front" && this.drawsView(actor, "front");
  const going = Math.abs(dest - door) > 1;
  if (going && this.facing(actor, pre) !== dest > door) this.face(actor, dest > door ? "right" : "left", pre);
  if (front) this.view(actor, "front", pre, false);
  this.set(actor, "scale", r3(s0 * DEPTH), pre, 0);
  this.set(actor, "scale", s0, show, STEP, "easeOut");
  this.fadeTo(actor, show, 1, FADE);
  let out = show + STEP;
  if (front) {
    out += this.turnTime(actor, "front", rest);
    this.view(actor, rest, out);
  }
  if (going) this.walk(actor, dest, out, Math.abs(dest - door) / this.speedOf(actor, mode), { clip: mode });
  this.busy.push({ actor, t0: show, t1: out });
  this.doorFree.set(thing, out);
  this.throughDoor.push({ actor, t: show });
  if (doors) this.doorUses.push({ thing, claim: show - openDur, t0: show - openDur, t1: out + 0.25 });
}

/**
 * Once everything that stands in the block is placed: whoever is inside something is at its
 * doorway (unseen: a look at them goes to the door).
 */
export function placeInside(this: BlockScene) {
  // (A vehicle that pulls in later is not there yet: whoever is inside it comes with it.)
  const later = (this.block.beats ?? []).filter((b) => b.do === "vehicle" && typeof b.id === "string").map((b) => b.id as string);
  for (const [actor, thing] of this.insideOf) {
    if (!this.things().includes(thing)) {
      if (!later.includes(thing)) this.issue("error", `${actor} cannot be inside "${thing}": nothing with that id stands in block "${this.block.id}"${closest(thing, [...this.things(), ...later])}`);
      continue;
    }
    const x = this.doorway(thing, this.t0), a = this.actors.find((k) => k.id === actor);
    if (a) a.x = Math.round(x);
    this.x0[actor] = x;
  }
}

/**
 * The doors, once every beat is staged: the rig's `open` clip plays for each stretch its door is
 * needed and its `close` clip after it — unless the block ends first. A door someone sets off for
 * while it is open (or less than 0.8 s after it would close) stays open for them when they get
 * there within 3 s: it is not shut in the face of whoever is walking up to it, and it does not
 * hang open for someone still far away.
 */
export function settleDoors(this: BlockScene) {
  const byThing = new Map<string, { claim: number; t0: number; t1: number }[]>();
  for (const u of this.doorUses) (byThing.get(u.thing) ?? byThing.set(u.thing, []).get(u.thing)!).push({ claim: u.claim, t0: u.t0, t1: u.t1 });
  for (const [thing, uses] of byThing) {
    const spans: { t0: number; t1: number }[] = [];
    for (const u of uses.sort((a, b) => a.t0 - b.t0)) {
      const last = spans[spans.length - 1];
      if (last && u.claim <= last.t1 + AGAIN && u.t0 <= last.t1 + WAIT) last.t1 = Math.max(last.t1, u.t1);
      else spans.push({ t0: u.t0, t1: u.t1 });
    }
    for (const sp of spans) {
      if (this.hasClip(thing, "open") && sp.t0 < this.t1 - 0.05) this.holdClip(thing, "open", sp.t0);
      if (this.hasClip(thing, "close") && sp.t1 < this.t1 - 0.05) this.holdClip(thing, "close", sp.t1);
    }
  }
}
