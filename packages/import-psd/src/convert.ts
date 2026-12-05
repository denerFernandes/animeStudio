import type { BoneDef, PartDef, ToonDoc, Vec2 } from "@anime-studio/core";
import { type Layer, type LayeredImage, NORMAL_BLENDS } from "./layers";
import { type Rgba, base64, encodePng } from "./png";

export interface LayeredImportOptions {
  /** The character's `name` (default `"imported"`). */
  name?: string;
  /** Alpha (0–255) above which a pixel of a marker layer (bone, anchor, origin) counts as painted. Default 8. */
  threshold?: number;
}

export interface LayeredImportResult {
  doc: ToonDoc;
  warnings: string[];
}

type Pixels = { left: number; top: number } & Rgba;

/** One embedded image of a part, in canvas pixels (the origin is applied when the markup is written). */
interface Piece {
  left: number;
  top: number;
  width: number;
  height: number;
  opacity: number;
  href: string;
}

/** A painted pixel set summarized: centroid, principal axis and the two extreme points along it. */
interface Stroke {
  count: number;
  centroid: Vec2;
  ends: [Vec2, Vec2];
  /** Spread across the axis relative to along it (0 a thin line, 1 a round dot). */
  roundness: number;
}

/** Measures the painted pixels of a marker layer (bone, anchor, origin). */
function measure(img: Pixels, threshold: number): Stroke | undefined {
  const { width, height, data } = img;
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > threshold) {
        n++;
        sx += x + 0.5;
        sy += y + 0.5;
      }
  if (!n) return undefined;
  const cx = sx / n;
  const cy = sy / n;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > threshold) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        xx += dx * dx;
        yy += dy * dy;
        xy += dx * dy;
      }
  // Principal axis of the covariance matrix.
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  const ax = Math.cos(angle);
  const ay = Math.sin(angle);
  let lo = Infinity;
  let hi = -Infinity;
  let across = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > threshold) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const t = dx * ax + dy * ay;
        lo = Math.min(lo, t);
        hi = Math.max(hi, t);
        across = Math.max(across, Math.abs(-dx * ay + dy * ax));
      }
  const along = (hi - lo) / 2;
  const at = (t: number): Vec2 => [img.left + cx + ax * t, img.top + cy + ay * t];
  // A brush stroke's round caps reach half its width past the points it was dragged between.
  const cap = Math.min(across, along);
  return { count: n, centroid: [img.left + cx, img.top + cy], ends: [at(lo + cap), at(hi - cap)], roundness: along > 0 ? Math.min(1, across / along) : 1 };
}

/** Crops a layer's pixels to what is painted (any alpha); undefined when nothing is. */
function crop(img: Pixels): Pixels | undefined {
  const { width, height, data } = img;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return undefined;
  if (x0 === 0 && y0 === 0 && x1 === width - 1 && y1 === height - 1) return img;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) out.set(data.subarray(((y0 + y) * width + x0) * 4, ((y0 + y) * width + x1 + 1) * 4), y * w * 4);
  return { left: img.left + x0, top: img.top + y0, width: w, height: h, data: out };
}

const round = (v: number) => Math.round(v * 100) / 100;
const fmt = (v: number) => String(round(v));

const distToSegment = (p: Vec2, a: Vec2, b: Vec2): number => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

/**
 * Turns a layered drawing into a toon character with the naming convention of `import-svg`.
 *
 * Layer and group names:
 *   bone:<id>[@<parent>]            a stroke painted from joint to tip (the end nearer the parent bone is the joint;
 *                                   the ends are taken half the stroke's width in from its tips, inside the round caps),
 *                                   or a dot (zero length); `bone:root` places the root bone itself
 *   part:<id>@<bone>                a pixel layer or a group: rigid art attached to <bone>
 *   switch:<part>/<variant>@<bone>  variants of a switch part (the topmost one is the default)
 *   skin:<id>@<bones>               raster art cannot be skinned: imported as a rigid part on the first bone (warned)
 *   anchor:<name>@<bone>            a dot marking a named point (its centre)
 *   origin                          a dot marking the character's ground origin (default: the bottom centre of the canvas)
 * Unnamed visible pixel layers outside parts become rigid parts on the root bone; unnamed groups are walked.
 * Raster art is embedded as `data:image/png` images cropped to what is painted, positioned where it
 * was drawn (relative to the origin), with the layer's opacity. Hidden layers are skipped (warned),
 * except switch variants and markers, which are usually hidden. Draw order follows the layers panel
 * (top layer in front).
 */
export function layersToToon(image: LayeredImage, opts: LayeredImportOptions = {}): LayeredImportResult {
  const warnings: string[] = [];
  const warn = (m: string) => warnings.push(m);
  const threshold = opts.threshold ?? 8;
  let origin: Vec2 = [image.width / 2, image.height];

  const bones: { id: string; parent?: string; stroke: Stroke; label: string }[] = [];
  const rigid: { id: string; bone: string; art: Piece[]; order: number }[] = [];
  const switches = new Map<string, { bone: string; variants: [string, Piece[]][]; order: number }>();
  const anchors: Record<string, { bone: string; at: Vec2 }> = {};
  let order = 0;
  let unnamed = 0;
  const usedIds = new Set<string>();

  /** Every pixel layer of a subtree as an embedded image, bottom first. */
  const images = (layer: Layer, inheritedOpacity: number, label: string, includeHidden: boolean): Piece[] => {
    const opacity = inheritedOpacity * layer.opacity;
    if (!NORMAL_BLENDS.has(layer.blend)) warn(`${label}: blend mode "${layer.blend}" is drawn as normal`);
    if (layer.children) {
      const out: Piece[] = [];
      for (const c of [...layer.children].reverse()) {
        if (c.hidden && !includeHidden) {
          warn(`${label}: hidden layer "${c.name}" skipped`);
          continue;
        }
        out.push(...images(c, opacity, `${label}/${c.name}`, includeHidden));
      }
      return out;
    }
    if (!layer.image) return [];
    const c = crop(layer.image);
    if (!c) return [];
    return [{ left: c.left, top: c.top, width: c.width, height: c.height, opacity, href: `data:image/png;base64,${base64(encodePng(c))}` }];
  };

  const uniquePartId = (id: string) => {
    let out = id || "part";
    let i = 2;
    while (usedIds.has(out)) out = `${id}${i++}`;
    usedIds.add(out);
    if (out !== id) warn(`part id "${id}" is taken; renamed "${out}"`);
    return out;
  };

  const marker = (layer: Layer, label: string): Stroke | undefined => {
    const px = layer.image;
    const s = px ? measure(px, threshold) : undefined;
    if (!s) warn(`${label}: nothing painted on the marker layer`);
    if (layer.children) warn(`${label}: a marker must be a pixel layer, not a group`);
    return s;
  };

  // Layers are top first; walking bottom first gives draw order.
  const walk = (layers: Layer[], opacity: number) => {
    for (const layer of [...layers].reverse()) {
      const name = layer.name.trim();
      const colon = name.indexOf(":");
      const kind = colon > 0 ? name.slice(0, colon) : name;
      const rest = colon > 0 ? name.slice(colon + 1) : "";
      const label = name || "(unnamed layer)";
      if (kind === "origin") {
        const s = marker(layer, label);
        if (s) origin = s.centroid;
        continue;
      }
      if (kind === "bone") {
        const [id, parent] = rest.split("@");
        const s = marker(layer, `bone "${id}"`);
        if (s) bones.push({ id, parent, stroke: s, label });
        continue;
      }
      if (kind === "anchor") {
        const [id, bone] = rest.split("@");
        const s = marker(layer, `anchor "${id}"`);
        if (s && bone) anchors[id] = { bone, at: s.centroid };
        else if (s) warn(`anchor "${id}" needs @bone`);
        continue;
      }
      if (kind === "switch") {
        const [path, bone] = rest.split("@");
        const [part, variant] = path.split("/");
        let sw = switches.get(part);
        if (!sw) {
          sw = { bone: bone ?? "root", variants: [], order: order++ };
          switches.set(part, sw);
        }
        const art = images(layer, opacity, label, true);
        if (!art.length) warn(`${label}: nothing painted`);
        sw.variants.push([variant ?? `v${sw.variants.length}`, art]);
        continue;
      }
      if (layer.hidden) {
        warn(`hidden layer "${label}" skipped`);
        continue;
      }
      if (kind === "part" || kind === "skin") {
        const [id, bones] = rest.split("@");
        let bone = bones;
        if (kind === "skin") {
          bone = (bones ?? "root").split(",")[0];
          warn(`skin "${id}": raster art cannot be skinned; imported as a rigid part on "${bone}"`);
        } else if (!bone) warn(`part "${id}" has no @bone; attached to root`);
        const art = images(layer, opacity, label, false);
        if (!art.length) warn(`${label}: nothing painted`);
        else rigid.push({ id: uniquePartId(id), bone: bone ?? "root", art, order: order++ });
        continue;
      }
      if (layer.children) {
        if (!NORMAL_BLENDS.has(layer.blend)) warn(`${label}: blend mode "${layer.blend}" is drawn as normal`);
        walk(layer.children, opacity * layer.opacity);
        continue;
      }
      const art = images(layer, opacity, label, false);
      if (art.length) rigid.push({ id: uniquePartId(`art${unnamed++}`), bone: "root", art, order: order++ });
    }
  };
  walk(image.layers, 1);

  // Switch variants: the topmost layer is the default; we collected bottom first.
  for (const sw of switches.values()) sw.variants.reverse();

  const toSetup = (p: Vec2): Vec2 => [round(p[0] - origin[0]), round(p[1] - origin[1])];
  const imageMarkup = (p: Piece): string =>
    `<image x="${fmt(p.left - origin[0])}" y="${fmt(p.top - origin[1])}" width="${p.width}" height="${p.height}"${p.opacity < 1 ? ` opacity="${round(p.opacity)}"` : ""} href="${p.href}"/>`;
  const art = (list: Piece[]) => list.map(imageMarkup).join("");

  // Bones: parents first; the joint (`from`) is the end of the stroke nearer the parent bone.
  const byId = new Map(bones.map((b) => [b.id, b]));
  const resolved = new Map<string, { from: Vec2; to?: Vec2 }>();
  const ends = (id: string, seen = new Set<string>()): { from: Vec2; to?: Vec2 } => {
    const known = resolved.get(id);
    if (known) return known;
    if (id === "root" && !byId.has("root")) return { from: origin };
    const b = byId.get(id);
    if (!b || seen.has(id)) return { from: origin };
    seen.add(id);
    const s = b.stroke;
    let result: { from: Vec2; to?: Vec2 };
    if (s.roundness > 0.5 || Math.hypot(s.ends[1][0] - s.ends[0][0], s.ends[1][1] - s.ends[0][1]) < 3) result = { from: s.centroid };
    else {
      const p = id === "root" ? { from: origin } : ends(b.parent ?? "root", seen);
      const d = (q: Vec2) => (p.to ? distToSegment(q, p.from, p.to) : Math.hypot(q[0] - p.from[0], q[1] - p.from[1]));
      result = d(s.ends[0]) <= d(s.ends[1]) ? { from: s.ends[0], to: s.ends[1] } : { from: s.ends[1], to: s.ends[0] };
    }
    resolved.set(id, result);
    return result;
  };
  const boneDef = (id: string, parent: string | undefined): BoneDef => {
    const e = ends(id);
    const from = toSetup(e.from);
    return { id, ...(id === "root" ? {} : { parent: parent ?? "root" }), from, ...(e.to ? { to: toSetup(e.to) } : {}) };
  };
  const drawnRoot = byId.get("root");
  if (drawnRoot?.parent) warn(`bone "root" cannot have a parent; "@${drawnRoot.parent}" ignored`);
  const skeleton: BoneDef[] = [drawnRoot ? boneDef("root", undefined) : { id: "root" }];
  const placed = new Set(["root"]);
  const pending = bones.filter((b) => b.id !== "root");
  while (pending.length) {
    const idx = pending.findIndex((b) => placed.has(b.parent ?? "root"));
    if (idx < 0) {
      for (const b of pending) warn(`bone "${b.id}" has unknown parent "${b.parent}"; attached to root`);
      for (const b of pending) b.parent = "root";
      continue;
    }
    const [b] = pending.splice(idx, 1);
    if (placed.has(b.id)) {
      warn(`bone "${b.id}" is defined twice; the second one is ignored`);
      continue;
    }
    skeleton.push(boneDef(b.id, b.parent));
    placed.add(b.id);
  }
  const knownBone = (id: string) => {
    if (!placed.has(id)) {
      warn(`unknown bone "${id}"; attached to root`);
      return "root";
    }
    return id;
  };

  const parts: (PartDef & { order: number })[] = [
    ...rigid.map((r) => ({ id: r.id, type: "rigid" as const, bone: knownBone(r.bone), art: art(r.art), order: r.order })),
    ...[...switches.entries()].map(([id, sw]) => ({
      id: uniquePartId(id),
      type: "switch" as const,
      bone: knownBone(sw.bone),
      variants: Object.fromEntries(sw.variants.map(([k, v]) => [k, art(v)])),
      default: sw.variants[0][0],
      order: sw.order,
    })),
  ];
  parts.sort((a, b) => a.order - b.order);
  if (!parts.length) warn("no painted layers: the character has no parts");

  const doc: ToonDoc = {
    format: "toon",
    version: 1,
    name: opts.name ?? "imported",
    skeleton,
    parts: parts.map(({ order: _o, ...p }) => p as PartDef),
    ...(Object.keys(anchors).length
      ? { anchors: Object.fromEntries(Object.entries(anchors).map(([k, a]) => [k, { bone: knownBone(a.bone), at: toSetup(a.at) }])) }
      : {}),
  };
  return { doc, warnings };
}
