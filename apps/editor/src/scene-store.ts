import type { SceneDoc } from "@anime-studio/core";
import { type StageItem, hasItem } from "./stage-model";

/** State of the scene workspace: the scene document with undo history, the selection and the playhead. */
export interface SceneState {
  doc: SceneDoc;
  past: SceneDoc[];
  future: SceneDoc[];
  gesture: string | null;
  /** Selected script actions (indices into `doc.script`). */
  selection: number[];
  /** The row new actions go to. */
  row: string;
  /** The actor, prop or layer selected on the stage (placement, inspector). */
  item: StageItem | null;
  time: number;
  playing: boolean;
  fileName: string;
}

export type SceneAction =
  | { type: "edit"; doc: SceneDoc; gesture?: string; select?: number[] }
  | { type: "load"; doc: SceneDoc; fileName: string }
  /** The document changed outside the workspace (an embedding app's undo, a reload): take it without a history step. */
  | { type: "sync"; doc: SceneDoc; fileName?: string }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "endGesture" }
  | { type: "select"; selection: number[]; row?: string }
  | { type: "row"; row: string }
  | { type: "item"; item: StageItem | null }
  | { type: "time"; time: number }
  | { type: "playing"; playing: boolean };

const HISTORY = 200;

export function initialSceneState(doc: SceneDoc, fileName: string): SceneState {
  return { doc, past: [], future: [], gesture: null, selection: [], row: "camera", item: null, time: 0, playing: false, fileName };
}

const clampTime = (doc: SceneDoc, t: number) => Math.max(0, Math.min(doc.duration, t));

/** The stage selection, dropped when its item is gone from the document. */
const keepItem = (doc: SceneDoc, item: StageItem | null) => (item && hasItem(doc, item) ? item : null);

export function sceneReducer(state: SceneState, action: SceneAction): SceneState {
  switch (action.type) {
    case "edit": {
      if (action.doc === state.doc) return action.select ? { ...state, selection: action.select } : state;
      const coalesce = action.gesture !== undefined && action.gesture === state.gesture;
      const count = action.doc.script?.length ?? 0;
      return {
        ...state,
        doc: action.doc,
        past: coalesce ? state.past : [...state.past, state.doc].slice(-HISTORY),
        future: [],
        gesture: action.gesture ?? null,
        selection: (action.select ?? state.selection).filter((i) => i < count),
        item: keepItem(action.doc, state.item),
        time: clampTime(action.doc, state.time),
      };
    }
    case "load":
      return { ...initialSceneState(action.doc, action.fileName), past: [...state.past, state.doc].slice(-HISTORY) };
    case "sync": {
      if (action.doc === state.doc && (action.fileName ?? state.fileName) === state.fileName) return state;
      const count = action.doc.script?.length ?? 0;
      return {
        ...state,
        doc: action.doc,
        gesture: null,
        fileName: action.fileName ?? state.fileName,
        selection: state.selection.filter((i) => i < count),
        item: keepItem(action.doc, state.item),
        time: clampTime(action.doc, state.time),
      };
    }
    case "undo": {
      const prev = state.past[state.past.length - 1];
      if (!prev) return state;
      return { ...state, doc: prev, past: state.past.slice(0, -1), future: [state.doc, ...state.future], gesture: null, selection: [], item: keepItem(prev, state.item) };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return { ...state, doc: next, past: [...state.past, state.doc], future: state.future.slice(1), gesture: null, selection: [], item: keepItem(next, state.item) };
    }
    case "endGesture":
      return { ...state, gesture: null };
    case "select":
      return { ...state, selection: action.selection, row: action.row ?? state.row };
    case "row":
      return { ...state, row: action.row };
    case "item":
      return { ...state, item: action.item };
    case "time":
      return { ...state, time: clampTime(state.doc, action.time) };
    case "playing":
      return { ...state, playing: action.playing };
  }
}

const STORAGE_KEY = "animestudio.editor.scene.v1";

export function loadSceneAutosave(): { doc: SceneDoc; fileName: string } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as { doc: SceneDoc; fileName: string }) : null;
  } catch {
    return null;
  }
}

export function saveSceneAutosave(doc: SceneDoc, fileName: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ doc, fileName }));
  } catch {
    // Best-effort, like the character autosave.
  }
}
