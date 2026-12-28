/**
 * "Your first cartoon" — the getting-started tutorial (16:9, English, about 2:40): from an empty folder
 * to a cartoon with voices, asking Claude Code for it. Maya presents it next to a window; everything in
 * the window is timed on the word she says (`word`), from the voice's own character timings.
 *
 * The bus stop cartoon in it is the real one: `cartoon/make.mjs`, rendered with the published packages in
 * its three versions (first ask, sunset and bus, voices). The terminal and the Claude window are drawings
 * of the steps, shortened.
 *
 *   npx tsx examples/getting-started/build.ts cartoon            (the three versions → out/cartoon)
 *   npx tsx examples/getting-started/build.ts preview 1.5,20,60  (global times → contact sheet)
 *   npx tsx examples/getting-started/build.ts frames 10,20 name  (the same from the last build, without building it again)
 *   npx tsx examples/getting-started/build.ts thumbnail          (→ thumbnail.jpg, 1280 × 720, and poster-play.jpg for the README)
 *   npx tsx examples/getting-started/build.ts video              (→ getting-started.mp4 and .srt)
 */
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type ActionDef, type CharacterAlignment, type SceneDoc, type SequenceDoc, type ToonDoc, cuesFromAlignment, frameToSVG } from "@anime-studio/core";
import { animalCharacter, cartoonCharacter } from "@anime-studio/kit";
import { Rasterizer, loadEvaluable, renderVideo } from "../../packages/cli/src/index";
import { C, FONT, GROUND, H, MONO, W, rect, signature, stage, studio } from "../promo/look";

const dir = import.meta.dirname;
const root = join(dir, "..", "..");
const out = join(dir, "out");
const cartoon = join(out, "cartoon");
const FPS = 30;
const REPO = "github.com/denerFernandes/animeStudio";
type Track = NonNullable<SceneDoc["tracks"]>[string];
type Prop = Record<string, unknown> & { id: string; art: string };

// --- The cartoon of the lesson ----------------------------------------------------------------------
const run = (cmd: string, args: string[], cwd = root) =>
  new Promise<void>((ok, fail) => spawn(cmd, args, { cwd, stdio: ["ignore", "ignore", "inherit"] }).on("close", (c) => (c ? fail(new Error(`${cmd} ${args.join(" ")}: exit ${c}`)) : ok())));
const TOON = ["tsx", join(root, "packages/cli/src/bin.ts")];

/** What the viewer is taught, done for real: the recordings, their lip sync, the scene, the render. */
async function buildCartoon() {
  await Promise.all([1, 2, 3].map(async (v) => {
    const d = join(cartoon, `v${v}`);
    mkdirSync(d, { recursive: true });
    copyFileSync(join(dir, "cartoon", "make.mjs"), join(d, "make.mjs"));
    if (v === 3) for (const [who, text] of [["zoe", "Leo! You're early!"], ["leo", "First time ever!"]]) {
      await run("ffmpeg", ["-y", "-v", "error", "-i", join(dir, "audio", `${who}.mp3`), "-ac", "1", "-ar", "44100", join(d, `${who}.wav`)]);
      await run("npx", [...TOON, "lipsync", join(d, `${who}.wav`), "--text", text, "--engine", "align", "-o", join(d, `${who}.cues.json`)]);
    }
    await run("npx", ["tsx", "make.mjs", String(v)], d); // the workspace packages are TypeScript sources
    await run("npx", [...TOON, "video", join(d, "bus-stop.scene.json"), "-o", join(d, "bus-stop.mp4"), "--crf", "12", "--workers", "3"]);
  }));
}

// --- Voice ------------------------------------------------------------------------------------------
interface Line { text: string; duration: number; alignment: CharacterAlignment }
const KEYS = Object.keys(JSON.parse(readFileSync(join(dir, "narration.json"), "utf8")).lines);
const LINES: Record<string, Line> = Object.fromEntries(KEYS.map((k) => [k, JSON.parse(readFileSync(join(dir, "audio", `${k}.json`), "utf8"))]));

// --- Drawing helpers ----------------------------------------------------------------------------------
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const r1 = (n: number) => Math.round(n * 100) / 100;
const act = (o: Record<string, unknown>) => o as ActionDef;
const label = (x: number, y: number, t: string, size: number, fill: string, o: { weight?: number; font?: string; anchor?: string } = {}) =>
  `<text x="${x}" y="${y}" font-family="${o.font ?? FONT}" font-weight="${o.weight ?? 700}" font-size="${size}" fill="${fill}" text-anchor="${o.anchor ?? "start"}" xml:space="preserve">${esc(t)}</text>`;
const tick = (x: number, y: number, r = 22, fill: string = C.teal) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="${fill}"/><path d="M${-r * 0.45} ${r * 0.02} l${r * 0.32} ${r * 0.36} l${r * 0.6} ${-r * 0.72}" fill="none" stroke="#fff" stroke-width="${r * 0.24}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
const picture = (file: string, x: number, y: number, w: number, h: number, top = false) =>
  `<image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidY${top ? "Min" : "Mid"} slice" href="data:image/jpeg;base64,${readFileSync(file).toString("base64")}"/>`;

/** The window: its box on the frame, and the area under its title bar (exactly 16:9). */
const WIN = { x: 640, y: 168, w: 1220, h: 740, bar: 54 };
const CX = WIN.x + WIN.w / 2, CY = WIN.y + WIN.h / 2;
const SHELL = "#16152e", PAPER = "#ffffff", DIM = "#8d89b8";
/** The film's place in the window, inside its border. */
const FILM = { x: WIN.x + 3, y: WIN.y + WIN.bar, w: WIN.w - 6, h: WIN.h - WIN.bar - 3 };
const windowPath = (r: number) => `M22 0 H${WIN.w - 22} a22 22 0 0 1 22 22 V${WIN.h - r} a${r} ${r} 0 0 1 ${-r} ${r} H${r} a${r} ${r} 0 0 1 ${-r} ${-r} V22 a22 22 0 0 1 22 -22 Z`;
/** A window drawn round its own centre, so that it pops from there. */
const windowArt = (title: string, fill: string, inside = "", foot = 22) => `<g transform="translate(${-WIN.w / 2} ${-WIN.h / 2})">
  <rect x="8" y="14" width="${WIN.w}" height="${WIN.h}" rx="22" fill="${C.ink}" opacity="0.16"/>
  <path d="${windowPath(foot)}" fill="${fill}"/>
  <path d="M0 ${WIN.bar} V22 a22 22 0 0 1 22 -22 H${WIN.w - 22} a22 22 0 0 1 22 22 V${WIN.bar} Z" fill="#2b2950"/>
  <circle cx="32" cy="27" r="9" fill="#ff5f57"/><circle cx="62" cy="27" r="9" fill="#febc2e"/><circle cx="92" cy="27" r="9" fill="#28c840"/>
  ${label(WIN.w / 2, 37, title, 27, "#d9d6f7", { anchor: "middle", weight: 600 })}${inside}
  <path d="${windowPath(foot)}" fill="none" stroke="${C.ink}" stroke-width="5"/></g>`;

/** Props and tracks collected while the scene is written. */
class Board {
  props: Prop[] = [];
  tracks: Record<string, Track> = {};
  sounds: ActionDef[] = [];
  private n = 0;
  /** Shown from `at` to `end`, popping in and out round its origin. */
  pop(art: string, x: number, y: number, at: number, end: number, o: { z?: number; sfx?: string | false; from?: number; over?: number } = {}) {
    const id = `p${this.n++}`, s = o.from ?? 0.6;
    this.props.push({ id, art, x, y, z: o.z ?? 20, parallax: 0 });
    this.tracks[`props.${id}.scale`] = [[0, s], [r1(at), s], [r1(at + 0.2), o.over ?? 1.04, "easeOut"], [r1(at + 0.34), 1, "sineInOut"], [r1(end - 0.18), 1], [r1(end), 0.94, "easeIn"]];
    this.tracks[`props.${id}.opacity`] = [[0, 0], [r1(at), 0], [r1(at + 0.12), 1], [r1(end - 0.18), 1], [r1(end), 0]];
    if (o.sfx !== false) this.sounds.push(act({ at: r1(at), action: "sound", audio: o.sfx ?? "pop", volume: 0.22 }));
    return id;
  }
  /** Shown at once from `at` to `end`, with no movement (text in a window). */
  cut(art: string, x: number, y: number, at: number, end: number, z = 30) {
    const id = `p${this.n++}`;
    this.props.push({ id, art, x, y, z, parallax: 0 });
    this.tracks[`props.${id}.opacity`] = [[0, 0, "hold"], [r1(at), 1, "hold"], [r1(end), 0, "hold"]] as Track;
    return id;
  }
  /** Types monospaced text, a character at a time; returns when it is done. */
  type(text: string, x: number, y: number, size: number, fill: string, at: number, end: number, speed = 17, lead = 0.3) {
    const adv = size * 0.602;
    let t = at;
    [...text].forEach((ch, i) => {
      if (ch !== " ") this.cut(label(0, 0, ch, size, fill, { font: MONO, weight: 400 }), r1(x + i * adv), y, t, end);
      t += (1 / speed) * (ch === " " ? 1.5 : 0.8 + ((i * 7) % 5) * 0.1);
    });
    // The caret runs with the text, then blinks where it stopped.
    const id = `p${this.n++}`;
    this.props.push({ id, art: `<rect y="${-size * 0.8}" width="${adv * 0.9}" height="${size * 1.05}" fill="${fill}" opacity="0.75"/>`, x, y, z: 30, parallax: 0 });
    this.tracks[`props.${id}.x`] = [[0, x], [r1(at), x], [r1(t), r1(x + text.length * adv), "linear"]] as Track;
    this.tracks[`props.${id}.opacity`] = [[0, 0, "hold"], [r1(at - lead), 1, "hold"], [r1(t + 0.25), 0, "hold"]] as Track;
    return t;
  }
}

// --- Shots ------------------------------------------------------------------------------------------
const maya = cartoonCharacter({
  name: "maya", build: "woman", female: true, skin: "#a8704f", hair: "puffs", hairColor: "#2a1b14", top: "jacket", topColor: "#fbf6ea", top2: "#ff6b5b",
  bottom: "pants", bottomColor: "#2f3a5c", shoes: "sneakers", shoeColor: "#f4f1ea",
}) as ToonDoc;
const characters: Record<string, ToonDoc> = {
  maya,
  aoi: cartoonCharacter({ name: "Aoi", build: "teen", female: true, skin: "#fbe2cf", hair: "animeLong", hairColor: "#3b3f8f", eyeColor: "#3f7fd0", top: "blouse", topColor: "#ffffff", bottom: "skirt", bottomColor: "#2d3e74", shoes: "dress" }, { style: "anime" }) as ToonDoc,
  dog: animalCharacter({ name: "Biscuit", species: "dog", color: "#d9a05b", collar: C.coral }) as ToonDoc,
};
const play = (at: number, actor: string, clip: string, o: Record<string, unknown> = {}) => act({ at: r1(at), actor, action: "play", clip, ...o });
const pose = (at: number, actor: string, control: string, value: unknown, duration = 0.3) => act({ at: r1(at), actor, action: "pose", control, value, duration });
const idle = (a: string) => play(0, a, "idle", { loop: true, layer: -1 });

const HOOK = 4.9;
const PROMPT = "Make a 10-second cartoon of two friends meeting at a bus stop.";

/** The hook: the finished cartoon, full screen, over the sentence it started as. */
function hook(): SceneDoc {
  const doc = JSON.parse(readFileSync(join(cartoon, "v2", "bus-stop.scene.json"), "utf8")) as SceneDoc;
  const from = 5.1; // the shot shows the scene from here on
  const w = PROMPT.length * 34 * 0.602 + 130;
  return {
    ...doc,
    duration: from + HOOK,
    characters: { zoe: "cartoon/v2/zoe.toon.json", leo: "cartoon/v2/leo.toon.json" },
    audio: audioFiles(),
    props: [...(doc.props ?? []),
      { id: "ask", art: `<g><rect x="${-w / 2}" y="-48" width="${w}" height="96" rx="24" fill="${SHELL}" stroke="${C.sun}" stroke-width="5"/>${label(-w / 2 + 36, 12, ">", 36, C.sun, { font: MONO })}${label(-w / 2 + 80, 12, PROMPT, 34, "#fff", { font: MONO, weight: 400 })}</g>`, x: W / 2, y: 1000, z: 180, parallax: 0 },
      { id: "sign", art: signature(REPO), x: 0, y: 0, z: 200, parallax: 0 }],
    tracks: { ...doc.tracks, "props.ask.scale": [[0, 0.7], [from + 0.9, 0.7], [from + 1.1, 1.04, "easeOut"], [from + 1.25, 1]], "props.ask.opacity": [[0, 0], [from + 0.9, 0], [from + 1.02, 1]] },
    script: [...(doc.script ?? []), act({ at: from + 0.35, action: "sound", audio: "hook" }), act({ at: from + 0.9, action: "sound", audio: "pop", volume: 0.3 }),
      act({ at: from, action: "sound", audio: "music", volume: 0.12, loop: true, fadeIn: 0.3 })],
  } as SceneDoc;
}
const audioFiles = () => ({
  ...Object.fromEntries(KEYS.map((k) => [k, `../audio/${k}.mp3`])),
  ...Object.fromEntries(["music", "pop", "whoosh", "sparkle", "sting"].map((k) => [k, `../../promo/audio/${k}.mp3`])),
});

/** Where the cartoon plays in the window: which version, from when in it, at which time of the studio shot. */
interface Clip { v: number; from: number; at: number; length: number }
const clips: Clip[] = [];
/** The narration's lines with their times in the studio shot (for the subtitles). */
const said: { key: string; at: number }[] = [];
let STUDIO = 0;

function lesson(): SceneDoc {
  const b = new Board();
  const script: ActionDef[] = [idle("maya"), pose(0, "maya", "view", "q24", 0), pose(0, "maya", "emotion", "happy", 0)];
  let t = 0;
  /** Maya says a line `gap` seconds after the last thing ended. */
  const say = (key: string, gap = 0.45) => {
    const at = r1(t + gap);
    said.push({ key, at });
    script.push(act({ at, actor: "maya", action: "say", audio: key, lipsync: key }));
    t = at + LINES[key].duration;
    return at;
  };
  /** When a word of a line is said. */
  const word = (key: string, w: string) => {
    const l = LINES[key], i = l.alignment.characters.join("").indexOf(w);
    if (i < 0) throw new Error(`"${w}" is not in "${key}"`);
    return said.find((s) => s.key === key)!.at + l.alignment.character_start_times_seconds[i];
  };
  const feel = (at: number, value: string) => script.push(pose(at, "maya", "emotion", value, 0.25));
  const turn = (at: number, view: string) => script.push(pose(at, "maya", "view", view, 0.35));
  const look = (at: number, target: [number, number] | null) => script.push(act({ at: r1(at), actor: "maya", action: "lookAt", target }));
  const move = (at: number, clip: string, duration: number) => script.push(play(at, "maya", clip, { duration: r1(duration), fadeIn: 0.25, fadeOut: 0.3 }));
  /** Turns to the window, points at it, then back to the viewer. */
  const show = (at: number, duration: number) => {
    turn(at, "profile"); look(at, [CX, CY]); move(at + 0.1, "point", Math.min(1.7, duration - 0.2));
    turn(at + duration, "q24"); look(at + duration, null);
  };

  // Hello -------------------------------------------------------------------------------------------
  const hello = say("hello", 0.6);
  move(hello + 0.05, "wave", 1.7);
  const logo = readFileSync(join(root, "docs/images/logo.svg"), "utf8").replace(/<\?xml[^>]*>/, "").replace(/<svg /, `<svg x="-520" y="-75" `).replace(/width="1646" height="238"/, `width="1040" height="150"`);
  const what = t + 0.45;
  b.pop(logo, CX, 400, hello + 0.2, what, { sfx: "sparkle" });
  b.pop(`<g>${label(0, 0, "Your first cartoon", 88, C.ink, { anchor: "middle", weight: 800 })}${label(0, 70, "with Claude, step by step", 44, C.violet, { anchor: "middle" })}</g>`, CX, 600, word("hello", "how to make"), what);
  move(word("hello", "how to make"), "talk", 2.6);

  // What it is ----------------------------------------------------------------------------------------
  say("what");
  const need = t + 0.45;
  const box = (title: string, sub: string, fill: string, icon: string) => `<g><rect x="-184" y="-190" width="368" height="380" rx="34" fill="${fill}" stroke="${C.ink}" stroke-width="6"/><g transform="translate(0 -70)">${icon}</g>${label(0, 80, title, 44, C.ink, { anchor: "middle", weight: 800 })}${label(0, 132, sub, 28, C.ink, { anchor: "middle", weight: 600 })}</g>`;
  const ink = `stroke="${C.ink}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"`;
  const bubble = `<path d="M-74 -56 h148 q20 0 20 20 v62 q0 20 -20 20 h-88 l-38 36 v-36 h-22 q-20 0 -20 -20 v-62 q0 -20 20 -20 Z" fill="#fff" ${ink}/><path d="M-52 -18 h104 M-52 14 h64" fill="none" ${ink}/>`;
  const page = `<path d="M-58 -72 h84 l32 32 v112 h-116 Z" fill="#fff" ${ink}/><path d="M-32 -22 h62 M-32 8 h62 M-32 38 h36" fill="none" ${ink}/>`;
  const film = `<rect x="-90" y="-62" width="180" height="124" rx="16" fill="${C.ink}"/><path d="M-26 -34 L36 0 L-26 34 Z" fill="${C.sun}" stroke="${C.sun}" stroke-width="8" stroke-linejoin="round"/>`;
  const arrow = `<path d="M-20 0 h36 M4 -14 l16 14 l-16 14" fill="none" stroke="${C.ink}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`;
  const roles = word("what", "Claude");
  const photo = (file: string, w: number, h: number) => `<g><rect x="${-w / 2 - 12}" y="${-h / 2 - 12}" width="${w + 24}" height="${h + 24}" rx="26" fill="#fff" stroke="${C.ink}" stroke-width="5"/>${picture(join(root, "docs/images", file), -w / 2, -h / 2, w, h, true)}</g>`;
  b.pop(label(0, 0, "Free and open source", 60, C.ink, { anchor: "middle", weight: 800 }), CX, 132, word("what", "a free"), roles);
  b.pop(photo("styles.jpg", 1130, 416), CX, 396, word("what", "It builds"), roles);
  b.pop(photo("acting.jpg", 1130, 280), CX, 780, word("what", "makes them"), roles);
  b.pop(`<g><rect x="-190" y="-42" width="380" height="84" rx="42" fill="${C.sun}" stroke="${C.ink}" stroke-width="5"/><path d="M-138 -20 l34 20 l-34 20 Z" fill="${C.ink}" stroke="${C.ink}" stroke-width="6" stroke-linejoin="round"/>${label(24, 14, "MP4 video", 42, C.ink, { anchor: "middle", weight: 800 })}</g>`, CX, 990, word("what", "renders"), roles);
  b.pop(box("animeStudio", "draws the video", C.sun, film), CX + 412, CY, roles + 0.25, need);
  b.pop(box("Claude", "writes the scene", "#ffd2c4", page), CX, CY, word("what", "Claude"), need);
  b.pop(box("You", "direct", "#bfeee8", bubble), CX - 412, CY, word("what", "You're"), need);
  b.pop(arrow, CX - 206, CY, word("what", "director"), need, { sfx: false });
  b.pop(arrow, CX + 206, CY, word("what", "director") + 0.12, need, { sfx: false });
  move(word("what", "It builds"), "talk", 3.4);
  show(word("what", "Claude"), 1.7);
  script.push(play(word("what", "You're"), "maya", "point", { duration: 1.2 }));
  feel(word("what", "You're"), "excited"); feel(need, "happy");

  // What you need --------------------------------------------------------------------------------------
  say("need");
  const folder = t + 0.5;
  const row = (title: string, sub: string, cmd: string) => `<g><rect x="-600" y="-96" width="1200" height="192" rx="30" fill="${PAPER}" stroke="${C.ink}" stroke-width="5"/>${tick(-528, 0, 36)}${label(-460, -8, title, 52, C.ink, { weight: 800 })}${label(-460, 48, sub, 32, C.violet, { weight: 600 })}
    <rect x="150" y="-42" width="410" height="84" rx="18" fill="${SHELL}"/>${label(355, 11, cmd, 31, "#9be89b", { font: MONO, weight: 400, anchor: "middle" })}</g>`;
  b.pop(label(0, 0, "What you need", 60, C.ink, { anchor: "middle", weight: 800 }), CX, 196, word("need", "You need") + 0.2, folder);
  b.pop(row("Node.js 22+", "nodejs.org", "node --version"), CX, 340, word("need", "Node"), folder);
  b.pop(row("FFmpeg", "ffmpeg.org", "ffmpeg -version"), CX, 560, word("need", "FFmpeg"), folder);
  b.pop(row("Claude Code", "code.claude.com · paid plan or Console", "claude --version"), CX, 780, word("need", "Claude Code"), folder);
  b.pop(label(0, 0, "Type these in a terminal to check that you have them", 32, C.violet, { anchor: "middle", weight: 600 }), CX, 930, word("need", "which needs"), folder, { sfx: false });
  move(word("need", "three"), "pointUp", 1.2);
  show(word("need", "Node") + 0.2, 4.6);
  move(word("need", "which needs"), "talk", 2.6);

  // The steps: a title over the window, and where we are under it ---------------------------------------
  const STEPS = ["Make a folder", "Install the skills", "Ask for a cartoon", "Direct it", "Give them a voice"];
  const stepAt: number[] = [];
  const PAD = WIN.x + 44, TOP = WIN.y + WIN.bar;
  const shell = (s: string, y: number, at: number, end: number, fill = "#e8e6ff", size = 32) => b.cut(label(0, 0, s, size, fill, { font: MONO, weight: 400 }), PAD, y, at, end);
  /** A typed command, with its prompt. */
  const command = (s: string, y: number, at: number, end: number, from: number) => { shell("$", y, from, end, C.sun, 36); return b.type(s, PAD + 44, y, 36, "#9be89b", at, end); };

  // 1. Folder
  stepAt.push(say("folder", 0.55));
  const skills = t + 1.1;
  b.pop(windowArt("Terminal", SHELL), CX, CY, stepAt[0], word("folder", "go into") + 30, { sfx: "whoosh" });
  const shellWindow = b.props[b.props.length - 1].id;
  const y1 = TOP + 76;
  const afterFolder: ((end: number) => void)[] = [];
  afterFolder.push((end) => {
    const done = command("mkdir my-cartoon", y1, word("folder", "make a folder") - 0.2, end, stepAt[0] + 0.35);
    command("cd my-cartoon", y1 + 64, Math.max(done + 0.35, word("folder", "go into") - 0.1), end, done + 0.2);
  });
  show(word("folder", "make a folder"), 2.8);

  // 2. Skills
  t = skills - 0.45;
  stepAt.push(say("skills"));
  const ask = t + 0.6;
  afterFolder.forEach((f) => f(ask));
  const ran = command("npx @anime-studio/cli skills install", y1 + 128, stepAt[1] + 0.9, ask, stepAt[1] + 0.2);
  ["animestudio", "animestudio-animation", "animestudio-characters", "animestudio-script", "animestudio-sets"].forEach((s, i) =>
    shell(`installed ~/.claude/skills/${s}`, y1 + 186 + i * 46, ran + 0.45 + i * 0.09, ask, DIM, 29));
  const chip = (s: string, fill: string) => `<g><rect x="-132" y="-44" width="264" height="88" rx="44" fill="${fill}" stroke="${C.ink}" stroke-width="5"/>${label(0, 13, s, 36, C.ink, { anchor: "middle", weight: 800 })}</g>`;
  (["characters", "sets", "scripts", "animation"] as const).forEach((s, i) =>
    b.pop(chip(s[0].toUpperCase() + s.slice(1), [C.sun, "#bfeee8", "#ffd2c4", "#d6cffb"][i]), WIN.x + 172 + i * 292, 830, word("skills", s), ask, { z: 40 }));
  show(stepAt[1] + 0.7, 2.6);
  move(word("skills", "They're guides"), "talk", 2.6);
  move(word("skills", "You only") , "pointUp", 1.7);
  b.tracks[`props.${shellWindow}.scale`] = [[0, 0.6], [r1(stepAt[0]), 0.6], [r1(stepAt[0] + 0.2), 1.04, "easeOut"], [r1(stepAt[0] + 0.34), 1, "sineInOut"]];

  // 3. Ask
  stepAt.push(say("ask", 0.65));
  const started = command("claude", y1, word("ask", "Start Claude") - 0.1, word("ask", "ask for"), ask);
  const session = Math.max(started + 0.3, word("ask", "ask for"));
  b.tracks[`props.${shellWindow}.opacity`] = [[0, 0], [r1(stepAt[0]), 0], [r1(stepAt[0] + 0.12), 1], [r1(session + 0.35), 1], [r1(session + 0.36), 0]];
  /** The Claude window with what is asked typed in it (two lines at most); returns when it is sent. */
  const prompt = (lines: string[], at: number, end: number, from = at - 0.35) => {
    b.cut(`<rect width="${WIN.w - 76}" height="${56 + lines.length * 52}" rx="20" fill="#24224a" stroke="#d97757" stroke-width="4"/>${label(26, 58, ">", 36, "#ff9d7a", { font: MONO })}`, WIN.x + 38, TOP + 36, from, end, 25);
    let u = at;
    lines.forEach((l, i) => { u = b.type(l, WIN.x + 108, TOP + 94 + i * 52, 34, "#ffffff", u, end, 19, i ? 0 : at - from) + 0.27; });
    return u;
  };
  // The window stays from here to the cartoon.
  const typed = word("ask", "the way") - 0.2;
  const sent = typed + 4.3;
  t = Math.max(t, sent - 0.1);
  show(word("ask", "the way"), Math.max(2.2, t - word("ask", "the way")));

  // What Claude does
  say("work", 0.5);
  const first = t + 0.4;
  const firstPlay = first + 0.75;
  b.pop(windowArt("Claude Code · my-cartoon", SHELL), CX, CY, session, firstPlay - 0.35, { sfx: "whoosh" });
  prompt(["Make a 10-second cartoon of two friends", "meeting at a bus stop."], typed, firstPlay - 0.4);
  const jobs: [string, string, string][] = [
    ["designs", "Designs the characters", "zoe.toon.json  leo.toon.json"], ["draws", "Draws the street", "sky, houses, road, bus stop"], ["writes", "Writes the scene", "bus-stop.scene.json"],
    ["checks", "Checks the animation", "ok: 0 error(s)"], ["looks at", "Looks at the frames", "sheet.png"], ["renders", "Renders the video", "bus-stop.mp4"],
  ];
  const asksAt = word("work", "If it asks");
  jobs.forEach(([w, title, file], i) => b.pop(`<g>${tick(0, 0, 21)}${label(44, 13, title, 36, "#fff")}${label(WIN.w - 112, 11, file, 28, "#b9b4e8", { font: MONO, weight: 400, anchor: "end" })}</g>`, WIN.x + 68, TOP + 244 + i * 70, word("work", w), firstPlay - 0.4, { z: 30, from: 1, over: 1 }));
  b.cut(label(0, 0, "Shortened for this video", 26, DIM, { weight: 600, anchor: "middle" }), CX, WIN.y + WIN.h - 18, word("work", "designs"), firstPlay - 0.4);
  b.pop(`<g><rect x="-440" y="-150" width="880" height="300" rx="30" fill="${C.cream}" stroke="${C.ink}" stroke-width="6"/>${label(-396, -84, "Run this command?", 42, C.ink, { weight: 800 })}<rect x="-400" y="-54" width="800" height="72" rx="14" fill="${SHELL}"/>${label(-374, -7, "npx @anime-studio/cli video …", 32, "#9be89b", { font: MONO, weight: 400 })}
    <rect x="-400" y="46" width="230" height="74" rx="37" fill="${C.teal}" stroke="${C.ink}" stroke-width="4"/>${label(-285, 96, "Yes", 38, "#fff", { anchor: "middle", weight: 800 })}<rect x="-146" y="46" width="200" height="74" rx="37" fill="#fff" stroke="${C.ink}" stroke-width="4"/>${label(-46, 96, "No", 38, C.ink, { anchor: "middle", weight: 800 })}</g>`,
    CX, CY + 40, asksAt, firstPlay - 0.4, { z: 50 });
  b.cut(`<rect width="${FILM.w}" height="${FILM.h}" rx="20" fill="${SHELL}" opacity="0.72"/>`, FILM.x, FILM.y, asksAt, firstPlay - 0.4, 45);
  show(word("work", "designs") - 0.2, 3.4);
  move(word("work", "Then it"), "talk", 3.6);
  move(asksAt, "pointUp", 2.4);

  // The cartoon in the window ----------------------------------------------------------------------------
  /** A player with the cartoon: its first and last frames are in the drawing, the film goes over it (see `video`). */
  const player = (v: number, from: number, at: number) => {
    const length = 10 - from, file = join(cartoon, `v${v}`, "bus-stop.mp4");
    const still = (name: string, time: number) => {
      const f = join(out, `v${v}-${name}.jpg`);
      execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", String(time), "-i", file, "-frames:v", "1", "-vf", `scale=${FILM.w}:${FILM.h}`, "-q:v", "2", f]);
      return windowArt("bus-stop.mp4", SHELL, picture(f, 3, WIN.bar, FILM.w, FILM.h), 0);
    };
    const mid = at + length / 2;
    b.pop(still("first", from), CX, CY, at - 0.45, mid + 1, { sfx: "whoosh" });
    const last = b.pop(still("last", 9.93), CX, CY, mid, at + length + 0.4, { sfx: false, from: 1 });
    b.tracks[`props.${last}.scale`] = [[0, 1]];
    clips.push({ v, from, at, length });
    return at + length;
  };
  say("first", 0.4);
  feel(first + 0.1, "excited");
  let over = player(1, 0, firstPlay);
  turn(firstPlay - 0.4, "profile"); look(firstPlay - 0.4, [CX, CY]);
  feel(t + 0.3, "happy");
  move(over - 2.2, "clap", 1.6); feel(over - 2.4, "joy");
  turn(over, "q24"); look(over, null); feel(over, "happy");
  t = over;

  // 4. Direct
  stepAt.push(say("direct", 0.5));
  const typed2 = word("direct", "Just say");
  const sent2 = typed2 + 4.1, secondPlay = sent2 + 2.0;
  b.pop(windowArt("Claude Code · my-cartoon", SHELL), CX, CY, stepAt[3] + 0.1, secondPlay - 0.35, { sfx: "whoosh" });
  prompt(["Love it! Make it sunset, and let the", "bus arrive at the end."], typed2, secondPlay - 0.4, stepAt[3] + 0.4);
  const jobs2 = (list: [string, string][], from: number, end: number) => list.forEach(([title, file], i) =>
    b.pop(`<g>${tick(0, 0, 21)}${label(44, 13, title, 36, "#fff")}${label(WIN.w - 112, 11, file, 28, "#b9b4e8", { font: MONO, weight: 400, anchor: "end" })}</g>`, WIN.x + 68, TOP + 244 + i * 70, from + i * 0.45, end, { z: 30, from: 1, over: 1 }));
  jobs2([["Repaints the street", "sunset colours"], ["Adds the bus", "bus-stop.scene.json"], ["Renders it again", "bus-stop.mp4"]], sent2 + 0.2, secondPlay - 0.4);
  move(stepAt[3] + 0.3, "talk", 3.2); feel(stepAt[3] + 0.2, "excited");
  show(typed2, sent2 - typed2 + 0.6); feel(typed2 + 1.6, "happy");
  t = secondPlay - 0.3;
  say("second", 0.3);
  over = player(2, 2.6, secondPlay);
  turn(secondPlay - 0.2, "profile"); look(secondPlay - 0.2, [CX, CY]);
  move(over - 1.9, "cheer", 1.5); feel(over - 2, "joy");
  turn(over + 0.1, "q24"); look(over + 0.1, null); feel(over + 0.1, "happy");
  t = over;

  // 5. Voice
  stepAt.push(say("voice", 0.5));
  const typed3 = word("voice", "tell Claude");
  const sent3 = typed3 + 4.2, thirdPlay = sent3 + 1.9;
  b.pop(windowArt("Claude Code · my-cartoon", SHELL), CX, CY, stepAt[4] + 0.1, thirdPlay - 0.35, { sfx: "whoosh" });
  prompt(["Zoe says zoe.wav, then Leo answers with", "leo.wav. Sync their lips."], typed3, thirdPlay - 0.4, stepAt[4] + 0.4);
  const wave = (n: string, fill: string) => `<g><rect x="-190" y="-66" width="380" height="132" rx="28" fill="${fill}" stroke="${C.ink}" stroke-width="5"/>${[18, 40, 62, 34, 54, 26, 44].map((h, i) => `<rect x="${-158 + i * 18}" y="${-h / 2}" width="10" height="${h}" rx="5" fill="${C.ink}"/>`).join("")}${label(-14, 13, n, 40, C.ink, { font: MONO, weight: 700 })}</g>`;
  b.pop(wave("zoe.wav", C.sun), CX - 230, TOP + 560, word("voice", "Put your"), thirdPlay - 0.4, { z: 40 });
  b.pop(wave("leo.wav", "#bfeee8"), CX + 230, TOP + 560, word("voice", "recordings"), thirdPlay - 0.4, { z: 40 });
  jobs2([["Syncs the lips", "zoe.cues.json  leo.cues.json"], ["Renders it again", "bus-stop.mp4"]], sent3 + 0.2, thirdPlay - 0.4);
  move(stepAt[4] + 0.4, "talk", 2.6);
  show(typed3 - 0.2, sent3 - typed3 + 0.8);
  over = player(3, 2.4, thirdPlay);
  for (const [who, at] of [["zoe", 3.05], ["leo", 4.75]] as const) {
    b.sounds.push(act({ at: r1(thirdPlay + at - 2.4), action: "sound", audio: who }));
    said.push({ key: who, at: thirdPlay + at - 2.4 });
  }
  turn(thirdPlay - 0.2, "profile"); look(thirdPlay - 0.2, [CX, CY]);
  move(thirdPlay + 3.9, "laugh", 1.8); feel(thirdPlay + 3.7, "joy");
  turn(over + 0.1, "q24"); look(over + 0.1, null); feel(over + 0.1, "happy");
  t = over + 0.3;

  // Step titles and progress, now that every step has its time
  const stepsEnd = over + 0.35;
  STEPS.forEach((s, i) => {
    const at = stepAt[i], end = i < 4 ? stepAt[i + 1] : stepsEnd;
    b.pop(`<g><rect x="0" y="-38" width="76" height="76" rx="20" fill="${C.coral}" stroke="${C.ink}" stroke-width="5"/>${label(38, 17, String(i + 1), 46, "#fff", { anchor: "middle", weight: 800 })}${label(100, 18, s, 52, C.ink, { weight: 800 })}</g>`, WIN.x, 104, at, end + 0.02, { sfx: false, from: 0.9 });
    const x = WIN.x + 122 + i * 244;
    if (i < 4) b.cut(`<path d="M30 0 h184" stroke="${C.ink}" stroke-width="6" opacity="0.25"/>`, x, 976, stepAt[0], stepsEnd, 10);
    b.cut(`<g><circle r="20" fill="#fff" stroke="${C.ink}" stroke-width="5"/>${label(0, 56, ["Folder", "Skills", "Ask", "Direct", "Voice"][i], 28, C.ink, { anchor: "middle" })}</g>`, x, 976, stepAt[0], stepsEnd, 11);
    b.cut(`<circle r="20" fill="${C.coral}" stroke="${C.ink}" stroke-width="5"/>`, x, 976, at, end, 12);
    if (i < 4) b.cut(tick(0, 0, 22), x, 976, end, stepsEnd, 13);
  });

  // Tips -------------------------------------------------------------------------------------------------
  say("tips", 0.4);
  const next = t + 0.5;
  const tip = (n: number, title: string, eg: string, fill: string) => `<g><rect x="-600" y="-108" width="1200" height="216" rx="32" fill="${PAPER}" stroke="${C.ink}" stroke-width="5"/><circle cx="-510" cy="0" r="52" fill="${fill}" stroke="${C.ink}" stroke-width="5"/>${label(-510, 21, String(n), 60, C.ink, { anchor: "middle", weight: 800 })}${label(-424, -14, title, 48, C.ink, { weight: 800 })}${label(-424, 48, eg, 32, C.violet, { weight: 600 })}</g>`;
  b.pop(tip(1, "Who, where, and what happens", "“A cat chases a mouse across a messy kitchen.”", C.sun), CX, 300, word("tips", "One"), next);
  b.pop(tip(2, "Start short", "10 seconds first. Then add the next scene.", "#bfeee8"), CX, 550, word("tips", "Two"), next);
  b.pop(tip(3, "Describe what looks wrong", "“Her hand doesn’t reach the cup.”", "#ffd2c4"), CX, 800, word("tips", "Three: "), next);
  move(word("tips", "Three tips"), "pointUp", 1.2);
  move(word("tips", "say who"), "talk", 2.6);
  show(word("tips", "Two"), 2.4);
  move(word("tips", "when something"), "think", 1.6);
  move(word("tips", "just describe"), "present", 1.6);

  // What's next --------------------------------------------------------------------------------------------
  say("next", 0.5);
  STUDIO = r1(t + 0.7);
  const end = STUDIO + 1;
  const tile = (title: string, fill: string, inside = "") => `<g><rect x="-290" y="-205" width="580" height="410" rx="32" fill="${fill}" stroke="${C.ink}" stroke-width="5"/>${inside}<path d="M-287 118 h574 v55 a32 32 0 0 1 -32 32 h-510 a32 32 0 0 1 -32 -32 Z" fill="#fff"/><path d="M-288 118 h576" stroke="${C.ink}" stroke-width="5"/>${label(0, 176, title, 40, C.ink, { anchor: "middle", weight: 800 })}</g>`;
  const L = CX - 306, R = CX + 306, Y1 = 330, Y2 = 770;
  const anime = word("next", "the anime"), animals = word("next", "talking"), vertical = word("next", "a vertical"), desktop = word("next", "the desktop");
  b.pop(tile("Anime style", "#d6cffb"), L, Y1, anime, end, { z: 20 });
  b.pop(tile("Talking animals", "#cdeec0"), R, Y1, animals, end, { z: 20 });
  const v1 = join(out, "vertical.jpg");
  execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", "8.6", "-i", join(cartoon, "v2", "bus-stop.mp4"), "-frames:v", "1", "-vf", "crop=608:1080:560:0,scale=304:540", "-q:v", "2", v1]);
  b.pop(tile("Vertical video", "#ffe3a3", `<g transform="translate(0 -44)"><rect x="-83" y="-148" width="166" height="296" rx="18" fill="${C.ink}"/>${picture(v1, -74, -132, 148, 263)}</g>`), L, Y2, vertical, end, { z: 20 });
  b.pop(tile("Desktop app", "#bfe3f5", picture(join(root, "docs/images/desktop.jpg"), -262, -186, 524, 288)), R, Y2, desktop, end, { z: 20 });
  const guests: [string, number, number, number][] = [["aoi", L, Y1 + 116, 0.52], ["dog", R, Y1 + 114, 0.95]];
  [anime, animals].forEach((at, i) => {
    b.tracks[`actors.${guests[i][0]}.opacity`] = [[0, 0, "hold"], [r1(at + 0.1), 1, "hold"]] as Track;
    script.push(idle(guests[i][0]), pose(0, guests[i][0], "view", i ? "profile" : "q24", 0), pose(0, guests[i][0], "emotion", "happy", 0), play(at + 0.2, guests[i][0], i ? "wag" : "wave", { duration: 2.4 }));
    if (i) script.push(act({ at: r1(at + 0.3), actor: guests[i][0], action: "say", text: "Hello there, nice to meet you!", duration: 2 }));
  });
  move(said.at(-1)!.at + 0.2, "talk", 1.2);
  show(anime, 3.6);
  move(word("next", "if you'd"), "talk", 1.6);
  show(desktop, 2);

  return {
    format: "toon-scene", version: 1, width: W, height: H, fps: FPS, duration: STUDIO, background: C.cream,
    characters: Object.fromEntries(Object.keys(characters).map((k) => [k, `chars/${k}.toon.json`])),
    audio: audioFiles(), lipsync: Object.fromEntries(KEYS.map((k) => [k, `cues/${k}.cues.json`])),
    camera: { x: W / 2, y: H / 2, zoom: 1 },
    layers: [{ id: "set", art: studio() }],
    actors: [{ id: "maya", character: "maya", x: 330, y: 1010, scale: 1.5, z: 60 }, ...guests.map(([id, x, y, scale]) => ({ id, character: id, x, y, scale, z: 25 }))],
    props: [...b.props, { id: "sign", art: signature(REPO), x: 0, y: 0, z: 200, parallax: 0 }],
    tracks: b.tracks,
    script: [...script, ...b.sounds, act({ at: 0, action: "sound", audio: "music", volume: 0.26, from: HOOK, loop: true, duck: 0.4 })].sort((p, q) => p.at - q.at),
  } as SceneDoc;
}

const END = r1(LINES.end.duration + 2.4);
function endCard(): SceneDoc {
  const b = new Board();
  const word = (w: string) => 0.5 + LINES.end.alignment.character_start_times_seconds[LINES.end.alignment.characters.join("").indexOf(w)];
  const logo = readFileSync(join(root, "docs/images/logo-dark.svg"), "utf8").replace(/<svg /, `<svg x="-520" y="-75" `).replace(/width="1646" height="238"/, `width="1040" height="150"`);
  b.pop(logo, 1235, 360, 0.2, 99, { sfx: "sting" });
  const w = REPO.length * 28.5 + 90;
  b.pop(`<g><rect x="${-w / 2}" y="-52" width="${w}" height="104" rx="52" fill="${C.sun}" stroke="${C.ink}" stroke-width="5"/>${label(0, 16, REPO, 46, C.ink, { anchor: "middle", weight: 800 })}</g>`, 1235, 560, word("the link"), 99);
  b.pop(`<g><rect x="-400" y="-42" width="800" height="84" rx="20" fill="${SHELL}"/>${label(0, 11, "npx @anime-studio/cli skills install", 32, "#9be89b", { font: MONO, weight: 400, anchor: "middle" })}</g>`, 1235, 710, word("the link") + 0.5, 99, { sfx: false });
  return {
    format: "toon-scene", version: 1, width: W, height: H, fps: FPS, duration: END, background: C.indigo,
    characters: { maya: "chars/maya.toon.json" }, audio: audioFiles(), lipsync: { end: "cues/end.cues.json" },
    camera: { x: W / 2, y: H / 2, zoom: 1 }, layers: [{ id: "set", art: stage() }],
    actors: [{ id: "maya", character: "maya", x: 350, y: GROUND, scale: 1.4, z: 60 }],
    props: b.props, tracks: b.tracks,
    script: [idle("maya"), pose(0, "maya", "view", "q24", 0), pose(0, "maya", "emotion", "happy", 0),
      act({ at: 0.5, actor: "maya", action: "say", audio: "end", lipsync: "end" }),
      play(word("the link") - 0.2, "maya", "present", { duration: 1.3 }), pose(word("Oh, and"), "maya", "emotion", "surprised"), play(word("and me"), "maya", "shrug", { duration: 1.1 }),
      pose(word("made with") - 0.1, "maya", "emotion", "excited"), play(word("too"), "maya", "wave", { duration: 2 }), act({ at: word("too"), actor: "maya", action: "fx", type: "sparkle" }),
      ...b.sounds, act({ at: 0, action: "sound", audio: "music", volume: 0.26, from: (HOOK + STUDIO) % 30, loop: true, duck: 0.4, fadeOut: 1.4 }),
      act({ at: END - 0.5, action: "transition", type: "fade", mode: "out", duration: 0.5, color: C.indigo })].sort((p, q) => p.at - q.at),
  } as SceneDoc;
}

// --- Build ------------------------------------------------------------------------------------------
/** The thumbnail: Maya pointing at the film, and what the video teaches in six words. `button` adds a play button. */
function thumbnail(button = false): SceneDoc {
  const still = join(out, "thumb-film.jpg");
  execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", "8.6", "-i", join(cartoon, "v2", "bus-stop.mp4"), "-frames:v", "1", "-q:v", "2", still]);
  const line = (t: string, y: number, size: number, fill: string) => `<text x="0" y="${y}" font-family="${FONT}" font-weight="800" font-size="${size}" fill="${fill}" stroke="${C.ink}" stroke-width="${size / 7}" stroke-linejoin="round" paint-order="stroke">${t}</text>`;
  return {
    format: "toon-scene", version: 1, width: W, height: H, fps: FPS, duration: 2, background: C.indigo,
    characters: { maya: "chars/maya.toon.json" }, camera: { x: W / 2, y: H / 2, zoom: 1 }, layers: [{ id: "set", art: stage() }],
    actors: [{ id: "maya", character: "maya", x: 390, y: 1290, scale: 2.25, z: 60 }],
    props: [
      { id: "film", art: `<g><rect x="-548" y="-312" width="1096" height="624" rx="30" fill="${C.ink}"/>${picture(still, -532, -299, 1064, 598)}<rect x="-540" y="-306" width="1080" height="612" rx="24" fill="none" stroke="${C.sun}" stroke-width="16"/></g>`, x: 1310, y: 700, rotation: 2, z: 20, parallax: 0 },
      { id: "title", art: `<g>${line("Your first cartoon", 0, 138, "#ffffff")}${line("with Claude", 150, 138, C.sun)}</g>`, x: 640, y: 170, z: 80, parallax: 0 },
      ...(button ? [{ id: "play", art: `<g><rect x="-98" y="-68" width="196" height="136" rx="38" fill="#ff0033"/><path d="M-29,-39 L42,0 L-29,39 Z" fill="#fff"/></g>`, x: 1310, y: 700, z: 90, parallax: 0 }] : []),
    ],
    script: [idle("maya"), pose(0, "maya", "view", "profile", 0), pose(0, "maya", "emotion", "excited", 0), play(0, "maya", "point", { loop: true, fadeIn: 0 })],
  } as SceneDoc;
}

const [mode = "preview", arg, name = "preview"] = process.argv.slice(2);
const seqFile = join(out, "getting-started.sequence.json");
/** A contact sheet of the video at some times → out/<name>.png. */
async function sheet(times: number[]) {
  const ev = await loadEvaluable(seqFile);
  const raster = new Rasterizer({ width: 960, height: 540 });
  const files = times.map((t, i) => {
    const f = join(out, `${name}-${i}.png`);
    writeFileSync(f, raster.png(frameToSVG(ev.frameAtTime(t))));
    return f;
  });
  const cols = Math.min(3, files.length);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", join(out, `${name}-%d.png`), "-vf", `tile=${cols}x${Math.ceil(files.length / cols)}:padding=6`, "-frames:v", "1", join(out, `${name}.png`)]);
  for (const f of files) rmSync(f);
}
if (mode === "frames") {
  await sheet((arg ?? "1.5").split(",").map(Number));
  process.exit(0);
}
mkdirSync(join(out, "chars"), { recursive: true });
mkdirSync(join(out, "cues"), { recursive: true });
if (mode === "cartoon" || ![1, 2, 3].every((v) => existsSync(join(cartoon, `v${v}`, "bus-stop.mp4")))) await buildCartoon();
if (mode === "cartoon") process.exit(0);
for (const [id, doc] of Object.entries(characters)) writeFileSync(join(out, "chars", `${id}.toon.json`), JSON.stringify(doc));
for (const k of KEYS) writeFileSync(join(out, "cues", `${k}.cues.json`), JSON.stringify({ mouthCues: cuesFromAlignment(LINES[k].alignment) }));
if (mode === "thumbnail") {
  for (const [file, button] of [["thumbnail", false], ["poster-play", true]] as const) {
    const f = join(out, `${file}.scene.json`);
    writeFileSync(f, JSON.stringify(thumbnail(button)));
    writeFileSync(join(out, `${file}.png`), new Rasterizer({ width: 1280, height: 720 }).png(frameToSVG((await loadEvaluable(f)).frameAtTime(0.5))));
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", join(out, `${file}.png`), "-q:v", "2", join(dir, `${file}.jpg`)]);
  }
  process.exit(0);
}
const studioDoc = lesson();
const shots: Record<string, SceneDoc> = { hook: hook(), lesson: studioDoc, end: endCard() };
for (const [id, doc] of Object.entries(shots)) writeFileSync(join(out, `${id}.scene.json`), JSON.stringify(doc));
const wipe = { type: "wipe", duration: 0.5, color: C.sun, direction: "right" };
const seq = {
  format: "toon-sequence", version: 1, width: W, height: H, fps: FPS,
  scenes: Object.fromEntries(Object.keys(shots).map((id) => [id, `${id}.scene.json`])),
  shots: [{ scene: "hook", from: 5.1 }, { scene: "lesson", transition: wipe }, { scene: "end", transition: wipe }],
} as SequenceDoc;
writeFileSync(seqFile, JSON.stringify(seq));
const ev = await loadEvaluable(seqFile);
const TOTAL = ev.duration;
/** Where the studio shot starts in the video, and the end card. */
const START = HOOK, LAST = TOTAL - END;

/** Subtitles, two lines of 42 characters at most, broken on the voice's own timings. */
function subtitles() {
  const cues: { from: number; to: number; text: string }[] = [];
  for (const { key, at } of [{ key: "hook", at: 0.35 }, ...said.map((s) => ({ ...s, at: s.at + START })), { key: "end", at: LAST + 0.5 }].sort((p, q) => p.at - q.at)) {
    const { text, alignment: a } = LINES[key];
    let from = 0;
    while (from < text.length) {
      let to = text.length;
      if (to - from > 78) {
        const cut = text.slice(from, from + 78);
        const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
        to = from + (stop > 20 ? stop + 1 : Math.max(cut.lastIndexOf(", ") > 30 ? cut.lastIndexOf(", ") + 1 : 0, 0) || cut.lastIndexOf(" "));
      }
      let part = text.slice(from, to).trim();
      if (part.length > 42) {
        const mid = part.length / 2, spaces = [...part.matchAll(/ /g)].map((m) => m.index!);
        const s = spaces.reduce((p, q) => (Math.abs(q - mid) < Math.abs(p - mid) ? q : p));
        part = `${part.slice(0, s)}\n${part.slice(s + 1)}`;
      }
      cues.push({ from: at + a.character_start_times_seconds[from], to: at + a.character_end_times_seconds[to - 1] + 0.1, text: `${key === "zoe" || key === "leo" ? `${key.toUpperCase()}: ` : ""}${part}` });
      from = to + (text[to] === " " ? 1 : 0);
    }
  }
  const stamp = (t: number) => new Date(Math.round(t * 1000)).toISOString().slice(11, 23).replace(".", ",");
  return cues.map((c, i) => `${i + 1}\n${stamp(c.from)} --> ${stamp(Math.min(c.to, cues[i + 1]?.from ?? 1e9))}\n${c.text}\n`).join("\n");
}

if (mode === "preview") {
  if (arg) await sheet(arg.split(",").map(Number));
  console.log(`${TOTAL.toFixed(1)} s; studio at ${START}, end card at ${LAST.toFixed(2)}`);
  console.log(said.map((s) => `${s.key} ${(s.at + START).toFixed(1)}`).join("  "));
  console.log("cartoon:", clips.map((c) => `v${c.v} ${(c.at + START).toFixed(1)}–${(c.at + c.length + START).toFixed(1)}`).join("  "));
} else {
  const master = join(out, "master.mp4"), target = join(dir, "getting-started.mp4");
  const r = await renderVideo(seqFile, { out: master, crf: 8, workers: 8, onProgress: (d, n) => d % 300 === 0 && console.log(`${d}/${n}`) });
  // The cartoon goes into its window as the film it is.
  const filters = clips.map((c, i) => {
    const at = (Math.round((c.at + START) * FPS) / FPS).toFixed(4);
    return `[${i + 1}:v]trim=start=${c.from},setpts=PTS-STARTPTS+${at}/TB,scale=${FILM.w}:${FILM.h}:flags=lanczos[c${i}];[${i ? `m${i - 1}` : "0:v"}][c${i}]overlay=${FILM.x}:${FILM.y}:eof_action=pass:enable='between(t,${at},${(c.at + START + c.length - 0.02).toFixed(4)})'[m${i}]`;
  });
  await run("ffmpeg", ["-y", "-v", "error", "-i", master, ...clips.flatMap((c) => ["-i", join(cartoon, `v${c.v}`, "bus-stop.mp4")]), "-filter_complex", filters.join(";"), "-map", `[m${clips.length - 1}]`, "-map", "0:a",
    "-c:v", "libx264", "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-af", "loudnorm=I=-15:TP=-1.5:LRA=11", "-ar", "48000", "-movflags", "+faststart", target]);
  rmSync(master);
  writeFileSync(join(dir, "getting-started.srt"), subtitles());
  console.log(`${r.frames} frames (${r.duration.toFixed(2)} s) in ${r.elapsed.toFixed(0)} s → ${target}`);
}
