import type { ToonDoc } from "@anime-studio/core";
import { ArrowLeft, Clapperboard, Film, MoreHorizontal, PencilRuler, Play, Save, Search, Wand2 } from "lucide-react";
import { useMemo, useState } from "react";
import { openItem, saveDocument } from "../../app/actions";
import { useCommands } from "../../app/commands";
import type { CastMember } from "../../project/schema";
import { isDirty, projectStore, useProject } from "../../project/store";
import { Button, IconButton } from "../../ui/Button";
import { EmptyState } from "../../ui/EmptyState";
import { ColorField, Field, Select, TextField } from "../../ui/fields";
import { Menu } from "../../ui/Menu";
import { toastError } from "../../ui/Toast";
import { editLook } from "./actions";
import { kindLabel, memberActions } from "./CastGrid";
import { ClipPlayer } from "./ClipPlayer";
import { docKeyOf } from "./engine";
import { useRig, useUsage } from "./hooks";
import { allRoles, parseTags } from "./logic";
import { labelOf } from "./looks";
import { summarizeRig } from "./render";
import { freeKeys, showDetail } from "./state";
import { Turnaround, viewOrder } from "./Turnaround";

const fail = (title: string) => (e: unknown) => toastError(title, e);
const update = (id: string, patch: Partial<CastMember>) => void projectStore().getState().updateItem("cast", id, patch).catch(fail("Could not save the change"));

/** Role, tags and notes (written to the manifest as they are committed). */
function Info({ m }: { m: CastMember }) {
  const cast = useProject((s) => s.manifest?.cast ?? []);
  const roles = useMemo(() => allRoles(cast as CastMember[]), [cast]);
  const [notes, setNotes] = useState(m.notes ?? "");
  const [notesFor, setNotesFor] = useState(m.id);
  if (notesFor !== m.id) {
    setNotesFor(m.id);
    setNotes(m.notes ?? "");
  }
  return (
    <section className="cast-section" aria-labelledby="cast-info-title">
      <header className="cast-section-head">
        <h2 id="cast-info-title">Details</h2>
      </header>
      <div className="cast-fields">
        <Field label="Name" inline htmlFor="cast-name">
          <TextField id="cast-name" size="sm" value={m.name} onCommit={(name) => (name.trim() ? update(m.id, { name: name.trim() }) : undefined)} />
        </Field>
        <Field label="Role" inline htmlFor="cast-role" hint="Lead, supporting, background… or your own.">
          <TextField id="cast-role" size="sm" list="cast-roles" value={m.role ?? ""} placeholder="No role" onCommit={(role) => update(m.id, { role: role.trim() || undefined })} />
        </Field>
        <datalist id="cast-roles">
          {roles.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
        <Field label="Tags" inline htmlFor="cast-tags" hint="Separated by commas.">
          <TextField id="cast-tags" size="sm" value={(m.tags ?? []).join(", ")} placeholder="kid, frog…" onCommit={(t) => update(m.id, { tags: parseTags(t).length ? parseTags(t) : undefined })} />
        </Field>
        <Field label="Notes" htmlFor="cast-notes">
          <textarea
            id="cast-notes"
            className="cast-notes"
            rows={4}
            value={notes}
            placeholder="Personality, voice, references…"
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => notes !== (m.notes ?? "") && update(m.id, { notes: notes || undefined })}
            onKeyDown={(e) => {
              if (e.key === "Escape") setNotes(m.notes ?? "");
            }}
          />
        </Field>
      </div>
    </section>
  );
}

/** The scenes using the member (open one in the scenes workspace). */
function UsedIn({ m }: { m: CastMember }) {
  const usage = useUsage();
  const scenes = usage?.get(m.file);
  return (
    <section className="cast-section" aria-labelledby="cast-used-title">
      <header className="cast-section-head">
        <h2 id="cast-used-title">Used in</h2>
        <span className="faint tabular">{scenes ? `${scenes.length} scene${scenes.length === 1 ? "" : "s"}` : "…"}</span>
      </header>
      {scenes?.length ? (
        <ul className="cast-used">
          {scenes.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => void openItem("scenes", s.id).catch(fail("Could not open the scene"))}>
                <Clapperboard size={13} strokeWidth={1.75} aria-hidden />
                <span>{s.name}</span>
                <span className="mono faint">{s.id}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : scenes ? (
        <p className="faint cast-section-empty">No scene uses this character yet. Add it to a scene from the Scenes workspace.</p>
      ) : null}
    </section>
  );
}

/** The rig's palette: each colour editable (edits go to the rig document, undoable and saved like any edit). */
function Palette({ m, doc }: { m: CastMember; doc: ToonDoc }) {
  const [q, setQ] = useState("");
  const open = useProject((s) => s.docs[m.file]);
  const dirty = open ? isDirty(open) : false;
  const entries = Object.entries(doc.palette ?? {});
  const shown = q ? entries.filter(([k, v]) => k.toLowerCase().includes(q.toLowerCase()) || v.toLowerCase().includes(q.toLowerCase())) : entries;
  const change = async (key: string, value: string, gesture: string | null) => {
    const s = projectStore().getState();
    const d = await s.openDocument(m.file, { activate: false });
    const cur = d.doc as ToonDoc;
    projectStore()
      .getState()
      .edit(m.file, { ...cur, palette: { ...(cur.palette ?? {}), [key]: value } }, gesture);
  };
  if (!entries.length) return null;
  return (
    <section className="cast-section" aria-labelledby="cast-palette-title">
      <header className="cast-section-head">
        <h2 id="cast-palette-title">Palette</h2>
        <span className="faint tabular">{entries.length}</span>
        <span className="cast-section-gap" />
        {dirty ? (
          <Button size="sm" icon={Save} onClick={() => void saveDocument(m.file).catch(fail("Could not save"))} shortcut="Mod+S">
            Save Rig
          </Button>
        ) : null}
      </header>
      {m.source ? <p className="faint cast-section-note">The rig's colours. Edit Look rebuilds them from the look: change colours there to keep them.</p> : null}
      {entries.length > 12 ? (
        <div className="cast-palette-search">
          <TextField size="sm" icon={Search} value={q} onChange={setQ} placeholder="Filter colours" aria-label="Filter the palette" />
        </div>
      ) : null}
      <div className="cast-palette">
        {shown.map(([k, v]) => (
          <div key={k} className="cast-palette-row">
            <span className="cast-palette-key mono" title={k}>
              {k}
            </span>
            <ColorField aria-label={`Palette ${k}`} value={v} onChange={(value, o) => void change(k, value, o.gesture).catch(fail("Could not change the colour"))} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** A cast member in detail: preview and clips, turnaround, details, palette, where it is used. */
export function CastDetail({ id }: { id: string }) {
  const m = useProject((s) => s.manifest?.cast.find((c) => c.id === id)) as CastMember | undefined;
  const { doc, error } = useRig(m?.file ?? null);
  const summary = useMemo(() => (doc ? summarizeRig(doc) : null), [doc]);
  const [clip, setClip] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [view, setView] = useState("");
  const [emotion, setEmotion] = useState("");
  const [clipQuery, setClipQuery] = useState("");

  useCommands(
    () => [
      { id: "cast.back", title: "Back to the Cast", group: "Cast", shortcut: "Escape", icon: ArrowLeft, enabled: freeKeys, run: () => showDetail(null) },
      { id: "cast.editRig", title: "Edit This Rig", group: "Cast", shortcut: "Mod+E", icon: PencilRuler, run: () => openItem("cast", id) },
      ...(m?.source ? [{ id: "cast.editLook", title: "Edit This Look…", group: "Cast", shortcut: "Mod+L", icon: Wand2, run: () => editLook(id) }] : []),
    ],
    [id, !!m?.source],
  );

  if (!m) {
    return (
      <div className="page page-center">
        <EmptyState icon={ArrowLeft} title="This cast member is gone" actions={<Button onClick={() => showDetail(null)}>Back to the Cast</Button>}>
          It was removed or renamed.
        </EmptyState>
      </div>
    );
  }
  const views = doc && summary ? viewOrder(doc, summary) : [];
  const clips = summary?.clips.filter((c) => !clipQuery || c.name.toLowerCase().includes(clipQuery.toLowerCase())) ?? [];

  return (
    <div className="cast-detail">
      <header className="cast-detail-head">
        <IconButton icon={ArrowLeft} label="Back to the cast" shortcut="Escape" onClick={() => showDetail(null)} />
        <div className="cast-detail-title">
          <h1>{m.name}</h1>
          <span className="cast-detail-sub">
            <span className="mono">{m.id}</span>
            <span className="faint">·</span>
            <span>{kindLabel(m)}</span>
            {m.role ? (
              <>
                <span className="faint">·</span>
                <span className="cast-role">{m.role}</span>
              </>
            ) : null}
            {summary ? (
              <span className="faint tabular">
                · {summary.bones} bones, {summary.parts} parts, {summary.clips.length} clips
              </span>
            ) : null}
          </span>
        </div>
        <div className="cast-detail-actions">
          {m.source ? (
            <Button icon={Wand2} onClick={() => void Promise.resolve().then(() => editLook(m.id)).catch(fail("Could not edit the look"))} shortcut="Mod+L" tip="Change the look in the builder's form and rebuild the rig">
              Edit Look…
            </Button>
          ) : null}
          <Button variant="primary" icon={PencilRuler} onClick={() => void openItem("cast", m.id).catch(fail("Could not open the rig"))} shortcut="Mod+E" tip="Open the rig in the Character workspace">
            Edit Rig
          </Button>
          <Menu items={() => memberActions(m, { detail: true })} label={`${m.name} actions`}>
            <IconButton icon={MoreHorizontal} label="More actions" />
          </Menu>
        </div>
      </header>
      {error ? (
        <EmptyState compact icon={Film} title="This rig cannot be read">
          {error}
        </EmptyState>
      ) : !doc || !summary ? (
        <div className="cast-detail-loading">
          <span className="cast-thumb-spinner" aria-hidden /> Loading the rig…
        </div>
      ) : (
        <div className="cast-detail-body">
          <div className="cast-detail-main">
            <section className="cast-section cast-preview" aria-label="Preview">
              <div className="cast-preview-row">
                <ClipPlayer doc={doc} clip={clip} view={view} emotion={emotion} playing={playing} loop={loop} onPlaying={setPlaying} onLoop={setLoop} />
                <div className="cast-clips">
                  <div className="cast-clips-head">
                    <h2>Clips</h2>
                    <span className="faint tabular">{summary.clips.length}</span>
                  </div>
                  <div className="cast-clips-pose">
                    {views.length ? <Select size="sm" aria-label="View" value={view} onChange={setView} options={[{ value: "", label: "Main view" }, ...views.map((v) => ({ value: v, label: labelOf(v) }))]} /> : null}
                    {summary.emotions.length ? <Select size="sm" aria-label="Emotion" value={emotion} onChange={setEmotion} options={[{ value: "", label: "No emotion" }, ...summary.emotions.map((v) => ({ value: v, label: labelOf(v) }))]} /> : null}
                  </div>
                  {summary.clips.length > 10 ? <TextField size="sm" icon={Search} value={clipQuery} onChange={setClipQuery} placeholder="Filter clips" aria-label="Filter clips" /> : null}
                  <ul className="cast-clip-list" aria-label="Clips">
                    <li>
                      <button
                        type="button"
                        className={clip === null ? "is-on" : ""}
                        aria-pressed={clip === null}
                        onClick={() => {
                          setClip(null);
                          setPlaying(false);
                        }}
                      >
                        <span>Rest pose</span>
                      </button>
                    </li>
                    {clips.map((c) => (
                      <li key={c.name}>
                        <button
                          type="button"
                          className={clip === c.name ? "is-on" : ""}
                          aria-pressed={clip === c.name}
                          onClick={() => {
                            setClip(c.name);
                            setPlaying(true);
                          }}
                        >
                          <Play size={11} strokeWidth={2} aria-hidden className="cast-clip-play" />
                          <span>{c.name}</span>
                          <span className="faint tabular">
                            {c.duration.toFixed(2)} s{c.loop ? " ↻" : ""}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
            <Turnaround doc={doc} docKey={docKeyOf(doc)} summary={summary} />
          </div>
          <aside className="cast-detail-side">
            <Info m={m} />
            <UsedIn m={m} />
            <Palette m={m} doc={doc} />
          </aside>
        </div>
      )}
    </div>
  );
}
