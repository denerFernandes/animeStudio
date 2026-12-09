import { type CompiledScene, type RenderFrame, type SceneDoc, type ValidationResult, cameraAt, compileScene, evaluateScene, validateScene } from "@anime-studio/core";
import { ToonFrame } from "@anime-studio/react";
import { type ReactNode, type Ref, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { ActionInspector } from "./ActionInspector";
import { type DocumentHistory, type WorkspaceShortcuts, useDocumentBinding } from "./binding";
import { dialogs } from "./dialogs";
import { useRigidBake } from "./rigid-preview";
import { type MissingRef, type SceneFiles, missingFiles, missingRefs, sharedAudioContext } from "./scene-assets";
import { deleteActions, duplicateAction, issueActions } from "./scene-model";
import { initialSceneState, sceneReducer } from "./scene-store";
import { SceneTimeline } from "./SceneTimeline";
import { type StageGuides, StageOverlay, type StageTool, governedFraming } from "./StageOverlay";
import { type Framing, type StageItem, actorActionCount, cameraGovernor, flipItem, framingRect, keyCamera, moveItem, nudgeStep, removeActor, sameItem, worldFraming, worldViewDoc } from "./stage-model";

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);

export interface SceneWorkspaceProps {
  /** The scene being edited. */
  doc: SceneDoc;
  /** Shown at the right of the toolbar. */
  fileName: string;
  /** The characters, lip sync and audio the scene refers to, loaded by the parent (`loadSceneFiles`). */
  files: SceneFiles;
  /** The parent is loading files (shown next to the file name). */
  loading?: boolean;
  /** Every change of the document, with the drag gesture that made it. */
  onChange(doc: SceneDoc, gesture: string | null): void;
  /** Ctrl/Cmd+S (when `shortcuts` is `"all"`), with the scene's validation against the loaded characters. */
  onSave?(doc: SceneDoc, validation: ValidationResult<SceneDoc>): void;
  /** The parent's undo history for this document; without it the workspace keeps its own. */
  history?: DocumentHistory;
  /** Items at the left of the toolbar (the browser editor's brand, switcher and file buttons). */
  toolbar?: ReactNode;
  /** Files dropped on the workspace. */
  onDropFiles?(files: File[]): void;
  /** Default `"all"`. */
  shortcuts?: WorkspaceShortcuts;
  /** Shows "+" on the Actors list (an app that knows the cast picks who to add). */
  onAddActor?(): void;
  /** Missing files in the Files list become buttons that call this (an app that can find or pick the file). */
  onResolveMissing?(ref: MissingRef): void;
  /** Commands an embedding app can run (its command palette). */
  apiRef?: Ref<SceneWorkspaceApi>;
}

/** What an embedding app can do to the workspace from outside (palette commands). */
export interface SceneWorkspaceApi {
  /** Writes a `camera` move at the playhead from the current framing (and switches to the camera tool). */
  keyCamera(): void;
  setTool(tool: StageTool): void;
  toggleGuide(guide: keyof StageGuides): void;
  /** Flips the actor, prop or layer selected on the stage. */
  flipSelected(): void;
}

const GUIDES_KEY = "animestudio.editor.scene.guides";
function loadGuides(): StageGuides {
  try {
    return { wide: false, tall: false, safe: false, ...(JSON.parse(localStorage.getItem(GUIDES_KEY) ?? "{}") as Partial<StageGuides>) };
  } catch {
    return { wide: false, tall: false, safe: false };
  }
}

/**
 * The scene workspace: a `*.scene.json` played by the engine, its script edited on the dopesheet,
 * its actors, props, layers and camera placed on the stage. The scene is compiled with
 * `compileScene`, its rigid bodies baked by `@anime-studio/rigid` (loaded on demand), and every
 * frame drawn with `evaluateScene` — the renderer's own pipeline. The document and its files come
 * from the parent.
 */
export function SceneWorkspace(props: SceneWorkspaceProps) {
  const { files, fileName, toolbar, loading = false, shortcuts = "all", onAddActor, onResolveMissing } = props;
  const [state, rawDispatch] = useReducer(sceneReducer, undefined, () => initialSceneState(props.doc, fileName));
  const binding = useDocumentBinding({ state, dispatch: rawDispatch, doc: props.doc, fileName, onChange: props.onChange, history: props.history });
  const { dispatch } = binding;
  const stateRef = useRef(state);
  stateRef.current = state;
  const propsRef = useRef(props);
  propsRef.current = props;
  const bindingRef = useRef(binding);
  bindingRef.current = binding;
  const { doc } = state;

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
    // While the parent is still reading the scene's files nothing is missing yet: say nothing.
    if (missingFiles(doc, files).some((m) => m.startsWith("character"))) return { scene: null, error: loading ? null : "Load the scene's characters to see it (Add files…)." };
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
  }, [doc, assets, files, errors, loading]);
  const rigid = useRigidBake(compiled.scene);
  const real = rigid.scene;

  // The stage: tools, guides, and the world view the camera tool draws (the scene seen from
  // outside its camera, framed to show the camera's frame).
  const [tool, setToolState] = useState<StageTool>("select");
  const [guides, setGuides] = useState<StageGuides>(loadGuides);
  const [world, setWorld] = useState<Framing | null>(null);
  const fitWorld = () => {
    const s = stateRef.current;
    const f = governedFraming(s.doc, real, cameraGovernor(s.doc, s.time), s.time);
    const rects = [framingRect(s.doc, f)];
    if (real) {
      const c = cameraAt(real, Math.min(s.time, real.duration));
      rects.push(framingRect(s.doc, c));
    }
    setWorld(worldFraming(s.doc, rects, 0.12));
  };
  const setTool = (next: StageTool) => {
    setToolState(next);
    if (next === "camera") fitWorld();
  };
  const worldCompiled = useMemo(() => {
    if (tool !== "camera" || !world || !compiled.scene) return null;
    try {
      return compileScene(worldViewDoc(doc, world), assets);
    } catch {
      return null;
    }
  }, [tool, world, doc, assets, compiled.scene]);
  const worldRigid = useRigidBake(worldCompiled);
  const shown = tool === "camera" && worldRigid.scene ? worldRigid.scene : real;

  // Playback: real time; frames that take longer to draw are skipped. Audio plays along.
  useEffect(() => {
    if (!state.playing) return;
    const scene = real;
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

  // Stage commands (keys and the embedding app's palette).
  const keyCameraHere = () => {
    const s = stateRef.current;
    const scene = realRef.current;
    const c = scene ? cameraAt(scene, Math.min(s.time, scene.duration)) : { x: s.doc.width / 2, y: s.doc.height / 2, zoom: 1 };
    const r = keyCamera(s.doc, s.time, { x: c.x, y: c.y, zoom: c.zoom });
    dispatch({ type: "edit", doc: r.doc, select: [r.index] });
    dispatch({ type: "select", selection: [r.index], row: "camera" });
    if (toolRef.current !== "camera") setTool("camera");
  };
  const toggleGuide = (g: keyof StageGuides) =>
    setGuides((cur) => {
      const next = { ...cur, [g]: !cur[g] };
      try {
        localStorage.setItem(GUIDES_KEY, JSON.stringify(next));
      } catch {
        // Best-effort, like every UI preference.
      }
      return next;
    });
  const flipSelected = () => {
    const s = stateRef.current;
    if (s.item) dispatch({ type: "edit", doc: flipItem(s.doc, s.item) });
  };
  const realRef = useRef(real);
  realRef.current = real;
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const stageCommands = useRef({ keyCameraHere, setTool, toggleGuide, flipSelected });
  stageCommands.current = { keyCameraHere, setTool, toggleGuide, flipSelected };
  useImperativeHandle(
    props.apiRef,
    () => ({
      keyCamera: () => stageCommands.current.keyCameraHere(),
      setTool: (t) => stageCommands.current.setTool(t),
      toggleGuide: (g) => stageCommands.current.toggleGuide(g),
      flipSelected: () => stageCommands.current.flipSelected(),
    }),
    [],
  );

  const removeActorAsk = async (id: string) => {
    const n = actorActionCount(stateRef.current.doc, id);
    if (!(await dialogs.confirm(`Remove the actor "${id}"${n ? ` and its ${n} script action${n === 1 ? "" : "s"}` : ""}?`))) return;
    const s = stateRef.current;
    dispatch({ type: "edit", doc: removeActor(s.doc, id), select: [] });
  };

  // Keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const s = stateRef.current;
      const mod = e.metaKey || e.ctrlKey;
      if (shortcuts === "all") {
        if (mod && e.key.toLowerCase() === "z") {
          e.preventDefault();
          if (e.shiftKey) bindingRef.current.redo();
          else bindingRef.current.undo();
          return;
        }
        if (mod && e.key.toLowerCase() === "y") {
          e.preventDefault();
          bindingRef.current.redo();
          return;
        }
        if (mod && e.key.toLowerCase() === "s") {
          e.preventDefault();
          propsRef.current.onSave?.(s.doc, validationRef.current);
          return;
        }
      }
      if (isTyping(e.target)) return;
      const cmd = stageCommands.current;
      if (!mod && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "v") return void (e.preventDefault(), cmd.setTool("select"));
        if (k === "c") return void (e.preventDefault(), cmd.setTool("camera"));
        if (k === "k") return void (e.preventDefault(), cmd.keyCameraHere());
        if (k === "h" && s.item) return void (e.preventDefault(), cmd.flipSelected());
      }
      if (e.key === "Escape" && s.item) return void (e.preventDefault(), dispatch({ type: "item", item: null }));
      // Arrows nudge the stage selection (Shift: 10 px) while nothing on the dopesheet is selected.
      if (s.item && !s.playing && !s.selection.length && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        const step = nudgeStep(e.shiftKey);
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        dispatch({ type: "edit", doc: moveItem(s.doc, s.item, dx, dy, { free: true }), gesture: `nudge-${s.item.kind}-${s.item.id}` });
        return;
      }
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
  }, [dispatch, shortcuts]);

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
  const fw = Math.max(1, Math.min(box.w - 24, (box.h - 80) * aspect));
  let frame: RenderFrame | null = null;
  let frameError: string | null = null;
  if (shown) {
    try {
      frame = evaluateScene(shown, Math.min(state.time, shown.duration));
    } catch (e) {
      frameError = (e as Error).message;
    }
  }

  const isItem = (kind: StageItem["kind"], id: string) => sameItem(state.item, { kind, id });
  const selectItem = (item: StageItem) => dispatch({ type: "item", item });

  return (
    <div
      className="editor"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        if (!props.onDropFiles) return;
        e.preventDefault();
        props.onDropFiles([...e.dataTransfer.files]);
      }}
    >
      <header className="toolbar">
        {toolbar}
        {toolbar ? <span className="sep" /> : null}
        <button onClick={binding.undo} disabled={!binding.canUndo} title="Undo (Ctrl/Cmd+Z)" aria-label="Undo">
          ↶
        </button>
        <button onClick={binding.redo} disabled={!binding.canRedo} title="Redo (Shift+Ctrl/Cmd+Z)" aria-label="Redo">
          ↷
        </button>
        <span className="spacer" />
        <span className="file">
          {fileName}
          {loading ? " · loading…" : ""}
        </span>
      </header>

      <aside className="left">
        <div className="outliner">
          <section>
            <header>
              <h3>Actors</h3>
              {onAddActor ? (
                <div className="buttons">
                  <button onClick={onAddActor} title="Add an actor">
                    + Add
                  </button>
                </div>
              ) : null}
            </header>
            <div className="list">
              {(doc.actors ?? []).map((a) => (
                <div
                  key={a.id}
                  className={state.row === `actor:${a.id}` || isItem("actor", a.id) ? "item selected" : "item"}
                  onClick={() => (dispatch({ type: "row", row: `actor:${a.id}` }), selectItem({ kind: "actor", id: a.id }))}
                >
                  <span className="item-name">{a.id}</span> <span className="badge">{a.character}</span>
                  <button
                    className="icon row-remove"
                    title={`Remove ${a.id} (and its script actions)`}
                    aria-label={`Remove ${a.id}`}
                    onClick={(e) => (e.stopPropagation(), void removeActorAsk(a.id))}
                  >
                    ×
                  </button>
                </div>
              ))}
              {!(doc.actors ?? []).length ? <div className="item hint">{onAddActor ? "No actors: + Add puts one on the ground." : "none"}</div> : null}
            </div>
          </section>
          <section>
            <header>
              <h3>Props</h3>
            </header>
            <div className="list">
              {(doc.props ?? []).map((p) => (
                <div key={p.id} className={isItem("prop", p.id) ? "item selected" : "item"} onClick={() => selectItem({ kind: "prop", id: p.id })}>
                  <span className="item-name">{p.id}</span> {p.body ? <span className="badge">{p.body.type}</span> : null}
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
                <div key={l.id} className={isItem("layer", l.id) ? "item selected" : "item"} onClick={() => selectItem({ kind: "layer", id: l.id })}>
                  <span className="item-name">{l.id}</span> <span className="badge">z {l.z ?? 0}</span>
                </div>
              ))}
              {!(doc.layers ?? []).length ? <div className="item hint">none</div> : null}
            </div>
          </section>
          <section>
            <header>
              <h3>Files</h3>
            </header>
            <div className="list">
              {loading ? <div className="item hint">Loading…</div> : null}
              {(loading ? [] : missingRefs(doc, files)).map((m) =>
                onResolveMissing ? (
                  <button key={`${m.kind}:${m.id}`} className="item error fix" title="Find or pick this file" onClick={() => onResolveMissing(m)}>
                    missing {m.kind === "lipsync" ? "lip sync" : m.kind} {m.id} ({m.path}) · Fix…
                  </button>
                ) : (
                  <div key={`${m.kind}:${m.id}`} className="item error" title="Use Add files… to load it">
                    missing {m.kind === "lipsync" ? "lip sync" : m.kind} {m.id} ({m.path})
                  </div>
                ),
              )}
              {files.problems.map((p) => (
                <div key={p} className="item error">
                  {p}
                </div>
              ))}
              {!loading && !missing.length && !files.problems.length ? <div className="item hint">All referenced files loaded.</div> : null}
            </div>
          </section>
        </div>
      </aside>

      <main className="center">
        <div className="stage scene-stage" ref={stage}>
          <div className="stage-tools" role="toolbar" aria-label="Stage">
            <div className="segmented">
              <button className={tool === "select" ? "on" : ""} aria-pressed={tool === "select"} onClick={() => setTool("select")} title="Select and place actors, props and layers (V)">
                Place
              </button>
              <button className={tool === "camera" ? "on" : ""} aria-pressed={tool === "camera"} onClick={() => setTool("camera")} title="Frame the camera: drag its frame, its corner zooms (C)">
                Camera
              </button>
            </div>
            <button onClick={keyCameraHere} title="Key camera here: a camera move at the playhead from the current framing (K)">
              Key camera
            </button>
            {tool === "camera" ? (
              <button onClick={fitWorld} title="Fit the world view around the camera's frame">
                Fit
              </button>
            ) : null}
            <span className="sep" />
            <button className={guides.wide ? "on" : ""} aria-pressed={guides.wide} onClick={() => toggleGuide("wide")} title="Show the 16:9 area">
              16:9
            </button>
            <button className={guides.tall ? "on" : ""} aria-pressed={guides.tall} onClick={() => toggleGuide("tall")} title="Show the 9:16 area">
              9:16
            </button>
            <button className={guides.safe ? "on" : ""} aria-pressed={guides.safe} onClick={() => toggleGuide("safe")} title="Show the action-safe and title-safe margins">
              Safe
            </button>
            {state.item ? (
              <>
                <span className="sep" />
                <span className="stage-item">
                  {state.item.kind} <strong>{state.item.id}</strong>
                </span>
                <button onClick={flipSelected} title="Flip horizontally (H)">
                  Flip
                </button>
              </>
            ) : null}
          </div>
          {frame ? (
            <div className="scene-frame" style={{ width: fw }}>
              <ToonFrame frame={frame} width={fw} />
              <StageOverlay state={state} dispatch={dispatch} frame={frame} shown={shown} real={real} tool={tool} guides={guides} />
            </div>
          ) : null}
          <div className="stage-hint">
            {compiled.error || frameError ? (
              <span className="error">{compiled.error ?? frameError}</span>
            ) : loading && !compiled.scene ? (
              "Loading the scene's files…"
            ) : state.playing ? (
              "Space pauses"
            ) : tool === "camera" ? (
              "World view: drag the camera's frame to move it, its corner to zoom · K keys a camera move at the playhead · V back to placing"
            ) : (
              "Click to select · drag to place (actors keep to the ground; Alt moves freely) · corner handle scales · arrows nudge · H flips · Space plays"
            )}
            {rigid.baking || worldRigid.baking ? <span> · simulating rigid bodies…</span> : null}
            {rigid.error ? <span className="error"> · rigid bodies: {rigid.error}</span> : null}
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
