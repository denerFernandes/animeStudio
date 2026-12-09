import { zipSync } from "fflate";
import { create } from "zustand";
import { type Evaluable, type ProjectSource, loadEvaluable } from "../../engine/load";
import { loadClipAudio } from "../../engine/audio";
import { encodeWav, mixClips } from "../../engine/mix";
import type { Host } from "../../host";
import { basename, dirname, join } from "../../host/path";
import { type ExportSettings, FORMATS, type RenderPlan, argsFor, frameTime, pngFrameName, progress } from "./plan";
import { HrefInliner, Rasterizer } from "./raster";

/**
 * The render queue: jobs wait in order and run one at a time, outside React (an async loop the
 * components only watch through the store). A job evaluates its frames with the engine,
 * rasterises them in the webview and streams them in order to the host — ffmpeg for videos (the
 * next frame is drawn while the previous one is being written: ffmpeg's pipe is the back-pressure),
 * PNG files for frames. The audio mix is written first, as a WAV the encoder muxes in.
 */

export type JobStatus = "queued" | "preparing" | "rendering" | "encoding" | "done" | "failed" | "cancelled";

export interface QueuedRender {
  id: string;
  /** What is rendered: the scene's or sequence's name and its project file. */
  title: string;
  file: string;
  settings: ExportSettings;
  plan: RenderPlan;
  /** Where ffmpeg is (Settings; empty: found automatically). */
  ffmpegPath: string;
  status: JobStatus;
  done: number;
  total: number;
  /** Frames per second lately, and seconds left. */
  fps: number;
  eta: number | null;
  queuedAt: number;
  startedAt?: number;
  finishedAt?: number;
  /** ffmpeg's or the engine's message when it failed. */
  error?: string;
  /** Things to know about the result (audio files that could not be decoded, images not found…). */
  warnings: string[];
  /** An object URL of the latest frame drawn. */
  preview?: string;
  /** The audio was written (muxed, or audio.wav next to PNG frames). */
  audio: boolean;
}

interface QueueState {
  jobs: QueuedRender[];
}

export const useRenderQueue = create<QueueState>(() => ({ jobs: [] }));

const patch = (id: string, p: Partial<QueuedRender>) => useRenderQueue.setState((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...p } : j)) }));
const job = (id: string) => useRenderQueue.getState().jobs.find((j) => j.id === id);

/** What a job needs from the app at the moment it runs (the project store, the host). */
export interface RenderContext {
  host: Host;
  /** The project's documents as they are now (open ones with their unsaved edits). */
  source(): ProjectSource | null;
  /** Called when a job ends (to toast). */
  onEnd?(job: QueuedRender): void;
}

let context: RenderContext | null = null;
let running: string | null = null;
const cancelled = new Set<string>();
let nextId = 0;

/** Sets what the queue renders with (once, when the export workspace module loads). */
export function setRenderContext(c: RenderContext): void {
  context = c;
}

/** Adds a render to the queue (it starts when the ones before it are done). */
export function enqueue(o: { title: string; file: string; settings: ExportSettings; plan: RenderPlan; ffmpegPath: string }): string {
  const id = `r${++nextId}`;
  const item: QueuedRender = { id, ...o, status: "queued", done: 0, total: o.plan.frames, fps: 0, eta: null, queuedAt: Date.now(), warnings: [], audio: false };
  useRenderQueue.setState((s) => ({ jobs: [...s.jobs, item] }));
  void pump();
  return id;
}

/** Stops a running render (its partial output is removed) or takes a waiting one off the queue. */
export function cancelRender(id: string): void {
  const j = job(id);
  if (!j) return;
  if (j.status === "queued") patch(id, { status: "cancelled", finishedAt: Date.now() });
  else if (j.status === "preparing" || j.status === "rendering" || j.status === "encoding") cancelled.add(id);
}

/** Removes a finished job from the history. */
export function removeRender(id: string): void {
  const j = job(id);
  if (!j || j.id === running) return;
  if (j.preview) URL.revokeObjectURL(j.preview);
  useRenderQueue.setState((s) => ({ jobs: s.jobs.filter((x) => x.id !== id) }));
}

/** Clears the finished, failed and cancelled jobs. */
export function clearFinished(): void {
  for (const j of useRenderQueue.getState().jobs) if (j.status === "done" || j.status === "failed" || j.status === "cancelled") removeRender(j.id);
}

/** Runs the next queued job when none is running. */
async function pump(): Promise<void> {
  if (running || !context) return;
  const next = useRenderQueue.getState().jobs.find((j) => j.status === "queued");
  if (!next) return;
  running = next.id;
  try {
    await runJob(next, context);
  } finally {
    running = null;
    cancelled.delete(next.id);
    const done = job(next.id);
    if (done) context.onEnd?.(done);
    void pump();
  }
}

class Cancelled extends Error {}

/** Triggers a browser download (the memory host's PNG frames). */
function download(name: string, bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function runJob(j: QueuedRender, ctx: RenderContext): Promise<void> {
  const { host } = ctx;
  const plan = j.plan;
  const check = () => {
    if (cancelled.has(j.id)) throw new Cancelled();
  };
  let encoderJob: string | null = null;
  let tempWav: string | null = null;
  const warnings: string[] = [];
  patch(j.id, { status: "preparing", startedAt: Date.now() });
  try {
    const src = ctx.source();
    if (!src) throw new Error("No project is open.");
    let ev: Evaluable;
    try {
      ev = await loadEvaluable(src, j.file);
    } catch (e) {
      throw new Error(`Cannot load ${j.file}: ${e instanceof Error ? e.message : String(e)}`);
    }
    warnings.push(...ev.warnings);
    check();

    // Audio first: it is quick, and an unreadable file is better known before the frames.
    let wav: Uint8Array | null = null;
    if (plan.audio && ev.audio.length) {
      const { files, problems } = await loadClipAudio(host, ev.audio.map((a) => a.src), src.revision);
      warnings.push(...problems);
      wav = encodeWav(mixClips(ev.audio, files, plan.frames / plan.fps, plan.from));
    }
    check();

    if (typeof document !== "undefined" && document.fonts) await document.fonts.ready;
    const inliner = new HrefInliner(host, [dirname(join(src.dir, j.file)), join(src.dir, "scenes"), join(src.dir, "sets"), src.dir]);
    const raster = new Rasterizer(plan.width, plan.height, inliner);
    const png = plan.format === "png";

    if (png) {
      // A replaced folder is emptied first, so no frames of an older, longer render remain.
      await host.remove(plan.output);
      await host.mkdir(plan.output);
      if (wav) await host.writeBytes(join(plan.output, "audio.wav"), wav);
    } else {
      if (wav) {
        tempWav = join(src.dir, ".animestudio", "render", `${basename(plan.output).replace(/[^\w.-]+/g, "_")}-${j.id}.wav`);
        await host.writeBytes(tempWav, wav);
      }
      encoderJob = await host.renderStart({
        output: plan.output,
        width: plan.width,
        height: plan.height,
        fps: plan.fps,
        args: argsFor(plan, tempWav ?? undefined),
        inputs: tempWav ? [tempWav] : [],
        ffmpeg: j.ffmpegPath || undefined,
      });
    }
    patch(j.id, { status: "rendering", audio: !!wav });

    const doneAt: number[] = [];
    let lastPreview = 0;
    let pending: Promise<void> | null = null;
    for (let i = 0; i < plan.frames; i++) {
      check();
      const frame = ev.frameAt(frameTime(plan, i));
      const bytes = await raster.png(frame, plan.transparent);
      // The previous frame's write overlaps this frame's drawing; wait for it before the next one.
      if (pending) await pending;
      check();
      pending = png ? host.writeBytes(join(plan.output, pngFrameName(i, plan.frames)), bytes) : host.renderFrame(encoderJob!, bytes);
      // Awaited on the next round; a failure must not count as unhandled meanwhile.
      pending.catch(() => {});
      doneAt.push(performance.now());
      const now = performance.now();
      if (now - lastPreview > 250 || i === plan.frames - 1) {
        lastPreview = now;
        const old = job(j.id)?.preview;
        const preview = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/png" }));
        const p = progress(doneAt, plan.frames);
        patch(j.id, { done: i + 1, fps: p.fps, eta: p.eta, preview });
        if (old) URL.revokeObjectURL(old);
      } else if (i % 4 === 0) {
        const p = progress(doneAt, plan.frames);
        patch(j.id, { done: i + 1, fps: p.fps, eta: p.eta });
      }
    }
    if (pending) await pending;
    check();
    patch(j.id, { done: plan.frames, eta: 0 });
    if (inliner.missing.size) warnings.push(`Images not found (drawn empty): ${[...inliner.missing].slice(0, 4).join(", ")}${inliner.missing.size > 4 ? "…" : ""}`);

    if (png) {
      if (host.kind === "memory") {
        // The browser keeps the frames in memory only: hand them over as a zip.
        const entries: Record<string, Uint8Array> = {};
        for (const e of await host.list(plan.output)) if (!e.dir) entries[e.name] = await host.readBytes(join(plan.output, e.name));
        download(`${basename(plan.output)}.zip`, zipSync(entries, { level: 0 }));
      }
    } else {
      patch(j.id, { status: "encoding" });
      const id = encoderJob!;
      encoderJob = null;
      await host.renderFinish(id);
    }
    patch(j.id, { status: "done", finishedAt: Date.now(), warnings });
  } catch (e) {
    if (encoderJob) await host.renderCancel(encoderJob).catch(() => {});
    if (e instanceof Cancelled) {
      if (plan.format === "png") await host.remove(plan.output).catch(() => {});
      patch(j.id, { status: "cancelled", finishedAt: Date.now(), warnings });
    } else patch(j.id, { status: "failed", finishedAt: Date.now(), error: e instanceof Error ? e.message : String(e), warnings });
  } finally {
    if (tempWav) await host.remove(tempWav).catch(() => {});
  }
}

/** A human summary of a plan: "1920 × 1080 · 60 fps · 600 frames · MP4 · H.264". */
export const planSummary = (p: RenderPlan): string => `${p.width} × ${p.height} · ${Number(p.fps.toFixed(3))} fps · ${p.frames} frame${p.frames === 1 ? "" : "s"} · ${FORMATS[p.format].label}`;
