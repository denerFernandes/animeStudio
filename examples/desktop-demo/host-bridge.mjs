// A desktop host for recording: the app's UI runs in Chrome, and the native commands its Tauri host
// calls (apps/desktop/src/host/tauri.ts → `invoke`) are served here, in Node, with the same
// semantics as the Rust side (apps/desktop/src-tauri/src/{fs,archive,render,appdata}.rs): real
// files, real .animestudio archives (zip) and the real ffmpeg with the arguments the app builds.
//
// installHostBridge(page, options) must run before the app's first page load. It defines
// window.__TAURI_INTERNALS__ (so the app picks its Tauri host), routes `invoke` through
// page.exposeBinding, and answers the dialog plugin with preset paths, drawing no dialog.
//
// The page only ever sees a virtual root (default "/Projects"), mapped here to a real folder, so
// no path of the recording machine appears on screen; ffmpeg is reported without its location.

import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { promises as fsp, existsSync, statSync } from "node:fs";
import { dirname, join, resolve, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(resolve(here, "../../apps/desktop/package.json"));
const { zipSync, unzipSync } = require("fflate");

const MANIFEST = "project.animestudio.json";
const EXCLUDED = new Set(["renders", ".animestudio"]);

// The page's virtual root and the real folder behind it (set by installHostBridge).
const root = { virtual: "/Projects", real: "" };
/** Absolute, "/"-separated paths only (fs.rs `native`), inside the virtual root. */
function native(p) {
  if (typeof p !== "string" || !p.startsWith("/")) throw `Not an absolute path: ${p}`;
  if (p.split("/").includes("..")) throw `Not a plain path: ${p}`;
  if (p !== root.virtual && !p.startsWith(`${root.virtual}/`)) throw `Outside the projects folder: ${p}`;
  return join(root.real, p.slice(root.virtual.length)).split("/").join(sep);
}
/** A real path back to the page's virtual one. */
const slash = (p) => {
  const rel = relative(root.real, p).split(sep).join("/");
  return rel ? `${root.virtual}/${rel}` : root.virtual;
};
// Errors name the page's (virtual) path, never the real one.
function describe(p, e) {
  if (e?.code === "ENOENT") return `${p}: not found`;
  if (e?.code === "EACCES" || e?.code === "EPERM") return `${p}: permission denied`;
  return `${p}: ${e?.code ?? "error"}`;
}
/** Temp file + rename, parent folders created (fs.rs `write_atomic`). */
async function writeAtomic(p, bytes) {
  await fsp.mkdir(dirname(p), { recursive: true });
  const tmp = join(dirname(p), `.${Math.random().toString(36).slice(2)}.tmp`);
  await fsp.writeFile(tmp, bytes);
  await fsp.rename(tmp, p);
}
async function collect(root, dir, out) {
  for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (dir === root && EXCLUDED.has(e.name)) continue;
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) await collect(root, full, out);
    else if (e.isFile()) out.push(full);
  }
}
const ffmpegVersion = (bin) => {
  try {
    const first = execFileSync(bin, ["-version"], { stdio: ["ignore", "pipe", "ignore"] }).toString().split("\n")[0];
    return first.startsWith("ffmpeg version ") ? first.slice(15).split(/\s+/)[0] : null;
  } catch {
    return null;
  }
};
function detectFfmpeg(path) {
  const list = path ? [path] : [...(process.env.PATH ?? "").split(":").map((d) => join(d, "ffmpeg")), "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg"];
  for (const p of list) {
    if (p && existsSync(p) && statSync(p).isFile()) {
      const version = ffmpegVersion(p);
      if (version) return { found: true, bin: p, version };
    }
  }
  return { found: false };
}

/**
 * @param {import("playwright-core").Page} page
 * @param {{ realRoot: string, virtualRoot?: string, pickFolder?: () => string|null, pickSave?: (o: any) => string|null, pickFile?: (o: any) => string[]|null,
 *           answer?: (message: string) => boolean, log?: (s: string) => void }} o
 */
export async function installHostBridge(page, o = {}) {
  if (!o.realRoot) throw new Error("installHostBridge needs realRoot");
  root.real = resolve(o.realRoot);
  root.virtual = o.virtualRoot ?? "/Projects";
  const log = o.log ?? (() => {});
  const settings = { value: null };
  let recent = [];
  const jobs = new Map();
  const finished = new Set();
  let nextJob = 0;
  const calls = [];

  const commands = {
    // fs.rs
    fs_read_text: async ({ path }) => fsp.readFile(native(path), "utf8").catch((e) => { throw describe(path, e); }),
    fs_write_text: async ({ path, text }) => writeAtomic(native(path), text),
    fs_read_bytes: async ({ path }) => ({ __bytes: (await fsp.readFile(native(path)).catch((e) => { throw describe(path, e); })).toString("base64") }),
    fs_write_bytes: async (body, headers) => writeAtomic(native(decodeURIComponent(headers["x-path"])), body),
    fs_list: async ({ dir }) => {
      const out = [];
      for (const e of await fsp.readdir(native(dir), { withFileTypes: true }).catch((err) => { throw describe(dir, err); })) {
        const st = await fsp.stat(join(native(dir), e.name)).catch(() => null);
        if (!st) continue;
        out.push({ name: e.name, dir: st.isDirectory(), size: st.isDirectory() ? 0 : st.size, modified: Math.floor(st.mtimeMs) });
      }
      return out;
    },
    fs_exists: async ({ path }) => existsSync(native(path)),
    fs_mkdir: async ({ path }) => { await fsp.mkdir(native(path), { recursive: true }); },
    fs_remove: async ({ path }) => { await fsp.rm(native(path), { recursive: true, force: true }); },
    fs_rename: async ({ from, to }) => { await fsp.mkdir(dirname(native(to)), { recursive: true }); await fsp.rename(native(from), native(to)); },
    fs_copy: async ({ from, to }) => { await fsp.cp(native(from), native(to), { recursive: true }); },

    // archive.rs
    archive_export: async ({ projectDir, archivePath }) => {
      const dir = native(projectDir);
      if (!existsSync(join(dir, MANIFEST))) throw `Not a project folder (${MANIFEST} not found): ${projectDir}`;
      const files = [];
      await collect(dir, dir, files);
      const entries = {};
      for (const f of files) entries[relative(dir, f).split(sep).join("/")] = new Uint8Array(await fsp.readFile(f));
      await writeAtomic(native(archivePath), zipSync(entries, { level: 6 }));
    },
    archive_import: async ({ archivePath, intoDir }) => {
      const into = native(intoDir);
      const entries = unzipSync(new Uint8Array(await fsp.readFile(native(archivePath))));
      for (const name of Object.keys(entries)) {
        const target = resolve(into, name);
        if (isAbsolute(name) || !target.startsWith(into + sep)) throw `The archive contains an unsafe path (${name}); it was not imported.`;
      }
      if (existsSync(into) && (await fsp.readdir(into)).length) throw `The folder is not empty: ${intoDir}`;
      for (const [name, bytes] of Object.entries(entries)) {
        if (name.endsWith("/")) await fsp.mkdir(resolve(into, name), { recursive: true });
        else await writeAtomic(resolve(into, name), bytes);
      }
      if (existsSync(join(into, MANIFEST))) return slash(into);
      const subs = (await fsp.readdir(into)).filter((d) => existsSync(join(into, d, MANIFEST)));
      if (subs.length === 1) return slash(join(into, subs[0]));
      throw `The archive holds no project (${MANIFEST} not found).`;
    },

    // appdata.rs (kept in memory for the take)
    app_recent: async () => recent,
    app_set_recent: async ({ list }) => { recent = list; },
    app_settings: async () => settings.value,
    app_set_settings: async ({ settings: s }) => { settings.value = s; },
    app_set_title: async () => {},
    app_reveal: async () => {},
    app_set_close_guard: async () => {},
    app_quit: async () => {},

    // render.rs
    // The page is told the version only: its location is a path of this machine.
    ffmpeg_detect: async () => { const { found, version } = detectFfmpeg(null); return found ? { found, version } : { found }; },
    render_start: async ({ job }) => {
      const info = detectFfmpeg(null);
      if (!info.found) throw "ffmpeg was not found";
      const args = [...(job.args ?? [])];
      if (args[args.length - 1] !== job.output) throw "The output must be the last argument";
      const inputs = new Set(job.inputs ?? []);
      for (let i = 0; i < args.length; i++) if (args[i] === "-i" && args[i + 1] !== "-" && args[i + 1] !== "pipe:0" && !inputs.has(args[i + 1])) throw `Input not declared by the job: ${args[i + 1]}`;
      // The output and the declared inputs are virtual paths: run ffmpeg on the real ones.
      for (let i = 0; i < args.length; i++) if (args[i] === job.output || inputs.has(args[i])) args[i] = native(args[i]);
      await fsp.mkdir(dirname(native(job.output)), { recursive: true });
      const child = spawn(info.bin, args, { stdio: ["pipe", "ignore", "pipe"] });
      const run = { child, output: native(job.output), log: "", frames: 0 };
      child.stderr.on("data", (d) => { run.log = (run.log + String(d).split(root.real).join(root.virtual)).slice(-4000); });
      run.exit = new Promise((r) => child.on("close", (code) => r(code)));
      child.stdin.on("error", () => {});
      const id = `job-${++nextJob}`;
      jobs.set(id, run);
      log(`[bridge] ffmpeg ${args.join(" ")}`);
      return id;
    },
    render_frame: async (body, headers) => {
      const run = jobs.get(decodeURIComponent(headers["x-job"]));
      if (!run) throw "No such render job";
      run.frames++;
      if (!run.child.stdin.write(body)) await new Promise((r) => run.child.stdin.once("drain", r));
    },
    render_finish: async ({ job }) => {
      const run = jobs.get(job);
      if (!run) throw "No such render job";
      jobs.delete(job);
      run.child.stdin.end();
      const code = await run.exit;
      if (code !== 0) { await fsp.rm(run.output, { force: true }); throw run.log.trim() || `ffmpeg exited with ${code}`; }
      finished.add(run.output);
      log(`[bridge] wrote ${run.output} (${run.frames} frames)`);
      return { path: slash(run.output) };
    },
    render_cancel: async ({ job }) => {
      const run = jobs.get(job);
      if (!run) return;
      jobs.delete(job);
      run.child.kill("SIGKILL");
      await run.exit;
      await fsp.rm(run.output, { force: true });
    },
    render_open: async () => {},

    // The dialog plugin: preset answers, no native windows.
    "plugin:dialog|open": async ({ options }) => (options?.directory ? (o.pickFolder?.(options) ?? null) : (o.pickFile?.(options) ?? null)),
    "plugin:dialog|save": async ({ options }) => o.pickSave?.(options) ?? null,
    "plugin:dialog|message": async ({ message, buttons }) => {
      const yes = o.answer ? o.answer(message) : true;
      if (buttons === "YesNo") return yes ? "Yes" : "No";
      if (buttons === "OkCancel") return yes ? "Ok" : "Cancel";
      if (buttons?.OkCancelCustom) return yes ? buttons.OkCancelCustom[0] : buttons.OkCancelCustom[1];
      if (buttons?.OkCustom) return buttons.OkCustom;
      return "Ok";
    },
    // Events (menu, close-requested) never fire here.
    "plugin:event|listen": async () => Math.floor(Math.random() * 1e9),
    "plugin:event|unlisten": async () => {},
    "plugin:event|emit": async () => {},
  };

  await page.exposeBinding("__demoInvoke", async (_src, cmd, args, headers) => {
    const fn = commands[cmd];
    calls.push(cmd);
    if (!fn) { log(`[bridge] unknown command ${cmd}`); throw new Error(`Unknown command ${cmd}`); }
    try {
      const body = args && typeof args === "object" && "__bytes" in args ? Buffer.from(args.__bytes, "base64") : args ?? {};
      const out = await fn(body, headers ?? {});
      return out === undefined ? null : out;
    } catch (e) {
      // Tauri rejects with the command's error string.
      return { __error: typeof e === "string" ? e : (e?.message ?? String(e)) };
    }
  });

  await page.addInitScript(() => {
    const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
    const fromB64 = (s) => { const bin = atob(s); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8.buffer; };
    const callbacks = new Map();
    let nextId = 1;
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
      transformCallback(cb, once) {
        const id = nextId++;
        callbacks.set(id, (v) => { if (once) callbacks.delete(id); return cb?.(v); });
        return id;
      },
      unregisterCallback(id) { callbacks.delete(id); },
      convertFileSrc(path) { return path; },
      async invoke(cmd, args, options) {
        let payload = args ?? {};
        if (payload instanceof Uint8Array) payload = { __bytes: b64(payload) };
        else if (payload instanceof ArrayBuffer) payload = { __bytes: b64(new Uint8Array(payload)) };
        const out = await window.__demoInvoke(cmd, payload, options?.headers ?? {});
        if (out && typeof out === "object" && "__error" in out) throw out.__error;
        if (out && typeof out === "object" && "__bytes" in out) return fromB64(out.__bytes);
        return out;
      },
    };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  });

  return { calls, jobs };
}
