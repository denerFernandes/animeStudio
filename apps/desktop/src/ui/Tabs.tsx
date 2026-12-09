import { type ReactNode, useRef } from "react";

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
  /** Shown after the label (a count). */
  badge?: ReactNode;
}

/** A row of tabs (`role="tablist"`, arrow keys move between them). Render the panel yourself with `id={tabPanelId(id)}`. */
export function Tabs<T extends string>({ value, tabs, onChange, "aria-label": label }: { value: T; tabs: TabItem<T>[]; onChange(id: T): void; "aria-label"?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (dir: number) => {
    const i = tabs.findIndex((t) => t.id === value);
    const j = (i + dir + tabs.length) % tabs.length;
    onChange(tabs[j].id);
    refs.current[j]?.focus();
  };
  return (
    <div className="ui-tabs" role="tablist" aria-label={label}>
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="tab"
          id={`tab-${t.id}`}
          aria-selected={t.id === value}
          aria-controls={tabPanelId(t.id)}
          tabIndex={t.id === value ? 0 : -1}
          className={t.id === value ? "is-on" : ""}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") (e.preventDefault(), move(1));
            if (e.key === "ArrowLeft") (e.preventDefault(), move(-1));
          }}
        >
          {t.label}
          {t.badge !== undefined ? <span className="ui-tabs-badge">{t.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export const tabPanelId = (id: string): string => `tabpanel-${id}`;
