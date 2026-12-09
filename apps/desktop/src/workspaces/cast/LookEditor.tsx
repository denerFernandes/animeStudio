import type { ToonDoc } from "@anime-studio/core";
import { AlertTriangle, Bird, Box, Cat, Dices, FilePlus2, FileUp, Ghost, PersonStanding, RotateCcw, Sparkles, User } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { newItemDialog } from "../../app/actions";
import { uniqueId } from "../../project/project";
import type { Builder } from "../../project/schema";
import { isDirty, useProject } from "../../project/store";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Field, Segmented, Select, TextField } from "../../ui/fields";
import { toastError } from "../../ui/Toast";
import { createFromLook, importDialog, regenerateRig } from "./actions";
import { Superseded, buildWithStill, stillInWorker, svgUrl } from "./engine";
import { LookForm } from "./LookForm";
import { BUILDER_DESCS, BUILDER_ORDER, labelOf, normalizeLook, randomLook } from "./looks";
import { summarizeRig } from "./render";
import { type LookEditor as LookEditorState, showDetail, useCastUi } from "./state";

export const BUILDER_ICON: Record<Builder, LucideIcon> = { cartoon: PersonStanding, human: User, animal: Cat, bird: Bird, blob: Ghost, livingProp: Box };

/** "New character": pick a kit builder (or a blank rig, or an import). */
export function BuilderPicker() {
  const open = useCastUi((s) => s.pickerOpen);
  const close = () => useCastUi.setState({ pickerOpen: false });
  const start = (b: Builder) => {
    const d = BUILDER_DESCS[b];
    useCastUi.setState({ pickerOpen: false, lookEditor: { builder: b, name: "", look: { ...d.defaultLook }, options: { ...d.defaultOptions } } });
  };
  return (
    <Dialog open={open} onClose={close} title="New character" width={640}>
      <p className="cast-picker-lead muted">Start from a kit builder: you describe the look in a form and the rig is generated, with every clip, emotion and view of the kit. The look stays editable.</p>
      <div className="cast-picker">
        {BUILDER_ORDER.map((b) => {
          const d = BUILDER_DESCS[b];
          const Icon = BUILDER_ICON[b];
          return (
            <button key={b} type="button" className="cast-picker-item" onClick={() => start(b)}>
              <span className="cast-picker-icon">
                <Icon size={18} strokeWidth={1.6} aria-hidden />
              </span>
              <span className="cast-picker-text">
                <span className="cast-picker-title">
                  {d.label} <span className="mono faint">{d.fn}</span>
                </span>
                <span className="cast-picker-blurb">{d.blurb}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="cast-picker-other">
        <Button
          size="sm"
          variant="ghost"
          icon={FilePlus2}
          onClick={() => {
            close();
            void newItemDialog("cast").catch((e) => toastError("Could not create it", e));
          }}
          tip="A body and a head on three bones, to rig by hand"
        >
          Blank Rig…
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={FileUp}
          onClick={() => {
            close();
            void importDialog().catch((e) => toastError("Could not import", e));
          }}
        >
          Import a File…
        </Button>
      </div>
    </Dialog>
  );
}

const PREVIEW = { width: 360, height: 440 };
const KEY_VIEWS = ["front", "half", "profile", "side", "back"];

/** The live preview: rebuilt (debounced, in the worker) as the look changes. */
function usePreview(ed: LookEditorState | null) {
  const [state, setState] = useState<{ doc: ToonDoc | null; svg: string | null; error: string | null; building: boolean; since: number }>({ doc: null, svg: null, error: null, building: false, since: 0 });
  const seq = useRef(0);
  const key = ed ? JSON.stringify([ed.builder, ed.look, ed.options]) : "";
  useEffect(() => {
    if (!ed) return;
    const n = ++seq.current;
    const t = setTimeout(
      () => {
        setState((s) => ({ ...s, building: true, since: performance.now() }));
        buildWithStill(ed.builder, "preview", ed.look, ed.options, PREVIEW, "look-preview").then(
          (r) => n === seq.current && setState({ doc: r.doc, svg: r.svg, error: null, building: false, since: 0 }),
          (e) => {
            if (e instanceof Superseded || n !== seq.current) return;
            setState((s) => ({ ...s, doc: null, error: e instanceof Error ? e.message : String(e), building: false }));
          },
        );
      },
      BUILDER_DESCS[ed.builder].slow ? 450 : 150,
    );
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, pending: state.building || (!!ed && !state.doc && !state.error) };
}

/** The look form with its live preview: a new character, or "Edit look" of a member. */
export function LookEditorDialog() {
  const ed = useCastUi((s) => s.lookEditor);
  const cast = useProject((s) => s.manifest?.cast ?? []);
  const editingMember = ed?.editing ? cast.find((c) => c.id === ed.editing) : undefined;
  const editingDirty = useProject((s) => (editingMember && s.docs[editingMember.file] ? isDirty(s.docs[editingMember.file]) : false));
  const preview = usePreview(ed);
  const [view, setView] = useState<string>("");
  const [viewSvg, setViewSvg] = useState<{ key: string; svg: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const views = useMemo(() => (preview.doc ? summarizeRig(preview.doc).views.filter((v) => KEY_VIEWS.includes(v)) : []), [preview.doc]);

  useEffect(() => {
    if (!preview.building) return;
    const t = setInterval(() => setElapsed(Math.round((performance.now() - preview.since) / 100) / 10), 100);
    return () => clearInterval(t);
  }, [preview.building, preview.since]);

  // Each opening of the form starts on the main angle.
  const isOpen = !!ed;
  useEffect(() => {
    if (!isOpen) setView("");
  }, [isOpen]);

  // Another angle of the built preview (the main one is the build's own still).
  useEffect(() => {
    if (!preview.doc || !view) return;
    let live = true;
    stillInWorker(preview.doc, { ...PREVIEW, pose: { view } }, "look-view").then(
      (svg) => live && setViewSvg({ key: view, svg }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [preview.doc, view]);

  if (!ed) return null;
  const d = BUILDER_DESCS[ed.builder];
  const set = (patch: Partial<LookEditorState>) => useCastUi.setState({ lookEditor: { ...ed, ...patch } });
  const close = () => useCastUi.setState({ lookEditor: null });
  const taken = cast.map((c) => c.id).filter((id) => id !== ed.editing);
  const id = ed.editing ?? uniqueId(ed.name.trim() || d.label, taken);
  const shownSvg = view && viewSvg?.key === view ? viewSvg.svg : preview.svg;

  const submit = async () => {
    if (!preview.doc || preview.pending) return;
    setSaving(true);
    try {
      if (ed.editing) {
        await regenerateRig({ ...ed, editing: ed.editing }, preview.doc);
        close();
      } else {
        const nid = await createFromLook(ed, preview.doc);
        close();
        showDetail(nid);
      }
    } catch (e) {
      toastError(ed.editing ? "Could not rebuild the rig" : "Could not create the character", e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={close}
      width={1100}
      title={ed.editing ? `Edit look · ${editingMember?.name ?? ed.editing}` : `New character · ${d.label}`}
      footer={
        <>
          {ed.editing ? (
            <span className="cast-looked-warn">
              <AlertTriangle size={14} strokeWidth={1.75} aria-hidden />
              {editingDirty ? "The rig has unsaved edits: rebuilding replaces them, and any hand edits to the rig." : "Rebuilding replaces the rig: hand edits made in the Character workspace are lost (undo there brings them back)."}
            </span>
          ) : null}
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={!preview.doc || preview.pending || saving} onClick={() => void submit()} shortcut="Mod+Enter">
            {preview.pending ? "Building…" : ed.editing ? "Rebuild Rig" : "Create Character"}
          </Button>
        </>
      }
    >
      <div
        className="cast-looked"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.preventDefault(), void submit());
        }}
      >
        <div className="cast-looked-form">
          <div className="cast-looked-head">
            <Field label="Name" inline hint={ed.editing ? <>Id <span className="mono">{id}</span> (change it with Change Id)</> : <>Saved as <span className="mono">characters/{id}.toon.json</span></>} htmlFor="cast-look-name">
              <TextField id="cast-look-name" size="sm" value={ed.name} placeholder={d.label} onChange={(name) => set({ name })} autoFocus={!ed.editing} />
            </Field>
            <div className="cast-looked-tools">
              <Select
                size="sm"
                aria-label="Start from a preset"
                value=""
                options={[{ value: "", label: "Presets…" }, ...d.presets.map((p) => ({ value: p.id, label: p.label }))]}
                onChange={(pid) => {
                  const p = d.presets.find((x) => x.id === pid);
                  if (!p) return;
                  const n = normalizeLook(ed.builder, p.look, { ...ed.options, ...(p.options ?? {}) });
                  set({ look: n.look, options: n.options });
                }}
              />
              <Button size="sm" icon={Dices} onClick={() => set({ look: normalizeLook(ed.builder, randomLook(ed.builder), ed.options).look })} tip="A random look (keeps the name and the style)">
                Randomize
              </Button>
              <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => set({ look: { ...d.defaultLook }, options: { ...d.defaultOptions } })} tip="Back to the builder's default look">
                Reset
              </Button>
            </div>
          </div>
          <LookForm builder={ed.builder} look={ed.look} options={ed.options} onChange={(next) => set(next)} />
        </div>
        <div className="cast-looked-preview">
          <div className={`cast-looked-stage ${preview.building ? "is-building" : ""}`}>
            {shownSvg ? <img src={svgUrl(shownSvg)} alt={`Preview of the ${d.label.toLowerCase()}`} /> : null}
            {preview.error ? (
              <div className="cast-looked-error" role="alert">
                <AlertTriangle size={16} strokeWidth={1.75} aria-hidden />
                <strong>This look cannot be built</strong>
                <span>{preview.error}</span>
              </div>
            ) : null}
            {preview.building || (!shownSvg && !preview.error) ? (
              <div className="cast-looked-status" aria-live="polite">
                <span className="cast-thumb-spinner" aria-hidden />
                Building{d.slow ? ` · ${elapsed.toFixed(1)} s` : "…"}
              </div>
            ) : null}
          </div>
          {views.length > 1 ? (
            <Segmented size="sm" aria-label="Preview angle" value={view || "__main"} options={[{ value: "__main", label: "Main" }, ...views.filter((v) => v !== "profile").map((v) => ({ value: v, label: labelOf(v) }))]} onChange={(v) => setView(v === "__main" ? "" : v)} />
          ) : null}
          <p className="cast-looked-note faint">
            <Sparkles size={12} strokeWidth={1.75} aria-hidden /> {d.fn}
            {d.slow ? " · rebuilding takes a few seconds; it runs in the background." : ""}
          </p>
        </div>
      </div>
    </Dialog>
  );
}

