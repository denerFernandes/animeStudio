/**
 * IK moves along arcs (`animation.arcs`).
 */
import { r3 } from "./shared";

/**
 * IK moves along arcs (`animation.arcs`): every pair of `set`s moving one chain's target on both
 * axes (`ik.<id>.x` and `.y`, same actor, moment and duration, eased) gets a key halfway, pushed
 * across the chord by `arcs × 0.3 × |chord|` away from the chain's root (unknown, or on the chord's
 * line: upwards; a vertical chord there: forwards), as the scene's reach blends do. The two halves
 * keep the move's sineInOut along the chord and meet at the midpoint at its speed (cubic-bezier
 * eases per axis), so the hand flows through it. `joints` gives the chain's root and rest tip
 * (character space). A pair taking over a move still under way, or taken over itself, is left straight.
 */
export function arcIk<A extends Record<string, unknown> & { at: number; action: string }>(script: A[], arcs: number, joints: (actor: string, chain: string) => { rest?: [number, number]; root?: [number, number] } | undefined): A[] {
  if (!(arcs > 0)) return script;
  const IK = /^ik\.(.+)\.(x|y)$/;
  const sets = script.filter((a) => a.action === "set" && typeof a.channel === "string" && IK.test(a.channel));
  const out = [...script];
  for (const x of sets) {
    const [, chain, axis] = IK.exec(x.channel as string)!;
    if (axis !== "x") continue;
    const dur = (x.duration as number | undefined) ?? 0;
    if (!(dur > 0) || x.ease === "linear" || x.ease === "step") continue;
    const y = sets.find((s) => s.actor === x.actor && s.channel === `ik.${chain}.y` && Math.abs(s.at - x.at) < 1e-6 && Math.abs(((s.duration as number | undefined) ?? 0) - dur) < 1e-6 && s.ease === x.ease);
    if (!y || typeof x.value !== "number" || typeof y.value !== "number") continue;
    // Where the target was: the last set of each axis, ended by then (else it is taken over mid-move).
    const before = (ch: string) => sets.filter((s) => s.actor === x.actor && s.channel === ch && s.at < x.at - 1e-6).sort((p, q) => p.at - q.at).pop();
    const px = before(x.channel as string), py = before(y.channel as string);
    if ([px, py].some((p) => p && p.at + ((p.duration as number | undefined) ?? 0) > x.at + 1e-6)) continue;
    // (Nor one taken over before it arrives: its second half would never play.)
    if (sets.some((s) => s.actor === x.actor && (s.channel === x.channel || s.channel === y.channel) && s.at > x.at + 1e-6 && s.at < x.at + dur - 1e-6)) continue;
    const p0: [number, number] = [Number(px?.value ?? 0) || 0, Number(py?.value ?? 0) || 0];
    const p1: [number, number] = [x.value, y.value];
    const cx = p1[0] - p0[0], cy = p1[1] - p0[1], len = Math.hypot(cx, cy);
    if (len < 1) continue;
    // Across the chord, away from the root (the target offsets are from the rest tip).
    const j = joints(x.actor as string, chain);
    let nx = -cy / len, ny = cx / len;
    const rest = j?.rest ?? [0, 0];
    const side = j?.root ? (j.root[0] - (rest[0] + p0[0])) * nx + (j.root[1] - (rest[1] + p0[1])) * ny : 0;
    if (side > 1e-6 * len || (Math.abs(side) <= 1e-6 * len && (ny > 1e-9 || (Math.abs(ny) <= 1e-9 && nx < 0)))) [nx, ny] = [-nx, -ny];
    const h = arcs * 0.3 * len;
    const mid = [p0[0] + cx / 2 + nx * h, p0[1] + cy / 2 + ny * h].map((v, i) => {
      // (An axis that moves must not land exactly where it started a half: its ease is relative to that change.)
      const c = i ? cy : cx, v1 = r3(v);
      return c !== 0 && (Math.abs(v1 - p0[i]) < 0.01 || Math.abs(p1[i] - v1) < 0.01) ? r3(v1 + 0.01 * Math.sign(c)) : v1;
    });
    // Per axis: into the midpoint from rest at the chord's speed there (π/4 of the axis' chord per
    // half), out of it the same way: cubic-bezier eases with those end slopes (x1 = ⅓, x2 = ⅔: the
    // ease is the cubic itself).
    const half = r3(dur / 2);
    const ease = (from: number, to: number, c: number, end: boolean): string | number[] => {
      const d = to - from;
      if (Math.abs(d) < 1e-6) return "sineInOut";
      const m = (c * Math.PI) / 4 / d;
      return end ? [1 / 3, 0, 2 / 3, r3(1 - m / 3)] : [1 / 3, r3(m / 3), 2 / 3, 1];
    };
    for (const [a, i] of [[x, 0], [y, 1]] as const) {
      const c = i ? cy : cx;
      const into = { ...a, value: mid[i], duration: half, ease: ease(p0[i], mid[i], c, true) } as A;
      const outOf = { ...a, at: r3(a.at + half), value: a.value, duration: r3(dur - half), ease: ease(mid[i], p1[i], c, false) } as A;
      out.splice(out.indexOf(a), 1, into, outOf);
    }
  }
  return out;
}
