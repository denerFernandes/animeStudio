import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

/** An agent skill shipped with animeStudio: its folder name and its frontmatter description. */
export interface SkillInfo {
  name: string;
  description: string;
  dir: string;
}

/**
 * Where the skills are: next to the published package (`skills/`, copied there by the build), or —
 * run from the repository's sources — the repository's own `skills/`.
 */
export function skillsSource(): string {
  const here = import.meta.dirname;
  // From the sources (src/) the repository's skills are the current ones; a built package has its copy.
  const order = here.endsWith("src") ? [resolve(here, "..", "..", "..", "skills")] : [resolve(here, "..", "skills")];
  for (const dir of order) {
    if (existsSync(dir) && statSync(dir).isDirectory()) return dir;
  }
  throw new Error("animeStudio skills not found (expected a skills/ folder next to the package)");
}

/** The frontmatter `description` of a SKILL.md (one line or a folded block). */
function description(skillMd: string): string {
  const fm = /^---\n([\s\S]*?)\n---/.exec(skillMd)?.[1] ?? "";
  const m = /^description:\s*(?:[>|]-?\s*\n((?:[ \t]+.*\n?)+)|(.*))$/m.exec(fm);
  if (!m) return "";
  const raw = m[1] ? m[1].split("\n").map((l) => l.trim()).join(" ") : m[2];
  return raw.trim().replace(/^["']|["']$/g, "");
}

/** Every skill shipped with animeStudio. */
export function listSkills(source = skillsSource()): SkillInfo[] {
  return readdirSync(source)
    .filter((n) => existsSync(join(source, n, "SKILL.md")))
    .sort()
    .map((name) => ({ name, dir: join(source, name), description: description(readFileSync(join(source, name, "SKILL.md"), "utf8")) }));
}

export interface InstallSkillsOptions {
  /** Folder the skills go into (default `~/.claude/skills`, or `.claude/skills` with `project`). */
  dir?: string;
  /** Install into the current project's `.claude/skills` instead of the user's. */
  project?: boolean;
  /** Only these skills (default: all). */
  only?: string[];
}

/**
 * Installs the animeStudio agent skills (each `skills/<name>/` folder with its SKILL.md, references
 * and examples) where Claude Code and other agents load skills from. An earlier copy of the same
 * skill is replaced; other skills in the folder are left alone. Returns the installed folders.
 */
export function installSkills(opts: InstallSkillsOptions = {}): string[] {
  const dest = resolve(opts.dir ?? (opts.project ? join(process.cwd(), ".claude", "skills") : join(homedir(), ".claude", "skills")));
  const skills = listSkills().filter((s) => !opts.only?.length || opts.only.includes(s.name));
  if (opts.only?.length) {
    const unknown = opts.only.filter((n) => !skills.some((s) => s.name === n));
    if (unknown.length) throw new Error(`unknown skill: ${unknown.join(", ")} (see toon skills list)`);
  }
  mkdirSync(dest, { recursive: true });
  return skills.map((s) => {
    const to = join(dest, s.name);
    rmSync(to, { recursive: true, force: true });
    // Rendered example output and dependencies are not part of a skill.
    cpSync(s.dir, to, { recursive: true, filter: (src) => !/[\\/](out|node_modules)$/.test(src) });
    return to;
  });
}
