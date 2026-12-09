import { create } from "zustand";
import type { Builder } from "../../project/schema";
import { type CastFilter, type CastSort, EMPTY_FILTER } from "./logic";
import type { BuildOptions, Look } from "./looks";

/**
 * The cast workspace's own UI state (not the project): the grid's filter, order and selection,
 * the member shown in detail, and the open dialogs. Kept outside the component so the palette's
 * commands can open a dialog or a detail view from anywhere.
 */
export interface LookEditor {
  builder: Builder;
  /** The member whose look is edited ("Edit look"); absent for a new character. */
  editing?: string;
  name: string;
  look: Look;
  options: BuildOptions;
}

export interface CastUiState {
  /** The member shown in detail, or null for the grid. */
  detail: string | null;
  filter: CastFilter;
  sort: CastSort;
  selected: string[];
  /** The last clicked card (Shift+click selects the range from it). */
  anchor: string | null;
  /** The "New character" picker. */
  pickerOpen: boolean;
  /** The look form (new character or "Edit look"). */
  lookEditor: LookEditor | null;
}

const SORT_KEY = "animestudio.desktop.cast.sort";

const storedSort = (): CastSort => {
  try {
    const v = localStorage.getItem(SORT_KEY);
    return v === "name" || v === "role" || v === "kind" ? v : "manual";
  } catch {
    return "manual";
  }
};

export const useCastUi = create<CastUiState>(() => ({
  detail: null,
  filter: EMPTY_FILTER,
  sort: typeof localStorage === "undefined" ? "manual" : storedSort(),
  selected: [],
  anchor: null,
  pickerOpen: false,
  lookEditor: null,
}));

export function setSort(sort: CastSort): void {
  useCastUi.setState({ sort });
  try {
    localStorage.setItem(SORT_KEY, sort);
  } catch {
    // A UI preference: best-effort.
  }
}

export const showDetail = (id: string | null): void => useCastUi.setState({ detail: id });

/**
 * Whether the workspace's plain-key shortcuts (Escape, Delete, Mod+A) may act: not while a dialog
 * or a menu is open (they handle those keys themselves) or while typing in a field.
 */
export function freeKeys(): boolean {
  if (typeof document === "undefined") return true;
  if (document.querySelector('[role="dialog"], [role="menu"]')) return false;
  const el = document.activeElement;
  return !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLElement && el.isContentEditable));
}
