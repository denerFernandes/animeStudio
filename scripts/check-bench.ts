/**
 * The check benchmark: `checkScene` over fixed cases (scripts/check-bench/cases.ts).
 *
 *   pnpm bench:check                    the reference scenes, compared with the baseline (exit 1 on a regression)
 *   pnpm bench:check --update           write the baseline from this run
 *   pnpm bench:check --prompts          the prompts, with the cast's clips, anchors and chains (for an agent to write scenes)
 *   pnpm bench:check --dir out/         score scenes an agent wrote: <case>.scene.json or <case>.<k>.scene.json (k = attempt),
 *                                       each checked with the case's expectations added; pass@1 and pass@k
 *   pnpm bench:check --json             the results as JSON
 *
 * A case passes when its scene has no errors and every expectation holds. The baseline records,
 * per reference case, its errors, warnings and the expectations that hold: a run with more errors,
 * or with an expectation failing that held, is a regression.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { type CheckReport, type SceneDoc, checkScene, compileScene, migrateDocument, validateScene } from "@anime-studio/core";
import { CASES, characters } from "./check-bench/cases";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const BASELINE = resolve(import.meta.dirname, "check-bench/baseline.json");

interface Row {
  case: string;
  attempt?: number;
  ok: boolean;
  errors: number;
  warnings: number;
  hints: number;
  held: string[];
  failed: string[];
  problems: string[];
}

function score(name: string, doc: SceneDoc, attempt?: number): Row {
  const c = CASES.find((x) => x.name === name)!;
  const assets = { characters: characters() };
  const v = validateScene(doc, assets);
  if (!v.ok) return { case: name, ...(attempt !== undefined ? { attempt } : {}), ok: false, errors: v.issues.length, warnings: 0, hints: 0, held: [], failed: c.expect.map((e) => e.id ?? e.that), problems: v.issues.slice(0, 5).map((i) => `invalid: ${i.path}: ${i.message}`) };
  // The case's expectations are checked besides the scene's own (by id: a scene may already carry them).
  const own = new Set((doc.checks?.expect ?? []).map((e) => e.id).filter(Boolean));
  const r: CheckReport = checkScene(compileScene(doc, assets), { expect: c.expect.filter((e) => !e.id || !own.has(e.id)) });
  const exp = r.expectations;
  return {
    case: name,
    ...(attempt !== undefined ? { attempt } : {}),
    ok: r.ok,
    errors: r.counts.error,
    warnings: r.counts.warning,
    hints: r.counts.hint,
    held: exp.filter((e) => e.pass).map((e) => e.id ?? e.that),
    failed: exp.filter((e) => !e.pass).map((e) => e.id ?? e.that),
    problems: [...r.issues.filter((i) => i.severity === "error").map((i) => `${i.code} ${i.path ?? ""}: ${i.message}`), ...exp.filter((e) => !e.pass).map((e) => e.message)].slice(0, 6),
  };
}

if (args.includes("--prompts")) {
  const chars = characters();
  const cast = Object.entries(chars).map(([id, d]) => {
    const anchors = Object.keys(d.anchors ?? {}).join(", ");
    const chains = (d.ik ?? []).map((k) => k.id).join(", ");
    const clips = Object.keys(d.clips ?? {}).join(", ");
    return `- ${id}: character "${id}" — anchors: ${anchors}; IK chains: ${chains}; clips: ${clips}`;
  });
  const out = {
    instructions:
      'Write one toon-scene document per case (format "toon-scene", version 1, 1920×1080, 30 fps), saved as <case>.scene.json. Use the characters below by these ids (the "characters" map: { "ana": "ana.toon.json", "bo": "bo.toon.json" }); the floor is at y 900. Run `toon check` on it and repair until it passes.',
    cast,
    cases: CASES.map((c) => ({ name: c.name, prompt: c.prompt, expect: c.expect })),
  };
  process.stdout.write(args.includes("--json") ? JSON.stringify(out, null, 2) + "\n" : `${out.instructions}\n\nCast:\n${cast.join("\n")}\n\n${out.cases.map((c) => `## ${c.name}\n${c.prompt}`).join("\n\n")}\n`);
  process.exit(0);
}

const dir = flag("--dir");
const rows: Row[] = [];
if (dir) {
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".scene.json")).sort()) {
    const m = f.match(/^(.+?)(?:\.(\d+))?\.scene\.json$/);
    if (!m || !CASES.some((c) => c.name === m[1])) continue;
    const doc = migrateDocument(JSON.parse(readFileSync(join(dir, f), "utf8"))).doc as SceneDoc;
    rows.push(score(m[1], doc, m[2] !== undefined ? Number(m[2]) : undefined));
  }
} else for (const c of CASES) rows.push(score(c.name, c.scene));

// Summary.
const byCase = new Map<string, Row[]>();
for (const r of rows) byCase.set(r.case, [...(byCase.get(r.case) ?? []), r]);
const pass1 = [...byCase.values()].filter((rs) => rs.sort((a, b) => (a.attempt ?? 0) - (b.attempt ?? 0))[0].ok).length;
const passK = [...byCase.values()].filter((rs) => rs.some((r) => r.ok)).length;
const summary = { cases: byCase.size, pass1, passK, rate1: byCase.size ? pass1 / byCase.size : 0, rateK: byCase.size ? passK / byCase.size : 0 };

// Baseline (references only).
const regressions: string[] = [];
if (!dir) {
  const base: Record<string, { errors: number; warnings: number; held: string[] }> = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, "utf8")) : {};
  for (const r of rows) {
    const b = base[r.case];
    if (!b) continue;
    if (r.errors > b.errors) regressions.push(`${r.case}: ${r.errors} errors (baseline ${b.errors})`);
    for (const id of b.held) if (r.failed.includes(id)) regressions.push(`${r.case}: "${id}" held in the baseline and fails now`);
  }
  if (args.includes("--update")) {
    writeFileSync(BASELINE, JSON.stringify(Object.fromEntries(rows.map((r) => [r.case, { errors: r.errors, warnings: r.warnings, held: r.held }])), null, 2) + "\n");
    console.error(`wrote ${BASELINE}`);
  }
}

if (args.includes("--json")) process.stdout.write(JSON.stringify({ summary, rows, regressions }, null, 2) + "\n");
else {
  for (const r of rows) {
    console.log(`${r.ok ? "pass" : "FAIL"}  ${r.case}${r.attempt !== undefined ? `#${r.attempt}` : ""}  errors ${r.errors}, warnings ${r.warnings}, hints ${r.hints}; expectations ${r.held.length}/${r.held.length + r.failed.length}`);
    for (const p of r.ok ? [] : r.problems) console.log(`      ${p}`);
  }
  console.log(`\n${summary.cases} cases: pass@1 ${summary.pass1}/${summary.cases}${dir ? `, pass@k ${summary.passK}/${summary.cases}` : ""}`);
  for (const g of regressions) console.log(`REGRESSION ${g}`);
}
process.exit(regressions.length ? 1 : 0);
