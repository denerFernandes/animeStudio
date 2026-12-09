import type { ToonDoc } from "@anime-studio/core";
import type { Builder } from "../../project/schema";
import type { BuildOptions, Look } from "./looks";

/** The messages between the cast workspace and its engine worker (`worker.ts`). */
export type EngineRequest =
  /** A kit build; with `still`, also a still of the result (`{ doc, svg }` instead of the doc). */
  | { op: "build"; builder: Builder; name: string; look: Look; options: BuildOptions; still?: Still }
  /** A thumbnail of a rig given as JSON text (a file as read) or as a document. */
  | ({ op: "thumb"; text?: string; doc?: ToonDoc } & Still)
  /** One turnaround row; `doc` may be left out when the worker already holds `docKey`. */
  | { op: "row"; docKey: string; doc?: ToonDoc; views: string[]; emotion: string | null; width: number; height: number }
  /** A file to import as a character (`imports.ts`). */
  | { op: "import"; fileName: string; bytes: Uint8Array; name: string };

/** The size of a still and the pose controls set for it (`{ view: "front", emotion: "happy" }`). */
export interface Still {
  width: number;
  height: number;
  pose?: Record<string, string>;
}

export type EngineResponse = { id: number; ok: true; value: unknown } | { id: number; ok: false; error: string; missingDoc?: boolean };

/** The worker no longer holds the document of a `row` request: send it again with the doc. */
export const MISSING_DOC = "missing-doc";
