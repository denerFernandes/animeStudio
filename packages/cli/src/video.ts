import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { loadEvaluable } from "./doctor";
import { mixAudio, writeWav } from "./mix";
import type { WorkerData, WorkerMessage, WorkerRequest } from "./render-worker";

/**
 * Video export without a browser: worker threads evaluate frames and rasterise them with resvg,
 * the main thread puts them back in order and streams raw pixels into ffmpeg, together with the
 * audio mixed by `mixAudio`. Frames are pure functions of time, so there are no torn or stale
 * captures and the same document always gives the same pixels.
 */

/** mp4 (H.264), webm (VP9, alpha with `transparent`), mov (ProRes; 4444 with alpha), gif, png (a folder of frames). */
export const VIDEO_FORMATS = ["mp4", "webm", "mov", "gif", "png"] as const;
export type VideoFormat = (typeof VIDEO_FORMATS)[number];

export interface RenderVideoOptions {
  /** Output file, or a folder for `png`. */
  out: string;
  /** Default: from the extension of `out` (a path with no extension → png frames). */
  format?: VideoFormat;
  /** Timeline range in seconds. Default: the whole document. */
  from?: number;
  to?: number;
  /** Frames per second. Default: the document's. Any rate works: frames are sampled in time. */
  fps?: number;
  /** Output size. Default: the document's; one side alone keeps the aspect ratio. */
  width?: number;
  height?: number;
  /** Worker threads. Default: CPU cores − 1 (at most 8). */
  workers?: number;
  /** Quality for mp4 (default 16) and webm (default 28): lower is better and bigger. */
  crf?: number;
  /** Leave out the scene's background colour (webm, mov, gif and png keep the alpha). */
  transparent?: boolean;
  /** No audio track. */
  mute?: boolean;
  /** Extra font files or folders (searched before the system fonts). */
  fonts?: string[];
  onProgress?: (done: number, total: number) => void;
  onWarning?: (message: string) => void;
}

export interface RenderVideoResult {
  out: string;
  format: VideoFormat;
  frames: number;
  fps: number;
  width: number;
  height: number;
  /** Length of the output (s). */
  duration: number;
  /** Whether an audio track (or audio.wav next to png frames) was written. */
  audio: boolean;
  /** Wall-clock time of the export (s). */
  elapsed: number;
}

export function videoFormat(out: string, format?: string): VideoFormat {
  const f = (format ?? (extname(out).slice(1).toLowerCase() || "png")) as VideoFormat;
  if (!(VIDEO_FORMATS as readonly string[]).includes(f)) throw new Error(`unknown video format "${f}" (one of ${VIDEO_FORMATS.join(", ")})`);
  return f;
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** The ffmpeg arguments that encode raw RGBA frames (and an optional WAV) into `format`. */
export function ffmpegArgs(o: { format: Exclude<VideoFormat, "png">; width: number; height: number; fps: number; out: string; wav?: string; crf?: number; transparent?: boolean }): string[] {
  const input = ["-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${o.width}x${o.height}`, "-framerate", String(o.fps), "-i", "-"];
  const audioIn = o.wav && o.format !== "gif" ? ["-i", o.wav] : [];
  const map = audioIn.length ? ["-map", "0:v", "-map", "1:a"] : [];
  const tail = ["-y", o.out];
  switch (o.format) {
    case "mp4":
      return ["-v", "error", ...input, ...audioIn, ...map, "-c:v", "libx264", "-preset", "medium", "-crf", String(o.crf ?? 16), "-pix_fmt", "yuv420p", "-movflags", "+faststart", ...(audioIn.length ? ["-c:a", "aac", "-b:a", "192k"] : []), ...tail];
    case "webm":
      return ["-v", "error", ...input, ...audioIn, ...map, "-c:v", "libvpx-vp9", "-crf", String(o.crf ?? 28), "-b:v", "0", "-row-mt", "1", "-pix_fmt", o.transparent ? "yuva420p" : "yuv420p", ...(o.transparent ? ["-auto-alt-ref", "0"] : []), ...(audioIn.length ? ["-c:a", "libopus", "-b:a", "160k"] : []), ...tail];
    case "mov":
      return ["-v", "error", ...input, ...audioIn, ...map, "-c:v", "prores_ks", "-profile:v", o.transparent ? "4" : "3", "-pix_fmt", o.transparent ? "yuva444p10le" : "yuv422p10le", "-vendor", "apl0", ...(audioIn.length ? ["-c:a", "pcm_s16le"] : []), ...tail];
    case "gif":
      return ["-v", "error", ...input, "-filter_complex", "split[a][b];[a]palettegen=reserve_transparent=1:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:alpha_threshold=128", "-loop", "0", ...tail];
  }
}

/** The worker script, and the Node flags it needs: from source (.ts) it runs through tsx. */
function workerSpec(): { url: URL; execArgv?: string[] } {
  const fromSource = import.meta.url.endsWith(".ts");
  const url = new URL(`./render-worker${fromSource ? ".ts" : ".js"}`, import.meta.url);
  if (!fromSource || process.execArgv.some((a) => /[\\/]tsx[\\/]dist[\\/]/.test(a))) return { url };
  // Started some other way (a test runner): register tsx in the worker.
  const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx/esm")).href;
  return { url, execArgv: [...process.execArgv, "--import", tsx] };
}

/** Renders a scene or sequence file to a video, a GIF or PNG frames. */
export async function renderVideo(file: string, opts: RenderVideoOptions): Promise<RenderVideoResult> {
  const started = Date.now();
  const format = videoFormat(opts.out, opts.format);
  const doc = await loadEvaluable(file);
  const fps = opts.fps ?? doc.fps;
  const from = Math.max(0, opts.from ?? 0);
  const to = Math.min(doc.duration, opts.to ?? doc.duration);
  if (!(to > from)) throw new Error(`nothing to render: from ${from} s to ${to} s`);
  const count = Math.max(1, Math.ceil((to - from) * fps - 1e-6));
  const aspect = doc.height / doc.width;
  let width = opts.width ?? (opts.height ? opts.height / aspect : doc.width);
  let height = opts.height ?? (opts.width ? opts.width * aspect : doc.height);
  // yuv420p needs even sizes.
  if (format === "mp4" || format === "webm") [width, height] = [even(width), even(height)];
  else [width, height] = [Math.round(width), Math.round(height)];

  const tmp = mkdtempSync(join(tmpdir(), "toon-render-"));
  const out = resolve(opts.out);
  let wav: string | undefined;
  try {
    // Audio first: it is quick, and a missing file should fail before minutes of rendering.
    const clips = opts.mute || format === "gif" ? [] : doc.audio;
    if (clips.length) {
      const samples = await mixAudio(clips, count / fps, from);
      wav = format === "png" ? join(out, "audio.wav") : join(tmp, "mix.wav");
      if (format === "png") mkdirSync(out, { recursive: true });
      writeWav(wav, samples);
    }

    const png = format === "png";
    if (png) mkdirSync(out, { recursive: true });
    const ff = png ? undefined : startFfmpeg(ffmpegArgs({ format, width, height, fps, out, wav, crf: opts.crf, transparent: opts.transparent }));

    const n = Math.max(1, Math.min(opts.workers ?? Math.min(8, availableParallelism() - 1), count));
    const workerData: WorkerData = { file: resolve(file), width, height, transparent: !!opts.transparent, png, fonts: opts.fonts ?? [] };
    const spec = workerSpec();
    const workers = Array.from({ length: n }, () => new Worker(spec.url, { workerData, execArgv: spec.execArgv }));
    const warned = new Set<string>();

    try {
      await new Promise<void>((done, fail) => {
        let next = 0; // next frame to hand out
        let written = 0; // next frame to write (in order, for ffmpeg)
        let finished = 0;
        let failed = false;
        const ready = new Map<number, Buffer>();
        const idle: Worker[] = [];
        // Frames held for ordering are bounded, so memory stays flat on long renders.
        const window = n * 4;
        const fail1 = (e: Error) => {
          if (failed) return;
          failed = true;
          fail(e);
        };
        const dispatch = () => {
          while (idle.length && next < count && next < written + window) {
            const w = idle.pop()!;
            w.postMessage({ index: next, time: from + next / fps } satisfies WorkerRequest);
            next++;
          }
        };
        let flushing = false;
        const flush = async () => {
          if (flushing || failed) return;
          flushing = true;
          try {
            while (ready.has(written)) {
              const buf = ready.get(written)!;
              ready.delete(written);
              if (ff && !ff.stdin.write(buf)) await Promise.race([new Promise((r) => ff.stdin.once("drain", r)), ff.dead]);
              written++;
              dispatch();
            }
          } catch (e) {
            fail1(e as Error);
          } finally {
            flushing = false;
          }
          if (ready.has(written)) void flush();
          if (written === count) done();
        };
        ff?.dead.catch((e: unknown) => fail1(e as Error));
        for (const w of workers) {
          w.on("error", (e: unknown) => fail1(e as Error));
          w.on("message", (m: WorkerMessage) => {
            if (m.type === "warn") {
              if (!warned.has(m.message)) opts.onWarning?.(m.message);
              warned.add(m.message);
              return;
            }
            if (m.type === "error") return fail1(new Error(m.index !== undefined ? `frame ${m.index}: ${m.message}` : m.message));
            if (m.type === "frame") {
              const buf = Buffer.from(m.data);
              finished++;
              opts.onProgress?.(finished, count);
              if (png) {
                writeFileSync(join(out, `${String(m.index).padStart(5, "0")}.png`), buf);
                ready.set(m.index, Buffer.alloc(0));
              } else ready.set(m.index, buf);
              void flush();
            }
            idle.push(w);
            dispatch();
          });
        }
      });
    } finally {
      await Promise.all(workers.map((w) => w.terminate()));
    }
    if (ff) await ff.close();
    return { out, format, frames: count, fps, width, height, duration: count / fps, audio: !!wav, elapsed: (Date.now() - started) / 1000 };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** ffmpeg reading frames on stdin; `close()` ends the input and waits for the file, quoting ffmpeg's errors. */
function startFfmpeg(args: string[]) {
  const ff = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "pipe"] });
  let errors = "";
  let spawnError: Error | undefined;
  ff.stderr.on("data", (c: Buffer) => (errors += c));
  const exited = new Promise<number | null>((r) => {
    ff.on("error", (e) => {
      spawnError = e;
      r(null);
    });
    ff.on("close", r);
  });
  // A broken pipe surfaces as the exit error below.
  ff.stdin.on("error", () => {});
  let closing = false;
  const failure = (code: number | null) =>
    spawnError
      ? new Error(`cannot run ffmpeg (${spawnError.message}): install it (macOS: brew install ffmpeg; Debian/Ubuntu: apt install ffmpeg), or export PNG frames to a folder`)
      : new Error(`ffmpeg failed: ${errors.trim() || `exit ${code}`}`);
  /** Rejects as soon as ffmpeg stops before `close()`: a missing binary or a bad argument fails the render at once. */
  const dead = exited.then((code): never => {
    if (!closing || code !== 0) throw failure(code);
    return undefined as never;
  });
  dead.catch(() => {});
  return {
    stdin: ff.stdin,
    dead,
    async close() {
      closing = true;
      ff.stdin.end();
      const code = await exited;
      if (spawnError || code !== 0) throw failure(code);
    },
  };
}
