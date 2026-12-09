import type { SequenceDoc } from "@anime-studio/core";
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  Copy,
  Download,
  LayoutList,
  Maximize2,
  Pause,
  Play,
  Repeat,
  Save,
  Scissors,
  SkipBack,
  SkipForward,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openDocument, saveDocument } from "../../app/actions";
import { runCommand, useCommands } from "../../app/commands";
import { isDirty, projectStore, useProject } from "../../project/store";
import { Button, IconButton } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Select } from "../../ui/fields";
import { SplitPane } from "../../ui/SplitPane";
import { toast, toastError } from "../../ui/Toast";
import { Inspector, TransitionFields } from "./Inspector";
import { type TimelineView, duplicateShots, insertScene, removeShots, shotAt, splitShot, timecode, totalDuration, zoomAround } from "./model";
import { playAudio, stopAudio, useTransport } from "./playback";
import { Preview } from "./Preview";
import { SceneBin } from "./SceneBin";
import { Timeline, fitView } from "./Timeline";
import { useSequenceData } from "./useSequenceData";

const edit = (file: string, doc: SequenceDoc) => projectStore().getState().edit(file, doc);

/** The editor of one sequence: scene bin, preview, inspector, transport and the shot timeline. */
export function SequenceEditor({ file, onShowList }: { file: string; onShowList(): void }) {
  const d = useProject((s) => s.docs[file]);
  const doc = d.doc as SequenceDoc;
  const dirty = isDirty(d);
  const sequences = useProject((s) => s.manifest?.sequences ?? []);
  const data = useSequenceData(file, doc);
  const { shots, compiled } = data;
  const duration = totalDuration(shots);
  const fps = doc.fps;
  const [selection, setSelectionRaw] = useState<number[]>([]);
  const setSelection = useCallback((sel: number[]) => setSelectionRaw(sel), []);
  const [view, setView] = useState<TimelineView>({ zoom: 60, scroll: 0 });
  const [trackWidth, setTrackWidth] = useState(0);
  const [transitionOf, setTransitionOf] = useState<number | null>(null);
  const playing = useTransport((s) => s.playing);
  const loop = useTransport((s) => s.loop);
  const time = useTransport((s) => s.time);
  const [cycle, setCycle] = useState(0);

  // Keep the selection inside the shots (undo can remove some).
  useEffect(() => {
    if (selection.some((i) => i >= doc.shots.length)) setSelectionRaw((s) => s.filter((i) => i < doc.shots.length));
  }, [doc.shots.length, selection]);

  // A new sequence: back to its start, stopped, and the whole of it in view once laid out.
  const fitted = useRef<string | null>(null);
  useEffect(() => {
    useTransport.setState({ time: 0, playing: false });
    setSelectionRaw([]);
    fitted.current = null;
  }, [file]);
  useEffect(() => {
    if (fitted.current === file || !trackWidth || !data.scenes) return;
    fitted.current = file;
    setView(fitView(duration, trackWidth));
  }, [file, trackWidth, data.scenes, duration]);

  // Playback: the audio clock drives the picture (the wall clock without audio).
  useEffect(() => {
    if (!playing) {
      stopAudio();
      return;
    }
    let t0 = useTransport.getState().time;
    if (t0 >= duration - 1e-3) t0 = 0;
    const audio = playAudio(data.clips, data.audio, t0, duration);
    const started = performance.now();
    let raf = 0;
    const tick = () => {
      const t = audio ? t0 + (audio.ctx.currentTime - audio.at) : t0 + (performance.now() - started) / 1000;
      if (t >= duration) {
        if (useTransport.getState().loop && duration > 0) {
          useTransport.setState({ time: 0 });
          setCycle((c) => c + 1);
        } else useTransport.setState({ time: duration, playing: false });
        return;
      }
      useTransport.setState({ time: Math.max(t0, t) });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      stopAudio();
    };
  }, [playing, cycle, data.clips, data.audio, duration]);
  useEffect(() => () => useTransport.setState({ playing: false }), []);

  const seek = useCallback(
    (t: number) => {
      useTransport.setState({ time: Math.max(0, Math.min(duration, t)) });
      if (useTransport.getState().playing) setCycle((c) => c + 1);
    },
    [duration],
  );
  const step = (frames: number) => {
    useTransport.setState({ playing: false });
    seek(Math.round((useTransport.getState().time + frames / fps) * fps) / fps);
  };
  const togglePlay = () => useTransport.setState((s) => ({ playing: !s.playing, time: !s.playing && s.time >= duration - 1e-3 ? 0 : s.time }));
  const jumpShot = (dir: 1 | -1) => {
    const t = useTransport.getState().time;
    const edges = [...new Set(shots.flatMap((s) => [s.start, s.end]))].sort((a, b) => a - b);
    const next = dir > 0 ? edges.find((e) => e > t + 1e-6) : [...edges].reverse().find((e) => e < t - 1e-6);
    if (next !== undefined) seek(next);
  };

  const addScene = (sceneId: string, at?: number) => {
    const s = projectStore().getState().manifest?.scenes.find((x) => x.id === sceneId);
    if (!s) return;
    const index = at ?? (selection.length ? Math.max(...selection) + 1 : doc.shots.length);
    const r = insertScene(doc, file, { id: s.id, file: s.file }, index);
    edit(file, r.doc);
    setSelectionRaw([r.index]);
  };
  const split = () => {
    const r = splitShot(doc, shots, useTransport.getState().time, fps);
    if (!r) return void toast({ title: "Nothing to split here", message: "Put the playhead inside a shot, at least a frame from its edges." });
    edit(file, r.doc);
    setSelectionRaw([r.index]);
  };
  const duplicate = () => {
    if (!selection.length) return;
    const r = duplicateShots(doc, selection);
    edit(file, r.doc);
    setSelectionRaw(r.selection);
  };
  const remove = () => {
    if (!selection.length) return;
    const next = removeShots(doc, selection);
    if (!next) return void toast({ kind: "warning", title: "A sequence keeps at least one shot", message: "Delete the sequence itself from the list of sequences." });
    edit(file, next);
    setSelectionRaw([]);
  };
  const zoomBy = (k: number) => setView((v) => zoomAround(v, v.zoom * k, useTransport.getState().time));
  const fit = () => trackWidth && setView(fitView(duration, trackWidth));

  const group = "Sequence";
  useCommands(
    () => [
      { id: "sequence.play", title: "Play / Pause", group, shortcut: "Space", icon: Play, run: togglePlay },
      { id: "sequence.prevFrame", title: "Previous Frame", group, shortcut: "ArrowLeft", icon: ChevronLeft, run: () => step(-1) },
      { id: "sequence.nextFrame", title: "Next Frame", group, shortcut: "ArrowRight", run: () => step(1) },
      { id: "sequence.prevFrame10", title: "Back 10 Frames", group, shortcut: "Shift+ArrowLeft", hidden: true, run: () => step(-10) },
      { id: "sequence.nextFrame10", title: "Forward 10 Frames", group, shortcut: "Shift+ArrowRight", hidden: true, run: () => step(10) },
      { id: "sequence.prevCut", title: "Previous Cut", group, shortcut: "ArrowUp", icon: SkipBack, run: () => jumpShot(-1) },
      { id: "sequence.nextCut", title: "Next Cut", group, shortcut: "ArrowDown", icon: SkipForward, run: () => jumpShot(1) },
      { id: "sequence.start", title: "Go to Start", group, shortcut: "Home", icon: ChevronFirst, run: () => seek(0) },
      { id: "sequence.end", title: "Go to End", group, shortcut: "End", icon: ChevronLast, run: () => seek(duration) },
      { id: "sequence.loop", title: "Loop Playback", group, shortcut: "L", icon: Repeat, run: () => useTransport.setState((s) => ({ loop: !s.loop })) },
      { id: "sequence.split", title: "Split Shot at Playhead", group, shortcut: "S", icon: Scissors, keywords: ["cut", "blade", "razor"], run: split },
      { id: "sequence.duplicate", title: "Duplicate Shots", group, shortcut: "Mod+D", icon: Copy, enabled: () => selection.length > 0, run: duplicate },
      { id: "sequence.delete", title: "Delete Shots", group, shortcut: "Delete", icon: Trash2, enabled: () => selection.length > 0, run: remove },
      { id: "sequence.deleteAlt", title: "Delete Shots", group, shortcut: "Backspace", hidden: true, enabled: () => selection.length > 0, run: remove },
      { id: "sequence.selectAll", title: "Select All Shots", group, shortcut: "Mod+A", run: () => setSelectionRaw(doc.shots.map((_, i) => i)) },
      { id: "sequence.selectAtPlayhead", title: "Select Shot at Playhead", group, run: () => setSelectionRaw(((i) => (i < 0 ? [] : [i]))(shotAt(shots, useTransport.getState().time))) },
      { id: "sequence.zoomIn", title: "Zoom In Timeline", group, shortcut: "=", icon: ZoomIn, run: () => zoomBy(1.5) },
      { id: "sequence.zoomOut", title: "Zoom Out Timeline", group, shortcut: "-", icon: ZoomOut, run: () => zoomBy(1 / 1.5) },
      { id: "sequence.fit", title: "Fit Timeline", group, shortcut: "Shift+Z", icon: Maximize2, run: fit },
      { id: "sequence.showList", title: "Show All Sequences", group, icon: LayoutList, run: onShowList },
    ],
    [doc, shots, selection, duration, fps, trackWidth, file, data.clips],
  );

  const jumpTo = useMemo(() => sequences.map((s) => ({ value: s.file, label: s.name })), [sequences]);

  return (
    <div className="seq-editor">
      <header className="seq-toolbar">
        <IconButton icon={LayoutList} label="All sequences" size="sm" onClick={onShowList} />
        <Select value={file} options={jumpTo.some((o) => o.value === file) ? jumpTo : [{ value: file, label: file }, ...jumpTo]} onChange={(f) => void openDocument(f).catch((e) => toastError("Could not open it", e))} aria-label="Sequence" size="sm" />
        <span className="seq-toolbar-meta faint tabular">
          {doc.width} × {doc.height} · {doc.fps} fps · {doc.shots.length} shot{doc.shots.length === 1 ? "" : "s"}
        </span>
        <span className="seq-spacer" />
        <Button size="sm" variant="ghost" icon={Save} disabled={!dirty} shortcut="Mod+S" onClick={() => void saveDocument(file).catch((e) => toastError("Could not save", e))}>
          Save
        </Button>
        <Button size="sm" icon={Download} shortcut="Mod+Shift+E" onClick={() => void runCommand("export.video")}>
          Export…
        </Button>
      </header>
      <div className="seq-main">
        <SplitPane initial={220} min={160} max={360} storageKey="seq.bin">
          <SceneBin onAdd={(id) => addScene(id)} />
          <SplitPane initial={300} min={240} max={440} sizeOf="second" storageKey="seq.inspector">
            <Preview compiled={compiled} width={doc.width} height={doc.height} fps={fps} error={data.error} loading={!data.scenes} />
            <Inspector file={file} doc={doc} data={data} selection={selection} onSplit={split} onDuplicate={duplicate} onDelete={remove} />
          </SplitPane>
        </SplitPane>
      </div>
      <div className="seq-transport" role="toolbar" aria-label="Transport">
        <IconButton size="sm" icon={ChevronFirst} label="Go to start" shortcut="Home" onClick={() => seek(0)} />
        <IconButton size="sm" icon={SkipBack} label="Previous cut" shortcut="ArrowUp" onClick={() => jumpShot(-1)} />
        <IconButton size="sm" icon={ChevronLeft} label="Previous frame" shortcut="ArrowLeft" onClick={() => step(-1)} />
        <IconButton size="md" icon={playing ? Pause : Play} label={playing ? "Pause" : "Play"} shortcut="Space" onClick={togglePlay} className="seq-play" disabled={!compiled} />
        <IconButton size="sm" icon={ChevronLeft} label="Next frame" shortcut="ArrowRight" onClick={() => step(1)} className="seq-flip" />
        <IconButton size="sm" icon={SkipForward} label="Next cut" shortcut="ArrowDown" onClick={() => jumpShot(1)} />
        <IconButton size="sm" icon={ChevronLast} label="Go to end" shortcut="End" onClick={() => seek(duration)} />
        <IconButton size="sm" icon={Repeat} label="Loop" shortcut="L" active={loop} onClick={() => useTransport.setState((s) => ({ loop: !s.loop }))} />
        <span className="seq-timecode tabular" aria-live="off">
          <strong>{timecode(time, fps)}</strong>
          <span className="faint"> / {timecode(duration, fps)}</span>
        </span>
        <span className="seq-spacer" />
        <IconButton size="sm" icon={Scissors} label="Split at the playhead" shortcut="S" onClick={split} />
        <IconButton size="sm" icon={Copy} label="Duplicate selected shots" shortcut="Mod+D" onClick={duplicate} disabled={!selection.length} />
        <IconButton size="sm" icon={Trash2} label="Delete selected shots" shortcut="Delete" onClick={remove} disabled={!selection.length} />
        <span className="seq-sep" />
        <IconButton size="sm" icon={ZoomOut} label="Zoom out" shortcut="-" onClick={() => zoomBy(1 / 1.5)} />
        <IconButton size="sm" icon={Maximize2} label="Fit the sequence" shortcut="Shift+Z" onClick={fit} />
        <IconButton size="sm" icon={ZoomIn} label="Zoom in" shortcut="=" onClick={() => zoomBy(1.5)} />
      </div>
      <Timeline
        file={file}
        doc={doc}
        data={data}
        selection={selection}
        setSelection={setSelection}
        view={view}
        setView={setView}
        onWidth={setTrackWidth}
        onOpenTransition={(i) => {
          setSelectionRaw([i]);
          setTransitionOf(i);
        }}
        onDropScene={(id, at) => addScene(id, at)}
        onSeek={seek}
      />
      <Dialog
        open={transitionOf !== null && !!doc.shots[transitionOf]}
        title={transitionOf !== null ? `Transition into shot ${transitionOf + 1}` : ""}
        onClose={() => setTransitionOf(null)}
        footer={
          <Button variant="primary" onClick={() => setTransitionOf(null)}>
            Done
          </Button>
        }
        width={400}
      >
        {transitionOf !== null ? <TransitionFields file={file} doc={doc} index={transitionOf} data={data} /> : null}
      </Dialog>
    </div>
  );
}
