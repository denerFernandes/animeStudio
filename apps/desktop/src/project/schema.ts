import { LayerSchema, LightingSchema, PropSchema, SceneSchema } from "@anime-studio/core";
import { z } from "zod";

/**
 * The project formats (see `apps/desktop/ARCHITECTURE.md`, "Project format"): the manifest
 * `project.animestudio.json` and the set documents `sets/<id>.set.json`. The engine's own
 * documents (characters, scenes, sequences) are validated by `@anime-studio/core`.
 *
 * Unknown fields of the manifest and its entries are kept (`looseObject`), so a newer app's
 * additions survive a round trip through an older one.
 */

export const MANIFEST_FILE = "project.animestudio.json";
export const PROJECT_FORMAT = "animestudio-project";
export const SET_FORMAT = "animestudio-set";

/** Ids: lowercase letters, digits and dashes, starting with a letter or a digit. */
export const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
export const IdSchema = z.string().regex(ID_PATTERN, "Use lowercase letters, digits and dashes, starting with a letter or a digit");

/** The kit builders a cast member can come from. */
export const BUILDERS = ["cartoon", "human", "animal", "bird", "blob", "livingProp"] as const;
export type Builder = (typeof BUILDERS)[number];

const RelPathSchema = z
  .string()
  .min(1, "A file path is required")
  .refine((p) => !p.startsWith("/") && !/^[A-Za-z]:/.test(p) && !p.split(/[\\/]/).includes(".."), "Must be a path inside the project folder");

export const CastMemberSchema = z.looseObject({
  id: IdSchema,
  name: z.string().min(1, "A name is required"),
  file: RelPathSchema,
  role: z.string().optional(),
  notes: z.string().optional(),
  tags: z.array(z.string()).optional(),
  /** Present while the character still comes from a kit builder (its look edited as a form). */
  source: z
    .looseObject({
      builder: z.enum(BUILDERS),
      look: z.record(z.string(), z.unknown()),
      options: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
});

export const SetEntrySchema = z.looseObject({ id: IdSchema, name: z.string().min(1, "A name is required"), file: RelPathSchema });
export const SceneEntrySchema = z.looseObject({ id: IdSchema, name: z.string().min(1, "A name is required"), file: RelPathSchema, set: IdSchema.optional() });
export const SequenceEntrySchema = z.looseObject({ id: IdSchema, name: z.string().min(1, "A name is required"), file: RelPathSchema });

function uniqueIds(list: { id: string }[], ctx: z.RefinementCtx, key: string) {
  const seen = new Set<string>();
  list.forEach((e, i) => {
    if (seen.has(e.id)) ctx.addIssue({ code: "custom", path: [key, i, "id"], message: `Duplicate id "${e.id}"` });
    seen.add(e.id);
  });
}

export const ManifestSchema = z
  .looseObject({
    format: z.literal(PROJECT_FORMAT, { message: `Not an animeStudio project (format must be "${PROJECT_FORMAT}")` }),
    version: z.literal(1, { message: "This project was made by a newer animeStudio: update the app to open it" }),
    name: z.string().min(1, "The project needs a name"),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    fps: z.number().positive(),
    cast: z.array(CastMemberSchema),
    sets: z.array(SetEntrySchema),
    scenes: z.array(SceneEntrySchema),
    sequences: z.array(SequenceEntrySchema),
  })
  .superRefine((m, ctx) => {
    uniqueIds(m.cast, ctx, "cast");
    uniqueIds(m.sets, ctx, "sets");
    uniqueIds(m.scenes, ctx, "scenes");
    uniqueIds(m.sequences, ctx, "sequences");
  });

export const MarkSchema = z.strictObject({ id: z.string().min(1), x: z.number(), y: z.number() });

export const SetDocSchema = z.looseObject({
  format: z.literal(SET_FORMAT, { message: `Not a set (format must be "${SET_FORMAT}")` }),
  version: z.literal(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  background: z.string().optional(),
  layers: z.array(LayerSchema),
  props: z.array(PropSchema),
  world: SceneSchema.shape.world,
  lighting: LightingSchema.optional(),
  camera: SceneSchema.shape.camera,
  marks: z.array(MarkSchema).optional(),
});

export type CastMember = z.infer<typeof CastMemberSchema>;
export type SetEntry = z.infer<typeof SetEntrySchema>;
export type SceneEntry = z.infer<typeof SceneEntrySchema>;
export type SequenceEntry = z.infer<typeof SequenceEntrySchema>;
export type Manifest = z.infer<typeof ManifestSchema>;
export type SetDoc = z.infer<typeof SetDocSchema>;
export type Mark = z.infer<typeof MarkSchema>;

/** A problem found in a document: where, and what to do about it. */
export interface Problem {
  /** The file (relative to the project), or "" for the manifest itself. */
  file: string;
  /** Dotted path inside the document, "" for the whole file. */
  path: string;
  message: string;
  severity: "error" | "warning";
}

/** A zod error as problems with readable paths ("cast.2.id"). */
export function zodProblems(error: z.ZodError, file: string): Problem[] {
  return error.issues.map((i) => ({ file, path: i.path.map(String).join("."), message: i.message, severity: "error" as const }));
}

/** Parses a manifest, or throws an `Error` listing what is wrong. */
export function parseManifest(input: unknown): Manifest {
  const r = ManifestSchema.safeParse(input);
  if (r.success) return r.data;
  throw new Error(`Invalid project file:\n${zodProblems(r.error, MANIFEST_FILE).slice(0, 8).map((p) => `${p.path || "(root)"}: ${p.message}`).join("\n")}`);
}

/** Validates a set document. */
export function validateSet(input: unknown, file = ""): { ok: true; value: SetDoc; problems: Problem[] } | { ok: false; problems: Problem[] } {
  const r = SetDocSchema.safeParse(input);
  return r.success ? { ok: true, value: r.data, problems: [] } : { ok: false, problems: zodProblems(r.error, file) };
}
