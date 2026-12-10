/** Frame drawing helpers: fx targets, line boil, afterimages, stretches, compositing looks and impact frames. */

import { afterimageFilter, afterimageOpacity, afterimageTimes, clipDef, type ClipSpace, impactFilter, type ImpactStyle, invertColor, itemFilterDef, lookId, maskDef, posterizeColor, stretchEnvelope, stretchMatrix } from "../anime";
import { type CameraState, matScale } from "../camera";
import { nodeBounds } from "../bounds";
import { BODY_ANCHOR_AT } from "../fx";
import { apply, clamp, formatNumber, hashString, type Mat, multiply, type Vec2 } from "../math";
import type { EvaluatedPose } from "../pose";
import { renderCharacter, type RenderNode } from "../render";
import { actorPose } from "./actorPose";
import { viewMatrix } from "./camera";
import { actorPlacement, actorPlacementState, drawingTime, placementMatrix } from "./placement";
import { propPlacement } from "./props";
import { resolveTargetPoint } from "./targets";
import type { CompiledActor, CompiledFx, CompiledLook, CompiledScene } from "./types";

/** Screen point of a transition target (posed actor head / prop / scene point; default: center). */
/**
 * Screen point of an effect's other end: an actor's chest (60 % of the way from its feet to its
 * posed head), a prop, or a scene point.
 */
export function fxTargetScreen(scene: CompiledScene, cam: CameraState, target: string | Vec2, t: number, poses: Map<string, EvaluatedPose>): Vec2 {
  const v = viewMatrix(scene, cam, 1);
  if (typeof target !== "string") return apply(v, target);
  const actor = scene.actors.find((a) => a.id === target);
  if (actor) {
    const am = multiply(viewMatrix(scene, cam, actor.def.parallax ?? 1), actorPlacement(actor, t));
    const head = actor.rig.anchors.head;
    const pose = poses.get(actor.id);
    const local: Vec2 = head && pose ? apply(multiply(pose.world[head.bone], actor.rig.bones[head.bone].setupWorldInv), head.at) : [0, 0];
    return apply(am, [local[0] * BODY_ANCHOR_AT, local[1] * BODY_ANCHOR_AT]);
  }
  const prop = scene.props.find((p) => p.id === target);
  if (prop) {
    const pl = propPlacement(scene, prop, t, poses);
    return apply(v, [pl.x, pl.y]);
  }
  return apply(v, [0, 0]);
}

export function transitionCenter(scene: CompiledScene, cam: CameraState, target: string | Vec2 | undefined, t: number, poses?: Map<string, EvaluatedPose>): Vec2 {
  const p = target === undefined ? null : resolveTargetPoint(scene, target, t, true, poses);
  return p ? apply(viewMatrix(scene, cam, 1), p) : [scene.width / 2, scene.height / 2];
}

/** Displacement of the line boil on screen at `boil` 1 (px), and the least it shrinks to for small items. */
const BOIL_PX = 2.4;
const BOIL_MIN_PX = 1;

/**
 * Line boil: the SVG filter that makes an item's outlines wobble (turbulence noise displacing its
 * pixels), redrawn every two frames. It is set on the item's own (transformed) element, so the noise
 * belongs to the drawing (a held drawing under a moving camera does not swim) and its strength is
 * given in the item's units: `BOIL_PX × boil` screen px at a screen scale of 1 or more, shrinking
 * with the item (down to `BOIL_MIN_PX × boil`) for small, far ones. The seed steps every two frames
 * of the item's drawing time (on twos and threes: with each drawing), offset per item by `hashString`
 * of its key; the same frame always gets the same seed.
 */
export function boilFilter(key: string, boil: number, drawnTime: number, fps: number, m: Mat): { ref: string; def: string } {
  const id = `boil-${key.replace(/[^\w-]/g, "_")}`;
  const seed = Math.floor((drawnTime * fps) / 2 + 1e-6) + 1 + (hashString(key) % 100000);
  const s = matScale(m) || 1;
  const scale = (boil * clamp(BOIL_PX * s, BOIL_MIN_PX, BOIL_PX)) / s;
  return {
    ref: `url(#${id})`,
    def:
      `<filter id="${id}" x="-10%" y="-10%" width="120%" height="120%">` +
      `<feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="${seed}" result="n"/>` +
      `<feDisplacementMap in="SourceGraphic" in2="n" scale="${formatNumber(scale)}" xChannelSelector="R" yChannelSelector="G"/></filter>`,
  };
}

/**
 * Afterimage copies of an actor at `t`: for each `afterimage` under way, its copies at earlier
 * drawings (`afterimageTimes`), each drawn where the actor was then (its pose and placement at that
 * time, through this frame's camera `view`), tinted and faded, just behind the actor. The tint
 * filters are appended to `defs`.
 */
export function afterimageNodes(scene: CompiledScene, actor: CompiledActor, t: number, view: Mat, z: number, defs: string[]): { z: number; node: RenderNode }[] {
  const out: { z: number; node: RenderNode }[] = [];
  const td = drawingTime(scene, actor, t);
  (scene.afterimages ?? []).forEach((e, i) => {
    if (e.actor !== actor.id) return;
    const copies = afterimageTimes(e.start, e.start + e.duration, e.count, e.spacing, td);
    if (!copies.length) return;
    const id = `afterimage-${actor.id}-${i}`;
    defs.push(afterimageFilter(id, e.color, e.tint));
    for (const [k, tk] of copies) {
      const pl = actorPlacementState(actor, tk);
      const opacity = afterimageOpacity(e.opacity, k, e.count) * pl.opacity;
      if (!(opacity > 0.005)) continue;
      out.push({
        // At the actor's own depth, drawn just before it (the farthest first): over the set and
        // whatever is under the actor, under the actor itself.
        z,
        node: {
          kind: "group",
          key: `${id}-${k}`,
          transform: multiply(view, placementMatrix(pl)),
          opacity,
          svgFilter: `url(#${id.replace(/[^\w-]/g, "_")})`,
          children: renderCharacter(actor.rig, actorPose(scene, actor, tk), `${actor.id}-a${i}k${k}-`),
        },
      });
    }
  });
  return out;
}

/** Smear amount of an actor at drawing time `td`: the scene's, raised by any `smear` action under way. */
export function smearAmount(scene: CompiledScene, actor: CompiledActor, td: number): number {
  let amount = scene.animation.smear ?? 0;
  for (const sp of scene.smearSpans ?? []) if (sp.actor === actor.id && td >= sp.start - 1e-9 && td < sp.end) amount = Math.max(amount, sp.amount);
  return amount;
}

/** A point of a posed actor in character space: `origin` (between the feet), `body` (the chest) or a rig anchor. */
function actorPoint(actor: CompiledActor, pose: EvaluatedPose, name: string): Vec2 {
  const at = (n: string): Vec2 => {
    const a = actor.rig.anchors[n];
    return apply(multiply(pose.world[a.bone], actor.rig.bones[a.bone].setupWorldInv), a.at);
  };
  if (name === "origin") return [0, 0];
  if (name === "body" && !actor.rig.anchors.body) {
    const head = actor.rig.anchors.head ? at("head") : ([0, 0] as Vec2);
    return [head[0] * BODY_ANCHOR_AT, head[1] * BODY_ANCHOR_AT];
  }
  return actor.rig.anchors[name] ? at(name) : [0, 0];
}

/**
 * The `stretch` actions under way on an actor at its drawing time, as one screen-space matrix (each
 * about its anchor on screen, seen through `m0`); undefined when none is.
 */
export function stretchWarp(scene: CompiledScene, actor: CompiledActor, pose: EvaluatedPose, m0: Mat, td: number): Mat | undefined {
  let warp: Mat | undefined;
  for (const st of scene.stretches ?? []) {
    if (st.actor !== actor.id) continue;
    const env = stretchEnvelope((td - st.start) / st.duration);
    if (env === 0) continue;
    const s = stretchMatrix(apply(m0, actorPoint(actor, pose, st.anchor)), st.angle, 1 + st.amount * env);
    warp = warp ? multiply(s, warp) : s;
  }
  return warp;
}

/**
 * Composites a layer's, prop's or actor's look onto its nodes: the filter presets inside each node
 * (in the item's own units), the blend mode, clip and mask on its screen-space wrapper. The clip and
 * mask shapes are placed by `space`: the scene through `view`, the screen as is, the item's own art
 * through `local`. Their defs are appended to `defs`.
 */
export function applyLook(look: CompiledLook | undefined, key: string, nodes: RenderNode[], view: Mat, local: Mat, defs: string[]): void {
  if (!look) return;
  const place = (space: ClipSpace): Mat => (space === "scene" ? view : space === "local" ? local : [1, 0, 0, 1, 0, 0]);
  let filter: string | undefined;
  if (look.filter) {
    const id = lookId("look", key);
    defs.push(itemFilterDef(id, look.filter, look.size));
    filter = `url(#${id})`;
  }
  let clip: string | undefined, mask: string | undefined;
  if (look.clip) {
    const id = lookId("clip", key);
    defs.push(clipDef(id, look.clip.art, place(look.clip.space)));
    clip = `url(#${id})`;
  }
  if (look.mask) {
    const id = lookId("mask", key);
    defs.push(maskDef(id, look.mask.art, place(look.mask.space)));
    mask = `url(#${id})`;
  }
  nodes.forEach((n, i) => {
    if (n.kind === "path") return;
    if (filter) {
      if (n.kind === "markup") nodes[i] = { ...n, markup: `<g filter="${filter}">${n.markup}</g>` };
      else nodes[i] = { ...n, children: [{ kind: "group", key: `${n.key}-look`, svgFilter: filter, children: n.children }] };
    }
    const node = nodes[i] as Exclude<RenderNode, { kind: "path" }>;
    nodes[i] = { ...node, ...(look.blend ? { blend: look.blend } : {}), ...(clip ? { clip } : {}), ...(mask ? { mask } : {}) };
  });
}

/** Does a node draw on a layer of its own (a filter, blend mode, clip, mask or fade, here or inside)? */
function layered(n: RenderNode): boolean {
  if (n.kind === "path") return false;
  if (n.svgFilter || n.filter || n.blend || n.clip || n.mask || (n.opacity !== undefined && n.opacity < 1)) return true;
  return n.kind === "group" ? n.children.some(layered) : /\s(?:filter|mask|clip-path|opacity)\s*=|mix-blend-mode/.test(n.markup);
}

/** Does a node hold drawing `svgBounds` does not measure (text, images, `<use>` references)? */
function unmeasured(n: RenderNode): boolean {
  if (n.kind === "path") return false;
  return n.kind === "group" ? n.children.some(unmeasured) : /<(?:use|text|image|foreignObject)\b/.test(n.markup);
}

/**
 * Leaves out the items drawn on a layer of their own (a filter such as a glow, a blend mode, a
 * clip, a mask or a fade) whose drawing lies wholly beyond a frame's width or height outside the
 * frame: nothing of them can show (no filter reaches that far), and resvg, the CLI's rasterizer,
 * aborts the whole process on a layer that misses its working area (the canvas and up to about one
 * frame around it). Items with drawing that is not measured (text, images, references) are kept.
 */
export function cullOffFrame<T extends { node: RenderNode }>(items: T[], width: number, height: number): T[] {
  return items.filter(({ node }) => {
    if (!layered(node) || unmeasured(node)) return true;
    const b = nodeBounds([node]);
    if (!b) return true;
    return b[2] >= -width && b[0] <= 2 * width && b[3] >= -height && b[1] <= 2 * height;
  });
}

/** Render items of a frame before sorting: draw order `z`, insertion `order`. */
export interface FrameItem {
  z: number;
  order: number;
  node: RenderNode;
}

/**
 * Restyles a frame's sorted items for the `impactFrame` under way, if it is not a plain flash:
 * `silhouette` — everything from just under the lowest actor or prop upwards (captions excepted) as
 * solid shapes of one tone on a backdrop of the other, the set under it left out; `invert` — every
 * item and the background with inverted colours; `posterize` — every item and the background in two
 * tones by brightness. Silhouette and posterize swap their tones halfway, as a flash goes white then
 * black. Shading and the lighting overlay are left out of silhouettes and posterized frames.
 */
export function impactItems(scene: CompiledScene, t: number, items: FrameItem[], defs: string[]): FrameItem[] {
  let e: CompiledFx | undefined;
  for (const f of scene.fx) if (f.type === "impactFrame" && f.variant && f.variant !== "flash" && t >= f.start && t <= f.start + f.duration) e = f;
  if (!e) return items;
  const style = e.variant as Exclude<ImpactStyle, "flash">;
  const swap = (t - e.start) / e.duration >= 0.5 - 1e-6;
  const ink = e.color, paper = e.fill ?? "#ffffff";
  const [shape, back] = swap ? [paper, ink] : [ink, paper];
  const id = `impact-${e.seed}`;
  defs.push(impactFilter(id, style, shape, back));
  const ref = `url(#${id})`;
  const restyle = (n: RenderNode): RenderNode =>
    n.kind !== "path" && !n.svgFilter ? { ...n, svgFilter: ref } : { kind: "group", key: n.key, svgFilter: ref, children: [{ ...n, key: `${n.key}-in` } as RenderNode] };
  const W = scene.width, H = scene.height;
  const rect = (fill: string) => `<rect x="0" y="0" width="${W}" height="${H}" fill="${fill}"/>`;
  if (style === "invert") {
    const bg = scene.background ? [{ z: -Infinity, order: -1, node: { kind: "markup", key: "impact-bg", markup: rect(invertColor(scene.background)) } as RenderNode }] : [];
    return [...bg, ...items.map((it) => ({ ...it, node: restyle(it.node) }))];
  }
  const keep = items.filter((it) => !it.node.key.startsWith("shade-") && it.node.key !== "lighting");
  if (style === "posterize") {
    const bg = scene.background ? [{ z: -Infinity, order: -1, node: { kind: "markup", key: "impact-bg", markup: rect(posterizeColor(scene.background, shape, back)) } as RenderNode }] : [];
    return [...bg, ...keep.map((it) => ({ ...it, node: restyle(it.node) }))];
  }
  // Silhouette: the backdrop just under the first actor, afterimage or prop drawn (items are sorted:
  // what is drawn before it — the set, effects behind the actors — is covered and left out).
  let first = keep.findIndex((it) => it.z < 1e6 && /^(actor|prop|afterimage)-/.test(it.node.key));
  if (first < 0) first = keep.findIndex((it) => it.z >= 1e6);
  if (first < 0) first = keep.length;
  const backdrop: FrameItem = { z: first < keep.length ? keep[first].z : Infinity, order: -1, node: { kind: "markup", key: "impact-backdrop", markup: rect(back) } };
  return [backdrop, ...keep.slice(first).map((it) => (it.z < 1e6 ? { ...it, node: restyle(it.node) } : it))];
}
