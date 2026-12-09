import type { LucideIcon } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { toastError } from "../ui/Toast";
import { isTyping, matchShortcut } from "../ui/keys";

/**
 * The command registry: one list feeding the command palette (Ctrl/Cmd+K), the keyboard
 * shortcuts and the native menu (whose items carry command ids, see `src-tauri/src/menu.rs`).
 *
 * - The shell registers the app's commands at start (`app-commands.ts`).
 * - A workspace's `commands` (its `WorkspaceDef`) are registered for the whole session.
 * - A workspace component registers commands that only make sense while it is shown with
 *   {@link useCommands} (they are removed when it unmounts).
 *
 * Ids are dotted (`file.save`, `cast.new`); registering an id again replaces the earlier command
 * until the newer registration is removed (so a workspace can take over `edit.undo` while shown).
 */
export interface Command {
  id: string;
  /** In the palette and menus: an imperative ("Save All", "New Character…"). */
  title: string;
  /** Palette section ("File", "Edit", "View", "Go", or the workspace's title). */
  group?: string;
  /** "Mod+S", "Mod+Shift+K", "F2" (see `src/ui/keys.ts`). */
  shortcut?: string;
  /** Extra words the palette matches. */
  keywords?: string[];
  icon?: LucideIcon;
  run(): void | Promise<void>;
  /** Greyed out in the palette and ignored by shortcuts and the menu while false. */
  enabled?(): boolean;
  /** Not listed in the palette (menu- or keyboard-only commands). */
  hidden?: boolean;
  /** A shortcut without Mod still fires while typing in a text field. Default false. */
  whileTyping?: boolean;
}

type Entry = { command: Command; token: number };
const stacks = new Map<string, Entry[]>();
const listeners = new Set<() => void>();
let version = 0;
let snapshot: Command[] = [];
let nextToken = 0;

function changed() {
  version++;
  snapshot = [...stacks.values()].map((s) => s[s.length - 1].command);
  for (const l of listeners) l();
}

/** Registers commands; returns the function that removes them. */
export function registerCommands(commands: Command[]): () => void {
  const token = ++nextToken;
  for (const c of commands) {
    const s = stacks.get(c.id) ?? [];
    s.push({ command: c, token });
    stacks.set(c.id, s);
  }
  changed();
  return () => {
    for (const c of commands) {
      const s = stacks.get(c.id)?.filter((e) => e.token !== token);
      if (s?.length) stacks.set(c.id, s);
      else stacks.delete(c.id);
    }
    changed();
  };
}

/** Every registered command (the newest registration of each id). */
export const getCommands = (): Command[] => snapshot;

export const getCommand = (id: string): Command | undefined => {
  const s = stacks.get(id);
  return s?.[s.length - 1].command;
};

/** The registered commands, re-rendering when they change. */
export function useCommandList(): Command[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
}

/** Registers commands while the calling component is mounted (re-registered when `deps` change). */
export function useCommands(make: () => Command[], deps: unknown[]): void {
  useEffect(() => registerCommands(make()), deps); // eslint-disable-line react-hooks/exhaustive-deps
}

export type CommandSource = "keyboard" | "menu" | "palette" | "ui";

// A native menu accelerator and the webview's own key handling can both see one key press (it
// depends on the OS): a second run of the same command from the other source right after is dropped.
const lastRun = new Map<string, { at: number; source: CommandSource }>();
const DEDUPE_MS = 250;

/** Runs a command by id (if registered and enabled); errors become a toast. */
export async function runCommand(id: string, source: CommandSource = "ui"): Promise<void> {
  const c = getCommand(id);
  if (!c) return;
  if (c.enabled && !c.enabled()) return;
  const prev = lastRun.get(id);
  const now = performance.now();
  if (prev && now - prev.at < DEDUPE_MS && ((prev.source === "keyboard" && source === "menu") || (prev.source === "menu" && source === "keyboard"))) return;
  lastRun.set(id, { at: now, source });
  try {
    await c.run();
  } catch (e) {
    toastError(`${c.title.replace(/…$/, "")} failed`, e);
  }
}

/**
 * The shell's keydown handler (capture phase): runs the command whose shortcut matches. Plain-key
 * shortcuts are skipped while typing in a field; Mod+Z / Mod+Shift+Z / Mod+Y are left to the
 * field then (its own text undo).
 */
export function handleShortcut(e: KeyboardEvent): boolean {
  if (e.repeat && !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return false;
  const typing = isTyping(e.target);
  for (const c of snapshot) {
    if (!c.shortcut || !matchShortcut(e, c.shortcut)) continue;
    const hasMod = c.shortcut.includes("Mod+");
    if (typing && !hasMod && !c.whileTyping) continue;
    if (typing && (c.id === "edit.undo" || c.id === "edit.redo")) return false;
    if (c.enabled && !c.enabled()) continue;
    e.preventDefault();
    e.stopPropagation();
    void runCommand(c.id, "keyboard");
    return true;
  }
  return false;
}

/** Bumps when the registry changes (for tests). */
export const registryVersion = (): number => version;
