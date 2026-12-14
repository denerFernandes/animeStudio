import { z } from "zod";
import { unknownKeyLight } from "../lighting";
import { compileRig } from "../rig";
import { checksDocIssues } from "../check";
import { compileScene, type SceneAssets, SceneError } from "../scene";
import { MigrationError, migrateDocument } from "./migrate";
import { type SceneDoc, SceneSchema, type SequenceDoc, SequenceSchema, type ToonDoc, ToonSchema } from "./schema";

export interface Issue {
  /** JSON path of the problem, e.g. `parts[3].bone`. */
  path: string;
  message: string;
  severity: "error" | "warning";
}

export type ValidationResult<T> = { ok: true; value: T; issues: Issue[] } | { ok: false; issues: Issue[] };

function formatPath(path: PropertyKey[]): string {
  return path.reduce<string>((acc, seg) => {
    if (typeof seg === "number") return `${acc}[${seg}]`;
    return acc ? `${acc}.${String(seg)}` : String(seg);
  }, "");
}

function zodIssues(error: z.ZodError): Issue[] {
  return error.issues.map((i) => ({ path: formatPath(i.path) || "(root)", message: i.message, severity: "error" as const }));
}

function paletteWarnings(doc: ToonDoc): Issue[] {
  const palette = doc.palette ?? {};
  const issues: Issue[] = [];
  const scan = (text: string | undefined, path: string) => {
    if (!text) return;
    for (const m of text.matchAll(/palette\(\s*([\w-]+)\s*\)/g)) {
      if (!(m[1] in palette)) issues.push({ path, message: `unknown palette color "${m[1]}"`, severity: "warning" });
    }
  };
  scan(doc.defs, "defs");
  for (const [k, v] of Object.entries(doc.art ?? {})) scan(v, `art.${k}`);
  doc.parts.forEach((p, i) => scan(JSON.stringify(p), `parts[${i}]`));
  return issues;
}

/**
 * Brings an older document up to the current format version (see `migrateDocument`): the migrated
 * input and a warning naming the steps, or a failed result for a version this release cannot read.
 */
function migrated(input: unknown): { input: unknown; issues: Issue[] } | { ok: false; issues: Issue[] } {
  try {
    const m = migrateDocument(input);
    const issues: Issue[] = m.steps.length
      ? [{ path: "version", message: `migrated from version ${m.from} to ${m.to} (${m.steps.join("; ")}); \`toon migrate\` rewrites the file`, severity: "warning" }]
      : [];
    return { input: m.doc, issues };
  } catch (e) {
    if (e instanceof MigrationError) return { ok: false, issues: [{ path: "version", message: e.message, severity: "error" }] };
    throw e;
  }
}

/**
 * Validates a character document: schema, references, hierarchy and compilability.
 * Error messages are written to be actionable by humans and AI agents alike.
 */
export function validateToon(input: unknown): ValidationResult<ToonDoc> {
  const m = migrated(input);
  if ("ok" in m) return m;
  const parsed = ToonSchema.safeParse(m.input);
  if (!parsed.success) return { ok: false, issues: zodIssues(parsed.error) };
  const issues = [...m.issues, ...paletteWarnings(parsed.data)];
  try {
    compileRig(parsed.data);
  } catch (e) {
    const err = e as Error & { path?: string };
    return { ok: false, issues: [...issues, { path: err.path ?? "(root)", message: err.message, severity: "error" }] };
  }
  return { ok: true, value: parsed.data, issues };
}

/** Validates a scene document. When assets are given, the whole scene is compiled. */
export function validateScene(input: unknown, assets?: SceneAssets): ValidationResult<SceneDoc> {
  const m = migrated(input);
  if ("ok" in m) return m;
  const parsed = SceneSchema.safeParse(m.input);
  if (!parsed.success) return { ok: false, issues: zodIssues(parsed.error) };
  const issues: Issue[] = [...m.issues];
  const doc = parsed.data;
  for (const [i, a] of (doc.actors ?? []).entries()) {
    if (!(a.character in doc.characters)) {
      issues.push({ path: `actors[${i}].character`, message: `"${a.character}" is not declared in "characters"`, severity: "error" });
    }
  }
  for (const c of checksDocIssues(doc, assets?.characters as never)) issues.push({ path: c.path, message: c.message, severity: "error" });
  const keyLight = unknownKeyLight(doc.lighting);
  if (keyLight) issues.push({ path: "lighting.shading.light", message: keyLight, severity: "error" });
  if (issues.some((i) => i.severity === "error")) return { ok: false, issues };
  if (assets) {
    try {
      const compiled = compileScene(doc, assets);
      for (const w of compiled.warnings ?? []) issues.push({ path: w.path, message: w.message, severity: "warning" });
    } catch (e) {
      // Every script error (one per action), each at its own path, the message without the path.
      if (e instanceof SceneError) return { ok: false, issues: e.problems.map((p) => ({ path: p.path, message: p.message, severity: "error" as const })) };
      const err = e as Error & { path?: string };
      return { ok: false, issues: [{ path: err.path ?? "(root)", message: err.message, severity: "error" }] };
    }
  }
  return { ok: true, value: doc, issues };
}

/** Validates a sequence document (shots must reference declared scenes). */
export function validateSequence(input: unknown): ValidationResult<SequenceDoc> {
  const m = migrated(input);
  if ("ok" in m) return m;
  const parsed = SequenceSchema.safeParse(m.input);
  if (!parsed.success) return { ok: false, issues: zodIssues(parsed.error) };
  const issues: Issue[] = [...m.issues];
  parsed.data.shots.forEach((shot, i) => {
    if (!(shot.scene in parsed.data.scenes)) {
      issues.push({ path: `shots[${i}].scene`, message: `"${shot.scene}" is not declared in "scenes"`, severity: "error" });
    }
  });
  return issues.some((i) => i.severity === "error") ? { ok: false, issues } : { ok: true, value: parsed.data, issues };
}

/** Parses and validates, throwing a readable error listing every issue. */
export function parseToon(input: unknown): ToonDoc {
  const r = validateToon(input);
  if (!r.ok) throw new Error(`Invalid toon document:\n${r.issues.map((i) => `  - ${i.path}: ${i.message}`).join("\n")}`);
  return r.value;
}

export function parseScene(input: unknown, assets?: SceneAssets): SceneDoc {
  const r = validateScene(input, assets);
  if (!r.ok) throw new Error(`Invalid scene document:\n${r.issues.map((i) => `  - ${i.path}: ${i.message}`).join("\n")}`);
  return r.value;
}

/** JSON Schemas (draft 2020-12) for editors and LLM structured output. */
export function jsonSchemas(): { toon: unknown; scene: unknown; sequence: unknown } {
  return {
    toon: z.toJSONSchema(ToonSchema, { io: "input", unrepresentable: "any" }),
    scene: z.toJSONSchema(SceneSchema, { io: "input", unrepresentable: "any" }),
    sequence: z.toJSONSchema(SequenceSchema, { io: "input", unrepresentable: "any" }),
  };
}
