import { FilePlus2, FileUp, PersonStanding, Plus, Users } from "lucide-react";
import { type DragEvent, useEffect, useRef, useState } from "react";
import { newItemDialog } from "../../app/actions";
import { setWorkspace } from "../../app/settings";
import type { WorkspaceDef } from "../../app/workspaces";
import type { Command } from "../../app/commands";
import { projectStore, useProject } from "../../project/store";
import { dialogs } from "../../ui/Dialog";
import { toastError } from "../../ui/Toast";
import { type ImportFile, importDialog, importFiles, newCharacter } from "./actions";
import { CastDetail } from "./CastDetail";
import { CastGrid } from "./CastGrid";
import { BUILDER_ICON, BuilderPicker, LookEditorDialog } from "./LookEditor";
import { BUILDER_DESCS, BUILDER_ORDER } from "./looks";
import { showDetail, useCastUi } from "./state";
import "./cast.css";

/**
 * Cast: the project's characters as a grid of cards with engine thumbnails; new characters from
 * the kit builders through a look form with a live preview; imports (.toon.json, SVG, PSD / PSB /
 * ORA) by file picker or drop; a detail view with the clips playing, the turnaround, role, tags,
 * notes, palette and where each one is used.
 */
function CastWorkspace() {
  const detail = useCastUi((s) => s.detail);
  const dir = useProject((s) => s.dir);
  const exists = useProject((s) => !!detail && !!s.manifest?.cast.some((c) => c.id === detail));
  const [dropping, setDropping] = useState(false);
  const depth = useRef(0);

  // A new project starts on the grid with nothing selected.
  useEffect(() => useCastUi.setState({ detail: null, selected: [], anchor: null }), [dir]);
  // A renamed or deleted member's detail closes.
  useEffect(() => {
    if (detail && !exists) showDetail(null);
  }, [detail, exists]);

  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");
  return (
    <div
      className="cast"
      onDragEnter={(e) => {
        if (!hasFiles(e)) return;
        depth.current++;
        setDropping(true);
      }}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(e) => {
        if (!hasFiles(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setDropping(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setDropping(false);
        const list = [...e.dataTransfer.files];
        void (async () => {
          const files: ImportFile[] = [];
          for (const f of list) files.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
          await importFiles(files);
        })().catch((err) => toastError("Could not import", err));
      }}
    >
      {detail && exists ? <CastDetail id={detail} /> : <CastGrid />}
      <BuilderPicker />
      <LookEditorDialog />
      {dropping ? (
        <div className="cast-drop" aria-hidden>
          <div className="cast-drop-card">
            <FileUp size={22} strokeWidth={1.6} />
            <strong>Drop to import</strong>
            <span className="faint">.toon.json characters · SVG · PSD, PSB and ORA drawings</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const hasProject = () => projectStore().getState().dir !== null;

/** Asks which cast member to show in detail. */
async function chooseMember(): Promise<void> {
  const cast = projectStore().getState().manifest?.cast ?? [];
  if (!cast.length) return void newCharacter();
  const id = await dialogs.choose({ title: "Show a cast member", message: "Its preview, clips, turnaround, details and palette.", choices: [{ id: "", label: "Cancel" }, ...cast.map((c) => ({ id: c.id, label: c.name, variant: "secondary" as const }))] });
  if (!id) return;
  setWorkspace("cast");
  showDetail(id);
}

const builderCommands: Command[] = BUILDER_ORDER.map((b) => ({
  id: `cast.new.${b}`,
  title: `New ${BUILDER_DESCS[b].label} Character…`,
  group: "Cast",
  icon: BUILDER_ICON[b],
  keywords: ["add", "kit", "builder", BUILDER_DESCS[b].fn, b],
  enabled: hasProject,
  run: () => newCharacter(b),
}));

export const workspace: WorkspaceDef = {
  id: "cast",
  title: "Cast",
  icon: Users,
  component: CastWorkspace,
  description: "The project's characters",
  commands: [
    { id: "cast.new", title: "New Character…", group: "Cast", icon: Plus, shortcut: "Mod+Shift+C", keywords: ["add", "kit", "builder", "look"], enabled: hasProject, run: () => newCharacter() },
    ...builderCommands,
    { id: "cast.newBlank", title: "New Blank Rig…", group: "Cast", icon: FilePlus2, keywords: ["add", "rig", "blank", "character"], enabled: hasProject, run: async () => void (await newItemDialog("cast")) },
    { id: "cast.import", title: "Import Characters…", group: "Cast", icon: FileUp, shortcut: "Mod+I", keywords: ["toon.json", "svg", "psd", "psb", "ora", "drawing"], enabled: hasProject, run: importDialog },
    { id: "cast.show", title: "Show Cast Member…", group: "Cast", icon: PersonStanding, keywords: ["detail", "turnaround", "go to", "character"], enabled: hasProject, run: chooseMember },
  ],
};
