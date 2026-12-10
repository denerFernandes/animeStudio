import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";

/**
 * SVG → pixels with resvg (a native module, no browser and no system tool). resvg can load every
 * system font, but that costs about a second per frame; instead the families a frame names are
 * looked up once with fontconfig (`fc-list` / `fc-match`) and only those files are loaded.
 */

export interface RasterOptions {
  /** Output size in pixels (the SVG is scaled to fit `width`). */
  width: number;
  height: number;
  /** Extra font files or folders, searched before the system fonts (for reproducible renders). */
  fonts?: string[];
  /** Called once when fontconfig is missing and every system font has to be loaded instead (slow). */
  onWarning?: (message: string) => void;
}

const GENERIC = ["sans-serif", "serif", "monospace", "cursive", "fantasy"] as const;

/** Every font family named in an SVG's `font-family` attributes and styles. */
export function svgFontFamilies(svg: string): string[] {
  const found = new Set<string>();
  for (const m of svg.matchAll(/font-family\s*(?:=\s*"([^"]*)"|=\s*'([^']*)'|:\s*([^;"}>]*))/g)) {
    for (const raw of (m[1] ?? m[2] ?? m[3] ?? "").split(",")) {
      const name = raw.trim().replace(/^['"]|['"]$/g, "").replace(/&quot;|&apos;|&#39;/g, "").trim();
      if (name) found.add(name);
    }
  }
  return [...found];
}

const fontFileRe = /\.(ttf|otf|ttc|otc)$/i;

function filesIn(path: string): string[] {
  if (!existsSync(path)) return [];
  if (!statSync(path).isDirectory()) return fontFileRe.test(path) ? [path] : [];
  return readdirSync(path, { recursive: true, encoding: "utf8" })
    .filter((f) => fontFileRe.test(f))
    .map((f) => join(path, f));
}

/** Resolves font families to files, caching each answer for the life of the process. */
export class FontResolver {
  private files = new Map<string, string[]>();
  private generic = new Map<string, string>();
  private extra: string[];
  readonly fontconfig: boolean;

  constructor(extra: string[] = []) {
    this.extra = extra.flatMap(filesIn);
    let ok = false;
    try {
      execFileSync("fc-match", ["--version"], { stdio: "ignore" });
      ok = true;
    } catch {
      ok = false;
    }
    this.fontconfig = ok;
  }

  private fc(args: string[]): string {
    try {
      return execFileSync(args[0], args.slice(1), { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      return "";
    }
  }

  /** Every file of a family (all its weights and styles), or [] when the system does not have it. */
  familyFiles(family: string): string[] {
    let hit = this.files.get(family);
    if (!hit) {
      hit = this.fontconfig
        ? this.fc(["fc-list", family, "file"])
            .split("\n")
            .map((l) => l.trim().replace(/:$/, ""))
            .filter((l) => fontFileRe.test(l))
        : [];
      this.files.set(family, hit);
    }
    return hit;
  }

  /** The family fontconfig picks for a generic name (sans-serif → Verdana on a Mac) and its file. */
  genericFamily(name: (typeof GENERIC)[number]): string | undefined {
    if (!this.fontconfig) return undefined;
    if (!this.generic.has(name)) this.generic.set(name, this.fc(["fc-match", "-f", "%{family[0]}", name]).trim());
    return this.generic.get(name) || undefined;
  }

  /** resvg's font options for one SVG. */
  fontOptions(svg: string) {
    const families = svgFontFamilies(svg);
    if (!families.length) return { loadSystemFonts: false, fontFiles: this.extra };
    if (!this.fontconfig) return { loadSystemFonts: true, fontFiles: this.extra };
    const files = new Set(this.extra);
    const g: Partial<Record<(typeof GENERIC)[number], string>> = {};
    for (const name of GENERIC) {
      const fam = this.genericFamily(name);
      if (!fam) continue;
      g[name] = fam;
      if (families.includes(name) || name === "sans-serif") for (const f of this.familyFiles(fam)) files.add(f);
    }
    for (const fam of families) if (!(GENERIC as readonly string[]).includes(fam)) for (const f of this.familyFiles(fam)) files.add(f);
    return {
      loadSystemFonts: false,
      fontFiles: [...files],
      defaultFontFamily: g["sans-serif"],
      sansSerifFamily: g["sans-serif"],
      serifFamily: g.serif,
      monospaceFamily: g.monospace,
      cursiveFamily: g.cursive,
      fantasyFamily: g.fantasy,
    };
  }
}

/** A transparent shape larger than any frame: gives an opacity group bounds that meet the canvas. */
const OPACITY_PAD = `<rect x="-1000000" y="-1000000" width="2000000" height="2000000" fill="#000" fill-opacity="0"/>`;
const HAS_OPACITY = /\sopacity\s*=|\sstyle\s*=\s*["'][^"']*(?<![-\w])opacity\s*:/;
/** `clip-path` and `mask` attributes crash resvg the same way when the clipped drawing is off the canvas. */
const HAS_CLIP = /\s(?:clip-path|mask)\s*=/;
const LEAVES = new Set(["path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "use", "image"]);

/** Elements whose content must not get the pad: definitions, and geometry a pad would change. */
const NO_PAD = new Set(["defs", "clipPath", "mask", "pattern", "symbol", "marker", "filter", "linearGradient", "radialGradient", "text"]);
const HAS_FILTER = /\sfilter\s*=|\sstyle\s*=\s*["'][^"']*(?<![-\w])filter\s*:/;
/** A blend mode (or an isolated group): resvg draws the element on a layer of its own, like a filter. */
const HAS_BLEND = /\s(?:mix-blend-mode|isolation)\s*=|\sstyle\s*=\s*["'][^"']*(?<![-\w])(?:mix-blend-mode|isolation)\s*:/;
/** The attributes moved from a self-closing shape to the padded group wrapped around it. */
const MOVED = /\s(?:opacity|clip-path|mask|transform)\s*=\s*(?:"[^"]*"|'[^']*')/g;

/** Shapes whose `opacity` equals a `fill-opacity` when they have no stroke. */
const FOLDABLE = new Set(["path", "circle", "ellipse", "rect", "polygon"]);
const OPACITY_ATTR = /\sopacity\s*=\s*(?:"([^"]*)"|'([^']*)')/;

/** A self-closing shape's `opacity` moved into its `fill-opacity`, if it has no stroke, filter, clip or mask. */
function foldOpacity(tag: string, attrs: string, name: string): string {
  const m = OPACITY_ATTR.exec(attrs);
  if (!m || /\s(?:fill-opacity|stroke|filter|clip-path|mask|style)\s*=/.test(attrs.replace(/\sstroke\s*=\s*["']none["']/, ""))) return tag;
  const v = Number(m[1] ?? m[2]);
  if (!Number.isFinite(v)) return tag;
  return `<${name}${attrs.replace(m[0], ` fill-opacity="${Math.max(0, Math.min(1, v))}"`)}/>`;
}

/**
 * Does the element whose content starts at `from` (up to its closing tag) hold an element resvg draws
 * on a layer of its own sized by the group: one with a filter or a blend mode, or a text with its own
 * opacity, clip or mask (a faded doodle's "{ }")?
 */
function layeredInside(svg: string, from: number): boolean {
  const tags = /<(\/?)([a-zA-Z][\w:-]*)(\s[^<>]*?)?(\/?)>/g;
  tags.lastIndex = from;
  let depth = 0;
  for (let m = tags.exec(svg); m; m = tags.exec(svg)) {
    if (m[1]) {
      if (depth-- === 0) return false;
      continue;
    }
    const attrs = m[3] ?? "";
    if (HAS_FILTER.test(attrs) || HAS_BLEND.test(attrs)) return true;
    if (m[2] === "text" && (HAS_OPACITY.test(attrs) || HAS_CLIP.test(attrs))) return true;
    if (!m[4]) depth++;
  }
  return false;
}

/**
 * Works around a resvg panic (an abort that takes the whole process down, in resvg-js ≤ 2.7) on an
 * element or group with `opacity`, `clip-path` or `mask` whose drawing lies entirely outside the
 * canvas (or is clipped away): such a group gets a transparent shape covering the canvas, and such a
 * self-closing shape is wrapped in a group that takes those attributes (and its `transform`, so a
 * clip keeps its coordinates) with the shape inside. Not inside definitions, clips or masks, and not
 * under a filter (the pad would grow the filter region), nor in a group holding a filtered element
 * or a text with its own opacity, clip or mask (resvg would size the group by the pad and panic).
 * Where no pad may go, a self-closing shape with no stroke has its `opacity` turned into
 * `fill-opacity` instead (an off-canvas faded shape under a filter panics too). A self-closing shape
 * with a blend mode is left as it is: wrapped, its opacity and mask would move to a group that
 * isolates the blend (a multiply over nothing), and resvg places a layer nested in a padded group's
 * layer as if that layer started at the canvas's corner — off its bounds, it panics (the cel
 * shading's crescents, a grade, a light's glow).
 * Clips and masks are left alone in a frame
 * that has any in bounding-box units (the pad would change that box). The pixels are unchanged.
 */
export function guardOpacity(svg: string): string {
  const clips = !/(?:clipPathUnits|maskContentUnits)\s*=\s*["']objectBoundingBox/.test(svg);
  if (!svg.includes("opacity") && !(clips && (svg.includes("clip-path") || svg.includes("mask")))) return svg;
  // For each open element: may its content be padded?
  const open: boolean[] = [];
  return svg.replace(/<(\/?)([a-zA-Z][\w:-]*)(\s[^<>]*?)?(\/?)>/g, (tag, closing: string, name: string, attrs = "", self: string, offset: number) => {
    if (closing) {
      open.pop();
      return tag;
    }
    const allowed = open.length ? open[open.length - 1] : true;
    const padHere = allowed && !NO_PAD.has(name) && !HAS_FILTER.test(attrs);
    const guarded = HAS_OPACITY.test(attrs) || (clips && HAS_CLIP.test(attrs));
    // A guarded group holding a filtered element (or a faded text) gets no pad, nor does anything
    // inside it: resvg sizes the group's layer by the pads and panics (resvg-js 2.6).
    const filtered = guarded && padHere && name === "g" && !self && layeredInside(svg, offset + tag.length);
    if (!self) open.push(padHere && !filtered);
    // Where no pad may go (under a filter), a shape with no stroke takes its opacity as fill-opacity:
    // the same pixels, and no layer of its own for resvg to size (an off-canvas one panics there).
    if (self && !allowed && FOLDABLE.has(name)) return foldOpacity(tag, attrs, name);
    if (!guarded || !padHere || filtered) return tag;
    if (name === "g" && !self) return `${tag}${OPACITY_PAD}`;
    if (self && LEAVES.has(name)) {
      if (HAS_BLEND.test(attrs)) return tag;
      const moved: string[] = (attrs.match(MOVED) ?? []).filter((a: string) => clips || !/^\s*(?:clip-path|mask)/.test(a));
      if (!moved.some((a: string) => !/^\s*transform/.test(a))) return tag; // opacity in a style: rare on a leaf, left as it is
      return `<g${moved.join("")}>${OPACITY_PAD}<${name}${moved.reduce((rest: string, a: string) => rest.replace(a, ""), attrs)}/></g>`;
    }
    return tag;
  });
}

/** Renders SVG frames to RGBA pixels or PNG files at one size. */
export class Rasterizer {
  readonly fonts: FontResolver;
  private warned = false;

  constructor(private opts: RasterOptions) {
    this.fonts = new FontResolver(opts.fonts);
  }

  private render(svg: string) {
    const font = this.fonts.fontOptions(svg);
    if (font.loadSystemFonts && !this.warned) {
      this.warned = true;
      this.opts.onWarning?.("fontconfig (fc-match) was not found: loading every system font for frames with text, which is slow. Install fontconfig or pass --fonts <dir>.");
    }
    return new Resvg(guardOpacity(svg), { fitTo: { mode: "width", value: this.opts.width }, font, shapeRendering: 2, textRendering: 1, imageRendering: 0 }).render();
  }

  /** Straight (not premultiplied) RGBA, `width × height × 4` bytes. */
  rgba(svg: string): Buffer {
    const img = this.render(svg);
    const { width, height } = this.opts;
    if (img.width === width && img.height === height) return img.pixels;
    // The SVG's aspect differs from the output's: pad or crop to the exact frame size.
    const out = Buffer.alloc(width * height * 4);
    const rows = Math.min(height, img.height);
    const cols = Math.min(width, img.width) * 4;
    for (let y = 0; y < rows; y++) img.pixels.copy(out, y * width * 4, y * img.width * 4, y * img.width * 4 + cols);
    return out;
  }

  png(svg: string): Buffer {
    return this.render(svg).asPng();
  }
}
