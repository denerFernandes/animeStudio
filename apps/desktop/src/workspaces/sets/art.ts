import { namespaceIds, sanitizeSvg } from "@anime-studio/core";

/**
 * Art for layers and props (pure): checking SVG markup typed or pasted by the user, turning an SVG
 * file or an image into `art` the engine draws everywhere.
 *
 * Images are embedded (`<image href="data:image/…;base64,…">`): the engine's sanitizer only lets
 * local (`#id`) and embedded (`data:image/…`) links through, so a file path would draw nothing in
 * the app, the CLI or Remotion. The imported file is also copied into the project's `assets/`
 * folder and remembered in the set's editor state, so the original stays with the project.
 */

export interface ArtCheck {
  /** Markup that cannot be drawn (not well-formed): the message. */
  error: string | null;
  /** Parts the engine's sanitizer removes (scripts, event handlers, outside links). */
  removed: boolean;
}

/**
 * Checks art markup: well-formed as the inside of an `<svg>` (with `parse`, the DOM's XML parser —
 * pass `new DOMParser()` in the browser) and unchanged by the engine's sanitizer.
 */
export function checkArt(art: string, parse?: { parseFromString(s: string, type: "image/svg+xml"): Document }): ArtCheck {
  let error: string | null = null;
  if (parse) {
    const doc = parse.parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${art}</svg>`, "image/svg+xml");
    const err = doc.getElementsByTagName("parsererror")[0];
    if (err) error = (err.textContent ?? "Not well-formed SVG").replace(/\s+/g, " ").replace(/^.*?error[^:]*:\s*/i, "").trim().slice(0, 200) || "Not well-formed SVG";
  }
  return { error, removed: sanitizeSvg(art) !== art };
}

/** A file name's kind of art, or null. */
export function artKind(name: string): "svg" | "image" | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "svg") return "svg";
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) return "image";
  return null;
}

export const IMAGE_MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

const num = (v: string | undefined): number | undefined => {
  if (v === undefined) return undefined;
  const n = Number.parseFloat(v);
  return Number.isFinite(n) && !/%/.test(v) ? n : undefined;
};

export interface ImportedArt {
  art: string;
  width: number;
  height: number;
}

/**
 * An SVG file's drawing as art: the root `<svg>`'s content, sanitized, with its ids prefixed
 * (`prefix`, so two imported drawings' gradients never clash), mapped from its `viewBox` to its
 * size and placed with its top-left corner at the origin.
 */
export function svgFileToArt(text: string, prefix: string): ImportedArt {
  const src = text
    .replace(/<\?xml[\s\S]*?\?>/g, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const open = /<svg\b((?:[^>"']|"[^"]*"|'[^']*')*)>/i.exec(src);
  if (!open) throw new Error("This file has no <svg> element.");
  const close = src.lastIndexOf("</svg>");
  const inner = close > open.index ? src.slice(open.index + open[0].length, close) : "";
  const attrs = open[1];
  const attr = (k: string) => {
    const m = new RegExp(`(?:^|\\s)${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(attrs);
    return m ? (m[1] ?? m[2]) : undefined;
  };
  const vb = attr("viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  const hasVb = vb && vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0;
  const width = num(attr("width")) ?? (hasVb ? vb![2] : 300);
  const height = num(attr("height")) ?? (hasVb ? vb![3] : 150);
  const body = namespaceIds(sanitizeSvg(inner.trim()), prefix);
  if (!body.trim()) throw new Error("The SVG has nothing to draw.");
  let transform = "";
  if (hasVb) {
    const sx = width / vb![2];
    const sy = height / vb![3];
    const parts: string[] = [];
    if (sx !== 1 || sy !== 1) parts.push(`scale(${+sx.toFixed(6)} ${+sy.toFixed(6)})`);
    if (vb![0] || vb![1]) parts.push(`translate(${-vb![0]} ${-vb![1]})`);
    transform = parts.join(" ");
  }
  return { art: transform ? `<g transform="${transform}">${body}</g>` : body, width, height };
}

/** An image as art: embedded, its top-left corner at the origin, at its pixel size. */
export function imageToArt(mime: string, base64: string, width: number, height: number): ImportedArt {
  if (!/^image\/(png|jpeg|gif|webp)$/.test(mime)) throw new Error(`Unsupported image type ${mime}: use PNG, JPEG, GIF or WebP.`);
  return { art: `<image href="data:${mime};base64,${base64}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none"/>`, width, height };
}

/** Moves art so that a point of it is at the origin (`translate`). */
export function offsetArt(art: string, dx: number, dy: number): string {
  if (!dx && !dy) return art;
  return `<g transform="translate(${+dx.toFixed(2)} ${+dy.toFixed(2)})">${art}</g>`;
}

/** Bytes as base64 (chunked: large images do not overflow the call stack). */
export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** The size of embedded images in art, in bytes (to warn about very large set files). */
export function embeddedBytes(art: string): number {
  let n = 0;
  for (const m of art.matchAll(/data:image\/[\w+.-]+;base64,([A-Za-z0-9+/=]+)/g)) n += Math.floor((m[1].length * 3) / 4);
  return n;
}

/** Art for display in a text editor: embedded image data shortened. */
export function elideData(art: string): string {
  return art.replace(/(data:image\/[\w+.-]+;base64,)([A-Za-z0-9+/=]{64,})/g, (_, head: string, data: string) => `${head}…(${Math.round((data.length * 3) / 4 / 1024)} KB)`);
}

/** Pixel size of a PNG, JPEG, GIF or WebP from its header, or null (the browser decodes the rest). */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const u32 = (i: number) => ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
  const u16le = (i: number) => bytes[i] | (bytes[i + 1] << 8);
  const u16be = (i: number) => (bytes[i] << 8) | bytes[i + 1];
  if (bytes.length > 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { width: u32(16), height: u32(20) };
  if (bytes.length > 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return { width: u16le(6), height: u16le(8) };
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) return null;
      const marker = bytes[i + 1];
      const len = u16be(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { width: u16be(i + 7), height: u16be(i + 5) };
      i += 2 + len;
    }
    return null;
  }
  if (bytes.length > 30 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") {
    const kind = String.fromCharCode(...bytes.subarray(12, 16));
    if (kind === "VP8X") return { width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)), height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) };
    if (kind === "VP8 ") return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    if (kind === "VP8L") {
      const b = bytes.subarray(21, 25);
      return { width: 1 + (((b[1] & 0x3f) << 8) | b[0]), height: 1 + (((b[3] & 0xf) << 10) | (b[2] << 2) | ((b[1] & 0xc0) >> 6)) };
    }
  }
  return null;
}
