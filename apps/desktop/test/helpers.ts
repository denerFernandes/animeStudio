import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createMemoryHost } from "../src/host/memory";

const SAMPLE = fileURLToPath(new URL("../sample/puddle-park", import.meta.url));

/** The sample project's files, read from disk, as memory-host seed under `dir`. */
export function sampleSeed(dir = "/projects/Puddle Park"): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  const walk = (abs: string, rel: string) => {
    for (const name of readdirSync(abs)) {
      const a = join(abs, name);
      const r = rel ? `${rel}/${name}` : name;
      if (statSync(a).isDirectory()) walk(a, r);
      else out[`${dir}/${r}`] = new Uint8Array(readFileSync(a));
    }
  };
  walk(SAMPLE, "");
  return out;
}

/** A memory host holding the sample project (no UI, no storage). */
export const sampleHost = (dir?: string) => createMemoryHost({ seed: sampleSeed(dir), storage: null });
