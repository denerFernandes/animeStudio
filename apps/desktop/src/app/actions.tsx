import { MEMORY_SAMPLE_DIR, host } from "../host";
import { basename, join, safeFileName } from "../host/path";
import { blankCharacter, emptyScene, emptySet, forgetRecent, isProject, rememberRecent, sequenceOf } from "../project/io";
import { type Collection, type DocKind, KIND_OF, defaultFile } from "../project/paths";
import { findItem, uniqueId, usages } from "../project/project";
import { SAMPLE_NAME, installSample } from "../project/sample";
import { ID_PATTERN } from "../project/schema";
import { isDirty, projectStore } from "../project/store";
import type { SceneDoc, SequenceDoc } from "@anime-studio/core";
import { dialogs } from "../ui/Dialog";
import { toast } from "../ui/Toast";
import { setWorkspace, useApp } from "./settings";
import type { WorkspaceId } from "./workspaces";

/**
 * The app's user-facing flows: they ask (unsaved changes, deletions, locations), call the
 * project store and report with toasts. Commands, the welcome screen and the workspaces call
 * these instead of the store when the user should be asked first.
 */

const ARCHIVE_FILTER = [{ name: "animeStudio project", extensions: ["animestudio"] }];

/** The workspace that edits a kind of document. */
export const WORKSPACE_OF: Record<DocKind, WorkspaceId> = { character: "character", set: "sets", scene: "scenes", sequence: "sequence" };

const docName = (file: string): string => {
  const m = projectStore().getState().manifest;
  for (const c of ["cast", "sets", "scenes", "sequences"] as Collection[]) {
    const it = m?.[c].find((e) => e.file === file);
    if (it) return it.name;
  }
  return basename(file);
};

/**
 * Before leaving documents (closing the project, opening another, quitting): with unsaved ones,
 * asks Save all / Don't save / Cancel. Returns whether to go on.
 */
export async function settleUnsaved(files = projectStore().getState().unsaved(), action = "closing"): Promise<boolean> {
  if (!files.length) return true;
  const names = files.map(docName);
  const choice = await dialogs.choose({
    title: files.length === 1 ? `Save changes to ${names[0]}?` : `Save changes to ${files.length} documents?`,
    message: files.length === 1 ? `Your changes will be lost if you don't save them before ${action}.` : `${names.join(", ")} have unsaved changes. They will be lost if you don't save them before ${action}.`,
    choices: [
      { id: "discard", label: "Don't Save", variant: "ghost" },
      { id: "cancel", label: "Cancel" },
      { id: "save", label: files.length === 1 ? "Save" : "Save All", variant: "primary" },
    ],
  });
  if (choice === "save") {
    for (const f of files) await projectStore().getState().save(f);
    return true;
  }
  return choice === "discard";
}

async function remember(dir: string, name: string): Promise<void> {
  const recent = await rememberRecent(host(), { path: dir, name }, useApp.getState().settings.recentLimit);
  useApp.setState({ recent });
}

/** Opens a project folder (after settling unsaved changes of the current one). */
export async function openProjectAt(dir: string): Promise<boolean> {
  if (!(await settleUnsaved(undefined, "opening another project"))) return false;
  try {
    const m = await projectStore().getState().openProject(dir);
    await remember(dir, m.name);
    setWorkspace("project");
    return true;
  } catch (e) {
    if (!(await host().exists(dir))) {
      useApp.setState({ recent: await forgetRecent(host(), dir) });
      toast({ kind: "error", title: "The project folder is gone", message: `${dir} was moved or deleted; it was removed from the recent projects.` });
      return false;
    }
    throw e;
  }
}

/** Asks for a project folder and opens it. */
export async function openProjectDialog(): Promise<void> {
  const h = host();
  if (h.kind === "memory") {
    const dirs = (await h.list("/projects").catch(() => [])).filter((e) => e.dir).map((e) => `/projects/${e.name}`);
    const projects: string[] = [];
    for (const d of dirs) if (await isProject(h, d)) projects.push(d);
    if (!projects.length) return void toast({ title: "No projects in the browser yet", message: "Create one or import a project archive." });
    const choice = await dialogs.choose({ title: "Open project", message: "Projects in this browser session (kept in memory until the page is reloaded).", choices: [{ id: "", label: "Cancel" }, ...projects.map((p) => ({ id: p, label: basename(p), variant: "secondary" as const }))] });
    if (choice) await openProjectAt(choice);
    return;
  }
  const dir = await h.pickFolder({ title: "Open an animeStudio project folder" });
  if (!dir) return;
  if (!(await isProject(h, dir))) return void toast({ kind: "error", title: "Not a project folder", message: `${dir} has no project.animestudio.json. Pick the folder that holds it.` });
  await openProjectAt(dir);
}

/** Creates a project in `<location>/<name>` and opens it. */
export async function createProjectAt(location: string, o: { name: string; width: number; height: number; fps: number }): Promise<void> {
  if (!(await settleUnsaved(undefined, "creating a project"))) return;
  const dir = join(location, safeFileName(o.name));
  if (await host().exists(dir)) {
    const entries = await host()
      .list(dir)
      .catch(() => []);
    if (entries.length) throw new Error(`${dir} already exists and is not empty. Choose another name or location.`);
  }
  const m = await projectStore().getState().createProject(dir, o);
  await remember(dir, m.name);
  setWorkspace("project");
  toast({ kind: "success", title: `Created ${m.name}`, message: dir });
}

/** Opens the bundled sample project: pre-seeded in the browser, copied into a folder the user picks in the desktop app. */
export async function openSample(): Promise<void> {
  const h = host();
  if (h.kind === "memory") {
    if (!(await isProject(h, MEMORY_SAMPLE_DIR))) await installSample(h, MEMORY_SAMPLE_DIR);
    await openProjectAt(MEMORY_SAMPLE_DIR);
    return;
  }
  const parent = await h.pickFolder({ title: "Choose where to put the sample project" });
  if (!parent) return;
  let dir = join(parent, SAMPLE_NAME);
  for (let i = 2; await h.exists(dir); i++) dir = join(parent, `${SAMPLE_NAME} ${i}`);
  if (!(await settleUnsaved(undefined, "opening the sample project"))) return;
  await installSample(h, dir);
  await openProjectAt(dir);
  toast({ kind: "success", title: "Sample project copied", message: dir });
}

/** Closes the project (after settling unsaved changes). */
export async function closeProject(): Promise<boolean> {
  if (!(await settleUnsaved(undefined, "closing the project"))) return false;
  projectStore().getState().closeProject();
  return true;
}

/** Zips the open project into a `.animestudio` archive the user places. */
export async function exportArchive(): Promise<void> {
  const s = projectStore().getState();
  if (!s.dir || !s.manifest) return;
  if (s.unsaved().length) {
    const go = await dialogs.choose({
      title: "Save before exporting?",
      message: "The archive holds the files as saved. Unsaved changes are not in it unless you save first.",
      choices: [
        { id: "cancel", label: "Cancel" },
        { id: "as-is", label: "Export Saved Files" },
        { id: "save", label: "Save All and Export", variant: "primary" },
      ],
    });
    if (!go || go === "cancel") return;
    if (go === "save") await s.saveAll();
  }
  const target = await host().pickSave({ title: "Export project archive", defaultName: `${safeFileName(s.manifest.name)}.animestudio`, filters: ARCHIVE_FILTER });
  if (!target) return;
  const path = target.endsWith(".animestudio") ? target : `${target}.animestudio`;
  await host().exportArchive(s.dir, path);
  toast({ kind: "success", title: "Project exported", message: host().kind === "memory" ? `${basename(path)} was downloaded.` : path, action: host().kind === "tauri" ? { label: "Reveal", run: () => void host().reveal(path) } : undefined });
}

/** Unpacks a `.animestudio` archive into a folder the user picks and opens it. */
export async function importArchive(): Promise<void> {
  const h = host();
  const picked = await h.pickFile({ title: "Import a project archive", filters: ARCHIVE_FILTER });
  const archive = picked?.[0];
  if (!archive) return;
  const parent = h.kind === "memory" ? "/projects" : await h.pickFolder({ title: "Choose where to unpack the project" });
  if (!parent) return;
  const base = safeFileName(basename(archive).replace(/\.animestudio$/i, ""), "Imported project");
  let into = join(parent, base);
  for (let i = 2; await h.exists(into); i++) into = join(parent, `${base} ${i}`);
  if (!(await settleUnsaved(undefined, "importing a project"))) return;
  const dir = await h.importArchive(archive, into);
  await openProjectAt(dir);
  toast({ kind: "success", title: "Project imported", message: dir });
}

// Documents ------------------------------------------------------------------------------------

const RECENT_DOCS_KEY = "animestudio.desktop.recentDocs";

/** The documents recently opened in a project (newest first), kept in `localStorage`. */
export function recentDocuments(dir: string): string[] {
  try {
    const all = JSON.parse(localStorage.getItem(RECENT_DOCS_KEY) ?? "{}") as Record<string, string[]>;
    return all[dir] ?? [];
  } catch {
    return [];
  }
}

function rememberDocument(dir: string, file: string): void {
  try {
    const all = JSON.parse(localStorage.getItem(RECENT_DOCS_KEY) ?? "{}") as Record<string, string[]>;
    all[dir] = [file, ...(all[dir] ?? []).filter((f) => f !== file)].slice(0, 8);
    localStorage.setItem(RECENT_DOCS_KEY, JSON.stringify(all));
  } catch {
    // Best-effort, like every UI preference.
  }
}

/** Opens a document in its workspace. */
export async function openDocument(file: string): Promise<void> {
  const d = await projectStore().getState().openDocument(file);
  const dir = projectStore().getState().dir;
  if (dir) rememberDocument(dir, file);
  setWorkspace(WORKSPACE_OF[d.kind]);
}

/** Opens an item of the manifest in its workspace. */
export async function openItem(c: Collection, id: string): Promise<void> {
  const m = projectStore().getState().manifest;
  const it = m && findItem(m, c, id);
  if (it) await openDocument(it.file);
}

/** Closes a tab, asking to save it when it has changes. */
export async function closeTab(file: string): Promise<boolean> {
  const s = projectStore().getState();
  const d = s.docs[file];
  if (!d) return true;
  if (isDirty(d) && !(await settleUnsaved([file], "closing it"))) return false;
  projectStore().getState().closeDocument(file);
  return true;
}

/** The document the current workspace edits (its most recent tab of its kind), else the active tab. */
export function currentDocument(kind?: DocKind): string | null {
  const s = projectStore().getState();
  if (kind) return s.lastOfKind[kind] ?? null;
  return s.active;
}

/** Saves one document and reports. */
export async function saveDocument(file: string | null): Promise<void> {
  if (!file) return;
  useApp.setState({ saving: true });
  try {
    await projectStore().getState().save(file);
    useApp.setState({ savedAt: Date.now() });
  } finally {
    useApp.setState({ saving: false });
  }
}

export async function saveAll(): Promise<string[]> {
  useApp.setState({ saving: true });
  try {
    const files = await projectStore().getState().saveAll();
    useApp.setState({ savedAt: Date.now() });
    return files;
  } finally {
    useApp.setState({ saving: false });
  }
}

// Items --------------------------------------------------------------------------------------

const NOUN: Record<Collection, string> = { cast: "cast member", sets: "set", scenes: "scene", sequences: "sequence" };

/** Asks for a new display name. */
export async function renameItemDialog(c: Collection, id: string): Promise<void> {
  const s = projectStore().getState();
  const it = s.manifest && findItem(s.manifest, c, id);
  if (!it) return;
  const name = await dialogs.prompt({ title: `Rename ${NOUN[c]}`, label: "Name", value: it.name, okLabel: "Rename", validate: (v) => (v.trim() ? null : "A name is required") });
  if (name === null || name.trim() === it.name) return;
  await s.updateItem(c, id, { name: name.trim() });
}

/** Asks for a new id and renames it everywhere (its file and the references to it). */
export async function changeIdDialog(c: Collection, id: string): Promise<void> {
  const s = projectStore().getState();
  if (!s.manifest) return;
  const taken = new Set(s.manifest[c].map((e) => e.id));
  const next = await dialogs.prompt({
    title: `Change the id of "${id}"`,
    label: "Id",
    value: id,
    okLabel: "Change Id",
    hint: KIND_OF[c] === "character" ? "Scenes that use this character are updated, and its file is renamed." : KIND_OF[c] === "scene" ? "Sequences that use this scene are updated, and its file is renamed." : "Its file is renamed.",
    validate: (v) => (!ID_PATTERN.test(v) ? "Use lowercase letters, digits and dashes, starting with a letter or a digit" : v !== id && taken.has(v) ? `"${v}" is already used` : null),
  });
  if (next === null || next === id) return;
  await s.renameItem(c, id, next);
  toast({ kind: "success", title: `Renamed ${id} to ${next}` });
}

/** Duplicates an item and reports its new id. */
export async function duplicateItemAction(c: Collection, id: string): Promise<string> {
  const nid = await projectStore().getState().duplicateItem(c, id);
  toast({ kind: "success", title: `Duplicated as ${nid}` });
  return nid;
}

/** Asks how to delete an item (with where it is used) and does it. */
export async function deleteItemDialog(c: Collection, id: string): Promise<void> {
  const s = projectStore().getState();
  if (!s.manifest) return;
  const it = findItem(s.manifest, c, id);
  if (!it) return;
  const scenes: Record<string, SceneDoc | undefined> = {};
  const sequences: Record<string, SequenceDoc | undefined> = {};
  if (c === "cast") for (const x of s.manifest.scenes) scenes[x.file] = (await s.readDocument(x.file).catch(() => undefined)) as SceneDoc | undefined;
  if (c === "scenes") for (const x of s.manifest.sequences) sequences[x.file] = (await s.readDocument(x.file).catch(() => undefined)) as SequenceDoc | undefined;
  const used = usages(s.manifest, c, id, { scenes, sequences });
  const choice = await dialogs.choose({
    title: `Delete ${it.name}?`,
    message: (
      <>
        {used.length ? <p>It is used by {used.join(", ")}: they will refer to a missing file.</p> : null}
        <p>
          Remove it from the project only (its file <span className="mono">{it.file}</span> stays in the folder), or delete the file too. This cannot be undone.
        </p>
      </>
    ),
    choices: [
      { id: "cancel", label: "Cancel" },
      { id: "remove", label: "Remove from Project" },
      { id: "delete", label: "Delete File Too", variant: "danger" },
    ],
  });
  if (choice !== "remove" && choice !== "delete") return;
  await s.removeItem(c, id, { deleteFile: choice === "delete" });
  toast({ title: `${it.name} ${choice === "delete" ? "deleted" : "removed from the project"}` });
}

/** Asks for a name and adds a new item with a starting document (a blank character, an empty set or scene, a one-shot sequence). */
export async function newItemDialog(c: Collection): Promise<string | null> {
  const s = projectStore().getState();
  const m = s.manifest;
  if (!m) return null;
  if (c === "sequences" && !m.scenes.length) {
    toast({ kind: "warning", title: "Add a scene first", message: "A sequence is made of shots of the project's scenes." });
    return null;
  }
  const name = await dialogs.prompt({
    title: `New ${NOUN[c]}`,
    label: "Name",
    value: "",
    okLabel: "Create",
    hint: "The id (file name) is made from it; change it later with Change Id.",
    validate: (v) => (v.trim() ? null : "A name is required"),
  });
  if (!name) return null;
  const id = uniqueId(name, m[c].map((e) => e.id));
  const kind = KIND_OF[c];
  const file = defaultFile(kind, id);
  const doc = kind === "character" ? blankCharacter(id) : kind === "set" ? emptySet(m) : kind === "scene" ? emptyScene(m) : sequenceOf(m, file, m.scenes[0].id);
  await s.addItem(c, { id, name: name.trim() }, doc);
  await openDocument(file);
  return id;
}
