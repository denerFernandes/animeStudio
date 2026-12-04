/**
 * Measuring drawings: the box an SVG drawing or a frame's render nodes cover, through their
 * transforms. Used to frame previews (`previewScene`) and by the kit's `drawnBounds` / `rigInfo`.
 */
import { type Mat, apply, multiply } from "./math";
import { parsePath } from "./paths";
import type { RenderNode } from "./render";

/** A box `[minX, minY, maxX, maxY]`. */
export type Bounds = [number, number, number, number];

/** Parses an SVG `transform` attribute (translate, scale, rotate, skewX, skewY, matrix, in order). */
function parseTransform(t: string | undefined): Mat {
  let m: Mat = [1, 0, 0, 1, 0, 0];
  if (!t) return m;
  for (const [, fn, args] of t.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = (args.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    const rad = ((a[0] ?? 0) * Math.PI) / 180;
    let n: Mat;
    switch (fn) {
      case "translate": n = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0]; break;
      case "scale": n = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0]; break;
      case "rotate": {
        const c = Math.cos(rad), s = Math.sin(rad), cx = a[1] ?? 0, cy = a[2] ?? 0;
        n = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
        break;
      }
      case "skewX": n = [1, 0, Math.tan(rad), 1, 0, 0]; break;
      case "skewY": n = [1, Math.tan(rad), 0, 1, 0, 0]; break;
      case "matrix": n = a.length >= 6 ? [a[0], a[1], a[2], a[3], a[4], a[5]] : [1, 0, 0, 1, 0, 0]; break;
      default: n = [1, 0, 0, 1, 0, 0];
    }
    m = multiply(m, n);
  }
  return m;
}

/** The extremes of a cubic Bézier along one axis (its ends and where its derivative is zero). */
function cubicRange(p0: number, p1: number, p2: number, p3: number): [number, number] {
  let lo = Math.min(p0, p3), hi = Math.max(p0, p3);
  const a = -p0 + 3 * p1 - 3 * p2 + p3, b = 2 * (p0 - 2 * p1 + p2), c = p1 - p0;
  const at = (t: number) => {
    if (t <= 0 || t >= 1) return;
    const u = 1 - t, v = u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
    lo = Math.min(lo, v); hi = Math.max(hi, v);
  };
  if (Math.abs(a) < 1e-9) {
    if (Math.abs(b) > 1e-12) at(-c / b);
  } else {
    const d = b * b - 4 * a * c;
    if (d >= 0) {
      const q = Math.sqrt(d);
      at((-b + q) / (2 * a));
      at((-b - q) / (2 * a));
    }
  }
  return [lo, hi];
}

/** The union of two boxes (either may be missing). */
export function unionBounds(a: Bounds | undefined, b: Bounds | undefined): Bounds | undefined {
  if (!a) return b;
  if (!b) return a;
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

/**
 * Bounds of an SVG drawing (`[minX, minY, maxX, maxY]`), in the space `m` maps it to: its paths
 * (curves measured exactly, not by their control points), rects, circles, ellipses, lines,
 * polygons and polylines, through every `transform` (on `<g>` and on the shapes: translate, scale,
 * rotate, skew, matrix). What is not drawn — clip paths, masks, defs, symbols — is left out, as
 * are shapes with neither fill nor stroke. Strokes are not widened. Undefined when nothing is drawn.
 */
export function svgBounds(svg: string, m: Mat = [1, 0, 0, 1, 0, 0]): Bounds | undefined {
  let box: Bounds | undefined;
  const add = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    box = box ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)] : [x, y, x, y];
  };
  const stack: Mat[] = [m];
  // Inside a container that is not drawn (its depth in the tags).
  let hidden = 0;
  const HIDDEN = /^(clipPath|mask|defs|symbol|pattern|marker|linearGradient|radialGradient|filter)$/;
  for (const tag of svg.matchAll(/<(\/?)([a-zA-Z][\w:-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g)) {
    const [, close, name, attrs, self] = tag;
    const str = (k: string) => new RegExp(`(?:^|\\s)${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attrs);
    const get = (k: string) => {
      const r = str(k);
      return r ? (r[1] ?? r[2]) : undefined;
    };
    const num = (k: string, d = 0) => {
      const v = get(k);
      const n = v === undefined ? NaN : Number.parseFloat(v);
      return Number.isFinite(n) ? n : d;
    };
    if (HIDDEN.test(name)) {
      if (close) hidden = Math.max(0, hidden - 1);
      else if (!self) hidden++;
      continue;
    }
    if (name === "g" || name === "svg" || name === "a") {
      if (close) stack.length > 1 && stack.pop();
      else if (!self) stack.push(multiply(stack[stack.length - 1], parseTransform(get("transform"))));
      continue;
    }
    if (close || hidden) continue;
    if (get("fill") === "none" && (get("stroke") === undefined || get("stroke") === "none")) continue;
    if (get("display") === "none" || get("visibility") === "hidden" || get("opacity") === "0") continue;
    const M = multiply(stack[stack.length - 1], parseTransform(get("transform")));
    const pt = (x: number, y: number) => {
      const q = apply(M, [x, y]);
      add(q[0], q[1]);
    };
    switch (name) {
      case "path": {
        const d = get("d");
        if (!d) break;
        try {
          for (const sp of parsePath(d)) {
            let p0 = apply(M, sp.start);
            add(p0[0], p0[1]);
            for (const [c1, c2, e] of sp.segments) {
              const a = apply(M, c1), b = apply(M, c2), c = apply(M, e);
              const [x0, x1] = cubicRange(p0[0], a[0], b[0], c[0]), [y0, y1] = cubicRange(p0[1], a[1], b[1], c[1]);
              add(x0, y0);
              add(x1, y1);
              p0 = c;
            }
          }
        } catch {
          // Unparsable path data: not measured.
        }
        break;
      }
      case "rect": {
        const x = num("x"), y = num("y"), w = num("width"), h = num("height");
        if (w > 0 && h > 0) for (const [cx, cy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) pt(cx, cy);
        break;
      }
      case "circle":
      case "ellipse": {
        const cx = num("cx"), cy = num("cy");
        const rx = name === "circle" ? num("r") : num("rx", num("ry")), ry = name === "circle" ? num("r") : num("ry", num("rx"));
        if (rx <= 0 || ry <= 0) break;
        // (An ellipse through an affine map: its box from the transformed axes.)
        const ax = [M[0] * rx, M[1] * rx], ay = [M[2] * ry, M[3] * ry];
        const c = apply(M, [cx, cy]), hx = Math.hypot(ax[0], ay[0]), hy = Math.hypot(ax[1], ay[1]);
        add(c[0] - hx, c[1] - hy);
        add(c[0] + hx, c[1] + hy);
        break;
      }
      case "line":
        pt(num("x1"), num("y1"));
        pt(num("x2"), num("y2"));
        break;
      case "polygon":
      case "polyline": {
        const v = (get("points") ?? "").trim().split(/[\s,]+/).map(Number);
        for (let i = 0; i + 1 < v.length; i += 2) pt(v[i], v[i + 1]);
        break;
      }
    }
  }
  return box;
}

/**
 * Bounds of render nodes (a frame's `nodes`, or a character's from `renderCharacter`) in the space
 * `m` maps them to: groups through their transforms, markup measured with `svgBounds`, paths.
 * Nodes with opacity 0 are left out. Undefined when nothing is drawn.
 */
export function nodeBounds(nodes: RenderNode[], m: Mat = [1, 0, 0, 1, 0, 0]): Bounds | undefined {
  let box: Bounds | undefined;
  for (const n of nodes) {
    if (n.opacity !== undefined && n.opacity <= 0) continue;
    const t = n.kind !== "path" && n.transform ? multiply(m, n.transform) : m;
    if (n.kind === "group") box = unionBounds(box, nodeBounds(n.children, t));
    else if (n.kind === "markup") box = unionBounds(box, svgBounds(n.markup, t));
    else {
      const attrs = Object.entries(n.attrs).map(([k, v]) => ` ${k}="${String(v).replace(/"/g, "&quot;")}"`).join("");
      box = unionBounds(box, svgBounds(`<path d="${n.d}"${attrs}/>`, m));
    }
  }
  return box;
}
