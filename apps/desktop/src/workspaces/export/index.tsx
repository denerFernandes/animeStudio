import { Download, FileDown, Film, ListVideo } from "lucide-react";
import { setWorkspace } from "../../app/settings";
import type { WorkspaceDef } from "../../app/workspaces";
import { host } from "../../host";
import { basename } from "../../host/path";
import { toast } from "../../ui/Toast";
import { ExportWorkspace, currentSource, defaultSource, setExportSource, useExportForm } from "./ExportWorkspace";
import { setRenderContext } from "./queue";
import "./export.css";

/**
 * Export: render a scene or a sequence of the project to MP4 (H.264), WebM (VP9, with alpha), MOV
 * (ProRes 422 HQ / 4444), GIF or PNG frames, with the engine's audio mix; a render queue running
 * one job at a time with progress, a preview frame, cancel and a history ("Reveal in Folder",
 * "Open"). Also the project archive export / import. The pipeline: `plan.ts` (pure planning),
 * `ffmpeg.ts` (ffmpeg's argv, pure), `raster.ts` (SVG → PNG in the webview), `queue.ts` (the async
 * runner outside React).
 */

// The queue runs with the app's host (created at start, after this module loads).
setRenderContext({
  get host() {
    return host();
  },
  source: currentSource,
  onEnd: (j) => {
    const name = basename(j.plan.output);
    if (j.status === "done") {
      const tauri = host().kind === "tauri";
      toast({
        kind: j.warnings.length ? "warning" : "success",
        title: `Rendered ${name}`,
        message: j.warnings.length ? j.warnings[0] : j.plan.format === "png" && !tauri ? "The frames were downloaded as a zip." : j.plan.output,
        action: tauri ? { label: "Reveal", run: () => void host().reveal(j.plan.output) } : undefined,
        duration: 8000,
      });
    } else if (j.status === "failed") toast({ kind: "error", title: `${name} failed`, message: j.error, duration: 0 });
  },
});

/** Opens the export workspace on a document (default: the active scene or sequence). */
function openExport(file?: string | null): void {
  const f = file ?? defaultSource();
  if (f) setExportSource(f);
  setWorkspace("export");
}

export const workspace: WorkspaceDef = {
  id: "export",
  title: "Export",
  icon: Download,
  component: ExportWorkspace,
  description: "Videos, GIFs, PNG frames and archives",
  commands: [
    { id: "export.video", title: "Export Video…", group: "Export", shortcut: "Mod+Shift+E", icon: Film, keywords: ["render", "mp4", "webm", "prores", "gif", "video"], run: () => openExport() },
    {
      id: "export.frames",
      title: "Export PNG Frames…",
      group: "Export",
      icon: FileDown,
      keywords: ["render", "png", "images", "sequence"],
      run: () => {
        openExport();
        useExportForm.setState((s) => ({ settings: { ...s.settings, format: "png" } }));
      },
    },
    { id: "export.queue", title: "Show Render Queue", group: "Export", icon: ListVideo, keywords: ["render", "progress", "jobs"], run: () => setWorkspace("export") },
  ],
};
