import { Copy, ExternalLink, Hash, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import type { Collection } from "../project/paths";
import type { Item } from "../project/project";
import { isDirty, useProject } from "../project/store";
import { IconButton } from "../ui/Button";
import { Menu, type MenuItem, useContextMenu } from "../ui/Menu";
import { toastError } from "../ui/Toast";
import { changeIdDialog, deleteItemDialog, duplicateItemAction, openItem, renameItemDialog } from "./actions";
import { KIND_ICON } from "./Shell";

const KIND = { cast: "character", sets: "set", scenes: "scene", sequences: "sequence" } as const;

const run = (title: string, f: () => Promise<unknown>) => () => void f().catch((e) => toastError(title, e));

/** The standard actions on a manifest item (open, rename, change id, duplicate, delete). */
export function itemActions(c: Collection, id: string): MenuItem[] {
  return [
    { label: "Open", icon: ExternalLink, onSelect: run("Could not open it", () => openItem(c, id)) },
    { label: "Rename…", icon: Pencil, shortcut: "F2", onSelect: run("Could not rename it", () => renameItemDialog(c, id)) },
    { label: "Change Id…", icon: Hash, onSelect: run("Could not change the id", () => changeIdDialog(c, id)) },
    { label: "Duplicate", icon: Copy, onSelect: run("Could not duplicate it", () => duplicateItemAction(c, id)) },
    "separator",
    { label: "Delete…", icon: Trash2, danger: true, onSelect: run("Could not delete it", () => deleteItemDialog(c, id)) },
  ];
}

function Row({ c, item, detail }: { c: Collection; item: Item; detail?: ReactNode }) {
  const open = useProject((s) => !!s.docs[item.file]);
  const dirty = useProject((s) => (s.docs[item.file] ? isDirty(s.docs[item.file]) : false));
  const ctx = useContextMenu(() => itemActions(c, item.id));
  const Icon = KIND_ICON[KIND[c]];
  return (
    <li
      className="item-row"
      onContextMenu={ctx.onContextMenu}
      onKeyDown={(e) => {
        if (e.key === "F2") (e.preventDefault(), run("Could not rename it", () => renameItemDialog(c, item.id))());
        if (e.key === "Delete" || e.key === "Backspace") (e.preventDefault(), run("Could not delete it", () => deleteItemDialog(c, item.id))());
      }}
    >
      <button type="button" className="item-row-main" onClick={run("Could not open it", () => openItem(c, item.id))} onDoubleClick={run("Could not open it", () => openItem(c, item.id))}>
        <span className="item-row-icon">
          <Icon size={15} strokeWidth={1.75} aria-hidden />
        </span>
        <span className="item-row-name">
          {item.name}
          {dirty ? <span className="item-row-dirty" aria-label="unsaved changes" /> : null}
        </span>
        <span className="item-row-id mono">{item.id}</span>
        <span className="item-row-detail">{detail}</span>
        {open ? <span className="item-row-badge">Open</span> : null}
      </button>
      <Menu items={() => itemActions(c, item.id)} label={`${item.name} actions`}>
        <IconButton icon={MoreHorizontal} label={`Actions for ${item.name}`} size="sm" />
      </Menu>
      {ctx.menu}
    </li>
  );
}

/** A collection of the manifest as a list: open on click, actions in a menu (and the context menu, F2, Delete). */
export function ItemList({ collection, detail }: { collection: Collection; detail?(item: Item): ReactNode }) {
  const items = useProject((s) => (s.manifest?.[collection] ?? []) as Item[]);
  return (
    <ul className="item-list" aria-label={collection}>
      {items.map((it) => (
        <Row key={it.id} c={collection} item={it} detail={detail?.(it)} />
      ))}
    </ul>
  );
}
