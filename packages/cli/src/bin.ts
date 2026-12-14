#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  type Issue,
  type SceneDoc,
  type ToonDoc,
  compileScene,
  evaluateScene,
  frameToSVG,
  jsonSchemas,
  previewScene,
  validateScene,
  validateSequence,
  validateToon,
  migrateDocument,
  formatCheckReport,
} from "@anime-studio/core";
import { prepareScene } from "@anime-studio/rigid";
import { importSvg } from "@anime-studio/import-svg";
import { importLayered } from "@anime-studio/import-psd";
import { lottieFromCharacter, lottieFromScene } from "@anime-studio/lottie";
import { type LipsyncEngine, lipsyncFile } from "@anime-studio/lipsync/node";
import { describeCharacter } from "./describe";
import { checkDocument, parseIgnore, sheetOf } from "./check";
import { debugDocument, doctor } from "./doctor";
import { loadSceneAssets, readJson, tryLoadSceneAssets } from "./load";
import { Rasterizer } from "./raster";
import { installSkills, listSkills } from "./skills";
import { renderVideo } from "./video";

const ENGINES = ["auto", "rhubarb", "align", "amplitude"] as const satisfies readonly LipsyncEngine[];

const HELP = `toon — animeStudio command line

Usage:
  toon validate <file.toon.json|.scene.json|.sequence.json>...   Validate documents (exit 1 on errors)
  toon migrate <file…> [-o out.json]                 Rewrite documents of an older format version to the current one
  toon describe <file.toon.json>                      List controls, clips and channels (great for AI prompts)
  toon schema [--out dir]                             Write JSON Schemas (toon, scene, sequence)
  toon lipsync <audio.wav> [--text "..."] [--lang pt] [--engine ${ENGINES.join("|")}] [-o cues.json]
  toon import <drawing.svg|.psd|.psb|.ora> [--name id] [-o out.toon.json]   A layered drawing → character (by layer names)
  toon import-svg <drawing.svg> [--name id] [-o out.toon.json]
  toon lottie <scene|character> -o out.json [--clip c] [--from s] [--to s] [--fps n] [--width px] [--height px]
                                                      Export a Lottie (bodymovin) animation
  toon render <file> [--time 1.5] [--clip walk] [-o frame.svg|frame.png] [--width px]   Render one frame (SVG, or PNG by extension)
  toon video <scene|sequence> -o out.mp4|.webm|.mov|.gif|frames/ [--from s] [--to s] [--fps n]
             [--width px] [--height px] [--workers n] [--crf n] [--transparent] [--mute] [--fonts dir]
                                                      Export a video with its audio mix, without a browser (needs ffmpeg)
  toon debug <scene|sequence> [--from s] [--to s] [--json]   Diagnose library output frame by frame (exit 1 on errors)
  toon check <scene|sequence> [--from s] [--to s] [--every n] [--no-hints] [--ignore code[:actor[:from-to]]]... [--json]
                                                      Check the animation on its evaluated frames: feet sliding, reaches
                                                      missing, looks behind the back, speakers out of shot, the scene's
                                                      checks.expect, appeal hints (exit 1 on errors or failed expectations)
  toon sheet <scene> -o sheet.png|.svg [--count n] [--times 1,2.5] [--from s] [--to s] [--cols n] [--width px] [--no-crops]
             [--rubric rubric.json]                   A contact sheet (labelled frames, face close-ups) and a yes/no
                                                      rubric of acting and staging for a vision model to answer
  toon doctor <video.mp4> <scene|sequence> [--json]           Find flickers / unpainted nodes in a render
  toon skills list                                    The agent skills shipped with animeStudio
  toon skills install [name...] [--project] [--dir d] Install them for Claude Code (~/.claude/skills; --project: ./.claude/skills)
  toon --help | -h                                    This text
`;

/** A character document, validated (throws listing every issue). */
function parseToonOrThrow(doc: unknown): ToonDoc {
  const r = validateToon(doc);
  if (!r.ok) throw new Error(r.issues.map((i) => `${i.path}: ${i.message}`).join("\n"));
  return r.value;
}

/** A time argument as a number (a typo is an error, not a NaN frame). */
function num(v: string, flag: string): number {
  const n = Number(v);
  if (!Number.isFinite(n)) {
    console.error(`${flag}: not a number: ${v}`);
    process.exit(1);
  }
  return n;
}

function out(path: string | undefined, content: string) {
  if (path) {
    writeFileSync(path, content);
    console.error(`wrote ${path}`);
  } else process.stdout.write(content + "\n");
}

/**
 * Validates one document: the schema first, then — for a scene — the assets it references, each
 * file that cannot be loaded reported as an issue of its own, and only then the compile check.
 */
function validateFile(file: string): { ok: boolean; issues: Issue[] } {
  let doc: unknown;
  try {
    doc = readJson(file);
  } catch (e) {
    return { ok: false, issues: [{ path: "(file)", message: (e as Error).message, severity: "error" }] };
  }
  const format = doc && typeof doc === "object" ? (doc as { format?: unknown }).format : undefined;
  if (format === "toon-sequence") return validateSequence(doc);
  if (format !== "toon-scene") return validateToon(doc);
  const schema = validateScene(doc);
  if (!schema.ok) return schema;
  const { assets, issues } = tryLoadSceneAssets(file, schema.value);
  if (issues.length) return { ok: false, issues: [...schema.issues, ...issues] };
  return validateScene(doc, assets);
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      out: { type: "string", short: "o" },
      text: { type: "string" },
      lang: { type: "string" },
      engine: { type: "string" },
      name: { type: "string" },
      time: { type: "string" },
      clip: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      json: { type: "boolean" },
      project: { type: "boolean" },
      dir: { type: "string" },
      fps: { type: "string" },
      width: { type: "string" },
      height: { type: "string" },
      workers: { type: "string" },
      crf: { type: "string" },
      transparent: { type: "boolean" },
      mute: { type: "boolean" },
      fonts: { type: "string", multiple: true },
      every: { type: "string" },
      ignore: { type: "string", multiple: true },
      "no-hints": { type: "boolean" },
      count: { type: "string" },
      times: { type: "string" },
      cols: { type: "string" },
      "no-crops": { type: "boolean" },
      rubric: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (!cmd || cmd === "--help" || cmd === "-h" || values.help) {
    process.stdout.write(HELP);
    return;
  }

  switch (cmd) {
    case "skills": {
      const [sub = "list", ...names] = positionals;
      if (sub === "list") {
        for (const s of listSkills()) console.log(`${s.name}\n  ${s.description}\n`);
        return;
      }
      if (sub !== "install") throw new Error(`toon skills: unknown subcommand "${sub}" (list | install)`);
      const dirs = installSkills({ only: names, project: values.project, dir: values.dir });
      for (const d of dirs) console.log(`installed ${d}`);
      console.log("Restart your agent (or start a new session) to load them.");
      return;
    }
    case "validate": {
      let failed = false;
      for (const file of positionals) {
        const result = validateFile(file);
        const errors = result.issues.filter((i) => i.severity === "error");
        console.log(`${errors.length || !result.ok ? "✗" : "✓"} ${file}`);
        for (const i of result.issues) console.log(`  ${i.severity === "error" ? "error" : "warn "} ${i.path}: ${i.message}`);
        if (!result.ok) failed = true;
      }
      process.exit(failed ? 1 : 0);
    }
    case "migrate": {
      if (!positionals.length) throw new Error("toon migrate <file…> [-o out.json]: rewrites documents of an older format version");
      if (values.out && positionals.length > 1) throw new Error("toon migrate: -o takes one input file");
      for (const file of positionals) {
        const m = migrateDocument(JSON.parse(readFileSync(file, "utf8")));
        if (!m.format) {
          console.log(`- ${file}: not an animeStudio document, left as it is`);
          continue;
        }
        if (!m.steps.length && !values.out) {
          console.log(`✓ ${file}: ${m.format} version ${m.to}, already current`);
          continue;
        }
        const target = values.out ?? file;
        writeFileSync(target, JSON.stringify(m.doc, null, 2) + "\n");
        console.log(`✓ ${target}: ${m.format} version ${m.from} → ${m.to}${m.steps.map((s) => `\n  - ${s}`).join("")}`);
      }
      return;
    }
    case "describe": {
      const r = validateToon(readJson(positionals[0]));
      if (!r.ok) throw new Error(r.issues.map((i) => `${i.path}: ${i.message}`).join("\n"));
      out(values.out, describeCharacter(r.value));
      return;
    }
    case "schema": {
      const dir = values.out ?? "schemas";
      mkdirSync(dir, { recursive: true });
      const s = jsonSchemas();
      writeFileSync(join(dir, "toon.schema.json"), JSON.stringify(s.toon, null, 2) + "\n");
      writeFileSync(join(dir, "scene.schema.json"), JSON.stringify(s.scene, null, 2) + "\n");
      writeFileSync(join(dir, "sequence.schema.json"), JSON.stringify(s.sequence, null, 2) + "\n");
      console.error(`wrote ${dir}/toon.schema.json, ${dir}/scene.schema.json, ${dir}/sequence.schema.json`);
      return;
    }
    case "lipsync": {
      const engine = values.engine ?? "auto";
      if (!(ENGINES as readonly string[]).includes(engine)) throw new Error(`--engine must be one of ${ENGINES.join(", ")} (got "${engine}")`);
      const cues = await lipsyncFile(positionals[0], { text: values.text, language: values.lang, engine: engine as LipsyncEngine });
      out(values.out, JSON.stringify(cues, null, 2));
      return;
    }
    case "import": {
      const file = positionals[0];
      if (!file) throw new Error("usage: toon import <drawing.svg|.psd|.psb|.ora> [--name id] [-o out.toon.json]");
      const bytes = readFileSync(file);
      const isSvg = /\.svg$/i.test(file) || /^\s*(<\?xml|<svg)/.test(bytes.subarray(0, 256).toString("utf8"));
      const { doc, warnings } = isSvg ? importSvg(bytes.toString("utf8"), { name: values.name }) : importLayered(bytes, { name: values.name });
      for (const w of warnings) console.error(`warn ${w}`);
      out(values.out, JSON.stringify(doc, null, 2));
      return;
    }
    case "lottie": {
      const file = positionals[0];
      if (!file || !values.out) throw new Error("usage: toon lottie <scene|character> -o out.json (see toon --help)");
      const doc = readJson(file) as { format?: string };
      const opt = (v: string | undefined, flag: string) => (v === undefined ? undefined : num(v, flag));
      const common = { from: opt(values.from, "--from"), to: opt(values.to, "--to"), fps: opt(values.fps, "--fps") };
      const result =
        doc.format === "toon-scene"
          ? lottieFromScene(await prepareScene(doc as SceneDoc, loadSceneAssets(file, doc as SceneDoc)), common)
          : lottieFromCharacter(parseToonOrThrow(doc), { ...common, clip: values.clip, width: opt(values.width, "--width"), height: opt(values.height, "--height") });
      for (const w of result.warnings) console.error(`warn ${w}`);
      writeFileSync(values.out, JSON.stringify(result.lottie));
      const a = result.lottie;
      console.error(`wrote ${values.out} — ${a.layers.length} layers, ${a.op - a.ip} frames @ ${a.fr} fps, ${a.w}×${a.h}`);
      return;
    }
    case "import-svg": {
      const { doc, warnings } = importSvg(readFileSync(positionals[0], "utf8"), { name: values.name });
      for (const w of warnings) console.error(`warn ${w}`);
      out(values.out, JSON.stringify(doc, null, 2));
      return;
    }
    case "render": {
      const doc = readJson(positionals[0]) as { format?: string };
      const t = num(values.time ?? "0", "--time");
      const scene =
        doc.format === "toon-scene"
          ? await prepareScene(doc as SceneDoc, loadSceneAssets(positionals[0], doc as SceneDoc))
          : previewScene(doc as ToonDoc, { clip: values.clip });
      const svg = frameToSVG(evaluateScene(scene, t));
      if (values.out?.toLowerCase().endsWith(".png")) {
        const width = values.width ? num(values.width, "--width") : scene.width;
        writeFileSync(values.out, new Rasterizer({ width, height: Math.round((width * scene.height) / scene.width), fonts: values.fonts, onWarning: (m) => console.error(`warn ${m}`) }).png(svg));
        console.error(`wrote ${values.out}`);
      } else out(values.out, svg);
      return;
    }
    case "video": {
      if (!positionals[0] || !values.out) throw new Error("usage: toon video <scene|sequence> -o out.mp4 (see toon --help)");
      const opt = (v: string | undefined, flag: string) => (v === undefined ? undefined : num(v, flag));
      const tty = process.stderr.isTTY;
      let last = 0;
      const r = await renderVideo(positionals[0], {
        out: values.out,
        from: opt(values.from, "--from"),
        to: opt(values.to, "--to"),
        fps: opt(values.fps, "--fps"),
        width: opt(values.width, "--width"),
        height: opt(values.height, "--height"),
        workers: opt(values.workers, "--workers"),
        crf: opt(values.crf, "--crf"),
        transparent: values.transparent,
        mute: values.mute,
        fonts: values.fonts,
        onWarning: (m) => console.error(`warn ${m}`),
        onProgress: (done, total) => {
          if (!tty || (Date.now() - last < 100 && done < total)) return;
          last = Date.now();
          process.stderr.write(`\rframe ${done}/${total}`);
        },
      });
      if (tty) process.stderr.write("\n");
      console.error(
        `wrote ${r.out} — ${r.format}, ${r.frames} frames, ${r.width}×${r.height} @ ${r.fps} fps, ${r.duration.toFixed(2)} s${r.audio ? ", with audio" : ""}` +
          ` (${r.elapsed.toFixed(1)} s, ${((r.elapsed * 1000) / r.frames).toFixed(0)} ms/frame)`,
      );
      return;
    }
    case "debug": {
      const issues = await debugDocument(positionals[0], values.from ? num(values.from, "--from") : 0, values.to ? num(values.to, "--to") : undefined);
      if (values.json) out(values.out, JSON.stringify(issues, null, 2));
      else {
        // Group identical findings across frames into ranges.
        const groups = new Map<string, { d: (typeof issues)[number]; frames: number[] }>();
        for (const d of issues) {
          const id = `${d.severity}|${d.kind}|${d.key ?? ""}|${d.message}`;
          const g = groups.get(id) ?? { d, frames: [] };
          g.frames.push(d.frame);
          groups.set(id, g);
        }
        const ranges = (fs: number[]) => {
          const out: string[] = [];
          let start = fs[0];
          let prev = fs[0];
          for (const f of [...fs.slice(1), NaN]) {
            if (f === prev + 1) prev = f;
            else {
              out.push(start === prev ? `f${start}` : `f${start}–${prev}`);
              start = prev = f;
            }
          }
          return out.length > 6 ? `${out.slice(0, 6).join(", ")}, … (${fs.length} frames)` : out.join(", ");
        };
        console.log(issues.length ? `${issues.length} findings in ${groups.size} groups` : "✓ no findings");
        for (const { d, frames } of [...groups.values()].sort((a, b) => b.frames.length - a.frames.length)) {
          console.log(`  [${d.severity}] ${d.kind}${d.key ? ` ${d.key}` : ""}: ${d.message} — ${ranges(frames)}`);
        }
      }
      process.exit(issues.some((d) => d.severity === "error") ? 1 : 0);
    }
    case "check": {
      if (!positionals[0]) throw new Error("toon check <scene|sequence>");
      const files = await checkDocument(positionals[0], {
        ...(values.from ? { from: num(values.from, "--from") } : {}),
        ...(values.to ? { to: num(values.to, "--to") } : {}),
        ...(values.every ? { every: num(values.every, "--every") } : {}),
        ...(values["no-hints"] ? { lints: false } : {}),
        ...(values.ignore?.length ? { ignore: values.ignore.map(parseIgnore) } : {}),
      });
      if (values.json) out(values.out, JSON.stringify(files.length === 1 ? files[0].report : files, null, 2));
      else
        out(
          values.out,
          files.map((f) => (files.length > 1 ? `── ${f.scene} (${f.file})\n` : "") + formatCheckReport(f.report)).join("\n\n"),
        );
      process.exit(files.every((f) => f.report.ok) ? 0 : 1);
    }
    case "sheet": {
      if (!positionals[0] || !values.out) throw new Error("toon sheet <scene> -o sheet.png|sheet.svg");
      const sheet = await sheetOf(positionals[0], {
        ...(values.count ? { count: num(values.count, "--count") } : {}),
        ...(values.times ? { times: values.times.split(",").map((x) => num(x, "--times")) } : {}),
        ...(values.from ? { from: num(values.from, "--from") } : {}),
        ...(values.to ? { to: num(values.to, "--to") } : {}),
        ...(values.cols ? { cols: num(values.cols, "--cols") } : {}),
        ...(values.width ? { tileWidth: num(values.width, "--width") } : {}),
        ...(values["no-crops"] ? { crops: false } : {}),
      });
      if (values.out.toLowerCase().endsWith(".png")) writeFileSync(values.out, new Rasterizer({ width: sheet.width, height: sheet.height, fonts: values.fonts, onWarning: (m) => console.error(`warn ${m}`) }).png(sheet.svg));
      else writeFileSync(values.out, sheet.svg);
      console.error(`wrote ${values.out} (${sheet.tiles.length} tiles)`);
      const rubric = { instructions: sheet.instructions, tiles: sheet.tiles, questions: sheet.rubric };
      if (values.rubric) {
        writeFileSync(values.rubric, JSON.stringify(rubric, null, 2));
        console.error(`wrote ${values.rubric} (${sheet.rubric.length} questions)`);
      } else process.stdout.write(JSON.stringify(rubric, null, 2) + "\n");
      return;
    }
    case "doctor": {
      const report = await doctor(positionals[0], positionals[1]);
      if (values.json) return out(values.out, JSON.stringify(report, null, 2));
      console.log(`${report.frames} frames analyzed`);
      console.log(`A→B→A flickers: ${report.flickers.length}`);
      for (const fl of report.flickers.slice(0, 30)) {
        console.log(`  f${fl.frame} ${fl.time.toFixed(3)}s — ${fl.libStable ? "library output stable → browser paint/capture problem" : "library node set changed → animation/logic"}`);
      }
      const capture = report.flickers.filter((f) => f.libStable).map((f) => f.frame);
      if (capture.length > 0)
        console.log(`  Capture glitches are usually nondeterministic: re-render those frames (e.g. \`remotion still … --frame=${capture[0]}\`) or the whole video.`);
      if (report.strip) {
        console.log(
          `Debug strip: ${report.strip.frameMismatches.length} barcode mismatches, ${report.strip.unpainted.length} unpainted node sentinels` +
            ` (${report.strip.unverifiable} skipped: transparent or strongly blurred nodes)`,
        );
        const byKey = new Map<string, number[]>();
        for (const u of report.strip.unpainted) byKey.set(u.key, [...(byKey.get(u.key) ?? []), u.frame]);
        for (const [key, frames] of [...byKey].sort((a, b) => b[1].length - a[1].length)) {
          const node = report.strip.unpainted.find((u) => u.key === key)!;
          console.log(`  ${key}: not painted in ${frames.length} frames (${frames.slice(0, 12).join(", ")}${frames.length > 12 ? ", …" : ""})${node.filter ? ` · filter ${node.filter}` : ""}`);
        }
        for (const m of report.strip.frameMismatches.slice(0, 10)) console.log(`  f${m.frame}: barcode says ${m.barcode} (stale or reordered capture)`);
      } else console.log("No debug strip found (render with `debug: true` to pinpoint unpainted nodes).");
      return;
    }
    default:
      process.stderr.write(`unknown command "${cmd}"\n\n${HELP}`);
      process.exit(1);
  }
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
