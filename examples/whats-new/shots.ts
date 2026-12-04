/**
 * "What's new in animeStudio 0.2" — a 16:9 video (≈ 26 s) of the release's improvements, one shot
 * each: the modern TV-cartoon look turning through its drawn angles, longer walks that turn round,
 * arms kept clear of any head, cartoon runs and knock-downs, the end card. Same cast, sets and
 * sounds as the feature promo (`examples/promo`).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ActionDef, SceneDoc } from "@anime-studio/core";
import { cast } from "../promo/cast";
import { C, FONT, GROUND, H, MONO, W, card, signature, stage, street, studio, wordmark } from "../promo/look";
import pkg from "../../package.json" with { type: "json" };

const promo = join(import.meta.dirname, "..", "promo");
const audio = JSON.parse(readFileSync(join(promo, "data", "audio.json"), "utf8")) as { files: Record<string, string> };
const sound = (k: string) => join(promo, "audio", audio.files[k]);

export const FPS = 30;
export const VERSION = `v${pkg.version}`;
export const REPO = "github.com/denerFernandes/animeStudio";
export const characters = cast();
type Track = NonNullable<SceneDoc["tracks"]>[string];
type Prop = Record<string, unknown>;

const scene = (id: string, duration: number, art: string, extra: Partial<SceneDoc> & { props?: Prop[] }): SceneDoc => ({
  format: "toon-scene", version: 1, width: W, height: H, fps: FPS, duration, background: C.cream,
  characters: Object.fromEntries(Object.keys(characters).map((k) => [k, "x"])),
  camera: { x: W / 2, y: H / 2, zoom: 1 },
  layers: [{ id: `${id}Set`, art }],
  ...extra,
  props: [...(extra.props ?? []), { id: "sign", art: signature(REPO), x: 0, y: 0, z: 200, parallax: 0 }],
} as SceneDoc);
const fx = (at: number, type: string, o: Record<string, unknown> = {}) => ({ at, action: "fx", type, ...o }) as ActionDef;
const play = (at: number, actor: string, clip: string, o: Record<string, unknown> = {}) => ({ at, actor, action: "play", clip, ...o }) as ActionDef;
const emo = (at: number, actor: string, value: string, duration = 0.25) => ({ at, actor, action: "pose", control: "emotion", value, duration }) as ActionDef;
const view = (at: number, actor: string, value: string, duration = 0) => ({ at, actor, action: "pose", control: "view", value, duration }) as ActionDef;
const idle = (...ids: string[]) => ids.map((a) => play(0, a, "idle", { loop: true, layer: -1 }));
const wipeIn = (): ActionDef => ({ at: 0, action: "transition", type: "wipe", mode: "in", duration: 0.3, color: C.sun, direction: "right" }) as ActionDef;
const wipeOut = (end: number): ActionDef => ({ at: end - 0.3, action: "transition", type: "wipe", mode: "out", duration: 0.3, color: C.sun, direction: "right" }) as ActionDef;
const cardProp = (n: number, title: string, sub: string, at: number, end: number) => ({
  prop: { id: "card", art: card(n, title, sub), x: -1100, y: 44, z: 150, parallax: 0 },
  tracks: { "props.card.x": [[0, -1100], [at, -1100], [at + 0.45, 44, "backOut"], [end - 0.55, 44], [end - 0.3, -1100, "easeIn"]] as Track },
});
const pop = (at: number, to = 1): Track => [[0, 0], [at, 0], [at + 0.22, to * 1.15, "easeOut"], [at + 0.4, to, "sineInOut"]];
const fade = (at: number, d = 0.35): Track => [[0, 0], [at, 0], [at + d, 1]];
/** A rounded chip of text, centred on its origin. */
const chip = (t: string, fill: string = C.sun, ink: string = C.ink, size = 40) => {
  const w = t.length * size * 0.56 + 70;
  return `<g font-family="${FONT}"><rect x="${-w / 2}" y="${-size}" width="${w}" height="${size * 2}" rx="${size}" fill="${fill}"/>
  <text x="0" y="${size * 0.36}" text-anchor="middle" font-size="${size}" font-weight="800" fill="${ink}">${t}</text></g>`;
};

// --- 1. Title ------------------------------------------------------------------------------------------
const S1 = 2.8;
function title(): SceneDoc {
  return scene("title", S1, stage(), {
    actors: [
      { id: "maya", character: "maya", x: 360, y: GROUND, scale: 1.05, z: 1 },
      { id: "kai", character: "kai", x: 1560, y: GROUND, scale: 1.05, flip: true, z: 1 },
    ],
    props: [
      { id: "logo", art: wordmark(170), x: W / 2, y: 380, z: 50, parallax: 0, scale: 0 },
      { id: "ver", art: chip(`${VERSION} · what's new`), x: W / 2, y: 560, z: 50, parallax: 0, scale: 0 },
    ],
    tracks: {
      "props.logo.scale": pop(0.15),
      "props.ver.scale": pop(0.7),
      "actors.maya.y": [[0, GROUND + 700], [0.3, GROUND + 700], [0.7, GROUND, "backOut"]],
      "actors.kai.y": [[0, GROUND + 700], [0.45, GROUND + 700], [0.85, GROUND, "backOut"]],
    },
    script: [
      ...idle("maya", "kai"),
      emo(0, "maya", "joy", 0), emo(0, "kai", "happy", 0),
      view(0, "maya", "half"), view(0, "kai", "half"),
      play(1.0, "maya", "wave", { duration: 1.6 }),
      play(1.1, "kai", "cheer", { duration: 1.5 }),
      fx(0.25, "sparkle", { x: 640, y: 300 }), fx(0.75, "sparkle", { x: 1290, y: 560 }),
      wipeOut(S1),
    ] as ActionDef[],
  });
}

// --- 2. The modern look, every angle ---------------------------------------------------------------------
const S2 = 5.4;
function look(): SceneDoc {
  const ids = ["nell", "otto", "maya", "kai", "pip"];
  const xs = [300, 630, 960, 1290, 1620];
  const c = cardProp(1, "A modern TV-cartoon look", "One ink, one thin line · hands the right way round · a real profile", 0.25, S2);
  // A full turn: three-quarter, side-on (held: the classic profile face), round the back, the front.
  const steps: [string, number][] = [["profile", 0], ["q50", 0.12], ["q64", 0.24], ["q77", 0.36], ["side", 0.48],
    ["q112", 1.45], ["away", 1.57], ["q158", 1.69], ["back", 1.81], ["front", 2.25], ["half", 2.6]];
  const T0 = 1.1;
  return scene("look", S2, studio(), {
    actors: ids.map((id, i) => ({ id, character: id, x: xs[i], y: GROUND, scale: 0, z: 1 })),
    props: [c.prop],
    tracks: { ...c.tracks, ...Object.fromEntries(ids.map((id, i) => [`actors.${id}.scale`, pop(0.3 + i * 0.12)])) },
    script: [
      wipeIn(),
      ...idle(...ids),
      ...ids.map((id) => emo(0, id, "happy", 0)),
      ...ids.map((id, i) => fx(0.4 + i * 0.12, "sparkle", { actor: id })),
      ...ids.flatMap((id, i) => steps.map(([v, t]) => view(T0 + i * 0.05 + t, id, v))),
      ...ids.map((id, i) => play(T0 + 2.9 + i * 0.08, id, i % 2 ? "cheer" : "wave", { duration: 1.3 })),
      wipeOut(S2),
    ] as ActionDef[],
  });
}

// --- 3. Walks that turn round ----------------------------------------------------------------------------
const S3 = 5.2;
function walks(): SceneDoc {
  const c = cardProp(2, "Longer walks that turn round", "Real strides, the hips into each step, a turn through the front", 0.25, S3);
  const FRONT = 1040, BACK = 880;
  return scene("walks", S3, street(), {
    actors: [
      { id: "maya", character: "maya", x: 260, y: FRONT, scale: 0.95, z: 2 },
      { id: "otto", character: "otto", x: 1700, y: BACK, scale: 0.78, flip: true, z: 0 },
    ],
    props: [c.prop],
    tracks: c.tracks,
    script: [
      wipeIn(),
      ...idle("maya", "otto"),
      emo(0, "maya", "happy", 0), emo(0, "otto", "smug", 0),
      view(0, "maya", "q64"), view(0, "otto", "q64"),
      // Maya walks right, turns round through the front and walks back; Otto crosses behind her.
      { at: 0.3, actor: "maya", action: "walkTo", x: 1250, duration: 2.3 },
      { at: 2.75, actor: "maya", action: "walkTo", x: 700, duration: 2.0 },
      { at: 0.4, actor: "otto", action: "walkTo", x: 300, duration: 4.4 },
      { at: 2.2, actor: "otto", action: "lookAt", target: "maya" },
      wipeOut(S3),
    ] as ActionDef[],
  });
}

// --- 4. Arms clear of any head ---------------------------------------------------------------------------
const S4 = 4.0;
function arms(): SceneDoc {
  const c = cardProp(3, "Arms that never go through the head", "Waves, cheers and reaches clear of any head, hair or hat", 0.25, S4);
  const ids = ["pip", "nell", "otto"];
  const xs = [560, 960, 1360];
  const clips = ["cheer", "pointUp", "wave"];
  return scene("arms", S4, stage(), {
    actors: ids.map((id, i) => ({ id, character: id, x: xs[i], y: GROUND, scale: 1.0, z: 1, flip: id === "otto" })),
    props: [c.prop],
    tracks: c.tracks,
    script: [
      wipeIn(),
      ...idle(...ids),
      emo(0, "pip", "joy", 0), emo(0, "nell", "happy", 0), emo(0, "otto", "joy", 0),
      view(0, "pip", "half"), view(0, "nell", "front"), view(0, "otto", "half"),
      ...ids.map((id, i) => play(0.6 + i * 0.15, id, clips[i], { duration: 2.6, fadeIn: 0.2 })),
      view(2.0, "pip", "q24", 0.3), view(2.0, "otto", "q24", 0.3),
      fx(1.0, "sparkle", { actor: "nell" }),
      wipeOut(S4),
    ] as ActionDef[],
  });
}

// --- 5. Runs and knock-downs -----------------------------------------------------------------------------
const S5 = 4.8;
const TRIP = 1.5;
function run(): SceneDoc {
  const c = cardProp(4, "Cartoon runs and knock-downs", "A runner's arms, a trip, the back on the floor, back up", 0.25, S5);
  const FLOOR = 1000;
  return scene("run", S5, street(), {
    actors: [{ id: "kai", character: "kai", x: -150, y: FLOOR, scale: 1.0, z: 1 }],
    props: [c.prop],
    tracks: c.tracks,
    script: [
      wipeIn(),
      ...idle("kai"),
      emo(0, "kai", "determined", 0),
      view(0, "kai", "q64"),
      { at: 0, actor: "kai", action: "walkTo", x: 900, clip: "run", duration: TRIP },
      fx(0.3, "dust", { actor: "kai", anchor: "origin" }),
      emo(TRIP - 0.1, "kai", "surprised", 0.05),
      { at: TRIP, actor: "kai", action: "fall" },
      { at: TRIP + 0.35, action: "shake", duration: 0.25, amount: 10 },
      fx(TRIP + 0.4, "dust", { actor: "kai", anchor: "origin" }),
      fx(TRIP + 0.7, "stars", { actor: "kai", duration: 1.2 }),
      emo(TRIP + 0.5, "kai", "dead", 0.2),
      { at: TRIP + 1.9, actor: "kai", action: "getUp" },
      emo(TRIP + 2.6, "kai", "happy", 0.3),
      wipeOut(S5),
    ] as ActionDef[],
  });
}

// --- 6. End card -----------------------------------------------------------------------------------------
const S6 = 4.0;
function end(): SceneDoc {
  const ids = ["nell", "otto", "maya", "kai", "pip"];
  const pills = [VERSION, "MIT", "Contributions welcome"];
  const pillXs = [620, 860, 1250];
  return scene("end", S6, stage(), {
    actors: ids.map((id, i) => ({ id, character: id, x: 560 + i * 200, y: GROUND + 20, scale: 0.62, z: 1 })),
    props: [
      { id: "logo", art: wordmark(180), x: W / 2, y: 200, z: 50, parallax: 0, scale: 0 },
      { id: "fn", art: `<text x="0" y="0" text-anchor="middle" font-family="${MONO}" font-size="44" fill="${C.cream}"><tspan fill="${C.sun}">pose</tspan> = f(document, time)</text>`, x: W / 2, y: 330, z: 50, parallax: 0, opacity: 0 },
      ...pills.map((t, i) => ({ id: `pill${i}`, art: chip(t, i ? C.cream : C.coral, C.ink, 30), x: pillXs[i], y: 430, z: 50, parallax: 0, scale: 0 })),
      { id: "repo", art: chip(REPO), x: W / 2, y: 560, z: 50, parallax: 0, scale: 0 },
    ],
    tracks: {
      "props.logo.scale": pop(0.3),
      "props.fn.opacity": fade(0.8),
      ...Object.fromEntries(pills.map((_, i) => [`props.pill${i}.scale`, pop(1.0 + i * 0.12)])),
      "props.repo.scale": pop(1.6),
    },
    script: [
      wipeIn(),
      ...idle(...ids),
      ...ids.map((id) => emo(0, id, "happy", 0)),
      ...ids.map((id) => view(0, id, "front")),
      ...ids.map((id, i) => play(1.6 + i * 0.1, id, i % 2 ? "cheer" : "wave", { duration: 2.0 })),
      fx(0.4, "sparkle", { x: 560, y: 160 }), fx(0.5, "sparkle", { x: 1380, y: 260 }),
      { at: S6 - 0.5, action: "transition", type: "fade", mode: "out", duration: 0.5, color: C.indigo },
    ] as ActionDef[],
  });
}

export const shots = [title(), look(), walks(), arms(), run(), end()];

const starts = shots.reduce<number[]>((a, s, i) => [...a, i ? a[i - 1] + shots[i - 1].duration : 0], []);
const at = (shot: number, t: number) => starts[shot] + t;
export const sounds: { file: string; at: number; volume: number }[] = [
  { file: sound("music"), at: 0, volume: 0.32 },
  { file: sound("sparkle"), at: 0.15, volume: 0.5 },
  ...[1, 2, 3, 4, 5].map((i) => ({ file: sound("whoosh"), at: at(i, 0) - 0.3, volume: 0.45 })),
  ...[0, 1, 2, 3, 4].map((i) => ({ file: sound("pop"), at: at(1, 0.3 + i * 0.12), volume: 0.5 })),
  { file: sound("steps"), at: at(2, 0.3), volume: 0.35 },
  { file: sound("punch"), at: at(4, TRIP + 0.35), volume: 0.6 },
  { file: sound("birdie"), at: at(4, TRIP + 0.8), volume: 0.45 },
  { file: sound("sting"), at: at(5, 0.3), volume: 0.6 },
];
