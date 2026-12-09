import { create } from "zustand";
import { type AppSettings, DEFAULT_SETTINGS, type Host, type RecentProject } from "../host";
import type { WorkspaceId } from "./workspaces";

/**
 * App state that is not the project: settings (stored by the host), the recent projects, the
 * current workspace, and which overlays are open.
 */
export interface AppState {
  settings: AppSettings;
  recent: RecentProject[];
  workspace: WorkspaceId;
  paletteOpen: boolean;
  /** Prefilled palette query ("" or ">" commands only). */
  paletteQuery: string;
  settingsOpen: boolean;
  shortcutsOpen: boolean;
  newProjectOpen: boolean;
  aboutOpen: boolean;
  /** "light" or "dark" after resolving "auto". */
  theme: "light" | "dark";
  /** Saving in progress (status bar). */
  saving: boolean;
  /** Last autosave / save time (status bar). */
  savedAt: number | null;
}

export const useApp = create<AppState>(() => ({
  settings: DEFAULT_SETTINGS,
  recent: [],
  workspace: "project",
  paletteOpen: false,
  paletteQuery: "",
  settingsOpen: false,
  shortcutsOpen: false,
  newProjectOpen: false,
  aboutOpen: false,
  theme: "dark",
  saving: false,
  savedAt: null,
}));

export const setWorkspace = (workspace: WorkspaceId): void => useApp.setState({ workspace });

/** Saves new settings through the host and applies them. */
export async function updateSettings(host: Host, patch: Partial<AppSettings>): Promise<void> {
  const settings = { ...useApp.getState().settings, ...patch };
  useApp.setState({ settings });
  await host.setSettings(settings);
}

/** Resolves the theme setting and writes it on <html> (with the density). */
export function applyTheme(settings: AppSettings): "light" | "dark" {
  const prefersDark = typeof matchMedia === "undefined" || matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = settings.theme === "auto" ? (prefersDark ? "dark" : "light") : settings.theme;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.density = settings.density;
  return theme;
}
