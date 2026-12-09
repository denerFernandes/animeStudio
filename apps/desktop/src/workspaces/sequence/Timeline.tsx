import type { SequenceDoc } from "@anime-studio/core";
import { AudioLines, Clapperboard } from "lucide-react";
import { type DragEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PEAKS_PER_SECOND } from "../../engine/audio";
import { isMac } from "../../ui/keys";
import { isExternalRef, resolveRef } from "../../project/paths";
import { projectStore } from "../../project/store";
import { type ShotLayout, type TimelineView, effectiveTransition, fitZoom, moveShots, rulerSteps, shortDuration, snapTime, timeToX, timecode, totalDuration, trimEnd, trimStart, xToTime, zoomAround } from "./model";
import { useTransport } from "./playback";
import { type SequenceData, posterOf } from "./useSequenceData";

/** The drag type of a scene dragged from the bin. */
export const SCENE_DRAG = "application/x-animestudio-scene";

const ROW_H = 46;
const RULER_H = 24;
const HANDLE = 7;

let gestures = 0;

interface Props {
  file: string;
  doc: SequenceDoc;
  data: SequenceData;
  selection: number[];
  setSelection(sel: number[]): void;
  view: TimelineView;
  setView(v: TimelineView | ((v: TimelineView) => TimelineView)): void;
  /** Width of the track area, reported for "fit". */
  onWidth(w: number): void;
  onOpenTransition(index: number): void;
  /** A scene dropped from the bin at an insertion index. */
  onDropScene(sceneId: string, at: number): void;
  onSeek(t: number): void;
}

type Drag =
  | { kind: "trim-in" | "trim-out"; index: number; x0: number; doc0: SequenceDoc; shots0: ShotLayout[]; gesture: string; moved: boolean }
  | { kind: "move"; index: number; x0: number; doc0: SequenceDoc; shots0: ShotLayout[]; moved: boolean; selection: number[]; additive: boolean }
  | { kind: "scrub" };

/** Where a shot would be inserted for a pointer at time `t`: before the first shot whose middle is after it. */
function insertionIndex(shots: ShotLayout[], t: number): number {
  const i = shots.findIndex((s) => t < (s.start + s.end) / 2);
  return i < 0 ? shots.length : i;
}

function Ruler({ view, width, fps, duration }: { view: TimelineView; width: number; fps: number; duration: number }) {
  const { major, minor } = rulerSteps(view.zoom, fps);
  const t0 = Math.floor(view.scroll / minor) * minor;
  const t1 = xToTime(width, view);
  const ticks: ReactNode[] = [];
  for (let k = 0, t = t0; t <= t1 && k < 2000; k++, t = t0 + k * minor) {
    const isMajor = Math.abs(t / major - Math.round(t / major)) < 1e-6;
    const x = timeToX(t, view);
    ticks.push(<div key={k} className={`seq-tick ${isMajor ? "is-major" : ""}`} style={{ left: x }} />);
    if (isMajor) {
      const label = major >= 1 ? timecode(t, fps).replace(/:\d\d$/, "") : timecode(t, fps);
      ticks.push(
        <span key={`l${k}`} className="seq-tick-label tabular" style={{ left: x + 4 }}>
          {label}
        </span>,
      );
    }
  }
  const endX = timeToX(duration, view);
  return (
    <div className="seq-ruler" style={{ height: RULER_H }}>
      {ticks}
      {endX < width ? <div className="seq-ruler-end" style={{ left: endX, width: width - endX }} /> : null}
    </div>
  );
}

/** A waveform as an SVG path (peaks mirrored around the middle). */
function Waveform({ peaks, from, seconds, width, height }: { peaks: Float32Array; from: number; seconds: number; width: number; height: number }) {
  const d = useMemo(() => {
    const n = Math.max(1, Math.min(Math.floor(width / 2), Math.ceil(seconds * PEAKS_PER_SECOND)));
    const mid = height / 2;
    let path = "";
    for (let i = 0; i < n; i++) {
      const t0 = from + (i / n) * seconds;
      const a = Math.floor(t0 * PEAKS_PER_SECOND);
      const b = Math.max(a + 1, Math.floor((from + ((i + 1) / n) * seconds) * PEAKS_PER_SECOND));
      let m = 0;
      for (let k = a; k < b; k++) m = Math.max(m, peaks[k % peaks.length] ?? 0);
      const x = (i / n) * width;
      const h = Math.max(0.5, m * (mid - 1));
      path += `M${x.toFixed(1)} ${(mid - h).toFixed(1)}V${(mid + h).toFixed(1)}`;
    }
    return path;
  }, [peaks, from, seconds, width, height]);
  return (
    <svg className="seq-wave" width={width} height={height} aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** The project's name of a scene a sequence declares (its id when not in the manifest). */
export function sceneName(seqFile: string, doc: SequenceDoc, id: string): string {
  const ref = doc.scenes[id];
  const target = ref && !isExternalRef(ref) ? resolveRef(seqFile, ref) : null;
  return projectStore().getState().manifest?.scenes.find((s) => s.file === target)?.name ?? id;
}

/** The shot timeline: a ruler, the shots (A/B rows so crossfades show as overlaps), transitions, the audio lane and the playhead. */
export function Timeline({ file, doc, data, selection, setSelection, view, setView, onWidth, onOpenTransition, onDropScene, onSeek }: Props) {
  const { shots } = data;
  const fps = doc.fps;
  const duration = totalDuration(shots);
  const time = useTransport((s) => s.time);
  const body = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const drag = useRef<Drag | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const [snapAt, setSnapAt] = useState<number | null>(null);
  const anchor = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth);
      onWidth(el.clientWidth);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [onWidth]);

  // Keep the playhead in view while playing.
  const playing = useTransport((s) => s.playing);
  useEffect(() => {
    if (!playing) return;
    const x = timeToX(time, view);
    if (x > width - 24 || x < 0) setView((v) => ({ ...v, scroll: Math.max(0, time - 24 / v.zoom) }));
  }, [time, playing, view, width, setView]);

  const localX = (clientX: number) => clientX - (body.current?.getBoundingClientRect().left ?? 0);
  const timeAt = (clientX: number) => xToTime(localX(clientX), view);

  // Wheel: scroll; Ctrl / Cmd (or a pinch) zooms around the pointer.
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const at = xToTime(e.clientX - el.getBoundingClientRect().left, view);
        setView((v) => zoomAround(v, v.zoom * Math.exp(-e.deltaY * 0.01), at));
      } else {
        const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        setView((v) => ({ ...v, scroll: Math.max(0, Math.min(Math.max(0, duration - 1), v.scroll + d / v.zoom)) }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [view, setView, duration]);

  const ctxFor = (d: SequenceDoc, l: ShotLayout) => ({ layout: l, sceneDuration: data.durations[d.shots[l.index].scene] ?? l.from + l.duration * Math.abs(l.speed), fps });

  const onShotDown = (e: ReactPointerEvent, index: number, part: "body" | "in" | "out") => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const mod = isMac ? e.metaKey : e.ctrlKey;
    let sel = selection;
    if (e.shiftKey && anchor.current !== null) {
      const [a, b] = [Math.min(anchor.current, index), Math.max(anchor.current, index)];
      sel = Array.from({ length: b - a + 1 }, (_, k) => a + k);
    } else if (mod) {
      sel = selection.includes(index) ? selection.filter((i) => i !== index) : [...selection, index].sort((a, b) => a - b);
      anchor.current = index;
    } else if (!selection.includes(index) || part !== "body") {
      sel = [index];
      anchor.current = index;
    }
    setSelection(sel);
    const base = { index, x0: e.clientX, doc0: doc, shots0: shots, moved: false };
    drag.current = part === "body" ? { kind: "move", ...base, selection: sel, additive: e.shiftKey || mod } : { kind: part === "in" ? "trim-in" : "trim-out", ...base, gesture: `trim-${++gestures}` };
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === "scrub") return onSeek(Math.max(0, Math.min(duration, timeAt(e.clientX))));
    const dx = e.clientX - d.x0;
    if (!d.moved && Math.abs(dx) < 3) return;
    d.moved = true;
    const l = d.shots0[d.index];
    if (d.kind === "move") {
      setDrop(insertionIndex(d.shots0, timeAt(e.clientX)));
      return;
    }
    const edge = d.kind === "trim-in" ? l.start : l.end;
    const targets = d.shots0.flatMap((s) => (s.index === d.index ? [] : [s.start, s.end]));
    targets.push(time);
    const snapped = snapTime(edge + dx / view.zoom, fps, targets, 8 / view.zoom);
    setSnapAt(snapped.target);
    const delta = snapped.t - edge;
    const next = d.kind === "trim-in" ? trimStart(d.doc0, d.index, delta, ctxFor(d.doc0, l)) : trimEnd(d.doc0, d.index, delta, ctxFor(d.doc0, l));
    projectStore().getState().edit(file, next, d.gesture);
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    setSnapAt(null);
    if (!d || d.kind === "scrub") return;
    if (d.kind === "move") {
      if (d.moved && drop !== null) {
        const r = moveShots(d.doc0, d.selection, drop);
        if (r.doc !== d.doc0) projectStore().getState().edit(file, r.doc);
        setSelection(r.selection);
      } else if (!d.moved && !d.additive) setSelection([d.index]);
      setDrop(null);
      return;
    }
    if (d.moved) projectStore().getState().endGesture(file);
  };

  const onBackgroundDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { kind: "scrub" };
    onSeek(Math.max(0, Math.min(duration, timeAt(e.clientX))));
  };

  // Drops from the scene bin.
  const dragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(SCENE_DRAG)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setDrop(insertionIndex(shots, timeAt(e.clientX)));
  };
  const dropScene = (e: DragEvent) => {
    const id = e.dataTransfer.getData(SCENE_DRAG);
    const at = insertionIndex(shots, timeAt(e.clientX));
    setDrop(null);
    if (id) {
      e.preventDefault();
      onDropScene(id, at);
    }
  };

  const dropX = drop === null ? null : drop >= shots.length ? timeToX(duration, view) : timeToX(shots[drop].start, view);
  const visible = (a: number, b: number) => timeToX(b, view) >= -40 && timeToX(a, view) <= width + 40;

  // Audio clips in non-overlapping rows (at most three).
  const audioRows = useMemo(() => {
    const ends: number[] = [];
    return data.clips.map((c) => {
      const file = data.audio.get(c.src);
      const natural = file ? (c.loop ? Infinity : file.duration - (c.trimStart ?? 0)) : 1;
      const end = Math.min(duration, c.start + Math.min(natural, c.maxDuration ?? Infinity));
      let row = ends.findIndex((x) => x <= c.start + 1e-3);
      if (row < 0) row = ends.length < 3 ? ends.length : ends.indexOf(Math.min(...ends));
      ends[row] = end;
      return { c, row, end, file };
    });
  }, [data.clips, data.audio, duration]);
  const audioRowsCount = Math.max(1, Math.min(3, ...audioRows.map((a) => a.row + 1)));
  const audioH = audioRowsCount * 22 + 8;

  return (
    <div className="seq-timeline">
      <div className="seq-tl-heads" aria-hidden>
        <div style={{ height: RULER_H }} />
        <div className="seq-tl-head" style={{ height: ROW_H * 2 + 8 }}>
          <Clapperboard size={13} strokeWidth={1.75} /> Shots
        </div>
        <div className="seq-tl-head" style={{ height: audioH }}>
          <AudioLines size={13} strokeWidth={1.75} /> Audio
        </div>
      </div>
      <div ref={body} className="seq-tl-body" onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        <div onPointerDown={onBackgroundDown} className="seq-ruler-hit" role="slider" aria-label="Playhead" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={time} aria-valuetext={timecode(time, fps)} tabIndex={-1}>
          <Ruler view={view} width={width} fps={fps} duration={duration} />
        </div>
        <div className="seq-lane seq-lane-shots" style={{ height: ROW_H * 2 + 8 }} onPointerDown={onBackgroundDown} onDragOver={dragOver} onDragLeave={() => setDrop(null)} onDrop={dropScene}>
          {shots.map((l, i) => {
            if (!visible(l.start, l.end)) return null;
            const x = timeToX(l.start, view);
            const w = Math.max(4, l.duration * view.zoom);
            const shot = doc.shots[i];
            const entry = data.scenes?.[shot.muteSpeech ? `${shot.scene}\u0000mute` : shot.scene];
            const scene = entry && "scene" in entry ? entry.scene.compiled : null;
            const failed = entry && "error" in entry ? entry.error : null;
            const poster = scene && w > 40 ? posterOf(scene, l.from) : null;
            const name = sceneName(file, doc, shot.scene);
            const sel = selection.includes(i);
            return (
              <div
                key={i}
                className={`seq-shot ${sel ? "is-selected" : ""} ${failed ? "is-error" : ""} ${i % 2 ? "is-b" : "is-a"}`}
                style={{ left: x, width: w, top: 4 + (i % 2) * ROW_H, height: ROW_H - 6 }}
                title={failed ?? `${name} · ${shortDuration(l.duration)}${l.speed !== 1 ? ` · ×${l.speed}` : ""}`}
                onPointerDown={(e) => onShotDown(e, i, "body")}
                onDoubleClick={() => onSeek(l.start)}
              >
                {poster ? <img className="seq-shot-poster" src={poster} alt="" draggable={false} /> : null}
                <span className="seq-shot-label">
                  <span className="seq-shot-index tabular">{i + 1}</span>
                  {w > 70 ? <span className="seq-shot-name">{name}</span> : null}
                  {w > 130 ? <span className="seq-shot-len tabular">{shortDuration(l.duration)}</span> : null}
                </span>
                {shot.muteSpeech || l.speed !== 1 || shot.overlay ? (
                  <span className="seq-shot-flags">
                    {l.speed !== 1 ? `×${l.speed}` : ""} {shot.muteSpeech ? "mute" : ""} {shot.overlay ?? ""}
                  </span>
                ) : null}
                <span className="seq-handle is-in" style={{ width: HANDLE }} onPointerDown={(e) => onShotDown(e, i, "in")} title="Drag to trim the start" />
                <span className="seq-handle is-out" style={{ width: HANDLE }} onPointerDown={(e) => onShotDown(e, i, "out")} title="Drag to trim the end" />
              </div>
            );
          })}
          {shots.map((l, i) => {
            if (i === 0 || !visible(l.start - 1, l.start + 1)) return null;
            const tr = effectiveTransition(doc.shots[i]);
            const prev = shots[i - 1];
            const cross = tr.type === "crossfade";
            const a = cross ? l.start : l.start - tr.duration / 2;
            const b = cross ? prev.end : l.start + tr.duration / 2;
            const x = timeToX(a, view);
            const w = Math.max(0, (b - a) * view.zoom);
            return (
              <button
                key={`t${i}`}
                type="button"
                className={`seq-transition is-${tr.type}`}
                style={{ left: tr.type === "cut" ? timeToX(l.start, view) - 7 : x, width: tr.type === "cut" ? 14 : Math.max(14, w), top: ROW_H - 3 }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onOpenTransition(i)}
                aria-label={`Transition into shot ${i + 1}: ${tr.type}${tr.type === "cut" ? "" : ` ${tr.duration} s`}`}
                title={`${tr.type === "cut" ? "Cut" : `${tr.type[0].toUpperCase()}${tr.type.slice(1)} · ${tr.duration} s`} — click to edit`}
              >
                <span />
              </button>
            );
          })}
          {dropX !== null ? <div className="seq-drop" style={{ left: dropX - 1 }} /> : null}
          {!shots.length ? <div className="seq-lane-empty">Drop scenes here</div> : null}
        </div>
        <div className="seq-lane seq-lane-audio" style={{ height: audioH }} onPointerDown={onBackgroundDown}>
          {audioRows.map(({ c, row, end, file }, k) => {
            if (!visible(c.start, end) || end <= c.start) return null;
            const x = timeToX(c.start, view);
            const w = Math.max(2, (end - c.start) * view.zoom);
            return (
              <div key={k} className={`seq-clip is-${c.kind ?? "sound"}`} style={{ left: x, width: w, top: 4 + row * 22 }} title={`${c.src.split("/").pop()} · ${shortDuration(end - c.start)}`}>
                {file && w > 6 ? <Waveform peaks={file.peaks} from={c.trimStart ?? 0} seconds={end - c.start} width={w} height={18} /> : null}
                {w > 60 ? <span className="seq-clip-name">{c.src.split("/").pop()}</span> : null}
              </div>
            );
          })}
          {!data.clips.length ? <div className="seq-lane-empty">No audio in these shots</div> : null}
        </div>
        {snapAt !== null ? <div className="seq-snap" style={{ left: timeToX(snapAt, view) }} /> : null}
        <div className="seq-playhead" style={{ left: timeToX(time, view) }} aria-hidden>
          <span />
        </div>
      </div>
    </div>
  );
}

/** Fits the whole sequence in the timeline's width. */
export const fitView = (duration: number, width: number): TimelineView => ({ zoom: fitZoom(duration, width), scroll: 0 });

