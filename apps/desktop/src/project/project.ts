import type { SceneDoc, SequenceDoc } from "@anime-studio/core";
import { type Collection, type DocKind, KIND_OF, LAYOUT, defaultFile, isExternalRef, refFrom, resolveRef } from "./paths";
import { ID_PATTERN, type Manifest, PROJECT_FORMAT } from "./schema";

/**
 * Pure operations on a project manifest (no I/O): add, remove, rename (with the reference
 * rewriting across scenes and sequences it implies), duplicate and reorder items. Each returns a
 * new manifest and, where files must change, a plan the I/O layer (`io.ts` / the store) carries out.
 */

/** An item of any collection. */
export type Item = Manifest[Collection][number];

export interface NewProjectOptions {
  name: string;
  width?: number;
  height?: number;
  fps?: number;
}

/** A new, empty manifest (1920×1080 at 30 fps unless given). */
export function newManifest(o: NewProjectOptions): Manifest {
  return { format: PROJECT_FORMAT, version: 1, name: o.name.trim() || "Untitled", width: o.width ?? 1920, height: o.height ?? 1080, fps: o.fps ?? 30, cast: [], sets: [], scenes: [], sequences: [] };
}

/** An id from a name: "Pip the Frog" → "pip-the-frog". */
export function slugify(name: string): string {
  const s = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || "item";
}

/** `base`, or `base-2`, `base-3`… — the first not in `taken`. */
export function uniqueId(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  const b = slugify(base);
  if (!set.has(b)) return b;
  for (let i = 2; ; i++) if (!set.has(`${b}-${i}`)) return `${b}-${i}`;
}

export const ids = (m: Manifest, c: Collection): string[] => m[c].map((e) => e.id);
export const findItem = (m: Manifest, c: Collection, id: string): Item | undefined => (m[c] as Item[]).find((e) => e.id === id);

/** The collection and item that own a project-relative file. */
export function itemOfFile(m: Manifest, file: string): { collection: Collection; item: Item } | null {
  for (const c of ["cast", "sets", "scenes", "sequences"] as Collection[]) {
    const item = (m[c] as Item[]).find((e) => e.file === file);
    if (item) return { collection: c, item };
  }
  return null;
}

function checkId(m: Manifest, c: Collection, id: string): void {
  if (!ID_PATTERN.test(id)) throw new Error(`"${id}" is not a valid id: use lowercase letters, digits and dashes, starting with a letter or a digit.`);
  if (ids(m, c).includes(id)) throw new Error(`There is already an item "${id}" in ${c}.`);
}

function withCollection(m: Manifest, c: Collection, list: Item[]): Manifest {
  return { ...m, [c]: list } as Manifest;
}

/** A new item: its id and name, an optional file (default: the kind's folder) and any other field. */
export type NewItem = { id: string; name: string; file?: string } & Record<string, unknown>;

/** Adds an item (its `file` defaults to the kind's folder); throws on a bad or taken id or file. */
export function addItem(m: Manifest, c: Collection, item: NewItem): Manifest {
  checkId(m, c, item.id);
  const file = item.file ?? defaultFile(KIND_OF[c], item.id);
  if (itemOfFile(m, file)) throw new Error(`The file ${file} already belongs to another item.`);
  return withCollection(m, c, [...(m[c] as Item[]), { ...item, file } as Item]);
}

/** Updates an item's fields other than its id and file (use {@link planRename} for those). */
export function updateItem(m: Manifest, c: Collection, id: string, patch: Partial<Item>): Manifest {
  if (!findItem(m, c, id)) throw new Error(`No item "${id}" in ${c}.`);
  const { id: _id, file: _file, ...rest } = patch as Item;
  return withCollection(
    m,
    c,
    (m[c] as Item[]).map((e) => (e.id === id ? ({ ...e, ...rest } as Item) : e)),
  );
}

/**
 * Removes an item. Scenes that used a removed set forget it (`set`); the item's file is not
 * deleted here (the caller decides, after asking).
 */
export function removeItem(m: Manifest, c: Collection, id: string): Manifest {
  if (!findItem(m, c, id)) throw new Error(`No item "${id}" in ${c}.`);
  let out = withCollection(
    m,
    c,
    (m[c] as Item[]).filter((e) => e.id !== id),
  );
  if (c === "sets") out = { ...out, scenes: out.scenes.map((s) => (s.set === id ? omitSet(s) : s)) };
  return out;
}

function omitSet<T extends { set?: string }>(s: T): T {
  const { set: _set, ...rest } = s;
  return rest as T;
}

/** Moves an item from one position to another in its collection (the order of the lists). */
export function reorderItem(m: Manifest, c: Collection, from: number, to: number): Manifest {
  const list = [...(m[c] as Item[])];
  if (from < 0 || from >= list.length) return m;
  const [it] = list.splice(from, 1);
  list.splice(Math.max(0, Math.min(list.length, to)), 0, it);
  return withCollection(m, c, list);
}

/** A copy of an item under a new id (the default: `<id>-copy`), right after it, and the file copy to make. */
export function duplicateItem(m: Manifest, c: Collection, id: string, newId?: string, newName?: string): { manifest: Manifest; copy: { from: string; to: string }; id: string } {
  const item = findItem(m, c, id);
  if (!item) throw new Error(`No item "${id}" in ${c}.`);
  const nid = newId ?? uniqueId(`${id}-copy`, ids(m, c));
  checkId(m, c, nid);
  const file = defaultFile(KIND_OF[c], nid);
  if (itemOfFile(m, file)) throw new Error(`The file ${file} already belongs to another item.`);
  const copy = { ...structuredClone(item), id: nid, name: newName ?? `${item.name} copy`, file } as Item;
  const list = [...(m[c] as Item[])];
  list.splice(list.indexOf(item) + 1, 0, copy);
  return { manifest: withCollection(m, c, list), copy: { from: item.file, to: file }, id: nid };
}

// ---------------------------------------------------------------------------------------------
// Renames and the references they rewrite

/** What renaming an item changes besides the manifest. */
export interface RenamePlan {
  manifest: Manifest;
  /** The item's file moves (when it was named after its id: `characters/<id>.toon.json`). */
  move: { from: string; to: string } | null;
  /** Documents whose references change: rewrite each with {@link rewriteRefs}. */
  affects: { kind: "scene" | "sequence"; file: string }[];
  rename: RefRename;
}

/** One rename, as the documents see it. */
export interface RefRename {
  collection: Collection;
  oldId: string;
  newId: string;
  /** Project-relative files before and after. */
  oldFile: string;
  newFile: string;
}

/**
 * Plans renaming an item's id: the manifest (the item, and scenes' `set` for a set), its file
 * when it is named after the id, and the scenes (for a character) or sequences (for a scene)
 * whose references must be rewritten.
 */
export function planRename(m: Manifest, c: Collection, oldId: string, newId: string): RenamePlan {
  const item = findItem(m, c, oldId);
  if (!item) throw new Error(`No item "${oldId}" in ${c}.`);
  if (oldId === newId) return { manifest: m, move: null, affects: [], rename: { collection: c, oldId, newId, oldFile: item.file, newFile: item.file } };
  checkId(m, c, newId);
  const kind = KIND_OF[c];
  const namedAfterId = item.file === defaultFile(kind, oldId);
  const newFile = namedAfterId ? defaultFile(kind, newId) : item.file;
  if (newFile !== item.file && itemOfFile(m, newFile)) throw new Error(`The file ${newFile} already belongs to another item.`);
  let manifest = withCollection(
    m,
    c,
    (m[c] as Item[]).map((e) => (e.id === oldId ? ({ ...e, id: newId, file: newFile } as Item) : e)),
  );
  if (c === "sets") manifest = { ...manifest, scenes: manifest.scenes.map((s) => (s.set === oldId ? { ...s, set: newId } : s)) };
  const affects: RenamePlan["affects"] = c === "cast" ? m.scenes.map((s) => ({ kind: "scene" as const, file: s.file })) : c === "scenes" ? m.sequences.map((s) => ({ kind: "sequence" as const, file: s.file })) : [];
  return { manifest, move: newFile !== item.file ? { from: item.file, to: newFile } : null, affects, rename: { collection: c, oldId, newId, oldFile: item.file, newFile } };
}

/**
 * Rewrites the references to `oldId` / `oldFile` in a map of a document (`characters` of a scene,
 * `scenes` of a sequence): an entry pointing at the old file points at the new one, and an entry
 * keyed by the old id is keyed by the new one. Returns the new map and the key renames made.
 */
function rewriteMap(map: Record<string, string> | undefined, docFile: string, r: RefRename): { map: Record<string, string> | undefined; keys: Map<string, string> } {
  const keys = new Map<string, string>();
  if (!map) return { map, keys };
  const out: Record<string, string> = {};
  let changed = false;
  const taken = new Set(Object.keys(map));
  for (const [key, ref] of Object.entries(map)) {
    const points = !isExternalRef(ref) && resolveRef(docFile, ref) === r.oldFile;
    const nextRef = points && r.newFile !== r.oldFile ? refFrom(docFile, r.newFile) : ref;
    const nextKey = points && key === r.oldId && !taken.has(r.newId) ? r.newId : key;
    if (nextKey !== key) keys.set(key, nextKey);
    if (nextRef !== ref || nextKey !== key) changed = true;
    out[nextKey] = nextRef;
  }
  return { map: changed ? out : map, keys };
}

/** A scene with its references to a renamed character rewritten (the `characters` map and the actors using it). */
export function rewriteSceneRefs(doc: SceneDoc, sceneFile: string, r: RefRename): SceneDoc {
  if (r.collection !== "cast") return doc;
  const { map, keys } = rewriteMap(doc.characters, sceneFile, r);
  if (map === doc.characters) return doc;
  const actors = doc.actors?.map((a) => (keys.has(a.character) ? { ...a, character: keys.get(a.character)! } : a));
  return { ...doc, characters: map!, ...(actors ? { actors } : {}) };
}

/** A sequence with its references to a renamed scene rewritten (the `scenes` map and the shots using it). */
export function rewriteSequenceRefs(doc: SequenceDoc, sequenceFile: string, r: RefRename): SequenceDoc {
  if (r.collection !== "scenes") return doc;
  const { map, keys } = rewriteMap(doc.scenes, sequenceFile, r);
  if (map === doc.scenes) return doc;
  const shots = doc.shots.map((s) => (keys.has(s.scene) ? { ...s, scene: keys.get(s.scene)! } : s));
  return { ...doc, scenes: map!, shots };
}

/** {@link rewriteSceneRefs} or {@link rewriteSequenceRefs} by kind (the I/O layer's entry point). */
export function rewriteRefs(kind: "scene" | "sequence", doc: unknown, file: string, r: RefRename): unknown {
  return kind === "scene" ? rewriteSceneRefs(doc as SceneDoc, file, r) : rewriteSequenceRefs(doc as SequenceDoc, file, r);
}

/** Where items of a collection are used (to warn before deleting one). */
export function usages(m: Manifest, c: Collection, id: string, docs: { scenes: Record<string, SceneDoc | undefined>; sequences: Record<string, SequenceDoc | undefined> }): string[] {
  const item = findItem(m, c, id);
  if (!item) return [];
  const out: string[] = [];
  if (c === "cast") {
    for (const s of m.scenes) {
      const doc = docs.scenes[s.file];
      if (doc && Object.values(doc.characters ?? {}).some((ref) => !isExternalRef(ref) && resolveRef(s.file, ref) === item.file)) out.push(`scene "${s.name}"`);
    }
  } else if (c === "sets") {
    for (const s of m.scenes) if (s.set === id) out.push(`scene "${s.name}"`);
  } else if (c === "scenes") {
    for (const q of m.sequences) {
      const doc = docs.sequences[q.file];
      if (doc && Object.values(doc.scenes).some((ref) => !isExternalRef(ref) && resolveRef(q.file, ref) === item.file)) out.push(`sequence "${q.name}"`);
    }
  }
  return out;
}

/** The suffix a document's file must have. */
export const extensionOf = (kind: DocKind): string => LAYOUT[kind].ext;
