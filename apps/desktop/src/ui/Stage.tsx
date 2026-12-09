import type { RenderFrame } from "@anime-studio/core";
import { ToonFrame } from "@anime-studio/react";
import { Maximize, Minus, Plus } from "lucide-react";
import { type PointerEvent as ReactPointerEvent, type ReactNode, forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { IconButton } from "./Button";

/** The stage's view: how scene coordinates map to the stage's box. */
export interface StageView {
  zoom: number;
  /** Screen position (px, in the stage's box) of the scene's origin. */
  x: number;
  y: number;
}

/** What a stage hands to its overlay and to its parent (`ref`). */
export interface StageApi {
  view: StageView;
  /** A client point (a pointer event's `clientX/Y`) in scene coordinates. */
  toScene(clientX: number, clientY: number): [number, number];
  /** A scene point in the stage box's pixels. */
  toScreen(x: number, y: number): [number, number];
  fit(): void;
  /** Zooms keeping a client point still (default the box's centre). */
  zoomTo(zoom: number, clientX?: number, clientY?: number): void;
}

export interface StageProps {
  /** The content's size in scene units (a scene's or set's width / height). */
  width: number;
  height: number;
  /** An engine frame drawn on the stage (`ToonFrame`). */
  frame?: RenderFrame | null;
  /** Content drawn in scene units over the frame (absolutely positioned HTML). */
  children?: ReactNode;
  /** SVG drawn in scene coordinates over everything (handles, guides); sizes in screen px divide by `api.view.zoom`. */
  overlay?(api: StageApi): ReactNode;
  /** Rulers along the top and left edges, in scene units. */
  rulers?: boolean;
  /** Changing it fits the content again (a new document). */
  fitKey?: unknown;
  /** Pointer events on the empty stage (outside overlay handles) pan with the primary button too. Default true. */
  panOnBackground?: boolean;
  /** Zoom controls in a corner. Default true. */
  controls?: boolean;
  onViewChange?(view: StageView): void;
  /** Accessible name. */
  label?: string;
  className?: string;
}

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 16;
const RULER = 20;
const PAD = 32;

/**
 * A pan / zoom canvas hosting a `ToonFrame` with an SVG overlay for handles. Wheel zooms at the
 * cursor, dragging the background (or the middle button, or Space + drag) pans; when focused,
 * `F` fits, `0` is 100 %, `+` / `-` zoom.
 */
export const Stage = forwardRef<StageApi, StageProps>(function Stage({ width, height, frame, children, overlay, rulers, fitKey, panOnBackground = true, controls = true, onViewChange, label, className }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<StageView>({ zoom: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const fitted = useRef(false);
  const space = useRef(false);
  const inset = rulers ? RULER : 0;

  const update = useCallback(
    (v: StageView) => {
      setView(v);
      onViewChange?.(v);
    },
    [onViewChange],
  );

  const fit = useCallback(() => {
    const el = box.current;
    if (!el || !width || !height) return;
    const w = el.clientWidth - inset;
    const h = el.clientHeight - inset;
    if (w <= 0 || h <= 0) return;
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min((w - 2 * PAD) / width, (h - 2 * PAD) / height)));
    update({ zoom, x: inset + (w - width * zoom) / 2, y: inset + (h - height * zoom) / 2 });
  }, [width, height, inset, update]);

  const zoomTo = useCallback(
    (zoom: number, clientX?: number, clientY?: number) => {
      const el = box.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const px = clientX === undefined ? r.width / 2 : clientX - r.left;
      const py = clientY === undefined ? r.height / 2 : clientY - r.top;
      const v = viewRef.current;
      const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
      update({ zoom: z, x: px - ((px - v.x) / v.zoom) * z, y: py - ((py - v.y) / v.zoom) * z });
    },
    [update],
  );

  const api: StageApi = {
    view,
    toScene: (cx, cy) => {
      const r = box.current?.getBoundingClientRect();
      return [(cx - (r?.left ?? 0) - view.x) / view.zoom, (cy - (r?.top ?? 0) - view.y) / view.zoom];
    },
    toScreen: (x, y) => [view.x + x * view.zoom, view.y + y * view.zoom],
    fit,
    zoomTo,
  };
  useImperativeHandle(ref, () => api);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
      if (!fitted.current && el.clientWidth > 0) {
        fitted.current = true;
        fit();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);
  useEffect(() => {
    if (fitted.current) fit();
    // Re-fit on a new document only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, width, height]);

  // Wheel: zoom at the cursor (a pinch on a trackpad arrives as a wheel with ctrlKey).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = viewRef.current;
      if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.5 && e.deltaMode === 0 && Math.abs(e.deltaX) > 0) {
        // Two-finger horizontal scroll on a trackpad pans.
        update({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
        return;
      }
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      zoomTo(v.zoom * factor, e.clientX, e.clientY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomTo, update]);

  const pan = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const onPointerDown = (e: ReactPointerEvent) => {
    const onHandle = (e.target as Element).closest?.("[data-stage-handle]");
    const wantsPan = e.button === 1 || (e.button === 0 && (space.current || (panOnBackground && !onHandle)));
    if (!wantsPan) return;
    e.preventDefault();
    box.current?.focus({ preventScroll: true });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pan.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const p = pan.current;
    if (!p) return;
    update({ ...viewRef.current, x: p.vx + e.clientX - p.x, y: p.vy + e.clientY - p.y });
  };

  return (
    <div
      ref={box}
      className={`ui-stage ${className ?? ""}`}
      tabIndex={0}
      role="application"
      aria-label={label ?? "Stage"}
      aria-roledescription="canvas"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => (pan.current = null)}
      onPointerCancel={() => (pan.current = null)}
      onKeyDown={(e) => {
        if (e.metaKey || e.ctrlKey) return;
        if (e.key === " ") (space.current = true), e.preventDefault();
        else if (e.key === "f" || e.key === "F") fit();
        else if (e.key === "0") zoomTo(1);
        else if (e.key === "+" || e.key === "=") zoomTo(view.zoom * 1.25);
        else if (e.key === "-" || e.key === "_") zoomTo(view.zoom / 1.25);
      }}
      onKeyUp={(e) => {
        if (e.key === " ") space.current = false;
      }}
    >
      <div className="ui-stage-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, width, height }}>
        <div className="ui-stage-paper" style={{ width, height }} />
        {frame ? <ToonFrame frame={frame} width={width} height={height} style={{ position: "absolute", inset: 0 }} /> : null}
        {children}
      </div>
      {overlay ? (
        <svg className="ui-stage-overlay" width={size.w} height={size.h}>
          <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>{overlay(api)}</g>
        </svg>
      ) : null}
      {rulers ? <Rulers view={view} w={size.w} h={size.h} /> : null}
      {controls ? (
        <div className="ui-stage-controls" onPointerDown={(e) => e.stopPropagation()}>
          <IconButton icon={Minus} size="sm" label="Zoom out" shortcut="-" tooltipSide="top" onClick={() => zoomTo(view.zoom / 1.25)} />
          <button type="button" className="ui-stage-zoom" onClick={() => zoomTo(1)} title="Zoom to 100% (0)">
            {Math.round(view.zoom * 100)}%
          </button>
          <IconButton icon={Plus} size="sm" label="Zoom in" shortcut="+" tooltipSide="top" onClick={() => zoomTo(view.zoom * 1.25)} />
          <IconButton icon={Maximize} size="sm" label="Fit" shortcut="F" tooltipSide="top" onClick={fit} />
        </div>
      ) : null}
    </div>
  );
});

/** Tick spacing (scene units) giving about 80 px between labelled ticks. */
function tickStep(zoom: number): number {
  const raw = 80 / zoom;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (p * m >= raw) return p * m;
  return p * 10;
}

function Rulers({ view, w, h }: { view: StageView; w: number; h: number }) {
  const step = tickStep(view.zoom);
  const ticks = (from: number, to: number) => {
    const out: number[] = [];
    for (let v = Math.ceil(from / step) * step; v <= to; v += step) out.push(v);
    return out;
  };
  const xs = ticks(-view.x / view.zoom, (w - view.x) / view.zoom);
  const ys = ticks(-view.y / view.zoom, (h - view.y) / view.zoom);
  return (
    <svg className="ui-stage-rulers" width={w} height={h} aria-hidden>
      <rect x={0} y={0} width={w} height={RULER} className="ui-ruler-bg" />
      <rect x={0} y={0} width={RULER} height={h} className="ui-ruler-bg" />
      {xs.map((v) => {
        const x = view.x + v * view.zoom;
        return x < RULER ? null : (
          <g key={`x${v}`}>
            <line x1={x} x2={x} y1={RULER - 6} y2={RULER} />
            <text x={x + 3} y={11}>
              {Math.round(v)}
            </text>
          </g>
        );
      })}
      {ys.map((v) => {
        const y = view.y + v * view.zoom;
        return y < RULER ? null : (
          <g key={`y${v}`}>
            <line x1={RULER - 6} x2={RULER} y1={y} y2={y} />
            <text x={11} y={y + 3} transform={`rotate(-90 11 ${y + 3})`}>
              {Math.round(v)}
            </text>
          </g>
        );
      })}
      <rect x={0} y={0} width={RULER} height={RULER} className="ui-ruler-corner" />
    </svg>
  );
}
