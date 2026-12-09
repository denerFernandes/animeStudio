/**
 * The editor's message boxes, replaceable by an app that embeds its workspaces (the desktop app
 * shows its own dialogs: a native webview may not implement `window.prompt`). The defaults are
 * the browser's own `alert`, `confirm` and `prompt`.
 */
export interface EditorDialogs {
  alert(message: string): Promise<void>;
  confirm(message: string): Promise<boolean>;
  /** The text entered, or `null` when cancelled. */
  prompt(message: string, defaultValue?: string): Promise<string | null>;
}

const browserDialogs: EditorDialogs = {
  alert: async (message) => window.alert(message),
  confirm: async (message) => window.confirm(message),
  prompt: async (message, defaultValue) => window.prompt(message, defaultValue),
};

let current: EditorDialogs = browserDialogs;

/** The dialogs the editor uses now. */
export const dialogs: EditorDialogs = {
  alert: (m) => current.alert(m),
  confirm: (m) => current.confirm(m),
  prompt: (m, d) => current.prompt(m, d),
};

/** Replaces the editor's dialogs (pass `null` to go back to the browser's). */
export function setEditorDialogs(next: EditorDialogs | null): void {
  current = next ?? browserDialogs;
}
