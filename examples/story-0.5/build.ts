/**
 * "Out of Line" — the animeStudio 0.5 short film (3:04, 1920×1080, 30 fps, voiced lines in speech balloons).
 *
 * Logline: a doodle girl on a notebook page chases her dog through the worlds of an animation
 * engine — every world redraws her in its own style — and, when the storm walls him in, she
 * rewrites her own style to get him back.
 *
 * Acts
 *   I   The page    (desk, page, edge)    a laptop types the characters into being; Nib and Comma
 *                                         wake up as doodles; the ball rolls off the page and Comma
 *                                         jumps after it into the swirl; Nib follows.
 *   II  The worlds  (town, meadow, alley)  Cartoon Town (modern; every build, heavy included; the
 *                                         sneak past the guard dog), the painted meadow (horses,
 *                                         sheep, rabbit, Pom; a trip and getUp; storm, fire), the
 *                                         anime alley (rain; the crates fall and wall Comma in; she
 *                                         cries, retypes her style and comes back a hero).
 *   III Home        (dawn, home, deskEnd, end)  the ball handed back at dawn; she writes the way home
 *                                         as a line of scene JSON; falls back through every style;
 *                                         the toss-and-catch callback; pull back to the desk; card.
 *
 * Shot list (start → length, seconds)
 *    1 desk       0.00 → 12.60   night desk, laptop typing the cast, notebook on its stand
 *    2 page      12.60 → 14.60   doodles drawn in line by line, the toss, the ball rolls away
 *    3 edge      27.20 →  9.20   the page's edge over the vortex; Comma jumps; Nib teeters, jumps
 *    4 town      36.40 → 35.92   Cartoon Town: redrawn modern, the townsfolk, the run, the sneak
 *    5 meadow    72.32 → 26.25   painted meadow: gallop, the cat, trip/getUp, storm, lightning, fire
 *    6 alley     98.57 → 35.26   anime TV in the rain: physics crates, tears, the hero swap, blast
 *    7 dawn     133.83 → 14.51   anime film at dawn: the ball handed back, the written iris
 *    8 home     148.34 → 14.60   style montage, home as a coloured doodle, toss-and-catch
 *    9 deskEnd  162.94 →  9.50   pull back from the page; the render finishes; lamp off
 *   10 end      172.44 → 12.00   wordmark, npm i @anime-studio/kit, repo and docs links
 *                                total 184.44 s
 *
 * Render (from the repo root)
 *   npx tsx examples/story-0.5/eleven.ts         voices, score and effects from ElevenLabs → audio/eleven/ (cached)
 *   npx tsx examples/story-0.5/sound.ts          the offline fallback: a synthesized score and effects → audio/*.mp3
 *   pnpm story:0.5                               the film → animestudio-story.mp4 (CRF 19; CRF=…)
 *   npx tsx examples/story-0.5/build.ts list     shot starts and lengths
 *   … build.ts shot <id> 1,2.5,4                 stills of one shot (local times) → out/<id>.png
 *   … build.ts preview 40,80                     stills of the film (global times) → out/preview.png
 *   … build.ts contact 24                        a contact sheet → out/contact.png
 *   … build.ts poster 140                        poster.jpg from one frame
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type SceneDoc, type SequenceDoc, frameToSVG } from "@anime-studio/core";
import { Rasterizer, loadEvaluable, mixAudio, renderVideo, writeWav } from "../../packages/cli/src/index";
import { AUDIO, dir, out, sceneDoc } from "./common";
import { ACT_OF } from "./eleven";
import { SHOT_LIST } from "./shots";

// --- Build every scene and the sequence ---
const ids = Object.keys(SHOT_LIST);
const shots = ids.map((id) => SHOT_LIST[id]());
const LEN = shots.map((s) => s.duration);
const START = LEN.map((_, i) => LEN.slice(0, i).reduce((a, x) => a + x, 0));
const TOTAL = START.at(-1)! + LEN.at(-1)!;
// The music: each act's ElevenLabs cue from the shot's offset in the act (else the synthesized score).
const actStart = (act: string) => START[ids.findIndex((id) => ACT_OF[id] === act)];
const docs: SceneDoc[] = shots.map((s, i) => {
  const act = ACT_OF[ids[i]];
  return sceneDoc(s, START[i], act && AUDIO[act] ? { audio: act, from: START[i] - actStart(act) } : undefined);
});
ids.forEach((id, i) => writeFileSync(join(out, `${id}.scene.json`), JSON.stringify(docs[i], null, 1)));
const seq: SequenceDoc = {
  format: "toon-sequence", version: 1, width: 1920, height: 1080, fps: 30,
  scenes: Object.fromEntries(ids.map((id) => [id, `${id}.scene.json`])),
  shots: ids.map((id, i) => ({ scene: id, ...(shots[i].transition ? { transition: shots[i].transition } : {}) })) as SequenceDoc["shots"],
};
const seqFile = join(out, "story.sequence.json");
writeFileSync(seqFile, JSON.stringify(seq, null, 1));
export { START, TOTAL };

// --- Modes ---
async function sheet(ev: { frameAtTime: (t: number) => any }, times: number[], file: string, w = 640, cols = Number(process.env.COLS ?? 3)) {
  const raster = new Rasterizer({ width: w, height: Math.round((w * 9) / 16) });
  const files = times.map((t, i) => {
    const f = join(out, `p${i}.png`);
    writeFileSync(f, raster.png(frameToSVG(ev.frameAtTime(t))));
    return f;
  });
  const rows: string[] = [];
  for (let i = 0; i < files.length; i += cols) {
    const r = join(out, `row${i}.png`);
    execFileSync("magick", [...files.slice(i, i + cols), "+append", r]);
    rows.push(r);
  }
  execFileSync("magick", [...rows, "-append", file]);
  console.log(file);
}

const [mode = "list", a1, a2] = process.argv.slice(2);
if (mode === "list") {
  console.log(ids.map((id, i) => `${String(i).padStart(2)} ${id.padEnd(10)} ${START[i].toFixed(2).padStart(7)} +${LEN[i].toFixed(2)}`).join("\n"), `\ntotal ${TOTAL.toFixed(2)} s`);
} else if (mode === "shot") {
  // build.ts shot <id> 0.5,2,4 → out/<id>.png (times local to the shot)
  const ev = await loadEvaluable(join(out, `${a1}.scene.json`));
  await sheet(ev, (a2 ?? "0.5").split(",").map(Number), join(out, `${a1}.png`), Number(process.env.PW ?? 640));
} else if (mode === "preview") {
  // build.ts preview 1,20,60 → out/preview.png (global times)
  const ev = await loadEvaluable(seqFile);
  await sheet(ev, (a1 ?? "1").split(",").map(Number), join(out, "preview.png"), Number(process.env.PW ?? 640));
} else if (mode === "svg") {
  const ev = await loadEvaluable(join(out, `${a1}.scene.json`));
  for (const t of (a2 ?? "0").split(",")) writeFileSync(join(out, `${a1}-${t}.svg`), frameToSVG(ev.frameAtTime(Number(t))));
} else if (mode === "contact") {
  // ~24 frames evenly across the film → out/contact.png
  const n = Number(a1 ?? 24);
  const ev = await loadEvaluable(seqFile);
  await sheet(ev, Array.from({ length: n }, (_, i) => ((i + 0.5) * TOTAL) / n), join(out, "contact.png"), 480, 6);
} else if (mode === "poster") {
  const t = Number(a1 ?? 60);
  const ev = await loadEvaluable(seqFile);
  const png = join(out, "poster.png");
  writeFileSync(png, new Rasterizer({ width: 1920, height: 1080 }).png(frameToSVG(ev.frameAtTime(t))));
  execFileSync("magick", [png, "-quality", "88", join(dir, "poster.jpg")]);
  console.log(join(dir, "poster.jpg"), `(t = ${t})`);
} else if (mode === "video") {
  // Rendered in 20 s segments (out/seg/, kept between runs, so a stopped render resumes), joined
  // without re-encoding, then muxed with the whole film's audio mix in one piece (gently compressed
  // and normalised to -16 LUFS, peaks under -1.5 dBTP).
  const target = join(dir, "animestudio-story.mp4");
  const segDir = join(out, "seg");
  mkdirSync(segDir, { recursive: true });
  const SEG = 20;
  const n = Math.ceil(TOTAL / SEG);
  const parts: string[] = [];
  for (let k = 0; k < n; k++) {
    const part = join(segDir, `${String(k).padStart(2, "0")}.mp4`);
    parts.push(part);
    if (existsSync(part)) continue;
    const tmp = `${part}.tmp.mp4`;
    const r = await renderVideo(seqFile, {
      out: tmp, from: k * SEG, to: Math.min(TOTAL, (k + 1) * SEG), mute: true, crf: Number(process.env.CRF ?? 19),
      onProgress: (d, m) => process.stdout.write(`\rsegment ${k + 1}/${n}: ${d}/${m}`),
    });
    renameSync(tmp, part);
    console.log(`\nsegment ${k + 1}/${n}: ${r.frames} frames in ${r.elapsed.toFixed(1)} s`);
  }
  const ev = await loadEvaluable(seqFile);
  const wav = join(out, "mix.wav");
  writeWav(wav, await mixAudio(ev.audio, TOTAL, 0));
  const list = join(segDir, "list.txt");
  writeFileSync(list, parts.map((p) => `file '${p}'`).join("\n"));
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", "acompressor=threshold=-24dB:ratio=2.5:attack=20:release=400,loudnorm=I=-16:TP=-1.5:LRA=9,aresample=48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", target]);
  console.log(`→ ${target}`);
}
