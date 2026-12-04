import { type Bounds, nodeBounds, unionBounds } from "./bounds";
import type { ActionDef, SceneDoc, ToonDoc } from "./format/schema";
import { type CompiledScene, compileScene, evaluateScene } from "./scene";

export interface PreviewOptions {
  /** Clip to loop (default: first clip, if any). Use null for the rest pose. */
  clip?: string | null;
  width?: number;
  height?: number;
  fps?: number;
  duration?: number;
  /** The actor's scale. Default: 1, or smaller when that is what it takes to fit the frame. */
  scale?: number;
  background?: string;
  /** Extra script actions for the single actor (id "actor"). */
  script?: ActionDef[];
  /**
   * Frame the character by its real bounds (default true): the drawing is measured over the
   * preview (the clip's frames included) and, when it would not fit with `margin` to spare at the
   * usual place (centred, feet at 85% of the height), it is scaled down (unless `scale` is given)
   * and centred. `false` keeps the usual place and scale 1 whatever the size.
   */
  fit?: boolean;
  /** Room kept round the character when fitting, as a fraction of the frame's smaller side (default 0.06). */
  margin?: number;
}

/** How many frames of the preview are measured to frame it (the first one and evenly spread). */
const FIT_SAMPLES = 8;

/** The one-character scene with the actor at a given place and scale. */
function sceneDoc(toon: ToonDoc, opts: PreviewOptions, x: number, y: number, scale: number): SceneDoc {
  const width = opts.width ?? 800;
  const height = opts.height ?? 600;
  const clip = opts.clip === undefined ? Object.keys(toon.clips ?? {})[0] : opts.clip;
  const duration = opts.duration ?? (clip && toon.clips?.[clip] ? Math.max(toon.clips[clip].duration * 2, 2) : 2);
  const script: ActionDef[] = [];
  if (clip) script.push({ at: 0, actor: "actor", action: "play", clip, loop: true, fadeIn: 0 });
  script.push(...(opts.script ?? []));
  return {
    format: "toon-scene",
    version: 1,
    width,
    height,
    fps: opts.fps ?? 60,
    duration,
    background: opts.background ?? "#F3F6FA",
    characters: { [toon.name]: `${toon.name}.toon.json` },
    actors: [{ id: "actor", character: toon.name, x, y, scale }],
    script,
  };
}

/** The box the actor's drawing covers over the preview (scene space). */
function drawnBox(scene: CompiledScene): Bounds | undefined {
  let box: Bounds | undefined;
  for (let k = 0; k < FIT_SAMPLES; k++) {
    const frame = evaluateScene(scene, (scene.duration * k) / FIT_SAMPLES);
    box = unionBounds(box, nodeBounds(frame.nodes));
  }
  return box;
}

/**
 * Builds a one-character scene, handy for previews, tests and thumbnails: the character centred,
 * its feet at 85% of the height, looping its first clip (or `clip`). A character that would not fit
 * there (a tall one cut off at the top, a wide one at the sides) is framed by its real bounds —
 * scaled down and centred with a margin (see `PreviewOptions.fit`).
 */
export function previewSceneDoc(toon: ToonDoc, opts: PreviewOptions = {}): SceneDoc {
  const width = opts.width ?? 800;
  const height = opts.height ?? 600;
  const x0 = width / 2, y0 = height * 0.85, s0 = opts.scale ?? 1;
  const plain = sceneDoc(toon, opts, x0, y0, s0);
  if (opts.fit === false) return plain;
  // Measured where the usual framing puts it, relative to its feet.
  const box = drawnBox(compileScene(plain, { characters: { [toon.name]: toon } }));
  if (!box || s0 === 0) return plain;
  const rel: Bounds = [(box[0] - x0) / s0, (box[1] - y0) / s0, (box[2] - x0) / s0, (box[3] - y0) / s0];
  const m = (opts.margin ?? 0.06) * Math.min(width, height);
  const fits = (x: number, y: number, s: number) => x + rel[0] * s >= m && y + rel[1] * s >= m && x + rel[2] * s <= width - m && y + rel[3] * s <= height - m;
  if (fits(x0, y0, s0)) return plain;
  const w = rel[2] - rel[0], h = rel[3] - rel[1];
  const s = opts.scale ?? Math.min(1, (width - 2 * m) / Math.max(w, 1e-6), (height - 2 * m) / Math.max(h, 1e-6));
  // Centred on its drawing (not on its feet: a big head, a tail or a snout weigh one side).
  return sceneDoc(toon, opts, width / 2 - ((rel[0] + rel[2]) / 2) * s, height / 2 - ((rel[1] + rel[3]) / 2) * s, s);
}

export function previewScene(toon: ToonDoc, opts: PreviewOptions = {}): CompiledScene {
  return compileScene(previewSceneDoc(toon, opts), { characters: { [toon.name]: toon } });
}
