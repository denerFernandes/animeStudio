/**
 * "What's new in animeStudio 0.3" — a 16:9 video (30 s) of the release, one shot per change: video
 * export without a browser, music that ducks under speech, effects drawn in the right place, faster
 * frames, errors that say what to use. Same cast, sets and sounds as the feature promo
 * (`examples/promo`).
 *
 * It is made the way the release says videos are made now: this script writes the characters, one
 * scene per shot and a sequence to `out/`, and `toon video` (here `renderVideo`) renders the MP4 with
 * its audio mix. The music is one track carried across the shots with `sound.from`.
 *
 *   npx tsx examples/whats-new-0.3/build.ts preview 1.5,8,12.2     (global times → contact sheet)
 *   npx tsx examples/whats-new-0.3/build.ts video
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type ActionDef, type SceneDoc, type SequenceDoc, frameToSVG as frameSvg } from "@anime-studio/core";
import { Rasterizer, loadEvaluable, renderVideo } from "../../packages/cli/src/index";
import { cast } from "../promo/cast";
import { C, FONT, GROUND, H, MONO, W, card, code, signature, stage, street, studio, wordmark } from "../promo/look";
import pkg from "../../package.json" with { type: "json" };

const dir = import.meta.dirname;
const out = join(dir, "out");
const promo = join(dir, "..", "promo");
const audioData = JSON.parse(readFileSync(join(promo, "data", "audio.json"), "utf8")) as {
  files: Record<string, string>;
  cues: Record<string, { start: number; end: number; value: string }[]>;
};
const AUDIO = Object.fromEntries(Object.entries(audioData.files).map(([k, f]) => [k, join(promo, "audio", f)]));

const FPS = 30;
const VERSION = `v${pkg.version}`;
const REPO = "github.com/denerFernandes/animeStudio";
const characters = cast();
type Track = NonNullable<SceneDoc["tracks"]>[string];
type Prop = Record<string, unknown>;

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fx = (at: number, type: string, o: Record<string, unknown> = {}) => ({ at, action: "fx", type, ...o }) as ActionDef;
const play = (at: number, actor: string, clip: string, o: Record<string, unknown> = {}) => ({ at, actor, action: "play", clip, ...o }) as ActionDef;
const emo = (at: number, actor: string, value: string, duration = 0.25) => ({ at, actor, action: "pose", control: "emotion", value, duration }) as ActionDef;
const view = (at: number, actor: string, value: string, duration = 0) => ({ at, actor, action: "pose", control: "view", value, duration }) as ActionDef;
const idle = (...ids: string[]) => ids.map((a) => play(0, a, "idle", { loop: true, layer: -1 }));
const sfx = (at: number, audio: string, volume = 0.5) => ({ at, action: "sound", audio, volume }) as ActionDef;
const cardProp = (n: number, title: string, sub: string, at: number, end: number) => ({
  prop: { id: "card", art: card(n, title, sub), x: -1300, y: 44, z: 150, parallax: 0 },
  tracks: { "props.card.x": [[0, -1300], [at, -1300], [at + 0.45, 44, "backOut"], [end - 0.5, 44], [end - 0.15, -1300, "easeIn"]] as Track },
});
const pop = (at: number, to = 1): Track => [[0, 0], [at, 0], [at + 0.22, to * 1.15, "easeOut"], [at + 0.4, to, "sineInOut"]];
const fade = (at: number, d = 0.3): Track => [[0, 0], [at, 0], [at + d, 1]];
/** A rounded chip of text, centred on its origin. */
const chip = (t: string, fill: string = C.sun, ink: string = C.ink, size = 40, font = FONT) => {
  const w = t.length * size * (font === MONO ? 0.62 : 0.56) + 70;
  return `<g font-family="${font}"><rect x="${-w / 2}" y="${-size}" width="${w}" height="${size * 2}" rx="${size}" fill="${fill}"/>
  <text x="0" y="${size * 0.36}" text-anchor="middle" font-size="${size}" font-weight="800" fill="${ink}">${esc(t)}</text></g>`;
};
/** One line of monospaced text (origin: its left baseline). */
const mono = (t: string, fill = "#e8e6ff", size = 28, weight = 400) =>
  `<text x="0" y="0" font-family="${MONO}" font-size="${size}" font-weight="${weight}" fill="${fill}" xml:space="preserve">${esc(t)}</text>`;
/** A dark rounded panel with window dots (origin: its top left). */
const panel = (w: number, h: number) => code([], w).replace(/height="66"/, `height="${h}"`);

// The global timeline: shot lengths, and where each starts (the music's `from` in each scene).
const LEN = [2.4, 4.4, 6.4, 5.4, 4.0, 4.0, 3.4];
const START = LEN.map((_, i) => LEN.slice(0, i).reduce((a, b) => a + b, 0));
const TOTAL = START[6] + LEN[6];

const scene = (i: number, art: string, extra: Partial<SceneDoc> & { props?: Prop[]; script: ActionDef[] }, music: Record<string, unknown> = {}): SceneDoc => ({
  format: "toon-scene", version: 1, width: W, height: H, fps: FPS, duration: LEN[i], background: C.cream,
  characters: Object.fromEntries(Object.keys(characters).map((k) => [k, `chars/${k}.toon.json`])),
  audio: AUDIO,
  camera: { x: W / 2, y: H / 2, zoom: 1 },
  layers: [{ id: "set", art }],
  ...extra,
  props: [...(extra.props ?? []), { id: "sign", art: signature(REPO), x: 0, y: 0, z: 200, parallax: 0 }],
  script: [
    // One music track across every shot: each scene starts it where the last one stopped.
    { at: 0, action: "sound", audio: "music", volume: 0.34, from: START[i], loop: true, ...music },
    ...(i ? [sfx(0, "whoosh", 0.4)] : []),
    ...extra.script,
  ],
}) as SceneDoc;

// --- 1. Title ------------------------------------------------------------------------------------------
function title(): SceneDoc {
  return scene(0, stage(), {
    actors: [
      { id: "maya", character: "maya", x: 380, y: GROUND, scale: 1.05, z: 1 },
      { id: "kai", character: "kai", x: 1540, y: GROUND, scale: 1.05, flip: true, z: 1 },
    ],
    props: [
      { id: "logo", art: wordmark(170), x: W / 2, y: 380, z: 50, parallax: 0, scale: 0 },
      { id: "ver", art: chip(`${VERSION} · what's new`), x: W / 2, y: 560, z: 50, parallax: 0, scale: 0 },
    ],
    tracks: {
      "props.logo.scale": pop(0.1),
      "props.ver.scale": pop(0.55),
      "actors.maya.y": [[0, GROUND + 700], [0.2, GROUND + 700], [0.6, GROUND, "backOut"]],
      "actors.kai.y": [[0, GROUND + 700], [0.35, GROUND + 700], [0.75, GROUND, "backOut"]],
    },
    script: [
      ...idle("maya", "kai"),
      emo(0, "maya", "joy", 0), emo(0, "kai", "excited", 0),
      view(0, "maya", "half"), view(0, "kai", "half"),
      play(0.9, "maya", "wave", { duration: 1.4 }),
      play(1.0, "kai", "cheer", { duration: 1.3 }),
      fx(0.2, "sparkle", { x: 640, y: 300 }), fx(0.6, "sparkle", { x: 1290, y: 560 }),
      sfx(0.1, "sparkle"), sfx(0.55, "pop"),
    ],
  }, { fadeIn: 0.4 });
}

// --- 2. One command, one video ---------------------------------------------------------------------------
function video(): SceneDoc {
  const L = LEN[1];
  const c = cardProp(1, "One command, one video", "No browser: frames drawn in parallel with resvg, streamed into ffmpeg", 0.2, L);
  const PX = 140, PY = 300;
  const blocks = 16;
  const formats = ["mp4", "webm", "mov", "gif", "PNG frames"];
  const fxs = [330, 560, 790, 1010, 1290];
  return scene(1, studio(), {
    actors: [{ id: "otto", character: "otto", x: 1640, y: GROUND, scale: 0.95, flip: true, z: 1 }],
    props: [
      c.prop,
      { id: "term", art: panel(1300, 330), x: PX, y: PY, z: 40, parallax: 0, opacity: 0 },
      { id: "cmd", art: mono("$ toon video episode.sequence.json -o episode.mp4", C.sun, 30, 700), x: PX + 34, y: PY + 100, z: 41, parallax: 0, opacity: 0 },
      { id: "lab", art: mono("frames", "#b9b4e8"), x: PX + 34, y: PY + 170, z: 41, parallax: 0, opacity: 0 },
      ...Array.from({ length: blocks }, (_, k) => ({
        id: `b${k}`, art: `<rect x="0" y="-24" width="40" height="30" rx="5" fill="${C.teal}"/>`, x: PX + 180 + k * 48, y: PY + 170, z: 41, parallax: 0, opacity: 0,
      })),
      { id: "count", art: mono("888 / 888", "#e8e6ff"), x: PX + 960, y: PY + 170, z: 41, parallax: 0, opacity: 0 },
      { id: "done", art: mono("✓ episode.mp4 · 1920×1080 · 60 fps · audio mixed", "#7ee08a", 28, 700), x: PX + 34, y: PY + 240, z: 41, parallax: 0, opacity: 0 },
      ...formats.map((t, k) => ({ id: `f${k}`, art: chip(t, k ? C.cream : C.coral, C.ink, 34), x: fxs[k], y: 760, z: 50, parallax: 0, scale: 0 })),
    ],
    tracks: {
      ...c.tracks,
      "props.term.opacity": fade(0.45, 0.25),
      "props.cmd.opacity": fade(0.6, 0.15),
      "props.lab.opacity": fade(1.0, 0.1),
      ...Object.fromEntries(Array.from({ length: blocks }, (_, k) => [`props.b${k}.opacity`, fade(1.05 + k * 0.06, 0.05)])),
      "props.count.opacity": fade(2.0, 0.1),
      "props.done.opacity": fade(2.15, 0.15),
      ...Object.fromEntries(formats.map((_, k) => [`props.f${k}.scale`, pop(2.5 + k * 0.12)])),
    },
    script: [
      ...idle("otto"),
      emo(0, "otto", "happy", 0), view(0, "otto", "half"),
      play(0.6, "otto", "present", { duration: 1.8 }),
      play(2.6, "otto", "clap", { duration: 1.2 }),
      sfx(2.15, "bell", 0.35),
      ...formats.map((_, k) => sfx(2.5 + k * 0.12, "pop", 0.35)),
    ],
  });
}

// --- 3. Music that ducks under every line ----------------------------------------------------------------
const LINE = 0.55;
function duck(): SceneDoc {
  const L = LEN[2];
  const c = cardProp(2, "Music that ducks under every line", "fadeIn · fadeOut · loop · duck: the level dips while anyone speaks", 0.2, L);
  const cues = audioData.cues.maya;
  const end = LINE + cues[cues.length - 1].end;
  const MX = 1430, MY = 820, SEG = 10;
  // The meter follows audioGain: down to 30 % 0.15 s before the line, back over 0.4 s after it.
  const seg = (k: number): Track => k < 3
    ? [[0, 1]]
    : [[0, 1], [LINE - 0.15 + (SEG - k) * 0.012, 1], [LINE + (SEG - k) * 0.012, 0.12], [end + (k - 3) * 0.05, 0.12], [end + 0.05 + (k - 3) * 0.05, 1]];
  return scene(2, studio(), {
    actors: [{ id: "maya", character: "maya", x: 700, y: GROUND, scale: 1.0, z: 1 }],
    props: [
      c.prop,
      { id: "bubble", art: `${chip("“Hi! I'm made of pure JSON… and I can talk!”", "#ffffff", C.ink, 32)}`, x: 760, y: 300, z: 60, parallax: 0, scale: 0 },
      { id: "meterBg", art: `<rect x="-90" y="${-SEG * 44 - 30}" width="180" height="${SEG * 44 + 50}" rx="26" fill="${C.ink}" opacity="0.92"/>`, x: MX, y: MY, z: 40, parallax: 0 },
      ...Array.from({ length: SEG }, (_, k) => ({
        id: `m${k}`, art: `<rect x="-60" y="-34" width="120" height="34" rx="8" fill="${k > 7 ? C.coral : k > 4 ? C.sun : C.teal}"/>`, x: MX, y: MY - k * 44, z: 41, parallax: 0,
      })),
      { id: "mlab", art: `<text x="0" y="0" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="34" fill="${C.ink}">♪ music</text>`, x: MX, y: MY + 70, z: 41, parallax: 0 },
      { id: "json", art: chip(`"duck": 0.3`, C.ink, C.sun, 30, MONO), x: MX, y: MY + 140, z: 41, parallax: 0, scale: 0 },
    ],
    tracks: {
      ...c.tracks,
      ...Object.fromEntries(Array.from({ length: SEG }, (_, k) => [`props.m${k}.opacity`, seg(k)])),
      "props.bubble.scale": [[0, 0], [LINE, 0], [LINE + 0.25, 1.05, "easeOut"], [LINE + 0.4, 1], [end + 0.1, 1], [end + 0.35, 0, "easeIn"]],
      "props.json.scale": pop(0.4),
    },
    script: [
      ...idle("maya"),
      emo(0, "maya", "happy", 0), view(0, "maya", "half"),
      { at: LINE, actor: "maya", action: "say", audio: "maya", cues } as ActionDef,
      play(LINE + 1.4, "maya", "present", { duration: 1.6 }),
      emo(LINE + 3.6, "maya", "joy", 0.2),
      play(end + 0.1, "maya", "wave", { duration: 0.9 }),
    ],
  }, { duck: 0.3 });
}

// --- 4. Effects in the right place -----------------------------------------------------------------------
function effects(): SceneDoc {
  const L = LEN[3];
  const c = cardProp(3, "Effects in the right place", "Speed lines behind the actors · a burst where the punch lands · a flame aura", 0.2, L);
  const FLOOR = 1000;
  const HIT = 3.55;
  return scene(3, street(), {
    actors: [
      { id: "kai", character: "kai", x: -200, y: FLOOR, scale: 1.0, z: 1 },
      { id: "otto", character: "otto", x: 1290, y: FLOOR, scale: 0.95, flip: true, z: 1 },
    ],
    props: [c.prop],
    tracks: c.tracks,
    script: [
      ...idle("kai", "otto"),
      emo(0, "kai", "determined", 0), view(0, "kai", "q64"),
      emo(0, "otto", "smug", 0), view(0, "otto", "half"),
      { at: 0.1, actor: "kai", action: "walkTo", x: 1100, clip: "run", duration: 1.2 } as ActionDef,
      fx(0.15, "speedLines", { angle: 0, duration: 1.2 }),
      fx(1.0, "dust", { actor: "kai", anchor: "origin" }),
      view(1.35, "kai", "half", 0.2),
      play(1.45, "kai", "power", { duration: 1.8 }),
      fx(1.5, "aura", { actor: "kai", duration: 3.4 }),
      emo(1.6, "otto", "scared", 0.2),
      // The punch reads side-on: turn back towards Otto for it.
      view(HIT - 0.55, "kai", "q64", 0.15),
      play(HIT - 0.3, "kai", "punch", { duration: 0.7, fadeIn: 0.05 }),
      fx(HIT, "burst", { actor: "otto" }),
      { at: HIT, action: "shake", duration: 0.25, amount: 12 } as ActionDef,
      emo(HIT, "otto", "dead", 0.05),
      { at: HIT + 0.02, actor: "otto", action: "fall" } as ActionDef,
      fx(HIT + 0.6, "stars", { actor: "otto", duration: 1.2 }),
      sfx(0.1, "steps", 0.3),
      sfx(1.5, "sparkle", 0.4),
      sfx(HIT, "punch", 0.6),
      sfx(HIT + 0.6, "birdie", 0.4),
    ],
  });
}

// --- 5. Faster frames ------------------------------------------------------------------------------------
function speed(): SceneDoc {
  const L = LEN[4];
  const c = cardProp(4, "Frames 2–8× faster", "The same pixels, byte for byte · a benchmark on every CI run", 0.2, L);
  const X0 = 420, PXMS = 6;
  const rows: [string, number, number, number][] = [["dialogue, two characters", 31, 13, 400], ["a fight", 131, 54, 660]];
  const bar = (ms: number, fill: string) => `<rect x="0" y="-30" width="${ms * PXMS}" height="60" rx="30" fill="${fill}"/>`;
  const label = (t: string, fill: string, size = 34) => `<text x="0" y="12" font-family="${FONT}" font-weight="800" font-size="${size}" fill="${fill}">${esc(t)}</text>`;
  return scene(4, studio(), {
    actors: [{ id: "nell", character: "nell", x: 1770, y: GROUND, scale: 0.9, flip: true, z: 1 }],
    props: [
      c.prop,
      ...rows.flatMap(([name, old, now, y], k) => [
        { id: `n${k}`, art: label(name, C.ink, 32), x: X0, y: y - 70, z: 40, parallax: 0, opacity: 0 },
        { id: `o${k}`, art: bar(old, "#cfc6b4"), x: X0, y, z: 40, parallax: 0, opacity: 0 },
        { id: `ol${k}`, art: label(`before: ${old} ms`, "#8a8170"), x: X0 + old * PXMS + 20, y, z: 40, parallax: 0, opacity: 0 },
        { id: `w${k}`, art: bar(now, C.teal), x: X0, y, z: 41, parallax: 0, scale: 0 },
        { id: `wl${k}`, art: label(`now: ${now} ms`, "#1f8f84"), x: X0 + 4, y: y + 70, z: 42, parallax: 0, opacity: 0 },
        { id: `x${k}`, art: chip(`${(old / now).toFixed(1)}× faster`, C.coral, "#ffffff", 28), x: X0 + 360, y: y + 62, z: 42, parallax: 0, scale: 0 },
      ]),
    ],
    tracks: {
      ...c.tracks,
      ...Object.fromEntries(rows.flatMap((_, k) => [
        [`props.n${k}.opacity`, fade(0.5 + k * 0.15)],
        [`props.o${k}.opacity`, fade(0.5 + k * 0.15)],
        [`props.ol${k}.opacity`, fade(0.6 + k * 0.15)],
        [`props.w${k}.scale`, pop(1.3 + k * 0.35)],
        [`props.wl${k}.opacity`, fade(1.55 + k * 0.35, 0.15)],
        [`props.x${k}.scale`, pop(1.7 + k * 0.35)],
      ])),
    },
    script: [
      ...idle("nell"),
      emo(0, "nell", "calm", 0), view(0, "nell", "half"),
      emo(1.7, "nell", "surprised", 0.15),
      emo(2.5, "nell", "joy", 0.25),
      play(2.5, "nell", "clap", { duration: 1.3 }),
      sfx(1.7, "pop", 0.4), sfx(2.05, "pop", 0.4),
    ],
  });
}

// --- 6. Errors that say what to use ----------------------------------------------------------------------
function errors(message: string): SceneDoc {
  const L = LEN[5];
  const c = cardProp(5, "Errors that say what to use", "Every mistake at once · tall characters fit · SVG sanitized", 0.2, L);
  const PX = 140, PY = 290;
  // The engine's own message, wrapped to the panel.
  const words = message.split(" ");
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (last + " " + w).length <= 60) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  const err = lines.slice(0, 4);
  return scene(5, studio(), {
    actors: [{ id: "kai", character: "kai", x: 1620, y: GROUND, scale: 1.0, flip: true, z: 1 }],
    props: [
      c.prop,
      { id: "doc", art: panel(1180, 200), x: PX, y: PY, z: 40, parallax: 0, opacity: 0 },
      { id: "l1", art: mono(`{ "actor": "kai", "action": "pose",`), x: PX + 34, y: PY + 100, z: 41, parallax: 0, opacity: 0 },
      { id: "l2", art: `<text x="0" y="0" font-family="${MONO}" font-size="28" fill="#e8e6ff" xml:space="preserve">  "control": "emotion", "value": <tspan fill="${C.coral}" font-weight="700">"dizzy"</tspan> }</text>`, x: PX + 34, y: PY + 146, z: 41, parallax: 0, opacity: 0 },
      { id: "errBg", art: `<rect x="0" y="0" width="1180" height="${err.length * 44 + 60}" rx="20" fill="#3a1420" opacity="0.95"/>`, x: PX, y: PY + 230, z: 40, parallax: 0, opacity: 0 },
      ...err.map((t, k) => ({ id: `e${k}`, art: mono(`${k ? "  " : "✗ "}${t}`, k ? "#ffd2cc" : "#ff8a7a", 28, k ? 400 : 700), x: PX + 34, y: PY + 290 + k * 44, z: 41, parallax: 0, opacity: 0 })),
    ],
    tracks: {
      ...c.tracks,
      "props.doc.opacity": fade(0.4, 0.2),
      "props.l1.opacity": fade(0.5, 0.15),
      "props.l2.opacity": fade(0.7, 0.15),
      "props.errBg.opacity": fade(1.4, 0.15),
      ...Object.fromEntries(err.map((_, k) => [`props.e${k}.opacity`, fade(1.5 + k * 0.12, 0.12)])),
    },
    script: [
      ...idle("kai"),
      emo(0, "kai", "neutral", 0), view(0, "kai", "half"),
      emo(1.5, "kai", "surprised", 0.15),
      play(1.7, "kai", "think", { duration: 1.2 }),
      emo(2.9, "kai", "happy", 0.25),
      play(3.0, "kai", "pointUp", { duration: 0.9 }),
      sfx(1.45, "bell", 0.3),
    ],
  });
}

// --- 7. End card -----------------------------------------------------------------------------------------
function end(): SceneDoc {
  const L = LEN[6];
  const ids = ["nell", "otto", "maya", "kai", "pip"];
  const pills = [VERSION, "MIT", "toon video"];
  const pillXs = [640, 880, 1240];
  return scene(6, stage(), {
    actors: ids.map((id, i) => ({ id, character: id, x: 560 + i * 200, y: GROUND + 20, scale: 0.62, z: 1 })),
    props: [
      { id: "logo", art: wordmark(180), x: W / 2, y: 200, z: 50, parallax: 0, scale: 0 },
      { id: "fn", art: `<text x="0" y="0" text-anchor="middle" font-family="${MONO}" font-size="44" fill="${C.cream}"><tspan fill="${C.sun}">npm i</tspan> @anime-studio/cli</text>`, x: W / 2, y: 330, z: 50, parallax: 0, opacity: 0 },
      ...pills.map((t, i) => ({ id: `pill${i}`, art: chip(t, i ? C.cream : C.coral, C.ink, 30), x: pillXs[i], y: 430, z: 50, parallax: 0, scale: 0 })),
      { id: "repo", art: chip(REPO), x: W / 2, y: 560, z: 50, parallax: 0, scale: 0 },
    ],
    tracks: {
      "props.logo.scale": pop(0.2),
      "props.fn.opacity": fade(0.6),
      ...Object.fromEntries(pills.map((_, i) => [`props.pill${i}.scale`, pop(0.8 + i * 0.12)])),
      "props.repo.scale": pop(1.3),
    },
    script: [
      ...idle(...ids),
      ...ids.map((id) => emo(0, id, "happy", 0)),
      ...ids.map((id) => view(0, id, "front")),
      ...ids.map((id, i) => play(1.3 + i * 0.1, id, i % 2 ? "cheer" : "wave", { duration: 1.7 })),
      fx(0.3, "sparkle", { x: 560, y: 160 }), fx(0.4, "sparkle", { x: 1380, y: 260 }),
      sfx(0.2, "sting", 0.55),
      { at: L - 0.5, action: "transition", type: "fade", mode: "out", duration: 0.5, color: C.indigo } as ActionDef,
    ],
  }, { fadeOut: 1.2 });
}

/** What the engine says about an emotion the character does not have (shown on shot 6). */
async function poseError(): Promise<string> {
  const doc = {
    format: "toon-scene", version: 1, width: 400, height: 300, fps: 30, duration: 1,
    characters: { kai: "chars/kai.toon.json" },
    actors: [{ id: "kai", character: "kai", x: 200, y: 280 }],
    script: [{ at: 0, actor: "kai", action: "pose", control: "emotion", value: "dizzy" }],
  };
  const file = join(out, "bad.scene.json");
  writeFileSync(file, JSON.stringify(doc));
  try {
    await loadEvaluable(file);
  } catch (e) {
    const m = (e as Error).message.split("\n").find((l) => l.includes("dizzy")) ?? (e as Error).message;
    return m.replace(/^\s*[-•]?\s*(script\[\d+\][^:]*:\s*)?/, "").trim();
  }
  throw new Error("expected an error for the unknown emotion");
}

// --- Build ---------------------------------------------------------------------------------------------
mkdirSync(join(out, "chars"), { recursive: true });
for (const [id, doc] of Object.entries(characters)) writeFileSync(join(out, "chars", `${id}.toon.json`), JSON.stringify(doc));
const message = await poseError();
const shots = [title(), video(), duck(), effects(), speed(), errors(message), end()];
const ids = ["title", "video", "duck", "effects", "speed", "errors", "end"];
ids.forEach((id, i) => writeFileSync(join(out, `${id}.scene.json`), JSON.stringify(shots[i], null, 1)));
const seq: SequenceDoc = {
  format: "toon-sequence", version: 1, width: W, height: H, fps: FPS,
  scenes: Object.fromEntries(ids.map((id) => [id, `${id}.scene.json`])),
  shots: ids.map((id, i) => ({ scene: id, ...(i ? { transition: { type: "wipe", duration: 0.5, color: C.sun, direction: "right" } } : {}) })) as SequenceDoc["shots"],
};
const seqFile = join(out, "whats-new.sequence.json");
writeFileSync(seqFile, JSON.stringify(seq, null, 1));

const [mode = "preview", arg] = process.argv.slice(2);
if (mode === "preview") {
  const times = (arg ?? "1.5").split(",").map(Number);
  const ev = await loadEvaluable(seqFile);
  const raster = new Rasterizer({ width: 640, height: 360 });
  const files = times.map((t, i) => {
    const f = join(out, `p${i}.png`);
    writeFileSync(f, raster.png(frameSvg(ev.frameAtTime(t))));
    return f;
  });
  const rows: string[] = [];
  for (let i = 0; i < files.length; i += 3) {
    const r = join(out, `row${i}.png`);
    execFileSync("magick", [...files.slice(i, i + 3), "+append", r]);
    rows.push(r);
  }
  execFileSync("magick", [...rows, "-append", join(out, "preview.png")]);
  console.log(join(out, "preview.png"), `(${TOTAL.toFixed(1)} s)`);
} else {
  const target = join(dir, "whats-new.mp4");
  const r = await renderVideo(seqFile, { out: target, crf: 16, onProgress: (d, n) => process.stdout.write(`\r${d}/${n}`) });
  console.log(`\n${r.frames} frames (${r.duration.toFixed(2)} s) in ${r.elapsed.toFixed(1)} s → ${target}`);
}

