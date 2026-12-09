import type { SequenceDoc } from "@anime-studio/core";
import { Film, LayoutList, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { newItemDialog } from "../../app/actions";
import { ItemList } from "../../app/ItemList";
import type { WorkspaceDef } from "../../app/workspaces";
import { useProject } from "../../project/store";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/EmptyState";
import { toastError } from "../../ui/Toast";
import { SequenceEditor } from "./SequenceEditor";
import "./sequence.css";

/**
 * Sequence: the project's episodes, and the sequence editor on the open one — a preview evaluated
 * with the engine (`compileSequence` / `evaluateSequence`) with the audio mixed in Web Audio, a
 * shot timeline (reorder, trim, split, duplicate, delete, transitions), a bin of the project's
 * scenes to add as shots, and an inspector. Edits go through the project store (undo, dirty flag,
 * save). The pure shot operations are in `model.ts`.
 */

const newSequence = () => void newItemDialog("sequences").catch((e) => toastError("Could not create the sequence", e));

/** The sequences as a list (open, rename, change id, duplicate, delete). */
function SequenceList({ onBack }: { onBack: (() => void) | null }) {
  const count = useProject((s) => s.manifest?.sequences.length ?? 0);
  const hasScenes = useProject((s) => (s.manifest?.scenes.length ?? 0) > 0);
  const docs = useProject((s) => s.docs);
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Sequences</h1>
          <p className="muted tabular">
            {count} {count === 1 ? "sequence" : "sequences"} · episodes made of shots of the project's scenes
          </p>
        </div>
        <div className="row">
          {onBack ? (
            <Button variant="ghost" onClick={onBack}>
              Back to the Editor
            </Button>
          ) : null}
          <Button variant="primary" icon={Plus} onClick={newSequence} disabled={!hasScenes} tip={hasScenes ? undefined : "Add a scene first"}>
            New Sequence
          </Button>
        </div>
      </header>
      {count ? (
        <ItemList
          collection="sequences"
          detail={(it) => {
            const d = docs[it.file]?.doc as SequenceDoc | undefined;
            return d ? `${d.shots.length} shot${d.shots.length === 1 ? "" : "s"}` : null;
          }}
        />
      ) : (
        <EmptyState
          icon={Film}
          title="No sequences yet"
          actions={
            <Button variant="primary" icon={Plus} onClick={newSequence} disabled={!hasScenes}>
              New Sequence
            </Button>
          }
        >
          {hasScenes ? "A sequence strings the project's scenes together as shots with transitions: a whole episode, previewed with its sound and exported as one video." : "A sequence is made of shots of the project's scenes: create a scene first, in the Scenes workspace."}
        </EmptyState>
      )}
    </div>
  );
}

function SequenceWorkspace() {
  const file = useProject((s) => s.lastOfKind.sequence ?? null);
  const open = useProject((s) => (file ? !!s.docs[file] : false));
  const [list, setList] = useState(false);
  // Opening a sequence (from the list, a tab, the palette) shows the editor.
  useEffect(() => setList(false), [file]);
  if (!file || !open || list) return <SequenceList onBack={file && open ? () => setList(false) : null} />;
  return <SequenceEditor key={file} file={file} onShowList={() => setList(true)} />;
}

export const workspace: WorkspaceDef = {
  id: "sequence",
  title: "Sequence",
  icon: Film,
  component: SequenceWorkspace,
  documentKind: "sequence",
  description: "Episodes: scenes as shots on a timeline",
  commands: [
    { id: "sequence.new", title: "New Sequence…", group: "Sequence", icon: Plus, keywords: ["episode", "shots"], run: async () => void (await newItemDialog("sequences")) },
    { id: "sequence.list", title: "Show Sequences", group: "Sequence", icon: LayoutList, keywords: ["episodes"], run: async () => (await import("../../app/settings")).setWorkspace("sequence") },
  ],
};
