/**
 * In front of whom a prop is drawn, over time: on the far ground behind everyone, on the floor
 * behind whoever lies down there, else where it was put.
 */
import type { BlockScene } from "./scene";
import { r3, type Key, type PropState } from "./shared";

/** Behind everyone: on the far ground. */
const FAR = 0.5;
/** Just behind the cast (2), in front of the furniture (1.9). */
const UNDER = 1.95;

/**
 * The scene x a body covers at a moment, roughly: lying flat from the feet to the head, sitting or
 * down some other way its height both ways, standing its own width.
 */
export function bodySpan(this: BlockScene, actor: string, abs: number): [number, number] {
  const x = this.xAt(actor, abs), s = this.scaleOf(actor), rig = this.member(actor)?.rig, h = (rig?.height ?? 200) * s;
  const wide = Math.max(rig?.extent.front ?? 60, rig?.extent.back ?? 60) * s;
  const rest = this.restAt(actor, abs);
  if (!rest || rest.tuck) return [x - wide, x + wide];
  if (rest.kind !== "lie" || rest.own) return [x - h, x + h];
  const dir = this.facing(actor, abs) ? 1 : -1, g = this.lying(actor, dir, "back"), a = (g.rotation * Math.PI) / 180;
  const head = x + g.head[0] * dir * s * Math.cos(a) - g.head[1] * s * Math.sin(a), round = 0.2 * h;
  return [Math.min(x, head) - round, Math.max(x, head) + round];
}

/**
 * A prop lying on the floor where someone lies down goes under them: drawn in front, as things on the
 * floor are, a book would cut across the sleeper. It goes behind before anybody stands over it when
 * it can (nothing changes on screen then) and stays there until a hand takes it. One put down, thrown
 * or rolled there later is on this side of them, and stays in front.
 */
function* goingUnder(scene: BlockScene, id: string, st: PropState): Generator<number> {
  for (const r of scene.rests) {
    if (r.kind === "sit" || (r.on && r.on !== "ground")) continue;
    const at = r.t0, near = (h: { t0: number; t1: number }) => h.t0 <= at + 0.05 && h.t1 > at;
    if (st.heldBy.some(near)) continue;
    const place = (t: number) => [scene.propOwn(id, "x", t), scene.propOwn(id, "y", t), scene.propOwn(id, "scale", t)] as const;
    const [x, y, size] = place(at), radius = st.radius * size;
    // On the floor they lie on, and not on its way somewhere.
    if (Math.abs(y + radius - (r.y ?? scene.groundY(r.actor, at))) > Math.max(6, radius * 0.5)) continue;
    const still = (t: number) => place(t).every((v, i) => Math.abs(v - [x, y, size][i]) < 0.5);
    if (!still(at + 0.1) || !still(at - 0.1)) continue;
    const down = Math.min(scene.t1, at + 1.4), [a, b] = scene.bodySpan(r.actor, down);
    if (x + radius < a || x - radius > b) continue;
    // Back to the last moment with nobody over it, while it has lain there.
    const free = (t: number) => scene.block.cast.every((c) => {
      const [l, m] = scene.bodySpan(c.id, t);
      return x + radius < l || x - radius > m;
    });
    let t = at;
    while (!free(t)) {
      t -= 0.1;
      if (t < scene.t0 || !still(t) || st.heldBy.some((h) => h.t0 <= t && h.t1 > t)) {
        // (Never clear: as it came to rest there, when that is the start of the scene; else as they go down.)
        t = t < scene.t0 ? scene.t0 : at;
        break;
      }
    }
    yield t;
  }
}

/** The layer tracks of the block's props (`props.<id>.z`), once every move, hold and rest is known. */
export function propLayers(this: BlockScene) {
  for (const [id, st] of this.propStates) {
    const own = this.props.find((p) => p.id === id)?.z as number | undefined;
    if (own === undefined) continue;
    const events: { at: number; to: (z: number) => number }[] = [
      ...st.depths.map((d) => ({ at: d.at, to: (z: number) => (d.far ? FAR : z === FAR ? own : z) })),
      // (In a hand it is drawn with its holder: back to its own layer unseen.)
      ...st.heldBy.map((h) => ({ at: h.t0, to: () => own })),
      ...[...goingUnder(this, id, st)].map((at) => ({ at, to: (z: number) => (z === FAR ? z : UNDER) })),
    ];
    let z = own;
    const keys: Key[] = [];
    for (const e of events.sort((a, b) => a.at - b.at)) {
      const next = e.to(z), t = r3(this.t(e.at));
      if (next === z) continue;
      if (!keys.length && t > 0) keys.push([0, z]);
      keys.push(keys.length ? [t, next, "step"] : [t, next]);
      z = next;
    }
    if (keys.length) this.tracks[`props.${id}.z`] = keys;
  }
}
