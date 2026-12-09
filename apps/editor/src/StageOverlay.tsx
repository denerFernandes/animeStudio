import { type CompiledScene, type RenderFrame, apply, cameraAt, invert, viewMatrix } from "@anime-studio/core";
import { type Dispatch, type PointerEvent as ReactPointerEvent, useRef, useState } from "react";
import type { SceneAction, SceneState } from "./scene-store";
import {
  type Bounds,
  type CameraGovernor,
  type Framing,
  type StageItem,
  aspectGuide,
  cameraGovernor,
  framingRect,
  governorTime,
  hitTest,
  insetRect,
  itemBounds,
  moveItem,
  placementOf,
  scaleItem,
  screenToSceneDelta,
  setFraming,
} from "./stage-model";

export type StageTool = "select" | "camera";

/** Guides drawn over the frame (or the camera's frame in the camera tool). */
export interface StageGuides {
  /** The 16:9 area (on a vertical scene: what a landscape crop keeps). */
  wide: boolean;
  /** The 9:16 area (on a landscape scene: what a vertical crop keeps). */
  tall: boolean;
  /** Action-safe (93 %) and title-safe (90 %) margins. */
  safe: boolean;
}

/** The framing the camera tool drags: the base camera, the governing move's target, or a rig's current pose (read only). */
export function governedFraming(doc: SceneState["doc"], real: CompiledScene | null, g: CameraGovernor, t: number): Framing {
  if (g.kind === "base") return { x: doc.camera?.x ?? doc.width / 2, y: doc.camera?.y ?? doc.height / 2, zoom: doc.camera?.zoom ?? 1 };
  if (real) {
    const c = cameraAt(real, g.kind === "move" ? governorTime(doc, g) : t);
    const a = doc.script?.[g.index] as { x?: number; y?: number; zoom?: number } | undefined;
    if (g.kind === "move" && a) return { x: a.x ?? c.x, y: a.y ?? c.y, zoom: a.zoom ?? c.zoom };
    return { x: c.x, y: c.y, zoom: c.zoom };
  }
  return { x: doc.width / 2, y: doc.height / 2, zoom: 1 };
}

type Drag =
  | { kind: "move"; item: StageItem; startDoc: SceneState["doc"]; x: number; y: number; m: ReturnType<typeof viewMatrix>; gesture: string; moved: boolean }
  | { kind: "scale"; item: StageItem; startDoc: SceneState["doc"]; anchor: [number, number]; d0: number; gesture: string }
  | { kind: "camera"; startDoc: SceneState["doc"]; g: CameraGovernor; start: Framing; x: number; y: number; m: ReturnType<typeof viewMatrix>; gesture: string; corner: boolean };

function Guides({ rect, guides, width, height }: { rect: Bounds; guides: StageGuides; width: number; height: number }) {
  const w = rect[2] - rect[0];
  const h = rect[3] - rect[1];
  const rects: { r: Bounds; cls: string; label?: string }[] = [];
  const aspect = width / height;
  if (guides.wide && Math.abs(aspect - 16 / 9) > 0.01) {
    const g = aspectGuide(w, h, 16 / 9);
    rects.push({ r: [rect[0] + g[0], rect[1] + g[1], rect[0] + g[2], rect[1] + g[3]], cls: "guide-aspect", label: "16:9" });
  }
  if (guides.tall && Math.abs(aspect - 9 / 16) > 0.01) {
    const g = aspectGuide(w, h, 9 / 16);
    rects.push({ r: [rect[0] + g[0], rect[1] + g[1], rect[0] + g[2], rect[1] + g[3]], cls: "guide-aspect", label: "9:16" });
  }
  if (guides.safe) {
    rects.push({ r: insetRect(rect, 0.93), cls: "guide-safe" });
    rects.push({ r: insetRect(rect, 0.9), cls: "guide-safe title" });
  }
  return (
    <g className="stage-guides">
      {rects.map(({ r, cls, label }, i) => (
        <g key={i} className={cls}>
          <rect x={r[0]} y={r[1]} width={r[2] - r[0]} height={r[3] - r[1]} vectorEffect="non-scaling-stroke" />
          {label ? (
            <text x={r[0] + 6} y={r[1] + 6} dominantBaseline="hanging" style={{ fontSize: Math.max(10, height / 60) }}>
              {label}
            </text>
          ) : null}
        </g>
      ))}
    </g>
  );
}

/**
 * The stage's interactive layer over the preview (an SVG in frame pixels): with playback stopped,
 * the select tool picks actors, props and layers by clicking, drags them (actors keep to the ground
 * unless Alt is held), scales them by the corner handle; the camera tool shows the camera's frame
 * in the world view and drags it (move) or its corner (zoom). Every drag is one undo step and
 * writes placement fields (or the camera framing), never keys.
 */
export function StageOverlay({
  state,
  dispatch,
  frame,
  shown,
  real,
  tool,
  guides,
}: {
  state: SceneState;
  dispatch: Dispatch<SceneAction>;
  /** The frame on screen (the camera's view, or the world view in the camera tool). */
  frame: RenderFrame | null;
  /** The compiled scene that frame was drawn from. */
  shown: CompiledScene | null;
  /** The scene with its own camera (the camera tool reads its framing from it). */
  real: CompiledScene | null;
  tool: StageTool;
  guides: StageGuides;
}) {
  const { doc, time: t } = state;
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [hover, setHover] = useState<StageItem | null>(null);
  const W = doc.width;
  const H = doc.height;
  const active = !state.playing && !!frame && !!shown;

  const toFrame = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = svg.current!.getBoundingClientRect();
    return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height];
  };
  const viewOf = (parallax: number) => viewMatrix(shown!, cameraAt(shown!, Math.min(t, shown!.duration)), parallax);

  // Camera tool: the governed framing as a rectangle in frame pixels (world view).
  const governor = cameraGovernor(doc, t);
  const framing = governedFraming(doc, real, governor, t);
  const camRect = (f: Framing): Bounds | null => {
    if (!shown) return null;
    const m = viewOf(1);
    const r = framingRect(doc, f);
    const a = apply(m, [r[0], r[1]]);
    const b = apply(m, [r[2], r[3]]);
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  };

  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!active || e.button !== 0) return;
    const [x, y] = toFrame(e);
    const gesture = `${tool}-${Date.now()}`;
    if (tool === "camera") {
      const r = camRect(framing);
      if (!r || governor.kind === "rig") return;
      const pad = (8 * W) / svg.current!.getBoundingClientRect().width;
      const corner = Math.abs(x - r[2]) < pad * 1.5 && Math.abs(y - r[3]) < pad * 1.5;
      if (!corner && !(x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3])) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { kind: "camera", startDoc: doc, g: governor, start: framing, x, y, m: viewOf(1), gesture, corner };
      return;
    }
    // The scale handle of the selected item first.
    if (state.item) {
      const b = itemBounds(doc, frame!, state.item);
      const p = placementOf(doc, state.item);
      const pad = (9 * W) / svg.current!.getBoundingClientRect().width;
      if (b && p && Math.abs(x - b[2]) < pad && Math.abs(y - b[3]) < pad) {
        const anchor = apply(viewOf(p.parallax), [p.x, p.y]) as [number, number];
        const d0 = Math.hypot(x - anchor[0], y - anchor[1]);
        if (d0 > 2) {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { kind: "scale", item: state.item, startDoc: doc, anchor, d0, gesture };
          return;
        }
      }
    }
    const hit = hitTest(doc, frame!, x, y);
    dispatch({ type: "item", item: hit });
    if (hit?.kind === "actor") dispatch({ type: "row", row: `actor:${hit.id}` });
    if (!hit) return;
    const p = placementOf(doc, hit)!;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { kind: "move", item: hit, startDoc: doc, x, y, m: viewOf(p.parallax), gesture, moved: false };
  };

  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) {
      if (active && tool === "select" && e.buttons === 0) {
        const [x, y] = toFrame(e);
        const h = hitTest(doc, frame!, x, y);
        if (h?.kind !== hover?.kind || h?.id !== hover?.id) setHover(h);
      }
      return;
    }
    const [x, y] = toFrame(e);
    if (d.kind === "move") {
      if (!d.moved && Math.hypot(x - d.x, y - d.y) < (3 * W) / svg.current!.getBoundingClientRect().width) return;
      d.moved = true;
      const [dx, dy] = screenToSceneDelta(d.m, x - d.x, y - d.y);
      dispatch({ type: "edit", doc: moveItem(d.startDoc, d.item, dx, dy, { free: e.altKey }), gesture: d.gesture });
    } else if (d.kind === "scale") {
      const factor = Math.hypot(x - d.anchor[0], y - d.anchor[1]) / d.d0;
      dispatch({ type: "edit", doc: scaleItem(d.startDoc, d.item, factor), gesture: d.gesture });
    } else {
      const [dx, dy] = screenToSceneDelta(d.m, x - d.x, y - d.y);
      let next: Framing;
      if (d.corner) {
        // The corner sets the half size: the zoom that puts the frame's corner under the pointer.
        const [sx, sy] = apply(invert(d.m), [x, y]);
        const half = Math.max(Math.abs(sx - d.start.x) / (W / 2), Math.abs(sy - d.start.y) / (H / 2));
        next = { ...d.start, zoom: Math.max(0.05, 1 / Math.max(1e-3, half)) };
      } else next = { ...d.start, x: d.start.x + dx, y: d.start.y + dy };
      dispatch({ type: "edit", doc: setFraming(d.startDoc, d.g, next), gesture: d.gesture });
    }
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d && (d.kind !== "move" || d.moved)) dispatch({ type: "endGesture" });
  };

  const sel = active && tool === "select" && state.item ? itemBounds(doc, frame!, state.item) : undefined;
  const hov = active && tool === "select" && hover && !(state.item && hover.kind === state.item.kind && hover.id === state.item.id) ? itemBounds(doc, frame!, hover) : undefined;
  const px = svg.current ? W / svg.current.getBoundingClientRect().width : 1;
  const cam = active && tool === "camera" ? camRect(framing) : null;
  const actual = active && tool === "camera" && real ? camRect(cameraAt(real, Math.min(t, real.duration))) : null;
  const differs = cam && actual && actual.some((v, i) => Math.abs(v - cam[i]) > 0.5);

  return (
    <svg
      ref={svg}
      className={`stage-overlay tool-${tool}${active ? " active" : ""}`}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => setHover(null)}
      style={{ strokeWidth: px }}
    >
      {tool === "select" ? <Guides rect={[0, 0, W, H]} guides={guides} width={W} height={H} /> : cam ? <Guides rect={cam} guides={guides} width={W} height={H} /> : null}
      {hov ? <rect className="stage-hover" x={hov[0]} y={hov[1]} width={hov[2] - hov[0]} height={hov[3] - hov[1]} /> : null}
      {sel ? (
        <g className="stage-selection">
          <rect x={sel[0]} y={sel[1]} width={sel[2] - sel[0]} height={sel[3] - sel[1]} />
          <rect className="stage-handle" x={sel[2] - 5 * px} y={sel[3] - 5 * px} width={10 * px} height={10 * px} />
        </g>
      ) : null}
      {differs && actual ? <rect className="stage-camera-actual" x={actual[0]} y={actual[1]} width={actual[2] - actual[0]} height={actual[3] - actual[1]} /> : null}
      {cam ? (
        <g className={`stage-camera${governor.kind === "rig" ? " rig" : ""}`}>
          <rect className="stage-camera-shade" x={cam[0]} y={cam[1]} width={cam[2] - cam[0]} height={cam[3] - cam[1]} />
          <rect x={cam[0]} y={cam[1]} width={cam[2] - cam[0]} height={cam[3] - cam[1]} />
          {governor.kind !== "rig" ? <rect className="stage-handle" x={cam[2] - 6 * px} y={cam[3] - 6 * px} width={12 * px} height={12 * px} /> : null}
          <text x={cam[0] + 6 * px} y={cam[3] - 6 * px} style={{ fontSize: 11 * px }}>
            {governor.kind === "base" ? "Base camera" : governor.kind === "move" ? `Camera move · script[${governor.index}]` : `Camera rig · script[${governor.index}] (key a move to drag)`} · zoom {framing.zoom.toFixed(2)}
          </text>
        </g>
      ) : null}
    </svg>
  );
}
