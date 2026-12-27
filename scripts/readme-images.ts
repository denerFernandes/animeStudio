/**
 * The pictures of the README, drawn by the engine as it is now: run it before a release that changes
 * how characters look.
 * Usage: tsx scripts/readme-images.ts [hero styles hair acting creatures]   → docs/images/<name>.jpg (needs ffmpeg)
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type SceneDoc, type ToonDoc, compileScene, evaluateScene, frameToSVG } from "@anime-studio/core";
import { type AnimalSpecies, type CartoonLook, animalCharacter, type CartoonOptions, birdCharacter, blobCharacter, cartoonCharacter, livingPropCharacter } from "@anime-studio/kit";
import { Rasterizer } from "../packages/cli/src/index";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "docs", "images");
mkdirSync(out, { recursive: true });

const INK = "#2b2140", FONT = "font-family='Avenir Next, Nunito, Arial Rounded MT Bold, Arial, sans-serif' font-weight='700'";
const PAPER = ["#ffe3c7", "#d9ecff", "#e2f5d8", "#fbdde6", "#e9e1fb", "#fff1b8"];

type Action = Record<string, unknown> & { at: number; action: string };
interface Shot { doc: ToonDoc; clip?: string; at?: number; view?: string; emotion?: string; /** How much of the cell the drawing fills (default 0.86); or `head`: only the head, this much of it. */ fill?: number; head?: number }

/** One frame of a scene as a PNG. */
function png(scene: SceneDoc, characters: Record<string, ToonDoc>, t: number, width: number): Buffer {
  const r = new Rasterizer({ width, height: Math.round((width * scene.height) / scene.width) });
  return r.png(frameToSVG(evaluateScene(compileScene(scene, { characters }), t)));
}

const acts = (s: Shot): Action[] => [
  { at: 0, actor: "a", action: "play", clip: "idle", loop: true },
  ...(s.view ? [{ at: 0, actor: "a", action: "pose", control: "view", value: s.view, duration: 0 }] : []),
  ...(s.emotion ? [{ at: 0, actor: "a", action: "pose", control: "emotion", value: s.emotion, duration: 0 }] : []),
  ...(s.clip ? [{ at: 0, actor: "a", action: "play", clip: s.clip, loop: true, fadeIn: 0 }] : []),
];
const alone = (s: Shot, w: number, h: number, at: { x: number; y: number; scale: number }, more: object = {}) =>
  ({ format: "toon-scene", version: 1, width: w, height: h, fps: 30, duration: (s.at ?? 1) + 1, characters: { a: "a" }, actors: [{ id: "a", character: "a", ...at }], script: acts(s), ...more }) as unknown as SceneDoc;

/** What a shot covers as it is posed, from the actor's feet (its own px): the drawing, without its see-through shadow; for a head, down to the neck. */
function covers(s: Shot): [number, number, number, number] {
  const N = 640, k = 0.5, x = N / 2, y = N - 40, from = s.doc.skeleton.find((b) => b.id === "head")?.from?.[1];
  const scene = compileScene(alone(s, N, N, { x, y, scale: k }), { characters: { a: s.doc } });
  const px = new Rasterizer({ width: N, height: N }).rgba(frameToSVG(evaluateScene(scene, s.at ?? 1)));
  const last = s.head && from !== undefined ? Math.round(y + (from + 12) * k) : N;
  let [l, t, r, b] = [N, N, 0, 0];
  for (let j = 0; j < last; j++) for (let i = 0; i < N; i++) if (px[(j * N + i) * 4 + 3] > 200) [l, t, r, b] = [Math.min(l, i), Math.min(t, j), Math.max(r, i), Math.max(b, j)];
  return [(l - x) / k, (t - y) / k, (r - x) / k, (b - y) / k];
}

/** Somebody in a cell of their own (cell px), as large as it fits: standing on its floor, or the head in the middle of it. */
function cell(w: number, h: number, bg: string, s: Shot, floor = true): string {
  const [l, t, r, b] = covers(s), fill = s.head ?? s.fill ?? 0.86, room = h - (s.head ? 0 : 20);
  const scale = Math.min((w * Math.min(0.94, fill * 1.1)) / (r - l), (room * fill) / (s.head ? b - t : -t));
  const x = w / 2 - (scale * (l + r)) / 2, y = s.head ? h / 2 - (scale * (t + b)) / 2 : room;
  const layers = floor ? [{ id: "floor", z: -5, art: `<rect y="${y - 14}" width="${w}" height="${h}" fill="#000" opacity="0.05"/>` }] : [];
  return png(alone(s, w, h, { x, y, scale }, { background: bg, layers }), { a: s.doc }, s.at ?? 1, w * 2).toString("base64");
}

interface Placed { x: number; y: number; w: number; h: number; image: string; label?: string }

/** Cells laid out on a sheet, rounded, with their labels under them; saved as a JPEG twice as sharp. */
function sheet(name: string, w: number, h: number, cells: Placed[], extra = "") {
  const art = cells.map((c, i) => `<clipPath id="c${i}"><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="16"/></clipPath><image clip-path="url(#c${i})" x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" href="data:image/png;base64,${c.image}"/>${c.label ? `<text x="${c.x + c.w / 2}" y="${c.y + c.h + 25}" text-anchor="middle" font-size="17" fill="${INK}" ${FONT}>${c.label}</text>` : ""}`).join("");
  save(name, new Rasterizer({ width: w * 2, height: h * 2 }).png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fffdf8"/>${art}${extra}</svg>`), 1640);
}

function save(name: string, image: Buffer, width: number) {
  const file = join(out, `${name}.jpg`);
  execFileSync("ffmpeg", ["-v", "error", "-f", "png_pipe", "-i", "-", "-vf", `scale=${width}:-2:flags=lanczos`, "-pix_fmt", "yuvj444p", "-q:v", "4", "-y", file], { input: image });
  console.log(file);
}

// ---------------------------------------------------------------- the cast

const LOOKS: Record<string, CartoonLook> = {
  maya: { name: "Maya", build: "woman", female: true, skin: "#a8704f", hair: "puffs", hairColor: "#2a1b14", top: "jacket", topColor: "#ff6b5b", bottom: "pants", bottomColor: "#2f3a5c", shoes: "sneakers", shoeColor: "#f4f1ea" },
  leo: { name: "Leo", build: "man", skin: "#f0c39c", hair: "sidePart", hairColor: "#6b3f22", top: "shirt", topColor: "#3f9ad6", bottom: "pants", bottomColor: "#4a4038", shoes: "canvas", shoeColor: "#e8503a" },
  nina: { name: "Nina", build: "kid", female: true, skin: "#f7d3b5", hair: "ponytail", hairColor: "#d9822b", top: "stripes", topColor: "#2fae8f", bottom: "shorts", bottomColor: "#34406b", shoes: "sneakers", shoeColor: "#ffffff" },
  theo: { name: "Theo", build: "kid", skin: "#8a5a3c", hair: "afro", hairColor: "#1f1613", top: "tee", topColor: "#ffc93c", bottom: "shorts", bottomColor: "#3b6fb6", shoes: "sneakers", shoeColor: "#e8503a" },
  olga: { name: "Olga", build: "elder", female: true, skin: "#f3cfb3", hair: "bun", hairColor: "#d8d6dd", top: "cardigan", topColor: "#9a6fc0", bottom: "longSkirt", bottomColor: "#4d4a78", shoes: "dress", shoeColor: "#5b3a2a" },
  kai: { name: "Kai", build: "teen", skin: "#e9b98f", hair: "spiky", hairColor: "#23283d", top: "jersey", topColor: "#e8503a", bottom: "bermuda", bottomColor: "#3a3f55", shoes: "sneakers", shoeColor: "#f4f1ea" },
};
const toon = (id: string, more: Partial<CartoonLook> = {}, style?: CartoonOptions["style"]) => cartoonCharacter({ ...LOOKS[id], ...more }, style ? { style } : {}) as ToonDoc;

const make: Record<string, () => void> = {
  hero() {
    const set = JSON.parse(readFileSync(join(root, "examples/desktop-demo/project/sets/avenue.set.json"), "utf8")) as { layers: { id: string }[]; background: string };
    const characters = {
      maya: toon("maya"), leo: toon("leo"), nina: toon("nina"), theo: toon("theo"), olga: toon("olga"),
      dog: animalCharacter({ name: "Biscuit", species: "dog", color: "#c98a4a", collar: "#e8503a" }) as ToonDoc,
      mug: livingPropCharacter({ name: "Mug", kind: "mug", color: "#ffc93c", steam: true }) as ToonDoc,
    };
    const go = (actor: string, clip: string, at = 0): Action => ({ at, actor, action: "play", clip, loop: true, fadeIn: 0 });
    const pose = (actor: string, control: string, value: string): Action => ({ at: 0, actor, action: "pose", control, value, duration: 0 });
    const scene = {
      format: "toon-scene", version: 1, width: 1920, height: 860, fps: 30, duration: 4, background: set.background,
      characters: Object.fromEntries(Object.keys(characters).map((k) => [k, k])),
      camera: { x: 960, y: 610 },
      layers: set.layers.filter((l) => l.id !== "foreground" && l.id !== "furniture"),
      actors: [
        { id: "olga", character: "olga", x: 210, y: 935, scale: 1.18 }, { id: "leo", character: "leo", x: 560, y: 950, scale: 1.2 },
        { id: "maya", character: "maya", x: 930, y: 960, scale: 1.25 }, { id: "nina", character: "nina", x: 1240, y: 965, scale: 1.25 },
        { id: "dog", character: "dog", x: 1465, y: 990, scale: 1.05 }, { id: "theo", character: "theo", x: 1775, y: 955, scale: 1.25, flip: true },
        { id: "mug", character: "mug", x: 730, y: 985, scale: 0.8 },
      ],
      script: [
        ...Object.keys(characters).map((a) => go(a, "idle")),
        pose("olga", "view", "q24"), pose("olga", "emotion", "happy"), go("olga", "wave"),
        pose("leo", "view", "q50"), pose("leo", "emotion", "joy"), go("leo", "walk"),
        pose("maya", "view", "q24"), pose("maya", "emotion", "excited"), go("maya", "cheer"),
        pose("nina", "view", "q64"), pose("nina", "emotion", "happy"), go("nina", "run"),
        go("dog", "walk"), pose("theo", "view", "q24"), pose("theo", "emotion", "joy"), go("theo", "jump"),
        go("mug", "wave"),
        { at: 0.6, actor: "maya", action: "fx", type: "sparkle", duration: 2 },
      ].filter((a) => a.action !== "play" || (characters[a.actor as keyof typeof characters] as ToonDoc).clips?.[a.clip as string]),
    } as unknown as SceneDoc;
    save("hero", png(scene, characters, 1.42, 1920), 1640);
  },

  styles() {
    const styles = ["cartoon", "modern", "anime", "chibi"] as const, W = 122, H = 330;
    sheet("styles", 1060, 390, styles.flatMap((style, i) => (["maya", "kai"] as const).map((id, k): Placed => (
      { x: 12 + i * 262 + k * (W + 6), y: 14, w: W, h: H, image: cell(W, H, PAPER[i], { doc: toon(id, {}, style), view: "q24", emotion: "happy", fill: style === "chibi" ? 0.8 : 0.96 }) }
    ))), styles.map((style, i) => `<text x="${12 + i * 262 + 125}" y="372" text-anchor="middle" font-size="19" fill="${INK}" ${FONT}>${style}</text>`).join(""));
  },

  hair() {
    const cuts: [string, Partial<CartoonLook>, CartoonOptions["style"]?][] = [
      ["maya", { hair: "puffs" }], ["leo", { hair: "sidePart" }], ["nina", { hair: "ponytail" }], ["theo", { hair: "afro" }], ["nina", { hair: "long", hairColor: "#7a4a2a" }], ["kai", { hair: "spiky" }], ["maya", { hair: "braids" }], ["leo", { hair: "mullet", hairColor: "#b5793a" }],
      ["nina", { hair: "bob", hairColor: "#3a2a4a" }, "anime"], ["kai", { hair: "animeSpiky", hairColor: "#e8a33a" }, "anime"], ["nina", { hair: "animeTwintails", hairColor: "#e06a8c" }, "anime"], ["leo", { hair: "curtains", hairColor: "#2c3350" }, "anime"], ["maya", { hair: "animeLong", hairColor: "#5a3a8a" }, "anime"], ["kai", { hair: "animeShort", hairColor: "#7a8aa8" }, "anime"], ["nina", { hair: "animePonytail", hairColor: "#a83a3a" }, "anime"], ["leo", { hair: "sidePart", hairColor: "#1f1a22" }, "anime"],
    ];
    const S = 122, views = ["front", "q24", "q50", "side", "q24", "q50", "q158", "q24"];
    sheet("hair", 1084, 278, cuts.map(([id, more, style], i) => (
      { x: 8 + (i % 8) * (S + 12.5), y: 10 + Math.floor(i / 8) * (S + 14), w: S, h: S, image: cell(S, S, PAPER[(i + Math.floor(i / 8)) % PAPER.length], { doc: toon(id, { ...more, build: "teen" }, style), view: views[(i + Math.floor(i / 8) * 3) % 8], head: 0.9, emotion: "happy" }, false) }
    )));
  },

  acting() {
    const W = 150, H = 236;
    const poses: [Shot, string][] = [
      [{ doc: toon("maya"), clip: "walk", at: 0.35, view: "q50", emotion: "happy" }, "walk"],
      [{ doc: toon("theo"), clip: "run", at: 0.3, view: "q64", emotion: "excited" }, "run"],
      [{ doc: toon("kai"), clip: "sneak", at: 0.55, view: "q50", emotion: "smug" }, "sneak"],
      [{ doc: toon("leo"), clip: "phone", at: 1.2, view: "q24", emotion: "surprised" }, "phone"],
      [{ doc: toon("nina"), clip: "dance", at: 0.6, view: "q24", emotion: "joy" }, "dance"],
      [{ doc: toon("olga"), clip: "think", at: 1, view: "q24", emotion: "calm" }, "think"],
      [{ doc: toon("theo"), clip: "scaredRun", at: 0.3, view: "q50", emotion: "scared" }, "scared run"],
    ];
    const faces = ["happy", "surprised", "angry", "crying", "smug", "scared", "sad", "joy", "gape"], F = 106;
    const row = poses.map(([s, label], i): Placed => ({ x: 10 + i * (W + 11), y: 12, w: W, h: H, label, image: cell(W, H, PAPER[i % PAPER.length], { fill: 0.94, ...s }) }));
    sheet("acting", 1137, 440, [...row, ...faces.map((emotion, i): Placed => {
      const doc = toon(["maya", "leo", "nina", "theo", "kai"][i % 5]);
      return { x: 10 + i * (F + 20.4), y: 292, w: F, h: F, label: emotion, image: cell(F, F, PAPER[(i + 3) % PAPER.length], { doc, view: "q24", emotion, head: 0.92 }, false) };
    })]);
  },

  creatures() {
    const pets: [AnimalSpecies, string][] = [["dog", "#c98a4a"], ["cat", "#8b8fa3"], ["fox", "#e8772e"], ["horse", "#8a5a3c"], ["rabbit", "#d9c4a8"], ["bear", "#7a5236"], ["sheep", "#f4f0e6"], ["dragon", "#3fa66a"]];
    const W = 128, H = 132;
    const row = (shots: [string, Shot][], y: number, w: number, gap: number): Placed[] => shots.map(([label, s], i) => ({ x: 10 + i * (w + gap), y, w, h: H, label, image: cell(w, H, PAPER[(i + (y > 50 ? 2 : 0)) % PAPER.length], { fill: 0.9, ...s }) }));
    sheet("creatures", 1116, 352, [
      ...row(pets.map(([species, color]) => [species, { doc: animalCharacter({ name: species, species, color }) as ToonDoc, clip: "walk", at: 0.4 }]), 10, W, 9.7),
      ...row([
        ["songbird", { doc: birdCharacter({ name: "Pip", color: "#4f9ee0", crest: true }) as ToonDoc }],
        ["robot chicken", { doc: birdCharacter({ name: "Tin", kind: "chicken", color: "#e0873e", robot: true }) as ToonDoc }],
        ["blob", { doc: blobCharacter({ name: "Goo", color: "#8e6fd8", spots: "#b79bf0", horns: "#ffe08a" }) as ToonDoc }],
        ["cyclops", { doc: blobCharacter({ name: "Uno", color: "#5cc48d", cyclops: true, antennae: true }) as ToonDoc }],
        ["teapot", { doc: livingPropCharacter({ name: "Tea", kind: "teapot", color: "#e8503a", steam: true }) as ToonDoc, clip: "walk", at: 0.3 }],
        ["mug", { doc: livingPropCharacter({ name: "Mug", kind: "mug", color: "#ffc93c" }) as ToonDoc, clip: "wave", at: 0.6 }],
        ["lamp", { doc: livingPropCharacter({ name: "Lux", kind: "lamp", color: "#3f9ad6" }) as ToonDoc }],
        ["box", { doc: livingPropCharacter({ name: "Box", kind: "box", color: "#d9a066" }) as ToonDoc, clip: "walk", at: 0.3 }],
      ].map(([l, s]) => [l, s] as [string, Shot]), 184, W, 9.7),
    ]);
  },
};

const want = process.argv.slice(2);
for (const name of want.length ? want : Object.keys(make)) {
  if (!make[name]) throw new Error(`unknown picture "${name}" (${Object.keys(make).join(", ")})`);
  make[name]();
}
