import { type Bounds, type Mat, type RenderFrame, apply, evaluateScene } from "@anime-studio/core";
import { ToonFrame } from "@anime-studio/react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SetDoc } from "../../project/schema";
import { projectStore } from "../../project/store";
import { Stage, type StageApi } from "../../ui/Stage";
import { isTyping } from "../../ui/keys";
import { useContextMenu } from "../../ui/Menu";
import { itemMenu } from "./commands";
import { compileSet, itemsAtPoint, replaceInFrame } from "./frame";
import { type ItemRef, drawOrder, duplicateItems, getItem, isHidden, isLocked, itemKey, parseKey, updateItems } from "./model";
import { select, useSetsUi } from "./state";
import {
  type Guide,
  type Handle,
  HANDLES,
  type Placement,
  type Quad,
  type SnapLine,
  type ViewCamera,
  angleOf,
  artBounds,
  boxLines,
  boxOf,
  boxesIntersect,
  frameLines,
  handlePoint,
  itemMatrix,
  moveBy,
  placementFields,
  placementOf,
  pointInQuad,
  quadOf,
  restCamera,
  rotateTo,
  scaleBy,
  snapMove,
  snapValue,
  viewFor,
} from "./transform";

/** An item as placed on the stage this render. */
interface Geo {
  ref: ItemRef;
  key: string;
  p: Placement;
  view: Mat;
  /** The art's box in its own coordinates. */
  local: Bounds;
  /** Its corners in view space (nw, ne, se, sw). */
  quad: Quad;
  box: Bounds;
  locked: boolean;
}

type Drag =
  | { type: "pending"; start: [number, number]; client: [number, number]; refs: ItemRef[]; dup: boolean; toggle: string | null; backdrop?: { before: string[]; additive: boolean } }
  | { type: "move"; start: [number, number]; base: SetDoc; items: { ref: ItemRef; p0: Placement; view: Mat }[]; box0: Bounds; gesture: string }
  | { type: "scale"; ref: ItemRef; handle: Handle; p0: Placement; view: Mat; local: Bounds; base: SetDoc; gesture: string }
  | { type: "rotate"; ref: ItemRef; p0: Placement; pivot: [number, number]; center: [number, number]; a0: number; base: SetDoc; gesture: string }
  | { type: "box"; start: [number, number]; cur: [number, number]; additive: boolean; before: string[] }
  | { type: "mark"; id: string; gesture: string }
  | { type: "ground"; gesture: string };

let gestures = 0;
const nextGesture = (what: string) => `sets-${what}-${++gestures}`;

const boundsCache = new Map<string, Bounds | undefined>();
/** An art's local box, cached by its markup (measuring parses the SVG). */
function localBounds(art: string): Bounds {
  let b = boundsCache.get(art);
  if (!boundsCache.has(art)) {
    b = artBounds(art);
    if (boundsCache.size > 500) boundsCache.clear();
    boundsCache.set(art, b);
  }
  return b ?? [-20, -20, 20, 20];
}

/** The view camera: the parallax preview's test camera, or the frame at rest. */
export function viewCamera(doc: SetDoc, preview: { dx: number; dy: number; zoom: number } | null): ViewCamera {
  const rest = restCamera(doc.width, doc.height);
  return preview ? { x: rest.x + preview.dx, y: rest.y + preview.dy, zoom: preview.zoom } : rest;
}

const HANDLE_CURSOR: Record<Handle, string> = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" };

/**
 * The set editor's stage: the set drawn by the engine (overscan visible, dimmed outside the
 * frame), the selection with its transform handles, snapping guides, the ground line, marks, safe
 * areas, and every pointer interaction (select, box select, move, Alt-drag duplicate, scale,
 * rotate, drag marks and the ground). While dragging, the frame evaluated at the drag's start is
 * re-placed (no compile per pointer move).
 */
export function SetStage({ file, doc }: { file: string; doc: SetDoc }) {
  const ui = useSetsUi();
  const stage = useRef<StageApi>(null);
  const frameBox = useRef<HTMLDivElement>(null);
  const cam = useMemo(() => viewCamera(doc, ui.preview), [doc.width, doc.height, ui.preview]); // eslint-disable-line react-hooks/exhaustive-deps

  // Playback: scrolling layers and the preview's sweep.
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (!ui.playing) return;
    let raf = 0;
    const t0 = performance.now() - time * 1000;
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      setTime(t % 600);
      if (useSetsUi.getState().sweep && useSetsUi.getState().preview) {
        const p = useSetsUi.getState().preview!;
        useSetsUi.setState({ preview: { ...p, dx: Math.sin(t * 0.6) * doc.width * 0.25 } });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ui.playing, doc.width]); // eslint-disable-line react-hooks/exhaustive-deps

  // The engine's frame: compiled from the drag's base while dragging, re-placed for the move.
  const [dragBase, setDragBase] = useState<{ doc: SetDoc; refs: ItemRef[] } | null>(null);
  const source = dragBase?.doc ?? doc;
  const compiled = useMemo(() => compileSet(source, cam as ViewCamera & Record<string, unknown>), [source, cam]);
  const evaluated = useMemo<RenderFrame | null>(() => {
    if (!compiled.scene) return null;
    try {
      return evaluateScene(compiled.scene, time);
    } catch {
      return null;
    }
  }, [compiled.scene, time]);
  const frame = useMemo(() => (evaluated && dragBase ? replaceInFrame(evaluated, dragBase.doc, doc, dragBase.refs, cam) : evaluated), [evaluated, dragBase, doc, cam]);

  // Geometry of every visible item.
  const geos = useMemo(() => {
    const out: Geo[] = [];
    for (const ref of drawOrder(doc)) {
      if (isHidden(doc, ref)) continue;
      const it = getItem(doc, ref)!;
      const p = placementOf(it);
      const view = viewFor(doc.width, doc.height, cam, it.parallax ?? 1);
      const local = localBounds(it.art);
      const quad = quadOf(itemMatrix(view, p), local);
      out.push({ ref, key: itemKey(ref), p, view, local, quad, box: boxOf(quad), locked: isLocked(doc, ref) });
    }
    return out;
  }, [doc, cam]);
  const geoByKey = useMemo(() => new Map(geos.map((g) => [g.key, g])), [geos]);
  const selected = ui.selection.map((k) => geoByKey.get(k)).filter((g): g is Geo => !!g);

  const [guides, setGuides] = useState<Guide[]>([]);
  const [boxRect, setBoxRect] = useState<Bounds | null>(null);
  const [readout, setReadout] = useState<{ at: [number, number]; text: string } | null>(null);
  const drag = useRef<Drag | null>(null);
  const space = useRef(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === " " && !isTyping(e.target)) space.current = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === " ") space.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const current = () => projectStore().getState().docs[file]?.doc as SetDoc | undefined;
  const commit = (next: SetDoc, gesture: string | null) => projectStore().getState().edit(file, next, gesture);
  const toScene = (e: { clientX: number; clientY: number }): [number, number] => stage.current?.toScene(e.clientX, e.clientY) ?? [0, 0];
  const zoom = () => stage.current?.view.zoom ?? 1;

  /** Snap lines for a move: the frame, the ground, marks, and the boxes of items not moving. */
  const snapLines = (moving: Set<string>): SnapLine[] => {
    const d = current() ?? doc;
    const lines = frameLines(d.width, d.height, d.world?.ground);
    for (const m of d.marks ?? []) lines.push({ axis: "x", at: m.x, label: m.id });
    for (const g of geos) {
      if (moving.has(g.key)) continue;
      const w = g.box[2] - g.box[0];
      const h = g.box[3] - g.box[1];
      if (w > d.width * 1.2 || h > d.height * 1.2) continue; // backdrops: their edges are off frame
      lines.push(...boxLines(g.box, g.ref.id));
    }
    return lines;
  };

  const startMove = (refs: ItemRef[], start: [number, number], base: SetDoc) => {
    const items = refs
      .map((ref) => {
        const it = getItem(base, ref);
        return it ? { ref, p0: placementOf(it), view: viewFor(base.width, base.height, cam, it.parallax ?? 1) } : null;
      })
      .filter((x): x is { ref: ItemRef; p0: Placement; view: Mat } => !!x);
    const boxes = items.map((i) => boxOf(quadOf(itemMatrix(i.view, i.p0), localBounds(getItem(base, i.ref)!.art))));
    const box0: Bounds = boxes.length ? [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))] : [0, 0, 0, 0];
    drag.current = { type: "move", start, base, items, box0, gesture: nextGesture("move") };
    setDragBase({ doc: base, refs });
  };

  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const at = toScene(e);
    if (d.type === "pending") {
      if (Math.hypot(e.clientX - d.client[0], e.clientY - d.client[1]) < 3) return;
      if (d.backdrop) {
        // A drag that starts on a backdrop not selected yet draws a selection box instead.
        drag.current = { type: "box", start: d.start, cur: d.start, additive: d.backdrop.additive, before: d.backdrop.before };
        if (!d.backdrop.additive) select([]);
        return onMove(e);
      }
      let base = current() ?? doc;
      let refs = d.refs;
      if (d.dup) {
        const dup = duplicateItems(base, refs);
        base = dup.doc;
        refs = dup.refs;
        commit(base, nextGesture("duplicate"));
        projectStore().getState().endGesture(file);
        select(refs.map(itemKey));
      }
      startMove(refs, d.start, base);
      return onMove(e);
    }
    if (d.type === "move") {
      let delta: [number, number] = [at[0] - d.start[0], at[1] - d.start[1]];
      if (e.shiftKey) delta = Math.abs(delta[0]) > Math.abs(delta[1]) ? [delta[0], 0] : [0, delta[1]];
      let g: Guide[] = [];
      if (useSetsUi.getState().snapping !== e.altKey && !(e.metaKey || e.ctrlKey)) {
        const r = snapMove(d.box0, delta, snapLines(new Set(d.items.map((i) => itemKey(i.ref)))), 6 / zoom());
        delta = r.delta;
        g = r.guides;
      }
      setGuides(g);
      const next = updateItems(
        d.base,
        d.items.map((i) => ({ ref: i.ref, patch: placementFields(moveBy(i.p0, i.view, delta)) })),
      );
      commit(next, d.gesture);
      setReadout({ at, text: `${Math.round(delta[0])}, ${Math.round(delta[1])}` });
    } else if (d.type === "scale") {
      const p = scaleBy(d.p0, d.view, d.local, d.handle, at, { free: e.shiftKey, fromCenter: e.altKey });
      commit(updateItems(d.base, [{ ref: d.ref, patch: placementFields(p) }]), d.gesture);
      const w = Math.abs((d.local[2] - d.local[0]) * p.sx);
      const h = Math.abs((d.local[3] - d.local[1]) * p.sy);
      setReadout({ at, text: `${Math.round(w)} × ${Math.round(h)}  (${+p.sx.toFixed(2)}${p.sx === p.sy ? "" : `, ${+p.sy.toFixed(2)}`})` });
    } else if (d.type === "rotate") {
      const delta = angleOf(d.center, at) - d.a0;
      const p = rotateTo(d.p0, d.pivot, delta, e.shiftKey ? 15 : undefined);
      commit(updateItems(d.base, [{ ref: d.ref, patch: placementFields(p) }]), d.gesture);
      setReadout({ at, text: `${Math.round(placementFields(p).rotation ?? 0)}°` });
    } else if (d.type === "box") {
      d.cur = at;
      const r: Bounds = [Math.min(d.start[0], at[0]), Math.min(d.start[1], at[1]), Math.max(d.start[0], at[0]), Math.max(d.start[1], at[1])];
      setBoxRect(r);
      const hit = geos.filter((g) => !g.locked && boxesIntersect(g.box, r)).map((g) => g.key);
      select(d.additive ? [...new Set([...d.before, ...hit])] : hit);
    } else if (d.type === "mark") {
      const base = current() ?? doc;
      let [x, y] = at;
      if (useSetsUi.getState().snapping !== e.altKey) {
        const t = 6 / zoom();
        if (base.world?.ground !== undefined) y = snapValue(y, [base.world.ground], t).value;
        x = snapValue(x, [0, base.width / 2, base.width], t).value;
      }
      commit({ ...base, marks: (base.marks ?? []).map((m) => (m.id === d.id ? { ...m, x: Math.round(x), y: Math.round(y) } : m)) }, d.gesture);
      setReadout({ at, text: `${d.id}  ${Math.round(x)}, ${Math.round(y)}` });
    } else if (d.type === "ground") {
      const base = current() ?? doc;
      let y = at[1];
      if (useSetsUi.getState().snapping !== e.altKey) y = snapValue(y, [base.height, base.height / 2, ...(base.marks ?? []).map((m) => m.y)], 6 / zoom()).value;
      commit({ ...base, world: { ...(base.world ?? {}), ground: Math.round(y) } }, d.gesture);
      setReadout({ at, text: `ground ${Math.round(y)}` });
    }
  };

  const stopListening = useRef<(() => void) | null>(null);
  const onUp = () => {
    stopListening.current?.();
    stopListening.current = null;
    const d = drag.current;
    drag.current = null;
    if (d && d.type === "pending" && d.toggle) {
      const sel = useSetsUi.getState().selection;
      select(sel.includes(d.toggle) ? sel.filter((k) => k !== d.toggle) : [...sel, d.toggle]);
    }
    if (d && "gesture" in d) projectStore().getState().endGesture(file);
    setDragBase(null);
    setGuides([]);
    setBoxRect(null);
    setReadout(null);
  };

  /** Follows the pointer until it is released (the handlers of the render the drag started in). */
  const listen = () => {
    stopListening.current?.();
    const move = (e: PointerEvent) => onMove(e);
    const up = () => onUp();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    stopListening.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  };
  useEffect(() => () => stopListening.current?.(), []);

  /** Pointer down on the stage's surface (anything not a handle). */
  const onSurfaceDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || space.current) return;
    e.stopPropagation();
    focusStage();
    const at = toScene(e);
    const sel = useSetsUi.getState().selection;
    // Inside the current selection's boxes: drag the selection (even through transparent parts).
    const inSelection = selected.some((g) => pointInQuad(g.quad, at[0], at[1]));
    let hit: ItemRef | null = null;
    if (!inSelection || e.shiftKey) {
      const under = frameBox.current && frame ? itemsAtPoint(frameBox.current, frame, e.clientX, e.clientY) : [];
      hit = under.find((r) => !isLocked(doc, r)) ?? null;
      if (!hit) {
        // Thin or transparent art: its box, topmost first.
        const g = [...geos].reverse().find((x) => !x.locked && pointInQuad(x.quad, at[0], at[1]) && x.box[2] - x.box[0] < doc.width * 1.2);
        hit = g?.ref ?? null;
      }
    }
    if (inSelection && !e.shiftKey) {
      drag.current = { type: "pending", start: at, client: [e.clientX, e.clientY], refs: sel.map(parseKey).filter((r): r is ItemRef => !!r), dup: e.altKey, toggle: null };
    } else if (hit) {
      const key = itemKey(hit);
      if (e.shiftKey) {
        drag.current = { type: "pending", start: at, client: [e.clientX, e.clientY], refs: sel.includes(key) ? sel.map(parseKey).filter((r): r is ItemRef => !!r) : [...sel.map(parseKey).filter((r): r is ItemRef => !!r), hit], dup: e.altKey, toggle: key };
        if (!sel.includes(key)) {
          select([...sel, key]);
          drag.current.toggle = null;
        }
      } else {
        // Backdrops (as big as the frame) are selected by a click; a drag from them draws a box.
        const g = geoByKey.get(key);
        const backdrop = !!g && g.box[0] <= 0 && g.box[1] <= 0 && g.box[2] >= doc.width && g.box[3] >= doc.height;
        select([key]);
        drag.current = { type: "pending", start: at, client: [e.clientX, e.clientY], refs: [hit], dup: e.altKey, toggle: null, ...(backdrop ? { backdrop: { before: [], additive: false } } : {}) };
      }
    } else {
      drag.current = { type: "box", start: at, cur: at, additive: e.shiftKey, before: sel };
      if (!e.shiftKey) select([]);
    }
    listen();
  };

  const onHandleDown = (e: React.PointerEvent, g: Geo, handle: Handle | "rotate") => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const base = current() ?? doc;
    const at = toScene(e);
    if (handle === "rotate") {
      const pivot: [number, number] = [(g.local[0] + g.local[2]) / 2, (g.local[1] + g.local[3]) / 2];
      const center = apply(itemMatrix(g.view, g.p), pivot);
      drag.current = { type: "rotate", ref: g.ref, p0: g.p, pivot, center, a0: angleOf(center, at), base, gesture: nextGesture("rotate") };
    } else {
      drag.current = { type: "scale", ref: g.ref, handle, p0: g.p, view: g.view, local: g.local, base, gesture: nextGesture("scale") };
    }
    setDragBase({ doc: base, refs: [g.ref] });
    listen();
  };

  const onMarkDown = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    useSetsUi.setState({ mark: id, selection: [], tab: "set" });
    drag.current = { type: "mark", id, gesture: nextGesture("mark") };
    listen();
  };

  const onGroundDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    drag.current = { type: "ground", gesture: nextGesture("ground") };
    listen();
  };

  // Context menu on an item.
  const [menuFor, setMenuFor] = useState<ItemRef[]>([]);
  const ctx = useContextMenu(() => itemMenu(file, menuFor));
  const onContextMenu = (e: React.MouseEvent) => {
    const under = frameBox.current && frame ? itemsAtPoint(frameBox.current, frame, e.clientX, e.clientY) : [];
    const at = toScene(e);
    const sel = useSetsUi.getState().selection;
    const inSel = selected.some((g) => pointInQuad(g.quad, at[0], at[1]));
    const hit = under.find((r) => !isLocked(doc, r));
    if (!inSel && hit) select([itemKey(hit)]);
    const refs = (inSel ? sel : hit ? [itemKey(hit)] : []).map(parseKey).filter((r): r is ItemRef => !!r);
    if (!refs.length) return e.preventDefault();
    setMenuFor(refs);
    ctx.onContextMenu(e);
  };

  const stageEl = useRef<HTMLDivElement>(null);
  const focusStage = useCallback(() => stageEl.current?.querySelector<HTMLElement>(".ui-stage")?.focus({ preventScroll: true }), []);
  useEffect(() => {
    focusStage();
  }, [file, focusStage]);

  const W = doc.width;
  const H = doc.height;
  const ground = doc.world?.ground;

  const overlay = (api: StageApi): ReactNode => {
    const z = api.view.zoom;
    const px = (n: number) => n / z;
    const big = 1e5;
    const single = selected.length === 1 ? selected[0] : null;
    const groundView = ground !== undefined ? apply(viewFor(W, H, cam, 1), [0, ground])[1] : undefined;
    const markView = (m: { x: number; y: number }) => apply(viewFor(W, H, cam, 1), [m.x, m.y]);
    return (
      <g className="sets-overlay" onContextMenu={onContextMenu}>
        {/* The surface: every pointer down that is not on a handle (select, box select, drag). */}
        <rect data-stage-handle className="sets-surface" x={-big} y={-big} width={2 * big} height={2 * big} onPointerDown={onSurfaceDown} />
        {/* Outside the frame, dimmed. */}
        <path className="sets-dim" d={`M${-big} ${-big} H${big} V${big} H${-big} Z M0 0 V${H} H${W} V0 Z`} fillRule="evenodd" />
        <rect className="sets-frame-line" x={0} y={0} width={W} height={H} vectorEffect="non-scaling-stroke" />
        {ui.safeAreas ? <SafeAreas w={W} h={H} px={px} /> : null}
        {doc.camera && (doc.camera.x !== undefined || doc.camera.y !== undefined || doc.camera.zoom !== undefined) && !ui.preview ? <DefaultCamera doc={doc} px={px} /> : null}
        {groundView !== undefined ? (
          <g className="sets-ground">
            <line x1={-big} x2={big} y1={groundView} y2={groundView} vectorEffect="non-scaling-stroke" />
            <line data-stage-handle className="sets-ground-hit" x1={-big} x2={big} y1={groundView} y2={groundView} strokeWidth={px(9)} onPointerDown={onGroundDown}>
              <title>Ground line (world.ground): drag to move</title>
            </line>
            <text x={px(6)} y={groundView - px(5)} fontSize={px(11)}>
              ground {ground}
            </text>
          </g>
        ) : null}
        {/* Hover-free outlines of every selected item; handles on a single one. */}
        {selected.map((g) => (
          <polygon key={g.key} className="sets-sel" points={g.quad.map((q) => q.join(",")).join(" ")} vectorEffect="non-scaling-stroke" />
        ))}
        {selected.length > 1 ? <SelectionBox boxes={selected.map((g) => g.box)} /> : null}
        {single ? <Handles g={single} px={px} onDown={onHandleDown} /> : null}
        {single ? (
          <text className="sets-tag" x={single.box[0]} y={single.box[1] - px(6)} fontSize={px(11)}>
            {single.ref.id}
          </text>
        ) : null}
        {guides.map((g, i) =>
          g.axis === "x" ? (
            <line key={i} className="sets-guide" x1={g.at} x2={g.at} y1={Math.min(g.from, 0) - px(20)} y2={Math.max(g.to, H) + px(20)} vectorEffect="non-scaling-stroke" />
          ) : (
            <line key={i} className="sets-guide" y1={g.at} y2={g.at} x1={Math.min(g.from, 0) - px(20)} x2={Math.max(g.to, W) + px(20)} vectorEffect="non-scaling-stroke" />
          ),
        )}
        {ui.showMarks
          ? (doc.marks ?? []).map((m) => {
              const [mx, my] = markView(m);
              const on = ui.mark === m.id;
              return (
                <g key={m.id} data-stage-handle className={`sets-mark ${on ? "is-selected" : ""}`} transform={`translate(${mx} ${my})`} onPointerDown={(e) => onMarkDown(e, m.id)}>
                  <title>{`Mark "${m.id}" (${m.x}, ${m.y}): drag to move`}</title>
                  <path d={`M0 0 L${px(-7)} ${px(-12)} A${px(8)} ${px(8)} 0 1 1 ${px(7)} ${px(-12)} Z`} vectorEffect="non-scaling-stroke" />
                  <circle cy={px(-17)} r={px(3)} />
                  <text y={px(-30)} fontSize={px(11)} textAnchor="middle">
                    {m.id}
                  </text>
                </g>
              );
            })
          : null}
        {boxRect ? <rect className="sets-box" x={boxRect[0]} y={boxRect[1]} width={boxRect[2] - boxRect[0]} height={boxRect[3] - boxRect[1]} vectorEffect="non-scaling-stroke" /> : null}
        {readout ? (
          <g className="sets-readout" transform={`translate(${readout.at[0] + px(14)} ${readout.at[1] + px(22)})`}>
            <rect x={0} y={px(-13)} width={px(readout.text.length * 6.6 + 12)} height={px(19)} rx={px(4)} />
            <text x={px(6)} y={0} fontSize={px(11)}>
              {readout.text}
            </text>
          </g>
        ) : null}
      </g>
    );
  };

  return (
    <div className={`sets-stage ${ui.preview ? "is-preview" : ""}`} ref={stageEl}>
      <Stage ref={stage} width={W} height={H} overlay={overlay} rulers fitKey={file} panOnBackground={false} label="Set stage">
        <div ref={frameBox} className="sets-frame" style={{ position: "absolute", inset: 0 }}>
          {frame ? <ToonFrame frame={frame} width={W} height={H} style={{ position: "absolute", inset: 0, overflow: "visible" }} /> : null}
        </div>
      </Stage>
      {compiled.error ? (
        <div className="sets-stage-error" role="alert">
          The engine cannot draw this set: {compiled.error}
        </div>
      ) : null}
      {ctx.menu}
    </div>
  );
}

function Handles({ g, px, onDown }: { g: Geo; px: (n: number) => number; onDown(e: React.PointerEvent, g: Geo, h: Handle | "rotate"): void }) {
  const m = itemMatrix(g.view, g.p);
  const s = px(8);
  const top = apply(m, handlePoint(g.local, "n").at);
  const mid = apply(m, [(g.local[0] + g.local[2]) / 2, (g.local[1] + g.local[3]) / 2]);
  const len = Math.hypot(top[0] - mid[0], top[1] - mid[1]) || 1;
  const dir = [(top[0] - mid[0]) / len, (top[1] - mid[1]) / len];
  const rot: [number, number] = [top[0] + dir[0] * px(26), top[1] + dir[1] * px(26)];
  return (
    <g className="sets-handles">
      <line x1={top[0]} y1={top[1]} x2={rot[0]} y2={rot[1]} className="sets-rot-stem" vectorEffect="non-scaling-stroke" />
      <circle data-stage-handle className="sets-rot" cx={rot[0]} cy={rot[1]} r={px(5)} onPointerDown={(e) => onDown(e, g, "rotate")} vectorEffect="non-scaling-stroke">
        <title>Rotate (Shift: 15° steps)</title>
      </circle>
      {HANDLES.map((h) => {
        const [x, y] = apply(m, handlePoint(g.local, h).at);
        return (
          <rect key={h} data-stage-handle className="sets-handle" style={{ cursor: HANDLE_CURSOR[h] }} x={x - s / 2} y={y - s / 2} width={s} height={s} onPointerDown={(e) => onDown(e, g, h)} vectorEffect="non-scaling-stroke">
            <title>{h.length === 2 ? "Scale (Shift: free, Alt: from the centre)" : "Stretch (Alt: from the centre)"}</title>
          </rect>
        );
      })}
    </g>
  );
}

function SelectionBox({ boxes }: { boxes: Bounds[] }) {
  const b: Bounds = [Math.min(...boxes.map((x) => x[0])), Math.min(...boxes.map((x) => x[1])), Math.max(...boxes.map((x) => x[2])), Math.max(...boxes.map((x) => x[3]))];
  return <rect className="sets-sel-group" x={b[0]} y={b[1]} width={b[2] - b[0]} height={b[3] - b[1]} vectorEffect="non-scaling-stroke" />;
}

/** Action and title safe areas, and the other orientation's centre crop (9:16 in a 16:9 frame, and the reverse). */
function SafeAreas({ w, h, px }: { w: number; h: number; px: (n: number) => number }) {
  const inset = (f: number) => ({ x: (w * (1 - f)) / 2, y: (h * (1 - f)) / 2, width: w * f, height: h * f });
  const wide = w >= h;
  const crop = wide ? { width: (h * 9) / 16, height: h } : { width: w, height: (w * 9) / 16 };
  const cx = (w - crop.width) / 2;
  const cy = (h - crop.height) / 2;
  return (
    <g className="sets-safe">
      <rect {...inset(0.93)} vectorEffect="non-scaling-stroke" />
      <rect {...inset(0.8)} vectorEffect="non-scaling-stroke" />
      <rect className="sets-crop" x={cx} y={cy} width={crop.width} height={crop.height} vectorEffect="non-scaling-stroke" />
      <text x={inset(0.93).x + px(4)} y={inset(0.93).y + px(12)} fontSize={px(10)}>
        action safe
      </text>
      <text x={inset(0.8).x + px(4)} y={inset(0.8).y + px(12)} fontSize={px(10)}>
        title safe
      </text>
      <text x={cx + px(4)} y={cy + crop.height - px(6)} fontSize={px(10)}>
        {wide ? "9:16" : "16:9"}
      </text>
    </g>
  );
}

/** The set's default camera's frame (what a scene sees when it applies the set and does not move the camera). */
function DefaultCamera({ doc, px }: { doc: SetDoc; px: (n: number) => number }) {
  const c = doc.camera!;
  const zoom = c.zoom ?? 1;
  const w = doc.width / zoom;
  const h = doc.height / zoom;
  const x = (c.x ?? doc.width / 2) - w / 2;
  const y = (c.y ?? doc.height / 2) - h / 2;
  return (
    <g className="sets-camera">
      <rect x={x} y={y} width={w} height={h} vectorEffect="non-scaling-stroke" />
      <text x={x + px(4)} y={y - px(5)} fontSize={px(10)}>
        default camera
      </text>
    </g>
  );
}
