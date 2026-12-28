/**
 * Shared types, constants and small helpers of the director modules.
 */
import type { Kit } from "../types";

export type Action = Record<string, unknown> & { at: number; action: string };
export type Key = [number, number | string | [number, number], string?];

export const r3 = (n: number) => Math.round(n * 1000) / 1000;
export const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .trim();

/** A number in [0, 1) from a string (FNV-1a): the same in every render. */
export function hash01(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0) / 4294967296;
}

/**
 * The cast member a line's `speaker` names — by id, by name or by one of their aliases (case and
 * accents ignored) — or undefined (a narrator, "sfx", "song", an unknown name). The one resolver for
 * staging and checks, so both see the same speaker.
 */
export function speakerId(kit: Kit, speaker: string | undefined): string | undefined {
  if (!speaker) return undefined;
  const s = norm(speaker);
  if (!s) return undefined;
  return Object.entries(kit.cast).find(([id, c]) => norm(id) === s || norm(c.name) === s || (c.aliases ?? []).some((a) => norm(a) === s))?.[0];
}

/** Lead time: a block (and its camera) starts this much before its first line. */
export const LEAD = 0.25;
/** A crossfade between blocks (s): the shot faded into begins this early in its scene. */
export const CROSSFADE = 0.6;
export const SLOT = 230;
/** A limb's angle channels (they turn the short way round; free moves of them may settle). */
export const LIMB = /^bones\.(arm|leg|hand|foot)\w*\.(rotation|turn|spread)$/;

/** Per staged scene: pairs close together on purpose, who sits when and who goes through a door when (scene time), for the checks. */
export const STAGED = new WeakMap<object, { pairs: { a: string; b: string; t0: number; t1: number }[]; seated: { actor: string; t0: number; t1: number }[]; doors: { actor: string; t: number }[] }>();

/** How a rig sits facing the camera (`meta.sitFront`): see DIRECTOR.md, `sit`. */
export interface SitFront {
  /** Share of the thigh that shows (rigs without a seated drawing). */
  thigh?: number;
  spread?: number;
  hands?: "knees";
  /** Drawn knees (setup space): the shins hang from them. */
  knees?: { F: [number, number]; B: [number, number] };
  /** The same seated in three-quarter (the half view). */
  half?: { knees?: { F: [number, number]; B: [number, number] } };
  /** How far the body sinks into the cushion (setup px). */
  sink?: number;
}

export interface Walk { actor: string; t0: number; t1: number; x0: number; x1: number }
export interface PropState { id: string; radius: number; x: Key[]; y: Key[]; scale: Key[]; rotation: Key[]; heldBy: { actor: string; t0: number; t1: number; /** On their head, not in a hand. */ onHead?: boolean }[]; /** Rolls that ended on the far ground, or came back from it: from when it is drawn there (episode time). */ depths: { at: number; far: boolean }[] }

/** Camera beats that are a moment, not a shot: the conversation framing comes back `MOMENTARY_HOLD` s after them (unless timed). */
export const MOMENTARY_CAMERA = ["crash", "whip", "shake"];
export const MOMENTARY_HOLD = 2.5;
/** The widest the conversation camera opens to fit everyone: 0.8 of the wide shot (zoom 1); beyond it, it frames the speaker. */
export const CONVERSATION_MIN_ZOOM = 0.8;
