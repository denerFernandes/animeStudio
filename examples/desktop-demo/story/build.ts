/**
 * "The Queue" — the showcase project of the animeStudio Desktop demo: a wordless 35 s city short
 * (1920×1080, 60 fps) built as a desktop project, the way the app keeps one.
 *
 *   pnpm tsx examples/desktop-demo/story/build.ts            → examples/desktop-demo/project/ (+ out/the-queue.animestudio)
 *   … build.ts --strict                                     the director's motion checks on every frame too
 *
 * Steps: the cast from kit looks (cached in out/chars, rebuilt when cast.ts or the kit changes) and
 * the scenery rigs → the director's kit (cast, two city sets, props, vehicles) → `check` → `direct`
 * (one scene per block / shot, one sequence) → the project folder: `project.animestudio.json`,
 * `characters/`, `sets/` (the desktop set format), `scenes/`, `sequences/`, `audio/` → every
 * document validated (the engine's validators, the app's manifest and set schemas, and the app's own
 * whole-project check, `checkProject`, on an in-memory copy) → an `.animestudio` archive for the
 * browser build's "Import archive…". Any problem fails the build.
 *
 * Sounds and music: `sound.ts` synthesizes them into the project's `audio/` (run it first, or
 * `--sound` here runs it).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type SceneDoc, type SequenceDoc, type ToonDoc, compileScene, validateScene, validateSequence, validateToon } from "@anime-studio/core";
import { type Kit, check, direct } from "@anime-studio/director";
import { clipSpeed } from "@anime-studio/kit";
import { checkProject } from "../../../apps/desktop/src/project/io";
import { applySet } from "../../../apps/desktop/src/project/sets";
import { type Manifest, type SetDoc, parseManifest, validateSet } from "../../../apps/desktop/src/project/schema";
import { createMemoryHost } from "../../../apps/desktop/src/host/memory";
import { CAST, buildMember, infoOf } from "./cast";
import { PROPS } from "./props";
import { busRig, carRig, wcRig } from "./rigs";
import { type CitySet, GROUND, H, W, avenueSet, stopSet } from "./sets";
import { END, LINES, SHOTS, STAGING } from "./staging";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, "../../..");
export const OUT = join(HERE, "out");
export const PROJECT = join(HERE, "../project");
export const FPS = 60;
const SCALE = 0.55;

// ── Characters ───────────────────────────────────────────────────────────────────────────────
function kitHash(): string {
  const h = createHash("sha1").update(readFileSync(join(HERE, "cast.ts")));
  const walk = (d: string) => {
    for (const f of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(d, f.name);
      if (f.isDirectory()) walk(p);
      else h.update(readFileSync(p));
    }
  };
  walk(join(REPO, "packages/kit/src"));
  walk(join(REPO, "packages/core/src"));
  return h.digest("hex");
}

/** The kit cast, built as the app's "New Character" does (cached: the cartoon builds take seconds). */
export function castDocs(): Record<string, ToonDoc> {
  const dir = join(OUT, "chars");
  mkdirSync(dir, { recursive: true });
  const hash = kitHash();
  const stamp = join(dir, ".hash");
  if (!process.env.REBUILD && existsSync(stamp) && readFileSync(stamp, "utf8") === hash) {
    return Object.fromEntries(CAST.map((m) => [m.id, JSON.parse(readFileSync(join(dir, `${m.id}.toon.json`), "utf8")) as ToonDoc]));
  }
  const out: Record<string, ToonDoc> = {};
  for (const m of CAST) {
    out[m.id] = buildMember(m);
    writeFileSync(join(dir, `${m.id}.toon.json`), JSON.stringify(out[m.id]));
  }
  writeFileSync(stamp, hash);
  return out;
}

export function allCharacters(): Record<string, ToonDoc> {
  return { ...castDocs(), bus: busRig(), car: carRig(), wc: wcRig() };
}

// ── The director's kit ───────────────────────────────────────────────────────────────────────
export const SETS: CitySet[] = [avenueSet(), stopSet()];

export function makeKit(characters: Record<string, ToonDoc>): Kit {
  return {
    characters,
    cast: Object.fromEntries(
      CAST.map((m) => [
        m.id,
        {
          name: m.name,
          scale: SCALE,
          rig: infoOf(m, characters[m.id]),
          // Walks and runs at the pace their clips were drawn at (feet planted, never sliding).
          speed: { walk: Math.round(clipSpeed(characters[m.id], "walk")), run: Math.round(clipSpeed(characters[m.id], "run")) },
        },
      ]),
    ),
    sets: Object.fromEntries(SETS.map((s) => [s.id, s.def])),
    props: PROPS,
    vehicles: { bus: { character: "bus", scale: 1, speed: 760 }, car: { character: "car", scale: 1, speed: 980 } },
    width: W,
    height: H,
    fps: FPS,
  };
}

// ── The desktop set documents ────────────────────────────────────────────────────────────────
export function setDoc(s: CitySet): SetDoc {
  return {
    format: "animestudio-set",
    version: 1,
    width: W,
    height: H,
    background: s.def.background,
    layers: s.layers.map((l) => ({ id: l.id, art: l.art, parallax: l.parallax, ...(l.z !== undefined ? { z: l.z } : { z: -10 }) })),
    props: [],
    world: { ground: GROUND },
    marks: Object.entries(s.def.marks).map(([id, m]) => ({ id, x: m.x, y: m.y ?? GROUND })),
  } as SetDoc;
}

/** Audio ids the staging uses → files in the project's audio folder. */
export const AUDIO_FILES: Record<string, string> = {
  "music:bed": "bed.mp3",
  "sfx:traffic": "traffic.mp3",
  "sfx:carBy": "car-by.mp3",
  "sfx:busBy": "bus-by.mp3",
  "sfx:busIn": "bus-in.mp3",
  "sfx:busOut": "bus-out.mp3",
  "sfx:doors": "doors.mp3",
  "sfx:sip": "sip.mp3",
  "sfx:slurp": "slurp.mp3",
  "sfx:flush": "flush.mp3",
  "sfx:latch": "latch.mp3",
  "sfx:creak": "creak.mp3",
  "sfx:boing": "boing.mp3",
};

/** A directed scene as a project file: its set's items prefixed `set.`, files referenced from `scenes/`. */
function projectScene(id: string, scene: SceneDoc, set: CitySet): SceneDoc {
  const { layers: _layers, ...rest } = scene as SceneDoc & { layers?: unknown };
  const doc = applySet({ ...rest, layers: [] } as SceneDoc, setDoc(set));
  doc.characters = Object.fromEntries(Object.keys(scene.characters).map((c) => [c, `../characters/${c}.toon.json`]));
  if (doc.audio) {
    doc.audio = Object.fromEntries(Object.keys(doc.audio).map((k) => {
      if (!AUDIO_FILES[k]) throw new Error(`scene ${id}: no file for the sound "${k}"`);
      return [k, `../audio/${AUDIO_FILES[k]}`];
    }));
  }
  return doc;
}

// ── Build ────────────────────────────────────────────────────────────────────────────────────
type Report = { ok: boolean; issues?: { path: string; message: string; severity: string }[]; problems?: { path: string; message: string }[] };
const fail = (what: string, r: Report) => {
  if (!r.ok) throw new Error(`${what} is invalid:\n${JSON.stringify(r.issues ?? r.problems, null, 2)}`);
};

export interface Built {
  characters: Record<string, ToonDoc>;
  kit: Kit;
  scenes: Record<string, SceneDoc>;
  sequence: SequenceDoc;
}

export function directFilm(o: { strict?: boolean; quiet?: boolean } = {}): Built {
  const characters = allCharacters();
  for (const [id, doc] of Object.entries(characters)) fail(`character ${id}`, validateToon(doc));
  const kit = makeKit(characters);
  const issues = check(STAGING, LINES, kit, { strict: o.strict });
  for (const i of issues) if (!o.quiet || i.severity === "error") console.log(`[${i.severity}] ${i.where}: ${i.message}`);
  if (issues.some((i) => i.severity === "error")) throw new Error("the director's check found errors (above)");
  const directed = direct(STAGING, LINES, kit);
  const errors = directed.issues.filter((i) => i.severity === "error");
  if (errors.length) throw new Error(`direct: ${errors.map((i) => `${i.where}: ${i.message}`).join("\n")}`);
  const setOf = Object.fromEntries(SETS.map((s) => [s.id, s]));
  const scenes = Object.fromEntries(SHOTS.map((sh) => [sh.id, projectScene(sh.id, directed.scenes[sh.id], setOf[sh.set])]));
  // The director ends a block's scene where the next one starts, its lead included (0.25 s before
  // the next line), but runs its shot on to the next line: the last 0.25 s of every shot would hold
  // a frozen frame, and what plays "to the end of the block" (the music bed, a fixture's clip) would
  // stop 0.25 s before the cut (the bed dropping out, the parked bus vanishing). The scenes are made
  // as long as their shots, and those plays and sounds carried on to the new end (everything in a
  // scene is timed, so it just goes on); reported as a director gap.
  for (const s of directed.sequence.shots) {
    const doc = scenes[s.scene];
    const need = Math.round(((s.from ?? 0) + (s.duration ?? 0)) * 1000) / 1000;
    if (doc.duration >= need) continue;
    const end = doc.duration;
    for (const a of doc.script as { action: string; at: number; duration?: number }[]) {
      if ((a.action === "play" || a.action === "sound") && a.duration !== undefined && Math.abs(a.at + a.duration - end) < 0.002) a.duration = Math.round((need - a.at) * 1000) / 1000;
    }
    doc.duration = need;
  }
  const sequence: SequenceDoc = { ...directed.sequence, scenes: Object.fromEntries(SHOTS.map((sh) => [sh.id, `../scenes/${sh.id}.scene.json`])) };
  return { characters, kit, scenes, sequence };
}

export async function writeProject(b: Built) {
  // Characters compact (a kit rig is megabytes of generated art), the rest indented.
  const write = (rel: string, value: unknown) => {
    mkdirSync(dirname(join(PROJECT, rel)), { recursive: true });
    writeFileSync(join(PROJECT, rel), `${rel.startsWith("characters/") ? JSON.stringify(value) : JSON.stringify(value, null, 1)}\n`);
  };
  // Keep the synthesized audio (sound.ts writes it), replace everything else.
  for (const d of ["characters", "sets", "scenes", "sequences", "project.animestudio.json"]) rmSync(join(PROJECT, d), { recursive: true, force: true });
  for (const f of Object.values(AUDIO_FILES)) if (!existsSync(join(PROJECT, "audio", f))) throw new Error(`audio/${f} is missing: run sound.ts first (or build.ts --sound)`);

  // Characters: the kit cast keeps its look (source), the scenery rigs are hand-made rigs.
  const named = (doc: ToonDoc, id: string): ToonDoc => {
    const meta = doc.meta as { description?: string } | undefined;
    const description = meta?.description?.replace(/^[^:]*:/, `${id}:`);
    return { ...doc, name: id, ...(meta ? { meta: { ...meta, ...(description ? { description } : {}) } } : {}) } as ToonDoc;
  };
  for (const [id, doc] of Object.entries(b.characters)) write(`characters/${id}.toon.json`, named(doc, id));

  for (const s of SETS) {
    const doc = setDoc(s);
    fail(`set ${s.id}`, validateSet(doc));
    write(`sets/${s.id}.set.json`, doc);
  }
  for (const sh of SHOTS) {
    const doc = b.scenes[sh.id];
    const assets = { characters: Object.fromEntries(Object.keys(doc.characters).map((c) => [c, b.characters[c]])) };
    const v = validateScene(doc, assets);
    fail(`scene ${sh.id}`, v);
    if (v.issues.length) throw new Error(`scene ${sh.id}: ${JSON.stringify(v.issues)}`);
    compileScene(doc, assets);
    write(`scenes/${sh.id}.scene.json`, doc);
  }
  fail("sequence", validateSequence(b.sequence));
  write("sequences/the-queue.sequence.json", b.sequence);

  const tagsOf: Record<string, { name: string; role: string; notes: string; tags: string[] }> = {
    bus: { name: "Bus 88", role: "vehicle", notes: "A 10 m city bus, drawn in code (rigs.ts): drives by (`drive`), and at the stop arrives, opens and closes its doors and leaves (fixture clips).", tags: ["vehicle", "fixture"] },
    car: { name: "Car", role: "vehicle", notes: "A 4 m hatchback for the traffic, recoloured per drive-by.", tags: ["vehicle"] },
    wc: { name: "Portable toilet", role: "fixture", notes: "The stop's portable toilet: the door opens and closes, the slot shows occupied / vacant.", tags: ["fixture"] },
  };
  const manifest: Manifest = parseManifest({
    format: "animestudio-project",
    version: 1,
    name: "The Queue",
    width: W,
    height: H,
    fps: FPS,
    cast: [
      ...CAST.map((m) => ({ id: m.id, name: m.name, file: `characters/${m.id}.toon.json`, role: m.role, notes: m.notes, tags: m.tags, source: { builder: "cartoon", look: m.look, options: m.options } })),
      ...Object.entries(tagsOf).map(([id, t]) => ({ id, file: `characters/${id}.toon.json`, ...t })),
    ],
    sets: SETS.map((s) => ({ id: s.id, name: s.name, file: `sets/${s.id}.set.json` })),
    scenes: SHOTS.map((sh) => ({ id: sh.id, name: sh.name, file: `scenes/${sh.id}.scene.json`, set: sh.set })),
    sequences: [{ id: "the-queue", name: "The Queue", file: "sequences/the-queue.sequence.json" }],
  });
  write("project.animestudio.json", manifest);

  // The app's own whole-project check, on an in-memory copy of the folder; and the archive.
  const host = createMemoryHost({ storage: null, ui: { download: () => {} } });
  const files: Record<string, Uint8Array> = {};
  const walk = (d: string, rel = "") => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      if (f.name.startsWith(".")) continue;
      const p = join(d, f.name), r = rel ? `${rel}/${f.name}` : f.name;
      if (f.isDirectory()) walk(p, r);
      else files[r] = new Uint8Array(readFileSync(p));
    }
  };
  walk(PROJECT);
  for (const [r, data] of Object.entries(files)) host.fs.write(`/p/${r}`, data);
  const problems = await checkProject(host, "/p", manifest);
  if (problems.length) throw new Error(`the app's project check: ${JSON.stringify(problems, null, 2)}`);
  mkdirSync(OUT, { recursive: true });
  // The archive exactly as the app exports one (its own zip of the folder).
  await host.exportArchive("/p", "/the-queue.animestudio");
  writeFileSync(join(OUT, "the-queue.animestudio"), host.fs.read("/the-queue.animestudio"));
  console.log(`project: ${PROJECT} (${Object.keys(files).length} files, app check: no problems); archive: ${join(OUT, "the-queue.animestudio")}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes("--sound")) await import("./sound");
  const built = directFilm({ strict: process.argv.includes("--strict") });
  await writeProject(built);
  const total = built.sequence.shots.reduce((a, s) => a + (s.duration ?? 0), 0);
  console.log("shots:", built.sequence.shots.map((s) => `${s.scene} ${s.from ?? 0}+${s.duration}`).join(" | "), `total ${total.toFixed(2)} s (planned ${END})`);
}
