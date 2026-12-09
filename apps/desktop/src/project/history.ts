import type { DocKind } from "./paths";

/**
 * An open document with its own undo history and dirty flag (pure operations, used by the store).
 * Edits made by one drag share a gesture id and make one undo step, as in the browser editor.
 */
export interface OpenDoc<T = unknown> {
  /** Project-relative file: the document's key. */
  file: string;
  kind: DocKind;
  doc: T;
  /** The document as last saved (or loaded): `dirty` is `doc !== saved`. */
  saved: T;
  past: T[];
  future: T[];
  /** The gesture of the last edit; an edit with the same id replaces it instead of adding a step. */
  gesture: string | null;
  /** When it was last edited (ms), for autosave. */
  editedAt: number;
}

export const HISTORY_LIMIT = 200;

export const isDirty = (d: OpenDoc): boolean => d.doc !== d.saved;

export function openDoc<T>(file: string, kind: DocKind, doc: T): OpenDoc<T> {
  return { file, kind, doc, saved: doc, past: [], future: [], gesture: null, editedAt: 0 };
}

export function editDoc<T>(d: OpenDoc<T>, doc: T, gesture: string | null = null, now = Date.now()): OpenDoc<T> {
  if (doc === d.doc) return d;
  const coalesce = gesture !== null && gesture === d.gesture;
  return { ...d, doc, past: coalesce ? d.past : [...d.past, d.doc].slice(-HISTORY_LIMIT), future: [], gesture, editedAt: now };
}

export function undoDoc<T>(d: OpenDoc<T>, now = Date.now()): OpenDoc<T> {
  const prev = d.past[d.past.length - 1];
  if (prev === undefined) return d;
  return { ...d, doc: prev, past: d.past.slice(0, -1), future: [d.doc, ...d.future], gesture: null, editedAt: now };
}

export function redoDoc<T>(d: OpenDoc<T>, now = Date.now()): OpenDoc<T> {
  if (!d.future.length) return d;
  const [next, ...rest] = d.future;
  return { ...d, doc: next, past: [...d.past, d.doc], future: rest, gesture: null, editedAt: now };
}

export const endGesture = <T>(d: OpenDoc<T>): OpenDoc<T> => (d.gesture === null ? d : { ...d, gesture: null });

/** After a save of `doc` (the one written, which may be older than the current one). */
export const markSaved = <T>(d: OpenDoc<T>, doc: T): OpenDoc<T> => ({ ...d, saved: doc });

/**
 * A change made outside the editing history (a reference rewritten by a rename): applied to the
 * current document, the saved one and the whole history, so undo never brings the old reference back.
 */
export function rewriteDoc<T>(d: OpenDoc<T>, f: (doc: T) => T): OpenDoc<T> {
  const doc = f(d.doc);
  const saved = d.saved === d.doc ? doc : f(d.saved);
  return { ...d, doc, saved, past: d.past.map(f), future: d.future.map(f) };
}
