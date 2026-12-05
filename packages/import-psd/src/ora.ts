import { unzipSync } from "fflate";
import type { Layer, LayeredImage } from "./layers";
import { decodePng } from "./png";

/**
 * Reads an OpenRaster file (`.ora`: a zip with `stack.xml` and one PNG per layer) — what Krita,
 * GIMP and MyPaint write. The layer tree comes from `stack.xml` (`<stack>` groups, `<layer>`
 * pixel layers with `name`, `x`, `y`, `opacity`, `visibility`, `composite-op`); each layer's
 * PNG is decoded to RGBA. Text, vector and filter layers that a program also writes as a PNG are
 * read as their pixels.
 */
export function readOra(input: Uint8Array | ArrayBuffer): LayeredImage {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch (e) {
    throw new Error(`not an OpenRaster file (cannot unzip: ${(e as Error).message})`);
  }
  const stack = files["stack.xml"];
  if (!stack) throw new Error("not an OpenRaster file (no stack.xml)");
  const xml = new TextDecoder().decode(stack);
  const root = parseXml(xml);
  const image = root.find((n) => n.tag === "image");
  if (!image) throw new Error("OpenRaster stack.xml has no <image> element");
  const width = Number(image.attrs.w);
  const height = Number(image.attrs.h);
  if (!(width > 0 && height > 0)) throw new Error("OpenRaster <image> needs positive w and h");

  const convert = (nodes: XmlElement[], dx: number, dy: number): Layer[] => {
    const out: Layer[] = [];
    for (const n of nodes) {
      if (n.tag !== "stack" && n.tag !== "layer") continue;
      const opacity = n.attrs.opacity === undefined ? 1 : Math.max(0, Math.min(1, Number(n.attrs.opacity)));
      const layer: Layer = {
        name: n.attrs.name ?? "",
        hidden: n.attrs.visibility === "hidden",
        opacity: Number.isFinite(opacity) ? opacity : 1,
        blend: n.attrs["composite-op"] ?? "svg:src-over",
      };
      const x = dx + (Number(n.attrs.x) || 0);
      const y = dy + (Number(n.attrs.y) || 0);
      if (n.tag === "stack") layer.children = convert(n.children, x, y);
      else {
        const src = n.attrs.src;
        const png = src ? files[src] : undefined;
        if (png) {
          const rgba = decodePng(png);
          layer.image = { left: x, top: y, ...rgba };
        }
      }
      out.push(layer);
    }
    return out;
  };
  const top = image.children.find((n) => n.tag === "stack");
  return { width, height, layers: top ? convert(top.children, 0, 0) : [] };
}

interface XmlElement {
  tag: string;
  attrs: Record<string, string>;
  children: XmlElement[];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e] ?? m),
  );

/** A tiny XML element parser: enough for `stack.xml` (elements and attributes; text, comments and declarations skipped). */
function parseXml(xml: string): XmlElement[] {
  const root: XmlElement = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\/\s*([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  for (const m of xml.matchAll(re)) {
    if (m[1]) {
      if (stack.length > 1) stack.pop();
    } else if (m[2]) {
      const attrs: Record<string, string> = {};
      for (const a of (m[3] ?? "").matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = unescape(a[2] ?? a[3] ?? "");
      const el: XmlElement = { tag: m[2], attrs, children: [] };
      stack[stack.length - 1].children.push(el);
      if (!m[4]) stack.push(el);
    }
  }
  return root.children;
}
