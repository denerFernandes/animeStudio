import { type SceneDoc, type ToonDoc, compileRig, rigBounds, validateToon } from "@anime-studio/core";
import { type LoadedAudio, type SceneFileReader, type SceneFiles, decodeAudio, loadSceneAssets } from "@anime-studio/editor/scene-assets";
import type { Host } from "../../host";
import { readJson } from "../../project/io";
import { absolute } from "../../project/paths";
import { projectFileOf } from "./model";

/**
 * Loading what a scene refers to from the project folder through the {@link Host}: characters
 * (an open character document's current state wins over its file, so edits in the Character
 * workspace show up in the scene at once), lip sync cues, and audio decoded with Web Audio
 * (decoded once per file and kept in a cache).
 */

/** Decoded audio by absolute path (decoding is the slow part; files change only by import). */
const audioCache = new Map<string, Promise<LoadedAudio>>();

/** Forgets a decoded audio file (after it was replaced on disk). */
export const forgetAudio = (path: string): void => void audioCache.delete(path);

export interface ProjectSource {
  host: Host;
  dir: string;
  /** Open documents' current content by project-relative file. */
  open: Record<string, unknown>;
}

/** A reader for the scene's references from the project folder (missing files resolve to `undefined`). */
export function projectReader(src: ProjectSource, sceneFile: string): SceneFileReader {
  const path = (ref: string): { file: string | null; abs: string } => {
    const file = projectFileOf(sceneFile, ref);
    return { file, abs: file === null ? ref : absolute(src.dir, file) };
  };
  const json = async (ref: string): Promise<unknown | undefined> => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(ref)) return undefined; // URLs are not fetched by the app.
    const p = path(ref);
    if (p.file !== null && p.file in src.open) return src.open[p.file];
    if (!(await src.host.exists(p.abs))) return undefined;
    return readJson(src.host, p.abs);
  };
  return {
    character: (_id, ref) => json(ref),
    lipsync: (_id, ref) => json(ref),
    audio: async (_id, ref) => {
      if (/^[a-z][a-z0-9+.-]*:/i.test(ref)) return undefined;
      const { abs } = path(ref);
      if (!(await src.host.exists(abs))) {
        audioCache.delete(abs);
        return undefined;
      }
      let job = audioCache.get(abs);
      if (!job) {
        job = src.host.readBytes(abs).then((bytes) => decodeAudio(bytes.slice().buffer));
        audioCache.set(abs, job);
        job.catch(() => audioCache.delete(abs));
      }
      return job;
    },
  };
}

/** Loads every file a scene refers to from the project. */
export const loadProjectSceneFiles = (src: ProjectSource, sceneFile: string, doc: SceneDoc): Promise<SceneFiles> => loadSceneAssets(doc, projectReader(src, sceneFile));

/** The project-relative files a scene depends on (to reload when one of them changes). */
export function sceneDependencies(doc: SceneDoc, sceneFile: string): string[] {
  const out: string[] = [];
  for (const map of [doc.characters, doc.lipsync, doc.audio]) for (const ref of Object.values(map ?? {})) {
    const f = projectFileOf(sceneFile, ref);
    if (f !== null) out.push(f);
  }
  return out;
}

/** A character's height in its own units (what {@link scaleFor} sizes by), or `undefined` when it cannot be compiled. */
export function characterHeight(doc: unknown): number | undefined {
  const r = validateToon(doc);
  if (!r.ok) return undefined;
  try {
    const b = rigBounds(compileRig(r.value as ToonDoc));
    const h = b[3] - b[1];
    return Number.isFinite(h) && h > 0 ? h : undefined;
  } catch {
    return undefined;
  }
}

/** Files in a project folder with one of the extensions (project-relative, sorted), for pickers. */
export async function projectFiles(host: Host, dir: string, folder: string, exts: string[]): Promise<string[]> {
  const out: string[] = [];
  const walk = async (rel: string, depth: number) => {
    const entries = await host.list(absolute(dir, rel)).catch(() => []);
    for (const e of entries) {
      const r = `${rel}/${e.name}`;
      if (e.dir) {
        if (depth < 3) await walk(r, depth + 1);
      } else if (exts.some((x) => e.name.toLowerCase().endsWith(x))) out.push(r);
    }
  };
  await walk(folder, 0);
  return out.sort();
}
