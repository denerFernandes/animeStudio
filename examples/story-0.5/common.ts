/** Shared pieces of the short film: the cached cast, the audio table, action helpers and the scene factory. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ActionDef, SceneDoc, ToonDoc } from "@anime-studio/core";
import { clipSpeed } from "@anime-studio/kit";
import { animals, nibs, town } from "./cast";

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

// --- Audio: the score (one file, carried across the shots) and the effects ---
const AUD = join(dir, "audio");
export const AUDIO: Record<string, string> = Object.fromEntries(
  ["score", "tap", "scribble", "whoosh", "boing", "thud", "pop", "sparkle", "woof", "whine", "rain", "thunder", "crash", "magic", "glitch", "steps", "tiptoe", "wind", "crickets", "hit", "chime", "click", "birds", "gallop", "splash", "zap", "bark"].map((k) => [k, join(AUD, `${k}.mp3`)]),
);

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
/** A spoken line: the mouth lip syncs the text and the line shows in a balloon. */
export const say = (at: number, actor: string, text: string, o: Record<string, unknown> = {}) =>
  act({ at, actor, action: "say", text, bubble: true, duration: Math.max(0.9, text.split(/\s+/).length * 0.32), ...o });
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
}

/** Turns a shot into a scene document: the characters it uses, the audio table, the score carried on from `start`. */
export function sceneDoc(shot: Shot, start: number, scoreVolume = 0.7): SceneDoc {
  const used = new Set((shot.doc.actors ?? []).map((a: { character: string }) => a.character));
  return {
    format: "toon-scene", version: 1, width: W, height: H, fps: FPS, duration: shot.duration, background: "#1d1b3a",
    characters: Object.fromEntries([...used].map((k) => [k, `chars/${k}.toon.json`])),
    audio: AUDIO,
    camera: { x: W / 2, y: H / 2, zoom: 1 },
    ...shot.doc,
    props: [...(shot.doc.props ?? []), { id: "sign", art: signature(), x: 0, y: 0, z: 2000, parallax: 0 }],
    script: [
      { at: 0, action: "sound", audio: "score", volume: (shot.music ?? 1) * scoreVolume, from: start },
      ...shot.doc.script,
    ],
  } as unknown as SceneDoc;
}
