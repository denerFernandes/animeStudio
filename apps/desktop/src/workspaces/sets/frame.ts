import { type CompiledScene, type Mat, type RenderFrame, type RenderNode, compileScene, evaluateScene, invert, multiply } from "@anime-studio/core";
import { splitRuns } from "@anime-studio/react";
import type { SetDoc } from "../../project/schema";
import { type ItemRef, getItem, nodeKey, setToScene } from "./model";
import { type Placement, type ViewCamera, placementMatrix, placementOf, viewFor } from "./transform";

/**
 * The engine side of the set editor: compiling a set for the stage, re-placing dragged items in
 * an evaluated frame without compiling again, finding the item under the pointer in the frame's
 * DOM, and thumbnails.
 */

/** Compiles a set as the editor shows it (hidden items left out; `camera` the view camera). */
export function compileSet(set: SetDoc, camera: ViewCamera & Record<string, unknown>): { scene: CompiledScene | null; error: string | null } {
  try {
    return { scene: compileScene(setToScene(set, { editorView: true, camera }), { characters: {} }), error: null };
  } catch (e) {
    return { scene: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * The frame with dragged items re-placed (only their `x`, `y`, `rotation`, `scale` changed since
 * `base`, the document the frame was evaluated from): each item's node gets the change of its
 * placement through its depth's view, `V·P'·P⁻¹·V⁻¹`, before its transform. Clips and masks in
 * scene space stay where they are, as in the engine. Returns `frame` itself when nothing moved.
 */
export function replaceInFrame(frame: RenderFrame, base: SetDoc, doc: SetDoc, refs: ItemRef[], cam: ViewCamera): RenderFrame {
  const deltas = new Map<string, Mat>();
  for (const r of refs) {
    const a = getItem(base, r);
    const b = getItem(doc, r);
    if (!a || !b) continue;
    const pa = placementOf(a);
    const pb = placementOf(b);
    if (samePlacement(pa, pb)) continue;
    const view = viewFor(doc.width, doc.height, cam, a.parallax ?? 1);
    deltas.set(nodeKey(r), multiply(multiply(view, multiply(placementMatrix(pb), invert(placementMatrix(pa)))), invert(view)));
  }
  if (!deltas.size) return frame;
  const patch = (n: RenderNode): RenderNode => {
    const d = deltas.get(n.key);
    if (!d || n.kind === "path") return n;
    return { ...n, transform: n.transform ? multiply(d, n.transform) : d };
  };
  return { ...frame, nodes: frame.nodes.map(patch) };
}

const samePlacement = (a: Placement, b: Placement) => a.x === b.x && a.y === b.y && a.rotation === b.rotation && a.sx === b.sx && a.sy === b.sy;

/** The item a frame node draws (`layer-sky` → layer sky), or null (lighting, fx…). */
export function refOfNode(key: string): ItemRef | null {
  if (key.startsWith("layer-")) return { kind: "layer", id: key.slice(6) };
  if (key.startsWith("prop-")) return { kind: "prop", id: key.slice(5) };
  return null;
}

/**
 * The items under a client point, topmost first, found in the DOM `ToonFrame` drew in `container`
 * (its stacked `<svg>` runs, one top-level child per node after the first run's defs and
 * background). Exact to the drawn shapes: transparent parts of an item's box do not count.
 */
export function itemsAtPoint(container: HTMLElement, frame: RenderFrame, clientX: number, clientY: number): ItemRef[] {
  const runs = splitRuns(frame.nodes);
  const svgs = [...container.querySelectorAll(":scope > div > svg")];
  const out: ItemRef[] = [];
  const seen = new Set<string>();
  for (const el of document.elementsFromPoint(clientX, clientY)) {
    const svg = el.closest("svg");
    if (!svg || svg === el) continue;
    const run = svgs.indexOf(svg);
    if (run < 0) continue;
    let child: Element = el;
    while (child.parentElement && child.parentElement !== (svg as Element)) child = child.parentElement;
    const kids = [...svg.children].filter((k) => k.tagName.toLowerCase() !== "defs");
    let i = kids.indexOf(child);
    if (run === 0 && frame.background) i -= 1;
    const node = runs[run]?.nodes[i];
    const ref = node ? refOfNode(node.key) : null;
    if (ref && !seen.has(node!.key)) {
      seen.add(node!.key);
      out.push(ref);
    }
  }
  return out;
}

const thumbCache = new WeakMap<object, RenderFrame | null>();

/** A set's still at rest (its own camera), for thumbnails; null when it cannot be drawn. Cached per document. */
export function setThumbnail(set: SetDoc): RenderFrame | null {
  if (thumbCache.has(set)) return thumbCache.get(set)!;
  let frame: RenderFrame | null = null;
  try {
    frame = evaluateScene(compileScene(setToScene(set, { editorView: true }), { characters: {} }), 0);
  } catch {
    frame = null;
  }
  thumbCache.set(set, frame);
  return frame;
}
