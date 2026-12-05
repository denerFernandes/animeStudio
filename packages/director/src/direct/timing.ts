/**
 * Cartoon timing: leans into walks, squash and stretch, settling limbs.
 */
import type { Animation } from "../types";
import type { BlockScene } from "./scene";
import { type Walk, r3, LIMB } from "./shared";

/** The scene's `animation`: the staging's cartoon timing without what the director stages itself. */
export function sceneAnimation(this: BlockScene): { animation?: Animation } {
  if (!this.animation) return {};
  // (`arcs` goes on to the scene too: its reach blends travel along arcs.)
  const { anticipation, life, ...rest } = this.animation;
  return (anticipation === undefined && life === undefined) || Object.keys(rest).length ? { animation: rest } : {};
}

/**
 * Everything that turns or holds the whole body other than the walks' leans — rotations of the
 * placement (lying, falls, flights, getting up), sitting, lying, riding or being carried — as
 * [from, to] intervals (episode time).
 */
export function bodyHeld(this: BlockScene, actor: string): [number, number][] {
  return [
    ...this.script.filter((x) => x.action === "set" && x.actor === actor && x.channel === "rotation").map((x) => [x.at + this.t0, x.at + this.t0 + ((x.duration as number | undefined) ?? 0)] as [number, number]),
    ...this.rests.filter((r) => r.actor === actor).map((r) => [r.t0, r.t1] as [number, number]),
    ...this.rides.filter((r) => r.rider === actor).map((r) => [r.t0, r.t1] as [number, number]),
  ];
}

/**
 * Walks lean from the feet (the placement's rotation; the origin is between the feet, and a
 * positive angle turns the top towards +x whatever the flip): a little back before setting off,
 * into the move while going (more for a run), past upright the other way on arrival and back to
 * upright. Walks one after the other keep leaning. Nothing of it while something else turns or
 * holds the body; one that holds it right after the arrival gets it upright first, without the
 * overshoot.
 */
export function leanWalks(this: BlockScene) {
  const a = this.anticipation;
  if (!(a > 0)) return;
  const PRE = 0.18, INTO = 0.25, OVER = 0.15, SETTLE = 0.3;
  for (const actor of new Set(this.leans.map((l) => l.walk.actor))) {
    const held = this.bodyHeld(actor);
    // (Times are kept to the millisecond: what ends as another starts does not overlap it.)
    const clear = (from: number, to: number) => !held.some(([p, q]) => p < to - 0.003 && q > from + 0.003);
    const walks = this.leans
      .filter((l) => l.walk.actor === actor && Math.abs(l.walk.x1 - l.walk.x0) > 4 && l.walk.t1 - l.walk.t0 > 0.1 && clear(l.walk.t0, l.walk.t1))
      .sort((p, q) => p.walk.t0 - q.walk.t0);
    // (The next walk takes the lean over when it starts before this one would have settled.)
    const chained = (w: Walk, n: Walk | undefined) => !!n && n.t0 - w.t1 < PRE + OVER + SETTLE && clear(w.t1, n.t0);
    walks.forEach((l, i) => {
      const w = l.walk, prev = walks[i - 1]?.walk, next = walks[i + 1]?.walk;
      const dir = Math.sign(w.x1 - w.x0);
      const into = Math.min(INTO, (w.t1 - w.t0) / 2);
      if (prev && chained(prev, w)) {
        // Turning back the other way: from the old lean to this one's wind-up as the first ends.
        if (Math.sign(prev.x1 - prev.x0) !== dir) {
          const from = Math.max(prev.t0 + Math.min(INTO, (prev.t1 - prev.t0) / 2), w.t0 - PRE);
          this.set(actor, "rotation", r3(-dir * 3 * a), from, w.t0 - from, "sineInOut");
        }
      } else if (w.t0 - PRE >= this.t0 && clear(w.t0 - PRE, w.t0)) this.set(actor, "rotation", r3(-dir * 3 * a), w.t0 - PRE, PRE, "sineInOut");
      this.set(actor, "rotation", r3(dir * 5 * a * (l.run ? 1.5 : 1)), w.t0, into, "sineInOut");
      if (chained(w, next)) return;
      const stop = held.map(([p]) => p).filter((p) => p >= w.t1 - 0.003 && p < w.t1 + OVER + SETTLE).sort((p, q) => p - q)[0];
      if (stop === undefined) {
        this.set(actor, "rotation", r3(-dir * 2.5 * a), w.t1, OVER, "sineInOut");
        this.set(actor, "rotation", 0, w.t1 + OVER, SETTLE, "sineInOut");
      } else {
        const from = Math.max(w.t0 + into, stop - 0.25);
        this.set(actor, "rotation", 0, from, Math.max(0, stop - from), "sineInOut");
      }
    });
  }
}

/** The actor's scale as last set by a moment (else its own), and whether it is a single number. */
export function scaleAt(this: BlockScene, actor: string, abs: number): { base: [number, number]; single: boolean } {
  const last = this.script.filter((x) => x.action === "set" && x.actor === actor && x.channel === "scale" && x.at <= this.t(abs) + 1e-6).sort((p, q) => p.at - q.at).pop();
  const v = (last?.value ?? (this.actors.find((x) => x.id === actor)?.scale as number | [number, number] | undefined) ?? 1) as number | [number, number];
  return Array.isArray(v) ? { base: [v[0], v[1]], single: false } : { base: [v, v], single: true };
}

/**
 * A landing's squash and settle (`animation.anticipation`): wider and shorter on touching the
 * ground, a little taller after, back to the actor's own scale — about the origin, between the
 * feet, so the feet stay on the ground. Thrown down lying (`lying`: where the body rests, as
 * `lying()` gives it), the body flattens across instead and its `y` keeps the back on the ground.
 * Not over another change of the scale (or, lying, of the height) under way.
 */
export function squash(this: BlockScene, actor: string, at: number, lying?: { rotation: number; contact: [number, number]; dir: number; y: number }) {
  // A landing squashes fully whenever anticipation is on (the option switches it, it does not
  // scale it): a small value must never land softer than the plain touch-down it replaces.
  const a = 1;
  const END = 0.3;
  const busy = (channel: string) => this.script.some((x) => x.action === "set" && x.actor === actor && x.channel === channel && x.at + this.t0 < at + END && x.at + this.t0 + ((x.duration as number | undefined) ?? 0) > at + 0.003);
  if (busy("scale") || (lying && busy("y"))) return;
  const { base, single } = this.scaleAt(actor, at);
  const rad = ((lying?.rotation ?? 0) * Math.PI) / 180;
  // (Lying, the body's own x is across it: the squash is on that axis.)
  const across = Math.abs(Math.sin(rad)) > 0.7;
  const keys: [number, [number, number], string][] = [
    [0.06, [1 + 0.12 * a, 1 - 0.12 * a], "easeOut"],
    [0.16, [1 - 0.03 * a, 1 + 0.04 * a], "sineInOut"],
    [END, [1, 1], "sineInOut"],
  ];
  // (A pair from here on: a number would step to a pair instead of easing into it.)
  this.set(actor, "scale", base, at - 0.002, 0);
  let t = at;
  for (const [k, [u, v], ease] of keys) {
    const [kx, ky] = across ? [v, u] : [u, v];
    this.set(actor, "scale", [r3(base[0] * kx), r3(base[1] * ky)], t, at + k - t, ease);
    if (lying) {
      // Where the resting point lands with this scale (as `lying()` places it): kept on the ground.
      const px = lying.contact[0] * lying.dir * base[0] * kx, py = lying.contact[1] * base[1] * ky;
      const y = lying.y - (px * Math.sin(rad) + py * Math.cos(rad));
      this.set(actor, "y", k === END ? Math.round(y) : r3(y), t, at + k - t, ease);
    }
    t = at + k;
  }
  if (single) this.set(actor, "scale", base[0], at + END + 0.002, 0);
}

/**
 * Free moves of the limbs end with an overshoot that settles (`backOut`) from `anticipation` 0.5
 * (below that they keep their ease): a move of 0.25 s or more eased in and out, not taken over
 * within 0.1 s of its end. Not `arm3d`'s arcs (timed in-betweens), nor moves eased out into a
 * contact (sitting, hands on the knees, hiding), nor the short holds.
 */
export function settleLimbs(this: BlockScene) {
  if (this.anticipation < 0.5) return;
  const sets = this.script.filter((x) => x.action === "set" && typeof x.channel === "string" && LIMB.test(x.channel));
  for (const x of sets) {
    const dur = (x.duration as number | undefined) ?? 0;
    if (dur < 0.25 || this.arcKeys.has(x) || !(x.ease === undefined || x.ease === "sineInOut" || x.ease === "easeInOut")) continue;
    if (sets.some((y) => y !== x && y.actor === x.actor && y.channel === x.channel && y.at >= x.at - 1e-6 && y.at <= x.at + dur + 0.1 + 1e-6)) continue;
    x.ease = "backOut";
  }
}
