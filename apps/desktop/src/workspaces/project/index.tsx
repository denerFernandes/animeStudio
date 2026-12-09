import { AlertCircle, AlertTriangle, CheckCircle2, ChevronRight, FileDown, FolderOpen, LayoutDashboard, PackageOpen, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { openDocument, recentDocuments } from "../../app/actions";
import { runCommand } from "../../app/commands";
import { KIND_ICON } from "../../app/Shell";
import { setWorkspace } from "../../app/settings";
import type { WorkspaceDef, WorkspaceId } from "../../app/workspaces";
import { host } from "../../host";
import { basename } from "../../host/path";
import { checkProject } from "../../project/io";
import { type Collection, KIND_OF, kindOfFile } from "../../project/paths";
import type { Problem } from "../../project/schema";
import { projectStore, useProject } from "../../project/store";
import { Button } from "../../ui/Button";
import { Field, NumberField, Select, TextField } from "../../ui/fields";
import { toastError } from "../../ui/Toast";

const SECTIONS: { c: Collection; title: string; ws: WorkspaceId; empty: string }[] = [
  { c: "cast", title: "Cast", ws: "cast", empty: "No characters yet" },
  { c: "sets", title: "Sets", ws: "sets", empty: "No sets yet" },
  { c: "scenes", title: "Scenes", ws: "scenes", empty: "No scenes yet" },
  { c: "sequences", title: "Sequences", ws: "sequence", empty: "No sequences yet" },
];

const save = (f: () => Promise<void>) => void f().catch((e) => toastError("Could not save the project", e));

/** The project's contents: one column per collection, every item opens its document. */
function Contents() {
  const manifest = useProject((s) => s.manifest)!;
  return (
    <section className="dash-card" aria-labelledby="dash-contents">
      <header className="dash-card-header">
        <h2 id="dash-contents">Contents</h2>
      </header>
      <div className="dash-contents">
        {SECTIONS.map(({ c, title, ws, empty }) => {
          const Icon = KIND_ICON[KIND_OF[c]];
          const items = manifest[c];
          return (
            <div key={c} className="dash-col">
              <button type="button" className="dash-col-head" onClick={() => setWorkspace(ws)}>
                <Icon size={14} strokeWidth={1.75} aria-hidden />
                <span>{title}</span>
                <span className="dash-count tabular">{items.length}</span>
                <ChevronRight size={13} strokeWidth={1.75} aria-hidden className="dash-col-go" />
              </button>
              {items.length ? (
                <ul>
                  {items.slice(0, 6).map((it) => (
                    <li key={it.id}>
                      <button type="button" onClick={() => void openDocument(it.file).catch((e) => toastError("Could not open it", e))}>
                        {it.name}
                      </button>
                    </li>
                  ))}
                  {items.length > 6 ? (
                    <li>
                      <button type="button" className="faint" onClick={() => setWorkspace(ws)}>
                        {items.length - 6} more…
                      </button>
                    </li>
                  ) : null}
                </ul>
              ) : (
                <p className="faint dash-col-empty">{empty}</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Project-wide validation: every document, and the files they refer to. */
function Validation() {
  const revision = useProject((s) => s.revision);
  const [problems, setProblems] = useState<Problem[] | null>(null);
  const [running, setRunning] = useState(false);
  const run = useCallback(async () => {
    const s = projectStore().getState();
    if (!s.dir || !s.manifest) return;
    setRunning(true);
    try {
      const current = Object.fromEntries(Object.values(s.docs).map((d) => [d.file, d.doc]));
      setProblems(await checkProject(s.host, s.dir, s.manifest, current));
    } catch (e) {
      toastError("Could not check the project", e);
    } finally {
      setRunning(false);
    }
  }, []);
  useEffect(() => {
    void run();
  }, [run, revision]);
  const byFile = useMemo(() => {
    const m = new Map<string, Problem[]>();
    for (const p of problems ?? []) m.set(p.file, [...(m.get(p.file) ?? []), p]);
    return [...m];
  }, [problems]);
  const errors = problems?.filter((p) => p.severity === "error").length ?? 0;
  const warnings = (problems?.length ?? 0) - errors;
  return (
    <section className="dash-card" aria-labelledby="dash-validation">
      <header className="dash-card-header">
        <h2 id="dash-validation">Validation</h2>
        <span className="dash-card-meta">{problems === null ? "Checking…" : problems.length ? `${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}` : "No problems"}</span>
        <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => void run()} disabled={running} tip="Check every document again">
          Check
        </Button>
      </header>
      {problems && !problems.length ? (
        <p className="dash-ok">
          <CheckCircle2 size={15} strokeWidth={1.75} aria-hidden /> No problems: the engine's validators accept every document and the files they use.
        </p>
      ) : (
        <ul className="dash-problems">
          {byFile.map(([file, list]) => (
            <li key={file}>
              <button type="button" className="dash-problem-file" disabled={!kindOfFile(file)} onClick={() => void openDocument(file).catch((e) => toastError("Could not open it", e))}>
                <span className="mono">{file || "project.animestudio.json"}</span>
                <span className="faint tabular">{list.length}</span>
              </button>
              <ul>
                {list.slice(0, 5).map((p, i) => (
                  <li key={i} className={`dash-problem is-${p.severity}`}>
                    {p.severity === "error" ? <AlertCircle size={13} strokeWidth={1.75} aria-hidden /> : <AlertTriangle size={13} strokeWidth={1.75} aria-hidden />}
                    <span>
                      {p.path ? <span className="mono">{p.path}</span> : null} {p.message}
                    </span>
                  </li>
                ))}
                {list.length > 5 ? <li className="faint dash-problem-more">and {list.length - 5} more</li> : null}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Name, size and frame rate. */
function Properties() {
  const m = useProject((s) => s.manifest)!;
  const update = (patch: Partial<typeof m>) => save(() => projectStore().getState().updateManifest((x) => ({ ...x, ...patch })));
  return (
    <section className="dash-card" aria-labelledby="dash-props">
      <header className="dash-card-header">
        <h2 id="dash-props">Project</h2>
      </header>
      <div className="form-grid">
        <Field label="Name" inline>
          <TextField value={m.name} onCommit={(name) => name.trim() && update({ name: name.trim() })} spellCheck={false} />
        </Field>
        <Field label="Size" inline hint="New scenes and sequences use it.">
          <div className="row">
            <NumberField prefix="W" value={m.width} min={16} max={7680} step={2} onChange={(width) => update({ width })} aria-label="Width" />
            <NumberField prefix="H" value={m.height} min={16} max={7680} step={2} onChange={(height) => update({ height })} aria-label="Height" />
          </div>
        </Field>
        <Field label="Frame rate" inline>
          <Select
            value={String(m.fps)}
            onChange={(v) => update({ fps: Number(v) })}
            options={[...new Set([24, 25, 30, 48, 50, 60, m.fps])].sort((a, b) => a - b).map((f) => ({ value: String(f), label: `${f} fps` }))}
            aria-label="Frame rate"
          />
        </Field>
      </div>
    </section>
  );
}

function Recent() {
  const dir = useProject((s) => s.dir)!;
  const manifest = useProject((s) => s.manifest)!;
  const tabs = useProject((s) => s.tabs);
  const files = useMemo(() => {
    const listed = new Set(SECTIONS.flatMap(({ c }) => manifest[c].map((e) => e.file)));
    return recentDocuments(dir).filter((f) => listed.has(f));
  }, [dir, manifest, tabs]); // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = (file: string) => SECTIONS.flatMap(({ c }) => manifest[c]).find((e) => e.file === file)?.name ?? basename(file);
  return (
    <section className="dash-card" aria-labelledby="dash-recent">
      <header className="dash-card-header">
        <h2 id="dash-recent">Recently opened</h2>
      </header>
      {files.length ? (
        <ul className="dash-recent">
          {files.map((f) => {
            const k = kindOfFile(f);
            const Icon = k ? KIND_ICON[k] : FolderOpen;
            return (
              <li key={f}>
                <button type="button" onClick={() => void openDocument(f).catch((e) => toastError("Could not open it", e))}>
                  <Icon size={14} strokeWidth={1.75} aria-hidden />
                  <span>{nameOf(f)}</span>
                  <span className="faint mono">{f}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="faint dash-pad">Documents you open appear here.</p>
      )}
    </section>
  );
}

function Archive() {
  return (
    <section className="dash-card" aria-labelledby="dash-archive">
      <header className="dash-card-header">
        <h2 id="dash-archive">Archive</h2>
      </header>
      <p className="muted dash-pad">A .animestudio file is the whole project folder zipped, without renders and caches: to back up, move or share a production.</p>
      <div className="row dash-pad">
        <Button icon={FileDown} onClick={() => void runCommand("project.export")}>
          Export…
        </Button>
        <Button icon={PackageOpen} variant="ghost" onClick={() => void runCommand("project.import")}>
          Import…
        </Button>
      </div>
    </section>
  );
}

/** Project: the dashboard of the open project. */
function ProjectWorkspace() {
  const manifest = useProject((s) => s.manifest);
  const dir = useProject((s) => s.dir);
  if (!manifest || !dir) return null;
  return (
    <div className="page dash">
      <header className="page-header">
        <div>
          <h1>{manifest.name}</h1>
          <p className="muted mono dash-path" title={dir}>
            {dir}
          </p>
        </div>
        {host().kind === "tauri" ? (
          <Button icon={FolderOpen} variant="ghost" onClick={() => void host().reveal(dir).catch((e) => toastError("Could not reveal the folder", e))}>
            Reveal in Folder
          </Button>
        ) : null}
      </header>
      <div className="dash-grid">
        <div className="dash-main">
          <Contents />
          <Validation />
        </div>
        <div className="dash-side">
          <Properties />
          <Recent />
          <Archive />
        </div>
      </div>
    </div>
  );
}

export const workspace: WorkspaceDef = {
  id: "project",
  title: "Project",
  icon: LayoutDashboard,
  component: ProjectWorkspace,
  description: "Overview, settings, validation, archives",
};
