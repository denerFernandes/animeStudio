import type { SceneDoc, ToonDoc } from "@anime-studio/core";
import { openItem } from "../../app/actions";
import { setWorkspace } from "../../app/settings";
import { host } from "../../host";
import { basename } from "../../host/path";
import { prepareDocument, toJson } from "../../project/io";
import { defaultFile } from "../../project/paths";
import { findItem, uniqueId } from "../../project/project";
import type { Builder, CastMember } from "../../project/schema";
import { projectStore } from "../../project/store";
import { dialogs } from "../../ui/Dialog";
import { toast } from "../../ui/Toast";
import { forgetThumbnail, importInWorker } from "./engine";
import { IMPORT_FILTERS, importKindOf, nameFromFile } from "./imports";
import { scenesUsing } from "./logic";
import { BUILDER_DESCS, lookForSource, normalizeLook } from "./looks";
import { type LookEditor, showDetail, useCastUi } from "./state";

/**
 * The cast workspace's flows: they ask, call the project store and report with toasts (errors
 * propagate to the caller, which shows them).
 */

const state = () => projectStore().getState();
const manifest = () => {
  const m = state().manifest;
  if (!m) throw new Error("No project is open.");
  return m;
};
const member = (id: string): CastMember => {
  const it = findItem(manifest(), "cast", id) as CastMember | undefined;
  if (!it) throw new Error(`No cast member "${id}".`);
  return it;
};

/** The scene documents (open ones as edited), by file; unreadable ones are left out. */
export async function loadScenes(): Promise<Record<string, SceneDoc | undefined>> {
  const out: Record<string, SceneDoc | undefined> = {};
  for (const s of manifest().scenes) out[s.file] = (await state().readDocument(s.file).catch(() => undefined)) as SceneDoc | undefined;
  return out;
}

// New characters ----------------------------------------------------------------------------

/** Opens the "New character" flow: the builder picker, or straight to a builder's look form. */
export function newCharacter(builder?: Builder): void {
  setWorkspace("cast");
  if (!builder) return void useCastUi.setState({ pickerOpen: true });
  const d = BUILDER_DESCS[builder];
  useCastUi.setState({ pickerOpen: false, lookEditor: { builder, name: "", look: { ...d.defaultLook }, options: { ...d.defaultOptions } } });
}

/** Opens a member's look in the form ("Edit look"). */
export function editLook(id: string): void {
  const m = member(id);
  if (!m.source) throw new Error(`${m.name} is a hand-edited rig: it has no look to edit.`);
  const n = normalizeLook(m.source.builder, m.source.look, m.source.options ?? {});
  setWorkspace("cast");
  useCastUi.setState({ lookEditor: { builder: m.source.builder, editing: id, name: m.name, look: n.look, options: n.options } });
  if (n.fixed.length) toast({ kind: "warning", title: "Some look values were not valid", message: `Reset to defaults: ${n.fixed.join(", ")}.` });
}

/** A built rig named after its cast id (the kit writes the look's name into the rig). */
function named(doc: ToonDoc, id: string): ToonDoc {
  const meta = doc.meta as { description?: string } | undefined;
  const description = meta?.description?.replace(/^[^:]*:/, `${id}:`);
  return { ...doc, name: id, ...(meta ? { meta: { ...meta, ...(description ? { description } : {}) } } : {}) } as ToonDoc;
}

/** Adds a new member from a built look. Returns its id. */
export async function createFromLook(ed: LookEditor, doc: ToonDoc): Promise<string> {
  const m = manifest();
  const name = ed.name.trim() || BUILDER_DESCS[ed.builder].label;
  const id = uniqueId(name, m.cast.map((c) => c.id));
  const source = { builder: ed.builder, look: lookForSource(id, ed.look), ...(Object.keys(ed.options).length ? { options: ed.options as Record<string, unknown> } : {}) };
  await state().addItem("cast", { id, name, source }, named(doc, id));
  toast({ kind: "success", title: `Created ${name}`, message: `${defaultFile("character", id)} · from ${BUILDER_DESCS[ed.builder].fn}`, action: { label: "Edit Rig", run: () => void openItem("cast", id) } });
  return id;
}

/** Replaces a member's rig with one built from its edited look (one undo step on the document) and saves it. */
export async function regenerateRig(ed: LookEditor & { editing: string }, doc: ToonDoc): Promise<void> {
  const m = member(ed.editing);
  const s = state();
  await s.openDocument(m.file, { activate: false });
  s.edit(m.file, prepareDocument("character", named(doc, m.id)));
  await state().save(m.file);
  const source = { ...m.source, builder: ed.builder, look: lookForSource(m.id, ed.look), options: ed.options as Record<string, unknown> };
  await state().updateItem("cast", m.id, { name: ed.name.trim() || m.name, source });
  forgetThumbnail(s.dir!, m.file);
  toast({ kind: "success", title: `${ed.name.trim() || m.name}: rig rebuilt from the look`, message: "Undo in the Character workspace brings the previous rig back." });
}

/** Drops a member's look ("Convert to a hand-edited rig"): the rig stays, the look form goes. */
export async function convertToRig(id: string): Promise<void> {
  const m = member(id);
  if (!m.source) return;
  const ok = await dialogs.confirm({
    title: `Convert ${m.name} to a hand-edited rig?`,
    message: "The rig is kept as it is, but its look is forgotten: Edit Look will no longer be available, so later changes are made in the Character workspace only. This cannot be undone.",
    okLabel: "Convert",
  });
  if (!ok) return;
  await state().updateItem("cast", id, { source: undefined });
  toast({ title: `${m.name} is now a hand-edited rig` });
}

// Import / export ---------------------------------------------------------------------------

/** Exports a member's rig as a `.toon.json` (its current state, saved or not). */
export async function exportCharacter(id: string): Promise<void> {
  const m = member(id);
  const text = toJson(await state().readDocument(m.file));
  const name = `${m.id}.toon.json`;
  const h = host();
  if (h.kind === "memory") {
    // The browser build has no save dialog that reaches the computer: a download.
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast({ kind: "success", title: `Exported ${m.name}`, message: `${name} was downloaded.` });
    return;
  }
  const target = await h.pickSave({ title: `Export ${m.name}`, defaultName: name, filters: [{ name: "animeStudio character", extensions: ["json"] }] });
  if (!target) return;
  const path = /\.json$/i.test(target) ? target : `${target}.toon.json`;
  await h.writeText(path, text);
  toast({ kind: "success", title: `Exported ${m.name}`, message: path, action: { label: "Reveal", run: () => void h.reveal(path) } });
}

/** A file to import: its name and bytes. */
export interface ImportFile {
  name: string;
  bytes: Uint8Array;
}

/** Imports files as new cast members (each validated); reports each, and the problems of those that failed. */
export async function importFiles(files: ImportFile[]): Promise<string[]> {
  const added: string[] = [];
  const failed: { name: string; message: string }[] = [];
  const skipped = files.filter((f) => !importKindOf(f.name)).map((f) => f.name);
  for (const f of files.filter((x) => importKindOf(x.name))) {
    const display = nameFromFile(f.name);
    const id = uniqueId(display, manifest().cast.map((c) => c.id));
    try {
      const r = await importInWorker(f.name, f.bytes, id);
      await state().addItem("cast", { id, name: display }, r.doc);
      added.push(id);
      toast({ kind: r.warnings.length ? "warning" : "success", title: `Imported ${display}`, message: r.warnings.length ? `${r.warnings.length} note${r.warnings.length === 1 ? "" : "s"}: ${r.warnings.slice(0, 2).join("; ")}${r.warnings.length > 2 ? "…" : ""}` : `${f.name} → ${defaultFile("character", id)}` });
    } catch (e) {
      failed.push({ name: f.name, message: e instanceof Error ? e.message : String(e) });
    }
  }
  if (skipped.length) toast({ kind: "warning", title: `Not imported: ${skipped.join(", ")}`, message: "The cast imports .toon.json characters and .svg, .psd, .psb and .ora drawings." });
  if (failed.length) {
    await dialogs.alert({
      title: failed.length === 1 ? `Could not import ${failed[0].name}` : `Could not import ${failed.length} files`,
      message: (
        <div className="cast-problems">
          {failed.map((f) => {
            const [head, ...lines] = f.message.split("\n");
            return (
              <section key={f.name}>
                {failed.length > 1 ? <h3 className="mono">{f.name}</h3> : null}
                <p>{head}</p>
                {lines.length ? (
                  <ul>
                    {lines.map((l, i) => (
                      <li key={i} className="mono">
                        {l}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            );
          })}
        </div>
      ),
    });
  }
  if (added.length === 1) showDetail(added[0]);
  return added;
}

/** Picks files with the host's dialog and imports them. */
export async function importDialog(): Promise<void> {
  const h = host();
  const picked = await h.pickFile({ title: "Import characters", filters: IMPORT_FILTERS, multiple: true });
  if (!picked?.length) return;
  const files: ImportFile[] = [];
  for (const p of picked) files.push({ name: basename(p), bytes: await h.readBytes(p) });
  setWorkspace("cast");
  await importFiles(files);
}

// Deleting -------------------------------------------------------------------------------------

/** Asks how to delete members (listing the scenes using each) and does it. */
export async function deleteMembers(ids: string[]): Promise<boolean> {
  if (!ids.length) return false;
  const members = ids.map(member);
  const scenes = await loadScenes();
  const used = members.map((m) => ({ m, scenes: scenesUsing(manifest(), m.file, scenes) }));
  const anyUsed = used.some((u) => u.scenes.length);
  const one = members.length === 1;
  const choice = await dialogs.choose({
    title: one ? `Delete ${members[0].name}?` : `Delete ${members.length} cast members?`,
    message: (
      <>
        {anyUsed ? (
          <div className="cast-delete-uses">
            <p>{one ? "It is used by these scenes; they will refer to a missing file:" : "Some are used by scenes; those scenes will refer to missing files:"}</p>
            <ul>
              {used
                .filter((u) => u.scenes.length)
                .map((u) => (
                  <li key={u.m.id}>
                    {one ? null : <strong>{u.m.name}: </strong>}
                    {u.scenes.map((s) => s.name).join(", ")}
                  </li>
                ))}
            </ul>
          </div>
        ) : one ? null : (
          <p>{members.map((m) => m.name).join(", ")}</p>
        )}
        <p>Remove {one ? "it" : "them"} from the project only (the files stay in the folder), or delete the files too. This cannot be undone.</p>
      </>
    ),
    choices: [
      { id: "cancel", label: "Cancel" },
      { id: "remove", label: "Remove from Project" },
      { id: "delete", label: one ? "Delete File Too" : "Delete Files Too", variant: "danger" },
    ],
  });
  if (choice !== "remove" && choice !== "delete") return false;
  for (const m of members) {
    await state().removeItem("cast", m.id, { deleteFile: choice === "delete" });
    forgetThumbnail(state().dir ?? "", m.file);
  }
  const ui = useCastUi.getState();
  useCastUi.setState({ selected: ui.selected.filter((s) => !ids.includes(s)), detail: ui.detail && ids.includes(ui.detail) ? null : ui.detail });
  toast({ title: one ? `${members[0].name} ${choice === "delete" ? "deleted" : "removed from the project"}` : `${members.length} cast members ${choice === "delete" ? "deleted" : "removed from the project"}` });
  return true;
}

