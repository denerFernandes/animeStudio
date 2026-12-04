/**
 * The director path: a staging (blocks + beats) + timed lines + a kit → a whole sequence, with
 * `check()` run first. No audio is needed: the lines carry estimated word timings, and the
 * director lip-syncs every line from them.
 *
 *   npx tsx skills/animestudio-script/examples/director.ts            (add --strict before a render)
 *
 * Writes out/director/{characters/*.toon.json, <block>.scene.json, episode.sequence.json,
 * sheet.png}. Validate with:
 *
 *   npx tsx packages/cli/src/bin.ts validate skills/animestudio-script/examples/out/director/*.json
 *   npx tsx packages/cli/src/bin.ts debug skills/animestudio-script/examples/out/director/episode.sequence.json
 *
 * Script:  "The Kite" — Mia spots a kite; Rex never manages to see it; at dusk he gives up.
 *   Block "park"  (lines 0–2, day):     Mia points up, Rex looks the wrong way, a double take.
 *   Block "bench" (lines 3–4, evening): they sit on the bench; Rex's excuse; Mia's eye-roll line.
 */
import { join } from "node:path";
import type { SceneDoc, ToonDoc } from "@anime-studio/core";
import { type CartoonLook, cartoonCharacter, cartoonInfo } from "@anime-studio/kit";
import { type Kit, type Line, type Staging, check, describeKit, direct } from "@anime-studio/director";
import { OUT, contactSheet, writeJson } from "./sheet";

const dir = join(OUT, "director");
const W = 1920, H = 1080, GROUND = 900;

// ── Kit: the pieces (cast, sets, props). Built once per series. ───────────────────────────────
const LOOKS: Record<string, CartoonLook> = {
  rex: { name: "Rex", build: "man", skin: "#e9b48f", hair: "sidePart", hairColor: "#3a2a20", top: "shirt", topColor: "#4f86c6", bottom: "pants", bottomColor: "#333a4a", shoes: "sneakers", shoeColor: "#eeeeee" },
  mia: { name: "Mia", build: "woman", female: true, skin: "#b07850", hair: "ponytail", hairColor: "#20150f", top: "tee", topColor: "#ff7a59", bottom: "skirt", bottomColor: "#2f6f6a", shoes: "sneakers", shoeColor: "#ffffff" },
};
const characters: Record<string, ToonDoc> = Object.fromEntries(Object.entries(LOOKS).map(([id, look]) => [id, cartoonCharacter(look)]));

const BENCH_X = 960, SEAT = 95;
const kit: Kit = {
  characters,
  cast: Object.fromEntries(Object.entries(LOOKS).map(([id, look]) => [id, { name: look.name!, scale: 0.9, rig: cartoonInfo(characters[id], look) }])),
  sets: {
    park: {
      ground: { near: GROUND },
      bounds: [-400, 0, W + 400, H],
      layers: [
        { id: "sky", parallax: 0, art: `<rect x="-400" y="-200" width="${W + 800}" height="${H + 400}" fill="#bfe6f7"/>`, moods: ["day", "morning", "afternoon"] },
        { id: "dusk", parallax: 0, art: `<rect x="-400" y="-200" width="${W + 800}" height="${H + 400}" fill="#f4a26b"/>`, moods: ["evening", "night"] },
        { id: "hills", parallax: 0.5, art: `<path d="M-600 820 Q 300 560 1000 760 T 2600 740 L 2600 1300 L -600 1300 Z" fill="#8cc06a" stroke="#2a2a35" stroke-width="3"/>` },
        { id: "lawn", art: `<rect x="-800" y="${GROUND - 30}" width="${W + 1600}" height="500" fill="#6db84f"/>` },
        // The bench is drawn in the set; the mark below says where its seat is.
        { id: "bench", art: `<g stroke="#2a2a35" stroke-width="4"><rect x="${BENCH_X - 230}" y="${GROUND - SEAT - 14}" width="460" height="22" rx="6" fill="#b5713d"/><rect x="${BENCH_X - 230}" y="${GROUND - SEAT - 120}" width="460" height="20" rx="6" fill="#b5713d"/><rect x="${BENCH_X - 210}" y="${GROUND - SEAT + 8}" width="18" height="${SEAT - 8}" fill="#5b4a3a"/><rect x="${BENCH_X + 192}" y="${GROUND - SEAT + 8}" width="18" height="${SEAT - 8}" fill="#5b4a3a"/></g>` },
      ],
      marks: { left: { x: 520 }, right: { x: 1400 }, sky: { x: 1500, y: 250 }, behind: { x: 200, y: 300 }, benchL: { x: BENCH_X - 120, seat: SEAT }, benchR: { x: BENCH_X + 120, seat: SEAT } },
    },
  },
  props: {},
  width: W, height: H, fps: 30,
};

// ── Lines: the soundtrack, timed. Without audio, estimate the timings (~0.3 s a word + pauses). ─
// With real audio, take `s`, `e` and `words` from a TTS's timestamps or an aligner instead.
function timed(speaker: string, text: string, s: number, i: number): Line {
  let t = s;
  const words = text.split(/\s+/).map((w) => {
    const d = 0.12 + 0.045 * w.replace(/[^\p{L}]/gu, "").length;
    const word = { w, s: +t.toFixed(2), e: +(t + d).toFixed(2) };
    t += d + (/[,.!?]$/.test(w) ? 0.18 : 0.04);
    return word;
  });
  return { i, speaker, text, s, e: +(t + 0.25).toFixed(2), words };
}
const script: [string, string, number][] = [
  ["Mia", "Rex, look! A kite!", 0.6],
  ["Rex", "Where? I don't see it.", 2.6],
  ["Mia", "Up there, behind you!", 4.6],
  ["Rex", "Sunsets are better anyway.", 7.6],
  ["Mia", "Sure they are.", 9.8],
];
const lines: Line[] = script.map(([who, text, s], i) => timed(who, text, s, i));

// ── Staging: what happens, relative to the lines. Places are marks or people, never coordinates. ─
const staging: Staging = {
  animation: { anticipation: 1, life: 1 },
  camera: { style: "conversation" },
  blocks: [
    {
      id: "park", set: "park", from: 0, to: 3,
      cast: [{ id: "rex", at: "left", facing: "right" }, { id: "mia", at: "right", facing: "left", emotion: "excited" }],
      beats: [
        { line: 0, word: "look", do: "gesture", who: "mia", clip: "pointUp" },
        { line: 0, word: "kite", do: "look", who: "mia", target: "sky" },
        { line: 1, do: "look", who: "rex", target: "behind" },
        { line: 1, do: "fx", type: "question", who: "rex" },
        { line: 2, word: "behind", do: "take", who: "rex", target: "sky", double: true },
      ],
    },
    {
      id: "bench", set: "park", from: 3, to: 5, mood: "evening", transition: "fade",
      // Nothing moves before a block starts: start them by the bench so they are seated on the cut.
      cast: [{ id: "rex", at: "benchL", emotion: "annoyed" }, { id: "mia", at: "benchR", emotion: "smug" }],
      beats: [
        { line: 3, do: "sit", who: "rex", on: "benchL" },
        { line: 3, do: "sit", who: "mia", on: "benchR" },
        { line: 4, word: "sure", do: "fx", type: "sweat", who: "rex" },
      ],
    },
  ],
};

// 1. Check before anything else: errors are mistakes in the staging; warnings say what was changed.
// `--strict` runs the motion checks on every frame (slower: do it before a final render).
const issues = check(staging, lines, kit, { strict: process.argv.includes("--strict") });
for (const i of issues) console.log(`[${i.severity}] ${i.where}: ${i.message}`);
if (issues.some((i) => i.severity === "error")) process.exit(1);
console.log(`check: ${issues.length} issue(s), no errors. Kit offers: ${describeKit(kit).actions.length} actions`);

// 2. Direct: one continuous scene per block + the sequence that cuts between them.
const { sequence, scenes } = direct(staging, lines, kit);

// 3. Write files the CLI can validate: characters as files, scenes and the sequence pointing at them.
for (const [id, doc] of Object.entries(characters)) writeJson(join(dir, "characters", `${id}.toon.json`), doc);
const files: Record<string, SceneDoc> = {};
for (const [id, scene] of Object.entries(scenes)) {
  const doc = { ...scene, characters: Object.fromEntries(Object.keys(scene.characters).map((c) => [c, `./characters/${c}.toon.json`])) };
  writeJson(join(dir, `${id}.scene.json`), doc);
  files[id] = doc;
}
writeJson(join(dir, "episode.sequence.json"), { ...sequence, scenes: Object.fromEntries(Object.keys(sequence.scenes).map((id) => [id, `./${id}.scene.json`])) });

// 4. Key frames, on each line. Episode time → (shot, scene time): shots play one after the other
// (a crossfade would overlap them by its duration; this staging has none), each from its `from`.
const shotAt = (line: number, dt: number): [SceneDoc, number, string] => {
  const t = lines[line].s + dt;
  let start = 0;
  for (const shot of sequence.shots) {
    if (t < start + shot.duration! || shot === sequence.shots.at(-1)) return [files[shot.scene], (shot.from ?? 0) + t - start, `${shot.scene}: line ${line}`];
    start += shot.duration!;
  }
  throw new Error("unreachable");
};
console.log("shots:", JSON.stringify(sequence.shots));
await contactSheet(
  [shotAt(0, 0.5), shotAt(1, 0.5), shotAt(2, 1.0), shotAt(3, 0.4), shotAt(4, 0.3), shotAt(4, 1.0)],
  characters,
  join(dir, "sheet.png"),
);
