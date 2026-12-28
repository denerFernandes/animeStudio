// Generates the tutorial's narration and the two lines of its cartoon with ElevenLabs, one file per line of
// narration.json, and checks each line: words per minute, peak level, silences inside, and that the
// spoken alignment matches the script. Lines are cached by a hash of their request, so a rerun
// only asks for what changed; the files in audio/ are committed, so building needs no token.
//
//   node --env-file=.env examples/getting-started/narration.mjs [--force key,key]
//
// Output: audio/<key>.mp3 (peak -3 dBFS, 44.1 kHz stereo) and audio/<key>.json (text, hash,
// duration, the API's character timings).

import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const AUDIO = join(here, "audio");
const config = JSON.parse(readFileSync(join(here, "narration.json"), "utf8"));

const hashOf = (x) => createHash("sha1").update(JSON.stringify(x)).digest("hex").slice(0, 16);
const ff = (...args) => execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args]);
const probe = (file, af) => spawnSync("ffmpeg", ["-hide_banner", "-i", file, "-af", af, "-f", "null", "-"], { encoding: "utf8" }).stderr;
const maxVolume = (file) => Number(probe(file, "volumedetect").match(/max_volume: (-?[\d.]+) dB/)[1]);
const duration = (file) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString());
/** Silences of 0.6 s or more between the first and the last word. */
function innerSilences(file, len) {
  const out = probe(file, "silencedetect=noise=-45dB:d=0.6");
  const starts = [...out.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...out.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  return starts.map((s, i) => [s, ends[i] ?? len]).filter(([s, e]) => s > 0.15 && e < len - 0.15);
}
const words = (t) => t.split(/\s+/).filter((w) => /\w/.test(w)).length;

export function lineFiles(key) {
  return { mp3: join(AUDIO, `${key}.mp3`), json: join(AUDIO, `${key}.json`) };
}

async function main() {
  const token = process.env.ELEVENLABS_TOKEN;
  const args = process.argv.slice(2);
  const force = new Set(args[0] === "--force" ? (args[1] ?? "").split(",") : []);
  mkdirSync(AUDIO, { recursive: true });
  const raw = join(tmpdir(), "animestudio-tutorial-raw");
  mkdirSync(raw, { recursive: true });
  const report = [];
  const one = async ([key, { text, voice: who = "maya" }]) => {
    const voice = config.voices[who];
    const body = { text, model_id: config.model, language_code: config.language, voice_settings: voice.settings, seed: config.seed };
    const hash = hashOf({ voice: voice.id, body });
    const f = lineFiles(key);
    const cached = existsSync(f.json) && existsSync(f.mp3) && JSON.parse(readFileSync(f.json, "utf8")).hash === hash;
    if (!cached || force.has(key)) {
      if (!token) throw new Error(`"${key}" needs generating: set ELEVENLABS_TOKEN (node --env-file=.env …)`);
      const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice.id}/with-timestamps?output_format=mp3_44100_192`, {
        method: "POST",
        headers: { "xi-api-key": token, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error(`${key}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
      const data = await r.json();
      const tmp = join(raw, `${key}.mp3`);
      writeFileSync(tmp, Buffer.from(data.audio_base64, "base64"));
      // Stereo first (the upmix changes the level), then the peak to -3 dBFS.
      const wav = join(raw, `${key}.wav`);
      ff("-i", tmp, "-ar", "44100", "-ac", "2", "-af", "pan=stereo|c0=c0|c1=c0", wav);
      ff("-i", wav, "-af", `volume=${(-3 - maxVolume(wav)).toFixed(2)}dB`, "-b:a", "192k", f.mp3);
      rmSync(tmp, { force: true });
      rmSync(wav, { force: true });
      writeFileSync(f.json, JSON.stringify({ hash, key, voice: { id: voice.id, name: voice.name }, text, alignment: data.alignment }, null, 1));
    }
    const meta = JSON.parse(readFileSync(f.json, "utf8"));
    const len = duration(f.mp3);
    const spoken = meta.alignment.character_end_times_seconds.at(-1);
    const wpm = (words(text) / spoken) * 60;
    const peak = maxVolume(f.mp3);
    const gaps = innerSilences(f.mp3, len);
    const same = meta.alignment.characters.join("") === text;
    meta.duration = Number(len.toFixed(3));
    meta.speech = Number(spoken.toFixed(3));
    writeFileSync(f.json, JSON.stringify(meta, null, 1));
    const ok = wpm >= 120 && wpm <= 175 && peak <= -2.9 && !gaps.length && same;
    report.push({ key, file: len.toFixed(2), speech: spoken.toFixed(2), words: words(text), wpm: Math.round(wpm), peak, gaps: gaps.map(([s, e]) => `${s.toFixed(2)}-${e.toFixed(2)}`).join(" "), alignment: same ? "ok" : "DIFFERS", ok: ok ? "ok" : "CHECK", cached: cached && !force.has(key) });
  };
  // Four at a time: the API limits how many requests run at once.
  const queue = Object.entries(config.lines);
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
  console.table(report);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
