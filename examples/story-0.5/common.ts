/** Shared pieces of the short film: the cached cast, the audio table, action helpers and the scene factory. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ActionDef, SceneDoc, ToonDoc } from "@anime-studio/core";
import { type CharacterAlignment, type Vec2, anchorPosition, compileScene, cuesFromAlignment } from "@anime-studio/core";
import { clipSpeed } from "@anime-studio/kit";
import { animals, nibs, town } from "./cast";
import { ACT_OF, ELEVEN, LINES } from "./eleven";

export const dir = import.meta.dirname;
export const out = join(dir, "out");
export const W = 1920;
export const H = 1080;
export const FPS = 30;
export const REPO = "github.com/denerFernandes/animeStudio";
export const DOCS = "denerfernandes.github.io/animeStudio";
export const FONT = "Avenir Next, Helvetica Neue, Arial";
export const MONO = "Menlo, Monaco, monospace";
export const C = {
  ink: "#1d1b3a", indigo: "#2b2766", violet: "#5b4bc4", coral: "#ff6b5b", sun: "#ffc93c", teal: "#2ec4b6",
  cream: "#fbf6ea", paper: "#fbf8ef", rule: "#a9c4e8", margin: "#e79a9a", pencil: "#3a3846",
};

// --- The cast, built once and cached in out/chars (rebuilt when cast.ts or the kit's sources change) ---
function sourceHash(): string {
  const h = createHash("sha1").update(readFileSync(join(dir, "cast.ts")));
  const kit = join(dir, "../../packages/kit/src");
  const walk = (d: string) => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, f.name);
      if (f.isDirectory()) walk(p);
      else h.update(readFileSync(p));
    }
  };
  walk(kit);
  return h.digest("hex");
}
mkdirSync(join(out, "chars"), { recursive: true });
const hashFile = join(out, "chars", ".hash");
const hash = sourceHash();
export let CHARS: Record<string, ToonDoc>;
if (!process.env.REBUILD && existsSync(hashFile) && readFileSync(hashFile, "utf8") === hash) {
  CHARS = JSON.parse(readFileSync(join(out, "chars", "all.json"), "utf8"));
} else {
  CHARS = { ...nibs(), ...town(), ...animals() };
  for (const [id, doc] of Object.entries(CHARS)) writeFileSync(join(out, "chars", `${id}.toon.json`), JSON.stringify(doc));
  writeFileSync(join(out, "chars", "all.json"), JSON.stringify(CHARS));
  writeFileSync(hashFile, hash);
}
writeFileSync(join(out, "chars", "pom.toon.json"), readFileSync(join(dir, "..", "characters", "pom.toon.json")));
CHARS.pom = JSON.parse(readFileSync(join(out, "chars", "pom.toon.json"), "utf8"));

// --- Audio ---
// The ElevenLabs files (eleven.ts → audio/eleven/) when they are there; otherwise the synthesized
// score and effects (sound.ts → audio/*.mp3) and text-timed lip sync.
const AUD = join(dir, "audio");
const FX_IDS = ["tap", "scribble", "whoosh", "boing", "thud", "pop", "sparkle", "woof", "whine", "rain", "thunder", "crash", "magic", "glitch", "steps", "tiptoe", "wind", "crickets", "hit", "chime", "click", "birds", "gallop", "splash", "zap", "bark", "fire"];
const pick = (eleven: string, fallback: string) => (existsSync(eleven) ? eleven : fallback);
export const AUDIO: Record<string, string> = {
  score: join(AUD, "score.mp3"),
  ...Object.fromEntries(FX_IDS.map((k) => [k, pick(join(ELEVEN, "sfx", `${k}.mp3`), join(AUD, `${k}.mp3`))]).filter(([, f]) => existsSync(f))),
  ...Object.fromEntries([...new Set(Object.values(ACT_OF))].map((a) => [a, join(ELEVEN, "music", `${a}.mp3`)]).filter(([, f]) => existsSync(f))),
};
/** The spoken lines that have a voice: their audio id, the mouth cues and how long they last. */
export const VOICE: Record<string, { audio: string; cues: { start: number; end: number; value: string }[]; length: number; whisper: boolean }> = {};
for (const [id, line] of Object.entries(LINES)) {
  const mp3 = join(ELEVEN, "voice", `${id}.mp3`), meta = join(ELEVEN, "voice", `${id}.json`);
  if (!existsSync(mp3) || !existsSync(meta)) continue;
  const al = JSON.parse(readFileSync(meta, "utf8")).alignment as CharacterAlignment;
  const length = al.character_end_times_seconds.at(-1) ?? 1;
  AUDIO[`v_${id}`] = mp3;
  // A whispered thought keeps the mouth shut (a voice-over); a spoken line lip syncs its letters.
  VOICE[line.text] = { audio: `v_${id}`, cues: line.whisper ? [{ start: 0, end: length, value: "X" }] : cuesFromAlignment(al), length, whisper: !!line.whisper };
}

// --- Action helpers ---
export type Track = NonNullable<SceneDoc["tracks"]>[string];
export type Prop = Record<string, any>;
export const act = (o: Record<string, unknown>) => o as ActionDef;
export const play = (at: number, actor: string, clip: string, o: Record<string, unknown> = {}) => act({ at, actor, action: "play", clip, ...o });
export const emo = (at: number, actor: string, value: string, duration = 0.2) => act({ at, actor, action: "pose", control: "emotion", value, duration });
export const pose = (at: number, actor: string, control: string, value: unknown, duration = 0) => act({ at, actor, action: "pose", control, value, duration });
export const view = (at: number, actor: string, value: string, duration = 0) => pose(at, actor, "view", value, duration);
export const look = (at: number, actor: string, target: string | [number, number] | null) => act({ at, actor, action: "lookAt", target });
export const walk = (at: number, actor: string, x: number, o: Record<string, unknown> = {}) => act({ at, actor, action: "walkTo", x, ...o });
export const fx = (at: number, type: string, o: Record<string, unknown> = {}) => act({ at, action: "fx", type, ...o });
export const sfx = (at: number, audio: string, volume = 0.6, o: Record<string, unknown> = {}) => act({ at, action: "sound", audio, volume, ...o });
export const cam = (at: number, o: Record<string, unknown>) => act({ at, action: "camera", ...o });
export const shake = (at: number, amount = 12, duration = 0.35) => act({ at, action: "shake", amount, duration });
export const idle = (...ids: string[]) => ids.map((a) => play(0, a, "idle", { loop: true, layer: -1 }));
/**
 * A spoken line, shown in a balloon. With its ElevenLabs voice (eleven.ts LINES, matched by text)
 * the line plays and the mouth follows the voice's character timings; the balloon stays up for the
 * longer of the voice and the reading time (`duration`). Without one, the mouth lip syncs the text.
 */
export const say = (at: number, actor: string, text: string, o: Record<string, unknown> = {}) => {
  const read = (o.duration as number | undefined) ?? Math.max(0.9, text.split(/\s+/).length * 0.32);
  const v = VOICE[text];
  if (!v) return act({ at, actor, action: "say", text, bubble: true, ...o, duration: read });
  return act({ at, actor, action: "say", text, bubble: true, ...o, audio: v.audio, cues: v.cues, volume: (o.volume as number) ?? 1, duration: Math.max(read, v.length + 0.2) });
};
/** How long a line's voice lasts (its reading time without one). */
export const lineLength = (text: string, fallback = 1.2) => VOICE[text]?.length ?? fallback;
export const balloon = (at: number, o: Record<string, unknown>) => act({ at, action: "fx", type: "speech", ...o });
/** A step from 0 to 1 (or any two values) at time `at`. */
export const step = (at: number, a = 0, b = 1): Track => (at <= 0 ? [[0, b]] : [[0, a], [at - 0.001, a], [at, b]]);
export const fade = (at: number, d = 0.3, a = 0, b = 1): Track => [[0, a], [Math.max(0.001, at), a], [at + d, b]];
export const fadeInOut = (a: number, b: number, d = 0.3): Track => [[0, 0], [Math.max(0.001, a), 0], [a + d, 1], [b - d, 1], [b, 0]];

/**
 * The speed (px/s) at which a gait's planted feet stay put: the clip's natural speed, times the
 * actor's scale, times how long its steps look in the view (`profile` 0.59, `q64` 0.9, `side` 1).
 * `rate` (≤ 1.3) plays the clip faster than natural.
 */
export const VIEW_K: Record<string, number> = { profile: Math.sin((36 * Math.PI) / 180), q64: Math.sin((64 * Math.PI) / 180), side: 1, half: 0.59 };
export function gait(id: string, clip: string, scale: number, viewName = "side", rate = 1) {
  return clipSpeed(CHARS[id], clip) * scale * (VIEW_K[viewName] ?? 1) * rate;
}
export const animalGait = (id: string, clip: string, scale: number) => clipSpeed(CHARS[id], clip) * scale;

export const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const rect = (x: number, y: number, w: number, h: number, fill: string, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;

/** The handle at the top right of every frame. */
export const signature = () =>
  `<text x="${W - 36}" y="54" text-anchor="end" font-family="${FONT}" font-weight="700" font-size="26" fill="#fbf6ea" stroke="#1d1b3a" stroke-width="5" stroke-linejoin="round" paint-order="stroke" opacity="0.85">${REPO}</text>`;

export interface Shot {
  duration: number;
  /** The transition into this shot (sequence). */
  transition?: Record<string, unknown>;
  doc: Record<string, any> & { script: ActionDef[] };
  /** Music volume in this shot. */
  music?: number;
  /** Local times where the score turns (eleven.ts cuts the shot's part of the act's cue there). */
  beats?: number[];
  /** The handle in the corner (default on; off on the end card, which shows the repo itself). */
  signature?: boolean;
}

/**
 * Turns a shot into a scene document: the characters it uses, the audio table and the music — the
 * act's ElevenLabs cue started `from` seconds in (the shot's offset in its act), or the synthesized
 * score carried on from the shot's start in the film. The music ducks under the voices.
 */
export function sceneDoc(shot: Shot, start: number, music: { audio: string; from: number } = { audio: "score", from: start }, scoreVolume = 0.7): SceneDoc {
  const used = new Set((shot.doc.actors ?? []).map((a: { character: string }) => a.character));
  return {
    format: "toon-scene", version: 1, width: W, height: H, fps: FPS, duration: shot.duration, background: "#1d1b3a",
    characters: Object.fromEntries([...used].map((k) => [k, `chars/${k}.toon.json`])),
    audio: AUDIO,
    camera: { x: W / 2, y: H / 2, zoom: 1 },
    ...shot.doc,
    props: [...(shot.doc.props ?? []), ...(shot.signature === false ? [] : [{ id: "sign", art: signature(), x: 0, y: 0, z: 2000, parallax: 0 }])],
    script: [
      { at: 0, action: "sound", audio: music.audio, volume: (shot.music ?? 1) * scoreVolume, from: music.from, duck: 0.35 },
      // (an effect with no file — fire, without the ElevenLabs set — is left out)
      ...shot.doc.script.filter((a) => a.action !== "sound" || (a as { audio: string }).audio in AUDIO),
    ],
  } as unknown as SceneDoc;
}

/**
 * Where actors' anchors are at given times in a shot (compiled without its rigid bodies): used to
 * hand a prop from one anchor to another along a path that starts and ends exactly on them.
 */
export function anchorsAt(shot: Shot, queries: [actor: string, anchor: string, t: number][]): Vec2[] {
  const doc = sceneDoc({ ...shot, doc: { ...shot.doc, props: (shot.doc.props ?? []).map((p: Prop) => ({ ...p, body: undefined })) } }, 0) as SceneDoc & { characters: Record<string, string> };
  const scene = compileScene({ ...doc, characters: Object.fromEntries(Object.keys(doc.characters).map((k) => [k, k])) } as SceneDoc, { characters: CHARS });
  return queries.map(([a, n, t]) => anchorPosition(scene, a, n, t));
}
