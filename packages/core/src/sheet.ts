/**
 * A contact sheet of a scene and a review rubric for a vision model (`contactSheet`, `toon sheet`).
 *
 * `checkScene` measures what geometry can tell: contact, facing, feet, framing. What it cannot tell
 * — whether the acting reads, whether an expression fits the line, whether the staging is clear —
 * needs eyes. The sheet lays out labelled frames (time, frame, the line being spoken, what each
 * actor is doing), optionally with close-ups of the faces, and the rubric asks fixed yes/no
 * questions about meaning and appeal only, each tied to a tile. Yes/no questions generated from
 * the specification and answered on renders follow CADCodeVerify (Alrashedy et al., ICLR 2025);
 * keeping the vision model off contact and facing follows the measured blind spots of
 * vision-language models on simple geometry ("Vision language models are blind", Rahmanzadehgervi
 * et al., 2024).
 */
import { type ActionSpan, actionSpans } from "./check";
import { apply } from "./math";
import { frameToSVG, prefixFrame } from "./render";
import { actorPose, anchorPosition } from "./scene/actorPose";
import { cameraAt, viewMatrix } from "./scene/camera";
import { evaluateScene } from "./scene/evaluate";
import { actorPlacement, actorPlacementState } from "./scene/placement";
import type { CompiledScene } from "./scene/types";

export interface ContactSheetOptions {
  /** Moments to show (s). Default: key moments (each line, each gesture) filled up to `count`. */
  times?: number[];
  /** Tiles when `times` is not given (default 12). */
  count?: number;
  /** Span to pick moments from (s; default the whole scene). */
  from?: number;
  to?: number;
  /** Tiles per row (default 4). */
  cols?: number;
  /** Tile width in px (default 480; the height keeps the scene's aspect). */
  tileWidth?: number;
  /** A row of face close-ups under each tile (up to 3 actors in shot; default true). */
  crops?: boolean;
}

export interface SheetTile {
  index: number;
  time: number;
  frame: number;
  /** The line being spoken, if any. */
  line?: { actor: string; text?: string };
  /** What each actor is doing (clips, poses) at that moment. */
  doing: string[];
  /** Actors whose faces are cropped under the tile. */
  faces: string[];
}

export interface RubricQuestion {
  id: string;
  /** The tile to look at (its index on the sheet). */
  tile: number;
  /** What the question is about: acting, expression, staging, appeal. */
  aspect: "acting" | "expression" | "staging" | "appeal";
  question: string;
  /** The action it comes from (`script[12]`), when it comes from one. */
  path?: string;
}

export interface ContactSheet {
  svg: string;
  width: number;
  height: number;
  tiles: SheetTile[];
  rubric: RubricQuestion[];
  /** Instructions for the reviewer (a vision model), to send with the image and the rubric. */
  instructions: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** Actions under way at t (an instant one counts for 0.4 s after it). */
const near = (spans: ActionSpan[], t: number) => spans.filter((s) => s.start <= t + 1e-6 && (s.start === s.end ? s.end >= t - 0.4 : s.end >= t));

/** Builds a contact sheet (SVG) of a compiled scene and its review rubric. Deterministic. */
export function contactSheet(scene: CompiledScene, opts: ContactSheetOptions = {}): ContactSheet {
  const W = scene.width, H = scene.height;
  const cols = Math.max(1, Math.round(opts.cols ?? 4));
  const tw = Math.max(120, Math.round(opts.tileWidth ?? 480));
  const th = Math.round((tw * H) / W);
  const crops = opts.crops !== false;
  const t0 = Math.max(0, opts.from ?? 0), t1 = Math.min(scene.duration - 1 / scene.fps, opts.to ?? scene.duration);
  const spans = actionSpans(scene);
  const script = (scene.doc.script ?? []) as { action: string; actor?: string; text?: string; clip?: string; control?: string; value?: unknown; loop?: boolean; layer?: number }[];

  // The moments: given, or each line's middle and each one-shot gesture's peak, filled evenly.
  let times: number[];
  if (opts.times?.length) times = opts.times.map((t) => Math.min(t1, Math.max(t0, t)));
  else {
    const count = Math.max(1, Math.round(opts.count ?? 12));
    const key: number[] = [];
    for (const s of spans) {
      const a = script[s.index];
      if (a.action === "say") key.push((s.start + s.end) / 2);
      else if (a.action === "play" && !a.loop && (a.layer ?? 0) >= 0 && a.clip !== "idle") key.push(s.start + Math.min(0.6, (s.end - s.start) / 2));
      else if (a.action === "pose" && a.control === "emotion") key.push(s.end + 0.2);
    }
    const inSpan = key.filter((t) => t >= t0 && t <= t1).sort((a, b) => a - b);
    const picked: number[] = [];
    const gap = (t1 - t0) / (count * 2);
    for (const t of inSpan) if (!picked.some((p) => Math.abs(p - t) < gap)) picked.push(t);
    const even = Array.from({ length: count }, (_, i) => t0 + ((i + 0.5) * (t1 - t0)) / count);
    for (const t of even) {
      if (picked.length >= count) break;
      if (!picked.some((p) => Math.abs(p - t) < gap)) picked.push(t);
    }
    times = picked.slice(0, count);
  }
  times = [...new Set(times.map((t) => Math.round(t * scene.fps)))].sort((a, b) => a - b).map((f) => f / scene.fps);

  const labelH = 58;
  const cropS = crops ? Math.round(tw / 4) : 0;
  const cellH = th + labelH + (crops ? cropS + 6 : 0);
  const gap = 12;
  const rows = Math.ceil(times.length / cols);
  const width = cols * tw + (cols + 1) * gap;
  const height = rows * cellH + (rows + 1) * gap;
  const defs: string[] = [];
  const body: string[] = [];
  const tiles: SheetTile[] = [];

  times.forEach((t, i) => {
    const x = gap + (i % cols) * (tw + gap), y = gap + Math.floor(i / cols) * (cellH + gap);
    const frame = prefixFrame(evaluateScene(scene, t), `s${i}`);
    const inner = frameToSVG({ ...frame, background: undefined });
    const content = inner.slice(inner.indexOf(">") + 1, inner.lastIndexOf("</svg>"));
    defs.push(`<g id="sheet-f${i}">${content}</g>`);
    const bg = scene.background ?? "#ffffff";
    body.push(`<svg x="${x}" y="${y}" width="${tw}" height="${th}" viewBox="0 0 ${W} ${H}" overflow="hidden"><rect width="${W}" height="${H}" fill="${esc(bg)}"/><use href="#sheet-f${i}"/></svg>`);
    body.push(`<rect x="${x - 0.5}" y="${y - 0.5}" width="${tw + 1}" height="${th + 1}" fill="none" stroke="#222" stroke-width="1"/>`);

    // What is happening.
    const active = near(spans, t);
    const say = active.find((s) => script[s.index].action === "say" && s.start <= t && s.end >= t);
    const line = say ? { actor: say.actor!, ...(script[say.index].text ? { text: script[say.index].text } : {}) } : undefined;
    const doing: string[] = [];
    for (const a of scene.actors) {
      if (actorPlacementState(a, t).opacity < 0.05) continue;
      const clips = a.clips.filter((c) => c.start <= t && c.end > t && c.weight > 0 && c.clip !== "idle" && c.layer >= 0).map((c) => c.clip);
      const poses = active.filter((s) => s.actor === a.id && script[s.index].action === "pose" && script[s.index].control !== "view").map((s) => `${script[s.index].control}=${String(script[s.index].value)}`);
      if (clips.length || poses.length) doing.push(`${a.id}: ${[...new Set(clips), ...poses].join(", ")}`);
    }
    // Faces in shot (speaker first).
    const faces: { id: string; box: [number, number, number] }[] = [];
    if (crops) {
      const order = [...scene.actors].sort((a, b) => Number(b.id === line?.actor) - Number(a.id === line?.actor));
      for (const a of order) {
        if (faces.length >= 3 || !a.rig.anchors.head || actorPlacementState(a, t).opacity < 0.05) continue;
        const pose = actorPose(scene, a, t);
        const m = viewMatrix(scene, cameraAt(scene, t), a.def.parallax ?? 1);
        const head = apply(m, anchorPosition(scene, a.id, a.rig.anchors.face ? "face" : "head", t, pose));
        const pl = actorPlacement(a, t);
        const size = Math.abs(a.rig.anchors.head.at[1]) * Math.hypot(pl[0], pl[1]) * Math.hypot(m[0], m[1]) * 0.42;
        if (head[0] < -size || head[0] > W + size || head[1] < -size || head[1] > H + size || size < 8) continue;
        faces.push({ id: a.id, box: [head[0], head[1], size] });
      }
      faces.forEach((fc, k) => {
        const cx = x + k * (cropS + 6), cy = y + th + labelH;
        const [hx, hy, s] = fc.box;
        body.push(`<svg x="${cx}" y="${cy}" width="${cropS}" height="${cropS}" viewBox="${hx - s} ${hy - s} ${2 * s} ${2 * s}" overflow="hidden"><rect x="${hx - s}" y="${hy - s}" width="${2 * s}" height="${2 * s}" fill="${esc(bg)}"/><use href="#sheet-f${i}"/></svg>`);
        body.push(`<rect x="${cx}" y="${cy}" width="${cropS}" height="${cropS}" fill="none" stroke="#888" stroke-width="1"/><text x="${cx + 4}" y="${cy + cropS - 5}" font-size="11" fill="#111" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(fc.id)}</text>`);
      });
    }
    const f = Math.round(t * scene.fps);
    const l1 = `#${i}  ${t.toFixed(2)} s  f${f}`;
    const l2 = line ? `${line.actor}: ${line.text ? `“${clip(line.text, 52)}”` : "(speaking)"}` : "";
    const l3 = clip(doing.join(" · "), 70);
    body.push(
      `<text x="${x}" y="${y + th + 16}" font-family="sans-serif" font-size="13" font-weight="bold" fill="#111">${esc(l1)}</text>` +
        (l2 ? `<text x="${x}" y="${y + th + 33}" font-family="sans-serif" font-size="12" fill="#1a4e8a">${esc(l2)}</text>` : "") +
        (l3 ? `<text x="${x}" y="${y + th + 50}" font-family="sans-serif" font-size="11" fill="#555">${esc(l3)}</text>` : ""),
    );
    tiles.push({ index: i, time: Math.round(t * 1000) / 1000, frame: f, ...(line ? { line } : {}), doing, faces: faces.map((x) => x.id) });
  });

  // The rubric: meaning and appeal only, each question on the tile that shows it.
  const tileAt = (t: number) => tiles.reduce((best, x) => (Math.abs(x.time - t) < Math.abs(best.time - t) ? x : best), tiles[0]);
  const rubric: RubricQuestion[] = [];
  const seen = new Set<string>();
  const add = (q: RubricQuestion) => {
    if (seen.has(q.question)) return;
    seen.add(q.question);
    rubric.push(q);
  };
  for (const s of spans) {
    const a = script[s.index];
    if (!tiles.length || s.start > t1 || s.end < t0) continue;
    if (a.action === "say" && s.actor) {
      const tile = tileAt((s.start + s.end) / 2);
      const text = a.text ? `“${clip(a.text, 80)}”` : "its line";
      add({ id: `q${rubric.length + 1}`, tile: tile.index, aspect: "acting", path: `script[${s.index}]`, question: `Tile #${tile.index}: is it clear that ${s.actor} is the one speaking, and do its face and body suit saying ${text}?` });
    } else if (a.action === "pose" && a.control === "emotion" && s.actor && a.value) {
      const tile = tileAt(s.end + 0.2);
      add({ id: `q${rubric.length + 1}`, tile: tile.index, aspect: "expression", path: `script[${s.index}]`, question: `Tile #${tile.index}: does ${s.actor} read as ${String(a.value)}?` });
    } else if (a.action === "play" && s.actor && !a.loop && a.clip && a.clip !== "idle" && (a.layer ?? 0) >= 0) {
      const tile = tileAt(s.start + Math.min(0.6, (s.end - s.start) / 2));
      add({ id: `q${rubric.length + 1}`, tile: tile.index, aspect: "staging", path: `script[${s.index}]`, question: `Tile #${tile.index}: is ${s.actor}'s ${a.clip} readable at a glance (a clear silhouette, not hidden behind anyone or anything)?` });
    }
  }
  for (const tile of tiles) {
    if (tile.doing.length >= 2) add({ id: `q${rubric.length + 1}`, tile: tile.index, aspect: "staging", question: `Tile #${tile.index}: is it clear where to look — one main action, the others supporting it?` });
  }
  add({ id: `q${rubric.length + 1}`, tile: 0, aspect: "appeal", question: "Across the sheet: do the poses have clear lines of action (not stiff, not mirror-symmetrical), and do the characters look alive?" });
  add({ id: `q${rubric.length + 1}`, tile: 0, aspect: "staging", question: "Across the sheet: can you tell who is where and who matters in every tile, without reading the labels?" });

  const instructions =
    "You are reviewing a cartoon scene from a contact sheet: each tile is a frame, labelled with its index, time, frame number, the line being spoken and what each actor is doing; the small squares under a tile are close-ups of the faces in it. " +
    "Answer every rubric question with yes or no and one short reason naming what you see. Judge only meaning and appeal — acting, expressions, staging, clarity. " +
    "Do not judge contact (hands touching things), facing directions, feet on the floor, limbs crossing the face or framing: those are measured exactly by `toon check`. " +
    'Reply as JSON: [{ "id": "q1", "answer": "yes" | "no", "reason": "…" }].';

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<defs>${defs.join("")}</defs><rect width="${width}" height="${height}" fill="#f4f1ea"/>${body.join("")}</svg>`;
  return { svg, width, height, tiles, rubric, instructions };
}
