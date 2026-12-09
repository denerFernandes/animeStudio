import type { LucideIcon } from "lucide-react";
import { type ReactElement, type MouseEvent as ReactMouseEvent, cloneElement, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Kbd } from "./Kbd";

export type MenuItem =
  | {
      label: string;
      icon?: LucideIcon;
      shortcut?: string;
      onSelect(): void;
      disabled?: boolean;
      danger?: boolean;
      /** A check mark (toggles, radio-like choices). */
      checked?: boolean;
    }
  | "separator";

/** A list of menu items at a point (`role="menu"`, arrow keys, Enter, Escape, type-ahead). */
export function MenuList({ items, x, y, onClose, label }: { items: MenuItem[]; x: number; y: number; onClose(): void; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [focus, setFocus] = useState(-1);
  const actionable = items.map((it, i) => (it !== "separator" && !it.disabled ? i : -1)).filter((i) => i >= 0);

  // Keep inside the window.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ x: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)), y: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)) });
    el.focus();
  }, [x, y]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onBlur = () => onClose();
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [onClose]);

  const choose = (i: number) => {
    const it = items[i];
    if (it === "separator" || it.disabled) return;
    onClose();
    it.onSelect();
  };

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      className="ui-menu"
      style={{ left: pos.x, top: pos.y }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        const at = actionable.indexOf(focus);
        if (e.key === "ArrowDown") (e.preventDefault(), setFocus(actionable[(at + 1) % actionable.length] ?? -1));
        else if (e.key === "ArrowUp") (e.preventDefault(), setFocus(actionable[(at - 1 + actionable.length) % actionable.length] ?? -1));
        else if (e.key === "Home") (e.preventDefault(), setFocus(actionable[0] ?? -1));
        else if (e.key === "End") (e.preventDefault(), setFocus(actionable[actionable.length - 1] ?? -1));
        else if ((e.key === "Enter" || e.key === " ") && focus >= 0) (e.preventDefault(), choose(focus));
        else if (e.key === "Escape" || e.key === "Tab") (e.preventDefault(), e.stopPropagation(), onClose());
        else if (e.key.length === 1) {
          const k = e.key.toLowerCase();
          const hit = actionable.find((i) => (items[i] as { label: string }).label.toLowerCase().startsWith(k));
          if (hit !== undefined) setFocus(hit);
        }
      }}
    >
      {items.map((it, i) =>
        it === "separator" ? (
          <div key={i} role="separator" className="ui-menu-separator" />
        ) : (
          <div
            key={i}
            role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={it.checked}
            aria-disabled={it.disabled || undefined}
            className={`ui-menu-item ${i === focus ? "is-focus" : ""} ${it.danger ? "is-danger" : ""} ${it.disabled ? "is-disabled" : ""}`}
            onPointerEnter={() => !it.disabled && setFocus(i)}
            onClick={() => choose(i)}
          >
            <span className="ui-menu-icon">{it.icon ? <it.icon size={14} strokeWidth={1.75} aria-hidden /> : it.checked ? "✓" : null}</span>
            <span className="ui-menu-label">{it.label}</span>
            {it.shortcut ? <Kbd shortcut={it.shortcut} /> : null}
          </div>
        ),
      )}
    </div>,
    document.body,
  );
}

/** A button that opens a menu under it. `children` is the trigger (a Button or IconButton). */
export function Menu({ items, children, label }: { items: MenuItem[] | (() => MenuItem[]); children: ReactElement<Record<string, unknown>>; label?: string }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const close = useCallback(() => {
    setAt(null);
    trigger.current?.focus();
  }, []);
  const open = (e: ReactMouseEvent<HTMLElement>) => {
    trigger.current = e.currentTarget;
    const r = e.currentTarget.getBoundingClientRect();
    setAt({ x: r.left, y: r.bottom + 4 });
  };
  return (
    <>
      {cloneElement(children, { onClick: open, "aria-haspopup": "menu", "aria-expanded": !!at })}
      {at ? <MenuList items={typeof items === "function" ? items() : items} x={at.x} y={at.y} onClose={close} label={label} /> : null}
    </>
  );
}

/** A context menu: spread `onContextMenu` on the target and render `menu`. */
export function useContextMenu(items: MenuItem[] | (() => MenuItem[])): { onContextMenu(e: ReactMouseEvent): void; menu: ReactElement | null } {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const close = useCallback(() => setAt(null), []);
  return {
    onContextMenu: (e) => {
      e.preventDefault();
      e.stopPropagation();
      setAt({ x: e.clientX, y: e.clientY });
    },
    menu: at ? <MenuList items={typeof items === "function" ? items() : items} x={at.x} y={at.y} onClose={close} /> : null,
  };
}
