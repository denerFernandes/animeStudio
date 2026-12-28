/**
 * Props in flight and on the ground: keyed moves, throws, rolls and dribbles.
 */
import { type CompiledScene, type SceneDoc, type ToonDoc, compileScene, makeTrack, propPlacement, sampleTrack, type Key as TrackKey } from "@anime-studio/core";
import { drawnBounds } from "@anime-studio/kit";
import type { Place } from "../types";
import type { BlockScene } from "./scene";
import { r3, type Key } from "./shared";

/** The placement channels a prop's own tracks move. */
type PropChannel = "x" | "y" | "scale" | "rotation";

/** What a prop's own tracks (not a hand) give on a channel at a moment, from the keys so far: else where it was put in the set. */
export function propOwn(this: BlockScene, prop: string, channel: PropChannel, abs: number): number {
  const keys = this.propStates.get(prop)?.[channel] ?? [], t = this.t(abs);
  const rest = (this.props.find((p) => p.id === prop)?.[channel] as number | undefined) ?? (channel === "scale" ? 1 : 0);
  // (Before its first key it is still where it was put.)
  if (!keys.length || t < Math.min(...keys.map((k) => k[0]))) return rest;
  return sampleTrack(makeTrack(keys.map(([at, v, ease]) => ({ t: at, v, ...(ease ? { ease } : {}) }) as TrackKey)), t) as number;
}

/**
 * New keys on one of a prop's tracks, in time order. Up to the first of them the prop stands still:
 * a key eases in from the one before however long ago that was, so a prop lying on the floor (or in
 * someone's hand, its tracks unseen) would slide all that time towards where it goes next — and one
 * with no key yet would be there from the start of the scene. When it goes on from where it is, its
 * first key says so by itself; put somewhere else, it steps there at that moment.
 */
export function propTrack(this: BlockScene, prop: string, channel: PropChannel, keys: Key[]) {
  if (!keys.length) return;
  const st = this.propStates.get(prop)!, [at, v] = keys[0], was = this.propOwn(prop, channel, this.t0 + at);
  this.propStop(prop, this.t0 + at, [channel]);
  if (v === was) return void (keys.length > 1 && st[channel].push(...keys));
  if (!st[channel].length && at > 0) st[channel].push([0, was]);
  st[channel].push([at, v, "step"], ...keys.slice(1));
}

/** A prop's own motion ends at a moment (caught halfway through a roll): what was still planned is dropped, and it stays where it had got to. */
export function propStop(this: BlockScene, prop: string, abs: number, channels: readonly PropChannel[] = ["x", "y", "scale", "rotation"]) {
  const st = this.propStates.get(prop), t = this.t(abs);
  for (const ch of st ? channels : []) {
    if (!st![ch].some((k) => k[0] > t)) continue;
    const was = this.propOwn(prop, ch, abs);
    st![ch] = [...st![ch].filter((k) => k[0] < t), [t, r3(was), "linear"]];
  }
}

export function propKeys(this: BlockScene, prop: string, keys: [number, number, number, number, number?][], ease = "sineInOut") {
  if (!this.propStates.has(prop)) return this.issue("error", `unknown prop "${prop}"`);
  this.propTrack(prop, "x", keys.map(([abs, x]) => [this.t(abs), Math.round(x), ease]));
  this.propTrack(prop, "y", keys.map(([abs, , y]) => [this.t(abs), Math.round(y), ease]));
  this.propTrack(prop, "scale", keys.map(([abs, , , s]) => [this.t(abs), r3(s), ease]));
  this.propTrack(prop, "rotation", keys.filter((k) => k[4] !== undefined).map(([abs, , , , rot]) => [this.t(abs), Math.round(rot!), ease]));
}

/** How large things are drawn where someone stands: 1 on the near ground, the set's `depthScale` across on the far one. */
export function depthAt(this: BlockScene, actor: string, abs: number): number {
  return this.groundY(actor, abs) !== this.setDef.ground.near ? (this.setDef.depthScale ?? 0.6) : 1;
}

/**
 * What someone has in their hands falls to the floor beside them, clear of their tucked body: a shell
 * has no hands to hold it. What hangs on the body, or sits on the head, stays there.
 */
export function emptyHands(this: BlockScene, actor: string, at: number) {
  const s = this.depthAt(actor, at), dir = this.facing(actor, at) ? 1 : -1;
  const character = this.characterOf(actor), box = drawnBounds(this.kit.characters[character] as ToonDoc, this.viewAt(actor, at), { controls: { tuck: "in" } });
  const half = (box ? Math.max(-box[0], box[2]) : (this.member(actor)?.rig.extent.front ?? 60)) * this.scaleOf(actor);
  for (const [id, st] of this.propStates) {
    if (!st.heldBy.some((h) => h.actor === actor && h.t0 <= at && h.t1 === Infinity && !h.onHead) || this.hung.get(id)?.actor === actor) continue;
    this.fallTo(id, at, this.xAt(actor, at) + dir * (half + st.radius * s), this.groundY(actor, at) - st.radius * s, s);
  }
}

/** Slips out of the hand that holds it and falls to a scene point, turning the way it was drawn; from where the hand is then, known once the block is staged (`settleFalls`). */
export function fallTo(this: BlockScene, prop: string, at: number, x: number, y: number, scale: number) {
  const st = this.propStates.get(prop)!, t = this.t(at);
  this.release(prop, at);
  // (As the block opens there is nothing to see it fall from: it lies there.)
  if (t < 0.05) return this.propKeys(prop, [[at, x, y, scale]]);
  this.propTrack(prop, "scale", [[t, r3(scale)]]);
  const keys = {} as (typeof this.pendingFalls)[number]["keys"];
  for (const [ch, to] of [["x", Math.round(x)], ["y", Math.round(y)], ["rotation", this.propOwn(prop, "rotation", at)]] as const) {
    this.propStop(prop, at, [ch]);
    if (!st[ch].length && t > 0) st[ch].push([0, this.propOwn(prop, ch, this.t0)]);
    keys[ch] = [[t, ch === "y" ? to - 100 : to, "step"], [r3(t + 0.35), to, ch === "y" ? "easeIn" : "linear"]];
    st[ch].push(...keys[ch]);
  }
  this.pendingFalls.push({ prop, at, keys });
}

/** Where the props that fell out of a hand fell from, as the staged scene has them the moment before; the higher, the longer the fall. */
export function settleFalls(this: BlockScene, doc: SceneDoc) {
  if (!this.pendingFalls.length) return;
  let scene: CompiledScene;
  try {
    scene = compileScene(doc, { characters: this.kit.characters } as never);
  } catch {
    return; // (A scene with a mistake in it: the checks say which.)
  }
  for (const { prop, at, keys } of this.pendingFalls) {
    const from = propPlacement(scene, scene.props.find((p) => p.id === prop)!, this.t(at) - 0.001);
    const to = { y: keys.y[1][1] as number, rotation: keys.rotation[1][1] as number };
    keys.x[0][1] = Math.round(from.x);
    keys.y[0][1] = Math.round(from.y);
    // (The short way round.)
    keys.rotation[0][1] = r3(to.rotation + ((((from.rotation - to.rotation) % 360) + 540) % 360) - 180);
    const dur = Math.min(0.5, Math.max(0.1, Math.sqrt(Math.max(0, to.y - from.y) / 900)));
    for (const k of Object.values(keys)) k[1][0] = r3(k[0][0] + dur);
  }
}

/** Throw up and land in front of the thrower (or at a place). */
export function throwProp(this: BlockScene, who: string, prop: string, at: number, to?: Place) {
  this.play(who, "toss", at - 0.4);
  const st = this.propStates.get(prop)!;
  const dir = this.facing(who, at) ? 1 : -1;
  const x0 = this.xAt(who, at) + dir * 80 * this.scaleOf(who);
  const x1 = to ? this.placeX(to, at) : x0 + dir * 30;
  const g = this.setDef.ground.near - st.radius;
  this.release(prop, at);
  const top = this.setDef.ground.near - (this.member(who)?.rig.height ?? 250) * this.scaleOf(who) - 140;
  this.propTrack(prop, "x", [[this.t(at), Math.round(x0)], [this.t(at + 1.3), Math.round(x1), "linear"]]);
  this.propTrack(prop, "y", [[this.t(at), Math.round(g - 120)], [this.t(at + 0.6), Math.round(top), "easeOut"], [this.t(at + 1.3), Math.round(g), "easeIn"]]);
  this.propTrack(prop, "scale", [[this.t(at), 1]]);
}

/** Roll (with a couple of small bounces) to a place; crossing to the far ground if it is there. */
export function roll(this: BlockScene, prop: string, to: Place, at: number, until: number) {
  const st = this.propStates.get(prop);
  if (!st) return this.issue("error", `unknown prop "${prop}"`);
  const x0 = this.propX(prop, at);
  const x1 = this.placeX(to, at);
  const near = this.setDef.ground.near - st.radius;
  const markY = this.markOf(to)?.y;
  const far = markY !== undefined && this.setDef.ground.far !== undefined && Math.abs(markY - this.setDef.ground.far) < Math.abs(markY - this.setDef.ground.near);
  const ds = this.setDef.depthScale ?? 0.6;
  // It sets off from where it lies, the size and the way round it is there (out of a hand: from the
  // ground at the holder's feet), and ends on the ground of the place.
  const holder = st.heldBy.find((h) => h.t0 <= at && h.t1 > at)?.actor;
  const s0 = holder ? this.depthAt(holder, at) : this.propOwn(prop, "scale", at), s1 = far ? ds : 1;
  const y0 = holder ? this.groundY(holder, at) - st.radius * s0 : this.propOwn(prop, "y", at), y1 = far ? this.setDef.ground.far! - st.radius * ds : near;
  const turned = this.propOwn(prop, "rotation", at);
  const T = Math.max(0.8, until - at);
  const keys: [number, number, number, number, number][] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const e = 1 - (1 - u) ** 2;
    const x = x0 + (x1 - x0) * e;
    const depth = Math.min(1, Math.max(0, (u - 0.25) / 0.6));
    const s = s0 + (s1 - s0) * depth;
    const ground = y0 + (y1 - y0) * depth;
    const hop = Math.abs(Math.sin(u * Math.PI * 3)) * 60 * (1 - u) * s;
    keys.push([at + u * T, x, ground - hop, s, turned + ((x - x0) / (st.radius * s)) * (180 / Math.PI)]);
  }
  this.release(prop, at);
  this.propKeys(prop, keys);
  // (Behind everyone from when it leaves for the far ground, until it is back on the near one.)
  st.depths.push({ at: far ? at : at + T, far });
}

/** Bouncing a prop in sync with the `dribble` clip: the palm meets it at the top of each bounce. */
export function dribble(this: BlockScene, who: string, prop: string, at: number, until: number) {
  const st = this.propStates.get(prop);
  if (!st) return this.issue("error", `unknown prop "${prop}"`);
  const period = (this.kit.characters[this.characterOf(who)]?.clips?.dribble as { duration?: number } | undefined)?.duration ?? 0.6;
  const top = this.handIn(who, "dribble", 0);
  const push = this.handIn(who, "dribble", period * 0.2);
  const s = this.scaleOf(who);
  const dir = this.facing(who, at) ? 1 : -1;
  const x = this.xAt(who, at);
  const contact = 10 * s + st.radius;
  const X = (lx: number) => Math.round(x + dir * lx * s);
  const Y = (ly: number) => Math.round(this.setDef.ground.near + ly * s + contact);
  this.release(prop, at);
  this.play(who, "dribble", at, until - at, { fadeIn: 0.05 });
  const xs: Key[] = [], ys: Key[] = [];
  for (let t = at; t <= until + 1e-6; t += period) {
    xs.push([this.t(t), X(top[0])], [this.t(t + period * 0.2), X(push[0])]);
    ys.push([this.t(t), Y(top[1])], [this.t(t + period * 0.2), Y(push[1]), "linear"], [this.t(t + period * 0.45), Math.round(this.setDef.ground.near - st.radius), "easeIn"]);
  }
  this.propTrack(prop, "x", xs);
  this.propTrack(prop, "y", ys);
  this.propTrack(prop, "scale", [[this.t(at), 1]]);
}

export function facing(this: BlockScene, actor: string, abs: number): boolean {
  let right = this.facing0[actor] ?? true;
  for (const a of this.script.filter((a) => a.actor === actor && a.at <= this.t(abs)).sort((x, y) => x.at - y.at)) {
    if (a.action === "face") right = a.direction === "right";
    if (a.action === "walkTo") right = (a.x as number) >= this.xAt(actor, this.t0 + a.at - 0.01);
  }
  return right;
}
