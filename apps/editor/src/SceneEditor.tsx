import { type SceneDoc, type ValidationResult, validateScene } from "@anime-studio/core";
import { type ReactNode, useEffect, useRef, useState } from "react";
import helloJson from "../../../examples/scenes/hello.scene.json";
import { downloadJson } from "./download";
import { type SceneFiles, emptyFiles, loadSceneFiles, sourceFromFiles, sourceFromUrls } from "./scene-assets";
import { loadSceneAutosave, saveSceneAutosave } from "./scene-store";
import { SceneWorkspace } from "./SceneWorkspace";

const hello = helloJson as unknown as SceneDoc;

// The bundled example's files, by file name (the scene refers to them by relative path).
const exampleUrls: Record<string, string> = Object.fromEntries(
  Object.entries({
    ...import.meta.glob("../../../examples/scenes/audio/*", { eager: true, query: "?url", import: "default" }),
    ...import.meta.glob("../../../examples/characters/*.toon.json", { eager: true, query: "?url", import: "default" }),
  }).map(([path, url]) => [path.split("/").pop()!, url as string]),
);

/** The scene's validation as the workspace shows it: against the loaded characters once they all are. */
function validationOf(doc: SceneDoc, files: SceneFiles): ValidationResult<SceneDoc> {
  const missingChars = Object.keys(doc.characters ?? {}).some((id) => !files.characters[id]);
  return missingChars ? validateScene(doc) : validateScene(doc, { characters: files.characters, lipsync: files.lipsync });
}

function boot(): { doc: SceneDoc; fileName: string } {
  const saved = loadSceneAutosave();
  if (saved && validateScene(saved.doc).ok) return saved;
  return { doc: hello, fileName: "hello.scene.json" };
}

/**
 * The scene workspace with the browser's files: Open… takes a `*.scene.json` with the files it
 * refers to, Add files… adds the missing ones, Save downloads (validated), autosave to the browser.
 */
export function SceneEditor({ switcher }: { switcher: ReactNode }) {
  const [file, setFile] = useState(boot);
  const [files, setFiles] = useState<SceneFiles>(emptyFiles);
  const [loading, setLoading] = useState(false);
  const sceneInput = useRef<HTMLInputElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const fileRef = useRef(file);
  fileRef.current = file;

  const withLoading = async (job: () => Promise<SceneFiles>) => {
    setLoading(true);
    try {
      setFiles(await job());
    } finally {
      setLoading(false);
    }
  };

  // The bundled example loads its files by itself; other scenes ask for them (Open… / Add files…).
  const loadExample = (d: SceneDoc) => withLoading(() => loadSceneFiles(d, sourceFromUrls(exampleUrls)));
  useEffect(() => {
    void loadExample(fileRef.current.doc);
  }, []);

  useEffect(() => {
    const id = setTimeout(() => saveSceneAutosave(file.doc, file.fileName), 400);
    return () => clearTimeout(id);
  }, [file]);

  const open = async (list: File[]) => {
    const sceneFile = list.find((f) => f.name.endsWith(".scene.json")) ?? list.find((f) => f.name.endsWith(".json") && !f.name.endsWith(".toon.json") && !f.name.endsWith(".cues.json"));
    if (!sceneFile) return alert("Pick a .scene.json (with its .toon.json, .cues.json and audio files).");
    let parsed: unknown;
    try {
      parsed = JSON.parse(await sceneFile.text());
    } catch (e) {
      return alert((e as Error).message);
    }
    const r = validateScene(parsed);
    if (!r.ok) return alert(`Invalid scene:\n${r.issues.map((i) => `${i.path}: ${i.message}`).join("\n")}`);
    setFile({ doc: r.value, fileName: sceneFile.name });
    await withLoading(() => loadSceneFiles(r.value, sourceFromFiles(list)));
  };

  const addFiles = (list: File[]) => withLoading(() => loadSceneFiles(fileRef.current.doc, sourceFromFiles(list), files));

  // Validated first: the same check the panel shows (the schema and script, against the loaded characters).
  const save = (doc: SceneDoc, schema: ValidationResult<SceneDoc>) => {
    if (!schema.ok && !confirm(`The scene has errors:\n${schema.issues.filter((i) => i.severity === "error").slice(0, 8).map((i) => `${i.path}: ${i.message}`).join("\n")}\n\nSave anyway?`)) return;
    downloadJson(doc, file.fileName.endsWith(".scene.json") ? file.fileName : "scene.scene.json");
  };

  const toolbar = (
    <>
      <strong className="brand">animeStudio</strong>
      {switcher}
      <span className="sep" />
      <button onClick={() => sceneInput.current?.click()} title="Open a .scene.json together with its characters, cues and audio files">
        Open…
      </button>
      <button onClick={() => filesInput.current?.click()} title="Add characters, cues or audio files the scene refers to">
        Add files…
      </button>
      <button onClick={() => save(fileRef.current.doc, validationOf(fileRef.current.doc, files))} title="Download the .scene.json (Ctrl/Cmd+S)">
        Save
      </button>
      <button
        onClick={() => {
          setFile({ doc: hello, fileName: "hello.scene.json" });
          void loadExample(hello);
        }}
      >
        Example: Hello
      </button>
      <input ref={sceneInput} type="file" multiple accept=".json,.wav,.mp3,.ogg,audio/*,application/json" hidden onChange={(e) => (void open([...(e.target.files ?? [])]), (e.target.value = ""))} />
      <input ref={filesInput} type="file" multiple accept=".json,.wav,.mp3,.ogg,audio/*,application/json" hidden onChange={(e) => (void addFiles([...(e.target.files ?? [])]), (e.target.value = ""))} />
    </>
  );

  return (
    <SceneWorkspace
      doc={file.doc}
      fileName={file.fileName}
      files={files}
      loading={loading}
      onChange={(doc) => setFile((f) => ({ ...f, doc }))}
      onSave={save}
      toolbar={toolbar}
      onDropFiles={(list) => void open(list)}
    />
  );
}
