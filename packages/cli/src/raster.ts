import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { type Mat, type Vec2, apply, identity, invert, multiply, svgBounds } from "@anime-studio/core";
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
  if (!root || /<style[\s>]/.test(svg) || OTHER_TRANSFORM.test(root) || /\stransform\s*=|\spreserveAspectRatio\s*=\s*["'](?!\s*xMidYMid(?:\s+meet)?\s*["'])/.test(root)) return undefined;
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

/** The size a percentage is of: the view box of an svg, or its width and height. */
function viewSize(attrs: string, own?: [number, number]): [number, number] | undefined {
  const view = attrOf(attrs, "viewBox")?.trim().split(/[\s,]+/).map(Number);
  const [w, h] = view ? [view[2], view[3]] : (own ?? ["width", "height"].map((k) => Number.parseFloat(attrOf(attrs, k) ?? "")));
  return w > 0 && h > 0 ? [w, h] : undefined;
}

/**
 * The viewport of an svg inside another (`size`: what its percentages are of): where it is, and the
 * matrix of what it holds. Undefined when that is not said plainly.
 */
function viewportOf(attrs: string, size: [number, number] | undefined): { box: Box; m: Mat } | undefined {
  if (OTHER_TRANSFORM.test(attrs) || TRANSFORM_ATTR.test(attrs) || /\sstyle\s*=/.test(attrs)) return undefined;
  const length = (name: string, i: number, otherwise: string) => {
    const [, v, unit] = /^\s*(-?[\d.]+(?:e-?\d+)?)(px|%)?\s*$/.exec(attrOf(attrs, name) ?? otherwise) ?? [];
    return v === undefined ? NaN : unit === "%" ? (Number(v) / 100) * (size?.[i] ?? NaN) : Number(v);
  };
  const box = { x: length("x", 0, "0"), y: length("y", 1, "0"), width: length("width", 0, "100%"), height: length("height", 1, "100%") };
  if (!Object.values(box).every(Number.isFinite) || !(box.width > 0 && box.height > 0)) return undefined;
  const view = attrOf(attrs, "viewBox")?.trim().split(/[\s,]+/).map(Number);
  if (!view) return { box, m: [1, 0, 0, 1, box.x, box.y] };
  const [x, y, w, h] = view;
  if (view.length !== 4 || !view.every(Number.isFinite) || !(w > 0 && h > 0)) return undefined;
  const aspect = (attrOf(attrs, "preserveAspectRatio") ?? "").trim();
  let kx = box.width / w, ky = box.height / h;
  if (aspect === "none") return { box, m: [kx, 0, 0, ky, box.x - x * kx, box.y - y * ky] };
  const [, ax, ay, fit] = /^x(Min|Mid|Max)Y(Min|Mid|Max)(?:\s+(meet|slice))?$/.exec(aspect || "xMidYMid") ?? [];
  if (!ax) return undefined;
  kx = ky = fit === "slice" ? Math.max(kx, ky) : Math.min(kx, ky);
  const part = { Min: 0, Mid: 0.5, Max: 1 } as Record<string, number>;
  return { box, m: [kx, 0, 0, ky, box.x + (box.width - w * kx) * part[ax] - x * kx, box.y + (box.height - h * ky) * part[ay] - y * ky] };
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
/** The same with a margin round the canvas, under a filter (a blur brings in what is beyond the edge). */
const CAP_AROUND = "toon-around";
const MARGIN = 0.25;
/** A box with a margin round it, as a part of its size. */
const widened = (b: Box, by: number): Box => ({ x: b.x - by * b.width, y: b.y - by * b.height, width: (1 + 2 * by) * b.width, height: (1 + 2 * by) * b.height });
/** A `transform` attribute (none for a matrix that changes nothing, to the digits written). */
const matrix = (m: Mat) => {
  const list = m.map(num).join(" ");
  return list === "1 0 0 1 0 0" ? "" : ` transform="matrix(${list})"`;
};
/** A filter that does nothing, but over a box only. */
const capFilter = (id: string, c: Box) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="${num(c.x)}" y="${num(c.y)}" width="${num(c.width)}" height="${num(c.height)}" color-interpolation-filters="sRGB"><feOffset/></filter>`;

/** The box round a box seen through a matrix. */
function boxThrough(m: Mat, b: Box): Box {
  const at = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map((p) => apply(m, p as Vec2));
  const xs = at.map((p) => p[0]);
  const ys = at.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/**
 * How far to the left of the canvas or above it (in canvases) a layer may start: up to `NEAR`, the
 * layers in it are whole; up to `REACH`, they may miss a part of the canvas, but resvg does not panic
 * (it cuts them at two canvases from that corner, and the pad is at the canvas's middle).
 */
const NEAR = 0.9;
const REACH = 1.4;
const startsWithin = (b: Box, c: Box, limit: number) => b.x >= c.x - limit * c.width && b.y >= c.y - limit * c.height;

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
function cutToCanvas(parent: Mat, m: Mat, attrs: string, canvas: Box, blurred: boolean): { start: string; end: string; after: string; around: boolean } | undefined {
  const layer = (attrs.match(LAYER_STYLE)?.[0] ?? "") + (attrs.match(OPACITY_ATTR)?.[0] ?? "");
  const rest = attrs.replace(LAYER_STYLE, "").replace(OPACITY_ATTR, "").replace(TRANSFORM_ATTR, "");
  if (HAS_OPACITY.test(rest) || HAS_BLEND.test(rest)) return undefined;
  const fits = (margin: number, limit: number) => !HAS_CLIP.test(attrs) || startsWithin(boxThrough(m, boxThrough(invert(m), widened(canvas, margin))), canvas, limit);
  if (!fits(0, REACH)) return undefined;
  const around = blurred && fits(MARGIN, NEAR);
  const filter = ` filter="url(#${around ? CAP_AROUND : CAP})"`;
  const outer = layer.trim() ? `<g${matrix(invert(parent))}${filter}${layer}>` : "";
  const own = outer ? `<g${matrix(m)}${rest}>` : `<g${attrs}>`;
  if (!HAS_CLIP.test(attrs)) return { start: outer + own, end: "", after: outer && "</g>", around };
  return { start: `${outer}${own}<g${matrix(invert(m))}${filter}><g${matrix(m)}>`, end: "</g></g>", after: outer && "</g>", around };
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
/** The attributes moved from a shape (or a text) to the padded group wrapped around it. */
const MOVED = /\s(?:opacity|clip-path|mask|transform)\s*=\s*(?:"[^"]*"|'[^']*')/g;

/**
 * A shape's attributes parted in two: what makes its layer (with its `transform`, so that a clip keeps
 * its coordinates), for the group around it, and the rest. The blend mode goes with the layer: left on
 * the shape, it would blend with nothing but the group. Undefined when they cannot be parted.
 */
function layerAttrs(attrs: string, clips: boolean): { moved: string; rest: string } | undefined {
  const style = attrs.match(LAYER_STYLE)?.[0] ?? "";
  let rest = attrs.replace(LAYER_STYLE, "");
  const moved = (rest.match(MOVED) ?? []).filter((a) => clips || !/^\s*(?:clip-path|mask)/.test(a));
  for (const a of moved) rest = rest.replace(a, "");
  if (HAS_OPACITY.test(rest) || HAS_BLEND.test(rest) || OTHER_TRANSFORM.test(rest) || !(style || moved.some((a) => !/^\s*transform/.test(a)))) return undefined;
  return { moved: style + moved.join(""), rest };
}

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

const FILTER_ATTR = /\sfilter\s*=\s*(?:"\s*url\(\s*['"]?#([^)'"]+)['"]?\s*\)\s*"|'\s*url\(\s*"?#([^)'"]+)"?\s*\)\s*')/;
/** A drawing that cannot be measured from its tags. */
const UNMEASURED = /<(?:style|svg|foreignObject|symbol)\b/;

const attrOf = (attrs: string, name: string): string | undefined => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attrs);
  return m ? (m[1] ?? m[2]) : undefined;
};

/** The offset of the closing tag of the element whose content starts at `from`. */
function contentEnd(svg: string, from: number): number {
  const tags = new RegExp(TAG.source, "g");
  tags.lastIndex = from;
  let depth = 0;
  for (let t = tags.exec(svg); t; t = tags.exec(svg)) {
    if (t[1] && depth-- === 0) return t.index;
    if (!t[1] && !t[4]) depth++;
  }
  return svg.length;
}

/**
 * The box of a drawing as resvg takes it for a filter's area: at each group, the box round the
 * children's boxes seen through the group's transform (looser than `svgBounds` when they are turned).
 */
function looseBounds(markup: string): Box | undefined {
  const open: { m: Mat | undefined; box: Box | undefined; hidden: boolean }[] = [{ m: identity(), box: undefined, hidden: false }];
  let known = true;
  const add = (b: Box | undefined) => {
    const top = open[open.length - 1];
    if (!b || top.hidden) return;
    if (!top.box) return void (top.box = b);
    const [x, y] = [Math.min(top.box.x, b.x), Math.min(top.box.y, b.y)];
    top.box = { x, y, width: Math.max(top.box.x + top.box.width, b.x + b.width) - x, height: Math.max(top.box.y + top.box.height, b.y + b.height) - y };
  };
  const close = () => {
    const e = open.length > 1 ? open.pop() : undefined;
    if (e?.box && e.m) add(boxThrough(e.m, e.box));
  };
  for (const { 1: closing, 2: name, 3: attrs, 4: self } of markup.matchAll(TAG)) {
    if (closing) {
      close();
      continue;
    }
    const m = within(identity(), attrs);
    if (!m) known = false;
    if (self) {
      const b = LEAVES.has(name) ? svgBounds(`<${name}${attrs.replace(TRANSFORM_ATTR, "")}/>`) : undefined;
      if (b && m) add(boxThrough(m, { x: b[0], y: b[1], width: b[2] - b[0], height: b[3] - b[1] }));
    } else open.push({ m, box: undefined, hidden: open[open.length - 1].hidden || NO_PAD.has(name) });
  }
  return known ? open[0].box : undefined;
}

/** Measures the drawings of one frame that have a filter: the area each filter covers. */
class FilterAreas {
  private elements = new Map<string, { attrs: string; name: string; from: number; self: boolean } | undefined>();

  constructor(private svg: string) {}

  /**
   * The filter of an element with its area written out and cut to near the canvas (`<filter>` with the
   * id `id`): inside it, a pad no longer changes the area, and the layers have a known place. Empty
   * when it covers nothing on the canvas, undefined when what it draws would change.
   */
  near(attrs: string, area: Box, m: Mat, canvas: Box, id: string): string | undefined {
    const ref = FILTER_ATTR.exec(attrs);
    const filter = ref ? this.byId(ref[1] ?? ref[2]) : undefined;
    if (!filter || filter.self) return undefined;
    const steps = this.svg.slice(filter.from, contentEnd(this.svg, filter.from));
    if (/\sprimitiveUnits\s*=/.test(filter.attrs) || /<fe\w+(?=[^>]*\s(?:x|y|width|height)\s*=)/.test(steps)) return undefined;
    // With a margin round it, for what a blur or a shadow brings in; less when, seen through a
    // rotation or a skew, that would start too far from the canvas.
    let box: Box | undefined;
    for (const [margin, limit] of [[MARGIN, NEAR], [0.1, NEAR], [0, REACH]]) {
      const seen = boxThrough(invert(m), widened(canvas, margin));
      const x = Math.max(area.x, seen.x);
      const y = Math.max(area.y, seen.y);
      const b = { x, y, width: Math.min(area.x + area.width, seen.x + seen.width) - x, height: Math.min(area.y + area.height, seen.y + seen.height) - y };
      if (!(b.width > 0 && b.height > 0)) return "";
      if (!startsWithin(boxThrough(m, b), canvas, limit)) continue;
      box = b;
      break;
    }
    if (!box) return undefined;
    const own = filter.attrs.replace(/\s(?:id|x|y|width|height|filterUnits)\s*=\s*(?:"[^"]*"|'[^']*')/g, "");
    return `<filter id="${id}" filterUnits="userSpaceOnUse" x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}"${own}>${steps}</filter>`;
  }

  /** The element with an id: its tag, and where its content starts. */
  private byId(id: string) {
    if (!this.elements.has(id)) {
      let found: { attrs: string; name: string; from: number; self: boolean } | undefined;
      for (const q of [`id="${id}"`, `id='${id}'`]) {
        const at = this.svg.indexOf(` ${q}`);
        const start = at < 0 ? -1 : this.svg.lastIndexOf("<", at);
        if (start < 0) continue;
        const tag = new RegExp(TAG.source, "y");
        tag.lastIndex = start;
        const t = tag.exec(this.svg);
        if (t) found = { name: t[2], attrs: t[3], self: !!t[4], from: start + t[0].length };
        break;
      }
      this.elements.set(id, found);
    }
    return this.elements.get(id);
  }

  /**
   * The drawing with what `svgBounds` does not measure turned into what it does: a text into a box
   * larger than it can be, an image into its box, a `use` into what it draws. Undefined when it cannot be.
   */
  private measurable(markup: string, depth = 0): string | undefined {
    if (depth > 4 || UNMEASURED.test(markup) || OTHER_TRANSFORM.test(markup)) return undefined;
    let ok = true;
    const at = (attrs: string, name: string) => Number.parseFloat(attrOf(attrs, name) ?? "0") || 0;
    const placed = (attrs: string) => (attrOf(attrs, "transform") ? ` transform="${attrOf(attrs, "transform")}"` : "");
    const out = markup
      .replace(/<text\b((?:"[^"]*"|'[^']*'|[^<>"'])*)>([\s\S]*?)<\/text>/g, (_, attrs: string, inner: string) => {
        const size = Math.max(...[...`${attrs}${inner}`.matchAll(/font-size\s*[=:]\s*["']?\s*([\d.]+)/g)].map((v) => Number(v[1])), 0);
        if (!size || /<tspan[^>]*\s(?:x|y|dx|dy)\s*=|<textPath/.test(inner)) ok = false;
        // An em a character, on the side its anchor says (on both when that comes from elsewhere).
        const wide = size * (inner.replace(/<[^>]*>/g, "").length + 1);
        const anchor = /text-anchor\s*:/.test(attrs) ? undefined : attrOf(attrs, "text-anchor");
        const [before, after] = anchor === "start" ? [0, wide] : anchor === "end" ? [wide, 0] : anchor === "middle" ? [wide / 2, wide / 2] : [wide, wide];
        return `<rect x="${at(attrs, "x") - before}" y="${at(attrs, "y") - 1.5 * size}" width="${before + after}" height="${2 * size}"${placed(attrs)}/>`;
      })
      .replace(/<image\b/g, "<rect")
      .replace(/<use\b((?:"[^"]*"|'[^']*'|[^<>"'])*?)\/?>(?:\s*<\/use>)?/g, (_, attrs: string) => {
        const id = (attrOf(attrs, "href") ?? attrOf(attrs, "xlink:href"))?.replace(/^#/, "");
        const target = id ? this.byId(id) : undefined;
        const inside = target && this.measurable(this.markupOf(target.name, target.attrs, target.from, target.self), depth + 1);
        if (target && inside === undefined) ok = false;
        return `<g${placed(attrs)}><g transform="translate(${at(attrs, "x")} ${at(attrs, "y")})">${inside ?? ""}</g></g>`;
      });
    return ok ? out : undefined;
  }

  private markupOf(name: string, attrs: string, from: number, self: boolean): string {
    return self ? `<${name}${attrs}/>` : `<${name}${attrs}>${this.svg.slice(from, contentEnd(this.svg, from))}</${name}>`;
  }

  /**
   * The area the filter of an element covers, in the element's own coordinates (its content starts at
   * `from`), and whether the whole drawing lies in it (it is cut to it); undefined when it is not known.
   */
  of(name: string, attrs: string, from: number, self: boolean): { area: Box; whole: boolean } | undefined {
    const ref = FILTER_ATTR.exec(attrs);
    const filter = ref ? this.byId(ref[1] ?? ref[2]) : undefined;
    if (filter?.name !== "filter") return undefined;
    const user = attrOf(filter.attrs, "filterUnits") === "userSpaceOnUse";
    const part = (key: string, or: number) => {
      const v = attrOf(filter.attrs, key)?.trim();
      if (v === undefined) return user ? Number.NaN : or;
      return v.endsWith("%") ? (user ? Number.NaN : Number(v.slice(0, -1)) / 100) : Number(v);
    };
    const [x, y, width, height] = [part("x", -0.1), part("y", -0.1), part("width", 1.2), part("height", 1.2)];
    if (![x, y, width, height].every(Number.isFinite)) return undefined;
    if (user) return { area: { x, y, width, height }, whole: false };
    const drawing = this.measurable(this.markupOf(name, attrs.replace(TRANSFORM_ATTR, ""), from, self));
    const b = drawing === undefined ? undefined : looseBounds(drawing);
    if (!b) return undefined;
    return { area: { x: b.x + x * b.width, y: b.y + y * b.height, width: width * b.width, height: height * b.height }, whole: x <= 0 && y <= 0 && x + width >= 1 && y + height >= 1 };
  }
}

/** Does a box reach more than half a canvas out of the canvas? */
const reachesOut = (b: Box, c: Box) =>
  b.x < c.x - c.width / 2 || b.x + b.width > c.x + 1.5 * c.width || b.y < c.y - c.height / 2 || b.y + b.height > c.y + 1.5 * c.height;

/** The part two boxes share. */
function overlap(a: Box, b: Box): Box {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x), height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) };
}

const apart = (a: Box, b: Box) => a.x + a.width < b.x || a.x > b.x + b.width || a.y + a.height < b.y || a.y > b.y + b.height;

/**
 * Does an area seen through a matrix lie wholly more than half a canvas away from the canvas (a filter
 * around it may still move it a little)? Compared along the canvas's axes and along the area's own.
 */
function isAway(area: Box, m: Mat, c: Box): boolean {
  const around = widened(c, 0.5);
  return apart(boxThrough(m, area), around) || apart(area, boxThrough(invert(m), around));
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
 *   The shape's blend mode goes to that group too: left on the shape, it would blend with nothing.
 * - A group whose layer holds other layers is cut to the canvas (`cutToCanvas`).
 * - A filter that covers nothing near the canvas is taken off: nothing of it shows. One on a group with
 *   other layers in it that reaches far out has its area written out, near the canvas (`FilterAreas`).
 * - Where the place on the canvas is not known (a style sheet, a `transform` in a style)
 *   a shape larger than any frame takes the point's place: safe, and slow.
 *
 * Nothing is added inside definitions, clips or masks, nor under a filter whose area is that of its
 * drawing (it would grow): there, a shape's opacity moves into its paint whenever it can. Clips and masks
 * are left alone in a frame that has any in bounding-box units (the pad would change that box).
 */
export function guardOpacity(svg: string): string {
  const clips = !/(?:clipPathUnits|maskContentUnits)\s*=\s*["']objectBoundingBox/.test(svg);
  const nested = svg.indexOf("<svg", svg.indexOf("<svg") + 1) > 0;
  if (!nested && !/opacity|mix-blend-mode|isolation|filter/.test(svg) && !(clips && (svg.includes("clip-path") || svg.includes("mask")))) return svg;
  if (svg.includes("<!--")) svg = svg.replace(/<!--[\s\S]*?-->/g, "");
  const canvas = canvasOf(svg);
  const { holders, defined } = readLayers(svg);
  const areas = new FilterAreas(svg);
  const filters: string[] = [];
  let cut = false;
  let cutAround = false;
  // For each open element: may its content be padded, its matrix to the root (when known), what
  // closes with it, before and after its closing tag, the paint its shapes take from it, and the part
  // of the canvas it is drawn in (all of it, but inside a nested svg).
  const open: { pads: boolean; hidden: boolean; blurred: boolean; m: Mat | undefined; lost: boolean; end: string; after: string; paint: Paint; size?: [number, number]; view: Box | undefined }[] = [];
  const out = svg.replace(TAG, (tag, closing: string, name: string, attrs: string, self: string, offset: number) => {
    if (closing) {
      const e = open.pop();
      return `${e?.end ?? ""}${tag}${e?.after ?? ""}`;
    }
    const parent = open.at(-1);
    const from = parent ? parent.m : identity();
    const view = parent ? parent.view : canvas;
    const paint = parent?.paint ?? PLAIN;
    const allowed = parent?.pads ?? true;
    // The x and y of a `use` move its clip and its mask too: they go into its transform.
    if (name === "use" && HAS_CLIP.test(attrs) && /\s[xy]\s*=/.test(attrs) && !OTHER_TRANSFORM.test(attrs)) {
      const [x, y] = ["x", "y"].map((k) => Number(attrOf(attrs, k) ?? 0));
      if (Number.isFinite(x) && Number.isFinite(y)) {
        attrs = `${attrs.replace(TRANSFORM_ATTR, "").replace(/\s[xy]\s*=\s*(?:"[^"]*"|'[^']*')/g, "")} transform="${attrOf(attrs, "transform") ?? ""} translate(${x} ${y})"`;
        tag = `<${name}${attrs}${self}>`;
      }
    }
    // An svg inside the root has a viewport of its own.
    const port = name === "svg" && parent ? viewportOf(attrs, parent.size) : undefined;
    const m = name === "svg" && parent ? from && port && multiply(from, port.m) : within(from, attrs);
    // In a definition: drawn elsewhere, or not at all.
    const hidden = (parent?.hidden ?? false) || (NO_PAD.has(name) && name !== "text");
    // Under a filter that draws.
    const blurred = parent?.blurred ?? false;
    if (name === "svg") {
      // A viewport cuts what it holds on a layer, as a clip does: gone when it is off the canvas (the
      // layer would panic), or else with a point for the bounds of that layer.
      const size = viewSize(attrs, port && [port.box.width, port.box.height]);
      const pads = parent?.pads ?? true;
      const seen = port && from && boxThrough(from, port.box);
      const away = seen && view && !hidden && !blurred && apart(seen, view);
      const inner = seen && view ? overlap(seen, view) : view;
      // One holding other layers is cut to what is seen of it, as a group is (see `cutToCanvas`).
      const cell = !self && !away && inner && m && !isFlat(m) && !hidden && !blurred && holders.has(offset) ? widened(inner, 0.01) : undefined;
      if (!self) open.push({ pads, hidden, blurred, m, lost: parent?.lost ?? false, end: cell ? "</g></g>" : "", after: away ? "</g>" : "", paint: paintOf(paint, attrs), size, view: inner });
      if (away) return self ? "" : `<g display="none">${tag}`;
      if (cell && m) {
        const id = `${CAP}-${filters.length + 1}`;
        filters.push(capFilter(id, cell));
        return `${tag}<g${matrix(invert(m))} filter="url(#${id})"><g${matrix(m)}>${pads ? padFor(m, inner!) : ""}`;
      }
      return parent && m && inner && pads && !self ? `${tag}${padFor(m, inner)}` : tag;
    }
    // A filter that covers nothing near the canvas goes: what it draws on is not seen, and its layer would panic.
    if (view && m && !hidden && !isFlat(m) && FILTER_ATTR.test(attrs)) {
      const start = offset + tag.length;
      const found = areas.of(name, attrs, start, !!self);
      const area = found?.area;
      const box = area && boxThrough(m, area);
      const id = `${CAP}-${filters.length + 1}`;
      const rewrite = area && !self && holders.has(offset) && !parent?.lost && (reachesOut(boxThrough(m, area), view) || HAS_CLIP.test(svg.slice(start, contentEnd(svg, start))));
      const near = area && (isAway(area, m, view) ? "" : rewrite ? areas.near(attrs, area, m, view, id) : undefined);
      if (near === "") {
        // (What the area cuts off must not appear.)
        attrs = found?.whole ? attrs.replace(FILTER_ATTR, "") : `${attrs.replace(FILTER_ATTR, "").replace(/\sdisplay\s*=\s*(?:"[^"]*"|'[^']*')/, "")} display="none"`;
        tag = `<${name}${attrs}${self}>`;
      } else if (near) {
        filters.push(near);
        open.push({ pads: true, hidden, blurred: true, m, lost: false, end: "", after: "", paint: paintOf(paint, attrs), size: parent?.size, view });
        return `<${name}${attrs.replace(FILTER_ATTR, ` filter="url(#${id})"`)}>`;
      }
    }
    // A shape painted once takes its opacity in its paint: no layer, so nothing to pad.
    const folded = self ? foldOpacity(attrs, name, paint, !allowed) : undefined;
    if (folded) return folded;
    const padHere = allowed && (!NO_PAD.has(name) || name === "text") && !HAS_FILTER.test(attrs);
    const guarded = HAS_OPACITY.test(attrs) || HAS_BLEND.test(attrs) || (clips && HAS_CLIP.test(attrs));
    const flat = m !== undefined && isFlat(m);
    const holder = holders.has(offset);
    const shell = holder && padHere && !flat && !parent?.lost && canvas && from && m && (name === "g" || name === "use") && (clips || !HAS_CLIP.test(attrs)) ? cutToCanvas(from, m, attrs, canvas, blurred) : undefined;
    if (shell) {
      if (shell.around) cutAround = true;
      else cut = true;
      if (self) return `${shell.start}<${name}${attrs.match(USE_ATTRS)?.join("") ?? ""}/>${shell.end}</g>${shell.after}`;
      open.push({ pads: true, hidden, blurred, m, lost: false, end: shell.end, after: shell.after, paint: paintOf(paint, attrs), size: parent?.size, view });
      return shell.start;
    }
    // A layer holding others that is not cut to the canvas starts nobody knows where: the wide pads,
    // for it and inside it. A guarded group holding a filtered element (or a faded text) gets none,
    // nor does anything inside it: resvg sizes the group's layer by the pads and panics.
    const lost = (parent?.lost ?? false) || (holder && !flat);
    const filtered = lost && guarded && padHere && name === "g" && !self && layeredInside(svg, offset + tag.length);
    // A text is wrapped as a self-closing shape is: its own group takes what makes the layer.
    const wrapped = guarded && padHere && !filtered && ((self && LEAVES.has(name)) || name === "text") ? layerAttrs(attrs, clips) : undefined;
    if (!self) open.push({ pads: padHere && !filtered && name !== "text", hidden, blurred: blurred || HAS_FILTER.test(attrs), m, lost, end: "", after: wrapped ? "</g>" : "", paint: paintOf(allowed && NO_PAD.has(name) && name !== "text" ? defined : paint, attrs), size: parent?.size, view });
    if (!guarded || !padHere || filtered) return tag;
    const pad = padFor(lost ? undefined : m, view);
    if (name === "g" && !self) return `${tag}${pad}`;
    if (!wrapped) return tag;
    return `<g${wrapped.moved}>${pad}<${name}${wrapped.rest}${self}>${self ? "</g>" : ""}`;
  });
  if (cut && canvas) filters.push(capFilter(CAP, canvas));
  if (cutAround && canvas) filters.push(capFilter(CAP_AROUND, widened(canvas, MARGIN)));
  return filters.length ? out.replace(/<svg\s[^<>]*>/, (root) => `${root}<defs>${filters.join("")}</defs>`) : out;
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
