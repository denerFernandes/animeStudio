import { spawn, execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import {
  type AudioClip,
  type CompiledScene,
  type Diagnostic,
  type Raster,
  type RenderFrame,
  type SceneDoc,
  type SequenceDoc,
  DEBUG_STRIP,
  compileSequence,
  diagnoseFrames,
  evaluateScene,
  evaluateSequence,
  findFlickers,
  readDebugStrip,
  sequenceAudio,
} from "@anime-studio/core";
import { prepareScene } from "@anime-studio/rigid";
import { loadSceneAssets, readJson } from "./load";

/** A scene or sequence loaded from disk, evaluable per frame. */
export interface Evaluable {
  fps: number;
  width: number;
  height: number;
  duration: number;
  frameAt(index: number): RenderFrame;
  /** The frame at a time in seconds (for renders at another frame rate). */
  frameAtTime(t: number): RenderFrame;
  /** Every sound on the timeline, its `src` made absolute (relative to its scene file) unless it is a URL. */
  audio: (AudioClip & { id: string; src: string })[];
}

const isUrl = (s: string) => /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[a-z]:[\\/]/i.test(s);

/** Rewrites a compiled scene's audio sources relative to its file. */
function absoluteAudio(scene: CompiledScene, scenePath: string): CompiledScene {
  const base = dirname(resolve(scenePath));
  for (const a of scene.audio) if (!isUrl(a.src)) a.src = resolve(base, a.src);
  return scene;
}

/** Rigid bodies are simulated (`prepareScene`), as a render would. */
export async function loadEvaluable(path: string): Promise<Evaluable> {
  const doc = readJson(path) as { format?: string };
  if (doc.format === "toon-sequence") {
    const seqDoc = doc as SequenceDoc;
    const base = dirname(resolve(path));
    const scenes = Object.fromEntries(
      await Promise.all(
        Object.entries(seqDoc.scenes).map(async ([id, rel]) => {
          const scenePath = resolve(base, rel);
          const sceneDoc = readJson(scenePath) as SceneDoc;
          return [id, absoluteAudio(await prepareScene(sceneDoc, loadSceneAssets(scenePath, sceneDoc)), scenePath)] as const;
        }),
      ),
    );
    const seq = compileSequence(seqDoc, { scenes });
    return {
      fps: seq.fps,
      width: seq.width,
      height: seq.height,
      duration: seq.duration,
      frameAt: (i) => evaluateSequence(seq, i / seq.fps),
      frameAtTime: (t) => evaluateSequence(seq, t),
      audio: sequenceAudio(seq),
    };
  }
  const sceneDoc = doc as SceneDoc;
  const scene = absoluteAudio(await prepareScene(sceneDoc, loadSceneAssets(path, sceneDoc)), path);
  return {
    fps: scene.fps,
    width: scene.width,
    height: scene.height,
    duration: scene.duration,
    frameAt: (i) => evaluateScene(scene, i / scene.fps),
    frameAtTime: (t) => evaluateScene(scene, t),
    audio: scene.audio,
  };
}

/** Library-side diagnostics over a frame range. */
export async function debugDocument(path: string, from = 0, to?: number): Promise<Diagnostic[]> {
  const ev = await loadEvaluable(path);
  const first = Math.round(from * ev.fps);
  // `duration × fps` can land a hair above a whole number (2.2 × 25 = 55.00…01): no extra frame for it.
  const last = Math.min(Math.ceil(ev.duration * ev.fps - 1e-6) - 1, to !== undefined ? Math.round(to * ev.fps) : Infinity);
  const frames: RenderFrame[] = [];
  const times: number[] = [];
  for (let i = first; i <= last; i++) {
    frames.push(ev.frameAt(i));
    times.push(i / ev.fps);
  }
  return diagnoseFrames(frames, times).map((d) => ({ ...d, frame: d.frame + first }));
}

/** Streams decoded video frames (rgb24) through ffmpeg. Its stderr is read as it comes (a full pipe would stall ffmpeg) and quoted when it fails. */
async function readFrames(video: string, filter: string, w: number, h: number, onFrame: (img: Raster, index: number) => void) {
  const size = w * h * 3;
  await new Promise<void>((resolvePromise, reject) => {
    const ff = spawn("ffmpeg", ["-v", "error", "-i", video, "-vf", filter, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
    let buf = Buffer.alloc(0);
    let index = 0;
    let errors = "";
    ff.stderr.on("data", (chunk: Buffer) => {
      errors += chunk.toString();
    });
    ff.stdout.on("data", (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= size) {
        onFrame({ width: w, height: h, data: new Uint8Array(buf.subarray(0, size)) }, index++);
        buf = buf.subarray(size);
      }
    });
    ff.on("error", (e) => reject(new Error(`ffmpeg is required for "toon doctor" (${e.message})`)));
    ff.on("close", (code) => (code === 0 ? resolvePromise() : reject(new Error(`ffmpeg exited with ${code}${errors.trim() ? `: ${errors.trim()}` : ""}`))));
  });
}

export interface DoctorReport {
  frames: number;
  flickers: { frame: number; time: number; libStable: boolean }[];
  /** Present when the video was rendered with `debug`. */
  strip?: {
    frameMismatches: { frame: number; barcode: number }[];
    unpainted: { frame: number; time: number; key: string; filter?: string; opacity?: number }[];
    /** Sentinels skipped because their node was transparent or strongly blurred. */
    unverifiable: number;
  };
}

/**
 * Analyzes a rendered video against its document: A→B→A flickers, whether the library output was
 * stable at those frames (→ browser paint problem) and, for debug renders, exactly which nodes the
 * browser did not paint.
 */
export async function doctor(video: string, docPath: string): Promise<DoctorReport> {
  const ev = await loadEvaluable(docPath);
  const [vw, vh] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", video])
    .toString()
    .trim()
    .split(",")
    .map(Number);

  // 1. Flicker detection on downscaled frames.
  const small: Raster[] = [];
  const sw = 192;
  const sh = Math.round((sw * vh) / vw / 2) * 2;
  await readFrames(video, `scale=${sw}:${sh}`, sw, sh, (img) => small.push(img));
  const flickerFrames = findFlickers(small);
  const libString = (i: number) => JSON.stringify(ev.frameAt(i).nodes.map((n) => n.key));
  const flickers = flickerFrames.map((i) => ({
    frame: i,
    time: i / ev.fps,
    // The node set is the same before/at/after → the library did not drop anything.
    libStable: libString(i - 1) === libString(i) && libString(i) === libString(i + 1),
  }));

  // 2. Debug strip (if present): barcode + sentinels at native resolution.
  const stripH = Math.round((DEBUG_STRIP * vh) / ev.height);
  const full: Raster = { width: vw, height: vh, data: new Uint8Array(vw * vh * 3) };
  const mismatches: { frame: number; barcode: number }[] = [];
  const unpainted: { frame: number; time: number; key: string; filter?: string; opacity?: number }[] = [];
  let validBarcodes = 0;
  let unverifiable = 0;
  await readFrames(video, `crop=${vw}:${stripH}:0:${vh - stripH}`, vw, stripH, (strip, index) => {
    full.data.set(strip.data, (vh - stripH) * vw * 3);
    const expected = ev.frameAt(index);
    const reading = readDebugStrip(full, expected);
    if (reading.frameIndex === index) validBarcodes++;
    else mismatches.push({ frame: index, barcode: reading.frameIndex });
    for (const key of reading.missing) {
      const node = expected.nodes.find((n) => n.key === key);
      // Sentinels of transparent or strongly blurred nodes cannot be verified (their color fades).
      const opacity = node && "opacity" in node ? node.opacity : undefined;
      const blur = node && "filter" in node && node.filter ? Number(/blur\(([\d.]+)px\)/.exec(node.filter)?.[1] ?? 0) : 0;
      if ((opacity !== undefined && opacity < 0.6) || blur >= 2) {
        unverifiable++;
        continue;
      }
      unpainted.push({
        frame: index,
        time: index / ev.fps,
        key,
        filter: node && "filter" in node ? node.filter : undefined,
        opacity: node && "opacity" in node ? node.opacity : undefined,
      });
    }
  });
  const isDebug = validBarcodes > small.length * 0.5;
  return { frames: small.length, flickers, strip: isDebug ? { frameMismatches: mismatches, unpainted, unverifiable } : undefined };
}
