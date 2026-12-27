/**
 * Lying, sleeping, falling down and getting up.
 */
import { FX_DURATIONS, type ToonDoc } from "@anime-studio/core";
import { drawnBounds } from "@anime-studio/kit";
import type { BlockScene } from "./scene";
import { r3, type Action } from "./shared";

/**
 * Lies down face up on furniture (`bed` anchor, else `seat`), a set place (mark with `seat` and
 * `lie`) or the ground; head towards the back. A flat rig seen from the side turns to the camera for
 * it: its profile head, drawn straight ahead of the body, would stick up across it, muzzle in the
 * air. A rig with a lying clip lies side-on, as the clip draws it. `view`: another view to lie in.
 */
export function lie(this: BlockScene, actor: string, on: string | null, at: number, sleep = false, view?: string) {
  if (this.ridingAt(actor, at)) return this.issue("error", `${actor} cannot lie down: riding then (dismount first)`);
  const rest = this.restAt(actor, at);
  if (rest?.kind === "lie" && rest.on === on) {
    if (sleep && !rest.sleep) {
      // (Lying in its own clip already: into the sleeping one, from its end — down already.)
      const clip = rest.clip && this.lyingClip(actor, true);
      if (clip && clip !== rest.clip!.clip) {
        const own = this.kit.characters[this.characterOf(actor)]!.clips![clip] as { duration: number };
        rest.clip = this.layDown(actor, clip, Math.max(at, rest.own?.down ?? at), 0.6);
        rest.clip.from = own.duration;
      }
      this.fallAsleep(actor, rest, at);
    }
    return;
  }
  const place = this.restPlace(actor, on, "lie");
  if (!place) return;
  this.standUp(actor, at, 1.6);
  // Characters with a way of their own do that instead: tucked in (a turtle into its shell, a
  // hedgehog curling up), or lying as their rig draws it (a four-legged animal, on its belly).
  const clip = this.tucks(actor) ? undefined : this.lyingClip(actor, sleep);
  // (Turned as they go down, once they are there; back to how they stood when they get up.)
  const before = this.viewAt(actor, at), to = view ?? (clip ? "profile" : before === "profile" ? "front" : before);
  const turned = !this.is3d(actor) && !this.tucks(actor) && to !== before && this.drawsView(actor, to) && this.drawsView(actor, before) ? { from: before, to } : undefined;
  if (this.tucks(actor) || clip) {
    const s = this.scaleOf(actor);
    let spot: [number, number] | undefined, mount: { on: string; anchor: string } | undefined;
    if ("furniture" in place) {
      const anchor = this.furniturePoint(place.furniture, "bed") ? "bed" : "seat";
      spot = this.furniturePoint(place.furniture, anchor);
      if (!spot) return this.issue("error", `"${place.furniture}" has no "bed" or "seat" anchor to lie on`);
      mount = { on: place.furniture, anchor };
    } else if (place.x !== undefined) spot = [place.x, this.groundY(actor, at) - place.h];
    if (spot && Math.abs(this.xAt(actor, at - 0.9) - spot[0]) > 30) at = Math.max(at, this.walk(actor, spot[0], at - 0.9, 0.8) + 0.1);
    const y = this.groundY(actor, at), up = spot && y - spot[1] > 1 ? spot : undefined;
    const r: BlockScene["rests"][number] = { actor, kind: "lie", on, t0: at, t1: Infinity, y, ...(turned ? { turned } : {}) };
    if (turned) this.view(actor, turned.to, at);
    // Tucked in on the floor, then up onto the place in one hop; an animal gets up there and lies down.
    let t = at;
    if (this.tucks(actor)) [r.tuck, t] = [true, this.tuckTo(actor, "in", at)];
    if (up) {
      this.hop(actor, [this.xAt(actor, at), y], up, t, 0.35);
      t += 0.35;
      this.set(actor, "scale", [r3(s * 1.08), r3(s * 0.9)], t, 0.06, "easeOut");
      this.set(actor, "scale", s, t + 0.06, 0.12, "sineInOut");
      if (mount) this.push({ at: this.t(t), actor, action: "mount", ...mount, point: [0, 0], duration: 0, facing: "own" });
    }
    if (mount) this.coverUp(mount.on, t);
    if (clip) r.clip = this.layDown(actor, clip, t);
    r.own = { down: t, ...(up ? { up } : {}) };
    this.rests.push(r);
    if (sleep) this.fallAsleep(actor, r, at);
    return;
  }
  const rig = this.member(actor)?.rig;
  const s = this.scaleOf(actor);
  const hip = this.hipOf(actor);
  // The back rests on the surface, not the spine: about half the body's depth.
  const back = this.depthOf(actor, "back");
  if ("furniture" in place) {
    // With a `pillow` anchor the head goes on it (any body length); else the hips go on `bed` / `seat`.
    const head = ((this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, { at: [number, number] }>).head?.at;
    const anchor = this.furniturePoint(place.furniture, "pillow") && head ? "pillow" : this.furniturePoint(place.furniture, "bed") ? "bed" : "seat";
    const bed = this.furniturePoint(place.furniture, anchor);
    if (!bed) return this.issue("error", `"${place.furniture}" has no "bed" or "seat" anchor to lie on`);
    const dir = this.facing(place.furniture, at) ? 1 : -1;
    if (Math.abs(this.xAt(actor, at - 0.9) - bed[0]) > 30) at = Math.max(at, this.walk(actor, bed[0], at - 0.9, 0.8) + 0.1);
    this.face(actor, dir > 0 ? "right" : "left", at);
    const g = this.lying(actor, dir, "back");
    // On the pillow: the back of the head; on the bed: the back at the hips.
    const point: [number, number] = anchor === "pillow" ? [g.head[0] + g.normal[0] * back, g.head[1] + g.normal[1] * back] : g.contact;
    if (this.is3d(actor)) {
      const settled = this.foldDown(actor, at, g.rotation, dir, g.neck, { on: place.furniture, anchor, point });
      this.coverUp(place.furniture, settled - 0.5);
      const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y: this.groundY(actor, at), fold: { rotation: g.rotation, dir, mount: { on: place.furniture, anchor, point } } };
      this.rests.push(r);
      if (sleep) this.fallAsleep(actor, r, settled - 0.4);
      return;
    }
    if (turned) this.view(actor, turned.to, at);
    this.set(actor, "rotation", g.rotation, at, 0.6, "sineInOut");
    this.bendNeck(actor, g.neck, at, 0.6);
    this.push({ at: this.t(at), actor, action: "mount", on: place.furniture, anchor, point, duration: 0.6 });
    this.shadow(actor, at, { hide: true }, 0.4);
    this.coverUp(place.furniture, at);
  } else {
    const dir = this.facing(actor, at) ? 1 : -1;
    const g = this.lying(actor, dir, "back");
    // Rotated about the feet, the back (at the hips) must land on the place.
    if (place.x !== undefined) {
      const x = place.x - g.offset[0];
      if (Math.abs(this.xAt(actor, at - 0.9) - x) > 30) at = Math.max(at, this.walk(actor, x, at - 0.9, 0.8) + 0.1);
      this.face(actor, dir > 0 ? "right" : "left", at);
    }
    const y = this.groundY(actor, at);
    if (this.is3d(actor)) {
      const lain = { x: this.xAt(actor, at), y: Math.round(y - place.h - g.offset[1]), floor: y };
      const settled = this.foldDown(actor, at, g.rotation, dir, g.neck, lain);
      const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y, fold: { rotation: g.rotation, dir, ground: lain } };
      this.rests.push(r);
      if (sleep) this.fallAsleep(actor, r, settled - 0.4);
      return;
    }
    if (turned) this.view(actor, turned.to, at);
    this.set(actor, "rotation", g.rotation, at, 0.6, "sineInOut");
    this.set(actor, "y", Math.round(y - place.h - g.offset[1]), at, 0.6, "sineInOut");
    this.bendNeck(actor, g.neck, at, 0.6);
    this.shadow(actor, at, { hide: true }, 0.4);
  }
  const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y: this.groundY(actor, at), ...(turned ? { turned } : {}) };
  this.rests.push(r);
  if (sleep) this.fallAsleep(actor, r, at);
}

/** How long a 2.5D rig takes to sit down where it will lie (`FOLD[0]`) and to lie back (`FOLD[1]`), s. */
const FOLD = [0.5, 0.6] as const;
type Lain = { on: string; anchor: string; point: [number, number] } | { x: number; y: number; floor: number };

/**
 * The placement of a body lying with its hip joint where it ends, turned by `theta` (degrees; the
 * lying rotation `R` when flat, 0 sitting up): for furniture the point of the body that then sits on
 * the anchor, on the ground the actor's own position. The hips never move: the torso turns round them.
 */
export function foldAt(this: BlockScene, actor: string, lain: Lain, R: number, dir: number, theta: number): [number, number] {
  const h = this.hipOf(actor), s = this.scaleOf(actor);
  const turn = (deg: number, v: [number, number]): [number, number] => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a);
    return [v[0] * c - v[1] * n, v[0] * n + v[1] * c];
  };
  if ("on" in lain) {
    const v = turn(dir * (R - theta), [lain.point[0] - h[0], lain.point[1] - h[1]]);
    return [r3(v[0] + h[0]), r3(v[1] + h[1])];
  }
  // (The hip in the scene, from where the body lies; then the origin that puts it there at `theta`.)
  const hip: [number, number] = [h[0] * dir * s, h[1] * s];
  const flat = turn(R, hip), now = turn(theta, hip);
  return [Math.round(lain.x + flat[0] - now[0]), Math.round(lain.y + flat[1] - now[1])];
}

/**
 * Sitting down on the ground where the hips will rest, the feet planted where they stood: the hips
 * go down first (a squat) and then back, the legs solved to keep the ankles in place and ending
 * straight out along the floor. `n` keys: the origin, the leg rotations, the toes (up at the end)
 * and the body's lean (forward over the feet on the way).
 */
export function squatKeys(this: BlockScene, actor: string, lain: { x: number; y: number; floor: number }, R: number, dir: number, n = 6) {
  const s = this.scaleOf(actor), L = this.member(actor)?.rig.legLength?.F ?? Math.abs(this.hipOf(actor)[1]) * 0.9, l = L / 2;
  const end = this.foldAt(actor, lain, R, dir, 0), deg = 180 / Math.PI;
  return Array.from({ length: n }, (_, i) => {
    const w = (1 - Math.cos((Math.PI * (i + 1)) / n)) / 2, down = 1 - (1 - w) ** 2, back = w * w;
    const x = lain.x + (end[0] - lain.x) * back, y = lain.floor + (end[1] - lain.floor) * down;
    // (The ankle from the hip: ahead by what the hips went back, below by what is left of the height.)
    const F = (-(x - lain.x) * dir) / s, D = L - (y - lain.floor) / s, d = Math.min(Math.hypot(F, D), L);
    const phi = Math.atan2(F, D) * deg, beta = Math.acos(d / (2 * l)) * deg;
    const last = i === n - 1;
    return { w, x: Math.round(x), y: Math.round(y), leg1: last ? -90 : r3(-(phi + beta)), leg2: last ? 0 : r3(2 * beta), foot: r3(-70 * w ** 3), lean: r3(-14 * Math.sin(Math.PI * w)) };
  });
}

/**
 * A 2.5D rig lies down the way people do, not like a falling plank: it sits down where its hips
 * will rest — on the ground a squat, the feet planted, the legs then out along the floor; on a bed
 * the legs swing up onto it — then lies back, the torso turning round the hips while the legs stay
 * flat. Returns when it has settled.
 */
export function foldDown(this: BlockScene, actor: string, at: number, R: number, dir: number, neck: { bone: string; rotation: number; spread?: number } | undefined, lain: Lain): number {
  const ground = !("on" in lain), A = ground ? FOLD[0] + 0.25 : FOLD[0], B = FOLD[1], N = 4;
  for (const side of ["F", "B"]) if (this.hasChain(actor, `foot${side}`)) this.set(actor, `ik.foot${side}.mix`, 0, at, 0.1);
  if (ground) {
    const keys = this.squatKeys(actor, lain, R, dir), dur = A / keys.length;
    keys.forEach((k, i) => {
      const t = at + i * dur;
      this.set(actor, "x", k.x, t, dur);
      this.set(actor, "y", k.y, t, dur);
      for (const side of ["F", "B"]) {
        this.set(actor, `bones.leg${side}1.rotation`, k.leg1, t, dur);
        this.set(actor, `bones.leg${side}2.rotation`, k.leg2, t, dur);
        if (this.hasBone(actor, `foot${side}`)) this.set(actor, `bones.foot${side}.rotation`, k.foot, t, dur);
      }
      this.set(actor, "bones.body.rotation", k.lean, t, dur);
    });
  } else {
    for (const side of ["F", "B"]) {
      this.set(actor, `bones.leg${side}1.rotation`, -90, at, A, "sineInOut");
      // (The knees give on the way.)
      this.set(actor, `bones.leg${side}2.rotation`, 50, at, A * 0.5, "sineInOut");
      this.set(actor, `bones.leg${side}2.rotation`, 0, at + A * 0.5, A * 0.5, "sineInOut");
    }
    this.push({ at: this.t(at), actor, action: "mount", on: lain.on, anchor: lain.anchor, point: this.foldAt(actor, lain, R, dir, 0), duration: r3(A) });
  }
  this.shadow(actor, at, { hide: true }, ground ? 0.15 : A);
  for (let k = 1; k <= N; k++) {
    const u = (1 - Math.cos((k / N) * Math.PI)) / 2, t = at + A + ((k - 1) * B) / N;
    this.foldKey(actor, lain, R, dir, u, t, B / N);
  }
  this.bendNeck(actor, neck, at + A, B);
  return at + A + B;
}

/** One key of lying back (`u` 1: flat) or sitting up (`u` 0): the torso round the hips, the legs flat, the toes up. */
export function foldKey(this: BlockScene, actor: string, lain: Lain, R: number, dir: number, u: number, t: number, dur: number) {
  const p = this.foldAt(actor, lain, R, dir, R * u);
  if ("on" in lain) this.push({ at: this.t(t), actor, action: "mount", on: lain.on, anchor: lain.anchor, point: p, duration: r3(dur) });
  else {
    this.set(actor, "x", p[0], t, dur);
    this.set(actor, "y", p[1], t, dur);
  }
  this.set(actor, "rotation", r3(R * u) + 0, t, dur);
  for (const side of ["F", "B"]) {
    this.set(actor, `bones.leg${side}1.rotation`, r3(-90 * (1 - u)), t, dur);
    if (!("on" in lain) && this.hasBone(actor, `foot${side}`)) this.set(actor, `bones.foot${side}.rotation`, r3(-70 * (1 - u)), t, dur);
  }
}

/** …and gets up the same way: sits up (the torso round the hips), then stands — on the ground over its feet, off a bed in front of it. Returns when it stands. */
export function foldUp(this: BlockScene, actor: string, at: number, fold: { rotation: number; dir: number; mount?: Lain; ground?: Lain }): number {
  const R = fold.rotation, lain = (fold.mount ?? fold.ground)!, ground = !("on" in lain);
  const A = ground ? FOLD[0] + 0.25 : FOLD[0], B = FOLD[1], N = 4;
  for (let k = 1; k <= N; k++) {
    const u = 1 - (1 - Math.cos((k / N) * Math.PI)) / 2;
    this.foldKey(actor, lain, R, fold.dir, u, at + ((k - 1) * B) / N, B / N);
  }
  const t = at + B;
  if (!("on" in lain)) {
    // (The squat backwards: the legs come in under the hips, which rise over the feet.)
    const keys = this.squatKeys(actor, lain, R, fold.dir), dur = A / keys.length;
    const back = [...keys.slice(0, -1).reverse(), { x: lain.x, y: lain.floor, leg1: 0, leg2: 0, foot: 0, lean: 0 }];
    back.forEach((k, i) => {
      const tk = t + i * dur;
      this.set(actor, "x", k.x, tk, dur);
      this.set(actor, "y", k.y, tk, dur);
      for (const side of ["F", "B"]) {
        this.set(actor, `bones.leg${side}1.rotation`, k.leg1, tk, dur);
        this.set(actor, `bones.leg${side}2.rotation`, k.leg2, tk, dur);
        if (this.hasBone(actor, `foot${side}`)) this.set(actor, `bones.foot${side}.rotation`, k.foot, tk, dur);
      }
      this.set(actor, "bones.body.rotation", k.lean, tk, dur);
    });
  } else {
    for (const side of ["F", "B"]) {
      this.set(actor, `bones.leg${side}1.rotation`, 0, t, A, "sineInOut");
      this.set(actor, `bones.leg${side}2.rotation`, 50, t, A * 0.5, "sineInOut");
      this.set(actor, `bones.leg${side}2.rotation`, 0, t + A * 0.5, A * 0.5, "sineInOut");
    }
    // Off the bed, standing in front of it (where the hips were).
    this.push({ at: this.t(t), actor, action: "mount", on: null, duration: A });
  }
  for (const side of ["F", "B"]) if (this.hasChain(actor, `foot${side}`)) this.set(actor, `ik.foot${side}.mix`, 1, t + A, 0.1);
  // (On the ground the shadow comes back under the feet once the body is over them.)
  if (ground) this.shadow(actor, t + A - 0.15, { drop: 0, hide: false }, 0.15);
  else this.shadow(actor, t, { drop: 0, hide: false }, A);
  return t + A;
}

/** The blanket of a bed comes over whoever lies down (pulled up after they settle). */
export function coverUp(this: BlockScene, furniture: string, at: number) {
  const c = this.furnitureOf.get(furniture)?.cover;
  if (!c) return;
  // Pulled up from the foot of the bed: in quickly, sliding into place.
  const x = this.xAt(furniture, at), foot = this.facing(furniture, at) ? 1 : -1;
  this.set(c, "x", Math.round(x + foot * 70 * this.furnitureOf.get(furniture)!.scale), at + 0.4, 0);
  this.set(c, "opacity", 1, at + 0.4, 0.12, "easeOut");
  this.set(c, "x", Math.round(x), at + 0.4, 0.45, "easeOut");
}

/** …and goes when the last one gets up. */
export function uncover(this: BlockScene, furniture: string, actor: string, at: number) {
  const c = this.furnitureOf.get(furniture)?.cover;
  const others = this.rests.some((r) => r.kind === "lie" && r.on === furniture && r.actor !== actor && r.t0 <= at && r.t1 > at);
  if (c && !others) this.set(c, "opacity", 0, at, 0.3, "easeIn");
}

/** A rig with a `tuck` pose control (poses `out` / `in`) tucks in to lie down or sleep. */
export function tucks(this: BlockScene, actor: string) {
  const c = (this.kit.characters[this.characterOf(actor)]?.controls as Record<string, { type: string; poses?: Record<string, unknown> }> | undefined)?.tuck;
  return c?.type === "pose" && !!c.poses?.in;
}

/**
 * Whether tucking in changes the drawing (parts hidden or shown, another variant: a shell for a whole
 * turtle) instead of folding the limbs. Such a pose cannot be eased into: half way there both
 * drawings would be see-through.
 */
export function tuckSwaps(this: BlockScene, actor: string) {
  const poses = (this.kit.characters[this.characterOf(actor)]?.controls as Record<string, { poses?: Record<string, object> }> | undefined)?.tuck?.poses ?? {};
  return Object.values(poses).some((p) => Object.keys(p).some((ch) => /^parts\..+\.(opacity|variant)$/.test(ch)));
}

/** How high the tucked drawing is, as a share of the standing one (measured as drawn, in the actor's view). */
export function tuckedHeight(this: BlockScene, actor: string, abs: number): number {
  const character = this.characterOf(actor), view = this.viewAt(actor, abs), key = `${character}|${view}`;
  let share = this.tuckShares.get(key);
  if (share === undefined) {
    const top = (tuck: string) => -(drawnBounds(this.kit.characters[character] as ToonDoc, view, { controls: { tuck } })?.[1] ?? -1);
    this.tuckShares.set(key, (share = Math.min(1, Math.max(0.25, top("in") / Math.max(1, top("out"))))));
  }
  return share;
}

/**
 * Tucks in or comes out, where they are. Limbs that fold, fold. A drawing that changes, changes at
 * once, as high as the other at that moment: in, the body squashes down to the height of the shell;
 * out, it pops up from it, a little past its height, and settles. Returns when it is done.
 */
export function tuckTo(this: BlockScene, actor: string, value: "in" | "out", at: number): number {
  const pose = (t: number, duration: number) => this.push({ at: this.t(t), actor, action: "pose", control: "tuck", value, duration });
  if (!this.tuckSwaps(actor)) {
    pose(at, 0.3);
    return at + 0.3;
  }
  const { base } = this.scaleAt(actor, at), low = this.tuckedHeight(actor, at), wide = 1 + (1 - low) * 0.3;
  const size = (w: number, h: number, t: number, dur: number, ease?: string) => this.set(actor, "scale", [r3(base[0] * w), r3(base[1] * h)], t, dur, ease);
  // (A pair from here on: a number would step to a pair instead of easing into it.)
  size(1, 1, at - 0.002, 0);
  if (value === "in") {
    size(wide, low, at, 0.16, "easeIn");
    pose(at + 0.16, 0);
    size(1, 1, at + 0.162, 0);
    size(1.05, 0.93, at + 0.164, 0.06, "easeOut");
    size(1, 1, at + 0.224, 0.1, "sineInOut");
    return at + 0.324;
  }
  size(1.05, 0.93, at, 0.06, "easeOut");
  pose(at + 0.06, 0);
  size(wide, low * 0.93, at + 0.062, 0);
  size(0.96, 1.05, at + 0.064, 0.14, "easeOut");
  size(1, 1, at + 0.204, 0.09, "sineInOut");
  return at + 0.294;
}

/** One hop from a scene point to another (up onto a seat, down off it): a little over the higher of the two, rising and falling as things fall. */
export function hop(this: BlockScene, actor: string, from: [number, number], to: [number, number], at: number, dur: number) {
  const top = Math.min(from[1], to[1]) - 40 * this.scaleOf(actor);
  const rise = Math.sqrt(from[1] - top), up = (dur * rise) / (rise + Math.sqrt(to[1] - top));
  this.walks.push({ actor, t0: at, t1: at + dur, x0: from[0], x1: to[0] });
  this.set(actor, "x", Math.round(to[0]), at, dur, "linear");
  this.set(actor, "y", Math.round(top), at, up, "sineOut");
  this.set(actor, "y", Math.round(to[1]), at + up, dur - up, "sineIn");
}

/** The clip a rig lies down with, if it draws one: `sleep` to sleep (else `lie`), `lie` to lie. */
export function lyingClip(this: BlockScene, actor: string, sleep: boolean): string | undefined {
  return (sleep ? ["sleep", "lie"] : ["lie"]).find((c) => this.hasClip(actor, c));
}

/** Plays a lying clip and stays on its last pose until they get up (`getUp` ends it). */
export function layDown(this: BlockScene, actor: string, clip: string, at: number, fadeIn = 0): Action {
  const a: Action = { at: this.t(at), actor, action: "play", clip, loop: false, duration: r3(Math.max(0.5, this.t1 - at + 0.5)), fadeIn, fadeOut: 0.3 };
  this.push(a);
  return a;
}

/** Eyes closed ("sleep" emotion) and floating Zzz until they get up. */
export function fallAsleep(this: BlockScene, actor: string, rest: BlockScene["rests"][number], at: number) {
  rest.sleep = true;
  rest.slept = at;
  if ((this.kit.characters[this.characterOf(actor)]?.controls as Record<string, { poses?: Record<string, unknown> }> | undefined)?.emotion?.poses?.sleep)
    this.push({ at: this.t(at + 0.4), actor, action: "pose", control: "emotion", value: "sleep", duration: 0.5 });
}

/**
 * Zzz over every sleeper, one after the other, while they sleep. They stop when the snoring does — a
 * `quiet` beat, waking up —, the last one cut short to be gone by then, and start again with it.
 */
export function snores(this: BlockScene) {
  for (const r of this.rests.filter((x) => x.sleep)) {
    const woke = r.woke ?? r.t1;
    // Tucked in: from the rig's `tuck` anchor, else just above the tucked body.
    const tuckAnchor = r.tuck && ((this.kit.characters[this.characterOf(r.actor)]?.anchors ?? {}) as Record<string, unknown>).tuck;
    // From when the eyes are shut; between the silences.
    const spans: [number, number][] = [];
    let from = (r.slept ?? r.t0) + 0.9;
    for (const q of this.quiets.filter((q) => q.actor === r.actor && q.t1 > from && q.t0 < woke).sort((a, b) => a.t0 - b.t0)) {
      if (q.t0 > from) spans.push([from, q.t0]);
      from = Math.max(from, q.t1);
    }
    if (from < woke) spans.push([from, woke]);
    for (const [a, end] of spans) for (let t = a; t + 0.5 < Math.min(end, this.t1); t += 2.6) {
      const cut = t + FX_DURATIONS.zzz > end ? { duration: r3(end - t) } : {};
      if (!r.tuck || tuckAnchor) this.push({ at: this.t(t), action: "fx", type: "zzz", actor: r.actor, ...(tuckAnchor ? { anchor: "tuck" } : {}), ...cut });
      else this.push({ at: this.t(t), action: "fx", type: "zzz", ...cut, x: Math.round(this.xAt(r.actor, t)), y: Math.round(this.groundY(r.actor, t) - (this.member(r.actor)?.rig.height ?? 200) * 0.35 * this.scaleOf(r.actor)) });
    }
  }
}

/** Trips and falls (standing), or falls off what they ride. */
export function fallDown(this: BlockScene, actor: string, at: number, side: "front" | "back") {
  if (this.ridingAt(actor, at)) return this.fall(actor, at, side);
  if (this.restAt(actor, at)) return this.issue("warning", `${actor} cannot fall: already sitting or lying`);
  this.knockDown(actor, at, side, this.facing(actor, at) ? 1 : -1, 0.4);
}

/**
 * Who turned to another view to lie down turns back to how they stood, at `t` of a getting up that
 * starts at `at` — unless a beat turned them since, or turns them before that.
 */
export function unturn(this: BlockScene, actor: string, rest: BlockScene["rests"][number], at: number, t: number) {
  if (!rest.turned || this.viewAt(actor, at) !== rest.turned.to) return;
  const n = this.script.length;
  this.view(actor, rest.turned.from, t);
  for (const a of this.script.slice(n)) this.turnBack.add(a);
  this.views[this.views.length - 1].back = true;
}

/** Stands back up: from furniture, a set seat, the ground or after a fall. */
export function getUp(this: BlockScene, actor: string, at: number) {
  const l = this.restAt(actor, at);
  if (!l) return this.issue("warning", `${actor} is not sitting or lying to get up`);
  // (Still getting there — into the shell, up onto the sofa: that ends first.)
  at = Math.max(at, l.own?.down ?? at);
  l.t1 = at + 0.6;
  if (l.sleep) l.woke = at;
  if (l.kind === "lie" && l.on) this.uncover(l.on, actor, at);
  if (l.sleep && this.hasControl(actor, "emotion")) this.push({ at: this.t(at), actor, action: "pose", control: "emotion", value: "happy", duration: 0.3 });
  if (l.own) {
    // Lying in a way of their own: off the place first, in one hop, still tucked in (never standing
    // on top of it), then out — an animal stands up as it goes.
    const y = l.y ?? this.groundY(actor, at), up = l.own.up;
    if (l.clip) {
      l.clip.duration = r3(Math.max(0.1, this.t(at) + 0.3 - (l.clip.at as number)));
      l.clip.fadeOut = 0.3;
    }
    let t = at;
    if (up) {
      const seat = l.on && this.furnitureOf.has(l.on) ? l.on : undefined;
      if (seat) this.push({ at: this.t(at), actor, action: "mount", on: null, duration: 0 });
      this.hop(actor, up, [seat ? this.xAt(seat, at) + (this.facing(seat, at) ? 1 : -1) * 60 * this.scaleOf(actor) : up[0], y], at, 0.3);
      t += 0.3;
      if (!l.tuck) this.touchDown(actor, t);
    }
    l.t1 = l.tuck ? this.tuckTo(actor, "out", t) : t + 0.3;
    this.unturn(actor, l, at, l.t1);
    return;
  }
  // (Once the body is nearly upright: off a bed it comes up slower than off the ground.)
  this.unturn(actor, l, at, at + (l.on && this.furnitureOf.has(l.on) ? 0.4 : 0.25));
  if (l.fold) {
    // A 2.5D rig that lay down in two moves gets up in two.
    l.t1 = this.foldUp(actor, at, l.fold);
    const neck = this.lying(actor, 1, "back").neck;
    this.bendNeck(actor, neck && { bone: neck.bone, rotation: 0 }, at, FOLD[1]);
    return;
  }
  this.shadow(actor, at, { drop: 0, hide: false }, 0.5);
  if (l.kind !== "sit") this.bendNeck(actor, this.lying(actor, 1, "back").neck && { bone: this.lying(actor, 1, "back").neck!.bone, rotation: 0 }, at, 0.5);
  if (l.kind === "fallen") {
    // The lying clip lets go as the body comes up.
    if (l.clip) {
      l.clip.duration = r3(Math.max(0.1, this.t(at) + 0.3 - (l.clip.at as number)));
      l.clip.fadeOut = 0.3;
    }
    this.set(actor, "rotation", 0, at, 0.6, "backOut");
    return this.set(actor, "y", Math.round(l.y ?? this.groundY(actor, at)), at, 0.6, "backOut");
  }
  // Off a seat seen from the side, a 2.5D rig rises over its feet: the hips up and forward, the feet where they were.
  const rig3 = this.member(actor)?.rig, sc = this.scaleOf(actor);
  const off = l.kind === "sit" && this.is3d(actor) && l.on && this.furnitureOf.has(l.on) && !l.seatFront && l.seatX !== undefined && l.hipY !== undefined && l.y !== undefined
    ? { dir: this.facing(l.on, at) ? 1 : -1, hip: this.hipOf(actor) } : undefined;
  const rise = off && { from: [l.seatX! - off.dir * off.hip[0] * sc, l.hipY! + Math.abs(off.hip[1]) * sc] as [number, number], to: [l.seatX! + off.dir * ((rig3?.legLength?.F ?? 80) / 2) * sc, l.y!] as [number, number], seatH: (l.y! - l.hipY!) / sc, dir: off.dir, dur: 0.5 };
  if (l.kind === "sit" && this.is3d(actor)) this.unsit3d(actor, at, rise || undefined);
  if (l.kind === "sit" && l.front && this.hasChain(actor, "handF") && (this.kit.characters[this.characterOf(actor)]?.meta as { sitFront?: { hands?: string } } | undefined)?.sitFront?.hands === "knees") {
    for (const side of ["F", "B"]) {
      this.push({ at: this.t(at), actor, action: "reach", chain: `hand${side}`, target: null, duration: 0.4 });
      this.set(actor, `bones.arm${side}2.squash`, 0, at, 0.4);
    }
    this.set(actor, "ik.handF.bend", 1, at + 0.4);
  }
  if (l.kind === "sit" && l.front) for (const side of ["F", "B"]) if (this.hasPart(actor, `lap${side}`)) this.set(actor, `parts.lap${side}.variant`, "off", at + 0.15);
  if (l.kind === "sit") for (const c of ["footF", "footB"]) if (this.hasChain(actor, c)) this.push({ at: this.t(at), actor, action: "reach", chain: c, target: null, duration: 0.45 });
  if (l.front) for (const b of ["legF1", "legF2", "legB1", "legB2"]) this.set(actor, `bones.${b}.squash`, 0, at, 0.45, "easeOut");
  if (l.on && this.furnitureOf.has(l.on)) {
    // Off the seat (or the bed), standing in front of it.
    const dir = this.facing(l.on, at) ? 1 : -1;
    this.push({ at: this.t(at), actor, action: "mount", on: null, duration: 0.5 });
    if (l.kind === "lie") this.set(actor, "rotation", 0, at, 0.5, "sineInOut");
    const rig = this.member(actor)?.rig;
    // (In front of their own seat; one who sat facing the camera stands right where they sat.)
    const x = (l.seatX ?? this.xAt(l.on, at)) + (l.seatFront ? 0 : dir * ((rig?.legLength?.F ?? 80) / 2) * this.scaleOf(actor));
    if (rise) {
      // (The mount's release carries the body there: the legs are solved along that path.)
      this.walks.push({ actor, t0: at, t1: at + 0.5, x0: this.xAt(actor, at), x1: x });
      this.set(actor, "x", Math.round(x), at, 0);
    } else this.slide(actor, x, at, 0.5);
  } else {
    this.set(actor, "y", Math.round(l.y ?? this.groundY(actor, at)), at, 0.5, "backOut");
    if (l.kind === "lie") this.set(actor, "rotation", 0, at, 0.6, "backOut");
  }
}
