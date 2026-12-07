/**
 * Dialogue: turning heads and bodies towards the one spoken to, who speaks, talking clips.
 */
import type { Line } from "../types";
import type { BlockScene } from "./scene";
import { norm, speakerId, r3 } from "./shared";
import { lineCues } from "./timeline";

export function canTurn(this: BlockScene, actor: string, abs: number) {
  if (this.viewAt(actor, abs) !== "profile") return false;
  if (this.rides.some((r) => r.rider === actor && r.t0 - 0.3 <= abs && r.t1 + 0.3 > abs) || this.restAt(actor, abs)) return false;
  if (this.holds.some((h) => h.actor === actor && h.t0 <= abs + 0.3 && h.t1 > abs - 0.3)) return false;
  if (this.walks.some((w) => w.actor === actor && w.t0 - 0.3 <= abs && w.t1 + 0.2 > abs)) return false;
  if (this.faces.some((f) => f.actor === actor && Math.abs(f.t - abs) < 1.2)) return false;
  return true;
}

/**
 * A 2.5D rig turns its head (not its body) towards someone: the head's drawn angle nearest to
 * looking their way, at most 75° from the body's (mirrored drawings look the other way); the eyes
 * follow them.
 */
export function turnHead(this: BlockScene, actor: string, target: string, abs: number) {
  if (!this.hasControl(actor, "head")) return;
  const views = (this.kit.characters[this.characterOf(actor)] as { rig3d?: { views: Record<string, number> } }).rig3d!.views;
  const body = views[this.viewAt(actor, abs)] ?? 36;
  const dx = (this.xAt(target, abs) - this.xAt(actor, abs)) * (this.facing(actor, abs) ? 1 : -1);
  const want = Math.max(body - 75, Math.min(body + 75, dx >= 0 ? 60 : -60));
  const options = [...Object.entries(views), ...Object.entries(views).filter(([, y]) => y > 0 && y < 180).map(([k, y]) => [`~${k}`, -y] as [string, number])];
  const best = options.sort((a, b) => Math.abs(a[1] - want) - Math.abs(b[1] - want))[0][0];
  this.push({ at: this.t(abs), actor, action: "pose", control: "head", value: best, duration: 0 });
  this.push({ at: this.t(abs), actor, action: "lookAt", target });
}

export function turnTowards(this: BlockScene, actor: string, x: number, abs: number) {
  if (!this.canTurn(actor, abs)) return;
  const dx = x - this.xAt(actor, abs);
  if (Math.abs(dx) < 20) return;
  this.push({ at: this.t(abs), actor, action: "face", direction: dx > 0 ? "right" : "left" });
}

/** Walking at a moment (or about to: a walk starting within `pad` seconds). */
export function walkingAt(this: BlockScene, actor: string, t: number, pad = 0) {
  return this.walks.some((w) => w.actor === actor && w.t0 - pad <= t && w.t1 > t);
}

export function speakerOf(this: BlockScene, l: Line): string[] {
  if (l.song || norm(l.speaker) === "song") return [...this.present];
  const id = speakerId(this.kit, l.speaker);
  return id && this.present.includes(id) ? [id] : [];
}

export function addressed(this: BlockScene, l: Line, speaker: string): string | undefined {
  const text = ` ${norm(l.text)} `;
  return this.present.find((id) => {
    if (id === speaker) return false;
    const c = this.kit.cast[id];
    return [c.name, ...(c.aliases ?? [])].some((n) => text.includes(` ${norm(n)} `));
  });
}

export function dialogue(this: BlockScene, noTurn: Set<number>) {
  for (const l of this.time.lines.filter((l) => l.s >= this.t0 && l.s < this.t1)) {
    const speakers = this.speakerOf(l);
    const at = this.t(l.s);
    // The line's voice: the (first) speaker's speech, or a plain sound when nobody here says it.
    if (l.audio && !speakers.length) this.push({ at, action: "sound", audio: l.audio, ...(l.volume !== undefined ? { volume: l.volume } : {}) });
    for (const id of speakers) {
      this.push({ at, actor: id, action: "say", cues: lineCues(l), ...(l.audio && id === speakers[0] ? { audio: l.audio, ...(l.volume !== undefined ? { volume: l.volume } : {}) } : {}) });
      const busy = this.busy.some((b) => b.actor === id && b.t0 <= l.s + 0.2 && b.t1 > l.s + 0.2);
      const clip = l.song || norm(l.speaker) === "song" ? "sing" : "talk";
      // Seated on a 2.5D rig the arms rest where the sit put them (a clip cannot move them): talking
      // hands come up from the lap in 3D, in beats along the line.
      // On a 2.5D rig the arms are posed in 3D (a clip's angles would add to them): talking hands
      // come up in 3D too, never the hand holding something.
      if (!busy && this.is3d(id) && this.point3d(id, "chest")) this.talkSeated(id, l.s, l.e);
      else if (!busy && this.hasClip(id, clip)) this.push({ at: this.t(l.s - 0.15), actor: id, action: "play", clip, duration: r3(l.e - l.s + 0.2), fadeIn: 0.3, fadeOut: 0.4, weight: 0.7 });
    }
    if (speakers.length !== 1 || l.song || norm(l.speaker) === "song") continue;
    const sp = speakers[0];
    const turn = !noTurn.has(l.i);
    const named = this.addressed(l, sp);
    const others = this.present.filter((x) => x !== sp).sort((a, b) => Math.abs(this.xAt(a, l.s) - this.xAt(sp, l.s)) - Math.abs(this.xAt(b, l.s) - this.xAt(sp, l.s)));
    if (named) others.unshift(named);
    // Someone walking looks where they go (a `look` beat can still say otherwise).
    const walking = this.walkingAt(sp, l.s, 0.3);
    if (!walking && others[0] && this.viewAt(sp, l.s) === "profile" && (!this.is3d(sp) || this.canTurn(sp, l.s - 0.3))) {
      this.push({ at: this.t(l.s - 0.2), actor: sp, action: "lookAt", target: others[0] });
      if (turn) this.turnTowards(sp, this.xAt(others[0], l.s), l.s - 0.3);
    } else if (!walking && others[0] && named && this.is3d(sp)) this.turnHead(sp, others[0], l.s - 0.2);
    for (const id of this.present) {
      if (id === sp || this.walkingAt(id, l.s, 0.3)) continue;
      // A 2.5D rig that cannot turn (sitting, facing the camera) turns its head to the speaker.
      if (this.is3d(id) && !(this.viewAt(id, l.s) === "profile" && this.canTurn(id, l.s - 0.25))) {
        this.turnHead(id, sp, l.s - 0.1);
        continue;
      }
      if (this.viewAt(id, l.s) !== "profile") continue;
      this.push({ at: this.t(l.s - 0.1), actor: id, action: "lookAt", target: sp });
      if (turn) this.turnTowards(id, this.xAt(sp, l.s), l.s - 0.25);
    }
  }
}
