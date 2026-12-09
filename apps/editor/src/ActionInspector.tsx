import { dialogs } from "./dialogs";
import type { ActionDef, Issue, SceneDoc } from "@anime-studio/core";
import { type Dispatch, useEffect, useState } from "react";
import type { SceneFiles } from "./scene-assets";
import { deleteActions, duplicateAction, issueActions, replaceAction, setActionField } from "./scene-model";
import { type StageItem, flipItem, placementOf, setPlacement } from "./stage-model";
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
        <h3>{selection.length ? `${selection.length} actions` : state.item ? `${state.item.kind[0].toUpperCase()}${state.item.kind.slice(1)}` : "Scene"}</h3>
        {selection.length ? (
          <button onClick={() => dispatch({ type: "edit", doc: deleteActions(doc, selection), select: [] })}>Delete {selection.length} actions</button>
        ) : state.item ? (
          <ItemInspector state={state} dispatch={dispatch} item={state.item} />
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
          onClick={async () => {
            const k = newKey.trim();
            const raw = await dialogs.prompt(`Value of ${k} (JSON: 1.5, "text", true, [1, 2])`, "0");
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
      <label className="field">
        <span>Ground (y)</span>
        <Commit
          type="number"
          value={doc.world?.ground === undefined ? "" : String(doc.world.ground)}
          onCommit={(s) => {
            const world = { ...doc.world };
            if (s === "") delete world.ground;
            else if (Number.isFinite(Number(s))) world.ground = Number(s);
            else return;
            set({ world: Object.keys(world).length ? world : undefined });
          }}
        />
      </label>
      <h4>Camera</h4>
      <div className="grid3">
        <label className="field">
          <span>X</span>
          <Commit type="number" value={String(doc.camera?.x ?? doc.width / 2)} onCommit={(s) => Number.isFinite(Number(s)) && s !== "" && set({ camera: { ...doc.camera, x: Number(s) } })} />
        </label>
        <label className="field">
          <span>Y</span>
          <Commit type="number" value={String(doc.camera?.y ?? doc.height / 2)} onCommit={(s) => Number.isFinite(Number(s)) && s !== "" && set({ camera: { ...doc.camera, y: Number(s) } })} />
        </label>
        <label className="field">
          <span>Zoom</span>
          <Commit type="number" value={String(doc.camera?.zoom ?? 1)} onCommit={(s) => Number(s) > 0 && set({ camera: { ...doc.camera, zoom: Number(s) } })} />
        </label>
      </div>
      <p className="hint">Select a block to edit its action, or an actor, prop or layer on the stage to place it. Add actions with a row's + menu (at the playhead). The camera tool (C) drags the camera's frame.</p>
    </>
  );
}

const numberField = (label: string, value: number, onCommit: (v: number) => void, o: { min?: number } = {}) => (
  <label className="field">
    <span>{label}</span>
    <Commit type="number" value={String(Math.round(value * 1000) / 1000)} onCommit={(s) => s !== "" && Number.isFinite(Number(s)) && (o.min === undefined || Number(s) >= o.min) && onCommit(Number(s))} />
  </label>
);

/** The actor, prop or layer selected on the stage: its placement fields (what dragging writes). */
function ItemInspector({ state, dispatch, item }: { state: SceneState; dispatch: Dispatch<SceneAction>; item: StageItem }) {
  const { doc } = state;
  const p = placementOf(doc, item);
  if (!p) return null;
  const set = (patch: Parameters<typeof setPlacement>[2]) => dispatch({ type: "edit", doc: setPlacement(doc, item, patch) });
  const [sx, sy] = Array.isArray(p.scale) ? p.scale : [p.scale, p.scale];
  const actor = item.kind === "actor" ? (doc.actors ?? []).find((a) => a.id === item.id) : undefined;
  return (
    <>
      <p className="item-title">
        <strong>{item.id}</strong> {actor ? <span className="badge">{actor.character}</span> : null}
      </p>
      <div className="grid2">
        {numberField("X", p.x, (v) => set({ x: v }))}
        {numberField("Y", p.y, (v) => set({ y: v }))}
        {numberField("Scale", Math.abs(sx), (v) => set({ scale: sx === sy ? v : [Math.sign(sx) * v, sy] }), { min: 0.01 })}
        {numberField("Rotation (°)", p.rotation, (v) => set({ rotation: v || undefined }))}
        {numberField("Depth z", p.z, (v) => set({ z: v || undefined }))}
        {numberField("Parallax", p.parallax, (v) => set({ parallax: v === 1 ? undefined : v }), { min: 0 })}
        {numberField("Opacity", p.opacity, (v) => set({ opacity: v === 1 ? undefined : Math.min(1, v) }), { min: 0 })}
      </div>
      <div className="buttons-row">
        <button onClick={() => dispatch({ type: "edit", doc: flipItem(doc, item) })} title="Flip horizontally (H)">
          {item.kind === "actor" ? (p.flip ? "Face right" : "Face left") : "Flip"}
        </button>
        <button onClick={() => dispatch({ type: "item", item: null })} title="Deselect (Escape)">
          Done
        </button>
      </div>
      <p className="hint">
        These are the scene's placement fields (where it starts). Drag on the stage to place it: actors keep to the ground unless Alt is held; the corner handle scales; arrows nudge
        (Shift: 10 px).
      </p>
    </>
  );
}
