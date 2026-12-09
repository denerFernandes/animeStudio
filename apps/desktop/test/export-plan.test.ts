import { audioGain } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { encodeWav, gainCurve, mixClips, soften, waveformPeaks } from "../src/engine/mix";
import { ffmpegArgs, fpsArg } from "../src/workspaces/export/ffmpeg";
import { DEFAULT_SETTINGS, type ExportSettings, argsFor, defaultOutput, estimateBytes, formatEta, frameCount, frameTime, outputSize, planRender, pngFrameName, progress, withFormat } from "../src/workspaces/export/plan";

const SRC = { width: 1920, height: 1080, fps: 60, duration: 10 };
const settings = (o: Partial<ExportSettings> = {}): ExportSettings => ({ ...DEFAULT_SETTINGS, output: "/p/renders/ep.mp4", ...o });

describe("render plan", () => {
  it("renders the whole document at its own size and rate by default", () => {
    const { plan, errors } = planRender(settings(), SRC);
    expect(errors).toEqual([]);
    expect(plan).toMatchObject({ width: 1920, height: 1080, fps: 60, from: 0, to: 10, frames: 600, duration: 10, audio: true, crf: 18, ffmpeg: true });
    expect(frameTime(plan!, 0)).toBe(0);
    expect(frameTime(plan!, 599)).toBeCloseTo(599 / 60);
  });

  it("counts frames over a range without a phantom one", () => {
    expect(frameCount(0, 2.2, 25)).toBe(55);
    expect(frameCount(1, 1.01, 30)).toBe(1);
    const { plan } = planRender(settings({ from: 2, to: 4.5, fps: 24 }), SRC);
    expect(plan).toMatchObject({ from: 2, to: 4.5, frames: 60, fps: 24 });
    expect(frameTime(plan!, 1)).toBeCloseTo(2 + 1 / 24);
    // `to` past the end: the end.
    expect(planRender(settings({ to: 99 }), SRC).plan!.to).toBe(10);
    expect(planRender(settings({ from: 10 }), SRC).errors[0]).toMatch(/Nothing to render/);
  });

  it("fits presets to the document's aspect and keeps sizes even where the codec needs it", () => {
    expect(outputSize({ size: "720p", width: 0, height: 0, keepAspect: true }, SRC, true)).toEqual({ width: 1280, height: 720 });
    // A 16:9 scene in the vertical preset is 1080 wide.
    expect(outputSize({ size: "vertical", width: 0, height: 0, keepAspect: true }, SRC, true)).toEqual({ width: 1080, height: 608 });
    // A vertical document in 1080p fits the height.
    expect(outputSize({ size: "1080p", width: 0, height: 0, keepAspect: true }, { ...SRC, width: 1080, height: 1920 }, true)).toEqual({ width: 608, height: 1080 });
    // Custom keeping the aspect; odd numbers rounded to even for H.264, kept for GIF.
    expect(outputSize({ size: "custom", width: 1001, height: 0, keepAspect: true }, SRC, true)).toEqual({ width: 1002, height: 564 });
    expect(outputSize({ size: "custom", width: 1001, height: 0, keepAspect: true }, SRC, false)).toEqual({ width: 1001, height: 563 });
    expect(outputSize({ size: "custom", width: 640, height: 640, keepAspect: false }, SRC, true)).toEqual({ width: 640, height: 640 });
    const r = planRender(settings({ size: "custom", width: 1001 }), SRC);
    expect(r.notes.join(" ")).toMatch(/even/);
    expect(planRender(settings({ size: "custom", width: 9000 }), SRC).errors[0]).toMatch(/too large/);
  });

  it("maps quality per codec and drops what a format cannot do", () => {
    expect(planRender(settings({ quality: "medium" }), SRC).plan!.crf).toBe(23);
    expect(planRender(settings({ quality: "low", format: "webm" }), SRC).plan!.crf).toBe(40);
    expect(planRender(settings({ quality: "lossless" }), SRC).plan!).toMatchObject({ lossless: true, crf: 0 });
    expect(planRender(settings({ crf: 12 }), SRC).plan!.crf).toBe(12);
    expect(planRender(settings({ format: "mov" }), SRC).plan!.crf).toBeNull();
    const mp4 = planRender(settings({ transparent: true }), SRC);
    expect(mp4.plan!.transparent).toBe(false);
    expect(mp4.notes.join(" ")).toMatch(/no transparency/);
    const mov = planRender(settings({ format: "mov", transparent: true, prores: "422hq" }), SRC);
    expect(mov.plan!).toMatchObject({ transparent: true, prores: "4444" });
    const gif = planRender(settings({ format: "gif", output: "/p/a.gif" }), SRC);
    expect(gif.plan!.audio).toBe(false);
    expect(gif.notes.join(" ")).toMatch(/GIF players/);
    expect(planRender(settings({ output: "" }), SRC).errors).toContain("Choose where to save the render.");
    expect(planRender(settings({ fps: 500 }), SRC).errors[0]).toMatch(/frame rate/);
  });

  it("names outputs in the project's renders folder", () => {
    expect(defaultOutput("/p", "Episode 1: Pilot", "mp4")).toBe("/p/renders/Episode 1 Pilot.mp4");
    expect(defaultOutput("/p", "ep", "png")).toBe("/p/renders/ep frames");
    expect(withFormat("/p/renders/ep.mp4", "webm")).toBe("/p/renders/ep.webm");
    expect(withFormat("/p/renders/ep.mov", "png")).toBe("/p/renders/ep frames");
    expect(withFormat("/p/renders/ep frames", "gif")).toBe("/p/renders/ep.gif");
    expect(pngFrameName(0, 600)).toBe("frame_00001.png");
    expect(pngFrameName(9, 123456)).toBe("frame_000010.png");
  });

  it("estimates speed, time left and size", () => {
    expect(progress([0], 10).eta).toBeNull();
    const p = progress([0, 100, 200, 300, 400], 10);
    expect(p.fps).toBeCloseTo(10);
    expect(p.eta).toBeCloseTo(0.5);
    // Follows the recent pace.
    const slow = progress([0, 10, 20, 30, 1030, 2030], 10, 3);
    expect(slow.fps).toBeCloseTo(1);
    expect(formatEta(null)).toBe("—");
    expect(formatEta(42.4)).toBe("42 s");
    expect(formatEta(65)).toBe("1:05");
    expect(formatEta(3725)).toBe("1:02:05");
    const plan = planRender(settings(), SRC).plan!;
    expect(estimateBytes(plan)).toBeGreaterThan(1e6);
  });
});

describe("ffmpeg arguments", () => {
  const head = ["-y", "-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-c:v", "png", "-framerate", "30", "-i", "-"];

  it("writes H.264 with the audio mix muxed in", () => {
    const a = ffmpegArgs({ format: "mp4", fps: 30, output: "/r/ep.mp4", audio: "/p/.animestudio/mix.wav", crf: 20 });
    expect(a).toEqual([...head, "-i", "/p/.animestudio/mix.wav", "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "192k", "/r/ep.mp4"]);
    const lossless = ffmpegArgs({ format: "mp4", fps: 30, output: "/r/ep.mp4", lossless: true });
    expect(lossless.join(" ")).toContain("-qp 0 -pix_fmt yuv444p");
    expect(lossless).not.toContain("-c:a");
  });

  it("keeps alpha in WebM, ProRes 4444 and GIF", () => {
    const webm = ffmpegArgs({ format: "webm", fps: 30, output: "/r/a.webm", transparent: true, audio: "/m.wav" });
    expect(webm.join(" ")).toContain("-c:v libvpx-vp9 -crf 30 -b:v 0 -row-mt 1 -pix_fmt yuva420p -auto-alt-ref 0 -c:a libopus");
    expect(ffmpegArgs({ format: "webm", fps: 30, output: "/r/a.webm", lossless: true }).join(" ")).toContain("-lossless 1 -row-mt");
    const hq = ffmpegArgs({ format: "mov", fps: 30, output: "/r/a.mov", audio: "/m.wav" }).join(" ");
    expect(hq).toContain("-c:v prores_ks -profile:v 3 -pix_fmt yuv422p10le -vendor apl0 -c:a pcm_s16le");
    expect(ffmpegArgs({ format: "mov", fps: 30, output: "/r/a.mov", transparent: true }).join(" ")).toContain("-profile:v 4 -pix_fmt yuva444p10le");
    expect(ffmpegArgs({ format: "mov", fps: 30, output: "/r/a.mov", prores: "4444" }).join(" ")).toContain("-profile:v 4 -pix_fmt yuv444p10le");
    const gif = ffmpegArgs({ format: "gif", fps: 25, output: "/r/a.gif", transparent: true, audio: "/m.wav", colors: 128 });
    expect(gif).not.toContain("/m.wav");
    expect(gif.join(" ")).toContain("palettegen=max_colors=128:reserve_transparent=1:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:alpha_threshold=128 -loop 0 /r/a.gif");
  });

  it("puts the output last and writes frame rates exactly", () => {
    for (const format of ["mp4", "webm", "mov", "gif"] as const) expect(ffmpegArgs({ format, fps: 24, output: "/out/x" }).at(-1)).toBe("/out/x");
    expect(fpsArg(29.97)).toBe("30000/1001");
    expect(fpsArg(23.976)).toBe("24000/1001");
    expect(fpsArg(12.5)).toBe("12.5");
    expect(() => fpsArg(0)).toThrow();
  });

  it("follows the plan", () => {
    const plan = planRender(settings({ quality: "medium", fps: 30 }), SRC).plan!;
    expect(argsFor(plan, "/m.wav").join(" ")).toContain("-framerate 30 -i - -i /m.wav");
    expect(argsFor({ ...plan, audio: false }, "/m.wav")).not.toContain("/m.wav");
    expect(argsFor(plan, "/m.wav")).toContain("23");
    expect(() => argsFor({ ...plan, format: "png" })).toThrow();
  });
});

describe("audio mix", () => {
  const RATE = 48000;
  const tone = (seconds: number, v = 0.5) => ({ channels: [new Float32Array(Math.round(seconds * RATE)).fill(v)] });

  it("places clips on the timeline with their volume, trim and stop", () => {
    const files = new Map([["/a.wav", tone(1)]]);
    const out = mixClips([{ src: "/a.wav", start: 0.5, volume: 0.5, trimStart: 0.25, maxDuration: 0.5 }], files, 2);
    expect(out.length).toBe(2 * 2 * RATE);
    const at = (t: number) => out[2 * Math.round(t * RATE)];
    expect(at(0.25)).toBe(0);
    expect(at(0.6)).toBeCloseTo(0.25);
    expect(out[2 * Math.round(0.6 * RATE) + 1]).toBeCloseTo(0.25); // mono to both sides
    expect(at(1.1)).toBe(0); // stopped after 0.5 s
    // A window of the timeline.
    const late = mixClips([{ src: "/a.wav", start: 0.5, volume: 1 }], files, 1, 1);
    expect(late[2 * Math.round(0.2 * RATE)]).toBeCloseTo(0.5);
    expect(late[2 * Math.round(0.6 * RATE)]).toBe(0);
    // A missing file is skipped.
    expect(mixClips([{ src: "/none.wav", start: 0, volume: 1 }], files, 1).every((x) => x === 0)).toBe(true);
  });

  it("loops, ducks under speech like the engine, and softens overlaps", () => {
    const files = new Map([
      ["/bed.wav", tone(0.1, 0.4)],
      ["/line.wav", tone(1, 0)],
    ]);
    const bed = { src: "/bed.wav", start: 0, volume: 1, loop: true, duck: 0.25 };
    const line = { src: "/line.wav", start: 1, volume: 1, kind: "speech" as const, length: 1 };
    const out = mixClips([bed, line], files, 3);
    const at = (t: number) => out[2 * Math.round(t * RATE)];
    expect(at(0.55)).toBeCloseTo(0.4); // looped past its 0.1 s
    expect(at(1.5)).toBeCloseTo(0.1); // ducked to 25 %
    expect(at(1.5)).toBeCloseTo(0.4 * audioGain(bed, 1.5, [[1, 2]]));
    expect(soften(0.5)).toBe(0.5);
    expect(soften(2)).toBeLessThan(1);
    expect(soften(-2)).toBeGreaterThan(-1);
    const curve = gainCurve(bed, [[1, 2]], 0, 3, 0.5)!;
    expect(curve.start).toBe(0);
    expect(curve.values[3]).toBeCloseTo(0.25);
  });

  it("writes a 16-bit stereo WAV and waveform peaks", () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 0.5]));
    const v = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe("RIFF");
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(48000);
    expect(v.getUint32(40, true)).toBe(8);
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true)]).toEqual([0, 32767, -32767]);
    expect([...waveformPeaks(new Float32Array([0, 0.5, -1, 0.2]), 2)]).toEqual([0.5, 1]);
  });
});
