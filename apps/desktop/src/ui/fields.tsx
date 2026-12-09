import type { LucideIcon } from "lucide-react";
import { type InputHTMLAttributes, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

/** A label over (or beside) a control, with an optional hint or error under it. */
export function Field({ label, hint, error, inline, children, htmlFor }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; inline?: boolean; children: ReactNode; htmlFor?: string }) {
  // Without `htmlFor`, the label names the first form control inside the field (so screen readers
  // and `getByLabel` find it), giving that control an id when it has none.
  const labelRef = useRef<HTMLLabelElement>(null);
  const autoId = useId();
  useLayoutEffect(() => {
    const el = labelRef.current;
    if (!el || htmlFor) return;
    const control = el.parentElement?.querySelector<HTMLElement>(".ui-field-control input:not([type=hidden]), .ui-field-control select, .ui-field-control textarea");
    if (!control) return el.removeAttribute("for");
    if (!control.id) control.id = `${autoId}control`;
    el.htmlFor = control.id;
  });
  return (
    <div className={`ui-field ${inline ? "ui-field-inline" : ""} ${error ? "has-error" : ""}`}>
      <label ref={labelRef} className="ui-field-label" htmlFor={htmlFor}>
        {label}
      </label>
      <div className="ui-field-control">{children}</div>
      {error ? (
        <div className="ui-field-error" role="alert">
          {error}
        </div>
      ) : hint ? (
        <div className="ui-field-hint">{hint}</div>
      ) : null}
    </div>
  );
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "size"> {
  value: string;
  /** Every keystroke. */
  onChange?(value: string): void;
  /** Enter or leaving the field with a changed value (Escape restores the value). */
  onCommit?(value: string): void;
  icon?: LucideIcon;
  size?: "sm" | "md";
}

/** A one-line text input. With `onCommit` only, it edits a draft and commits on Enter / blur. */
export function TextField({ value, onChange, onCommit, icon: Icon, size = "md", className, onKeyDown, onBlur, ...rest }: TextFieldProps) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const controlled = !!onChange;
  const commit = () => {
    if (onCommit && draft !== value) onCommit(draft);
  };
  return (
    <div className={`ui-input ui-input-${size} ${className ?? ""}`}>
      {Icon ? <Icon size={14} strokeWidth={1.75} aria-hidden className="ui-input-icon" /> : null}
      <input
        {...rest}
        value={controlled ? value : draft}
        onChange={(e) => (controlled ? onChange!(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !controlled) commit();
          if (e.key === "Escape" && !controlled) {
            setDraft(value);
            (e.target as HTMLInputElement).blur();
          }
          onKeyDown?.(e);
        }}
        onBlur={(e) => {
          if (!controlled) commit();
          onBlur?.(e);
        }}
      />
    </div>
  );
}

/** Evaluates a small arithmetic expression ("12*2+4", "(1+2)/3", "-5"); `null` if it is not one. */
export function evalExpression(text: string): number | null {
  const src = text.replace(/\s+/g, "");
  if (!src || !/^[-+*/().0-9eE]+$/.test(src)) return null;
  let i = 0;
  const peek = () => src[i];
  const num = (): number | null => {
    const m = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i.exec(src.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };
  const factor = (): number | null => {
    if (peek() === "-") return (i++, ((v) => (v === null ? null : -v))(factor()));
    if (peek() === "+") return (i++, factor());
    if (peek() === "(") {
      i++;
      const v = expr();
      if (peek() !== ")") return null;
      i++;
      return v;
    }
    return num();
  };
  const term = (): number | null => {
    let v = factor();
    while (v !== null && (peek() === "*" || peek() === "/")) {
      const op = src[i++];
      const r = factor();
      if (r === null) return null;
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  const expr = (): number | null => {
    let v = term();
    while (v !== null && (peek() === "+" || peek() === "-")) {
      const op = src[i++];
      const r = term();
      if (r === null) return null;
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const v = expr();
  return v !== null && i === src.length && Number.isFinite(v) ? v : null;
}

export interface NumberFieldProps {
  value: number;
  /** `gesture` is set while scrubbing (one id per drag), so the edits make one undo step. */
  onChange(value: number, o: { gesture: string | null }): void;
  /** A drag finished. */
  onGestureEnd?(): void;
  min?: number;
  max?: number;
  /** Arrow keys and scrubbing (Shift: ×10, Alt: ÷10). Default 1. */
  step?: number;
  /** Decimals shown (default: from `step`). */
  precision?: number;
  /** A short label inside the field on the left ("X", "W", "°"); dragging it scrubs. */
  prefix?: ReactNode;
  /** After the number ("px", "s", "%"). */
  unit?: string;
  disabled?: boolean;
  "aria-label"?: string;
  id?: string;
}

let scrubGestures = 0;

/**
 * A number input: type a value or a simple expression (Enter / blur commits, Escape restores),
 * arrow keys step it, dragging the prefix (or the field with Alt held) scrubs it. Tabular digits.
 */
export function NumberField({ value, onChange, onGestureEnd, min = -Infinity, max = Infinity, step = 1, precision, prefix, unit, disabled, id, ...aria }: NumberFieldProps) {
  const decimals = precision ?? Math.max(0, Math.min(4, -Math.floor(Math.log10(step))));
  const fmt = (v: number) => (Number.isFinite(v) ? String(Number(v.toFixed(decimals))) : "");
  const [draft, setDraft] = useState(fmt(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(fmt(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editing, decimals]);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const commit = () => {
    setEditing(false);
    const v = evalExpression(draft);
    if (v === null) return setDraft(fmt(value));
    const next = clamp(v);
    if (next !== value) onChange(next, { gesture: null });
    else setDraft(fmt(value));
  };
  const keyStep = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    const base = evalExpression(draft) ?? value;
    const next = clamp(Number((base + (e.key === "ArrowUp" ? 1 : -1) * step * mult).toFixed(6)));
    setDraft(fmt(next));
    onChange(next, { gesture: null });
  };

  const drag = useRef<{ x: number; start: number; gesture: string; moved: boolean } | null>(null);
  const onPointerDown = (e: ReactPointerEvent<HTMLElement>, always: boolean) => {
    if (disabled || e.button !== 0 || (!always && !e.altKey)) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, start: value, gesture: `scrub-${++scrubGestures}`, moved: false };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 3) return;
    d.moved = true;
    const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    const next = clamp(Number((d.start + Math.round(dx / 2) * step * mult).toFixed(6)));
    setDraft(fmt(next));
    onChange(next, { gesture: d.gesture });
  };
  const onPointerUp = () => {
    if (drag.current?.moved) onGestureEnd?.();
    drag.current = null;
  };

  const autoId = useId();
  return (
    <div className={`ui-input ui-number ${disabled ? "is-disabled" : ""}`} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      {prefix !== undefined ? (
        <span className="ui-number-prefix" onPointerDown={(e) => onPointerDown(e, true)} title="Drag to change">
          {prefix}
        </span>
      ) : null}
      <input
        id={id ?? autoId}
        inputMode="decimal"
        spellCheck={false}
        disabled={disabled}
        value={draft}
        aria-label={aria["aria-label"]}
        onPointerDown={(e) => onPointerDown(e, false)}
        onFocus={(e) => {
          setEditing(true);
          e.target.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          else if (e.key === "Escape") {
            setDraft(fmt(value));
            setEditing(false);
            requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
          } else keyStep(e);
        }}
      />
      {unit ? <span className="ui-number-unit">{unit}</span> : null}
    </div>
  );
}

export interface SelectOption<T extends string = string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

/** A native select styled like the other controls (native menus are the most accessible). */
export function Select<T extends string>({ value, options, onChange, disabled, size = "md", id, ...aria }: { value: T; options: SelectOption<T>[]; onChange(value: T): void; disabled?: boolean; size?: "sm" | "md"; id?: string; "aria-label"?: string }) {
  return (
    <div className={`ui-select ui-input-${size}`}>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)} aria-label={aria["aria-label"]}>
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {typeof o.label === "string" ? o.label : o.value}
          </option>
        ))}
      </select>
      <svg className="ui-select-chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden>
        <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/** A checkbox with its label. */
export function Checkbox({ checked, onChange, label, disabled, hint }: { checked: boolean; onChange(checked: boolean): void; label: ReactNode; disabled?: boolean; hint?: ReactNode }) {
  return (
    <label className={`ui-checkbox ${disabled ? "is-disabled" : ""}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="ui-checkbox-box" aria-hidden>
        <svg width="10" height="10" viewBox="0 0 10 10">
          <path d="M2 5.2 4.1 7.2 8 2.8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="ui-checkbox-text">
        {label}
        {hint ? <span className="ui-checkbox-hint">{hint}</span> : null}
      </span>
    </label>
  );
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const expandHex = (v: string) => (v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v).toLowerCase();

/** A colour: a swatch opening the system picker and the hex value as text. */
export function ColorField({ value, onChange, disabled, "aria-label": label }: { value: string; onChange(value: string, o: { gesture: string | null }): void; disabled?: boolean; "aria-label"?: string }) {
  const gesture = useRef(`color-${Math.random().toString(36).slice(2)}`);
  const swatch = HEX.test(value) ? expandHex(value) : "#000000";
  return (
    <div className={`ui-color ${disabled ? "is-disabled" : ""}`}>
      <label className="ui-color-swatch" style={{ background: value }}>
        <input type="color" value={swatch} disabled={disabled} aria-label={label ? `${label} (picker)` : "Colour picker"} onChange={(e) => onChange(e.target.value, { gesture: gesture.current })} onBlur={() => (gesture.current = `color-${Math.random().toString(36).slice(2)}`)} />
      </label>
      <TextField value={value} size="sm" disabled={disabled} aria-label={label} spellCheck={false} onCommit={(v) => HEX.test(v.trim()) && onChange(expandHex(v.trim()), { gesture: null })} />
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label?: ReactNode;
  icon?: LucideIcon;
  /** Accessible name (needed when there is only an icon). */
  title?: string;
}

/** A few mutually exclusive choices side by side (a radio group). */
export function Segmented<T extends string>({ value, options, onChange, size = "md", "aria-label": label }: { value: T; options: SegmentedOption<T>[]; onChange(value: T): void; size?: "sm" | "md"; "aria-label"?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (dir: number) => {
    const i = options.findIndex((o) => o.value === value);
    const next = options[(i + dir + options.length) % options.length];
    onChange(next.value);
    refs.current[options.indexOf(next)]?.focus();
  };
  return (
    <div className={`ui-segmented ui-segmented-${size}`} role="radiogroup" aria-label={label}>
      {options.map((o, i) => {
        const on = o.value === value;
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.title}
            title={o.title}
            tabIndex={on ? 0 : -1}
            className={on ? "is-on" : ""}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") (e.preventDefault(), move(1));
              if (e.key === "ArrowLeft" || e.key === "ArrowUp") (e.preventDefault(), move(-1));
            }}
          >
            {Icon ? <Icon size={14} strokeWidth={1.75} aria-hidden /> : null}
            {o.label !== undefined ? <span>{o.label}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
