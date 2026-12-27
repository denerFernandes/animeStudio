/**
 * Moving actors: walks, clips, channels, facing and views (with turns), slides, crosses.
 */
import type { BlockScene } from "./scene";
import { type Walk, r3, LIMB, type Action } from "./shared";
import { wardrobeOf, NOT_WORN, closest } from "./vocabulary";

/**
 * Walks to x from `abs` for `dur` seconds (at least 0.4 s). A walk asked for before the block
 * starts (an approach back-dated from a beat) starts when the block does, at the same pace, and
 * one asked for while still walking starts when that walk arrives: the arrival is returned, and
 * whatever waits for it (a grab, a seat) happens then. With `until` (episode time) the walk ends
 * there whenever it starts.
 */
export function walk(this: BlockScene, actor: string, x: number, abs: number, dur: number, o: { clip?: string; y?: number; ease?: string; until?: number } = {}): number {
  // Sitting or lying: stand up first.
  this.standUp(actor, abs, 0.6);
  // (One coming out of its shell sets off once it is out.)
  for (const r of this.rests) if (r.actor === actor && r.own && r.t0 < abs && r.t1 > abs && r.t1 !== Infinity) abs = r.t1;
  // Still on the way somewhere: this walk starts when that one arrives (two walks at once would
  // pull the body both ways: walking backwards).
  const going = this.walks.filter((w) => w.actor === actor && w.t0 < abs && w.t1 > abs + 0.05).sort((a, b) => b.t1 - a.t1)[0];
  if (going) {
    this.issue("warning", `${actor} is told to walk at ${abs.toFixed(2)} s while still walking (until ${going.t1.toFixed(2)} s): the walk starts when the first one arrives`);
    abs = going.t1;
  }
  // Nothing moves before the scene starts: the walk begins with the block (the arrival moves on).
  abs = Math.max(abs, this.t0);
  const x0 = this.xAt(actor, abs);
  const d = Math.max(0.4, o.until !== undefined ? o.until - abs : dur);
  // A rig drawn at in-between angles turns through them to set off the other way (never flipped
  // at once), and runs in its travel view (`meta.views.travel`: a run across the frame reads
  // side-on), turning back to its view on arrival.
  const order = this.viewOrder(actor);
  let turned = false;
  if (order && this.present.includes(actor) && Math.abs(x - x0) > 80 * this.scaleOf(actor)) {
    const dir = x > x0 ? "right" : "left";
    const cur = this.viewAt(actor, abs);
    const travel = (this.kit.characters[this.characterOf(actor)]?.meta as { views?: { travel?: string } } | undefined)?.views?.travel;
    const runView = o.clip === "run" && travel && order.includes(travel) && order.includes(cur) && cur !== travel ? travel : undefined;
    if ((this.facing(actor, abs - 0.001) ? "right" : "left") !== dir) {
      this.face(actor, dir, abs, runView);
      turned = true;
    } else if (runView) this.view(actor, runView, abs);
    if (runView) {
      if (this.views.at(-1)?.actor !== actor || this.views.at(-1)?.t !== abs) this.views.push({ actor, t: abs, view: runView });
      this.view(actor, cur, abs + d);
    }
  }
  // A 2.5D rig the walk itself turns round (the scene flips it as it sets off) keeps its props in the same hand.
  if (!turned && this.is3d(actor) && Math.abs(x - x0) > 1e-6 && (x > x0) !== this.facing(actor, abs - 0.001)) this.keepHands(actor, abs);
  const walk: Walk = { actor, t0: abs, t1: abs + d, x0, x1: x };
  this.walks.push(walk);
  // (The cast leans into it once the block is staged; vehicles never do.)
  if (this.present.includes(actor) && !this.vehicleOf.has(actor)) this.leans.push({ walk, run: o.clip === "run" });
  this.busy.push({ actor, t0: abs, t1: abs + d });
  // Walking, one looks where one goes: the gaze and a head turned on its own come back ahead.
  if (Object.values((this.kit.characters[this.characterOf(actor)]?.controls ?? {}) as Record<string, { type: string }>).some((c) => c.type === "aim")) this.push({ at: this.t(abs), actor, action: "lookAt", target: null });
  if (this.hasControl(actor, "head")) this.push({ at: this.t(abs), actor, action: "pose", control: "head", value: null, duration: 0 });
  this.push({ at: this.t(abs), actor, action: "walkTo", x: Math.round(x), duration: r3(d), ...(o.y !== undefined ? { y: Math.round(o.y) } : {}), ...(o.clip ? { clip: o.clip } : {}), ...(o.ease ? { ease: o.ease } : {}) });
  return abs + d;
}

/**
 * Someone sitting, lying or down after a fall at `at` stands up first, `lead` seconds before
 * (never before they settled: a rest begun inside the lead is still closed). True if they were.
 */
export function standUp(this: BlockScene, actor: string, at: number, lead: number): boolean {
  const rest = this.restAt(actor, at);
  // (One already getting up then needs no second getting up.)
  if (!rest || rest.t1 !== Infinity) return false;
  this.getUp(actor, Math.max(rest.t0 + 0.1, at - lead));
  return true;
}

export function hasClip(this: BlockScene, actor: string, clip: string) {
  return !!this.kit.characters[this.characterOf(actor)]?.clips?.[clip];
}

/** Outfit / accessory changes (pose controls of the rig's wardrobe), instantly. */
export function wear(this: BlockScene, actor: string, items: Record<string, string>, abs: number) {
  const doc = this.kit.characters[this.characterOf(actor)];
  const wardrobe = wardrobeOf(doc);
  for (const [control, value] of Object.entries(items)) {
    if (NOT_WORN.includes(control)) {
      this.issue("error", `"${control}" is not worn: use the "${control}" action`);
      continue;
    }
    const poses = wardrobe[control];
    if (!poses) {
      this.issue("error", `${actor} has no wardrobe control "${control}"${closest(control, Object.keys(wardrobe))}${Object.keys(wardrobe).length ? "" : " (the rig has none)"}`);
      continue;
    }
    if (!poses.includes(String(value))) {
      this.issue("error", `${actor}'s "${control}" has no "${value}"${closest(String(value), poses)} (has ${poses.join(", ")})`);
      continue;
    }
    this.push({ at: this.t(abs), actor, action: "pose", control, value, duration: 0 });
  }
}

export function hasControl(this: BlockScene, actor: string, control: string) {
  return !!this.kit.characters[this.characterOf(actor)]?.controls?.[control];
}

export function play(this: BlockScene, actor: string, clip: string, abs: number, dur?: number, o: Record<string, unknown> = {}) {
  if (!this.hasClip(actor, clip)) {
    // The automatic gestures (talk, turn, hold…) are optional; staged ones are reported.
    if (!["talk", "sing", "turn", "hold"].includes(clip)) this.issue("warning", `${actor} has no clip "${clip}"${closest(clip, Object.keys(this.kit.characters[this.characterOf(actor)]?.clips ?? {}))}`);
    return;
  }
  // With a length it loops over it; without one it plays once, whatever the clip's own `loop` says
  // (a wave that loops by itself would go on for the rest of the scene, on an arm the rest of the
  // staging takes for free after one wave).
  this.push({ at: this.t(abs), actor, action: "play", clip, ...(dur ? { duration: r3(dur), loop: true } : { loop: false }), fadeIn: 0.25, fadeOut: 0.3, ...o });
  this.busy.push({ actor, t0: abs, t1: abs + (dur ?? 1) });
}

export function characterOf(this: BlockScene, actor: string) {
  return (this.actors.find((a) => a.id === actor)?.character as string) ?? actor;
}

/** A sound effect of the kit for an event (hit, dash, fall, land, whip, crash, fly, jump…), if it has one. */
export function sfx(this: BlockScene, event: string, abs: number, gain?: number) {
  const s = this.kit.sounds?.[event];
  if (!s) return;
  const { src, volume: own } = typeof s === "string" ? { src: s, volume: undefined } : s;
  // (A `sound` beat's own volume scales the kit's.)
  const volume = gain !== undefined ? r3((own ?? 1) * gain) : own;
  this.push({ at: this.t(abs), action: "sound", audio: src, ...(volume !== undefined ? { volume } : {}) });
}

/** Holds an IK chain somewhere (a scene point, another actor's anchor, or null to let go). */
export function reach(this: BlockScene, actor: string, chain: string, target: unknown, abs: number, dur = 0.3) {
  this.reachLog.push({ actor, chain, t: abs, target });
  this.push({ at: this.t(abs), actor, action: "reach", chain, target, duration: r3(dur) });
}

export function set(this: BlockScene, actor: string, channel: string, value: unknown, abs: number, dur = 0, ease?: string) {
  // A limb's angle goes the short way round from where it was (never a full turn of the arm).
  if (typeof value === "number" && LIMB.test(channel)) {
    const key = `${actor}|${channel}`, hist = (this.angles.get(key) ?? this.angles.set(key, []).get(key)!);
    const prev = [...hist].filter((h) => h[0] <= abs + 1e-6).sort((a, b) => a[0] - b[0]).pop();
    if (prev) value = r3(value + 360 * Math.round((prev[1] - value) / 360));
    hist.push([abs + dur, value as number, abs]);
  }
  const a: Action = { at: this.t(abs), actor, action: "set", channel, value, duration: r3(dur), ...(ease ? { ease } : {}) };
  this.push(a);
  if (this.inArc) this.arcKeys.add(a);
}

/** Faces a way; a rig drawn at in-between angles turns through them, ending in `end` (default: the view it had). */
export function face(this: BlockScene, actor: string, dir: "left" | "right", abs: number, end?: string) {
  // Walking, one faces where one goes: turning the other way waits for the walk to end.
  const w = this.walks.find((w) => w.actor === actor && w.t0 < abs && w.t1 > abs && Math.abs(w.x1 - w.x0) > 1);
  if (w && (w.x1 > w.x0 ? "right" : "left") !== dir) {
    this.issue("warning", `${actor} would face ${dir} while walking ${w.x1 > w.x0 ? "right" : "left"} (walking backwards): turned when the walk ends instead`);
    abs = w.t1;
  }
  if (this.is3d(actor) && (this.facing(actor, abs - 0.001) ? "right" : "left") !== dir) this.keepHands(actor, abs);
  this.faces.push({ actor, t: abs });
  // A rig drawn at in-between angles turns through them: towards the camera (or away from it,
  // seen from behind), flipped while symmetric, and back — instead of flipping at once.
  const order = this.viewOrder(actor);
  const cur = this.viewAt(actor, abs);
  if (order && order.includes(cur) && (this.facing(actor, abs - 0.001) ? "right" : "left") !== dir) {
    const i = order.indexOf(cur);
    const mid = i <= order.length / 2 - 0.5 ? "front" : "back";
    const steps = this.viewPath(order, cur, mid);
    if (steps.length && order.includes(mid)) {
      const step = this.twos();
      steps.forEach((v, k) => this.push({ at: this.t(abs - (steps.length - k) * step), actor, action: "pose", control: "view", value: v, duration: 0 }));
      this.push({ at: this.t(abs), actor, action: "face", direction: dir });
      (end && order.includes(end) ? this.viewPath(order, mid, end) : [...steps.slice(0, -1).reverse(), cur]).forEach((v, k) => {
        const a = { at: this.t(abs + (k + 1) * step), actor, action: "pose", control: "view", value: v, duration: 0 } as Action;
        this.turnBack.add(a);
        this.push(a);
      });
      return;
    }
  }
  this.push({ at: this.t(abs), actor, action: "face", direction: dir });
}

export function view(this: BlockScene, actor: string, v: string, abs: number, turn = true) {
  // A new view replaces the turn back of a turn around at the same moment (sit down facing front).
  for (let i = this.script.length - 1; i >= 0; i--) {
    const a = this.script[i];
    if (this.turnBack.has(a) && a.actor === actor && a.at >= this.t(abs) - 1e-6) this.script.splice(i, 1);
  }
  this.views = this.views.filter((x) => !(x.back && x.actor === actor && x.t >= abs));
  const from = this.viewAt(actor, abs);
  this.views.push({ actor, t: abs, view: v });
  if (!this.hasControl(actor, "view")) return this.issue("warning", `${actor} has no "view" control`);
  const drawn = Object.keys((this.kit.characters[this.characterOf(actor)]?.controls?.view as { poses?: Record<string, unknown> } | undefined)?.poses ?? {});
  if (drawn.length && !drawn.includes(v)) {
    this.views.pop();
    return this.issue("warning", `${actor} has no "${v}" view (draws ${drawn.join(", ")}): keeps the current one`);
  }
  const order = this.viewOrder(actor);
  if (turn && order && order.includes(from) && order.includes(v)) {
    // Through every drawing in between, on twos.
    const steps = this.viewPath(order, from, v).slice(0, -1);
    steps.forEach((s, k) => this.push({ at: this.t(abs - (steps.length - k) * this.twos()), actor, action: "pose", control: "view", value: s, duration: 0 }));
  } else if (turn && this.hasClip(actor, "turn")) this.push({ at: this.t(abs - 0.12), actor, action: "play", clip: "turn", fadeIn: 0.02, fadeOut: 0.05 });
  this.push({ at: this.t(abs), actor, action: "pose", control: "view", value: v, duration: 0 });
  // A turned head follows the body again.
  if (this.hasControl(actor, "head")) this.push({ at: this.t(abs), actor, action: "pose", control: "head", value: null, duration: 0 });
  // Facing the camera means looking at the camera.
  if (v === "front") this.push({ at: this.t(abs), actor, action: "lookAt", target: null });
}

/** Whether a rig draws a view (a pose of its `view` control). */
export function drawsView(this: BlockScene, actor: string, view: string) {
  const c = this.kit.characters[this.characterOf(actor)]?.controls?.view as { poses?: Record<string, unknown> } | undefined;
  return !!c?.poses && view in c.poses;
}

/** The views of a rig drawn at in-between angles, in turning order (`meta.views.order`). */
export function viewOrder(this: BlockScene, actor: string): string[] | undefined {
  return ((this.kit.characters[this.characterOf(actor)]?.meta as { views?: { order?: string[] } } | undefined)?.views?.order);
}

/** Views from one to another (the first excluded, the last included). */
export function viewPath(this: BlockScene, order: string[], from: string, to: string): string[] {
  const a = order.indexOf(from), b = order.indexOf(to);
  if (a < 0 || b < 0 || a === b) return [];
  const dir = b > a ? 1 : -1;
  const out: string[] = [];
  for (let i = a + dir; dir > 0 ? i <= b : i >= b; i += dir) out.push(order[i]);
  return out;
}

export function hasPart(this: BlockScene, actor: string, id: string) {
  return ((this.kit.characters[this.characterOf(actor)]?.parts ?? []) as { id: string }[]).some((p) => p.id === id);
}

/** One drawing every two frames. */
export function twos(this: BlockScene) {
  return 2 / (this.kit.fps ?? 30);
}

/** Moves an actor without a walking clip (thrown, stepping off a vehicle). */
export function slide(this: BlockScene, actor: string, x: number, abs: number, dur: number) {
  this.walks.push({ actor, t0: abs, t1: abs + dur, x0: this.xAt(actor, abs), x1: x });
  this.set(actor, "x", Math.round(x), abs, dur, "easeOut");
}

/** The riding pose (torso into the ride) while mounted. */
export function ridePoses(this: BlockScene) {
  for (const r of this.rides) {
    if (!this.vehicleOf.has(r.vehicle)) continue; // carried on someone's shoulders: no riding pose
    const t1 = Math.min(r.t1, this.t1);
    if (t1 - r.t0 > 0.2 && this.hasClip(r.rider, "ride")) this.push({ at: this.t(r.t0), actor: r.rider, action: "play", clip: "ride", loop: true, duration: r3(t1 - r.t0), fadeIn: 0.3, fadeOut: 0.3 });
  }
}

/** Cross to the far ground walking away from the camera (back view), hand in hand. */
export function cross(this: BlockScene, who: string[], to: string, at: number, until: number) {
  if (this.setDef.ground.far === undefined) return this.issue("error", `set "${this.block.set}" has no far ground to cross to`);
  const ds = this.setDef.depthScale ?? 0.6;
  const target = this.mark(to).x;
  // Hand in hand from behind: neighbours first step to holding distance (back-view shoulders);
  // with no time for that before the beat, the crossing starts when they are together.
  const order = [...who].sort((a, b) => this.xAt(a, at) - this.xAt(b, at));
  if (order.length > 1) at = Math.max(at, this.gather(order, at - 0.15, "back") + 0.15);
  const centre = who.reduce((a, w) => a + this.xAt(w, at), 0) / who.length;
  for (const w of who) {
    this.crossed.set(w, at);
    this.view(w, "back", at - 0.15);
    const s0 = this.scaleOf(w);
    const x1 = target + (this.xAt(w, at) - centre) * ds;
    this.walk(w, x1, at, until - at, { clip: this.hasClip(w, "walkDepth") ? "walkDepth" : "walk", y: this.setDef.ground.far, ease: "linear", until });
    this.set(w, "scale", r3(s0 * ds), at, Math.max(0.4, until - at), "linear");
    this.push({ at: this.t(at), actor: w, action: "lookAt", target: null });
  }
  for (let i = 1; i < order.length; i++) this.holdPair(order[i - 1], order[i], at - 0.15, "back");
  this.camBeats.push([at, until]);
  this.camera({ type: "cross", who, mark: to }, at);
}
