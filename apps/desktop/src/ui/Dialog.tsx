import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { Button } from "./Button";
import { Field, TextField } from "./fields";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface DialogProps {
  open: boolean;
  title: ReactNode;
  /** Escape, the close button and a click on the backdrop. */
  onClose(): void;
  children?: ReactNode;
  /** Buttons, right-aligned (the primary one last). */
  footer?: ReactNode;
  width?: number;
  /** Focus this element first (else the first field, else the primary button). */
  initialFocus?: string;
}

/** A modal dialog: focus moves in and is trapped, Escape closes, focus returns to where it was. */
export function Dialog({ open, title, onClose, children, footer, width = 440, initialFocus }: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = (initialFocus && el?.querySelector<HTMLElement>(initialFocus)) || el?.querySelector<HTMLElement>("input, textarea, select") || el?.querySelector<HTMLElement>(".ui-button-primary") || el?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    if (first instanceof HTMLInputElement) first.select();
    return () => before?.focus?.();
  }, [open, initialFocus]);
  if (!open) return null;
  return createPortal(
    <div className="ui-dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onCloseRef.current()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="ui-dialog"
        style={{ width }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onCloseRef.current();
          } else if (e.key === "Tab") {
            const list = [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
            if (!list.length) return;
            const i = list.indexOf(document.activeElement as HTMLElement);
            if (e.shiftKey && i <= 0) (e.preventDefault(), list[list.length - 1].focus());
            else if (!e.shiftKey && i === list.length - 1) (e.preventDefault(), list[0].focus());
          }
        }}
      >
        <header className="ui-dialog-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="ui-dialog-close" aria-label="Close" onClick={() => onCloseRef.current()}>
            <X size={15} strokeWidth={1.75} aria-hidden />
          </button>
        </header>
        {children ? <div className="ui-dialog-body">{children}</div> : null}
        {footer ? <footer className="ui-dialog-footer">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------------------------
// Imperative dialogs: `await dialogs.confirm(…)` from anywhere (commands, the memory host, the
// embedded editor). Rendered by <DialogHost/> in the app root.

export interface Choice<T extends string> {
  id: T;
  label: string;
  variant?: "primary" | "secondary" | "danger" | "ghost";
}

type Pending =
  | { kind: "confirm"; title: string; message: ReactNode; okLabel: string; danger: boolean; resolve(v: boolean): void }
  | { kind: "alert"; title: string; message: ReactNode; resolve(v: undefined): void }
  | { kind: "prompt"; title: string; message?: ReactNode; label: string; value: string; okLabel: string; hint?: ReactNode; validate?(v: string): string | null; resolve(v: string | null): void }
  | { kind: "choose"; title: string; message: ReactNode; choices: Choice<string>[]; resolve(v: string | null): void };

const useDialogQueue = create<{ queue: Pending[] }>(() => ({ queue: [] }));

function push<T>(make: (resolve: (v: T) => void) => Pending): Promise<T> {
  return new Promise<T>((resolve) => {
    const item = make((v: T) => {
      useDialogQueue.setState((s) => ({ queue: s.queue.filter((p) => p !== item) }));
      resolve(v);
    });
    useDialogQueue.setState((s) => ({ queue: [...s.queue, item] }));
  });
}

/** The app's message boxes, as promises. */
export const dialogs = {
  confirm: (o: { title: string; message: ReactNode; okLabel?: string; danger?: boolean }): Promise<boolean> => push((resolve) => ({ kind: "confirm", okLabel: "OK", danger: false, ...o, resolve })),
  alert: (o: { title: string; message: ReactNode }): Promise<void> => push((resolve) => ({ kind: "alert", ...o, resolve })),
  /** Text from the user, or `null` when cancelled. `validate` returns an error message or `null`. */
  prompt: (o: { title: string; label: string; value?: string; message?: ReactNode; okLabel?: string; hint?: ReactNode; validate?(v: string): string | null }): Promise<string | null> =>
    push((resolve) => ({ kind: "prompt", value: "", okLabel: "OK", ...o, resolve })),
  /** One of several actions (e.g. Save / Don't save / Cancel), or `null` when dismissed. */
  choose: <T extends string>(o: { title: string; message: ReactNode; choices: Choice<T>[] }): Promise<T | null> => push((resolve) => ({ kind: "choose", ...o, resolve: resolve as (v: string | null) => void })) as Promise<T | null>,
};

function PromptDialog({ p }: { p: Extract<Pending, { kind: "prompt" }> }) {
  const [value, setValue] = useState(p.value);
  const error = p.validate?.(value) ?? null;
  const [touched, setTouched] = useState(false);
  const ok = () => {
    setTouched(true);
    if (!error) p.resolve(value);
  };
  return (
    <Dialog
      open
      title={p.title}
      onClose={() => p.resolve(null)}
      footer={
        <>
          <Button onClick={() => p.resolve(null)}>Cancel</Button>
          <Button variant="primary" onClick={ok} disabled={touched && !!error}>
            {p.okLabel}
          </Button>
        </>
      }
    >
      {p.message ? <p className="ui-dialog-message">{p.message}</p> : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ok();
        }}
      >
        <Field label={p.label} error={touched ? error : null} hint={p.hint}>
          <TextField
            value={value}
            onChange={(v) => {
              setValue(v);
              setTouched(true);
            }}
            autoFocus
            spellCheck={false}
          />
        </Field>
      </form>
    </Dialog>
  );
}

/** Renders the imperative dialogs (once, in the app root). */
export function DialogHost() {
  const queue = useDialogQueue((s) => s.queue);
  const p = queue[0];
  if (!p) return null;
  switch (p.kind) {
    case "confirm":
      return (
        <Dialog
          open
          title={p.title}
          onClose={() => p.resolve(false)}
          footer={
            <>
              <Button onClick={() => p.resolve(false)}>Cancel</Button>
              <Button variant={p.danger ? "danger" : "primary"} onClick={() => p.resolve(true)}>
                {p.okLabel}
              </Button>
            </>
          }
        >
          <div className="ui-dialog-message">{p.message}</div>
        </Dialog>
      );
    case "alert":
      return (
        <Dialog open title={p.title} onClose={() => p.resolve(undefined)} footer={<Button variant="primary" onClick={() => p.resolve(undefined)}>OK</Button>}>
          <div className="ui-dialog-message">{p.message}</div>
        </Dialog>
      );
    case "prompt":
      return <PromptDialog key={queue.length} p={p} />;
    case "choose":
      return (
        <Dialog
          open
          title={p.title}
          onClose={() => p.resolve(null)}
          footer={p.choices.map((c) => (
            <Button key={c.id} variant={c.variant ?? "secondary"} onClick={() => p.resolve(c.id)}>
              {c.label}
            </Button>
          ))}
        >
          <div className="ui-dialog-message">{p.message}</div>
        </Dialog>
      );
  }
}
