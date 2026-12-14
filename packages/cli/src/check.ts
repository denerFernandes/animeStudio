/**
 * `toon check` and `toon sheet`: a scene or a sequence checked on its evaluated frames, and a
 * contact sheet with its review rubric.
 */
import { dirname, resolve } from "node:path";
import { type CheckIgnore, type CheckOptions, type CheckReport, type ContactSheet, type ContactSheetOptions, type SceneDoc, type SequenceDoc, contactSheet, checkScene } from "@anime-studio/core";
import { prepareScene } from "@anime-studio/rigid";
import { loadSceneAssets, readJson } from "./load";

export interface FileCheck {
  /** The scene's id in the sequence, or its file name. */
  scene: string;
  file: string;
  report: CheckReport;
}

/**
 * Checks a scene, or every scene a sequence uses (each over the span its shots show of it).
 * `from` / `to` are on the scene's clock for a scene, on the film's for a sequence.
 */
export async function checkDocument(path: string, opts: CheckOptions = {}): Promise<FileCheck[]> {
  const doc = readJson(path) as { format?: string };
  if (doc.format === "toon-sequence") {
    const seq = doc as SequenceDoc;
    const base = dirname(resolve(path));
    // The span of each scene the film shows (scene time), clipped to from / to on the film's clock.
    let t = 0;
    const used = new Map<string, [number, number]>();
    for (const shot of seq.shots as { scene: string; from?: number; duration?: number; speed?: number }[]) {
      const speed = shot.speed ?? 1;
      const from = shot.from ?? 0;
      const d = shot.duration ?? Infinity;
      const a = Math.max(t, opts.from ?? 0), b = Math.min(t + d, opts.to ?? Infinity);
      if (b > a) {
        const s0 = from + (a - t) * speed, s1 = from + (b - t) * speed;
        const span = used.get(shot.scene);
        used.set(shot.scene, span ? [Math.min(span[0], s0), Math.max(span[1], s1)] : [s0, s1]);
      }
      t += Number.isFinite(d) ? d : 0;
    }
    const out: FileCheck[] = [];
    for (const [id, [s0, s1]] of used) {
      const file = resolve(base, seq.scenes[id]);
      const sceneDoc = readJson(file) as SceneDoc;
      const scene = await prepareScene(sceneDoc, loadSceneAssets(file, sceneDoc));
      out.push({ scene: id, file, report: checkScene(scene, { ...opts, from: s0, to: Number.isFinite(s1) ? s1 : undefined }) });
    }
    return out;
  }
  const sceneDoc = doc as SceneDoc;
  const scene = await prepareScene(sceneDoc, loadSceneAssets(path, sceneDoc));
  return [{ scene: path.split("/").pop() ?? path, file: resolve(path), report: checkScene(scene, opts) }];
}

/** Parses `--ignore code` / `--ignore code:actor` / `--ignore code:actor:from-to`. */
export function parseIgnore(v: string): CheckIgnore {
  const [code, actor, span] = v.split(":");
  if (!actor && !span) return code;
  const [from, to] = (span ?? "").split("-").map((x) => (x === "" ? undefined : Number(x)));
  return { code, ...(actor ? { actor } : {}), ...(from !== undefined && Number.isFinite(from) ? { from } : {}), ...(to !== undefined && Number.isFinite(to) ? { to } : {}) };
}

/** A contact sheet of a scene. */
export async function sheetOf(path: string, opts: ContactSheetOptions = {}): Promise<ContactSheet> {
  const sceneDoc = readJson(path) as SceneDoc;
  if ((sceneDoc as { format?: string }).format !== "toon-scene") throw new Error("toon sheet takes a scene (for a sequence, run it on each scene)");
  return contactSheet(await prepareScene(sceneDoc, loadSceneAssets(path, sceneDoc)), opts);
}
