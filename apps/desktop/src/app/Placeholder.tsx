import type { LucideIcon } from "lucide-react";
import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import type { Collection } from "../project/paths";
import type { Item } from "../project/project";
import { useProject } from "../project/store";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { toastError } from "../ui/Toast";
import { newItemDialog } from "./actions";
import { ItemList } from "./ItemList";

/**
 * The page layout of a workspace that lists a collection (used by the phase-1 placeholders of
 * cast, sets, scenes and sequence): a header with the title and "New …", the items, and what the
 * full workspace will add.
 */
export function CollectionPage({ collection, title, icon, newLabel, coming, empty, detail }: { collection: Collection; title: string; icon: LucideIcon; newLabel: string; coming: ReactNode; empty: ReactNode; detail?(item: Item): ReactNode }) {
  const count = useProject((s) => s.manifest?.[collection].length ?? 0);
  const add = () => void newItemDialog(collection).catch((e) => toastError(`Could not create it`, e));
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>{title}</h1>
          <p className="muted tabular">
            {count} {count === 1 ? "item" : "items"}
          </p>
        </div>
        <Button variant="primary" icon={Plus} onClick={add}>
          {newLabel}
        </Button>
      </header>
      {count ? (
        <ItemList collection={collection} detail={detail} />
      ) : (
        <EmptyState icon={icon} title={`No ${title.toLowerCase()} yet`} actions={<Button variant="primary" icon={Plus} onClick={add}>{newLabel}</Button>}>
          {empty}
        </EmptyState>
      )}
      <aside className="page-coming">
        <strong>Coming in this workspace.</strong> {coming}
      </aside>
    </div>
  );
}
