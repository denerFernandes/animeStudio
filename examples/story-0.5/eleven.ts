/**
 * The film's voices, score and sound effects, generated with ElevenLabs.
 *
 *   npx tsx examples/story-0.5/eleven.ts [voices|sfx|music|all] [--force id,id]
 *
 * Needs `ELEVENLABS_TOKEN` in the environment (the repo's `.env`: `set -a; . ./.env; set +a`).
 * Every asset is cached by a hash of its request: a rerun only asks for what changed (a new line,
 * a reworded prompt, a shot whose length moved under the score), so credits are spent once. The
 * API's answer is kept in out/eleven-raw/ (untracked); the processed files land in audio/eleven/:
 *
 *   voice/<line>.mp3 + voice/<line>.json   a spoken line and its character timings (→ lip sync cues)
 *   sfx/<id>.mp3                           an effect, peak- or loudness-normalised (loops: seamless)
 *   music/<act>.mp3                        one score cue per act, its sections timed to the shots
 *
 * Without these files the film falls back to sound.ts (the synthesized score and effects) and to
 * text-timed lip sync with balloons only.
 */
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const here = import.meta.dirname;
export const ELEVEN = join(here, "audio", "eleven");
const RAW = join(here, "out", "eleven-raw");

// --- Voices ------------------------------------------------------------------------------------------
/** The cast's voices: ElevenLabs premade voices (original voices, no imitation of anyone). */
export const VOICES = {
  // Nib: "Jessica" (young, bright, playful), nudged up 1.5 semitones (tempo kept) to sound like a kid.
  nib: { id: "cgSgspJ2msm6clMCkdW9", name: "Jessica", pitch: 1.09, settings: { stability: 0.35, similarity_boost: 0.8, style: 0.45, use_speaker_boost: true, speed: 1.0 } },
  // Bruno the baker: "Brian" (deep, resonant, comforting) — a big, warm man.
  bruno: { id: "nPczCjzI2devNBz1zQrb", name: "Brian", pitch: 1, settings: { stability: 0.4, similarity_boost: 0.8, style: 0.4, use_speaker_boost: true, speed: 1.0 } },
} as const;
export type VoiceId = keyof typeof VOICES;

export interface Line {
  voice: VoiceId;
  /** What the balloon shows. */
  text: string;
  /** What is spoken, when it differs from the balloon (capitals read as letters). */
  speak?: string;
  /** A thought: whispered with eleven_v3, played as a voice-over (no lip sync). */
  whisper?: boolean;
  settings?: Record<string, number | boolean>;
}

/** Every spoken line, by id (`<shot>_<word>`). */
export const LINES: Record<string, Line> = {
  page_ready: { voice: "nib", text: "Ready? Fetch!", settings: { style: 0.6 } },
  page_wait: { voice: "nib", text: "Comma! Wait!", settings: { style: 0.7, stability: 0.3 } },
  town_colours: { voice: "nib", text: "Whoa... colours!", settings: { style: 0.6 } },
  town_comma: { voice: "nib", text: "Comma?", settings: { stability: 0.5 } },
  town_seen: { voice: "nib", text: "Have you seen my dog?" },
  town_pup: { voice: "bruno", text: "Little white pup? Paper ball?" },
  town_way: { voice: "bruno", text: "Went thataway. Past the park!", settings: { style: 0.5 } },
  town_thanks: { voice: "nib", text: "Thanks!", settings: { style: 0.6 } },
  town_wake: { voice: "nib", text: "Don't wake the big one...", whisper: true },
  meadow_horses: { voice: "nib", text: "Horses!", settings: { style: 0.7 } },
  meadow_comma: { voice: "nib", text: "Comma!", settings: { style: 0.8, stability: 0.3 } },
  alley_there: { voice: "nib", text: "Comma! There you are!", settings: { style: 0.6 } },
  alley_code: { voice: "nib", text: "I'm made of... code?", whisper: true },
  alley_hang: { voice: "nib", text: "HANG ON, COMMA!", speak: "Hang on, Comma!", settings: { style: 0.85, stability: 0.3 } },
  alley_got: { voice: "nib", text: "Got you!", settings: { style: 0.6 } },
  dawn_good: { voice: "nib", text: "Good boy.", settings: { stability: 0.5 } },
  dawn_home: { voice: "nib", text: "Let's go home.", settings: { stability: 0.5 } },
  home_kept: { voice: "nib", text: "I kept my colours!", settings: { style: 0.65 } },
  home_fetch: { voice: "nib", text: "Fetch!", settings: { style: 0.6 } },
  home_tomorrow: { voice: "nib", text: "Same time tomorrow?", settings: { style: 0.5 } },
};

// --- Sound effects -----------------------------------------------------------------------------------
/** `peak`: the loudest sample, dBFS (default -1.5); `lufs`: an integrated loudness instead (ambiences, quiet beds), peaks kept under -1 dBFS. */
export interface Sfx { text: string; duration?: number; loop?: boolean; influence?: number; peak?: number; lufs?: number }
/** The effects the scenes name (the same ids as sound.ts, plus fire). */
export const SFX: Record<string, Sfx> = {
  tap: { text: "Fast light typing on a laptop keyboard, close up, dry, no music", duration: 3, loop: true, lufs: -22 },
  scribble: { text: "A pencil scribbling quickly on paper, drawing lines, close up", duration: 1.5 },
  whoosh: { text: "A quick soft cartoon whoosh swish past the camera", duration: 1, peak: -6 },
  boing: { text: "A cartoon boing, a spring bouncing", duration: 1 },
  thud: { text: "A soft cartoon body thud, a kid landing on the ground", duration: 0.8 },
  pop: { text: "A small light cartoon pop", duration: 0.5 },
  sparkle: { text: "A magical sparkle twinkle shimmer, bright chimes", duration: 1.6 },
  woof: { text: "One single happy bark of a small dog", duration: 0.8 },
  whine: { text: "A small dog whimpering sadly", duration: 1.6 },
  rain: { text: "Steady rain falling on a city alley at night, drips and splashes, no thunder", duration: 10, loop: true, lufs: -15 },
  thunder: { text: "A loud close thunder clap followed by a long low rumble", duration: 4.5 },
  crash: { text: "A stack of heavy wooden crates toppling and crashing onto pavement", duration: 2.5 },
  magic: { text: "A magic portal opening: a swirling whoosh with rising sparkling chimes", duration: 2 },
  glitch: { text: "A digital glitch stutter, data corruption bleeps", duration: 1 },
  steps: { text: "Light quick footsteps of a child running on wet pavement", duration: 4, loop: true, lufs: -21 },
  tiptoe: { text: "Sneaky cartoon tiptoe footsteps, soft and careful", duration: 2.5, loop: true, lufs: -20 },
  wind: { text: "A soft whistling wind gusting, ambience", duration: 10, loop: true, lufs: -20 },
  crickets: { text: "Crickets chirping at night outside a quiet room", duration: 10, loop: true, lufs: -18 },
  hit: { text: "A punchy bright impact hit with a short whoosh, a logo reveal", duration: 1.5 },
  chime: { text: "A gentle bright bell chime, happy and warm", duration: 2 },
  click: { text: "A desk lamp switch click", duration: 0.5 },
  birds: { text: "Birds chirping in a sunny town park, light ambience", duration: 10, loop: true, lufs: -17 },
  gallop: { text: "Two horses galloping past on grass, hoofbeats", duration: 5 },
  zap: { text: "An anime energy beam charging and firing, a bright blast", duration: 2 },
  fire: { text: "A tree on fire, flames crackling and roaring", duration: 6, loop: true, lufs: -18 },
};

// --- Music -------------------------------------------------------------------------------------------
/**
 * A shot's part of the score: one style list per stretch of the shot — the stretches are cut at the
 * shot's `beats` (local times: the storm, the cry, the hero's swap), so the music turns with the picture.
 */
interface Section { shot: string; parts: string[][] }
/** `outro`: a few seconds generated past the act's end and cut off, so the cue does not wind down before its last shot ends. */
interface Cue { styles: string[]; avoid: string[]; sections: Section[]; outro?: string[] }
/** One cue per act; each section lasts exactly its shot (the score is cut with the shots). */
export const MUSIC: Record<string, Cue> = {
  act1: {
    styles: ["whimsical orchestral cartoon score", "instrumental", "celesta", "pizzicato strings", "light woodwinds", "warm", "playful"],
    avoid: ["vocals", "singing", "lyrics", "heavy drums", "electric guitar"],
    sections: [
      { shot: "desk", parts: [["night", "music box and soft piano", "slow, quiet, curious", "gentle"]] },
      { shot: "page", parts: [["bouncy playful main theme", "pizzicato and clarinet", "light percussion", "116 bpm"]] },
      { shot: "edge", parts: [["suspense", "tremolo strings", "hesitant, holding its breath"], ["a big rising swell", "cymbal roll", "the leap"]] },
    ],
    outro: ["falling through a magical swirl", "harp glissandi", "shimmering strings"],
  },
  act2: {
    styles: ["cinematic cartoon adventure score", "instrumental", "orchestral", "expressive", "film score"],
    avoid: ["vocals", "singing", "lyrics", "spoken word"],
    sections: [
      { shot: "town", parts: [["sunny upbeat town theme", "pizzicato, glockenspiel, claps, light drums"], ["sneaky and quiet", "tiptoe pizzicato", "suspense"]] },
      { shot: "meadow", parts: [["pastoral, flutes and harp, golden hour", "gentle and wide"], ["a storm rolling in", "low string drones", "timpani rolls", "ominous"], ["dramatic storm", "lightning", "galloping orchestra", "urgent"]] },
      {
        shot: "alley",
        parts: [
          ["dark rainy night", "a tense low pulse", "synth pads and strings"],
          ["sad solo piano", "quiet, heartbroken"],
          ["mysterious digital shimmer", "rising, building hope", "a long crescendo"],
          ["heroic anime adventure theme", "driving drums and brass", "triumphant"],
          ["warm reunion", "gentle strings and celesta", "happy relief"],
        ],
      },
    ],
    outro: ["warm gentle strings", "calm and happy"],
  },
  act3: {
    styles: ["warm orchestral cartoon score", "instrumental", "heartfelt", "celesta and strings"],
    avoid: ["vocals", "singing", "lyrics"],
    sections: [
      { shot: "dawn", parts: [["dawn, tender and slow, strings and harp"], ["rising magical shimmer", "celesta and harp", "wonder"]] },
      { shot: "home", parts: [["a rush of whooshing harp glissandi", "falling"], ["the bouncy playful main theme, pizzicato and clarinet"]] },
      { shot: "deskEnd", parts: [["quiet night music box", "slowing down to a soft close"]] },
      { shot: "end", parts: [["bright joyful finale, full orchestra, claps", "ends on a big final chord"]] },
    ],
  },
};
/** Which act each shot's score comes from. */
export const ACT_OF: Record<string, string> = Object.fromEntries(Object.entries(MUSIC).flatMap(([act, c]) => c.sections.map((sec) => [sec.shot, act])));

// --- Generation --------------------------------------------------------------------------------------
const API = "https://api.elevenlabs.io";
const manifestFile = join(ELEVEN, "manifest.json");
const hashOf = (x: unknown) => createHash("sha1").update(JSON.stringify(x)).digest("hex").slice(0, 16);

async function post(path: string, body: unknown): Promise<Response> {
  const key = process.env.ELEVENLABS_TOKEN;
  if (!key) throw new Error("ELEVENLABS_TOKEN is not set (set -a; . ./.env; set +a)");
  const r = await fetch(`${API}${path}`, { method: "POST", headers: { "xi-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
  return r;
}
const ff = (...args: string[]) => execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args]);
/** The loudest sample of a file, in dBFS (ffmpeg volumedetect). */
export function maxVolume(file: string): number {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-i", file, "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" });
  const m = r.stderr.match(/max_volume: (-?[\d.]+) dB/);
  if (!m) throw new Error(`volumedetect failed on ${file}`);
  return Number(m[1]);
}
/** The integrated loudness of a file, LUFS (ffmpeg ebur128). */
export function loudness(file: string): number {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-i", file, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8" });
  const m = [...r.stderr.matchAll(/^\s+I:\s+(-?[\d.]+) LUFS/gm)].at(-1);
  if (!m) throw new Error(`ebur128 failed on ${file}`);
  return Number(m[1]);
}
/** Scales a file so its peak sits at `peak` dBFS, or its loudness at `lufs` (optionally pitch-shifted, tempo kept). */
function finish(src: string, dst: string, peak: number, pitch = 1, lufs?: number) {
  const g = lufs === undefined ? peak - maxVolume(src) : Math.min(lufs - loudness(src), -1 - maxVolume(src));
  const af = [pitch !== 1 ? `asetrate=44100*${pitch},aresample=44100,atempo=${(1 / pitch).toFixed(5)}` : "", `volume=${g.toFixed(2)}dB`].filter(Boolean).join(",");
  ff("-i", src, "-af", af, "-ar", "44100", "-ac", "2", "-b:a", "192k", dst);
  // A pitch shift can push the peak up again: settle it.
  if (pitch !== 1) {
    const g2 = peak - maxVolume(dst);
    if (Math.abs(g2) > 0.2) {
      const tmp = `${dst}.tmp.mp3`;
      ff("-i", dst, "-af", `volume=${g2.toFixed(2)}dB`, "-b:a", "192k", tmp);
      execFileSync("mv", [tmp, dst]);
    }
  }
}

interface Job { key: string; hash: string; file: string; run: () => Promise<void> }

async function main() {
  const [what = "all", flag, list] = process.argv.slice(2);
  const force = new Set(flag === "--force" ? (list ?? "").split(",") : []);
  for (const d of ["voice", "sfx", "music"]) mkdirSync(join(ELEVEN, d), { recursive: true });
  mkdirSync(RAW, { recursive: true });
  const manifest: Record<string, string> = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")) : {};
  const jobs: Job[] = [];

  if (what === "voices" || what === "all") {
    for (const [id, line] of Object.entries(LINES)) {
      const v = VOICES[line.voice];
      const text = line.speak ?? line.text;
      const settings = { ...v.settings, ...line.settings };
      const req = line.whisper
        ? { path: `/v1/text-to-speech/${v.id}/with-timestamps?output_format=mp3_44100_128`, body: { text: `[whispers] ${text}`, model_id: "eleven_v3", voice_settings: { stability: 0.5, similarity_boost: 0.8 } } }
        : { path: `/v1/text-to-speech/${v.id}/with-timestamps?output_format=mp3_44100_128`, body: { text, model_id: "eleven_multilingual_v2", voice_settings: settings, seed: 7 } };
      const raw = join(RAW, `voice-${id}.json`);
      const file = join(ELEVEN, "voice", `${id}.mp3`);
      jobs.push({
        key: `voice/${id}`, hash: hashOf({ req, pitch: v.pitch, peak: -3 }), file,
        run: async () => {
          const rawHash = hashOf(req);
          let data: { audio_base64: string; alignment: unknown };
          if (existsSync(raw) && JSON.parse(readFileSync(raw, "utf8")).hash === rawHash) data = JSON.parse(readFileSync(raw, "utf8"));
          else {
            data = await (await post(req.path, req.body)).json();
            writeFileSync(raw, JSON.stringify({ hash: rawHash, ...data }));
          }
          const mp3 = join(RAW, `voice-${id}.mp3`);
          writeFileSync(mp3, Buffer.from(data.audio_base64, "base64"));
          finish(mp3, file, -3, v.pitch);
          writeFileSync(join(ELEVEN, "voice", `${id}.json`), JSON.stringify({ text: line.text, spoken: text, voice: v.name, alignment: data.alignment }));
        },
      });
    }
  }
  if (what === "sfx" || what === "all") {
    for (const [id, s] of Object.entries(SFX)) {
      const body = { text: s.text, duration_seconds: s.duration, loop: !!s.loop, prompt_influence: s.influence ?? 0.45, model_id: "eleven_text_to_sound_v2" };
      const raw = join(RAW, `sfx-${id}-${hashOf(body)}.mp3`);
      const file = join(ELEVEN, "sfx", `${id}.mp3`);
      jobs.push({
        key: `sfx/${id}`, hash: hashOf({ body, peak: s.peak ?? -1.5, lufs: s.lufs }), file,
        run: async () => {
          if (!existsSync(raw)) writeFileSync(raw, Buffer.from(await (await post("/v1/sound-generation?output_format=mp3_44100_128", body)).arrayBuffer()));
          finish(raw, file, s.peak ?? -1.5, 1, s.lufs);
        },
      });
    }
  }
  if (what === "music" || what === "all") {
    const { SHOT_LIST } = await import("./shots");
    for (const [act, cue] of Object.entries(MUSIC)) {
      const shots = cue.sections.map((sec) => SHOT_LIST[sec.shot]());
      const total = shots.reduce((a, sh) => a + sh.duration, 0);
      const sections = cue.sections.flatMap((sec, i) => {
        // The stretches between the shot's beats (none shorter than 3 s, the API's minimum: a short one joins the next).
        const cuts = [0, ...(shots[i].beats ?? []).slice(0, sec.parts.length - 1), shots[i].duration];
        return sec.parts.map((styles, k) => ({ section_name: `${sec.shot} ${k + 1}`, positive_local_styles: styles, negative_local_styles: [], duration_ms: Math.round((cuts[k + 1] - cuts[k]) * 1000), lines: [] }));
      });
      for (let k = sections.length - 1; k > 0; k--) if (sections[k].duration_ms < 3000) { sections[k - 1].duration_ms += sections[k].duration_ms; sections.splice(k, 1); }
      const plan = {
        positive_global_styles: cue.styles,
        negative_global_styles: cue.avoid,
        sections: [...sections, ...(cue.outro ? [{ section_name: "outro", positive_local_styles: cue.outro, negative_local_styles: [], duration_ms: 6000, lines: [] }] : [])],
      };
      const body = { composition_plan: plan, model_id: "music_v1", respect_sections_durations: true };
      const raw = join(RAW, `music-${act}-${hashOf(body)}.mp3`);
      const file = join(ELEVEN, "music", `${act}.mp3`);
      jobs.push({
        key: `music/${act}`, hash: hashOf({ body, v: 2 }), file,
        run: async () => {
          if (!existsSync(raw)) writeFileSync(raw, Buffer.from(await (await post("/v1/music?output_format=mp3_44100_128", body)).arrayBuffer()));
          // Exactly the act's length (a short fade at the very end), loudness-normalised (-18 LUFS).
          ff("-i", raw, "-af", `apad=whole_dur=${total.toFixed(3)},atrim=0:${total.toFixed(3)},afade=t=out:st=${(total - 0.6).toFixed(3)}:d=0.6,loudnorm=I=-18:TP=-2:LRA=11,aresample=44100`, "-ac", "2", "-b:a", "192k", file);
        },
      });
    }
  }

  let spent = 0, failed = 0;
  for (const j of jobs) {
    if (!force.has(j.key.split("/")[1]) && manifest[j.key] === j.hash && existsSync(j.file)) continue;
    try {
      process.stdout.write(`${j.key} … `);
      await j.run();
      manifest[j.key] = j.hash;
      writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 1)}\n`);
      spent++;
      console.log("ok");
    } catch (e) {
      failed++;
      console.log(`FAILED: ${(e as Error).message}`);
    }
  }
  console.log(`${spent} generated, ${jobs.length - spent - failed} cached, ${failed} failed`);
  if (failed) process.exitCode = 1;
}

// (not awaited: the music step imports the shots, which import this module back)
if (process.argv[1]?.endsWith("eleven.ts")) void main().catch((e) => { console.error(e); process.exitCode = 1; });
