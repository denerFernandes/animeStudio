import { setEditorDialogs } from "@anime-studio/editor/dialogs";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { type Host, createHost } from "../host";
import type { createMemoryHost } from "../host/memory";
import { initProjectStore, isDirty, projectStore, useProject } from "../project/store";
import { DialogHost, dialogs } from "../ui/Dialog";
import { Toaster, toast } from "../ui/Toast";
import { saveAll } from "./actions";
import { AboutDialog, NewProjectDialog, SettingsDialog, ShortcutsDialog } from "./AppDialogs";
import { registerAppCommands, targetDocument } from "./app-commands";
import { handleShortcut, runCommand } from "./commands";
import { Palette } from "./Palette";
import { WORKSPACES } from "./registry";
import { applyTheme, useApp } from "./settings";
import { Shell } from "./Shell";
import { Welcome } from "./Welcome";

/** Autosave: every dirty document, `autosaveDelay` after the last edit anywhere. */
function useAutosave() {
  const enabled = useApp((s) => s.settings.autosave);
  const delay = useApp((s) => s.settings.autosaveDelay);
  const lastEdit = useProject((s) => Math.max(0, ...Object.values(s.docs).map((d) => d.editedAt)));
  const anyDirty = useProject((s) => Object.values(s.docs).some(isDirty));
  useEffect(() => {
    if (!enabled || !anyDirty) return;
    const id = setTimeout(() => void saveAll().catch((e) => toast({ kind: "error", title: "Autosave failed", message: (e as Error).message })), delay);
    return () => clearTimeout(id);
  }, [enabled, delay, lastEdit, anyDirty]);
}

/** Keeps the window title, the close guard and the theme in step with the state. */
function useWindowState() {
  const name = useProject((s) => s.manifest?.name ?? null);
  const unsaved = useProject((s) => Object.values(s.docs).some(isDirty));
  const settings = useApp((s) => s.settings);
  useEffect(() => {
    void projectStore().getState().host.setTitle(name ? `${unsaved ? "• " : ""}${name} — animeStudio` : "animeStudio");
  }, [name, unsaved]);
  useEffect(() => {
    void projectStore().getState().host.setCloseGuard(unsaved);
  }, [unsaved]);
  useEffect(() => {
    useApp.setState({ theme: applyTheme(settings) });
    if (settings.theme !== "auto" || typeof matchMedia === "undefined") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => useApp.setState({ theme: applyTheme(useApp.getState().settings) });
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [settings]);
}

/** The app root: the welcome screen or the shell, and the overlays. */
export function App() {
  const open = useProject((s) => s.dir !== null);
  const workspace = useApp((s) => s.workspace);
  const target = useProject(() => targetDocument(WORKSPACES));
  useAutosave();
  useWindowState();
  // Re-render on workspace changes so the undo target follows.
  void workspace;
  return (
    <>
      {open ? <Shell workspaces={WORKSPACES} target={target} /> : <Welcome />}
      <Palette />
      <NewProjectDialog />
      <SettingsDialog />
      <ShortcutsDialog />
      <AboutDialog />
      <DialogHost />
      <Toaster />
    </>
  );
}

/** Wires the memory host's questions to the app's own dialogs. */
function wireMemoryHost(h: Host) {
  if (h.kind !== "memory") return;
  (h as ReturnType<typeof createMemoryHost>).setUI({
    pickFolder: (o) => dialogs.prompt({ title: o.title ?? "Choose a folder", label: "Folder in the browser's file system", value: o.defaultPath ?? "/projects", validate: (v) => (v.startsWith("/") ? null : "Start with /") }),
    pickSave: (o) => dialogs.prompt({ title: o.title ?? "Save as", label: "File name", value: `/downloads/${o.defaultName ?? ""}`, hint: "The file is downloaded by the browser.", okLabel: "Save" }),
    confirm: (message, o) => dialogs.confirm({ title: o?.title ?? "animeStudio", message, danger: o?.danger, okLabel: o?.okLabel }),
    notify: (message) => void toast({ title: "In the browser", message }),
  });
}

/** Starts the app: the host, the stores, the settings, the commands, the native menu, then React. */
export async function boot(root: HTMLElement): Promise<void> {
  const h = await createHost();
  initProjectStore(h);
  wireMemoryHost(h);
  setEditorDialogs({
    alert: (message) => dialogs.alert({ title: "animeStudio", message }),
    confirm: (message) => dialogs.confirm({ title: "Please confirm", message }),
    prompt: (message, value) => dialogs.prompt({ title: message, label: message, value: value ?? "" }),
  });
  const [settings, recent] = await Promise.all([h.settings(), h.recent()]);
  useApp.setState({ settings, recent, theme: applyTheme(settings) });

  registerAppCommands(WORKSPACES);
  window.addEventListener("keydown", handleShortcut, true);
  h.onMenu((id) => void runCommand(id, "menu"));
  h.onCloseRequested(() => void runCommand("app.quit", "menu"));
  createRoot(root).render(<App />);
}
