/**
 * Builds the sample project ("Puddle Park") into `apps/desktop/sample/puddle-park/` from the
 * repository's examples and a kit builder: three characters (Pip and Pom from
 * `examples/characters`, Gloop from `blobCharacter`), one set (the park of the hello example),
 * two scenes and one sequence. Run with `pnpm --dir apps/desktop sample`; the output is committed
 * and bundled by both hosts (`src/project/sample.ts`).
 */
import { type SceneDoc, type SequenceDoc, type ToonDoc, compileScene, validateScene, validateSequence, validateToon } from "@anime-studio/core";
import { blobCharacter } from "@anime-studio/kit";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applySet } from "../src/project/sets";
import { type Manifest, type SetDoc, parseManifest, validateSet } from "../src/project/schema";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "../../..");
const out = join(here, "../sample/puddle-park");
const read = <T>(p: string): T => JSON.parse(readFileSync(join(repo, p), "utf8")) as T;
const write = (rel: string, value: unknown) => {
  mkdirSync(dirname(join(out, rel)), { recursive: true });
  writeFileSync(join(out, rel), `${JSON.stringify(value, null, 2)}\n`);
};
const check = (what: string, r: { ok: boolean; issues?: { path: string; message: string; severity: string }[]; problems?: { path: string; message: string }[] }) => {
  if (!r.ok) throw new Error(`${what} is invalid:\n${JSON.stringify(r.issues ?? r.problems, null, 2)}`);
};

rmSync(out, { recursive: true, force: true });

// Characters --------------------------------------------------------------------------------
const pip = read<ToonDoc>("examples/characters/pip.toon.json");
const pom = read<ToonDoc>("examples/characters/pom.toon.json");
const gloopLook = { name: "gloop", color: "#7FB8E6", color2: "#D6ECFA", antennae: true, spots: "#5C9BD1" };
const gloop = blobCharacter(gloopLook);
for (const [id, doc] of Object.entries({ pip, pom, gloop })) {
  check(id, validateToon(doc));
  const { $schema: _s, ...rest } = doc as ToonDoc & { $schema?: string };
  write(`characters/${id}.toon.json`, rest);
}

// Audio -------------------------------------------------------------------------------------
for (const f of ["l1.wav", "l2.wav", "l3.wav", "l1.cues.json", "l2.cues.json", "l3.cues.json"]) {
  mkdirSync(join(out, "audio"), { recursive: true });
  copyFileSync(join(repo, "examples/scenes/audio", f), join(out, "audio", f));
}

// The set: the hello example's park ---------------------------------------------------------
const hello = read<SceneDoc & { $schema?: string }>("examples/scenes/hello.scene.json");
const park: SetDoc = {
  format: "animestudio-set",
  version: 1,
  width: hello.width,
  height: hello.height,
  background: hello.background,
  layers: hello.layers ?? [],
  props: [],
  world: { ground: hello.world?.ground ?? 900 },
  marks: [
    { id: "left", x: 420, y: 900 },
    { id: "center", x: 960, y: 900 },
    { id: "right", x: 1460, y: 900 },
  ],
};
check("park set", validateSet(park));
write("sets/park.set.json", park);

// Scene 1: the hello example on the park set ------------------------------------------------
const { $schema: _schema, layers: _layers, ...helloRest } = hello;
const s01 = applySet(
  {
    ...helloRest,
    background: undefined,
    characters: { pip: "../characters/pip.toon.json" },
    audio: Object.fromEntries(Object.entries(hello.audio ?? {}).map(([k, v]) => [k, `../${v}`])),
    lipsync: Object.fromEntries(Object.entries(hello.lipsync ?? {}).map(([k, v]) => [k, `../${v}`])),
  } as SceneDoc,
  park,
);
// The hello scene's own world (gravity, walls for its ball) stays: the set only brings the ground.
s01.world = { ...hello.world, ...s01.world };

// Scene 2: Gloop meets Pom ------------------------------------------------------------------
const s02 = applySet(
  {
    format: "toon-scene",
    version: 1,
    width: 1920,
    height: 1080,
    fps: 60,
    duration: 7,
    characters: { gloop: "../characters/gloop.toon.json", pom: "../characters/pom.toon.json" },
    actors: [
      { id: "gloop", character: "gloop", x: 360, y: 900, scale: 1.5 },
      { id: "pom", character: "pom", x: 1420, y: 912, scale: 1.05, flip: true },
    ],
    script: [
      { at: 0, actor: "gloop", action: "play", clip: "idle", loop: true, layer: -1 },
      { at: 0, actor: "pom", action: "play", clip: "wag", loop: true, layer: -1 },
      { at: 0.4, actor: "gloop", action: "walkTo", x: 980, duration: 2.2 },
      { at: 2.8, actor: "pom", action: "play", clip: "surprise" },
      { at: 3.4, actor: "gloop", action: "play", clip: "wave" },
      { at: 4.6, actor: "pom", action: "play", clip: "hop" },
      { at: 5.2, actor: "gloop", action: "play", clip: "cheer" },
    ],
  } as SceneDoc,
  park,
);

const characters = { pip, pom, gloop };
for (const [id, doc] of Object.entries({ s01, s02 })) {
  const lipsync = Object.fromEntries(Object.entries(doc.lipsync ?? {}).map(([k, ref]) => [k, JSON.parse(readFileSync(join(out, "scenes", ref), "utf8"))]));
  const assets = { characters: Object.fromEntries(Object.keys(doc.characters).map((k) => [k, characters[k as keyof typeof characters]])), lipsync };
  check(id, validateScene(doc, assets));
  compileScene(doc, assets);
  write(`scenes/${id}.scene.json`, doc);
}

// The sequence ------------------------------------------------------------------------------
const ep01: SequenceDoc = {
  format: "toon-sequence",
  version: 1,
  width: 1920,
  height: 1080,
  fps: 60,
  scenes: { s01: "../scenes/s01.scene.json", s02: "../scenes/s02.scene.json" },
  shots: [{ scene: "s01" }, { scene: "s02", transition: { type: "crossfade", duration: 0.8 } }],
};
check("ep01", validateSequence(ep01));
write("sequences/ep01.sequence.json", ep01);

// The manifest ------------------------------------------------------------------------------
const manifest: Manifest = parseManifest({
  format: "animestudio-project",
  version: 1,
  name: "Puddle Park",
  width: 1920,
  height: 1080,
  fps: 60,
  cast: [
    { id: "pip", name: "Pip", file: "characters/pip.toon.json", role: "lead", notes: "A frog in a raincoat. Talks to everyone.", tags: ["frog", "kid"] },
    { id: "pom", name: "Pom", file: "characters/pom.toon.json", role: "supporting", notes: "A round critter with a lot of squash and stretch.", tags: ["critter"] },
    { id: "gloop", name: "Gloop", file: "characters/gloop.toon.json", role: "supporting", notes: "A jelly visitor; still a kit look.", tags: ["monster"], source: { builder: "blob", look: gloopLook } },
  ],
  sets: [{ id: "park", name: "Park", file: "sets/park.set.json" }],
  scenes: [
    { id: "s01", name: "Hello", file: "scenes/s01.scene.json", set: "park" },
    { id: "s02", name: "Gloop meets Pom", file: "scenes/s02.scene.json", set: "park" },
  ],
  sequences: [{ id: "ep01", name: "Episode 1", file: "sequences/ep01.sequence.json" }],
});
write("project.animestudio.json", manifest);
console.log(`Sample project written to ${out}`);
