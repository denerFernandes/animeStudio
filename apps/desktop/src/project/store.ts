import { useStore } from "zustand";
import { type StoreApi, createStore } from "zustand/vanilla";
import type { Host } from "../host";
import { type OpenDoc, editDoc, endGesture, isDirty, markSaved, openDoc, redoDoc, rewriteDoc, undoDoc } from "./history";
import { createProject, loadManifest, readDocument, readJson, saveManifest, toJson, writeDocument } from "./io";
import { type Collection, type DocKind, absolute, kindOfFile } from "./paths";
import { type Item, addItem, duplicateItem, findItem, planRename, removeItem, reorderItem, rewriteRefs, updateItem } from "./project";
import type { NewItem, NewProjectOptions } from "./project";
import type { Manifest } from "./schema";

/**
 * The project store (zustand): the open project, its manifest, the open documents with their
 * undo histories and dirty flags, the document tabs. Every file operation goes through the
 * {@link Host}; failures reject with an `Error` to show (the app's commands turn them into toasts).
 *
 * The store never asks the user anything: the app asks first (unsaved changes, deletions) and then
 * calls the plain operation. Workspaces read it with {@link useProject} and act through
 * `projectStore.getState()`.
 */
export interface ProjectState {
  host: Host;
  /** The project folder, or `null` on the welcome screen. */
  dir: string | null;
  manifest: Manifest | null;
  /** Open documents by project-relative file. */
  docs: Record<string, OpenDoc>;
  /** Open documents in tab order. */
  tabs: string[];
  /** The active tab. */
  active: string | null;
  /** The most recently active document of each kind (what each workspace shows). */
  lastOfKind: Partial<Record<DocKind, string>>;
  /** Bumped by every write to the project (saves, manifest changes, renames): a cache key for previews. */
  revision: number;

  // Project ----------------------------------------------------------------------------------
  /** Opens the project in `dir` (closing the current one without asking). */
  openProject(dir: string): Promise<Manifest>;
  /** Creates a project in `dir` and opens it. */
  createProject(dir: string, o: NewProjectOptions): Promise<Manifest>;
  /** Closes the project without asking (check {@link unsaved} first). */
  closeProject(): void;
  /** Changes the manifest and writes it. */
  updateManifest(update: (m: Manifest) => Manifest): Promise<void>;

  // Items (manifest entries and their files) -------------------------------------------------
  /** Adds an item and writes its document; returns its file. Refuses a file that already exists. */
  addItem(c: Collection, item: NewItem, doc: unknown): Promise<string>;
  /** Changes an item's fields other than id and file (name, role, notes, tags, set, source…). */
  updateItem(c: Collection, id: string, patch: Partial<Item>): Promise<void>;
  /** Renames an id: moves its file when named after it and rewrites references in scenes and sequences (open or not). */
  renameItem(c: Collection, oldId: string, newId: string): Promise<void>;
  /** Removes an item (closing its document); with `deleteFile` its file is deleted too. */
  removeItem(c: Collection, id: string, o?: { deleteFile?: boolean }): Promise<void>;
  /** Duplicates an item with its document's current content; returns the new id. */
  duplicateItem(c: Collection, id: string, o?: { newId?: string; name?: string }): Promise<string>;
  reorderItems(c: Collection, from: number, to: number): Promise<void>;

  // Documents --------------------------------------------------------------------------------
  /** Opens a document (or returns it when open) and, by default, makes it the active tab. */
  openDocument(file: string, o?: { activate?: boolean }): Promise<OpenDoc>;
  /** Makes an open document the active tab (`null`: none). */
  activate(file: string | null): void;
  /** An edit (one undo step; edits sharing `gesture` coalesce until {@link endGesture}). */
  edit(file: string, doc: unknown, gesture?: string | null): void;
  endGesture(file: string): void;
  undo(file: string): void;
  redo(file: string): void;
  canUndo(file: string): boolean;
  canRedo(file: string): boolean;
  /** Writes a document (its current state). */
  save(file: string): Promise<void>;
  /** Writes every unsaved document; returns the files written. */
  saveAll(): Promise<string[]>;
  /** Back to the last saved state (one undo step). */
  revert(file: string): void;
  /** Closes a document without asking (check `isDirty` first). */
  closeDocument(file: string): void;
  /** A document's current content: the open one's, else read from disk (not opened). */
  readDocument(file: string): Promise<unknown>;
  /** The files with unsaved changes. */
  unsaved(): string[];
}

export type ProjectStore = StoreApi<ProjectState>;

const empty = { dir: null, manifest: null, docs: {}, tabs: [], active: null, lastOfKind: {} } satisfies Partial<ProjectState>;

function requireProject(s: ProjectState): { dir: string; manifest: Manifest } {
  if (!s.dir || !s.manifest) throw new Error("No project is open.");
  return { dir: s.dir, manifest: s.manifest };
}

/** Creates a project store over a host (one per app; tests make their own). */
export function createProjectStore(host: Host): ProjectStore {
  const store = createStore<ProjectState>()((set, get) => {
    const patchDoc = (file: string, f: (d: OpenDoc) => OpenDoc) => {
      const d = get().docs[file];
      if (!d) return;
      const next = f(d);
      if (next !== d) set({ docs: { ...get().docs, [file]: next } });
    };
    const bump = () => set({ revision: get().revision + 1 });
    const writeManifest = async (m: Manifest) => {
      const { dir } = requireProject(get());
      await saveManifest(host, dir, m);
      set({ manifest: m });
      bump();
    };

    return {
      host,
      ...empty,
      revision: 0,

      openProject: async (dir) => {
        const manifest = await loadManifest(host, dir);
        set({ ...empty, dir, manifest, revision: get().revision + 1 });
        return manifest;
      },
      createProject: async (dir, o) => {
        const manifest = await createProject(host, dir, o);
        set({ ...empty, dir, manifest, revision: get().revision + 1 });
        return manifest;
      },
      closeProject: () => set({ ...empty }),
      updateManifest: async (update) => writeManifest(update(requireProject(get()).manifest)),

      addItem: async (c, item, doc) => {
        const { dir, manifest } = requireProject(get());
        const next = addItem(manifest, c, item);
        const file = findItem(next, c, item.id)!.file;
        if (await host.exists(absolute(dir, file))) throw new Error(`${file} already exists in the project folder.`);
        await writeDocument(host, dir, file, doc);
        await writeManifest(next);
        return file;
      },
      updateItem: async (c, id, patch) => writeManifest(updateItem(requireProject(get()).manifest, c, id, patch)),
      renameItem: async (c, oldId, newId) => {
        const { dir, manifest } = requireProject(get());
        const plan = planRename(manifest, c, oldId, newId);
        if (plan.manifest === manifest) return;
        // 1. The item's own file.
        if (plan.move) {
          if (await host.exists(absolute(dir, plan.move.to))) throw new Error(`${plan.move.to} already exists in the project folder.`);
          await host.rename(absolute(dir, plan.move.from), absolute(dir, plan.move.to));
          const { docs, tabs, active, lastOfKind } = get();
          const moved = docs[plan.move.from];
          if (moved) {
            const { [plan.move.from]: _old, ...rest } = docs;
            const to = plan.move.to;
            const ren = (f: string | null | undefined) => (f === plan.move!.from ? to : f);
            set({
              docs: { ...rest, [to]: { ...moved, file: to } },
              tabs: tabs.map((t) => ren(t)!),
              active: ren(active) ?? null,
              lastOfKind: Object.fromEntries(Object.entries(lastOfKind).map(([k, v]) => [k, ren(v)])) as ProjectState["lastOfKind"],
            });
          }
        }
        // 2. References in scenes / sequences, on disk and in open documents.
        for (const a of plan.affects) {
          const path = absolute(dir, a.file);
          if (await host.exists(path)) {
            const disk = await readJson(host, path);
            const next = rewriteRefs(a.kind, disk, a.file, plan.rename);
            if (next !== disk) await host.writeText(path, toJson(next));
          }
          patchDoc(a.file, (d) => rewriteDoc(d, (doc) => rewriteRefs(a.kind, doc, a.file, plan.rename)));
        }
        // 3. The manifest.
        await writeManifest(plan.manifest);
      },
      removeItem: async (c, id, o) => {
        const { dir, manifest } = requireProject(get());
        const item = findItem(manifest, c, id);
        if (!item) throw new Error(`No item "${id}".`);
        get().closeDocument(item.file);
        await writeManifest(removeItem(manifest, c, id));
        if (o?.deleteFile) await host.remove(absolute(dir, item.file));
      },
      duplicateItem: async (c, id, o) => {
        const { dir, manifest } = requireProject(get());
        const r = duplicateItem(manifest, c, id, o?.newId, o?.name);
        if (await host.exists(absolute(dir, r.copy.to))) throw new Error(`${r.copy.to} already exists in the project folder.`);
        await host.writeText(absolute(dir, r.copy.to), toJson(await get().readDocument(r.copy.from)));
        await writeManifest(r.manifest);
        return r.id;
      },
      reorderItems: async (c, from, to) => writeManifest(reorderItem(requireProject(get()).manifest, c, from, to)),

      openDocument: async (file, o) => {
        const activate = o?.activate ?? true;
        let d = get().docs[file];
        if (!d) {
          const { dir } = requireProject(get());
          const { kind, doc } = await readDocument(host, dir, file);
          d = get().docs[file] ?? openDoc(file, kind, doc);
          set({ docs: { ...get().docs, [file]: d }, tabs: get().tabs.includes(file) ? get().tabs : [...get().tabs, file] });
        }
        if (activate) get().activate(file);
        return d;
      },
      activate: (file) => {
        if (file === null) return set({ active: null });
        const d = get().docs[file];
        if (!d) return;
        set({ active: file, lastOfKind: { ...get().lastOfKind, [d.kind]: file } });
      },
      edit: (file, doc, gesture = null) => patchDoc(file, (d) => editDoc(d, doc, gesture)),
      endGesture: (file) => patchDoc(file, endGesture),
      undo: (file) => patchDoc(file, (d) => undoDoc(d)),
      redo: (file) => patchDoc(file, (d) => redoDoc(d)),
      canUndo: (file) => (get().docs[file]?.past.length ?? 0) > 0,
      canRedo: (file) => (get().docs[file]?.future.length ?? 0) > 0,
      save: async (file) => {
        const { dir } = requireProject(get());
        const d = get().docs[file];
        if (!d) return;
        const doc = d.doc;
        await writeDocument(host, dir, file, doc);
        patchDoc(file, (x) => markSaved(x, doc));
        bump();
      },
      saveAll: async () => {
        const files = get().unsaved();
        for (const f of files) await get().save(f);
        return files;
      },
      revert: (file) => patchDoc(file, (d) => (isDirty(d) ? editDoc(d, d.saved) : d)),
      closeDocument: (file) => {
        const { docs, tabs, active, lastOfKind } = get();
        if (!docs[file]) return;
        const { [file]: _closed, ...rest } = docs;
        const i = tabs.indexOf(file);
        const nextTabs = tabs.filter((t) => t !== file);
        const nextActive = active === file ? (nextTabs[Math.min(i, nextTabs.length - 1)] ?? null) : active;
        const kind = docs[file].kind;
        const nextLast = { ...lastOfKind };
        if (nextLast[kind] === file) {
          const other = [...nextTabs].reverse().find((t) => rest[t]?.kind === kind);
          if (other) nextLast[kind] = other;
          else delete nextLast[kind];
        }
        set({ docs: rest, tabs: nextTabs, active: nextActive, lastOfKind: nextLast });
        if (nextActive && nextActive !== active) get().activate(nextActive);
      },
      readDocument: async (file) => {
        const d = get().docs[file];
        if (d) return d.doc;
        const { dir } = requireProject(get());
        if (!kindOfFile(file)) throw new Error(`Unknown kind of document: ${file}`);
        return readJson(host, absolute(dir, file));
      },
      unsaved: () => Object.values(get().docs).filter(isDirty).map((d) => d.file),
    };
  });
  return store;
}

let current: ProjectStore | null = null;

/** Creates the app's project store (once, at start). */
export function initProjectStore(host: Host): ProjectStore {
  current = createProjectStore(host);
  return current;
}

/** The app's project store. */
export function projectStore(): ProjectStore {
  if (!current) throw new Error("The project store is not created yet");
  return current;
}

/** Reads the app's project store in a component: `useProject((s) => s.manifest)`. */
export function useProject<T>(selector: (s: ProjectState) => T): T {
  return useStore(projectStore(), selector);
}

export { isDirty } from "./history";
export type { OpenDoc } from "./history";
