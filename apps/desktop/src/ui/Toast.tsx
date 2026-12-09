import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { create } from "zustand";

export interface ToastOptions {
  kind?: "info" | "success" | "warning" | "error";
  title: ReactNode;
  message?: ReactNode;
  /** A button in the toast. */
  action?: { label: string; run(): void };
  /** Milliseconds; 0 keeps it until dismissed. Default 4 s (errors 8 s). */
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
}

const useToasts = create<{ items: ToastItem[] }>(() => ({ items: [] }));
let nextId = 0;

/** Shows a toast; returns a function that dismisses it. */
export function toast(o: ToastOptions): () => void {
  const id = ++nextId;
  useToasts.setState((s) => ({ items: [...s.items.slice(-4), { kind: "info", ...o, id }] }));
  const dismiss = () => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }));
  const duration = o.duration ?? (o.kind === "error" ? 8000 : 4000);
  if (duration > 0) setTimeout(dismiss, duration);
  return dismiss;
}

/** A toast for a failed operation. */
export const toastError = (title: string, e: unknown): (() => void) => toast({ kind: "error", title, message: e instanceof Error ? e.message : String(e) });

const ICONS = { info: Info, success: CheckCircle2, warning: AlertTriangle, error: XCircle };

/** The toast stack (once, in the app root). Announced politely to screen readers. */
export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div className="ui-toaster" role="status" aria-live="polite">
      {items.map((t) => {
        const Icon = ICONS[t.kind ?? "info"];
        const dismiss = () => useToasts.setState((s) => ({ items: s.items.filter((x) => x.id !== t.id) }));
        return (
          <div key={t.id} className={`ui-toast is-${t.kind}`}>
            <Icon size={16} strokeWidth={1.75} aria-hidden className="ui-toast-icon" />
            <div className="ui-toast-text">
              <div className="ui-toast-title">{t.title}</div>
              {t.message ? <div className="ui-toast-message">{t.message}</div> : null}
            </div>
            {t.action ? (
              <button
                type="button"
                className="ui-toast-action"
                onClick={() => {
                  dismiss();
                  t.action!.run();
                }}
              >
                {t.action.label}
              </button>
            ) : null}
            <button type="button" className="ui-toast-close" aria-label="Dismiss" onClick={dismiss}>
              <X size={13} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        );
      })}
    </div>
  );
}
