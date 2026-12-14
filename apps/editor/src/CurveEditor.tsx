import { type Ease, EASING_NAMES } from "@anime-studio/core";
import { type Dispatch, type PointerEvent, useRef, useState } from "react";
import { type Bezier, component, curveSamples, easeHandles, handlesToEase, isCurveChannel, keyBezier, makeBezier, setKeyValue, valueRange } from "./curves";
import { moveKey, setKey, setKeyEase, trackKeys } from "./doc";
import type { Action, EditorState } from "./store";

const PAD = 14;

type Drag =
  | { kind: "key"; index: number; gesture: string }
  | { kind: "handle"; index: number; which: 0 | 1; gesture: string };

let gestures = 0;

/**
 * The curve editor: the selected channel's value over the clip as the engine samples it (splines,
 * named eases, `step` holds, custom beziers), with its keys to drag in time and value, and the
 * bezier handles of the selected key's incoming segment.
 */
export function CurveEditor({
  state,
  dispatch,
  channel,
  setChannel,
  width,
  height: HEIGHT,
  label,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
  channel: string | null;
  setChannel: (c: string) => void;
  width: number;
  /** Plot height in px (the timeline body's height below the ruler). */
  height: number;
  label: number;
}) {
  const { doc, clip } = state;
  const def = clip ? doc.clips?.[clip] : undefined;
  const [comp, setComp] = useState<0 | 1>(0);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [range, setRange] = useState<[number, number] | null>(null);
  if (!clip || !def) return null;
  const channels = Object.keys(def.tracks).filter((c) => isCurveChannel(doc, clip, c)).sort();
  const ch = channel && channels.includes(channel) ? channel : channels[0];
  if (!ch) return <div className="empty">No numeric tracks in this clip: add a track to edit its curve.</div>;
  const keys = trackKeys(doc, clip, ch);
  const isVec = keys.some((k) => Array.isArray(k[1]));
  const samples = curveSamples(doc, clip, ch, Math.max(60, Math.round(width / 3)), comp);
  const keyVals = keys.map((k) => component(k[1], comp) ?? 0);
  // While dragging, keep the scale still (the range would follow the key and the drag would run away).
  const [lo, hi] = range ?? valueRange(samples, keyVals);
  const x = (t: number) => (t / def.duration) * width;
  const y = (v: number) => PAD + (1 - (v - lo) / (hi - lo)) * (HEIGHT - 2 * PAD);
  const toTV = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = svg.current!.getBoundingClientRect();
    const t = Math.max(0, Math.min(def.duration, Math.round((((e.clientX - r.left) / width) * def.duration) * 60) / 60));
    const v = lo + (1 - (e.clientY - r.top - PAD) / (HEIGHT - 2 * PAD)) * (hi - lo);
    return [t, Math.round(v * 10) / 10];
  };
  const sel = state.selection.kind === "key" && state.selection.channel === ch ? state.selection.index : -1;
  const selKey = sel >= 0 ? keys[sel] : undefined;
  const bez = sel > 0 ? keyBezier(doc, clip, ch, sel) : undefined;

  const start = (e: PointerEvent, d: Drag) => {
    e.stopPropagation();
    svg.current?.setPointerCapture(e.pointerId);
    drag.current = d;
    setRange([lo, hi]);
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [t, v] = toTV(e);
    if (d.kind === "key") {
      let next = setKeyValue(doc, clip, ch, d.index, v, comp);
      const moved = moveKey(next, clip, ch, d.index, t);
      next = moved.doc;
      drag.current = { ...d, index: moved.index };
      dispatch({ type: "edit", doc: next, gesture: d.gesture, select: { kind: "key", channel: ch, index: moved.index } });
    } else {
      const a: [number, number] = [keys[d.index - 1][0], keyVals[d.index - 1]];
      const b: [number, number] = [keys[d.index][0], keyVals[d.index]];
      const cur = keyBezier(doc, clip, ch, d.index) ?? [0.42, 0, 0.58, 1];
      const [h1, h2] = easeHandles(a, b, cur as Bezier);
      const raw = toTV(e);
      // Handles move freely in value; time is clamped into the segment by handlesToEase.
      const r = svg.current!.getBoundingClientRect();
      const tFree = ((e.clientX - r.left) / width) * def.duration;
      const p: [number, number] = [tFree, raw[1]];
      const ease = handlesToEase(a, b, d.which === 0 ? p : h1, d.which === 1 ? p : h2);
      dispatch({ type: "edit", doc: setKeyEase(doc, clip, ch, d.index, ease as Ease), gesture: d.gesture });
    }
  };
  const onUp = () => {
    if (drag.current) dispatch({ type: "endGesture" });
    drag.current = null;
    setRange(null);
  };

  const path = samples.map(([t, v], i) => `${i ? "L" : "M"}${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const zero = lo < 0 && hi > 0 ? y(0) : null;
  const easeName = selKey ? (selKey[2] === undefined ? "(auto)" : Array.isArray(selKey[2]) ? "(bezier)" : typeof selKey[2] === "object" ? "(spring)" : selKey[2]) : "";

  return (
    <div className="curves">
      <div className="curves-side" style={{ width: label }}>
        <select value={ch} onChange={(e) => setChannel(e.target.value)} title="Channel">
          {channels.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        {isVec ? (
          <div className="segmented small">
            <button className={comp === 0 ? "on" : ""} onClick={() => setComp(0)}>
              x
            </button>
            <button className={comp === 1 ? "on" : ""} onClick={() => setComp(1)}>
              y
            </button>
          </div>
        ) : null}
        {selKey ? (
          <>
            <span className="hint">
              Key {sel + 1}: {selKey[0].toFixed(3)} s → {keyVals[sel].toFixed(1)}
            </span>
            <label className="field">
              <span>Ease into this key</span>
              <select
                value={easeName}
                disabled={sel === 0}
                onChange={(e) => {
                  const v = e.target.value;
                  const next = v === "(bezier)" ? makeBezier(doc, clip, ch, sel) : setKeyEase(doc, clip, ch, sel, v === "(auto)" ? undefined : (v as Ease));
                  dispatch({ type: "edit", doc: next });
                }}
              >
                <option>(auto)</option>
                {EASING_NAMES.map((n) => (
                  <option key={n}>{n}</option>
                ))}
                <option>(bezier)</option>
                {easeName === "(spring)" ? <option disabled>(spring)</option> : null}
              </select>
            </label>
            {bez ? <span className="hint mono">cubic-bezier({bez.join(", ")})</span> : null}
          </>
        ) : (
          <span className="hint">Click a key to select it; drag to move it in time and value; double-click to add one.</span>
        )}
      </div>
      <svg
        ref={svg}
        className="curve-plot"
        width={width}
        height={HEIGHT}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={(e) => {
          const [t, v] = toTV(e);
          const existing = keys[0]?.[1];
          const value = Array.isArray(existing) ? (comp === 0 ? [v, (existing as [number, number])[1]] : [(existing as [number, number])[0], v]) : v;
          const next = setKey(doc, clip, ch, t, value as never);
          dispatch({ type: "edit", doc: next, select: { kind: "key", channel: ch, index: trackKeys(next, clip, ch).findIndex((k) => Math.abs(k[0] - t) < 1e-4) } });
        }}
      >
        {Array.from({ length: Math.floor(def.duration * 10) + 1 }, (_, i) => i / 10).map((t) => (
          <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={HEIGHT} className={Math.abs(t - Math.round(t)) < 1e-6 ? "grid major" : "grid"} />
        ))}
        {zero !== null ? <line x1={0} x2={width} y1={zero} y2={zero} className="grid zero" /> : null}
        <text x={4} y={12} className="axis">
          {hi.toFixed(1)}
        </text>
        <text x={4} y={HEIGHT - 4} className="axis">
          {lo.toFixed(1)}
        </text>
        <path d={path} className="curve" />
        {bez && sel > 0
          ? (() => {
              const a: [number, number] = [keys[sel - 1][0], keyVals[sel - 1]];
              const b: [number, number] = [keys[sel][0], keyVals[sel]];
              const [h1, h2] = easeHandles(a, b, bez);
              return (
                <g className="handles">
                  <line x1={x(a[0])} y1={y(a[1])} x2={x(h1[0])} y2={y(h1[1])} />
                  <line x1={x(b[0])} y1={y(b[1])} x2={x(h2[0])} y2={y(h2[1])} />
                  <circle cx={x(h1[0])} cy={y(h1[1])} r={5} onPointerDown={(e) => start(e, { kind: "handle", index: sel, which: 0, gesture: `h${++gestures}` })} />
                  <circle cx={x(h2[0])} cy={y(h2[1])} r={5} onPointerDown={(e) => start(e, { kind: "handle", index: sel, which: 1, gesture: `h${++gestures}` })} />
                </g>
              );
            })()
          : null}
        {keys.map((k, i) => (
          <rect
            key={i}
            x={x(k[0]) - 5}
            y={y(keyVals[i]) - 5}
            width={10}
            height={10}
            transform={`rotate(45 ${x(k[0])} ${y(keyVals[i])})`}
            className={i === sel ? "curve-key selected" : "curve-key"}
            onPointerDown={(e) => {
              dispatch({ type: "select", selection: { kind: "key", channel: ch, index: i } });
              start(e, { kind: "key", index: i, gesture: `k${++gestures}` });
            }}
          >
            <title>{`${k[0].toFixed(3)} s → ${keyVals[i].toFixed(2)}${typeof k[2] === "string" ? ` (${k[2]})` : Array.isArray(k[2]) ? " (bezier)" : ""}`}</title>
          </rect>
        ))}
      </svg>
    </div>
  );
}
