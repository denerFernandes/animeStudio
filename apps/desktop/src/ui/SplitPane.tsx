import { type PointerEvent as ReactPointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";

export interface SplitPaneProps {
  /** `horizontal`: side by side (a vertical divider); `vertical`: stacked. */
  direction?: "horizontal" | "vertical";
  /** Size of the first pane (or the second with `sizeOf: "second"`), in px. */
  initial: number;
  min?: number;
  max?: number;
  /** Which pane has the fixed size (the other takes the rest). Default the first. */
  sizeOf?: "first" | "second";
  /** Remembers the size in `localStorage` under this key. */
  storageKey?: string;
  children: [ReactNode, ReactNode];
  className?: string;
}

/** Two panes with a draggable divider (also moved with the arrow keys when focused; double-click resets). */
export function SplitPane({ direction = "horizontal", initial, min = 120, max = 2000, sizeOf = "first", storageKey, children, className }: SplitPaneProps) {
  const key = storageKey ? `animestudio.split.${storageKey}` : null;
  const [size, setSize] = useState(() => {
    const saved = key && typeof localStorage !== "undefined" ? Number(localStorage.getItem(key)) : NaN;
    return Number.isFinite(saved) && saved > 0 ? saved : initial;
  });
  useEffect(() => {
    if (key) localStorage.setItem(key, String(Math.round(size)));
  }, [key, size]);
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: number; size: number } | null>(null);
  const horizontal = direction === "horizontal";
  const clamp = useCallback((v: number) => Math.max(min, Math.min(max, v)), [min, max]);

  const onPointerDown = (e: ReactPointerEvent) => {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { start: horizontal ? e.clientX : e.clientY, size };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const delta = (horizontal ? e.clientX : e.clientY) - d.start;
    setSize(clamp(d.size + (sizeOf === "first" ? delta : -delta)));
  };
  const template = sizeOf === "first" ? `${size}px 1px minmax(0, 1fr)` : `minmax(0, 1fr) 1px ${size}px`;
  return (
    <div ref={root} className={`ui-split ui-split-${direction} ${className ?? ""}`} style={horizontal ? { gridTemplateColumns: template } : { gridTemplateRows: template }}>
      <div className="ui-split-pane">{children[0]}</div>
      <div
        className="ui-split-divider"
        role="separator"
        tabIndex={0}
        aria-orientation={horizontal ? "vertical" : "horizontal"}
        aria-valuenow={Math.round(size)}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-label="Resize"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        onDoubleClick={() => setSize(initial)}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 48 : 12;
          const grow = sizeOf === "first" ? 1 : -1;
          if (e.key === (horizontal ? "ArrowRight" : "ArrowDown")) (e.preventDefault(), setSize((s) => clamp(s + step * grow)));
          if (e.key === (horizontal ? "ArrowLeft" : "ArrowUp")) (e.preventDefault(), setSize((s) => clamp(s - step * grow)));
        }}
      />
      <div className="ui-split-pane">{children[1]}</div>
    </div>
  );
}
