import { type LipsyncDoc, type SceneDoc, type SequenceDoc, type ToonDoc, validateScene, validateSequence, validateToon } from "@anime-studio/core";
import { blankToon, toSetupForm } from "@anime-studio/editor/doc";
import type { Host, RecentProject } from "../host";
import { basename, join } from "../host/path";
import { type DocKind, PROJECT_FOLDERS, absolute, isExternalRef, kindOfFile, manifestPath, refFrom, resolveRef } from "./paths";
import { type NewProjectOptions, newManifest } from "./project";
import { MANIFEST_FILE, type Manifest, type Problem, SET_FORMAT, type SetDoc, parseManifest, validateSet } from "./schema";

/**
 * Loading, saving and creating projects and documents through the {@link Host}. Documents are
 * written as two-space JSON with a final newline, like the engine's examples.
 */

export const toJson = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

/** Reads and parses a JSON file, with the file named in the error. */
export async function readJson(host: Host, path: string): Promise<unknown> {
  const text = await host.readText(path);
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${basename(path)} is not valid JSON: ${(e as Error).message}`);
  }
}

/** Whether a folder holds a project. */
export const isProject = (host: Host, dir: string): Promise<boolean> => host.exists(manifestPath(dir));

export async function loadManifest(host: Host, dir: string): Promise<Manifest> {
  if (!(await isProject(host, dir))) throw new Error(`No animeStudio project in ${dir} (${MANIFEST_FILE} not found).`);
  return parseManifest(await readJson(host, manifestPath(dir)));
}

export const saveManifest = (host: Host, dir: string, m: Manifest): Promise<void> => host.writeText(manifestPath(dir), toJson(m));

/** Creates a project in `dir` (made if missing; it must not hold a project already). */
export async function createProject(host: Host, dir: string, o: NewProjectOptions): Promise<Manifest> {
  if (await isProject(host, dir)) throw new Error(`${dir} already holds a project: open it instead.`);
  await host.mkdir(dir);
  for (const f of PROJECT_FOLDERS) await host.mkdir(join(dir, f));
  const m = newManifest(o);
  await saveManifest(host, dir, m);
  return m;
}

/** Validation problems of a document by kind (the engine's validators, the set schema). */
export function validateDocument(kind: DocKind, doc: unknown, file = ""): Problem[] {
  const fromIssues = (issues: { path: string; message: string; severity: "error" | "warning" }[]) => issues.map((i) => ({ file, path: i.path, message: i.message, severity: i.severity }));
  switch (kind) {
    case "character":
      return fromIssues(validateToon(doc).issues);
    case "scene":
      return fromIssues(validateScene(doc).issues);
    case "sequence":
      return fromIssues(validateSequence(doc).issues);
    case "set":
      return validateSet(doc, file).problems;
  }
}

/**
 * A document as the app edits it: characters in setup form (the character workspace drags
 * bones' `from` / `to`), others unchanged.
 */
export function prepareDocument(kind: DocKind, doc: unknown): unknown {
  if (kind === "character" && validateToon(doc).ok) return toSetupForm(doc as ToonDoc);
  return doc;
}

/** Reads a project document and prepares it for editing. */
export async function readDocument(host: Host, dir: string, file: string): Promise<{ kind: DocKind; doc: unknown }> {
  const kind = kindOfFile(file);
  if (!kind) throw new Error(`Unknown kind of document: ${file}`);
  return { kind, doc: prepareDocument(kind, await readJson(host, absolute(dir, file))) };
}

export const writeDocument = (host: Host, dir: string, file: string, doc: unknown): Promise<void> => host.writeText(absolute(dir, file), toJson(doc));

/** An empty set the size of the project. */
export function emptySet(m: Pick<Manifest, "width" | "height">): SetDoc {
  return { format: SET_FORMAT, version: 1, width: m.width, height: m.height, background: "#BDE6F5", layers: [], props: [], world: { ground: Math.round(m.height * 0.83) }, marks: [] };
}

/** An empty five-second scene the size and frame rate of the project. */
export function emptyScene(m: Pick<Manifest, "width" | "height" | "fps">): SceneDoc {
  return { format: "toon-scene", version: 1, width: m.width, height: m.height, fps: m.fps, duration: 5, background: "#BDE6F5", characters: {}, actors: [], script: [] };
}

/** A sequence of one shot of the given scene (a sequence needs at least one shot). */
export function sequenceOf(m: Manifest, sequenceFile: string, sceneId: string): SequenceDoc {
  const scene = m.scenes.find((s) => s.id === sceneId);
  if (!scene) throw new Error("A sequence needs a scene: add a scene first.");
  return { format: "toon-sequence", version: 1, width: m.width, height: m.height, fps: m.fps, scenes: { [scene.id]: refFrom(sequenceFile, scene.file) }, shots: [{ scene: scene.id }] };
}

/** A blank character (a body and a head on three bones, one idle clip). */
export const blankCharacter = (name: string): ToonDoc => blankToon(name);

/** Remembers a project at the top of the recent list (kept to `limit` entries). */
export async function rememberRecent(host: Host, entry: Omit<RecentProject, "opened">, limit = 12): Promise<RecentProject[]> {
  const list = (await host.recent()).filter((r) => r.path !== entry.path);
  const next = [{ ...entry, opened: Date.now() }, ...list].slice(0, limit);
  await host.setRecent(next);
  return next;
}

export async function forgetRecent(host: Host, path: string): Promise<RecentProject[]> {
  const next = (await host.recent()).filter((r) => r.path !== path);
  await host.setRecent(next);
  return next;
}

/**
 * Checks the whole project: every listed file exists and validates; scenes' characters and audio
 * and sequences' scenes point at files that exist; scenes validate against their characters.
 * `current` gives the open documents' unsaved state, by file.
 */
export async function checkProject(host: Host, dir: string, m: Manifest, current: Record<string, unknown> = {}): Promise<Problem[]> {
  const out: Problem[] = [];
  const load = async (file: string): Promise<unknown | undefined> => {
    if (file in current) return current[file];
    const path = absolute(dir, file);
    if (!(await host.exists(path))) {
      out.push({ file, path: "", message: "The file is missing", severity: "error" });
      return undefined;
    }
    try {
      return await readJson(host, path);
    } catch (e) {
      out.push({ file, path: "", message: (e as Error).message, severity: "error" });
      return undefined;
    }
  };
  const characters: Record<string, ToonDoc> = {};
  for (const c of m.cast) {
    const doc = await load(c.file);
    if (doc === undefined) continue;
    const problems = validateDocument("character", doc, c.file);
    out.push(...problems);
    if (!problems.some((p) => p.severity === "error")) characters[c.file] = doc as ToonDoc;
  }
  for (const s of m.sets) {
    const doc = await load(s.file);
    if (doc !== undefined) out.push(...validateDocument("set", doc, s.file));
  }
  for (const s of m.scenes) {
    const doc = await load(s.file);
    if (doc === undefined) continue;
    const scene = doc as SceneDoc;
    const byId: Record<string, ToonDoc> = {};
    let allLoaded = true;
    for (const [id, ref] of Object.entries(scene.characters ?? {})) {
      if (isExternalRef(ref)) {
        allLoaded = false;
        continue;
      }
      const target = resolveRef(s.file, ref);
      if (characters[target]) byId[id] = characters[target];
      else {
        allLoaded = false;
        if (!(target in current) && !(await host.exists(absolute(dir, target)))) out.push({ file: s.file, path: `characters.${id}`, message: `Character file not found: ${ref}`, severity: "error" });
      }
    }
    const lipsync: Record<string, LipsyncDoc> = {};
    for (const [id, ref] of Object.entries(scene.lipsync ?? {})) {
      const path = absolute(dir, resolveRef(s.file, ref));
      if (!isExternalRef(ref) && (await host.exists(path))) {
        try {
          lipsync[id] = (await readJson(host, path)) as LipsyncDoc;
        } catch {
          // Reported below as an invalid scene reference by the validator.
        }
      }
    }
    for (const key of ["audio", "lipsync"] as const) {
      for (const [id, ref] of Object.entries(scene[key] ?? {})) {
        if (!isExternalRef(ref) && !(await host.exists(absolute(dir, resolveRef(s.file, ref))))) out.push({ file: s.file, path: `${key}.${id}`, message: `File not found: ${ref}`, severity: "error" });
      }
    }
    const issues = allLoaded ? validateScene(scene, { characters: byId, lipsync }).issues : validateScene(scene).issues;
    out.push(...issues.map((i) => ({ file: s.file, path: i.path, message: i.message, severity: i.severity })));
  }
  for (const q of m.sequences) {
    const doc = await load(q.file);
    if (doc === undefined) continue;
    out.push(...validateDocument("sequence", doc, q.file));
    for (const [id, ref] of Object.entries((doc as SequenceDoc).scenes ?? {})) {
      if (isExternalRef(ref)) continue;
      const target = resolveRef(q.file, ref);
      if (!(target in current) && !(await host.exists(absolute(dir, target)))) out.push({ file: q.file, path: `scenes.${id}`, message: `Scene file not found: ${ref}`, severity: "error" });
    }
  }
  return out;
}
