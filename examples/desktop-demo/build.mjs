// Builds the demo video from a take of record.mjs: the chapters' frames inside a drawn window
// frame on a brand backdrop, a chapter label under the window, the narration (audio/, made by
// narration.mjs), the film the project makes (full frame, its own sound), the title and end cards.
// Everything drawn here is drawn by Chrome from HTML (the cards, the frame, the labels) and put
// together with ffmpeg. Nothing of the app's UI is drawn in post.
//
//   DEMO_TMP   the take (default <os tmp>/animestudio-desktop-demo)
//   DEMO_OUT   the video (default examples/desktop-demo/animestudio-desktop.mp4)
//   POSTER     the poster  (default examples/desktop-demo/poster.jpg)
//
// Usage: node examples/desktop-demo/build.mjs   (see README.md)

import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const require = createRequire(resolve(repo, "apps/desktop/package.json"));
const { chromium } = require("playwright-core");

const TMP = process.env.DEMO_TMP ?? join(tmpdir(), "animestudio-desktop-demo");
const OUT = process.env.DEMO_OUT ?? join(here, "animestudio-desktop.mp4");
const POSTER = process.env.POSTER ?? join(here, "poster.jpg");
const WORK = join(TMP, "build");
const W = 1920, H = 1080, FPS = 30, XF = 0.3; // canvas, frame rate, cross-fade
const take = JSON.parse(readFileSync(join(TMP, "segments.json"), "utf8"));
const demo = JSON.parse(readFileSync(join(here, "demo.json"), "utf8"));
const narration = JSON.parse(readFileSync(join(here, "narration.json"), "utf8"));
const VIEW = take.view; // the app's size in CSS pixels, shown 1:1
const WIN = { x: (W - VIEW.width) / 2, title: 34 };
WIN.y = Math.round((H - VIEW.height - WIN.title) / 2) - 22; // leaves a band under the window for the labels
WIN.cy = WIN.y + WIN.title; // the content's top
const REPO = "github.com/denerFernandes/animeStudio";

rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });
const ff = (args) => execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: ["ignore", "inherit", "inherit"] });
const probeDuration = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());
const line = (key) => {
  const f = join(here, "audio", `${key}.json`);
  if (!existsSync(f)) return null;
  const m = JSON.parse(readFileSync(f, "utf8"));
  return { key, text: m.text, speech: m.speech ?? m.alignment.character_end_times_seconds.at(-1), mp3: join(here, "audio", `${key}.mp3`) };
};
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const dataUri = (file) => `data:image/svg+xml;base64,${readFileSync(file).toString("base64")}`;
const LOGO = dataUri(join(repo, "docs/images/logo-dark.svg"));
const ICON = dataUri(join(repo, "apps/desktop/icon/animestudio.svg"));

// ---------------------------------------------------------------- graphics (Chrome)

const browser = await chromium.launch({ channel: "chrome", headless: true }).catch(() => chromium.launch({ headless: true }));
const gpage = await browser.newPage({ viewport: { width: W, height: H } });
const FONT = `-apple-system, "SF Pro Display", "Helvetica Neue", Helvetica, Arial, sans-serif`;
const BACKDROP = `radial-gradient(1200px 700px at 12% 110%, rgba(255,77,90,.22), transparent 60%),
  radial-gradient(1100px 700px at 95% -10%, rgba(165,43,217,.26), transparent 60%),
  radial-gradient(900px 500px at 70% 120%, rgba(255,162,58,.12), transparent 60%),
  linear-gradient(160deg, #241a30, #120d18)`;
async function render(name, body, { transparent = false } = {}) {
  await gpage.setContent(`<!doctype html><html><head><style>
    html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:${transparent ? "transparent" : "#120d18"};font-family:${FONT};-webkit-font-smoothing:antialiased}
  </style></head><body>${body}</body></html>`);
  await gpage.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
  const file = join(WORK, `${name}.png`);
  await gpage.screenshot({ path: file, omitBackground: transparent });
  return file;
}
const link = (color = "rgba(255,255,255,.62)", shadow = "none") =>
  `<div style="position:absolute;right:${WIN.x}px;top:0;height:${WIN.y}px;display:flex;align-items:center;font-size:17px;letter-spacing:.2px;color:${color};text-shadow:${shadow}">${REPO}</div>`;

// The window: everything but the content area, which stays transparent (bottom corners rounded).
const r = 12, x0 = WIN.x, y0 = WIN.y, x1 = WIN.x + VIEW.width, y1 = WIN.cy + VIEW.height;
const frame = await render("frame", `
  <svg width="${W}" height="${H}" style="position:absolute;inset:0">
    <defs>
      <mask id="hole"><rect width="${W}" height="${H}" fill="#fff"/>
        <path d="M${x0} ${WIN.cy} H${x1} V${y1 - r} Q${x1} ${y1} ${x1 - r} ${y1} H${x0 + r} Q${x0} ${y1} ${x0} ${y1 - r} Z" fill="#000"/></mask>
      <filter id="shadow" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="28"/></filter>
    </defs>
    <foreignObject width="${W}" height="${H}" mask="url(#hole)"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${W}px;height:${H}px;background:${BACKDROP}"></div></foreignObject>
    <g mask="url(#hole)">
      <rect x="${x0}" y="${y0 + 26}" width="${VIEW.width}" height="${y1 - y0}" rx="${r}" fill="rgba(0,0,0,.6)" filter="url(#shadow)"/>
      <path d="M${x0} ${WIN.cy} V${y0 + r} Q${x0} ${y0} ${x0 + r} ${y0} H${x1 - r} Q${x1} ${y0} ${x1} ${y0 + r} V${WIN.cy} Z" fill="#26232c"/>
      <line x1="${x0}" x2="${x1}" y1="${WIN.cy - 0.5}" y2="${WIN.cy - 0.5}" stroke="rgba(0,0,0,.55)"/>
    </g>
    <rect x="${x0 - 0.5}" y="${y0 - 0.5}" width="${VIEW.width + 1}" height="${y1 - y0 + 1}" rx="${r}" fill="none" stroke="rgba(255,255,255,.10)"/>
    ${[["#ff5f57", 0], ["#febc2e", 1], ["#28c840", 2]].map(([c, i]) => `<circle cx="${x0 + 20 + i * 20}" cy="${y0 + WIN.title / 2}" r="6" fill="${c}"/>`).join("")}
  </svg>
  <div style="position:absolute;left:${x0}px;width:${VIEW.width}px;top:${y0}px;height:${WIN.title}px;display:flex;align-items:center;justify-content:center;gap:8px;color:#d9d6df;font-size:14px;font-weight:500">
    <img src="${ICON}" style="width:18px;height:18px">animeStudio</div>
  ${link()}`, { transparent: true });

// A chapter's label under the window: its name and its narration line.
async function caption(key, label, text) {
  const size = text.length > 95 ? 22 : 25;
  return render(`caption-${key}`, `
    <div style="position:absolute;left:0;right:0;top:${y1}px;bottom:0;display:flex;align-items:center;justify-content:center;gap:16px;padding:0 160px">
      <span style="font-size:15px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#ffb35c">${esc(label)}</span>
      <span style="font-size:${size}px;color:#efedf3;font-weight:400;white-space:nowrap">${esc(text)}</span>
    </div>`, { transparent: true });
}
const filmOverlay = await render("film-overlay", `<div style="position:absolute;inset:0">${link("rgba(255,255,255,.95)", "0 0 2px rgba(0,0,0,.9), 0 1px 6px rgba(0,0,0,.7)")}</div>`, { transparent: true });
const titleCard = await render("title", `
  <div style="position:absolute;inset:0;background:${BACKDROP};display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff">
    <img src="${LOGO}" style="width:860px">
    <div style="margin-top:34px;font-size:44px;font-weight:600;letter-spacing:.5px">Desktop</div>
    <div style="margin-top:18px;font-size:27px;color:rgba(255,255,255,.72)">A visual editor for cartoon productions — macOS · Windows · Linux</div>
  </div>`);
const endCard = await render("end", `
  <div style="position:absolute;inset:0;background:${BACKDROP};display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff">
    <img src="${LOGO}" style="width:720px">
    <div style="margin-top:46px;font-size:46px;font-weight:600">Free and open source</div>
    <div style="margin-top:14px;font-size:26px;color:rgba(255,255,255,.78)">A library · agent skills · a desktop app</div>
    <div style="margin-top:22px;font-size:32px;color:#ffb35c">${REPO}</div>
    <div style="margin-top:14px;font-size:24px;color:rgba(255,255,255,.7)">Download: ${REPO}/releases/latest</div>
    <div style="margin-top:30px;font-size:24px;color:rgba(255,255,255,.7);letter-spacing:1px">macOS · Windows · Linux</div>
  </div>`);

// The library with AI: a prompt, the agent skills the repository ships, how they are installed.
const SKILLS = ["animestudio", "characters", "sets", "script", "animation"];
const aiCard = await render("ai", `
  <div style="position:absolute;inset:0;background:${BACKDROP};display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff">
    <div style="font-size:19px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#ffb35c">The library · with AI</div>
    <div style="margin-top:20px;font-size:64px;font-weight:600;letter-spacing:.3px">Made to work with AI</div>
    <div style="margin-top:18px;font-size:28px;color:rgba(255,255,255,.72)">animeStudio is also a library. An AI agent writes the cast, the sets and the scenes.</div>
    <div style="margin-top:54px;display:flex;align-items:center;gap:18px">
      <div style="font-size:17px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:rgba(255,255,255,.55)">You</div>
      <div style="padding:20px 30px;border-radius:22px 22px 22px 6px;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.16);font-size:30px;color:#f4f2f8">${esc(demo.prompt ?? "“Make a short cartoon.”")}</div>
    </div>
    <div style="margin-top:50px;display:flex;align-items:center;gap:14px">
      <div style="font-size:24px;color:rgba(255,255,255,.72);margin-right:8px">${SKILLS.length} agent skills</div>
      ${SKILLS.map((s) => `<div style="padding:10px 20px;border-radius:999px;border:1px solid rgba(255,179,92,.55);background:rgba(255,179,92,.10);font-size:24px;color:#ffd9a8">${s}</div>`).join("")}
    </div>
    <div style="margin-top:34px;padding:12px 24px;border-radius:10px;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.10);font-family:ui-monospace,'SF Mono',Menlo,monospace;font-size:23px;color:#d9d6df">npx skills add ${REPO.replace("github.com/", "")}</div>
  </div>`);
// The app with an agent or without one: both work on the same project files.
const tile = (head, title, lines) => `
  <div style="width:560px;padding:34px 38px;border-radius:20px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14)">
    <div style="font-size:16px;font-weight:700;letter-spacing:2.5px;text-transform:uppercase;color:#ffb35c">${head}</div>
    <div style="margin-top:12px;font-size:38px;font-weight:600;display:flex;align-items:center;gap:14px">${title}</div>
    ${lines.map((l) => `<div style="margin-top:14px;font-size:25px;line-height:1.3;color:rgba(255,255,255,.78)">${l}</div>`).join("")}
  </div>`;
const togetherCard = await render("together", `
  <div style="position:absolute;inset:0;background:${BACKDROP};display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff">
    <div style="font-size:19px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#ffb35c">One project</div>
    <div style="margin-top:20px;font-size:64px;font-weight:600;letter-spacing:.3px">Together, or all by hand</div>
    <div style="margin-top:56px;display:flex;align-items:center;gap:30px">
      ${tile("With AI", "An agent and the library", ["Writes the project from a prompt:", "the cast, the sets, the scenes, the episode."])}
      <div style="display:flex;flex-direction:column;align-items:center;gap:10px;width:230px">
        <div style="font-size:20px;color:rgba(255,255,255,.72);text-align:center;line-height:1.25">the same<br>project files</div>
        <svg width="150" height="44" viewBox="0 0 150 44"><path d="M14 22 H136 M30 8 L14 22 L30 36 M120 8 L136 22 L120 36" fill="none" stroke="#ffb35c" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </div>
      ${tile("By hand", `<img src="${ICON}" style="width:40px;height:40px">animeStudio Desktop`, ["Opens them as they are:", "restage, retime and render in a window."])}
    </div>
    <div style="margin-top:52px;font-size:28px;color:rgba(255,255,255,.72)">Use the app together with an agent — or make everything by hand.</div>
  </div>`);

// ---------------------------------------------------------------- parts

// Limited-range yuv420p everywhere (the screencast's JPEG frames are full range).
const enc = ["-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", "-color_range", "tv", "-r", String(FPS)];
const parts = []; // { file, dur, audio: [{ file, at, gain?, from?, len? }] }
const SPEAK_AT = 0.4; // narration starts this long into a part

/** A still card with its narration lines, one after the other (a missing one is left out). */
function card(name, png, keys, minDur) {
  const said = [keys].flat().map(line).filter(Boolean);
  const audio = [];
  let at = SPEAK_AT;
  for (const l of said) { audio.push({ file: l.mp3, at }); at += l.speech + 0.45; }
  const dur = Math.max(minDur, said.length ? at - 0.45 + 0.7 : 0);
  const file = join(WORK, `${name}.mp4`);
  ff(["-loop", "1", "-framerate", String(FPS), "-i", png, "-t", dur.toFixed(3), ...enc, file]);
  parts.push({ name, file, dur, audio });
}

/** A part of the film, full frame, with its own sound and the repository link. */
function film(name, from, len, { fadeAudio = false } = {}) {
  const src = demo.film && existsSync(resolveFilm()) ? resolveFilm() : null;
  if (!src) throw new Error("No film: set demo.json's film (or keep the take's app render)");
  const dur = len ?? probeDuration(src) - from;
  const file = join(WORK, `${name}.mp4`);
  ff(["-ss", String(from), "-t", dur.toFixed(3), "-i", src, "-loop", "1", "-i", filmOverlay,
    "-filter_complex", `[0:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,fps=${FPS}[v];[v][1:v]overlay=shortest=1`, "-t", dur.toFixed(3), "-an", ...enc, file]);
  parts.push({ name, file, dur, audio: [{ file: src, at: 0, from, len: dur, fade: fadeAudio }] });
}
function resolveFilm() {
  if (demo.film === "app-render") return join(TMP, "app-render.mp4");
  return resolve(here, demo.film);
}

/** A chapter of the take: its frames at 30 fps (fast ranges time-lapsed), in the window, labelled. */
async function chapter(seg, label) {
  const l = line(seg.id);
  const extra = (seg.lines ?? []).map(line).filter(Boolean); // lines spoken after the chapter's own
  // Source time for each output frame: real time, except fast ranges played at `speed`.
  const fast = seg.fast ?? [];
  const map = []; // [outStart, srcStart, speed]
  let tOut = 0, tSrc = seg.start;
  for (const f of fast) {
    map.push([tOut, tSrc, 1]); tOut += f.start - tSrc; tSrc = f.start;
    map.push([tOut, tSrc, f.speed]); tOut += (f.end - f.start) / f.speed; tSrc = f.end;
  }
  map.push([tOut, tSrc, 1]); tOut += seg.end - tSrc;
  const speechEnd = SPEAK_AT + (l?.speech ?? 0) + extra.reduce((s, x) => s + 0.45 + x.speech, 0) + 0.6;
  const dur = Math.max(tOut, speechEnd);
  const dir = join(WORK, `frames-${seg.id}`);
  mkdirSync(dir);
  const frames = take.frames;
  let k = 0;
  for (let i = 0; i < Math.round(dur * FPS); i++) {
    const t = i / FPS;
    const [o, s, sp] = map.filter((m) => m[0] <= t).at(-1);
    const src = Math.min(seg.end, s + (t - o) * sp);
    while (k + 1 < frames.length && frames[k + 1].t <= src) k++;
    symlinkSync(join(TMP, "frames", frames[k].file), join(dir, `${String(i).padStart(5, "0")}.jpg`));
  }
  const cap = await caption(seg.id, label, l?.text ?? seg.caption);
  const file = join(WORK, `${seg.id}.mp4`);
  ff(["-framerate", String(FPS), "-i", join(dir, "%05d.jpg"), "-loop", "1", "-i", frame, "-loop", "1", "-i", cap,
    "-filter_complex",
    `[0:v]scale=${VIEW.width}:${VIEW.height}:flags=lanczos:in_range=pc:out_range=tv,format=yuv420p,pad=${W}:${H}:${WIN.x}:${WIN.cy}:black[ui];[ui][1:v]overlay[a];` +
    `[2:v]format=rgba,fade=in:st=0.25:d=0.3:alpha=1,fade=out:st=${(dur - 0.45).toFixed(3)}:d=0.3:alpha=1[c];[a][c]overlay=shortest=1`,
    "-t", dur.toFixed(3), ...enc, file]);
  rmSync(dir, { recursive: true, force: true }); // the links only; the take's frames stay for a rebuild
  const audio = [];
  let at = SPEAK_AT;
  if (l) { audio.push({ file: l.mp3, at }); at += l.speech + 0.45; }
  for (const x of extra) { audio.push({ file: x.mp3, at }); at += x.speech + 0.45; }
  parts.push({ name: seg.id, file, dur, audio });
}

// a. cold open, then the title
if (demo.coldOpen) film("cold", demo.coldOpen.at, demo.coldOpen.length, { fadeAudio: true });
card("title", titleCard, "title", 3);
// b. the app
const LABELS = demo.labels ?? {};
for (const seg of take.segments) await chapter(seg, LABELS[seg.id] ?? seg.id);
// c. the library: with AI and its agent skills; the app with an agent or by hand. The last card
// also announces the film.
card("ai", aiCard, "ai", 5);
card("together", togetherCard, ["together", "film"], 5);
// d. the film
film("film", 0);
// e. the end card
card("end", endCard, "end", 4);
await browser.close();

// ---------------------------------------------------------------- picture: cross-fades

let t = 0;
const inputs = [], vchain = [];
parts.forEach((p, i) => {
  inputs.push("-i", p.file);
  p.at = i === 0 ? 0 : t - XF; // where the part starts in the video
  t = p.at + p.dur;
});
const total = t;
let last = "[0:v]";
for (let i = 1; i < parts.length; i++) {
  const out = i === parts.length - 1 ? "[vout]" : `[x${i}]`;
  vchain.push(`${last}[${i}:v]xfade=transition=fade:duration=${XF}:offset=${parts[i].at.toFixed(3)}${out}`);
  last = out;
}
const picture = join(WORK, "picture.mp4");
ff([...inputs, "-filter_complex", `${vchain.join(";")};[vout]fade=in:st=0:d=0.4,fade=out:st=${(total - 0.6).toFixed(3)}:d=0.6[v]`, "-map", "[v]", ...enc, picture]);

// ---------------------------------------------------------------- sound

const ain = [], achain = [], mixIn = [];
let n = 0;
for (const p of parts) for (const a of p.audio) {
  ain.push(...(a.from != null ? ["-ss", String(a.from), "-t", a.len.toFixed(3)] : []), "-i", a.file);
  const delay = Math.round((p.at + a.at) * 1000);
  const fades = a.fade ? `,afade=in:d=0.3,afade=out:st=${(a.len - 0.6).toFixed(3)}:d=0.6` : a.from != null ? `,afade=in:d=0.2,afade=out:st=${(a.len - 0.8).toFixed(3)}:d=0.8` : "";
  achain.push(`[${n}:a]aresample=48000,aformat=channel_layouts=stereo${fades},adelay=${delay}|${delay}[a${n}]`);
  mixIn.push(`[a${n}]`);
  n++;
}
const mix = join(WORK, "mix.wav");
ff([...ain, "-filter_complex", `${achain.join(";")};${mixIn.join("")}amix=inputs=${n}:normalize=0:duration=longest,apad,atrim=0:${total.toFixed(3)}[m]`, "-map", "[m]", "-c:a", "pcm_s16le", mix]);
// Loudness: two-pass loudnorm to -16 LUFS integrated, true peak -1.5 dB.
const stats = JSON.parse(execFileSync("sh", ["-c", `ffmpeg -hide_banner -i "${mix}" -af loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p'`]).toString());
const ln = `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${stats.input_i}:measured_TP=${stats.input_tp}:measured_LRA=${stats.input_lra}:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset}:linear=true`;

// ---------------------------------------------------------------- the video and the poster

mkdirSync(dirname(OUT), { recursive: true });
ff(["-i", picture, "-i", mix, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-color_range", "tv", "-r", String(FPS),
  "-af", `${ln},aresample=48000`, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", OUT]);
if (existsSync(join(TMP, "poster.png"))) {
  mkdirSync(dirname(POSTER), { recursive: true });
  ff(["-i", join(TMP, "poster.png"), "-vf", "scale=1600:-2:flags=lanczos", "-q:v", "3", POSTER]); // q 3 ≈ quality 88
}
const timeline = parts.map((p) => ({ part: p.name, at: Number(p.at.toFixed(2)), dur: Number(p.dur.toFixed(2)) }));
writeFileSync(join(WORK, "timeline.json"), JSON.stringify({ total, timeline }, null, 2));
console.table(timeline);
console.log(`${OUT}: ${total.toFixed(2)} s`);
