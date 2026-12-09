// Opens the project in the app's browser build the way a user would ("Import archive…" with
// out/the-queue.animestudio), reads the Project page's validation, and screenshots every workspace:
// Project, Cast, a Character, Sets (the city open), each scene in the scene editor, the Sequence.
//
//   1. the dev server:  DEMO_PORT=1432 DEMO_VITE_CACHE=<tmp> pnpm --dir apps/desktop exec vite --config ../../examples/desktop-demo/vite.demo.config.mjs
//   2. node examples/desktop-demo/story/app-check.mjs            (APP_URL=… to change; SHOTS=<dir> for the screenshots)
//
// Uses playwright-core (an apps/desktop dev dependency) with the system Chrome, headless.
// Exit code 1 when the validation is not "No problems", a step fails or the page logs errors.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(HERE, "../../../apps/desktop/package.json"));
const { chromium } = require("playwright-core");
const URL = process.env.APP_URL ?? "http://localhost:1432/";
const SHOTS = process.env.SHOTS ?? join(HERE, "out/app");
const ARCHIVE = join(HERE, "out/the-queue.animestudio");
const SCENES = ["1 Late", "2 The queue", "3 No stop", "4 Occupied", "5 Torn", "6 Left behind"];
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => d.dismiss());
const rail = (n) => page.locator(`.rail-item[aria-label^="${n}"]`).first().click();
const text = async (sel = "body") => (await page.locator(sel).first().innerText()).replace(/\s+/g, " ");
let n = 0, failed = false;
async function step(name, fn) {
  console.log(`== ${name}`);
  try {
    await fn();
  } catch (e) {
    failed = true;
    console.log(`   FAILED: ${e.message.split("\n")[0]}`);
  }
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(SHOTS, `${String(++n).padStart(2, "0")}-${name.replace(/[^a-z0-9]+/gi, "-")}.png`) });
  for (const t of await page.locator(".toast").allInnerTexts().catch(() => [])) console.log(`   [toast] ${t.replace(/\s+/g, " ").slice(0, 200)}`);
}

await step("import-archive", async () => {
  await page.goto(URL);
  await page.getByText("Import archive").waitFor();
  const chooser = page.waitForEvent("filechooser");
  await page.getByText("Import archive").click();
  await (await chooser).setFiles(ARCHIVE);
  await page.waitForSelector(".rail", { timeout: 30000 });
  await page.waitForTimeout(2500);
  console.log(`   ${(await text(".titlebar")).slice(0, 120)}`);
});
await step("project", async () => {
  await rail("Project");
  await page.waitForTimeout(3000);
  const body = await text("body");
  const v = body.match(/No problems|\d+ problems?/)?.[0];
  console.log(`   validation: ${v ?? "(not found)"}`);
  if (v !== "No problems") failed = true;
});
await step("cast", async () => {
  await rail("Cast");
  await page.waitForTimeout(2500);
  console.log(`   cast: ${(await page.locator(".cast-card").allInnerTexts()).map((t) => t.split("\n")[0]).join(", ")}`);
});
await step("character-leo", async () => {
  await rail("Character");
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: /Leo/ }).first().click();
  await page.waitForTimeout(5000);
});
await step("sets-main-street", async () => {
  await rail("Sets");
  await page.waitForTimeout(1000);
  await page.locator(".sets-card-main").first().click();
  await page.waitForTimeout(3000);
});
// Each scene: picked in the scene editor's own scene menu, the playhead put at a telling moment
// (clicked on the timeline's ruler).
const MOMENTS = [2.6, 4.9, 2.4, 3.0, 3.2, 3.6];
for (const [i, name] of SCENES.entries()) {
  await step(`scene-${name}`, async () => {
    if (i === 0) {
      await rail("Scenes");
      await page.waitForTimeout(1200);
      await page.locator(".scenes-card-open").first().click();
    } else await page.locator("select").filter({ hasText: SCENES[0] }).first().selectOption({ label: name });
    await page.waitForTimeout(4000);
    const zero = page.getByText("0s", { exact: true }).first();
    const one = page.getByText("1s", { exact: true }).first();
    const [a, b] = [await zero.boundingBox(), await one.boundingBox()];
    if (a && b) await page.mouse.click(a.x - 3 + (b.x - a.x) * MOMENTS[i], a.y + a.height / 2);
    await page.waitForTimeout(1500);
    console.log(`   ${(await text(".editor, body")).match(/\d+[.,]\d+s \/ [\d.,]+s/)?.[0] ?? ""}`);
  });
}
await step("sequence", async () => {
  await rail("Sequence");
  await page.waitForTimeout(1000);
  await page.getByText("The Queue", { exact: true }).last().click();
  await page.waitForTimeout(5000);
  console.log(`   shots: ${await page.locator(".seq-shot").count()}`);
});
console.log(`page errors: ${errors.length}${errors.length ? `\n  ${errors.slice(0, 10).join("\n  ")}` : ""}`);
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
