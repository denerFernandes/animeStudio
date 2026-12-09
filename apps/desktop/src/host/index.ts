import { createMemoryHost } from "./memory";
import { createTauriHost } from "./tauri";
import type { Host } from "./types";

export * from "./types";
export { type MemoryHostUI, createMemoryHost } from "./memory";
export * as paths from "./path";

/** Where the memory host keeps the sample project. */
export const MEMORY_SAMPLE_DIR = "/projects/Puddle Park";

/** Whether the page runs inside the Tauri shell. */
export const isTauri = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let current: Host | null = null;

/**
 * Creates the host for this page: Tauri inside the desktop shell, otherwise the memory host seeded
 * with the sample project. Called once at start; {@link host} returns it afterwards.
 */
export async function createHost(): Promise<Host> {
  if (isTauri()) {
    current = createTauriHost();
  } else {
    const { sampleFiles } = await import("../project/sample");
    const seed: Record<string, string | Uint8Array> = {};
    for (const [rel, data] of Object.entries(await sampleFiles())) seed[`${MEMORY_SAMPLE_DIR}/${rel}`] = data;
    current = createMemoryHost({ seed });
  }
  return current;
}

/** The host created at start (throws before {@link createHost}). */
export function host(): Host {
  if (!current) throw new Error("The host is not created yet");
  return current;
}

/** Sets the host (tests). */
export function setHost(h: Host): void {
  current = h;
}
