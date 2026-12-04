/**
 * A video-export worker: loads the scene or sequence once, then turns frame times into pixels.
 * Frames are pure functions of time, so workers render any frames in any order.
 */
import { parentPort, workerData } from "node:worker_threads";
import { frameToSVG } from "@anime-studio/core";
import { loadEvaluable } from "./doctor";
import { Rasterizer } from "./raster";

export interface WorkerData {
  file: string;
  width: number;
  height: number;
  transparent: boolean;
  png: boolean;
  fonts: string[];
}

export type WorkerRequest = { index: number; time: number };
export type WorkerMessage =
  | { type: "ready" }
  | { type: "warn"; message: string }
  | { type: "frame"; index: number; data: ArrayBuffer }
  | { type: "error"; index?: number; message: string };

const port = parentPort!;
const data = workerData as WorkerData;

try {
  const ev = await loadEvaluable(data.file);
  const raster = new Rasterizer({ width: data.width, height: data.height, fonts: data.fonts, onWarning: (message) => port.postMessage({ type: "warn", message } satisfies WorkerMessage) });
  port.on("message", ({ index, time }: WorkerRequest) => {
    try {
      const frame = ev.frameAtTime(time);
      const svg = frameToSVG(data.transparent ? { ...frame, background: undefined } : frame);
      const buf = data.png ? raster.png(svg) : raster.rgba(svg);
      // A fresh ArrayBuffer of exactly the frame, moved (not copied) to the main thread.
      const out = new Uint8Array(buf.length);
      out.set(buf);
      port.postMessage({ type: "frame", index, data: out.buffer } satisfies WorkerMessage, [out.buffer]);
    } catch (e) {
      port.postMessage({ type: "error", index, message: (e as Error).message } satisfies WorkerMessage);
    }
  });
  port.postMessage({ type: "ready" } satisfies WorkerMessage);
} catch (e) {
  port.postMessage({ type: "error", message: (e as Error).message } satisfies WorkerMessage);
}
