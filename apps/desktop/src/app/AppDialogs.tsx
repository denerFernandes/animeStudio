import { useEffect, useMemo, useState } from "react";
import { type FfmpegInfo, host } from "../host";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Checkbox, Field, NumberField, Segmented, Select, TextField } from "../ui/fields";
import { Kbd } from "../ui/Kbd";
import { toastError } from "../ui/Toast";
import { createProjectAt } from "./actions";
import { useCommandList } from "./commands";
import { AppMark } from "./Shell";
import { updateSettings, useApp } from "./settings";

const PRESETS = [
  { value: "1920x1080", label: "1920×1080", title: "Full HD, landscape" },
  { value: "1080x1920", label: "1080×1920", title: "Vertical (shorts)" },
  { value: "1280x720", label: "1280×720", title: "HD, landscape" },
  { value: "custom", label: "Custom", title: "Any size" },
] as const;

/** New project: name, location, size and frame rate. */
export function NewProjectDialog() {
  const open = useApp((s) => s.newProjectOpen);
  const [name, setName] = useState("My Show");
  const [location, setLocation] = useState("");
  const [preset, setPreset] = useState<(typeof PRESETS)[number]["value"]>("1920x1080");
  const [size, setSize] = useState({ w: 1920, h: 1080 });
  const [fps, setFps] = useState("30");
  const [busy, setBusy] = useState(false);
  const memory = host().kind === "memory";
  useEffect(() => {
    if (open) {
      setName("My Show");
      setBusy(false);
      if (memory) setLocation("/projects");
    }
  }, [open, memory]);
  const close = () => useApp.setState({ newProjectOpen: false });
  const nameError = name.trim() ? null : "A name is required";
  const create = async () => {
    if (nameError || !location) return;
    setBusy(true);
    try {
      const [w, h] = preset === "custom" ? [size.w, size.h] : preset.split("x").map(Number);
      await createProjectAt(location, { name: name.trim(), width: w, height: h, fps: Number(fps) });
      close();
    } catch (e) {
      toastError("Could not create the project", e);
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      title="New project"
      onClose={close}
      width={480}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={!!nameError || !location || busy} onClick={() => void create()}>
            {busy ? "Creating…" : "Create Project"}
          </Button>
        </>
      }
    >
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <Field label="Name" error={nameError}>
          <TextField value={name} onChange={setName} autoFocus spellCheck={false} />
        </Field>
        <Field label="Location" hint={location ? `The project folder will be ${location.replace(/\/$/, "")}/${name.trim() || "…"}` : "The folder the project's folder goes in"}>
          <div className="row">
            <TextField value={location} onChange={setLocation} placeholder={memory ? "/projects" : "Choose a folder…"} readOnly={!memory} spellCheck={false} />
            {!memory ? (
              <Button
                onClick={async () => {
                  const d = await host().pickFolder({ title: "Where to create the project" });
                  if (d) setLocation(d);
                }}
              >
                Choose…
              </Button>
            ) : null}
          </div>
        </Field>
        <Field label="Size">
          <Segmented value={preset} onChange={(v) => setPreset(v as typeof preset)} options={PRESETS.map((p) => ({ value: p.value, label: p.label, title: p.title }))} aria-label="Size" />
        </Field>
        {preset === "custom" ? (
          <div className="row">
            <NumberField prefix="W" value={size.w} min={16} max={7680} step={2} unit="px" onChange={(w) => setSize((s) => ({ ...s, w }))} aria-label="Width" />
            <NumberField prefix="H" value={size.h} min={16} max={7680} step={2} unit="px" onChange={(h) => setSize((s) => ({ ...s, h }))} aria-label="Height" />
          </div>
        ) : null}
        <Field label="Frame rate">
          <Select
            value={fps}
            onChange={setFps}
            options={[
              { value: "24", label: "24 fps (film)" },
              { value: "25", label: "25 fps (PAL)" },
              { value: "30", label: "30 fps" },
              { value: "60", label: "60 fps (smooth)" },
            ]}
            aria-label="Frame rate"
          />
        </Field>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/** Settings: appearance, saving, video export, recent projects. */
export function SettingsDialog() {
  const open = useApp((s) => s.settingsOpen);
  const settings = useApp((s) => s.settings);
  const [ffmpeg, setFfmpeg] = useState<FfmpegInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const set = (patch: Partial<typeof settings>) => void updateSettings(host(), patch).catch((e) => toastError("Could not save the settings", e));
  const detect = async (path = settings.ffmpegPath) => {
    setChecking(true);
    try {
      setFfmpeg(await host().ffmpeg(path || undefined));
    } finally {
      setChecking(false);
    }
  };
  useEffect(() => {
    if (open) void detect();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => useApp.setState({ settingsOpen: false });
  return (
    <Dialog open={open} title="Settings" onClose={close} width={520} footer={<Button variant="primary" onClick={close}>Done</Button>}>
      <div className="settings">
        <section>
          <h3>Appearance</h3>
          <Field label="Theme" inline>
            <Segmented
              value={settings.theme}
              onChange={(theme) => set({ theme })}
              options={[
                { value: "dark", label: "Dark" },
                { value: "light", label: "Light" },
                { value: "auto", label: "System" },
              ]}
              aria-label="Theme"
            />
          </Field>
          <Field label="Density" inline>
            <Segmented
              value={settings.density}
              onChange={(density) => set({ density })}
              options={[
                { value: "comfortable", label: "Comfortable" },
                { value: "compact", label: "Compact" },
              ]}
              aria-label="Density"
            />
          </Field>
        </section>
        <section>
          <h3>Saving</h3>
          <Checkbox checked={settings.autosave} onChange={(autosave) => set({ autosave })} label="Save edited documents automatically" hint="Each document is saved a moment after you stop editing it." />
          <Field label="Delay" inline>
            <NumberField value={settings.autosaveDelay / 1000} min={0.5} max={60} step={0.5} precision={1} unit="s" disabled={!settings.autosave} onChange={(v) => set({ autosaveDelay: Math.round(v * 1000) })} aria-label="Autosave delay in seconds" />
          </Field>
        </section>
        <section>
          <h3>Video export</h3>
          <Field
            label="ffmpeg"
            hint={
              checking
                ? "Looking for ffmpeg…"
                : ffmpeg?.found
                  ? `Found ffmpeg ${ffmpeg.version ?? ""} at ${ffmpeg.path}`
                  : host().kind === "memory"
                    ? "Not available in the browser: the desktop app encodes videos."
                    : "Not found. Install it (ffmpeg.org/download) or give its path; PNG frames can still be exported."
            }
          >
            <div className="row">
              <TextField value={settings.ffmpegPath} onCommit={(ffmpegPath) => (set({ ffmpegPath }), void detect(ffmpegPath))} placeholder="Found automatically" spellCheck={false} disabled={host().kind === "memory"} />
              <Button onClick={() => void detect()} disabled={checking || host().kind === "memory"}>
                Detect
              </Button>
            </div>
          </Field>
        </section>
        <section>
          <h3>Recent projects</h3>
          <Field label="Keep" inline>
            <NumberField value={settings.recentLimit} min={1} max={50} step={1} unit="projects" onChange={(recentLimit) => set({ recentLimit })} aria-label="Recent projects kept" />
          </Field>
          <div>
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                await host().setRecent([]);
                useApp.setState({ recent: [] });
              }}
            >
              Clear the list
            </Button>
          </div>
        </section>
      </div>
    </Dialog>
  );
}

/** Every command with a shortcut, by group. */
export function ShortcutsDialog() {
  const open = useApp((s) => s.shortcutsOpen);
  const commands = useCommandList();
  const groups = useMemo(() => {
    const m = new Map<string, { title: string; shortcut: string }[]>();
    for (const c of commands) {
      if (!c.shortcut || c.hidden) continue;
      const g = c.group ?? "Other";
      m.set(g, [...(m.get(g) ?? []), { title: c.title, shortcut: c.shortcut }]);
    }
    m.set("Anywhere", [
      { title: "Command palette", shortcut: "Mod+K" },
      { title: "Close a dialog or menu", shortcut: "Escape" },
    ]);
    m.set("Stage", [
      { title: "Fit", shortcut: "F" },
      { title: "Zoom to 100%", shortcut: "0" },
      { title: "Zoom in / out", shortcut: "+" },
      { title: "Pan", shortcut: "Space" },
    ]);
    return [...m];
  }, [commands]);
  const close = () => useApp.setState({ shortcutsOpen: false });
  return (
    <Dialog open={open} title="Keyboard shortcuts" onClose={close} width={640}>
      <div className="shortcuts">
        {groups.map(([g, list]) => (
          <section key={g}>
            <h3>{g}</h3>
            <dl>
              {list.map((s) => (
                <div key={s.title}>
                  <dt>{s.title}</dt>
                  <dd>
                    <Kbd shortcut={s.shortcut} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="faint">The character editor has its own keys too (1 / 2 rig / animate, Space play, K key, F fit): see docs/EDITOR.md.</p>
      </div>
    </Dialog>
  );
}

export function AboutDialog() {
  const open = useApp((s) => s.aboutOpen);
  const close = () => useApp.setState({ aboutOpen: false });
  return (
    <Dialog open={open} title="About" onClose={close} width={380} footer={<Button onClick={close}>Close</Button>}>
      <div className="about">
        <AppMark size={48} />
        <div>
          <h3>animeStudio Desktop</h3>
          <p className="muted tabular">Version 0.5.3 · {host().kind === "tauri" ? "desktop app" : "browser preview"}</p>
          <p className="muted">A visual editor for animeStudio productions. MIT licensed. No network access, no telemetry.</p>
        </div>
      </div>
    </Dialog>
  );
}
