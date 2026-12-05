import type { ActionDef, Issue, SceneDoc } from "@anime-studio/core";
import { type Dispatch, useEffect, useState } from "react";
import type { SceneFiles } from "./scene-assets";
import { deleteActions, duplicateAction, issueActions, replaceAction, setActionField } from "./scene-model";
import type { SceneAction, SceneState } from "./scene-store";

function Commit({ value, onCommit, type = "text" }: { value: string; onCommit: (v: string) => void; type?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      type={type}
      step="any"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v)}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

function JsonArea({ value, onCommit, rows }: { value: unknown; onCommit: (v: unknown) => void; rows?: number }) {
  const text = JSON.stringify(value, null, 2) ?? "";
  const [v, setV] = useState(text);
  const [error, setError] = useState("");
  useEffect(() => {
    setV(text);
    setError("");
  }, [text]);
  return (
    <>
      <textarea
        className="mono"
        rows={rows ?? Math.min(12, text.split("\n").length + 1)}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          if (v === text) return;
          try {
            onCommit(JSON.parse(v));
            setError("");
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      />
      {error ? <span className="error">{error}</span> : null}
    </>
  );
}

/** Choices offered for a field, from the scene and its characters (actor ids, clips, poses, audio…). */
function choicesFor(doc: SceneDoc, files: SceneFiles, a: Record<string, unknown>, key: string): string[] | undefined {
  const actor = (doc.actors ?? []).find((x) => x.id === a.actor);
  const ch = actor ? files.characters[actor.character] : undefined;
  switch (key) {
    case "actor":
      return (doc.actors ?? []).map((x) => x.id);
    case "prop":
      return (doc.props ?? []).map((x) => x.id);
    case "clip":
      return ch ? Object.keys(ch.clips ?? {}) : undefined;
    case "control":
      return ch ? Object.keys(ch.controls ?? {}) : undefined;
    case "value": {
      const c = ch?.controls?.[a.control as string];
      return c?.type === "pose" ? Object.keys(c.poses) : undefined;
    }
    case "audio":
      return Object.keys(doc.audio ?? {});
    case "lipsync":
      return Object.keys(doc.lipsync ?? {});
    case "direction":
      return ["left", "right"];
    case "side":
      return ["back", "front"];
    case "anchor":
      return ch ? Object.keys(ch.anchors ?? {}) : undefined;
  }
  return undefined;
}

/**
 * The selected script action as a form: one field per key, typed by its value (numbers, text with
 * the scene's choices — actors, clips, poses, audio ids —, booleans, JSON for the rest), fields
 * added or removed, or the whole action as JSON. Edits go through the scene's validation like
 * everything else.
 */
export function ActionInspector({ state, dispatch, files, issues }: { state: SceneState; dispatch: Dispatch<SceneAction>; files: SceneFiles; issues: Issue[] }) {
  const { doc, selection } = state;
  const [newKey, setNewKey] = useState("");
  if (selection.length !== 1) {
    return (
      <>
        <h3>{selection.length ? `${selection.length} actions` : "Scene"}</h3>
        {selection.length ? (
          <button onClick={() => dispatch({ type: "edit", doc: deleteActions(doc, selection), select: [] })}>Delete {selection.length} actions</button>
        ) : (
          <SceneSettings state={state} dispatch={dispatch} />
        )}
      </>
    );
  }
  const index = selection[0];
  const a = doc.script?.[index] as (ActionDef & Record<string, unknown>) | undefined;
  if (!a) return null;
  const set = (key: string, value: unknown) => dispatch({ type: "edit", doc: setActionField(doc, index, key, value) });
  const mine = issues.filter((i) => issueActions(i.path).includes(index));
  const keys = Object.keys(a).filter((k) => k !== "action");

  return (
    <>
      <h3>
        Action <span className="badge">{a.action}</span> <span className="hint">script[{index}]</span>
      </h3>
      {keys.map((key) => {
        const v = a[key];
        const choices = typeof v === "string" || v === undefined ? choicesFor(doc, files, a, key) : undefined;
        return (
          <label key={key} className="field">
            <span>
              {key}
              {key !== "at" ? (
                <button className="icon" title={`Remove ${key}`} onClick={(e) => (e.preventDefault(), set(key, undefined))}>
                  ×
                </button>
              ) : null}
            </span>
            {typeof v === "number" ? (
              <Commit type="number" value={String(v)} onCommit={(s) => s !== "" && Number.isFinite(Number(s)) && set(key, Number(s))} />
            ) : typeof v === "boolean" ? (
              <input type="checkbox" checked={v} onChange={(e) => set(key, e.target.checked)} />
            ) : typeof v === "string" && choices?.length ? (
              <select value={v} onChange={(e) => set(key, e.target.value)}>
                {!choices.includes(v) ? <option value={v}>{v} (unknown)</option> : null}
                {choices.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            ) : typeof v === "string" ? (
              <Commit value={v} onCommit={(s) => set(key, s)} />
            ) : (
              <JsonArea value={v} onCommit={(nv) => set(key, nv)} />
            )}
          </label>
        );
      })}
      <div className="add-field">
        <input placeholder="field (e.g. duration)" value={newKey} onChange={(e) => setNewKey(e.target.value)} />
        <button
          disabled={!newKey.trim() || newKey.trim() in a}
          onClick={() => {
            const k = newKey.trim();
            const raw = prompt(`Value of ${k} (JSON: 1.5, "text", true, [1, 2])`, "0");
            if (raw === null) return;
            try {
              set(k, JSON.parse(raw));
            } catch {
              set(k, raw);
            }
            setNewKey("");
          }}
        >
          + Field
        </button>
      </div>
      <details>
        <summary>JSON</summary>
        <JsonArea value={a} rows={10} onCommit={(nv) => nv && typeof nv === "object" && dispatch({ type: "edit", doc: replaceAction(doc, index, nv as ActionDef) })} />
      </details>
      <div className="buttons-row">
        <button
          onClick={() => {
            const r = duplicateAction(doc, index, state.time !== a.at ? state.time : undefined);
            dispatch({ type: "edit", doc: r.doc, select: [r.index] });
          }}
          title="Duplicate at the playhead (Ctrl/Cmd+D)"
        >
          Duplicate
        </button>
        <button onClick={() => dispatch({ type: "edit", doc: deleteActions(doc, [index]), select: [] })} title="Delete (Delete key)">
          Delete
        </button>
        <button onClick={() => dispatch({ type: "time", time: a.at })} title="Move the playhead to this action">
          Go to
        </button>
      </div>
      {mine.map((i, k) => (
        <div key={k} className={i.severity}>
          {i.severity === "error" ? "✗" : "!"} {i.message}
        </div>
      ))}
    </>
  );
}

function SceneSettings({ state, dispatch }: { state: SceneState; dispatch: Dispatch<SceneAction> }) {
  const { doc } = state;
  const set = (patch: Partial<SceneDoc>) => dispatch({ type: "edit", doc: { ...doc, ...patch } });
  return (
    <>
      <div className="grid2">
        <label className="field">
          <span>Width</span>
          <Commit type="number" value={String(doc.width)} onCommit={(s) => Number(s) > 0 && set({ width: Number(s) })} />
        </label>
        <label className="field">
          <span>Height</span>
          <Commit type="number" value={String(doc.height)} onCommit={(s) => Number(s) > 0 && set({ height: Number(s) })} />
        </label>
        <label className="field">
          <span>FPS</span>
          <Commit type="number" value={String(doc.fps)} onCommit={(s) => Number(s) > 0 && set({ fps: Number(s) })} />
        </label>
        <label className="field">
          <span>Duration (s)</span>
          <Commit type="number" value={String(doc.duration)} onCommit={(s) => Number(s) > 0 && set({ duration: Number(s) })} />
        </label>
      </div>
      <label className="field">
        <span>Background</span>
        <Commit value={doc.background ?? ""} onCommit={(s) => set({ background: s || undefined })} />
      </label>
      <p className="hint">Select a block to edit its action. Add actions with a row's + menu (at the playhead).</p>
    </>
  );
}
