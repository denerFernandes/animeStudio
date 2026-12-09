import { type RenderFrame, frameToSVG } from "@anime-studio/core";
import type { Host } from "../../host";
import { join } from "../../host/path";

/**
 * Frames to pixels in the webview: the engine's SVG document (`frameToSVG`, the same string the
 * CLI rasterises with resvg and Remotion draws in its RasterFrame) decoded as an image and drawn on
 * a canvas at the output size, then encoded as PNG. Images the markup links to (`href` to files of
 * the project) are inlined as data URLs first, since an SVG drawn as an image cannot load anything.
 */

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif" };

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Resolves the files `href`s point to (project files as data URLs), cached for a render. */
export class HrefInliner {
  private cache = new Map<string, Promise<string | null>>();
  readonly missing = new Set<string>();

  /**
   * `bases`: folders relative references are tried against, in order (the folders of the scenes
   * rendered, then the project folder).
   */
  constructor(
    private host: Host,
    private bases: string[],
  ) {}

  private load(href: string): Promise<string | null> {
    let p = this.cache.get(href);
    if (!p) {
      p = (async () => {
        const ext = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(href)?.[1]?.toLowerCase() ?? "";
        const mime = MIME[ext];
        if (!mime) return null;
        const clean = decodeURIComponent(href.replace(/^file:\/\//, "").replace(/[?#].*$/, ""));
        const tries = clean.startsWith("/") || /^[A-Za-z]:\//.test(clean) ? [clean] : this.bases.map((b) => join(b, clean));
        for (const path of tries) {
          try {
            if (await this.host.exists(path)) return `data:${mime};base64,${toBase64(await this.host.readBytes(path))}`;
          } catch {
            // Try the next base.
          }
        }
        this.missing.add(href);
        return null;
      })();
      this.cache.set(href, p);
    }
    return p;
  }

  /** The SVG with every file `href` replaced by a data URL (unresolvable ones left as they are). */
  async inline(svg: string): Promise<string> {
    const re = /(\s(?:xlink:)?href\s*=\s*)(["'])(.*?)\2/g;
    const found = new Set<string>();
    for (const m of svg.matchAll(re)) {
      const v = m[3];
      if (!v || v.startsWith("#") || v.startsWith("data:") || /^(https?|blob):/i.test(v)) continue;
      found.add(v);
    }
    if (!found.size) return svg;
    const resolved = new Map<string, string>();
    for (const v of found) {
      const data = await this.load(v.replace(/&amp;/g, "&"));
      if (data) resolved.set(v, data);
    }
    return svg.replace(re, (all, pre: string, q: string, v: string) => (resolved.has(v) ? `${pre}${q}${resolved.get(v)}${q}` : all));
  }
}

/** One canvas reused for a whole render (resizing it every frame throws its memory away). */
export class Rasterizer {
  private canvas: HTMLCanvasElement | OffscreenCanvas;
  private ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

  constructor(
    readonly width: number,
    readonly height: number,
    private inliner: HrefInliner | null,
  ) {
    if (typeof OffscreenCanvas !== "undefined") this.canvas = new OffscreenCanvas(width, height);
    else {
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      this.canvas = c;
    }
    const ctx = this.canvas.getContext("2d", { willReadFrequently: false }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) throw new Error("This webview cannot draw on a canvas");
    this.ctx = ctx;
  }

  /** A frame's SVG document as the render draws it (`transparent`: without the background colour). */
  static svgOf(frame: RenderFrame, transparent: boolean): string {
    return frameToSVG(transparent ? { ...frame, background: undefined } : frame);
  }

  /** Draws a frame and returns it as PNG bytes. */
  async png(frame: RenderFrame, transparent: boolean): Promise<Uint8Array> {
    let svg = Rasterizer.svgOf(frame, transparent);
    if (this.inliner) svg = await this.inliner.inline(svg);
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try {
      const img = new Image();
      img.decoding = "sync";
      img.src = url;
      try {
        await img.decode();
      } catch {
        throw new Error("The frame's SVG could not be drawn (invalid markup in a layer, prop or effect?)");
      }
      const { ctx, width, height } = this;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
    } finally {
      URL.revokeObjectURL(url);
    }
    const blob = this.canvas instanceof HTMLCanvasElement ? await new Promise<Blob | null>((r) => (this.canvas as HTMLCanvasElement).toBlob(r, "image/png")) : await this.canvas.convertToBlob({ type: "image/png" });
    if (!blob) throw new Error("The canvas could not be encoded as PNG");
    return new Uint8Array(await blob.arrayBuffer());
  }
}
