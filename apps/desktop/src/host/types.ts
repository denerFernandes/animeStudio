/**
 * The host boundary: everything outside the webview (files, dialogs, archives, app data, the
 * native window, video export) goes through one {@link Host}. The UI never calls Tauri directly.
 *
 * Two implementations: `tauri.ts` (the desktop app: Rust commands and the dialog plugin) and
 * `memory.ts` (a plain browser and the tests: an in-memory file system seeded with the sample
 * project, downloads for saved archives, file inputs for picked files). `index.ts` picks one.
 *
 * Paths are absolute and "/"-separated on every OS (`/Users/me/Show`, `C:/Users/me/Show`); the
 * Rust side converts. Every method rejects with an `Error` whose message is fit to show to the
 * user.
 */

/** A file-type filter of the open / save dialogs. */
export interface Filter {
  /** Shown in the dialog, e.g. "animeStudio project". */
  name: string;
  /** Extensions without the dot, e.g. `["animestudio"]` or `["json"]`. */
  extensions: string[];
}

/** One entry of {@link Host.list}. */
export interface DirEntry {
  name: string;
  dir: boolean;
  /** Bytes (0 for folders). */
  size: number;
  /** Last modification, milliseconds since the Unix epoch. */
  modified: number;
}

/** A project in the welcome screen's recent list. */
export interface RecentProject {
  /** The project folder. */
  path: string;
  name: string;
  /** When it was last opened, milliseconds since the Unix epoch. */
  opened: number;
}

export type ThemeSetting = "dark" | "light" | "auto";

/** The app's settings (stored by the host as JSON; new fields must be optional or defaulted in `DEFAULT_SETTINGS`). */
export interface AppSettings {
  theme: ThemeSetting;
  /** Save edited documents automatically. */
  autosave: boolean;
  /** Milliseconds after the last edit before an autosave. */
  autosaveDelay: number;
  /** ffmpeg to use for video export; empty: found on `PATH` or the usual install folders. */
  ffmpegPath: string;
  /** Interface density: `compact` shrinks row heights a little. */
  density: "comfortable" | "compact";
  /** How many recent projects the welcome screen keeps. */
  recentLimit: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  autosave: true,
  autosaveDelay: 2000,
  ffmpegPath: "",
  density: "comfortable",
  recentLimit: 12,
};

/**
 * A video render (see the architecture's "Export pipeline"). ffmpeg's command line is built by the
 * export workspace (`src/workspaces/export/ffmpeg.ts`) and checked by the Rust side before it runs
 * the detected ffmpeg: allowed options only, the frames on stdin (`-i -`, PNG images in order),
 * extra inputs only from `inputs`, and `output` as the last argument and the only file written.
 */
export interface RenderJob {
  /** The video file to write (absolute). */
  output: string;
  /** Output size in pixels: the frames arrive at this size. */
  width: number;
  height: number;
  fps: number;
  /** ffmpeg's arguments without the program (the export workspace's `ffmpegArgs`). The desktop host refuses a job without them. */
  args?: string[];
  /** Files ffmpeg may read besides the frames (the audio mix as a WAV file), absolute. */
  inputs?: string[];
  /** ffmpeg to use (Settings; default: the one {@link Host.ffmpeg} finds). */
  ffmpeg?: string;
}

export interface FfmpegInfo {
  found: boolean;
  path?: string;
  version?: string;
}

export interface Host {
  kind: "tauri" | "memory";

  // Files ------------------------------------------------------------------------------------
  readText(path: string): Promise<string>;
  /** Atomic (temporary file + rename); creates the parent folders. */
  writeText(path: string, text: string): Promise<void>;
  readBytes(path: string): Promise<Uint8Array>;
  /** Atomic; creates the parent folders. */
  writeBytes(path: string, bytes: Uint8Array): Promise<void>;
  /** A folder's entries, sorted by name. */
  list(dir: string): Promise<DirEntry[]>;
  exists(path: string): Promise<boolean>;
  /** Creates a folder and its parents (no error if it exists). */
  mkdir(path: string): Promise<void>;
  /** A file or a folder (recursively). Removing what does not exist is not an error. */
  remove(path: string): Promise<void>;
  /** Moves a file or folder (creates the target's parent folders). */
  rename(from: string, to: string): Promise<void>;
  /** Copies a file or a folder (recursively). */
  copy(from: string, to: string): Promise<void>;

  // Dialogs ----------------------------------------------------------------------------------
  /** A folder, or `null` when cancelled. */
  pickFolder(o?: { title?: string; defaultPath?: string }): Promise<string | null>;
  /** Files to open, or `null` when cancelled. In the memory host the picked files are copied into its file system under `/uploads/`. */
  pickFile(o?: { title?: string; filters?: Filter[]; multiple?: boolean }): Promise<string[] | null>;
  /** Where to save, or `null` when cancelled. */
  pickSave(o?: { title?: string; defaultName?: string; filters?: Filter[] }): Promise<string | null>;
  confirm(message: string, o?: { title?: string; danger?: boolean; okLabel?: string }): Promise<boolean>;

  // Project archives (.animestudio = zip of the project folder) -----------------------------
  /** Zips `projectDir` without `renders/` and `.animestudio/`. The memory host also downloads it. */
  exportArchive(projectDir: string, archivePath: string): Promise<void>;
  /** Unpacks into `intoDir` (created; must be empty) and returns the project folder in it. Refuses unsafe archives. */
  importArchive(archivePath: string, intoDir: string): Promise<string>;

  // App data ---------------------------------------------------------------------------------
  recent(): Promise<RecentProject[]>;
  setRecent(list: RecentProject[]): Promise<void>;
  /** The stored settings merged over {@link DEFAULT_SETTINGS}. */
  settings(): Promise<AppSettings>;
  setSettings(s: AppSettings): Promise<void>;
  /** Shows a file or folder in Finder / Explorer (the memory host lists it in a toast). */
  reveal(path: string): Promise<void>;
  setTitle(title: string): Promise<void>;

  // Window (additions to the architecture's sketch: the native menu and closing) -------------
  /** Native menu choices (command ids, see `src-tauri/src/menu.rs`). Returns the unsubscribe. */
  onMenu(handler: (commandId: string) => void): () => void;
  /** The user tried to close the window while the close guard is on. Returns the unsubscribe. */
  onCloseRequested(handler: () => void): () => void;
  /** On: closing the window asks first (fires {@link onCloseRequested}). */
  setCloseGuard(on: boolean): Promise<void>;
  /** Closes the app (the memory host does nothing). */
  quit(): Promise<void>;

  // Video export -----------------------------------------------------------------------------
  /** Finds ffmpeg (`path`: only that one is tried). */
  ffmpeg(path?: string): Promise<FfmpegInfo>;
  /** Starts a job; returns its id. */
  renderStart(o: RenderJob): Promise<string>;
  /** Frames in order, PNG bytes. */
  renderFrame(job: string, png: Uint8Array): Promise<void>;
  renderFinish(job: string): Promise<{ path: string }>;
  renderCancel(job: string): Promise<void>;
  /** Opens a video finished by {@link renderFinish} in this session with the system's player (the memory host says it cannot). */
  renderOpen(path: string): Promise<void>;
}

/** An `Error` from anything thrown across the boundary (Tauri rejects with plain strings). */
export function hostError(e: unknown): Error {
  if (e instanceof Error) return e;
  return new Error(typeof e === "string" ? e : JSON.stringify(e));
}
