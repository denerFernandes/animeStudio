/**
 * The director's vocabulary: actions, camera moves, moods, front gestures, wardrobe and name matching.
 */
import { norm } from "./shared";

/** "unknown x" messages name the closest valid id. */
/** Controls with their own actions, never worn. */
export const NOT_WORN = ["view", "emotion"];
/**
 * Wardrobe controls of a rig (outfits, accessories): the pose controls listed in `meta.wardrobe`,
 * or, without that list, every pose control except `view` and `emotion`.
 */
export function wardrobeOf(doc: unknown): Record<string, string[]> {
  const d = doc as { meta?: { wardrobe?: string[] }; controls?: Record<string, { type: string; poses?: Record<string, unknown> }> } | undefined;
  const pose = Object.entries(d?.controls ?? {}).filter(([id, c]) => c.type === "pose" && !NOT_WORN.includes(id));
  const listed = d?.meta?.wardrobe;
  return Object.fromEntries(pose.filter(([id]) => !listed || listed.includes(id)).map(([id, c]) => [id, Object.keys(c.poses ?? {})]));
}

export function closest(word: string, options: string[]): string {
  const d = (a: string, b: string) => {
    const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) m[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return m[a.length][b.length];
  };
  const best = [...options].sort((a, b) => d(norm(word), norm(a)) - d(norm(word), norm(b)))[0];
  return best ? ` (did you mean "${best}"? valid: ${options.join(", ")})` : "";
}

/** Lighting presets for `light { mood }`: grade colour/opacity and the sun's height. */
export const MOODS: Record<string, { grade: string; opacity: number; ambient?: { color: string; opacity: number } }> = {
  morning: { grade: "#fff0b8", opacity: 0.1 },
  day: { grade: "#ffcf8a", opacity: 0.08 },
  afternoon: { grade: "#ff9d5c", opacity: 0.22 },
  evening: { grade: "#ff6f6f", opacity: 0.3, ambient: { color: "#4a3a8a", opacity: 0.25 } },
  night: { grade: "#3a4aa0", opacity: 0.35, ambient: { color: "#1c1f4a", opacity: 0.55 } },
};

/** Every beat action (`do`). */
export const ACTIONS = ["walk", "run", "enter", "exit", "face", "look", "emotion", "wear", "gesture", "fx", "view", "hold", "release", "cross", "pick", "drop", "throw", "roll", "dribble", "vehicle", "fixture", "camera", "light", "mount", "dismount", "ride", "fall", "sit", "lie", "sleep", "quiet", "getUp", "fly", "hands", "hit", "sound", "give", "highFive", "hug", "carry", "hide", "peek", "use", "take", "putBack", "snap", "dropOn", "cradle", "press", "freeze"];
/** Camera shot types. */
/** Camera types. */
export const CAMERAS = ["wide", "group", "medium", "two-shot", "close", "crash", "whip", "follow", "reveal", "reaction"];
/**
 * Gestures that read from the front as hand positions, not arm swings: where the near hand goes,
 * relative to the face centre (in face heights: +x towards the near side, +y down).
 */
export const FRONT_GESTURES: Record<string, { hand: [number, number]; both?: boolean; hold: number }> = {
  facepalm: { hand: [0.1, -0.45], hold: 1.4 },
  despair: { hand: [0.55, 0.35], hold: 1.4 },
  think: { hand: [0.25, 0.8], hold: 1.8 },
  cover: { hand: [0, 0.55], hold: 1.2 },
  excited: { hand: [0.55, 1.3], both: true, hold: 1.4 },
  shout: { hand: [0.5, 0.5], both: true, hold: 1.2 },
};
