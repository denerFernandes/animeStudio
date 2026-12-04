import {
  type MouthCue,
  type Rig3dValues,
  type SceneDoc,
  type SequenceDoc,
  actorPlacement,
  actorPose,
  cameraAt,
  evaluateScene,
  nodeToString,
  prefixFrame,
  renderCharacter,
  type RenderNode,
  viewMatrix,
  anchorPosition,
  apply,
  multiply as multiplyMat,
  propPlacement,
  compileScene,
  screenPoint,
  cuesFromText,
  mergeCues,
  reach3d,
  rig3dPoint,
  rig3dPose,
  validateScene,
  validateSequence, layoutShots,
  type Rig,
  compileRig,
  lyingPose } from "@anime-studio/core";
import { svgBounds } from "@anime-studio/kit";
import { type Album, type AlbumSide, luminance, photoMarkup, pictureMarkup, sideMarkup } from "./album";
import type { Animation, Beat, Block, CastEntry, CastMember, Graphic, Directed, Issue, Kit, Line, Mark, Overlay, Place, SetDef, Staging, When } from "./types";

type Action = Record<string, unknown> & { at: number; action: string };
type Key = [number, number | string | [number, number], string?];

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .trim();

/** A number in [0, 1) from a string (FNV-1a): the same in every render. */
function hash01(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0) / 4294967296;
}

/**
 * IK moves along arcs (`animation.arcs`): every pair of `set`s moving one chain's target on both
 * axes (`ik.<id>.x` and `.y`, same actor, moment and duration, eased) gets a key halfway, pushed
 * across the chord by `arcs × 0.3 × |chord|` away from the chain's root (unknown, or on the chord's
 * line: upwards; a vertical chord there: forwards), as the scene's reach blends do. The two halves
 * keep the move's sineInOut along the chord and meet at the midpoint at its speed (cubic-bezier
 * eases per axis), so the hand flows through it. `joints` gives the chain's root and rest tip
 * (character space). A pair taking over a move still under way, or taken over itself, is left straight.
 */
export function arcIk<A extends Record<string, unknown> & { at: number; action: string }>(script: A[], arcs: number, joints: (actor: string, chain: string) => { rest?: [number, number]; root?: [number, number] } | undefined): A[] {
  if (!(arcs > 0)) return script;
  const IK = /^ik\.(.+)\.(x|y)$/;
  const sets = script.filter((a) => a.action === "set" && typeof a.channel === "string" && IK.test(a.channel));
  const out = [...script];
  for (const x of sets) {
    const [, chain, axis] = IK.exec(x.channel as string)!;
    if (axis !== "x") continue;
    const dur = (x.duration as number | undefined) ?? 0;
    if (!(dur > 0) || x.ease === "linear" || x.ease === "step") continue;
    const y = sets.find((s) => s.actor === x.actor && s.channel === `ik.${chain}.y` && Math.abs(s.at - x.at) < 1e-6 && Math.abs(((s.duration as number | undefined) ?? 0) - dur) < 1e-6 && s.ease === x.ease);
    if (!y || typeof x.value !== "number" || typeof y.value !== "number") continue;
    // Where the target was: the last set of each axis, ended by then (else it is taken over mid-move).
    const before = (ch: string) => sets.filter((s) => s.actor === x.actor && s.channel === ch && s.at < x.at - 1e-6).sort((p, q) => p.at - q.at).pop();
    const px = before(x.channel as string), py = before(y.channel as string);
    if ([px, py].some((p) => p && p.at + ((p.duration as number | undefined) ?? 0) > x.at + 1e-6)) continue;
    // (Nor one taken over before it arrives: its second half would never play.)
    if (sets.some((s) => s.actor === x.actor && (s.channel === x.channel || s.channel === y.channel) && s.at > x.at + 1e-6 && s.at < x.at + dur - 1e-6)) continue;
    const p0: [number, number] = [Number(px?.value ?? 0) || 0, Number(py?.value ?? 0) || 0];
    const p1: [number, number] = [x.value, y.value];
    const cx = p1[0] - p0[0], cy = p1[1] - p0[1], len = Math.hypot(cx, cy);
    if (len < 1) continue;
    // Across the chord, away from the root (the target offsets are from the rest tip).
    const j = joints(x.actor as string, chain);
    let nx = -cy / len, ny = cx / len;
    const rest = j?.rest ?? [0, 0];
    const side = j?.root ? (j.root[0] - (rest[0] + p0[0])) * nx + (j.root[1] - (rest[1] + p0[1])) * ny : 0;
    if (side > 1e-6 * len || (Math.abs(side) <= 1e-6 * len && (ny > 1e-9 || (Math.abs(ny) <= 1e-9 && nx < 0)))) [nx, ny] = [-nx, -ny];
    const h = arcs * 0.3 * len;
    const mid = [p0[0] + cx / 2 + nx * h, p0[1] + cy / 2 + ny * h].map((v, i) => {
      // (An axis that moves must not land exactly where it started a half: its ease is relative to that change.)
      const c = i ? cy : cx, v1 = r3(v);
      return c !== 0 && (Math.abs(v1 - p0[i]) < 0.01 || Math.abs(p1[i] - v1) < 0.01) ? r3(v1 + 0.01 * Math.sign(c)) : v1;
    });
    // Per axis: into the midpoint from rest at the chord's speed there (π/4 of the axis' chord per
    // half), out of it the same way: cubic-bezier eases with those end slopes (x1 = ⅓, x2 = ⅔: the
    // ease is the cubic itself).
    const half = r3(dur / 2);
    const ease = (from: number, to: number, c: number, end: boolean): string | number[] => {
      const d = to - from;
      if (Math.abs(d) < 1e-6) return "sineInOut";
      const m = (c * Math.PI) / 4 / d;
      return end ? [1 / 3, 0, 2 / 3, r3(1 - m / 3)] : [1 / 3, r3(m / 3), 2 / 3, 1];
    };
    for (const [a, i] of [[x, 0], [y, 1]] as const) {
      const c = i ? cy : cx;
      const into = { ...a, value: mid[i], duration: half, ease: ease(p0[i], mid[i], c, true) } as A;
      const outOf = { ...a, at: r3(a.at + half), value: a.value, duration: r3(dur - half), ease: ease(mid[i], p1[i], c, false) } as A;
      out.splice(out.indexOf(a), 1, into, outOf);
    }
  }
  return out;
}

/** "unknown x" messages name the closest valid id. */
/** Controls with their own actions, never worn. */
const NOT_WORN = ["view", "emotion"];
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

/**
 * The cast member a line's `speaker` names — by id, by name or by one of their aliases (case and
 * accents ignored) — or undefined (a narrator, "sfx", "song", an unknown name). The one resolver for
 * staging and checks, so both see the same speaker.
 */
function speakerId(kit: Kit, speaker: string | undefined): string | undefined {
  if (!speaker) return undefined;
  const s = norm(speaker);
  if (!s) return undefined;
  return Object.entries(kit.cast).find(([id, c]) => norm(id) === s || norm(c.name) === s || (c.aliases ?? []).some((a) => norm(a) === s))?.[0];
}

/** Lighting presets for `light { mood }`: grade colour/opacity and the sun's height. */
export const MOODS: Record<string, { grade: string; opacity: number; ambient?: { color: string; opacity: number } }> = {
  morning: { grade: "#fff0b8", opacity: 0.1 },
  day: { grade: "#ffcf8a", opacity: 0.08 },
  afternoon: { grade: "#ff9d5c", opacity: 0.22 },
  evening: { grade: "#ff6f6f", opacity: 0.3, ambient: { color: "#4a3a8a", opacity: 0.25 } },
  night: { grade: "#3a4aa0", opacity: 0.35, ambient: { color: "#1c1f4a", opacity: 0.55 } },
};

/** Lead time: a block (and its camera) starts this much before its first line. */
const LEAD = 0.25;
/** A crossfade between blocks (s): the shot faded into begins this early in its scene. */
const CROSSFADE = 0.6;
const SLOT = 230;
/** A limb's angle channels (they turn the short way round; free moves of them may settle). */
const LIMB = /^bones\.(arm|leg|hand|foot)\w*\.(rotation|turn|spread)$/;

// ------------------------------------------------------------------ timing

/** Per staged scene: pairs close together on purpose and who sits when (scene time), for the picture checks. */
const STAGED = new WeakMap<object, { pairs: { a: string; b: string; t0: number; t1: number }[]; seated: { actor: string; t0: number; t1: number }[] }>();

export class Timeline {
  constructor(readonly lines: Line[]) {}
  start(i: number): number {
    return this.lines[i]?.s ?? this.end;
  }
  get end(): number {
    const last = this.lines[this.lines.length - 1];
    return last ? last.e + 0.6 : 0;
  }
  /**
   * Episode time of a `When`. An unknown line throws; a word the line does not have (or a line
   * without word timings) falls back to the line's start (or end) and is reported to `miss`.
   */
  at(w: When, miss?: (message: string) => void): number {
    const l = this.lines[w.line];
    if (!l) throw new Error(`line ${w.line} does not exist (${this.lines.length} lines)`);
    let t = w.end ? l.e : l.s;
    if (w.word) {
      const target = norm(w.word);
      const word = l.words?.find((x) => norm(x.w) === target) ?? l.words?.find((x) => norm(x.w).startsWith(target));
      if (word) t = w.end ? word.e : word.s;
      else miss?.(l.words?.length ? `line ${w.line} has no word "${w.word}"${closest(w.word, l.words.map((x) => x.w))}: timed on the line's ${w.end ? "end" : "start"} instead` : `line ${w.line} has no word timings for "${w.word}": timed on the line's ${w.end ? "end" : "start"} instead`);
    }
    return t + (w.offset ?? 0);
  }
  blockStart(b: Block) {
    // (A block faded into needs the crossfade's length before its first line: the shot begins that
    // early in the scene, so the fade ends on the beat.)
    const lead = b.transition === "crossfade" ? Math.max(LEAD, CROSSFADE) : LEAD;
    return b.from <= 0 ? 0 : Math.max(0, this.start(b.from) - lead);
  }
  blockEnd(b: Block) {
    return b.to >= this.lines.length ? this.end : this.start(b.to) - LEAD;
  }
}

/** Volume of a music envelope at a time (linear between its keys). */
export function volumeAt(keys: [number, number][], t: number): number {
  if (!keys.length) return 1;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (t <= t1) {
      const [t0, v0] = keys[i - 1];
      return t1 > t0 ? v0 + ((v1 - v0) * (t - t0)) / (t1 - t0) : v1;
    }
  }
  return keys[keys.length - 1][1];
}

/** Mouth cues of a line from its word timings (relative to the line start). */
export function lineCues(l: Line): MouthCue[] {
  if (!l.words?.length) return cuesFromText(l.text, { duration: l.e - l.s });
  const cues: MouthCue[] = [];
  const last = l.words.length - 1;
  for (const [i, w] of l.words.entries()) {
    // Aligners often end the last word early (a drawn-out last word): keep the mouth moving until
    // the voice ends — `voiceEnd` when known, else the line end minus its usual trailing silence.
    const voiceEnd = l.voiceEnd ?? l.e - 0.22;
    const end = i === last ? Math.max(w.e, voiceEnd) : w.e;
    for (const c of cuesFromText(w.w, { start: Math.max(0, w.s - l.s), duration: Math.max(0.08, end - w.s) })) if (c.value !== "X" || c.end - c.start > 0.06) cues.push(c);
  }
  cues.sort((a, b) => a.start - b.start);
  const out: MouthCue[] = [];
  let t = 0;
  for (const c of cues) {
    if (c.start > t + 0.02) out.push({ start: r3(t), end: r3(c.start), value: "X" });
    out.push({ start: r3(Math.max(c.start, t)), end: r3(c.end), value: c.value });
    t = Math.max(t, c.end);
  }
  out.push({ start: r3(t), end: r3(t + 0.1), value: "X" });
  return mergeCues(out.filter((c) => c.end > c.start));
}

/** Every beat action (`do`). */
export const ACTIONS = ["walk", "run", "enter", "exit", "face", "look", "emotion", "wear", "gesture", "fx", "view", "hold", "release", "cross", "pick", "drop", "throw", "roll", "dribble", "vehicle", "fixture", "camera", "light", "mount", "dismount", "ride", "fall", "sit", "lie", "sleep", "getUp", "fly", "hands", "hit", "sound", "give", "highFive", "hug", "carry", "hide", "peek", "use", "take", "putBack", "snap", "dropOn", "cradle", "press"];
/** Camera shot types. */
/** Camera types. */
export const CAMERAS = ["wide", "group", "medium", "two-shot", "close", "crash", "whip", "follow", "reveal"];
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

// ------------------------------------------------------------------ one block = one continuous scene

/** How a rig sits facing the camera (`meta.sitFront`): see DIRECTOR.md, `sit`. */
interface SitFront {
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

interface Walk { actor: string; t0: number; t1: number; x0: number; x1: number }
interface PropState { id: string; radius: number; x: Key[]; y: Key[]; scale: Key[]; rotation: Key[]; heldBy: { actor: string; t0: number; t1: number }[] }

/** Camera beats that are a moment, not a shot: the conversation framing comes back `MOMENTARY_HOLD` s after them (unless timed). */
const MOMENTARY_CAMERA = ["crash", "whip", "shake"];
const MOMENTARY_HOLD = 2.5;
/** The widest the conversation camera opens to fit everyone: 0.8 of the wide shot (zoom 1); beyond it, it frames the speaker. */
const CONVERSATION_MIN_ZOOM = 0.8;

class BlockScene {
  readonly actors: Record<string, unknown>[] = [];
  readonly props: Record<string, unknown>[] = [];
  readonly script: Action[] = [];
  readonly tracks: Record<string, Key[]> = {};
  private walks: Walk[] = [];
  private x0: Record<string, number> = {};
  private facing0: Record<string, boolean> = {};
  private propKinds = new Map<string, string>();
  /** The drawings back to the old view after a turn around (dropped if a new view follows). */
  private turnBack = new Set<Action>();
  private busy: { actor: string; t0: number; t1: number }[] = [];
  private views: { actor: string; t: number; view: string }[] = [];
  private holds: { actor: string; t0: number; t1: number }[] = [];
  /** 2.5D rigs: the pose set in 3D (sitting), what the arms rest at, props hung on the body. */
  private pose3d = new Map<string, Rig3dValues>();
  private restArms = new Map<string, Rig3dValues>();
  private hung = new Map<string, { actor: string; fit: Record<string, string | number> }>();
  private lastHang = new Map<string, Record<string, string | number>>();
  /** Limb angles set per actor and channel — [when it is reached, value, when it starts]: the next one goes the short way. */
  private angles = new Map<string, [number, number, number][]>();
  /** When an arm is moved by a beat (automatic gestures keep out of the way). */
  private armBusy: { actor: string; side: string; t0: number; t1: number }[] = [];
  /** Which hand holds a prop ("F" near / "B" far): it keeps holding when the holder turns round. */
  private handOf = new Map<string, "F" | "B">();
  /** The hand holding each prop over time (a turn round swaps it), so a later grab finds the right one. */
  private handLog = new Map<string, [number, "F" | "B"][]>();
  /** Grabs back into the holding hand at a later moment: their anchor is settled when the block is built. */
  private regrabs: { action: Action; prop: string; t: number }[] = [];
  /** Hand-in-hand clips (and their busy windows) that last until the hands let go. */
  private holdClips: { actor: string; t0: number; clip: Action; busy: { actor: string; t0: number; t1: number } }[] = [];
  /** `enter` beats staged as the cast entry's entrance (the first per actor), per actor. */
  private placedEnters = new Map<Beat, Set<string>>();
  /** What a held prop is doing: fitted to the body (its fit, the hand's 3D target) until a moment. */
  private inUse = new Map<string, { actor: string; fit?: Record<string, unknown>[]; target?: [number, number, number]; until: number }>();
  /** Who holds whose hand (a on the left), so a new hold extends the chain instead of breaking it. */
  private handPairs: { a: string; b: string; t0: number; t1: number }[] = [];
  private faces: { actor: string; t: number }[] = [];
  /** When each actor started crossing to the far ground (smaller from then on). */
  private crossed = new Map<string, number>();
  /** Front-view gestures waiting for the posed face positions (resolved at the end of the build). */
  private pendingGestures: { actor: string; clip: string; at: number; until: number }[] = [];
  /** IK reach targets set by the staging, per actor and chain (to come back to after a gesture). */
  private reachLog: { actor: string; chain: string; t: number; target: unknown }[] = [];
  /** Riding: who is on which vehicle, and when. */
  private rides: { rider: string; vehicle: string; t0: number; t1: number }[] = [];
  /** Block vehicles (id → kind, scale) and the ones lying on their side. */
  private vehicleOf = new Map<string, { kind: string; scale: number }>();
  private fallen = new Set<string>();
  /** Block furniture (id → kind, scale). */
  private furnitureOf = new Map<string, { kind: string; scale: number; y: number; cover?: string }>();
  /** Sitting / lying (on furniture or the ground) and lying after a fall, until they get up. */
  private rests: { actor: string; kind: "sit" | "lie" | "fallen"; on: string | null; t0: number; t1: number; y?: number; front?: boolean; tuck?: boolean; sleep?: boolean; hipY?: number; clip?: Action }[] = [];
  /** Compiled rigs of the kit's characters (the lying geometry of `lyingPose`), by character. */
  private rigs = new Map<string, Rig>();
  private propStates = new Map<string, PropState>();
  /** Walks of the cast, leaning into the move once the block is staged (`animation.anticipation`). */
  private leans: { walk: Walk; run: boolean }[] = [];
  /** Limb keys of `arm3d`'s arcs (their in-betweens are timed already: no settle is added), and whether one is being set. */
  private arcKeys = new Set<Action>();
  private inArc = false;
  private cam: Record<string, unknown>;
  readonly present: string[] = [];
  readonly t0: number;
  readonly t1: number;
  readonly setDef: SetDef;

  constructor(
    readonly block: Block,
    readonly kit: Kit,
    readonly time: Timeline,
    readonly issues: Issue[],
    first = false,
    /** A moment of another block as a frozen frame (for photos). */
    readonly photoOf: (block: string, when: When, key: string) => string | undefined = () => undefined,
    /** Cartoon timing of the characters (the block's, else the staging's). */
    readonly animation?: Animation,
    /** How the camera behaves where no beat says otherwise (`Staging.camera.style`). */
    readonly cameraStyle: "dynamic" | "conversation" = "dynamic",
  ) {
    // The first block starts the episode (whatever cuts show before its first line).
    this.t0 = first ? 0 : time.blockStart(block);
    this.t1 = time.blockEnd(block);
    const set = kit.sets[block.set];
    if (!set) throw new Error(`block "${block.id}": unknown set "${block.set}" (sets: ${Object.keys(kit.sets).join(", ")})`);
    this.setDef = set;
    this.cam = { x: this.mark("center").x, y: (kit.height ?? 1080) / 2, zoom: 1, ...(set.bounds ? { bounds: set.bounds } : {}) };
  }

  // -------------------------------------------------- helpers
  t = (abs: number) => r3(Math.min(this.t1 - this.t0, Math.max(0, abs - this.t0)));
  /** Anticipation and settle, 0..1 (the block's `animation`, else the staging's; 0: off). */
  private get anticipation() {
    return Math.min(1, Math.max(0, Number(this.animation?.anticipation ?? 0) || 0));
  }
  push(a: Action) {
    // A pose the character does not draw is an error in a scene (it used to draw the default in
    // silence): the director's own choices (a happy start, a scared face before a fall) are left
    // out for such a character; staged ones are reported where they are staged (`stagedEmotion`).
    if (a.action === "pose" && !this.hasPose(String(a.actor), String(a.control), a.value)) return;
    this.script.push(a);
  }
  /** Whether the actor's character has this pose (a name or `{ name: weight }`; null: unset) on a pose control. */
  hasPose(actor: string, control: string, value: unknown): boolean {
    const doc = this.kit.characters[this.characterOf(actor)];
    const c = doc?.controls?.[control] as { type?: string; poses?: Record<string, unknown> } | undefined;
    if (!c || c.type !== "pose" || value === null || value === undefined) return true;
    const views = control === "view" ? ((doc as { rig3d?: { views?: Record<string, number> } }).rig3d?.views ?? {}) : {};
    const names = typeof value === "string" ? [value] : typeof value === "object" && !Array.isArray(value) ? Object.keys(value) : [];
    return names.every((n) => n in (c.poses ?? {}) || n in views);
  }
  /** A staged emotion: a warning naming the character's emotions when it has no such pose. */
  stagedEmotion(actor: string, value: unknown): boolean {
    if (this.hasPose(actor, "emotion", value)) return true;
    const poses = Object.keys((this.kit.characters[this.characterOf(actor)]?.controls?.emotion as { poses?: Record<string, unknown> } | undefined)?.poses ?? {});
    const hint = typeof value === "string" && poses.length ? closest(value, poses) : ` (emotions: ${poses.join(", ") || "none"})`;
    this.issue("warning", `${actor} has no emotion ${JSON.stringify(value)}${hint}`);
    return false;
  }
  mark(name: string) {
    if (typeof name !== "string") {
      this.issue("error", `expected a mark name, got ${JSON.stringify(name)} (cast "at" takes a mark; use "offset" to move along)`);
      return { x: (this.kit.width ?? 1920) / 2 };
    }
    const m = this.setDef.marks[name];
    if (m) return m;
    if (name === "center") return { x: (this.kit.width ?? 1920) / 2 };
    if (name === "left") return { x: 160 };
    if (name === "right") return { x: (this.kit.width ?? 1920) - 160 };
    this.issue("error", `unknown mark "${name}" in set "${this.block.set}"${closest(name, [...Object.keys(this.setDef.marks), "center", "left", "right"])}`);
    return { x: (this.kit.width ?? 1920) / 2 };
  }
  issue(severity: Issue["severity"], message: string) {
    this.issues.push({ severity, where: `block ${this.block.id}`, message });
  }
  /** Episode time of a `When` (a word the line does not have is reported and timed on the line). */
  when(w: When): number {
    return this.time.at(w, (m) => this.issue("warning", m));
  }
  member(id: string): CastMember | undefined {
    return this.kit.cast[id];
  }
  scaleOf(id: string) {
    return this.member(id)?.scale ?? 1;
  }
  /**
   * A cast member's speed (scene px/s, at their scale): from the cast entry, else the defaults — for
   * a run, the rig's own `run` clip's natural speed (its stride per cycle, at 1×: the legs at the
   * cadence they were drawn at, a long-striding cartoon run not played in slow motion), else 380.
   */
  speedOf(id: string, mode: "walk" | "run" | "fly" = "walk") {
    const own = this.member(id)?.speed?.[mode];
    if (own === undefined && mode === "run") {
      const run = this.kit.characters[this.characterOf(id)]?.clips?.run as { stride?: number; duration?: number } | undefined;
      if (run?.stride && run.duration) return (run.stride / run.duration) * this.scaleOf(id);
    }
    return (own ?? (mode === "run" ? 380 : mode === "fly" ? 360 : 170)) * this.scaleOf(id);
  }
  /**
   * The set mark a place refers to — a mark name or `{ mark, dx }` (its x moved by `dx`) — with its
   * `y` (a place on the far ground, a seat) and the rest of the mark; undefined for someone or a prop.
   */
  markOf(p: Place | undefined): Mark | undefined {
    if (p === undefined) return undefined;
    if (typeof p === "string") return this.present.includes(p) || this.propStates.has(p) ? undefined : this.setDef.marks[p];
    if (!("mark" in p)) return undefined;
    const m = this.setDef.marks[p.mark];
    return m ? { ...m, x: m.x + (p.dx ?? 0) } : undefined;
  }
  /** Smallest distance between two characters standing side by side, `a` left of `b`, so that
   *  neither covers the other: what `a` reaches to the right plus what `b` reaches to the left. */
  pairGap(a: string, b: string, aRight = true, bRight = true): number {
    const ea = this.member(a)?.rig.extent ?? { front: 60, back: 60 };
    const eb = this.member(b)?.rig.extent ?? { front: 60, back: 60 };
    return ((aRight ? ea.front : ea.back) * this.scaleOf(a) + (bRight ? eb.back : eb.front) * this.scaleOf(b)) * 0.95 + 20;
  }
  /** Scene x of a place at a given time. Next to someone = beside them, never on top of them. */
  placeX(p: Place, abs: number, who?: string): number {
    const beside = (target: string, side?: "left" | "right") => {
      const tx = this.xAt(target, abs);
      const left = side ? side === "left" : !!who && this.xAt(who, abs) < tx;
      // The walker ends facing the target.
      return left ? tx - (who ? this.pairGap(who, target, true, false) : SLOT) : tx + (who ? this.pairGap(target, who, true, false) : SLOT);
    };
    if (typeof p === "string") {
      if (this.present.includes(p)) return beside(p);
      if (this.propStates.has(p)) return this.propX(p, abs);
      return this.mark(p).x;
    }
    if ("mark" in p) return this.mark(p.mark).x + (p.dx ?? 0);
    return beside(p.near, p.side);
  }
  xAt(actor: string, abs: number): number {
    let x = this.x0[actor] ?? 960;
    for (const w of this.walks.filter((w) => w.actor === actor).sort((a, b) => a.t0 - b.t0)) {
      if (abs >= w.t1) x = w.x1;
      else if (abs > w.t0) x = w.x0 + ((w.x1 - w.x0) * (abs - w.t0)) / (w.t1 - w.t0);
    }
    return x;
  }
  private viewAt(actor: string, abs: number) {
    return this.views.filter((v) => v.actor === actor && v.t <= abs).sort((a, b) => b.t - a.t)[0]?.view ?? "profile";
  }

  // -------------------------------------------------- cast
  placeCast() {
    const entries = this.block.cast.filter((c) => {
      if (this.kit.cast[c.id]) return true;
      this.issue("error", `"${c.id}" is not in the cast${closest(c.id, Object.keys(this.kit.cast))}`);
      return false;
    });
    // Group by anchor mark; spread each group left → right in the listed order.
    const groups = new Map<string, typeof entries>();
    for (const c of entries) groups.set(c.at ?? "center", [...(groups.get(c.at ?? "center") ?? []), c]);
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
    this.spaceOut(entries.map((c) => c.id), xs, entries);
    for (const c of entries) {
      const x = xs.get(c.id)!;
      // An "enter" beat is the same as an `enter` on the cast entry: the first one per actor is the
      // entrance (a later one, after an `exit`, is a re-entrance staged as a beat).
      const ebs = (this.block.beats ?? []).filter((b) => b.do === "enter" && (b.who === c.id || (Array.isArray(b.who) && b.who.includes(c.id))));
      const eb = ebs.map((b) => ({ b, t: this.safeAt(b) })).filter((e): e is { b: Beat; t: number } => e.t !== undefined).sort((p, q) => p.t - q.t)[0]?.b;
      if (eb && !c.enter) (this.placedEnters.get(eb) ?? this.placedEnters.set(eb, new Set()).get(eb)!).add(c.id);
      let enter = c.enter ?? (eb ? this.enterSpec(eb) : undefined);
      const at = enter ? this.safeAt(enter, `${c.id}'s enter`) : undefined;
      if (enter && at === undefined) enter = undefined;
      const startX = enter ? this.entryX(c.id, x, enter.from) : x;
      const flip = c.facing ? c.facing === "left" : enter ? enter.from === "right" : x > this.mark("center").x + 120;
      this.addActor(c.id, startX, { flip, emotion: c.emotion });
      if (c.wear) this.wear(c.id, c.wear, this.t0);
      if (enter && at !== undefined) {
        // Until they come in, those who enter later are invisible (whatever the camera frames).
        const show = this.t(at);
        if (show > 0.02) this.tracks[`actors.${c.id}.opacity`] = [[0, 0], [r3(show - 0.001), 0], [show, 1]];
        this.entrance(c.id, x, enter, at, true);
      }
    }
  }
  /** Episode time of a `When`, or undefined (reported) when its line does not exist. */
  private safeAt(w: When, what?: string): number | undefined {
    try {
      return this.when(w);
    } catch (e) {
      this.issue("error", `${what ?? `line ${w.line}`}: ${(e as Error).message}`);
      return undefined;
    }
  }
  /** An `enter` beat as a cast entry's `enter` (its moment, side and manner). */
  private enterSpec(b: Beat): NonNullable<CastEntry["enter"]> {
    return { line: b.line, word: b.word, end: b.end, offset: b.offset, from: (b.from as "left" | "right" | "top") ?? "left", run: !!b.run, fly: !!b.fly };
  }
  /**
   * Where someone coming in from a side starts: beyond the set's edge (past what any camera on it
   * can show), or at a door when the set has one on that side (a mark with `door`); from the top,
   * right above where they land.
   */
  private entryX(actor: string, x: number, from: "left" | "right" | "top"): number {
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
  private entrance(actor: string, x: number, enter: { from: "left" | "right" | "top"; run?: boolean; fly?: boolean }, at: number, placed: boolean) {
    const startX = this.entryX(actor, x, enter.from);
    if (!placed) this.jump(actor, startX, at);
    if (enter.fly) return this.flyIn(actor, x, at, enter.from);
    if (enter.from === "top") return this.dropIn(actor, at, placed);
    this.walk(actor, x, at, Math.abs(x - startX) / this.speedOf(actor, enter.run ? "run" : "walk"), { clip: enter.run ? "run" : "walk" });
  }
  /** Put somewhere at once (off screen, to come in from there); a walk under way ends there and then. */
  private jump(actor: string, x: number, at: number) {
    const t = Math.max(this.t0, at - 0.001);
    const here = this.xAt(actor, t);
    for (const w of this.walks) if (w.actor === actor && w.t0 < t && w.t1 > t) [w.x1, w.t1] = [here, t];
    this.walks.push({ actor, t0: t, t1: t, x0: here, x1: x });
    this.set(actor, "x", Math.round(x), t, 0);
  }
  /** Drops in from above the frame (no wings): falls to the floor and lands with a little squash. */
  private dropIn(actor: string, at: number, placed: boolean) {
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
  private spacing(id: string) {
    const rig = this.member(id)?.rig;
    return ((rig?.extent.front ?? 100) + 90) * this.scaleOf(id);
  }
  private spaceOut(ids: string[], xs: Map<string, number>, entries: Block["cast"]) {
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
  addActor(id: string, x: number, o: { flip?: boolean; emotion?: string; y?: number; scale?: number; character?: string; z?: number; palette?: Record<string, string>; parallax?: number; holds?: number } = {}) {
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

  // -------------------------------------------------- primitive actions
  /**
   * Walks to x from `abs` for `dur` seconds (at least 0.4 s). A walk asked for before the block
   * starts (an approach back-dated from a beat) starts when the block does, at the same pace, and
   * one asked for while still walking starts when that walk arrives: the arrival is returned, and
   * whatever waits for it (a grab, a seat) happens then. With `until` (episode time) the walk ends
   * there whenever it starts.
   */
  walk(actor: string, x: number, abs: number, dur: number, o: { clip?: string; y?: number; ease?: string; until?: number } = {}): number {
    // Sitting or lying: stand up first.
    this.standUp(actor, abs, 0.6);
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
  private standUp(actor: string, at: number, lead: number): boolean {
    const rest = this.restAt(actor, at);
    // (One already getting up then needs no second getting up.)
    if (!rest || rest.t1 !== Infinity) return false;
    this.getUp(actor, Math.max(rest.t0 + 0.1, at - lead));
    return true;
  }
  hasClip(actor: string, clip: string) {
    return !!this.kit.characters[this.characterOf(actor)]?.clips?.[clip];
  }
  /** Outfit / accessory changes (pose controls of the rig's wardrobe), instantly. */
  wear(actor: string, items: Record<string, string>, abs: number) {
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
  hasControl(actor: string, control: string) {
    return !!this.kit.characters[this.characterOf(actor)]?.controls?.[control];
  }
  play(actor: string, clip: string, abs: number, dur?: number, o: Record<string, unknown> = {}) {
    if (!this.hasClip(actor, clip)) {
      // The automatic gestures (talk, turn, hold…) are optional; staged ones are reported.
      if (!["talk", "sing", "turn", "hold"].includes(clip)) this.issue("warning", `${actor} has no clip "${clip}"${closest(clip, Object.keys(this.kit.characters[this.characterOf(actor)]?.clips ?? {}))}`);
      return;
    }
    this.push({ at: this.t(abs), actor, action: "play", clip, ...(dur ? { duration: r3(dur), loop: true } : {}), fadeIn: 0.25, fadeOut: 0.3, ...o });
    this.busy.push({ actor, t0: abs, t1: abs + (dur ?? 1) });
  }
  private characterOf(actor: string) {
    return (this.actors.find((a) => a.id === actor)?.character as string) ?? actor;
  }
  /** A sound effect of the kit for an event (hit, dash, fall, land, whip, crash, fly, jump…), if it has one. */
  sfx(event: string, abs: number) {
    const s = this.kit.sounds?.[event];
    if (!s) return;
    const { src, volume } = typeof s === "string" ? { src: s, volume: undefined } : s;
    this.push({ at: this.t(abs), action: "sound", audio: src, ...(volume !== undefined ? { volume } : {}) });
  }
  /** Holds an IK chain somewhere (a scene point, another actor's anchor, or null to let go). */
  reach(actor: string, chain: string, target: unknown, abs: number, dur = 0.3) {
    this.reachLog.push({ actor, chain, t: abs, target });
    this.push({ at: this.t(abs), actor, action: "reach", chain, target, duration: r3(dur) });
  }
  set(actor: string, channel: string, value: unknown, abs: number, dur = 0, ease?: string) {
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
  face(actor: string, dir: "left" | "right", abs: number, end?: string) {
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
  view(actor: string, v: string, abs: number, turn = true) {
    // A new view replaces the turn back of a turn around at the same moment (sit down facing front).
    for (let i = this.script.length - 1; i >= 0; i--) {
      const a = this.script[i];
      if (this.turnBack.has(a) && a.actor === actor && a.at >= this.t(abs) - 1e-6) this.script.splice(i, 1);
    }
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
  /** The views of a rig drawn at in-between angles, in turning order (`meta.views.order`). */
  private viewOrder(actor: string): string[] | undefined {
    return ((this.kit.characters[this.characterOf(actor)]?.meta as { views?: { order?: string[] } } | undefined)?.views?.order);
  }
  /** Views from one to another (the first excluded, the last included). */
  private viewPath(order: string[], from: string, to: string): string[] {
    const a = order.indexOf(from), b = order.indexOf(to);
    if (a < 0 || b < 0 || a === b) return [];
    const dir = b > a ? 1 : -1;
    const out: string[] = [];
    for (let i = a + dir; dir > 0 ? i <= b : i >= b; i += dir) out.push(order[i]);
    return out;
  }
  private hasPart(actor: string, id: string) {
    return ((this.kit.characters[this.characterOf(actor)]?.parts ?? []) as { id: string }[]).some((p) => p.id === id);
  }
  /** One drawing every two frames. */
  private twos() {
    return 2 / (this.kit.fps ?? 30);
  }

  // -------------------------------------------------- props
  addProp(id: string, kind: string, color: string | undefined, x: number, y: number, z = 3) {
    const def = this.kit.props[kind];
    if (!def) {
      this.issue("error", `unknown prop kind "${kind}"${closest(kind, Object.keys(this.kit.props))}`);
      return;
    }
    this.props.push({ id, art: def.art({ color }), x: Math.round(x), y: Math.round(y), z });
    this.propKinds.set(id, kind);
    this.propStates.set(id, { id, radius: def.radius, x: [], y: [], scale: [], rotation: [], heldBy: [] });
  }
  /** Where each photo of the album is (scene px: its centre and size), for the camera. */
  private photoSpots = new Map<string, { x: number; y: number; w: number; h: number }>();
  /**
   * A photo album lying open (its spine at `at`): page sides with photos (moments of other blocks),
   * pages turning at `flips` (the right page lifts and comes down on the left), closed at `close` (the
   * left side folds over onto the right, showing the cover). Props of the set: the camera moves over
   * it (`camera` `on` an album or a photo).
   */
  private album(a: Album) {
    const [w, h] = a.page;
    const [x, y] = a.at;
    const turn = a.turn ?? 0.7;
    const n = a.spreads.length;
    let pid = 0;
    const M = 16;
    const draw = (side: AlbumSide | undefined, left: boolean, key: string) => {
      const paper = side?.paper ?? a.paper ?? "#2f2a26";
      // Captions written on the page in an ink that shows on it (white pencil on a dark page).
      const ink = luminance(paper) < 0.45 ? "#f4eedc" : "#2b3a75";
      const list = side?.photos ?? [];
      const free = list.filter((ph) => !ph.place).length;
      let slot = 0;
      const boxes: { x: number; y: number; w: number; h: number; block: string }[] = [];
      const photos = list.map((ph) => {
        const id = `${key}-p${pid++}`;
        const frame = this.photoOf(ph.block, ph.at, id);
        if (frame === undefined) {
          this.issue("error", `album "${a.id}": photo of unknown block "${ph.block}"`);
          return "";
        }
        let { markup, size } = photoMarkup(frame, { ink, ...ph }, id);
        // A still picture: decoded once by the browser, not rebuilt every frame (its shadow reaches a
        // few px past the paper).
        markup = pictureMarkup(markup, [size[0] + 8, size[1] + 8]);
        // Its footprint turned (a tilted photo takes more room).
        const rad = ((ph.rotation ?? 0) * Math.PI) / 180, c = Math.abs(Math.cos(rad)), sn = Math.abs(Math.sin(rad));
        const foot = (k: number): [number, number] => [(size[0] * c + size[1] * sn) * k, (size[0] * sn + size[1] * c) * k];
        // Without a place, the photos share the page: one under the other, each centred in its band.
        const band: [number, number, number, number] = ph.place ? [M, M, w - 2 * M, h - 2 * M] : [M, M + ((h - 2 * M) * slot) / free, w - 2 * M, (h - 2 * M) / free];
        let k = Math.min(1, band[2] / foot(1)[0], band[3] / foot(1)[1]);
        if (k < 0.98) {
          if (ph.place) this.issue("warning", `album "${a.id}": photo of "${ph.block}" (${Math.round(foot(1)[0])}×${Math.round(foot(1)[1])} with its border, caption and tilt) is larger than the ${Math.round(w)}×${Math.round(h)} page: drawn at ${Math.round(k * 100)}%`);
          markup = `<g transform="scale(${r3(k)})">${markup}</g>`;
        } else k = 1;
        const [fw, fh] = foot(k);
        let px: number, py: number;
        if (ph.place) {
          // Kept on the page: moved in when it would run off it (`place` is its top-left on the page).
          px = Math.max(M, Math.min(w - M - fw, ph.place[0]));
          py = Math.max(M, Math.min(h - M - fh, ph.place[1]));
          if (Math.abs(px - ph.place[0]) > 2 || Math.abs(py - ph.place[1]) > 2)
            this.issue("warning", `album "${a.id}": photo of "${ph.block}" at ${ph.place.join(", ")} runs off the ${Math.round(w)}×${Math.round(h)} page (place is its top-left; it is ${Math.round(fw)}×${Math.round(fh)}): moved to ${Math.round(px)}, ${Math.round(py)}`);
        } else {
          px = band[0] + (band[2] - fw) / 2;
          py = band[1] + (band[3] - fh) / 2;
          slot++;
        }
        for (const o of boxes) {
          const ox = Math.min(px + fw, o.x + o.w) - Math.max(px, o.x), oy = Math.min(py + fh, o.y + o.h) - Math.max(py, o.y);
          if (ox > 8 && oy > 8) this.issue("warning", `album "${a.id}": photos of "${o.block}" and "${ph.block}" overlap on the same page (${Math.round(ox)}×${Math.round(oy)} px)`);
        }
        boxes.push({ x: px, y: py, w: fw, h: fh, block: ph.block });
        // (Drawn from the footprint's top-left: the turned paper centred in it.)
        const sw = size[0] * k, sh = size[1] * k;
        const gx = (left ? -w : 0) + px + (fw - sw) / 2, gy = py + (fh - sh) / 2;
        if (ph.id) this.photoSpots.set(ph.id, { x: x + gx + sw / 2, y: y - h / 2 + gy + sh / 2, w: fw, h: fh });
        return `<g transform="translate(${r3(gx)} ${r3(gy)}) rotate(${ph.rotation ?? 0} ${r3(sw / 2)} ${r3(sh / 2)})">${markup}</g>`;
      });
      return sideMarkup({ ...side, paper }, a.page, left, photos, key);
    };
    const binding = a.binding ?? "#5a3620";
    const put = (id: string, art: string, z: number, shown: boolean) => this.props.push({ id, art: `<g transform="translate(0 ${r3(-h / 2)})">${art}</g>`, x, y, z, opacity: shown ? 1 : 0, scale: [1, 1] });
    // The open covers under the pages, and its shadow on the table.
    put(`${a.id}-base`, `<rect x="${r3(-w - 14)}" y="-8" width="${r3(w * 2 + 34)}" height="${r3(h + 22)}" rx="10" fill="#000" opacity="0.28"/><rect x="${r3(-w - 12)}" y="-10" width="${r3(w * 2 + 24)}" height="${r3(h + 20)}" rx="8" fill="${binding}"/>`, -1, true);
    // Right sides stacked (the first on top), the left sides each shown once turned to.
    // (Only what can be seen is there: the open spread's sides and, under the right one, the next.)
    for (let k = n - 1; k >= 0; k--) put(`${a.id}-r${k}`, draw(a.spreads[k].right, false, `${a.id}-r${k}`), (n - k) * 0.01, k <= 1);
    for (let k = 0; k < n; k++) put(`${a.id}-l${k}`, draw(a.spreads[k].left, true, `${a.id}-l${k}`), k * 0.01, k === 0);
    const coverArt = this.kit.graphics?.[a.cover]?.({}) ?? a.cover;
    put(`${a.id}-cover`, `<rect x="0" y="-10" width="${r3(w + 12)}" height="${r3(h + 20)}" rx="8" fill="${binding}"/>${coverArt}`, 1, false);
    const ch: Record<string, [number, unknown, string?][]> = {};
    // (A page is there or not: its opacity switches, never fades.)
    const key = (id: string, c: string, t: number, v: unknown, ease?: string) => (ch[`props.${id}.${c}`] ??= []).push([this.t(t), v, ...(ease ? [ease] : c === "opacity" ? ["step"] : [])] as [number, unknown, string?]);
    // A turn: the right page narrows to the spine (seen edge on), then the next left side opens out
    // from it — lifted a little as it turns (taller).
    (a.flips ?? []).forEach((f, k) => {
      if (k + 1 >= n) return this.issue("error", `album "${a.id}": flip ${k + 1} but only ${n} spreads`);
      const t = this.safeAt(f, `album "${a.id}" flip ${k + 1}`), half = turn / 2;
      if (t === undefined) return;
      key(`${a.id}-r${k}`, "scale", t, [1, 1]);
      key(`${a.id}-r${k}`, "scale", t + half, [0.02, 1.04], "sineIn");
      key(`${a.id}-r${k}`, "opacity", t + half, 1);
      key(`${a.id}-r${k}`, "opacity", t + half + 0.001, 0);
      key(`${a.id}-l${k + 1}`, "opacity", t + half - 0.001, 0);
      key(`${a.id}-l${k + 1}`, "opacity", t + half, 1);
      key(`${a.id}-l${k + 1}`, "scale", t + half, [0.02, 1.04]);
      key(`${a.id}-l${k + 1}`, "scale", t + turn, [1, 1], "sineOut");
      // The left side now covered, and the right side after the next one, now under it.
      key(`${a.id}-l${k}`, "opacity", t + turn, 0);
      if (k + 2 < n) key(`${a.id}-r${k + 2}`, "opacity", t + half, 1);
      this.sfx("page", t);
    });
    const close = a.close ? this.safeAt(a.close, `album "${a.id}" close`) : undefined;
    if (close !== undefined) {
      // Closing: every left side folds over to the spine; the cover comes down over the right side.
      const t = close, half = turn / 2;
      for (let k = 0; k < n; k++) {
        key(`${a.id}-l${k}`, "scale", t, [1, 1]);
        key(`${a.id}-l${k}`, "scale", t + half, [0.02, 1.04], "sineIn");
        key(`${a.id}-l${k}`, "opacity", t + half + 0.001, 0);
        // Closed: the pages are inside, under the cover.
        key(`${a.id}-r${k}`, "opacity", t + turn, 0);
      }
      key(`${a.id}-base`, "scale", t + half, [1, 1]);
      key(`${a.id}-base`, "opacity", t + half, 1);
      key(`${a.id}-base`, "opacity", t + half + 0.001, 0);
      key(`${a.id}-cover`, "opacity", t + half - 0.001, 0);
      key(`${a.id}-cover`, "opacity", t + half, 1);
      key(`${a.id}-cover`, "scale", t + half, [0.02, 1.04]);
      key(`${a.id}-cover`, "scale", t + turn, [1, 1], "sineOut");
      this.sfx("close", t + turn);
    }
    // (Each animated channel starts from the prop's own value.)
    for (const [c, keys] of Object.entries(ch)) {
      const [, id, prop] = c.split(".");
      const def = this.props.find((q) => q.id === id) as Record<string, unknown> | undefined;
      keys.push([0, (def?.[prop] ?? (prop === "scale" ? [1, 1] : 1)) as unknown]);
      this.tracks[c] = (keys as Key[]).sort((p, q) => p[0] - q[0]);
    }
    this.photoSpots.set(a.id, { x, y, w: w * 2 + 24, h: h + 20 });
    this.photoSpots.set(`${a.id}-cover`, { x: x + w / 2, y, w: w + 12, h: h + 20 });
  }
  /**
   * A motion graphic: a screen-fixed prop (parallax 0, above the set) with its entrance, idle motion
   * and exit as keyframes — overshoots and bounces (back and bounce easings), like a motion designer's
   * presets — timed on lines and words.
   */
  private graphic(g: Graphic) {
    const make = this.kit.graphics?.[g.art];
    if (!make && !g.art.trim().startsWith("<")) return this.issue("error", `unknown graphic "${g.art}"${closest(g.art, Object.keys(this.kit.graphics ?? {}))} (kit.graphics, or SVG markup)`);
    const W = this.kit.width ?? 1920, H = this.kit.height ?? 1080;
    const from = g.from ? this.safeAt(g.from, `graphic "${g.id}" from`) : this.t0, until = g.until ? this.safeAt(g.until, `graphic "${g.id}" until`) : this.t1;
    if (from === undefined || until === undefined) return;
    const t0 = from, t1 = until;
    const s = g.scale ?? 1, rot = g.rotation ?? 0;
    const [x, y] = g.at;
    const art = make ? make({ color: g.color }) : g.art;
    // Heavy vector art (long extruded text, many filters) may be captured half painted by a browser
    // rendering in parallel: rasterize it, or give the render more time to paint.
    const filters = (art.match(/<fe(Morphology|GaussianBlur|DisplacementMap|Turbulence)\b/g) ?? []).length;
    // (Embedded pictures — data URIs — are cheap to paint: only the vector markup counts.)
    const vector = art.replace(/(href|xlink:href)=(["'])data:[^"']*\2/g, "$1=$2$2").length;
    if (vector > 80000 || filters > 3) this.issue("warning", `graphic "${g.id}" is heavy (${Math.round(vector / 1000)} kB of vector SVG, ${filters} costly filters): a browser rendering in parallel may capture it half painted — rasterize it (an <image>) or raise the composition's paintSettle`);
    this.props.push({ id: g.id, art, x, y, z: 1000 + (g.z ?? 0), parallax: 0, opacity: 0, scale: s, rotation: rot });
    const ch: Record<string, [number, number, string?][]> = { x: [], y: [], scale: [], rotation: [], opacity: [] };
    const key = (c: string, at: number, v: number, ease?: string) => ch[c].push([this.t(at), r3(v), ...(ease ? [ease] : [])] as [number, number, string?]);
    const off: Record<string, [number, number]> = { slideLeft: [-W * 0.6, 0], slideRight: [W * 0.6, 0], slideUp: [0, -H * 0.6], slideDown: [0, H * 0.6] };
    // Entrance.
    key("opacity", t0 - 0.001, 0);
    let tIn = t0;
    switch (g.enter ?? "pop") {
      case "pop":
        key("scale", t0, 0); key("scale", t0 + 0.18, s * 1.18, "backOut"); key("scale", t0 + 0.3, s, "sineInOut"); key("opacity", t0, 1); tIn = t0 + 0.3;
        break;
      case "drop":
        key("y", t0, -H * 0.4); key("y", t0 + 0.7, y, "bounceOut"); key("opacity", t0, 1); tIn = t0 + 0.7;
        break;
      case "stamp":
        key("scale", t0, s * 2.4); key("scale", t0 + 0.14, s, "easeIn"); key("rotation", t0, rot - 10); key("rotation", t0 + 0.14, rot, "easeIn"); key("opacity", t0, 0); key("opacity", t0 + 0.06, 1); tIn = t0 + 0.14;
        break;
      case "spin":
      case "flyIn":
        // From deep behind the screen, turning.
        key("scale", t0, s * 0.05); key("scale", t0 + 0.7, s, "backOut"); key("rotation", t0, rot + 540); key("rotation", t0 + 0.7, rot, "easeOut"); key("opacity", t0, 1); tIn = t0 + 0.7;
        break;
      case "fade":
        key("opacity", t0, 0); key("opacity", t0 + 0.35, 1); tIn = t0 + 0.35;
        break;
      default: {
        const o = off[g.enter!];
        key("x", t0, x + o[0]); key("y", t0, y + o[1]); key("x", t0 + 0.5, x, "backOut"); key("y", t0 + 0.5, y, "backOut"); key("opacity", t0, 1); tIn = t0 + 0.5;
      }
    }
    // While it is there.
    const tOut = g.exit ? t1 - 0.3 : t1;
    const steps = Math.max(1, Math.ceil((tOut - tIn) / 0.2));
    if (g.idle || g.scroll) for (let i = 0; i <= steps; i++) {
      const tt = tIn + ((tOut - tIn) * i) / steps, ph = tt - tIn;
      if (g.idle === "wobble") key("rotation", tt, rot + Math.sin(ph * 7) * 5, "sineInOut");
      if (g.idle === "float") key("y", tt, y + Math.sin(ph * 3.2) * 8, "sineInOut");
      if (g.idle === "pulse") key("scale", tt, s * (1 + Math.max(0, Math.sin(ph * 7.8)) * 0.06), "sineInOut");
      if (g.idle === "twinkle") {
        const v = Math.max(0, Math.sin(ph * 5.3 + x * 0.01));
        key("scale", tt, s * (0.85 + v * 0.3), "sineInOut");
        key("opacity", tt, 0.55 + v * 0.45, "sineInOut");
      }
      if (g.scroll) {
        key("x", tt, x + g.scroll[0] * ph, "linear");
        key("y", tt, y + g.scroll[1] * ph, "linear");
      }
    }
    // Exit.
    if (g.exit === "pop") { key("scale", tOut, s); key("scale", tOut + 0.1, s * 1.15, "sineOut"); key("scale", t1, 0, "backIn"); }
    else if (g.exit === "fade") { key("opacity", tOut, 1); key("opacity", t1, 0); }
    else if (g.exit === "drop") { key("y", tOut, y); key("y", t1, H * 1.4, "easeIn"); }
    else if (g.exit) { const o = off[g.exit]; key("x", tOut, x); key("y", tOut, y); key("x", t1, x + o[0], "backIn"); key("y", t1, y + o[1], "backIn"); }
    // Fully there until it goes (a fade-out has its own keys); gone after `until` — with an exit
    // once it is done, without one a cut.
    if (g.exit && g.exit !== "fade") key("opacity", t1, 1);
    if (g.idle !== "twinkle" && g.exit !== "fade") key("opacity", tOut, 1);
    if (g.exit || g.until) key("opacity", t1 + 0.001, 0);
    for (const [c, keys] of Object.entries(ch)) if (keys.length) this.tracks[`props.${g.id}.${c}`] = keys.sort((a, b) => a[0] - b[0]);
  }
  /** Scene y of a prop at a moment (its last key, else where it was put). */
  private propY(id: string, abs: number): number {
    const st = this.propStates.get(id);
    const k = st ? [...st.y].reverse().find((k) => k[0] <= this.t(abs)) : undefined;
    return (k?.[1] as number) ?? ((this.props.find((p) => p.id === id)?.y as number) ?? 300);
  }
  /**
   * A prop flying along a path of places (`[x, y]` scene points, marks, `offLeft` / `offRight`) from
   * `at` to `until` (else at its own speed), bobbing up and down (`bob` px) and swaying (`sway`
   * degrees); `hang`: hanging on a string that goes up out of the picture (a cheap flying saucer).
   */
  flyProp(prop: string, path: (Place | [number, number])[], at: number, until: number | undefined, o: { bob?: number; sway?: number; hang?: boolean }) {
    const st = this.propStates.get(prop);
    if (!st) return this.issue("error", `unknown prop "${prop}"${closest(prop, [...this.propStates.keys()])}`);
    const W = this.kit.width ?? 1920;
    let prev: [number, number] = [this.propX(prop, at), this.propY(prop, at)];
    const pts: [number, number][] = [prev];
    for (const p of path) {
      let q: [number, number];
      if (Array.isArray(p)) q = [p[0], p[1]];
      else if (p === "offLeft" || p === "offRight") q = [p === "offLeft" ? -300 : W + 300, prev[1]];
      else {
        q = [this.placeX(p as Place, at), this.markOf(p as Place)?.y ?? prev[1]];
      }
      pts.push(q);
      prev = q;
    }
    const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
    const total = lens.reduce((a, b) => a + b, 0) || 1;
    const dur = until !== undefined ? until - at : total / 420;
    const bob = o.bob ?? 0, sway = o.sway ?? 0, base = (this.props.find((p) => p.id === prop)?.rotation as number | undefined) ?? 0;
    const keys: [number, number, number, number, number?][] = [];
    const steps = Math.max(2, Math.ceil(dur / 0.1));
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, tt = at + dur * u;
      let d = u * total, k = 0;
      while (k < lens.length - 1 && d > lens[k]) d -= lens[k++];
      const f = lens[k] ? d / lens[k] : 0;
      const x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, y = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f;
      keys.push([tt, x, y + Math.sin(tt * 4.2) * bob, 1, base + Math.sin(tt * 3.1) * sway]);
    }
    this.propKeys(prop, keys, "linear");
    if (o.hang) {
      const def = this.props.find((p) => p.id === prop)!;
      const kind = this.kit.props[this.propKinds.get(prop) ?? ""];
      def.cord = { to: "up", point: kind?.points?.hang ?? [0, -(kind?.radius ?? 20)], coils: 0, width: kind?.cord?.width ?? 2, color: kind?.cord?.color ?? "#e8e2d4" };
    }
  }
  /** A prop's cord or string snaps (it springs back and is gone). */
  snap(prop: string, at: number) {
    const def = this.props.find((p) => p.id === prop) as { cord?: Record<string, unknown> } | undefined;
    if (!def) return this.issue("error", `unknown prop "${prop}"`);
    if (!def.cord) return this.issue("error", `"${prop}" has no cord or string to snap (a prop entry's \`cord\`, or fly … hang)`);
    def.cord.cut = this.t(at);
    this.sfx("snap", at);
  }
  /**
   * A prop falls onto someone's head and stays there (on the `top` anchor, following the head): a
   * bonk — stars, a jolt of the camera.
   */
  dropOn(prop: string, who: string, at: number) {
    const st = this.propStates.get(prop);
    if (!st) return this.issue("error", `unknown prop "${prop}"`);
    const x0 = this.propX(prop, at), y0 = this.propY(prop, at);
    const s = this.scaleOf(who), height = (this.member(who)?.rig.height ?? 300) * s;
    // The top of the head: above the hips seated, else above the ground.
    const rest = this.restAt(who, at);
    const top = rest?.kind === "sit" && rest.hipY !== undefined ? rest.hipY - (height - Math.abs(this.hipOf(who)[1]) * s) : this.groundY(who, at) - height;
    const fall = Math.sqrt(Math.max(1, top - y0) / 1000);
    const land = at + fall;
    this.propKeys(prop, [[at, x0, y0, 1], [land, this.xAt(who, land), top, 1]], "easeIn");
    const kind = this.kit.props[this.propKinds.get(prop) ?? ""];
    st.heldBy.push({ actor: who, t0: land, t1: Infinity });
    this.push({ at: this.t(land), action: "grab", actor: who, prop, anchor: "top", fit: [{ point: kind?.points?.bottom ?? [0, (kind?.radius ?? 20) * 0.5], anchor: "top" }] });
    this.push({ at: this.t(land), action: "fx", type: "stars", actor: who, duration: 1.4 });
    this.push({ at: this.t(land), action: "shake", duration: 0.35, amount: 7, frequency: 22 });
    this.sfx("bonk", land);
  }
  /** A prop tied by a cord to a mark or a scene point (drawn every frame by the scene). */
  private tie(id: string, c: { from: string | [number, number]; point?: string }) {
    const kind = this.kit.props[this.propKinds.get(id) ?? ""];
    const mk = typeof c.from === "string" ? this.setDef.marks[c.from] : undefined;
    if (typeof c.from === "string" && !mk) return this.issue("error", `cord of "${id}": unknown mark "${c.from}"${closest(c.from, Object.keys(this.setDef.marks))}`);
    const to: [number, number] = mk ? [mk.x, mk.y ?? this.setDef.ground.near] : (c.from as [number, number]);
    const point = kind?.points?.[c.point ?? "cord"];
    const def = this.props.find((p) => p.id === id)!;
    def.cord = { to, ...(point ? { point } : {}), ...(kind?.cord ?? {}) };
  }
  propX(id: string, abs: number): number {
    const st = this.propStates.get(id);
    if (!st) return (this.kit.width ?? 1920) / 2;
    const held = st.heldBy.find((h) => h.t0 <= abs && h.t1 > abs);
    if (held) return this.xAt(held.actor, abs);
    const k = [...st.x].reverse().find((k) => k[0] <= this.t(abs));
    return (k?.[1] as number) ?? ((this.props.find((p) => p.id === id)?.x as number) ?? 960);
  }
  /**
   * Takes a prop in a hand (default the near one). A prop whose kind hangs (`kit.props.<kind>.hang`)
   * is grabbed hanging from the hand (the scene swings it), in the far hand when it is free so the
   * near one stays free for gestures; that arm is busy while it carries it.
   */
  grab(actor: string, prop: string, abs: number, side?: "F" | "B") {
    const st = this.propStates.get(prop);
    if (!st) return this.issue("error", `unknown prop "${prop}"`);
    const hang = this.hangOf(prop);
    const hand = side ?? (hang ? this.hangSide(actor, abs, prop) : "F");
    st.heldBy.push({ actor, t0: abs, t1: Infinity });
    this.setHand(prop, hand, abs);
    this.push({ at: this.t(abs), action: "grab", actor, prop, anchor: this.hand(prop).anchor, ...(hang ? { hang: { ...hang } } : {}) });
    if (hang) this.startCarry(actor, prop, hand, abs);
  }
  /** How a prop's kind hangs from the hand (`kit.props.<kind>.hang`), if it does. */
  private hangOf(prop: string) {
    return this.kit.props[this.propKinds.get(prop) ?? ""]?.hang;
  }
  /** Hung props carried: by whom, in which hand, from when to when (and the arm kept busy meanwhile). */
  private carries: { actor: string; prop: string; side: "F" | "B"; t0: number; t1: number; busy: { actor: string; side: string; t0: number; t1: number } }[] = [];
  private startCarry(actor: string, prop: string, side: "F" | "B", abs: number) {
    this.endCarry(prop, abs);
    const busy = { actor, side, t0: abs, t1: Infinity };
    this.armBusy.push(busy);
    this.carries.push({ actor, prop, side, t0: abs, t1: Infinity, busy });
  }
  private endCarry(prop: string, abs: number) {
    for (const c of this.carries) if (c.prop === prop && c.t1 === Infinity) c.t1 = c.busy.t1 = Math.max(c.t0, abs);
  }
  /** Whether an actor's hand (F near / B far) is free at a moment: holding nothing, in no one's hand, moved by no beat. */
  private handFree(actor: string, side: "F" | "B", abs: number, except?: string) {
    for (const [id, st] of this.propStates) if (id !== except && st.heldBy.some((h) => h.actor === actor && h.t0 <= abs + 1e-6 && h.t1 > abs) && this.hand(id, abs).side === side) return false;
    // (Hand in hand, the one on the left holds with the near hand, the one on the right with the far one.)
    if (this.handPairs.some((p) => p.t0 <= abs + 1e-6 && p.t1 > abs && ((p.a === actor && side === "F") || (p.b === actor && side === "B")))) return false;
    return !this.armBusy.some((b) => b.actor === actor && b.side === side && b.t0 <= abs + 1e-6 && b.t1 > abs);
  }
  /** The hand a hung prop goes into: the far one when the rig has it and it is free, else the near one. */
  private hangSide(actor: string, abs: number, prop?: string): "F" | "B" {
    const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, unknown>;
    return anchors.handB && this.handFree(actor, "B", abs, prop) ? "B" : "F";
  }
  /** A hung prop moves to the other hand (that hand is needed: holding someone's hand). */
  private switchHand(actor: string, prop: string, side: "F" | "B", abs: number) {
    const hang = this.hangOf(prop);
    // (Already hanging from that hand: nothing to do.)
    if (this.hand(prop, abs).side === side && this.carries.some((c) => c.prop === prop && c.actor === actor && c.t1 === Infinity)) return;
    this.setHand(prop, side, abs);
    this.push({ at: this.t(abs), action: "release", actor, prop });
    this.push({ at: this.t(abs), action: "grab", actor, prop, anchor: this.hand(prop).anchor, ...(hang ? { hang: { ...hang } } : {}) });
    if (hang) this.startCarry(actor, prop, side, abs);
  }
  /** Hung props held in a hand that a beat needs (hand in hand): moved to the other hand when it is free. */
  private clearHand(actor: string, side: "F" | "B", abs: number) {
    const other = side === "F" ? "B" : "F";
    for (const c of this.carries.filter((c) => c.actor === actor && c.side === side && c.t0 <= abs + 1e-6 && c.t1 > abs)) {
      const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, unknown>;
      if (!anchors[other === "F" ? "hand" : "handB"] || !this.handFree(actor, other, abs, c.prop)) {
        this.issue("warning", `${actor} holds hands with the hand that carries "${c.prop}" and the other hand is not free: it keeps hanging from that hand`);
        continue;
      }
      this.switchHand(actor, c.prop, other, abs);
    }
  }
  /**
   * 2D rigs: the arm carrying a hung prop hangs still at its rest (its IK chain held there), so the
   * clips' arm swings (talking, walking) are left to the other arm. Not while sitting, lying, riding
   * or holding on to someone (their own poses place the arms).
   */
  private settleCarries() {
    for (const c of this.carries) {
      const chain = `hand${c.side}`;
      if (this.is3d(c.actor) || !this.hasChain(c.actor, chain)) continue;
      const end = Math.min(c.t1, this.t1);
      const gaps = [
        ...this.rests.filter((r) => r.actor === c.actor),
        ...this.rides.filter((r) => r.rider === c.actor),
        ...this.holds.filter((h) => h.actor === c.actor),
      ].map((r) => [r.t0, r.t1] as [number, number]).sort((a, b) => a[0] - b[0]);
      let from = c.t0;
      const spans: [number, number][] = [];
      for (const [a, b] of gaps) {
        if (b <= from || a >= end) continue;
        if (a > from) spans.push([from, a]);
        from = Math.max(from, b);
      }
      if (from < end) spans.push([from, end]);
      for (const [a, b] of spans) {
        if (b - a < 0.3) continue;
        this.set(c.actor, `ik.${chain}.x`, 0, a);
        this.set(c.actor, `ik.${chain}.y`, 0, a);
        this.set(c.actor, `ik.${chain}.mix`, 1, a, 0.3, "sineInOut");
        if (b < this.t1 - 0.05) this.set(c.actor, `ik.${chain}.mix`, 0, b, 0.3, "sineInOut");
      }
    }
  }
  /** Which hand holds a prop from a moment on. */
  private setHand(prop: string, side: "F" | "B", abs: number) {
    this.handOf.set(prop, side);
    (this.handLog.get(prop) ?? this.handLog.set(prop, []).get(prop)!).push([abs, side]);
  }
  /** The anchor and chain of the hand holding a prop (now, or at a moment of the block). */
  private hand(prop: string, abs?: number) {
    const side = abs === undefined ? (this.handOf.get(prop) ?? "F") : ([...(this.handLog.get(prop) ?? [])].filter((h) => h[0] <= abs + 1e-6).sort((a, b) => a[0] - b[0]).pop()?.[1] ?? this.handOf.get(prop) ?? "F");
    return { side, anchor: side === "F" ? "hand" : "handB", chain: `hand${side}`, part: `hand${side}` };
  }
  /**
   * Turned round: the props in hand stay in the same hand, which is now the other side of the drawing
   * (the near hand becomes the far one): re-held there, the arm doing the holding moved over.
   */
  private keepHands(actor: string, abs: number) {
    for (const [id, st] of this.propStates) {
      if (!st.heldBy.some((h) => h.actor === actor && h.t0 <= abs && h.t1 > abs) || this.hung.get(id)?.actor === actor) continue;
      const old = this.hand(id);
      this.setHand(id, old.side === "F" ? "B" : "F", abs);
      const now = this.hand(id);
      const use = this.inUse.get(id);
      const active = use && use.actor === actor && use.until > abs;
      // Grabs planned for later go into the hand that holds it then.
      for (const g of this.regrabs) if (g.prop === id && g.t > abs) g.action.anchor = this.hand(id, g.t).anchor;
      // The arm doing the holding is the other one from now on (the old one is free again).
      if (active && use) {
        for (const b of this.armBusy) if (b.actor === actor && b.side === old.side && b.t0 <= abs && b.t1 > abs) b.t1 = abs;
        this.armBusy.push({ actor, side: now.side, t0: abs, t1: use.until });
      }
      // Fitted to one side of the head (an ear), it stays on that ear: now the other side of the drawing.
      const other: Record<string, string> = { ear: "earB", earB: "ear", hand: "handB", handB: "hand" };
      const fit = active && use.fit ? use.fit.map((f) => ("anchor" in f && other[f.anchor as string] ? { ...f, anchor: other[f.anchor as string] } : f)) : undefined;
      if (active && use) {
        use.fit = fit;
        if (use.target) use.target = [-use.target[0], use.target[1], use.target[2]];
      }
      this.push({ at: this.t(abs), action: "release", actor, prop: id });
      const hang = fit ? undefined : this.hangOf(id);
      this.push({ at: this.t(abs), action: "grab", actor, prop: id, anchor: now.anchor, ...(fit ? { fit } : {}), ...(hang ? { hang: { ...hang } } : {}) });
      // A hung prop stays in the same hand: that arm (now the other side of the drawing) carries it.
      if (this.carries.some((c) => c.prop === id && c.t1 === Infinity)) this.startCarry(actor, id, now.side as "F" | "B", abs);
      if (active && use.target) {
        // The same arm, seen from the other side: set at once (the turn hides the change).
        this.arm3d(actor, use.target, abs, 0, now.side as "F" | "B");
        this.armRest(actor, abs, 0, old.side as "F" | "B");
        this.armRest(actor, use.until, 0.45, now.side as "F" | "B");
      }
      if (active && this.hasChain(actor, old.chain)) this.push({ at: this.t(abs), actor, action: "reach", chain: old.chain, target: null, duration: 0.2 });
      if (this.hasPart(actor, old.part)) this.set(actor, `parts.${old.part}.variant`, null, abs);
      if (this.hasPart(actor, now.part)) this.set(actor, `parts.${now.part}.variant`, "grip", abs);
    }
  }
  /** The prop an actor holds at a moment (by `pick` or `heldBy`). */
  private heldProp(actor: string, abs: number) {
    for (const [id, st] of this.propStates) if (st.heldBy.some((h) => h.actor === actor && h.t0 <= abs && h.t1 > abs)) return id;
    return undefined;
  }
  /** The fit of a prop (`{ point: anchor | angle }`) as grab fit entries, or undefined (issues reported). */
  private fitList(actor: string, prop: string, fit: Record<string, string | number>, what: string) {
    const st = this.propStates.get(prop);
    if (!st) return void this.issue("error", `unknown prop "${prop}"${closest(prop, [...this.propStates.keys()])}`);
    if (!st.heldBy.some((h) => h.actor === actor && h.t1 === Infinity) && this.hung.get(prop)?.actor !== actor) return void this.issue("error", `${actor} cannot ${what} "${prop}": not holding it (pick it up first, or heldBy)`);
    const points = this.kit.props[this.propKinds.get(prop) ?? ""]?.points ?? {};
    const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, unknown>;
    const list = Object.entries(fit).slice(0, 2);
    for (const [k, [pt, an]] of list.entries()) {
      if (!points[pt]) return void this.issue("error", `prop "${prop}" has no contact point "${pt}"${closest(pt, Object.keys(points))} (kit.props.<kind>.points)`);
      if (typeof an === "number" && k === 0) return void this.issue("error", `${what}: the first contact point of "${prop}" goes on an anchor, not an angle`);
      if (typeof an === "string" && !anchors[an]) return void this.issue("error", `${actor} has no anchor "${an}"${closest(an, Object.keys(anchors))}`);
    }
    // On a 2.5D rig, a direction from a point of the head (a cigarette on the lips, a phone at the ear)
    // is a 3D direction (the angle: down from straight ahead), seen from the head's angle every
    // frame — it turns and foreshortens with the head.
    const first = list.find(([, an]) => typeof an === "string")?.[1] as string | undefined;
    const onHead = !!first && !!this.point3d(actor, first);
    return list.map(([pt, an]) => {
      if (typeof an !== "number") return { point: points[pt], anchor: an };
      if (!onHead) return { point: points[pt], angle: an };
      const a = (an * Math.PI) / 180;
      return { point: points[pt], dir: [0, Math.round(Math.sin(a) * 1000) / 1000, Math.round(Math.cos(a) * 1000) / 1000] as [number, number, number], view: "head" };
    });
  }
  /**
   * Fits a held prop to the body (a phone at the ear, a cigarette at the mouth): its contact points
   * (`kit.props[kind].points`) on anchors of the rig (`ear`, `mouth`…), following the head every
   * frame; the hand holds it by its `grip` point. Back in the hand at `until`.
   */
  use(actor: string, prop: string, fit: Record<string, string | number>, at: number, until: number | undefined, hands = true) {
    const list = this.fitList(actor, prop, fit, "use");
    if (!list) return;
    if (!hands) {
      // Hung on the body (a cigarette on the lips): fitted to the anchors, no hand, until taken.
      this.push({ at: this.t(at), action: "release", actor, prop });
      this.push({ at: this.t(at), action: "grab", actor, prop, anchor: list.find((f) => "anchor" in f)!.anchor as string, fit: list });
      this.hung.set(prop, { actor, fit });
      this.lastHang.set(prop, fit);
      this.endCarry(prop, at);
      return;
    }
    until ??= at + 2;
    const pdef = this.kit.props[this.propKinds.get(prop) ?? ""];
    const points = pdef?.points ?? {};
    // A 2.5D rig brings the holding hand up in 3D (no 2D swing of the arm, which in 3D goes round
    // the front); the prop fits when the hand gets there.
    const first = Object.values(fit).find((a): a is string => typeof a === "string");
    const p0 = first ? this.point3d(actor, first) : undefined;
    const fitAt = p0 ? at + 0.3 : at;
    const t0 = this.t(fitAt), t1 = this.t(until);
    this.hung.delete(prop);
    this.push({ at: t0, action: "release", actor, prop });
    this.push({ at: t0, action: "grab", actor, prop, anchor: this.hand(prop).anchor, fit: list });
    if (p0) {
      // The hand goes to where the grip is when the prop sits there: along the prop's axis from the
      // point on the body (in the 3D direction its fit gives), so the arm reaches it from below, in
      // 3D — no 2D reach, whose arm would cross the face.
      const dirFit = list.find((f) => "dir" in f) as { dir: [number, number, number] } | undefined;
      const firstPt = list[0].point as [number, number], second = list[1]?.point as [number, number] | undefined;
      const grip = (points.grip ?? firstPt) as [number, number];
      const s = this.scaleOf(actor);
      let target: [number, number, number];
      if (dirFit && second) {
        const ax = [second[0] - firstPt[0], second[1] - firstPt[1]], al = Math.hypot(ax[0], ax[1]) || 1;
        const along = ((grip[0] - firstPt[0]) * ax[0] + (grip[1] - firstPt[1]) * ax[1]) / al / s;
        const d = dirFit.dir, dl = Math.hypot(...d) || 1;
        target = [p0[0] + (d[0] / dl) * along, p0[1] + (d[1] / dl) * along + 4, p0[2] + (d[2] / dl) * along];
      } else {
        const ear = this.point3d(actor, "ear"), mouth = this.point3d(actor, "mouth");
        const d = ear && mouth ? Math.hypot(ear[0] - mouth[0], ear[1] - mouth[1], ear[2] - mouth[2]) : 40;
        target = first === "ear" && mouth ? [p0[0] + (mouth[0] - p0[0]) * 0.45, p0[1] + d * 0.3, p0[2] + (mouth[2] - p0[2]) * 0.45] : [p0[0], p0[1] + d * 0.3, p0[2] + d * 0.35];
      }
      const side = this.hand(prop).side as "F" | "B";
      this.arm3d(actor, target, fitAt, 0.4, side);
      this.armRest(actor, until, 0.45, side);
      this.armBusy.push({ actor, side, t0: fitAt, t1: until });
      this.inUse.set(prop, { actor, fit: list as Record<string, unknown>[], target, until });
      if (this.hasPart(actor, `hand${side}`)) this.set(actor, `parts.hand${side}.variant`, "grip", fitAt - 0.1);
    } else if (this.hasChain(actor, "handF")) {
      // The hand holds it by its grip, the elbow low and forward (the forearm along the face).
      this.push({ at: t0, actor, action: "reach", chain: "handF", target: { prop, point: points.grip ?? [0, 0], from: pdef?.gripFrom ?? 70 }, duration: 0.3 });
      if (this.hasPart(actor, "handF")) this.set(actor, "parts.handF.variant", "grip", at);
      this.push({ at: t1, actor, action: "reach", chain: "handF", target: null, duration: 0.3 });
    }
    this.push({ at: t1, action: "release", actor, prop });
    // Back into the holding hand — the one holding it then (a turn round in between swaps hands):
    // settled when the block is built.
    const hang = this.hangOf(prop);
    const back: Action = { at: t1, action: "grab", actor, prop, anchor: this.hand(prop).anchor, ...(hang ? { hang: { ...hang } } : {}) };
    this.push(back);
    this.regrabs.push({ action: back, prop, t: until });
  }
  /**
   * A 2.5D rig's near arm (F) reached in 3D to a body-space point, arriving at `at` after `dur`
   * (the elbow down and out). Returns false for other rigs.
   */
  private arm3d(actor: string, target: [number, number, number], at: number, dur: number, side: "F" | "B" = "F", final?: Rig3dValues): boolean {
    const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
    if (!doc?.rig3d?.bones?.[`arm${side}1`] || !doc.rig3d.bones[`arm${side}2`]) return false;
    // One motion of an arm at a time: this one takes over while it lasts.
    this.cutArm(actor, side, at - dur, at);
    this.armBusy.push({ actor, side, t0: at - dur, t1: at });
    const pose = this.pose3d.get(actor) ?? {};
    const pole: [number, number, number] = [side === "F" ? -0.5 : 0.5, 1, -0.25];
    // Each pose solved near the one before (no jump to an equivalent way of turning the shoulder).
    let guess = this.armNow(actor, side, at - dur);
    const solve = (p: [number, number, number]) => (guess = reach3d(doc, `arm${side}1`, `arm${side}2`, p, pose, pole, guess));
    const apply = (v: Rig3dValues, t: number, d: number, ease: string) => {
      this.inArc = true;
      for (const [b, val] of Object.entries(v)) for (const [k, x] of Object.entries(val)) this.set(actor, `bones.${b}.${k}`, x!, t, d, ease);
      this.inArc = false;
    };
    // The hand travels from where it is along an arc in front of the body (the arm swings round the
    // front, never through the chest): in-betweens solved again, not angles blended.
    const from = rig3dPose(doc, { ...pose, ...guess })[`arm${side}2`]?.to;
    const dist = from ? Math.hypot(target[0] - from[0], target[1] - from[1], target[2] - from[2]) : 0;
    if (from && dur > 0 && dist > 10) {
      const n = 3;
      const start = guess;
      for (let i = 1; i <= n; i++) {
        const u = i / (n + 1), bulge = Math.sin(u * Math.PI) * dist * 0.25;
        const p: [number, number, number] = [from[0] + (target[0] - from[0]) * u, from[1] + (target[1] - from[1]) * u, from[2] + (target[2] - from[2]) * u + bulge];
        // (Towards a known pose — back to rest, into a clip's first pose — the angles turn the short
        // way to it, continuously; towards a free target the hand's arc is solved.)
        apply(final ? blendValues(start, final, u) : solve(p), at - dur + (dur * (i - 1)) / (n + 1), dur / (n + 1), i === 1 ? "easeIn" : "linear");
      }
      apply(final ?? solve(target), at - dur / (n + 1), dur / (n + 1), "easeOut");
    } else apply(final ?? solve(target), at - dur, dur, "easeInOut");
    return true;
  }
  /**
   * Drops an arm's moves planned while a new one lasts (it takes over; one under way when it starts
   * turns into it smoothly).
   */
  private cutArm(actor: string, side: "F" | "B", from: number, until = Infinity) {
    // The same window for the script and the angle history: every move starting in [from, until).
    const t = this.t(from), u = until === Infinity ? Infinity : this.t(until);
    const re = new RegExp(`^bones\\.arm${side}[12]\\.(rotation|turn|spread)$`);
    for (let i = this.script.length - 1; i >= 0; i--) {
      const a = this.script[i] as { action: string; actor?: string; channel?: string; at: number; duration?: number };
      if (a.action !== "set" || a.actor !== actor || !a.channel || !re.test(a.channel)) continue;
      // (A move under way when this one starts is taken over smoothly by the scene.)
      if (a.at >= t - 1e-6 && a.at < u - 1e-6) this.script.splice(i, 1);
    }
    for (const [k, hist] of this.angles) if (k.startsWith(`${actor}|bones.arm${side}`)) this.angles.set(k, hist.filter((h) => !(h[2] >= from - 1e-6 && h[2] < until - 1e-6)));
  }
  /** A 2.5D rig's arm channels as last set by a moment (else at rest). */
  private armNow(actor: string, side: "F" | "B", t: number): Rig3dValues {
    const out: Rig3dValues = {};
    for (const b of [`arm${side}1`, `arm${side}2`]) {
      const rest = this.restArms.get(actor)?.[b] ?? {};
      const v: Record<string, number> = {};
      for (const k of ["rotation", "turn", "spread"] as const) {
        const hist = (this.angles.get(`${actor}|bones.${b}.${k}`) ?? []).filter((h) => h[0] <= t + 1e-6).sort((a, c) => a[0] - c[0]);
        v[k] = hist.length ? hist[hist.length - 1][1] : (rest[k] ?? 0);
      }
      out[b] = v;
    }
    return out;
  }
  /** The near arm back to where it rests (on the knees, on the floor behind… or hanging). */
  private armRest(actor: string, at: number, dur: number, side: "F" | "B" = "F") {
    const zero = { rotation: 0, spread: 0, turn: 0 };
    const rest = this.restArms.get(actor) ?? {};
    const final: Rig3dValues = Object.fromEntries([`arm${side}1`, `arm${side}2`].map((b) => [b, { ...zero, ...(rest[b] ?? {}) }]));
    // Back along the same kind of arc as it came (where the hand rests: the tip of the arm at rest).
    const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
    const hand = doc?.rig3d ? rig3dPose(doc, { ...(this.pose3d.get(actor) ?? {}), ...final })[`arm${side}2`]?.to : undefined;
    if (hand && this.arm3d(actor, hand, at + dur, dur, side, final)) return;
    for (const [b, v] of Object.entries(final)) for (const [k, x] of Object.entries(v)) this.set(actor, `bones.${b}.${k}`, x!, at, dur, "easeInOut");
  }
  /** A 3D point of the rig (`rig3d.points`) in the actor's current pose. */
  private point3d(actor: string, name: string) {
    const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
    return doc?.rig3d ? rig3dPoint(doc, this.pose3d.get(actor) ?? {}, name) : undefined;
  }
  /**
   * How a prop is held in the hand: by its `grip` (else a third of the way from the point that sat on
   * the body to the other one), standing up — the free end (the other point of its fit) upward.
   */
  private handHold(prop: string): { grip?: [number, number]; up?: [number, number] } {
    const points = this.kit.props[this.propKinds.get(prop) ?? ""]?.points ?? {};
    const fit = this.lastHang.get(prop);
    const keys = fit ? Object.keys(fit) : [];
    const on = keys[0] ? points[keys[0]] : undefined;
    const free = keys[1] ? points[keys[1]] : Object.entries(points).find(([k]) => k !== "grip" && k !== keys[0])?.[1];
    const grip = points.grip ?? (on && free ? ([on[0] + (free[0] - on[0]) * 0.3, on[1] + (free[1] - on[1]) * 0.3] as [number, number]) : on);
    return { grip, up: free ?? on };
  }
  /** Held in the hand by its grip, standing up between the fingers. */
  private inHand(actor: string, prop: string, at: number) {
    // A hung prop is held up hanging from the near hand (a lantern raised in front of the chest).
    if (this.hangOf(prop)) {
      this.switchHand(actor, prop, "F", at);
      if (this.hasPart(actor, "handF")) this.set(actor, "parts.handF.variant", "grip", at - 0.15);
      return;
    }
    const { grip, up } = this.handHold(prop);
    this.push({ at: this.t(at), action: "release", actor, prop });
    this.push({ at: this.t(at), action: "grab", actor, prop, anchor: "hand", ...(grip ? { fit: [{ point: grip, anchor: "hand" }, ...(up ? [{ point: up, angle: -90, fixed: true }] : [])] } : {}) });
    if (this.hasPart(actor, "handF")) this.set(actor, "parts.handF.variant", "grip", at - 0.15);
  }
  /**
   * Takes a prop hung on the body (a cigarette from the lips): the near hand goes to it, takes it by
   * its grip and brings it in front of the chest, standing between the fingers.
   */
  take(actor: string, prop: string, at: number) {
    const h = this.hung.get(prop);
    if (!h || h.actor !== actor) return this.issue("error", `${actor} cannot take "${prop}": it is not on ${actor}'s body (put it there with use … hands: false)`);
    const anchor = Object.values(h.fit).find((a): a is string => typeof a === "string")!;
    const where = this.point3d(actor, anchor);
    if (where) this.arm3d(actor, [where[0], where[1], where[2] + 4], at, 0.35);
    this.hung.delete(prop);
    this.inHand(actor, prop, at);
    const chest = this.point3d(actor, "chest");
    if (chest) this.arm3d(actor, chest, at + 0.45, 0.45);
  }
  /** Holds a prop up in front of the chest (taking it from the body first if it hangs there) until `until`. */
  holdProp(actor: string, prop: string, at: number, until?: number) {
    if (this.hung.get(prop)?.actor === actor) this.take(actor, prop, at);
    else {
      if (!this.propStates.get(prop)?.heldBy.some((x) => x.actor === actor && x.t1 === Infinity)) return this.issue("error", `${actor} cannot hold "${prop}": not holding it (pick it up first, or heldBy)`);
      this.inHand(actor, prop, at);
      const chest = this.point3d(actor, "chest");
      if (chest) this.arm3d(actor, chest, at + 0.4, 0.4);
    }
    if (until !== undefined) this.armRest(actor, until, 0.45);
  }
  /** Puts a held prop back where it hung on the body (the lips) and the arm back to rest. */
  putBack(actor: string, prop: string, at: number) {
    const fit = this.lastHang.get(prop);
    if (!fit) return this.issue("error", `${actor} cannot put "${prop}" back: it never hung on the body (use … hands: false)`);
    const anchor = Object.values(fit).find((a): a is string => typeof a === "string")!;
    const where = this.point3d(actor, anchor);
    if (where) this.arm3d(actor, [where[0], where[1], where[2] + 4], at, 0.4);
    this.use(actor, prop, fit, at, undefined, false);
    this.armRest(actor, at + 0.05, 0.45);
    if (this.hasPart(actor, "handF")) this.set(actor, "parts.handF.variant", null, at + 0.1);
  }
  /** The phone / smoke / drink gestures with a held prop that has contact points: `use` it. */
  private useForGesture(actor: string, clip: string, at: number, until?: number) {
    // Drinking: the lip at the mouth, the bottom up and forward (it turns as the head tips back).
    const fits: Record<string, [Record<string, string | number>, number]> = {
      // The phone along the jaw: the earpiece on the ear, the mouthpiece down and forward.
      phone: [{ ear: "ear", mouth: 62 }, 3],
      smoke: [{ tip: "mouth" }, 1.3],
      drink: [{ lip: "mouth", bottom: -38 }, 1.8],
    };
    const f = fits[clip];
    const prop = f && this.heldProp(actor, at);
    if (!f || !prop) return false;
    const points = this.kit.props[this.propKinds.get(prop) ?? ""]?.points ?? {};
    const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, unknown>;
    const fit = Object.fromEntries(Object.entries(f[0]).filter(([pt, an]) => points[pt] && (typeof an === "number" || anchors[an])));
    if (!Object.keys(fit).length) return false;
    // The arm comes up with the clip (the head tips back to drink), then the prop fits. A 2.5D rig's
    // arm comes up in 3D instead (`use`): the clip's 2D arm swing would go round the front.
    if (!this.is3d(actor)) this.play(actor, clip, at - 0.1, until ? until - at + 0.1 : undefined);
    this.use(actor, prop, fit, at + 0.25, until ?? at + f[1]);
    return true;
  }
  release(prop: string, abs: number) {
    const st = this.propStates.get(prop);
    if (!st) return;
    const h = st.heldBy.find((h) => h.t1 === Infinity);
    if (!h) return;
    h.t1 = abs;
    this.endCarry(prop, abs);
    this.push({ at: this.t(abs), action: "release", actor: h.actor, prop });
  }
  /** Hand position of an actor (scene space) while playing a clip at clip time `ct`. */
  private handIn(actor: string, clip: string, ct: number): [number, number] {
    const doc = this.kit.characters[this.characterOf(actor)];
    const probe: SceneDoc = {
      format: "toon-scene", version: 1, width: 100, height: 100, fps: 30, duration: 4,
      characters: { c: "c" }, actors: [{ id: "a", character: "c", x: 0, y: 0, scale: 1 }],
      script: [
        { at: 0, actor: "a", action: "play", clip, loop: true, fadeIn: 0 },
        { at: 0, actor: "a", action: "set", channel: "behaviors.breathe.mix", value: 0 },
      ],
    } as unknown as SceneDoc;
    try {
      const p = anchorPosition(compileScene(probe, { characters: { c: doc } }), "a", "hand", ct);
      return [p[0], p[1]];
    } catch {
      const h = this.member(actor)?.rig.hand.F ?? [20, -70];
      return [h[0], h[1]];
    }
  }

  // -------------------------------------------------- beats
  beat(b: Beat) {
    const at = this.when(b);
    const until = b.until ? this.when(b.until) : undefined;
    const all = (b.who === undefined ? [] : Array.isArray(b.who) ? b.who : [b.who]) as string[];
    // The camera can frame anything in the scene (cast, fixtures, vehicles, props); the other
    // actions are for the cast present in the block.
    const valid = b.do === "camera" ? [...this.actors.map((a) => a.id as string), ...this.propStates.keys(), ...this.photoSpots.keys()] : b.do === "wear" ? [...this.present, ...this.vehicleOf.keys(), ...this.furnitureOf.keys()] : this.present;
    for (const w of all) {
      if (valid.includes(w)) continue;
      const known = b.do === "camera" || this.kit.cast[w] ? "" : " and not in the kit";
      this.issue("error", `line ${b.line} "${b.do}": "${w}" is not in block "${this.block.id}"${known}${closest(w, valid)}`);
    }
    const who = all.filter((w) => valid.includes(w));
    if (all.length && !who.length) return;
    const one = who[0];
    for (const key of ["prop"] as const)
      if (b[key] !== undefined && !this.propStates.has(b[key] as string))
        return this.issue("error", `line ${b.line} "${b.do}": unknown prop "${String(b[key])}"${closest(String(b[key]), [...this.propStates.keys()])}`);
    switch (b.do) {
      case "walk":
      case "run": {
        // Several going to the same place stand side by side around it (left → right order kept).
        const dest = new Map<string, number>();
        if (who.length > 1) {
          const centre = this.placeX(b.to as Place, at, who[0]);
          const order = [...who].sort((a, b) => this.xAt(a, at) - this.xAt(b, at));
          const right = centre >= order.reduce((s, w) => s + this.xAt(w, at), 0) / order.length;
          const xs = [0];
          for (let i = 1; i < order.length; i++) xs.push(xs[i - 1] + this.pairGap(order[i - 1], order[i], right, right));
          const mid = (xs[0] + xs[xs.length - 1]) / 2;
          order.forEach((w, i) => dest.set(w, centre - mid + xs[i]));
        }
        for (const w of who) {
          const x = dest.get(w) ?? this.placeX(b.to as Place, at, w);
          this.walk(w, x, at, Math.abs(x - this.xAt(w, at)) / this.speedOf(w, b.do), { clip: b.do, ...(until !== undefined ? { until } : {}) });
        }
        break;
      }
      case "enter":
        // The first entrance of an actor is staged with the cast; a later one (back in after an
        // `exit`) comes in again, to `to` (default: where they stood before leaving).
        for (const w of who) {
          if (this.placedEnters.get(b)?.has(w)) continue;
          const gone = [...this.walks].filter((k) => k.actor === w && k.t1 <= at + 1e-6).sort((p, q) => p.t1 - q.t1).pop();
          const x = b.to !== undefined ? this.placeX(b.to as Place, at, w) : (gone?.x0 ?? this.x0[w] ?? this.mark("center").x);
          this.entrance(w, x, this.enterSpec(b), at, false);
        }
        break;
      case "exit": {
        for (const w of who) {
          // Out beyond the set's edge (past what any camera on it shows).
          const W = this.kit.width ?? 1920, [bx0, , bx1] = this.setDef.bounds ?? [-400, 0, W + 400, 0];
          const half = ((this.member(w)?.rig.extent.front ?? 100) + 60) * this.scaleOf(w);
          const x = b.to === "left" ? Math.min(-500, bx0) - half : Math.max(W + 500, bx1) + half;
          this.walk(w, x, at, Math.abs(x - this.xAt(w, at)) / this.speedOf(w, b.run ? "run" : "walk"), { clip: b.run ? "run" : "walk" });
        }
        break;
      }
      case "face":
        for (const w of who) this.face(w, b.direction === "left" ? "left" : "right", at);
        break;
      case "look": {
        // An actor, a prop, a set mark (looked at at its height, or the horizon) or null.
        const tg = b.target as string | null | undefined;
        const mk = typeof tg === "string" && !this.actors.some((a) => a.id === tg) && !this.propStates.has(tg) && !tg.match(/^[a-z]+\d+$/) ? this.setDef.marks[tg] ?? (tg === "left" || tg === "right" ? this.mark(tg) : undefined) : undefined;
        const target = mk ? [mk.x, mk.y ?? this.setDef.ground.near - 180] : (tg ?? null);
        for (const w of who) this.push({ at: this.t(at), actor: w, action: "lookAt", target });
        break;
      }
      case "emotion":
        for (const w of who.filter((w) => this.hasControl(w, "emotion") && this.stagedEmotion(w, b.value))) this.push({ at: this.t(at), actor: w, action: "pose", control: "emotion", value: b.value, duration: 0.35 });
        break;
      case "mount":
        for (const w of who) this.mountOn(w, b.vehicle as string, at);
        break;
      case "dismount":
        for (const w of who) this.dismount(w, at);
        break;
      case "ride":
        for (const w of who) this.ride(w, b, at, until);
        break;
      case "fall":
        for (const w of who) this.fallDown(w, at, (b.side ?? b.dir) === "front" ? "front" : "back");
        break;
      case "sit":
        for (const w of who) this.sit(w, (b.on as string | undefined) ?? null, at, b.view as string | undefined, { legs: b.legs as string | undefined, hands: b.hands as "knees" | "lap" | undefined });
        break;
      case "lie":
        for (const w of who) this.lie(w, (b.on as string | undefined) ?? null, at);
        break;
      case "sleep":
        for (const w of who) this.lie(w, (b.on as string | undefined) ?? null, at, true);
        break;
      case "getUp":
        for (const w of who) this.getUp(w, at);
        break;
      case "fly":
        if (b.prop) this.flyProp(b.prop as string, (b.path ?? [b.to]) as (Place | [number, number])[], at, until, { bob: b.bob as number | undefined, sway: b.sway as number | undefined, hang: !!b.hang });
        else for (const w of who) this.fly(w, b.to as Place | "offLeft" | "offRight" | "up", at, until);
        break;
      case "snap":
        this.snap(b.prop as string, at);
        break;
      case "dropOn":
        if (one) this.dropOn(b.prop as string, one, at);
        break;
      case "wear": {
        // { wear: { control: pose } } or the shorthand { control, value }.
        const items = (b.wear as Record<string, string> | undefined) ?? (b.control ? { [b.control as string]: b.value as string } : {});
        if (!Object.keys(items).length) this.issue("error", `line ${b.line}: "wear" needs \`wear: { control: pose }\``);
        for (const w of who) this.wear(w, items, at);
        break;
      }
      case "gesture":
        for (const w of who) {
          // Phone, smoke, drink with a held prop that has contact points: fitted to the body.
          if (this.useForGesture(w, b.clip as string, at, until)) continue;
          // Seated on a 2.5D rig the arms are set by the sit (a clip cannot move them): its arm keys
          // are played as moves of the arms instead.
          if (this.is3d(w) && this.pose3d.has(w) && this.gestureSeated(w, b.clip as string, at, until)) continue;
          // Standing on a 2.5D rig: the clip moves the arms (its angles add to the 3D poses, so those
          // are held at rest meanwhile, and nothing else moves those arms).
          if (this.is3d(w)) this.clearArms(w, b.clip as string, at, until);
          const fg = FRONT_GESTURES[b.clip as string];
          // From the front, these are hand positions (resolved on the posed face after staging).
          if (fg && this.viewAt(w, at) === "front") this.pendingGestures.push({ actor: w, clip: b.clip as string, at, until: until ?? at + fg.hold });
          else {
            this.play(w, b.clip as string, at - 0.1, until ? until - at + 0.1 : undefined);
            if (b.clip === "jump") this.sfx("jump", at);
          }
        }
        break;
      case "hands":
        for (const w of who) this.handsOn(w, b.on as string, at);
        break;
      case "hit":
        if (one) this.hit(one, b.target as string, at, { ko: !!b.ko, until });
        break;
      case "give":
        if (one) this.give(one, b.to as string, b.prop as string, at);
        break;
      case "highFive":
        if (who.length === 2) this.highFive(who[0], who[1], at);
        else this.issue("error", `line ${b.line} "highFive": needs two people in "who"`);
        break;
      case "hug":
        if (who.length === 2) this.hug(who[0], who[1], at, until ?? at + 1.8);
        else this.issue("error", `line ${b.line} "hug": needs two people in "who"`);
        break;
      case "carry":
        if (one) this.carry(one, b.target as string, at, until);
        break;
      case "cradle":
        if (one) this.cradle(one, b.target as string, at, until);
        break;
      case "hide":
        for (const w of who) this.hide(w, b.behind as string, at, until);
        break;
      case "use":
        if (one) this.use(one, b.prop as string, (b.at ?? {}) as Record<string, string>, at, until, b.hands !== false);
        break;
      case "take":
        // With a prop: taken from where it hangs; without: a (double) take, a reaction.
        if (b.prop !== undefined) {
          if (one) this.take(one, b.prop as string, at);
        } else for (const w of who) this.reaction(w, at, { double: !!b.double, target: b.target, line: b.line });
        break;
      case "putBack":
        if (one) this.putBack(one, b.prop as string, at);
        break;
      case "peek":
        for (const w of who) this.peek(w, at, until);
        break;
      case "sound": {
        // A sound of the kit by name, or a file.
        const name = (b.name ?? b.src) as string | undefined;
        if (!name) this.issue("error", `line ${b.line}: "sound" needs a "name" (kit sound) or a "src"`);
        else if (this.kit.sounds?.[name]) this.sfx(name, at);
        else if (b.src) this.push({ at: this.t(at), action: "sound", audio: b.src as string, ...(b.volume !== undefined ? { volume: b.volume } : {}) });
        else this.issue("error", `line ${b.line}: unknown sound "${name}"${closest(name, Object.keys(this.kit.sounds ?? {}))}`);
        break;
      }
      case "fx":
        // At someone, at a prop (following it), at a scene point [x, y], or at a mark.
        if (one) this.push({ at: this.t(at - 0.05), action: "fx", type: b.type, actor: one, ...(b.type === "dust" ? { anchor: "origin" } : {}) });
        else if (b.prop) this.push({ at: this.t(at - 0.05), action: "fx", type: b.type, prop: b.prop, scale: (b.scale as number | undefined) ?? 1.2 });
        else if (Array.isArray(b.at)) this.push({ at: this.t(at - 0.05), action: "fx", type: b.type, x: (b.at as number[])[0], y: (b.at as number[])[1], scale: (b.scale as number | undefined) ?? 1.4 });
        else {
          // At a mark: at its height when it has one (a place on the far ground, a window), else in
          // the air above the near ground.
          const place = (b.at as Place | undefined) ?? "center";
          const y = this.markOf(place)?.y ?? this.setDef.ground.near - Math.round((this.kit.height ?? 1080) * 0.48);
          this.push({ at: this.t(at - 0.05), action: "fx", type: b.type, x: this.placeX(place, at), y, scale: (b.scale as number | undefined) ?? 1.4 });
        }
        break;
      case "view":
        for (const w of who) this.view(w, b.value as string, at);
        break;
      case "hold":
        // With a prop: held up in front of the chest; without: two people holding hands.
        if (b.prop) {
          if (one) this.holdProp(one, b.prop as string, at, until);
        } else this.hold(who, at, (b.view as "profile" | "back") ?? "profile");
        break;
      case "release": {
        // Whoever held their hand lets go too, and steps back with them.
        const freed = new Set(who);
        for (const w of who) for (const p of this.releaseHands(w, at)) freed.add(p);
        this.stepApart([...freed], at);
        break;
      }
      case "cross":
        this.cross(who, b.to as string, at, until ?? at + 8);
        break;
      case "pick": {
        const prop = b.prop as string;
        const px = this.propX(prop, at);
        let t = at;
        if (Math.abs(px - this.xAt(one, at)) > 60 * this.scaleOf(one)) {
          // Walks over beforehand (as far as the block allows: else the grab waits for the arrival).
          const side = px > this.xAt(one, at) ? -1 : 1;
          const dur = Math.abs(px + side * 50 - this.xAt(one, at)) / this.speedOf(one, "walk");
          t = Math.max(at, this.walk(one, px + side * 50, at - dur, dur));
        }
        this.grab(one, prop, t);
        break;
      }
      case "drop": {
        const prop = b.prop as string;
        // Put down in front (the way they face).
        const x = this.xAt(one, at) + (this.facing(one, at) ? 1 : -1) * 60 * this.scaleOf(one);
        this.release(prop, at);
        this.propKeys(prop, [[at, x, this.groundY(one, at) - this.propStates.get(prop)!.radius, 1]]);
        break;
      }
      case "throw":
        this.throwProp(one, b.prop as string, at, b.to as Place | undefined);
        break;
      case "roll":
        this.roll(b.prop as string, b.to as Place, at, until ?? at + 2.5);
        break;
      case "dribble":
        this.dribble(one, b.prop as string, at, until ?? at + 3);
        break;
      case "vehicle":
        this.vehicle(b, at);
        break;
      case "fixture":
        this.fixture(String(b.id), b.value, at);
        break;
      case "press":
        if (one) this.press(one, b, at, until);
        break;
      case "camera":
        {
          // A momentary move (a crash zoom, a whip pan, a shake) hands the picture back 2.5 s on, unless timed.
          const momentary = MOMENTARY_CAMERA.includes(b.type as string);
          const end = until ?? (b.duration !== undefined ? at + (b.duration as number) : momentary ? at + MOMENTARY_HOLD : at);
          this.camBeats.push([at, end, momentary]);
        }
        this.camera({ type: b.type as string, who: b.who as string[] | string, mark: b.mark as string | undefined, to: b.to as string | undefined, duration: until !== undefined ? until - at : (b.duration as number | undefined), amount: b.amount as number | undefined }, at);
        break;
      case "light": {
        const d = r3(until ? until - at : 2);
        const mood = b.mood ? MOODS[b.mood as string] : undefined;
        if (b.mood && !mood) this.issue("error", `unknown light mood "${String(b.mood)}"${closest(String(b.mood), Object.keys(MOODS))}`);
        if (mood) {
          // A light change right at the start of the block is the block's mood, not a transition.
          this.applyMood(b.mood as string, at, at - this.t0 < 0.3 ? 0 : d);
        } else this.push({ at: this.t(at), action: "light", channel: b.channel, value: b.value, duration: d });
        break;
      }
      default:
        this.issue("error", `line ${b.line}: unknown action "${b.do}"${closest(b.do, ACTIONS)}`);
    }
  }

  /** The clip each fixture last played by a `fixture` beat (it holds its end until the next one). */
  private fixtureClips = new Map<string, Action>();
  /**
   * Changes a set fixture: a clip of its rig named like the value (`open`, `close`, `slide`…) plays
   * once from that moment and holds its last pose until the next clip of that fixture (or the end of
   * the block); any other value sets its channel (a traffic light's `red`).
   */
  fixture(id: string, value: unknown, at: number) {
    const f = this.setDef.fixtures?.find((x) => x.id === id);
    if (!f) return this.issue("error", `unknown fixture "${id}"${closest(id, (this.setDef.fixtures ?? []).map((x) => x.id))}`);
    const clips = (this.kit.characters[f.character]?.clips ?? {}) as Record<string, unknown>;
    if (typeof value === "string" && clips[value]) {
      const t = this.t(at), fade = 0.15;
      // The clip before it ends as this one comes in (a short cross-fade from its held end pose).
      const prev = this.fixtureClips.get(f.id);
      if (prev) Object.assign(prev, { duration: r3(Math.max(0.05, t + fade - prev.at)), fadeOut: fade });
      // (A long instance: the scene holds a clip played once on its last pose while it lasts.)
      const play: Action = { at: t, actor: f.id, action: "play", clip: value, loop: false, duration: r3(Math.max(0.1, this.t1 - this.t0 - t)), fadeIn: prev ? fade : 0.05, fadeOut: 0, layer: 1 };
      this.push(play);
      this.fixtureClips.set(f.id, play);
      return;
    }
    this.set(f.id, f.channel ?? "parts.light.variant", value, at);
  }
  /**
   * Presses something (a doorbell, a lift button, an intercom, a switch on a prop): walks within the
   * arm's real reach of it if needed (the rig's shoulder and arm length) — on the side they come from,
   * facing the way they go, then facing it — reaches a free hand to it (a
   * fixture's or furniture's anchor named in `at` ("bell.high"), else its `press`, `button` or `top`
   * anchor; a prop's `grip` or first point), pushes in (0.12 s), holds (0.1 s, or until `until`), comes back
   * (0.2 s) and lets go. With `value`, the fixture changes at the press (a doorbell lights up).
   */
  press(actor: string, b: Beat, at: number, until?: number) {
    const spec = typeof b.at === "string" ? b.at : "";
    const [id, named] = spec.includes(".") ? [spec.slice(0, spec.indexOf(".")), spec.slice(spec.indexOf(".") + 1)] : [spec, undefined];
    const fixtures = (this.setDef.fixtures ?? []).map((f) => f.id);
    const rigs = [...fixtures, ...this.furnitureOf.keys()];
    const known = [...rigs, ...this.propStates.keys()];
    if (!known.includes(id)) return this.issue("error", `line ${b.line} "press": ${actor} cannot press "${spec}": no fixture, furniture or prop with that id${closest(id, known)}`);
    if (b.value !== undefined && !fixtures.includes(id)) this.issue("error", `line ${b.line} "press": "${id}" is not a set fixture: \`value\` changes a fixture (the press still happens)`);
    const s = this.scaleOf(actor), rig = this.member(actor)?.rig;
    // Where the finger goes (scene px), and the reach target (a rig's anchor, followed; a prop's point; a scene point).
    let point: [number, number], target: unknown;
    if (rigs.includes(id)) {
      const anchors = (this.kit.characters[this.characterOf(id)]?.anchors ?? {}) as Record<string, unknown>;
      if (named && !anchors[named]) return this.issue("error", `line ${b.line} "press": "${id}" has no anchor "${named}"${closest(named, Object.keys(anchors))}`);
      const anchor = named ?? ["press", "button", "top"].find((n) => anchors[n]);
      const p = anchor ? this.placedAnchor(id, anchor) : undefined;
      if (anchor && p) [point, target] = [p, { actor: id, anchor }];
      else {
        // No anchor to press: the top of its drawing, in the middle.
        const x = this.xAt(id, at), top = this.drawnTop(id, x);
        point = [x, Number.isFinite(top) ? top : this.setDef.ground.near - 100];
        target = [Math.round(point[0]), Math.round(point[1])];
      }
    } else {
      if (named) this.issue("warning", `line ${b.line} "press": a prop has no anchors ("${named}" ignored): its grip is pressed`);
      const pts = this.kit.props[this.propKinds.get(id) ?? ""]?.points ?? {};
      const pt = pts.grip ?? Object.values(pts)[0];
      point = [this.propX(id, at) + (pt?.[0] ?? 0), this.propY(id, at) + (pt?.[1] ?? 0)];
      target = pt ? { prop: id, point: pt } : [Math.round(point[0]), Math.round(point[1])];
    }
    // Where they press from: the side they come from (once any walk under way has arrived), facing it.
    const settle = Math.max(at, ...this.walks.filter((w) => w.actor === actor && w.t0 < at).map((w) => w.t1));
    const x0 = this.xAt(actor, settle);
    const from = x0 <= point[0] ? -1 : 1;
    const right = from < 0;
    // The hand: the one asked for, else a free one after they turn to it (the near one first).
    const side: "F" | "B" = b.hand === "F" || b.hand === "B" ? b.hand : this.pressHand(actor, settle, right, spec);
    const chain = `hand${side}`;
    if (!this.hasChain(actor, chain)) return this.issue("error", `line ${b.line} "press": ${actor} has no IK chain "${chain}" to reach with`);
    // Within the arm's real reach: the shoulder (the rig's, at their scale, over the ground) at most
    // 0.9 arm lengths from the point — sideways up to 0.7 of it, nearer when the point is high.
    const L = (rig?.armLength?.[side] ?? 80) * s, reachLen = 0.9 * L;
    const sh = (rig?.shoulder?.[side] ?? [0, -110]) as [number, number];
    const shoulderDx = (right ? 1 : -1) * sh[0] * s;
    const shoulderY = this.groundY(actor, settle) + sh[1] * s;
    const dy = point[1] - shoulderY;
    const over = Math.abs(dy) - reachLen;
    if (dy < 0 && over > 0) this.issue("warning", `line ${b.line} "press": "${spec}" is ${Math.round(over)} px above ${actor}'s reach: they reach up as far as they can`);
    const most = over > 0 ? 0.4 * L : Math.sqrt(reachLen * reachLen - dy * dy);
    const d = over > 0 ? 0.25 * L : Math.min(most, 0.7 * L);
    // (How far the point is in front of the shoulder now: already within reach, they only turn to it.)
    const ahead = (point[0] - (x0 + shoulderDx)) * (right ? 1 : -1);
    const x = ahead >= 0 && ahead <= most ? x0 : point[0] + from * d - shoulderDx;
    const IN = 0.35, PUSH = 0.12, OUT = 0.2;
    let arrive = -Infinity;
    if (Math.abs(x - x0) > 1) {
      // Walks over beforehand when the block has the time (else the press waits for the arrival),
      // facing the way they go; the walk turns them, and they turn to the point on arrival.
      const dur = Math.abs(x - x0) / this.speedOf(actor, "walk");
      arrive = this.walk(actor, x, at - IN - PUSH - dur, dur);
    }
    // The press itself on the beat's moment (the hand on its way before it), or as soon as they are there.
    const pressAt = Math.max(at, arrive + IN + PUSH, this.t0 + IN + PUSH);
    const contact = pressAt - PUSH;
    this.face(actor, right ? "right" : "left", Math.max(arrive, contact - IN - 0.05));
    const hold = until !== undefined ? Math.max(0.1, until - pressAt) : 0.1;
    // The push: past the point along the reach (from the shoulder), then back on it.
    const sx = this.xAt(actor, pressAt) + shoulderDx;
    const dx = point[0] - sx, dl = Math.hypot(dx, dy) || 1, depth = Math.max(4, L * 0.08);
    const pushed = [Math.round(point[0] + (dx / dl) * depth), Math.round(point[1] + (dy / dl) * depth)];
    this.reach(actor, chain, target, contact - IN, IN);
    this.reach(actor, chain, pushed, contact, PUSH);
    this.reach(actor, chain, target, pressAt + hold, OUT);
    this.reach(actor, chain, null, pressAt + hold + OUT, 0.35);
    this.armBusy.push({ actor, side, t0: contact - IN, t1: pressAt + hold + OUT + 0.35 });
    this.busy.push({ actor, t0: contact - IN, t1: pressAt + hold + OUT + 0.35 });
    if (this.hasPart(actor, chain) && this.hasPartVariant(actor, chain, "point")) {
      this.set(actor, `parts.${chain}.variant`, "point", contact - IN);
      this.set(actor, `parts.${chain}.variant`, null, pressAt + hold + OUT);
    }
    if (b.value !== undefined && fixtures.includes(id)) this.fixture(id, b.value, pressAt);
  }
  /**
   * The hand that presses, once turned to face the point (`right`): the near one, else the far one,
   * when it holds nothing (a hung prop included), holds nobody's hand and no beat moves its arm; both
   * taken, the near one (warned). A 2.5D rig turning round keeps its props in the same hand, which
   * becomes the other side of the drawing.
   */
  private pressHand(actor: string, abs: number, right: boolean, spec: string): "F" | "B" {
    const turns = this.is3d(actor) && this.facing(actor, abs) !== right;
    const now = (sd: "F" | "B"): "F" | "B" => (turns ? (sd === "F" ? "B" : "F") : sd);
    const free = (sd: "F" | "B") => this.handFree(actor, now(sd), abs) && !this.armBusy.some((b) => b.actor === actor && b.side === now(sd) && b.t0 < abs + 0.5 && b.t1 > abs - 0.6);
    const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, unknown>;
    if (free("F")) return "F";
    if (anchors.handB && this.hasChain(actor, "handB") && free("B")) return "B";
    this.issue("warning", `${actor} presses "${spec}" with the near hand although it is busy (holding something, holding someone's hand or in a gesture) and the other one is too`);
    return "F";
  }
  private hasPartVariant(actor: string, part: string, variant: string) {
    return !!((this.kit.characters[this.characterOf(actor)]?.parts ?? []) as { id: string; variants?: Record<string, unknown> }[]).find((p) => p.id === part)?.variants?.[variant];
  }

  /** The light mood now (and when it last changed): layers, lights and fixtures follow it. */
  private mood = "day";
  /**
   * Changes the light mood: colour grade and ambient darkness, layers and fixtures that belong to
   * some moods cross-fade, lights with `moods` switch on or off, time-of-day fixtures follow.
   */
  private applyMood(name: string, at: number, dur: number) {
    const mood = MOODS[name];
    if (!mood) return;
    const from = this.mood;
    this.mood = name;
    const t = this.t(at);
    const shows = (moods: string[] | undefined, m: string) => !moods || moods.includes(m);
    const fade = (key: string, a: boolean, b: boolean) => {
      if (a === b && this.tracks[key]) return;
      const keys = (this.tracks[key] ??= []) as [number, unknown][];
      if (dur > 0) keys.push([t, a ? 1 : 0], [r3(t + dur), b ? 1 : 0]);
      else keys.push([t, b ? 1 : 0]);
    };
    const layers = typeof this.setDef.layers === "function" ? this.setDef.layers() : this.setDef.layers;
    for (const l of layers) if (l.moods) fade(`layers.${l.id}.opacity`, shows(l.moods, from), shows(l.moods, name));
    for (const f of this.setDef.fixtures ?? []) if (f.moods) fade(`actors.${f.id}.opacity`, shows(f.moods, from), shows(f.moods, name));
    const lighting = this.setDef.lighting as { lights?: { id: string; intensity?: number; moods?: string[] }[] } | undefined;
    for (const l of lighting?.lights ?? []) {
      if (!l.moods) continue;
      const [a, b] = [shows(l.moods, from), shows(l.moods, name)];
      if (a === b && this.tracks[`lights.${l.id}.intensity`]) continue;
      const on = l.intensity ?? 1;
      const keys = (this.tracks[`lights.${l.id}.intensity`] ??= []) as [number, unknown][];
      if (dur > 0) keys.push([t, a ? on : 0], [r3(t + dur), b ? on : 0]);
      else keys.push([t, b ? on : 0]);
    }
    this.timeOfDay(name, at, dur, from === "");
    if (!this.setDef.lighting || (from === "" && name === "day")) return;
    this.push({ at: t, action: "light", channel: "lighting.grade.color", value: mood.grade, duration: dur });
    this.push({ at: t, action: "light", channel: "lighting.grade.opacity", value: mood.opacity, duration: dur });
    this.push({ at: t, action: "light", channel: "lighting.ambient.color", value: mood.ambient?.color ?? "#1c1f4a", duration: dur });
    this.push({ at: t, action: "light", channel: "lighting.ambient.opacity", value: mood.ambient?.opacity ?? 0, duration: dur });
  }

  /**
   * Set fixtures that show the time of day (a clock, a sun/moon dial…: rig `meta.timeOfDay`) follow
   * a light mood: their channel (the fixture's `channel`, default `parts.light.variant`) takes the
   * value `meta.timeOfDay.values[mood]`, else the mood's name when the switch has that variant
   * ("day" also finds "noon"), halfway through the light change.
   */
  private timeOfDay(mood: string, at: number, dur: number, start = false) {
    for (const f of this.setDef.fixtures ?? []) {
      // At the start, a fixture given a `value` keeps it.
      if (start && f.value) continue;
      const doc = this.kit.characters[f.character] as unknown as { meta?: { timeOfDay?: boolean | { values?: Record<string, string> } }; parts?: { id: string; variants?: Record<string, unknown> }[] } | undefined;
      const tod = doc?.meta?.timeOfDay;
      if (!tod) continue;
      const channel = f.channel ?? "parts.light.variant";
      const variants = Object.keys(doc?.parts?.find((p) => p.id === channel.split(".")[1])?.variants ?? {});
      const value = (typeof tod === "object" ? tod.values?.[mood] : undefined) ?? (variants.includes(mood) ? mood : mood === "day" && variants.includes("noon") ? "noon" : undefined);
      if (value) this.set(f.id, channel, value, at + dur / 2);
      else this.issue("warning", `fixture "${f.id}" shows the time of day but has nothing for "${mood}" (meta.timeOfDay.values or a "${mood}" variant)`);
    }
  }

  private propKeys(prop: string, keys: [number, number, number, number, number?][], ease = "sineInOut") {
    const st = this.propStates.get(prop);
    if (!st) return this.issue("error", `unknown prop "${prop}"`);
    for (const [abs, x, y, s, rot] of keys) {
      st.x.push([this.t(abs), Math.round(x), ease]);
      st.y.push([this.t(abs), Math.round(y), ease]);
      st.scale.push([this.t(abs), r3(s), ease]);
      if (rot !== undefined) st.rotation.push([this.t(abs), Math.round(rot), ease]);
    }
  }

  /** Throw up and land in front of the thrower (or at a place). */
  private throwProp(who: string, prop: string, at: number, to?: Place) {
    this.play(who, "toss", at - 0.4);
    const st = this.propStates.get(prop)!;
    const dir = this.facing(who, at) ? 1 : -1;
    const x0 = this.xAt(who, at) + dir * 80 * this.scaleOf(who);
    const x1 = to ? this.placeX(to, at) : x0 + dir * 30;
    const g = this.setDef.ground.near - st.radius;
    this.release(prop, at);
    const top = this.setDef.ground.near - (this.member(who)?.rig.height ?? 250) * this.scaleOf(who) - 140;
    const yk: Key[] = [[this.t(at), Math.round(g - 120)], [this.t(at + 0.6), Math.round(top), "easeOut"], [this.t(at + 1.3), Math.round(g), "easeIn"]];
    st.x.push([this.t(at), Math.round(x0)], [this.t(at + 1.3), Math.round(x1), "linear"]);
    st.y.push(...yk);
    st.scale.push([this.t(at), 1]);
  }

  /** Roll (with a couple of small bounces) to a place; crossing to the far ground if it is there. */
  private roll(prop: string, to: Place, at: number, until: number) {
    const st = this.propStates.get(prop);
    if (!st) return this.issue("error", `unknown prop "${prop}"`);
    const x0 = this.propX(prop, at);
    const x1 = this.placeX(to, at);
    const near = this.setDef.ground.near - st.radius;
    const markY = this.markOf(to)?.y;
    const far = markY !== undefined && this.setDef.ground.far !== undefined && Math.abs(markY - this.setDef.ground.far) < Math.abs(markY - this.setDef.ground.near);
    const ds = this.setDef.depthScale ?? 0.6;
    const T = Math.max(0.8, until - at);
    const keys: [number, number, number, number, number][] = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const e = 1 - (1 - u) ** 2;
      const x = x0 + (x1 - x0) * e;
      const depth = far ? Math.min(1, Math.max(0, (u - 0.25) / 0.6)) : 0;
      const s = 1 + (ds - 1) * depth;
      const ground = far ? near + ((this.setDef.ground.far! - st.radius * ds) - near) * depth : near;
      const hop = Math.abs(Math.sin(u * Math.PI * 3)) * 60 * (1 - u) * s;
      keys.push([at + u * T, x, ground - hop, s, ((x - x0) / (st.radius * s)) * (180 / Math.PI)]);
    }
    this.release(prop, at);
    this.propKeys(prop, keys);
    if (far) this.props.find((p) => p.id === prop)!.z = 0.5;
  }

  /** Bouncing a prop in sync with the `dribble` clip: the palm meets it at the top of each bounce. */
  private dribble(who: string, prop: string, at: number, until: number) {
    const st = this.propStates.get(prop);
    if (!st) return this.issue("error", `unknown prop "${prop}"`);
    const period = (this.kit.characters[this.characterOf(who)]?.clips?.dribble as { duration?: number } | undefined)?.duration ?? 0.6;
    const top = this.handIn(who, "dribble", 0);
    const push = this.handIn(who, "dribble", period * 0.2);
    const s = this.scaleOf(who);
    const dir = this.facing(who, at) ? 1 : -1;
    const x = this.xAt(who, at);
    const contact = 10 * s + st.radius;
    const X = (lx: number) => Math.round(x + dir * lx * s);
    const Y = (ly: number) => Math.round(this.setDef.ground.near + ly * s + contact);
    this.release(prop, at);
    this.play(who, "dribble", at, until - at, { fadeIn: 0.05 });
    for (let t = at; t <= until + 1e-6; t += period) {
      st.x.push([this.t(t), X(top[0])], [this.t(t + period * 0.2), X(push[0])]);
      st.y.push([this.t(t), Y(top[1])], [this.t(t + period * 0.2), Y(push[1]), "linear"], [this.t(t + period * 0.45), Math.round(this.setDef.ground.near - st.radius), "easeIn"]);
    }
  }

  private facing(actor: string, abs: number): boolean {
    let right = this.facing0[actor] ?? true;
    for (const a of this.script.filter((a) => a.actor === actor && a.at <= this.t(abs)).sort((x, y) => x.at - y.at)) {
      if (a.action === "face") right = a.direction === "right";
      if (a.action === "walkTo") right = (a.x as number) >= this.xAt(actor, this.t0 + a.at - 0.01);
    }
    return right;
  }

  /** A vehicle drives by on a lane and leaves the frame (invisible before and after). */
  private vehicle(b: Beat, at: number) {
    const kind = (b.kind as string) ?? "car";
    const v = this.kit.vehicles?.[kind];
    if (!v) return this.issue("error", `unknown vehicle "${kind}"${closest(kind, Object.keys(this.kit.vehicles ?? {}))}`);
    const id = `${kind}${this.actors.filter((a) => a.character === v.character).length + 1}`;
    const centre = this.present.length ? this.present.reduce((a, p) => a + this.xAt(p, at), 0) / this.present.length : 960;
    const leftToRight = b.dir !== "left";
    const x0 = leftToRight ? centre - 1500 : centre + 1500;
    const x1 = leftToRight ? centre + 2100 : centre - 2100;
    const speed = v.speed ?? 950;
    const dur = Math.abs(x1 - x0) / speed;
    const start = at - 0.3;
    // The lanes: the set's `nearLane` / `farLane` marks (with a `y`), else just above the near
    // ground, or the far ground for the far lane (smaller there, by the set's depth scale).
    const far = b.lane === "far", ds = this.setDef.depthScale ?? 0.6;
    const laneY = far ? (this.setDef.marks.farLane?.y ?? (this.setDef.ground.far !== undefined ? this.setDef.ground.far - 16 * ds : this.setDef.ground.near - 16)) : (this.setDef.marks.nearLane?.y ?? this.setDef.ground.near - 16);
    this.addActor(id, x0, { character: v.character, y: laneY, scale: v.scale * (far ? ds : 1), z: far ? 0.3 : 1, flip: !leftToRight, palette: b.color ? { paint: b.color as string } : undefined , holds: 0 });
    this.push({ at: this.t(start), actor: id, action: "walkTo", x: Math.round(x1), duration: r3(dur), clip: "drive", ease: "linear" });
    this.tracks[`actors.${id}.opacity`] = [[0, 0], [this.t(start) - 0.001 > 0 ? this.t(start) - 0.001 : 0, 0], [this.t(start), 1], [this.t(start + dur), 1], [this.t(start + dur) + 0.001, 0]];
  }

  // -------------------------------------------------- hand in hand
  hold(who: string[], at: number, view: "profile" | "back" = "profile") {
    // Anyone already hand in hand with one of them joins: the whole chain steps together.
    const group = new Set(who);
    for (let grew = true; grew; ) {
      grew = false;
      for (const p of this.handPairs)
        if (p.t1 > at && group.has(p.a) !== group.has(p.b)) {
          group.add(p.a).add(p.b);
          grew = true;
        }
    }
    const order = [...group].sort((a, b) => this.xAt(a, at) - this.xAt(b, at));
    // (With no time to step together before the beat, the hands meet when everyone is there.)
    at = Math.max(at, this.gather(order, at, view));
    for (const id of order) this.face(id, "right", at);
    for (let i = 1; i < order.length; i++) this.holdPair(order[i - 1], order[i], at, view);
  }
  /** Shoulder of an arm in setup space (the back view moves the shoulders to the sides). */
  private shoulder(id: string, arm: "F" | "B", view: "profile" | "back"): [number, number] {
    const rig = this.member(id)!.rig;
    const s = rig.shoulder[arm];
    return view === "back" ? [s[0] + rig.backShoulder[arm][0], s[1] + rig.backShoulder[arm][1]] : s;
  }
  /**
   * Distance between two neighbours holding hands (a left of b, scene px): heads (and, from behind,
   * bodies) side by side without covering each other, unless the arms are too short for that.
   */
  holdGap(a: string, b: string, view: "profile" | "back"): number {
    const sa = this.scaleOf(a), sb = this.scaleOf(b);
    const A = this.member(a)!.rig, B = this.member(b)!.rig;
    // From behind the head is centred: half its width on each side.
    const apart = view === "back"
      ? (((A.extent.front + A.extent.back) / 2) * sa + ((B.extent.front + B.extent.back) / 2) * sb) * 0.8
      : (A.extent.front * sa + B.extent.back * sb) * 0.85;
    const shoulders = this.shoulder(a, "F", view)[0] * sa - this.shoulder(b, "B", view)[0] * sb;
    const reach = shoulders + (A.armLength.F * sa + B.armLength.B * sb) * 0.94 * 1.3;
    return Math.max(60, Math.min(apart, reach));
  }
  /** Neighbours step together (around their centre) to holding distance, ending at `at`; returns when the last one is there. */
  private gather(order: string[], at: number, view: "profile" | "back"): number {
    const xs = [0];
    for (let i = 1; i < order.length; i++) xs.push(xs[i - 1] + this.holdGap(order[i - 1], order[i], view));
    const centre = order.reduce((s, id) => s + this.xAt(id, at - 0.6), 0) / order.length;
    const mid = xs.reduce((s, x) => s + x, 0) / xs.length;
    // As the block opens (no time to step together before it), they are there already.
    const opening = at - 0.6 < this.t0 + 0.05;
    let there = at;
    order.forEach((id, i) => {
      const x = centre - mid + xs[i];
      if (Math.abs(this.xAt(id, at - 0.6) - x) <= 6) return;
      const actor = this.actors.find((a) => a.id === id);
      if (opening && actor && !this.walks.some((w) => w.actor === id)) {
        actor.x = Math.round(x);
        this.x0[id] = x;
      } else there = Math.max(there, this.walk(id, x, at - 0.6, 0.6));
    });
    return there;
  }
  /** Hand in hand, computed in scene space so each character uses its own scale. */
  private holdPair(a: string, b: string, at: number, view: "profile" | "back") {
    const ik = (id: string, chain: string) => ((this.kit.characters[this.characterOf(id)]?.ik ?? []) as { id: string }[]).some((k) => k.id === chain);
    if (!ik(a, "handF") || !ik(b, "handB")) return this.issue("warning", `${a} and ${b} cannot hold hands (IK chains handF / handB missing)`);
    // A hung prop in a hand that is about to hold someone's goes into the other hand.
    this.clearHand(a, "F", at);
    this.clearHand(b, "B", at);
    const A = this.member(a)!.rig, B = this.member(b)!.rig;
    const sa = this.scaleOf(a), sb = this.scaleOf(b);
    const pa = this.xAt(a, at), pb = this.xAt(b, at);
    const shA = this.shoulder(a, "F", view), shB = this.shoulder(b, "B", view);
    // Shoulders in scene space (y relative to the ground line).
    const SA: [number, number] = [pa + shA[0] * sa, shA[1] * sa];
    const SB: [number, number] = [pb + shB[0] * sb, shB[1] * sb];
    // The hands meet between the shoulders (split by arm length), as low as the arms allow unstretched.
    const LA = A.armLength.F * sa * 0.94, LB = B.armLength.B * sb * 0.94;
    const mx = SA[0] + (SB[0] - SA[0]) * (LA / (LA + LB));
    const top = Math.max(SA[1], SB[1]);
    const drop = (L: number, dx: number, dy: number) => Math.sqrt(Math.max(0, L * L - dx * dx)) - dy;
    const low = Math.max(18 * Math.min(sa, sb), Math.min((view === "back" ? 62 : 42) * Math.min(sa, sb), drop(LA, mx - SA[0], top - SA[1]), drop(LB, SB[0] - mx, top - SB[1])));
    const M: [number, number] = [mx, top + low];
    const arms = [
      { actor: a, chain: "handF", bones: ["armF1", "armF2"], target: [(M[0] - pa) / sa, M[1] / sa] as [number, number], rest: A.hand.F, shoulder: shA, len: A.armLength.F },
      { actor: b, chain: "handB", bones: ["armB1", "armB2"], target: [(M[0] - pb) / sb, M[1] / sb] as [number, number], rest: B.hand.B, shoulder: shB, len: B.armLength.B },
    ];
    for (const arm of arms) {
      const need = Math.hypot(arm.target[0] - arm.shoulder[0], arm.target[1] - arm.shoulder[1]);
      const stretch = r3(Math.max(0, need / (arm.len * 0.94) - 1));
      if (stretch > 0.6) this.issue("error", `${a} and ${b} are too far apart to hold hands (${arm.actor}'s arm would stretch ${Math.round(stretch * 100)}%): hold them before they move apart`);
      this.set(arm.actor, `ik.${arm.chain}.x`, r3(arm.target[0] - arm.rest[0]), at);
      this.set(arm.actor, `ik.${arm.chain}.y`, r3(arm.target[1] - arm.rest[1]), at);
      this.set(arm.actor, `ik.${arm.chain}.mix`, 1, at, 0.45, "sineInOut");
      for (const bone of arm.bones) this.set(arm.actor, `bones.${bone}.squash`, Math.min(0.6, stretch), at, 0.45, "sineInOut");
      const already = this.holds.some((h) => h.actor === arm.actor && h.t1 === Infinity);
      this.holds.push({ actor: arm.actor, t0: at, t1: Infinity });
      if (!already) {
        // The holding clip (and its busy window) last until the hands let go: settled when the block is built.
        const n = this.script.length;
        this.play(arm.actor, "hold", at, 60, { fadeIn: 0.4 });
        if (this.script.length > n) this.holdClips.push({ actor: arm.actor, t0: at, clip: this.script[n], busy: this.busy[this.busy.length - 1] });
      }
    }
    for (const p of this.handPairs) if (p.a === a && p.b === b && p.t1 === Infinity) p.t1 = at;
    this.handPairs.push({ a, b, t0: at, t1: Infinity });
    // Whoever holds something in the near hand passes it to the other hand (a "heldHand" switch: near | far).
    const ca = this.kit.characters[this.characterOf(a)];
    if ((ca?.parts as { id: string }[] | undefined)?.some((p) => p.id === "heldHand")) this.set(a, "parts.heldHand.variant", "far", at);
  }
  /**
   * Lets go of every hand held: the actor's arms come back, and so does the hand of each partner
   * that held theirs (a partner still holding someone else keeps that hand). Returns the partners.
   */
  releaseHands(actor: string, at: number): string[] {
    const partners: string[] = [];
    for (const p of this.handPairs) {
      if ((p.a !== actor && p.b !== actor) || p.t1 !== Infinity) continue;
      p.t1 = at;
      const partner = p.a === actor ? p.b : p.a;
      partners.push(partner);
      // The partner's hand in this pair (the left one holds with the near hand, the right one with the far).
      this.freeHand(partner, p.a === actor ? "handB" : "handF", at);
      if (!this.handPairs.some((q) => (q.a === partner || q.b === partner) && q.t1 === Infinity)) for (const h of this.holds) if (h.actor === partner && h.t1 === Infinity) h.t1 = at;
    }
    for (const h of this.holds) if (h.actor === actor && h.t1 === Infinity) h.t1 = at;
    this.freeHand(actor, "handF", at);
    this.freeHand(actor, "handB", at);
    if ((this.kit.characters[this.characterOf(actor)]?.parts as { id: string }[] | undefined)?.some((p) => p.id === "heldHand")) this.set(actor, "parts.heldHand.variant", "near", at);
    return partners;
  }
  /** An arm held out to someone's hand comes back (its IK off, its stretch gone). */
  private freeHand(actor: string, chain: "handF" | "handB", at: number) {
    this.set(actor, `ik.${chain}.mix`, 0, at, 0.4, "sineInOut");
    for (const bone of [`arm${chain === "handF" ? "F" : "B"}1`, `arm${chain === "handF" ? "F" : "B"}2`]) this.set(actor, `bones.${bone}.squash`, 0, at, 0.4);
  }
  /** Hand-in-hand clips last until the hands let go (the end of the block at most). */
  private settleHolds() {
    for (const h of this.holdClips) {
      // The actor keeps holding while any pair of theirs begun by then is still open.
      let end = h.t0;
      for (let guard = 0; guard < 64; guard++) {
        const open = this.handPairs.filter((p) => (p.a === h.actor || p.b === h.actor) && p.t0 <= end + 1e-6 && p.t1 > end + 1e-6);
        if (!open.length) break;
        end = Math.max(...open.map((p) => p.t1));
      }
      end = Math.min(end, this.t1);
      h.clip.duration = r3(Math.max(0.1, end - h.t0));
      h.busy.t1 = end;
    }
  }

  /** After letting go, neighbours who stood hand in hand step back to their usual spacing. */
  private stepApart(who: string[], at: number) {
    const t = at + 0.25;
    const order = [...who].sort((a, b) => this.xAt(a, t) - this.xAt(b, t));
    const xs = [0];
    for (let i = 1; i < order.length; i++) xs.push(xs[i - 1] + Math.max(this.xAt(order[i], t) - this.xAt(order[i - 1], t), this.pairGap(order[i - 1], order[i], this.facing(order[i - 1], t), this.facing(order[i], t))));
    const centre = order.reduce((s, id) => s + this.xAt(id, t), 0) / order.length;
    const mid = xs.reduce((s, x) => s + x, 0) / xs.length;
    order.forEach((id, i) => {
      const x = centre - mid + xs[i];
      const busy = this.walks.some((w) => w.actor === id && w.t1 > t && w.t0 < t + 0.7);
      if (!busy && Math.abs(this.xAt(id, t) - x) > 6) this.walk(id, x, t, 0.7);
    });
  }

  // -------------------------------------------------- riding (bicycles, scooters…)
  /** Vehicles standing in the block, sized for their first rider. */
  placeVehicles() {
    for (const v of this.block.vehicles ?? []) {
      const def = this.kit.vehicles?.[v.kind];
      if (!def) {
        this.issue("error", `vehicle "${v.id}": unknown kind "${v.kind}"${closest(v.kind, Object.keys(this.kit.vehicles ?? {}))}`);
        continue;
      }
      const first = (this.block.beats ?? []).find((b) => (b.do === "mount" || b.do === "ride") && b.vehicle === v.id)?.who;
      const rider = (Array.isArray(first) ? first[0] : first) as string | undefined;
      const scale = r3(def.scale * (rider && this.kit.cast[rider] ? this.scaleOf(rider) : 1));
      const x = v.at ? this.placeX(v.at, this.t0) : rider && this.present.includes(rider) ? this.xAt(rider, this.t0) + 150 * this.scaleOf(rider) : this.mark("center").x;
      this.addActor(v.id, x, { character: def.character, scale, z: 1.9, flip: v.facing === "left", palette: v.color ? { paint: v.color } : undefined , holds: 0 });
      this.vehicleOf.set(v.id, { kind: v.kind, scale });
      // Upright from the start (a track holds its first key before it: a later "lying" would show).
      const up = this.lyingPose(v.id);
      if (up) this.push({ at: 0, actor: v.id, action: "pose", control: "view", value: up, duration: 0 });
      if (v.wear) this.wear(v.id, v.wear, this.t0);
    }
  }
  /** A vehicle drawn lying on its side: pose "lying" of its `view` control; returns its upright pose. */
  private lyingPose(vehicle: string): string | undefined {
    const poses = Object.keys(((this.kit.characters[this.characterOf(vehicle)]?.controls ?? {}) as Record<string, { type: string; poses?: object }>).view?.poses ?? {});
    return poses.includes("lying") ? (poses.find((p) => p !== "lying") ?? "side") : undefined;
  }
  /** Keeps a character's ground shadow on the floor while its body goes down (sitting) or hides it (lying). */
  private shadow(actor: string, abs: number, o: { drop?: number; hide?: boolean }, dur: number) {
    const doc = this.kit.characters[this.characterOf(actor)];
    const s = this.scaleOf(actor);
    if (o.drop !== undefined && (doc?.skeleton as { id: string }[] | undefined)?.some((b) => b.id === "ground")) this.set(actor, "bones.ground.y", r3(-o.drop / s), abs, dur, "easeOut");
    if (o.hide !== undefined && (doc?.parts as { id: string }[] | undefined)?.some((p) => p.id === "shadow")) this.set(actor, "parts.shadow.opacity", o.hide ? 0 : 1, abs, dur * 0.6);
  }
  private ridingAt(rider: string, abs: number) {
    return this.rides.find((r) => r.rider === rider && r.t0 <= abs && r.t1 > abs);
  }
  private restAt(actor: string, abs: number) {
    return this.rests.find((l) => l.actor === actor && l.t0 <= abs && l.t1 > abs);
  }
  /** IK chains of the rider held on the vehicle: feet on the pedals, hands on the handlebar. */
  private static readonly GRIPS: [string, string[]][] = [
    ["footF", ["pedalF"]],
    ["footB", ["pedalB"]],
    ["handF", ["gripF", "handlebar"]],
    ["handB", ["gripB", "handlebar"]],
  ];
  private grips(rider: string, vehicle: string) {
    const anchors = (this.kit.characters[this.characterOf(vehicle)]?.anchors ?? {}) as Record<string, { at: [number, number] }>;
    const chains = new Set(((this.kit.characters[this.characterOf(rider)]?.ik ?? []) as { id: string }[]).map((k) => k.id));
    return BlockScene.GRIPS.flatMap(([chain, names]) => {
      const anchor = names.find((n) => anchors[n]);
      return anchor && chains.has(chain) ? [{ chain, anchor }] : [];
    });
  }
  /** Gets on a vehicle: walks to it, sits on its `seat`, feet on the pedals, hands on the handlebar. */
  /** Someone carried on another's back (a `carry`), if so: the ride whose "vehicle" is a cast member. */
  private carriedAt(actor: string, abs: number) {
    const r = this.ridingAt(actor, abs);
    return r && !this.vehicleOf.has(r.vehicle) ? r : undefined;
  }
  /**
   * Gets on a vehicle: walks to it, sits on its `seat`, feet on the pedals, hands on the handlebar.
   * Returns when they are on it (later than `at` when the walk over cannot fit before it), or
   * undefined when they cannot.
   */
  mountOn(rider: string, vehicle: string | undefined, at: number): number | undefined {
    if (!vehicle || !this.vehicleOf.has(vehicle)) return void this.issue("error", `${rider} cannot mount "${vehicle ?? ""}": not a vehicle of block "${this.block.id}"${closest(vehicle ?? "", [...this.vehicleOf.keys()])} (declare it in the block's "vehicles")`);
    const doc = this.kit.characters[this.characterOf(vehicle)];
    const anchors = (doc?.anchors ?? {}) as Record<string, { at: [number, number] }>;
    if (!anchors.seat) return void this.issue("error", `"${vehicle}" cannot be ridden: its rig has no "seat" anchor`);
    const carried = this.carriedAt(rider, at);
    if (carried) return void this.issue("error", `${rider} cannot mount "${vehicle}": carried by ${carried.vehicle} then (set them down first: carry … until)`);
    if (this.ridingAt(rider, at)) return at;
    const other = this.rides.find((r) => r.vehicle === vehicle && r.t0 <= at && r.t1 > at);
    if (other) return void this.issue("error", `${rider} cannot mount "${vehicle}": ${other.rider} is riding it`);
    this.standUp(rider, at, 1.6);
    const s = this.vehicleOf.get(vehicle)!.scale;
    // A fallen vehicle is lifted back up first.
    if (this.fallen.has(vehicle)) {
      const up = this.lyingPose(vehicle);
      if (up) this.push({ at: this.t(at - 0.5), actor: vehicle, action: "pose", control: "view", value: up, duration: 0 });
      this.set(vehicle, "rotation", 0, at - 0.5, 0.4, "easeOut");
      this.set(vehicle, "scale", s, at - 0.5, 0.4, "easeOut");
      this.fallen.delete(vehicle);
    }
    const bx = this.xAt(vehicle, at);
    if (Math.abs(this.xAt(rider, at - 0.8) - bx) > 30) at = Math.max(at, this.walk(rider, bx, at - 0.8, 0.7) + 0.1);
    this.face(rider, this.facing(vehicle, at) ? "right" : "left", at);
    const rig = this.member(rider)?.rig;
    const hip = rig?.hip ?? [0, -Math.round((rig?.height ?? 200) * 0.4)];
    // The far leg goes behind the vehicle (its frame passes between the legs).
    const far = new Set(["legB1", "legB2", "footB"]);
    const parts = ((this.kit.characters[this.characterOf(rider)]?.parts ?? []) as { id: string; bone?: string; bones?: string[] }[]).filter((p) => (p.bone && far.has(p.bone)) || p.bones?.some((b) => far.has(b))).map((p) => p.id);
    this.push({ at: this.t(at), actor: rider, action: "mount", on: vehicle, anchor: "seat", point: hip, duration: 0.4, ...(parts.length ? { behind: parts } : {}) });
    for (const g of this.grips(rider, vehicle)) this.reach(rider, g.chain, { actor: vehicle, anchor: g.anchor }, at, 0.4);
    if (!this.grips(rider, vehicle).some((g) => g.chain.startsWith("foot"))) this.issue("warning", `${rider} rides "${vehicle}" without feet on pedals (anchors pedalF / pedalB or IK chains footF / footB missing)`);
    this.rides.push({ rider, vehicle, t0: at, t1: Infinity });
    // Can the legs reach the pedals? (setup positions: seat → farthest pedal, scaled)
    const legs = rig?.legLength ? Math.min(rig.legLength.F, rig.legLength.B) * this.scaleOf(rider) : undefined;
    const pedals = ["pedalF", "pedalB"].filter((p) => anchors[p]).map((p) => Math.hypot(anchors[p].at[0] - anchors.seat.at[0], anchors[p].at[1] - anchors.seat.at[1]) * s);
    if (legs && pedals.length && Math.max(...pedals) > legs * 1.02)
      this.issue("error", `${rider}'s legs (${Math.round(legs)} px) do not reach the pedals of "${vehicle}" (${Math.round(Math.max(...pedals))} px from the seat): make kit.vehicles.${this.vehicleOf.get(vehicle)!.kind}.scale smaller`);
    return at;
  }
  /** Gets off and stands next to the vehicle, facing the same way. */
  dismount(rider: string, at: number) {
    const r = this.ridingAt(rider, at);
    if (!r) return this.issue("error", `${rider} cannot dismount: not riding anything then`);
    if (!this.vehicleOf.has(r.vehicle)) return this.issue("error", `${rider} cannot dismount: carried by ${r.vehicle} then (set them down with carry … until)`);
    r.t1 = at;
    this.letGo(rider, r.vehicle, at, 0.4);
    const dir = this.facing(r.vehicle, at) ? 1 : -1;
    this.slide(rider, this.xAt(r.vehicle, at) - dir * 70 * this.scaleOf(rider), at, 0.45);
  }
  private letGo(rider: string, vehicle: string, at: number, dur: number) {
    this.push({ at: this.t(at), actor: rider, action: "mount", on: null, duration: dur });
    for (const g of this.grips(rider, vehicle)) this.reach(rider, g.chain, null, at, Math.min(dur, 0.3));
  }
  /**
   * Off whatever they ride — a vehicle or someone's back — at `at`: the ride ends, the mount is
   * undone and every hand or foot held on it lets go. Returns the ride, or undefined.
   */
  private dropOff(rider: string, at: number, dur = 0.4) {
    const r = this.ridingAt(rider, at);
    if (!r) return undefined;
    r.t1 = at;
    // (Carried, their own place did not follow the carrier: it is the carrier's now.)
    if (!this.vehicleOf.has(r.vehicle)) this.jump(rider, this.xAt(r.vehicle, at), at);
    this.push({ at: this.t(at), actor: rider, action: "mount", on: null, duration: dur });
    // (Whatever the rider holds on the ridden one: pedals, a handlebar, a neck, hands.)
    const chains = new Set<string>();
    for (const g of this.grips(rider, r.vehicle)) chains.add(g.chain);
    for (const chain of new Set(this.reachLog.filter((x) => x.actor === rider).map((x) => x.chain))) {
      const last = this.reachBefore(rider, chain, at) as { actor?: string } | null;
      if (last && typeof last === "object" && last.actor === r.vehicle) chains.add(chain);
    }
    for (const chain of chains) this.reach(rider, chain, null, at, Math.min(dur, 0.3));
    return r;
  }
  /** Rides to a place (mounting first if needed); `wobble` 0..1 rocks the vehicle like a beginner. */
  ride(rider: string, b: Beat, at: number, until?: number) {
    let start = at;
    const carried = this.carriedAt(rider, at);
    if (carried) return this.issue("error", `${rider} cannot ride: carried by ${carried.vehicle} then (set them down first: carry … until)`);
    if (!this.ridingAt(rider, at)) {
      // Without "vehicle": the one they rode last.
      const last = [...this.rides].reverse().find((r) => r.rider === rider && this.vehicleOf.has(r.vehicle))?.vehicle;
      const on = this.mountOn(rider, (b.vehicle as string | undefined) ?? last, at);
      if (on === undefined) return;
      start = on + 0.45;
    }
    const r = this.ridingAt(rider, start);
    if (!r) return;
    const vehicle = r.vehicle;
    const v = this.vehicleOf.get(vehicle)!;
    if (!this.hasClip(vehicle, "drive")) return this.issue("error", `"${vehicle}" cannot ride: its rig has no "drive" clip`);
    if (b.to === undefined) return this.issue("error", `line ${b.line} "ride": needs "to"`);
    const x0 = this.xAt(vehicle, start);
    const x1 = this.placeX(b.to as Place, start, rider);
    const speed = (this.kit.vehicles?.[v.kind]?.speed ?? 240) * v.scale;
    const dur = Math.max(0.6, until !== undefined ? until - start : Math.abs(x1 - x0) / speed);
    this.walk(vehicle, x1, start, dur, { clip: "drive" });
    // The rider's own position goes along (it is where they stand when they get off).
    const own = ["ride", "hold", "idle"].find((c) => this.hasClip(rider, c));
    if (own) this.walk(rider, x1 + (this.xAt(rider, start) - x0), start, dur, { clip: own });
    const wobble = Math.min(1, Math.max(0, Number(b.wobble ?? 0)));
    if (wobble > 0) {
      // Irregular rocking (a beginner fighting for balance), back to level at the end.
      const amp = 7 * wobble;
      const rnd = (i: number) => Math.abs(Math.sin(i * 12.9898 + x0 * 0.001) * 43758.5453) % 1;
      let t = start + 0.15;
      for (let i = 0; t < start + dur - 0.35; i++) {
        const step = 0.3 + 0.25 * rnd(i);
        this.set(vehicle, "rotation", r3((i % 2 ? 1 : -1) * amp * (0.5 + 0.5 * rnd(i + 7))), t, step, "sineInOut");
        t += step;
      }
      this.set(vehicle, "rotation", 0, t, 0.3, "sineInOut");
    }
  }
  /** Falls off: the vehicle tips and drops on its side, the rider is thrown forward (or back) and lands lying. */
  fall(rider: string, at: number, side: "front" | "back") {
    const r = this.ridingAt(rider, at);
    if (!r) return this.issue("error", `${rider} cannot fall off: not riding anything then`);
    const vehicle = r.vehicle;
    if (!this.vehicleOf.has(vehicle)) {
      // Carried on someone's back: slips off it and lands behind the carrier.
      const dir = this.facing(vehicle, at) ? 1 : -1;
      this.dropOff(rider, at, 0.3);
      this.knockDown(rider, at, side, dir, 0.45, -(this.member(vehicle)?.rig.extent.back ?? 60) * this.scaleOf(vehicle) - 0.25 * (this.member(rider)?.rig.height ?? 200) * this.scaleOf(rider));
      return;
    }
    if (this.walks.some((w) => w.actor === vehicle && w.t0 < at && w.t1 > at + 0.05))
      this.issue("warning", `${rider} falls while "${vehicle}" is still moving: end the ride ("until") at the fall`);
    r.t1 = at + 0.2;
    const dir = this.facing(vehicle, at) ? 1 : -1;
    const s = this.vehicleOf.get(vehicle)!.scale;
    // The front wheel digs in, then the vehicle drops on its side: its own "lying" drawing (pose
    // "lying" of its `view` control), else flattened as a fallback.
    this.set(vehicle, "rotation", dir * 10, at, 0.22, "easeIn");
    if (this.lyingPose(vehicle)) {
      this.set(vehicle, "rotation", 0, at + 0.22, 0.12, "easeOut");
      this.push({ at: this.t(at + 0.22), actor: vehicle, action: "pose", control: "view", value: "lying", duration: 0 });
    } else {
      this.set(vehicle, "scale", [s, r3(s * 0.6)], at + 0.22, 0.3, "easeIn");
      this.set(vehicle, "rotation", dir * 3, at + 0.22, 0.3, "easeIn");
    }
    this.fallen.add(vehicle);
    this.letGo(rider, vehicle, at + 0.2, 0.45);
    // Thrown clear of the vehicle: over the front, or off the back.
    this.knockDown(rider, at + 0.2, side, dir, 0.45, (side === "front" ? 0.35 : -0.3) * (this.member(rider)?.rig.height ?? 200) * this.scaleOf(rider));
  }
  /**
   * Down on the ground after a fall, rotated about the feet: on the back (default, "back") or face
   * down ("front"), lifted by the body's depth on that side so nothing sinks into the ground.
   */
  private knockDown(actor: string, at: number, side: "front" | "back", dir: number, dur: number, shift?: number) {
    const rig = this.member(actor)?.rig;
    const s = this.scaleOf(actor);
    const height = (rig?.height ?? 200) * s;
    const front = side === "front";
    const g = this.lying(actor, dir, side);
    const y = this.groundY(actor, at);
    this.slide(actor, this.xAt(actor, at) + dir * (shift ?? (front ? 0.12 : -0.06) * height), at, dur);
    this.set(actor, "rotation", g.rotation, at, dur, "easeIn");
    this.set(actor, "y", Math.round(y - g.offset[1]), at, dur, "easeIn");
    this.bendNeck(actor, g.neck, at, dur);
    // (The kit's knock-down clips are made for falling on the back.)
    const clip = front ? undefined : this.knockedLimbs(actor, at, dur);
    this.rests.push({ actor, kind: "fallen", on: null, t0: at, t1: Infinity, y, ...(clip ? { clip } : {}) });
    this.shadow(actor, at, { hide: true }, dur);
    if (this.anticipation > 0) this.squash(actor, at + dur, { ...g, dir, y });
    this.sfx("fall", at + dur);
    if (this.hasControl(actor, "emotion")) this.push({ at: this.t(at - 0.2), actor, action: "pose", control: "emotion", value: "scared", duration: 0.2 });
    this.push({ at: this.t(at + dur + 0.05), action: "fx", type: "stars", actor });
  }
  // -------------------------------------------------- hands, front gestures, fights
  /** Scene point of an anchor of a placed rig (furniture, fixtures: they stand still). */
  private placedAnchor(id: string, anchor: string): [number, number] | undefined {
    const a = this.actors.find((x) => x.id === id) as { x: number; y: number; scale?: number; flip?: boolean; character: string } | undefined;
    const at = a && ((this.kit.characters[a.character]?.anchors ?? {}) as Record<string, { at: [number, number] }>)[anchor]?.at;
    if (!a || !at) return undefined;
    const s = a.scale ?? 1;
    return [a.x + at[0] * s * (a.flip ? -1 : 1), a.y + at[1] * s];
  }
  /** Forearms on a table (a fixture or furniture with a `top` anchor): both hands on its top. */
  handsOn(actor: string, on: string, at: number) {
    const top = this.placedAnchor(on, "top");
    if (!top) return this.issue("error", `${actor} cannot put the hands on "${on}": no fixture or furniture with a "top" anchor`);
    const x = this.xAt(actor, at), s = this.scaleOf(actor);
    const near = this.facing(actor, at) ? 1 : -1;
    for (const [chain, side] of [["handF", 1], ["handB", -1]] as const) if (this.hasChain(actor, chain)) this.reach(actor, chain, [Math.round(x + near * side * 34 * s), Math.round(top[1] + 6)], at, 0.35);
  }
  /** The chain's staged reach target just before a moment (to come back to after a gesture). */
  private reachBefore(actor: string, chain: string, abs: number) {
    const log = this.reachLog.filter((r) => r.actor === actor && r.chain === chain && r.t <= abs + 1e-6);
    return log.length ? log[log.length - 1].target : null;
  }
  /**
   * Front-view gestures as hand positions on the posed face: compiled once the block is staged
   * (sitting, leaning and moving are all known), the near hand (both for some) goes there and back.
   */
  private resolveGestures(doc: SceneDoc) {
    if (!this.pendingGestures.length) return;
    const compiled = compileScene(doc, { characters: this.kit.characters } as never);
    for (const g of this.pendingGestures) {
      const fg = FRONT_GESTURES[g.clip];
      const rig = this.member(g.actor)?.rig;
      const anchors = (this.kit.characters[this.characterOf(g.actor)]?.anchors ?? {}) as Record<string, unknown>;
      const anchor = anchors.face ? "face" : anchors.head ? "head" : undefined;
      if (!anchor) {
        this.issue("warning", `${g.actor}: "${g.clip}" from the front needs a "face" (or "head") anchor`);
        continue;
      }
      const [fx, fy] = anchorPosition(compiled, g.actor, anchor, this.t(g.at)) as [number, number];
      const h = (rig?.height ?? 300) * this.scaleOf(g.actor) * 0.22;
      const near = this.facing(g.actor, g.at) ? 1 : -1;
      // (An arm carrying something or moved by a beat is left alone: the other one gestures.)
      const free = (c: string) => !this.armBusy.some((b) => b.actor === g.actor && `hand${b.side}` === c && b.t0 <= g.at + 1e-6 && b.t1 > g.at);
      let chains: [string, number][] = (fg.both ? [["handF", 1], ["handB", -1]] : [["handF", 1]]) as [string, number][];
      chains = chains.filter(([c]) => free(c));
      if (!chains.length && !fg.both && free("handB")) chains = [["handB", 1]];
      for (const [chain, side] of chains) {
        if (!this.hasChain(g.actor, chain)) continue;
        const back = this.reachBefore(g.actor, chain, g.at);
        this.reach(g.actor, chain, [Math.round(fx + near * side * fg.hand[0] * h), Math.round(fy + fg.hand[1] * h)], g.at - 0.15, 0.2);
        this.reach(g.actor, chain, back, g.until, 0.4);
      }
    }
  }
  /**
   * A punch: the attacker dashes in (speed lines), punches; impact frames, a burst, a jolt; the
   * target is thrown back spinning and lands on the back (inside the set), dizzy — or, with `ko`,
   * knocked out (a ghost floats up, "K.O.").
   */
  hit(attacker: string, target: string, at: number, o: { ko?: boolean; until?: number } = {}) {
    if (!this.present.includes(target)) return this.issue("error", `${attacker} cannot hit "${target}": not in block "${this.block.id}"${closest(target, this.present)}`);
    // (Carried on someone's back, the target is where the carrier is.)
    const carried = this.carriedAt(target, at);
    const xa = this.xAt(attacker, at), xv = carried ? this.xAt(carried.vehicle, at) : this.xAt(target, at);
    const dir = xv >= xa ? 1 : -1;
    const A = this.member(attacker)!.rig, V = this.member(target)!.rig;
    const sa = this.scaleOf(attacker), sv = this.scaleOf(target);
    const close = xv - dir * 0.5 * (A.extent.front * sa + V.extent.back * sv);
    let t = at;
    this.face(attacker, dir > 0 ? "right" : "left", at);
    if (Math.abs(close - xa) > 40) {
      const dash = 0.35;
      this.walk(attacker, close, at, dash, { clip: this.hasClip(attacker, "run") ? "run" : "walk", ease: "easeIn" });
      this.push({ at: this.t(at), action: "fx", type: "speedLines", duration: dash + 0.1, angle: dir > 0 ? 0 : 180 });
      this.sfx("dash", at);
      t = at + dash;
    }
    if (this.hasClip(attacker, "punch")) this.play(attacker, "punch", t, 0.9, { fadeIn: 0.05 });
    const hitT = t + 0.28;
    this.closeOK.push({ a: attacker, b: target, t0: at - 0.2, t1: hitT + 1.4 });
    // The hit.
    this.push({ at: this.t(hitT), action: "fx", type: "impactFrame", duration: 0.12 });
    this.sfx("hit", hitT);
    this.push({ at: this.t(hitT), action: "fx", type: "burst", actor: target, duration: 0.35, scale: 1.2 });
    this.push({ at: this.t(hitT), action: "shake", duration: 0.8, amount: 20, frequency: 22 });
    // Sitting, lying, down already or riding: knocked off that first (never thrown while still on a
    // seat, nor one fall stacked on another).
    this.dropOff(target, hitT, 0.3);
    this.standUp(target, hitT, 0.4);
    if (this.hasControl(target, "emotion")) this.push({ at: this.t(hitT), actor: target, action: "pose", control: "emotion", value: "scared", duration: 0.05 });
    // Thrown back, spinning, onto the back — kept inside the set.
    const facing = this.facing(target, hitT) ? 1 : -1;
    const g = this.lying(target, facing, "back");
    const [bx0, , bx1] = this.setDef.bounds ?? [0, 0, this.kit.width ?? 1920, 0];
    const height = V.height * sv;
    const land = Math.max(bx0 + height * 0.8, Math.min(bx1 - height * 0.8, xv + dir * height * 0.9));
    const y = this.groundY(target, hitT);
    const fly = 0.85;
    // The limbs fly with the body (`knocked`, held until the landing) and lie in the K.O. pose.
    const lyingClip = this.knockedLimbs(target, hitT, fly);
    this.slide(target, land, hitT, fly);
    this.set(target, "y", Math.round(y - height * 0.6), hitT, fly * 0.4, "easeOut");
    this.set(target, "y", Math.round(y - g.offset[1]), hitT + fly * 0.4, fly * 0.6, "easeIn");
    this.set(target, "rotation", r3(g.rotation + (g.rotation > 0 ? 360 : -360)), hitT, fly, "easeOut");
    this.set(target, "rotation", g.rotation, hitT + fly + 0.001, 0);
    this.bendNeck(target, g.neck, hitT + fly, 0.2);
    this.shadow(target, hitT, { hide: true }, 0.2);
    this.rests.push({ actor: target, kind: "fallen", on: null, t0: hitT, t1: Infinity, y, ...(lyingClip ? { clip: lyingClip } : {}) });
    if (this.anticipation > 0) this.squash(target, hitT + fly, { ...g, dir: facing, y });
    this.push({ at: this.t(hitT + fly), action: "fx", type: "dust", actor: target, anchor: "origin", scale: 2 });
    this.push({ at: this.t(hitT + fly), action: "fx", type: "stars", actor: target, scale: 1.3 });
    this.push({ at: this.t(hitT + fly), action: "shake", duration: 0.4, amount: 10, frequency: 22 });
    this.sfx("land", hitT + fly);
    if (o.ko) {
      const poses = ((this.kit.characters[this.characterOf(target)]?.controls as Record<string, { poses?: Record<string, unknown> }> | undefined)?.emotion?.poses) ?? {};
      if (poses.dead || poses.sleep) this.push({ at: this.t(hitT + fly + 0.3), actor: target, action: "pose", control: "emotion", value: poses.dead ? "dead" : "sleep", duration: 0.05 });
      this.push({ at: this.t(hitT + 0.05), action: "fx", type: "caption", text: "K.O.", style: "ko", duration: 1.3 });
      this.push({ at: this.t(hitT + fly + 0.6), action: "fx", type: "ghost", actor: target, anchor: "origin", duration: 3.5 });
    }
  }

  // -------------------------------------------------- interactions
  /** Comes (or stays) within `gap` of someone, facing them; returns the time they stand there. */
  private approach(actor: string, other: string, gap: number, at: number) {
    const xo = this.xAt(other, at), xa = this.xAt(actor, at);
    const side = xa <= xo ? -1 : 1;
    const x = xo + side * gap;
    // They walk over from the beat's moment; the interaction happens when they get there.
    let t = at;
    if (Math.abs(xa - x) > 20) {
      // At most 1.6 s: running when it is far.
      const walkSpeed = (this.member(actor)?.speed?.walk ?? 170) * this.scaleOf(actor);
      const dur = Math.min(1.6, Math.max(0.5, Math.abs(xa - x) / walkSpeed));
      const fast = Math.abs(xa - x) / dur > walkSpeed * 1.4 && this.hasClip(actor, "run");
      this.walk(actor, x, at, dur, { clip: fast ? "run" : "walk" });
      t = at + dur;
    }
    this.face(actor, side < 0 ? "right" : "left", t);
    this.face(other, side < 0 ? "left" : "right", t);
    return t;
  }
  private shoulderHeight(actor: string) {
    const rig = this.member(actor)?.rig;
    return Math.abs(rig?.shoulder.F[1] ?? -120) * this.scaleOf(actor);
  }
  /** Hands a held prop to someone: both reach out, the prop changes hands between them. */
  give(giver: string, to: string, prop: string, at: number) {
    if (!this.present.includes(to)) return this.issue("error", `${giver} cannot give to "${to}": not in block "${this.block.id}"${closest(to, this.present)}`);
    const st = this.propStates.get(prop);
    if (!st?.heldBy.some((h) => h.actor === giver && h.t1 === Infinity)) return this.issue("error", `${giver} cannot give "${prop}": not holding it`);
    const gap = this.pairGap(giver, to) * 0.95;
    const from = at;
    at = this.approach(giver, to, gap, at);
    this.closeOK.push({ a: giver, b: to, t0: from - 0.2, t1: at + 2 });
    const mid = (this.xAt(giver, at) + this.xAt(to, at)) / 2;
    const y = this.groundY(giver, at) - Math.min(this.shoulderHeight(giver), this.shoulderHeight(to)) * 0.82;
    // The giver reaches out with the hand that holds it; a hung prop is taken hanging, in the
    // receiver's far hand when it is free (the near one stays free).
    const side: "F" | "B" = this.hangOf(prop) ? this.hangSide(to, at + 0.5, prop) : "F";
    const chainOf = (actor: string, sd: string) => (this.hasChain(actor, `hand${sd}`) ? `hand${sd}` : "handF");
    for (const [actor, hand] of [[giver, chainOf(giver, this.hand(prop, at).side)], [to, chainOf(to, side)]] as const)
      if (this.hasChain(actor, hand)) {
        this.reach(actor, hand, [Math.round(mid), Math.round(y)], at, 0.4);
        this.reach(actor, hand, null, at + 1.1, 0.4);
      }
    this.release(prop, at + 0.5);
    this.grab(to, prop, at + 0.5, side);
  }
  /** A high five: both near hands up, meeting above between them (a slap, a sparkle). */
  highFive(a: string, b: string, at: number) {
    const gap = this.pairGap(a, b) * 0.95;
    const from = at;
    at = this.approach(a, b, gap, at) + 0.3;
    this.closeOK.push({ a, b, t0: from - 0.2, t1: at + 1.2 });
    const mid = (this.xAt(a, at) + this.xAt(b, at)) / 2;
    const y = this.groundY(a, at) - Math.max(this.shoulderHeight(a), this.shoulderHeight(b)) * 1.45;
    for (const actor of [a, b])
      if (this.hasChain(actor, "handF")) {
        this.reach(actor, "handF", [Math.round(mid), Math.round(y + 40)], at - 0.3, 0.2);
        this.reach(actor, "handF", [Math.round(mid), Math.round(y)], at - 0.1, 0.1);
        this.reach(actor, "handF", null, at + 0.4, 0.35);
      }
    this.push({ at: this.t(at), action: "fx", type: "impact", x: Math.round(mid), y: Math.round(y), scale: 0.8 });
    this.push({ at: this.t(at), action: "fx", type: "sparkle", x: Math.round(mid), y: Math.round(y - 20), scale: 1 });
    this.sfx("clap", at);
    for (const actor of [a, b]) if (this.hasControl(actor, "emotion")) this.push({ at: this.t(at), actor, action: "pose", control: "emotion", value: "joy", duration: 0.2 });
  }
  /** A hug: close together, each one's arms around the other's back; hearts. */
  hug(a: string, b: string, at: number, until: number) {
    const close = (this.pairGap(a, b) - 20) * 0.45;
    const arrive = this.approach(a, b, close, at);
    until += arrive - at;
    this.closeOK.push({ a, b, t0: at - 0.2, t1: until + 1 });
    at = arrive;
    const xa = this.xAt(a, at), xb = this.xAt(b, at);
    const y = (who: string) => this.groundY(who, at) - this.shoulderHeight(who) * 0.85;
    for (const [actor, other] of [[a, b], [b, a]] as const) {
      const xo = actor === a ? xb : xa, dir = xo > (actor === a ? xa : xb) ? 1 : -1;
      const back = xo + dir * (this.member(other)?.rig.extent.back ?? 50) * this.scaleOf(other) * 0.5;
      for (const chain of ["handF", "handB"])
        if (this.hasChain(actor, chain)) {
          this.reach(actor, chain, [Math.round(back), Math.round(y(other) + (chain === "handB" ? -10 : 10))], at, 0.4);
          this.reach(actor, chain, null, until, 0.4);
        }
      this.holds.push({ actor, t0: at, t1: until });
      if (this.hasControl(actor, "emotion")) this.push({ at: this.t(at), actor, action: "pose", control: "emotion", value: "joy", duration: 0.3 });
    }
    this.push({ at: this.t(at + 0.3), action: "fx", type: "hearts", actor: a, duration: 1.6 });
    this.sfx("hug", at);
  }
  /**
   * Carries someone on the back (piggyback): the rider behind the carrier's shoulders, arms around
   * the neck, head and chest showing behind the carrier's head; set down beside them at `until`.
   */
  carry(carrier: string, rider: string, at: number, until?: number) {
    if (!this.present.includes(rider)) return this.issue("error", `${carrier} cannot carry "${rider}": not in block "${this.block.id}"${closest(rider, this.present)}`);
    const anchors = (this.kit.characters[this.characterOf(carrier)]?.anchors ?? {}) as Record<string, { at: [number, number] }>;
    if (!anchors.head) return this.issue("error", `${carrier} cannot carry anyone: the rig has no "head" anchor`);
    const arrive = this.approach(rider, carrier, (this.member(carrier)?.rig.extent.front ?? 60) * this.scaleOf(carrier) * 0.5, at);
    if (until !== undefined) until += arrive - at;
    this.closeOK.push({ a: carrier, b: rider, t0: at - 0.2, t1: (until ?? Infinity) + 1 });
    at = arrive;
    const hip = this.hipOf(rider);
    const headH = (this.member(carrier)?.rig.height ?? 300) * this.scaleOf(carrier) * 0.12;
    this.face(rider, this.facing(carrier, at) ? "right" : "left", at);
    // On the back (piggyback): the rider's hips behind the carrier's shoulders, a little lower than
    // the head, so the rider's head and chest show behind the carrier's head.
    const sr = this.scaleOf(rider);
    const behind = (this.member(carrier)?.rig.extent.back ?? 60) * this.scaleOf(carrier) * 1.1;
    const D: [number, number] = [-behind / sr, (headH * 0.4) / sr];
    this.push({ at: this.t(at), actor: rider, action: "mount", on: carrier, anchor: "head", point: [r3(hip[0] - D[0]), r3(hip[1] - D[1])], duration: 0.5 });
    // Arms around the carrier's neck.
    const neck = { actor: carrier, anchor: "head" };
    if (this.hasChain(rider, "handF")) this.reach(rider, "handF", neck, at + 0.3, 0.3);
    // Legs around the carrier, held by the carrier's hands.
    const cAnchors = Object.keys((this.kit.characters[this.characterOf(carrier)]?.anchors ?? {}) as Record<string, unknown>);
    for (const [foot, hand] of [["footF", "hand"], ["footB", "handB"]] as const)
      if (this.hasChain(rider, foot) && cAnchors.includes(hand)) this.reach(rider, foot, { actor: carrier, anchor: hand }, at + 0.2, 0.3);
    // Drawn behind the carrier while carried (a stepped depth track: back to its own when set down).
    const riderZ = (this.actors.find((x) => x.id === rider) as { z?: number } | undefined)?.z ?? 2;
    const carrierZ = (this.actors.find((x) => x.id === carrier) as { z?: number } | undefined)?.z ?? 2;
    if (riderZ >= carrierZ) {
      this.set(rider, "z", carrierZ - 0.05, at);
      if (until !== undefined) this.set(rider, "z", riderZ, until);
    }
    this.holds.push({ actor: rider, t0: at, t1: until ?? Infinity });
    if (this.hasControl(rider, "emotion")) this.push({ at: this.t(at + 0.4), actor: rider, action: "pose", control: "emotion", value: "joy", duration: 0.3 });
    this.sfx("jump", at);
    this.rides.push({ rider, vehicle: carrier, t0: at, t1: until ?? Infinity });
    if (until !== undefined) {
      for (const chain of ["handF", "footF", "footB"]) if (this.hasChain(rider, chain)) this.reach(rider, chain, null, until, 0.3);
      this.push({ at: this.t(until), actor: rider, action: "mount", on: null, duration: 0.5 });
      const side = this.facing(carrier, until) ? 1 : -1;
      this.slide(rider, this.xAt(carrier, until) + side * this.pairGap(carrier, rider), until, 0.5);
    }
  }

  // -------------------------------------------------- hiding
  /** Pairs brought close on purpose (a hug, a high five, a hand-over, a punch…), when: the check lets them be nose to nose. */
  private closeOK: { a: string; b: string; t0: number; t1: number }[] = [];
  /** Who hides behind what, and when (the check does not report their covered face then). */
  private hidings: { actor: string; behind: string; t0: number; t1: number; crouch: number; lean: number }[] = [];
  /** Top (scene y) of a placed rig's drawing at a scene x (the shapes over that x). */
  private drawnTop(id: string, atX: number) {
    return this.drawnSpan(id, atX)[0];
  }
  /** Top and bottom (scene y) of a placed rig's drawing over a scene x. */
  private drawnSpan(id: string, atX: number): [number, number] {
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
  private drawnWidth(id: string) {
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
  hide(actor: string, behind: string, at: number, until?: number) {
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
  peek(actor: string, at: number, until?: number) {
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

  // -------------------------------------------------- flying
  /** Characters that fly: `meta.canFly` on the rig, or a `fly` clip. Wings beat with `fly`, else `flap`. */
  canFly(actor: string) {
    const doc = this.kit.characters[this.characterOf(actor)] as unknown as { meta?: { canFly?: boolean }; clips?: Record<string, unknown> } | undefined;
    return !!doc?.meta?.canFly || !!doc?.clips?.fly;
  }
  private groundOf(actor: string) {
    return !!(this.kit.characters[this.characterOf(actor)]?.skeleton as { id: string }[] | undefined)?.some((b) => b.id === "ground");
  }
  private wings(actor: string) {
    return this.hasClip(actor, "fly") ? "fly" : this.hasClip(actor, "flap") ? "flap" : undefined;
  }
  /**
   * One smooth flight along a cubic Bézier path (scene points), sampled finely so speed and height
   * change continuously (no stop in mid-air): `ease` spreads the progress (slow start and landing).
   * The body pitches with the direction of travel, the wings beat, and the ground shadow stays on
   * the floor, smaller and fainter the higher they are.
   */
  private flight(actor: string, path: [number, number][], at: number, dur: number, ease: (u: number) => number, lands: boolean) {
    const s = this.scaleOf(actor);
    const floor = this.groundY(actor, at);
    const doc = this.kit.characters[this.characterOf(actor)] as unknown as { skeleton?: { id: string }[]; parts?: { id: string }[] };
    const ground = doc.skeleton?.some((b) => b.id === "ground"), shadow = doc.parts?.some((p) => p.id === "shadow");
    const [p0, c1, c2, p3] = path;
    const bez = (u: number): [number, number] => {
      const a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, c = 3 * (1 - u) * u * u, d = u ** 3;
      return [a * p0[0] + b * c1[0] + c * c2[0] + d * p3[0], a * p0[1] + b * c1[1] + c * c2[1] + d * p3[1]];
    };
    const dirX = p3[0] >= p0[0] ? 1 : -1;
    this.face(actor, dirX > 0 ? "right" : "left", at);
    this.walks.push({ actor, t0: at, t1: at + dur, x0: p0[0], x1: p3[0] });
    const n = Math.max(6, Math.ceil(dur * 12));
    let prev = bez(0);
    for (let k = 1; k <= n; k++) {
      const t = at + ((k - 1) / n) * dur, d = dur / n;
      const p = bez(ease(k / n));
      const alt = Math.max(0, floor - p[1]);
      this.set(actor, "x", Math.round(p[0]), t, d, "linear");
      this.set(actor, "y", Math.round(p[1]), t, d, "linear");
      // Nose up when climbing, down when descending (gently), level at the end of a landing.
      const pitch = lands && k === n ? 0 : Math.max(-14, Math.min(14, (Math.atan2(p[1] - prev[1], Math.abs(p[0] - prev[0]) + 1e-3) * 180) / Math.PI * 0.35));
      this.set(actor, "rotation", r3(pitch * dirX), t, d, "linear");
      if (ground) this.set(actor, "bones.ground.y", r3(alt / s), t, d, "linear");
      if (shadow) this.set(actor, "parts.shadow.opacity", r3(Math.max(0.15, 1 - alt / 600)), t, d, "linear");
      prev = p;
    }
    const clip = this.wings(actor);
    if (clip) this.push({ at: this.t(at), actor, action: "play", clip, loop: true, duration: r3(dur), fadeIn: 0.15, fadeOut: 0.25 });
    this.sfx("fly", at);
  }
  /** A little squash on touching down. */
  private touchDown(actor: string, at: number) {
    if (this.anticipation > 0) return this.squash(actor, at);
    const s = this.scaleOf(actor);
    this.set(actor, "scale", [r3(s * 1.1), r3(s * 0.88)], at, 0.08, "easeOut");
    this.set(actor, "scale", s, at + 0.08, 0.22, "backOut");
  }
  /** Comes in through the air (from a side, high, or from the top), glides down and lands at x. */
  private flyIn(actor: string, x: number, at: number, from: "left" | "right" | "top") {
    if (!this.canFly(actor)) this.issue("error", `${actor} cannot fly (no "fly" clip nor meta.canFly on the rig)`);
    const s = this.scaleOf(actor);
    const floor = this.groundY(actor, at);
    // From above the frame (and off the side it comes from).
    const y0 = Math.min(floor - 700, -250);
    const x0 = this.xAt(actor, at);
    const dir = x >= x0 ? 1 : -1;
    const dur = Math.max(2.6, (Math.hypot(x - x0, floor - y0) * 1.3) / ((this.member(actor)?.speed?.fly ?? 360) * s));
    this.set(actor, "y", Math.round(y0), this.t0, 0);
    if (this.groundOf(actor)) this.set(actor, "bones.ground.y", r3((floor - y0) / s), this.t0, 0);
    // Placed up there first; the flight starts a moment later (keys at the same instant would merge).
    const t = Math.max(at, this.t0 + 0.05);
    // A swoop: down steeply at first, then gliding in nearly level to touch down.
    const path: [number, number][] = [[x0, y0], [x0 + (x - x0) * 0.35, y0 + (floor - y0) * 0.65], [x - dir * 220 * s, floor - 90 * s], [x, floor]];
    this.flight(actor, path, t, dur, (u) => Math.sin((u * Math.PI) / 2), true);
    this.touchDown(actor, t + dur);
  }
  /** Flies to a place (crouches, takes off, glides, lands) or away out of the frame ("offLeft", "offRight", "up"). */
  fly(actor: string, to: Place | "offLeft" | "offRight" | "up", at: number, until?: number) {
    if (!this.canFly(actor)) return this.issue("error", `${actor} cannot fly (no "fly" clip nor meta.canFly on the rig)`);
    this.standUp(actor, at, 0.6);
    const s = this.scaleOf(actor);
    const floor = this.groundY(actor, at);
    const x0 = this.xAt(actor, at);
    const speed = this.speedOf(actor, "fly");
    // Crouch before the jump into the air.
    this.set(actor, "scale", [r3(s * 1.08), r3(s * 0.9)], at - 0.18, 0.15, "easeOut");
    this.set(actor, "scale", s, at, 0.2, "easeOut");
    if (to === "offLeft" || to === "offRight" || to === "up") {
      const x1 = to === "offLeft" ? -500 : to === "offRight" ? (this.kit.width ?? 1920) + 500 : x0 + (this.facing(actor, at) ? 300 : -300);
      const y1 = Math.min(floor - 900, -300);
      const dur = until !== undefined ? until - at : Math.max(1.6, Math.hypot(x1 - x0, floor - y1) / speed);
      // Up and away, speeding up.
      this.flight(actor, [[x0, floor], [x0 + (x1 - x0) * 0.15, floor - 220 * s], [x0 + (x1 - x0) * 0.6, y1 + 200], [x1, y1]], at, dur, (u) => u * u * (2 - u) * 0.5 + u * u * 0.5, false);
      return;
    }
    const x1 = this.placeX(to, at, actor);
    const dur = until !== undefined ? until - at : Math.max(1.3, Math.abs(x1 - x0) / speed + 0.7);
    const top = Math.min(280, 100 + Math.abs(x1 - x0) * 0.3) * s;
    // A hop through the air: up steeply, a long arc, a soft landing.
    this.flight(actor, [[x0, floor], [x0 + (x1 - x0) * 0.2, floor - top * 1.35], [x1 - (x1 - x0) * 0.2, floor - top * 1.35], [x1, floor]], at, dur, (u) => (1 - Math.cos(u * Math.PI)) / 2, true);
    this.touchDown(actor, at + dur);
  }


  // -------------------------------------------------- sitting and lying (furniture, set seats, the ground)
  /** Furniture standing in the block. */
  placeFurniture() {
    // The set's own furniture (always there) and the block's.
    for (const f of [...(this.setDef.furniture ?? []), ...(this.block.furniture ?? [])]) {
      const def = this.kit.furniture?.[f.kind];
      if (!def) {
        this.issue("error", `furniture "${f.id}": unknown kind "${f.kind}"${closest(f.kind, Object.keys(this.kit.furniture ?? {}))}`);
        continue;
      }
      // Standing on its mark's floor line (e.g. a sofa against the back wall), else the near ground.
      const y = this.markOf(f.at)?.y ?? this.setDef.ground.near;
      this.addActor(f.id, this.placeX(f.at ?? "center", this.t0), { character: def.character, scale: def.scale, y, z: 1.9, flip: f.facing === "left", palette: f.color ? { paint: f.color } : undefined , holds: 0 });
      // A blanket (`meta.cover`: its own rig, drawn over whoever lies there), hidden until then.
      const cover = (this.kit.characters[def.character]?.meta as { cover?: { character: string } } | undefined)?.cover;
      let coverId: string | undefined;
      if (cover) {
        if (!this.kit.characters[cover.character]) this.issue("error", `furniture "${f.id}": its cover rig "${cover.character}" is not in the kit`);
        else {
          coverId = `${f.id}Cover`;
          this.addActor(coverId, this.placeX(f.at ?? "center", this.t0), { character: cover.character, scale: def.scale, y, z: 2.01, flip: f.facing === "left", palette: f.color ? { paint: f.color } : undefined , holds: 0 });
          this.set(coverId, "opacity", 0, this.t0);
        }
      }
      this.furnitureOf.set(f.id, { kind: f.kind, scale: def.scale, y, ...(coverId ? { cover: coverId } : {}) });
      if (f.wear) this.wear(f.id, f.wear, this.t0);
    }
  }
  private groundY(actor: string, abs: number) {
    const far = this.crossed.has(actor) && abs >= this.crossed.get(actor)!;
    return far ? (this.setDef.ground.far ?? this.setDef.ground.near) : this.setDef.ground.near;
  }
  /** Scene point of a furniture anchor in its setup pose (furniture stands still). */
  private furniturePoint(id: string, anchor: string): [number, number] | undefined {
    const at = ((this.kit.characters[this.characterOf(id)]?.anchors ?? {}) as Record<string, { at: [number, number] }>)[anchor]?.at;
    if (!at) return undefined;
    const s = this.furnitureOf.get(id)!.scale;
    const dir = this.facing(id, this.t0) ? 1 : -1;
    return [this.xAt(id, this.t0) + at[0] * s * dir, this.furnitureOf.get(id)!.y + at[1] * s];
  }
  private hasBone(actor: string, id: string) {
    return !!(this.kit.characters[this.characterOf(actor)] as { skeleton?: { id: string }[] } | undefined)?.skeleton?.some((b) => b.id === id);
  }
  private hasChain(actor: string, chain: string) {
    return ((this.kit.characters[this.characterOf(actor)]?.ik ?? []) as { id: string }[]).some((k) => k.id === chain);
  }
  /** Both feet planted on the floor at x (scene), the near foot a little ahead. */
  private feetDown(actor: string, x: number, dir: number, y: number, at: number, dur: number) {
    const s = this.scaleOf(actor);
    if (this.hasChain(actor, "footF")) this.push({ at: this.t(at), actor, action: "reach", chain: "footF", target: [Math.round(x + dir * 4 * s), Math.round(y)], duration: dur });
    if (this.hasChain(actor, "footB")) this.push({ at: this.t(at), actor, action: "reach", chain: "footB", target: [Math.round(x - dir * 8 * s), Math.round(y)], duration: dur });
  }
  /**
   * Half thickness of the torso on one side (setup px): what rests on the bed or the ground when
   * lying. `RigInfo.depth`, else a guess capped so tails, backpacks or snouts never lift the body.
   */
  private depthOf(actor: string, side: "back" | "front") {
    const rig = this.member(actor)?.rig;
    return rig?.depth?.[side] ?? Math.min(rig?.extent[side] ?? 34, 34) * 0.7;
  }
  /**
   * Lying flat: the spine (hip joint → head) horizontal, whatever the posture (a hunched old turtle's
   * head sits far in front of its hips), face up (head towards the back) or face down. Returns the
   * rotation, the setup point that rests on the surface (back or belly at the hips, `depth` out from
   * the spine), the outward normal of the back, and where that point lands relative to the feet
   * (scene px, after rotation and scale).
   */
  private lying(actor: string, dir: number, side: "back" | "front") {
    const s = this.scaleOf(actor);
    const character = this.characterOf(actor);
    const doc = this.kit.characters[character] as unknown as { skeleton: { id: string; from?: [number, number] }[]; anchors?: Record<string, { at: [number, number] }> };
    let rig = this.rigs.get(character);
    if (!rig) this.rigs.set(character, (rig = compileRig(doc as never)));
    // The shared geometry (core `lyingPose`), with the director's own measures of the body: the
    // hip joint and the torso's depth from `RigInfo`, the head anchor, the neck bone drawn with a
    // `from`; the spine lies flat (no lift for a big head).
    const neckBone = doc.skeleton.find((b) => b.id === "neck" && b.from) ?? doc.skeleton.find((b) => b.id === "head" && b.from);
    const g = lyingPose(rig, {
      dir: dir < 0 ? -1 : 1,
      side,
      scale: s,
      hip: this.hipOf(actor),
      head: doc.anchors?.head?.at ?? [0, -(this.member(actor)?.rig.height ?? 200) * 0.85],
      depth: this.depthOf(actor, side),
      neck: neckBone?.id ?? null,
      skull: false,
    });
    return { rotation: g.rotation, contact: g.contact, normal: g.normal, offset: g.offset, head: g.head, neck: g.neck };
  }
  /**
   * The limbs of a body knocked down on its back: the rig's `knocked` clip over the flight (played
   * once, at the speed that ends it as the hips touch down, its last pose held), then its lying clip
   * `down` from the landing until it gets up (`getUp` ends it; kept on the fall's rest).
   */
  private knockedLimbs(actor: string, at: number, dur: number) {
    const clips = (this.kit.characters[this.characterOf(actor)]?.clips ?? {}) as Record<string, { duration: number; loop?: boolean }>;
    if (clips.knocked) {
      this.push({ at: this.t(at), actor, action: "play", clip: "knocked", duration: r3(dur + 0.1), loop: false, speed: r3(clips.knocked.duration / dur), fadeIn: 0.02, fadeOut: 0.1 });
      this.busy.push({ actor, t0: at, t1: at + dur });
    }
    if (!clips.down) return undefined;
    const down: Action = { at: this.t(at + dur), actor, action: "play", clip: "down", duration: r3(Math.max(0.5, this.t1 - (at + dur) + 0.5)), loop: !!clips.down.loop, fadeIn: 0.1, fadeOut: 0.3 };
    this.push(down);
    return down;
  }
  /** Bends (or straightens) the neck for lying. */
  private bendNeck(actor: string, neck: { bone: string; rotation: number; spread?: number } | undefined, abs: number, dur: number) {
    if (neck) this.set(actor, `bones.${neck.bone}.rotation`, neck.rotation, abs, dur, "sineInOut");
    if (neck?.spread !== undefined) this.set(actor, `bones.${neck.bone}.spread`, neck.spread, abs, dur, "sineInOut");
  }
  private hipOf(actor: string): [number, number] {
    const rig = this.member(actor)?.rig;
    return rig?.hip ?? [0, -Math.round((rig?.height ?? 200) * 0.4)];
  }
  /**
   * Where to sit / lie: a furniture actor, a set mark with a `seat` height, or the ground
   * (`"ground"` or nothing). Reports what is wrong and returns undefined.
   */
  private restPlace(actor: string, on: string | null, kind: "sit" | "lie"): { furniture: string } | { x?: number; h: number } | undefined {
    if (!on || on === "ground") return { h: 0 };
    if (this.furnitureOf.has(on)) return { furniture: on };
    const m = this.setDef.marks[on];
    if (m) {
      if (m.seat === undefined) return void this.issue("error", `${actor} cannot ${kind} on mark "${on}": it has no "seat" height (set "${this.block.set}")`);
      if (kind === "lie" && !m.lie) return void this.issue("error", `${actor} cannot lie on mark "${on}": it is a seat, not a place to lie ("lie": true)`);
      return { x: m.x, h: m.seat };
    }
    const seats = Object.entries(this.setDef.marks).filter(([, mk]) => mk.seat !== undefined).map(([id]) => id);
    return void this.issue("error", `${actor} cannot ${kind} on "${on}": not furniture of the block nor a seat of set "${this.block.set}"${closest(on, [...this.furnitureOf.keys(), ...seats])}`);
  }
  /** Sits on furniture (`seat` anchor), a set seat (mark with `seat`) or the ground: hips down, knees up, feet on the floor. */
  sit(actor: string, on: string | null, at: number, view?: string, how: { legs?: string; hands?: "knees" | "lap" } = {}) {
    // Crossed legs are not something the engine can draw: they sit with the legs apart.
    if ((how.legs as string | undefined) === "crossed") {
      this.issue("warning", `${actor}: crossed legs are not supported by the engine — sitting with the legs apart`);
      how = { ...how, legs: undefined };
    }
    if (this.ridingAt(actor, at)) return this.issue("error", `${actor} cannot sit: riding then (dismount first)`);
    const rest = this.restAt(actor, at);
    if (rest?.kind === "sit" && rest.on === on) return;
    const place = this.restPlace(actor, on, "sit");
    if (!place) return;
    this.standUp(actor, at, 1.6);
    const rig = this.member(actor)?.rig;
    const s = this.scaleOf(actor);
    const hip = this.hipOf(actor);
    const thigh = ((rig?.legLength?.F ?? (rig?.height ?? 200) * 0.4) / 2) * s;
    const legs = rig?.legLength ? rig.legLength.F * s : undefined;
    const hipY = Math.abs(hip[1]) * s;
    // A seat drawn for a room camera knows how far it is turned from the camera (`meta.seat.yaw`):
    // facing it (front), turned a little (half: three-quarter) or sideways (the profile sit).
    const seatYaw = on && on !== "ground" && this.furnitureOf.has(on) ? (this.kit.characters[this.characterOf(on)]?.meta as { seat?: { yaw: number } } | undefined)?.seat?.yaw : undefined;
    const d3 = this.is3d(actor);
    const seatView = view ?? (d3 && seatYaw !== undefined ? this.nearestView(actor, Math.abs(seatYaw)) : seatYaw !== undefined ? (Math.abs(seatYaw) < 15 ? "front" : Math.abs(seatYaw) < 60 ? "half" : undefined) : this.viewAt(actor, at) === "front" ? "front" : undefined);
    // Facing the audience (a sofa in front of the TV, a school desk): thighs towards the camera.
    // A 2.5D rig sits in 3D and is drawn from whatever angle the seat is turned to.
    const front = !d3 && (seatView === "front" || seatView === "half");
    // Someone already sitting there (or settling there, their walk over still under way): the next
    // seat (furniture `seat2`, `seat3`…; along a set seat).
    const taken = on && on !== "ground" ? this.rests.filter((r) => r.kind === "sit" && r.on === on && r.t1 > at).length : 0;
    let sitX: number, seatY: number, floor: number, dir: number;
    if ("furniture" in place) {
      const anchor = taken ? `seat${taken + 1}` : "seat";
      const seat = this.furniturePoint(place.furniture, anchor);
      if (!seat) return this.issue("error", taken ? `"${place.furniture}" has no free seat for ${actor} (anchor "${anchor}" missing)` : `"${place.furniture}" has no "seat" anchor to sit on`);
      dir = seatYaw !== undefined ? (seatYaw < 0 ? -1 : 1) : this.facing(place.furniture, at) ? 1 : -1;
      // (Walks over first; with no time for that before the beat, sits on arriving.)
      if (Math.abs(this.xAt(actor, at - 0.9) - seat[0]) > 30) at = Math.max(at, this.walk(actor, seat[0], at - 0.9, 0.8) + 0.1);
      this.face(actor, dir > 0 ? "right" : "left", at);
      if (front || (d3 && seatView)) this.view(actor, seatView!, at);
      // Facing the camera the body sinks a little into the cushion (`meta.sitFront.sink`).
      const sink = front ? (this.sitFrontOf(actor)?.sink ?? 0) : 0;
      // Facing the way the seat is turned (not the way its drawing faces: a seat drawn turned left is
      // still an unflipped drawing).
      this.push({ at: this.t(at), actor, action: "mount", on: place.furniture, anchor, point: [hip[0], hip[1] - sink], duration: 0.5, facing: "own" });
      this.shadow(actor, at, { hide: true }, 0.3);
      [sitX, seatY, floor] = [seat[0], seat[1], this.furnitureOf.get(place.furniture)!.y];
    } else {
      const x = place.x !== undefined ? place.x + taken * this.spacing(actor) * (front ? 0.7 : 1) : this.xAt(actor, at);
      if (Math.abs(this.xAt(actor, at - 0.9) - x) > 30) at = Math.max(at, this.walk(actor, x, at - 0.9, 0.8) + 0.1);
      dir = this.facing(actor, at) ? 1 : -1;
      if (front || (d3 && seatView)) this.view(actor, seatView!, at);
      floor = this.groundY(actor, at);
      const h = place.h;
      // The body goes down until the hips are on the seat (or the ground); the shadow stays on the floor.
      const drop = Math.round(-h + hipY * (h > 0 ? 1 : 0.9));
      this.set(actor, "y", Math.round(floor + drop), at, 0.5, "easeOut");
      this.shadow(actor, at, { drop }, 0.5);
      [sitX, seatY] = [x, floor - (h > 0 ? h : hipY * 0.1)];
    }
    // A seat much higher than the knee (a sofa drawn too tall for the cast): seated, they look like
    // they are standing in front of it.
    if (legs && floor - seatY > hipY * 0.95 && floor - seatY <= legs * 1.05) this.issue("warning", `${actor}'s seat on "${on}" is too high (${Math.round(floor - seatY)} px, ${Math.round(((floor - seatY) / hipY) * 100)}% of the hip height): seated they would look like standing — lower the seat or scale the furniture`);
    if (legs && floor - seatY > legs * 1.05) this.issue("warning", `${actor}'s feet do not reach the floor from "${on}" (seat ${Math.round(floor - seatY)} px high, legs ${Math.round(legs)} px): they dangle`);
    if (d3) this.sit3d(actor, (floor - seatY) / s, at, how, !("furniture" in place) && !place.h);
    else if (front) this.frontLegs(actor, sitX, seatY + ("furniture" in place ? (this.sitFrontOf(actor)?.sink ?? 0) * s : 0), floor, dir, at, how, seatView as "front" | "half");
    // Feet on the floor ahead, or (seat too high) dangling: knees bent, shins hanging.
    else if (!d3) this.feetDown(actor, sitX + dir * thigh * (floor - seatY > hipY * 0.3 ? 0.95 : 1.3), dir, Math.min(floor, seatY + (legs ?? 0) * 0.6), at, 0.5);
    this.rests.push({ actor, kind: "sit", on, t0: at, t1: Infinity, y: floor, front, hipY: seatY + (front && "furniture" in place ? (this.sitFrontOf(actor)?.sink ?? 0) * s : 0) });
  }
  /**
   * Sitting seen from the front: the thighs point at the camera (foreshortened: shorter and rounder),
   * the shins hang straight down to the floor under the knees; on the ground both are foreshortened.
   */
  /** A 2.5D rig (`rig3d`): poses are 3D, drawn from any angle. */
  private is3d(actor: string) {
    return !!(this.kit.characters[this.characterOf(actor)] as { rig3d?: unknown } | undefined)?.rig3d;
  }
  /** The view of a 2.5D rig drawn nearest to a yaw (degrees, 0 = facing the camera). */
  private nearestView(actor: string, yaw: number): string {
    const views = (this.kit.characters[this.characterOf(actor)] as { rig3d?: { views: Record<string, number> } }).rig3d!.views;
    return Object.entries(views).sort((a, b) => Math.abs(a[1] - yaw) - Math.abs(b[1] - yaw))[0][0];
  }
  /** Which side of the body's middle a leg's hip is on (−1: −x, +1: +x) in the rig's 3D build; the near leg at −x when they share it. */
  private hipSide(actor: string, side: "F" | "B"): -1 | 1 {
    const hip = (this.kit.characters[this.characterOf(actor)] as { rig3d?: { bones?: Record<string, { from: [number, number, number] }> } } | undefined)?.rig3d?.bones?.[`leg${side}1`]?.from[0] ?? 0;
    return hip < 0 ? -1 : hip > 0 ? 1 : side === "F" ? -1 : 1;
  }
  /**
   * A leg's channels opened outwards by `deg` in a pose: the knee away from the body's middle, on
   * its hip's side. Found on the rig's own forward kinematics (`rig3dPose`): `spread` (about the
   * forward axis) swings a hanging limb sideways, `turn` (about the vertical) a raised one —
   * whichever moves the knee out the most, with the sign that does; nothing when neither does.
   */
  private legOut(actor: string, values: Rig3dValues, side: "F" | "B", deg: number): NonNullable<Rig3dValues[string]> {
    const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
    const bone = `leg${side}1`, cur = { ...(values[bone] ?? {}) };
    const base = doc?.rig3d?.bones?.[bone] ? rig3dPose(doc, values)[bone] : undefined;
    if (!base) return cur;
    const away = this.hipSide(actor, side);
    let best = cur, gain = 0;
    for (const ch of ["spread", "turn"] as const)
      for (const sign of [1, -1]) {
        const v = { ...cur, [ch]: (cur[ch] ?? 0) + sign * deg };
        const knee = rig3dPose(doc, { ...values, [bone]: v })[bone].to;
        const g = (knee[0] - base.to[0]) * away;
        if (g > gain) [best, gain] = [v, g];
      }
    return best;
  }
  /**
   * Sitting in 3D (a 2.5D rig): thighs forward (knees up when the seat is low), shins down to the
   * floor, the body a little back; hands on the knees or in the lap. The same pose reads from any
   * angle the rig is drawn at.
   */
  private sit3d(actor: string, seatH: number, at: number, how: { legs?: string; hands?: "knees" | "lap" }, ground = false) {
    if (ground) return this.sitFloor3d(actor, at, how.legs ?? "straight");
    const rig = this.member(actor)?.rig;
    const tl = (rig?.legLength?.F ?? 200) / 2, sl = tl;
    // A low seat (shins longer than it is high): the knees rise a little and the shins slope forward
    // to the floor, feet ahead — people put their feet out rather than their knees up to the chest.
    // A high one: the shins hang (the feet dangle).
    const up = (Math.asin(Math.max(-0.35, Math.min(0.2, (sl - seatH) / tl))) * 180) / Math.PI;
    const slope = (Math.acos(Math.min(1, (seatH + tl * Math.sin((up * Math.PI) / 180)) / sl)) * 180) / Math.PI;
    const set = (ch: string, v: number) => this.set(actor, ch, r3(v), at, 0.5, "easeOut");
    for (const side of ["F", "B"]) {
      set(`bones.leg${side}1.rotation`, -90 - up);
      set(`bones.leg${side}2.rotation`, 90 + up - slope);
      if (this.hasChain(actor, `foot${side}`)) this.set(actor, `ik.foot${side}.mix`, 0, at, 0.3);
    }
    set("bones.body.rotation", 4);
    // Hands on the knees or in the lap: reached in 3D, so they
    // land there whatever the build (a belly, wide shoulders) and the seat.
    const lap = how.hands === "lap";
    const v: Rig3dValues = { body: { rotation: 4 } };
    for (const side of ["F", "B"]) v[`leg${side}1`] = { rotation: -90 - up }, v[`leg${side}2`] = { rotation: 90 + up - slope };
    this.pose3d.set(actor, v);
    this.handsOnLegs(actor, at, v, (P, side) => {
      return lap ? P.on(`leg${side}1`, 0.55, side === "F" ? 0.45 : -0.45) : P.on(`leg${side}1`, 0.85, 0);
    });
  }
  /**
   * Sitting on the floor in 3D: `straight` — legs out in front, leaning back on the hands behind;
   * `hug` — knees up to the chest, arms around them.
   */
  private sitFloor3d(actor: string, at: number, legs: string) {
    const set = (ch: string, v: number) => this.set(actor, ch, v, at, 0.5, "easeOut");
    for (const side of ["F", "B"]) if (this.hasChain(actor, `foot${side}`)) this.set(actor, `ik.foot${side}.mix`, 0, at, 0.3);
    const out = (side: string) => this.hipSide(actor, side as "F" | "B");
    const v: Rig3dValues = { body: { rotation: legs === "straight" ? 16 : legs === "hug" ? -8 : 0 } };
    for (const side of ["F", "B"]) {
      if (legs === "hug") {
        v[`leg${side}1`] = { rotation: -138 };
        v[`leg${side}2`] = { rotation: 128 };
      } else {
        v[`leg${side}1`] = { rotation: -86 };
        v[`leg${side}2`] = { rotation: 4 };
        // Toes up (a foot stays level with the body unless turned).
        if (this.hasBone(actor, `foot${side}`)) set(`bones.foot${side}.rotation`, -70);
      }
    }
    // The legs a little apart: each knee out, away from the body's middle.
    for (const side of ["F", "B"] as const) v[`leg${side}1`] = this.legOut(actor, v, side, legs === "hug" ? 4 : 6);
    for (const [b, val] of Object.entries(v)) if (b.startsWith("leg")) for (const [k, x] of Object.entries(val)) set(`bones.${b}.${k}`, x!);
    set("bones.body.rotation", v.body.rotation!);
    this.pose3d.set(actor, v);
    // Straight: leaning back on the hands, flat on the floor behind the hips; hug: hands clasped in
    // front of the shins, elbows out.
    this.handsOnLegs(actor, at, v, (P, side) => {
      if (legs === "hug") return P.around(side);
      return P.behind(side);
    }, legs === "hug" ? (side) => [out(side), 0.1, 0.25] : undefined);
  }
  /**
   * Puts a 2.5D rig's hands on its legs in a pose (`values`: the legs and the body's lean): arms
   * reached in 3D (`reach3d`) to points the callback picks — `on(bone, t, inward)`: the top of a
   * thigh at `t` of its length, moved towards the middle by `inward` of the hips' half width;
   * `around(side)`: in front of the shins (hugging the knees); `behind(side)`: on the floor behind
   * the hips. Elbows go back and out, unless `pole` says otherwise.
   */
  private handsOnLegs(actor: string, at: number, values: Rig3dValues, pick: (P: { on: (bone: string, t: number, inward: number) => [number, number, number]; around: (side: string) => [number, number, number]; behind: (side: string) => [number, number, number] }, side: string) => [number, number, number], pole?: (side: string) => [number, number, number]) {
    const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
    const bones = doc.rig3d?.bones;
    if (!bones?.armF1 || !bones.armF2 || !bones.legF1 || !bones.legF2) return;
    const pose = rig3dPose(doc, values);
    const thighLen = Math.hypot(bones.legF1.to[0] - bones.legF1.from[0], bones.legF1.to[1] - bones.legF1.from[1], bones.legF1.to[2] - bones.legF1.from[2]);
    const rr = thighLen * 0.13, hx = Math.abs(bones.legF1.from[0]);
    const P = {
      on: (bone: string, t: number, inward: number): [number, number, number] => {
        const b = pose[bone];
        const q = [0, 1, 2].map((k) => b.from[k] + (b.to[k] - b.from[k]) * t);
        return [q[0] + inward * hx, q[1] - rr, q[2]];
      },
      around: (side: string): [number, number, number] => {
        const a = pose.legF2, b = pose.legB2;
        const mid = (k: number, s: number) => ((a.from[k] + a.to[k]) / 2 + (b.from[k] + b.to[k]) / 2) / 2 + s;
        return [mid(0, side === "F" ? -rr * 0.6 : rr * 0.6), mid(1, -thighLen * 0.15), Math.max(a.from[2], a.to[2], b.from[2], b.to[2]) + rr * 1.4];
      },
      behind: (side: string): [number, number, number] => {
        const hip = pose[`leg${side}1`].from;
        return [hip[0] * 2.6, hip[1] + rr, hip[2] - thighLen * 0.8];
      },
    };
    for (const side of ["F", "B"] as const) {
      if (!bones[`arm${side}1`] || !bones[`arm${side}2`]) continue;
      const out = this.hipSide(actor, side);
      const sol = reach3d(doc, `arm${side}1`, `arm${side}2`, pick(P, side), values, pole?.(side) ?? [out * 0.6, 0.15, -1]);
      this.restArms.set(actor, { ...(this.restArms.get(actor) ?? {}), ...sol });
      for (const [b, val] of Object.entries(sol)) for (const [k, x] of Object.entries(val)) this.set(actor, `bones.${b}.${k}`, x!, at, 0.5, "easeOut");
    }
  }
  private unsit3d(actor: string, at: number) {
    this.pose3d.delete(actor);
    this.restArms.delete(actor);
    const set = (ch: string, v: number) => this.set(actor, ch, v, at, 0.45, "easeOut");
    for (const side of ["F", "B"]) {
      for (const b of [`leg${side}1`, `leg${side}2`, `arm${side}1`, `arm${side}2`]) set(`bones.${b}.rotation`, 0);
      for (const b of [`leg${side}1`, `leg${side}2`]) {
        set(`bones.${b}.turn`, 0);
        set(`bones.${b}.spread`, 0);
      }
      set(`bones.arm${side}1.spread`, 0);
      set(`bones.arm${side}2.turn`, 0);
      set(`bones.arm${side}1.turn`, 0);
      set(`bones.arm${side}2.spread`, 0);
      if (this.hasBone(actor, `foot${side}`)) set(`bones.foot${side}.rotation`, 0);
      if (this.hasChain(actor, `foot${side}`)) this.set(actor, `ik.foot${side}.mix`, 1, at + 0.3, 0.3);
    }
    set("bones.body.rotation", 0);
  }
  /** A rig's seated-facing-the-camera description (`meta.sitFront`). */
  private sitFrontOf(actor: string) {
    return (this.kit.characters[this.characterOf(actor)]?.meta as { sitFront?: SitFront } | undefined)?.sitFront;
  }
  private frontLegs(actor: string, x: number, seatY: number, floor: number, dir: number, at: number, how: { legs?: string; hands?: "knees" | "lap" } = {}, view: "front" | "half" = "front") {
    void how; void view;
    const doc = this.kit.characters[this.characterOf(actor)] as unknown as { skeleton: { id: string; from?: [number, number] }[]; meta?: { views?: { move?: { front?: Record<string, [number, number]> } }; sitFront?: SitFront } };
    const bone = (id: string) => doc.skeleton.find((b) => b.id === id)?.from;
    const s = this.scaleOf(actor);
    const drop = floor - seatY;
    // How much of the thigh shows (seen from a little above: the top of the lap) and how far apart
    // the knees and feet are (`meta.sitFront` of the rig).
    const seen = doc.meta?.sitFront?.thigh ?? 0.4, spread = doc.meta?.sitFront?.spread ?? 1;
    for (const side of ["F", "B"] as const) {
      const [hipJ, knee, ankle] = [bone(`leg${side}1`), bone(`leg${side}2`), bone(`foot${side}`)];
      if (!hipJ || !knee || !ankle || !this.hasChain(actor, `foot${side}`)) continue;
      const thigh = Math.hypot(knee[0] - hipJ[0], knee[1] - hipJ[1]) * s;
      const shin = Math.hypot(ankle[0] - knee[0], ankle[1] - knee[1]) * s;
      const ax = (ankle[0] + (doc.meta?.views?.move?.front?.[`leg${side}1`]?.[0] ?? 0)) * s;
      const footX = Math.round(x + dir * ax * spread);
      // The thigh points at the camera (seen end-on: short); the shin hangs from the knee, foreshortened
      // too when the seat is low (knees up), and the foot rests on the floor or dangles.
      const fore = thigh * seen;
      const shinSq = Math.max(-0.6, Math.min(0, (drop - fore) / shin - 1));
      this.set(actor, `bones.leg${side}1.squash`, r3(seen - 1), at, 0.5, "easeOut");
      this.set(actor, `bones.leg${side}2.squash`, r3(shinSq), at, 0.5, "easeOut");
      // A rig can draw the thigh seen end-on (a "lap": short and round, the knee on top).
      // A rig with a `seat` pose control draws the whole seated look itself (the lap, a skirt over it).
      if (this.hasControl(actor, "seat")) {
        if (side === "F") this.push({ at: this.t(at + 0.25), actor, action: "pose", control: "seat", value: "front", duration: 0 });
      } else if (this.hasPart(actor, `lap${side}`)) this.set(actor, `parts.lap${side}.variant`, "on", at + 0.25);
      // Hands on the knees (`sitFront.hands: "knees"`): the forearm comes towards the camera, so it
      // is foreshortened, and the elbow folds outwards, close to the body.
      if (doc.meta?.sitFront?.hands === "knees" && this.hasChain(actor, `hand${side}`)) {
        const kneeY = Math.round(seatY + fore * 0.85);
        this.set(actor, `bones.arm${side}2.squash`, -0.25, at + 0.1, 0.5, "easeOut");
        this.push({ at: this.t(at + 0.1), actor, action: "reach", chain: `hand${side}`, target: [footX, kneeY], duration: 0.5 });
        if (side === "F") this.set(actor, "ik.handF.bend", -1, at + 0.1);
      }
      const footY = Math.min(floor + (drop < fore + shin * 0.5 ? 8 * s : 0), seatY + fore + shin * (1 + shinSq));
      this.push({ at: this.t(at), actor, action: "reach", chain: `foot${side}`, target: [footX, Math.round(footY)], duration: 0.5 });
    }
  }



  /** Lies down face up on furniture (`bed` anchor, else `seat`), a set place (mark with `seat` and `lie`) or the ground; head towards the back. */
  lie(actor: string, on: string | null, at: number, sleep = false) {
    if (this.ridingAt(actor, at)) return this.issue("error", `${actor} cannot lie down: riding then (dismount first)`);
    const rest = this.restAt(actor, at);
    if (rest?.kind === "lie" && rest.on === on) {
      if (sleep && !rest.sleep) this.fallAsleep(actor, rest, at);
      return;
    }
    const place = this.restPlace(actor, on, "lie");
    if (!place) return;
    this.standUp(actor, at, 1.6);
    // Characters that tuck in (a turtle into its shell, a hedgehog curling up) do that instead.
    if (this.tucks(actor)) {
      if ("furniture" in place) {
        const anchor = this.furniturePoint(place.furniture, "bed") ? "bed" : "seat";
        const bed = this.furniturePoint(place.furniture, anchor);
        if (!bed) return this.issue("error", `"${place.furniture}" has no "bed" or "seat" anchor to lie on`);
        if (Math.abs(this.xAt(actor, at - 0.9) - bed[0]) > 30) at = Math.max(at, this.walk(actor, bed[0], at - 0.9, 0.8) + 0.1);
        this.push({ at: this.t(at), actor, action: "mount", on: place.furniture, anchor, point: [0, 0], duration: 0.5 });
        this.coverUp(place.furniture, at);
      } else {
        if (place.x !== undefined && Math.abs(this.xAt(actor, at - 0.9) - place.x) > 30) at = Math.max(at, this.walk(actor, place.x, at - 0.9, 0.8) + 0.1);
        if (place.h) this.set(actor, "y", Math.round(this.groundY(actor, at) - place.h), at, 0.5, "sineInOut");
      }
      this.push({ at: this.t(at + 0.2), actor, action: "pose", control: "tuck", value: "in", duration: 0.4 });
      const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y: this.groundY(actor, at), tuck: true };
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
      this.set(actor, "rotation", g.rotation, at, 0.6, "sineInOut");
      // On the pillow: the back of the head; on the bed: the back at the hips.
      const point: [number, number] = anchor === "pillow" ? [g.head[0] + g.normal[0] * back, g.head[1] + g.normal[1] * back] : g.contact;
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
      this.set(actor, "rotation", g.rotation, at, 0.6, "sineInOut");
      this.set(actor, "y", Math.round(y - place.h - g.offset[1]), at, 0.6, "sineInOut");
      this.bendNeck(actor, g.neck, at, 0.6);
      this.shadow(actor, at, { hide: true }, 0.4);
    }
    const r = { actor, kind: "lie" as const, on, t0: at, t1: Infinity, y: this.groundY(actor, at) };
    this.rests.push(r);
    if (sleep) this.fallAsleep(actor, r, at);
  }
  /** The blanket of a bed comes over whoever lies down (pulled up after they settle). */
  private coverUp(furniture: string, at: number) {
    const c = this.furnitureOf.get(furniture)?.cover;
    if (!c) return;
    // Pulled up from the foot of the bed: in quickly, sliding into place.
    const x = this.xAt(furniture, at), foot = this.facing(furniture, at) ? 1 : -1;
    this.set(c, "x", Math.round(x + foot * 70 * this.furnitureOf.get(furniture)!.scale), at + 0.4, 0);
    this.set(c, "opacity", 1, at + 0.4, 0.12, "easeOut");
    this.set(c, "x", Math.round(x), at + 0.4, 0.45, "easeOut");
  }
  /** …and goes when the last one gets up. */
  private uncover(furniture: string, actor: string, at: number) {
    const c = this.furnitureOf.get(furniture)?.cover;
    const others = this.rests.some((r) => r.kind === "lie" && r.on === furniture && r.actor !== actor && r.t0 <= at && r.t1 > at);
    if (c && !others) this.set(c, "opacity", 0, at, 0.3, "easeIn");
  }
  /** A rig with a `tuck` pose control (poses `out` / `in`) tucks in to lie down or sleep. */
  private tucks(actor: string) {
    const c = (this.kit.characters[this.characterOf(actor)]?.controls as Record<string, { type: string; poses?: Record<string, unknown> }> | undefined)?.tuck;
    return c?.type === "pose" && !!c.poses?.in;
  }
  /** Eyes closed ("sleep" emotion) and floating Zzz until they get up. */
  private fallAsleep(actor: string, rest: { actor: string; sleep?: boolean }, at: number) {
    rest.sleep = true;
    if ((this.kit.characters[this.characterOf(actor)]?.controls as Record<string, { poses?: Record<string, unknown> }> | undefined)?.emotion?.poses?.sleep)
      this.push({ at: this.t(at + 0.4), actor, action: "pose", control: "emotion", value: "sleep", duration: 0.5 });
  }
  /** Zzz over every sleeper, one after the other, while they sleep. */
  private snores() {
    for (const r of this.rests.filter((x) => x.sleep)) {
      const end = Math.min(r.t1, this.t1);
      // Tucked in: from the rig's `tuck` anchor, else just above the tucked body.
      const tuckAnchor = r.tuck && ((this.kit.characters[this.characterOf(r.actor)]?.anchors ?? {}) as Record<string, unknown>).tuck;
      for (let t = r.t0 + 0.9; t + 0.5 < end; t += 2.6) {
        if (!r.tuck || tuckAnchor) this.push({ at: this.t(t), action: "fx", type: "zzz", actor: r.actor, ...(tuckAnchor ? { anchor: "tuck" } : {}) });
        else this.push({ at: this.t(t), action: "fx", type: "zzz", x: Math.round(this.xAt(r.actor, t)), y: Math.round(this.groundY(r.actor, t) - (this.member(r.actor)?.rig.height ?? 200) * 0.35 * this.scaleOf(r.actor)) });
      }
    }
  }
  /** Trips and falls (standing), or falls off what they ride. */
  fallDown(actor: string, at: number, side: "front" | "back") {
    if (this.ridingAt(actor, at)) return this.fall(actor, at, side);
    if (this.restAt(actor, at)) return this.issue("warning", `${actor} cannot fall: already sitting or lying`);
    this.knockDown(actor, at, side, this.facing(actor, at) ? 1 : -1, 0.4);
  }
  /** Stands back up: from furniture, a set seat, the ground or after a fall. */
  getUp(actor: string, at: number) {
    const l = this.restAt(actor, at);
    if (!l) return this.issue("warning", `${actor} is not sitting or lying to get up`);
    l.t1 = at + 0.6;
    if (l.kind === "lie" && l.on) this.uncover(l.on, actor, at);
    if (l.sleep && this.hasControl(actor, "emotion")) this.push({ at: this.t(at), actor, action: "pose", control: "emotion", value: "happy", duration: 0.3 });
    if (l.tuck) {
      this.push({ at: this.t(at), actor, action: "pose", control: "tuck", value: "out", duration: 0.4 });
      if (l.on && this.furnitureOf.has(l.on)) {
        this.push({ at: this.t(at + 0.3), actor, action: "mount", on: null, duration: 0.5 });
        this.slide(actor, this.xAt(l.on, at) + (this.facing(l.on, at) ? 1 : -1) * 60 * this.scaleOf(actor), at + 0.3, 0.5);
      } else this.set(actor, "y", Math.round(l.y ?? this.groundY(actor, at)), at + 0.2, 0.4, "sineInOut");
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
    if (l.kind === "sit" && this.is3d(actor)) this.unsit3d(actor, at);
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
      this.slide(actor, this.xAt(l.on, at) + dir * ((rig?.legLength?.F ?? 80) / 2) * this.scaleOf(actor), at, 0.5);
    } else {
      this.set(actor, "y", Math.round(l.y ?? this.groundY(actor, at)), at, 0.5, "backOut");
      if (l.kind === "lie") this.set(actor, "rotation", 0, at, 0.6, "backOut");
    }
  }
  /** Moves an actor without a walking clip (thrown, stepping off a vehicle). */
  private slide(actor: string, x: number, abs: number, dur: number) {
    this.walks.push({ actor, t0: abs, t1: abs + dur, x0: this.xAt(actor, abs), x1: x });
    this.set(actor, "x", Math.round(x), abs, dur, "easeOut");
  }
  /** The riding pose (torso into the ride) while mounted. */
  private ridePoses() {
    for (const r of this.rides) {
      if (!this.vehicleOf.has(r.vehicle)) continue; // carried on someone's shoulders: no riding pose
      const t1 = Math.min(r.t1, this.t1);
      if (t1 - r.t0 > 0.2 && this.hasClip(r.rider, "ride")) this.push({ at: this.t(r.t0), actor: r.rider, action: "play", clip: "ride", loop: true, duration: r3(t1 - r.t0), fadeIn: 0.3, fadeOut: 0.3 });
    }
  }

  /** Cross to the far ground walking away from the camera (back view), hand in hand. */
  cross(who: string[], to: string, at: number, until: number) {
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

  // -------------------------------------------------- camera
  /**
   * Camera moves the staging asked for ([from, until, momentary], episode time): the automatic camera
   * keeps out of them; after a momentary one it frames the conversation again at once.
   */
  private camBeats: [number, number, boolean?][] = [];
  /**
   * The conversation camera (`Staging.camera.style: "conversation"`): one stable framing of the people
   * in the exchange — whoever spoke in the last 8 s, plus the one addressed — never a cut per line.
   * It re-frames only when they change (someone joins or drops out, comes in or leaves the picture),
   * looking again every 12 s at most; a small move blends, a big one cuts. A `camera` beat wins: the
   * framing waits until it is over and the people in the exchange change again.
   */
  private conversationCamera() {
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
      for (const a of this.script.slice(n)) if (a.action === "camera") Object.assign(a, small ? { blend: 1.2 } : { blend: 0, lag: 0.05 });
      [current, since, box, afterBeat] = [key, t, span, false];
    }
  }

  /** Where a cast member's face is at a moment (scene px): the rig's `face` (else `head`) anchor where they stand. */
  private faceAt(id: string, abs: number): [number, number] {
    const anchors = (this.kit.characters[this.characterOf(id)]?.anchors ?? {}) as Record<string, { at?: [number, number] }>;
    const s = this.scaleOf(id), at = anchors.face?.at ?? anchors.head?.at ?? [0, -(this.member(id)?.rig.height ?? 300) * 0.8];
    return [this.xAt(id, abs) + at[0] * s * (this.facing(id, abs) ? 1 : -1), this.groundY(id, abs) + at[1] * s];
  }
  /**
   * The zoom that fits everyone's head in the picture (`kit.width` × `kit.height`, the conversation
   * shot's padding): the core's `frame` fit over the faces, each with room for the whole head.
   */
  private conversationFit(who: string[], abs: number) {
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
  private conversationShot(who: string[], speaker: string | undefined, at: number) {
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

  camera(c: { type: string; who?: string | string[]; mark?: string; to?: string; duration?: number; amount?: number }, at: number) {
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
        } else this.push({ at: abs, action: "camera", follow: who[0], offset: [120, -40], lag: 0.6, axes: "x", blend: 0.8 });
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
        if (c.type === "pull-out") this.camera({ type: c.to === "wide" || !c.to ? "close" : "medium", who: c.who, mark: c.mark }, at);
        const n = this.script.length;
        this.camera({ type: to, who: c.type === "pull-out" && to === "wide" ? undefined : c.who, mark: c.mark, duration: dur }, c.type === "pull-out" ? at + 0.05 : at);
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
  private band(who: string[], at: number): { band?: [number, number] } {
    const cast = who.filter((w) => this.kit.cast[w]);
    if (!cast.length || cast.some((w) => this.crossed.has(w))) return {};
    const ground = this.setDef.ground.near;
    const top = Math.min(...cast.map((w) => ground - (this.member(w)?.rig.height ?? 300) * this.scaleOf(w)));
    return { band: [Math.round(top), ground + 30] };
  }

  /** The set's lighting for the scene: `moods` stripped from lights, an ambient layer for the moods to darken. */
  private sceneLighting() {
    const l = this.setDef.lighting as { lights?: Record<string, unknown>[]; ambient?: unknown };
    return {
      ...l,
      ...(l.lights ? { lights: l.lights.map(({ moods: _, ...rest }) => rest) } : {}),
      ambient: l.ambient ?? { color: "#1c1f4a", opacity: 0 },
    };
  }

  // -------------------------------------------------- continuity checks
  /** Two characters covering each other for more than half a second (not hand in hand). */
  /** Invisible at an episode time (opacity track at 0: waiting to enter, gone after leaving). */
  private hiddenAt(actor: string, abs: number) {
    const tr = this.tracks[`actors.${actor}.opacity`] as [number, number][] | undefined;
    if (!tr?.length) return false;
    const t = this.t(abs);
    let v = tr[0][1];
    for (const [k, val] of tr) if (k <= t) v = val;
    return v <= 0.01;
  }
  private checkOverlaps() {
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

  // -------------------------------------------------- dialogue (automatic)
  private canTurn(actor: string, abs: number) {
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
  private turnHead(actor: string, target: string, abs: number) {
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
  private turnTowards(actor: string, x: number, abs: number) {
    if (!this.canTurn(actor, abs)) return;
    const dx = x - this.xAt(actor, abs);
    if (Math.abs(dx) < 20) return;
    this.push({ at: this.t(abs), actor, action: "face", direction: dx > 0 ? "right" : "left" });
  }
  /**
   * A gesture clip's arms, for someone seated on a 2.5D rig: its arm keys looped from `at` to
   * `until` (else once) as sets, then back to rest.
   */
  private gestureSeated(actor: string, clip: string, at: number, until?: number): boolean {
    const c = (this.kit.characters[this.characterOf(actor)]?.clips as Record<string, { duration: number; loop?: boolean; tracks: Record<string, [number, unknown, string?][]> }> | undefined)?.[clip];
    if (!c) return false;
    const arms = Object.entries(c.tracks).filter(([k]) => /^bones\.arm[FB][12]\.(rotation|turn|spread)$/.test(k));
    if (!arms.length) return false;
    const end = until ?? at + c.duration;
    for (const side of ["F", "B"] as const) if (arms.some(([k]) => k.startsWith(`bones.arm${side}`))) this.cutArm(actor, side, at - 0.3, end);
    // Into the clip's first pose: the hand along an arc to where it puts it (no snap, no swing round).
    const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
    for (const side of ["F", "B"] as const) {
      const first: Rig3dValues = {};
      for (const [ch, keys] of arms) {
        const m = /^bones\.(arm[FB][12])\.(\w+)$/.exec(ch)!;
        if (!m[1].startsWith(`arm${side}`) || typeof keys[0]?.[1] !== "number") continue;
        (first[m[1]] ??= {})[m[2] as "rotation"] = keys[0][1] as number;
      }
      if (!Object.keys(first).length) continue;
      const hand = rig3dPose(doc, { ...(this.pose3d.get(actor) ?? {}), ...first })[`arm${side}2`]?.to;
      const full: Rig3dValues = Object.fromEntries([`arm${side}1`, `arm${side}2`].map((b) => [b, { rotation: 0, turn: 0, spread: 0, ...(first[b] ?? {}) }]));
      if (hand) this.arm3d(actor, hand, at, 0.3, side, full);
    }
    for (let t0 = at; t0 < end - 0.05; t0 += c.duration) {
      for (const [ch, keys] of arms) {
        let prev = 0;
        for (const [kt, v] of keys) {
          const t = t0 + kt;
          if (t > end) break;
          if (t > at + 1e-6) this.set(actor, ch, v, t0 + prev, Math.max(0, kt - prev), "sineInOut");
          prev = kt;
        }
      }
      if (!c.loop) break;
    }
    for (const side of ["F", "B"] as const) if (arms.some(([k]) => k.startsWith(`bones.arm${side}`))) {
      this.armBusy.push({ actor, side, t0: at, t1: end });
      this.armRest(actor, end, 0.45, side);
    }
    if (this.hasPart(actor, "handF")) this.set(actor, "parts.handF.variant", "open", at);
    return true;
  }
  /**
   * Holding a baby (or anyone small) in the arms: both arms in front of the chest in 3D, the little
   * one sitting on them (riding the near hand), drawn in front; until `until`, then put down beside.
   */
  cradle(adult: string, baby: string, at: number, until?: number) {
    if (!this.present.includes(baby)) return this.issue("error", `${adult} cannot cradle "${baby}": not in the block`);
    if (!this.is3d(adult) || !this.point3d(adult, "chest")) return this.issue("error", `${adult} cannot cradle: needs a 2.5D rig with a chest point (rig3d.points.chest)`);
    this.closeOK.push({ a: adult, b: baby, t0: at - 0.5, t1: (until ?? Infinity) + 1 });
    const chest = this.point3d(adult, "chest")!;
    // (The forearms across the belly, a seat for the little one.)
    this.arm3d(adult, [chest[0] - 6, chest[1] + 70, chest[2] + 22], at, 0.5, "F");
    this.arm3d(adult, [chest[0] + 26, chest[1] + 64, chest[2] + 16], at, 0.5, "B");
    // The little one sits: thighs forward, shins down.
    for (const side of ["F", "B"]) {
      this.set(baby, `bones.leg${side}1.rotation`, -90, at - 0.3, 0.3);
      this.set(baby, `bones.leg${side}2.rotation`, 80, at - 0.3, 0.3);
      if (this.hasChain(baby, `foot${side}`)) this.set(baby, `ik.foot${side}.mix`, 0, at - 0.3, 0.2);
    }
    this.face(baby, this.facing(adult, at) ? "right" : "left", at);
    this.push({ at: this.t(at), actor: baby, action: "mount", on: adult, anchor: "hand", point: this.hipOf(baby), duration: 0.5, facing: "own" });
    // Drawn in front of the adult while held (the depth is a stepped track: back to its own after).
    const adultZ = (this.actors.find((x) => x.id === adult) as { z?: number } | undefined)?.z ?? 0;
    const babyZ = (this.actors.find((x) => x.id === baby) as { z?: number } | undefined)?.z ?? 0;
    this.set(baby, "z", adultZ + 0.5, at);
    this.shadow(baby, at, { hide: true }, 0.3);
    if (until !== undefined) {
      this.push({ at: this.t(until), actor: baby, action: "mount", on: null, duration: 0.5 });
      for (const side of ["F", "B"] as const) this.armRest(adult, until, 0.45, side);
      this.set(baby, "z", babyZ, until + 0.5);
      for (const side of ["F", "B"]) {
        this.set(baby, `bones.leg${side}1.rotation`, 0, until, 0.4);
        this.set(baby, `bones.leg${side}2.rotation`, 0, until, 0.4);
        if (this.hasChain(baby, `foot${side}`)) this.set(baby, `ik.foot${side}.mix`, 1, until + 0.3, 0.2);
      }
      this.shadow(baby, until, { hide: false }, 0.3);
    }
  }
  /** The arms a clip moves held at rest (no 3D pose under it) while it plays, kept for it. */
  private clearArms(actor: string, clip: string, at: number, until?: number) {
    const c = (this.kit.characters[this.characterOf(actor)]?.clips as Record<string, { duration: number; tracks: Record<string, unknown> }> | undefined)?.[clip];
    if (!c) return;
    const end = (until ?? at + c.duration) + 0.1;
    for (const side of ["F", "B"] as const) {
      if (!Object.keys(c.tracks).some((k) => k.startsWith(`bones.arm${side}`))) continue;
      this.cutArm(actor, side, at - 0.1, end);
      for (const b of [`arm${side}1`, `arm${side}2`]) for (const k of ["rotation", "turn", "spread"]) this.set(actor, `bones.${b}.${k}`, 0, at - 0.1, 0.2, "easeInOut");
      this.armBusy.push({ actor, side, t0: at - 0.1, t1: end });
    }
  }
  /** Talking hands while seated: the near hand up in front of the chest and back, a beat every ~1.6 s. */
  private talkSeated(actor: string, s: number, e: number) {
    const chest = this.point3d(actor, "chest");
    if (!chest) return;
    const d = e - s;
    const n = Math.max(1, Math.round(d / 1.6));
    // (Its own moves are automatic: they do not keep later gestures away.)
    const busy = this.armBusy.length;
    for (let k = 0; k < n; k++) {
      const t0 = s + 0.15 + (k * d) / n, span = d / n;
      // Not with an arm doing something else (holding a phone, a glass…): the other one, else none.
      const free = (sd: string) => !this.armBusy.some((b) => b.actor === actor && b.side === sd && b.t0 < t0 + span + 0.5 && b.t1 > t0 - 0.5);
      const hand: "F" | "B" | undefined = free("F") ? "F" : free("B") ? "B" : undefined;
      if (!hand) continue;
      const up = Math.min(0.45, span * 0.3);
      // In front of the chest, a little lower and out, varying from beat to beat.
      const side = k % 2 ? 1 : -1;
      // (The far hand mirrors the chest point; its gesture smaller, lower.)
      const x = hand === "F" ? chest[0] + side * 6 : -chest[0] + side * 4, lower = hand === "F" ? 0 : 14;
      this.arm3d(actor, [x, chest[1] + 28 + lower + (k % 3) * 6, chest[2] - 4], t0 + up, up, hand);
      if (this.hasPart(actor, `hand${hand}`)) this.set(actor, `parts.hand${hand}.variant`, "open", t0);
      this.armRest(actor, t0 + Math.max(up + 0.3, span * 0.75), Math.min(0.5, span * 0.25), hand);
    }
    for (const hand of ["F", "B"]) if (this.hasPart(actor, `hand${hand}`) && !this.armBusy.some((b) => b.actor === actor && b.side === hand && b.t0 <= e && b.t1 > e)) this.set(actor, `parts.hand${hand}.variant`, null, e + 0.2);
    this.armBusy.length = busy;
  }
  /** Walking at a moment (or about to: a walk starting within `pad` seconds). */
  private walkingAt(actor: string, t: number, pad = 0) {
    return this.walks.some((w) => w.actor === actor && w.t0 - pad <= t && w.t1 > t);
  }
  private speakerOf(l: Line): string[] {
    if (l.song || norm(l.speaker) === "song") return [...this.present];
    const id = speakerId(this.kit, l.speaker);
    return id && this.present.includes(id) ? [id] : [];
  }
  private addressed(l: Line, speaker: string): string | undefined {
    const text = ` ${norm(l.text)} `;
    return this.present.find((id) => {
      if (id === speaker) return false;
      const c = this.kit.cast[id];
      return [c.name, ...(c.aliases ?? [])].some((n) => text.includes(` ${norm(n)} `));
    });
  }
  dialogue(noTurn: Set<number>) {
    for (const l of this.time.lines.filter((l) => l.s >= this.t0 && l.s < this.t1)) {
      const speakers = this.speakerOf(l);
      const at = this.t(l.s);
      for (const id of speakers) {
        this.push({ at, actor: id, action: "say", cues: lineCues(l) });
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

  // -------------------------------------------------- build
  // -------------------------------------------------- anticipation and settle
  /** The scene's `animation`: the staging's cartoon timing without what the director stages itself. */
  private sceneAnimation(): { animation?: Animation } {
    if (!this.animation) return {};
    // (`arcs` goes on to the scene too: its reach blends travel along arcs.)
    const { anticipation, life, ...rest } = this.animation;
    return (anticipation === undefined && life === undefined) || Object.keys(rest).length ? { animation: rest } : {};
  }
  /**
   * Everything that turns or holds the whole body other than the walks' leans — rotations of the
   * placement (lying, falls, flights, getting up), sitting, lying, riding or being carried — as
   * [from, to] intervals (episode time).
   */
  private bodyHeld(actor: string): [number, number][] {
    return [
      ...this.script.filter((x) => x.action === "set" && x.actor === actor && x.channel === "rotation").map((x) => [x.at + this.t0, x.at + this.t0 + ((x.duration as number | undefined) ?? 0)] as [number, number]),
      ...this.rests.filter((r) => r.actor === actor).map((r) => [r.t0, r.t1] as [number, number]),
      ...this.rides.filter((r) => r.rider === actor).map((r) => [r.t0, r.t1] as [number, number]),
    ];
  }
  /**
   * Walks lean from the feet (the placement's rotation; the origin is between the feet, and a
   * positive angle turns the top towards +x whatever the flip): a little back before setting off,
   * into the move while going (more for a run), past upright the other way on arrival and back to
   * upright. Walks one after the other keep leaning. Nothing of it while something else turns or
   * holds the body; one that holds it right after the arrival gets it upright first, without the
   * overshoot.
   */
  private leanWalks() {
    const a = this.anticipation;
    if (!(a > 0)) return;
    const PRE = 0.18, INTO = 0.25, OVER = 0.15, SETTLE = 0.3;
    for (const actor of new Set(this.leans.map((l) => l.walk.actor))) {
      const held = this.bodyHeld(actor);
      // (Times are kept to the millisecond: what ends as another starts does not overlap it.)
      const clear = (from: number, to: number) => !held.some(([p, q]) => p < to - 0.003 && q > from + 0.003);
      const walks = this.leans
        .filter((l) => l.walk.actor === actor && Math.abs(l.walk.x1 - l.walk.x0) > 4 && l.walk.t1 - l.walk.t0 > 0.1 && clear(l.walk.t0, l.walk.t1))
        .sort((p, q) => p.walk.t0 - q.walk.t0);
      // (The next walk takes the lean over when it starts before this one would have settled.)
      const chained = (w: Walk, n: Walk | undefined) => !!n && n.t0 - w.t1 < PRE + OVER + SETTLE && clear(w.t1, n.t0);
      walks.forEach((l, i) => {
        const w = l.walk, prev = walks[i - 1]?.walk, next = walks[i + 1]?.walk;
        const dir = Math.sign(w.x1 - w.x0);
        const into = Math.min(INTO, (w.t1 - w.t0) / 2);
        if (prev && chained(prev, w)) {
          // Turning back the other way: from the old lean to this one's wind-up as the first ends.
          if (Math.sign(prev.x1 - prev.x0) !== dir) {
            const from = Math.max(prev.t0 + Math.min(INTO, (prev.t1 - prev.t0) / 2), w.t0 - PRE);
            this.set(actor, "rotation", r3(-dir * 3 * a), from, w.t0 - from, "sineInOut");
          }
        } else if (w.t0 - PRE >= this.t0 && clear(w.t0 - PRE, w.t0)) this.set(actor, "rotation", r3(-dir * 3 * a), w.t0 - PRE, PRE, "sineInOut");
        this.set(actor, "rotation", r3(dir * 5 * a * (l.run ? 1.5 : 1)), w.t0, into, "sineInOut");
        if (chained(w, next)) return;
        const stop = held.map(([p]) => p).filter((p) => p >= w.t1 - 0.003 && p < w.t1 + OVER + SETTLE).sort((p, q) => p - q)[0];
        if (stop === undefined) {
          this.set(actor, "rotation", r3(-dir * 2.5 * a), w.t1, OVER, "sineInOut");
          this.set(actor, "rotation", 0, w.t1 + OVER, SETTLE, "sineInOut");
        } else {
          const from = Math.max(w.t0 + into, stop - 0.25);
          this.set(actor, "rotation", 0, from, Math.max(0, stop - from), "sineInOut");
        }
      });
    }
  }
  /** The actor's scale as last set by a moment (else its own), and whether it is a single number. */
  private scaleAt(actor: string, abs: number): { base: [number, number]; single: boolean } {
    const last = this.script.filter((x) => x.action === "set" && x.actor === actor && x.channel === "scale" && x.at <= this.t(abs) + 1e-6).sort((p, q) => p.at - q.at).pop();
    const v = (last?.value ?? (this.actors.find((x) => x.id === actor)?.scale as number | [number, number] | undefined) ?? 1) as number | [number, number];
    return Array.isArray(v) ? { base: [v[0], v[1]], single: false } : { base: [v, v], single: true };
  }
  /**
   * A landing's squash and settle (`animation.anticipation`): wider and shorter on touching the
   * ground, a little taller after, back to the actor's own scale — about the origin, between the
   * feet, so the feet stay on the ground. Thrown down lying (`lying`: where the body rests, as
   * `lying()` gives it), the body flattens across instead and its `y` keeps the back on the ground.
   * Not over another change of the scale (or, lying, of the height) under way.
   */
  private squash(actor: string, at: number, lying?: { rotation: number; contact: [number, number]; dir: number; y: number }) {
    // A landing squashes fully whenever anticipation is on (the option switches it, it does not
    // scale it): a small value must never land softer than the plain touch-down it replaces.
    const a = 1;
    const END = 0.3;
    const busy = (channel: string) => this.script.some((x) => x.action === "set" && x.actor === actor && x.channel === channel && x.at + this.t0 < at + END && x.at + this.t0 + ((x.duration as number | undefined) ?? 0) > at + 0.003);
    if (busy("scale") || (lying && busy("y"))) return;
    const { base, single } = this.scaleAt(actor, at);
    const rad = ((lying?.rotation ?? 0) * Math.PI) / 180;
    // (Lying, the body's own x is across it: the squash is on that axis.)
    const across = Math.abs(Math.sin(rad)) > 0.7;
    const keys: [number, [number, number], string][] = [
      [0.06, [1 + 0.12 * a, 1 - 0.12 * a], "easeOut"],
      [0.16, [1 - 0.03 * a, 1 + 0.04 * a], "sineInOut"],
      [END, [1, 1], "sineInOut"],
    ];
    // (A pair from here on: a number would step to a pair instead of easing into it.)
    this.set(actor, "scale", base, at - 0.002, 0);
    let t = at;
    for (const [k, [u, v], ease] of keys) {
      const [kx, ky] = across ? [v, u] : [u, v];
      this.set(actor, "scale", [r3(base[0] * kx), r3(base[1] * ky)], t, at + k - t, ease);
      if (lying) {
        // Where the resting point lands with this scale (as `lying()` places it): kept on the ground.
        const px = lying.contact[0] * lying.dir * base[0] * kx, py = lying.contact[1] * base[1] * ky;
        const y = lying.y - (px * Math.sin(rad) + py * Math.cos(rad));
        this.set(actor, "y", k === END ? Math.round(y) : r3(y), t, at + k - t, ease);
      }
      t = at + k;
    }
    if (single) this.set(actor, "scale", base[0], at + END + 0.002, 0);
  }
  /**
   * Free moves of the limbs end with an overshoot that settles (`backOut`) from `anticipation` 0.5
   * (below that they keep their ease): a move of 0.25 s or more eased in and out, not taken over
   * within 0.1 s of its end. Not `arm3d`'s arcs (timed in-betweens), nor moves eased out into a
   * contact (sitting, hands on the knees, hiding), nor the short holds.
   */
  private settleLimbs() {
    if (this.anticipation < 0.5) return;
    const sets = this.script.filter((x) => x.action === "set" && typeof x.channel === "string" && LIMB.test(x.channel));
    for (const x of sets) {
      const dur = (x.duration as number | undefined) ?? 0;
      if (dur < 0.25 || this.arcKeys.has(x) || !(x.ease === undefined || x.ease === "sineInOut" || x.ease === "easeInOut")) continue;
      if (sets.some((y) => y !== x && y.actor === x.actor && y.channel === x.channel && y.at >= x.at - 1e-6 && y.at <= x.at + dur + 0.1 + 1e-6)) continue;
      x.ease = "backOut";
    }
  }

  // -------------------------------------------------- life in the eyes and head (`animation.life`)
  /** Life in the eyes and head, 0..1 (the block's `animation`, else the staging's; 0: off). */
  private get life() {
    return Math.min(1, Math.max(0, Number(this.animation?.life ?? 0) || 0));
  }
  /** Arcs on IK moves, 0..1 (the block's `animation`, else the staging's; 0: off). */
  private get arcs() {
    return Math.min(1, Math.max(0, Number(this.animation?.arcs ?? 0) || 0));
  }
  /** Takes (reaction and double takes) per actor: the face and the body are theirs while they last. */
  private takes: { actor: string; t0: number; t1: number }[] = [];
  /** Blinks staged on head turns (saccades keep out of them). */
  private blinkLog: { actor: string; t0: number; t1: number }[] = [];
  /**
   * A rig's eyes: the switch part its `blink` behaviour closes (else a switch part `eyes`), when it
   * draws a closed variant — with its variants and default.
   */
  private eyesOf(actor: string): { part: string; open: string; closed: string; variants: string[]; def?: string } | undefined {
    const doc = this.kit.characters[this.characterOf(actor)] as { behaviors?: { type: string; part?: string; open?: string; closed?: string }[]; parts?: { id: string; type: string; variants?: Record<string, unknown>; default?: string }[] } | undefined;
    const b = doc?.behaviors?.find((x) => x.type === "blink" && x.part);
    const part = doc?.parts?.find((p) => p.type === "switch" && p.id === (b?.part ?? "eyes"));
    const variants = Object.keys(part?.variants ?? {});
    const closed = b?.closed ?? "closed";
    if (!part || !variants.includes(closed)) return undefined;
    return { part: part.id, open: b?.open ?? (variants.includes("open") ? "open" : (part.default ?? variants[0])), closed, variants, def: part.default };
  }
  /** The emotion an actor shows at a moment (the last one posed). */
  private emotionAt(actor: string, abs: number): string | undefined {
    const t = this.t(abs);
    let v: unknown;
    for (const a of this.script) if (a.actor === actor && a.action === "pose" && a.control === "emotion" && a.at <= t + 1e-6) v = a.value;
    return typeof v === "string" ? v : undefined;
  }
  /** The variant the eyes rest on at a moment: the current emotion's when its pose sets them, else the part's default. */
  private eyesAt(actor: string, abs: number): string {
    const eyes = this.eyesOf(actor)!;
    const poses = (this.kit.characters[this.characterOf(actor)]?.controls?.emotion as { poses?: Record<string, Record<string, unknown>> } | undefined)?.poses;
    const emotion = this.emotionAt(actor, abs);
    const v = emotion ? poses?.[emotion]?.[`parts.${eyes.part}.variant`] : undefined;
    return typeof v === "string" && eyes.variants.includes(v) ? v : (eyes.def ?? eyes.open);
  }
  /** Frames per drawing of an actor (its cast entry's `twos`, else the block's). */
  private drawingOf(actor: string): number {
    const tw = this.block.cast.find((c) => c.id === actor)?.twos ?? this.animation?.twos;
    return tw === true ? 2 : typeof tw === "number" ? Math.max(1, tw) : 1;
  }
  /** Asleep, dead or out of sight: no eye or head life then. */
  private still(actor: string, abs: number) {
    const e = this.emotionAt(actor, abs);
    return e === "sleep" || e === "dead" || this.hiddenAt(actor, abs) || !!this.rests.find((r) => r.actor === actor && r.sleep && r.t0 <= abs && r.t1 > abs);
  }
  private inTake(actor: string, a: number, b: number) {
    return this.takes.some((k) => k.actor === actor && k.t0 < b && k.t1 > a);
  }
  /** The value a channel was last set to (by a `set` begun by then), if any. */
  private setBefore(actor: string, channel: string, abs: number): unknown {
    const t = this.t(abs);
    let v: unknown;
    for (const a of this.script) if (a.actor === actor && a.action === "set" && a.channel === channel && a.at <= t + 1e-6) v = a.value;
    return v;
  }
  /**
   * The eyes blink on every head turn — a `face` (flip or in-between turn), a new `view`, a new
   * gaze target — as animators do: closed for 3 frames (two drawings on twos) from a frame before
   * the turn, then back to where they rest. One blink per turn (its in-betweens are one turn).
   */
  private blinks() {
    if (!(this.life > 0)) return;
    const frame = 1 / (this.kit.fps ?? 30);
    for (const actor of this.present) {
      const eyes = this.eyesOf(actor);
      if (!eyes) continue;
      const len = Math.max(3, this.drawingOf(actor) > 1 ? 2 * this.drawingOf(actor) : 0) * frame;
      const turns: number[] = [];
      let view: unknown, look: unknown = null;
      for (const a of this.script.filter((x) => x.actor === actor).sort((p, q) => p.at - q.at)) {
        const abs = this.t0 + a.at;
        if (a.action === "face") {
          if ((this.facing(actor, abs - 0.002) ? "right" : "left") !== a.direction && a.at > 0.05) turns.push(abs);
        } else if (a.action === "pose" && a.control === "view") {
          if (view !== undefined && a.value !== view && a.at > 0.05) turns.push(abs);
          view = a.value;
        } else if (a.action === "lookAt") {
          if (JSON.stringify(a.target ?? null) !== JSON.stringify(look) && a.at > 0.05) turns.push(abs);
          look = a.target ?? null;
        }
      }
      // (Changes less than 0.35 s apart are one turn: the drawings of a turn, its way back, the gaze with it.)
      let prev = -Infinity;
      for (const t of turns.sort((p, q) => p - q)) {
        const same = t - prev < 0.35;
        prev = t;
        if (same) continue;
        const t0 = Math.max(this.t0, t - frame), t1 = t0 + len;
        if (t1 > this.t1 || this.still(actor, t0) || this.still(actor, t1) || this.inTake(actor, t0 - 0.05, t1 + 0.05)) continue;
        this.set(actor, `parts.${eyes.part}.variant`, eyes.closed, t0);
        this.set(actor, `parts.${eyes.part}.variant`, null, t1);
        this.blinkLog.push({ actor, t0, t1 });
      }
    }
  }
  /**
   * Listening or idle (not speaking, not walking), the gaze darts now and then: the pupils jump a
   * little sideways (±2 px × life) for 0.12 s and back, every 1.4–2.6 s (seeded by the actor and
   * the line: the same in every render). On the pupils bone, so the gaze keeps tracking its target.
   */
  private saccades() {
    const life = this.life;
    if (!(life > 0)) return;
    const lines = this.time.lines.filter((l) => l.s < this.t1 && l.e > this.t0);
    for (const actor of this.present) {
      if (!this.hasBone(actor, "pupils")) continue;
      const speaking = lines.filter((l) => this.speakerOf(l).includes(actor));
      let k = 0;
      for (let t = this.t0 + 0.4; ; ) {
        const line = this.time.lines.filter((l) => l.s <= t).pop()?.i ?? this.block.from;
        t += 1.4 + 1.2 * hash01(`${actor}|${line}|${k++}`);
        if (t + 0.2 > this.t1) break;
        const a = t, b = t + 0.17;
        if (speaking.some((l) => l.s - 0.2 < b && l.e + 0.1 > a)) continue;
        if (this.walks.some((w) => w.actor === actor && w.t0 - 0.3 < b && w.t1 > a)) continue;
        if (this.still(actor, a) || this.inTake(actor, a, b) || this.blinkLog.some((x) => x.actor === actor && x.t0 < b && x.t1 > a)) continue;
        const base = Number(this.setBefore(actor, "bones.pupils.x", a) ?? 0) || 0;
        const side = hash01(`${actor}|${line}|${k}|side`) < 0.5 ? -1 : 1;
        this.set(actor, "bones.pupils.x", r3(base + side * 2 * life), a, 0.03, "sineOut");
        this.set(actor, "bones.pupils.x", base, a + 0.12, 0.03, "sineIn");
      }
    }
  }
  /**
   * The head nods on the stressed words of a spoken line — the longest word of each clause and the
   * last word — +3° × life over 0.08 s and back over 0.16 s, on top of what the head does (direct
   * tracks add to clips and poses); none closer than 0.35 s to the previous one.
   */
  private accents() {
    const life = this.life;
    if (!(life > 0)) return;
    const letters = (w: string) => norm(w).replace(/ /g, "").length;
    for (const l of this.time.lines.filter((x) => x.s >= this.t0 && x.s < this.t1 && x.words?.length)) {
      if (l.song || norm(l.speaker) === "song") continue;
      const words = l.words!;
      const picks = new Set<number>([words.length - 1]);
      let from = 0;
      words.forEach((w, i) => {
        if (i < words.length - 1 && !/[,.!?…;:]["'”’»)\]]*$/.test(w.w.trim())) return;
        let best = from;
        for (let j = from; j <= i; j++) if (letters(words[j].w) > letters(words[best].w)) best = j;
        picks.add(best);
        from = i + 1;
      });
      const times = [...picks].map((i) => words[i].s).sort((p, q) => p - q);
      for (const actor of this.speakerOf(l)) {
        if (!this.hasBone(actor, "head")) continue;
        let prev = -Infinity;
        for (const s of times) {
          if (s - prev < 0.35 || s + 0.24 > this.t1) continue;
          prev = s;
          const rest = this.restAt(actor, s);
          if ((rest && rest.kind !== "sit") || this.still(actor, s) || this.inTake(actor, s, s + 0.24)) continue;
          // (Not over a head move staged by something else.)
          if (this.script.some((a) => a.actor === actor && a.action === "set" && a.channel === "bones.head.rotation" && a.at < this.t(s + 0.24) && a.at + ((a.duration as number | undefined) ?? 0) > this.t(s) - 0.02)) continue;
          const base = Number(this.setBefore(actor, "bones.head.rotation", s) ?? 0) || 0;
          this.set(actor, "bones.head.rotation", r3(base + 3 * life), s, 0.08, "sineOut");
          this.set(actor, "bones.head.rotation", base, s + 0.08, 0.16, "sineInOut");
        }
      }
    }
  }

  /**
   * Once a blink or a take has set the eyes, they follow the emotions again: each later emotion
   * sets them to its own eyes (or the default) as it crosses half weight, so a set variant never
   * outlives the face it was drawn for.
   */
  // -------------------------------------------------- takes
  /**
   * A take: anticipation (the body squashes 4% and leans 3° away from the target over 0.12 s, the
   * eyes shut), then the reaction on the moment (the eyes wide, the body stretched 6% up and leaning
   * 4° towards the target over 0.08 s, the head snapping to it, `surprised`), held 0.35 s and
   * settled over 0.3 s. A double take glances at the target first, looks back away after 0.25 s
   * and fires the full take 0.2 s later, 1.4× bigger. Sized by `animation.anticipation` (else 1).
   */
  reaction(actor: string, at: number, o: { double?: boolean; target?: unknown; line: number }) {
    const k = this.anticipation > 0 ? this.anticipation : 1;
    // The target: someone, a prop or a set mark (as `look` takes it).
    let target: unknown = null, tx: number | undefined;
    const tg = o.target;
    if (typeof tg === "string") {
      const mk = this.setDef.marks[tg] ?? (tg === "left" || tg === "right" || tg === "center" ? this.mark(tg) : undefined);
      if (this.actors.some((a) => a.id === tg) && tg !== actor) [target, tx] = [tg, this.xAt(tg, at)];
      else if (this.propStates.has(tg)) [target, tx] = [tg, this.propX(tg, at)];
      else if (mk) [target, tx] = [[mk.x, mk.y ?? this.setDef.ground.near - 180], mk.x];
      else this.issue("error", `line ${o.line} "take": unknown target "${tg}"${closest(tg, [...this.actors.map((a) => a.id as string).filter((a) => a !== actor), ...this.propStates.keys(), ...Object.keys(this.setDef.marks)])}: taken without looking at anything`);
    } else if (tg !== undefined && tg !== null) this.issue("error", `line ${o.line} "take": "target" is an id or a mark, got ${JSON.stringify(tg)}`);
    const x = this.xAt(actor, at);
    const dir = tx !== undefined && Math.abs(tx - x) > 1 ? Math.sign(tx - x) : this.facing(actor, at) ? 1 : -1;
    let T = at, m = 1;
    const start = at - 0.12;
    if (o.double) {
      // The glance, the look back away (to what they looked at before), then the full take.
      if (target !== null) {
        const before = [...this.script].filter((a) => a.actor === actor && a.action === "lookAt" && a.at <= this.t(at) + 1e-6).pop()?.target ?? null;
        this.push({ at: this.t(at), actor, action: "lookAt", target });
        this.push({ at: this.t(at + 0.25), actor, action: "lookAt", target: JSON.stringify(before) === JSON.stringify(target) ? null : before });
      }
      T = at + 0.57;
      m = 1.4;
    }
    const a0 = Math.max(this.t0, T - 0.12), hold = T + 0.08 + 0.35, end = hold + 0.3;
    this.takes.push({ actor, t0: Math.max(this.t0, Math.min(start, a0)), t1: end });
    const eyes = this.eyesOf(actor);
    if (eyes) {
      this.set(actor, `parts.${eyes.part}.variant`, eyes.closed, a0);
      this.set(actor, `parts.${eyes.part}.variant`, eyes.variants.includes("wide") ? "wide" : eyes.open, T);
    }
    if (target !== null) this.push({ at: this.t(T), actor, action: "lookAt", target });
    if ((this.kit.characters[this.characterOf(actor)]?.controls?.emotion as { poses?: Record<string, unknown> } | undefined)?.poses?.surprised) this.push({ at: this.t(T), actor, action: "pose", control: "emotion", value: "surprised", duration: 0.08 });
    if (eyes) this.set(actor, `parts.${eyes.part}.variant`, null, end);
    // The body, from the feet (as the walks lean): not while something else turns, holds or scales it.
    const held = this.bodyHeld(actor).some(([p, q]) => p < end && q > a0 - 0.003);
    const scaled = this.script.some((s) => s.action === "set" && s.actor === actor && s.channel === "scale" && s.at + this.t0 < end && s.at + this.t0 + ((s.duration as number | undefined) ?? 0) > a0);
    if (held || scaled) return;
    const { base, single } = this.scaleAt(actor, a0);
    const sc = (w: number, h: number): [number, number] => [r3(base[0] * w), r3(base[1] * h)];
    const A = 0.04 * k * m, S = 0.06 * k * m;
    this.set(actor, "scale", base, a0 - 0.002, 0);
    this.set(actor, "scale", sc(1 + A, 1 - A), a0, T - a0, "sineOut");
    this.set(actor, "rotation", r3(-dir * 3 * k * m), a0, T - a0, "sineOut");
    this.set(actor, "scale", sc(1 - A, 1 + S), T, 0.08, "easeOut");
    this.set(actor, "rotation", r3(dir * 4 * k * m), T, 0.08, "easeOut");
    this.set(actor, "scale", sc(1, 1), hold, 0.3, "sineInOut");
    this.set(actor, "rotation", 0, hold, 0.3, "sineInOut");
    if (single) this.set(actor, "scale", base[0], end + 0.002, 0);
  }

  // -------------------------------------------------- arcs (`animation.arcs`)
  /** Where an IK chain starts (its shoulder: the kit's rig info, else its first bone's joint) and its rest tip, in character space. */
  private chainJoints(actor: string, chain: string): { rest?: [number, number]; root?: [number, number] } | undefined {
    const doc = this.kit.characters[this.characterOf(actor)] as { ik?: { id: string; bones: string[] }[]; skeleton?: { id: string; from?: [number, number]; to?: [number, number] }[] } | undefined;
    const k = doc?.ik?.find((c) => c.id === chain);
    if (!k) return undefined;
    const bone = (id: string) => doc?.skeleton?.find((b) => b.id === id);
    const side = /^hand([FB])$/.exec(chain)?.[1] as "F" | "B" | undefined;
    const info = this.member(actor)?.rig;
    const root = (side && (info?.shoulder?.[side] as [number, number] | undefined)) ?? bone(k.bones[0])?.from;
    const rest = bone(k.bones[k.bones.length - 1])?.to ?? (side ? (info?.hand?.[side] as [number, number] | undefined) : undefined);
    return { ...(root ? { root: [root[0], root[1]] } : {}), ...(rest ? { rest: [rest[0], rest[1]] } : {}) };
  }

  build(): SceneDoc {
    this.placeCast();
    this.placeVehicles();
    this.placeFurniture();
    // Fixtures (traffic lights…).
    for (const f of this.setDef.fixtures ?? []) {
      const m = this.mark(f.mark);
      this.addActor(f.id, m.x, { character: f.character, y: f.y ?? m.y ?? this.setDef.ground.far ?? this.setDef.ground.near, scale: f.scale ?? 1, z: f.z ?? 0, flip: f.flip, parallax: f.parallax , holds: 0 });
      if (f.value) this.set(f.id, f.channel ?? "parts.light.variant", f.value, this.t0);
      // Moving scenery (clock hands, a weather vane, a windmill): its clip loops from the start.
      const loop = f.clip ?? (this.kit.characters[f.character]?.clips?.loop ? "loop" : undefined);
      if (loop) {
        if (this.kit.characters[f.character]?.clips?.[loop]) this.push({ at: 0, actor: f.id, action: "play", clip: loop, loop: true, fadeIn: 0 });
        else this.issue("error", `fixture "${f.id}": its rig has no clip "${loop}"`);
      }
    }
    // The light mood the block starts in: mood layers, lights and fixtures shown accordingly.
    this.mood = "";
    this.applyMood(this.block.mood ?? this.setDef.mood ?? "day", this.t0, 0);
    // Props.
    for (const g of this.block.graphics ?? []) this.graphic(g);
    if (this.block.album) this.album(this.block.album);
    for (const p of this.block.props ?? []) {
      const holder = p.heldBy;
      const x = holder ? this.xAt(holder, this.t0) : this.placeX(p.at ?? "center", this.t0);
      const def = this.kit.props[p.kind];
      const markY = typeof p.at === "string" ? this.setDef.marks[p.at]?.y : undefined;
      this.addProp(p.id, p.kind, p.color, x, (markY ?? this.setDef.ground.near) - (def?.radius ?? 20), holder ? 4 : 3);
      if (p.cord) this.tie(p.id, p.cord);
      if (holder) this.grab(holder, p.id, this.t0);
    }
    this.camera(this.block.camera ?? { type: "wide" }, this.t0);
    const noTurn = new Set<number>();
    // Walks of several characters to the same place at the same moment act as one group walk.
    const beats: Beat[] = [];
    for (const b of this.block.beats ?? []) {
      if (b.do !== "walk" && b.do !== "run") {
        beats.push(b);
        continue;
      }
      const key = (x: Beat) => JSON.stringify([x.do, x.line, x.word ?? null, !!x.end, x.offset ?? 0, x.to, x.until ?? null]);
      const same = beats.find((x) => (x.do === "walk" || x.do === "run") && key(x) === key(b));
      const list = (w: unknown) => (Array.isArray(w) ? w : [w]) as string[];
      if (same) same.who = [...list(same.who), ...list(b.who)];
      else beats.push({ ...b });
    }
    // In time order; a beat on a line that does not exist is reported and skipped (never a throw).
    const timed = beats.flatMap((b) => {
      const t = this.safeAt(b, `line ${b.line} "${b.do}"`);
      return t === undefined ? [] : [{ b, t }];
    });
    for (const { b } of timed.sort((p, q) => p.t - q.t)) {
      try {
        this.beat(b);
      } catch (e) {
        this.issue("error", `line ${b.line} "${b.do}": ${(e as Error).message}`);
      }
      if (b.do === "look" || b.do === "face") noTurn.add(b.line);
    }
    // What was left open by the beats: hand-in-hand clips end when the hands let go; a prop goes
    // back into the hand that holds it when its use ends.
    this.settleHolds();
    for (const g of this.regrabs) g.action.anchor = this.hand(g.prop, g.t).anchor;
    this.settleCarries();
    this.ridePoses();
    this.snores();
    this.dialogue(noTurn);
    if (this.cameraStyle === "conversation") this.conversationCamera();
    this.checkOverlaps();
    // Anticipation and settle, once every move is known (they keep out of the way of the others).
    this.leanWalks();
    this.settleLimbs();
    // Life in the eyes and head, and arcs on IK moves, once every turn, line and move is known.
    this.blinks();
    this.saccades();
    this.accents();
    if (this.arcs > 0) this.script.splice(0, this.script.length, ...arcIk(this.script, this.arcs, (actor, chain) => this.chainJoints(actor, chain)));
    for (const st of this.propStates.values()) {
      for (const [ch, keys] of [["x", st.x], ["y", st.y], ["scale", st.scale], ["rotation", st.rotation]] as const)
        if (keys.length) this.tracks[`props.${st.id}.${ch}`] = [...keys].sort((a, b) => a[0] - b[0]);
    }
    const layers = typeof this.setDef.layers === "function" ? this.setDef.layers() : this.setDef.layers;
    const usedChars = new Set(this.actors.map((a) => a.character as string));
    // Who is drawn on their own timing (a clock's hand on ones under characters on twos).
    const twosOf = new Map<string, boolean | number>();
    for (const c of this.block.cast) if (c.twos !== undefined) twosOf.set(c.id, c.twos);
    for (const v of this.block.vehicles ?? []) if (v.twos !== undefined) twosOf.set(v.id, v.twos);
    for (const f of this.setDef.fixtures ?? []) if (f.twos !== undefined) twosOf.set(f.id, f.twos);
    for (const a of this.actors) if (twosOf.has(a.id as string)) a.twos = twosOf.get(a.id as string);
    const doc = {
      format: "toon-scene",
      version: 1,
      width: this.kit.width ?? 1920,
      height: this.kit.height ?? 1080,
      fps: this.kit.fps ?? 30,
      duration: r3(this.t1 - this.t0),
      background: this.setDef.background ?? "#bfe6ff",
      characters: Object.fromEntries([...usedChars].map((c) => [c, c])),
      camera: this.cam,
      layers: layers.map((l) => ({ id: l.id, art: l.art, parallax: l.parallax ?? 1, z: -10 })),
      actors: this.actors,
      props: this.props,
      tracks: this.tracks,
      ...(this.setDef.lighting ? { lighting: this.sceneLighting() } : {}),
      ...this.sceneAnimation(),
      script: [...this.script].sort((a, b) => a.at - b.at),
    } as unknown as SceneDoc;
    if (this.pendingGestures.length) {
      this.resolveGestures(doc);
      (doc as { script: unknown[] }).script = [...this.script].sort((a, b) => a.at - b.at);
    }
    // What the checks must know of the staging: who is close on purpose and who sits, in scene time.
    const scene = (a: number) => a - this.t0;
    // (Brought close, they stay where the beat left them until one of them walks off.)
    const leave = (p: { a: string; b: string; t1: number }) => Math.min(...this.walks.filter((w) => (w.actor === p.a || w.actor === p.b) && w.t0 >= p.t1 - 1 && Math.abs(w.x1 - w.x0) > 1).map((w) => w.t0 + 0.4));
    STAGED.set(doc, {
      pairs: [...this.closeOK, ...this.handPairs.map((p) => ({ a: p.a, b: p.b, t0: p.t0 - 0.8, t1: p.t1 + 1.2 }))].map((p) => ({ ...p, t0: scene(p.t0), t1: scene(Math.max(p.t1, leave(p))) })),
      seated: this.rests.filter((r) => r.kind === "sit").map((r) => ({ actor: r.actor, t0: scene(r.t0), t1: scene(r.t1) })),
    });
    // Every sound the script plays is declared in the scene's audio (its src is its id: a file or
    // a logical id the pipeline resolves).
    const sounds = [...new Set(this.script.filter((a) => a.action === "sound").map((a) => a.audio as string))];
    if (sounds.length) (doc as { audio?: Record<string, string> }).audio = Object.fromEntries(sounds.map((s) => [s, s]));
    return doc;
  }
}

// ------------------------------------------------------------------ the episode

/**
 * Turns a staging (blocks of continuous action, beats timed to lines and words, cuts and texts)
 * into a toon-sequence with one scene per block. Pure: runs in the browser and in node.
 */
export function direct(staging: Staging, lines: Line[], kit: Kit): Directed {
  const time = new Timeline(lines);
  const issues: Issue[] = [];
  const scenes: Record<string, SceneDoc> = {};
  const starts: Record<string, number> = {};
  const blocks = [...staging.blocks].sort((a, b) => a.from - b.from);
  // The live action (not the inserts): the first live block starts the episode.
  const live = blocks.filter((b) => !b.insert);
  const ids = new Set<string>();
  for (const b of blocks) {
    if (ids.has(b.id)) issues.push({ severity: "error", where: `block ${b.id}`, message: "duplicate block id" });
    ids.add(b.id);
  }
  // Blocks are built in order; one photographed for an album is built first, when asked for.
  const building = new Set<string>();
  const build = (block: Block) => {
    if (scenes[block.id] || building.has(block.id)) return;
    building.add(block.id);
    const bs = new BlockScene(block, kit, time, issues, live[0] === block, photo, block.animation ?? staging.animation, staging.camera?.style === "conversation" ? "conversation" : "dynamic");
    scenes[block.id] = bs.build();
    starts[block.id] = bs.t0;
  };
  /** A moment of a block as a frozen frame's markup (its camera's picture). */
  const frames = new Map<string, ReturnType<typeof compileScene>>();
  const photo = (id: string, when: When, key: string): string | undefined => {
    const block = blocks.find((b) => b.id === id);
    if (!block) return undefined;
    build(block);
    if (!scenes[id]) return undefined;
    if (!frames.has(id)) frames.set(id, compileScene(scenes[id], { characters: kit.characters } as never));
    const sc = frames.get(id)!;
    const f = prefixFrame(evaluateScene(sc, Math.max(0, Math.min(sc.duration - 0.01, time.at(when) - starts[id]))), key);
    return (f.background ? `<rect width="${f.width}" height="${f.height}" fill="${f.background}"/>` : "") + (f.defs ? `<defs>${f.defs}</defs>` : "") + f.nodes.map(nodeToString).join("");
  };
  for (const block of blocks) build(block);
  // Coverage: the live blocks must follow each other.
  for (let i = 1; i < live.length; i++) if (live[i].from !== live[i - 1].to) issues.push({ severity: "warning", where: `block ${live[i].id}`, message: `starts at line ${live[i].from}, the previous block ends at ${live[i - 1].to}` });

  // Timeline: live blocks, with replay cuts spliced in.
  type Seg = { t0: number; t1: number; scene: string; from: number; mute?: boolean; transition?: string; speed?: number; overlay?: "vhs" };
  // Between live blocks: a straight cut, unless the block asks for a transition.
  // A block's shot starts at its first line (the cut on the beat); its lead before that line is in the
  // scene (the shot starts inside it), not on screen early.
  const cutAt = (b: Block) => (b.from <= 0 ? 0 : time.at({ line: b.from }));
  const segs: Seg[] = live.map((b, i) => ({ t0: i === 0 ? 0 : cutAt(b), t1: i + 1 < live.length ? cutAt(live[i + 1]) : time.end, scene: b.id, from: i === 0 ? 0 : cutAt(b) - starts[b.id], transition: i > 0 ? b.transition : undefined }));
  // A cut near a block's first line is on it, and one ending just before a block or the end runs to
  // it: no sliver of a shot either side.
  const snap = (t: number) => {
    for (const b of live) if (Math.abs(cutAt(b) - t) < 0.3) return cutAt(b);
    if (Math.abs(time.end - t) < 0.7) return time.end;
    return t;
  };
  // (A word a line does not have is reported; the moment falls on the line.)
  const at = (w: When, where: string) => time.at(w, (message) => issues.push({ severity: "warning", where, message }));
  for (const c of [...(staging.cuts ?? [])].sort((a, b) => a.line - b.line)) {
    const t0 = snap(at(c, `cut at line ${c.line}`));
    const t1 = snap(c.until ? at(c.until, `cut at line ${c.line}`) : time.at({ line: c.line, end: true }));
    // Back to the live action: a straight cut unless the cut says how (`transitionOut`).
    const back = c.transitionOut;
    if (c.rewind) {
      // The tape rewinds: what was shown from the target up to the cut plays backwards, fast.
      const gT = at(c.rewind as When, `cut at line ${c.line}`);
      if (gT >= t0) {
        issues.push({ severity: "error", where: `cut at line ${c.line}`, message: `rewind must go back to a moment before the cut (line ${c.rewind.line} is not before line ${c.line})` });
        continue;
      }
      const spd = (t0 - gT) / Math.max(0.1, t1 - t0);
      const rewound: Seg[] = [];
      let cursor = t0;
      for (const s of [...segs].sort((a, b) => b.t0 - a.t0)) {
        const a = Math.max(s.t0, gT), b = Math.min(s.t1, t0);
        if (b <= a) continue;
        const dur = (b - a) / spd;
        rewound.push({ t0: cursor, t1: cursor + dur, scene: s.scene, from: s.from + (b - s.t0), mute: true, speed: -spd, overlay: "vhs" });
        cursor += dur;
      }
      const out: Seg[] = [];
      for (const s of segs) {
        if (s.t1 <= t0 || s.t0 >= t1) out.push(s);
        else {
          if (s.t0 < t0) out.push({ ...s, t1: t0 });
          if (s.t1 > t1) out.push({ ...s, t0: t1, from: s.from + (t1 - s.t0), transition: back, mute: s.mute });
        }
      }
      if (rewound[0] && c.transition) rewound[0].transition = c.transition;
      segs.splice(0, segs.length, ...[...out, ...rewound].sort((a, b) => a.t0 - b.t0));
      continue;
    }
    if (c.insert) {
      // An insert block, in step with the lines it is timed on.
      const ins = blocks.find((b) => b.id === c.insert);
      if (!ins || !ins.insert) {
        issues.push({ severity: "error", where: `cut at line ${c.line}`, message: `"${c.insert}" is not an insert block (a block with insert: true)${closest(c.insert, blocks.filter((b) => b.insert).map((b) => b.id))}` });
        continue;
      }
      // In step with the lines (cut in at the insert's first line: its lead is skipped, on the beat).
      const cut: Seg = { t0, t1, scene: ins.id, from: Math.max(0, t0 - starts[ins.id]), transition: c.transition ?? "cut" };
      const out: Seg[] = [];
      for (const s of segs) {
        if (s.t1 <= t0 || s.t0 >= t1) out.push(s);
        else {
          if (s.t0 < t0) out.push({ ...s, t1: t0 });
          if (s.t1 > t1) out.push({ ...s, t0: t1, from: s.from + (t1 - s.t0), transition: back, mute: s.mute });
        }
      }
      segs.splice(0, segs.length, ...[...out, cut].sort((a, b) => a.t0 - b.t0));
      continue;
    }
    const replay = c.replay;
    if (!replay) {
      issues.push({ severity: "error", where: `cut at line ${c.line}`, message: "a cut needs `replay` or `rewind`" });
      continue;
    }
    const src = blocks.find((b) => b.id === replay.block);
    if (!src) {
      issues.push({ severity: "error", where: `cut at line ${c.line}`, message: `unknown block "${replay.block}"` });
      continue;
    }
    const from = at(replay, `cut at line ${c.line}`) - starts[src.id];
    const cut: Seg = { t0, t1, scene: src.id, from: Math.max(0, from), mute: true, transition: c.transition ?? "flash" };
    const out: Seg[] = [];
    for (const s of segs) {
      if (s.t1 <= t0 || s.t0 >= t1) out.push(s);
      else {
        if (s.t0 < t0) out.push({ ...s, t1: t0 });
        if (s.t1 > t1) out.push({ ...s, t0: t1, from: s.from + (t1 - s.t0), transition: back ?? "flash", mute: s.mute });
      }
    }
    out.push(cut);
    segs.splice(0, segs.length, ...out.sort((a, b) => a.t0 - b.t0));
  }
  // Shots must tile the timeline: close the gaps (between lines, before the first block).
  segs.sort((a, b) => a.t0 - b.t0);
  if (segs.length) segs[0].t0 = 0;
  for (let i = 1; i < segs.length; i++) if (segs[i].t0 > segs[i - 1].t1) segs[i - 1].t1 = segs[i].t0;
  if (segs.length) segs[segs.length - 1].t1 = Math.max(segs[segs.length - 1].t1, time.end);
  // No slivers: a shot under 0.4 s (not a rewind's) goes into the one before it (or after it).
  for (let i = 0; i < segs.length; i++) {
    const g = segs[i];
    if (g.t1 - g.t0 >= 0.4 || g.speed !== undefined || segs.length < 2) continue;
    if (i > 0 && segs[i - 1].speed === undefined) segs[i - 1].t1 = g.t1;
    else if (i + 1 < segs.length && segs[i + 1].speed === undefined) {
      const n = segs[i + 1];
      n.from = Math.max(0, n.from - (n.t0 - g.t0));
      n.t0 = g.t0;
      n.transition = g.transition;
    } else continue;
    segs.splice(i--, 1);
  }
  const shots = segs
    .filter((s) => s.t1 - s.t0 > 0.02)
    .map((s, i) => {
      // A crossfade overlaps the shots: the sequence starts this one `duration` early, over the end
      // of the one before. So that the timeline stays on the dialogue (everything after would come
      // `duration` early — the mouths before the voices), the shot begins that much earlier in its
      // scene and lasts that much longer: at the cut its scene time is what the cut asked for. A
      // scene with no room before the cut gets a shorter crossfade. (The first shot cannot fade in
      // from a shot before it.)
      const cross = s.transition === "crossfade" && i > 0 ? Math.min(CROSSFADE, s.from) : 0;
      const type = cross > 0 || s.transition !== "crossfade" ? s.transition : "cut";
      return {
        scene: s.scene,
        from: r3(s.from - cross),
        duration: r3(s.t1 - s.t0 + cross),
        ...(s.mute ? { muteSpeech: true } : {}),
        ...(s.speed !== undefined ? { speed: r3(s.speed) } : {}),
        ...(s.overlay ? { overlay: s.overlay } : {}),
        ...(type && type !== "cut" ? { transition: { type, duration: type === "flash" ? 0.3 : type === "crossfade" ? r3(cross) : 0.6, ...(type === "flash" ? { color: "#ffffff" } : {}) } } : {}),
      };
    });
  const sequence = {
    format: "toon-sequence",
    version: 1,
    width: kit.width ?? 1920,
    height: kit.height ?? 1080,
    fps: kit.fps ?? 30,
    scenes: Object.fromEntries(Object.keys(scenes).map((id) => [id, id])),
    shots,
  } as unknown as SequenceDoc;

  // On-screen texts: fixed at the top, while their line plays.
  const overlays: Overlay[] = [];
  for (const t of staging.texts ?? []) {
    const from = time.at({ line: t.line });
    const to = t.until ? at(t.until, `text "${t.text}"`) : Math.max(time.at({ line: t.line, end: true }), from + 1.6);
    overlays.push({ text: t.text, from: r3(from), to: r3(to), row: 0 });
  }
  overlays.sort((a, b) => a.from - b.from);
  const inCut = (t: number) => (staging.cuts ?? []).some((c) => time.at(c) <= t + 0.01 && (c.until ? time.at(c.until) : time.at({ line: c.line, end: true })) >= t);
  for (let i = 1; i < overlays.length; i++) {
    const prev = overlays[i - 1], cur = overlays[i];
    if (cur.from < prev.to) {
      cur.row = prev.row + 1;
      const max = inCut(cur.from) ? 2 : 1;
      if (cur.row + 1 > max)
        issues.push({ severity: "error", where: `text "${cur.text}" (line ${staging.texts!.find((t) => t.text === cur.text)?.line})`, message: `overlaps "${prev.text}": at most ${max === 1 ? "one text at a time (two only during a recap replay)" : "two texts at once"}` });
    }
  }
  // Music beds: full when nobody speaks, ducked under the dialogue (songs keep it up).
  const end = time.end;
  const music = (staging.music ?? []).flatMap((m) => {
    const start = m.from ? time.at(m.from, (msg) => issues.push({ severity: "warning", where: `music ${m.src}`, message: msg })) : 0, stop = m.until ? time.at(m.until, (msg) => issues.push({ severity: "warning", where: `music ${m.src}`, message: msg })) : end;
    if (stop <= start) {
      issues.push({ severity: "error", where: `music ${m.src}`, message: `ends (until, ${stop.toFixed(2)} s) before it starts (from, ${start.toFixed(2)} s): not played` });
      return [];
    }
    const vol = m.volume ?? 0.5, duck = m.duck ?? 0.15, fade = m.fade ?? 1;
    const speech = lines.filter((l) => l.text && !l.song && norm(l.speaker) !== "song" && norm(l.speaker) !== "sfx" && l.e > start && l.s < stop);
    // Spans of speech (lines closer than a second are one span: the music does not pump between them).
    const spans: [number, number][] = [];
    for (const l of speech) {
      const last = spans[spans.length - 1];
      if (last && l.s - last[1] < 1) last[1] = Math.max(last[1], l.e);
      else spans.push([l.s, l.e]);
    }
    // Level: ducked over each span (0.25 s down before, 0.45 s back up after), times the fades.
    const level = (t: number) => {
      let k = 0;
      for (const [a, b] of spans) k = Math.max(k, t < a - 0.25 || t > b + 0.7 ? 0 : t < a ? (t - (a - 0.25)) / 0.25 : t <= b + 0.25 ? 1 : 1 - (t - (b + 0.25)) / 0.45);
      const f = Math.min(1, Math.max(0, (t - start) / fade), Math.max(0, (stop - t) / fade));
      return f * (vol + (duck - vol) * k);
    };
    const sorted: [number, number][] = [];
    for (let t = start; t <= stop + 1e-6; t += 0.05) {
      const v = r3(level(t));
      // Keep only the keys where the curve bends.
      if (sorted.length >= 2) {
        const [[t0, v0], [t1, v1]] = sorted.slice(-2);
        if (Math.abs(v0 + ((v1 - v0) * (t - t0)) / (t1 - t0) - v) < 1e-3 && Math.abs(v1 - v0 - (v - v1) * ((t1 - t0) / (t - t1))) < 1e-3) {
          sorted[sorted.length - 1] = [r3(t), v];
          continue;
        }
      }
      sorted.push([r3(t), v]);
    }
    return [{ src: m.src, start: r3(start), end: r3(stop), volume: sorted }];
  });
  return { sequence, scenes, overlays, issues, music };
}

/** Episode time where a block's scene starts (the first block starts at 0). */
function blocks0(staging: Staging, time: Timeline, block: Block) {
  const first = staging.blocks.filter((b) => !b.insert).sort((a, b) => a.from - b.from)[0];
  return block === first ? 0 : time.blockStart(block);
}

/** direct() + document validation + continuity checks. */
/**
 * `strict`: the motion checks sample every frame instead of every tenth of a second (slower; run it
 * before a render).
 */
export interface CheckOptions { strict?: boolean }

export function check(staging: Staging, lines: Line[], kit: Kit, opts: CheckOptions = {}): Issue[] {
  let out: Directed;
  try {
    out = direct(staging, lines, kit);
  } catch (e) {
    return [{ severity: "error", where: "staging", message: (e as Error).message }];
  }
  const issues = [...out.issues];
  const assets = { characters: kit.characters };
  for (const [id, doc] of Object.entries(out.scenes)) {
    const v = validateScene(doc, assets as never);
    for (const i of v.issues) issues.push({ severity: i.severity === "warning" ? "warning" : "error", where: `scene ${id} ${i.path}`, message: i.message });
  }
  const sv = validateSequence(out.sequence);
  for (const i of sv.issues) issues.push({ severity: "error", where: `sequence ${i.path}`, message: i.message });
  // Shots that read as a blink, and white flashes too close together.
  {
    let t = 0, lastFlash = -Infinity;
    for (const sh of out.sequence.shots as { scene: string; duration?: number; speed?: number; transition?: { type: string; color?: string } }[]) {
      const d = sh.duration ?? 0;
      if (d < 0.4 && (sh.speed ?? 1) === 1) issues.push({ severity: "error", where: `sequence at ${t.toFixed(2)} s`, message: `a shot of "${sh.scene}" lasts ${d.toFixed(2)} s: it reads as a blink` });
      const white = sh.transition && (sh.transition.type === "flash" || ((sh.transition.color ?? "").toLowerCase() === "#ffffff"));
      if (white) {
        if (t - lastFlash < 2) issues.push({ severity: "error", where: `sequence at ${t.toFixed(2)} s`, message: `a white flash ${(t - lastFlash).toFixed(2)} s after another: the screen blinks` });
        lastFlash = t;
      }
      t += d;
    }
  }
  const time = new Timeline(lines);
  // The picture on the beat: every live shot's scene is laid out so that its time 0 falls on the
  // block's start (a transition that overlaps shots never pulls what follows early: the mouths
  // would move before the voices). Replays and rewinds are shown out of their time on purpose.
  for (const sh of layoutShots(out.sequence, (id) => out.scenes[id].duration)) {
    const block = staging.blocks.find((b) => b.id === sh.sceneId);
    const src = out.sequence.shots[sh.index] as { muteSpeech?: boolean; speed?: number };
    if (!block || src.muteSpeech || (src.speed ?? 1) !== 1) continue;
    const drift = sh.start - sh.from - blocks0(staging, time, block);
    if (Math.abs(drift) > 0.02) issues.push({ severity: "error", where: `sequence at ${sh.start.toFixed(2)} s`, message: `the shot of "${block.id}" runs ${Math.abs(drift).toFixed(2)} s ${drift < 0 ? "early" : "late"} against the dialogue (its scene's time 0 should fall on the block's start)` });
  }
  // Every speaking cast member is in the block where they speak.
  for (const l of lines) {
    const id = speakerId(kit, l.speaker);
    if (!id) continue;
    const block = staging.blocks.find((b) => !b.insert && l.i >= b.from && l.i < b.to);
    const replayed = staging.cuts?.some((c) => time.at(c) <= l.s && (c.until ? time.at(c.until) : time.at({ line: c.line, end: true })) >= l.e);
    if (block && !replayed && !block.cast.some((c) => c.id === id)) issues.push({ severity: "error", where: `line ${l.i}`, message: `${l.speaker} speaks but is not in block "${block.id}"` });
  }
  // Whoever speaks must be in the frame (camera rigs are evaluated, not guessed).
  const W = kit.width ?? 1920, H = kit.height ?? 1080;
  const compiled = new Map<string, ReturnType<typeof compileScene>>();
  for (const l of lines) {
    const id = speakerId(kit, l.speaker);
    const block = staging.blocks.find((b) => !b.insert && l.i >= b.from && l.i < b.to);
    if (!id || !block || !block.cast.some((c) => c.id === id) || !out.scenes[block.id]) continue;
    const replayed = staging.cuts?.some((c) => time.at(c) <= l.s && (c.until ? time.at(c.until) : time.at({ line: c.line, end: true })) >= l.e);
    if (replayed) continue;
    try {
      if (!compiled.has(block.id)) compiled.set(block.id, compileScene(out.scenes[block.id], assets as never));
      const sc = compiled.get(block.id)!;
      const t0 = blocks0(staging, time, block);
      const [x, y] = screenPoint(sc, id, Math.max(0, (l.s + l.e) / 2 - t0));
      if (x < W * 0.06 || x > W * 0.94 || y < H * 0.03 || y > H)
        issues.push({ severity: "error", where: `line ${l.i}`, message: `${l.speaker} speaks out of the frame or at its edge (head at x ${Math.round(x)}, y ${Math.round(y)}): change the camera so the speaker is in shot` });
    } catch {
      // validation already reports scenes that do not compile
    }
  }
  // What the pictures show: characters past the edge of the set, faces covered by something.
  for (const block of staging.blocks) {
    const doc = out.scenes[block.id];
    if (!doc) continue;
    try {
      if (!compiled.has(block.id)) compiled.set(block.id, compileScene(doc, assets as never));
      issues.push(...pictureIssues(compiled.get(block.id)!, block, kit, time, blocks0(staging, time, block)));
      issues.push(...motionIssues(compiled.get(block.id)!, block, kit, time, blocks0(staging, time, block), opts.strict ? 1 / (kit.fps ?? 30) : 0.1));
    } catch {
      // validation already reports scenes that do not compile
    }
  }
  return issues;
}

/**
 * Checks of the motion, sampled finely: someone appearing inside the frame (they must come in from
 * outside it, or through a door); walking backwards or looking back while walking; a speaker who does
 * not move for more than two seconds; a limb turning more than 120° from one frame to the next (a
 * spin); a held object jumping (changing hands, or going round); a hand over the face outside the
 * gestures made for it.
 */
function motionIssues(sc: ReturnType<typeof compileScene>, block: Block, kit: Kit, time: Timeline, t0: number, dt: number): Issue[] {
  const issues: Issue[] = [];
  const W = kit.width ?? 1920, H = kit.height ?? 1080;
  const cast = new Set(block.cast.map((c) => c.id));
  const lineAt = (t: number) => time.lines.filter((l) => l.s <= t0 + t).pop()?.i ?? block.from;
  const reported = new Set<string>();
  const report = (severity: "error" | "warning", key: string, t: number, message: string) => {
    if (reported.has(key)) return;
    reported.add(key);
    issues.push({ severity, where: `block ${block.id}`, message: `t ${(t0 + t).toFixed(2)} (line ${lineAt(t)}): ${message}` });
  };
  const opacity = (id: string, t: number) => {
    const tr = (sc.doc as { tracks?: Record<string, [number, number][]> }).tracks?.[`actors.${id}.opacity`];
    if (!tr?.length) return 1;
    let v = tr[0][1];
    for (const [k, val] of tr) if (k <= t) v = val;
    return v;
  };
  const onScreen = (id: string, t: number) => {
    const actor = sc.actors.find((a) => a.id === id)!;
    const m = multiplyMat(viewMatrix(sc, cameraAt(sc, t), actor.def.parallax ?? 1), actorPlacement(actor, t));
    const h = (actor.rig.anchors.head ? actor.rig.anchors.head.at[1] : -200);
    const pts = [apply(m, [0, 0]), apply(m, [0, h])];
    return pts.some(([x, y]) => x > -20 && x < W + 20 && y > -20 && y < H + 20);
  };
  const FACE_CLIPS = ["think", "facepalm", "cry", "drink", "phone", "smoke", "scared", "laugh"];
  const speaking = (id: string) => time.lines.filter((l) => l.s >= t0 && l.s < t0 + sc.duration && speakerId(kit, l.speaker) === id);
  for (const actor of sc.actors.filter((a) => cast.has(a.id))) {
    const height = kit.cast[actor.id]?.rig?.height ?? 300;
    const bones = actor.rig.bones.filter((b) => /^(arm|leg)[FB][12]$/.test(b.id));
    let prev: { t: number; ang: Map<number, [number, number, number]>; x: number; op: number; props: Map<string, [number, number]>; det: number } | undefined;
    const held = sc.props.filter((p) => p.grabs.some((g) => g.actor === actor.id));
    // An actor on twos changes every n frames: compare its drawings (a step of whole drawings), or
    // every held frame would read as a stop and every change as twice the speed.
    const drawing = actor.twos > 1 ? actor.twos / sc.fps : 0;
    const step = drawing ? Math.ceil(dt / drawing - 1e-6) * drawing : dt;
    for (let t = 0; t < sc.duration; t += step) {
      const op = opacity(actor.id, t);
      const pose = actorPose(sc, actor, t);
      const pl = actorPlacement(actor, t);
      // Each limb's direction: in 3D on a 2.5D rig (a limb swinging through pointing at the camera
      // turns fast on screen, not in the body), else on screen.
      const r3 = actor.rig.rig3d, f3 = pose.frame3d;
      const dir = new Map<number, [number, number, number]>(bones.map((b) => {
        const i = r3?.byIndex.get(b.index);
        if (r3 && f3 && i !== undefined) {
          const B = r3.bones[i], R = f3.rot[i], v = [B.to[0] - B.from[0], B.to[1] - B.from[1], B.to[2] - B.from[2]];
          return [b.index, [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]]];
        }
        return [b.index, [pose.world[b.index][0], pose.world[b.index][1], 0]];
      }));
      const ang = new Map<number, [number, number, number]>([...dir].map(([k, v]) => {
        const l = Math.hypot(...v) || 1;
        return [k, [v[0] / l, v[1] / l, v[2] / l]];
      }));
      const det = pl[0] * pl[3] - pl[1] * pl[2];
      // Held props relative to the holding hand (a fast gesture moves both; a jump moves the prop alone).
      const handAt = (g: { anchor: string }) => (actor.rig.anchors[g.anchor] ? anchorPosition(sc, actor.id, g.anchor, t, pose) : [pl[4], pl[5]]);
      const props = new Map(held.flatMap((p) => {
        const g = p.grabs.find((g) => g.actor === actor.id && g.start <= t && g.end > t);
        if (!g) return [];
        const pp = propPlacementAt(sc, p, t), h = handAt(g.fit ? { anchor: actor.rig.anchors.hand ? "hand" : g.anchor } : g);
        return [[p.id, [pp[0] - h[0], pp[1] - h[1]] as [number, number]]];
      }));
      if (prev) {
        // Appearing inside the frame.
        if (prev.op <= 0.01 && op > 0.01 && onScreen(actor.id, t))
          report("error", `appear:${actor.id}:${Math.round(t)}`, t, `${actor.id} appears inside the frame: come in from outside the camera's view (enter from a side beyond it, or through a door: a mark with \`door\`)`);
        if (op > 0.01) {
          // Walking backwards (moving one way while facing the other) — not one carried: lifted onto
          // someone, held by them or set down, it does not walk.
          const vx = (pl[4] - prev.x) / (t - prev.t);
          const faceLeft = pl[0] * pl[3] - pl[1] * pl[2] < 0 || pl[0] < 0;
          const mk = (actor.mounts ?? []).filter((k) => k.t <= t).pop();
          const carried = !!mk && (mk.on !== null || t <= mk.t + mk.blend + dt);
          if (Math.abs(vx) > 60 && (vx > 0) === faceLeft && !carried) report("error", `back:${actor.id}:${Math.round(t)}`, t, `${actor.id} walks backwards (moving ${vx > 0 ? "right" : "left"} while facing ${faceLeft ? "left" : "right"})`);
          const head = pose.state.controls.head as unknown;
          if (Math.abs(vx) > 60 && typeof head === "string") report("warning", `look:${actor.id}:${Math.round(t)}`, t, `${actor.id} walks with the head turned (${head}): one looks where one goes`);
          // A limb going round.
          for (const [b, a] of prev.det * det < 0 ? [] : ang) {
            const q = prev.ang.get(b);
            if (!q) continue;
            const d = (Math.acos(Math.max(-1, Math.min(1, a[0] * q[0] + a[1] * q[1] + a[2] * q[2]))) * 180) / Math.PI;
            // Sampled every frame, a turn faster than ~2500°/s is a limb going round (a fast run swings
            // the arms at half that); sampled coarsely only a near half turn can be told.
            if (dt <= 1 / 20 ? d / dt > 2500 : d > 165) report("error", `spin:${actor.id}`, t, `${actor.id}'s ${actor.rig.bones[b].id} turns ${Math.round(d)}° in one step: a limb goes round (take the short way)`);
          }
          // A held object jumping.
          for (const [id, p] of props) {
            const q = prev.props.get(id);
            if (q && Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.35 * height * Math.hypot(pl[0], pl[1]))
              report("error", `jump:${actor.id}:${id}`, t, `"${id}" jumps in ${actor.id}'s hands (changing hands or going round): an object changes hands only by a beat`);
          }
          // A hand over the face outside the gestures for it.
          const face = actor.rig.anchors.face ?? actor.rig.anchors.head;
          if (face && !actor.clips.some((c) => FACE_CLIPS.includes(c.clip) && c.start <= t && c.end > t) && !props.size) {
            const fp = apply(multiplyMat(pose.world[face.bone], actor.rig.bones[face.bone].setupWorldInv), face.at);
            for (const hn of ["handF", "handB"]) {
              const hb = actor.rig.boneIndex.get(hn);
              if (hb === undefined) continue;
              const hp = [pose.world[hb][4], pose.world[hb][5]];
              if (Math.hypot(hp[0] - fp[0], hp[1] - fp[1]) < height * 0.05)
                report("warning", `face:${actor.id}:${Math.round(t)}`, t, `${actor.id}'s hand is over the face outside a face gesture`);
            }
          }
        }
      }
      prev = { t, ang, x: pl[4], op, props, det };
    }
    // A speaker who stays still.
    for (const l of speaking(actor.id)) {
      if (l.e - l.s < 2) continue;
      const a = l.s - t0, z = Math.min(sc.duration, l.e - t0);
      const pts = (t: number) => {
        const pose = actorPose(sc, actor, t);
        return ["handF", "handB", "head"].map((n) => actor.rig.boneIndex.get(n)).filter((i): i is number => i !== undefined).map((i) => [pose.world[i][4], pose.world[i][5]]);
      };
      const ref = pts(a);
      let most = 0;
      for (let t = a; t < z; t += 0.2) pts(t).forEach((p, i) => (most = Math.max(most, Math.hypot(p[0] - ref[i][0], p[1] - ref[i][1]))));
      if (most < 4) report("warning", `still:${actor.id}:${l.i}`, a, `${actor.id} speaks line ${l.i} for ${(l.e - l.s).toFixed(1)} s without moving (no hand, head or body motion)`);
    }
  }
  return issues;
}

/** Channel values blended (each angle the short way from `a` towards `b`). */
function blendValues(a: Rig3dValues, b: Rig3dValues, u: number): Rig3dValues {
  const out: Rig3dValues = {};
  for (const bone of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const v: Record<string, number> = {};
    for (const k of ["rotation", "turn", "spread"] as const) {
      const x = a[bone]?.[k] ?? 0, y0 = b[bone]?.[k] ?? 0, y = y0 + 360 * Math.round((x - y0) / 360);
      v[k] = x + (y - x) * u;
    }
    out[bone] = v;
  }
  return out;
}

/** A prop's place at a moment (scene px). */
function propPlacementAt(sc: ReturnType<typeof compileScene>, p: (ReturnType<typeof compileScene>)["props"][number], t: number): [number, number] {
  const pl = propPlacement(sc, p, t);
  return [pl.x, pl.y];
}

/** A 2D affine matrix [a, b, c, d, e, f] (SVG's: x' = a·x + c·y + e, y' = b·x + d·y + f). */
type Affine = [number, number, number, number, number, number];
const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];
const mulAffine = (m: Affine, n: Affine): Affine => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const onAffine = (m: Affine, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** An SVG `transform` attribute as one matrix (translate, scale, rotate(a[, cx, cy]), matrix, skewX, skewY; applied left to right). */
export function parseTransform(src: string | undefined): Affine {
  let m: Affine = IDENTITY;
  for (const f of (src ?? "").matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const v = (f[2].match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    const rad = ((v[0] ?? 0) * Math.PI) / 180;
    let n: Affine;
    switch (f[1]) {
      case "matrix":
        n = v.length >= 6 ? [v[0], v[1], v[2], v[3], v[4], v[5]] : IDENTITY;
        break;
      case "translate":
        n = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
        break;
      case "scale":
        n = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
        break;
      case "rotate": {
        const [c, s] = [Math.cos(rad), Math.sin(rad)], [cx, cy] = [v[1] ?? 0, v[2] ?? 0];
        // About (cx, cy): translate(cx, cy) rotate(a) translate(−cx, −cy).
        n = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
        break;
      }
      case "skewX":
        n = [1, 0, Math.tan(rad), 1, 0, 0];
        break;
      default:
        n = [1, Math.tan(rad), 0, 1, 0, 0];
    }
    m = mulAffine(m, n);
  }
  return m;
}

/**
 * Rough boxes of the shapes of an SVG drawing (absolute paths, polygons, rects, circles, ellipses)
 * in its own coordinates, after the `transform`s of the groups they are in and their own (a gate
 * drawn moved by a `<g transform>` is measured where it is drawn).
 */
export function markupBoxes(svg: string): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const box = (m: Affine, pts: [number, number][]) => {
    if (!pts.length) return;
    const ps = pts.map(([x, y]) => onAffine(m, x, y));
    const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
    out.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
  };
  const corners = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const pairs = (src: string): [number, number][] => {
    const nums = (src.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    return pts;
  };
  // Every open tag pushes its transform (a group's, or a shape's for its own children), every close
  // tag pops it; a self-closing tag's transform applies to itself only.
  const stack: Affine[] = [IDENTITY];
  for (const tag of svg.matchAll(/<(\/?)([a-zA-Z][\w:-]*)\b([^>]*?)(\/?)>/g)) {
    const [, closing, name, attrs, self] = tag;
    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const m = mulAffine(stack[stack.length - 1], parseTransform(/\btransform=["']([^"']*)["']/.exec(attrs)?.[1]));
    if (!self) stack.push(m);
    const a = (k: string) => Number(new RegExp(`\\b${k}=["'](-?[\\d.]+(?:e-?\\d+)?)["']`).exec(attrs)?.[1] ?? NaN);
    const d = /\bd=["']([^"']+)["']/.exec(attrs)?.[1];
    // Relative paths: their numbers are offsets.
    if (d !== undefined && !/[a-df-z]/.test(d)) box(m, pairs(d));
    if (name === "polygon" || name === "polyline") box(m, pairs(/\bpoints=["']([^"']+)["']/.exec(attrs)?.[1] ?? ""));
    else if (name === "rect") {
      const [x, y, w, h] = [a("x") || 0, a("y") || 0, a("width"), a("height")];
      if (Number.isFinite(w) && Number.isFinite(h)) box(m, corners(x, y, x + w, y + h));
    } else if (name === "circle" || name === "ellipse") {
      const [cx, cy] = [a("cx") || 0, a("cy") || 0];
      const rx = Number.isFinite(a("r")) ? a("r") : a("rx"), ry = Number.isFinite(a("r")) ? a("r") : a("ry");
      if (Number.isFinite(rx) && Number.isFinite(ry)) box(m, corners(cx - rx, cy - ry, cx + rx, cy + ry));
    }
  }
  return out;
}

/**
 * Checks of the staged picture, sampled every quarter second: a cast member whose posed body goes
 * past the edge of the set (its `bounds`), and a face covered by something in front of it (a prop,
 * a fixture, furniture or a vehicle drawn over it).
 */
function pictureIssues(sc: ReturnType<typeof compileScene>, block: Block, kit: Kit, time: Timeline, t0: number): Issue[] {
  const issues: Issue[] = [];
  const set = kit.sets[block.set];
  const cast = new Set(block.cast.map((c) => c.id));
  const lineAt = (t: number) => time.lines.filter((l) => l.s <= t0 + t).pop()?.i ?? block.from;
  const reported = new Set<string>();
  const report = (key: string, t: number, message: string) => {
    if (reported.has(key)) return;
    reported.add(key);
    issues.push({ severity: "error", where: `block ${block.id}`, message: `around line ${lineAt(t)}: ${message}` });
  };
  // Boxes of the scenery in front, posed (scene space): the rig rendered at that moment — bones moved
  // by its clips, the variant shown — and each drawn node measured through its transforms.
  const nodeBoxes = new Map<string, Map<string, [number, number, number, number] | undefined>>();
  const measure = (markup: string, m: Affine) => {
    const byMat = nodeBoxes.get(markup) ?? nodeBoxes.set(markup, new Map()).get(markup)!;
    const key = m.map((v) => v.toFixed(2)).join(",");
    if (!byMat.has(key)) byMat.set(key, svgBounds(markup, m));
    return byMat.get(key);
  };
  const posed = new Map<string, [number, number, number, number][]>();
  let posedAt = -1;
  const boxesAt = (other: (typeof sc.actors)[number], t: number) => {
    // (One rendering per rig and moment, shared by every face tested against it.)
    if (posedAt !== t) {
      posed.clear();
      posedAt = t;
    }
    if (posed.has(other.id)) return posed.get(other.id)!;
    const out: [number, number, number, number][] = [];
    const walk = (nodes: RenderNode[], m: Affine) => {
      for (const n of nodes) {
        if (n.opacity !== undefined && n.opacity <= 0.01) continue;
        if (n.kind === "group") walk(n.children, n.transform ? (multiplyMat(m, n.transform) as Affine) : m);
        else if (n.kind === "markup") {
          const b = measure(n.markup, n.transform ? (multiplyMat(m, n.transform) as Affine) : m);
          if (b) out.push(b);
        } else if (n.attrs.fill !== "none" || n.attrs.stroke) {
          const b = measure(`<path d="${n.d}" fill="#000"/>`, m);
          if (b) out.push(b);
        }
      }
    };
    walk(renderCharacter(other.rig, actorPose(sc, other, t)), actorPlacement(other, t) as Affine);
    posed.set(other.id, out);
    return out;
  };
  // Blankets (a bed's `meta.cover`) are meant to lie over whoever sleeps there, up to the chin.
  const covers = new Set(
    Object.values(kit.furniture ?? {})
      .map((f) => (kit.characters[f.character]?.meta as { cover?: { character?: string } } | undefined)?.cover?.character)
      .filter(Boolean) as string[],
  );
  const opacityAt = (id: string, t: number) => {
    const tr = (sc.doc as { tracks?: Record<string, [number, number][]> }).tracks?.[`actors.${id}.opacity`];
    if (!tr?.length) return 1;
    let v = tr[0][1];
    for (const [k, val] of tr) if (k <= t) v = val;
    return v;
  };
  // Covered faces count only when it matters: standing still behind something for more than half a
  // second, or speaking while covered. Walking past behind a tree, a car or a post is fine.
  const coveredFor = new Map<string, number>();
  const speaking = (id: string, t: number) => time.lines.some((l) => l.s <= t0 + t && l.e >= t0 + t && speakerId(kit, l.speaker) === id);
  const moving = (actor: (typeof sc.actors)[number], t: number) => Math.abs(actorPlacement(actor, t + 0.4)[4] - actorPlacement(actor, t - 0.4)[4]) > 6;
  // Hiding on purpose ("hide" beats, until `until` or the end of the block): a covered face is the point.
  const hides = (block.beats ?? []).filter((b) => b.do === "hide").flatMap((b) => {
    const who = (Array.isArray(b.who) ? b.who : [b.who]) as string[];
    const a = time.at(b) - t0, z = b.until ? time.at(b.until as When) - t0 : Infinity;
    return who.map((w) => ({ actor: w, t0: a, t1: z }));
  });
  const hidingAt = (id: string, t: number) => hides.some((h) => h.actor === id && h.t0 <= t && h.t1 > t);
  for (let t = 0.25; t < sc.duration; t += 0.25) {
    for (const actor of sc.actors) {
      if (!cast.has(actor.id) || opacityAt(actor.id, t) <= 0.01) continue;
      // Past the edge of the set: the posed bones (the art reaches a little further).
      if (set?.bounds) {
        const pose = actorPose(sc, actor, t);
        const m = actorPlacement(actor, t);
        const xs = actor.rig.bones.flatMap((b) => [apply(m, apply(pose.world[b.index], [0, 0]))[0], apply(m, apply(pose.world[b.index], [b.length, 0]))[0]]);
        const [x0, , x1] = set.bounds;
        // (Coming in from beyond the edge or going out past it is fine: only someone standing across it.)
        // (Wholly beyond it after an `exit`, or before coming in, is gone: out of every shot of the set.)
        const across = Math.max(...xs) > x0 && Math.min(...xs) < x1;
        const exited = (block.beats ?? []).some((b) => b.do === "exit" && (b.who === actor.id || (Array.isArray(b.who) && b.who.includes(actor.id))) && time.at(b) - t0 <= t);
        if ((Math.min(...xs) < x0 || Math.max(...xs) > x1) && (across || !exited) && !moving(actor, t))
          report(`edge:${actor.id}`, t, `${actor.id} goes past the edge of set "${block.set}" (x ${Math.round(Math.min(...xs))}…${Math.round(Math.max(...xs))}, the set spans ${x0}…${x1}): keep the action inside`);
      }
      // A face covered by something drawn in front of it.
      const anchor = actor.rig.anchors.face ? "face" : actor.rig.anchors.head ? "head" : undefined;
      if (!anchor || hidingAt(actor.id, t)) continue;
      const [fx, fy] = anchorPosition(sc, actor.id, anchor, t);
      const z = actor.def.z ?? 0;
      for (const other of sc.actors) {
        let covered = false;
        if (other === actor || cast.has(other.id) || covers.has(other.def.character) || (other.def.z ?? 0) <= z || opacityAt(other.id, t) <= 0.01) continue;
        for (const [bx0, by0, bx1, by1] of boxesAt(other, t)) {
          if (fx > bx0 && fx < bx1 && fy > by0 && fy < by1) {
            const key = `${actor.id}:${other.id}`;
            const run = (coveredFor.get(key) ?? 0) + 0.25;
            coveredFor.set(key, run);
            const talking = speaking(actor.id, t);
            if (talking || (run > 0.5 && !moving(actor, t)))
              report(`cover:${key}`, t, `${other.id} is drawn over ${actor.id}'s face${talking ? " while they speak" : ""}: move it (or what is on it) away from the face`);
            covered = true;
            break;
          }
        }
        if (!covered) coveredFor.delete(`${actor.id}:${other.id}`);
      }
      // Two characters standing nose to nose: their faces closer than what their heads reach towards
      // each other (`rig.extent`, measured from the drawing, at their posed scale) for more than half
      // a second while still — they need a step between them. Not when a beat brings them close on
      // purpose (a hug, a high five, hand in hand, a hand-over, a piggyback, a punch: its window) nor
      // sitting side by side.
      const staged = STAGED.get(sc.doc);
      for (const other of sc.actors) {
        if (other.id <= actor.id || !cast.has(other.id) || opacityAt(other.id, t) <= 0.01 || hidingAt(other.id, t)) continue;
        const oa = other.rig.anchors.face ? "face" : other.rig.anchors.head ? "head" : undefined;
        const ma = kit.cast[actor.id], mo = kit.cast[other.id];
        if (!oa || !ma?.rig || !mo?.rig) continue;
        const key = `close:${actor.id}:${other.id}`;
        const meant = staged?.pairs.some((p) => ((p.a === actor.id && p.b === other.id) || (p.a === other.id && p.b === actor.id)) && p.t0 <= t && p.t1 > t);
        const sitting = (id: string) => !!staged?.seated.some((r) => r.actor === id && r.t0 <= t && r.t1 > t);
        if (meant || (sitting(actor.id) && sitting(other.id))) {
          coveredFor.delete(key);
          continue;
        }
        const [ox, oy] = anchorPosition(sc, other.id, oa, t);
        // Each one's reach towards the other: the front of the head when facing them, else the back.
        const pa = actorPlacement(actor, t), po = actorPlacement(other, t);
        const reachTo = (m: number[], e: { front: number; back: number }, towards: number) => ((m[0] >= 0) === towards >= 0 ? e.front : e.back) * Math.hypot(m[0], m[1]);
        const need = 0.9 * (reachTo(pa, ma.rig.extent, ox - fx) + reachTo(po, mo.rig.extent, fx - ox));
        if (Math.abs(fx - ox) < need && Math.abs(fy - oy) < need && !moving(actor, t) && !moving(other, t)) {
          const run = (coveredFor.get(key) ?? 0) + 0.25;
          coveredFor.set(key, run);
          if (run > 0.5) report(key, t, `${actor.id} and ${other.id} stand too close (faces ${Math.round(Math.abs(fx - ox))} px apart, at least ${Math.round(need)}): keep a step between them — stop at a mark further away`);
        } else coveredFor.delete(key);
      }
    }
  }
  return issues;
}
