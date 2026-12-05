/**
 * Props in flight and on the ground: keyed moves, throws, rolls and dribbles.
 */
import type { Place } from "../types";
import type { BlockScene } from "./scene";
import { r3, type Key } from "./shared";

export function propKeys(this: BlockScene, prop: string, keys: [number, number, number, number, number?][], ease = "sineInOut") {
  const st = this.propStates.get(prop);
  if (!st) return this.issue("error", `unknown prop "${prop}"`);
  for (const [abs, x, y, s, rot] of keys) {
    st.x.push([this.t(abs), Math.round(x), ease]);
    st.y.push([this.t(abs), Math.round(y), ease]);
    st.scale.push([this.t(abs), r3(s), ease]);
    if (rot !== undefined) st.rotation.push([this.t(abs), Math.round(rot), ease]);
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
  const yk: Key[] = [[this.t(at), Math.round(g - 120)], [this.t(at + 0.6), Math.round(top), "easeOut"], [this.t(at + 1.3), Math.round(g), "easeIn"]];
  st.x.push([this.t(at), Math.round(x0)], [this.t(at + 1.3), Math.round(x1), "linear"]);
  st.y.push(...yk);
  st.scale.push([this.t(at), 1]);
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
  const T = Math.max(0.8, until - at);
  const keys: [number, number, number, number, number][] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const e = 1 - (1 - u) ** 2;
    const x = x0 + (x1 - x0) * e;
    const depth = far ? Math.min(1, Math.max(0, (u - 0.25) / 0.6)) : 0;
    const s = 1 + (ds - 1) * depth;
    const ground = far ? near + ((this.setDef.ground.far! - st.radius * ds) - near) * depth : near;
    const hop = Math.abs(Math.sin(u * Math.PI * 3)) * 60 * (1 - u) * s;
    keys.push([at + u * T, x, ground - hop, s, ((x - x0) / (st.radius * s)) * (180 / Math.PI)]);
  }
  this.release(prop, at);
  this.propKeys(prop, keys);
  if (far) this.props.find((p) => p.id === prop)!.z = 0.5;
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
  for (let t = at; t <= until + 1e-6; t += period) {
    st.x.push([this.t(t), X(top[0])], [this.t(t + period * 0.2), X(push[0])]);
    st.y.push([this.t(t), Y(top[1])], [this.t(t + period * 0.2), Y(push[1]), "linear"], [this.t(t + period * 0.45), Math.round(this.setDef.ground.near - st.radius), "easeIn"]);
  }
}

export function facing(this: BlockScene, actor: string, abs: number): boolean {
  let right = this.facing0[actor] ?? true;
  for (const a of this.script.filter((a) => a.actor === actor && a.at <= this.t(abs)).sort((x, y) => x.at - y.at)) {
    if (a.action === "face") right = a.direction === "right";
    if (a.action === "walkTo") right = (a.x as number) >= this.xAt(actor, this.t0 + a.at - 0.01);
  }
  return right;
}
