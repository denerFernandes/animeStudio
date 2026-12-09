import { dirname, join, safeFileName } from "../../host/path";
import { DEFAULT_CRF, type ProresProfile, type VideoFormat, ffmpegArgs } from "./ffmpeg";

/**
 * Render planning, pure: what the user chose in the export form (format, size, frame rate, range,
 * quality, transparency, audio, output) turned into a plan the runner follows — the output size
 * (even where the codec needs it), the frame times, the encoder's arguments — plus the problems
 * that block a render. Also the progress arithmetic (speed, time left).
 */

export type ExportFormat = VideoFormat | "png";
export type Quality = "low" | "medium" | "high" | "lossless";
export type SizePreset = "document" | "1080p" | "720p" | "4k" | "vertical" | "square" | "custom";

export interface FormatInfo {
  id: ExportFormat;
  label: string;
  /** File extension (PNG frames: a folder). */
  ext: string;
  alpha: boolean;
  audio: boolean;
  /** Sizes must be even (4:2:0 / 4:2:2 chroma). */
  even: boolean;
  /** Encoded by ffmpeg. */
  ffmpeg: boolean;
  hint: string;
}

export const FORMATS: Record<ExportFormat, FormatInfo> = {
  mp4: { id: "mp4", label: "MP4 · H.264", ext: "mp4", alpha: false, audio: true, even: true, ffmpeg: true, hint: "Plays everywhere: web, phones, editors. No transparency." },
  webm: { id: "webm", label: "WebM · VP9", ext: "webm", alpha: true, audio: true, even: true, ffmpeg: true, hint: "For the web; keeps transparency (browsers play the alpha)." },
  mov: { id: "mov", label: "MOV · ProRes", ext: "mov", alpha: true, audio: true, even: true, ffmpeg: true, hint: "For editing (Final Cut, Premiere, Resolve); large files. 4444 keeps transparency." },
  gif: { id: "gif", label: "GIF", ext: "gif", alpha: true, audio: false, even: false, ffmpeg: true, hint: "A looping animation without sound, 256 colours." },
  png: { id: "png", label: "PNG frames", ext: "", alpha: true, audio: true, even: false, ffmpeg: false, hint: "One image per frame in a folder (and audio.wav); no ffmpeg needed." },
};

export const SIZE_PRESETS: { id: SizePreset; label: string; width?: number; height?: number }[] = [
  { id: "document", label: "Document size" },
  { id: "4k", label: "4K · 3840 × 2160", width: 3840, height: 2160 },
  { id: "1080p", label: "1080p · 1920 × 1080", width: 1920, height: 1080 },
  { id: "720p", label: "720p · 1280 × 720", width: 1280, height: 720 },
  { id: "vertical", label: "Vertical · 1080 × 1920", width: 1080, height: 1920 },
  { id: "square", label: "Square · 1080 × 1080", width: 1080, height: 1080 },
  { id: "custom", label: "Custom" },
];

/** What is rendered: the document's own size, frame rate and length. */
export interface SourceInfo {
  width: number;
  height: number;
  fps: number;
  duration: number;
}

export interface ExportSettings {
  format: ExportFormat;
  size: SizePreset;
  /** Custom size (`size: "custom"`); with `keepAspect` the height follows the width. */
  width: number;
  height: number;
  keepAspect: boolean;
  /** Frames per second; 0: the document's. */
  fps: number;
  /** Range in seconds; `to` 0 or past the end: the end. */
  from: number;
  to: number;
  quality: Quality;
  /** An explicit H.264 / VP9 CRF overriding `quality` (advanced); null: from the quality. */
  crf: number | null;
  prores: ProresProfile;
  /** No background colour: alpha in WebM, ProRes 4444, GIF and PNG. */
  transparent: boolean;
  audio: boolean;
  /** The file (or, for PNG frames, the folder) to write. */
  output: string;
}

export const DEFAULT_SETTINGS: Omit<ExportSettings, "output"> = {
  format: "mp4",
  size: "document",
  width: 1920,
  height: 1080,
  keepAspect: true,
  fps: 0,
  from: 0,
  to: 0,
  quality: "high",
  crf: null,
  prores: "422hq",
  transparent: false,
  audio: true,
};

/** CRF per quality (lower is better): what "High" means for each codec. */
export const QUALITY_CRF: Record<"mp4" | "webm", Record<Exclude<Quality, "lossless">, number>> = {
  mp4: { low: 28, medium: 23, high: 18 },
  webm: { low: 40, medium: 34, high: 28 },
};

/** GIF palette size per quality. */
export const QUALITY_COLORS: Record<Quality, number> = { low: 64, medium: 128, high: 256, lossless: 256 };

/** Rounds to the nearest even number (at least 2). */
export const even = (n: number): number => Math.max(2, Math.round(n / 2) * 2);

/** The number of frames from `from` to `to` at `fps` (at least one; a hair over a whole frame does not add one). */
export const frameCount = (from: number, to: number, fps: number): number => Math.max(1, Math.ceil((to - from) * fps - 1e-6));

/** The output size: a preset fitted to the document's aspect (letterboxing is not done: the preset's box is filled by width), or a custom size. */
export function outputSize(s: Pick<ExportSettings, "size" | "width" | "height" | "keepAspect">, src: SourceInfo, needsEven: boolean): { width: number; height: number } {
  const aspect = src.width / src.height;
  let w: number;
  let h: number;
  if (s.size === "document") [w, h] = [src.width, src.height];
  else if (s.size === "custom") [w, h] = s.keepAspect ? [s.width, s.width / aspect] : [s.width, s.height];
  else {
    const p = SIZE_PRESETS.find((x) => x.id === s.size)!;
    // Fit the document inside the preset's box (a 16:9 scene in "Vertical" is 1080 wide).
    const k = Math.min(p.width! / src.width, p.height! / src.height);
    [w, h] = [src.width * k, src.height * k];
  }
  return needsEven ? { width: even(w), height: even(h) } : { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) };
}

export interface RenderPlan {
  format: ExportFormat;
  width: number;
  height: number;
  fps: number;
  /** Timeline range rendered (s). */
  from: number;
  to: number;
  frames: number;
  /** Length of the output (s). */
  duration: number;
  transparent: boolean;
  audio: boolean;
  output: string;
  /** Encoded by ffmpeg (its argv: {@link argsFor}); false for PNG frames. */
  ffmpeg: boolean;
  crf: number | null;
  lossless: boolean;
  prores: ProresProfile;
  colors: number;
}

export interface PlanResult {
  plan: RenderPlan | null;
  /** Blocking problems (no plan). */
  errors: string[];
  /** Things the user should know (the plan stands). */
  notes: string[];
}

const MAX_SIDE = 8192;

/** Turns the form into a plan, or says why it cannot render. */
export function planRender(s: ExportSettings, src: SourceInfo): PlanResult {
  const errors: string[] = [];
  const notes: string[] = [];
  const info = FORMATS[s.format];
  const fps = s.fps > 0 ? s.fps : src.fps;
  if (!(fps > 0 && fps <= 240)) errors.push(`The frame rate must be between 1 and 240 (got ${fps}).`);
  const from = Math.max(0, s.from);
  const to = s.to > 0 ? Math.min(src.duration, s.to) : src.duration;
  if (!(to > from)) errors.push(`Nothing to render: the range starts at ${from} s and ends at ${to} s.`);
  const { width, height } = outputSize(s, src, info.even);
  if (width > MAX_SIDE || height > MAX_SIDE) errors.push(`The size is too large (${width} × ${height}); at most ${MAX_SIDE} pixels a side.`);
  if (s.size === "custom" && info.even && (s.width % 2 || (!s.keepAspect && s.height % 2))) notes.push(`${info.label} needs even sizes: ${width} × ${height} is used.`);
  const transparent = s.transparent && info.alpha;
  if (s.transparent && !info.alpha) notes.push(`${info.label} has no transparency: the background is drawn.`);
  if (transparent && s.format === "mov" && s.prores !== "4444") notes.push("Transparency needs ProRes 4444: it is used.");
  const audio = s.audio && info.audio;
  if (s.audio && !info.audio) notes.push(`${info.label} has no sound.`);
  if (s.format === "gif" && fps > 30) notes.push("GIF players run at most ~50 fps and round frame delays to 1/100 s; 25 or 30 fps play evenly.");
  if (!s.output.trim()) errors.push("Choose where to save the render.");
  if (errors.length) return { plan: null, errors, notes };
  const frames = frameCount(from, to, fps);
  const lossless = s.quality === "lossless" && (s.format === "mp4" || s.format === "webm");
  const crf = s.format === "mp4" || s.format === "webm" ? (s.crf ?? (s.quality === "lossless" ? 0 : QUALITY_CRF[s.format][s.quality])) : null;
  return {
    plan: {
      format: s.format,
      width,
      height,
      fps,
      from,
      to,
      frames,
      duration: frames / fps,
      transparent,
      audio,
      output: s.output,
      ffmpeg: info.ffmpeg,
      crf,
      lossless,
      prores: transparent && s.format === "mov" ? "4444" : s.prores,
      colors: QUALITY_COLORS[s.quality],
    },
    errors,
    notes,
  };
}

/** The timeline time of output frame `i`. */
export const frameTime = (plan: Pick<RenderPlan, "from" | "fps">, i: number): number => plan.from + i / plan.fps;

/** ffmpeg's argv for a plan (video formats). */
export function argsFor(plan: RenderPlan, audioFile?: string): string[] {
  if (plan.format === "png") throw new Error("PNG frames are written without ffmpeg");
  return ffmpegArgs({
    format: plan.format,
    fps: plan.fps,
    output: plan.output,
    audio: plan.audio ? audioFile : undefined,
    crf: plan.crf ?? (plan.format === "mp4" || plan.format === "webm" ? DEFAULT_CRF[plan.format] : undefined),
    lossless: plan.lossless,
    transparent: plan.transparent,
    prores: plan.prores,
    colors: plan.colors,
  });
}

/** The file name of PNG frame `i` (1-based in the name, as image sequences usually are). */
export const pngFrameName = (i: number, total: number): string => `frame_${String(i + 1).padStart(Math.max(5, String(total).length), "0")}.png`;

/** The default output: `<project>/renders/<name>.<ext>` (PNG frames: a `<name> frames` folder). */
export function defaultOutput(projectDir: string, name: string, format: ExportFormat): string {
  const base = safeFileName(name, "Render");
  return format === "png" ? join(projectDir, "renders", `${base} frames`) : join(projectDir, "renders", `${base}.${FORMATS[format].ext}`);
}

/** The same output with the extension (or folder name) of another format. */
export function withFormat(output: string, format: ExportFormat): string {
  if (!output) return output;
  const dir = dirname(output);
  const name = output.slice(dir.length + 1);
  const stem = name.replace(/ frames$/, "").replace(/\.(mp4|webm|mov|gif|mkv|m4v)$/i, "");
  return join(dir, format === "png" ? `${stem} frames` : `${stem}.${FORMATS[format].ext}`);
}

/** A rough size of the output (bytes), for the form's summary; `null` when it cannot be guessed. */
export function estimateBytes(plan: RenderPlan): number | null {
  const px = plan.width * plan.height * plan.frames;
  // Bits per pixel per frame, measured on cartoon renders (flat colours compress very well).
  const bpp: Partial<Record<ExportFormat, number>> = { mp4: plan.lossless ? 0.8 : 0.035 * 2 ** ((18 - (plan.crf ?? 18)) / 6), webm: 0.03, mov: plan.prores === "4444" ? 1.6 : 1.1, gif: 0.12, png: 0.25 };
  const b = bpp[plan.format];
  if (b === undefined) return null;
  return Math.round((px * b) / 8 + (plan.audio ? plan.duration * (plan.format === "mov" || plan.format === "png" ? 192000 : 24000) : 0));
}

export const formatBytes = (n: number): string => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(1)} GB`);

/** Progress arithmetic of a running render. */
export interface Progress {
  done: number;
  total: number;
  /** Frames per second over the recent window. */
  fps: number;
  /** Seconds left, or `null` while it cannot be told yet. */
  eta: number | null;
}

/**
 * Speed and time left from the times (ms) at which frames finished, using the last `window`
 * frames so the estimate follows changes of pace (a heavy scene after a light one).
 */
export function progress(doneAt: number[], total: number, window = 30): Progress {
  const done = doneAt.length;
  if (done < 2) return { done, total, fps: 0, eta: null };
  const recent = doneAt.slice(-Math.min(window, done));
  const span = (recent[recent.length - 1] - recent[0]) / 1000;
  const fps = span > 0 ? (recent.length - 1) / span : 0;
  return { done, total, fps, eta: fps > 0 ? (total - done) / fps : null };
}

/** "1:05" / "12 s" / "1:02:10". */
export function formatEta(s: number | null): string {
  if (s === null || !Number.isFinite(s)) return "—";
  const t = Math.max(0, Math.round(s));
  if (t < 60) return `${t} s`;
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
