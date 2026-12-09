import { ArrowDownToLine, ArrowUpToLine, ChevronDown, ChevronUp, Copy, Eye, EyeOff, Lock, Pencil, Trash2, Unlock } from "lucide-react";
import type { SetDoc } from "../../project/schema";
import { projectStore } from "../../project/store";
import { dialogs } from "../../ui/Dialog";
import type { MenuItem } from "../../ui/Menu";
import { toast } from "../../ui/Toast";
import { type ItemRef, duplicateItems, getItem, idProblem, isHidden, isLocked, itemKey, parseKey, removeItems, renameItem, setFlag, stepOrder, updateItems } from "./model";
import { select, useSetsUi } from "./state";

/**
 * Item operations of the set editor on the open set and the selection: shared by the command
 * palette, the stage's context menu, the layers panel and the toolbar.
 */

/** The set the sets workspace edits (its most recent tab). */
export const currentSetFile = (): string | null => projectStore().getState().lastOfKind.set ?? null;

export function currentSet(): { file: string; doc: SetDoc } | null {
  const file = currentSetFile();
  const d = file ? projectStore().getState().docs[file] : undefined;
  return file && d ? { file, doc: d.doc as SetDoc } : null;
}

/** The selected items that still exist in the set. */
export function selectedRefs(doc?: SetDoc): ItemRef[] {
  const d = doc ?? currentSet()?.doc;
  if (!d) return [];
  return useSetsUi
    .getState()
    .selection.map(parseKey)
    .filter((r): r is ItemRef => !!r && !!getItem(d, r));
}

export const hasSelection = (): boolean => selectedRefs().length > 0;

/** One undoable edit of the open set. */
export function editSet(f: (doc: SetDoc) => SetDoc, gesture: string | null = null): void {
  const c = currentSet();
  if (!c) return;
  const next = f(c.doc);
  if (next !== c.doc) projectStore().getState().edit(c.file, next, gesture);
}

const label = (refs: ItemRef[]) => (refs.length === 1 ? `"${refs[0].id}"` : `${refs.length} items`);

export function deleteSelection(refs = selectedRefs()): void {
  if (!refs.length) return;
  editSet((d) => removeItems(d, refs));
  select([]);
  toast({ title: `Deleted ${label(refs)}`, action: { label: "Undo", run: () => undoSet() } });
}

export function duplicateSelection(refs = selectedRefs()): void {
  if (!refs.length) return;
  let made: ItemRef[] = [];
  editSet((d) => {
    const r = duplicateItems(d, refs, [20, 20]);
    made = r.refs;
    return r.doc;
  });
  select(made.map(itemKey));
}

export function nudgeSelection(dx: number, dy: number): void {
  const c = currentSet();
  if (!c) return;
  const refs = selectedRefs(c.doc).filter((r) => !isLocked(c.doc, r));
  if (!refs.length) return;
  // Repeated nudges of the same items coalesce into one undo step.
  const gesture = `sets-nudge-${refs.map(itemKey).join(",")}`;
  editSet(
    (d) =>
      updateItems(
        d,
        refs.map((r) => {
          const it = getItem(d, r)!;
          return { ref: r, patch: { x: Math.round(((it.x ?? 0) + dx) * 100) / 100, y: Math.round(((it.y ?? 0) + dy) * 100) / 100 } };
        }),
      ),
    gesture,
  );
  clearTimeout(nudgeTimer);
  nudgeTimer = setTimeout(() => projectStore().getState().endGesture(c.file), 600);
}
let nudgeTimer: ReturnType<typeof setTimeout> | undefined;

/** Moves the selection in the draw order (the topmost first when raising, so they keep their order). */
export function orderSelection(step: 1 | -1 | "top" | "bottom", refs = selectedRefs()): void {
  if (!refs.length) return;
  editSet((d) => {
    const up = step === 1 || step === "top";
    const sorted = [...refs].sort((a, b) => {
      const za = getItem(d, a)?.z ?? 0;
      const zb = getItem(d, b)?.z ?? 0;
      return up ? zb - za : za - zb;
    });
    return sorted.reduce((x, r) => stepOrder(x, r, step), d);
  });
}

export function toggleFlag(flag: "hidden" | "locked", refs = selectedRefs()): void {
  if (!refs.length) return;
  editSet((d) => setFlag(d, flag, refs));
  if (flag === "locked") {
    const d = currentSet()?.doc;
    if (d && refs.every((r) => isLocked(d, r))) select([]);
  }
}

export async function renameDialog(ref: ItemRef): Promise<void> {
  const c = currentSet();
  if (!c) return;
  const id = await dialogs.prompt({
    title: `Rename ${ref.kind} "${ref.id}"`,
    label: "Id",
    value: ref.id,
    okLabel: "Rename",
    hint: "Scenes this set is already applied to keep the old id until the set is applied again.",
    validate: (v) => idProblem(c.doc, ref.kind, v.trim(), ref.id),
  });
  if (id === null || id.trim() === ref.id) return;
  editSet((d) => renameItem(d, ref, id.trim()));
  select([itemKey({ kind: ref.kind, id: id.trim() })]);
}

export function undoSet(): void {
  const f = currentSetFile();
  if (f) projectStore().getState().undo(f);
}

/** The context menu of items (on the stage and in the layers panel). */
export function itemMenu(file: string, refs: ItemRef[]): MenuItem[] {
  const d = projectStore().getState().docs[file]?.doc as SetDoc | undefined;
  if (!d || !refs.length) return [];
  const hidden = refs.every((r) => isHidden(d, r));
  const locked = refs.every((r) => isLocked(d, r));
  return [
    ...(refs.length === 1 ? [{ label: "Rename…", icon: Pencil, onSelect: () => void renameDialog(refs[0]) }] : []),
    { label: "Duplicate", icon: Copy, shortcut: "Mod+D", onSelect: () => duplicateSelection(refs) },
    "separator",
    { label: "Bring to Front", icon: ArrowUpToLine, shortcut: "Mod+Shift+]", onSelect: () => orderSelection("top", refs) },
    { label: "Bring Forward", icon: ChevronUp, shortcut: "Mod+]", onSelect: () => orderSelection(1, refs) },
    { label: "Send Backward", icon: ChevronDown, shortcut: "Mod+[", onSelect: () => orderSelection(-1, refs) },
    { label: "Send to Back", icon: ArrowDownToLine, shortcut: "Mod+Shift+[", onSelect: () => orderSelection("bottom", refs) },
    "separator",
    { label: hidden ? "Show" : "Hide", icon: hidden ? Eye : EyeOff, shortcut: "Mod+Shift+H", onSelect: () => toggleFlag("hidden", refs) },
    { label: locked ? "Unlock" : "Lock", icon: locked ? Unlock : Lock, shortcut: "Mod+Shift+L", onSelect: () => toggleFlag("locked", refs) },
    "separator",
    { label: "Delete", icon: Trash2, shortcut: "Delete", danger: true, onSelect: () => deleteSelection(refs) },
  ];
}
