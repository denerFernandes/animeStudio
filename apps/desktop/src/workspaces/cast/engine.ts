import type { ToonDoc } from "@anime-studio/core";
import type { Host } from "../../host";
import { FOLDERS } from "../../project/paths";
import type { Builder } from "../../project/schema";
import type { ImportedCharacter } from "./imports";
import type { BuildOptions, Look } from "./looks";
import { type EngineRequest, type EngineResponse, MISSING_DOC, type Still } from "./protocol";
import { hashText } from "./render";

/**
 * The cast workspace's access to the engine: kit builds and engine stills run in two workers (one
 * for builds, which take seconds, one for stills, so thumbnails keep coming while a rig builds).
 * Where there is no `Worker` (tests) or it cannot start, requests run in this thread instead.
 *
 * Requests queue per lane. A request with a `tag` replaces a queued (not started) one with the
 * same tag — the look form's live preview only ever waits for its latest look — and the replaced
 * one rejects with {@link Superseded}.
 */

export class Superseded extends Error {
  constructor() {
    super("Superseded by a newer request");
  }
}

interface Job {
  req: EngineRequest;
  tag?: string;
  resolve(v: unknown): void;
  reject(e: Error): void;
}

class Lane {
  private worker: Worker | null = null;
  private failed = false;
  private queue: Job[] = [];
  private running: { id: number; job: Job } | null = null;
  private nextId = 1;

  constructor(private readonly name: string) {}

  run<T>(req: EngineRequest, tag?: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (tag) {
        for (const j of this.queue.filter((q) => q.tag === tag)) j.reject(new Superseded());
        this.queue = this.queue.filter((q) => q.tag !== tag);
      }
      this.queue.push({ req, tag, resolve: resolve as (v: unknown) => void, reject });
      this.pump();
    });
  }

  private start(): Worker | null {
    if (this.worker || this.failed) return this.worker;
    if (typeof Worker === "undefined") {
      this.failed = true;
      return null;
    }
    try {
      this.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: `cast-${this.name}` });
      this.worker.onmessage = (e: MessageEvent<EngineResponse>) => this.done(e.data);
      this.worker.onerror = (e) => {
        // The worker could not load (or crashed): reject what it was doing, go on in this thread.
        e.preventDefault?.();
        this.worker?.terminate();
        this.worker = null;
        this.failed = true;
        const r = this.running;
        this.running = null;
        r?.job.reject(new Error(e.message || "The engine worker stopped"));
        this.pump();
      };
    } catch {
      this.failed = true;
      this.worker = null;
    }
    return this.worker;
  }

  private done(res: EngineResponse) {
    const r = this.running;
    if (!r || r.id !== res.id) return;
    this.running = null;
    if (res.ok) r.job.resolve(res.value);
    else r.job.reject(new Error(res.error));
    this.pump();
  }

  private pump() {
    if (this.running || !this.queue.length) return;
    const job = this.queue.shift()!;
    const worker = this.start();
    if (worker) {
      const id = this.nextId++;
      this.running = { id, job };
      worker.postMessage({ id, req: job.req });
      return;
    }
    // In this thread (tests, or no worker): after the current task, so callers see a promise first.
    const id = this.nextId++;
    this.running = { id, job };
    setTimeout(async () => {
      try {
        const { handleRequest } = await import("./handle");
        this.done({ id, ok: true, value: handleRequest(job.req) });
      } catch (e) {
        this.done({ id, ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }, 0);
  }
}

let lanes: { build: Lane; render: Lane } | null = null;
const lane = () => (lanes ??= { build: new Lane("build"), render: new Lane("render") });

/** Builds a character with a kit builder (in the build worker). `tag`: replaces a queued build with the same tag. */
export function buildInWorker(builder: Builder, name: string, look: Look, options: BuildOptions, tag?: string): Promise<ToonDoc> {
  return lane().build.run<ToonDoc>({ op: "build", builder, name, look, options }, tag);
}

/** Builds a character and draws a still of it in one trip (the look form's live preview). */
export function buildWithStill(builder: Builder, name: string, look: Look, options: BuildOptions, still: Still, tag?: string): Promise<{ doc: ToonDoc; svg: string }> {
  return lane().build.run<{ doc: ToonDoc; svg: string }>({ op: "build", builder, name, look, options, still }, tag);
}

/** A still of a document in a pose (`{ view: "front" }`). */
export function stillInWorker(doc: ToonDoc, still: Still, tag?: string): Promise<string> {
  return lane().render.run<string>({ op: "thumb", doc, ...still }, tag);
}

/** Imports a file as a character (in the build worker); errors carry the validator's problems one per line. */
export function importInWorker(fileName: string, bytes: Uint8Array, name: string): Promise<ImportedCharacter> {
  return lane().build.run<ImportedCharacter>({ op: "import", fileName, bytes, name });
}

/** Thumbnail size (a portrait card). */
export const THUMB = { width: 240, height: 300 } as const;

/** A still of a rig as SVG, from its JSON text or document. */
export function thumbInWorker(src: { text?: string; doc?: ToonDoc }, tag?: string): Promise<string> {
  return lane().render.run<string>({ op: "thumb", ...src, ...THUMB }, tag);
}

/** Turnaround documents already sent to the render worker. */
const sentDocs = new Set<string>();

/** One row of the turnaround (views × an emotion) as SVGs. `docKey` names the document so a sheet sends it once. */
export async function rowInWorker(docKey: string, doc: ToonDoc, views: string[], emotion: string | null, size: { width: number; height: number }, tag?: string): Promise<string[]> {
  const req = (withDoc: boolean): EngineRequest => ({ op: "row", docKey, ...(withDoc ? { doc } : {}), views, emotion, ...size });
  try {
    const out = await lane().render.run<string[]>(req(!sentDocs.has(docKey)), tag);
    sentDocs.add(docKey);
    return out;
  } catch (e) {
    if (!(e instanceof Error) || e.message !== MISSING_DOC) throw e;
    const out = await lane().render.run<string[]>(req(true), tag);
    sentDocs.add(docKey);
    return out;
  }
}

// ---------------------------------------------------------------------------------------------
// Thumbnail cache: memory, then the project's `.animestudio/thumbs/` folder

const memory = new Map<string, { key: string; svg: string }>();

/** Where a cast member's cached thumbnail lives. */
export const thumbPath = (dir: string, file: string): string => `${dir}/${FOLDERS.cache}/thumbs/${hashText(file)}.json`;

/** A stable key for a document object (open documents change identity on every edit). */
const docIds = new WeakMap<object, number>();
let nextDocId = 1;
export function docKeyOf(doc: object): string {
  let id = docIds.get(doc);
  if (!id) docIds.set(doc, (id = nextDocId++));
  return `doc:${id}`;
}

/**
 * The thumbnail of a cast member at a given state `key` (a file's size and modification time, or
 * an open document's identity): from memory, else the disk cache (file keys only), else rendered
 * by the worker and stored in both.
 */
export async function thumbnail(host: Host, dir: string, file: string, key: string, load: () => Promise<{ text?: string; doc?: ToonDoc }>): Promise<string> {
  const m = memory.get(`${dir}|${file}`);
  if (m?.key === key) return m.svg;
  const disk = key.startsWith("file:") ? thumbPath(dir, file) : null;
  if (disk) {
    try {
      if (await host.exists(disk)) {
        const cached = JSON.parse(await host.readText(disk)) as { key?: string; svg?: string };
        if (cached.key === key && typeof cached.svg === "string") {
          memory.set(`${dir}|${file}`, { key, svg: cached.svg });
          return cached.svg;
        }
      }
    } catch {
      // A broken cache file is just rendered again.
    }
  }
  const svg = await thumbInWorker(await load(), `thumb:${dir}|${file}`);
  memory.set(`${dir}|${file}`, { key, svg });
  if (disk) {
    // The cache is best-effort: a read-only project folder still shows thumbnails.
    await host.writeText(disk, JSON.stringify({ key, svg })).catch(() => undefined);
  }
  return svg;
}

/** Forget a cached thumbnail (after a rename or a delete). */
export function forgetThumbnail(dir: string, file: string): void {
  memory.delete(`${dir}|${file}`);
}

/** An SVG string as an `<img>` source. */
export const svgUrl = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
