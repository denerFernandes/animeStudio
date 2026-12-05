import { type CompiledScene, type RenderFrame, type SceneDoc, compileScene, evaluateScene, validateScene } from "@anime-studio/core";
import { ToonFrame } from "@anime-studio/react";
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import helloJson from "../../../examples/scenes/hello.scene.json";
import { ActionInspector } from "./ActionInspector";
import { type SceneFiles, emptyFiles, loadSceneFiles, missingFiles, sharedAudioContext, sourceFromFiles, sourceFromUrls } from "./scene-assets";
import { deleteActions, duplicateAction, issueActions } from "./scene-model";
import { initialSceneState, loadSceneAutosave, saveSceneAutosave, sceneReducer } from "./scene-store";
import { SceneTimeline } from "./SceneTimeline";

const hello = helloJson as unknown as SceneDoc;

// The bundled example's files, by file name (the scene refers to them by relative path).
const exampleUrls: Record<string, string> = Object.fromEntries(
  Object.entries({
    ...import.meta.glob("../../../examples/scenes/audio/*", { eager: true, query: "?url", import: "default" }),
    ...import.meta.glob("../../../examples/characters/*.toon.json", { eager: true, query: "?url", import: "default" }),
  }).map(([path, url]) => [path.split("/").pop()!, url as string]),
);

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);

function boot() {
  const saved = loadSceneAutosave();
  if (saved && validateScene(saved.doc).ok) return initialSceneState(saved.doc, saved.fileName);
  return initialSceneState(hello, "hello.scene.json");
}

/**
 * The scene workspace: open a `*.scene.json` with its characters, lip sync and audio files, see it
 * played by the engine, and edit its script on the dopesheet. The scene is compiled with
 * `compileScene` and every frame drawn with `evaluateScene` — the renderer's own pipeline — except
 * rigid bodies (`@anime-studio/rigid` is not loaded here: dynamic props stay where their tracks put
 * them).
 */
export function SceneWorkspace({ switcher }: { switcher: ReactNode }) {
  const [state, dispatch] = useReducer(sceneReducer, undefined, boot);
  const [files, setFiles] = useState<SceneFiles>(emptyFiles);
  const [loading, setLoading] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const sceneInput = useRef<HTMLInputElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const { doc } = state;

  // The bundled example loads its files by itself; other scenes ask for them (Open… / Add files…).
  const loadExample = async (d: SceneDoc, current = emptyFiles()) => {
    setLoading(true);
    try {
      setFiles(await loadSceneFiles(d, sourceFromUrls(exampleUrls), current));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void loadExample(stateRef.current.doc);
  }, []);

  useEffect(() => {
    const id = setTimeout(() => saveSceneAutosave(doc, state.fileName), 400);
    return () => clearTimeout(id);
  }, [doc, state.fileName]);

  // Validate, then compile (keeping the last good scene while the script is broken; with none yet,
  // the scene without its failing actions).
  const assets = useMemo(() => ({ characters: files.characters, lipsync: files.lipsync }), [files]);
  const missing = missingFiles(doc, files);
  const validation = useMemo(() => (missing.some((m) => m.startsWith("character")) ? validateScene(doc) : validateScene(doc, assets)), [doc, assets, missing.length]);
  const validationRef = useRef(validation);
  validationRef.current = validation;
  const errors = useMemo(() => new Set(validation.issues.filter((i) => i.severity === "error").flatMap((i) => issueActions(i.path))), [validation]);
  const lastGood = useRef<CompiledScene | null>(null);
  const compiled = useMemo(() => {
    if (missingFiles(doc, files).some((m) => m.startsWith("character"))) return { scene: null, error: "Load the scene's characters to see it (Add files…)." };
    try {
      const scene = compileScene(doc, assets);
      lastGood.current = scene;
      return { scene, error: null as string | null };
    } catch (e) {
      const error = (e as Error).message.split("\n")[0];
      if (!lastGood.current && errors.size) {
        try {
          return { scene: compileScene(deleteActions(doc, [...errors]), assets), error };
        } catch {
          // Fall through: nothing to show.
        }
      }
      return { scene: lastGood.current, error };
    }
  }, [doc, assets, files, errors]);

  // Playback: real time; frames that take longer to draw are skipped. Audio plays along.
  useEffect(() => {
    if (!state.playing) return;
    const scene = compiled.scene;
    let raf = 0;
    let last = performance.now();
    let t = stateRef.current.time >= doc.duration - 1e-3 ? 0 : stateRef.current.time;
    const sources: AudioBufferSourceNode[] = [];
    if (scene) {
      const ctx = sharedAudioContext();
      void ctx.resume();
      for (const ev of scene.audio) {
        const a = files.audio[ev.id];
        if (!a) continue;
        const end = ev.maxDuration !== undefined ? ev.start + ev.maxDuration : ev.start + a.buffer.duration - (ev.trimStart ?? 0);
        if (end <= t) continue;
        const src = ctx.createBufferSource();
        src.buffer = a.buffer;
        src.loop = !!ev.loop;
        const gain = ctx.createGain();
        gain.gain.value = ev.volume;
        src.connect(gain).connect(ctx.destination);
        const delay = Math.max(0, ev.start - t);
        const offset = Math.max(0, t - ev.start) + (ev.trimStart ?? 0);
        src.start(ctx.currentTime + delay, ev.loop ? offset % a.buffer.duration : offset, ev.loop ? undefined : Math.max(0, end - Math.max(t, ev.start)));
        if (ev.loop && ev.maxDuration !== undefined) src.stop(ctx.currentTime + delay + Math.max(0, end - Math.max(t, ev.start)));
        sources.push(src);
      }
    }
    const tick = (now: number) => {
      t += (now - last) / 1000;
      last = now;
      if (t >= doc.duration) {
        dispatch({ type: "time", time: doc.duration });
        dispatch({ type: "playing", playing: false });
        return;
      }
      dispatch({ type: "time", time: t });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      for (const s of sources) {
        try {
          s.stop();
        } catch {
          // Already stopped.
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.playing, compiled.scene]);

  // Keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = stateRef.current;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? "redo" : "undo" });
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        dispatch({ type: "redo" });
        return;
      }
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
        return;
      }
      if (isTyping(e.target)) return;
      if (mod && e.key.toLowerCase() === "d" && s.selection.length === 1) {
        e.preventDefault();
        const r = duplicateAction(s.doc, s.selection[0], s.time);
        dispatch({ type: "edit", doc: r.doc, select: [r.index] });
      } else if (e.key === " ") {
        e.preventDefault();
        dispatch({ type: "playing", playing: !s.playing });
      } else if ((e.key === "Delete" || e.key === "Backspace") && s.selection.length) {
        dispatch({ type: "edit", doc: deleteActions(s.doc, s.selection), select: [] });
      } else if (e.key === "ArrowLeft") dispatch({ type: "time", time: s.time - 1 / s.doc.fps });
      else if (e.key === "ArrowRight") dispatch({ type: "time", time: s.time + 1 / s.doc.fps });
      else if (e.key === "Home") dispatch({ type: "time", time: 0 });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = () => {
    const s = stateRef.current;
    // The same check the panel shows: the schema and script, against the loaded characters.
    const schema = validationRef.current;
    if (!schema.ok && !confirm(`The scene has errors:\n${schema.issues.filter((i) => i.severity === "error").slice(0, 8).map((i) => `${i.path}: ${i.message}`).join("\n")}\n\nSave anyway?`)) return;
    const blob = new Blob([JSON.stringify(s.doc, null, 2) + "\n"], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = s.fileName.endsWith(".scene.json") ? s.fileName : "scene.scene.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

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
    dispatch({ type: "load", doc: r.value, fileName: sceneFile.name });
    setLoading(true);
    try {
      setFiles(await loadSceneFiles(r.value, sourceFromFiles(list)));
    } finally {
      setLoading(false);
    }
  };

  const addFiles = async (list: File[]) => {
    setLoading(true);
    try {
      setFiles(await loadSceneFiles(doc, sourceFromFiles(list), files));
    } finally {
      setLoading(false);
    }
  };

  // Preview size: the stage, keeping the scene's aspect ratio.
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const aspect = doc.width / doc.height;
  const fw = Math.max(1, Math.min(box.w - 24, (box.h - 34) * aspect));
  let frame: RenderFrame | null = null;
  let frameError: string | null = null;
  if (compiled.scene) {
    try {
      frame = evaluateScene(compiled.scene, Math.min(state.time, compiled.scene.duration));
    } catch (e) {
      frameError = (e as Error).message;
    }
  }

  return (
    <div className="editor" onDragOver={(e) => e.preventDefault()} onDrop={(e) => (e.preventDefault(), void open([...e.dataTransfer.files]))}>
      <header className="toolbar">
        <strong className="brand">animeStudio</strong>
        {switcher}
        <span className="sep" />
        <button onClick={() => sceneInput.current?.click()} title="Open a .scene.json together with its characters, cues and audio files">
          Open…
        </button>
        <button onClick={() => filesInput.current?.click()} title="Add characters, cues or audio files the scene refers to">
          Add files…
        </button>
        <button onClick={save} title="Download the .scene.json (Ctrl/Cmd+S)">
          Save
        </button>
        <button
          onClick={() => {
            dispatch({ type: "load", doc: hello, fileName: "hello.scene.json" });
            void loadExample(hello);
          }}
        >
          Example: Hello
        </button>
        <input ref={sceneInput} type="file" multiple accept=".json,.wav,.mp3,.ogg,audio/*,application/json" hidden onChange={(e) => (void open([...(e.target.files ?? [])]), (e.target.value = ""))} />
        <input ref={filesInput} type="file" multiple accept=".json,.wav,.mp3,.ogg,audio/*,application/json" hidden onChange={(e) => (void addFiles([...(e.target.files ?? [])]), (e.target.value = ""))} />
        <span className="sep" />
        <button onClick={() => dispatch({ type: "undo" })} disabled={!state.past.length} title="Undo (Ctrl/Cmd+Z)">
          ↶
        </button>
        <button onClick={() => dispatch({ type: "redo" })} disabled={!state.future.length} title="Redo (Shift+Ctrl/Cmd+Z)">
          ↷
        </button>
        <span className="spacer" />
        <span className="file">
          {state.fileName}
          {loading ? " · loading…" : ""}
        </span>
      </header>

      <aside className="left">
        <div className="outliner">
          <section>
            <header>
              <h3>Actors</h3>
            </header>
            <div className="list">
              {(doc.actors ?? []).map((a) => (
                <div key={a.id} className={state.row === `actor:${a.id}` ? "item selected" : "item"} onClick={() => dispatch({ type: "row", row: `actor:${a.id}` })}>
                  {a.id} <span className="badge">{a.character}</span>
                </div>
              ))}
            </div>
          </section>
          <section>
            <header>
              <h3>Props</h3>
            </header>
            <div className="list">
              {(doc.props ?? []).map((p) => (
                <div key={p.id} className="item">
                  {p.id} {p.body ? <span className="badge">{p.body.type}</span> : null}
                </div>
              ))}
              {!(doc.props ?? []).length ? <div className="item hint">none</div> : null}
            </div>
          </section>
          <section>
            <header>
              <h3>Layers</h3>
            </header>
            <div className="list">
              {(doc.layers ?? []).map((l) => (
                <div key={l.id} className="item">
                  {l.id} <span className="badge">z {l.z ?? 0}</span>
                </div>
              ))}
            </div>
          </section>
          <section>
            <header>
              <h3>Files</h3>
            </header>
            <div className="list">
              {missing.map((m) => (
                <div key={m} className="item error" title="Use Add files… to load it">
                  missing {m}
                </div>
              ))}
              {files.problems.map((p) => (
                <div key={p} className="item error">
                  {p}
                </div>
              ))}
              {!missing.length && !files.problems.length ? <div className="item hint">All referenced files loaded.</div> : null}
            </div>
          </section>
        </div>
      </aside>

      <main className="center">
        <div className="stage scene-stage" ref={stage}>
          {frame ? (
            <div className="scene-frame" style={{ width: fw }}>
              <ToonFrame frame={frame} width={fw} />
            </div>
          ) : null}
          <div className="stage-hint">
            {compiled.error || frameError ? <span className="error">{compiled.error ?? frameError}</span> : "Preview: the engine's frames · Space plays · ←/→ step a frame · rigid bodies are not simulated here"}
          </div>
        </div>
        <SceneTimeline state={state} dispatch={dispatch} files={files} errors={errors} />
      </main>

      <aside className="right">
        <div className="inspector">
          <ActionInspector state={state} dispatch={dispatch} files={files} issues={validation.issues} />
          <div className={validation.ok ? "validation ok" : "validation"}>
            <h4>Validation</h4>
            {validation.issues.length === 0 ? <span>✓ Valid</span> : null}
            {validation.issues.map((i, k) => {
              const at = issueActions(i.path);
              return (
                <div key={k} className={`${i.severity}${at.length ? " clickable" : ""}`} onClick={() => at.length && dispatch({ type: "select", selection: at })}>
                  {i.severity === "error" ? "✗" : "!"} {i.path}: {i.message}
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
