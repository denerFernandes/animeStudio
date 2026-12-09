import { ChevronRight } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

/** A titled section of a sidebar or inspector; collapsible when `collapsible` (state kept per `storageKey`). */
export function Panel({ title, actions, collapsible, defaultOpen = true, storageKey, children, className, flush }: { title: ReactNode; actions?: ReactNode; collapsible?: boolean; defaultOpen?: boolean; storageKey?: string; children: ReactNode; className?: string; flush?: boolean }) {
  const key = storageKey ? `animestudio.panel.${storageKey}` : null;
  const [open, setOpen] = useState(() => {
    if (!key || typeof localStorage === "undefined") return defaultOpen;
    const v = localStorage.getItem(key);
    return v === null ? defaultOpen : v === "1";
  });
  const id = useId();
  const toggle = () => {
    setOpen((o) => {
      if (key) localStorage.setItem(key, o ? "0" : "1");
      return !o;
    });
  };
  return (
    <section className={`ui-panel ${open ? "is-open" : "is-closed"} ${className ?? ""}`}>
      <header className="ui-panel-header">
        {collapsible ? (
          <button type="button" className="ui-panel-toggle" aria-expanded={open} aria-controls={id} onClick={toggle}>
            <ChevronRight size={12} strokeWidth={2} aria-hidden className="ui-panel-chevron" />
            <h3>{title}</h3>
          </button>
        ) : (
          <h3>{title}</h3>
        )}
        {actions ? <div className="ui-panel-actions">{actions}</div> : null}
      </header>
      {open ? (
        <div id={id} className={`ui-panel-body ${flush ? "is-flush" : ""}`}>
          {children}
        </div>
      ) : null}
    </section>
  );
}
