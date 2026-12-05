/**
 * Hiding behind things and peeking, and the overlap checks between actors.
 */
import { markupBoxes } from "./pictures";
import type { BlockScene } from "./scene";
import { r3 } from "./shared";
import { closest } from "./vocabulary";

/** Top (scene y) of a placed rig's drawing at a scene x (the shapes over that x). */
export function drawnTop(this: BlockScene, id: string, atX: number) {
  return this.drawnSpan(id, atX)[0];
}

/** Top and bottom (scene y) of a placed rig's drawing over a scene x. */
export function drawnSpan(this: BlockScene, id: string, atX: number): [number, number] {
  const a = this.actors.find((x) => x.id === id) as { character: string; scale?: number; y: number; x: number; flip?: boolean } | undefined;
  const doc = a && (this.kit.characters[a.character] as unknown as { art?: Record<string, string>; parts?: { art?: string; variants?: Record<string, string>; space?: string }[] });
  const arts = (doc?.parts ?? []).filter((p) => p.space !== "bone").flatMap((p) => [p.art, ...Object.values(p.variants ?? {})]).filter(Boolean).map((x) => (x!.trim().startsWith("<") ? x! : (doc?.art?.[x!] ?? "")));
  if (!a) return [-Infinity, Infinity];
  const sc = a.scale ?? 1, lx = ((atX - a.x) / sc) * (a.flip ? -1 : 1);
  const boxes = arts.flatMap(markupBoxes).filter((b) => b[0] <= lx && b[2] >= lx);
  // The lower edge ignores flat shapes (a shadow on the floor, a thin rim).
  const solid = boxes.filter((b) => b[3] - b[1] > (b[2] - b[0]) * 0.06);
  return boxes.length ? [a.y + Math.min(...boxes.map((b) => b[1])) * sc, a.y + Math.max(...(solid.length ? solid : boxes).map((b) => b[3])) * sc] : [-Infinity, Infinity];
}

/** Width (scene px) of a placed rig's drawing (its shapes' boxes). */
export function drawnWidth(this: BlockScene, id: string) {
  const a = this.actors.find((x) => x.id === id) as { character: string; scale?: number } | undefined;
  const doc = a && (this.kit.characters[a.character] as unknown as { art?: Record<string, string>; parts?: { art?: string; variants?: Record<string, string>; space?: string }[] });
  const arts = (doc?.parts ?? []).filter((p) => p.space !== "bone").flatMap((p) => [p.art, ...Object.values(p.variants ?? {})]).filter(Boolean).map((x) => (x!.trim().startsWith("<") ? x! : (doc?.art?.[x!] ?? "")));
  const boxes = arts.flatMap(markupBoxes);
  if (!boxes.length) return 0;
  return (Math.max(...boxes.map((b) => b[2])) - Math.min(...boxes.map((b) => b[0]))) * (a?.scale ?? 1);
}

/**
 * Hides behind something (a tree, a car, the sofa: a fixture, furniture, a vehicle or someone):
 * walks there and stays behind it (drawn under it) until `until`; the check knows it is meant.
 */
export function hide(this: BlockScene, actor: string, behind: string, at: number, until?: number) {
  const target = this.actors.find((x) => x.id === behind) as { x: number; z?: number } | undefined;
  if (!target) return this.issue("error", `${actor} cannot hide behind "${behind}": not in block "${this.block.id}"${closest(behind, this.actors.map((x) => x.id as string))}`);
  const x = this.xAt(behind, at);
  let t = at;
  if (Math.abs(this.xAt(actor, at) - x) > 20) {
    const dur = Math.min(1.6, Math.max(0.5, Math.abs(this.xAt(actor, at) - x) / ((this.member(actor)?.speed?.walk ?? 170) * this.scaleOf(actor))));
    this.walk(actor, x, at, dur);
    t = at + dur;
  }
  // Drawn under what they hide behind while hiding (a stepped depth track).
  const meZ = (this.actors.find((x) => x.id === actor) as { z?: number } | undefined)?.z ?? 2;
  if (meZ >= (target.z ?? 0)) {
    this.set(actor, "z", (target.z ?? 0) - 0.05, t);
    if (until !== undefined) this.set(actor, "z", meZ, until);
  }
  // Behind something lower than the head (a table, a bush, a car): crouch until the head is below
  // its top — the hips go down, the feet stay on the floor (knees bend), the back bends forward.
  const rig = this.member(actor)?.rig, s = this.scaleOf(actor);
  // The top of the head as drawn: the head (or face) anchor plus some hair above it.
  const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, { at: [number, number] }>;
  const headY = (anchors.head ?? anchors.face)?.at[1];
  const headTop = this.groundY(actor, at) + (headY !== undefined ? headY - (rig?.height ?? 300) * 0.16 : -(rig?.height ?? 300)) * s;
  const [objTop, objBottom] = this.drawnSpan(behind, x);
  const need = objTop + 24 - headTop; // scene px the head must go down (with a margin for tall hair)
  let crouch = 0, lean = 0;
  if (need > 0 && Number.isFinite(need)) {
    // The hips stay above the object's lower edge (under a tablecloth or a car the floor shows).
    const hipUp = Math.abs(this.hipOf(actor)[1]) * s;
    const floor = this.groundY(actor, at);
    // The pelvis and the shirt hem hang below the hip joint: keep a margin of about a tenth of the height.
    const room = Number.isFinite(objBottom) && objBottom < floor ? hipUp - (floor - objBottom) - (rig?.height ?? 300) * s * 0.1 : hipUp;
    crouch = Math.max(0, Math.min(need, (rig?.legLength?.F ?? 100) * s * 0.95, room));
    this.set(actor, "bones.hips.y", r3(crouch / s), t, 0.3, "easeOut");
    lean = need > crouch ? r3(Math.min(60, ((need - crouch) / ((rig?.height ?? 300) * s * 0.4)) * 70)) : 0;
    if (lean) this.set(actor, "bones.body.rotation", lean, t, 0.3, "easeOut");
    // Arms folded in front, around the knees (hanging, they would show under the object).
    const arms: [string, number][] = [["armF1", -70], ["armF2", -80], ["armB1", -60], ["armB2", -80]];
    for (const [bone, deg] of arms) this.set(actor, `bones.${bone}.rotation`, deg, t, 0.3, "easeOut");
    if (until !== undefined) {
      this.set(actor, "bones.hips.y", 0, until, 0.3, "easeOut");
      if (lean) this.set(actor, "bones.body.rotation", 0, until, 0.3, "easeOut");
      for (const [bone] of arms) this.set(actor, `bones.${bone}.rotation`, 0, until, 0.3, "easeOut");
    }
  }
  this.hidings.push({ actor, behind, t0: at, t1: until ?? Infinity, crouch, lean });
  if (until !== undefined && this.hasControl(actor, "emotion")) this.push({ at: this.t(until), actor, action: "pose", control: "emotion", value: "happy", duration: 0.3 });
  void t;
}

/** Peeks out from behind the hiding place: leans past its edge, then back (`until`, default 1.2 s). */
export function peek(this: BlockScene, actor: string, at: number, until?: number) {
  const h = this.hidings.find((x) => x.actor === actor && x.t0 <= at && x.t1 > at);
  if (!h) return this.issue("error", `${actor} cannot peek: not hiding then (use "hide" first)`);
  const back = until ?? at + 1.2;
  // Crouching behind something low: the head pops up over its top (the back straight), then ducks
  // back down into the same crouch — unless the hiding is over by then (they stand up for good).
  if (h.crouch > 0) {
    const s = this.scaleOf(actor);
    this.set(actor, "bones.hips.y", 0, at, 0.25, "easeOut");
    if (h.lean) this.set(actor, "bones.body.rotation", 0, at, 0.25, "easeOut");
    if (back < h.t1) {
      this.set(actor, "bones.hips.y", r3(h.crouch / s), back, 0.25, "easeIn");
      if (h.lean) this.set(actor, "bones.body.rotation", h.lean, back, 0.25, "easeIn");
    }
    return;
  }
  // Behind something tall: leans out past its edge, then back.
  const x = this.xAt(h.behind, at);
  const side = this.facing(actor, at) ? 1 : -1;
  const out = x + side * (this.drawnWidth(h.behind) / 2 + (this.member(actor)?.rig.extent.front ?? 60) * this.scaleOf(actor) * 0.3);
  this.slide(actor, out, at, 0.3);
  this.slide(actor, x, back, 0.3);
}

/** Two characters covering each other for more than half a second (not hand in hand). */
/** Invisible at an episode time (opacity track at 0: waiting to enter, gone after leaving). */
export function hiddenAt(this: BlockScene, actor: string, abs: number) {
  const tr = this.tracks[`actors.${actor}.opacity`] as [number, number][] | undefined;
  if (!tr?.length) return false;
  const t = this.t(abs);
  let v = tr[0][1];
  for (const [k, val] of tr) if (k <= t) v = val;
  return v <= 0.01;
}

export function checkOverlaps(this: BlockScene) {
  const ids = this.present;
  const reported = new Set<string>();
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      let run = 0;
      for (let t = this.t0; t < this.t1; t += 0.25) {
        const a = ids[i], b = ids[j];
        const holding = this.holds.some((h) => (h.actor === a || h.actor === b) && h.t0 <= t && h.t1 > t);
        const [l, r] = this.xAt(a, t) <= this.xAt(b, t) ? [a, b] : [b, a];
        // On the far ground everyone is smaller (depthScale): they need less room.
        const far = (id: string) => (this.crossed.has(id) && t >= this.crossed.get(id)! ? (this.setDef.depthScale ?? 0.6) : 1);
        const need = (this.pairGap(l, r, this.facing(l, t), this.facing(r, t)) - 20) * Math.max(far(l), far(r));
        const gap = this.xAt(r, t) - this.xAt(l, t);
        // Walking past someone is fine; standing on top of each other is not.
        const moving = this.walks.some((w) => (w.actor === a || w.actor === b) && w.t0 <= t && w.t1 > t);
        // Nobody covers anyone while one of them is not on screen (before entering, after leaving)
        // or hides behind the other on purpose.
        const hiding = this.hidings.some((h) => h.t0 <= t && h.t1 > t && ((h.actor === a && h.behind === b) || (h.actor === b && h.behind === a)));
        if (hiding || this.hiddenAt(a, t) || this.hiddenAt(b, t)) {
          run = 0;
          continue;
        }
        // Side by side on the same sofa or bench is where they belong.
        const ra = this.restAt(a, t), rb = this.restAt(b, t);
        if (ra?.on && ra.on === rb?.on) {
          run = 0;
          continue;
        }
        run = !holding && !moving && gap < need * 0.7 ? run + 0.25 : 0;
        const key = `${a}|${b}`;
        if (run > 0.5 && !reported.has(key)) {
          reported.add(key);
          const line = this.time.lines.filter((x) => x.s <= t).pop()?.i ?? this.block.from;
          this.issue("error", `around line ${line}: ${l} and ${r} cover each other (${Math.round(gap)} px apart, need ${Math.round(need)}): send them to different places or use "near"`);
        }
      }
    }
}
