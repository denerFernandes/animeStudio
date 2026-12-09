import { ChevronRight, type LucideIcon } from "lucide-react";
import { type MouseEvent as ReactMouseEvent, type ReactNode, useMemo, useRef, useState } from "react";

export interface TreeNode {
  id: string;
  label: ReactNode;
  icon?: LucideIcon;
  /** Right-aligned detail (a count, a kind). */
  meta?: ReactNode;
  children?: TreeNode[];
  /** Muted (hidden layers, missing files). */
  muted?: boolean;
}

export interface TreeProps {
  nodes: TreeNode[];
  selected?: string | null;
  onSelect?(id: string): void;
  /** Double click or Enter. */
  onActivate?(id: string): void;
  onContextMenu?(id: string, e: ReactMouseEvent): void;
  /** Initially expanded ids (default: all). */
  defaultExpanded?: string[];
  "aria-label"?: string;
}

interface Row {
  node: TreeNode;
  depth: number;
  parent: string | null;
}

/** A keyboard-navigable tree (`role="tree"`): ↑/↓ move, →/← expand / collapse or go to the parent, Enter activates. */
export function Tree({ nodes, selected, onSelect, onActivate, onContextMenu, defaultExpanded, "aria-label": label }: TreeProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    if (defaultExpanded) return new Set(defaultExpanded);
    const all = new Set<string>();
    const walk = (ns: TreeNode[]) => ns.forEach((n) => n.children?.length && (all.add(n.id), walk(n.children)));
    walk(nodes);
    return all;
  });
  const [focus, setFocus] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLDivElement>());

  const rows = useMemo(() => {
    const out: Row[] = [];
    const walk = (ns: TreeNode[], depth: number, parent: string | null) => {
      for (const n of ns) {
        out.push({ node: n, depth, parent });
        if (n.children?.length && expanded.has(n.id)) walk(n.children, depth + 1, n.id);
      }
    };
    walk(nodes, 0, null);
    return out;
  }, [nodes, expanded]);

  const current = focus ?? selected ?? rows[0]?.node.id ?? null;
  const go = (id: string | undefined) => {
    if (!id) return;
    setFocus(id);
    onSelect?.(id);
    refs.current.get(id)?.focus();
  };
  const toggle = (id: string, open?: boolean) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (open ?? !n.has(id)) n.add(id);
      else n.delete(id);
      return n;
    });

  return (
    <div className="ui-tree" role="tree" aria-label={label}>
      {rows.map(({ node, depth, parent }, i) => {
        const hasKids = !!node.children?.length;
        const open = expanded.has(node.id);
        const Icon = node.icon;
        return (
          <div
            key={node.id}
            ref={(el) => {
              if (el) refs.current.set(node.id, el);
              else refs.current.delete(node.id);
            }}
            role="treeitem"
            aria-level={depth + 1}
            aria-expanded={hasKids ? open : undefined}
            aria-selected={selected === node.id}
            tabIndex={current === node.id ? 0 : -1}
            className={`ui-tree-row ${selected === node.id ? "is-selected" : ""} ${node.muted ? "is-muted" : ""}`}
            style={{ paddingLeft: 6 + depth * 14 }}
            onClick={() => {
              setFocus(node.id);
              onSelect?.(node.id);
            }}
            onDoubleClick={() => onActivate?.(node.id)}
            onContextMenu={(e) => {
              onSelect?.(node.id);
              onContextMenu?.(node.id, e);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") (e.preventDefault(), go(rows[i + 1]?.node.id));
              else if (e.key === "ArrowUp") (e.preventDefault(), go(rows[i - 1]?.node.id));
              else if (e.key === "ArrowRight") {
                e.preventDefault();
                if (hasKids && !open) toggle(node.id, true);
                else if (hasKids) go(node.children![0].id);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                if (hasKids && open) toggle(node.id, false);
                else if (parent) go(parent);
              } else if (e.key === "Enter") (e.preventDefault(), onActivate?.(node.id));
            }}
          >
            <span
              className={`ui-tree-twisty ${hasKids ? "" : "is-leaf"} ${open ? "is-open" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                if (hasKids) toggle(node.id);
              }}
              aria-hidden
            >
              {hasKids ? <ChevronRight size={12} strokeWidth={2} /> : null}
            </span>
            {Icon ? <Icon size={14} strokeWidth={1.75} aria-hidden className="ui-tree-icon" /> : null}
            <span className="ui-tree-label">{node.label}</span>
            {node.meta !== undefined ? <span className="ui-tree-meta">{node.meta}</span> : null}
          </div>
        );
      })}
    </div>
  );
}
