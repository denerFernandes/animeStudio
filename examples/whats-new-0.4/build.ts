/**
 * "What's new in animeStudio 0.4" — a 16:9 video (about 40 s) of the release, one shot per headline:
 * the anime toolkit, particles and the effects library, a non-human cast, deformers and drivers,
 * compositing, and the new tools. Same look and sounds as the feature promo (`examples/promo`), with
 * characters built by the 0.4 kit (anime style, animals, birds, a jelly monster, a living teapot) and
 * the hand-made deformer critter `examples/characters/pom.toon.json`.
 *
 * Made like the 0.3 video: this script writes the characters, one scene per shot and a sequence to
 * `out/`, and `renderVideo` (`toon video`) renders the MP4 with its audio mix. The music is one track
 * carried across the shots with `sound.from`.
 *
 *   npx tsx examples/whats-new-0.4/build.ts preview 1.5,8,12.2     (global times → contact sheet)
 *   npx tsx examples/whats-new-0.4/build.ts poster 3.1               (one full-size frame → poster.jpg)
 *   npx tsx examples/whats-new-0.4/build.ts video
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type ActionDef, type SceneDoc, type SequenceDoc, type ToonDoc, frameToSVG as frameSvg } from "@anime-studio/core";
import { type CartoonLook, animalCharacter, animalSpeed, birdCharacter, blobCharacter, cartoonCharacter, clipSpeed, livingPropCharacter } from "@anime-studio/kit";
import { Rasterizer, loadEvaluable, renderVideo } from "../../packages/cli/src/index";
import { cast } from "../promo/cast";
import { C, FONT, GROUND, H, MONO, W, card, code, rect, signature, stage, street, studio, wordmark } from "../promo/look";

const dir = import.meta.dirname;
const out = join(dir, "out");
const promo = join(dir, "..", "promo");
const audioData = JSON.parse(readFileSync(join(promo, "data", "audio.json"), "utf8")) as { files: Record<string, string> };
const AUDIO = Object.fromEntries(Object.entries(audioData.files).map(([k, f]) => [k, join(promo, "audio", f)]));

const FPS = 30;
// The release this video announces (written literally: the package version is bumped at release time).
const VERSION = "v0.4";
const REPO = "github.com/denerFernandes/animeStudio";
type Track = NonNullable<SceneDoc["tracks"]>[string];
type Prop = Record<string, unknown>;

// --- The cast ------------------------------------------------------------------------------------------
// Three original anime characters (`style: "anime"`), the promo's cartoon cast, and the 0.4 kit's
// non-human characters, each built from a short look.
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
  ...critters,
};
const POM = join(dir, "..", "characters", "pom.toon.json");

// --- Helpers (as in the 0.3 video) ---------------------------------------------------------------------
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const act = (o: Record<string, unknown>) => o as ActionDef;
const fx = (at: number, type: string, o: Record<string, unknown> = {}) => act({ at, action: "fx", type, ...o });
const play = (at: number, actor: string, clip: string, o: Record<string, unknown> = {}) => act({ at, actor, action: "play", clip, ...o });
const emo = (at: number, actor: string, value: string, duration = 0.25) => act({ at, actor, action: "pose", control: "emotion", value, duration });
const pose = (at: number, actor: string, control: string, value: string | null, duration = 0) => act({ at, actor, action: "pose", control, value, duration });
const view = (at: number, actor: string, value: string, duration = 0) => pose(at, actor, "view", value, duration);
const idle = (...ids: string[]) => ids.map((a) => play(0, a, "idle", { loop: true, layer: -1 }));
const sfx = (at: number, audio: string, volume = 0.5) => act({ at, action: "sound", audio, volume });
const cardProp = (n: number, title: string, sub: string, at: number, end: number) => ({
  prop: { id: "card", art: card(n, title, sub), x: -1600, y: 44, z: 150, parallax: 0 },
  tracks: { "props.card.x": [[0, -1600], [at, -1600], [at + 0.45, 44, "backOut"], [end - 0.5, 44], [end - 0.15, -1600, "easeIn"]] as Track },
});
const pop = (at: number, to = 1): Track => [[0, 0], [at, 0], [at + 0.22, to * 1.15, "easeOut"], [at + 0.4, to, "sineInOut"]];
/** Pops in at `at` and shrinks away at `end`. */
const popInOut = (at: number, end: number): Track => [[0, 0], [at, 0], [at + 0.2, 1.12, "easeOut"], [at + 0.34, 1, "sineInOut"], [end - 0.18, 1], [end, 0, "easeIn"]];
const fade = (at: number, d = 0.3): Track => [[0, 0], [at, 0], [at + d, 1]];
/** A rounded chip of text, centred on its origin. */
const chip = (t: string, fill: string = C.sun, ink: string = C.ink, size = 40, font = FONT) => {
  const w = t.length * size * (font === MONO ? 0.62 : 0.56) + 70;
  return `<g font-family="${font}"><rect x="${-w / 2}" y="${-size}" width="${w}" height="${size * 2}" rx="${size}" fill="${fill}" stroke="${C.ink}" stroke-width="4"/>
  <text x="0" y="${size * 0.36}" text-anchor="middle" font-size="${size}" font-weight="800" fill="${ink}">${esc(t)}</text></g>`;
};
/** A code-style label chip that pops in and out: what the frame is showing, in the format's words. */
const tag = (id: string, text: string, x: number, y: number, at: number, end: number, fill: string = C.ink, ink: string = C.sun, size = 30) => ({
  prop: { id, art: chip(text, fill, ink, size, MONO), x, y, z: 160, parallax: 0, scale: 0 },
  track: [`props.${id}.scale`, popInOut(at, end)] as [string, Track],
});
/** One line of monospaced text (origin: its left baseline). */
const mono = (t: string, fill = "#e8e6ff", size = 28, weight = 400) =>
  `<text x="0" y="0" font-family="${MONO}" font-size="${size}" font-weight="${weight}" fill="${fill}" xml:space="preserve">${esc(t)}</text>`;

// The global timeline: shot lengths, and where each starts (the music's `from` in each scene).
const LEN = [2.4, 8.2, 6.6, 5.8, 5.0, 4.2, 4.6, 3.6];
const START = LEN.map((_, i) => LEN.slice(0, i).reduce((a, b) => a + b, 0));
const TOTAL = START[LEN.length - 1] + LEN[LEN.length - 1];

const scene = (i: number, layers: SceneDoc["layers"], extra: Partial<SceneDoc> & { props?: Prop[]; script: ActionDef[] }, music: Record<string, unknown> = {}): SceneDoc => ({
  format: "toon-scene", version: 1, width: W, height: H, fps: FPS, duration: LEN[i], background: C.cream,
  characters: { ...Object.fromEntries(Object.keys(characters).map((k) => [k, `chars/${k}.toon.json`])), pom: "chars/pom.toon.json" },
  audio: AUDIO,
  camera: { x: W / 2, y: H / 2, zoom: 1 },
  layers,
  ...extra,
  props: [...(extra.props ?? []), { id: "sign", art: signature(REPO), x: 0, y: 0, z: 200, parallax: 0 }],
  script: [
    // One music track across every shot: each scene starts it where the last one stopped.
    { at: 0, action: "sound", audio: "music", volume: 0.34, from: START[i], loop: true, ...music },
    ...(i ? [sfx(0, "whoosh", 0.4)] : []),
    ...extra.script,
  ],
}) as SceneDoc;
const set = (art: string) => [{ id: "set", art }];

// --- Sets for the run (tiled: one period each) ------------------------------------------------------------
const sky = () => `${rect(0, 0, W, H, C.sky)}${[[300, 150, 1], [1100, 110, 1.3], [1650, 190, 0.9]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#fff"><ellipse rx="90" ry="34"/><ellipse cx="-50" cy="8" rx="56" ry="28"/><ellipse cx="54" cy="10" rx="60" ry="26"/></g>`).join("")}`;
const hills = () => `<path d="M0 640 C240 520 480 520 720 600 S1200 700 1440 580 S1800 560 1920 640 V1080 H0 Z" fill="#a9d68c" stroke="${C.ink}" stroke-width="4"/>`;
const houses = () => [[40, 420, 300, C.coral], [420, 380, 260, "#f2b544"], [760, 440, 320, "#8fb8de"], [1180, 400, 280, "#f29e8e"], [1540, 360, 300, "#c7b2ea"]]
  .map(([x, top, w, c]) => {
    const [X, T, Wd] = [x as number, top as number, w as number];
    return `<g stroke="${C.ink}" stroke-width="4" stroke-linejoin="round"><path d="M${X} 790 V${T + 80} L${X + Wd / 2} ${T} L${X + Wd} ${T + 80} V790 Z" fill="${c}"/>
    <rect x="${X + Wd * 0.2}" y="${T + 130}" width="${Wd * 0.22}" height="${Wd * 0.22}" fill="#fff7d6"/><rect x="${X + Wd * 0.58}" y="${T + 130}" width="${Wd * 0.22}" height="${Wd * 0.22}" fill="#fff7d6"/></g>`;
  }).join("");
const road = () => `${rect(-1, 790, 362, 50, "#d9d3c7")}<path d="M-1 790 H361" stroke="${C.ink}" stroke-width="4"/>${rect(-1, 840, 362, 240, "#bdb6a8")}<path d="M60 1000 h120" stroke="#f4efe4" stroke-width="12" stroke-linecap="round"/>`;

// --- 0. Title ------------------------------------------------------------------------------------------
function title(): SceneDoc {
  return scene(0, set(stage()), {
    actors: [
      { id: "yuki", character: "yuki", x: 360, y: GROUND, scale: 1.0, z: 1 },
      { id: "blob", character: "blob", x: 1250, y: GROUND, scale: 1.5, z: 1 },
      { id: "dog", character: "dog", x: 1660, y: GROUND, scale: 1.6, flip: true, z: 2 },
    ],
    props: [
      { id: "logo", art: wordmark(170), x: W / 2, y: 380, z: 50, parallax: 0, scale: 0 },
      { id: "ver", art: chip(`${VERSION} · what's new`), x: W / 2, y: 560, z: 50, parallax: 0, scale: 0 },
    ],
    tracks: {
      "props.logo.scale": pop(0.1),
      "props.ver.scale": pop(0.55),
      "actors.yuki.y": [[0, GROUND + 900], [0.2, GROUND + 900], [0.6, GROUND, "backOut"]],
      "actors.blob.y": [[0, GROUND + 700], [0.35, GROUND + 700], [0.75, GROUND, "backOut"]],
      "actors.dog.y": [[0, GROUND + 600], [0.45, GROUND + 600], [0.85, GROUND, "backOut"]],
    },
    script: [
      ...idle("yuki", "blob", "dog"),
      emo(0, "yuki", "starry", 0), view(0, "yuki", "half"),
      emo(0, "blob", "happy", 0), emo(0, "dog", "happy", 0),
      play(0.9, "yuki", "wave", { duration: 1.4 }),
      play(1.0, "blob", "bounce", { duration: 1.2 }),
      play(0.95, "dog", "wag", { duration: 1.5 }),
      fx(0.2, "sparkle", { x: 640, y: 300 }), fx(0.6, "sparkle", { x: 1290, y: 560 }),
      sfx(0.1, "sparkle"), sfx(0.55, "pop"),
    ],
  }, { fadeIn: 0.4 });
}

// --- 1. Anime toolkit ----------------------------------------------------------------------------------
const POSTER_T = 6.95; // the impact frame of shot 1, in the shot's time
function anime(): SceneDoc {
  const L = LEN[1];
  const c = cardProp(1, "An anime toolkit", `"anime" style · emotions · chibi · twos · scroll · afterimage · impact frame`, 0.2, L);
  const S = 1.0; // Taro's scale
  const run = characters.taro.clips!.run as { stride?: number; duration: number };
  // The road slides back at the speed the feet push: the run's stride per cycle (seen side-on).
  const speed = -((run.stride ?? 300) * S) / run.duration;
  const RUN = 3.7, STOP = 5.7, DASH = 6.45, HIT = POSTER_T;
  const X = 760;
  // Ken arrives on the road as it slides, and stops with it.
  const kenX: Track = [[0, 2600], [STOP - 0.9, 2600 + speed * 0], [STOP, 1200, "easeOut"]];
  const tags = [
    tag("t1", `emotion: "starry"`, X, 215, 0.6, 1.45),
    tag("t2", `emotion: "flustered"  faceFx: "blush"`, X, 215, 1.5, 2.35),
    tag("t3", `proportions: "chibi"`, X, 250, 2.55, 3.55),
    tag("t4", `timing: twos  ·  layer scroll`, W / 2, 250, RUN + 0.2, STOP),
    tag("t5", `afterimage  ·  impactFrame: "silhouette"`, W / 2, 250, DASH, L - 0.1),
  ];
  return scene(1, [
    { id: "sky", art: sky() },
    { id: "hills", art: hills(), tile: { x: 1920 } },
    { id: "houses", art: houses(), tile: { x: 1920 } },
    { id: "road", art: road(), tile: { x: 360 } },
  ], {
    actors: [
      { id: "taro", character: "taro", x: X, y: GROUND, scale: S, z: 2 },
      { id: "ken", character: "ken", x: 2600, y: GROUND, scale: 1.0, flip: true, z: 1 },
    ],
    props: [c.prop, ...tags.map((t) => t.prop)],
    tracks: {
      ...c.tracks,
      ...Object.fromEntries(tags.map((t) => t.track)),
      "actors.ken.x": kenX,
      // Close on Taro's face for the emotions, back out for the chibi switch and the run.
      "camera.zoom": [[0, 3.3], [2.4, 3.3], [2.75, 1, "sineInOut"]],
      "camera.y": [[0, 465], [2.4, 465], [2.75, H / 2, "sineInOut"]],
      "camera.x": [[0, X], [2.4, X], [2.75, W / 2, "sineInOut"]],
    },
    script: [
      ...idle("taro", "ken"),
      emo(0, "taro", "neutral", 0), view(0, "taro", "half"),
      emo(0, "ken", "determined", 0), view(0, "ken", "half"),
      emo(0.6, "taro", "starry", 0.15), fx(0.65, "sparkle", { actor: "taro" }), sfx(0.6, "sparkle", 0.35),
      emo(1.5, "taro", "flustered", 0.15), pose(1.5, "taro", "faceFx", "blush", 0.15),
      pose(2.4, "taro", "faceFx", "none", 0.1), emo(2.5, "taro", "excited", 0.1),
      pose(2.6, "taro", "proportions", "chibi", 0.2), fx(2.6, "poof", { actor: "taro", anchor: "body" }), sfx(2.6, "pop", 0.45),
      play(2.85, "taro", "cheer", { duration: 0.8 }),
      pose(3.45, "taro", "proportions", "normal", 0.2), sfx(3.45, "pop", 0.35),
      // The run: held in place on twos while the set slides under it.
      emo(RUN - 0.1, "taro", "determined", 0.1), view(RUN - 0.15, "taro", "side", 0.15),
      act({ at: RUN, action: "timing", twos: 2 }),
      play(RUN, "taro", "run", { loop: true, duration: STOP + 0.15 - RUN }),
      ...["road", "houses", "hills"].flatMap((layer, k) => [
        act({ at: RUN, action: "scroll", layer, speed: speed * [1, 0.45, 0.15][k], duration: 0.35 }),
        act({ at: STOP - 0.5, action: "scroll", layer, speed: 0, duration: 0.5 }),
      ]),
      sfx(RUN, "steps", 0.3),
      // Back on ones for the dash and the punch.
      act({ at: STOP, action: "timing", twos: 1 }),
      play(STOP, "taro", "stance", { loop: true, layer: -1 }),
      view(STOP, "taro", "q64", 0.15),
      act({ at: DASH, actor: "taro", action: "walkTo", x: 990, duration: 0.3, clip: "run" }),
      act({ at: DASH, actor: "taro", action: "afterimage", duration: 0.35, count: 4 }),
      fx(DASH, "speedLines", { angle: 0, duration: 0.5 }),
      fx(DASH, "dust", { actor: "taro", anchor: "origin" }),
      play(HIT - 0.2, "taro", "punch", { duration: 0.6, fadeIn: 0.05 }),
      fx(HIT, "impactFrame", { style: "silhouette", duration: 0.14 }),
      fx(HIT, "burst", { actor: "ken" }),
      act({ at: HIT, action: "shake", duration: 0.3, amount: 14 }),
      emo(HIT, "ken", "dizzy", 0.05),
      act({ at: HIT + 0.04, actor: "ken", action: "fall", side: "back", from: "taro", distance: 0 }),
      fx(HIT + 0.7, "stars", { actor: "ken", duration: 0.9 }),
      sfx(DASH, "whoosh", 0.4), sfx(HIT, "punch", 0.6), sfx(HIT + 0.7, "birdie", 0.35),
    ],
  });
}

// --- 2. Particles and the effects library --------------------------------------------------------------
function effects(): SceneDoc {
  const L = LEN[2];
  const c = cardProp(2, "Particles + an effects library", "fire · smoke · splash · explosion · beam · magicCircle · lightning · particles", 0.2, L);
  const FLOOR = 980;
  const night = `${rect(0, 0, W, H, "#1b2340")}
    ${Array.from({ length: 60 }, (_, i) => `<circle cx="${(i * 233) % W}" cy="${(i * 131) % 520}" r="${1.5 + (i % 3)}" fill="#fff" opacity="0.6"/>`).join("")}
    ${rect(0, FLOOR - 60, W, H - FLOOR + 60, "#2a3f4e")}<path d="M0 ${FLOOR - 60} H${W}" stroke="#4d6a7a" stroke-width="4"/>`;
  const logs = `<g stroke="${C.ink}" stroke-width="5" stroke-linejoin="round"><rect x="-90" y="-26" width="180" height="30" rx="14" fill="#7a4a2a" transform="rotate(-12)"/><rect x="-90" y="-26" width="180" height="30" rx="14" fill="#8a5632" transform="rotate(12)"/></g>`;
  const rock = `<path d="M-44 0 C-50 -40 -10 -62 20 -54 C52 -46 56 -10 44 0 Z" fill="#8b8798" stroke="${C.ink}" stroke-width="5"/>`;
  const pond = `<ellipse cx="0" cy="0" rx="170" ry="34" fill="#3d8fd0" stroke="${C.ink}" stroke-width="5"/><ellipse cx="-30" cy="-6" rx="90" ry="12" fill="#7cc3f0" opacity="0.7"/>`;
  const MAGE = 360, FIRE = 820, BOOM = 1560, BOLT = 1240, POND = 1450;
  const tags = [
    tag("t1", "magicCircle", MAGE, 1045, 0.5, 2.0),
    tag("t2", "fire  ·  smoke", FIRE, 560, 1.0, 3.0),
    tag("t3", "beam", 1000, 420, 1.6, 2.7),
    tag("t4", "explosion  ·  particles: debris", BOOM - 100, 420, 2.75, 4.0),
    tag("t5", "lightning  ·  particles: sparks", BOLT, 420, 4.1, 5.3),
    tag("t6", "splash", POND, 760, 5.5, L - 0.1),
  ];
  return scene(2, set(night), {
    actors: [{ id: "yuki", character: "yuki", x: MAGE, y: FLOOR, scale: 1.0, z: 1 }],
    props: [
      c.prop, ...tags.map((t) => t.prop),
      { id: "logs", art: logs, x: FIRE, y: FLOOR, z: 1 },
      { id: "pond", art: pond, x: POND, y: FLOOR + 20, z: 0.5 },
      { id: "rock", art: rock, x: POND + 20, y: -200, z: 1.5 },
    ],
    tracks: {
      ...c.tracks,
      ...Object.fromEntries(tags.map((t) => t.track)),
      "props.rock.y": [[0, -200], [5.0, -200], [5.45, FLOOR + 20, "easeIn"], [5.5, FLOOR + 400]],
    },
    script: [
      ...idle("yuki"),
      emo(0, "yuki", "determined", 0), view(0, "yuki", "q64"),
      fx(0.4, "magicCircle", { actor: "yuki", duration: 2.2 }), sfx(0.4, "sparkle", 0.4),
      fx(0.9, "fire", { x: FIRE, y: FLOOR - 10, duration: L - 0.9 }),
      fx(1.4, "smoke", { x: FIRE, y: FLOOR - 160, duration: L - 1.4 }),
      play(1.4, "yuki", "power", { duration: 1.2 }),
      fx(1.6, "beam", { actor: "yuki", to: [BOOM, FLOOR - 60], duration: 1.1 }),
      fx(2.7, "explosion", { x: BOOM, y: FLOOR }),
      act({ at: 2.7, action: "particles", preset: "debris", x: BOOM, y: FLOOR }),
      act({ at: 2.7, action: "shake", duration: 0.3, amount: 10 }),
      sfx(2.7, "punch", 0.55),
      emo(2.8, "yuki", "excited", 0.2),
      fx(4.1, "lightning", { x: BOLT, y: FLOOR }),
      act({ at: 4.1, action: "particles", preset: "sparks", x: BOLT, y: FLOOR - 20 }),
      fx(4.5, "lightning", { x: BOLT + 380, y: FLOOR - 10 }),
      act({ at: 4.5, action: "particles", preset: "sparks", x: BOLT + 380, y: FLOOR - 30 }),
      emo(4.15, "yuki", "surprised", 0.1),
      sfx(4.1, "bell", 0.3),
      fx(5.45, "splash", { x: POND + 20, y: FLOOR + 20 }),
      emo(5.5, "yuki", "joy", 0.2),
      sfx(5.45, "pop", 0.45),
    ],
  });
}

// --- 3. Beyond humans ------------------------------------------------------------------------------------
function creatures(): SceneDoc {
  const L = LEN[3];
  const c = cardProp(3, "Beyond humans", "Animals with real gaits · birds · a jelly monster · living props", 0.2, L);
  const ARRIVE = 3.3;
  // Each walks in at its own natural speed (× its scale), so the feet never slide; all arrive by ARRIVE.
  type Walker = { id: string; clip: string; to: number; y: number; scale: number; z: number; then: string; label: string; speed?: number };
  const back = 955, front = 1000;
  const walkers: Walker[] = [
    // Fastest on the left: they start farthest back, so nobody overtakes on screen.
    { id: "horse", clip: "trot", to: 250, y: back, scale: 0.72, z: 0, then: "rear", label: "horse · trot" },
    { id: "dog", clip: "trot", to: 580, y: front, scale: 1.3, z: 1, then: "bark", label: "dog · trot" },
    { id: "blob", clip: "walk", to: 880, y: back, scale: 1.15, z: 0, then: "jump", label: "blob · hop" },
    { id: "cat", clip: "sneak", to: 1160, y: front, scale: 1.2, z: 1, then: "stretch", label: "cat · sneak" },
    { id: "teapot", clip: "walk", to: 1440, y: back, scale: 1.25, z: 0, then: "pour", label: "teapot · walk" },
    { id: "duck", clip: "walk", to: 1720, y: front, scale: 1.7, z: 1, then: "flap", label: "duck · waddle" },
  ];
  const sp = (w: Walker) => {
    const doc = critters[w.id];
    const nat = w.clip === "trot" || w.clip === "run" ? animalSpeed(doc)[w.clip as "trot"] : clipSpeed(doc, w.clip);
    return nat * w.scale;
  };
  const tags = walkers.map((w, k) => tag(`t${k}`, w.label, w.to, 1046, ARRIVE + 0.1 + k * 0.08, L - 0.1, C.cream, C.ink, 22));
  return scene(3, set(street()), {
    actors: walkers.map((w) => ({ id: w.id, character: w.id, x: w.to - sp(w) * (ARRIVE - 0.3), y: w.y, scale: w.scale, z: w.z })),
    props: [c.prop, ...tags.map((t) => t.prop)],
    tracks: { ...c.tracks, ...Object.fromEntries(tags.map((t) => t.track)) },
    script: [
      ...idle(...walkers.map((w) => w.id)),
      ...walkers.map((w) => emo(0, w.id, "happy", 0)),
      ...walkers.map((w) => act({ at: 0.3, actor: w.id, action: "walkTo", x: w.to, clip: w.clip, duration: ARRIVE - 0.3 })),
      ...walkers.map((w, k) => play(ARRIVE + 0.15 + k * 0.1, w.id, w.then, { duration: 1.5 })),
      sfx(0.3, "steps", 0.35), sfx(ARRIVE + 0.3, "birdie", 0.3),
    ],
  });
}

// --- 4. Deformers and drivers ----------------------------------------------------------------------------
function deformers(): SceneDoc {
  const L = LEN[4];
  const c = cardProp(4, "Deformers + driven keys", "lattice · bend · bulge · squash · curve, and drivers linked to the pose", 0.2, L);
  const X = 820, S = 1.75;
  const json = code([
    [`"deformers": [`, "#b9b4e8"],
    [`  { "type": "lattice", "id": "turn" },`],
    [`  { "type": "bend",  "id": "earBendL" },`],
    [`  { "type": "bulge", "id": "eyePopL" },`],
    [`  { "type": "squash","id": "squash" },`],
    [`  { "type": "curve", "id": "tailCurve" }`],
    [`],`, "#b9b4e8"],
    [`"drivers": [ elbow angle → bicep ]`, C.sun],
  ], 640);
  const tags = [
    tag("t1", "lattice: a head turn", X, 1030, 0.4, 1.75),
    tag("t2", "driver: elbow → bicep", X, 1030, 1.8, 2.75),
    tag("t3", "squash · bend ears · curve tail", X, 1030, 2.8, 3.95),
    tag("t4", "bulge: popping eyes", X, 1030, 4.0, L - 0.1),
  ];
  return scene(4, set(studio()), {
    actors: [{ id: "pom", character: "pom", x: X, y: GROUND - 10, scale: S, z: 1 }],
    props: [c.prop, ...tags.map((t) => t.prop), { id: "json", art: json, x: 1220, y: 330, z: 40, parallax: 0, opacity: 0 }],
    tracks: { ...c.tracks, ...Object.fromEntries(tags.map((t) => t.track)), "props.json.opacity": fade(0.5, 0.3) },
    script: [
      play(0, "pom", "wag", { loop: true, layer: 1, blend: "additive" }),
      pose(0.4, "pom", "look", "right", 0.35),
      pose(1.0, "pom", "look", "left", 0.4),
      pose(1.55, "pom", "look", null, 0.25),
      play(1.8, "pom", "flex", { fadeIn: 0, fadeOut: 0 }),
      play(2.8, "pom", "hop", { duration: 1.2, loop: true, fadeIn: 0, fadeOut: 0 }),
      play(4.0, "pom", "surprise", { fadeIn: 0, fadeOut: 0 }),
      sfx(1.8, "pop", 0.35), sfx(2.85, "pop", 0.3), sfx(3.45, "pop", 0.3), sfx(4.0, "bell", 0.3),
    ],
  });
}

// --- 5. Compositing --------------------------------------------------------------------------------------
function compositing(): SceneDoc {
  const L = LEN[5];
  const c = cardProp(5, "Compositing", "blend · filter (blur, glow) · clip · mask — on layers, props and actors", 0.2, L);
  const tags = [
    tag("t1", "clip: a window cut out", 1440, 180, 0.5, L - 0.1),
    tag("t2", "filter: blur", 1440, 300, 0.8, L - 0.1, C.cream, C.ink, 26),
    tag("t3", "blend: screen  ·  mask", 1300, 1030, 1.1, L - 0.1),
    tag("t4", "filter: glow", 860, 220, 1.4, L - 0.1),
    tag("t5", "clip in screen space", 300, 590, 1.7, L - 0.1, C.cream, C.ink, 26),
  ];
  return scene(5, [
    // The street outside, a blurred plate seen through the window.
    { id: "outside", art: street(), filter: { blur: 5 } },
    // The room's wall with the window cut out of it (a clip with a hole).
    {
      id: "wall",
      art: `${rect(0, 0, W, H, "#f0b884")}${rect(0, 930, W, 150, "#b9774a")}<path d="M0 930 H${W}" stroke="${C.ink}" stroke-width="5"/>
      <rect x="1150" y="760" width="580" height="34" fill="#d68d5a" stroke="${C.ink}" stroke-width="6"/>`,
      clip: `<path clip-rule="evenodd" d="M0 0 H${W} V${H} H0 Z M1180 220 H1700 V760 H1180 Z"/>`,
      z: 0.5,
    },
    { id: "frame", art: `<rect x="1180" y="220" width="520" height="540" fill="none" stroke="${C.ink}" stroke-width="12"/><path d="M1440 220 V760 M1180 490 H1700" stroke="${C.ink}" stroke-width="9"/>`, z: 0.6 },
    // Sunlight from the window on the floor: screen-blended, faded by a gradient mask.
    {
      id: "sun",
      art: `<path d="M1180 794 L1700 794 L1560 1080 L820 1080 Z" fill="#fff1a8"/>`,
      blend: "screen",
      mask: `<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient></defs><rect x="800" y="794" width="1000" height="286" fill="url(#fade)"/>`,
      z: 0.8,
    },
    { id: "insetBg", art: `<circle cx="300" cy="400" r="150" fill="#ffe08a"/>`, parallax: 0, z: 8.9 },
    { id: "ring", art: `<circle cx="300" cy="400" r="150" fill="none" stroke="${C.cream}" stroke-width="14"/><circle cx="300" cy="400" r="158" fill="none" stroke="${C.ink}" stroke-width="4"/>`, parallax: 0, z: 10 },
  ], {
    props: [
      c.prop, ...tags.map((t) => t.prop),
      {
        id: "lamp",
        art: `<path d="M0 -400 V-60" stroke="${C.ink}" stroke-width="5"/><path d="M0 -64 L46 0 H-46 Z" fill="${C.sun}" stroke="${C.ink}" stroke-width="5" stroke-linejoin="round"/><circle cy="8" r="16" fill="#fffbe0"/>`,
        x: 860, y: 400, z: 2,
        filter: { glow: { radius: 70, color: "#ffd84a" } },
      },
    ],
    actors: [
      { id: "nell", character: "nell", x: 1080, y: 860, scale: 0.85, z: 0.3 },
      { id: "kai", character: "kai", x: 640, y: GROUND, z: 1 },
      { id: "yuki", character: "yuki", x: 300, y: 1000, scale: 1.25, z: 9, clip: { art: `<circle cx="300" cy="400" r="150"/>`, space: "screen" } },
    ],
    tracks: { ...c.tracks, ...Object.fromEntries(tags.map((t) => t.track)) },
    script: [
      play(0, "kai", "idle", { loop: true, layer: -1 }),
      play(0, "yuki", "talk", { loop: true }), emo(0, "yuki", "happy", 0), view(0, "yuki", "front"),
      view(0, "nell", "side"),
      act({ at: 0.2, actor: "nell", action: "walkTo", x: 1820, duration: 4.0 }),
      act({ at: 0.6, actor: "kai", action: "lookAt", target: "nell" }),
      emo(0, "kai", "happy", 0),
    ],
  });
}

// --- 6. Tooling ------------------------------------------------------------------------------------------
function tooling(): SceneDoc {
  const L = LEN[6];
  const c = cardProp(6, "New tools", "Import · export · a scene editor · migrations · a docs site", 0.2, L);
  const CW = 540, CH = 330;
  const box = (t: string, sub: string, body: string) => `<g font-family="${FONT}">
    <rect x="${-CW / 2}" y="${-CH / 2}" width="${CW}" height="${CH}" rx="26" fill="#16152e" stroke="${C.ink}" stroke-width="4"/>
    <text x="${-CW / 2 + 30}" y="${-CH / 2 + 56}" font-size="36" font-weight="800" fill="${C.cream}">${esc(t)}</text>
    <text x="${-CW / 2 + 30}" y="${-CH / 2 + 94}" font-size="22" font-weight="600" fill="#b9b4e8">${esc(sub)}</text>
    <g transform="translate(0 ${CH / 2 - 120})">${body}</g></g>`;
  const term = (t: string) => `<rect x="${-CW / 2 + 24}" y="58" width="${CW - 48}" height="46" rx="10" fill="#0c0b1d"/><text x="${-CW / 2 + 40}" y="90" font-family="${MONO}" font-size="21" fill="${C.sun}" xml:space="preserve">${esc(t)}</text>`;
  // Little drawings of each tool.
  const layersArt = [0, 1, 2].map((k) => `<rect x="${-200 + k * 20}" y="${-60 + k * 22}" width="150" height="34" rx="6" fill="${[C.coral, C.teal, C.sun][k]}" stroke="#0c0b1d" stroke-width="3"/>`).join("") +
    `<path d="M0 -26 H60" stroke="${C.cream}" stroke-width="6" stroke-linecap="round"/><path d="M50 -38 L66 -26 L50 -14" fill="none" stroke="${C.cream}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
     <circle cx="150" cy="-40" r="16" fill="${C.cream}"/><path d="M150 -24 V24 M150 -6 L120 14 M150 -6 L180 14 M150 24 L128 52 M150 24 L172 52" stroke="${C.cream}" stroke-width="7" stroke-linecap="round"/>`;
  const lottieArt = `<text x="-200" y="-28" font-family="${MONO}" font-size="22" fill="#e8e6ff" xml:space="preserve">{ "v": "5.7", "fr": 30,</text><text x="-200" y="4" font-family="${MONO}" font-size="22" fill="#e8e6ff" xml:space="preserve">  "layers": [ … ] }</text>`;
  const sheetArt = `${[0, 1, 2, 3].map((k) => `<rect x="-240" y="${-70 + k * 34}" width="480" height="28" rx="5" fill="#25234a"/>
     <rect x="${-200 + ((k * 97) % 160)}" y="${-68 + k * 34}" width="${110 + ((k * 53) % 120)}" height="24" rx="5" fill="${[C.coral, C.teal, C.sun, "#9b6fc4"][k]}"/>`).join("")}
     <path d="M30 -78 V66" stroke="${C.cream}" stroke-width="3"/>`;
  const curveArt = `<rect x="-240" y="-74" width="480" height="150" rx="8" fill="#25234a"/><path d="M-220 60 C-120 60 -90 -60 0 -60 S120 30 220 -50" fill="none" stroke="${C.sun}" stroke-width="6"/>
     <path d="M-90 -60 H90" stroke="#b9b4e8" stroke-width="2"/><circle cx="-90" cy="-60" r="8" fill="#b9b4e8"/><circle cx="90" cy="-60" r="8" fill="#b9b4e8"/><circle cx="0" cy="-60" r="11" fill="${C.coral}"/>`;
  const fig = (x: number, a: number, b: number) => `<g transform="translate(${x} 0)" stroke="${C.cream}" stroke-width="6" stroke-linecap="round" fill="none"><circle cx="0" cy="-52" r="13" fill="${C.cream}"/><path d="M0 -38 V10 M0 -24 L${-26 * Math.cos(a)} ${-24 - 26 * Math.sin(a)} M0 -24 L${26 * Math.cos(b)} ${-24 - 26 * Math.sin(b)} M0 10 L-16 56 M0 10 L16 56"/></g>`;
  const poseArt = [-180, -60, 60, 180].map((x, k) => `<rect x="${x - 52}" y="-78" width="104" height="150" rx="10" fill="#25234a"/>${fig(x, [0.4, 1.2, -0.5, 1.4][k], [0.4, -0.3, 1.2, 1.4][k])}`).join("");
  const cards: [string, string, string][] = [
    ["PSD / Krita import", "@anime-studio/import-psd", `<g transform="translate(0 -20)">${layersArt}</g>${term("$ toon import hero.psd")}`],
    ["Lottie export", "@anime-studio/lottie", `${lottieArt}${term("$ toon lottie scene.json -o out.json")}`],
    ["Format migrations", "migrateDocument", `<text x="-200" y="-10" font-family="${FONT}" font-size="26" font-weight="700" fill="#7ee08a">✓ older files keep working</text>${term("$ toon migrate *.scene.json")}`],
    ["Editor: dopesheet", "play a scene · drag to retime", sheetArt],
    ["Editor: curve editor", "every ease · bezier handles", curveArt],
    ["Editor: pose library", "save · apply · copy / paste", poseArt],
  ];
  const pos = cards.map((_, k) => [W / 2 + ((k % 3) - 1) * 590, 420 + Math.floor(k / 3) * 370]);
  return scene(6, set(stage()), {
    props: [
      c.prop,
      ...cards.map(([t, s, b], k) => ({ id: `c${k}`, art: box(t, s, b), x: pos[k][0], y: pos[k][1], z: 40, parallax: 0, scale: 0 })),
    ],
    tracks: { ...c.tracks, ...Object.fromEntries(cards.map((_, k) => [`props.c${k}.scale`, pop(0.45 + k * 0.32)])) },
    script: cards.map((_, k) => sfx(0.45 + k * 0.32, "pop", 0.3)),
  });
}

// --- 7. End card -----------------------------------------------------------------------------------------
function end(): SceneDoc {
  const L = LEN[7];
  const line = [
    { id: "taro", x: 300, scale: 0.62, y: GROUND + 20 },
    { id: "yuki", x: 500, scale: 0.62, y: GROUND + 20 },
    { id: "dog", x: 700, scale: 0.9, y: GROUND + 20 },
    { id: "pom", x: 965, scale: 0.75, y: GROUND + 20 },
    { id: "blob", x: 1180, scale: 0.85, y: GROUND + 20 },
    { id: "teapot", x: 1390, scale: 0.9, y: GROUND + 20 },
    { id: "kai", x: 1600, scale: 0.6, y: GROUND + 20 },
  ];
  const pills = [VERSION, "MIT", "anime · particles · deformers"];
  const pillXs = [600, 790, 1170];
  return scene(7, set(stage()), {
    actors: line.map((a) => ({ id: a.id, character: a.id, x: a.x, y: a.y, scale: a.scale, z: 1 })),
    props: [
      { id: "logo", art: wordmark(180), x: W / 2, y: 200, z: 50, parallax: 0, scale: 0 },
      { id: "fn", art: `<text x="0" y="0" text-anchor="middle" font-family="${MONO}" font-size="44" fill="${C.cream}"><tspan fill="${C.sun}">npm i</tspan> @anime-studio/kit</text>`, x: W / 2, y: 330, z: 50, parallax: 0, opacity: 0 },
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
      ...idle("taro", "yuki", "dog", "blob", "teapot", "kai"),
      play(0, "pom", "wag", { loop: true, layer: 1, blend: "additive" }),
      ...["taro", "yuki", "kai"].map((id) => view(0, id, "front")),
      ...["taro", "yuki", "dog", "blob", "teapot", "kai"].map((id) => emo(0, id, "happy", 0)),
      play(1.3, "taro", "cheer", { duration: 1.7 }), play(1.4, "yuki", "wave", { duration: 1.7 }),
      play(1.5, "dog", "wag", { duration: 1.8 }), play(1.6, "pom", "hop", { duration: 1.2, loop: true, fadeIn: 0, fadeOut: 0 }),
      play(1.7, "blob", "bounce", { duration: 1.6 }), play(1.8, "teapot", "cheer", { duration: 1.6 }), play(1.9, "kai", "wave", { duration: 1.6 }),
      fx(0.3, "sparkle", { x: 560, y: 160 }), fx(0.4, "sparkle", { x: 1380, y: 260 }),
      sfx(0.2, "sting", 0.55),
      act({ at: L - 0.5, action: "transition", type: "fade", mode: "out", duration: 0.5, color: C.indigo }),
    ],
  }, { fadeOut: 1.2 });
}

// --- Build ---------------------------------------------------------------------------------------------
mkdirSync(join(out, "chars"), { recursive: true });
for (const [id, doc] of Object.entries(characters)) writeFileSync(join(out, "chars", `${id}.toon.json`), JSON.stringify(doc));
copyFileSync(POM, join(out, "chars", "pom.toon.json"));
const shots = [title(), anime(), effects(), creatures(), deformers(), compositing(), tooling(), end()];
const ids = ["title", "anime", "effects", "creatures", "deformers", "compositing", "tooling", "end"];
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
  console.log(join(out, "preview.png"), `(${TOTAL.toFixed(1)} s; shots start at ${START.map((s) => s.toFixed(1)).join(", ")})`);
} else if (mode === "poster") {
  const t = arg ? Number(arg) : START[1] + POSTER_T - 0.25;
  const ev = await loadEvaluable(seqFile);
  const png = join(out, "poster.png");
  writeFileSync(png, new Rasterizer({ width: W, height: H }).png(frameSvg(ev.frameAtTime(t))));
  execFileSync("magick", [png, "-quality", "88", join(dir, "poster.jpg")]);
  console.log(join(dir, "poster.jpg"), `(t = ${t})`);
} else {
  const target = join(dir, "whats-new.mp4");
  const r = await renderVideo(seqFile, { out: target, crf: 20, onProgress: (d, n) => process.stdout.write(`\r${d}/${n}`) });
  console.log(`\n${r.frames} frames (${r.duration.toFixed(2)} s) in ${r.elapsed.toFixed(1)} s → ${target}`);
}
