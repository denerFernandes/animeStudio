import { XMLParser } from "fast-xml-parser";
import { SVGPathData, SVGShapes } from "svg-pathdata";
import { type Mat, apply, fromTRS, identity, multiply } from "@anime-studio/core";
import { staticTransform } from "./transform";
import type { LottieBezier, LottieShape } from "./types";

/**
 * SVG markup → Lottie content. Each drawable element becomes one Lottie shape group (its path, its
 * fill and stroke, its full transform and opacity), so a part's art is a flat list of groups in
 * draw order. Embedded raster images (`<image href="data:image/…">`) cannot live inside a shape
 * layer: they split the art into pieces, each image its own piece.
 */
export type Piece =
  | { kind: "shapes"; groups: LottieShape[] }
  | { kind: "image"; href: string; width: number; height: number; matrix: Mat; opacity: number };

type XmlNode = Record<string, unknown> & { ":@"?: Record<string, string> };

const ATTR = "@_";
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: ATTR,
  preserveOrder: true,
  trimValues: false,
  allowBooleanAttributes: true,
  processEntities: true,
});

const tagOf = (n: XmlNode) => Object.keys(n).find((k) => k !== ":@")!;
const childrenOf = (n: XmlNode) => (Array.isArray(n[tagOf(n)]) ? (n[tagOf(n)] as XmlNode[]) : []);
const attrsOf = (n: XmlNode) => n[":@"] ?? {};

/** Paint state inherited down the tree, as SVG resolves it. */
interface Style {
  fill: string;
  stroke: string;
  strokeWidth: number;
  fillOpacity: number;
  strokeOpacity: number;
  fillRule: "nonzero" | "evenodd";
  lineCap: string;
  lineJoin: string;
  miterLimit: number;
  dash?: number[];
}

const INITIAL: Style = {
  fill: "#000",
  stroke: "none",
  strokeWidth: 1,
  fillOpacity: 1,
  strokeOpacity: 1,
  fillRule: "nonzero",
  lineCap: "butt",
  lineJoin: "miter",
  miterLimit: 4,
};

/** The CSS named colours most likely in drawings (the rest are warned about and drawn black). */
const NAMED: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00",
  orange: "#ffa500", purple: "#800080", pink: "#ffc0cb", brown: "#a52a2a", gray: "#808080", grey: "#808080",
  silver: "#c0c0c0", gold: "#ffd700", navy: "#000080", teal: "#008080", maroon: "#800000", olive: "#808000",
  lime: "#00ff00", aqua: "#00ffff", cyan: "#00ffff", fuchsia: "#ff00ff", magenta: "#ff00ff", beige: "#f5f5dc",
  ivory: "#fffff0", khaki: "#f0e68c", tan: "#d2b48c", salmon: "#fa8072", coral: "#ff7f50", tomato: "#ff6347",
  crimson: "#dc143c", indigo: "#4b0082", violet: "#ee82ee", orchid: "#da70d6", plum: "#dda0dd", lavender: "#e6e6fa",
  skyblue: "#87ceeb", steelblue: "#4682b4", royalblue: "#4169e1", darkblue: "#00008b", lightblue: "#add8e6",
  darkgreen: "#006400", lightgreen: "#90ee90", forestgreen: "#228b22", seagreen: "#2e8b57", darkgray: "#a9a9a9",
  darkgrey: "#a9a9a9", lightgray: "#d3d3d3", lightgrey: "#d3d3d3", dimgray: "#696969", whitesmoke: "#f5f5f5",
  chocolate: "#d2691e", sienna: "#a0522d", peru: "#cd853f", wheat: "#f5deb3", linen: "#faf0e6", snow: "#fffafa",
  hotpink: "#ff69b4", deeppink: "#ff1493", darkred: "#8b0000", firebrick: "#b22222", turquoise: "#40e0d0",
};

/** A CSS colour → RGBA 0–1, or undefined for `none` / unreadable values. */
export function parseColor(value: string): [number, number, number, number] | undefined {
  const v = value.trim().toLowerCase();
  if (v === "none" || v === "transparent" || v === "") return undefined;
  const hex = NAMED[v] ?? v;
  let m = /^#([0-9a-f]{3,8})$/.exec(hex);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
    if (h.length !== 6 && h.length !== 8) return undefined;
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
    return [n(0), n(2), n(4), h.length === 8 ? n(6) : 1];
  }
  m = /^rgba?\(([^)]*)\)$/.exec(v);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    const ch = (s: string) => (s.endsWith("%") ? Number(s.slice(0, -1)) / 100 : Number(s) / 255);
    const rgb = parts.slice(0, 3).map(ch);
    const a = parts[3] === undefined ? 1 : parts[3].endsWith("%") ? Number(parts[3].slice(0, -1)) / 100 : Number(parts[3]);
    if (rgb.length === 3 && rgb.every(Number.isFinite) && Number.isFinite(a)) return [rgb[0], rgb[1], rgb[2], a];
  }
  m = /^hsla?\(([^)]*)\)$/.exec(v);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    const h = ((Number(parts[0].replace("deg", "")) % 360) + 360) % 360;
    const s = Number(parts[1]?.replace("%", "")) / 100;
    const l = Number(parts[2]?.replace("%", "")) / 100;
    const a = parts[3] === undefined ? 1 : parts[3].endsWith("%") ? Number(parts[3].slice(0, -1)) / 100 : Number(parts[3]);
    if ([h, s, l, a].every(Number.isFinite)) {
      const c = (1 - Math.abs(2 * l - 1)) * s;
      const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
      const mm = l - c / 2;
      const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
      return [r + mm, g + mm, b + mm, a];
    }
  }
  return undefined;
}

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;
const numbers = (s: string | undefined) => (s?.match(NUMBER) ?? []).map(Number);

/** An SVG `transform` attribute → matrix (unknown functions skipped). */
export function parseTransform(t: string | undefined): Mat {
  let m = identity();
  if (!t) return m;
  for (const [, fn, args] of t.matchAll(/([A-Za-z]+)\s*\(([^)]*)\)/g)) {
    const a = numbers(args);
    let n: Mat | undefined;
    if (fn === "matrix" && a.length === 6) n = [a[0], a[1], a[2], a[3], a[4], a[5]];
    else if (fn === "translate" && a.length >= 1) n = [1, 0, 0, 1, a[0], a[1] ?? 0];
    else if (fn === "scale" && a.length >= 1) n = [a[0], 0, 0, a[1] ?? a[0], 0, 0];
    else if (fn === "rotate" && a.length >= 1) {
      n = fromTRS(0, 0, a[0]);
      if (a.length === 3) n = multiply(multiply([1, 0, 0, 1, a[1], a[2]], n), [1, 0, 0, 1, -a[1], -a[2]]);
    } else if (fn === "skewX" && a.length === 1) n = [1, 0, Math.tan((a[0] * Math.PI) / 180), 1, 0, 0];
    else if (fn === "skewY" && a.length === 1) n = [1, Math.tan((a[0] * Math.PI) / 180), 0, 1, 0, 0];
    if (n) m = multiply(m, n);
  }
  return m;
}

/** SVG path data → Lottie sub-paths (curves, arcs and quadratics converted to cubics). */
export function pathToBeziers(d: string): LottieBezier[] {
  const out: LottieBezier[] = [];
  let cur: LottieBezier | undefined;
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  const close = () => {
    if (!cur) return;
    const n = cur.v.length;
    // A closing segment back onto the first vertex: merge the two.
    if (cur.c && n > 1) {
      const [fx, fy] = cur.v[0];
      const [lx, ly] = cur.v[n - 1];
      if (Math.abs(fx - lx) < 1e-6 && Math.abs(fy - ly) < 1e-6) {
        cur.i[0] = cur.i[n - 1];
        cur.v.pop();
        cur.i.pop();
        cur.o.pop();
      }
    }
    if (cur.v.length) out.push(cur);
    cur = undefined;
  };
  const start = () => {
    cur = { c: false, v: [[x, y]], i: [[0, 0]], o: [[0, 0]] };
    sx = x;
    sy = y;
  };
  let commands;
  try {
    commands = new SVGPathData(d).toAbs().normalizeST().qtToC().aToC().commands;
  } catch {
    return [];
  }
  for (const c of commands) {
    switch (c.type) {
      case SVGPathData.MOVE_TO:
        close();
        x = c.x;
        y = c.y;
        start();
        break;
      case SVGPathData.CLOSE_PATH:
        if (cur) {
          cur.c = true;
          close();
        }
        x = sx;
        y = sy;
        break;
      case SVGPathData.HORIZ_LINE_TO:
      case SVGPathData.VERT_LINE_TO:
      case SVGPathData.LINE_TO: {
        if (!cur) start();
        const nx = "x" in c ? c.x : x;
        const ny = "y" in c ? c.y : y;
        x = nx;
        y = ny;
        cur!.v.push([x, y]);
        cur!.i.push([0, 0]);
        cur!.o.push([0, 0]);
        break;
      }
      case SVGPathData.CURVE_TO: {
        if (!cur) start();
        const k = cur!;
        k.o[k.o.length - 1] = [c.x1 - x, c.y1 - y];
        x = c.x;
        y = c.y;
        k.v.push([x, y]);
        k.i.push([c.x2 - x, c.y2 - y]);
        k.o.push([0, 0]);
        break;
      }
      default:
        break;
    }
  }
  close();
  return out;
}

/** A sub-path through a matrix (vertices and tangents). */
function transformBezier(b: LottieBezier, m: Mat): LottieBezier {
  const lin = (p: [number, number]): [number, number] => [m[0] * p[0] + m[2] * p[1], m[1] * p[0] + m[3] * p[1]];
  return { c: b.c, v: b.v.map((p) => apply(m, p) as [number, number]), i: b.i.map(lin), o: b.o.map(lin) };
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
export const roundBezier = (b: LottieBezier): LottieBezier => ({
  c: b.c,
  v: b.v.map(([x, y]) => [r3(x), r3(y)]),
  i: b.i.map(([x, y]) => [r3(x), r3(y)]),
  o: b.o.map(([x, y]) => [r3(x), r3(y)]),
});

/** The `style` attribute's declarations. */
function styleDeclarations(style: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!style) return out;
  for (const decl of style.split(";")) {
    const i = decl.indexOf(":");
    if (i > 0) out[decl.slice(0, i).trim().toLowerCase()] = decl.slice(i + 1).replace(/!\s*important\s*$/i, "").trim();
  }
  return out;
}

const num = (v: string | undefined, fallback = 0) => {
  if (v === undefined) return fallback;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
};

export interface ConvertContext {
  /** `id` → element, from the frame's / rig's defs and the markup itself (gradients, `<use>` targets). */
  defs: Map<string, XmlNode>;
  warn: (message: string) => void;
}

/** Collects every element with an `id` in some markup (for `url(#id)` and `<use href="#id">`). */
export function collectDefs(markup: string, into = new Map<string, XmlNode>()): Map<string, XmlNode> {
  let tree: XmlNode[];
  try {
    tree = parser.parse(`<r>${markup}</r>`) as XmlNode[];
  } catch {
    return into;
  }
  const walk = (nodes: XmlNode[]) => {
    for (const n of nodes) {
      const tag = tagOf(n);
      if (tag.startsWith("#")) continue;
      const id = attrsOf(n)[ATTR + "id"];
      if (id && !into.has(id)) into.set(id, n);
      walk(childrenOf(n));
    }
  };
  walk(tree);
  return into;
}

/** A gradient's stops `[offset, r, g, b]…` and alphas, following `href` to inherited stops. */
function gradientStops(n: XmlNode, ctx: ConvertContext, depth = 0): { offset: number; color: [number, number, number, number] }[] {
  const stops = childrenOf(n)
    .filter((c) => tagOf(c) === "stop")
    .map((c) => {
      const a = attrsOf(c);
      const st = styleDeclarations(a[ATTR + "style"]);
      const color = parseColor(st["stop-color"] ?? a[ATTR + "stop-color"] ?? "#000") ?? [0, 0, 0, 0];
      const op = num(st["stop-opacity"] ?? a[ATTR + "stop-opacity"], 1);
      const off = a[ATTR + "offset"] ?? "0";
      const offset = Math.max(0, Math.min(1, off.endsWith("%") ? num(off) / 100 : num(off)));
      return { offset, color: [color[0], color[1], color[2], color[3] * op] as [number, number, number, number] };
    });
  if (stops.length || depth > 4) return stops;
  const href = (attrsOf(n)[ATTR + "href"] ?? attrsOf(n)[ATTR + "xlink:href"])?.replace(/^#/, "");
  const ref = href ? ctx.defs.get(href) : undefined;
  return ref ? gradientStops(ref, ctx, depth + 1) : [];
}

/** A fill or stroke paint value → a Lottie style item (solid or gradient), or undefined for none. */
function paint(value: string, opacity: number, kind: "fill" | "stroke", style: Style, box: () => [number, number, number, number] | undefined, ctx: ConvertContext): LottieShape | undefined {
  const url = /^url\(\s*['"]?#([^'")]+)['"]?\s*\)/.exec(value.trim());
  const fillRule = style.fillRule === "evenodd" ? 2 : 1;
  if (url) {
    const g = ctx.defs.get(url[1]);
    const tag = g ? tagOf(g) : "";
    if (!g || (tag !== "linearGradient" && tag !== "radialGradient")) {
      ctx.warn(`paint url(#${url[1]}) is not a gradient (patterns are not exported); drawn without it`);
      return undefined;
    }
    const stops = gradientStops(g, ctx);
    if (!stops.length) return undefined;
    if (kind === "stroke") {
      // Lottie has gradient strokes, but one solid colour keeps the subset small: the mean stop colour.
      ctx.warn(`gradient stroke url(#${url[1]}) drawn with its mean colour`);
      const mean = [0, 1, 2, 3].map((i) => stops.reduce((s, st) => s + st.color[i], 0) / stops.length);
      return solidStroke(mean as [number, number, number, number], opacity, style);
    }
    const a = attrsOf(g);
    const read = (k: string, def: string) => a[ATTR + k] ?? def;
    if (a[ATTR + "gradientTransform"]) ctx.warn(`gradient #${url[1]}: gradientTransform is not exported (drawn untransformed)`);
    const user = read("gradientUnits", "objectBoundingBox") === "userSpaceOnUse";
    const b = user ? undefined : box();
    const at = (vx: string, vy: string): [number, number] => {
      const fx = vx.endsWith("%") ? num(vx) / 100 : num(vx);
      const fy = vy.endsWith("%") ? num(vy) / 100 : num(vy);
      if (user || !b) return [fx, fy];
      return [b[0] + fx * (b[2] - b[0]), b[1] + fy * (b[3] - b[1])];
    };
    const radial = tag === "radialGradient";
    const s = radial ? at(read("cx", "50%"), read("cy", "50%")) : at(read("x1", "0"), read("y1", "0"));
    let e: [number, number];
    if (radial) {
      const rr = read("r", "50%");
      const rx = rr.endsWith("%") ? num(rr) / 100 : num(rr);
      e = user || !b ? [s[0] + rx, s[1]] : [s[0] + rx * (b[2] - b[0]), s[1]];
    } else e = at(read("x2", "100%"), read("y2", "0"));
    const colors = stops.flatMap((st) => [st.offset, st.color[0], st.color[1], st.color[2]]);
    const alphas = stops.flatMap((st) => [st.offset, st.color[3]]);
    return {
      ty: "gf",
      o: { a: 0, k: Math.round(opacity * 100) },
      r: fillRule,
      t: radial ? 2 : 1,
      s: { a: 0, k: s.map(r3) },
      e: { a: 0, k: e.map(r3) },
      g: { p: stops.length, k: { a: 0, k: [...colors, ...alphas].map(r3) } },
    };
  }
  if (value.trim().toLowerCase() === "currentcolor") ctx.warn("currentColor is drawn black");
  const c = parseColor(value) ?? (value.trim().toLowerCase() === "currentcolor" ? [0, 0, 0, 1] : undefined);
  if (!c) {
    if (!["none", "transparent", ""].includes(value.trim().toLowerCase())) ctx.warn(`colour "${value}" not understood; drawn without it`);
    return undefined;
  }
  if (kind === "stroke") return solidStroke(c, opacity, style);
  return { ty: "fl", c: { a: 0, k: [r3(c[0]), r3(c[1]), r3(c[2]), 1] }, o: { a: 0, k: r3(opacity * c[3] * 100) }, r: fillRule };
}

function solidStroke(c: [number, number, number, number], opacity: number, style: Style): LottieShape {
  const lc = style.lineCap === "round" ? 2 : style.lineCap === "square" ? 3 : 1;
  const lj = style.lineJoin === "round" ? 2 : style.lineJoin === "bevel" ? 3 : 1;
  const st: LottieShape = {
    ty: "st",
    c: { a: 0, k: [r3(c[0]), r3(c[1]), r3(c[2]), 1] },
    o: { a: 0, k: r3(opacity * c[3] * 100) },
    w: { a: 0, k: r3(style.strokeWidth) },
    lc,
    lj,
    ml: style.miterLimit,
  };
  if (style.dash?.length) {
    const d = style.dash.length % 2 ? [...style.dash, ...style.dash] : style.dash;
    st.d = d.map((v, i) => ({ n: i % 2 ? "g" : "d", nm: i % 2 ? "gap" : "dash", v: { a: 0, k: r3(v) } }));
  }
  return st;
}

/** Bounding box of sub-paths (vertices only: enough for gradient placement). */
function bbox(paths: LottieBezier[]): [number, number, number, number] | undefined {
  const pts = paths.flatMap((p) => p.v);
  if (!pts.length) return undefined;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** The geometry of one element as SVG path data, or undefined when it draws nothing. */
function geometry(tag: string, a: Record<string, string>): string | undefined {
  const g = (k: string) => num(a[ATTR + k]);
  switch (tag) {
    case "path":
      return a[ATTR + "d"];
    case "rect": {
      const w = g("width");
      const h = g("height");
      if (w <= 0 || h <= 0) return undefined;
      let rx = a[ATTR + "rx"] !== undefined ? g("rx") : undefined;
      let ry = a[ATTR + "ry"] !== undefined ? g("ry") : undefined;
      rx ??= ry ?? 0;
      ry ??= rx;
      rx = Math.min(rx, w / 2);
      ry = Math.min(ry, h / 2);
      return SVGShapes.createRect(g("x"), g("y"), w, h, rx, ry).encode();
    }
    case "circle": {
      const r = g("r");
      return r > 0 ? SVGShapes.createEllipse(r, r, g("cx"), g("cy")).encode() : undefined;
    }
    case "ellipse": {
      const rx = g("rx");
      const ry = g("ry");
      return rx > 0 && ry > 0 ? SVGShapes.createEllipse(rx, ry, g("cx"), g("cy")).encode() : undefined;
    }
    case "line":
      return `M${g("x1")} ${g("y1")}L${g("x2")} ${g("y2")}`;
    case "polyline":
    case "polygon": {
      const p = numbers(a[ATTR + "points"]);
      if (p.length < 4) return undefined;
      return `M${p.slice(0, 2).join(" ")}L${p.slice(2, p.length - (p.length % 2)).join(" ")}${tag === "polygon" ? "Z" : ""}`;
    }
  }
  return undefined;
}

const SKIP = new Set(["defs", "title", "desc", "metadata", "style", "linearGradient", "radialGradient", "clipPath", "mask", "filter", "pattern", "symbol", "marker"]);
const DRAWABLE = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);

/**
 * Converts SVG markup (a part's art, a layer, a prop) into Lottie pieces, bottom first. Supported:
 * `g` / nested `svg` / `a` (transform, opacity), `path`, `rect` (rounded too), `circle`, `ellipse`,
 * `line`, `polyline`, `polygon`, `use` (of an element by id), `image` with an embedded
 * `data:image/…` href; fill and stroke as attributes or `style` declarations, inherited (solid
 * colours, `fill-opacity` / `stroke-opacity`, `fill-rule`, caps, joins, dashes; linear and radial
 * gradient fills with `objectBoundingBox` or `userSpaceOnUse` units). Not supported (warned, drawn
 * without): text, clip paths, masks, filters, patterns, `gradientTransform`, CSS classes and
 * stylesheets, `vector-effect`.
 */
export function svgToPieces(markup: string, context: ConvertContext): Piece[] {
  // The markup's own defs (a gradient drawn with its layer) are visible to it.
  const ctx: ConvertContext = markup.includes("id=") ? { ...context, defs: collectDefs(markup, new Map(context.defs)) } : context;
  let tree: XmlNode[];
  try {
    tree = parser.parse(`<r>${markup}</r>`) as XmlNode[];
  } catch (e) {
    ctx.warn(`art not parsed (${(e as Error).message}); left out`);
    return [];
  }
  const pieces: Piece[] = [];
  const pushGroup = (group: LottieShape) => {
    const last = pieces[pieces.length - 1];
    if (last?.kind === "shapes") last.groups.push(group);
    else pieces.push({ kind: "shapes", groups: [group] });
  };

  const walk = (nodes: XmlNode[], m: Mat, opacity: number, inherited: Style, depth: number) => {
    if (depth > 32) return;
    for (const n of nodes) {
      const tag = tagOf(n).replace(/^svg:/, "");
      if (tag.startsWith("#") || tag.startsWith("?") || SKIP.has(tag)) continue;
      const a = attrsOf(n);
      const decl = styleDeclarations(a[ATTR + "style"]);
      const get = (k: string) => decl[k] ?? a[ATTR + k];
      if (get("display") === "none" || get("visibility") === "hidden") continue;
      if (a[ATTR + "class"]) ctx.warn(`class="${a[ATTR + "class"]}": stylesheets are not exported; inline paint used`);
      // (A part drawn only inside other parts is a piece drawn a second time over them: whole, it
      // would cover what is in front of it.)
      if (a[ATTR + "data-inside"] === "parts") {
        ctx.warn(`<${tag}>: clip paths are not exported; a part drawn only inside other parts is left out`);
        continue;
      }
      if (get("clip-path") || get("mask")) ctx.warn(`<${tag}>: clip paths and masks are not exported; drawn unclipped`);
      if (get("filter")) ctx.warn(`<${tag}>: SVG filters are not exported; drawn unfiltered`);
      const style: Style = { ...inherited };
      const set = <K extends keyof Style>(k: K, v: Style[K] | undefined) => {
        if (v !== undefined && (v as unknown) !== "inherit") style[k] = v;
      };
      set("fill", get("fill"));
      set("stroke", get("stroke"));
      if (get("stroke-width") !== undefined) style.strokeWidth = num(get("stroke-width"), style.strokeWidth);
      if (get("fill-opacity") !== undefined) style.fillOpacity = num(get("fill-opacity"), 1);
      if (get("stroke-opacity") !== undefined) style.strokeOpacity = num(get("stroke-opacity"), 1);
      set("fillRule", get("fill-rule") as Style["fillRule"] | undefined);
      set("lineCap", get("stroke-linecap"));
      set("lineJoin", get("stroke-linejoin"));
      if (get("stroke-miterlimit") !== undefined) style.miterLimit = num(get("stroke-miterlimit"), 4);
      const dash = get("stroke-dasharray");
      if (dash !== undefined) style.dash = dash === "none" ? undefined : numbers(dash);
      const own = num(get("opacity"), 1);
      let mm = multiply(m, parseTransform(a[ATTR + "transform"]));
      const op = opacity * own;

      if (tag === "g" || tag === "a" || tag === "r" || tag === "switch") {
        walk(childrenOf(n), mm, op, style, depth + 1);
        continue;
      }
      if (tag === "svg") {
        mm = multiply(mm, [1, 0, 0, 1, num(a[ATTR + "x"]), num(a[ATTR + "y"])]);
        walk(childrenOf(n), mm, op, style, depth + 1);
        continue;
      }
      if (tag === "use") {
        const href = (a[ATTR + "href"] ?? a[ATTR + "xlink:href"])?.replace(/^#/, "");
        const target = href ? ctx.defs.get(href) : undefined;
        if (!target) {
          ctx.warn(`<use href="#${href}">: target not found`);
          continue;
        }
        walk([target], multiply(mm, [1, 0, 0, 1, num(a[ATTR + "x"]), num(a[ATTR + "y"])]), op, style, depth + 1);
        continue;
      }
      if (tag === "image") {
        const href = a[ATTR + "href"] ?? a[ATTR + "xlink:href"] ?? "";
        if (!/^data:image\/(png|jpe?g|gif|webp);/i.test(href)) {
          ctx.warn("<image>: only embedded data:image/png, jpeg, gif or webp images are exported");
          continue;
        }
        const w = num(a[ATTR + "width"]);
        const h = num(a[ATTR + "height"]);
        if (w <= 0 || h <= 0) continue;
        pieces.push({ kind: "image", href, width: w, height: h, matrix: multiply(mm, [1, 0, 0, 1, num(a[ATTR + "x"]), num(a[ATTR + "y"])]), opacity: op });
        continue;
      }
      if (tag === "text" || tag === "tspan" || tag === "textPath") {
        ctx.warn("<text> is not exported (convert text to paths)");
        continue;
      }
      if (!DRAWABLE.has(tag)) {
        ctx.warn(`<${tag}> is not exported`);
        continue;
      }
      const d = geometry(tag, a);
      if (!d) continue;
      const paths = pathToBeziers(d);
      if (!paths.length) continue;
      const items: LottieShape[] = paths.map((p) => ({ ty: "sh", ks: { a: 0, k: roundBezier(p) } }));
      const box = () => bbox(paths);
      // Lottie draws items listed first on top: the stroke before the fill.
      const filled = tag !== "line" ? paint(style.fill, style.fillOpacity, "fill", style, box, ctx) : undefined;
      const stroked = style.stroke !== "none" && style.strokeWidth > 0 ? paint(style.stroke, style.strokeOpacity, "stroke", style, box, ctx) : undefined;
      if (!filled && !stroked) continue;
      if (stroked) items.push(stroked);
      if (filled) items.push(filled);
      items.push({ ty: "tr", ...staticTransform(mm, op * 100) });
      pushGroup({ ty: "gr", nm: a[ATTR + "id"] ?? tag, it: items });
    }
  };
  walk(tree, identity(), 1, INITIAL, 0);
  return pieces;
}

/** Applies a matrix to Lottie sub-paths (exported for animated path parts). */
export { transformBezier };
