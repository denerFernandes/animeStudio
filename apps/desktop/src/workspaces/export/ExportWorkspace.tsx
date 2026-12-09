import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clapperboard,
  Download,
  ExternalLink,
  FileDown,
  FolderOpen,
  Loader2,
  PackageOpen,
  Play,
  RefreshCw,
  RotateCcw,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { newItemDialog } from "../../app/actions";
import { runCommand, useCommands } from "../../app/commands";
import { useApp } from "../../app/settings";
import { type Evaluable, type ProjectSource, loadEvaluable } from "../../engine/load";
import { type FfmpegInfo, host } from "../../host";
import { basename, dirname } from "../../host/path";
import { isDirty, projectStore, useProject } from "../../project/store";
import { Button, IconButton } from "../../ui/Button";
import { Checkbox, Field, NumberField, Segmented, Select, TextField } from "../../ui/fields";
import { dialogs } from "../../ui/Dialog";
import { toast, toastError } from "../../ui/Toast";
import { Tooltip } from "../../ui/Tooltip";
import { type ExportFormat, type ExportSettings, DEFAULT_SETTINGS, FORMATS, type Quality, SIZE_PRESETS, type SizePreset, defaultOutput, estimateBytes, formatBytes, formatEta, planRender, withFormat } from "./plan";
import { type QueuedRender, cancelRender, clearFinished, enqueue, planSummary, removeRender, useRenderQueue } from "./queue";

// The form ---------------------------------------------------------------------------------------

interface FormState {
  /** The project file rendered (a scene or a sequence). */
  file: string | null;
  settings: ExportSettings;
  /** The user typed or picked the output: keep it when the source or format changes. */
  outputChosen: boolean;
}

/** The export form, kept for the session (switching workspaces keeps what was chosen). */
export const useExportForm = create<FormState>(() => ({ file: null, settings: { ...DEFAULT_SETTINGS, output: "" }, outputChosen: false }));

/** Points the form at a document (the "Export Video…" command uses the active one). */
export function setExportSource(file: string): void {
  useExportForm.setState((s) => (s.file === file ? s : { file, outputChosen: false, settings: { ...s.settings, from: 0, to: 0, output: "" } }));
}

/** The scene or sequence to export by default: the active tab when it is one, else the last of each kind, else the first in the project. */
export function defaultSource(): string | null {
  const s = projectStore().getState();
  const kinds = (f: string | null | undefined) => !!f && (f.endsWith(".scene.json") || f.endsWith(".sequence.json"));
  if (kinds(s.active)) return s.active;
  return s.lastOfKind.sequence ?? s.lastOfKind.scene ?? s.manifest?.sequences[0]?.file ?? s.manifest?.scenes[0]?.file ?? null;
}

const patchSettings = (p: Partial<ExportSettings>) => useExportForm.setState((s) => ({ settings: { ...s.settings, ...p } }));

const OS: "mac" | "windows" | "linux" = typeof navigator === "undefined" ? "linux" : /Mac/.test(navigator.platform || navigator.userAgent) ? "mac" : /Win/.test(navigator.platform || navigator.userAgent) ? "windows" : "linux";

const INSTALL: Record<typeof OS, { how: string; command?: string }> = {
  mac: { how: "Install it with Homebrew, then check again:", command: "brew install ffmpeg" },
  windows: { how: "Install it with winget (or download a build from ffmpeg.org and set the path to bin\\ffmpeg.exe below):", command: "winget install Gyan.FFmpeg" },
  linux: { how: "Install it from your distribution's packages, then check again:", command: "sudo apt install ffmpeg   # or: sudo dnf install ffmpeg" },
};

/** The project's documents as the renderer reads them. */
export function currentSource(): ProjectSource | null {
  const s = projectStore().getState();
  if (!s.dir) return null;
  const docs = s.docs;
  return { host: s.host, dir: s.dir, open: (f) => docs[f]?.doc, revision: s.revision };
}

function useFfmpeg(): { info: FfmpegInfo | null; check(): void } {
  const path = useApp((s) => s.settings.ffmpegPath);
  const [info, setInfo] = useState<FfmpegInfo | null>(null);
  const check = useCallback(() => {
    setInfo(null);
    void host()
      .ffmpeg(path || undefined)
      .then(setInfo)
      .catch(() => setInfo({ found: false }));
  }, [path]);
  useEffect(check, [check]);
  return { info, check };
}

/** The scene or sequence picked, loaded (for its size, rate, length and audio). */
function useSourceInfo(file: string | null): { ev: Evaluable | null; error: string | null; loading: boolean } {
  const revision = useProject((s) => s.revision);
  const doc = useProject((s) => (file ? s.docs[file]?.doc : undefined));
  const [state, setState] = useState<{ ev: Evaluable | null; error: string | null; loading: boolean }>({ ev: null, error: null, loading: false });
  useEffect(() => {
    if (!file) return setState({ ev: null, error: null, loading: false });
    const src = currentSource();
    if (!src) return;
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    loadEvaluable(src, file).then(
      (ev) => alive && setState({ ev, error: null, loading: false }),
      (e: unknown) => alive && setState({ ev: null, error: e instanceof Error ? e.message : String(e), loading: false }),
    );
    return () => {
      alive = false;
    };
  }, [file, revision, doc]);
  return state;
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="export-section">
      <header>
        <h2>{title}</h2>
        {aside}
      </header>
      <div className="export-section-body">{children}</div>
    </section>
  );
}

const FPS_CHOICES = [12, 15, 24, 25, 30, 50, 60];

function FfmpegBanner({ info, check }: { info: FfmpegInfo | null; check(): void }) {
  if (host().kind === "memory") {
    return (
      <div className="export-banner" role="note">
        <AlertTriangle size={15} strokeWidth={1.75} aria-hidden />
        <div>
          <strong>Browser preview: no video encoder here.</strong> Everything up to encoding works — pick, plan and render frames — and PNG frames download as a zip. The desktop app encodes MP4, WebM, ProRes and GIF with ffmpeg.
        </div>
      </div>
    );
  }
  if (!info) {
    return (
      <div className="export-banner is-quiet">
        <Loader2 size={14} strokeWidth={1.75} className="spin" aria-hidden /> Looking for ffmpeg…
      </div>
    );
  }
  if (info.found) {
    return (
      <div className="export-banner is-quiet">
        <CheckCircle2 size={14} strokeWidth={1.75} aria-hidden className="export-ok" />
        <span>
          ffmpeg {info.version} <span className="faint mono">{info.path}</span>
        </span>
        <Button size="sm" variant="ghost" icon={Settings2} onClick={() => void runCommand("app.settings")}>
          Change
        </Button>
      </div>
    );
  }
  const i = INSTALL[OS];
  return (
    <div className="export-banner is-warning" role="alert">
      <AlertTriangle size={15} strokeWidth={1.75} aria-hidden />
      <div className="export-banner-text">
        <strong>ffmpeg was not found.</strong> Videos and GIFs are encoded by ffmpeg, a free tool; PNG frames export without it. {i.how}
        {i.command ? <code className="export-command">{i.command}</code> : null}
        <div className="row">
          <Button size="sm" icon={RefreshCw} onClick={check}>
            Check Again
          </Button>
          <Button size="sm" variant="ghost" icon={Settings2} onClick={() => void runCommand("app.settings")}>
            Set ffmpeg's Path…
          </Button>
        </div>
      </div>
    </div>
  );
}

function SourcePicker({ file }: { file: string | null }) {
  const m = useProject((s) => s.manifest)!;
  const options = [
    ...m.sequences.map((x) => ({ value: x.file, label: `Sequence · ${x.name}` })),
    ...m.scenes.map((x) => ({ value: x.file, label: `Scene · ${x.name}` })),
  ];
  if (file && !options.some((o) => o.value === file)) options.unshift({ value: file, label: basename(file) });
  return <Select value={file ?? ""} options={file ? options : [{ value: "", label: "Choose…" }, ...options]} onChange={(v) => v && setExportSource(v)} aria-label="Scene or sequence to render" />;
}

const nameOf = (file: string): string => {
  const m = projectStore().getState().manifest;
  return [...(m?.sequences ?? []), ...(m?.scenes ?? [])].find((x) => x.file === file)?.name ?? basename(file).replace(/\.(scene|sequence)\.json$/, "");
};

/** Starts a render of what the form says (asking before replacing a file). */
async function startRender(o: { file: string; settings: ExportSettings; ev: Evaluable; ffmpegFound: boolean }): Promise<void> {
  const { plan, errors } = planRender(o.settings, o.ev);
  if (!plan) return void toast({ kind: "error", title: "Cannot render", message: errors.join(" ") });
  if (plan.ffmpeg && host().kind === "memory") return void toast({ kind: "warning", title: "Videos are encoded by the desktop app", message: "Choose PNG frames to render in the browser." });
  if (plan.ffmpeg && !o.ffmpegFound) return void toast({ kind: "error", title: "ffmpeg was not found", message: "Install it or set its path in Settings, or render PNG frames." });
  const busy = useRenderQueue.getState().jobs.some((j) => j.plan.output === plan.output && (j.status === "queued" || j.status === "rendering" || j.status === "preparing" || j.status === "encoding"));
  if (busy) return void toast({ kind: "warning", title: "Already in the queue", message: `${basename(plan.output)} is being rendered. Choose another file name.` });
  if (await host().exists(plan.output)) {
    const ok = await dialogs.confirm({ title: `Replace ${basename(plan.output)}?`, message: `${plan.output} already exists. Rendering replaces it${plan.format === "png" ? " (the whole folder)" : ""}.`, okLabel: "Replace", danger: true });
    if (!ok) return;
  }
  enqueue({ title: nameOf(o.file), file: o.file, settings: o.settings, plan, ffmpegPath: useApp.getState().settings.ffmpegPath });
}

function ExportForm({ ffmpeg }: { ffmpeg: FfmpegInfo | null }) {
  const dir = useProject((s) => s.dir)!;
  const { file, settings: s, outputChosen } = useExportForm();
  const { ev, error, loading } = useSourceInfo(file);
  const info = FORMATS[s.format];
  const dirty = useProject((st) => (file && st.docs[file] ? isDirty(st.docs[file]) : false));

  // The default output follows the source and the format until the user picks one.
  useEffect(() => {
    if (!file || outputChosen) return;
    const out = defaultOutput(dir, nameOf(file), s.format);
    if (out !== s.output) patchSettings({ output: out });
  }, [file, dir, s.format, outputChosen, s.output]);

  const result = useMemo(() => (ev ? planRender(s, ev) : null), [s, ev]);
  const plan = result?.plan ?? null;
  const bytes = plan ? estimateBytes(plan) : null;
  const memory = host().kind === "memory";
  const needsFfmpeg = info.ffmpeg;
  const blocked = !ev || !plan || (needsFfmpeg && (memory || !ffmpeg?.found));
  const queueBusy = useRenderQueue((q) => q.jobs.some((j) => j.status !== "done" && j.status !== "failed" && j.status !== "cancelled"));

  const render = () => {
    if (!file || !ev) return;
    void startRender({ file, settings: s, ev, ffmpegFound: !!ffmpeg?.found }).catch((e) => toastError("Could not start the render", e));
  };
  useCommands(() => [{ id: "export.render", title: "Render", group: "Export", shortcut: "Mod+Enter", icon: Play, enabled: () => !blocked, run: render }], [blocked, file, ev, s, ffmpeg]);

  const chooseOutput = async () => {
    if (s.format === "png") {
      const folder = await host().pickFolder({ title: "Choose the folder for the frames", defaultPath: dirname(s.output) });
      if (folder) useExportForm.setState((st) => ({ outputChosen: true, settings: { ...st.settings, output: folder } }));
      return;
    }
    const picked = await host().pickSave({ title: "Save the video as", defaultName: basename(s.output) || `render.${info.ext}`, filters: [{ name: info.label, extensions: [info.ext] }] });
    if (!picked) return;
    const out = picked.toLowerCase().endsWith(`.${info.ext}`) ? picked : `${picked}.${info.ext}`;
    useExportForm.setState((st) => ({ outputChosen: true, settings: { ...st.settings, output: out } }));
  };

  const setFormat = (format: ExportFormat) => useExportForm.setState((st) => ({ settings: { ...st.settings, format, output: st.outputChosen ? withFormat(st.settings.output, format) : st.settings.output } }));

  return (
    <div className="export-form">
      <Section title="Source" aside={loading ? <Loader2 size={13} strokeWidth={1.75} className="spin faint" aria-label="Loading" /> : null}>
        <SourcePicker file={file} />
        {error ? (
          <p className="export-error">
            <AlertCircle size={13} strokeWidth={1.75} aria-hidden /> {error}
          </p>
        ) : ev ? (
          <p className="export-meta tabular">
            {ev.width} × {ev.height} · {ev.fps} fps · {ev.duration.toFixed(2)} s · {ev.audio.length ? `${ev.audio.length} sound${ev.audio.length === 1 ? "" : "s"}` : "no audio"}
            {dirty ? <span className="export-unsaved"> · unsaved changes are included</span> : null}
          </p>
        ) : null}
        {ev?.warnings.map((w) => (
          <p key={w} className="export-note">
            <AlertTriangle size={13} strokeWidth={1.75} aria-hidden /> {w}
          </p>
        ))}
      </Section>

      <Section title="Format">
        <Segmented
          value={s.format}
          onChange={setFormat}
          aria-label="Format"
          options={(["mp4", "webm", "mov", "gif", "png"] as ExportFormat[]).map((f) => ({ value: f, label: f === "png" ? "PNG" : f.toUpperCase(), title: FORMATS[f].label }))}
        />
        <p className="export-hint">
          <strong>{info.label}.</strong> {info.hint}
        </p>
        {s.format === "mov" ? (
          <Field label="ProRes" inline>
            <Segmented
              value={s.prores}
              onChange={(prores) => patchSettings({ prores })}
              aria-label="ProRes profile"
              size="sm"
              options={[
                { value: "422hq", label: "422 HQ" },
                { value: "4444", label: "4444" },
              ]}
            />
          </Field>
        ) : null}
      </Section>

      <Section title="Size and timing">
        <Field label="Size" inline>
          <Select<SizePreset> value={s.size} onChange={(size) => patchSettings({ size, ...(size === "custom" && plan ? { width: plan.width, height: plan.height } : {}) })} options={SIZE_PRESETS.map((p) => ({ value: p.id, label: p.id === "document" && ev ? `Document · ${ev.width} × ${ev.height}` : p.label }))} aria-label="Size" />
        </Field>
        {s.size === "custom" ? (
          <Field label="" inline>
            <div className="row">
              <NumberField prefix="W" value={s.width} min={2} max={8192} step={info.even ? 2 : 1} onChange={(width) => patchSettings({ width })} aria-label="Width" />
              <NumberField prefix="H" value={s.keepAspect && plan ? plan.height : s.height} min={2} max={8192} step={info.even ? 2 : 1} disabled={s.keepAspect} onChange={(height) => patchSettings({ height })} aria-label="Height" />
              <Checkbox checked={s.keepAspect} onChange={(keepAspect) => patchSettings({ keepAspect })} label="Keep aspect" />
            </div>
          </Field>
        ) : null}
        <Field label="Frame rate" inline>
          <Select
            value={String(s.fps)}
            onChange={(v) => patchSettings({ fps: Number(v) })}
            options={[{ value: "0", label: ev ? `Document · ${ev.fps} fps` : "Document" }, ...[...new Set([...FPS_CHOICES, ...(s.fps ? [s.fps] : [])])].sort((a, b) => a - b).map((f) => ({ value: String(f), label: `${f} fps` }))]}
            aria-label="Frame rate"
          />
        </Field>
        <Field label="Range" inline hint={ev ? `0 to ${ev.duration.toFixed(2)} s. An end of 0 renders to the end.` : undefined}>
          <div className="row">
            <NumberField prefix="From" unit="s" value={s.from} min={0} max={ev?.duration ?? 1e6} step={0.1} precision={3} onChange={(from) => patchSettings({ from })} aria-label="From (seconds)" />
            <NumberField prefix="To" unit="s" value={s.to} min={0} max={ev?.duration ?? 1e6} step={0.1} precision={3} onChange={(to) => patchSettings({ to })} aria-label="To (seconds)" />
            <IconButton icon={RotateCcw} size="sm" label="Whole document" onClick={() => patchSettings({ from: 0, to: 0 })} disabled={!s.from && !s.to} />
          </div>
        </Field>
      </Section>

      <Section title="Quality">
        {s.format === "mov" ? (
          <p className="export-hint">ProRes has a fixed quality per profile: 422 HQ for finishing, 4444 for alpha and the most detail.</p>
        ) : s.format === "png" ? (
          <p className="export-hint">PNG frames are lossless.</p>
        ) : (
          <>
            <Segmented<Quality>
              value={s.quality}
              onChange={(quality) => patchSettings({ quality, crf: null })}
              aria-label="Quality"
              options={[
                { value: "low", label: "Low" },
                { value: "medium", label: "Medium" },
                { value: "high", label: "High" },
                ...(s.format === "gif" ? [] : [{ value: "lossless" as const, label: "Lossless" }]),
              ]}
            />
            {s.format === "gif" ? (
              <p className="export-hint">{plan?.colors ?? 256} colours in the palette.</p>
            ) : (
              <div className="row export-crf">
                <Checkbox checked={s.crf !== null} onChange={(on) => patchSettings({ crf: on ? (plan?.crf ?? 18) : null })} label="Custom CRF" hint="Lower is better and larger; 0 is lossless." />
                {s.crf !== null ? <NumberField value={s.crf} min={0} max={s.format === "webm" ? 63 : 51} step={1} onChange={(crf) => patchSettings({ crf })} aria-label="CRF" /> : null}
              </div>
            )}
          </>
        )}
      </Section>

      <Section title="Options">
        <Checkbox checked={s.transparent && info.alpha} disabled={!info.alpha} onChange={(transparent) => patchSettings({ transparent })} label="Transparent background" hint={info.alpha ? "Leaves out the background colour (layers and props are still drawn)." : `${info.label} has no alpha channel.`} />
        <Checkbox
          checked={s.audio && info.audio}
          disabled={!info.audio}
          onChange={(audio) => patchSettings({ audio })}
          label="Audio"
          hint={!info.audio ? `${info.label} has no sound.` : ev && !ev.audio.length ? "This document has no sounds." : s.format === "png" ? "The mix is written as audio.wav next to the frames." : "The engine's mix: voices, sounds and music with their fades and ducking."}
        />
      </Section>

      <Section title="Output">
        <div className="row">
          <TextField value={s.output} onCommit={(output) => useExportForm.setState((st) => ({ outputChosen: true, settings: { ...st.settings, output: output.trim() } }))} spellCheck={false} aria-label="Output file" className="mono" />
          <Button icon={FolderOpen} onClick={() => void chooseOutput().catch((e) => toastError("Could not choose the file", e))}>
            Choose…
          </Button>
        </div>
        {outputChosen ? (
          <button type="button" className="export-link" onClick={() => useExportForm.setState({ outputChosen: false })}>
            Use the default in renders/
          </button>
        ) : null}
      </Section>

      <div className="export-summary">
        <div className="export-summary-text">
          {plan ? (
            <>
              <strong className="tabular">{planSummary(plan)}</strong>
              <span className="faint tabular">
                {plan.duration.toFixed(2)} s{bytes ? ` · about ${formatBytes(bytes)}` : ""}
                {plan.audio && ev?.audio.length ? " · with audio" : ""}
                {plan.transparent ? " · transparent" : ""}
              </span>
            </>
          ) : (
            <span className="faint">{file ? (loading ? "Loading…" : "Fix the settings to render.") : "Choose a scene or a sequence."}</span>
          )}
          {result?.errors.map((e) => (
            <span key={e} className="export-error">
              <AlertCircle size={13} strokeWidth={1.75} aria-hidden /> {e}
            </span>
          ))}
          {result?.notes.map((n) => (
            <span key={n} className="export-note">
              <AlertTriangle size={13} strokeWidth={1.75} aria-hidden /> {n}
            </span>
          ))}
          {needsFfmpeg && memory ? <span className="export-note">Encoding needs the desktop app: choose PNG frames to render here.</span> : null}
        </div>
        <div className="row">
          {needsFfmpeg && memory ? (
            <Button icon={FileDown} onClick={() => setFormat("png")}>
              Render PNG Frames Instead
            </Button>
          ) : null}
          <Button variant="primary" icon={Play} shortcut="Mod+Enter" disabled={blocked} onClick={render} tip={queueBusy ? "Added to the queue: it starts when the renders before it finish" : "Render now"}>
            {queueBusy ? "Add to Queue" : "Render"}
          </Button>
        </div>
      </div>
    </div>
  );
}

// The queue ---------------------------------------------------------------------------------------

const STATUS: Record<QueuedRender["status"], string> = { queued: "Waiting", preparing: "Preparing…", rendering: "Rendering", encoding: "Finishing the file…", done: "Done", failed: "Failed", cancelled: "Cancelled" };
const active = (j: QueuedRender) => j.status === "preparing" || j.status === "rendering" || j.status === "encoding";

function elapsed(j: QueuedRender): string {
  if (!j.startedAt || !j.finishedAt) return "";
  return formatEta((j.finishedAt - j.startedAt) / 1000);
}

function retry(j: QueuedRender): void {
  enqueue({ title: j.title, file: j.file, settings: j.settings, plan: j.plan, ffmpegPath: useApp.getState().settings.ffmpegPath });
}

function JobCard({ j }: { j: QueuedRender }) {
  const pct = j.total ? Math.round((j.done / j.total) * 100) : 0;
  const tauri = host().kind === "tauri";
  const video = j.plan.format !== "png";
  return (
    <li className={`export-job is-${j.status}`}>
      {active(j) ? (
        <div className="export-job-preview" style={{ aspectRatio: `${j.plan.width} / ${j.plan.height}` }}>
          {j.preview ? <img src={j.preview} alt={`Frame ${j.done} of ${j.title}`} /> : <Loader2 size={18} strokeWidth={1.75} className="spin faint" aria-hidden />}
        </div>
      ) : null}
      <div className="export-job-head">
        <span className="export-job-icon" aria-hidden>
          {j.status === "done" ? <CheckCircle2 size={15} strokeWidth={1.75} /> : j.status === "failed" ? <AlertCircle size={15} strokeWidth={1.75} /> : active(j) ? <Loader2 size={15} strokeWidth={1.75} className="spin" /> : j.status === "cancelled" ? <X size={15} strokeWidth={1.75} /> : <Clapperboard size={15} strokeWidth={1.75} />}
        </span>
        <div className="export-job-title">
          <strong>{j.title}</strong>
          <span className="faint mono" title={j.plan.output}>
            {basename(j.plan.output)}
          </span>
        </div>
        <span className="export-job-status">{STATUS[j.status]}</span>
      </div>
      <p className="export-job-meta faint tabular">{planSummary(j.plan)}</p>
      {active(j) || j.status === "queued" ? (
        <>
          <div className="export-progress" role="progressbar" aria-valuemin={0} aria-valuemax={j.total} aria-valuenow={j.done} aria-label={`${j.title} progress`}>
            <div style={{ width: `${j.status === "encoding" ? 100 : pct}%` }} className={j.status === "encoding" ? "is-indeterminate" : ""} />
          </div>
          <div className="export-job-stats tabular">
            <span>
              Frame {j.done} of {j.total}
            </span>
            {j.status === "rendering" ? (
              <span>
                {j.fps ? `${j.fps.toFixed(1)} fps` : "—"} · {formatEta(j.eta)} left
              </span>
            ) : null}
            <Button size="sm" variant="ghost" icon={X} onClick={() => cancelRender(j.id)}>
              {j.status === "queued" ? "Remove" : "Cancel"}
            </Button>
          </div>
        </>
      ) : (
        <>
          {j.error ? <pre className="export-job-error">{j.error}</pre> : null}
          {j.warnings.map((w) => (
            <p key={w} className="export-note">
              <AlertTriangle size={13} strokeWidth={1.75} aria-hidden /> {w}
            </p>
          ))}
          <div className="export-job-actions">
            <span className="faint tabular">{j.status === "done" ? `${elapsed(j)}${j.audio ? " · with audio" : ""}` : ""}</span>
            {j.status === "done" && tauri ? (
              <Button size="sm" variant="ghost" icon={FolderOpen} onClick={() => void host().reveal(j.plan.output).catch((e) => toastError("Could not reveal it", e))}>
                Reveal in Folder
              </Button>
            ) : null}
            {j.status === "done" && tauri && video ? (
              <Button size="sm" variant="ghost" icon={ExternalLink} onClick={() => void host().renderOpen(j.plan.output).catch((e) => toastError("Could not open it", e))}>
                Open
              </Button>
            ) : null}
            {j.status !== "done" ? (
              <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => retry(j)}>
                Retry
              </Button>
            ) : null}
            <IconButton size="sm" icon={Trash2} label="Remove from the history" onClick={() => removeRender(j.id)} />
          </div>
        </>
      )}
    </li>
  );
}

function Queue() {
  const jobs = useRenderQueue((s) => s.jobs);
  const current = jobs.filter((j) => active(j) || j.status === "queued");
  const history = jobs.filter((j) => !active(j) && j.status !== "queued").reverse();
  return (
    <section className="export-queue" aria-labelledby="export-queue-title">
      <header className="export-queue-header">
        <h2 id="export-queue-title">Render queue</h2>
        {history.length ? (
          <Button size="sm" variant="ghost" onClick={clearFinished}>
            Clear History
          </Button>
        ) : null}
      </header>
      {jobs.length ? (
        <>
          {current.length ? (
            <ul className="export-jobs">
              {current.map((j) => (
                <JobCard key={j.id} j={j} />
              ))}
            </ul>
          ) : (
            <p className="faint export-queue-idle">Nothing rendering.</p>
          )}
          {history.length ? (
            <>
              <h3 className="export-subhead">Finished</h3>
              <ul className="export-jobs">
                {history.map((j) => (
                  <JobCard key={j.id} j={j} />
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : (
        <div className="export-queue-empty">
          <Clapperboard size={22} strokeWidth={1.5} aria-hidden />
          <p>Renders appear here with their progress. Add several: they run one after another while you keep working.</p>
        </div>
      )}
      <section className="export-archive" aria-labelledby="export-archive-title">
        <h3 id="export-archive-title" className="export-subhead">
          Project archive
        </h3>
        <p className="faint">The whole project folder as one .animestudio file (without renders and caches), to back up, move or share it.</p>
        <div className="row">
          <Tooltip label="Export the project as an archive">
            <Button size="sm" icon={Download} onClick={() => void runCommand("project.export")}>
              Export Archive…
            </Button>
          </Tooltip>
          <Button size="sm" variant="ghost" icon={PackageOpen} onClick={() => void runCommand("project.import")}>
            Import Archive…
          </Button>
        </div>
      </section>
    </section>
  );
}

/** Export: the render form and the render queue. */
export function ExportWorkspace() {
  const manifest = useProject((s) => s.manifest);
  const file = useExportForm((s) => s.file);
  const { info, check } = useFfmpeg();
  useEffect(() => {
    if (!file) {
      const d = defaultSource();
      if (d) setExportSource(d);
    }
  }, [file]);
  if (!manifest) return null;
  const nothing = !manifest.scenes.length && !manifest.sequences.length;
  return (
    <div className="page export">
      <header className="page-header export-header">
        <div>
          <h1>Export</h1>
          <p className="muted">Render a scene or a sequence to a video, a GIF or PNG frames.</p>
        </div>
      </header>
      <div className="export-grid">
        <div className="export-main">
          <FfmpegBanner info={info} check={check} />
          {nothing ? (
            <div className="export-empty">
              <Clapperboard size={22} strokeWidth={1.5} aria-hidden />
              <p>Nothing to render yet: add a scene (or a sequence of scenes) first.</p>
              <Button variant="primary" onClick={() => void newItemDialog("scenes").catch((e) => toastError("Could not create the scene", e))}>
                New Scene…
              </Button>
            </div>
          ) : (
            <ExportForm ffmpeg={info} />
          )}
        </div>
        <Queue />
      </div>
    </div>
  );
}
