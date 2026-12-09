import type { ToonDoc } from "@anime-studio/core";
import { type ReactNode, useEffect, useReducer, useRef } from "react";
import { type DocumentHistory, type WorkspaceShortcuts, useDocumentBinding } from "./binding";
import { clipValue, removeKey, setKeySeamless as setKey } from "./doc";
import { Inspector } from "./Inspector";
import { Outliner } from "./Outliner";
import { copyPose, pastePose } from "./PoseLibrary";
import { usePreview } from "./preview";
import { initialState, reducer } from "./store";
import { Timeline } from "./Timeline";
import { Viewport } from "./Viewport";

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);

export interface CharacterWorkspaceProps {
  /**
   * The character being edited. Bones are edited in setup form: pass a document through
   * `toSetupForm` (from `doc.ts`) when the parent keeps the `history`; without one the workspace
   * converts it itself and reports the converted document through `onChange`.
   */
  doc: ToonDoc;
  /** Shown at the right of the toolbar. */
  fileName: string;
  /** Every change of the document, with the drag gesture that made it (edits of one drag share it). */
  onChange(doc: ToonDoc, gesture: string | null): void;
  /** Ctrl/Cmd+S (when `shortcuts` is `"all"`). */
  onSave?(doc: ToonDoc): void;
  /** The parent's undo history for this document; without it the workspace keeps its own. */
  history?: DocumentHistory;
  /** Items at the left of the toolbar (the browser editor's brand, switcher and file buttons). */
  toolbar?: ReactNode;
  /** Files dropped on the workspace. */
  onDropFiles?(files: File[]): void;
  /** Default `"all"`. */
  shortcuts?: WorkspaceShortcuts;
}

/**
 * The character workspace: outliner, viewport, timeline with the curve editor and the pose
 * library, inspector. The document comes from the parent (`doc` / `onChange`); the selection,
 * mode, clip and playhead are the workspace's own.
 */
export function CharacterWorkspace(props: CharacterWorkspaceProps) {
  const { fileName, toolbar, shortcuts = "all" } = props;
  const [state, rawDispatch] = useReducer(reducer, undefined, () => {
    const s = initialState(props.doc, fileName);
    // With a parent history the document is taken as it is (already in setup form), so opening it
    // is not an edit.
    return props.history ? { ...s, doc: props.doc } : s;
  });
  const binding = useDocumentBinding({ state, dispatch: rawDispatch, doc: props.doc, fileName, onChange: props.onChange, history: props.history });
  const { dispatch } = binding;
  const preview = usePreview(state.doc, state.mode, state.clip, state.time, state.onion);
  const stateRef = useRef(state);
  stateRef.current = state;
  const rigRef = useRef(preview.rig);
  rigRef.current = preview.rig;
  const propsRef = useRef(props);
  propsRef.current = props;
  const bindingRef = useRef(binding);
  bindingRef.current = binding;

  // Playback.
  const clipDef = state.clip ? state.doc.clips?.[state.clip] : undefined;
  useEffect(() => {
    if (!state.playing || !clipDef) return;
    let raf = 0;
    let last = performance.now();
    // Accumulate locally: renders can lag behind animation frames.
    let t = stateRef.current.time;
    const tick = (now: number) => {
      t += ((now - last) / 1000) * stateRef.current.speed;
      last = now;
      if (t > clipDef.duration) {
        if (clipDef.loop) t %= clipDef.duration;
        else {
          rawDispatch({ type: "time", time: clipDef.duration });
          rawDispatch({ type: "playing", playing: false });
          return;
        }
      }
      rawDispatch({ type: "time", time: t });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state.playing, clipDef]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const s = stateRef.current;
      const mod = e.metaKey || e.ctrlKey;
      if (shortcuts === "all") {
        if (mod && e.key.toLowerCase() === "z") {
          e.preventDefault();
          if (e.shiftKey) bindingRef.current.redo();
          else bindingRef.current.undo();
          return;
        }
        if (mod && e.key.toLowerCase() === "y") {
          e.preventDefault();
          bindingRef.current.redo();
          return;
        }
        if (mod && e.key.toLowerCase() === "s") {
          e.preventDefault();
          propsRef.current.onSave?.(s.doc);
          return;
        }
      }
      if (isTyping(e.target)) return;
      if (mod && e.key.toLowerCase() === "c" && s.clip && s.mode === "animate") {
        e.preventDefault();
        copyPose(s);
        return;
      }
      if (mod && e.key.toLowerCase() === "v" && s.clip && s.mode === "animate") {
        e.preventDefault();
        pastePose(s, rigRef.current, dispatch);
        return;
      }
      if (mod || e.altKey) return;
      if (e.key === " ") {
        e.preventDefault();
        dispatch({ type: "playing", playing: !s.playing });
      } else if ((e.key === "Delete" || e.key === "Backspace") && s.selection.kind === "key" && s.clip) {
        dispatch({ type: "edit", doc: removeKey(s.doc, s.clip, s.selection.channel, s.selection.index), select: { kind: "none" } });
      } else if (e.key.toLowerCase() === "k" && s.selection.kind === "bone" && s.clip) {
        const ch = `bones.${s.selection.id}.rotation`;
        dispatch({ type: "edit", doc: setKey(s.doc, s.clip, ch, s.time, Number(clipValue(s.doc, s.clip, ch, s.time) ?? 0)) });
      } else if (e.key === "1") dispatch({ type: "mode", mode: "rig" });
      else if (e.key === "2") dispatch({ type: "mode", mode: "animate" });
      else if (e.key === "ArrowLeft") dispatch({ type: "time", time: Math.max(0, s.time - 1 / 60) });
      else if (e.key === "ArrowRight") dispatch({ type: "time", time: s.time + 1 / 60 });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch, shortcuts]);

  return (
    <div
      className="editor"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        if (!props.onDropFiles) return;
        e.preventDefault();
        props.onDropFiles([...e.dataTransfer.files]);
      }}
    >
      <header className="toolbar">
        {toolbar}
        {toolbar ? <span className="sep" /> : null}
        <button onClick={binding.undo} disabled={!binding.canUndo} title="Undo (Ctrl/Cmd+Z)" aria-label="Undo">
          ↶
        </button>
        <button onClick={binding.redo} disabled={!binding.canRedo} title="Redo (Shift+Ctrl/Cmd+Z)" aria-label="Redo">
          ↷
        </button>
        <span className="sep" />
        <div className="segmented">
          <button className={state.mode === "rig" ? "on" : ""} onClick={() => dispatch({ type: "mode", mode: "rig" })} title="Rig mode (1)">
            Rig
          </button>
          <button className={state.mode === "animate" ? "on" : ""} onClick={() => dispatch({ type: "mode", mode: "animate" })} title="Animate mode (2)">
            Animate
          </button>
        </div>
        <label className="check">
          <input type="checkbox" checked={state.showBones} onChange={() => dispatch({ type: "toggle", key: "showBones" })} /> Bones
        </label>
        <span className="spacer" />
        <span className="file">{fileName}</span>
      </header>

      <aside className="left">
        <Outliner state={state} dispatch={dispatch} rig={preview.rig} />
      </aside>

      <main className="center">
        <div className="stage">
          <Viewport state={state} dispatch={dispatch} preview={preview} />
          <div className="stage-hint">
            {state.mode === "rig"
              ? "Rig: drag joints (●) and tips (○) to place bones · wheel to zoom · drag background to pan · F to fit"
              : state.clip
                ? "Animate: drag a bone to rotate it, drag ■ IK handles — keys are set at the playhead · K keys the selected bone · F to fit"
                : "Create a clip in the timeline to animate"}
            {preview.error ? <span className="error"> · {preview.error}</span> : null}
          </div>
        </div>
        <Timeline state={state} dispatch={dispatch} rig={preview.rig} />
      </main>

      <aside className="right">
        <Inspector state={state} dispatch={dispatch} />
      </aside>
    </div>
  );
}
