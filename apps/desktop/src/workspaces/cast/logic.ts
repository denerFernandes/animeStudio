import type { SceneDoc } from "@anime-studio/core";
import { isExternalRef, resolveRef } from "../../project/paths";
import type { Builder, CastMember, Manifest, SceneEntry } from "../../project/schema";

/**
 * Pure logic of the cast workspace (unit tested): searching, filtering and sorting the cast, the
 * scenes that use a character, tags and roles.
 */

export type CastSort = "manual" | "name" | "role" | "kind";
export const SORTS: { value: CastSort; label: string }[] = [
  { value: "manual", label: "Manual order" },
  { value: "name", label: "Name" },
  { value: "role", label: "Role" },
  { value: "kind", label: "Kind" },
];

/** The usual roles (any text is allowed; these are offered first). */
export const ROLES = ["lead", "supporting", "background", "extra"] as const;

export interface CastFilter {
  /** Free text; `tag:x`, `role:x`, `kind:x` (builder or "rig") narrow further. */
  query: string;
  /** Only members with this role ("" any). */
  role: string;
  /** Only members with every one of these tags. */
  tags: string[];
}

export const EMPTY_FILTER: CastFilter = { query: "", role: "", tags: [] };

/** What a member is made from: a kit builder, or a hand-edited rig. */
export const kindOf = (m: CastMember): Builder | "rig" => m.source?.builder ?? "rig";

const norm = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** The query split into free words and `key:value` terms. */
export function parseQuery(q: string): { words: string[]; terms: { key: "tag" | "role" | "kind"; value: string }[] } {
  const words: string[] = [];
  const terms: { key: "tag" | "role" | "kind"; value: string }[] = [];
  for (const raw of q.trim().split(/\s+/).filter(Boolean)) {
    const m = /^(tag|role|kind):(.+)$/i.exec(raw);
    if (m) terms.push({ key: m[1].toLowerCase() as "tag" | "role" | "kind", value: norm(m[2]) });
    else words.push(norm(raw));
  }
  return { words, terms };
}

/** Whether a member passes a filter. */
export function matches(m: CastMember, f: CastFilter): boolean {
  const tags = (m.tags ?? []).map(norm);
  if (f.role && norm(m.role ?? "") !== norm(f.role)) return false;
  if (f.tags.some((t) => !tags.includes(norm(t)))) return false;
  const { words, terms } = parseQuery(f.query);
  for (const t of terms) {
    if (t.key === "tag" && !tags.some((x) => x.startsWith(t.value))) return false;
    if (t.key === "role" && !norm(m.role ?? "").startsWith(t.value)) return false;
    if (t.key === "kind" && !norm(kindOf(m)).startsWith(t.value)) return false;
  }
  const hay = norm([m.name, m.id, m.role ?? "", ...(m.tags ?? []), m.notes ?? "", kindOf(m)].join(" "));
  return words.every((w) => hay.includes(w));
}

const ROLE_RANK = (r: string | undefined) => {
  const i = ROLES.indexOf((r ?? "") as (typeof ROLES)[number]);
  return i < 0 ? (r ? ROLES.length : ROLES.length + 1) : i;
};

/** The members passing the filter, in the chosen order (stable: ties keep the manifest's order). */
export function filterAndSort(cast: CastMember[], f: CastFilter, sort: CastSort): CastMember[] {
  const list = cast.filter((m) => matches(m, f));
  const cmpName = (a: CastMember, b: CastMember) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
  switch (sort) {
    case "manual":
      return list;
    case "name":
      return [...list].sort(cmpName);
    case "role":
      return [...list].sort((a, b) => ROLE_RANK(a.role) - ROLE_RANK(b.role) || (a.role ?? "").localeCompare(b.role ?? "") || cmpName(a, b));
    case "kind":
      return [...list].sort((a, b) => kindOf(a).localeCompare(kindOf(b)) || cmpName(a, b));
  }
}

/** Every tag used in the cast, most used first (then alphabetical). */
export function allTags(cast: CastMember[]): string[] {
  const count = new Map<string, number>();
  for (const m of cast) for (const t of m.tags ?? []) count.set(t, (count.get(t) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
}

/** Every role used in the cast plus the usual ones. */
export function allRoles(cast: CastMember[]): string[] {
  const out: string[] = [...ROLES];
  for (const m of cast) if (m.role && !out.includes(m.role)) out.push(m.role);
  return out;
}

/** Tags typed as text ("kid, frog  hero") → a clean list (trimmed, lowercase, no duplicates). */
export function parseTags(text: string): string[] {
  const out: string[] = [];
  for (const t of text.split(/[,\n]+/)) {
    const x = t.trim().replace(/\s+/g, " ").toLowerCase();
    if (x && !out.includes(x)) out.push(x);
  }
  return out;
}

/** Whether a scene's `characters` map points at a project file. */
export function sceneUses(sceneFile: string, doc: Pick<SceneDoc, "characters"> | undefined, characterFile: string): boolean {
  return !!doc && Object.values(doc.characters ?? {}).some((ref) => !isExternalRef(ref) && resolveRef(sceneFile, ref) === characterFile);
}

/** The scenes using a character file. `scenes` holds the scene documents by project-relative file (missing ones count as not using it). */
export function scenesUsing(m: Pick<Manifest, "scenes">, characterFile: string, scenes: Record<string, Pick<SceneDoc, "characters"> | undefined>): SceneEntry[] {
  return m.scenes.filter((s) => sceneUses(s.file, scenes[s.file], characterFile));
}

/** For every cast member's file, the scenes using it. */
export function usageIndex(m: Pick<Manifest, "scenes" | "cast">, scenes: Record<string, Pick<SceneDoc, "characters"> | undefined>): Map<string, SceneEntry[]> {
  const out = new Map<string, SceneEntry[]>();
  for (const c of m.cast) out.set(c.file, scenesUsing(m, c.file, scenes));
  return out;
}

/** Ids of members to delete, in the cast's order, without duplicates or unknown ids. */
export function selectionInOrder(cast: CastMember[], selected: Iterable<string>): string[] {
  const s = new Set(selected);
  return cast.filter((m) => s.has(m.id)).map((m) => m.id);
}

/**
 * Where a card dropped on another one goes: the manifest indices for `reorderItems` (`from` the
 * dragged member's index, `to` its index after the move, placed before or after the target).
 */
export function dropIndex(cast: CastMember[], dragged: string, target: string, after: boolean): { from: number; to: number } | null {
  const from = cast.findIndex((m) => m.id === dragged);
  const t = cast.findIndex((m) => m.id === target);
  if (from < 0 || t < 0 || dragged === target) return null;
  let to = after ? t + 1 : t;
  if (from < to) to -= 1;
  return from === to ? null : { from, to };
}

/** The file stamp used as a thumbnail key: size and modification time. */
export const fileKey = (size: number, modified: number): string => `file:${size}:${modified}`;
