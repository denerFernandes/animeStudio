import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { installSkills, listSkills, skillsSource } from "../src";

const EXPECTED = ["animestudio", "animestudio-animation", "animestudio-characters", "animestudio-script", "animestudio-sets"];

describe("agent skills", () => {
  const skills = listSkills();

  it("ships the five animeStudio skills, from the repository's skills/", () => {
    expect(skillsSource().endsWith("skills")).toBe(true);
    expect(skills.map((s) => s.name)).toEqual(EXPECTED);
  });

  it("every SKILL.md has frontmatter naming its folder and a description saying when to use it", () => {
    for (const s of skills) {
      const md = readFileSync(join(s.dir, "SKILL.md"), "utf8");
      expect(md.startsWith("---\n"), s.name).toBe(true);
      expect(md).toMatch(new RegExp(`^name: ${s.name}$`, "m"));
      expect(s.description.length, s.name).toBeGreaterThan(60);
      expect(s.description.length, s.name).toBeLessThanOrEqual(1024);
      expect(md.split("\n").length, `${s.name}: keep SKILL.md under 500 lines`).toBeLessThan(500);
    }
  });

  it("every relative link in a skill points at a file that exists", () => {
    for (const s of skills) {
      const files = [join(s.dir, "SKILL.md"), ...(existsSync(join(s.dir, "references")) ? readdirSync(join(s.dir, "references")).map((f) => join(s.dir, "references", f)) : [])];
      for (const f of files) {
        if (!f.endsWith(".md")) continue;
        for (const [, link] of readFileSync(f, "utf8").matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)) {
          expect(existsSync(join(f, "..", link)), `${f} → ${link}`).toBe(true);
        }
      }
    }
  });

  it("installs into a folder, replacing an earlier copy and leaving rendered output behind", () => {
    const dir = mkdtempSync(join(tmpdir(), "skills-"));
    try {
      const out = installSkills({ dir });
      expect(out.length).toBe(EXPECTED.length);
      for (const name of EXPECTED) {
        expect(existsSync(join(dir, name, "SKILL.md"))).toBe(true);
        expect(existsSync(join(dir, name, "examples", "out"))).toBe(false);
      }
      expect(installSkills({ dir, only: ["animestudio"] })).toEqual([join(dir, "animestudio")]);
      expect(() => installSkills({ dir, only: ["nope"] })).toThrow(/unknown skill/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
