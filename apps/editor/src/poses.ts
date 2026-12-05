import type { Rig, ToonDoc, Value } from "@anime-studio/core";
import { allChannels, clipValue, setKeySeamless } from "./doc";

/**
 * Poses: the values of a clip's channels at one instant, to copy, paste and keep in a library.
 * A pose holds channel → value (bone rotations, IK targets, controls…), the same channels and
 * values clip tracks use, so applying one is setting keys at the playhead.
 */
export interface Pose {
  name: string;
  /** The character it was taken from (informational: a pose applies to any rig with the channels). */
  character?: string;
  channels: Record<string, Value>;
}

/**
 * The pose of a clip at time `t`: every track's value there. With `bones`, only the channels of
 * those bones (copying an arm, not the whole body).
 */
export function capturePose(doc: ToonDoc, clip: string, t: number, bones?: string[]): Record<string, Value> {
  const def = doc.clips?.[clip];
  if (!def) return {};
  const keep = bones?.length ? (ch: string) => bones.some((b) => ch.startsWith(`bones.${b}.`)) : () => true;
  const out: Record<string, Value> = {};
  for (const ch of Object.keys(def.tracks).sort()) {
    if (!keep(ch)) continue;
    const v = clipValue(doc, clip, ch, t);
    if (v !== undefined && v !== null) out[ch] = v;
  }
  return out;
}

/**
 * Sets a key for every channel of the pose at time `t` (seam-aware on looping clips). Channels the
 * rig does not have are skipped and returned, so a pose from another character applies as far as
 * it can.
 */
export function applyPose(doc: ToonDoc, rig: Rig | null, clip: string, t: number, channels: Record<string, Value>): { doc: ToonDoc; skipped: string[] } {
  if (!doc.clips?.[clip]) return { doc, skipped: Object.keys(channels) };
  const valid = rig ? new Set(allChannels(rig)) : undefined;
  let out = doc;
  const skipped: string[] = [];
  for (const [ch, v] of Object.entries(channels)) {
    if (valid && !valid.has(ch)) {
      skipped.push(ch);
      continue;
    }
    out = setKeySeamless(out, clip, ch, t, v);
  }
  return { doc: out, skipped };
}

/** The descendants of a bone, itself included (for "copy this limb"). */
export function boneSubtree(doc: ToonDoc, bone: string): string[] {
  const out = [bone];
  for (const b of doc.skeleton) if (b.parent && out.includes(b.parent)) out.push(b.id);
  return out;
}

const STORAGE_KEY = "animestudio.editor.poses.v1";

export function loadPoseLibrary(): Pose[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(v) ? (v as Pose[]).filter((p) => p && typeof p.name === "string" && p.channels && typeof p.channels === "object") : [];
  } catch {
    return [];
  }
}

export function savePoseLibrary(poses: Pose[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(poses));
  } catch {
    // Storage may be unavailable; the library then lives for this session only.
  }
}

/** Parses an exported pose library (a JSON array of poses, or one pose); throws on anything else. */
export function parsePoseLibrary(text: string): Pose[] {
  const v = JSON.parse(text) as unknown;
  const list = Array.isArray(v) ? v : [v];
  for (const p of list) {
    if (!p || typeof (p as Pose).name !== "string" || typeof (p as Pose).channels !== "object" || (p as Pose).channels === null) {
      throw new Error("not a pose library: expected [{ name, channels: { <channel>: value } }]");
    }
  }
  return list as Pose[];
}
