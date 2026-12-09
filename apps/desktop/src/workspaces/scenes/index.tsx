import { type SceneDoc, validateScene } from "@anime-studio/core";
import { Clapperboard, Plus } from "lucide-react";
import { useEffect, useMemo } from "react";
import { useCommands } from "../../app/commands";
import type { WorkspaceDef } from "../../app/workspaces";
import { useProject } from "../../project/store";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/EmptyState";
import { newSceneDialog, showList, useScenesUi } from "./actions";
import { CastPickerDialog, FixMissingDialog, NewSceneDialog } from "./dialogs";
import { SceneEditor } from "./SceneEditor";
import { SceneList } from "./SceneList";
import "./scenes.css";

/** A scene that is not even shaped like one (not a `toon-scene` with a size and a length) cannot be edited. */
function Unreadable({ file, doc }: { file: string; doc: unknown }) {
  const issues = useMemo(() => validateScene(doc).issues.filter((i) => i.severity === "error").slice(0, 6), [doc]);
  return (
    <div className="page page-center">
      <EmptyState icon={Clapperboard} title={`${file} cannot be edited until it is a scene`} actions={<Button onClick={showList}>All Scenes</Button>}>
        <ul className="problem-list">
          {issues.map((i, k) => (
            <li key={k}>
              <span className="mono">{i.path}</span> {i.message}
            </li>
          ))}
        </ul>
      </EmptyState>
    </div>
  );
}

const editable = (doc: unknown): doc is SceneDoc => {
  const d = doc as Partial<SceneDoc> | null;
  return !!d && d.format === "toon-scene" && typeof d.width === "number" && typeof d.height === "number" && typeof d.duration === "number" && typeof d.fps === "number";
};

/**
 * Scenes: the project's scenes as cards (posters drawn by the engine), and the scene editor — the
 * editor's Scene workspace on a project document, with the cast, the sets and the project's audio
 * a click away. Opening a scene (a card, a tab, the palette) shows the editor; "Scenes" goes back.
 */
function ScenesWorkspace() {
  const file = useProject((s) => s.lastOfKind.scene ?? null);
  const doc = useProject((s) => (file ? s.docs[file]?.doc : undefined));
  const view = useScenesUi((s) => s.view);
  const active = useProject((s) => s.active);

  // A scene tab made active (or a scene opened anywhere) shows its editor.
  useEffect(() => {
    if (file && active === file) useScenesUi.setState({ view: "editor" });
  }, [file, active]);

  useCommands(() => (view === "list" || !file ? [{ id: "scenes.newHere", title: "New Scene…", group: "Scenes", shortcut: "N", icon: Plus, hidden: true, run: newSceneDialog }] : []), [view, file]);

  let body;
  if (view === "editor" && file && doc !== undefined) body = editable(doc) ? <SceneEditor file={file} /> : <Unreadable file={file} doc={doc} />;
  else body = <SceneList />;
  return (
    <>
      {body}
      <NewSceneDialog />
      <CastPickerDialog />
      <FixMissingDialog />
    </>
  );
}

export const workspace: WorkspaceDef = {
  id: "scenes",
  title: "Scenes",
  icon: Clapperboard,
  component: ScenesWorkspace,
  documentKind: "scene",
  description: "Actors, a set and a script",
  commands: [{ id: "scenes.new", title: "New Scene…", group: "Scenes", icon: Plus, keywords: ["shot", "script", "stage"], run: newSceneDialog }],
};
