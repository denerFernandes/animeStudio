import type { SceneDoc } from "@anime-studio/core";
import type { MissingRef } from "@anime-studio/editor/scene-assets";
import { basename } from "../../host/path";
import { FOLDERS, isExternalRef, refFrom, resolveRef } from "../../project/paths";
import { slugify, uniqueId } from "../../project/project";
import type { Manifest, Mark, SetDoc } from "../../project/schema";
import { applySet } from "../../project/sets";

/**
 * The scenes workspace's pure logic: building a new scene (from a set, with cast members placed
 * on the ground), adding cast members as actors with the right relative paths, registering audio,
 * pointing a missing reference at a project file, and what a scene card shows. Paths: the
 * manifest's are project-relative, a scene's references are relative to the scene file.
 */

/** A cast member to put in a scene: its id and file, and its rig's height when known (sizes it). */
export interface CastSpec {
  id: string;
  file: string;
  /** The character's height in its own units (from `rigBounds`), to scale it to the scene. */
  height?: number;
}

/** Where actors stand: the scene's ground line, else 83 % down the frame (like a new set). */
export const groundOf = (doc: Pick<SceneDoc, "height" | "world">): number => doc.world?.ground ?? Math.round(doc.height * 0.83);

/**
 * A scale that makes a character about half the frame's height (characters shorter than 300
 * units count as 300, so small critters stay small), rounded to 0.05, within 0.2–4.
 */
export function scaleFor(sceneHeight: number, characterHeight?: number): number {
  if (!characterHeight || !(characterHeight > 0)) return 1;
  const s = (0.52 * sceneHeight) / Math.max(characterHeight, 300);
  return Math.min(4, Math.max(0.2, Math.round(s * 20) / 20));
}

/**
 * Free spots on the ground for `count` new actors: the set's marks first (left to right), then
 * evenly spread places, each at least 8 % of the width from where someone already stands.
 */
export function spotsFor(width: number, count: number, taken: number[], marks: Pick<Mark, "x">[] = []): number[] {
  const out: number[] = [];
  const busy = [...taken];
  const free = (x: number) => busy.every((b) => Math.abs(b - x) >= width * 0.08);
  // Free marks, spread over the set when there are more than needed (two actors: the outer marks).
  const open = [...marks].map((m) => m.x).sort((a, b) => a - b).filter(free);
  const picked = count >= open.length ? open : count === 1 ? [open[Math.floor((open.length - 1) / 2)]] : Array.from({ length: count }, (_, i) => open[Math.round((i * (open.length - 1)) / (count - 1))]);
  const candidates = [...picked, ...[0.25, 0.75, 0.5, 0.12, 0.88, 0.38, 0.62].map((f) => Math.round(width * f))];
  for (const x of candidates) {
    if (out.length >= count) break;
    if (!free(x)) continue;
    out.push(x);
    busy.push(x);
  }
  // A crowd: whatever is left goes in between, evenly.
  for (let i = 0; out.length < count; i++) out.push(Math.round((width * ((i % 9) + 1)) / 10));
  return out.sort((a, b) => a - b);
}

/** An actor id from a cast id, unique in the scene (`pip`, `pip-2`…). */
export function uniqueActorId(doc: SceneDoc, base: string): string {
  return uniqueId(base, (doc.actors ?? []).map((a) => a.id));
}

/**
 * Adds cast members as actors: each one's character enters `characters` (keyed by its cast id,
 * the path relative to the scene file) and an actor stands on the ground at a free spot, facing
 * the middle of the frame, sized to the scene. Returns the document and the new actors' ids.
 */
export function addCastActors(doc: SceneDoc, sceneFile: string, cast: CastSpec[], o: { marks?: Pick<Mark, "x">[] } = {}): { doc: SceneDoc; ids: string[] } {
  if (!cast.length) return { doc, ids: [] };
  const characters = { ...doc.characters };
  const actors = [...(doc.actors ?? [])];
  const spots = spotsFor(doc.width, cast.length, actors.map((a) => a.x ?? 0), o.marks);
  const ids: string[] = [];
  const y = groundOf(doc);
  cast.forEach((c, i) => {
    characters[c.id] ??= refFrom(sceneFile, c.file);
    const id = uniqueId(c.id, actors.map((a) => a.id));
    const x = spots[i];
    const actor: NonNullable<SceneDoc["actors"]>[number] = { id, character: c.id, x, y };
    const scale = scaleFor(doc.height, c.height);
    if (scale !== 1) actor.scale = scale;
    if (x > doc.width / 2) actor.flip = true;
    actors.push(actor);
    ids.push(id);
  });
  return { doc: { ...doc, characters, actors }, ids };
}

export interface NewSceneOptions {
  duration?: number;
  /** A set to start from (applied as "Apply set" does) and its marks to place the cast on. */
  set?: SetDoc;
  cast?: CastSpec[];
  background?: string;
}

/**
 * A new scene the project's size and frame rate (five seconds by default), optionally on a set and
 * with cast members placed on its ground. The script starts empty.
 */
export function newSceneDoc(m: Pick<Manifest, "width" | "height" | "fps">, sceneFile: string, o: NewSceneOptions = {}): SceneDoc {
  let doc: SceneDoc = { format: "toon-scene", version: 1, width: m.width, height: m.height, fps: m.fps, duration: o.duration ?? 5, background: o.background ?? "#BDE6F5", characters: {}, actors: [], script: [] };
  if (o.set) doc = applySet(doc, o.set);
  if (doc.world?.ground === undefined) doc = { ...doc, world: { ...doc.world, ground: o.set?.world?.ground ?? Math.round(m.height * 0.83) } };
  return addCastActors(doc, sceneFile, o.cast ?? [], { marks: o.set?.marks }).doc;
}

/** An audio id from a file name (`Line 1.wav` → `line-1`), unique among the scene's audio and lip sync ids. */
export function audioIdFor(fileName: string, doc: SceneDoc): string {
  const base = slugify(basename(fileName).replace(/\.cues\.json$/i, "").replace(/\.[a-z0-9]+$/i, "")) || "audio";
  return uniqueId(base, [...Object.keys(doc.audio ?? {}), ...Object.keys(doc.lipsync ?? {})]);
}

/**
 * Registers a project audio file (and its lip sync cues) in a scene under `id`: `audio[id]` and
 * `lipsync[id]` as paths relative to the scene file.
 */
export function registerAudio(doc: SceneDoc, sceneFile: string, id: string, audioFile: string, cuesFile?: string): SceneDoc {
  const out: SceneDoc = { ...doc, audio: { ...doc.audio, [id]: refFrom(sceneFile, audioFile) } };
  if (cuesFile) out.lipsync = { ...doc.lipsync, [id]: refFrom(sceneFile, cuesFile) };
  return out;
}

/** The project file an imported file goes to: `audio/<safe name>`, numbered when taken. */
export function audioTarget(fileName: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  const name = basename(fileName).replace(/[^\w.\- ]+/g, "_").trim() || "audio";
  const cues = /\.cues\.json$/i.test(name);
  const ext = cues ? ".cues.json" : (/\.[a-z0-9]+$/i.exec(name)?.[0] ?? "");
  const stem = name.slice(0, name.length - ext.length);
  let file = `${FOLDERS.audio}/${name}`;
  for (let i = 2; set.has(file); i++) file = `${FOLDERS.audio}/${stem}-${i}${ext}`;
  return file;
}

/** Points a reference of the scene (a character, lip sync or audio id) at a project file. */
export function retargetRef(doc: SceneDoc, ref: Pick<MissingRef, "kind" | "id">, sceneFile: string, projectFile: string): SceneDoc {
  const key = ref.kind === "character" ? "characters" : ref.kind;
  return { ...doc, [key]: { ...doc[key], [ref.id]: refFrom(sceneFile, projectFile) } } as SceneDoc;
}

/** A reference of a scene resolved against the project (`null`: a URL or an absolute path, read as is). */
export function projectFileOf(sceneFile: string, ref: string): string | null {
  return isExternalRef(ref) ? null : resolveRef(sceneFile, ref);
}

/** What a scene card shows: its length and who is in it (cast names by the scene's character paths, `×2` for a character played twice). */
export function sceneSummary(doc: SceneDoc, sceneFile: string, cast: Pick<Manifest["cast"][number], "id" | "name" | "file">[]): { duration: number; actors: number; cast: string[] } {
  const byFile = new Map(cast.map((c) => [c.file, c.name]));
  const counts = new Map<string, number>();
  for (const a of doc.actors ?? []) {
    const ref = doc.characters?.[a.character];
    const file = ref ? projectFileOf(sceneFile, ref) : null;
    const name = (file && byFile.get(file)) ?? a.character;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return { duration: doc.duration, actors: (doc.actors ?? []).length, cast: [...counts].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)) };
}
