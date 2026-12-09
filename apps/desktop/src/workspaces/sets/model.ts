import type { SceneDoc } from "@anime-studio/core";
import type { SetDoc } from "../../project/schema";

/**
 * The set editor's document model (pure): items (layers and props) addressed by kind and id, the
 * draw order the engine uses, the editor-only state kept under the set's `editor` key, and the
 * scene the engine draws for a set.
 */

export type ItemKind = "layer" | "prop";
export interface ItemRef {
  kind: ItemKind;
  id: string;
}
export type Layer = SetDoc["layers"][number];
export type Prop = SetDoc["props"][number];
export type Item = Layer | Prop;

/**
 * Editor-only state of a set (the `editor` key of the set document; the engine never sees it and
 * applying a set to a scene does not copy it). Items are keyed by {@link itemKey}.
 */
export interface SetEditorMeta {
  /** Not drawn in the set editor (still part of the set and of the scenes it is applied to). */
  hidden?: string[];
  /** Not selectable nor movable on the stage. */
  locked?: string[];
  /** Where an item's art was imported from (a project-relative file in `assets/`). */
  sources?: Record<string, string>;
}

export type EditableSet = SetDoc & { editor?: SetEditorMeta };

/** `layer:sky`, `prop:lamp`: an item's key in selections and in {@link SetEditorMeta}. */
export const itemKey = (r: ItemRef): string => `${r.kind}:${r.id}`;
export const parseKey = (key: string): ItemRef | null => {
  const i = key.indexOf(":");
  const kind = key.slice(0, i);
  return kind === "layer" || kind === "prop" ? { kind, id: key.slice(i + 1) } : null;
};
/** The key of an item's render node in an engine frame (`layer-sky`, `prop-lamp`). */
export const nodeKey = (r: ItemRef): string => `${r.kind}-${r.id}`;

const listOf = (doc: SetDoc, kind: ItemKind): Item[] => (kind === "layer" ? doc.layers : doc.props);

export function getItem(doc: SetDoc, r: ItemRef): Item | undefined {
  return listOf(doc, r.kind).find((x) => x.id === r.id);
}

/** The set with one item changed (`patch` may set fields to `undefined` to remove them). */
export function updateItem(doc: SetDoc, r: ItemRef, patch: Partial<Item>): SetDoc {
  const apply = <T extends Item>(x: T): T => {
    if (x.id !== r.id) return x;
    const out = { ...x, ...patch } as Record<string, unknown>;
    for (const k of Object.keys(patch)) if (out[k] === undefined) delete out[k];
    return out as T;
  };
  return r.kind === "layer" ? { ...doc, layers: doc.layers.map(apply) } : { ...doc, props: doc.props.map(apply) };
}

/** Several items changed at once (one undo step). */
export function updateItems(doc: SetDoc, patches: { ref: ItemRef; patch: Partial<Item> }[]): SetDoc {
  return patches.reduce((d, p) => updateItem(d, p.ref, p.patch), doc);
}

// ------------------------------------------------------------------------------------- order

/** Every item bottom to top, as the engine draws them: by `z`, then layers before props, then array order. */
export function drawOrder(doc: SetDoc): ItemRef[] {
  const all = [
    ...doc.layers.map((l, i) => ({ ref: { kind: "layer" as const, id: l.id }, z: l.z ?? 0, o: i })),
    ...doc.props.map((p, i) => ({ ref: { kind: "prop" as const, id: p.id }, z: p.z ?? 0, o: doc.layers.length + i })),
  ];
  all.sort((a, b) => a.z - b.z || a.o - b.o);
  return all.map((x) => x.ref);
}

const sameRef = (a: ItemRef, b: ItemRef) => a.kind === b.kind && a.id === b.id;
const sameOrder = (a: ItemRef[], b: ItemRef[]) => a.length === b.length && a.every((r, i) => sameRef(r, b[i]));

/** A z strictly between `lo` and `hi` (a whole number when there is one, else the midpoint). */
function between(lo: number, hi: number): number {
  const mid = (lo + hi) / 2;
  const r = Math.round(mid);
  if (r > lo && r < hi) return r;
  const f = Math.floor(hi - 1e-9);
  if (f > lo && f < hi) return f;
  return Number(mid.toFixed(4));
}

/**
 * The set with an item moved to `to` in the draw order (0 = bottom). Changes as little as it can:
 * only the moved item's `z` when a value between its new neighbours exists, or its place in its
 * array when they share its `z`; else the items' `z` are made to increase from the moved one up.
 */
export function moveInOrder(doc: SetDoc, ref: ItemRef, to: number): SetDoc {
  const order = drawOrder(doc);
  const from = order.findIndex((r) => sameRef(r, ref));
  if (from < 0) return doc;
  const rest = order.filter((_, i) => i !== from);
  const at = Math.max(0, Math.min(rest.length, to));
  const want = [...rest.slice(0, at), ref, ...rest.slice(at)];
  if (sameOrder(want, order)) return doc;
  const zOf = (r: ItemRef) => getItem(doc, r)?.z ?? 0;
  const below = at > 0 ? rest[at - 1] : undefined;
  const above = at < rest.length ? rest[at] : undefined;
  const lo = below ? zOf(below) : undefined;
  const hi = above ? zOf(above) : undefined;

  const list = listOf(doc, ref.kind);
  const item = list.find((x) => x.id === ref.id)!;
  const without = list.filter((x) => x.id !== ref.id);
  /** The item with a z at every place in its array: the first that gives the wanted order. */
  const placeWith = (z: number): SetDoc | null => {
    for (let i = 0; i <= without.length; i++) {
      const arr = [...without.slice(0, i), { ...item, z }, ...without.slice(i)];
      const next = ref.kind === "layer" ? { ...doc, layers: arr as Layer[] } : { ...doc, props: arr as Prop[] };
      if (sameOrder(drawOrder(next), want)) return next;
    }
    return null;
  };
  const own = zOf(ref);

  // 1. Its own z, a new place in its array (neighbours sharing its z).
  // 2. A z between the neighbours.
  // 3. A neighbour's z and a new place in its array.
  let z: number | undefined;
  if (lo === undefined && hi !== undefined) z = hi - 10;
  else if (hi === undefined && lo !== undefined) z = lo + 10;
  else if (lo !== undefined && hi !== undefined && lo < hi) z = between(lo, hi);
  for (const candidate of [own, z, lo, hi]) {
    if (candidate === undefined) continue;
    const next = placeWith(candidate);
    if (next) return candidate === own && next.layers === doc.layers && next.props === doc.props ? doc : stripZ(next, ref, item.z === undefined && candidate === 0);
  }

  // 3. Renumber: z increases strictly along the wanted order where it has to.
  let next = doc;
  let prev = -Infinity;
  for (const r of want) {
    const own = zOf(r);
    const nz = own > prev ? own : Math.floor(prev) + 1;
    if (nz !== own) next = updateItem(next, r, { z: nz });
    prev = nz;
  }
  // Ties left after renumbering are ordered by kind and array index; split them if needed.
  if (!sameOrder(drawOrder(next), want)) {
    next = want.reduce((d, r, i) => updateItem(d, r, { z: i }), doc);
  }
  return next;
}

/** Leaves `z` out again when the item had none and keeps the default (0). */
function stripZ(doc: SetDoc, ref: ItemRef, strip: boolean): SetDoc {
  return strip ? updateItem(doc, ref, { z: undefined }) : doc;
}

/** One step up (`+1`) or down (`-1`) the draw order, or to the top / bottom. */
export function stepOrder(doc: SetDoc, ref: ItemRef, step: 1 | -1 | "top" | "bottom"): SetDoc {
  const order = drawOrder(doc);
  const i = order.findIndex((r) => sameRef(r, ref));
  if (i < 0) return doc;
  const to = step === "top" ? order.length - 1 : step === "bottom" ? 0 : i + step;
  return moveInOrder(doc, ref, to);
}

// ------------------------------------------------------------------------------------- editor meta

export const metaOf = (doc: SetDoc): SetEditorMeta => ((doc as EditableSet).editor ?? {}) as SetEditorMeta;

function withMeta(doc: SetDoc, meta: SetEditorMeta): SetDoc {
  const clean: SetEditorMeta = {};
  if (meta.hidden?.length) clean.hidden = meta.hidden;
  if (meta.locked?.length) clean.locked = meta.locked;
  if (meta.sources && Object.keys(meta.sources).length) clean.sources = meta.sources;
  const out = { ...doc } as EditableSet;
  if (Object.keys(clean).length) out.editor = clean;
  else delete out.editor;
  return out;
}

export const isHidden = (doc: SetDoc, r: ItemRef): boolean => !!metaOf(doc).hidden?.includes(itemKey(r));
export const isLocked = (doc: SetDoc, r: ItemRef): boolean => !!metaOf(doc).locked?.includes(itemKey(r));

/** Hides or shows (`on` undefined: toggles) items in the editor. */
export function setFlag(doc: SetDoc, flag: "hidden" | "locked", refs: ItemRef[], on?: boolean): SetDoc {
  const meta = metaOf(doc);
  const cur = new Set(meta[flag] ?? []);
  const keys = refs.map(itemKey);
  const turnOn = on ?? !keys.every((k) => cur.has(k));
  for (const k of keys) {
    if (turnOn) cur.add(k);
    else cur.delete(k);
  }
  return withMeta(doc, { ...meta, [flag]: [...cur] });
}

export function setSource(doc: SetDoc, r: ItemRef, file: string | null): SetDoc {
  const meta = metaOf(doc);
  const sources = { ...(meta.sources ?? {}) };
  if (file) sources[itemKey(r)] = file;
  else delete sources[itemKey(r)];
  return withMeta(doc, { ...meta, sources });
}

/** The editor state with keys renamed / removed (after a rename or a delete). */
function rekeyMeta(doc: SetDoc, map: (key: string) => string | null): SetDoc {
  const meta = metaOf(doc);
  const list = (l?: string[]) => l?.map(map).filter((k): k is string => k !== null);
  const sources = meta.sources ? Object.fromEntries(Object.entries(meta.sources).flatMap(([k, v]) => (map(k) === null ? [] : [[map(k)!, v]]))) : undefined;
  return withMeta(doc, { hidden: list(meta.hidden), locked: list(meta.locked), sources });
}

// ------------------------------------------------------------------------------------- ids

export const ITEM_ID = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;

/** Why an item id cannot be used, or null. */
export function idProblem(doc: SetDoc, kind: ItemKind, id: string, current?: string): string | null {
  if (!id) return "An id is required";
  if (!ITEM_ID.test(id)) return "Use letters, digits, dashes and underscores (no dots or spaces)";
  if (id !== current && listOf(doc, kind).some((x) => x.id === id)) return `"${id}" is already used by another ${kind}`;
  return null;
}

/** A free id from a base ("tree" → "tree-2"). */
export function freeId(doc: SetDoc, kind: ItemKind, base: string): string {
  const clean = base.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || kind;
  const taken = new Set(listOf(doc, kind).map((x) => x.id));
  if (!taken.has(clean)) return clean;
  const stem = clean.replace(/-\d+$/, "");
  for (let i = 2; ; i++) if (!taken.has(`${stem}-${i}`)) return `${stem}-${i}`;
}

/**
 * Renames an item and every reference to it inside the set: the editor state, a prop's
 * `cord.to.prop`, the default camera's `focus`. Throws when the id cannot be used.
 */
export function renameItem(doc: SetDoc, r: ItemRef, id: string): SetDoc {
  if (id === r.id) return doc;
  const problem = idProblem(doc, r.kind, id, r.id);
  if (problem) throw new Error(problem);
  let out = updateItem(doc, r, { id });
  if (r.kind === "prop") {
    out = {
      ...out,
      props: out.props.map((p) => {
        const to = p.cord?.to;
        return p.cord && to && typeof to === "object" && !Array.isArray(to) && "prop" in to && to.prop === r.id ? { ...p, cord: { ...p.cord, to: { ...to, prop: id } } } : p;
      }),
    };
  }
  if (out.camera?.focus === r.id) out = { ...out, camera: { ...out.camera, focus: id } };
  const oldKey = itemKey(r);
  const newKey = itemKey({ kind: r.kind, id });
  return rekeyMeta(out, (k) => (k === oldKey ? newKey : k));
}

/** Removes items (and their editor state). */
export function removeItems(doc: SetDoc, refs: ItemRef[]): SetDoc {
  const keys = new Set(refs.map(itemKey));
  const out = { ...doc, layers: doc.layers.filter((l) => !keys.has(itemKey({ kind: "layer", id: l.id }))), props: doc.props.filter((p) => !keys.has(itemKey({ kind: "prop", id: p.id }))) };
  return rekeyMeta(out, (k) => (keys.has(k) ? null : k));
}

/** Adds an item on top of the draw order (unless it has a `z`); returns the set and its ref (the id made free). */
export function addItem(doc: SetDoc, kind: ItemKind, item: Item): { doc: SetDoc; ref: ItemRef } {
  const id = freeId(doc, kind, item.id);
  const top = drawOrder(doc).reduce((m, r) => Math.max(m, getItem(doc, r)?.z ?? 0), -Infinity);
  const z = item.z ?? (Number.isFinite(top) ? Math.ceil(top) + 1 : 0);
  const it = { ...item, id, z } as Item;
  const next = kind === "layer" ? { ...doc, layers: [...doc.layers, it as Layer] } : { ...doc, props: [...doc.props, it as Prop] };
  return { doc: next, ref: { kind, id } };
}

/**
 * Duplicates items (each just above its original, offset by `offset`); returns the set and the
 * copies' refs. Editor flags other than hidden are not copied; the art's source is.
 */
export function duplicateItems(doc: SetDoc, refs: ItemRef[], offset: [number, number] = [0, 0]): { doc: SetDoc; refs: ItemRef[] } {
  let out = doc;
  const made: ItemRef[] = [];
  for (const r of refs) {
    const it = getItem(out, r);
    if (!it) continue;
    const id = freeId(out, r.kind, `${r.id}-copy`);
    const copy = { ...structuredClone(it), id, x: (it.x ?? 0) + offset[0], y: (it.y ?? 0) + offset[1] } as Item;
    const list = listOf(out, r.kind);
    const i = list.findIndex((x) => x.id === r.id);
    const arr = [...list.slice(0, i + 1), copy, ...list.slice(i + 1)];
    out = r.kind === "layer" ? { ...out, layers: arr as Layer[] } : { ...out, props: arr as Prop[] };
    const ref = { kind: r.kind, id };
    const src = metaOf(out).sources?.[itemKey(r)];
    if (src) out = setSource(out, ref, src);
    made.push(ref);
  }
  return { doc: out, refs: made };
}

// ------------------------------------------------------------------------------------- engine scene

export interface SceneOptions {
  /** Leave out the items hidden in the editor. */
  editorView?: boolean;
  /** A test camera instead of the set's own (the parallax preview). */
  camera?: SceneDoc["camera"];
  /** Seconds (default 10: long enough to watch scrolling layers). */
  duration?: number;
  fps?: number;
}

/**
 * The scene document the engine draws for a set: its size, background, layers, props, world,
 * lighting and camera. Never the `editor` state, the `marks` or the set's own `format`. In the
 * editor view, hidden items are left out and rigid bodies are dropped (a still at time 0 needs no
 * physics bake; the scenes a set is applied to keep them).
 */
export function setToScene(set: SetDoc, o: SceneOptions = {}): SceneDoc {
  const hidden = new Set(o.editorView ? (metaOf(set).hidden ?? []) : []);
  const layers = set.layers.filter((l) => !hidden.has(itemKey({ kind: "layer", id: l.id }))).map((l) => structuredClone(l));
  const props = set.props
    .filter((p) => !hidden.has(itemKey({ kind: "prop", id: p.id })))
    .map((p) => {
      const c = structuredClone(p);
      if (o.editorView) delete c.body;
      return c;
    });
  const scene: SceneDoc = {
    format: "toon-scene",
    version: 1,
    width: set.width,
    height: set.height,
    fps: o.fps ?? 30,
    duration: o.duration ?? 10,
    characters: {},
    actors: [],
    layers,
    script: [],
  };
  if (props.length) scene.props = props;
  if (set.background !== undefined) scene.background = set.background;
  if (set.world) scene.world = structuredClone(set.world);
  if (set.lighting) scene.lighting = structuredClone(set.lighting);
  const camera = o.camera ?? set.camera;
  if (camera) scene.camera = structuredClone(camera);
  return scene;
}
