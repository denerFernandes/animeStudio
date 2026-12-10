/**
 * Placing the cast: start marks, spacing, entrances (walking, running, flying or dropping in) and actors.
 */
import type { Beat, When, CastEntry, Block } from "../types";
import type { BlockScene } from "./scene";
import { SLOT, r3 } from "./shared";
import { closest } from "./vocabulary";

export function placeCast(this: BlockScene) {
  const entries = this.block.cast.filter((c) => {
    if (this.kit.cast[c.id]) return true;
    this.issue("error", `"${c.id}" is not in the cast${closest(c.id, Object.keys(this.kit.cast))}`);
    return false;
  });
  // Whoever is inside something when the block starts (`inside`, or an entrance out of it: the cast
  // entry's `enter`, else their first `enter` beat) is not in the picture: they take a place among
  // the others only when their entry names one (`at`: where they go when they come out).
  const quiet = (w: When) => {
    try {
      return this.time.at(w);
    } catch {
      return undefined;
    }
  };
  const firstEnter = new Map<string, Beat>();
  for (const c of entries) {
    const mine = (b: Beat) => b.who === c.id || (Array.isArray(b.who) && b.who.includes(c.id));
    const timed = (action: string) => (this.block.beats ?? []).filter((b) => b.do === action && mine(b)).map((b) => ({ b, t: quiet(b) })).filter((e): e is { b: Beat; t: number } => e.t !== undefined).sort((p, q) => p.t - q.t);
    // An "enter" beat is the same as an `enter` on the cast entry: the first one per actor is the
    // entrance — unless they `exit` before it (then they are there from the start, and it brings
    // them back in, as every later one does: a re-entrance staged as a beat).
    const eb = timed("enter")[0], gone = timed("exit")[0];
    if (eb && !(gone && gone.t <= eb.t)) firstEnter.set(c.id, eb.b);
    const out = c.enter ? c.enter.from : firstEnter.get(c.id)?.from;
    const thing = c.inside ?? (this.isDoorway(out) ? out : undefined);
    if (thing === undefined) continue;
    if (c.inside !== undefined && c.enter && !this.isDoorway(c.enter.from)) this.issue("error", `${c.id} is inside "${c.inside}" and enters from the ${c.enter.from}: one or the other (out of it: enter from "${c.inside}")`);
    this.insideOf.set(c.id, thing);
  }
  // Group by anchor mark; spread each group left → right in the listed order.
  const placed = entries.filter((c) => !this.insideOf.has(c.id) || c.at !== undefined);
  const groups = new Map<string, typeof entries>();
  for (const c of placed) groups.set(c.at ?? "center", [...(groups.get(c.at ?? "center") ?? []), c]);
  const xs = new Map<string, number>();
  for (const [mark, group] of groups) {
    const widths = group.map((c) => this.spacing(c.id));
    const total = widths.reduce((a, b) => a + b, 0) - widths[widths.length - 1];
    let x = this.mark(mark).x - total / 2;
    group.forEach((c, i) => {
      xs.set(c.id, x + (c.offset ?? 0) * SLOT * this.scaleOf(c.id));
      x += widths[i];
    });
  }
  this.spaceOut(placed.map((c) => c.id), xs, placed);
  for (const c of entries) {
    const x = xs.get(c.id) ?? this.mark("center").x;
    if (this.insideOf.has(c.id)) {
      // Inside: in the block, unseen (the doorway is where they are once what they are inside is
      // placed: `placeInside`). Out of it by their entry's `enter`: staged with the beats, in time.
      this.addActor(c.id, x, { flip: c.facing ? c.facing === "left" : x > this.mark("center").x + 120, emotion: c.emotion });
      if (c.wear) this.wear(c.id, c.wear, this.t0);
      this.tracks[`actors.${c.id}.opacity`] = [[0, 0]];
      if (xs.has(c.id)) this.insideHome.set(c.id, x);
      if (c.enter && this.isDoorway(c.enter.from)) this.comingOut.push({ line: c.enter.line, word: c.enter.word, end: c.enter.end, offset: c.enter.offset, do: "enter", who: c.id, from: c.enter.from, run: !!c.enter.run, ...(c.enter.door === false ? { door: false } : {}) });
      continue;
    }
    const eb = firstEnter.get(c.id);
    if (eb && !c.enter) (this.placedEnters.get(eb) ?? this.placedEnters.set(eb, new Set()).get(eb)!).add(c.id);
    let enter = c.enter ?? (eb ? this.enterSpec(eb) : undefined);
    const at = enter ? this.safeAt(enter, `${c.id}'s enter`) : undefined;
    if (enter && at === undefined) enter = undefined;
    const side = (enter?.from ?? "left") as "left" | "right" | "top";
    const startX = enter ? this.entryX(c.id, x, side) : x;
    const flip = c.facing ? c.facing === "left" : enter ? enter.from === "right" : x > this.mark("center").x + 120;
    this.addActor(c.id, startX, { flip, emotion: c.emotion });
    if (c.wear) this.wear(c.id, c.wear, this.t0);
    if (enter && at !== undefined) {
      // Until they come in, those who enter later are invisible (whatever the camera frames).
      const show = this.t(at);
      if (show > 0.02) this.tracks[`actors.${c.id}.opacity`] = [[0, 0], [r3(show - 0.001), 0], [show, 1]];
      this.entrance(c.id, x, { ...enter, from: side }, at, true);
    }
  }
}

/** Episode time of a `When`, or undefined (reported) when its line does not exist. */
export function safeAt(this: BlockScene, w: When, what?: string): number | undefined {
  try {
    return this.when(w);
  } catch (e) {
    this.issue("error", `${what ?? `line ${w.line}`}: ${(e as Error).message}`);
    return undefined;
  }
}

/** An `enter` beat as a cast entry's `enter` (its moment, side and manner). */
export function enterSpec(this: BlockScene, b: Beat): When & { from: "left" | "right" | "top"; run?: boolean; fly?: boolean } {
  return { line: b.line, word: b.word, end: b.end, offset: b.offset, from: (b.from as "left" | "right" | "top") ?? "left", run: !!b.run, fly: !!b.fly };
}

/**
 * Where someone coming in from a side starts: beyond the set's edge (past what any camera on it
 * can show), or at a door when the set has one on that side (a mark with `door`); from the top,
 * right above where they land.
 */
export function entryX(this: BlockScene, actor: string, x: number, from: "left" | "right" | "top"): number {
  if (from === "top") return x;
  const W = this.kit.width ?? 1920, [bx0, , bx1] = this.setDef.bounds ?? [-400, 0, W + 400, 0];
  const half = ((this.member(actor)?.rig.extent.front ?? 100) + 60) * this.scaleOf(actor);
  const door = Object.values(this.setDef.marks).find((mk) => mk.door === from);
  return door ? door.x : from === "left" ? Math.min(-400, bx0) - half : Math.max(W + 400, bx1) + half;
}

/**
 * Comes in to `x` at `at`: flying (`fly`), dropping in from above the frame (`from: "top"`), or
 * walking / running in from the side. `placed`: they stand at the entry point from the block's
 * start (the cast entry); else they are put there at `at` (a re-entrance after an `exit`).
 */
export function entrance(this: BlockScene, actor: string, x: number, enter: { from: "left" | "right" | "top"; run?: boolean; fly?: boolean }, at: number, placed: boolean) {
  const startX = this.entryX(actor, x, enter.from);
  if (!placed) this.jump(actor, startX, at);
  if (enter.fly) return this.flyIn(actor, x, at, enter.from);
  if (enter.from === "top") return this.dropIn(actor, at, placed);
  this.walk(actor, x, at, Math.abs(x - startX) / this.speedOf(actor, enter.run ? "run" : "walk"), { clip: enter.run ? "run" : "walk" });
}

/** Put somewhere at once (off screen, to come in from there); a walk under way ends there and then. */
export function jump(this: BlockScene, actor: string, x: number, at: number) {
  const t = Math.max(this.t0, at - 0.001);
  const here = this.xAt(actor, t);
  for (const w of this.walks) if (w.actor === actor && w.t0 < t && w.t1 > t) [w.x1, w.t1] = [here, t];
  this.walks.push({ actor, t0: t, t1: t, x0: here, x1: x });
  this.set(actor, "x", Math.round(x), t, 0);
}

/** Drops in from above the frame (no wings): falls to the floor and lands with a little squash. */
export function dropIn(this: BlockScene, actor: string, at: number, placed: boolean) {
  const s = this.scaleOf(actor);
  const floor = this.groundY(actor, at);
  const y0 = Math.min(floor - (this.kit.height ?? 1080) * 0.65, -250);
  const from = placed ? this.t0 : Math.max(this.t0, at - 0.001);
  this.set(actor, "y", Math.round(y0), from, 0);
  // (The shadow stays on the floor while they are up there.)
  if (this.groundOf(actor)) this.set(actor, "bones.ground.y", r3((floor - y0) / s), from, 0);
  const fall = 0.55;
  this.set(actor, "y", Math.round(floor), at, fall, "easeIn");
  if (this.groundOf(actor)) this.set(actor, "bones.ground.y", 0, at, fall, "easeIn");
  this.busy.push({ actor, t0: at, t1: at + fall + 0.3 });
  this.touchDown(actor, at + fall);
  this.sfx("land", at + fall);
}

/** Distance to the next character so heads never overlap (facing right). */
export function spacing(this: BlockScene, id: string) {
  const rig = this.member(id)?.rig;
  return ((rig?.extent.front ?? 100) + 90) * this.scaleOf(id);
}

export function spaceOut(this: BlockScene, ids: string[], xs: Map<string, number>, entries: Block["cast"]) {
  const facingRight = (id: string) => {
    const e = entries.find((c) => c.id === id);
    return e?.facing ? e.facing === "right" : xs.get(id)! <= this.mark("center").x + 120;
  };
  for (let pass = 0; pass < 8; pass++) {
    const list = [...ids].sort((a, b) => xs.get(a)! - xs.get(b)!);
    for (let i = 1; i < list.length; i++) {
      const A = list[i - 1], B = list[i];
      const ea = this.member(A)!.rig.extent, eb = this.member(B)!.rig.extent;
      const need = ((facingRight(A) ? ea.front : ea.back) * this.scaleOf(A) + (facingRight(B) ? eb.back : eb.front) * this.scaleOf(B)) * 0.95;
      const gap = xs.get(B)! - xs.get(A)!;
      if (gap < need) {
        xs.set(A, xs.get(A)! - (need - gap) / 2);
        xs.set(B, xs.get(B)! + (need - gap) / 2);
      }
    }
  }
}

export function addActor(this: BlockScene, id: string, x: number, o: { flip?: boolean; emotion?: string; y?: number; scale?: number; character?: string; z?: number; palette?: Record<string, string>; parallax?: number; holds?: number } = {}) {
  const cast = !!this.kit.cast[id];
  this.actors.push({
    id,
    character: o.character ?? id,
    x: Math.round(x),
    y: Math.round(o.y ?? this.setDef.ground.near),
    scale: o.scale ?? this.scaleOf(id),
    flip: !!o.flip,
    z: o.z ?? 2,
    ...(o.palette ? { palette: o.palette } : {}),
    ...(o.parallax !== undefined ? { parallax: o.parallax } : {}),
    // Things that are not alive (vehicles, furniture, fixtures) get no moving-hold drift.
    ...(o.holds !== undefined ? { holds: o.holds } : {}),
  });
  this.x0[id] = x;
  this.facing0[id] = !o.flip;
  if (cast) {
    this.present.push(id);
    if (this.hasClip(id, "idle")) this.push({ at: 0, actor: id, action: "play", clip: "idle", loop: true, layer: -1, fadeIn: 0 });
    if (this.hasControl(id, "emotion") && (o.emotion === undefined || this.stagedEmotion(id, o.emotion)))
      this.push({ at: 0, actor: id, action: "pose", control: "emotion", value: o.emotion ?? "happy", duration: 0 });
    if (this.hasControl(id, "view")) this.push({ at: 0, actor: id, action: "pose", control: "view", value: "profile", duration: 0 });
  }
}
