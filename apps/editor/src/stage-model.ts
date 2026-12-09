import { type ActionDef, type Mat, type RenderFrame, type RenderNode, type SceneDoc, nodeBounds } from "@anime-studio/core";

/**
 * The scene stage's model: pure functions for placing actors, props and layers by dragging on the
 * preview, hit-testing the engine's frame, the camera framing (base camera, camera moves, "key
 * camera here"), the world view used to see the camera's frame, and safe-area guides. Placement
 * edits write the scene's placement fields (`x`, `y`, `scale`, `rotation`, `flip`), never keys.
 */

export type StageItemKind = "actor" | "prop" | "layer";

/** An item on the stage: an actor, a prop or a layer of the scene, by id. */
export interface StageItem {
  kind: StageItemKind;
  id: string;
}

export type Bounds = [number, number, number, number];

const LIST: Record<StageItemKind, "actors" | "props" | "layers"> = { actor: "actors", prop: "props", layer: "layers" };

/** The placement fields an item has in the document (or `undefined` when it is not there). */
export interface Placement {
  x: number;
  y: number;
  scale: number | [number, number];
  rotation: number;
  flip: boolean;
  parallax: number;
  z: number;
  opacity: number;
}

type Placed = { id: string; x?: number; y?: number; scale?: number | [number, number]; rotation?: number; parallax?: number; z?: number; opacity?: number; flip?: boolean };

function entry(doc: SceneDoc, item: StageItem): Placed | undefined {
  return ((doc[LIST[item.kind]] ?? []) as Placed[]).find((e) => e.id === item.id);
}

export const sameItem = (a: StageItem | null | undefined, b: StageItem | null | undefined): boolean => !!a && !!b && a.kind === b.kind && a.id === b.id;

/** Whether the item still exists in the document. */
export const hasItem = (doc: SceneDoc, item: StageItem): boolean => !!entry(doc, item);

/** An item's placement with the engine's defaults filled in. */
export function placementOf(doc: SceneDoc, item: StageItem): Placement | undefined {
  const e = entry(doc, item);
  if (!e) return undefined;
  return { x: e.x ?? 0, y: e.y ?? 0, scale: e.scale ?? 1, rotation: e.rotation ?? 0, flip: !!e.flip, parallax: e.parallax ?? 1, z: e.z ?? 0, opacity: e.opacity ?? 1 };
}

const round = (v: number, step = 1) => Math.round(v / step) * step;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Changes an item's fields (a `undefined` value removes the field). Returns `doc` when nothing changes. */
export function setPlacement(doc: SceneDoc, item: StageItem, patch: Partial<Omit<Placed, "id">>): SceneDoc {
  const key = LIST[item.kind];
  const list = (doc[key] ?? []) as Placed[];
  const i = list.findIndex((e) => e.id === item.id);
  if (i < 0) return doc;
  const next = { ...list[i] } as Record<string, unknown>;
  let changed = false;
  for (const [k, v] of Object.entries(patch)) {
    if (JSON.stringify(next[k]) === JSON.stringify(v)) continue;
    changed = true;
    if (v === undefined) delete next[k];
    else next[k] = v;
  }
  if (!changed) return doc;
  const copy = [...list];
  copy[i] = next as Placed;
  return { ...doc, [key]: copy } as SceneDoc;
}

/**
 * Moves an item by a scene-space offset from its placement in `from` (the document when the drag
 * started), rounded to whole pixels. Actors keep their `y` (they stay on the ground) unless
 * `free`; an actor standing on a surface (`ground`) never takes a `y`.
 */
export function moveItem(from: SceneDoc, item: StageItem, dx: number, dy: number, o: { free?: boolean } = {}): SceneDoc {
  const p = placementOf(from, item);
  if (!p) return from;
  const e = entry(from, item) as Placed & { ground?: unknown };
  const keepY = item.kind === "actor" && (!o.free || e.ground !== undefined);
  return setPlacement(from, item, keepY ? { x: round(p.x + dx) } : { x: round(p.x + dx), y: round(p.y + dy) });
}

/** Scales an item by a factor from its scale in `from` (a `[sx, sy]` scale keeps its proportions), at least 0.01. */
export function scaleItem(from: SceneDoc, item: StageItem, factor: number): SceneDoc {
  const p = placementOf(from, item);
  if (!p || !Number.isFinite(factor) || factor <= 0) return from;
  const s = p.scale;
  const clampAbs = (v: number) => Math.sign(v || 1) * Math.max(0.01, Math.abs(r3(v * factor)));
  return setPlacement(from, item, { scale: Array.isArray(s) ? [clampAbs(s[0]), clampAbs(s[1])] : clampAbs(s) });
}

/** Flips an item horizontally: an actor's `flip`, a prop's or layer's `scale` x negated. */
export function flipItem(doc: SceneDoc, item: StageItem): SceneDoc {
  const p = placementOf(doc, item);
  if (!p) return doc;
  if (item.kind === "actor") return setPlacement(doc, item, { flip: p.flip ? undefined : true });
  const [sx, sy] = Array.isArray(p.scale) ? p.scale : [p.scale, p.scale];
  return setPlacement(doc, item, { scale: -sx === sy ? sy : [-sx, sy] });
}

/** A screen offset (frame pixels) as a scene offset under a view matrix (`viewMatrix` for the item's parallax). */
export function screenToSceneDelta(m: Mat, dx: number, dy: number): [number, number] {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-12) return [dx, dy];
  return [(m[3] * dx - m[2] * dy) / det, (-m[1] * dx + m[0] * dy) / det];
}

/**
 * The stage item a frame node draws: `actor-<id>` (and its `-hand` / `-behind` passes),
 * `prop-<id>`, `layer-<id>`, matched against the document's ids. Effects, lights and a prop's
 * smear ghosts are not items.
 */
export function itemOfNode(doc: SceneDoc, key: string): StageItem | null {
  const tries: [StageItemKind, string][] = [];
  for (const kind of ["actor", "prop", "layer"] as StageItemKind[]) {
    const prefix = `${kind}-`;
    if (!key.startsWith(prefix)) continue;
    const rest = key.slice(prefix.length);
    tries.push([kind, rest]);
    if (kind === "actor") for (const suffix of ["-hand", "-behind"]) if (rest.endsWith(suffix)) tries.push([kind, rest.slice(0, -suffix.length)]);
  }
  for (const [kind, id] of tries) if (entry(doc, { kind, id })) return { kind, id };
  return null;
}

/** The items a frame draws, top-most last (the frame's own order), with their nodes. */
export function frameItems(doc: SceneDoc, frame: RenderFrame): { item: StageItem; node: RenderNode }[] {
  const out: { item: StageItem; node: RenderNode }[] = [];
  for (const node of frame.nodes) {
    const item = itemOfNode(doc, node.key);
    if (item) out.push({ item, node });
  }
  return out;
}

// Measuring markup is the slow part: a frame's nodes are measured once (hovering re-tests the same frame).
const measured = new WeakMap<RenderNode, Bounds | null>();
function boundsOf(node: RenderNode): Bounds | undefined {
  let b = measured.get(node);
  if (b === undefined) {
    b = nodeBounds([node]) ?? null;
    measured.set(node, b);
  }
  return b ?? undefined;
}

/** An item's bounding box in frame pixels (every node it draws), or `undefined` when it is not drawn. */
export function itemBounds(doc: SceneDoc, frame: RenderFrame, item: StageItem): Bounds | undefined {
  let box: Bounds | undefined;
  for (const f of frameItems(doc, frame)) {
    if (!sameItem(f.item, item)) continue;
    const b = boundsOf(f.node);
    if (!b) continue;
    box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b;
  }
  return box;
}

const inside = (b: Bounds | undefined, x: number, y: number, pad = 0) => !!b && x >= b[0] - pad && x <= b[2] + pad && y >= b[1] - pad && y <= b[3] + pad;

/**
 * The item under a frame point: the top-most actor or prop whose box holds it, else the top-most
 * layer (so the sky never hides the cast). `skip` leaves items out (locked or hidden ones).
 */
export function hitTest(doc: SceneDoc, frame: RenderFrame, x: number, y: number, skip?: (item: StageItem) => boolean): StageItem | null {
  const items = frameItems(doc, frame).reverse();
  let layer: StageItem | null = null;
  for (const { item, node } of items) {
    if (skip?.(item)) continue;
    if (item.kind === "layer") {
      if (!layer && inside(boundsOf(node), x, y)) layer = item;
      continue;
    }
    if (inside(boundsOf(node), x, y, 4)) return item;
  }
  return layer;
}

/** The arrow-key nudge: 1 px, 10 with Shift. */
export const nudgeStep = (shift: boolean): number => (shift ? 10 : 1);

// Camera -------------------------------------------------------------------------------------

export interface Framing {
  x: number;
  y: number;
  zoom: number;
}

/**
 * What decides the framing at time `t`: the scene's base camera (no camera action has started),
 * a camera move (an action with `x`, `y` or `zoom` and no rig), or a rig (`follow`, `frame` or a
 * `path`) that the stage cannot drag.
 */
export type CameraGovernor = { kind: "base" } | { kind: "move"; index: number } | { kind: "rig"; index: number };

const isRig = (a: Record<string, unknown>) => (a.follow !== undefined && a.follow !== null) || (a.frame !== undefined && a.frame !== null) || a.path !== undefined;
const isMove = (a: Record<string, unknown>) => a.x !== undefined || a.y !== undefined || a.zoom !== undefined;

export function cameraGovernor(doc: SceneDoc, t: number): CameraGovernor {
  let best: CameraGovernor = { kind: "base" };
  let at = -Infinity;
  (doc.script ?? []).forEach((a, i) => {
    if (a.action !== "camera" || a.at > t + 1e-9 || a.at < at) return;
    const x = a as unknown as Record<string, unknown>;
    if (isRig(x)) {
      best = { kind: "rig", index: i };
      at = a.at;
    } else if (isMove(x)) {
      best = { kind: "move", index: i };
      at = a.at;
    }
  });
  return best;
}

/** When the governing move ends (the base camera: 0). */
export function governorTime(doc: SceneDoc, g: CameraGovernor): number {
  if (g.kind === "base") return 0;
  const a = doc.script?.[g.index] as (ActionDef & { duration?: number }) | undefined;
  if (!a) return 0;
  return Math.min(doc.duration, a.at + (a.duration ?? (g.kind === "move" ? 1 : 0)));
}

const framingFields = (f: Framing) => ({ x: round(f.x), y: round(f.y), zoom: r3(Math.max(0.05, f.zoom)) });

/** Writes a framing where the governor says: the scene's base `camera`, or the move's target. A rig is left alone. */
export function setFraming(doc: SceneDoc, g: CameraGovernor, f: Framing): SceneDoc {
  const v = framingFields(f);
  if (g.kind === "base") {
    const cam = doc.camera ?? {};
    if (cam.x === v.x && cam.y === v.y && (cam.zoom ?? 1) === v.zoom) return doc;
    return { ...doc, camera: { ...cam, ...v } };
  }
  if (g.kind === "rig") return doc;
  const a = doc.script?.[g.index];
  if (!a) return doc;
  const script = [...(doc.script ?? [])];
  script[g.index] = { ...a, ...v } as ActionDef;
  return { ...doc, script };
}

/**
 * "Key camera here": a `camera` move at `t` (snapped to frames) to a framing, taking `duration`
 * seconds (0 is a cut). Returns the document and the new action's index.
 */
export function keyCamera(doc: SceneDoc, t: number, f: Framing, duration = 1): { doc: SceneDoc; index: number } {
  const fps = doc.fps || 30;
  const at = Math.round(Math.max(0, Math.min(doc.duration, t)) * fps) / fps;
  const action = { at: r3(at), action: "camera", ...framingFields(f), duration: r3(Math.max(0, duration)) } as ActionDef;
  const script = [...(doc.script ?? []), action];
  return { doc: { ...doc, script }, index: script.length - 1 };
}

/** The frame (scene units) a camera framing shows: centred on `x`, `y`, the scene's size over `zoom`. */
export function framingRect(doc: Pick<SceneDoc, "width" | "height">, f: Framing): Bounds {
  const w = doc.width / f.zoom;
  const h = doc.height / f.zoom;
  return [f.x - w / 2, f.y - h / 2, f.x + w / 2, f.y + h / 2];
}

/** A world-view framing that shows the scene's area and the given rectangles with a margin. */
export function worldFraming(doc: Pick<SceneDoc, "width" | "height">, rects: Bounds[], margin = 0.08): Framing {
  let b: Bounds = [0, 0, doc.width, doc.height];
  for (const r of rects) b = [Math.min(b[0], r[0]), Math.min(b[1], r[1]), Math.max(b[2], r[2]), Math.max(b[3], r[3])];
  const w = (b[2] - b[0]) * (1 + 2 * margin);
  const h = (b[3] - b[1]) * (1 + 2 * margin);
  return { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, zoom: Math.min(doc.width / w, doc.height / h) };
}

/**
 * The scene as seen from outside its camera (to show and drag the camera's frame): the camera
 * fixed at `view`, its moves, shakes, transitions, tracks and bounds left out. Everything else
 * plays as in the scene.
 */
export function worldViewDoc(doc: SceneDoc, view: Framing): SceneDoc {
  const script = (doc.script ?? []).filter((a) => a.action !== "camera" && a.action !== "shake" && a.action !== "transition");
  const tracks = doc.tracks ? Object.fromEntries(Object.entries(doc.tracks).filter(([k]) => !k.startsWith("camera."))) : undefined;
  const out: SceneDoc = { ...doc, script, camera: { x: view.x, y: view.y, zoom: view.zoom } };
  if (tracks) out.tracks = tracks;
  return out;
}

// Guides -------------------------------------------------------------------------------------

/** The largest rectangle of an aspect ratio (width / height) centred in a frame. */
export function aspectGuide(width: number, height: number, aspect: number): Bounds {
  const w = Math.min(width, height * aspect);
  const h = w / aspect;
  return [(width - w) / 2, (height - h) / 2, (width + w) / 2, (height + h) / 2];
}

/** A rectangle inset to a fraction of its size about its centre (action safe 0.93, title safe 0.9). */
export function insetRect(r: Bounds, fraction: number): Bounds {
  const dx = ((r[2] - r[0]) * (1 - fraction)) / 2;
  const dy = ((r[3] - r[1]) * (1 - fraction)) / 2;
  return [r[0] + dx, r[1] + dy, r[2] - dx, r[3] - dy];
}

// Actors -------------------------------------------------------------------------------------

const refersTo = (a: ActionDef, id: string) => (a as { actor?: string }).actor === id;

/** How many script actions an actor has (what removing it also removes). */
export const actorActionCount = (doc: SceneDoc, id: string): number => (doc.script ?? []).filter((a) => refersTo(a, id)).length;

/**
 * Removes an actor with its script actions and its `actors.<id>.*` tracks; its character leaves
 * `characters` when no other actor uses it. Other actions that only point at it (a `lookAt`
 * target, a camera `follow`) are left for validation to report.
 */
export function removeActor(doc: SceneDoc, id: string): SceneDoc {
  const actor = (doc.actors ?? []).find((a) => a.id === id);
  if (!actor) return doc;
  const actors = (doc.actors ?? []).filter((a) => a.id !== id);
  const out: SceneDoc = { ...doc, actors, script: (doc.script ?? []).filter((a) => !refersTo(a, id)) };
  if (doc.tracks) out.tracks = Object.fromEntries(Object.entries(doc.tracks).filter(([k]) => !k.startsWith(`actors.${id}.`)));
  if (!actors.some((a) => a.character === actor.character) && doc.characters?.[actor.character] !== undefined) {
    const { [actor.character]: _gone, ...characters } = doc.characters;
    out.characters = characters;
  }
  return out;
}
