import { type ActionDef, type ToonDoc, compileScene, evaluateScene, frameToSVG, previewSceneDoc } from "@anime-studio/core";

/**
 * Pure engine rendering of a cast member (no DOM, no React): the card thumbnail and the
 * turnaround cells as SVG strings, and what a rig offers (views, emotions, clips, palette). Run in
 * the render worker (`worker.ts`), or in the calling thread where there is no `Worker` (tests).
 */

/** What a rig offers to the detail view, read from its controls. */
export interface RigSummary {
  /** The `view` pose control's poses, in the rig's order (empty: the rig has one drawing). */
  views: string[];
  /** The `emotion` pose control's poses. */
  emotions: string[];
  clips: { name: string; duration: number; loop: boolean }[];
  /** The palette's keys and colours (empty when the rig has none). */
  palette: [string, string][];
  bones: number;
  parts: number;
}

type PoseControl = { type: string; poses?: Record<string, unknown> };

const poseNames = (doc: ToonDoc, control: string): string[] => {
  const c = (doc.controls as Record<string, PoseControl> | undefined)?.[control];
  return c?.type === "pose" && c.poses ? Object.keys(c.poses) : [];
};

export function summarizeRig(doc: ToonDoc): RigSummary {
  return {
    views: poseNames(doc, "view"),
    emotions: poseNames(doc, "emotion"),
    clips: Object.entries(doc.clips ?? {}).map(([name, c]) => ({ name, duration: c.duration, loop: !!c.loop })),
    palette: Object.entries(doc.palette ?? {}),
    bones: Object.keys(doc.skeleton ?? {}).length,
    parts: Object.keys(doc.parts ?? {}).length,
  };
}

/** The doc without its behaviours (blinks would catch an eye shut in a still). */
function still(doc: ToonDoc): ToonDoc {
  const { behaviors: _b, ...rest } = doc as ToonDoc & { behaviors?: unknown };
  return rest as ToonDoc;
}

/** A transparent-background still (the preview scene's background is left out of the SVG). */
const BG = "#00000000";

/** The rest pose (or `pose` values) as an SVG, framed by the engine's preview fitting. */
export function thumbnailSvg(doc: ToonDoc, o: { width?: number; height?: number; pose?: Record<string, string> } = {}): string {
  const width = o.width ?? 240;
  const height = o.height ?? 300;
  const d = still(doc);
  const script: ActionDef[] = Object.entries(o.pose ?? {}).map(([control, value]) => ({ at: 0, actor: "actor", action: "pose", control, value, duration: 0 }) as ActionDef);
  const scene = previewSceneDoc(d, { clip: null, width, height, background: BG, script, duration: 1, margin: 0.08 });
  return frameToSVG(evaluateScene(compileScene(scene, { characters: { [d.name]: d } }), 0.5));
}

/**
 * One row of the turnaround: the rig in each of `views` with `emotion` set (an empty view list:
 * the rig's one drawing). All cells share one framing (measured on the first view, with room for
 * the wider ones), so the row lines up like a model sheet. Each pose is held a moment before the
 * still is taken, so springs (hair, tails) settle.
 */
export function turnaroundRow(doc: ToonDoc, o: { views: string[]; emotion: string | null; width?: number; height?: number }): string[] {
  const width = o.width ?? 200;
  const height = o.height ?? 260;
  const d = still(doc);
  const views = o.views.length ? o.views : [null];
  const step = 1.2;
  const script: ActionDef[] = [];
  views.forEach((v, i) => {
    if (v) script.push({ at: i * step, actor: "actor", action: "pose", control: "view", value: v, duration: 0 } as ActionDef);
    if (o.emotion) script.push({ at: i * step, actor: "actor", action: "pose", control: "emotion", value: o.emotion, duration: 0 } as ActionDef);
  });
  // The framing: fitted on the first pose, a little smaller for the other angles.
  const fit = previewSceneDoc(d, { clip: null, width, height, margin: 0.12, script: script.filter((a) => a.at === 0), duration: 1 });
  const actor = fit.actors![0];
  const scene = { ...fit, background: BG, duration: views.length * step + 0.5, script };
  const compiled = compileScene({ ...scene, actors: [{ ...actor }] }, { characters: { [d.name]: d } });
  return views.map((_, i) => frameToSVG(evaluateScene(compiled, i * step + step * 0.8)));
}

/** A small, fast string hash (FNV-1a, 32 bit) as hex: thumbnail cache keys. */
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
