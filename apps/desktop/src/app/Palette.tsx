import { CornerDownLeft, Search } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Collection } from "../project/paths";
import { useProject } from "../project/store";
import { Kbd } from "../ui/Kbd";
import { openItem } from "./actions";
import { type Command, runCommand, useCommandList } from "./commands";
import { KIND_ICON } from "./Shell";
import { useApp } from "./settings";

interface Entry {
  key: string;
  title: string;
  group: string;
  detail?: string;
  icon?: Command["icon"];
  shortcut?: string;
  enabled: boolean;
  run(): void;
  haystack: string;
}

/**
 * Fuzzy score of `query` in `text` (higher is better; -1: no match): every query character must
 * appear in order; consecutive runs, word starts and an early first match score more.
 */
export function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase().trim();
  if (!q) return 0;
  const t = text.toLowerCase();
  const direct = t.indexOf(q);
  if (direct >= 0) return 1000 - direct + (direct === 0 || /[\s.\-/]/.test(t[direct - 1]) ? 200 : 0);
  let score = 0;
  let ti = 0;
  let run = 0;
  for (const ch of q) {
    if (ch === " ") continue;
    const at = t.indexOf(ch, ti);
    if (at < 0) return -1;
    run = at === ti ? run + 1 : 0;
    score += 10 + run * 8 + (at === 0 || /[\s.\-/]/.test(t[at - 1]) ? 12 : 0) - Math.min(8, at - ti);
    ti = at + 1;
  }
  return score;
}

const COLLECTION_LABEL: Record<Collection, string> = { cast: "Cast", sets: "Sets", scenes: "Scenes", sequences: "Sequences" };
const KIND: Record<Collection, keyof typeof KIND_ICON> = { cast: "character", sets: "set", scenes: "scene", sequences: "sequence" };

/** The command palette (Ctrl/Cmd+K): every command, and "go to" any cast member, set, scene or sequence. */
export function Palette() {
  const open = useApp((s) => s.paletteOpen);
  const initial = useApp((s) => s.paletteQuery);
  const commands = useCommandList();
  const manifest = useProject((s) => s.manifest);
  const [query, setQuery] = useState(initial);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocus.current = document.activeElement as HTMLElement | null;
    setQuery(initial);
    setSel(0);
    requestAnimationFrame(() => input.current?.focus());
  }, [open, initial]);

  const close = (restore = true) => {
    useApp.setState({ paletteOpen: false });
    if (restore) returnFocus.current?.focus?.();
  };

  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = commands
      .filter((c) => !c.hidden)
      .map((c) => ({
        key: `cmd:${c.id}`,
        title: c.title,
        group: c.group ?? "Commands",
        icon: c.icon,
        shortcut: c.shortcut,
        enabled: c.enabled ? c.enabled() : true,
        run: () => void runCommand(c.id, "palette"),
        haystack: `${c.title} ${c.group ?? ""} ${(c.keywords ?? []).join(" ")}`,
      }));
    if (manifest) {
      for (const c of ["cast", "sets", "scenes", "sequences"] as Collection[]) {
        for (const it of manifest[c]) {
          out.push({
            key: `go:${c}:${it.id}`,
            title: it.name,
            detail: `${COLLECTION_LABEL[c]} · ${it.id}`,
            group: "Go to",
            icon: KIND_ICON[KIND[c]],
            enabled: true,
            run: () => void openItem(c, it.id),
            haystack: `${it.name} ${it.id} ${COLLECTION_LABEL[c]}`,
          });
        }
      }
    }
    return out;
  }, [commands, manifest, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const results = useMemo(() => {
    const q = query.trim();
    if (!q) {
      // Commands of one group can come from several registrations (the app's and a workspace's):
      // gather each group in one run, in the order the groups first appear, so it has one header.
      const order = new Map<string, number>();
      for (const e of entries) if (!order.has(e.group)) order.set(e.group, order.size);
      return entries.filter((e) => e.group !== "Go to" || entries.length < 60).sort((a, b) => order.get(a.group)! - order.get(b.group)!);
    }
    return entries
      .map((e) => ({ e, s: Math.max(fuzzyScore(q, e.title) * 2, fuzzyScore(q, e.haystack)) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.e);
  }, [entries, query]);

  useEffect(() => setSel(0), [query]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  if (!open) return null;

  const choose = (e: Entry | undefined) => {
    if (!e || !e.enabled) return;
    close(false);
    e.run();
  };

  // Group headers when not searching; one ranked list when searching.
  const rows: ReactNode[] = [];
  let lastGroup = "";
  results.forEach((e, i) => {
    if (!query.trim() && e.group !== lastGroup) {
      rows.push(
        <div key={`h:${e.group}`} className="palette-group" role="presentation">
          {e.group}
        </div>,
      );
      lastGroup = e.group;
    }
    const Icon = e.icon;
    rows.push(
      <div
        key={e.key}
        id={`palette-${i}`}
        data-index={i}
        role="option"
        aria-selected={i === sel}
        aria-disabled={!e.enabled || undefined}
        className={`palette-item ${i === sel ? "is-selected" : ""} ${e.enabled ? "" : "is-disabled"}`}
        onPointerMove={() => setSel(i)}
        onClick={() => choose(e)}
      >
        <span className="palette-icon">{Icon ? <Icon size={15} strokeWidth={1.75} aria-hidden /> : null}</span>
        <span className="palette-title">{e.title}</span>
        {e.detail ? <span className="palette-detail">{e.detail}</span> : query.trim() ? <span className="palette-detail">{e.group}</span> : null}
        {e.shortcut ? <Kbd shortcut={e.shortcut} /> : null}
      </div>,
    );
  });

  return createPortal(
    <div className="palette-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="palette-search">
          <Search size={16} strokeWidth={1.75} aria-hidden />
          <input
            ref={input}
            value={query}
            placeholder="Search commands, characters, sets, scenes…"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={results[sel] ? `palette-${sel}` : undefined}
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(results.length - 1, s + 1)));
              else if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(0, s - 1)));
              else if (e.key === "PageDown") (e.preventDefault(), setSel((s) => Math.min(results.length - 1, s + 8)));
              else if (e.key === "PageUp") (e.preventDefault(), setSel((s) => Math.max(0, s - 8)));
              else if (e.key === "Enter") (e.preventDefault(), choose(results[sel]));
              else if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), close());
            }}
          />
        </div>
        <div ref={list} id="palette-list" className="palette-list" role="listbox" aria-label="Results">
          {rows.length ? rows : <div className="palette-empty">Nothing matches “{query}”.</div>}
        </div>
        <footer className="palette-footer">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> to move
          </span>
          <span>
            <CornerDownLeft size={11} strokeWidth={2} aria-hidden /> to run
          </span>
          <span>
            <kbd>esc</kbd> to close
          </span>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
