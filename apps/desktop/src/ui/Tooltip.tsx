import { type ReactElement, type ReactNode, type Ref, cloneElement, useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Kbd } from "./Kbd";

export interface TooltipProps {
  /** What the control does. */
  label: ReactNode;
  /** Its shortcut, drawn as keycaps. */
  shortcut?: string;
  side?: "top" | "bottom" | "left" | "right";
  /** One element that accepts ref, mouse and focus handlers (a button). */
  children: ReactElement<Record<string, unknown>>;
  /** Show at once (rails, toolbars after the first tooltip). Default 450 ms. */
  delay?: number;
}

let warmUntil = 0;

/**
 * A tooltip on hover and keyboard focus, positioned in a portal so panels never clip it. The
 * child gets `aria-describedby` while it shows.
 */
export function Tooltip({ label, shortcut, side = "bottom", children, delay = 450 }: TooltipProps) {
  const id = useId();
  const ref = useRef<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const show = useCallback(() => {
    clearTimeout(timer.current);
    const open = () => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const p = side === "top" ? { x: r.left + r.width / 2, y: r.top } : side === "left" ? { x: r.left, y: r.top + r.height / 2 } : side === "right" ? { x: r.right, y: r.top + r.height / 2 } : { x: r.left + r.width / 2, y: r.bottom };
      setPos(p);
    };
    if (Date.now() < warmUntil) open();
    else timer.current = setTimeout(open, delay);
  }, [delay, side]);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setPos((p) => {
      if (p) warmUntil = Date.now() + 600;
      return null;
    });
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const child = children.props as { onMouseEnter?: (e: unknown) => void; onMouseLeave?: (e: unknown) => void; onFocus?: (e: unknown) => void; onBlur?: (e: unknown) => void; onPointerDown?: (e: unknown) => void };
  return (
    <>
      {cloneElement(children, {
        ref: (el: HTMLElement | null) => {
          ref.current = el;
          // React 19 keeps the child's own ref in its props: keep it working.
          const own = (children.props as { ref?: Ref<HTMLElement> }).ref;
          if (typeof own === "function") own(el);
          else if (own) (own as { current: HTMLElement | null }).current = el;
        },
        "aria-describedby": pos ? id : undefined,
        onMouseEnter: (e: unknown) => (show(), child.onMouseEnter?.(e)),
        onMouseLeave: (e: unknown) => (hide(), child.onMouseLeave?.(e)),
        onFocus: (e: unknown) => {
          // Keyboard focus only: a click focuses too.
          if (ref.current?.matches(":focus-visible")) show();
          child.onFocus?.(e);
        },
        onBlur: (e: unknown) => (hide(), child.onBlur?.(e)),
        onPointerDown: (e: unknown) => (hide(), child.onPointerDown?.(e)),
      })}
      {pos && typeof document !== "undefined"
        ? createPortal(
            <div role="tooltip" id={id} className={`ui-tooltip ui-tooltip-${side}`} style={{ left: pos.x, top: pos.y }}>
              <span>{label}</span>
              {shortcut ? <Kbd shortcut={shortcut} /> : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
