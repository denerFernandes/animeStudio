import { Check, Copy, Download, FileUp, Hash, MoreHorizontal, PencilRuler, PersonStanding, Plus, Search, Trash2, Type, Users, Wand2, X } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, useMemo, useRef, useState } from "react";
import { changeIdDialog, duplicateItemAction, openItem, renameItemDialog } from "../../app/actions";
import { useCommands } from "../../app/commands";
import type { CastMember, SceneEntry } from "../../project/schema";
import { isDirty, projectStore, useProject } from "../../project/store";
import { Button, IconButton } from "../../ui/Button";
import { EmptyState } from "../../ui/EmptyState";
import { Select, TextField } from "../../ui/fields";
import { Menu, type MenuItem, useContextMenu } from "../../ui/Menu";
import { toastError } from "../../ui/Toast";
import { Tooltip } from "../../ui/Tooltip";
import { convertToRig, deleteMembers, editLook, exportCharacter, importDialog, newCharacter } from "./actions";
import { svgUrl } from "./engine";
import { useThumbKeys, useThumbnail, useUsage } from "./hooks";
import { type CastSort, EMPTY_FILTER, SORTS, allRoles, allTags, dropIndex, filterAndSort, kindOf, selectionInOrder } from "./logic";
import { BUILDER_DESCS } from "./looks";
import { freeKeys, setSort, showDetail, useCastUi } from "./state";

const run = (title: string, f: () => unknown) => () => void Promise.resolve().then(f).catch((e) => toastError(title, e));

/** A member's kind as a short label ("Cartoon", "Rig"). */
export const kindLabel = (m: CastMember, short = false): string => (m.source ? BUILDER_DESCS[m.source.builder].label : short ? "Rig" : "Hand-edited rig");

/** Every action on one member (the card's menu and context menu, the detail's menu). */
export function memberActions(m: CastMember, o: { detail?: boolean } = {}): MenuItem[] {
  return [
    ...(o.detail ? [] : [{ label: "Show Details", icon: PersonStanding, onSelect: () => showDetail(m.id) } satisfies MenuItem]),
    { label: "Edit Rig", icon: PencilRuler, onSelect: run("Could not open the rig", () => openItem("cast", m.id)) },
    ...(m.source ? [{ label: "Edit Look…", icon: Wand2, onSelect: run("Could not edit the look", () => editLook(m.id)) } satisfies MenuItem] : []),
    "separator",
    { label: "Rename…", icon: Type, shortcut: "F2", onSelect: run("Could not rename it", () => renameItemDialog("cast", m.id)) },
    { label: "Change Id…", icon: Hash, onSelect: run("Could not change the id", () => changeIdDialog("cast", m.id)) },
    { label: "Duplicate", icon: Copy, onSelect: run("Could not duplicate it", () => duplicateItemAction("cast", m.id)) },
    { label: "Export .toon.json…", icon: Download, onSelect: run("Could not export it", () => exportCharacter(m.id)) },
    ...(m.source ? [{ label: "Convert to a Hand-Edited Rig…", icon: PencilRuler, onSelect: run("Could not convert it", () => convertToRig(m.id)) } satisfies MenuItem] : []),
    "separator",
    { label: "Delete…", icon: Trash2, danger: true, shortcut: "Delete", onSelect: run("Could not delete it", () => deleteMembers([m.id])) },
  ];
}

/** The engine's still of a member, or a placeholder while it renders. */
export function CastThumb({ member, thumbKey }: { member: CastMember; thumbKey: string }) {
  const t = useThumbnail(member.file, thumbKey);
  return (
    <div className={`cast-thumb ${t.loading && !t.svg ? "is-loading" : ""}`}>
      {t.svg ? <img src={svgUrl(t.svg)} alt="" draggable={false} /> : t.error ? <span className="cast-thumb-error" title={t.error}>Cannot draw this rig</span> : <span className="cast-thumb-spinner" aria-hidden />}
    </div>
  );
}

interface CardProps {
  member: CastMember;
  thumbKey: string;
  scenes: SceneEntry[] | undefined;
  selected: boolean;
  selecting: boolean;
  draggable: boolean;
  onSelect(e: MouseEvent | KeyboardEvent, mode: "toggle" | "range" | "only"): void;
  onDropOn(dragged: string, after: boolean): void;
  onKeyNav(e: KeyboardEvent): void;
}

function Card({ member: m, thumbKey, scenes, selected, selecting, draggable, onSelect, onDropOn, onKeyNav }: CardProps) {
  const ctx = useContextMenu(() => memberActions(m));
  const dirty = useProject((s) => (s.docs[m.file] ? isDirty(s.docs[m.file]) : false));
  const [drop, setDrop] = useState<"before" | "after" | null>(null);
  const click = (e: MouseEvent) => {
    if (e.shiftKey) return onSelect(e, "range");
    if (e.metaKey || e.ctrlKey || selecting) return onSelect(e, "toggle");
    showDetail(m.id);
  };
  return (
    <li
      className={`cast-card ${selected ? "is-selected" : ""} ${drop ? `is-drop-${drop}` : ""}`}
      data-id={m.id}
      onContextMenu={ctx.onContextMenu}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-animestudio-cast", m.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        if (!draggable || !e.dataTransfer.types.includes("application/x-animestudio-cast")) return;
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        setDrop(e.clientX > r.left + r.width / 2 ? "after" : "before");
      }}
      onDragLeave={() => setDrop(null)}
      onDrop={(e) => {
        const id = e.dataTransfer.getData("application/x-animestudio-cast");
        const after = drop === "after";
        setDrop(null);
        if (!id) return;
        e.preventDefault();
        e.stopPropagation();
        onDropOn(id, after);
      }}
    >
      <button
        type="button"
        className="cast-card-main"
        aria-pressed={selected}
        aria-label={`${m.name}${m.role ? `, ${m.role}` : ""}`}
        onClick={click}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.preventDefault(), showDetail(m.id));
          else if (e.key === " ") (e.preventDefault(), onSelect(e, e.shiftKey ? "range" : "toggle"));
          else if (e.key === "F2") (e.preventDefault(), run("Could not rename it", () => renameItemDialog("cast", m.id))());
          else if (e.key === "Delete" || e.key === "Backspace") (e.preventDefault(), run("Could not delete it", () => deleteMembers([m.id]))());
          else onKeyNav(e);
        }}
      >
        <CastThumb member={m} thumbKey={thumbKey} />
        <span className="cast-card-text">
          <span className="cast-card-name">
            {m.name}
            {dirty ? <span className="cast-dirty" aria-label="unsaved changes" title="Unsaved changes" /> : null}
          </span>
          <span className="cast-card-meta">
            {m.role ? <span className="cast-role">{m.role}</span> : null}
            <span className="faint">{kindLabel(m, true)}</span>
            {scenes?.length ? (
              <span className="faint tabular" title={scenes.map((s) => s.name).join(", ")}>
                · {scenes.length} scene{scenes.length === 1 ? "" : "s"}
              </span>
            ) : null}
          </span>
          {m.tags?.length ? (
            <span className="cast-tags">
              {m.tags.slice(0, 4).map((t) => (
                <span key={t} className="cast-tag">
                  {t}
                </span>
              ))}
              {m.tags.length > 4 ? <span className="cast-tag faint">+{m.tags.length - 4}</span> : null}
            </span>
          ) : null}
        </span>
      </button>
      <Tooltip label={selected ? "Deselect" : "Select"} shortcut="Space">
        <button type="button" className="cast-card-check" aria-label={`${selected ? "Deselect" : "Select"} ${m.name}`} aria-pressed={selected} onClick={(e) => onSelect(e, e.shiftKey ? "range" : "toggle")}>
          <Check size={12} strokeWidth={2.4} aria-hidden />
        </button>
      </Tooltip>
      <div className="cast-card-more">
        <Menu items={() => memberActions(m)} label={`${m.name} actions`}>
          <IconButton icon={MoreHorizontal} label={`Actions for ${m.name}`} size="sm" />
        </Menu>
      </div>
      {ctx.menu}
    </li>
  );
}

/** The cast as a grid of cards: search, role and tag filters, order, selection, drag to reorder. */
export function CastGrid() {
  const cast = useProject((s) => (s.manifest?.cast ?? []) as CastMember[]);
  const { filter, sort, selected, anchor } = useCastUi();
  const usage = useUsage();
  const keys = useThumbKeys(cast);
  const grid = useRef<HTMLUListElement>(null);
  const shown = useMemo(() => filterAndSort(cast, filter, sort), [cast, filter, sort]);
  const tags = useMemo(() => allTags(cast), [cast]);
  const roles = useMemo(() => allRoles(cast), [cast]);
  const filtering = filter.query.trim() !== "" || filter.role !== "" || filter.tags.length > 0;
  const canDrag = sort === "manual" && !filtering;
  const selection = selectionInOrder(cast, selected);

  const setFilter = (patch: Partial<typeof filter>) => useCastUi.setState({ filter: { ...filter, ...patch } });
  const select = (id: string, mode: "toggle" | "range" | "only") => {
    if (mode === "only") return useCastUi.setState({ selected: [id], anchor: id });
    if (mode === "toggle") return useCastUi.setState({ selected: selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id], anchor: id });
    const ids = shown.map((m) => m.id);
    const a = anchor && ids.includes(anchor) ? ids.indexOf(anchor) : ids.indexOf(id);
    const b = ids.indexOf(id);
    const range = ids.slice(Math.min(a, b), Math.max(a, b) + 1);
    useCastUi.setState({ selected: [...new Set([...selected, ...range])] });
  };
  const nav = (e: KeyboardEvent) => {
    const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
    if (!keys.includes(e.key) || !grid.current) return;
    const cards = [...grid.current.querySelectorAll<HTMLButtonElement>(".cast-card-main")];
    const i = cards.indexOf(e.target as HTMLButtonElement);
    if (i < 0) return;
    // Columns: cards sharing the first card's top.
    const top = cards[0].getBoundingClientRect().top;
    const cols = Math.max(1, cards.filter((c) => Math.abs(c.getBoundingClientRect().top - top) < 2).length);
    const next = { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowUp: i - cols, ArrowDown: i + cols, Home: 0, End: cards.length - 1 }[e.key as "Home"];
    if (next >= 0 && next < cards.length) {
      e.preventDefault();
      cards[next].focus();
    }
  };

  useCommands(
    () => [
      { id: "cast.find", title: "Find in Cast", group: "Cast", shortcut: "Mod+F", icon: Search, hidden: true, run: () => document.getElementById("cast-search")?.focus() },
      { id: "cast.selectAll", title: "Select All Cast Members", group: "Cast", shortcut: "Mod+A", enabled: () => shown.length > 0 && freeKeys(), run: () => useCastUi.setState({ selected: shown.map((m) => m.id) }) },
      {
        id: "cast.deleteSelected",
        title: "Delete Selected Cast Members…",
        group: "Cast",
        shortcut: "Delete",
        icon: Trash2,
        enabled: () => selection.length > 0 && freeKeys(),
        run: () => deleteMembers(selection).then(() => undefined),
      },
      { id: "cast.clearSelection", title: "Clear the Selection", group: "Cast", shortcut: "Escape", hidden: true, enabled: () => selected.length > 0 && freeKeys(), run: () => useCastUi.setState({ selected: [] }) },
    ],
    [shown, selection.join(","), selected.length],
  );

  if (!cast.length) {
    return (
      <div className="page page-center">
        <EmptyState
          icon={Users}
          title="No characters yet"
          actions={
            <>
              <Button variant="primary" icon={Plus} onClick={() => newCharacter()} shortcut="Mod+Shift+C">
                New Character
              </Button>
              <Button icon={FileUp} onClick={run("Could not import", importDialog)}>
                Import…
              </Button>
            </>
          }
        >
          Build a character from a kit builder — a cartoon person, an anime human, an animal, a bird, a blob or a living prop — or import a .toon.json, an SVG or a PSD / ORA drawing. You can also drop files here.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="cast-page">
      <header className="cast-toolbar">
        <div className="cast-title">
          <h1>Cast</h1>
          <span className="faint tabular">{filtering ? `${shown.length} of ${cast.length}` : `${cast.length} ${cast.length === 1 ? "character" : "characters"}`}</span>
        </div>
        <div className="cast-filters">
          <div className="cast-search">
            <TextField value={filter.query} onChange={(query) => setFilter({ query })} icon={Search} size="sm" placeholder="Search name, tag:, role:, kind:" aria-label="Search the cast" id="cast-search" onKeyDown={(e) => e.key === "Escape" && filter.query && (e.stopPropagation(), setFilter({ query: "" }))} />
          </div>
          <Select size="sm" aria-label="Role" value={filter.role} onChange={(role) => setFilter({ role })} options={[{ value: "", label: "Any role" }, ...roles.map((r) => ({ value: r, label: r }))]} />
          <Select<CastSort> size="sm" aria-label="Order" value={sort} onChange={setSort} options={SORTS} />
          {filtering ? (
            <Button size="sm" variant="ghost" icon={X} onClick={() => useCastUi.setState({ filter: EMPTY_FILTER })}>
              Clear
            </Button>
          ) : null}
        </div>
        <div className="cast-actions">
          <Button size="sm" icon={FileUp} onClick={run("Could not import", importDialog)} tip="Import .toon.json, SVG, PSD, PSB or ORA files (or drop them here)">
            Import…
          </Button>
          <Button size="sm" variant="primary" icon={Plus} onClick={() => newCharacter()} shortcut="Mod+Shift+C" tip="New character from a kit builder">
            New Character
          </Button>
        </div>
      </header>
      {tags.length ? (
        <div className="cast-tagbar" role="group" aria-label="Filter by tag">
          {tags.map((t) => {
            const on = filter.tags.includes(t);
            return (
              <button key={t} type="button" className={`cast-chip ${on ? "is-on" : ""}`} aria-pressed={on} onClick={() => setFilter({ tags: on ? filter.tags.filter((x) => x !== t) : [...filter.tags, t] })}>
                {t}
              </button>
            );
          })}
        </div>
      ) : null}
      {selection.length ? (
        <div className="cast-selbar" role="toolbar" aria-label="Selection">
          <span className="tabular">{selection.length} selected</span>
          <Button size="sm" variant="ghost" onClick={() => useCastUi.setState({ selected: shown.map((m) => m.id) })} shortcut="Mod+A">
            Select All
          </Button>
          <Button size="sm" variant="ghost" icon={X} onClick={() => useCastUi.setState({ selected: [] })} shortcut="Escape">
            Clear
          </Button>
          <span className="cast-selbar-gap" />
          <Button size="sm" variant="danger" icon={Trash2} onClick={run("Could not delete", () => deleteMembers(selection))} shortcut="Delete">
            Delete…
          </Button>
        </div>
      ) : null}
      {shown.length ? (
        <ul className="cast-grid" ref={grid} aria-label="Cast" aria-multiselectable>
          {shown.map((m) => (
            <Card
              key={m.id}
              member={m}
              thumbKey={keys[m.file] ?? ""}
              scenes={usage?.get(m.file)}
              selected={selected.includes(m.id)}
              selecting={selection.length > 0}
              draggable={canDrag}
              onSelect={(_e, mode) => select(m.id, mode)}
              onKeyNav={nav}
              onDropOn={(dragged, after) => {
                const ix = dropIndex(cast, dragged, m.id, after);
                if (ix) void projectStore().getState().reorderItems("cast", ix.from, ix.to).catch((e) => toastError("Could not reorder the cast", e));
              }}
            />
          ))}
        </ul>
      ) : (
        <EmptyState compact icon={Search} title="No cast member matches" actions={<Button onClick={() => useCastUi.setState({ filter: EMPTY_FILTER })}>Clear the Filters</Button>}>
          Nothing matches {filter.query ? <>“{filter.query}”</> : "these filters"}. Try another name, a tag or a role.
        </EmptyState>
      )}
      {shown.length > 1 && !canDrag ? <p className="cast-hint faint">{sort !== "manual" ? "Choose Manual order to rearrange the cast by dragging the cards." : "Clear the filters to rearrange the cast by dragging the cards."}</p> : null}
    </div>
  );
}
