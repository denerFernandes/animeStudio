import { type Dispatch, useCallback, useEffect, useRef } from "react";

/**
 * The undo history of a document kept by the app that embeds a workspace (the desktop app keeps
 * one per open document). When a workspace is given one, its undo / redo buttons and keys use it
 * instead of the workspace's own history.
 */
export interface DocumentHistory {
  canUndo: boolean;
  canRedo: boolean;
  undo(): void;
  redo(): void;
  /** A drag ended: the next edit starts a new undo step even if it carries the same gesture id. */
  endGesture(): void;
}

/**
 * Which keyboard shortcuts a workspace handles: `"all"` (the browser editor: its own undo, redo and
 * save too) or `"workspace"` (an embedding app owns Ctrl/Cmd+Z, Y and S).
 */
export type WorkspaceShortcuts = "all" | "workspace";

/** What a workspace's reducer state must have for {@link useDocumentBinding}. */
interface BoundState<T> {
  doc: T;
  gesture: string | null;
  past: T[];
  future: T[];
}

type BindingAction<T> = { type: "undo" } | { type: "redo" } | { type: "endGesture" } | { type: "sync"; doc: T } | { type: "load"; doc: T; fileName: string };

/**
 * Ties a workspace's reducer to a document owned by its parent:
 * - every change of the reducer's document (an edit, or an undo of its own history) is reported
 *   once through `onChange(doc, gesture)`;
 * - a new `doc` from the parent is taken in: without a history step (`sync`) when the parent keeps
 *   the history, as a new document (`load`) otherwise;
 * - undo / redo / end-of-gesture go to the parent's `history` when there is one.
 *
 * Returns the dispatch to hand to the workspace's panels.
 */
export function useDocumentBinding<T, S extends BoundState<T>, A>(o: {
  state: S;
  dispatch: Dispatch<A>;
  doc: T;
  fileName: string;
  onChange: (doc: T, gesture: string | null) => void;
  history?: DocumentHistory;
}): { dispatch: Dispatch<A>; canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void } {
  const { state, doc, fileName, history } = o;
  const raw = o.dispatch as unknown as Dispatch<BindingAction<T>>;
  const lastSeen = useRef<T>(doc);
  const onChange = useRef(o.onChange);
  onChange.current = o.onChange;
  const historyRef = useRef(history);
  historyRef.current = history;

  useEffect(() => {
    if (doc !== lastSeen.current) {
      lastSeen.current = doc;
      if (historyRef.current) raw({ type: "sync", doc });
      else raw({ type: "load", doc, fileName });
      return;
    }
    if (state.doc !== lastSeen.current) {
      lastSeen.current = state.doc;
      onChange.current(state.doc, state.gesture);
    }
    // `raw` is stable (a reducer's dispatch); `fileName` only matters along with a new doc.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, state.doc]);

  const dispatch = useCallback(
    (action: A) => {
      const a = action as unknown as BindingAction<T>;
      const h = historyRef.current;
      if (h && a.type === "undo") return h.undo();
      if (h && a.type === "redo") return h.redo();
      if (h && a.type === "endGesture") h.endGesture();
      o.dispatch(action);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [o.dispatch],
  );

  return {
    dispatch,
    canUndo: history ? history.canUndo : state.past.length > 0,
    canRedo: history ? history.canRedo : state.future.length > 0,
    undo: () => dispatch({ type: "undo" } as unknown as A),
    redo: () => dispatch({ type: "redo" } as unknown as A),
  };
}
