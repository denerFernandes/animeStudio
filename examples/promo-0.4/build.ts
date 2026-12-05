/**
 * "animeStudio" — the 0.4 promo: a 16:9 trailer (about 53 s, 1920 × 1080, 30 fps) cut on the beats of
 * the promo's music, showing the engine's features working, old and new, one fast shot each.
 *
 * The music (`examples/promo/audio/music.mp3`) is measured by `beats.ts` (160 BPM: a beat every
 * 0.375 s; its 30 s are exactly 80 beats, so it loops on the grid). Every shot lasts a whole number
 * of beats and every hit (an impact, a word popping in, a cut) lands on a beat. The music is carried
 * across the shots with `sound.from` and loops after 30 s.
 *
 * Shot list (b = beats; times are global):
 *   0  clash        6b  0.00– 2.25  HOOK: an anime clash — a dash on speed lines, afterimages, a
 *                                    silhouette impact frame, a shockwave, sparks; the hit on beat 2
 *   1  styles       3b  2.25– 3.38  one look in three styles (anime · cartoon · flat), a panel per beat
 *   2  title        6b  3.38– 5.63  the wordmark slams in; "2D ANIMATION" · "WRITTEN AS CODE"
 *   3  faces        8b  5.63– 8.63  three anime faces changing emotion on the beats, then chibi
 *   4  motion       8b  8.63–11.63  walk · run · fall: the cartoon cast crossing a street, a trip
 *   5  talk        15b 11.63–17.25  lip sync with emotions (Maya's line), a cut on "and"
 *   6  hold         6b 17.25–19.50  props in hand: a box carried, a bag swinging, a phone
 *   7  physics      8b 19.50–22.50  rigid bodies raining into a ring, on the beats
 *   8  effects     16b 22.50–28.50  magic circle · beam · explosion · lightning · fire · splash · rain
 *   9  creatures   12b 28.50–33.00  a parade: horse gallop, dog, cat, duck, jelly blob, a living teapot
 *  10  deformers    8b 33.00–36.00  pom: lattice head turn, driven bicep, squash and bend, bulging eyes
 *  11  compositing  8b 36.00–39.00  a clip window, a blurred plate, glow, a screen-blended light, an inset
 *  12  command      8b 39.00–42.00  JSON in, one `toon video` command, a video out
 *  13  tools        8b 42.00–45.00  editor (dopesheet, curves, poses), Lottie, PSD, migrations
 *  14  finale       8b 45.00–48.00  the whole cast, confetti
 *  15  end         14b 48.00–53.25  wordmark, npm i @anime-studio/kit, the repo, the docs site
 *
 * Made like the 0.3/0.4 videos: this script writes the characters, one scene per shot and a sequence
 * to `out/`, and `renderVideo` (`toon video`) renders the MP4 with its audio mix.
 *
 *   npx tsx examples/promo-0.4/build.ts preview 0.8,4,12.2     (global times → out/preview.png)
 *   npx tsx examples/promo-0.4/build.ts poster 0.79             (one full-size frame → poster.jpg)
 *   npx tsx examples/promo-0.4/build.ts video                   (→ animestudio-promo-0.4.mp4)
 *   npx tsx examples/promo-0.4/build.ts beats                   (the measured grid and the shot starts)
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type ActionDef, type SceneDoc, type SequenceDoc, type ToonDoc, frameToSVG as frameSvg } from "@anime-studio/core";
import { type CartoonLook, HOLD, animalCharacter, birdCharacter, blobCharacter, boxFit, cartoonCharacter, clipSpeed, holdBoth, holdFit, livingPropCharacter } from "@anime-studio/kit";
import { Rasterizer, loadEvaluable, renderVideo } from "../../packages/cli/src/index";
import { LOOKS, cast } from "../promo/cast";
import { C, FONT, GROUND, H, MONO, W, code, rect, ring, signature, stage, street, studio, wordmark } from "../promo/look";
import { beatGrid } from "./beats";

const dir = import.meta.dirname;
const out = join(dir, "out");
const promo = join(dir, "..", "promo");
const audioData = JSON.parse(readFileSync(join(promo, "data", "audio.json"), "utf8")) as {
  files: Record<string, string>; cues: Record<string, { start: number; end: number; value: string }[]>; durations: Record<string, number>; words: Record<string, [string, number][]>;
};
const AUDIO: Record<string, string> = {
  ...Object.fromEntries(Object.entries(audioData.files).map(([k, f]) => [k, join(promo, "audio", f)])),
  ...Object.fromEntries(["boom", "hit", "riser"].map((k) => [k, join(dir, "audio", `${k}.mp3`)])),
};

const FPS = 30;
const REPO = "github.com/denerFernandes/animeStudio";
const DOCS = "denerfernandes.github.io/animeStudio";
type Track = NonNullable<SceneDoc["tracks"]>[string];
// Loose shapes for the generated documents: the CLI validates every scene it loads.
type Prop = Record<string, any>;

// --- The beat grid -------------------------------------------------------------------------------------
const grid = beatGrid(AUDIO.music);
// A track that is a whole number of beats long loops on the grid: snap the period to it.
const nBeats = Math.round(grid.length / grid.beat);
const BEAT = Math.abs(nBeats * grid.beat - grid.length) < grid.beat / 4 ? grid.length / nBeats : grid.beat;
/** Global time 0 is the music's first beat (file time `PHASE`). */
const PHASE = grid.phase;
const b = (n: number) => n * BEAT;

// --- The cast ------------------------------------------------------------------------------------------
const ANIME: Record<string, CartoonLook> = {
  taro: {
    name: "Taro", build: "teen", skin: "#f6d6bd", hair: "animeSpiky", hairColor: "#3550c8", eyeColor: "#e0902a", top: "jacket", topColor: "#ff6b5b",
    top2: "#2f3b52", bottom: "pants", bottomColor: "#2a2f4a", shoes: "sneakers", shoeColor: "#f4f1ea",
  },
  ken: {
    name: "Ken", build: "teen", skin: "#e8b991", hair: "animeShort", hairColor: "#2a2630", eyeColor: "#3fa070", top: "tee", topColor: "#2ec4b6",
    bottom: "pants", bottomColor: "#3b3f5c", shoes: "sneakers", shoeColor: "#e2584a",
  },
  yuki: {
    name: "Yuki", build: "teen", female: true, skin: "#fbe2cf", hair: "animeTwintails", hairColor: "#8d5bd6", eyeColor: "#d04f8a", top: "blouse", topColor: "#ffffff",
    bottom: "skirt", bottomColor: "#2d3e74", shoes: "dress", shoeColor: "#3b2a24",
  },
};
const critters: Record<string, ToonDoc> = {
  horse: animalCharacter({ name: "Comet", species: "horse", color: "#b0703c", mane: "#3a2418", markings: ["blaze", "socks"] }),
  dog: animalCharacter({ name: "Biscuit", species: "dog", color: "#d9a05b", collar: C.coral }),
  cat: animalCharacter({ name: "Miso", species: "cat", color: "#6d6f80" }),
  duck: birdCharacter({ name: "Pato", kind: "duck", color: "#fbf6ea", beak: "#f2a33a", legs: "#f2a33a" }),
  blob: blobCharacter({ name: "Gloop", color: "#7ccf6a", antennae: true, spots: "#5aae4c" }),
  teapot: livingPropCharacter({ name: "Earl", kind: "teapot", color: C.teal, steam: true }),
};
const characters: Record<string, ToonDoc> = {
  ...cast(),
  ...Object.fromEntries(Object.entries(ANIME).map(([id, look]) => [id, cartoonCharacter(look, { style: "anime" })])),
  // One look, three styles: Kai as an anime teen and as a flat cut-out (the cast's Kai is the modern cartoon).
  kaiA: cartoonCharacter({ ...LOOKS.kai, hair: "animeSpiky", eyeColor: "#3f7fd0" }, { style: "anime" }),
  kaiF: cartoonCharacter(LOOKS.kai, { style: "flat" }),
  ...critters,
};
const POM = join(dir, "..", "characters", "pom.toon.json");

// --- Helpers -------------------------------------------------------------------------------------------
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const act = (o: Record<string, unknown>) => o as ActionDef;
const fx = (at: number, type: string, o: Record<string, unknown> = {}) => act({ at, action: "fx", type, ...o });
const play = (at: number, actor: string, clip: string, o: Record<string, unknown> = {}) => act({ at, actor, action: "play", clip, ...o });
const emo = (at: number, actor: string, value: string, duration = 0.12) => act({ at, actor, action: "pose", control: "emotion", value, duration });
const pose = (at: number, actor: string, control: string, value: string | null, duration = 0) => act({ at, actor, action: "pose", control, value, duration });
const view = (at: number, actor: string, value: string, duration = 0) => pose(at, actor, "view", value, duration);
const idle = (...ids: string[]) => ids.map((a) => play(0, a, "idle", { loop: true, layer: -1 }));
const sfx = (at: number, audio: string, volume = 0.5) => act({ at, action: "sound", audio, volume });
const shake = (at: number, amount = 14, duration = 0.3) => act({ at, action: "shake", amount, duration });
const punch = (at: number, amount = 0.08, duration = 0.35) => act({ at, action: "camera", punch: amount, duration });
const cam = (at: number, o: Record<string, unknown>) => act({ at, action: "camera", ...o });
const pop = (at: number, to = 1): Track => [[0, 0], [at, 0], [at + 0.16, to * 1.15, "easeOut"], [at + 0.3, to, "sineInOut"]];
const fade = (at: number, d = 0.25): Track => [[0, 0], [at, 0], [at + d, 1]];
/** A rounded chip of text, centred on its origin. */
const chip = (t: string, fill: string = C.sun, ink: string = C.ink, size = 40, font = FONT) => {
  const w = t.length * size * (font === MONO ? 0.62 : 0.56) + 70;
  return `<g font-family="${font}"><rect x="${-w / 2}" y="${-size}" width="${w}" height="${size * 2}" rx="${size}" fill="${fill}" stroke="${C.ink}" stroke-width="4"/>
  <text x="0" y="${size * 0.36}" text-anchor="middle" font-size="${size}" font-weight="800" fill="${ink}">${esc(t)}</text></g>`;
};

/**
 * Kinetic type: one big bold word (or a short phrase) that slams in on a beat and shrinks away.
 * Drawn italic, heavy, with an ink outline and a hard drop shadow; centred on its origin.
 */
interface Word { text: string; x: number; y: number; at: number; end: number; size?: number; fill?: string; rot?: number; style?: "slam" | "pop" | "left" | "right" }
const wordArt = (text: string, size: number, fill: string) => `<g font-family="${FONT}" font-weight="900" font-style="italic" text-anchor="middle" letter-spacing="${-size * 0.02}">
  <text x="${size * 0.07}" y="${size * 0.36 + size * 0.07}" font-size="${size}" fill="${C.ink}" stroke="${C.ink}" stroke-width="${size / 7}" stroke-linejoin="round">${esc(text)}</text>
  <text x="0" y="${size * 0.36}" font-size="${size}" fill="${fill}" stroke="${C.ink}" stroke-width="${size / 7}" stroke-linejoin="round" paint-order="stroke">${esc(text)}</text></g>`;
function words(list: Word[], prefix = "w") {
  const props: Prop[] = [];
  const tracks: Record<string, Track> = {};
  list.forEach((w, k) => {
    const id = `${prefix}${k}`;
    const size = w.size ?? 150, style = w.style ?? "slam", at = w.at, end = w.end;
    props.push({ id, art: wordArt(w.text, size, w.fill ?? C.sun), x: w.x, y: w.y, z: 180, parallax: 0, rotation: w.rot ?? -4, scale: 0, opacity: 0 });
    const t0 = Math.max(0.001, at);
    const pre: Track = at > 0.002 ? [[0, 0], [t0 - 0.001, 0]] : [];
    const outKeys = (v: number): Track => (end < 1e3 ? [[end - 0.1, v], [end, 0, "easeIn"]] : []);
    if (style === "slam") {
      tracks[`props.${id}.scale`] = [...pre, [t0, 2.4], [t0 + 0.1, 0.94, "easeIn"], [t0 + 0.2, 1, "easeOut"], ...outKeys(1)] as Track;
    } else if (style === "pop") {
      tracks[`props.${id}.scale`] = [...pre, [t0, 0.2], [t0 + 0.12, 1.14, "easeOut"], [t0 + 0.24, 1, "sineInOut"], ...outKeys(1)] as Track;
    } else {
      const dx = style === "left" ? -1400 : 1400;
      tracks[`props.${id}.scale`] = [...pre, [t0, 1], ...outKeys(1)] as Track;
      tracks[`props.${id}.x`] = [[0, w.x + dx], [t0, w.x + dx], [t0 + 0.16, w.x - dx * 0.02, "easeOut"], [t0 + 0.3, w.x, "sineInOut"]] as Track;
    }
    tracks[`props.${id}.opacity`] = [...pre, [t0, 0.4], [t0 + 0.06, 1], ...(end < 1e3 ? [[end - 0.02, 1], [end, 0]] : [])] as Track;
  });
  return { props, tracks };
}

// The global timeline, in beats.
const IDS = ["clash", "styles", "title", "faces", "motion", "talk", "hold", "physics", "effects", "creatures", "deformers", "compositing", "command", "tools", "finale", "end"] as const;
const BEATS = [6, 3, 6, 8, 8, 15, 6, 8, 16, 12, 8, 8, 8, 8, 8, 14];
const LEN = BEATS.map(b);
const START = LEN.map((_, i) => LEN.slice(0, i).reduce((a, x) => a + x, 0));
const TOTAL = START.at(-1)! + LEN.at(-1)!;

const scene = (i: number, layers: Prop[], extra: Prop & { props?: Prop[]; script: ActionDef[] }, music: Record<string, unknown> = {}): SceneDoc => ({
  format: "toon-scene", version: 1, width: W, height: H, fps: FPS, duration: LEN[i], background: C.indigo,
  characters: { ...Object.fromEntries(Object.keys(characters).map((k) => [k, `chars/${k}.toon.json`])), pom: "chars/pom.toon.json" },
  audio: AUDIO,
  camera: { x: W / 2, y: H / 2, zoom: 1 },
  layers,
  ...extra,
  props: [...(extra.props ?? []), { id: "sign", art: signature(REPO), x: 0, y: 0, z: 200, parallax: 0 }],
  script: [
    // One music track across every shot, each scene starting it where the last one stopped.
    { at: 0, action: "sound", audio: "music", volume: 0.55, from: (PHASE + START[i]) % grid.length, loop: true, ...music },
    ...extra.script,
  ],
}) as unknown as SceneDoc;
const set = (art: string) => [{ id: "set", art }];

// --- Sets ----------------------------------------------------------------------------------------------
/** Sunburst rays (centred on the origin), for title cards. */
const rays = (n: number, r: number, fill: string, o = 0.18) => `<g fill="${fill}" opacity="${o}">${Array.from({ length: n }, (_, k) => {
  const a0 = (k / n) * Math.PI * 2, a1 = a0 + Math.PI / n;
  return `<path d="M0 0 L${(r * Math.cos(a0)).toFixed(1)} ${(r * Math.sin(a0)).toFixed(1)} L${(r * Math.cos(a1)).toFixed(1)} ${(r * Math.sin(a1)).toFixed(1)} Z"/>`;
}).join("")}</g>`;
const dusk = () => `<defs><linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2766"/><stop offset="0.55" stop-color="#c04a7a"/><stop offset="1" stop-color="#ff9a5b"/></linearGradient></defs>
  ${rect(-400, -300, W + 800, H + 600, "url(#dusk)")}
  <circle cx="960" cy="640" r="250" fill="#ffd27a" opacity="0.9"/>
  ${[[0, 700, 260, 380], [240, 640, 200, 440], [420, 720, 300, 360], [700, 600, 180, 480], [1080, 660, 240, 420], [1300, 590, 200, 490], [1520, 690, 260, 390], [1760, 630, 220, 450]]
    .map(([x, y, w, h]) => `<rect x="${x - 60}" y="${y}" width="${w}" height="${h + 300}" fill="#241f4a"/>`).join("")}
  ${rect(-400, GROUND - 20, W + 800, 500, "#1b1838")}<path d="M-400 ${GROUND - 20} H${W + 400}" stroke="#ff9a5b" stroke-width="4" opacity="0.6"/>`;
const night = (FLOOR: number) => `${rect(-600, -300, W + 1200, H + 600, "#1b2340")}
  ${Array.from({ length: 70 }, (_, i) => `<circle cx="${(i * 233) % (W + 600) - 300}" cy="${(i * 131) % 560}" r="${1.5 + (i % 3)}" fill="#fff" opacity="0.6"/>`).join("")}
  <circle cx="1650" cy="170" r="70" fill="#f6efd2"/><circle cx="1626" cy="156" r="66" fill="#1b2340"/>
  ${rect(-600, FLOOR - 60, W + 1200, H - FLOOR + 400, "#2a3f4e")}<path d="M-600 ${FLOOR - 60} H${W + 600}" stroke="#4d6a7a" stroke-width="4"/>`;

// --- 0. Clash (the hook) ---------------------------------------------------------------------------------
const HIT = b(2); // the punch lands on beat 2
function clash(): SceneDoc {
  const L = LEN[0];
  const F = GROUND + 20;
  return scene(0, set(dusk()), {
    actors: [
      { id: "taro", character: "taro", x: 470, y: F, scale: 1.05, z: 2 },
      { id: "ken", character: "ken", x: 1240, y: F, scale: 1.05, flip: true, z: 1 },
    ],
    camera: { x: 960, y: 620, zoom: 1.5 },
    tracks: {},
    script: [
      ...idle("taro", "ken"),
      emo(0, "taro", "fuming", 0), view(0, "taro", "q64"),
      emo(0, "ken", "determined", 0), view(0, "ken", "q64"),
      play(0, "ken", "stance", { loop: true, layer: -1 }),
      // The dash: already at full speed on frame 0, streaks behind the actors, afterimages trailing.
      fx(0, "speedLines", { angle: 0, duration: HIT + 0.05, layer: "replace" }),
      act({ at: 0, actor: "taro", action: "walkTo", x: 905, duration: HIT - 0.02, clip: "run", ease: "linear" }),
      act({ at: 0, actor: "taro", action: "afterimage", duration: HIT, count: 5, color: "#ffb03a" }),
      play(HIT - 0.2, "taro", "punch", { duration: 0.6, fadeIn: 0.05 }),
      sfx(0, "whoosh", 0.6),
      // The hit, on the beat.
      fx(HIT, "impactFrame", { style: "silhouette", duration: 0.13 }),
      fx(HIT, "shockwave", { x: 1110, y: F - 330, scale: 1.15 }),
      fx(HIT, "burst", { actor: "ken", scale: 1.3 }),
      act({ at: HIT, action: "particles", preset: "sparks", x: 1100, y: F - 330, scale: 1.6 }),
      shake(HIT, 26, 0.4), punch(HIT, 0.16, 0.4),
      emo(HIT, "ken", "wince", 0.04),
      act({ at: HIT + 0.04, actor: "ken", action: "fall", side: "back", from: "taro", distance: 260, height: 140 }),
      sfx(HIT, "boom", 0.9), sfx(HIT, "punch", 0.7),
      // Then the camera rushes in on the winner, a flame aura rising behind him.
      cam(HIT + 0.3, { x: 880, y: 560, zoom: 1.85, duration: L - HIT - 0.3, ease: "easeOut" }),
      emo(HIT + 0.3, "taro", "determined", 0.1),
      fx(HIT + 0.25, "aura", { actor: "taro", duration: 2.2, fill: "#ff7a2a" }),
      fx(b(4), "focusLines", { duration: b(2), color: "#ffffff" }),
      sfx(b(4), "hit", 0.6),
    ],
  });
}

// --- 1. One look, three styles --------------------------------------------------------------------------
function styles(): SceneDoc {
  const PW = W / 3;
  const panels = [
    { id: "kaiA", bg: C.coral, label: "anime" },
    { id: "kai", bg: C.teal, label: "cartoon" },
    { id: "kaiF", bg: C.sun, label: "flat" },
  ];
  const props: Prop[] = [];
  const tracks: Record<string, Track> = {};
  const script: ActionDef[] = [...idle(...panels.map((p) => p.id))];
  panels.forEach((p, k) => {
    const at = b(k);
    const step: Track = [[0, 0], [Math.max(0.001, at - 0.001), 0], [Math.max(0.002, at), 1]];
    props.push({ id: `bg${k}`, clip: `<rect x="${k * PW}" y="0" width="${PW}" height="${H}"/>`, art: `${rect(k * PW, 0, PW, H, p.bg)}${`<g transform="translate(${k * PW + PW / 2} 520)">${rays(18, 900, "#ffffff", 0.16)}</g>`}<path d="M${k * PW} 0 V${H}" stroke="${C.ink}" stroke-width="12"/>`, x: 0, y: 0, z: -1, parallax: 0, opacity: 0 });
    props.push({ id: `flash${k}`, art: rect(k * PW, 0, PW, H, "#ffffff"), x: 0, y: 0, z: 170, parallax: 0, opacity: 0 });
    props.push({ id: `lab${k}`, art: chip(p.label, C.ink, C.cream, 44), x: k * PW + PW / 2, y: 990, z: 175, parallax: 0, scale: 0 });
    tracks[`props.bg${k}.opacity`] = step;
    tracks[`props.flash${k}.opacity`] = [[0, 0], [Math.max(0.001, at - 0.001), 0], [Math.max(0.002, at), 0.9], [at + 0.16, 0]];
    tracks[`props.lab${k}.scale`] = pop(at + 0.05);
    tracks[`actors.${p.id}.opacity`] = step;
    tracks[`actors.${p.id}.scale`] = [[0, 1.3], [at, 1.3], [at + 0.14, 1.52, "easeOut"], [at + 0.3, 1.45, "sineInOut"]];
    script.push(emo(0, p.id, "excited", 0), view(0, p.id, "half"), act({ at: 0, actor: p.id, action: "lookAt", target: [W / 2, 300] }));
    script.push(play(at, p.id, ["cheer", "wave", "point"][k], { duration: 1.2, fadeIn: 0.05 }));
    script.push(sfx(at, "hit", 0.5));
  });
  return scene(1, [], {
    background: C.ink,
    actors: panels.map((p, k) => ({ id: p.id, character: p.id, x: k * PW + PW / 2 - 10, y: 1290, scale: 1.45, z: 1, opacity: 0, clip: { art: `<rect x="${k * PW + 6}" y="0" width="${PW - 12}" height="${H}"/>`, space: "screen" } })),
    props,
    tracks,
    script,
  });
}

// --- 2. Title --------------------------------------------------------------------------------------------
function title(): SceneDoc {
  const L = LEN[2];
  const w = words([
    { text: "2D ANIMATION", x: W / 2, y: 640, at: b(2), end: 1e4, size: 110, fill: C.cream, rot: -3 },
    { text: "WRITTEN AS CODE", x: W / 2, y: 790, at: b(4), end: 1e4, size: 110, fill: C.coral, rot: -3, style: "pop" },
  ]);
  return scene(2, set(stage()), {
    props: [
      { id: "rays", art: rays(24, 1500, C.sun, 0.14), x: W / 2, y: 420, z: -0.5, parallax: 0.6 },
      { id: "logo", art: wordmark(230), x: W / 2, y: 400, z: 150, parallax: 0, scale: 0 },
      ...w.props,
    ],
    tracks: {
      ...w.tracks,
      "props.logo.scale": [[0, 3.2], [0.11, 0.92, "easeIn"], [0.24, 1, "easeOut"], [L, 1.06]],
      "props.rays.rotation": [[0, 0], [L, 24]],
      "camera.zoom": [[0, 1.0], [L, 1.1, "sineInOut"]],
      "camera.rotation": [[0, -1.5], [L, 1.0, "sineInOut"]],
    },
    script: [
      act({ at: 0.08, action: "particles", preset: "confetti", x: W / 2, y: 1000, scale: 1.4 }),
      shake(0.1, 16, 0.35),
      fx(0.15, "sparkle", { x: 520, y: 300, scale: 1.4 }), fx(0.3, "sparkle", { x: 1420, y: 330, scale: 1.4 }),
      sfx(0.08, "boom", 0.9), sfx(0.1, "sting", 0.6), sfx(b(2), "hit", 0.45), sfx(b(4), "hit", 0.45),
    ],
  });
}

// --- 3. Anime faces --------------------------------------------------------------------------------------
function faces(): SceneDoc {
  const L = LEN[3];
  const ids = ["taro", "yuki", "ken"];
  const X = [750, 960, 1170];
  const CHIBI = b(6);
  // An emotion per beat, staggered between the three: [beat, emotion, faceFx?].
  const plan: Record<string, [number, string, string?][]> = {
    taro: [[0, "excited"], [1.5, "surprised"], [3, "fuming", "vein"], [4.5, "starry", "none"]],
    yuki: [[0.5, "happy"], [2, "flustered", "blush"], [3.5, "teary", "teary"], [5, "joy", "none"]],
    ken: [[1, "smug"], [2.5, "determined"], [4, "scared", "sweat"], [5.5, "excited", "none"]],
  };
  const w = words([
    { text: "ANIME", x: W / 2, y: 970, at: 0, end: b(3), size: 150, fill: C.coral },
    { text: "EMOTIONS", x: W / 2, y: 970, at: b(3), end: CHIBI, size: 150, fill: C.sun },
    { text: "CHIBI!", x: W / 2, y: 320, at: CHIBI + 0.08, end: 1e4, size: 170, fill: C.cream, style: "pop" },
  ]);
  const script: ActionDef[] = [...idle(...ids)];
  for (const id of ids) {
    script.push(emo(0, id, "neutral", 0), view(0, id, id === "yuki" ? "front" : "half"), act({ at: 0, actor: id, action: "lookAt", target: [960, 560] }));
    for (const [beat, e, f] of plan[id]) {
      script.push(emo(b(beat), id, e, 0.08));
      if (f) script.push(pose(b(beat), id, "faceFx", f, 0.08));
    }
    script.push(pose(CHIBI, id, "proportions", "chibi", 0.16), fx(CHIBI, "impact", { actor: id, anchor: "body" }), fx(CHIBI + 0.05, "sparkle", { actor: id }), emo(CHIBI, id, "joy", 0.1));
  }
  script.push(play(CHIBI + 0.2, "taro", "cheer", { duration: 0.9 }), play(CHIBI + 0.25, "yuki", "wave", { duration: 0.9 }), play(CHIBI + 0.3, "ken", "clap", { duration: 0.9 }));
  for (let k = 0; k < 6; k++) script.push(punch(b(k), 0.035, 0.25), sfx(b(k), "pop", 0.32));
  script.push(sfx(CHIBI, "sparkle", 0.5), sfx(CHIBI, "hit", 0.4));
  const bg = `<defs><radialGradient id="fg" cx="0.5" cy="0.45" r="0.8"><stop offset="0" stop-color="#ffe6f0"/><stop offset="1" stop-color="#b9a6f0"/></radialGradient></defs>${rect(-200, -200, W + 400, H + 400, "url(#fg)")}
    <g transform="translate(960 500)">${rays(28, 1400, "#ffffff", 0.35)}</g>${rect(-200, GROUND, W + 400, 400, "#8f7fd6")}`;
  return scene(3, set(bg), {
    actors: ids.map((id, k) => ({ id, character: id, x: X[k], y: GROUND, scale: 1.0, z: k === 1 ? 2 : 1 })),
    props: w.props,
    tracks: {
      ...w.tracks,
      "camera.zoom": [[0, 2.9], [CHIBI - 0.02, 3.1, "sineInOut"], [CHIBI + 0.25, 1.3, "easeOut"], [L, 1.36]],
      "camera.y": [[0, 470], [CHIBI - 0.02, 470], [CHIBI + 0.25, 640, "easeOut"]],
      "actors.taro.x": [[0, 750], [CHIBI, 750], [CHIBI + 0.2, 620, "easeOut"]],
      "actors.ken.x": [[0, 1170], [CHIBI, 1170], [CHIBI + 0.2, 1300, "easeOut"]],
    },
    script,
  });
}

// --- 4. Walk · run · fall ----------------------------------------------------------------------------------
function motion(): SceneDoc {
  const L = LEN[4];
  const FRONT = 1040, BACK = 870;
  const TRIP = b(5);
  const w = words([
    { text: "WALK", x: 420, y: 250, at: 0, end: b(2), size: 160, fill: C.sun },
    { text: "RUN", x: 960, y: 250, at: b(2), end: b(5), size: 160, fill: C.teal },
    { text: "FALL!", x: 1380, y: 250, at: TRIP + 0.2, end: 1e4, size: 170, fill: C.coral, style: "pop" },
  ]);
  return scene(4, set(street()), {
    actors: [
      { id: "otto", character: "otto", x: 2050, y: BACK, scale: 0.8, flip: true, z: 0 },
      { id: "pip", character: "pip", x: 120, y: BACK, scale: 0.75, z: 0 },
      { id: "maya", character: "maya", x: 2150, y: FRONT, scale: 0.95, flip: true, z: 2 },
      { id: "kai", character: "kai", x: -260, y: FRONT, scale: 1.0, z: 3 },
    ],
    props: w.props,
    tracks: { ...w.tracks, "camera.zoom": [[0, 1.0], [L, 1.12, "sineInOut"]], "camera.x": [[0, 900], [L, 1050, "sineInOut"]], "camera.y": [[0, 560], [L, 590]] },
    script: [
      ...idle("otto", "pip", "maya", "kai"),
      emo(0, "otto", "smug", 0), emo(0, "pip", "determined", 0), emo(0, "maya", "scared", 0), emo(0, "kai", "excited", 0),
      act({ at: 0, actor: "otto", action: "walkTo", x: 1200, clip: "strut", duration: L }),
      act({ at: 0, actor: "pip", action: "walkTo", x: 800, clip: "march", duration: L }),
      act({ at: b(1), actor: "maya", action: "walkTo", x: -300, clip: "scaredRun", duration: 2.6 }),
      fx(b(1.5), "sweat", { actor: "maya" }),
      act({ at: b(2), actor: "kai", action: "walkTo", x: 1250, clip: "run", duration: TRIP - b(2) + 0.25, ease: "easeIn" }),
      act({ at: b(2), actor: "kai", action: "particles", preset: "dustTrail", duration: TRIP - b(2) }),
      // The trip, on beat 5: face down, sliding on.
      emo(TRIP - 0.05, "kai", "surprised", 0.05),
      act({ at: TRIP, actor: "kai", action: "fall", side: "front" }),
      fx(TRIP + 0.45, "dust", { actor: "kai", anchor: "origin", scale: 1.4 }),
      fx(TRIP + 0.5, "stars", { actor: "kai", duration: 1.2 }),
      act({ at: TRIP + 0.2, actor: "otto", action: "lookAt", target: "kai" }), fx(TRIP + 0.3, "question", { actor: "otto" }),
      shake(TRIP + 0.45, 10, 0.25),
      sfx(0, "steps", 0.35), sfx(TRIP + 0.45, "punch", 0.5), sfx(TRIP + 0.6, "birdie", 0.35),
      sfx(b(2), "whoosh", 0.4),
    ],
  });
}

// --- 5. Lip sync -----------------------------------------------------------------------------------------
function talk(): SceneDoc {
  const L = LEN[5];
  const LINE = 0.25;
  const word = (w: string) => LINE + audioData.words.maya.find(([x]) => x === w)![1];
  const hi = word("hi"), made = word("made"), json = word("json"), and = word("and"), talkW = word("talk");
  const laugh = json + 0.55;
  const moods: [string, number, number][] = [["happy", 0, made], ["smug", made, laugh], ["joy", laugh, and], ["excited", and, L]];
  const label = (m: string) => `<g font-family="${FONT}"><rect x="-200" y="-46" width="400" height="80" rx="40" fill="${C.ink}" stroke="${C.cream}" stroke-width="4"/>
    <text x="0" y="10" text-anchor="middle" font-size="38" xml:space="preserve" font-weight="800" fill="${C.sun}"><tspan fill="#b9b4e8" font-weight="600">emotion</tspan>  ${m}</text></g>`;
  const w = words([
    { text: "LIP SYNC", x: 470, y: 230, at: 0.05, end: and - 0.1, size: 150, fill: C.sun },
    { text: "+ EMOTIONS", x: 470, y: 390, at: b(2), end: and - 0.1, size: 110, fill: C.coral, style: "pop" },
    { text: "ANY VOICE", x: 1450, y: 230, at: and, end: 1e4, size: 140, fill: C.teal, style: "pop" },
  ]);
  const bg = `${rect(-400, -300, W + 800, H + 600, C.sun)}<g transform="translate(1200 560)">${rays(30, 1600, "#ffffff", 0.3)}</g>${rect(-400, GROUND + 40, W + 800, 500, "#f0a53a")}`;
  return scene(5, set(bg), {
    actors: [{ id: "maya", character: "maya", x: 1200, y: GROUND + 40, scale: 1.0, z: 1 }],
    props: [...w.props, ...moods.map(([m]) => ({ id: `m_${m}`, art: label(m), x: 1640, y: 990, z: 150, parallax: 0, opacity: 0 }))],
    camera: { x: 1080, y: 560, zoom: 1.7 },
    tracks: {
      ...w.tracks,
      ...Object.fromEntries(moods.map(([m, a, c]) => [`props.m_${m}.opacity`, [[0, 0], [Math.max(0.001, a), 0], [a + 0.1, 1], [c, 1], [c + 0.01, 0]]])),
    },
    script: [
      ...idle("maya"),
      act({ at: 0, actor: "maya", action: "lookAt", target: [700, 560] }),
      view(0, "maya", "half"),
      emo(0, "maya", "happy", 0),
      // A slow push, then a cut closer on "and" (in-scene: duration 0), and another slow push.
      cam(0, { x: 1110, y: 540, zoom: 1.95, duration: and - 0.02, ease: "sineInOut" }),
      cam(and, { x: 1230, y: 470, zoom: 2.7, duration: 0 }),
      cam(and + 0.01, { x: 1220, y: 480, zoom: 2.9, duration: L - and - 0.01, ease: "sineInOut" }),
      act({ at: LINE, actor: "maya", action: "say", audio: "maya", cues: audioData.cues.maya }),
      play(hi - 0.1, "maya", "wave", { duration: 1.0, fadeIn: 0.15 }),
      emo(made, "maya", "smug", 0.2),
      play(made, "maya", "present", { duration: 1.3, fadeIn: 0.25 }),
      fx(json, "sparkle", { actor: "maya" }),
      emo(laugh, "maya", "joy", 0.2),
      play(laugh, "maya", "laugh", { duration: and - laugh, fadeIn: 0.15 }),
      emo(and, "maya", "excited", 0.15),
      play(talkW - 0.15, "maya", "cheer", { duration: 1.0, fadeIn: 0.15 }),
      fx(talkW + 0.1, "exclaim", { actor: "maya" }),
      sfx(and, "hit", 0.35),
    ],
  }, { duck: 0.3 });
}

// --- 6. Props in hand ------------------------------------------------------------------------------------
function hold(): SceneDoc {
  const L = LEN[6];
  const S = 0.95;
  const box = `<g stroke="${C.ink}" stroke-width="3"><rect x="-55" y="-40" width="110" height="80" fill="#c9965a"/><path d="M-55 -12 H55" fill="none"/><rect x="-14" y="-40" width="28" height="80" fill="#e0c08a"/></g>`;
  const phone = `<rect x="-24" y="-104" width="48" height="112" rx="8" fill="#1b1b1b"/><rect x="-19" y="-96" width="38" height="92" rx="4" fill="#8fd3f4"/>`;
  const phoneBack = `<rect x="-24" y="-104" width="48" height="112" rx="8" fill="${C.coral}" stroke="${C.ink}" stroke-width="2.4"/>`;
  const bag = `<g stroke="${C.ink}" stroke-width="3"><path d="M-14 18 Q0 -6 14 18" fill="none"/><rect x="-30" y="16" width="60" height="62" rx="8" fill="#5b8c5a"/></g>`;
  const w = words([
    { text: "HOLD", x: 380, y: 230, at: 0, end: 1e4, size: 150, fill: C.sun },
    { text: "CARRY", x: 1460, y: 230, at: b(2), end: 1e4, size: 150, fill: C.teal, style: "pop" },
    { text: "TEXT", x: 900, y: 230, at: b(4), end: 1e4, size: 150, fill: C.coral, style: "pop" },
  ]);
  return scene(6, set(street()), {
    actors: [
      { id: "nell", character: "nell", x: -160, y: GROUND + 30, scale: S * 0.95, z: 1 },
      { id: "otto", character: "otto", x: 2100, y: GROUND + 60, scale: S, flip: true, z: 2 },
      { id: "pip", character: "pip", x: 860, y: GROUND + 50, scale: S * 1.05, z: 1.5 },
    ],
    props: [
      ...w.props,
      { id: "box", art: box, x: 0, y: 0, z: 3 },
      { id: "bag", art: bag, x: 0, y: 0, z: 1.2 },
      { id: "phone", art: phone, back: phoneBack, x: 0, y: 0, scale: HOLD.phone.scale * S * 1.05, z: 2 },
    ],
    tracks: { ...w.tracks, "camera.zoom": [[0, 1.12], [L, 1.2, "sineInOut"]], "camera.x": [[0, 900], [L, 1020, "sineInOut"]], "camera.y": [[0, 600], [L, 620]] },
    script: [
      ...idle("nell", "otto", "pip"),
      view(0, "nell", "profile"), view(0, "otto", "profile"), view(0, "pip", "half"),
      emo(0, "nell", "happy", 0), emo(0, "otto", "determined", 0), emo(0, "pip", "smug", 0),
      act({ at: 0, actor: "nell", action: "grab", prop: "bag", anchor: "handB", hang: { point: [0, 0], damping: 0.25 } }),
      act({ at: 0, actor: "nell", action: "walkTo", x: 520, duration: L - 0.3 }),
      act({ at: 0, actor: "otto", action: "grab", prop: "box", anchor: "hand", fit: boxFit([-55, 0], [55, 0]), also: holdBoth }),
      play(0, "otto", HOLD.box.clip, { loop: true, layer: 1, fadeIn: 0 }),
      act({ at: 0, actor: "otto", action: "walkTo", x: 1300, duration: L - 0.2 }),
      act({ at: 0, actor: "pip", action: "grab", prop: "phone", anchor: "hand", fit: holdFit("phone", [0, 0], [0, -100]) }),
      play(0, "pip", HOLD.phone.clip, { loop: true, layer: 1, fadeIn: 0 }),
      emo(b(4), "pip", "excited", 0.1), fx(b(4), "notes", { actor: "pip" }), act({ at: 0, actor: "pip", action: "lookAt", target: "phone" }),
      sfx(b(2), "pop", 0.4), sfx(b(4), "pop", 0.4), sfx(0, "steps", 0.3),
    ],
  });
}

// --- 7. Physics ------------------------------------------------------------------------------------------
function physics(): SceneDoc {
  const FLOOR = GROUND - 20;
  const ball = (fill: string, r = 44) => `<g stroke="${C.ink}" stroke-width="4"><circle r="${r}" fill="#fff"/>
    <path d="M${-r} 0 A${r} ${r} 0 0 1 0 ${-r} L0 0 Z M${r} 0 A${r} ${r} 0 0 1 0 ${r} L0 0 Z" fill="${fill}"/><circle r="${r}" fill="none"/></g>`;
  const crate = (s: number, fill: string) => `<g stroke="${C.ink}" stroke-width="4" stroke-linejoin="round"><rect x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}" rx="6" fill="${fill}"/>
    <path d="M${-s / 2 + 8} ${-s / 2 + 8} L${s / 2 - 8} ${s / 2 - 8} M${s / 2 - 8} ${-s / 2 + 8} L${-s / 2 + 8} ${s / 2 - 8}" stroke-width="5" opacity="0.5"/></g>`;
  // Three waves, a beat or two apart: each body falls from just above the frame, landing on a beat.
  const bodies: Prop[] = [
    ...[[360, -120, C.coral, 160, 3], [760, -260, C.teal, -90, -2], [1180, -180, C.sun, 70, 2], [1560, -320, C.violet, -150, -3]].map(([x, y, f, vx, w], k) => ({
      id: `b${k}`, art: ball(f as string), x, y, z: 5, body: { type: "dynamic", shape: { circle: 44 }, restitution: 0.78, velocity: [vx, 0], angularVelocity: w },
    })),
    ...[[560, -700, 120, "#d68d5a", 1.2], [980, -900, 150, "#c77a46", -0.8], [1360, -760, 110, "#e0a46a", 1.6], [800, -1300, 100, "#d68d5a", -1.4], [1200, -1500, 130, "#c77a46", 0.9]].map(([x, y, s, f, w], k) => ({
      id: `c${k}`, art: crate(s as number, f as string), x, y, z: 4, body: { type: "dynamic", shape: { box: [s, s] }, restitution: 0.25, friction: 0.7, velocity: [0, 200], angularVelocity: w },
    })),
    ...[[300, -1500, C.sun, 120, 2], [1650, -1650, C.coral, -140, -2], [1000, -1900, C.teal, 30, 3]].map(([x, y, f, vx, w], k) => ({
      id: `d${k}`, art: ball(f as string, 36), x, y, z: 5, body: { type: "dynamic", shape: { circle: 36 }, restitution: 0.8, velocity: [vx, 0], angularVelocity: w },
    })),
  ];
  const w = words([
    { text: "REAL PHYSICS", x: W / 2, y: 230, at: b(1), end: 1e4, size: 160, fill: C.sun },
  ]);
  return scene(7, set(ring()), {
    actors: [
      { id: "kai", character: "kai", x: 170, y: FLOOR, scale: 0.85, z: 1 },
      { id: "otto", character: "otto", x: 1760, y: FLOOR, scale: 0.85, flip: true, z: 1 },
    ],
    props: [
      ...w.props,
      { id: "floor", art: "", x: W / 2, y: FLOOR + 60, body: { type: "static", shape: { box: [2600, 120] }, friction: 0.6 } },
      { id: "wallL", art: "", x: 20, y: 500, body: { type: "static", shape: { box: [40, 2400] } } },
      { id: "wallR", art: "", x: W - 20, y: 500, body: { type: "static", shape: { box: [40, 2400] } } },
      ...bodies,
    ],
    tracks: { ...w.tracks, "camera.zoom": [[0, 1.08], [LEN[7], 1.0, "sineInOut"]], "camera.y": [[0, 520], [LEN[7], 540]] },
    script: [
      ...idle("kai", "otto"),
      emo(0, "kai", "surprised", 0), emo(0, "otto", "scared", 0),
      act({ at: 0, actor: "kai", action: "lookAt", target: [900, 600] }), act({ at: 0, actor: "otto", action: "lookAt", target: [900, 600] }),
      play(b(2), "kai", "scared", { duration: 1.6 }), fx(b(2), "exclaim", { actor: "otto" }),
      ...[1, 2, 3, 4, 5, 6].map((k) => sfx(b(k), "hit", 0.35)),
      shake(b(2), 8, 0.2), shake(b(4), 10, 0.25),
    ],
  });
}

// --- 8. Effects ------------------------------------------------------------------------------------------
function effects(): SceneDoc {
  const L = LEN[8];
  const FLOOR = 980;
  const logs = `<g stroke="${C.ink}" stroke-width="5" stroke-linejoin="round"><rect x="-90" y="-26" width="180" height="30" rx="14" fill="#7a4a2a" transform="rotate(-12)"/><rect x="-90" y="-26" width="180" height="30" rx="14" fill="#8a5632" transform="rotate(12)"/></g>`;
  const rock = `<path d="M-44 0 C-50 -40 -10 -62 20 -54 C52 -46 56 -10 44 0 Z" fill="#8b8798" stroke="${C.ink}" stroke-width="5"/>`;
  const pond = `<ellipse cx="0" cy="0" rx="190" ry="36" fill="#3d8fd0" stroke="${C.ink}" stroke-width="5"/><ellipse cx="-30" cy="-6" rx="100" ry="13" fill="#7cc3f0" opacity="0.7"/>`;
  const MAGE = 300, FIRE = 760, BOOM = 1640, BOLT = 1180, POND = 1300;
  const T = { circle: 0, beam: b(2), boom: b(4), bolt: b(6), bolt2: b(7), fire: b(9), splash: b(12), rain: b(14) };
  const w = words([
    { text: "MAGIC", x: 1000, y: 300, at: T.circle + 0.05, end: T.beam, size: 160, fill: "#c9a6ff" },
    { text: "BEAM", x: 900, y: 220, at: T.beam, end: T.boom, size: 160, fill: C.teal },
    { text: "BOOM!", x: 1300, y: 220, at: T.boom, end: T.bolt, size: 190, fill: C.coral },
    { text: "LIGHTNING", x: 1000, y: 220, at: T.bolt, end: T.fire, size: 150, fill: C.sun },
    { text: "FIRE", x: 760, y: 220, at: T.fire, end: T.splash, size: 170, fill: "#ff8a3a" },
    { text: "SPLASH", x: 1300, y: 220, at: T.splash, end: T.rain, size: 160, fill: "#7cc3f0" },
    { text: "PARTICLES", x: W / 2, y: 220, at: T.rain, end: 1e4, size: 160, fill: C.cream },
  ]);
  return scene(8, set(night(FLOOR)), {
    actors: [{ id: "yuki", character: "yuki", x: MAGE, y: FLOOR, scale: 1.0, z: 1 }],
    props: [
      ...w.props,
      { id: "logs", art: logs, x: FIRE, y: FLOOR, z: 1 },
      { id: "pond", art: pond, x: POND, y: FLOOR + 20, z: 0.5 },
      { id: "rock", art: rock, x: POND + 20, y: -260, z: 1.5 },
    ],
    camera: { x: 560, y: 650, zoom: 1.4 },
    tracks: {
      ...w.tracks,
      "props.rock.y": [[0, -260], [T.splash - 0.4, -260], [T.splash, FLOOR + 20, "easeIn"], [T.splash + 0.04, FLOOR + 400]],
    },
    script: [
      ...idle("yuki"),
      emo(0, "yuki", "determined", 0), view(0, "yuki", "q64"),
      // Magic circle (close on Yuki), then the beam carries the camera out to the right.
      fx(T.circle, "magicCircle", { actor: "yuki", duration: 2.0, scale: 1.2 }), sfx(0, "sparkle", 0.5),
      act({ at: 0, action: "particles", preset: "sparks", actor: "yuki", anchor: "origin", rate: 40, duration: T.beam, direction: -90, spread: 30, layer: "behind" }),
      play(T.beam - 0.25, "yuki", "power", { duration: 1.3 }),
      fx(T.beam, "beam", { actor: "yuki", to: [BOOM, FLOOR - 60], duration: 1.0 }), sfx(T.beam, "whoosh", 0.6), sfx(T.beam, "riser", 0.35),
      cam(T.beam + 0.05, { x: 1080, y: 560, zoom: 1.0, duration: T.boom - T.beam - 0.05, ease: "easeOut" }),
      fx(T.boom, "explosion", { x: BOOM, y: FLOOR, scale: 1.3 }),
      act({ at: T.boom, action: "particles", preset: "debris", x: BOOM, y: FLOOR }),
      shake(T.boom, 22, 0.4), punch(T.boom, 0.12), sfx(T.boom, "boom", 0.9),
      emo(T.boom + 0.1, "yuki", "excited", 0.15),
      // Lightning, twice on consecutive beats.
      fx(T.bolt, "lightning", { x: BOLT, y: FLOOR, scale: 1.2 }), act({ at: T.bolt, action: "particles", preset: "sparks", x: BOLT, y: FLOOR - 20 }),
      fx(T.bolt2, "lightning", { x: BOLT + 420, y: FLOOR - 10, scale: 1.2 }), act({ at: T.bolt2, action: "particles", preset: "sparks", x: BOLT + 420, y: FLOOR - 30 }),
      act({ at: T.bolt, action: "transition", type: "flash", duration: 0.12, color: "#ffffff" }),
      sfx(T.bolt, "hit", 0.55), sfx(T.bolt2, "hit", 0.55), emo(T.bolt, "yuki", "surprised", 0.08), shake(T.bolt2, 12, 0.2),
      // A whip pan to the campfire.
      cam(T.fire - 0.18, { x: FIRE + 40, y: 700, zoom: 1.6, duration: 0.2, ease: "easeIn" }),
      fx(T.fire - 0.15, "fire", { x: FIRE, y: FLOOR - 10, duration: L - T.fire + 0.2, scale: 1.3 }),
      fx(T.fire + 0.3, "smoke", { x: FIRE, y: FLOOR - 220, duration: L - T.fire }),
      sfx(T.fire - 0.18, "whoosh", 0.6),
      // The rock drops into the pond.
      cam(T.splash - 0.5, { x: POND, y: 700, zoom: 1.45, duration: 0.3, ease: "easeInOut" }),
      fx(T.splash, "splash", { x: POND + 20, y: FLOOR + 20, scale: 1.4 }), sfx(T.splash, "pop", 0.6), sfx(T.splash, "hit", 0.4),
      // Rain begins, everything at once, the camera pulls back.
      act({ at: T.rain - 0.05, action: "particles", preset: "rain" }),
      cam(T.rain, { x: W / 2, y: 560, zoom: 1.0, duration: L - T.rain, ease: "easeOut" }),
      act({ at: T.rain, action: "particles", preset: "confetti", x: MAGE + 200, y: FLOOR }),
      sfx(T.rain, "sparkle", 0.4),
    ],
  });
}

// --- 9. Creatures ----------------------------------------------------------------------------------------
function creatures(): SceneDoc {
  const L = LEN[9];
  type Walker = { id: string; clip: string; y: number; scale: number; z: number; at: number; x0: number };
  const back = 900, front = 1010;
  // A parade, right to left, in two rows, each walker at its own natural speed (× its scale) so the
  // feet never slide; the fast ones start farther out.
  const walkers: Walker[] = [
    { id: "horse", clip: "gallop", y: back, scale: 0.8, z: 0, at: 0, x0: 2150 },
    { id: "duck", clip: "hop", y: back + 30, scale: 1.7, z: 1, at: 0, x0: 1650 },
    { id: "blob", clip: "hop", y: back + 20, scale: 1.25, z: 1, at: 0, x0: 2050 },
    { id: "dog", clip: "trot", y: front, scale: 1.35, z: 2, at: 0, x0: 2000 },
    { id: "cat", clip: "trot", y: front, scale: 1.25, z: 2, at: 0, x0: 2250 },
    { id: "teapot", clip: "hop", y: front, scale: 1.35, z: 2, at: b(4), x0: 1950 },
  ];
  const speed = (w: Walker) => {
    const doc = critters[w.id];
    return clipSpeed(doc, w.clip) * w.scale;
  };
  const w = words([
    { text: "ANIMALS", x: 560, y: 230, at: 0.05, end: b(3), size: 160, fill: C.sun },
    { text: "BIRDS", x: 1200, y: 230, at: b(3), end: b(6), size: 160, fill: C.cream },
    { text: "CREATURES", x: 800, y: 230, at: b(6), end: b(8.5), size: 150, fill: "#9be07a" },
    { text: "EVEN TEAPOTS", x: 960, y: 230, at: b(8.5), end: 1e4, size: 150, fill: C.teal, style: "pop" },
  ]);
  return scene(9, set(street()), {
    actors: walkers.map((wk) => ({ id: wk.id, character: wk.id, x: wk.x0, y: wk.y, scale: wk.scale, z: wk.z, flip: true })),
    props: w.props,
    tracks: { ...w.tracks, "camera.zoom": [[0, 1.12], [L, 1.0, "sineInOut"]], "camera.x": [[0, 1020], [L, 900, "sineInOut"]], "camera.y": [[0, 590], [L, 560]] },
    script: [
      ...idle(...walkers.map((wk) => wk.id)),
      ...walkers.map((wk) => emo(0, wk.id, "happy", 0)),
      ...walkers.map((wk) => {
        const dist = Math.min(speed(wk) * (L - wk.at), wk.x0 + 400);
        return act({ at: wk.at, actor: wk.id, action: "walkTo", x: wk.x0 - dist, clip: wk.clip, speed: speed(wk) });
      }),
      play(b(4), "duck", "flap", { duration: 1.0, layer: 1 }),
      sfx(0, "steps", 0.35), sfx(b(3), "birdie", 0.35), sfx(b(6), "pop", 0.4), sfx(b(8.5), "hit", 0.4),
    ],
  });
}

// --- 10. Deformers ---------------------------------------------------------------------------------------
function deformers(): SceneDoc {
  const L = LEN[10];
  const X = 960, S = 1.75;
  const w = words([
    { text: "DEFORMERS", x: W / 2, y: 150, at: 0.03, end: b(4), size: 130, fill: C.coral },
    { text: "SQUASH", x: 480, y: 560, at: b(4), end: 1e4, size: 120, fill: C.sun, style: "pop", rot: -8 },
    { text: "BEND", x: 1460, y: 460, at: b(5), end: 1e4, size: 120, fill: C.teal, style: "pop", rot: 6 },
    { text: "BULGE", x: 1440, y: 700, at: b(6), end: 1e4, size: 120, fill: "#c9a6ff", style: "pop", rot: -5 },
  ]);
  const bg = `<defs><radialGradient id="cyc2" cx="0.5" cy="0.45" r="0.75"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#f3c6a8"/></radialGradient></defs>${rect(-300, -300, W + 600, H + 600, "url(#cyc2)")}
    <g transform="translate(960 560)">${rays(24, 1500, C.coral, 0.12)}</g><ellipse cx="${W / 2}" cy="${GROUND + 10}" rx="1100" ry="80" fill="#e8b48f" opacity="0.7"/>`;
  return scene(10, set(bg), {
    actors: [{ id: "pom", character: "pom", x: X, y: GROUND - 10, scale: S, z: 1 }],
    props: w.props,
    tracks: { ...w.tracks, "camera.zoom": [[0, 1.0], [L, 1.1, "sineInOut"]], "camera.y": [[0, 560], [L, 600]] },
    script: [
      play(0, "pom", "wag", { loop: true, layer: 1, blend: "additive" }),
      pose(0, "pom", "look", "right", 0.2),
      pose(b(1), "pom", "look", "left", 0.25),
      pose(b(2), "pom", "look", null, 0.2),
      play(b(2), "pom", "flex", { fadeIn: 0, fadeOut: 0 }),
      play(b(4), "pom", "hop", { duration: b(2), loop: true, fadeIn: 0, fadeOut: 0 }),
      play(b(6), "pom", "surprise", { fadeIn: 0, fadeOut: 0 }),
      punch(b(4), 0.05), punch(b(6), 0.08),
      sfx(b(1), "pop", 0.35), sfx(b(2), "pop", 0.4), sfx(b(4), "pop", 0.4), sfx(b(5), "pop", 0.4), sfx(b(6), "bell", 0.35),
    ],
  });
}

// --- 11. Compositing -------------------------------------------------------------------------------------
function compositing(): SceneDoc {
  const L = LEN[11];
  const w = words([
    { text: "COMPOSITING", x: 600, y: 960, at: 0.03, end: 1e4, size: 130, fill: C.sun },
  ]);
  const chips = [
    { t: "clip", x: 1440, y: 170, at: b(1) },
    { t: "blur", x: 1610, y: 300, at: b(2) },
    { t: "glow", x: 860, y: 330, at: b(3) },
    { t: "mask · screen", x: 1340, y: 1010, at: b(4) },
    { t: "screen-space inset", x: 360, y: 620, at: b(5) },
  ];
  return scene(11, [
    { id: "outside", art: street(), filter: { blur: 6 } },
    {
      id: "wall",
      art: `${rect(-300, -300, W + 600, H + 600, "#f0b884")}${rect(-300, 930, W + 600, 450, "#b9774a")}<path d="M-300 930 H${W + 300}" stroke="${C.ink}" stroke-width="5"/>
      <rect x="1150" y="760" width="580" height="34" fill="#d68d5a" stroke="${C.ink}" stroke-width="6"/>`,
      clip: `<path clip-rule="evenodd" d="M-300 -300 H${W + 300} V${H + 300} H-300 Z M1180 220 H1700 V760 H1180 Z"/>`,
      z: 0.5,
    },
    { id: "frame", art: `<rect x="1180" y="220" width="520" height="540" fill="none" stroke="${C.ink}" stroke-width="12"/><path d="M1440 220 V760 M1180 490 H1700" stroke="${C.ink}" stroke-width="9"/>`, z: 0.6 },
    {
      id: "sun",
      art: `<path d="M1180 794 L1700 794 L1560 1180 L820 1180 Z" fill="#fff1a8"/>`,
      blend: "screen",
      mask: `<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient></defs><rect x="800" y="794" width="1000" height="386" fill="url(#fade)"/>`,
      z: 0.8,
    },
    { id: "insetBg", art: `<circle cx="330" cy="400" r="160" fill="#ffe08a"/>`, parallax: 0, z: 8.9 },
    { id: "ring", art: `<circle cx="330" cy="400" r="160" fill="none" stroke="${C.cream}" stroke-width="14"/><circle cx="330" cy="400" r="168" fill="none" stroke="${C.ink}" stroke-width="4"/>`, parallax: 0, z: 10 },
  ], {
    props: [
      ...w.props,
      ...chips.map((c, k) => ({ id: `ch${k}`, art: chip(c.t, C.ink, C.sun, 30, MONO), x: c.x, y: c.y, z: 175, parallax: 0, scale: 0 })),
      {
        id: "lamp",
        art: `<path d="M0 -400 V-60" stroke="${C.ink}" stroke-width="5"/><path d="M0 -64 L46 0 H-46 Z" fill="${C.sun}" stroke="${C.ink}" stroke-width="5" stroke-linejoin="round"/><circle cy="8" r="16" fill="#fffbe0"/>`,
        x: 860, y: 420, z: 2,
        filter: { glow: { radius: 80, color: "#ffd84a" } },
      },
    ],
    actors: [
      { id: "nell", character: "nell", x: 1080, y: 860, scale: 0.85, z: 0.3 },
      { id: "kai", character: "kai", x: 660, y: GROUND, z: 1 },
      { id: "yuki", character: "yuki", x: 330, y: 1010, scale: 1.3, z: 9, clip: { art: `<circle cx="330" cy="400" r="160"/>`, space: "screen" } },
    ],
    camera: { x: 1000, y: 560, zoom: 1.12 },
    tracks: {
      ...w.tracks,
      ...Object.fromEntries(chips.map((c, k) => [`props.ch${k}.scale`, pop(c.at)])),
      "camera.x": [[0, 1000], [L, 930, "sineInOut"]],
      "camera.zoom": [[0, 1.12], [L, 1.02, "sineInOut"]],
    },
    script: [
      play(0, "kai", "idle", { loop: true, layer: -1 }),
      play(0, "yuki", "talk", { loop: true }), emo(0, "yuki", "happy", 0), view(0, "yuki", "front"),
      view(0, "nell", "side"),
      act({ at: 0, actor: "nell", action: "walkTo", x: 1800, duration: 3.6 }),
      act({ at: 0.3, actor: "kai", action: "lookAt", target: "nell" }),
      emo(0, "kai", "happy", 0),
      ...chips.map((c) => sfx(c.at, "pop", 0.35)),
    ],
  });
}

// --- 12. One command -------------------------------------------------------------------------------------
function command(): SceneDoc {
  const L = LEN[12];
  const json = code([
    [`{ "format": "toon-scene",`, "#b9b4e8"],
    [`  "actors": [{ "id": "yuki",`],
    [`    "character": "yuki" }],`],
    [`  "script": [`, "#b9b4e8"],
    [`    { "at": 0.5, "actor": "yuki",`],
    [`      "action": "play",`],
    [`      "clip": "cheer" },`, C.sun],
    [`    { "action": "fx",`],
    [`      "type": "sparkle" } ] }`, C.sun],
  ], 640);
  const cmd = "$ npx toon video promo.json";
  const term = `<g font-family="${MONO}"><rect x="0" y="0" width="900" height="120" rx="20" fill="#0c0b1d" stroke="${C.cream}" stroke-width="4"/>
    <text x="34" y="74" font-size="40" fill="${C.sun}" xml:space="preserve">${esc(cmd)}</text></g>`;
  const bar = (p: string) => `<g font-family="${MONO}"><rect x="0" y="0" width="900" height="34" rx="17" fill="#25234a"/>${p}</g>`;
  const PLAY = b(5);
  // The player: a framed window on the right where the rendered video plays.
  const PX = 1180, PY = 300, PWd = 620, PH = 560;
  const w = words([
    { text: "ONE COMMAND", x: 640, y: 960, at: PLAY, end: 1e4, size: 130, fill: C.sun },
  ]);
  return scene(12, [
    { id: "bg", art: `${rect(-200, -200, W + 400, H + 400, "#1d1b3a")}<g transform="translate(960 540)">${rays(24, 1500, C.violet, 0.25)}</g>`, parallax: 0.4 },
    { id: "playerBg", art: `<rect x="${PX}" y="${PY}" width="${PWd}" height="${PH}" fill="${C.sky}"/><rect x="${PX}" y="${PY + PH - 110}" width="${PWd}" height="110" fill="${C.grass}"/>`, z: 0.5 },
    { id: "playerFrame", art: `<rect x="${PX}" y="${PY}" width="${PWd}" height="${PH}" rx="10" fill="none" stroke="${C.cream}" stroke-width="10"/><rect x="${PX}" y="${PY - 60}" width="${PWd}" height="56" rx="10" fill="${C.cream}"/>
      <text x="${PX + 24}" y="${PY - 22}" font-family="${MONO}" font-size="28" font-weight="700" fill="${C.ink}">promo.mp4</text><circle cx="${PX + PWd - 40}" cy="${PY - 32}" r="12" fill="${C.coral}"/>`, z: 5 },
  ], {
    background: "#1d1b3a",
    actors: [{ id: "yuki", character: "yuki", x: PX + PWd / 2, y: PY + PH - 40, scale: 0.85, z: 2, opacity: 0, clip: { art: `<rect x="${PX}" y="${PY}" width="${PWd}" height="${PH}"/>` } }],
    props: [
      ...w.props,
      { id: "json", art: json, x: 150, y: 110, z: 40, parallax: 0.6, opacity: 0, scale: 1.22 },
      { id: "term", art: term, x: 150, y: 640, z: 40, parallax: 0.6, opacity: 0 },
      // A cover sliding right types the command out.
      { id: "cover", art: rect(-850, 0, 850, 90, "#0c0b1d"), x: 1040, y: 655, z: 41, parallax: 0.6, opacity: 0 },
      { id: "bar", art: bar(""), x: 150, y: 790, z: 40, parallax: 0.6, opacity: 0 },
      { id: "fill", art: `<rect x="0" y="0" width="900" height="34" rx="17" fill="${C.teal}"/>`, x: 150, y: 790, z: 41, parallax: 0.6, scale: [0.001, 1], opacity: 0 },
      { id: "ok", art: `<text x="0" y="0" font-family="${MONO}" font-size="34" font-weight="700" fill="#7ee08a">✓ 1590 frames → promo.mp4</text>`, x: 150, y: 880, z: 40, parallax: 0.6, opacity: 0 },
    ],
    camera: { x: 960, y: 540, zoom: 1.1 },
    tracks: {
      ...w.tracks,
      "props.json.opacity": fade(0, 0.15),
      "props.term.opacity": fade(b(1), 0.1),
      "props.cover.opacity": fade(b(1), 0.1),
      "props.cover.scale": [[0, [1, 1]], [b(1) + 0.1, [1, 1]], [b(3), [0.001, 1]]],
      "props.bar.opacity": fade(b(3), 0.1),
      "props.fill.opacity": fade(b(3), 0.1),
      "props.fill.scale": [[0, [0.001, 1]], [b(3), [0.001, 1]], [PLAY, [1, 1], "easeIn"]],
      "props.ok.opacity": fade(PLAY, 0.1),
      "actors.yuki.opacity": [[0, 0], [PLAY - 0.001, 0], [PLAY, 1]],
      "camera.zoom": [[0, 1.1], [PLAY, 1.0, "sineInOut"], [L, 1.04]],
    },
    script: [
      ...idle("yuki"),
      emo(0, "yuki", "happy", 0), view(0, "yuki", "front"),
      play(PLAY + 0.1, "yuki", "cheer", { duration: L - PLAY }),
      fx(PLAY + 0.2, "sparkle", { actor: "yuki" }),
      sfx(b(1), "steps", 0.25), sfx(PLAY, "hit", 0.5), sfx(PLAY, "sparkle", 0.4),
    ],
  });
}

// --- 13. Tools -------------------------------------------------------------------------------------------
function tools(): SceneDoc {
  const CW = 540, CH = 330;
  const box = (t: string, sub: string, body: string) => `<g font-family="${FONT}">
    <rect x="${-CW / 2}" y="${-CH / 2}" width="${CW}" height="${CH}" rx="26" fill="#16152e" stroke="${C.cream}" stroke-width="4"/>
    <text x="${-CW / 2 + 30}" y="${-CH / 2 + 56}" font-size="38" font-weight="800" fill="${C.cream}">${esc(t)}</text>
    <text x="${-CW / 2 + 30}" y="${-CH / 2 + 94}" font-size="23" font-weight="600" fill="#b9b4e8">${esc(sub)}</text>
    <g transform="translate(0 ${CH / 2 - 120})">${body}</g></g>`;
  const term = (t: string) => `<rect x="${-CW / 2 + 24}" y="58" width="${CW - 48}" height="46" rx="10" fill="#0c0b1d"/><text x="${-CW / 2 + 40}" y="90" font-family="${MONO}" font-size="21" fill="${C.sun}" xml:space="preserve">${esc(t)}</text>`;
  const layersArt = [0, 1, 2].map((k) => `<rect x="${-200 + k * 20}" y="${-60 + k * 22}" width="150" height="34" rx="6" fill="${[C.coral, C.teal, C.sun][k]}" stroke="#0c0b1d" stroke-width="3"/>`).join("") +
    `<path d="M0 -26 H60" stroke="${C.cream}" stroke-width="6" stroke-linecap="round"/><path d="M50 -38 L66 -26 L50 -14" fill="none" stroke="${C.cream}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
     <circle cx="150" cy="-40" r="16" fill="${C.cream}"/><path d="M150 -24 V24 M150 -6 L120 14 M150 -6 L180 14 M150 24 L128 52 M150 24 L172 52" stroke="${C.cream}" stroke-width="7" stroke-linecap="round"/>`;
  const lottieArt = `<text x="-200" y="-28" font-family="${MONO}" font-size="22" fill="#e8e6ff" xml:space="preserve">{ "v": "5.7", "fr": 30,</text><text x="-200" y="4" font-family="${MONO}" font-size="22" fill="#e8e6ff" xml:space="preserve">  "layers": [ … ] }</text>`;
  const sheetArt = `${[0, 1, 2, 3].map((k) => `<rect x="-240" y="${-70 + k * 34}" width="480" height="28" rx="5" fill="#25234a"/>
     <rect x="${-200 + ((k * 97) % 160)}" y="${-68 + k * 34}" width="${110 + ((k * 53) % 120)}" height="24" rx="5" fill="${[C.coral, C.teal, C.sun, "#9b6fc4"][k]}"/>`).join("")}
     <path d="M30 -78 V66" stroke="${C.cream}" stroke-width="3"/>`;
  const curveArt = `<rect x="-240" y="-74" width="480" height="150" rx="8" fill="#25234a"/><path d="M-220 60 C-120 60 -90 -60 0 -60 S120 30 220 -50" fill="none" stroke="${C.sun}" stroke-width="6"/>
     <path d="M-90 -60 H90" stroke="#b9b4e8" stroke-width="2"/><circle cx="-90" cy="-60" r="8" fill="#b9b4e8"/><circle cx="90" cy="-60" r="8" fill="#b9b4e8"/><circle cx="0" cy="-60" r="11" fill="${C.coral}"/>`;
  const fig = (x: number, a: number, c: number) => `<g transform="translate(${x} 0)" stroke="${C.cream}" stroke-width="6" stroke-linecap="round" fill="none"><circle cx="0" cy="-52" r="13" fill="${C.cream}"/><path d="M0 -38 V10 M0 -24 L${-26 * Math.cos(a)} ${-24 - 26 * Math.sin(a)} M0 -24 L${26 * Math.cos(c)} ${-24 - 26 * Math.sin(c)} M0 10 L-16 56 M0 10 L16 56"/></g>`;
  const poseArt = [-180, -60, 60, 180].map((x, k) => `<rect x="${x - 52}" y="-78" width="104" height="150" rx="10" fill="#25234a"/>${fig(x, [0.4, 1.2, -0.5, 1.4][k], [0.4, -0.3, 1.2, 1.4][k])}`).join("");
  const cards: [string, string, string][] = [
    ["Editor: dopesheet", "play a scene · drag to retime", sheetArt],
    ["Editor: curves", "every ease · bezier handles", curveArt],
    ["Editor: poses", "save · apply · copy / paste", poseArt],
    ["PSD / Krita import", "@anime-studio/import-psd", `<g transform="translate(0 -20)">${layersArt}</g>${term("$ toon import hero.psd")}`],
    ["Lottie export", "@anime-studio/lottie", `${lottieArt}${term("$ toon lottie scene.json")}`],
    ["Migrations", "older files keep working", `<text x="-200" y="-10" font-family="${FONT}" font-size="26" font-weight="700" fill="#7ee08a">✓ format v1, forever</text>${term("$ toon migrate *.json")}`],
  ];
  const pos = cards.map((_, k) => [W / 2 + ((k % 3) - 1) * 590, 380 + Math.floor(k / 3) * 370]);
  // Alternate the sides each card flies in from.
  const w = words([{ text: "EDITOR · LOTTIE · PSD", x: W / 2, y: 990, at: b(6), end: 1e4, size: 110, fill: C.sun, rot: -2 }]);
  return scene(13, set(stage()), {
    props: [
      ...w.props,
      ...cards.map(([t, s, body], k) => ({ id: `c${k}`, art: box(t, s, body), x: pos[k][0], y: pos[k][1], z: 40, parallax: 0.5, scale: 0, rotation: k % 2 ? 4 : -4 })),
    ],
    tracks: {
      ...w.tracks,
      ...Object.fromEntries(cards.map((_, k) => [`props.c${k}.scale`, [[0, 0], [Math.max(0.001, b(k) - 0.001), 0], [Math.max(0.002, b(k)), 1.6], [b(k) + 0.1, 0.96, "easeIn"], [b(k) + 0.2, 1, "easeOut"]]])),
      ...Object.fromEntries(cards.map((_, k) => [`props.c${k}.rotation`, [[0, k % 2 ? 4 : -4], [b(k), k % 2 ? 4 : -4], [b(k) + 0.2, 0, "easeOut"]]])),
      "camera.zoom": [[0, 1.12], [LEN[13], 1.0, "sineInOut"]],
    },
    script: [...cards.map((_, k) => sfx(b(k), "hit", 0.4)), sfx(b(6), "pop", 0.4)],
  });
}

// --- 14. Finale ------------------------------------------------------------------------------------------
function finale(): SceneDoc {
  const L = LEN[14];
  const line = [
    { id: "horse", x: 170, scale: 0.55, y: GROUND - 20, z: 0 },
    { id: "nell", x: 380, scale: 0.62, y: GROUND, z: 1 },
    { id: "otto", x: 560, scale: 0.62, y: GROUND, z: 1 },
    { id: "taro", x: 740, scale: 0.66, y: GROUND + 20, z: 2 },
    { id: "yuki", x: 900, scale: 0.66, y: GROUND + 20, z: 2 },
    { id: "pom", x: 1050, scale: 0.8, y: GROUND + 30, z: 3 },
    { id: "ken", x: 1200, scale: 0.66, y: GROUND + 20, z: 2 },
    { id: "maya", x: 1370, scale: 0.62, y: GROUND, z: 1 },
    { id: "kai", x: 1530, scale: 0.62, y: GROUND, z: 1 },
    { id: "dog", x: 1700, scale: 0.9, y: GROUND + 30, z: 3 },
    { id: "pip", x: 1830, scale: 0.6, y: GROUND + 10, z: 2 },
    { id: "duck", x: 640, scale: 1.0, y: GROUND + 60, z: 4 },
    { id: "blob", x: 1290, scale: 0.8, y: GROUND + 60, z: 4 },
    { id: "teapot", x: 1460, scale: 0.85, y: GROUND + 70, z: 4 },
    { id: "cat", x: 820, scale: 0.85, y: GROUND + 70, z: 4 },
  ];
  const people = ["nell", "otto", "taro", "yuki", "ken", "maya", "kai", "pip"];
  const cheer: Record<string, string> = { horse: "rear", dog: "wag", duck: "flap", blob: "bounce", teapot: "cheer", cat: "stretch", pom: "hop" };
  const w = words([
    { text: "OPEN SOURCE", x: W / 2, y: 230, at: b(2), end: 1e4, size: 160, fill: C.sun },
    { text: "MIT", x: W / 2, y: 400, at: b(4), end: 1e4, size: 120, fill: C.coral, style: "pop" },
  ]);
  return scene(14, set(stage()), {
    actors: line.map((a) => ({ id: a.id, character: a.id, x: a.x, y: a.y, scale: a.scale, z: a.z })),
    props: w.props,
    tracks: { ...w.tracks, "camera.zoom": [[0, 1.5], [b(2), 1.0, "easeOut"], [L, 1.03]], "camera.y": [[0, 760], [b(2), 540, "easeOut"]] },
    script: [
      ...idle(...line.map((a) => a.id).filter((id) => id !== "pom")),
      play(0, "pom", "wag", { loop: true, layer: 1, blend: "additive" }),
      ...people.map((id) => view(0, id, "front")),
      ...line.filter((a) => a.id !== "pom").map((a) => emo(0, a.id, "happy", 0)),
      ...people.map((id, k) => play(b(1) + k * 0.05, id, k % 2 ? "cheer" : "wave", { duration: L - b(1) })),
      ...Object.entries(cheer).map(([id, clip], k) => play(b(1) + 0.1 + k * 0.05, id, clip, id === "pom" ? { duration: 1.5, loop: true, fadeIn: 0, fadeOut: 0 } : { duration: L - b(1) - 0.2 })),
      act({ at: b(2), action: "particles", preset: "confetti", x: 500, y: GROUND }),
      act({ at: b(2), action: "particles", preset: "confetti", x: 1420, y: GROUND }),
      act({ at: b(4), action: "particles", preset: "confetti", x: W / 2, y: GROUND, scale: 1.3 }),
      sfx(b(2), "hit", 0.5), sfx(b(2), "sparkle", 0.5), sfx(b(4), "pop", 0.5),
    ],
  });
}

// --- 15. End card ----------------------------------------------------------------------------------------
function end(): SceneDoc {
  const L = LEN[15];
  const urlChip = (t: string, fill: string, ink: string, size: number) => chip(t, fill, ink, size);
  return scene(15, set(stage()), {
    props: [
      { id: "rays", art: rays(24, 1500, C.sun, 0.12), x: W / 2, y: 330, z: -0.5, parallax: 0.6 },
      { id: "logo", art: wordmark(220), x: W / 2, y: 320, z: 50, parallax: 0, scale: 0 },
      { id: "npm", art: `<g font-family="${MONO}"><rect x="-560" y="-56" width="1120" height="100" rx="20" fill="#0c0b1d" stroke="${C.cream}" stroke-width="4"/>
        <text x="0" y="12" text-anchor="middle" font-size="50" font-weight="700" fill="${C.cream}"><tspan fill="${C.sun}">npm i</tspan> @anime-studio/kit</text></g>`, x: W / 2, y: 520, z: 50, parallax: 0, scale: 0 },
      { id: "repo", art: urlChip(REPO, C.sun, C.ink, 40), x: W / 2, y: 690, z: 50, parallax: 0, scale: 0 },
      { id: "docs", art: urlChip(DOCS, C.cream, C.indigo, 36), x: W / 2, y: 830, z: 50, parallax: 0, scale: 0 },
    ],
    tracks: {
      "props.logo.scale": [[0, 3.0], [0.11, 0.93, "easeIn"], [0.24, 1, "easeOut"], [L, 1.04]],
      "props.npm.scale": pop(b(2)),
      "props.repo.scale": pop(b(4)),
      "props.docs.scale": pop(b(5)),
      "props.rays.rotation": [[0, 0], [L, 20]],
      "camera.zoom": [[0, 1.0], [L, 1.04, "sineInOut"]],
    },
    script: [
      act({ at: 0.08, action: "particles", preset: "confetti", x: W / 2, y: 1080, scale: 1.4 }),
      shake(0.1, 12, 0.3),
      fx(0.3, "sparkle", { x: 470, y: 230, scale: 1.3 }), fx(0.45, "sparkle", { x: 1450, y: 300, scale: 1.3 }),
      sfx(0.08, "boom", 0.8), sfx(0.1, "sting", 0.6), sfx(b(2), "pop", 0.45), sfx(b(4), "pop", 0.45), sfx(b(5), "pop", 0.45),
      act({ at: L - 0.7, action: "transition", type: "fade", mode: "out", duration: 0.7, color: C.ink }),
    ],
  }, { duration: L, fadeOut: 2.2, loop: false });
}

// --- Build ---------------------------------------------------------------------------------------------
mkdirSync(join(out, "chars"), { recursive: true });
for (const [id, doc] of Object.entries(characters)) writeFileSync(join(out, "chars", `${id}.toon.json`), JSON.stringify(doc));
copyFileSync(POM, join(out, "chars", "pom.toon.json"));
const builders = { clash, styles, title, faces, motion, talk, hold, physics, effects, creatures, deformers, compositing, command, tools, finale, end };
const shots = IDS.map((id) => builders[id]());
IDS.forEach((id, i) => writeFileSync(join(out, `${id}.scene.json`), JSON.stringify(shots[i], null, 1)));
const seq: SequenceDoc = {
  format: "toon-sequence", version: 1, width: W, height: H, fps: FPS,
  scenes: Object.fromEntries(IDS.map((id) => [id, `${id}.scene.json`])),
  // Hard cuts on the beats; a white flash into the title and into the end card.
  shots: IDS.map((id) => ({ scene: id, ...(id === "title" || id === "end" ? { transition: { type: "flash", duration: 0.12, color: "#ffffff" } } : {}) })) as SequenceDoc["shots"],
};
const seqFile = join(out, "promo.sequence.json");
writeFileSync(seqFile, JSON.stringify(seq, null, 1));

const [mode = "preview", arg] = process.argv.slice(2);
if (mode === "beats") {
  console.log(`measured ${grid.bpm} BPM, phase ${grid.phase} s; period used ${BEAT.toFixed(4)} s (${nBeats} beats in ${grid.length.toFixed(2)} s)`);
  console.log(IDS.map((id, i) => `${String(i).padStart(2)} ${id.padEnd(12)} ${START[i].toFixed(2).padStart(6)} +${LEN[i].toFixed(3)}`).join("\n"), `\ntotal ${TOTAL.toFixed(2)} s`);
} else if (mode === "svg") {
  // Debugging: the frames' SVG at the given global times (out/f<t>.svg).
  const ev = await loadEvaluable(seqFile);
  for (const t of (arg ?? "0").split(",")) writeFileSync(join(out, `f${t}.svg`), frameSvg(ev.frameAtTime(Number(t))));
} else if (mode === "preview") {
  const times = (arg ?? "0.8").split(",").map(Number);
  const ev = await loadEvaluable(seqFile);
  const raster = new Rasterizer({ width: 640, height: 360 });
  const files = times.map((t, i) => {
    const f = join(out, `p${i}.png`);
    writeFileSync(f, raster.png(frameSvg(ev.frameAtTime(t))));
    return f;
  });
  const cols = Number(process.env.COLS ?? 3);
  const rows: string[] = [];
  for (let i = 0; i < files.length; i += cols) {
    const r = join(out, `row${i}.png`);
    execFileSync("magick", [...files.slice(i, i + cols), "+append", r]);
    rows.push(r);
  }
  execFileSync("magick", [...rows, "-append", join(out, "preview.png")]);
  console.log(join(out, "preview.png"), `(${TOTAL.toFixed(2)} s)`);
} else if (mode === "poster") {
  const t = arg ? Number(arg) : START[8] + b(4) + 0.1; // the beam landing: the explosion, "BOOM!"
  const ev = await loadEvaluable(seqFile);
  const png = join(out, "poster.png");
  writeFileSync(png, new Rasterizer({ width: W, height: H }).png(frameSvg(ev.frameAtTime(t))));
  execFileSync("magick", [png, "-quality", "88", join(dir, "poster.jpg")]);
  console.log(join(dir, "poster.jpg"), `(t = ${t})`);
} else {
  const target = join(dir, "animestudio-promo-0.4.mp4");
  const r = await renderVideo(seqFile, { out: target, crf: 22, onProgress: (d, n) => process.stdout.write(`\r${d}/${n}`) });
  console.log(`\n${r.frames} frames (${r.duration.toFixed(2)} s) in ${r.elapsed.toFixed(1)} s → ${target}`);
}
