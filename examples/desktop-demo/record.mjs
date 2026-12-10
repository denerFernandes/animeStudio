// Records the animeStudio Desktop demo: drives the app's real UI in Chrome with Playwright and
// captures it with the DevTools screencast. The app runs as the desktop app: its native commands
// (files, archives, ffmpeg, dialogs) are served by host-bridge.mjs from Node with real files and
// the real ffmpeg, where the shipped app serves them from Rust. Each chapter is recorded as a
// segment; the time spent loading between chapters is left out. build.mjs makes the video.
//
//   APP_URL       the app's dev server                   (default http://localhost:1431/)
//   DEMO_TMP      frames, poster and logs                (default <os tmp>/animestudio-desktop-demo)
//   DEMO_PROJECTS the real folder behind the app's "/Projects" (default <DEMO_TMP>/Projects; emptied first)
//   HEADED=1      show the browser window while recording
//
// Usage: node examples/desktop-demo/record.mjs   (see README.md)

import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { installHostBridge } from "./host-bridge.mjs";
import { writeFile } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(resolve(here, "../../apps/desktop/package.json"));
const { chromium } = require("playwright-core");

const APP_URL = process.env.APP_URL ?? "http://localhost:1431/";
const TMP = process.env.DEMO_TMP ?? join(tmpdir(), "animestudio-desktop-demo");
const FRAMES = join(TMP, "frames");
// The app sees only the virtual "/Projects" (no path of this machine is ever on screen).
const PROJECTS = process.env.DEMO_PROJECTS ?? join(TMP, "Projects");
const VROOT = "/Projects";
// What to show: the project (copied into /Projects, opened from the welcome screen) and the names
// of what each chapter touches. See demo.json.
const demo = JSON.parse(readFileSync(join(here, "demo.json"), "utf8"));
const SOURCE = resolve(here, process.env.DEMO_PROJECT_SRC ?? demo.project);
const NAME = JSON.parse(readFileSync(join(SOURCE, "project.animestudio.json"), "utf8")).name;
const PROJECT = join(PROJECTS, NAME);
// How long each chapter's narration runs (narration.mjs): a chapter lasts at least that long.
const speech = (key) => {
  const f = join(here, "audio", `${key}.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).speech ?? 0 : 0;
};
// A partial take, to check a chapter without recording the others (DEMO_CHAPTERS=scenes,animate):
// the project is always opened; the character editor is reached through the cast.
const ONLY = process.env.DEMO_CHAPTERS?.split(",").map((s) => s.trim()).filter(Boolean);
const want = (id) => !ONLY || ONLY.includes(id);
const VIEW = { width: 1600, height: 900 }; // CSS pixels; build.mjs shows them 1:1 in the window frame

// A take needs a few hundred MB: refuse to start on a nearly full disk.
const freeGB = Number(execFileSync("df", ["-k", tmpdir()]).toString().trim().split("\n").pop().split(/\s+/)[3]) / 1048576;
if (freeGB < 4) { console.error(`Only ${freeGB.toFixed(1)} GB free: not recording.`); process.exit(3); }
rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });
rmSync(PROJECTS, { recursive: true, force: true });
mkdirSync(PROJECTS, { recursive: true });
cpSync(SOURCE, PROJECT, { recursive: true, filter: (f) => !/[\\/](renders|\.animestudio)([\\/]|$)/.test(f.slice(SOURCE.length)) });

// ---------------------------------------------------------------- browser

const launchOpts = { headless: !process.env.HEADED, args: ["--hide-scrollbars", "--force-color-profile=srgb"] };
let browser;
try {
  browser = await chromium.launch({ ...launchOpts, channel: "chrome" });
} catch {
  browser = await chromium.launch(launchOpts); // Playwright's own Chromium, if installed
}
const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, acceptDownloads: true, colorScheme: "dark" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on("pageerror", (e) => { problems.push(`pageerror: ${e.message}`); console.log(`   [pageerror] ${e.message}`); });
page.on("console", (m) => { if (m.type() === "error") { problems.push(`console: ${m.text()}`); console.log(`   [console.error] ${m.text().slice(0, 300)}`); } });
page.on("dialog", (d) => d.dismiss());
const bridgeLog = [];
const bridge = await installHostBridge(page, {
  realRoot: PROJECTS,
  virtualRoot: VROOT,
  pickFolder: () => `${VROOT}/${NAME}`, // "Open an animeStudio project folder"
  pickSave: (o) => `${VROOT}/${o?.defaultPath ?? "untitled"}`,
  pickFile: () => null,
  answer: () => true,
  log: (line) => { bridgeLog.push(line); console.log(`   ${line}`); },
});

// A visible pointer: Playwright moves the mouse but nothing draws it.
await context.addInitScript(() => {
  const install = () => {
    if (document.getElementById("demo-cursor")) return;
    const style = document.createElement("style");
    style.textContent = `
      #demo-cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; z-index: 2147483647;
        pointer-events: none; transform: translate(-100px, -100px); filter: drop-shadow(0 2px 3px rgba(0,0,0,.45)); }
      .demo-ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 36px; height: 36px;
        margin: -18px 0 0 -18px; border-radius: 50%; border: 2px solid rgba(255,255,255,.9);
        background: rgba(255,255,255,.18); animation: demo-ripple .5s ease-out forwards; }
      @keyframes demo-ripple { from { transform: scale(.3); opacity: 1 } to { transform: scale(1.25); opacity: 0 } }`;
    document.documentElement.appendChild(style);
    const c = document.createElement("div");
    c.id = "demo-cursor";
    c.innerHTML = `<svg width="26" height="26" viewBox="0 0 26 26"><path d="M3 2 L3 21 L8.2 16.4 L11.6 24 L15 22.5 L11.7 15.2 L18.6 15.2 Z"
      fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    document.documentElement.appendChild(c);
    const at = window.__demoCursor;
    if (at) c.style.transform = `translate(${at.x - 3}px, ${at.y - 2}px)`;
  };
  addEventListener("mousemove", (e) => {
    window.__demoCursor = { x: e.clientX, y: e.clientY };
    const c = document.getElementById("demo-cursor");
    if (c) c.style.transform = `translate(${e.clientX - 3}px, ${e.clientY - 2}px)`;
  }, true);
  addEventListener("mousedown", (e) => {
    const r = document.createElement("div");
    r.className = "demo-ripple";
    r.style.left = `${e.clientX}px`;
    r.style.top = `${e.clientY}px`;
    document.documentElement.appendChild(r);
    setTimeout(() => r.remove(), 600);
  }, true);
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", install); else install();
  new MutationObserver(install).observe(document, { childList: true, subtree: false });
});

// ---------------------------------------------------------------- screencast

const cdp = await context.newCDPSession(page);
// Frames are written only inside chapters (the latest one is kept in memory so a chapter starts
// on the picture that was on screen), and only every `sparse` seconds during a time-lapsed wait:
// that keeps a take to a few hundred MB.
const frames = []; // { file, t } t in seconds (the screencast's clock)
let pending = 0;
let latest = null; // { data, t }
let sparse = 0;
let lastSaved = 0;
async function saveFrame(data, t) {
  const file = `f${String(frames.length).padStart(6, "0")}.jpg`;
  frames.push({ file, t });
  lastSaved = t;
  pending++;
  await writeFile(join(FRAMES, file), Buffer.from(data, "base64"));
  pending--;
}
cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
  cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  latest = { data, t: metadata.timestamp };
  if (!open || (sparse && metadata.timestamp - lastSaved < sparse)) return;
  await saveFrame(data, metadata.timestamp);
});
const clock = async () => page.evaluate(() => Date.now() / 1000); // same clock as metadata.timestamp

// Chapters: only the time between begin() and end() reaches the video.
const segments = [];
let open = null;
async function begin(id, caption) {
  await settle();
  open = { id, caption, start: await clock() };
  if (latest) await saveFrame(latest.data, Math.min(latest.t, open.start));
  await auditText(`${id} (start)`);
  console.log(`[rec] ${id}`);
}
// Nothing of the recording machine may be on screen: every chapter's text (visible text, field
// values, titles and labels) is checked for paths and names of this computer.
const FORBIDDEN = ["/Users", "/private", "/var/folders", "/tmp", "/home/", "C:\\", "/Desktop", "/Documents", "/Downloads", userInfo().username, PROJECTS, TMP].filter(Boolean);
const audit = [];
async function auditText(where) {
  const text = await page.evaluate(() => {
    const parts = [document.body.innerText, document.title];
    for (const el of document.querySelectorAll("input, textarea, select")) parts.push(el.value);
    for (const el of document.querySelectorAll("[title], [aria-label], [placeholder]")) parts.push(el.getAttribute("title") ?? "", el.getAttribute("aria-label") ?? "", el.getAttribute("placeholder") ?? "");
    return parts.join("\n");
  });
  const hits = FORBIDDEN.filter((f) => text.includes(f));
  audit.push({ where, chars: text.length, hits });
  if (hits.length) console.log(`   [audit] ${where}: found ${hits.join(", ")}`);
}
/** Runs a wait; when it lasts, it is time-lapsed in the video to about `seconds`. */
async function fast(fn, seconds = 0.8) {
  const start = await clock();
  sparse = 0.2;
  try { return await fn(); } finally {
    sparse = 0;
    const stop = await clock();
    if (open && stop - start > seconds + 0.6) (open.fast ??= []).push({ start, end: stop, speed: (stop - start) / seconds });
  }
}
async function end(holdMs = 1200, { lines = [] } = {}) {
  await auditText(`${open.id} (end)`);
  await page.waitForTimeout(holdMs);
  // Long enough for the narration (0.4 s in, 0.45 s between lines, 0.6 s of air after).
  const need = 0.4 + [open.id, ...lines].reduce((sum, k) => sum + speech(k), 0) + 0.45 * lines.length + 0.6;
  const fastSaved = (open.fast ?? []).reduce((sum, f) => sum + (f.end - f.start) * (1 - 1 / f.speed), 0);
  const left = need - ((await clock()) - open.start - fastSaved);
  if (left > 0) await page.waitForTimeout(left * 1000);
  if (lines.length) open.lines = lines;
  open.end = await clock();
  segments.push(open);
  open = null;
}

// ---------------------------------------------------------------- pointer and keyboard

let mouse = { x: VIEW.width * 0.55, y: VIEW.height * 0.6 };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
async function moveTo(x, y, { ms } = {}) {
  const from = { ...mouse };
  const dist = Math.hypot(x - from.x, y - from.y);
  const duration = ms ?? Math.min(700, Math.max(280, dist * 0.75));
  const steps = Math.max(8, Math.round(duration / 16));
  // A slight arc reads more like a hand than a straight line.
  const nx = -(y - from.y) / (dist || 1), ny = (x - from.x) / (dist || 1);
  const bend = Math.min(40, dist * 0.08);
  for (let i = 1; i <= steps; i++) {
    const k = ease(i / steps);
    const arc = Math.sin(Math.PI * k) * bend;
    await page.mouse.move(from.x + (x - from.x) * k + nx * arc, from.y + (y - from.y) * k + ny * arc);
    await page.waitForTimeout(duration / steps);
  }
  mouse = { x, y };
}
async function box(locator) {
  await locator.waitFor({ state: "visible" });
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  const b = await locator.boundingBox();
  if (!b) throw new Error(`no box for ${locator}`);
  return b;
}
async function hover(locator, { dx = 0.5, dy = 0.5, ms } = {}) {
  const b = await box(locator);
  await moveTo(b.x + b.width * dx, b.y + b.height * dy, { ms });
}
async function click(locator, opts = {}) {
  await hover(locator, opts);
  await page.waitForTimeout(140);
  await page.mouse.down();
  await page.waitForTimeout(70);
  await page.mouse.up();
  await page.waitForTimeout(opts.after ?? 350);
}
async function drag(x1, y1, x2, y2, ms = 900, steps = Math.round(ms / 16)) {
  await moveTo(x1, y1);
  await page.waitForTimeout(150);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const k = ease(i / steps);
    await page.mouse.move(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k);
    await page.waitForTimeout(ms / steps);
  }
  mouse = { x: x2, y: y2 };
  await page.waitForTimeout(120);
  await page.mouse.up();
}
async function type(text, delay = 95) {
  for (const ch of text) { await page.keyboard.type(ch); await page.waitForTimeout(delay); }
}
async function key(combo, after = 300) { await page.keyboard.press(combo); await page.waitForTimeout(after); }
// Fonts, images and pending frames painted before a chapter starts.
async function settle(ms = 500) {
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  await page.waitForTimeout(ms);
}
const rail = (name) => page.locator(`.rail-item[aria-label^="${name}"]`).first();
const mod = process.platform === "darwin" ? "Meta" : "Control";

// ---------------------------------------------------------------- the scenario

const playButton = () => page.locator(".editor button", { hasText: /^\W*Play$/ }).first();
const byText = (scope, text) => scope.getByText(new RegExp(`(^|\\s)${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`)).first();
/** The scene editor's playhead to a moment, by a click on the ruler; returns the moment it lands on. */
async function scrubTo(t) {
  const time = page.locator(".editor .timeline-header .time").first();
  const dur = Number((await time.innerText()).match(/\/\s*([\d.]+)s/)?.[1] ?? 0);
  if (!dur) return 0;
  await click(page.locator(".editor .ruler-lane").first(), { dx: Math.min(0.999, Math.max(0, t / dur)), after: 350 });
  return Number((await time.innerText()).match(/([\d.]+)s\s*\//)?.[1] ?? t);
}
/** Points of an element's box (fractions of its width and height). */
const at = async (locator, fx = 0.5, fy = 0.5) => { const b = await box(locator); return { x: b.x + b.width * fx, y: b.y + b.height * fy }; };

await page.goto(APP_URL);
await page.getByText("Open project…").first().waitFor({ timeout: 90000 });
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 88, maxWidth: VIEW.width, maxHeight: VIEW.height, everyNthFrame: 1 });
await page.mouse.move(mouse.x, mouse.y);
await settle(1000);

// 1. Project: open it from the welcome screen (the folder answer comes from the bridge, no dialog
// is drawn) → the dashboard
await begin("project", "The project at a glance");
await page.waitForTimeout(400);
await click(page.getByText("Open project…").first(), { after: 0 });
await fast(() => page.getByText(/No problems/).first().waitFor({ timeout: 90000 }));
await page.waitForTimeout(1200);
for (const name of (demo.projectHover ?? []).slice(0, 4)) {
  await hover(page.getByText(name, { exact: true }).first()).catch(() => {});
  await page.waitForTimeout(250);
}
await click(page.getByRole("button", { name: /^Check$/ }).first(), { after: 700 });
await end(300);

if (want("cast")) {
  // 2. Cast: the characters, one in detail, its look changed live
  await page.locator(".toast button").first().click().catch(() => {});
  await click(rail("Cast"), { after: 0 });
  await fast(() => page.locator(".cast-card-main").first().waitFor(), 0.4);
  await page.waitForFunction(() => [...document.querySelectorAll(".cast-card-main")].every((c) => c.querySelector("img, svg")), null, { timeout: 90000 }).catch(() => {});
  await settle(1000);
  await begin("cast", "The cast");
  const cards = page.locator(".cast-card-main");
  const nCards = await cards.count();
  for (const i of demo.cast.hover ?? []) {
    if (i >= nCards) continue;
    await hover(cards.nth(i), { dy: 0.4 });
    await page.waitForTimeout(250);
  }
  await click(cards.nth(demo.cast.card), { dy: 0.4, after: 0 });
  await fast(() => page.getByRole("button", { name: /Edit Rig/ }).waitFor(), 0.4);
  await page.waitForTimeout(800);
  if (demo.cast.clip) await click(page.getByText(demo.cast.clip, { exact: true }).first(), { after: demo.cast.clipMs ?? 1300 });
  /** The look dialog's preview rebuilds (a "Building" badge shows after a moment): waits for it to start, then to end. */
  async function previewBuilt() {
    await page.waitForFunction(() => /Building/.test([...document.querySelectorAll(".ui-dialog")].pop()?.innerText ?? ""), null, { timeout: 2500, polling: 50 }).catch(() => {});
    await page.waitForFunction(() => {
      const d = [...document.querySelectorAll(".ui-dialog")].pop();
      return d && !/Building/.test(d.innerText) && [...d.querySelectorAll("button")].some((b) => /Rebuild Rig/.test(b.textContent) && !b.disabled);
    }, null, { timeout: 90000, polling: 50 });
  }
  if (demo.cast.look?.length) {
    await click(page.getByRole("button", { name: /Edit Look/ }).first(), { after: 0 });
    const dialog = page.locator(".ui-dialog").last();
    await fast(() => dialog.getByRole("button", { name: /Rebuild Rig/ }).waitFor(), 0.4);
    await fast(previewBuilt, 0.5);
    await page.waitForTimeout(700);
    for (const f of demo.cast.look) {
      // A field of the look form, by its id (the label's "for"): a colour's hex text, a list, or a
      // segmented choice.
      const row = dialog.locator(`.ui-field:has(> label[for="${f.field}"])`).first();
      await row.scrollIntoViewIfNeeded();
      if (f.choice) {
        await click(row.getByRole("radio", { name: f.choice, exact: true }).or(row.getByRole("button", { name: f.choice, exact: true })).first(), { after: 0 });
      } else if (await row.locator("select").count()) {
        const sel = row.locator("select").first();
        await hover(sel);
        await sel.selectOption(f.value);
      } else {
        await click(row.locator(".ui-input input").first(), { dx: 0.4, after: 150 });
        await key(`${mod}+a`, 60);
        await type(f.value, 70);
        await key("Enter", 0);
      }
      // The preview rebuilds in a worker: wait for it before the next change.
      await fast(previewBuilt, 0.5);
      await page.waitForTimeout(f.hold ?? 900);
    }
    await click(dialog.getByRole("button", { name: /Rebuild Rig/ }), { after: 0 });
    await fast(() => page.locator(".ui-dialog").last().waitFor({ state: "detached", timeout: 90000 }).catch(() => {}), 0.6);
    if (await page.locator(".ui-dialog").count()) await click(page.locator(".ui-dialog").last().locator("button.is-primary, button[class*=primary]").last(), { after: 0 });
    await page.waitForTimeout(1200);
  }
  await end(500);
}

if (want("cast") && want("character")) {
  // 3. Character editor: select a bone, pose it, play a clip
  await click(page.getByRole("button", { name: /Edit Rig/ }).first(), { after: 0 });
  await fast(() => page.locator(".editor svg.viewport circle.joint").first().waitFor(), 0.4);
  await settle(1200);
  await begin("character", "Character editor");
  if (demo.character.bone) await click(byText(page.locator(".editor"), demo.character.bone), { after: 600 });
  // Pose: drag the hand of the near arm (the right-most joint at mid height) up and out.
  const joints = await page.locator(".editor svg.viewport circle.joint").evaluateAll((els) =>
    els.map((e) => { const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }));
  const vp = await box(page.locator(".editor svg.viewport"));
  const midJoints = joints.filter((j) => j.y > vp.y + vp.height * 0.3 && j.y < vp.y + vp.height * 0.75);
  if (demo.character.drag && midJoints.length) {
    const hand = midJoints.reduce((a, b) => (b.x > a.x ? b : a), midJoints[0]);
    await drag(hand.x, hand.y, hand.x + (demo.character.drag?.[0] ?? 60), hand.y + (demo.character.drag?.[1] ?? -110), 1100);
    await page.waitForTimeout(900);
  }
  if (demo.character.clip) {
    const clipSelect = page.locator(".editor select").filter({ has: page.locator(`option[value="${demo.character.clip}"]`) }).first();
    await hover(clipSelect);
    await clipSelect.selectOption(demo.character.clip);
    await page.waitForTimeout(600);
  }
  await click(playButton(), { after: demo.character.playMs ?? 2400 });
  await page.keyboard.press("Space");
  await end(300);
}

if (want("sets")) {
  // 4. Sets: the layers, one moved on the stage, the parallax preview
  await click(rail("Sets"), { after: 0 });
  await fast(() => page.locator(".sets-card-main").first().waitFor(), 0.4);
  await page.locator(".sets-card-main").nth(demo.sets.card ?? 0).click();
  await fast(() => page.locator(".sets-stage .ui-stage").first().waitFor(), 0.4);
  await settle(1500);
  await begin("sets", "Sets");
  for (const name of demo.sets.select ?? []) await click(byText(page.locator(".sets-layers, .sets-outline, body"), name), { after: 500 });
  if (demo.sets.move) {
    await click(byText(page.locator("body"), demo.sets.move), { after: 600 });
    // Drag it on the stage from the middle of its selection box, then put it back.
    const sel = page.locator(".sets-stage polygon.sets-sel").first();
    const p = (await sel.count()) ? await at(sel) : null;
    if (p) {
      const [dx, dy] = demo.sets.moveBy ?? [-80, 0];
      await drag(p.x, p.y, p.x + dx, p.y + dy, 800);
      await page.waitForTimeout(500);
    }
  }
  await click(page.getByRole("button", { name: /^Preview/ }).first(), { after: 500 });
  await page.keyboard.press(`${mod}+Shift+Space`);
  await page.waitForTimeout(demo.sets.previewMs ?? 3200);
  await page.keyboard.press(`${mod}+Shift+Space`);
  await end(300);
  await page.getByRole("button", { name: /^Preview/ }).first().click();
}

if (want("scenes")) {
  // 5. Scenes: the stage, an actor moved by hand, the action timeline, a strong stretch played
  await click(rail("Scenes"), { after: 0 });
  await fast(() => page.locator(".scenes-card-open").first().waitFor(), 0.4);
  await settle(1500);
  await begin("scenes", "Scenes");
  const sceneCard = page.locator(".scenes-card").filter({ hasText: demo.scene.name }).locator(".scenes-card-open").first();
  await click(sceneCard, { after: 0 });
  await fast(async () => { await playButton().waitFor(); await page.waitForTimeout(1200); }, 0.8);
  await page.waitForTimeout(600);
  if (demo.scene.actor) {
    // Select an actor in the list, nudge it on the stage, then undo.
    await click(byText(page.locator(".editor"), demo.scene.actor), { after: 600 });
    const handle = page.locator(".editor g.stage-selection").first();
    if (await handle.count()) {
      const p = await at(handle);
      await drag(p.x, p.y, p.x + 90, p.y, 700);
      await page.waitForTimeout(450);
      await key(`${mod}+z`, 350);
    }
  }
  if (demo.scene.block) await click(page.locator(".editor").getByText(demo.scene.block).first(), { after: 900 });
  await key("Escape", 200);
  // From the chosen moment: rewind, step there, play.
  await page.locator(".editor button", { hasText: "⏮" }).first().click().catch(() => {});
  if (demo.scene.from) await scrubTo(demo.scene.from);
  await click(playButton(), { after: 0 });
  await page.waitForTimeout((demo.scene.play ?? 8) * 500);
  await auditText("scenes (playing)");
  await page.waitForTimeout((demo.scene.play ?? 8) * 500);
  await page.keyboard.press("Space");
  await end(600);
}

// 6. Animate: on another scene, a gesture and an emotion added to an actor's row at the playhead
// (the row's + list), the gesture's block shortened by its right edge, the choice of emotion made
// in the action's form, then the stretch played. The scene is put back afterwards (undone, outside
// the chapter).
const an = demo.animate;
if (an && want("animate")) {
  await rail("Scenes").click();
  await page.locator(".scenes-card-open").first().or(playButton()).waitFor();
  if (await page.locator(".scenes-card-open").count()) await page.locator(".scenes-card").filter({ hasText: an.scene }).locator(".scenes-card-open").first().click();
  else await page.locator(".editor select").filter({ has: page.locator("option", { hasText: an.scene }) }).first().selectOption({ label: an.scene });
  await playButton().waitFor();
  await page.waitForFunction((id) => !!document.querySelector(`.editor .scene-row .row-label[title="actor:${id}"]`), an.actor, { timeout: 60000 });
  await page.locator(".editor button", { hasText: "⏮" }).first().click().catch(() => {});
  await page.evaluate(() => document.activeElement?.blur());
  await settle(1500);
  const durAn = Number((await page.locator(".editor .timeline-header .time").first().innerText()).match(/\/\s*([\d.]+)s/)?.[1] ?? 6);
  await begin("animate", "Animate");
  const headAt = await scrubTo(an.at);
  await page.waitForTimeout(400);
  const row = page.locator(".editor .scene-row").filter({ has: page.locator(`.row-label[title="actor:${an.actor}"]`) }).first();
  const add = row.locator("select.add-action");
  const field = (name) => page.locator(".editor .inspector label.field").filter({ has: page.locator("span", { hasText: new RegExp(`^${name}`) }) }).locator("select").first();
  const choose = async (sel, value, after = 800) => { await hover(sel); await page.waitForTimeout(260); await sel.selectOption(value); await page.waitForTimeout(after); };
  // A gesture: a `play` of a clip — the rig's wave by default, any of its clips from the form.
  await choose(add, "play", 900);
  if (an.gesture && (await field("clip").inputValue()) !== an.gesture) await choose(field("clip"), an.gesture, 700);
  // It loops to the end of the scene: its right edge sets how long it lasts.
  const handle = page.locator(".editor .block.selected .block-resize").first();
  if (an.gestureFor && (await handle.count())) {
    // (The lane has no height of its own: its blocks are placed in it.)
    const lane = await row.locator(".lane").evaluate((el) => { const b = el.getBoundingClientRect(); return { x: b.x, width: b.width }; });
    const h = await at(handle);
    await drag(h.x, h.y, lane.x + lane.width * ((headAt + an.gestureFor) / durAn), h.y, 900, 9);
    await page.waitForTimeout(500);
  }
  // An emotion: a `pose` of the face.
  await choose(add, "pose", 900);
  if (an.emotion && (await field("value").inputValue()) !== an.emotion) await choose(field("value"), an.emotion, 800);
  else { await hover(field("value")); await page.waitForTimeout(700); }
  await auditText("animate (edited)");
  // Back a little, and play it.
  await key("Escape", 150);
  await page.evaluate(() => document.activeElement?.blur());
  await scrubTo(an.from ?? Math.max(0, an.at - 0.8));
  await page.waitForTimeout(300);
  await click(playButton(), { after: 0 });
  await page.waitForTimeout((an.play ?? 3) * 1000);
  await page.keyboard.press("Space");
  await end(600);
  // The project is left as it was: the edits undone (the app's render is the film as written).
  await page.evaluate(() => document.activeElement?.blur());
  for (let i = 0; i < 6; i++) await key(`${mod}+z`, 150);
  await page.waitForTimeout(800);
}

if (want("sequence")) {
  // 7. Sequence: the episode's shots, played across a cut
  await click(rail("Sequence"), { after: 0 });
  // The list's row (the project, a tab or the title bar may carry the same name).
  const seqRow = page.getByText(demo.sequence.name, { exact: true }).last();
  await seqRow.waitFor();
  await seqRow.click();
  await fast(() => page.locator(".seq-shot").first().waitFor({ timeout: 90000 }), 0.4);
  await page.waitForFunction(() => document.querySelectorAll(".seq-shot img, .seq-shot canvas, .seq-shot svg").length > 0, null, { timeout: 60000 }).catch(() => {});
  await settle(2000);
  await begin("sequence", "The episode");
  const shots = page.locator(".seq-shot");
  const nShots = await shots.count();
  for (let i = 0; i < Math.min(nShots, demo.sequence.hover ?? 0); i++) await hover(shots.nth(i), { dx: 0.5, ms: 380 });
  await click(shots.nth(Math.min(demo.sequence.cut ?? 1, nShots - 1)), { dx: 0.3, after: 500 });
  // To the chosen cut (↓ goes to the next cut), back a little, and play through it.
  await key("Home", 100);
  for (let i = 0; i < (demo.sequence.cut ?? 1); i++) await key("ArrowDown", 120);
  const fpsSeq = Number((await page.locator("body").innerText()).match(/(\d+) fps/)?.[1] ?? 60);
  for (let i = 0; i < Math.round((fpsSeq * (demo.sequence.before ?? 2)) / 10); i++) await key("Shift+ArrowLeft", 30);
  await page.waitForTimeout(400);
  await page.keyboard.press("Space");
  await page.waitForTimeout((demo.sequence.play ?? 4) * 1000);
  await page.keyboard.press("Space");
  await end(500);
}

if (want("export")) {
  // 8. Export: the episode to MP4 with the real ffmpeg, through the queue to Done
  await click(rail("Export"), { after: 0 });
  await fast(() => page.getByText(/ffmpeg \d/).first().waitFor({ timeout: 30000 }), 0.4);
  await settle(1000);
  await begin("export", "Export");
  const source = page.getByLabel("Scene or sequence to render");
  await hover(source);
  await source.selectOption({ label: (await source.locator("option").allInnerTexts()).find((o) => o.includes(demo.export.source)) });
  await page.waitForTimeout(500);
  await click(page.getByRole("radio", { name: /^MP4/ }).first(), { after: 400 });
  if (demo.export.size && demo.export.size !== "document") {
    const size = page.getByLabel("Size", { exact: true });
    await hover(size);
    await size.selectOption(demo.export.size);
    await page.waitForTimeout(500);
  }
  for (const [label, value] of [["From (seconds)", demo.export.from], ["To (seconds)", demo.export.to]]) {
    if (value == null) continue;
    const field = page.getByLabel(label);
    await click(field, { dx: 0.6, after: 150 });
    await key(`${mod}+a`, 80);
    await type(String(value), 120);
    await key("Enter", 300);
  }
  await page.waitForTimeout(400);
  await click(page.getByRole("button", { name: /^Render$/ }), { after: 0 });
  // The render runs as fast as the machine renders: its middle is time-lapsed in the video.
  await page.waitForTimeout(1600);
  await fast(() => page.waitForFunction(() => /\bDone\b|Failed/.test(document.body.innerText.match(/FINISHED[\s\S]{0,400}/i)?.[0] ?? ""), null, { timeout: 900000 }), 2.5);
  await auditText("export (rendered)");
  await page.waitForTimeout(1200);
  await moveTo(VIEW.width * 0.8, VIEW.height * 0.33);
  await end(800);
}

await cdp.send("Page.stopScreencast");
while (pending) await new Promise((r) => setTimeout(r, 50));

// A poster: the scene editor part-way through the scene, without the pointer.
const saveTake = () => writeFileSync(join(TMP, "segments.json"), JSON.stringify({ view: VIEW, frames, segments, problems, audit, bridge: bridgeLog, commands: [...new Set(bridge.calls)] }, null, 2));
saveTake();
await rail("Scenes").click();
await page.locator(".scenes-card-open").first().or(playButton()).waitFor();
const posterScene = demo.poster?.scene ?? demo.scene.name;
if (await page.locator(".scenes-card-open").count()) await page.locator(".scenes-card").filter({ hasText: posterScene }).locator(".scenes-card-open").first().click();
else {
  const picker = page.locator(".editor select").filter({ has: page.locator("option", { hasText: posterScene }) }).first();
  if (await picker.count()) await picker.selectOption({ label: posterScene });
}
await playButton().waitFor();
await page.locator(".editor button", { hasText: "⏮" }).first().click().catch(() => {});
await settle(800);
await playButton().click();
await page.waitForTimeout((demo.poster?.at ?? 6) * 1000);
await page.keyboard.press("Space");
await page.mouse.move(VIEW.width - 2, VIEW.height - 2);
await page.evaluate(() => document.getElementById("demo-cursor")?.remove());
// The render's "Rendered …" toast is not part of the poster.
for (const close of await page.locator(".ui-toast-close").all()) await close.click().catch(() => {});
await settle(600);
await page.screenshot({ path: join(TMP, "poster.png") });
await auditText("poster");

// Keep the app's render (the film part of the video, when demo.json says "app-render").
const renders = join(PROJECT, "renders");
const made = existsSync(renders) ? execFileSync("ls", ["-t", renders]).toString().split("\n").filter((f) => f.endsWith(".mp4")) : [];
if (made[0]) copyFileSync(join(renders, made[0]), join(TMP, "app-render.mp4"));

saveTake();
const leaks = audit.filter((a) => a.hits.length);
console.log(leaks.length ? `[rec] AUDIT FAILED: ${JSON.stringify(leaks)}` : `[rec] audit: ${audit.length} checks, no machine paths or names on screen`);
if (leaks.length) process.exitCode = 2;
console.log(`[rec] ${frames.length} frames, ${segments.length} chapters, app render: ${made[0] ?? "none"} -> ${TMP}`);
if (problems.length) console.log(`[rec] ${problems.length} console problems (see segments.json)`);
await browser.close();
