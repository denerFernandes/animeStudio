import { type ToonDoc, validateToon } from "@anime-studio/core";
import { type ReactNode, useEffect, useRef, useState } from "react";
import pipJson from "../../../examples/characters/pip.toon.json";
import { CharacterWorkspace } from "./CharacterWorkspace";
import { blankToon } from "./doc";
import { downloadJson } from "./download";
import { SceneEditor } from "./SceneEditor";
import { loadAutosave, saveAutosave } from "./store";

const pip = pipJson as unknown as ToonDoc;

function boot(): { doc: ToonDoc; fileName: string } {
  const saved = loadAutosave();
  if (saved && validateToon(saved.doc).ok) return saved;
  return { doc: pip, fileName: "pip.toon.json" };
}

type Workspace = "character" | "scene";
const WORKSPACE_KEY = "animestudio.editor.workspace";

/** The browser editor: a character workspace (rig and clips) and a scene workspace (dopesheet of a scene's script). */
export function App() {
  const [workspace, setWorkspace] = useState<Workspace>(() => (localStorage.getItem(WORKSPACE_KEY) === "scene" ? "scene" : "character"));
  useEffect(() => localStorage.setItem(WORKSPACE_KEY, workspace), [workspace]);
  const switcher = (
    <div className="segmented">
      <button className={workspace === "character" ? "on" : ""} onClick={() => setWorkspace("character")} title="Edit a character: rig and clips">
        Character
      </button>
      <button className={workspace === "scene" ? "on" : ""} onClick={() => setWorkspace("scene")} title="Edit a scene: script actions on a dopesheet">
        Scene
      </button>
    </div>
  );
  return workspace === "scene" ? <SceneEditor switcher={switcher} /> : <CharacterEditor switcher={switcher} />;
}

/** The character workspace with the browser's files: open (picker or drop), save (download), autosave to the browser. */
function CharacterEditor({ switcher }: { switcher: ReactNode }) {
  const [file, setFile] = useState(boot);
  const fileInput = useRef<HTMLInputElement>(null);

  // Autosave (debounced).
  useEffect(() => {
    const id = setTimeout(() => saveAutosave(file.doc, file.fileName), 400);
    return () => clearTimeout(id);
  }, [file]);

  const openText = (text: string, name: string) => {
    try {
      const r = validateToon(JSON.parse(text));
      if (!r.ok) return alert(`Invalid character:\n${r.issues.map((i) => `${i.path}: ${i.message}`).join("\n")}`);
      setFile({ doc: r.value, fileName: name });
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const save = (doc: ToonDoc) => downloadJson(doc, file.fileName.endsWith(".toon.json") ? file.fileName : `${doc.name}.toon.json`);

  const toolbar = (
    <>
      <strong className="brand">animeStudio</strong>
      {switcher}
      <span className="sep" />
      <button onClick={() => confirm("Start a new character? Unsaved changes stay in undo history.") && setFile({ doc: blankToon(), fileName: "character.toon.json" })}>New</button>
      <button onClick={() => fileInput.current?.click()}>Open…</button>
      <button onClick={() => save(file.doc)} title="Download .toon.json (Ctrl/Cmd+S)">
        Save
      </button>
      <button onClick={() => setFile({ doc: pip, fileName: "pip.toon.json" })}>Example: Pip</button>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) openText(await f.text(), f.name);
          e.target.value = "";
        }}
      />
    </>
  );

  return (
    <CharacterWorkspace
      doc={file.doc}
      fileName={file.fileName}
      onChange={(doc) => setFile((f) => ({ ...f, doc }))}
      onSave={save}
      toolbar={toolbar}
      onDropFiles={async (files) => {
        const f = files[0];
        if (f) openText(await f.text(), f.name);
      }}
    />
  );
}
