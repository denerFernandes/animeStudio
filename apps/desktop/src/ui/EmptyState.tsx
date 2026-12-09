import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** What a view shows when it has nothing yet: what it is for, what to do next, and the action as a button. */
export function EmptyState({ icon: Icon, title, children, actions, compact }: { icon?: LucideIcon; title: ReactNode; children?: ReactNode; actions?: ReactNode; compact?: boolean }) {
  return (
    <div className={`ui-empty ${compact ? "is-compact" : ""}`}>
      {Icon ? (
        <div className="ui-empty-icon" aria-hidden>
          <Icon size={compact ? 20 : 26} strokeWidth={1.5} />
        </div>
      ) : null}
      <h2 className="ui-empty-title">{title}</h2>
      {children ? <div className="ui-empty-body">{children}</div> : null}
      {actions ? <div className="ui-empty-actions">{actions}</div> : null}
    </div>
  );
}
