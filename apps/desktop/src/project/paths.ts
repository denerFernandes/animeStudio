import { dirname, join, normalize, relative } from "../host/path";
import { MANIFEST_FILE } from "./schema";

/**
 * Where things live in a project folder, and the conversions between the three kinds of paths:
 * absolute (the host's), project-relative (the manifest's `file`) and document-relative (a
 * scene's `characters` map, a sequence's `scenes` map).
 */

/** The manifest's arrays. */
export type Collection = "cast" | "sets" | "scenes" | "sequences";
export const COLLECTIONS: Collection[] = ["cast", "sets", "scenes", "sequences"];

/** The document kinds a project holds. */
export type DocKind = "character" | "set" | "scene" | "sequence";

export const KIND_OF: Record<Collection, DocKind> = { cast: "character", sets: "set", scenes: "scene", sequences: "sequence" };
export const COLLECTION_OF: Record<DocKind, Collection> = { character: "cast", set: "sets", scene: "scenes", sequence: "sequences" };

/** Folder and file suffix per kind. */
export const LAYOUT: Record<DocKind, { dir: string; ext: string }> = {
  character: { dir: "characters", ext: ".toon.json" },
  set: { dir: "sets", ext: ".set.json" },
  scene: { dir: "scenes", ext: ".scene.json" },
  sequence: { dir: "sequences", ext: ".sequence.json" },
};

/** The project's other folders. */
export const FOLDERS = { audio: "audio", assets: "assets", renders: "renders", cache: ".animestudio" } as const;

/** Every folder a new project starts with. */
export const PROJECT_FOLDERS = [LAYOUT.character.dir, LAYOUT.set.dir, LAYOUT.scene.dir, LAYOUT.sequence.dir, FOLDERS.audio, FOLDERS.assets];

/** The default file of an item: `characters/<id>.toon.json`, … */
export const defaultFile = (kind: DocKind, id: string): string => `${LAYOUT[kind].dir}/${id}${LAYOUT[kind].ext}`;

/** The kind of a document from its file name, or `null`. */
export function kindOfFile(file: string): DocKind | null {
  for (const kind of Object.keys(LAYOUT) as DocKind[]) if (file.endsWith(LAYOUT[kind].ext)) return kind;
  return null;
}

export const manifestPath = (projectDir: string): string => join(projectDir, MANIFEST_FILE);

/** A project-relative file as an absolute path. */
export const absolute = (projectDir: string, file: string): string => join(projectDir, file);

/** An absolute path as project-relative (it must be inside the project). */
export const projectRelative = (projectDir: string, path: string): string => relative(projectDir, path);

/** A reference written in a document (relative to that document) as a project-relative file. */
export const resolveRef = (docFile: string, ref: string): string => normalize(join(dirname(docFile), ref)).replace(/^\.\//, "");

/** The reference a document at `docFile` writes for the project-relative `target`. */
export function refFrom(docFile: string, target: string): string {
  const r = relative(dirname(docFile) === "." ? "" : dirname(docFile), target);
  return r.startsWith(".") ? r : `./${r}`;
}

/** Whether a reference is a URL or an absolute path (left alone by renames). */
export const isExternalRef = (ref: string): boolean => /^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith("/");
