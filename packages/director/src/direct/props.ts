/**
 * Props in the set: adding them, flying them along paths, snapping and dropping them, ties and positions.
 */
import type { Place } from "../types";
import type { BlockScene } from "./scene";
import { closest } from "./vocabulary";

export function addProp(this: BlockScene, id: string, kind: string, color: string | undefined, x: number, y: number, z = 3) {
  const def = this.kit.props[kind];
  if (!def) {
    this.issue("error", `unknown prop kind "${kind}"${closest(kind, Object.keys(this.kit.props))}`);
    return;
  }
  this.props.push({ id, art: def.art({ color }), ...(def.back ? { back: def.back({ color }) } : {}), x: Math.round(x), y: Math.round(y), z });
  this.propKinds.set(id, kind);
  this.propStates.set(id, { id, radius: def.radius, x: [], y: [], scale: [], rotation: [], heldBy: [] });
}

/** Scene y of a prop at a moment (its last key, else where it was put). */
export function propY(this: BlockScene, id: string, abs: number): number {
  const carried = this.handHeldAt(id, abs);
  if (carried) return carried[1];
  const st = this.propStates.get(id);
  const k = st ? [...st.y].reverse().find((k) => k[0] <= this.t(abs)) : undefined;
  return (k?.[1] as number) ?? ((this.props.find((p) => p.id === id)?.y as number) ?? 300);
}

/**
 * A prop flying along a path of places (`[x, y]` scene points, marks, `offLeft` / `offRight`) from
 * `at` to `until` (else at its own speed), bobbing up and down (`bob` px) and swaying (`sway`
 * degrees); `hang`: hanging on a string that goes up out of the picture (a cheap flying saucer).
 */
export function flyProp(this: BlockScene, prop: string, path: (Place | [number, number])[], at: number, until: number | undefined, o: { bob?: number; sway?: number; hang?: boolean }) {
  const st = this.propStates.get(prop);
  if (!st) return this.issue("error", `unknown prop "${prop}"${closest(prop, [...this.propStates.keys()])}`);
  const W = this.kit.width ?? 1920;
  let prev: [number, number] = [this.propX(prop, at), this.propY(prop, at)];
  const pts: [number, number][] = [prev];
  for (const p of path) {
    let q: [number, number];
    if (Array.isArray(p)) q = [p[0], p[1]];
    else if (p === "offLeft" || p === "offRight") q = [p === "offLeft" ? -300 : W + 300, prev[1]];
    else {
      q = [this.placeX(p as Place, at), this.markOf(p as Place)?.y ?? prev[1]];
    }
    pts.push(q);
    prev = q;
  }
  const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
  const total = lens.reduce((a, b) => a + b, 0) || 1;
  const dur = until !== undefined ? until - at : total / 420;
  const bob = o.bob ?? 0, sway = o.sway ?? 0, base = (this.props.find((p) => p.id === prop)?.rotation as number | undefined) ?? 0;
  const keys: [number, number, number, number, number?][] = [];
  const steps = Math.max(2, Math.ceil(dur / 0.1));
  for (let i = 0; i <= steps; i++) {
    const u = i / steps, tt = at + dur * u;
    let d = u * total, k = 0;
    while (k < lens.length - 1 && d > lens[k]) d -= lens[k++];
    const f = lens[k] ? d / lens[k] : 0;
    const x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, y = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f;
    keys.push([tt, x, y + Math.sin(tt * 4.2) * bob, 1, base + Math.sin(tt * 3.1) * sway]);
  }
  this.propKeys(prop, keys, "linear");
  if (o.hang) {
    const def = this.props.find((p) => p.id === prop)!;
    const kind = this.kit.props[this.propKinds.get(prop) ?? ""];
    def.cord = { to: "up", point: kind?.points?.hang ?? [0, -(kind?.radius ?? 20)], coils: 0, width: kind?.cord?.width ?? 2, color: kind?.cord?.color ?? "#e8e2d4" };
  }
}

/** A prop's cord or string snaps (it springs back and is gone). */
export function snap(this: BlockScene, prop: string, at: number) {
  const def = this.props.find((p) => p.id === prop) as { cord?: Record<string, unknown> } | undefined;
  if (!def) return this.issue("error", `unknown prop "${prop}"`);
  if (!def.cord) return this.issue("error", `"${prop}" has no cord or string to snap (a prop entry's \`cord\`, or fly … hang)`);
  def.cord.cut = this.t(at);
  this.sfx("snap", at);
}

/**
 * A prop falls onto someone's head and stays there (on the `top` anchor, following the head): a
 * bonk — stars, a jolt of the camera.
 */
export function dropOn(this: BlockScene, prop: string, who: string, at: number) {
  const st = this.propStates.get(prop);
  if (!st) return this.issue("error", `unknown prop "${prop}"`);
  const x0 = this.propX(prop, at), y0 = this.propY(prop, at);
  const s = this.scaleOf(who), height = (this.member(who)?.rig.height ?? 300) * s;
  // The top of the head: above the hips seated, else above the ground.
  const rest = this.restAt(who, at);
  const top = rest?.kind === "sit" && rest.hipY !== undefined ? rest.hipY - (height - Math.abs(this.hipOf(who)[1]) * s) : this.groundY(who, at) - height;
  const fall = Math.sqrt(Math.max(1, top - y0) / 1000);
  const land = at + fall;
  this.propKeys(prop, [[at, x0, y0, 1], [land, this.xAt(who, land), top, 1]], "easeIn");
  const kind = this.kit.props[this.propKinds.get(prop) ?? ""];
  st.heldBy.push({ actor: who, t0: land, t1: Infinity });
  this.push({ at: this.t(land), action: "grab", actor: who, prop, anchor: "top", fit: [{ point: kind?.points?.bottom ?? [0, (kind?.radius ?? 20) * 0.5], anchor: "top" }] });
  this.push({ at: this.t(land), action: "fx", type: "stars", actor: who, duration: 1.4 });
  this.push({ at: this.t(land), action: "shake", duration: 0.35, amount: 7, frequency: 22 });
  this.sfx("bonk", land);
}

/** A prop tied by a cord to a mark or a scene point (drawn every frame by the scene). */
export function tie(this: BlockScene, id: string, c: { from: string | [number, number]; point?: string }) {
  const kind = this.kit.props[this.propKinds.get(id) ?? ""];
  const mk = typeof c.from === "string" ? this.setDef.marks[c.from] : undefined;
  if (typeof c.from === "string" && !mk) return this.issue("error", `cord of "${id}": unknown mark "${c.from}"${closest(c.from, Object.keys(this.setDef.marks))}`);
  const to: [number, number] = mk ? [mk.x, mk.y ?? this.setDef.ground.near] : (c.from as [number, number]);
  const point = kind?.points?.[c.point ?? "cord"];
  const def = this.props.find((p) => p.id === id)!;
  def.cord = { to, ...(point ? { point } : {}), ...(kind?.cord ?? {}) };
}

export function propX(this: BlockScene, id: string, abs: number): number {
  const st = this.propStates.get(id);
  if (!st) return (this.kit.width ?? 1920) / 2;
  const carried = this.handHeldAt(id, abs);
  if (carried) return carried[0];
  const held = st.heldBy.find((h) => h.t0 <= abs && h.t1 > abs);
  if (held) return this.xAt(held.actor, abs);
  const k = [...st.x].reverse().find((k) => k[0] <= this.t(abs));
  return (k?.[1] as number) ?? ((this.props.find((p) => p.id === id)?.x as number) ?? 960);
}

/**
 * Where a prop carried on a held hand (a tray, a pulled suitcase's handle) is at a moment (scene
 * px): the point of its art in the hand, where the director holds that hand.
 */
export function handHeldAt(this: BlockScene, id: string, abs: number): [number, number] | undefined {
  const p = this.pulls.find((p) => p.prop === id && p.t0 <= abs + 1e-6 && p.t1 > abs);
  if (!p) return undefined;
  const rig = this.member(p.actor)?.rig, rest = rig?.shoulder[p.side] ?? [0, -(rig?.height ?? 300) * 0.75], s = this.scaleOf(p.actor);
  const off = [...p.offsets].filter((o) => o[0] <= abs + 1e-6).pop()?.[1] ?? p.offsets[0][1];
  return [this.xAt(p.actor, abs) + (this.facing(p.actor, abs) ? 1 : -1) * (rest[0] + off[0]) * s, this.groundY(p.actor, abs) + (rest[1] + off[1]) * s];
}
