import { type Mat, type Vec2, apply, formatNumber, invert, isIdentity, matToString, multiply } from "./math";
import { type CubicPath, hoseOutline, pathPoints, pathToString, withPoints } from "./paths";
import { type EvaluatedPose, currentVariant } from "./pose";
import { type SolidBend, drawSolid } from "./solid";
import { type Painted, shapeOver } from "./over";
import { type PathStyle, type Rig, type RigPart, namespaceIds } from "./rig";
import { type DeformerFrame, deformNode, nodePaths, nodeShapes, poseDeformer } from "./deform";

/**
 * How a node is composited with what is under it, on a screen-space wrapper around everything else
 * (its transform, its filters): a blend mode (CSS `mix-blend-mode`), and clip path / mask references
 * (`url(#id)`, defined in the frame's defs, in screen coordinates).
 */
export interface NodeComposite {
  blend?: string;
  clip?: string;
  mask?: string;
}

/** Framework-agnostic render tree, consumed by the React and string renderers. */
export type RenderNode =
  | (NodeComposite & {
      kind: "group";
      key: string;
      id?: string;
      transform?: Mat;
      opacity?: number;
      /** Screen-space CSS filter (e.g. `blur(2px)`). */
      filter?: string;
      /** SVG filter reference (`url(#id)`, defined in the frame's defs) set as the element's `filter` attribute: it works in the node's own (transformed) space, under the CSS `filter` (line boil). */
      svgFilter?: string;
      children: RenderNode[];
    })
  | (NodeComposite & {
      kind: "markup";
      key: string;
      transform?: Mat;
      opacity?: number;
      /** Screen-space CSS filter (e.g. `blur(2px)`). */
      filter?: string;
      /** SVG filter reference (`url(#id)`, defined in the frame's defs) set as the element's `filter` attribute: it works in the node's own (transformed) space, under the CSS `filter` (line boil). */
      svgFilter?: string;
      markup: string;
    })
  | { kind: "path"; key: string; d: string; opacity?: number; attrs: Record<string, string | number> };

export interface RenderFrame {
  width: number;
  height: number;
  background?: string;
  defs: string;
  nodes: RenderNode[];
}

const styleAttrs = (style: PathStyle): Record<string, string | number> => {
  const a: Record<string, string | number> = {};
  a.fill = style.fill ?? "none";
  if (style.stroke) a.stroke = style.stroke;
  if (style.strokeWidth !== undefined) a["stroke-width"] = style.strokeWidth;
  if (style.stroke) a["stroke-linejoin"] = "round";
  if (style.attrs) Object.assign(a, style.attrs);
  return a;
};

const transformPath = (path: CubicPath, m: Mat): CubicPath => withPoints(path, pathPoints(path).map((p) => apply(m, p)));

/** Matrix mapping a part's art space into character space for the current pose. */
function partMatrix(rig: Rig, world: Mat[], bone: number, space: "setup" | "bone"): Mat {
  return space === "bone" ? world[bone] : multiply(world[bone], rig.bones[bone].setupWorldInv);
}

/** Whether a part is on in a pose: not faded out, nor hidden by what another part shows. */
function partOn(rig: Rig, s: EvaluatedPose["state"], part: RigPart): boolean {
  if (!part.visible) return false;
  const w = part.visibleWhen;
  if (!w) return true;
  const shows = (c: { part: number; variants: string[] }) => {
    const v = currentVariant(rig, s, c.part);
    return v !== undefined && c.variants.includes(v);
  };
  return shows(w) && (!w.and || shows(w.and));
}

/** The markup a switch part shows in a pose (nothing: an empty variant). */
function switchMarkup(rig: Rig, s: EvaluatedPose["state"], part: RigPart & { type: "switch" }): string {
  const variant = currentVariant(rig, s, part.index)!;
  for (const a of part.alt ?? []) {
    if (!(variant in a.variants)) continue;
    const v = currentVariant(rig, s, a.part);
    if (v !== undefined && a.when.includes(v)) return a.variants[variant];
  }
  return part.variants[variant] ?? "";
}

/** The bones a part is drawn on. */
const partBones = (part: RigPart): number[] => {
  switch (part.type) {
    case "skinned": return part.influences;
    case "hose": return part.bones;
    case "hull": return part.points.map((p) => p.bone);
    // (A body without a fill only hides others.)
    case "solid": return part.bodies.flatMap((b) => (b.fill ? b.shapes.flatMap((s) => (s.kind === "cone" ? [s.from.bone, s.to.bone] : [s.at.bone])) : []));
    default: return [part.bone];
  }
};

/**
 * Whether anything is drawn on these bones in a pose: a limb pulled into a shell, or left out of a
 * view, is still posed but not on the picture.
 */
export function bonesShown(rig: Rig, pose: EvaluatedPose, bones: ReadonlySet<number>): boolean {
  const s = pose.state;
  return rig.parts.some((p) => partBones(p).some((b) => bones.has(b)) && p.opacity * s.opacity[p.index] > 0.01 && partOn(rig, s, p) && (p.type !== "switch" || !!switchMarkup(rig, s, p)));
}

/** (`shape`: for the shape it clips others with, whatever its opacity.) */
function renderPart(rig: Rig, pose: EvaluatedPose, part: RigPart, keyPrefix: string, bend?: (part: number) => SolidBend | undefined, shape = false): RenderNode | null {
  const { state: s, world } = pose;
  const opacity = shape ? 1 : part.opacity * s.opacity[part.index];
  if (opacity <= 0 || !partOn(rig, s, part)) return null;
  const key = `${keyPrefix}${part.id}`;
  const op = opacity < 1 ? opacity : undefined;
  switch (part.type) {
    case "rigid":
      return { kind: "markup", key, transform: partMatrix(rig, world, part.bone, part.space), opacity: op, markup: part.markup };
    case "switch": {
      const markup = switchMarkup(rig, s, part);
      if (!markup) return null;
      return { kind: "markup", key, transform: partMatrix(rig, world, part.bone, part.space), opacity: op, markup };
    }
    case "skinned": {
      const mats = part.influences.map((b) => multiply(world[b], rig.bones[b].setupWorldInv));
      const pts = pathPoints(part.path).map((p, i): Vec2 => {
        const w = part.weights[i];
        let x = 0;
        let y = 0;
        for (let k = 0; k < mats.length; k++) {
          if (w[k] === 0) continue;
          const q = apply(mats[k], p);
          x += q[0] * w[k];
          y += q[1] * w[k];
        }
        return [x, y];
      });
      return { kind: "path", key, opacity: op, d: pathToString(withPoints(part.path, pts)), attrs: styleAttrs(part.style) };
    }
    case "hose": {
      const joints: Vec2[] = part.bones.map((b) => [world[b][4], world[b][5]]);
      const last = part.bones[part.bones.length - 1];
      joints.push(apply(world[last], [rig.bones[last].length, 0]));
      // The bone's scale, not its squash (a squash is volume-preserving: a foreshortened thigh
      // must not thin the whole leg).
      const m0 = world[part.bones[0]];
      const scale = Math.sqrt(Math.abs(m0[0] * m0[3] - m0[1] * m0[2])) || 1;
      const widths = part.widths.map((w) => w * scale);
      return { kind: "path", key, opacity: op, d: hoseOutline(joints, widths, part.cap, part.smooth), attrs: styleAttrs(part.style) };
    }
    case "hull": {
      // The convex hull of circles around the posed points, as a smooth closed path.
      const pts: Vec2[] = [];
      for (const q of part.points) {
        const m = multiply(world[q.bone], rig.bones[q.bone].setupWorldInv);
        const c = apply(m, q.at);
        const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          pts.push([c[0] + Math.cos(a) * q.r * k, c[1] + Math.sin(a) * q.r * k]);
        }
      }
      return { kind: "path", key, opacity: op, d: hullPath(pts), attrs: styleAttrs(part.style) };
    }
    case "solid": {
      if (!rig.rig3d || !pose.frame3d) return null;
      const paths = drawSolid(part.bodies, part.step, rig.rig3d, pose.frame3d, (b, at) => apply(multiply(world[b], rig.bones[b].setupWorldInv), at), bend);
      if (!paths.length) return null;
      return { kind: "group", key, opacity: op, children: paths.map((p, i) => ({ kind: "path", key: `${key}.${i}`, d: p.d, attrs: p.attrs })) };
    }
    case "morph": {
      const d = morphD(rig, pose, part);
      const clip = part.clip !== undefined ? rig.parts[part.clip] : undefined;
      if (clip?.type === "morph") {
        // Clipped by the other part's current shape (an id unique to this part of this actor).
        const id = `clip-${key.replace(/[^\w-]/g, "_")}`;
        const attrs = Object.entries(styleAttrs(part.style)).map(([k, v]) => ` ${k}="${String(v).replace(/"/g, "&quot;")}"`).join("");
        return { kind: "markup", key, opacity: op, markup: `<clipPath id="${id}"><path d="${morphD(rig, pose, clip)}"/></clipPath><path d="${d}"${attrs} clip-path="url(#${id})"/>` };
      }
      return { kind: "path", key, opacity: op, d, attrs: styleAttrs(part.style) };
    }
  }
}

/** A morph part's current path (its shapes blended by the pose's weights), in character space. */
function morphD(rig: Rig, pose: EvaluatedPose, part: Extract<RigPart, { type: "morph" }>): string {
  const weights = pose.state.morph[part.index];
  const basePts = pathPoints(part.base);
  const pts = basePts.map((p): Vec2 => [p[0], p[1]]);
  for (const [name, w] of Object.entries(weights)) {
    const shape = part.shapes[name];
    if (!shape || w === 0) continue;
    const sp = pathPoints(shape);
    for (let i = 0; i < pts.length; i++) {
      pts[i][0] += (sp[i][0] - basePts[i][0]) * w;
      pts[i][1] += (sp[i][1] - basePts[i][1]) * w;
    }
  }
  const m = partMatrix(rig, pose.world, part.bone, part.space);
  return pathToString(transformPath(withPoints(part.base, pts), m));
}

/** Smooth closed path around the convex hull of points (monotone chain, corners rounded). */
function hullPath(pts: Vec2[]): string {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Vec2[] = [], upper: Vec2[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  const h = [...lower.slice(0, -1), ...upper.slice(0, -1)];
  if (h.length < 3) return "";
  const f = (n: number) => Math.round(n * 100) / 100;
  const mid = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const m0 = mid(h[h.length - 1], h[0]);
  let d = `M${f(m0[0])} ${f(m0[1])}`;
  for (let i = 0; i < h.length; i++) {
    const m = mid(h[i], h[(i + 1) % h.length]);
    d += ` Q${f(h[i][0])} ${f(h[i][1])} ${f(m[0])} ${f(m[1])}`;
  }
  return d + " Z";
}

/** Renders a posed character into render nodes (character space). */
export function renderCharacter(rig: Rig, pose: EvaluatedPose, keyPrefix = "", only?: (partId: string) => boolean): RenderNode[] {
  const out: RenderNode[] = [];
  // Deformers posed once per call, when a part they bend is drawn.
  let frames: (DeformerFrame | undefined)[] | undefined;
  const frame = (k: number) => {
    frames ??= [];
    return (frames[k] ??= poseDeformer(rig.deformers[k], rig.bones, pose.world, pose.state.deform?.[k] ?? rig.deformers[k].defaults));
  };
  // How a part's drawing is bent (an occluder that stands for it bends with it).
  const bends = new Map<number, SolidBend | undefined>();
  const bend = (part: number): SolidBend | undefined => {
    if (bends.has(part)) return bends.get(part);
    const active = rig.partDeformers[part].filter((k) => !frame(k).identity);
    const map = (p: Vec2): Vec2 => active.reduce((q, k) => frame(k).map(q), p);
    const placed = (k: number) => {
      const d = rig.deformers[k];
      return [...(pose.state.deform?.[k] ?? d.defaults), ...[d.bone, ...("bind" in d ? d.bind : [])].flatMap((b) => (b >= 0 ? pose.world[b] : []))].join(",");
    };
    const out = active.length ? { map, key: active.map(placed).join("|") } : undefined;
    bends.set(part, out);
    return out;
  };
  // A drawing kept inside other parts' drawings, as they are posed (null: none of them is shown).
  const clipped = (node: Extract<RenderNode, { kind: "markup" }>, by: number[]): RenderNode | null => {
    const back = node.transform ? invert(node.transform) : null;
    const shapes = by.map((k) => {
      const src = renderPart(rig, pose, rig.parts[k], keyPrefix, bend, true);
      return src ? nodeShapes(src, rig.partDeformers[k].map(frame), rig, back) : "";
    }).join("");
    if (!shapes) return null;
    // (An id unique to this part of this actor.)
    const id = `clip-${node.key.replace(/[^\w-]/g, "_")}`;
    return { ...node, markup: `<clipPath id="${id}">${shapes}</clipPath><g clip-path="url(#${id})" data-inside="parts">${node.markup}</g>` };
  };
  // What has been drawn so far, part by part (not yet deformed), for the shapes drawn over it.
  const drawn: { part: number; node: RenderNode; frames: DeformerFrame[] }[] = [], keep = rig.parts.some((p) => p.type === "hull" && p.clip !== undefined);
  // A shape kept over what a solid drawn before it, and what is painted over that one, show in the
  // shape's own fill (null: none of it is seen; whole when the solid is not drawn).
  const over = (node: Extract<RenderNode, { kind: "path" }>, clip: number, covers: number[] = []): RenderNode | null => {
    const from = drawn.findIndex((p) => p.part === clip), solid = rig.parts[clip];
    if (from < 0 || solid.type !== "solid") return node;
    const own = new Set<unknown>([node.attrs.fill, ...solid.bodies.flatMap((b) => (b.fill === node.attrs.fill ? [b.shade] : []))]);
    const painted = drawn.slice(from).flatMap((p) => (covers.includes(p.part) ? [] : nodePaths(p.node, p.frames, rig))).filter((p) => !p.faint && !p.held)
      .map((p): Painted => ({ path: p.path, line: p.line, ...(p.fill === "none" ? {} : { fill: own.has(p.fill) ? "own" : "other" }) }));
    const d = shapeOver(node.d, painted);
    return d ? { ...node, d } : null;
  };
  for (const part of pose.drawOrder ?? rig.drawOrder) {
    if (only && !only(part.id)) continue;
    let node = renderPart(rig, pose, part, keyPrefix, bend);
    if (node?.kind === "path" && part.type === "hull" && part.clip !== undefined) node = over(node, part.clip, part.covers);
    const ds = rig.partDeformers[part.index], clip = part.type === "rigid" || part.type === "switch" ? part.clip : undefined;
    // (A part drawn only inside others is a piece of them drawn again: it hides nothing they do not.)
    if (node && keep && !clip) drawn.push({ part: part.index, node, frames: ds.map(frame) });
    if (node && ds?.length) node = deformNode(node, ds.map(frame), rig);
    if (node?.kind === "markup" && clip) node = clipped(node, clip);
    if (node) out.push(node);
  }
  return out;
}

// ---------------------------------------------------------------------------
// String renderer
// ---------------------------------------------------------------------------

const escapeAttr = (v: string | number) => String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;");

const attrString = (attrs: Record<string, string | number | undefined>) =>
  Object.entries(attrs)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => ` ${k}="${escapeAttr(typeof v === "number" ? formatNumber(v) : v!)}"`)
    .join("");

const READABLE = new Map<string, string>();
const MIRROR_BACK = (x: number) => `translate(${formatNumber(2 * x)} 0) scale(-1 1)`;
const SWAP: Record<string, string> = { start: "end", end: "start" };

/**
 * A drawing's markup with its lettering turned back, for a drawing that is shown mirrored (a rig or
 * a prop facing the other way): every `<text>` is mirrored again about its own anchor (its `x`),
 * inside its own `transform`, and a text that started at its anchor now ends there (`text-anchor`
 * start ↔ end; `middle` stays) — so the words read the right way round, in the place and with the
 * lean the mirrored text would have. The anchor is read from the element itself (the `text-anchor`
 * attribute or its `style`; `start` when it has none). A `<text data-mirror="keep">` is left
 * mirrored (a sign seen from behind). The scene does this for every mirrored drawing it shows
 * (`readableNodes`).
 */
export function readableText(markup: string): string {
  if (!markup.includes("<text")) return markup;
  const cached = READABLE.get(markup);
  if (cached !== undefined) return cached;
  const out = markup.replace(/<text\b([^>]*?)(\/?)>/g, (all: string, attrs: string, close: string) => {
    if (/\sdata-mirror\s*=\s*["']keep["']/.test(attrs)) return all;
    const x = parseFloat(/\sx\s*=\s*["']\s*(-?[\d.]+)/.exec(attrs)?.[1] ?? "0") || 0;
    let a = attrs, anchored = false;
    a = a.replace(/(\stext-anchor\s*=\s*["'])(start|middle|end)(["'])/, (_m, pre: string, v: string, post: string) => { anchored = true; return `${pre}${SWAP[v] ?? v}${post}`; });
    if (!anchored) a = a.replace(/(\sstyle\s*=\s*["'][^"']*?text-anchor\s*:\s*)(start|middle|end)/, (_m, pre: string, v: string) => { anchored = true; return `${pre}${SWAP[v] ?? v}`; });
    if (!anchored) a += ` text-anchor="end"`;
    let turned = false;
    a = a.replace(/(\stransform\s*=\s*)(["'])([^"']*)\2/, (_m, pre: string, q: string, v: string) => { turned = true; return `${pre}${q}${v} ${MIRROR_BACK(x)}${q}`; });
    if (!turned) a += ` transform="${MIRROR_BACK(x)}"`;
    return `<text${a}${close}>`;
  });
  if (READABLE.size > 2000) READABLE.clear();
  READABLE.set(markup, out);
  return out;
}

/**
 * `nodes` with the lettering of every mirrored drawing turned back (`readableText`): a markup node
 * whose transform, through the groups it is in, mirrors it. `mirrored`: whether what the nodes are
 * drawn in is mirrored already. Nodes with nothing to turn are returned as they are.
 */
export function readableNodes(nodes: RenderNode[], mirrored = false): RenderNode[] {
  let out: RenderNode[] | undefined;
  nodes.forEach((n, i) => {
    if (n.kind === "path") return;
    const flip = n.transform ? (n.transform[0] * n.transform[3] - n.transform[1] * n.transform[2] < 0) !== mirrored : mirrored;
    let next: RenderNode = n;
    if (n.kind === "group") {
      const children = readableNodes(n.children, flip);
      if (children !== n.children) next = { ...n, children };
    } else if (flip && n.markup.includes("<text")) next = { ...n, markup: readableText(n.markup) };
    if (next !== n) (out ??= [...nodes])[i] = next;
  });
  return out ?? nodes;
}

export function nodeToString(node: RenderNode): string {
  const common = {
    transform: "transform" in node && node.transform && !isIdentity(node.transform) ? matToString(node.transform) : undefined,
    opacity: node.opacity,
    // An SVG filter works in the element's own space (inside its transform).
    filter: "svgFilter" in node ? node.svgFilter : undefined,
  };
  // CSS filters are in screen space: applied on a wrapper without transform. Blend, clip and mask
  // go on one more wrapper outside it (screen space too, composited as a whole).
  const blur = (inner: string) => ("filter" in node && node.filter ? `<g style="filter:${node.filter}">${inner}</g>` : inner);
  const wrap = (inner: string) => {
    if (node.kind === "path" || !(node.blend || node.clip || node.mask)) return blur(inner);
    const style = node.blend && node.blend !== "normal" ? `mix-blend-mode:${node.blend}` : undefined;
    return `<g${attrString({ "clip-path": node.clip, mask: node.mask, style })}>${blur(inner)}</g>`;
  };
  switch (node.kind) {
    case "group":
      return wrap(`<g${attrString({ id: node.id, ...common })}>${node.children.map(nodeToString).join("")}</g>`);
    case "markup":
      return wrap(`<g${attrString(common)}>${node.markup}</g>`);
    case "path":
      return `<path${attrString({ d: node.d, ...node.attrs, opacity: node.opacity })}/>`;
  }
}

/** Serializes a frame to a standalone SVG document. */
export function frameToSVG(frame: RenderFrame): string {
  const bg = frame.background ? `<rect width="100%" height="100%" fill="${escapeAttr(frame.background)}"/>` : "";
  const defs = frame.defs ? `<defs>${frame.defs}</defs>` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${frame.width}" height="${frame.height}" viewBox="0 0 ${frame.width} ${frame.height}">` +
    defs +
    bg +
    frame.nodes.map(nodeToString).join("") +
    `</svg>`
  );
}

/**
 * Returns a copy of a frame whose SVG ids (defs, groups, masks, filters, gradients) are prefixed,
 * so two frames can be composited into one document (crossfades between shots).
 */
export function prefixFrame(frame: RenderFrame, prefix: string): RenderFrame {
  const ns = (v: string) => namespaceIds(v, prefix);
  const fixUrl = (v: string | undefined) => (v ? v.replace(/url\(#([^)]+)\)/g, (_m, id: string) => `url(#${prefix}-${id})`) : v);
  const refs = (n: { svgFilter?: string; clip?: string; mask?: string }) => ({
    ...(n.svgFilter ? { svgFilter: fixUrl(n.svgFilter) } : {}),
    ...(n.clip ? { clip: fixUrl(n.clip) } : {}),
    ...(n.mask ? { mask: fixUrl(n.mask) } : {}),
  });
  const walk = (n: RenderNode): RenderNode => {
    switch (n.kind) {
      case "group":
        return { ...n, id: n.id ? `${prefix}-${n.id}` : undefined, ...refs(n), children: n.children.map(walk) };
      case "markup":
        return { ...n, ...refs(n), markup: ns(n.markup) };
      case "path":
        return { ...n, attrs: Object.fromEntries(Object.entries(n.attrs).map(([k, v]) => [k, typeof v === "string" ? (fixUrl(v) as string) : v])) };
    }
  };
  return { ...frame, defs: ns(frame.defs), nodes: frame.nodes.map(walk) };
}
