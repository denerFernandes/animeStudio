import { Box, Eye, EyeOff, Image as ImageIcon, Layers, Lock, Plus, Unlock } from "lucide-react";
import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, useMemo, useRef, useState } from "react";
import type { SetDoc } from "../../project/schema";
import { Button, IconButton } from "../../ui/Button";
import { EmptyState } from "../../ui/EmptyState";
import { Menu, useContextMenu } from "../../ui/Menu";
import { addMenu } from "./adding";
import { deleteSelection, editSet, itemMenu, renameDialog } from "./commands";
import { type ItemRef, drawOrder, getItem, isHidden, isLocked, itemKey, metaOf, moveInOrder, parseKey, setFlag } from "./model";
import { select, useSetsUi } from "./state";

/**
 * The layers and props of a set in draw order, the topmost first (like the stage shows them):
 * click to select (Shift / Mod to add), drag to reorder (rewrites `z` as little as it can), the eye
 * and lock per row (editor-only state), double click or F2 to rename, ↑ / ↓ to move the selection.
 */
export function LayersPanel({ file, doc }: { file: string; doc: SetDoc }) {
  const selection = useSetsUi((s) => s.selection);
  const rows = useMemo(() => [...drawOrder(doc)].reverse(), [doc]);
  const meta = metaOf(doc);
  const list = useRef<HTMLDivElement>(null);
  const [drop, setDrop] = useState<{ index: number; y: number } | null>(null);
  const drag = useRef<{ ref: ItemRef; startY: number; moved: boolean } | null>(null);
  const anchor = useRef<string | null>(null);
  const [menuFor, setMenuFor] = useState<ItemRef[]>([]);
  const ctx = useContextMenu(() => itemMenu(file, menuFor));

  const click = (ref: ItemRef, e: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => {
    const key = itemKey(ref);
    if (e.metaKey || e.ctrlKey) select(selection.includes(key) ? selection.filter((k) => k !== key) : [...selection, key]);
    else if (e.shiftKey && anchor.current) {
      const keys = rows.map(itemKey);
      const a = keys.indexOf(anchor.current);
      const b = keys.indexOf(key);
      if (a >= 0 && b >= 0) select(keys.slice(Math.min(a, b), Math.max(a, b) + 1));
    } else select([key]);
    if (!e.shiftKey) anchor.current = key;
  };

  /** The insertion index (0 = above the first row) for a client y, and the line's y in the list. */
  const dropAt = (clientY: number): { index: number; y: number } => {
    const els = [...(list.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
    const top = list.current?.getBoundingClientRect().top ?? 0;
    for (let i = 0; i < els.length; i++) {
      const r = els[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) return { index: i, y: r.top - top + (list.current?.scrollTop ?? 0) };
    }
    const last = els[els.length - 1]?.getBoundingClientRect();
    return { index: els.length, y: last ? last.bottom - top + (list.current?.scrollTop ?? 0) : 0 };
  };

  const onPointerDown = (e: ReactPointerEvent, ref: ItemRef) => {
    if (e.button !== 0 || (e.target as Element).closest("button")) return;
    drag.current = { ref, startY: e.clientY, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientY - d.startY) < 4) return;
    d.moved = true;
    setDrop(dropAt(e.clientY));
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    const at = dropAt(e.clientY);
    setDrop(null);
    // Rows are top first: index i in the list is draw position n - i; without the moved row.
    const from = rows.findIndex((r) => itemKey(r) === itemKey(d.ref));
    const n = rows.length;
    const listIndex = at.index > from ? at.index - 1 : at.index;
    const to = n - 1 - listIndex;
    editSet((x) => moveInOrder(x, d.ref, to));
    select([itemKey(d.ref)]);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const keys = rows.map(itemKey);
    const cur = keys.indexOf(selection[selection.length - 1] ?? "");
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      const next = keys[Math.max(0, Math.min(keys.length - 1, cur + (e.key === "ArrowDown" ? 1 : -1)))];
      if (next) {
        select([next]);
        anchor.current = next;
        list.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(next)}"]`)?.focus();
      }
    } else if (e.key === "F2" || e.key === "Enter") {
      const r = parseKey(keys[cur] ?? "");
      if (r) (e.preventDefault(), void renameDialog(r));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      deleteSelection();
    }
  };

  const total = doc.layers.length + doc.props.length;
  return (
    <div className="sets-layers">
      <header className="sets-panel-head">
        <h3>Layers &amp; Props</h3>
        <span className="faint tabular">{total}</span>
        <Menu items={() => addMenu("layer")} label="Add a layer">
          <IconButton icon={Layers} size="sm" label="Add Layer" tooltipSide="bottom" />
        </Menu>
        <Menu items={() => addMenu("prop")} label="Add a prop">
          <IconButton icon={Plus} size="sm" label="Add Prop" tooltipSide="bottom" />
        </Menu>
      </header>
      {total === 0 ? (
        <EmptyState
          compact
          icon={Layers}
          title="Nothing in this set yet"
          actions={
            <div className="sets-empty-actions">
              <Menu items={() => addMenu("layer")} label="Add a layer">
                <Button size="sm" icon={Layers}>
                  Add Layer
                </Button>
              </Menu>
              <Menu items={() => addMenu("prop")} label="Add a prop">
                <Button size="sm" icon={Plus}>
                  Add Prop
                </Button>
              </Menu>
            </div>
          }
        >
          Layers are the painted backdrop (sky, hills, walls); props are things placed in it.
        </EmptyState>
      ) : (
        <div ref={list} className="sets-layer-list" role="listbox" aria-label="Layers and props, topmost first" aria-multiselectable onKeyDown={onKeyDown}>
          {rows.map((ref) => {
            const key = itemKey(ref);
            const it = getItem(doc, ref)!;
            const hidden = isHidden(doc, ref);
            const locked = isLocked(doc, ref);
            const on = selection.includes(key);
            const imported = !!meta.sources?.[key];
            const Icon = ref.kind === "layer" ? (imported ? ImageIcon : Layers) : imported ? ImageIcon : Box;
            return (
              <div
                key={key}
                data-row
                data-key={key}
                role="option"
                aria-selected={on}
                tabIndex={on || (!selection.length && ref === rows[0]) ? 0 : -1}
                className={`sets-layer ${on ? "is-selected" : ""} ${hidden ? "is-hidden" : ""}`}
                onClick={(e) => click(ref, e)}
                onDoubleClick={() => void renameDialog(ref)}
                onContextMenu={(e) => {
                  const refs = on ? selection.map(parseKey).filter((r): r is ItemRef => !!r) : [ref];
                  if (!on) select([key]);
                  setMenuFor(refs);
                  ctx.onContextMenu(e);
                }}
                onPointerDown={(e) => onPointerDown(e, ref)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={() => ((drag.current = null), setDrop(null))}
                title={`${ref.kind === "layer" ? "Layer" : "Prop"} ${ref.id}${imported ? ` (from ${meta.sources![key]})` : ""}`}
              >
                <Icon size={13} strokeWidth={1.75} aria-hidden className="sets-layer-icon" />
                <span className="sets-layer-name">{ref.id}</span>
                {it.parallax !== undefined && it.parallax !== 1 ? <span className="sets-layer-meta tabular" title="Parallax">×{it.parallax}</span> : null}
                {"tile" in it && it.tile ? <span className="sets-layer-meta" title="Tiled">tile</span> : null}
                <span className="sets-layer-meta tabular" title="z (draw order)">
                  {it.z ?? 0}
                </span>
                <IconButton
                  icon={locked ? Lock : Unlock}
                  size="sm"
                  label={locked ? "Unlock" : "Lock"}
                  shortcut="Mod+Shift+L"
                  className={`sets-layer-toggle ${locked ? "is-on" : ""}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    editSet((d) => setFlag(d, "locked", [ref]));
                  }}
                />
                <IconButton
                  icon={hidden ? EyeOff : Eye}
                  size="sm"
                  label={hidden ? "Show in the editor" : "Hide in the editor"}
                  shortcut="Mod+Shift+H"
                  className={`sets-layer-toggle ${hidden ? "is-on" : ""}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    editSet((d) => setFlag(d, "hidden", [ref]));
                  }}
                />
              </div>
            );
          })}
          {drop ? <div className="sets-drop-line" style={{ top: drop.y }} /> : null}
        </div>
      )}
      {ctx.menu}
    </div>
  );
}
