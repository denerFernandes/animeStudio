import type { RenderFrame } from "@anime-studio/core";
import { Check, FileWarning, Users } from "lucide-react";
import { useEffect, useState } from "react";
import type { CastMember } from "../../project/schema";
import { projectStore, useProject } from "../../project/store";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { EmptyState } from "../../ui/EmptyState";
import { Field, NumberField, Select, TextField } from "../../ui/fields";
import { Thumbnail, characterFrame } from "../../ui/Thumbnail";
import { toastError } from "../../ui/Toast";
import { addActors, candidatesFor, createScene, fixReference, guessFor, useScenesUi } from "./actions";

/** A cast member's rest-pose thumbnail (its open document's current state, else its file). */
function CastThumb({ member }: { member: CastMember }) {
  const revision = useProject((s) => s.revision);
  const openDoc = useProject((s) => s.docs[member.file]?.doc);
  const [frame, setFrame] = useState<RenderFrame | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    projectStore()
      .getState()
      .readDocument(member.file)
      .then((doc) => alive && setFrame(characterFrame(doc as Parameters<typeof characterFrame>[0], { width: 240, height: 240 })))
      .catch(() => alive && setFrame(null));
    return () => {
      alive = false;
    };
  }, [member.file, revision, openDoc]);
  return <Thumbnail frame={frame} aspect={1} label={member.name} checker fallback={frame === undefined ? "…" : "No preview"} />;
}

/** The cast as a grid of toggles with thumbnails. */
function CastGrid({ selected, onToggle }: { selected: string[]; onToggle(id: string): void }) {
  const cast = useProject((s) => s.manifest?.cast ?? []);
  if (!cast.length) {
    return (
      <EmptyState icon={Users} title="The cast is empty" compact>
        Add characters in the Cast workspace first.
      </EmptyState>
    );
  }
  return (
    <ul className="scenes-cast-grid" aria-label="Cast">
      {cast.map((c) => {
        const on = selected.includes(c.id);
        return (
          <li key={c.id}>
            <button type="button" className={`scenes-cast-tile${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => onToggle(c.id)} title={c.notes || c.name}>
              <CastThumb member={c} />
              <span className="scenes-cast-name">
                {c.name}
                {c.role ? <span className="muted"> · {c.role}</span> : null}
              </span>
              {on ? (
                <span className="scenes-cast-check" aria-hidden>
                  <Check size={12} strokeWidth={2.5} />
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** New Scene: a name, a length, a set to start from and the cast members to put on its ground. */
export function NewSceneDialog() {
  const open = useScenesUi((s) => s.newScene);
  const sets = useProject((s) => s.manifest?.sets ?? []);
  const fps = useProject((s) => s.manifest?.fps ?? 30);
  const size = useProject((s) => (s.manifest ? `${s.manifest.width} × ${s.manifest.height}` : ""));
  const [name, setName] = useState("");
  const [duration, setDuration] = useState(5);
  const [setId, setSetId] = useState("");
  const [cast, setCast] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!open) return;
    setName("");
    setDuration(5);
    setSetId(projectStore().getState().manifest?.sets[0]?.id ?? "");
    setCast([]);
    setTouched(false);
  }, [open]);
  const close = () => useScenesUi.setState({ newScene: false });
  const error = name.trim() ? null : "A name is required";
  const create = async () => {
    setTouched(true);
    if (error || busy) return;
    setBusy(true);
    try {
      await createScene({ name: name.trim(), duration, setId: setId || undefined, cast });
      close();
    } catch (e) {
      toastError("Could not create the scene", e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      title="New Scene"
      onClose={close}
      width={620}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={() => void create()} disabled={busy || (touched && !!error)}>
            {cast.length ? `Create with ${cast.length} actor${cast.length === 1 ? "" : "s"}` : "Create Scene"}
          </Button>
        </>
      }
    >
      <form
        className="scenes-form"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <div className="scenes-form-row">
          <Field label="Name" error={touched ? error : null} hint="The id (file name) is made from it.">
            <TextField value={name} onChange={(v) => (setName(v), setTouched(true))} autoFocus spellCheck={false} placeholder="Breakfast" />
          </Field>
          <Field label="Length" hint={`${size} at ${fps} fps, like the project`}>
            <NumberField value={duration} min={0.5} max={600} step={0.5} unit="s" onChange={(v) => setDuration(v)} aria-label="Length in seconds" />
          </Field>
        </div>
        <Field label="Set" hint={sets.length ? "Its layers, props, ground and camera are copied into the scene; cast members stand on its marks." : "No sets in the project yet: the scene starts empty."}>
          <Select value={setId} onChange={setSetId} options={[{ value: "", label: "No set (empty)" }, ...sets.map((s) => ({ value: s.id, label: s.name }))]} aria-label="Set" />
        </Field>
        <Field label="Cast" hint="Who is in the scene: each one is placed on the ground, facing the middle.">
          <CastGrid selected={cast} onToggle={(id) => setCast((c) => toggle(c, id))} />
        </Field>
      </form>
    </Dialog>
  );
}

/** Add actors from the cast to the open scene. */
export function CastPickerDialog() {
  const file = useScenesUi((s) => s.castFor);
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => setSelected([]), [file]);
  const close = () => useScenesUi.setState({ castFor: null });
  const add = async () => {
    if (!file || !selected.length) return;
    try {
      await addActors(file, selected);
      close();
    } catch (e) {
      toastError("Could not add the actors", e);
    }
  };
  return (
    <Dialog
      open={!!file}
      title="Add Actors from the Cast"
      onClose={close}
      width={620}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={() => void add()} disabled={!selected.length}>
            {selected.length > 1 ? `Add ${selected.length} Actors` : "Add Actor"}
          </Button>
        </>
      }
    >
      <p className="ui-dialog-message">Pick one or more. A character already in the scene is added again as another actor (its own id, same rig).</p>
      <CastGrid selected={selected} onToggle={(id) => setSelected((c) => toggle(c, id))} />
    </Dialog>
  );
}

/** Fix a missing reference: point it at a project file (the same file name is preselected). */
export function FixMissingDialog() {
  const fix = useScenesUi((s) => s.fix);
  const [options, setOptions] = useState<string[] | null>(null);
  const [choice, setChoice] = useState("");
  useEffect(() => {
    setOptions(null);
    if (!fix) return;
    let alive = true;
    candidatesFor(fix.ref)
      .then((list) => {
        if (!alive) return;
        setOptions(list);
        setChoice(guessFor(fix.ref, list) ?? list[0] ?? "");
      })
      .catch(() => alive && setOptions([]));
    return () => {
      alive = false;
    };
  }, [fix]);
  const close = () => useScenesUi.setState({ fix: null });
  const kind = fix?.ref.kind === "lipsync" ? "lip sync cues" : fix?.ref.kind;
  return (
    <Dialog
      open={!!fix}
      title={`Find ${kind ?? "file"} "${fix?.ref.id ?? ""}"`}
      onClose={close}
      width={500}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!choice}
            onClick={() => {
              if (fix && choice) fixReference(fix.file, fix.ref, choice);
              close();
            }}
          >
            Use This File
          </Button>
        </>
      }
    >
      {fix ? (
        <>
          <p className="ui-dialog-message">
            The scene refers to <span className="mono">{fix.ref.path}</span>, which is not in the project folder. Point it at a file of the project.
          </p>
          {options === null ? (
            <p className="muted">Looking…</p>
          ) : options.length ? (
            <Field label="Project file">
              <Select value={choice} onChange={setChoice} options={options.map((o) => ({ value: o, label: o }))} aria-label="Project file" />
            </Field>
          ) : (
            <EmptyState icon={FileWarning} title="Nothing to pick" compact>
              {fix.ref.kind === "character" ? "Add the character to the cast first." : "Import the file with Import Audio… first (it is copied into audio/)."}
            </EmptyState>
          )}
        </>
      ) : null}
    </Dialog>
  );
}
