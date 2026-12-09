/**
 * The one place ffmpeg's command line is built. The webview hands the resulting argv to the Rust
 * side (`render_start`), which only checks it (allowed options, the output path, the declared
 * inputs) and runs it with the detected ffmpeg binary.
 *
 * Frames arrive on stdin as PNG images (`-f image2pipe -c:v png -i -`), at the output size, so no
 * scaling happens here; the optional second input is the audio mix as a WAV file.
 */

export type VideoFormat = "mp4" | "webm" | "mov" | "gif";
export type ProresProfile = "422hq" | "4444";

export interface FfmpegArgsOptions {
  format: VideoFormat;
  fps: number;
  /** The file to write (absolute, "/"-separated). */
  output: string;
  /** The audio mix (a WAV file), muxed in; ignored by GIF. */
  audio?: string;
  /** H.264 / VP9 constant quality (lower is better). `lossless` overrides it. */
  crf?: number;
  lossless?: boolean;
  /** Keep the alpha channel (WebM VP9, ProRes 4444, GIF). MP4 has none. */
  transparent?: boolean;
  /** MOV: ProRes 422 HQ (default) or 4444 (needed for alpha). */
  prores?: ProresProfile;
  /** GIF palette size (2–256, default 256). */
  colors?: number;
}

/** Writes a frame rate ffmpeg reads exactly ("30", "29.97", "30000/1001" stays as given). */
export function fpsArg(fps: number): string {
  if (!(fps > 0 && Number.isFinite(fps))) throw new Error(`Frame rate out of range: ${fps}`);
  if (Number.isInteger(fps)) return String(fps);
  // NTSC rates are written as fractions so the video's timebase is exact.
  for (const base of [24, 30, 60, 120]) if (Math.abs(fps - (base * 1000) / 1001) < 0.005) return `${base * 1000}/1001`;
  return String(Number(fps.toFixed(3)));
}

/** The default H.264 / VP9 quality when none is given. */
export const DEFAULT_CRF: Record<"mp4" | "webm", number> = { mp4: 18, webm: 30 };

/** ffmpeg's arguments for a render (without the program itself). The output is always the last argument. */
export function ffmpegArgs(o: FfmpegArgsOptions): string[] {
  const head = ["-y", "-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-c:v", "png", "-framerate", fpsArg(o.fps), "-i", "-"];
  const withAudio = !!o.audio && o.format !== "gif";
  const audioIn = withAudio ? ["-i", o.audio!] : [];
  const map = withAudio ? ["-map", "0:v:0", "-map", "1:a:0"] : ["-map", "0:v:0"];
  const crf = (f: "mp4" | "webm") => String(Math.max(0, Math.min(63, Math.round(o.crf ?? DEFAULT_CRF[f]))));
  switch (o.format) {
    case "mp4": {
      // H.264 has no alpha: a transparent render is flattened on black by the encoder; the plan
      // never asks for it.
      const video = o.lossless
        ? ["-c:v", "libx264", "-preset", "veryslow", "-qp", "0", "-pix_fmt", "yuv444p"]
        : ["-c:v", "libx264", "-preset", "medium", "-crf", crf("mp4"), "-pix_fmt", "yuv420p"];
      return [...head, ...audioIn, ...map, ...video, "-movflags", "+faststart", ...(withAudio ? ["-c:a", "aac", "-b:a", "192k"] : []), o.output];
    }
    case "webm": {
      const video = ["-c:v", "libvpx-vp9", ...(o.lossless ? ["-lossless", "1"] : ["-crf", crf("webm"), "-b:v", "0"]), "-row-mt", "1", "-pix_fmt", o.transparent ? "yuva420p" : "yuv420p"];
      // VP9 alpha needs the alternate reference frames off.
      if (o.transparent) video.push("-auto-alt-ref", "0");
      return [...head, ...audioIn, ...map, ...video, ...(withAudio ? ["-c:a", "libopus", "-b:a", "160k"] : []), o.output];
    }
    case "mov": {
      const p4444 = o.prores === "4444" || !!o.transparent;
      const video = ["-c:v", "prores_ks", "-profile:v", p4444 ? "4" : "3", "-pix_fmt", p4444 ? (o.transparent ? "yuva444p10le" : "yuv444p10le") : "yuv422p10le", "-vendor", "apl0"];
      return [...head, ...audioIn, ...map, ...video, ...(withAudio ? ["-c:a", "pcm_s16le"] : []), o.output];
    }
    case "gif": {
      // One pass: the palette is computed from the whole clip, then applied (no temporary files).
      const colors = Math.max(2, Math.min(256, Math.round(o.colors ?? 256)));
      const graph = `[0:v]split[a][b];[a]palettegen=max_colors=${colors}:reserve_transparent=${o.transparent ? 1 : 0}:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a${o.transparent ? ":alpha_threshold=128" : ""}`;
      return [...head, "-filter_complex", graph, "-loop", "0", o.output];
    }
  }
}
