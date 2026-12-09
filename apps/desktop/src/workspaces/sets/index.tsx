import { LayoutGrid, Mountain, Plus } from "lucide-react";
import { useEffect, useMemo } from "react";
import type { WorkspaceDef } from "../../app/workspaces";
import { type SetDoc, validateSet } from "../../project/schema";
import { projectStore, useProject } from "../../project/store";
import { setWorkspace } from "../../app/settings";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/EmptyState";
import { PasteDialog } from "./adding";
import { SetEditor } from "./Editor";
import { NewSetDialog, SetsGrid, openNewSet } from "./Grid";
import { useSetsUi } from "./state";
import "./sets.css";

/**
 * Sets: the project's sets as a grid (new from a template, open, rename, change id, duplicate,
 * delete), and the set editor on the open set (a stage drawn by the engine with direct
 * manipulation, the layers and props in draw order, an inspector, the set's settings and marks, a
 * parallax preview). Applying a set to a scene is `src/project/sets.ts`.
 */
function SetsWorkspace() {
  const file = useProject((s) => s.lastOfKind.set ?? null);
  const d = useProject((s) => (file ? s.docs[file] : undefined));
  const gridFor = useSetsUi((s) => s.gridFor);
  const active = useProject((s) => s.active);
  // A newly opened set starts with nothing selected and no preview.
  useEffect(() => {
    useSetsUi.setState({ selection: [], mark: null, preview: null, playing: false });
  }, [file]);
  // Activating a set's tab shows its editor (also when the grid was shown for it).
  useEffect(() => {
    if (active && active === file) useSetsUi.setState({ gridFor: null });
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const invalid = useMemo(() => {
    if (!d) return null;
    const v = validateSet(d.doc, file ?? "");
    if (!v.ok) return v.problems.map((p) => `${p.path ? `${p.path}: ` : ""}${p.message}`);
    return null;
  }, [d?.doc, file]); // eslint-disable-line react-hooks/exhaustive-deps

  let body;
  if (!file || !d || gridFor === file) body = <SetsGrid />;
  else if (invalid) {
    body = (
      <div className="page page-center">
        <EmptyState icon={Mountain} title="This set cannot be edited until it is valid" actions={<Button onClick={() => useSetsUi.setState({ gridFor: file })}>All Sets</Button>}>
          <ul className="problem-list">
            {invalid.slice(0, 6).map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </EmptyState>
      </div>
    );
  } else body = <SetEditor file={file} doc={d.doc as SetDoc} />;
  return (
    <>
      {body}
      <NewSetDialog />
      <PasteDialog />
    </>
  );
}

export const workspace: WorkspaceDef = {
  id: "sets",
  title: "Sets",
  icon: Mountain,
  component: SetsWorkspace,
  documentKind: "set",
  description: "Reusable locations: layers, props, ground, marks",
  commands: [
    {
      id: "sets.new",
      title: "New Set…",
      group: "Sets",
      icon: Plus,
      keywords: ["location", "background", "template", "room", "outdoor"],
      enabled: () => !!projectStore().getState().manifest,
      run: () => {
        setWorkspace("sets");
        openNewSet();
      },
    },
    {
      id: "sets.grid",
      title: "Show All Sets",
      group: "Sets",
      icon: LayoutGrid,
      enabled: () => !!projectStore().getState().manifest,
      run: () => {
        setWorkspace("sets");
        useSetsUi.setState({ gridFor: projectStore().getState().lastOfKind.set ?? null });
      },
    },
  ],
};
