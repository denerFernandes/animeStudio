import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { type Mat, type Vec2, apply, identity, invert, multiply } from "@anime-studio/core";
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

/**
 * A transparent shape larger than any frame: gives an opacity group bounds that meet the canvas
 * wherever the group is. resvg cuts the group's layer at 4 × 4 canvases, so it costs a layer 16 times
 * the frame: only for a group whose place on the canvas is not known.
 */
const WIDE_PAD = `<rect x="-1000000" y="-1000000" width="2000000" height="2000000" fill="#000" fill-opacity="0" stroke="none"/>`;

const TRANSFORM_ATTR = /\stransform\s*=\s*(?:"([^"]*)"|'([^']*)')/;
/** Transforms the walk does not follow: in a style, or about an origin of their own. */
const OTHER_TRANSFORM = /\stransform-(?:origin|box)\s*=|\sstyle\s*=\s*["'][^"']*(?<![-\w])(?:transform|translate|rotate|scale|zoom)(?:-origin|-box)?\s*:/;
const RAD = Math.PI / 180;

/** The matrix of an SVG `transform` list; undefined when it is not one. */
function parseTransform(list: string): Mat | undefined {
  let m = identity();
  const rest = list.replace(/([a-zA-Z]+)\s*\(([^()]*)\)[\s,]*/g, (_, fn: string, args: string) => {
    const v = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    const [a = 0, b, c] = v;
    const cos = Math.cos(a * RAD);
    const sin = Math.sin(a * RAD);
    const step: Record<string, () => Mat | undefined> = {
      matrix: () => (v.length === 6 ? (v as unknown as Mat) : undefined),
      translate: () => [1, 0, 0, 1, a, b ?? 0],
      scale: () => [a, 0, 0, b ?? a, 0, 0],
      rotate: () => (b === undefined ? [cos, sin, -sin, cos, 0, 0] : [cos, sin, -sin, cos, b - cos * b + sin * (c ?? 0), (c ?? 0) - sin * b - cos * (c ?? 0)]),
      skewX: () => [1, 0, Math.tan(a * RAD), 1, 0, 0],
      skewY: () => [1, Math.tan(a * RAD), 0, 1, 0, 0],
    };
    const t = v.length ? step[fn]?.() : undefined;
    m = t ? multiply(m, t) : ([NaN, 0, 0, 0, 0, 0] as Mat);
    return "";
  });
  return rest.trim() === "" && m.every(Number.isFinite) ? m : undefined;
}

/** `parent` with an element's own transform; undefined when either is not known. */
function within(parent: Mat | undefined, attrs: string): Mat | undefined {
  if (!parent || OTHER_TRANSFORM.test(attrs)) return undefined;
  const m = TRANSFORM_ATTR.exec(attrs);
  if (!m) return parent;
  const own = parseTransform(m[1] ?? m[2]);
  return own && multiply(parent, own);
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The canvas in the root element's units; undefined when the SVG does not say (or a style sheet may move things). */
function canvasOf(svg: string): Box | undefined {
  const root = /<svg(\s[^<>]*)>/.exec(svg)?.[1];
  if (!root || /<style[\s>]/.test(svg) || OTHER_TRANSFORM.test(root) || /\s(?:transform|preserveAspectRatio)\s*=/.test(root)) return undefined;
  const side = (name: string) => Number(new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)(?:px)?\\s*["']`).exec(root)?.[1] ?? NaN);
  const width = side("width");
  const height = side("height");
  const view = /\sviewBox\s*=\s*["']([^"']*)["']/.exec(root)?.[1].trim().split(/[\s,]+/).map(Number);
  let box: Box = { x: 0, y: 0, width, height };
  if (view) {
    const [x, y, w, h] = view;
    box = { x, y, width: w, height: h };
    if (width > 0 && height > 0) {
      // The view box is fitted in the middle of the canvas: with another aspect, the canvas shows more.
      const k = Math.min(width / w, height / h);
      box = { x: x + (w - width / k) / 2, y: y + (h - height / k) / 2, width: width / k, height: height / k };
    }
  }
  return Object.values(box).every(Number.isFinite) && box.width > 0 && box.height > 0 ? box : undefined;
}

const num = (v: number) => String(Number(v.toPrecision(9)) || 0);

/** Is the drawing flattened to a line or a point by this matrix? resvg leaves such a group out. */
const isFlat = (m: Mat) => !(Math.abs(m[0] * m[3] - m[1] * m[2]) > 1e-6 * Math.hypot(m[0], m[1]) * Math.hypot(m[2], m[3]));

/**
 * The transparent shape that gives a group bounds meeting the canvas: a point (one unit wide) at the
 * canvas's middle, in the group's own coordinates, so that its layer reaches from the drawing to there
 * and no further. It has no stroke, which it would take from the group. The wide shape when the place
 * is not known.
 */
function padFor(m: Mat | undefined, canvas: Box | undefined): string {
  if (!m || !canvas) return WIDE_PAD;
  if (isFlat(m)) return "";
  const [x, y] = apply(invert(m), [canvas.x + canvas.width / 2, canvas.y + canvas.height / 2]);
  return `<rect x="${num(x)}" y="${num(y)}" width="${num(1 / Math.hypot(m[0], m[1]))}" height="${num(1 / Math.hypot(m[2], m[3]))}" fill="#000" fill-opacity="0" stroke="none"/>`;
}

const CAP = "toon-canvas";
/** A `transform` attribute (none for a matrix that changes nothing, to the digits written). */
const matrix = (m: Mat) => {
  const list = m.map(num).join(" ");
  return list === "1 0 0 1 0 0" ? "" : ` transform="matrix(${list})"`;
};
/** The filter that does nothing, but over the canvas only. */
const capFilter = (c: Box) => `<defs><filter id="${CAP}" filterUnits="userSpaceOnUse" x="${num(c.x)}" y="${num(c.y)}" width="${num(c.width)}" height="${num(c.height)}" color-interpolation-filters="sRGB"><feOffset/></filter></defs>`;

/** The box round a box seen through a matrix. */
function boxThrough(m: Mat, b: Box): Box {
  const at = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map((p) => apply(m, p as Vec2));
  const xs = at.map((p) => p[0]);
  const ys = at.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Styles that belong to a group's layer, and to nothing inside it. */
const LAYER_STYLE = /\sstyle\s*=\s*(?:"\s*(?:(?:opacity|mix-blend-mode|isolation)\s*:[^;"]*;?\s*)*"|'\s*(?:(?:opacity|mix-blend-mode|isolation)\s*:[^;']*;?\s*)*')/;

/**
 * A group whose layer holds other layers, cut to the canvas: what opens it, and what closes it before
 * and after its own closing tag. resvg counts the place of a layer from the corner of the layer around
 * it, and cuts it at two canvases from there: with a drawing reaching far to the left of the canvas or
 * above it, the layers inside were lost, or lay outside and resvg panicked. The region of a filter is
 * the one thing that bounds a layer, so the group's opacity and blend mode move to a group around it, in
 * the canvas's own coordinates (seen through a rotation, bounds grow), with a filter that does nothing.
 * A clip or a mask stays in the group's coordinates, with such a group inside it. Undefined when that
 * cannot be done: a style of its own, or a clip in coordinates that skew the canvas too far.
 */
function cutToCanvas(parent: Mat, m: Mat, attrs: string, canvas: Box): { start: string; end: string; after: string } | undefined {
  const layer = (attrs.match(LAYER_STYLE)?.[0] ?? "") + (attrs.match(OPACITY_ATTR)?.[0] ?? "");
  const rest = attrs.replace(LAYER_STYLE, "").replace(OPACITY_ATTR, "").replace(TRANSFORM_ATTR, "");
  if (HAS_OPACITY.test(rest) || HAS_BLEND.test(rest)) return undefined;
  const filter = ` filter="url(#${CAP})"`;
  const outer = layer.trim() ? `<g${matrix(invert(parent))}${filter}${layer}>` : "";
  const own = outer ? `<g${matrix(m)}${rest}>` : `<g${attrs}>`;
  if (!HAS_CLIP.test(attrs)) return { start: outer + own, end: "", after: outer && "</g>" };
  const seen = boxThrough(m, boxThrough(invert(m), canvas));
  if (seen.x < canvas.x - 0.9 * canvas.width || seen.y < canvas.y - 0.9 * canvas.height) return undefined;
  return { start: `${outer}${own}<g${matrix(invert(m))}${filter}><g${matrix(m)}>`, end: "</g></g>", after: outer && "</g>" };
}

/** A tag of the SVG: closing slash, name, attributes (a quoted value may hold a `>`), self-closing slash. */
const TAG = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^<>"'])*?)(\/?)>/g;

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

/** Shapes whose `opacity` may be folded into their paint. */
const FOLDABLE = new Set(["path", "circle", "ellipse", "rect", "polygon", "polyline", "line"]);
const OPACITY_ATTR = /\sopacity\s*=\s*(?:"([^"]*)"|'([^']*)')/;
/** What keeps an opacity as it is: other layers, styles and classes (paints not read here), markers. */
const NOT_FOLDED = /\s(?:fill-opacity|stroke-opacity|filter|clip-path|mask|style|class|marker(?:-\w+)?)\s*=/;

/** What a shape takes from the elements around it: does it have a fill, and a stroke? Undefined: not known. */
interface Paint {
  fill: boolean | undefined;
  stroke: boolean | undefined;
}

/** SVG's own: black fill, no stroke. */
const PLAIN: Paint = { fill: true, stroke: false };

const FILL_ATTR = /\sfill\s*=\s*["']\s*([^"']*?)\s*["']/;
const STROKE_ATTR = /\sstroke\s*=\s*["']\s*([^"']*?)\s*["']/;
const UNREAD_PAINT = /\s(?:style|class|fill-opacity|stroke-opacity)\s*=/;

/** The paint inside an element (or of a shape), given the paint around it. */
function paintOf(from: Paint, attrs: string): Paint {
  if (UNREAD_PAINT.test(attrs)) return { fill: undefined, stroke: undefined };
  const own = (attr: RegExp, around: boolean | undefined) => {
    const v = attr.exec(attrs)?.[1];
    return v === undefined || v === "inherit" ? around : v !== "none";
  };
  return { fill: own(FILL_ATTR, from.fill), stroke: own(STROKE_ATTR, from.stroke) };
}

/**
 * A self-closing shape's `opacity` moved into its `fill-opacity` or `stroke-opacity`, when it has only
 * one of the two: painted once, it is the same drawing, without a layer. Undefined when it cannot be.
 * Where no pad may go (`must`: under a filter, in a definition) an off-canvas layer would panic resvg:
 * a shape that takes a stroke from elsewhere, or may, has its opacity moved into both.
 */
function foldOpacity(attrs: string, name: string, from: Paint, must: boolean): string | undefined {
  const m = OPACITY_ATTR.exec(attrs);
  if (!m || !FOLDABLE.has(name) || NOT_FOLDED.test(attrs)) return undefined;
  const v = Number(m[1] ?? m[2]);
  const { fill, stroke } = paintOf(from, attrs);
  const paints = stroke === false ? ["fill"] : stroke && (fill === false || name === "line") ? ["stroke"] : must && !/\sstroke\s*=/.test(attrs) ? ["fill", "stroke"] : [];
  if (!Number.isFinite(v) || !paints.length) return undefined;
  return `<${name}${attrs.replace(m[0], paints.map((x) => ` ${x}-opacity="${Math.max(0, Math.min(1, v))}"`).join(""))}/>`;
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

/** What a `use` draws, and where: harmless on the group around it, but needed on the element. */
const USE_ATTRS = /\s(?:(?:xlink:)?href|x|y|width|height)\s*=\s*(?:"[^"]*"|'[^']*')/g;

/**
 * Where the groups (and faded `use` elements) are, by offset, whose layer holds another layer; and the
 * paint that shapes in definitions may count on from the `use` elements drawing them.
 */
function readLayers(svg: string): { holders: Set<number>; defined: Paint } {
  const found = new Set<number>();
  let strokes = false;
  const uses: number[] = [];
  let inDefs = false;
  const open: { layer: number | undefined; hidden: boolean; paint: Paint }[] = [];
  for (const { 1: closing, 2: name, 3: attrs, 4: self, index } of svg.matchAll(TAG)) {
    if (closing) {
      open.pop();
      continue;
    }
    const parent = open.at(-1);
    const hidden = (parent?.hidden ?? false) || (NO_PAD.has(name) && name !== "text");
    // A nested svg is clipped to its viewport: a layer too.
    const layer = HAS_OPACITY.test(attrs) || HAS_CLIP.test(attrs) || HAS_FILTER.test(attrs) || HAS_BLEND.test(attrs) || (name === "svg" && open.length > 0);
    if (hidden) inDefs ||= layer && name !== "filter";
    else if (layer && parent?.layer !== undefined) found.add(parent.layer);
    if (!hidden && name === "use") uses.push(layer ? index : -1, parent?.layer ?? -1);
    const paint = paintOf(parent?.paint ?? PLAIN, attrs);
    if (name === "use" && paint.stroke !== false) strokes = true;
    if (!self) open.push({ layer: layer ? index : parent?.layer, hidden, paint });
  }
  // What a `use` draws may have layers of its own.
  if (inDefs) for (const at of uses) if (at >= 0) found.add(at);
  return { holders: found, defined: { fill: undefined, stroke: strokes ? undefined : false } };
}

/**
 * Prepares a frame's SVG for resvg, whose layers (an element with `opacity`, `clip-path`, `mask`, a
 * blend mode or a filter is drawn on one) are slow when they are large, and panic — an abort that
 * takes the whole process down, in resvg-js ≤ 2.7 — when what they hold lies outside the canvas or is
 * clipped away. What is drawn stays the same.
 *
 * - A shape painted once (a fill or a stroke, not both) takes its `opacity` in its paint: no layer.
 * - A group, or any other shape in a group of its own, gets a transparent point at the canvas's
 *   middle, which gives the layer bounds that meet the canvas.
 * - A group whose layer holds other layers is cut to the canvas (`cutToCanvas`).
 * - Where the place on the canvas is not known (a style sheet, a nested svg, a `transform` in a style)
 *   a shape larger than any frame takes the point's place: safe, and slow.
 *
 * Nothing is added inside definitions, clips or masks, nor under a filter (it would grow the filter's
 * region): there, a shape's opacity moves into its paint whenever it can. A self-closing shape with a
 * blend mode is left as it is: in a group with its opacity, the blend would be isolated (a multiply
 * over nothing: the cel shading's crescents, a grade, a light's glow). Clips and masks are left alone
 * in a frame that has any in bounding-box units (the pad would change that box).
 */
export function guardOpacity(svg: string): string {
  const clips = !/(?:clipPathUnits|maskContentUnits)\s*=\s*["']objectBoundingBox/.test(svg);
  if (!svg.includes("opacity") && !(clips && (svg.includes("clip-path") || svg.includes("mask")))) return svg;
  if (svg.includes("<!--")) svg = svg.replace(/<!--[\s\S]*?-->/g, "");
  const canvas = canvasOf(svg);
  const { holders, defined } = readLayers(svg);
  let cut = false;
  // For each open element: may its content be padded, its matrix to the root (when known), what
  // closes with it, before and after its closing tag, and the paint its shapes take from it.
  const open: { pads: boolean; m: Mat | undefined; end: string; after: string; paint: Paint }[] = [];
  const out = svg.replace(TAG, (tag, closing: string, name: string, attrs: string, self: string, offset: number) => {
    if (closing) {
      const e = open.pop();
      return `${e?.end ?? ""}${tag}${e?.after ?? ""}`;
    }
    const parent = open.at(-1);
    const from = parent ? parent.m : identity();
    const paint = parent?.paint ?? PLAIN;
    const allowed = parent?.pads ?? true;
    // A shape painted once takes its opacity in its paint: no layer, so nothing to pad.
    const folded = self ? foldOpacity(attrs, name, paint, !allowed) : undefined;
    if (folded) return folded;
    const padHere = allowed && !NO_PAD.has(name) && !HAS_FILTER.test(attrs);
    const guarded = HAS_OPACITY.test(attrs) || (clips && HAS_CLIP.test(attrs));
    // An svg inside the root has a viewport of its own: not followed.
    const m = name === "svg" && parent ? undefined : within(from, attrs);
    const flat = m !== undefined && isFlat(m);
    const holder = holders.has(offset);
    const shell = holder && padHere && !flat && canvas && from && m && (name === "g" || name === "use") && (clips || !HAS_CLIP.test(attrs)) ? cutToCanvas(from, m, attrs, canvas) : undefined;
    if (shell) {
      cut = true;
      if (self) return `${shell.start}<${name}${attrs.match(USE_ATTRS)?.join("") ?? ""}/>${shell.end}</g>${shell.after}`;
      open.push({ pads: true, m, end: shell.end, after: shell.after, paint: paintOf(paint, attrs) });
      return shell.start;
    }
    // A layer holding others that is not cut to the canvas starts nobody knows where: the wide pads,
    // for it and inside it. A guarded group holding a filtered element (or a faded text) gets none,
    // nor does anything inside it: resvg sizes the group's layer by the pads and panics.
    const lost = holder && !flat;
    const filtered = lost && guarded && padHere && name === "g" && !self && layeredInside(svg, offset + tag.length);
    if (!self) open.push({ pads: padHere && !filtered, m: lost ? undefined : m, end: "", after: "", paint: paintOf(allowed && NO_PAD.has(name) && name !== "text" ? defined : paint, attrs) });
    if (!guarded || !padHere || filtered) return tag;
    const pad = padFor(lost ? undefined : m, canvas);
    if (name === "g" && !self) return `${tag}${pad}`;
    if (self && LEAVES.has(name)) {
      if (HAS_BLEND.test(attrs)) return tag;
      const moved: string[] = (attrs.match(MOVED) ?? []).filter((a: string) => clips || !/^\s*(?:clip-path|mask)/.test(a));
      if (!moved.some((a: string) => !/^\s*transform/.test(a))) return tag; // opacity in a style: rare on a leaf, left as it is
      return `<g${moved.join("")}>${pad}<${name}${moved.reduce((rest: string, a: string) => rest.replace(a, ""), attrs)}/></g>`;
    }
    return tag;
  });
  return cut && canvas ? out.replace(/<svg\s[^<>]*>/, (root) => root + capFilter(canvas)) : out;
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
