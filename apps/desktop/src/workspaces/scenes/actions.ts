import type { SceneDoc } from "@anime-studio/core";
import type { MissingRef } from "@anime-studio/editor/scene-assets";
import { create } from "zustand";
import { openDocument } from "../../app/actions";
import { setWorkspace } from "../../app/settings";
import { basename } from "../../host/path";
import { defaultFile } from "../../project/paths";
import { findItem, itemOfFile, uniqueId } from "../../project/project";
import { type SetDoc, validateSet } from "../../project/schema";
import { applySet, removeSet } from "../../project/sets";
import { projectStore } from "../../project/store";
import { toast } from "../../ui/Toast";
import { characterHeight, forgetAudio, projectFiles } from "./files";
import { type CastSpec, addCastActors, audioIdFor, audioTarget, newSceneDoc, registerAudio, retargetRef } from "./model";
import { absolute } from "../../project/paths";

/**
 * The scenes workspace's flows (they ask through its dialogs, act through the project store and
 * report with toasts) and its UI state: which view is shown and which dialog is open.
 */

export interface ScenesUi {
  /** The list of scenes, or the editor on the most recent scene document. */
  view: "list" | "editor";
  newScene: boolean;
  /** The cast picker, adding actors to this scene file. */
  castFor: string | null;
  /** A missing reference being fixed, in this scene file. */
  fix: { file: string; ref: MissingRef } | null;
}

export const useScenesUi = create<ScenesUi>(() => ({ view: "list", newScene: false, castFor: null, fix: null }));

export const showList = (): void => useScenesUi.setState({ view: "list" });

/** Opens the New Scene dialog (from anywhere: the palette shows the scenes workspace first). */
export function newSceneDialog(): void {
  setWorkspace("scenes");
  useScenesUi.setState({ newScene: true });
}

const store = () => projectStore().getState();

async function readSet(setId: string): Promise<SetDoc> {
  const m = store().manifest!;
  const entry = findItem(m, "sets", setId);
  if (!entry) throw new Error(`No set "${setId}" in the project.`);
  const r = validateSet(await store().readDocument(entry.file), entry.file);
  if (!r.ok) throw new Error(`${entry.name} is not a valid set: ${r.problems[0]?.path} ${r.problems[0]?.message}`);
  return r.value;
}

/** The cast members as scene specs, with their rigs' heights (read from the open document or the file). */
async function castSpecs(ids: string[]): Promise<CastSpec[]> {
  const m = store().manifest!;
  const out: CastSpec[] = [];
  for (const id of ids) {
    const c = findItem(m, "cast", id);
    if (!c) continue;
    const doc = await store()
      .readDocument(c.file)
      .catch(() => undefined);
    out.push({ id: c.id, file: c.file, height: doc === undefined ? undefined : characterHeight(doc) });
  }
  return out;
}

/** Creates a scene (the project's size and frame rate, optionally on a set with cast members placed) and opens it. */
export async function createScene(o: { name: string; duration: number; setId?: string; cast: string[] }): Promise<string> {
  const s = store();
  const m = s.manifest;
  if (!m) throw new Error("No project is open.");
  const id = uniqueId(o.name, m.scenes.map((e) => e.id));
  const file = defaultFile("scene", id);
  const set = o.setId ? await readSet(o.setId) : undefined;
  const doc = newSceneDoc(m, file, { duration: o.duration, set, cast: await castSpecs(o.cast) });
  await s.addItem("scenes", { id, name: o.name.trim(), ...(o.setId ? { set: o.setId } : {}) }, doc);
  await openDocument(file);
  useScenesUi.setState({ view: "editor" });
  toast({ kind: "success", title: `Created ${o.name.trim()}`, message: o.cast.length ? `${o.cast.length} actor${o.cast.length === 1 ? "" : "s"} on the ground${set ? `, on ${findItem(m, "sets", o.setId!)?.name}` : ""}.` : undefined });
  return id;
}

const sceneDoc = (file: string): SceneDoc => {
  const d = store().docs[file];
  if (!d) throw new Error(`${file} is not open.`);
  return d.doc as SceneDoc;
};

/** Adds cast members to an open scene as actors on the ground (one undo step). */
export async function addActors(file: string, castIds: string[]): Promise<void> {
  if (!castIds.length) return;
  const m = store().manifest!;
  const sceneEntry = itemOfFile(m, file)?.item as { set?: string } | undefined;
  const marks = sceneEntry?.set ? ((await readSet(sceneEntry.set).catch(() => undefined))?.marks ?? []) : [];
  const r = addCastActors(sceneDoc(file), file, await castSpecs(castIds), { marks });
  store().edit(file, r.doc);
  toast({ kind: "success", title: r.ids.length === 1 ? `Added ${r.ids[0]}` : `Added ${r.ids.length} actors`, message: "Drag them on the stage to place them; Alt moves them off the ground." });
}

/** Applies (or re-applies) a set to an open scene and records it in the manifest. */
export async function applySetTo(file: string, setId: string): Promise<void> {
  const set = await readSet(setId);
  const m = store().manifest!;
  const entry = itemOfFile(m, file);
  store().edit(file, applySet(sceneDoc(file), set));
  if (entry && (entry.item as { set?: string }).set !== setId) await store().updateItem("scenes", entry.item.id, { set: setId });
  toast({ kind: "success", title: `Applied ${findItem(m, "sets", setId)?.name ?? setId}`, message: "Its layers and props replace what a set brought before (ids starting with set.)." });
}

/** Removes what a set brought into an open scene and forgets the set in the manifest. */
export async function detachSet(file: string): Promise<void> {
  const m = store().manifest!;
  const entry = itemOfFile(m, file);
  store().edit(file, removeSet(sceneDoc(file)));
  if (entry && (entry.item as { set?: string }).set) await store().updateItem("scenes", entry.item.id, { set: undefined });
  toast({ title: "Set detached", message: "Its layers and props were removed from the scene." });
}

const AUDIO_EXTS = ["wav", "mp3", "ogg", "m4a", "flac"];

/**
 * Imports audio files (and `.cues.json` lip sync files named like them) into the project's
 * `audio/` folder and registers them in an open scene. Returns the ids added.
 */
export async function importAudio(file: string): Promise<string[]> {
  const s = store();
  if (!s.dir) return [];
  const picked = await s.host.pickFile({ title: "Import audio into the project", multiple: true, filters: [{ name: "Audio and lip sync cues", extensions: [...AUDIO_EXTS, "json"] }] });
  if (!picked?.length) return [];
  const audio = picked.filter((p) => AUDIO_EXTS.some((x) => p.toLowerCase().endsWith(`.${x}`)));
  const cues = picked.filter((p) => p.toLowerCase().endsWith(".cues.json"));
  if (!audio.length) {
    toast({ kind: "warning", title: "No audio picked", message: "Pick .wav, .mp3 or .ogg files (with their .cues.json lip sync files, if any)." });
    return [];
  }
  const taken = await projectFiles(s.host, s.dir, "audio", [""]);
  let doc = sceneDoc(file);
  const ids: string[] = [];
  for (const src of audio) {
    const target = audioTarget(basename(src), taken);
    taken.push(target);
    await s.host.copy(src, absolute(s.dir, target));
    forgetAudio(absolute(s.dir, target));
    const stem = basename(src).replace(/\.[a-z0-9]+$/i, "");
    const cue = cues.find((c) => basename(c).replace(/\.cues\.json$/i, "") === stem);
    let cueTarget: string | undefined;
    if (cue) {
      cueTarget = audioTarget(basename(cue), taken);
      taken.push(cueTarget);
      await s.host.copy(cue, absolute(s.dir, cueTarget));
    }
    const id = audioIdFor(basename(src), doc);
    doc = registerAudio(doc, file, id, target, cueTarget);
    ids.push(id);
  }
  store().edit(file, doc);
  toast({ kind: "success", title: ids.length === 1 ? `Imported ${ids[0]}` : `Imported ${ids.length} audio files`, message: `Copied into audio/. Add a say or sound action on the dopesheet to use ${ids.length === 1 ? "it" : "them"}.` });
  return ids;
}

/** Points a missing reference of an open scene at a project file. */
export function fixReference(file: string, ref: MissingRef, projectFile: string): void {
  store().edit(file, retargetRef(sceneDoc(file), ref, file, projectFile));
  toast({ kind: "success", title: `${ref.id} now uses ${projectFile}` });
}

/** The project files a missing reference can be pointed at. */
export async function candidatesFor(ref: MissingRef): Promise<string[]> {
  const s = store();
  if (!s.dir || !s.manifest) return [];
  if (ref.kind === "character") return s.manifest.cast.map((c) => c.file);
  if (ref.kind === "lipsync") return projectFiles(s.host, s.dir, "audio", [".cues.json"]);
  return projectFiles(s.host, s.dir, "audio", AUDIO_EXTS.map((x) => `.${x}`));
}

/** The best guess for a missing reference: a candidate with the same file name. */
export function guessFor(ref: MissingRef, candidates: string[]): string | undefined {
  const name = basename(ref.path).toLowerCase();
  return candidates.find((c) => basename(c).toLowerCase() === name);
}
