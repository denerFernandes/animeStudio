import {
  type CompiledScene,
  type Mat,
  type RenderNode,
  type ToonDoc,
  actorPose,
  evaluateScene,
  identity,
  invert,
  multiply,
  previewScene,
} from "@anime-studio/core";
import { type ConvertContext, type Piece, collectDefs, pathToBeziers, roundBezier, svgToPieces } from "./svg";
import { property, sampledTransform, staticTransform } from "./transform";
import type { LottieAnimation, LottieAsset, LottieBezier, LottieKeyframe, LottieLayer, LottieShape, LottieTransform } from "./types";

export interface LottieOptions {
  /** First second exported (default 0). */
  from?: number;
  /** Last second (exclusive; default the scene's duration). */
  to?: number;
  /** Frame rate (default the scene's). */
  fps?: number;
  /** The animation's `nm` (default `"animeStudio"`). */
  name?: string;
  /**
   * Nest each actor's parts under one null layer per bone (default true): the bones carry the
   * sampled motion and the parts sit still on them, as a rig in After Effects would. Off, every part
   * carries its own sampled transform.
   */
  bones?: boolean;
  /** How many distinct drawings one node may switch between before it is left out (default 32). */
  maxVariants?: number;
}

export interface LottieResult {
  lottie: LottieAnimation;
  /** What could not be exported exactly (each message once). */
  warnings: string[];
}

/** One drawn or grouping thing in one frame, flattened out of the render tree. */
interface Item {
  key: string;
  parent?: string;
  /** Local matrix (relative to the parent item, else the screen). */
  matrix: Mat;
  /** Effective opacity (0–1): Lottie parenting does not pass opacity down, so it is multiplied out here. */
  opacity: number;
  /** Undefined for nulls (groups, bones). */
  content?: { markup: string } | { d: string; attrs: Record<string, string | number> };
}

const det = (m: Mat) => m[0] * m[3] - m[1] * m[2];

/** Flattens one frame's render nodes into items, bottom first; actor parts re-parented onto bone nulls. */
function flatten(scene: CompiledScene, t: number, nodes: RenderNode[], bones: boolean, warn: (m: string) => void, skip: (key: string) => boolean): Item[] {
  const items: Item[] = [];
  const poses = new Map<string, ReturnType<typeof actorPose>>();
  const actorOf = (groupKey: string) => {
    const m = /^actor-(.+?)(-hand|-behind)?$/.exec(groupKey);
    if (!m) return undefined;
    const actor = scene.actors.find((a) => a.id === m[1]);
    if (!actor) return undefined;
    return { actor, prefix: `${actor.id}-${m[2] === "-hand" ? "h-" : m[2] === "-behind" ? "b-" : ""}` };
  };

  const walk = (list: RenderNode[], parent: string | undefined, opacity: number) => {
    for (const n of list) {
      const key = parent ? `${parent}/${n.key}` : n.key;
      if (skip(n.key)) continue;
      const op = opacity * (n.opacity ?? 1);
      if ("filter" in n && n.filter) warn(`${n.key}: screen-space filters (motion blur, depth of field) are not exported`);
      if ("svgFilter" in n && n.svgFilter) warn(`${n.key}: line boil is not exported`);
      if (n.kind === "group") {
        items.push({ key, parent, matrix: n.transform ?? identity(), opacity: op });
        const who = bones ? actorOf(n.key) : undefined;
        if (who) walkActor(n.children, key, op, who.actor, who.prefix);
        else walk(n.children, key, op);
      } else if (n.kind === "markup") items.push({ key, parent, matrix: n.transform ?? identity(), opacity: op, content: { markup: n.markup } });
      else items.push({ key, parent, matrix: identity(), opacity: op, content: { d: n.d, attrs: n.attrs } });
    }
  };

  /** An actor's parts: each part drawn on one bone hangs under that bone's null. */
  const walkActor = (list: RenderNode[], group: string, opacity: number, actor: CompiledScene["actors"][number], prefix: string) => {
    let pose = poses.get(actor.id);
    if (!pose) {
      pose = actorPose(scene, actor, t);
      poses.set(actor.id, pose);
    }
    const rig = actor.rig;
    const added = new Set<number>();
    const boneKey = (i: number) => `${group}/bone:${rig.bones[i].id}`;
    const addBone = (i: number) => {
      if (added.has(i)) return;
      const b = rig.bones[i];
      if (b.parent >= 0) addBone(b.parent);
      added.add(i);
      const world = pose!.world[i];
      const parentWorld = b.parent >= 0 ? pose!.world[b.parent] : identity();
      const ok = Math.abs(det(parentWorld)) > 1e-9;
      items.push({ key: boneKey(i), parent: b.parent >= 0 ? boneKey(b.parent) : group, matrix: ok ? multiply(invert(parentWorld), world) : world, opacity });
    };
    for (const n of list) {
      const partId = n.key.startsWith(prefix) ? n.key.slice(prefix.length) : undefined;
      const part = partId !== undefined ? rig.parts.find((p) => p.id === partId) : undefined;
      const bone = part && "bone" in part && typeof part.bone === "number" ? part.bone : undefined;
      if (n.kind === "markup" && bone !== undefined && Math.abs(det(pose.world[bone])) > 1e-9) {
        addBone(bone);
        const op = opacity * (n.opacity ?? 1);
        if (n.filter) warn(`${n.key}: screen-space filters are not exported`);
        items.push({
          key: `${group}/${n.key}`,
          parent: boneKey(bone),
          matrix: multiply(invert(pose.world[bone]), n.transform ?? identity()),
          opacity: op,
          content: { markup: n.markup },
        });
      } else walk([n], group, opacity);
    }
  };
  walk(nodes, undefined, 1);
  return items;
}

/** Per-key samples over the exported frames. */
interface Track {
  key: string;
  parent?: string;
  /** First frame the key appears in (draw order is merged by first appearance). */
  order: number;
  matrix: (Mat | undefined)[];
  opacity: number[];
  content: (string | undefined)[];
  kind: "null" | "markup" | "path";
  /** Path content per frame (for `path` nodes). */
  paths: (({ d: string; attrs: Record<string, string | number> }) | undefined)[];
}

/**
 * Merges each frame's draw order into one layer order (Lottie cannot reorder layers over time).
 * Every frame is matched against the order so far, bottom to top: a drawn item takes the first slot
 * of its key above the last one matched, or a new slot is inserted there. A part that changes
 * places in the stacking (a 2.5D rig's far arm going behind the body as it turns) so gets one
 * layer per place, each shown in the frames it is drawn there. Items are renamed to their slot's
 * key (`<key>~<n>` for the second and later slots); nulls draw nothing and keep their key.
 */
function mergeOrder(frames: Item[][]): string[] {
  const order: { key: string; id: string }[] = [];
  const created = new Map<string, number>();
  for (const items of frames) {
    let cursor = -1;
    for (const it of items) {
      if (!it.content) continue;
      let j = -1;
      for (let k = cursor + 1; k < order.length; k++)
        if (order[k].key === it.key) {
          j = k;
          break;
        }
      if (j < 0) {
        const n = created.get(it.key) ?? 0;
        created.set(it.key, n + 1);
        j = cursor + 1;
        order.splice(j, 0, { key: it.key, id: n ? `${it.key}~${n}` : it.key });
      }
      cursor = j;
      it.key = order[j].id;
    }
  }
  const nulls = [...new Set(frames.flatMap((items) => items.filter((it) => !it.content).map((it) => it.key)))];
  return [...nulls, ...order.map((o) => o.id)];
}

/** Same sub-path structure (vertex counts, closed flags): the shape can be keyframed. */
const sameStructure = (a: LottieBezier[], b: LottieBezier[]) => a.length === b.length && a.every((p, i) => p.v.length === b[i].v.length && p.c === b[i].c);

/** Splits segment `j` of a sub-path in two at its middle (de Casteljau): the same curve, one more vertex. */
function splitSegment(b: LottieBezier, j: number): void {
  const n = b.v.length;
  const k = (j + 1) % n;
  const p0 = b.v[j];
  const p3 = b.v[k];
  const c1: [number, number] = [p0[0] + b.o[j][0], p0[1] + b.o[j][1]];
  const c2: [number, number] = [p3[0] + b.i[k][0], p3[1] + b.i[k][1]];
  const mid = (a: [number, number], c: [number, number]): [number, number] => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  const q0 = mid(p0, c1);
  const q1 = mid(c1, c2);
  const q2 = mid(c2, p3);
  const r0 = mid(q0, q1);
  const r1 = mid(q1, q2);
  const m = mid(r0, r1);
  b.o[j] = [q0[0] - p0[0], q0[1] - p0[1]];
  b.i[k] = [q2[0] - p3[0], q2[1] - p3[1]];
  b.v.splice(j + 1, 0, m);
  b.i.splice(j + 1, 0, [r0[0] - m[0], r0[1] - m[1]]);
  b.o.splice(j + 1, 0, [r1[0] - m[0], r1[1] - m[1]]);
}

/**
 * Gives every frame's path the same structure, when the frames only differ in vertex counts (a
 * hose whose closing point merged in one frame, a path with more segments when bent): the
 * sub-paths with fewer vertices get their longest segments split in two until they match. The
 * drawing of each frame is unchanged. Undefined when the sub-path counts or closed flags differ.
 */
function equalize(frames: LottieBezier[][]): LottieBezier[][] | undefined {
  const first = frames[0];
  if (!frames.every((f) => f.length === first.length && f.every((p, i) => p.c === first[i].c))) return undefined;
  const target = first.map((_, i) => Math.max(...frames.map((f) => f[i].v.length)));
  return frames.map((f) =>
    f.map((p, i) => {
      if (p.v.length === target[i]) return p;
      const b: LottieBezier = { c: p.c, v: p.v.map((x) => [...x] as [number, number]), i: p.i.map((x) => [...x] as [number, number]), o: p.o.map((x) => [...x] as [number, number]) };
      while (b.v.length < target[i]) {
        const segs = b.c ? b.v.length : b.v.length - 1;
        if (segs < 1) {
          // A lone point: repeat it.
          b.v.push([...b.v[0]] as [number, number]);
          b.i.push([0, 0]);
          b.o.push([0, 0]);
          continue;
        }
        let best = 0;
        let len = -1;
        for (let j = 0; j < segs; j++) {
          const q = b.v[(j + 1) % b.v.length];
          const l = Math.hypot(q[0] - b.v[j][0], q[1] - b.v[j][1]);
          if (l > len) {
            len = l;
            best = j;
          }
        }
        splitSegment(b, best);
      }
      return roundBezier(b);
    }),
  );
}

const flatBezier = (paths: LottieBezier[]) => paths.flatMap((p) => [...p.v.flat(), ...p.i.flat(), ...p.o.flat()]);
const unflatBezier = (template: LottieBezier[], values: number[]): LottieBezier[] => {
  let k = 0;
  return template.map((p) => {
    const take = (): [number, number][] => p.v.map(() => [values[k++], values[k++]]);
    const v = take();
    const i = take();
    const o = take();
    return { c: p.c, v, i, o };
  });
};

/**
 * The frames of a compiled scene as a Lottie animation. Every frame is evaluated (`evaluateScene`)
 * and sampled: each node of the render tree becomes a layer whose transform and opacity are
 * keyframed per frame (keyframes a straight line already gives are dropped); groups become null
 * layers that their children are parented to; actors' parts hang on one null per bone (see
 * `bones`). Art is converted from SVG to Lottie shapes once per distinct drawing (a switch part's
 * variants are separate layers shown in turn), a part whose path is recomputed every frame (skinned,
 * hose, morph, the 2.5D solids) gets an animated path when its structure stays the same, and
 * embedded PNG images become image assets. Lighting overlays, cel shading, line boil, blur and other
 * filters, masks and clip paths, text and audio are not exported (each one warned about once).
 */
export function lottieFromScene(scene: CompiledScene, opts: LottieOptions = {}): LottieResult {
  const warnings = new Set<string>();
  const warn = (m: string) => warnings.add(m);
  const fps = opts.fps ?? scene.fps;
  const from = opts.from ?? 0;
  const to = Math.min(opts.to ?? scene.duration, scene.duration);
  const total = Math.max(1, Math.round((to - from) * fps));
  const bones = opts.bones ?? true;
  const maxVariants = opts.maxVariants ?? 32;
  const skip = (key: string) => {
    if (key === "lighting" || key.startsWith("shade-")) {
      warn("lighting and cel shading are not exported");
      return true;
    }
    return false;
  };

  // Sample every frame.
  const frames: Item[][] = [];
  let defsMarkup = "";
  let background: string | undefined;
  for (let f = 0; f < total; f++) {
    const t = from + f / fps;
    const frame = evaluateScene(scene, t);
    if (f === 0) {
      defsMarkup = frame.defs;
      background = frame.background;
    }
    frames.push(flatten(scene, t, frame.nodes, bones, warn, skip));
  }
  return assemble(frames, { width: scene.width, height: scene.height, fps, total, name: opts.name ?? "animeStudio", defs: defsMarkup, background, maxVariants, warn, warnings });
}

interface AssembleOptions {
  width: number;
  height: number;
  fps: number;
  total: number;
  name: string;
  defs: string;
  background?: string;
  maxVariants: number;
  warn: (m: string) => void;
  warnings: Set<string>;
}

function assemble(frames: Item[][], o: AssembleOptions): LottieResult {
  const { total, warn } = o;
  const order = mergeOrder(frames);
  const tracks = new Map<string, Track>();
  frames.forEach((items, f) => {
    for (const it of items) {
      let tr = tracks.get(it.key);
      if (!tr) {
        tr = {
          key: it.key,
          parent: it.parent,
          order: f,
          matrix: new Array(total).fill(undefined),
          opacity: new Array(total).fill(0),
          content: new Array(total).fill(undefined),
          paths: new Array(total).fill(undefined),
          kind: !it.content ? "null" : "markup" in it.content ? "markup" : "path",
        };
        tracks.set(it.key, tr);
      }
      tr.matrix[f] = it.matrix;
      tr.opacity[f] = it.opacity;
      if (it.content && "markup" in it.content) tr.content[f] = it.content.markup;
      else if (it.content) {
        tr.paths[f] = it.content;
        tr.content[f] = JSON.stringify(it.content.attrs);
      }
    }
  });

  const ctx: ConvertContext = { defs: collectDefs(o.defs), warn };
  const layers: LottieLayer[] = [];
  const nulls: LottieLayer[] = [];
  const assets: LottieAsset[] = [];
  const assetIds = new Map<string, string>();
  let ind = 1;
  const indOf = new Map<string, number>();
  const pieceCache = new Map<string, Piece[]>();
  for (const key of order) indOf.set(key, ind++);

  /** Holds each sample over the frames a key is missing in (so keyframes never jump while hidden). */
  const filled = (m: (Mat | undefined)[]): Mat[] => {
    const first = m.find((x) => x !== undefined) ?? identity();
    let last = first;
    return m.map((x) => (last = x ?? last));
  };

  const base = (key: string, name: string, ks: LottieTransform, parent?: string) => ({
    ddd: 0 as const,
    ind: indOf.get(key) ?? ind++,
    nm: name,
    ...(parent && indOf.has(parent) ? { parent: indOf.get(parent)! } : {}),
    ks,
    ip: 0,
    op: total,
    st: 0,
    sr: 1 as const,
    ao: 0 as const,
    bm: 0 as const,
  });

  const assetFor = (href: string, w: number, h: number) => {
    const k = `${w}x${h}:${href}`;
    let id = assetIds.get(k);
    if (!id) {
      id = `image_${assets.length}`;
      assetIds.set(k, id);
      assets.push({ id, w, h, u: "", p: href, e: 1 });
    }
    return id;
  };

  /** Layers drawing some pieces under one parent, bottom first (the final list is reversed to top first). */
  const pieceLayers = (pieces: Piece[], name: string, ks: LottieTransform, parentKey: string | undefined, ownKey: string): LottieLayer[] => {
    if (pieces.length === 1 && pieces[0].kind === "shapes") {
      return [{ ...base(ownKey, name, ks, parentKey), ty: 4, shapes: [...pieces[0].groups].reverse() }];
    }
    // Several pieces: a null carries the motion, each piece a child layer (opacity multiplied in).
    const holder = { ...base(ownKey, name, { ...ks, o: { a: 0, k: 100 } }, parentKey), ty: 3 as const };
    nulls.push(holder);
    const out: LottieLayer[] = [];
    pieces.forEach((p, i) => {
      const childKs = p.kind === "image" ? staticTransform(p.matrix, 100) : staticTransform(identity(), 100);
      childKs.o = p.kind === "image" && p.opacity < 1 ? scaleOpacity(ks.o, p.opacity) : ks.o;
      const layer = { ...base(`${ownKey}#${i}`, `${name} ${i}`, childKs), parent: holder.ind };
      out.push(p.kind === "image" ? { ...layer, ty: 2, refId: assetFor(p.href, p.width, p.height) } : { ...layer, ty: 4, shapes: [...p.groups].reverse() });
    });
    return out;
  };

  for (const key of order) {
    const tr = tracks.get(key)!;
    const name = key.split("/").pop()!.replace(/~\d+$/, "");
    const matrices = filled(tr.matrix);
    if (tr.kind === "null") {
      nulls.push({ ...base(key, name, sampledTransform(matrices, 0), tr.parent), ty: 3 });
      continue;
    }
    // Distinct drawings of this key, in order of appearance.
    const variants = [...new Set(tr.content.filter((c): c is string => c !== undefined))];
    if (tr.kind === "path") {
      const paths = tr.paths.map((p) => (p ? pathToBeziers(p.d).map(roundBezier) : undefined));
      const present = paths.filter((p): p is LottieBezier[] => !!p && p.length > 0);
      if (!present.length) continue;
      const attrsList = tr.paths.find((p) => p)!.attrs;
      if (variants.length > 1) warn(`${name}: its paint changes over time; the first paint is used`);
      const same = present.every((p) => sameStructure(p, present[0])) ? present : equalize(present);
      if (same) {
        const template = same[0];
        let n = 0;
        let last = template;
        const values = paths.map((p) => flatBezier((last = p && p.length ? same[n++] : last)));
        const prop = property(values, 0, 0.05);
        // One `sh` per sub-path, static or keyframed on its own.
        const subs: LottieShape[] = template.map((sub, si) =>
          prop.a === 0
            ? { ty: "sh", ks: { a: 0, k: sub } }
            : { ty: "sh", ks: { a: 1, k: (prop.k as LottieKeyframe[]).map((kf) => ({ ...kf, s: [unflatBezier(template, kf.s as number[])[si]] })) } },
        );
        const shapes: LottieShape[] = [{ ty: "gr", nm: name, it: [...subs, ...pathStyle(attrsList, ctx), { ty: "tr", ...staticTransform(identity()) }] }];
        const opacity = tr.opacity.map((op, f) => (tr.paths[f] ? op : 0));
        layers.push({ ...base(key, name, sampledTransform(matrices, 0, opacity), tr.parent), ty: 4, shapes });
      } else {
        warn(`${name}: its path changes structure over time; drawn as one layer per drawing`);
        const distinct = [...new Set(tr.paths.map((p) => p?.d).filter((d): d is string => !!d))];
        if (distinct.length > o.maxVariants) {
          warn(`${name}: more than ${o.maxVariants} different drawings; left out`);
          continue;
        }
        distinct.forEach((d, vi) => {
          const opacity = tr.opacity.map((op, f) => (tr.paths[f]?.d === d ? op : 0));
          const shapes: LottieShape[] = [{ ty: "gr", nm: name, it: [...pathToBeziers(d).map((p) => ({ ty: "sh" as const, ks: { a: 0 as const, k: roundBezier(p) } })), ...pathStyle(attrsList, ctx), { ty: "tr", ...staticTransform(identity()) }] }];
          layers.push({ ...base(vi ? `${key}#v${vi}` : key, vi ? `${name} ${vi}` : name, sampledTransform(matrices, 0, opacity), tr.parent), ty: 4, shapes });
        });
      }
      continue;
    }
    if (variants.length > o.maxVariants) {
      warn(`${name}: more than ${o.maxVariants} different drawings; left out`);
      continue;
    }
    variants.forEach((markup, vi) => {
      let pieces = pieceCache.get(markup);
      if (!pieces) {
        pieces = svgToPieces(markup, { ...ctx, warn: (m) => warn(`${name}: ${m}`) });
        pieceCache.set(markup, pieces);
      }
      if (!pieces.length) return;
      const opacity = tr.opacity.map((op, f) => (tr.content[f] === markup ? op : 0));
      const ks = sampledTransform(matrices, 0, opacity);
      const ownKey = vi ? `${key}#v${vi}` : key;
      const variantName = variants.length > 1 ? `${name} [${vi}]` : name;
      layers.push(...pieceLayers(pieces, variantName, ks, tr.parent, ownKey));
    });
  }

  // Lottie lists the top layer first.
  const out: LottieLayer[] = [...layers.reverse(), ...nulls];
  if (o.background) {
    out.push({ ...base("#background", "background", staticTransform(identity())), ty: 1, sc: o.background, sw: o.width, sh: o.height });
  }
  // Every index unique, parents present.
  const lottie: LottieAnimation = {
    v: "5.7.4",
    fr: o.fps,
    ip: 0,
    op: total,
    w: o.width,
    h: o.height,
    nm: o.name,
    ddd: 0,
    assets,
    layers: out,
    meta: { g: "animeStudio" },
  };
  return { lottie, warnings: [...o.warnings] };
}

/** Multiplies an opacity property by a constant factor. */
function scaleOpacity(p: LottieTransform["o"], k: number): LottieTransform["o"] {
  if (p.a === 0) return { a: 0, k: p.k * k };
  return { a: 1, k: p.k.map((kf) => ({ ...kf, s: (kf.s as number[]).map((v) => v * k) })) };
}

/** A path node's attributes → Lottie fill / stroke items (stroke first: drawn on top). */
function pathStyle(attrs: Record<string, string | number>, ctx: ConvertContext): LottieShape[] {
  const style = Object.entries(attrs)
    .map(([k, v]) => `${k}="${String(v).replace(/"/g, "&quot;")}"`)
    .join(" ");
  const pieces = svgToPieces(`<path d="M0 0L1 0L1 1Z" ${style}/>`, ctx);
  const group = pieces[0]?.kind === "shapes" ? (pieces[0].groups[0] as { it: LottieShape[] }) : undefined;
  return group ? group.it.filter((s) => s.ty === "fl" || s.ty === "st" || s.ty === "gf") : [];
}

export interface CharacterLottieOptions extends LottieOptions {
  /** The clip to play (default the first clip). */
  clip?: string;
  /** Canvas size (default 512 × 512). */
  width?: number;
  height?: number;
  /** Character scale (default: fitted to the canvas, as `previewScene` does). */
  scale?: number;
  /** Background colour (default none: transparent). */
  background?: string;
}

/**
 * A character's clip as a Lottie animation: the character stands in the middle of a `width` ×
 * `height` canvas (fitted like `previewScene`), playing `clip` once — one cycle of a looping clip,
 * so the Lottie loops seamlessly (with physics, the cycle after two cycles of settling).
 */
export function lottieFromCharacter(doc: ToonDoc, opts: CharacterLottieOptions = {}): LottieResult {
  const clip = opts.clip ?? Object.keys(doc.clips ?? {})[0];
  if (clip && !doc.clips?.[clip]) throw new Error(`unknown clip "${clip}" (clips: ${Object.keys(doc.clips ?? {}).join(", ") || "none"})`);
  const def = clip ? doc.clips![clip] : undefined;
  const length = def?.duration ?? 1;
  const settle = def?.loop && (doc.physics?.length ?? 0) > 0 ? 2 * length : 0;
  const fps = opts.fps ?? 30;
  const scene = previewScene(doc, {
    clip,
    width: opts.width ?? 512,
    height: opts.height ?? 512,
    fps,
    duration: settle + length + 1 / fps,
    ...(opts.scale !== undefined ? { scale: opts.scale } : {}),
    ...(opts.background ? { background: opts.background } : { background: "none" }),
  });
  const from = opts.from ?? settle;
  const to = opts.to ?? settle + length;
  const result = lottieFromScene(scene, { ...opts, fps, from, to, name: opts.name ?? doc.name });
  if (!opts.background) result.lottie.layers = result.lottie.layers.filter((l) => l.nm !== "background");
  return result;
}

