import { AlertCircle, AlertTriangle, Check, ChevronDown, Clapperboard, Film, FolderOpen, Layers, Loader2, Redo2, Search, Settings, User, Undo2, X } from "lucide-react";
import { type MouseEvent as ReactMouseEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { host } from "../host";
import { basename } from "../host/path";
import type { DocKind } from "../project/paths";
import { validateDocument } from "../project/io";
import { isDirty, useProject } from "../project/store";
import { IconButton } from "../ui/Button";
import { Kbd } from "../ui/Kbd";
import { Menu, useContextMenu } from "../ui/Menu";
import { Tooltip } from "../ui/Tooltip";
import { closeTab, openDocument } from "./actions";
import { runCommand } from "./commands";
import { useApp } from "./settings";
import type { WorkspaceDef } from "./workspaces";

export const KIND_ICON: Record<DocKind, typeof User> = { character: User, set: Layers, scene: Clapperboard, sequence: Film };

/**
 * The app mark (the icon's drawing): the play button that came alive — a play triangle with a
 * cartoon's eyes, its earlier frames ghosted behind it (onion skin), on a sunset tile. Under 40 px
 * the small-size drawing: one ghost frame and a larger face.
 */
export function AppMark({ size = 28 }: { size?: number }) {
  // (An id safe inside `url(#…)` whatever React's id format is.)
  const id = `am${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const small = size < 40;
  const eyes: [number, number, number][] = small ? [[498, 484, 58], [618, 484, 58]] : [[519, 487, 48], [618, 487, 48]];
  const frame = { fill: "#fff", stroke: "#fff", strokeLinejoin: "round" as const, strokeWidth: small ? 90 : 78 };
  return (
    <svg width={size} height={size} viewBox="100 100 824 824" aria-hidden className="app-mark">
      <defs>
        <linearGradient id={`${id}bg`} x1="0.1" y1="0.02" x2="0.9" y2="0.98">
          <stop offset="0" stopColor="#ffa23a" />
          <stop offset="0.48" stopColor="#ff4d5a" />
          <stop offset="1" stopColor="#a52bd9" />
        </linearGradient>
        <radialGradient id={`${id}hi`} cx="0.28" cy="0.16" r="0.75">
          <stop offset="0" stopColor="#fff" stopOpacity="0.34" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="188" fill={`url(#${id}bg)`} />
      <rect x="100" y="100" width="824" height="824" rx="188" fill={`url(#${id}hi)`} />
      {small ? (
        <>
          <polygon points="272,308 272,716 572,512" {...frame} opacity="0.34" />
          <polygon points="448,308 448,716 748,512" {...frame} />
        </>
      ) : (
        <>
          <polygon points="250.7,336 250.7,688 512.7,512" {...frame} opacity="0.2" />
          <polygon points="364.7,336 364.7,688 626.7,512" {...frame} opacity="0.42" />
          <polygon points="478.7,336 478.7,688 740.7,512" {...frame} />
        </>
      )}
      {eyes.map(([x, y, r]) => (
        <g key={x}>
          <circle cx={x} cy={y} r={r} fill="#1d1426" />
          <circle cx={x + r * 0.36} cy={y - r * 0.32} r={r * 0.3} fill="#fff" />
        </g>
      ))}
    </svg>
  );
}

/** The activity rail: one icon per workspace, Settings at the bottom. */
function Rail({ workspaces }: { workspaces: WorkspaceDef[] }) {
  const current = useApp((s) => s.workspace);
  return (
    <nav className="rail" aria-label="Workspaces">
      <div className="rail-mark">
        <AppMark size={26} />
      </div>
      <div className="rail-items" role="tablist" aria-orientation="vertical">
        {workspaces.map((w, i) => (
          <IconButton
            key={w.id}
            icon={w.icon}
            label={w.title}
            shortcut={`Mod+${i + 1}`}
            size="lg"
            tooltipSide="right"
            role="tab"
            aria-selected={current === w.id}
            className={`rail-item ${current === w.id ? "is-current" : ""}`}
            onClick={() => void runCommand(`workspace.${w.id}`)}
          />
        ))}
      </div>
      <div className="rail-bottom">
        <IconButton icon={Settings} label="Settings" shortcut="Mod+," size="lg" tooltipSide="right" className="rail-item" onClick={() => void runCommand("app.settings")} />
      </div>
    </nav>
  );
}

function DocTab({ file, active, onContext }: { file: string; active: boolean; onContext(file: string, e: ReactMouseEvent): void }) {
  const d = useProject((s) => s.docs[file]);
  const name = useProject((s) => {
    for (const c of ["cast", "sets", "scenes", "sequences"] as const) {
      const it = s.manifest?.[c].find((e) => e.file === file);
      if (it) return it.name;
    }
    return basename(file);
  });
  if (!d) return null;
  const Icon = KIND_ICON[d.kind];
  const dirty = isDirty(d);
  return (
    <div
      role="tab"
      aria-selected={active}
      tabIndex={active ? 0 : -1}
      className={`doc-tab ${active ? "is-active" : ""} ${dirty ? "is-dirty" : ""}`}
      title={file}
      onClick={() => void openDocument(file)}
      onAuxClick={(e) => e.button === 1 && void closeTab(file)}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      onContextMenu={(e) => onContext(file, e)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") (e.preventDefault(), void openDocument(file));
        if (e.key === "Delete") void closeTab(file);
      }}
    >
      <Icon size={13} strokeWidth={1.75} aria-hidden className="doc-tab-icon" />
      <span className="doc-tab-name">{name}</span>
      <button
        type="button"
        className="doc-tab-close"
        aria-label={dirty ? `Close ${name} (unsaved changes)` : `Close ${name}`}
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
          void closeTab(file);
        }}
      >
        <span className="doc-tab-dot" aria-hidden />
        <X size={12} strokeWidth={2} aria-hidden className="doc-tab-x" />
      </button>
    </div>
  );
}

/** The title bar: the project's menu, the document tabs, undo / redo, the command palette. */
function TitleBar({ undoTarget }: { undoTarget: string | null }) {
  const name = useProject((s) => s.manifest?.name ?? "");
  const dir = useProject((s) => s.dir);
  const tabs = useProject((s) => s.tabs);
  const active = useProject((s) => s.active);
  const canUndo = useProject((s) => !!undoTarget && (s.docs[undoTarget]?.past.length ?? 0) > 0);
  const canRedo = useProject((s) => !!undoTarget && (s.docs[undoTarget]?.future.length ?? 0) > 0);
  const [ctxFile, setCtxFile] = useState<string | null>(null);
  const ctx = useContextMenu(() => {
    const f = ctxFile;
    if (!f) return [];
    return [
      { label: "Close", shortcut: "Mod+W", onSelect: () => void closeTab(f) },
      {
        label: "Close Others",
        onSelect: async () => {
          for (const t of tabs) if (t !== f && !(await closeTab(t))) return;
        },
      },
      {
        label: "Close All",
        onSelect: async () => {
          for (const t of tabs) if (!(await closeTab(t))) return;
        },
      },
      "separator",
      { label: "Save", onSelect: () => void runCommand("file.save") },
      ...(host().kind === "tauri" && dir ? [{ label: "Reveal in Folder", onSelect: () => void host().reveal(`${dir}/${f}`) }] : []),
    ];
  });
  return (
    <header className="titlebar">
      <Menu
        label="Project"
        items={[
          { label: "Project Overview", onSelect: () => void runCommand("workspace.project") },
          ...(host().kind === "tauri" && dir ? [{ label: "Reveal Project Folder", icon: FolderOpen, onSelect: () => void host().reveal(dir) }] : []),
          "separator",
          { label: "Save All", shortcut: "Mod+Shift+S", onSelect: () => void runCommand("file.saveAll") },
          { label: "Export Project Archive…", onSelect: () => void runCommand("project.export") },
          "separator",
          { label: "New Project…", shortcut: "Mod+Shift+N", onSelect: () => void runCommand("project.new") },
          { label: "Open Project…", shortcut: "Mod+O", onSelect: () => void runCommand("project.open") },
          { label: "Close Project", onSelect: () => void runCommand("project.close") },
        ]}
      >
        <button type="button" className="titlebar-project" title={dir ?? undefined}>
          <span>{name}</span>
          <ChevronDown size={13} strokeWidth={2} aria-hidden />
        </button>
      </Menu>
      <div className="doc-tabs" role="tablist" aria-label="Open documents">
        {tabs.map((f) => (
          <DocTab
            key={f}
            file={f}
            active={f === active}
            onContext={(file, e) => {
              setCtxFile(file);
              ctx.onContextMenu(e);
            }}
          />
        ))}
      </div>
      {ctx.menu}
      <div className="titlebar-actions">
        <IconButton icon={Undo2} label="Undo" shortcut="Mod+Z" disabled={!canUndo} onClick={() => void runCommand("edit.undo")} />
        <IconButton icon={Redo2} label="Redo" shortcut="Mod+Shift+Z" disabled={!canRedo} onClick={() => void runCommand("edit.redo")} />
        <Tooltip label="Search and run commands" shortcut="Mod+K">
          <button type="button" className="titlebar-search" onClick={() => void runCommand("app.palette")}>
            <Search size={13} strokeWidth={1.75} aria-hidden />
            <span>Search</span>
            <Kbd shortcut="Mod+K" />
          </button>
        </Tooltip>
      </div>
    </header>
  );
}

/** The status bar: the current document's validation, the save state, the project's format, the host. */
function StatusBar({ file }: { file: string | null }) {
  const d = useProject((s) => (file ? s.docs[file] : undefined));
  const unsaved = useProject((s) => Object.values(s.docs).filter(isDirty).length);
  const manifest = useProject((s) => s.manifest);
  const saving = useApp((s) => s.saving);
  const autosave = useApp((s) => s.settings.autosave);
  // Validation of the document shown, a moment after it stops changing.
  const [problems, setProblems] = useState<{ errors: number; warnings: number; first?: string } | null>(null);
  useEffect(() => {
    if (!d) return setProblems(null);
    const id = setTimeout(() => {
      const list = validateDocument(d.kind, d.doc);
      const errors = list.filter((p) => p.severity === "error");
      setProblems({ errors: errors.length, warnings: list.length - errors.length, first: (errors[0] ?? list[0]) && `${(errors[0] ?? list[0]).path}: ${(errors[0] ?? list[0]).message}` });
    }, 300);
    return () => clearTimeout(id);
  }, [d?.doc, d?.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <footer className="statusbar">
      {problems ? (
        <span className={`status-item ${problems.errors ? "is-error" : problems.warnings ? "is-warning" : "is-ok"}`} title={problems.first}>
          {problems.errors ? <AlertCircle size={12} strokeWidth={2} aria-hidden /> : problems.warnings ? <AlertTriangle size={12} strokeWidth={2} aria-hidden /> : <Check size={12} strokeWidth={2} aria-hidden />}
          {problems.errors || problems.warnings ? `${problems.errors} error${problems.errors === 1 ? "" : "s"}, ${problems.warnings} warning${problems.warnings === 1 ? "" : "s"}` : "Valid"}
        </span>
      ) : null}
      <span className="status-item">
        {saving ? (
          <>
            <Loader2 size={12} strokeWidth={2} className="spin" aria-hidden /> Saving…
          </>
        ) : unsaved ? (
          <>
            <span className="status-dot" aria-hidden /> {unsaved} unsaved{autosave ? " · autosave on" : ""}
          </>
        ) : (
          "All changes saved"
        )}
      </span>
      <span className="status-spacer" />
      {manifest ? (
        <span className="status-item tabular">
          {manifest.width}×{manifest.height} · {manifest.fps} fps
        </span>
      ) : null}
      {host().kind === "memory" ? (
        <span className="status-item is-warning" title="Running in a browser: files live in memory until the page is reloaded. Export a project archive to keep your work.">
          Browser preview · in-memory files
        </span>
      ) : null}
    </footer>
  );
}

/** The shell around the current workspace. */
export function Shell({ workspaces, target }: { workspaces: WorkspaceDef[]; target: string | null }) {
  const current = useApp((s) => s.workspace);
  const ws = workspaces.find((w) => w.id === current) ?? workspaces[0];
  const Component = ws.component;
  const mainRef = useRef<HTMLElement>(null);
  const label = useMemo(() => ws.title, [ws]);
  return (
    <div className="shell">
      <Rail workspaces={workspaces} />
      <TitleBar undoTarget={target} />
      <main ref={mainRef} className={`workspace ws-${ws.id}`} aria-label={label}>
        <Component key={ws.id} />
      </main>
      <StatusBar file={target} />
    </div>
  );
}
