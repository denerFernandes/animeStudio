import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { basename, dirname, isInside, join, normalize } from "./path";
import { type AppSettings, DEFAULT_SETTINGS, type DirEntry, type Filter, type Host, type RecentProject, type RenderJob, hostError } from "./types";

/**
 * How the memory host asks the user things: the app gives it its in-app prompts at start
 * (`src/app`), the tests give it scripted answers. Every member is optional; the defaults are the
 * browser's own (`window.prompt`, `window.confirm`, a file input, an `<a download>`).
 */
export interface MemoryHostUI {
  /** A folder path in the in-memory file system, or `null`. */
  pickFolder?(o: { title?: string; defaultPath?: string }): Promise<string | null>;
  /** Where to save (a path in the in-memory file system), or `null`. */
  pickSave?(o: { title?: string; defaultName?: string; filters?: Filter[] }): Promise<string | null>;
  /** Real files from the user's computer, or `null`. */
  pickFiles?(o: { title?: string; filters?: Filter[]; multiple?: boolean }): Promise<File[] | null>;
  confirm?(message: string, o?: { title?: string; danger?: boolean; okLabel?: string }): Promise<boolean>;
  /** Hands a file to the user (a browser download). */
  download?(name: string, bytes: Uint8Array): void;
  /** A short message (what "Reveal in Finder" shows here). */
  notify?(message: string): void;
}

export interface MemoryHostOptions {
  /** Files to start with, by absolute path. */
  seed?: Record<string, string | Uint8Array>;
  ui?: MemoryHostUI;
  /** Where recent projects and settings live (default `localStorage` when there is one). */
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
}

/** Folders at a project's root that archives leave out (as the Rust side). */
const EXCLUDED = ["renders", ".animestudio"];
const MANIFEST = "project.animestudio.json";
const UPLOADS = "/uploads";

const notFound = (p: string) => new Error(`Not found: ${p}`);

function defaultPickFiles(o: { filters?: Filter[]; multiple?: boolean }): Promise<File[] | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = !!o.multiple;
    const exts = o.filters?.flatMap((f) => f.extensions.map((e) => `.${e}`));
    if (exts?.length && !exts.includes(".*")) input.accept = exts.join(",");
    input.onchange = () => resolve(input.files?.length ? [...input.files] : null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

function defaultDownload(name: string, bytes: Uint8Array): void {
  if (typeof document === "undefined") return;
  const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The in-memory file system behind the memory host (exported for the tests). */
export class MemoryFs {
  readonly files = new Map<string, { data: Uint8Array; modified: number }>();
  readonly dirs = new Set<string>(["/"]);

  private check(path: string): string {
    if (!path.startsWith("/")) throw new Error(`Not an absolute path: ${path}`);
    return normalize(path);
  }

  mkdir(path: string): void {
    let p = this.check(path);
    if (this.files.has(p)) throw new Error(`A file is in the way: ${p}`);
    while (!this.dirs.has(p)) {
      this.dirs.add(p);
      p = dirname(p);
    }
  }

  write(path: string, data: Uint8Array): void {
    const p = this.check(path);
    if (this.dirs.has(p)) throw new Error(`A folder is in the way: ${p}`);
    this.mkdir(dirname(p));
    this.files.set(p, { data: data.slice(), modified: Date.now() });
  }

  read(path: string): Uint8Array {
    const p = this.check(path);
    const f = this.files.get(p);
    if (!f) throw notFound(p);
    return f.data.slice();
  }

  exists(path: string): boolean {
    const p = this.check(path);
    return this.files.has(p) || this.dirs.has(p);
  }

  isDir(path: string): boolean {
    return this.dirs.has(this.check(path));
  }

  list(dir: string): DirEntry[] {
    const d = this.check(dir);
    if (!this.dirs.has(d)) throw notFound(d);
    const prefix = d === "/" ? "/" : `${d}/`;
    const out = new Map<string, DirEntry>();
    for (const [p, f] of this.files) {
      if (!p.startsWith(prefix)) continue;
      const rest = p.slice(prefix.length);
      if (!rest.includes("/")) out.set(rest, { name: rest, dir: false, size: f.data.length, modified: f.modified });
    }
    for (const p of this.dirs) {
      if (p === d || !p.startsWith(prefix)) continue;
      const rest = p.slice(prefix.length);
      if (!rest.includes("/")) out.set(rest, { name: rest, dir: true, size: 0, modified: 0 });
    }
    return [...out.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  /** Every file under a folder, by path relative to it. */
  walk(dir: string): [string, Uint8Array][] {
    const d = this.check(dir);
    const prefix = d === "/" ? "/" : `${d}/`;
    return [...this.files].filter(([p]) => p.startsWith(prefix)).map(([p, f]) => [p.slice(prefix.length), f.data]);
  }

  remove(path: string): void {
    const p = this.check(path);
    if (p === "/") throw new Error("Cannot remove the root folder");
    this.files.delete(p);
    for (const f of [...this.files.keys()]) if (isInside(p, f)) this.files.delete(f);
    for (const d of [...this.dirs]) if (isInside(p, d)) this.dirs.delete(d);
  }

  copy(from: string, to: string): void {
    const a = this.check(from);
    const b = this.check(to);
    if (this.files.has(a)) return this.write(b, this.files.get(a)!.data);
    if (!this.dirs.has(a)) throw notFound(a);
    if (isInside(a, b)) throw new Error(`Cannot copy a folder into itself: ${b}`);
    this.mkdir(b);
    for (const d of [...this.dirs]) if (isInside(a, d)) this.mkdir(b + d.slice(a.length));
    for (const [rel, data] of this.walk(a)) this.write(join(b, rel), data);
  }

  rename(from: string, to: string): void {
    const a = this.check(from);
    const b = this.check(to);
    if (a === b) return;
    if (!this.exists(a)) throw notFound(a);
    if (this.dirs.has(a) && isInside(a, b)) throw new Error(`Cannot move a folder into itself: ${b}`);
    this.copy(a, b);
    this.remove(a);
  }
}

/** Unsafe archive entry names (the zip-slip checks of the Rust side). */
export function unsafeEntry(name: string): boolean {
  if (name.startsWith("/") || name.startsWith("\\") || /^[A-Za-z]:/.test(name)) return true;
  return name.split(/[\\/]/).some((seg) => seg === "..");
}

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

/**
 * The browser host: an in-memory file system (lost on reload: export an archive to keep work),
 * the app's in-app prompts for folders and save locations, file inputs for opening files from the
 * computer, downloads for exported archives. Video export collects the frames but cannot encode
 * them (no ffmpeg in a browser).
 */
export function createMemoryHost(o: MemoryHostOptions = {}): Host & { fs: MemoryFs; setUI(ui: MemoryHostUI): void } {
  const fs = new MemoryFs();
  for (const [p, data] of Object.entries(o.seed ?? {})) fs.write(p, typeof data === "string" ? strToU8(data) : data);
  let ui: MemoryHostUI = o.ui ?? {};
  const storage = o.storage === undefined ? (typeof localStorage !== "undefined" ? localStorage : memoryStorage()) : (o.storage ?? memoryStorage());
  let closeGuard = false;
  const jobs = new Map<string, { job: RenderJob; frames: Uint8Array[] }>();
  let nextJob = 0;

  // Every call is async and turns thrown errors into rejections, like the Rust side.
  const run = async <T>(f: () => T | Promise<T>): Promise<T> => {
    try {
      return await f();
    } catch (e) {
      throw hostError(e);
    }
  };
  const readJson = <T>(key: string, fallback: T): T => {
    try {
      const raw = storage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  };

  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (!closeGuard) return;
    e.preventDefault();
    // Older browsers need returnValue set to show their own "leave site?" prompt.
    e.returnValue = "";
  };
  if (typeof window !== "undefined") window.addEventListener("beforeunload", onBeforeUnload);

  const host: Host & { fs: MemoryFs; setUI(ui: MemoryHostUI): void } = {
    kind: "memory",
    fs,
    setUI: (next) => {
      ui = next;
    },
    readText: (path) => run(() => strFromU8(fs.read(path))),
    writeText: (path, text) => run(() => fs.write(path, strToU8(text))),
    readBytes: (path) => run(() => fs.read(path)),
    writeBytes: (path, bytes) => run(() => fs.write(path, bytes)),
    list: (dir) => run(() => fs.list(dir)),
    exists: (path) => run(() => fs.exists(path)),
    mkdir: (path) => run(() => fs.mkdir(path)),
    remove: (path) => run(() => fs.remove(path)),
    rename: (from, to) => run(() => fs.rename(from, to)),
    copy: (from, to) => run(() => fs.copy(from, to)),

    pickFolder: (opts) =>
      run(async () => {
        const ask = ui.pickFolder ?? (async (x: { title?: string; defaultPath?: string }) => (typeof window === "undefined" ? null : window.prompt(x.title ?? "Folder", x.defaultPath ?? "/projects/")));
        const p = await ask({ title: opts?.title, defaultPath: opts?.defaultPath });
        return p ? normalize(p.startsWith("/") ? p : `/${p}`) : null;
      }),
    pickFile: (opts) =>
      run(async () => {
        const files = await (ui.pickFiles ?? defaultPickFiles)({ title: opts?.title, filters: opts?.filters, multiple: opts?.multiple });
        if (!files?.length) return null;
        const out: string[] = [];
        for (const f of files) {
          const p = join(UPLOADS, f.name);
          fs.write(p, new Uint8Array(await f.arrayBuffer()));
          out.push(p);
        }
        return out;
      }),
    pickSave: (opts) =>
      run(async () => {
        const ask = ui.pickSave ?? (async (x: { title?: string; defaultName?: string }) => (typeof window === "undefined" ? null : window.prompt(x.title ?? "Save as", `/downloads/${x.defaultName ?? ""}`)));
        const p = await ask({ title: opts?.title, defaultName: opts?.defaultName, filters: opts?.filters });
        return p ? normalize(p.startsWith("/") ? p : `/${p}`) : null;
      }),
    confirm: (message, opts) => run(async () => (ui.confirm ? ui.confirm(message, opts) : typeof window !== "undefined" && window.confirm(message))),

    exportArchive: (projectDir, archivePath) =>
      run(() => {
        const dir = normalize(projectDir);
        if (!fs.exists(join(dir, MANIFEST))) throw new Error(`Not a project folder (no ${MANIFEST}): ${dir}`);
        const entries: Record<string, Uint8Array> = {};
        for (const [rel, data] of fs.walk(dir)) {
          const top = rel.split("/")[0];
          if (rel.includes("/") && EXCLUDED.includes(top)) continue;
          entries[rel] = data;
        }
        const zip = zipSync(entries, { level: 6 });
        fs.write(archivePath, zip);
        (ui.download ?? defaultDownload)(basename(archivePath), zip);
      }),
    importArchive: (archivePath, intoDir) =>
      run(() => {
        let entries: Record<string, Uint8Array>;
        try {
          entries = unzipSync(fs.read(archivePath));
        } catch (e) {
          throw new Error(`Not a project archive (${(e as Error).message})`);
        }
        for (const name of Object.keys(entries)) if (unsafeEntry(name)) throw new Error(`The archive contains an unsafe path (${name}); it was not imported.`);
        const into = normalize(intoDir);
        if (fs.exists(into) && (!fs.isDir(into) || fs.list(into).length)) throw new Error(`The folder is not empty: ${into}`);
        fs.mkdir(into);
        for (const [name, data] of Object.entries(entries)) {
          if (name.endsWith("/")) fs.mkdir(join(into, name));
          else fs.write(join(into, name), data);
        }
        if (fs.exists(join(into, MANIFEST))) return into;
        const subs = fs.list(into).filter((e) => e.dir && fs.exists(join(into, e.name, MANIFEST)));
        if (subs.length === 1) return join(into, subs[0].name);
        throw new Error(`The archive holds no project (${MANIFEST} not found).`);
      }),

    recent: () => run(() => readJson<RecentProject[]>("animestudio.desktop.recent", [])),
    setRecent: (list) => run(() => storage.setItem("animestudio.desktop.recent", JSON.stringify(list))),
    settings: () => run(() => ({ ...DEFAULT_SETTINGS, ...readJson<Partial<AppSettings>>("animestudio.desktop.settings", {}) })),
    setSettings: (s) => run(() => storage.setItem("animestudio.desktop.settings", JSON.stringify(s))),
    reveal: (path) => run(() => ui.notify?.(`${path} is in the browser's in-memory file system: export a project archive to keep it.`)),
    setTitle: (title) =>
      run(() => {
        if (typeof document !== "undefined") document.title = title;
      }),

    onMenu: () => () => {},
    onCloseRequested: () => () => {},
    setCloseGuard: (on) =>
      run(() => {
        closeGuard = on;
      }),
    quit: () => run(() => {}),

    ffmpeg: () => run(() => ({ found: false })),
    renderStart: (job) =>
      run(() => {
        if (job.width <= 0 || job.height <= 0 || job.width % 2 || job.height % 2) throw new Error(`The video size must be even numbers of pixels (got ${job.width}×${job.height}).`);
        const id = `job-${++nextJob}`;
        jobs.set(id, { job, frames: [] });
        return id;
      }),
    renderFrame: (id, png) =>
      run(() => {
        const j = jobs.get(id);
        if (!j) throw new Error(`No render job ${id}`);
        j.frames.push(png.slice());
      }),
    renderFinish: (id) =>
      run(() => {
        const j = jobs.get(id);
        if (!j) throw new Error(`No render job ${id}`);
        jobs.delete(id);
        const folder = `${j.job.output.replace(/\.[^./]*$/, "")}_frames`;
        j.frames.forEach((f, i) => fs.write(join(folder, `frame_${String(i + 1).padStart(5, "0")}.png`), f));
        throw new Error(`ffmpeg is not available in the browser: the ${j.frames.length} frames were kept as PNG files in ${folder}. Use the desktop app to encode a video.`);
      }),
    renderCancel: (id) =>
      run(() => {
        jobs.delete(id);
      }),
    renderOpen: (path) =>
      run(() => {
        throw new Error(`Videos cannot be played from the browser's in-memory file system (${basename(path)}).`);
      }),
  };
  return host;
}
