import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { toSlash } from "./path";
import { type AppSettings, DEFAULT_SETTINGS, type DirEntry, type FfmpegInfo, type Host, type RecentProject, type RenderJob, hostError } from "./types";

/** `invoke` with errors as `Error`s (Tauri rejects with the Rust side's message string). */
async function call<T>(cmd: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>): Promise<T> {
  try {
    return await invoke<T>(cmd, args, headers ? { headers } : undefined);
  } catch (e) {
    throw hostError(e);
  }
}

/** Subscribes to a Tauri event; the returned function unsubscribes (even before `listen` resolved). */
function subscribe<T>(event: string, handler: (payload: T) => void): () => void {
  let stop: (() => void) | null = null;
  let stopped = false;
  void listen<T>(event, (e) => handler(e.payload)).then((un) => {
    if (stopped) un();
    else stop = un;
  });
  return () => {
    stopped = true;
    stop?.();
  };
}

/** The desktop host: the Rust commands of `src-tauri` and the dialog plugin. */
export function createTauriHost(): Host {
  return {
    kind: "tauri",
    readText: (path) => call("fs_read_text", { path }),
    writeText: (path, text) => call("fs_write_text", { path, text }),
    readBytes: async (path) => new Uint8Array(await call<ArrayBuffer>("fs_read_bytes", { path })),
    writeBytes: (path, bytes) => call("fs_write_bytes", bytes, { "x-path": encodeURIComponent(path) }),
    list: (dir) => call<DirEntry[]>("fs_list", { dir }),
    exists: (path) => call("fs_exists", { path }),
    mkdir: (path) => call("fs_mkdir", { path }),
    remove: (path) => call("fs_remove", { path }),
    rename: (from, to) => call("fs_rename", { from, to }),
    copy: (from, to) => call("fs_copy", { from, to }),

    pickFolder: async (o) => {
      const r = await open({ directory: true, multiple: false, title: o?.title, defaultPath: o?.defaultPath });
      return typeof r === "string" ? toSlash(r) : null;
    },
    pickFile: async (o) => {
      const r = await open({ directory: false, multiple: !!o?.multiple, title: o?.title, filters: o?.filters });
      if (r === null) return null;
      return (Array.isArray(r) ? r : [r]).map(toSlash);
    },
    pickSave: async (o) => {
      const r = await save({ title: o?.title, defaultPath: o?.defaultName, filters: o?.filters });
      return r ? toSlash(r) : null;
    },
    confirm: (message, o) => ask(message, { title: o?.title ?? "animeStudio", kind: o?.danger ? "warning" : "info", okLabel: o?.okLabel }),

    exportArchive: (projectDir, archivePath) => call("archive_export", { projectDir, archivePath }),
    importArchive: (archivePath, intoDir) => call("archive_import", { archivePath, intoDir }),

    recent: async () => {
      const list = await call<unknown>("app_recent");
      return Array.isArray(list) ? (list as RecentProject[]) : [];
    },
    setRecent: (list) => call("app_set_recent", { list }),
    settings: async () => ({ ...DEFAULT_SETTINGS, ...((await call<Partial<AppSettings> | null>("app_settings")) ?? {}) }),
    setSettings: (settings) => call("app_set_settings", { settings }),
    reveal: (path) => call("app_reveal", { path }),
    setTitle: (title) => call("app_set_title", { title }),

    onMenu: (handler) => subscribe<string>("menu", handler),
    onCloseRequested: (handler) => subscribe<null>("close-requested", () => handler()),
    setCloseGuard: (on) => call("app_set_close_guard", { on }),
    quit: () => call("app_quit"),

    ffmpeg: (path) => call<FfmpegInfo>("ffmpeg_detect", { path: path || null }),
    renderStart: (job: RenderJob) => call("render_start", { job }),
    renderFrame: (job, png) => call("render_frame", png, { "x-job": encodeURIComponent(job) }),
    renderFinish: (job) => call("render_finish", { job }),
    renderCancel: (job) => call("render_cancel", { job }),
    renderOpen: (path) => call("render_open", { path }),
  };
}
