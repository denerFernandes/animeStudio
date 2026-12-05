import type { Rgba } from "./png";

/**
 * A layered drawing as the importers read it, independent of the file format.
 * Layers are listed **top first** (the order a layers panel shows them).
 */
export interface LayeredImage {
  width: number;
  height: number;
  layers: Layer[];
}

export interface Layer {
  name: string;
  /** Hidden in the file (the eye switched off). */
  hidden: boolean;
  /** 0–1. */
  opacity: number;
  /** Blend mode as the file names it (`norm`, `svg:src-over`, `pass`, …). */
  blend: string;
  /** A group's children, top first; undefined for a pixel layer. */
  children?: Layer[];
  /** A pixel layer's pixels, placed at `left`, `top` in the canvas. Undefined for groups and empty layers. */
  image?: { left: number; top: number } & Rgba;
}

/** Normal blending, as each format names it (anything else is warned about and drawn as normal). */
export const NORMAL_BLENDS = new Set(["norm", "pass", "svg:src-over", ""]);
