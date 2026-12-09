import type { SceneDoc } from "@anime-studio/core";
import { type Dispatch, type PointerEvent, useLayoutEffect, useRef, useState } from "react";
import { PEAKS_PER_SECOND, type SceneFiles } from "./scene-assets";
import { type TimelineAssets, actionDuration, actionLabel, actionTemplate, actionsForRow, addAction, blockAudio, canResize, packLanes, resizeAction, shiftActions, snapTime, timelineRows } from "./scene-model";
import type { SceneAction, SceneState } from "./scene-store";

const LABEL = 150;
const LANE = 26;

/** One `say` / `sound` block's waveform as an SVG path (peaks mirrored about the middle). */
function Waveform({ peaks, offset, duration, width, height }: { peaks: number[]; offset: number; duration: number; width: number; height: number }) {
  if (width < 4 || duration <= 0) return null;
  const n = Math.max(2, Math.min(Math.round(width / 2), 600));
  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i <= n; i++) {
    const t = offset + (duration * i) / n;
    const k = Math.floor(t * PEAKS_PER_SECOND);
    let p = 0;
    const span = Math.max(1, Math.ceil((duration * PEAKS_PER_SECOND) / n));
    for (let j = k; j < k + span && j < peaks.length; j++) p = Math.max(p, peaks[j] ?? 0);
    const x = (width * i) / n;
    top.push(`${x.toFixed(1)} ${(height / 2 - (p * height) / 2).toFixed(1)}`);
    bottom.push(`${x.toFixed(1)} ${(height / 2 + (p * height) / 2).toFixed(1)}`);
  }
  return (
    <svg className="wave" width={width} height={height}>
      <path d={`M${top.join("L")}L${bottom.reverse().join("L")}Z`} />
    </svg>
  );
}

/**
 * The scene dopesheet: rows for the camera, each actor, props with actions of their own, the scene
 * (effects, lighting) and audio; one block per script action from `at` over its duration, the
 * line's or sound's waveform drawn in it. Drag blocks to retime (snapped to frames; the selection
 * moves together), click to select (Shift adds), add actions per row at the playhead, scrub the
 * ruler. Blocks with validation errors are outlined red.
 */
export function SceneTimeline({
  state,
  dispatch,
  files,
  errors,
}: {
  state: SceneState;
  dispatch: Dispatch<SceneAction>;
  files: SceneFiles;
  errors: Set<number>;
}) {
  const { doc } = state;
  const body = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [zoom, setZoom] = useState(1);
  const drag = useRef<{ startX: number; startDoc: SceneDoc; indices: number[]; gesture: string; moved: boolean; resize?: { index: number; from: number } } | null>(null);

  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, e.contentRect.width - LABEL - 16)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const laneWidth = width * zoom;
  const pxPerSec = laneWidth / doc.duration;
  const xOf = (t: number) => t * pxPerSec;
  const tOf = (clientX: number) => {
    const rect = body.current!.getBoundingClientRect();
    return snapTime(doc, (clientX - rect.left - LABEL + body.current!.scrollLeft) / pxPerSec);
  };
  const assets: TimelineAssets = {
    characters: files.characters,
    lipsync: files.lipsync,
    audioDurations: Object.fromEntries(Object.entries(files.audio).map(([k, a]) => [k, a.buffer.duration])),
  };
  const rows = timelineRows(doc);

  const scrub = (e: PointerEvent) => {
    dispatch({ type: "playing", playing: false });
    dispatch({ type: "time", time: tOf(e.clientX) });
  };

  const onBlockDown = (e: PointerEvent, index: number, row: string) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    let selection = state.selection;
    if (e.shiftKey) selection = selection.includes(index) ? selection.filter((i) => i !== index) : [...selection, index];
    else if (!selection.includes(index)) selection = [index];
    dispatch({ type: "select", selection, row });
    drag.current = { startX: e.clientX, startDoc: doc, indices: selection, gesture: `move-${Date.now()}`, moved: false };
  };
  // The right edge of a block with a duration resizes it (sets `duration`, snapped to frames).
  const onResizeDown = (e: PointerEvent, index: number, row: string, from: number) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dispatch({ type: "select", selection: [index], row });
    drag.current = { startX: e.clientX, startDoc: doc, indices: [index], gesture: `resize-${Date.now()}`, moved: false, resize: { index, from } };
  };
  const onBlockMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dt = (e.clientX - d.startX) / pxPerSec;
    if (!d.moved && Math.abs(e.clientX - d.startX) < 3) return;
    d.moved = true;
    if (d.resize) dispatch({ type: "edit", doc: resizeAction(d.startDoc, d.resize.index, d.resize.from + dt), gesture: d.gesture });
    else dispatch({ type: "edit", doc: shiftActions(d.startDoc, d.indices, dt), gesture: d.gesture });
  };
  const onBlockUp = () => {
    if (drag.current?.moved) dispatch({ type: "endGesture" });
    drag.current = null;
  };

  const add = (row: string, kind: string) => {
    const action = actionTemplate(doc, row, kind, state.time, assets);
    const { doc: next, index } = addAction(doc, action);
    dispatch({ type: "edit", doc: next, select: [index] });
  };

  const ticks: number[] = [];
  const step = pxPerSec > 160 ? 0.1 : pxPerSec > 60 ? 0.5 : pxPerSec > 25 ? 1 : 5;
  for (let t = 0; t <= doc.duration + 1e-9; t += step) ticks.push(Math.round(t * 1000) / 1000);
  const major = step < 1 ? 1 : step * 2;

  return (
    <div className="timeline scene-timeline">
      <div className="timeline-header">
        <button className="primary" onClick={() => dispatch({ type: "playing", playing: !state.playing })} title="Play / pause (Space)">
          {state.playing ? "❚❚ Pause" : "▶ Play"}
        </button>
        <button onClick={() => dispatch({ type: "time", time: 0 })} title="Back to the start (Home)">
          ⏮
        </button>
        <span className="time">
          {state.time.toFixed(2)}s / {doc.duration.toFixed(2)}s · f{Math.round(state.time * doc.fps)}
        </span>
        <label title="Timeline zoom">
          Zoom
          <input type="range" min={1} max={8} step={0.25} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
        </label>
        <span className="spacer" />
        <span className="hint">Drag blocks to retime, their right edge to set the duration · Shift-click to select several · Delete removes · Ctrl/Cmd+D duplicates</span>
      </div>
      <div className="timeline-body" ref={body} onPointerMove={onBlockMove} onPointerUp={onBlockUp}>
        <div className="scene-content" style={{ width: LABEL + laneWidth }}>
        <div className="ruler" style={{ paddingLeft: LABEL, width: LABEL + laneWidth }} onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), scrub(e))} onPointerMove={(e) => e.buttons === 1 && scrub(e)}>
          <div className="ruler-lane" style={{ width: laneWidth }}>
            {ticks.map((t) => (
              <span key={t} className={Math.abs(t / major - Math.round(t / major)) < 1e-6 ? "tick major" : "tick"} style={{ left: xOf(t) }}>
                {Math.abs(t / major - Math.round(t / major)) < 1e-6 ? `${t}s` : ""}
              </span>
            ))}
          </div>
        </div>
        <div className="rows">
          {rows.map((row) => {
            // Block geometry first: a block is as wide as its duration (10 px at least); its label
            // may run past a short block, so overlapping blocks and labels stack into sub-lanes.
            const blocks = row.actions.map((i) => {
              const a = doc.script![i];
              const dur = actionDuration(doc, i, assets);
              const w = Math.max(xOf(dur), 10);
              const reach = Math.max(w, Math.min(160, 12 + actionLabel(a).length * 6.2));
              return { i, a, dur, w, reach };
            });
            const lanes = packLanes(blocks.map((b) => [b.a.at, b.a.at + b.reach / pxPerSec]));
            const height = Math.max(1, ...lanes.map((l) => l + 1)) * LANE + 4;
            return (
            <div key={row.id} className={`row scene-row ${row.kind}${state.row === row.id ? " current" : ""}`} style={{ width: LABEL + laneWidth, height }}>
              <div className="row-label" style={{ width: LABEL }} onClick={() => dispatch({ type: "row", row: row.id })} title={row.id}>
                <span className={`row-kind ${row.kind}`} />
                <span className="channel">{row.label}</span>
                <select
                  className="add-action"
                  value=""
                  title="Add an action on this row at the playhead"
                  onChange={(e) => {
                    if (e.target.value) add(row.id, e.target.value);
                  }}
                >
                  <option value="">+</option>
                  {actionsForRow(row.kind).map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
              <div
                className="lane"
                style={{ width: laneWidth }}
                onPointerDown={(e) => {
                  if (e.target === e.currentTarget) dispatch({ type: "select", selection: [], row: row.id });
                }}
              >
                {blocks.map(({ i, a, dur, w }, k) => {
                  const audio = blockAudio(a);
                  const loaded = audio ? files.audio[audio.id] : undefined;
                  const sel = state.selection.includes(i);
                  return (
                    <div
                      key={i}
                      className={`block ${a.action}${sel ? " selected" : ""}${errors.has(i) ? " invalid" : ""}${dur === 0 ? " instant" : ""}`}
                      style={{ left: xOf(a.at), width: w, top: 4 + lanes[k] * LANE }}
                      title={`${actionLabel(a)} · ${a.at.toFixed(2)} s${dur ? ` → ${(a.at + dur).toFixed(2)} s` : ""}`}
                      onPointerDown={(e) => onBlockDown(e, i, row.id)}
                    >
                      {loaded ? <Waveform peaks={loaded.peaks} offset={audio!.offset} duration={dur} width={w} height={22} /> : null}
                      <span className="block-label">{actionLabel(a)}</span>
                      {canResize(a) && w >= 14 ? (
                        <span
                          className="block-resize"
                          title={`Drag to set the duration (${dur.toFixed(2)} s)`}
                          onPointerDown={(e) => onResizeDown(e, i, row.id, dur)}
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
            );
          })}
        </div>
        <div className="playhead" style={{ left: LABEL + xOf(state.time) }} />
        </div>
      </div>
    </div>
  );
}
