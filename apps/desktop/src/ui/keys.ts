/**
 * Keyboard shortcuts as written in the app: "Mod+Shift+S" ("Mod" is Cmd on macOS, Ctrl
 * elsewhere), "Alt+1", "F2", "Delete". {@link formatShortcut} shows one the platform's way;
 * {@link matchShortcut} tests a key event against one.
 */

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const MAC_SYMBOLS: Record<string, string> = { Mod: "⌘", Shift: "⇧", Alt: "⌥", Ctrl: "⌃", Enter: "↩", Backspace: "⌫", Delete: "⌦", Escape: "esc", ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Space: "Space" };
const PC_NAMES: Record<string, string> = { Mod: "Ctrl", ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Escape: "Esc" };

/** The parts of a shortcut for display (one `<kbd>` each). */
export function shortcutParts(shortcut: string): string[] {
  const parts = shortcut.split("+");
  if (isMac) {
    const order = ["Ctrl", "Alt", "Shift", "Mod"];
    const mods = parts.slice(0, -1).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return [...mods, parts[parts.length - 1]].map((p) => MAC_SYMBOLS[p] ?? p.toUpperCase());
  }
  return parts.map((p) => PC_NAMES[p] ?? (p.length === 1 ? p.toUpperCase() : p));
}

/** A shortcut as one string: "⇧⌘S" on macOS, "Ctrl+Shift+S" elsewhere. */
export const formatShortcut = (shortcut: string): string => (isMac ? shortcutParts(shortcut).join("") : shortcutParts(shortcut).join("+"));

/** Whether a key event is the shortcut (modifiers must match exactly). */
export function matchShortcut(e: Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">, shortcut: string): boolean {
  const parts = shortcut.split("+");
  const key = parts[parts.length - 1];
  const mods = new Set(parts.slice(0, -1));
  const mod = isMac ? e.metaKey : e.ctrlKey;
  if (mods.has("Mod") !== mod) return false;
  if (isMac && mods.has("Ctrl") !== e.ctrlKey) return false;
  if (!isMac && !mods.has("Mod") && e.ctrlKey !== mods.has("Ctrl")) return false;
  if (mods.has("Shift") !== e.shiftKey) return false;
  if (mods.has("Alt") !== e.altKey) return false;
  if (key.length === 1) {
    // Shifted digits and letters: compare the physical key when there is one.
    if (/^[0-9]$/.test(key)) return e.code === `Digit${key}` || e.key === key;
    if (/^[A-Za-z]$/.test(key)) return e.key.toLowerCase() === key.toLowerCase() || e.code === `Key${key.toUpperCase()}`;
    if (key === ",") return e.key === "," || e.code === "Comma";
    return e.key === key;
  }
  if (key === "Space") return e.key === " ";
  return e.key === key;
}

/** Whether the event comes from a text field (where plain keys type text). */
export const isTyping = (el: EventTarget | null): boolean =>
  el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
