/**
 * The sounds and the music of "The Queue", generated with ElevenLabs — the sound effects from text
 * prompts, the music from a composition plan cut to the film's shots — into the project's `audio/`
 * folder as small MP3s:
 *
 *   pnpm tsx examples/desktop-demo/story/sound.ts                 every cue that has no take yet
 *   pnpm tsx examples/desktop-demo/story/sound.ts --only flush,latch   a new take of these cues
 *   pnpm tsx examples/desktop-demo/story/sound.ts --list          the cues, their lengths and levels
 *
 * It needs an ElevenLabs API key in `ELEVENLABS_TOKEN` (the environment, or the repository's
 * `.env`). The raw takes are kept in `out/sound/` (not in the repository) under a hash of their
 * request: a cue whose prompt has not changed is not asked for again. Each take is then trimmed to
 * its first sound, cut to length, faded and levelled with ffmpeg. The MP3s are in the repository,
 * so the project builds without the service.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SHOTS } from "./staging";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO = join(HERE, "../../..");
const AUDIO = join(HERE, "../project/audio");
const TAKES = join(HERE, "out/sound");
const API = "https://api.elevenlabs.io/v1";

/** A sound effect: what to ask for, and how the take is finished. */
interface Cue {
  /** The file in the project's audio folder (without `.mp3`). */
  file: string;
  /** The prompt. */
  text: string;
  /** Seconds asked for (0.5–30). */
  seconds: number;
  /** How closely the take follows the prompt, 0–1 (default 0.5). */
  influence?: number;
  /** A seamless loop (ambiences). */
  loop?: boolean;
  /** Cut to this length (default: `seconds`), with a fade out over `fade` seconds (default 0.12). */
  cut?: number;
  fade?: number;
  /** Mean level of the finished file, dBFS (default −20; its peak is kept under −3 dBFS). */
  level?: number;
  /** Keep the take's own start instead of trimming to its first sound (a swell, an ambience). */
  keepStart?: boolean;
}

export const CUES: Cue[] = [
  // The street.
  { file: "traffic", text: "City street ambience next to a bus stop on a sunny morning: steady light traffic passing at a distance, tyres on asphalt, a soft breeze. No horns, no voices, no music.", seconds: 12, loop: true, keepStart: true, level: -30, fade: 0.4 },
  { file: "car-by", text: "A small car driving past quickly on a city street, close: tyre whoosh with a doppler drop.", seconds: 2.2, keepStart: true, level: -22, fade: 0.3 },
  { file: "bus-by", text: "A big city bus driving past at speed without stopping, close: diesel engine roar rising and falling with a doppler drop, a gust of air.", seconds: 3.6, keepStart: true, level: -18, fade: 0.5 },
  { file: "bus-in", text: "A city bus pulling up to a bus stop: the diesel engine slowing down, brakes squealing, then a pneumatic air brake hiss as it comes to a stop.", seconds: 3.6, keepStart: true, level: -19, fade: 0.3 },
  { file: "doors", text: "Pneumatic bus doors: a sharp hiss of air and a mechanical clunk.", seconds: 1.2, level: -19 },
  { file: "bus-out", text: "A city bus pulling away from a bus stop: an air brake release, the diesel engine revving up and driving off into the distance.", seconds: 4.2, level: -19, fade: 1.2 },
  // The coffee.
  { file: "sip", text: "One quick small sip of hot coffee from a paper cup, close up.", seconds: 0.7, level: -21 },
  { file: "slurp", text: "A long loud slurp of the last drops of a drink through a plastic lid, cartoonish, close up.", seconds: 1.4, level: -19 },
  // The toilet.
  { file: "flush", text: "A toilet flushing inside a small plastic portable toilet cabin, heard from outside: a muffled rush of water and a gurgle.", seconds: 2.4, level: -19, fade: 0.4 },
  { file: "latch", text: "A sliding bolt lock on a plastic door clacking shut: one sharp click-clack.", seconds: 0.6, level: -19 },
  { file: "creak", text: "A light plastic door creaking open on its hinges, short.", seconds: 0.9, level: -23 },
  { file: "rattle", text: "A locked door handle rattled frantically, then two quick knocks on a hollow plastic door.", seconds: 1.3, level: -19 },
  // Cartoon accents.
  { file: "boing", text: "Cartoon spring boing: a single comedic bouncy twang.", seconds: 0.8, influence: 0.6, level: -20 },
  { file: "whoosh", text: "A fast cartoon whoosh as someone dashes past.", seconds: 0.6, influence: 0.6, keepStart: true, level: -20 },
  { file: "patter", text: "Cartoon running footsteps: a fast light pitter-patter of small shoes on a pavement, comedic, getting fainter.", seconds: 1.8, influence: 0.6, level: -21, fade: 0.5 },
  { file: "chime", text: "A soft magical sparkle chime: a twinkling glissando of relief, cartoon.", seconds: 1.4, influence: 0.6, level: -22, fade: 0.4 },
  { file: "trombone", text: "Sad trombone: the classic four-note descending wah wah wah waaah fail sound, solo trombone, comedic.", seconds: 3, influence: 0.7, level: -17, fade: 0.3 },
];

/**
 * The music: one piece in five sections cut where the film changes mood. It stops before the
 * last image, which the sad trombone has to itself.
 */
const shot = Object.fromEntries(SHOTS.map((s) => [s.id, s.s])) as Record<(typeof SHOTS)[number]["id"], number>;
export const MUSIC_END = shot.left + 3.5;
const MUSIC = {
  file: "bed",
  level: -20,
  plan: {
    positive_global_styles: ["playful cartoon underscore", "pizzicato strings", "bassoon", "clarinet", "light percussion", "comedic", "instrumental", "silent film comedy"],
    negative_global_styles: ["vocals", "singing", "electronic", "synthesizer", "heavy drums", "epic", "sad"],
    sections: [
      { section_name: "Late", positive_local_styles: ["fast", "bustling", "running pizzicato", "hurried"], negative_local_styles: ["slow"], duration_ms: Math.round(shot.queue * 1000), lines: [] },
      { section_name: "The queue", positive_local_styles: ["light", "strolling", "relaxed", "sparse", "whimsical"], negative_local_styles: ["fast", "loud"], duration_ms: Math.round((shot.occupied - shot.queue) * 1000), lines: [] },
      { section_name: "Occupied", positive_local_styles: ["sneaky", "suspicious", "tiptoe bassoon", "quiet", "minor"], negative_local_styles: ["fast", "loud"], duration_ms: Math.round((shot.torn - shot.occupied) * 1000), lines: [] },
      { section_name: "Torn", positive_local_styles: ["nervous", "urgent", "ticking", "restless pizzicato", "building tension"], negative_local_styles: ["relaxed", "silence"], duration_ms: Math.round((shot.left - shot.torn) * 1000), lines: [] },
      { section_name: "Left behind", positive_local_styles: ["frantic", "galloping pizzicato", "racing", "full ensemble", "climbs to a final stinger chord on the last beat"], negative_local_styles: ["relaxed", "silence", "fade out"], duration_ms: Math.round((MUSIC_END - shot.left) * 1000), lines: [] },
    ],
  },
};

// ── The service ──────────────────────────────────────────────────────────────────────────────
function token(): string {
  if (process.env.ELEVENLABS_TOKEN) return process.env.ELEVENLABS_TOKEN;
  const env = join(REPO, ".env");
  const line = existsSync(env) ? readFileSync(env, "utf8").split("\n").find((l) => l.startsWith("ELEVENLABS_TOKEN=")) : undefined;
  if (!line) throw new Error("sound: set ELEVENLABS_TOKEN (the environment, or the repository's .env)");
  return line.slice("ELEVENLABS_TOKEN=".length).trim().replace(/^["']|["']$/g, "");
}

async function ask(path: string, body: unknown): Promise<Buffer> {
  const res = await fetch(`${API}${path}`, { method: "POST", headers: { "xi-api-key": token(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`ElevenLabs ${path}: ${res.status} ${(await res.text()).slice(0, 400)}`);
  return Buffer.from(await res.arrayBuffer());
}

/** The raw take of a request: from `out/sound/` when it was made before, else from the service. */
async function take(name: string, path: string, body: unknown, again: boolean): Promise<string> {
  const hash = createHash("sha1").update(path).update(JSON.stringify(body)).digest("hex").slice(0, 12);
  // (A new take of the same request gets a file of its own: the last one made is the one used.)
  const file = (n: number) => join(TAKES, `${name}-${hash}${n ? `-${n}` : ""}.mp3`);
  let n = 0;
  while (existsSync(file(n + 1))) n++;
  if (existsSync(file(n)) && !again) return file(n);
  const out = existsSync(file(n)) ? file(n + 1) : file(n);
  writeFileSync(out, await ask(path, body));
  return out;
}

// ── Finishing ────────────────────────────────────────────────────────────────────────────────
const ffmpeg = (args: string[]) => execFileSync("ffmpeg", ["-hide_banner", "-nostats", "-v", "error", "-y", ...args], { stdio: ["ignore", "pipe", "pipe"] });
/** Mean and peak level of a file after a filter chain (dBFS). */
function levels(file: string, chain: string): { mean: number; peak: number } {
  const log = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", `${chain ? `${chain},` : ""}volumedetect`, "-f", "null", "-"], { encoding: "utf8" }).stderr;
  return { mean: Number(/mean_volume: (-?[\d.]+)/.exec(log)?.[1] ?? -30), peak: Number(/max_volume: (-?[\d.]+)/.exec(log)?.[1] ?? 0) };
}
export const seconds = (file: string) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).trim());

/** Trimmed to its first sound, cut, faded and levelled into the project's audio folder. */
function finish(raw: string, o: { file: string; cut: number; fade: number; level: number; keepStart?: boolean; stereo?: boolean }) {
  const trim = o.keepStart ? "" : "silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.01,";
  const shape = `${trim}atrim=0:${o.cut},afade=t=out:st=${Math.max(0, o.cut - o.fade).toFixed(3)}:d=${o.fade}`;
  const { mean, peak } = levels(raw, shape);
  // Up (or down) to the mean level asked for, never past −3 dBFS at the peak (the mix has room).
  const gain = Math.min(o.level - mean, -3 - peak);
  const out = join(AUDIO, `${o.file}.mp3`);
  ffmpeg(["-i", raw, "-af", `${shape},volume=${gain.toFixed(2)}dB`, "-ac", o.stereo ? "2" : "1", "-ar", "44100", "-b:a", o.stereo ? "128k" : "96k", out]);
  return out;
}

// ── Run ──────────────────────────────────────────────────────────────────────────────────────
async function main() {
  const args = process.argv.slice(2);
  const only = args.includes("--only") ? new Set(args[args.indexOf("--only") + 1].split(",")) : undefined;
  mkdirSync(AUDIO, { recursive: true });
  mkdirSync(TAKES, { recursive: true });
  if (args.includes("--list")) {
    for (const f of [...CUES.map((c) => c.file), MUSIC.file]) {
      const p = join(AUDIO, `${f}.mp3`);
      if (!existsSync(p)) console.log(`${f.padEnd(9)} —`);
      else {
        const l = levels(p, "");
        console.log(`${f.padEnd(9)} ${seconds(p).toFixed(2).padStart(6)} s  mean ${l.mean.toFixed(1)} dB  peak ${l.peak.toFixed(1)} dB`);
      }
    }
    return;
  }
  for (const c of CUES) {
    if (only && !only.has(c.file)) continue;
    const raw = await take(c.file, "/sound-generation?output_format=mp3_44100_128", { text: c.text, duration_seconds: c.seconds, prompt_influence: c.influence ?? 0.5, ...(c.loop ? { loop: true } : {}) }, !!only);
    const out = finish(raw, { file: c.file, cut: c.cut ?? c.seconds, fade: c.fade ?? 0.12, level: c.level ?? -20, keepStart: c.keepStart });
    console.log(`${c.file.padEnd(9)} ${seconds(out).toFixed(2)} s`);
  }
  if (!only || only.has(MUSIC.file)) {
    const raw = await take(MUSIC.file, "/music?output_format=mp3_44100_128", { composition_plan: MUSIC.plan, model_id: "music_v1" }, !!only);
    const out = finish(raw, { file: MUSIC.file, cut: MUSIC_END, fade: 0.25, level: MUSIC.level, keepStart: true, stereo: true });
    console.log(`${MUSIC.file.padEnd(9)} ${seconds(out).toFixed(2)} s (the raw take: ${seconds(raw).toFixed(2)} s)`);
  }
  console.log(`audio: ${AUDIO}`);
}

main().catch((e) => {
  console.error(String(e instanceof Error ? e.message : e));
  process.exit(1);
});
