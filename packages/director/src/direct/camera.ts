/**
 * The camera: conversation framing and camera beats.
 */
import type { Mark } from "../types";
import type { BlockScene } from "./scene";
import { CONVERSATION_MIN_ZOOM, r3 } from "./shared";
import { closest } from "./vocabulary";

/**
 * The conversation camera (`Staging.camera.style: "conversation"`): one stable framing of the people
 * in the exchange — whoever spoke in the last 8 s, plus the one addressed — never a cut per line.
 * It re-frames only when they change (someone joins or drops out, comes in or leaves the picture),
 * looking again every 12 s at most; a small move blends, a big one cuts. A `camera` beat wins: the
 * framing waits until it is over and the people in the exchange change again.
 */
export function conversationCamera(this: BlockScene) {
  const WINDOW = 8, EVERY = 12;
  const lines = this.time.lines.filter((l) => l.s >= this.t0 && l.s < this.t1);
  // Moments to look again: every line, every 12 s, and whenever someone comes in or goes.
  const moments = new Set<number>(lines.map((l) => l.s));
  for (let t = this.t0 + EVERY; t < this.t1 - 1; t += EVERY) moments.add(t);
  for (const id of this.present) {
    for (const [k] of (this.tracks[`actors.${id}.opacity`] as [number, number][] | undefined) ?? []) if (k > 0) moments.add(this.t0 + k + 0.05);
    for (const w of this.walks) if (w.actor === id && w.t1 > this.t0) moments.add(w.t1 + 0.05);
  }
  const visible = (id: string, t: number) => {
    if (this.hiddenAt(id, t)) return false;
    const W = this.kit.width ?? 1920, [bx0, , bx1] = this.setDef.bounds ?? [-400, 0, W + 400, 0];
    const x = this.xAt(id, t);
    return x > Math.min(0, bx0) && x < Math.max(W, bx1);
  };
  const people = (t: number) => {
    const out = new Set<string>();
    for (const l of lines.filter((l) => l.s <= t + 1e-6 && l.e >= t - WINDOW)) {
      const sp = this.speakerOf(l);
      if (sp.length !== 1 || l.song) continue;
      out.add(sp[0]);
      const to = this.addressed(l, sp[0]);
      if (to) out.add(to);
    }
    // (A line just begun: the one it speaks to, when not named, is the nearest listener.)
    const cur = lines.filter((l) => l.s <= t + 1e-6 && l.e > t).pop();
    const sp = cur ? this.speakerOf(cur) : [];
    if (sp.length === 1 && out.size === 1) {
      const near = this.present.filter((x) => x !== sp[0] && visible(x, t)).sort((a, b) => Math.abs(this.xAt(a, t) - this.xAt(sp[0], t)) - Math.abs(this.xAt(b, t) - this.xAt(sp[0], t)))[0];
      if (near) out.add(near);
    }
    return [...out].filter((id) => visible(id, t)).sort((a, b) => this.xAt(a, t) - this.xAt(b, t));
  };
  // (The block's own opening shot, when it names one, is a camera the staging asked for.)
  if (this.block.camera) this.camBeats.push([this.t0, this.t0]);
  // (A momentary camera move ends with the framing back: a moment to look again then; its cut lands on the end.)
  for (const [, z, momentary] of this.camBeats) if (momentary) moments.add(z + 0.2);
  let current = "", since = this.t0, box: [number, number] | undefined, afterBeat = false, lastTalker: string | undefined;
  for (const t of [...moments].sort((a, b) => a - b)) {
    if (t < this.t0 || t >= this.t1 - 0.3) continue;
    const who = people(t);
    let key = who.join("|");
    // An explicit camera move under way wins; after it, the framing comes back when the people
    // change, or 12 s later — at once after a momentary one (a crash zoom, a whip pan, a shake).
    const under = this.camBeats.filter(([a, z, momentary]) => a <= t + 0.3 && (momentary ? z : Math.max(z, a + 2)) > t);
    if (under.length) {
      [current, since, box, afterBeat] = [under.every((c) => c[2]) ? "" : key, t, undefined, true];
      continue;
    }
    if (!who.length) continue;
    // Too far apart to fit in a readable shot: on whoever speaks (re-framed per exchange, when the speaker changes).
    const cur = lines.filter((l) => l.s <= t + 1e-6 && l.e > t).pop();
    const talker = cur ? this.speakerOf(cur).find((w) => who.includes(w)) : undefined;
    if (who.length > 1 && this.conversationFit(who, t) < CONVERSATION_MIN_ZOOM) key += `@${talker ?? lastTalker ?? who[0]}`;
    if (talker) lastTalker = talker;
    if (key === current && (t - since < EVERY - 1e-6 || !afterBeat)) {
      if (t - since >= EVERY - 1e-6) since = t;
      continue;
    }
    // Where the new framing is (sideways extent) against the one before: a small move blends.
    // (On the speaker alone, the framing is where they are: the other speaker's is a cut away.)
    const xs = (key.includes("@") ? [key.slice(key.indexOf("@") + 1)] : who).map((w) => this.xAt(w, t)), span: [number, number] = [Math.min(...xs), Math.max(...xs)];
    const width = (b: [number, number]) => Math.max(400, b[1] - b[0]);
    const small = !!box && Math.abs((span[0] + span[1]) / 2 - (box[0] + box[1]) / 2) < width(box) * 0.35 && width(span) / width(box) < 1.6 && width(box) / width(span) < 1.6;
    const n = this.script.length;
    if (who.length === 1) this.camera({ type: "medium", who }, t - 0.2);
    else this.conversationShot(who, key.includes("@") ? key.slice(key.indexOf("@") + 1) : undefined, t - 0.2);
    // (With hard cuts every re-framing is a cut to a locked-off shot; a follow of the speaker still tracks.)
    for (const a of this.script.slice(n)) if (a.action === "camera") Object.assign(a, this.hardCuts ? (Array.isArray(a.frame) ? { blend: 0, lag: 0, lock: 0 } : { blend: 0 }) : small ? { blend: 1.2 } : { blend: 0, lag: 0.05 });
    [current, since, box, afterBeat] = [key, t, span, false];
  }
}

/** Where a cast member's face is at a moment (scene px): the rig's `face` (else `head`) anchor where they stand. */
export function faceAt(this: BlockScene, id: string, abs: number): [number, number] {
  const anchors = (this.kit.characters[this.characterOf(id)]?.anchors ?? {}) as Record<string, { at?: [number, number] }>;
  const s = this.scaleOf(id), at = anchors.face?.at ?? anchors.head?.at ?? [0, -(this.member(id)?.rig.height ?? 300) * 0.8];
  return [this.xAt(id, abs) + at[0] * s * (this.facing(id, abs) ? 1 : -1), this.groundY(id, abs) + at[1] * s];
}

/**
 * The zoom that fits everyone's head in the picture (`kit.width` × `kit.height`, the conversation
 * shot's padding): the core's `frame` fit over the faces, each with room for the whole head.
 */
export function conversationFit(this: BlockScene, who: string[], abs: number) {
  const W = this.kit.width ?? 1920, H = this.kit.height ?? 1080, pad = who.length === 2 ? 150 : 200;
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const w of who) {
    const [x, y] = this.faceAt(w, abs), r = (this.member(w)?.rig.height ?? 300) * this.scaleOf(w) * 0.14;
    box = [Math.min(box[0], x - r), Math.min(box[1], y - r * 1.3), Math.max(box[2], x + r), Math.max(box[3], y + r * 1.2)];
  }
  return Math.min(W / (box[2] - box[0] + pad * 2), H / (box[3] - box[1] + pad * 2));
}

/**
 * The conversation's framing of two or more: the core `frame` rig on their faces, opening (down to
 * 0.8 of the wide shot) until every head fits, in any aspect ratio. Too far apart for that, it frames
 * whoever speaks (`speaker`) with the listener's side of the picture open.
 */
export function conversationShot(this: BlockScene, who: string[], speaker: string | undefined, at: number) {
  const W = this.kit.width ?? 1920, H = this.kit.height ?? 1080, abs = this.t(at);
  if (!speaker) {
    const two = who.length === 2;
    this.push({ at: abs, action: "camera", frame: who, on: "face", padding: two ? 150 : 200, minZoom: CONVERSATION_MIN_ZOOM, maxZoom: two ? 2.4 : 1.4, blend: 1 });
    return;
  }
  // The listener: the nearest of the others. At the wide shot's scale, the speaker's face 30% in from
  // the side away from them, so the listener's side of the picture is open.
  const sx = this.xAt(speaker, at);
  const listener = who.filter((w) => w !== speaker).sort((a, b) => Math.abs(this.xAt(a, at) - sx) - Math.abs(this.xAt(b, at) - sx))[0];
  const dir = listener !== undefined && this.xAt(listener, at) < sx ? -1 : 1;
  const [fx, fy] = this.faceAt(speaker, at);
  const offset = [Math.round(fx - sx + dir * W * 0.2), Math.round(fy - this.groundY(speaker, at) + H * 0.12)];
  this.push({ at: abs, action: "camera", follow: speaker, offset, axes: "xy", zoom: 1, lag: 0.6, blend: 1 });
}

/** Camera types that are a move by nature: never a locked-off shot, never turned into a hard cut. */
const MOVING = ["follow", "push-in", "pull-out", "reveal", "cross", "on", "crash", "whip", "shake"];

export interface Shot { type: string; who?: string | string[]; mark?: string; to?: string; duration?: number; amount?: number; cut?: boolean; lock?: boolean | number }

/**
 * A camera shot from a moment on. `cut: true` makes it a hard cut (no blend into it), `lock` a
 * locked-off shot (the framing measured once — at the cut, or `lock` seconds after it — and held
 * still while the cast acts inside it); with `Staging.camera.cut: "hard"` both are the default for
 * every shot that is not a move (`follow`, `push-in`, `pull-out`, `reveal`, `cross`, `on`, `crash`,
 * `whip`). `reaction` cuts to a locked close-up of `who` for `duration` (default 1.5 s) and cuts
 * back to the shot before it.
 */
export function camera(this: BlockScene, c: Shot, at: number) {
  if (c.type === "reaction") {
    const back = this.lastShot;
    const end = at + (c.duration ?? 1.5);
    this.camera({ type: "close", who: c.who, cut: true, lock: c.lock ?? true }, at);
    this.lastShot = back;
    // Back to the shot before it (framed again as it is then), with a cut.
    if (end < this.t1 - 0.05) this.camera({ ...(back ?? { type: "wide" }), duration: undefined, cut: true }, end);
    return;
  }
  const n = this.script.length;
  this.shoot(c, at);
  const moving = MOVING.includes(c.type);
  const cut = c.cut ?? (this.hardCuts && !moving), lock = c.lock ?? (this.hardCuts && !moving);
  for (const a of this.script.slice(n)) {
    if (a.action !== "camera") continue;
    if (cut) Object.assign(a, a.frame !== undefined || a.follow !== undefined ? { blend: 0 } : { duration: 0 });
    if (lock !== false && lock !== undefined && Array.isArray(a.frame)) Object.assign(a, { lock: lock === true ? 0 : lock, lag: 0 });
  }
  if (!["shake", "crash", "whip"].includes(c.type)) this.lastShot = c;
}

/** The camera rig of a shot type (see `camera`, which makes it a cut or a locked-off shot). */
export function shoot(this: BlockScene, c: Shot, at: number) {
  // What the camera may frame: the cast present, scenery and vehicles (actors), and props.
  const who = (c.who === undefined ? this.present : Array.isArray(c.who) ? c.who : [c.who]).filter((w) => this.present.includes(w) || this.actors.some((a) => a.id === w) || this.propStates.has(w));
  const abs = this.t(at);
  const W = this.kit.width ?? 1920, H = this.kit.height ?? 1080;
  // Nobody to frame (an insert of graphics, an empty set): the camera stays on the set — on the
  // beat's mark when it has one (as tight as the shot asks), else on the middle.
  if (!who.length && !["shake", "on", "reveal", "cross", "push-in", "pull-out"].includes(c.type)) {
    const zoom = c.mark ? ({ close: 2.2, crash: 2.2, whip: 1.8, "two-shot": 1.6, medium: 1.6 } as Record<string, number>)[c.type] ?? 1 : 1;
    const mk: Mark = c.mark ? this.mark(c.mark) : { x: W / 2 };
    // (Tight on a mark: looking a little above its ground line, where what stands there is.)
    const y = zoom > 1 ? (mk.y ?? this.setDef.ground.near) - (H / zoom) * 0.35 : H / 2;
    this.push({ at: abs, action: "camera", x: Math.round(mk.x), y: Math.round(y), zoom, ...(c.duration !== undefined ? { duration: r3(c.duration), ease: "sineInOut" } : {}) });
    return;
  }
  // (Faces are framed on cast and scenery; a prop has no face anchor.)
  const face = (ids: string[]) => (ids.some((id) => this.propStates.has(id)) ? {} : { on: "face" });
  switch (c.type) {
    case "follow":
      if (!this.present.includes(who[0])) {
        // Following an object (a ball, a car, a prop in flight): framed together with the cast, so
        // nobody is cut off.
        this.push({ at: abs, action: "camera", frame: [...new Set([...who, ...this.present])], padding: 200, minZoom: 1, maxZoom: 1.1, blend: 1 });
      } else {
        // The lead room is in front of them: the way they are going (a walk under way), else the
        // way they face.
        const going = this.walks.find((w) => w.actor === who[0] && w.t0 <= at + 1e-6 && w.t1 > at && Math.abs(w.x1 - w.x0) > 1);
        const right = going ? going.x1 > going.x0 : this.facing(who[0], at);
        this.push({ at: abs, action: "camera", follow: who[0], offset: [right ? 120 : -120, -40], lag: 0.6, axes: "x", blend: 0.8 });
      }
      break;
    // Close-ups frame the faces (they follow a character who sits, leans or moves).
    case "close":
      this.push({ at: abs, action: "camera", frame: who.slice(0, 1), ...face(who.slice(0, 1)), padding: 110, minZoom: 1.6, maxZoom: 2.8, blend: 0.8 });
      break;
    case "two-shot":
      // (Opening to the wide shot's scale when they stand apart: a two-shot never cuts one of the two.)
      this.push({ at: abs, action: "camera", frame: who.slice(0, 2), ...face(who.slice(0, 2)), padding: 150, minZoom: 1, maxZoom: 2.4, blend: 1 });
      break;
    // A crash zoom: snapped in on a face (the blend), with a jolt and focus lines; then it keeps the
    // face framed smoothly (the lag), not shaking with every bob of the head.
    case "crash":
      this.push({ at: abs, action: "camera", frame: who.slice(0, 1), ...face(who.slice(0, 1)), padding: 70, minZoom: 2.2, maxZoom: 3.4, blend: 0.15, lag: 0.3 });
      this.push({ at: abs, action: "shake", duration: 0.45, amount: 7, frequency: 22 });
      this.push({ at: abs, action: "fx", type: "focusLines", duration: 1.1 });
      this.sfx("crash", at);
      break;
    // A whip pan to someone: a fast swing with speed lines.
    case "whip":
      this.push({ at: abs, action: "camera", frame: who.slice(0, 1), ...face(who.slice(0, 1)), padding: 110, minZoom: 1.6, maxZoom: 2.8, blend: 0.22, lag: 0.3 });
      this.push({ at: abs, action: "fx", type: "speedLines", duration: 0.3 });
      this.sfx("whip", at);
      break;
    case "reveal": {
      // Pan towards a mark, but never so far that the cast leaves the frame.
      const zoom = 1.05;
      const half = (W / 2 - 170) / zoom;
      const xs = this.present.map((p) => this.xAt(p, at));
      let x = this.mark(c.mark ?? "center").x;
      if (xs.length) x = Math.min(Math.max(x, Math.max(...xs) - half), Math.min(...xs) + half);
      // (A little below the middle: the ground in the lower part of the picture.)
      this.push({ at: abs, action: "camera", x: Math.round(x), y: Math.round(H * 0.48), zoom, duration: 2.5, ease: "sineInOut" });
      break;
    }
    case "cross": {
      // Onto the mark they cross to, closing in as they go: the far ground sits above the middle
      // of the picture, so the camera looks a little below it.
      const x = this.mark(c.mark ?? "center").x;
      this.push({ at: abs, action: "camera", x, y: Math.round(H * 0.593), zoom: 1.25, duration: 3, ease: "sineInOut" });
      this.push({ at: r3(abs + 3), action: "camera", x, y: Math.round(H * 0.556), zoom: 1.6, duration: 6, ease: "sineInOut" });
      break;
    }
    case "medium": {
      // A medium shot: from the top of the tallest head to just below the knees (seated) or the
      // thighs (standing); the cast framed sideways.
      const cast = (who.length ? who : this.present).filter((w) => this.kit.cast[w]);
      let top = Infinity, bottom = -Infinity;
      for (const w of cast) {
        const rig = this.member(w)?.rig, s = this.scaleOf(w);
        const hipH = Math.abs(this.hipOf(w)[1]) * s, height = (rig?.height ?? 300) * s;
        const rest = this.restAt(w, at + 0.6);
        const hip = rest?.kind === "sit" && rest.hipY !== undefined ? rest.hipY : this.groundY(w, at) - hipH;
        top = Math.min(top, hip - (height - hipH));
        bottom = Math.max(bottom, hip + hipH * (rest?.kind === "sit" ? 0.55 : 0.45));
      }
      const pad = (bottom - top) * 0.08;
      this.push({ at: abs, action: "camera", frame: cast.length ? cast : who, padding: 140, minZoom: 1, maxZoom: 2.4, blend: 1.2, ...(Number.isFinite(top) ? { band: [Math.round(top - pad), Math.round(bottom + pad)] } : {}) });
      break;
    }
    // Onto an album, a photo of it or its cover (by id): framed with a margin, a slow glide there.
    case "on": {
      const id = Array.isArray(c.who) ? c.who[0] : c.who;
      const spot = id ? this.photoSpots.get(id) : undefined;
      if (!spot) {
        this.issue("error", `camera on "${id}": no album, photo or cover with that id${closest(String(id), [...this.photoSpots.keys()])}`);
        break;
      }
      const zoom = Math.min(W / (spot.w * 1.25), H / (spot.h * 1.25));
      this.push({ at: abs, action: "camera", x: Math.round(spot.x), y: Math.round(spot.y), zoom: r3(zoom), duration: r3(c.duration ?? 1.2), ease: "sineInOut" });
      break;
    }
    // A slow move in (from where the camera is to a tighter shot of `who`) or out (from a close-up
    // to a wide shot): the framing blends over `duration` (or `until`).
    case "push-in":
    case "pull-out": {
      const dur = c.duration ?? 4;
      const to = c.to ?? (c.type === "push-in" ? "medium" : "wide");
      if (c.type === "pull-out") this.shoot({ type: c.to === "wide" || !c.to ? "close" : "medium", who: c.who, mark: c.mark }, at);
      const n = this.script.length;
      this.shoot({ type: to, who: c.type === "pull-out" && to === "wide" ? undefined : c.who, mark: c.mark, duration: dur }, c.type === "pull-out" ? at + 0.05 : at);
      // (A framing blends over the move; a fixed camera on a mark glides there over `duration`.)
      for (const a of this.script.slice(n)) if (a.action === "camera" && (a.frame !== undefined || a.follow !== undefined)) Object.assign(a, { blend: r3(dur), lag: r3(dur * 0.35) });
      break;
    }
    // A jolt (an impact, a scream).
    case "shake":
      this.push({ at: abs, action: "shake", duration: r3(c.duration ?? 0.4), amount: c.amount ?? 8, frequency: 20 });
      break;
    case "group":
    case "wide":
    default:
      this.push({ at: abs, action: "camera", frame: who.length ? who : this.present, padding: c.type === "wide" ? 260 : 220, minZoom: 1, maxZoom: 1.15, blend: 1.2, ...this.band(who.length ? who : this.present, at) });
  }
}

/**
 * Vertical extent of a group shot: from the tallest head to the ground. Framing follows the cast
 * sideways only, so a jump or a flight never moves the whole set up and down.
 */
export function band(this: BlockScene, who: string[], at: number): { band?: [number, number] } {
  const cast = who.filter((w) => this.kit.cast[w]);
  if (!cast.length || cast.some((w) => this.crossed.has(w))) return {};
  const ground = this.setDef.ground.near;
  const top = Math.min(...cast.map((w) => ground - (this.member(w)?.rig.height ?? 300) * this.scaleOf(w)));
  return { band: [Math.round(top), ground + 30] };
}
