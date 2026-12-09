import { create } from "zustand";

/**
 * The sets workspace's UI state (not in documents, not undone): what the workspace shows, the
 * selection, the view toggles and the parallax preview's test camera.
 */

export interface PreviewCamera {
  /** Offset of the test camera from the frame's centre (scene px). */
  dx: number;
  dy: number;
  zoom: number;
}

export interface SetsUi {
  /** The set file whose editor was left for the grid ("All Sets"): the grid shows until another set opens. */
  gridFor: string | null;
  /** Selected items (`layer:id`, `prop:id`) of the open set. */
  selection: string[];
  /** A selected mark (marks are selected apart from items). */
  mark: string | null;
  safeAreas: boolean;
  snapping: boolean;
  showMarks: boolean;
  /** The parallax preview: a test camera, or null while editing at rest. */
  preview: PreviewCamera | null;
  /** Scrolling layers (and the preview's sweep) play. */
  playing: boolean;
  /** The preview camera sweeps left and right while playing. */
  sweep: boolean;
  /** Inspector tab. */
  tab: "item" | "set";
}

export const useSetsUi = create<SetsUi>(() => ({
  gridFor: null,
  selection: [],
  mark: null,
  safeAreas: false,
  snapping: true,
  showMarks: true,
  preview: null,
  playing: false,
  sweep: true,
  tab: "item",
}));

export const select = (selection: string[]): void => useSetsUi.setState({ selection, mark: null, ...(selection.length ? { tab: "item" as const } : {}) });
