import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { frameToSVG } from "@anime-studio/core";
import { describe, expect, it } from "vitest";
import { SAMPLE_RATE, ffmpegArgs, loadEvaluable, mixAudio, renderVideo, svgFontFamilies, videoFormat, writeWav } from "../src";
import { Rasterizer, guardOpacity } from "../src/raster";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const sprout = join(__dirname, "../../../skills/animestudio-characters/examples/sprout.toon.json");

/** A tiny scene: one character, a sparkle, an optional sound map and script lines. */
function tinyScene(dir: string, extra: { audio?: Record<string, string>; script?: unknown[]; background?: string } = {}) {
  const file = join(dir, "tiny.scene.json");
  writeFileSync(
    file,
    JSON.stringify({
      format: "toon-scene",
      version: 1,
      width: 320,
      height: 240,
      fps: 10,
      duration: 1,
      background: extra.background ?? "#ffeecc",
      characters: { sprout },
      audio: extra.audio,
      actors: [{ id: "s", character: "sprout", x: 160, y: 230 }],
      script: [{ at: 0, actor: "s", action: "play", clip: "idle", loop: true, layer: -1 }, { at: 0.2, action: "fx", type: "sparkle", actor: "s" }, ...(extra.script ?? [])],
    }),
  );
  return file;
}

/** A sine tone as a WAV file (stereo, 48 kHz). */
function tone(path: string, seconds: number, hz = 440, amp = 0.5) {
  const n = Math.round(seconds * SAMPLE_RATE);
  const s = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) s[2 * i] = s[2 * i + 1] = amp * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE);
  writeWav(path, s);
  return path;
}

/** RMS of the left channel over [a, b) seconds. */
function rms(samples: Float32Array, a: number, b: number) {
  let sum = 0;
  const i0 = Math.round(a * SAMPLE_RATE);
  const i1 = Math.round(b * SAMPLE_RATE);
  for (let i = i0; i < i1; i++) sum += samples[2 * i] ** 2;
  return Math.sqrt(sum / (i1 - i0));
}

describe("video export helpers", () => {
  it("picks the format from the extension and builds ffmpeg arguments", () => {
    expect(videoFormat("a.mp4")).toBe("mp4");
    expect(videoFormat("out/frames")).toBe("png");
    expect(videoFormat("a.MOV")).toBe("mov");
    expect(() => videoFormat("a.avi")).toThrow(/unknown video format/);
    const webm = ffmpegArgs({ format: "webm", width: 4, height: 2, fps: 30, out: "o.webm", transparent: true, wav: "m.wav" });
    expect(webm.join(" ")).toContain("-pix_fmt yuva420p");
    expect(webm.join(" ")).toContain("-c:a libopus");
    expect(ffmpegArgs({ format: "gif", width: 4, height: 2, fps: 30, out: "o.gif", wav: "m.wav" })).not.toContain("m.wav");
  });

  it("finds the font families an SVG names", () => {
    expect(svgFontFamilies(`<text font-family="'Arial Black', Impact, sans-serif">x</text><g style="font-family: Georgia; fill:red"/>`)).toEqual(["Arial Black", "Impact", "sans-serif", "Georgia"]);
  });

  it("survives shapes with opacity entirely outside the frame (a resvg panic otherwise)", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><g opacity="0.5"><circle cx="-500" cy="-500" r="5"/></g><circle cx="900" cy="50" r="4" opacity="0.3"/><circle cx="50" cy="50" r="20" opacity="0.5"/></svg>`;
    const px = new Rasterizer({ width: 100, height: 100 }).rgba(svg);
    expect(px[(50 * 100 + 50) * 4 + 3]).toBe(128);
    expect(px[3]).toBe(0);
  });

  it("survives a clipped drawing of no size past the top of its cell in a contact sheet (plain resvg aborts)", () => {
    const d = "M70.907 -285.953C72.253 -286.174 73.532 -285.848 74.745 -284.975C73.49 -285.504 72.211 -285.83 70.907 -285.953Z";
    const cell = `<svg x="0" y="460" width="230" height="230" viewBox="1048.7104 907.288 66.26364 66.26364"><g transform="matrix(0.694 0 0 0.694 680.421 920.8)"><path d="${d}" fill="#5a1c26" stroke="#290a0e" stroke-width="2.4"/><g><clipPath id="c"><path d="${d}"/></clipPath><path d="M72.979 -286.711C72.979 -286.711 72.979 -286.711 72.979 -286.711Z" fill="#d8606a" clip-path="url(#c)"/></g></g></svg><svg x="230" y="460" width="230" height="230" viewBox="0 0 66 66"><path d="M10 10 h40 v40 h-40 Z" fill="#f00"/></svg>`;
    const px = new Rasterizer({ width: 460, height: 690 }).rgba(`<svg xmlns="http://www.w3.org/2000/svg" width="460" height="690" viewBox="0 0 460 690"><rect width="460" height="690" fill="#fff"/>${cell}</svg>`);
    // (The next cell is drawn, and nothing above them.)
    const inked = (y0: number, y1: number) => { let n = 0; for (let i = y0 * 460; i < y1 * 460; i++) if (px[i * 4 + 1] < 60) n++; return n; };
    expect(inked(460, 690)).toBeGreaterThan(1000);
    expect(inked(0, 460)).toBe(0);
  });

  it("keeps what is clipped or faded inside a nested svg (a contact sheet: it went missing)", () => {
    const body = `<g transform="translate(20 20)"><clipPath id="c"><circle cx="30" cy="30" r="20"/></clipPath><rect x="10" y="10" width="60" height="60" fill="#f00" clip-path="url(#c)"/></g><g opacity="0.5"><rect x="0" y="0" width="10" height="10" fill="#00f"/><rect x="5" y="5" width="10" height="10" fill="#00f"/></g>`;
    const page = (nest: string, b = body) => `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 300 100"><rect width="300" height="100" fill="#fff"/>${nest}${b}</svg></svg>`;
    const r = new Rasterizer({ width: 300, height: 100 });
    for (const nest of [
      `<svg x="100" y="0" width="100" height="100" viewBox="0 0 100 100">`,
      `<svg x="100" y="0" width="50" height="100" viewBox="0 0 100 100">`,
      `<svg x="100" y="0" width="80" height="100" viewBox="0 0 100 100" preserveAspectRatio="xMinYMid slice">`,
      `<svg x="100" width="60" height="100" viewBox="0 0 100 100" preserveAspectRatio="none">`,
      `<svg x="-40" y="0" width="100" height="100">`,
      `<svg width="50%" height="100%" viewBox="0 0 100 100">`,
    ]) {
      const got = r.rgba(page(nest)), plain = new Resvg(page(nest), { shapeRendering: 2 }).render().pixels;
      expect([nest, got.filter((v, i) => Math.abs(v - plain[i]) > 24).length]).toEqual([nest, 0]);
      expect([nest, got.some((v, i) => i % 4 === 1 && v < 10)]).toEqual([nest, true]);
    }
    // A viewport off the canvas is left out (its layer panicked).
    const away = r.rgba(page(`<svg x="-900" y="0" width="100" height="100" viewBox="0 0 100 100">`));
    expect(away.every((v) => v === 255)).toBe(true);
    expect(r.rgba(page(`<svg x="-900" y="0" width="100" height="100">`, `<rect width="9" height="9"/>`)).every((v) => v === 255)).toBe(true);
  });

  it("cuts a faded group holding a blurred shape to the canvas (padding it panicked resvg)", () => {
    // An effect fading in (the aura): an opacity group with a blurred shape inside.
    const blurred = `<defs><filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="18"/></filter></defs><path d="M-30 -10 L0 -60 L30 -10 Z" fill="#f80" filter="url(#s)"/><path d="M-20 -10 L0 -40 L20 -10 Z" fill="#fc0" opacity="0.4"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><g transform="matrix(1.5 0 0 1.5 100 90)"><g opacity="0.5">${blurred}</g></g><g opacity="0.5"><circle cx="20" cy="20" r="5"/></g></svg>`;
    const guarded = guardOpacity(svg);
    expect(guarded).toContain(`filter="url(#toon-canvas)" opacity="0.5"><g transform="matrix(1.5 0 0 1.5 100 90)"><defs>`);
    expect(guarded).toContain(`fill="#fc0" fill-opacity="0.4"/>`); // a shape painted once folds its opacity
    expect(guarded).toContain(`<g opacity="0.5"><rect x="100" y="50" width="1"`); // a group holding no layer gets a point
    // With the canvas not known, it is left unpadded, and the other group gets the wide pad.
    const lost = guardOpacity(svg.replace("<svg ", `<svg preserveAspectRatio="none" `));
    expect(lost).toContain(`<g opacity="0.5"><defs>`);
    expect(lost).toContain(`<g opacity="0.5"><rect x="-1000000"`);
    const px = new Rasterizer({ width: 200, height: 100 }).rgba(svg);
    expect(px[(60 * 200 + 100) * 4 + 3]).toBeGreaterThan(0);
  });

  it("cuts a faded group holding a faded text to the canvas (padding it panicked resvg)", () => {
    // A doodle drawn at 80 %: a group with opacity, and a text inside with its own.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><g transform="translate(100 60)"><g opacity="0.8"><text x="0" y="16" text-anchor="middle" font-family="sans-serif" font-size="40" fill="#333" opacity="0.8">{ }</text></g></g><g opacity="0.5"><circle cx="20" cy="20" r="5"/></g></svg>`;
    const guarded = guardOpacity(svg);
    expect(guarded).toContain(`filter="url(#toon-canvas)" opacity="0.8"><g transform="matrix(1 0 0 1 100 60)"><g opacity="0.8"><rect x="0" y="-10" width="1"`); // the text in a group of its own
    expect(guarded).toContain(`<g opacity="0.5"><rect x="100" y="50" width="1"`);
    expect(guardOpacity(svg.replace("<svg ", `<svg preserveAspectRatio="none" `))).toContain(`<g opacity="0.8"><text`);
    const px = new Rasterizer({ width: 200, height: 100 }).rgba(svg);
    expect(px[(20 * 200 + 20) * 4 + 3]).toBeGreaterThan(0);
  });

  it("survives a faded shape outside the frame under a filter (an impact frame over a set: a resvg panic otherwise)", () => {
    const f = `<filter id="f" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0 0 0 1 0"/></filter>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><defs>${f}</defs><g filter="url(#f)"><rect x="-50" y="-50" width="300" height="300" fill="#36c"/><rect x="900" y="20" width="12" height="16" fill="#fc0" opacity="0.7"/><rect x="40" y="40" width="20" height="20" fill="#fff" opacity="0.5"/><circle cx="5" cy="5" r="3" stroke="#000" opacity="0.5"/></g></svg>`;
    const guarded = guardOpacity(svg);
    expect(guarded).toContain(`<rect x="900" y="20" width="12" height="16" fill="#fc0" fill-opacity="0.7"/>`);
    // The filter's area is written out, near the canvas: a pad in it no longer changes it.
    expect(guarded).toContain(`<filter id="toon-canvas-1" filterUnits="userSpaceOnUse" x="-25" y="-25" width="150" height="150"`);
    expect(guarded).toMatch(/<g opacity="0.5"><rect x="50" y="50" [^>]*\/><circle cx="5" cy="5" r="3" stroke="#000"\/>/); // a stroked shape keeps its opacity
    const px = new Rasterizer({ width: 100, height: 100 }).rgba(svg);
    // The white square at half opacity over the grey of #36c: lighter than the background.
    expect(px[(50 * 100 + 50) * 4]).toBeGreaterThan(px[(80 * 100 + 80) * 4] + 40);
  });

  it("survives clipped or masked shapes entirely outside the frame, and keeps clip coordinates", () => {
    const clip = `<clipPath id="c"><rect x="0" y="0" width="10" height="10"/></clipPath>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><defs>${clip}<mask id="m"><rect x="-500" y="-500" width="20" height="20" fill="#fff"/></mask></defs>
      <path d="M300 300 h20 v20 h-20 Z" clip-path="url(#c)"/><g clip-path="url(#c)" transform="translate(400 0)"><circle cx="5" cy="5" r="5"/></g>
      <rect x="-500" y="-500" width="20" height="20" mask="url(#m)"/>
      <rect x="0" y="0" width="40" height="40" fill="#f00" transform="translate(40 40)" clip-path="url(#c)"/></svg>`;
    expect(guardOpacity(svg)).toContain(`<g transform="translate(40 40)" clip-path="url(#c)">`);
    const px = new Rasterizer({ width: 100, height: 100 }).rgba(svg);
    // The clip is in the shape's own coordinates (after its transform): 40..50 is red, 50..80 is not.
    expect([px[(45 * 100 + 45) * 4], px[(45 * 100 + 45) * 4 + 3]]).toEqual([255, 255]);
    expect(px[(60 * 100 + 60) * 4 + 3]).toBe(0);
    // Bounding-box clips are left alone.
    const bbox = svg.replace(`<clipPath id="c">`, `<clipPath id="c" clipPathUnits="objectBoundingBox">`);
    expect(guardOpacity(bbox)).not.toContain(`<g transform="translate(40 40)" clip-path`);
  });

  // A 100 × 100 picture, and the colour at a point of it.
  const draw = (body: string) => {
    const px = new Rasterizer({ width: 100, height: 100 }).rgba(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">${body}</svg>`);
    return (x: number, y: number) => [...px.subarray((y * 100 + x) * 4, (y * 100 + x) * 4 + 4)];
  };

  it("folds the opacity of a shape painted once into its paint: no layer", () => {
    const guard = (body: string) => guardOpacity(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">${body}</svg>`).replace(/^<svg[^>]*>|<\/svg>$/g, "");
    expect(guard(`<circle r="5" fill="#f00" opacity="0.4"/>`)).toBe(`<circle r="5" fill="#f00" fill-opacity="0.4"/>`);
    expect(guard(`<path d="M0 0 H9" fill="none" stroke="#000" opacity="0.4"/>`)).toBe(`<path d="M0 0 H9" fill="none" stroke="#000" stroke-opacity="0.4"/>`);
    expect(guard(`<g stroke="#000"><circle r="5" stroke="none" opacity="0.4"/></g>`)).toContain(`stroke="none" fill-opacity="0.4"/>`);
    // Painted twice (the stroke over the fill), or not known: the layer stays.
    for (const kept of [`<circle r="5" stroke="#000" opacity="0.4"/>`, `<g stroke="#000"><circle r="5" opacity="0.4"/></g>`, `<g fill-opacity="0.5"><circle r="5" opacity="0.4"/></g>`, `<g class="a"><circle r="5" opacity="0.4"/></g>`]) expect(guard(kept)).toContain(`<g opacity="0.4">`);
    // In a definition no pad may go: with a stroke that may come from a \`use\`, both take it.
    const used = `<defs><circle id="a" r="5" opacity="0.4"/></defs>`;
    expect(guard(`${used}<use href="#a"/>`)).toContain(`r="5" fill-opacity="0.4"/>`);
    expect(guard(`${used}<use href="#a" stroke="#000"/>`)).toContain(`r="5" fill-opacity="0.4" stroke-opacity="0.4"/>`);
  });

  it("pads a layer with a point that takes no stroke from the group (the wide pad made a layer of 16 canvases)", () => {
    const body = `<g stroke="#000" stroke-width="6" opacity="0.5" transform="rotate(30) scale(2)"><circle cx="900" cy="0" r="5"/></g>`;
    expect(guardOpacity(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">${body}</svg>`)).not.toContain("-1000000");
    expect(draw(body)(50, 50)).toEqual([0, 0, 0, 0]);
  });

  it("draws the layers inside a faded group, whatever reaches off the canvas (they were lost, or resvg panicked)", () => {
    const red = `<rect x="70" y="60" width="20" height="20" fill="#f00" stroke="#f00" opacity="0.5"/>`;
    const half = (at: (x: number, y: number) => number[], alpha: number) => {
      const [, g, b, a] = at(80, 70);
      expect([g, b]).toEqual([0, 0]);
      expect(Math.abs(a - alpha)).toBeLessThanOrEqual(2);
    };
    half(draw(`<g opacity="0.5">${red}</g>`), 64);
    // Something far to the left, at one level and at three.
    const far = `<circle cx="-900" cy="-900" r="9"/>`;
    half(draw(`<g opacity="0.5">${far}${red}</g>`), 64);
    half(draw(`<g opacity="0.5">${far}<g opacity="0.5">${far}<g opacity="0.8">${far}${red}</g></g></g>`), 25.5);
    // Seen through a rotation and a skew, undone inside.
    half(draw(`<g transform="rotate(40)"><g opacity="0.5" transform="skewX(30)"><g opacity="0.8" transform="skewX(-30) rotate(-40)">${far}${red}</g></g></g>`), 51);
    // A clip stays in the group's own coordinates.
    const clip = `<defs><clipPath id="c"><rect x="30" y="25" width="100" height="10"/></clipPath></defs>`;
    const clipped = draw(`${clip}<g transform="scale(2)" clip-path="url(#c)" opacity="0.5">${far}<g transform="scale(0.5)">${red}</g></g>`);
    expect(clipped(80, 65)[3]).toBe(64);
    expect(clipped(80, 75)[3]).toBe(0);
    // In bounding-box units, a clip is measured on the group's own drawing: not cut to the canvas.
    const box = `<defs><clipPath id="b" clipPathUnits="objectBoundingBox"><rect width="0.5" height="1"/></clipPath></defs>`;
    expect(guardOpacity(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">${box}<g clip-path="url(#b)" opacity="0.5">${red}<g opacity="0.5">${red}</g></g></svg>`)).not.toContain("toon-canvas");
  });

  it("survives blended, blurred and glowing drawings far outside the frame (a resvg panic otherwise)", () => {
    const blur = `<defs><filter id="b"><feGaussianBlur stdDeviation="2"/></filter></defs>`;
    const seen = `<rect x="40" y="40" width="20" height="20" fill="#f00"/>`;
    const alone = [255, 0, 0, 255];
    for (const off of [-900, 900]) {
      const blended = `<rect x="${off}" y="0" width="20" height="20" style="mix-blend-mode:multiply"/>`;
      const blurred = `<circle cx="${off}" cy="0" r="9" filter="url(#b)"/>`;
      const text = `<text x="${off}" y="20" font-size="12" filter="url(#b)">Hey</text>`;
      for (const far of [blended, blurred, text, `<g style="mix-blend-mode:screen">${blended}</g>`, `<g filter="url(#b)">${blurred}${blended}</g>`, `<g transform="rotate(30)" opacity="0.5">${blurred}${blended}</g>`]) {
        expect(draw(`${blur}${far}${seen}`)(50, 50)).toEqual(alone);
      }
      // In a group with a filter that reaches from there into the frame, what is in the frame is drawn.
      const [r, , , a] = draw(`${blur}<g filter="url(#b)">${blended}<g opacity="0.5">${seen}<circle cx="50" cy="50" r="2" fill="#f00"/></g></g>`)(50, 50);
      expect([r, a]).toEqual([128, 128]);
    }
  });

  it("keeps what a filter shows: its area, its edges, and where a definition is drawn", () => {
    // A blur over the whole frame has no pale edge where the layers inside it are cut.
    const at = draw(`<defs><filter id="b"><feGaussianBlur stdDeviation="3"/></filter></defs><g filter="url(#b)"><rect x="-900" y="-900" width="2000" height="2000" fill="#f00"/><g opacity="0.5"><rect x="-900" y="-900" width="2000" height="2000"/><circle r="4"/></g></g>`);
    expect(at(0, 50)).toEqual(at(50, 50));
    expect(at(99, 99)).toEqual(at(50, 50));
    // An area of its own, far off, hides the drawing: without the filter it would appear.
    const area = `<defs><filter id="a" filterUnits="userSpaceOnUse" x="900" y="0" width="50" height="50"><feOffset/></filter></defs>`;
    expect(draw(`${area}<rect width="100" height="100" fill="#f00" filter="url(#a)"/>`)(50, 50)).toEqual([0, 0, 0, 0]);
    // A definition drawn far from where it is written keeps its filter.
    const def = `<defs><filter id="w"><feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 1 0"/></filter><g id="d"><rect x="900" y="0" width="50" height="50" filter="url(#w)"/></g></defs>`;
    expect(draw(`${def}<use href="#d" x="-880"/>`)(40, 20)).toEqual([0, 0, 255, 255]);
    // The place of a `use` moves its mask with it.
    const mask = `<defs><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="20" height="100"><rect width="20" height="100" fill="#fff"/></mask><rect id="r" width="50" height="50" fill="#f00"/></defs>`;
    const moved = draw(`${mask}<use href="#r" x="40" mask="url(#m)"/>`);
    expect([moved(50, 20)[3], moved(70, 20)[3]]).toEqual([255, 0]);
  });

  it("moves a shape's blend mode with its opacity to the padded group (left on the shape, the blend was isolated)", () => {
    // Cel shading's crescent: a faded, masked rect multiplied over the actor.
    const mask = `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="20" width="60" height="70"><rect x="0" y="20" width="60" height="70" fill="#fff"/></mask>`;
    const crescent = `<rect x="0" y="20" width="60" height="70" fill="#2A2152" opacity="0.5" mask="url(#m)" style="mix-blend-mode:multiply"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><rect width="200" height="100" fill="#ffffff"/><defs>${mask}</defs><g>${crescent}</g><g opacity="0.5" mask="url(#m)"><rect x="100" y="20" width="60" height="70" style="mix-blend-mode:screen"/></g></svg>`;
    const guarded = guardOpacity(svg);
    expect(guarded).toMatch(/<g style="mix-blend-mode:multiply" opacity="0.5" mask="url\(#m\)"><rect x="100" [^>]*\/><rect x="0" y="20" width="60" height="70" fill="#2A2152"\/><\/g>/);
    expect(guarded).toContain(`<g filter="url(#toon-canvas)" opacity="0.5"><g mask="url(#m)">`); // a group holding a blend: cut to the canvas
    const px = new Rasterizer({ width: 200, height: 100 }).rgba(svg);
    // Multiplied over white at half opacity: halfway between white and the shade's colour.
    expect(px[(50 * 200 + 30) * 4]).toBeGreaterThan(130);
    expect(px[(50 * 200 + 30) * 4]).toBeLessThan(160);
  });

  it("renders a character under cel shading (a resvg panic on every frame before)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "toon-shade-"));
    const file = tinyScene(dir);
    const doc = JSON.parse(readFileSync(file, "utf8"));
    doc.lighting = { lights: [{ id: "key", type: "directional", angle: 100, glow: 0 }], shading: { light: "key" } };
    writeFileSync(file, JSON.stringify(doc));
    const ev = await loadEvaluable(file);
    const svg = frameToSVG(ev.frameAtTime(0.5));
    expect(svg).toContain("mix-blend-mode:multiply");
    const px = new Rasterizer({ width: 320, height: 240 }).rgba(svg);
    expect(px.length).toBe(320 * 240 * 4);
  });

  it("renders a glowing prop wholly outside the frame (a resvg panic before)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "toon-glow-"));
    const file = join(dir, "glow.scene.json");
    const prop = (id: string, x: number) => ({ id, art: `<rect x="-40" y="-8" width="80" height="16" fill="#ccc"/>`, x, y: 500, filter: { glow: { radius: 4, color: "#fff3c2", strength: 0.5 } } });
    writeFileSync(file, JSON.stringify({ format: "toon-scene", version: 1, width: 1920, height: 1080, fps: 10, duration: 1, background: "#000", characters: {}, actors: [], props: [prop("far", 3900), prop("near", 900)] }));
    const ev = await loadEvaluable(file);
    const svg = frameToSVG(ev.frameAtTime(0));
    const px = new Rasterizer({ width: 480, height: 270 }).rgba(svg);
    expect(px[(125 * 480 + 225) * 4]).toBeGreaterThan(150); // the near one is drawn
  });

  it("rasterises a frame as a still would (resvg, the same size, straight alpha)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "toon-video-"));
    const ev = await loadEvaluable(tinyScene(dir));
    const svg = frameToSVG({ ...ev.frameAtTime(0.5), background: undefined });
    const r = new Rasterizer({ width: 640, height: 480 });
    const px = r.rgba(svg);
    expect(px.length).toBe(640 * 480 * 4);
    expect(px[3]).toBe(0); // a transparent corner
    const ref = new Resvg(svg, { fitTo: { mode: "width", value: 640 }, font: { loadSystemFonts: false } }).render().pixels;
    expect(Buffer.compare(px, ref)).toBe(0);
  });
});

describe.skipIf(!hasFfmpeg)("audio mix (ffmpeg decodes the files)", () => {
  it("places, loops, stops, fades and ducks sounds", async () => {
    const dir = mkdtempSync(join(tmpdir(), "toon-mix-"));
    const bed = tone(join(dir, "bed.wav"), 0.5, 220, 0.5); // loops 8×
    const voice = tone(join(dir, "voice.wav"), 1, 880, 0.5);
    const mix = await mixAudio(
      [
        { src: bed, start: 0, volume: 1, loop: true, maxDuration: 4, fadeOut: 0.5, duck: 0.2 },
        { src: voice, start: 1.5, volume: 1, kind: "speech", length: 1 },
      ],
      5,
    );
    expect(mix.length).toBe(5 * SAMPLE_RATE * 2);
    const sine = 0.5 / Math.SQRT2;
    expect(rms(mix, 0.2, 1.2)).toBeCloseTo(sine, 2); // the bed alone, looping past its 0.5 s file
    expect(rms(mix, 4.1, 5)).toBe(0); // stopped at 4 s
    expect(rms(mix, 3.75, 3.95)).toBeLessThan(sine * 0.5); // fading out
    // While the voice speaks, the bed is at 20 %: total RMS = sqrt(voice² + (0.2·bed)²).
    expect(rms(mix, 1.8, 2.3)).toBeCloseTo(Math.hypot(sine, 0.2 * sine), 2);
  });
});

describe.skipIf(!hasFfmpeg)("renderVideo", () => {
  it("writes an mp4 with every frame and the audio track", async () => {
    const dir = mkdtempSync(join(tmpdir(), "toon-mp4-"));
    tone(join(dir, "pop.wav"), 0.3);
    const file = tinyScene(dir, { audio: { pop: "pop.wav" }, script: [{ at: 0.4, action: "sound", audio: "pop" }] });
    const out = join(dir, "tiny.mp4");
    const r = await renderVideo(file, { out, workers: 2 });
    expect(r).toMatchObject({ format: "mp4", frames: 10, width: 320, height: 240, audio: true });
    const probe = execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=codec_type,nb_read_frames", "-of", "csv=p=0", out], { encoding: "utf8" });
    expect(probe).toContain("video,10");
    expect(probe).toContain("audio");
  }, 60000);

  it("writes PNG frames in order, resized, and the same frame as a still", async () => {
    const dir = mkdtempSync(join(tmpdir(), "toon-png-"));
    const file = tinyScene(dir);
    const out = join(dir, "frames");
    const r = await renderVideo(file, { out, width: 160, from: 0.5, workers: 3 });
    expect(r).toMatchObject({ format: "png", frames: 5, width: 160, height: 120, audio: false });
    expect(readdirSync(out).sort()).toEqual(["00000.png", "00001.png", "00002.png", "00003.png", "00004.png"]);
    const ev = await loadEvaluable(file);
    const still = new Rasterizer({ width: 160, height: 120 }).png(frameToSVG(ev.frameAtTime(0.7)));
    expect(Buffer.compare(readFileSync(join(out, "00002.png")), still)).toBe(0);
  }, 60000);

  it("fails clearly on a missing audio file before rendering", async () => {
    const dir = mkdtempSync(join(tmpdir(), "toon-bad-"));
    const file = tinyScene(dir, { audio: { x: "missing.wav" }, script: [{ at: 0, action: "sound", audio: "x" }] });
    await expect(renderVideo(file, { out: join(dir, "x.mp4") })).rejects.toThrow(/missing\.wav/);
    expect(existsSync(join(dir, "x.mp4"))).toBe(false);
  });
});
