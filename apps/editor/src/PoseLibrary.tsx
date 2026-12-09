import { dialogs } from "./dialogs";
import type { Rig, Value } from "@anime-studio/core";
import { type Dispatch, useEffect, useRef, useState } from "react";
import { type Pose, applyPose, boneSubtree, capturePose, loadPoseLibrary, parsePoseLibrary, savePoseLibrary } from "./poses";
import type { Action, EditorState } from "./store";

/** The pose on the editor's clipboard (Ctrl/Cmd+C / V), shared by the library panel and the shortcuts. */
let clipboard: Record<string, Value> | null = null;

/** Copies the pose at the playhead: the selected bone and its children, else every track. Returns how many channels. */
export function copyPose(state: EditorState): number {
  if (!state.clip) return 0;
  const bones = state.selection.kind === "bone" ? boneSubtree(state.doc, state.selection.id) : undefined;
  clipboard = capturePose(state.doc, state.clip, state.time, bones);
  try {
    void navigator.clipboard?.writeText(JSON.stringify({ name: "pose", character: state.doc.name, channels: clipboard }, null, 2));
  } catch {
    // The system clipboard is optional: the editor keeps its own copy.
  }
  return Object.keys(clipboard).length;
}

/** Pastes the copied pose at the playhead (as keys). */
export function pastePose(state: EditorState, rig: Rig | null, dispatch: Dispatch<Action>): boolean {
  if (!state.clip || !clipboard) return false;
  const { doc } = applyPose(state.doc, rig, state.clip, state.time, clipboard);
  dispatch({ type: "edit", doc });
  return true;
}

/**
 * The pose library: poses saved from the playhead under a name (kept in the browser, exportable
 * as JSON), applied as keys at the playhead of the current clip; copy / paste of the current pose.
 */
export function PoseLibrary({ state, dispatch, rig }: { state: EditorState; dispatch: Dispatch<Action>; rig: Rig | null }) {
  const [poses, setPoses] = useState<Pose[]>(loadPoseLibrary);
  const [note, setNote] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => savePoseLibrary(poses), [poses]);
  const canKey = !!state.clip && state.mode === "animate";

  const save = async () => {
    if (!state.clip) return;
    const channels = capturePose(state.doc, state.clip, state.time, state.selection.kind === "bone" ? boneSubtree(state.doc, state.selection.id) : undefined);
    if (!Object.keys(channels).length) return setNote("Nothing to save: the clip has no tracks.");
    const name = await dialogs.prompt("Pose name", `${state.clip} ${state.time.toFixed(2)}s`);
    if (!name) return;
    setPoses((ps) => [...ps.filter((p) => p.name !== name), { name, character: state.doc.name, channels }]);
    setNote(`Saved "${name}" (${Object.keys(channels).length} channels).`);
  };

  const apply = (p: Pose) => {
    if (!state.clip) return;
    const { doc, skipped } = applyPose(state.doc, rig, state.clip, state.time, p.channels);
    dispatch({ type: "edit", doc });
    setNote(skipped.length ? `Applied "${p.name}"; ${skipped.length} channel(s) this rig lacks were skipped.` : `Applied "${p.name}" at ${state.time.toFixed(2)} s.`);
  };

  const exportLibrary = () => {
    const blob = new Blob([JSON.stringify(poses, null, 2) + "\n"], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "poses.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className="poses">
      <header>
        <h3>Poses</h3>
        <div className="buttons">
          <button disabled={!canKey} onClick={save} title="Save the pose at the playhead (the selected bone and its children, or the whole clip)">
            + Save
          </button>
          <button disabled={!canKey} onClick={() => setNote(`Copied ${copyPose(state)} channel(s).`)} title="Copy pose (Ctrl/Cmd+C)">
            Copy
          </button>
          <button disabled={!canKey} onClick={() => setNote(pastePose(state, rig, dispatch) ? "Pasted at the playhead." : "Nothing copied yet.")} title="Paste pose at the playhead (Ctrl/Cmd+V)">
            Paste
          </button>
        </div>
      </header>
      <div className="list">
        {poses.map((p) => (
          <div key={p.name} className="pose">
            <span className="name" title={`Apply at the playhead · ${Object.keys(p.channels).length} channels${p.character ? ` · from ${p.character}` : ""}`} onClick={() => canKey && apply(p)}>
              {p.name}
            </span>
            <button className="icon" title="Delete pose" onClick={() => setPoses((ps) => ps.filter((q) => q !== p))}>
              ×
            </button>
          </div>
        ))}
        {!poses.length ? <div className="note">Save a pose to reuse it: click a saved pose to key it at the playhead.</div> : null}
      </div>
      <div className="note">
        {note}{" "}
        <button className="icon" onClick={exportLibrary} disabled={!poses.length} title="Download the library as JSON">
          Export
        </button>
        <button className="icon" onClick={() => file.current?.click()} title="Add poses from a JSON file">
          Import
        </button>
      </div>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            const added = parsePoseLibrary(await f.text());
            setPoses((ps) => [...ps.filter((p) => !added.some((a) => a.name === p.name)), ...added]);
            setNote(`Imported ${added.length} pose(s).`);
          } catch (err) {
            setNote((err as Error).message);
          }
        }}
      />
    </section>
  );
}
