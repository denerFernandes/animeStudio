import {
  type CompiledScene,
  type CompiledSequence,
  type LipsyncDoc,
  type RenderFrame,
  type SceneAssets,
  type SceneDoc,
  type SequenceDoc,
  type ToonDoc,
  compileScene,
  compileSequence,
  evaluateScene,
  evaluateSequence,
  sequenceAudio,
  validateScene,
  validateSequence,
} from "@anime-studio/core";
import type { Host } from "../host";
import { join } from "../host/path";
import { readJson } from "../project/io";
import { isExternalRef, resolveRef } from "../project/paths";
import type { MixClip } from "./mix";

/**
 * Loading a project's scenes and sequences for playback and rendering, shared by the sequence and
 * export workspaces (which never import each other): a scene with the characters, lip sync and
 * audio it refers to (paths relative to the scene, resolved in the project), compiled and with its
 * rigid bodies baked; a sequence with its scenes. Documents open in the app are read from the
 * project store (unsaved edits included), the others from disk; results are cached by the
 * documents' identity and the project's revision.
 */

/** Where documents come from. */
export interface ProjectSource {
  host: Host;
  /** The project folder. */
  dir: string;
  /** An open document's current content by project-relative file (`undefined`: not open). */
  open(file: string): unknown;
  /** The project's revision (bumped by every write): files on disk are read again when it changes. */
  revision: number;
}

/** A scene ready to evaluate. */
export interface LoadedScene {
  file: string;
  doc: SceneDoc;
  assets: SceneAssets;
  compiled: CompiledScene;
  /** Things that work but differ from a full render (rigid bodies that could not be simulated). */
  warnings: string[];
}

/** Something that can be rendered frame by frame (a scene or a sequence). */
export interface Evaluable {
  kind: "scene" | "sequence";
  file: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  frameAt(t: number): RenderFrame;
  /** The audio on the timeline, `src` as absolute paths of the host. */
  audio: MixClip[];
  warnings: string[];
}

// Cached reads ---------------------------------------------------------------------------------

const diskCache = new Map<string, { revision: number; value: Promise<unknown> }>();

/** A JSON file of the host, read once per project revision. */
function readCached(src: ProjectSource, path: string): Promise<unknown> {
  const hit = diskCache.get(path);
  if (hit && hit.revision === src.revision) return hit.value;
  const value = readJson(src.host, path);
  value.catch(() => diskCache.delete(path));
  diskCache.set(path, { revision: src.revision, value });
  return value;
}

/** A project document's current content: the open one, else the file. */
export function projectDoc(src: ProjectSource, file: string): Promise<unknown> {
  const open = src.open(file);
  return open !== undefined ? Promise.resolve(open) : readCached(src, join(src.dir, file));
}

/** A reference written in a document at `docFile` (project-relative) as an absolute host path. */
export function absoluteRef(src: Pick<ProjectSource, "dir">, docFile: string, ref: string): string {
  if (isExternalRef(ref)) return ref;
  return join(src.dir, resolveRef(docFile, ref));
}

/** A reference as a project-relative file (`null` for URLs and absolute paths). */
const projectFileOf = (docFile: string, ref: string): string | null => (isExternalRef(ref) ? null : resolveRef(docFile, ref));

// Scenes ---------------------------------------------------------------------------------------

/** Whether a scene has props simulated as rigid bodies. */
export const hasBodies = (doc: SceneDoc): boolean => (doc.props ?? []).some((p) => !!(p as { body?: unknown }).body);

/** A scene without its speech (no lip sync, no voice audio): what a `muteSpeech` shot shows. */
export const mutedScene = (doc: SceneDoc): SceneDoc => ({ ...doc, script: (doc.script ?? []).filter((a) => a.action !== "say") });

let rigid: Promise<typeof import("@anime-studio/rigid")> | null = null;

/** Compiles a scene and bakes its rigid bodies (the rigid-body engine is loaded on first use). */
export async function prepareScene(doc: SceneDoc, assets: SceneAssets): Promise<{ compiled: CompiledScene; warnings: string[] }> {
  const compiled = compileScene(doc, assets);
  if (!hasBodies(doc)) return { compiled, warnings: [] };
  try {
    rigid ??= import("@anime-studio/rigid");
    const r = await rigid;
    return { compiled: await r.bakeRigidBodies(compiled), warnings: [] };
  } catch (e) {
    rigid = null;
    return { compiled, warnings: [`Rigid bodies are not simulated (${e instanceof Error ? e.message : String(e)}): props with a body stay where they are placed.`] };
  }
}

const sceneCache = new Map<string, { deps: unknown[]; value: Promise<LoadedScene> }>();
const sameDeps = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Loads a scene's characters and lip sync (the audio is decoded separately, by the players). */
async function sceneAssets(src: ProjectSource, file: string, doc: SceneDoc): Promise<{ assets: SceneAssets; deps: unknown[] }> {
  const deps: unknown[] = [];
  const characters: Record<string, ToonDoc> = {};
  for (const [id, ref] of Object.entries(doc.characters ?? {})) {
    const f = projectFileOf(file, ref);
    const value = f ? await projectDoc(src, f) : await readCached(src, ref);
    deps.push(value);
    characters[id] = value as ToonDoc;
  }
  const lipsync: Record<string, LipsyncDoc> = {};
  for (const [id, ref] of Object.entries(doc.lipsync ?? {})) {
    const value = await readCached(src, absoluteRef(src, file, ref));
    deps.push(value);
    lipsync[id] = value as LipsyncDoc;
  }
  return { assets: { characters, lipsync }, deps };
}

/**
 * A scene of the project, compiled (`mute`: without its speech), with its audio paths made
 * absolute. Cached while the scene, its characters and lip sync files are the same objects.
 * Rejects with a readable message when a file is missing or the scene is invalid.
 */
export async function loadScene(src: ProjectSource, file: string, o: { mute?: boolean } = {}): Promise<LoadedScene> {
  const raw = await projectDoc(src, file);
  const v = validateScene(raw);
  if (!v.ok) throw new Error(`${file}: ${v.issues.filter((i) => i.severity === "error").map((i) => `${i.path}: ${i.message}`).slice(0, 3).join("; ")}`);
  const base = v.value;
  let a: { assets: SceneAssets; deps: unknown[] };
  try {
    a = await sceneAssets(src, file, base);
  } catch (e) {
    throw new Error(`${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
  const key = `${file}\u0000${o.mute ? "mute" : ""}`;
  const deps = [raw, ...a.deps];
  const hit = sceneCache.get(key);
  if (hit && sameDeps(hit.deps, deps)) return hit.value;
  const value = (async (): Promise<LoadedScene> => {
    const doc = o.mute ? mutedScene(base) : base;
    let prepared: { compiled: CompiledScene; warnings: string[] };
    try {
      prepared = await prepareScene(doc, a.assets);
    } catch (e) {
      throw new Error(`${file}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const compiled = prepared.compiled;
    // Audio paths are relative to the scene: make them the host's.
    compiled.audio = compiled.audio.map((ev) => ({ ...ev, src: absoluteRef(src, file, ev.src) }));
    return { file, doc, assets: a.assets, compiled, warnings: prepared.warnings };
  })();
  value.catch(() => sceneCache.delete(key));
  sceneCache.set(key, { deps, value });
  return value;
}

// Sequences ------------------------------------------------------------------------------------

/** The scenes a sequence uses, loaded (or the reason they could not be), by scene id; muted variants under `<id>\u0000mute`. */
export type SequenceScenes = Record<string, { scene: LoadedScene } | { error: string }>;

const muteKey = (id: string) => `${id}\u0000mute`;

/** Loads every scene a sequence's shots use (and the muted variants `muteSpeech` shots need). */
export async function loadSequenceScenes(src: ProjectSource, seqFile: string, doc: SequenceDoc): Promise<SequenceScenes> {
  const out: SequenceScenes = {};
  const needs = new Map<string, { id: string; mute: boolean }>();
  for (const s of doc.shots) {
    needs.set(s.scene, { id: s.scene, mute: false });
    if (s.muteSpeech) needs.set(muteKey(s.scene), { id: s.scene, mute: true });
  }
  await Promise.all(
    [...needs].map(async ([key, n]) => {
      const ref = doc.scenes[n.id];
      if (ref === undefined) return void (out[key] = { error: `"${n.id}" is not declared in "scenes"` });
      const file = projectFileOf(seqFile, ref);
      if (!file) return void (out[key] = { error: `${ref}: scenes outside the project are not supported here` });
      try {
        out[key] = { scene: await loadScene(src, file, { mute: n.mute }) };
      } catch (e) {
        out[key] = { error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
  return out;
}

/** The length of each scene a sequence uses (for the timeline), when loaded. */
export const sceneDurations = (scenes: SequenceScenes): Record<string, number> =>
  Object.fromEntries(Object.entries(scenes).flatMap(([k, v]) => ("scene" in v && !k.includes("\u0000") ? [[k, v.scene.compiled.duration]] : [])));

/**
 * Compiles a sequence over loaded scenes (cheap: the scenes are already compiled). Muted shots use
 * the muted variants (as `compileSequence` would, with the rigid bodies baked too). Throws when a
 * scene is missing or the document is invalid.
 */
export function buildSequence(doc: SequenceDoc, scenes: SequenceScenes): CompiledSequence {
  const v = validateSequence(doc);
  if (!v.ok) throw new Error(v.issues.filter((i) => i.severity === "error").map((i) => `${i.path}: ${i.message}`).slice(0, 3).join("; "));
  const compiled: Record<string, CompiledScene> = {};
  const map: Record<string, string> = { ...doc.scenes };
  const shots = doc.shots.map((s) => {
    const key = s.muteSpeech ? muteKey(s.scene) : s.scene;
    const entry = scenes[key];
    if (!entry) throw new Error(`Scene "${s.scene}" is not loaded yet`);
    if ("error" in entry) throw new Error(entry.error);
    compiled[key] = entry.scene.compiled;
    if (s.muteSpeech) map[key] = doc.scenes[s.scene];
    // The muted variant is already muted: no second pass in compileSequence.
    return s.muteSpeech ? { ...s, scene: key, muteSpeech: undefined } : s;
  });
  const seq = compileSequence({ ...doc, scenes: map, shots }, { scenes: compiled });
  return { ...seq, doc };
}

/** Warnings of the scenes a sequence uses (deduplicated). */
export const sequenceWarnings = (scenes: SequenceScenes): string[] => [...new Set(Object.values(scenes).flatMap((v) => ("scene" in v ? v.scene.warnings : [])))];

/** A scene or sequence of the project ready to render frame by frame, with its audio. */
export async function loadEvaluable(src: ProjectSource, file: string): Promise<Evaluable> {
  if (file.endsWith(".sequence.json")) {
    const raw = await projectDoc(src, file);
    const v = validateSequence(raw);
    if (!v.ok) throw new Error(`${file}: ${v.issues.filter((i) => i.severity === "error").map((i) => `${i.path}: ${i.message}`).slice(0, 3).join("; ")}`);
    const scenes = await loadSequenceScenes(src, file, v.value);
    const seq = buildSequence(v.value, scenes);
    return {
      kind: "sequence",
      file,
      width: seq.width,
      height: seq.height,
      fps: seq.fps,
      duration: seq.duration,
      frameAt: (t) => evaluateSequence(seq, t),
      audio: sequenceAudio(seq),
      warnings: sequenceWarnings(scenes),
    };
  }
  const s = await loadScene(src, file);
  return {
    kind: "scene",
    file,
    width: s.compiled.width,
    height: s.compiled.height,
    fps: s.compiled.fps,
    duration: s.compiled.duration,
    frameAt: (t) => evaluateScene(s.compiled, t),
    audio: s.compiled.audio,
    warnings: s.warnings,
  };
}
