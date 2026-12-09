import { type ToonDoc, validateToon } from "@anime-studio/core";
import { CharacterWorkspace as EditorCharacterWorkspace } from "@anime-studio/editor/CharacterWorkspace";
import { PersonStanding, Save, User } from "lucide-react";
import { useMemo } from "react";
import { openItem, saveDocument } from "../../app/actions";
import { runCommand } from "../../app/commands";
import type { WorkspaceDef } from "../../app/workspaces";
import { isDirty, projectStore, useProject } from "../../project/store";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/EmptyState";
import { toastError } from "../../ui/Toast";

/** The cast as a picker in the editor's toolbar: switching opens that character's document. */
function CastPicker({ file }: { file: string }) {
  const cast = useProject((s) => s.manifest?.cast ?? []);
  const current = cast.find((c) => c.file === file);
  return (
    <select
      className="character-picker"
      aria-label="Character"
      value={current?.id ?? ""}
      onChange={(e) => void openItem("cast", e.target.value).catch((err) => toastError("Could not open the character", err))}
    >
      {current ? null : <option value="">{file}</option>}
      {cast.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

/** Opens a character from the empty state. */
function ChooseCharacter() {
  const cast = useProject((s) => s.manifest?.cast ?? []);
  return (
    <div className="page page-center">
      <EmptyState
        icon={PersonStanding}
        title={cast.length ? "Open a character to rig and animate" : "No characters yet"}
        actions={
          cast.length ? (
            <div className="choose-list">
              {cast.map((c) => (
                <Button key={c.id} icon={User} onClick={() => void openItem("cast", c.id).catch((e) => toastError("Could not open the character", e))}>
                  {c.name}
                </Button>
              ))}
            </div>
          ) : (
            <Button variant="primary" onClick={() => void runCommand("cast.new")}>
              New Character…
            </Button>
          )
        }
      >
        The character workspace edits a rig and its clips: bones, parts, IK and physics, keys on a timeline, curves and poses.
      </EmptyState>
    </div>
  );
}

/**
 * Character: the browser editor's Character workspace (outliner, viewport, timeline with curves
 * and poses, inspector) on the project's document. Edits go to the project store, which keeps the
 * undo history and the dirty flag; Ctrl/Cmd+S, undo and redo are the shell's.
 */
function CharacterWorkspace() {
  const file = useProject((s) => s.lastOfKind.character ?? null);
  const d = useProject((s) => (file ? s.docs[file] : undefined));
  const validation = useMemo(() => (d ? validateToon(d.doc) : null), [d?.doc]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!file || !d) return <ChooseCharacter />;
  if (validation && !validation.ok) {
    return (
      <div className="page page-center">
        <EmptyState icon={User} title="This character cannot be edited until it is valid">
          <ul className="problem-list">
            {validation.issues
              .filter((i) => i.severity === "error")
              .slice(0, 6)
              .map((i, k) => (
                <li key={k}>
                  <span className="mono">{i.path}</span> {i.message}
                </li>
              ))}
          </ul>
        </EmptyState>
      </div>
    );
  }
  const store = projectStore().getState();
  const dirty = isDirty(d);
  return (
    <div className="editor-host">
      <EditorCharacterWorkspace
        key={file}
        doc={d.doc as ToonDoc}
        fileName={file}
        onChange={(doc, gesture) => projectStore().getState().edit(file, doc, gesture)}
        history={{
          canUndo: d.past.length > 0,
          canRedo: d.future.length > 0,
          undo: () => store.undo(file),
          redo: () => store.redo(file),
          endGesture: () => projectStore().getState().endGesture(file),
        }}
        shortcuts="workspace"
        toolbar={
          <>
            <CastPicker file={file} />
            <button onClick={() => void saveDocument(file).catch((e) => toastError("Could not save", e))} disabled={!dirty} title="Save (Ctrl/Cmd+S)">
              <Save size={13} strokeWidth={1.75} aria-hidden style={{ verticalAlign: "-2px", marginRight: 4 }} />
              Save
            </button>
          </>
        }
      />
    </div>
  );
}

export const workspace: WorkspaceDef = {
  id: "character",
  title: "Character",
  icon: PersonStanding,
  component: CharacterWorkspace,
  documentKind: "character",
  description: "Rig and animate one character",
};
