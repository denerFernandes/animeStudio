import { shortcutParts } from "./keys";

/** A shortcut drawn as keycaps ("Mod+K" → ⌘ K on macOS, Ctrl K elsewhere). */
export function Kbd({ shortcut, className }: { shortcut: string; className?: string }) {
  return (
    <span className={`ui-kbd ${className ?? ""}`} aria-label={shortcut.replace(/\+/g, " ")}>
      {shortcutParts(shortcut).map((p, i) => (
        <kbd key={i}>{p}</kbd>
      ))}
    </span>
  );
}
