import { FileDown, FilePlus2, FolderOpen, Keyboard, Moon, PackageOpen, Redo2, Save, SaveAll, Search, Settings, Undo2, X } from "lucide-react";
import { host } from "../host";
import { projectStore } from "../project/store";
import { closeProject, closeTab, currentDocument, exportArchive, importArchive, openProjectDialog, openSample, saveAll, saveDocument, settleUnsaved } from "./actions";
import { type Command, registerCommands } from "./commands";
import { setWorkspace, updateSettings, useApp } from "./settings";
import type { WorkspaceDef } from "./workspaces";

const hasProject = () => projectStore().getState().dir !== null;

/** The document undo / redo / save act on: the current workspace's document, else the active tab. */
export function targetDocument(workspaces: WorkspaceDef[]): string | null {
  const ws = workspaces.find((w) => w.id === useApp.getState().workspace);
  return (ws?.documentKind && currentDocument(ws.documentKind)) || currentDocument();
}

/** Undo / redo in a focused text field (the native menu's Edit items arrive here too). */
function textEdit(command: "undo" | "redo"): boolean {
  const el = document.activeElement;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable)) {
    document.execCommand(command);
    return true;
  }
  return false;
}

/**
 * Registers the app's own commands (file, edit, view, go, help) and every workspace's commands.
 * Ids match the native menu (`src-tauri/src/menu.rs`).
 */
export function registerAppCommands(workspaces: WorkspaceDef[]): () => void {
  const doc = () => targetDocument(workspaces);
  const commands: Command[] = [
    // File
    { id: "project.new", title: "New Project…", group: "File", shortcut: "Mod+Shift+N", icon: FilePlus2, run: () => useApp.setState({ newProjectOpen: true }) },
    { id: "project.open", title: "Open Project…", group: "File", shortcut: "Mod+O", icon: FolderOpen, run: openProjectDialog },
    { id: "project.import", title: "Import Project Archive…", group: "File", icon: PackageOpen, keywords: ["unzip", "animestudio"], run: importArchive },
    { id: "project.export", title: "Export Project Archive…", group: "File", icon: FileDown, keywords: ["zip", "backup", "share"], enabled: hasProject, run: exportArchive },
    { id: "project.sample", title: "Open the Sample Project", group: "File", keywords: ["example", "puddle park", "demo"], run: openSample },
    { id: "project.close", title: "Close Project", group: "File", enabled: hasProject, run: async () => void (await closeProject()) },
    { id: "file.save", title: "Save", group: "File", shortcut: "Mod+S", icon: Save, enabled: () => !!doc(), run: () => saveDocument(doc()) },
    { id: "file.saveAll", title: "Save All", group: "File", shortcut: "Mod+Shift+S", icon: SaveAll, enabled: () => projectStore().getState().unsaved().length > 0, run: async () => void (await saveAll()) },
    {
      id: "file.closeTab",
      title: "Close Tab",
      group: "File",
      shortcut: "Mod+W",
      icon: X,
      enabled: () => projectStore().getState().active !== null,
      run: async () => {
        const a = projectStore().getState().active;
        if (a) await closeTab(a);
      },
    },
    // Edit
    {
      id: "edit.undo",
      title: "Undo",
      group: "Edit",
      shortcut: "Mod+Z",
      icon: Undo2,
      run: () => {
        if (textEdit("undo")) return;
        const f = doc();
        if (f) projectStore().getState().undo(f);
      },
    },
    {
      id: "edit.redo",
      title: "Redo",
      group: "Edit",
      shortcut: "Mod+Shift+Z",
      icon: Redo2,
      run: () => {
        if (textEdit("redo")) return;
        const f = doc();
        if (f) projectStore().getState().redo(f);
      },
    },
    { id: "edit.redoAlt", title: "Redo", group: "Edit", shortcut: "Mod+Y", hidden: true, run: () => void (textEdit("redo") || ((f) => f && projectStore().getState().redo(f))(doc())) },
    // View
    { id: "app.palette", title: "Command Palette…", group: "View", shortcut: "Mod+K", icon: Search, hidden: true, run: () => useApp.setState({ paletteOpen: !useApp.getState().paletteOpen, paletteQuery: "" }) },
    { id: "app.paletteAlt", title: "Command Palette…", group: "View", shortcut: "Mod+Shift+P", hidden: true, run: () => useApp.setState({ paletteOpen: true, paletteQuery: "" }) },
    { id: "app.settings", title: "Settings…", group: "View", shortcut: "Mod+,", icon: Settings, keywords: ["preferences", "theme", "autosave", "ffmpeg"], run: () => useApp.setState({ settingsOpen: true }) },
    {
      id: "app.theme.cycle",
      title: "Switch Theme",
      group: "View",
      icon: Moon,
      keywords: ["dark", "light", "appearance"],
      run: () => {
        const t = useApp.getState().settings.theme;
        return updateSettings(host(), { theme: t === "dark" ? "light" : t === "light" ? "auto" : "dark" });
      },
    },
    { id: "app.shortcuts", title: "Keyboard Shortcuts", group: "Help", shortcut: "Mod+/", icon: Keyboard, run: () => useApp.setState({ shortcutsOpen: true }) },
    { id: "app.about", title: "About animeStudio", group: "Help", run: () => useApp.setState({ aboutOpen: true }) },
    {
      id: "app.quit",
      title: "Quit animeStudio",
      group: "File",
      hidden: true,
      run: async () => {
        if (await settleUnsaved(undefined, "quitting")) await host().quit();
      },
    },
    // Go: one per workspace (Mod+1…7).
    ...workspaces.map((w, i) => ({
      id: `workspace.${w.id}`,
      title: `Go to ${w.title}`,
      group: "Go",
      icon: w.icon,
      shortcut: `Mod+${i + 1}`,
      keywords: [w.description ?? ""],
      enabled: () => w.id === "project" || hasProject(),
      run: () => setWorkspace(w.id),
    })),
    ...workspaces.flatMap((w) => w.commands ?? []),
  ];
  return registerCommands(commands);
}
