import type { SceneDoc } from "@anime-studio/core";
import { type SceneFiles, emptyFiles, missingRefs } from "@anime-studio/editor/scene-assets";
import { SceneWorkspace, type SceneWorkspaceApi } from "@anime-studio/editor/SceneWorkspace";
import { ArrowLeft, AudioLines, Camera, Clapperboard, FileWarning, FlipHorizontal2, Frame, Layers, MousePointer2, Music, Save, Unlink, UserPlus } from "lucide-react";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { openItem, saveDocument } from "../../app/actions";
import { type Command, useCommands } from "../../app/commands";
import { itemOfFile } from "../../project/project";
import { isDirty, projectStore, useProject } from "../../project/store";
import { Menu, type MenuItem } from "../../ui/Menu";
import { toastError } from "../../ui/Toast";
import { applySetTo, detachSet, importAudio, showList, useScenesUi } from "./actions";
import { loadProjectSceneFiles, sceneDependencies } from "./files";

const ICON = { size: 13, strokeWidth: 1.75, "aria-hidden": true, style: { verticalAlign: "-2px", marginRight: 4 } } as const;

const run = (title: string, f: () => Promise<unknown> | unknown) => () => void Promise.resolve().then(f).catch((e) => toastError(title, e));

/**
 * The scene's files from the project folder, reloaded when the scene's references change, when an
 * open character it uses is edited, and after any save (the store's revision).
 */
function useSceneFiles(file: string, doc: SceneDoc): { files: SceneFiles; loading: boolean } {
  const refsKey = JSON.stringify([doc.characters ?? {}, doc.lipsync ?? {}, doc.audio ?? {}]);
  const deps = useMemo(() => sceneDependencies(doc, file), [refsKey, file]); // eslint-disable-line react-hooks/exhaustive-deps
  // Edits of open documents the scene uses (a character being rigged in its own tab).
  const openKey = useProject((s) => deps.map((f) => s.docs[f]?.editedAt ?? -1).join(","));
  const revision = useProject((s) => s.revision);
  const [files, setFiles] = useState<SceneFiles>(emptyFiles);
  const [loading, setLoading] = useState(true);
  const loadedKey = useRef<string | null>(null);
  const docRef = useRef(doc);
  docRef.current = doc;
  useEffect(() => {
    let alive = true;
    // A spinner only when the references change: reloads after saves are quiet.
    const key = `${file}\u0000${refsKey}`;
    if (loadedKey.current !== key) setLoading(true);
    const id = setTimeout(() => {
      const s = projectStore().getState();
      if (!s.dir) return;
      const open = Object.fromEntries(Object.values(s.docs).map((d) => [d.file, d.doc]));
      loadProjectSceneFiles({ host: s.host, dir: s.dir, open }, file, docRef.current)
        .then((f) => {
          if (!alive) return;
          setFiles(f);
          loadedKey.current = key;
        })
        .catch((e: unknown) => alive && setFiles({ ...emptyFiles(), problems: [e instanceof Error ? e.message : String(e)] }))
        .finally(() => alive && setLoading(false));
    }, 120);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [file, refsKey, revision, openKey]);
  return { files, loading };
}

/** The project's scenes as a picker in the toolbar: switching opens that scene's document. */
function ScenePicker({ file }: { file: string }) {
  const scenes = useProject((s) => s.manifest?.scenes ?? []);
  const current = scenes.find((c) => c.file === file);
  return (
    <select className="character-picker" aria-label="Scene" value={current?.id ?? ""} onChange={(e) => void openItem("scenes", e.target.value).catch((err) => toastError("Could not open the scene", err))}>
      {current ? null : <option value="">{file}</option>}
      {scenes.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

function setMenu(file: string, current: string | undefined): MenuItem[] {
  const m = projectStore().getState().manifest;
  const sets = m?.sets ?? [];
  const items: MenuItem[] = sets.map((s) => ({
    label: s.id === current ? `Re-apply ${s.name}` : `Apply ${s.name}`,
    icon: Layers,
    checked: s.id === current ? true : undefined,
    onSelect: run("Could not apply the set", () => applySetTo(file, s.id)),
  }));
  if (!items.length) items.push({ label: "No sets in the project", disabled: true, onSelect: () => {} });
  items.push("separator", { label: "Detach Set", icon: Unlink, disabled: !current, onSelect: run("Could not detach the set", () => detachSet(file)) });
  return items;
}

/** Commands while a scene is being edited (palette, shortcuts). */
function useSceneCommands(file: string, api: RefObject<SceneWorkspaceApi | null>) {
  const sets = useProject(useShallow((s) => (s.manifest?.sets ?? []).map((x) => `${x.id}\u0000${x.name}`)));
  useCommands((): Command[] => {
    const group = "Scene";
    const list: Command[] = [
      { id: "scenes.showList", title: "Show All Scenes", group, icon: Clapperboard, run: showList },
      { id: "scenes.addActor", title: "Add Actors from the Cast…", group, shortcut: "Shift+A", icon: UserPlus, keywords: ["character", "cast", "actor"], run: () => useScenesUi.setState({ castFor: file }) },
      { id: "scenes.importAudio", title: "Import Audio…", group, icon: Music, keywords: ["sound", "voice", "lip sync", "wav", "mp3"], run: run("Could not import the audio", () => importAudio(file)) },
      { id: "scenes.detachSet", title: "Detach Set", group, icon: Unlink, run: run("Could not detach the set", () => detachSet(file)) },
      { id: "scenes.keyCamera", title: "Key Camera Here", group, shortcut: "K", icon: Camera, keywords: ["camera", "move", "keyframe"], run: () => api.current?.keyCamera() },
      { id: "scenes.toolPlace", title: "Place Tool", group, shortcut: "V", icon: MousePointer2, keywords: ["select", "move", "drag"], run: () => api.current?.setTool("select") },
      { id: "scenes.toolCamera", title: "Camera Tool", group, shortcut: "C", icon: Frame, keywords: ["frame", "zoom", "world"], run: () => api.current?.setTool("camera") },
      { id: "scenes.flip", title: "Flip Selected", group, shortcut: "H", icon: FlipHorizontal2, run: () => api.current?.flipSelected() },
      { id: "scenes.guideWide", title: "Toggle 16:9 Guide", group, keywords: ["safe", "crop"], run: () => api.current?.toggleGuide("wide") },
      { id: "scenes.guideTall", title: "Toggle 9:16 Guide", group, keywords: ["safe", "crop", "vertical", "shorts"], run: () => api.current?.toggleGuide("tall") },
      { id: "scenes.guideSafe", title: "Toggle Safe Areas", group, keywords: ["title safe", "action safe"], run: () => api.current?.toggleGuide("safe") },
    ];
    for (const s of sets) {
      const [id, name] = s.split("\u0000");
      list.push({ id: `scenes.applySet.${id}`, title: `Apply Set: ${name}`, group, icon: Layers, run: run("Could not apply the set", () => applySetTo(file, id)) });
    }
    return list;
  }, [file, sets.join("|")]);
}

/**
 * The scene editor: the browser editor's Scene workspace on the project's document, with its
 * files read from the project folder, and the project's parts — the cast (add actors), the sets
 * (apply / detach), audio import, the scene list — in its toolbar and outliner.
 */
export function SceneEditor({ file }: { file: string }) {
  const d = useProject((s) => s.docs[file]);
  const entrySet = useProject((s) => (s.manifest ? ((itemOfFile(s.manifest, file)?.item as { set?: string } | undefined)?.set ?? undefined) : undefined));
  const setName = useProject((s) => (entrySet ? (s.manifest?.sets.find((x) => x.id === entrySet)?.name ?? entrySet) : null));
  const doc = d?.doc as SceneDoc;
  const { files, loading } = useSceneFiles(file, doc);
  const api = useRef<SceneWorkspaceApi | null>(null);
  useSceneCommands(file, api);
  if (!d) return null;
  const store = projectStore().getState();
  const dirty = isDirty(d);
  const missing = loading ? [] : missingRefs(doc, files);
  return (
    <div className="editor-host scenes-editor">
      <SceneWorkspace
        key={file}
        doc={doc}
        fileName={file}
        files={files}
        loading={loading}
        apiRef={api}
        onChange={(next, gesture) => projectStore().getState().edit(file, next, gesture)}
        history={{
          canUndo: d.past.length > 0,
          canRedo: d.future.length > 0,
          undo: () => store.undo(file),
          redo: () => store.redo(file),
          endGesture: () => projectStore().getState().endGesture(file),
        }}
        shortcuts="workspace"
        onAddActor={() => useScenesUi.setState({ castFor: file })}
        onResolveMissing={(ref) => useScenesUi.setState({ fix: { file, ref } })}
        toolbar={
          <>
            <button onClick={showList} title="All scenes">
              <ArrowLeft {...ICON} />
              Scenes
            </button>
            <ScenePicker file={file} />
            <Menu items={() => setMenu(file, entrySet)} label="Set">
              <button title="Apply, re-apply or detach a set">
                <Layers {...ICON} />
                {setName ? `Set: ${setName}` : "Set…"}
              </button>
            </Menu>
            <button onClick={() => useScenesUi.setState({ castFor: file })} title="Add actors from the cast (Shift+A)">
              <UserPlus {...ICON} />
              Add Actor
            </button>
            <button onClick={run("Could not import the audio", () => importAudio(file))} title="Import wav / mp3 / ogg (and .cues.json lip sync) into audio/ and add it to the scene">
              <AudioLines {...ICON} />
              Import Audio
            </button>
            {missing.length ? (
              <button className="scenes-missing" onClick={() => useScenesUi.setState({ fix: { file, ref: missing[0] } })} title="Files the scene refers to that are not in the project: fix them one by one">
                <FileWarning {...ICON} />
                {missing.length} missing
              </button>
            ) : null}
            <button onClick={() => void saveDocument(file).catch((e) => toastError("Could not save", e))} disabled={!dirty} title="Save (Ctrl/Cmd+S)">
              <Save {...ICON} />
              Save
            </button>
          </>
        }
      />
    </div>
  );
}
