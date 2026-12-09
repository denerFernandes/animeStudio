import { Mountain, MoreHorizontal, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { openDocument } from "../../app/actions";
import { itemActions } from "../../app/ItemList";
import { KIND_ICON } from "../../app/Shell";
import { defaultFile } from "../../project/paths";
import { uniqueId } from "../../project/project";
import type { SetDoc, SetEntry } from "../../project/schema";
import { isDirty, projectStore, useProject } from "../../project/store";
import { Button, IconButton } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { EmptyState } from "../../ui/EmptyState";
import { Field, TextField } from "../../ui/fields";
import { Menu, useContextMenu } from "../../ui/Menu";
import { Thumbnail } from "../../ui/Thumbnail";
import { toast, toastError } from "../../ui/Toast";
import { setThumbnail } from "./frame";
import { useSetsUi } from "./state";
import { TEMPLATES, type TemplateId, templateById } from "./templates";

/** Every set's document (the open one's current state, else the saved file), reloaded after writes. */
function useSetDocs(): Record<string, SetDoc | null> {
  const sets = useProject((s) => s.manifest?.sets ?? []);
  const revision = useProject((s) => s.revision);
  const docs = useProject((s) => s.docs);
  const [disk, setDisk] = useState<Record<string, SetDoc | null>>({});
  useEffect(() => {
    let live = true;
    void (async () => {
      const out: Record<string, SetDoc | null> = {};
      for (const s of sets) {
        if (projectStore().getState().docs[s.file]) continue;
        out[s.file] = (await projectStore().getState().readDocument(s.file).catch(() => null)) as SetDoc | null;
      }
      if (live) setDisk(out);
    })();
    return () => {
      live = false;
    };
  }, [sets, revision]);
  return useMemo(() => {
    const out: Record<string, SetDoc | null> = { ...disk };
    for (const s of sets) if (docs[s.file]) out[s.file] = docs[s.file].doc as SetDoc;
    return out;
  }, [disk, docs, sets]);
}

function open(file: string) {
  useSetsUi.setState({ gridFor: null, selection: [], mark: null });
  void openDocument(file).catch((e) => toastError("Could not open the set", e));
}

function SetCard({ entry, doc, aspect }: { entry: SetEntry; doc: SetDoc | null | undefined; aspect: number }) {
  const dirty = useProject((s) => (s.docs[entry.file] ? isDirty(s.docs[entry.file]) : false));
  const usedBy = useProject((s) => s.manifest?.scenes.filter((x) => x.set === entry.id).length ?? 0);
  const ctx = useContextMenu(() => itemActions("sets", entry.id));
  const frame = useMemo(() => (doc ? setThumbnail(doc) : null), [doc]);
  const Icon = KIND_ICON.set;
  const counts = doc ? `${doc.layers.length} layer${doc.layers.length === 1 ? "" : "s"} · ${doc.props.length} prop${doc.props.length === 1 ? "" : "s"}` : doc === null ? "Cannot be read" : "…";
  return (
    <li className="sets-card" onContextMenu={ctx.onContextMenu}>
      <button type="button" className="sets-card-main" onClick={() => open(entry.file)} aria-label={`Open ${entry.name}`}>
        <Thumbnail frame={frame} aspect={aspect} checker fallback={<Icon size={22} strokeWidth={1.5} aria-hidden />} />
        <span className="sets-card-name">
          {entry.name}
          {dirty ? <span className="item-row-dirty" aria-label="unsaved changes" /> : null}
        </span>
        <span className="sets-card-meta">
          <span className="mono">{entry.id}</span> · {counts}
          {usedBy ? ` · ${usedBy} scene${usedBy === 1 ? "" : "s"}` : ""}
        </span>
      </button>
      <Menu items={() => itemActions("sets", entry.id)} label={`${entry.name} actions`}>
        <IconButton icon={MoreHorizontal} label={`Actions for ${entry.name}`} size="sm" className="sets-card-more" />
      </Menu>
      {ctx.menu}
    </li>
  );
}

/** The project's sets as a grid of engine-drawn thumbnails. */
export function SetsGrid() {
  const sets = useProject((s) => s.manifest?.sets ?? []);
  const m = useProject((s) => s.manifest);
  const docs = useSetDocs();
  const aspect = m ? m.width / m.height : 16 / 9;
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Sets</h1>
          <p className="muted tabular">
            {sets.length} {sets.length === 1 ? "set" : "sets"}: reusable locations scenes are staged on
          </p>
        </div>
        <Button variant="primary" icon={Plus} onClick={() => openNewSet()}>
          New Set…
        </Button>
      </header>
      {sets.length ? (
        <ul className="sets-cards" aria-label="Sets">
          {sets.map((s) => (
            <SetCard key={s.id} entry={s} doc={docs[s.file]} aspect={aspect} />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Mountain}
          title="No sets yet"
          actions={
            <Button variant="primary" icon={Plus} onClick={() => openNewSet()}>
              New Set…
            </Button>
          }
        >
          A set is a reusable location: painted layers in depth, props, the ground, lighting and named marks. Start from an empty stage, an outdoor scene or a room.
        </EmptyState>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------- new set

const useNewSet = create<{ open: boolean }>(() => ({ open: false }));
export const openNewSet = (): void => useNewSet.setState({ open: true });

/** Creates a set from a template and opens it. */
export async function createSet(name: string, template: TemplateId): Promise<string | null> {
  const s = projectStore().getState();
  const m = s.manifest;
  if (!m) return null;
  const id = uniqueId(name, m.sets.map((e) => e.id));
  const doc = templateById(template).make({ width: m.width, height: m.height });
  await s.addItem("sets", { id, name: name.trim() }, doc);
  open(defaultFile("set", id));
  toast({ kind: "success", title: `Created ${name.trim()}`, message: `From the ${templateById(template).name.toLowerCase()} template.` });
  return id;
}

/** "New Set": a name and a template, each template shown as the engine draws it at the project's size. */
export function NewSetDialog() {
  const isOpen = useNewSet((s) => s.open);
  const m = useProject((s) => s.manifest);
  const [name, setName] = useState("");
  const [template, setTemplate] = useState<TemplateId>("outdoor");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const size = { width: m?.width ?? 1920, height: m?.height ?? 1080 };
  const previews = useMemo(() => (isOpen ? Object.fromEntries(TEMPLATES.map((t) => [t.id, setThumbnail(t.make(size))])) : {}), [isOpen, size.width, size.height]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => {
    useNewSet.setState({ open: false });
    setName("");
    setError(null);
  };
  const create = async () => {
    if (!name.trim()) return setError("A name is required");
    setBusy(true);
    try {
      await createSet(name, template);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={isOpen}
      title="New set"
      width={640}
      onClose={close}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={() => void create()} disabled={busy}>
            Create Set
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Name" error={error} hint="The id (file name) is made from it; change it later with Change Id.">
          <TextField
            value={name}
            onChange={(v) => {
              setName(v);
              setError(null);
            }}
            placeholder="Kitchen, Park at night, Rooftop…"
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.preventDefault(), void create());
            }}
          />
        </Field>
        <div className="sets-templates" role="radiogroup" aria-label="Start from">
          {TEMPLATES.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={template === t.id} className={`sets-template ${template === t.id ? "is-selected" : ""}`} onClick={() => setTemplate(t.id)} onDoubleClick={() => (setTemplate(t.id), void create())}>
              <Thumbnail frame={previews[t.id] ?? null} aspect={size.width / size.height} checker />
              <strong>{t.name}</strong>
              <span>{t.description}</span>
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
