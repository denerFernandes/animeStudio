/**
 * Flying actors: wings, flight paths, flying in, landing.
 */
import type { Place } from "../types";
import type { BlockScene } from "./scene";
import { r3 } from "./shared";

/** Characters that fly: `meta.canFly` on the rig, or a `fly` clip. Wings beat with `fly`, else `flap`. */
export function canFly(this: BlockScene, actor: string) {
  const doc = this.kit.characters[this.characterOf(actor)] as unknown as { meta?: { canFly?: boolean }; clips?: Record<string, unknown> } | undefined;
  return !!doc?.meta?.canFly || !!doc?.clips?.fly;
}

export function groundOf(this: BlockScene, actor: string) {
  return !!(this.kit.characters[this.characterOf(actor)]?.skeleton as { id: string }[] | undefined)?.some((b) => b.id === "ground");
}

export function wings(this: BlockScene, actor: string) {
  return this.hasClip(actor, "fly") ? "fly" : this.hasClip(actor, "flap") ? "flap" : undefined;
}

/**
 * One smooth flight along a cubic Bézier path (scene points), sampled finely so speed and height
 * change continuously (no stop in mid-air): `ease` spreads the progress (slow start and landing).
 * The body pitches with the direction of travel, the wings beat, and the ground shadow stays on
 * the floor, smaller and fainter the higher they are.
 */
export function flight(this: BlockScene, actor: string, path: [number, number][], at: number, dur: number, ease: (u: number) => number, lands: boolean) {
  const s = this.scaleOf(actor);
  const floor = this.groundY(actor, at);
  const doc = this.kit.characters[this.characterOf(actor)] as unknown as { skeleton?: { id: string }[]; parts?: { id: string }[] };
  const ground = doc.skeleton?.some((b) => b.id === "ground"), shadow = doc.parts?.some((p) => p.id === "shadow");
  const [p0, c1, c2, p3] = path;
  const bez = (u: number): [number, number] => {
    const a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, c = 3 * (1 - u) * u * u, d = u ** 3;
    return [a * p0[0] + b * c1[0] + c * c2[0] + d * p3[0], a * p0[1] + b * c1[1] + c * c2[1] + d * p3[1]];
  };
  const dirX = p3[0] >= p0[0] ? 1 : -1;
  this.face(actor, dirX > 0 ? "right" : "left", at);
  this.walks.push({ actor, t0: at, t1: at + dur, x0: p0[0], x1: p3[0] });
  const n = Math.max(6, Math.ceil(dur * 12));
  let prev = bez(0);
  for (let k = 1; k <= n; k++) {
    const t = at + ((k - 1) / n) * dur, d = dur / n;
    const p = bez(ease(k / n));
    const alt = Math.max(0, floor - p[1]);
    this.set(actor, "x", Math.round(p[0]), t, d, "linear");
    this.set(actor, "y", Math.round(p[1]), t, d, "linear");
    // Nose up when climbing, down when descending (gently), level at the end of a landing.
    const pitch = lands && k === n ? 0 : Math.max(-14, Math.min(14, (Math.atan2(p[1] - prev[1], Math.abs(p[0] - prev[0]) + 1e-3) * 180) / Math.PI * 0.35));
    this.set(actor, "rotation", r3(pitch * dirX), t, d, "linear");
    if (ground) this.set(actor, "bones.ground.y", r3(alt / s), t, d, "linear");
    if (shadow) this.set(actor, "parts.shadow.opacity", r3(Math.max(0.15, 1 - alt / 600)), t, d, "linear");
    prev = p;
  }
  const clip = this.wings(actor);
  if (clip) this.push({ at: this.t(at), actor, action: "play", clip, loop: true, duration: r3(dur), fadeIn: 0.15, fadeOut: 0.25 });
  this.sfx("fly", at);
}

/** A little squash on touching down. */
export function touchDown(this: BlockScene, actor: string, at: number) {
  if (this.anticipation > 0) return this.squash(actor, at);
  const s = this.scaleOf(actor);
  this.set(actor, "scale", [r3(s * 1.1), r3(s * 0.88)], at, 0.08, "easeOut");
  this.set(actor, "scale", s, at + 0.08, 0.22, "backOut");
}

/** Comes in through the air (from a side, high, or from the top), glides down and lands at x. */
export function flyIn(this: BlockScene, actor: string, x: number, at: number, from: "left" | "right" | "top") {
  if (!this.canFly(actor)) this.issue("error", `${actor} cannot fly (no "fly" clip nor meta.canFly on the rig)`);
  const s = this.scaleOf(actor);
  const floor = this.groundY(actor, at);
  // From above the frame (and off the side it comes from).
  const y0 = Math.min(floor - 700, -250);
  const x0 = this.xAt(actor, at);
  const dir = x >= x0 ? 1 : -1;
  const dur = Math.max(2.6, (Math.hypot(x - x0, floor - y0) * 1.3) / ((this.member(actor)?.speed?.fly ?? 360) * s));
  this.set(actor, "y", Math.round(y0), this.t0, 0);
  if (this.groundOf(actor)) this.set(actor, "bones.ground.y", r3((floor - y0) / s), this.t0, 0);
  // Placed up there first; the flight starts a moment later (keys at the same instant would merge).
  const t = Math.max(at, this.t0 + 0.05);
  // A swoop: down steeply at first, then gliding in nearly level to touch down.
  const path: [number, number][] = [[x0, y0], [x0 + (x - x0) * 0.35, y0 + (floor - y0) * 0.65], [x - dir * 220 * s, floor - 90 * s], [x, floor]];
  this.flight(actor, path, t, dur, (u) => Math.sin((u * Math.PI) / 2), true);
  this.touchDown(actor, t + dur);
}

/** Flies to a place (crouches, takes off, glides, lands) or away out of the frame ("offLeft", "offRight", "up"). */
export function fly(this: BlockScene, actor: string, to: Place | "offLeft" | "offRight" | "up", at: number, until?: number) {
  if (!this.canFly(actor)) return this.issue("error", `${actor} cannot fly (no "fly" clip nor meta.canFly on the rig)`);
  this.standUp(actor, at, 0.6);
  const s = this.scaleOf(actor);
  const floor = this.groundY(actor, at);
  const x0 = this.xAt(actor, at);
  const speed = this.speedOf(actor, "fly");
  // Crouch before the jump into the air.
  this.set(actor, "scale", [r3(s * 1.08), r3(s * 0.9)], at - 0.18, 0.15, "easeOut");
  this.set(actor, "scale", s, at, 0.2, "easeOut");
  if (to === "offLeft" || to === "offRight" || to === "up") {
    const x1 = to === "offLeft" ? -500 : to === "offRight" ? (this.kit.width ?? 1920) + 500 : x0 + (this.facing(actor, at) ? 300 : -300);
    const y1 = Math.min(floor - 900, -300);
    const dur = until !== undefined ? until - at : Math.max(1.6, Math.hypot(x1 - x0, floor - y1) / speed);
    // Up and away, speeding up.
    this.flight(actor, [[x0, floor], [x0 + (x1 - x0) * 0.15, floor - 220 * s], [x0 + (x1 - x0) * 0.6, y1 + 200], [x1, y1]], at, dur, (u) => u * u * (2 - u) * 0.5 + u * u * 0.5, false);
    return;
  }
  const x1 = this.placeX(to, at, actor);
  const dur = until !== undefined ? until - at : Math.max(1.3, Math.abs(x1 - x0) / speed + 0.7);
  const top = Math.min(280, 100 + Math.abs(x1 - x0) * 0.3) * s;
  // A hop through the air: up steeply, a long arc, a soft landing.
  this.flight(actor, [[x0, floor], [x0 + (x1 - x0) * 0.2, floor - top * 1.35], [x1 - (x1 - x0) * 0.2, floor - top * 1.35], [x1, floor]], at, dur, (u) => (1 - Math.cos(u * Math.PI)) / 2, true);
  this.touchDown(actor, at + dur);
}
