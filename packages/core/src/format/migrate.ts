/**
 * Format migrations: a document written for an earlier format `version` is brought up to the
 * version this release reads, step by step, before it is validated. A document written for a newer
 * version than this release knows is refused with a message saying so.
 *
 * Every format is at version 1 today, so the registry is empty; a breaking change to a format adds
 * its next version here together with the step that rewrites version N documents to N + 1.
 */

export type DocumentFormat = "toon" | "toon-scene" | "toon-sequence";

/** The `version` of each format that this release reads and writes. */
export const FORMAT_VERSIONS: Readonly<Record<DocumentFormat, number>> = { toon: 1, "toon-scene": 1, "toon-sequence": 1 };

/** One step: rewrites a document of version `from` to version `from + 1`. */
export interface Migration {
  format: DocumentFormat;
  from: number;
  /** What changed, for `toon migrate` and the report. */
  describe: string;
  up(doc: Record<string, unknown>): Record<string, unknown>;
}

/** The migrations shipped with this release, in no particular order. */
export const MIGRATIONS: readonly Migration[] = [];

export interface MigrationResult {
  /** The migrated document (the input itself when nothing had to change). */
  doc: unknown;
  format?: DocumentFormat;
  from?: number;
  to?: number;
  /** The `describe` of every step applied, oldest first. */
  steps: string[];
}

export class MigrationError extends Error {
  readonly path = "version";
}

const isFormat = (f: unknown): f is DocumentFormat => f === "toon" || f === "toon-scene" || f === "toon-sequence";

/**
 * Brings a document up to the current version of its format. Documents that are not objects, have
 * no known `format` or no integer `version` are returned as they are (validation reports them).
 * Throws a `MigrationError` for a version newer than this release reads, or older than any
 * migration reaches. The input is never modified: steps work on a copy.
 */
export function migrateDocument(input: unknown, migrations: readonly Migration[] = MIGRATIONS, versions: Readonly<Record<DocumentFormat, number>> = FORMAT_VERSIONS): MigrationResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { doc: input, steps: [] };
  const format = (input as { format?: unknown }).format;
  const version = (input as { version?: unknown }).version;
  if (!isFormat(format) || typeof version !== "number" || !Number.isInteger(version)) return { doc: input, steps: [] };
  const current = versions[format];
  if (version > current) {
    throw new MigrationError(`this ${format} document is version ${version}, written for a newer animeStudio; this release reads up to version ${current}. Update the @anime-studio packages.`);
  }
  if (version === current) return { doc: input, format, from: version, to: version, steps: [] };
  let doc = structuredClone(input) as Record<string, unknown>;
  const steps: string[] = [];
  for (let v = version; v < current; v++) {
    const step = migrations.find((m) => m.format === format && m.from === v);
    if (!step) throw new MigrationError(`no migration from ${format} version ${v} to ${v + 1}: this release cannot read version ${version} documents.`);
    doc = { ...step.up(doc), version: v + 1 };
    steps.push(step.describe);
  }
  return { doc, format, from: version, to: current, steps };
}
